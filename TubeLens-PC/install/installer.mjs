// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {availableBrowsers, installerExtensionPath, runSetup} from '../setup.mjs';

const bundle = fileURLToPath(new URL('../', import.meta.url));
const runtimeDir = path.join(bundle, 'runtime');
const isKorean = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('ko');
const tr = (en, ko) => isKorean ? ko : en;
const version = JSON.parse(fs.readFileSync(path.join(bundle,'extension','manifest.json'),'utf8')).version;
const title = tr('TubeLens Setup', 'TubeLens 설치') + ' · ' + version;
const browsers = availableBrowsers();

function setup(mode, browser) {
  const runtime = JSON.parse(fs.readFileSync(path.join(runtimeDir, 'runtime.json'), 'utf8'));
  if (runtime.version !== process.version || runtime.platform !== process.platform || runtime.arch !== process.arch) {
    throw Error(tr('Choose the installer for this OS and processor.', '이 운영체제와 CPU에 맞는 설치본을 선택해 주세요.'));
  }
  return runSetup(mode, browser, {
    bundle,
    manageExtension: true,
    portableRuntime: {...runtime, license: path.join(runtimeDir, 'LICENSE')}
  });
}

function invoke(command, args) {
  const result = spawnSync(command, args, {encoding: 'utf8'});
  if (result.error) throw result.error;
  return result;
}

const listScript = [
  'on run argv',
  'set choices to items 3 thru -1 of argv',
  'set selected to choose from list choices with title (item 1 of argv) with prompt (item 2 of argv)',
  'if selected is false then return ""',
  'return item 1 of selected',
  'end run'
].join('\n');
const dialogScript = [
  'on run argv',
  'display dialog (item 2 of argv) with title (item 1 of argv) buttons {"OK"} default button "OK"',
  'end run'
].join('\n');

function dialogs() {
  if (process.platform === 'darwin') {
    const apple = (script, args) => invoke('/usr/bin/osascript', ['-e', script, '--', ...args]);
    return {
      choose(prompt, choices) {
        const labels = choices.map(choice => choice.label);
        const selected = apple(listScript, [title, prompt, ...labels]).stdout.trim();
        return choices.find(choice => choice.label === selected)?.id;
      },
      message(text) { apple(dialogScript, [title, text]); }
    };
  }
  const zenity = spawnSync('zenity', ['--version'], {stdio: 'ignore'}).status === 0;
  const kdialog = !zenity && spawnSync('kdialog', ['--version'], {stdio: 'ignore'}).status === 0;
  if (!zenity && !kdialog) {
    const message = tr('Install Zenity or KDialog from your desktop software center and reopen TubeLens Setup.',
      '소프트웨어 센터에서 Zenity 또는 KDialog를 설치하고 TubeLens 설치를 다시 열어 주세요.');
    spawnSync('notify-send', [title, message], {stdio: 'ignore'});
    throw Error(message);
  }
  const escapeMarkup = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return {
    choose(prompt, choices) {
      const options = choices.flatMap(({id, label}) => [id, label]);
      const result = zenity
        ? invoke('zenity', ['--list', '--title', title, '--text', prompt, '--width=440', '--height=400',
          '--hide-column=1', '--print-column=1', '--column=ID', '--column=' + tr('Choice', '선택'), ...options])
        : invoke('kdialog', ['--title', title, '--menu', prompt, ...options]);
      return result.status === 0 ? result.stdout.trim() : undefined;
    },
    message(text, isError = false) {
      if (zenity) invoke('zenity', [isError ? '--error' : '--info', '--title', title, '--width=500', '--text', escapeMarkup(text)]);
      else invoke('kdialog', ['--title', title, isError ? '--error' : '--msgbox', escapeMarkup(text)]);
    }
  };
}

function guidance(browser) {
  const firefox = browser.id === 'firefox';
  const extension = installerExtensionPath(browser.id, {bundle});
  const instructions = firefox
    ? tr('Choose Load Temporary Add-on and select the file below. Repeat after restarting Firefox.',
      '임시 부가 기능 로드를 눌러 아래 파일을 선택해 주세요. Firefox를 다시 시작하면 반복해야 해요.')
    : tr('Register TubeLens, enable Developer mode, choose Load unpacked, and select the installed folder below.',
      'TubeLens를 등록하고 개발자 모드를 켠 뒤 압축해제된 확장 프로그램을 로드해 아래 설치 폴더를 선택해 주세요.');
  return [browser.page, instructions, extension].join('\n\n');
}

const [mode, id] = process.argv.slice(2);
try {
  if (mode === '--list') {
    for (const browser of browsers) {
      console.log([browser.id, browser.label, browser.page, Number(browser.experimental)].join('\t'));
    }
  } else if (mode === '--extension-path') {
    if (!browsers.some(browser => browser.id === id)) throw Error('Unsupported browser');
    console.log(installerExtensionPath(id, {bundle}));
  } else if (mode) {
    console.log(setup(mode, id));
  } else {
    const ui = dialogs();
    const actions = [
      {id: 'install', label: tr('Register or update', '등록 또는 업데이트')},
      {id: 'check', label: tr('Check registration', '등록 상태 확인')},
      {id: 'remove', label: tr('Remove registration', '등록 제거')},
      {id: 'help', label: tr('Extension loading instructions', '확장 프로그램 로드 방법')}
    ];
    const chosen = ui.choose(tr('Choose your browser.', '사용할 브라우저를 선택해 주세요.'), browsers);
    const browser = browsers.find(candidate => candidate.id === chosen);
    const chosenAction = browser && ui.choose(tr('What would you like to do?', '실행할 작업을 선택해 주세요.'), actions);
    const action = actions.find(candidate => candidate.id === chosenAction);
    if (action) {
      if (action.id === 'help') ui.message(guidance(browser));
      else {
        try {
          const result = setup(action.id, chosen);
          ui.message(action.id === 'install' ? result + '\n\n' + guidance(browser) : result);
        } catch (error) {
          ui.message(error.message, true);
        }
      }
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

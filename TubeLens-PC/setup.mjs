// SPDX-License-Identifier: GPL-3.0-only
// Local registration only. Never runs on extension load or on extraction.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
  activePayload, bundlePayload, compareVersions, currentDirectory, extensionVersion, nativeParts,
  registrationLock, replacePayload, restorePayload, stagePayload
} from './native/payload.mjs';

const setupFile = fileURLToPath(import.meta.url);
const base = path.dirname(setupFile);
const product = 'kr.tubelens.translate';
const extensionId = 'lhihngininnhkoioglgmgdkkaonffomb';
const geckoId = 'tubelens@extension.invalid';
const parts = [...nativeParts, 'launch.mjs'];
const windowsChrome = 'Google\\Chrome';
const browsers = {
  chrome: {label: 'Google Chrome', page: 'chrome://extensions', win: windowsChrome, mac: 'Google/Chrome', linux: 'google-chrome'},
  edge: {label: 'Microsoft Edge', page: 'edge://extensions', win: 'Microsoft\\Edge', mac: 'Microsoft Edge', linux: 'microsoft-edge'},
  firefox: {label: 'Firefox 140+', page: 'about:debugging#/runtime/this-firefox', win: 'Mozilla', mac: 'Mozilla', linux: '.mozilla'},
  chromium: {label: 'Chromium', page: 'chrome://extensions', win: 'Chromium', mac: 'Chromium', linux: 'chromium'},
  brave: {label: 'Brave', page: 'brave://extensions', win: windowsChrome, mac: 'Google/Chrome', linux: 'BraveSoftware/Brave-Browser'},
  vivaldi: {label: 'Vivaldi', page: 'vivaldi://extensions', win: windowsChrome, mac: 'Vivaldi', linux: 'vivaldi'},
  opera: {label: 'Opera', page: 'opera://extensions', win: windowsChrome, experimental: true},
  whale: {label: 'NAVER Whale', page: 'whale://extensions', win: windowsChrome, experimental: true}
};
const platformKeys = {win32: 'win', darwin: 'mac', linux: 'linux'};

export function availableBrowsers(platform = process.platform) {
  const key = platformKeys[platform];
  return Object.entries(browsers).filter(([, info]) => info[key]).map(([id, info]) => ({
    id, label: info.label, page: info.page, experimental: Boolean(info.experimental)
  }));
}

function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function registrationFor(browser, {platform, home, env = {}}) {
  const win = platform === 'win32';
  const mac = platform === 'darwin';
  const key = platformKeys[platform];
  const target = Object.hasOwn(browsers, browser) && browsers[browser][key];
  if (!target) throw Error('Unsupported browser on this platform: ' + browser);
  if (!path.isAbsolute(home)) throw Error('Home directory must be absolute');
  const firefox = browser === 'firefox';
  const owners = win || mac
    ? Object.keys(browsers).filter(candidate => browsers[candidate][key] === target)
    : [browser];
  const dir = path.join(home, '.tubelens-desktop', owners[0]);
  let manifestDir = dir;
  if (mac) manifestDir = path.join(home, 'Library', 'Application Support', target, 'NativeMessagingHosts');
  if (platform === 'linux') {
    const chromiumConfig = ['chrome', 'chromium'].includes(browser) && env.CHROME_CONFIG_HOME;
    const config = [chromiumConfig, env.XDG_CONFIG_HOME].find(value => value && path.isAbsolute(value))
      || path.join(home, '.config');
    manifestDir = firefox ? path.join(home, target, 'native-messaging-hosts')
      : path.join(config, target, 'NativeMessagingHosts');
  }
  return {
    dir,
    bin: path.join(dir, win ? 'launch.cmd' : 'launch.sh'),
    manifest: path.join(manifestDir, product + '.json'),
    registry: win ? 'HKCU\\Software\\' + target + '\\NativeMessagingHosts\\' + product : null,
    owners
  };
}

export function installerExtensionPath(browser, {bundle = base, platform = process.platform,
  home = os.homedir(), env = process.env} = {}) {
  if (browser === 'firefox') return path.join(bundle, 'firefox', 'manifest.json');
  const {dir} = registrationFor(browser, {platform, home: path.resolve(home), env});
  return path.join(dir, currentDirectory, 'extension');
}

function registryCommand(executable, args) {
  return execFileSync(executable, args, {windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8'});
}

function windowsRegistry(systemRoot) {
  const system = path.join(systemRoot, 'System32');
  return {
    read(key) {
      return registryCommand(path.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [
        '-NoProfile', '-NonInteractive', '-Command',
        "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Microsoft.Win32.Registry]::GetValue('" +
          key.replace('HKCU', 'HKEY_CURRENT_USER') + "','','')"
      ]).trim();
    },
    install(key, file) {
      registryCommand(path.join(system, 'reg.exe'), ['add', key, '/ve', '/t', 'REG_SZ', '/d', file, '/f']);
    },
    remove(key) {
      registryCommand(path.join(system, 'reg.exe'), ['delete', key, '/ve', '/f']);
    }
  };
}

function directory(location, home, create, uid) {
  if (location === home || location === path.dirname(location)) return;
  directory(path.dirname(location), home, create, uid);
  const stat = fs.lstatSync(location, {throwIfNoEntry: false});
  if (!stat && create) {
    try {
      fs.mkdirSync(location, {mode: 0o700});
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    return directory(location, home, false, uid);
  }
  if (stat && !stat.isDirectory()) throw Error('Unexpected directory or link: ' + location);
  if (stat && uid != null && location.startsWith(home + path.sep) &&
      (stat.uid !== uid || (stat.mode & 0o022) !== 0)) {
    throw Error('Unexpected or writable directory: ' + location);
  }
}

function regularFile(location, uid) {
  const stat = fs.lstatSync(location, {throwIfNoEntry: false});
  if (!stat) return false;
  if (!stat.isFile() || stat.nlink !== 1 ||
      (uid != null && (stat.uid !== uid || (stat.mode & 0o022) !== 0))) {
    throw Error('Unexpected or writable file: ' + location);
  }
  return true;
}

function writeFile(location, data, mode, exists) {
  const temporary = path.join(path.dirname(location), '.tubelens-' + randomUUID() + '.tmp');
  fs.writeFileSync(temporary, data, {mode, flag: 'wx'});
  try {
    if (exists) fs.renameSync(temporary, location);
    else fs.copyFileSync(temporary, location, fs.constants.COPYFILE_EXCL);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

export function runSetup(mode, browser, {
  platform = process.platform,
  home = os.homedir(),
  env = process.env,
  execPath = process.execPath,
  uid = process.getuid?.(),
  bundle = base,
  portableRuntime,
  manageExtension = false,
  registryAdapter
} = {}) {
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Use Node.js 22 or newer');
  if (!['install', 'remove', 'check'].includes(mode)) throw Error('Invalid setup command');
  if (mode !== 'check' && uid === 0) throw Error('Run as your own user, without sudo');
  if (!path.isAbsolute(home)) throw Error('Home directory must be absolute');
  home = path.resolve(home);
  const {dir, bin, manifest, registry, owners} = registrationFor(browser, {platform, home, env});
  const firefox = browser === 'firefox';
  const win = platform === 'win32';
  const ext = JSON.parse(fs.readFileSync(path.join(bundle, 'extension', 'manifest.json'), 'utf8'));
  const id = digest(Buffer.from(ext.key, 'base64'))
    .slice(0, 32).replace(/./g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
  if (id !== extensionId) throw Error('Unexpected extension ID');
  if (firefox && JSON.parse(fs.readFileSync(path.join(bundle, 'firefox', 'manifest.json'), 'utf8'))
    .browser_specific_settings.gecko.id !== geckoId) throw Error('Unexpected Firefox add-on ID');

  const sources = parts.map(file => path.join(bundle, 'native', file));
  const destinations = parts.map(file => path.join(dir, file));
  const [dest] = destinations;
  if (mode !== 'remove') for (const source of sources) fs.accessSync(source, fs.constants.R_OK);
  const runtimeFile = path.join(dir, win ? '.portable-node.exe' : '.portable-node');
  const runtimeLicense = path.join(dir, '.portable-node.LICENSE');
  const runtimeMarker = path.join(dir, '.portable-node.json');
  if (win && /[%!"\r\n]/.test((portableRuntime ? runtimeFile : execPath) + dest)) {
    throw Error('Unsupported Windows path');
  }
  const bundled = mode === 'install' && portableRuntime;
  const managed = bundled && manageExtension && !firefox;
  const guiHost = win && bundled && manageExtension;
  const hostFile = path.join(dir, 'TubeLensHost.exe');
  const hostData = guiHost && fs.readFileSync(path.join(bundle, 'runtime', 'TubeLensHost.exe'));
  if (guiHost && digest(hostData) !== portableRuntime.hostSha256) {
    throw Error('Windows host does not match its package checksum');
  }
  const runtimeData = bundled && fs.readFileSync(execPath);
  const licenseData = bundled && fs.readFileSync(portableRuntime.license);
  if (bundled && (digest(runtimeData) !== portableRuntime.sha256 || !licenseData.length ||
      digest(licenseData) !== portableRuntime.licenseSha256)) {
    throw Error('Portable Node.js files do not match their package checksums');
  }
  const adapter = registry && (registryAdapter || windowsRegistry(env.SystemRoot));
  const manifestDir = path.dirname(manifest);
  const ownership = path.join(dir, 'registration.json');
  const lock = path.join(dir, '.registration-lock');
  const json = {
    name: product, description: 'TubeLens ChatGPT translator', type: 'stdio', path: guiHost ? hostFile : bin,
    ...(firefox ? {allowed_extensions: [geckoId]} : {allowed_origins: ['chrome-extension://' + id + '/']})
  };

  directory(manifestDir, home, false, uid);
  directory(dir, home, mode === 'install', uid);
  if (!fs.existsSync(dir) && mode === 'remove') return 'Not registered';
  let unlock;
  if (mode !== 'check') {
    try {
      unlock = registrationLock(dir);
    } catch (error) {
      if (error.code === 'EEXIST') throw Error('Registration is busy: ' + lock);
      throw error;
    }
  }

  try {
    const registered = regularFile(manifest, uid);
    let wasGui = false;
    if (registered) {
      const current = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      wasGui = win && current.path === hostFile;
      if (current.name !== product || (!wasGui && current.path !== bin) || current.type !== 'stdio' ||
          JSON.stringify(current.allowed_extensions) !== JSON.stringify(json.allowed_extensions) ||
          JSON.stringify(current.allowed_origins) !== JSON.stringify(json.allowed_origins)) {
        throw Error('Unrecognized registration: ' + manifest);
      }
    }
    const existingOwnerFile = regularFile(ownership, uid);
    // Before ownership was recorded, each physical registration belonged to the original browser.
    const active = existingOwnerFile ? JSON.parse(fs.readFileSync(ownership, 'utf8'))
      : registered ? [owners[0]] : [];
    if (!Array.isArray(active) || (!active.length && existingOwnerFile) ||
        active.some(owner => !owners.includes(owner)) || new Set(active).size !== active.length) {
      throw Error('Unrecognized registration ownership: ' + ownership);
    }
    const files = [wasGui ? hostFile : bin, ...destinations];
    const present = files.map(file => regularFile(file, uid));
    if (mode === 'install' && wasGui !== Boolean(guiHost) && regularFile(json.path, uid)) {
      throw Error('Unexpected launcher in installation folder');
    }
    if (present.includes(true) && !active.length) throw Error('Unexpected file in installation folder');
    const runtimeMarked = regularFile(runtimeMarker, uid);
    const runtimePresent = regularFile(runtimeFile, uid);
    const licensePresent = regularFile(runtimeLicense, uid);
    if (((runtimePresent || licensePresent) && !runtimeMarked) || (runtimeMarked && !active.length)) {
      throw Error('Unrecognized runtime in the installation folder');
    }
    const installedRuntime = runtimeMarked ? JSON.parse(fs.readFileSync(runtimeMarker, 'utf8')) : null;
    if (runtimeMarked && ![installedRuntime?.sha256, installedRuntime?.licenseSha256]
      .every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))) {
      throw Error('Unrecognized runtime ownership: ' + runtimeMarker);
    }
    const registryValue = adapter?.read(registry);
    if (registryValue && registryValue.toLowerCase() !== manifest.toLowerCase()) {
      throw Error('Existing registry entry has a different owner');
    }

    if (mode === 'check') {
      const usableRuntime = !runtimeMarked || (runtimePresent && licensePresent &&
        digest(fs.readFileSync(runtimeFile)) === installedRuntime.sha256 &&
        digest(fs.readFileSync(runtimeLicense)) === installedRuntime.licenseSha256);
      const usableHost = !wasGui || (present[0] && runtimeMarked &&
        digest(fs.readFileSync(hostFile)) === installedRuntime.hostSha256);
      const complete = registered && present.every(Boolean) && usableRuntime && usableHost && (!adapter || registryValue);
      const status = complete ? (active.includes(browser) ? 'present' : 'shared') : active.length ? 'incomplete' : 'absent';
      return 'Bundle OK · ' + browser + ' · ' + (firefox ? geckoId : id) + ' · registration ' + status;
    }
    if (mode === 'remove') {
      if (!active.includes(browser)) return 'Not registered for ' + browser;
      const remaining = active.filter(owner => owner !== browser);
      if (remaining.length) {
        writeFile(ownership, JSON.stringify(remaining), 0o600, existingOwnerFile);
        return 'Removed ' + browser + ' registration claim. The shared native host remains for ' + remaining.join(', ') + '.';
      }
      if (!existingOwnerFile) writeFile(ownership, JSON.stringify(active), 0o600, false);
      if (win) {
        // Only the last owner of a shared host removes its saved profile sessions.
        for (const root of [dir, path.join(dir,'api-keys')]) {
          if(!fs.lstatSync(root,{throwIfNoEntry:false}))continue;
          directory(root,home,false,uid);
          for (const name of fs.readdirSync(root)) {
            if (!/^session-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.dpapi$/.test(name)) continue;
            const file = path.join(root, name);
            if (regularFile(file, uid)) fs.unlinkSync(file);
          }
          if(root!==dir&&!fs.readdirSync(root).length)fs.rmdirSync(root);
        }
      }
      if (registryValue) adapter.remove(registry);
      if (registered) fs.unlinkSync(manifest);
      if (runtimePresent) fs.unlinkSync(runtimeFile);
      if (licensePresent) fs.unlinkSync(runtimeLicense);
      if (runtimeMarked) fs.unlinkSync(runtimeMarker);
      for (const [index, file] of files.entries()) if (present[index]) fs.unlinkSync(file);
      fs.unlinkSync(ownership);
      return 'Removed ' + browser + ' host. Remove the extension from your browser separately. Registration metadata was retained.';
    }

    directory(manifestDir, home, true, uid);
    const nativeFiles = sources.map(file => fs.readFileSync(file));
    if (managed) {
      restorePayload(dir);
      const version = extensionVersion(JSON.stringify(ext));
      const current = activePayload(dir);
      // Registering an additional shared browser with an older installer keeps the newer files.
      if (!current || compareVersions(version, current.version) > 0) {
        const stage = stagePayload(dir, bundlePayload(bundle), version);
        try {
          replacePayload(dir, stage);
        } finally {
          fs.rmSync(stage, {recursive: true, force: true});
        }
      }
    }
    const ownerList = [...new Set([...active, browser])];
    writeFile(ownership, JSON.stringify(ownerList), 0o600, existingOwnerFile);
    if (bundled) {
      const {sha256, licenseSha256} = portableRuntime;
      const hostSha256 = guiHost ? portableRuntime.hostSha256 : undefined;
      writeFile(runtimeMarker, JSON.stringify({sha256, licenseSha256, hostSha256}), 0o600, runtimeMarked);
      if (!runtimePresent || digest(fs.readFileSync(runtimeFile)) !== portableRuntime.sha256) {
        writeFile(runtimeFile, runtimeData, 0o700, runtimePresent);
      }
      if (!licensePresent || digest(fs.readFileSync(runtimeLicense)) !== portableRuntime.licenseSha256) {
        writeFile(runtimeLicense, licenseData, 0o600, licensePresent);
      }
    }
    for (const [index, file] of destinations.entries()) {
      writeFile(file, nativeFiles[index], 0o600, present[index + 1]);
    }
    const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
    const argument = firefox ? '2' : '1';
    const launcherExecutable = bundled ? runtimeFile : execPath;
    const launcherEntry = managed ? path.join(dir, 'launch.mjs') : dest;
    const launcher = win
      ? '@echo off\r\nsetlocal DisableDelayedExpansion\r\nset "NODE_OPTIONS="\r\nset "NODE_PATH="\r\nchcp 65001 >nul\r\n"' +
        launcherExecutable + '" "' + launcherEntry + '" "%~' + argument + '"\r\n'
      : '#!/bin/sh\nunset NODE_OPTIONS NODE_PATH\nexec ' + quote(launcherExecutable) + ' ' + quote(launcherEntry) + ' "$' + argument + '"\n';
    if (guiHost) {
      if (!wasGui || !present[0] || digest(fs.readFileSync(hostFile)) !== portableRuntime.hostSha256) {
        writeFile(hostFile, hostData, 0o700, wasGui && present[0]);
      }
    } else {
      writeFile(bin, launcher, 0o700, !wasGui && present[0]);
    }
    writeFile(manifest, JSON.stringify(json, null, 2), 0o600, registered);
    if (files[0] !== json.path && present[0]) fs.unlinkSync(files[0]);
    if (adapter) adapter.install(registry, manifest);
    // A source reinstall may switch to a different Node executable. Clean up only after registering it.
    const runtimePath = path.resolve(launcherExecutable);
    const currentRuntime = win ? runtimeFile.toLowerCase() : runtimeFile;
    const nextRuntime = win ? runtimePath.toLowerCase() : runtimePath;
    if (runtimeMarked && currentRuntime !== nextRuntime) {
      if (runtimePresent) fs.unlinkSync(runtimeFile);
      if (licensePresent) fs.unlinkSync(runtimeLicense);
      fs.unlinkSync(runtimeMarker);
    }
    return 'Registered for ' + browser + '. Open TubeLens in the browser. No background service installed.';
  } finally {
    unlock?.();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === setupFile) {
  const [mode, browser] = process.argv.slice(2);
  if (!['install', 'remove', 'check'].includes(mode) || !Object.hasOwn(browsers, browser)) {
    console.error('Usage: node setup.mjs <check|install|remove> <' +
      availableBrowsers().map(browser => browser.id).join('|') + '>');
    process.exitCode = 2;
  } else {
    try {
      console.log(runSetup(mode, browser));
    } catch (error) {
      console.error('TubeLens setup: ' + error.message);
      process.exitCode = 1;
    }
  }
}

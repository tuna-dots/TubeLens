// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {registrationFor, runSetup} from '../setup.mjs';

const base = fileURLToPath(new URL('..', import.meta.url));
const manifestName = 'kr.tubelens.translate.json';
const uid = process.getuid?.();

function fixture(t, platform) {
  const systemTemp = fs.realpathSync(os.tmpdir());
  const parent = platform === 'win32' && /[%!"\r\n]/.test(systemTemp) ? base : systemTemp;
  const root = fs.mkdtempSync(path.join(parent, 'tubelens-setup-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const home = path.join(root, "profile ' 경로");
  fs.mkdirSync(home, {mode: 0o700});
  return {home, platform, env: {}, uid: uid === 0 ? null : uid};
}

test('all desktop browser targets use documented stable profile locations', t => {
  const {home} = fixture(t, 'linux');
  for (const [browser, mac, linux] of [
    ['chrome', 'Google/Chrome', '.config/google-chrome'],
    ['edge', 'Microsoft Edge', '.config/microsoft-edge'],
    ['firefox', 'Mozilla', '.mozilla'],
    ['chromium', 'Chromium', '.config/chromium'],
    ['brave', 'Google/Chrome', '.config/BraveSoftware/Brave-Browser'],
    ['vivaldi', 'Vivaldi', '.config/vivaldi']
  ]) {
    assert.equal(registrationFor(browser, {platform: 'darwin', home}).manifest,
      path.join(home, 'Library', 'Application Support', mac, 'NativeMessagingHosts', manifestName));
    assert.equal(registrationFor(browser, {platform: 'linux', home}).manifest,
      path.join(home, linux, browser === 'firefox' ? 'native-messaging-hosts' : 'NativeMessagingHosts', manifestName));
  }
  assert.throws(() => registrationFor('opera', {platform: 'linux', home}), /Unsupported browser/);
  assert.throws(() => registrationFor('whale', {platform: 'darwin', home}), /Unsupported browser/);
  assert.throws(() => registrationFor('chrome', {platform: 'freebsd', home}), /Unsupported browser/);
});

test('Linux configuration overrides respect browser-specific rules', t => {
  const opts = fixture(t, 'linux');
  const xdg = path.join(opts.home, 'xdg');
  const chrome = path.join(opts.home, 'chrome-config');
  opts.env = {XDG_CONFIG_HOME: xdg, CHROME_CONFIG_HOME: chrome};
  for (const [browser, expected] of [
    ['chrome', path.join(chrome, 'google-chrome')],
    ['edge', path.join(xdg, 'microsoft-edge')],
    ['chromium', path.join(chrome, 'chromium')],
    ['brave', path.join(xdg, 'BraveSoftware', 'Brave-Browser')]
  ]) {
    assert.equal(registrationFor(browser, opts).manifest, path.join(expected, 'NativeMessagingHosts', manifestName));
  }
  opts.env = {XDG_CONFIG_HOME: 'relative', CHROME_CONFIG_HOME: 'also-relative'};
  assert.equal(registrationFor('chrome', opts).manifest,
    path.join(opts.home, '.config', 'google-chrome', 'NativeMessagingHosts', manifestName));
});

test('Chrome and Brave share one macOS host and keep it until the last removal', t => {
  for (const first of ['chrome', 'brave']) {
    const opts = fixture(t, 'darwin');
    const last = first === 'chrome' ? 'brave' : 'chrome';
    const chrome = registrationFor('chrome', opts);
    const brave = registrationFor('brave', opts);
    assert.deepEqual(chrome, brave);
    assert.match(runSetup('check', first, opts), /absent/);
    assert.match(runSetup('install', first, opts), /Registered/);
    assert.match(runSetup('check', last, opts), /shared/);
    assert.match(runSetup('remove', last, opts), /Not registered/);
    runSetup('install', last, opts);
    assert.match(runSetup('remove', first, opts), /remains/);
    assert.match(runSetup('check', last, opts), /present/);
    assert.ok(fs.existsSync(brave.bin));
    runSetup('remove', last, opts);
    assert.equal(fs.existsSync(brave.manifest), false);
    assert.equal(fs.existsSync(brave.bin), false);
  }
});

test('adding and removing Brave preserves a legacy macOS Chrome host', t => {
  const opts = fixture(t, 'darwin');
  const {dir, bin, manifest} = registrationFor('chrome', opts);
  runSetup('install', 'chrome', opts);
  fs.unlinkSync(path.join(dir, 'registration.json'));
  runSetup('install', 'brave', opts);
  runSetup('remove', 'brave', opts);
  assert.ok(fs.existsSync(bin));
  assert.ok(fs.existsSync(manifest));
  assert.match(runSetup('check', 'chrome', opts), /present/);
});

test('Linux Chromium installs a quoted launcher with restrictive modes', t => {
  const opts = fixture(t, 'linux');
  const {dir, bin, manifest} = registrationFor('chromium', opts);
  const nodeExecutable = path.join(opts.home, "bin's", 'node');
  opts.execPath = nodeExecutable;
  runSetup('install', 'chromium', opts);
  const registered = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert.deepEqual(registered.allowed_origins, ['chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/']);
  assert.equal(registered.path, bin);
  assert.ok(fs.readFileSync(bin, 'utf8').includes("'\\''"));
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(bin).mode & 0o777, 0o700);
    for (const file of [manifest, path.join(dir, 'host.mjs'), path.join(dir, 'registration.json')]) {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    }
  }
  const savedRegistration = path.join(opts.home, '.tubelens-desktop', 'chatgpt-host.json');
  fs.writeFileSync(savedRegistration, '{}');
  runSetup('remove', 'chromium', opts);
  assert.equal(fs.readFileSync(savedRegistration, 'utf8'), '{}');
});

test('Firefox uses the add-on ID and its second launcher argument', t => {
  const opts = fixture(t, 'linux');
  opts.bundle = path.join(opts.home, 'bundle');
  fs.mkdirSync(opts.bundle);
  for (const directory of ['extension', 'native']) {
    fs.cpSync(path.join(base, directory), path.join(opts.bundle, directory), {recursive: true});
  }
  const firefox = path.join(opts.bundle, 'firefox');
  fs.mkdirSync(firefox);
  fs.writeFileSync(path.join(firefox, 'manifest.json'),
    JSON.stringify({browser_specific_settings: {gecko: {id: 'tubelens@extension.invalid'}}}));
  runSetup('install', 'firefox', opts);
  const {bin, manifest} = registrationFor('firefox', opts);
  const registered = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert.deepEqual(registered.allowed_extensions, ['tubelens@extension.invalid']);
  assert.equal(registered.allowed_origins, undefined);
  assert.match(fs.readFileSync(bin, 'utf8'), /"\$2"/);
});

test('installer refuses unrelated manifest and hard-linked helper files', t => {
  const opts = fixture(t, 'darwin');
  const {dir, manifest} = registrationFor('chromium', opts);
  fs.mkdirSync(path.dirname(manifest), {recursive: true, mode: 0o700});
  fs.writeFileSync(manifest, '{}', {mode: 0o600});
  assert.throws(() => runSetup('install', 'chromium', opts), /Unrecognized registration/);
  assert.throws(() => runSetup('remove', 'chromium', opts), /Unrecognized registration/);
  assert.equal(fs.readFileSync(manifest, 'utf8'), '{}');
  fs.unlinkSync(manifest);
  runSetup('install', 'chromium', opts);
  const helper = path.join(dir, 'host.mjs');
  const outside = path.join(opts.home, 'unrelated');
  fs.linkSync(helper, outside);
  assert.throws(() => runSetup('remove', 'chromium', opts), /Unexpected or writable file/);
  assert.throws(() => runSetup('install', 'chromium', opts), /Unexpected or writable file/);
  assert.ok(fs.existsSync(manifest));
});

test('installer refuses a linked ancestor and writes nothing through it', t => {
  const opts = fixture(t, 'linux');
  const other = path.join(opts.home, 'outside');
  fs.mkdirSync(other, {mode: 0o700});
  try {
    fs.symlinkSync(other, path.join(opts.home, '.config'), 'junction');
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    t.skip('Temporary filesystem disallows symbolic links');
    return;
  }
  assert.throws(() => runSetup('install', 'brave', opts), /Unexpected directory or link/);
  assert.deepEqual(fs.readdirSync(other), []);
  assert.equal(fs.existsSync(path.join(opts.home, '.tubelens-desktop')), false);
});

test('installer rejects an occupied directory and rejects running as root', t => {
  const opts = fixture(t, 'linux');
  const config = path.join(opts.home, '.config');
  fs.writeFileSync(config, 'unrelated');
  assert.throws(() => runSetup('install', 'brave', opts), /Unexpected directory or link/);
  assert.equal(fs.readFileSync(config, 'utf8'), 'unrelated');
  assert.throws(() => runSetup('install', 'brave', {...opts, uid: 0}), /without sudo/);
});

test('Windows registration preserves unrelated registry entries and recovers from a failed write', t => {
  const opts = fixture(t, 'win32');
  opts.execPath = path.join(opts.home, 'node.exe');
  let value = path.join(opts.home, 'unrelated.json');
  let fail = true;
  opts.registryAdapter = {
    read(key) {
      assert.equal(key, 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\kr.tubelens.translate');
      return value;
    },
    install(_key, file) {
      if (fail) throw Error('Registry unavailable');
      value = file;
    },
    remove() { value = ''; }
  };
  assert.throws(() => runSetup('install', 'chrome', opts), /different owner/);
  value = '';
  assert.throws(() => runSetup('install', 'chrome', opts), /Registry unavailable/);
  assert.match(runSetup('check', 'chrome', opts), /incomplete/);
  fail = false;
  runSetup('install', 'chrome', opts);
  assert.match(runSetup('check', 'chrome', opts), /present/);
  runSetup('remove', 'chrome', opts);
  assert.equal(value, '');
  assert.match(runSetup('check', 'chrome', opts), /absent/);
});

test('Windows Chromium writes its own key and Chrome-compatible targets share ownership', t => {
  const opts = fixture(t, 'win32');
  const values = new Map();
  opts.registryAdapter = {
    read(key) { return values.get(key); },
    install(key, file) { values.set(key, file); },
    remove(key) { values.delete(key); }
  };
  const chrome = registrationFor('chrome', opts);
  const chromium = registrationFor('chromium', opts);
  assert.equal(chromium.registry, 'HKCU\\Software\\Chromium\\NativeMessagingHosts\\kr.tubelens.translate');
  runSetup('install', 'chromium', opts);
  assert.equal(values.get(chromium.registry), chromium.manifest);
  runSetup('install', 'chrome', opts);
  // A legacy Chrome registration has no owner list until the first shared operation.
  fs.unlinkSync(path.join(chrome.dir, 'registration.json'));
  for (const browser of ['brave', 'vivaldi', 'opera', 'whale']) {
    assert.deepEqual(registrationFor(browser, opts), chrome);
    assert.match(runSetup('check', browser, opts), /shared/);
    runSetup('install', browser, opts);
  }
  assert.equal(values.size, 2);
    const savedSession = path.join(chrome.dir, 'session-802a4eba-adfb-44c7-9858-7c6fbf342a7e.dpapi');
    const unrelated = path.join(chrome.dir, 'session-user.dpapi');
    const vault = path.join(chrome.dir,'api-keys');
    fs.mkdirSync(vault);
    const apiFile = path.join(vault,path.basename(savedSession));
    fs.writeFileSync(apiFile,'test ciphertext');
    fs.writeFileSync(path.join(vault,'unrelated.txt'),'preserve');
    fs.writeFileSync(savedSession, 'mock ciphertext');
    fs.writeFileSync(unrelated, 'other');
  for (const browser of ['chrome', 'brave', 'opera', 'whale']) {
    assert.match(runSetup('remove', browser, opts), /remains/);
    assert.equal(values.get(chrome.registry), chrome.manifest);
  }
    assert.ok(fs.existsSync(savedSession));
    assert.ok(fs.existsSync(apiFile));
    runSetup('remove', 'vivaldi', opts);
    assert.equal(fs.existsSync(apiFile),false);
    assert.ok(fs.existsSync(path.join(vault,'unrelated.txt')));
    assert.equal(fs.existsSync(savedSession),false);
    assert.ok(fs.existsSync(unrelated));
  assert.equal(values.has(chrome.registry), false);
  assert.equal(values.get(chromium.registry), chromium.manifest);
});

test('bundled Windows host migrates a shared CMD registration after verifying the executable', t => {
  const opts = fixture(t, 'win32');
  opts.bundle = path.join(opts.home, 'bundle');
  const runtimeDir = path.join(opts.bundle, 'runtime');
  fs.mkdirSync(runtimeDir, {recursive: true});
  for (const directory of ['extension', 'native']) {
    fs.cpSync(path.join(base, directory), path.join(opts.bundle, directory), {recursive: true});
  }

  const runtime = Buffer.from('verified Node.js fixture');
  const license = Buffer.from('Node.js license fixture');
  const executable = Buffer.from('verified native host fixture');
  const bundledHost = path.join(runtimeDir, 'TubeLensHost.exe');
  const sha256 = data => createHash('sha256').update(data).digest('hex');
  opts.execPath = path.join(runtimeDir, 'node.exe');
  opts.portableRuntime = {
    license: path.join(runtimeDir, 'LICENSE'),
    sha256: sha256(runtime),
    licenseSha256: sha256(license),
    hostSha256: sha256(executable)
  };
  fs.writeFileSync(opts.execPath, runtime);
  fs.writeFileSync(opts.portableRuntime.license, license);
  fs.writeFileSync(bundledHost, 'modified native host fixture');

  const values = new Map();
  opts.registryAdapter = {
    read(key) { return values.get(key); },
    install(key, file) { values.set(key, file); },
    remove(key) { values.delete(key); }
  };
  const {dir, bin, manifest, registry} = registrationFor('chrome', opts);
  const installedHost = path.join(dir, 'TubeLensHost.exe');
  const session = path.join(dir, 'session-802a4eba-adfb-44c7-9858-7c6fbf342a7e.dpapi');
  const readManifest = () => JSON.parse(fs.readFileSync(manifest, 'utf8'));

  runSetup('install', 'chrome', opts);
  fs.writeFileSync(session, 'saved profile ciphertext');
  assert.equal(readManifest().path, bin);
  const legacyLauncher = fs.readFileSync(bin);

  const installer = {...opts, manageExtension: true};
  assert.throws(() => runSetup('install', 'brave', installer), /checksum|sha256|hash/i);
  assert.equal(readManifest().path, bin);
  assert.deepEqual(fs.readFileSync(bin), legacyLauncher);
  assert.equal(fs.existsSync(installedHost), false);
  assert.equal(values.get(registry), manifest);
  assert.equal(fs.readFileSync(session, 'utf8'), 'saved profile ciphertext');
  assert.match(runSetup('check', 'chrome', opts), /registration present/);
  assert.match(runSetup('check', 'brave', opts), /registration shared/);

  fs.writeFileSync(bundledHost, executable);
  assert.match(runSetup('install', 'brave', installer), /Registered/);
  assert.equal(readManifest().path, installedHost);
  assert.deepEqual(fs.readFileSync(installedHost), executable);
  assert.equal(fs.existsSync(bin), false);
  assert.equal(fs.readFileSync(session, 'utf8'), 'saved profile ciphertext');

  fs.unlinkSync(bundledHost);
  assert.match(runSetup('check', 'chrome', opts), /registration present/);
  assert.match(runSetup('check', 'brave', installer), /registration present/);
  assert.match(runSetup('remove', 'brave', installer), /remains/);
  assert.equal(fs.readFileSync(session, 'utf8'), 'saved profile ciphertext');
  assert.match(runSetup('remove', 'chrome', opts), /Removed chrome host/);
  for (const file of [installedHost, manifest, session]) assert.equal(fs.existsSync(file), false);
  assert.equal(values.has(registry), false);
  assert.match(runSetup('check', 'chrome', opts), /registration absent/);
});

test('verified portable runtime survives moved package and is removed with its host', t => {
  const opts = fixture(t, 'linux');
  const {dir, bin, manifest} = registrationFor('chrome', opts);
  const license = path.join(opts.home, 'node.LICENSE');
  const binary = Buffer.from('verified runtime fixture');
  const notices = Buffer.from('license fixture');
  const sha256 = data => createHash('sha256').update(data).digest('hex');
  opts.execPath = path.join(opts.home, 'node');
  opts.portableRuntime = {license, sha256: sha256(binary), licenseSha256: sha256(notices)};
  fs.writeFileSync(opts.execPath, 'wrong runtime');
  fs.writeFileSync(license, notices);
  assert.throws(() => runSetup('install', 'chrome', opts), /package checksums/);
  assert.equal(fs.existsSync(manifest), false);
  fs.writeFileSync(opts.execPath, binary);
  runSetup('install', 'chrome', opts);
  const installed = path.join(dir, '.portable-node');
  assert.deepEqual(fs.readFileSync(installed), binary);
  assert.match(fs.readFileSync(bin, 'utf8'), /\.portable-node/);
  assert.deepEqual(fs.readFileSync(path.join(dir, '.portable-node.LICENSE')), notices);
  fs.unlinkSync(opts.execPath);
  fs.unlinkSync(license);
  assert.match(runSetup('check', 'chrome', opts), /present/);
  runSetup('remove', 'chrome', opts);
  assert.equal(fs.existsSync(installed), false);
  assert.equal(fs.existsSync(path.join(dir, '.portable-node.LICENSE')), false);
});

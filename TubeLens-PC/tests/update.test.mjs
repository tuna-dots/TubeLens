// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {deflateRawSync} from 'node:zlib';
import test from 'node:test';
import {installerExtensionPath, registrationFor, runSetup} from '../setup.mjs';
import {activePayload, nativeParts, registrationLock} from '../native/payload.mjs';
import {manualUrl, runUpdate} from '../native/update.mjs';

const bundle = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(bundle, 'extension', 'manifest.json'), 'utf8'));
const nextVersion = '0.1.49';
const {privateKey, publicKey} = generateKeyPairSync('ed25519');

function fixture(t, browser = 'chrome') {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tubelens-update-'));
  t.after(() => fs.rmSync(home, {recursive: true, force: true}));
  function runtimeFile(name, data) {
    const file = path.join(home, name);
    fs.writeFileSync(file, data);
    return {file, hash: createHash('sha256').update(data).digest('hex')};
  }
  const runtime = runtimeFile('node', 'fixture binary');
  const license = runtimeFile('LICENSE', 'fixture notices');
  const options = {
    home, platform: 'linux', env: {}, uid: process.getuid?.() || null, bundle, manageExtension: true,
    execPath: runtime.file,
    portableRuntime: {license: license.file, sha256: runtime.hash, licenseSha256: license.hash}
  };
  runSetup('install', browser, options);
  const {dir, bin} = registrationFor(browser, options);
  return {dir, bin, options, extension: installerExtensionPath(browser, options)};
}

// The same non-streamed, raw-deflated layout as the release packer's ZIP.
function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name);
    const compressed = deflateRawSync(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, compressed);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50);
    index.writeUInt16LE(0x0314, 4);
    index.writeUInt16LE(20, 6);
    header.copy(index, 8, 6, 28);
    index.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    index.writeUInt32LE(offset, 42);
    central.push(index, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.size, 8);
  end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

test('0.1.40 can upgrade without the new speech adapters but 0.1.41 requires them', async t => {
  const {dir,extension}=fixture(t);
  const previous=activePayload(dir).location;
  fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify({...manifest,version:'0.1.40'}));
  fs.unlinkSync(path.join(previous,'native','speech-providers.mjs'));
  assert.equal(activePayload(dir).version,'0.1.40');
  const update=await runUpdate({type:'updateApply',version:'0.1.40'},{dir,managed:true,...release({version:'0.1.41',tag:'0.1.41'})});
  assert.equal(update.state,'applied');
  const updated=activePayload(dir);
  assert.equal(updated.version,'0.1.41');
  assert.ok(fs.existsSync(path.join(updated.location,'native','speech-providers.mjs')));
});

test('a 0.1.4 installation can upgrade to a payload that requires the local model helper modules',async t=>{
  const {dir,extension}=fixture(t);
  const location=activePayload(dir).location;
  const file=path.join(extension,'manifest.json');
  fs.writeFileSync(file,JSON.stringify({...manifest,version:'0.1.4'}));
  for(const name of ['hardware.mjs','ollama.mjs'])fs.unlinkSync(path.join(location,'native',name));
  assert.equal(activePayload(dir).version,'0.1.4');
  const result=await runUpdate({type:'updateApply',version:'0.1.4'},{dir,managed:true,...release()});
  assert.equal(result.state,'applied');
  const updated=activePayload(dir);
  assert.equal(updated.version,nextVersion);
  for(const name of nativeParts)assert.ok(fs.existsSync(path.join(updated.location,'native',name)));
});

function release({badSignature = false, signed = true, change = () => {}, version = nextVersion, tag = nextVersion} = {}) {
  const files = new Map();
  for (const file of nativeParts) {
    files.set('TubeLens-PC/native/' + file, fs.readFileSync(path.join(bundle, 'native', file)));
  }
  files.set('TubeLens-PC/extension/manifest.json', Buffer.from(JSON.stringify({...manifest, version})));
  files.set('TubeLens-PC/extension/icons/16.png', Buffer.from('new icon'));
  change(files);
  const archive = zip(files);
  const signature = badSignature ? Buffer.alloc(64) : sign(null, archive, privateKey);
  const filename = 'TubeLens-PC-' + tag + '.zip';
  const assetUrl = manualUrl + '/download/desktop-v' + tag + '/' + filename;
  const redirect = 'https://release-assets.githubusercontent.com/github-production-release-asset/fixture';
  const requests = [];
  async function request(url, options) {
    requests.push(url);
    assert.equal(options.credentials, 'omit');
    if (url.startsWith('https://api.github.com/')) {
      const assets = [{name: filename, browser_download_url: assetUrl}];
      if (signed) assets.push({name: filename + '.sig', browser_download_url: assetUrl + '.sig'});
      return Response.json([
        {draft: false, prerelease: true, tag_name: 'desktop-v90.0.0'},
        {draft: false, prerelease: false, tag_name: 'desktop-v' + tag, assets}
      ]);
    }
    if (url === assetUrl + '.sig') return new Response(signature);
    if (url === assetUrl) return Response.redirect(redirect);
    if (url === redirect) return new Response(archive);
    throw Error('Unexpected fixture request');
  }
  return {request, publicKey, requests};
}

function run(type, options, version = manifest.version) {
  return runUpdate({type, version}, options);
}

test('managed installer stages the stable path and updater swaps the signed pair while preserving sessions and runtime', async t => {
  const {dir, bin, options, extension} = fixture(t);
  assert.match(fs.readFileSync(bin, 'utf8'), /launch\.mjs/);
  assert.equal(path.join(dir, 'current', 'extension'), extension);
  assert.equal(activePayload(dir).version, manifest.version);
  const session = path.join(dir, 'session-fixture.dpapi');
  fs.writeFileSync(session, 'encrypted fixture');
  const source = release();
  const args = {dir, managed: true, ...source};
  assert.equal((await run('updateStatus', args)).state, 'current');
  assert.equal(source.requests.length, 0);
  assert.equal((await run('updateCheck', args)).state, 'available');
  assert.equal(source.requests.length, 1);
  const applied = await run('updateApply', args);
  assert.equal(applied.state, 'applied');
  assert.equal(applied.latestVersion, nextVersion);
  assert.equal(applied.restartRequired, true);
  assert.equal(activePayload(dir).version, nextVersion);
  assert.equal(fs.readFileSync(path.join(extension, 'icons', '16.png'), 'utf8'), 'new icon');
  assert.equal(fs.readFileSync(session, 'utf8'), 'encrypted fixture');
  assert.equal(fs.readFileSync(path.join(dir, '.portable-node'), 'utf8'), 'fixture binary');
  assert.equal((await run('updateStatus', args)).state, 'restart');
  assert.equal((await run('updateStatus', args, nextVersion)).state, 'current');
  assert.equal(fs.existsSync(path.join(dir, '.previous-payload')), false);
  runSetup('install', 'chrome', options);
  assert.equal(activePayload(dir).version, nextVersion);
});

test('tampered, unlisted, mismatched, and unsafe signed ZIPs leave the installed files alone', async t => {
  const {dir, extension} = fixture(t);
  const original = fs.readFileSync(path.join(extension, 'manifest.json'));
  for (const options of [
    {badSignature: true},
    {signed: false},
    {version: '0.1.48'},
    {change: files => files.set('TubeLens-PC/extension/../unrelated', Buffer.from('traversal'))},
    {change: files => files.set('TubeLens-PC/extension/ICONS/16.PNG', Buffer.from('colliding path'))},
    {change: files => files.delete('TubeLens-PC/native/host.mjs')}
  ]) {
    const answer = await run('updateApply', {dir, managed: true, ...release(options)});
    assert.equal(answer.state, 'manual');
    assert.equal(answer.latestVersion, nextVersion);
    assert.deepEqual(fs.readFileSync(path.join(extension, 'manifest.json')), original);
    assert.ok(!fs.readdirSync(dir).some(name => name.startsWith('.stage-')));
  }
});

test('registration lock blocks a concurrent apply and is released for retry', async t => {
  const {dir} = fixture(t);
  const releaseLock = registrationLock(dir);
  try {
    const args = {dir, managed: true, ...release()};
    assert.equal((await run('updateApply', args)).state, 'busy');
    assert.equal(activePayload(dir).version, manifest.version);
  } finally {
    releaseLock();
  }
  assert.equal((await run('updateApply', {dir, managed: true, ...release()})).state, 'applied');
});

test('a reinstall restores a complete payload interrupted between directory renames', t => {
  const {dir, options, extension} = fixture(t);
  fs.renameSync(path.join(dir, 'current'), path.join(dir, '.previous-payload'));
  assert.equal(fs.existsSync(extension), false);
  assert.equal(activePayload(dir).version, manifest.version);
  runSetup('install', 'chrome', options);
  assert.equal(activePayload(dir).version, manifest.version);
  assert.ok(fs.existsSync(path.join(extension, 'manifest.json')));
});

test('manual and Firefox installations never download update assets', async t => {
  const {dir, bin, extension} = fixture(t, 'firefox');
  assert.match(fs.readFileSync(bin, 'utf8'), /host\.mjs/);
  assert.equal(extension, path.join(bundle, 'firefox', 'manifest.json'));
  assert.equal(activePayload(dir), null);
  const source = release();
  assert.equal((await run('updateApply', {dir, managed: false, ...source})).state, 'manual');
  assert.equal(source.requests.length, 0);
  assert.equal((await run('updateCheck', {dir, managed: false, ...source})).state, 'manual');
  assert.equal(source.requests.length, 1);
});

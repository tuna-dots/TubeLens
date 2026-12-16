// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';

const legacyParts = ['host.mjs', 'engine.mjs', 'auth.mjs', 'update.mjs', 'payload.mjs'];
const localParts = [...legacyParts, 'hardware.mjs', 'ollama.mjs'];
const vaultParts = [...localParts, 'api-vault.mjs'];
const compatibleParts = [...vaultParts, 'compatible-api.mjs'];
const speechParts = [...compatibleParts, 'speech.mjs'];
const protectedParts = [...speechParts, 'provider-policy.mjs', 'protection.mjs'];
export const nativeParts = [...protectedParts, 'speech-providers.mjs'];
export const extensionId = 'lhihngininnhkoioglgmgdkkaonffomb';
export const currentDirectory = 'current';
const previousDirectory = '.previous-payload';
const required = ['extension/manifest.json', ...nativeParts.map(name => 'native/' + name)];
const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

export function validVersion(value) {
  return typeof value === 'string' && versionPattern.test(value);
}

export function compareVersions(left, right) {
  const rightParts = right.split('.').map(Number);
  for (const [index, part] of left.split('.').map(Number).entries()) {
    if (part !== rightParts[index]) return part - rightParts[index];
  }
  return 0;
}

export function extensionVersion(data) {
  const manifest = JSON.parse(data);
  if (typeof manifest.key !== 'string' || manifest.manifest_version !== 3 || !validVersion(manifest.version)) {
    throw Error('Invalid TubeLens extension manifest');
  }
  const id = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex')
    .slice(0, 32).replace(/./g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
  if (id !== extensionId) throw Error('Unexpected TubeLens extension ID');
  return manifest.version;
}

function owned(location, directory) {
  const stat = fs.lstatSync(location, {throwIfNoEntry: false});
  if (!stat) return false;
  const uid = process.getuid?.();
  if ((directory ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) ||
      (uid != null && (stat.uid !== uid || (stat.mode & 0o022) !== 0))) {
    throw Error('Unexpected managed installation path');
  }
  return true;
}

export function payloadVersion(directory) {
  if (!owned(directory, true)) return null;
  if (!['extension', 'native'].every(name => owned(path.join(directory, name), true)) ||
      !owned(path.join(directory, 'extension', 'manifest.json'), false)) {
    throw Error('Incomplete managed installation');
  }
  const version = extensionVersion(fs.readFileSync(path.join(directory, 'extension', 'manifest.json'), 'utf8'));
  const parts = compareVersions(version, '0.1.5') < 0 ? legacyParts :
    compareVersions(version,'0.1.7') < 0 ? localParts :
    compareVersions(version,'0.1.17') < 0 ? vaultParts :
    compareVersions(version,'0.1.24') < 0 ? compatibleParts :
    compareVersions(version,'0.1.26') < 0 ? speechParts :
    compareVersions(version,'0.1.41') < 0 ? protectedParts : nativeParts;
  if (!parts.every(file => owned(path.join(directory, 'native', file), false))) {
    throw Error('Incomplete managed installation');
  }
  return version;
}

export function payloadPath(name) {
  const parts = name.split('/');
  if (parts.length > 8 || parts.some(part => !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(part) ||
      /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) return false;
  if (parts[0] === 'native') return parts.length === 2 && name.endsWith('.mjs');
  return parts[0] === 'extension' && parts.length >= 2;
}

export function bundlePayload(bundle) {
  const files = new Map();
  function collect(dir, prefix) {
    if (!owned(dir, true)) throw Error('Missing managed package directory');
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const name = prefix + '/' + entry.name;
      const location = path.join(dir, entry.name);
      if (entry.isDirectory() && prefix.startsWith('extension')) collect(location, name);
      else {
        if (!payloadPath(name) || !owned(location, false)) throw Error('Unexpected managed package file');
        files.set(name, fs.readFileSync(location));
      }
    }
  }
  collect(path.join(bundle, 'extension'), 'extension');
  collect(path.join(bundle, 'native'), 'native');
  return files;
}

export function stagePayload(registrationDir, files, version) {
  if (!owned(path.dirname(registrationDir), true) || !owned(registrationDir, true) ||
      !required.every(name => files.has(name)) ||
      extensionVersion(files.get('extension/manifest.json').toString('utf8')) !== version) {
    throw Error('Unexpected managed package');
  }
  const stage = fs.mkdtempSync(path.join(registrationDir, '.stage-'));
  const names = new Set();
  try {
    for (const [name, data] of files) {
      const folded = name.toLowerCase();
      if (!payloadPath(name) || names.has(folded)) throw Error('Unexpected managed package path');
      names.add(folded);
      const dest = path.join(stage, name);
      fs.mkdirSync(path.dirname(dest), {recursive: true, mode: 0o700});
      fs.writeFileSync(dest, data, {flag: 'wx', mode: 0o600, flush: true});
    }
    return stage;
  } catch (error) {
    fs.rmSync(stage, {recursive: true, force: true});
    throw error;
  }
}

export function registrationLock(dir) {
  const lock = path.join(dir, '.registration-lock');
  try {
    fs.mkdirSync(lock, {mode: 0o700});
  } catch (error) {
    if (error.code !== 'EEXIST' || !owned(lock, true)) throw error;
    const [name, ...others] = fs.readdirSync(lock);
    const owner = /^owner-([1-9]\d{0,9})-[a-f0-9-]{36}$/.exec(name);
    if (!owner || others.length) throw error;
    try {
      process.kill(Number(owner[1]), 0);
    } catch (check) {
      if (check.code !== 'ESRCH') throw error;
      // The unique owner name prevents a competing reaper from removing a new lock.
      fs.unlinkSync(path.join(lock, name));
      fs.rmdirSync(lock);
      fs.mkdirSync(lock, {mode: 0o700});
      return markLock(lock);
    }
    throw error;
  }
  return markLock(lock);
}

function markLock(lock) {
  const marker = path.join(lock, 'owner-' + process.pid + '-' + randomUUID());
  try {
    fs.writeFileSync(marker, '', {flag: 'wx', mode: 0o600});
  } catch (error) {
    fs.rmdirSync(lock);
    throw error;
  }
  return () => {
    fs.unlinkSync(marker);
    fs.rmdirSync(lock);
  };
}

// Keep the prior complete payload until the staged directory is in place. A bootstrap
// started inside the rename window can still use the prior payload.
export function activePayload(dir) {
  if (!owned(path.dirname(dir), true) || !owned(dir, true)) return null;
  for (const name of [currentDirectory, previousDirectory]) {
    const location = path.join(dir, name);
    const version = payloadVersion(location);
    if (version) return {location, version};
  }
  return null;
}

export function restorePayload(dir) {
  const current = path.join(dir, currentDirectory);
  if (!payloadVersion(current)) {
    const previous = path.join(dir, previousDirectory);
    if (payloadVersion(previous)) fs.renameSync(previous, current);
  }
}

// The caller holds the registration lock and owns the freshly staged directory.
export function replacePayload(dir, stage) {
  const current = path.join(dir, currentDirectory);
  const previous = path.join(dir, previousDirectory);
  if (payloadVersion(current)) {
    if (payloadVersion(previous)) fs.rmSync(previous, {recursive: true});
    fs.renameSync(current, previous);
  }
  try {
    fs.renameSync(stage, current);
  } catch (error) {
    if (payloadVersion(previous)) fs.renameSync(previous, current);
    throw error;
  }
  // Antivirus or a running extension may temporarily hold a handle to old files.
  try { if (payloadVersion(previous)) fs.rmSync(previous, {recursive: true}); } catch {}
}

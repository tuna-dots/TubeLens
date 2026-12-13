// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import {verify} from 'node:crypto';
import {basename} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {
  activePayload, compareVersions, currentDirectory, payloadPath, registrationLock, replacePayload,
  stagePayload, validVersion
} from './payload.mjs';

export const manualUrl = 'https://github.com/tuna-dots/TubeLens/releases';
const releaseApi = 'https://api.github.com/repos/tuna-dots/TubeLens/releases?per_page=30';
const signingKey = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAtOnq8k+H7amMtm3DcVtphswNPeOI3og2B8hYXDx3t/E=\n-----END PUBLIC KEY-----';
const archiveLimit = 8 * 1024 * 1024;
const commands = new Set(['updateStatus', 'updateCheck', 'updateApply']);
const assetHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);

export function isUpdateCommand(type) {
  return commands.has(type);
}

function assetsFor(version) {
  const file = 'TubeLens-PC-' + version + '.zip';
  const archive = manualUrl + '/download/desktop-v' + version + '/' + file;
  return {file, archive, signature: archive + '.sig'};
}

async function boundedBody(response, limit) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw Error('Unavailable release');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) throw Error('Release exceeds size limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
}

async function fetchAsset(url, limit, request, signal) {
  const options = {signal, redirect: 'manual', credentials: 'omit', cache: 'no-store'};
  let response = await request(url, options);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) throw Error('Missing asset redirect');
    const target = new URL(location);
    if (target.protocol !== 'https:' || target.port || target.username || target.password ||
        !assetHosts.has(target.hostname) || !target.pathname.startsWith('/github-production-release-asset')) {
      throw Error('Unexpected asset redirect');
    }
    response = await request(target.href, {...options, redirect: 'error'});
  }
  return boundedBody(response, limit);
}

async function newerRelease(currentVersion, request, signal) {
  const response = await request(releaseApi, {signal, redirect: 'error', cache: 'no-store',
    credentials: 'omit', headers: {Accept: 'application/vnd.github+json'}});
  const releases = JSON.parse((await boundedBody(response, 2_000_000)).toString('utf8'));
  if (!Array.isArray(releases)) throw Error('Invalid release list');
  let latest;
  for (const release of releases) {
    if (release?.draft !== false || release.prerelease !== false ||
        typeof release.tag_name !== 'string' || !release.tag_name.startsWith('desktop-v')) continue;
    const version = release.tag_name.slice('desktop-v'.length);
    if (!validVersion(version) || compareVersions(version, latest?.version ?? currentVersion) <= 0) continue;
    const {file, archive, signature} = assetsFor(version);
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const hasAsset = (name, url) => assets.some(asset => asset?.name === name && asset.browser_download_url === url);
    latest = {version, signed: hasAsset(file, archive) && hasAsset(file + '.sig', signature)};
  }
  return latest;
}

// Read the ZIP emitted by the release packer. Never extract other archive members.
// Reject unsupported variants before staging the extension and native files.
export function signedPayload(archive, signature, publicKey = signingKey) {
  if (signature.length !== 64 || archive.length > archiveLimit || !verify(null, archive, publicKey, signature)) {
    throw Error('Invalid TubeLens release signature');
  }
  const end = archive.length - 22;
  if (end < 0 || archive.readUInt32LE(end) !== 0x06054b50 || archive.readUInt32LE(end + 4) !== 0 ||
      archive.readUInt16LE(end + 20) !== 0) throw Error('Unsupported ZIP end record');
  const entries = archive.readUInt16LE(end + 10);
  const index = archive.readUInt32LE(end + 16);
  if (entries > 512 || entries !== archive.readUInt16LE(end + 8) ||
      index + archive.readUInt32LE(end + 12) !== end) throw Error('Unsupported ZIP index');
  const names = new Set();
  const files = new Map();
  let cursor = index;
  let expanded = 0;
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > end || archive.readUInt32LE(cursor) !== 0x02014b50) throw Error('Invalid ZIP index entry');
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const compressed = archive.readUInt32LE(cursor + 20);
    const size = archive.readUInt32LE(cursor + 24);
    const length = archive.readUInt16LE(cursor + 28);
    const recordEnd = cursor + 46 + length + archive.readUInt16LE(cursor + 30) + archive.readUInt16LE(cursor + 32);
    const type = (archive.readUInt32LE(cursor + 38) >>> 16) & 0o170000;
    const offset = archive.readUInt32LE(cursor + 42);
    if (recordEnd > end || offset + 30 > index || flags & ~0x0800 || ![0, 8].includes(method) ||
        ![0, 0o100000].includes(type) || archive.readUInt16LE(cursor + 34) !== 0) throw Error('Unsupported ZIP entry');
    const rawName = archive.subarray(cursor + 46, cursor + 46 + length);
    const name = rawName.toString('utf8');
    const folded = name.toLowerCase();
    if (!/^TubeLens-PC\/(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(name) ||
        names.has(folded)) throw Error('Unexpected ZIP path');
    names.add(folded);
    const dataStart = offset + 30 + length + archive.readUInt16LE(offset + 28);
    if (dataStart + compressed > index || archive.readUInt32LE(offset) !== 0x04034b50 ||
        archive.readUInt16LE(offset + 6) !== flags || archive.readUInt16LE(offset + 8) !== method ||
        !archive.subarray(offset + 14, offset + 26).equals(archive.subarray(cursor + 16, cursor + 28)) ||
        archive.readUInt16LE(offset + 26) !== length ||
        !archive.subarray(offset + 30, offset + 30 + length).equals(rawName)) throw Error('Invalid local ZIP entry');
    cursor = recordEnd;
    const relative = name.slice('TubeLens-PC/'.length);
    if (!relative.startsWith('extension/') && !relative.startsWith('native/')) continue;
    expanded += size;
    if (!payloadPath(relative) || expanded > archiveLimit) throw Error('Unsupported managed package file');
    const compressedData = archive.subarray(dataStart, dataStart + compressed);
    const data = method === 0 ? compressedData : inflateRawSync(compressedData, {maxOutputLength: Math.max(1, size)});
    if (data.length !== size) throw Error('Invalid ZIP entry length');
    files.set(relative, data);
  }
  if (cursor !== end) throw Error('Unexpected ZIP index content');
  return files;
}

export async function runUpdate(message, {dir, managed, request = fetch, publicKey = signingKey} = {}) {
  const {type, version: currentVersion} = message;
  if (!isUpdateCommand(type) || !validVersion(currentVersion)) throw Error('Invalid update request');
  const status = (state, fields) => ({state, currentVersion, managed: Boolean(managed), manualUrl, ...fields});
  let installed;
  if (managed) {
    try { installed = activePayload(dir); } catch { return status('manual', {managed: false}); }
    if (!installed) return status('manual', {managed: false});
    if (compareVersions(installed.version, currentVersion) > 0) {
      return status('restart', {latestVersion: installed.version, restartRequired: true});
    }
    if (compareVersions(installed.version, currentVersion) < 0 || basename(installed.location) !== currentDirectory) {
      return status('manual', {managed: false});
    }
  }
  if (type === 'updateStatus') return status(managed ? 'current' : 'manual');
  if (type === 'updateApply' && !managed) return status('manual');
  const signal = AbortSignal.timeout(18_000);
  let latest;
  try {
    latest = await newerRelease(currentVersion, request, signal);
  } catch {
    return status('unavailable');
  }
  const checkedAt = Date.now();
  if (!latest) return status('current', {checkedAt});
  const fields = {latestVersion: latest.version, checkedAt};
  if (!managed || !latest.signed) return status('manual', fields);
  if (type === 'updateCheck') return status('available', fields);

  const {archive, signature} = assetsFor(latest.version);
  let stage;
  let unlock;
  try {
    const proof = await fetchAsset(signature, 64, request, signal);
    if (proof.length !== 64) return status('manual', fields);
    const zip = await fetchAsset(archive, archiveLimit, request, signal);
    const files = signedPayload(zip, proof, publicKey);
    try {
      unlock = registrationLock(dir);
    } catch (error) {
      if (error.code === 'EEXIST') return status('busy', fields);
      throw error;
    }
    const disk = activePayload(dir);
    if (!disk || compareVersions(disk.version, currentVersion) < 0) return status('manual', fields);
    if (compareVersions(disk.version, currentVersion) > 0) {
      return status('restart', {...fields, latestVersion: disk.version, restartRequired: true});
    }
    stage = stagePayload(dir, files, latest.version);
    replacePayload(dir, stage);
    return status('applied', {...fields, restartRequired: true});
  } catch {
    return status('manual', fields);
  } finally {
    try {
      if (stage) fs.rmSync(stage, {recursive: true, force: true});
    } finally {
      unlock?.();
    }
  }
}

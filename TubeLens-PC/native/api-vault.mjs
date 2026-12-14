// SPDX-License-Identifier: GPL-3.0-only
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { WindowsSessionStore } from './auth.mjs';
import { compatibleBaseUrl, compatibleModelPattern, validCompatibleKey } from './compatible-api.mjs';

const profilePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const providerPattern = /^[a-z][a-z0-9-]{0,31}(?![\s\S])/u;
const validKey = key => typeof key === 'string' && key.length > 0 && key.length <= 1024
  && !/[^A-Za-z0-9_.-]/u.test(key);

function credentialId(profile, provider, baseUrl) {
  if (typeof profile !== 'string' || profile.length !== 36 || !profilePattern.test(profile)
    || typeof provider !== 'string' || !providerPattern.test(provider)) {
    throw new Error('Invalid API key storage scope');
  }
  // The DPAPI store uses a UUID for both its file name and its encryption entropy.
  const scope = profile + '\0' + provider;
  const digest = createHash('sha256').update(baseUrl === undefined
    ? 'TubeLens API key v1\0' + scope
    : 'TubeLens API key v2\0' + scope + '\0' + baseUrl).digest();
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString('hex', 0, 16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function createApiVault(registrationDirectory) {
  function store(profile, provider, baseUrl) {
    if (process.platform !== 'win32') throw new Error('Secure API key storage is available only on Windows');
    if (baseUrl !== undefined && compatibleBaseUrl(provider, provider === 'custom' ? baseUrl : undefined) !== baseUrl) {
      throw new Error('Invalid API key storage scope');
    }
    return new WindowsSessionStore(join(registrationDirectory, 'api-keys'), credentialId(profile, provider, baseUrl));
  }

  function validRecord(record, baseUrl) {
    if (baseUrl === undefined) return validKey(record.key);
    return validCompatibleKey(record.key) && (record.model === undefined
      || typeof record.model === 'string' && compatibleModelPattern.test(record.model));
  }

  return Object.freeze({
    async read(profile, provider, baseUrl) {
      const credential = store(profile, provider, baseUrl);
      try {
        const record = await credential.read();
        if (record === null) return undefined;
        if (!validRecord(record, baseUrl)) throw new Error('Invalid API key record');
        return baseUrl === undefined ? record.key : record;
      } catch {
        throw new Error('Could not read saved API key');
      }
    },
    async write(profile, provider, key, baseUrl, model) {
      const record = model === undefined ? { key } : { key, model };
      if (!validRecord(record, baseUrl)) throw new Error('Invalid API key');
      const credential = store(profile, provider, baseUrl);
      try {
        await credential.write(record);
      } catch {
        throw new Error('Could not save API key');
      }
    },
    async erase(profile, provider, baseUrl) {
      const credential = store(profile, provider, baseUrl);
      try {
        await credential.clear();
      } catch {
        throw new Error('Could not erase saved API key');
      }
    },
  });
}

export const apiVault = createApiVault(dirname(process.argv[1] ?? ''));

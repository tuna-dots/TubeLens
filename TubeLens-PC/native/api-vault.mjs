// SPDX-License-Identifier: GPL-3.0-only
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { WindowsSessionStore } from './auth.mjs';

const profilePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const providerPattern = /^[a-z][a-z0-9-]{0,31}(?![\s\S])/u;
const validKey = key => typeof key === 'string' && key.length > 0 && key.length <= 1024
  && !/[^A-Za-z0-9_.-]/u.test(key);

function credentialId(profile, provider) {
  if (typeof profile !== 'string' || profile.length !== 36 || !profilePattern.test(profile)
    || typeof provider !== 'string' || !providerPattern.test(provider)) {
    throw new Error('Invalid API key storage scope');
  }
  // The DPAPI store uses a UUID for both its file name and its encryption entropy.
  const digest = createHash('sha256').update('TubeLens API key v1\0' + profile + '\0' + provider).digest();
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.toString('hex', 0, 16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function createApiVault(registrationDirectory) {
  function store(profile, provider) {
    if (process.platform !== 'win32') throw new Error('Secure API key storage is available only on Windows');
    return new WindowsSessionStore(join(registrationDirectory, 'api-keys'), credentialId(profile, provider));
  }

  return Object.freeze({
    async read(profile, provider) {
      const credential = store(profile, provider);
      try {
        const record = await credential.read();
        if (record === null) return undefined;
        if (!validKey(record.key)) throw new Error('Invalid API key record');
        return record.key;
      } catch {
        throw new Error('Could not read saved API key');
      }
    },
    async write(profile, provider, key) {
      if (!validKey(key)) throw new Error('Invalid API key');
      const credential = store(profile, provider);
      try {
        await credential.write({ key });
      } catch {
        throw new Error('Could not save API key');
      }
    },
    async erase(profile, provider) {
      const credential = store(profile, provider);
      try {
        await credential.clear();
      } catch {
        throw new Error('Could not erase saved API key');
      }
    },
  });
}

export const apiVault = createApiVault(dirname(process.argv[1] ?? ''));

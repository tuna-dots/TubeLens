// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApiVault } from '../native/api-vault.mjs';

const windows = process.platform === 'win32';
const key = 'sk-fictitious-vault-fixture-key';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'tubelens-api-vault-'));
  const credentials = join(directory, 'api-keys');
  t.after(async () => {
    try {
      for (const name of await readdir(credentials)) await unlink(join(credentials, name));
      await rmdir(credentials);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await rmdir(directory);
  });
  return { directory, credentials, profile: randomUUID(), vault: createApiVault(directory) };
}

test('saved keys stay encrypted and are isolated by profile and provider', { skip: !windows }, async t => {
  const { directory, credentials, profile, vault } = await fixture(t);
  assert.equal(await vault.read(profile, 'api'), undefined);
  await vault.write(profile, 'api', key);
  const [name] = await readdir(credentials);
  const ciphertext = await readFile(join(credentials, name));
  assert.equal(ciphertext.includes(Buffer.from(key)), false);
  assert.equal(await createApiVault(directory).read(profile, 'api'), key);
  assert.equal(await vault.read(randomUUID(), 'api'), undefined);
  assert.equal(await vault.read(profile, 'anthropic'), undefined);

  const replacement = 'sk-fictitious-replacement-key';
  await vault.write(profile, 'api', replacement);
  assert.equal(await vault.read(profile, 'api'), replacement);
  await vault.erase(profile, 'api');
  await vault.erase(profile, 'api');
  assert.equal(await createApiVault(directory).read(profile, 'api'), undefined);
  assert.deepEqual(await readdir(credentials), []);
});

test('ciphertext copied to a different provider cannot be decrypted', { skip: !windows }, async t => {
  const { credentials, profile, vault } = await fixture(t);
  await vault.write(profile, 'api', key);
  const [first] = await readdir(credentials);
  await vault.write(profile, 'anthropic', 'sk-ant-fictitious-vault-fixture-key');
  const second = (await readdir(credentials)).find(name => name !== first);
  await writeFile(join(credentials, second), await readFile(join(credentials, first)));
  await assert.rejects(vault.read(profile, 'anthropic'), /Could not read saved API key/);
  await vault.erase(profile, 'anthropic');
  assert.equal(await vault.read(profile, 'api'), key);
});

test('unsafe scopes are rejected before touching storage', { skip: !windows }, async t => {
  const { directory, profile, vault } = await fixture(t);
  await assert.rejects(vault.write('../' + profile, 'api', key), /Invalid API key storage scope/);
  await assert.rejects(vault.write(profile, '../api', key), /Invalid API key storage scope/);
  await assert.rejects(vault.write(profile, 'api\n', key), /Invalid API key storage scope/);
  await assert.rejects(vault.write(profile, 'api', ''), /Invalid API key/);
  assert.deepEqual(await readdir(directory), []);
});

test('other platforms have no persistent fallback', { skip: windows }, async t => {
  const { directory, profile, vault } = await fixture(t);
  await assert.rejects(vault.write(profile, 'api', key), /available only on Windows/);
  await assert.rejects(vault.read(profile, 'api'), /available only on Windows/);
  await assert.rejects(vault.erase(profile, 'api'), /available only on Windows/);
  assert.deepEqual(await readdir(directory), []);
});

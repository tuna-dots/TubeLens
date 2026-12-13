// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { link, mkdtemp, readFile, readdir, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WindowsSessionStore } from '../native/auth.mjs';

const windowsOnly = { skip: process.platform !== 'win32' };

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'tubelens-session-'));
  t.after(async () => {
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });
  const profile = randomUUID();
  const file = join(directory, 'session-' + profile + '.dpapi');
  const store = new WindowsSessionStore(directory, profile);
  return { directory, profile, file, store };
}

test('Windows session storage round-trips and replaces encrypted fixture records', windowsOnly, async (t) => {
  const { directory, profile, file, store } = await fixture(t);
  assert.equal(await store.read(), null);
  const first = { refresh: 'fixture-refresh-비밀', access: 'fixture-access', expires: 123456 };
  await store.write(first);
  assert.equal((await readFile(file)).includes(Buffer.from(first.refresh)), false);
  assert.deepEqual(await new WindowsSessionStore(directory, profile).read(), first);

  const second = { ...first, refresh: 'fixture-rotated' };
  await store.write(second);
  assert.deepEqual(await store.read(), second);
  assert.deepEqual(await readdir(directory), ['session-' + profile + '.dpapi']);
  await store.clear();
  await store.clear();
  assert.equal(await store.read(), null);
});

test('Windows session storage rejects corrupted data and ciphertext copied from another profile', windowsOnly, async (t) => {
  const { directory, file, store } = await fixture(t);
  const otherProfile = randomUUID();
  const otherFile = join(directory, 'session-' + otherProfile + '.dpapi');
  const otherStore = new WindowsSessionStore(directory, otherProfile);
  await store.write({ refresh: 'fixture-token' });
  const ciphertext = await readFile(file);
  await writeFile(otherFile, ciphertext);
  await assert.rejects(otherStore.read(), /Could not read Windows session/);
  ciphertext[ciphertext.length - 1] ^= 1;
  await writeFile(file, ciphertext);
  await assert.rejects(store.read(), /Could not read Windows session/);
  await store.clear();
  assert.equal(await store.read(), null);
});

test('Windows session storage rejects unsafe profile and file paths', windowsOnly, async (t) => {
  const { directory, profile, file, store } = await fixture(t);
  for (const invalid of ['../' + profile, profile + '\n', 'A0000000-0000-4000-8000-000000000000', '.']) {
    assert.throws(() => new WindowsSessionStore(directory, invalid), /Invalid session profile/);
  }
  assert.throws(() => new WindowsSessionStore('relative', profile), /Unsafe session storage path/);
  const original = join(directory, 'original');
  await writeFile(original, 'fictitious data');
  await link(original, file);
  await assert.rejects(store.read(), /Could not read Windows session/);
  await assert.rejects(store.write({ refresh: 'fixture-token' }), /Could not write Windows session/);
  await assert.rejects(store.clear(), /Could not clear Windows session/);
  assert.equal(await readFile(original, 'utf8'), 'fictitious data');
});

test('Windows session storage rejects a directory junction', windowsOnly, async (t) => {
  const { directory, profile } = await fixture(t);
  const junction = join(directory, 'junction');
  try {
    await symlink(directory, junction, 'junction');
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    return t.skip('The runtime denied permission to create a junction');
  }
  const redirected = new WindowsSessionStore(junction, profile);
  await assert.rejects(redirected.read(), /Could not read Windows session/);
});

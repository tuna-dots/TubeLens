// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const stateSource = readFileSync(new URL('../extension/update-notes-state.js', import.meta.url), 'utf8');
const notesSource = readFileSync(new URL('../extension/update-notes.js', import.meta.url), 'utf8');
const {version} = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
const previousVersion = '0.1.20';

function storage(initial = {}) {
  let values = structuredClone(initial);
  return {
    get: async keys => Object.fromEntries(keys.map(key => [key, values[key]])),
    set: async patch => { values = {...values, ...structuredClone(patch)}; },
  };
}

function start(data, current = version) {
  const worker = vm.createContext({});
  vm.runInContext(stateSource, worker);
  return worker.TubeLensUpdateNotesState.create(data, current);
}

test('an upgrade leaves pending notes that only one tab may claim after a browser restart', async () => {
  const data = storage();
  await start(data).observe({reason: 'update', previousVersion});
  const restarted = start(data);
  assert.deepEqual(await Promise.all([restarted.claim(), restarted.claim()]), [version, null]);
  await start(data).observe({reason: 'update', previousVersion});
  assert.equal(await start(data).claim(), null);
});

test('a blank first install stays quiet after later configuration and same-version reloads', async () => {
  const data = storage();
  await start(data).observe({reason: 'install'});
  await data.set({settings: {provider: 'chatgpt'}});
  const reloaded = start(data);
  await reloaded.observe({reason: 'update', previousVersion: version});
  assert.equal(await reloaded.claim(), null);
});

test('an unpacked upgrade can recover from older state without an install event', async () => {
  const data = storage({settings: {provider: 'chatgpt'}});
  assert.equal(await start(data).claim(), version);
  assert.equal(await start(data).claim(), null);

  const cachedUpdate = storage({updateCache: {version: previousVersion}});
  assert.equal(await start(cachedUpdate).claim(), version);

  const oldMarker = storage();
  await start(oldMarker, previousVersion).observe({reason: 'install'});
  assert.equal(await start(oldMarker).claim(), version);
});

test('a late install event can recover a previous version after a tab started first', async () => {
  const state = start(storage());
  assert.equal(await state.claim(), null);
  await state.observe({reason: 'update', previousVersion});
  assert.equal(await state.claim(), version);
});

test('release notes match the extension manifest and render in every supported locale', () => {
  const window = vm.createContext({});
  vm.runInContext(notesSource, window);
  const document = {createElement: tag => ({tag, children: [], append(...items) { this.children.push(...items); }})};
  const notes = window.TubeLensUpdateNotes;
  const summaries = new Set();
  assert.equal(notes.version, version);
  for (const locale of ['ko', 'en', 'ja', 'es', 'zh-Hans', 'zh-Hant', 'pt', 'fr', 'de', 'it', 'ru', 'hi', 'id', 'vi', 'th', 'ar', 'tr']) {
    const section = notes.render(document, locale);
    const [heading, list] = section.children;
    assert.equal(section.lang, locale);
    assert.equal(section.dir, locale === 'ar' ? 'rtl' : 'ltr');
    assert.equal(heading.children[0].textContent, `TubeLens ${version}`);
    assert.equal(list.children.length, 2);
    const lines = list.children.map(item => {
      assert.equal(item.tag, 'li');
      assert.ok(item.textContent.trim());
      assert.doesNotMatch(item.textContent, /%s|[\p{Cc}\u202a-\u202e\u2066-\u2069]/u);
      return item.textContent;
    });
    summaries.add(lines.join('\n'));
  }
  assert.equal(summaries.size, 17);
});

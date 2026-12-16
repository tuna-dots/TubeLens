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
  const [notice, duplicate] = await Promise.all([restarted.claim(), restarted.claim()]);
  assert.equal(notice.version, version);
  assert.equal(notice.from, previousVersion);
  assert.equal(duplicate, null);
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
  assert.equal((await start(data).claim()).version, version);
  assert.equal(await start(data).claim(), null);

  const cachedUpdate = storage({updateCache: {version: previousVersion}});
  assert.equal((await start(cachedUpdate).claim()).version, version);

  const oldMarker = storage();
  await start(oldMarker, previousVersion).observe({reason: 'install'});
  assert.equal((await start(oldMarker).claim()).version, version);
});

test('a late install event can recover a previous version after a tab started first', async () => {
  const state = start(storage());
  assert.equal(await state.claim(), null);
  await state.observe({reason: 'update', previousVersion});
  assert.equal((await state.claim()).version, version);
});

test('two installs before the first view preserve the last seen release', async () => {
  const data = storage({updateNotesState:{version:'0.1.34', pending:'0.1.34',from:'0.1.17'}});
  await start(data).observe({reason:'update',previousVersion:'0.1.34'});
  const notice = await start(data).claim();
  assert.equal(notice.from, '0.1.17');
  assert.equal(await start(data).claim(), null);
});

test('all releases render in newest-first order in every supported language', () => {
  const window = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../extension/update-history.js', import.meta.url),'utf8'), window);
  vm.runInContext(notesSource, window);
  const document = {createElement: tag => ({tag, children: [], setAttribute(k,v){this[k]=v;}, append(...items) { this.children.push(...items); }})};
  const notes = window.TubeLensUpdateNotes;
  const summaries = new Map();
  assert.equal(notes.version, version);
  for (const locale of ['ko','en','ja','es','zh-Hans','zh-Hant','pt','fr','de','it','ru','hi','id','vi','th','ar','tr']) {
    const history = window.TubeLensHistory(locale);
    const section = notes.render(document, locale, {history,from:'0.1.22'});
    const [,scroll] = section.children;
    assert.equal(section.lang, locale);
    assert.equal(section.dir, locale === 'ar' ? 'rtl' : 'ltr');
    assert.equal(scroll.tabIndex, 0);
    assert.equal(scroll.children.length,history.length+1);
    assert.ok(scroll.children.length >= 21);
    assert.equal(scroll.children.at(-1).children[0].children[0].textContent,'0.1.1');
    let last=Infinity;
    for(const [i,entry] of scroll.children.entries()){
      const [label,list]=entry.children;
      const name=label.children[0].textContent;
      if(!i)assert.equal(name,'TubeLens '+version);
      const n=Number(name.split('.').at(-1));
      assert.ok(n<last,name);
      last=n;
      assert.equal(label.children.length,name==='0.1.22'?2:1);
      assert.ok(list.children.length);
      const lines = list.children.map(item => {
        assert.equal(item.tag,'li');
        assert.ok(item.textContent.trim());
        assert.doesNotMatch(item.textContent, /%s|[\p{Cc}\u202a-\u202e\u2066-\u2069]/u);
        return item.textContent;
      });
      if(!summaries.has(name))summaries.set(name,new Set());
      summaries.get(name).add(lines.join('\n'));
    }
  }
  for(const [name,translations] of summaries)assert.equal(translations.size,17,name);
  assert.deepEqual(window.TubeLensHistory('__proto__'),window.TubeLensHistory('en'));
});

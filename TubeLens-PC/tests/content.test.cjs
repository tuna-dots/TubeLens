// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {decodeTrack, page, parseCapture, rank, settings, uniqueBatch} = require('../extension/content.js');
test('custom order keeps scripts distinct and generated tracks last', () => {
  const {language} = require('../extension/content.js');
  const opts = settings({captionPriority:['es','ja','ja','zh-Hant',null,'not-an-option'],allowAutoCaptions:'true'});
  assert.deepEqual(opts.captionPriority,['es','ja','zh-Hant']);
  assert.equal(opts.allowAutoCaptions,false);
  assert.equal(language('ko-KR'),'ko');
  assert.equal(language('zh-TW'),'zh-Hant');
  assert.equal(language('zh-CN'),'zh-Hans');
  assert.equal(rank('zh-HK',opts.captionPriority),2);
  assert.ok(rank('ko',opts.captionPriority)<rank('es',opts.captionPriority,true));
});

test('translation requires explicit consent and automatic enablement', () => {
  assert.equal(settings({enabled: 'yes', consent: 1}).enabled, false);
  assert.equal(settings({enabled: 'yes', consent: 1}).consent, false);
  assert.equal(settings({target: 'fr'}).target, 'fr');
  assert.equal(settings({target: 'zh-TW'}).target, 'ko');
});

test('bilingual display defaults to translation first and respects a saved original-first preference', () => {
  assert.equal(settings().dual, true);
  assert.equal(settings().displayOrder, 'translation-first');
  assert.equal(settings({displayOrder: 'invalid'}).displayOrder, 'translation-first');
  assert.equal(settings({dual: false, displayOrder: 'original-first'}).displayOrder, 'original-first');
});

test('paths distinguish video pages and chat without accepting arbitrary hosts', () => {
  assert.deepEqual(page(new URL('https://www.youtube.com/watch?v=unit-video')), {id: 'unit-video'});
  assert.deepEqual(page(new URL('https://m.youtube.com/shorts/unit-video')), {id: 'unit-video'});
  assert.deepEqual(page(new URL('https://www.youtube.com/live_chat_replay?v=unrelated')), {chat: true});
  assert.deepEqual(page(new URL('https://www.youtube.com/redirect?v=arbitrary')), {});
  assert.deepEqual(page(new URL('https://www.youtube.com.example.com/watch?v=arbitrary')), {});
});

test('batches enforce unique lines and the total character limit', () => {
  assert.deepEqual(uniqueBatch(['', 'a', 'a', 'b']), ['a', 'b']);
  assert.equal(uniqueBatch(Array.from({length: 14}, (_, n) => String(n))).length, 12);
  assert.deepEqual(uniqueBatch(['a'.repeat(6001), 'b'.repeat(5999), 'cc', 'd']).map(text => text.length), [5999, 1]);
});

test('timed text parses valid native cue formats and rejects invalid intervals', () => {
  assert.deepEqual(decodeTrack(JSON.stringify({events: [
    {tStartMs: 2000, dDurationMs: 3000, segs: [{utf8: ' hello\u200b '}, {utf8: 'world'}]},
    {tStartMs: -1000, dDurationMs: 5000, segs: [{utf8: 'invalid'}]},
    {tStartMs: 5000, dDurationMs: 200000, segs: [{utf8: 'too long'}]},
  ]})), [{start: 2, end: 5, value: 'hello world'}]);
  assert.deepEqual(decodeTrack('WEBVTT\n\n00:01.000 --> 00:03.500\n<i>Text</i> &amp; more\n'), [
    {start: 1, end: 3.5, value: 'Text & more'},
  ]);
  assert.deepEqual(decodeTrack('text outside a timed track'), []);
});

test('capture must belong to the current video and specify a valid track language', () => {
  const detail = {id: 'video-a', lang: 'ja', body: 'WEBVTT\n\n00:00.000 --> 00:04.000\nTest'};
  assert.equal(parseCapture(JSON.stringify(detail), 'video-b'), undefined);
  assert.equal(parseCapture(JSON.stringify({...detail, lang: 'ja&kind=asr'}), 'video-a'), undefined);
  assert.equal(parseCapture(detail, 'video-a'), undefined);
  assert.equal(parseCapture(JSON.stringify(detail), 'video-a').rows.length, 1);
  assert.deepEqual(['en-US', 'es', 'ja', 'ko'].sort((a, b) => rank(a) - rank(b)), ['ko', 'ja', 'en-US', 'es']);
});

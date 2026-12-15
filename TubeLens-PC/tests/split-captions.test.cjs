// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { splitCaptionText } = require('../extension/track.js');

test('assigns more translated text to a longer cue at Korean word boundaries', () => {
  const text = '오늘 날씨가 맑아서 가까운 공원까지 천천히 걸어갔어요.';
  const fragments = splitCaptionText(text, [1, 4], 'ko-KR');
  assert.deepEqual(fragments, ['오늘 날씨가 ', '맑아서 가까운 공원까지 천천히 걸어갔어요.']);
  assert.equal(fragments.join(''), text);
});

test('prefers a nearby sentence boundary and retains exact whitespace', () => {
  const text = '첫 문장은 여기까지.  두 번째 문장을 여기서 시작해요.';
  const fragments = splitCaptionText(text, [1, 1], 'ko');
  assert.deepEqual(fragments, ['첫 문장은 여기까지.  ', '두 번째 문장을 여기서 시작해요.']);
  assert.equal(fragments.join(''), text);
});

test('leaves spare cues empty without breaking emoji or combining marks', () => {
  const text = '👩🏽‍💻 e\u0301';
  const fragments = splitCaptionText(text, [1, 1, 1, 1, 1], 'en');
  assert.equal(fragments.length, 5);
  assert.deepEqual(fragments.filter(Boolean), ['👩🏽‍💻 ', 'e\u0301']);
  assert.equal(fragments.join(''), text);
});

test('segments Japanese words without separating punctuation from the preceding phrase', () => {
  const text = '今日は晴れです。明日は雨が降ります。';
  assert.deepEqual(splitCaptionText(text, [1, 1], 'ja-JP'),
    ['今日は晴れです。', '明日は雨が降ります。']);
});

test('returns the requested number of fragments for empty or unsplittable text', () => {
  assert.deepEqual(splitCaptionText('반가워요', [], 'ko'), []);
  assert.deepEqual(splitCaptionText('', [1, 1], 'ko'), ['', '']);
  assert.deepEqual(splitCaptionText('반가워요', [1, 1], 'ko'), ['반가워요', '']);
});

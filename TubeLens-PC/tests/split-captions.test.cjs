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

test('keeps common Korean dependent nouns and auxiliary verbs together', () => {
  const cases = [
    ['지금 시작할 수 있어요. 내일 오전에도 가능해요.', '시작할 수 있어요.'],
    ['오늘은 여기서 멈추는 것 같아요. 다음에 다시 봐요.', '멈추는 것 같아요.'],
    ['이 작품은 한번 봐 보세요. 정말 좋아요.', '봐 보세요.'],
    ['아직은 미루고 있어요, 내일부터 시작해요.', '미루고 있어요,'],
  ];
  for (const [text, phrase] of cases) {
    for (const durations of [[1, 4], [5, 3, 1], [2, 3, 2, 1]]) {
      const fragments = splitCaptionText(text, durations, 'ko-KR');
      assert.equal(fragments.length, durations.length);
      assert.equal(fragments.join(''), text);
      assert.ok(fragments.some(fragment => fragment.includes(phrase)), fragments.join('|'));
    }
  }
});

test('holds a short Korean phrase whole when the player has several slots', () => {
  assert.deepEqual(splitCaptionText('할 수 없어요.', [1, 1, 1], 'ko'), ['할 수 없어요.', '', '']);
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

test('prefers sentence boundaries in Arabic and Hindi and segments Thai without spaces', () => {
  const cases = [
    ['ar', 'هل نبدأ الآن؟ ', 'نعم، أمامنا وقت كاف.'],
    ['hi', 'क्या हम तैयार हैं। ', 'हाँ, अब शुरू करते हैं।'],
    ['th', 'วันนี้ฉันไปโรงเรียน', 'พรุ่งนี้กลับบ้าน'],
  ];
  for (const [lang, first, second] of cases) {
    assert.deepEqual(splitCaptionText(first + second, [1, 1], lang), [first, second]);
  }
});

test('keeps articles, grouped numbers and units attached at a subtitle boundary', () => {
  for (const [language, text, phrase] of [
    ['en', 'Pack the blue bag and walk home.', 'the blue'],
    ['fr', 'Nous avons parcouru 12\u202f345 km avant de voir l’arrivée.', '12\u202f345 km'],
  ]) {
    for (const durations of [[2, 3], [1, 1, 1], [5, 2, 1]]) {
      const fragments = splitCaptionText(text, durations, language);
      assert.equal(fragments.join(''), text);
      assert.ok(fragments.some(fragment => fragment.includes(phrase)), fragments.join('|'));
      assert.ok(!fragments.some(fragment => fragment.endsWith('l’')));
    }
  }
});

test('avoids flashing an isolated short word when a longer first cue is possible', () => {
  assert.deepEqual(splitCaptionText('Here is another example sentence.', [1, 4], 'en'),
    ['Here is ', 'another example sentence.']);
});

test('returns the requested number of fragments for empty or unsplittable text', () => {
  assert.deepEqual(splitCaptionText('반가워요', [], 'ko'), []);
  assert.deepEqual(splitCaptionText('', [1, 1], 'ko'), ['', '']);
  assert.deepEqual(splitCaptionText('반가워요', [1, 1], 'ko'), ['반가워요', '']);
});

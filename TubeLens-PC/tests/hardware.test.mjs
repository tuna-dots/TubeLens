// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import { catalog, parseNvidiaVram, recommendModel } from '../native/hardware.mjs';

const desktop = { ramGb: 32, freeRamGb: 20, vramGb: null, freeDiskGb: 25, cores: 8, unified: false };

test('catalog is restricted to the four Ollama tags and their published download sizes', () => {
  assert.deepEqual(catalog.map(({ slug, sizeGb }) => [slug, sizeGb]), [
    ['qwen3:1.7b', 1.4],
    ['qwen3:4b-instruct', 2.5],
    ['qwen3:8b', 5.2],
    ['gemma3:12b', 8.2]
  ]);
});

test('GPU recommendation fits a single adapter and accounts for driver-reserved memory', () => {
  assert.equal(parseNvidiaVram('4096\r\n8190\r\n[N/A]\r\n'), 8190 / 1024);
  assert.equal(parseNvidiaVram('no devices\n0\n4 GiB'), null);
  assert.deepEqual(recommendModel({ ...desktop, vramGb: 8190 / 1024 }), {
    recommended: 'qwen3:8b', reason: 'gpu'
  });
  assert.deepEqual(recommendModel({ ...desktop, vramGb: 12 }), {
    recommended: 'gemma3:12b', reason: 'gpu'
  });
});

test('unified memory shares a budget with the operating system', () => {
  assert.deepEqual(recommendModel({ ...desktop, ramGb: 16, freeRamGb: 10, unified: true }), {
    recommended: 'qwen3:8b', reason: 'unified'
  });
  assert.deepEqual(recommendModel({ ...desktop, ramGb: 8, freeRamGb: 5, unified: true }), {
    recommended: 'qwen3:1.7b', reason: 'unified'
  });
});

test('CPU fallback is capped by model size, available RAM, and core count', () => {
  assert.deepEqual(recommendModel(desktop), { recommended: 'qwen3:4b-instruct', reason: 'cpu' });
  assert.deepEqual(recommendModel({ ...desktop, freeRamGb: 3, cores: 2 }), {
    recommended: 'qwen3:1.7b', reason: 'cpu'
  });
  assert.deepEqual(recommendModel({ ...desktop, freeRamGb: 1 }), {
    recommended: null, reason: 'memory'
  });
});

test('available disk can downgrade a model or block all downloads', () => {
  assert.deepEqual(recommendModel({ ...desktop, vramGb: 12, freeDiskGb: 5 }), {
    recommended: 'qwen3:4b-instruct', reason: 'gpu'
  });
  assert.deepEqual(recommendModel({ ...desktop, vramGb: 12, freeDiskGb: 3 }), {
    recommended: null, reason: 'disk'
  });
  assert.deepEqual(recommendModel({ ...desktop, freeDiskGb: null }), {
    recommended: 'qwen3:4b-instruct', reason: 'cpu'
  });
});

// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import http from 'node:http';
import {Readable} from 'node:stream';
import test from 'node:test';
import {chatLocal, listLocal, pullLocal} from '../native/ollama.mjs';
import {payload} from '../native/engine.mjs';

function mockHttp(t, respond) {
  const calls = [];
  t.mock.method(http, 'request', (options, onResponse) => {
    const req = new EventEmitter();
    req.end = (raw) => {
      const body = raw === undefined ? undefined : JSON.parse(raw);
      calls.push({options, body});
      const fixture = respond(options, body);
      if (fixture instanceof Error) {
        req.emit('error', fixture);
        return;
      }
      if (fixture === undefined) {
        options.signal.addEventListener('abort', () => req.emit('error', Error('aborted')), {once: true});
        return;
      }
      const {status = 200, chunks = [JSON.stringify(fixture.json)]} = fixture;
      const response = Readable.from(chunks.map(chunk => Buffer.from(chunk)), {objectMode: false});
      response.statusCode = status;
      onResponse(response);
    };
    return req;
  });
  return calls;
}

test('lists installed local aliases over a direct loopback connection', async t => {
  const calls = mockHttp(t, () => ({json: {models: [
    {name: 'qwen3:4b-instruct', model: 'qwen3:4b-instruct'},
    {name: 'studio/translator:1b'},
    {name: 'plain-model:latest'},
    {name: 'qwen3:4b-instruct'},
    {name: 'private-alias', remote_host: 'https://ollama.com', remote_model: 'gemma'},
    {model: 'remote-alias', remoteModel: 'other'},
    {model: 'local-seeming', name: 'qwen:cloud'},
    {name: 'qwen:4b-cloud'},
    {name: 'qwen3:cloud'},
    {name: 'qwen3:4b-instruct:local'},
    {name: 'https://external.example/model'},
    {name: 'external.example/team/model'},
    {name: 'odd-model\n'},
    null
  ]}}));
  assert.deepEqual(await listLocal(), [
    {slug: 'qwen3:4b-instruct', name: 'qwen3:4b-instruct'},
    {slug: 'studio/translator:1b', name: 'studio/translator:1b'},
    {slug: 'plain-model:latest', name: 'plain-model:latest'}
  ]);
  const [{options, body}] = calls;
  assert.equal(body, undefined);
  assert.equal(options.hostname, '127.0.0.1');
  assert.equal(options.port, 11434);
  assert.equal(options.path, '/api/tags');
  assert.equal(options.method, 'GET');
  assert.ok(options.agent instanceof http.Agent && options.agent !== http.globalAgent);
  assert.equal(options.headers.Authorization, undefined);
});

test('pulls allowlisted models and marks completion only after NDJSON success', async t => {
  const calls = mockHttp(t, () => ({chunks: [
    '{"status":"pulling manifest"}\r\n{"status":"pulling a","digest":"a","total":100,',
    '"completed":30}\n{"status":"pulling a","digest":"a","total":100,"completed":100}\n',
    '{"status":"pulling b","digest":"b","total":50,"completed":0}\n',
    '{"status":"success"}'
  ]}));
  const progress = [];
  await pullLocal('gemma3:12b', undefined, value => progress.push(value));
  assert.deepEqual(progress, [0, 30, 99, 100]);
  assert.equal(calls[0].options.path, '/api/pull');
  assert.deepEqual(calls[0].body, {model: 'gemma3:12b', stream: true});
  for (const slug of ['qwen3:1.7b', 'qwen3:4b-instruct', 'qwen3:8b']) await pullLocal(slug);
  for (const slug of ['qwen3:latest', 'qwen3:4b-instruct:cloud', 'qwen3:4b-instruct:local', 'https://external.example/model']) {
    await assert.rejects(pullLocal(slug), {message: 'local_failed'});
  }
  assert.equal(calls.length, 4);
});

test('passes only the translation prompt and structured format to local chat', async t => {
  const content = '{"translations":[{"id":0,"text":"두 번째"}]}';
  const calls = mockHttp(t, () => ({json: {done: true, done_reason: 'stop', message: {content}}}));
  const model = 'qwen3:4b-instruct';
  const req = payload({model, kind: 'captions', target: 'ko', texts: ['The second']}, [{slug: model}]);
  req.url = 'https://external.example/';
  req.key = 'unused-secret';
  req.input[0].images = ['discarded'];
  assert.equal(await chatLocal(req), content);
  const [{options, body}] = calls;
  assert.equal(options.path, '/api/chat');
  assert.equal(body.model, 'qwen3:4b-instruct:local');
  assert.equal(body.think, false);
  assert.equal(body.stream, false);
  assert.deepEqual(body.messages, [
    {role: 'system', content: req.instructions},
    {role: 'user', content: JSON.stringify({items: [{id: 0, text: 'The second'}]})}
  ]);
  assert.deepEqual(body.format.required, ['translations']);
  assert.deepEqual(body.format.properties.translations.items.required, ['id', 'text']);
  assert.equal(body.key, undefined);
  assert.equal(body.url, undefined);
  await chatLocal({...req, model: 'gemma3:12b'});
  assert.equal(calls[1].body.think, undefined);
  for (const model of ['test-cloud:latest', 'test:remote-cloud', 'https://external.example/model']) {
    await assert.rejects(chatLocal({...req, model}), {message: 'local_missing'});
  }
  assert.equal(calls.length, 2);
});

test('maps redirects, missing models, network and malformed responses to stable errors', async t => {
  let fixture;
  const calls = mockHttp(t, () => fixture);
  const req = {model: 'qwen3:4b-instruct', instructions: 'translate', input: [{role: 'user', content: '{}'}]};
  fixture = Error('network details are private');
  await assert.rejects(listLocal(), {message: 'local_offline'});
  fixture = {status: 302, chunks: []};
  await assert.rejects(chatLocal(req), {message: 'local_failed'});
  fixture = {status: 404, chunks: []};
  await assert.rejects(chatLocal(req), {message: 'local_missing'});
  fixture = {json: {done: true, remote_host: 'https://ollama.com', message: {content: '{}'}}};
  await assert.rejects(chatLocal(req), {message: 'local_failed'});
  fixture = {json: {done: true, done_reason: 'length', message: {content: '{}'}}};
  await assert.rejects(chatLocal(req), {message: 'local_failed'});
  fixture = {chunks: ['{broken json}']};
  await assert.rejects(listLocal(), {message: 'local_failed'});
  fixture = {chunks: ['x'.repeat(1024 * 1024 + 1)]};
  await assert.rejects(listLocal(), {message: 'local_failed'});
  assert.equal(calls.length, 7);
});

test('does not report completion for pull stream errors, truncated streams, or oversized lines', async t => {
  let chunks;
  mockHttp(t, () => ({chunks}));
  for (const ending of [
    '{"error":"internal download failure"}\n',
    '{"status":"verify digest"}\n',
    'x'.repeat(16 * 1024 + 1)
  ]) {
    const progress = [];
    chunks = ['{"status":"downloading","total":100,"completed":50}\n', ending];
    await assert.rejects(pullLocal('qwen3:4b-instruct', undefined, value => progress.push(value)), {message: 'local_failed'});
    assert.deepEqual(progress, [50]);
  }
});

test('cancels requests before connection or while processing model progress', async t => {
  let fixture;
  const calls = mockHttp(t, () => fixture);
  const before = AbortSignal.abort();
  await assert.rejects(listLocal(before), {message: 'cancelled'});
  assert.equal(calls.length, 0);
  const connection = new AbortController();
  const list = listLocal(connection.signal);
  connection.abort();
  await assert.rejects(list, {message: 'cancelled'});
  const streaming = new AbortController();
  fixture = {chunks: ['{"status":"downloading","total":100,"completed":50}\n{"status":"success"}\n']};
  const progress = [];
  await assert.rejects(pullLocal('qwen3:4b-instruct', streaming.signal, value => {
    progress.push(value);
    streaming.abort();
  }), {message: 'cancelled'});
  assert.deepEqual(progress, [50]);
});

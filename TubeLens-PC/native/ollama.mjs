// SPDX-License-Identifier: GPL-3.0-only
import http from 'node:http';
import {catalog} from './hardware.mjs';

// A dedicated agent makes the loopback connection independent of proxy settings.
const agent = new http.Agent({keepAlive: true});
const pullModels = new Set(catalog.map(model=>model.slug));
const modelName = /^(?:[a-z0-9][a-z0-9_-]{0,63}\/)?[a-z0-9][a-z0-9_.-]{0,127}(?::[a-z0-9][a-z0-9_.-]{0,127})?$/i;
const cloudName = /(?:^|[/:_.-])cloud(?:$|[/:_.-])/i;
const knownErrors = new Set(['local_offline', 'local_failed', 'local_missing']);
const maxJsonBytes = 1024 * 1024;
const maxPullBytes = 32 * 1024 * 1024;
const maxPullLine = 16 * 1024;
const format = {
  type: 'object',
  properties: {
    translations: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        properties: {id: {type: 'integer', minimum: 0, maximum: 11}, text: {type: 'string'}},
        required: ['id', 'text'],
        additionalProperties: false
      }
    }
  },
  required: ['translations'],
  additionalProperties: false
};

function isLocalName(name) {
  return typeof name === 'string' && name.length <= 160 && name === name.trim() && modelName.test(name) &&
    !name.includes('..') && !cloudName.test(name) && !/:local$/i.test(name);
}

function isRemote(row) {
  return Boolean(row?.remote_host || row?.remote_model || row?.remoteHost || row?.remoteModel);
}

function request(path, signal, body) {
  return new Promise((resolve, reject) => {
    const headers = {Accept: path === '/api/pull' ? 'application/x-ndjson' : 'application/json'};
    const data = body === undefined ? undefined : JSON.stringify(body);
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(data);
    }
    const req = http.request({
      hostname: '127.0.0.1', port: 11434, path, agent, signal, headers,
      method: data === undefined ? 'GET' : 'POST'
    }, resolve);
    req.once('error', () => reject(Error('local_offline')));
    req.end(data);
  });
}

async function operation(source, timeoutMs, timeoutError, run) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = source ? AbortSignal.any([source, timeout]) : timeout;
  try {
    signal.throwIfAborted();
    const result = await run(signal);
    signal.throwIfAborted();
    return result;
  } catch (error) {
    if (source?.aborted) throw Error('cancelled');
    if (timeout.aborted) throw Error(timeoutError);
    throw Error(knownErrors.has(error?.message) ? error.message : 'local_failed');
  }
}

function checkResponse(response, missing = false) {
  if (response.statusCode === 200) return;
  response.destroy();
  throw Error(missing && response.statusCode === 404 ? 'local_missing' : 'local_failed');
}

async function readJson(response) {
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  let text = '';
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > maxJsonBytes) throw Error('local_failed');
    text += decoder.decode(chunk, {stream: true});
  }
  return JSON.parse(text + decoder.decode());
}

export async function listLocal(signal) {
  return operation(signal, 5000, 'local_offline', async active => {
    const response = await request('/api/tags', active);
    checkResponse(response);
    const {models} = await readJson(response);
    if (!Array.isArray(models)) throw Error('local_failed');
    const found = new Map();
    for (const row of models) {
      if (isRemote(row)) continue;
      const slug = row?.model ?? row?.name;
      if (!isLocalName(slug) || (row.name !== undefined && !isLocalName(row.name))) continue;
      found.set(slug.toLowerCase(), {slug, name: slug});
      if (found.size >= 500) break;
    }
    return [...found.values()];
  });
}

async function* pullRows(response) {
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  let remainder = '';
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > maxPullBytes) throw Error('local_failed');
    const lines = (remainder + decoder.decode(chunk, {stream: true})).split('\n');
    remainder = lines.pop();
    if (remainder.length > maxPullLine) throw Error('local_failed');
    for (const line of lines) {
      if (line.length > maxPullLine) throw Error('local_failed');
      if (line.trim()) yield JSON.parse(line);
    }
  }
  remainder += decoder.decode();
  if (remainder.trim()) yield JSON.parse(remainder);
}

export async function pullLocal(slug, signal, onProgress) {
  return operation(signal, 2 * 60 * 60 * 1000, 'local_failed', async active => {
    if (!pullModels.has(slug)) throw Error('local_failed');
    const response = await request('/api/pull', active, {model: slug, stream: true});
    checkResponse(response);
    const layers = new Map();
    let reported = -1;
    function report(percent) {
      if (percent > reported) {
        reported = percent;
        onProgress?.(percent);
      }
    }
    for await (const row of pullRows(response)) {
      active.throwIfAborted();
      if (row?.error || typeof row?.status !== 'string') throw Error('local_failed');
      if (row.status === 'success') {
        report(100);
        return;
      }
      if (!Number.isSafeInteger(row.completed) || row.completed < 0 ||
          !Number.isSafeInteger(row.total) || row.total <= 0) {
        report(0);
        continue;
      }
      const layer = row.digest ?? '';
      if (typeof layer !== 'string' || layer.length > 128 || (!layers.has(layer) && layers.size >= 256)) {
        throw Error('local_failed');
      }
      layers.set(layer, {completed: Math.min(row.completed, row.total), total: row.total});
      let completed = 0;
      let total = 0;
      for (const counts of layers.values()) {
        completed += counts.completed;
        total += counts.total;
      }
      report(Math.min(99, Math.floor(100 * completed / total)));
    }
    throw Error('local_failed');
  });
}

export async function chatLocal(req, signal) {
  return operation(signal, 5 * 60 * 1000, 'local_failed', async active => {
    const {model, instructions, input} = req;
    if (!isLocalName(model)) throw Error('local_missing');
    if (typeof instructions !== 'string' || instructions.length > 4000 ||
        !Array.isArray(input) || input.length !== 1 || input[0]?.role !== 'user' ||
        typeof input[0].content !== 'string' || input[0].content.length > 48000) throw Error('local_failed');
    // Ollama uses the explicit source to reject a remote alias at execution time.
    const body = {
      model: model + ':local',
      stream: false,
      messages: [{role: 'system', content: instructions}, {role: 'user', content: input[0].content}],
      format,
      options: {temperature: 0, num_predict: 8192}
    };
    if (/(?:^|\/)qwen3(?:[:.-]|$)/i.test(model)) body.think = false;
    const response = await request('/api/chat', active, body);
    checkResponse(response, true);
    const result = await readJson(response);
    const content = result?.message?.content;
    if (isRemote(result) || result?.error || result?.done !== true ||
        (result.done_reason && result.done_reason !== 'stop') ||
        typeof content !== 'string' || !content.trim() || content.length > 100000) throw Error('local_failed');
    return content;
  });
}

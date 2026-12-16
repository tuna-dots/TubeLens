// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import '../extension/recommend.js';

const {recommend, valid, additionalSpeechModels, cloudSpeechModel} = globalThis.TLRecommend;
const speech = (provider, model) => ({provider, model, roles: ['speech']});

test('preset recommendations use different tradeoffs for live translation and drafts', () => {
  const quick = {provider: 'gemini', model: 'gemini-2.5-flash'};
  const strongest = {provider: 'chatgpt', model: 'gpt-6.3-astra'};
  const candidates = [quick, strongest, {provider: 'anthropic', model: 'claude-sonnet-4-5'}];
  assert.equal(recommend(candidates, 'realtime').caption.model, quick.model);
  assert.equal(recommend(candidates, 'balanced').chat.model, quick.model);
  assert.equal(recommend(candidates, 'balanced').draft.model, 'claude-sonnet-4-5');
  assert.equal(recommend(candidates, 'quality').draft.model, strongest.model);
});

test('speech choices are explicit and follow the tradeoffs of the selected preset', () => {
  const small = speech('local', 'whisper-small');
  const accurate = speech('api', 'gpt-4o-transcribe');
  const candidates = [accurate, small, {provider: 'chatgpt', model: 'gpt-6.3-astra'}];
  assert.deepEqual(recommend(candidates, 'realtime', ['speech']), {speech: {provider: 'local', model: small.model}});
  assert.deepEqual(recommend(candidates, 'quality', ['speech']), {speech: {provider: 'api', model: accurate.model}});
  assert.equal(valid(candidates, 'speech', small), true);
  assert.equal(valid(candidates, 'speech', {provider: 'chatgpt', model: 'gpt-6.3-astra'}), false);
  assert.equal(valid(candidates, 'comment', accurate), false);
  assert.deepEqual(recommend([{provider: 'api', model: 'whisper-1'}], 'quality'), {});
  assert.deepEqual(recommend([{provider: 'custom', model: 'lite-transcription'}], 'quality'), {});
});

test('known non-generative models are excluded even when a catalog marks them eligible', () => {
  const candidates = [
    {provider: 'api', model: 'tts-1', roles: ['speech']},
    {provider: 'api', model: 'text-embedding-3-small'},
    {provider: 'api', model: 'gpt-image-1'},
    {provider: 'openrouter', model: 'google/imagen4-preview'},
    {provider: 'local', model: 'nomic-embed-text:latest'},
    {provider: 'local', model: 'bge-reranker:latest'},
  ];
  assert.deepEqual(recommend(candidates, 'balanced'), {});
  assert.equal(valid(candidates, 'speech', candidates[0]), false);
  assert.equal(valid(candidates, 'caption', candidates[1]), false);
});

test('registered unusual names and local models work without adding a model to inventory', () => {
  const local = {provider: 'local', model: 'vendor/qwen3:8b-q4_K_M'};
  const restricted = {provider: 'custom', model: 'Vendor/strange_λ-v2@Fork+1', roles: ['draft']};
  const candidates = [null, undefined, local, restricted];
  assert.deepEqual(recommend(candidates, 'realtime', ['comment', 'speech']), {comment: local});
  assert.deepEqual(recommend([restricted], 'quality'), {draft: {provider: 'custom', model: restricted.model}});
  assert.equal(valid(candidates, 'draft', restricted), true);
  assert.equal(valid(candidates, 'draft', {...restricted, model: restricted.model.toLowerCase()}), false);
  assert.equal(valid(candidates, 'draft', {...restricted, provider: 'api'}), false);
  assert.equal(valid(candidates, 'metadata', restricted), false);
});

test('quality assigns Astra to every supported role, with audio restricted to the API',()=>{
  const astra={provider:'chatgpt',model:'gpt-6.3-astra'};
  const pool=[speech('api',astra.model),{provider:'api',model:astra.model},astra,
    {provider:'chatgpt',model:'gpt-6.1-mini'},{provider:'anthropic',model:'claude-opus-4'},
    speech('api','gpt-transcribe'),speech('local','faster-whisper-small'),
    ...Object.entries(additionalSpeechModels).flatMap(([provider,models])=>models.map(model=>speech(provider,model)))];
  const picks=recommend(pool,'quality');
  assert.equal(Object.keys(picks).length,6);
  for(const [key,pick] of Object.entries(picks))assert.deepEqual(pick,key==='speech'?{...astra,provider:'api'}:astra);
});

test('an empty inventory or a custom mode supplies no recommendations', () => {
  const available = [{provider: 'deepseek', model: 'deepseek-chat'}];
  assert.deepEqual(recommend(available, 'custom'), {});
  assert.deepEqual(recommend(available, 'constructor'), {});
  assert.deepEqual(recommend(available, 'balanced', ['unknown']), {});
  assert.deepEqual(recommend(undefined, 'balanced'), {});
  assert.deepEqual(recommend([], 'balanced'), {});
  assert.equal(valid(undefined, 'caption', available[0]), false);
});

test('equal scores use stable ordering and yield a provider-model pair', () => {
  const first = {provider: 'custom', model: 'alternate/release.2', effort: 'high'};
  const lowerRanked = {provider: 'openrouter', model: 'another/release.2'};
  const duplicate = {...first, effort: 'low'};
  const expected = {metadata: {provider: first.provider, model: first.model}};
  assert.deepEqual(recommend([lowerRanked, duplicate, first], 'balanced', ['metadata']), expected);
  assert.deepEqual(recommend([first, duplicate, lowerRanked], 'balanced', ['metadata']), expected);
});

test('fixed speech-only models are excluded from text roles and arbitrary endpoints', () => {
  for(const [provider,models] of Object.entries(additionalSpeechModels)){
    for(const model of models){
      assert.equal(cloudSpeechModel(provider,model),true);
      assert.equal(cloudSpeechModel('custom',model),false);
      assert.equal(valid([{provider,model}],'caption',{provider,model}),false);
      assert.equal(valid([speech(provider,model)],'speech',{provider,model}),true);
    }
    assert.equal(cloudSpeechModel(provider,'unsupported-model'),false);
  }
});

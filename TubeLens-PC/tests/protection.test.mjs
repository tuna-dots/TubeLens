// SPDX-License-Identifier: GPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Protection} from '../native/protection.mjs';
import {Failure} from '../native/provider-policy.mjs';
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'tl-guard-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  let now=1800000000000;
  const load=()=>new Protection(dir,()=>now);
  const guard=load();
  const input=(text,credential='secret-token-abc')=>({texts:[text],credential,provider:'api',model:'gpt-test'});
  const reject=(text,reason='safety')=>guard.run(input(text),async()=>{throw new Failure(reason,0,'mock_code');});
  return {load,guard,input,reject,advance:ms=>{now+=ms;}};
}
test('refusal is local to the material, including across restarts and mixed batches',async t=>{
  const {load,guard,input,reject}=fixture(t);
  await assert.rejects(reject('private text','refusal'),{level:'normal'});
  let n=0;
  const second=load();
  await assert.rejects(second.run({...input(''),texts:['other','private  text']},()=>n++),
    {message:'protected_duplicate',blockedIndexes:[1]});
  assert.equal(n,0);
  assert.equal(await second.run(input('other'),async()=>42),42);
  assert.equal((await guard.panel()).protections[0].events.length,1);
  const raw=readFileSync(guard.file,'utf8');
  assert.doesNotMatch(raw,/private text|secret-token-abc/);
});
test('caution and hold count distinct policy events, manual review preserves dedup',async t=>{
  const {load,guard,input,reject}=fixture(t);
  await assert.rejects(reject('one'),{level:'normal'});
  await assert.rejects(reject('one'),{message:'protected_duplicate'});
  await assert.rejects(reject('two','policy'),{level:'caution'});
  await assert.rejects(reject('three'),{level:'paused'});
  const second=load();
  const [{scope,events,level}]=(await second.panel('protectionClear')).protections;
  assert.equal(level,'paused');assert.equal(events.length,0);
  let sent=0;
  const jobs=await Promise.allSettled(Array.from({length:60},(_,i)=>second.run(input('future'+i),()=>sent++)));
  assert.ok(jobs.every(j=>j.reason.message==='protection_paused'));assert.equal(sent,0);
  assert.equal(await second.run(input('go','other-key'),()=>123),123);
  await guard.panel('protectionResume',scope);
  await assert.rejects(second.run(input('two'),()=>sent++),/protected_duplicate/);
  assert.equal(await second.run(input('new'),()=>123),123);
});
test('explicit warning cancels simultaneous audio across hosts, no account auto-resume',async t=>{
  const {load,input,guard,reject,advance}=fixture(t);
  const second=load();
  let start;
  const ready=new Promise(r=>start=r);
  const pending=second.run(input(Buffer.from('synthetic WAV')),signal=>new Promise((resolve,reject)=>{
    const timer=setTimeout(resolve,3000);
    signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);});start();
  }));
  const end=assert.rejects(pending,/protection_emergency/);
  await ready;
  await assert.rejects(reject('notice','account_warning'),{level:'emergency'});
  await end;
  advance(50*86400000);
  await assert.rejects(load().run(input('next'),()=>1),/protection_emergency/);
  assert.equal((await guard.panel()).protections[0].events.length,0);
});
test('bounded retry, wait sharing, emergency and expiry',async t=>{
  const {guard,input,reject,advance}=fixture(t);
  for(const wait of [1000,2000,4000]){
    await assert.rejects(reject('x','server'),{retryAfterMs:wait});advance(wait);
  }
  await assert.rejects(reject('x'),/protected_duplicate/);
  await assert.rejects(guard.run(input('a'),()=>{throw new Failure('rate',7000);}),/rate/);
  await assert.rejects(guard.run(input('b'),()=>1),{message:'rate',retryAfterMs:7000});
  advance(7000);await assert.rejects(reject('p1'),{level:'normal'});
  advance(601000);await assert.rejects(reject('p2'),{level:'normal'});
  await assert.rejects(reject('p3','account_suspended'),{level:'emergency'});
});
test('built-in sample format failures back off while explicit refusals stay denied',async t=>{
  const {load,input,guard,advance,reject}=fixture(t);
  const sample={...input('A Walk Through the City'),builtInSample:true};
  for(const [reason,delay] of [['response',1000],['timeout',2000],['response',4000]]){
    await assert.rejects(guard.run(sample,()=>{throw new Failure(reason);}),{
      message:reason,retryAfterMs:delay
    });
    await assert.rejects(load().run(sample,()=>assert.fail('sent before cooldown')),{message:'busy',retryAfterMs:delay});
    advance(delay);
  }
  assert.equal(await load().run(sample,()=>42),42);
  await assert.rejects(guard.run(sample,()=>{throw new Failure('refusal');}),{message:'refusal'});
  await assert.rejects(load().run(sample,()=>assert.fail('resent rejected sample')),{message:'protected_duplicate'});
  await assert.rejects(reject('user material','response'),{message:'response'});
  await assert.rejects(load().run(input('user material'),()=>1),{message:'protected_duplicate'});
});
test('a legacy denial cannot be cleared by marking the same text as a built-in sample',async t=>{
  const {load,input,reject}=fixture(t);
  const text='A Walk Through the City';
  await assert.rejects(reject(text,'refusal'),{message:'refusal'});
  await assert.rejects(load().run({...input(text),builtInSample:true},()=>1),{message:'protected_duplicate'});
});
test('damaged storage cannot silently bypass protection',async t=>{
  const {guard,input}=fixture(t);
  await guard.panel();
  writeFileSync(guard.file,'{');
  await assert.rejects(guard.run(input('hello'),()=>1),/protection_unavailable/);
});
for(const reason of ['signed_out','key_rejected','quota_exhausted']){
  test(reason+' stops further requests until review',async t=>{
    const {input,guard,reject}=fixture(t);
    await assert.rejects(reject('x',reason),{level:'paused'});
    await assert.rejects(guard.run(input('z'),()=>1),/protection_paused/);
    const [{scope}]=(await guard.panel()).protections;
    await guard.panel('protectionResume',scope);
    assert.equal(await guard.run(input('x'),()=>1),1);
  });
}

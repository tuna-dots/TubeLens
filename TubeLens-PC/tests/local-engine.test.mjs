// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {Engine} from '../native/engine.mjs';

const slug='gemma3:12b';
const session={provider:'local'};
function fixture(changes={}){
  const requests=[];
  const remote=()=>{requests.push('cloud');throw Error('unexpected remote request');};
  const client={
    hardwareInfo:async()=>({recommended:slug}),
    listLocal:async()=>[{slug,name:slug}],
    chatLocal:async req=>{
      requests.push(req);
      return JSON.stringify({translations:[{id:0,text:'안녕하세요'}]});
    },
    ...changes
  };
  const engine=new Engine({connected:false,restore:remote,logout:remote,token:remote},remote,client);
  return {requests,run:(type,data={})=>engine.run({...session,type,...data})};
}
const batch={model:slug,kind:'chat',texts:['Hello'],target:'ko'};

test('local translation survives cold start, validates messages and never consults a remote provider',async()=>{
  const {run,requests}=fixture();
  const translationPrompt='Use professional honorifics.';
  for(const kind of ['title','description','captions','comments','chat','draft']){
    assert.deepEqual(await run('translate',{...batch,kind,translationPrompt}),{translations:['안녕하세요']});
  }
  assert.equal(requests.length,6);
  assert.ok(requests.every(request=>request.instructions.includes(translationPrompt)));
  assert.match(requests[0].instructions,/Korean/);
  await assert.rejects(run('translate',{...batch,kind:'other'}),{message:'invalid'});
  await assert.rejects(run('translate',{...batch,model:'other'}),{message:'local_missing'});
  await assert.rejects(run('translate',{...batch,provider:'chatgpt'}),{message:'signed_out'});
  await run('logout');
  assert.equal(requests.length,6);
});
test('emoji added by a model do not become part of a viewer’s original reaction',async()=>{
  const {run}=fixture({chatLocal:async()=>JSON.stringify({translations:[
    {id:0,text:'안녕하세요! 👋🏽'},{id:1,text:'감사합니다 🐟🐟 👩‍💻'}
  ]})});
  assert.deepEqual((await run('translate',{...batch,texts:['こんにちは！','Thanks 🐟']})).translations,
    ['안녕하세요!','감사합니다 🐟']);
});
test('offline Ollama still provides the recommendation and reports a local error',async()=>{
  const {run,requests}=fixture({listLocal:async()=>{throw Error('local_offline');}});
  const result=await run('localInfo');
  assert.equal(result.issue,'local_offline');
  assert.equal(result.hardware.recommended,slug);
  assert.equal(result.catalog.length,4);
  await assert.rejects(run('translate',batch),{message:'local_offline'});
  assert.deepEqual(requests,[]);
});
test('one allowlisted pull at a time, survives translation cancellation and stops on disconnect',async()=>{
  let stopped=0;
  const {run}=fixture({pullLocal:async(model,signal,notify)=>{
    assert.equal(model,slug);
    notify(35);
    await new Promise(resolve=>signal.addEventListener('abort',()=>{stopped++;resolve();}));
  }});
  await assert.rejects(run('localInstall',{slug:'unlisted'}),{message:'invalid'});
  await run('localInstall',{slug});
  await assert.rejects(run('localInstall',{slug}),{message:'busy'});
  await run('cancel');
  assert.deepEqual((await run('localStatus')).download,{slug,state:'running',progress:35});
  assert.equal((await run('localCancel')).download,null);
  assert.equal(stopped,1);
  await run('localInstall',{slug});
  await run('logout');
  assert.equal(stopped,2);
  assert.equal((await run('localStatus')).download,null);
});

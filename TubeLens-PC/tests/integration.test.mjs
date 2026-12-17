// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm, copyFile, mkdir, writeFile} from 'node:fs/promises';
import {WindowsSessionStore} from '../native/auth.mjs';
import {Engine} from '../native/engine.mjs';
import {nativeParts} from '../native/payload.mjs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const source = (await Promise.all(['compatible.js','recommend.js','role-router.js','background.js'].map(file=>readFile(new URL('../extension/'+file,import.meta.url),'utf8')))).join('\n');
const manifest = JSON.parse(await readFile(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
const nativeEntry = fileURLToPath(new URL('../native/host.mjs', import.meta.url));
const nativeAuth = new URL('../native/auth.mjs', import.meta.url).href;
const extensionId = createHash('sha256').update(Buffer.from(manifest.key, 'base64'))
  .digest('hex').slice(0, 32).replace(/[0-9a-f]/g, hex => 'abcdefghijklmnop'[parseInt(hex, 16)]);
const youtube = 'https://www.youtube.com/watch?v=example';
const origin = `chrome-extension://${extensionId}/`;
const pageSender = {id: extensionId, url: youtube, frameId: 0, tab: {url: youtube, incognito: false}};
const settingsSender = {id: extensionId, url: `${origin}settings.html`};
const baseSettings = {consent: true, enabled: true, captions: true, comments: true, chat: true, model: 'fixture-model', target: 'ko'};
const translation = {type: 'translate', kind: 'comments', texts: ['fixture'], target: 'ko'};

test('role assignments are panel-only, scoped to a connection and routed concurrently without fallback',async()=>{
  const profile=crypto.randomUUID();
  const stored={connections:{
    api:{consent:true,provider:'api',profile,model:'gpt-6.3-astra'},
    local:{consent:true,provider:'local',model:'qwen3:4b'},
    gemini:{consent:false,provider:'gemini',model:'no-consent'},
  }};
  const b=browserFixture({windows:true,stored});
  const modelByProvider={chatgpt:'fixture-model',api:'gpt-6.3-astra',local:'qwen3:4b'};
  const seen=new Map();
  b.setHandler((m,respond,p)=>{
    const provider=m.provider||'chatgpt';
    if(['models','localInfo'].includes(m.type)){
      seen.set(p,provider);
      respond({id:m.id,ok:true,models:[{slug:modelByProvider[provider]}]});
    }else if(m.type==='translate'){
      assert.equal(seen.get(p),provider);
      assert.equal(m.model,modelByProvider[provider]);
      respond({id:m.id,ok:true,translations:[provider],...(provider==='api'?{requestCount:1}:{})});
    }else respond({id:m.id,ok:true,...(m.type==='speechInfo'?{api:m.profile===profile}:{})});
  });
  const scope={provider:'chatgpt',binding:0};
  const panel=(type,data={})=>b.message({type,...scope,...data},settingsSender);
  assert.equal((await b.message({type:'roleInfo',...scope})).error,'invalid');
  const inventory=await panel('roleInfo');
  assert.equal(inventory.candidates.length,5);
  assert(!JSON.stringify(inventory).includes(profile));
  assert(!b.requests.some(x=>x.provider==='gemini'||x.type==='translate'));
  const [cloud,api,local]=inventory.candidates;
  const plan={mode:'custom',roles:{metadata:cloud,comment:api,chat:local,caption:api,draft:local}};
  assert.equal((await panel('roleSave',{plan:{...plan,roles:{...plan.roles,draft:{provider:'api',model:'fake'}}}})).ok,false);
  assert.equal((await panel('roleSave',{plan})).ok,true);
  assert.equal(b.readSettings().enabled,true);
  assert.equal((await panel('saveSettings',{patch:{enabled:true}})).ok,true);
  const {roleRevision}=b.readSettings();
  const chat={...pageSender,url:'https://www.youtube.com/live_chat?v=example',frameId:5};
  const send=(kind,sender)=>b.message({...translation,kind,...scope,roleRevision},sender);
  const calls=await Promise.all([send('comments'),send('chat',chat),send('title'),send('description'),send('draft'),send('captions')]);
  assert.deepEqual(calls.map(x=>x.translations?.[0]),['api','local','chatgpt','chatgpt','local','api']);
  assert.equal(stored.apiUsage.api.requests,2);
  assert.equal((await b.message(translation)).error,'disabled');
  delete stored.connections.api;
  assert.equal((await send('comments')).ok,false);
  assert.equal(b.requests.filter(x=>x.type==='translate').length,6);
  assert.equal((await panel('roleSave',{plan:null})).ok,true);
  assert.equal(b.readSettings().rolePlan,undefined);
  assert.equal((await panel('roleInfo')).custom.chat.model,'qwen3:4b');
});

test('OpenAI text roles survive speech discovery failure and a cold helper restores eligible speech',async()=>{
  const saved={};
  const model='gpt-5-mini';
  const provider='api';
  const scope={provider,binding:1};
  const panel=(b,type,data={})=>b.message({type,...scope,...data},settingsSender);
  const settings={...scope,consent:false,target:'ko'};
  const first=browserFixture({windows:true,stored:saved});
  let speechPortUp=false;
  first.setSettings(settings,true);
  first.setHandler((m,reply)=>{
    assert.ok(['apiConnect','models','speechInfo'].includes(m.type));
    if(m.type==='speechInfo'){
      assert.equal(m.profile,saved.sessionProfile);
      return reply({id:m.id,ok:false,error:'invalid'});
    }
    reply({id:m.id,ok:true,models:[{slug:model}]});
  });
  let inventory=await panel(first,'roleInfo');
  assert.deepEqual(inventory.candidates,[]);
  assert.equal(inventory.speechStatus,'helper');
  assert.equal((await panel(first,'saveSettings',{patch:{consent:true}})).ok,true);
  assert.equal((await panel(first,'apiConnect',{key:'sk-fixture-do-not-send-to-api'})).ok,true);
  inventory=await panel(first,'roleInfo');
  assert.deepEqual(inventory.candidates,[{provider,model}]);
  assert.equal(inventory.speechStatus,'helper');

  const next=browserFixture({windows:true,stored:saved});
  next.setSettings(first.readSettings(),true);
  next.setHandler((m,reply)=>{
    if(m.type==='cancel')return reply({id:m.id,ok:true});
    assert.equal(m.profile,saved.sessionProfile);
    if(m.type==='models')return reply({id:m.id,ok:true,models:[{slug:model}]});
    assert.equal(m.type,'speechInfo');
    reply({id:m.id,ok:true,api:speechPortUp,local:false});
  });
  inventory=await panel(next,'roleInfo');
  assert.equal(inventory.speechStatus,'credential');
  assert.deepEqual(inventory.candidates,[{provider,model}]);
  speechPortUp=true;
  inventory=await panel(next,'roleInfo');
  assert.equal(inventory.speechStatus,'');
  const choice=inventory.candidates.find(row=>row.roles?.includes('speech'));
  assert.equal(choice?.provider,provider);
  assert.equal(next.readSettings().rolePlan,undefined);
  assert.equal(next.readSettings().enabled,undefined);
  const roles=Object.fromEntries(['caption','chat','comment','metadata','draft'].map(role=>[role,{provider,model}]));
  assert.equal((await panel(next,'roleSave',{plan:{mode:'custom',roles:{...roles,speech:{provider,model:'unknown'}}}})).ok,false);
  assert.equal((await panel(next,'roleSave',{plan:{mode:'custom',roles:{...roles,speech:choice}}})).ok,true);
  assert.deepEqual(next.readSettings().rolePlan.roles.speech,{provider,model:choice.model});
  assert.equal(next.requests.some(m=>['speech','translate'].includes(m.type)),false);
});

test('failure to open a separate speech port leaves the active OpenAI roles available',async()=>{
  const profile=crypto.randomUUID();
  const scope={provider:'api',binding:0};
  const b=browserFixture({windows:true,stored:{sessionProfile:profile},nativeFailure:portCount=>portCount===1});
  b.setSettings(scope);
  b.setHandler((m,reply)=>{
    assert.equal(m.type,'models');
    assert.equal(m.profile,profile);
    reply({id:m.id,ok:true,models:[{slug:'gpt-5-mini'}]});
  });
  assert.equal((await b.message({type:'models',...scope},settingsSender)).ok,true);
  const info=await b.message({type:'roleInfo',...scope},settingsSender);
  assert.deepEqual(info.candidates,[{provider:'api',model:'gpt-5-mini'}]);
  assert.equal(info.speechStatus,'helper');
});

test('a manual speech session is video-scoped, only passes its transcript to captions and preserves auto on reload',async()=>{
  const voice={provider:'local',model:'faster-whisper-small'};
  const caption={provider:'chatgpt',model:'gpt-6.3-astra'};
  const profile=crypto.randomUUID();
  const b=browserFixture({windows:true,stored:{sessionProfile:profile}});
  const panel=msg=>b.message({...msg,provider:'chatgpt',binding:0},settingsSender);
  const roles=Object.fromEntries(['caption','metadata','draft','comment','chat'].map(name=>[name,caption]));
  const legacy={mode:'quality',roles};
  b.setSettings({rolePlan:legacy});
  b.setHandler((m,reply)=>{
    if(m.type==='speech')assert.equal(m.profile,undefined);
    if(m.type==='translate'){
      assert.deepEqual(m.texts,['test transcript']);
      assert.equal(m.kind,'captions');assert.equal(m.audio,undefined);
    }
    reply({id:m.id,ok:true,models:[{slug:caption.model}],local:true,text:'test transcript',translations:['번역']});
  });
  await b.installed('update');
  assert.equal(b.readSettings().enabled,true);
  assert.deepEqual(b.readSettings().rolePlan,legacy);
  const plan={mode:'custom',roles:{...roles,speech:voice}};
  assert.equal((await panel({type:'roleSave',plan})).ok,true);
  assert.equal(b.readSettings().enabled,true);
  const sender={...pageSender,tab:{...pageSender.tab,id:52,active:true}};
  const base={videoId:'example',token:crypto.randomUUID(),roleRevision:b.readSettings().roleRevision,provider:'chatgpt'};
  const start={type:'speechStart',...base,consent:true,background:true};
  const chunk={type:'speechChunk',...base,audio:'A'.repeat(23000)};
  assert.equal((await b.message(chunk,sender)).ok,false);
  assert.equal((await b.message({...start,consent:false},sender)).ok,false);
  assert.equal((await b.message(start,{...sender,frameId:1})).ok,false);
  assert.equal((await b.message(start,sender)).ok,true);
  try{
    const keep={...base,type:'speechKeep'};
    const requests=b.requests.length;
    assert.equal((await b.message({...keep,token:crypto.randomUUID()},sender)).ok,false);
    assert.equal((await b.message(keep,sender)).ok,true);
    assert.equal(b.requests.length,requests);
    assert.equal((await b.message({...chunk,videoId:'fake'},sender)).ok,false);
    assert.equal((await b.message({...chunk,token:crypto.randomUUID()},sender)).ok,false);
    assert.deepEqual((await b.message(chunk,sender)).translations,['번역']);
  }finally{await b.message({...base,type:'speechStop'},sender);}
  assert.equal((await b.message(chunk,sender)).ok,false);
  assert.equal(b.requests.filter(m=>m.type==='speech').length,1);
  assert.equal(b.requests.filter(m=>m.type==='translate').length,1);
  await panel({type:'saveSettings',patch:{enabled:false}});
  assert.equal((await panel({type:'roleSave',plan:null})).ok,true);
  await b.installed('update');
  assert.equal(b.readSettings().enabled,false);
});

test('only internal speech captions bypass the shared cloud minute budget',async()=>{
  const b=browserFixture({windows:true,stored:{sessionProfile:crypto.randomUUID()}});
  const caption={provider:'chatgpt',model:'gpt-6.3-astra'};
  const speech={provider:'local',model:'faster-whisper-small'};
  b.setSettings({rolePlan:{mode:'custom',roles:{caption,speech,comment:caption}},roleRevision:2,rpm:1});
  b.setHandler((m,reply)=>reply({id:m.id,ok:true,models:[{slug:caption.model}],text:'spoken',translations:['번역']}));
  const sender={...pageSender,tab:{...pageSender.tab,id:52,active:true}};
  const route={provider:'chatgpt',binding:0,roleRevision:2};
  const scope={...route,token:crypto.randomUUID(),videoId:'example'};
  const start={...scope,type:'speechStart',background:true,consent:true};
  const chunk={...scope,type:'speechChunk',audio:'A'.repeat(24000)};
  const spoof={...translation,...route,kind:'captions',speech:true,speechCaption:true,job:{speech:true}};
  assert.equal((await b.message(start,sender)).ok,true);
  try{
    assert.equal((await b.message(chunk,sender)).ok,true);
    assert.equal((await b.message({...spoof,jobId:crypto.randomUUID()},sender)).ok,true);
    for(const kind of ['captions','comments']){
      const blocked=await b.message({...spoof,kind,jobId:crypto.randomUUID()},sender);
      assert.equal(blocked.error,'rate');
      assert.equal(blocked.appMinuteLimit,true);
      assert.ok(blocked.retryAfterMs>0);
    }
    assert.equal((await b.message(chunk,sender)).ok,true);
  }finally{
    await b.message({...scope,type:'speechStop'},sender);
  }
  assert.deepEqual(b.requests.filter(m=>m.type==='translate').map(m=>[m.texts[0],m.speechCaption]),
    [['spoken',true],['fixture',undefined],['spoken',true]]);
});

test('parallel voice uses idle translation slots and a waiting live chat takes the next one',async()=>{
  const provider='chatgpt',model='fixture-model',textRoute={provider,model};
  const roleRevision=1,profile=crypto.randomUUID();
  const stored={connections:{api:{provider:'api',profile,consent:true}}};
  const b=browserFixture({windows:true,stored});
  const speech={provider:'api',model:'gpt-transcribe'};
  b.setSettings({delayVideo:true,roleRevision,rolePlan:{mode:'custom',roles:{caption:textRoute,chat:textRoute,speech}}});
  const transcript=new Map();
  const spoken=[];
  b.setHandler((m,reply)=>{
    const answer=extra=>reply({id:m.id,ok:true,...extra});
    if(m.type==='speech'){
      const text=m.audio[0];
      spoken.push(text);
      return answer({text});
    }
    if(m.type==='translate'&&m.speechCaption){
      transcript.set(m.texts[0],()=>answer({translations:[m.texts[0]]}));
      return;
    }
    answer(m.type==='translate'?{translations:['chat']}:m.type==='models'?{models:[{slug:model}]}:{});
  });
  const sender={...pageSender,tab:{...pageSender.tab,id:52,active:true}};
  const chat={...sender,url:'https://www.youtube.com/live_chat?v=example',frameId:5};
  const scope={provider,binding:0,roleRevision};
  const voice={...scope,token:crypto.randomUUID(),videoId:'example'};
  const send=(word)=>b.message({...voice,type:'speechChunk',audio:word.repeat(23000)},sender);
  assert.equal((await b.message({...voice,type:'speechStart',background:true,consent:true},sender)).ok,true);
  try{
    const first=send('A'),second=send('B');
    await new Promise(setImmediate);
    assert.deepEqual(spoken,['A','B']);
    assert.deepEqual([...transcript.keys()],['A','B']);
    const chatResult=b.message({...translation,...scope,kind:'chat'},chat);
    await new Promise(setImmediate);
    assert.equal(b.requests.some(m=>m.type==='translate'&&m.kind==='chat'),false);
    transcript.get('A')();
    assert.deepEqual((await first).translations,['A']);
    assert.deepEqual((await chatResult).translations,['chat']);
    transcript.get('B')();
    assert.deepEqual((await second).translations,['B']);
    assert.deepEqual(spoken,['A','B']);
  }finally{await b.message({...voice,type:'speechStop'},sender);}
});

test('a queued live chat progresses before a third caption when captions already occupy slots',async()=>{
  const b=browserFixture();
  const provider='chatgpt',model='fixture-model';
  const route={provider,model};
  const scope={provider,binding:0,roleRevision:1};
  b.setSettings({roleRevision:1,rolePlan:{mode:'custom',roles:{caption:route,chat:route}}});
  const pending=[];
  b.setHandler((m,reply)=>{
    if(m.type==='translate')pending.push({kind:m.kind,done:()=>reply({id:m.id,ok:true,translations:['ok']})});
    else reply({id:m.id,ok:true,models:[{slug:model}]});
  });
  const send=kind=>b.message({...translation,...scope,kind},kind==='chat'?
    {...pageSender,url:'https://www.youtube.com/live_chat?v=example',frameId:5}:pageSender);
  const first=send('captions'),second=send('captions'),third=send('captions'),chat=send('chat');
  await new Promise(setImmediate);
  assert.deepEqual(pending.map(x=>x.kind),['captions','captions']);
  pending[0].done();
  await first;
  await new Promise(setImmediate);
  assert.deepEqual(pending.map(x=>x.kind),['captions','captions','chat']);
  pending[2].done();
  await chat;
  await new Promise(setImmediate);
  assert.deepEqual(pending.map(x=>x.kind),['captions','captions','chat','captions']);
  pending[1].done();
  pending[3].done();
  await Promise.all([second,third]);
});

test('role queue bounds each kind and revalidates canceled jobs and settings before sending',async()=>{
  const provider='chatgpt',model='fixture-model',textRoute={provider,model};
  const roleRevision=1;
  const b=browserFixture();
  b.setSettings({roleRevision,rolePlan:{mode:'custom',roles:{caption:textRoute,chat:textRoute}}});
  const active=[];
  b.setHandler((m,reply)=>{
    if(m.type==='translate')return active.push(()=>reply({id:m.id,ok:true,translations:['fixture']}));
    reply({id:m.id,ok:true,...(m.type==='models'?{models:[{slug:model}]}:{})});
  });
  const sender={...pageSender,tab:{...pageSender.tab,id:52,active:true}};
  const scope={provider,binding:0,roleRevision};
  const send=(jobId=crypto.randomUUID())=>b.message({...translation,...scope,kind:'captions',jobId},sender);
  const first=send(),second=send();
  const canceledId=crypto.randomUUID();
  const cancelled=send(canceledId),changed=send();
  await new Promise(setImmediate);
  assert.equal(active.length,2);
  const full=await send();
  assert.equal(full.error,'busy');
  assert.ok(full.retryAfterMs>0);
  assert.equal((await b.message({type:'cancelTranslation',jobId:canceledId},sender)).ok,true);
  assert.equal((await cancelled).error,'disabled');
  assert.equal((await b.message({type:'saveSettings',...scope,patch:{target:'en'}},settingsSender)).ok,true);
  for(const complete of active)complete();
  assert.deepEqual((await Promise.all([first,second,changed])).map(reply=>reply.error),Array(3).fill('disabled'));
  assert.equal(active.length,2);
});

test('a rejected native busy request does not consume the shared role minute budget',async()=>{
  const b=browserFixture();
  const provider='chatgpt',model='fixture-model';
  const scope={provider,binding:0,roleRevision:1};
  b.setSettings({rpm:1,roleRevision:1,rolePlan:{mode:'custom',roles:{comment:{provider,model}}}});
  let sends=0,rejectNative;
  b.setHandler((m,reply)=>{
    if(m.type==='translate'&&++sends===1){
      rejectNative=()=>reply({id:m.id,ok:false,error:'busy'});
      return;
    }
    reply({id:m.id,ok:true,models:[{slug:model}],translations:['번역']});
  });
  const send=()=>b.message({...translation,...scope});
  const first=send();
  await new Promise(setImmediate);
  const pending=await send();
  assert.equal(pending.error,'busy');
  assert.equal(pending.appMinuteLimit,undefined);
  rejectNative();
  assert.equal((await first).error,'busy');
  assert.deepEqual((await send()).translations,['번역']);
  assert.equal((await send()).appMinuteLimit,true);
  assert.equal(sends,2);
});

test('a timed-out role waiter never sends a stale translation',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const b=browserFixture();
  const provider='chatgpt',model='fixture-model';
  const scope={provider,binding:0,roleRevision:1};
  b.setSettings({roleRevision:1,rolePlan:{mode:'custom',roles:{comment:{provider,model}}}});
  const native=[];
  b.setHandler((m,reply)=>{
    if(m.type==='translate')native.push(()=>reply({id:m.id,ok:true,translations:['번역']}));
    else reply({id:m.id,ok:true,models:[{slug:model}]});
  });
  const send=()=>b.message({...translation,...scope});
  const first=send(),second=send(),waiting=send();
  await new Promise(setImmediate);
  assert.equal(native.length,2);
  t.mock.timers.tick(4000);
  assert.equal((await waiting).error,'busy');
  for(const complete of native)complete();
  await Promise.all([first,second]);
  assert.equal(native.length,2);
});

test('speech follows same-origin tab navigation from home and rejects a different video or frame',async()=>{
  const b=browserFixture({windows:true,stored:{sessionProfile:crypto.randomUUID()}});
  const caption={provider:'chatgpt',model:'gpt-6.3-astra'};
  const speech={provider:'local',model:'faster-whisper-small'};
  b.setSettings({rolePlan:{mode:'custom',roles:{caption,speech}},roleRevision:2});
  b.setHandler((m,reply)=>reply({id:m.id,ok:true,models:[{slug:caption.model}],text:'hello',translations:['안녕']}));
  const sender={...pageSender,url:'https://www.youtube.com/',documentId:'doc',
    tab:{url:youtube,id:15,active:true}};
  const scope={token:crypto.randomUUID(),videoId:'example',roleRevision:2,provider:'chatgpt'};
  const start={...scope,type:'speechStart',background:true,consent:true};
  const chunk={...scope,type:'speechChunk',audio:'A'.repeat(24000)};
  assert.equal((await b.message(start,{...sender,frameId:3})).ok,false);
  assert.equal((await b.message(start,{...sender,url:'https://m.youtube.com/'})).ok,false);
  assert.equal((await b.message(start,sender)).ok,true);
  try{
    assert.deepEqual((await b.message(chunk,sender)).translations,['안녕']);
    const moved={...sender,url:youtube,tab:{...sender.tab,url:'https://www.youtube.com/shorts/different'}};
    assert.equal((await b.message(chunk,moved)).error,'speech_video_changed');
    assert.equal((await b.message(start,moved)).error,'speech_video_changed');
    assert.equal((await b.message({...chunk,videoId:'different'},moved)).ok,false);
    assert.equal(b.requests.filter(m=>m.type==='speech').length,1);
  }finally{await b.message({...scope,type:'speechStop'},sender);}
});

test('Astra audio uses the stored API profile and high effort, never the ChatGPT audio path',async()=>{
  const saved=crypto.randomUUID(),api=crypto.randomUUID();
  const stored={sessionProfile:saved,connections:{api:{provider:'api',consent:true,profile:api}}};
  const b=browserFixture({windows:true,stored});
  b.setHandler((m,reply)=>{
    if(m.type==='speechInfo'){
      assert.equal(m.profile,api);
      return reply({id:m.id,ok:true,api:true,local:false});
    }
    reply({id:m.id,ok:true,models:[{slug:'gpt-6.3-astra'}],text:'test',translations:['ok']});
  });
  const panel=msg=>b.message({...msg,provider:'chatgpt',binding:0},settingsSender);
  const caption={provider:'chatgpt',model:'gpt-6.3-astra'};
  const roles=Object.fromEntries(['caption','chat','comment','draft','metadata'].map(name=>[name,caption]));
  assert.equal((await panel({type:'roleSave',plan:{mode:'quality',roles:{...roles,speech:caption}}})).ok,false);
  roles.speech={provider:'api',model:'gpt-6.3-astra'};
  assert.equal((await panel({type:'roleSave',plan:{mode:'quality',roles}})).ok,true);
  const s={...pageSender,tab:{...pageSender.tab,id:14,active:true}};
  const scope={videoId:'example',token:crypto.randomUUID(),roleRevision:b.readSettings().roleRevision,provider:'chatgpt'};
  assert.equal((await b.message({...scope,type:'speechStart',consent:true,background:true},s)).ok,true);
  try{
    const out=await b.message({...scope,type:'speechChunk',audio:'A'.repeat(24000),model:'fake'},s);
    assert.deepEqual(out.translations,['ok']);
    const rec=b.requests.find(m=>m.type==='speech');
    assert.equal(rec.provider,'api');
    assert.equal(rec.model,'gpt-6.3-astra');
    assert.equal(rec.profile,api);
    assert.equal(rec.effort,'high');
    const text=b.requests.find(m=>m.type==='translate');
    assert.equal(text.provider,undefined);
    assert.equal(text.audio,undefined);
    assert.deepEqual(text.texts,['test']);
    const away={...s,tab:{...s.tab,active:false}};
    assert.equal((await b.message({...scope,type:'speechStart',consent:true,background:true},away)).ok,false);
    assert.equal((await b.message({...scope,type:'speechStart',consent:true},s)).ok,false);
    const segments=[{speaker:'A',start:0,end:.42},{speaker:'B',start:.2,end:.5}];
    b.setHandler((m,reply)=>reply({id:m.id,ok:true,models:[{slug:'gpt-6.3-astra'}],
      ...(m.type==='speech'?{text:'one two',segments:segments.map((row,i)=>({...row,text:['one','two'][i]}))}:
        {translations:['하나','둘']})}));
    const signals=[];
    b.tabApi.sendMessage=async(tab,m,opts)=>{signals.push({tab,m,opts});};
    const chunk={...scope,type:'speechChunk',sequence:2,audio:'A'.repeat(24000)};
    assert.equal((await b.message(chunk,{...away,tab:{id:13,active:false}})).ok,false);
    assert.equal((await b.message(chunk,{...away,documentId:'new-document'})).ok,false);
    const overlap=await b.message(chunk,away);
    assert.equal(signals[0].tab,s.tab.id);
    assert.equal(signals[0].m.type,'speechRecognized');
    assert.equal(signals[0].m.sequence,2);
    assert.equal(signals[0].m.token,scope.token);
    assert.deepEqual(overlap.translations,['하나','둘']);
    assert.deepEqual(overlap.segments,segments);
    const translations=b.requests.filter(m=>m.type==='translate');
    assert.equal(translations.length,2);
    assert.deepEqual(translations[1].texts,['one','two']);
    assert.equal((await b.message({...scope,type:'speechStop'},away)).ok,true);
    assert.equal((await b.message(chunk,away)).ok,false);
  }finally{await b.message({...scope,type:'speechStop'},s);}
});

test('saved Gemini discovers audio-capable models and transcribes only after consent',async()=>{
  const gemini=crypto.randomUUID(),saved=crypto.randomUUID();
  const stored={sessionProfile:saved,connections:{gemini:{provider:'gemini',consent:true,profile:gemini}}};
  const b=browserFixture({windows:true,stored});
  const model='gemini-flash-latest',wrongModel='gemini-future-model';
  const provider='gemini';
  b.setHandler((m,reply)=>{
    if(m.type==='speechInfo'){
      assert.equal(m.geminiProfile,gemini);
      assert.equal(m.profile,undefined);
      return reply({id:m.id,ok:true,gemini:true,local:false,api:false});
    }
    if(m.type==='speech'){
      assert.equal(m.provider,provider);
      assert.equal(m.model,model);
      assert.equal(m.profile,gemini);
      return reply({id:m.id,ok:true,text:'Good morning',requestCount:1,usage:{inputTokens:16}});
    }
    if(m.type==='translate'){
      assert.equal(m.provider,provider);
      assert.equal(m.audio,undefined);
      assert.deepEqual(m.texts,['Good morning']);
      return reply({id:m.id,ok:true,translations:['좋은 아침']});
    }
    return reply({id:m.id,ok:true,models:(m.provider===provider?[model,wrongModel]:['gpt-5-mini']).map(slug=>({slug}))});
  });
  const panel=msg=>b.message({...msg,provider:'chatgpt',binding:0},settingsSender);
  const info=await panel({type:'roleInfo'});
  assert.equal(info.speechStatus,'');
  assert(!JSON.stringify(info).includes(gemini));
  const choice={provider,model};
  assert.deepEqual(info.candidates.filter(item=>item.roles?.includes('speech')).map(({provider,model})=>({provider,model})),[choice]);
  const roles=Object.fromEntries(['caption','chat','comment','draft','metadata','speech'].map(name=>[name,choice]));
  assert.equal((await panel({type:'roleSave',plan:{mode:'custom',roles:{...roles,speech:{provider,model:wrongModel}}}})).ok,false);
  assert.equal((await panel({type:'roleSave',plan:{mode:'custom',roles}})).ok,true);
  assert(!b.requests.some(m=>m.type==='speech'||m.type==='translate'));
  const sender={...pageSender,tab:{...pageSender.tab,id:14,active:true}};
  const scope={videoId:'example',token:crypto.randomUUID(),roleRevision:b.readSettings().roleRevision,provider:'chatgpt'};
  assert.equal((await b.message({...scope,type:'speechStart',consent:false,background:true},sender)).error,'consent');
  assert.equal((await b.message({...scope,type:'speechStart',consent:true,background:true},sender)).ok,true);
  try{
    const sent=await b.message({...scope,type:'speechChunk',audio:'A'.repeat(24000),model:wrongModel},sender);
    assert.deepEqual(sent.translations,['좋은 아침']);
    assert.equal(stored.apiUsage.gemini.requests,1);
    assert.equal(stored.apiUsage.gemini.inputTokens,16);
    assert.equal(stored.apiUsage.api,undefined);
  }finally{await b.message({...scope,type:'speechStop'},sender);}
});

const thirdPartySpeech=[
  ['xai','grok-voice-transcribe-2.0'],
  ['groq','whisper-large-v3-turbo'],
  ['deepseek','deepseek-asr'],
  ['openrouter','openai/whisper-large-v3'],
  ['qwen','qwen3-asr-flash'],
  ['glm','glm-asr-2512'],
  ['minimax','asr-1.0'],
];

for(const [provider,model] of thirdPartySpeech){
  test(`saved ${provider} speech uses its own key scope and leaves text routing on Astra`,async()=>{
    const saved=crypto.randomUUID(),api=crypto.randomUUID(),external=crypto.randomUUID();
    const stored={sessionProfile:saved,connections:{
      api:{provider:'api',consent:true,profile:api},
      [provider]:{provider,consent:true,profile:external},
    }};
    const browser=browserFixture({windows:true,stored});
    browser.setHandler((message,reply)=>{
      const result={id:message.id,ok:true};
      if(message.type==='speechInfo'){
        assert.deepEqual({...message.profiles},{[provider]:external});
        return reply({...result,api:message.profile===api,local:false,providers:{[provider]:true}});
      }
      if(message.type==='speech'){
        assert.equal(message.provider,provider);
        assert.equal(message.model,model);
        assert.equal(message.profile,external);
        return reply({...result,text:'recognition result',requestCount:1,usage:{inputTokens:3}});
      }
      if(message.type==='translate'){
        assert.equal(message.provider,undefined);
        assert.equal(message.model,'gpt-6.3-astra');
        assert.equal(message.audio,undefined);
        assert.deepEqual(message.texts,['recognition result']);
        return reply({...result,translations:['번역']});
      }
      return reply({...result,models:[{slug:message.provider===provider?'fixt-model': 'gpt-6.3-astra'}]});
    });
    const panel=message=>browser.message({...message,provider:'chatgpt',binding:0},settingsSender);
    const info=await panel({type:'roleInfo'});
    assert.equal(info.speechStatus,'');
    assert.ok(info.candidates.some(entry=>entry.provider===provider&&entry.model===model&&entry.roles.includes('speech')));
    assert.equal(JSON.stringify(info).includes(external),false);
    const text={provider:'chatgpt',model:'gpt-6.3-astra'};
    const roles=Object.fromEntries(['caption','chat','comment','draft','metadata'].map(role=>[role,text]));
    const plan={mode:'quality',roles:{...roles,speech:{provider:'api',model:'gpt-6.3-astra'}}};
    assert.equal((await panel({type:'roleSave',plan})).ok,true);
    const custom={mode:'custom',roles:{...roles,speech:{provider,model}}};
    assert.equal((await panel({type:'roleSave',plan:custom})).ok,true);
    const sender={...pageSender,tab:{...pageSender.tab,id:14,active:true}};
    const scope={videoId:'example',token:crypto.randomUUID(),roleRevision:browser.readSettings().roleRevision,provider:'chatgpt'};
    const request={...scope,type:'speechStart',background:true};
    const chunk={...scope,type:'speechChunk',audio:'A'.repeat(24000),model:'wrong-model',profile:saved};
    assert.equal((await browser.message({...request,consent:false},sender)).error,'consent');
    assert.equal((await browser.message(chunk,sender)).ok,false);
    assert.equal(browser.requests.some(message=>message.type==='speech'),false);
    assert.equal((await browser.message({...request,consent:true},sender)).ok,true);
    try{
      const translated=await browser.message(chunk,sender);
      assert.deepEqual(translated.translations,['번역']);
      assert.equal(stored.apiUsage[provider].requests,1);
      assert.equal(stored.apiUsage[provider].inputTokens,3);
      assert.equal(stored.apiUsage.api,undefined);
    }finally{await browser.message({...scope,type:'speechStop'},sender);}
  });
}

test('only delayed API speech can recognize two clips at once, even with forged flags',async()=>{
  for(const delayVideo of [false,true]){
    const stored={sessionProfile:crypto.randomUUID(),connections:{api:{profile:crypto.randomUUID(),provider:'api',consent:true}}};
    const b=browserFixture({windows:true,stored});
    const roles={caption:{provider:'chatgpt',model:'gpt-6.3-astra'},speech:{provider:'api',model:'gpt-6.3-astra'}};
    b.setSettings({delayVideo,rolePlan:{mode:'quality',roles},roleRevision:3});
    const queued=[];
    b.setHandler((m,reply)=>{
      if(m.type==='speech'){
        queued.push({delayed:m.delayed,finish:()=>reply({id:m.id,ok:true,text:''})});
      }else reply({id:m.id,ok:true,models:[{slug:roles.caption.model}]});
    });
    const s={...pageSender,tab:{...pageSender.tab,id:27,active:true}};
    const scope={videoId:'example',token:crypto.randomUUID(),roleRevision:3,provider:'chatgpt'};
    const chunk={...scope,type:'speechChunk',audio:'A'.repeat(24000),delayed:!delayVideo};
    assert.equal((await b.message({...scope,type:'speechStart',consent:true,background:true},s)).ok,true);
    try{
      const first=b.message(chunk,s),second=b.message(chunk,s);
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(queued.length,delayVideo?2:1);
      assert.equal(queued[0].delayed===true,delayVideo);
      assert.equal((await b.message(chunk,s)).error,'busy');
      if(delayVideo)queued[1].finish();
      assert.equal((await second).ok,delayVideo);
      queued[0].finish();
      assert.equal((await first).ok,true);
    }finally{await b.message({...scope,type:'speechStop'},s);}
  }
});

function hook() {
  const listeners = [];
  return {addListener: listener => listeners.push(listener), emit: (...args) => listeners.map(listener => listener(...args))};
}

test('prepared imports bind separately to the existing Chrome and Whale settings without enabling a paid route',async()=>{
  for(const browser of ['chrome','whale']){
    const profile=crypto.randomUUID(),incoming=crypto.randomUUID(),stored={sessionProfile:profile};
    const navigator={userAgent:'Windows NT Chrome/140'+(browser==='whale'?' Whale/4':''),userAgentData:{brands:[{brand:'Google Chrome'}]}};
    const b=browserFixture({stored,agent:navigator});
    const original=b.readSettings();
    b.setHandler((m,respond)=>{
      if(m.type==='hasPrepared'||m.type==='claimPrepared')assert.equal(m.browser,browser);
      respond({id:m.id,ok:true,prepared:true,approved:true,preparedProfile:incoming,models:[{slug:'gpt-6.3-astra'}],
        ...(m.type==='speechInfo'?{api:m.profile===incoming}:{})});
    });
    const message={type:'roleInfo',provider:'chatgpt',binding:0};
    assert.equal((await b.message(message)).error,'invalid');
    assert.equal(b.requests.length,0);
    for(let i=0;i<2;i++){
      const info=await b.message(message,settingsSender);
      assert.equal(info.candidates.length,4);
      assert(!JSON.stringify(info).includes(incoming));
    }
    assert.equal(stored.connections.api.profile,incoming);
    assert.equal(stored.sessionProfile,profile);
    assert.deepEqual(b.readSettings(),original);
    assert.equal(b.requests.filter(m=>m.type==='claimPrepared').length,1);
    assert(!b.requests.some(m=>m.type==='translate'||m.type==='apiTest'));
  }
});

function browserFixture({releaseRepo, windows = false, stored = {},agent,nativeFailure} = {}) {
  const onMessage = hook(), onChanged = hook(), onClick = hook(), onStartup = hook(), onInstalled = hook();
  const requests = [], tabs = [], connections = [], badges = [];
  let settings = {...baseSettings};
  let handle = (message, answer) => {
    const {id, type} = message;
    if (type === 'login') {
      answer({id, open: 'https://invalid.test/api/accounts/authorize?bad=1'});
      answer({id, open: 'https://auth.openai.com/api/accounts/authorize?fixture=1'});
      answer({id, open: 'https://auth.openai.com/api/accounts/authorize?fixture=1'});
      answer({id, open: 'https://auth.openai.com/api/accounts/authorize?repeat=1'});
      answer({id, open: 'https://auth.openai.com/api/accounts/authorize?extra=1'});
    }
    if (type === 'translate') answer({id, ok: true, translations: message.texts.map(text => `Translated ${text}`)});
    else answer({id, ok: true});
  };
  const setSettings = (next, replace=false) => {
    const oldValue = settings;
    settings = replace?{...next}:{...oldValue, ...next};
    onChanged.emit({settings: {oldValue, newValue: settings}}, 'local');
  };
  const chrome = {
    action: {onClicked: onClick, setBadgeText: async ({text}) => badges.push(text)},
    runtime: {
      id: extensionId,
      getURL: name => origin + name,
      openOptionsPage: () => tabs.push(`${origin}settings.html`),
      onMessage, onStartup, onInstalled, getManifest: () => manifest,
      connectNative: name => {
        assert.equal(name, 'kr.tubelens.translate');
        if(nativeFailure?.(connections.length))throw Error('Fixture native connection failed');
        const response = hook(), onDisconnect = hook();
        const port = {
          onMessage: response, onDisconnect,
          disconnect: () => onDisconnect.emit(),
          postMessage: message => {
            const clone = structuredClone(message);
            requests.push(clone);
            queueMicrotask(() => handle(clone, reply => response.emit(reply), port));
          },
        };
        connections.push(port);
        return port;
      },
    },
    storage: {local: {
      get: async () => ({...stored, settings: {...settings}}),
      set: async ({settings: nextSettings, ...values}) => {
        Object.assign(stored, values);
        if (nextSettings) setSettings(nextSettings,true);
      },
    }, onChanged},
    tabs: {create: ({url}) => { tabs.push(url); },
      sendMessage: async (tab, m, options) => ({ok: true, tab, type: m.type, frame: options.frameId})},
  };
  const releaseSetting = /^const releaseRepo\s*=.*;$/m;
  if (releaseRepo !== undefined) assert.match(source, releaseSetting);
  const script = releaseRepo === undefined ? source
    : source.replace(releaseSetting, () => `const releaseRepo=${JSON.stringify(releaseRepo)};`);
  vm.runInNewContext(script, {chrome, URL, crypto:globalThis.crypto, navigator:agent||{userAgent:windows?'Windows NT':'Linux'}, setTimeout, clearTimeout}, {filename: 'extension/background.js'});
  return {
    requests, tabs, connections, badges, setSettings, tabApi: chrome.tabs,
    readSettings: () => structuredClone(settings), click: tab => onClick.emit(tab),
    startup: async () => Promise.all(onStartup.emit()),
    installed: async reason => Promise.all(onInstalled.emit({reason})),
    setHandler: callback => { handle = callback; },
    message: (message, sender = pageSender) => new Promise(resolve => {
      assert.deepEqual(onMessage.emit(message, sender, response => resolve(structuredClone(response))), [true]);
    }),
  };
}

test('the settings page persists an ordered, deduplicated caption priority and explicit ASR opt-in',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const save=patch=>browser.message({type:'saveSettings',provider:'chatgpt',binding:0,patch},settingsSender);
  assert.equal((await save({captionPriority:['ja','zh-Hant','ja','en','invalid',null],allowAutoCaptions:true})).ok,true);
  assert.deepEqual(browser.readSettings().captionPriority,['ja','zh-Hant','en']);
  assert.equal(browser.readSettings().allowAutoCaptions,true);
  assert.equal(browser.readSettings().target,'ko');
  await save({captionPriority:'ko',allowAutoCaptions:'false'});
  assert.deepEqual(browser.readSettings().captionPriority,['ja','zh-Hant','en']);
  assert.equal(browser.readSettings().allowAutoCaptions,true);
  await save({captionPriority:[],allowAutoCaptions:false});
  assert.deepEqual(browser.readSettings().captionPriority,[]);
  assert.equal(browser.readSettings().allowAutoCaptions,false);
  assert.deepEqual(browser.requests,[]);
});

test('the settings page persists supported display orders without contacting the translator',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const save=displayOrder=>browser.message({type:'saveSettings',provider:'chatgpt',binding:0,patch:{displayOrder}},settingsSender);
  assert.equal((await save('original-first')).ok,true);
  assert.equal(browser.readSettings().displayOrder,'original-first');
  await save('invalid');
  assert.equal(browser.readSettings().displayOrder,'original-first');
  await save('translation-first');
  assert.equal(browser.readSettings().displayOrder,'translation-first');
  assert.deepEqual(browser.requests,[]);
});

test('the settings page owns the global translation prompt across providers and all translation kinds',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const scope={provider:'chatgpt',binding:0};
  const save=(patch,sender=settingsSender,current=scope)=>browser.message({type:'saveSettings',...current,patch},sender);
  assert.equal((await save({translationPrompt:'Spoofed by a page'},pageSender)).error,'invalid');
  assert.equal(browser.readSettings().translationPrompt,undefined);
  for(const invalid of [null,123,'🙂'.repeat(501)]) {
    assert.equal((await save({translationPrompt:invalid})).error,'invalid');
  }
  assert.equal((await save({translationPrompt:'🙂'.repeat(500)})).ok,true);
  const prompt='Use plain language.\nKeep the audience’s familiar terms.';
  assert.equal((await save({translationPrompt:'  '+prompt.replace('\n','\r\n')+'  '})).ok,true);
  assert.equal(browser.readSettings().translationPrompt,prompt);
  assert.deepEqual(browser.requests,[]);
  assert.equal((await browser.message({type:'models',...scope,translationPrompt:'Untrusted'},settingsSender)).ok,true);
  assert.equal(Object.hasOwn(browser.requests.at(-1),'translationPrompt'),false);
  const chat={...pageSender,url:'https://www.youtube.com/live_chat?v=example',frameId:17};
  for(const kind of ['captions','comments','chat','title','description','draft']) {
    const answer=await browser.message({...translation,kind,translationPrompt:'Untrusted'},kind==='chat'?chat:pageSender);
    assert.deepEqual(answer.translations,['Translated fixture']);
    assert.equal(Object.hasOwn(answer,'translationPrompt'),false);
    assert.equal(browser.requests.at(-1).translationPrompt,prompt);
  }
  const next={provider:'local',binding:1};
  assert.equal((await browser.message({type:'switchProvider',...scope,choice:'local'},settingsSender)).ok,true);
  assert.equal(browser.readSettings().translationPrompt,prompt);
  assert.equal((await save({consent:true,model:'local-fixture'},settingsSender,next)).ok,true);
  assert.equal((await browser.message({...translation,...next,kind:'draft'})).ok,true);
  assert.equal(browser.requests.at(-1).translationPrompt,prompt);
  assert.equal((await browser.message({type:'logout',...next},settingsSender)).ok,true);
  assert.equal(browser.readSettings().translationPrompt,prompt);
  assert.equal((await save({translationPrompt:' '},settingsSender,{...next,binding:2})).ok,true);
  assert.equal(browser.readSettings().translationPrompt,'');
});

test('changing or clearing the prompt cancels stale translations while leaving model discovery active',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const owner={...pageSender,documentId:'first',tab:{...pageSender.tab,id:7}};
  const panel={provider:'chatgpt',binding:0};
  const sendPrompt=translationPrompt=>browser.message({type:'saveSettings',...panel,patch:{translationPrompt}},settingsSender);
  const translate=()=>browser.message({...translation,jobId:crypto.randomUUID()},owner);
  const deferred=new Map();
  browser.setHandler((request,respond)=>{
    if(['models','translate'].includes(request.type))deferred.set(request.type,{request,respond});
    else respond({id:request.id,ok:true});
  });
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const models=browser.message({type:'models',...panel},settingsSender);
  await flush();
  const first=translate();
  await flush();
  const old=deferred.get('translate');
  assert.equal((await sendPrompt('Prefer everyday terms')).ok,true);
  assert.deepEqual(await first,{ok:false,error:'disabled'});
  old.respond({id:old.request.id,ok:true,translations:['stale']});
  assert.equal(browser.requests.at(-1).type,'cancelTranslation');
  assert.equal(browser.requests.at(-1).requestId,old.request.id);
  assert.equal(browser.requests.some(request=>request.type==='cancel'),false);
  const catalog=deferred.get('models');
  catalog.respond({id:catalog.request.id,ok:true,models:[]});
  assert.equal((await models).ok,true);
  const second=translate();
  await flush();
  assert.equal(deferred.get('translate').request.translationPrompt,'Prefer everyday terms');
  assert.equal((await sendPrompt('')).ok,true);
  assert.deepEqual(await second,{ok:false,error:'disabled'});
  const third=translate();
  await flush();
  const fresh=deferred.get('translate');
  assert.equal(Object.hasOwn(fresh.request,'translationPrompt'),false);
  fresh.respond({id:fresh.request.id,ok:true,translations:['fresh']});
  assert.deepEqual((await third).translations,['fresh']);
});

test('navigation cancellation belongs to the submitting tab, frame and document, even during restore',async()=>{
  const b=browserFixture({releaseRepo:''});
  await b.message({type:'models'},settingsSender);
  const owner={...pageSender,documentId:'first',tab:{...pageSender.tab,id:7}};
  const jobId=crypto.randomUUID();
  const stop={type:'cancelTranslation',jobId};
  let waiting;
  b.setHandler((m,reply)=>{
    if(m.type==='translate')waiting=m.id;
    else reply({id:m.id,ok:true});
  });
  const inFlight=b.message({...translation,jobId},owner);
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(waiting);
  for(const patch of [{documentId:'other'},{frameId:5},{tab:{...owner.tab,id:8}}]){
    await b.message({...stop,requestId:waiting},{...owner,...patch});
  }
  assert.equal(b.requests.at(-1).type,'translate');
  await b.message(stop,owner);
  assert.equal((await inFlight).error,'disabled');
  assert.equal(b.requests.at(-1).type,'cancelTranslation');
  assert.equal(b.requests.at(-1).requestId,waiting);
  const count=b.requests.length;
  const beforeSettings=b.message({...translation,jobId},owner);
  await b.message(stop,owner);
  assert.equal((await beforeSettings).error,'disabled');
  assert.equal(b.requests.length,count);
});

test('display preferences do not cancel an in-flight translation',async()=>{
  const browser=browserFixture({releaseRepo:''});
  assert.equal((await browser.message({type:'models'},settingsSender)).ok,true);
  let complete;
  browser.setHandler((message,respond)=>{
    if(message.type==='translate')complete=()=>respond({id:message.id,ok:true,translations:['done']});
    else respond({id:message.id,ok:true});
  });
  const result=browser.message(translation);
  await new Promise(resolve=>setImmediate(resolve));
  await browser.message({type:'saveSettings',provider:'chatgpt',binding:0,patch:{displayOrder:'original-first',dual:false}},settingsSender);
  complete();
  const answer=await result;
  assert.equal(answer.ok,true);
  assert.deepEqual(answer.translations,['done']);
  assert.equal(browser.requests.some(message=>message.type==='cancel'),false);
});

test('only the bound options page can manage local models and a cold translation never starts cloud auth',async()=>{
  const browser=browserFixture({windows:true,releaseRepo:''});
  const session={provider:'local',binding:1};
  const send=(type,extra={})=>browser.message({...session,type,...extra},settingsSender);
  browser.setSettings({...session,consent:false,consentProvider:null});
  for(const type of ['localInfo','localInstall','localCancel','localStatus']){
    assert.equal((await browser.message({...session,type,slug:'qwen3:8b'})).error,'invalid');
    assert.equal((await send(type,{binding:0})).error,'disabled');
  }
  assert.equal((await send('localInstall',{slug:'qwen3:8b'})).error,'consent');
  assert.equal(browser.requests.length,0);
  browser.setSettings({consent:true,consentProvider:'local',model:'qwen3:8b'});
  assert.equal((await browser.message({...translation,...session})).ok,true);
  assert.deepEqual(browser.requests.map(m=>m.type),['translate']);
  assert.equal(browser.requests[0].provider,'local');
  assert.equal((await send('apiConnect',{key:'x'.repeat(20)})).error,'invalid');
  assert.equal((await send('localInstall',{slug:'qwen3:8b',key:'unused',url:'https://invalid.test'})).ok,true);
  assert.deepEqual(Object.keys(browser.requests.at(-1)).sort(),['id','provider','slug','type']);
  assert.equal((await send('localInfo')).ok,true);
  assert.equal(browser.tabs.length,0);
});

test('API credentials and update operations are restricted to the settings page',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const msg={type:'apiConnect',key:'sk-'+'x'.repeat(24)};
  assert.equal((await browser.message(msg)).ok,false);
  assert.equal((await browser.message(msg,settingsSender)).ok,false);
  for(const type of ['updateInfo','updatePreference','updateCheck','updateApply']){
    assert.equal((await browser.message({type,preference:'autoUpdateEnabled',enabled:true})).ok,false);
    assert.equal((await browser.message({type}, {...settingsSender,tab:{incognito:true}})).ok,false);
  }
  assert.equal((await browser.message({type:'updateInfo'},settingsSender)).state,'unconfigured');
  browser.setSettings({provider:'api',consent:false});
  assert.equal((await browser.message(msg,settingsSender)).error,'consent');
  assert.equal(browser.connections.length,0);
  browser.setSettings({consent:true});
  assert.equal((await browser.message(msg,settingsSender)).ok,true);
  assert.equal((await browser.message({...translation,provider:'chatgpt'})).error,'consent');
  await browser.message({...translation,key:'ignored',provider:'api'});
  assert.equal(browser.requests.at(-1).provider,'api');
  assert.equal('key' in browser.requests.at(-1),false);
});

test('draft translation uses an explicitly selected language and the authorized provider with automatic translation disabled',async()=>{
  const browser=browserFixture({releaseRepo:''});
  assert.equal((await browser.message({type:'login'},settingsSender)).ok,true);
  browser.setSettings({enabled:false,comments:false,chat:false});
  const draft={...translation,kind:'draft',texts:[' first line\nsecond line '],target:'ja'};
  const chat={...pageSender,url:'https://www.youtube.com/live_chat?v=example',frameId:2};
  const replay={...chat,url:'https://www.youtube.com/live_chat_replay?v=example'};
  for(const sender of [pageSender,chat]){
    const result=await browser.message({...draft,stream:'01234567-aaaa-bbbb-cccc-0123456789ab'},sender);
    assert.deepEqual(result.translations,['Translated '+draft.texts[0]]);
    const {id,...sent}=browser.requests.at(-1);
    assert.deepEqual(sent,{...draft,model:'fixture-model'});
  }
  assert.equal(browser.readSettings().target,'ko');
  assert.equal((await browser.message(translation)).error,'disabled');
  const requestCount=browser.requests.length;
  for(const invalid of [{target:'xx'},{texts:['a','b']},{texts:[' '.repeat(5)]},{texts:['a'.repeat(6001)]}]){
    assert.equal((await browser.message({...draft,...invalid})).error,'invalid');
  }
  for(const sender of [replay,{...pageSender,frameId:2},{...pageSender,tab:{...pageSender.tab,incognito:true}}]){
    assert.equal((await browser.message(draft,sender)).error,'invalid');
  }
  assert.equal((await browser.message({...draft,binding:1})).error,'consent');
  assert.equal(browser.requests.length,requestCount);
  browser.setSettings({blockedModels:['fixture-model']});
  assert.equal((await browser.message(draft)).error,'permission');
  browser.setSettings({consent:false});
  assert.equal((await browser.message(draft)).error,'consent');
  assert.equal((await browser.message({type:'openDraftSettings'},replay)).error,'invalid');
  assert.equal((await browser.message({type:'openDraftSettings'},chat)).ok,true);
  assert.equal(browser.tabs.at(-1),origin+'settings.html');
});

test('draft translation can use the local engine without opening a cloud session',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const scope={provider:'local',binding:1};
  browser.setSettings({...scope,enabled:false,consent:true,consentProvider:'local',model:'qwen3:8b'});
  const draft={...translation,...scope,kind:'draft',texts:['a'.repeat(6000)],target:'zh-Hant'};
  assert.equal((await browser.message(draft)).ok,true);
  assert.deepEqual(browser.requests,[{id:1,type:'translate',kind:'draft',provider:'local',
    model:'qwen3:8b',texts:draft.texts,target:'zh-Hant'}]);
  assert.deepEqual(browser.tabs,[]);
});

test('a different API service requires fresh consent and rejects queued requests and settings from the old binding',async()=>{
  const browser=browserFixture();
  const panel=(message)=>browser.message(message,settingsSender);
  const scope=provider=>({provider,binding:provider==='anthropic'?1:2});
  const select=async(choice,previous)=>{
    const result=await panel({type:'switchProvider',...previous,choice});
    assert.equal(result.ok,true);
    assert.deepEqual([result.settings.provider,result.settings.enabled,result.settings.consent,result.settings.model],[choice,false,false,'']);
  };
  await select('anthropic',{provider:'chatgpt',binding:0});
  const claude={type:'apiConnect',...scope('anthropic'),key:'sk-ant-'+'x'.repeat(24)};
  assert.equal((await panel(claude)).error,'consent');
  await panel({type:'saveSettings',...scope('anthropic'),patch:{consent:true,model:'claude-fixture'}});
  assert.equal((await panel(claude)).ok,true);
  await select('gemini',scope('anthropic'));
  assert.equal((await panel(claude)).error,'disabled');
  assert.equal((await panel({type:'saveSettings',...scope('anthropic'),patch:{consent:true}})).error,'disabled');
  const google={type:'apiConnect',...scope('gemini'),key:'AIza'+'y'.repeat(24)};
  assert.equal((await panel(google)).error,'consent');
  await panel({type:'saveSettings',...scope('gemini'),patch:{consent:true,model:'gemini-fixture'}});
  assert.equal((await panel(google)).ok,true);
  const manual={...translation,kind:'title'};
  assert.equal((await browser.message({...manual,...scope('anthropic')})).error,'consent');
  assert.equal((await browser.message({...manual,...scope('gemini')})).ok,true);
  const outbound=browser.requests.filter(m=>m.type==='translate');
  assert.deepEqual(outbound.map(m=>[m.provider,m.model,m.key]),[['gemini','gemini-fixture',undefined]]);
});

test('settings-only update actions validate preferences and isolate native update fields', async () => {
  const stored={daily:true};
  const browser=browserFixture({stored});
  const checkedAt=Date.now();
  const releasePage='https://github.com/tuna-dots/TubeLens/releases';
  browser.setHandler((message,reply)=>{
    const state={updateStatus:'current',updateCheck:'available',updateApply:'applied'}[message.type];
    assert.ok(state);
    assert.equal(message.version,manifest.version);
    assert.deepEqual(Object.keys(message).sort(),['id','type','version']);
    reply({id:message.id,ok:true,state,managed:true,latestVersion:message.type==='updateStatus'?null:'0.2.0',
      manualUrl:'https://example.test/untrusted',
      ...(message.type==='updateStatus'?{}:{checkedAt})});
  });
  const panel=message=>browser.message(message,settingsSender);
  const preference={type:'updatePreference',preference:'autoUpdateEnabled',enabled:true};
  assert.equal((await browser.message(preference)).ok,false);
  assert.equal((await panel({...preference,preference:'settings'})).ok,false);
  assert.equal((await panel({...preference,enabled:'true'})).ok,false);
  assert.deepEqual(browser.requests,[]);
  assert.deepEqual(await panel({type:'updateInfo'}),{ok:true,state:'idle',managed:true,version:manifest.version,
    daily:true,enabled:false,manualUrl:releasePage});
  assert.equal((await panel(preference)).enabled,true);
  assert.equal(stored.daily,true);
  const check=await panel({type:'updateCheck',url:'https://example.test/',version:'9.0.0',key:'ignored'});
  assert.deepEqual(check,{ok:true,state:'available',managed:true,version:manifest.version,enabled:true,daily:true,
    latestVersion:'0.2.0',checkedAt,manualUrl:releasePage+'/tag/desktop-v0.2.0'});
  assert.deepEqual(await panel({type:'updateInfo'}),check);
  assert.equal((await panel({type:'updateApply'})).state,'applied');
  assert.equal(browser.badges.at(-1),'↑');
});

test('startup opt-in preserves check-only and throttles checks and automatic installs separately from manual actions',async()=>{
  const stored={};
  const browser=browserFixture({stored});
  browser.setHandler((message,reply)=>{
    reply({id:message.id,ok:true,state:message.type==='updateApply'?'restart':'current',managed:true,
      latestVersion:message.type==='updateApply'?'0.2.0':undefined});
  });
  await browser.startup();
  assert.deepEqual(browser.requests,[]);
  stored.daily=true;
  stored.lastCheck=Date.now();
  await browser.startup();
  assert.deepEqual(browser.requests,[]);
  stored.lastCheck-=86400001;
  await browser.startup();
  await browser.startup();
  assert.deepEqual(browser.requests.map(m=>m.type),['updateCheck']);
  assert.equal(stored.autoUpdateEnabled,undefined);
  stored.lastCheck-=86400001;
  stored.updateLastStartup-=86400001;
  stored.autoUpdateEnabled=true;
  await Promise.all([browser.startup(),browser.startup()]);
  assert.deepEqual(browser.requests.map(m=>m.type),['updateCheck','updateApply']);
  assert.equal(browser.badges.at(-1),'↑');
  assert.equal((await browser.message({type:'updateCheck'},settingsSender)).state,'current');
  assert.equal(browser.requests.at(-1).type,'updateCheck');
});

test('unpacked reload honors opt-in and shares the daily limit with normal startup',async()=>{
  const stored={};
  const browser=browserFixture({stored});
  browser.setHandler((m,reply)=>reply({id:m.id,ok:true,managed:true,state:'current'}));
  await browser.installed('install');
  assert.equal(browser.requests.length,0);
  stored.autoUpdateEnabled=true;
  await browser.installed('chrome_update');
  assert.equal(browser.requests.length,0);
  await Promise.all([browser.installed('update'),browser.startup()]);
  await browser.installed('install');
  assert.deepEqual(browser.requests.map(r=>r.type),['updateApply']);
  stored.updateLastStartup=0;
  stored.autoUpdateEnabled=false;
  stored.daily=true;
  await browser.installed('install');
  assert.deepEqual(browser.requests.map(r=>r.type),['updateApply','updateCheck']);
});

test('cold native port retries once and preserves a completed update if the reply was lost',async()=>{
  const stored={autoUpdateEnabled:true};
  const browser=browserFixture({stored});
  browser.setHandler((m,reply,port)=>{
    if(browser.requests.length===1||m.type==='updateApply')return port.disconnect();
    reply({id:m.id,ok:true,managed:true,state:browser.requests.length>2?'restart':'current',
      latestVersion:browser.requests.length>2?'0.2.0':undefined});
  });
  const info=await browser.message({type:'updateInfo'},settingsSender);
  assert.equal(info.managed,true);
  await browser.startup();
  assert.deepEqual(browser.requests.map(r=>r.type),['updateStatus','updateStatus','updateApply','updateStatus']);
  assert.equal(stored.updateCache.result.state,'restart');
});

test('startup retries a failed port only after checking both disk and opt-in again',async()=>{
  const stored={autoUpdateEnabled:true};
  const browser=browserFixture({stored});
  browser.setHandler((m,reply,port)=>{
    if(browser.requests.length===1)return port.disconnect();
    reply({id:m.id,ok:true,managed:true,state:m.type==='updateStatus'?'current':'applied'});
  });
  await browser.startup();
  assert.deepEqual(browser.requests.map(r=>r.type),['updateApply','updateStatus','updateApply']);
  assert.equal(stored.updateCache.result.state,'applied');
  stored.updateLastStartup=0;
  browser.setHandler((m,reply,port)=>{
    if(m.type==='updateApply'){stored.autoUpdateEnabled=false;return port.disconnect();}
    reply({id:m.id,ok:true,managed:true,state:'current'});
  });
  await browser.startup();
  assert.deepEqual(browser.requests.slice(3).map(r=>r.type),['updateApply','updateStatus']);
  assert.equal(stored.updateLastStartup,0);
});

test('legacy helper checks stay manual and cannot enable automatic installation',async()=>{
  const browser=browserFixture();
  const panel=message=>browser.message(message,settingsSender);
  browser.setHandler((message,reply)=>{
    if(message.type==='update')reply({id:message.id,ok:true,configured:true,version:'0.2.0',
      url:'https://example.test/untrusted'});
    else reply({id:message.id,ok:false,error:'invalid'});
  });
  assert.equal((await panel({type:'updateInfo'})).state,'manual');
  assert.equal((await panel({type:'updateApply'})).managed,false);
  assert.equal((await panel({type:'updatePreference',preference:'autoUpdateEnabled',enabled:true})).ok,false);
  const check=await panel({type:'updateCheck'});
  assert.equal(check.state,'manual');
  assert.equal(check.latestVersion,'0.2.0');
  assert.equal(check.manualUrl,'https://github.com/tuna-dots/TubeLens/releases/tag/desktop-v0.2.0');
  assert.ok(!browser.requests.some(m=>m.type==='updateApply'));
});

test('background rejects untrusted senders, commands, page context and translation inputs before transport', {timeout: 3000}, async () => {
  const browser = browserFixture();
  const wrongSenders = [
    {...pageSender, id: 'forged-id'}, {...pageSender, url: 'https://www.youtube.com.invalid.test/watch?v=example'},
    {...pageSender, url: 'https://www.youtube.com/results?search_query=fixture'}, {...pageSender, frameId: 2},
    {...pageSender, tab: {url: 'https://invalid.test'}}, {...pageSender, tab: {url: youtube, incognito: true}},
  ];
  for (const sender of wrongSenders) assert.deepEqual(await browser.message(translation, sender), {ok: false, error: 'invalid'});
  for (const action of ['models', 'login', 'logout']) {
    assert.deepEqual(await browser.message({type: action}), {ok: false, error: 'invalid'});
  }
  assert.deepEqual(await browser.message(translation, settingsSender), {ok: false, error: 'invalid'});
  for (const texts of [undefined, [], [1], [' '], ['a'.repeat(6001)], ['x'.repeat(3000), 'y'.repeat(3001)], Array(13).fill('x')]) {
    assert.deepEqual(await browser.message({...translation, texts}), {ok: false, error: 'invalid'});
  }
  assert.deepEqual(await browser.message({...translation, kind: 'chat'}), {ok: false, error: 'invalid'});
  assert.deepEqual(await browser.message({...translation, target: 'en'}), {ok: false, error: 'consent'});
  assert.deepEqual(await browser.message(translation), {ok: false, error: 'signed_out'});
  assert.equal(browser.connections.length, 0);
  assert.deepEqual(browser.requests, []);
});

test('background authorizes panel sign-in and delegates only validated translation fields while consent is active', {timeout: 3000}, async () => {
  const browser = browserFixture();
  browser.click();
  assert.deepEqual(browser.tabs, [`${origin}settings.html`]);
  browser.setSettings({consent: false});
  assert.deepEqual(await browser.message({type: 'login'}, settingsSender), {ok: false, error: 'consent'});
  browser.setSettings({consent: true});
  assert.equal((await browser.message({type: 'login'}, settingsSender)).ok, true);
  assert.deepEqual(browser.tabs, [
    `${origin}settings.html`, 'https://auth.openai.com/api/accounts/authorize?fixture=1',
    'https://auth.openai.com/api/accounts/authorize?repeat=1',
  ]);
  const result = await browser.message({...translation, model: 'forged', endpoint: 'https://invalid.test'});
  assert.deepEqual(result.translations, ['Translated fixture']);
  assert.deepEqual(browser.requests.at(-1), {id: 2, ...translation, model: 'fixture-model'});
  const chat = {...pageSender, url: 'https://www.youtube.com/live_chat_replay?v=example', frameId: 17};
  assert.equal((await browser.message({...translation, kind: 'chat'}, chat)).ok, true);
  assert.equal((await browser.message({...translation, kind: 'captions'}, chat)).ok, false);
  browser.setSettings({comments: false});
  assert.deepEqual(await browser.message(translation), {ok: false, error: 'disabled'});
  browser.setSettings({enabled: 'yes', comments: true});
  assert.deepEqual(await browser.message(translation), {ok: false, error: 'disabled'});
  browser.setSettings({enabled: false});
  assert.deepEqual(await browser.message(translation), {ok: false, error: 'disabled'});
  assert.equal((await browser.message({...translation, kind: 'title'})).ok, true);
  browser.setSettings({consent: false});
  assert.deepEqual(await browser.message({...translation, kind: 'title'}), {ok: false, error: 'consent'});
});

test('background ignores late translations after settings change and resolves disconnected requests', {timeout: 3000}, async () => {
  const browser = browserFixture();
  assert.equal((await browser.message({type: 'models'}, settingsSender)).ok, true);
  let completion;
  let port;
  browser.setHandler((message, respond, connection) => {
    port = connection;
    if (message.type === 'translate') completion = () => respond({id: message.id, ok: true, translations: ['late translation']});
    else respond({id: message.id, ok: true});
  });
  const first = browser.message(translation);
  await new Promise(resolve => setImmediate(resolve));
  browser.setSettings({captions: false});
  completion();
  assert.deepEqual(await first, {ok: false, error: 'disabled'});
  assert.equal(browser.requests.some(message => message.type === 'cancel'), true);
  const second = browser.message(translation);
  await new Promise(resolve => setImmediate(resolve));
  port.disconnect();
  assert.deepEqual(await second, {ok: false, error: 'host'});
  assert.deepEqual(await browser.message(translation), {ok: false, error: 'signed_out'});
  assert.equal((await browser.message({type: 'logout'}, settingsSender)).ok, true);
  assert.deepEqual(await browser.message({...translation, kind: 'title'}), {ok: false, error: 'consent'});
});

test('Windows restores on first authorized use, shares a single model request and signs out from a cold start', async () => {
  const stored = {};
  const original = browserFixture({windows:true,stored});
  await original.message({type:'login'},settingsSender);
  const profile = stored.sessionProfile;
  assert.match(profile,/^[a-f0-9-]{36}$/);
  assert.deepEqual(Object.keys(stored),['sessionProfile']);
  assert.equal(original.requests[0].profile,profile);
  const fresh = browserFixture({windows:true,stored});
  fresh.setSettings({consent:false});
  assert.equal((await fresh.message(translation)).error,'consent');
  assert.equal(fresh.connections.length,0);
  fresh.setSettings({consent:true});
  const results=await Promise.all([fresh.message(translation),fresh.message({...translation,kind:'title'})]);
  assert.ok(results.every(result=>result.ok));
  assert.deepEqual(fresh.requests.map(m=>m.type),['models','translate','translate']);
  assert.equal(fresh.requests[0].profile,profile);
  assert.deepEqual(fresh.tabs,[]);
  fresh.connections[0].disconnect();
  assert.equal((await fresh.message(translation)).ok,true);
  assert.equal(fresh.requests.at(-2).type,'models');
  const cold = browserFixture({windows:true,stored});
  assert.ok((await cold.message({type:'logout'},settingsSender)).ok);
  assert.equal(cold.requests.at(-1).profile,profile);
  assert.equal(cold.requests.at(-1).type,'logout');
  assert.equal(stored.sessionProfile,null);
  assert.equal((await cold.message(translation)).error,'consent');
});

test('Windows preserves only the provider handle across local mode and a cold start',async()=>{
  for(const provider of ['chatgpt','api','gemini','anthropic','xai','openrouter']){
    const stored={},first=browserFixture({windows:true,stored});
    const cloud={provider,binding:1},local={provider:'local',binding:2};
    first.setSettings({...cloud,consentProvider:provider});
    const key='fake-'+provider+'-'.repeat(22);
    assert.ok((await first.message(provider==='chatgpt'?{type:'login',...cloud}:
      {type:'apiConnect',key,...cloud},settingsSender)).ok);
    const profile=stored.sessionProfile;
    assert.match(profile,/^[a-f0-9-]{36}$/);
    const paused=await first.message({type:'switchProvider',choice:'local',...cloud},settingsSender);
    assert.equal(paused.settings.enabled,false);
    assert.equal(paused.settings.consent,false);
    assert.equal(stored.sessionProfile,null);
    assert.equal(first.requests.some(m=>m.type==='logout'),false);
    assert.ok((await first.message({type:'saveSettings',...local,patch:{consent:true,model:'test-local'}},settingsSender)).ok);
    assert.ok((await first.message({...translation,...local,kind:'title'})).ok);
    assert.equal(first.requests.at(-1).profile,undefined);
    assert.equal(JSON.stringify(stored).includes(key),false);
    const next=browserFixture({windows:true,stored});
    next.setSettings(first.readSettings());
    const restored=await next.message({type:'switchProvider',...local,choice:provider},settingsSender);
    assert.equal(restored.settings.enabled,false);
    assert.equal(restored.settings.consent,true);
    assert.equal(restored.settings.model,'fixture-model');
    assert.equal(stored.sessionProfile,profile);
    const fresh=browserFixture({windows:true,stored});
    fresh.setSettings(restored.settings);
    const active={provider,binding:3};
    assert.equal((await fresh.message({...translation,...active})).error,'disabled');
    assert.ok((await fresh.message({...translation,...active,kind:'title'})).ok);
    assert.deepEqual(fresh.requests.map(m=>m.type),['models','translate']);
    assert.equal(fresh.requests[0].profile,profile);
    assert.ok((await fresh.message({type:'logout',...active},settingsSender)).ok);
    assert.equal(fresh.requests.at(-1).profile,profile);
    assert.equal(stored.sessionProfile,null);
    assert.equal(stored.pausedCloud,null);
  }
});

test('withdrawing consent during a cold restore suppresses queued translations',async()=>{
  const browser=browserFixture({windows:true,stored:{sessionProfile:crypto.randomUUID()}});
  let finish;
  browser.setHandler((m,reply)=>{
    if(m.type==='models')finish=()=>reply({id:m.id,ok:true});
    else reply({id:m.id,ok:true});
  });
  const pending=browser.message(translation);
  await new Promise(resolve=>setImmediate(resolve));
  await browser.message({type:'logout'},settingsSender);
  finish();
  assert.equal((await pending).ok,false);
  assert.ok(!browser.requests.some(m=>m.type==='translate'));
});

test('unavailable saved login never forwards text or initiates interactive login',async()=>{
  const browser=browserFixture({windows:true,stored:{sessionProfile:crypto.randomUUID()}});
  browser.setHandler((request,reply)=>reply({id:request.id,ok:false,error:'signed_out'}));
  assert.equal((await browser.message(translation)).error,'signed_out');
  assert.deepEqual(browser.requests.map(m=>m.type),['models']);
  assert.deepEqual(browser.tabs,[]);
});

const blockedFetch = `globalThis.fetch = async () => { throw new Error('External transport is disabled.'); };`;
const mockedAccount = `
  import {Account} from ${JSON.stringify(nativeAuth)};
  let connected = false;
  Object.defineProperty(Account.prototype, 'connected', {get: () => connected});
  Account.prototype.login = async open => { open('https://auth.openai.com/api/accounts/authorize?fixture=1'); connected = true; };
  Account.prototype.logout = async () => { connected = false; };
  Account.prototype.token = async () => 'fixture-secret';
  globalThis.fetch = async (url, request) => {
    if (request.headers.Authorization !== 'Bearer fixture-secret' || request.redirect !== 'error') throw new Error('Invalid transport');
    if (url === 'https://api.openai.com/v1/models') {
      return Response.json({models: [{visibility: 'list', slug: 'fixture-model', display_name: 'Fixture'}]});
    }
    if (url !== 'https://api.openai.com/v1/responses') throw new Error('External transport is disabled.');
    const {model, store, input} = JSON.parse(request.body);
    if (store !== false || model !== 'fixture-model') throw new Error('Invalid request');
    const {items} = JSON.parse(input[0].content);
    if (items[0]?.text === 'quota') return new Response(null, {status: 429});
    const translations = items.map(item => ({id: item.id, text: 'Translated ' + item.text}));
    const data = JSON.stringify({type: 'response.output_text.delta', delta: JSON.stringify({translations})});
    return new Response('data: ' + data + '\\n\\ndata: {"type":"response.completed"}\\n\\n');
  };
`;

function frame(message) {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}

async function launchHost(t, caller = origin, preload = blockedFetch, reuseHome) {
  const root = resolve(tmpdir());
  const home = reuseHome || await mkdtemp(join(root, 'tubelens-pc-fixture-'));
  const entry = reuseHome ? join(home,'host.mjs') : nativeEntry;
  const env = {HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TEMP: home, TMP: home};
  for (const key of ['SystemRoot', 'WINDIR']) if (process.env[key]) env[key] = process.env[key];
  const module = `data:text/javascript;base64,${Buffer.from(preload).toString('base64')}`;
  const child = spawn(process.execPath, ['--import', module, entry, caller], {cwd: home, env, windowsHide: true});
  const exit = new Promise((resolve, reject) => {
    child.once('close', (code, signal) => resolve({code, signal}));
    child.once('error', reject);
  });
  t.after(async () => {
    try {
      child.stdin.destroy();
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exit;
    } finally {
      if (!reuseHome && dirname(resolve(home)) === root && basename(home).startsWith('tubelens-pc-fixture-')) {
        await rm(home, {recursive: true, force: true});
      }
    }
  });
  const responses = [];
  let stderr = '';
  let buffer = Buffer.alloc(0);
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const size = buffer.readUInt32LE();
      if (buffer.length < 4 + size) break;
      responses.push(JSON.parse(buffer.subarray(4, 4 + size).toString()));
      buffer = buffer.subarray(4 + size);
    }
  });
  async function reply(id) {
    for (let attempt = 0; attempt < (reuseHome ? 500 : 100); attempt++) {
      const response = responses.find(value => value.id === id && typeof value.ok === 'boolean');
      if (response) return response;
      if (child.exitCode !== null) assert.fail(`Native host stopped before reply ${id}: ${stderr}`);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail(`No native reply for ${id}: ${stderr}`);
  }
  return {child, exit, home, reply, responses};
}

test('separate Windows helper processes restore, rotate, translate and remove the saved grant without a network',
  {skip:process.platform!=='win32',timeout:30000}, async t=>{
  const home=await mkdtemp(join(resolve(tmpdir()),'tubelens-restart-'));
  t.after(async()=>{if(dirname(resolve(home))===resolve(tmpdir())&&basename(home).startsWith('tubelens-restart-'))
    await rm(home,{recursive:true,force:true});});
  for(const name of nativeParts)await copyFile(join(dirname(nativeEntry),name),join(home,name));
  const dir=join(home,'.tubelens-desktop'),profile=crypto.randomUUID();
  const store=new WindowsSessionStore(home,profile);
  await mkdir(dir);
  const hostId='urn:uuid:'+crypto.randomUUID(),clientId='fixture',fingerprint='a'.repeat(64);
  await writeFile(join(dir,'chatgpt-host.json'),JSON.stringify({ext_agent_host_id:hostId}));
  await writeFile(join(dir,'chatgpt-client.json'),JSON.stringify({client_id:clientId,subject_hash:fingerprint}));
  await store.write({version:1,hostId,clientId,fingerprint,refresh:'fixture-0',scope:'resource.invoke chatgpt.tokens.use.direct'});
  for(let i=0;i<2;i++){
    const transport=`
      globalThis.fetch=async (url,opts)=>{
        if(url.endsWith('/oauth/token')&&opts.body.get('refresh_token')==='fixture-${i}')
          return Response.json({refresh_token:'fixture-${i+1}',access_token:'fixture-access',expires_in:300,token_type:'Bearer'});
        if(opts.headers?.Authorization!=='Bearer fixture-access')throw Error('no fixture token');
        if(url.endsWith('/models'))return Response.json({models:[{slug:'fixture-model',visibility:'list'}]});
        if(url.endsWith('/responses')){
          const data=JSON.stringify({type:'response.output_text.delta',delta:JSON.stringify({translations:[{id:0,text:'ok'}]})});
          return new Response('data: '+data+'\\n\\ndata: {"type":"response.completed"}\\n\\n');
        }
        throw Error('transport disabled');
      };`;
    const host=await launchHost(t,origin,transport,home);
    host.child.stdin.write(frame({id:1,type:'models',profile}));
    assert.equal((await host.reply(1)).ok,true);
    host.child.stdin.write(frame({id:2,...translation,model:'fixture-model'}));
    assert.deepEqual((await host.reply(2)).translations,['ok']);
    assert.equal(JSON.stringify(host.responses).includes('fixture-access'),false);
    host.child.stdin.end();
    await host.exit;
    assert.equal((await store.read()).refresh,'fixture-'+(i+1));
  }
  const last=await launchHost(t,origin,`globalThis.fetch=async()=>new Response(null,{status:400});`,home);
  last.child.stdin.write(frame({id:1,type:'logout',profile}));
  assert.equal((await last.reply(1)).error,'revocation');
  assert.equal(await store.read(),null);
  last.child.stdin.end();
  await last.exit;
});

test('native host rejects another extension ID before initializing the profile', {timeout: 5000}, async t => {
  const host = await launchHost(t, 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/');
  assert.deepEqual(await host.exit, {code: 1, signal: null});
  assert.deepEqual(host.responses, []);
  assert.deepEqual(await readdir(host.home), []);
});

test('native host parses fragmented/batched messages, requires a session and stops on oversized frames', {timeout: 5000}, async t => {
  const host = await launchHost(t);
  const packet = frame({id: 1, type: 'models'});
  host.child.stdin.write(packet.subarray(0, 3));
  host.child.stdin.write(Buffer.concat([packet.subarray(3), frame({id: 2, ...translation}), frame({id: 3, type: 'cancel'})]));
  assert.deepEqual(await host.reply(1), {id: 1, ok: false, error: 'signed_out'});
  assert.deepEqual(await host.reply(2), {id: 2, ok: false, error: 'signed_out'});
  assert.deepEqual(await host.reply(3), {id: 3, ok: true});
  const header = Buffer.alloc(4);
  header.writeUInt32LE(65537);
  host.child.stdin.write(header);
  assert.deepEqual(await host.exit, {code: 0, signal: null});
});

test('native host delegates sign-in and translation through a local fake account and transport', {timeout: 5000}, async t => {
  const host = await launchHost(t, origin, mockedAccount);
  host.child.stdin.write(frame({id: 1, type: 'login'}));
  assert.deepEqual(await host.reply(1), {id: 1, ok: true, models: [{slug: 'fixture-model', name: 'Fixture'}]});
  assert.deepEqual(host.responses[0], {id: 1, open: 'https://auth.openai.com/api/accounts/authorize?fixture=1'});
  host.child.stdin.write(frame({id: 2, ...translation, model: 'fixture-model', streamRows: true}));
  assert.deepEqual(await host.reply(2), {id: 2, ok: true, translations: ['Translated fixture']});
  assert.deepEqual(host.responses.filter(m=>m.id===2), [
    {id: 2, progress: true, index: 0, text: 'Translated fixture'},
    {id: 2, ok: true, translations: ['Translated fixture']},
  ]);
  host.child.stdin.write(frame({id: 3, ...translation, texts: ['quota'], model: 'fixture-model'}));
  assert.deepEqual(await host.reply(3), {id: 3, ok: false, error: 'quota',level:'normal',retryAfterMs:1000});
  host.child.stdin.write(frame({id: 4, type: 'logout'}));
  assert.deepEqual(await host.reply(4), {id: 4, ok: true});
  host.child.stdin.write(frame({id: 5, ...translation, model: 'fixture-model'}));
  assert.deepEqual(await host.reply(5), {id: 5, ok: false, error: 'signed_out'});
  assert.equal(JSON.stringify(host.responses).includes('fixture-secret'), false);
  host.child.stdin.end();
  assert.deepEqual(await host.exit, {code: 0, signal: null});
});

test('native host forwards a rolling cloud RPM retry delay', {timeout: 5000}, async t => {
  const host = await launchHost(t, origin, mockedAccount);
  host.child.stdin.write(frame({id: 1, type: 'login'}));
  assert.equal((await host.reply(1)).ok, true);
  host.child.stdin.write(frame({id: 2, ...translation, model: 'fixture-model', rpm: 1}));
  assert.equal((await host.reply(2)).ok, true);
  host.child.stdin.write(frame({id: 3, ...translation, model: 'fixture-model', rpm: 1}));
  const busy = await host.reply(3);
  assert.equal(busy.ok, false);
  assert.equal(busy.error, 'busy');
  assert.ok(busy.retryAfterMs > 0 && busy.retryAfterMs <= 60000);
  assert.equal(host.responses.filter(m=>m.id===3).length, 1);
});

test('native API credentials survive helper exit and a separate local session until a cold logout',
  {skip:process.platform!=='win32',timeout:30000}, async t=>{
  const home=await mkdtemp(join(resolve(tmpdir()),'tubelens-api-restart-'));
  t.after(async()=>{if(dirname(resolve(home))===resolve(tmpdir())&&basename(home).startsWith('tubelens-api-restart-'))
    await rm(home,{recursive:true,force:true});});
  for(const name of nativeParts)await copyFile(join(dirname(nativeEntry),name),join(home,name));
  const provider='api',profile=crypto.randomUUID(),key='sk-'+'fixture'.repeat(4);
  const scope={provider,profile};
  const transport=`
    globalThis.fetch=async (url,opts)=>{
      if(opts.headers?.Authorization!==${JSON.stringify('Bearer '+key)})throw Error('Unexpected transport');
      if(url==='https://api.openai.com/v1/models')return Response.json({data:[{id:'gpt-4o'}]});
      if(url==='https://api.openai.com/v1/responses'){
        const data=JSON.stringify({type:'response.output_text.delta',delta:JSON.stringify({translations:[{id:0,text:'ok'}]})});
        return new Response('data: '+data+'\\n\\ndata: {"type":"response.completed"}\\n\\n');
      }
      throw Error('External transport is disabled');
    };`;
  const first=await launchHost(t,origin,transport,home);
  first.child.stdin.write(frame({id:1,type:'apiConnect',...scope,key}));
  assert.deepEqual(await first.reply(1),{id:1,ok:true,models:[{slug:'gpt-4o',name:'gpt-4o'}]});
  first.child.stdin.write(frame({id:2,type:'models',...scope,profile:crypto.randomUUID()}));
  assert.equal((await first.reply(2)).error,'invalid');
  first.child.stdin.write(frame({id:3,type:'logout',...scope,provider:'anthropic'}));
  assert.equal((await first.reply(3)).error,'invalid');
  first.child.stdin.end();
  await first.exit;

  const local=await launchHost(t,origin,blockedFetch,home);
  local.child.stdin.write(frame({id:1,type:'localStatus',provider:'local'}));
  assert.deepEqual(await local.reply(1),{id:1,ok:true,download:null});
  local.child.stdin.end();
  await local.exit;

  const restored=await launchHost(t,origin,transport,home);
  restored.child.stdin.write(frame({id:1,type:'models',...scope}));
  assert.deepEqual(await restored.reply(1),{id:1,ok:true,models:[{slug:'gpt-4o',name:'gpt-4o'}]});
  restored.child.stdin.write(frame({id:2,...translation,provider,model:'gpt-4o'}));
  assert.deepEqual(await restored.reply(2),{id:2,ok:true,translations:['ok'],requestCount:1});
  assert.equal(JSON.stringify(restored.responses).includes(key),false);
  restored.child.stdin.end();
  await restored.exit;

  const logout=await launchHost(t,origin,blockedFetch,home);
  logout.child.stdin.write(frame({id:1,type:'logout',...scope}));
  assert.deepEqual(await logout.reply(1),{id:1,ok:true});
  logout.child.stdin.end();
  await logout.exit;

  const last=await launchHost(t,origin,blockedFetch,home);
  last.child.stdin.write(frame({id:1,type:'models',...scope}));
  assert.deepEqual(await last.reply(1),{id:1,ok:false,error:'signed_out'});
  last.child.stdin.end();
  await last.exit;
});

for (const type of ['commentStatus','captionStatus']) test(type + ' only queries the clicked non-private tab from settings', async () => {
  const browser = browserFixture({releaseRepo: ''});
  const msg = {type};
  browser.click({id: 17});
  assert.equal((await browser.message(msg, pageSender)).ok, false);
  assert.deepEqual(await browser.message(msg, settingsSender), {ok: true, tab: 17, type, frame: 0});
  browser.click({id: 18, incognito: true});
  assert.equal((await browser.message(msg, settingsSender)).ok, false);
  assert.equal(browser.requests.length, 0);
});

test('the worker binds row previews to the requesting document and uses the saved rate',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const save=rpm=>browser.message({type:'saveSettings',provider:'chatgpt',binding:0,patch:{rpm}},settingsSender);
  for (const bad of [0,61,4.5,'14']) assert.equal((await save(bad)).ok,false);
  assert.equal((await save(23)).ok,true);
  assert.equal((await browser.message({type:'login'},settingsSender)).ok,true);
  const frames=[];
  browser.tabApi.sendMessage=async (...args)=>frames.push(structuredClone(args));
  const stream='0c209178-b47f-401a-beef-e1a3608315ff';
  browser.setHandler(({id,rpm,streamRows},reply)=>{
    assert.equal(rpm,23);
    assert.equal(streamRows,true);
    reply({id,progress:true,index:2,text:'out of range'});
    reply({id,progress:true,index:0,text:'early'});
    reply({id,ok:true,translations:['early']});
    reply({id,progress:true,index:0,text:'late'});
  });
  const sender={...pageSender,tab:{...pageSender.tab,id:7},documentId:'fixture-document'};
  assert.equal((await browser.message({...translation,rpm:60,stream},sender)).ok,true);
  assert.deepEqual(frames,[[7,{type:'translationRow',stream,index:0,text:'early'},{documentId:sender.documentId}]]);
});

test('a custom endpoint is fixed at consent, cannot take page keys or URLs, and restores only its own profile',async()=>{
  const stored={},b=browserFixture({windows:true,stored}),panel=m=>b.message(m,settingsSender);
  const custom={binding:1,provider:'custom'},baseUrl='https://service.example.org/v1';
  await panel({type:'switchProvider',choice:'custom',binding:0,provider:'chatgpt'});
  const grant=url=>panel({type:'saveSettings',...custom,patch:{consent:true,baseUrl:url,model:'test/model',target:'ko'}});
  for(const invalid of ['http://example.org','https://user:pass@example.org','https://127.0.0.1/v1',
      baseUrl+'?key=test',baseUrl+'/../other',baseUrl+'/chat/completions'])assert.equal((await grant(invalid)).ok,false);
  assert.ok((await grant(baseUrl+'/')).ok);
  assert.equal((await grant('https://second.example.org')).ok,false);
  const key='fake-credential-only';
  const connect={type:'apiConnect',...custom,key,model:'test/model',selectedModel:'test/model',target:'ko',baseUrl};
  assert.equal((await panel({...connect,baseUrl:'https://second.example.org'})).ok,false);
  assert.ok((await panel(connect)).ok);
  const handle=stored.sessionProfile;
  const probe={type:'apiTest',...custom,baseUrl,model:'test/model',target:'ko',texts:['not allowed'],key:'not allowed'};
  assert.equal((await b.message(probe)).ok,false);
  assert.ok((await panel(probe)).ok);
  assert.equal(b.requests.at(-1).key,undefined);
  assert.equal(b.requests.at(-1).texts,undefined);
  await b.message({...translation,...custom,kind:'title',baseUrl:'https://other.example.org'});
  assert.equal(b.requests.at(-1).baseUrl,baseUrl);
  assert.equal(b.requests.at(-1).type,'translate');
  assert.ok((await panel({type:'switchProvider',choice:'deepseek',...custom})).ok);
  assert.equal(stored.sessionProfile,null);
  assert.equal(b.readSettings().baseUrl,undefined);
  const scope={provider:'deepseek',binding:2};
  await panel({type:'saveSettings',...scope,patch:{consent:true}});
  await panel({type:'apiConnect',...scope,key:'key-of-second-service',baseUrl});
  assert.notEqual(stored.sessionProfile,handle);
  assert.equal(b.requests.at(-1).baseUrl,undefined);
  const next=await panel({type:'switchProvider',choice:'custom',...scope});
  assert.equal(next.settings.baseUrl,baseUrl);
  assert.equal(next.settings.enabled,false);
  assert.equal(stored.sessionProfile,handle);
  assert.ok(!JSON.stringify(stored).includes(key));
  assert.equal((await panel(probe)).error,'disabled');
  await panel({type:'logout',provider:'custom',binding:3});
  assert.equal(b.requests.at(-1).baseUrl,baseUrl);
  assert.equal(stored.sessionProfile,null);
  assert.ok(!stored.connections.custom);
});

test('a queued change from another settings tab blocks stale paid samples and manual setup tests',async()=>{
  const b=browserFixture({releaseRepo:''});
  const scope={provider:'deepseek',binding:2};
  b.setSettings({...scope,consent:true,consentProvider:scope.provider,model:'model-a',target:'ko',rpm:1});
  const first={...settingsSender,tab:{id:11}},second={...settingsSender,tab:{id:12}};
  const save=patch=>b.message({type:'saveSettings',...scope,patch},first);
  await b.message({type:'apiConnect',...scope,key:'fixture-key'},first);
  const test={type:'apiTest',...scope,model:'model-a',target:'ko'};
  const manual={type:'apiConnect',...scope,key:'replacement-key',model:'manual',selectedModel:'model-a',target:'ko'};
  const before=b.requests.length;
  const write=save({model:'model-b'});
  const stale=b.message(test,second);
  assert.equal((await write).ok,true);
  assert.equal((await stale).error,'sample_changed');
  assert.equal((await b.message(manual,second)).error,'sample_changed');
  assert.deepEqual(b.requests.slice(before).filter(m=>m.type==='apiTest'||m.type==='apiConnect'),[]);
  await save({target:'fr'});
  assert.equal((await b.message({...test,model:'model-b'},second)).error,'sample_changed');
  assert.equal((await b.message({...test,model:'model-b',target:'fr',rpm:60},second)).ok,true);
  assert.equal(b.requests.at(-1).type,'apiTest');
  assert.equal(b.requests.at(-1).model,'model-b');
  assert.equal(b.requests.at(-1).target,'fr');
  assert.equal(b.requests.at(-1).rpm,1);
  assert.equal((await b.message({...manual,selectedModel:'model-b',target:'fr',rpm:60},second)).ok,true);
  assert.equal(b.requests.at(-1).type,'apiConnect');
  assert.equal(b.requests.at(-1).model,'manual');
  assert.equal(b.requests.at(-1).target,'fr');
  assert.equal(b.requests.at(-1).rpm,1);
});

test('a selection changed during native restoration is rechecked before starting a sample',async()=>{
  const b=browserFixture({releaseRepo:'',windows:true,stored:{sessionProfile:crypto.randomUUID()}});
  const scope={provider:'deepseek',binding:2};
  b.setSettings({...scope,consent:true,consentProvider:scope.provider,model:'model-a',target:'ko'});
  let restore;
  const restoring=new Promise(resolve=>b.setHandler((m,reply)=>{
    if(m.type==='models'){
      restore=()=>reply({id:m.id,ok:true,models:[{slug:'model-a',name:'A'}]});
      resolve();
    }else reply({id:m.id,ok:true});
  }));
  const probe=b.message({type:'apiTest',...scope,model:'model-a',target:'ko'},settingsSender);
  await restoring;
  assert.equal((await b.message({type:'saveSettings',...scope,patch:{target:'fr'}},settingsSender)).ok,true);
  restore();
  assert.equal((await probe).error,'sample_changed');
  assert.equal(b.requests.some(m=>m.type==='apiTest'),false);
});

test('a denied sample blocks native dispatch and provider POSTs until the same model recovers',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const scope={provider:'deepseek',binding:2};
  const panel=message=>browser.message({...message,...scope},settingsSender);
  const auto=()=>browser.message({...translation,...scope});
  const select=model=>panel({type:'saveSettings',patch:{model}});
  const sample={type:'apiTest',model:'model-a',target:'ko'};
  browser.setSettings({...scope,consentProvider:scope.provider,model:sample.model});
  const posts=[];
  let status=403;
  const engine=new Engine({connected:false},async(_url,options)=>{
    if(options.method!=='POST')return Response.json({data:[{id:'model-a'},{id:'model-b'}]});
    const {model}=JSON.parse(options.body);
    posts.push(model);
    if(model==='model-a'&&status)return new Response(null,{status});
    return Response.json({choices:[{finish_reason:'stop',message:{
      content:JSON.stringify({translations:[{id:0,text:'번역'}]})
    }}]});
  });
  browser.setHandler((m,reply)=>engine.run(m).then(result=>reply({id:m.id,ok:true,...result}),
    error=>reply({id:m.id,ok:false,error:error.message})));
  assert.equal((await panel({type:'apiConnect',key:'fixture-key'})).ok,true);
  assert.equal((await panel(sample)).error,'permission');
  assert.deepEqual(browser.readSettings().blockedModels,['model-a']);
  const before=browser.requests.length;
  assert.equal((await auto()).error,'permission');
  assert.equal((await auto()).error,'permission');
  assert.equal(browser.requests.length,before);
  const cold=browserFixture({releaseRepo:''});
  cold.setSettings(browser.readSettings(),true);
  assert.equal((await cold.message({...translation,...scope})).error,'permission');
  assert.equal(cold.requests.length,0);
  await assert.rejects(engine.run({...translation,provider:scope.provider,model:'model-a'}),{message:'permission'});
  assert.deepEqual(posts,['model-a']);
  assert.equal((await select('model-b')).ok,true);
  assert.equal((await auto()).ok,true);
  assert.equal((await select('model-a')).ok,true);
  assert.equal((await auto()).error,'permission');
  status=0;
  assert.equal((await panel(sample)).ok,true);
  assert.equal((await auto()).ok,true);
  status=403; // DeepSeek 402 is a balance failure, not model access.
  assert.equal((await auto()).error,'permission');
  assert.equal((await auto()).error,'permission');
  status=0;
  assert.equal((await browser.message({...translation,...scope,kind:'title'})).ok,true);
  assert.equal((await auto()).ok,true);
  assert.deepEqual(posts,['model-a','model-b','model-a','model-a','model-a','model-a','model-a']);
  assert.deepEqual(browser.readSettings().blockedModels,[]);
});

test('a delayed denial cannot override a newer successful sample for the same model',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const scope={provider:'deepseek',binding:2};
  const model='model-a';
  browser.setSettings({...scope,consentProvider:scope.provider,model});
  const auto={...translation,...scope};
  const panel=message=>browser.message({...message,...scope},settingsSender);
  let release;
  let count=0;
  const waiting=new Promise(resolve=>{release=resolve;});
  const engine=new Engine({connected:false},async(_url,options)=>{
    if(options.method!=='POST')return Response.json({data:[{id:model}]});
    if(++count===1)return new Promise(resolve=>release(()=>resolve(new Response(null,{status:403}))));
    return Response.json({choices:[{finish_reason:'stop',message:{
      content:JSON.stringify({translations:[{id:0,text:'번역'}]})
    }}]});
  });
  browser.setHandler((m,reply)=>engine.run(m).then(result=>reply({id:m.id,ok:true,...result}),
    error=>reply({id:m.id,ok:false,error:error.message})));
  assert.equal((await panel({type:'apiConnect',key:'fixture-key'})).ok,true);
  const old=browser.message(auto);
  const deny=await waiting;
  assert.equal((await panel({type:'apiTest',model,target:'ko'})).ok,true);
  deny();
  assert.equal((await old).error,'permission');
  assert.equal(browser.readSettings().blockedModels,undefined);
  assert.equal((await browser.message(auto)).ok,true);
  assert.equal(count,3);
});


test('Gemini blocks rejected automatic translations across tabs and worker restarts until an explicit recovery',async()=>{
  const stored={};
  const browser=browserFixture({releaseRepo:'',stored});
  const scope={provider:'gemini',binding:3};
  const model='gemini-text';
  const panel=m=>browser.message({...m,...scope},settingsSender);
  const send=(kind='comments',sender=pageSender)=>browser.message({...translation,...scope,kind},sender);
  const settings={...scope,consentProvider:scope.provider,model};
  browser.setSettings(settings);
  const connect={type:'apiConnect',key:'fixture-key-value'};
  let outcome={ok:false,error:'bad_request',requestFailed:true,requestCount:1};
  browser.setHandler((m,reply)=>reply({id:m.id,...(m.type==='translate'||m.type==='apiTest'?outcome:{ok:true})}));
  assert.equal((await panel(connect)).ok,true);
  assert.equal((await send()).error,'bad_request');
  assert.equal((await send('comments',{...pageSender,tab:{...pageSender.tab,id:2}})).error,'bad_request');
  assert.equal(browser.requests.filter(m=>m.type==='translate').length,1);
  assert.deepEqual(structuredClone(stored.apiUsage.gemini),{requests:1,inputTokens:0,inputTokensReported:0,
    outputTokens:0,outputTokensReported:0,totalTokens:0,totalTokensReported:0});

  const cold=browserFixture({releaseRepo:''});
  cold.setSettings(browser.readSettings(),true);
  const request={...translation,...scope};
  assert.equal((await cold.message(request)).error,'bad_request');
  assert.deepEqual(cold.requests,[]);

  outcome={ok:true,translations:['translation'],requestCount:1,usage:{inputTokens:0,outputTokens:2,totalTokens:2}};
  assert.equal((await panel({type:'apiTest',model,target:'ko',texts:['must not be sent']})).ok,true);
  assert.deepEqual(browser.requests.at(-1),{type:'apiTest',id:3,provider:'gemini',model,target:'ko',consent:true});
  assert.equal((await send()).ok,true);
  assert.equal(stored.apiUsage.gemini.requests,3);
  assert.equal(stored.apiUsage.gemini.inputTokens,0);
  assert.equal(stored.apiUsage.gemini.inputTokensReported,2);
  assert.equal(stored.apiUsage.gemini.totalTokens,4);
});

test('the third actual paid automatic failure pauses a model, and unrelated replies do not count',async()=>{
  const browser=browserFixture({releaseRepo:''});
  const scope={provider:'gemini',binding:4};
  const panel=m=>browser.message({...m,...scope},settingsSender);
  const model='gemini-text';
  browser.setSettings({...scope,consentProvider:scope.provider,model});
  const send=(kind='comments')=>browser.message({...translation,...scope,kind});
  let outcome={ok:false,error:'busy'};
  browser.setHandler((m,reply)=>reply({id:m.id,...(m.type==='translate'?outcome:{ok:true})}));
  await panel({type:'apiConnect',key:'fixture-key-value'});
  for(let n=0;n<3;n++)assert.equal((await send()).error,'busy');
  assert.equal(browser.readSettings().autoFailures,undefined);
  outcome={ok:false,error:'response',requestCount:1,requestFailed:true};
  for(let n=0;n<3;n++)assert.equal((await send()).error,'response');
  assert.deepEqual(browser.readSettings().autoFailures[model],{count:3,reason:'paused'});
  assert.equal((await send()).error,'paused');
  assert.equal(browser.requests.filter(m=>m.type==='translate').length,6);
  assert.equal((await panel({type:'saveSettings',patch:{model:'different-text'}})).ok,true);
  outcome={ok:true,translations:['ok']};
  assert.equal((await send()).ok,true);
  assert.equal((await panel({type:'saveSettings',patch:{model}})).ok,true);
  assert.equal((await send()).error,'paused');
  assert.equal((await send('title')).ok,true);
  assert.equal((await send()).ok,true);
});


test('cancelling an in-flight paid request retains usage reported by the native helper',async()=>{
  const stored={};
  const browser=browserFixture({releaseRepo:'',stored});
  const scope={provider:'gemini',binding:8};
  browser.setSettings({...scope,consentProvider:scope.provider});
  const owner={...pageSender,tab:{...pageSender.tab,id:34}};
  let complete;
  let sent;
  const dispatched=new Promise(resolve=>{sent=resolve;});
  browser.setHandler((m,reply)=>{
    if(m.type==='translate'){
      complete=()=>reply({id:m.id,ok:false,error:'disabled',requestCount:1});
      sent();
    }else reply({id:m.id,ok:true});
  });
  await browser.message({type:'apiConnect',...scope,key:'fixture-key-value'},settingsSender);
  const jobId=crypto.randomUUID();
  const request=browser.message({...translation,...scope,jobId},owner);
  await dispatched;
  assert.equal((await browser.message({type:'cancelTranslation',jobId},owner)).ok,true);
  assert.equal((await request).error,'disabled');
  complete();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(stored.apiUsage.gemini.requests,1);
  assert.equal(stored.apiUsage.gemini.totalTokensReported,0);
  assert.equal(browser.readSettings().autoFailures,undefined);
});

test('native protection status identifies the helper independently of a caller-supplied version',async t=>{
  const host=await launchHost(t);
  host.child.stdin.write(frame({id:1,type:'protectionStatus',version:'0.0.1'}));
  const status=await host.reply(1);
  assert.equal(status.ok,true);
  assert.equal(status.helperVersion,manifest.version);
  assert.deepEqual(status.protections,[]);
});

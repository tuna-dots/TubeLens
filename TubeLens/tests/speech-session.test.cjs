// SPDX-License-Identifier: GPL-3.0-only
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../app/src/main/assets/mobile/speech-mobile.js'),'utf8');
const delaySource=require('node:fs').readFileSync(require.resolve('../app/src/main/assets/mobile/speech-delay.js'),'utf8');

test('a black or unavailable video surface keeps the original playback visible and audible',()=>{
  for(const fail of ['black','solid','error']){
    const notices=[];
    let read=false,released=false;
    const gl=new Proxy({getProgramParameter:()=>true,isContextLost:()=>false,NO_ERROR:0,getError:()=>0,
      getExtension:()=>({loseContext(){released=true}}),readPixels(...args){read=true;if(fail==='error')throw Error();
        if(fail==='solid')args.at(-1).fill(64);}},
      {get:(target,key)=>target[key]??(()=>{})});
    const scope={performance,AbortController,clearInterval,navigator:{hardwareConcurrency:8},createImageBitmap(){},
      document:{createElement(){return {setAttribute(){},style:{},remove(){},attachShadow:()=>({append(){}}),
        getContext:kind=>kind==='webgl'?gl:{drawImage(){}}}}}};
    vm.runInNewContext(delaySource,scope);
    const video={videoWidth:1920,videoHeight:1080,parentElement:{},isConnected:true,muted:false,currentTime:123,
      playbackRate:1,after(){assert.fail('do not cover the original')}};
    const out=scope.TLMobileDelay.start({video,context:{createScriptProcessor(){}},stream:{getAudioTracks:()=>[{}]},
      valid:()=>true,notify:key=>notices.push(key)});
    assert.equal(out.active,false);assert.equal(video.muted,false);assert.equal(video.currentTime,123);
    assert.deepEqual(notices,['fallback']);assert.ok(read&&released);
  }
});

function fixture(tracks=[],id='abcdefghijk'){
  let clock=0,click,message,tick,context,processor,layer;
  const sent=[],events=[];
  const video=Object.assign(new EventTarget(),{currentSrc:'blob:video',currentTime:3975,readyState:4,playbackRate:1,isConnected:true,
    closest(){},captureStream(){events.push('connected');return {getAudioTracks:()=>[{}],getTracks:()=>[]}}});
  const node=()=>({connect(){},disconnect(){},gain:{}});
  class Context{
    constructor(){context=this;this.sampleRate=16000;this.state='suspended'}
    async resume(){events.push('resume');this.state='running'}
    async close(){this.state='closed'}
    createMediaStreamSource(){return node()}
    createGain(){return node()}
    createScriptProcessor(){return processor=node()}
  }
  const make=()=>({isConnected:true,children:[],append(x){this.children.push(x)},replaceChildren(){this.children=[]},remove(){this.isConnected=false}});
  const scope={window:{AudioContext:Context},URL,AbortController,btoa,location:{href:'https://www.youtube.com/watch?v=abcdefghijk'},
    TubeLens:{watch:true,video:()=>video,live:()=>false,send:(kind,body)=>sent.push({kind,...body}),log(){},on:f=>message=f},
    document:{querySelector(){},documentElement:{setAttribute(){},removeAttribute(){}},createElement:make,createTextNode:x=>x,body:{append:x=>layer=x}},
    addEventListener(){},setInterval:f=>tick=f,clearInterval(){},setTimeout(){},performance:{now:()=>clock}};
  scope.Captions={manual:t=>t.kind!=='asr'};
  vm.runInNewContext(source,scope);
  scope.TLSpeech.attach({setAttribute(){},addEventListener:(_,fn)=>click=fn},{state:()=>({video:id,tracks})});
  return {sent,events,video,scope,get context(){return context},get layer(){return layer},
    press:(isTrusted=true)=>click({isTrusted,preventDefault(){},stopPropagation(){}}),
    wait:ms=>{clock+=ms;tick()},receive:(op,body)=>message({op,ticket:1,...body}),
    chunk(n){video.currentTime+=n;processor.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(16000*n).fill(.1)}})}};
}
test('a natural end drains the last partial clip on a finite clock, but a manual stop cancels immediately',()=>{
  for(const manual of [true,false]){
    const f=fixture();f.press();f.receive('speechBegin',{config:{mode:'quality'}});
    f.chunk(2);f.video.ended=true;f.video.paused=true;f.video.dispatchEvent(new Event('ended'));
    assert.equal(f.sent.at(-1).kind,'speechClip');
    if(manual)f.press();
    f.wait(7000);
    assert.equal(f.scope.TLSpeech.active(),!manual);
    f.receive('speechResult',{seq:1,rows:[{text:'last',start:0,end:2}]});
    if(!manual)assert.equal(f.layer.children[0].children[0],'last');
    f.wait(2100);assert.equal(f.context.state,'closed');
    assert.equal(f.sent.at(-1).kind,'speechStop');
  }
});
test('short seek after ahead capture reconnects and keeps already submitted speech on media time',()=>{
  const f=fixture();
  let active=true;
  const decoder={currentTime:3981,readyState:4};
  f.scope.TLMobileDelay={ahead:({video})=>{
    video.addEventListener('seeking',()=>{active=false;decoder.paused=true});
    return {input:{connect(){},disconnect(){}},decoder,get active(){return active},time:()=>video.currentTime};
  }};
  f.press();f.receive('speechBegin',{config:{mode:'quality',delayVideo:true}});
  f.chunk(6);f.video.currentTime=3975.3;f.video.dispatchEvent(new Event('seeking'));
  assert.ok(f.events.includes('connected'));
  f.wait(3000);
  f.receive('speechResult',{seq:1,rows:[{text:'future',start:5,end:6}]});
  assert.ok(!f.layer?.isConnected);
  f.video.currentTime=3980.1;f.wait(4900);
  assert.equal(f.layer.children[0].children[0],'future');
  f.chunk(.5);f.chunk(.5);f.chunk(5.5);f.wait(100);
  assert.equal(f.sent.filter(m=>m.kind==='speechClip').length,2);
  f.video.currentTime+=10;f.video.dispatchEvent(new Event('seeking'));
  assert.equal(f.context.state,'closed');
});
test('one recoverable error unblocks the following result without retrying the failed clip',()=>{
  const f=fixture();f.press();f.receive('speechBegin',{config:{mode:'quality'}});
  f.chunk(6);f.chunk(6);
  f.receive('speechResult',{seq:2,rows:[{text:'next',start:0,end:2}]});
  assert.notEqual(f.layer.children[0].children[0],'next');
  f.receive('speechResult',{seq:1,code:'skipped',rows:[]});
  assert.equal(f.layer.children[0].children[0],'next');
  f.chunk(6);assert.deepEqual(f.sent.filter(m=>m.kind==='speechClip').map(m=>m.seq),[1,2,3]);
  f.receive('speechEnd',{code:'rate'});assert.equal(f.context.state,'closed');
});
test('only opting into delayed playback primes media and disabling it releases the buffer',()=>{
  const f=fixture(),types=[];
  f.scope.Event=Event;
  f.scope.document.dispatchEvent=e=>types.push(e.type);
  for(const enabled of [false,true,true,false,false])f.receive('speechDelay',{enabled});
  assert.deepEqual(types,['tl-delay-prime','tl-delay-release']);
  assert.equal(f.sent.length,0);
});
test('TL primes audio only on trusted tap and waits for native consent, even after ten seconds',()=>{
  const f=fixture();f.press(false);assert.equal(f.sent.length,0);
  f.press();assert.deepEqual(f.events,['resume']);f.wait(19000);
  assert.deepEqual(f.sent.map(x=>x.kind),['speechStart']);
  f.receive('speechEnd',{code:'cancel'});assert.equal(f.context.state,'closed');
  assert.ok(!f.events.includes('connected'));
});
for(const mode of ['realtime','balanced','quality']){
  test(mode+' captures the current position, suppresses stale results and releases capture on navigation',()=>{
    const f=fixture();f.press();f.wait(16000);f.receive('speechBegin',{config:{mode}});
    f.wait(50);const n=mode==='realtime'?4:6;
    f.chunk(n-1);assert.equal(f.sent.length,1);f.chunk(1);
    assert.equal(f.sent[1].kind,'speechClip');assert.equal(Buffer.from(f.sent[1].pcm,'base64').length,32000*n);
    const rows=['A','B'].map(speaker=>({speaker,text:'테스트',start:0,end:2}));
    f.receive('speechResult',{seq:1,rows,ticket:2});assert.equal(f.layer.children.length,1);
    f.receive('speechResult',{seq:1,rows});assert.equal(f.layer.children.length,2);
    f.scope.location.href='https://www.youtube.com/watch?v=lmnopqrstuv';f.wait(100);
    assert.equal(f.context.state,'closed');assert.equal(f.sent.at(-1).kind,'speechStop');
  });
}

test('only current authored captions trigger the choice; declining never connects audio',()=>{
  for(const [tracks,id,offer] of [[[{}],'abcdefghijk',true],[[{kind:'asr'}],'abcdefghijk',false],
      [[{}],'abcdefghij2',false],[[],'abcdefghijk',false]]){
    const f=fixture(tracks,id);
    f.press();
    assert.equal(f.sent[0].hasCreator,offer);
    f.receive('speechEnd',{code:'cancel'});
    assert.equal(f.context.state,'closed');
    assert.ok(!f.events.includes('connected'));
    assert.ok(!f.sent.some(x=>x.kind==='speechClip'));
  }
});

test('a confirmed TL session continues with authored captions at start or discovered later',()=>{
  for(const early of [true,false]){
    const tracks=early?[{}]:[];
    const f=fixture(tracks);
    f.press();
    assert.equal(f.sent[0].hasCreator,early);
    assert.ok(!f.events.includes('connected'));
    f.receive('speechBegin',{config:{mode:'balanced',preferCreator:true}});
    if(!early)tracks.push({});
    f.wait(100);f.chunk(7);f.wait(100);
    assert.equal(f.sent.filter(m=>m.kind==='speechClip').length,1);
    assert.equal(f.scope.TLSpeech.active(),true);
    f.press();
    assert.equal(f.scope.TLSpeech.active(),false);
  }
});

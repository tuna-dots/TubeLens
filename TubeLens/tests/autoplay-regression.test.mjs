import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../app/src/main/assets/mobile/watch.js',import.meta.url),'utf8');

function fixture({initialFull=false,ads=false}={}){
  let now=0,id=0,native=0,cancel,next=0,delay,nativeCancels=0;
  const timers=new Map(),events=new Map(),attributes=new Set(),seconds=[],full=[],messages=[];
  const setTimeout=(fn,after)=>{timers.set(++id,{fn,at:now+after});return id;};
  function advance(ms){
    const until=now+ms;
    while(timers.size){
      const [key,timer]=Array.from(timers.entries()).sort((a,b)=>a[1].at-b[1].at)[0];
      if(timer.at>until)break;
      now=timer.at;
      timers.delete(key);
      timer.fn();
    }
    now=until;
  }
  const location=new URL('https://www.youtube.com/watch?v=abcdefghij1');
  const element=()=>({
    style:{setProperty(){},removeProperty(){}},hasAttribute:key=>attributes.has(key),
    setAttribute:key=>attributes.add(key),removeAttribute:key=>attributes.delete(key),
    toggleAttribute(key,value){if(value)attributes.add(key);else attributes.delete(key);},
    matches:()=>false,querySelector:()=>element(),getBoundingClientRect:()=>({bottom:0,top:0})
  });
  const root=element(),video={...element(),closest:()=>null,currentSrc:'blob:test',paused:true,currentTime:60,duration:60,ended:false,tagName:'VIDEO',playbackRate:1};
  const nativeCancel={getClientRects:()=>[{}],matches:()=>false,click(){nativeCancels++;native=0;}};
  const movie={...element(),isConnected:true,contains:node=>node===video,
    getAutonavState:()=>native,querySelector:selector=>selector.includes('autonav-endscreen')&&native===4?
      {querySelector:()=>nativeCancel}:null};
  const document={
    documentElement:root,body:{},hidden:false,
    getElementById:id=>id==='movie_player'?movie:element(),
    querySelector:selector=>selector==='#movie_player'?movie:null,querySelectorAll:()=>[],
    removeEventListener(type,fn){
      events.set(type,(events.get(type)||[]).filter(listener=>listener!==fn));
    },
    addEventListener(type,fn){
      if(!events.has(type))events.set(type,[]);
      events.get(type).push(fn);
    }
  };
  const adjacent={enabled:true,available:true,autoplayEnabled(){return this.enabled;},
    autoplayTarget(){return this.available?{id:'abcdefghij2',title:'Next',channel:'Channel',play(){next++;}}:null;}};
  const ui={show(){},layout(){},render(){},onFull:value=>full.push(value),
    setCountdown(value,fn){seconds.push(value);cancel=fn;}};
  const windowEvents=new Map();
  let on;
  runInNewContext(source,{
    TubeLens:{watch:true,video:()=>video,live:()=>false,options:{full:initialFull,ads,epoch:1},ready(){},send(kind,body){messages.push({kind,...body});},log(){},
      on(fn){on??=fn;},onScreenFrame(){}},
    Captions:{create:()=>({update(){}})},TubeLensTranslate:{bind(){}},TouchPlayer:{make:()=>ui},
    TLMobileDelay:{current:()=>delay},LensQuality:{apply(){}},location,document,URL,
    window:{addEventListener(name,fn,capture){if(capture===true)windowEvents.set(name,fn);},TubeLensAdjacent:adjacent},requestAnimationFrame(){},
    Date:{now:()=>now},setTimeout,clearTimeout:key=>timers.delete(key),
    MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},innerWidth:400,innerHeight:800,
    getComputedStyle:()=>({visibility:'visible'})
  });
  function fire(type,target=video,detail={}){for(const fn of events.get(type)||[])fn({target,...detail});}
  return {document,movie,video,location,adjacent,seconds,full,attributes,advance,fire,messages,nativeCancels:()=>nativeCancels,
    windowEvent(name,event){windowEvents.get(name)?.({type:name,...event});},
    end(){video.ended=true;fire('ended');},replay(){video.ended=false;fire('playing');},
    next:()=>next,cancel:()=>cancel(),native(value){native=value;},
    tail(active){delay=active?{time:()=>60,paused:false}:null;},message:m=>on(m)};
}

test('the recommendation countdown advances once and repeats only after new playback',()=>{
  const f=fixture();
  f.end();
  f.end();
  f.advance(7999);
  assert.deepEqual(f.seconds,[8,7,6,5,4,3,2,1]);
  assert.equal(f.next(),0);
  f.advance(1);
  f.end();
  f.advance(10000);
  assert.deepEqual(f.seconds,[8,7,6,5,4,3,2,1,null]);
  assert.equal(f.next(),1);
  f.replay();
  f.end();
  f.advance(8000);
  assert.equal(f.next(),2);
});

test('the countdown starts after translated playback has finished and a target is available',()=>{
  const f=fixture();
  f.tail(true);
  f.adjacent.available=false;
  f.end();
  f.advance(15000);
  assert.deepEqual(f.seconds,[]);
  f.tail(false);
  f.advance(1000);
  f.adjacent.available=true;
  f.advance(250);
  assert.deepEqual(f.seconds,[8]);
  f.advance(8000);
  assert.equal(f.next(),1);
});

for(const [reason,stop] of [
  ['the viewer cancels',f=>f.cancel()],
  ['the setting is turned off',f=>{f.adjacent.enabled=false;f.fire('tubelens-autoplay-change');}],
  ['YouTube begins its own countdown',f=>f.native(3)],
  ['the native countdown is cancelled',f=>f.fire('click',{closest:()=>true})],
  ['navigation changes',f=>{f.location.searchParams.set('v','abcdefghij2');}],
  ['manual navigation starts before the URL changes',f=>f.fire('tubelens-watch-leave')],
  ['media is reused',f=>{f.video.currentSrc='blob:different';}],
  ['a seek begins',f=>f.fire('seeking')],
  ['the native playback timer stops playback',f=>{f.video.pause=()=>{};f.message({op:'pause'});}]
]){
  test('no autoplay when '+reason,()=>{
    const f=fixture();
    f.end();
    stop(f);
    f.advance(10000);
    assert.equal(f.seconds.at(-1),null);
    assert.equal(f.next(),0);
  });
}

test('an off setting cancels the active native countdown, including one mounted after ended',()=>{
  const f=fixture();
  f.adjacent.enabled=false;
  f.end();
  f.advance(500);
  assert.equal(f.nativeCancels(),0);
  f.native(4);
  f.advance(250);
  assert.equal(f.nativeCancels(),1);
  f.advance(8000);
  assert.equal(f.next(),0);
  assert.deepEqual(f.seconds,[]);
});

test('turning autoplay off cancels a native countdown that already took precedence',()=>{
  const f=fixture();
  f.native(4);
  f.end();
  assert.deepEqual(f.seconds,[]);
  assert.equal(f.nativeCancels(),0);
  f.adjacent.enabled=false;
  f.fire('tubelens-autoplay-change');
  assert.equal(f.nativeCancels(),1);
  f.advance(8000);
  assert.equal(f.next(),0);
});

test('single video repeat takes precedence over autoplay',()=>{
  const f=fixture();
  f.video.loop=true;
  f.end();
  f.advance(10000);
  assert.deepEqual(f.seconds,[]);
  assert.equal(f.next(),0);
});

test('initial fullscreen applies ahead of UI mount and duplicate init preserves the current layout',()=>{
  const f=fixture();
  f.message({op:'init',full:1});
  assert.ok(f.attributes.has('data-tubelens-full'));
  assert.deepEqual(f.full,[]);
  f.replay();
  f.message({op:'init',full:1});
  f.message({op:'init'});
  assert.deepEqual(f.full,[true]);
  f.message({op:'full',value:0});
  assert.ok(!f.attributes.has('data-tubelens-full'));
  assert.deepEqual(f.full,[true,false]);
});

test('fullscreen already received by common is available when watch.js starts',()=>{
  const f=fixture({initialFull:true});
  assert.ok(f.attributes.has('data-tubelens-full'));
  f.replay();
  assert.deepEqual(f.full,[true]);
});

function backgroundPlaylist({hidden=false,ads=false}={}){
  const f=fixture({ads});
  f.location.searchParams.set('list','PL_test');
  f.document.hidden=hidden;
  let advances=0;
  f.adjacent.playlistHandoff=()=>({key:'fixture',id:'abcdefghij1',next:'abcdefghij2',index:2,
    play(){advances++;return true;}});
  f.video.paused=false;
  f.video.currentTime=59;
  f.message({op:'background',value:1});
  f.video.currentTime=60;
  return {f,advances:()=>advances};
}

test('native background hands a confirmed playlist off quickly regardless of visibility',()=>{
  for(const hidden of [false,true]){
    const {f,advances}=backgroundPlaylist({hidden});
    const transitions=()=>f.messages.filter(item=>item.kind==='playlistTransition').map(item=>[item.id,item.next]);
    assert.deepEqual(transitions(),[['abcdefghij1','abcdefghij2']]);
    f.video.paused=true;
    f.video.ended=true;
    f.fire('timeupdate');
    assert.deepEqual(transitions(),[['abcdefghij1','abcdefghij2']]);
    f.end();f.end();
    f.advance(500);
    assert.equal(advances(),0);
    f.advance(100);
    assert.equal(advances(),1);
    assert.deepEqual(f.seconds,[]);
    assert.deepEqual(transitions(),[['abcdefghij1','abcdefghij2']]);
  }
});

test('background handoff defers to native progress and respects seek, repeat, and autoplay off',()=>{
  for(const stop of [
    f=>f.replay(),
    f=>f.fire('yt-navigate-start'),
    f=>{f.video.seeking=true;f.fire('seeking');},
    f=>{f.video.loop=true;},
    f=>{f.adjacent.enabled=false;f.fire('tubelens-autoplay-change');},
    f=>{f.video.pause=()=>{};f.message({op:'pause'});},
    f=>f.message({op:'timerDone'}),
    f=>f.native(3)
  ]){
    const {f,advances}=backgroundPlaylist();
    f.end();stop(f);f.advance(2000);
    assert.equal(advances(),0);
  }
});

test('a trusted natural end with filtering opens only the verified successor and suppresses the old player',()=>{
  for(const mode of ['ok','disabled','untrusted','stale','paused','failed']){
    const {f,advances}=backgroundPlaylist({ads:mode!=='disabled',hidden:true});
    let stopped=0,urls=[];
    f.location.replace=url=>{if(mode==='failed')throw Error('denied');urls.push(url);};
    if(mode==='stale')f.adjacent.playlistHandoff=()=>null;
    if(mode==='paused')f.message({op:'cancelHandoff'});
    f.video.ended=true;
    f.fire('ended',f.video,{isTrusted:mode!=='untrusted',stopImmediatePropagation(){stopped++;}});
    f.advance(1500);
    assert.equal(stopped,mode==='ok'?1:0,mode);
    assert.deepEqual(urls,mode==='ok'?['https://www.youtube.com/watch?v=abcdefghij2&list=PL_test&index=2#tl-shield']:[],mode);
    assert.equal(advances(),['disabled','failed','untrusted'].includes(mode)?1:0,mode);
  }
});

test('media progress identifies the actual matching clip and never counts ad playback',()=>{
  const {f}=backgroundPlaylist({ads:true,hidden:true});
  f.video.readyState=4;
  f.movie.getPlayerResponse=()=>({videoDetails:{videoId:'abcdefghij1',lengthSeconds:'60'}});
  for(const [id,isAd,expected] of [['abcdefghij1',true,''],['abcdefghij2',false,''],['abcdefghij1',false,'abcdefghij1']]){
    f.movie.getVideoData=()=>({video_id:id,isAd});
    f.fire('playing');
    assert.equal(f.messages.filter(x=>x.kind==='media').at(-1).contentId,expected);
  }
});

test('a staged track must be acknowledged and still be next on natural end',()=>{
  for(const mode of ['ack','stale','cancel','unready','off']){
    const {f}=backgroundPlaylist({ads:mode!=='off',hidden:true});
    f.fire('seeking');
    f.video.currentTime=50;
    f.fire('timeupdate');f.fire('timeupdate');
    const sent=name=>f.messages.filter(x=>x.kind===name);
    assert.equal(sent('prepareTrack').length,mode==='off'?0:1,mode);
    if(mode!=='unready')f.message({op:'trackReady',value:1});
    f.video.currentTime=59;
    f.fire('timeupdate');
    if(mode==='stale')f.adjacent.playlistHandoff=()=>null;
    if(mode==='cancel')f.message({op:'cancelHandoff'});
    let reloads=0;
    f.location.replace=()=>{reloads++;};
    f.video.ended=true;
    f.fire('ended',f.video,{isTrusted:true,stopImmediatePropagation(){}});
    assert.equal(sent('activateTrack').length,mode==='ack'?1:0,mode);
    assert.equal(reloads,mode==='unready'?1:0,mode);
    if(mode==='cancel')assert.ok(sent('discardTrack').length);
  }
});

test('retire a verified finished source once, keep the current source when cancelled',()=>{
  for(const mode of ['normal','renew','warm','stale','untrusted','cancel','failed']){
    const {f}=backgroundPlaylist({ads:true,hidden:true});
    const calls=[];
    f.video.removeAttribute=k=>calls.push('remove '+k);
    f.video.querySelectorAll=()=>[{removeAttribute:k=>calls.push('child '+k)}];
    f.video.load=()=>calls.push('load');
    f.video.srcObject={};
    f.location.replace=()=>{if(mode==='failed')throw Error('denied');};
    f.fire('seeking');
    f.video.currentTime=50;
    f.fire('timeupdate');
    if(mode==='warm')f.message({op:'trackReady',value:1});
    else if(!['normal','failed'].includes(mode))f.message({op:'renewTrack',value:1});
    f.video.currentTime=59;
    f.fire('timeupdate');
    if(mode==='stale')f.adjacent.playlistHandoff=()=>null;
    if(mode==='cancel')f.message({op:'cancelHandoff'});
    assert.deepEqual(calls,[]);
    f.video.ended=true;
    f.fire('ended',f.video,{isTrusted:mode!=='untrusted',stopImmediatePropagation(){}});
    const switched=['renew','warm','normal'].includes(mode);
    assert.equal(f.video.srcObject===null,switched,mode);
    assert.deepEqual(calls,switched?['remove src','child src','load']:[],mode);
    const promotions=f.messages.filter(m=>m.kind==='activateTrack');
    assert.equal(promotions.length,Number(['renew','warm'].includes(mode)),mode);
    if(promotions.length)assert.equal(promotions[0].renew,mode==='renew');
  }
});

test('use the final verified song only while the live row still agrees at a trusted end',()=>{
  for(const mode of ['confirmed','changed','untrusted','cancel','otherSource']){
    const {f}=backgroundPlaylist({ads:true,hidden:true});
    f.adjacent.playlistHandoff=()=>null;
    f.adjacent.stillNext=next=>mode!=='changed'&&next.next==='abcdefghij2';
    if(mode==='cancel')f.message({op:'cancelHandoff'});
    if(mode==='otherSource')f.video.currentSrc='blob:other';
    let loads=0;
    f.location.replace=()=>{loads++;};
    f.video.ended=true;
    f.fire('timeupdate');
    f.fire('ended',f.video,{isTrusted:mode!=='untrusted',stopImmediatePropagation(){}});
    assert.equal(loads,mode==='confirmed'?1:0,mode);
  }
});

test('a trusted natural end wins before page post-roll handlers without activating twice',()=>{
  for(const mode of ['ready','untrusted','another','loop','cancel','changed','off','late']){
    const {f}=backgroundPlaylist({ads:mode!=='off',hidden:true});
    f.fire('seeking');
    f.video.currentTime=39;
    f.fire('timeupdate');
    const sent=name=>f.messages.filter(x=>x.kind===name);
    assert.equal(sent('prepareTrack').length,mode==='off'?0:1,mode);
    f.message({op:'trackReady',value:1});
    f.video.currentTime=59;
    f.fire('timeupdate');
    if(mode==='loop')f.video.loop=true;
    if(mode==='changed')f.adjacent.playlistHandoff=()=>({id:'abcdefghij1',next:'abcdefghij5',index:2,key:'other'});
    if(mode==='cancel')f.message({op:'cancelHandoff'});
    if(mode==='late'){
      f.adjacent.playlistHandoff=()=>null;
      f.adjacent.stillNext=()=>true;
      f.advance(3000);
    }
    let stopped=0;
    f.video.ended=true;
    const event={target:mode==='another'?{}:f.video,isTrusted:mode!=='untrusted',stopImmediatePropagation(){stopped++;}};
    f.windowEvent('ended',event);
    f.windowEvent('ended',event);
    assert.equal(stopped,mode==='ready'?1:0,mode);
    assert.equal(sent('activateTrack').length,mode==='ready'?1:0,mode);
  }
});

test('early look-ahead follows a verified forward seek but never an old route, rewind or cancel',()=>{
  for(const mode of ['skip','rewind','route','source','stop','expired','disabled','wrong','sleep']){
    const {f}=backgroundPlaylist({ads:mode!=='disabled',hidden:true});
    f.fire('seeking');
    f.video.readyState=4;
    f.video.duration=184;
    f.video.currentTime=1;
    f.movie.getVideoData=()=>({video_id:mode==='wrong'?'abcdefghij5':'abcdefghij1'});
    f.movie.getPlayerResponse=()=>({videoDetails:{videoId:'abcdefghij1',lengthSeconds:'184'}});
    const sent=name=>f.messages.filter(x=>x.kind===name);
    if(mode==='sleep')f.message({op:'background',value:0});
    f.message({op:'prepareAhead',value:1});
    f.message({op:'prepareAhead',value:1});
    if(['disabled','wrong','sleep'].includes(mode)){
      assert.equal(sent('prepareTrack').length,0,mode);continue;
    }
    assert.equal(sent('prepareTrack').length,1,mode);
    assert.equal(sent('prepareTrack')[0].ahead,true,mode);
    f.message({op:'trackReady',value:1});
    if(mode==='expired'){f.advance(18500);f.fire('timeupdate');}
    if(mode==='source')f.video.currentSrc='blob:other';
    if(mode==='stop')f.message({op:'cancelHandoff'});
    if(mode==='route')f.location.searchParams.set('v','abcdefghij4');
    f.video.currentTime=mode==='rewind'?62:175;
    f.video.seeking=true;
    f.fire('seeking');f.fire('timeupdate');
    f.video.seeking=false;
    f.fire('seeked');f.fire('timeupdate');
    if(mode!=='skip'){
      assert.ok(sent('discardTrack').length>0,mode);continue;
    }
    assert.equal(sent('prepareTrack').length,1);
    assert.equal(sent('discardTrack').length,0);
    f.video.currentTime=183;
    f.fire('timeupdate');
    f.video.ended=true;
    f.video.currentTime=184;
    f.fire('ended',f.video,{isTrusted:true,stopImmediatePropagation(){}});
    assert.equal(sent('activateTrack').length,1);
  }
});

test('a terminal playing clock can claim the verified handoff before a post-roll switches the source',()=>{
  for(const mode of ['timeupdate','pause','playing','untrusted','changed','cancelled','mutating','timestamp','seek']){
    const {f}=backgroundPlaylist({ads:true,hidden:true});
    f.fire('seeking');
    f.video.currentTime=50;
    f.fire('timeupdate');
    f.message({op:'trackReady',value:1});
    f.video.currentTime=59;
    f.fire('timeupdate');
    if(mode==='timestamp')f.location.searchParams.set('t','42s');
    if(mode==='changed')f.location.searchParams.set('v','abcdefghij9');
    if(mode==='cancelled')f.message({op:'cancelHandoff'});
    if(mode==='mutating')f.video.currentSrc='blob:new';
    if(mode==='seek')f.video.seeking=true;
    f.video.ended=mode!=='playing';
    f.video.currentTime=f.video.ended?60:59.999;
    f.video.paused=f.video.ended;
    let stopped=0;
    const event={target:f.video,isTrusted:mode!=='untrusted',stopImmediatePropagation(){stopped++;}};
    f.windowEvent(mode==='pause'?'pause':'timeupdate',event);
    const shouldClaim=['timeupdate','pause','timestamp'].includes(mode);
    if(shouldClaim){f.video.currentSrc='blob:postroll';f.windowEvent('ended',event);f.fire('ended',f.video,event);}
    assert.equal(stopped,Number(shouldClaim),mode);
    assert.equal(f.messages.filter(x=>x.kind==='activateTrack').length,Number(shouldClaim),mode);
  }
});

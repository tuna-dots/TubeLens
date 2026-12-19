import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../app/src/main/assets/mobile/watch.js',import.meta.url),'utf8');

function fixture({initialFull=false}={}){
  let now=0,id=0,native=0,cancel,next=0,delay,nativeCancels=0;
  const timers=new Map(),events=new Map(),attributes=new Set(),seconds=[],full=[];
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
  const root=element(),video={...element(),closest:()=>null,currentSrc:'blob:test',paused:true,currentTime:60,duration:60,ended:false};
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
  let on;
  runInNewContext(source,{
    TubeLens:{watch:true,video:()=>video,live:()=>false,options:{full:initialFull},ready(){},send(){},log(){},
      on(fn){on??=fn;},onScreenFrame(){}},
    Captions:{create:()=>({update(){}})},TubeLensTranslate:{bind(){}},TouchPlayer:{make:()=>ui},
    TLMobileDelay:{current:()=>delay},LensQuality:{apply(){}},location,document,URL,
    window:{addEventListener(){},TubeLensAdjacent:adjacent},requestAnimationFrame(){},
    Date:{now:()=>now},setTimeout,clearTimeout:key=>timers.delete(key),
    MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},innerWidth:400,innerHeight:800,
    getComputedStyle:()=>({visibility:'visible'})
  });
  function fire(type,target=video){for(const fn of events.get(type)||[])fn({target});}
  return {video,location,adjacent,seconds,full,attributes,advance,fire,nativeCancels:()=>nativeCancels,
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

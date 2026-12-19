const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {runInNewContext}=require('node:vm');

const source=readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/watch.js'),'utf8');

function startWatch(){
  const events=new Map(),timers=new Map(),frames=[],messages=[],writes=[];
  const calls={layout:0,render:0,captions:0,quality:0,measure:0};
  const element=()=>({
    isConnected:true,
    style:{setProperty(...args){writes.push(args);}},
    clientWidth:400,clientHeight:800,
    attrs:new Set(),matches:()=>false,hasAttribute(name){return this.attrs.has(name);},toggleAttribute(){},
    setAttribute(name){this.attrs.add(name);},removeAttribute(name){this.attrs.delete(name);}
  });
  const root=element(),controls=element(),sheet={hidden:true},seek={hidden:false};
  controls.querySelector=()=>seek;
  controls.getBoundingClientRect=()=>({bottom:200});
  const video={...element(),paused:true,readyState:0,closest:()=>null};
  const player={...element(),contains:node=>node===video,querySelector:()=>null,
    getBoundingClientRect(){calls.measure++;return {height:200,top:0};}};
  const document={
    documentElement:root,body:{},readyState:'complete',
    addEventListener(name,handler){
      if(!events.has(name))events.set(name,[]);
      events.get(name).push(handler);
    },
    removeEventListener(name,handler){events.set(name,(events.get(name)||[]).filter(fn=>fn!==handler));},
    querySelector:selector=>selector==='#movie_player'?player:null,
    getElementById:id=>id==='tubelens-controls'?controls:sheet
  };
  const ui={
    show(){},layout(){calls.layout++;},
    render(){calls.render++;},
    onFull(value,renderNow=true){if(renderNow)this.render();}
  };
  let on;
  const viewport={width:400,height:800,scale:1,offsetLeft:0,offsetTop:0,addEventListener(){}};
  runInNewContext(source,{
    TubeLens:{watch:true,options:{},video:()=>video,live:()=>false,
      ready(fn){fn();},on(fn){on??=fn;},onScreenFrame(){},send(kind,data){messages.push({kind,...data});}},
    window:{visualViewport:viewport,
      addEventListener(){}},
    document,location:new URL('https://www.youtube.com/watch?v=abcdefghij1'),URL,
    innerWidth:400,innerHeight:800,
    MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},
    Captions:{create:()=>({update(){calls.captions++;}})},TubeLensTranslate:{bind(){}},
    TouchPlayer:{make:()=>ui},LensQuality:{apply(){calls.quality++;}},
    requestAnimationFrame:fn=>frames.push(fn),
    setTimeout(fn,delay){const handle={};timers.set(handle,{fn,delay});return handle;},
    clearTimeout:handle=>timers.delete(handle),setInterval(){}
  });
  function runTimers(delay){
    for(const [handle,timer] of [...timers]){
      if(timer.delay===delay){timers.delete(handle);timer.fn();}
    }
  }
  function paint(){while(frames.length)frames.shift()();}
  function fire(name){for(const handler of events.get(name)||[])handler({target:video});}
  return {calls,messages,writes,root,video,player,document,on,paint,runTimers,fire,viewport};
}

test('decoded video can be revealed before the rest of the document finishes loading',()=>{
  const {document,video,messages,paint,runTimers}=startWatch();
  document.readyState='loading';
  paint();
  assert.equal(messages.some(m=>m.kind==='watchReady'),false);
  video.readyState=2;
  runTimers(85);
  paint();
  assert.deepEqual(messages.filter(m=>m.kind==='watchReady'),[{kind:'watchReady',id:'abcdefghij1'}]);
});

test('phone rotation sizes video in the next frame before expensive page refresh',()=>{
  const {calls,writes,root,on,paint,runTimers,viewport}=startWatch();
  paint();writes.length=0;
  root.clientWidth=viewport.width=780;root.clientHeight=viewport.height=410;
  on({op:'resize'});on({op:'resize'});
  assert.equal(writes.length,0);
  paint();
  assert.deepEqual(writes.filter(([k])=>k==='--tubelens-vw'),[['--tubelens-vw','780px']]);
  assert.equal(calls.layout,1);
  runTimers(130);
  assert.equal(calls.layout,2);
  assert.equal(writes.filter(([k])=>k==='--tubelens-vw').length,1);
});

test('initial mount refreshes once and unchanged viewport measurements do not rewrite geometry',()=>{
  const watch=startWatch();
  const {calls,writes,root,on}=watch;
  assert.deepEqual(calls,{layout:1,render:1,captions:1,quality:1,measure:0});
  const initialWrites=writes.length;
  assert.ok(initialWrites>0);
  on({op:'init'});on({op:'init'});
  assert.equal(writes.length,initialWrites);
  root.clientWidth=399;
  on({op:'init'});
  assert.ok(writes.slice(initialWrites).some(([name,value])=>name==='--tubelens-vw'&&value==='399px'));
});

test('watch data events share a refresh and an empty skeleton does not trigger a player layout read',()=>{
  const {calls,video,messages,fire,paint,runTimers}=startWatch();
  for(const name of ['yt-page-data-updated','yt-navigate-finish','ytd-watch-player-data-changed'])fire(name);
  runTimers(120);
  assert.deepEqual(calls,{layout:2,render:2,captions:2,quality:2,measure:0});
  paint();
  assert.equal(calls.measure,0);
  assert.equal(messages.some(({kind})=>kind==='watchReady'),false);
  video.readyState=2;
  runTimers(85);
  paint();
  assert.equal(calls.measure,1);
  assert.deepEqual(messages.filter(({kind})=>kind==='watchReady'),[{kind:'watchReady',id:'abcdefghij1'}]);
});


test('the first presented frame bypasses pending geometry retries only for the intended video',()=>{
  for(const reason of ['ok','stale','ad','seeking','hidden','replaced']){
    const {video,player,document,messages,paint,fire,runTimers}=startWatch();
    paint();
    let present;
    Object.assign(video,{videoWidth:1280,videoHeight:720,readyState:2,
      getBoundingClientRect:()=>({width:400,height:225,top:0,bottom:225}),
      requestVideoFrameCallback(fn){present=fn;}});
    player.getVideoData=()=>({video_id:reason==='stale'?'abcdefghij2':'abcdefghij1'});
    player.matches=()=>reason==='ad';
    fire('loadeddata');
    video.seeking=reason==='seeking';
    video.isConnected=reason!=='replaced';
    document.hidden=reason==='hidden';
    present();
    const events=()=>messages.filter(m=>m.kind==='watchReady');
    if(reason!=='ok'){assert.equal(events().length,0,reason);continue;}
    assert.deepEqual(events(),[{kind:'watchReady',id:'abcdefghij1',frame:true}]);
    runTimers(85);paint();
    assert.equal(events().length,1);
  }
});

test('play intent, waiting and seeks do not publish a running media clock before playback',()=>{
  const {video,messages,fire}=startWatch();
  const last=()=>messages.filter(m=>m.kind==='media').at(-1);
  Object.assign(video,{paused:false,readyState:0,currentTime:0});
  fire('play');
  assert.equal(last().playing,true);
  assert.equal(last().buffering,true);
  Object.assign(video,{readyState:4,currentTime:3975,seeking:true});
  fire('seeking');
  assert.equal(last().buffering,true);
  video.seeking=false;
  fire('playing');
  assert.equal(last().buffering,false);
  video.readyState=2;
  fire('waiting');
  assert.equal(last().buffering,true);
});

test('startup probes skip mounted controls and recommendations resume after paint, interaction or timeout',()=>{
  for(const path of ['paint','pointerdown','keydown','timeout']){
    const {root,video,calls,runTimers,fire,paint}=startWatch();
    assert.equal(root.hasAttribute('data-tl-opening'),true);
    for(const delay of [350,1200,2600])runTimers(delay);
    assert.equal(calls.layout,1);
    if(path==='paint'){video.readyState=2;paint();}
    else if(path==='timeout')runTimers(5500);
    else fire(path);
    assert.equal(root.hasAttribute('data-tl-opening'),false,path);
  }
});

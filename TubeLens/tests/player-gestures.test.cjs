'use strict';

const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/player-gestures.js'),'utf8');
const bindings=source.includes('const InkPlayerGestures')?
  {moduleName:'InkPlayerGestures',appName:'Ink',prefix:'ink'}:
  {moduleName:'TubeLensPlayerGestures',appName:'TubeLens',prefix:'tubelens'};

class Target {
  listeners=new Map();
  addEventListener(type,fn){
    if(!this.listeners.has(type))this.listeners.set(type,new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  emit(type,fields={}){
    const e={type,isTrusted:true,cancelable:true,target:this,defaultPrevented:false,
      preventDefault(){this.defaultPrevented=true;},...fields};
    for(const fn of this.listeners.get(type)||[])fn(e);
    return e;
  }
}
class Element extends Target {
  attributes=new Set();
  children=[];
  properties=new Map();
  style={
    setProperty:(key,value)=>this.properties.set(key,String(value)),
    removeProperty:key=>this.properties.delete(key)
  };
  toggleAttribute(key,on){if(on)this.attributes.add(key);else this.attributes.delete(key);}
  setAttribute(key){this.attributes.add(key);}
  removeAttribute(key){this.attributes.delete(key);}
  hasAttribute(key){return this.attributes.has(key);}
  append(child){this.children.push(child);}
  contains(child){return this.children.includes(child);}
  getBoundingClientRect(){return {width:400,height:300,left:10,top:20};}
  remove(){}
}
function fixture({fullscreen=false,width=400,height=300}={}){
  const window=new Target(),document=new Target(),layer=new Element(),strike=new Element();
  document.hidden=false;
  document.createElement=()=>new Element();
  let full=fullscreen,now=1000,jobs=0,enabled=true;
  const timers=new Map(),frames=new Map(),lock=[],messages=[];
  const makeVideo=()=>Object.assign(new Element(),{paused:false,ended:false,playbackRate:1.25,videoWidth:width,videoHeight:height});
  let v=makeVideo();
  const api=vm.runInNewContext(source+'\n'+bindings.moduleName,{
    window,document,performance:{now:()=>now},
    setTimeout(fn,delay){const id=++jobs;timers.set(id,{fn,at:now+delay});return id;},
    clearTimeout:id=>timers.delete(id),
    requestAnimationFrame(fn){const id=++jobs;frames.set(id,fn);return id;},
    cancelAnimationFrame:id=>frames.delete(id),
    getComputedStyle:()=>({objectFit:'contain'}),
    [bindings.appName]:{send:(type,payload)=>messages.push([type,payload.on])}
  });
  const state=api.bind({layer,strike,video:()=>v,isFullscreen:()=>full,canGesture:()=>enabled,
    tr:key=>key,onLockChange:on=>lock.push(on)});
  const touch=(identifier,clientX,clientY,target=strike)=>({identifier,clientX,clientY,target});
  const start=(...touches)=>window.emit('touchstart',{touches});
  const move=(...touches)=>window.emit('touchmove',{touches});
  const end=(...touches)=>window.emit('touchend',{touches});
  const wait=ms=>{
    now+=ms;
    for(const [id,timer] of timers)if(timer.at<=now){timers.delete(id);timer.fn();}
  };
  const draw=()=>{for(const [id,fn] of frames){frames.delete(id);fn();}};
  return {window,document,layer,strike,state,touch,start,move,end,wait,draw,lock,messages,
    video:()=>v,replaceVideo:()=>{v=makeVideo();},leaveFull:()=>{full=false;state.sync();},
    disable:()=>{enabled=false;state.sync();}};
}

test('hold stays at 2× until release and restores the selected rate',()=>{
  const f=fixture(),down=f.touch(1,200,160);
  f.start(down);
  f.wait(419);
  assert.equal(f.video().playbackRate,1.25);
  f.wait(1);
  assert.equal(f.video().playbackRate,2);
  assert.equal(f.layer.children[0].hidden,false);
  assert.equal(f.state.ownsGesture(),true);
  assert.equal(f.move(f.touch(1,210,166)).defaultPrevented,true);
  assert.equal(f.end().defaultPrevented,true);
  assert.equal(f.video().playbackRate,1.25);
  assert.equal(f.layer.children[0].hidden,true);
  assert.equal(f.state.consumeClick(),true);
  assert.deepEqual(f.messages,[['touchZoom',true],['touchZoom',false]]);
  f.start(down);
  f.end();
  assert.equal(f.state.consumeClick(),false);
});

test('fast taps, swipes, non-video touches, and paused content never enable 2×',()=>{
  const f=fixture();
  const down=f.touch(1,200,150);
  f.start(down);
  f.end();
  f.wait(450);
  assert.equal(f.video().playbackRate,1.25);
  f.start(down);
  assert.equal(f.move(f.touch(1,200,156)).defaultPrevented,false);
  f.wait(450);
  assert.equal(f.video().playbackRate,1.25);
  assert.equal(f.end().defaultPrevented,false);
  f.start(f.touch(1,200,160,new Element()));
  f.wait(450);
  assert.equal(f.video().playbackRate,1.25);
  f.video().paused=true;
  f.start(down);
  f.wait(450);
  assert.equal(f.video().playbackRate,1.25);
  assert.deepEqual(f.messages,[]);
});

test('cancellation, navigation, and player replacement remove temporary state',()=>{
  const f=fixture();
  const down=f.touch(1,200,150);
  f.start(down);
  f.wait(450);
  f.window.emit('touchcancel');
  assert.equal(f.video().playbackRate,1.25);
  f.start(down);
  f.wait(450);
  const original=f.video();
  f.replaceVideo();
  f.state.sync();
  assert.equal(original.playbackRate,1.25);
  assert.equal(f.video().playbackRate,1.25);
  f.start(down);
  f.wait(450);
  f.document.emit('yt-navigate-start');
  assert.equal(f.video().playbackRate,1.25);
  f.start(down);
  f.wait(450);
  f.disable();
  assert.equal(f.video().playbackRate,1.25);
});

test('lock consumes video taps until unlocked and resets on route changes',()=>{
  const f=fixture();
  assert.equal(f.state.toggleLock(),true);
  assert.equal(f.state.ownsGesture(),true);
  assert.equal(f.layer.hasAttribute('data-touch-locked'),true);
  f.start(f.touch(1,200,150));
  f.wait(450);
  assert.equal(f.state.consumeClick(),true);
  assert.equal(f.video().playbackRate,1.25);
  f.document.emit('yt-navigate-start');
  assert.equal(f.layer.hasAttribute('data-touch-locked'),false);
  assert.equal(f.state.locked(),false);
  assert.deepEqual(f.lock,[true,false]);
});

test('fullscreen pinch keeps the midpoint in place and pans within the image',()=>{
  const f=fixture({fullscreen:true,width:400,height:200});
  const a=f.touch(1,100,160),b=f.touch(2,200,160);
  f.start(a);
  f.wait(450);
  f.start(a,b);
  assert.equal(f.video().playbackRate,1.25);
  assert.equal(f.move(f.touch(1,50,160),f.touch(2,250,160)).defaultPrevented,true);
  f.draw();
  const props=f.video().properties;
  assert.equal(props.get('--tl-video-scale'),'2');
  assert.equal(props.get('--tl-video-x'),'60px');
  assert.equal(props.get('--tl-video-y'),'10px');
  f.end(f.touch(2,250,160));
  f.move(f.touch(2,990,990));
  f.draw();
  assert.equal(props.get('--tl-video-x'),'200px');
  assert.equal(props.get('--tl-video-y'),'50px');
  f.end();
  assert.equal(f.state.consumeClick(),true);
  assert.equal(f.state.ownsGesture(),true);
  f.leaveFull();
  assert.equal(f.layer.hasAttribute('data-player-zoom'),false);
  assert.equal(f.video().hasAttribute('data-'+bindings.prefix+'-video-zoom'),false);
  assert.equal(props.has('--tl-video-scale'),false);
  assert.deepEqual(f.messages,[['touchZoom',true],['touchZoom',false]]);
});

test('pinching down to 1× and lifting restores regular fullscreen video taps',()=>{
  const f=fixture({fullscreen:true});
  const a=f.touch(1,150,150),b=f.touch(2,250,150);
  f.start(a,b);
  assert.equal(f.state.ownsGesture(),true);
  f.move(f.touch(1,185,150),f.touch(2,215,150));
  f.end();
  f.draw();
  assert.equal(f.state.ownsGesture(),false);
  assert.equal(f.video().properties.has('--tl-video-scale'),false);
  f.start(a);
  f.end();
  assert.equal(f.state.consumeClick(),false);
});

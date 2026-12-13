// A local, offline browser delivers trusted touch events to the actual player layer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const file=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,args:['--no-first-run','--disable-background-networking']})});
test.after(async()=>{await browser?.close()});
async function setup(t,watch=true){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:840},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko" data-tubelens-mode="'+(watch?'watch':'feed')+'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><div style="height:410px"></div>'+
    '<div id="scroll" style="height:115px;overflow:auto"><div style="height:500px">Inner</div></div>'+
    '<button id="ordinary" style="width:100%;height:60px">button</button>'+
    '<div style="height:1400px"></div></body></html>'}));
  await page.goto('https://example.invalid/'+(watch?'watch?v=abcdefghij1':''));
  await page.addStyleTag({path:file('mobile.css')});
  await page.evaluate(watch=>{
    window.actions=[];window.listeners=[];
    window.TubeLens={watch,initialized:true,options:{},live:()=>false,log(){},on:fn=>listeners.push(fn),ready:fn=>fn(),
      send:(kind,body)=>actions.push({kind,...body}),video:()=>window.vid};
    window.vid={paused:true,ended:false,muted:true,duration:170,currentTime:37.25,playbackRate:1};
  },watch);
  await page.addScriptTag({path:file('gestures.js')});
  if(watch){
    await page.addScriptTag({path:file('player-labels.js')});
    await page.addScriptTag({path:file('quality.js')});
    await page.addScriptTag({path:file('controls.js')});
    await page.evaluate(()=>{
      const state=()=>({tracks:[],enabled:false});
      window.ui=TouchPlayer.make({state,update:state});ui.render();
    });
  }
  const cdp=await page.context().newCDPSession(page);
  const emit=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  async function drag(...points){
    await emit('touchStart',points[0]);
    for(const p of points.slice(1))await emit('touchMove',p);
    await emit('touchEnd');
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
  }
  const actions=()=>page.evaluate(()=>actions.splice(0));
  return {page,drag,emit,actions};
}
test('player up, fullscreen down and normal down, including a swipe on the play button',async t=>{
  const {page,drag,actions}=await setup(t);
  await drag([195,110],[198,88],[200,26]);
  assert.deepEqual(await actions(),[{kind:'full',on:true}]);
  await page.evaluate(()=>ui.onFull(true));
  await drag([84,245],[83,295],[88,455]);
  assert.deepEqual(await actions(),[{kind:'full',on:false}]);
  await page.evaluate(()=>ui.onFull(false));
  await drag([110,63],[113,131],[114,327]);
  assert.deepEqual(await actions(),[{kind:'minimize'}]);
  assert.equal(await page.evaluate(()=>scrollY),0);
});
test('seeking, horizontal movement, short drag, two fingers, cancellation and reversing do not switch modes',async t=>{
  const {page,drag,actions,emit}=await setup(t);
  await drag([60,212],[140,209],[261,206]);
  await drag([55,86],[68,88],[240,190]);
  await drag([85,65],[85,88]);
  await drag([85,65],[85,170],[85,75]);
  await emit('touchStart',[75,66]);await emit('touchStart',[75,66],[140,90]);
  await emit('touchMove',[75,167],[140,120]);await emit('touchEnd');
  await emit('touchStart',[72,70]);await emit('touchMove',[73,180]);await emit('touchCancel');
  assert.deepEqual(await actions(),[]);
  assert.ok(await page.locator('#tl-gesture').isHidden());
});
test('pulling a watch page saves the current position without changing playback',async t=>{
  const {page,drag,actions,emit}=await setup(t);
  await drag([182,301],[183,357],[184,375]);
  assert.deepEqual(await actions(),[]);
  await emit('touchStart',[150,325]);await emit('touchMove',[151,352]);await emit('touchMove',[150,507]);
  assert.equal(await page.locator('#tl-gesture').textContent(),'놓으면 새로고침');
  assert.deepEqual(await actions(),[]);
  await emit('touchEnd');
  assert.deepEqual(await actions(),[{kind:'refresh',id:'abcdefghij1',time:37250,paused:true,muted:true,rate:1,repeat:false}]);
  await drag([150,325],[151,503]);
  assert.deepEqual(await actions(),[]);
});
test('scroll to top, inner scrolling, a reader, a sheet, and a button cannot reload',async t=>{
  const {page,drag,actions}=await setup(t);
  await drag([172,433],[174,568],[177,678]);
  await drag([153,541],[152,636],[150,720]);
  await page.evaluate(()=>document.documentElement.dataset.tubelensReader='comments');
  await drag([152,285],[151,388],[150,515]);
  await page.evaluate(()=>{delete document.documentElement.dataset.tubelensReader;ui.settings()});
  await drag([154,290],[155,430],[155,620]);
  assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
  await page.evaluate(()=>{ui.dismiss();scrollTo(0,80)});
  assert.deepEqual(await actions(),[{kind:'panel',open:false}]);
  await drag([225,606],[222,696],[222,803]);
  assert.deepEqual(await actions(),[]);
});
test('the home feed refreshes at the top while Shorts retains its own gestures',async t=>{
  const {page,drag,actions}=await setup(t,false);
  await page.evaluate(()=>history.replaceState({},'','/shorts/abcdefghij1'));
  await drag([190,175],[190,225],[190,330]);
  assert.deepEqual(await actions(),[]);
  await page.evaluate(()=>history.replaceState({},'','/'));
  await drag([190,175],[190,226],[190,333]);
  assert.deepEqual(await actions(),[{kind:'refresh'}]);
});

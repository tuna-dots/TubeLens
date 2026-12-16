// A local, offline browser delivers trusted touch events to the actual player layer.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const file=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,args:['--no-first-run','--disable-background-networking']})});
test.after(async()=>{await browser?.close()});
async function setup(t,watch=true,{viewport={width:390,height:840},tablet=false}={}){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport,offline:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko" data-tubelens-mode="'+(watch?'watch':'feed')+'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><div style="height:410px"></div>'+
    '<div id="scroll" style="height:115px;overflow:auto"><div style="height:500px">Inner</div></div>'+
    '<button id="ordinary" style="width:100%;height:60px">button</button>'+
    '<div style="height:1400px"></div></body></html>'}));
  await page.goto(watch?'https://www.youtube.com/watch?v=abcdefghij1':'https://example.invalid/');
  await page.addStyleTag({path:file('mobile.css')});
  if(tablet)await page.addStyleTag({path:file('tablet.css')});
  await page.evaluate(({watch,tablet})=>{
    document.documentElement.toggleAttribute('data-tubelens-tablet',tablet);
    window.actions=[];window.listeners=[];
    window.TubeLens={watch,initialized:true,options:{tablet},live:()=>false,log(){},on:fn=>listeners.push(fn),ready:fn=>fn(),
      destination(a){
        try{
          const url=new URL(a.getAttribute('href'),location.href);
          if(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
            ['www.youtube.com','m.youtube.com','youtube.com','youtu.be'].includes(url.hostname))return url;
        }catch{}
      },
      send:(kind,body)=>actions.push({kind,...body}),video:()=>window.vid};
    window.vid={paused:true,ended:false,muted:true,duration:170,currentTime:37.25,playbackRate:1};
  },{watch,tablet});
  await page.addScriptTag({path:file('gestures.js')});
  if(watch){
    await page.addScriptTag({path:file('player-labels.js')});
    await page.addScriptTag({path:file('quality.js')});
    await page.addStyleTag({path:file('player-gestures.css')});
    await page.addScriptTag({path:file('player-gestures.js')});
    await page.addScriptTag({path:file('controls.js')});
    await page.evaluate(()=>{
      window.captionTracks=[];
      let selected='off';
      const key=track=>track.languageCode;
      const state=()=>({tracks:captionTracks,selected,enabled:selected!=='off',label:track=>track.label});
      window.ui=TouchPlayer.make({state,update:state,key,select:track=>{selected=track==='off'?'off':key(track);}});
      ui.render();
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
test('side taps show controls synchronously and a repeated tap over a new button seeks',async t=>{
  const {page,actions}=await setup(t);
  const full=page.locator('.tubelens-foot button').last();
  const b=await full.boundingBox();
  const x=b.x+b.width/2,y=b.y+b.height/2;
  await page.evaluate(()=>{
    ui.show(false);
    document.addEventListener('click',()=>{
      window.openOnTap=document.querySelector('#tubelens-controls').hasAttribute('data-open');
    },{once:true});
  });
  await page.touchscreen.tap(x,y);
  assert.equal(await page.evaluate(()=>window.openOnTap),true);
  await page.touchscreen.tap(x,y);
  assert.equal(await page.evaluate(()=>vid.currentTime),47.25);
  assert.equal((await actions()).some(m=>m.kind==='full'),false);
  await page.touchscreen.tap(55,75);
  await full.tap();
  assert.equal((await actions()).some(m=>m.kind==='full'),true);
});
test('the seek tap area expires and clock ticks skip recommendations and active drag work',async t=>{
  const {page,actions}=await setup(t);
  const full=page.locator('.tubelens-foot button').last();
  const b=await full.boundingBox();
  await page.evaluate(()=>ui.show(false));
  await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
  await page.waitForFunction(()=>!document.querySelector('[data-tl-repeat]'));
  await full.tap();
  assert.equal((await actions()).some(m=>m.kind==='full'),true);
  const readings=await page.evaluate(()=>{
    let checks=0;
    window.TubeLensAdjacent={available(){checks++;return true;}};
    const range=document.querySelector('#tubelens-controls input[type=range]');
    vid.currentTime=17;ui.render(true);
    const first=[checks,range.value];
    document.documentElement.setAttribute('data-tubelens-dragging','');
    vid.currentTime=34;ui.render(true);
    const middle=[checks,range.value];
    document.documentElement.removeAttribute('data-tubelens-dragging');
    ui.render();
    return [first,middle,[checks,range.value]];
  });
  assert.deepEqual(readings,[[0,'1000'],[0,'1000'],[2,'2000']]);
});
test('visible clock ticks update time without rebuilding captions or ignoring a media change',async t=>{
  const {page}=await setup(t);
  const state=await page.evaluate(()=>{
    let reads=0;
    Object.defineProperty(window,'captionTracks',{get(){reads++;return [];}});
    vid.currentTime=85;ui.render(true);
    const first=[reads,document.querySelector('#tubelens-controls input[type=range]').value];
    window.vid={...vid,currentTime:34};ui.render(true);
    return [first,reads,document.querySelector('#tubelens-controls input[type=range]').value];
  });
  assert.deepEqual(state,[[0,'5000'],1,'2000']);
});
test('a tap opens controls without synchronous gesture sizing or playlist scans',async t=>{
  const {page}=await setup(t);
  await page.evaluate(()=>{
    const layer=document.getElementById('tubelens-controls');
    let scans=0,heights=0;
    Object.defineProperty(layer,'clientHeight',{get(){heights++;return 220;}});
    window.TubeLensAdjacent={available(){scans++;return true;}};
    ui.show(false);
    document.addEventListener('click',()=>{
      window.tapped=[layer.hasAttribute('data-open'),heights,scans];
    },{once:true});
  });
  await page.touchscreen.tap(68,74);
  assert.deepEqual(await page.evaluate(()=>window.tapped),[true,0,0]);
  await page.waitForFunction(()=>!document.querySelector('.tubelens-mid button').disabled);
});
async function localButton(page,root,key,value){
  const name=await page.evaluate(([k,v])=>TubeLensPlayerText.get(k,v??undefined),[key,value]);
  return page.locator(root).getByRole('button',{name,exact:true});
}
for(const panel of ['comments','chat'])test('watch playback controls stay usable with the '+panel+' panel open',async t=>{
  const {page,actions,emit}=await setup(t);
  await page.evaluate(panel=>{
    document.body.firstElementChild.id='above-the-fold';
    const readerContent=document.createElement(panel==='comments'?'ytd-comments':'ytd-live-chat-frame');
    readerContent.id=panel;
    document.body.append(readerContent);
    ui.layout();
    vid.play=async()=>{vid.paused=false;ui.render();};
    vid.pause=()=>{vid.paused=true;ui.render();};
  },panel);
  const controls=page.locator('#tubelens-controls');
  const reader=page.locator('#tubelens-reader');
  await (await localButton(page,'#tubelens-row',panel==='comments'?'openComments':'openChat')).tap();
  await reader.waitFor();
  assert.deepEqual(await actions(),[{kind:'panel',open:true}]);

  await page.evaluate(()=>ui.show(false));
  assert.equal(await controls.getAttribute('data-open'),null);
  const strike=await controls.locator('.tubelens-strike').boundingBox();
  const x=strike.x+strike.width/2,y=strike.y+strike.height/2;
  await page.touchscreen.tap(x,y);
  const play=await localButton(page,'#tubelens-controls','play');
  await play.tap();
  assert.equal(await page.evaluate(()=>vid.paused),false);

  await emit('touchStart',[x,y*.6]);
  await page.waitForFunction(()=>vid.playbackRate===2);
  await emit('touchEnd');
  assert.equal(await page.evaluate(()=>vid.playbackRate),1);

  const pause=await localButton(page,'#tubelens-controls','pause');
  await pause.tap();
  assert.equal(await page.evaluate(()=>vid.paused),true);
  const range=await controls.locator('input[type=range]').boundingBox();
  await page.touchscreen.tap(range.x+range.width*.75,range.y+range.height/2);
  assert.ok(await page.evaluate(()=>Math.abs(vid.currentTime/vid.duration-.75)<.03));
  assert.equal(await reader.isVisible(),true);
  assert.equal(await page.evaluate(()=>ui.panel),panel);
  assert.deepEqual((await actions()).filter(m=>m.kind==='panel'),[]);
});
test('player tools preserve taps and sliders, expose unlock, and dispatch sleep and PiP actions',async t=>{
  const {page,drag,actions}=await setup(t);
  const sheet=page.locator('#tubelens-sheet');
  const item=(key,value)=>localButton(page,'#tubelens-sheet',key,value);
  const lock=await localButton(page,'#tubelens-controls .tubelens-head','touchLock');
  const cc=await localButton(page,'#tubelens-controls .tubelens-head','captions');
  assert.equal(await lock.evaluate((node,id)=>node.previousElementSibling?.getAttribute('aria-label')===id,await cc.getAttribute('aria-label')),true);
  await lock.tap();
  const unlock=page.locator('.tubelens-unlock');
  assert.equal(await unlock.isVisible(),true);
  assert.equal(await lock.isVisible(),false);
  assert.equal(await sheet.isHidden(),true);
  await drag([150,120],[150,90],[150,22]);
  assert.deepEqual((await actions()).filter(m=>m.kind!=='panel'),[{kind:'touchLock',on:true}]);
  await unlock.tap();
  await unlock.waitFor({state:'hidden',timeout:1200});
  assert.equal(await lock.isVisible(),true);
  await page.evaluate(()=>{TubeLens.options.pipSupported=true;ui.settings();});
  assert.equal(await (await item('touchLock')).count(),0);
  await (await item('sleepTimer')).tap();
  const thirty=await item('timerMinutes',30),ten=await item('timerMinutes',10);
  await thirty.tap();
  assert.equal(await thirty.getAttribute('aria-pressed'),'true');
  await ten.tap();
  assert.equal(await ten.getAttribute('aria-pressed'),'true');
  assert.equal(await thirty.getAttribute('aria-pressed'),'false');
  assert.equal(await sheet.isVisible(),true);
  const tenLabel=await ten.getAttribute('aria-label');
  await (await item('back')).tap();
  assert.ok((await (await item('sleepTimer')).textContent()).includes(tenLabel));
  const home=await item('pipHome');
  await home.tap();
  assert.equal(await home.getAttribute('aria-pressed'),'true');
  await page.evaluate(()=>{TubeLens.options.pipHome=true;listeners.forEach(fn=>fn({op:'playerTools'}));});
  await home.tap();
  assert.equal(await home.getAttribute('aria-pressed'),'false');
  assert.equal(await sheet.isVisible(),true);
  await (await item('pip')).tap();
  assert.equal(await sheet.isHidden(),true);
  assert.deepEqual((await actions()).filter(m=>m.kind!=='panel'),[
    {kind:'touchLock',on:false},{kind:'sleepTimer',minutes:30},{kind:'sleepTimer',minutes:10},
    {kind:'pipHome',on:true},{kind:'pipHome',on:false},{kind:'pipNow'}
  ]);
});
test('playback settings update quality, speed, captions, seek interval, repeat and fill in place',async t=>{
  const {page,actions}=await setup(t);
  await page.evaluate(()=>{
    captionTracks.push({languageCode:'en',label:'English'},{languageCode:'ja',label:'Japanese'});
    const player=document.createElement('div');player.id='movie_player';document.body.append(player);
    let quality='hd1080';
    player.getAvailableQualityLevels=()=>['hd1080','hd720'];
    player.getPlaybackQuality=()=>quality;
    player.setPlaybackQualityRange=code=>{quality=code;};
    ui.onFull(true);
    ui.settings();
  });
  const sheet=page.locator('#tubelens-sheet');
  const item=(key,value)=>localButton(page,'#tubelens-sheet',key,value);
  const back=await item('back');
  const loop=await item('loop'),fill=await item('fill');
  await loop.tap();
  await fill.tap();
  assert.equal(await sheet.isVisible(),true);
  assert.equal(await loop.getAttribute('aria-pressed'),'true');
  assert.equal(await fill.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await page.evaluate(()=>[vid.loop,document.documentElement.hasAttribute('data-tubelens-crop')]),[true,true]);
  await loop.tap();
  assert.equal(await loop.getAttribute('aria-pressed'),'false');

  await (await item('speed')).tap();
  const faster=await item('speedValue',1.5),normal=await item('speedValue',1);
  await faster.tap();
  assert.equal(await faster.getAttribute('aria-pressed'),'true');
  assert.equal(await normal.getAttribute('aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>vid.playbackRate),1.5);
  await back.tap();
  assert.ok((await (await item('speed')).textContent()).includes(await page.evaluate(()=>TubeLensPlayerText.get('speedValue',1.5))));

  await (await item('quality')).tap();
  const hd=sheet.getByRole('button',{name:'720p',exact:true}),fhd=sheet.getByRole('button',{name:'1080p',exact:true});
  await hd.evaluate(node=>{window.qualityRow=node;});
  await hd.tap();
  assert.equal(await hd.getAttribute('aria-pressed'),'true');
  await fhd.tap();
  assert.equal(await hd.getAttribute('aria-pressed'),'false');
  assert.equal(await fhd.getAttribute('aria-pressed'),'true');
  assert.equal(await hd.evaluate(node=>node===window.qualityRow),true);
  await back.tap();

  await (await item('captions')).tap();
  const english=sheet.getByRole('button',{name:'English',exact:true}),japanese=sheet.getByRole('button',{name:'Japanese',exact:true});
  await japanese.tap();
  await english.tap();
  assert.equal(await english.getAttribute('aria-pressed'),'true');
  assert.equal(await japanese.getAttribute('aria-pressed'),'false');
  await back.tap();
  assert.match(await (await item('captions')).textContent(),/English/);

  await (await item('seekInterval')).tap();
  const seek=await item('seconds',20);
  await seek.tap();
  assert.equal(await seek.getAttribute('aria-pressed'),'true');
  assert.equal(await sheet.isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await sheet.isHidden(),true);
  assert.deepEqual((await actions()).filter(m=>m.kind!=='panel'),[{kind:'seekInterval',seconds:20}]);
  await page.evaluate(()=>ui.settings());
  await sheet.tap({position:{x:5,y:5}});
  assert.equal(await sheet.isHidden(),true);
});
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
const relatedMarkup=`
  <yt-lockup-view-model><a href="/watch?v=recommended"><h3>Recommended lockup</h3></a></yt-lockup-view-model>
  <ytd-compact-video-renderer><a href="/watch?v=nextvideo01"><span id="video-title">Compact recommendation</span></a></ytd-compact-video-renderer>
  <yt-lockup-view-model><a href="/watch?v=abcdefghij1"><h3>Current title</h3></a></yt-lockup-view-model>
  <yt-lockup-view-model><a href="/watch?v=short"><h3>Invalid ID</h3></a></yt-lockup-view-model>
  <yt-lockup-view-model><a href="https://example.invalid/watch?v=abcdefghij2"><h3>External URL</h3></a></yt-lockup-view-model>`;

for(const [device,options] of [
  ['phone',{viewport:{width:840,height:390}}],
  ['tablet',{viewport:{width:1280,height:800},tablet:true}]
]){
  test(device+' fullscreen shows recommendations, dismisses the sheet, and keeps fullscreen when routing',async t=>{
    const {page,drag,actions}=await setup(t,true,options);
    await page.evaluate(markup=>{
      const related=document.createElement('div');
      related.id='related';
      related.innerHTML=markup;
      document.body.append(related);
      ui.onFull(true);
    },relatedMarkup);
    const x=page.viewportSize().width/2;
    const open=()=>drag([x,205],[x,158],[x,93]);
    const sheet=page.locator('#tubelens-sheet');
    const recommendations=sheet.locator('.tl-related-row button');

    await open();
    assert.equal(await sheet.isVisible(),true);
    assert.notEqual(await sheet.getAttribute('data-related'),null);
    assert.equal(await recommendations.count(),2);
    assert.equal(await recommendations.filter({hasText:'Recommended lockup'}).count(),1);
    assert.equal(await recommendations.filter({hasText:'Compact recommendation'}).count(),1);
    assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
    const header=sheet.locator('.tubelens-heading');
    const handle=header.getByRole('button');
    assert.equal(await header.locator('svg').count(),0);
    assert.equal((await handle.textContent()).trim(),'');
    assert.ok((await handle.getAttribute('aria-label'))?.trim());
    const handleBox=await handle.boundingBox();
    assert.ok(Math.abs(handleBox.x+handleBox.width/2-x)<=2);
    await handle.tap();
    assert.equal(await sheet.isHidden(),true);
    assert.deepEqual(await actions(),[{kind:'panel',open:false}]);

    await open();
    assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
    const heading=await header.boundingBox();
    const headerY=Math.round(heading.y+heading.height/2);
    await drag([x,headerY],[x,headerY+38],[x,headerY+96]);
    assert.equal(await sheet.isHidden(),true);
    assert.deepEqual(await actions(),[{kind:'panel',open:false}]);

    await open();
    assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
    await recommendations.filter({hasText:'Compact recommendation'}).tap();
    assert.equal(await sheet.isHidden(),true);
    assert.notEqual(await page.locator('html').getAttribute('data-tubelens-full'),null);
    const selection=await actions();
    assert.deepEqual(selection.filter(a=>a.kind==='route'),[{kind:'route',url:'https://www.youtube.com/watch?v=nextvideo01',keepFull:true}]);
    assert.deepEqual(selection.filter(a=>a.kind!=='route'),[{kind:'panel',open:false}]);
  });
}

test('the fullscreen recommendation sheet moves with the finger and restores its position after an incomplete drag',async t=>{
  const {page,drag,emit,actions}=await setup(t);
  await page.evaluate(()=>ui.onFull(true));
  const sheet=page.locator('#tubelens-sheet');
  const list=sheet.locator('.tubelens-list');
  const top=()=>list.evaluate(node=>node.getBoundingClientRect().top);
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const x=195,y=205;
  async function move(toY){
    await emit('touchMove',[x,toY]);
    await frame();
  }
  function closeTo(actual,expected){
    assert.ok(Math.abs(actual-expected)<=3,`expected ${actual}px to be within 3px of ${expected}px`);
  }

  await emit('touchStart',[x,y]);
  await move(y-6);
  assert.equal(await sheet.isHidden(),true);
  await move(y-26);
  assert.equal(await sheet.isVisible(),true);
  const partial=await top();
  assert.ok(partial<page.viewportSize().height);
  await move(y-82);
  closeTo(await top(),partial-56);
  await move(y-14);
  closeTo(await top(),partial+12);
  await emit('touchEnd');
  await frame();
  assert.equal(await sheet.isHidden(),true);
  assert.deepEqual(await actions(),[]);

  await drag([x,y],[x,y-48],[x,y-112]);
  assert.equal(await sheet.isVisible(),true);
  assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
  const openTop=await top();
  const heading=await sheet.locator('.tubelens-heading').boundingBox();
  const headerY=Math.round(heading.y+heading.height/2);
  await emit('touchStart',[x,headerY]);
  await move(headerY+26);
  const pulled=await top();
  assert.ok(pulled>openTop+8);
  await move(headerY+14);
  closeTo(await top(),pulled-12);
  await emit('touchEnd');
  await frame();
  closeTo(await top(),openTop);

  await emit('touchStart',[x,headerY]);
  await move(headerY+26);
  closeTo(await top(),pulled);
  await emit('touchCancel');
  await frame();
  closeTo(await top(),openTop);
  assert.equal(await sheet.isVisible(),true);
  assert.deepEqual(await actions(),[]);
});

test('fullscreen ignores edge-down, horizontal, reversed, short, and cancelled swipes',async t=>{
  const {page,drag,emit,actions}=await setup(t);
  await page.evaluate(()=>ui.onFull(true));
  await drag([195,24],[195,60],[195,155]);
  await page.evaluate(()=>listeners.forEach(fn=>fn({op:'resize',systemEdge:68})));
  await drag([195,59],[195,121],[195,220]);
  await drag([115,210],[167,180],[237,135]);
  await drag([195,210],[195,140],[195,230]);
  await drag([195,210],[195,189],[195,175]);
  await emit('touchStart',[195,210]);
  await emit('touchMove',[195,185]);
  await emit('touchMove',[195,115]);
  await emit('touchCancel');
  assert.deepEqual(await actions(),[]);
  assert.equal(await page.locator('#tubelens-sheet').isHidden(),true);
  assert.equal(await page.locator('#tl-gesture').isHidden(),true);
});
test('animated recommendations settle after a short pull and close on backdrop tap',async t=>{
  const {page,drag,actions}=await setup(t,true,{viewport:{width:840,height:390}});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>ui.onFull(true));
  const sheet=page.locator('#tubelens-sheet');
  await drag([305,245],[305,215]);
  await sheet.waitFor({state:'hidden'});
  assert.deepEqual(await actions(),[]);
  await drag([305,245],[305,145]);
  await sheet.locator('.tubelens-list').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  await page.touchscreen.tap(300,90);
  await sheet.waitFor({state:'hidden'});
  assert.deepEqual(await actions(),[{kind:'panel',open:true},{kind:'panel',open:false}]);
});
test('an open fullscreen sheet picks up recommendations loaded by YouTube after the swipe',async t=>{
  const {page,drag,actions}=await setup(t);
  await page.evaluate(()=>ui.onFull(true));
  await drag([195,205],[195,158],[195,93]);
  const sheet=page.locator('#tubelens-sheet[data-related]');
  await sheet.waitFor();
  assert.equal(await sheet.locator('.tl-related-row button').count(),0);
  await page.evaluate(markup=>{
    const related=document.createElement('div');
    related.id='related';
    related.innerHTML=markup;
    document.body.append(related);
  },relatedMarkup);
  await sheet.locator('.tl-related-row button').filter({hasText:'Recommended lockup'}).waitFor();
  assert.equal(await sheet.locator('.tl-related-row button').count(),2);
  assert.deepEqual(await actions(),[{kind:'panel',open:true}]);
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

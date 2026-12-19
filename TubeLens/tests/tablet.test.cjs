// Offline geometry and event checks. No network or model account required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const asset=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,
  args:['--no-first-run','--disable-background-networking']})});
test.after(async()=>{await browser?.close()});

async function setup(t,{width=1333,height=776,tablet=true,live=false,scale=1.1,skeleton=false}={}){
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width,height},offline:true});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
  const fixture='<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<style>ytd-watch-flexy,ytd-comments,ytd-watch-metadata{display:block}#primary{isolation:isolate}</style><body>'+
    '<ytd-watch-flexy><div id="columns"><div id="primary"><div id="primary-inner">'+
    '<div id="player-container-outer"><div id="movie_player"><video class="html5-main-video"></video></div></div>'+
    '<div id="below"><div id="above-the-fold"><ytd-watch-metadata><div id="title"><h1>'+(skeleton?'':'Test')+'</h1></div>'+
    '<div id="description" style="height:1150px">Description</div></ytd-watch-metadata></div>'+
    '<ytd-comments id="comments"><div style="height:1900px">Comments test</div></ytd-comments></div></div></div>'+
    '<div id="secondary"><div id="secondary-inner"><div id="chat-container"><ytd-live-chat-frame id="chat">'+
    '<iframe id="chatframe" src="about:blank"></iframe></ytd-live-chat-frame></div>'+
    '<div id="related" style="height:2100px">Suggested videos</div></div></div></div></ytd-watch-flexy>'+
    '<div id="tubelens-subtitle"><div>번역 자막입니다</div></div></body></html>';
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:fixture}));
  await page.goto('https://www.youtube.com/watch?v=abcdefghij1');
  for(const file of ['mobile.css','manual.css','tablet.css','player-gestures.css'])await page.addStyleTag({path:asset(file)});
  await page.evaluate(({live})=>{
    const handlers=[];
    window.commands=[];
    window.native=msg=>handlers.forEach(fn=>fn(msg));
    window.browser={runtime:{connectNative:()=>({onMessage:{addListener:fn=>handlers.push(fn)},postMessage:m=>commands.push(m)})}};
    const track={id:'test-track'};
    const state=()=>({enabled:!!window.captionEnabled,tracks:window.captionEnabled===undefined?[]:[track],selected:track.id});
    window.Captions={create:()=>({state,update:state,key:track=>track.id,
      onIndicator:fn=>{window.indicatorChanged=fn;},
      select:track=>{window.selectedCaption=track;}})};
    window.TubeLensTranslate={bind(){}};
    document.querySelector('#movie_player').wrappedJSObject={getVideoData:()=>({isLive:live})};
  },{live});
  for(const file of ['common.js','player-labels.js','gestures.js','quality.js','player-gestures.js','controls.js','watch.js'])await page.addScriptTag({path:asset(file)});
  await page.evaluate(({tablet,scale})=>native({op:'init',tablet,textScale:scale,dark:true}),{tablet,scale});
  return page;
}

test('desktop miniplayer cannot leave watch controls or media samples on the home feed',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>{
    const movie=document.querySelector('#movie_player');
    movie.classList.add('ytp-player-minimized');
    commands.length=0;
    native({op:'sample'});
    history.pushState({},'','/');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    movie.classList.remove('ytp-player-minimized');
    document.querySelector('video').dispatchEvent(new Event('playing'));
    native({op:'sample'});
  });
  await p.waitForTimeout(200);
  for(const id of ['#tubelens-controls','#tubelens-rail'])assert.equal(await p.locator(id).isVisible(),false);
  assert.equal(await p.evaluate(()=>commands.some(m=>m.kind==='media')),false);
  await p.evaluate(()=>{
    history.replaceState({},'','/watch?v=abcdefghij1');
    window.dispatchEvent(new Event('popstate'));
    native({op:'sample'});
  });
  assert.equal(await p.locator('#tubelens-rail').isVisible(),true);
  assert.equal(await p.evaluate(()=>commands.find(m=>m.kind==='media').id),'abcdefghij1');
});

test('rapid dock and expand keep a single working player and route deliberate home taps',async t=>{
  const p=await setup(t);
  const result=await p.evaluate(()=>{
    const v=document.querySelector('video');
    commands.length=0;
    for(let i=0;i<12;i++){
      native({op:'show',value:0});
      native({op:'show',value:1});
    }
    const link=document.createElement('a');
    link.href='/';link.textContent='Home';link.id='home-test';
    link.style.cssText='position:fixed;inset:8px auto auto 8px;z-index:9999999';
    document.body.append(link);
    return [v===document.querySelector('video'),document.querySelectorAll('#tubelens-controls').length,
      document.documentElement.hasAttribute('data-tubelens-mini'),commands.some(m=>m.kind==='route')];
  });
  assert.deepEqual(result,[true,1,false,false]);
  await p.locator('#home-test').tap();
  assert.deepEqual(await p.evaluate(()=>commands.filter(m=>m.kind==='route').map(m=>m.url)),['https://www.youtube.com/']);
  assert.equal(new URL(p.url()).pathname,'/watch');
});

test('hidden playback only advances the progress line without rescanning adjacent videos',async t=>{
  const p=await setup(t);
  const result=await p.evaluate(()=>{
    const video=document.querySelector('video');
    Object.defineProperty(video,'duration',{value:120,configurable:true});
    Object.defineProperty(video,'currentTime',{value:60,configurable:true});
    let scans=0;
    window.TubeLensAdjacent={available(){scans++;return true;}};
    const layer=document.querySelector('#tubelens-controls');
    layer.removeAttribute('data-open');
    for(let i=0;i<12;i++)video.dispatchEvent(new Event('timeupdate'));
    const hidden=scans;
    video.dispatchEvent(new Event('pause'));
    return [hidden,scans,layer.querySelector('.tubelens-base i').style.transform,layer.querySelector('input').value];
  });
  assert.deepEqual(result,[0,2,'scaleX(0.5)','5000']);
});

test('visible playback updates the captions button when a track change takes effect',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>{
    const video=document.querySelector('video');
    Object.defineProperties(video,{duration:{value:120},paused:{value:false}});
    window.captionEnabled=true;
    native({op:'config'});
  });
  const captions=p.locator('#tubelens-controls button[data-cc="on"]');
  await captions.tap();
  const result=await p.evaluate(()=>{
    const video=document.querySelector('video');
    const button=document.querySelector('#tubelens-controls button[data-cc]');
    const before=button.getAttribute('aria-pressed');
    window.captionEnabled=false;
    window.indicatorChanged();
    const immediate=button.getAttribute('aria-pressed');
    Object.defineProperty(video,'currentTime',{value:60});
    video.dispatchEvent(new Event('timeupdate'));
    return [window.selectedCaption,before,immediate,button.dataset.cc,button.getAttribute('aria-pressed'),
      document.querySelector('#tubelens-controls input').value];
  });
  assert.deepEqual(result,['off','true','false','off','false','5000']);
});

test('a language change on a playback tick preserves the current play and mute action names',async t=>{
  const p=await setup(t);
  const result=await p.evaluate(()=>{
    const video=document.querySelector('video');
    Object.defineProperties(video,{duration:{value:120},paused:{value:false},muted:{value:true}});
    native({op:'config'});
    native({op:'uiLanguage',uiLanguage:'ja'});
    video.dispatchEvent(new Event('timeupdate'));
    const layer=document.querySelector('#tubelens-controls');
    return [...layer.querySelectorAll('button[data-icon="pause"],button[data-icon="muted"]')]
      .map(button=>button.getAttribute('aria-label'));
  });
  assert.deepEqual(result,await p.evaluate(()=>['pause','unmute'].map(TubeLensPlayerText.get)));
});

const box=(p,selector)=>p.locator(selector).boundingBox();
const topAt=(p,x,y,selector)=>p.evaluate(([x,y,s])=>!!document.elementFromPoint(x,y)?.closest(s),[x,y,selector]);
const tab=(p,label)=>p.locator('#tubelens-rail button[aria-label="'+label+'"]');
const setFull=(p,value)=>p.evaluate(value=>native({op:'full',value}),value);
test('player applies its device language when native settings arrive after the controls mount',async t=>{
  const p=await setup(t);
  const button=p.locator('#tubelens-controls button[aria-label="재생 설정"]');
  await button.waitFor();
  await p.evaluate(()=>native({op:'config',uiLanguage:'ja'}));
  const settings=p.locator('#tubelens-controls button[aria-label="再生設定"]');
  await settings.click();
  assert.equal(await p.locator('#tubelens-sheet').getAttribute('aria-label'),'再生設定');
  assert.equal(await p.locator('#tubelens-rail button[aria-label="コメント"]').count(),1);
});
for(const [device,opts] of [['phone',{width:412,height:835,tablet:false}],['tablet',{}]]){
  test(device+' native drag region respects the visible seek bar, menus, fullscreen and cancelled pulls',async t=>{
    const p=await setup(t,opts);
    await p.waitForFunction(()=>commands.some(c=>c.kind==='dragRegion'&&c.bottom>0));
    await p.evaluate(()=>{
      const v=document.querySelector('video');
      Object.defineProperty(v,'duration',{value:150,configurable:true});
      v.dispatchEvent(new Event('timeupdate'));
      v.dispatchEvent(new Event('pause'));
    });
    const region=()=>p.evaluate(()=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.bottom);
    const stage=await box(p,'#tubelens-controls');
    const slider=await box(p,'#tubelens-controls input[type=range]');
    assert.ok(slider&&slider.y<stage.height);
    await p.waitForFunction(y=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.bottom===Math.floor(y),slider.y);
    assert.equal(await region(),Math.floor(slider.y));
    const taps=await p.evaluate(async()=>{
      const layer=document.querySelector('#tubelens-controls');
      const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await nextPaint();
      let reads=0;
      const slider=layer.querySelector('input[type=range]');
      for(const node of [layer,slider]){
        const rect=node.getBoundingClientRect.bind(node);
        node.getBoundingClientRect=()=>{reads++;return rect();};
      }
      const limits=[];
      for(const open of [false,true,false,true]){
        layer.toggleAttribute('data-open',open);
        await nextPaint();
        limits.push(commands.findLast(m=>m.kind==='dragRegion').bottom);
      }
      for(const node of [layer,slider])delete node.getBoundingClientRect;
      return {reads,limits};
    });
    assert.deepEqual(taps.limits,[stage.y+stage.height,slider.y,stage.y+stage.height,slider.y].map(Math.floor));
    assert.equal(taps.reads,0);
    await p.evaluate(()=>native({op:'drag',value:1}));
    assert.equal(await p.locator('#tubelens-controls').evaluate(n=>getComputedStyle(n).opacity),'0');
    assert.deepEqual(await box(p,'#tubelens-controls'),stage);
    await p.evaluate(()=>native({op:'drag',value:0}));
    assert.equal(await p.locator('#tubelens-controls').evaluate(n=>getComputedStyle(n).opacity),'1');
    await p.locator('#tubelens-controls button[aria-label="재생 설정"]').click();
    await p.waitForFunction(()=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.bottom===0);
    await p.evaluate(()=>native({op:'dismiss'}));
    await p.waitForFunction(()=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.bottom>0);
    await setFull(p,1);
    await p.waitForFunction(()=>{
      const region=commands.filter(m=>m.kind==='dragRegion').at(-1);
      return region?.full&&region.width===innerWidth&&region.height===innerHeight&&region.bottom>0;
    });
    assert.equal(await region(),Math.floor((await box(p,'#tubelens-controls input[type=range]')).y));
    await p.evaluate(()=>native({op:'drag',value:1}));
    assert.equal(await p.locator('#tubelens-controls').evaluate(n=>getComputedStyle(n).opacity),'0');
    await p.evaluate(()=>native({op:'drag',value:0}));
    await setFull(p,0);
    await p.waitForFunction(()=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.full===false);
    await p.waitForFunction(()=>commands.filter(m=>m.kind==='dragRegion').at(-1)?.bottom>0);
    await p.evaluate(()=>{native({op:'drag',value:1});native({op:'show',value:0,inline:true});});
    assert.equal(await p.locator('html').getAttribute('data-tubelens-dragging'),null);
    assert.deepEqual(await box(p,'#movie_player'),stage);
  });
  test(device+' mini viewport keeps the same video and captions without paused controls',async t=>{
    const p=await setup(t,opts);
    await p.waitForFunction(()=>commands.some(c=>c.kind==='watchReady'));
    const stage=await box(p,'#movie_player');
    const dims=await p.evaluate(()=>commands.filter(c=>c.kind==='bounds').at(-1));
    assert.equal(dims.videoWidth,stage.width);
    assert.equal(dims.videoHeight,stage.height);
    assert.equal(dims.width,p.viewportSize().width);
    assert.equal(dims.height,p.viewportSize().height);
    await p.evaluate(()=>{
      window.originalVideo=document.querySelector('video');
      native({op:'show',value:0,inline:true});
      for(const event of ['playing','pause','ended'])originalVideo.dispatchEvent(new Event(event));
    });
    assert.deepEqual(await box(p,'#movie_player'),stage);
    assert.equal(await p.locator('#tubelens-controls .tubelens-buttons').isVisible(),false);
    assert.equal(await p.locator('#tubelens-controls').evaluate(el=>getComputedStyle(el).opacity),'0');
    assert.equal(await p.locator('html').evaluate(el=>el.hasAttribute('data-tubelens-controls')),false);
    const sub=await box(p,'#tubelens-subtitle');
    assert.ok(sub.x>=0&&sub.x+sub.width<=stage.width&&sub.y>0&&sub.y+sub.height<=stage.height);
    await p.evaluate(()=>native({op:'show',value:1,inline:false}));
    await p.locator('#tubelens-controls .tubelens-buttons').waitFor();
    assert.ok(await p.evaluate(()=>document.querySelector('video')===originalVideo));
    assert.deepEqual(await box(p,'#tubelens-controls'),stage);
  });
}
test('mobile navigation reports the bottom edge, dialog and Shorts state and clears the feed spacer',async t=>{
  const p=await browser.newPage({isMobile:true,hasTouch:true,offline:true,viewport:{width:412,height:835}});
  t.after(()=>p.close());
  p.setDefaultTimeout(4000);
  const fixture='<!doctype html><html data-tubelens-mode="feed"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<body style="margin:0"><main style="height:1300px"></main>'+
    '<ytm-pivot-bar-renderer style="display:block;position:fixed;inset:auto 0 0;height:54px"></ytm-pivot-bar-renderer>'+
    '<section role="dialog" aria-modal="true" hidden style="position:fixed;inset:90px 0 0"></section></body></html>';
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:fixture}));
  await p.goto('https://m.youtube.com/');
  await p.addStyleTag({path:asset('mobile.css')});
  await p.evaluate(()=>{
    window.msgs=[];
    window.TubeLens={watch:false,on:f=>window.native=f,send:(kind,body)=>msgs.push({kind,...body}),ready:fn=>fn()};
  });
  await p.addScriptTag({path:asset('navigation.js')});
  const check=async(height,shorts=false,modal=false)=>p.waitForFunction(([h,s,m])=>{
    const value=msgs.at(-1);
    return value?.kind==='navigation'&&value.height===h&&value.shorts===s&&value.modal===m;
  },[height,shorts,modal]);
  await check(54);
  const before=await p.evaluate(()=>document.documentElement.scrollHeight);
  await p.evaluate(()=>native({op:'reserve',value:76}));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight),before+76);
  await p.locator('ytm-pivot-bar-renderer').evaluate(el=>el.style.height='69px');
  await check(69);
  await p.evaluate(()=>{document.querySelector('section').hidden=false;document.dispatchEvent(new Event('click'))});
  await check(69,false,true);
  await p.evaluate(()=>{
    history.pushState({},'', '/shorts/abcdefghij1');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    native({op:'reserve',value:0});
  });
  await check(69,true);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight),before);
  await p.evaluate(()=>{
    history.replaceState({},'', '/');
    document.querySelector('section').hidden=true;
    document.querySelector('ytm-pivot-bar-renderer').style.transform='translateY(100%)';
    window.dispatchEvent(new Event('popstate'));
  });
  await check(0);
  await p.evaluate(()=>{
    document.querySelector('ytm-pivot-bar-renderer').style.transform='';
    document.dispatchEvent(new Event('transitionend'));
  });
  await check(69);
});
test('watch preview waits for a laid out player and identifies the requested video only once',async t=>{
  const p=await setup(t,{width:412,height:835,tablet:false});
  await p.waitForFunction(()=>commands.some(c=>c.kind==='watchReady'));
  await p.evaluate(()=>{
    for(const type of ['playing','loadedmetadata','pause'])document.querySelector('video').dispatchEvent(new Event(type));
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await p.waitForTimeout(260);
  assert.deepEqual(await p.evaluate(()=>commands.filter(c=>c.kind==='watchReady')),[{kind:'watchReady',id:'abcdefghij1'}]);
  assert.deepEqual(await box(p,'#movie_player'),await box(p,'#tubelens-controls'));
});
test('an empty watch skeleton cannot dismiss the native preview while waiting for the title or video',async t=>{
  const p=await setup(t,{skeleton:true});
  await p.waitForTimeout(260);
  assert.ok(await p.locator('#tubelens-controls').isVisible());
  assert.equal(await p.evaluate(()=>commands.some(c=>c.kind==='watchReady')),false);
  await p.evaluate(()=>{document.querySelector('#title h1').textContent='Loaded'});
  await p.waitForFunction(()=>commands.some(c=>c.kind==='watchReady'));
  assert.equal(await p.evaluate(()=>commands.find(c=>c.kind==='watchReady').id),'abcdefghij1');
});
test('SM-P610 landscape keeps video, subtitles and buttons in the left pane',async t=>{
  const p=await setup(t);
  const video=await box(p,'#movie_player'),controls=await box(p,'#tubelens-controls'),side=await box(p,'#secondary');
  assert.deepEqual(video,controls);
  assert.equal(video.x,0);assert.equal(video.y,0);
  assert.equal(video.width,880);assert.equal(video.height,495);
  assert.equal(side.x,video.width);assert.equal(side.width,453);
  assert.equal(side.y,56);assert.equal(side.height,720);
  const sub=await box(p,'#tubelens-subtitle');
  assert.ok(Math.abs(sub.x+sub.width/2-video.width/2)<1&&sub.y+sub.height<video.height);
  assert.ok((await box(p,'#above-the-fold')).y>=video.height);
  assert.equal(await p.locator('#tubelens-row').isVisible(),false);
  await p.evaluate(()=>{document.querySelector('#secondary').scrollTop=275;scrollTo(0,115)});
  assert.equal((await box(p,'#secondary')).y,56);
  assert.deepEqual(await box(p,'#movie_player'),video);
  assert.equal(await p.evaluate(()=>document.querySelector('#secondary').scrollTop),275);
});
test('comments and chat receive touches, fullscreen hides and restores the active pane',async t=>{
  const p=await setup(t);
  await tab(p,'댓글').tap();
  assert.ok(await topAt(p,940,170,'#comments'));
  assert.ok(await topAt(p,300,160,'#tubelens-controls'));
  await setFull(p,true);
  assert.equal((await box(p,'#movie_player')).width,1333);
  assert.equal((await box(p,'#movie_player')).height,776);
  assert.equal(await p.locator('#tubelens-rail').isVisible(),false);
  await setFull(p,false);
  assert.equal(await tab(p,'댓글').getAttribute('aria-pressed'),'true');
  assert.ok(await topAt(p,940,170,'#comments'));
  await tab(p,'실시간 채팅').tap();
  assert.ok(await topAt(p,940,170,'#chatframe'));
  await p.evaluate(()=>native({op:'dismiss'}));
  assert.ok(await topAt(p,955,170,'#related'));
  await tab(p,'번역 및 광고 차단').tap();
  assert.equal(await p.evaluate(()=>commands.at(-1).kind),'settings');
});
test('portrait, narrow windows and large phones use the compact player',async t=>{
  const p=await setup(t);
  for(const [width,height] of [[800,1260],[550,776],[412,810]]){
    await p.setViewportSize({width,height});
    await p.waitForFunction(w=>document.querySelector('#tubelens-controls').clientWidth===w,width);
    assert.equal(await p.locator('#tubelens-rail').isVisible(),false);
    assert.equal(await p.locator('#tubelens-row').isVisible(),true);
    assert.equal((await box(p,'#movie_player')).width,width);
  }
  await p.evaluate(()=>native({op:'resize',tablet:false,textScale:1,dark:false}));
  await p.setViewportSize({width:960,height:414});
  await p.waitForFunction(()=>document.querySelector('#tubelens-controls').clientWidth===960);
  assert.equal(await p.locator('#tubelens-rail').isVisible(),false);
});
test('live video on a smaller tablet leaves room for all rail actions at large text sizes',async t=>{
  const p=await setup(t,{width:920,height:610,live:true,scale:1.6});
  assert.equal(await tab(p,'댓글').isVisible(),false);
  assert.equal(await tab(p,'실시간 채팅').isVisible(),true);
  const bounds=await box(p,'#tubelens-rail');
  for(const btn of await p.locator('#tubelens-rail button:visible').all()){
    const r=await btn.boundingBox();
    assert.ok(r.width>=48&&r.height>=48&&r.x>=bounds.x&&r.x+r.width<=bounds.x+bounds.width);
  }
});
test('phone always shows quality, refreshes late levels, displays actual resolution and opens defaults',async t=>{
  const p=await setup(t,{width:411,height:838,tablet:false});
  await p.evaluate(()=>{
    const player=document.querySelector('#movie_player').wrappedJSObject;
    window.selected=[];
    player.getAvailableQualityLevels=()=>[];
    window.preferred=[];
    player.getPlaybackQuality=()=>selected.at(-1)||window.measuredQuality||'medium';
    player.setPlaybackQuality=quality=>preferred.push(quality);
    player.setPlaybackQualityRange=quality=>selected.push(quality);
    native({op:'quality',network:'wifi',choice:'hd1080'});
  });
  const btn=label=>p.locator('#tubelens-sheet button[aria-label="'+label+'"]');
  await p.locator('#tubelens-controls button[aria-label="재생 설정"]').tap();
  await btn('화질').tap();
  assert.equal(await btn('기본 화질 설정').isVisible(),true);
  await p.evaluate(()=>{
    const video=document.querySelector('#movie_player video');
    Object.defineProperties(video,{readyState:{value:4},paused:{value:false}});
    document.querySelector('#movie_player').wrappedJSObject.getAvailableQualityLevels=()=>['hd720','medium','auto'];
    document.dispatchEvent(new Event('playing'));
  });
  await btn('720p').waitFor();
  assert.deepEqual(await p.evaluate(()=>({preferred,selected})),{preferred:['hd720'],selected:[]});
  // A quality request is not an actual resolution change.
  assert.equal(await p.locator('#tubelens-sheet .tubelens-quality-note').first().textContent(),'현재 재생 360p');
  await p.evaluate(()=>{window.measuredQuality='hd720';});
  await p.waitForFunction(()=>document.querySelector('#tubelens-sheet .tubelens-quality-note')?.textContent==='현재 재생 720p',null,{timeout:4000});
  assert.equal(await p.locator('#tubelens-sheet .tubelens-quality-note').first().textContent(),'현재 재생 720p');
  assert.match(await btn('기본 화질 설정').textContent(),/Wi-Fi.*1080p/);
  await btn('360p').tap();
  assert.equal(await p.evaluate(()=>selected.at(-1)),'medium');
  assert.equal(await btn('360p').getAttribute('aria-pressed'),'true');
  const beforeSettings = await p.evaluate(()=>commands.length);
  await btn('기본 화질 설정').tap();
  // Drag hitboxes are also reported asynchronously as the quality sheet closes.
  assert.equal(await p.evaluate(start=>commands.slice(start).findLast(m=>m.kind!=='dragRegion')?.kind,beforeSettings),'settings');
});
test('tablet history and playlists grow their inner posters and keep horizontal scrolling',async t=>{
  const p=await browser.newPage({viewport:{width:1333,height:776},offline:true});
  t.after(()=>p.close());
  const row='<ytm-horizontal-card-list-renderer style="display:flex;overflow-x:auto;gap:10px">'+
    '<article style="width:160px;flex:none"><div style="width:160px"><a href="/watch?v=01234567890" style="width:160px;display:block"><img style="width:160px;height:90px"></a><div style="width:160px"><h3>Title</h3></div></div></article>'.repeat(10)+
    '</ytm-horizontal-card-list-renderer>';
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html data-tubelens-mode="feed" data-tubelens-tablet><body><ytm-app style="display:block"><header style="height:50px">Profile</header>'+row+row+'</ytm-app></body></html>'}));
  await p.goto('https://m.youtube.com/feed/you');
  await p.addStyleTag({path:asset('tablet.css')});
  await p.evaluate(()=>{
    window.TubeLens={watch:false,options:{tablet:true},ready:fn=>fn(),on(){},debug:false};
    window.Captions={create:()=>({})};window.TubeLensTranslate={bind(){}};
  });
  await p.addScriptTag({path:asset('player-labels.js')});
  await p.addScriptTag({path:asset('browse.js')});
  await p.waitForFunction(()=>document.querySelectorAll('[data-tl-shelf-card]').length===20);
  for(const n of [0,11]){
    const poster=await p.locator('img').nth(n).boundingBox();
    assert.ok(poster.width>=295&&Math.abs(poster.width/poster.height-16/9)<.01);
  }
  assert.equal((await box(p,'header')).height,50);
  assert.ok(await p.evaluate(()=>{const rail=document.querySelector('ytm-horizontal-card-list-renderer');rail.scrollLeft=250;return rail.scrollLeft>0}));
  await p.setViewportSize({width:800,height:1200});
  assert.ok((await p.locator('img').first().boundingBox()).width>200);
});
test('tablet feed fills all three landscape columns after ad filtering, and switches to two in portrait',async t=>{
  const p=await browser.newPage({viewport:{width:1333,height:776},offline:true});
  t.after(()=>p.close());
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html data-tubelens-tablet data-tubelens-shield data-tubelens-mode="feed">'+
    '<body style="margin:0"><ytm-rich-grid-renderer style="display:block"><div>'+
    '<ytm-rich-item-renderer><ad-slot-renderer></ad-slot-renderer></ytm-rich-item-renderer>'+
    '<ytm-rich-item-renderer><a style="height:242px;display:block" href="/watch?v=abcdefghij1">Video</a></ytm-rich-item-renderer>'.repeat(3)+
    '<ytm-rich-section-renderer>Shorts</ytm-rich-section-renderer></div></ytm-rich-grid-renderer></body></html>'}));
  await p.goto('https://m.youtube.com/');
  await p.addStyleTag({path:asset('tablet.css')});
  const cards=p.locator('ytm-rich-item-renderer');
  const first=await cards.nth(1).boundingBox();
  assert.equal(first.x,16);assert.ok(first.width>420);
  assert.equal((await cards.nth(3).boundingBox()).y,first.y);
  await p.setViewportSize({width:800,height:1260});
  assert.equal((await cards.nth(2).boundingBox()).y,first.y);
  assert.ok((await cards.nth(3).boundingBox()).y>first.y);
  await p.evaluate(()=>document.documentElement.removeAttribute('data-tubelens-shield'));
  assert.ok(await cards.first().isVisible());
});
test('all eight Shorts thumbnails in a shrinkable strip have the same large dimensions',async t=>{
  const p=await browser.newPage({viewport:{width:1333,height:776},offline:true});
  t.after(()=>p.close());
  const item='<article style="width:146px;min-width:0"><a href="/shorts/01234567890" style="display:block"><img style="width:100%;aspect-ratio:2/3"></a></article>';
  const body='<!doctype html><html data-tubelens-tablet data-tubelens-mode="feed"><body><ytm-rich-section-renderer style="display:block">'+
    '<div style="display:flex;gap:12px;width:1260px">'+item.repeat(8)+'</div></ytm-rich-section-renderer></body></html>';
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body}));
  await p.goto('https://m.youtube.com/');
  await p.addStyleTag({path:asset('tablet.css')});
  await p.evaluate(()=>{
    window.TubeLens={watch:false,options:{tablet:true},ready:fn=>fn(),on(){},debug:false};
    window.Captions={create:()=>({})};window.TubeLensTranslate={bind(){}};
  });
  await p.addScriptTag({path:asset('player-labels.js')});
  await p.addScriptTag({path:asset('browse.js')});
  await p.waitForFunction(()=>document.querySelectorAll('[data-tl-shelf-card=shorts]').length===8,null,{timeout:4000});
  const sizes=await p.locator('img').evaluateAll(imgs=>imgs.map(img=>[img.clientWidth,img.clientHeight]));
  assert.ok(sizes.every(([w,h])=>w>=200&&h>=300));
  assert.deepEqual(sizes[0],sizes.at(-1));
  assert.ok(await p.locator('[data-tl-short-row]').evaluate(row=>row.scrollWidth>row.clientWidth));
});

test('tablet scales the playing layer continuously and commits both layouts without a cover',async t=>{
  const p=await setup(t);
  const normal=await box(p,'#movie_player');
  await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
    const ctx=canvas.getContext('2d');
    function draw(t){ctx.fillStyle='hsl('+t%360+' 80% 50%)';ctx.fillRect(0,0,320,180);requestAnimationFrame(draw)}
    draw(0);
    window.media=document.querySelector('video');
    media.muted=true;media.srcObject=canvas.captureStream(30);
    await media.play();
  });
  for(const fromFull of [false,true]){
    const points=await p.evaluate(async fromFull=>{
      const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const edge=()=>media.getBoundingClientRect().right;
      const xs=[edge()],time=media.currentTime;
      native({op:'drag',value:1});
      for(let i=1;i<=16;i++){
        native({op:'screenFrame',value:i*625,fromFull});
        await paint();xs.push(edge());
        if(media.paused||document.querySelector('video')!==media)throw Error('playback interrupted');
      }
      native({op:'full',value:Number(!fromFull)});
      xs.push(edge());
      native({op:'screenFrame',value:2500,fromFull});
      await paint();xs.push(edge());
      if(media.currentTime<=time||document.documentElement.hasAttribute('data-tl-zoom'))throw Error('stale playback');
      return xs;
    },fromFull);
    assert.ok(points.slice(1,17).every((x,i)=>(x-points[i])*(fromFull?-1:1)>10),points);
    assert.ok(Math.abs(points[16]-points[17])<1&&points[17]===points[18],points);
    assert.equal(points.at(-1),fromFull?normal.width:p.viewportSize().width);
  }
  await p.evaluate(()=>{
    native({op:'drag',value:1});native({op:'screenFrame',fromFull:false,value:5400});
    native({op:'drag',value:0});native({op:'screenFrame',fromFull:false,value:10000});
  });
  assert.deepEqual(await box(p,'#movie_player'),normal);
});


async function setupBackgroundShield(t){
  const page=await setup(t);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    browser.runtime.sendMessage=async()=>({});
    window.restoreShieldInterval=window.setInterval;
    window.setInterval=()=>0;
  });
  await page.addScriptTag({path:asset('shield.js')});
  await page.evaluate(()=>{
    window.setInterval=window.restoreShieldInterval;
    delete window.restoreShieldInterval;
    native({op:'config',ads:true,epoch:1});
  });
  return page;
}

test('background shield skips the enabled ad button even if it has no layout',async t=>{
  const p=await setupBackgroundShield(t);
  const result=await p.evaluate(async()=>{
    const player=document.querySelector('#movie_player');
    const clicks=[];
    player.addEventListener('click',e=>{
      e.preventDefault();
      clicks.push(e.target.id);
    });
    const makeButton=id=>{
      const button=document.createElement('button');
      button.id=id;
      button.className='ytp-skip-ad-button';
      button.style.display='none';
      return button;
    };
    player.classList.add('ad-showing');
    await Promise.resolve();
    const link=document.createElement('a');
    link.id='ad-link';
    link.href='#';
    link.className='ytp-skip-ad-button';
    const generic=document.createElement('button');
    generic.id='generic-button';
    generic.textContent='광고 건너뛰기';
    const first=makeButton('first-skip');
    first.disabled=true;
    player.append(link,generic,first);
    await Promise.resolve();
    const disabledClicks=[...clicks];
    const rects=first.getClientRects().length;
    first.disabled=false;
    await Promise.resolve();
    const firstClicks=[...clicks];
    player.classList.remove('ad-showing');
    first.remove();
    await Promise.resolve();
    const second=makeButton('second-skip');
    player.append(second);
    player.classList.add('ad-showing');
    await Promise.resolve();
    return {disabledClicks,rects,firstClicks,clicks};
  });
  assert.deepEqual(result,{disabledClicks:[],rects:0,firstClicks:['first-skip'],clicks:['first-skip','second-skip']});
});

test('background shield calls skipAd only on the active watch player when filtering is enabled',async t=>{
  const p=await setupBackgroundShield(t);
  const result=await p.evaluate(async()=>{
    const player=document.querySelector('#movie_player');
    const calls=[];
    const api=player.wrappedJSObject;
    api.skipAd=function(){calls.push(this===api?'watch-player':'wrong receiver');};
    const other=document.createElement('div');
    other.className='html5-video-player ad-showing';
    other.wrappedJSObject={skipAd:()=>calls.push('other-player')};
    document.body.append(other);
    document.dispatchEvent(new Event('playing'));
    await Promise.resolve();
    const withoutAd=[...calls];
    player.classList.add('ad-showing');
    await Promise.resolve();
    const withAd=[...calls];
    player.classList.remove('ad-showing');
    await Promise.resolve();
    native({op:'config',ads:false,epoch:2});
    player.classList.add('ad-showing');
    document.dispatchEvent(new Event('playing'));
    await Promise.resolve();
    return {withoutAd,withAd,afterDisabled:calls};
  });
  assert.deepEqual(result,{withoutAd:[],withAd:['watch-player'],afterDisabled:['watch-player']});
});

test('background shield advances only a positively identified separate ad video',async t=>{
  const p=await setupBackgroundShield(t);
  const result=await p.evaluate(async()=>{
    const player=document.querySelector('#movie_player');
    const main=player.querySelector('.html5-main-video');
    function mockPlayback(video,{src,currentTime,duration,muted,volume,playbackRate}){
      Object.defineProperties(video,{
        src:{value:src},
        currentSrc:{value:src},
        currentTime:{value:currentTime,writable:true},
        duration:{value:duration},
        readyState:{value:4},
        muted:{value:muted,writable:true},
        volume:{value:volume,writable:true},
        playbackRate:{value:playbackRate,writable:true}
      });
    }
    function state(video){
      return [video.currentTime,video.muted,video.volume,video.playbackRate];
    }
    mockPlayback(main,{
      src:'https://rr1.googlevideo.com/videoplayback?id=content',currentTime:38,duration:120,
      muted:false,volume:.6,playbackRate:1.25
    });
    player.classList.add('ad-showing');
    await Promise.resolve();
    const mainOnly=state(main);
    const slot=document.createElement('div');
    slot.className='video-ads';
    const ad=document.createElement('video');
    mockPlayback(ad,{
      src:'https://ads.doubleclick.net/mock-ad.mp4',currentTime:2,duration:12,
      muted:false,volume:.8,playbackRate:1
    });
    slot.append(ad);
    player.append(slot);
    ad.dispatchEvent(new Event('loadedmetadata'));
    await Promise.resolve();
    return {mainOnly,mainWithSeparateAd:state(main),ad:state(ad)};
  });
  assert.deepEqual(result.mainOnly,[38,false,.6,1.25]);
  assert.deepEqual(result.mainWithSeparateAd,[38,false,.6,1.25]);
  assert.deepEqual(result.ad,[12,false,.8,1]);
});

test('background autoplay retries a dead button and advances only the identified ad clip',async t=>{
  const p=await setupBackgroundShield(t);
  const result=await p.evaluate(async()=>{
    const player=document.querySelector('#movie_player'), api=player.wrappedJSObject;
    const button=document.createElement('button');
    button.className='ytp-ad-skip-button';button.style.display='none';
    let clicks=0,calls=0;
    button.onclick=()=>clicks++;
    player.append(button);
    api.skipAd=()=>calls++;
    const vid=player.querySelector('video');
    Object.defineProperties(vid,{
      currentSrc:{value:'blob:fixture'},readyState:{value:4},
      currentTime:{value:1,writable:true},duration:{value:15,writable:true}
    });
    const content={videoId:'abcdefghij2',lengthSeconds:'242'};
    const playing={video_id:'abcdefghij1',isAd:false};
    api.getVideoData=()=>playing;
    api.getPlayerResponse=()=>({videoDetails:content});
    history.replaceState(null,'','/watch?v=abcdefghij2');
    player.classList.add('ad-showing');
    await Promise.resolve();
    const previous=vid.currentTime;
    const sample=()=>{vid.dispatchEvent(new Event('playing'));return vid.currentTime;};
    playing.video_id='fixtureAd01';playing.isAd=true;
    content.isLive=true;
    const live=sample();
    content.isLive=false;
    vid.duration=242;
    const identical=sample();
    vid.duration=15;
    const ad=sample();
    vid.currentTime=0;playing.video_id=content.videoId;
    const resumed=sample();
    playing.video_id='fixtureAd02';vid.duration=6;
    const second=sample();
    native({op:'config',epoch:2,ads:false});
    vid.currentTime=1;
    const off=sample();
    return {previous,clicks,calls,live,identical,ad,resumed,second,off,rate:vid.playbackRate,volume:vid.volume};
  });
  assert.deepEqual(result,{previous:1,clicks:1,calls:1,live:1,identical:1,ad:15,resumed:0,second:6,off:1,rate:1,volume:1});
});

test('a late main script receives settings and a successful skip stops fallback',async t=>{
  const p=await setupBackgroundShield(t);
  await p.addScriptTag({path:asset('page.js')});
  const result=await p.evaluate(async()=>{
    window.ytInitialPlayerResponse={adSlots:[1]};
    const slots=window.ytInitialPlayerResponse.adSlots.length;
    const player=document.querySelector('#movie_player');
    const button=document.createElement('button');
    button.className='ytp-skip-ad-button';
    let calls=0;
    player.wrappedJSObject.skipAd=()=>calls++;
    button.onclick=()=>player.classList.remove('ad-showing');
    player.append(button);
    player.classList.add('ad-showing');
    await Promise.resolve();
    return {slots,calls,showing:player.matches('.ad-showing')};
  });
  assert.deepEqual(result,{slots:0,calls:0,showing:false});
});

test('native background signal handles a screen-off watch surface without a visibility event',async t=>{
  const p=await setupBackgroundShield(t);
  const result=await p.evaluate(async()=>{
    Object.defineProperty(document,'hidden',{value:false,configurable:true});
    const player=document.getElementById('movie_player');
    const skip=document.createElement('button');
    skip.className='ytp-ad-skip-button-modern';
    skip.style.display='none';
    let count=0;
    skip.onclick=()=>count++;
    player.append(skip);
    player.classList.add('ad-interrupting');
    await Promise.resolve();
    const before=count;
    native({op:'background',value:1});
    const after=count;
    native({op:'config',epoch:2,ads:false});
    player.classList.remove('ad-interrupting');
    player.classList.add('ad-showing');
    skip.dispatchEvent(new Event('playing',{bubbles:true}));
    await Promise.resolve();
    const off=count;
    native({op:'background',value:0});
    native({op:'config',epoch:3,ads:true});
    const back=count;
    skip.style.display='block';
    document.dispatchEvent(new Event('playing'));
    return {before,after,off,back,count};
  });
  assert.deepEqual(result,{before:0,after:1,off:1,back:1,count:2});
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const asset=file=>path.join(__dirname,'../app/src/main/assets/mobile',file);
let browser;
test.before(async()=>{
  browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,
    args:['--no-first-run','--disable-background-networking']});
});
test.after(async()=>{await browser?.close();});

async function setup(t,{loop=false}={}){
  const p=await browser.newPage({viewport:{width:412,height:835},offline:true,hasTouch:true,isMobile:true});
  p.setDefaultTimeout(6500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await p.close();assert.deepEqual(errors,[]);});
  const body='<!DOCTYPE html><html lang=en><meta name=viewport content="width=device-width, initial-scale=1">'+
    '<style>body{margin:0}#player-shorts-container{position:fixed;inset:0}#carousel-player-slot,shorts-video,'+
    '#movie_player,video{display:block;width:100%;height:100%} .sr{position:absolute;clip-path:inset(100%)}'+
    'ytm-engagement-panel{position:fixed;inset:40% 0 0;background:#111}textarea{display:block}[hidden]{display:none!important}</style>'+
    '<div id="player-shorts-container"><div id="carousel-player-slot"><shorts-video><div id="movie_player">'+
    '<video muted style="transform:translateY(-100vh)"></video></div></shorts-video></div>'+
    '<div role="dialog" style="height:0"></div>'+
    '<button hidden class="ytShortsCarouselShortsA11yNavButton" aria-label="Next video"></button>'+
    '<button disabled class="ytShortsCarouselShortsA11yNavButton" aria-label="Next video"></button>'+
    '<button class="ytShortsCarouselShortsA11yNavButton" aria-label="Previous video"></button>'+
    '<button class="sr ytShortsCarouselShortsA11yNavButton" aria-label="Next video" id="next"></button></div>'+
    '<button aria-label="Next video" id="unrelated"></button>'+
    '<ytm-engagement-panel hidden><h2>Comments</h2><ytm-comment-renderer>Comment</ytm-comment-renderer>'+
    '<textarea aria-label="Write a comment"></textarea></ytm-engagement-panel>';
  await p.route('**/*',route=>route.fulfill({contentType:'text/html',body}));
  await p.goto('https://m.youtube.com/shorts/abcdefghijk');
  await p.addStyleTag({path:asset('shorts.css')});
  await p.evaluate(async loop=>{
    const app={watch:false,options:{uiLanguage:'en'},on(){},send(){},ready(f){f();}};
    Object.assign(window,{TubeLens:app,Ink:app,nextHits:0,wrongHits:0});
    const video=document.querySelector('video');
    Object.assign(window,{video,sheet:document.querySelector('ytm-engagement-panel')});
    document.querySelector('#next').onclick=()=>nextHits++;
    for(const button of document.querySelectorAll('button:not(#next)'))button.onclick=()=>wrongHits++;
    video.loop=loop;
    const pcm=new Uint8Array(44+11200);pcm.fill(128,44);
    const v=new DataView(pcm.buffer);
    const tag=(at,text)=>pcm.set(new TextEncoder().encode(text),at);
    tag(0,'RIFF');v.setUint32(4,pcm.length-8,true);tag(8,'WAVEfmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);
    v.setUint16(34,8,true);tag(36,'data');v.setUint32(40,pcm.length-44,true);
    const ready=new Promise((resolve,reject)=>{
      video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('media error'));
    });
    video.src=URL.createObjectURL(new Blob([pcm],{type:'audio/wav'}));
    await ready;
  },loop);
  for(const name of ['player-labels.js','shorts.js','reel-seek.js'])await p.addScriptTag({path:asset(name)});
  await p.locator('#tl-shorts-auto').waitFor();
  return p;
}
function waitEnded(p){
  return p.waitForFunction(()=>video.ended);
}
function waitForNativeWindow(p){
  // Wait past TubeLens's native-first grace period to catch late clicks.
  return p.waitForTimeout(550);
}

test('off by default, then uses the mobile carousel Next exactly once on natural completion',async t=>{
  const p=await setup(t);
  const toggle=p.locator('#tl-shorts-auto');
  assert.equal(await toggle.getAttribute('aria-pressed'),'false');
  await p.evaluate(()=>video.play());
  await waitEnded(p);
  await waitForNativeWindow(p);
  assert.equal(await p.evaluate(()=>nextHits),0);
  await toggle.tap();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  await p.evaluate(()=>video.play());
  await p.waitForFunction(()=>nextHits===1);
  await p.evaluate(()=>video.play());
  await waitEnded(p);
  await waitForNativeWindow(p);
  assert.deepEqual(await p.evaluate(()=>[nextHits,wrongHits]),[1,0]);
});

test('a normal media loop advances, but hiding the comments sheet does not replay a blocked completion',async t=>{
  const p=await setup(t,{loop:true});
  const toggle=p.locator('#tl-shorts-auto');
  await toggle.tap();
  await p.evaluate(()=>{
    sheet.hidden=false;
    sheet.querySelector('textarea').focus();
    video.addEventListener('timeupdate',()=>{if(video.currentTime>1)window.sawEnd=true;});
    video.play();
  });
  await toggle.waitFor({state:'hidden'});
  await p.waitForFunction(()=>window.sawEnd&&video.currentTime<.3);
  assert.equal(await p.evaluate(()=>nextHits),0);
  await p.evaluate(()=>{sheet.hidden=true;});
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>nextHits),0);
  await p.waitForFunction(()=>nextHits===1);
  assert.equal(await p.evaluate(()=>video.loop),true);
});

test('reaching the end through the scrubber or native seeking does not advance',async t=>{
  const p=await setup(t);
  await p.locator('#tl-shorts-auto').tap();
  await p.evaluate(()=>video.play());
  const scrub=p.locator('#tl-reel-seek');
  await scrub.waitFor();
  await scrub.tap({position:{x:411,y:12}});
  await waitEnded(p);
  await waitForNativeWindow(p);
  assert.equal(await p.evaluate(()=>nextHits),0);
  await p.evaluate(async()=>{
    await video.play();
    video.currentTime=video.duration;
  });
  await waitEnded(p);
  await waitForNativeWindow(p);
  assert.equal(await p.evaluate(()=>nextHits),0);
});

test('native navigation wins the grace period and opt-in follows only the Shorts session',async t=>{
  const p=await setup(t);
  const toggle=p.locator('#tl-shorts-auto');
  await toggle.tap();
  await p.evaluate(()=>{
    video.addEventListener('ended',()=>{
      setTimeout(()=>{
        document.dispatchEvent(new Event('yt-navigate-start'));
        history.replaceState({},'','/shorts/abcdefghij2');
        document.dispatchEvent(new Event('yt-navigate-finish'));
      },100);
    },{once:true});
    video.play();
  });
  await p.waitForURL('**/shorts/abcdefghij2');
  await waitForNativeWindow(p);
  assert.equal(await p.evaluate(()=>nextHits),0);
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  await p.evaluate(()=>{
    history.replaceState({},'','/feed');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await toggle.waitFor({state:'detached'});
  await p.evaluate(()=>{
    history.replaceState({},'','/shorts/abcdefghij3');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
});

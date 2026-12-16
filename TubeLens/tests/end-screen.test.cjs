const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');

const asset=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{
  browser=await chromium.launch({executablePath:process.env.TL_BROWSER||undefined,
    args:['--no-first-run','--disable-background-networking']});
});
test.after(async()=>await browser?.close());

async function setup(t,{width=860,height=412,tablet=false,live=false}={}){
  const page=await browser.newPage({offline:true,isMobile:true,hasTouch:true,
    viewport:{width,height}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`
    <!doctype html><html lang="ko"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>ytd-watch-flexy,ytd-watch-metadata,ytd-comments{display:block}</style>
    <ytd-watch-flexy><div id="columns"><div id="primary"><div id="primary-inner">
    <div id="player-container-outer"><div id="movie_player"><div class="html5-video-container">
    <video class="html5-main-video" style="background:red"></video></div>
    <div class="ytp-autonav-endscreen" style="position:absolute;top:40%;left:70%" hidden>
    <button id="up-next">Next video</button></div></div></div>
    <div id="below"><div id="above-the-fold"><ytd-watch-metadata><h1>Test</h1></ytd-watch-metadata></div>
    <ytd-comments id="comments">Comments</ytd-comments></div></div></div>
    <div id="secondary"><ytd-live-chat-frame id="chat"></ytd-live-chat-frame></div>
    </div></ytd-watch-flexy></html>`}));
  await page.goto('https://www.youtube.com/watch?v=abcdefghij1');
  await page.evaluate(live=>{
    const handlers=[];
    window.commands=[];
    window.native=message=>handlers.forEach(handler=>handler(message));
    window.browser={runtime:{connectNative:()=>({onMessage:{addListener:fn=>handlers.push(fn)},postMessage:m=>commands.push(m)})}};
    const state=()=>({enabled:false,tracks:[]});
    window.Captions={create:()=>({state,update:state})};
    window.TubeLensTranslate={bind(){}};
    document.querySelector('#movie_player').wrappedJSObject={getVideoData:()=>({isLive:live})};
    Object.defineProperty(document.querySelector('video'),'duration',{value:60});
  },live);
  for(const file of ['mobile.css','manual.css','tablet.css','player-gestures.css'])await page.addStyleTag({path:asset(file)});
  for(const file of ['common.js','player-labels.js','gestures.js','quality.js','adjacent.js','player-gestures.js','controls.js','watch.js'])await page.addScriptTag({path:asset(file)});
  await page.evaluate(tablet=>native({op:'init',tablet,dark:true}),tablet);
  await page.locator('#tubelens-controls').waitFor();
  return page;
}

test('watch transport uses adjacent videos, and consecutive taps seek with the saved interval',async t=>{
  const page=await setup(t,{width:1280,height:800,tablet:true});
  await page.evaluate(()=>{
    const v=document.querySelector('video');
    Object.defineProperty(v,'currentTime',{value:20,writable:true});
    const a=document.createElement('a');
    a.href='/watch?v=abcdefghij2';a.className='ytp-next-button';
    document.querySelector('#movie_player').append(a);
    document.dispatchEvent(new Event('yt-page-data-updated'));
    native({op:'init',tablet:true,dark:true,seekSeconds:5});
    native({op:'full',value:1});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  assert.ok(await button('이전 영상').isDisabled());
  await button('다음 영상').tap();
  assert.ok(await page.evaluate(()=>commands.some(m=>m.kind==='route'&&m.keepFull&&m.url.endsWith('v=abcdefghij2'))));
  const tap=x=>page.touchscreen.tap(x,210);
  const time=()=>page.locator('video').evaluate(v=>v.currentTime);
  await tap(1010);await tap(1010);await tap(1010);
  assert.equal(await time(),30);
  await tap(640);
  await button('재생 설정').tap();
  await button('두 번 탭 이동 시간').tap();
  assert.equal(await button('5초').getAttribute('aria-pressed'),'true');
  await button('15초').tap();
  assert.ok(await page.evaluate(()=>commands.some(m=>m.kind==='seekInterval'&&m.seconds===15)));
  assert.equal(await button('15초').getAttribute('aria-pressed'),'true');
  await button(await page.evaluate(()=>TubeLensPlayerText.get('back'))).tap();
  await button(await page.evaluate(()=>TubeLensPlayerText.get('close'))).tap();
  await tap(200);await tap(200);
  assert.equal(await time(),15);
  await tap(200);await tap(200);
  assert.equal(await time(),0);
  await page.waitForTimeout(370);
  assert.equal(await page.locator('#tubelens-rail').isVisible(),false);
});

for(const [device,options] of [['phone',{}],['tablet',{width:1280,height:800,tablet:true}]]){
  test(device+' fullscreen rail follows the seek controls opened by a tap',async t=>{
    const page=await setup(t,options);
    const native=page.locator('#fixed-side-menu');
    const custom=page.locator('#tubelens-rail');
    const full=value=>page.evaluate(value=>window.native({op:'full',value}),value);
    const tap=()=>page.touchscreen.tap(Math.round(page.viewportSize().width/2),85);
    const wait=open=>page.waitForFunction(open=>{
      const rail=document.getElementById('fixed-side-menu'),button=rail.querySelector('button');
      const b=button.getBoundingClientRect();
      return getComputedStyle(rail).opacity===(open?'1':'0')&&
        (open?button.contains(document.elementFromPoint(b.x+12,b.y+12)):b.left>=innerWidth)&&
        !document.getElementById('tubelens-rail').getClientRects().length;
    },open);
    assert.equal(await custom.isVisible(),device==='tablet');
    await full(true);
    // Model the original YouTube menu observed on the tablet, mounted after fullscreen.
    await page.evaluate(()=>{
      const rail=document.createElement('div');
      rail.id='fixed-side-menu';
      rail.style.cssText='position:fixed;right:0;top:56px;width:80px';
      rail.innerHTML='<yt-side-rail-view-model class="ytSideRailViewModelHost"><div class="ytSideRailViewModelTablist"><button style="width:48px;height:48px">댓글</button></div></yt-side-rail-view-model>';
      rail.querySelector('button').onclick=()=>window.clicked=true;
      document.querySelector('ytd-watch-flexy').append(rail);
    });
    await wait(false);
    await tap();await wait(true);
    await native.locator('button').tap();
    assert.equal(await page.evaluate(()=>window.clicked),true);
    await tap();await wait(false);
    await tap();await wait(true);
    await page.evaluate(()=>window.native({op:'show',value:0}));
    await wait(false);
    await page.evaluate(()=>window.native({op:'show',value:1}));
    await full(false);
    assert.equal(await custom.isVisible(),device==='tablet');
    assert.equal(await native.evaluate(el=>getComputedStyle(el).translate),'none');
  });
}

test('the black player backdrop applies to the ended frame and clears for replay and autoplay',async t=>{
  const page=await setup(t);
  const video=page.locator('video.html5-main-video');
  const player=page.locator('#movie_player');
  const upNext=page.locator('.ytp-autonav-endscreen');
  const media=async(ended,event)=>video.evaluate((node,[ended,event])=>{
    Object.defineProperty(node,'ended',{value:ended,configurable:true});
    node.dispatchEvent(new Event(event));
  },[ended,event]);
  const opacity=locator=>locator.evaluate(node=>getComputedStyle(node).opacity);

  assert.equal(await opacity(video),'1');
  await upNext.evaluate(node=>{node.hidden=false});
  await media(true,'ended');
  assert.equal(await opacity(video),'0');
  assert.equal(await player.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(0, 0, 0)');
  assert.equal(await upNext.isVisible(),true);
  assert.equal(await opacity(upNext),'1');
  await upNext.locator('button').evaluate(node=>node.onclick=()=>node.dataset.clicked='true');
  await upNext.getByRole('button').tap();
  assert.equal(await upNext.getByRole('button').getAttribute('data-clicked'),'true');
  assert.equal(await page.locator('#tubelens-controls .tubelens-play').isVisible(),true);
  await media(false,'seeked');
  assert.equal(await opacity(video),'1');
  await media(true,'ended');
  await media(false,'loadstart');
  assert.equal(await opacity(video),'1');
  await media(true,'ended');
  await video.evaluate(old=>{
    const next=document.createElement('video');
    next.className=old.className;
    old.replaceWith(next);
    next.dispatchEvent(new Event('loadedmetadata'));
  });
  assert.equal(await opacity(video),'1');
});

test('tablet grid receives center taps after repeated fullscreen transitions and routes once',async t=>{
  const p=await setup(t,{width:1280,height:800,tablet:true});
  await p.evaluate(()=>{
    for(let i=0;i<12;i++)native({op:'full',value:i%2});
    const movie=document.getElementById('movie_player');
    const link=document.createElement('a');
    link.href='/watch?v=abcdefghij2';
    link.className='ytp-videowall-still';
    link.textContent='Grid recommendation';
    link.style.cssText='position:absolute;inset:42% 40%;z-index:10;display:block';
    movie.append(link);
    const v=movie.querySelector('video');
    Object.defineProperty(v,'ended',{value:true,configurable:true});
    v.dispatchEvent(new Event('ended'));
  });
  assert.equal(await p.locator('#tubelens-rail').isVisible(),false);
  assert.equal(await p.locator('#above-the-fold').isVisible(),false);
  assert.equal(await p.locator('.tubelens-countdown').isVisible(),true);
  assert.equal(await p.locator('.tubelens-strike').isVisible(),false);
  assert.equal(await p.locator('.tubelens-play').isVisible(),false);
  await p.getByRole('button',{name:'자동 재생 취소'}).tap();
  await p.touchscreen.tap(640,400);
  assert.equal(await p.locator('.tubelens-countdown').isVisible(),false);
  const routes=await p.evaluate(()=>commands.filter(m=>m.kind==='route'));
  assert.equal(routes.length,1);
  assert.equal(routes[0].keepFull,true);
  assert.ok(routes[0].url.endsWith('v=abcdefghij2'));
  await p.evaluate(()=>native({op:'full',value:0}));
  assert.equal(await p.locator('#tubelens-rail').isVisible(),true);
  assert.equal(await p.locator('#above-the-fold').isVisible(),true);
});

test('end screen without native timer offers cancellation and advances once on replay',async t=>{
  const p=await setup(t,{width:1280,height:800,tablet:true});
  await p.evaluate(()=>{
    const movie=document.getElementById('movie_player');
    movie.insertAdjacentHTML('beforeend','<a class="ytp-videowall-still" href="/watch?v=abcdefghij1">Same</a><a class="ytp-videowall-still" href="/watch?v=abcdefghij3">Next</a>');
    const v=movie.querySelector('video');
    Object.defineProperty(v,'ended',{value:true,writable:true});
    v.dispatchEvent(new Event('ended'));
  });
  await p.getByRole('button',{name:'자동 재생 취소'}).tap();
  assert.equal(await p.locator('.tubelens-countdown').isVisible(),false);
  await p.evaluate(()=>{
    const v=document.querySelector('video');
    v.ended=false;v.dispatchEvent(new Event('playing'));
    v.ended=true;v.dispatchEvent(new Event('ended'));
    v.dispatchEvent(new Event('ended'));
  });
  await p.waitForFunction(()=>commands.some(m=>m.kind==='route'),null,{timeout:10500});
  const urls=await p.evaluate(()=>commands.filter(m=>m.kind==='route').map(m=>m.url));
  assert.deepEqual(urls,['https://www.youtube.com/watch?v=abcdefghij3']);
});

for(const options of [{width:360,height:740},{width:640,height:340},{width:1280,height:800,tablet:true}]){
  test('preview fits the player and plays the displayed video even after reorder at '+options.width,async t=>{
    const page=await setup(t,options);
    await page.evaluate(()=>{
      const movie=document.getElementById('movie_player');
      movie.insertAdjacentHTML('beforeend','<a class="ytp-next-button" href="/watch?v=abcdefghij2"></a>');
      document.querySelector('#secondary').insertAdjacentHTML('beforeend',
        '<div id="related"><ytd-compact-video-renderer><a id="video-title" href="/watch?v=abcdefghij2">First &amp; second</a><div id="byline">Creator</div></ytd-compact-video-renderer></div>');
      const v=movie.querySelector('video');
      Object.defineProperty(v,'ended',{value:true,configurable:true});
      v.dispatchEvent(new Event('ended'));
    });
    const preview=page.locator('.tubelens-countdown');
    await preview.waitFor();
    assert.equal(await preview.locator('.tl-next-title').textContent(),'First & second');
    assert.equal(await preview.locator('.tl-next-channel').textContent(),'Creator');
    assert.match(await preview.locator('img').getAttribute('src'),/\/abcdefghij2\//);
    const contained=await preview.evaluate(box=>{
      const b=box.getBoundingClientRect();
      return [...box.querySelectorAll('.tl-next-title,.tl-next-channel,.tl-next-cover,.tl-next-time,button')].every(el=>{
        const r=el.getBoundingClientRect();
        return r.width>0&&r.height>0&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
      });
    });
    assert.ok(contained);
    await page.locator('.ytp-next-button').evaluate(el=>el.href='/watch?v=abcdefghij3');
    await page.getByRole('button',{name:'지금 재생'}).tap();
    assert.deepEqual(await page.evaluate(()=>commands.filter(m=>m.kind==='route').map(m=>m.url)),['https://www.youtube.com/watch?v=abcdefghij2']);
    assert.equal(await preview.isVisible(),false);
  });
}

test('missing creator is filled only for the pinned preview, without credentials',async t=>{
  const p=await setup(t,{width:375,height:800});
  await p.evaluate(()=>{
    window.requests=[];
    window.fetch=async(url,options)=>{
      requests.push({id:new URL(url).searchParams.get('url'),credentials:options.credentials,referrer:options.referrerPolicy});
      return {ok:true,json:async()=>({title:'Other title',author_name:'Channel name'})};
    };
    const movie=document.querySelector('#movie_player');
    movie.insertAdjacentHTML('beforeend','<a class="ytp-videowall-still" href="/watch?v=abcdefghij2"><span class="ytp-videowall-still-info-title">Shown title</span></a>');
    const v=movie.querySelector('video');
    Object.defineProperty(v,'ended',{value:true,configurable:true});
    v.dispatchEvent(new Event('ended'));
  });
  await p.getByText('Channel name',{exact:true}).waitFor();
  assert.equal(await p.locator('.tl-next-title').textContent(),'Shown title');
  assert.deepEqual(await p.evaluate(()=>requests),[{id:'https://www.youtube.com/watch?v=abcdefghij2',credentials:'omit',referrer:'no-referrer'}]);
  await p.getByRole('button',{name:'자동 재생 취소'}).tap();
  assert.equal(await p.locator('.tubelens-countdown').isVisible(),false);
});

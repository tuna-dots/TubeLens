// Offline fixtures mirror m.youtube's moving carousel slot and independently
// mounted comment dialog. No watch history, signed-in account or model required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const asset=file=>path.join(__dirname,'../app/src/main/assets/mobile',file);
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,
  args:['--no-first-run','--disable-background-networking']})});
test.after(async()=>{await browser?.close()});

async function setup(t,{width=412,height=835,tablet=false,motion=false,url='/shorts/abcdefghijk'}={}){
  const p=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true,isMobile:true,
    reducedMotion:motion?'no-preference':'reduce'});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
  const body='<!doctype html><html lang=ko><meta name=viewport content="width=device-width,initial-scale=1">'+
    '<style>body{margin:0}#player-shorts-container{position:fixed;inset:0;z-index:4}'+
    '#carousel-player-slot,shorts-video,.video-wrapper,.layer,#movie_player,.html5-video-container{display:block;position:relative;width:100%;height:100%}'+
    '#carousel-items{height:100%;transform:translateY(-1670px)}#carousel-player-slot{transform:translateY(1670px)}'+
    'video{position:absolute}ytm-engagement-panel{position:fixed;left:10%;top:20%;width:80vw;height:70vh;z-index:4;background:white}'+
    'ytm-engagement-panel-section-list-renderer,.engagement-panel-section-list-background,.engagement-panel-container{display:flex;flex-direction:column;height:100%}'+
    'ytw-scrim{position:fixed;inset:0;background:#0007}h2{height:60px;margin:0;flex:none}'+
    '.engagement-panel-content-wrapper{overflow:auto;flex:1}ytm-comment-renderer{display:block}.filler{height:1300px}'+
    '.engagement-panel-container{transform:translateY(0)}[hidden]{display:none!important}</style><body>'+
    '<ytm-mobile-topbar-renderer>YouTube</ytm-mobile-topbar-renderer><div id="player-shorts-container"><div id="carousel-items"><div id="carousel-player-slot">'+
    '<shorts-video id="shorts-video"><div class="video-wrapper"><div class="layer video-playback"><div id="movie_player">'+
    '<div class="html5-video-container"><video style="left:-29px;top:0;width:470px;height:835px;object-fit:cover"></video></div>'+
    '</div></div><div class="ytReelPlayerOverlayViewModelMetadataContainer">Metadata</div></div></shorts-video>'+
    '</div></div></div><ytm-app><panel-container></panel-container></ytm-app>'+
    '<div id="tubelens-subtitle"><div>번역 자막 예시</div></div></body></html>';
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body}));
  await p.goto('https://m.youtube.com'+url);
  for(const n of ['mobile.css','manual.css','tablet.css','shorts.css'])await p.addStyleTag({path:asset(n)});
  await p.evaluate(()=>{
    const handlers=[];
    window.commands=[];
    window.native=m=>handlers.forEach(f=>f(m));
    window.browser={runtime:{connectNative:()=>({onMessage:{addListener:f=>handlers.push(f)},postMessage:m=>commands.push(m)})}};
    window.video=document.querySelector('video');
    window.openSheet=(type='comments')=>{
      let panel=document.createElement('ytm-engagement-panel');panel.className='is-shorts-style';
      panel.innerHTML='<ytm-engagement-panel-section-list-renderer><ytw-scrim></ytw-scrim>'+
        '<div class="engagement-panel-section-list-background"><div class="engagement-panel-container">'+
        '<div class="engagement-panel-section-list-header"><h2 class="engagement-panel-section-list-header-title">'+(type==='description'?'설명':type==='replies'?'답글':'댓글')+'</h2>'+
        '<ytm-button-renderer class="close-button"><button aria-label="닫기">X</button></ytm-button-renderer></div>'+
        '<div class="engagement-panel-content-wrapper">'+
        (type==='description'?'<ytm-structured-description-content-renderer></ytm-structured-description-content-renderer>':
          type==='empty'?'':'<ytm-comments-header-renderer></ytm-comments-header-renderer><ytm-comment-renderer>'+
            '<button><span class="YtmCommentRendererTitle">Author</span><p class="YtmCommentRendererText">The newest comment</p></button>'+
            '</ytm-comment-renderer><div class="filler"></div>')+
        '</div></div></div></ytm-engagement-panel-section-list-renderer>';
      panel.querySelector('.close-button button').onclick=()=>panel.remove();
      document.querySelector('panel-container').append(panel);
      window.sheet=panel;
    };
  });
  for(const n of ['common.js','shorts.js'])await p.addScriptTag({path:asset(n)});
  await p.evaluate(tablet=>native({op:'init',tablet,textScale:1,dark:true}),tablet);
  return p;
}

test('Shorts puts each reply count on its own collapsed button without changing the click target',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>{
    native({op:'config',on:false,uiLanguage:'ko'});
    openSheet();
    const row=n=>'<ytm-comment-thread-renderer><ytm-comment-renderer><div class="YtmCommentRendererDetails">'+
      '<div class="YtmCommentRendererIcons"><span class="YtmCommentRendererCount">990</span></div>'+
      '<div class="YtmCommentRendererIcons"></div><div class="YtmCommentRendererIcons">'+
      '<span class="YtmCommentRendererCount replies">'+n+'</span></div></div></ytm-comment-renderer>'+
      '<ytm-comment-replies-renderer><ytm-continuation-item-renderer><ytm-button-renderer class="YtmContinuationItemRendererButton">'+
      '<button aria-label="답글 더보기"><div class="ytSpecButtonShapeNextButtonTextContent"><span role="text">답글 더보기</span></div></button>'+
      '</ytm-button-renderer></ytm-continuation-item-renderer></ytm-comment-replies-renderer></ytm-comment-thread-renderer>';
    const body=sheet.querySelector('.engagement-panel-content-wrapper');
    body.innerHTML=row(34)+row(1)+row('')+row('1K');
    window.firstButton=body.querySelector('button');
    firstButton.onclick=()=>{window.clicked=true};
    window.addRow=()=>body.insertAdjacentHTML('beforeend',row(88));
  });
  await p.waitForSelector('button[aria-label="답글 34개"]');
  const buttons=p.locator('.YtmContinuationItemRendererButton button');
  assert.deepEqual(await buttons.allTextContents(),['답글 34개','답글 1개','답글 더보기','답글 더보기']);
  await p.evaluate(()=>{firstButton.click();addRow();sheet.querySelector('.replies').firstChild.data='23';});
  await p.waitForSelector('button[aria-label="답글 23개"]');
  assert.equal(await p.evaluate(()=>window.clicked),true);
  assert.equal(await buttons.last().textContent(),'답글 88개');
  await p.evaluate(()=>firstButton.setAttribute('aria-expanded','true'));
  assert.equal(await buttons.first().textContent(),'답글 더보기');
  await p.evaluate(()=>firstButton.removeAttribute('aria-expanded'));
  assert.equal(await buttons.first().textContent(),'답글 23개');
  await p.evaluate(()=>{sheet.querySelector('.replies').remove();});
  assert.equal(await buttons.first().textContent(),'답글 더보기');
  await p.evaluate(()=>native({op:'config',uiLanguage:'en'}));
  assert.equal(await buttons.nth(1).textContent(),'1 reply');
  assert.equal(await buttons.last().textContent(),'88 replies');
});

const oldShort='abcdefghij1';
const newShort='abcdefghij2';
const oldComment='The newest comment';
const newComment='A comment for the incoming Short';
const translateRequests=p=>p.evaluate(()=>commands.filter(m=>m.kind==='translate').map(({video,items})=>({video,items})));

async function translatingShorts(t,url='/shorts/'+oldShort){
  const p=await setup(t,{url});
  for(const name of ['track.js','translate.js'])await p.addScriptTag({path:asset(name)});
  await p.evaluate(()=>{
    TubeLensTranslate.bind({state:()=>({enabled:false,tracks:[],selected:''})});
    native({op:'config',on:true,comments:true,captions:false,epoch:1});
    openSheet();
    window.commentBody=sheet.querySelector('.engagement-panel-content-wrapper');
    window.replaceComments=text=>{
      commentBody.innerHTML='<ytm-comments-header-renderer></ytm-comments-header-renderer>'+
        '<ytm-comment-thread-renderer><ytm-comment-view-model style="display:block">'+
        '<span class="yt-core-attributed-string" role="text"></span>'+
        '</ytm-comment-view-model></ytm-comment-thread-renderer>';
      commentBody.querySelector('[role=text]').textContent=text;
    };
  });
  return p;
}

test('Shorts translates the visible aria-hidden body inside the labelled button only',async t=>{
  const p=await translatingShorts(t);
  await p.evaluate(()=>{
    const row=text=>'<ytm-comment-renderer><button class="YtmCommentRendererContent" aria-label="Author and actions">'+
      '<p aria-hidden="true" class="YtmCommentRendererText"><span class="ytAttributedStringHost" role="text">'+text+'</span></p>'+
      '</button></ytm-comment-renderer>';
    commentBody.innerHTML=row('First visible body')+
      '<div aria-hidden="true">'+row('Hidden ancestor')+'</div>'+
      '<div inert>'+row('Inert row')+'</div>'+
      row('Zero opacity').replace('<p ','<p style="opacity:0" ')+
      row('Hidden body').replace('<p ','<p hidden ')+
      row('Draft').replace('<p ','<p contenteditable="true" ');
  });
  await p.waitForFunction(()=>commands.some(m=>m.kind==='translate'));
  assert.deepEqual(await translateRequests(p),[{video:oldShort,items:['First visible body']}]);
  await p.evaluate(()=>{
    const req=commands.find(m=>m.kind==='translate');
    native({op:'result',batch:req.batch,epoch:req.epoch,wait:0,items:['보이는 댓글']});
  });
  await p.locator('.tubelens-result').waitFor();
  assert.equal(await p.locator('.tubelens-result').textContent(),'보이는 댓글');
});

test('Shorts comment translation uses the path video ID when a different v query is present',async t=>{
  const p=await translatingShorts(t,`/shorts/${oldShort}?v=${newShort}`);
  await p.waitForFunction(()=>commands.some(m=>m.kind==='translate'));
  assert.deepEqual(await translateRequests(p),[{video:oldShort,items:[oldComment]}]);
});

for(const {before,signal} of [
  {before:true,signal:'shortChanged'},
  {before:false,signal:'shortChanged'},
  {before:false,signal:'yt-page-data-updated'},
])test(`Shorts translation accepts an in-place body replacement ${before?'before':'after'} ${signal}`,async t=>{
  const p=await translatingShorts(t);
  await p.waitForFunction(()=>commands.some(m=>m.kind==='translate'));
  assert.deepEqual(await translateRequests(p),[{video:oldShort,items:[oldComment]}]);
  await p.evaluate(()=>document.dispatchEvent(new Event('yt-navigate-start')));
  if(before){
    await p.evaluate(text=>replaceComments(text),newComment);
    await p.waitForTimeout(900);
    assert.deepEqual(await translateRequests(p),[{video:oldShort,items:[oldComment]}]);
  }
  await p.evaluate(({id,signal})=>{
    history.pushState(null,'','/shorts/'+id);
    if(signal==='shortChanged')native({op:'shortChanged',value:1});
    else document.dispatchEvent(new Event(signal));
  },{id:newShort,signal});
  if(!before){
    await p.waitForTimeout(900);
    assert.deepEqual(await translateRequests(p),[{video:oldShort,items:[oldComment]}]);
    await p.evaluate(text=>replaceComments(text),newComment);
  }
  await p.waitForFunction(()=>commands.filter(m=>m.kind==='translate').length>=2);
  assert.deepEqual(await translateRequests(p),[
    {video:oldShort,items:[oldComment]},
    {video:newShort,items:[newComment]},
  ]);
  assert.equal(await p.evaluate(()=>sheet.isConnected&&commentBody.isConnected&&sheet.contains(commentBody)),true);
  await p.evaluate(()=>{
    const request=commands.filter(m=>m.kind==='translate').at(-1);
    native({op:'result',batch:request.batch,epoch:request.epoch,wait:0,items:['Translated incoming comment']});
  });
  await p.locator('.tubelens-result').waitFor();
  assert.equal(await p.locator('.tubelens-result').textContent(),'Translated incoming comment');
});

const box=(p,selector)=>p.locator(selector).boundingBox();
async function waitMode(p,mode){
  await p.waitForFunction(m=>(document.documentElement.dataset.tlShorts||'')===m,mode);
}
async function boundaries(p,side){
  await waitMode(p,side?'side':'bottom');
  await p.waitForFunction(s=>{
    if(sheet.getAnimations().some(a=>a.playState==='running'||a.pending))return false;
    const rect=q=>document.querySelector(q)?.getBoundingClientRect();
    const panel=rect('[data-tl-discussion] .engagement-panel-container'),v=rect('video');
    return panel&&v&&(s?v.right:v.bottom)===Math.floor(s?panel.left:panel.top)&&
      (s?panel.right<=innerWidth+1:panel.bottom<=innerHeight+1);
  },side);
  const [video,panel,sub]=await p.evaluate(()=>['video','[data-tl-discussion] .engagement-panel-container','#tubelens-subtitle']
    .map(q=>document.querySelector(q).getBoundingClientRect().toJSON()));
  const {width,height}=p.viewportSize();
  assert.equal(video.x,0);assert.equal(video.y,0);
  assert.ok(Math.abs(sub.x+sub.width/2-video.width/2)<1&&sub.y+sub.height<=video.height);
  assert.ok(await p.evaluate(()=>getComputedStyle(video).objectFit==='contain'));
  assert.equal((await p.locator('.ytReelPlayerOverlayViewModelMetadataContainer').isVisible()),false);
  if(side){
    assert.equal(video.height,height);assert.equal(panel.height,height);
    assert.ok(panel.width<=width*.48+1&&panel.width>=Math.min(309,width*.48));
    assert.ok(video.x+video.width<=panel.x+.1);
  }else{
    assert.equal(video.width,width);assert.equal(panel.width,width);
    assert.ok(Math.abs(video.height-height*.44)<1.1&&video.y+video.height<=panel.y+.1);
  }
  assert.ok(await p.evaluate(()=>{
    const r=video.getBoundingClientRect(),c=sheet.getBoundingClientRect();
    return !!document.elementFromPoint(r.width/2,r.height/2)?.closest('shorts-video')&&
      sheet.contains(document.elementFromPoint(c.left+c.width/2,c.top+c.height*.5));
  }));
}
test('phone reduces the live video and follows sheet drags without replacing playback',async t=>{
  const p=await setup(t,{motion:true});
  const old=await box(p,'video');
  await p.evaluate(()=>openSheet());
  await boundaries(p,false);
  const before=await box(p,'video');
  await p.evaluate(()=>{sheet.querySelector('.engagement-panel-container').style.transform='translateY(125px)'});
  await p.waitForFunction(h=>Math.abs(video.clientHeight-h-125)<=1,before.height);
  await p.evaluate(()=>{sheet.querySelector('.engagement-panel-container').style.transform='translateY(0)'});
  await boundaries(p,false);
  await p.evaluate(()=>sheet.remove());await waitMode(p,'');
  assert.deepEqual(await box(p,'video'),old);
  assert.ok(await p.evaluate(()=>document.querySelector('video')===video&&getComputedStyle(video).objectFit==='cover'&&
    !document.querySelector('[data-tl-reel]')&&!document.documentElement.style.getPropertyValue('--tl-reel-h')));
  assert.ok(await p.locator('.ytReelPlayerOverlayViewModelMetadataContainer').isVisible());
});
test('tablet keeps the full video height on the left and scrolls comments independently',async t=>{
  const p=await setup(t,{width:1333,height:776,tablet:true,motion:true});
  await p.evaluate(()=>openSheet());await boundaries(p,true);
  const before=await box(p,'video');
  assert.equal(await p.evaluate(()=>{const list=sheet.querySelector('.engagement-panel-content-wrapper');list.scrollTop=230;return list.scrollTop}),230);
  assert.deepEqual(await box(p,'video'),before);
  await p.setViewportSize({width:800,height:1230});await boundaries(p,true);
  await p.setViewportSize({width:500,height:660});await boundaries(p,false);
  await p.setViewportSize({width:1333,height:776});await boundaries(p,true);
  assert.equal(await p.evaluate(()=>document.querySelector('#carousel-player-slot').style.transform),'');
});
test('a phone in landscape keeps the lower sheet, including after a keyboard resize',async t=>{
  const p=await setup(t,{width:870,height:412});
  await p.evaluate(()=>openSheet('empty'));await boundaries(p,false);
  await p.setViewportSize({width:412,height:490});await boundaries(p,false);
});
test('Android Back uses the site close button, leaving the same Short and its controls in place',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>openSheet());await boundaries(p,false);
  assert.ok(await p.locator('ytm-mobile-topbar-renderer').isHidden());
  await p.evaluate(()=>native({op:'dismissShorts'}));await waitMode(p,'');
  assert.ok(await p.locator('ytm-mobile-topbar-renderer').isVisible());
  assert.equal(await p.locator('ytm-engagement-panel').count(),0);
  assert.deepEqual(await p.evaluate(()=>commands.filter(m=>m.kind==='shortsComments').map(m=>m.open)),[true,false]);
  assert.ok(await p.evaluate(()=>document.querySelector('video')===video&&location.pathname==='/shorts/abcdefghijk'));
  await p.evaluate(()=>{openSheet('description');native({op:'dismissShorts'})});
  assert.equal(await p.locator('ytm-engagement-panel').count(),1);
});
test('ignore descriptions, restore on hide, reuse the panel, honor navigation and replies',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>openSheet('description'));
  await p.waitForTimeout(80);
  assert.equal(await p.locator('[data-tl-discussion]').count(),0);
  await p.evaluate(()=>{sheet.remove();openSheet('replies')});
  await boundaries(p,false);
  await p.evaluate(()=>{sheet.hidden=true});await waitMode(p,'');
  await p.evaluate(()=>{sheet.hidden=false});await boundaries(p,false);
  await p.evaluate(()=>{history.pushState({},'','/feed/you');document.dispatchEvent(new Event('yt-navigate-finish'))});
  await waitMode(p,'');
  await p.evaluate(()=>{history.pushState({},'','/shorts/abcdefghij2');document.dispatchEvent(new Event('yt-navigate-finish'))});
  await boundaries(p,false);
  await p.evaluate(()=>{sheet.remove();openSheet('empty')});
  await boundaries(p,false);
});
test('translation on mobile Shorts targets only the visible comment text and preserves the author',async t=>{
  const p=await setup(t);
  await p.evaluate(()=>openSheet());await boundaries(p,false);
  for(const n of ['track.js','captions.js','translate.js'])await p.addScriptTag({path:asset(n)});
  await p.evaluate(()=>{
    TubeLensTranslate.bind({state:()=>({enabled:false,tracks:[]})});
    native({op:'config',comments:true,captions:false,on:true,dual:true,epoch:1});
  });
  await p.waitForFunction(()=>commands.some(m=>m.kind==='translate'));
  assert.deepEqual(await p.evaluate(()=>commands.find(m=>m.kind==='translate').items),['The newest comment']);
  await p.evaluate(()=>{
    const m=commands.find(m=>m.kind==='translate');native({op:'result',batch:m.batch,epoch:1,items:['최신 댓글']});
  });
  await p.locator('.tubelens-result').waitFor();
  assert.ok(await p.evaluate(()=>document.querySelector('.tubelens-result').nextElementSibling.matches('.YtmCommentRendererText[data-tubelens-source=secondary]')));
  await p.evaluate(()=>sheet.remove());await waitMode(p,'');
});

async function carryFixture(t,tablet=false){
  const p=await setup(t,tablet?{width:1333,height:776,tablet,motion:true}:{motion:true});
  await p.evaluate(()=>{
    window.opens=[];
    window.slot=document.querySelector('#carousel-player-slot');
    window.addAction=(id,disabled=false)=>{
      const rail=document.createElement('reel-action-bar-view-model');
      rail.innerHTML='<button aria-label="공유"></button><button aria-label="댓글 120개"></button>';
      rail.lastElementChild.disabled=disabled;
      rail.onclick=e=>{
        if(e.target!==rail.lastElementChild)throw Error('wrong button');
        opens.push(id);openSheet();
        sheet.querySelector('p').textContent='Thread '+id;
      };
      document.querySelector('shorts-video').append(rail);
    };
    window.nextShort=id=>{
      document.querySelectorAll('reel-action-bar-view-model').forEach(n=>n.remove());
      history.pushState({},'','/shorts/'+id);
      native({op:'shortChanged'});
    };
    openSheet('replies');
  });
  await boundaries(p,tablet);
  return p;
}
for(const tablet of [false,true]){
  test((tablet?'tablet':'phone')+' carries the split view across a delayed Shorts action rail and stops on close',async t=>{
    const p=await carryFixture(t,tablet);
    const before=await box(p,'video');
    await p.evaluate(()=>sheet.remove());
    await p.waitForTimeout(55);
    await p.evaluate(()=>nextShort('abcdefghij2'));
    await p.waitForFunction(()=>document.documentElement.hasAttribute('data-tl-waiting'));
    assert.deepEqual(await box(p,'video'),before);
    await p.evaluate(()=>addAction('abcdefghij2'));
    await p.waitForFunction(()=>opens.length===1);
    await boundaries(p,tablet);
    assert.equal(await p.locator('[data-tl-discussion] p').textContent(),'Thread abcdefghij2');
    assert.deepEqual(await p.evaluate(()=>commands.filter(m=>m.kind==='shortsComments').map(m=>m.open)),[true]);
    await p.evaluate(()=>{sheet.querySelector('.close-button button').click();nextShort('abcdefghij3');addAction('abcdefghij3')});
    await waitMode(p,'');await p.waitForTimeout(280);
    assert.deepEqual(await p.evaluate(()=>opens),['abcdefghij2']);
  });
}
test('rapid swipes wait for the active video and never click a disabled, stale or offscreen action',async t=>{
  const p=await carryFixture(t);
  await p.evaluate(()=>{
    nextShort('abcdefghij2');sheet.remove();addAction('abcdefghij2',true);
    const other=document.createElement('reel-action-bar-view-model');
    other.innerHTML='<button aria-label="댓글"></button>';other.onclick=()=>opens.push('wrong');document.body.append(other);
  });
  await p.waitForTimeout(250);
  await p.evaluate(()=>{
    nextShort('abcdefghij3');addAction('abcdefghij3');
    document.querySelector('#movie_player').wrappedJSObject={getVideoData:()=>({video_id:'abcdefghij2'})};
  });
  await p.waitForTimeout(250);
  assert.deepEqual(await p.evaluate(()=>opens),[]);
  await p.evaluate(()=>document.querySelector('#movie_player').wrappedJSObject=null);
  await p.waitForFunction(()=>opens.length);
  await boundaries(p,false);
  assert.deepEqual(await p.evaluate(()=>opens),['abcdefghij3']);
});
test('Back or leaving Shorts cancels a pending panel without sending a late click',async t=>{
  const p=await carryFixture(t);
  await p.evaluate(()=>{sheet.remove();nextShort('abcdefghij2')});
  await p.waitForFunction(()=>document.documentElement.hasAttribute('data-tl-waiting'));
  await p.evaluate(()=>{native({op:'dismissShorts'});addAction('abcdefghij2')});
  await waitMode(p,'');
  await p.evaluate(()=>openSheet());await boundaries(p,false);
  await p.evaluate(()=>{nextShort('abcdefghij3');sheet.remove()});
  await p.waitForFunction(()=>document.documentElement.hasAttribute('data-tl-waiting'));
  await p.evaluate(()=>{history.pushState({},'','/feed/you');document.dispatchEvent(new Event('yt-navigate-finish'))});
  await waitMode(p,'');
  await p.evaluate(()=>{nextShort('abcdefghij4');addAction('abcdefghij4')});
  await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(()=>opens),[]);
});

const reelEndpoint='/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false';
const reel=id=>({command:{reelWatchEndpoint:{videoId:id}},trackingParams:'keep'});
const organic=reel('abcdefghij1'),promoted=reel('abcdefghij2'),tagged=reel('abcdefghij3');
promoted.command.reelWatchEndpoint.adClientParams={isAd:true};
tagged.command.reelWatchEndpoint.overlay={reelPlayerOverlayRenderer:{
  videoInteractions:{elementsInteractionsLayer:{stickersLayerRenderer:{stickers:[{productSticker:{showShoppingBag:true}}]}}}}};
const list={entries:[organic,promoted,tagged],continuationEndpoint:{token:'next'},onResponseReceivedActions:[{id:17}]};
const filtered={...list,entries:[organic,tagged]};
async function shieldFixture(t){
  const p=await setup(t);
  const boot=JSON.stringify(list);
  await p.evaluate(str=>{
    window.ytInitialReelWatchSequenceResponse=str;
    window.browser.runtime.sendMessage=async()=>({});
    window.shield=ads=>native({op:'config',epoch:2,ads});
    window.readInitial=()=>JSON.parse(window.ytInitialReelWatchSequenceResponse);
    window.events=[];
    document.addEventListener('tubelens-slot-filtered',e=>events.push(e.detail));
  },boot);
  for(const n of ['page.js','shield.js'])await p.addScriptTag({path:asset(n)});
  await p.evaluate(()=>shield(true));
  return p;
}
test('mobile initial reel data handles a string or an object, without editing the source or dropping tagged shorts',async t=>{
  const p=await shieldFixture(t);
  assert.deepEqual(await p.evaluate(()=>readInitial()),filtered);
  assert.deepEqual(await p.evaluate(()=>readInitial()),filtered);
  assert.deepEqual(await p.evaluate(()=>events),[null]);
  assert.deepEqual(await p.evaluate(()=>{shield(false);return readInitial()}),list);
  assert.deepEqual(await p.evaluate(()=>{shield(true);return readInitial()}),filtered);
  const [old,cleaned]=await p.evaluate(obj=>{
    window.ytInitialReelWatchSequenceResponse=Object.freeze(obj);
    return [obj,window.ytInitialReelWatchSequenceResponse];
  },list);
  assert.deepEqual(old,list);assert.deepEqual(cleaned,filtered);
  const rows=[{command:{reelWatchEndpoint:{adClientParams:{isAd:false}}}},
    {command:{reelWatchEndpoint:{adClientParams:{}}}}, {title:'광고 Sponsored ショッピング',isAd:true},
    {command:{reelWatchEndpoint:{overlay:{paidPromotion:true}}}},null,{}];
  assert.deepEqual(await p.evaluate(rows=>{
    window.ytInitialReelWatchSequenceResponse={entries:[...rows,{adSlotRenderer:{}},{reelAdRenderer:{}}]};
    return window.ytInitialReelWatchSequenceResponse.entries;
  },rows),rows);
  assert.deepEqual(await p.evaluate(()=>{
    window.ytInitialReelWatchSequenceResponse={entries:[{adSlotRenderer:{}}],continuationEndpoint:{token:'next'}};
    return window.ytInitialReelWatchSequenceResponse;
  }),{entries:[],continuationEndpoint:{token:'next'}});
});
test('reel continuation works with fetch JSON, text, anti-XSSI prefix, malformed data and opt-out',async t=>{
  const p=await shieldFixture(t);
  const prefix=")]}'\n";
  await p.route('**/youtubei/**',r=>{
    const u=new URL(r.request().url());
    const body=u.searchParams.has('bad')?'{':(u.searchParams.has('prefix')?prefix:'')+JSON.stringify(list);
    return r.fulfill({body,contentType:'application/json',status:u.searchParams.has('error')?403:200,
      headers:{'access-control-allow-origin':'*'}});
  });
  const fetchJson=url=>p.evaluate(async url=>(await fetch(url)).json(),url);
  const fetchText=url=>p.evaluate(async url=>(await fetch(new Request(url))).text(),url);
  assert.deepEqual(await fetchJson(reelEndpoint),filtered);
  assert.equal(await fetchText(reelEndpoint+'&prefix'),prefix+JSON.stringify(filtered));
  assert.equal(await fetchText(reelEndpoint+'&bad'),'{');
  assert.deepEqual(await fetchJson(reelEndpoint+'&error'),list);
  for(const u of ['/youtubei/v1/next','/youtubei/v1/reel/reel_item_watch','/youtubei/v1/reel/reel_watch_sequence_more',
    'https://example.invalid'+reelEndpoint])assert.deepEqual(await fetchJson(u),list);
  await p.evaluate(()=>shield(false));
  assert.deepEqual(await fetchJson(reelEndpoint),list);
});
test('XHR sequence filtering restores the original getters when reused for other requests',async t=>{
  const p=await shieldFixture(t);
  await p.route('**/youtubei/**',r=>r.fulfill({body:JSON.stringify(list),contentType:'application/json'}));
  const out=await p.evaluate(async url=>{
    const x=new XMLHttpRequest();
    const get=(url,json)=>new Promise(resolve=>{
      x.open('GET',url);x.responseType=json?'json':'text';
      x.onload=()=>resolve(json?x.response:[JSON.parse(x.responseText),JSON.parse(x.response)]);
      x.send();
    });
    return [await get(url,true),await get(url,false),await get('/youtubei/v1/next',true),
      Object.hasOwn(x,'responseText'),Object.hasOwn(x,'response')];
  },reelEndpoint);
  assert.deepEqual(out,[filtered,[filtered,filtered],list,false,false]);
});
test('only product stickers disappear, including delayed and recycled overlays, while comments and caption UI stay usable',async t=>{
  const p=await shieldFixture(t);
  await p.evaluate(()=>{
    const overlay=document.createElement('ytm-reel-player-overlay-renderer');
    overlay.innerHTML='<div class="sticker-layer"><yt-stickers-layer><yt-overlay-product-sticker>'+
      '<yt-overlay-sticker class="ytOverlayProductStickerHost"><button>쇼핑 · 9,000원</button></yt-overlay-sticker>'+
      '</yt-overlay-product-sticker><button id="poll">투표</button></yt-stickers-layer></div>'+
      '<button id="regular">댓글</button><span id="disclosure">유료 광고 포함</span>';
    document.querySelector('shorts-video .video-wrapper').append(overlay);
    document.body.insertAdjacentHTML('beforeend','<div id="outside" class="ytOverlayProductStickerHost">설명 링크</div>');
  });
  const element=p.locator('yt-overlay-product-sticker button');
  for(const enabled of [true,false,true]){
    await p.evaluate(value=>shield(value),enabled);
    assert.equal(await element.isVisible(),!enabled);
    for(const s of ['#poll','#regular','#outside','#disclosure','#tubelens-subtitle','video'])
      assert.ok(await p.locator(s).isVisible(),s);
  }
  await p.evaluate(()=>{document.querySelector('#poll').remove();openSheet()});
  await boundaries(p,false);
  await p.evaluate(()=>{native({op:'dismissShorts'});});
  await waitMode(p,'');
  assert.equal(await element.isVisible(),false);
});
test('late configuration skips only a marked reel via the carousel Next button once, never a product or an offscreen ad',async t=>{
  const p=await shieldFixture(t);
  await p.evaluate(()=>{
    window.hits={previous:0,next:0,product:0};
    document.querySelector('#player-shorts-container').insertAdjacentHTML('beforeend',
      '<button id="previous" class="ytShortsCarouselShortsA11yNavButton" aria-label="이전 동영상"></button>'+
      '<button id="next" class="ytShortsCarouselShortsA11yNavButton" aria-label="다음 동영상"></button>'+
      '<button id="product" aria-label="다음 동영상"></button><ytm-reel-ad-renderer hidden></ytm-reel-ad-renderer>');
    for(const k in hits)document.getElementById(k).onclick=()=>hits[k]++;
    window.advance=id=>{
      history.replaceState({},'','/shorts/'+id);
      for(const type of ['yt-navigate-finish','play','playing'])document.dispatchEvent(new Event(type));
    };
    advance('abcdefghij3');
  });
  assert.deepEqual(await p.evaluate(()=>hits),{previous:0,next:0,product:0});
  await p.evaluate(()=>{advance('abcdefghij2');advance('abcdefghij2')});
  assert.deepEqual(await p.evaluate(()=>hits),{previous:0,next:1,product:0});
  await p.evaluate(()=>{advance('abcdefghij3');shield(false);advance('abcdefghij2')});
  assert.deepEqual(await p.evaluate(()=>hits),{previous:0,next:1,product:0});
  await p.evaluate(()=>{advance('abcdefghij3');shield(true);openSheet()});
  await waitMode(p,'bottom');
  await p.evaluate(()=>advance('abcdefghij2'));
  assert.deepEqual(await p.evaluate(()=>hits),{previous:0,next:1,product:0});
});

test('localized ad fallback ignores disabled, hidden, linked and unrelated navigation',async t=>{
  const p=await shieldFixture(t);
  const clicks=await p.evaluate(()=>{
    const root=document.querySelector('#player-shorts-container');
    root.insertAdjacentHTML('beforeend',
      '<div hidden><button class="ytShortsCarouselShortsA11yNavButton" aria-label="Next video"></button></div>'+
      '<a><button class="ytShortsCarouselShortsA11yNavButton" aria-label="Next video"></button></a>'+
      '<button disabled class="ytShortsCarouselShortsA11yNavButton" aria-label="Next video"></button>'+
      '<button class="ytShortsCarouselShortsA11yNavButton" aria-label="Vidéo précédente"></button>'+
      '<button class="ytShortsCarouselShortsA11yNavButton" aria-label="Vidéo suivante" id="forward"></button>');
    const log=[];
    root.addEventListener('click',e=>{e.preventDefault();log.push(e.target.id)});
    history.replaceState({},'','/shorts/abcdefghij2');
    document.dispatchEvent(new Event('yt-navigate-finish'));
    document.dispatchEvent(new Event('playing'));
    return log;
  });
  assert.deepEqual(clicks,['forward']);
});

async function withSeek(t,tablet=false){
  const p=await setup(t,tablet?{width:1333,height:776,tablet}:{});
  await p.evaluate(()=>{
    Object.defineProperties(video,{duration:{configurable:true,value:75},readyState:{configurable:true,value:4}});
    video.currentTime=15;
    window.clicks=0;
    document.body.addEventListener('click',()=>clicks++);
  });
  await p.addScriptTag({path:asset('player-labels.js')});
  await p.addScriptTag({path:asset('reel-seek.js')});
  await p.locator('#tl-reel-seek input').waitFor({state:'attached'});
  return p;
}
for(const tablet of [false,true]){
  test((tablet?'tablet':'phone')+' Shorts scrubber seeks on tap and drag inside the video, without skipping or closing comments',async t=>{
    const p=await withSeek(t,tablet);
    const slider=p.locator('#tl-reel-seek input');
    await p.waitForFunction(()=>document.querySelector('#tl-reel-seek input')?.value==='2000');
    let r=await box(p,'#tl-reel-seek');
    const at=f=>[Math.round(r.x+r.width*f),Math.round(r.y+17)];
    assert.equal(await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,at(.7)),'tl-reel-seek');
    if(tablet){
      const track=await box(p,'#tl-reel-seek > i');
      assert.ok(p.viewportSize().height-track.y-track.height>=42);
      assert.ok(track.y-r.y>=15 && r.y+r.height-track.y-track.height>=15);
      for(const f of [.1,.5,.73,.94]){
        assert.equal(await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[r.width*f,track.y+1]),'tl-reel-seek');
      }
    }
    const drag=await p.context().newCDPSession(p);
    for(const [start,end] of [[.18,.70],[.70,.18],[.77,.22]]){
      for(let i=0;i<=10;i++){
        const [x,y]=at(start+(end-start)*i/10);
        await drag.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]});
      }
      await drag.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await p.waitForFunction(end=>Math.abs(video.currentTime/75-end)<.01,end);
    }
    await drag.detach();
    await p.touchscreen.tap(...at(.6));
    assert.ok(Math.abs(await p.evaluate(()=>video.currentTime)-45)<.25);
    assert.equal(await p.evaluate(()=>clicks),0);
    await p.evaluate(()=>openSheet());await boundaries(p,tablet);
    r=await box(p,'#tl-reel-seek');
    const v=await box(p,'video');
    assert.equal(r.width,v.width);assert.ok(Math.abs(r.y+r.height-v.height)<=1);
    const c=await p.context().newCDPSession(p);
    const touch=async(type,f)=>{const [x,y]=at(f);await c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});};
    await touch('touchStart',.6);await touch('touchMove',.32);
    await p.locator('#tl-reel-seek[data-scrub] span').waitFor();
    assert.match(await p.locator('#tl-reel-seek span').textContent(),/0:2[34] \/ 1:15/);
    await touch('touchEnd',0);await c.detach();
    assert.ok(Math.abs(await p.evaluate(()=>video.currentTime)-24)<.25);
    await slider.focus();await p.keyboard.press('ArrowRight');
    assert.ok(Math.abs(await p.evaluate(()=>video.currentTime)-29)<.25);
    assert.ok(await p.evaluate(()=>video.paused&&sheet.isConnected&&clicks===0));
    await p.evaluate(()=>{video.currentTime=30;video.dispatchEvent(new Event('timeupdate'))});
    assert.equal(await slider.inputValue(),'4000');
  });
}
test('reel changes discard an in-progress seek, track new media, and remove the slider for live, ads and other pages',async t=>{
  const p=await withSeek(t);
  const bar=p.locator('#tl-reel-seek');
  const r=await box(p,'#tl-reel-seek');
  await p.mouse.move(92,r.y+13);await p.mouse.down();
  await p.evaluate(()=>{
    history.pushState({},'','/shorts/abcdefghij2');
    const old=video;window.video=document.createElement('video');old.replaceWith(video);
    Object.defineProperties(video,{duration:{configurable:true,value:60},readyState:{configurable:true,value:4}});
    video.currentTime=12;native({op:'shortChanged'});
  });
  await p.mouse.move(180,r.y+12);await p.mouse.up();
  await p.waitForFunction(()=>!document.querySelector('[data-scrub]'));
  assert.equal(await p.evaluate(()=>video.currentTime),12);
  await p.evaluate(()=>{Object.defineProperty(video,'duration',{value:Infinity});video.dispatchEvent(new Event('durationchange'))});
  await bar.waitFor({state:'detached'});
  await p.evaluate(()=>{Object.defineProperty(video,'duration',{value:30});video.dispatchEvent(new Event('durationchange'))});
  await bar.waitFor();
  await p.evaluate(()=>{document.querySelector('#movie_player').classList.add('ad-showing');video.dispatchEvent(new Event('playing'))});
  await bar.waitFor({state:'detached'});
  await p.evaluate(()=>{document.querySelector('#movie_player').classList.remove('ad-showing');video.dispatchEvent(new Event('playing'))});
  await bar.waitFor();
  await p.evaluate(()=>{history.pushState({},'','/');document.dispatchEvent(new Event('yt-navigate-finish'))});
  await bar.waitFor({state:'detached'});
});

test('a real media timeline seeks while paused and ignores cancelled gestures',async t=>{
  const p=await setup(t);
  await p.addScriptTag({path:asset('player-labels.js')});
  await p.addScriptTag({path:asset('reel-seek.js')});
  // An eight second silent PCM stream gives the browser a real seekable
  // timeline. No autoplay, network, service credentials or mock clock.
  await p.evaluate(async()=>{
    const pcm=new Uint8Array(44+64000);pcm.fill(128,44);
    const v=new DataView(pcm.buffer);
    const tag=(at,text)=>pcm.set(new TextEncoder().encode(text),at);
    tag(0,'RIFF');v.setUint32(4,pcm.length-8,true);tag(8,'WAVEfmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);
    v.setUint16(34,8,true);tag(36,'data');v.setUint32(40,64000,true);
    video.muted=true;
    const ready=new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error('media error'))});
    video.src=URL.createObjectURL(new Blob([pcm],{type:'audio/wav'}));await ready;
  });
  const bar=p.locator('#tl-reel-seek');await bar.waitFor();
  const r=await bar.boundingBox();
  await p.touchscreen.tap(r.width*.75,r.y+18);
  await p.waitForFunction(()=>!video.seeking&&Math.abs(video.currentTime-6)<.1);
  const c=await p.context().newCDPSession(p);
  await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:42,y:r.y+12}]});
  await c.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await c.detach();
  await p.waitForFunction(()=>!document.querySelector('[data-scrub]'));
  assert.ok(await p.evaluate(()=>video.paused&&Math.abs(video.currentTime-6)<.1));
});
for(const tablet of [false,true]){
  test((tablet?'tablet':'phone')+' action buttons stay tappable above seek and track the moving discussion',async t=>{
    const p=await withSeek(t,tablet);
    await p.evaluate(tablet=>{
      const rail=document.createElement(tablet?'reel-action-bar-view-model':'div');
      if(!tablet)rail.className='reel-player-overlay-actions';
      rail.style.cssText='position:absolute;right:0;bottom:0;display:none';
      window.taps=[];
      for(const name of ['좋아요','싫어요','댓글','공유','더보기']){
        const b=document.createElement('button');b.style.cssText='width:52px;height:48px';b.textContent=name;
        b.onclick=()=>taps.push(name);rail.append(b);
      }
      if(tablet){
        const meta=document.querySelector('.ytReelPlayerOverlayViewModelMetadataContainer');
        meta.style.pointerEvents='none';
        meta.innerHTML='<div class="ytReelPlayerOverlayViewModelHorizontalContainer"><div class="ytReelPlayerOverlayViewModelActionsContainer"></div></div>';
        meta.firstChild.firstChild.append(rail);
      }else document.querySelector('shorts-video').append(rail);
      window.rail=rail;openSheet();
    },tablet);
    await boundaries(p,tablet);
    const verify=()=>p.evaluate(()=>{
      const v=video.getBoundingClientRect();
      const seek=document.querySelector('#tl-reel-seek').getBoundingClientRect();
      if(!seek.height||seek.bottom>v.bottom+1)return false;
      return [...rail.children].every(b=>{
        const r=b.getBoundingClientRect();
        return b.checkVisibility({opacityProperty:true,visibilityProperty:true})&&
          r.top>=0&&r.right<=v.right&&r.bottom<=seek.top&&r.right>=v.right-15&&
          document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b;
      });
    });
    assert.ok(await verify());
    await p.getByText('좋아요',{exact:true}).tap();
    await p.locator('button').filter({hasText:/^댓글$/}).tap();
    await p.getByRole('button',{name:'공유',exact:true}).tap();
    assert.deepEqual(await p.evaluate(()=>taps),['좋아요','댓글','공유']);
    await p.evaluate(side=>sheet.querySelector('.engagement-panel-container').style.transform=side?'translateX(60px)':'translateY(60px)',tablet);
    await p.waitForFunction(side=>{
      const v=video.getBoundingClientRect(),r=sheet.querySelector('.engagement-panel-container').getBoundingClientRect();
      return side?v.right===Math.floor(r.left):v.bottom===Math.floor(r.top);
    },tablet);
    assert.ok(await verify());
    await p.evaluate(()=>sheet.remove());await waitMode(p,'');
    assert.equal(await p.evaluate(()=>getComputedStyle(rail).display),'none');
  });
}

async function setupCommentPlayback(t,{playing=true,waitForSheet=false,sheetType='comments',pauseOnTap=true}={}){
  const p=await setup(t);
  await p.evaluate(({playing,waitForSheet,sheetType,pauseOnTap})=>{
    window.reelPlayCalls=0;
    let paused=!playing;
    const instrumentVideo=(media,initiallyPaused)=>{
      paused=initiallyPaused;
      Object.defineProperties(media,{
        paused:{get:()=>paused},duration:{value:30},readyState:{value:4},
        currentSrc:{value:'blob:https://m.youtube.com/current-short'}
      });
      media.play=()=>{
        reelPlayCalls++;
        paused=false;
        media.dispatchEvent(new Event('playing'));
        return Promise.resolve();
      };
      media.pause=()=>{
        if(!paused){
          paused=true;
          media.dispatchEvent(new Event('pause'));
        }
      };
    };
    instrumentVideo(video,!playing);
    window.replaceCommentVideo=()=>{
      const next=document.createElement('video');
      video.replaceWith(next);
      window.video=next;
      instrumentVideo(next,true);
    };
    window.finishCommentAction=()=>openSheet(sheetType);
    const rail=document.createElement('reel-action-bar-view-model');
    rail.style.cssText='position:absolute;right:16px;top:80px;z-index:12';
    rail.innerHTML='<button type="button" aria-label="댓글">댓글</button><button type="button" aria-label="좋아요">좋아요</button>';
    document.querySelector('#carousel-player-slot').append(rail);
    rail.firstElementChild.onclick=()=>{
      if(pauseOnTap)video.pause();
      if(!waitForSheet)finishCommentAction();
    };
  },{playing,waitForSheet,sheetType,pauseOnTap});
  await p.getByRole('button',{name:'댓글',exact:true}).tap();
  return p;
}

test('phone Shorts resumes an active reel once when the comments action pauses it',async t=>{
  const p=await setupCommentPlayback(t);
  await waitMode(p,'bottom');
  await p.waitForFunction(()=>!video.paused);
  assert.equal(await p.evaluate(()=>reelPlayCalls),1);

  await p.evaluate(()=>video.pause());
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  assert.deepEqual(await p.evaluate(()=>[video.paused,reelPlayCalls]),[true,1]);
  await p.getByRole('button',{name:'닫기',exact:true}).tap();
  await waitMode(p,'');
  assert.deepEqual(await p.evaluate(()=>[video.paused,reelPlayCalls]),[true,1]);
});

test('phone Shorts keeps a reel that was already paused before opening comments paused',async t=>{
  const p=await setupCommentPlayback(t,{playing:false});
  await waitMode(p,'bottom');
  assert.deepEqual(await p.evaluate(()=>[video.paused,reelPlayCalls]),[true,0]);
});

test('a description sheet cannot trigger continued Shorts playback',async t=>{
  const p=await setupCommentPlayback(t,{sheetType:'description'});
  await p.getByRole('heading',{name:'설명',exact:true}).waitFor();
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  assert.equal(await p.locator('[data-tl-discussion]').count(),0);
  assert.deepEqual(await p.evaluate(()=>[video.paused,reelPlayCalls]),[true,0]);
});

test('comments can mount before the native player pauses without restarting an uninterrupted reel',async t=>{
  const p=await setupCommentPlayback(t,{pauseOnTap:false});
  await waitMode(p,'bottom');
  assert.equal(await p.evaluate(()=>reelPlayCalls),0);
  await p.evaluate(()=>video.pause());
  await p.waitForFunction(()=>reelPlayCalls===1);
});

for(const cancel of ['video replacement','navigation','another tap','silence','hidden page','seek']){
  test('phone Shorts does not resume a delayed comments opening after '+cancel,async t=>{
    const p=await setupCommentPlayback(t,{waitForSheet:true});
    if(cancel==='silence')await p.evaluate(()=>native({op:'silence'}));
    if(cancel==='hidden page')await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    if(cancel==='seek')await p.evaluate(()=>video.dispatchEvent(new Event('seeking')));
    if(cancel==='video replacement')await p.evaluate(()=>replaceCommentVideo());
    if(cancel==='navigation')await p.evaluate(()=>{
      document.dispatchEvent(new Event('yt-navigate-start'));
      history.pushState(null,'','/shorts/abcdefghij2');
      document.dispatchEvent(new Event('yt-navigate-finish'));
    });
    if(cancel==='another tap')await p.getByRole('button',{name:'좋아요',exact:true}).tap();

    await p.evaluate(()=>finishCommentAction());
    await waitMode(p,'bottom');
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    assert.deepEqual(await p.evaluate(()=>[video.paused,reelPlayCalls]),[true,0]);
  });
}


test('repeated sheet openings preserve a live media clock and respect a subsequent manual pause',async t=>{
  const p=await setup(t);
  await p.evaluate(async()=>{
    // Use a finite silent WAV to exercise real media events without network access.
    const wav=new Uint8Array(44+8000*20);
    const view=new DataView(wav.buffer);
    for(const [offset,id] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])wav.set(new TextEncoder().encode(id),offset);
    for(const [offset,n] of [[4,wav.length-8],[16,16],[24,8000],[28,8000],[40,wav.length-44]])view.setUint32(offset,n,true);
    for(const [offset,n] of [[20,1],[22,1],[32,1],[34,8]])view.setUint16(offset,n,true);
    wav.fill(128,44);
    video.muted=true;
    video.src=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
    await video.play();
    const rail=document.createElement('reel-action-bar-view-model');
    rail.style.cssText='position:absolute;right:16px;top:80px;z-index:12';
    rail.innerHTML='<button aria-label="Comments">Comments</button>';
    document.querySelector('#carousel-player-slot').append(rail);
    rail.firstElementChild.onclick=()=>{window.atTap=video.currentTime;video.pause();openSheet();};
  });
  for(let i=0;i<2;i++){
    await p.getByRole('button',{name:'Comments',exact:true}).tap();
    await waitMode(p,'bottom');
    await p.waitForFunction(()=>!video.paused&&video.currentTime>atTap+.15);
    await p.getByRole('button',{name:'닫기',exact:true}).tap();
    await waitMode(p,'');
  }
  await p.evaluate(()=>video.pause());
  await p.getByRole('button',{name:'Comments',exact:true}).tap();
  await waitMode(p,'bottom');
  assert.equal(await p.evaluate(()=>video.paused&&video.currentTime===atTap),true);
});

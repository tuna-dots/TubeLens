// Playwright runs these fixtures offline. They never load a YouTube page or contact a model.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const file=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER||undefined,args:['--no-first-run','--disable-background-networking']})});
test.after(async()=>{await browser?.close()});
test('standalone reader decodes XML, rejects declarations and clips hidden messages',async t=>{
  const page=await browser.newPage({viewport:{width:360,height:720},offline:true});
  t.after(()=>page.close());
  await page.setContent('<div id="box" style="height:35px;overflow:auto"><div style="height:60px"></div><div id="row">chat</div></div>');
  await page.addScriptTag({path:file('track.js')});
  const data=await page.evaluate(()=>{
    const r=TubeLensTrack, box=document.querySelector('#box'), row=document.querySelector('#row');
    const hidden=r.visibleChat(row);
    box.scrollTop=box.scrollHeight;
    const afterScroll=r.visibleChat(row);
    box.style.opacity='0';
    return [hidden,afterScroll,r.visibleChat(row),
      r.decodeTrack('<transcript><text start="3" dur="2">A &amp; B</text></transcript>'),
      r.decodeTrack('<timedtext><body><p t="500" d="750"><s>字幕</s></p></body></timedtext>'),
      r.decodeTrack('<!DOCTYPE transcript><transcript><text start="3">skip</text></transcript>')];
  });
  assert.deepEqual(data,[false,true,false,[{start:3,end:5,source:'A & B'}],[{start:.5,end:1.25,source:'字幕'}],[]]);
});
async function fixture(t,{on=true,linked=true,width=408,size=1,dual=true,originalFirst=false,localModel=false}={}){
  const page=await browser.newPage({viewport:{width,height:900},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[]);});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><html data-tubelens-mode="watch" data-tubelens-ready lang="ko"><body>'+
    '<div id="movie_player"></div><div style="height:270px"></div><div id="above-the-fold"><div id="title"><h1>My video title</h1></div>'+
    '<div id="bottom-row" style="display:flex"><div id="description" style="padding:12px;flex:1 1 0"><div id="description-inner"><div id="info-container">조회수 999회</div>'+
    '<div id="description-inline-expander">preview only</div></div></div><div style="flex:0 1 auto;width:390px"><span data-tubelens-teaser>Chat</span></div></div></div>'+
    '<div id="related"><yt-lockup-view-model style="display:block"><div><h3><a href="/watch?v=abcdefghij2">Other video</a></h3></div></yt-lockup-view-model></div>'+
    '</body></html>'}));
  await page.goto('https://example.invalid/watch?v=abcdefghij1');
  for(const n of ['mobile.css','manual.css'])await page.addStyleTag({path:file(n)});
  await page.addScriptTag({path:file('track.js')});
  await page.evaluate(({on,linked,size,dual,originalFirst,localModel})=>{
    window.messages=[];
    window.video={videoId:'abcdefghij1',shortDescription:'Full description\n00:12 http://example.invalid/a\n#end'};
    document.querySelector('#movie_player').getPlayerResponse=()=>({videoDetails:window.video});
    document.documentElement.style.setProperty('--tubelens-ui',size);
    window.TubeLens={watch:true,debug:false,log(){},on(fn){window.reply=fn},ready(fn){fn()},
      options:{epoch:1,manual:linked,on,dual,originalFirst,localModel},destination(a){if(a)return new URL(a.href,location.href)},
      send(kind,info){if(kind!=='commentPending')window.messages.push({kind,...info})}};
    window.done=(index,text,note='')=>{const m=messages[index];reply({op:'manualResult',epoch:m.epoch,batch:m.batch,items:[text],note})};
    window.order=originalFirst=>{TubeLens.options.originalFirst=originalFirst;reply({op:'displayOrder',originalFirst});};
  },{on,linked,size,dual,originalFirst,localModel});
  await page.addScriptTag({path:file('manual.js')});
  await page.locator('[data-tl-slot=description] .tl-translate').waitFor({timeout:4000});
  return page;
}
const msgs=p=>p.evaluate(()=>messages),btn=(p,kind)=>p.locator('[data-tl-slot='+kind+'] .tl-translate');
test('phone fullscreen skips hidden recommendation layout and resumes on exit',async t=>{
  const p=await fixture(t);
  await p.evaluate(()=>{
    const card=document.createElement('yt-lockup-view-model');
    card.style.display='block';
    card.innerHTML='<div><h3><a href="/watch?v=abcdefghij4">Another clip</a></h3></div>';
    document.getElementById('related').replaceChildren(card);
    window.measurements=0;
    const bounds=card.getBoundingClientRect.bind(card);
    card.getBoundingClientRect=()=>{measurements++;return bounds();};
    document.documentElement.setAttribute('data-tubelens-full','');
    reply({op:'full',value:1});
    window.dispatchEvent(new Event('scroll'));
  });
  await p.waitForTimeout(270);
  assert.equal(await p.evaluate(()=>measurements),0);
  await p.evaluate(()=>{
    document.documentElement.removeAttribute('data-tubelens-full');
    reply({op:'full',value:0});
  });
  await btn(p,'list').waitFor({timeout:1200});
  assert.equal(await p.evaluate(()=>measurements),1);
});
test('related videos are measured before adding buttons and mounted rows skip geometry checks',async t=>{
  const p=await fixture(t);
  await p.evaluate(()=>{
    const related=document.getElementById('related');
    related.replaceChildren();
    window.measured=[];
    for(let i=0;i<6;i++){
      const card=document.createElement('yt-lockup-view-model');
      card.style.display='block';
      card.innerHTML='<div><h3><a href="/watch?v=abcdefghij'+i+'">Video '+i+'</a></h3></div>';
      const rect=card.getBoundingClientRect.bind(card);
      card.getBoundingClientRect=()=>{
        measured.push(related.querySelectorAll('.tl-translate').length);
        return rect();
      };
      related.append(card);
    }
    window.dispatchEvent(new Event('scroll'));
  });
  await p.waitForFunction(()=>document.querySelectorAll('#related .tl-translate').length===6);
  assert.deepEqual(await p.evaluate(()=>measured),[0,0,0,0,0,0]);
  await p.evaluate(()=>window.dispatchEvent(new Event('scroll')));
  await p.waitForTimeout(250);
  assert.equal(await p.evaluate(()=>measured.length),6);
  assert.equal((await msgs(p)).length,0);
});
test('long button labels remain accessible without obscuring the title on narrow screens',async t=>{
  const p=await fixture(t,{width:320});
  for(const lang of ['de','ko','en','ar','fr','zh-Hant','ja','ru','es','tr','id','vi','th','it','hi','zh-Hans','pt']){
    await p.evaluate(l=>{TubeLens.options.uiLanguage=l;reply({op:'config'});},lang);
    const button=btn(p,'title');
    assert.ok(await button.getAttribute('aria-label'));
    assert.equal(await button.evaluate(b=>b.scrollWidth<=b.clientWidth+1),true,lang);
    if(lang==='de')assert.ok(await button.locator('svg').isVisible());
    if(lang==='en')assert.equal(await button.getAttribute('aria-label'),'Translate title');
  }
  assert.equal((await msgs(p)).length,0);
});
for(const on of [true,false])test('only a trusted tap translates one item, automatic setting '+on,async t=>{
  const p=await fixture(t,{on});
  await p.evaluate(()=>document.querySelector('.tl-translate').click());
  assert.deepEqual(await msgs(p),[]);
  await btn(p,'title').click();
  await btn(p,'title').click();
  await btn(p,'description').click();
  const list=await msgs(p);
  assert.deepEqual(list.map(m=>[m.kind,m.category,m.items]),[
    ['manual','title',['My video title']],['manual','description',['Full description\n00:12 http://example.invalid/a\n#end']]]);
  await p.evaluate(()=>{done(1,'설명\n두 번째 줄\n세 번째 줄\n네 번째 줄\n끝 문단');done(0,'<b>제목</b>')});
  assert.equal(await p.locator('#title .tl-translation').textContent(),'<b>제목</b>');
  assert.equal(await p.locator('#title .tl-source').textContent(),'My video title');
  assert.equal(await p.locator('#description .tl-source').textContent(),'Full description\n00:12 http://example.invalid/a\n#end');
  assert.equal(await p.locator('#title .tl-value b').count(),0);
  await p.locator('.tl-more').click();
  assert.equal(await p.locator('.tl-more').textContent(),'접기');
  await btn(p,'title').click();
  assert.ok(await p.locator('h1').isVisible());
  assert.equal(await p.locator('#title .tl-value').count(),0);
  await btn(p,'description').click();
  assert.equal(await p.locator('.tl-value').count(),0);
  assert.equal((await msgs(p)).length,2);
});

test('no configured account opens settings only, without sending title or description',async t=>{
  const p=await fixture(t,{linked:false,on:false});
  await btn(p,'description').click();
  assert.deepEqual(await msgs(p),[{kind:'settings'}]);
});
test('manual translations honor the source visibility preference and preserve links',async t=>{
  const p=await fixture(t,{dual:false,on:false,originalFirst:true});
  await btn(p,'list').click();
  await p.evaluate(()=>done(0,'다른 동영상'));
  assert.equal(await p.locator('.tl-source').count(),0);
  assert.equal(await p.locator('.tl-value a').textContent(),'다른 동영상');
  assert.match(await p.locator('.tl-value a').getAttribute('href'),/abcdefghij2/);
  await btn(p,'list').click();
  assert.equal(await p.locator('h3').textContent(),'Other video');
  assert.equal((await msgs(p)).length,1);
});
for(const localModel of [false,true])test(`bilingual metadata switches order and emphasis without another ${localModel?'local':'cloud'} request`,async t=>{
  const p=await fixture(t,{originalFirst:true,localModel});
  for(const kind of ['title','description','list'])await btn(p,kind).click();
  await p.evaluate(()=>{
    done(0,'영상 제목');done(1,'첫 줄\n두 번째 줄\n세 번째 줄\n네 번째 줄\n다섯 번째 줄');done(2,'다른 동영상');
    window.outputs=[...document.querySelectorAll('.tl-value')];
  });
  const inspect=()=>p.evaluate(()=>outputs.map(value=>{
    const first=value.querySelector('.tl-translation,.tl-source'),second=first.nextElementSibling;
    return [value.isConnected,first.className,first.getBoundingClientRect().bottom<=second.getBoundingClientRect().top,
      parseFloat(getComputedStyle(first).fontSize)>parseFloat(getComputedStyle(second).fontSize),getComputedStyle(second).color];
  }));
  assert.deepEqual(await inspect(),Array(3).fill([true,'tl-source',true,true,'rgb(100, 100, 107)']));
  await p.locator('.tl-more').click();
  await p.evaluate(()=>order(false));
  assert.deepEqual(await inspect(),Array(3).fill([true,'tl-translation',true,true,'rgb(100, 100, 107)']));
  assert.equal(await p.locator('.tl-more').getAttribute('aria-expanded'),'true');
  assert.match(await p.locator('.tl-value a').getAttribute('href'),/abcdefghij2/);
  assert.equal((await msgs(p)).length,3);
});
test('the original description can expand even if the translation fits on one line',async t=>{
  const p=await fixture(t,{width:360});
  await p.evaluate(()=>window.video.shortDescription='Original sentence.\n'.repeat(36));
  await btn(p,'description').click();
  await p.evaluate(()=>done(0,'간결한 설명'));
  const output=p.locator('#description .tl-translation'),source=p.locator('#description .tl-source');
  assert.equal(await output.textContent(),'간결한 설명');
  const before=await source.boundingBox();
  await p.locator('.tl-more').click();
  assert.ok((await source.boundingBox()).height>before.height*2);
  await p.locator('.tl-more').click();
  assert.ok(Math.abs((await source.boundingBox()).height-before.height)<1);
  assert.equal((await msgs(p)).length,1);
});
for(const dark of [true,false])test('metadata stays inside the box with a chat preview, dark='+dark,async t=>{
  const p=await fixture(t,{width:412,size:1.2});
  await p.evaluate(d=>document.documentElement.dataset.tubelensTheme=d?'dark':'light',dark);
  await btn(p,'title').click();
  await btn(p,'description').click();
  await p.evaluate(()=>{done(0,'영상 제목');done(1,'영상 설명문')});
  const layout=await p.evaluate(()=>{
    const box=document.querySelector('#description').getBoundingClientRect();
    const button=document.querySelector('#description .tl-translate').getBoundingClientRect();
    const paired=[...document.querySelectorAll('.tl-value')].every(el=>{
      const tr=el.querySelector('.tl-translation'),src=el.querySelector('.tl-source');
      return tr.getBoundingClientRect().bottom<=src.getBoundingClientRect().top
        &&parseFloat(getComputedStyle(tr).fontSize)>parseFloat(getComputedStyle(src).fontSize)
        &&getComputedStyle(tr).color!==getComputedStyle(src).color;
    });
    return [box.width>innerWidth*.8,button.left>box.left+box.width*.55,button.right<=box.right,paired];
  });
  assert.deepEqual(layout,[true,true,true,true]);
});
test('late replies cannot replace another title in a recycled list row',async t=>{
  const p=await fixture(t);
  await btn(p,'list').click();
  assert.equal((await msgs(p))[0].items[0],'Other video');
  await p.evaluate(()=>{const a=document.querySelector('h3 a');a.href='/watch?v=abcdefghij3';a.textContent='Next item';done(0,'잘못된 번역')});
  assert.equal(await p.locator('.tl-value').count(),0);
  assert.equal(await p.locator('h3').textContent(),'Next item');
});
test('a page change invalidates the full description request, including identical text',async t=>{
  const p=await fixture(t);
  await btn(p,'description').click();
  await p.evaluate(()=>{history.replaceState({},'', '/watch?v=abcdefghij4');window.video.videoId='abcdefghij4';done(0,'이전 영상')});
  assert.equal(await p.locator('.tl-value').count(),0);
});
test('Shorts sheet and overlay require separate taps and never translate the next short',async t=>{
  const p=await fixture(t,{on:false});
  await p.evaluate(()=>{
    history.replaceState({},'', '/shorts/abcdefghij1');
    TubeLens.watch=false;
    document.documentElement.dataset.tubelensMode='feed';
    document.body.innerHTML=
      '<yt-shorts-video-title-view-model><h1>Short on screen</h1></yt-shorts-video-title-view-model>'+
      '<ytm-structured-description-content-renderer style="display:block">'+
      '<yt-video-title-header-view-model style="display:block"><h2>Short on screen</h2></yt-video-title-header-view-model>'+
      '<ytm-expandable-video-description-body-renderer style="display:block"><div class="expandable-video-description-container">First description</div></ytm-expandable-video-description-body-renderer>'+
      '</ytm-structured-description-content-renderer>'+
      '<yt-shorts-video-title-view-model style="position:absolute;top:1700px"><h1>Next short</h1></yt-shorts-video-title-view-model>';
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await btn(p,'panel').waitFor({timeout:2500});
  assert.equal(await btn(p,'short').count(),1);
  assert.deepEqual(await msgs(p),[]);
  await btn(p,'description').click();
  await p.evaluate(()=>done(0,'설명문'));
  assert.equal(await p.locator('[data-tl-slot=description] .tl-translation').textContent(),'설명문');
  assert.equal(await p.locator('[data-tl-slot=description] .tl-source').textContent(),'First description');
  assert.equal(await btn(p,'panel').textContent(),'번역');
  assert.equal(await btn(p,'short').textContent(),'번역');
  await btn(p,'short').click();
  assert.deepEqual((await msgs(p)).map(m=>[m.category,m.items]),[
    ['description',['First description']],['title',['Short on screen']]]);
  await p.evaluate(()=>{history.replaceState({},'', '/shorts/abcdefghij2');done(1,'이전 영상');});
  assert.equal(await p.locator('[data-tl-slot=short] .tl-value').count(),0);
});
test('a manual tap may wait for a free slot, but never sends the other item',async t=>{
  const p=await fixture(t);
  await btn(p,'title').click();
  await p.evaluate(()=>done(0,'','busy'));
  await p.waitForFunction(()=>messages.length===2,null,{timeout:3500});
  const list=await msgs(p);
  assert.deepEqual(list.map(m=>m.items),[['My video title'],['My video title']]);
  await p.evaluate(()=>done(1,'','error'));
  assert.equal(await btn(p,'title').textContent(),'재시도');
  assert.ok(await p.locator('h1').isVisible());
});
test('a settings or foreground change cancels an in-flight result',async t=>{
  const p=await fixture(t);
  await btn(p,'title').click();
  await p.evaluate(()=>{reply({op:'reading',value:0});done(0,'숨긴 번역');reply({op:'reading',value:1});});
  assert.equal(await p.locator('.tl-value').count(),0);
  await btn(p,'title').click();
  await p.evaluate(()=>{TubeLens.options.epoch++;reply({op:'config'});done(1,'이전 설정');});
  assert.equal(await p.locator('.tl-value').count(),0);
});
for(const width of [320,360,412])test('large text, width '+width,async t=>{
  const p=await fixture(t,{width,size:1.4});
  await p.evaluate(()=>{document.querySelector('h1').textContent='아주 긴 제목 '.repeat(7);});
  const valid=await p.evaluate(()=>[...document.querySelectorAll('.tl-translate')].every(n=>{
    const b=n.getBoundingClientRect();return b.width>=44&&b.height>=44&&b.left>=0&&b.right<=innerWidth+1;
  })&&document.querySelector('#description-inner').getBoundingClientRect().width>innerWidth*.7
    &&document.documentElement.scrollWidth<=innerWidth+1);
  assert.equal(valid,true);
});

async function socialFixture(t,{chat=false,dual=true,dark=false,originalFirst=false}={}){
  const p=await fixture(t,{dual,originalFirst});
  await p.evaluate(async({chat,dark})=>{
    document.documentElement.dataset.tubelensReader=chat?'chat':'comments';
    document.documentElement.dataset.tubelensTheme=dark?'dark':'light';
    Object.assign(TubeLens.options,{comments:true,chat:true,captions:false,dark});
    TubeLens.video=()=>null;TubeLens.live=()=>false;
    if(chat){
      document.body.innerHTML='<ytd-live-chat-frame id="chat" data-tubelens-chat></ytd-live-chat-frame>';
      const iframe=document.createElement('iframe');
      iframe.id='chatframe';iframe.src='/live_chat_replay';iframe.style='width:100%;height:430px';
      await new Promise(resolve=>{iframe.onload=resolve;document.querySelector('#chat').append(iframe)});
      iframe.contentDocument.body.innerHTML='<yt-live-chat-text-message-renderer style="display:block;margin-top:84px">'+
        '<span id="name">User</span><span id="message" style="color:red;font-size:17px">Hello there</span></yt-live-chat-text-message-renderer>';
    }else{
      document.body.innerHTML='<ytd-comments id="comments"><ytd-comment-view-model style="display:block">'+
        '<div id="name">User</div><ytd-expander style="display:block"><div id="content-text">Hello <a href="#here">there</a></div>'+
        '<img id="attached" alt="attachment" style="width:52px;height:38px;display:block"></ytd-expander>'+
        '<button id="translate-button">Translate</button><button id="reply">Replies</button></ytd-comment-view-model></ytd-comments>';
    }
  },{chat,dark});
  await p.addScriptTag({path:file('translate.js')});
  await p.evaluate(()=>{
    TubeLensTranslate.bind({state(){return {enabled:false,tracks:[]}}});reply({op:'reading',value:1});
  });
  await p.waitForFunction(()=>messages.some(m=>m.kind==='translate'),null,{timeout:2600});
  assert.deepEqual((await msgs(p)).map(m=>[m.category,m.items]),[[chat?'chat':'comments',['Hello there']]]);
  await p.evaluate(()=>{const m=messages[0];reply({op:'result',epoch:m.epoch,batch:m.batch,items:['안녕하세요']});});
  return p;
}
for(const chat of [false,true])for(const dual of [false,true])
  test('translated '+(chat?'chat':'comment')+' comes before source and attachments, dual='+dual,async t=>{
    const p=await socialFixture(t,{chat,dual,dark:chat});
    const frame=chat?p.frameLocator('#chatframe'):p;
    const result=frame.locator('.tubelens-result'),source=frame.locator(chat?'#message':'#content-text');
    assert.equal(await result.textContent(),'안녕하세요');
    assert.equal(await source.isVisible(),dual);
    if(dual){
      const first=await result.boundingBox(),second=await source.boundingBox();
      assert.ok(first.y+first.height<=second.y+1);
      const style=el=>[parseFloat(getComputedStyle(el).fontSize),getComputedStyle(el).color];
      const [sz,col]=await source.evaluate(style);
      assert.ok((await result.evaluate(style))[0]>sz);
      assert.equal(col,chat?'rgb(177, 177, 184)':'rgb(100, 100, 107)');
    }
    if(!chat){
      const last=await (dual?source:result).boundingBox();
      assert.ok((await p.locator('#attached').boundingBox()).y>=last.y+last.height-1);
      assert.ok(await p.locator('#reply').isVisible());
      assert.ok(await p.locator('#translate-button').isHidden());
    }
    await p.evaluate(()=>{TubeLens.options.on=false;reply({op:'config'})});
    assert.equal(await result.count(),0);
    assert.ok(await source.isVisible());
    assert.equal(await source.getAttribute('data-tubelens-source'),null);
    if(chat)assert.equal(await source.evaluate(el=>el.style.color),'red');
    else assert.equal(await source.locator('a').getAttribute('href'),'#here');
  });
for(const chat of [false,true])test('switching '+(chat?'chat':'comment')+' order reuses the displayed translation',async t=>{
  const p=await socialFixture(t,{chat,originalFirst:true});
  const frame=chat?p.frameLocator('#chatframe'):p;
  const result=frame.locator('.tubelens-result'),source=frame.locator(chat?'#message':'#content-text');
  assert.ok(await result.evaluate(el=>el.previousElementSibling===el.ownerDocument.querySelector('#message,#content-text')));
  await result.evaluate(el=>el.dataset.kept='1');
  const first=await source.boundingBox(),second=await result.boundingBox();
  assert.ok(first.y+first.height<=second.y+1);
  const style=el=>[parseFloat(getComputedStyle(el).fontSize),getComputedStyle(el).color];
  const [size,color]=await result.evaluate(style);
  assert.ok((await source.evaluate(style))[0]>size);
  assert.equal(color,'rgb(100, 100, 107)');
  if(!chat){
    assert.ok((await p.locator('#attached').boundingBox()).y>=second.y+second.height-1);
    assert.equal(await source.locator('a').getAttribute('href'),'#here');
  }
  await p.evaluate(()=>order(false));
  assert.ok((await result.boundingBox()).y<(await source.boundingBox()).y);
  if(chat)await p.evaluate(()=>order(true));
  if(chat)assert.equal(await source.evaluate(el=>el.style.color),'red');
  assert.equal(await result.getAttribute('data-kept'),'1');
  assert.equal((await msgs(p)).length,1);
});
test('replacing the chat document leaves later comment rows usable',async t=>{
  const p=await socialFixture(t,{chat:true});
  await p.evaluate(()=>{
    document.querySelector('#chatframe').remove();
    document.body.innerHTML='<ytd-comments id="comments"><ytd-comment-view-model><div id="content-text">A new comment</div></ytd-comment-view-model></ytd-comments>';
    document.documentElement.dataset.tubelensReader='comments';reply({op:'config'});
  });
  await p.waitForFunction(()=>messages.length===2,null,{timeout:2350});
  assert.deepEqual((await msgs(p))[1].items,['A new comment']);
});

async function captionFixture(t,{shorts=false,dual=true,code='ja',duplicates=false,timedText=false}={}){
  const p=await fixture(t,{dual});
  await p.addScriptTag({path:file('captions.js')});
  await p.evaluate(({shorts,code,duplicates,timedText})=>{
    if(shorts){
      history.replaceState({},'','/shorts/abcdefghij1');
      document.documentElement.dataset.tubelensMode='feed';
      document.documentElement.removeAttribute('data-tubelens-ready');
      TubeLens.watch=false;
    }
    const player=document.getElementById('movie_player');
    const clones=[];
    if(duplicates){
      const slot=document.createElement('div');
      slot.id='carousel-player-slot';
      const carousel=document.createElement('div');
      carousel.id='player-shorts-container';
      player.before(carousel);carousel.append(slot);slot.append(player);
      for(const [where,id,hide] of [['before','abcdefghij1',true],['before','abcdefghij2',false],
        ['after','abcdefghij1',true],['after','abcdefghij2',false]]){
        const clone=document.createElement('div');
        clone.className='html5-video-player';
        clone.hidden=hide;
        clone.innerHTML='<video class="html5-main-video"></video><ytm-caption-window-renderer>別の字幕</ytm-caption-window-renderer>';
        carousel[where](clone);clones.push([clone,id]);
      }
    }
    const cue=code==='ko'?'안녕하세요':'こんにちは';
    player.innerHTML='<video></video>'+(shorts?'<ytm-caption-window-renderer>'+cue+'</ytm-caption-window-renderer>':
      '<div class="ytp-caption-window-container"><div class="caption-window"><span class="ytp-caption-segment">'+cue+'</span></div></div>');
    if(timedText){
      player.querySelector('.ytp-caption-window-container').remove();
      window.fetch=url=>new Promise(resolve=>{
        const name=new URL(url,location.href).searchParams.get('name');
        window.pendingTracks[name]=text=>resolve(new Response(JSON.stringify({
          events:[{tStartMs:0,dDurationMs:5000,segs:[{utf8:text}]}]
        })));
      });
      window.pendingTracks={};
      window.requestTrack=name=>fetch('/api/timedtext?v=abcdefghij1&lang=ja&vssid=.ja&name='+name);
    }
    TubeLens.video=()=>document.querySelector('video.html5-main-video,video');
    TubeLens.options.captions=true;
    const track={languageCode:code,vssId:'.'+code,name:'standard'};
    window.captionChoices=timedText?[track,{...track,name:'alternate'}]:[track];
    let selected=track,on=true;
    player.getPlayerResponse=()=>({videoDetails:window.video,
      captions:{playerCaptionsTracklistRenderer:{captionTracks:captionChoices}}});
    player.getOption=(_,key)=>key==='track'?selected:captionChoices;
    player.setOption=(_,key,value)=>{if(key==='track')selected=value;};
    player.isSubtitlesOn=()=>on;
    player.loadModule=()=>{on=true;};
    player.unloadModule=()=>{selected=null;on=false;};
    for(const [clone,id] of clones){
      for(const method of ['getOption','setOption','isSubtitlesOn','loadModule','unloadModule'])clone[method]=player[method];
      clone.getPlayerResponse=()=>({...player.getPlayerResponse(),videoDetails:{videoId:id}});
    }
    window.cc=Captions.create(shorts);
    cc.update();
  },{shorts,code,duplicates,timedText});
  if(timedText){
    await p.addScriptTag({path:file('page.js')});
    await p.evaluate(()=>document.dispatchEvent(new CustomEvent('tubelens-caption-read')));
  }
  await p.addScriptTag({path:file('translate.js')});
  await p.evaluate(()=>{TubeLensTranslate.bind(cc);reply({op:'reading',value:1})});
  return p;
}
test('Shorts reads video and cues from the current visible carousel player',async t=>{
  const p=await captionFixture(t,{shorts:true,duplicates:true});
  assert.deepEqual((await msgs(p)).map(m=>m.items),[['こんにちは']]);
  assert.deepEqual(await p.evaluate(()=>{
    const {player,videoElement}=cc.state();
    return [
      [...document.querySelectorAll('[data-tubelens-authored]')].map(el=>el.id),
      player?.contains(videoElement),videoElement===document.querySelector('video')
    ];
  }),[['movie_player'],true,false]);
});
test('the selected caption timeline survives a concurrent request for another track',async t=>{
  const p=await captionFixture(t,{timedText:true});
  await p.evaluate(async()=>{
    const selected=requestTrack('standard'),other=requestTrack('alternate');
    pendingTracks.standard('選んだ字幕');
    await selected;
    pendingTracks.alternate('別の字幕');
    await other;
  });
  await p.waitForFunction(()=>messages.length>0);
  assert.deepEqual((await msgs(p)).map(m=>m.items),[['選んだ字幕']]);
});
for(const shorts of [false,true])for(const dual of [false,true])
  test('only Korean is visible after caption translation, shorts='+shorts+', other originals='+dual,async t=>{
    const p=await captionFixture(t,{shorts,dual});
    const native=p.locator(shorts?'ytm-caption-window-renderer':'.ytp-caption-segment');
    assert.deepEqual((await msgs(p)).map(m=>[m.category,m.items]),[['captions',['こんにちは']]]);
    assert.ok(await native.isVisible());
    await p.evaluate(()=>{const m=messages[0];reply({op:'result',batch:m.batch,epoch:m.epoch,items:['안녕하세요']})});
    const layer=p.locator('#tubelens-subtitle');
    assert.ok(await layer.isVisible());
    assert.equal(await layer.textContent(),'안녕하세요');
    assert.equal(await layer.locator('div').count(),1);
    assert.ok(await native.isHidden());
    await p.evaluate(()=>order(true));
    assert.equal(await layer.textContent(),'안녕하세요');
    assert.equal((await msgs(p)).length,1);
    await p.evaluate(()=>{document.documentElement.setAttribute('data-tubelens-controls','');document.documentElement.setAttribute('data-tubelens-full','')});
    assert.equal(await layer.textContent(),'안녕하세요');
    assert.ok(await native.isHidden());
    await p.evaluate(()=>{TubeLens.options.on=false;reply({op:'config'})});
    assert.equal(await layer.count(),0);
    assert.ok(await native.isVisible());
    assert.equal(await native.textContent(),'こんにちは');
  });
test('foreign generated captions are translated only while allowed',async t=>{
  const p=await captionFixture(t,{code:'ko'});
  await p.evaluate(()=>{
    Object.assign(cc.state().tracks[0],{languageCode:'ja',kind:'asr'});
    document.querySelector('.ytp-caption-segment').textContent='こんにちは';
    reply({op:'config'});
  });
  assert.deepEqual(await msgs(p),[]);
  await p.evaluate(()=>{TubeLens.options.allowAutoCaptions=true;reply({op:'config'});cc.update();reply({op:'reading',value:1});});
  assert.deepEqual((await msgs(p)).map(m=>m.items),[['こんにちは']]);
  await p.evaluate(()=>{
    TubeLens.options.allowAutoCaptions=false;
    reply({op:'config'});
    const m=messages[0];reply({op:'result',batch:m.batch,epoch:m.epoch,items:['안녕하세요']});
  });
  assert.equal(await p.locator('#tubelens-subtitle').count(),0);
  assert.equal((await msgs(p)).length,1);
});
test('regional target captions skip the model even with ASR enabled',async t=>{
  const p=await captionFixture(t,{code:'ko-KR'});
  await p.evaluate(()=>{
    TubeLens.options.allowAutoCaptions=true;
    cc.state().tracks[0].kind='asr';
    reply({op:'config'});
  });
  await p.waitForTimeout(400);
  assert.deepEqual(await msgs(p),[]);
  assert.ok(await p.locator('.ytp-caption-segment').isVisible());
});
test('Korean authored captions stay visible and do not request translation',async t=>{
  const p=await captionFixture(t,{code:'ko'});
  assert.deepEqual(await msgs(p),[]);
  assert.ok(await p.locator('.ytp-caption-segment').isVisible());
  assert.equal(await p.locator('#tubelens-subtitle').count(),0);
});

for(const shorts of [false,true])test('rejects old same-language timed text and model results, shorts='+shorts,async t=>{
  const p=await captionFixture(t,{shorts});
  assert.deepEqual((await msgs(p)).map(m=>m.items),[['こんにちは']]);
  await p.evaluate(()=>{
    const old=cc.state();
    captionChoices.push({...captionChoices[0],name:'alternate'});
    cc.select(captionChoices[1]);
    const updated=cc.update();
    if(!updated.enabled||updated.selected===old.selected||updated.revision===old.revision)
      throw Error('The alternate caption track was not selected');
    const native=document.querySelector('.ytp-caption-segment,ytm-caption-window-renderer');
    native.remove();
    window.emitTrack=(name,text)=>document.dispatchEvent(new CustomEvent('tubelens-caption-data',{detail:JSON.stringify({
      id:'abcdefghij1',lang:'ja',track:{vss:'.ja',name},data:JSON.stringify({
        events:[{tStartMs:0,dDurationMs:5000,segs:[{utf8:text}]}]
      })
    })}));
    emitTrack('alternate','こんにちは');
    emitTrack('standard','古い字幕');
    emitTrack('', '不明な字幕');
    const first=messages[0];
    reply({op:'resultPartial',batch:first.batch,epoch:first.epoch,index:0,value:'이전 자막'});
    reply({op:'result',batch:first.batch,epoch:first.epoch,items:['이전 자막']});
  });
  await p.waitForFunction(()=>messages.length===2);
  assert.deepEqual((await msgs(p)).map(m=>m.items),[['こんにちは'],['こんにちは']]);
  assert.equal(await p.locator('#tubelens-subtitle').count(),0);
  await p.evaluate(()=>{const m=messages[1];reply({op:'result',batch:m.batch,epoch:m.epoch,items:['새 자막']});});
  assert.equal(await p.locator('#tubelens-subtitle').textContent(),'새 자막');
});

test('changing the app language preserves translated text and pending work',async t=>{
  const p=await fixture(t);
  await btn(p,'title').click();
  await btn(p,'description').click();
  await p.evaluate(()=>{
    done(0,'Translated title');
    TubeLens.options.uiLanguage='en';
    reply({op:'uiLanguage',uiLanguage:'en'});
  });
  assert.equal(await btn(p,'title').getAttribute('aria-label'),'Hide translation');
  assert.equal(await p.locator('#title .tl-translation').textContent(),'Translated title');
  await p.evaluate(()=>done(1,'Translated description'));
  assert.equal(await p.locator('#description .tl-translation').textContent(),'Translated description');
  assert.equal((await msgs(p)).length,2);
});

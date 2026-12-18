const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const asset=name=>path.join(__dirname,'../app/src/main/assets/mobile',name);
let browser;
test.before(async()=>{
  browser=await chromium.launch({headless:true,executablePath:process.env.TL_BROWSER,
    args:['--no-first-run','--disable-background-networking']});
});
test.after(async()=>{await browser?.close()});

async function fixture(t,{shorts=false,ahead=true,local=false,captions=false,reorder=false,collapsed=false,geometry=false,many=false,chat=false,heldChat=false,noInterval=false,startup=false}={}){
  const page=await browser.newPage({viewport:{width:400,height:700},offline:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
  const row=(text,attrs='')=>shorts?
    '<ytm-comment-renderer '+attrs+'><div class="comment-text">'+text+'</div></ytm-comment-renderer>':
    '<ytd-comment-view-model '+attrs+'><div id="content-text">'+text+'</div></ytd-comment-view-model>';
  const expander=shorts?'ytm-expandable-text':'ytd-text-inline-expander';
  const collapsedRow=(id,text,full)=>{
    const renderer=shorts?'ytm-comment-renderer':'ytd-comment-view-model';
    return '<'+renderer+' style="height:auto"><'+expander+' id="'+id+'" collapsed style="display:block">'+
      '<span '+(shorts?'class="comment-text"':'id="content-text"')+'>'+text+'</span>'+
      '<span id="expanded" hidden>'+full+'</span><button id="more" aria-expanded="false">Show more</button>'+
      '</'+expander+'></'+renderer+'>';
  };
  const clampedRow=()=>{
    const renderer=shorts?'ytm-comment-renderer':'ytd-comment-view-model';
    const identity=shorts?'class="comment-text"':'id="content-text"';
    const full='One long comment contains several words and wraps through multiple lines in the reader.';
    return '<'+renderer+' style="height:auto"><'+expander+' id="long-comment" collapsed style="display:block;width:125px">'+
      '<div '+identity+' style="font:16px/20px sans-serif;overflow:hidden;display:-webkit-box;'+
      '-webkit-box-orient:vertical;-webkit-line-clamp:2">'+full+'</div>'+
      '<button id="more" aria-expanded="false">Show more</button></'+expander+'></'+renderer+'>';
  };
  const rows=geometry?clampedRow():many?Array.from({length:7},(_,i)=>row('Visible comment '+(i+1))).join('')+
    '<div style="height:400px"></div>'+row('Outside the visible pane'):
    collapsed?
    collapsedRow('long-comment','Visible opening…','Visible opening and the rest of the long comment.')+
    collapsedRow('sensitive-comment','Public opening…','Public opening with a private address: author@example.test.'):
    '<div style="height:205px"></div>'+
    row('Visible first')+row('Visible second')+
    '<div style="height:0;overflow:hidden">'+row('Clipped unrelated')+'</div>'+
    '<div style="height:1px;overflow:auto">'+row('Another scroll pane')+'</div>'+
    row('Hidden message','aria-hidden="true"')+row('Contact sample@example.test')+
    Array.from({length:8},(_,i)=>row('Upcoming comment '+(i+1),
      reorder&&i===6?'style="position:relative;top:-35px"':'')).join('')+
    '<div style="height:300px"></div>'+row('Far below');
  await page.route('**/*',r=>{
    const body=/^\/live_chat(?:_replay)?$/.test(new URL(r.request().url()).pathname)?
      '<!doctype html><div style="height:45px"></div>'+
      Array.from({length:heldChat?0:7},(_,i)=>'<yt-live-chat-text-message-renderer style="display:block;height:20px">'+
        '<span id="message">Live message '+(i+1)+'</span></yt-live-chat-text-message-renderer>').join('')+
      '<div style="height:300px"></div><yt-live-chat-text-message-renderer><span id="message">Offscreen chat</span></yt-live-chat-text-message-renderer>':
      '<!doctype html><html data-tubelens-reader="'+(chat?'chat':'comments')+'" data-ink-reader="'+(chat?'chat':'comments')+'"><body>'+
      '<style>#pane{display:block;position:fixed;top:110px;left:20px;width:340px;height:240px;overflow:auto}'+
      'ytd-comment-view-model,ytm-comment-renderer{display:block;height:20px}</style>'+
      (chat?'<iframe id="chatframe" src="'+(heldChat?'/live_chat_replay':'/live_chat')+'" style="width:340px;height:240px"></iframe>':
        shorts?'<aside data-tl-discussion="abcdefghij0">'+row('Old video comment')+'</aside>'+
          '<section id="active" data-tl-discussion="abcdefghij1"><div id="pane">'+rows+'</div></section>':
          '<ytd-watch-flexy video-id="abcdefghij1"><ytd-comments id="comments"><div id="pane">'+rows+'</div></ytd-comments></ytd-watch-flexy>')+
      '<div id="movie_player" data-tubelens-authored data-ink-authored><video></video></div></body></html>';
    return r.fulfill({contentType:'text/html; charset=utf-8',body});
  });
  await page.goto('https://example.invalid/'+(shorts?'shorts/abcdefghij1':'watch?v=abcdefghij1'));
  await page.evaluate(({shorts,ahead,local,captions,chat,noInterval,startup})=>{
    if(noInterval)window.setInterval=()=>0;
    window.nativePartial=(request,index,value,epoch=1)=>{
      receive({op:'resultPartial',epoch,batch:requests[request].batch,index,value});
    };
    window.requests=[];
    window.pendingReports=[];
    window.nativeReply=(index,{wait=0,note='',items}={})=>{
      const m=requests[index];
      receive({op:'result',epoch:1,batch:m.batch,wait,note,items:items??m.items.map(text=>'Translated '+text)});
    };
    const clip=document.querySelector('video');
    if(startup){
      window.testReadyState=1;
      Object.defineProperties(clip,{
        currentSrc:{value:'blob:https://example.invalid/watch-fixture'},
        readyState:{get:()=>window.testReadyState}
      });
    }
    const app={watch:!shorts,debug:true,log(){},rect(){},on(fn){window.receive=fn},video:()=>clip,
      send(kind,m){
        if(kind==='translate')requests.push(m);
        if(kind==='commentPending')pendingReports.push(m.active);
      },
      options:{on:true,dual:true,epoch:1,comments:true,commentAhead:ahead,localModel:local,captions,chat}};
    window.TubeLens=window.Ink=app;
    window.options=app.options;
    window.track={languageCode:'en'};
  },{shorts,ahead,local,captions,chat,noInterval,startup});
  for(const file of ['track.js','captions.js','translate.js'])await page.addScriptTag({path:asset(file)});
  await page.evaluate(captions=>{
    const translation=typeof TubeLensTranslate==='undefined'?InkTranslate:TubeLensTranslate;
    const {key}=Captions.create();
    translation.bind({key,state:()=>({video:'abcdefghij1',revision:1,enabled:captions,tracks:[track],
      selected:key(track),player:document.querySelector('#movie_player'),videoElement:document.querySelector('video')})});
    receive({op:'config'});
  },captions);
  return page;
}
const requests=page=>page.evaluate(()=>window.requests.map(({category,items})=>[category,items]));

test('watch comment work starts on loadeddata and keeps working during later buffering',async t=>{
  const page=await fixture(t,{startup:true,noInterval:true});
  await page.locator('#pane').evaluate(pane=>pane.insertAdjacentHTML('beforeend',
    '<ytd-comment-view-model><div id="content-text">A new comment</div></ytd-comment-view-model>'));
  await page.waitForTimeout(180);
  assert.deepEqual(await requests(page),[]);
  await page.evaluate(()=>{
    window.testReadyState=2;
    document.querySelector('video').dispatchEvent(new Event('loadeddata'));
  });
  await page.waitForFunction(()=>window.requests.some(r=>r.category==='comments'));
  await page.evaluate(()=>{
    window.nativeReply(0);
    window.testReadyState=1;
    document.querySelector('#pane').insertAdjacentHTML('afterbegin',
      '<ytd-comment-view-model><div id="content-text">Visible during buffering</div></ytd-comment-view-model>');
  });
  await page.waitForFunction(()=>window.requests.some(r=>r.items.includes('Visible during buffering')),null,{timeout:5500});
});
const visible=['Visible first','Visible second'];
const next=Array.from({length:6},(_,i)=>'Upcoming comment '+(i+1));
const waitForBatch=(page,count)=>page.waitForFunction(n=>window.requests.length>=n,count,{timeout:5500});

for(const shorts of [false,true])test((shorts?'Shorts':'Watch')+' prepares six nearby comments after the visible ones',async t=>{
  const p=await fixture(t,{shorts});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',[...visible,...next]]]);
  await p.evaluate(()=>nativeReply(0));
  await p.waitForFunction(()=>document.querySelectorAll('.tubelens-result,.ink-result').length===2);
  await p.waitForTimeout(1100);
  assert.equal((await requests(p)).length,1);
  await p.evaluate(()=>document.querySelector('#pane').scrollTop=243);
  await p.waitForFunction(()=>[...document.querySelectorAll('.tubelens-result,.ink-result')].some(n=>n.textContent==='Translated Upcoming comment 1'));
  assert.equal((await requests(p)).flatMap(([,items])=>items).filter(text=>text===next[0]).length,1);
});

test('the closest rows by layout take priority over DOM order',async t=>{
  const p=await fixture(t,{reorder:true});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',[...visible,...next.slice(0,5),'Upcoming comment 7']]]);
});

test('lookahead needs explicit opt-in, while visible translation still works',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',visible]]);
  await p.evaluate(()=>nativeReply(0));
  await p.waitForTimeout(1000);
  assert.equal((await requests(p)).length,1);
});

test('dismissing or replacing the active Shorts discussion stops requests',async t=>{
  const p=await fixture(t,{shorts:true,local:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>{
    document.querySelector('#active').setAttribute('aria-hidden','true');
    nativeReply(0,{items:[],note:'busy',wait:150});
  });
  await p.waitForTimeout(1000);
  assert.deepEqual(await requests(p),[['comments',[visible[0]]]]);
  await p.evaluate(()=>{
    document.querySelector('#active').removeAttribute('aria-hidden');
    history.pushState(null,'','/shorts/abcdefghij2');
  });
  await p.waitForTimeout(1000);
  assert.equal((await requests(p)).length,1);
  await p.evaluate(()=>{document.querySelector('#active').dataset.tlDiscussion='abcdefghij2'});
  await waitForBatch(p,2);
  assert.deepEqual((await requests(p))[1],['comments',[visible[0]]]);
});

test('busy and partial replies leave the single local slot for the current rows',async t=>{
  const p=await fixture(t,{local:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>{
    document.querySelector('#pane').scrollTop=287;
    nativeReply(0,{items:[],note:'busy',wait:450});
  });
  await waitForBatch(p,2);
  await p.evaluate(()=>nativeReply(1,{items:['']}));
  await waitForBatch(p,3);
  assert.deepEqual(await requests(p),[
    ['comments',[visible[0]]],['comments',[next[0]]],['comments',[next[1]]]
  ]);
});

test('a distant caption leaves the local slot open for a visible comment, with current cues still first',async t=>{
  const p=await fixture(t,{local:true,captions:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>{
    document.dispatchEvent(new CustomEvent('tubelens-caption-data',{detail:JSON.stringify({
      id:'abcdefghij1',lang:'en',
      data:JSON.stringify({events:[{tStartMs:15000,dDurationMs:5000,segs:[{utf8:'Future subtitle'}]}]})
    })}));
    nativeReply(0);
  });
  await waitForBatch(p,2);
  assert.deepEqual((await requests(p))[1],['comments',[visible[1]]]);
  await p.evaluate(()=>{
    Object.defineProperty(document.querySelector('video'),'currentTime',{value:17});
    nativeReply(1);
  });
  await waitForBatch(p,3);
  assert.deepEqual((await requests(p))[2],['captions',['Future subtitle']]);
});

for(const note of ['invalid_rows','refused','safety']){
  test('cloud '+note+' skips previously attempted rows and translates new rows',async t=>{
    const p=await fixture(t,{shorts:true,ahead:false});
    await waitForBatch(p,1);
    await p.evaluate(note=>{
      nativeReply(0,{items:note==='invalid_rows'?[]:requests[0].items,note});
      const pane=document.querySelector('#pane');
      const copy=pane.querySelector('ytm-comment-renderer').cloneNode(true);
      copy.querySelector('.comment-text').textContent='New visible comment';
      const first=pane.querySelector('ytm-comment-renderer');
      first.replaceWith(copy,first.cloneNode(true));
    },note);
    await waitForBatch(p,2);
    assert.deepEqual(await requests(p),[['comments',visible],['comments',['New visible comment']]]);
  });
}

test('visible comments keep the pending signal through busy and streaming replies',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0,{items:[],note:'busy',wait:800}));
  await waitForBatch(p,2);
  await p.evaluate(()=>nativePartial(1,0,'Translated first'));
  await p.waitForFunction(()=>document.querySelector('.tubelens-result,.ink-result')?.textContent==='Translated first');
  assert.ok((await p.evaluate(()=>pendingReports)).every(Boolean));
  await p.evaluate(()=>nativeReply(1,{items:['Translated first','Translated second']}));
  await p.waitForFunction(()=>pendingReports.at(-1)===false);
  assert.equal(await p.locator('.tubelens-result,.ink-result').count(),2);
});

test('paused account holds newly discovered comments until config refresh',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  await p.evaluate(()=>{
    nativeReply(0,{items:[],note:'paused'});
    document.querySelector('#pane').scrollTop=243;
  });
  await p.waitForTimeout(1000);
  assert.equal((await requests(p)).length,1);
  await p.evaluate(()=>receive({op:'config'}));
  await waitForBatch(p,2);
  assert.ok((await requests(p))[1][1].includes('Upcoming comment 1'));
});

test('server rediscovery retries have increasing delays and stop after two attempts',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  for(const [i,delay] of [1000,2000].entries()){
    const started=Date.now();
    await p.evaluate(index=>nativeReply(index,{items:[],note:'server'}),i);
    await waitForBatch(p,i+2);
    assert.ok(Date.now()-started>=delay-25);
  }
  await p.evaluate(()=>nativeReply(2,{items:[],note:'server'}));
  await p.waitForTimeout(1100);
  assert.deepEqual(await requests(p),Array.from({length:3},()=>['comments',visible]));
});

test('closing the discussion clears the pending signal for an in-flight request',async t=>{
  const p=await fixture(t,{shorts:true,ahead:false});
  await waitForBatch(p,1);
  await p.evaluate(()=>document.querySelector('#active').hidden=true);
  await p.waitForFunction(()=>pendingReports.at(-1)===false);
  await p.evaluate(()=>nativeReply(0));
  assert.equal(await p.locator('.tubelens-result,.ink-result').count(),0);
  assert.equal(await p.evaluate(()=>pendingReports.at(-1)),false);
});

test('a rate-limit response clears the pending signal without marking comments translated',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0,{items:[],note:'limit',wait:15000}));
  await p.waitForFunction(()=>pendingReports.at(-1)===false);
  assert.equal(await p.locator('.tubelens-result,.ink-result').count(),0);
});

for(const shorts of [false,true])test((shorts?'Shorts':'Watch')+' uses one full translation and follows the native fold in either order',async t=>{
  const p=await fixture(t,{shorts,ahead:false,collapsed:true,noInterval:true});
  const source='Visible opening and the rest of the long comment.';
  const result='Opening words then the full translated body, including the final sentence.';
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',[source]]]);
  await p.evaluate(result=>nativeReply(0,{items:[result]}),result);
  const translated=p.locator('.tubelens-result,.ink-result');
  const button=p.locator('#long-comment #more');
  await translated.waitFor();
  const preview=await translated.textContent();
  assert.match(preview,/^Opening words.*…$/);
  assert.ok(result.startsWith(preview.slice(0,-1)));
  assert.equal(await translated.evaluate(n=>n.nextElementSibling?.id),'long-comment');
  await p.evaluate(()=>{
    const panel=document.querySelector('#long-comment'),button=panel.querySelector('#more');
    button.addEventListener('click',()=>{
      const open=button.getAttribute('aria-expanded')==='false';
      panel.toggleAttribute('collapsed',!open);
      button.setAttribute('aria-expanded',String(open));
      panel.querySelector('span').hidden=open;
      panel.querySelector('#expanded').hidden=!open;
      button.textContent=open?'Show less':'Show more';
    });
  });
  await button.click();
  await p.waitForFunction(result=>document.querySelector('.tubelens-result,.ink-result')?.textContent===result,result);
  await p.evaluate(()=>{options.originalFirst=true;receive({op:'displayOrder'});});
  assert.equal(await translated.evaluate(n=>n.previousElementSibling?.id),'long-comment');
  await button.click();
  await p.waitForFunction(preview=>document.querySelector('.tubelens-result,.ink-result')?.textContent===preview,preview);
  assert.equal(await button.evaluate(n=>n===document.activeElement),true);
  assert.deepEqual(await requests(p),[['comments',[source]]]);
});

for(const shorts of [false,true])test((shorts?'Shorts':'Watch')+' matches a native CSS line clamp when there is no separate preview',async t=>{
  const p=await fixture(t,{shorts,ahead:false,geometry:true,noInterval:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0));
  const translated=p.locator('.tubelens-result,.ink-result');
  await translated.waitFor();
  assert.equal(await translated.evaluate(n=>n.style.webkitLineClamp),'2');
  // A period in a complete sentence is punctuation, not a hidden continuation.
  assert.equal(await translated.textContent(),'Translated '+(await requests(p))[0][1][0]);
  await p.evaluate(()=>{
    const panel=document.querySelector('#long-comment'),button=panel.querySelector('#more');
    button.addEventListener('click',()=>{
      const open=button.getAttribute('aria-expanded')==='false';
      panel.toggleAttribute('collapsed',!open);
      button.setAttribute('aria-expanded',String(open));
      panel.firstElementChild.style.webkitLineClamp=open?'none':'2';
    });
  });
  const toggle=p.locator('#long-comment #more');
  await toggle.click();
  await p.waitForFunction(()=>!document.querySelector('.tubelens-result,.ink-result')?.style.webkitLineClamp);
  await toggle.click();
  await p.waitForFunction(()=>document.querySelector('.tubelens-result,.ink-result')?.style.webkitLineClamp==='2');
  assert.equal((await requests(p)).length,1);
});

test('three visible comments start first and partial results send the rest without waiting for the final reply',async t=>{
  const p=await fixture(t,{many:true,ahead:false,noInterval:true});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',['Visible comment 1','Visible comment 2','Visible comment 3']]]);
  assert.deepEqual(await p.evaluate(()=>requests.map(({partial,video})=>({partial,video}))),
    [{partial:true,video:'abcdefghij1'}]);
  await p.evaluate(()=>{
    nativePartial(0,0,'Wrong epoch',0);
    nativePartial(0,9,'Invalid row');
    nativePartial(0,1,'Translated second');
  });
  await p.waitForFunction(()=>document.querySelector('.tubelens-result,.ink-result')?.textContent==='Translated second');
  await waitForBatch(p,2);
  assert.deepEqual((await requests(p))[1],['comments',['Visible comment 4','Visible comment 5','Visible comment 6','Visible comment 7']]);
  assert.ok((await p.evaluate(()=>pendingReports)).every(Boolean));
  await p.evaluate(()=>{
    nativeReply(1);
    nativeReply(0,{items:['Translated first','','Translated third']});
  });
  const results=p.locator('.tubelens-result,.ink-result');
  await p.waitForFunction(()=>document.querySelectorAll('.tubelens-result,.ink-result').length===7);
  assert.equal(await results.nth(1).textContent(),'Translated second');
  assert.deepEqual(await p.evaluate(()=>pendingReports),[true,false]);
  assert.equal((await requests(p)).length,2);
});

test('comment mutations wake the scanner and route changes discard late batches',async t=>{
  const p=await fixture(t,{ahead:false,noInterval:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0));
  await p.evaluate(()=>{
    document.querySelector('#pane #content-text').textContent='Newly loaded comment';
  });
  await waitForBatch(p,2);
  assert.deepEqual((await requests(p))[1],['comments',['Newly loaded comment']]);
  await p.evaluate(()=>{
    history.pushState(null,'','/watch?v=abcdefghij2');
    nativePartial(1,0,'Stale partial');
    nativeReply(1,{items:['Stale final']});
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  assert.equal(await p.locator('.tubelens-result,.ink-result').count(),0);
  assert.equal((await requests(p)).length,2);
});

test('live chat prioritizes the newest visible messages, handles recycled rows and ignores hidden frames',async t=>{
  const p=await fixture(t,{chat:true,noInterval:true});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['chat',['Live message 7','Live message 6','Live message 5']]]);
  const results=p.frameLocator('#chatframe').locator('.tubelens-result,.ink-result');
  await p.evaluate(()=>nativePartial(0,0,'Translated seventh'));
  await results.waitFor();
  assert.equal(await results.textContent(),'Translated seventh');
  await waitForBatch(p,2);
  assert.deepEqual((await requests(p))[1],['chat',['Live message 4','Live message 3','Live message 2','Live message 1']]);
  await p.evaluate(()=>{
    const frame=document.querySelector('#chatframe');
    nativeReply(0);
  });
  assert.equal(await results.first().textContent(),'Translated Live message 5');
  assert.equal(await results.last().textContent(),'Translated Live message 7');
  await p.evaluate(()=>{
    const frame=document.querySelector('#chatframe');
    frame.contentDocument.querySelectorAll('#message')[6].textContent='Recycled message';
    frame.hidden=true;
    nativePartial(1,0,'Hidden result');
  });
  await results.waitFor({state:'detached'});
  assert.equal((await requests(p)).length,2);
});

test('held chat is sent only from the visible enabled reader and paints after release',async t=>{
  const p=await fixture(t,{chat:true,heldChat:true,noInterval:true});
  await p.evaluate(()=>{
    const frame=document.querySelector('#chatframe'),doc=frame.contentDocument;
    const held=new Set();
    const delay={heldChat:root=>root===doc?[...held]:[],isChatHeld:row=>held.has(row)};
    window.TLMobileDelay={current:()=>delay};
    const add=(text,{deleted=false,wait=true}={})=>{
      const row=doc.createElement('yt-live-chat-text-message-renderer');
      row.style.cssText='height:20px;display:block';
      const source=doc.createElement('span');
      source.id='message';
      source.textContent=text;
      row.append(source);
      if(deleted)row.setAttribute('is-deleted','');
      if(wait){row.style.setProperty('display','none','important');held.add(row);}
      doc.body.insertBefore(row,doc.body.children[1]);
      return row;
    };
    window.releaseChat=()=>{
      for(const row of held)row.style.setProperty('display','block');
      held.clear();
      TubeLensTranslate.chatRowsChanged();
    };
    frame.hidden=true;
    add('Held chat message');
    add('Held chat message');
    add('Deleted message',{deleted:true});
    add('Contact name@example.test');
    add('Visible chat message',{wait:false});
    TubeLensTranslate.chatRowsChanged();
  });
  await p.waitForTimeout(100);
  assert.deepEqual(await requests(p),[]);
  await p.evaluate(()=>{
    document.querySelector('#chatframe').hidden=false;
    options.chat=false;
    receive({op:'config'});
  });
  assert.deepEqual(await requests(p),[]);
  await p.evaluate(()=>{options.chat=true;receive({op:'config'});});
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['chat',['Visible chat message','Held chat message']]]);
  await p.evaluate(()=>{nativePartial(0,1,'Prepared translation');});
  const results=p.frameLocator('#chatframe').locator('.tubelens-result');
  await p.waitForTimeout(100);
  assert.equal(await results.count(),0);
  await p.evaluate(()=>releaseChat());
  await p.waitForFunction(()=>document.querySelector('#chatframe').contentDocument.querySelectorAll('.tubelens-result').length===2);
  assert.deepEqual(await results.allTextContents(),['Prepared translation','Prepared translation']);
  assert.equal((await requests(p)).length,1);
});

test('timed text captured before the first frame paints completed cues before the final reply',async t=>{
  const p=await fixture(t,{captions:true,noInterval:true,ahead:false,startup:true});
  await p.evaluate(()=>{
    const v=document.querySelector('video');
    Object.defineProperty(v,'currentTime',{value:1});
    document.dispatchEvent(new CustomEvent('tubelens-caption-data',{detail:JSON.stringify({
      id:'abcdefghij1',lang:'en',
      data:JSON.stringify({events:[
        {tStartMs:0,dDurationMs:5000,segs:[{utf8:'Current subtitle'}]},
        {tStartMs:59000,dDurationMs:5000,segs:[{utf8:'Fifty-nine second subtitle'}]}
      ]})
    })}));
    v.dispatchEvent(new Event('seeked'));
  });
  assert.equal((await requests(p)).some(([category])=>category==='captions'),false);
  await p.evaluate(()=>{
    window.testReadyState=2;
    document.querySelector('video').dispatchEvent(new Event('loadeddata'));
  });
  await p.waitForFunction(()=>requests.some(m=>m.category==='captions'));
  const [index,items]=await p.evaluate(()=>{
    const index=requests.findIndex(m=>m.category==='captions');
    return [index,requests[index].items];
  });
  assert.deepEqual(items,['Current subtitle','Fifty-nine second subtitle']);
  await p.evaluate(index=>nativePartial(index,0,'Translated current subtitle'),index);
  const layer=p.locator('#tubelens-subtitle,#ink-subtitle');
  await layer.waitFor();
  assert.equal(await layer.textContent(),'Translated current subtitle');
});

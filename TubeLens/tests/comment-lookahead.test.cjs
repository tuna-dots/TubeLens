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

async function fixture(t,{shorts=false,ahead=true,local=false,captions=false,reorder=false,collapsed=false}={}){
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
    return '<'+renderer+'><'+expander+' id="'+id+'" style="display:block;height:16px;overflow:hidden">'+
      '<span '+(shorts?'class="comment-text"':'id="content-text"')+'>'+text+'</span>'+
      '<span id="expanded" hidden>'+full+'</span><button>Show more</button>'+
      '</'+expander+'></'+renderer+'>';
  };
  const rows=collapsed?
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
  await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:
    '<!doctype html><html data-tubelens-reader="comments" data-ink-reader="comments"><body>'+
    '<style>#pane{display:block;position:fixed;top:110px;left:20px;width:340px;height:240px;overflow:auto}'+
    'ytd-comment-view-model,ytm-comment-renderer{display:block;height:20px}</style>'+
    (shorts?'<aside data-tl-discussion="abcdefghij0">'+row('Old video comment')+'</aside>'+
      '<section id="active" data-tl-discussion="abcdefghij1"><div id="pane">'+rows+'</div></section>':
      '<ytd-comments id="comments"><div id="pane">'+rows+'</div></ytd-comments>')+
    '<div data-tubelens-authored data-ink-authored><video></video></div></body></html>'}));
  await page.goto('https://example.invalid/'+(shorts?'shorts/abcdefghij1':'watch?v=abcdefghij1'));
  await page.evaluate(({shorts,ahead,local,captions})=>{
    window.requests=[];
    window.pendingReports=[];
    window.nativeReply=(index,{wait=0,note='',items}={})=>{
      const m=requests[index];
      receive({op:'result',epoch:1,batch:m.batch,wait,note,items:items??m.items.map(text=>'Translated '+text)});
    };
    const clip=document.querySelector('video');
    const app={watch:!shorts,debug:true,log(){},rect(){},on(fn){window.receive=fn},video:()=>clip,
      send(kind,m){
        if(kind==='translate')requests.push(m);
        if(kind==='commentPending')pendingReports.push(m.active);
      },
      options:{on:true,dual:true,epoch:1,comments:true,commentAhead:ahead,localModel:local,captions}};
    window.TubeLens=window.Ink=app;
    window.options=app.options;
    window.Captions={allowed:()=>true,manual:()=>true,lang:t=>t.languageCode,language:l=>l,generated:()=>false};
    window.track={languageCode:'en'};
  },{shorts,ahead,local,captions});
  for(const file of ['track.js','translate.js'])await page.addScriptTag({path:asset(file)});
  await page.evaluate(captions=>{
    const translation=typeof TubeLensTranslate==='undefined'?InkTranslate:TubeLensTranslate;
    translation.bind({key:()=>track.languageCode,state:()=>({enabled:captions,tracks:[track],selected:'en'})});
    receive({op:'config'});
  },captions);
  return page;
}
const requests=page=>page.evaluate(()=>window.requests.map(({category,items})=>[category,items]));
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

test('a malformed cloud comment batch shrinks on a fresh scan without blocking other rows',async t=>{
  const p=await fixture(t,{shorts:true});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0,{items:[],note:'invalid_rows'}));
  await waitForBatch(p,2);
  const [first,second]=await requests(p);
  assert.equal(second[1].length,Math.ceil(first[1].length/2));
  assert.deepEqual(second[1].slice(0,2),visible);
});

test('visible comments keep the pending signal through busy and partial replies',async t=>{
  const p=await fixture(t,{ahead:false});
  await waitForBatch(p,1);
  await p.evaluate(()=>nativeReply(0,{items:[],note:'busy',wait:800}));
  await waitForBatch(p,2);
  await p.evaluate(()=>nativeReply(1,{items:['Translated first','']}));
  await p.waitForFunction(()=>document.querySelector('.tubelens-result,.ink-result')?.textContent==='Translated first');
  await waitForBatch(p,3);
  assert.deepEqual((await requests(p))[2],['comments',[visible[1]]]);
  assert.ok((await p.evaluate(()=>pendingReports)).every(Boolean));
  await p.evaluate(()=>nativeReply(2));
  await p.waitForFunction(()=>pendingReports.at(-1)===false);
  assert.equal(await p.locator('.tubelens-result,.ink-result').count(),2);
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

for(const shorts of [false,true])test((shorts?'Shorts':'Watch')+' translates the loaded full body without expanding',async t=>{
  const p=await fixture(t,{shorts,ahead:false,collapsed:true});
  const source='Visible opening and the rest of the long comment.';
  await waitForBatch(p,1);
  assert.deepEqual(await requests(p),[['comments',[source]]]);
  await p.evaluate(()=>nativeReply(0));
  const translated=p.locator('.tubelens-result,.ink-result');
  await translated.waitFor();
  assert.equal(await translated.textContent(),'Translated '+source);
  assert.equal(await translated.evaluate(n=>n.nextElementSibling?.id),'long-comment');
  assert.equal(await p.locator('#long-comment #expanded').evaluate(n=>n.hidden),true);
  await p.evaluate(()=>{
    options.originalFirst=true;
    receive({op:'displayOrder'});
  });
  assert.equal(await translated.evaluate(n=>n.previousElementSibling?.id),'long-comment');
  assert.equal(await p.locator('#long-comment #expanded').evaluate(n=>n.hidden),true);
});

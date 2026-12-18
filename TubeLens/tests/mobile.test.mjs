import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=file=>readFileSync(new URL('../app/src/main/assets/mobile/'+file,import.meta.url),'utf8');
function lib(file,name) {
  return vm.runInNewContext(source(file)+'\n;'+name,{URL,console});
}
const C=lib('captions.js','Captions'),T=lib('track.js','TubeLensTrack');
test('player labels cover the device languages and fall back for fixtures and unsupported locales',()=>{
  const options={};
  const labels=vm.runInNewContext(source('player-labels.js')+'\nTubeLensPlayerText',{TubeLens:{options}});
  assert.equal(labels.get('pause'),'일시정지');
  for(const locale of ['ko','en','ja','zh-Hans','zh-Hant','es','pt','de','fr','ru','it','tr','ar','vi','id','hi','th']){
    options.uiLanguage=locale;
    assert.equal(labels.language(),locale);
    for(const key of ['play','pause','quality','shortsPosition','homeSettings','recommendation','noRelated'])assert.ok(labels.get(key),locale+' '+key);
    assert.match(labels.get('currentQuality','1080p'),/1080p/);
    assert.ok(!labels.get('speedValue',1.25).includes('{value}'));
  }
  options.uiLanguage='nl';
  assert.equal(labels.get('pause'),'Pause');
});
const manual=languageCode=>({languageCode,vssId:'.'+languageCode});
for(const shorts of [false,true])test('live caption preferences switch the player and preserve CC off, shorts='+shorts,()=>{
  const generated={languageCode:'es',kind:'asr',vssId:'a.es'};
  let tracks=[generated],current=generated,on=true;
  const options={target:'ko',captionPriority:['es','ja'],allowAutoCaptions:false};
  const video={getClientRects:()=>[1],closest:()=>null};
  const player={
    getPlayerResponse:()=>({videoDetails:{videoId:'fixture'},captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}}),
    getOption:(_,k)=>k==='track'?current:tracks,
    setOption:(_,k,value)=>{assert.equal(k,'track');current=value;on=true;},
    loadModule:()=>{},unloadModule:()=>{current=null;on=false;},
    isSubtitlesOn:()=>on,matches:()=>false,toggleAttribute(){},removeAttribute(){},
    querySelector:()=>video,closest:()=>null,getClientRects:()=>[1],
    getBoundingClientRect:()=>({top:0,left:0,bottom:300,right:300})
  };
  const location=new URL('https://www.youtube.com/'+(shorts?'shorts/fixture':'watch?v=fixture'));
  const document={querySelector:()=>player,querySelectorAll:()=>[player]};
  const cc=vm.runInNewContext(source('captions.js')+'\nCaptions.create('+shorts+')',
    {URL,location,document,innerWidth:360,innerHeight:720,
      getComputedStyle:()=>({visibility:'visible'}),TubeLens:{options,log:msg=>assert.fail(msg)},setTimeout(){}});
  const states=[];
  cc.onIndicator(()=>states.push(cc.state().enabled));
  if(!shorts){
    video.readyState=1;video.currentSrc='blob:starting';
    cc.update();
    assert.equal(on,true,'leave the player alone while it loads the first frame');
    assert.equal(cc.state().video,'fixture');
    video.readyState=2;
  }
  cc.update();assert.equal(on,false);
  options.allowAutoCaptions=true;
  cc.update();assert.equal(current.kind,'asr');
  assert.equal(cc.update().enabled,true);
  assert.equal(states.at(-1),true);
  const events=states.length;
  cc.update();assert.equal(states.length,events);
  cc.select('off');assert.equal(states.at(-1),false);
  cc.select(generated);
  tracks=[generated,manual('ko'),manual('ja')];
  options.captionPriority=['ja','es'];
  cc.update();assert.equal(current.languageCode,'ja');
  options.captionPriority=[];
  cc.update();assert.equal(current.languageCode,'ko');
  tracks=[{languageCode:'en'},{languageCode:'en-US'}];
  current=tracks[0];options.captionPriority=['en'];
  assert.equal(cc.update().enabled,true);
  tracks.push({languageCode:'en'});
  assert.equal(cc.update().enabled,false);
  cc.select('off');options.allowAutoCaptions=false;
  cc.update();assert.equal(on,false);
});
test('caption resolution prefers exact tags among candidates with matching selectors',()=>{
  const exact={languageCode:'en'},regional={languageCode:'en-US'},duplicate={languageCode:'en'};
  assert.equal(C.resolve('en',false,{},[regional,exact]),exact);
  assert.equal(C.resolve('en-us',false,{},[exact,regional]),regional);
  assert.equal(C.resolve('en',false,{},[regional,exact,duplicate]),undefined);
  const identified={...regional,id:'alternate'},conflicting={...exact,id:'standard'};
  assert.equal(C.resolve('en',false,{id:'alternate'},[exact,identified]),identified);
  assert.equal(C.resolve('en',false,{id:'alternate'},[conflicting,regional]),regional);
});
test('custom source order is independent of target and generated captions are opt-in fallback',()=>{
  const generated={languageCode:'ja',kind:'asr',vssId:'a.ja'};
  const translated={...generated,tlang:'ko'};
  const rows=[generated,manual('fr'),manual('ko'),manual('en-GB'),manual('ja'),translated];
  const codes=auto=>Array.from(C.sorted(rows,'ko',['en','ja'],auto),x=>x.vssId);
  assert.deepEqual(codes(false),['.en-GB','.ja','.fr','.ko']);
  assert.deepEqual(codes(true),['.en-GB','.ja','.fr','.ko','a.ja']);
  assert.equal(C.sorted([generated,translated],'ko',[],true)[0],generated);
  assert.equal(C.allowed({...generated,baseUrl:'https://x/?tlangCode=de'},true),false);
  assert.equal(C.allowed(generated,'true'),false);
});
test('manual priority incl. regional languages and sole non-preferred tracks',()=>{
  const rows=['es','en-GB','fr','ja','ko-KR'].map(manual);
  assert.deepEqual(Array.from(C.sorted(rows),x=>x.languageCode),['ko-KR','ja','en-GB','es','fr']);
  assert.deepEqual(Array.from(C.sorted([manual('pt-BR')]),x=>x.languageCode),['pt-BR']);
  assert.equal(C.sorted([]).length,0);
});
test('authored captions prefer the selected regional language and writing system',()=>{
  const rows=['ko','ja','en','zh','zh-CN','zh-HK','es-419','in-ID'].map(manual);
  rows.unshift({...manual('zh-Hant'),kind:'asr'},{...manual('es'),tlang:'es'});
  for(const [target,first] of [['zh-Hant','zh-HK'],['zh-Hans','zh-CN'],['es','es-419'],['id','in-ID']]){
    const sorted=Array.from(C.sorted(rows,target),x=>x.languageCode);
    assert.equal(sorted[0],first);
    assert.deepEqual(sorted.slice(1,4),['ko','ja','en']);
    assert.equal(sorted.length,8);
  }
  assert.equal(C.language('zh_Hant_CN'),'zh-Hant');
  assert.equal(C.language('zh'),'zh');
});
for(const flag of [{kind:'asr'},{kind:'ASR'},{vssId:'a.ko'},{isAutoGenerated:true},
  {is_auto_generated:true},{vssId:undefined,vss_id:'a.en'},{tlang:'ko'},
  {baseUrl:'https://www.youtube.com/api/timedtext?v=abc&kind=asr'},{base_url:'https://a.invalid/?tlang=es'},
  {translationLanguage:{languageCode:'ja'}},{translation_language:'ko'},{isTranslated:true},{is_translated:true}]){
  test('reject generated or translated track '+JSON.stringify(flag),()=>{
    const row={...manual('ko'),...flag};
    assert.equal(C.manual(row),false);
    assert.equal(C.sorted([row,manual('ja')])[0].languageCode,'ja');
    assert.equal(C.sorted([row]).length,0);
  });
}
test('timed-text adapters support JSON3 and WebVTT without inserting HTML',()=>{
  const raw=JSON.stringify({events:[{tStartMs:4200,dDurationMs:1800,segs:[{utf8:'Hello'},{utf8:' world\nline 2'}]}]});
  const rows=T.decodeTrack(raw);
  assert.equal(rows.length,2);assert.equal(rows[0].source,'Hello world');assert.equal(rows[0].start,4.2);assert.equal(rows[1].end,6);
  const vtt=T.decodeTrack('WEBVTT\n\n00:00:01.250 --> 00:00:03.500\n<b>Cats</b> &amp; dogs');
  assert.equal(vtt[0].source,'Cats & dogs');assert.equal(vtt[0].end,3.5);
  for(const bad of ['<html>','<!DOCTYPE x><x/>','{','{"events":false}','x'.repeat(6*1024*1024+1)])assert.equal(T.decodeTrack(bad).length,0);
});
function page(host='www',hash=''){
  const doc=new EventTarget(),location=new URL(`https://${host}.youtube.com/watch?v=abcdefghijk`+hash);
  const history={replaceState(_,title,url){location.href=new URL(url,location).href;}};
  let served,requests=0;
  const win={fetch(){requests++;return Promise.resolve(served);}};
  class XHR extends EventTarget{
    open(){this.readyState=1;this.status=0;this.responseURL='';}
    get responseText(){return this.raw;}
    get response(){return this.raw;}
  }
  vm.runInNewContext(source('page.js'),{window:win,document:doc,location,history,CustomEvent,URL,XMLHttpRequest:XHR,TextDecoder,TextEncoder});
  const fire=(type,detail)=>doc.dispatchEvent(new CustomEvent('tubelens-'+type,{detail}));
  const fetchResponse=(path,body,options)=>{served=new Response(body,options);return win.fetch(path);};
  const defer=path=>{
    let finish;
    served=new Promise(resolve=>{finish=resolve;});
    const request=win.fetch(path);
    return async data=>{
      finish(new Response(data));
      await request;
      await new Promise(resolve=>setImmediate(resolve));
    };
  };
  return {win,doc,location,fire,fetchResponse,XHR,defer,send:async(path,body)=>{
    const r=await fetchResponse(path,JSON.stringify(body));
    const data=await r.json();
    await new Promise(resolve=>setImmediate(resolve));
    return data;
  },requests:()=>requests};
}
test('player filter keeps media, never affects unrelated endpoints, switches off cleanly',async()=>{
  const {win,fire,send,requests}=page();
  const original={streamingData:{formats:[{id:3}]},adPlacements:[1],playerAds:[2],adSlots:[3],captions:{languageCode:'ja'}};
  const expected={...original,adPlacements:[],playerAds:[],adSlots:[]};
  win.ytInitialPlayerResponse=structuredClone(original);
  assert.deepEqual(win.ytInitialPlayerResponse,original);
  fire('shield','on');
  assert.deepEqual(JSON.parse(JSON.stringify(win.ytInitialPlayerResponse)),expected);
  for(const path of ['/youtubei/v1/next','https://example.invalid/youtubei/v1/player','/api/timedtext'])assert.deepEqual(await send(path,original),original);
  assert.deepEqual(JSON.parse(JSON.stringify(await send('/youtubei/v1/player?key=not-used',original))),expected);
  fire('shield','off');
  assert.deepEqual(await send('/youtubei/v1/player',original),original);
  assert.equal(requests(),5);
});
const playerEndpoint='/youtubei/v1/player';
const playerBody={streamingData:{formats:[{id:3}]},adPlacements:[1],playerAds:[2],adSlots:[3],captions:{languageCode:'ja'},
  playerConfig:{adRequestConfig:{adBreakHeartbeatParams:'keep-nested'}},adBreakHeartbeatParams:{heartbeatToken:'fixture'}};
const cleanPlayerBody={...playerBody,adPlacements:[],playerAds:[],adSlots:[]};
delete cleanPlayerBody.adBreakHeartbeatParams;
const playerText=JSON.stringify(playerBody),cleanPlayerText=JSON.stringify(cleanPlayerBody);
const prefix=")]}'\n";
for(const host of ['m','www']){
  test(`${host} player initial strings preserve prefix, malformed input and opt-out`,()=>{
    const {win,fire}=page(host);
    win.ytInitialPlayerResponse=prefix+playerText;
    assert.equal(win.ytInitialPlayerResponse,prefix+playerText);
    fire('shield','on');
    assert.equal(win.ytInitialPlayerResponse,prefix+cleanPlayerText);
    fire('shield','off');
    assert.equal(win.ytInitialPlayerResponse,prefix+playerText);
    fire('shield','on');
    win.ytInitialPlayerResponse=playerText;
    assert.equal(win.ytInitialPlayerResponse,cleanPlayerText);
    win.ytInitialPlayerResponse='{"adBreakHeartbeatParams":{"heartbeatToken":"fixture"}}';
    assert.equal(win.ytInitialPlayerResponse,'{}');
    win.ytInitialPlayerResponse='{ "nested": { "adSlots": [3] } }';
    assert.equal(win.ytInitialPlayerResponse,'{ "nested": { "adSlots": [3] } }');
    win.ytInitialPlayerResponse='{"adSlots":';
    assert.equal(win.ytInitialPlayerResponse,'{"adSlots":');
  });
  test(`${host} player XHR filters JSON and text and restores accessors on reuse`,()=>{
    const {fire,XHR,location}=page(host);
    const xhr=new XHR();
    const open=(url,raw,status=200,responseURL=new URL(url,location).href)=>{
      xhr.open('POST',url);
      Object.assign(xhr,{raw,status,responseURL});
      assert.equal(xhr.response,raw);
      xhr.readyState=4;
    };
    fire('shield','on');
    open(playerEndpoint+'?key=unused',playerBody);
    assert.equal(JSON.stringify(xhr.response),cleanPlayerText);
    fire('shield','off');
    assert.equal(xhr.response,playerBody);
    fire('shield','on');
    assert.equal(JSON.stringify(xhr.response),cleanPlayerText);
    open(playerEndpoint,prefix+playerText);
    assert.equal(xhr.responseText,prefix+cleanPlayerText);
    assert.equal(xhr.response,prefix+cleanPlayerText);
    open(playerEndpoint,playerText,403);
    assert.equal(xhr.responseText,playerText);
    open(playerEndpoint,playerBody,200,'https://example.invalid'+playerEndpoint);
    assert.equal(xhr.response,playerBody);
    for(const url of [host==='m'?'/youtubei/v1/next':'/youtubei/v1/next/other','https://example.invalid'+playerEndpoint]){
      open(url,playerBody);
      assert.equal(xhr.response,playerBody);
      assert.equal(Object.hasOwn(xhr,'response'),false);
      assert.equal(Object.hasOwn(xhr,'responseText'),false);
    }
    const reelEndpoint='/youtubei/v1/reel/reel_watch_sequence';
    const reelBody={entries:[{adSlotRenderer:{}},{videoId:'organic'}],continuation:'keep'};
    open(reelEndpoint,reelBody);
    assert.equal(JSON.stringify(xhr.response),JSON.stringify(host==='m'?{...reelBody,entries:[reelBody.entries[1]]}:reelBody));
  });
}
test('fetch player clones follow the shield setting and leave the original body available',async()=>{
  const {fire,fetchResponse,requests}=page('m');
  const response=await fetchResponse(playerEndpoint,playerText);
  const jsonClone=response.clone().clone(),textClone=response.clone(),disabledClone=response.clone();
  fire('shield','on');
  assert.equal(JSON.stringify(await jsonClone.json()),cleanPlayerText);
  assert.equal(await textClone.text(),cleanPlayerText);
  assert.equal(response.bodyUsed,false);
  fire('shield','off');
  assert.equal(await disabledClone.text(),playerText);
  assert.equal(await response.text(),playerText);
  fire('shield','on');
  const prefixed=await fetchResponse(playerEndpoint,prefix+playerText);
  assert.equal(await prefixed.clone().text(),prefix+cleanPlayerText);
  assert.equal(prefixed.bodyUsed,false);
  for(const [path,status] of [[playerEndpoint,403],['/youtubei/v1/next',200],['https://example.invalid'+playerEndpoint,200]]){
    const raw=await fetchResponse(path,playerText,{status});
    assert.equal(await raw.clone().text(),playerText);
  }
  assert.equal(requests(),5);
});
test('get_watch filters only recognized player responses and keeps playback data and autoplay',async()=>{
  const {fire,fetchResponse,XHR,location}=page();
  const endpoint='/youtubei/v1/watch/get_watch';
  const autoplay={autoplayVideo:{videoId:'next-video'}};
  const direct={playerResponse:playerBody,autoplay,adBreakHeartbeatParams:'keep-wrapper'};
  const nested={player:{response:playerBody,autoplay},nextResponse:{adSlots:[4]}};
  const unrelated={unrecognized:{playerResponse:playerBody}};
  const expectedDirect={...direct,playerResponse:cleanPlayerBody};
  const expectedNested={...nested,player:{...nested.player,response:cleanPlayerBody}};
  const combined=[direct,nested,unrelated,null];
  const expected=[expectedDirect,expectedNested,unrelated,null];
  const xhr=new XHR();
  fire('shield','on');
  let response=await fetchResponse(endpoint,JSON.stringify(direct));
  assert.equal(JSON.stringify(await response.json()),JSON.stringify(expectedDirect));
  response=await fetchResponse(endpoint+'?key=unused',prefix+JSON.stringify(combined));
  assert.equal(await response.clone().text(),prefix+JSON.stringify(expected));
  xhr.open('POST',endpoint);
  Object.assign(xhr,{raw:combined,readyState:4,status:200,responseURL:new URL(endpoint,location).href});
  assert.equal(JSON.stringify(xhr.response),JSON.stringify(expected));
  for(const url of [endpoint+'/other','https://example.invalid'+endpoint]){
    response=await fetchResponse(url,JSON.stringify(combined));
    assert.equal(await response.text(),JSON.stringify(combined));
  }
  fire('shield','off');
  assert.equal(xhr.response,combined);
  response=await fetchResponse(endpoint,JSON.stringify(combined));
  assert.equal(await response.text(),JSON.stringify(combined));
});
test('native watch bootstrap protects the first read and removes its local flag',async()=>{
  const {win,location,fire,send}=page('www','#tl-shield');
  assert.equal(location.href,'https://www.youtube.com/watch?v=abcdefghijk');
  win.ytInitialPlayerResponse=playerText;
  assert.equal(win.ytInitialPlayerResponse,cleanPlayerText);
  assert.equal(JSON.stringify(await send(playerEndpoint,playerBody)),cleanPlayerText);
  fire('shield','off');
  assert.equal(win.ytInitialPlayerResponse,playerText);
  for(const other of [page('m','#tl-shield'),page('www','#t=45')]){
    other.win.ytInitialPlayerResponse=playerText;
    assert.equal(other.win.ytInitialPlayerResponse,playerText);
    assert.ok(other.location.hash);
  }
});
test('autoplay prefetch cleans only embedded player payloads before handoff',async()=>{
  const {fire,doc,win,fetchResponse,XHR,location}=page();
  const path='/youtubei/v1/next';
  const body={autoplay:{videoId:'abcdefghij2'},adSlots:[4],playerResponse:playerText,player:{response:playerBody},raw_player_response:playerText};
  const expected={...body,playerResponse:cleanPlayerText,player:{response:cleanPlayerBody},raw_player_response:cleanPlayerText};
  const raw=JSON.stringify(body),clean=JSON.stringify(expected);
  fire('shield','on');
  const reply=await fetchResponse(path,raw);
  assert.equal(await reply.clone().text(),clean);
  assert.equal(JSON.stringify(await reply.clone().json()),clean);
  assert.equal(new TextDecoder().decode(await reply.clone().arrayBuffer()),clean);
  if(reply.bytes)assert.equal(new TextDecoder().decode(await reply.bytes()),clean);
  const binary=new Uint8Array([0xff,0,1]);
  assert.deepEqual(new Uint8Array(await (await fetchResponse(path,binary)).arrayBuffer()),binary);
  const xhr=new XHR();
  xhr.open('POST',path);
  Object.assign(xhr,{responseType:'arraybuffer',raw:new TextEncoder().encode(raw).buffer,status:200,readyState:4,responseURL:new URL(path,location).href});
  assert.equal(new TextDecoder().decode(xhr.response),clean);
  const args={raw_player_response:playerText};
  win.ytplayer={config:{args}};
  const detail={pageData:{playerResponse:structuredClone(playerBody),nextResponse:{adSlots:[2]}}};
  doc.dispatchEvent(new CustomEvent('yt-page-data-fetched',{detail}));
  assert.equal(args.raw_player_response,cleanPlayerText);
  assert.equal(JSON.stringify(detail.pageData.playerResponse),cleanPlayerText);
  assert.deepEqual(detail.pageData.nextResponse,{adSlots:[2]});
  fire('shield','off');
  assert.equal(xhr.response,xhr.raw);
  assert.equal(await (await fetchResponse(path,raw)).text(),raw);
});
test('auto-generated timedtext is forwarded only during opt-in, never translated YouTube tracks',async()=>{
  const {doc,fire,send}=page();
  const seen=[];doc.addEventListener('tubelens-caption-data',e=>seen.push(JSON.parse(e.detail)));
  const base='/api/timedtext?v=abcdefghijk&lang=en&kind=asr';
  fire('caption-read','asr');
  await send(base+'&tlang=ko',{});
  await send(base+'&tlangCode=zh',{});
  await send(base,{});
  fire('caption-read','');
  await send(base,{});
  assert.deepEqual(seen,[{id:'abcdefghijk',lang:'en',data:'{}',auto:true,order:1}]);
});
test('observes only selected authored player responses, no URL or request metadata crosses worlds',async()=>{
  const {doc,fire,send,requests}=page();
  const seen=[];doc.addEventListener('tubelens-caption-data',e=>seen.push(JSON.parse(e.detail)));
  const base='/api/timedtext?v=abcdefghijk&lang=ja',body={events:[{tStartMs:1}]};
  await send(base,body);assert.equal(seen.length,0);
  fire('caption-read');
  for(const path of [base+'&kind=asr',base+'&tlang=ko',base+'&type=list','https://example.invalid'+base,base.replace('abcdef','zzzzzz')])
    await send(path,body);
  assert.equal(seen.length,0);
  assert.deepEqual(await send(base+'&tracking=test',body),body);
  assert.deepEqual(seen,[{id:'abcdefghijk',lang:'ja',data:JSON.stringify(body),order:1}]);
  fire('caption-off');await send(base,body);assert.equal(seen.length,1);
  assert.equal(requests(),8);
});
test('timed-text capture reports only the track selectors used to distinguish authored variants',async()=>{
  const {doc,fire,send}=page();
  const seen=[];doc.addEventListener('tubelens-caption-data',e=>seen.push(JSON.parse(e.detail)));
  fire('caption-read');
  const base='/api/timedtext?v=abcdefghijk&lang=ja&vssid=.ja&trackId=12&signature=private';
  await send(base+'&name=standard',{});
  await send(base+'&name=alternate',{});
  assert.deepEqual(seen.map(m=>m.track),[
    {vss:'.ja',name:'standard',id:'12'},{vss:'.ja',name:'alternate',id:'12'}
  ]);
  assert.ok(seen.every(m=>!JSON.stringify(m).includes('private')));
});
test('timed-text ordering is per track across fetch and XHR, with replay after selection changes',async()=>{
  const {doc,fire,defer,XHR}=page();
  const seen=[];doc.addEventListener('tubelens-caption-data',e=>seen.push(JSON.parse(e.detail)));
  const base='/api/timedtext?v=abcdefghijk&lang=ja&vssid=.ja&name=';
  const keys=['standard','alternate'].map(name=>JSON.stringify(['ja',false,'.ja',name,'']));
  const select=(n,track=0)=>fire('caption-select',JSON.stringify(['abcdefghijk',n,keys[track],keys]));
  fire('caption-read');select(1);
  const a=defer(base+'standard'),b=new XHR();
  b.open('GET',base+'alternate');
  await a('selected');
  Object.assign(b,{status:200,raw:'unselected'});
  b.dispatchEvent(new Event('loadend'));
  assert.deepEqual(seen.map(r=>[r.track.name,r.data]),[['standard','selected'],['alternate','unselected']]);
  const older=defer(base+'standard'),newer=defer(base+'standard&fmt=json3');
  await newer('latest');
  await older('out of order');
  assert.deepEqual(seen.map(r=>r.data),['selected','unselected','latest']);
  const previousSelection=defer(base+'standard');
  select(2,1);
  const intermediateSelection=defer(base+'alternate');
  select(3);
  assert.deepEqual(seen.slice(-2).map(r=>r.data),['unselected','latest']);
  const count=seen.length;
  await previousSelection('previous A');
  await intermediateSelection('previous B');
  assert.equal(seen.length,count);
  await defer(base+'standard')('fresh A');
  assert.equal(seen.at(-1).data,'fresh A');
  const preloaded=defer(base+'alternate');
  select(4,1);
  await preloaded('fresh B already in flight');
  assert.equal(seen.at(-1).data,'fresh B already in flight');
});
test('filter ignores other websites, navigations and sign-in traffic and tracks a disabled preference',async()=>{
  let handle,listen,filter;
  const browser={storage:{local:{get:async()=>({ads:true}),set:async()=>{}}},
    runtime:{onMessage:{addListener(fn){listen=fn;}}},
    webRequest:{onBeforeRequest:{addListener(fn,options){handle=fn;filter=options;}}}};
  vm.runInNewContext(source('network.js'),{browser,URL});
  assert.ok(filter.urls.some(url=>url.includes('doubleclick.net')));
  for(const host of ['www','m'])for(const suffix of ['get_midroll_info','youtubei/v1/player/ad_break']){
    const url='https://'+host+'.youtube.com/'+suffix;
    assert.ok(filter.urls.includes(url+'*'));
    const request={type:'xmlhttprequest',documentUrl:'https://'+host+'.youtube.com/watch?v=abcdefghij1',url};
    assert.equal((await handle(request)).cancel,true);
    assert.equal((await handle({...request,frameAncestors:[{url:'https://accounts.google.com/'}]})).cancel,undefined);
  }
  assert.ok(!filter.urls.some(url=>url.includes('googlevideo.com')||url.includes('accounts.google.com')));
  const r={type:'script',documentUrl:'https://www.youtube.com/watch?v=abcdefghijk',
    url:'https://ads.doubleclick.net/example.js'};
  assert.equal((await handle(r)).cancel,true);
  const loginUrls=[
    'https://accounts.google.com/v3/signin/identifier',
    'https://accounts.google.co.kr/ServiceLogin',
    'https://accounts.youtube.com/accounts/SetSID',
    'https://consent.google.com/m',
    'https://consent.youtube.com/save',
    'https://www.youtube.com/signin?action_handle_signin=true',
    'https://www.youtube.com/signin_redirect',
    'https://m.youtube.com/login',
    'https://m.youtube.com/accounts?next=%2F',
    'https://m.youtube.com/accounts/CheckCookie',
    'https://m.youtube.com/consent?continue=%2F',
    'https://www.youtube.com/logout'
  ];
  for(const url of loginUrls){
    assert.equal((await handle({...r,documentUrl:url})).cancel,undefined,url);
    assert.equal((await handle({...r,originUrl:url})).cancel,undefined,url);
    assert.equal((await handle({...r,frameAncestors:[{url:r.documentUrl},{url}]})).cancel,undefined,url);
    assert.equal((await handle({...r,type:'sub_frame',url})).cancel,undefined,url);
    assert.equal(listen({type:'stats'},{frameId:0,url}),undefined,url);
  }
  assert.equal((await handle({...r,documentUrl:'https://example.invalid/'})).cancel,undefined);
  assert.equal((await handle({...r,documentUrl:undefined,originUrl:r.documentUrl})).cancel,true);
  assert.ok(!(await handle({...r,type:'main_frame'})).cancel);
  listen({type:'shield',value:false},{frameId:0,url:'https://www.youtube.com/'});
  assert.ok(!(await handle(r)).cancel);
  listen({type:'shield',epoch:3,value:true},{frameId:0,url:'https://www.youtube.com/'});
  listen({type:'shield',epoch:2,value:false},{frameId:0,url:'https://m.youtube.com/'});
  assert.equal((await handle(r)).cancel,true);
});
test('extension privileges restricted, no account-page content script',()=>{
  const m=JSON.parse(source('manifest.json'));
  assert.ok(!m.permissions.some(permission=>/<all_urls>|accounts\.|consent\./.test(permission)));
  for(const host of ['m','www']){
    const matched=m.content_scripts.filter(s=>s.matches.includes('https://'+host+'.youtube.com/*'));
    assert.equal(matched.length,2);
    assert.equal(matched.filter(s=>s.world==='MAIN').length,1);
    const files=matched.flatMap(s=>s.js);
    assert.equal(files.filter(f=>f==='common.js').length,1);
    for(const name of ['watch.js','controls.js','adjacent.js','player-gestures.js'])assert.equal(files.includes(name),host==='www');
    for(const name of ['browse.js','shorts.js','reel-seek.js','shorts-gif.js','navigation.js'])assert.equal(files.includes(name),host==='m');
  }
  for(const script of m.content_scripts){
    assert.equal(script.matches.length,1);
    assert.ok(['https://m.youtube.com/*','https://www.youtube.com/*'].includes(script.matches[0]));
    for(const sub of ['www','m'])for(const location of ['signin*','login*','logout*','accounts*','consent*']){
      assert.ok(script.exclude_matches.includes('https://'+sub+'.youtube.com/'+location));
    }
    assert.equal(script.all_frames,false);
    for(const file of script.js)new vm.Script(source(file));
  }
  assert.doesNotMatch(source('page.js'),/connectNative|access_token|refresh_token|Authorization/);
});

test('social privacy filter skips contact details and keys but preserves ordinary conversation',()=>{
  for (const value of ['hi user+tag@example.org', '０１０-１２３４-５６７８', 'call +1 (212) 555-0100', 'name@ex\u200Bample.jp', 'sk-'+'z'.repeat(38)]) assert.equal(T.sensitiveSocialText(value),true);
  for (const value of ['Great video @tube!', 'at 1:23:45', '2026-12-13', 'ありがとう', '1080p 60 fps']) assert.equal(T.sensitiveSocialText(value),false);
});

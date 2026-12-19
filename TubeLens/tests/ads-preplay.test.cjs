const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/page.js'),'utf8');

function page(){
  const document=new EventTarget();
  const location=new URL('https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk');
  let response;
  const window={fetch:async()=>response};
  class XMLHttpRequest extends EventTarget{
    open(){}
    get response(){return this.value;}
    get responseText(){return this.value;}
  }
  vm.runInNewContext(source,{document,window,location,CustomEvent,URL,TextDecoder,TextEncoder,XMLHttpRequest});
  return {document,window,XMLHttpRequest,shield:on=>document.dispatchEvent(new CustomEvent('tubelens-shield',{detail:on?'on':'off'})),
    request(url,data){response=new Response(JSON.stringify(data));return window.fetch(url);}};
}

const clip={streamingData:{adaptiveFormats:[{itag:140}]},videoDetails:{videoId:'abcdefghijk'},
  adPlacements:[1],playerAds:[2],adSlots:[3],adBreakHeartbeatParams:{fixture:true}};
const clean={...clip,adPlacements:[],playerAds:[],adSlots:[]};
delete clean.adBreakHeartbeatParams;

test('played Mix continuations scrub known nested players and retain the next entry',async()=>{
  const {shield,request,XMLHttpRequest}=page();
  const endpoint='/youtubei/v1/next';
  const body={pageData:{player_response:JSON.stringify(clip),nextResponse:{autoplay:{id:'abcdefghij2'},adSlots:[4]}},
    recommendation:{pageData:{playerResponse:clip}}};
  const expected={...body,pageData:{...body.pageData,player_response:JSON.stringify(clean)}};
  shield(true);
  const reply=await request(endpoint,body);
  assert.equal(await reply.clone().text(),JSON.stringify(expected));
  assert.equal(JSON.stringify(await reply.json()),JSON.stringify(expected));
  const xhr=new XMLHttpRequest();
  xhr.open('POST',endpoint);
  Object.assign(xhr,{value:body,status:200,readyState:4,responseURL:'https://www.youtube.com'+endpoint});
  assert.equal(JSON.stringify(xhr.response),JSON.stringify(expected));
  assert.deepEqual(await (await request('/youtubei/v1/next/other',body)).json(),body);
  assert.deepEqual(await (await request('https://example.invalid'+endpoint,body)).json(),body);
  shield(false);
  assert.equal(xhr.response,body);
  assert.deepEqual(await (await request(endpoint,body)).json(),body);
});

test('a prefetched player is cleaned before later page listeners receive the handoff',()=>{
  const {document,window,shield}=page();
  const configClip=structuredClone(clip);
  window.ytplayer={config:{args:{raw_player_response:configClip}}};
  window.ytInitialData={pageData:{player:{response:JSON.stringify(clip)}},feed:{playerResponse:clip}};
  shield(true);
  assert.equal(window.ytplayer.config.args.raw_player_response,configClip);
  assert.equal(JSON.stringify(configClip),JSON.stringify(clean));
  assert.equal(window.ytInitialData.pageData.player.response,JSON.stringify(clean));
  assert.equal(window.ytInitialData.feed.playerResponse,clip);

  const detail={pageData:{raw_player_response:JSON.stringify(clip),nextResponse:{autoplay:{id:'abcdefghij2'}}}};
  document.dispatchEvent(new CustomEvent('ytd-watch-player-data-changed',{detail}));
  assert.equal(detail.pageData.raw_player_response,JSON.stringify(clean));
  assert.deepEqual(detail.pageData.nextResponse,{autoplay:{id:'abcdefghij2'}});

  shield(false);
  const disabled={pageData:{raw_player_response:JSON.stringify(clip)}};
  document.dispatchEvent(new CustomEvent('ytd-watch-player-data-changed',{detail:disabled}));
  assert.equal(disabled.pageData.raw_player_response,JSON.stringify(clip));
});

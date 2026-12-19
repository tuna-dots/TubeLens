const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/quality.js'),'utf8');
const labels=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/player-labels.js'),'utf8');
function fixture(short=false){
  let notify,ad=false,tick=0;
  const timers=new Map(),calls=[],soft=[],events=new EventTarget();
  const location=new URL(short?'https://m.youtube.com/shorts/abcdefghijk':'https://www.youtube.com/watch?v=abcdefghijk');
  const raw={video:'abcdefghijk',levels:['tiny','hd720','auto','medium','hd1080','hd1080'],actual:'medium',
    getVideoData(){return {video_id:this.video}},getAvailableQualityLevels(){return this.levels},
    getPlaybackQuality(){return this.actual},setPlaybackQuality(a){calls.push(a);soft.push(a);},setPlaybackQualityRange(a,b){assert.equal(a,b);calls.push(a);this.actual=a}};
  const video={readyState:4,videoHeight:480,videoWidth:852};
  const player={wrappedJSObject:raw,matches:()=>ad,querySelector:()=>video};
  events.getElementById=()=>player;
  events.querySelectorAll=()=>[player];
  const context={window:new EventTarget(),document:events,location,URL,
    TubeLens:{watch:!short,on:fn=>notify=fn,log(){},ready:fn=>fn(),video:()=>video},
    setTimeout:fn=>{timers.set(++tick,fn);return tick},clearTimeout:t=>timers.delete(t)};
  const q=vm.runInNewContext(labels+'\n'+source+'\nLensQuality',context);
  return {q,raw,calls,soft,location,video,emit:name=>events.dispatchEvent(new Event(name)),configure:(network,choice,musicCap=false)=>notify({op:'quality',network,choice,musicCap}),
    ad:value=>ad=value,timers,advance(){const e=timers.entries().next().value;if(e){timers.delete(e[0]);e[1]()}}};
}
test('automatic start leaves ABR alone and real playback is reported',()=>{
  const {configure,raw,q,calls}=fixture();
  configure('wifi','auto');q.apply();q.apply();
  assert.deepEqual(calls,[]);
  assert.equal(q.status().actual,'360p');
  raw.actual='unknown';assert.equal(q.status().actual,'480p');
  assert.deepEqual(Array.from(q.status().available),['hd1080','hd720','medium','tiny']);
});
test('fallback respects the cap, chooses the lowest when necessary, and never fabricates a level',()=>{
  const {q}=fixture();
  const levels=['medium','tiny','hd720'];
  assert.equal(q.resolve('best',levels),'hd720');
  assert.equal(q.resolve('hd1080',levels),'hd720');
  assert.equal(q.resolve('large',levels),'medium');
  assert.equal(q.resolve('hd1080',['hd2160','hd1440']),'hd1440');
  assert.equal(q.resolve('hd2160',[]),'');
  assert.equal(q.resolve('bad',levels),'auto');
});
test('network changes apply saved quality once and cancel a one-video override',()=>{
  const {configure,q,calls}=fixture();
  configure('wifi','best');assert.equal(q.select('tiny'),true);
  configure('wifi','best');q.apply();
  assert.equal(q.status().override,'tiny');
  configure('mobile','large');q.apply();q.apply();
  assert.equal(q.status().override,'');
  configure('wifi','auto');q.apply();
  assert.deepEqual(calls,['hd1080','tiny','medium','auto']);
});
test('an explicit selection resets on the next video, including after auto mode',()=>{
  const {q,configure,raw,location,calls}=fixture();
  configure('wifi','hd720');assert.equal(q.select('large'),false);
  assert.equal(q.select('auto'),true);
  assert.equal(q.select(''),true);
  q.select('medium');location.search='?v=01234567890';q.apply();
  assert.equal(q.status().override,'');assert.equal(calls.length,4);
  raw.video='01234567890';q.apply();
  assert.deepEqual(calls,['hd720','auto','hd720','medium','hd720']);
});
test('late metadata retries, avoids ad playback and resumes the chosen profile',()=>{
  const {configure,raw,ad,q,calls,advance,timers}=fixture();
  raw.levels=[];configure('wifi','hd1080');
  assert.equal(timers.size,1);advance();assert.deepEqual(calls,[]);
  raw.levels=['hd1080','medium'];advance();assert.deepEqual(calls,['hd1080']);
  ad(true);q.apply();configure('mobile','medium');assert.deepEqual(calls,['hd1080']);
  ad(false);q.apply();assert.deepEqual(calls,['hd1080','medium']);
  assert.equal(timers.size,0);
});
test('first-frame wait applies only to automatic high quality upgrades on Wi-Fi watch pages',()=>{
  const {q,configure,raw,video,emit,calls,location}=fixture();
  video.readyState=1;
  configure('wifi','best');
  emit('loadedmetadata');q.apply();
  assert.deepEqual(calls,[]);
  video.readyState=2;emit('loadeddata');q.apply();
  assert.deepEqual(calls,[]);
  video.readyState=4;video.seeking=true;emit('loadeddata');
  assert.deepEqual(calls,[]);
  video.seeking=false;emit('playing');
  assert.deepEqual(calls,['hd1080']);

  location.search='?v=01234567890';raw.video='01234567890';
  video.readyState=1;raw.actual='medium';q.apply();
  assert.equal(calls.length,1);
  assert.equal(q.select('hd1080'),true);
  configure('wifi','auto');
  configure('mobile','hd1080');
  configure('wifi','medium');
  assert.deepEqual(calls,['hd1080','hd1080','auto','hd1080','medium']);
});
test('Shorts only affect the matching active video, and fallback player methods work',()=>{
  const {raw,configure,calls,q}=fixture(true);
  raw.video='ZZZZZZZZZZZ';configure('wifi','hd1080');assert.deepEqual(calls,[]);
  delete raw.getAvailableQualityLevels;delete raw.setPlaybackQualityRange;
  raw.getAvailableQualityData=()=>[{quality:'hd720'},{quality:'medium'}];
  raw.setPlaybackQuality=v=>calls.push(v);
  raw.video='abcdefghijk';q.apply();
  assert.deepEqual(calls,['hd720']);
});

test('a Wi-Fi HD preference never discards the first buffer or a seek target',()=>{
  const {q,raw,video,calls,soft,configure,emit}=fixture();
  video.readyState=0;
  configure('wifi','hd1080');
  video.currentTime=3975;video.readyState=4;video.seeking=true;emit('loadeddata');
  assert.deepEqual(calls,[]);
  video.seeking=false;video.paused=true;emit('seeked');q.apply();
  assert.deepEqual(calls,[]);
  video.paused=false;emit('playing');emit('playing');q.apply();
  assert.deepEqual(soft,['hd1080']);assert.deepEqual(calls,soft);
  assert.equal(q.status().actual,'360p');
  assert.equal(q.select('hd1080'),true);
  assert.deepEqual(calls,['hd1080','hd1080']);assert.equal(soft.length,1);
  assert.equal(raw.actual,'hd1080');
});
test('an adaptive player exceeding a saved cap is constrained and mobile limits stay immediate',()=>{
  const {raw,video,configure,q,calls,soft}=fixture();
  configure('wifi','hd720');
  raw.actual='hd1080';q.apply();
  assert.deepEqual(soft,['hd720']);assert.equal(raw.actual,'hd720');
  video.readyState=0;configure('mobile','medium');
  assert.deepEqual(calls,['hd720','hd720','medium']);assert.equal(soft.length,1);
});
test('a range-only player preserves its initial stream but accepts explicit quality choices',()=>{
  const {raw,configure,q,calls}=fixture();
  delete raw.setPlaybackQuality;
  configure('wifi','best');q.apply();
  assert.deepEqual(calls,[]);
  assert.equal(q.select('hd1080'),true);
  assert.deepEqual(calls,['hd1080']);
});

test('screen-off music caps high quality without forcing a reload at or below the cap',()=>{
  const {configure,raw,calls,emit}=fixture();
  raw.actual='tiny';
  configure('wifi','medium',true);
  emit('playing');
  assert.deepEqual(calls,[]);
  raw.actual='medium';emit('loadeddata');
  assert.deepEqual(calls,[]);
  raw.actual='hd1080';emit('playing');
  assert.deepEqual(calls,['medium']);
  raw.actual='tiny';configure('wifi','medium',false);
  assert.deepEqual(calls,['medium','medium']);
});

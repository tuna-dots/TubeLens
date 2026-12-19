const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/mobile/adjacent.js'),'utf8');
const a='abcdefghijk',b='lmnopqrstuv',c='01234567890',list='PL_test';
const url=(id,context='')=>'https://www.youtube.com/watch?v='+id+context;
const playlistUrl=(id,index)=>url(id,'&list='+list+'&index='+index);
const storage=()=>{
  const data=new Map();
  return {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
};
const anchor=(href,disabled=false)=>({
  getAttribute:name=>name==='href'?href:null,
  matches:selector=>disabled&&selector.includes('[disabled]'),
  closest:selector=>disabled&&selector.includes('[disabled]'),
  querySelector:()=>null,click(){this.clicked=true;}
});
const row=(link,selected=false,ignored=false,metadata={})=>({
  querySelector:selector=>selector.startsWith('a[href')?link:
    selector.startsWith('#video-title')&&metadata.title?{textContent:metadata.title}:
    selector.startsWith('#byline')?{textContent:metadata.channel}:null,
  matches:()=>selected,closest:()=>ignored
});

function fixture(initial,{sessionStorage=storage(),watch=true}={}){
  const location=new URL(initial),window=new EventTarget(),document=new EventTarget(),messages=[];
  const player={id:location.searchParams.get('v'),getVideoData(){return {video_id:this.id};}};
  let links=[],cards=[],panels=[],ad=false,scans=0;
  const scope={
    querySelectorAll:()=>panels,
    querySelector:()=>({querySelectorAll:()=>cards})
  };
  const node={
    wrappedJSObject:player,
    closest:()=>scope,
    matches:selector=>ad&&selector.includes('.ad-showing'),
    querySelectorAll:()=>links.slice(1).filter(Boolean),
    querySelector:selector=>links[selector.includes('prev')?0:1]
  };
  document.getElementById=()=>{scans++;return node;};
  const TubeLens={watch,options:{ads:true,epoch:1},send:(kind,message)=>messages.push({kind,...message})};
  vm.runInNewContext(source,{document,window,location,TubeLens,sessionStorage,URL,Event});
  return {
    window,adjacent:window.TubeLensAdjacent,player,messages,sessionStorage,scans:()=>scans,
    links:(previous,next)=>{links=[previous,next];},
    panel:(...rows)=>{panels=[{closest:()=>null,querySelectorAll:()=>rows}];},
    cards:(...list)=>{cards=list;},
    ad:value=>{ad=value;},
    navigate(target){
      location.href=target;player.id=location.searchParams.get('v');
      document.dispatchEvent(new Event('yt-navigate-finish'));
    }
  };
}

test('the ordered active player takes priority over playlist DOM and recommendations',()=>{
  const f=fixture(playlistUrl(b,2));
  const selected=[];
  Object.assign(f.player,{getPlaylist:()=>[a,b,c],getPlaylistIndex:()=>1,
    getPlaylistId:()=>list,playVideoAt:index=>selected.push(index)});
  f.panel(row(anchor(playlistUrl(c,1))),row(anchor(playlistUrl(b,2)),true),row(anchor(playlistUrl(a,3))));
  assert.equal(f.adjacent.available(-1),true);
  assert.equal(f.adjacent.available(1),true);
  assert.equal(f.scans(),1);
  assert.equal(f.adjacent.go(-1),true);
  assert.equal(f.adjacent.go(1),true);
  assert.deepEqual(selected,[0,2]);
  assert.deepEqual(f.messages,[]);
});

test('playlist links preserve the list and index and playlist end suppresses recommendations',()=>{
  const f=fixture(playlistUrl(b,2));
  f.panel(row(anchor(playlistUrl(a,1)+'&tracking=drop')),row(anchor(playlistUrl(b,2)),true));
  f.cards(row(anchor(url(c))));
  f.links(null,anchor(url(c)));
  assert.equal(f.adjacent.autoplayTarget(),null);
  assert.equal(f.adjacent.go(1),false);
  assert.equal(f.adjacent.go(-1),true);
  assert.deepEqual(f.messages,[{kind:'route',url:playlistUrl(a,1),keepFull:true}]);
});

test('a repeated video keeps its position through the actual playlist endpoint',()=>{
  const f=fixture(playlistUrl(a,1));
  const repeated=anchor(playlistUrl(a,2));
  f.panel(row(anchor(playlistUrl(a,1)),true),row(repeated));
  assert.equal(f.adjacent.go(1),true);
  assert.equal(repeated.clicked,true);
  assert.deepEqual(f.messages,[]);
});

test('previous walks back across watch documents without bouncing, and is scoped to the pane',()=>{
  const first=fixture(url(a,'&t=20s&tracking=do-not-store'));
  const second=fixture(url(b),first);
  second.navigate(url(c));
  assert.equal(second.adjacent.go(-1),true);
  assert.equal(second.messages[0].url,url(b));
  const third=fixture(url(b),second);
  assert.equal(third.adjacent.go(-1),true);
  assert.equal(third.messages[0].url,url(a));
  assert.equal(fixture(url(a),third).adjacent.available(-1),false);
  assert.equal(fixture(url(c)).adjacent.available(-1),false);
});

test('only safe watch destinations are used, and a fresh click rejects stale or ad playback',()=>{
  const f=fixture(url(a));
  f.links(null,anchor('https://www.youtube.com.invalid/watch?v='+b));
  f.cards(row(anchor(url(a))),row(anchor(url(c)),false,true),
    row(anchor('https://www.youtube.com/redirect?q=https://example.invalid')),row(anchor(url(b))));
  assert.equal(f.adjacent.available(1),true);
  f.ad(true);
  assert.equal(f.adjacent.go(1),false);
  f.ad(false);f.player.id=c;
  assert.equal(f.adjacent.go(1),false);
  f.player.id=a;
  assert.equal(f.adjacent.go(1),true);
  assert.deepEqual(f.messages,[{kind:'route',url:url(b),keepFull:true}]);
  assert.equal(f.adjacent.go(2),false);
  assert.equal(fixture(url(c),{watch:false}).adjacent,undefined);
});

test('the autoplay preview uses metadata for the next button target and keeps that exact target',()=>{
  const f=fixture(url(a));
  f.links(null,anchor(url(b)));
  f.cards(row(anchor(url(c)),false,false,{title:'Other video',channel:'Other channel'}),
    row(anchor(url(b)),false,false,{title:'Next video',channel:'Next channel'}));
  const preview=f.adjacent.autoplayTarget();
  assert.equal(preview.id,b);
  assert.equal(preview.title,'Next video');
  assert.equal(preview.channel,'Next channel');
  assert.equal(preview.thumbnail,'https://i.ytimg.com/vi/'+b+'/hqdefault.jpg');
  f.links(null,anchor(url(c)));
  assert.equal(preview.play(),true);
  assert.equal(preview.play(),false);
  assert.deepEqual(f.messages,[{kind:'route',url:url(b),keepFull:true}]);
});

test('a preview cannot navigate while autoplay is off, during an ad, or after the source changes',()=>{
  const f=fixture(url(a));
  f.links(null,anchor(url(b)));
  const preview=f.adjacent.autoplayTarget();
  f.ad(true);
  assert.equal(f.adjacent.autoplayTarget(),null);
  assert.equal(preview.play(),false);
  f.ad(false);
  f.adjacent.setAutoplay(false);
  assert.equal(f.adjacent.autoplayTarget(),null);
  assert.equal(preview.play(),false);
  f.adjacent.setAutoplay(true);
  f.navigate(url(c));
  assert.equal(preview.play(),false);
  assert.deepEqual(f.messages,[]);
});

test('autoplay skips recent and disabled targets without changing manual navigation',()=>{
  const f=fixture(url(a));
  f.navigate(url(b));
  f.links(null,anchor(url(a)));
  f.cards(row(anchor(url(b))),row(anchor(url(a))),row(anchor(url(c),true)));
  assert.equal(f.adjacent.autoplayTarget(),null);
  assert.equal(f.adjacent.go(1),true);
  assert.equal(f.messages[0].url,url(a));
});

test('autoplay validates the active playlist order and preserves playlist positions',()=>{
  const f=fixture(playlistUrl(a,1));
  let videos=[a,a,b],activeList=list;
  const selected=[];
  Object.assign(f.player,{getPlaylist:()=>videos,getPlaylistIndex:()=>0,
    getPlaylistId:()=>activeList,playVideoAt:index=>selected.push(index)});
  f.panel(row(anchor(playlistUrl(a,1)),true),row(anchor(playlistUrl(a,2)),false,false,
    {title:'Repeated playlist video',channel:'Playlist channel'}));
  const preview=f.adjacent.autoplayTarget();
  assert.equal(preview.id,a);
  assert.equal(preview.title,'Repeated playlist video');
  assert.equal(preview.channel,'Playlist channel');
  activeList='PL_other';
  assert.equal(f.adjacent.autoplayTarget(),null);
  assert.equal(preview.play(),false);
  activeList=list;
  videos=[a,b,a];
  assert.equal(preview.play(),false);
  assert.deepEqual(selected,[]);
  assert.equal(f.adjacent.autoplayTarget().play(),true);
  assert.deepEqual(selected,[1]);
  assert.deepEqual(f.messages,[]);
});

test('a background playlist handoff uses native next and declines a stale same-URL index',()=>{
  const f=fixture(playlistUrl(b,2));
  let index=1, advances=0;
  Object.assign(f.player,{getPlaylist:()=>[a,b,c],getPlaylistIndex:()=>index,
    getPlaylistId:()=>list,nextVideo(){advances++;}});
  const first=f.adjacent.playlistHandoff();
  assert.equal(first.next,c);
  assert.equal(first.index,3);
  index=2;
  assert.equal(first.play(),false);
  index=1;
  assert.equal(first.play(),true);
  assert.equal(first.play(),false);
  assert.equal(advances,1);
  assert.deepEqual(f.messages,[]);
});

test('an inactive Mix carries only its own verified suffix and prefers fresh player data',()=>{
  const f=fixture(playlistUrl(a,1));
  Object.assign(f.player,{getPlaylistId:()=>list,getPlaylist:()=>[a,b,c],getPlaylistIndex:()=>0,nextVideo(){}});
  const order=f.adjacent.playlistHandoff().order;
  const g=fixture(playlistUrl(b,2));
  for(const bad of [{...order,index:1},{...order,list:'RD_other'},{...order,ids:[b,'junk']},{...order,ids:[c,b]}]){
    g.adjacent.acceptOrder(bad);
    assert.equal(g.adjacent.playlistHandoff(),null);
  }
  g.adjacent.acceptOrder(order);
  const next=g.adjacent.playlistHandoff();
  assert.equal(next.next,c);
  assert.equal(next.index,3);
  assert.equal(next.play(),false);
  g.ad(true);assert.equal(g.adjacent.playlistHandoff(),null);
  g.ad(false);
  Object.assign(g.player,{getPlaylistId:()=>list,getPlaylist:()=>[a,b,a],getPlaylistIndex:()=>1,nextVideo(){}});
  assert.equal(g.adjacent.playlistHandoff().next,a);
  g.player.getPlaylist=()=>[a,b];
  assert.equal(g.adjacent.playlistHandoff(),null);
});

test('the live playlist can confirm the last row at an ad boundary without trusting ad metadata',()=>{
  const f=fixture(playlistUrl(b,2));
  Object.assign(f.player,{getPlaylist:()=>[a,b,c],getPlaylistIndex:()=>1,getPlaylistId:()=>list,nextVideo(){}});
  const expected=f.adjacent.playlistHandoff();
  f.ad(true);
  assert.equal(f.adjacent.playlistHandoff(),null);
  assert.equal(f.adjacent.stillNext(expected),true);
  f.player.getPlaylistIndex=()=>0;
  assert.equal(f.adjacent.stillNext(expected),false);
  f.player.getPlaylistIndex=()=>1;
  f.player.getPlaylist=()=>[a,b,a];
  assert.equal(f.adjacent.stillNext(expected),false);
  f.player.getPlaylist=()=>[a,b,c];
  f.player.getPlaylistId=()=>list+'2';
  assert.equal(f.adjacent.stillNext(expected),false);
});

test('the original page row can independently verify an end after the live playlist is gone',()=>{
  const f=fixture(playlistUrl(b,2));
  const page={playlistId:list,currentIndex:1,contents:[a,b,c].map(videoId=>({playlistPanelVideoRenderer:{videoId}}))};
  f.window.wrappedJSObject={ytInitialData:{contents:{twoColumnWatchNextResults:{playlist:{playlist:page}}}}};
  const planned=f.adjacent.playlistHandoff();
  assert.equal(planned.next,c);
  f.ad(true);
  assert.equal(f.adjacent.playlistHandoff(),null);
  assert.equal(f.adjacent.stillNext(planned),true);
  page.contents[2].playlistPanelVideoRenderer.isPlayable=false;
  assert.equal(f.adjacent.stillNext(planned),false);
  page.contents[2].playlistPanelVideoRenderer.isPlayable=true;
  page.contents[2].playlistPanelVideoRenderer.videoId=a;
  assert.equal(f.adjacent.stillNext(planned),false);
  page.contents[2].playlistPanelVideoRenderer.videoId=c;
  Object.assign(f.player,{getPlaylist:()=>[a,b,a],getPlaylistId:()=>list,getPlaylistIndex:()=>1});
  assert.equal(f.adjacent.stillNext(planned),false);
  f.player.getPlaylist=()=>[];
  f.player.getPlaylistId=()=>list+'X';
  assert.equal(f.adjacent.stillNext(planned),false);
  f.player.getPlaylistId=()=>list;
  f.adjacent.acceptOrder({list,index:2,ids:[b,c]});
  delete f.window.wrappedJSObject;
  assert.equal(f.adjacent.stillNext(planned),false);
});

test('only an actual post-roll with no conflicting row can use the recent pin',()=>{
  const f=fixture(playlistUrl(b,2));
  Object.assign(f.player,{getPlaylist:()=>[a,b,c],getPlaylistIndex:()=>1,getPlaylistId:()=>list,nextVideo(){}});
  const planned=f.adjacent.playlistHandoff();
  f.player.getPlaylist=()=>null;
  assert.equal(f.adjacent.stillNext(planned,true),false);
  f.ad(true);
  assert.equal(f.adjacent.stillNext(planned,false),false);
  assert.equal(f.adjacent.stillNext(planned,true),true);
  f.player.getPlaylist=()=>[];
  assert.equal(f.adjacent.stillNext(planned,true),false);
  f.player.getPlaylist=()=>[a,b,a];
  assert.equal(f.adjacent.stillNext(planned,true),false);
});

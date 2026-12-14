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
  getAttribute:()=>href,matches:()=>disabled,click(){this.clicked=true;}
});
const row=(link,selected=false,ignored=false)=>({
  querySelector:()=>link,matches:()=>selected,closest:()=>ignored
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
    matches:()=>ad,
    querySelector:selector=>links[selector.includes('prev')?0:1]
  };
  document.getElementById=()=>{scans++;return node;};
  const TubeLens={watch,send:(kind,message)=>messages.push({kind,...message})};
  vm.runInNewContext(source,{document,window,location,TubeLens,sessionStorage,URL});
  return {
    adjacent:window.TubeLensAdjacent,player,messages,sessionStorage,scans:()=>scans,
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

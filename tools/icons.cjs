// SPDX-License-Identifier: GPL-3.0-only
// Run with Node.js + sharp on the build machine. The app never loads this script.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const save = (name, data) => {
  const target = path.join(root, name);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  fs.writeFileSync(target, data);
};
const json = (name, obj) => save(name, JSON.stringify(obj, null, 2)+'\n');
const res = 'TubeLens/app/src/main/res/';
const catalog = 'TubeLens-Apple/App/Assets.xcassets/';
const tile = 'M50 0 H78 C118 0 128 10 128 50 L128 78 C128 118 118 128 78 128 H50 C10 128 0 118 0 78 V50 C0 10 10 0 50 0 Z';
const lens = 'M56 16 A40 40 0 0 1 89.2 78.3 L110 99.1 C117.5 106.6 106.6 117.5 99.1 110 L78.3 89.2 A40 40 0 1 1 56 16 Z M56 29 A27 27 0 1 0 56 83 A27 27 0 1 0 56 29 Z';
const play = 'M47 43 C47 39.9 49.7 38.8 52.2 40.3 L73 53 C75.6 54.5 75.6 57.5 73 59 L52.2 71.7 C49.7 73.2 47 72.1 47 69 Z';
const flare = 'M101.9 12.2 Q103.5 6.5 105.1 12.2 C107.5 20.9 109.3 22.5 117.1 24.8 Q122.5 26.5 117.1 28.2 C109.3 30.5 107.5 32.1 105.1 40.8 Q103.5 46.5 101.9 40.8 C99.5 32.1 97.7 30.5 89.9 28.2 Q84.5 26.5 89.9 24.8 C97.7 22.5 99.5 20.9 101.9 12.2 Z';
const colors = ['#FFAC62','#FF3D68','#DC36BC'];
const mint = '#6CF6E1';
const ink = '#141126';
function svg({opaque=false,compact=false}={}) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">\n'+
    '<defs><linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="22" y1="16" x2="94" y2="115">'+
    colors.map((c,i)=>'<stop offset="'+i/2+'" stop-color="'+c+'"/>').join('')+'</linearGradient></defs>\n'+
    (opaque?'<rect width="128" height="128" fill="'+ink+'"/>':'<path fill="'+ink+'" d="'+tile+'"/>')+
    (compact?'<g transform="translate(-5 -5) scale(1.08)">':'<g>')+
    '<path fill="url(#rim)" fill-rule="evenodd" d="'+lens+'"/><path fill="#fff" d="'+play+'"/>'+
    '<path fill="'+mint+'" d="'+flare+'"/></g></svg>\n';
}
function vector({adaptive=false,mono=false,stat=false}={}) {
  const dp = stat?24:adaptive?108:96;
  const tag = (d,c)=>'    <path android:fillColor="'+c+'" android:fillType="evenOdd" android:pathData="'+d+'"/>\n';
  return '<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"\n'+
    '    android:width="'+dp+'dp" android:height="'+dp+'dp" android:viewportWidth="128" android:viewportHeight="128">\n'+
    (adaptive?'  <group android:pivotX="64" android:pivotY="64" android:scaleX="0.61" android:scaleY="0.61">\n':stat?'':tag(tile,ink))+
    (mono?tag(lens,'#FFFFFF'):
    '    <path android:fillType="evenOdd" android:pathData="'+lens+'">\n'+
    '        <aapt:attr name="android:fillColor"><gradient android:startX="22" android:startY="16" android:endX="94" android:endY="115"\n'+
    '            android:startColor="'+colors[0]+'" android:centerColor="'+colors[1]+'" android:endColor="'+colors[2]+'"/></aapt:attr>\n    </path>\n')+
    tag(play,'#FFFFFF')+tag(flare,mono?'#FFFFFF':mint)+(adaptive?'  </group>\n':'')+'</vector>\n';
}
const raster = (size,opaque=false) => sharp(Buffer.from(svg({opaque,compact:size<=24})),{density:576})
  .resize(size,size,{kernel:'lanczos3'})[opaque?'removeAlpha':'ensureAlpha']().png().toBuffer();
function ico(entries){
  const header=Buffer.alloc(6+16*entries.length);
  header.writeUInt16LE(1,2); header.writeUInt16LE(entries.length,4);
  let offset=header.length;
  for(const [i,[size,data]] of entries.entries()){
    const p=6+16*i;
    header[p]=header[p+1]=size%256;
    header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);
    header.writeUInt32LE(data.length,p+8);header.writeUInt32LE(offset,p+12);
    offset+=data.length;
  }
  return Buffer.concat([header,...entries.map(([size,data])=>data)]);
}
async function render(){
  save('artwork/TubeLens.svg',svg());
  save(res+'drawable/launcher_foreground.xml',vector({adaptive:true}));
  save(res+'drawable/mark.xml',vector());
  save(res+'drawable/mono_mark.xml',vector({adaptive:true,mono:true}));
  save(res+'drawable/ic_stat.xml',vector({stat:true,mono:true}));
  const png=new Map();
  for(const size of [16,20,24,32,40,48,64,96,128,256,512,1024])png.set(size,await raster(size));
  for(const folder of ['TubeLens-PC/extension','TubeLens-PC/firefox','TubeLens-Apple/Web']){
    for(const size of [16,20,24,32,40,48,64,96,128,256,512])save(folder+'/icons/'+size+'.png',png.get(size));
  }
  save('TubeLens-PC/install/TubeLens.ico',ico([16,24,32,48,64,128,256].map(n=>[n,png.get(n)])));
  const info={author:'xcode',version:1};
  json(catalog+'Contents.json',{info});
  const app='AppIcon.appiconset/',brand='TubeLensMark.imageset/';
  const images=[{idiom:'universal',platform:'ios',size:'1024x1024',filename:'iOS.png'}];
  save(catalog+app+'iOS.png',await raster(1024,true));
  for(const size of [16,32,128,256,512]){
    for(const scale of [1,2]){
      const filename='mac-'+size+'@'+scale+'x.png';
      images.push({idiom:'mac',size:size+'x'+size,scale:scale+'x',filename});
      save(catalog+app+filename,png.get(size*scale));
    }
  }
  json(catalog+app+'Contents.json',{images,info});
  json(catalog+brand+'Contents.json',{images:[1,2,3].map(n=>({idiom:'universal',filename:'mark@'+n+'x.png',scale:n+'x'})),info});
  for(const n of [1,2,3])save(catalog+brand+'mark@'+n+'x.png',png.get(32*n));
  save('artwork/apple-touch-icon.png',await raster(180,true));
  save('artwork/favicon.ico',ico([16,32,48].map(n=>[n,png.get(n)])));
}
render().catch(error=>{console.error(error);process.exitCode=1});

'use strict';
(()=>{
  let enabled=true,configured=false,stopped=0,revision=0;
  const ready=browser.storage.local.get('ads').then(p=>{if(!configured)enabled=p.ads!==false;},()=>{});
  const youtubeOrigins=['https://m.youtube.com','https://www.youtube.com'];
  const loginOrigins=['https://accounts.google.com','https://accounts.google.co.kr',
    'https://accounts.youtube.com','https://consent.youtube.com','https://consent.google.com'];
  const loginPath=/^\/(?:signin|login|logout|accounts|consent)/;
  function loginDocument(url){
    if(!url)return false;
    try{
      const u=new URL(url);
      return loginOrigins.includes(u.origin)||
        ((youtubeOrigins.includes(u.origin)||u.origin==='https://youtube.com')&&loginPath.test(u.pathname));
    }catch{return false;}
  }
  function trusted(url){
    try{
      const u=new URL(url);
      return youtubeOrigins.includes(u.origin)&&!loginPath.test(u.pathname);
    }catch{return false;}
  }
  browser.runtime.onMessage.addListener((msg,sender)=>{
    if(!trusted(sender.url)||sender.frameId!==0)return;
    if(msg?.type==='shield'&&typeof msg.value==='boolean'){
      const epoch=Number.isSafeInteger(msg.epoch)?msg.epoch:0;
      if(epoch<revision)return;
      revision=epoch;
      configured=true;enabled=msg.value;browser.storage.local.set({ads:enabled});
    }
    if(msg?.type==='stats')return Promise.resolve({stopped,enabled});
  });
  const urls=['https://*.doubleclick.net/*','https://*.googleadservices.com/*','https://*.googlesyndication.com/*'];
  for(const h of ['www','m'])for(const path of ['pagead/','api/stats/ads','get_midroll_info','ptracking?ad_','youtubei/v1/player/ad_break'])
    urls.push('https://'+h+'.youtube.com/'+path+'*');
  browser.webRequest.onBeforeRequest.addListener(async d=>{
    if(d.type==='main_frame'||!trusted(d.documentUrl||d.originUrl))return {};
    // A subframe can have a regular YouTube parent document during sign-in.
    if(loginDocument(d.originUrl)||loginDocument(d.url)||
      d.frameAncestors?.some(frame=>loginDocument(frame.url)))return {};
    await ready;
    if(!enabled)return {};
    stopped++;
    return {cancel:true};
  },{urls},['blocking']);
})();

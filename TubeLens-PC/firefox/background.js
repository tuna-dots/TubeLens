// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const extApi=globalThis.browser??globalThis.chrome;
const host='kr.tubelens.translate', pending=new Map();
let port=null,serial=0,session=0;
let readyProfile,restoring,signingIn,signingOut;
const providers=new Set(['chatgpt','api','anthropic','gemini','xai','openrouter']);
const legacyProviders=new Set(['chatgpt','api']);
const providerOf=settings=>settings.provider??'chatgpt';
const bindingOf=settings=>settings.binding??0;
const hasConsent=settings=>settings.consent===true&&
  (settings.consentProvider===providerOf(settings)||
    (!settings.consentProvider&&!bindingOf(settings)&&legacyProviders.has(providerOf(settings))));
const matchesBinding=(message,settings)=>bindingOf(message)===bindingOf(settings)&&
  (message.provider===providerOf(settings)||(message.provider===undefined&&!bindingOf(settings)));
let settingsWrite=Promise.resolve();
extApi.action.onClicked.addListener(()=>extApi.runtime.openOptionsPage());
const failure=error=>({ok:false,error});
const releaseRepo="tuna-dots/TubeLens";
async function checkUpdates(){
  if(!releaseRepo)return {ok:true,configured:false};
  await extApi.storage.local.set({lastCheck:Date.now()});
  const result=await request('update');
  if(result.ok&&result.configured){
    const available=result.url?{url:result.url,version:result.version}:null;
    await extApi.storage.local.set({available});
    await extApi.action.setBadgeText?.({text:available?'↑':''});
  }
  return result;
}
extApi.runtime.onStartup?.addListener(async()=>{
  if(!releaseRepo)return;
  const {daily,lastCheck=0}=await extApi.storage.local.get(['daily','lastCheck']);
  if(daily===true&&(Date.now()-lastCheck>=86400000||lastCheck>Date.now()))await checkUpdates();
});
function connection(){
  if(port)return port;
  const p=extApi.runtime.connectNative(host);
  p.onDisconnect.addListener(()=>{
    void extApi.runtime.lastError;
    if(port!==p)return;
    port=null;
    readyProfile=restoring=undefined;
    for(const [id,w] of pending){w.finish(failure('host'));}
  });
  p.onMessage.addListener(m=>{
    if(port!==p)return;
    const w=pending.get(m.id);
    if(!w)return;
    if(w.type==='login'&&typeof m.open==='string'){
      if(w.opened.size<2&&!w.opened.has(m.open)&&m.open.startsWith('https://auth.openai.com/api/accounts/authorize?')){
        w.opened.add(m.open);extApi.tabs.create({url:m.open});
      }
      return;
    }
    w.finish(m);
  });
  return port=p;
}
function request(type,data={}){
  if(pending.size>=10&&!['cancel','logout'].includes(type))return Promise.resolve(failure('busy'));
  return new Promise(resolve=>{
    const id=++serial;
    const finish=answer=>{pending.delete(id);clearTimeout(timer);resolve(answer);};
    const timer=setTimeout(()=>finish(failure('timeout')),type==='login'?710000:70000);
    pending.set(id,{type,finish,opened:new Set()});
    try{connection().postMessage({type,id,...data});}catch{finish(failure('host'));}
  });
}
function loadModels(profile){
  if(!profile)return request('models');
  if(restoring)return restoring;
  const result=request('models',{profile});
  const current=port;
  restoring=result.then(answer=>{
    if(port===current&&!signingOut&&answer.ok)readyProfile=profile;
    return answer;
  }).finally(()=>{if(port===current)restoring=undefined;});
  return restoring;
}
async function login(profile){
  if(!profile&&/\bWindows NT\b/i.test(globalThis.navigator?.userAgent||'')){
    // Only this random handle is stored in the browser, never OAuth tokens.
    profile=crypto.randomUUID();
    await extApi.storage.local.set({sessionProfile:profile});
  }
  if(signingOut)return failure('disabled');
  const result=request('login',profile?{profile}:{});
  const current=port,answer=await result;
  if(port===current&&!signingOut&&answer.ok)readyProfile=profile;
  return answer;
}
async function logout(settings,profile,nextProvider){
  session++;
  readyProfile=undefined;
  if(port)void request('cancel');
  const previousProvider=providerOf(settings);
  const next={...settings,provider:nextProvider,enabled:false,consent:false,consentProvider:null,model:'',
    binding:bindingOf(settings)+1};
  await extApi.storage.local.set({settings:next});
  if(!port&&!profile)return {ok:true,settings:next};
  const result=request('logout',previousProvider==='chatgpt'?(profile?{profile}:{}):{provider:previousProvider});
  const current=port,answer=await result;
  if(current&&port===current)current.disconnect();
  if(port===current)port=null;
  restoring=undefined;
  for(const w of pending.values())w.finish(failure('signed_out'));
  if(profile)await extApi.storage.local.set({sessionProfile:null});
  return {...answer,settings:next};
}
async function changeSettings(message){
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(!matchesBinding(message,settings))return {...failure('disabled'),settings};
  if(message.type==='saveSettings'){
    const patch=message.patch;
    if(!patch||typeof patch!=='object')return failure('invalid');
    const next={...settings};
    for(const key of ['enabled','captions','comments','chat','dual','consent']){
      if(typeof patch[key]==='boolean')next[key]=patch[key];
    }
    for(const key of ['target','model']){
      if(typeof patch[key]==='string'&&patch[key].length<=240)next[key]=patch[key];
    }
    if(patch.consent===true){
      next.consentProvider=providerOf(settings);
      next.captions??=true;
      next.dual??=true;
    }
    if(patch.consent===false)return failure('invalid');
    if(!hasConsent(next)){next.enabled=false;next.model='';}
    await extApi.storage.local.set({settings:next});
    return {ok:true};
  }
  const nextProvider=message.type==='switchProvider'?message.choice:providerOf(settings);
  if(!providers.has(nextProvider))return failure('invalid');
  if(message.type==='switchProvider'&&nextProvider===providerOf(settings))return {ok:true,settings};
  signingOut=logout(settings,profile,nextProvider).finally(()=>{signingOut=undefined;});
  return signingOut;
}
async function dispatch(m,s){
  if(s.id!==extApi.runtime.id||!m||typeof m.type!=='string')return failure('invalid');
  const panel=s.url===extApi.runtime.getURL('settings.html')&&!s.tab?.incognito;
  if(panel&&['logout','switchProvider','saveSettings'].includes(m.type)){
    const operation=settingsWrite.then(()=>changeSettings(m));
    settingsWrite=operation.catch(()=>{});
    return operation;
  }
  const before=session;
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(signingOut||!panel&&before!==session)return failure('disabled');
  const provider=providerOf(settings);
  if(!providers.has(provider))return failure('invalid');
  if(panel){
    if(m.type==='releaseInfo'){
      const {available}=await extApi.storage.local.get('available');
      return {ok:true,configured:!!releaseRepo,available:releaseRepo?available:null};
    }
    if(m.type==='update')return checkUpdates();
    if(!matchesBinding(m,settings))return failure('disabled');
    if(!hasConsent(settings))return failure('consent');
    if(provider!=='chatgpt'){
      if(m.type==='models')return request('models',{provider});
      if(m.type==='apiConnect'&&typeof m.key==='string'&&/^[A-Za-z0-9_.-]{16,520}$/.test(m.key))
        return request('apiConnect',{provider,key:m.key});
      return failure('invalid');
    }
    if(m.type==='login'){
      if(!signingIn)signingIn=login(profile).finally(()=>{signingIn=undefined;});
      return signingIn;
    }
    if(m.type==='models')return signingIn||loadModels(profile);
    return failure('invalid');
  }
  const trusted=url=>/^https:\/\/(?:www|m)\.youtube\.com\/(?!signin|login|logout|accounts|consent)/i.test(url||'');
  if(!trusted(s.url)||!trusted(s.tab?.url||s.url)||s.tab?.incognito||m.type!=='translate')return failure('invalid');
  const url=new URL(s.url);
  const watch=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:live|shorts)\/([\w-]+)(?:\/|$)/)?.[1];
  if(m.kind==='chat'?!/^\/live_chat(?:_replay)?\/?$/.test(url.pathname):
      s.frameId!==0||!/^[\w-]{1,32}$/.test(watch||''))return failure('invalid');
  if(!Array.isArray(m.texts)||!m.texts.length||m.texts.length>12||
     m.texts.some(t=>typeof t!=='string'||!t.trim()||t.length>6000)||m.texts.join('').length>6000)return failure('invalid');
  if(!matchesBinding(m,settings)||!hasConsent(settings)||!settings.model||settings.target!==m.target)return failure('consent');
  const manual=['title','description'].includes(m.kind);
  if(!manual&&(!['captions','comments','chat'].includes(m.kind)||settings.enabled!==true||settings[m.kind]!==true))return failure('disabled');
  if(profile&&provider==='chatgpt'&&readyProfile!==profile){
    if(signingIn)return failure('signed_out');
    const restored=await loadModels(profile);
    if(before!==session||signingOut)return failure('disabled');
    if(!restored.ok||!port||readyProfile!==profile)return failure(restored.error||'signed_out');
  }
  if(!port)return failure('signed_out');
  const reply=await request('translate',{kind:m.kind,texts:m.texts,target:m.target,model:settings.model,
    ...(provider==='chatgpt'?{}:{provider})});
  return before===session?reply:failure('disabled');
}
extApi.runtime.onMessage.addListener((msg,sender,reply)=>{
  dispatch(msg,sender).then(reply,()=>reply(failure('invalid')));return true;
});
extApi.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.settings){
    session++;
    if(port)request('cancel');
  }
});

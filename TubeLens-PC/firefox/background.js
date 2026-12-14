// SPDX-License-Identifier: GPL-3.0-only
'use strict';
if(typeof importScripts==='function')importScripts('compatible.js','update-notes-state.js');
const parked=new Map();
const extApi=globalThis.browser??globalThis.chrome;
const host='kr.tubelens.translate', pending=new Map();
let port=null,serial=0,session=0;
let readyProfile,restoring,signingIn,signingOut;
const providers=new Set(['chatgpt','api','anthropic','gemini','xai','openrouter','local',...compatibleServices.keys()]);
const legacyProviders=new Set(['chatgpt','api']);
const captionLanguages=new Set(['ko','en','ja','zh-Hans','zh-Hant','es','pt','fr','de','it','ru','tr','ar','hi','id','vi','th']);
const providerOf=settings=>settings.provider??'chatgpt';
const bindingOf=settings=>settings.binding??0;
const destination=settings=>providerOf(settings)==='custom'?{baseUrl:settings.baseUrl}:{};
const hasConsent=settings=>settings.consent===true&&
  (providerOf(settings)!=='custom'||!!customBase(settings.baseUrl))&&
  (settings.consentProvider===providerOf(settings)||
    (!settings.consentProvider&&!bindingOf(settings)&&legacyProviders.has(providerOf(settings))));
const matchesBinding=(message,settings)=>bindingOf(message)===bindingOf(settings)&&
  (message.provider===providerOf(settings)||(message.provider===undefined&&!bindingOf(settings)));
let settingsWrite=Promise.resolve();
// A diagnostic can only reach the tab where the user opened TubeLens.
let sourceTab;
extApi.action.onClicked.addListener(tab=>{
  sourceTab=tab&&!tab.incognito&&Number.isInteger(tab.id)?tab.id:undefined;
  return extApi.runtime.openOptionsPage();
});
const failure=error=>({ok:false,error});
const releaseRepo="tuna-dots/TubeLens";
const releasePage=releaseRepo?'https://github.com/'+releaseRepo+'/releases':null;
const version=extApi.runtime.getManifest().version;
const updateNotes=globalThis.TubeLensUpdateNotesState?.create(extApi.storage.local,version);
const updateStates=new Set(['current','available','manual','applied','restart','busy','unavailable']);
const updateTypes=new Set(['updateInfo','updateCheck','updateApply','updatePreference']);
const versionPattern=/^(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}$/;
const updateDay=86400000;
let updateJob;
function isNewer(candidate){
  if(typeof candidate!=='string'||!versionPattern.test(candidate))return false;
  const running=version.split('.').map(Number);
  const parts=candidate.split('.').map(Number);
  const difference=parts.findIndex((part,i)=>part!==running[i]);
  return difference!==-1&&parts[difference]>running[difference];
}
function nativeUpdate(type){
  // A dedicated port outlives a slow update and keeps it separate from sign-in.
  return new Promise(resolve=>{
    let updatePort,finished=false;
    const finish=answer=>{
      if(finished)return;
      finished=true;
      clearTimeout(timer);
      try{updatePort?.disconnect();}catch{}
      resolve(answer);
    };
    const timer=setTimeout(()=>finish(failure('timeout')),type==='updateApply'?300000:30000);
    try{
      updatePort=extApi.runtime.connectNative(host);
      updatePort.onMessage.addListener(answer=>{if(answer?.id===1)finish(answer);});
      updatePort.onDisconnect.addListener(()=>{
        void extApi.runtime.lastError;
        finish(failure('host'));
      });
      updatePort.postMessage({id:1,type,version});
    }catch{finish(failure('host'));}
  });
}
function updateResult(answer){
  if(!answer?.ok||!updateStates.has(answer.state))return null;
  const result={state:answer.state,managed:answer.managed===true};
  if(isNewer(answer.latestVersion))result.latestVersion=answer.latestVersion;
  if(Number.isSafeInteger(answer.checkedAt)&&answer.checkedAt>0&&answer.checkedAt<=Date.now())
    result.checkedAt=answer.checkedAt;
  return result;
}
function updateView(result,{autoUpdateEnabled,daily}){
  const {latestVersion}=result;
  return {ok:true,version,enabled:autoUpdateEnabled===true,daily:daily===true,...result,
    manualUrl:releasePage&&latestVersion?releasePage+'/tag/desktop-v'+latestVersion:releasePage};
}
// A native port can disconnect during browser startup before the first reply.
// Probe the installed version before retrying an interrupted installation.
async function updateRequest(type,automatic=false){
  const first=await nativeUpdate(type);
  if(first?.error!=='host')return first;
  await new Promise(resolve=>setTimeout(resolve,850));
  if(type==='updateStatus')return nativeUpdate(type);
  if(type==='updateApply'){
    const status=await nativeUpdate('updateStatus');
    if(!status?.ok||status.state!=='current'||!status.managed)return status;
  }
  if(automatic){
    const {autoUpdateEnabled,daily}=await extApi.storage.local.get(['autoUpdateEnabled','daily']);
    if(type==='updateApply'?autoUpdateEnabled!==true:daily!==true)return first;
  }
  return nativeUpdate(type);
}
async function inspectUpdate(){
  if(!releasePage)return {state:'unconfigured',managed:false};
  const answer=await updateRequest('updateStatus');
  return updateResult(answer)??{state:answer?.error==='host'?'host':'manual',managed:false};
}
async function updateBadge(result){
  const needsAttention=['available','applied','restart'].includes(result.state)||
    result.state==='manual'&&Boolean(result.latestVersion);
  try{await extApi.action.setBadgeText?.({text:needsAttention?'↑':''});}catch{}
}
async function updateInfo(){
  if(updateJob)await updateJob;
  const local=await inspectUpdate();
  const stored=await extApi.storage.local.get(['autoUpdateEnabled','daily','updateCache']);
  const {updateCache}=stored;
  const previous=updateCache?.version===version?updateCache.result:null;
  if(previous&&local.managed===previous.managed&&!['applied','restart'].includes(previous.state)&&
     ['current','manual','unavailable'].includes(local.state)){
    return updateView({...previous,checkedAt:local.checkedAt??previous.checkedAt},stored);
  }
  if(local.state==='restart')await updateBadge(local);
  const state=local.state==='current'&&!local.checkedAt&&!previous?.checkedAt?'idle':local.state;
  const checkedAt=local.checkedAt??previous?.checkedAt;
  return updateView({...local,state,...(checkedAt&&{checkedAt})},stored);
}
async function runUpdate(type,automatic){
  const stored=await extApi.storage.local.get(['autoUpdateEnabled','daily','lastCheck','updateLastStartup','updateCache']);
  if(!releasePage)return updateView({state:'unconfigured',managed:false},stored);
  const now=Date.now();
  if(automatic){
    const recent=stamp=>Number.isSafeInteger(stamp)&&stamp<=now&&now-stamp<updateDay;
    if((stored.autoUpdateEnabled!==true&&stored.daily!==true)||recent(stored.updateLastStartup)||recent(stored.lastCheck))return;
    await extApi.storage.local.set({updateLastStartup:now});
    const {autoUpdateEnabled,daily}=await extApi.storage.local.get(['autoUpdateEnabled','daily']);
    if(autoUpdateEnabled!==true&&daily!==true)return;
    type=autoUpdateEnabled===true?'updateApply':'updateCheck';
  }
  if(type==='updateCheck')await extApi.storage.local.set({lastCheck:now});
  const answer=await updateRequest(type,automatic);
  if(automatic&&answer?.error==='host'){
    // A failed local connection did not check GitHub. Allow the next startup to retry.
    await extApi.storage.local.set({updateLastStartup:0,...(type==='updateCheck'?{lastCheck:0}:{})});
  }
  let result=updateResult(answer);
  if(!result&&type==='updateCheck'&&answer?.error==='invalid'){
    const legacy=await nativeUpdate('update');
    const latestVersion=isNewer(legacy?.version)?legacy.version:undefined;
    if(legacy?.ok&&legacy.configured)result={state:latestVersion?'manual':'current',managed:false,latestVersion,checkedAt:now};
    else if(!legacy?.ok)result={state:'unavailable',managed:false};
  }
  const previous=stored.updateCache?.version===version?stored.updateCache.result:null;
  result??={state:answer?.error==='host'?'host':answer?.error==='invalid'?'manual':'unavailable',
    managed:answer?.error!=='invalid'&&previous?.managed===true};
  if(!result.checkedAt&&['current','available','applied'].includes(result.state))result.checkedAt=Date.now();
  result.checkedAt??=previous?.checkedAt;
  await extApi.storage.local.set({updateCache:{version,result}});
  await updateBadge(result);
  const preferences=await extApi.storage.local.get(['autoUpdateEnabled','daily']);
  return updateView(result,preferences);
}
async function performUpdate(type,automatic=false){
  if(updateJob){
    if(automatic)return;
    const stored=await extApi.storage.local.get(['autoUpdateEnabled','daily']);
    return updateView({state:'busy'},stored);
  }
  updateJob=runUpdate(type,automatic).finally(()=>{updateJob=undefined;});
  return updateJob;
}
async function dispatchUpdate(message){
  if(message.type==='updateInfo')return updateInfo();
  if(message.type==='updatePreference'){
    const {preference,enabled}=message;
    if(!['autoUpdateEnabled','daily'].includes(preference)||typeof enabled!=='boolean')return failure('invalid');
    if(enabled&&(!releasePage||preference==='autoUpdateEnabled'&&!(await inspectUpdate()).managed))
      return failure('invalid');
    await extApi.storage.local.set({[preference]:enabled});
    return {ok:true,[preference==='daily'?'daily':'enabled']:enabled};
  }
  if(message.type==='updateApply'&&!(await inspectUpdate()).managed)return updateInfo();
  return performUpdate(message.type);
}
const checkAtStartup=()=>performUpdate('updateApply',true).catch(()=>{});
extApi.runtime.onStartup?.addListener(checkAtStartup);
// Some browsers reload unpacked extensions as installations during startup.
// The opt-in, in-flight job and daily limit are shared by both events.
extApi.runtime.onInstalled?.addListener(details=>{
  void updateNotes?.observe(details).catch(()=>{});
  const {reason}=details;
  if(reason==='install'||reason==='update')return checkAtStartup();
});
function connection(){
  if(port)return port;
  const p=extApi.runtime.connectNative(host);
  p.onDisconnect.addListener(()=>{
    void extApi.runtime.lastError;
    for(const [name,held] of parked)if(held===p)parked.delete(name);
    if(port!==p)return;
    port=null;
    readyProfile=restoring=undefined;
    for(const [id,w] of pending){w.finish(failure('host'));}
  });
  p.onMessage.addListener(m=>{
    if(port!==p)return;
    const w=pending.get(m.id);
    if(!w)return;
    if(m.progress===true){
      if(w.type==='translate')w.progress?.(m);
      return;
    }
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
function request(type,data={},progress){
  if(pending.size>=10&&!['cancel','logout'].includes(type))return Promise.resolve(failure('busy'));
  return new Promise(resolve=>{
    const id=++serial;
    const finish=answer=>{pending.delete(id);clearTimeout(timer);resolve(answer);};
    const timer=setTimeout(()=>finish(failure('timeout')),type==='login'?710000:
      data.provider==='local'&&type==='translate'?315000:70000);
    pending.set(id,{type,finish,progress,opened:new Set()});
    try{connection().postMessage({type,id,...data});}catch{finish(failure('host'));}
  });
}
const windows=()=>/\bWindows NT\b/i.test(globalThis.navigator?.userAgent||'');
const nativeScope=(provider,profile)=>({
  ...(provider==='chatgpt'?{}:{provider}),...(profile&&provider!=='local'?{profile}:{})
});
function loadModels(profile,provider='chatgpt',settings={}){
  if(!profile)return request('models',{...nativeScope(provider),...destination(settings)});
  if(restoring)return restoring;
  const result=request('models',{...nativeScope(provider,profile),...destination(settings)});
  const current=port;
  restoring=result.then(answer=>{
    if(port===current&&!signingOut&&answer.ok)readyProfile=profile;
    return answer;
  }).finally(()=>{if(port===current)restoring=undefined;});
  return restoring;
}
async function login(profile){
  if(!profile&&windows()){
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
async function connectApi(provider,profile,key,options){
  if(!profile&&windows()){
    profile=crypto.randomUUID();
    await extApi.storage.local.set({sessionProfile:profile});
  }
  if(signingOut)return failure('disabled');
  const result=request('apiConnect',{...nativeScope(provider,profile),key,...options});
  const current=port,answer=await result;
  if(port===current&&!signingOut&&answer.ok)readyProfile=profile;
  return answer;
}
function closeSession(keep){
  const previous=port;
  port=null;restoring=readyProfile=undefined;
  if(keep&&previous)parked.set(keep,previous);
  else if(previous)previous.disconnect();
  for(const w of pending.values())w.finish(failure('signed_out'));
}
// A provider switch suspends just that connection. The next provider gets its
// own profile and explicit consent. A logout still erases the active profile.
async function switchProvider(settings,profile,nextProvider){
  const previous=providerOf(settings);
  const {connections={},pausedCloud,pausedLocal}=await extApi.storage.local.get(['connections','pausedCloud','pausedLocal']);
  const slots={...connections};
  for(const older of [pausedCloud,pausedLocal]){
    if(older&&providers.has(older.provider)&&!slots[older.provider])slots[older.provider]=older;
  }
  const saved=slots[nextProvider];
  const restore=saved?.provider===nextProvider&&saved.consent===true&&
    (nextProvider!=='custom'||!!customBase(saved.baseUrl));
  delete slots[nextProvider];
  if(hasConsent(settings))slots[previous]={provider:previous,consent:true,model:settings.model||'',
    profile:profile||null,...destination(settings)};
  else delete slots[previous];
  const next={...settings,provider:nextProvider,enabled:false,consent:restore,
    consentProvider:restore?nextProvider:null,model:restore?saved.model:'',binding:bindingOf(settings)+1};
  delete next.baseUrl;
  if(restore&&nextProvider==='custom')next.baseUrl=customBase(saved.baseUrl);
  await extApi.storage.local.set({settings:next,sessionProfile:restore?saved.profile:null,
    connections:slots,pausedCloud:null,pausedLocal:null});
  session++;
  if(port)void request('cancel');
  // Keep only memory-only connections and active OAuth refreshes alive.
  closeSession(slots[previous]&&previous!=='local'&&(!profile||previous==='chatgpt')?previous:null);
  port=parked.get(nextProvider)||null;
  parked.delete(nextProvider);
  return {ok:true,settings:next};
}
async function logout(settings,profile,nextProvider){
  session++;
  readyProfile=undefined;
  if(port)void request('cancel');
  const previousProvider=providerOf(settings);
  const next={...settings,provider:nextProvider,enabled:false,consent:false,consentProvider:null,model:'',
    binding:bindingOf(settings)+1};
  delete next.baseUrl;
  const answer=port||profile?await request('logout',{...nativeScope(previousProvider,profile),...destination(settings)}):{ok:true};
  closeSession();
  if(!answer.ok&&profile&&previousProvider!=='chatgpt'){
    const stopped={...settings,enabled:false,binding:next.binding};
    await extApi.storage.local.set({settings:stopped});
    return {...answer,settings:stopped};
  }
  await extApi.storage.local.set({settings:next,sessionProfile:null});
  return {...answer,settings:next};
}
async function changeSettings(message){
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(!matchesBinding(message,settings))return {...failure('disabled'),settings};
  if(message.type==='saveSettings'){
    const patch=message.patch;
    if(!patch||typeof patch!=='object')return failure('invalid');
    const next={...settings};
    for(const key of ['enabled','captions','comments','commentAhead','chat','dual','consent','allowAutoCaptions']){
      if(typeof patch[key]==='boolean')next[key]=patch[key];
    }
    for(const key of ['target','model']){
      if(typeof patch[key]==='string'&&patch[key].length<=(key==='model'?256:240))next[key]=patch[key];
    }
    if(Object.hasOwn(patch,'rpm')){
      if(!Number.isInteger(patch.rpm)||patch.rpm<1||patch.rpm>60)return failure('invalid');
      next.rpm=patch.rpm;
    }
    if(patch.displayOrder==='translation-first'||patch.displayOrder==='original-first')next.displayOrder=patch.displayOrder;
    if(Array.isArray(patch.captionPriority)){
      next.captionPriority=[...new Set(patch.captionPriority.filter(code=>captionLanguages.has(code)))];
    }
    if(patch.consent===true){
      if(providerOf(settings)==='custom'){
        const base=customBase(patch.baseUrl);
        if(!base||settings.consent&&base!==settings.baseUrl)return failure('invalid');
        next.baseUrl=base;
      }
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
  const switching=message.type==='switchProvider';
  if(switching&&signingIn)return {...failure('busy'),settings};
  signingOut=(switching?switchProvider(settings,profile,nextProvider):logout(settings,profile,nextProvider))
    .finally(()=>{signingOut=undefined;});
  return signingOut;
}
async function dispatch(m,s){
  if(s.id!==extApi.runtime.id||!m||typeof m.type!=='string')return failure('invalid');
  const panel=s.url===extApi.runtime.getURL('settings.html')&&!s.tab?.incognito;
  if(m.type==='updateNotesClaim'){
    if(!panel&&(s.frameId!==0||s.tab?.incognito||!/^https:\/\/(?:www|m)\.youtube\.com\//i.test(s.url||'')))return failure('invalid');
    return {ok:true,version:await updateNotes?.claim()};
  }
  if(m.type==='commentStatus'||m.type==='captionStatus'){
    if(!panel||sourceTab===undefined)return failure('invalid');
    try{return await extApi.tabs.sendMessage(sourceTab,{type:m.type},{frameId:0});}
    catch{return failure('unavailable');}
  }
  if(updateTypes.has(m.type))return panel?dispatchUpdate(m):failure('invalid');
  if(panel&&['logout','switchProvider','saveSettings'].includes(m.type)){
    const operation=settingsWrite.then(()=>changeSettings(m));
    settingsWrite=operation.catch(()=>{});
    return operation;
  }
  if(panel&&signingOut&&['models','localInfo'].includes(m.type))await signingOut;
  const before=session;
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(signingOut||!panel&&before!==session)return failure('disabled');
  const provider=providerOf(settings);
  if(!providers.has(provider))return failure('invalid');
  if(panel){
    if(!matchesBinding(m,settings))return failure('disabled');
    if(provider==='local'){
      if(['localInfo','localStatus','localCancel'].includes(m.type))return request(m.type,{provider});
      if(m.type!=='localInstall'||typeof m.slug!=='string'||m.slug.length>64)return failure('invalid');
      if(!hasConsent(settings))return failure('consent');
      return request('localInstall',{provider,slug:m.slug});
    }
    if(!hasConsent(settings))return failure('consent');
    if(provider!=='chatgpt'){
      if(m.type==='models')return signingIn||loadModels(profile,provider,settings);
      const compatible=compatibleServices.has(provider);
      if(compatible&&provider==='custom'&&m.type!=='models'&&customBase(m.baseUrl)!==settings.baseUrl)return failure('consent');
      if(m.type==='apiTest'&&compatible&&compatibleModel(settings.model)&&captionLanguages.has(settings.target)){
        if(signingIn)return failure('busy');
        if(profile&&readyProfile!==profile){
          const answer=await loadModels(profile,provider,settings);
          if(!answer.ok||before!==session||signingOut)return failure('signed_out');
        }
        return request('apiTest',{...nativeScope(provider,profile),...destination(settings),
          model:settings.model,target:settings.target,consent:true});
      }
      const validKey=typeof m.key==='string'&&(compatible?
        m.key.length<=1024&&/^[a-zA-Z0-9._~+\/-]+=*(?![\s\S])/.test(m.key):/^[A-Za-z0-9_.-]{16,520}$/.test(m.key));
      if(m.type==='apiConnect'&&validKey){
        if(compatible&&m.model&&!compatibleModel(m.model))return failure('invalid');
        if(signingIn)return failure('busy');
        signingIn=connectApi(provider,profile,m.key,compatible?{...destination(settings),consent:true,...(m.model?{model:m.model,target:settings.target}:{})}:{}).finally(()=>{signingIn=undefined;});
        return signingIn;
      }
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
  if(profile&&provider!=='local'&&readyProfile!==profile){
    if(signingIn)return failure('signed_out');
    const restored=await loadModels(profile,provider,settings);
    if(before!==session||signingOut)return failure('disabled');
    if(!restored.ok||!port||readyProfile!==profile)return failure(restored.error||'signed_out');
  }
  if(!port&&provider!=='local')return failure('signed_out');
  // Route previews only to the document that initiated this request.
  const progress=!manual&&Number.isInteger(s.tab?.id)&&Number.isInteger(s.frameId)&&
    typeof m.stream==='string'&&/^[a-f0-9-]{36}$/.test(m.stream)?async ({index,text})=>{
      if(session!==before||!Number.isInteger(index)||index<0||index>=m.texts.length||
        typeof text!=='string'||!text.trim()||text.length>12000)return;
      try{
        const destination=s.documentId?{documentId:s.documentId}:{frameId:s.frameId};
        await extApi.tabs.sendMessage(s.tab.id,{type:'translationRow',stream:m.stream,index,text},destination);
      }catch{} // The final reply still works if a frame closed or does not support previews.
    }:null;
  const reply=await request('translate',{kind:m.kind,texts:m.texts,target:m.target,model:settings.model,...destination(settings),
    ...(progress?{streamRows:true}:{}),...(Number.isInteger(settings.rpm)?{rpm:settings.rpm}:{}),...(provider==='chatgpt'?{}:{provider})},progress);
  return before===session?reply:failure('disabled');
}
extApi.runtime.onMessage.addListener((msg,sender,reply)=>{
  dispatch(msg,sender).then(reply,()=>reply(failure('invalid')));return true;
});
extApi.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.settings){
    const translationSettings=({displayOrder,dual,rpm,...rest})=>JSON.stringify(rest);
    const {oldValue,newValue}=changes.settings;
    if(translationSettings(oldValue??{})===translationSettings(newValue??{}))return;
    session++;
    if(port)request('cancel');
  }
});

// SPDX-License-Identifier: GPL-3.0-only
'use strict';
if(typeof importScripts==='function')importScripts('compatible.js','update-notes-state.js','update-history.js','recommend.js','role-router.js');
const parked=new Map(),cancelledUsage=new Map();
const extApi=globalThis.browser??globalThis.chrome;
const host='kr.tubelens.translate', pending=new Map();
let port=null,serial=0,session=0;
let readyProfile,restoring,signingIn,signingOut;
const providers=new Set(['chatgpt','api','anthropic','gemini','xai','openrouter','local',...compatibleServices.keys()]);
const legacyProviders=new Set(['chatgpt','api']);
const languages=new Set(['ko','en','ja','zh-Hans','zh-Hant','es','pt','fr','de','it','ru','tr','ar','hi','id','vi','th']);
const providerOf=settings=>settings.provider??'chatgpt';
const bindingOf=settings=>settings.binding??0;
const destination=settings=>providerOf(settings)==='custom'?{baseUrl:settings.baseUrl}:{};
const hasConsent=settings=>settings.consent===true&&
  (providerOf(settings)!=='custom'||!!customBase(settings.baseUrl))&&
  (settings.consentProvider===providerOf(settings)||
    (!settings.consentProvider&&!bindingOf(settings)&&legacyProviders.has(providerOf(settings))));
const matchesBinding=(message,settings)=>bindingOf(message)===bindingOf(settings)&&
  (message.provider===providerOf(settings)||(message.provider===undefined&&!bindingOf(settings)));
const blockedModels=settings=>Array.isArray(settings.blockedModels)?settings.blockedModels:[];
const paidProvider=provider=>provider!=='chatgpt'&&provider!=='local'&&providers.has(provider);
const autoFailureOf=settings=>Object.hasOwn(settings.autoFailures||{},settings.model)?settings.autoFailures[settings.model]:undefined;
const autoStop=settings=>{
  const reason=autoFailureOf(settings)?.reason;
  return ['bad_request','paused','unsupported_model'].includes(reason)?reason:'';
};
const tokenFields=['inputTokens','outputTokens','totalTokens'];
const translationPromptLimit=1000;
const normalizeTranslationPrompt=value=>typeof value==='string'&&value.length<=translationPromptLimit
  ?value.replace(/\r\n?/g,'\n').trim():'';
const modelAccessOrder=new Map();
let accessSequence=0,credentialRevision=0;
let settingsWrite=Promise.resolve();
function withSettingsWrite(work){
  const operation=settingsWrite.then(work);
  settingsWrite=operation.catch(()=>{});
  return operation;
}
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
function connection(secondary){
  if(secondary?parked.has(secondary):port)return secondary?parked.get(secondary):port;
  const p=extApi.runtime.connectNative(host);
  p.onDisconnect.addListener(()=>{
    void extApi.runtime.lastError;
    for(const [name,held] of parked)if(held===p)parked.delete(name);
    for(const [id,job] of cancelledUsage)if(job.port===p)cancelledUsage.delete(id);
    if(port===p){port=null;readyProfile=restoring=undefined;}
    for(const w of pending.values())if(w.port===p)w.finish(failure('host'));
  });
  p.onMessage.addListener(m=>{
    if(m.level&&!m.ok&&m.error!=='protected_duplicate'&&!m.error?.startsWith('protection_'))
      void extApi.storage.local.set({protectionChanged:Date.now()}).catch(()=>{});
    const cancelled=cancelledUsage.get(m.id);
    if(cancelled?.port===p&&m.progress!==true){
      cancelledUsage.delete(m.id);
      if(hasUsageCount(m))void withSettingsWrite(()=>recordUsage(cancelled.provider,m)).catch(()=>{});
    }
    const w=pending.get(m.id);
    if(!w||w.port!==p)return;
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
    if(['models','login','apiConnect','localInfo'].includes(w.type)){
      if(m.ok&&Array.isArray(m.models))portModels.set(p,m.models.map(row=>row.slug));
      else if(!m.ok&&['signed_out','key_rejected','permission'].includes(m.error))portModels.delete(p);
    }
    w.finish(m);
  });
  if(secondary){parked.set(secondary,p);return p;}
  return port=p;
}
const portModels=new WeakMap();
function request(type,data={},progress,job,selectedPort){
  if(pending.size>=10&&!['cancel','logout'].includes(type))return Promise.resolve(failure('busy'));
  return new Promise(resolve=>{
    const id=++serial;
    if(job)job.nativeId=id;
    const finish=answer=>{pending.delete(id);clearTimeout(timer);resolve(answer);};
    const timer=setTimeout(()=>finish(failure('timeout')),type==='login'?710000:
      ['speechInfo','hasPrepared'].includes(type)?8000:
      data.provider==='local'&&type==='translate'?315000:70000);
    try{
      const route=selectedPort||connection();
      pending.set(id,{type,port:route,provider:data.provider,finish,progress,opened:new Set()});
      route.postMessage({type,id,...data});
    }catch{finish(failure('host'));}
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
async function connectApi(provider,profile,key,options,message,manual){
  if(!profile&&windows()){
    profile=crypto.randomUUID();
    await extApi.storage.local.set({sessionProfile:profile});
  }
  if(signingOut)return failure('disabled');
  const start=rpm=>{
    const result=request('apiConnect',{...nativeScope(provider,profile),key,...options,...rpm});
    return {result,current:port};
  };
  const started=manual?await startPaidApi(message,start):start();
  if(!started.result)return started;
  const {result,current}=started,answer=await result;
  if(manual&&hasUsageCount(answer)){
    await withSettingsWrite(()=>recordUsage(provider,answer));
  }
  if(port===current&&!signingOut&&answer.ok){
    readyProfile=profile;
    await withSettingsWrite(async()=>{
      const {settings={}}=await extApi.storage.local.get('settings');
      if(!matchesBinding(message,settings))return;
      credentialRevision++;
      modelAccessOrder.clear();
      if(blockedModels(settings).length||settings.autoFailures)
        await extApi.storage.local.set({settings:{...settings,blockedModels:[],autoFailures:{}}});
    });
  }
  return answer;
}
function sampleSelection(message,settings){
  if(signingOut||message.provider!==providerOf(settings)||message.binding!==bindingOf(settings)||!hasConsent(settings))
    return 'disabled';
  if(providerOf(settings)==='custom'&&message.baseUrl!==settings.baseUrl)return 'consent';
  if(!compatibleModel(message.model)||!languages.has(message.target))return 'invalid';
  if(TLRecommend.isSpeechOnlyModel(providerOf(settings),message.model))return 'unsupported_model';
  const selected=message.type==='apiTest'?message.model:message.selectedModel;
  if(selected!==(settings.model||'')||message.target!==settings.target)return 'sample_changed';
}
function startPaidApi(message,start){
  // Keep the final selection read and the native send in the settings queue.
  // The queue is released as soon as the request starts.
  return withSettingsWrite(async()=>{
    const {settings={}}=await extApi.storage.local.get('settings');
    const error=sampleSelection(message,settings);
    return error?failure(error):start(Number.isInteger(settings.rpm)?{rpm:settings.rpm}:{},settings);
  });
}
const hasUsageCount=reply=>Number.isSafeInteger(reply.requestCount)&&reply.requestCount>0;
async function recordUsage(provider,reply){
  const {apiUsage={}}=await extApi.storage.local.get('apiUsage');
  const previous=apiUsage[provider]||{};
  const next={requests:(previous.requests||0)+reply.requestCount};
  for(const key of tokenFields){
    const reported=reply.usage?.[key];
    const known=Number.isSafeInteger(reported)&&reported>=0;
    next[key]=(previous[key]||0)+(known?reported:0);
    next[key+'Reported']=(previous[key+'Reported']||0)+(known?reply.requestCount:0);
  }
  await extApi.storage.local.set({apiUsage:{...apiUsage,[provider]:next}});
}
function nextAutoFailure(current,reply,recovery){
  if(recovery&&reply.ok&&reply.translations?.length)return undefined;
  const previous=autoFailureOf(current);
  if(autoStop(current))return previous;
  if(['bad_request','paused','unsupported_model'].includes(reply.error))
    return {count:reply.error==='paused'?3:1,reason:reply.error};
  if(reply.requestFailed===true){
    const count=(previous?.count||0)+1;
    return count>=3?{count:3,reason:'paused'}:{count};
  }
  if(reply.ok&&reply.translations?.length)return undefined;
  return previous;
}
function startModelRequest(settings,type,data,progress,job,recovery=false,selectedPort){
  const order=++accessSequence,revision=credentialRevision,startedSession=session;
  const {model}=data;
  const scope={provider:providerOf(settings),binding:bindingOf(settings)};
  const result=request(type,data,progress,job,selectedPort).then(async reply=>{
    const denied=reply.error==='permission';
    const recovered=recovery&&reply.ok&&reply.translations?.length;
    const paid=paidProvider(scope.provider);
    const countUsage=paid&&hasUsageCount(reply);
    const trackFailure=paid&&(!reply.level||['bad_request','paused','unsupported_model'].includes(reply.error))&&(reply.requestFailed===true||['bad_request','paused','unsupported_model'].includes(reply.error)||
      reply.ok&&reply.translations?.length);
    if(scope.provider==='local'||!denied&&!recovered&&!countUsage&&!trackFailure)return reply;
    await withSettingsWrite(async()=>{
      if(countUsage)await recordUsage(scope.provider,reply);
      const {settings:active={},connections={}}=await extApi.storage.local.get(['settings','connections']);
      const secondary=providerOf(active)!==scope.provider;
      const current=secondary?connections[scope.provider]:active;
      const orderKey=JSON.stringify([scope.provider,model]);
      if(!current||bindingOf(active)!==scope.binding||!current.consent||job?.cancelled||
         revision!==credentialRevision||order<(modelAccessOrder.get(orderKey)||0))return;
      const next={...current};
      let changed=false;
      if(denied||recovered){
        modelAccessOrder.set(orderKey,order);
        const blocked=blockedModels(current);
        if(blocked.includes(model)!==denied){
          next.blockedModels=denied?[...blocked,model]:blocked.filter(slug=>slug!==model);
          changed=true;
        }
      }
      if(trackFailure&&startedSession===session&&(model===current.model||selectedPort)){
        const scopeSettings={...current,model};
        const autoFailure=nextAutoFailure(scopeSettings,reply,recovery);
        if(autoFailure!==autoFailureOf(scopeSettings)){
          next.autoFailures={...current.autoFailures,[model]:autoFailure};
          if(!autoFailure)delete next.autoFailures[model];
          changed=true;
        }
      }
      if(changed)await extApi.storage.local.set(secondary?{connections:{...connections,[scope.provider]:next}}:{settings:next});
    });
    return reply;
  });
  return {result};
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
    profile:profile||null,blockedModels:blockedModels(settings),autoFailures:settings.autoFailures||null,...destination(settings)};
  else delete slots[previous];
  const next={...settings,provider:nextProvider,enabled:false,consent:restore,
    consentProvider:restore?nextProvider:null,model:restore?saved.model:'',binding:bindingOf(settings)+1};
  delete next.blockedModels;
  if(restore&&blockedModels(saved).length)next.blockedModels=blockedModels(saved);
  delete next.autoFailures;
  if(restore&&saved.autoFailures)next.autoFailures=saved.autoFailures;
  delete next.baseUrl;
  if(restore&&nextProvider==='custom')next.baseUrl=customBase(saved.baseUrl);
  await extApi.storage.local.set({settings:next,sessionProfile:restore?saved.profile:null,
    connections:slots,pausedCloud:null,pausedLocal:null});
  session++;
  modelAccessOrder.clear();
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
  delete next.blockedModels;
  delete next.baseUrl;
  delete next.autoFailures;
  if(next.rolePlan&&Object.values(next.rolePlan.roles).some(row=>row.provider===previousProvider)){
    next.rolePlan={...next.rolePlan,revoked:[...new Set([...(next.rolePlan.revoked||[]),previousProvider])]};
    next.roleRevision=(next.roleRevision||0)+1;
  }
  const answer=port||profile?await request('logout',{...nativeScope(previousProvider,profile),...destination(settings)}):{ok:true};
  closeSession();
  if(!answer.ok&&profile&&previousProvider!=='chatgpt'){
    const stopped={...settings,enabled:false,binding:next.binding};
    await extApi.storage.local.set({settings:stopped});
    return {...answer,settings:stopped};
  }
  await extApi.storage.local.set({settings:next,sessionProfile:null});
  modelAccessOrder.clear();
  return {...answer,settings:next};
}
async function changeSettings(message){
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(!matchesBinding(message,settings))return {...failure('disabled'),settings};
  if(message.type==='saveSettings'){
    const patch=message.patch;
    if(!patch||typeof patch!=='object')return failure('invalid');
    if(Object.hasOwn(message,'expectedModel')&&message.expectedModel!==(settings.model||''))return failure('sample_changed');
    if(TLRecommend.isSpeechOnlyModel(providerOf(settings),patch.model))return failure('unsupported_model');
    const next={...settings};
    for(const key of ['enabled','captions','comments','commentAhead','chat','dual','consent','allowAutoCaptions','preferCreatorCaptions','delayVideo','delayChat']){
      if(typeof patch[key]==='boolean')next[key]=patch[key];
    }
    for(const key of ['target','model']){
      if(typeof patch[key]==='string'&&patch[key].length<=(key==='model'?256:240))next[key]=patch[key];
    }
    if(Object.hasOwn(patch,'rpm')){
      if(!Number.isInteger(patch.rpm)||patch.rpm<1||patch.rpm>60)return failure('invalid');
      next.rpm=patch.rpm;
    }
    if(Object.hasOwn(patch,'translationPrompt')){
      if(typeof patch.translationPrompt!=='string'||patch.translationPrompt.length>translationPromptLimit)return failure('invalid');
      next.translationPrompt=normalizeTranslationPrompt(patch.translationPrompt);
    }
    if(patch.displayOrder==='translation-first'||patch.displayOrder==='original-first')next.displayOrder=patch.displayOrder;
    if(Array.isArray(patch.captionPriority)){
      next.captionPriority=[...new Set(patch.captionPriority.filter(code=>languages.has(code)))];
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
    if(normalizeTranslationPrompt(settings.translationPrompt)!==normalizeTranslationPrompt(next.translationPrompt)){
      // Invalidate the old work before publishing the new preference. The settings
      // queue prevents a new native translation from starting during this write.
      session++;
      for(const id of pending.keys())cancelTranslation(id);
    }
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
// Keep the owner alongside the operation while settings or a cold credential
// restore is pending. Never accept a native request number from a tab.
const jobs=new Map();
function cancelTranslation(id){
  const current=pending.get(id);
  if(current?.type!=='translate')return;
  try{current.port?.postMessage({type:'cancelTranslation',id:++serial,requestId:id});}catch{}
  // A native cancellation can still report an already submitted POST.
  if(current.port&&paidProvider(current.provider)){
    cancelledUsage.set(id,{port:current.port,provider:current.provider});
    if(cancelledUsage.size>128)cancelledUsage.delete(cancelledUsage.keys().next().value);
  }
  current.finish(failure('disabled'));
}
function cancelJob(job){
  job.cancelled=true;
  job.cancelRoleWait?.();
  cancelTranslation(job.nativeId);
}
async function routeMessage(m,s){
  if(s.id!==extApi.runtime.id||!['translate','cancelTranslation'].includes(m?.type)||m.jobId===undefined)
    return dispatch(m,s);
  if(!Number.isInteger(s.tab?.id)||!Number.isInteger(s.frameId)||typeof m.jobId!=='string'||
     !/^[a-f0-9-]{36}$/.test(m.jobId))return failure('invalid');
  const key=JSON.stringify([s.tab.id,s.frameId,s.documentId,m.jobId]);
  if(m.type==='cancelTranslation'){
    const job=jobs.get(key);
    if(job&&!job.cancelled)cancelJob(job);
    return {ok:true};
  }
  if(jobs.has(key))return failure('invalid');
  const job={cancelled:false};
  jobs.set(key,job);
  try{return await dispatch(m,s,job);}finally{jobs.delete(key);}
}
// Only one user-started video may stream, including while in the background.
// Never accept a destination, key,
// transcript or model from YouTube. Stop and discard stale results on navigation.
let voice;
function stopVoice(v=voice){
  if(!v||v!==voice)return;
  voice=undefined;
  clearTimeout(v.timer);
  for(const job of v.jobs)cancelJob(job);
  for(const wait of pending.values())if(wait.port===v.port)wait.finish(failure('disabled'));
  parked.delete('speech-stream');
  try{v.port.disconnect();}catch{}
}
function keepVoice(v){
  clearTimeout(v.timer);
  v.timer=setTimeout(()=>stopVoice(v),90000);
}
extApi.tabs?.onRemoved?.addListener(tabId=>{
  if(voice?.tabId===tabId)stopVoice();
});
async function speechMessage(m,s,current,profile,watch){
  if(!Number.isInteger(s.tab?.id)||!/^[-a-f0-9]{36}$/.test(m.token||''))return failure('invalid');
  const owner=JSON.stringify([s.tab.id,s.documentId,m.token]);
  if(m.type==='speechStop'){
    if(voice?.owner===owner)stopVoice();
    return {ok:true};
  }
  if(watch!==m.videoId)return failure('speech_video_changed');
  const plan=current.rolePlan,choice=plan?.roles?.speech;
  if(!choice||plan.revoked?.includes(choice.provider)||!hasConsent(current)||signingOut||signingIn||
     !matchesBinding(m,current)||m.roleRevision!==current.roleRevision||
     !languages.has(current.target)||!plan.roles.caption)return failure('disabled');
  const openai=choice.provider==='api';
  const gemini=choice.provider==='gemini';
  const cloud=TLRecommend.cloudSpeechModel(choice.provider,choice.model);
  const external=cloud&&!openai&&!gemini;
  if(!cloud&&!(choice.provider==='local'&&choice.model==='faster-whisper-small'))return failure('invalid');
  const revision=session, accessRevision=credentialRevision;
  if(m.type==='speechStart'){
    if(s.tab.active!==true||m.consent!==true||m.background!==true)return failure('consent');
    const {connections={}}=await extApi.storage.local.get('connections');
    const slot=cloud?roleSlot(current,profile,connections,choice.provider):null;
    const credential=slot?.profile;
    if(cloud&&(!windows()||!credential))return failure('signed_out');
    if(gemini){
      const p=await listFor(current,slot);
      if(!p||!portModels.get(p)?.includes(choice.model))return failure('signed_out');
    }
    if(gemini||external){
      if(blockedModels(slot).includes(choice.model))return failure('permission');
      const stopped=autoStop({...slot,model:choice.model});
      if(stopped)return failure(stopped);
    }
    if(external){
      const info=await roleProbe('speechInfo',{profiles:{[choice.provider]:credential}},'speech-info');
      if(!info.ok)return info;
      if(info.providers?.[choice.provider]!==true)return failure('signed_out');
    }
    const caption=await resolveRole(current,profile,'captions');
    if(!caption?.port||revision!==session||accessRevision!==credentialRevision)return failure(caption?.error||'disabled');
    stopVoice();
    voice={owner,watch,revision,accessRevision,roleRevision:current.roleRevision,tabId:s.tab.id,port:connection('speech-stream'),jobs:new Set(),credential,
      count:0,started:Date.now(),delayed:cloud&&current.delayVideo===true};
    keepVoice(voice);
    return {ok:true};
  }
  const v=voice;
  if(!v||v.owner!==owner||v.watch!==watch||v.revision!==session||v.roleRevision!==current.roleRevision||
     cloud&&v.accessRevision!==credentialRevision)return failure('disabled');
  if(m.type==='speechKeep'){keepVoice(v);return {ok:true};}
  if(typeof m.audio!=='string'||m.audio.length<21334||m.audio.length>384000)return failure('invalid');
  const delayed=v.delayed&&current.delayVideo===true;
  if(v.jobs.size>=2||(!delayed&&[...v.jobs].some(job=>job.recognizing)))return failure('busy');
  if(cloud&&++v.count>Math.ceil((Date.now()-v.started)/4000)+2)return failure('rate');
  const job={cancelled:false,speech:true,recognizing:true};
  v.jobs.add(job);
  keepVoice(v);
  try{
    const rec=await request('speech',{provider:choice.provider,model:choice.model,audio:m.audio,
      ...(delayed?{delayed:true}:{}),
      effort:plan.mode==='quality'?'high':'low',...(cloud?{profile:v.credential}:{})},null,null,v.port);
    job.recognizing=false;
    const usage=hasUsageCount(rec)?rec:cloud&&rec.ok?{requestCount:1}:null;
    if(cloud&&usage)void withSettingsWrite(()=>recordUsage(choice.provider,usage)).catch(()=>{});
    if(v!==voice||revision!==session)return failure('disabled');
    if(!rec.ok)return {...failure(rec.error||'response'),level:rec.level,provider:choice.provider,retryAfterMs:rec.retryAfterMs};
    if(!rec.text?.trim())return {ok:true,translations:[]};
    // Allow one next recognition in parallel with this text translation.
    // A lost notification simply falls back to serial processing.
    if(Number.isSafeInteger(m.sequence)){
      const destination=s.documentId?{documentId:s.documentId}:{frameId:s.frameId};
      void extApi.tabs.sendMessage(s.tab.id,{type:'speechRecognized',token:m.token,sequence:m.sequence},destination).catch(()=>{});
    }
    const segments=Array.isArray(rec.segments)&&rec.segments.length?rec.segments:null;
    const texts=segments?segments.map(row=>row.text):[rec.text];
    const result=await dispatch({type:'translate',kind:'captions',texts,target:current.target,
      provider:providerOf(current),binding:bindingOf(current),roleRevision:current.roleRevision},s,job);
    if(v!==voice||job.cancelled)return failure('disabled');
    if(!segments||!result.ok)return result;
    if(result.translations?.length!==segments.length)return failure('response');
    return {...result,segments:segments.map(({speaker,start,end})=>({speaker,start,end}))};
  }finally{
    v.jobs.delete(job);
    if(v===voice)keepVoice(v);
  }
}
async function dispatch(m,s,job){
  if(s.id!==extApi.runtime.id||!m||typeof m.type!=='string')return failure('invalid');
  const panel=s.url===extApi.runtime.getURL('settings.html')&&!s.tab?.incognito;
  if(['protectionStatus','protectionResume','protectionClear'].includes(m.type)){
    if(!panel)return failure('invalid');
    const resume=m.type==='protectionResume';
    if(resume&&!/^[a-f0-9]{64}$/.test(m.scope))return failure('invalid');
    const reply=await request(m.type,resume?{scope:m.scope}:{});
    if(reply.ok&&resume){
      const tabs=await extApi.tabs.query({}).catch(()=>[]);
      for(const tab of tabs)if(!tab.incognito&&Number.isInteger(tab.id))
        void extApi.tabs.sendMessage(tab.id,{type:'protectionReset'}).catch(()=>{});
    }
    return reply;
  }
  if(m.type==='updateNotesClaim'){
    if(!panel&&(s.frameId!==0||s.tab?.incognito||!/^https:\/\/(?:www|m)\.youtube\.com\//i.test(s.url||'')))return failure('invalid');
    const notice=await updateNotes?.claim();
    return notice ? {ok:true,...notice,history:globalThis.TubeLensHistory(m.locale)} : {ok:true,version:null};
  }
  if(m.type==='commentStatus'||m.type==='captionStatus'){
    if(!panel||sourceTab===undefined)return failure('invalid');
    try{return await extApi.tabs.sendMessage(sourceTab,{type:m.type},{frameId:0});}
    catch{return failure('unavailable');}
  }
  if(updateTypes.has(m.type))return panel?dispatchUpdate(m):failure('invalid');
  if(panel&&['logout','switchProvider','saveSettings'].includes(m.type)){
    return withSettingsWrite(()=>changeSettings(m));
  }
  if(panel&&signingOut&&['models','localInfo'].includes(m.type))await signingOut;
  const before=session;
  const {settings={},sessionProfile:profile}=await extApi.storage.local.get(['settings','sessionProfile']);
  if(job?.cancelled||signingOut||!panel&&before!==session)return failure('disabled');
  const provider=providerOf(settings);
  if(!providers.has(provider))return failure('invalid');
  if(panel){
    if(!matchesBinding(m,settings))return failure('disabled');
    if(['roleInfo','roleSave','roleImport'].includes(m.type))return rolePanel(m,settings,profile);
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
      if(m.type==='apiTest'){
        const error=sampleSelection(m,settings);
        if(error)return failure(error);
        if(signingIn)return failure('busy');
        if(profile&&readyProfile!==profile){
          const answer=await loadModels(profile,provider,settings);
          if(!answer.ok)return answer;
        }
        const started=await startPaidApi(m,(rpm,current)=>signingIn?failure('busy'):!port?failure('signed_out'):
          startModelRequest(current,'apiTest',{...nativeScope(provider,profile),...destination(current),
            model:m.model,target:m.target,consent:true,...rpm},undefined,undefined,true));
        return started.result??started;
      }
      const validKey=typeof m.key==='string'&&(compatible?
        m.key.length<=1024&&/^[a-zA-Z0-9._~+\/-]+=*(?![\s\S])/.test(m.key):/^[A-Za-z0-9_.-]{16,520}$/.test(m.key));
      if(m.type==='apiConnect'&&validKey){
        const manual=compatible&&m.model!==undefined;
        if(manual){
          const error=sampleSelection(m,settings);
          if(error)return failure(error);
        }
        if(signingIn)return failure('busy');
        signingIn=connectApi(provider,profile,m.key,compatible?{...destination(settings),consent:true,
          ...(manual?{model:m.model,target:m.target}:{})}:{},m,manual).finally(()=>{signingIn=undefined;});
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
  if(!trusted(s.url)||!trusted(s.tab?.url||s.url)||s.tab?.incognito)return failure('invalid');
  // Chrome retains the URL at content-script injection in sender.url across
  // pushState, but sender.tab.url tracks the playing video. Use the latter
  // for the top-level speech session and its internal caption dispatch only.
  const speech=['speechStart','speechChunk','speechStop','speechKeep'].includes(m.type);
  let url=new URL(s.url);
  if((speech||job?.speech)&&s.frameId===0&&s.tab?.url){
    const currentUrl=new URL(s.tab.url);
    if(currentUrl.origin!==url.origin)return failure('invalid');
    url=currentUrl;
  }
  const watch=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/(?:live|shorts)\/([\w-]+)(?:\/|$)/)?.[1];
  const video=s.frameId===0&&/^[\w-]{1,32}$/.test(watch||'');
  const liveChat=/^\/live_chat\/?$/.test(url.pathname);
  if(speech){
    if(s.frameId!==0)return failure('invalid');
    if(!video&&m.type!=='speechStop')return failure('speech_video_changed');
    return speechMessage(m,s,settings,profile,watch);
  }
  if(m.type==='openDraftSettings'){
    if(!video&&!liveChat)return failure('invalid');
    await extApi.runtime.openOptionsPage();
    return {ok:true};
  }
  if(m.type!=='translate')return failure('invalid');
  const draft=m.kind==='draft';
  if(m.kind==='chat'?!/^\/live_chat(?:_replay)?\/?$/.test(url.pathname):
      !(video||draft&&liveChat))return failure('invalid');
  if(!Array.isArray(m.texts)||!m.texts.length||m.texts.length>12||
     m.texts.some(t=>typeof t!=='string'||!t.trim()||t.length>6000)||m.texts.join('').length>6000)return failure('invalid');
  if(draft&&(m.texts.length!==1||!languages.has(m.target)))return failure('invalid');
  const matchesTarget=value=>draft||value.target===m.target;
  if(!matchesBinding(m,settings)||!hasConsent(settings)||(!settings.model&&!settings.rolePlan)||!matchesTarget(settings))return failure('consent');
  if((m.roleRevision??0)!==(settings.roleRevision??0))return failure('disabled');
  const recovery=['title','description'].includes(m.kind);
  const manual=recovery||draft||job?.speech===true;
  if(!manual&&(!['captions','comments','chat'].includes(m.kind)||settings.enabled!==true||settings[m.kind]!==true))return failure('disabled');
  const routed=!!settings.rolePlan;
  if(!routed&&TLRecommend.isSpeechOnlyModel(provider,settings.model))return failure('unsupported_model');
  if(!routed&&!recovery&&blockedModels(settings).includes(settings.model))return failure('permission');
  if(!routed&&!recovery&&autoStop(settings))return failure(autoStop(settings));
  if(!routed&&profile&&provider!=='local'&&readyProfile!==profile){
    if(signingIn)return failure('signed_out');
    const restored=await loadModels(profile,provider,settings);
    if(before!==session||signingOut)return failure('disabled');
    if(!restored.ok||!port||readyProfile!==profile)return failure(restored.error||'signed_out');
  }
  if(job?.cancelled)return failure('disabled');
  if(!routed&&!port&&provider!=='local')return failure('signed_out');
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
  const selected=routed?await resolveRole(settings,profile,m.kind):null;
  if(routed&&!selected?.port)return failure(selected?.error||'signed_out');
  let turn;
  if(routed){
    const kind=job?.speech?'speech':m.kind;
    turn=await acquireRoleTurn(selected.port,kind,job);
    if(!turn.release)return before===session?turn:failure('disabled');
  }
  // Waiting for a native slot never holds the settings queue. Revalidate the
  // current consent, route and job right before the native send.
  try{
    const started=await withSettingsWrite(async()=>{
      const {settings:current={}}=await extApi.storage.local.get('settings');
      if(job?.cancelled||signingOut||before!==session||!matchesBinding(m,current)||!hasConsent(current)||
         current.model!==settings.model||current.roleRevision!==settings.roleRevision||!matchesTarget(current)||
         !manual&&(current.enabled!==true||current[m.kind]!==true))return failure('disabled');
      if(routed)return sendRole(current,selected,m,progress,job,recovery);
      if(!recovery&&blockedModels(current).includes(current.model))return failure('permission');
      if(!recovery&&autoStop(current))return failure(autoStop(current));
      if(provider!=='local'&&(!port||signingIn))return failure('signed_out');
      const translationPrompt=normalizeTranslationPrompt(current.translationPrompt);
      return startModelRequest(current,'translate',{kind:m.kind,texts:m.texts,target:m.target,model:current.model,
        ...destination(current),...(progress?{streamRows:true}:{}),
        ...(translationPrompt?{translationPrompt}:{}),
        ...(Number.isInteger(current.rpm)?{rpm:current.rpm}:{}),...(provider==='chatgpt'?{}:{provider})},progress,job,recovery);
    });
    const reply=await (started.result??started);
    if(before===session&&!reply.ok&&reply.level)return {...reply,provider:selected?.provider??provider};
    return before===session?reply:failure('disabled');
  }finally{turn?.release();}
}
extApi.runtime.onMessage.addListener((msg,sender,reply)=>{
  routeMessage(msg,sender).then(reply,()=>reply(failure('invalid')));return true;
});
extApi.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.settings){
    const translationSettings=({displayOrder,dual,rpm,blockedModels,autoFailures,translationPrompt,delayChat,...rest})=>JSON.stringify(rest);
    const {oldValue,newValue}=changes.settings;
    if(translationSettings(oldValue??{})===translationSettings(newValue??{}))return;
    stopVoice();
    session++;
    if(port)void request('cancel');
    for(const id of pending.keys())cancelTranslation(id);
  }
});

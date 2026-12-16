// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Loaded as a classic worker script. Provider selection comes only from the
// settings page, never from the tab that supplied the text.
const textRoles=['caption','chat','comment','metadata','draft'];
const roleKinds={captions:'caption',chat:'chat',comments:'comment',title:'metadata',description:'metadata',draft:'draft'};
const inventories=new WeakMap();
const recentCloud=[];
const roleTurns=new WeakMap();
const roleTurnTimeout=4000;
const roleBusy=()=>({...failure('busy'),admissionBusy:true,retryAfterMs:1000});
function pumpRoleTurns(state){
  while(state.active.length<2&&state.waiting.length){
    const oldest=state.waiting[0];
    // When two kinds are waiting, let the kind without a running job use
    // the next idle slot. A single kind can still use both slots.
    const other=state.active.includes(oldest.kind)&&state.waiting.find(turn=>!state.active.includes(turn.kind));
    (other||oldest).start();
  }
}
async function acquireRoleTurn(p,kind,job){
  if(job?.cancelled)return failure('disabled');
  let state=roleTurns.get(p);
  if(!state){
    state={active:[],waiting:[]};
    roleTurns.set(p,state);
  }
  // Bound both the total backlog and the space any one kind can occupy.
  if(state.waiting.length>=6||state.waiting.filter(turn=>turn.kind===kind).length>=2)return roleBusy();
  return new Promise(resolve=>{
    const remove=()=>{
      clearTimeout(timer);
      if(job)delete job.cancelRoleWait;
      state.waiting.splice(state.waiting.indexOf(turn),1);
    };
    const cancel=reply=>{
      remove();
      resolve(reply);
      pumpRoleTurns(state);
    };
    const turn={kind,start(){
      remove();
      state.active.push(kind);
      resolve({release(){
        state.active.splice(state.active.indexOf(kind),1);
        pumpRoleTurns(state);
      }});
    }};
    const timer=setTimeout(()=>cancel(roleBusy()),roleTurnTimeout);
    if(job)job.cancelRoleWait=()=>cancel(failure('disabled'));
    state.waiting.push(turn);
    pumpRoleTurns(state);
  });
}
function importBrowser(){
  if(!windows())return;
  const brands=navigator.userAgentData?.brands?.map(b=>b.brand)||[];
  if(/Whale/i.test(navigator.userAgent)||brands.some(brand=>/Whale/i.test(brand)))return 'whale';
  if(brands.includes('Google Chrome')&&!/Edg\/|OPR\//i.test(navigator.userAgent))return 'chrome';
}
function roleSlot(active,profile,slots,name){
  if(!providers.has(name))return;
  if(name===providerOf(active))return hasConsent(active)?{...active,provider:name,profile}:undefined;
  const saved=slots[name];
  if(saved?.provider!==name||saved.consent!==true||name==='custom'&&!customBase(saved.baseUrl))return;
  return {...saved,binding:bindingOf(active)};
}
function linkedPort(active,slot){
  const name=slot.provider;
  if(name===providerOf(active))return connection();
  // Never initiate a fresh memory-only cloud session on behalf of another provider.
  if(name!=='local'&&!slot.profile&&!parked.has(name))return;
  return connection(name);
}
function hasRoutePort(active,name,p){
  return !!p&&(name===providerOf(active)?port:parked.get(name))===p;
}
async function listFor(active,slot,refreshLocal=false){
  const name=slot.provider;
  const p=linkedPort(active,slot);
  if(!p)return;
  if(!portModels.has(p)||name==='local'&&refreshLocal){
    let loading=inventories.get(p);
    if(!loading){
      loading=(name==='local'?request('localInfo',{provider:name},null,null,p):
        name===providerOf(active)?loadModels(slot.profile,name,slot):
        request('models',{...nativeScope(name,slot.profile),...destination(slot)},null,null,p))
        .finally(()=>inventories.delete(p));
      inventories.set(p,loading);
    }
    const reply=await loading;
    if(!reply.ok)return;
  }
  return hasRoutePort(active,name,p)?p:undefined;
}
async function roleProbe(type,data,portName){
  try {return await request(type,data,null,null,connection(portName));}
  catch {return failure('host');}
}
async function speechInventory(active,profile,connections){
  if(!windows())return {candidates:[],status:'windows'};
  const api=roleSlot(active,profile,connections,'api');
  const gemini=roleSlot(active,profile,connections,'gemini');
  const external=new Map();
  for(const provider of Object.keys(TLRecommend.additionalSpeechModels)){
    const slot=roleSlot(active,profile,connections,provider);
    if(slot?.profile)external.set(provider,slot);
  }
  const profiles=Object.fromEntries([...external].map(([provider,slot])=>[provider,slot.profile]));
  const info=await roleProbe('speechInfo',{
    ...(external.size?{profiles}:{}),
    ...(api?.profile?{profile:api.profile}:{}),
    ...(gemini?.profile?{geminiProfile:gemini.profile}:{}),
  },'speech-info');
  const candidates=[];
  if(info.ok&&info.local===true)candidates.push({provider:'local',model:'faster-whisper-small',roles:['speech']});
  if(info.ok&&api?.profile&&info.api===true){
    candidates.push({provider:'api',model:'gpt-transcribe',roles:['speech']});
    candidates.push({provider:'api',model:'gpt-6.3-astra',roles:['speech']});
  }
  let externalReady=false;
  if(info.ok){
    for(const [provider,slot] of external){
      if(info.providers?.[provider]!==true)continue;
      externalReady=true;
      for(const model of TLRecommend.additionalSpeechModels[provider]){
        if(!blockedModels(slot).includes(model)&&!autoStop({...slot,model}))
          candidates.push({provider,model,roles:['speech']});
      }
    }
  }
  const status=!info.ok||api?.profile&&typeof info.api!=='boolean'||
    gemini?.profile&&typeof info.gemini!=='boolean'||
    [...external.keys()].some(provider=>typeof info.providers?.[provider]!=='boolean')?'helper':
    !api?.profile&&!gemini?.profile&&!external.size?'connect':
    !info.api&&!info.gemini&&!externalReady?'credential':'';
  return {candidates,status,geminiReady:info.ok&&!!gemini?.profile&&info.gemini===true};
}
async function availableRoles(active,profile){
  const {connections={}}=await extApi.storage.local.get('connections');
  const speech=speechInventory(active,profile,connections);
  const candidates=[];
  const entries=[...new Set([providerOf(active),...Object.keys(connections)])];
  for(let i=0;i<entries.length;i+=4){
    const group=await Promise.all(entries.slice(i,i+4).map(async name=>{
      const slot=roleSlot(active,profile,connections,name);
      if(!slot)return [];
      let p;
      try {p=await listFor(active,slot,true);} catch {return [];}
      const result=[];
      for(const model of new Set(portModels.get(p)||[])){
        const item={provider:name,model};
        if(typeof model==='string'&&model.length<=256&&!blockedModels(slot).includes(model)&&
           !autoStop({...slot,model})&&TLRecommend.valid([item],'caption',item))result.push(item);
      }
      return result;
    }));
    candidates.push(...group.flat());
  }
  const {candidates:audio,status:speechStatus,geminiReady}=await speech;
  if(geminiReady){
    for(const item of candidates){
      if(item.provider==='gemini'&&TLRecommend.geminiSpeechModel(item.model)){
        item.roles=[...textRoles,'speech'];
      }
    }
  }
  return {candidates:[...candidates,...audio],speechStatus};
}
async function rolePanel(message,active,profile){
  if(signingIn||signingOut)return failure('busy');
  const revision=credentialRevision;
  const bindingMatches=current=>matchesBinding(message,current)&&revision===credentialRevision&&!signingIn&&!signingOut;
  if(message.type==='roleImport')return withSettingsWrite(async()=>{
    const {settings:current={},connections={},sessionProfile}=await extApi.storage.local.get(['settings','connections','sessionProfile']);
    const browser=importBrowser();
    if(!browser||!bindingMatches(current)||connections.api||providerOf(current)==='api'&&sessionProfile)return failure('invalid');
    if(message.auto&&(!sessionProfile||providerOf(current)==='api'||current.rolePlan))return failure('invalid');
    const answer=await request('claimPrepared',{browser});
    if(!answer.ok||!answer.preparedProfile)return failure(answer.error||'invalid');
    const slot={provider:'api',consent:true,profile:answer.preparedProfile,model:'',blockedModels:[]};
    if(providerOf(current)==='api'){
      closeSession();
      await extApi.storage.local.set({settings:{...current,enabled:false,consent:true,consentProvider:'api',model:'',
        binding:bindingOf(current)+1},sessionProfile:slot.profile});
    }else{
      await extApi.storage.local.set({connections:{...connections,api:slot}});
    }
    credentialRevision++;
    return {ok:true};
  });
  let importReady=false;
  if(message.type==='roleInfo'&&importBrowser()){
    const {connections={}}=await extApi.storage.local.get('connections');
    if(!connections.api&&!(providerOf(active)==='api'&&profile)){
      const pendingKey=await roleProbe('hasPrepared',{browser:importBrowser()},'prepared-key');
      importReady=pendingKey.prepared===true;
      // An explicitly pre-approved one-time import can only add an inactive
      // slot to an existing profile when its user opens the settings page.
      if(importReady&&pendingKey.approved===true&&profile&&!active.rolePlan&&providerOf(active)!=='api'&&!message.reloaded){
        const result=await rolePanel({...message,type:'roleImport',auto:true},active,profile);
        if(result.ok)return rolePanel({...message,reloaded:true},active,profile);
      }
    }
  }
  const {candidates,speechStatus}=message.type==='roleSave'&&message.plan===null?{candidates:[]}:
    await availableRoles(active,profile);
  if(message.type==='roleInfo'){
    const {settings:current={},connections={},roleCustom=null}=await extApi.storage.local.get(['settings','connections','roleCustom']);
    if(!bindingMatches(current))return failure('disabled');
    importReady=importReady&&!connections.api;
    return {ok:true,candidates,speechStatus,plan:current.rolePlan||null,custom:roleCustom,importReady};
  }
  return withSettingsWrite(async()=>{
    const {settings:current={}}=await extApi.storage.local.get('settings');
    if(!bindingMatches(current))return failure('disabled');
    let plan=null;
    if(message.plan!==null){
      const {mode,roles}=message.plan||{};
      if(!['realtime','balanced','quality','custom'].includes(mode)||!roles||
         !textRoles.every(role=>TLRecommend.valid(candidates,role,roles[role])))return failure('invalid');
      const requested=roles.speech?[...textRoles,'speech']:textRoles;
      if(roles.speech&&!TLRecommend.valid(candidates,'speech',roles.speech))return failure('invalid');
      const recommended=TLRecommend.recommend(candidates,mode,requested);
      const cleaned={};
      for(const role of requested){
        const {provider,model}=roles[role];
        if(mode!=='custom'&&(recommended[role]?.provider!==provider||recommended[role]?.model!==model))return failure('invalid');
        cleaned[role]={provider,model};
      }
      plan={mode,roles:cleaned};
    }
    if(JSON.stringify(current.rolePlan||null)===JSON.stringify(plan))return {ok:true,settings:current};
    const next={...current,roleRevision:(current.roleRevision||0)+1};
    if(plan)next.rolePlan=plan;else delete next.rolePlan;
    await extApi.storage.local.set({settings:next,...(plan?.mode==='custom'?{roleCustom:plan.roles}:{})});
    return {ok:true,settings:next};
  });
}
async function resolveRole(active,profile,kind){
  const {connections={}}=await extApi.storage.local.get('connections');
  const selected=active.rolePlan.roles?.[roleKinds[kind]];
  if(!selected||active.rolePlan.revoked?.includes(selected.provider))return failure('signed_out');
  const slot=roleSlot(active,profile,connections,selected.provider);
  if(!slot)return failure('consent');
  const p=await listFor(active,slot);
  if(!p||!portModels.get(p)?.includes(selected.model))return failure('signed_out');
  return {port:p,profile:slot.profile,baseUrl:slot.baseUrl,revision:credentialRevision,...selected};
}
async function sendRole(active,selected,m,progress,job,recovery){
  const {settings:fresh={},connections={},sessionProfile}=await extApi.storage.local.get(['settings','connections','sessionProfile']);
  const {provider,model,port:p}=selected;
  const role=fresh.rolePlan?.roles?.[roleKinds[m.kind]];
  const slot=roleSlot(fresh,sessionProfile,connections,provider);
  if(!slot||signingIn||signingOut||job?.cancelled||selected.revision!==credentialRevision||
      bindingOf(active)!==bindingOf(fresh)||active.roleRevision!==fresh.roleRevision||
      fresh.rolePlan?.revoked?.includes(provider)||role?.provider!==provider||role.model!==model||
      slot.profile!==selected.profile||slot.baseUrl!==selected.baseUrl||!hasRoutePort(fresh,provider,p)||
      !portModels.get(p)?.includes(model))return failure('disabled');
  if(!recovery&&blockedModels(slot).includes(model))return failure('permission');
  if(!recovery&&autoStop({...slot,model}))return failure(autoStop({...slot,model}));
  // Only the background speech session creates a job with this marker.
  const speechCaption=job?.speech===true&&m.kind==='captions';
  let admission;
  if(provider!=='local'&&!speechCaption){
    const now=Date.now();
    const rpm=active.rpm??12;
    while(recentCloud.length&&now-recentCloud[0].at>=60000)recentCloud.shift();
    if(recentCloud.length>=rpm){
      const committed=recentCloud.filter(entry=>!entry.pending);
      if(committed.length<rpm)return roleBusy();
      return {...failure('rate'),appMinuteLimit:true,retryAfterMs:committed[committed.length-rpm].at+60000-now};
    }
    admission={at:now,pending:true};
    recentCloud.push(admission);
  }
  const translationPrompt=normalizeTranslationPrompt(active.translationPrompt);
  const {result}=startModelRequest({...slot,model},'translate',{kind:m.kind,texts:m.texts,target:m.target,model,
    ...nativeScope(provider),...destination(slot),...(progress?{streamRows:true}:{}),
    ...(speechCaption?{speechCaption:true}:{}),
    ...(translationPrompt?{translationPrompt}:{}),...(Number.isInteger(active.rpm)?{rpm:active.rpm}:{})},
    progress,job,recovery,p);
  return {result:result.then(reply=>{
    // A busy reply without usage is a rejection before contacting the provider.
    if(admission){
      if(reply.error==='busy'&&!hasUsageCount(reply)){
        const at=recentCloud.indexOf(admission);
        if(at>=0)recentCloud.splice(at,1);
      }else admission.pending=false;
    }
    if(reply.error==='busy'&&!reply.retryAfterMs&&!reply.level&&!hasUsageCount(reply))return roleBusy();
    return reply;
  })};
}

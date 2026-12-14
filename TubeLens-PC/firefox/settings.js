// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const extApi=globalThis.browser??globalThis.chrome;
const targets={"ko":"한국어","en":"English","ja":"日本語","zh-Hans":"简体中文","zh-Hant":"繁體中文","es":"Español","pt":"Português","fr":"Français","de":"Deutsch","it":"Italiano","ru":"Русский","tr":"Türkçe","ar":"العربية","hi":"हिन्दी","id":"Bahasa Indonesia","vi":"Tiếng Việt","th":"ไทย"};
const language=clientLanguage(clientStrings),ui=clientStrings[language];
const isWindows=/\bWindows NT\b/i.test(globalThis.navigator?.userAgent??'');
document.documentElement.lang=language;
document.documentElement.dir=language==='ar'?'rtl':'ltr';
const el=id=>document.getElementById(id);
el('version').textContent='Desktop · '+extApi.runtime.getManifest().version;
for(const node of document.querySelectorAll('[data-key]'))node.textContent=ui[node.dataset.key];
const settingsTabs=['settingsTab','promptTab'].map(el);
function selectSettingsTab(selected){
 for(const tab of settingsTabs){
   const active=tab===selected;
   tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;
   el(tab===settingsTabs[0]?'settingsPanel':'promptPanel').hidden=!active;
 }
}
for(const [index,tab] of settingsTabs.entries()){
 tab.onclick=()=>selectSettingsTab(tab);
 tab.onkeydown=event=>{
   let next;
   if(event.key==='Home')next=settingsTabs[0];
   if(event.key==='End')next=settingsTabs.at(-1);
   if(event.key==='ArrowLeft'||event.key==='ArrowRight')next=settingsTabs[1-index];
   if(!next)return;
   event.preventDefault();
   selectSettingsTab(next);
   next.focus();
 };
}
if(typeof ui.sponsorUrl==='string'&&/^https:\/\/github\.com\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(ui.sponsorUrl)&&typeof ui.support==='string'&&ui.support.trim()){
 const sponsor=el('sponsor');
 sponsor.href=ui.sponsorUrl;
 sponsor.textContent=ui.support;
 sponsor.hidden=false;
}
for(const [code,name] of Object.entries(targets))el('target').add(new Option(name,code));
const checks=['enabled','captions','comments','commentAhead','chat','dual','consent','allowAutoCaptions'];
const providers=new Map([['chatgpt','OpenAI'],['api','OpenAI'],['anthropic','Anthropic'],
 ['gemini','Google'],['xai','xAI'],['openrouter','OpenRouter'],['local','Ollama']]);
const apiKeyPages=new Map([
 ['api','https://platform.openai.com/api-keys'],
 ['anthropic','https://platform.claude.com/keys/api-keys'],
 ['gemini','https://aistudio.google.com/api-keys'],
 ['xai','https://console.x.ai/team/default/api-keys'],
 ['openrouter','https://openrouter.ai/settings/keys'],
]);
for(const [id,[name,,keys]] of compatibleServices){
 providers.set(id,name);
 if(keys)apiKeyPages.set(id,keys);
}
const report=message=>{
 el('apiReport').textContent=message||'';
 el('apiReport').hidden=!message;
};
const testNotice=(base,model,target,compatible=true)=>
 ui[compatible?'compat_test_notice':'apiTitleNotice'].replace('%1$s',()=>base).replace('%2$s',()=>model)+
 ' '+ui.target+' · '+targets[target];
let apiUsage={};
const numberFormat=new Intl.NumberFormat(language);
function renderUsage(){
 const items=[];
 for(const [id,name] of providers){
   if(id==='chatgpt'||id==='local'||id!==state.provider&&!apiUsage[id])continue;
   const data=apiUsage[id]||{};
   const count=Number.isSafeInteger(data.requests)?data.requests:0;
   const token=(key)=>{
     const reported=data[key+'Reported'];
     if(!reported)return ui.usageUnknown;
     const value=numberFormat.format(data[key]);
     return reported<count?ui.usagePartial.replace('%s',()=>value):value;
   };
   const item=document.createElement('li');
   const service=id==='custom'?ui.compat_custom:id==='gemini'?'Google Gemini':name+(id==='api'?' API':'');
   item.textContent=[service,
     ui.usageRequests.replace('%s',()=>numberFormat.format(count)),
     ui.usageInput.replace('%s',()=>token('inputTokens')),ui.usageOutput.replace('%s',()=>token('outputTokens')),
     ui.usageTotal.replace('%s',()=>token('totalTokens'))].join(' · ');
   items.push(item);
 }
 el('apiUsage').hidden=!items.length;
 el('apiUsageRows').replaceChildren(...items);
}
let state,connected=false,auth='',models=[],attempt=0,working=false,switching=false,selectionWrites=0;
let status='signed_out';
const modelBlocked=()=>state?.blockedModels.includes(state.model);
function renderStatus(){
 const key=connected&&modelBlocked()?'permission':state?.autoStop||status;
 el('status').textContent=key==='signed_out'?'':ui[key]||ui.failed;
}
const show=key=>{status=key;renderStatus();};
const scope=()=>({provider:state.provider,binding:state.binding});
const sameScope=value=>value.provider===state.provider&&value.binding===state.binding;
async function save(patch,expectedModel){
 const previous=state;
 const result=await extApi.runtime.sendMessage({type:'saveSettings',...scope(),patch,
   ...(expectedModel===undefined?{}:{expectedModel})});
 // The acknowledgement can arrive before storage.onChanged. Never roll
 // back an intervening change from a second settings page.
 if(result.ok&&state===previous)state={...previous,...patch};
 return result;
}
const readCaptionPriority=value=>Array.isArray(value)
  ? [...new Set(value.filter(code=>typeof code==='string'&&Object.hasOwn(targets,code)))] : [];
const promptLimit=1000;
const cleanPrompt=value=>value.replace(/\r\n?/g,'\n').trim();
function readSettings(settings={}){
 const provider=providers.has(settings.provider)?settings.provider:'chatgpt';
 const binding=Number.isSafeInteger(settings.binding)?settings.binding:0;
 const autoReason=Object.hasOwn(settings.autoFailures||{},settings.model)?settings.autoFailures[settings.model]?.reason:'';
 const consent=settings.consent===true&&(settings.consentProvider===provider||
   (!settings.consentProvider&&!binding&&['chatgpt','api'].includes(provider)));
 return {provider,binding,consent,baseUrl:provider==='custom'&&consent?customBase(settings.baseUrl):'',rpm:Number.isInteger(settings.rpm)&&settings.rpm>=1&&settings.rpm<=60?settings.rpm:12,enabled:consent&&settings.enabled===true,
   model:consent&&typeof settings.model==='string'?settings.model:'',
   blockedModels:consent&&Array.isArray(settings.blockedModels)?settings.blockedModels:[],
   autoStop:consent&&['bad_request','paused','unsupported_model'].includes(autoReason)?autoReason:'',
   captions:settings.captions!==false,comments:settings.comments===true,commentAhead:settings.commentAhead===true,chat:settings.chat===true,dual:settings.dual!==false,
   displayOrder:settings.displayOrder==='original-first'?'original-first':'translation-first',
   target:Object.hasOwn(targets,settings.target)?settings.target:language,
   translationPrompt:typeof settings.translationPrompt==='string'&&settings.translationPrompt.length<=promptLimit
     ?cleanPrompt(settings.translationPrompt):'',
   captionPriority:readCaptionPriority(settings.captionPriority),allowAutoCaptions:settings.allowAutoCaptions===true};
}
let displayedPrompt='',promptSaving=false;
function renderTranslationPrompt(){
 const field=el('translationPrompt');
 if(field.value===displayedPrompt&&displayedPrompt!==state.translationPrompt)field.value=state.translationPrompt;
 displayedPrompt=state.translationPrompt;
 field.disabled=false;
 field.readOnly=promptSaving;
 el('promptCount').textContent=field.value.length+' / '+promptLimit;
 el('savePrompt').disabled=promptSaving||field.value.length>promptLimit||cleanPrompt(field.value)===displayedPrompt;
 el('resetPrompt').disabled=promptSaving||(!field.value&&!displayedPrompt);
}
async function saveTranslationPrompt(reset){
 const button=el(reset?'resetPrompt':'savePrompt');
 if(button.disabled)return;
 const field=el('translationPrompt');
 const value=reset?'':cleanPrompt(field.value);
 const focused=document.activeElement===button;
 const status=el('promptStatus');
 promptSaving=true;
 status.textContent='';
 renderTranslationPrompt();
 const result=value===state.translationPrompt?{ok:true}
   :await save({translationPrompt:value}).catch(()=>({ok:false}));
 promptSaving=false;
 if(result.ok)field.value=state.translationPrompt;
 status.textContent=ui[result.ok?(value?'promptSaved':'promptOff'):'promptFailed'];
 renderTranslationPrompt();
 if(focused&&(document.activeElement===button||document.activeElement===document.body))field.focus();
}
let renderedPriority,prioritySaving=false;
async function saveCaptionPriority(captionPriority,origin,focusAfter){
 if(prioritySaving||working)return;
 const focused=document.activeElement===origin;
 const before=scope();
 prioritySaving=true;
 const result=await save({captionPriority}).catch(()=>({error:'host'}));
 prioritySaving=false;
 if(!result.ok&&sameScope(before))show(result.error);
 renderCaptionPriority();
 if(focused&&(document.activeElement===origin||document.activeElement===document.body)){
   const next=focusAfter();
   if(next&&!next.disabled)next.focus();
 }
}
function renderCaptionPriority(){
 const priority=state.captionPriority;
 const key=priority.join(',');
 if(renderedPriority===key)return;
 renderedPriority=key;
 const list=el('captionPriority');
 const add=el('captionAdd'),picker=el('captionLanguage');
 const pick=picker.value;
 const rows=priority.map((code,index)=>{
   const row=document.createElement('li');
   const wrapper=document.createElement('div');
   wrapper.className='caption-row';
   const name=document.createElement('bdi');
   name.textContent=targets[code];
   name.lang=code;
   const actions=document.createElement('div');
   actions.className='caption-actions';
   for(const [action,symbol,delta] of [['captionUp','↑',-1],['captionDown','↓',1],['captionRemove','×',0]]){
     const button=document.createElement('button');
     button.type='button';
     button.className='secondary';
     button.textContent=symbol;
     button.setAttribute('aria-label',ui[action].replace('{language}',targets[code]));
     const destination=index+delta;
     button.disabled=destination<0||destination>=priority.length;
     button.onclick=()=>{
       const next=priority.filter((_,i)=>i!==index);
       if(delta)next.splice(destination,0,code);
       return saveCaptionPriority(next,button,()=>{
         const row=list.children[Math.min(destination,list.children.length-1)];
         const buttons=row?.querySelectorAll('button');
         if(!buttons)return picker;
         const nextButton=buttons[delta===0?2:delta<0?0:1];
         return nextButton.disabled?buttons[delta<0?1:0]:nextButton;
       });
     };
     actions.append(button);
   }
   wrapper.append(name,actions);
   row.append(wrapper);
   return row;
 });
 list.replaceChildren(...rows);
 list.hidden=!priority.length;
 el('captionAutomatic').hidden=!!priority.length;
 el('captionReset').hidden=!priority.length;
 const available=Object.entries(targets).filter(([code])=>!priority.includes(code));
 picker.replaceChildren(...available.map(([code,name])=>new Option(name,code)));
 if(available.some(([code])=>code===pick))picker.value=pick;
 picker.disabled=add.disabled=!available.length;
}
function addCaptionLanguage(){
 const code=el('captionLanguage').value;
 if(!Object.hasOwn(targets,code)||state.captionPriority.includes(code))return;
 return saveCaptionPriority([...state.captionPriority,code],el('captionAdd'),()=>
   el('captionLanguage').disabled?el('captionPriority').lastElementChild?.querySelector('button:not(:disabled)'):el('captionLanguage'));
}
let localInfo,download,poll,localAttempt=0,installChoice;
function resetLocal(){
 if(poll)clearTimeout(poll);
 localAttempt++;
 localInfo=download=installChoice=poll=undefined;
}
function renderLocal(){
 const local=state.provider==='local';
 el('localPanel').hidden=!local;
 if(!local)return;
 const running=download?.state==='running';
 el('download').hidden=!running;
 if(running){
   el('downloadStatus').textContent=ui.localPending+' · '+download.slug+' · '+download.progress+'%';
   el('downloadProgress').value=download.progress;
 }
 const info=localInfo;
 el('localIssue').textContent=info?.issue?ui[info.issue]||ui.host:
   download?.state==='failed'?ui.localFailedInstall:info&&!info.models.length&&!running?ui.local_missing:'';
 el('getOllama').hidden=!['local_offline','local_failed'].includes(info?.issue);
 const hw=info?.hardware;
 el('hardware').hidden=!hw;
 if(!hw){el('localModels').replaceChildren();return;}
 const number=value=>Number(value.toFixed(1)).toLocaleString(language);
 const choice=info.catalog.find(model=>model.slug===hw.recommended);
 const path={cpu:'CPU',gpu:'GPU',unified:ui.localUnified};
 el('recommendation').textContent=choice?
   [ui.localRecommended,choice.name,path[hw.reason]].join(' · '):hw.reason==='disk'?ui.localDisk:ui.localMemory;
 el('resources').textContent=[
   hw.cores&&ui.localCores+' '+hw.cores,
   Number.isFinite(hw.ramGb)&&(hw.unified?ui.localUnified:'RAM')+' '+number(hw.ramGb)+' GiB',
   Number.isFinite(hw.vramGb)&&!hw.unified&&'VRAM '+number(hw.vramGb)+' GiB',
   Number.isFinite(hw.freeDiskGb)&&ui.localFree+' '+number(hw.freeDiskGb)+' GiB'
 ].filter(Boolean).join(' · ');
 el('localModels').replaceChildren(...info.catalog.map(model=>{
   const row=document.createElement('div'),label=document.createElement('div');
   const name=document.createElement('strong'),meta=document.createElement('p');
   const button=document.createElement('button');
   const installed=info.models.some(m=>m.slug===model.slug);
   const selected=installed&&state.model===model.slug;
   const lowDisk=!installed&&Number.isFinite(hw.freeDiskGb)&&hw.freeDiskGb<model.sizeGb*1e9/2**30+2;
   row.className='local-row';
   row.dataset.recommended=String(choice===model);
   name.textContent=model.name;
   meta.textContent=[number(model.sizeGb)+' GB',installed&&ui.localInstalled,lowDisk&&ui.localDisk].filter(Boolean).join(' · ');
   label.append(name,meta);
   button.type='button';
   if(choice!==model||installed)button.className='secondary';
   button.disabled=working||!state.consent||!!info.issue||selected||running||lowDisk;
   button.textContent=selected?ui.localActive:installed?ui.localUse:ui.localInstall;
   button.setAttribute('aria-label',button.textContent+' '+model.name);
   button.onclick=()=>{
     if(installed){el('model').value=model.slug;return el('model').onchange();}
     return localRequest('localInstall',model.slug);
   };
   row.append(label,button);
   return row;
 }));
}
async function localRequest(type='localInfo',slug){
 if(state.provider!=='local')return;
 if(poll)clearTimeout(poll);
 const token=++localAttempt;
 const message={type,...scope(),...(slug?{slug}:{})};
 if(type==='localInstall')installChoice=slug;
 if(type==='localCancel')installChoice=undefined;
 if(type!=='localStatus'){working=true;render();}
 const result=await extApi.runtime.sendMessage(message).catch(()=>({error:'host'}));
 if(token!==localAttempt||!sameScope(message))return;
 working=false;
 if(!result.ok){
   connected=false;
   resetLocal();
   show(result.error==='invalid'?'host':result.error);
   render();
   return;
 }
 download=result.download;
 if(type==='localInfo'){
   localInfo=result;
   models=result.models;
   connected=!!models.length&&!result.issue&&state.consent;
   if(connected){
     const preferred=installChoice||state.model;
     const suggested=models.find(m=>m.slug===result.hardware.recommended);
     const next=models.some(m=>m.slug===preferred)?preferred:preferred?'':suggested?.slug||(models.length===1?models[0].slug:'');
     if(next!==state.model){
       const saved=await save({model:next},state.model).catch(()=>({error:'host'}));
       if(token!==localAttempt||!sameScope(message))return;
       if(!saved.ok&&saved.error!=='sample_changed'){connected=false;show(saved.error);}
     }
   }
   if(download?.state!=='running')installChoice=undefined;
   if(connected||!state.consent||result.issue||!models.length)show(connected&&state.model?'ready':'signed_out');
 }else if(download?.state!=='running'){
   if(download?.state!=='done')installChoice=undefined;
   return localRequest();
 }
 if(download?.state==='running')poll=setTimeout(()=>localRequest('localStatus'),900);
 if(type==='localStatus'){
   el('downloadStatus').textContent=ui.localPending+' · '+download.slug+' · '+download.progress+'%';
   el('downloadProgress').value=download.progress;
 }else render();
}
let renderedModels,renderedExtra;
function renderModels(){
 const extra=state.provider!=='gemini'&&state.model&&!models.some(model=>model.slug===state.model)?state.model:'';
 if(models!==renderedModels||extra!==renderedExtra){
   const options=models.map(m=>new Option(m.name,m.slug));
   if(extra)options.push(new Option(extra,extra));
   el('model').replaceChildren(new Option('—',''),...options);
   renderedModels=models;
   renderedExtra=extra;
 }
 el('model').value=state.model;
}
function clearConnection(){
 connected=false;
 auth='';
 models=[];
}
function render(){
 const local=state.provider==='local',api=!local&&state.provider!=='chatgpt';
 const service=compatibleServices.get(state.provider),custom=state.provider==='custom';
 const base=service?.[1]||state.baseUrl||customBase(el('baseUrl').value);
 const destination=custom?base||ui.compat_custom:providers.get(state.provider);
 const recipient=destination;
 el('compatibleEndpoint').hidden=!service;
 if(!custom||state.consent)el('baseUrl').value=service?.[1]||state.baseUrl||'';
 el('baseUrl').disabled=!custom||state.consent||working;
 el('baseWarning').hidden=!custom;
 el('endpointIssue').hidden=!custom||!!base||!el('baseUrl').value;
 const manual=el('manualModel').value.trim();
 el('manualPanel').hidden=!service||connected;
 el('manualModel').disabled=working||connected;
 el('manualHelp').textContent=manual?(compatibleModel(manual)?testNotice(base,manual,state.target):ui.compat_model_invalid):ui.modelsAuto;
 el('apiProbe').hidden=!api||!connected;
 const selected=models.some(model=>model.slug===state.model);
 el('testCost').textContent=selected?testNotice(base||recipient,state.model,state.target,!!service):'';
 el('apiTest').disabled=working||selectionWrites>0||!connected||!selected;
 el('useKey').textContent=service&&manual?ui.compat_test:ui.connect;
 const available=state.consent&&connected&&selected&&!modelBlocked()&&!state.autoStop;
 renderStatus();
 for(const k of checks)el(k).checked=state[k]===true;
 el('provider').value=state.provider;
 renderUsage();
 el('provider').disabled=working;
 el('cloudRate').hidden=local;
 el('rpm').disabled=working||local;
 el('rpm').value=String(state.rpm);
 el('target').value=state.target;
 el('displayOrder').value=state.displayOrder;
 el('displayOrder').disabled=working||!state.dual;
 el('captionSource').disabled=working;
 renderCaptionPriority();
 renderTranslationPrompt();
 renderModels();
 el('notice').textContent=local?ui.localNotice:ui.notice.replace('OpenAI',recipient);
 el('consentText').textContent=local?ui.localConsent:ui.consent.replace('OpenAI',recipient);
 renderLocal();
 el('keyLabel').textContent=ui.apiKey.replace('OpenAI',recipient);
 el('cost').textContent=state.provider==='api'?ui.cost:ui.providerCost;
 el('keyStorage').textContent=isWindows?ui.encrypted:ui.memory;
 el('routing').hidden=state.provider!=='openrouter';
 el('login').hidden=api||local;
 el('remember').hidden=api||local||!isWindows;
 el('api').hidden=!api;
 el('useKey').hidden=!api||connected;
 el('key').hidden=connected;
 el('keyLabel').hidden=connected;
 const link=el('getKey');
 const keyPage=!connected&&apiKeyPages.get(state.provider);
 if(keyPage)link.href=keyPage;
 else link.removeAttribute('href');
 link.hidden=!keyPage;
 el('key').disabled=working||!api||connected;
 el('login').disabled=api||local||!state.consent||working||connected;
 el('useKey').disabled=!!(service&&manual&&!compatibleModel(manual))||!api||!state.consent||working||
   selectionWrites>0||connected||!el('key').value.trim();
 el('logout').disabled=!state.consent||local&&working;
 el('logout').textContent=local?ui.localDisconnect:api?ui.erase:ui.logout;
 el('consent').disabled=working||custom&&!base;
 el('reload').disabled=working||!local&&!state.consent;
 el('model').disabled=!connected||working;
 const autoStatus=el('autoStatus');
 const autoState=!state.enabled?'off':available?'on':'paused';
 const autoLabel=ui[{off:'autoOff',on:'autoOn',paused:'autoPaused'}[autoState]];
 if(autoStatus.textContent!==autoLabel)autoStatus.textContent=autoLabel;
 autoStatus.dataset.state=autoState;
 el('autoConnect').hidden=available||state.enabled;
 el('commentAhead').disabled=working||!state.comments;
 el('enabled').disabled=working||(!available&&!state.enabled);
 for(const k of ['target','dual','comments','captions','chat'])el(k).disabled=working;
}
async function request(type,choice){
 if(type==='models'&&state.provider==='local')return localRequest();
 if((type==='apiTest'||type==='apiConnect')&&(working||selectionWrites))return;
 if(type==='switchProvider'||type==='logout')resetLocal();
 const msg={type,...scope()};
 report('');
 if(state.provider==='custom'&&(type==='apiConnect'||type==='apiTest'))msg.baseUrl=state.baseUrl;
 if(type==='apiTest'){
   if(el('apiTest').disabled)return;
   Object.assign(msg,{model:state.model,target:state.target});
 }
 if(type==='apiConnect'){
   if(state.provider==='chatgpt'||!state.consent)return;
   msg.key=el('key').value.trim();
   const model=el('manualModel').value.trim();
   if(compatibleServices.has(state.provider)&&model){
     if(!compatibleModel(model))return;
     Object.assign(msg,{model,target:state.target,selectedModel:state.model});
   }
 }
 if(type==='switchProvider')msg.choice=choice;
 const n=++attempt;
 const transition=type==='logout'||type==='switchProvider';
 switching=transition;
 if(transition){el('baseUrl').value='';el('manualModel').value='';}
 el('key').value='';
 working=true;
 render();
 if(type==='login'||type==='apiConnect')el('status').textContent='…';
 if(type==='apiTest'||msg.model)report(ui.compat_test_wait);
 const operation=extApi.runtime.sendMessage(msg);
 delete msg.key;
 const result=await operation.catch(()=>({error:'host'}));
 if(n!==attempt)return;
 working=switching=false;
 if(!transition&&!sameScope(msg)){render();return;}
 if(type==='apiTest'){
   const sample=result.translations?.[0];
   const success=result.ok&&typeof sample==='string'&&sample.trim();
   if(result.error==='key_rejected'||result.error==='signed_out'){
     connected=false;
     auth=result.error;
     show(auth==='key_rejected'?auth:'failed');
     report('');
   }else if(msg.model===state.model&&msg.target===state.target&&(success||result.error==='permission')){
     if(success){auth='verified';show('ready');}
     if(!success)report('');
   }
   if(result.error==='sample_changed'||msg.model===state.model&&msg.target===state.target&&
      !['key_rejected','signed_out','permission'].includes(result.error)){
     report(success?ui.compat_test_passed+' '+sample.slice(0,300):ui[result.error]||ui.compat_test_failed);
   }
   render();return;
 }
 if(transition){
   if(result.settings){
     const next=readSettings(result.settings);
     if(!sameScope(msg)&&!sameScope(next)){
       if(state.consent||state.provider==='local')return request('models');
       render();
       return;
     }
     if(!sameScope(next))state=next;
     clearConnection();
   }
   show(result.ok?'signed_out':result.error);
   if(result.settings&&state.provider==='local')return localRequest();
   if(result.ok&&type==='switchProvider'&&state.consent)return request('models');
 }else if(result.ok&&result.models?.length){
   connected=true;
   models=result.models;
   auth=result.auth||'';
   const legacy=['chatgpt','api'].includes(state.provider);
   const manual=msg.model&&msg.selectedModel===state.model&&msg.target===state.target;
   const unavailable=!models.some(item=>item.slug===state.model);
   const staleGemini=state.provider==='gemini'&&!!state.model&&unavailable;
   const model=manual?msg.model:staleGemini?'':legacy&&unavailable?models[0].slug:state.model;
   el('manualModel').value='';
   let saved;
   if(model!==state.model&&(staleGemini||models.some(item=>item.slug===model))){
     saved=await save({model},state.model).catch(()=>({error:'host'}));
     if(n!==attempt||!sameScope(msg))return;
   }
   if(manual&&(!saved||saved.ok))report(ui.compat_test_passed);
   if(staleGemini&&saved?.ok)report(ui.modelUnavailable);
   show(auth==='unverified'?'models_unverified':'ready');
 }else{
   connected=false;
   if(result.error==='key_rejected')auth=result.error;
   if(compatibleServices.has(state.provider)&&type==='apiConnect'&&!['key_rejected','permission'].includes(result.error)){
     report(result.error==='models_unavailable'?ui.compat_models_unavailable:ui[result.error]||ui.compat_test_failed);
   }
   show(type==='apiConnect'&&result.error==='signed_out'?'failed':result.error);
 }
 render();
}
const trustedReleases='https://github.com/tuna-dots/TubeLens/releases';
let updateState,updateLoading=false,preferenceLoading=false;
function renderUpdate(){
 const result=updateState;
 const runningVersion=extApi.runtime.getManifest().version;
 const knownVersion=typeof result?.latestVersion==='string'&&/^\d+\.\d+\.\d+$/.test(result.latestVersion);
 const link=el('newVersion');
 const expected=knownVersion?trustedReleases+'/tag/desktop-v'+result.latestVersion:trustedReleases;
 link.href=result?.manualUrl===expected?expected:trustedReleases;
 link.hidden=result?.state==='unconfigured'||!result;
 el('check').disabled=updateLoading||!result||result.state==='unconfigured';
 el('apply').hidden=result?.state!=='available'||result.managed!==true;
 el('apply').disabled=updateLoading;
 el('daily').checked=result?.daily===true;
 el('daily').disabled=preferenceLoading||!result||result.state==='unconfigured';
 el('autoInstall').checked=result?.enabled===true;
 el('autoInstall').disabled=preferenceLoading||!result||(!result.managed&&!result.enabled);
 const messages={idle:'updateIdle',current:'latest',available:'updateAvailable',applied:'updateRestart',
   restart:'updateRestart',manual:'updateManual',busy:'updateBusy',unavailable:'updateFailure',
   host:'host',unconfigured:'notReady'};
 const status=ui[messages[result?.state]]??'';
 const displayVersion=knownVersion&&result.latestVersion!==runningVersion?' · '+result.latestVersion:'';
 el('updateStatus').textContent=updateLoading?'…':status+displayVersion;
 const last=el('updateLastChecked');
 last.hidden=!Number.isSafeInteger(result?.checkedAt)||result.checkedAt<=0||result.checkedAt>Date.now();
 if(!last.hidden){
  const date=new Intl.DateTimeFormat(language,{dateStyle:'medium',timeStyle:'short'}).format(result.checkedAt);
  last.textContent=ui.updateLastChecked.replace('{date}',date);
 }
}
async function refreshUpdate(type='updateInfo'){
 if(updateLoading)return;
 updateLoading=true;
 renderUpdate();
 const result=await extApi.runtime.sendMessage({type}).catch(()=>null);
 updateLoading=false;
 updateState=result?.ok?result:{...updateState,state:'unavailable'};
 renderUpdate();
}
async function changeUpdatePreference(id,preference){
 const enabled=el(id).checked;
 preferenceLoading=true;
 el('daily').disabled=el('autoInstall').disabled=true;
 const result=await extApi.runtime.sendMessage({type:'updatePreference',preference,enabled}).catch(()=>null);
 preferenceLoading=false;
 if(!result?.ok)updateState={...updateState,state:'unavailable'};
 else if(preference==='daily')updateState={...updateState,daily:result.daily};
 else updateState={...updateState,enabled:result.enabled};
 renderUpdate();
}
async function captionReport(){
 const data=await extApi.runtime.sendMessage({type:'captionStatus'}).catch(()=>null);
 const report=el('commentReport');
 const ko=language==='ko';
 report.textContent=data?.ok?
  [ui.captions,data.source,(ko?'구간 ':'CC ')+data.rows,(ko?'요청 ':'→ ')+data.sent,(ko?'표시 ':'✓ ')+data.shown,ui[data.state]||data.state].join(' · '):
  (ko?'영상 탭을 새로고침하고 그 탭에서 튜브렌즈 아이콘을 눌러 주세요.':'Reload the video and click the TubeLens icon in that tab.');
 report.hidden=false;
}
async function commentReport(){
 const data=await extApi.runtime.sendMessage({type:'commentStatus'}).catch(()=>null);
 const report=el('commentReport');
 const ko=language==='ko';
 report.textContent=data?.ok?
  (ko?'댓글 · 발견 '+data.found+' · 미번역 노출 '+data.visible+' · 요청 '+data.sent+' · 표시 '+data.shown:
   ui.comments+' · DOM '+data.found+' · visible untranslated '+data.visible+' · sent '+data.sent+' · shown '+data.shown)+' · '+(ui[data.state]||data.state):
  (ko?'영상 탭을 새로고침하고 댓글을 연 뒤 그 탭에서 튜브렌즈 아이콘을 눌러 주세요.':'Reload the video, open comments and click the TubeLens icon in that tab.');
 report.hidden=false;
}
async function start(){
 for(let n=1;n<=60;n++)el('rpm').add(new Option(String(n),String(n)));
 el('commentCheck').textContent=language==='ko'?'댓글 진단':ui.comments+' · Diagnostics';
 el('commentCheck').onclick=commentReport;
 el('captionCheck').textContent=language==='ko'?'자막 진단':ui.captions+' · Diagnostics';
 el('captionCheck').onclick=captionReport;
 if(globalThis.TubeLensUpdateNotes)el('releaseHistory').append(globalThis.TubeLensUpdateNotes.render(document,language));
 const {settings={},apiUsage:storedUsage={}}=await extApi.storage.local.get(['settings','apiUsage']);
 state=readSettings(settings);
 apiUsage=storedUsage;
 extApi.storage.onChanged?.addListener((changes,area)=>{
   if(area!=='local')return;
   if(changes.apiUsage){
     apiUsage=changes.apiUsage.newValue||{};
     renderUsage();
   }
   if(changes.updateCache||!preferenceLoading&&(changes.autoUpdateEnabled||changes.daily))void refreshUpdate();
   if(!changes.settings)return;
   const next=readSettings(changes.settings.newValue);
   if(sameScope(next)){
     const modelChanged=state.model!==next.model;
     if(modelChanged||state.target!==next.target)report('');
     state=next;
     if(modelChanged&&state.model&&state.consent&&!working&&!models.some(model=>model.slug===state.model)){
       void request('models');
       return;
     }
     render();
     return;
   }
   resetLocal();
   state=next;
   el('baseUrl').value=el('manualModel').value='';
   report('');
   el('key').value='';
   clearConnection();
   show('signed_out');
   if(!switching){
     attempt++;
     working=false;
     if(state.consent||state.provider==='local'){
       void request('models');
       return;
     }
   }
   render();
 });
 for(const k of [...checks,'model','target','displayOrder','rpm'])el(k).onchange=async()=>{
   if(k==='consent'&&!el(k).checked){await request('logout');return;}
   const value=checks.includes(k)?el(k).checked:k==='rpm'?Number(el(k).value):el(k).value;
   const before=scope();
   const selection=k==='model'||k==='target';
   if(selection||k==='consent')report('');
   const base=k==='consent'&&state.provider==='custom'?customBase(el('baseUrl').value):'';
   if(k==='consent'&&state.provider==='custom'&&!base){render();return;}
   if(k==='consent'){el('baseUrl').disabled=true;el('consent').disabled=true;}
   if(selection){selectionWrites++;render();}
   const result=await save(k==='consent'?{consent:true,target:state.target,...(base?{baseUrl:base}:{})}:{[k]:value}).catch(()=>({error:'host'}));
   if(selection)selectionWrites--;
   if(result.ok&&sameScope(before)){
     if(k==='consent'&&state.provider==='local')return localRequest();
   }
   else if(!result.ok&&sameScope(before))show(result.error);
   render();
 };
 el('provider').onchange=()=>request('switchProvider',el('provider').value);
 el('cancelDownload').onclick=()=>localRequest('localCancel');
 el('captionAdd').onclick=addCaptionLanguage;
 el('captionReset').onclick=()=>saveCaptionPriority([],el('captionReset'),()=>el('captionLanguage'));
 el('translationPrompt').oninput=()=>{
   el('promptStatus').textContent='';
   renderTranslationPrompt();
 };
 el('savePrompt').onclick=()=>saveTranslationPrompt(false);
 el('resetPrompt').onclick=()=>saveTranslationPrompt(true);
 el('key').oninput=render;
 el('baseUrl').oninput=()=>{el('key').value='';report('');render();};
 el('manualModel').oninput=()=>{report('');render();};
 el('apiTest').onclick=()=>request('apiTest');
 for(const [id,type] of [['login','login'],['logout','logout'],['reload','models'],['useKey','apiConnect']])
   el(id).onclick=()=>request(type);
 el('daily').onchange=()=>changeUpdatePreference('daily','daily');
 el('autoInstall').onchange=()=>changeUpdatePreference('autoInstall','autoUpdateEnabled');
 el('check').onclick=()=>refreshUpdate('updateCheck');
 el('apply').onclick=()=>refreshUpdate('updateApply');
 render();
 void refreshUpdate();
 if(state.consent||state.provider==='local')await request('models');
}
start().catch(()=>show('failed'));

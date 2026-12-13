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
if(typeof ui.sponsorUrl==='string'&&/^https:\/\/github\.com\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(ui.sponsorUrl)&&typeof ui.support==='string'&&ui.support.trim()){
 const sponsor=el('sponsor');
 sponsor.href=ui.sponsorUrl;
 sponsor.textContent=ui.support;
 sponsor.hidden=false;
}
for(const [code,name] of Object.entries(targets))el('target').add(new Option(name,code));
const checks=['enabled','captions','comments','chat','dual','consent'];
const providers=new Map([['chatgpt','OpenAI'],['api','OpenAI'],['anthropic','Anthropic'],
 ['gemini','Google'],['xai','xAI'],['openrouter','OpenRouter']]);
const apiKeyPages=new Map([
 ['api','https://platform.openai.com/api-keys'],
 ['anthropic','https://platform.claude.com/keys/api-keys'],
 ['gemini','https://aistudio.google.com/api-keys'],
 ['xai','https://console.x.ai/team/default/api-keys'],
 ['openrouter','https://openrouter.ai/settings/keys'],
]);
const show=key=>{el('status').textContent=key==='signed_out'?'':ui[key]||ui.failed;};
let state,connected=false,attempt=0,working=false;
const scope=()=>({provider:state.provider,binding:state.binding});
const sameScope=value=>value.provider===state.provider&&value.binding===state.binding;
const save=patch=>extApi.runtime.sendMessage({type:'saveSettings',...scope(),patch});
function readSettings(settings={}){
 const provider=providers.has(settings.provider)?settings.provider:'chatgpt';
 const binding=Number.isSafeInteger(settings.binding)?settings.binding:0;
 const consent=settings.consent===true&&(settings.consentProvider===provider||
   (!settings.consentProvider&&!binding&&['chatgpt','api'].includes(provider)));
 return {provider,binding,consent,enabled:consent&&settings.enabled===true,
   model:consent&&typeof settings.model==='string'?settings.model:'',
   captions:settings.captions!==false,comments:settings.comments===true,chat:settings.chat===true,dual:settings.dual!==false,
   target:Object.hasOwn(targets,settings.target)?settings.target:language};
}
function render(){
 const api=state.provider!=='chatgpt';
 const recipient=providers.get(state.provider);
 const available=state.consent&&connected&&!!state.model;
 for(const k of checks)el(k).checked=state[k]===true;
 el('provider').value=state.provider;
 el('provider').disabled=working;
 el('target').value=state.target;
 el('model').value=state.model;
 el('notice').textContent=ui.notice.replace('OpenAI',recipient);
 el('consentText').textContent=ui.consent.replace('OpenAI',recipient);
 el('keyLabel').textContent=ui.apiKey.replace('OpenAI',recipient);
 el('cost').textContent=state.provider==='api'?ui.cost:ui.providerCost;
 el('routing').hidden=state.provider!=='openrouter';
 el('login').hidden=api;
 el('remember').hidden=api||!isWindows;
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
 el('login').disabled=api||!state.consent||working||connected;
 el('useKey').disabled=!api||!state.consent||working||connected||!el('key').value.trim();
 el('logout').disabled=!state.consent;
 el('logout').textContent=api&&connected?ui.erase:ui.logout;
 el('consent').disabled=working;
 el('reload').disabled=!state.consent||working||!connected;
 el('model').disabled=!connected||working;
 const autoStatus=el('autoStatus');
 const autoState=!state.enabled?'off':available?'on':'paused';
 const autoLabel=ui[{off:'autoOff',on:'autoOn',paused:'autoPaused'}[autoState]];
 if(autoStatus.textContent!==autoLabel)autoStatus.textContent=autoLabel;
 autoStatus.dataset.state=autoState;
 el('autoConnect').hidden=available||state.enabled;
 el('enabled').disabled=working||(!available&&!state.enabled);
 for(const k of ['target','dual','comments','captions','chat'])el(k).disabled=working;
}
async function request(type,choice){
 const msg={type,...scope()};
 if(type==='apiConnect'){
   if(state.provider==='chatgpt'||!state.consent)return;
   msg.key=el('key').value.trim();
 }
 if(type==='switchProvider')msg.choice=choice;
 const n=++attempt;
 el('key').value='';
 working=true;
 render();
 if(type==='login'||type==='apiConnect')el('status').textContent='…';
 const operation=extApi.runtime.sendMessage(msg);
 delete msg.key;
 const result=await operation.catch(()=>({error:'host'}));
 if(n!==attempt)return;
 working=false;
 if(!['logout','switchProvider'].includes(type)&&!sameScope(msg)){render();return;}
 if(type==='logout'||type==='switchProvider'){
   if(result.settings){
     state=readSettings(result.settings);
     connected=false;
     el('model').replaceChildren();
   }
   show(result.ok?'signed_out':result.error);
 }else if(result.ok&&result.models?.length){
   connected=true;
   const legacy=['chatgpt','api'].includes(state.provider);
   el('model').replaceChildren(new Option('—',''),...result.models.map(m=>new Option(m.name,m.slug)));
   if(!result.models.some(m=>m.slug===state.model))state.model=legacy?result.models[0].slug:'';
   await save({model:state.model}).catch(()=>{});show('ready');
 }else{
   connected=false;
   if(state.provider!=='chatgpt'&&state.enabled){state.enabled=false;await save({enabled:false});}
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
async function start(){
 const {settings={}}=await extApi.storage.local.get('settings');
 state=readSettings(settings);
 extApi.storage.onChanged?.addListener((changes,area)=>{
   if(area!=='local')return;
   if(changes.updateCache||!preferenceLoading&&(changes.autoUpdateEnabled||changes.daily))void refreshUpdate();
   if(!changes.settings)return;
   const next=readSettings(changes.settings.newValue);
   if(sameScope(next))return;
   state=next;
   el('key').value='';
   el('model').replaceChildren();
   connected=false;
   render();
 });
 for(const k of [...checks,'model','target'])el(k).onchange=async()=>{
   if(k==='consent'&&!el(k).checked){await request('logout');return;}
   const value=checks.includes(k)?el(k).checked:el(k).value;
   const before=scope();
   const result=await save(k==='consent'?{consent:true,target:state.target}:{[k]:value}).catch(()=>({error:'host'}));
   if(result.ok&&sameScope(before))state[k]=value;
   else show(result.error);
   render();
 };
 el('provider').onchange=()=>request('switchProvider',el('provider').value);
 el('key').oninput=render;
 for(const [id,type] of [['login','login'],['logout','logout'],['reload','models'],['useKey','apiConnect']])
   el(id).onclick=()=>request(type);
 el('daily').onchange=()=>changeUpdatePreference('daily','daily');
 el('autoInstall').onchange=()=>changeUpdatePreference('autoInstall','autoUpdateEnabled');
 el('check').onclick=()=>refreshUpdate('updateCheck');
 el('apply').onclick=()=>refreshUpdate('updateApply');
 render();
 void refreshUpdate();
 if(state.consent)await request('models');
}
start().catch(()=>show('failed'));

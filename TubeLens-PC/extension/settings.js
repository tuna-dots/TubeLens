// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const extApi=globalThis.browser??globalThis.chrome;
const targets={"ko":"한국어","en":"English","ja":"日本語","zh-Hans":"简体中文","zh-Hant":"繁體中文","es":"Español","pt":"Português","fr":"Français","de":"Deutsch","it":"Italiano","ru":"Русский","tr":"Türkçe","ar":"العربية","hi":"हिन्दी","id":"Bahasa Indonesia","vi":"Tiếng Việt","th":"ไทย"};
const language=clientLanguage(clientStrings),ui=clientStrings[language];
const isWindows=/\bWindows NT\b/i.test(globalThis.navigator?.userAgent??'');
document.documentElement.lang=language;
document.documentElement.dir=language==='ar'?'rtl':'ltr';
const el=id=>document.getElementById(id);
for(const node of document.querySelectorAll('[data-key]'))node.textContent=ui[node.dataset.key];
if(typeof ui.sponsorUrl==='string'&&/^https:\/\/github\.com\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(ui.sponsorUrl)&&typeof ui.support==='string'&&ui.support.trim()){
 const sponsor=el('sponsor');
 sponsor.href=ui.sponsorUrl;
 sponsor.textContent=ui.support;
 sponsor.hidden=false;
}
for(const [code,name] of Object.entries(targets))el('target').add(new Option(name,code));
const checks=['enabled','captions','comments','chat','dual','consent'];
const show=key=>{el('status').textContent=key==='signed_out'?'':ui[key]||ui.failed;};
let state,connected=false,attempt=0,working=false;
const save=()=>extApi.storage.local.set({settings:{...state}});
function render(){
 const api=state.provider==='api';
 const available=state.consent&&connected;
 for(const k of checks)el(k).checked=state[k]===true;
 el('provider').value=state.provider;
 el('provider').disabled=working;
 el('target').value=state.target;
 el('model').value=state.model;
 el('login').hidden=api;
 el('remember').hidden=api||!isWindows;
 el('api').hidden=!api;
 el('useKey').hidden=!api||connected;
 el('key').hidden=connected;
 el('key').disabled=working||!api||connected;
 el('login').disabled=api||!state.consent||working||connected;
 el('useKey').disabled=!api||!state.consent||working||connected||!el('key').value.trim();
 el('logout').disabled=!state.consent;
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
async function request(type){
 const n=++attempt;
 const msg={type};
 if(type==='apiConnect'){
   if(state.provider!=='api'||!state.consent)return;
   msg.key=el('key').value.trim();
 }
 el('key').value='';
 working=true;
 if(type==='logout'){
   state.consent=false;state.enabled=false;state.model='';connected=false;
   el('model').replaceChildren();
 }
 render();
 if(type==='login'||type==='apiConnect')el('status').textContent='…';
 const operation=extApi.runtime.sendMessage(msg);
 delete msg.key;
 const result=await operation.catch(()=>({error:'host'}));
 if(n!==attempt)return;
 working=false;
 if(type==='logout'){
   await save();show(result.ok?'signed_out':result.error);
 }else if(result.ok&&result.models?.length){
   connected=true;
   el('model').replaceChildren(...result.models.map(m=>new Option(m.name,m.slug)));
   if(!result.models.some(m=>m.slug===state.model))state.model=result.models[0].slug;
   await save();show('ready');
 }else{
   connected=false;
   if(state.provider==='api'&&state.enabled){state.enabled=false;await save();}
   show(type==='apiConnect'&&result.error==='signed_out'?'failed':result.error);
 }
 render();
}
async function checkUpdate(cached){
 el('check').disabled=true;
 el('newVersion').hidden=true;
 el('updateStatus').textContent='…';
 const result=cached||await extApi.runtime.sendMessage({type:'update'}).catch(()=>null);
 const link=el('newVersion');
 el('check').disabled=false;
 if(!result?.ok){el('updateStatus').textContent=result?.error==='host'?ui.host:ui.failed;return;}
 if(!result.configured){
   el('updateStatus').textContent=ui.notReady;
   el('daily').disabled=true;
   return;
 }
 if(result.url&&/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/releases\/tag\/desktop-v\d+\.\d+\.\d+$/.test(result.url)){
   link.href=result.url;link.textContent=ui.available+' · '+result.version;link.hidden=false;
   el('updateStatus').textContent='';
 }else el('updateStatus').textContent=ui.latest;
}
async function start(){
 const {settings={},daily=false}=await extApi.storage.local.get(['settings','daily']);
 state={enabled:false,consent:false,model:'',captions:true,comments:false,chat:false,dual:true,target:language,provider:'chatgpt'};
 for(const k of checks)if(typeof settings[k]==='boolean')state[k]=settings[k];
 if(!state.consent)state.enabled=false;
 if(settings.provider==='api')state.provider='api';
 if(Object.hasOwn(targets,settings.target))state.target=settings.target;
 if(typeof settings.model==='string')state.model=settings.model;
 for(const k of [...checks,'model','target'])el(k).onchange=async()=>{
   if(k==='consent'&&!el(k).checked){await request('logout');return;}
   state[k]=checks.includes(k)?el(k).checked:el(k).value;
   await save();render();
 };
 el('provider').onchange=async()=>{
   const provider=el('provider').value;
   if(state.consent||connected)await request('logout');
   state.provider=provider;state.model='';state.enabled=false;state.consent=false;
   el('key').value='';
   await save();render();
 };
 el('key').oninput=render;
 for(const [id,type] of [['login','login'],['logout','logout'],['reload','models'],['useKey','apiConnect']])
   el(id).onclick=()=>request(type);
 el('daily').checked=daily===true;
 el('daily').onchange=()=>extApi.storage.local.set({daily:el('daily').checked});
 el('check').onclick=()=>checkUpdate();
 render();
 const info=await extApi.runtime.sendMessage({type:'releaseInfo'}).catch(()=>null);
 if(!info?.configured){el('updateStatus').textContent=ui.notReady;el('daily').disabled=true;el('check').disabled=true;}
 else if(info.available)await checkUpdate({...info.available,ok:true,configured:true});
 if(state.consent)await request('models');
}
start().catch(()=>show('failed'));

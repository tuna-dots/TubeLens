// SPDX-License-Identifier: GPL-3.0-only
// One local ledger per OS user. All native hosts (including the speech port)
// share the same lock, HMAC salt, account holds and negative cache.
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,readFileSync,renameSync,writeFileSync,unlinkSync,watchFile,unwatchFile} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {registrationLock} from './payload.mjs';
import {Failure} from './provider-policy.mjs';

const DAY=86400000,WINDOW=600000;
const stopCodes=new Set(['account_warning','account_suspended']);
const hard=new Set(['signed_out','key_rejected','quota_exhausted']);
const related=new Set(['safety','policy']);
const diagnostic=new Set([...stopCodes,...hard,...related,'rate','quota','refusal','response','network','server',
  'bad_request','permission','timeout','paused','unsupported_model','auth','invalid','disabled','busy']);
const stopped=item=>item.level==='paused'||item.level==='emergency';
const label=m=>typeof m==='string'&&/^[a-z0-9][a-z0-9._:/-]{0,149}$/i.test(m)&&!/(?:sk-|AIza|bearer|token|key=)/i.test(m)?m:'other';
function prune(item,now){
  item.events=item.events.filter(e=>e.at>now-7*DAY).slice(-40);
  item.strikes=item.strikes.filter(t=>t>now-WINDOW);
  if(item.level==='caution'&&item.strikes.length<2)item.level='normal';
  for(const [hash,end] of Object.entries(item.denied))if(end<=now)delete item.denied[hash];
  for(const [hash,attempt] of Object.entries(item.attempts))if(attempt.until<now-DAY)delete item.attempts[hash];
}
const blocked=item=>Object.assign(new Failure('protection_'+item.level),{level:item.level});
export class Protection {
  constructor(root,clock=Date.now){
    this.dir=join(root,'account-protection');
    this.file=join(this.dir,'state.json');
    this.clock=clock;
    this.work=new Map();
  }
  async transaction(fn){
    let unlock,temp;
    try{
      mkdirSync(this.dir,{recursive:true,mode:0o700});
      for(let n=0;!unlock;n++){
        try{unlock=registrationLock(this.dir);}
        catch(err){if(n>=65||err.code!=='EEXIST')throw err;await wait(8+Math.random()*12);}
      }
      let raw='',db;
      try{raw=readFileSync(this.file,'utf8');db=JSON.parse(raw);}
      catch(err){
        if(err.code!=='ENOENT')throw err;
        db={v:1,salt:randomBytes(32).toString('hex'),accounts:{}};
      }
      if(db?.v!==1||!/^[a-f0-9]{64}$/.test(db.salt)||!db.accounts||typeof db.accounts!=='object'||Array.isArray(db.accounts))throw Error();
      const result=fn(db);
      const next=JSON.stringify(db);
      if(next!==raw){
        temp=this.file+'.'+randomUUID()+'.tmp';
        writeFileSync(temp,next,{flag:'wx',mode:0o600,flush:true});
        renameSync(temp,this.file);temp=null;
      }
      return result;
    }catch{throw new Failure('protection_unavailable');}
    finally{if(temp)try{unlinkSync(temp);}catch{}unlock?.();}
  }
  async panel(op,scope){
    return this.transaction(({accounts})=>{
      const protections=[];
      for(const [id,item] of Object.entries(accounts)){
        prune(item,this.clock());
        if(op==='protectionResume'&&scope===id){
          item.level='normal';item.reason='';item.strikes=[];item.epoch++;
          // Never clear rejected fingerprints or provider retry-after on resume.
        }
        if(op==='protectionClear'){
          item.events=[];
          if(item.level==='normal'){item.reason='';item.at=0;}
        }
        if(item.events.length||item.level!=='normal'){
          protections.push({scope:id,provider:item.provider,level:item.level,reason:item.reason,
            at:item.at,events:item.events.slice(-10).reverse()});
        }
      }
      return {protections:protections.sort((a,b)=>b.at-a.at)};
    });
  }
  checkActive(){
    try{
      const accounts=JSON.parse(readFileSync(this.file,'utf8')).accounts;
      for(const [c,{scope,epoch}] of this.work){
        const item=accounts[scope];
        if(!item||stopped(item)||item.epoch!==epoch)c.abort(item&&stopped(item)?blocked(item):new Failure('disabled'));
      }
    }catch{for(const c of this.work.keys())c.abort(new Failure('protection_unavailable'));}
  }
  async run({provider,credential,model,texts,signal,builtInSample=false},perform){
    if(!credential||!texts?.length||provider==='local')throw new Failure('protection_unavailable');
    const state=await this.transaction(db=>{
      const hmac=(domain,data)=>createHmac('sha256',db.salt).update(domain+'\0').update(data).digest('hex');
      const scope=hmac('account/'+provider,credential);
      const hashes=texts.map(value=>Buffer.isBuffer(value)?hmac('audio',value):
        hmac('text',value.normalize('NFC').trim().replace(/\s+/gu,' ')));
      const now=this.clock();
      const item=db.accounts[scope]??={level:'normal',provider,at:0,reason:'',denied:{},events:[],strikes:[],attempts:{},epoch:0};
      prune(item,now);
      if(stopped(item))return {error:blocked(item)};
      if(item.waitUntil>now)return {error:new Failure('rate',item.waitUntil-now)};
      const indices=hashes.flatMap((h,i)=>item.denied[h]?[i]:[]);
      if(indices.length)return {error:Object.assign(new Failure('protected_duplicate'),{blockedIndexes:indices,level:item.level})};
      const retry=Math.max(...hashes.map(h=>item.attempts[h]?.until||0));
      if(retry>now)return {error:new Failure('busy',retry-now)};
      return {scope,hashes,epoch:item.epoch};
    });
    if(state.error)throw state.error;
    const {scope,hashes,epoch}=state;
    const c=new AbortController();
    this.work.set(c,state);
    const poll=()=>this.checkActive();
    watchFile(this.file,{interval:150,persistent:false},poll);
    try{
      this.checkActive();
      if(signal?.aborted||c.signal.aborted)throw c.signal.reason??new Failure('disabled');
      const answer=await perform(signal?AbortSignal.any([signal,c.signal]):c.signal);
      if(c.signal.aborted)throw c.signal.reason;
      this.checkActive();
      if(c.signal.aborted)throw c.signal.reason;
      return answer;
    }catch(e){
      if(c.signal.aborted)throw c.signal.reason;
      if(e.message==='disabled'||e.message==='busy')throw e;
      const failure=e instanceof Failure?e:new Failure('response');
      const reason=diagnostic.has(failure.message)?failure.message:'response';
      const level=await this.transaction(({accounts})=>{
        const item=accounts[scope],now=this.clock();
        prune(item,now);
        if(stopped(item)&&!stopCodes.has(reason))return item.level;
        if(item.epoch!==epoch&&!stopCodes.has(reason))return item.level;
        let retries=0;
        if(stopCodes.has(reason)){
          item.level='emergency';item.epoch++;
        }else if(hard.has(reason)){
          item.level='paused';item.epoch++;
        }else if(related.has(reason)&&hashes.some(h=>!item.denied[h])){
          item.strikes.push(now);
          if(item.strikes.length>=3){item.level='paused';item.epoch++;}
          else if(item.strikes.length>=2)item.level='caution';
        }
        const transient=['network','server','rate','quota'].includes(reason);
        // A malformed or timed-out response to the built-in test says nothing
        // about the sample's content. Keep backoff without denying it for 30 days.
        const sampleResponseFailure=builtInSample&&(reason==='response'||reason==='timeout');
        if(transient||sampleResponseFailure){
          retries=Math.max(...hashes.map(h=>item.attempts[h]?.n||0));
          const ms=Math.max(failure.retryAfterMs||0,1000*2**Math.min(2,retries));
          failure.retryAfterMs=ms;
          if(reason==='rate'||reason==='quota')item.waitUntil=Math.max(item.waitUntil||0,now+ms);
          for(const h of hashes)item.attempts[h]={n:retries+1,until:now+ms};
        }
        if(related.has(reason)||stopCodes.has(reason)||reason==='refusal'||
            (!sampleResponseFailure&&(reason==='response'||reason==='timeout'))||(transient&&retries>=2)){
          for(const h of hashes)item.denied[h]=now+(transient?DAY:30*DAY);
        }
        item.reason=reason;item.at=now;
        item.events.push({at:now,model:label(model),auth:provider==='chatgpt'?'oauth':'api',
          id:randomUUID(),error:reason,code:label(failure.providerCode),retries});
        item.events=item.events.slice(-40);
        return item.level;
      });
      if(level==='paused'||level==='emergency')this.checkActive();
      throw Object.assign(failure,{level});
    }finally{
      this.work.delete(c);
      unwatchFile(this.file,poll);
    }
  }
}

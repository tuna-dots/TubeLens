// SPDX-License-Identifier: GPL-3.0-only
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {Account,WindowsSessionStore,isSessionProfile} from './auth.mjs';
import {apiVault} from './api-vault.mjs';
import {Engine,Failure,isApiService,desktopVersion} from './engine.mjs';
import {mkdirSync} from 'node:fs';
import {isUpdateCommand,runUpdate} from './update.mjs';
import {validVersion,registrationLock} from './payload.mjs';
import {Speech,maxSpeechFrame} from './speech.mjs';
import {Protection} from './protection.mjs';

if(process.argv[2]!=='tubelens@extension.invalid'&&process.argv[2]!=='chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/')process.exit(1);
const directory=join(homedir(),'.tubelens-desktop');
const registrationDir=dirname(process.argv[1]);
const managed=process.argv[1]===join(registrationDir,'launch.mjs')&&
  process.argv[2]==='chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/';
mkdirSync(directory,{recursive:true,mode:0o700});
const guard=new Protection(directory);
let account=new Account(directory),engine=new Engine(account,undefined,undefined,{guard}),boundProfile,boundProvider;
const speech=new Speech(registrationDir,{vault:apiVault,guard});
const isSpeech=type=>type==='speech'||type==='speechInfo';
let buf=Buffer.alloc(0),running=0,speechPort;
function send(msg){
  const body=Buffer.from(JSON.stringify(msg));
  const header=Buffer.alloc(4);header.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([header,body]));
}
async function dispatch(m){
  if(!Number.isSafeInteger(m?.id))return;
  const {id}=m;
  if(running>12)return send({id,ok:false,error:'busy'});
  running++;
  try{
    if(['protectionStatus','protectionClear','protectionResume'].includes(m.type)){
      if(m.type==='protectionResume'&&!/^[a-f0-9]{64}$/.test(m.scope))throw new Failure('invalid');
      return send({id,ok:true,helperVersion:desktopVersion,...await guard.panel(m.type,m.scope)});
    }
    const wantsSpeech=isSpeech(m.type);
    speechPort??=wantsSpeech;
    if(speechPort!==wantsSpeech)throw new Failure('invalid');
    if(wantsSpeech){
      const result=await (m.type==='speechInfo'?speech.info(m.profile,m.geminiProfile,m.profiles):speech.run(m));
      return send({id,ok:true,...result});
    }
    // Only a locally staged, one-use reference can be claimed. The secret
    // remains in the OS vault. Never accept a path or profile from a page.
    if(m.type==='hasPrepared'||m.type==='claimPrepared'){
      if(!managed||process.platform!=='win32'||registrationDir!==join(directory,'chrome')||
          !['chrome','whale'].includes(m.browser))
        return send({id,ok:true,prepared:false});
      const unlock=registrationLock(registrationDir);
      try{
        const marker=m.browser==='whale'?'2bc771c0-c6c5-4616-852d-745a64354043':'d3c88425-e691-48c0-87ae-d31a3252c1f5';
        const receipt=new WindowsSessionStore(join(registrationDir,'imports'),marker);
        const saved=await receipt.read();
        const prepared=isSessionProfile(saved?.profile)&&saved?.provider==='api'&&saved.browser===m.browser;
        if(m.type==='hasPrepared')return send({id,ok:true,prepared,approved:prepared&&saved.approved===true});
        if(!prepared||!await apiVault.read(saved.profile,'api'))throw new Failure('signed_out');
        await receipt.clear();
        return send({id,ok:true,preparedProfile:saved.profile});
      }finally{unlock();}
    }
    if(isUpdateCommand(m.type)){
      if(!validVersion(m.version)||m.profile!==undefined)throw new Failure('invalid');
      const result=await runUpdate(m,{dir:registrationDir,managed});
      return send({id,ok:true,...result});
    }
    // Each bound port belongs to one profile and provider. Updates may precede sign-in.
    const provider=m.provider??'chatgpt';
    if(process.platform==='win32'&&m.profile!==undefined){
      const api=isApiService(provider);
      const operations=api?['apiConnect','apiTest','models','logout']:['login','models','logout'];
      if(!isSessionProfile(m.profile)||!(api||provider==='chatgpt')||!operations.includes(m.type)||
          (boundProfile&&boundProfile!==m.profile))throw new Failure('invalid');
      if(!boundProfile){
        if(account.connected||engine.models.length)throw new Failure('invalid');
        const store=api?undefined:new WindowsSessionStore(registrationDir,m.profile);
        engine.cancel();
        account.close();
        account=new Account(directory,store);
        engine=new Engine(account,undefined,undefined,{guard,...(api?{vault:apiVault,profile:m.profile}:{})});
        boundProfile=m.profile;
        boundProvider=provider;
      }
    }
    if(boundProvider&&provider!==boundProvider&&!['cancel','cancelTranslation'].includes(m.type))throw new Failure('invalid');
    const result=await engine.run(m,open=>send({id,open}),m.streamRows===true?(index,text)=>send({id,progress:true,index,text}):undefined);
    send({id,ok:true,...result});
  }catch(e){
    send({id,ok:false,error:e instanceof Failure?e.message:m.type==='logout'?'revocation':m.type==='login'?'auth':'response',
      ...(e instanceof Failure&&e.level?{level:e.level}:{}),
      ...(e instanceof Failure&&e.blockedIndexes?{blockedIndexes:e.blockedIndexes}:{}),
      ...(e instanceof Failure&&e.invalidRows===true?{invalidRows:true}:{}),
      ...(e instanceof Failure&&e.requestCount?{requestCount:e.requestCount}:{}),
      ...(e instanceof Failure&&e.requestFailed===true?{requestFailed:true}:{}),
      ...(e instanceof Failure&&e.usage?{usage:e.usage}:{}),
      ...(e instanceof Failure&&e.retryAfterMs?{retryAfterMs:e.retryAfterMs}:{})});
  }finally{running--;}
}
function quit(){speech.close();engine.cancel();account.close();process.exit(0);}
process.stdin.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk]);
  while(buf.length>=4){
    const n=buf.readUInt32LE();
    if(n<2||n>maxSpeechFrame||(n>65536&&speechPort===false))return quit();
    if(buf.length<n+4)break;
    try{
      const message=JSON.parse(buf.subarray(4,4+n).toString('utf8'));
      if(n>65536&&message?.type!=='speech')return quit();
      void dispatch(message);
    }catch{return quit();}
    buf=buf.subarray(4+n);
  }
});
process.stdin.on('end',quit);
process.stdin.on('error',quit);
process.stdout.on('error',quit);

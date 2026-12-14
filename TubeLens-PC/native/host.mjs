// SPDX-License-Identifier: GPL-3.0-only
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {Account,WindowsSessionStore,isSessionProfile} from './auth.mjs';
import {apiVault} from './api-vault.mjs';
import {Engine,Failure,isApiService} from './engine.mjs';
import {mkdirSync} from 'node:fs';
import {isUpdateCommand,runUpdate} from './update.mjs';
import {validVersion} from './payload.mjs';

if(process.argv[2]!=='tubelens@extension.invalid'&&process.argv[2]!=='chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/')process.exit(1);
const directory=join(homedir(),'.tubelens-desktop');
const registrationDir=dirname(process.argv[1]);
const managed=process.argv[1]===join(registrationDir,'launch.mjs')&&
  process.argv[2]==='chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/';
mkdirSync(directory,{recursive:true,mode:0o700});
let account=new Account(directory),engine=new Engine(account),boundProfile,boundProvider;
let buf=Buffer.alloc(0),running=0;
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
        engine=new Engine(account,undefined,undefined,api?{vault:apiVault,profile:m.profile}:undefined);
        boundProfile=m.profile;
        boundProvider=provider;
      }
    }
    if(boundProvider&&provider!==boundProvider&&!['cancel','cancelTranslation'].includes(m.type))throw new Failure('invalid');
    const result=await engine.run(m,open=>send({id,open}),m.streamRows===true?(index,text)=>send({id,progress:true,index,text}):undefined);
    send({id,ok:true,...result});
  }catch(e){
    send({id,ok:false,error:e instanceof Failure?e.message:m.type==='logout'?'revocation':m.type==='login'?'auth':'response',
      ...(e instanceof Failure&&e.invalidRows===true?{invalidRows:true}:{}),
      ...(e instanceof Failure&&e.requestCount?{requestCount:e.requestCount}:{}),
      ...(e instanceof Failure&&e.requestFailed===true?{requestFailed:true}:{}),
      ...(e instanceof Failure&&e.usage?{usage:e.usage}:{}),
      ...(e instanceof Failure&&e.retryAfterMs?{retryAfterMs:e.retryAfterMs}:{})});
  }finally{running--;}
}
function quit(){engine.cancel();account.close();process.exit(0);}
process.stdin.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk]);
  while(buf.length>=4){
    const n=buf.readUInt32LE();
    if(n<2||n>65536)return quit();
    if(buf.length<n+4)break;
    try{void dispatch(JSON.parse(buf.subarray(4,4+n).toString('utf8')));}catch{quit();}
    buf=buf.subarray(4+n);
  }
});
process.stdin.on('end',quit);
process.stdout.on('error',quit);

// SPDX-License-Identifier: GPL-3.0-only
import {homedir} from 'node:os';
import {join} from 'node:path';
import {Account,WindowsSessionStore} from './auth.mjs';
import {Engine,Failure,isApiService} from './engine.mjs';
import {mkdirSync} from 'node:fs';

if(process.argv[2]!=='tubelens@extension.invalid'&&process.argv[2]!=='chrome-extension://lhihngininnhkoioglgmgdkkaonffomb/')process.exit(1);
const directory=join(homedir(),'.tubelens-desktop');
mkdirSync(directory,{recursive:true,mode:0o700});
let account=new Account(directory),engine=new Engine(account),boundProfile;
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
    // Each port belongs to one browser profile. An update check may precede sign-in.
    if(process.platform==='win32'&&m.profile!==undefined){
      if(!['login','models','logout'].includes(m.type)||isApiService(m.provider)||
          (boundProfile&&boundProfile!==m.profile))throw new Failure('invalid');
      if(!boundProfile){
        const store=new WindowsSessionStore(import.meta.dirname,m.profile);
        if(account.connected||engine.models.length)throw new Failure('invalid');
        engine.cancel();
        account.close();
        account=new Account(directory,store);
        engine=new Engine(account);
        boundProfile=m.profile;
      }
    }
    const result=await engine.run(m,open=>send({id,open}));
    send({id,ok:true,...result});
  }catch(e){
    send({id,ok:false,error:e instanceof Failure?e.message:m.type==='logout'?'revocation':m.type==='login'?'auth':'response',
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

// SPDX-License-Identifier: GPL-3.0-only
import {lookup} from 'node:dns';
import {request} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {Duplex,Readable} from 'node:stream';
import {createBrotliDecompress,createGunzip,createInflate} from 'node:zlib';

const presets=new Map([
  ['deepseek','https://api.deepseek.com'],
  ['qwen','https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],
  ['kimi','https://api.moonshot.ai/v1'],
  ['glm','https://api.z.ai/api/paas/v4'],
  ['minimax','https://api.minimax.io/v1'],
  ['groq','https://api.groq.com/openai/v1']
]);
const hostLabel=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const compatibleModelPattern=/^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,255}(?![\s\S])/;
export const validCompatibleKey=key=>typeof key==='string'&&key.length<=1024&&/^[A-Za-z0-9._~+/-]+=*(?![\s\S])/.test(key);
export const isCompatibleApi=provider=>presets.has(provider)||provider==='custom';

export function compatibleBaseUrl(provider,value){
  if(provider!=='custom')return value===undefined?presets.get(provider):undefined;
  if(typeof value!=='string'||value.length>512)return;
  const raw=/^https:\/\/([A-Za-z0-9.-]+)(?::[0-9]{1,5})?((?:\/[A-Za-z0-9._~-]+)*\/?)$/i.exec(value.trim());
  if(!raw)return;
  const url=URL.parse(value.trim());
  if(!url||url.port==='0'||isIP(url.hostname))return;
  const labels=url.hostname.split('.');
  if(url.hostname.length>253||labels.length<2||!labels.every(label=>hostLabel.test(label))||
    /^(?:internal|local|localhost|lan|home|onion)$/.test(labels.at(-1)))return;
  const path=raw[2].replace(/\/$/,'');
  if(path.split('/').some(segment=>segment==='.'||segment==='..')||/\/(?:models|chat\/completions)$/i.test(path))return;
  return url.origin+path;
}

const blockedAddresses=new BlockList();
for(const [address,prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',3]
])blockedAddresses.addSubnet(address,prefix);
const globalIpv6=new BlockList();
globalIpv6.addSubnet('2000::',3,'ipv6');
for(const [address,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]){
  blockedAddresses.addSubnet(address,prefix,'ipv6');
}

function isPublicAddress({address,family}){
  if(family===4)return isIP(address)===4&&!blockedAddresses.check(address);
  return family===6&&isIP(address)===6&&globalIpv6.check(address,'ipv6')&&
    !blockedAddresses.check(address,'ipv6');
}

export function publicLookup(hostname,options,callback,resolve=lookup){
  // Validate the exact DNS results returned to the TLS socket. A separate
  // preflight lookup would leave the connection open to DNS rebinding.
  resolve(hostname,{all:true},(error,addresses)=>{
    if(error)return callback(error);
    if(!addresses.length||!addresses.every(isPublicAddress))return callback(new Error('Unsupported API address'));
    const candidates=options.family?addresses.filter(({family})=>family===options.family):addresses;
    if(!candidates.length)return callback(new Error('Unsupported API address family'));
    if(options.all)return callback(null,candidates);
    callback(null,candidates[0].address,candidates[0].family);
  });
}

const decoders=new Map([['gzip',createGunzip],['deflate',createInflate],['br',createBrotliDecompress]]);

export function requestCustomApi(url,options,send=request){
  return new Promise((resolve,reject)=>{
    const {method,signal,body}=options;
    const headers={...options.headers,'Cache-Control':'no-store','Accept-Encoding':'identity'};
    if(body!==undefined)headers['Content-Length']=Buffer.byteLength(body);
    const req=send(url,{headers,method,signal,agent:false,rejectUnauthorized:true,lookup:publicLookup},response=>{
      const status=response.statusCode;
      // https.request never follows redirects. Reject them before the models
      // fallback can interpret the response as unavailable model discovery.
      if(status>=300&&status<400){
        response.destroy();
        reject(new Error('Unexpected API redirect'));
        return;
      }
      const ok=status>=200&&status<300;
      const encoding=response.headers['content-encoding']?.trim().toLowerCase();
      const decode=ok&&encoding&&encoding!=='identity';
      const decoder=decode&&decoders.get(encoding);
      if(decode&&!decoder){
        response.destroy();
        reject(new Error('Unsupported API response encoding'));
        return;
      }
      const raw=Readable.toWeb(response);
      // Engine bounds the decoded bytes while consuming this stream.
      const decoded=decoder?raw.pipeThrough(Duplex.toWeb(decoder())):raw;
      resolve({status,ok,headers:{get:name=>response.headers[name.toLowerCase()]},body:decoded});
    });
    req.once('error',reject);
    req.end(body);
  });
}

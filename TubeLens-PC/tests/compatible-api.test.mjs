// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdtemp,readFile,readdir,rmdir,unlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {brotliCompressSync,deflateSync,gzipSync} from 'node:zlib';
import test from 'node:test';
import {createApiVault} from '../native/api-vault.mjs';
import {compatibleBaseUrl,publicLookup,requestCustomApi} from '../native/compatible-api.mjs';
import {Engine} from '../native/engine.mjs';

const key='fixture-key+/=';
const model='example/base-model:v1';
const baseUrl='https://models.example.test/api/v1';
const scope={provider:'custom',baseUrl};
const consent={...scope,consent:true};
const available={models:[{slug:model,name:model}]};
const profile=randomUUID();
const samples=['오늘은 날씨가 맑아요.'];
const translationPrompt='Use the audience’s preferred terms.';
const makeEngine=(transport,vault)=>new Engine({connected:false},transport,undefined,{vault,profile});
const completion=text=>Response.json({choices:[{finish_reason:'stop',message:{
  content:'<think>Internal notes</think>\n'+JSON.stringify({translations:[{id:0,text}]})
}}]});
const tested=async (url,options,expected=baseUrl)=>{
  assert.equal(url,expected+'/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer '+key);
  assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'omit');
  const body=JSON.parse(options.body);
  assert.equal(body.model,model);
  assert.equal(body.stream,false);
  assert.deepEqual(body.thinking,expected==='https://api.deepseek.com'?{type:'disabled'}:undefined);
  assert.equal(JSON.parse(body.messages[1].content).items[0].text,'The weather is clear today.');
  assert.ok(body.messages[0].content.includes('language ko'));
  assert.ok(!body.messages[0].content.includes(translationPrompt));
  return completion(samples[0]);
};

async function windowsVault(t){
  const dir=await mkdtemp(join(tmpdir(),'tubelens-compatible-'));
  const storage=join(dir,'api-keys');
  t.after(async()=>{
    const files=await readdir(storage).catch(error=>{
      if(error.code==='ENOENT')return null;
      throw error;
    });
    if(files){
      for(const name of files)await unlink(join(storage,name));
      await rmdir(storage);
    }
    await rmdir(dir);
  });
  return {dir,storage,vault:createApiVault(dir)};
}

test('fixed presets discover models at their own HTTPS API roots',async()=>{
  const presets={
    deepseek:'https://api.deepseek.com',
    qwen:'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    kimi:'https://api.moonshot.ai/v1',
    glm:'https://api.z.ai/api/paas/v4',
    minimax:'https://api.minimax.io/v1',
    groq:'https://api.groq.com/openai/v1'
  };
  for(const [provider,base] of Object.entries(presets)){
    const calls=[];
    const engine=makeEngine(async(url,options)=>{
      calls.push(url);
      assert.equal(options.headers.Authorization,'Bearer '+key);
      assert.equal(options.redirect,'error');
      if(url===base+'/models')return Response.json({data:[
        null,{id:model},{id:model},{id:'legacy-whisper-1'},{id:'image',output_modalities:['image']},
        {id:'broken\n'}
      ]});
      if(JSON.parse(options.body).messages[0].content.includes(translationPrompt)){
        assert.equal(url,base+'/chat/completions');
        assert.equal(JSON.parse(JSON.parse(options.body).messages[1].content).items[0].text,'A comment.');
        return completion('댓글입니다.');
      }
      return tested(url,options,base);
    });
    await assert.rejects(engine.run({type:'apiConnect',provider,key}),{message:'consent'});
    await assert.rejects(engine.run({type:'apiConnect',provider,key,baseUrl,consent:true}),{message:'invalid'});
    assert.deepEqual(calls,[]);
    assert.deepEqual(await engine.run({type:'apiConnect',provider,key,consent:true}),{...available,auth:'unverified'});
    assert.deepEqual(await engine.run({type:'apiTest',provider,model,consent:true,translationPrompt}),{translations:samples,requestCount:1});
    assert.deepEqual(await engine.run({type:'translate',provider,model,kind:'comments',target:'ko',
      texts:['A comment.'],translationPrompt}),{translations:['댓글입니다.'],requestCount:1});
    assert.deepEqual(calls,[base+'/models',base+'/chat/completions',base+'/chat/completions']);
  }
});

test('automatic discovery failure leaves a manual model available after its test succeeds',async()=>{
  const calls=[];
  const engine=makeEngine(async(url,options)=>{
    calls.push(url);
    if(url.endsWith('/models'))return new Response(null,{status:404});
    return tested(url,options);
  });
  await assert.rejects(engine.run({...consent,type:'apiConnect',key}),{message:'models_unavailable'});
  await assert.rejects(engine.run({...consent,type:'apiTest',model}),{message:'signed_out'});
  assert.deepEqual(await engine.run({...consent,type:'apiTest',model,key,texts:['private page text']}),
    {translations:samples,requestCount:1});
  await assert.rejects(engine.run({...scope,type:'models'}),{message:'signed_out'});
  assert.deepEqual(await engine.run({...consent,type:'apiConnect',key,model}),{...available,auth:'verified',requestCount:1});
  assert.deepEqual(await engine.run({...scope,type:'models'}),{...available,auth:'verified'});
  assert.deepEqual(calls,[baseUrl+'/models',baseUrl+'/chat/completions',baseUrl+'/chat/completions']);
});

test('custom API translations send page text only to the consented endpoint and model',async()=>{
  const calls=[];
  const engine=makeEngine(async(url,options)=>{
    calls.push(url);
    if(url.endsWith('/models'))return Response.json({data:[{id:model}]});
    assert.equal(options.headers.Authorization,'Bearer '+key);
    assert.equal(JSON.parse(JSON.parse(options.body).messages[1].content).items[0].text,'Page source');
    return completion('페이지 원문');
  });
  await engine.run({...consent,baseUrl:'HTTPS://MODELS.EXAMPLE.TEST:443/api/v1/',type:'apiConnect',key});
  const translate={type:'translate',kind:'title',model,target:'ko',texts:['Page source']};
  await assert.rejects(engine.run({...scope,...translate,baseUrl:baseUrl+'/different'}),{message:'signed_out'});
  await assert.rejects(engine.run({...scope,...translate,model:'other'}),{message:'invalid'});
  await assert.rejects(engine.run({...scope,type:'apiTest',model}),{message:'consent'});
  assert.deepEqual(await engine.run({...scope,...translate}),{translations:['페이지 원문'],requestCount:1});
  assert.deepEqual(calls,[baseUrl+'/models',baseUrl+'/chat/completions']);
});

test('unsafe HTTPS URL components are rejected before transport runs',async()=>{
  assert.equal(compatibleBaseUrl('custom',' HTTPS://Models.Example.Test:8443/gateway/v1/ '),
    'https://models.example.test:8443/gateway/v1');
  const engine=makeEngine(()=>assert.fail('Unsafe URL reached network transport'));
  for(const value of [
    'http://models.example.test/v1','https://user@models.example.test','https://models.example.test/?',
    'https://models.example.test/#','https://models.example.test:0','https://models.example.test/v1/chat/completions',
    'https://models.example.test/models/','https://models.example.test/v1/../v2','https://models.example.test//api',
    'https://models.example.test/%2E%2E','https://models.example.test\\v1','https://localhost','https://api.internal',
    'https://127.1','https://0x7f000001','https://[::ffff:127.0.0.1]','https://169.254.169.254'
  ]){
    await assert.rejects(engine.run({...consent,type:'apiConnect',key,baseUrl:value}),{message:'invalid'},value);
  }
});

function lookupWith(addresses,options={all:true}){
  return new Promise((resolve,reject)=>{
    publicLookup('gateway.example.test',options,(error,...result)=>error?reject(error):resolve(result),
      (_hostname,lookupOptions,callback)=>{
        assert.deepEqual(lookupOptions,{all:true});
        callback(null,addresses.map(address=>({address,family:address.includes(':')?6:4})));
      });
  });
}

test('the socket lookup returns vetted public IPs and rejects private or mixed DNS results',async()=>{
  assert.deepEqual(await lookupWith(['8.8.8.8','2606:4700:4700::1111']),[[
    {address:'8.8.8.8',family:4},{address:'2606:4700:4700::1111',family:6}
  ]]);
  assert.deepEqual(await lookupWith(['8.8.8.8','2606:4700:4700::1111'],{all:false,family:6}),
    ['2606:4700:4700::1111',6]);
  for(const address of [
    '0.0.0.0','10.1.2.3','100.64.0.1','127.0.0.1','169.254.169.254','172.16.0.1','192.168.0.1',
    '198.18.0.1','224.0.0.1','255.255.255.255','::1','::ffff:8.8.8.8','fe80::1','fc00::1','2002::1'
  ])await assert.rejects(lookupWith(['8.8.8.8',address]),/Unsupported API address/);
});

test('compatible sessions do not save redirects or replace the working key after a failed test',async()=>{
  const records=new Map();
  const vault={
    read:async(id,provider,base)=>records.get(JSON.stringify([id,provider,base])),
    write:async(id,provider,key,base,model)=>records.set(JSON.stringify([id,provider,base]),{key,model})
  };
  const transport=async(url,opts)=>{
    if(opts.headers.Authorization==='Bearer redirect-key')return new Response(null,{
      status:302,headers:{Location:'https://redirect.example.test'}
    });
    if(opts.headers.Authorization==='Bearer denied-key')return new Response(null,{status:401});
    return tested(url,opts);
  };
  const engine=makeEngine(transport,vault);
  await assert.rejects(engine.run({...consent,type:'apiConnect',key:'redirect-key'}),{message:'response'});
  assert.equal(records.size,0);
  await engine.run({...consent,type:'apiConnect',key,model});
  await assert.rejects(engine.run({...consent,type:'apiConnect',model,key:'denied-key'}),{message:'key_rejected'});
  assert.deepEqual(await engine.run({...consent,type:'apiTest',model}),{translations:samples,requestCount:1});
  assert.equal([...records.values()][0].key,key);
});

test('Windows credentials bind both the key and manual model to the exact endpoint', {skip:process.platform!=='win32'},async t=>{
  const {dir,storage,vault}=await windowsVault(t);
  const open=async()=>assert.fail('Restoring an already verified manual model must be local');
  const alternate=baseUrl+'/another';
  await makeEngine(tested,vault).run({...consent,type:'apiConnect',key,model});
  const [first]=await readdir(storage);
  const encrypted=await readFile(join(storage,first));
  assert.equal(encrypted.includes(Buffer.from(key)),false);
  assert.equal(encrypted.includes(Buffer.from(model)),false);
  assert.deepEqual(await makeEngine(open,createApiVault(dir)).run({...scope,type:'models'}),{...available,auth:'unverified'});
  await assert.rejects(makeEngine(open,vault).run({...scope,baseUrl:alternate,type:'models'}),{message:'signed_out'});
  await vault.write(profile,'custom','other-key',alternate,'other-model');
  const second=(await readdir(storage)).find(name=>name!==first);
  await writeFile(join(storage,second),encrypted);
  await assert.rejects(vault.read(profile,'custom',alternate),/Could not read saved API key/);
  await makeEngine(open,vault).run({...scope,type:'logout'});
  assert.deepEqual(await readdir(storage),[second]);
});

test('a preset and custom provider do not share credentials at the same endpoint', {skip:process.platform!=='win32'},async t=>{
  const {vault}=await windowsVault(t);
  const endpoint='https://api.deepseek.com';
  await vault.write(profile,'deepseek',key,endpoint,model);
  assert.equal(await vault.read(profile,'custom',endpoint),undefined);
  await vault.write(profile,'custom','other-key',endpoint,'other-model');
  assert.deepEqual(await vault.read(profile,'deepseek',endpoint),{key,model});
  await vault.erase(profile,'custom',endpoint);
  assert.deepEqual(await vault.read(profile,'deepseek',endpoint),{key,model});
});

test('public model discovery never establishes translation access, and 401 and 403 stay distinct',async()=>{
  const calls=[];
  const engine=makeEngine(async(url,options)=>{
    calls.push([url,options.headers.Authorization]);
    if(url.endsWith('/models'))return Response.json({data:[{id:model}]});
    if(options.headers.Authorization==='Bearer '+key)return new Response(null,{status:401});
    if(options.headers.Authorization==='Bearer limited-key')return new Response(null,{status:403});
    return completion(samples[0]);
  });
  const connect={...consent,type:'apiConnect'};
  const test={...consent,type:'apiTest',model,target:'ko'};
  assert.deepEqual(await engine.run({...connect,key}),{...available,auth:'unverified'});
  assert.deepEqual(calls,[[baseUrl+'/models','Bearer '+key]]);
  await assert.rejects(engine.run(test),{message:'key_rejected'});
  await assert.rejects(engine.run({...scope,type:'models'}),{message:'key_rejected'});
  assert.equal(calls.length,2);
  assert.deepEqual(await engine.run({...connect,key:'limited-key'}),{...available,auth:'unverified'});
  await assert.rejects(engine.run(test),{message:'permission'});
  assert.deepEqual(await engine.run({...scope,type:'models'}),{...available,auth:'unverified'});
  assert.deepEqual(await engine.run({...connect,key:'working-key',model,target:'ko'}),{...available,auth:'verified',requestCount:1});
});

test('regular requests and both paid sample paths share the configured minute budget',async()=>{
  const calls=[];
  const transport=async(url,options)=>{
    calls.push(url);
    if(!options.body)return Response.json({data:[{id:model}]});
    return completion(samples[0]);
  };
  const connect={...consent,type:'apiConnect',key};
  const test={...consent,type:'apiTest',model,target:'ko',rpm:1};
  const manual={...connect,model,target:'ko',rpm:1};
  const translate={...scope,type:'translate',kind:'title',texts:['Page source'],model,target:'ko',rpm:1};
  const engine=makeEngine(transport);
  await engine.run(connect);
  await engine.run(translate);
  await assert.rejects(engine.run(translate),{message:'busy'});
  await assert.rejects(engine.run(test),{message:'busy'});
  await assert.rejects(engine.run(manual),{message:'busy'});
  assert.deepEqual(calls,[baseUrl+'/models',baseUrl+'/chat/completions']);
  await engine.run({...translate,kind:'captions',speechCaption:true});
  await assert.rejects(engine.run({...test,kind:'captions',speechCaption:true}),{message:'busy'});
  assert.deepEqual(calls,[baseUrl+'/models',baseUrl+'/chat/completions',baseUrl+'/chat/completions']);
  calls.length=0;
  const fromManual=makeEngine(transport);
  await fromManual.run(manual);
  await assert.rejects(fromManual.run(manual),{message:'busy'});
  await assert.rejects(fromManual.run(test),{message:'busy'});
  await assert.rejects(fromManual.run(translate),{message:'busy'});
  assert.deepEqual(calls,[baseUrl+'/chat/completions']);
});

test('the custom HTTPS transport requests identity and bounds decompressed model lists',async()=>{
  const mock=encoding=>(url,options,callback)=>{
    assert.equal(url,baseUrl+'/models');
    assert.equal(options.headers['Accept-Encoding'],'identity');
    const req=new EventEmitter();
    req.end=()=>{
      const response=Readable.from([encoding.body]);
      response.statusCode=200;
      response.headers={'content-encoding':encoding.name};
      callback(response);
    };
    return req;
  };
  const plain=Buffer.from(JSON.stringify({data:[{id:model}]}));
  for(const [name,body] of [
    ['identity',plain],['gzip',gzipSync(plain)],['deflate',deflateSync(plain)],['br',brotliCompressSync(plain)]
  ]){
    const engine=makeEngine((url,options)=>requestCustomApi(url,options,mock({name,body})));
    assert.deepEqual(await engine.run({...consent,type:'apiConnect',key}),{...available,auth:'unverified'});
  }
  const oversized=gzipSync(Buffer.concat([plain,Buffer.alloc(4*1024*1024,32)]));
  assert.ok(oversized.length<10000);
  const engine=makeEngine((url,options)=>requestCustomApi(url,options,mock({name:'gzip',body:oversized})));
  await assert.rejects(engine.run({...consent,type:'apiConnect',key}),{message:'models_unavailable'});
});

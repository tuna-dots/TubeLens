// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import test from 'node:test';
import {Engine,receive} from '../native/engine.mjs';
import {providerFailure} from '../native/provider-policy.mjs';
import {Speech} from '../native/speech.mjs';

const sse=event=>Buffer.from('data: '+JSON.stringify(event)+'\r\n\r\n');

test('provider classifiers distinguish policy, account, consent, usage and capacity',()=>{
  const cases=[
    ...['groq','qwen','kimi','glm','minimax','custom','gemini','deepseek'].map(provider=>
      [provider,{error:{code:'policy_warning',message:'fixture'}},403,'account_warning']),
    ['groq',{error:{code:'content_policy_violation'}},400,'policy'],
    ['api',{error:{code:'insufficient_quota'}},429,'quota_exhausted'],
    ['api',{error:{code:'rate_limit_exceeded'}},429,'rate'],
    ['chatgpt',{error:{code:'account_deactivated'}},401,'account_suspended'],
    ['chatgpt',{error:{code:'account_warning'}},403,'account_warning'],
    ['chatgpt',{error:{message:'Account suspended could appear in reflected content.'}},403,'permission'],
    ['anthropic',{error:{type:'rate_limit_error',error_code:'enforced_spend_limit_reached'}},429,'quota_exhausted'],
    ['anthropic',{stop_reason:'refusal',stop_details:{category:'example'}},200,'policy'],
    ['gemini',{promptFeedback:{blockReason:'PROHIBITED_CONTENT'}},200,'policy'],
    ['gemini',{candidates:[{finishReason:'SAFETY'}]},200,'safety'],
    ['deepseek',{error:{type:'unknown'}},402,'quota_exhausted'],
    ['openrouter',{error:{code:403,metadata:{error_type:'content_policy_violation'}}},200,'safety'],
    ['openrouter',{error:{code:402,metadata:{limit_source:'openrouter_in_flight_budget'}}},402,'rate'],
    ['openrouter',{error:{code:402,metadata:{limit_source:'openrouter_key_limit'}}},402,'quota_exhausted'],
    ['xai',{choices:[{finish_reason:'stop',message:{refusal:'fixture'}}]},200,'refusal']
  ];
  for(const [provider,body,status,issue] of cases)
    assert.equal(providerFailure(provider,body,{status}).message,issue,provider);
  const details=[
    {'@type':'type.googleapis.com/google.rpc.RetryInfo',retryDelay:'12.25s'},
    {'@type':'type.googleapis.com/google.rpc.QuotaFailure',violations:[{quotaId:'GenerateRequestsPerMinute'}]}
  ];
  const retry=providerFailure('gemini',{error:{status:'RESOURCE_EXHAUSTED',details}},{status:429});
  assert.equal(retry.message,'rate');
  assert.equal(retry.retryAfterMs,12250);
  details[1].violations[0].quotaId='GenerateRequestsPerDay';
  assert.equal(providerFailure('gemini',{error:{status:'RESOURCE_EXHAUSTED',details}},{status:429}).message,'quota_exhausted');
});

test('Responses SSE honors failed events and retains a refusal across an interrupted stream',async()=>{
  await assert.rejects(receive([sse({type:'error',code:'rate_limit_exceeded'})],1),{message:'rate'});
  await assert.rejects(receive([sse({type:'response.incomplete',response:{incomplete_details:{reason:'content_filter'}}})],1),
    {message:'safety'});
  async function* interrupted(){
    yield sse({type:'response.refusal.done'});
    throw new Error('fixture disconnect');
  }
  await assert.rejects(receive(interrupted(),1),{message:'refusal'});
  await assert.rejects(receive([
    sse({type:'response.output_text.delta',delta:'{"status":"refused"}'}),
    sse({type:'response.completed'})
  ],1),{message:'refusal'});
});

test('OAuth JSON error and speech requests both use the signals supplied by the guard',async()=>{
  const signals=[],scopes=[];
  const guard={run(scope,request){
    scopes.push(scope);
    const guarded=new AbortController().signal;
    signals.push(guarded);
    assert.notEqual(scope.signal,guarded);
    return request(guarded);
  }};
  const engine=new Engine({connected:true,protectionIdentity:'fixture-account',token:async()=> 'access-token'},
    async(url,options)=>{
      if(url.endsWith('/models'))return Response.json({models:[{slug:'fixture',visibility:'list'}]});
      assert.equal(options.signal,signals.at(-1));
      return Response.json({error:{code:'account_warning',message:'not safe to log'}});
    },undefined,{guard});
  await engine.run({type:'models'});
  await assert.rejects(engine.run({type:'translate',model:'fixture',kind:'title',target:'ko',texts:['Source']}),
    {message:'account_warning'});
  assert.equal(scopes[0].credential,'fixture-account');
  assert.deepEqual(scopes[0].texts,['Source']);
  const speech=new Speech('fixtures',{windows:true,vault:{read:async()=> 'same-api-key'},guard,
    fetcher:async(_url,options)=>{
      assert.notEqual(options.signal,scopes.at(-1).signal);
      return Response.json({error:{code:'content_filter'}});
    }});
  await assert.rejects(speech.run({provider:'api',model:'gpt-transcribe',effort:'low',
    profile:'0f089e7c-c902-45b8-86ee-20a7fdd29018',audio:Buffer.alloc(16000).toString('base64')}),{message:'safety'});
  assert.equal(scopes[1].credential,'same-api-key');
  assert.equal(scopes[1].provider,'api');
  assert.equal(scopes[1].texts[0].toString('ascii',0,4),'RIFF');
});

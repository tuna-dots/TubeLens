// SPDX-License-Identifier: GPL-3.0-only
export class Failure extends Error{
  constructor(message,retryAfterMs=0,providerCode){
    super(message);
    this.retryAfterMs=retryAfterMs;
    if(providerCode)this.providerCode=providerCode;
  }
}

const contentCodes={
  refusal:'refusal',content_filter:'safety',content_filtered:'safety',
  safety_filter:'safety',moderation_blocked:'safety',
  content_policy_violation:'policy',policy_violation:'policy',
  usage_policy_violation:'policy',responsible_ai_policy_violation:'policy'
};
const accountCodes={
  account_warning:'account_warning',account_policy_warning:'account_warning',policy_warning:'account_warning',
  account_suspended:'account_suspended',account_deactivated:'account_suspended'
};
const apiCodes={
  ...contentCodes,...accountCodes,insufficient_quota:'quota_exhausted',
  billing_hard_limit_reached:'quota_exhausted',rate_limit_exceeded:'rate',
  server_error:'server',service_unavailable:'server',overloaded_error:'server',
  invalid_api_key:'signed_out',token_expired:'signed_out',invalid_token:'signed_out',
  authentication_error:'signed_out',permission_denied:'permission',model_not_found:'permission'
};
const providerCodes={
  api:apiCodes,
  chatgpt:apiCodes,
  anthropic:{
    ...contentCodes,...accountCodes,rate_limit_error:'rate',overloaded_error:'server',api_error:'server',
    workspace_spend_limit_reached:'quota_exhausted',contract_spend_limit_reached:'quota_exhausted',
    enforced_spend_limit_reached:'quota_exhausted',authentication_error:'signed_out',ramp_limit_exceeded:'rate',
    permission_error:'permission',billing_error:'quota_exhausted',invalid_request_error:'bad_request'
  },
  gemini:{
    ...accountCodes,api_key_invalid:'signed_out',api_key_expired:'signed_out',
    unauthenticated:'signed_out',permission_denied:'permission',invalid_argument:'bad_request',
    unavailable:'server',internal:'server',deadline_exceeded:'server'
  },
  deepseek:{...contentCodes,...accountCodes,insufficient_balance:'quota_exhausted',invalid_api_key:'key_rejected'},
  xai:apiCodes,
  openrouter:{
    ...apiCodes,content_policy_violation:'safety',openrouter_in_flight_budget:'rate',
    in_flight_budget_exhausted:'rate',openrouter_key_limit:'quota_exhausted',
    openrouter_credits:'quota_exhausted',openrouter_guardrail_budget:'quota_exhausted',
    openrouter_workspace_budget:'quota_exhausted',token_limit_exceeded:'quota_exhausted',insufficient_credits:'quota_exhausted',
    rate_limited:'rate',provider_rate_limited:'rate'
  },
  custom:{...contentCodes,...accountCodes,insufficient_quota:'quota_exhausted',rate_limit_exceeded:'rate',
    invalid_api_key:'key_rejected'}
};

function list(value){return Array.isArray(value)?value:[];}
function code(value){return typeof value==='string'?value.toLowerCase():'';}

export function retryDelay(value,now=Date.now()){
  if(!value)return 0;
  const delay=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-now;
  return Number.isSafeInteger(delay)&&Number.isSafeInteger(now+delay)?Math.max(0,delay):0;
}

function waitFor(headers,details){
  const milliseconds=headers?.get('retry-after-ms');
  let wait=Math.max(retryDelay(headers?.get('Retry-After')),/^\d+$/.test(milliseconds)?Number(milliseconds):0);
  for(const detail of details){
    if(detail?.['@type']!=='type.googleapis.com/google.rpc.RetryInfo')continue;
    const match=/^(\d+(?:\.\d+)?)s$/.exec(detail.retryDelay);
    if(match)wait=Math.max(wait,Math.ceil(Number(match[1])*1000));
  }
  return Number.isSafeInteger(wait)&&Number.isSafeInteger(Date.now()+wait)?wait:0;
}

function geminiFeedback(info){
  const prompt=info?.promptFeedback;
  const candidates=list(info?.candidates);
  const reasons=[prompt?.blockReason,...candidates.map(candidate=>candidate?.finishReason)].map(code);
  const policy=reasons.find(value=>['prohibited_content','blocklist','spii','image_prohibited_content'].includes(value));
  if(policy)return new Failure('policy',0,policy);
  if(reasons.includes('recitation'))return new Failure('refusal',0,'recitation');
  const safety=reasons.find(value=>['safety','image_safety','model_armor','jailbreak'].includes(value));
  if(safety)return new Failure('safety',0,safety);
  if([prompt,...candidates].some(item=>list(item?.safetyRatings).some(rating=>rating?.blocked===true)))
    return new Failure('safety');
}

function responseRefusal(info){
  return list(info?.output).some(item=>list(item?.content).some(part=>part?.type==='refusal'));
}

// Inspect provider-controlled fields only. Error messages, raw upstream bodies and
// translated prose can all contain source content and are never kept on a Failure.
export function providerFailure(provider,info,{status=0,headers}={}){
  const response=info?.response??info;
  const eventError=info?.type==='error'?info:undefined;
  const envelope=response?.error??list(response?.choices).find(choice=>choice?.error)?.error??eventError;
  const details=provider==='gemini'?list(envelope?.details):[];
  const wait=waitFor(headers,details);
  const metadata=envelope?.metadata;
  const keys=[envelope?.error_code,envelope?.code,envelope?.type,envelope?.status,
    response?.incomplete_details?.reason];
  if(provider==='gemini')keys.unshift(...details.map(detail=>
    detail?.['@type']==='type.googleapis.com/google.rpc.ErrorInfo'?detail.reason:null));
  if(provider==='openrouter')keys.unshift(metadata?.limit_source,metadata?.reason,metadata?.error_type,metadata?.provider_code);
  const declared=keys.map(code).filter(Boolean);
  const mapping=Object.hasOwn(providerCodes,provider)?providerCodes[provider]:
    ['groq','qwen','kimi','glm','minimax'].includes(provider)?providerCodes.custom:{};
  const known=declared.find(value=>Object.hasOwn(accountCodes,value)&&Object.hasOwn(mapping,value))??
    declared.find(value=>Object.hasOwn(mapping,value));
  if(known)return new Failure(mapping[known],wait,known);

  if(provider==='openrouter'&&envelope){
    if(typeof metadata?.flagged_input==='string'&&Array.isArray(metadata?.reasons))return new Failure('safety');
    if(list(metadata?.patterns).length)return new Failure('policy');
  }
  if(provider==='gemini'){
    const feedback=geminiFeedback(response);
    if(feedback)return feedback;
    if(declared.includes('resource_exhausted')){
      const violations=details.flatMap(detail=>detail?.['@type']==='type.googleapis.com/google.rpc.QuotaFailure'?
        list(detail.violations):[]);
      // Daily limits and exhaustion at a zero quota need a billing/plan change or reset.
      const exhausted=violations.some(value=>value?.quotaValue===0||value?.quotaValue==='0'||
        [value?.quotaId,value?.quotaMetric].some(name=>typeof name==='string'&&/perday|daily|per_day/i.test(name)));
      const perMinute=violations.some(value=>typeof value?.quotaId==='string'&&/perminute|per_minute/i.test(value.quotaId));
      return new Failure(exhausted?'quota_exhausted':wait||perMinute?'rate':'quota_exhausted',exhausted?0:wait,'resource_exhausted');
    }
  }
  if(provider==='anthropic'&&response?.stop_reason==='refusal')
    return new Failure(response.stop_details?.category?'policy':'refusal',0,'refusal');
  if(responseRefusal(response)||['response.refusal.delta','response.refusal.done'].includes(info?.type)||
      info?.part?.type==='refusal'||responseRefusal({output:[info?.item]}))return new Failure('refusal',0,'refusal');

  for(const choice of list(response?.choices)){
    if(choice?.finish_reason==='content_filter')return new Failure('safety',0,'content_filter');
    if(choice?.message?.refusal||choice?.delta?.refusal||choice?.finish_reason==='refusal')
      return new Failure('refusal',0,'refusal');
  }

  const nestedStatus=Number(envelope?.code);
  const http=status>=400?status:nestedStatus>=400&&nestedStatus<=599?nestedStatus:0;
  if(http===401)return new Failure(provider==='deepseek'||mapping===providerCodes.custom?'key_rejected':'signed_out');
  if(http===429)return new Failure(provider==='deepseek'?'rate':'quota',wait);
  if(http===402&&['deepseek','anthropic','openrouter'].includes(provider))return new Failure('quota_exhausted');
  if([402,403,404].includes(http))return new Failure('permission');
  if([400,422].includes(http))return new Failure('bad_request');
  if([408,500,502,503,504,529].includes(http))return new Failure('server',wait);
  // Any unsuccessful envelope or terminal event blocks batch splitting and retry.
  if(http||envelope||['failed','incomplete','cancelled'].includes(response?.status)||
      ['response.failed','response.incomplete','error'].includes(info?.type))return new Failure('response');
}

export function isProviderRejection(error){
  return error instanceof Failure&&['refusal','safety','policy','account_warning','account_suspended'].includes(error.message);
}

export function transportFailure(error,signal,inFetch=false){
  if(error instanceof Failure)return error;
  if(signal?.aborted)return signal.reason instanceof Failure?signal.reason:
    new Failure(signal.reason==='timeout'?'network':'disabled');
  const socket=error?.cause?.code??error?.code;
  const connectionError=typeof socket==='string'&&/^(?:ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|UND_ERR_(?:CONNECT_TIMEOUT|HEADERS_TIMEOUT|BODY_TIMEOUT|SOCKET))$/.test(socket);
  return new Failure(connectionError||inFetch&&error instanceof TypeError&&!error.cause?'network':'response');
}

export async function fetchProvider(transport,url,options){
  try{return await transport(url,options);}
  catch(error){throw transportFailure(error,options.signal,true);}
}

export async function readProviderJson(body){
  let bytes=0,text='';
  const decoder=new TextDecoder();
  if(!body)throw new Failure('response');
  for await(const chunk of body){
    bytes+=chunk.length;
    if(bytes>4*1024*1024)throw new Failure('response');
    text+=decoder.decode(chunk,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}

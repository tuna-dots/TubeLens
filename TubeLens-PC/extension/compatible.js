// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Shared by the options page and the background. The native host independently
// checks endpoints, destination binding, model names and authentication headers.
const compatibleServices = new Map([
  ['deepseek',['DeepSeek','https://api.deepseek.com','https://platform.deepseek.com/api_keys']],
  ['qwen',['Qwen · Singapore','https://dashscope-intl.aliyuncs.com/compatible-mode/v1','https://www.alibabacloud.com/help/en/model-studio/get-api-key']],
  ['kimi',['Kimi','https://api.moonshot.ai/v1','https://platform.kimi.ai/docs/get-your-api-key']],
  ['glm',['Z.ai GLM','https://api.z.ai/api/paas/v4','https://z.ai/manage-apikey/apikey-list']],
  ['minimax',['MiniMax','https://api.minimax.io/v1','https://platform.minimax.io/user-center/basic-information/interface-key']],
  ['groq',['Groq','https://api.groq.com/openai/v1','https://console.groq.com/keys']],
  ['custom',['OpenAI compatible','','']]
]);
function customBase(value){
  if(typeof value!=='string'||value.length>512||!/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(?:\/[a-z0-9._~-]+)*\/?$/i.test(value)
    ||/\/\.{1,2}(?:\/|$)|\/(?:models|chat\/completions)\/?$/i.test(value))return '';
  try{
    const url=new URL(value);
    if(url.port==='0'||url.hostname.length>253||!url.hostname.includes('.')||/\.(?:local|internal|localhost|lan|home|onion|[0-9]+)$/i.test(url.hostname)
        ||!url.hostname.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))return '';
    return url.origin+url.pathname.replace(/\/$/,'');
  }catch{return '';}
}
const compatibleModel=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/@+-]{0,255}(?![\s\S])/.test(value);

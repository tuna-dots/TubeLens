// SPDX-License-Identifier: GPL-3.0-only
'use strict';

(() => {
  const roles = ['speech', 'caption', 'chat', 'comment', 'metadata', 'draft'];
  // Latency matters most to live captions and chat. Drafts have more room for a slower model.
  const weights = {
    realtime: {
      speech: [6, 2, 2], caption: [6, 2, 2], chat: [6, 2, 2],
      comment: [4, 2, 4], metadata: [4, 2, 4], draft: [4, 4, 2],
    },
    balanced: {
      speech: [3, 5, 2], caption: [4, 4, 2], chat: [5, 3, 2],
      comment: [2, 4, 4], metadata: [2, 5, 3], draft: [2, 6, 2],
    },
    quality: {
      speech: [1, 8, 1], caption: [2, 7, 1], chat: [2, 7, 1],
      comment: [1, 8, 1], metadata: [1, 8, 1], draft: [1, 9, 0],
    },
  };
  const nonGenerative = /(?:^|[-_./:@])(?:embed(?:ding|dings)?\d*|rerank(?:er)?|moderation|tts\d*|synthesis|imagen\d*|veo\d*|sora\d*|imagegen|sdxl)(?:$|[-_./:@])|(?:dall-e|stable.diffusion|gpt-image|text-to-speech|black-forest-labs\/flux)/i;
  const transcription = /whisper|transcrib|transcription|(?:^|[-_./:@])(?:asr|stt)(?:$|[-_./:@])/i;

  const additionalSpeechModels = Object.freeze({
    xai: ['grok-voice-transcribe-2.0'],
    groq: ['whisper-large-v3', 'whisper-large-v3-turbo'],
    deepseek: ['deepseek-asr'],
    openrouter: ['openai/whisper-large-v3', 'openai/whisper-large-v3-turbo', 'openai/whisper-1'],
    qwen: ['qwen-audio-3.1-asr-flash', 'qwen3-asr-flash'],
    glm: ['glm-asr-2512'],
    minimax: ['asr-1.0'],
  });

  function geminiSpeechModel(model) {
    return typeof model === 'string' &&
      /^gemini-(?:(?:flash(?:-lite)?|pro)-latest|2\.5-(?:flash(?:-lite)?|pro)|3\.1-pro-preview|3\.5-flash(?:-lite)?|3\.[68]-flash|4-hydrogen)$/.test(model);
  }

  function cloudSpeechModel(provider, model) {
    if (provider === 'api') return ['gpt-transcribe', 'gpt-6.3-astra'].includes(model);
    if (provider === 'gemini') return geminiSpeechModel(model);
    return Object.hasOwn(additionalSpeechModels, provider) && additionalSpeechModels[provider].includes(model);
  }

  function isSpeechOnlyModel(provider, model) {
    return Object.hasOwn(additionalSpeechModels, provider) && additionalSpeechModels[provider].includes(model);
  }

  function supports(candidate, role) {
    if (!roles.includes(role) || typeof candidate?.provider !== 'string' || !candidate.provider.trim() ||
        typeof candidate.model !== 'string' || !candidate.model.trim() || nonGenerative.test(candidate.model)) return false;
    if (role === 'speech') return Array.isArray(candidate.roles) && candidate.roles.includes(role);
    if (isSpeechOnlyModel(candidate.provider, candidate.model) ||
        transcription.test(candidate.model)||/(?:^|[-_./:@])(?:audio|speech|voice|image|realtime|live|scribe|search|instruct-only|deep-research)(?:$|[-_./:@])/i.test(candidate.model)) return false;
    return candidate.roles === undefined || Array.isArray(candidate.roles) && candidate.roles.includes(role);
  }

  function textProfile(provider, model) {
    if (provider === 'local') {
      const size = Number(model.match(/(?:^|[-_:])(\d+(?:\.\d+)?)b(?:$|[-_:/])/i)?.[1]);
      if (size >= 30) return [2, 8, 9];
      if (size >= 7) return [6, 6, 9];
      if (size > 0) return [8, 4, 9];
    }
    if (/(?:nano|haiku|tiny|flash[-_.:]lite)/.test(model)) return [10, 4, 9];
    if (/(?:mini(?:$|[-_.:@/])|flash|instant|deepseek[-_.:]chat|qwen[-_.:]turbo)/.test(model)) return [9, 6, 8];
    if (/(?:opus|astra|ultra|deepseek[-_.:](?:reasoner|r1)|(?:^|\/)o[134](?:$|[-_.:@]))/.test(model)) return [3, 10, 3];
    if (/(?:sonnet|gpt-[4-9]|gemini.*pro|grok.*(?:fast|4)|qwen[-_.:]max|deepseek[-_.:]v[3-9])/.test(model)) return [6, 9, 5];
    return provider === 'local' ? [5, 5, 9] : [5, 5, 5];
  }

  function speechProfile(provider, model) {
    if (provider === 'gemini') {
      if (/flash-lite/.test(model)) return [9, 6, 8];
      if (/flash/.test(model)) return [8, 8, 7];
      if (/pro/.test(model)) return [3, 9, 4];
    }
    const local = provider === 'local';
    if (/whisper/.test(model)) {
      if (/(?:tiny|base)/.test(model)) return [10, 3, local ? 9 : 6];
      if (/small/.test(model)) return [9, 6, local ? 9 : 6];
      if (/medium/.test(model)) return [6, 8, local ? 9 : 5];
      if (/turbo/.test(model)) return [9, 8, local ? 9 : 6];
      if (/large/.test(model)) return [4, 9, local ? 9 : 4];
      return [7, 7, local ? 9 : 6];
    }
    if (/astra/.test(model)) return [3, 10, 2];
    if (/scribe|grok-voice-transcribe|gemini-transcribe/.test(model)) return [7, 9, 6];
    if (provider === 'qwen' || provider === 'minimax') return [6, 9, 6];
    if (provider === 'glm' || provider === 'deepseek') return [7, 7, 7];
    if (/transcrib/.test(model)) return /mini/.test(model) ? [9, 7, 8] : [8, 8, 6];
    return local ? [5, 5, 9] : [5, 5, 5];
  }

  function score(candidate, role, weight) {
    const model = candidate.model.toLowerCase();
    const [speed, quality, affordability] = role === 'speech'
      ? speechProfile(candidate.provider, model) : textProfile(candidate.provider, model);
    return speed * weight[0] + quality * weight[1] + affordability * weight[2];
  }

  function valid(candidates, role, selection) {
    return Array.isArray(candidates) && !!selection && candidates.some(candidate =>
      supports(candidate, role) && candidate.provider === selection.provider && candidate.model === selection.model);
  }

  function tieBreak(a,b) {
    // Prefer an existing local or subscription connection at equal scores.
    const rank = item => item.provider==='local'?0:item.provider==='chatgpt'?1:2;
    if(rank(a)!==rank(b))return rank(a)<rank(b);
    if(a.provider!==b.provider)return a.provider<b.provider;
    const version = name => name.match(/^gpt-(\d+)(?:\.(\d+))?/i);
    const av=version(a.model),bv=version(b.model);
    if(av&&bv) {
      const diff=Number(av[1])-Number(bv[1])||Number(av[2]||0)-Number(bv[2]||0);
      if(diff)return diff>0;
    }
    return a.model<b.model;
  }

  function recommend(candidates, mode, requestedRoles = roles) {
    if (!Object.hasOwn(weights, mode) || !Array.isArray(candidates) || !Array.isArray(requestedRoles)) return {};
    const recommendations = {};
    for (const role of roles) {
      if (!requestedRoles.includes(role)) continue;
      let best;
      let bestScore = -Infinity;
      for (const candidate of candidates) {
        if (!supports(candidate, role)) continue;
        const astra = /^(?:openai\/)?gpt-6\.3-astra(?:-\d{4}-\d\d-\d\d)?$/i.test(candidate.model);
        const currentScore = score(candidate, role, weights[mode][role]) +
          (mode==='quality' && astra ? 1000 : 0);
        const sortsFirst = best && tieBreak(candidate,best);
        if (currentScore > bestScore || currentScore === bestScore && sortsFirst) {
          best = candidate;
          bestScore = currentScore;
        }
      }
      if (best) recommendations[role] = {provider: best.provider, model: best.model};
    }
    return recommendations;
  }

  globalThis.TLRecommend = Object.freeze({recommend, valid, geminiSpeechModel, cloudSpeechModel, isSpeechOnlyModel, additionalSpeechModels});
})();

// SPDX-License-Identifier: GPL-3.0-only
import {compatibleBaseUrl, validCompatibleKey} from './compatible-api.mjs';
import {Failure} from './provider-policy.mjs';

const models = new Map([
  ['xai', ['grok-voice-transcribe-2.0']],
  ['groq', ['whisper-large-v3', 'whisper-large-v3-turbo']],
  ['deepseek', ['deepseek-asr']],
  ['openrouter', ['openai/whisper-1', 'openai/whisper-large-v3', 'openai/whisper-large-v3-turbo']],
  ['qwen', ['qwen3-asr-flash', 'qwen-audio-3.1-asr-flash']],
  ['glm', ['glm-asr-2512']],
  ['minimax', ['asr-1.0']],
]);
export const speechProviders = Object.freeze([...models.keys()]);
export const supportsSpeech = (provider, model) => models.get(provider)?.includes(model) === true;

export async function savedSpeechKey(vault, profile, provider) {
  const base = compatibleBaseUrl(provider);
  const saved = base ? (await vault.read(profile, provider, base))?.key :
    await vault.read(profile, provider);
  return validCompatibleKey(saved) ? saved : undefined;
}

export function speechRequest(provider, model, wav) {
  switch (provider) {
    case 'openrouter':
      return {
        url: 'https://openrouter.ai/api/v1/audio/transcriptions',
        contentType: 'application/json',
        body: JSON.stringify({model, input_audio: {data: wav.toString('base64'), format: 'wav'}, response_format: 'verbose_json'}),
      };
    case 'qwen': {
      const messages = [{role: 'user', content: [{
        type: 'input_audio', input_audio: {data: 'data:audio/wav;base64,' + wav.toString('base64')},
      }]}];
      if (model === 'qwen3-asr-flash') return {
        url: compatibleBaseUrl('qwen') + '/chat/completions',
        contentType: 'application/json',
        body: JSON.stringify({model, messages, stream: false, asr_options: {enable_itn: false}}),
      };
      return {
        url: 'https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
        headers: {'X-DashScope-SSE': 'disable'},
        contentType: 'application/json',
        body: JSON.stringify({model, input: {messages}, parameters: {
          format: 'wav', sample_rate: '16000', speaker_diarization_enabled: true,
        }}),
      };
    }
  }
  const form = new FormData();
  // xAI requires the file to follow every other field in the multipart body.
  const upload = url => {
    form.set('file', new Blob([wav], {type: 'audio/wav'}), 'clip.wav');
    return {url, body: form};
  };
  if (provider !== 'deepseek') form.set('model', model);
  switch (provider) {
    case 'xai':
      form.set('diarize', 'true');
      return upload('https://api.x.ai/v1/stt');
    case 'groq':
      form.set('response_format', 'verbose_json');
      return upload(compatibleBaseUrl(provider) + '/audio/transcriptions');
    case 'deepseek':
      return upload('https://api.deepseek.com/v1/tools/asr');
    case 'glm':
      form.set('stream', 'false');
      return upload(compatibleBaseUrl(provider) + '/audio/transcriptions');
    case 'minimax':
      form.set('response_format', 'verbose_json');
      return upload(compatibleBaseUrl(provider) + '/speech_to_text');
    default:
      throw new Failure('invalid');
  }
}

function boundedSpeaker(value, fallback) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 26) return String(value);
  if (typeof value === 'string') {
    const s = /^S([1-9]\d?)$/i.exec(value);
    if (s) return String(Number(s[1]) - 1);
    if (/^(?:speaker[ _-]*)?([a-z]|\d{1,2})$/i.test(value)) return value;
  }
  return fallback;
}

function timedSegment(row, duration) {
  const {start, end, text, speaker} = row ?? {};
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start ||
      start >= duration || end > duration + 0.05 || typeof text !== 'string' || text.length > 6000 || !text.trim()) return;
  return {start, end: Math.min(end, duration), text: text.trim(), speaker: boundedSpeaker(speaker, 'A')};
}

function wordsToTurns(words, duration) {
  const turns = [];
  if (!Array.isArray(words)) return turns;
  for (const value of words.slice(0, 512)) {
    const word = timedSegment(value, duration);
    if (!word) continue;
    const previous = turns.at(-1);
    if (!previous || previous.speaker !== word.speaker || word.start - previous.end > 0.65) {
      turns.push(word);
      continue;
    }
    const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const space = /^[\p{P}\p{S}]/u.test(word.text) ||
      cjk.test(previous.text.at(-1)) && cjk.test(word.text[0]) ? '' : ' ';
    if (previous.text.length + space.length + word.text.length > 6000) break;
    previous.text += space + word.text;
    previous.end = Math.max(previous.end, word.end);
  }
  return turns;
}

export function speechResult(provider, model, result, duration) {
  if (provider === 'qwen') {
    if (model === 'qwen3-asr-flash') {
      const content = result?.choices?.[0]?.message?.content;
      const text = Array.isArray(content) ? content.map(part => part?.text ?? '').join('') : content;
      return {text};
    }
    const output = result?.output;
    const rows = Array.isArray(output?.sentences) ? output.sentences :
      output?.sentence ? [output.sentence] : [];
    const segments = rows.slice(0, 100).map(row => timedSegment({
      text: row?.text, start: (row?.begin_time ?? NaN) / 1000,
      end: (row?.end_time ?? NaN) / 1000, speaker: row?.speaker_id,
    }, duration)).filter(Boolean);
    return {text: output?.text ?? (rows.length ? rows.map(row => row?.text ?? '').join(' ') : undefined), segments};
  }
  if (provider === 'xai') return {text: result?.text, segments: wordsToTurns(result?.words, duration)};
  const segments = Array.isArray(result?.segments) ?
    result.segments.slice(0, 100).map(row => timedSegment(row, duration)).filter(Boolean) : [];
  return {text: result?.text, segments};
}

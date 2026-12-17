// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const java = new URL('../app/src/main/java/kr/tubelens/player/', import.meta.url);
const read = name => readFileSync(new URL(name + '.java', java), 'utf8');

test('WAV is an opt-in quality override, not a preference applied across modes', () => {
  const settings = read('SpeechSettings');
  const api = read('SpeechApi');
  const selection = settings.match(/\.put\("uncompressedAudio", (.+)\)\r?\n/);
  const choice = api.slice(api.indexOf('private record Clip('), api.indexOf('private static JSONObject recognize('));
  const wave = api.match(/private static byte\[\] wave\(byte\[\] pcm\) \{[\s\S]*?\n    \}/);
  assert.ok(selection && choice && wave);
  const dir = mkdtempSync(join(tmpdir(), 'tl-speech-'));
  try {
    const trial = join(dir, 'AudioChoice.java');
    writeFileSync(trial, 'package kr.tubelens.player;\n' + `import java.nio.*;
import java.util.function.BooleanSupplier;
class AudioChoice {
  static final int RATE = 16000;
  static final String UNCOMPRESSED_AUDIO = "speechUncompressedAudio";
  enum Mode { REALTIME, BALANCED, QUALITY, CUSTOM }
  record Plan(Mode mode) {}
  record Prefs(Boolean value) {
    boolean flag(String key, boolean fallback) {return value == null ? fallback : value;}
  }
  static boolean wav(Plan plan, Prefs prefs) {return ${selection[1]};}
  static void requireValid(BooleanSupplier valid) throws TranslationCancelled {
    if (!valid.getAsBoolean()) throw new TranslationCancelled();
  }
  static class SpeechOpus {
    static int calls;
    static boolean unsupported, transientFailure;
    static boolean available() { return !unsupported; }
    static byte[] encode(byte[] pcm, int bps, BooleanSupplier valid) throws Exception {
      calls++;
      assert bps == 32000;
      if (transientFailure) throw new java.io.IOException();
      return new byte[20];
    }
  }
  static byte[] utf8(String s) {return s.getBytes(java.nio.charset.StandardCharsets.UTF_8);}
  ${choice}
  ${wave[0]}
  public static void main(String[] args) throws Exception {
    byte[] pcm = new byte[32000];
    Prefs enabled = new Prefs(true);
    for (Mode mode : Mode.values()) {
      Plan p = new Plan(mode);
      assert !wav(p,new Prefs(null)) && !wav(p,new Prefs(false));
      boolean useWave = wav(p,enabled);
      assert useWave == (mode == Mode.QUALITY);
      int before = SpeechOpus.calls;
      Clip clip = uploadClip(pcm,useWave,()->true);
      assert clip.format().equals(useWave ? "wav" : "ogg");
      assert SpeechOpus.calls == before + (useWave ? 0 : 1);
    }
    assert wav(new Plan(Mode.QUALITY),enabled);
    SpeechOpus.transientFailure = true;
    Clip backup = uploadClip(pcm,false,()->true);
    assert backup.format().equals("wav") && backup.bytes().length == pcm.length + 44;
    SpeechOpus.transientFailure = false;
    assert uploadClip(pcm,false,()->true).format().equals("ogg");
    SpeechOpus.unsupported = true;
    int before = SpeechOpus.calls;
    assert uploadClip(pcm,false,()->true).format().equals("wav");
    assert SpeechOpus.calls == before;
    try {uploadClip(pcm,false,()->false);throw new AssertionError();}
    catch (TranslationCancelled expected) {}
  }
}`);
    const exe = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name) : name;
    execFileSync(exe('javac'), ['-d', dir, trial, fileURLToPath(new URL('TranslationCancelled.java', java))]);
    execFileSync(exe('java'), ['-ea', '-cp', dir, 'kr.tubelens.player.AudioChoice']);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('each saved speech API can run alone, quality prefers Astra and custom retains the chosen pair', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tl-speech-choice-'));
  try {
    const trial = join(dir,'SpeechChoice.java');
    const settings = read('SpeechSettings');
    const api = read('SpeechApi');
    const models = api.slice(api.indexOf('static List<String> speechModels'), api.indexOf('static boolean speechModel('));
    const types = settings.slice(settings.indexOf('private static final String TRANSCRIBE'), settings.indexOf('private final AppSettings'));
    const presets = settings.slice(settings.indexOf('private static Plan preset'), settings.indexOf('private void save('));
    const choices = settings.slice(settings.indexOf('private static List<String> modelOptions'), settings.indexOf('private void pickSpeechModel'));
    const readiness = settings.slice(settings.indexOf('static boolean recognitionReady'), settings.indexOf('private AccountProtection.ApiAccount blockedAccount'));
    writeFileSync(trial, `import java.util.*;
class SpeechChoice {
  static final String MODEL="model", TEXT_MODEL="text";
  enum ApiProvider { OPENAI, GEMINI, XAI, GROQ, DEEPSEEK, OPENROUTER, QWEN, GLM, MINIMAX }
  record Preferences(String model) {
    String text(String key, String fallback) { return key.equals(MODEL) ? model : "active"; }
  }
  static class LensApplication {
    Preferences prefs = new Preferences("text-model");
    EnumSet<ApiProvider> saved = EnumSet.noneOf(ApiProvider.class);
    ApiProvider current;
    boolean manual = true;
    ApiProvider provider() { return current; }
    boolean localMode() { return false; }
    boolean manualReady() { return manual; }
  }
  static class SpeechApi {
    static final String GEMINI_FLASH="flash", GEMINI_PRO="pro", GEMINI_LITE="lite";
    static boolean available(LensApplication a, ApiProvider p) { return a.saved.contains(p); }
    static boolean geminiModel(String m) { return List.of("flash", "pro", "lite").contains(m); }
    static boolean speechModel(String m) {
      if (geminiModel(m) || List.of(TRANSCRIBE, ASTRA).contains(m)) return true;
      for (ApiProvider p : ApiProvider.values()) if (speechModels(p).contains(m)) return true;
      return false;
    }
    static ApiProvider provider(String m) {
      if (geminiModel(m)) return ApiProvider.GEMINI;
      for (ApiProvider p : ApiProvider.values()) if (speechModels(p).contains(m)) return p;
      return ApiProvider.OPENAI;
    }
    ${models}
  }
  ${types.replace(/R\.string\.\w+/g,'0')}
  ${presets}
  ${choices}
  ${readiness}
  public static void main(String[] args) {
    int tested = 0;
    for (ApiProvider provider : ApiProvider.values()) {
      List<String> options = SpeechApi.speechModels(provider);
      if (options.isEmpty()) continue;
      tested++;
      LensApplication app = new LensApplication();
      app.current = provider;
      app.saved.add(provider);
      for (Mode mode : List.of(Mode.REALTIME, Mode.BALANCED, Mode.QUALITY)) {
        Plan plan = preset(app,mode);
        assert options.contains(plan.model()) && plan.textModel().equals(ACTIVE) : plan;
      }
      app.saved.add(ApiProvider.OPENAI);
      app.saved.add(ApiProvider.GEMINI);
      Plan top = preset(app,Mode.QUALITY);
      assert top.equals(new Plan(Mode.QUALITY,"gpt-6.3-astra","gpt-6.3-astra"));
      for (String model : options)
        assert customPlan(new Preferences(model),top).equals(new Plan(Mode.CUSTOM,model,ACTIVE));
    }
    assert tested == 7;
    LensApplication app = new LensApplication();
    app.manual = false;
    Plan quality = preset(app, Mode.QUALITY);
    assert modelOptions(app, true, quality.model()).isEmpty();
    assert modelOptions(app, false, quality.textModel()).isEmpty();
    app.manual = true;
    assert modelOptions(app, false, quality.textModel()).equals(List.of(ACTIVE));
    app.saved.add(ApiProvider.GEMINI);
    Plan unavailable = customPlan(new Preferences(ASTRA), preset(app, Mode.QUALITY));
    assert unavailable.model().equals(ASTRA);
    assert !modelOptions(app, true, unavailable.model()).contains(ASTRA);
    assert !ready(app, unavailable.model(), unavailable.textModel());
    assert !recognitionReady(app, "bogus");
    app.saved.add(ApiProvider.OPENAI);
    assert modelOptions(app, true, unavailable.model()).contains(ASTRA);
    assert ready(app, unavailable.model(), unavailable.textModel());
    app.manual = false;
    assert !modelOptions(app, false, ACTIVE).contains(ACTIVE);
    assert !ready(app, ASTRA, ACTIVE);
    assert !ready(app, ASTRA, TRANSCRIBE);
  }
}`);
    const exe = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name) : name;
    execFileSync(exe('javac'), ['-d',dir,trial]);
    execFileSync(exe('java'), ['-ea','-cp',dir,'SpeechChoice']);
  } finally {
    rmSync(dir, {recursive:true,force:true});
  }
});

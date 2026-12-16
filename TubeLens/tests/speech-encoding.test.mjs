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

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const jdk = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name) : name;
const source = name => fileURLToPath(new URL('../app/src/main/java/kr/tubelens/player/' + name, import.meta.url));

test('automatic updates accept only the exact GitHub ARM64 asset and CDN destinations', () => {
  const work = mkdtempSync(join(tmpdir(), 'tubelens-release-'));
  try {
    const fixture = join(work, 'AssetChecks.java');
    writeFileSync(fixture, `
      package kr.tubelens.player;
      import java.net.URI;
      public class AssetChecks {
        static final String TAG = "android-v0.1.22";
        static final String NAME = "TubeLens-0.1.22-arm64-v8a.apk";
        static final String DIGEST = "sha256:" + "ab".repeat(32);
        static final String URL = "https://github.com/tuna-dots/TubeLens/releases/download/" + TAG + "/" + NAME;

        static void expect(boolean ok) { if (!ok) throw new AssertionError(); }
        static void cdn(String url, boolean allowed) { expect(ReleaseAsset.cdn(URI.create(url)) == allowed); }

        public static void main(String[] args) {
          ReleaseAsset apk = ReleaseAsset.parse(TAG, NAME, 103_000_000, DIGEST, URL);
          expect(apk != null && "0.1.22".equals(apk.version()) && apk.size() == 103_000_000);
          expect(ReleaseAsset.parse(TAG, NAME, 103_000_000L, DIGEST, URL) != null);
          expect(ReleaseAsset.parse("android-v0.1.22-rc1", NAME, 1, DIGEST, URL) == null);
          expect(ReleaseAsset.parse("android-v00.1.22", NAME, 1, DIGEST, URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME.replace("arm64-v8a", "x86_64"), 1, DIGEST, URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 0, DIGEST, URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, ReleaseAsset.MAX_BYTES + 1, DIGEST, URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, "103000000", DIGEST, URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 1, "", URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 1, "sha1:" + "ab".repeat(32), URL) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 1, DIGEST, URL.replace("/tuna-dots/", "/fork/")) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 1, DIGEST, URL.replace("/github.com/", "/github.com:443/")) == null);
          expect(ReleaseAsset.parse(TAG, NAME, 1, DIGEST, URL + "?x=1") == null);
          cdn("https://release-assets.githubusercontent.com/github-production-release-asset/42/id?sig=1", true);
          cdn("https://objects.githubusercontent.com/github-production-release-asset-2e65be/42/id?sig=1", true);
          cdn("http://release-assets.githubusercontent.com/github-production-release-asset/42/id", false);
          cdn("https://release-assets.githubusercontent.com.example.org/github-production-release-asset/42/id", false);
          cdn("https://release-assets.githubusercontent.com@objects.githubusercontent.com/github-production-release-asset/42/id", false);
          cdn("https://release-assets.githubusercontent.com/github-production-release-asset-unsafe/42/id", false);
          cdn("https://release-assets.githubusercontent.com/github-production-release-asset/42/id#fragment", false);
        }
      }
    `);
    execFileSync(jdk('javac'), ['-d', work, source('ReleaseAsset.java'), fixture]);
    execFileSync(jdk('java'), ['-cp', work, 'kr.tubelens.player.AssetChecks']);
  } finally {
    rmSync(work, {recursive: true, force: true});
  }
});

test('manual updates scope asset matching, metered consent, and permission prompts to one request', () => {
  const work = mkdtempSync(join(tmpdir(), 'tubelens-manual-update-'));
  try {
    const fixture = join(work, 'ManualUpdateChecks.java');
    writeFileSync(fixture, `
      package kr.tubelens.player;

      public class ManualUpdateChecks {
        static ReleaseAsset asset(String version, int size, String hex) {
          String tag = "android-v" + version;
          String name = "TubeLens-" + version + "-arm64-v8a.apk";
          String url = "https://github.com/tuna-dots/TubeLens/releases/download/" + tag + "/" + name;
          ReleaseAsset asset = ReleaseAsset.parse(tag, name, size, "sha256:" + hex.repeat(32), url);
          if (asset == null) throw new AssertionError("invalid fixture");
          return asset;
        }

        static void expect(boolean ok, String message) {
          if (!ok) throw new AssertionError(message);
        }

        static void expectInactive(ManualUpdate request, ReleaseAsset release) {
          expect(!request.active(), "request should be inactive");
          expect(!request.matches(release), "inactive request should not match a release");
          expect(!request.allowsMetered(), "inactive request should have no metered consent");
          expect(!request.takePermissionPrompt(), "inactive request should not prompt");
        }

        public static void main(String[] args) {
          ReleaseAsset first = asset("0.1.22", 103_000_000, "ab");
          ReleaseAsset next = asset("0.1.23", 103_000_000, "ab");
          ManualUpdate request = new ManualUpdate();
          expectInactive(request, first);

          request.begin(first, false);
          expect(request.active(), "begin should activate the request");
          expect(request.matches(asset("0.1.22", 103_000_000, "ab")), "equivalent release should match");
          expect(!request.matches(next), "different version should not match");
          expect(!request.matches(asset("0.1.22", 103_000_001, "ab")), "different size should not match");
          expect(!request.matches(asset("0.1.22", 103_000_000, "cd")), "different digest should not match");
          expect(!request.allowsMetered(), "starting without consent should disallow metered downloads");
          expect(request.takePermissionPrompt(), "first prompt should be available");
          expect(!request.takePermissionPrompt(), "repeated prompt should be suppressed");

          request.begin(next, true);
          expect(request.matches(next) && !request.matches(first), "begin should replace the selected release");
          expect(request.allowsMetered(), "explicit consent should permit metered downloads");
          expect(request.takePermissionPrompt(), "new request should receive a fresh prompt");
          expect(!request.takePermissionPrompt(), "new request should suppress repeated prompts");
          expectInactive(new ManualUpdate(), next);

          request.clear();
          expectInactive(request, next);
          request.begin(next, false);
          expect(!request.allowsMetered(), "restarting after clear should not inherit consent");
          expect(request.takePermissionPrompt(), "restarting after clear should receive a fresh prompt");
        }
      }
    `);
    execFileSync(jdk('javac'), ['-d', work, source('ReleaseAsset.java'), source('ManualUpdate.java'), fixture]);
    execFileSync(jdk('java'), ['-cp', work, 'kr.tubelens.player.ManualUpdateChecks']);
  } finally {
    rmSync(work, {recursive: true, force: true});
  }
});

test('automatic and manual update controls are translated for every existing app locale', () => {
  const resources = new URL('../app/src/main/res/', import.meta.url);
  const locales = readdirSync(resources).filter(name => name === 'values' || name.startsWith('values-'))
    .filter(name => readdirSync(new URL(name + '/', resources)).includes('lens_strings.xml'));
  const translatedKeys = locale => Array.from(readFileSync(new URL(locale + '/update_strings.xml', resources), 'utf8')
    .matchAll(/<string name="([^"]+)">[^<]+<\/string>/g), match => match[1]).sort();
  const keys = [
    'dist_auto', 'dist_auto_confirm', 'dist_auto_failed', 'dist_auto_permission', 'dist_auto_wait', 'dist_auto_wifi',
    'dist_update_allow', 'dist_update_available', 'dist_update_checking', 'dist_update_download', 'dist_update_downloading',
    'dist_update_failed', 'dist_update_installing', 'dist_update_later', 'dist_update_metered', 'dist_update_now', 'dist_update_pause', 'dist_update_startup', 'dist_update_summary',
  ];
  assert.equal(locales.length, 17);
  for (const locale of locales) assert.deepEqual(translatedKeys(locale), keys, locale);
  for (const locale of locales) {
    const distribution = readFileSync(new URL(locale + '/distribution.xml', resources), 'utf8');
    for (const key of ['dist_update_history', 'dist_update_previous', 'dist_update_scroll'])
      assert.ok(distribution.includes('<string name="' + key + '">'), locale + ' ' + key);
  }
});
test('release notes match the APK and include short plain-text changes in each app language', () => {
  const {tag, notes} = JSON.parse(readFileSync(new URL('../app/src/main/res/raw/release_notes.json', import.meta.url)));
  const version = readFileSync(new URL('../app/build.gradle', import.meta.url), 'utf8').match(/versionName '([^']+)'/)[1];
  assert.equal(tag, 'android-v' + version);
  const languages = JSON.parse('[' + readFileSync(source('LanguageRules.java'), 'utf8').match(/CODES=\{([^}]+)\}/)[1] + ']');
  assert.deepEqual(Object.keys(notes).sort(), languages.sort());
  for (const items of Object.values(notes)) {
    assert.ok(items.length && items.length <= 6);
    for (const line of items) assert.ok(line.trim().length && line.length <= 320 && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(line));
  }
  assert.ok(JSON.stringify(notes).length <= 24000);
});

test('a release appears once, including when it was already installed in the background', () => {
  const work = mkdtempSync(join(tmpdir(), 'tubelens-notes-'));
  try {
    // The notice policy and marker reader run without Android. Minimal compile-time
    // stubs keep the platform JSON dependency out of this JVM-only test.
    writeFileSync(join(work, 'JSONObject.java'), 'package org.json; public class JSONObject { public JSONObject(String s) throws JSONException {} public JSONArray optJSONArray(String name){ throw new AssertionError(); } }');
    writeFileSync(join(work, 'JSONArray.java'), 'package org.json; public class JSONArray { public Object opt(int i){ throw new AssertionError(); } public int length(){throw new AssertionError();} }');
    writeFileSync(join(work, 'JSONException.java'), 'package org.json; public class JSONException extends Exception {}');
    writeFileSync(join(work, 'NoticeChecks.java'), `
      package kr.tubelens.player;
      public class NoticeChecks {
        public static void main(String[] args) {
          String tag = "android-v0.1.31";
          if (!ReleaseNotes.unseen(tag, "", "0.1.30", false)) throw new AssertionError();
          if (ReleaseNotes.unseen(tag, tag, "0.1.30", false)) throw new AssertionError();
          if (ReleaseNotes.unseen(tag, tag, "0.1.31", true)) throw new AssertionError();
          if (!ReleaseNotes.unseen(tag, "android-v0.1.30", "0.1.31", true)) throw new AssertionError();
          if (ReleaseNotes.unseen(tag, "", "0.1.31", false)) throw new AssertionError();
          if (ReleaseNotes.unseen(tag, "android-v0.1.32", "0.1.30", false)) throw new AssertionError();
          if (ReleaseNotes.unseen("desktop-v0.1.32", "", "0.1.30", false)) throw new AssertionError();
          String current = "android-v0.1.58";
          String published = "android-v0.1.56";
          String previous = "android-v0.1.57";
          if (!ReleaseNotes.previousInstalled(current, previous, published, previous).equals(previous)) throw new AssertionError();
          if (!ReleaseNotes.previousInstalled(current, previous, published, published).equals(published)) throw new AssertionError();
          if (!ReleaseNotes.previousInstalled(current, "", "", published).isEmpty()) throw new AssertionError();
          if (!ReleaseNotes.previousInstalled(current, "", "", current).isEmpty()) throw new AssertionError();
          if (ReleaseNotes.validTag("desktop-v0.1.58")) throw new AssertionError();
          if (ReleaseNotes.newestFirst(current, published) >= 0) throw new AssertionError();
          if (ReleaseNotes.newestFirst(published, current) <= 0) throw new AssertionError();
          if (ReleaseNotes.newestFirst(current, current) != 0) throw new AssertionError();
          String prefix = "English\\n<!-- tubelens-notes-v1\\r\\n";
          if (!"{}".equals(ReleaseNotes.extract(prefix + "{}\\r\\n-->"))) throw new AssertionError();
          if (!ReleaseNotes.extract(prefix + "{}").isEmpty()) throw new AssertionError();
          if (!ReleaseNotes.extract(prefix + "a".repeat(24001) + "\\n-->").isEmpty()) throw new AssertionError();
        }
      }`);
    execFileSync(jdk('javac'), ['-d', work, source('ReleaseNotes.java'), source('ReleaseVersion.java'),
      ...['JSONObject.java', 'JSONArray.java', 'JSONException.java', 'NoticeChecks.java'].map(name => join(work, name))]);
    execFileSync(jdk('java'), ['-cp', work, 'kr.tubelens.player.NoticeChecks']);
  } finally {
    rmSync(work, {recursive: true, force: true});
  }
});


test('bundled Android release history is newest first and localizes every release', () => {
  const entries = JSON.parse(readFileSync(new URL('../app/src/main/res/raw/release_history.json', import.meta.url)));
  const current = JSON.parse(readFileSync(new URL('../app/src/main/res/raw/release_notes.json', import.meta.url)));
  assert.ok(entries.length > 1);
  const languages = Object.keys(current.notes).sort();
  let previous = current.tag;
  for (const {tag, notes} of entries) {
    assert.match(tag, /^android-v[\d]+\.[\d]+\.[\d]+$/);
    assert.ok(tag.localeCompare(previous, 'en', {numeric:true}) < 0, tag);
    assert.deepEqual(Object.keys(notes).sort(), languages);
    for (const lines of Object.values(notes)) {
      assert.ok(lines.length > 0 && lines.length <= 6, tag);
      for (const line of lines) assert.ok(line.trim().length && line.length <= 320 && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(line), tag);
    }
    previous = tag;
  }
});

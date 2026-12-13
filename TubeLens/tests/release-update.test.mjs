import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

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
    const jdk = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', name) : name;
    const production = fileURLToPath(new URL('../app/src/main/java/kr/tubelens/player/ReleaseAsset.java', import.meta.url));
    execFileSync(jdk('javac'), ['-d', work, production, fixture]);
    execFileSync(jdk('java'), ['-cp', work, 'kr.tubelens.player.AssetChecks']);
  } finally {
    rmSync(work, {recursive: true, force: true});
  }
});

test('automatic update controls are translated for every existing app locale', () => {
  const resources = new URL('../app/src/main/res/', import.meta.url);
  const locales = readdirSync(resources).filter(name => name === 'values' || name.startsWith('values-'))
    .filter(name => readdirSync(new URL(name + '/', resources)).includes('lens_strings.xml'));
  const translatedKeys = locale => Array.from(readFileSync(new URL(locale + '/update_strings.xml', resources), 'utf8')
    .matchAll(/<string name="([^"]+)">[^<]+<\/string>/g), match => match[1]).sort();
  const keys = ['dist_auto', 'dist_auto_confirm', 'dist_auto_failed', 'dist_auto_permission', 'dist_auto_wait', 'dist_auto_wifi'];
  assert.equal(locales.length, 17);
  for (const locale of locales) assert.deepEqual(translatedKeys(locale), keys, locale);
});

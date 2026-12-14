// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

let browser;
test.before(async () => {
  browser = await chromium.launch({headless:true, executablePath:process.env.TL_BROWSER,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
});
test.after(async () => { await browser?.close(); });

async function fixture(t, folder, {api = true} = {}) {
  const page = await browser.newPage({offline:true});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).pathname !== '/watch') return route.abort();
    return route.fulfill({contentType:'text/html', body:
      '<!doctype html><div id="movie_player"><button class="ytp-subtitles-button" aria-pressed="false">CC</button></div>'});
  });
  await page.goto('https://www.youtube.com/watch?v=fixture');
  await page.clock.install();
  await page.evaluate(hasAPI => {
    const player = document.getElementById('movie_player');
    const button = player.querySelector('button');
    const ccOn = () => button.getAttribute('aria-pressed') === 'true';
    const setCC = on => button.setAttribute('aria-pressed', String(on));
    const f = window.fixture = {
      player, playerId:'fixture', calls:[], selected:[], tracks:[], current:null,
      configure(opts) {
        document.dispatchEvent(new CustomEvent('tubelens-pc-caption-config',{
          detail:opts === false ? 'off' : JSON.stringify({priority:['ja','fr','en'],auto:false,...opts})
        }));
      },
      go(id) {
        history.pushState({}, '', '/watch?v=' + id);
        setCC(false);
        this.current = null;
      }
    };
    if (hasAPI) {
      player.isSubtitlesOn = ccOn;
      player.toggleSubtitles = () => { f.calls.push(['toggle',f.playerId]); setCC(!ccOn()); };
    }
    button.addEventListener('click', event => {
      f.calls.push([event.isTrusted ? 'userCC' : 'button',f.playerId]);
      setCC(!ccOn());
    });
    player.getPlayerResponse = () => ({videoDetails:{videoId:f.playerId},
      captions:{playerCaptionsTracklistRenderer:{captionTracks:f.tracks}}});
    player.getOption = (_, key) => key === 'track' ? f.current : f.tracks;
    player.setOption = (_, key, value) => {
      if (key === 'track') {
        f.calls.push(['track', value.languageCode]);
        f.current = value;
      } else if (key === 'reload') f.calls.push(['reload',f.playerId]);
    };
    document.addEventListener('tubelens-pc-caption-selected', event => f.selected.push(JSON.parse(event.detail)));
  }, api);
  await page.addScriptTag({path:path.join(__dirname,'..',folder,'capture.js')});
  return page;
}

for (const folder of ['extension','firefox']) {
  test(folder + ' enables the preferred eligible source once and keeps later viewer changes', async t => {
    const p = await fixture(t, folder);
    await p.evaluate(() => {
      fixture.tracks = [{languageCode:'en'}, {languageCode:'ja',kind:'asr'}, {languageCode:'fr'}];
      fixture.configure({auto:true});
    });
    const cc = p.getByRole('button',{name:'CC'});
    assert.equal(await cc.getAttribute('aria-pressed'),'true');
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['toggle','fixture'],['track','fr']]);
    assert.deepEqual(await p.evaluate(() => fixture.selected), [
      {id:'fixture',lang:'fr',auto:false,confirmed:false},
      {id:'fixture',lang:'fr',auto:false,confirmed:true}
    ]);
    // A viewer-selected, eligible source survives the next selection cycle.
    await p.evaluate(() => { fixture.current = fixture.tracks[0]; });
    await p.clock.runFor(700);
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)),
      {id:'fixture',lang:'en',auto:false,confirmed:true});
    await cc.click();
    await p.clock.runFor(2500);
    await p.evaluate(() => { fixture.configure(false); fixture.configure({auto:true}); });
    assert.equal(await cc.getAttribute('aria-pressed'),'false');
    assert.deepEqual(await p.evaluate(() => fixture.calls),
      [['toggle','fixture'],['track','fr'],['userCC','fixture']]);
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)),
      {id:'fixture',lang:'',auto:false,confirmed:false});
  });

  test(folder + ' handles late metadata, CC fallback, and one confirmed reload for cached cues', async t => {
    const p = await fixture(t, folder, {api:false});
    await p.evaluate(() => fixture.configure());
    assert.deepEqual(await p.evaluate(() => fixture.calls), []);
    await p.evaluate(() => { fixture.tracks = [{languageCode:'en'}, {languageCode:'ja'}]; });
    await p.clock.runFor(750);
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['button','fixture'],['track','ja']]);
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)),
      {id:'fixture',lang:'ja',auto:false,confirmed:true});
    await p.clock.runFor(4500);
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['button','fixture'],['track','ja'],['reload','fixture']]);
    // The old player's metadata is still on the page during SPA navigation.
    await p.evaluate(() => fixture.go('next'));
    await p.clock.runFor(700);
    assert.equal(await p.getByRole('button',{name:'CC'}).getAttribute('aria-pressed'),'false');
    await p.evaluate(() => { fixture.playerId = 'next'; });
    await p.clock.runFor(700);
    assert.deepEqual(await p.evaluate(() => fixture.calls.slice(-2)), [['button','next'],['track','ja']]);
    await p.evaluate(() => fixture.go('third'));
    await p.clock.runFor(2200);
    assert.deepEqual(await p.evaluate(() => fixture.calls.slice(-2)), [['button','next'],['track','ja']]);
  });

  test(folder + ' avoids generated, translated, hidden and ad tracks until eligible', async t => {
    const p = await fixture(t, folder);
    await p.evaluate(() => {
      fixture.tracks = [{languageCode:'ja',baseUrl:'https://www.youtube.com/api/timedtext?tlang=ja'},
        {languageCode:'fr',kind:'asr'}];
      fixture.configure();
    });
    await p.clock.runFor(750);
    assert.deepEqual(await p.evaluate(() => fixture.calls), []);
    await p.evaluate(() => { fixture.player.hidden = true; fixture.configure({auto:true}); });
    await p.clock.runFor(750);
    await p.evaluate(() => { fixture.player.classList.add('ad-showing'); fixture.player.hidden = false; });
    await p.clock.runFor(750);
    assert.deepEqual(await p.evaluate(() => fixture.calls), []);
    await p.evaluate(() => { fixture.player.classList.remove('ad-showing'); });
    await p.clock.runFor(750);
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['toggle','fixture'],['track','fr']]);
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)),
      {id:'fixture',lang:'fr',auto:true,confirmed:true});
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('tubelens-pc-caption-loaded')));
    await p.clock.runFor(2500);
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['toggle','fixture'],['track','fr']]);
  });
}

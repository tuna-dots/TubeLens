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
    document.addEventListener('tubelens-pc-caption-selected', event => {
      f.selectionDetail = event.detail;
      const {selectionVersion, ...selection} = JSON.parse(event.detail);
      f.selected.push(selection);
    });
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
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('tubelens-pc-caption-loaded', {
      detail:fixture.selectionDetail
    })));
    await p.clock.runFor(2500);
    assert.deepEqual(await p.evaluate(() => fixture.calls), [['toggle','fixture'],['track','fr']]);
  });

  test(folder + ' ranks exact languages after identifiers and refuses unresolved ties', async t => {
    const p = await fixture(t, folder);
    await p.evaluate(() => {
      fixture.tracks = [{languageCode:'en-US'}, {languageCode:'en'}];
      fixture.current = {languageCode:'EN'};
      fixture.player.isSubtitlesOn = () => true;
      fixture.configure({priority:['en']});
    });
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)), {
      id:'fixture',lang:'en',auto:false,confirmed:true,ambiguous:true
    });
    assert.deepEqual(await p.evaluate(() => fixture.calls), []);

    await p.evaluate(() => {
      fixture.tracks = [{languageCode:'en',vssId:'conflict'}, {languageCode:'en-US',vssId:'current'}];
      fixture.current = {languageCode:'en',vssId:'current'};
    });
    await p.clock.runFor(700);
    assert.equal(await p.evaluate(() => fixture.selected.at(-1).lang), 'en-US');
    assert.equal(await p.evaluate(() => fixture.selected.at(-1).trackId), '["current","",""]');

    await p.evaluate(() => {
      fixture.tracks = [{languageCode:'en'}, {languageCode:'en'}];
      fixture.current = {languageCode:'en'};
    });
    await p.clock.runFor(700);
    assert.deepEqual(await p.evaluate(() => fixture.selected.at(-1)), {
      id:'fixture',lang:'',auto:false,confirmed:false
    });
    assert.deepEqual(await p.evaluate(() => fixture.calls), []);
  });

  test(folder + ' uses the current Shorts player and discards a late same-language track', async t => {
    const p = await browser.newPage({offline:true});
    p.setDefaultTimeout(5000);
    t.after(() => p.close());
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    await p.route('**/*', async route => {
      if (new URL(route.request().url()).pathname !== '/shorts/fixture') return route.abort();
      await route.fulfill({contentType:'text/html',body:`
        <ytd-reel-video-renderer><div class="html5-video-player" id="previous"><video></video>
          <div class="ytp-caption-window-container"><span class="ytp-caption-segment">Inactive captions</span></div>
        </div></ytd-reel-video-renderer>
        <ytd-reel-video-renderer is-active><div class="html5-video-player" id="shorts-player"><video></video>
        </div></ytd-reel-video-renderer>`});
    });
    await p.goto('https://www.youtube.com/shorts/fixture');
    await p.evaluate(() => {
      const player = document.querySelector('#shorts-player');
      const previous = document.querySelector('#previous');
      const tracks = [{languageCode:'en',vssId:'.en',name:'standard'},
        {languageCode:'en',vssId:'.en',name:'alternate'}];
      window.current = tracks[0];
      const response = videoId => ({videoDetails:{videoId},captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}});
      for (const [node,id] of [[previous,'previous'],[player,'fixture']]) {
        node.getPlayerResponse = () => response(id);
        node.getOption = (_, name) => name === 'track' ? window.current : tracks;
        node.isSubtitlesOn = () => true;
      }
      window.selected = [];
      window.captured = [];
      window.sent = [];
      window.reloads = [];
      document.addEventListener('tubelens-pc-caption-selected', e => {
        window.selectionDetail = e.detail;
        selected.push(JSON.parse(e.detail));
      });
      document.addEventListener('tubelens-pc-caption-data', e => captured.push(JSON.parse(e.detail)));
      const settings = {enabled:true,consent:true,target:'ko'};
      window.browser = {storage:{local:{get:async()=>({settings})},onChanged:{addListener(){}}},
        runtime:{sendMessage:async message => {
          if (message.type !== 'translate') return {ok:true};
          sent.push(...message.texts);
          return {ok:true,translations:message.texts.map(line=>'translated '+line)};
        }}};
      window.replies = {};
      window.fetch = path => {
        const url = new URL(path, location.href);
        const name = url.searchParams.get('name');
        return new Promise(resolve => {
          replies[name] = text => {
            const response = new Response(JSON.stringify({events:[{tStartMs:0,dDurationMs:5000,segs:[{utf8:text}]}]}));
            Object.defineProperty(response,'url',{value:url.href});
            resolve(response);
          };
        });
      };
      window.request = name => { void fetch('/api/timedtext?v=fixture&lang=en&vssid=.en&name='+name); };
      window.switchTrack = (index = 1) => { window.current=tracks[index]; };
      player.setOption = (_, name) => {
        if (name !== 'reload') return;
        const track = window.current.name;
        reloads.push(track);
        request(track);
        replies[track]('Reloaded '+track+' captions');
      };
    });
    const asset = name => path.join(__dirname,'..',folder,name);
    for (const name of ['capture.js','track.js','content.js']) await p.addScriptTag({path:asset(name)});
    await p.waitForFunction(() => selected.at(-1)?.confirmed);
    const standard = await p.evaluate(() => selected.at(-1));
    await p.evaluate(() => {
      request('standard');
      switchTrack();
    });
    await p.waitForFunction(old => selected.at(-1)?.trackId !== old, standard.trackId);
    assert.equal(await p.evaluate(() => selected.at(-1).confirmed), true);
    await p.evaluate(() => {
      request('alternate');
      replies.alternate('Alternate captions');
      request('');
      replies['']('Unidentified captions');
    });
    const captions = p.locator('#shorts-player .tubelens-pc-caption');
    await captions.getByText('translated Alternate captions').waitFor();
    await p.evaluate(() => replies.standard('Late standard captions'));
    await p.waitForTimeout(750);
    assert.equal(await captions.textContent(), 'translated Alternate captions');
    assert.equal(await p.locator('#previous .tubelens-pc-caption').count(), 0);
    assert.deepEqual(await p.evaluate(() => sent), ['Alternate captions']);
    assert.deepEqual(await p.evaluate(() => captured.map(e=>e.trackId)), [await p.evaluate(() => selected.at(-1).trackId)]);

    const previousSelection = await p.evaluate(() => {
      request('alternate');
      switchTrack(0);
      return selectionDetail;
    });
    await p.waitForFunction(id => selected.at(-1).trackId === id, standard.trackId);
    await captions.waitFor({state:'detached'});
    await p.evaluate(() => {
      request('standard');
      switchTrack();
    });
    await p.waitForFunction(id => selected.at(-1).trackId !== id, standard.trackId);
    await p.evaluate(detail => {
      document.dispatchEvent(new CustomEvent('tubelens-pc-caption-loaded', {detail}));
      replies.standard('Late intermediate captions');
      replies.alternate('Late captions from the first visit');
    }, previousSelection);
    await captions.getByText('translated Reloaded alternate captions').waitFor();
    assert.deepEqual(await p.evaluate(() => reloads), ['alternate']);
    assert.deepEqual(await p.evaluate(() => sent), ['Alternate captions', 'Reloaded alternate captions']);
    assert.equal(await p.evaluate(() => captured.length), 2);
    assert.deepEqual(errors, []);
  });
}

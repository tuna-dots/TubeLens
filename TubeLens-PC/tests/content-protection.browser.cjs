// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const url = 'https://www.youtube.com/watch?v=protection-fixture';
const sources = ['Synthetic comment one','Synthetic comment two','Synthetic comment three','Synthetic comment four'];
const body = '<!doctype html><style>ytd-comments,ytd-comment-view-model{display:block;height:32px}</style>' +
  '<ytd-watch-metadata><h1>Synthetic title</h1></ytd-watch-metadata><ytd-comments></ytd-comments>';
const scripts = ['track.js','content.js'].map(name => fs.readFileSync(path.join(__dirname,'..','extension',name),'utf8'));

function mock() {
  window.calls = [];
  window.responses = [];
  window.emit = (type, details) => {
    for (const listener of window.listeners) listener({type,...details},{id:'fixture'},()=>{});
  };
  window.listeners = [];
  Object.defineProperties(window.chrome,{
    storage:{value:{local:{get:async()=>({settings:{
      provider:'api',consentProvider:'api',consent:true,enabled:true,comments:true,model:'fixture',target:'ko',
    }})},onChanged:{addListener(){}}}},
    runtime:{value:{id:'fixture',
      onMessage:{addListener:listener=>window.listeners.push(listener)},
      sendMessage:async message=>{
        if(message.type!=='translate')return {ok:true};
        window.calls.push({kind:message.kind,texts:message.texts,at:performance.now()});
        return window.responses.shift() || {ok:true,translations:message.texts.map(value=>'Fixture result '+value)};
      },
    }},
  });
  window.showRows = values => {
    const list = document.querySelector('ytd-comments');
    list.replaceChildren();
    for (const value of values) {
      const row = document.createElement('ytd-comment-view-model');
      const text = document.createElement('div');
      text.id = 'content-text';
      text.textContent = value;
      row.append(text);
      list.append(row);
    }
  };
}

async function fixture(t, run) {
  const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:9']});
  t.after(()=>browser.close());
  const page = await browser.newPage({locale:'en-US'});
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*', route=>route.request().url()===url ?
    route.fulfill({contentType:'text/html',body}) : route.abort());
  await page.addInitScript({content:'('+mock+')();\n'+scripts.join('\n')});
  await page.goto(url);
  await run(page);
  assert.deepEqual(errors,[]);
}

test('external refusal and unknown result never split or resend, including after DOM rediscovery', {timeout:18000}, async t => {
  await fixture(t, async page => {
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'refusal'});
      window.showRows(values);
    },sources);
    await page.getByText('Fixture result '+sources[3]).waitFor();
    await page.getByText(/AI model declined/).waitFor();
    await page.evaluate(values=>window.showRows(values),sources);
    await page.getByText('Fixture result '+sources[3]).waitFor();
    const later=['Additional synthetic comment','Latest synthetic comment'];
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'response',invalidRows:true});
      window.showRows(values);
    },[...sources,...later]);
    await page.waitForFunction(()=>window.calls.length===3);
    await page.evaluate(values=>window.showRows(values),[...sources,...later]);
    await page.waitForTimeout(1000);
    assert.deepEqual(await page.evaluate(()=>window.calls.map(call=>call.texts)),[sources.slice(0,3),sources.slice(3),later]);
  });
});

test('known duplicate removes only matching indices and leaves other items eligible', {timeout:15000}, async t => {
  await fixture(t, async page => {
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'protected_duplicate',blockedIndexes:[1]});
      window.showRows(values);
    },sources);
    await page.getByText('Fixture result '+sources[3]).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.calls.map(call=>call.texts)),[
      sources.slice(0,3),[sources[0],sources[2],sources[3]],
    ]);
  });
});

test('policy pause stops queued and manual sends until reset, and still skips refused items', {timeout:18000}, async t => {
  await fixture(t, async page => {
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'safety',level:'paused'});
      window.showRows(values);
    },sources);
    await page.getByText(/Automatic translation is paused/).waitFor();
    await page.getByRole('button',{name:'Translate title'}).click();
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(()=>window.calls.length),1);
    await page.evaluate(()=>window.emit('protectionReset'));
    await page.getByText('Fixture result '+sources[3]).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.calls.map(call=>call.texts)),[sources.slice(0,3),sources.slice(3)]);
  });
});

test('rate delay is applied and server errors use a bounded exponential backoff', {timeout:18000}, async t => {
  await fixture(t, async page => {
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'rate',retryAfterMs:6500});
      window.showRows([values[0]]);
    },sources);
    await page.getByText('Fixture result '+sources[0]).waitFor({timeout:9000});
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'server'},{ok:false,error:'server'},{ok:false,error:'server'});
      window.showRows(values);
    },sources.slice(1,2));
    await page.waitForFunction(()=>window.calls.length===5,{},{timeout:5500});
    await page.waitForTimeout(1000);
    const calls=await page.evaluate(()=>window.calls);
    assert.equal(calls.length,5);
    assert.ok(calls[1].at-calls[0].at>=6450);
    assert.ok(calls[3].at-calls[2].at>=950);
    assert.ok(calls[4].at-calls[3].at>=1950);
  });
});


test('a refused piece of a pre-split comment also suppresses its unsent continuation', {timeout:15000}, async t => {
  await fixture(t, async page => {
    const longComment = 'Beginning of synthetic long comment. '.repeat(109) +
      'Continuation of synthetic long comment. '.repeat(95);
    await page.evaluate(values=>{
      window.responses.push({ok:false,error:'safety'});
      window.showRows(values);
    },[longComment]);
    await page.getByText(/AI provider blocked/).waitFor();
    await page.evaluate(values=>window.showRows(values),[longComment,sources[0]]);
    await page.getByText('Fixture result '+sources[0]).waitFor();
    const batches=await page.evaluate(()=>window.calls.map(call=>call.texts));
    assert.equal(batches.length,2);
    assert.equal(batches[0].length,1);
    assert.ok(batches[0][0].length<longComment.length);
    assert.deepEqual(batches[1],[sources[0]]);
  });
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const script = path.join(__dirname, '../app/src/main/assets/mobile/shorts-gif.js');
const shortsPath = '/shorts/cAiA6q6CY3A';
const endpoint = '/youtubei/v1/next?prettyPrint=false';
const continuation = 'fixture-comment-continuation';
const fallback = '이 기기에서는 이 이미지를 볼 수 없습니다.';
const first = { commentId: 'Ugxv-GHi02NJtLgXCER4AaABAg', imageId: 'IMfo9ZlppYTUY' };
const second = { commentId: 'Ugzv-GHi02NJtLgXCER4AaABAg', imageId: 'IMgo9ZlppYTUX' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
let browser;

test.before(async () => {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TL_BROWSER || undefined,
    args: ['--no-first-run', '--disable-background-networking']
  });
});
test.after(async () => { await browser?.close(); });

function imageUrl({ commentId, imageId }) {
  return `https://i.ytimg.com/c_exp/${commentId}/${imageId}_webp_animated_original_aspect_ratio.webp?sqp=fake&rs=mock`;
}

function imageComment({ commentId, imageId }, model) {
  return {
    commentRenderer: {
      commentId,
      contentText: { simpleText: 'Comment text' },
      imageAttachmentViewModel: {
        commentImageAttachmentViewModel: { externalImageId: imageId, ...model }
      }
    }
  };
}

function mobileComment(id) {
  return imageComment(id, { unsupportedText: fallback });
}

function desktopComment(id, url = imageUrl(id)) {
  const width = 498;
  const height = 468;
  return imageComment(id, { width, height, image: { sources: [{ url, width, height }] } });
}

function batch(comments) {
  return {
    onResponseReceivedEndpoints: [{
      appendContinuationItemsAction: {
        continuationItems: comments.map(comment => ({ commentThreadRenderer: { comment } }))
      }
    }]
  };
}

async function setup(t, { mobile, desktop = [], status = 200, pagePath = shortsPath }) {
  const page = await browser.newPage({ offline: true, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(4500);
  const errors = [];
  const images = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ko"><body></body></html>' });
    }
    if (route.request().resourceType() === 'image') {
      images.push(route.request().url());
      return route.fulfill({ contentType: 'image/png', body: png });
    }
    return route.abort();
  });
  await page.goto('https://m.youtube.com' + pagePath);
  await page.evaluate(({ mobile, desktop, status }) => {
    window.fetchCalls = [];
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? new URL(input, location.href) : input;
      const request = new Request(url, init);
      const body = request.headers.get('content-encoding')==='gzip'
        ? await new Response(request.body.pipeThrough(new DecompressionStream('gzip'))).json()
        : await request.json().catch(() => null);
      fetchCalls.push({
        url: request.url,
        method: request.method,
        credentials: request.credentials,
        headers: Object.fromEntries(request.headers),
        body
      });
      if (body?.context?.client?.clientName === 'MWEB') return Response.json(mobile);
      return Response.json(desktop, { status });
    };
  }, { mobile: batch(mobile), desktop: batch(desktop), status });
  await page.addScriptTag({ path: script });
  return {
    page,
    images,
    desktopCalls: () => page.evaluate(() => fetchCalls.filter(call => call.body?.context?.client?.clientName !== 'MWEB'))
  };
}

async function openComments(page, readAs = 'json', url = endpoint, cursor = continuation) {
  await page.evaluate(async ({ endpoint, continuation, readAs }) => {
    const init = {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'fixture-mobile-authorization',
        'X-Goog-Visitor-Id': 'fixture-mobile-visitor'
      },
      body: JSON.stringify({
        context: {
          client: { clientName: 'MWEB', clientVersion: '2.20261211.00.00', hl: 'ko' },
          user: { lockedSafetyMode: false }
        },
        continuation
      })
    };
    const response = readAs === 'gzip'
      ? await fetch(new Request(new URL(endpoint, location.href), {...init,headers:{...init.headers,'content-encoding':'gzip'},
        body:await new Response(new Blob([init.body]).stream().pipeThrough(new CompressionStream('gzip'))).blob()}))
      : await fetch(endpoint, init);
    const payload = readAs === 'text' ? JSON.parse(await response.text()) : await response.json();
    const panel = document.createElement('ytm-engagement-panel');
    for (const item of payload.onResponseReceivedEndpoints[0].appendContinuationItemsAction.continuationItems) {
      const comment = item.commentThreadRenderer.comment.commentRenderer;
      const renderer = document.createElement('ytm-comment-renderer');
      renderer.dataset.commentId = comment.commentId;
      const text = document.createElement('p');
      text.className = 'comment-text';
      text.textContent = comment.contentText.simpleText;
      renderer.append(text);
      const model = comment.imageAttachmentViewModel?.commentImageAttachmentViewModel;
      if (model) {
        const notice = document.createElement('div');
        notice.className = 'notice';
        notice.textContent = model.unsupportedText;
        renderer.append(notice);
      }
      const reply = document.createElement('button');
      reply.className = 'reply';
      reply.textContent = '답글';
      renderer.append(reply);
      panel.append(renderer);
    }
    document.body.append(panel);
  }, { endpoint:url, continuation:cursor, readAs });
}

function browseCursor(list, length) {
  const size = length<128 ? [length] : [128+length%128,length>>7];
  return Buffer.concat([Buffer.from([226,169,133,178,2,...size,18,list.length]),
    Buffer.from(list), Buffer.alloc(length-list.length-2, 245)]).toString('base64url');
}
for (const [kind,length] of [['top_level',128],['replies_page',158]]) {
  test('Shorts browse preserves the '+kind+' cursor and switches only its comment list',async t=>{
    const {page,desktopCalls}=await setup(t,{mobile:[mobileComment(first)],desktop:[desktopComment(first)]});
    await openComments(page,kind==='top_level'?'gzip':'text','/youtubei/v1/browse',browseCursor('FEcomment_shorts_mweb_'+kind,length));
    await assertImage(page,first);
    const [request]=await desktopCalls();
    assert.equal(new URL(request.url).pathname,'/youtubei/v1/browse');
    assert.equal(request.body.continuation.replace(/=+$/,''),browseCursor('FEcomment_shorts_web_'+kind,length-1));
  });
}

async function assertImage(page, id) {
  const selector = `[data-comment-id="${id.commentId}"] img`;
  await page.waitForFunction(selector => document.querySelector(selector)?.naturalWidth > 0, selector);
  assert.equal(await page.locator(selector).getAttribute('src'), imageUrl(id));
  assert.ok(!(await page.locator(`[data-comment-id="${id.commentId}"]`).textContent()).includes(fallback));
}

async function waitForFallback(page) {
  await page.waitForTimeout(250);
  assert.deepEqual(await page.locator('.notice').allTextContents(), [fallback]);
  assert.equal(await page.locator('img').count(), 0);
}

test('replaces a localized GIF notice while preserving the comment and reply button', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    mobile: [mobileComment(first)],
    desktop: [desktopComment(first)]
  });
  await openComments(page);
  await assertImage(page, first);
  assert.deepEqual(images, [imageUrl(first)]);
  assert.equal(await page.locator('.comment-text').textContent(), 'Comment text');
  assert.equal(await page.locator('.reply').textContent(), '답글');

  const calls = await desktopCalls();
  assert.equal(calls.length, 1);
  const [request] = calls;
  assert.equal(new URL(request.url).pathname, '/youtubei/v1/next');
  assert.equal(request.method, 'POST');
  assert.equal(request.credentials, 'omit');
  assert.equal(request.headers.authorization, undefined);
  assert.equal(request.headers.cookie, undefined);
  assert.equal(request.headers['x-goog-authuser'], undefined);
  assert.equal(request.headers['x-goog-visitor-id'], undefined);
  assert.deepEqual(Object.keys(request.body).sort(), ['context', 'continuation']);
  assert.equal(request.body.continuation, continuation);
  assert.deepEqual(Object.keys(request.body.context), ['client']);
  assert.equal(request.body.context.client.clientName, 'WEB');
  assert.match(request.body.context.client.clientVersion, /^2\./);
  assert.ok(Object.keys(request.body.context.client).every(key => ['clientName', 'clientVersion', 'hl'].includes(key)));
});

test('matches a reversed desktop batch by image ID when the site reads the response as text', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    mobile: [mobileComment(first), mobileComment(second)],
    desktop: [desktopComment(second), desktopComment(first)]
  });
  await openComments(page, 'text');
  await assertImage(page, first);
  await assertImage(page, second);
  assert.deepEqual(images.sort(), [imageUrl(first), imageUrl(second)].sort());
  assert.equal((await desktopCalls()).length, 1);
});

test('plain Short comments do not trigger a desktop lookup', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    mobile: [{ commentRenderer: { commentId: first.commentId, contentText: { simpleText: 'Plain comment' } } }]
  });
  await openComments(page);
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.comment-text').textContent(), 'Plain comment');
  assert.deepEqual(await desktopCalls(), []);
  assert.deepEqual(images, []);
});

test('watch pages keep the localized notice without a desktop lookup', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    pagePath: '/watch?v=cAiA6q6CY3A',
    mobile: [mobileComment(first)]
  });
  await openComments(page);
  await waitForFallback(page);
  assert.deepEqual(await desktopCalls(), []);
  assert.deepEqual(images, []);
});

test('a desktop API error preserves the mobile notice', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    mobile: [mobileComment(first)],
    status: 503
  });
  await openComments(page);
  await waitForFallback(page);
  assert.equal((await desktopCalls()).length, 1);
  assert.deepEqual(images, []);
});

test('rejects a desktop source for a different image even on the expected CDN', async t => {
  const { page, images, desktopCalls } = await setup(t, {
    mobile: [mobileComment(first)],
    desktop: [desktopComment(first, imageUrl({ ...first, imageId: second.imageId }))]
  });
  await openComments(page);
  await waitForFallback(page);
  assert.equal((await desktopCalls()).length, 1);
  assert.deepEqual(images, []);
});

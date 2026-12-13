import { strict as assert } from 'node:assert';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Account, WindowsSessionStore } from '../native/auth.mjs';

const localFetch = globalThis.fetch;
const issuer = 'https://auth.openai.com';
const clientId = 'oaiapp_fixture';
const scope = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

function idToken(claims, validSignature) {
  const unsigned = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode(claims)}`;
  const signature = sign('RSA-SHA256', Buffer.from(unsigned), privateKey);
  if (!validSignature) signature[0] ^= 1;
  return `${unsigned}.${signature.toString('base64url')}`;
}

async function fixture(t, { changeClaims = {}, validSignature = true, expiry = 3600 } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'tubelens-auth-'));
  const account = new Account(directory);
  t.after(async () => {
    account.close();
    for (const name of await readdir(directory)) await unlink(join(directory, name));
    await rmdir(directory);
  });
  const calls = { exchange: 0, refresh: 0, revoke: [] };
  let authorization;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin, issuer);
    assert.equal(options.redirect, 'error');
    if (endpoint.pathname === '/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (endpoint.pathname === '/.well-known/openid-configuration') {
      return Response.json({ issuer, revocation_endpoint: `${issuer}/revoke-test` });
    }
    const form = options.body;
    assert.equal(form.get('client_id'), clientId);
    if (endpoint.pathname === '/revoke-test') {
      calls.revoke.push(form.get('token'));
      assert.equal(form.get('token_type_hint'), 'refresh_token');
      return new Response(null, { status: 200 });
    }
    assert.equal(endpoint.pathname, '/api/accounts/oauth/token');
    assert.equal(form.get('resource'), 'https://api.openai.com/v1');
    assert.equal(form.has('client_secret'), false);
    if (form.get('grant_type') === 'refresh_token') {
      calls.refresh += 1;
      if (calls.failure) return Response.json({error:calls.failure},{status:400});
      assert.equal(form.get('refresh_token'), 'fixture-refresh');
      return Response.json({
        access_token: 'fixture-access-rotated', refresh_token: 'fixture-refresh-rotated',
        token_type: 'Bearer', expires_in: 3600,
      });
    }
    calls.exchange += 1;
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(form.get('code'), 'fixture-code');
    assert.equal(form.get('redirect_uri'), authorization.get('redirect_uri'));
    assert.equal(createHash('sha256').update(form.get('code_verifier')).digest('base64url'),
      authorization.get('code_challenge'));
    return Response.json({
      access_token: 'fixture-access', refresh_token: 'fixture-refresh', token_type: 'Bearer',
      expires_in: expiry, scope,
      id_token: idToken({
        iss: issuer, aud: clientId, sub: 'fixture-subject', nonce: authorization.get('nonce'),
        exp: Date.now() / 1000 + 600, ...changeClaims,
      }, validSignature),
    });
  });

  async function login(target, { registration = true, probe = false } = {}) {
    let visit;
    try {
      await target.login((url) => {
        const request = new URL(url);
        assert.equal(request.origin, issuer);
        authorization = request.searchParams;
        assert.equal(authorization.get('client_id'), registration ? 'dynamic_agent_client' : clientId);
        assert.equal(authorization.get('agent_name_hint'), registration ? 'TubeLens' : null);
        const callback = new URL(authorization.get('redirect_uri'));
        assert.equal(callback.hostname, '127.0.0.1');
        assert.equal(callback.pathname, '/auth/callback');
        visit = (async () => {
          if (probe) {
            callback.searchParams.set('state', 'incorrect');
            assert.equal((await localFetch(callback)).status, 400);
            assert.equal(calls.exchange, 0);
          }
          callback.searchParams.set('state', authorization.get('state'));
          callback.searchParams.set('code', 'fixture-code');
          if (registration) callback.searchParams.set('client_id', clientId);
          const response = await localFetch(callback);
          assert.equal(response.status, 200);
          assert.equal(response.headers.get('cache-control'), 'no-store');
          await response.text();
        })();
        visit.catch(() => target.close());
      });
    } finally {
      await visit;
    }
    return authorization.get('ext_agent_host_id');
  }
  return { account, directory, calls, login };
}

test('loopback PKCE verifies sign-in, serializes refresh, and keeps only registration metadata', async (t) => {
  const { account, directory, calls, login } = await fixture(t, { expiry: 30 });
  const host = await login(account, { probe: true });
  assert.equal(account.connected, true);
  assert.deepEqual(await Promise.all([account.token(), account.token()]),
    ['fixture-access-rotated', 'fixture-access-rotated']);
  assert.equal(calls.refresh, 1);
  await account.logout();
  assert.equal(account.connected, false);
  assert.deepEqual(calls.revoke, ['fixture-refresh-rotated']);
  await assert.rejects(() => account.token(), /ChatGPT/);

  assert.deepEqual((await readdir(directory)).sort(), ['chatgpt-client.json', 'chatgpt-host.json']);
  const saved = JSON.parse(await readFile(join(directory, 'chatgpt-client.json'), 'utf8'));
  assert.equal(saved.client_id, clientId);
  assert.match(saved.subject_hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(saved).sort(), ['client_id', 'subject_hash']);
  assert.deepEqual(JSON.parse(await readFile(join(directory, 'chatgpt-host.json'), 'utf8')), { ext_agent_host_id: host });
  const restarted = new Account(directory);
  t.after(() => restarted.close());
  assert.equal(restarted.connected, false);
  assert.equal(await login(restarted, { registration: false }), host);
  await restarted.logout();
});

test('Windows saves only a bound refresh grant and rotates it across restarts before cold logout',
  {skip:process.platform!=='win32'},async t=>{
  const {directory,login,calls}=await fixture(t);
  const profile=crypto.randomUUID();
  const store=new WindowsSessionStore(directory,profile);
  const first=new Account(directory,store);
  await login(first);
  first.close();
  const saved=await store.read();
  assert.equal(saved.refresh,'fixture-refresh');
  assert.deepEqual(Object.keys(saved).sort(),['clientId','fingerprint','hostId','refresh','scope','version']);
  const second=new Account(directory,new WindowsSessionStore(directory,profile));
  await Promise.all([second.restore(),second.restore()]);
  assert.deepEqual(await Promise.all([second.token(),second.token()]),['fixture-access-rotated','fixture-access-rotated']);
  assert.equal(calls.refresh,1);
  second.close();
  assert.equal((await store.read()).refresh,'fixture-refresh-rotated');
  const last=new Account(directory,store);
  await last.logout();
  assert.equal(await store.read(),null);
  assert.deepEqual(calls.revoke,['fixture-refresh-rotated']);
  await last.restore();
  assert.equal(last.connected,false);
  last.close();
});

test('temporary failures preserve a grant, invalid grants clear it and binding mismatches fail closed',async t=>{
  const {directory,login,calls}=await fixture(t);
  let data;
  const store={read:async()=>data,write:async v=>{data=v;},clear:async()=>{data=null;}};
  const first=new Account(directory,store);
  await login(first);
  first.close();
  const next=new Account(directory,store);
  const correct=data.fingerprint;
  data.fingerprint='0'.repeat(64);
  await assert.rejects(next.restore());
  assert.equal(next.connected,false);
  data.fingerprint=correct;
  await next.restore();
  calls.failure='temporarily_unavailable';
  await assert.rejects(next.token());
  assert.equal(data.refresh,'fixture-refresh');
  calls.failure='invalid_grant';
  await assert.rejects(next.token());
  assert.equal(data,null);
  assert.equal(next.connected,false);
  next.close();
});

test('reauthorization after restart must match the original verified subject', async (t) => {
  const changeClaims = {};
  const { account, directory, login } = await fixture(t, { changeClaims });
  await login(account);
  await account.logout();
  account.close();
  const restarted = new Account(directory);
  t.after(() => restarted.close());
  changeClaims.sub = 'other-subject';
  await assert.rejects(() => login(restarted, { registration: false }), /로그인을 완료하지 못했어/);
  assert.equal(restarted.connected, false);
});

test('a forged ID token cannot save client metadata or connect', async (t) => {
  const { account, directory, calls, login } = await fixture(t, { validSignature: false });
  await assert.rejects(() => login(account), /로그인을 완료하지 못했어/);
  assert.equal(account.connected, false);
  assert.deepEqual(await readdir(directory), ['chatgpt-host.json']);
  assert.deepEqual(calls.revoke, ['fixture-refresh']);
});

test('a mismatched nonce cannot connect even with a valid signature', async (t) => {
  const { account, login } = await fixture(t, { changeClaims: { nonce: 'different' } });
  await assert.rejects(() => login(account), /로그인을 완료하지 못했어/);
  assert.equal(account.connected, false);
});

test('close cancels a pending callback and prevents requests after closing', async (t) => {
  const { account, calls } = await fixture(t);
  const started = Promise.withResolvers();
  const login = account.login(started.resolve);
  const url = new URL(await started.promise);
  account.close();
  await assert.rejects(login, /취소됐어/);
  await assert.rejects(() => localFetch(url.searchParams.get('redirect_uri')));
  assert.equal(calls.exchange, 0);
  await assert.rejects(() => account.login(() => {}), /시작할 수 없어/);
});

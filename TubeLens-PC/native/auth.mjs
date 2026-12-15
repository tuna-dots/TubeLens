// SPDX-License-Identifier: GPL-3.0-only
import { spawnSync } from 'node:child_process';
import {
  closeSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync,
  readSync, realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify } from 'node:crypto';
import { mkdir, link, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const ISSUER = 'https://auth.openai.com';
const AUTHORIZE = `${ISSUER}/api/accounts/authorize`;
const TOKEN = `${ISSUER}/api/accounts/oauth/token`;
const JWKS = `${ISSUER}/.well-known/jwks.json`;
const DISCOVERY = `${ISSUER}/.well-known/openid-configuration`;
const RESOURCE = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const INITIAL_CLIENT = 'dynamic_agent_client';
const CALLBACK_PATH = '/auth/callback';
const LOOPBACK = '127.0.0.1';
const INVALID_GRANT = Symbol('invalid_grant');
const CANCELLED = Symbol('cancelled');
const NO_PERMISSION = Symbol('no_permission');

const randomSecret = () => randomBytes(32).toString('base64url');
const isClientId = (value) => typeof value === 'string' && /^[A-Za-z0-9._~-]{1,256}$/u.test(value)
  && value !== INITIAL_CLIENT;

async function readMetadata(file, field, valid) {
  const record = await readFile(file, 'utf8').then(JSON.parse).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (record === null) return null;
  if (!valid(record[field])) throw new Error('Invalid registration metadata');
  return record[field];
}

// Publish complete metadata in one filesystem operation, without replacing another host's record.
async function createMetadata(file, field, value, valid, extra = {}) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify({ [field]: value, ...extra }), { mode: 0o600, flag: 'wx' });
  try {
    await link(temporary, file);
    return value;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return await readMetadata(file, field, valid);
  } finally {
    await unlink(temporary);
  }
}

async function request(url, signal, form) {
  return fetch(url, {
    method: form ? 'POST' : 'GET',
    body: form && new URLSearchParams(form),
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
}

async function tokenGrant(form, signal) {
  const response = await request(TOKEN, signal, { ...form, resource: RESOURCE });
  const body = await response.json();
  if (!response.ok) {
    if (body?.error === 'invalid_grant') throw INVALID_GRANT;
    throw new Error('Token exchange failed');
  }
  return body;
}

function decodePart(part) {
  if (!/^[A-Za-z0-9_-]+$/u.test(part)) throw new Error('Invalid ID token');
  const decoded = Buffer.from(part, 'base64url');
  if (decoded.toString('base64url') !== part) throw new Error('Invalid ID token');
  return decoded;
}

async function verifiedSubject(token, clientId, nonce, signal) {
  if (typeof token !== 'string' || token.length > 32_768) throw new Error('Invalid ID token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid ID token');
  const [header, payload, signature] = parts.map(decodePart);
  const { alg, kid, crit } = JSON.parse(header);
  if (alg !== 'RS256' || typeof kid !== 'string' || !kid || crit !== undefined) {
    throw new Error('Unsupported ID token');
  }

  const response = await request(JWKS, signal);
  if (!response.ok) throw new Error('ID token keys unavailable');
  const { keys } = await response.json();
  const matching = keys.filter((key) => key.kid === kid && key.kty === 'RSA'
    && (!key.alg || key.alg === alg) && (!key.use || key.use === 'sig'));
  if (matching.length !== 1) throw new Error('Unrecognized ID token key');
  const key = createPublicKey({ key: matching[0], format: 'jwk' });
  if (!verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`, 'ascii'), key, signature)) {
    throw new Error('Invalid ID token signature');
  }

  const claims = JSON.parse(payload);
  const now = Date.now() / 1_000;
  const audiences = typeof claims.aud === 'string' ? [claims.aud] : claims.aud;
  if (claims.iss !== ISSUER || !Array.isArray(audiences) || !audiences.includes(clientId)
    || (audiences.length > 1 && claims.azp !== clientId)
    || (claims.azp !== undefined && claims.azp !== clientId)
    || !Number.isFinite(claims.exp) || claims.exp <= now
    || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now))
    || claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub) {
    throw new Error('Invalid ID token claims');
  }
  return claims.sub;
}

function sessionFromGrant(grant, clientId, previous) {
  const scope = grant.scope ?? previous?.scope;
  const permissions = typeof scope === 'string' ? scope.split(/\s+/u) : [];
  const refresh = grant.refresh_token ?? previous?.refresh;
  if (typeof grant.access_token !== 'string' || !grant.access_token
    || typeof refresh !== 'string' || !refresh || grant.token_type?.toLowerCase() !== 'bearer'
    || !Number.isFinite(grant.expires_in) || grant.expires_in <= 0) {
    throw new Error('Invalid access credentials');
  }
  return {
    clientId, scope, refresh, access: grant.access_token, expires: Date.now() + grant.expires_in * 1_000,
    authorized: permissions.includes('chatgpt.tokens.use.direct') && permissions.includes('resource.invoke'),
  };
}

function reply(response, status, message, afterWrite) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    Connection: 'close',
  });
  response.end(message, afterWrite);
}

async function receiveAuthorization(clientId, hostId, openUrl, parentSignal) {
  const state = randomSecret();
  const nonce = randomSecret();
  const verifier = randomSecret();
  const signal = AbortSignal.any([parentSignal, AbortSignal.timeout(5 * 60_000)]);
  const { promise, resolve, reject } = Promise.withResolvers();
  promise.catch(() => {});
  let redirectUri;
  let consumed = false;
  const server = createServer({ requestTimeout: 5_000, headersTimeout: 5_000 }, (req, response) => {
    if (!redirectUri || typeof req.url !== 'string' || !req.url.startsWith('/')) {
      reply(response, 400, '로그인 요청을 확인할 수 없습니다.');
      return;
    }
    const target = new URL(redirectUri);
    const url = URL.parse(req.url, target);
    if (req.method !== 'GET' || req.headers.host !== target.host || url?.origin !== target.origin
      || url?.pathname !== CALLBACK_PATH || consumed) {
      reply(response, 404, '이 페이지를 찾을 수 없습니다.');
      return;
    }
    const query = url.searchParams;
    const returnedState = query.get('state');
    if (typeof returnedState !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(returnedState)
      || !timingSafeEqual(Buffer.from(returnedState), Buffer.from(state))
      || ['state', 'code', 'client_id', 'error'].some((name) => query.getAll(name).length > 1)) {
      reply(response, 400, '로그인 요청을 확인할 수 없습니다.');
      return;
    }
    consumed = true;
    const returnedClient = query.get('client_id');
    const code = query.get('code');
    const matchingClient = clientId === INITIAL_CLIENT
      ? isClientId(returnedClient)
      : returnedClient === null || returnedClient === clientId;
    if (query.has('error') || !code || !matchingClient) {
      reply(response, 400, '로그인이 완료되지 않았습니다. TubeLens에서 다시 시도해 주세요.');
      reject(query.get('error') === 'access_denied' ? CANCELLED : new Error('Invalid callback'));
      return;
    }
    // Let the loopback response flush before closing the temporary listener.
    // A browser can still disconnect after returning a valid authorization code.
    const finish = () => resolve({ code, clientId: returnedClient ?? clientId, nonce, verifier, redirectUri });
    response.once('close', finish);
    reply(response, 200, '로그인 응답을 받았습니다. 이 탭을 닫고 TubeLens에서 연결 상태를 확인해 주세요.', finish);
  });

  const abort = () => {
    server.close();
    server.closeAllConnections();
    reject(CANCELLED);
  };
  signal.addEventListener('abort', abort, { once: true });
  server.on('error', reject);
  try {
    signal.throwIfAborted();
    await new Promise((ready, failed) => {
      server.once('error', failed);
      server.listen(0, LOOPBACK, () => {
        server.removeListener('error', failed);
        ready();
      });
    });
    signal.throwIfAborted();
    redirectUri = `http://${LOOPBACK}:${server.address().port}${CALLBACK_PATH}`;
    const url = new URL(AUTHORIZE);
    url.search = new URLSearchParams({
      client_id: clientId, ext_agent_host_id: hostId, response_type: 'code', redirect_uri: redirectUri,
      resource: RESOURCE, scope: SCOPE, state, nonce, code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    if (clientId === INITIAL_CLIENT) url.searchParams.set('agent_name_hint', 'TubeLens');
    openUrl(url.href);
    return await promise;
  } finally {
    signal.removeEventListener('abort', abort);
    server.close();
  }
}

async function revoke(session, signal) {
  signal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  for (const backoff of [0, 350, 1_000]) {
    try {
      if (backoff) await delay(backoff, undefined, { signal });
      const discovery = await request(DISCOVERY, signal);
      if (!discovery.ok) {
        if (discovery.status >= 500) continue;
        return false;
      }
      const { issuer, revocation_endpoint: revocationEndpoint } = await discovery.json();
      const endpoint = new URL(revocationEndpoint);
      if (issuer !== ISSUER || endpoint.origin !== ISSUER || endpoint.username || endpoint.password
        || endpoint.hash || endpoint.search) return false;
      const response = await request(endpoint, signal, {
        token: session.refresh, token_type_hint: 'refresh_token', client_id: session.clientId,
      });
      if (response.status === 200) return true;
      if (response.status < 500) return false;
    } catch {
      if (signal.aborted) return false;
    }
  }
  return false;
}

export class Account {
  #directory;
  #local = new AbortController();
  #attempt;
  #session;
  #subject;
  #refreshing;
  #signingOut;
  #store;
  #binding;
  #restoring;

  constructor(directory, store) {
    this.#directory = directory;
    this.#store = store;
  }

  async #persist(session) {
    if (!this.#store) return;
    const { clientId, refresh, scope } = session;
    await this.#store.write({ version: 1, ...this.#binding, clientId, refresh, scope });
  }

  async #savedSession() {
    const record = await this.#store.read();
    if (!record) return;
    const { version, hostId, fingerprint, clientId, refresh, scope } = record;
    if (version !== 1 || !isClientId(clientId) || typeof refresh !== 'string' || !refresh ||
        typeof scope !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint) ||
        typeof hostId !== 'string' || !hostId.startsWith('urn:uuid:')) throw new Error('Invalid session');
    const client = join(this.#directory, 'chatgpt-client.json');
    const host = join(this.#directory, 'chatgpt-host.json');
    if (!await readMetadata(client, 'client_id', v => v === clientId) ||
        !await readMetadata(client, 'subject_hash', v => v === fingerprint) ||
        !await readMetadata(host, 'ext_agent_host_id', v => v === hostId)) throw new Error('Registration mismatch');
    const permissions = scope.split(/\s+/u);
    if (!permissions.includes('chatgpt.tokens.use.direct') || !permissions.includes('resource.invoke')) {
      throw new Error('Missing permission');
    }
    this.#binding = { hostId, fingerprint };
    // No access token is stored. token() must obtain a fresh one before use.
    return { clientId, refresh, scope, authorized: true, expires: 0 };
  }

  async restore() {
    if (!this.#store || this.connected || this.#attempt || this.#signingOut || this.#local.signal.aborted) return;
    if (!this.#restoring) {
      this.#restoring = this.#savedSession().then(session => {
        if (!this.#local.signal.aborted && !this.#signingOut) this.#session = session;
      }).finally(() => { this.#restoring = undefined; });
    }
    await this.#restoring;
  }

  // Stable subject binding only, never the access or refresh token.
  get protectionIdentity() { return this.#binding?.fingerprint; }

  get connected() {
    return this.#session?.authorized === true;
  }

  async login(openUrl) {
    if (this.#local.signal.aborted || this.#signingOut || this.#attempt || this.#restoring) {
      throw new Error('지금은 ChatGPT 로그인을 시작할 수 없어.');
    }
    if (this.connected) return;
    const attempt = new AbortController();
    this.#attempt = attempt;
    const signal = AbortSignal.any([attempt.signal, this.#local.signal]);
    try {
      await mkdir(this.#directory, { recursive: true, mode: 0o700 });
      const hostFile = join(this.#directory, 'chatgpt-host.json');
      const clientFile = join(this.#directory, 'chatgpt-client.json');
      const isHostId = (value) => typeof value === 'string'
        && /^urn:uuid:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value);
      const hostId = await readMetadata(hostFile, 'ext_agent_host_id', isHostId)
        ?? await createMetadata(hostFile, 'ext_agent_host_id', `urn:uuid:${randomUUID()}`, isHostId);
      let clientId = await readMetadata(clientFile, 'client_id', isClientId) ?? INITIAL_CLIENT;
      for (let count = 0; count < 2; count += 1) {
        const callback = await receiveAuthorization(clientId, hostId, openUrl, signal);
        clientId = callback.clientId;
        let grant;
        try {
          grant = await tokenGrant({
            grant_type: 'authorization_code', client_id: clientId, code: callback.code,
            code_verifier: callback.verifier, redirect_uri: callback.redirectUri,
          }, signal);
        } catch (error) {
          if (error === INVALID_GRANT && count === 0) continue;
          throw error;
        }
        const session = sessionFromGrant(grant, clientId);
        try {
          const subject = await verifiedSubject(grant.id_token, clientId, callback.nonce, signal);
          if (this.#subject && subject !== this.#subject) throw new Error('Unexpected account');
          if (!session.authorized) throw NO_PERMISSION;
          signal.throwIfAborted();
          // Bind subsequent authorizations to the verified account even across browser restarts.
          const fingerprint = createHash('sha256').update(JSON.stringify([hostId, clientId, subject])).digest('hex');
          const retained = await createMetadata(clientFile, 'client_id', clientId, isClientId, { subject_hash: fingerprint });
          if (retained !== clientId) throw new Error('Registration mismatch');
          const bound = await readMetadata(clientFile, 'subject_hash', value => value === fingerprint);
          if (bound !== fingerprint) throw new Error('Unexpected account');
          signal.throwIfAborted();
          this.#binding = { hostId, fingerprint };
          await this.#persist(session);
          signal.throwIfAborted();
          this.#subject = subject;
          this.#session = session;
          return;
        } catch (error) {
          if (!this.#local.signal.aborted) await revoke(session, this.#local.signal);
          throw error;
        }
      }
    } catch (error) {
      if (error === CANCELLED || signal.aborted) throw new Error('ChatGPT 로그인이 취소됐어.');
      if (error === NO_PERMISSION) throw new Error('ChatGPT 플랜 사용 권한을 허용해 줘.');
      throw new Error('ChatGPT 로그인을 완료하지 못했어.');
    } finally {
      this.#attempt = undefined;
    }
  }

  async token() {
    const session = this.#session;
    if (this.#signingOut || !session?.authorized) throw new Error('먼저 ChatGPT에 연결해 줘.');
    if (session.expires - Date.now() > 60_000) return session.access;
    if (!this.#refreshing) {
      this.#refreshing = this.#refresh(session).finally(() => { this.#refreshing = undefined; });
    }
    await this.#refreshing;
    if (this.#signingOut || !this.connected) throw new Error('ChatGPT에 다시 연결해 줘.');
    return this.#session.access;
  }

  async #refresh(session) {
    try {
      const grant = await tokenGrant({
        grant_type: 'refresh_token', client_id: session.clientId, refresh_token: session.refresh,
      }, this.#local.signal);
      this.#local.signal.throwIfAborted();
      const next = sessionFromGrant(grant, session.clientId, session);
      if (!next.authorized) throw INVALID_GRANT;
      this.#session = next;
      if (!this.#signingOut) await this.#persist(next);
    } catch (error) {
      if (error === INVALID_GRANT) {
        this.#session = undefined;
        await this.#store?.clear();
      }
      throw new Error('ChatGPT 세션을 갱신하지 못했어.');
    }
  }

  async logout() {
    if (this.#signingOut) return this.#signingOut;
    this.#attempt?.abort();
    this.#signingOut = this.#logout().finally(() => { this.#signingOut = undefined; });
    return this.#signingOut;
  }

  async #logout() {
    // Revoke the latest refresh token if a refresh was already in flight.
    await this.#restoring?.catch(() => {});
    await this.#refreshing?.catch(() => {});
    let session = this.#session;
    this.#session = undefined;
    if (this.#store) {
      try {
        session ??= await this.#savedSession();
      } finally {
        await this.#store.clear();
      }
    }
    if (session && !await revoke(session, this.#local.signal)) {
      throw new Error('이 기기에서 로그아웃했어. ChatGPT 설정에서 앱 연결이 해제됐는지 확인해 줘.');
    }
  }

  close() {
    this.#local.abort();
    this.#session = undefined;
    this.#subject = undefined;
  }
}

const SESSION_LIMIT = 128 * 1024;
const CIPHERTEXT_LIMIT = SESSION_LIMIT + 4096;
const PROFILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
export const isSessionProfile = profile =>
  typeof profile === 'string' && profile.length === 36 && PROFILE_ID.test(profile);

function localWindowsPath(value) {
  if (typeof value !== 'string' || !/^[a-z]:\\/iu.test(value)
    || /[<>:"|?*\x00-\x1f]/u.test(value.slice(2))
    || value.slice(3).split(/[\\/]/u).some(part => /[ .]$/u.test(part))) {
    throw new Error('Unsafe session storage path');
  }
  return win32.resolve(value);
}

function fileStatus(file) {
  try {
    return lstatSync(file, { bigint: true });
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function safeSessionDirectory(directory, create) {
  if (process.platform !== 'win32') throw new Error('Windows session storage is unavailable');
  let existing = directory;
  while (!fileStatus(existing)) {
    const parent = win32.dirname(existing);
    if (parent === existing) throw new Error('Session storage drive is unavailable');
    existing = parent;
  }
  if (!fileStatus(existing)?.isDirectory()
    || realpathSync.native(existing).toLowerCase() !== existing.toLowerCase()) {
    throw new Error('Unsafe session storage directory');
  }
  if (existing === directory) return true;
  if (!create) return false;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return safeSessionDirectory(directory, false);
}

function safeSessionFile(file) {
  const status = fileStatus(file);
  if (status && (!status.isFile() || status.nlink !== 1n)) throw new Error('Unsafe session file');
  return status;
}

function transformSession(operation, entropy, payload) {
  const windows = localWindowsPath(process.env.SystemRoot);
  const executable = win32.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$PSModuleAutoLoadingPreference = 'None'",
    'try {',
    "  [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a')",
    '  $inputStream = [Console]::OpenStandardInput()',
    '  $buffer = [IO.MemoryStream]::new()',
    '  $inputStream.CopyTo($buffer)',
    '  $bytes = $buffer.ToArray()',
    '  [byte[]]$entropy = $bytes[0..31]',
    '  [byte[]]$payload = $bytes[32..($bytes.Length - 1)]',
    '  $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser',
    '  $result = [Security.Cryptography.ProtectedData]::' + operation + '($payload, $entropy, $scope)',
    '  [Console]::OpenStandardOutput().Write($result, 0, $result.Length)',
    '} catch { exit 1 }',
  ].join('\n');
  const input = Buffer.concat([entropy, payload]);
  try {
    const result = spawnSync(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      env: { SystemRoot: windows },
      cwd: windows,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      input,
      timeout: 10_000,
      maxBuffer: CIPHERTEXT_LIMIT,
    });
    if (result.error || result.status !== 0 || !result.stdout?.length) {
      result.stdout?.fill(0);
      throw new Error('Windows session encryption failed');
    }
    return result.stdout;
  } finally {
    input.fill(0);
  }
}

export class WindowsSessionStore {
  #directory;
  #file;
  #entropy;

  constructor(directory, profile) {
    if (!isSessionProfile(profile)) {
      throw new Error('Invalid session profile');
    }
    this.#directory = localWindowsPath(directory);
    this.#file = win32.join(this.#directory, 'session-' + profile + '.dpapi');
    this.#entropy = createHash('sha256').update('TubeLens session v1\0' + profile).digest();
  }

  async read() {
    try {
      if (!safeSessionDirectory(this.#directory, false)) return null;
      const status = safeSessionFile(this.#file);
      if (!status) return null;
      if (status.size === 0n || status.size > BigInt(CIPHERTEXT_LIMIT)) throw new Error('Invalid ciphertext size');
      const ciphertext = Buffer.alloc(Number(status.size) + 1);
      const handle = openSync(this.#file, 'r');
      try {
        const opened = fstatSync(handle, { bigint: true });
        if (!opened.isFile() || opened.nlink !== 1n || opened.dev !== status.dev || opened.ino !== status.ino
          || readSync(handle, ciphertext) !== Number(status.size)) {
          throw new Error('Session file changed');
        }
      } finally {
        closeSync(handle);
      }
      const plaintext = transformSession('Unprotect', this.#entropy, ciphertext.subarray(0, -1));
      try {
        if (plaintext.length > SESSION_LIMIT) throw new Error('Invalid session size');
        const record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
        if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Invalid session record');
        return record;
      } finally {
        plaintext.fill(0);
      }
    } catch {
      throw new Error('Could not read Windows session');
    }
  }

  async write(record) {
    try {
      const json = JSON.stringify(record);
      if (!json?.startsWith('{') || Buffer.byteLength(json) > SESSION_LIMIT) throw new Error('Invalid session record');
      if (!safeSessionDirectory(this.#directory, true)) throw new Error('Session storage directory is unavailable');
      safeSessionFile(this.#file);
      const plaintext = Buffer.from(json);
      let ciphertext;
      try {
        ciphertext = transformSession('Protect', this.#entropy, plaintext);
      } finally {
        plaintext.fill(0);
      }
      const temporary = this.#file + '.' + randomUUID() + '.tmp';
      const handle = openSync(temporary, 'wx', 0o600);
      let published = false;
      try {
        try {
          writeFileSync(handle, ciphertext);
          fsyncSync(handle);
        } finally {
          closeSync(handle);
        }
        renameSync(temporary, this.#file);
        published = true;
      } finally {
        if (!published) unlinkSync(temporary);
      }
    } catch {
      throw new Error('Could not write Windows session');
    }
  }

  async clear() {
    try {
      if (safeSessionDirectory(this.#directory, false) && safeSessionFile(this.#file)) unlinkSync(this.#file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error('Could not clear Windows session');
    }
  }
}


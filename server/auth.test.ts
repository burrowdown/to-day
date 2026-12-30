import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../api/index.ts';
import { createSessionToken } from './auth.ts';

const DAY = 24 * 60 * 60 * 1000;
const realFetch = globalThis.fetch;
const github = vi.fn<typeof fetch>();
let server: Server;
let base: string;

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

beforeEach(() => {
  vi.stubEnv('GITHUB_CLIENT_ID', 'client-id');
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'client-secret');
  vi.stubEnv('GITHUB_ALLOWED_USER_ID', '42');
  vi.stubEnv('SESSION_SECRET', 'test-secret');
  vi.stubGlobal('fetch', github);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  github.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function request(path: string, cookie = '', method = 'GET') {
  return realFetch(base + path, { method, headers: { cookie }, redirect: 'manual' });
}

function setCookie(res: globalThis.Response, name: string) {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
}

function githubReturnsUser(id: number) {
  github
    .mockResolvedValueOnce(Response.json({ access_token: 'token' }))
    .mockResolvedValueOnce(Response.json({ id }));
}

describe('session gate', () => {
  const health = (token: string) => request('/api/health', `session=${token}`);

  it('rejects a request with no cookie', async () => {
    const res = await request('/api/health');
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('covers unknown routes and logout', async () => {
    expect((await request('/api/nope')).status).toBe(401);
    expect((await request('/api/auth/logout', '', 'POST')).status).toBe(401);
  });

  it('accepts a valid session', async () => {
    const res = await health(createSessionToken('42', Date.now()));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects a session older than 90 days', async () => {
    expect((await health(createSessionToken('42', Date.now() - 89 * DAY))).status).toBe(200);
    expect((await health(createSessionToken('42', Date.now() - 91 * DAY))).status).toBe(401);
  });

  it('rejects a tampered expiry', async () => {
    const [id, expires, signature] = createSessionToken('42', Date.now()).split('.');
    expect((await health(`${id}.${Number(expires) + DAY}.${signature}`)).status).toBe(401);
  });

  it('rejects a session signed with another secret', async () => {
    const token = createSessionToken('42', Date.now());
    vi.stubEnv('SESSION_SECRET', 'rotated');
    expect((await health(token)).status).toBe(401);
  });

  it('rejects a correctly signed session for another user', async () => {
    expect((await health(createSessionToken('43', Date.now()))).status).toBe(401);
  });

  it('fails closed when the secret is not set', async () => {
    const token = createSessionToken('42', Date.now());
    vi.stubEnv('SESSION_SECRET', '');
    expect((await health(token)).status).toBe(500);
  });
});

describe('login', () => {
  it('redirects to GitHub with the state it stored in the cookie', async () => {
    const res = await request('/api/auth/login');
    const location = new URL(res.headers.get('location')!);
    const cookie = setCookie(res, 'oauth_state')!;

    expect(res.status).toBe(302);
    expect(location.origin + location.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('client-id');
    expect(cookie).toContain(`oauth_state=${location.searchParams.get('state')};`);
    expect(cookie).toMatch(/HttpOnly/);
  });
});

describe('callback', () => {
  const callback = (query: string, state = 'abc') =>
    request(`/api/auth/callback?${query}`, `oauth_state=${state}`);

  function expectFailure(res: globalThis.Response) {
    expect(res.headers.get('location')).toBe('/?signin=failed');
    expect(setCookie(res, 'session')).toBeUndefined();
  }

  it('signs in the allowed user with a session the gate accepts', async () => {
    githubReturnsUser(42);
    const res = await callback('code=x&state=abc');
    const cookie = setCookie(res, 'session')!;

    expect(res.headers.get('location')).toBe('/');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toContain(`Max-Age=${(90 * DAY) / 1000}`);
    expect(setCookie(res, 'oauth_state')).toMatch(/^oauth_state=;/);
    expect((await request('/api/health', cookie.split(';')[0])).status).toBe(200);
  });

  it('rejects any other GitHub user', async () => {
    githubReturnsUser(43);
    expectFailure(await callback('code=x&state=abc'));
  });

  it('rejects a mismatched state without contacting GitHub', async () => {
    expectFailure(await callback('code=x&state=wrong'));
    expect(github).not.toHaveBeenCalled();
  });

  it('rejects a missing state, even when the cookie is missing too', async () => {
    expectFailure(await request('/api/auth/callback?code=x'));
    expectFailure(await request('/api/auth/callback?code=x&state='));
    expect(github).not.toHaveBeenCalled();
  });

  it('handles a cancelled authorization', async () => {
    expectFailure(await callback('error=access_denied&state=abc'));
    expect(github).not.toHaveBeenCalled();
  });

  it('handles GitHub rejecting the code', async () => {
    github.mockResolvedValueOnce(Response.json({ error: 'bad_verification_code' }));
    expectFailure(await callback('code=x&state=abc'));
  });
});

describe('logout', () => {
  it('clears the session cookie', async () => {
    const session = `session=${createSessionToken('42', Date.now())}`;
    const res = await request('/api/auth/logout', session, 'POST');
    expect(res.status).toBe(204);
    expect(setCookie(res, 'session')).toMatch(/^session=;.*Expires=Thu, 01 Jan 1970/);
  });
});

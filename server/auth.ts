import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';

const SESSION_COOKIE = 'session';
const STATE_COOKIE = 'oauth_state';
const SESSION_MS = 90 * 24 * 60 * 60 * 1000;
const STATE_MS = 10 * 60 * 1000;
const GITHUB_TIMEOUT_MS = 10_000;

const sessionCookie: CookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
const stateCookie: CookieOptions = { ...sessionCookie, path: '/api/auth' };

// Read per request and throw when blank, so a missing variable is a 500 rather
// than a session signed with an empty key or an allowlist that matches nothing.
function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readCookie(req: Request, name: string): string | undefined {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const eq = pair.indexOf('=');
    if (eq !== -1 && pair.slice(0, eq).trim() === name) return pair.slice(eq + 1).trim();
  }
  return undefined;
}

function sign(payload: string): string {
  return createHmac('sha256', env('SESSION_SECRET')).update(payload).digest('hex');
}

/** Token format: `<github user id>.<expiry in epoch ms>.<hmac of the first two>` */
export function createSessionToken(userId: string, now: number): string {
  const payload = `${userId}.${now + SESSION_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function isValidSession(token: string | undefined, now: number): boolean {
  const allowedUserId = env('GITHUB_ALLOWED_USER_ID');
  const [userId, expires, signature, ...rest] = (token ?? '').split('.');
  if (!userId || !expires || !signature || rest.length > 0) return false;
  if (!safeEqual(signature, sign(`${userId}.${expires}`))) return false;
  // Checked here as well as at login, so changing the allowed ID ends old sessions.
  return userId === allowedUserId && Number(expires) > now;
}

async function fetchGitHubUserId(code: string): Promise<string> {
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env('GITHUB_CLIENT_ID'),
      client_secret: env('GITHUB_CLIENT_SECRET'),
      code,
    }),
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });
  // GitHub reports a bad code or secret as a 200 with an `error` field.
  const token = (await tokenResponse.json()) as { access_token?: unknown; error?: unknown };
  if (typeof token.access_token !== 'string') {
    throw new Error(`GitHub token exchange failed: ${String(token.error ?? tokenResponse.status)}`);
  }

  const userResponse = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.access_token}`,
    },
    signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
  });
  const user = (await userResponse.json()) as { id?: unknown };
  if (!userResponse.ok || typeof user.id !== 'number') {
    throw new Error(`GitHub user lookup failed: ${userResponse.status}`);
  }
  return String(user.id);
}

export const login: RequestHandler = (_req, res) => {
  const state = randomBytes(32).toString('hex');
  res.cookie(STATE_COOKIE, state, { ...stateCookie, maxAge: STATE_MS });

  // No scope: the public profile is enough to read the user ID. No redirect_uri
  // either, so GitHub uses the one callback registered on the OAuth app.
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', env('GITHUB_CLIENT_ID'));
  url.searchParams.set('state', state);
  url.searchParams.set('allow_signup', 'false');
  res.redirect(url.toString());
};

// The browser navigates here, so failures go back to the sign-in screen instead
// of leaving a page of JSON on the phone. The reason is only logged.
function failSignIn(res: Response, reason: unknown): void {
  console.error('sign-in failed:', reason);
  res.redirect('/?signin=failed');
}

export const callback: RequestHandler = async (req, res) => {
  const expectedState = readCookie(req, STATE_COOKIE);
  res.clearCookie(STATE_COOKIE, stateCookie);

  const { state, code } = req.query;
  if (!expectedState || typeof state !== 'string' || !safeEqual(state, expectedState)) {
    return failSignIn(res, 'state mismatch');
  }
  if (typeof code !== 'string' || !code) return failSignIn(res, 'no code returned');

  let userId: string;
  try {
    userId = await fetchGitHubUserId(code);
  } catch (err) {
    return failSignIn(res, err);
  }
  if (userId !== env('GITHUB_ALLOWED_USER_ID')) return failSignIn(res, 'user not allowed');

  res.cookie(SESSION_COOKIE, createSessionToken(userId, Date.now()), {
    ...sessionCookie,
    maxAge: SESSION_MS,
  });
  res.redirect('/');
};

export const logout: RequestHandler = (_req, res) => {
  res.clearCookie(SESSION_COOKIE, sessionCookie);
  res.status(204).end();
};

export const requireSession: RequestHandler = (req, res, next) => {
  if (!isValidSession(readCookie(req, SESSION_COOKIE), Date.now())) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  next();
};

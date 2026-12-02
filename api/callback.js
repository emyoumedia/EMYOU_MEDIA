// api/callback.js — step 2 of the CMS login: GitHub redirects here with a
// one-time code; we verify `state`, swap the code for a token and hand it to
// the CMS window. The client secret never leaves the server.
import { randomBytes } from 'node:crypto';
import { siteOrigin } from '../lib/http.js';
import { STATE_COOKIE, readCookie, safeEqual, stateCookie, allowedUsers, callbackPage } from '../lib/oauth.js';

function send(res, status, content) {
  const nonce = randomBytes(16).toString('base64');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`);
  res.setHeader('Set-Cookie', stateCookie('', 0)); // state is single-use
  return res.status(status === 'success' ? 200 : 400).send(callbackPage({ status, content, nonce }));
}

export default async function handler(req, res) {
  const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = process.env;
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    return send(res, 'error', { message: 'CMS login is not configured' });
  }

  const url = new URL(req.url, siteOrigin(req));
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (!code || !safeEqual(state, readCookie(req, STATE_COOKIE))) {
    return send(res, 'error', { message: 'Invalid or expired login attempt. Please try again.' });
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${siteOrigin(req)}/api/callback`,
      }),
    });
    const tokenJson = await tokenRes.json();
    if (!tokenJson.access_token) {
      console.error('[api/callback] token exchange failed:', tokenJson.error);
      return send(res, 'error', { message: 'GitHub login failed' });
    }

    // Optional extra gate: only listed GitHub users may use the CMS.
    const allow = allowedUsers();
    if (allow.length) {
      const userRes = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'emyou-cms' },
      });
      const user = await userRes.json();
      if (!user.login || !allow.includes(user.login.toLowerCase())) {
        console.warn('[api/callback] refused CMS login for', user.login);
        return send(res, 'error', { message: 'This GitHub account is not allowed to use the CMS.' });
      }
    }

    return send(res, 'success', { token: tokenJson.access_token, provider: 'github' });
  } catch (err) {
    console.error('[api/callback] unexpected error:', err);
    return send(res, 'error', { message: 'GitHub login failed' });
  }
}

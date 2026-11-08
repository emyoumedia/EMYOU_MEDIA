// lib/oauth.js
// ─────────────────────────────────────────────────────────────────────────────
// Helpers for the CMS login flow (GitHub OAuth for Decap CMS).
//
//  /admin  → popup opens /api/auth → GitHub login → /api/callback
//          → callback page hands the GitHub token back to /admin via postMessage
//
// Security measures:
//  • `state` parameter stored in an HttpOnly cookie and compared in constant
//    time on callback → blocks login-CSRF / code-injection attacks.
//  • The token is posted ONLY to our own origin (never "*").
//  • Optional CMS_ALLOWED_USERS allow-list: even a GitHub user with repo access
//    is refused unless their login is listed.
//  • GitHub itself enforces that only people with write access to the repo
//    can save content.
// ─────────────────────────────────────────────────────────────────────────────
import { randomBytes, timingSafeEqual } from 'node:crypto';

export const STATE_COOKIE = '__Host-cms_oauth_state';

export const newState = () => randomBytes(32).toString('hex');

export function stateCookie(value, maxAgeSeconds = 600) {
  return `${STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function readCookie(req, name) {
  const raw = req.headers?.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

/** Constant-time string comparison (prevents timing attacks). */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** Comma-separated GitHub logins → lowercase array. Empty = no extra restriction. */
export const allowedUsers = () =>
  (process.env.CMS_ALLOWED_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

/**
 * HTML page that returns the result to the Decap CMS window.
 * Decap's handshake: popup sends "authorizing:github" → CMS echoes it back →
 * popup sends "authorization:github:<status>:<json>".
 */
export function callbackPage({ status, content, nonce }) {
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  // JSON.stringify + escaping "<" makes it impossible to break out of <script>.
  const literal = JSON.stringify(message).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Signing in…</title></head>
<body style="font-family:system-ui,sans-serif;background:#020B4F;color:#fff;display:grid;place-items:center;height:100vh;margin:0">
<p>${status === 'success' ? 'Signed in — you can close this window.' : 'Sign-in failed. Please close this window and try again.'}</p>
<script nonce="${nonce}">
(function () {
  var message = ${literal};
  if (!window.opener) return;
  function onMessage(e) {
    if (e.origin !== window.location.origin) return;   // only talk to our own CMS
    window.removeEventListener('message', onMessage);
    window.opener.postMessage(message, e.origin);
    setTimeout(function () { window.close(); }, 500);
  }
  window.addEventListener('message', onMessage);
  window.opener.postMessage('authorizing:github', window.location.origin);
})();
</script>
</body></html>`;
}

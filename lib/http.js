// lib/http.js
// ─────────────────────────────────────────────────────────────────────────────
// Small helpers shared by the serverless functions in /api.
// ─────────────────────────────────────────────────────────────────────────────

/** First value of a header (Node may give an array for repeated headers). */
export const header = (req, name) => {
  const v = req.headers?.[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v || '';
};

/** Public origin of this deployment, e.g. "https://emyoumedia.com". */
export function siteOrigin(req) {
  // SITE_URL (optional env var) wins so production links never depend on headers.
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const proto = header(req, 'x-forwarded-proto').split(',')[0].trim() || 'https';
  const host = header(req, 'x-forwarded-host') || header(req, 'host');
  return `${proto}://${host}`;
}

/**
 * SECURITY (audit item S-3): only accept form posts made by OUR pages.
 * Browsers always send an Origin header on cross-site POSTs, so another
 * website can no longer use our API (and our Resend quota) as a free mailer.
 * Requests without an Origin header (curl, server-to-server) are allowed
 * through to the other checks — rate limiting still applies to them.
 */
export function isAllowedOrigin(req) {
  const origin = header(req, 'origin');
  if (!origin) return true;
  let originHost;
  try { originHost = new URL(origin).host; } catch { return false; }

  const requestHost = header(req, 'x-forwarded-host') || header(req, 'host');
  if (originHost === requestHost) return true; // same site (prod or preview)

  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  return extra.includes(origin.replace(/\/+$/, ''));
}

/** Best-effort client IP (Vercel sets x-forwarded-for / x-real-ip). */
export function clientIp(req) {
  return (header(req, 'x-forwarded-for').split(',')[0] || header(req, 'x-real-ip') || req.socket?.remoteAddress || 'unknown').trim();
}

/**
 * SECURITY (audit item S-4): simple in-memory rate limiter.
 * NOTE: each serverless instance has its own memory, so this is a speed-bump
 * against scripted spam, not a hard guarantee. For a hard limit add a Vercel
 * Firewall rate-limit rule on /api/send (see docs/SECURITY-AUDIT.md).
 */
export function createRateLimiter({ limit, windowMs }) {
  const hits = new Map();
  return function isLimited(key, now = Date.now()) {
    const recent = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (recent.length >= limit) { hits.set(key, recent); return true; }
    recent.push(now);
    hits.set(key, recent);
    // Keep memory bounded on long-lived instances.
    if (hits.size > 5000) for (const k of hits.keys()) { hits.delete(k); if (hits.size <= 2500) break; }
    return false;
  };
}

/** Parse req.body whether Vercel gave us an object, a string or nothing. */
export function readJsonBody(req) {
  const b = req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b;
  if (typeof b === 'string' || Buffer.isBuffer(b)) {
    try { return JSON.parse(b.toString()); } catch { return null; }
  }
  return null;
}

// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSubmission, renderEmailHtml, buildSubject, headerSafe, escapeHtml } from '../lib/forms.js';
import { createRateLimiter, isAllowedOrigin } from '../lib/http.js';
import handler from '../api/send.js';

const valid = { formType: 'contact', name: 'Asha', email: 'asha@example.com', message: 'Hello' };

test('accepts a normal contact submission', () => {
  const r = validateSubmission(valid);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, { name: 'Asha', email: 'asha@example.com', message: 'Hello' });
});

test('drops fields that are not on the allow-list (S-1)', () => {
  const r = validateSubmission({ ...valid, access_key: 'x', evil: '<script>', subject: 'spam' });
  assert.equal(r.ok, true);
  assert.equal('access_key' in r.data || 'evil' in r.data || 'subject' in r.data, false);
});

test('rejects invalid emails, including header-injection attempts', () => {
  for (const email of ['', 'nope', 'a@b', 'a b@c.com', 'a@b.com\r\nBcc: x@y.com', 'a@b.com,c@d.com', '<a@b.com>']) {
    assert.equal(validateSubmission({ ...valid, email }).ok, false, email);
  }
});

test('requires name + message except for newsletter', () => {
  assert.equal(validateSubmission({ ...valid, name: '' }).ok, false);
  assert.equal(validateSubmission({ formType: 'newsletter', email: 'a@b.co' }).ok, true);
});

test('enforces length limits', () => {
  const r = validateSubmission({ ...valid, message: 'x'.repeat(5001) });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
});

test('rejects non-string values (objects/arrays)', () => {
  assert.equal(validateSubmission({ ...valid, name: { $gt: '' } }).ok, false);
  assert.equal(validateSubmission([valid]).ok, false);
  assert.equal(validateSubmission(null).ok, false);
});

test('unknown formType falls back to contact; prototype keys are not form types', () => {
  assert.equal(validateSubmission({ ...valid, formType: '__proto__' }).type, 'contact');
  assert.equal(validateSubmission({ ...valid, formType: 'constructor' }).type, 'contact');
});

test('career portfolio must be a web address', () => {
  const base = { formType: 'career', name: 'A', email: 'a@b.co', message: 'm', role: 'Sales Executive' };
  assert.equal(validateSubmission({ ...base, portfolio: 'linkedin.com/in/a' }).ok, true);
  assert.equal(validateSubmission({ ...base, portfolio: 'javascript:alert(1)' }).ok, false);
});

test('honeypot is reported as spam (no email sent)', () => {
  assert.equal(validateSubmission({ ...valid, botcheck: 'on' }).spam, true);
});

test('email HTML escapes user input', () => {
  const html = renderEmailHtml('contact', { name: '<img src=x onerror=alert(1)>', email: 'a@b.co' });
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
});

test('subject strips line breaks (header injection)', () => {
  const s = buildSubject('career', { role: 'Editor\r\nBcc: victim@x.com' });
  assert.ok(!/[\r\n]/.test(s));
  assert.equal(headerSafe('a\nb'), 'a b');
  assert.equal(escapeHtml(`"'&`), '&quot;&#39;&amp;');
});

test('rate limiter blocks after the limit and resets after the window', () => {
  const limited = createRateLimiter({ limit: 2, windowMs: 1000 });
  assert.equal(limited('ip', 0), false);
  assert.equal(limited('ip', 1), false);
  assert.equal(limited('ip', 2), true);
  assert.equal(limited('other', 2), false);
  assert.equal(limited('ip', 2000), false);
});

test('origin check: same host allowed, other sites refused, no Origin allowed', () => {
  const req = origin => ({ headers: { host: 'emyoumedia.com', ...(origin ? { origin } : {}) } });
  assert.equal(isAllowedOrigin(req('https://emyoumedia.com')), true);
  assert.equal(isAllowedOrigin(req('https://evil.example')), false);
  assert.equal(isAllowedOrigin(req('null')), false);
  assert.equal(isAllowedOrigin(req()), true);
});

// ── handler-level tests (no network: they stop before Resend is called) ──
function mockRes() {
  const res = { statusCode: 200, headers: {}, body: undefined };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.status = c => { res.statusCode = c; return res; };
  res.json = b => { res.body = b; return res; };
  return res;
}
const call = async req => { const res = mockRes(); await handler({ headers: {}, ...req }, res); return res; };

test('handler: GET → 405', async () => {
  assert.equal((await call({ method: 'GET' })).statusCode, 405);
});

test('handler: cross-site POST → 403', async () => {
  const res = await call({ method: 'POST', headers: { host: 'emyoumedia.com', origin: 'https://evil.example', 'content-type': 'application/json' }, body: valid });
  assert.equal(res.statusCode, 403);
});

test('handler: wrong content type → 415', async () => {
  assert.equal((await call({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).statusCode, 415);
});

test('handler: missing API key → 500 JSON, no crash, no secret leak (B-1)', async () => {
  const saved = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  const res = await call({ method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' }, body: valid });
  if (saved) process.env.RESEND_API_KEY = saved;
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.success, false);
});

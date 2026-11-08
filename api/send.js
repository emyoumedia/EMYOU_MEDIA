// api/send.js — Vercel serverless function for all website forms
// (contact, consultation, careers, newsletter). Sends a notification email
// through Resend. Required env var: RESEND_API_KEY.
// Optional env vars: CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL, ALLOWED_ORIGINS.
//
// Changes from the original version (see docs/SECURITY-AUDIT.md):
//  - S-1  allow-listed fields + length limits (lib/forms.js)
//  - S-2  provider/internal error messages are no longer sent to the browser
//  - S-3  cross-site posts rejected (Origin check)
//  - S-4  per-IP rate limit
//  - B-1  Resend client created lazily: a missing API key used to crash the
//         function at import time and return a non-JSON 500 page.
import { Resend } from 'resend';
import { validateSubmission, buildSubject, renderEmailHtml, headerSafe, MAX_BODY_BYTES } from '../lib/forms.js';
import { isAllowedOrigin, clientIp, createRateLimiter, readJsonBody } from '../lib/http.js';

const TO = process.env.CONTACT_TO_EMAIL || 'marketing@emyoumedia.com';
const FROM = process.env.CONTACT_FROM_EMAIL || 'EmYou Media <noreply@emyoumedia.com>'; // domain must be verified in Resend

// 5 submissions per IP per 10 minutes is plenty for a human.
const isRateLimited = createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 });

let resendClient;
const getResend = () => (resendClient ??= new Resend(process.env.RESEND_API_KEY));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  if (!isAllowedOrigin(req)) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  const contentType = String(req.headers['content-type'] || '');
  if (!contentType.includes('application/json')) {
    return res.status(415).json({ success: false, message: 'Content-Type must be application/json' });
  }

  const body = readJsonBody(req);
  if (!body) return res.status(400).json({ success: false, message: 'Invalid JSON' });
  if (JSON.stringify(body).length > MAX_BODY_BYTES) {
    return res.status(413).json({ success: false, message: 'Submission too large' });
  }

  const result = validateSubmission(body);
  if (!result.ok) return res.status(result.status).json({ success: false, message: result.message });
  if (result.spam) return res.status(200).json({ success: true }); // honeypot — pretend success

  if (isRateLimited(clientIp(req))) {
    res.setHeader('Retry-After', '600');
    return res.status(429).json({ success: false, message: 'Too many submissions. Please try again in a few minutes.' });
  }

  if (!process.env.RESEND_API_KEY) {
    console.error('[api/send] RESEND_API_KEY is not configured');
    return res.status(500).json({ success: false, message: 'Email service is not configured' });
  }

  try {
    const { error } = await getResend().emails.send({
      from: FROM,
      to: [TO],
      replyTo: headerSafe(result.data.email, 254),
      subject: buildSubject(result.type, result.data),
      html: renderEmailHtml(result.type, result.data),
    });
    if (error) {
      // Log the details for us (Vercel → Logs), show a generic message to visitors.
      console.error('[api/send] Resend error:', error);
      return res.status(502).json({ success: false, message: 'Could not send your message right now' });
    }
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[api/send] Unexpected error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
}

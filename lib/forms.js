// lib/forms.js
// ─────────────────────────────────────────────────────────────────────────────
// Pure validation + email rendering for the website forms. No network calls
// here, so every rule is covered by tests/forms.test.js.
//
// SECURITY (audit item S-1): the old handler copied EVERY key from the request
// body into the email. Anyone could POST thousands of arbitrary fields or
// megabytes of text and we would mail it. Now each form type has an explicit
// allow-list of fields with a maximum length; unknown fields are dropped.
// ─────────────────────────────────────────────────────────────────────────────

/** Fields every form may send. `max` = maximum characters accepted. */
const COMMON = {
  name:    { label: 'Name',    max: 100 },
  email:   { label: 'Email',   max: 254 }, // RFC 5321 maximum address length
  phone:   { label: 'Phone',   max: 30 },
  message: { label: 'Message', max: 5000, multiline: true },
};

/** Allow-list per form type. A field that is not listed here is ignored. */
export const FORM_FIELDS = {
  contact: {
    ...COMMON,
    organization: { label: 'Company', max: 150 },
    service:      { label: 'Service', max: 100 },
    budget:       { label: 'Monthly budget', max: 100 },
  },
  consultation: {
    ...COMMON,
    organization: { label: 'Company', max: 150 },
    service:      { label: 'Service', max: 100 },
    budget:       { label: 'Monthly budget', max: 100 },
  },
  career: {
    ...COMMON,
    role:      { label: 'Role', max: 100 },
    portfolio: { label: 'Portfolio / LinkedIn', max: 300, url: true },
  },
  newsletter: {
    email: COMMON.email,
  },
};

export const SUBJECTS = {
  contact: 'New Enquiry — EmYou Media',
  consultation: 'Consultation Request — EmYou Media',
  career: 'Career Application',
  newsletter: 'New Newsletter Subscriber',
};

/** Reject absurdly large bodies before doing any work (bytes of JSON). */
export const MAX_BODY_BYTES = 20_000;

// Practical email check: something@domain.tld, no spaces, no angle brackets,
// no commas/semicolons (those would let one field smuggle extra recipients).
const EMAIL_RX = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

/** HTML-escape a value so user input can never inject markup into the email. */
export const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * One-line clean-up for values used in email HEADERS (subject, reply-to).
 * Strips CR/LF so nobody can inject extra headers ("header injection").
 */
export const headerSafe = (s = '', max = 200) =>
  String(s).replace(/[\r\n\t]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

function isHttpUrl(value) {
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/**
 * Validate a raw request body.
 * @returns {{ ok: true, type: string, data: Record<string,string>, spam?: boolean }
 *         | { ok: false, status: number, message: string }}
 */
export function validateSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, message: 'Invalid request body' };
  }

  // Honeypot: real visitors never tick the hidden "botcheck" box. We answer
  // "success" so bots don't learn they were caught, but we send nothing.
  if (body.botcheck) return { ok: true, spam: true, type: 'spam', data: {} };

  const type = Object.hasOwn(FORM_FIELDS, body.formType) ? body.formType : 'contact';
  const fields = FORM_FIELDS[type];
  const data = {};

  for (const [key, rule] of Object.entries(fields)) {
    const raw = body[key];
    if (raw === undefined || raw === null || raw === '') continue;
    if (typeof raw !== 'string' && typeof raw !== 'number') {
      return { ok: false, status: 400, message: `Invalid value for ${rule.label}` };
    }
    let value = String(raw).trim();
    // Single-line fields must not contain line breaks.
    if (!rule.multiline) value = value.replace(/[\r\n]+/g, ' ');
    if (value.length > rule.max) {
      return { ok: false, status: 400, message: `${rule.label} is too long (max ${rule.max} characters)` };
    }
    if (rule.url && value && !isHttpUrl(value)) {
      return { ok: false, status: 400, message: `${rule.label} must be a valid web address` };
    }
    if (value) data[key] = value;
  }

  if (!data.email || !EMAIL_RX.test(data.email)) {
    return { ok: false, status: 400, message: 'Please enter a valid email address' };
  }
  if (type !== 'newsletter' && (!data.name || !data.message)) {
    return { ok: false, status: 400, message: 'Name and message are required' };
  }

  return { ok: true, type, data };
}

/** Build the subject line (header-safe) for a validated submission. */
export function buildSubject(type, data) {
  if (type === 'career') return headerSafe(`${SUBJECTS.career} — ${data.role || 'General'}`);
  return SUBJECTS[type] || SUBJECTS.contact;
}

/** Render the notification email body. Every value is HTML-escaped. */
export function renderEmailHtml(type, data) {
  const fields = FORM_FIELDS[type];
  const rows = Object.entries(data)
    .map(([key, value]) =>
      `<tr><td style="padding:6px 12px;font-weight:600;vertical-align:top">${escapeHtml(fields[key]?.label || key)}</td>` +
      `<td style="padding:6px 12px;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`)
    .join('');
  return `<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">${rows}</table>`;
}

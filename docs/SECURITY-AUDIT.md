# Security & Bug Audit — EmYou Media website

**Date:** 2026-11-08 · **Branch:** `claude/cms-security-review-9uhipb` · **Scope:** every file in the repository (17 HTML pages, `main.js`, `consent.js`, `audit.js`, `api/send.js`, `vercel.json`, CSS, config).

## How the review was done

1. **Read every source file**: the API, all client JavaScript, the configs, the forms and the inline scripts.
2. **Ran every page in a real browser** (headless Chromium) and collected JavaScript errors, console errors and broken requests.
3. **Parsed every HTML file** to find unclosed or mismatched tags, duplicate IDs and broken internal links.
4. **Ran `npm audit`** on the dependencies. Result: 0 known vulnerabilities.
5. **Wrote 25 automated tests** (`npm test`) for every security fix, so a later change can't quietly undo one.
6. **Re-ran all 18 pages in the browser with the new production security headers** to confirm that nothing broke.

Severity: 🔴 High · 🟠 Medium · 🟡 Low · 🔵 Info/quality

---

## Security findings

| ID | Sev | Where (original) | Problem | Fix |
|----|-----|------------------|---------|-----|
| S-1 | 🔴 | `api/send.js` lines 40–46 | The API copied **every** field from the request into the email. Anyone could post thousands of made-up fields or megabytes of text, and we would email all of it (spam, Resend quota abuse, phishing content arriving from our own domain). | Each form type now has an **allow-list** of fields with maximum lengths (`lib/forms.js`). Unknown fields are dropped and bodies over 20 KB are refused. |
| S-2 | 🟠 | `api/send.js` lines 55–58 | Internal error messages from Resend or Node (`error.message`, `err.message`) were sent back to the visitor's browser. These can reveal configuration details. | Visitors get a generic message. The full details go to Vercel logs (`console.error`). |
| S-3 | 🟠 | `api/send.js` | No origin check. Any website could use our endpoint as a free mail relay. | Cross-site browser posts are refused with 403 (`lib/http.js → isAllowedOrigin`). |
| S-4 | 🟠 | `api/send.js` | No rate limit. A script could send thousands of emails. | Per-IP limit of 5 submissions per 10 minutes. **Also recommended:** a Vercel Firewall rate-limit rule (see "Your action items" below). |
| S-5 | 🟡 | `blog.html` line 185 | A leftover **Web3Forms `access_key`** and two other hidden fields were still in the newsletter form. They were sent to `/api/send` and copied into every email. | Removed. (S-1 now drops unknown fields anyway.) |
| S-6 | 🟠 | Deployment | Vercel published the **whole repository**: `node_modules/`, `package.json`, `README.md` and `patch_all_pages.py` could all be downloaded. `node_modules/` was also committed to git. | Added a build step (`scripts/build.mjs`) that publishes only an allow-list of files to `dist/`. `node_modules/` is no longer tracked in git and is listed in `.gitignore`. |
| S-7 | 🟡 | `index.html` lines 26–28 | Three.js and GSAP loaded from cdnjs **without Subresource Integrity**, so a compromised CDN could run any code on the homepage. | Both libraries are now **self-hosted** from pinned npm versions (`/vendor/…`). The public site no longer loads any third-party script CDN. |
| S-8 | 🟡 | `main.js` line 107 | `emToast()` built HTML with `innerHTML` from its `title` and `msg` arguments. It's safe today, but it would become an XSS hole the first time someone passed server or user text into it. | Rebuilt with `textContent` and DOM nodes. |
| S-9 | 🟠 | `vercel.json` | No **Content-Security-Policy** and no HSTS. CSP is the browser's main defence if a script ever gets injected. | Added a CSP (allow-listing only the domains the site really uses: Google Fonts, GA4, Meta Pixel, the hero video CDN), HSTS, a stricter Permissions-Policy, a separate stricter CSP for `/admin`, and `noindex` for `/admin` and `/api`. |
| S-10 | 🔵 | `robots.txt` | — | `/admin` and `/api/` are now disallowed. |
| S-11 | 🔵 | `contact.html`, `careers.html`, `blog.html` | Keyboard users could tab into the honeypot checkboxes, and password managers could autofill them. | Added `tabindex="-1" autocomplete="off" aria-hidden="true"`. |
| S-12 | 🔵 | `consent.js` | A saved consent value was trusted as-is. | Only exact `true` values count as consent. Anything malformed shows the banner again. |

## Bugs fixed

| ID | Sev | Where (original) | Problem | Fix |
|----|-----|------------------|---------|-----|
| B-1 | 🔴 | `api/send.js` line 4 | `new Resend(process.env.RESEND_API_KEY)` ran when the file loaded. If the key was missing, the function crashed and returned an HTML error page, and the browser showed *"Server returned HTTP 500 (not JSON)"*. | The client is created on first use. A missing key now returns a clear JSON error and a log line. |
| B-2 | 🟠 | `about.html` lines 472, 507 | The LinkedIn links for **Rohith S Moolya** and **Rohit Kumar** had no `https://`, so they opened `emyoumedia.com/www.linkedin.com/...`, which is a 404. | Added `https://`. |
| B-3 | 🟡 | `careers.html` line 95 | An unclosed `<strong>` wrapped the "we're hiring" sentence, which made the HTML invalid. | Replaced with a closed `<span>`. |
| B-4 | 🟡 | `careers.html` inline script | `roleSel.value = …` would crash if the select was missing. | Added a guard. |
| B-5 | 🟡 | `main.js` toast | `dismiss()` could run twice (click plus timer). With animations disabled, toasts were never removed. | Made it run once and added a fallback removal. |
| B-6 | 🟡 | `main.js` `setActiveNav()` | `new URL(null)` threw for a nav link without `href`, and `parent.querySelector(...)` could return `null`. Either one would stop the rest of `main.js`. | Added guards. |
| B-7 | — | — | *Withdrawn: a proposed change to form validation turned out to be unnecessary and was reverted.* | — |
| B-8 | 🟠 | `consent.js` lines 56, 119 | `localStorage` throws in Safari Private Browsing and with strict privacy settings. That broke the cookie banner, so users couldn't accept or reject. | All storage access is wrapped in `try/catch`. |
| B-9 | 🔵 | `audit.js` line 100 | The comment said "max 5 audits" but the code allowed 6. A corrupted stored value could also crash it. | Set the limit to 5 and validate the stored value. |
| B-10 | 🔵 | `consent.js` | Banner buttons had no `type`, and the privacy link pointed at `privacy.html` instead of the clean URL. | Added `type="button"` and changed the link to `/privacy`. |

## Accessibility & quality fixes

| ID | Where | Fix |
|----|-------|-----|
| A-1 | `blog.html` topic filters | They were `<span>`s with click handlers, which keyboard and screen-reader users can't operate. They are now real `<button>`s with `aria-pressed` and a visible focus ring. The look is unchanged. |
| A-2 | Toasts | Added `role="alert"` / `role="status"` so screen readers announce them. |

---

## Your action items (things I can't do from the code)

1. **Vercel → Settings → Environment Variables:** confirm `RESEND_API_KEY` is set for Production and Preview. To use the CMS, also add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `CMS_ALLOWED_USERS` (see `docs/CMS-GUIDE.md`).
2. **Vercel → Firewall → Rate limiting:** add a rule for `/api/send`, for example 10 requests per minute per IP. The in-code limiter is per server instance, so it can't be a hard guarantee.
3. **Web3Forms:** the old access key `692ea3e7-…` was public in `blog.html`. If you no longer use Web3Forms, delete that form in your Web3Forms dashboard.
4. **GitHub → Settings → Branches:** protect `main`. Require a pull request and the "CI" check to pass before merging.
5. **Resend:** make sure `emyoumedia.com` is verified, with SPF, DKIM and DMARC records, so the notification emails don't land in spam.

## Recommended next improvements (not done, to avoid changing the design)

| Priority | Item | Why |
|----------|------|-----|
| High | **Compress the team photos.** `images/*.png` are 1.7–2.1 MB each (7.5 MB total), and `logo.png` is 390 KB. Converting them to ~400px WebP would make each one about 30–60 KB. | Speed. These dominate the load time of the About page on mobile, and page speed affects Google ranking. |
| Medium | Move the inline `<script>` blocks and `onclick=` handlers into `.js` files, then drop `'unsafe-inline'` from `script-src` in the CSP. | This would make the CSP fully effective against injected scripts. |
| Medium | Self-host the 12 Unsplash images. | Unsplash can rate-limit hotlinking, and it adds a third-party request. |
| Low | Replace `patch_all_pages.py` (a one-time tool that has already run) or move it to `scripts/`. | Tidiness. It is no longer deployed. |
| Low | Add a real newsletter list, such as a Resend Audience. | Today a signup only emails you. Nobody is stored or emailed later. |

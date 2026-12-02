# Changelog

All notable changes to the EmYou Media website. Item IDs (S-1, B-2 …) refer to
[`docs/SECURITY-AUDIT.md`](docs/SECURITY-AUDIT.md), which explains each one.

## 2.0.0 — 2026-11-08 · Security review, bug fixes and CMS

### Added
- **Content manager at `/admin`** (Decap CMS with GitHub login): write, preview and publish blog posts without code. See [`docs/CMS-GUIDE.md`](docs/CMS-GUIDE.md).
  - `admin/`: CMS app and configuration (editorial workflow, pinned version with SRI).
  - `api/auth.js`, `api/callback.js`, `lib/oauth.js`: secure GitHub OAuth (CSRF `state` cookie, own-origin `postMessage`, optional user allow-list).
  - `content/blog/`: Markdown posts, including one example draft.
  - `templates/blog-post.html`: page template matching the existing blog design.
- **Build step** `scripts/build.mjs`: publishes only public files to `dist/`, renders CMS posts with sanitised HTML, and updates `/blog` and `sitemap.xml`.
- **Automated tests** (`npm test`, 25 tests) for form validation, rate limiting, origin checks, OAuth helpers and XSS sanitising.
- **CI** (`.github/workflows/ci.yml`): runs the tests and the build on every push and pull request.
- `.gitignore`, `.env.example`, `docs/SECURITY-AUDIT.md`, `docs/CMS-GUIDE.md`, this changelog.

### Security
- S-1 Contact API accepts only allow-listed fields with length limits.
- S-2 Internal error messages are no longer shown to visitors.
- S-3 Cross-site form posts are blocked.
- S-4 Per-IP rate limiting on `/api/send`.
- S-5 Removed a leftover Web3Forms access key from the newsletter form.
- S-6 `node_modules/`, `package.json` and other repository files are no longer publicly downloadable; `node_modules/` is no longer committed.
- S-7 Three.js and GSAP are self-hosted; no third-party script CDN on the public site.
- S-8 Toast messages are built with `textContent` (XSS-safe).
- S-9 Content-Security-Policy, HSTS, stricter Permissions-Policy; separate locked-down policy and `noindex` for `/admin` and `/api`.
- S-10 – S-12 `robots.txt` hides `/admin` and `/api`, honeypots are hidden from keyboard users, and saved consent is validated.

### Fixed
- B-1 Contact API crashed (non-JSON 500) when `RESEND_API_KEY` was missing.
- B-2 Two founder LinkedIn links on the About page were broken (missing `https://`).
- B-3 Unclosed `<strong>` tag on the Careers page.
- B-4 – B-6 Null-reference crashes in the careers script, toast dismissal and active-nav highlighting.
- B-8 Cookie banner broke in Safari Private Browsing (`localStorage` exceptions).
- B-9 Audit-tool rate limit allowed 6 runs instead of the documented 5.
- B-10 Cookie banner buttons and privacy link.

### Changed
- Blog topic filters are now accessible `<button>`s (A-1).
- `vercel.json` now builds with `npm run build` and serves `dist/`.

## 1.x — before 2026-11-08
Original static site (see `git log`).

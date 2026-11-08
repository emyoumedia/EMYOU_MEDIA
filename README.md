# EmYou Media — website

We were built on a simple belief: that creativity and strategy together can transform any business into a powerful, enduring brand.

Live site: **https://emyoumedia.com** · Content manager: **https://emyoumedia.com/admin**

## What's in here

| Path | What it is |
|------|-----------|
| `*.html`, `styles.css`, `responsive.css` | The website pages (hand-written HTML) |
| `main.js`, `consent.js`, `audit.js` | Browser scripts: navigation and forms, cookie consent and analytics, audit tool |
| `api/send.js` | Serverless function that emails form submissions (via Resend) |
| `api/auth.js`, `api/callback.js` | GitHub login for the CMS |
| `lib/` | Shared server code: form validation, HTTP helpers, OAuth helpers |
| `admin/` | The CMS app (Decap CMS) and its configuration |
| `content/blog/` | Blog posts written in the CMS (Markdown) |
| `templates/blog-post.html` | Page template for CMS blog posts |
| `scripts/build.mjs` | Build step: produces `dist/`, the only folder Vercel publishes |
| `tests/` | Automated tests (`npm test`) |
| `docs/SECURITY-AUDIT.md` | Every bug and security issue found and how it was fixed |
| `docs/CMS-GUIDE.md` | How to set up and use the CMS |
| `CHANGELOG.md` | What changed, and when |

## Commands

```bash
npm ci          # install dependencies (exact versions from package-lock.json)
npm test        # run the tests
npm run build   # build the site into dist/
npm run check   # tests + build: run before every push
```

## Deploying

Vercel deploys automatically on every push to `main`: it runs `npm ci`, then `npm run build`, and serves `dist/` plus the `api/` functions.
Required environment variables are listed in [`.env.example`](.env.example). Never commit real keys.

## Rules for contributors

1. Run `npm run check` before pushing. GitHub CI runs it too.
2. Never put secrets (API keys, passwords) in the code. Use Vercel environment variables.
3. Never insert user-provided text with `innerHTML`. Use `textContent`.
4. A new public file at the repository root must be added to `PUBLIC_FILES` in `scripts/build.mjs`, or it won't be deployed.
5. Record noteworthy changes in `CHANGELOG.md`.

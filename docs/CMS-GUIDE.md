# CMS Guide — writing blog posts without touching code

The website has a content manager at **https://emyoumedia.com/admin**.
It is built on [Decap CMS](https://decapcms.org), a free, open-source, Git-based CMS:

- **No database and no extra server.** Every post is a Markdown file in `content/blog/`, saved as a GitHub commit.
- **Full history.** Every change shows who changed what and when (GitHub → Commits), and any change can be undone.
- **Review before publishing.** Each draft becomes a pull request, and Vercel builds a **preview link** for it.
- **Secure by default.** Only GitHub accounts with write access to the repo can save, optionally limited further to a named list of people. Whatever an editor writes is cleaned at build time, so a post can never inject scripts into the site.

```
Editor ──► /admin (Decap CMS) ──► GitHub login (api/auth.js, api/callback.js)
                 │
                 └─► saves content/blog/<slug>.md as a commit / pull request
                                     │
                     Vercel runs `npm run build` (scripts/build.mjs)
                                     │
             dist/blog-<slug>.html + card on /blog + entry in sitemap.xml
```

---

## One-time setup (about 10 minutes)

### 1. Create a GitHub OAuth App
GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
(or under the `emyoumedia` organization's settings, so the company owns it):

| Field | Value |
|-------|-------|
| Application name | `EmYou Media CMS` |
| Homepage URL | `https://emyoumedia.com` |
| Authorization callback URL | `https://emyoumedia.com/api/callback` |

Click **Register**, then **Generate a new client secret**. Copy the Client ID and the secret.

### 2. Add environment variables in Vercel
Vercel → Project → **Settings → Environment Variables** (Production):

| Name | Value | Required |
|------|-------|----------|
| `GITHUB_CLIENT_ID` | from step 1 | ✅ |
| `GITHUB_CLIENT_SECRET` | from step 1 (**never commit this**) | ✅ |
| `CMS_ALLOWED_USERS` | comma-separated GitHub usernames allowed to log in, e.g. `rohithsofficial,sandeepacchu` | strongly recommended |
| `GITHUB_OAUTH_SCOPE` | `public_repo` if the repository is public (requests fewer permissions); leave unset for a private repo | optional |

Redeploy afterwards: Deployments → ⋯ → **Redeploy**.

### 3. Give editors access
Each editor needs a GitHub account with **Write** access to `emyoumedia/EMYOU_MEDIA`, and must be listed in `CMS_ALLOWED_USERS`.

> **Preview deployments:** a GitHub OAuth App accepts only one callback URL, so login works on the production domain. To test the CMS on a preview URL, create a second OAuth App for that URL.

---

## Daily use

1. Open **https://emyoumedia.com/admin** → **Login with GitHub**.
2. **Blog posts → New Blog post.** Fill in the title, description, date, category and cover image, then write the body.
3. Leave **Draft** ticked while you work. Click **Save**: the post appears under *Workflow → Drafts* and a preview build starts.
4. When it's ready, untick **Draft**, set the status to **Ready**, and click **Publish**. Vercel deploys in about 1 minute.
   The post goes live at `https://emyoumedia.com/blog-<slug>` and appears first on `/blog` and in the sitemap.

### Writing tips
- Use **Heading 2** for sections. The title is already the page's only Heading 1.
- Cover image: landscape, at least 1400px wide, under ~300 KB. Uploads go to `images/uploads/`.
- Always fill in **alt text** (it helps accessibility and SEO).
- Raw HTML like `<script>`, `<iframe>` or `onclick` is **stripped automatically**. Use normal Markdown.

### What the CMS manages
| Content | Managed by |
|---------|-----------|
| New blog posts | CMS (`content/blog/*.md`) |
| The 6 original blog posts and all other pages | Hand-written HTML files (edit in code) |

To move more content into the CMS (careers openings, portfolio items, testimonials), add a collection to `admin/config.yml` and a renderer in `scripts/build.mjs`, using the blog as the pattern.

---

## For developers

```bash
npm ci            # install exact dependency versions
npm test          # 25 security + logic tests
npm run build     # builds dist/ (what Vercel deploys)
npx serve dist    # preview the build locally (API routes need `vercel dev`)
```

- **Post template:** `templates/blog-post.html`. Placeholders are always escaped except the sanitised body.
- **Markdown rules and sanitiser:** `scripts/blog.mjs`. The build **fails** (and so does the deploy) on invalid front matter, an unknown category, an unsafe image URL, or a slug that would overwrite an existing page. A bad post can never take the site down; Vercel keeps the previous deployment live.

### Upgrading Decap CMS
`admin/index.html` pins an exact version with a Subresource Integrity hash. To upgrade:
```bash
npm pack decap-cms@<version>          # downloads the exact file unpkg serves
tar xzf decap-cms-<version>.tgz
echo "sha384-$(openssl dgst -sha384 -binary package/dist/decap-cms.js | openssl base64 -A)"
```
Update both the version in the `src` URL and the `integrity` value, then test `/admin` on a preview deployment.

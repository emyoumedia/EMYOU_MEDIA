// scripts/build.mjs — `npm run build`
// ─────────────────────────────────────────────────────────────────────────────
// Produces the deployable website in dist/ (Vercel serves only this folder):
//   1. copies the public files listed in PUBLIC_FILES / PUBLIC_DIRS
//   2. copies Three.js + GSAP from node_modules into dist/vendor/ (self-hosted)
//   3. turns content/blog/*.md (written in the CMS) into blog-<slug>.html pages
//   4. adds those posts to the Blog page and to sitemap.xml
//
// SECURITY (audit item S-6): before this script, Vercel served the WHOLE
// repository — node_modules/, package.json, README.md, patch_all_pages.py were
// all downloadable. Now only an explicit allow-list is published.
// ─────────────────────────────────────────────────────────────────────────────
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePost, renderPostPage, renderCard, renderSitemapEntry, replaceBetweenMarkers } from './blog.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const r = (...p) => path.join(ROOT, ...p);

// Browser files that are part of the website. Anything else stays private.
const PUBLIC_FILES = ['main.js', 'consent.js', 'audit.js', 'styles.css', 'responsive.css',
  'favicon.ico', 'logo.png', 'logo-1.png', 'og-image.jpg', 'robots.txt'];
const PUBLIC_DIRS = ['images', 'videos', 'admin'];
const VENDOR = {
  'three.min.js': 'node_modules/three/build/three.min.js',
  'gsap.min.js': 'node_modules/gsap/dist/gsap.min.js',
  'ScrollTrigger.min.js': 'node_modules/gsap/dist/ScrollTrigger.min.js',
};

async function main() {
  const started = Date.now();
  await rm(DIST, { recursive: true, force: true });
  await mkdir(path.join(DIST, 'vendor'), { recursive: true });

  // 1. Static pages and assets
  const rootEntries = await readdir(ROOT);
  const pages = rootEntries.filter(f => f.endsWith('.html'));
  for (const f of [...pages, ...PUBLIC_FILES]) {
    if (!existsSync(r(f))) throw new Error(`missing public file: ${f}`);
    await cp(r(f), path.join(DIST, f));
  }
  for (const d of PUBLIC_DIRS) {
    if (existsSync(r(d))) await cp(r(d), path.join(DIST, d), { recursive: true, filter: src => !src.endsWith('.gitkeep') });
  }

  // 2. Self-hosted libraries (no third-party CDN on the public site)
  for (const [name, src] of Object.entries(VENDOR)) {
    if (!existsSync(r(src))) throw new Error(`${src} not found — run "npm ci" first`);
    await cp(r(src), path.join(DIST, 'vendor', name));
  }

  // 3. Blog posts from the CMS
  const template = await readFile(r('templates', 'blog-post.html'), 'utf8');
  const blogDir = r('content', 'blog');
  const files = existsSync(blogDir) ? (await readdir(blogDir)).filter(f => f.endsWith('.md')) : [];
  const posts = [];
  for (const file of files) {
    const post = parsePost(file, await readFile(path.join(blogDir, file), 'utf8'));
    if (post.draft) { console.log(`  skip draft  content/blog/${file}`); continue; }
    const outName = `blog-${post.slug}.html`;
    if (pages.includes(outName)) {
      throw new Error(`content/blog/${file} would overwrite the hand-written page ${outName} — rename the post`);
    }
    await writeFile(path.join(DIST, outName), renderPostPage(template, post));
    posts.push(post);
    console.log(`  post        /blog-${post.slug}`);
  }
  posts.sort((a, b) => b.date - a.date);

  // 4a. Blog listing page
  const blogHtml = await readFile(path.join(DIST, 'blog.html'), 'utf8');
  await writeFile(path.join(DIST, 'blog.html'), replaceBetweenMarkers(blogHtml, 'CMS:POSTS', posts.map(renderCard).join('\n')));

  // 4b. Sitemap
  const sitemap = await readFile(r('sitemap.xml'), 'utf8');
  const entries = posts.map(renderSitemapEntry).join('\n');
  if (!sitemap.includes('</urlset>')) throw new Error('sitemap.xml is missing </urlset>');
  await writeFile(path.join(DIST, 'sitemap.xml'), sitemap.replace('</urlset>', `${entries ? entries + '\n' : ''}</urlset>`));

  console.log(`Built dist/ (${pages.length} pages, ${posts.length} CMS posts) in ${Date.now() - started} ms`);
}

main().catch(err => {
  console.error(`\nBUILD FAILED: ${err.message}\n`);
  process.exit(1);
});

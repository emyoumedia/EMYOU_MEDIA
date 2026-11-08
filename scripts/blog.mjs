// scripts/blog.mjs
// ─────────────────────────────────────────────────────────────────────────────
// Pure functions that turn CMS Markdown files (content/blog/*.md) into HTML.
// No file-system access here, so everything is unit-tested in tests/blog.test.js.
//
// SECURITY: CMS editors are trusted, but a stolen editor account or a pasted
// snippet must not be able to put <script> on the public site. So:
//   • every front-matter value is HTML-escaped before it enters the template;
//   • the Markdown body is converted to HTML and then passed through
//     sanitize-html with a strict allow-list of tags, attributes and URL schemes;
//   • JSON-LD is serialised with "<" escaped so it cannot close the <script>.
// ─────────────────────────────────────────────────────────────────────────────
import matter from 'gray-matter';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { escapeHtml } from '../lib/forms.js';

export const SITE_URL = 'https://emyoumedia.com';
export const DEFAULT_IMAGE = '/og-image.jpg';

export const CATEGORIES = {
  'seo': 'SEO',
  'paid-advertising': 'Paid Advertising',
  'branding': 'Branding',
  'content-strategy': 'Content Strategy',
  'business-growth': 'Business Growth',
  'digital-marketing': 'Digital Marketing',
};

const SLUG_RX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Only site-relative paths or https URLs are accepted for images. */
function safeImage(value) {
  const v = String(value || '').trim();
  if (!v) return DEFAULT_IMAGE;
  if (/^\/(?!\/)[\w\-./%]+$/.test(v)) return v;
  if (/^https:\/\/[^\s"'<>]+$/i.test(v)) return v;
  throw new Error(`image must be a site path (/images/...) or an https:// URL, got "${v}"`);
}

const toDate = value => {
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new Error(`invalid date "${value}"`);
  return d;
};

/**
 * Parse + validate one Markdown file.
 * @param {string} filename e.g. "my-post.md" (the slug comes from the file name)
 * @param {string} source   file contents
 */
export function parsePost(filename, source) {
  const slug = filename.replace(/\.md$/, '');
  const where = `content/blog/${filename}`;
  if (!SLUG_RX.test(slug)) throw new Error(`${where}: file name must be lowercase-words-with-dashes`);

  const { data, content } = matter(source);
  const fail = msg => { throw new Error(`${where}: ${msg}`); };

  const title = String(data.title || '').trim();
  const description = String(data.description || '').trim();
  if (title.length < 5) fail('title is required');
  if (description.length < 20) fail('description is required (at least 20 characters)');
  if (!Object.hasOwn(CATEGORIES, data.category)) fail(`unknown category "${data.category}"`);

  let date, image;
  try { date = toDate(data.date); image = safeImage(data.image); } catch (e) { fail(e.message); }

  const readTime = Number.parseInt(data.read_time, 10);
  const tags = Array.isArray(data.tags) ? data.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 12) : [];

  return {
    slug,
    url: `${SITE_URL}/blog-${slug}`,
    path: `/blog-${slug}`,
    title,
    description,
    category: data.category,
    categoryLabel: CATEGORIES[data.category],
    date,
    image,
    imageAlt: String(data.image_alt || title).trim(),
    author: String(data.author || 'EmYou Media').trim(),
    readTime: Number.isFinite(readTime) && readTime > 0 ? readTime : Math.max(1, Math.round(content.split(/\s+/).length / 200)),
    tags,
    draft: data.draft === true,
    markdown: content,
  };
}

/** Markdown → sanitised HTML safe to embed in a public page. */
export function renderMarkdown(markdown) {
  const raw = marked.parse(markdown, { gfm: true, breaks: false, async: false });
  return sanitizeHtml(raw, {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'hr', 'ul', 'ol', 'li', 'strong', 'em', 'del', 'a', 'img',
      'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href', 'title', 'rel', 'target'], img: ['src', 'alt', 'title', 'loading'] },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: { img: ['https'] },
    allowProtocolRelative: false,
    transformTags: {
      // The page already has one <h1> (the title); demote headings in the body.
      h1: 'h2',
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
      a: (tagName, attribs) => {
        const external = /^https?:\/\//i.test(attribs.href || '') && !(attribs.href || '').startsWith(SITE_URL);
        return { tagName, attribs: external ? { ...attribs, target: '_blank', rel: 'noopener noreferrer' } : attribs };
      },
    },
  });
}

const absolute = url => (url.startsWith('/') ? SITE_URL + url : url);
const isoDay = d => d.toISOString().slice(0, 10);
const human = (d, month = 'long') => d.toLocaleDateString('en-US', { month, year: 'numeric', timeZone: 'UTC' });

/** Fill {{placeholders}} in the template. Unknown placeholders are an error. */
export function fillTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error(`template placeholder {{${key}}} has no value`);
    return values[key];
  });
}

/** Full HTML page for one post. */
export function renderPostPage(template, post) {
  const jsonld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.description,
    image: absolute(post.image),
    datePublished: isoDay(post.date),
    dateModified: isoDay(post.date),
    author: { '@type': 'Organization', name: post.author },
    publisher: { '@type': 'Organization', name: 'EmYou Media', logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } },
    mainEntityOfPage: { '@type': 'WebPage', '@id': post.url },
  }).replace(/</g, '\\u003c');

  const tags = post.tags.length
    ? `<div class="tag-list">${post.tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`
    : '';

  return fillTemplate(template, {
    title: escapeHtml(post.title),
    description: escapeHtml(post.description),
    url: escapeHtml(post.url),
    image: escapeHtml(post.image),
    image_abs: escapeHtml(absolute(post.image)),
    image_alt: escapeHtml(post.imageAlt),
    category_label: escapeHtml(post.categoryLabel),
    author: escapeHtml(post.author),
    date_iso: isoDay(post.date),
    date_human: escapeHtml(human(post.date)),
    read_time: String(post.readTime),
    jsonld,
    tags,
    body: renderMarkdown(post.markdown),
  });
}

/** Card for the /blog listing page (same markup as the hand-written cards). */
export function renderCard(post) {
  return `      <a href="${escapeHtml(post.path)}" class="blog-card rv" data-category="${escapeHtml(post.category)}">
        <div class="blog-card-img"><img src="${escapeHtml(post.image)}" alt="${escapeHtml(post.imageAlt)}" loading="lazy"></div>
        <div class="blog-card-body">
          <p class="blog-cat">${escapeHtml(post.categoryLabel)}</p>
          <h4>${escapeHtml(post.title)}</h4>
          <p>${escapeHtml(post.description)}</p>
          <div class="blog-meta"><span>${escapeHtml(human(post.date, 'short'))}</span><span>·</span><span>${post.readTime} min read</span><span class="blog-read" style="margin-left:auto">Read →</span></div>
        </div>
      </a>`;
}

/** <url> block for sitemap.xml */
export function renderSitemapEntry(post) {
  return `  <url>\n    <loc>${escapeHtml(post.url)}</loc>\n    <lastmod>${isoDay(post.date)}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
}

/** Replace the text between <!-- NAME:START --> and <!-- NAME:END --> markers. */
export function replaceBetweenMarkers(html, name, inner) {
  const start = `<!-- ${name}:START -->`;
  const end = `<!-- ${name}:END -->`;
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a === -1 || b === -1 || b < a) throw new Error(`markers ${start} / ${end} not found`);
  return html.slice(0, a + start.length) + '\n' + inner + (inner ? '\n' : '') + html.slice(b);
}

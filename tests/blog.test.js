// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parsePost, renderMarkdown, renderPostPage, renderCard, fillTemplate, replaceBetweenMarkers } from '../scripts/blog.mjs';
import { callbackPage, safeEqual, readCookie } from '../lib/oauth.js';

const md = (front, body = 'Hello **world**') => `---\n${front}\n---\n${body}\n`;
const good = `title: "A good title"\ndescription: "A description that is long enough"\ndate: 2026-11-01\ncategory: seo\ndraft: false`;

test('parses a valid post', () => {
  const p = parsePost('my-post.md', md(good));
  assert.equal(p.slug, 'my-post');
  assert.equal(p.path, '/blog-my-post');
  assert.equal(p.categoryLabel, 'SEO');
  assert.equal(p.draft, false);
});

test('rejects bad slugs, categories, dates and image URLs', () => {
  assert.throws(() => parsePost('Bad Name.md', md(good)));
  assert.throws(() => parsePost('../evil.md', md(good)));
  assert.throws(() => parsePost('x-post.md', md(good.replace('seo', 'hacking'))));
  assert.throws(() => parsePost('x-post.md', md(good.replace('2026-11-01', 'not-a-date'))));
  assert.throws(() => parsePost('x-post.md', md(good + '\nimage: "javascript:alert(1)"')));
  assert.throws(() => parsePost('x-post.md', md(good + '\nimage: "//evil.example/x.png"')));
});

test('markdown sanitiser removes scripts, event handlers and javascript: links', () => {
  const html = renderMarkdown([
    '<script>alert(1)</script>',
    '<img src="https://x.test/a.png" onerror="alert(1)">',
    '[click](javascript:alert(1))',
    '<iframe src="https://evil.example"></iframe>',
    '<a href="https://ok.example" onclick="x()">ok</a>',
  ].join('\n\n'));
  assert.ok(!/<script|onerror|onclick|javascript:|<iframe/i.test(html), html);
  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test('markdown h1 is demoted to h2 (one h1 per page)', () => {
  assert.ok(renderMarkdown('# Title').startsWith('<h2'));
});

test('front-matter values are escaped in the page and JSON-LD cannot break out', async () => {
  const template = await readFile(new URL('../templates/blog-post.html', import.meta.url), 'utf8');
  const evil = `title: "</script><script>alert(1)</script>"\ndescription: "\\"><img src=x onerror=alert(1)> long enough text"\ndate: 2026-11-01\ncategory: seo`;
  const html = renderPostPage(template, parsePost('evil-post.md', md(evil)));
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!/\{\{\w+\}\}/.test(html), 'all placeholders filled');
  assert.ok(renderCard(parsePost('evil-post.md', md(evil))).includes('&lt;/script&gt;'));
});

test('template helpers', () => {
  assert.throws(() => fillTemplate('{{missing}}', {}));
  assert.equal(fillTemplate('a {{x}} $& b', { x: '$1' }), 'a $1 $& b');
  const out = replaceBetweenMarkers('a<!-- X:START -->old<!-- X:END -->b', 'X', 'new');
  assert.equal(out, 'a<!-- X:START -->\nnew\n<!-- X:END -->b');
});

test('OAuth callback page cannot be broken out of and only posts to own origin', () => {
  const html = callbackPage({ status: 'success', content: { token: '</script><script>alert(1)</script>' }, nonce: 'n' });
  assert.ok(!html.includes('</script><script>alert(1)'));
  assert.ok(html.includes('e.origin !== window.location.origin'));
  assert.ok(!html.includes("'*'"));
});

test('OAuth helpers', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('', ''), false);
  assert.equal(safeEqual(null, ''), false);
  assert.equal(readCookie({ headers: { cookie: 'a=1; __Host-cms_oauth_state=xyz' } }, '__Host-cms_oauth_state'), 'xyz');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = 'frontend';
const origin = 'https://aizanoianalytics.com';
const files = new Set(readdirSync(root, { recursive: true }).map((file) => file.split(path.sep).join('/')).filter((file) => statSync(path.join(root, file)).isFile()));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const decode = (value) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Nginx answers a directory with its index.html and redirects a missing trailing slash. */
const serves = (pathname) => {
  const file = decodeURIComponent(pathname).slice(1);
  return files.has(file === '' || file.endsWith('/') ? `${file}index.html` : file) || files.has(`${file}/index.html`);
};
const pages = [...files].filter((file) => file.endsWith('.html')).map((file) => {
  const html = read(file).split('<!--').map((part, index) => index ? part.slice(part.indexOf('-->') + 3) : part).join('');
  return { file, html, markup: html.replace(/(<script\b[^>]*>)[\s\S]*?(?=<\/script\s*>)/gi, '$1'), url: `${origin}/${file.replace(/(^|\/)index\.html$/, '$1')}` };
});

test('every internal link, image, script and stylesheet in static HTML exists', () => {
  const missing = new Map();
  let checked = 0;
  for (const { file, markup, url } of pages) {
    for (const [, raw] of markup.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) {
      const target = new URL(decode(raw), url);
      if (target.origin !== origin) continue;
      checked += 1;
      if (!serves(target.pathname)) missing.set(target.pathname, file);
      else if (`${target.origin}${target.pathname}` === url && target.hash.length > 1 && !target.hash.startsWith('#/')) {
        assert.ok(markup.includes(`id="${decodeURIComponent(target.hash.slice(1))}"`), `${file}: ${target.hash} has no target`);
      }
    }
  }
  assert.ok(checked > 1000);
  assert.deepEqual(Object.fromEntries(missing), {});
});

test('sitemap, web app manifest and RSS only name pages that exist', () => {
  const named = [...`${read('sitemap.xml')}${read('news/sitemap.xml')}`.matchAll(/<loc>([^<]+)<\/loc>/g), ...read('news/rss.xml').matchAll(/<link>([^<]+)<\/link>/g)].map(([, url]) => decode(url));
  const manifest = JSON.parse(read('manifest.webmanifest'));
  for (const entry of [...manifest.icons, ...manifest.shortcuts.flatMap((shortcut) => shortcut.icons)]) named.push(origin + entry.src);
  for (const { url } of manifest.shortcuts) named.push(origin + url);
  for (const url of named) assert.ok(serves(new URL(url).pathname), url);
});

test('News pages have a canonical, social metadata, a usable description and a single h1 inside main', () => {
  const descriptions = new Map();
  for (const { file, html, url } of pages) {
    if (!file.startsWith('news/')) continue;
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], url, file);
    assert.equal(html.match(/<h1[ >]/g)?.length, 1, file);
    assert.ok(html.indexOf('<main') < html.indexOf('<h1'), `${file}: the skip link must not jump past the h1`);
    for (const property of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) assert.ok(html.includes(`<meta property="${property}" content="`), `${file}: ${property}`);
    const description = decode(html.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
    assert.ok(description.length >= 40 && description.length <= 200, `${file}: description of ${description.length} characters`);
    // Articles quote their own summary, which is the desk's text; every generated list page must differ.
    if (/^news\/(?:weekly\/)?\d{4}-\d{2}-\d{2}\/[^/]+\/index\.html$/.test(file)) continue;
    assert.ok(!descriptions.has(description), `${file} repeats the description of ${descriptions.get(description)}`);
    descriptions.set(description, file);
  }
});

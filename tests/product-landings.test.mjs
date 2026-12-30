import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8');
const origin = 'https://aizanoianalytics.com';
const landings = {
  tv: { app:'videos', title:'Aizanoi TV', phrase:'YouTube' },
  analytics: { app:'analytics', title:'Analytics', phrase:'Aizanoi Markets' },
  worlds: { app:'aizanoi', title:'Aizanoi', phrase:'Temple of Zeus' },
  forge: { app:'forge', title:'Aizanoi Forge', phrase:'Source' },
  journal: { app:'journal', title:'Aizanoi Journal', phrase:'in development' },
  labs: { app:'labs', title:'Aizanoi Labs', phrase:'Experimental' },
  arcade: { app:'games', title:'Aizanoi Arcade', phrase:'Blockfall' }
};
const productRoutes = ['news', ...Object.keys(landings)];
const sharedNav = [
  ['/news/', 'News'], ['/tv/', 'TV'], ['/analytics/', 'Analytics'], ['/worlds/', 'Aizanoi'],
  ['/forge/', 'Forge'], ['/journal/', 'Journal'], ['/labs/', 'Labs'], ['/arcade/', 'Arcade']
];

function metadata(html, route, expected) {
  assert.match(html, new RegExp(`<title>[^<]*${expected.title}[^<]*<\\/title>`));
  assert.match(html, /<meta name="description" content="[^"]{40,}">/);
  assert.match(html, new RegExp(`<link rel="canonical" href="${origin}/${route}/">`));
  assert.match(html, new RegExp(`<meta property="og:url" content="${origin}/${route}/">`));
  assert.match(html, /<meta property="og:site_name" content="Aizanoi Analytics">/);
  assert.match(html, /<meta property="og:title"/);
  assert.match(html, /<meta property="og:description"/);
  assert.match(html, /<meta property="og:image"/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:title"/);
  assert.match(html, /<meta name="twitter:description"/);
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(json, `${route} needs JSON-LD`);
  const structured = JSON.parse(json);
  assert.equal(structured.url, `${origin}/${route}/`);
  assert.equal(structured.name, expected.title);
  assert.equal(structured.isPartOf?.name, 'Aizanoi Analytics');
}

test('root document exposes Aizanoi Analytics structured metadata and canonical product links without executable inline script', () => {
  const root = read('frontend/index.html');
  assert.match(root, /application\/ld\+json/);
  assert.match(root, /"@type":"Organization","name":"Aizanoi Analytics"/);
  assert.match(root, /"@type":"WebSite","name":"Aizanoi Analytics"/);
  for (const route of productRoutes) assert.match(root, new RegExp(`href="/${route}/"`));
  assert.match(root, /href="\/analytics\/">Analytics<\/a>/);
  assert.doesNotMatch(root, /<script(?![^>]*type="application\/ld\+json")(?![^>]*src=)[^>]*>/i);
});

test('product routes are static, indexable landing documents with shared News-first navigation', () => {
  for (const [route, expected] of Object.entries(landings)) {
    const file = `frontend/${route}/index.html`;
    assert.ok(existsSync(file), `${file} missing`);
    const html = read(file);
    metadata(html, route, expected);
    assert.match(html, new RegExp(expected.phrase, 'i'));
    assert.match(html, new RegExp(`href="/\\?app=${expected.app}"`));
    assert.match(html, /<h1>/);
    assert.match(html, /<span>Aizanoi Analytics<\/span>/);
    for (const [href, label] of sharedNav) {
      assert.match(html, new RegExp(`<a href="${href.replaceAll('/', '\\/')}"[^>]*>${label}<\\/a>`), `${route} navigation must expose ${label}`);
    }
  }
});

test('TV embeds the real channel uploads through the privacy-enhanced player', () => {
  const html = read('frontend/tv/index.html');
  assert.match(html, /youtube-nocookie\.com\/embed\/videoseries\?list=UUTurwASTgEY2NrivXpkKPmA/);
  assert.match(html, /youtube\.com\/@heyaizo/);
  assert.doesNotMatch(html, /No videos have been published|Coming Soon/i);
});

test('secondary product placeholders state their current status honestly', () => {
  // Journal has no real content yet — it must remain truthful about that.
  const journal = read('frontend/journal/index.html');
  assert.match(journal, /No essays yet/i);
  assert.doesNotMatch(journal, /customer|subscriber|latest release|available now/i);
  // Labs keeps its real Grok / Roman History experiment — it must list it with accurate status.
  const labs = read('frontend/labs/index.html');
  assert.match(labs, /Roman History/i);
  assert.match(labs, /Prototype|Experimental/i);
  assert.doesNotMatch(labs, /Fly World/i);
  assert.doesNotMatch(labs, /Status:\s*In development/i);
  const analytics = read('frontend/analytics/index.html');
  assert.match(analytics, /data-analytics-catalog/);
  assert.match(analytics, /<script type="module" src="\/analytics\/app\.js"><\/script>/);
  assert.match(analytics, /href="\/analytics\/markets\/"/);
});

test('Arcade landing matches the twenty-experience module catalog', () => {
  const html = read('frontend/arcade/index.html');
  for (const title of ['Sudoku', 'Solitaire', 'Marble Serpent', 'Signal Snake', 'Survey Mines', 'Strata Breaker', 'Blockfall']) assert.match(html, new RegExp(title));
  assert.match(html, /Twenty-one games and experiences that open straight in your browser/i);
  assert.match(html, /<h2>Kasaba Arena<\/h2>/);
  assert.match(html, /href="\/arcade\/kasaba-arena\/"/);
  assert.match(html, /href="\/\?app=kasaba-arena"/);
  assert.match(html, /href="\/arcade\/factory\/"/);
  assert.match(html, /AI Trade Arena/);
  assert.match(html, /href="\/arcade\/trade-arena\/"/);
  assert.match(html, /href="\/\?app=trade-arena"/);
  assert.match(html, /AI Snake Royale/);
  assert.match(html, /href="\/arcade\/snake-royale\/"/);
  for (const slug of ['chess', 'maze-chase', 'capture-flag', 'holdem', 'football', 'anatolian-pact']) assert.match(html, new RegExp(`href="/arcade/${slug}/"`));
  assert.doesNotMatch(html, /Three small playable|three small playable|Three-game/i);
});

test('Forge exposes which version is live project status, version and source metadata', () => {
  const html = read('frontend/forge/index.html');
  for (const field of ['Status', 'Version', 'Launch', 'Source', 'Docs']) assert.match(html, new RegExp(`<dt>${field}<\\/dt>`));
  assert.match(html, /aizanoianalytics\/aizanoi-analytics/);
  assert.match(html, /AizanoiOS/);
  assert.match(html, /Aizanoi/);
  assert.match(html, /Aizanoi Arcade/);
  assert.match(html, /frontend\/js\/v3\/apps\/games/);
  assert.match(html, /data-release/);
  assert.match(html, /<script src="\/release\.js"><\/script><script src="\/forge\/release-badge\.js"><\/script>/);
  assert.doesNotMatch(html, /Four-game repository build|Current repository build<\/dd>/);
  assert.doesNotMatch(html, /tree\/main\/frontend\/games/);
});

test('PWA and repository discovery point to canonical static product routes', () => {
  const manifest = read('frontend/manifest.webmanifest');
  const readme = read('README.md');
  for (const route of ['/news/', '/tv/', '/analytics/', '/worlds/']) {
    assert.match(manifest, new RegExp(`"url":"${route.replaceAll('/', '\\/')}"`));
    assert.match(readme, new RegExp(`https://aizanoianalytics\\.com${route}`));
  }
  assert.match(manifest, /"name":"Analytics"/);
});

test('the Aizanoi world publishes canonical and social discovery metadata', () => {
  for (const [slug, name] of [['aizanoi-225','Aizanoi']]) {
    const html = read(`frontend/worlds/${slug}/index.html`);
    const url = `${origin}/worlds/${slug}/`;
    assert.match(html, new RegExp(`<link rel="canonical" href="${url}">`));
    assert.match(html, new RegExp(`<meta property="og:url" content="${url}">`));
    assert.match(html, new RegExp(`<meta property="og:title" content="[^"]*${name}`, 'i'));
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    assert.match(html, /<meta name="twitter:title"/);
  }
});

test('every picture on /arcade/ and /worlds/ is local, small, sized and described', () => {
  for (const page of ['arcade', 'worlds']) {
    const html = read(`frontend/${page}/index.html`);
    const images = html.match(/<img [^>]*>/g).filter((tag) => !tag.includes('aizanoi-logo-mark'));
    assert.equal(images.length, page === 'arcade' ? 21 : 7, page);
    for (const tag of images) {
      assert.match(tag, / width="\d+" height="\d+"/, tag);
      if (!tag.includes('is-emblem')) assert.match(tag, / alt="[^"]{12,}"/, tag);
      const src = tag.match(/ src="([^"]+)"/)[1];
      assert.match(src, /^\/(?!\/)/, 'served from this site');
      assert.ok(statSync(`frontend${src}`).size < 60 * 1024, `${src} stays under 60 KB`);
    }
    assert.ok(images.filter((tag) => tag.includes('loading="lazy"')).length >= images.length - 4, `${page} loads the rest lazily`);
  }
});

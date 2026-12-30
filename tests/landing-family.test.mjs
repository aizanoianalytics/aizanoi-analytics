import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(f, 'utf8');
const pages = { tv: '/tv/', journal: '/journal/', labs: '/labs/', forge: '/forge/', worlds: '/worlds/', arcade: '/arcade/' };

test('landing pages share skip link, tokens, current-page nav, main target and privacy link', () => {
  for (const [dir, route] of [...Object.entries(pages), ['privacy', '/privacy/']]) {
    const html = read(`frontend/${dir}/index.html`);
    assert.match(html, /<a class="skip-link" href="#main">Skip to content<\/a>/, dir);
    assert.match(html, /<main id="main" tabindex="-1">/, dir);
    assert.ok(html.indexOf('/styles/tokens.css') > 0 && html.indexOf('/styles/tokens.css') < html.indexOf('/styles/landing.css'), dir);
    assert.match(html, /<h1>/, dir);
    assert.match(html, /href="\/privacy\/"/, dir);
    assert.match(html, /https:\/\/aizanoianalytics\.com\/assets\/branding\/aizanoi-og\.png/, dir);
    if (dir !== 'privacy') {
      assert.equal((html.match(/aria-current="page"/g) || []).length, 1, `${dir} nav marks exactly one current page`);
      assert.match(html, new RegExp(`<a href="${route}" aria-current="page">`), dir);
    }
  }
});

test('Arcade is English and its share metadata matches the twenty-one-experience catalog', () => {
  const html = read('frontend/arcade/index.html');
  assert.doesNotMatch(html, /Hemen Oyna|Uyanışı|Antik|mahzen/);
  assert.doesNotMatch(html, /Aizanoi Wars/);
  assert.match(html, /Aizanoi Factory/);
  assert.match(html, /Kasaba Arena/);
  for (const m of html.match(/<meta (?:property="og:description"|name="twitter:description"|name="description") content="[^"]*"/g)) {
    assert.doesNotMatch(m, /\bfour\b/i, m);
    assert.match(m, /[Tt]wenty-one/, m);
  }
  for (const game of ['Sudoku', 'Solitaire', 'Marble Serpent', 'Signal Snake', 'Survey Mines', 'Strata Breaker', 'Blockfall']) assert.match(html, new RegExp(`aria-label="Play ${game} in the AizanoiOS Arcade"`));
});

test('error pages expose an h1 and no h3', () => {
  for (const f of ['404', '500', '503']) {
    const html = read(`frontend/${f}.html`);
    assert.match(html, /<h1>/);
    assert.doesNotMatch(html, /<h3>/);
  }
});

test('release badge script is CSP-safe and reads AIZANOI_RELEASE', () => {
  const js = read('frontend/forge/release-badge.js');
  assert.match(js, /AIZANOI_RELEASE/);
  assert.doesNotMatch(js, /eval\(|new Function|innerHTML/);
});

test('Forge build label identifies the served AizanoiOS release and links commits', () => {
  const html = read('frontend/forge/index.html');
  assert.match(html, /exact commit/);
  assert.match(html, /commits\/main/);
  const js = read('frontend/forge/release-badge.js');
  assert.match(js, /exact commit/);
});

test('TV episode catalog is dated, playable and honestly sourced', () => {
  const html = read('frontend/tv/index.html');
  assert.match(html, /id="boeing"/);
  assert.match(html, /watch\?v=28O9FbRGCBY/);
  assert.match(html, /<time datetime="2026-11-01">1 November 2026<\/time>/);
  assert.match(html, /watch\?v=8O9TK08sI_w/);
  assert.match(html, /<time datetime="2026-10-28">28 October 2026<\/time>/);
  assert.match(html, /NTSB/);
  assert.match(html, /portseattle\.org/);
  assert.doesNotMatch(html, /independent reporting/);
  assert.match(html, /not presented as on-location field reporting/);
});

test('Analytics shell buttons stay single-line on narrow cards', () => {
  const css = read('frontend/styles/landing.css');
  assert.doesNotMatch(css, /--az-accent\s*:/);
  assert.match(css, /forced-colors/);
  assert.match(css, /white-space: nowrap/);
});

test('landing.css is token-based and scoped to the landing body', () => {
  const css = read('frontend/styles/landing.css');
  assert.doesNotMatch(css, /--az-accent\s*:/);
  assert.match(css, /\.skip-link/);
  assert.match(css, /prefers-reduced-motion/);
  assert.ok(css.split('\n').length > 80, 'stylesheet must stay readable, not minified');
});

test('Labs cards describe the two published experiments and open the app that plays them', () => {
  const html = read('frontend/labs/index.html');
  assert.doesNotMatch(html, /Nothing to launch yet|awaiting input/i);
  assert.equal((html.match(/<span class="badge is-prototype">Prototype<\/span><h2>/g) || []).length, 2);
  assert.equal((html.match(/href="\/\?app=labs">Watch in AizanoiOS/g) || []).length, 2);
});

test('Forge describes the Arcade with the same catalog size as the Arcade page', async () => {
  const count = (read('frontend/arcade/index.html').match(/<article class="card">/g) || []).length;
  assert.equal(count, 21);
  assert.match(read('frontend/forge/index.html'), /Twenty-one games and experiences/);
  const { createForgeApp } = await import('../frontend/js/v3/apps/forge/src/app.js');
  const container = { innerHTML: '', addEventListener() {}, removeEventListener() {} };
  await createForgeApp({ apps: { open() {} } }).mount(container);
  assert.match(container.innerHTML, /Twenty-one games and experiences/);
  assert.doesNotMatch(container.innerHTML, /Four local/);
});

test('TV "Research notes" links open the notes they point to', async () => {
  const html = read('frontend/tv/index.html');
  const notes = [...html.matchAll(/<a class="button secondary small" href="#([^"]+)">Research notes/g)].map(([, id]) => id);
  assert.equal(notes.length, 2);
  for (const id of notes) assert.match(html, new RegExp(`<details id="${id}">`));
  assert.match(html, /<script src="\/tv\/episodes\.js" defer><\/script>/);
  const details = Object.fromEntries(notes.map((id) => [id, { tagName: 'DETAILS', open: false }]));
  let click;
  const scope = { location: { hash: `#${notes[0]}` }, document: { getElementById: (id) => details[id] || null, addEventListener: (type, handler) => { if (type === 'click') click = handler; } } };
  new Function('globalThis', read('frontend/tv/episodes.js'))(scope);
  assert.equal(details[notes[0]].open, true, 'a shared link arrives with its notes open');
  assert.equal(details[notes[1]].open, false);
  click({ target: { closest: () => ({ getAttribute: () => `#${notes[1]}` }) } });
  assert.equal(details[notes[1]].open, true);
  assert.doesNotThrow(() => click({ target: { closest: () => null } }));
});

test('each landing status badge keeps its own readable colour', () => {
  const css = read('frontend/styles/landing.css');
  const tokens = Object.fromEntries([...read('frontend/styles/tokens.css').split(':root[data-theme="dark"] {')[0].matchAll(/(--az-[\w-]+):\s*(#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]));
  const badge = css.match(/\n\s+\.badge \{([^}]*)\}/)[1];
  // Declared on the badge itself, otherwise the colour resolved on <body> is inherited and every status looks alike.
  const share = Number(badge.match(/--fam-ink: color-mix\(in srgb, var\(--fam\) (\d+)%, #0b1220\)/)[1]) / 100;
  const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  const mix = (a, b, part) => a.map((value, index) => value * part + b[index] * (1 - part));
  const luminance = (color) => color.map((value) => value / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const statuses = [...css.matchAll(/\.badge\.(is-\w+) \{ --fam: var\((--az-[\w-]+)\); \}/g)];
  assert.equal(statuses.length, 5);
  for (const [, status, token] of statuses) {
    const fam = rgb(tokens[token]), ink = mix(fam, rgb('#0b1220'), share), wash = mix(fam, [251, 253, 254], .1);
    const contrast = (luminance(wash) + .05) / (luminance(ink) + .05);
    assert.ok(contrast >= 4.5, `${status}: ${contrast.toFixed(2)}`);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { foldText, searchRows, typoDistance } from '../frontend/js/v3/search.js';
import { STATIC_SEARCH_ENTRIES } from '../frontend/js/v3/search-index.generated.js';

const app = (id, label, description = '', keywords = []) => ({ type: 'app', id, label, description, keywords });
const news = (id, label, description = '', keywords = []) => ({ type: 'content', id, label, description, keywords });
const ids = (rows) => rows.map((row) => row.id);

test('accents, case and Turkish letters do not decide what is found', () => {
  assert.equal(foldText('BEŞİKTAŞ'), foldText('beşiktaş'));
  assert.equal(foldText('Iğdır'), 'igdir');
  assert.equal(foldText('Mbappé'), 'mbappe');
  const rows = [news('a', 'Fenerbahçe open their campaign'), news('b', 'Mağaza Stüdyosu opens')];
  for (const query of ['fenerbahce', 'FENERBAHÇE', 'Fenerbahçe']) assert.deepEqual(ids(searchRows(rows, query)), ['a'], query);
  assert.deepEqual(ids(searchRows(rows, 'magaza studyosu')), ['b']);
});

test('every query word must be present: scattered letters are not a match', () => {
  const rows = [news('real', 'Galatasaray face Aston Villa'), news('noise', 'Global automakers later adjusted targets as sales rallied yearly')];
  assert.deepEqual(ids(searchRows(rows, 'galatasaray')), ['real']);
  assert.deepEqual(ids(searchRows(rows, 'villa galatasaray')), ['real'], 'word order is free');
  assert.deepEqual(searchRows(rows, 'galatasaray bitcoin'), []);
  assert.deepEqual(searchRows(rows, '!!!'), []);
});

test('headline beats keyword beats description, and ties keep the newest-first input order', () => {
  const rows = [news('description', 'Markets close higher', 'Boeing slipped'), news('keyword', 'Dow flat', '', ['Boeing']), news('newer', 'Boeing wins order'), news('older', 'Boeing wins trial')];
  assert.deepEqual(ids(searchRows(rows, 'boeing')), ['newer', 'older', 'keyword', 'description']);
});

test('typos are forgiven only when nothing matches as written', () => {
  const rows = [news('openai', 'OpenAI ships a model'), app('recycle', 'Recycle Bin')];
  assert.deepEqual(ids(searchRows(rows, 'opneai')), ['openai']);
  assert.deepEqual(ids(searchRows(rows, 'recylce bin')), ['recycle']);
  assert.deepEqual(searchRows(rows, 'qqqzz'), []);
  const both = [news('exact', 'Rome talks end'), news('near', 'Roma win again')];
  assert.deepEqual(ids(searchRows(both, 'rome')), ['exact']);
  assert.equal(typoDistance('opneai', 'openai', 2), 1);
  assert.equal(typoDistance('abcdef', 'uvwxyz', 2), 3);
});

test('naming an app opens the app first; rows stay grouped by type and within the limit', () => {
  const rows = [app('news', 'Aizanoi News'), ...Array.from({ length: 40 }, (_, index) => news(`n${index}`, `News item ${index}`))];
  const result = searchRows(rows, 'news');
  assert.equal(result.length, 18);
  assert.equal(result[0].id, 'news');
  assert.deepEqual([...new Set(result.map((row) => row.type))], ['app', 'content']);
  // An app that only mentions the word in its description does not push the story down.
  assert.equal(searchRows([app('tv', 'Aizanoi TV', 'boeing video'), news('b', 'Boeing wins order')], 'boeing')[0].id, 'b');
  assert.deepEqual(searchRows(rows, '', { limit: 5 }), rows.slice(0, 5));
});

test('the published index finds real stories, newest first, quickly enough to run on each keystroke', () => {
  for (const query of ['galatasaray', 'boeing', 'fenerbahce', 'xi jinping']) {
    const found = searchRows(STATIC_SEARCH_ENTRIES, query);
    assert.ok(found.length > 0, query);
    const text = foldText(JSON.stringify(found[0]));
    for (const word of query.split(' ')) assert.ok(text.includes(word), `${query} -> ${found[0].id}`);
  }
  const dates = searchRows(STATIC_SEARCH_ENTRIES, 'anthropic').filter((row) => /^Anthropic /.test(row.label)).map((row) => row.href.match(/\d{4}-\d{2}-\d{2}/)[0]);
  assert.ok(dates.length > 5);
  assert.deepEqual(dates, [...dates].sort().reverse());
  const started = performance.now();
  for (const query of ['opneai', 'premier leage', 'anthropic']) searchRows(STATIC_SEARCH_ENTRIES, query);
  assert.ok(performance.now() - started < 1500, 'three searches over the whole archive');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { STATIC_SEARCH_ENTRIES } from '../frontend/js/v3/search-index.generated.js';
import { checkSearchIndex, SEARCH_INDEX_SOURCE } from '../scripts/search/build-search-index.mjs';

const registry=readFileSync(new URL('../frontend/js/v3/registry.js',import.meta.url),'utf8');
const shell=readFileSync(new URL('../frontend/js/v3/shell.js',import.meta.url),'utf8');

function toCrLf(source){
  return source.replace(/\n/g,'\r\n');
}

test('static search index is deterministic and covers News plus Analytics content',()=>{
  execFileSync(process.execPath,['scripts/search/build-search-index.mjs','--check'],{stdio:'pipe'});
  assert.ok(STATIC_SEARCH_ENTRIES.length>100,'generated index should include the current News archive and Analytics catalog');
  assert.ok(STATIC_SEARCH_ENTRIES.some((entry)=>entry.kind==='News'&&entry.href==='/news/2026-09-02/aisi-cyber-eval-incident/'),'known permanent News article must be searchable');
  assert.ok(STATIC_SEARCH_ENTRIES.some((entry)=>entry.kind==='Analytics'&&entry.href==='/analytics/dashboards/new-hr-collection/pacs/'),'PACS dashboard must be searchable');
  assert.ok(STATIC_SEARCH_ENTRIES.every((entry)=>entry.type==='content'&&entry.id&&entry.label&&entry.description&&entry.href),'generated entries must expose the runtime search contract');
});

test('static search check accepts CRLF output but rejects changed generated content',()=>{
  const root=mkdtempSync(path.join(tmpdir(),'aizanoi-search-check-'));
  const output=path.join(root,'search-index.generated.js');
  try{
    writeFileSync(output,toCrLf(SEARCH_INDEX_SOURCE),'utf8');
    assert.doesNotThrow(()=>checkSearchIndex(output));

    writeFileSync(output,toCrLf(SEARCH_INDEX_SOURCE.replace('STATIC_SEARCH_ENTRIES=','STATIC_SEARCH_ENTRIES_CHANGED=')),'utf8');
    assert.throws(()=>checkSearchIndex(output),/Static search index is stale/);
  }finally{
    rmSync(root,{recursive:true,force:true});
  }
});

test('existing Cmd/Ctrl+K palette consumes static content without introducing a parallel search surface',()=>{
  assert.doesNotMatch(registry,/search-index\.generated\.js/,'static content index must not join initial registry evaluation');
  assert.match(registry,/\.\.\.extraEntries/);
  assert.match(shell,/import\('\.\/search-index\.generated\.js'\)/,'static content index should lazy-load when search opens');
  assert.match(shell,/searchableEntries\(staticSearchEntries\)/);
  assert.match(shell,/searchRows\(\[\.\.\.commands,/,'actions, apps and content share one ranking');
  assert.match(shell,/row\.type==='content'\)location\.href=row\.href/);
  assert.match(shell,/type==='content'\?'Content'/);
  assert.match(shell,/event\.ctrlKey\|\|event\.metaKey/);
  assert.match(shell,/event\.key\.toLowerCase\(\)==='k'/);
  assert.equal((shell.match(/id="az-command-overlay"/g)||[]).length,1,'global search should continue using exactly one command overlay');
});

test('every search result opens an existing page, weekly stories included',()=>{
  const weekly=readdirSync('content/news/items').filter((name)=>name.endsWith('.json')).map((name)=>JSON.parse(readFileSync(`content/news/items/${name}`,'utf8'))).filter((item)=>item.kind==='weekly');
  const byId=new Map(STATIC_SEARCH_ENTRIES.map((entry)=>[entry.id,entry]));
  assert.ok(weekly.length>0);
  for(const item of weekly)assert.match(byId.get(`news:${item.id}`).href,/^\/news\/weekly\//,item.id);
  for(const entry of STATIC_SEARCH_ENTRIES){
    const {origin,pathname}=new URL(entry.href,'https://aizanoianalytics.com');
    if(origin!=='https://aizanoianalytics.com')continue;
    assert.ok(existsSync(path.join('frontend',pathname,pathname.endsWith('/')?'index.html':'')),`${entry.id} leads to a missing page: ${entry.href}`);
    assert.ok(existsSync(path.join('frontend',entry.icon)),entry.icon);
  }
});

test('opening search downloads a compact index, not every full summary',()=>{
  const news=STATIC_SEARCH_ENTRIES.filter((entry)=>entry.kind==='News');
  assert.ok(news.every((entry)=>entry.description.length<=100));
  const perStory=gzipSync(readFileSync('frontend/js/v3/search-index.generated.js'),{level:6}).length/news.length;
  assert.ok(perStory<160,`${perStory.toFixed(0)} compressed bytes per story`);
});

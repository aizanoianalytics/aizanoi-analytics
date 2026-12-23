import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root='frontend/js/v3/apps/winamp/';
test('owner library ships exactly 60 ordered audio-only AAC assets with verifiable metadata',()=>{
  const {tracks}=JSON.parse(readFileSync(`${root}assets/library.json`,'utf8'));
  assert.equal(tracks.length,60);
  assert.equal(createHash('sha256').update(JSON.stringify(tracks.slice(0,30).map(({name,...track})=>track))).digest('hex'),'0459c73d4ff5d08e74ea07c9292a1fb81ed369cf94cc2a9236f4a7054930b4f6','original 30 metadata and order remain unchanged');
  assert.equal(tracks[30].id,'ZYYKHXqGgZg');assert.equal(tracks[59].id,'55_a15rbHAk');
  assert.equal(new Set(tracks.map(t=>t.url)).size,60);
  assert.equal(new Set(tracks.map(t=>t.id)).size,60);
  // Names are what the visitor reads: "Artist – Title", without the video upload's decorations.
  assert.equal(new Set(tracks.map(t=>t.name)).size,60);
  for(const {name} of tracks){assert.match(name,/^\S.* – .*\S$/);assert.doesNotMatch(name,/offici?al|video|\bmp[34]\b/i);}
  tracks.forEach((track,i)=>{
    assert.equal(track.order,i+1);
    assert.match(track.id,/^[A-Za-z0-9_-]{11}$/);
    assert.equal(track.url,`/js/v3/apps/winamp/assets/${String(i+1).padStart(2,'0')}-${track.id}.m4a`);
    assert.equal(track.codec,'aac');assert.equal(track.mime,'audio/mp4');
    assert.ok(track.duration>0);assert.ok(track.bytes<50*1024*1024);
    const file=`frontend${track.url}`;
    assert.equal(statSync(file).size,track.bytes);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),track.sha256);
  });
});
test('Winamp supports shipped library without replacing Workspace persistence or cleanup',()=>{
  const source=readFileSync(`${root}src/app.js`,'utf8');
  assert.match(source,/data-wa-load-library/);
  assert.match(source,/AbortController/);
  assert.match(source,/source==='library'/);
  assert.match(source,/libraryController\.abort\(\)/);
});

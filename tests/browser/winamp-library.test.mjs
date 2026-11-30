import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=process.env.ANCIENT_WORLD_BASE_URL||'http://127.0.0.1:4173';
const key='aizanoi-winamp-playlist-v1';
async function withPlayer(fn,viewport={width:1280,height:860}){
  const browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport,serviceWorkers:'block',isMobile:viewport.width<600,hasTouch:viewport.width<1200});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  try{await page.goto(base,{waitUntil:'networkidle'});await page.waitForFunction(()=>window.AIZANOI_OS?.openApp);await fn(page);assert.deepEqual(errors,[]);}finally{await browser.close();}
}
async function open(page){await page.evaluate(()=>window.AIZANOI_OS.openApp('winamp'));await page.locator('[data-wa-load-library]').waitFor({state:'visible'});}
async function count(page,n){await page.waitForFunction(expected=>document.querySelectorAll('[data-wa-item]').length===expected,n);}
async function playing(page,path){await page.waitForFunction(expected=>{const a=document.querySelector('[data-wa-audio]');return a&&!a.paused&&!a.error&&a.currentTime>0.15&&a.currentSrc.endsWith(expected);},path,{timeout:30000});}

test('all 60 shipped tracks have browser metadata; trusted playback, next/previous and close release media',async()=>withPlayer(async page=>{
  await open(page);await count(page,60);
  const response=await page.request.get(`${base}/js/v3/apps/winamp/assets/library.json`);assert.equal(response.status(),200);
  const {tracks}=await response.json();assert.equal(tracks.length,60);
  assert.deepEqual(await page.locator('[data-wa-item] strong').allTextContents(),tracks.map(t=>t.name));
  assert.equal(await page.locator('[data-wa-audio]').evaluate(a=>a.paused&&!a.getAttribute('src')),true,'fresh library does not autoplay/download audio');
  const metadata=[];
  for(const track of tracks){
    const result=await page.evaluate(track=>new Promise((resolve,reject)=>{
      const audio=new Audio();audio.preload='metadata';
      const timer=setTimeout(()=>{audio.removeAttribute('src');audio.load();reject(new Error(`metadata timeout: ${track.url}`));},30000);
      audio.onloadedmetadata=()=>{clearTimeout(timer);const result={id:track.id,duration:audio.duration};audio.onloadedmetadata=null;audio.removeAttribute('src');audio.load();resolve(result);};
      audio.onerror=()=>{clearTimeout(timer);reject(new Error(`decode failed: ${track.url}`));};audio.src=track.url;
    }),track);
    assert.ok(Math.abs(result.duration-track.duration)<0.3,JSON.stringify(result));metadata.push(result);
  }
  await page.click('[data-wa-item="0"]');await playing(page,tracks[0].url);
  for(let i=1;i<tracks.length;i++){await page.click(`[data-wa-item="${i}"]`);await playing(page,tracks[i].url);}
  await page.click('[data-wa-next]');await playing(page,tracks[0].url);
  await page.click('[data-wa-prev]');await playing(page,tracks[59].url);
  await page.click('[data-wa-item="0"]');await playing(page,tracks[0].url);
  await page.click('[data-wa-next]');await playing(page,tracks[1].url);
  await page.click('[data-wa-prev]');await playing(page,tracks[0].url);
  const evidence=await page.locator('[data-wa-audio]').evaluate(a=>({src:a.currentSrc,time:a.currentTime,duration:a.duration,paused:a.paused,readyState:a.readyState}));
  await page.evaluate(()=>{window.__closedWinampAudio=document.querySelector('[data-wa-audio]');});
  await page.locator('.az-window[data-app-id="winamp"] [data-action="close"]').click();
  await page.waitForTimeout(250);
  const later=[];page.on('request',r=>{if(r.url().includes('/apps/winamp/assets/'))later.push(r.url());});
  await page.waitForTimeout(800);
  assert.deepEqual(await page.evaluate(()=>({paused:window.__closedWinampAudio.paused,src:window.__closedWinampAudio.getAttribute('src')})),{paused:true,src:null});
  assert.deepEqual(later,[]);
  console.log('WINAMP_LIBRARY_PLAYBACK',JSON.stringify({metadataCount:metadata.length,...evidence,noRequestsAfterClose:true}));
}));

test('existing 30-track playlist appends second batch once without changing original order',async()=>withPlayer(async page=>{
  const response=await page.request.get(`${base}/js/v3/apps/winamp/assets/library.json`);
  const {tracks}=await response.json();
  const original=tracks.slice(0,30).map(({id,order,name})=>({source:'library',id,order,name}));
  await page.evaluate(({key,original})=>localStorage.setItem(key,JSON.stringify(original)),{key,original});
  await open(page);await count(page,30);
  assert.match(await page.locator('[data-wa-load-library]').innerText(),/60 tracks/);
  await page.click('[data-wa-load-library]');await count(page,60);
  await page.click('[data-wa-load-library]');await page.waitForFunction(()=>!document.querySelector('[data-wa-load-library]').disabled);
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),tracks.map(({id,order,name})=>({source:'library',id,order,name})));
}));

test('existing Workspace playlist merges library once, persists removal/reorder and respects clear on reopen',async()=>withPlayer(async page=>{
  await page.evaluate(async playlistKey=>{
    const fs=await import('/js/v3/workspace/fs.js');
    const node=await fs.createFile({name:'Owner local track.wav',parent:fs.MUSIC_ID,blob:new Blob(['local'],{type:'audio/wav'}),mime:'audio/wav'});
    localStorage.setItem(playlistKey,JSON.stringify([{source:'workspace',id:node.id,name:node.name}]));
  },key);
  await open(page);await count(page,1);
  await page.click('[data-wa-load-library]');await count(page,61);
  await page.click('[data-wa-load-library]');await page.waitForFunction(()=>!document.querySelector('[data-wa-load-library]').disabled);await count(page,61);
  await page.click('[data-wa-move-up="2"]');
  assert.match(await page.locator('[data-wa-item="1"]').innerText(),/enter the east/);
  await page.click('[data-wa-remove="2"]');await count(page,60);
  await page.locator('.az-window[data-app-id="winamp"] [data-action="close"]').click();
  await open(page);await count(page,60);
  assert.match(await page.locator('[data-wa-item="0"]').innerText(),/Owner local track/);
  await page.click('[data-wa-clear]');await count(page,0);
  await page.locator('.az-window[data-app-id="winamp"] [data-action="close"]').click();await open(page);await count(page,0);
  assert.equal(await page.evaluate(async()=>{const fs=await import('/js/v3/workspace/fs.js');return (await fs.childrenOf(fs.MUSIC_ID)).some(n=>n.name==='Owner local track.wav');}),true,'clear never deletes Workspace files');
  await page.click('[data-wa-load-library]');await count(page,60);
}));

for(const width of [834,390,320])test(`library controls reachable at ${width}px`,async()=>withPlayer(async page=>{
  await open(page);await count(page,60);
  assert.ok(await page.locator('[data-wa-load-library]').isVisible());
  assert.equal(await page.locator('.az-winamp').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.click('[data-wa-play]');await playing(page,'01-QDS6xS6uo1I.m4a');
},{width,height:900}));

async function scrollMetrics(page){return page.locator('[data-wa-playlist]').evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scroll:el.scrollHeight,width:el.clientWidth,scrollWidth:el.scrollWidth,touch:getComputedStyle(el).touchAction,chain:(()=>{const chain=[];for(let n=el;n&&n!==document.body;n=n.parentElement){const c=getComputedStyle(n);chain.push({class:n.className,height:n.clientHeight,scroll:n.scrollHeight,overflow:c.overflow,minHeight:c.minHeight});}return chain;})()}));}
async function wheelPlaylist(page,direction){
  const list=page.locator('[data-wa-playlist]');
  await list.hover();await page.mouse.wheel(0,direction*10000);
  await page.waitForFunction(d=>{const el=document.querySelector('[data-wa-playlist]');return d>0?el.scrollTop>0&&Math.abs(el.scrollHeight-el.clientHeight-el.scrollTop)<2:el.scrollTop===0;},direction,{timeout:5000});
}
async function assertReachable(page,selector){
  assert.equal(await page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect(),parent=el.closest('.az-window-body').getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.top>=parent.top-1&&r.bottom<=parent.bottom+1&&r.left>=parent.left-1&&r.right<=parent.right+1&&!!hit&&(el===hit||el.contains(hit));}),true,`${selector} is inside window and hit-testable`);
}
for(const width of [1280,834,390,320])test(`playlist wheel reaches track 60 and returns to 1 at ${width}px`,async()=>withPlayer(async page=>{
  await open(page);await count(page,60);await page.waitForTimeout(400);
  const before=await scrollMetrics(page);console.log('WINAMP_SCROLL_BEFORE',width,JSON.stringify(before));
  assert.ok(before.scroll>before.height,'playlist must be a bounded scroll area, not full-content height');
  await wheelPlaylist(page,1);await assertReachable(page,'[data-wa-item="59"]');await assertReachable(page,'[data-wa-play]');
  const bottom=await scrollMetrics(page);assert.ok(bottom.scrollWidth<=bottom.width+1,'no horizontal clipping');
  await wheelPlaylist(page,-1);await assertReachable(page,'[data-wa-item="0"]');await assertReachable(page,'[data-wa-load-library]');
  if(width===1280){
    // Exercise the canonical window manager's resize and maximize/restore paths.
    const windowEl=page.locator('.az-window[data-app-id="winamp"]');
    const initial=await windowEl.boundingBox();
    await windowEl.locator('[data-action="menu"]').click();await page.locator('[data-window-command="resize"]').click();
    await page.keyboard.press('Shift+ArrowUp');await page.keyboard.press('Shift+ArrowUp');await page.keyboard.press('Shift+ArrowRight');await page.keyboard.press('Enter');
    assert.ok((await windowEl.boundingBox()).height<initial.height,'window actually resized');
    await wheelPlaylist(page,1);await assertReachable(page,'[data-wa-item="59"]');await assertReachable(page,'[data-wa-play]');await wheelPlaylist(page,-1);
    await windowEl.locator('[data-action="menu"]').click();await page.locator('[data-window-command="maximize"]').click();await page.waitForTimeout(400);
    assert.match(await windowEl.getAttribute('class'),/is-maximized/);
    await wheelPlaylist(page,1);await assertReachable(page,'[data-wa-item="59"]');await wheelPlaylist(page,-1);
    await windowEl.locator('[data-action="menu"]').click();await page.locator('[data-window-command="maximize"]').click();await page.waitForTimeout(400);await assertReachable(page,'[data-wa-play]');
  }
  if(width<600){
    const session=await page.context().newCDPSession(page),box=await page.locator('[data-wa-playlist]').boundingBox();
    const x=box.x+box.width/2;
    for(const direction of [1,-1]){
      for(let swipe=0;swipe<25;swipe++){
        const state=await scrollMetrics(page);if(direction>0?state.top>=state.scroll-state.height-1:state.top===0)break;
        const start=direction>0?box.y+box.height-20:box.y+20,end=direction>0?box.y+20:box.y+box.height-20;
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:start}]});
        for(let i=1;i<=12;i++){await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:start+(end-start)*i/12}]});await page.waitForTimeout(16);}
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        // Native touch momentum must settle before the next gesture reverses it.
        await page.waitForFunction(()=>{const el=document.querySelector('[data-wa-playlist]'),now=performance.now();const previous=window.__waTouchSettle;if(!previous||previous.top!==el.scrollTop){window.__waTouchSettle={top:el.scrollTop,time:now};return false;}return now-previous.time>200;});
      }
      const state=await scrollMetrics(page);assert.ok(direction>0?state.top>=state.scroll-state.height-1:state.top===0,`touch reaches ${direction>0?'bottom':'top'}: ${JSON.stringify(state)}`);
      await assertReachable(page,direction>0?'[data-wa-item="59"]':'[data-wa-item="0"]');await assertReachable(page,'[data-wa-play]');
    }
    assert.equal((await scrollMetrics(page)).touch,'pan-y');
  }
  assert.equal(await page.locator('[data-wa-item]').count(),60);
  console.log('WINAMP_SCROLL_PASS',JSON.stringify({width,before,bottom,after:await scrollMetrics(page)}));
},{width,height:740}));

test('closing during a pending library load aborts and cannot repopulate a closed player',async()=>withPlayer(async page=>{
  let release;const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/apps/winamp/assets/library.json',async route=>{await gate;try{await route.continue();}catch(_){/* closed request */}});
  await open(page);await page.waitForFunction(()=>document.querySelector('[data-wa-load-library]').disabled);
  await page.locator('.az-window[data-app-id="winamp"] [data-action="close"]').click();release();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('[data-wa-audio]').count(),0);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
}));

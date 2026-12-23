// Runs the real Mağaza Stüdyosu engine and interface (in the small stub DOM), not its source text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';
import { Simulasyon, KATEGORILER } from '../frontend/arcade/magaza-studyosu/engine/sim.js';

const ROOT = new URL('../frontend/arcade/magaza-studyosu/', import.meta.url);
const pieces = (sim) => KATEGORILER.reduce((n, k) => n + sim.d.depo[k.id]
  + sim.d.magazalar.reduce((a, m) => a + m.stok[k.id].adet + (m.stok[k.id].depo || 0) + m.siparisler.filter((x) => x.kat === k.id).reduce((b, x) => b + x.adet, 0)
    + m.musteriler.reduce((b, c) => b + c.sepet.filter((x) => x.kat === k.id).length, 0), 0), 0);
const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${text}: ${a} vs ${b}`);

test('closing a store mid-day keeps every garment and books the sales made so far', () => {
  const sim = new Simulasyon({});
  sim.gunIlerle(12);
  // A delivery on the road, and an open day with shoppers inside.
  assert.ok(sim.manuelSevk('M1', KATEGORILER[0].id, 40).ok);
  while (!(sim.magaza('M1').musteriler.some((c) => c.sepet.length) && sim.magaza('M1').gun.islem > 5)) sim.adim();
  const store = sim.magaza('M1'); const before = pieces(sim);
  const sales = store.gun.ciro, sold = store.gun.islem, monthBefore = sim.d.finansAy.magaza.M1.ciro;
  assert.ok(store.siparisler.length && sales > 0);
  assert.ok(sim.magazaKapat('M1').ok);
  assert.equal(pieces(sim), before, 'stock on the road and in baskets returns to the depot');
  assert.deepEqual([store.siparisler.length, store.kabinKuyruk.length, store.kabinDolu.length], [0, 0, 0]);
  const day = sim.d.gun; const monthCount = store.ay.islem;
  while (sim.d.gun === day) sim.adim();
  near(sim.d.finansAy.magaza.M1.ciro, monthBefore + sales, 'the ledger holds the last morning');
  assert.equal(store.ay.islem, monthCount + sold);
  assert.equal(store.gunluk.at(-1).gun, day);
  const others = sim.aktifMagazalar().reduce((n, m) => n + m.gunluk.at(-1).ciro, 0);
  assert.ok(Math.abs(sim.d.seri.gunluk.at(-1).ciro - others - sales) < 1, 'the chain total of that day includes it'); // store rows are rounded
  sim.gunIlerle(1);
  near(sim.d.finansAy.magaza.M1.ciro, monthBefore + sales, 'and it is booked once');
});

test('a closed store gets a report for its closing month only', () => {
  const sim = new Simulasyon({});
  while (sim.d.tarih.slice(5) !== '01-30') sim.gunIlerle(1);
  sim.adim(); sim.magazaKapat('M2');
  while (sim.d.tarih.slice(5) !== '03-02') sim.gunIlerle(1);
  assert.deepEqual(sim.magaza('M2').aylik.map((x) => x.ay.slice(5)), ['01']);
});

test('one set of opening hours drives the clock, the day length and the rota', () => {
  for (const [open, close, first, hours] of [[10, 22, '10:00', 12], [0, 22, '06:00', 16], ['', '', '10:00', 12], [9.5, 18, '10:00', 8], [20, 8, '20:00', 1], [NaN, 30, '10:00', 14]]) {
    const sim = new Simulasyon({});
    sim.ayar.vardiya.acilis = open; sim.ayar.vardiya.kapanis = close;
    sim.gunIlerle(1);
    assert.equal(sim.saatMetni(), first, `${open}-${close}`);
    let ticks = 0; const day = sim.d.gun; while (sim.d.gun === day) { sim.adim(); ticks++; }
    assert.equal(ticks, hours * 12);
    const start = Number(first.slice(0, 2));
    for (const k of Object.values(sim.d.kisiler)) if (k.vardiya) assert.ok(k.vardiya.bas >= start && k.vardiya.bit <= start + hours);
  }
});

test('typed amounts are bounded before they cost money or enter the model', () => {
  const sim = new Simulasyon({}); sim.gunIlerle(2);
  const orders = sim.d.depoSiparis.length;
  for (const bad of [NaN, '', 'abc', -5, 0]) assert.ok(sim.manuelSiparis(KATEGORILER[0].id, bad).hata);
  assert.equal(sim.d.depoSiparis.length, orders);
  assert.ok(sim.manuelSiparis(KATEGORILER[0].id, 10.4).ok); assert.equal(sim.d.depoSiparis.at(-1).adet, 10);

  const store = sim.magaza('M1'); const cash = sim.d.marka.kasa, rooms = store.kabin;
  assert.equal(sim.magazaGuncelle('M1', { kabin: 10 }).maliyet, (6 - rooms) * 1800, 'only the six rooms that fit are charged');
  assert.equal(store.kabin, 6); assert.equal(store.yerlesim.kabinler.length, 6); assert.equal(sim.d.marka.kasa, cash - (6 - rooms) * 1800);
  sim.magazaGuncelle('M1', { kiraAylik: '', norm: { SD: -4 } });
  assert.ok(store.kiraAylik > 0); assert.equal(store.norm.SD, 0);

  const day = sim.d.tarih;
  for (const kp of [{ oran: 1.5 }, { oran: NaN }, { oran: 0 }, { baslangic: '' }, { bitis: '2000-01-01' }]) assert.ok(sim.kampanyaEkle({ baslangic: day, bitis: day, oran: 0.2, ...kp }).hata);
  assert.ok(sim.kampanyaEkle({ baslangic: day, bitis: day, oran: 0.2 }).ok);
  sim.rakipEkle({ yer: 'Y2', ad: 'A<b>', cekim: '', fiyat: 0 });
  assert.deepEqual([sim.d.rakipler.at(-1).ad, sim.d.rakipler.at(-1).cekim, sim.d.rakipler.at(-1).fiyat], ['Ab', 1, 0.2]);
  sim.gunIlerle(3); assert.ok(Number.isFinite(sim.d.marka.kasa));
});

test('a crafted save file cannot bring markup into the page, and an own save is untouched', () => {
  const sim = new Simulasyon({}); sim.gunIlerle(8);
  const own = sim.kaydet(); assert.equal(Simulasyon.yukle(own).kaydet(), own);
  for (const save of [own.replace('Forum Kotyaion AVM', '<img src=x>'), own.replace('Forum Kotyaion AVM', '\\u003cimg src=x\\u003e')]) {
    assert.doesNotMatch(Simulasyon.yukle(save).kaydet(), /[<>]/);
  }
});

/* ---- interface ---- */
let turn = 0;
async function openStudio({ blocked = false, reducedMotion = false } = {}) {
  const web = createWindow({ reducedMotion });
  const { window, document } = web;
  const html = readFileSync(new URL('index.html', ROOT), 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  if (blocked) Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  const names = ['window', 'document', 'localStorage', 'location', 'performance', 'requestAnimationFrame', 'getComputedStyle', 'MutationObserver', 'confirm'];
  window.MutationObserver = class { observe() {} }; window.confirm = () => true;
  const old = names.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
  for (const n of names) Object.defineProperty(globalThis, n, { configurable: true, get: () => window[n] });
  const restore = () => { for (const [n, d] of old) if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; };
  try { const { app } = await import(`${new URL('ui/app.js', ROOT)}?t=${++turn}`); return { ...web, app, restore }; } catch (error) { restore(); throw error; }
}
const nextTurn = () => new Promise((resolve) => { setImmediate(resolve); });

test('the studio opens and saves fail softly when the browser blocks storage', async () => {
  const page = await openStudio({ blocked: true });
  try {
    assert.ok(page.app.sim); assert.ok(page.document.querySelector('#g-kpi').children.length > 0);
    page.app.yukle();
    assert.match(page.document.querySelector('#bildirim').textContent, /Kayıt bulunamadı/);
  } finally { page.restore(); }
});

test('every panel draws, and keyboard focus survives the live refresh', async () => {
  const page = await openStudio(); const { app, document } = page;
  try {
    app.sim.gunIlerle(70);
    for (const tab of document.querySelectorAll('#sekmeler button')) {
      tab.click(); assert.equal(tab.getAttribute('aria-current'), 'page');
      page.clock.advance(5000); app.panelGuncelle(false);
      for (const canvas of document.querySelectorAll('canvas.grafik')) assert.ok(canvas.getAttribute('aria-label'), `${tab.dataset.sekme} ${canvas.id}`);
    }
    app.sekmeAc('personel');
    const person = document.querySelector('[data-kisi]'); const id = person.dataset.kisi;
    person.focus(); person.click();
    page.clock.advance(5000); app.panelGuncelle(false);
    assert.equal(document.activeElement.dataset.kisi, id);
    // An open choice in the action form is not rebuilt under the player.
    const move = document.querySelector('#pi-tasi'); move.focus();
    page.clock.advance(5000); app.panelGuncelle(false);
    assert.ok(document.querySelector('#pi-tasi') === move);
  } finally { page.restore(); }
});

test('Space pauses after a mouse click but belongs to a button reached with Tab', async () => {
  const page = await openStudio(); const { app, document } = page;
  try {
    const fast = document.querySelector('[data-hiz="4"]');
    page.fire(fast, 'pointerdown'); fast.focus(); fast.click(); assert.equal(app.hiz, 4);
    assert.ok(page.key(' ', { code: 'Space' }).defaultPrevented); assert.equal(app.hiz, 0);
    page.key('Tab');
    assert.ok(!page.key(' ', { code: 'Space' }).defaultPrevented, 'the button keeps its own Space'); assert.equal(app.hiz, 0);
    // Help is a real dialog: focus moves in, shortcuts rest, focus returns.
    const help = document.querySelector('#yardim-btn'); help.focus(); help.click();
    assert.equal(document.activeElement.id, 'yardim-kapat');
    page.key('5'); assert.equal(app.sekme, 'genel');
    page.key('Escape'); assert.equal(document.activeElement.id, 'yardim-btn');
  } finally { page.restore(); }
});

test('fast forward runs once at a time and always lifts its curtain', async () => {
  const page = await openStudio(); const { app, document } = page; const curtain = document.querySelector('#ilerleme');
  const flush = async (work) => { let done = false; work.finally(() => { done = true; }); while (!done) { page.clock.advance(1); await nextTurn(); } };
  try {
    const day = app.sim.d.gun; app.hiz = 4;
    const first = app.hizliIleri(3), second = app.hizliIleri(3);
    await flush(Promise.all([first, second]));
    assert.equal(app.sim.d.gun, day + 3); assert.equal(app.hiz, 4);
    app.sim.gunIlerle = () => { throw new Error('boom'); };
    await flush(app.hizliIleri(2));
    assert.ok(curtain.classList.contains('gizli')); assert.equal(app.hiz, 4); assert.equal(app.mesgul, false);
    assert.match(document.querySelector('#bildirim').textContent, /boom/);
  } finally { page.restore(); }
});

test('an emptied or out-of-range setting goes back to a usable number', async () => {
  const page = await openStudio(); const { app, document } = page;
  const type = (path, value) => { const box = document.querySelector(`[data-yol="${path}"]`); box.value = value; page.fire(box, 'change'); return box.value; };
  try {
    app.sekmeAc('admin');
    assert.equal(type('satin_alma.kapsama_gun_hedef', ''), String(app.sim.ayar.satin_alma.kapsama_gun_hedef));
    assert.ok(app.sim.ayar.satin_alma.kapsama_gun_hedef > 0);
    assert.equal(type('marka.merkez_gider_aylik', '-900'), '0');
    assert.equal(type('musteri.fiyat_esnekligi', '-2.4'), '-2.4');
    assert.equal(type('vardiya.acilis', '3'), '6');
  } finally { page.restore(); }
});

test('adding a second experiment step keeps what was typed in the first', async () => {
  const page = await openStudio(); const { app, document } = page;
  try {
    app.sekmeAc('lab');
    const pick = document.querySelector('#l-ekle-tur'); pick.value = 'sd_ekle'; document.querySelector('#l-ekle').click();
    document.querySelector('#l-mud [name="n"]').value = '3';
    pick.value = 'fiyat'; document.querySelector('#l-ekle').click();
    assert.equal(document.querySelector('#l-mud [name="n"]').value, '3');
  } finally { page.restore(); }
});

test('the city map repaints at the pace of its numbers, and at once when its layer changes', async () => {
  const { HaritaCizici } = await import('../frontend/arcade/magaza-studyosu/ui/cizim.js');
  let paints = 0;
  const context = new Proxy({}, { get: (_, key) => key === 'clearRect' ? () => { paints++; } : key === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop() {} }), set: () => true });
  const canvas = { clientWidth: 400, clientHeight: 260, width: 0, height: 0, getContext: () => context };
  const before = { document: globalThis.document, window: globalThis.window };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const map = new HaritaCizici(canvas);
    const sim = { d: { sehir: { ilceler: [], yerler: [] }, magazalar: [], rakipler: [], marka: { bilinirlik: {} } } };
    for (let time = 0; time < 900; time += 16) map.ciz(sim, {}, time);
    assert.equal(paints, 2);
    map.ciz(sim, { katman: 'bilinirlik' }, 901);
    assert.equal(paints, 3);
  } finally { Object.assign(globalThis, before); }
});

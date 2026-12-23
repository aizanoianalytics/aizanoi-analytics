// Runs the real Aizanoi Store Studio (second version) engine in Node, plus the map
// painter: the rules the studio promises are checked against the simulation itself,
// not against its source text.
//
// First version note: this file used to drive the old single-document interface in
// the stub DOM (fixtures/arcade-mini-dom.mjs). Version 2 is a different app — two
// languages, an IndexedDB save, a module-worker preview and a WebGL shop floor — so
// the panels moved to tests/browser/magaza-studyosu.test.mjs and the engine rules
// below keep their old names and intent:
//   * closing a store mid-day books the morning once and keeps every garment;
//   * a closed store is reported for its closing month only;
//   * one set of opening hours drives clock, day length and rota;
//   * typed amounts are bounded before they cost money;
//   * a crafted save cannot bring markup into the page;
//   * the city map repaints at the pace of its numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulasyon, KATEGORILER } from '../frontend/arcade/magaza-studyosu/engine/sim.js';
import { sayiAl } from '../frontend/arcade/magaza-studyosu/engine/rng.js';

const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${text}: ${a} vs ${b}`);
const pieces = (sim) => KATEGORILER.reduce((n, k) => n + sim.d.depo[k.id]
  + sim.d.magazalar.reduce((a, m) => a + m.stok[k.id].adet + (m.stok[k.id].depo || 0) + (m.stok[k.id].kabin || 0)
    + m.siparisler.filter((x) => x.kat === k.id).reduce((b, x) => b + x.adet, 0)
    + [...m.musteriler, ...m.kuyruk, ...(m.kabinKuyruk || [])].reduce((b, c) => b + (c.sepet || []).filter((x) => x.kat === k.id).length
      + (c.durum === 'kabin' && c.kat === k.id ? (c.denenen || 0) : 0), 0), 0), 0);

test('sayiAl turns empty, missing and non-numeric fields into bounded numbers', () => {
  assert.equal(sayiAl('', 10, 6, 20), 10);
  assert.equal(sayiAl(undefined, 10, 6, 20), 10);
  assert.equal(sayiAl('abc', 10, 6, 20), 10);
  assert.equal(sayiAl(true, 10, 6, 20), 10);
  assert.equal(sayiAl('3', 10, 6, 20), 6);
  assert.equal(sayiAl('44', 10, 6, 20), 20);
  assert.equal(sayiAl(12.4, 10, 6, 20), 12.4);
});

test('closing a store mid-day keeps every garment and books the sales made so far', () => {
  const sim = new Simulasyon({});
  sim.gunIlerle(12);
  const store = sim.magaza('M1');
  // A delivery on the road, and an open day with shoppers inside.
  assert.ok(sim.manuelSevk('M1', KATEGORILER[0].id, 40).ok);
  assert.ok(store.siparisler.length);
  let guard = 0;
  while (!(store.musteriler.some((c) => (c.sepet || []).length) && store.gun.ciro > 0) && guard++ < 400000) sim.adim();
  assert.ok(store.gun.ciro > 0, 'the store sold something this morning');
  assert.ok(store.musteriler.length > 0, 'shoppers are inside');
  const before = pieces(sim), sales = store.gun.ciro, day = sim.d.gun;
  const monthBefore = sim.d.finansAy.magaza.M1?.ciro || 0;
  assert.ok(sim.magazaKapat('M1').ok);
  assert.equal(pieces(sim), before, 'stock on the road and in baskets returns to the depot');
  assert.deepEqual([store.siparisler.length, store.kuyruk.length, store.kabinDolu.length, store.kabinKuyruk.length, store.musteriler.length], [0, 0, 0, 0, 0]);
  while (sim.d.gun === day) sim.adim();
  near(sim.d.finansAy.magaza.M1.ciro, monthBefore + sales, 'the ledger holds the last morning');
  sim.gunIlerle(1);
  near(sim.d.finansAy.magaza.M1.ciro, monthBefore + sales, 'and it is booked once');
});

test('a closed store gets a report for its closing month only', () => {
  const sim = new Simulasyon({});
  while (sim.d.tarih.slice(5) !== '01-30') sim.gunIlerle(1);
  sim.adim();
  assert.ok(sim.magazaKapat('M2').ok);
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
    for (const k of Object.values(sim.d.kisiler)) if (k.vardiya) assert.ok(k.vardiya.bas >= start && k.vardiya.bit <= start + hours, `${k.vardiya.bas}-${k.vardiya.bit}`);
  }
});

test('typed amounts are bounded before they cost money or enter the model', () => {
  const sim = new Simulasyon({}); sim.gunIlerle(2);
  const orders = sim.d.depoSiparis.length;
  for (const bad of [NaN, '', 'abc', -5, 0]) assert.ok(sim.manuelSiparis(KATEGORILER[0].id, bad).hata, String(bad));
  assert.equal(sim.d.depoSiparis.length, orders);
  assert.ok(sim.manuelSiparis(KATEGORILER[0].id, 10.4).ok); assert.equal(sim.d.depoSiparis.at(-1).adet, 10);

  const store = sim.magaza('M1'); const cash = sim.d.marka.kasa, rooms = store.kabin;
  assert.equal(sim.magazaGuncelle('M1', { kabin: 10 }).maliyet, (6 - rooms) * 1800, 'only the six rooms that fit are charged');
  assert.equal(store.kabin, 6); assert.equal(store.yerlesim.kabinler.length, 6); assert.equal(sim.d.marka.kasa, cash - (6 - rooms) * 1800);
  sim.magazaGuncelle('M1', { kiraAylik: '', norm: { SD: -4 } });
  assert.ok(store.kiraAylik > 0); assert.equal(store.norm.SD, 0);

  const day = sim.d.tarih;
  for (const kp of [{ oran: 1.5 }, { oran: NaN }, { oran: 0 }, { baslangic: '' }, { bitis: '2000-01-01' }]) assert.ok(sim.kampanyaEkle({ baslangic: day, bitis: day, oran: 0.2, ...kp }).hata, JSON.stringify(kp));
  assert.ok(sim.kampanyaEkle({ baslangic: day, bitis: day, oran: 0.2 }).ok);
  sim.rakipEkle({ yer: 'Y2', ad: 'A<b>', cekim: '', fiyat: 0 });
  assert.deepEqual([sim.d.rakipler.at(-1).ad, sim.d.rakipler.at(-1).cekim, sim.d.rakipler.at(-1).fiyat], ['Ab', 1, 0.2]);
  sim.gunIlerle(3); assert.ok(Number.isFinite(sim.d.marka.kasa));
});

test('a crafted save file cannot bring markup into the page, and an own save is untouched', () => {
  const sim = new Simulasyon({}); sim.gunIlerle(8);
  const own = sim.kaydet();
  assert.equal(Simulasyon.yukle(own).kaydet(), own);
  const name = sim.magaza('M1').ad;
  assert.ok(own.includes(name), 'the store name is inside the save');
  for (const save of [own.replace(name, '<img src=x>'), own.replace(name, '\\u003cimg src=x\\u003e')]) {
    assert.doesNotMatch(Simulasyon.yukle(save).kaydet(), /[<>]/);
  }
});

test('an old save without the newer settings still loads and runs', () => {
  const sim = new Simulasyon({}); sim.gunIlerle(5);
  const d = JSON.parse(sim.kaydet());
  delete d.ayar.vardiya; delete d.dil;
  const loaded = Simulasyon.yukle(JSON.stringify(d));
  assert.equal(loaded.d.magazalar.length, 3);
  assert.ok(Number.isFinite(loaded.ayar.vardiya.acilis));
  loaded.gunIlerle(1);
  assert.equal(loaded.d.gun, d.gun + 1);
});

test('the city map repaints at the pace of its numbers, and at once when its layer changes', async () => {
  const { HaritaCizici } = await import('../frontend/arcade/magaza-studyosu/ui/harita.js');
  let paints = 0;
  // The cached base layer is drawn on its own canvas; only the visible map counts.
  const quiet = new Proxy({}, { get: (_, key) => key === 'measureText' ? () => ({ width: 10 }) : () => ({ addColorStop() {} }), set: () => true });
  const context = new Proxy({}, {
    get: (_, key) => key === 'drawImage' ? () => { paints++; }
      : key === 'measureText' ? () => ({ width: 10 })
        : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} })
          : () => ({}),
    set: () => true,
  });
  const canvas = { clientWidth: 400, clientHeight: 260, width: 0, height: 0, getContext: () => context };
  const before = { document: globalThis.document, window: globalThis.window };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.document = {
    documentElement: { dataset: { tema: 'koyu' } },
    createElement: () => ({ width: 0, height: 0, getContext: () => quiet }),
  };
  try {
    const map = new HaritaCizici(canvas);
    const sim = { d: { gun: 1, sehir: { ilceler: [], yerler: [] }, magazalar: [], rakipler: [], marka: { bilinirlik: {} } } };
    for (let time = 0; time <= 900; time += 16) map.ciz(sim, {}, time);
    assert.equal(paints, 2, 'the map paints about twice a second, not on every frame');
    map.ciz(sim, { katman: 'bilinirlik' }, 901);
    assert.equal(paints, 3, 'a layer change paints at once');
    map.ciz(sim, { katman: 'bilinirlik' }, 1000);
    assert.equal(paints, 3, 'the same layer inside 450 ms does not repaint');
    map.ciz(sim, { katman: 'bilinirlik' }, 1400);
    assert.equal(paints, 4, 'after 450 ms the numbers may have moved: paint again');
  } finally { Object.assign(globalThis, before); }
});

// Mağaza kat planı üreticisi: m², kabin ve kasa sayısından karo ızgarası.
import { KATEGORILER } from './config.js';

export function yerlesimUret(m2, kabin, kasa, rng) {
  const W = Math.round(Math.min(30, Math.max(18, Math.sqrt(m2) * 1.45)));
  const H = Math.round(Math.min(18, Math.max(12, W * 0.62)));
  const kapi = { x: Math.floor(W / 2), y: H - 1 };
  const vitrin = [
    { x: 1, y: H - 2, w: Math.floor(W / 2) - 3 },
    { x: Math.floor(W / 2) + 2, y: H - 2, w: Math.floor(W / 2) - 3 },
  ];
  const depo = { x: 0, y: 0, w: 4, h: 3 };
  const kabinSay = Math.max(1, Math.min(6, Math.round(kabin || 1)));
  const kasaSay = Math.max(1, Math.min(4, Math.round(kasa || 1)));
  const kabinler = [];
  for (let i = 0; i < kabinSay; i++) {
    const kx = Math.max(depo.x + depo.w + 1, W - 2 - i * 2);
    const ky = Math.min(H - 3, 1 + (i >= 5 ? 2 : 0));
    kabinler.push({ x: Math.min(W - 2, kx), y: ky });
  }
  const kasalar = [];
  for (let i = 0; i < kasaSay; i++) {
    const cy = Math.min(H - 3, 5 + i * 2);
    kasalar.push({ x: 1, y: cy });
  }
  // Raf adaları: orta alan; kategori sırası satış ağırlığına göre
  const raflar = [];
  const katlar = KATEGORILER.map((k) => k.id);
  let ki = 0;
  for (let y = 4; y <= H - 5; y += 3) {
    for (let x = 5; x <= W - 5; x += 4) {
      raflar.push({ x, y, w: 2, kat: katlar[ki % katlar.length], tur: 'ada' });
      ki++;
    }
  }
  // Duvar rafları (sağ duvar ve üst duvar)
  for (let y = 4; y <= H - 5; y += 2) { raflar.push({ x: W - 2, y, w: 1, kat: katlar[ki % katlar.length], tur: 'duvar' }); ki++; }
  for (let x = 6; x < W - 2 - kabin * 2; x += 3) { raflar.push({ x, y: 1, w: 2, kat: katlar[ki % katlar.length], tur: 'duvar' }); ki++; }
  return { W, H, kapi, vitrin, depo, kabinler, kasalar, raflar };
}

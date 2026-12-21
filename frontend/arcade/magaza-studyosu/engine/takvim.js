// Takvim, özel günler ve hava (Markov zinciri; senaryo değil, durumdan doğar).
import { clamp } from './rng.js';

export const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const AY_ADLARI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export function tarihEkle(iso, gun) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + gun);
  return d.toISOString().slice(0, 10);
}

export function tarihBilgi(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  const ay = d.getUTCMonth() + 1;
  const gun = d.getUTCDate();
  const hg = d.getUTCDay();
  const sezon = ay === 12 || ay <= 2 ? 0 : ay <= 5 ? 1 : ay <= 8 ? 2 : 3; // kış, ilkbahar, yaz, sonbahar
  return { iso, yil: d.getUTCFullYear(), ay, gun, hg, sezon, ayAnahtar: iso.slice(0, 7), md: iso.slice(5) };
}

export function insanTarih(iso) {
  const t = tarihBilgi(iso);
  return `${t.gun} ${AY_ADLARI[t.ay - 1]} ${t.yil}, ${GUN_ADLARI[t.hg]}`;
}

// Haftanın günü trafik çarpanı (hafta sonu yüksek) [L: perakende trafik desenleri]
export const HAFTA_CARPANI = [1.32, 0.82, 0.84, 0.88, 0.92, 1.08, 1.45];

// Saatlik trafik profili (10:00–22:00), AVM ve cadde ayrı [L]
export const SAAT_PROFILI = {
  avm: [0.45, 0.6, 0.8, 0.95, 1.05, 1.1, 1.15, 1.2, 1.25, 1.2, 1.0, 0.7],
  cadde: [0.55, 0.75, 0.95, 1.15, 1.1, 1.0, 1.05, 1.15, 1.2, 1.0, 0.7, 0.45],
  outlet: [0.5, 0.75, 1.0, 1.2, 1.25, 1.2, 1.15, 1.1, 1.0, 0.85, 0.6, 0.4],
};

// Özel gün yok: her gün normaldir (2026-12-20 kararı). Yılbaşı alışverişi, Efsane Cuma, bayramlar vb. ayrı günlere yığılmaz;
// etkileri gerçek aylık mevsim endeksinin içinde ayın tüm günlerine eşit yayılmış olarak durur (sim.js MEVSIM_DUZ).
// Fonksiyon eski çağrılar ve kayıtlar için boş liste döner.
export function ozelGun() {
  return [];
}

const HAVA_TURLERI = ['gunesli', 'bulutlu', 'yagmur', 'firtina', 'kar', 'sicak'];
export const HAVA_AD = { gunesli: 'Güneşli', bulutlu: 'Bulutlu', yagmur: 'Yağmurlu', firtina: 'Fırtına', kar: 'Karlı', sicak: 'Sıcak dalgası' };
export const HAVA_SIMGE = { gunesli: '☀', bulutlu: '☁', yagmur: '🌧', firtina: '⛈', kar: '❄', sicak: '🔥' };
const MEVSIM_SICAKLIK = [5, 7, 10, 15, 20, 25, 29, 29, 25, 19, 12, 7];

// Bir önceki havaya bağlı geçiş (kalıcılık) + mevsim olasılıkları.
export function havaUret(rng, iso, onceki) {
  const t = tarihBilgi(iso);
  const kis = t.sezon === 0, yaz = t.sezon === 2;
  const taban = {
    gunesli: yaz ? 0.55 : kis ? 0.2 : 0.35,
    bulutlu: kis ? 0.33 : 0.3,
    yagmur: kis ? 0.22 : yaz ? 0.06 : 0.25,
    firtina: kis ? 0.06 : 0.04,
    kar: kis ? 0.14 : 0,
    sicak: yaz ? 0.12 : 0,
  };
  if (onceki && taban[onceki.tur] > 0) taban[onceki.tur] += 0.35; // kalıcılık
  const tur = rng.weighted(HAVA_TURLERI, (h) => taban[h]);
  let sicaklik = MEVSIM_SICAKLIK[t.ay - 1] + rng.normal(0, 3);
  if (tur === 'kar') sicaklik = Math.min(sicaklik, 1);
  if (tur === 'sicak') sicaklik = Math.max(sicaklik, 35);
  if (tur === 'yagmur' || tur === 'firtina') sicaklik -= 2;
  return { tur, sicaklik: Math.round(sicaklik) };
}

// Hava → mağazaya gelen trafik çarpanı (konum türüne göre) [L: Badorf & Hoberg 2020; Murray vd. 2010]
export function havaTrafik(hava, konumTuru) {
  const sokak = konumTuru === 'cadde';
  switch (hava.tur) {
    case 'yagmur': return sokak ? 0.8 : konumTuru === 'avm' ? 1.06 : 0.9;
    case 'firtina': return sokak ? 0.6 : konumTuru === 'avm' ? 0.95 : 0.75;
    case 'kar': return sokak ? 0.65 : 0.85;
    case 'sicak': return sokak ? 0.82 : konumTuru === 'avm' ? 1.1 : 0.85;
    case 'bulutlu': return 1.0;
    default: return sokak ? 1.05 : 0.98;
  }
}

// Hava → kategori talebi (soğukta dış giyim artar)
export function havaKategori(hava, katId) {
  const s = hava.sicaklik;
  if (katId === 'dis' || katId === 'triko') return clamp(1 + (14 - s) * 0.035, 0.4, 1.8);
  if (katId === 'elbise') return clamp(1 + (s - 18) * 0.025, 0.5, 1.5);
  return 1;
}

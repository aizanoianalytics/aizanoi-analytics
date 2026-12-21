// Toplu perakende kalibrasyon istatistikleri — düz ES modülü (eski tarayıcılar ve katı MIME sunucuları ile tam uyumlu).
// data/kalibrasyon.json ile birebir senkrondur; kişisel veri veya gerçek marka adı içermez.
export default {
  "_kaynak": "Toplu perakende istatistikleri ve akademik literatür kalibrasyonu (2023-01..2026-02); kişisel veri içermez. Para birimi GBP (aylık ECB GBP/TRY ortalaması).",
  "ciro_aylik_gbp": { "p10": 20046, "p25": 28132, "p50": 41113, "p75": 60140, "p90": 87482 },
  "ciro_marka_medyan_gbp": { "outlet": 57818, "ana": 42806, "genc": 31846, "luks": 51074 },
  "ciro_konum_medyan_gbp": { "avm": 40458, "cadde": 46023 },
  "mevsim_endeksi": { "1": 1.12, "2": 0.96, "3": 0.82, "4": 0.88, "5": 1.06, "6": 1.06, "7": 1.03, "8": 0.94, "9": 0.80, "10": 1.06, "11": 1.10, "12": 1.19 },
  "kadro": { "sd_p10": 3, "sd_p50": 5, "sd_p90": 7, "my_ort": 1.01, "mm_ort": 0.97, "pt_payi": 0.15, "kadin_payi": 0.92 },
  "hgo": { "p10": 0.73, "p50": 0.97, "p90": 1.23 },
  "ayrilma_aylik": { "toplam": 0.053, "gonullu": 0.033 },
  "ciro_fte_basi_gbp": { "p10": 3949, "p50": 6919, "p90": 11383 },
  "ucret_aylik_gbp": {
    "SD": { "ucret": 378, "prim": 92, "yas": 25, "kidem_ay": 8 },
    "MY": { "ucret": 422, "prim": 171, "yas": 30, "kidem_ay": 19 },
    "MM": { "ucret": 505, "prim": 384, "yas": 36, "kidem_ay": 20 }
  },
  "ayrilma_tazminat_payi": 0.091
};

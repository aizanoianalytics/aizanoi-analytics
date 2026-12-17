//! Karo başına doğa durumu: orman örtüsü, tarla toprağı ve mera aşınması.
//!
//! Orman ve mera havuz kaynaktır (`economy.forest`, `livestock.degradation`); kesim ve
//! otlatma kasabaya en yakın yerden başlar. Bu modül havuz düzeyini haritaya o sırayla
//! yayar: açık kalan pay merkeze yakın karolarda kütük/çıplak toprak olarak görünür.
//! Tarla toprağı hane başına gerçek durumdur (`Household::soil_fatigue`).

use super::*;

/// Kesim cephesinin genişliği (sıra payı): bu bantta örtü kütükten tam ormana geçer.
const EDGE: f32 = 0.18;

/// Sıra payı `q`'daki (0 = kasabaya en yakın) karonun örtüsü, havuz düzeyi `level` için.
/// Ortalama örtü havuz düzeyini izler; düşük düzeyde merkeze yakın karolar açılır.
pub(crate) fn cover_at(level: f32, q: f32) -> f32 {
    let deficit = (1.0 - level).clamp(0.0, 1.0);
    let half = EDGE * 0.5 * (deficit / (EDGE * 0.5)).min(1.0);
    let lo = deficit - half;
    let hi = deficit + half;
    if q < lo {
        0.05 + 0.15 * (q / lo.max(1e-3))
    } else if q < hi {
        0.30 + 0.70 * ((q - lo) / (hi - lo).max(1e-3))
    } else {
        1.0
    }
}

impl Sim {
    /// Günlük toprak bakımı (tarla başına). Ekili büyüme mevsiminde toprak yorulur
    /// (kuru havada daha çok); nadas, hasat sonrası anız ve kış onarır; hanenin
    /// hayvanlarının gübresi her gün onarır. Atanan bir kader değil, kullanım sonucudur.
    pub(crate) fn tend_soil(&mut self) {
        // Oranlar 360 günlük yıla göre yazılıdır; kasaba yılı kısa ise ölçeklenir
        // (gübresiz sürekli ekim yılda ~+0.06 yorar, iki büyükbaşın gübresi dengeler).
        let k = 360.0 / crate::DAYS_PER_YEAR as f32;
        let manure = self.manure_by_house();
        let moisture = self.economy.land.moisture.clamp(0.0, 1.0);
        let season = self.season;
        for h in self.homes.iter_mut() {
            if h.field_id.is_none() || h.members == 0 {
                continue;
            }
            let dung = manure.get(&h.house_id).copied().unwrap_or(0.0).min(3.0);
            let cultivated = season <= 1 && h.crop > 0.0;
            let wear = if cultivated { 0.0010 * (1.25 - 0.5 * moisture) } else { 0.0 };
            let rest = match (season, cultivated) {
                (_, true) => 0.0,
                (3, _) => 0.0007,
                (2, _) => 0.0005,
                _ => 0.0022,
            };
            h.soil_fatigue =
                (h.soil_fatigue + k * (wear - rest - 0.00012 * dung)).clamp(0.0, 0.65);
        }
    }

    /// Karoları kasaba merkezine (pazar) uzaklık sırasına dizer; `(karo, sıra payı)`.
    fn ranked_from_center(&self, tiles: &[Tile]) -> Vec<(Tile, f32)> {
        let mut v: Vec<(u32, Tile)> = tiles
            .iter()
            .map(|&t| (self.map.manhattan(t, self.market), t))
            .collect();
        v.sort_unstable();
        let n = v.len().max(1) as f32;
        v.into_iter()
            .enumerate()
            .map(|(i, (_, t))| (t, (i as f32 + 0.5) / n))
            .collect()
    }

    /// Orman karolarının ağaç örtüsü (0..1), havuz düzeyinden.
    pub(crate) fn forest_cover_tiles(&self) -> Vec<(Tile, f32)> {
        let level = self.economy.forest.level();
        self.ranked_from_center(&self.map.forest)
            .into_iter()
            .map(|(t, q)| (t, cover_at(level, q)))
            .collect()
    }

    /// Görüntü için karo başına doğa sağlığı (255 sağlıklı, düşük = kesilmiş/yorgun/aşınmış).
    pub(crate) fn land_condition_tiles(&self) -> Vec<u8> {
        let mut out = vec![255u8; self.map.ground.len()];
        let byte = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
        for (t, c) in self.forest_cover_tiles() {
            out[t as usize] = byte(c);
        }
        let wear = self.livestock.degradation.clamp(0.0, 1.0);
        if wear > 0.0 {
            for (t, q) in self.ranked_from_center(&self.map.pasture_tiles) {
                // Kasabaya yakın mera daha çok çiğnenir.
                let local = (wear * (1.7 - 1.4 * q)).clamp(0.0, 1.0);
                out[t as usize] = byte(1.0 - 0.8 * local);
            }
        }
        for h in self.homes.iter().filter(|h| h.members > 0) {
            if let Some(field) = h.field_id.and_then(|f| self.map.fields.get(f)) {
                let v = byte(h.soil_fertility());
                for &t in field {
                    out[t as usize] = v;
                }
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::cover_at;

    #[test]
    fn ortu_ortalamasi_havuzu_izler_ve_merkezden_acilir() {
        for level in [1.0, 0.8, 0.5, 0.2] {
            let n = 400;
            let mean: f32 = (0..n)
                .map(|i| cover_at(level, (i as f32 + 0.5) / n as f32))
                .sum::<f32>()
                / n as f32;
            assert!((mean - level).abs() < 0.15, "düzey {level}: ortalama {mean}");
        }
        assert!(cover_at(0.5, 0.05) < 0.35);
        assert_eq!(cover_at(0.5, 0.95), 1.0);
        assert_eq!(cover_at(1.0, 0.01), 1.0);
    }
}

//! Toprak duyarlılığı (invariant-based, belirlenimci).
//!
//! Amaç: kurak hava ve tekrarlanan kullanım tarla/ormanı **görünür biçimde**
//! yormak; yağışlı ve boş geçen dönemlerde yavaşça toparlamak. Model saved
//! state'e `[serde(default)]` alanlarla eklenir ve taban çizgisini (1.0) asla
//! toplu çöküşe kaydırmaz: her adım sınırlı, her değer aralıkta tutulur.
//!
//! Hasat olgunluğu (`Snapshot::growth`) ile kalıcı toprak yorgunluğu
//! (`Snapshot::ecology`) ayrı kavramlardır: biçilmiş bir tarla olgunluğu
//! sıfırlanabilir ama toprak hemen "ölmüş" sayılmaz.
use serde::{Deserialize, Serialize};

/// Toprağın görünür durumu. `health` 1.0 = sağlıklı taban, düşük = yorgun.
/// `moisture` 0..1 yakın hava koşullarının yumuşak ortalamasıdır.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct LandCondition {
    #[serde(default = "default_health")]
    pub health: f32,
    #[serde(default = "default_moisture")]
    pub moisture: f32,
}

fn default_health() -> f32 {
    1.0
}
fn default_moisture() -> f32 {
    0.55
}

impl Default for LandCondition {
    fn default() -> Self {
        Self {
            health: default_health(),
            moisture: default_moisture(),
        }
    }
}

/// Havanın nem hedefi (mevsim ve hava tipinden türevlenir; rastgelelik yok).
pub fn moisture_target(season: u32, weather: crate::Weather) -> f32 {
    use crate::Weather::*;
    match (season, weather) {
        (_, Rain | Storm) => 0.88,
        (_, Snow | Fog) => 0.70,
        (_, Cloudy) => 0.58,
        (1 | 2, Clear) => 0.30,
        (_, Clear) => 0.48,
    }
}

/// Toprağın nemini hava hedefine doğru **yavaşça** çeker (0.06/adım).
/// Invariant: sonuç daima 0..1 ve girdiye monoton.
pub fn step_moisture(current: f32, season: u32, weather: crate::Weather) -> f32 {
    let target = moisture_target(season, weather);
    (current + (target - current) * 0.06).clamp(0.0, 1.0)
}

/// Toprak sağlığını yalnızca gerçek kullanım baskısı (`pressure` 0..1) ve
/// kuraklık (`moisture` düşüklüğü) ile yorar; nemli/boş dönemde onarır.
///
/// - Yorgunluk: `0.0035 * pressure * (1 - moisture)` (kuru + ekili).
/// - Toparlanma: `0.0018 * (0.4 + 0.6 * moisture)` (nemli + boşta daha hızlı).
/// - Invariant: `[0.35, 1.0]` aralığı asla aşılmaz; taban 1.0'dan ani düşüş yok.
pub fn step_health(current: f32, moisture: f32, pressure: f32) -> f32 {
    let m = moisture.clamp(0.0, 1.0);
    let p = pressure.clamp(0.0, 1.0);
    let wear = 0.0035 * p * (1.0 - m);
    let heal = 0.0018 * (0.4 + 0.6 * m) * (1.0 - 0.4 * p);
    (current + heal - wear).clamp(0.35, 1.0)
}

impl LandCondition {
    /// Bir günlük güncelleme. `pressure`: ekili tarla oranı (0..1).
    pub fn step(&mut self, season: u32, weather: crate::Weather, pressure: f32) {
        self.moisture = step_moisture(self.moisture, season, weather);
        self.health = step_health(self.health, self.moisture, pressure);
    }

    /// Görüntüye aktarılacak tek bayt: 255 = tam sağlıklı, 0 = çok yorgun.
    pub fn health_byte(&self) -> u8 {
        (self.health.clamp(0.0, 1.0) * 255.0).round().max(0.0) as u8
    }
}

/// Tarla ürününün ecological durumu. Hasat olgunluğundan (`growth`) ayrıdır.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CropCondition {
    /// Olgun / sağlıklı.
    Healthy,
    /// Kuru havada seyrek ve soluk; ürün tutuyor ama stresli.
    Stressed,
    /// Toprak nemi dönüyor, genç ürün yeniden tutuyor.
    Recovering,
    /// Kış / nadas: ekili değil.
    Dormant,
}

/// Tarla karo durumu: olgunluk, mevsim, toprak nemi ve sağlığından türevlenir.
pub fn crop_condition(
    crop: u8,
    season: u32,
    land: &LandCondition,
) -> CropCondition {
    if season == 3 {
        return CropCondition::Dormant;
    }
    let c = crop as f32 / 255.0;
    if land.moisture < 0.42 && c < 0.62 && land.health < 0.92 {
        CropCondition::Stressed
    } else if land.moisture >= 0.55 && c < 0.45 && land.health > 0.78 {
        CropCondition::Recovering
    } else {
        CropCondition::Healthy
    }
}

/// Orman örtüsü durumu: `cover` = ağaç yoğunluğu (0..255).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CoverCondition {
    Thriving,
    Thinning,
    /// Ağaçlar fiilen kesildi: kütük / seyrek örtü gösterilir.
    Stumps,
}

pub fn cover_condition(cover: u8) -> CoverCondition {
    if cover < 40 {
        CoverCondition::Stumps
    } else if cover < 110 {
        CoverCondition::Thinning
    } else {
        CoverCondition::Thriving
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Weather;

    #[test]
    fn nem_ve_saglik_aralikta_ve_deterministik() {
        let mut a = LandCondition::default();
        let mut b = LandCondition::default();
        for season in 0..4 {
            for w in [Weather::Clear, Weather::Rain, Weather::Snow] {
                a.step(season, w, 0.6);
                b.step(season, w, 0.6);
            }
        }
        assert_eq!(a, b, "aynı girdi aynı sonuç");
        assert!((0.0..=1.0).contains(&a.moisture));
        assert!((0.35..=1.0).contains(&a.health));
        assert_eq!(a.health_byte(), (a.health * 255.0).round() as u8);
    }

    #[test]
    fn kurak_ve_yagisli_kontrast() {
        let mut dry = LandCondition::default();
        let mut wet = LandCondition::default();
        for _ in 0..40 {
            dry.step(1, Weather::Clear, 0.9);
            wet.step(1, Weather::Rain, 0.9);
        }
        assert!(
            dry.moisture < 0.42,
            "kurak yaz nemi düşmeli: {}",
            dry.moisture
        );
        assert!(
            wet.moisture > 0.7,
            "yağışlı yaz nemi yükselmeli: {}",
            wet.moisture
        );
        assert!(
            dry.health < wet.health,
            "kurak+ekili toprak yorulmalı: {} vs {}",
            dry.health,
            wet.health
        );
        assert!(
            dry.health >= 0.35,
            "taban çizgisi toplu çöküşe kaymamalı: {}",
            dry.health
        );
    }

    #[test]
    fn toparlanma_ve_hasat_olgunlugu_ayri() {
        let mut land = LandCondition::default();
        for _ in 0..30 {
            land.step(1, Weather::Clear, 0.9);
        }
        let tired = land.health;
        for _ in 0..60 {
            land.step(2, Weather::Rain, 0.0);
        }
        assert!(land.health > tired, "boş + yağışlı dönem toparlamalı");
        // Olgunluk (growth) yüksek olsa bile toprak yorgunluğu ayrı bir sinyal.
        assert_eq!(crop_condition(250, 1, &land), CropCondition::Healthy);
        let stressed_land = LandCondition {
            health: 0.6,
            moisture: 0.2,
        };
        assert_eq!(
            crop_condition(120, 1, &stressed_land),
            CropCondition::Stressed
        );
        assert_eq!(crop_condition(10, 3, &stressed_land), CropCondition::Dormant);
    }

    #[test]
    fn orman_ortusu_kademeleri() {
        assert_eq!(cover_condition(20), CoverCondition::Stumps);
        assert_eq!(cover_condition(80), CoverCondition::Thinning);
        assert_eq!(cover_condition(200), CoverCondition::Thriving);
    }
}

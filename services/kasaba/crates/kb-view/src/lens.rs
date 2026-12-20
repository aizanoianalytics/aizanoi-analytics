//! Harita kipleri (K tuşu): evlerin ve kişilerin üstüne yarı saydam bilgi katmanı.
//!
//! Yalnız sunumdur: değerler canlı simülasyondan okunur, simülasyona hiçbir şey yazılmaz.
//! Ölçekli kiplerde renk renk körü dostu tek yönlü bir paletten (koyu mor → camgöbeği →
//! sarı) gelir; renk tek başına anlam taşımasın diye açıklama kutusu düşük/yüksek uçlarını yazar.
use macroquad::prelude::Color;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Lens {
    #[default]
    Off,
    Wealth,
    Mood,
    Health,
    Reputation,
    Lineage,
}

impl Lens {
    pub const ALL: [Self; 6] = [Self::Off, Self::Wealth, Self::Mood, Self::Health, Self::Reputation, Self::Lineage];
    pub fn next(self) -> Self {
        let i = Self::ALL.iter().position(|&l| l == self).unwrap_or(0);
        Self::ALL[(i + 1) % Self::ALL.len()]
    }
    pub fn from_name(raw: &str) -> Option<Self> {
        Some(match raw.to_lowercase().as_str() {
            "kapali" | "kapalı" | "off" => Self::Off,
            "servet" | "wealth" => Self::Wealth,
            "ruh" | "mood" => Self::Mood,
            "saglik" | "sağlık" | "health" => Self::Health,
            "itibar" | "reputation" => Self::Reputation,
            "soy" | "lineage" => Self::Lineage,
            _ => return None,
        })
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Off => "Kapalı",
            Self::Wealth => "Servet",
            Self::Mood => "Ruh hâli",
            Self::Health => "Sağlık",
            Self::Reputation => "İtibar",
            Self::Lineage => "Soy",
        }
    }
    /// Açıklama kutusunun iki ucu (soy kipinde renkler kategoridir).
    pub fn legend(self) -> (&'static str, &'static str) {
        match self {
            Self::Off => ("", ""),
            Self::Wealth => ("yoksul", "varsıl"),
            Self::Mood => ("mutsuz", "mutlu"),
            Self::Health => ("hasta", "sağlıklı"),
            Self::Reputation => ("kötü ün", "iyi ün"),
            Self::Lineage => ("her renk bir soy", ""),
        }
    }
    pub fn is_categorical(self) -> bool {
        self == Self::Lineage
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum LensValue {
    /// 0..1 ölçek.
    Scale(f32),
    /// Kategori (soy kimliği).
    Group(u32),
}

#[derive(Clone, Debug, Default)]
pub struct LensData {
    pub lens: Lens,
    /// Bina kimliği → hanenin değeri.
    pub buildings: BTreeMap<u32, LensValue>,
    /// Kişi kimliği → kişinin değeri.
    pub people: BTreeMap<u32, LensValue>,
    /// Soy kipinde en kalabalık soyların çakışmasız sıra → renk eşlemesi.
    pub lineage_colors: BTreeMap<u32, Color>,
    /// Açıklama kutusunda gösterilecek en kalabalık soylar (ad, renk).
    pub lineage_legend: Vec<(String, Color)>,
}

/// Renk körü dostu sürekli palet (viridis'e yakın 5 durak).
pub fn scale_color(t: f32) -> Color {
    const STOPS: [(f32, f32, f32); 5] = [
        (0.27, 0.00, 0.33),
        (0.23, 0.32, 0.55),
        (0.13, 0.57, 0.55),
        (0.37, 0.79, 0.38),
        (0.99, 0.91, 0.15),
    ];
    let t = if t.is_finite() { t.clamp(0., 1.) } else { 0. };
    let x = t * (STOPS.len() - 1) as f32;
    let i = (x.floor() as usize).min(STOPS.len() - 2);
    let f = x - i as f32;
    let (a, b) = (STOPS[i], STOPS[i + 1]);
    Color::new(a.0 + (b.0 - a.0) * f, a.1 + (b.1 - a.1) * f, a.2 + (b.2 - a.2) * f, 1.)
}

/// Kategorik palet (16 yüksek kontrastlı renk); kimlik karmasıyla seçilir.
pub fn group_color(g: u32) -> Color {
    let h = crate::world::hash(g.wrapping_mul(2_654_435_761));
    palette_color(h as usize)
}

/// Kategorik paletin i. rengi (Okabe-Ito 8 + yüksek kontrastlı 8 ek ton).
pub fn palette_color(i: usize) -> Color {
    const P: [(u8, u8, u8); 16] = [
        (230, 159, 0),
        (86, 180, 233),
        (0, 158, 115),
        (240, 228, 66),
        (0, 114, 178),
        (213, 94, 0),
        (204, 121, 167),
        (235, 235, 235),
        (140, 214, 82),
        (255, 110, 110),
        (110, 230, 210),
        (165, 140, 255),
        (255, 198, 112),
        (158, 202, 225),
        (252, 146, 114),
        (186, 228, 179),
    ];
    let (r, gg, b) = P[i % P.len()];
    Color::from_rgba(r, gg, b, 255)
}

pub fn value_color_with(data: &LensData, v: LensValue) -> Color {
    match v {
        LensValue::Scale(t) => scale_color(t),
        LensValue::Group(g) => data.lineage_colors.get(&g).copied().unwrap_or_else(|| group_color(g)),
    }
}

#[allow(dead_code)]
pub fn value_color(v: LensValue) -> Color {
    match v {
        LensValue::Scale(t) => scale_color(t),
        LensValue::Group(g) => group_color(g),
    }
}

/// Değerleri sıra yüzdeliğine çevirir (uç değerler ölçeği ezmesin; eşitler aynı yüzdeliği alır).
pub fn percentile_ranks(values: &BTreeMap<u32, f32>) -> BTreeMap<u32, f32> {
    let mut sorted: Vec<f32> = values.values().copied().filter(|v| v.is_finite()).collect();
    sorted.sort_by(f32::total_cmp);
    let n = sorted.len();
    values
        .iter()
        .map(|(&k, &v)| {
            let below = sorted.partition_point(|&x| x < v);
            let upto = sorted.partition_point(|&x| x <= v);
            let mid = (below + upto) as f32 / 2.0;
            (k, if n <= 1 { 0.5 } else { (mid / n as f32).clamp(0., 1.) })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kip_dongusu_ve_palet_uclari() {
        let mut l = Lens::Off;
        for _ in 0..Lens::ALL.len() {
            l = l.next();
        }
        assert_eq!(l, Lens::Off, "K tuşu tüm kipleri dolaşıp kapalıya döner");
        let lo = scale_color(0.0);
        let hi = scale_color(1.0);
        assert!(hi.r + hi.g > lo.r + lo.g + 1.0, "yüksek uç belirgin biçimde açık");
        assert_eq!(scale_color(f32::NAN), scale_color(0.0));
        assert_eq!(group_color(7), group_color(7));
    }

    #[test]
    fn yuzdelik_siralama_uc_degerden_etkilenmez() {
        let v: BTreeMap<u32, f32> = [(1, 1.0), (2, 2.0), (3, 3.0), (4, 1_000_000.0)].into_iter().collect();
        let p = percentile_ranks(&v);
        assert!(p[&1] < p[&2] && p[&2] < p[&3] && p[&3] < p[&4]);
        assert!((p[&3] - p[&2] - (p[&2] - p[&1])).abs() < 1e-5, "eşit aralık: uç değer ölçeği ezmez");
        let eq: BTreeMap<u32, f32> = [(1, 5.0), (2, 5.0)].into_iter().collect();
        let pe = percentile_ranks(&eq);
        assert_eq!(pe[&1], pe[&2]);
    }
}

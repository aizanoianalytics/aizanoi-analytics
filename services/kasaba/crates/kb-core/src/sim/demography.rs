//! Demografi defteri ve stilize olgu ölçümleri (O8–O11):
//! - Dönem yaşam tablosu (e₀, q₀, ₄q₁)
//! - Kadınlarda ilk evlenme yaşı (SF04) ve yaşa özgü doğurganlık (TFR, SF05)
//! - Kuşaklar arası zanaat ustalığı geçişi (Prak vd. 2020, SF08)
//! - Ev taban alanı Gini'si (Kohler vd. 2017, SF10)
//! - Ölümcül kişilerarası şiddet / cinayet oranı (Eisner 2003, SF11)
//! - Ağır salgın nüfus kaybı (Alfani & Murphy 2017, SF13)

use super::*;
use crate::DAYS_PER_YEAR;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// 17 yaş dilimi: `[0,1), [1,5), [5,10), [10,15), ..., [70,75), [75,∞)`.
pub(crate) const AGE_BANDS: usize = 17;
/// Doğurgan kadın yaş dilimleri: `[15,20), [20,25), ..., [45,50)`.
pub(crate) const FERTILE_BANDS: usize = 7;

#[inline]
pub(crate) fn age_band(age_years: f32) -> usize {
    if age_years < 1.0 {
        0
    } else if age_years < 5.0 {
        1
    } else {
        (2 + ((age_years - 5.0) / 5.0) as usize).min(AGE_BANDS - 1)
    }
}

#[inline]
pub(crate) fn fertile_band(age_years: f32) -> Option<usize> {
    if !(15.0..50.0).contains(&age_years) {
        return None;
    }
    Some((((age_years - 15.0) / 5.0) as usize).min(FERTILE_BANDS - 1))
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct DemographyLedger {
    #[serde(default)]
    pub exposure_days: [u64; AGE_BANDS],
    #[serde(default)]
    pub deaths_by_band: [u64; AGE_BANDS],
    #[serde(default)]
    pub female_exposure_days: [u64; FERTILE_BANDS],
    #[serde(default)]
    pub births_by_mother_band: [u64; FERTILE_BANDS],
    #[serde(default)]
    pub live_births: u64,
    #[serde(default)]
    pub infant_deaths: u64,
    #[serde(default)]
    pub maternal_deaths: u64,
    #[serde(default)]
    pub first_marriage_female_age_sum: f64,
    #[serde(default)]
    pub first_marriage_female_count: u64,
    #[serde(default)]
    pub homicides: u64,
    /// Kişi kimliği → yaşamı boyunca ustalık (`>= 0.75`) kazandığı klasik iş bitmaskesi (0..7).
    #[serde(default)]
    pub ever_mastered_jobs: BTreeMap<u32, u8>,
    #[serde(default)]
    pub new_masters_total: u64,
    #[serde(default)]
    pub new_masters_parent_master: u64,
    /// Mevcut salgının başlangıcındaki nüfus (SF13 dalga nüfus kaybı için).
    #[serde(default)]
    pub outbreak_start_pop: usize,
    /// Şimdiye kadar görülen en ağır tek salgın dalgasındaki nüfus kaybı (%).
    #[serde(default)]
    pub max_outbreak_loss_pct: f64,
    /// Faz 4 P0/P1: bağımsız ölüm muhasebesi — neden kodlu sayaç.
    /// Sıra: 0 hastalıktan, 1 açlıktan, 2 soğuktan, 3 sağlık-yıpranmadan,
    /// 4 bebeklik/çocukluk zayıflığından, 5 yaşlılık-yıpranmadan,
    /// 6 doğum sırasında (anne), 7 kavga/şiddetten.
    #[serde(default)]
    pub deaths_by_cause: [u64; 8],
    /// Faz 4 P0/P2: haftalık doğum denemesinde takılan kapı sayaçları (ölçüm!==
    /// davranış). Sıra: 0 deneme, 1 eş/karşılıklılık yok, 2 fizyoloji düşük,
    /// 3 emzirme/doğum-sonrası freni, 4 hane kararı (U) düşük, 5 barınma darlığı,
    /// 6 gebelik kaybı, 7 vade bekleyen gebelik.
    #[serde(default)]
    pub birth_gate_hits: [u64; 8],
    /// Faz 4 P2: açılan gebelik kaydı sayısı.
    #[serde(default)]
    pub conceptions: u64,
    /// Faz 4 P2: düşük/ölü doğumla kapanan gebelik sayısı.
    #[serde(default)]
    pub pregnancy_losses: u64,
    /// Ölçüm: aynı annenin art arda iki canlı doğumu arasındaki gün, 10 günlük
    /// kutular (son kutu taşma). Davranışa karışmaz.
    #[serde(default)]
    pub birth_interval_hist: [u64; 32],
    /// Ölçüm: ilk canlı doğumda anne yaşı toplamı ve sayısı.
    #[serde(default)]
    pub first_birth_age_sum: f64,
    #[serde(default)]
    pub first_birth_count: u64,
}

/// Doğallık süreç sayaçları (salt okunur; deney raporu için).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct DemographyProcess {
    /// 0 hastalık, 1 açlık, 2 soğuk, 3 sağlık-yıpranma, 4 bebeklik/çocukluk,
    /// 5 yaşlılık-yıpranma, 6 anne, 7 kavga.
    pub deaths_by_cause: [u64; 8],
    /// 0 deneme, 1 eş yok, 2 fizyoloji, 3 emzirme freni, 4 hane kararı,
    /// 5 barınma, 6 gebelik kaybı, 7 vade bekleyen.
    pub birth_gate_hits: [u64; 8],
    pub conceptions: u64,
    pub pregnancy_losses: u64,
    pub live_births: u64,
    pub maternal_deaths: u64,
    pub birth_interval_hist: Vec<u64>,
    pub first_birth_age_mean: Option<f64>,
}

/// Stilize olgu karşılaştırmaları için salt okunur demografi ve toplum özeti (O11).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct DemographicMetrics {
    /// SF01: Dönem yaşam tablosundan doğuşta beklenen ömür (yıl).
    pub life_expectancy_e0: Option<f64>,
    /// SF02: İlk yaşta ölüm (q₀, 1.000 canlı doğum başına).
    pub infant_mortality_q0: Option<f64>,
    /// SF03: 1–4 yaş koşullu ölüm (₄q₁, 1.000 bir yaş sağkalanı başına).
    pub child_mortality_4q1: Option<f64>,
    /// SF04: Kadınlarda ilk evlenme yaşı ortalaması (yıl).
    pub female_first_marriage_age: Option<f64>,
    /// SF05: Dönem toplam doğurganlık hızı (TFR, canlı doğum/kadın).
    pub total_fertility_rate: Option<f64>,
    /// SF08: Yeni ustalar içinde aynı meslekte usta ebeveyni olanların oranı (%).
    pub craft_master_transmission_pct: Option<f64>,
    /// SF10: Dolu evlerin taban alanı Gini katsayısı (0..1).
    pub house_area_gini: Option<f64>,
    /// SF11: 100.000 kişi-yıl başına ölümcül kavga / cinayet oranı.
    pub homicide_rate_per_100k: Option<f64>,
    /// SF13: En ağır tek salgın dalgasındaki nüfus kaybı (%).
    pub max_outbreak_loss_pct: Option<f64>,
    /// SF18: 1.000 kişi-yıl başına kaba ölüm hızı.
    pub crude_death_rate_per_1000: Option<f64>,
    /// Toplam doğumda anne ölümü.
    pub maternal_deaths: u64,
    /// Toplam ölümcül kavga (cinayet) sayısı.
    pub homicides: u64,
}

pub(crate) fn gini_f64(mut vals: Vec<f64>) -> Option<f64> {
    if vals.len() < 2 {
        return None;
    }
    vals.sort_by(f64::total_cmp);
    let total: f64 = vals.iter().sum();
    if total <= 0.0 {
        return Some(0.0);
    }
    let n = vals.len() as f64;
    let weighted: f64 = vals
        .iter()
        .enumerate()
        .map(|(i, &w)| (2.0 * i as f64 + 1.0 - n) * w)
        .sum();
    Some((weighted / (n * total)).clamp(0.0, 1.0))
}

impl Sim {
    /// Günlük yaşa özgü maruziyet kaydı (`night()` içinde O(N) çağrılır).
    pub(in crate::sim) fn record_daily_demography(&mut self) {
        let dem = &mut self.laws.demography;
        for p in &self.people {
            let age = p.age();
            let b = age_band(age);
            dem.exposure_days[b] += 1;
            if p.sex == Sex::Female {
                if let Some(fb) = fertile_band(age) {
                    dem.female_exposure_days[fb] += 1;
                }
            }
        }
    }

    /// Yeni zanaat ustalığı (`skill >= 0.85`) kazanımını kaydeder ve ebeveyn ustalığıyla karşılaştırır (SF08, Prak vd. 2020).
    /// Yalnız atölye/lonca zanaatlarını (`Quarry, Mill, Bake, Smith`) sayar.
    pub(in crate::sim) fn check_new_mastery(&mut self, person_idx: usize, job: Job) {
        if !matches!(job, Job::Quarry | Job::Mill | Job::Bake | Job::Smith) {
            return;
        }
        let j = job as usize;
        let mask = 1u8 << j;
        let p = &self.people[person_idx];
        // Uzman lonca ustası eşiği: skill >= 0.85 (Prak vd. 2020, SF08).
        if p.skills[j] < 0.85 || (p.law.mastered_jobs & mask) != 0 {
            return;
        }
        let pid = p.id;
        let parents = p.parents;
        self.people[person_idx].law.mastered_jobs |= mask;
        *self.laws.demography.ever_mastered_jobs.entry(pid).or_insert(0) |= mask;
        // Kurucu nesli (parents == None) yeni usta geçiş payına katma; yalnız yerli kuşakları say.
        if let Some([m, f]) = parents {
            self.laws.demography.new_masters_total += 1;
            let parent_had = self
                .laws
                .demography
                .ever_mastered_jobs
                .get(&m)
                .is_some_and(|&bm| (bm & mask) != 0)
                || self
                    .laws
                    .demography
                    .ever_mastered_jobs
                    .get(&f)
                    .is_some_and(|&bm| (bm & mask) != 0);
            if parent_had {
                self.laws.demography.new_masters_parent_master += 1;
            }
        }
    }

    /// Dolu evlerin taban alanı (m²) Gini katsayısı (SF10, Kohler vd. 2017).
    pub fn house_area_gini(&self) -> Option<f64> {
        let areas: Vec<f64> = self
            .homes
            .iter()
            .filter(|h| h.members > 0)
            .map(|h| f64::from(h.floor_area_sqm.max(12.0)))
            .collect();
        gini_f64(areas)
    }

    /// Dönem yaşam tablosu ve stilize olgu metriklerini hesaplar (salt okunur).
    pub fn demography_process(&self) -> DemographyProcess {
        let dem = &self.laws.demography;
        DemographyProcess {
            deaths_by_cause: dem.deaths_by_cause,
            birth_gate_hits: dem.birth_gate_hits,
            conceptions: dem.conceptions,
            pregnancy_losses: dem.pregnancy_losses,
            live_births: dem.live_births,
            maternal_deaths: dem.maternal_deaths,
            birth_interval_hist: dem.birth_interval_hist.to_vec(),
            first_birth_age_mean: (dem.first_birth_count > 0)
                .then(|| dem.first_birth_age_sum / dem.first_birth_count as f64),
        }
    }

    pub fn demographic_metrics(&self) -> DemographicMetrics {
        let dem = &self.laws.demography;
        let dpy = f64::from(DAYS_PER_YEAR);
        let total_exp_days: u64 = dem.exposure_days.iter().sum();
        let total_py = total_exp_days as f64 / dpy;
        let total_deaths: u64 = dem.deaths_by_band.iter().sum();

        // Dönem yaşam tablosu: n_x, a_x, m_x, q_x, l_x, L_x -> e_0, q_0, 4q1.
        let widths: [f64; AGE_BANDS] = [
            1.0, 4.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 5.0, 10.0,
        ];
        let ax: [f64; AGE_BANDS] = [
            0.25, 0.40, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50, 0.50,
            0.50, 0.50, 0.50,
        ];

        let mut mx = [0.0f64; AGE_BANDS];
        for b in 0..AGE_BANDS {
            let py = dem.exposure_days[b] as f64 / dpy;
            if py > 0.05 {
                mx[b] = dem.deaths_by_band[b] as f64 / py;
            }
        }

        let (life_expectancy_e0, infant_mortality_q0, child_mortality_4q1) = if total_py >= 20.0
            && total_deaths >= 10
        {
            let mut qx = [0.0f64; AGE_BANDS];
            for b in 0..AGE_BANDS - 1 {
                let n = widths[b];
                let m = mx[b];
                qx[b] = ((n * m) / (1.0 + n * (1.0 - ax[b]) * m)).clamp(0.0, 1.0);
            }
            qx[AGE_BANDS - 1] = 1.0;

            let mut lx = 1.0f64;
            let mut tx = 0.0f64;
            for b in 0..AGE_BANDS - 1 {
                let n = widths[b];
                let dx = lx * qx[b];
                let lx_next = (lx - dx).max(0.0);
                let cap_lx = n * lx_next + n * ax[b] * dx;
                tx += cap_lx;
                lx = lx_next;
            }
            // Açık uçlu 75+ yaş dilimi.
            let m_open = mx[AGE_BANDS - 1].max(0.14);
            tx += lx / m_open;

            let q0_per_1000 = if dem.live_births >= 10 {
                // Dönem yaşam tablosu q₀ (sansürlemeli maruziyetten)
                Some(qx[0] * 1000.0)
            } else {
                None
            };
            let q4_1_per_1000 = if dem.exposure_days[1] as f64 / dpy >= 5.0 {
                Some(qx[1] * 1000.0)
            } else {
                None
            };
            (Some(tx), q0_per_1000, q4_1_per_1000)
        } else {
            (None, None, None)
        };

        let female_first_marriage_age = if dem.first_marriage_female_count >= 3 {
            Some(dem.first_marriage_female_age_sum / dem.first_marriage_female_count as f64)
        } else {
            None
        };

        // TFR = 5 * sum(ASFR_b) (yalnız yeterli kadın-yıl maruziyeti varsa).
        let total_female_py: f64 = dem.female_exposure_days.iter().sum::<u64>() as f64 / dpy;
        let total_fertility_rate = if total_female_py >= 25.0 && dem.live_births >= 5 {
            let mut tfr = 0.0f64;
            for b in 0..FERTILE_BANDS {
                let py = dem.female_exposure_days[b] as f64 / dpy;
                if py > 0.2 {
                    tfr += 5.0 * (dem.births_by_mother_band[b] as f64 / py);
                }
            }
            Some(tfr)
        } else {
            None
        };

        let craft_master_transmission_pct = if dem.new_masters_total >= 5 {
            Some(dem.new_masters_parent_master as f64 / dem.new_masters_total as f64 * 100.0)
        } else {
            None
        };

        let homicide_rate_per_100k = if total_py >= 20.0 {
            Some(dem.homicides as f64 / total_py * 100_000.0)
        } else {
            None
        };

        let max_outbreak_loss_pct = if dem.max_outbreak_loss_pct > 0.0 {
            Some(dem.max_outbreak_loss_pct)
        } else {
            None
        };

        let crude_death_rate_per_1000 = if total_py >= 10.0 {
            Some(total_deaths as f64 / total_py * 1000.0)
        } else {
            None
        };

        DemographicMetrics {
            life_expectancy_e0,
            infant_mortality_q0,
            child_mortality_4q1,
            female_first_marriage_age,
            total_fertility_rate,
            craft_master_transmission_pct,
            house_area_gini: self.house_area_gini(),
            homicide_rate_per_100k,
            max_outbreak_loss_pct,
            crude_death_rate_per_1000,
            maternal_deaths: dem.maternal_deaths,
            homicides: dem.homicides,
        }
    }
}

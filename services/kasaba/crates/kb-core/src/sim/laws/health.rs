//! Soyut oyun hastalığı: yalnız birlikte bulunulan yerler bulaşma fırsatı yaratır.
use super::*;
use crate::sim::personality::ShockKind;

impl Sim {
    pub(in crate::sim) fn jail(&self, p: &Person) -> bool {
        p.law.jail_until > self.day
    }
    pub(crate) fn isolated(&self, p: &Person) -> bool {
        p.confined(self.day, self.laws.stats.quarantine)
    }
    #[allow(dead_code)]
    pub(in crate::sim) fn quarantined(&self, p: &Person) -> bool {
        self.laws.stats.quarantine && p.law.illness > 0
    }
    pub(in crate::sim) fn sick(&self, p: &Person) -> bool {
        p.law.illness >= 2
    }
    pub(in crate::sim) fn well_bonus(&self) -> f32 {
        self.laws.stats.well * 0.009
    }
    pub(in crate::sim) fn road_bonus(&self) -> u64 {
        (self.laws.stats.road * 5.).round() as u64
    }
    pub(in crate::sim) fn light(&self) -> bool {
        self.laws.stats.lamps > 0.35
    }
    pub(in crate::sim) fn public_money(&self) -> u64 {
        self.laws.stats.treasury_cents
            + self.laws.festival_pool_cents
            + self.laws.services.temple_pool_cents
            + self.laws.debts.iter().map(|d| d.collateral).sum::<u64>()
            + self
                .constructions
                .iter()
                .map(|c| c.budget_cents)
                .sum::<u64>()
            + self.property.total_escrow_cents()
            + self.power.total_escrow_cents()
    }

    pub(in crate::sim) fn contacts(&mut self, market: bool) {
        if !self.laws.switches.disease {
            return;
        }
        let mut infectious = BTreeMap::<Tile, (u16, u16)>::new();
        let mut plaza_outdoor_sick: u16 = 0;
        let mut tavern_outdoor_sick: u16 = 0;
        let market_xy = self.map.xy(self.market);
        let tavern_xy = self.map.xy(self.tavern);
        for p in &self.people {
            if p.law.illness > 0 {
                let count = infectious.entry(p.tile).or_default();
                if p.indoors {
                    count.0 += 1;
                } else {
                    count.1 += 1;
                    let (px, py) = self.map.xy(p.tile);
                    if px.abs_diff(market_xy.0) + py.abs_diff(market_xy.1) <= 9 {
                        plaza_outdoor_sick = plaza_outdoor_sick.saturating_add(1);
                    }
                    if px.abs_diff(tavern_xy.0) + py.abs_diff(tavern_xy.1) <= 5 {
                        tavern_outdoor_sick = tavern_outdoor_sick.saturating_add(1);
                    }
                }
            }
        }
        let winter = if self.season == 3 { 1.35 } else { 0.78 };
        // Dışarıdan gelen pazarcılar sınır koşuludur: pazar ve ziyaretçi teması yoksa giriş yok.
        let visitors = if market {
            let crowd = self
                .people
                .iter()
                .filter(|p| {
                    let (px, py) = self.map.xy(p.tile);
                    px.abs_diff(market_xy.0) + py.abs_diff(market_xy.1) <= 9
                        && p.activity == Activity::Trading
                })
                .count();
            if crowd >= 8 && !matches!(self.weather, Weather::Storm | Weather::Snow) {
                // Yasa: dış temas = pazar kalabalığı + yakında göçle gelenlerin taşıdığı yük (kışın daha bulaşıcı).
                (crowd as f32 - 7.) * 0.000_018 + self.outside_contact * 0.0012 * winter
            } else {
                0.
            }
        } else {
            0.
        };
        if infectious.is_empty() && visitors == 0. {
            return;
        }
        let previously_sick = self.laws.stats.infections;
        let mut new_infections = 0u64;
        for p in &mut self.people {
            if p.law.illness != 0 || p.law.immune > 0 {
                continue;
            }
            let (inside, mut outside_cnt) = infectious.get(&p.tile).copied().unwrap_or_default();
            let (px, py) = self.map.xy(p.tile);
            let near_market = px.abs_diff(market_xy.0) + py.abs_diff(market_xy.1) <= 9;
            let near_tavern = px.abs_diff(tavern_xy.0) + py.abs_diff(tavern_xy.1) <= 5;
            if !p.indoors {
                if near_market && market {
                    outside_cnt = outside_cnt.max(plaza_outdoor_sick);
                } else if near_tavern && p.activity == Activity::Socializing {
                    outside_cnt = outside_cnt.max(tavern_outdoor_sick);
                }
            }
            // Aynı kapının içi ve dışı temas sayılmaz; süreye göre dört farklı buluşma.
            let (count, hours, proximity) = if p.indoors && self.minute == 1400 {
                (inside, 8., 1.)
            } else if p.indoors && p.tile == self.tavern {
                (inside, 1.6, 0.72)
            } else if p.indoors {
                (inside, 0.5, 0.68)
            } else {
                (outside_cnt, if market { 1. } else { 0.4 }, 0.28)
            };
            let outside = if near_market && p.activity == Activity::Trading {
                visitors
            } else {
                0.
            };
            let vir = self.laws.outbreak_virulence.max(0.75);
            let pressure = f32::from(count) * hours * proximity * 0.015 * (0.75 + 0.55 * vir) + outside;
            // Biyolojik bünye (constitution) ve hijyen bulaşma duyarlılığını doğrudan belirler.
            let constitution_factor = 1.25 - 0.50 * p.genome.constitution;
            let hygiene_factor = 1.0 + 0.65 * (0.60 - p.needs.hygiene).max(0.0);
            let vulnerability = (1. + p.needs.hunger * 0.7 + (1. - p.needs.health) * 0.42)
                * constitution_factor
                * hygiene_factor;
            if pressure > 0. && p.law.rng.unit() < 1. - (-pressure * winter * vulnerability).exp() {
                p.law.illness = 1;
                self.laws.stats.infections += 1;
                new_infections += 1;
            }
        }
        for _ in 0..new_infections {
            self.record_infection_day();
        }
        if self.laws.stats.infections > previously_sick && self.laws.outbreak.is_none() {
            self.laws.outbreak = Some((previously_sick, self.laws.stats.disease_deaths));
            self.laws.demography.outbreak_start_pop = self.people.len().max(1);
            // O2: Salgın şiddeti dış temas yükü, mevsim ve belirlenimci tohumdan doğar (vaka ölüm oranı %5–30 bandı).
            let h = crate::sim::spots::spot_hash(
                self.seed,
                0x5A16,
                self.day,
                self.laws.stats.infections,
            );
            let u = (h & 0xFFFF) as f32 / 65535.0;
            let season_shift = if self.season == 3 { 0.16 } else if self.season == 1 { -0.05 } else { 0.05 };
            let contact_shift = (self.outside_contact * 0.04).min(0.24);
            let heavy_tail = if u > 0.82 { 0.45 * ((u - 0.82) / 0.18) } else { 0.0 };
            self.laws.outbreak_virulence =
                (0.65 + 0.85 * u.powf(1.15) + heavy_tail + season_shift + contact_shift).clamp(0.60, 1.95);
        }
    }

    pub(in crate::sim) fn progress_health(&mut self) {
        if !self.laws.switches.disease {
            return;
        }
        let well = self.laws.stats.well;
        let infirmary = self.has_infirmary();
        let (treated, healer_skill) = self.healer_treat_patients();
        // O2: Sanayi öncesi şifahane ve şifacı bakımı destekleyicidir; asıl fark beslenme, hijyen, ısınma ve istirahattır.
        let inf_dmg_mul = if infirmary { 0.92 } else { 1.0 };
        let inf_rec_bonus = if infirmary { 0.02 } else { 0.0 };
        let virulence = self.laws.outbreak_virulence.clamp(0.55, 1.68);
        let mut survivors = Vec::new();
        let mut growth_survivors = Vec::new();
        let mut healer_cured = Vec::new();
        for (i, p) in self.people.iter_mut().enumerate() {
            p.law.immune = p.law.immune.saturating_sub(1);
            if p.law.illness == 0 {
                continue;
            }
            p.law.illness += 1;
            let was_treated = treated.contains(&i);
            let heal_dmg_mul = if was_treated { 0.88 } else { 1.0 };
            let heal_rec_bonus = if was_treated {
                0.04 + 0.04 * healer_skill
            } else {
                0.0
            };
            let const_dmg = 1.18 - 0.36 * p.genome.constitution;
            let hygiene_strain = 0.048 * (0.65 - p.needs.hygiene).max(0.0);
            let warmth_strain = 0.044 * (0.60 - p.needs.warmth).max(0.0);
            let rest_mul = if p.indoors { 0.86 } else { 1.14 };
            p.needs.health = (p.needs.health
                - (0.064 + p.needs.hunger * 0.090 + hygiene_strain + warmth_strain)
                    * virulence
                    * (1. - well * 0.24)
                    * const_dmg
                    * rest_mul
                    * inf_dmg_mul
                    * heal_dmg_mul)
                .max(0.02);
            let const_rec = 0.08 * (p.genome.constitution - 0.5);
            let nutrition_rec = 0.07 * (0.30 - p.needs.hunger).max(0.0);
            let hygiene_rec = 0.06 * (p.needs.hygiene - 0.50).max(0.0);
            let rec_prob = (0.17
                + 0.24 * p.needs.health
                + const_rec
                + nutrition_rec
                + hygiene_rec
                + inf_rec_bonus
                + heal_rec_bonus
                - 0.05 * (virulence - 0.85).max(0.0))
            .clamp(0.06, 0.58);
            if p.law.illness >= 5 && p.law.rng.unit() < rec_prob || p.law.illness > 11 {
                let severe = p.law.illness >= 6 && p.needs.health < 0.78;
                p.law.illness = 0;
                p.law.immune = (2 * DAYS_PER_YEAR) as u16;
                if severe {
                    p.needs.meaning = (p.needs.meaning + 0.12).min(1.0);
                    if p.needs.belonging > 0.52 && p.needs.meaning > 0.46 {
                        growth_survivors.push(i);
                    } else {
                        survivors.push(i);
                    }
                }
                if was_treated {
                    healer_cured.push(i);
                }
            } else {
                p.signal(self.tick, Bubble::Sick);
            }
        }
        for i in survivors {
            self.apply_personality_shock(i, ShockKind::SurvivedOutbreak);
        }
        for i in growth_survivors {
            self.apply_personality_shock(i, ShockKind::PostTraumaticGrowth);
        }
        for i in healer_cured {
            self.record_healer_cure(i);
        }
    }
    #[cfg_attr(not(test), allow(dead_code))]
    pub(in crate::sim) fn disease_risk(p: &Person, has_infirmary: bool) -> f32 {
        Self::disease_risk_with_healer(p, has_infirmary, false)
    }
    pub(in crate::sim) fn disease_risk_with_healer(
        p: &Person,
        has_infirmary: bool,
        has_healer: bool,
    ) -> f32 {
        Self::disease_risk_detailed(p, has_infirmary, has_healer, 0.5, 1.0, 0)
    }
    /// O2: Gerçekçi sanayi öncesi salgın ölüm riski.
    /// Şifacı ölüm riskini en çok %10–20 azaltır (`0.80–0.90`); asıl belirleyiciler salgın
    /// şiddeti, mevsim, beslenme, hijyen, istirahat (karantina) ve bünyedir.
    pub(in crate::sim) fn disease_risk_detailed(
        p: &Person,
        has_infirmary: bool,
        has_healer: bool,
        healer_skill: f32,
        virulence: f32,
        season: u32,
    ) -> f32 {
        if p.law.illness < 3 {
            return 0.;
        }
        let const_risk = 1.22 - 0.44 * p.genome.constitution;
        let inf_mul = if has_infirmary { 0.92 } else { 1.0 };
        let healer_mul = if has_infirmary && has_healer {
            (0.90 - 0.08 * healer_skill).clamp(0.80, 0.90)
        } else {
            1.0
        };
        let season_mul = match season {
            3 => 1.24,
            1 => 0.86,
            _ => 1.00,
        };
        let nutrition_risk = (1.0 + 1.10 * (p.needs.hunger - 0.15).max(0.0))
            * (1.05 - 0.50 * p.law.diet).clamp(0.85, 1.15);
        let hygiene_risk = 1.0 + 0.65 * (0.60 - p.needs.hygiene).max(0.0);
        let rest_risk = if p.indoors { 0.88 } else { 1.18 };
        let age = p.age();
        let age_risk = if age < 5.0 {
            1.25
        } else if age > 55.0 {
            1.0 + ((age - 55.0) * 0.015).min(0.60)
        } else {
            1.0
        };
        let base = 0.020 + 0.160 * (0.90 - p.needs.health).max(0.).powf(1.50);
        (base
            * virulence.clamp(0.60, 1.95).powf(1.30)
            * season_mul
            * nutrition_risk
            * hygiene_risk
            * rest_risk
            * age_risk
            * const_risk
            * inf_mul
            * healer_mul)
            .min(0.45)
    }
    pub(in crate::sim) fn record_disease_death(&mut self) {
        self.laws.stats.disease_deaths += 1;
        self.laws.last_disease_death_day = Some(self.day);
    }
    pub(in crate::sim) fn close_outbreak(&mut self) {
        if self.people.iter().any(|p| p.law.illness > 0) {
            return;
        }
        if let Some((start, deaths)) = self.laws.outbreak.take() {
            let cases = self.laws.stats.infections - start;
            let dead = self.laws.stats.disease_deaths - deaths;
            let vir = self.laws.outbreak_virulence;
            self.laws.outbreak_virulence = 0.0;
            self.laws.stats.serious_outbreaks += u64::from(cases >= 20);
            if cases >= 20 {
                self.laws.outbreak_history.push((self.day, cases, dead, vir));
            }
            let start_pop = self.laws.demography.outbreak_start_pop.max(1);
            if dead > 0 {
                let loss_pct = dead as f64 / start_pop as f64 * 100.0;
                if loss_pct > self.laws.demography.max_outbreak_loss_pct {
                    self.laws.demography.max_outbreak_loss_pct = loss_pct;
                }
            }
            self.laws.demography.outbreak_start_pop = 0;
            if cases >= 5 || dead > 0 {
                self.chronicle.record(
                    self.day,
                    format_args!(
                        "Salgın sona erdi: {cases} vaka görüldü, {}.",
                        if dead == 0 { "kimse ölmedi".to_owned() } else { format!("{dead} kişi hastalıktan öldü") }
                    ),
                );
            }
            let cures = self.laws.services.outbreak_healer_cures;
            let healer_id = self.laws.services.outbreak_healer_id.take();
            self.laws.services.outbreak_healer_cures = 0;
            if cures >= 4 || (cures >= 2 && self.laws.services.healer_cures_total <= 8) {
                if let Some(hid) = healer_id {
                    let hname = self.name(hid).to_owned();
                    self.chronicle.record_actors(
                        self.day,
                        vec![hid],
                        format_args!("Şifacı {hname} salgında {cures} kişiyi iyileştirdi."),
                    );
                }
            }
        }
    }
    pub(super) fn review_health(&mut self) {
        let sick = self.people.iter().filter(|p| p.law.illness >= 2).count();
        let share = sick as f32 / self.people.len().max(1) as f32;
        let votes = self
            .laws
            .council
            .iter()
            .filter_map(|(id, _)| self.index(*id))
            .filter(|&i| {
                let p = &self.people[i];
                share > 0.15 - 0.09 * p.personality.patience + 0.045 * p.personality.risk
            })
            .count();
        let active = if self.laws.stats.quarantine {
            sick > 1
        } else {
            votes * 2 > self.laws.council.len()
        };
        if active != self.laws.stats.quarantine {
            self.laws.stats.quarantine = active;
            self.chronicle.record(
                self.day,
                if active {
                    "Meclis, bulaşma nedeniyle hasta olanlara karantina koydu."
                } else {
                    "Meclis karantinayı kaldırdı."
                },
            );
        }
    }
}

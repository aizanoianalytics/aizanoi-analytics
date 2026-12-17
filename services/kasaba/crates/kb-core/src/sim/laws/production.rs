//! Üretim zinciri meslekleri: çoban (mera + ağıl; süt, yün, et; hayvan sürüsü),
//! dokumacı/terzi (yün → giysi), çömlekçi (taş/kil + odun → çömlek) ve
//! kasap (nüfus/et arzı eşiğinde kurutulmuş et uzmanlığı).
//!
//! İlkeler:
//! - Deadlock yok: tüm meslekler mevcut 7 temel işle aynı sabah puanlama pazarında yarışır;
//!   hammadde talebi `Household.ext_crafts` ile aynı günün pazarına yansır.
//! - Kapalı devre para korunumu: tüm ücretler `h.coins -> p.coins` iç transferidir.

use super::*;
use crate::{
    economy::Good,
    person::Profession,
};

/// Kasap uzmanlığının açılması için kasaba nüfus eşiği.
pub(crate) const BUTCHER_POP_THRESHOLD: usize = 95;

impl Sim {
    /// Haritadaki mera karoları ve tamamlanmış ağıllara göre otlak taşıma kapasitesini günceller.
    pub(crate) fn update_pasture_capacity(&mut self) {
        let pasture_tiles = self.map.pasture_tiles.len() as f32;
        let pens = self.completed_building_count(BuildingKind::PasturePen) as f32;
        let cap = (pasture_tiles * 0.068).clamp(62.0, 128.0) + pens * 42.0;
        self.economy.livestock.set_capacity(cap);
    }

    pub(crate) fn has_pasture_pen(&self) -> bool {
        self.completed_building_count(BuildingKind::PasturePen) > 0
    }
    pub(crate) fn has_weaver_shop(&self) -> bool {
        self.completed_building_count(BuildingKind::Weaver) > 0
    }
    pub(crate) fn has_pottery_shop(&self) -> bool {
        self.completed_building_count(BuildingKind::Pottery) > 0
    }
    pub(crate) fn has_caravan_post(&self) -> bool {
        self.completed_building_count(BuildingKind::CaravanPost) > 0
    }

    /// Sabah iş seçiminde 4 yeni üretim mesleğini (çoban, dokumacı, çömlekçi, kasap)
    /// klasik 7 işin en iyi puanıyla yarıştırır.
    pub(in crate::sim) fn try_pick_production_role(
        &mut self,
        i: usize,
        best_classic_score: f32,
        prod_labor: &[usize; 4],
        workers: f32,
        town_wool: f32,
        town_meat: f32,
    ) -> Option<(Profession, f32)> {
        let p = &self.people[i];
        if p.age_days < 14 * DAYS_PER_YEAR {
            return None;
        }
        let home = p.home;
        let h = &self.homes[home];
        let n = h.members.max(1) as f32;
        let winter = self.season == 3;
        let pop = self.people.len();
        let herd_amt = self.economy.livestock.amount();
        let herd_lvl = self.economy.livestock.level();

        let quotas = [0.13f32, 0.085, 0.085, 0.065];
        let mut best: Option<(Profession, f32)> = None;

        for (slot, prof) in Profession::PRODUCTION.into_iter().enumerate() {
            let k = prof as usize;
            let skill = p.law.ext_skills[k];
            let value = match prof {
                Profession::Shepherd => {
                    if self.map.pasture_tiles.is_empty() || herd_amt <= 8.0 {
                        continue;
                    }
                    let pen_boost = if self.has_pasture_pen() { 0.14 } else { 0.0 };
                    // Kâr sinyali: bir çobanlık gününün ürün değeri (süt, yün, et payı) kasabadaki
                    // ortalama iş gününe göre; klasik işlerle aynı ölçek.
                    let pr = |g: Good| self.economy.price[g as usize];
                    let day_value = 3.0 * pr(Good::Milk) + 1.0 * pr(Good::Wool) + 0.4 * pr(Good::Meat);
                    let scarcity = crate::economy::Economy::profit_pull(day_value / self.economy.labor_value.max(0.05))
                        * (1.0 + 0.3 * p.personality.ambition);
                    0.60
                        + 0.48 * herd_lvl
                        + pen_boost
                        + scarcity
                        + 0.16 * p.needs.hunger
                        - 0.24 * (h.stock[Good::Milk] / n).min(2.0)
                        - if winter { 0.08 } else { 0.0 }
                }
                Profession::Weaver => {
                    // Yün elde varsa ya da kasaba pazarında yün dolaşıyorsa dokumacı devreye girer.
                    if h.stock[Good::Wool] < 0.30 && town_wool < 2.0 {
                        continue;
                    }
                    let shop_boost = if self.has_weaver_shop() { 0.14 } else { 0.0 };
                    let cloth_price =
                        self.economy.price[Good::Cloth as usize] / self.economy.expected_price(Good::Cloth);
                    let scarcity = (cloth_price - 1.0) * (0.28 + 0.08 * p.personality.ambition);
                    let wool_ready = (h.stock[Good::Wool] / 2.2).min(1.0);
                    let winter_pull = if winter || self.season == 2 { 0.20 } else { 0.0 };
                    0.76
                        + 0.42 * wool_ready
                        + shop_boost
                        + scarcity
                        + winter_pull
                        - 0.36 * (h.stock[Good::Cloth] / n).min(2.2)
                }
                Profession::Potter => {
                    if h.stock[Good::Stone] < 0.60 && h.stock[Good::Wood] < 0.30 {
                        continue;
                    }
                    let shop_boost = if self.has_pottery_shop() { 0.14 } else { 0.0 };
                    let pot_price =
                        self.economy.price[Good::Pottery as usize] / self.economy.expected_price(Good::Pottery);
                    let scarcity = (pot_price - 1.0) * (0.26 + 0.08 * p.personality.ambition);
                    let mat_ready = (h.stock[Good::Stone] / 2.0)
                        .min(h.stock[Good::Wood] / 0.8)
                        .min(1.0);
                    let pot_need = (0.58 - h.stock[Good::Pottery] / n).max(0.0);
                    0.74
                        + 0.40 * mat_ready
                        + 0.35 * pot_need
                        + shop_boost
                        + scarcity
                        - 0.38 * (h.stock[Good::Pottery] / n).min(2.2)
                }
                Profession::Butcher => {
                    // Kasap uzmanlığı: nüfus ve et arzı eşiği geçilince kârlı hâle gelir.
                    if pop < BUTCHER_POP_THRESHOLD {
                        continue;
                    }
                    if h.stock[Good::Meat] < 0.45 && town_meat < 4.5 && herd_amt < 28.0 {
                        continue;
                    }
                    // Kâr sinyali: günde ~2,2 et işler; pastırma değeri − et, odun, tuz.
                    let pr = |g: Good| self.economy.price[g as usize];
                    let day_value = 2.2
                        * (crate::economy::CURED_YIELD * pr(Good::CuredMeat)
                            - pr(Good::Meat)
                            - 0.25 * pr(Good::Wood)
                            - 0.15 * pr(Good::Salt));
                    let scarcity = crate::economy::Economy::profit_pull(day_value / self.economy.labor_value.max(0.05))
                        * (1.0 + 0.3 * p.personality.ambition);
                    let meat_ready = (h.stock[Good::Meat] / 2.2).min(1.0);
                    let autumn_pull = if self.season == 2 || winter { 0.22 } else { 0.0 };
                    0.78
                        + 0.46 * meat_ready
                        + scarcity
                        + autumn_pull
                        - 0.32 * (h.stock[Good::CuredMeat] / n).min(2.2)
                }
                _ => continue,
            };

            // O5: Ebeveyn atölyesinde çıraklık/yetişme hane-içi zanaat cezasından muaftır.
            let parent_workshop = p.parents.is_some_and(|pars| {
                pars.iter().any(|&pid| {
                    self.index(pid).is_some_and(|pi| {
                        let par = &self.people[pi];
                        par.home == home
                            && (par.law.active_profession == Some(prof)
                                || par.law.ext_skills[k] >= 0.45)
                    })
                })
            });
            let lineage_bonus = if parent_workshop {
                0.24
            } else {
                // Evden ayrılmış yetişkin çocuk da ebeveyn zanaatına aşinalık taşır.
                p.parents
                    .and_then(|pars| {
                        pars.iter()
                            .filter_map(|&pid| self.index(pid))
                            .map(|pi| self.people[pi].law.ext_skills[k])
                            .reduce(f32::max)
                    })
                    .filter(|&s| s >= 0.50)
                    .map_or(0.0, |s| 0.16 * s)
            };
            let home_craft_penalty = if parent_workshop {
                0.0
            } else {
                0.47 * h.ext_crafts[slot] as f32
            };

            let jitter = ((crate::sim::spots::spot_hash(self.seed, p.id, self.day, 0x920D ^ slot as u64)
                & 0xFF) as f32
                / 255.0)
                * 0.13;
            let score = value
                + 0.46 * skill
                + lineage_bonus
                + jitter
                + 0.18 * p.personality.diligence
                - 0.50 * prod_labor[slot] as f32 / (1.0 + workers * quotas[slot])
                - home_craft_penalty;

            if score > best_classic_score && best.is_none_or(|(_, s)| score > s) {
                best = Some((prof, score));
            }
        }
        best
    }

    /// Sabah seçilen üretim zinciri mesleği için kişiyi uygun çalışma karosuna gönderir.
    pub(in crate::sim) fn assign_production_morning(
        &mut self,
        occ: &mut BTreeMap<Tile, u16>,
        i: usize,
        prof: Profession,
        score: f32,
    ) {
        let home = self.people[i].home;
        let home_door = self.home_door(home);
        let slot = (prof as usize).saturating_sub(5);
        if slot < 4 {
            self.homes[home].ext_crafts[slot] += 1;
        }
        let act = prof.activity();
        let trace_slot = 7u8 + prof as u8;
        let should_trace = self.laws.switches.causal_trace
            && self.people[i].law.last_job_trace != Some(trace_slot);
        {
            let p = &mut self.people[i];
            p.job = Job::Rest;
            p.job_score = score;
            p.law.active_profession = Some(prof);
            p.bubble = None;
            p.plan_reason = format!(
                "{}: puan {:.2}, açlık {:.2}, enerji {:.2}, sağlık {:.2}",
                prof.label(),
                score,
                p.needs.hunger,
                p.needs.energy,
                p.needs.health
            );
            if should_trace {
                let k = prof as usize;
                let skill_w = 0.46 * p.law.ext_skills[k];
                let dil_w = 0.18 * p.personality.diligence;
                let hunger_w = 0.16 * p.needs.hunger;
                let need_w = (score - skill_w - dil_w).max(0.15);
                let tr = crate::sim::causal::build_trace(
                    self.day,
                    crate::sim::causal::CausalKind::JobChoice,
                    format!("{} işini seçti", prof.label()),
                    &[
                        ("pazar ve hane ihtiyacı", need_w),
                        ("meslek becerisi", skill_w),
                        ("çalışkanlık", dil_w),
                        ("geçim/açlık baskısı", hunger_w),
                    ],
                );
                p.law.last_job_trace = Some(trace_slot);
                p.law.push_decision(tr);
            }
        }

        match prof {
            Profession::Shepherd => {
                // Mera karoları üzerinde yayılır (veya ağıl/ahır çevresi).
                let cands = self.map.pasture_tiles.clone();
                if !cands.is_empty() && self.claim_spot_occ(occ, i, &cands, 2, act, false, 0x54E9) {
                    return;
                }
                let fallback = self
                    .nearest_workplace(home_door, BuildingKind::PasturePen)
                    .or_else(|| self.nearest_workplace(home_door, BuildingKind::Barn))
                    .unwrap_or(home_door);
                let p = &mut self.people[i];
                Self::depart(&self.map, &mut self.paths, &mut self.movers, i, p, fallback, act, false);
            }
            Profession::Weaver => {
                let shop = self
                    .nearest_workplace(home_door, BuildingKind::Weaver)
                    .unwrap_or(home_door);
                let p = &mut self.people[i];
                Self::depart(&self.map, &mut self.paths, &mut self.movers, i, p, shop, act, true);
            }
            Profession::Potter => {
                let shop = self
                    .nearest_workplace(home_door, BuildingKind::Pottery)
                    .unwrap_or(home_door);
                let p = &mut self.people[i];
                Self::depart(&self.map, &mut self.paths, &mut self.movers, i, p, shop, act, true);
            }
            Profession::Butcher => {
                let shop = self
                    .nearest_workplace(home_door, BuildingKind::Barn)
                    .unwrap_or(self.market);
                let p = &mut self.people[i];
                Self::depart(&self.map, &mut self.paths, &mut self.movers, i, p, shop, act, true);
            }
            _ => {}
        }
    }

    /// İş günü sonunda (minute 905) üretim zinciri mesleklerinin çıktılarını ve ücretlerini işler.
    pub(in crate::sim) fn finish_production_work(&mut self) -> (f32, f32) {
        let (mut wage_sum, mut count) = (0.0f32, 0.0f32);
        let has_pen = self.has_pasture_pen();
        let has_weaver = self.has_weaver_shop();
        let has_pottery = self.has_pottery_shop();
        let season = self.season;

        for i in 0..self.people.len() {
            let Some(prof) = self.people[i].law.active_profession else {
                continue;
            };
            if prof.is_service() || self.isolated(&self.people[i]) {
                continue;
            }
            if self.people[i].activity != prof.activity() {
                continue;
            }
            let k = prof as usize;
            let home = self.people[i].home;
            let tool = self.homes[home].stock.take(Good::Tool, 0.012) / 0.012;
            let p = &mut self.people[i];
            let skill = p.law.ext_skills[k];
            let burnout = if p.needs.fun < 0.25 { 0.85 } else { 1.0 };
            let effort = (0.67 + 0.30 * p.personality.diligence + 0.43 * skill)
                * (0.58 + 0.42 * p.needs.health)
                * (1.0 + 0.15 * tool)
                * burnout;

            let h = &mut self.homes[home];
            let mut culled_for_crafts = 0.0;
            let value_produced: f32 = match prof {
                Profession::Shepherd => {
                    // Çoban kasabanın sürüsünü merada güder (kurt ve dağılmaya karşı); ücretini
                    // haftalık olarak sürü sahiplerinden alır. Yazın ve geç baharda ot biçer.
                    let pen_mul = if has_pen { 1.15 } else { 1.0 };
                    self.livestock.herd_effort += effort * pen_mul;
                    *self.livestock.shepherd_week.entry(p.id).or_default() += effort * pen_mul;
                    let mowing = season == 1 || (season == 0 && self.day % u64::from(DAYS_PER_SEASON) >= 10);
                    let hay = if mowing {
                        (2.2 * effort).min(self.livestock.forage * 0.02)
                    } else {
                        0.0
                    };
                    self.livestock.forage -= hay;
                    p.inventory[Good::Hay] += hay;
                    self.economy.output[Good::Hay as usize] += f64::from(hay);
                    let _ = &mut culled_for_crafts;
                    hay * self.economy.price[Good::Hay as usize] + 0.9 * effort
                }
                Profession::Weaver => {
                    let shop_mul = if has_weaver { 1.25 } else { 1.0 };
                    let wool_used = h.stock.take(Good::Wool, 2.2 * effort);
                    let cloth = if wool_used > 0.05 {
                        wool_used * 1.15 * shop_mul
                    } else {
                        // İlk geçiş gününde eldeki kırpıntıdan küçük dokuma; h.ext_crafts pazardan yün alır.
                        0.20 * effort * shop_mul
                    };
                    p.inventory[Good::Cloth] += cloth;
                    self.economy.output[Good::Cloth as usize] += f64::from(cloth);
                    cloth * self.economy.price[Good::Cloth as usize]
                }
                Profession::Potter => {
                    let shop_mul = if has_pottery { 1.25 } else { 1.0 };
                    let batch = (1.65 * effort)
                        .min(h.stock[Good::Stone] / 1.1)
                        .min(h.stock[Good::Wood] / 0.42);
                    h.stock.take(Good::Stone, batch * 1.1);
                    h.stock.take(Good::Wood, batch * 0.42);
                    let pots = (batch * 1.18 * shop_mul).max(0.0);
                    p.inventory[Good::Pottery] += pots;
                    self.economy.output[Good::Pottery as usize] += f64::from(pots);
                    pots * self.economy.price[Good::Pottery as usize]
                }
                Profession::Butcher => {
                    let batch = (2.2 * effort)
                        .min(h.stock[Good::Meat] / 1.0)
                        .min((h.stock[Good::Wood] / 0.25).max(0.5));
                    let meat_used = h.stock.take(Good::Meat, batch);
                    h.stock.take(Good::Wood, meat_used * 0.25);
                    let salt_used = h.stock.take(Good::Salt, meat_used * 0.15);
                    // Kalori korunur; tuzsuz kurutmada bir kısmı bozulur.
                    let salt_mul = if salt_used > 0.02 { 1.0 } else { 0.85 };
                    let cured = meat_used * crate::economy::CURED_YIELD * salt_mul;
                    p.inventory[Good::CuredMeat] += cured;
                    self.economy.output[Good::CuredMeat as usize] += f64::from(cured);
                    cured * self.economy.price[Good::CuredMeat as usize]
                }
                _ => continue,
            };

            let learn_rate = if p.age_days < 18 * DAYS_PER_YEAR {
                0.024
            } else {
                0.011
            };
            p.law.ext_skills[k] = (p.law.ext_skills[k] + (1.0 - p.law.ext_skills[k]) * learn_rate).min(0.98);
            p.needs.energy = (p.needs.energy - 0.35).max(0.0);
            h.stock.deposit(&mut p.inventory);

            // Kapalı devre hane içi ücret (klasik işlerle aynı yasa + O2 emek kıtlığı çarpanı).
            let wage = (((8.0 + value_produced.min(12.0) * 6.0) * self.economy.wage_multiplier) as u64)
                .min(h.coins / 8);
            h.coins -= wage;
            p.coins += wage;
            let paid = wage as f32 / 100.0;
            h.wage += 0.07 * (paid - h.wage);
            h.record_livelihood_income(self.day, wage);
            let hid = h.house_id;
            let is_herd = matches!(prof, Profession::Shepherd | Profession::Butcher);
            self.power
                .record_house_income(hid, self.day, wage, is_herd);
            wage_sum += paid;
            count += 1.0;

            self.laws.services.prof_work_days[k] += 1;
            self.economy.work_days += 1;
            if self.laws.switches.craft_specialization && culled_for_crafts > 0.0 {
                self.craft_cull_byproducts(home, culled_for_crafts);
            }
        }
        (wage_sum, count)
    }
}

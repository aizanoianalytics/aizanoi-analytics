//! Narh: muhtarın tavan (ekmek, et) ya da taban (tahıl) fiyat kararı.
//!
//! Osmanlı'da kadı ve muhtesibin koyduğu narh gibi: fiyat birden fırlayınca muhtar halkın
//! şikâyetiyle tavan koyabilir; tahıl çok ucuzlayınca tarlalı muhtar üreticiyi korumak için
//! taban koyabilir. Etkiler kendiliğinden doğar: narhta zarar eden satıcı malı çeker (kıtlık,
//! kuyruk), dürüstlüğü düşük satıcı karaborsada satar, üreticiler muhtara küser, tüketiciler
//! sevinir; oylar buna göre kayar.

use super::super::*;
use crate::economy::Good;
use serde::{Deserialize, Serialize};

/// Yürürlükteki narh.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Narh {
    pub good: Good,
    /// Narh fiyatı (eski akçe, `Economy::price` ölçeğinde).
    pub price: f32,
    /// true: tavan (en çok), false: taban (en az).
    pub ceiling: bool,
    pub since: u64,
    /// Narhı koyan muhtar.
    pub mayor: u32,
    /// Narh boyunca karşılanamayan talep (birim) ve karaborsa işlemi.
    #[serde(default)]
    pub unmet: f32,
    #[serde(default)]
    pub black_trades: u32,
    #[serde(default)]
    pub withheld: f32,
    /// Son gözden geçirmeden beri narhın piyasayı bağladığı (serbest fiyatın narhı aştığı) gün.
    #[serde(default)]
    pub binding: u32,
}

/// Narh sayaçları (rapor için birikimli).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct NarhStats {
    pub imposed: u32,
    pub lifted: u32,
    pub black_trades: u64,
    pub narh_days: u64,
    /// Kaldırılan narhın aynı mala yeniden konabileceği gün.
    #[serde(default)]
    pub cooldown: Vec<(Good, u64)>,
}

impl Sim {
    /// Meclis toplantısında narh kararları: kaldırma ya da yeni narh.
    pub(in crate::sim) fn step_narh(&mut self) {
        let Some(mi) = self.laws.stats.mayor_id.and_then(|id| self.index(id)) else {
            return;
        };
        let day = self.day;
        let (mayor_id, gen, agree, amb, honest) = {
            let m = &self.people[mi];
            (m.id, m.personality.generosity, m.personality.agreeableness, m.personality.ambition, m.personality.honesty)
        };
        let mayor_home = self.people[mi].home;
        let mayor_has_field = self.homes[mayor_home].grain_net_sold > 0.5
            || (self.day < 30 && self.homes[mayor_home].field_id.is_some());

        // 1) Yürürlükteki narhları gözden geçir.
        let mut keep = Vec::new();
        for n in std::mem::take(&mut self.laws.narh) {
            let age = day.saturating_sub(n.since);
            // Kıtlık uzadıkça ya da koyan muhtar gidince narhın sürmesi zorlaşır; muhtarın
            // inadı (hırs) ve halkçılığı (cömertlik) direnç verir.
            let shortage = (n.unmet / (age.max(1) as f32 * 2.0)).min(1.0);
            let new_mayor = n.mayor != mayor_id;
            let pressure = 0.15 * shortage * (age as f32 / 15.0).min(3.0)
                + if new_mayor { 0.35 } else { 0.0 }
                + if age > 120 { 0.25 } else { 0.0 }
                - 0.10 * gen;
            // Narh artık bağlamıyorsa (serbest fiyat narhın içinde kalıyorsa) gereksizdir.
            let normal = n.binding == 0;
            let lift = age >= 20 && (normal || self.people[mi].law.rng.unit() < pressure);
            if lift {
                self.laws.narh_stats.lifted += 1;
                self.laws.narh_stats.cooldown.retain(|c| c.0 != n.good);
                self.laws.narh_stats.cooldown.push((n.good, day + u64::from(DAYS_PER_YEAR)));
                let why = if normal {
                    "fiyat kendiliğinden yatıştı"
                } else if new_mayor {
                    "yeni muhtar narhı tanımadı"
                } else if n.ceiling {
                    "kıtlık ve satıcıların direnci"
                } else {
                    "satılamayan mal birikti, alıcılar direndi"
                };
                self.chronicle.record_actors(
                    day,
                    vec![mayor_id],
                    format_args!(
                        "Meclis {} narhını kaldırdı ({}); narh {} gün sürdü, karaborsada {} işlem görüldü.",
                        n.good.label(),
                        why,
                        age,
                        n.black_trades
                    ),
                );
            } else {
                let mut n = n;
                n.binding = 0;
                keep.push(n);
            }
        }
        self.laws.narh = keep;
        // Satıcı haneler: fırıncılık bilen, sürü/kasaplık sahibi ya da tarlalı haneler.
        let mut bakers = vec![false; self.homes.len()];
        let mut herders = vec![false; self.homes.len()];
        for p in &self.people {
            if p.skills[crate::person::Job::Bake as usize] > 0.50 {
                bakers[p.home] = true;
            }
            if p.law.ext_skills[crate::person::Profession::Butcher as usize] > 0.25
                || p.law.ext_skills[crate::person::Profession::Shepherd as usize] > 0.25
            {
                herders[p.home] = true;
            }
        }
        let mut herd = std::collections::BTreeMap::<u32, u32>::new();
        for a in &self.livestock.animals {
            if a.species != super::livestock::Species::Chicken {
                *herd.entry(a.owner).or_insert(0) += 1;
            }
        }
        for (h, home) in self.homes.iter().enumerate() {
            if herd.get(&home.house_id).copied().unwrap_or(0) >= 4 {
                herders[h] = true;
            }
        }

        // 2) Yeni narh: fiyat son ortalamasından çok saptıysa muhtar kişiliğine göre karar verir.
        for (good, ceiling) in [(Good::Bread, true), (Good::Meat, true), (Good::Grain, false)] {
            if self.laws.narh.iter().any(|n| n.good == good)
                || self.laws.narh_stats.cooldown.iter().any(|c| c.0 == good && c.1 > day)
            {
                continue;
            }
            let g = good as usize;
            let price = self.economy.price[g];
            let expect = self.economy.expected_price(good);
            let seller_home = |hi: usize| match good {
                Good::Bread => bakers[hi],
                Good::Meat => herders[hi],
                _ => self.homes[hi].grain_net_sold > 0.5
                    || (self.day < 30 && self.homes[hi].field_id.is_some()),
            };
            let mayor_sells = seller_home(mayor_home);
            let (trigger, chance, narh_price) = if ceiling {
                let ratio = price / expect.max(0.001);
                let hungry = self.people.iter().filter(|p| p.needs.hunger > 0.35).count() as f32
                    / self.people.len().max(1) as f32;
                let chance = (0.30 * gen + 0.25 * agree + 0.20 * hungry * 3.0
                    - if mayor_sells { 0.30 } else { 0.0 }
                    - 0.10 * amb)
                    .clamp(0.0, 0.6);
                // Ekmek narhı un fiyatına bağlanır (maliyet + makul kâr); et narhı alışılmış fiyat.
                let np = if good == Good::Bread {
                    self.economy.input_cost_of(good) * 1.10
                } else {
                    expect
                };
                (ratio > 1.30, chance, np)
            } else {
                let ratio = price / expect.max(0.001);
                let chance = if mayor_has_field { (0.25 + 0.30 * amb - 0.15 * honest).clamp(0.0, 0.5) } else { 0.08 };
                (ratio < 0.70, chance, expect * 0.90)
            };
            if !trigger || self.people[mi].law.rng.unit() >= chance {
                continue;
            }
            self.laws.narh.push(Narh {
                good,
                price: narh_price,
                ceiling,
                since: day,
                mayor: mayor_id,
                unmet: 0.0,
                black_trades: 0,
                withheld: 0.0,
                binding: 1,
            });
            self.laws.narh_stats.imposed += 1;
            // Siyasi tepki: satıcı haneler muhtara küser, alıcılar memnun olur.
            let mut angry = 0u32;
            let mut pleased = 0u32;
            for i in 0..self.people.len() {
                if self.people[i].age() < 16.0 || self.people[i].id == mayor_id {
                    continue;
                }
                let home = self.people[i].home;
                let sells = seller_home(home);
                let poor = self.homes[home].coins + self.people[i].coins < self.homes[home].members as u64 * 900;
                let delta = match (ceiling, sells) {
                    (true, true) | (false, false) => -0.12,
                    (true, false) => if poor { 0.08 } else { 0.04 },
                    (false, true) => 0.07,
                };
                if delta < 0.0 {
                    angry += 1;
                } else {
                    pleased += 1;
                }
                self.people[i].remember(day, mayor_id, crate::person::Interaction::Narh, delta);
            }
            self.chronicle.record_with_reason(
                day,
                vec![mayor_id],
                format_args!(
                    "Muhtar {} {} {} narhı koydu: {} akçe. {} kişi memnun, {} kişi küskün.",
                    self.people[mi].name,
                    good.label(),
                    if ceiling { "için tavan" } else { "için taban" },
                    crate::sim::akce((narh_price * 100.0).round() as u64),
                    pleased,
                    angry
                ),
                Some(if ceiling {
                    format!("fiyat son ortalamasının %{:.0} üstüne çıktı", 100.0 * (price / expect.max(0.001) - 1.0))
                } else {
                    format!("tahıl fiyatı son ortalamasının %{:.0} altına düştü", 100.0 * (1.0 - price / expect.max(0.001)))
                }),
            );
        }
    }
}

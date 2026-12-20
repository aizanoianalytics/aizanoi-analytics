//! Yeni 6 temel ihtiyacın (saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen)
//! günlük düşme/dolma yasaları, tapınak/yas eylemi ve açlık şoku takibi.
//!
//! Her ihtiyacın hem düşme yasası hem karşılayan mevcut bir eylemi vardır;
//! henüz eklenmemiş yapı/mesleklere (şifahane, okul, bekçi, çömlekçi, festival…)
//! bağlanan kısımlar Parça 2–4 için temiz kanca olarak hazırlanmıştır.

use super::*;
use crate::sim::personality::ShockKind;

impl Sim {
    /// Gün sonunda 6 yeni ihtiyacı günceller ve 7 gün üst üste açlık şokunu denetler.
    pub(in crate::sim) fn update_daily_needs(&mut self) {
        let n = self.people.len();
        if n == 0 {
            return;
        }
        let winter = self.season == 3;
        let well = self.laws.stats.well;
        let lamps = self.laws.stats.lamps;
        let mayor_id = self.laws.stats.mayor_id;
        let quarantine = self.laws.stats.quarantine;
        let recent_crime = self
            .laws
            .last_theft_day
            .is_some_and(|d| self.day <= d + 15);

        let n_homes = self.homes.len();
        let mut home_has_debt = vec![false; n_homes];
        for d in &self.laws.debts {
            if let Some(i) = self.index(d.borrower) {
                home_has_debt[self.people[i].home] = true;
            }
        }

        let guardhouse_bonus =
            (self.completed_building_count(BuildingKind::Guardhouse) as f32 * 0.045).min(0.09)
                + (self.active_guard_indices().len() as f32 * 0.045).min(0.09);
        let wall_bonus = if self.has_wall() { 0.07 } else { 0.0 };
        let infirmary_bonus = if self.has_infirmary() { 0.03 } else { 0.0 };
        let extra_wells = self
            .completed_building_count(BuildingKind::Well)
            .saturating_sub(1);
        let well_extra_clean = (extra_wells as f32 * 0.012).min(0.024);

        let mut town_sick = 0usize;
        let mut wealth_sum = 0.0f32;
        let mut has_child_in_home = vec![false; n_homes];
        for p in &self.people {
            if p.law.illness > 0 {
                town_sick += 1;
            }
            if p.age_days < 18 * DAYS_PER_YEAR {
                has_child_in_home[p.home] = true;
            }
            let h = &self.homes[p.home];
            wealth_sum += (p.coins as f32 + h.coins as f32 / h.members.max(1) as f32) / 100.0;
        }
        let mean_wealth = (wealth_sum / n as f32).max(1.0);

        // Yakın arkadaş sayılarını önceden hesapla (borrowing çakışmasın).
        let friend_counts: Vec<usize> = (0..n).map(|i| self.close_friends(i).len()).collect();
        let mut hunger_shocks = Vec::new();

        for i in 0..n {
            let p = &mut self.people[i];
            let home = p.home;
            let h = &self.homes[home];
            let members = h.members.max(1);
            let members_f = members as f32;
            let age = p.age();
            let jailed = p.law.jail_until > self.day;
            let sick = p.law.illness >= 2;
            let mourning = p.law.mourning_until > self.day;
            let isolated = p.confined(self.day, quarantine);

            // Art arda 7 gün şiddetli açlık -> kişilik şoku
            if p.needs.hunger > 0.65 {
                p.law.hunger_streak = p.law.hunger_streak.saturating_add(1);
                if p.law.hunger_streak >= 7 {
                    p.law.hunger_streak = 0;
                    hunger_shocks.push(i);
                }
            } else {
                p.law.hunger_streak = 0;
            }
            // Faz 1 (O1): içsel suçluluk ve toplumsal utanç zamanla yavaşça söner.
            if p.law.guilt > 0.0 {
                p.law.guilt = if p.law.guilt < 0.005 { 0.0 } else { p.law.guilt * 0.94 };
            }
            if p.law.shame > 0.0 {
                p.law.shame = if p.law.shame < 0.005 { 0.0 } else { p.law.shame * 0.93 };
            }

            // 1. Saygınlık / Statü (status)
            let wealth = (p.coins as f32 + h.coins as f32 / members_f) / 100.0;
            let rel_wealth = ((wealth / mean_wealth).sqrt() - 1.0).clamp(-0.9, 1.6) * 0.14;
            let max_skill = p
                .skills
                .iter()
                .chain(p.law.ext_skills.iter())
                .copied()
                .fold(0.0f32, f32::max);
            let cloth_status = if h.has_cloth { 0.06 } else { 0.0 };
            let dyed_status = if self.laws.switches.craft_specialization {
                0.04 * self
                    .craft
                    .condition
                    .get(&h.house_id)
                    .map_or(0.0, |r| r[crate::sim::craft::DYED])
            } else {
                0.0
            };
            let mut status_target =
                0.50 + 0.30 * p.law.reputation + rel_wealth + 0.08 * max_skill + cloth_status + dyed_status;
            if mayor_id == Some(p.id) {
                status_target += 0.20;
            }
            if home_has_debt[home] {
                status_target -= 0.12;
            }
            status_target -= 0.09 * f32::from(p.law.defaults.min(3));
            if jailed {
                status_target -= 0.24;
            }
            // Faz M: görünür barınma yoksunluğu/fiilî statü saygınlığı hafifçe etkiler (mahalle etiketi cezası değil).
            match h.residence_kind() {
                crate::ResidenceKind::Outdoors => status_target -= 0.16,
                crate::ResidenceKind::Shack => status_target -= 0.07,
                crate::ResidenceKind::Guest => status_target -= 0.03,
                _ => {}
            }
            let working = p.job != Job::Rest
                || p.law.builder_site.is_some()
                || p.law.active_profession.is_some();
            if age >= 18.0 && !working && !sick && !jailed {
                status_target -= 0.05;
            }
            p.needs.status = (p.needs.status
                + 0.06 * (status_target.clamp(0.05, 0.98) - p.needs.status))
                .clamp(0.0, 1.0);

            // 2. Aidiyet / Sevgi (belonging)
            let b = p.needs.belonging;
            let mut b_drain = 0.105 * b;
            if age >= 20.0 && p.spouse.is_none() {
                b_drain += 0.018;
            }
            if members > h.capacity {
                // Kalabalık ev aidiyeti düşürür (Parça 3 yeni ev inşaat talebi kancası).
                b_drain += 0.022;
            }
            if mourning || isolated {
                b_drain += 0.028;
            }
            let mut b_gain = 0.0f32;
            if p.spouse.is_some() {
                b_gain += 0.024;
            }
            if members >= 2 && p.needs.hunger < 0.45 {
                b_gain += 0.010;
            }
            if age < 18.0 {
                b_gain += 0.036;
            }
            b_gain += 0.008 * (friend_counts[i].min(4) as f32);
            p.needs.belonging = (b - b_drain + b_gain).clamp(0.0, 1.0);

            // 3. Güvenlik (safety)
            let food_cov = (h.stock.food() / (members_f * 3.0).max(1.0)).min(1.0);
            let cash_cov = (wealth / 20.0).min(1.0);
            let mut safety_target = 0.25
                + 0.17 * lamps
                + 0.18 * food_cov
                + 0.09 * cash_cov
                + guardhouse_bonus
                + wall_bonus
                + infirmary_bonus;
            if recent_crime {
                safety_target -= 0.12;
            } else {
                safety_target += 0.04;
            }
            if winter && !h.warm {
                safety_target -= 0.12;
            }
            if winter && self.laws.switches.craft_specialization {
                let light = self
                    .craft
                    .condition
                    .get(&h.house_id)
                    .map_or(0.0, |r| r[crate::sim::craft::LIGHT]);
                safety_target += 0.04 * light;
            }
            if town_sick >= 4 {
                safety_target -= 0.12;
            }
            if quarantine {
                safety_target -= 0.06;
            }
            if home_has_debt[home] {
                safety_target -= 0.13;
            }
            if p.needs.hunger > 0.50 {
                safety_target -= 0.10;
            }
            match h.residence_kind() {
                crate::ResidenceKind::Outdoors => safety_target -= 0.18,
                crate::ResidenceKind::Shack => safety_target -= 0.06,
                _ => {}
            }
            p.needs.safety = (p.needs.safety
                + 0.09 * (safety_target.clamp(0.05, 0.98) - p.needs.safety))
                .clamp(0.0, 1.0);

            // 4. Anlam / İnanç (meaning)
            let m = p.needs.meaning;
            let mut m_drain = 0.042 * m + 0.012;
            if age >= 18.0 && !working && !sick && !jailed {
                m_drain += 0.010;
            }
            if mourning {
                m_drain += 0.016;
            }
            let mut m_gain = 0.0f32;
            if p.job != Job::Rest {
                let routine = (p.habit[p.job as usize] * 5.0).min(1.0);
                // Meraklı kişiler tekdüze rutin işte anlamı biraz daha hızlı yitirir.
                let curiosity_drag = 1.05 - 0.25 * p.personality.curiosity * routine;
                m_gain += 0.020 * curiosity_drag;
            } else if working {
                m_gain += 0.024;
            } else if age < 14.0 {
                m_gain += 0.018;
            }
            if age >= 18.0 && !p.children.is_empty() && has_child_in_home[home] {
                m_gain += 0.010;
            }
            if mayor_id == Some(p.id) {
                m_gain += 0.010;
            }
            p.needs.meaning = (m - m_drain + m_gain).clamp(0.0, 1.0);

            // 5. Eğlence / Keyif (fun) + Tükenmişlik takibi
            let f = p.needs.fun;
            if working && !isolated {
                p.law.work_streak = p.law.work_streak.saturating_add(1);
                let burnout_drain = 0.085 * f + 0.044 + 0.010 * f32::from(p.law.work_streak.min(5));
                p.needs.fun = (f - burnout_drain).clamp(0.0, 1.0);
            } else {
                p.law.work_streak = p.law.work_streak.saturating_sub(2);
                if jailed || sick || mourning {
                    p.needs.fun = (f - 0.060 * f - 0.028).clamp(0.0, 1.0);
                } else if age < 14.0 {
                    p.needs.fun = (f + 0.08 * (0.68 - f)).clamp(0.0, 1.0);
                } else {
                    p.needs.fun = (f - 0.045 * f + 0.038).clamp(0.0, 1.0);
                }
            }

            // 6. Hijyen (hygiene) — bulaşma duyarlılığına (health.rs) doğrudan bağlanır.
            let crowd_penalty = 0.018 * (members.saturating_sub(2) as f32);
            let job_dirt = if matches!(p.job, Job::Quarry | Job::Smith | Job::Farm | Job::Fish)
                || p.law.builder_site.is_some()
                || matches!(
                    p.law.active_profession,
                    Some(
                        crate::person::Profession::Shepherd
                            | crate::person::Profession::Potter
                            | crate::person::Profession::Butcher
                    )
                )
            {
                0.026
            } else {
                0.0
            };
            let cold_penalty = if winter && !h.warm { 0.018 } else { 0.0 };
            let shelter_dirt = match h.residence_kind() {
                crate::ResidenceKind::Outdoors => 0.030,
                crate::ResidenceKind::Shack => 0.014,
                _ => 0.0,
            };
            let decay_rate = 0.072 + crowd_penalty + job_dirt + cold_penalty + shelter_dirt;
            let pottery_hygiene = if h.has_pottery { 0.015 } else { 0.0 };
            let clean_gain = (0.034
                + 0.032 * well
                + well_extra_clean * 0.5
                + infirmary_bonus * 0.3
                + pottery_hygiene)
                * if !winter || h.warm { 1.0 } else { 0.65 }
                * if !working && !jailed {
                    1.22
                } else {
                    1.0
                };
            p.needs.hygiene =
                (p.needs.hygiene - decay_rate * p.needs.hygiene + clean_gain).clamp(0.05, 1.0);
        }

        for i in hunger_shocks {
            self.apply_personality_shock(i, ShockKind::SevereHunger);
        }
    }

    /// Akşam tapınak ibadeti (`Activity::Praying`) ve yas (`Activity::Mourning`) etkileri.
    /// C4 açıkken kazanç fiilî deneyimden doğar: günde en çok bir kazanç,
    /// `Δmeaning ≤ 0,18`; ulaşılamayan kişi fayda görmez.
    pub(in crate::sim) fn temple_service(&mut self) {
        if self.laws.switches.culture_rituals {
            self.temple_service_culture();
        } else {
            let worshippers: usize = self
                .people
                .iter()
                .filter(|p| p.tile == self.temple && p.activity == Activity::Praying)
                .count();
            for p in &mut self.people {
                if p.tile == self.temple && p.activity == Activity::Praying {
                    p.needs.meaning =
                        (p.needs.meaning + 0.18 + 0.10 * p.personality.devotion).min(1.0);
                    p.needs.safety = (p.needs.safety + 0.05).min(1.0);
                    if worshippers >= 2 {
                        p.needs.belonging = (p.needs.belonging + 0.05).min(1.0);
                        p.needs.social = (p.needs.social + 0.08).min(1.0);
                    }
                    p.signal(self.tick, Bubble::Prayer);
                } else if (p.tile == self.temple || p.tile == self.graveyard_tile)
                    && p.activity == Activity::Mourning
                {
                    p.needs.meaning = (p.needs.meaning + 0.14).min(1.0);
                    p.needs.belonging = (p.needs.belonging + 0.06).min(1.0);
                    p.signal(self.tick, Bubble::Sad);
                }
            }
        }
        // İmam tapınak bağış havuzu ve yas tesellisi.
        self.apply_imam_temple_service();
        // Tapınakta barışma aracılığı (imam / maneviyatı yüksek büyükler kancası).
        self.temple_reconciliation();
    }

    /// C4 ritüel akşamı: katılım fiilî harekettir; anlam kazancı deneyimden,
    /// günde tek ve sınırlı (`Δmeaning ≤ 0,18`); seküler alternatif aynı
    /// skalada açık seçenek olarak kalır (akşam planı mevcut yoldadır).
    fn temple_service_culture(&mut self) {
        use super::culture::RitualKind;
        let temple = self.temple;
        let graveyard = self.graveyard_tile;
        let worshippers: Vec<u32> = self
            .people
            .iter()
            .filter(|p| p.tile == temple && p.activity == Activity::Praying)
            .map(|p| p.id)
            .collect();
        let mourners: Vec<u32> = self
            .people
            .iter()
            .filter(|p| {
                (p.tile == temple || p.tile == graveyard) && p.activity == Activity::Mourning
            })
            .map(|p| p.id)
            .collect();
        let fellows = worshippers.len().saturating_sub(1);
        for pid in worshippers {
            let gain =
                self.culture_ritual_gain(pid, RitualKind::Worship, fellows, fellows >= 1);
            let Some(i) = self.index(pid) else {
                continue;
            };
            if gain > 0.0 {
                self.people[i].needs.meaning = (self.people[i].needs.meaning + gain).min(1.0);
                self.people[i].needs.safety = (self.people[i].needs.safety + 0.05).min(1.0);
                if fellows >= 1 {
                    self.people[i].needs.belonging =
                        (self.people[i].needs.belonging + 0.05).min(1.0);
                    self.people[i].needs.social = (self.people[i].needs.social + 0.08).min(1.0);
                }
                self.people[i].signal(self.tick, Bubble::Prayer);
            }
        }
        let shared = mourners.len() >= 2;
        for pid in mourners {
            let gain = self.culture_ritual_gain(pid, RitualKind::Mourning, 0, shared);
            let Some(i) = self.index(pid) else {
                continue;
            };
            if gain > 0.0 {
                self.people[i].needs.meaning = (self.people[i].needs.meaning + gain).min(1.0);
                self.people[i].needs.belonging =
                    (self.people[i].needs.belonging + 0.06).min(1.0);
                self.people[i].signal(self.tick, Bubble::Sad);
            }
        }
    }

    /// 150 yıllık "kimse saf tip değildir" ölçümü: arşiv + hâlâ yaşayanlar.
    pub fn behavior_mix(&self) -> BehaviorMix {
        let mut b = self.laws.behavior_mix;
        for p in &self.people {
            let total_sales = p.law.sales_honest + p.law.sales_cheated;
            if total_sales >= 5 {
                b.sellers_total += 1;
                if p.law.sales_cheated == 0 {
                    b.sellers_never_cheated += 1;
                } else if p.law.sales_honest == 0 {
                    b.sellers_always_cheated += 1;
                } else {
                    b.sellers_mixed += 1;
                    b.mixed_seller_honest_sales += u64::from(p.law.sales_honest);
                    b.mixed_seller_total_sales += u64::from(total_sales);
                }
            }
            let total_gift_ops = p.law.gifts_given + p.law.gifts_declined;
            if total_gift_ops >= 3 {
                b.donors_total += 1;
                if p.law.gifts_given == 0 {
                    b.donors_never_gave += 1;
                } else if p.law.gifts_declined == 0 {
                    b.donors_always_gave += 1;
                } else {
                    b.donors_mixed += 1;
                    b.mixed_donor_given += u64::from(p.law.gifts_given);
                    b.mixed_donor_ops += u64::from(total_gift_ops);
                }
            }
            if p.law.ever_fought {
                b.fighters_total += 1;
                if p.law.ever_reconciled {
                    b.fighters_reconciled += 1;
                }
            }
            if p.law.ever_jealous {
                b.jealous_total += 1;
                if p.law.ever_helped_while_jealous || p.law.gifts_given > 0 {
                    b.jealous_helped += 1;
                }
                if p.law.ever_helped_envied_target {
                    b.jealous_helped_target += 1;
                }
            }
        }
        b
    }
}

//! Faz 2 — Güç, himaye, haraç/koruma, sınırlı kan davası/sulh ve soyadı itibarı yasaları (G1–G6).
//!
//! İlkeler:
//! - ATAMA YOK, MEKANİZMA VAR: toplu oranlar hedeflenip ayarlanmaz; her sonuç bireysel karar
//!   formülleri, yerel kanıt, gerçek nakit/stok ve kurumsal kapasiteden (`K`, `J`) doğar.
//! - Kimse saf tip değildir: aynı kişi birine saygın usta, bir başkasına korkulan rakip olabilir.
//! - Her güç kararında gerçek formül terimlerinden hesaplanan `DecisionTrace` kaydedilir.
//! - Kapalı devre para korunumu: tüm transferler ve emanetler kuruşu kuruşuna korunur.

fn extortion_trace_label(label: &str) -> String {
    let root = label.strip_suffix(" hanesi").unwrap_or(label);
    format!("{root} hanesinden koruma/haraç istedi")
}

#[test]
fn audit1212_household_suffix() {
    assert_eq!(extortion_trace_label("Can hanesi"), "Can hanesinden koruma/haraç istedi");
}

use super::*;
use crate::{
    economy::Good,
    power::{
        ExtortionComplaint, ExtortionTension, FeudCase, FeudStatus, FightContext,
        GratitudeRecord, LineageRepEvent, PatronageCase, PendingHeavyTheft, PowerMetrics,
        PrestigeDomain, ProtectionRecord,
    },
    property::ContractKind,
    sim::{
        causal::{build_trace, CausalKind},
        personality::ShockKind,
    },
    OwnerRef,
};
use std::collections::{BTreeMap, BTreeSet};

impl Sim {
    // =========================================================================
    // 0. BAŞLATMA, SOY KOLU KİMLİĞİ VE ORTAK ÖLÇÜMLER (B, K, J, SERBEST NAKİT)
    // =========================================================================

    /// Mevcut tüm canlı kişilere yerleşimden (`home` slotu) bağımsız `lineage_id` atar
    /// (ilk kurulum veya v2/v3 -> v4 checkpoint göçünde güvenle çalışır).
    pub fn ensure_power_initialized(&mut self) {
        let mut by_home: BTreeMap<usize, u32> = BTreeMap::new();
        for p in &self.people {
            if p.lineage_id > 0 {
                by_home.entry(p.home).or_insert(p.lineage_id);
                if p.lineage_id >= self.power.next_lineage_id {
                    self.power.next_lineage_id = p.lineage_id + 1;
                }
                self.power
                    .lineages
                    .entry(p.lineage_id)
                    .or_insert_with(|| crate::power::LineageRecord {
                        lineage_id: p.lineage_id,
                        surname_index: p.surname,
                        score: 0.0,
                        events: std::collections::VecDeque::new(),
                    });
            }
        }
        for i in 0..self.people.len() {
            if self.people[i].lineage_id > 0 {
                continue;
            }
            let h = self.people[i].home;
            let surname = self.people[i].surname;
            let lid = if let Some(&existing) = by_home.get(&h) {
                existing
            } else {
                let fresh = self.power.alloc_lineage_id(surname);
                by_home.insert(h, fresh);
                fresh
            };
            self.people[i].lineage_id = lid;
        }
        self.format_version = SIM_FORMAT_VERSION;
    }

    /// Yerel güncel bir yetişkin günlük temel gıda sepeti bedeli (`B >= 40` kuruş).
    pub(crate) fn basic_food_basket_cents(&self) -> u64 {
        let bread = self.economy.price[Good::Bread as usize];
        let grain = self.economy.price[Good::Grain as usize];
        let raw = ((0.60 * bread + 0.40 * grain) * 100.0).round();
        (raw as u64).max(40)
    }

    /// `q(x) = clamp(x / B, 0, 1)`.
    pub(crate) fn q_basket(&self, cents: u64) -> f32 {
        let b = self.basic_food_basket_cents().max(1) as f32;
        (cents as f32 / b).clamp(0.0, 1.0)
    }

    /// Hanenin 7 günlük temel gıda rezervi düşülmüş serbest nakdi (en az 0).
    pub(crate) fn household_power_free_cash(&self, hi: usize) -> u64 {
        if hi >= self.homes.len() || self.homes[hi].members == 0 {
            return 0;
        }
        let b = self.basic_food_basket_cents();
        let reserve = 7u64.saturating_mul(b).saturating_mul(self.homes[hi].members as u64);
        let rep_coins = self
            .house_rep_index(hi)
            .map_or(0, |ri| self.people[ri].coins);
        self.homes[hi]
            .coins
            .saturating_add(rep_coins)
            .saturating_sub(reserve)
    }

    /// Kişinin kendi yetkilendirilmiş serbest nakdi (7 günlük temel gıda rezervi düşülmüş).
    pub(crate) fn person_free_cash(&self, pi: usize) -> u64 {
        let b = self.basic_food_basket_cents();
        let reserve = 7u64.saturating_mul(b);
        self.people[pi].coins.saturating_sub(reserve)
    }

    /// Hanenin son 60 günlük gerçekleşen net geçim geliri (kredi/miras/satış hariç).
    pub(crate) fn household_net_livelihood_60d(&self, hi: usize) -> u64 {
        if hi >= self.homes.len() {
            return 0;
        }
        let hid = self.homes[hi].house_id;
        let recorded = self.power.house_net_income_60d(hid, self.day);
        if recorded > 0 {
            recorded
        } else {
            // İlk günlerde 60 günlük pencere dolana dek fiilî ücret akışından kestirim.
            let members = self.homes[hi].members.max(1) as f32;
            let est = (self.homes[hi].wage.max(0.08) * 100.0 * 42.0 * (0.6 + 0.25 * members))
                .round() as u64;
            est.max(self.basic_food_basket_cents() * 8)
        }
    }

    /// Günlük fiilî bekçi erişim gözlemi (boş bekçi kulübesi = 0!).
    pub(crate) fn record_daily_guard_observation(&mut self) {
        let active = self.active_guard_indices();
        let obs_pct: u8 = if active.is_empty() {
            0
        } else {
            let reachable: f32 = active
                .iter()
                .map(|&gi| {
                    let g = &self.people[gi];
                    let dist = self.distance(g.tile, self.market);
                    let reach = if dist <= 72 { 1.0 } else { 0.55 };
                    reach * g.needs.health.clamp(0.4, 1.0)
                })
                .sum();
            ((reachable * 68.0).clamp(0.0, 100.0)).round() as u8
        };
        let idx = self.power.guard_obs_idx % 7;
        self.power.guard_obs_ring[idx] = obs_pct;
        self.power.guard_obs_idx = (idx + 1) % 7;
        self.power.guard_obs_count = self.power.guard_obs_count.saturating_add(1).min(7);
    }

    /// Kişinin bağımsız yetişkin hane bazlı ortak destek skoru (`[0,1]`) ve destekçi ID listesi.
    pub(crate) fn collective_support_for(&self, pi: usize) -> (f32, Vec<u32>) {
        let p = &self.people[pi];
        let pid = p.id;
        let own_home = p.home;
        let mut homes_seen: BTreeSet<usize> = BTreeSet::new();
        let mut signers: Vec<u32> = Vec::new();
        for q in &self.people {
            if q.home == own_home
                || q.id == pid
                || q.age() < 18.0
                || q.confined(self.day, self.laws.stats.quarantine)
            {
                continue;
            }
            if homes_seen.contains(&q.home) {
                continue;
            }
            if q.attitude(pid) > 0.25 && p.attitude(q.id) > 0.15 && !q.law.is_estranged(pid) {
                homes_seen.insert(q.home);
                signers.push(q.id);
                if signers.len() >= 3 {
                    break;
                }
            }
        }
        ((signers.len() as f32 / 3.0).clamp(0.0, 1.0), signers)
    }

    /// Yerel kurumsal endeksler: `(K, J, bekçi_kapsamı, meclis_icrası, ortak_destek, destekçiler)`.
    pub(crate) fn institutional_indices(&self, pi: usize) -> (f32, f32, f32, f32, f32, Vec<u32>) {
        let guard_cov = self.power.guard_coverage();
        let council_active = self.laws.switches.politics && self.laws.council.len() >= 2;
        let council_enf = self.power.council_enforcement(self.day, council_active);
        let (coll, signers) = self.collective_support_for(pi);
        let j_idx = (0.55 * guard_cov + 0.45 * council_enf).clamp(0.0, 1.0);
        let k_idx = (0.45 * guard_cov + 0.35 * council_enf + 0.20 * coll).clamp(0.0, 1.0);
        (k_idx, j_idx, guard_cov, council_enf, coll, signers)
    }

    /// Kasaba geneli kurumsal bileşen `J`.
    pub(crate) fn town_j_index(&self) -> f32 {
        let guard_cov = self.power.guard_coverage();
        let council_active = self.laws.switches.politics && self.laws.council.len() >= 2;
        let council_enf = self.power.council_enforcement(self.day, council_active);
        (0.55 * guard_cov + 0.45 * council_enf).clamp(0.0, 1.0)
    }

    fn record_council_outcome(&mut self, enforced: bool) {
        let cutoff = self.day.saturating_sub(60);
        while self
            .power
            .council_outcomes_60d
            .front()
            .is_some_and(|&(d, _)| d < cutoff)
        {
            self.power.council_outcomes_60d.pop_front();
        }
        self.power.council_outcomes_60d.push_back((self.day, enforced));
    }

    // =========================================================================
    // 1. G1 — KORKU VE ALAN BAZLI SAYGI (`power_status`)
    // =========================================================================

    pub(crate) fn record_fear_evidence(
        &mut self,
        event_id: u64,
        observer_id: u32,
        target_id: u32,
        reliability: f32,
        magnitude: f32,
    ) {
        if !self.laws.switches.power_status
            || observer_id == target_id
            || reliability <= 0.0
            || magnitude <= 0.0
        {
            return;
        }
        if !self.power.seen_evidence.insert((event_id, observer_id)) {
            return;
        }
        let sens = self
            .index(observer_id)
            .map(|oi| crate::sim::personality::fear_sensitivity(&self.people[oi]))
            .unwrap_or(1.0);
        let eff_mag = (magnitude * sens).clamp(0.0, 1.0);
        let cur = self.power.fear_of(observer_id, target_id);
        let next = (cur + 0.25 * reliability.clamp(0.0, 1.0) * eff_mag * (1.0 - cur))
            .clamp(0.0, 1.0);
        if next >= 0.01 {
            self.power.fear.insert((observer_id, target_id), next);
        }
    }

    pub(crate) fn record_prestige_evidence(
        &mut self,
        event_id: u64,
        observer_id: u32,
        target_id: u32,
        domain: PrestigeDomain,
        reliability: f32,
        magnitude: f32,
    ) {
        if !self.laws.switches.power_status
            || observer_id == target_id
            || reliability <= 0.0
            || magnitude <= 0.0
        {
            return;
        }
        // Saygı ve korku farklı gözlem kanalları olduğundan aynı olay ID'si domain ile ayrılır.
        let key_ev = event_id.wrapping_mul(3).wrapping_add(domain as u64 + 1);
        if !self.power.seen_evidence.insert((key_ev, observer_id)) {
            return;
        }
        let map = match domain {
            PrestigeDomain::Craft => &mut self.power.prestige_craft,
            PrestigeDomain::Service => &mut self.power.prestige_service,
        };
        let cur = map.get(&(observer_id, target_id)).copied().unwrap_or(0.0);
        let next = (cur + 0.25 * reliability.clamp(0.0, 1.0) * magnitude.clamp(0.0, 1.0) * (1.0 - cur))
            .clamp(0.0, 1.0);
        if next >= 0.01 {
            map.insert((observer_id, target_id), next);
        }
    }

    /// Karşı kanıt: fail yenilgi, hapis veya yaptırım alınca yerel korkuyu yarıya indirir.
    pub(crate) fn apply_fear_counter_evidence(&mut self, target_id: u32, observers: Option<&[u32]>) {
        if !self.laws.switches.power_status {
            return;
        }
        let mut to_remove = Vec::new();
        for (&(obs, tgt), val) in &mut self.power.fear {
            if tgt != target_id {
                continue;
            }
            if let Some(list) = observers {
                if !list.contains(&obs) {
                    continue;
                }
            }
            *val *= 0.5;
            if *val < 0.01 {
                to_remove.push((obs, tgt));
            }
        }
        for k in to_remove {
            self.power.fear.remove(&k);
        }
    }

    /// Karşı kanıt: yakalanan hile, zimmet veya kayırma ilgili saygıyı yarıya indirir.
    pub(crate) fn apply_prestige_counter_evidence(
        &mut self,
        target_id: u32,
        domain: PrestigeDomain,
    ) {
        if !self.laws.switches.power_status {
            return;
        }
        let map = match domain {
            PrestigeDomain::Craft => &mut self.power.prestige_craft,
            PrestigeDomain::Service => &mut self.power.prestige_service,
        };
        let mut to_remove = Vec::new();
        for (&(obs, tgt), val) in map.iter_mut() {
            if tgt != target_id {
                continue;
            }
            *val *= 0.5;
            if *val < 0.01 {
                to_remove.push((obs, tgt));
            }
        }
        for k in to_remove {
            map.remove(&k);
        }
    }

    /// Yakındaki gözlemcilere hizmet veya zanaat saygısı yayar (doğrudan tanıklık 1.0).
    pub(crate) fn broadcast_local_prestige(
        &mut self,
        actor_id: u32,
        domain: PrestigeDomain,
        magnitude: f32,
        radius: u16,
    ) {
        if !self.laws.switches.power_status {
            return;
        }
        let Some(ai) = self.index(actor_id) else {
            return;
        };
        let atile = self.people[ai].tile;
        let ev_id = self.power.alloc_event_id();
        let observers: Vec<u32> = self
            .people
            .iter()
            .filter(|q| {
                q.id != actor_id
                    && q.age() >= 14.0
                    && !q.confined(self.day, self.laws.stats.quarantine)
                    && self.distance(q.tile, atile) <= radius
            })
            .take(16)
            .map(|q| q.id)
            .collect();
        for obs in observers {
            self.record_prestige_evidence(ev_id, obs, actor_id, domain, 1.0, magnitude);
        }
    }

    fn step_g1_weekly(&mut self) {
        let j_town = self.town_j_index();
        let k_town = (0.80 * j_town + 0.10).clamp(0.0, 1.0);
        let fear_mul = (0.80 - 0.15 * k_town).clamp(0.55, 0.85);
        self.power.fear.retain(|_, v| {
            *v *= fear_mul;
            *v >= 0.01
        });
        self.power.prestige_craft.retain(|_, v| {
            *v *= 0.94;
            *v >= 0.01
        });
        self.power.prestige_service.retain(|_, v| {
            *v *= 0.94;
            *v >= 0.01
        });
        if self.power.seen_evidence.len() > 2048 {
            self.power.seen_evidence.clear();
        }
        if !self.laws.switches.power_status {
            return;
        }
        // Haftalık gözlenen ustalık ve hizmet başarısı saygısı (servet/tapu/kavga DEĞİL!).
        let mut craft_stars: Vec<(u32, f32)> = Vec::new();
        let mut service_stars: Vec<(u32, f32)> = Vec::new();
        for p in &self.people {
            if p.age() < 18.0 || p.confined(self.day, self.laws.stats.quarantine) {
                continue;
            }
            let best_skill = p.skills.iter().copied().fold(0.0f32, f32::max);
            if best_skill >= 0.72 && p.law.sales_honest >= 3 {
                craft_stars.push((p.id, ((best_skill - 0.50) * 1.4).clamp(0.25, 0.90)));
            }
            if self.laws.services.holds_any_post(p.id) && p.law.reputation >= 0.0 {
                service_stars.push((p.id, (0.45 + 0.35 * p.law.reputation).clamp(0.30, 0.85)));
            }
        }
        for (aid, mag) in craft_stars.into_iter().take(12) {
            self.broadcast_local_prestige(aid, PrestigeDomain::Craft, mag, 26);
        }
        for (aid, mag) in service_stars.into_iter().take(8) {
            self.broadcast_local_prestige(aid, PrestigeDomain::Service, mag, 30);
        }
    }

    // =========================================================================
    // 2. G5 — SOYADI / HANE KOLU İTİBARI VE BERAAT (`power_family_reputation`)
    // =========================================================================

    pub(crate) fn record_lineage_rep_event(
        &mut self,
        event_id: u64,
        lineage_id: u32,
        surname_index: usize,
        delta: f32,
    ) {
        if !self.laws.switches.power_family_reputation || lineage_id == 0 || delta.abs() < 0.001 {
            return;
        }
        let rec = self
            .power
            .lineages
            .entry(lineage_id)
            .or_insert_with(|| crate::power::LineageRecord {
                lineage_id,
                surname_index,
                score: 0.0,
                events: std::collections::VecDeque::new(),
            });
        // Olay ID'si en çok bir kez yazılır.
        if rec.events.iter().any(|e| e.event_id == event_id) {
            return;
        }
        if rec.events.len() >= 32 {
            rec.events.pop_front();
        }
        rec.events.push_back(LineageRepEvent {
            event_id,
            day: self.day,
            delta,
            acquitted: false,
        });
        rec.score = (rec.score + delta).clamp(-1.0, 1.0);
        if delta > 0.0 {
            self.power.stats.family_rep_events_pos += 1;
        } else {
            self.power.stats.family_rep_events_neg += 1;
        }
    }

    /// Beraat/düzeltme: orijinal olayın katkısını tarihli kayıttan çıkarıp izlenimi yeniden kurar;
    /// ilgisiz iyi işlere, genoma ve eski kişisel güvene dokunmaz.
    pub fn acquit_lineage_event(&mut self, lineage_id: u32, event_id: u64) -> bool {
        let Some(rec) = self.power.lineages.get_mut(&lineage_id) else {
            return false;
        };
        let mut found = false;
        for ev in &mut rec.events {
            if ev.event_id == event_id && !ev.acquitted {
                ev.acquitted = true;
                found = true;
            }
        }
        if found {
            rec.recompute_from_events(self.day);
            self.power.stats.family_rep_acquittals += 1;
        }
        found
    }

    fn step_g5_weekly(&mut self) {
        for rec in self.power.lineages.values_mut() {
            rec.score = (rec.score * 0.98).clamp(-1.0, 1.0);
            if rec.score.abs() < 0.002 {
                rec.score = 0.0;
            }
        }
    }

    // =========================================================================
    // 3. G2 — HARAÇ / ÖZEL KORUMA VE SİVİL DİRENÇ (`power_extortion`)
    // =========================================================================

    fn step_g2_weekly(&mut self) {
        let day = self.day;
        // 1. Süresi dolmuş koruma kayıtlarını ve gerilimleri temizle.
        let mut expired_protectors: Vec<u32> = Vec::new();
        self.power.protections.retain(|_, rec| {
            if rec.expires_day <= day {
                expired_protectors.push(rec.protector_id);
                false
            } else {
                true
            }
        });
        self.power
            .extortion_tensions
            .retain(|t| t.expires_day > day);

        // Ağ çöküşü tespiti: son bağı sona erdikten 14 gün sonra yeni geçerli bağ yoksa çöküş yazılır.
        let active_protectors: BTreeSet<u32> = self
            .power
            .protections
            .values()
            .map(|r| r.protector_id)
            .collect();
        let mut collapsed_ids: Vec<u32> = Vec::new();
        for (&pid, track) in &mut self.power.collectors {
            if track.ever_had_protection
                && !track.collapsed_logged
                && !active_protectors.contains(&pid)
                && day >= track.last_active_day + 14
            {
                track.collapsed_logged = true;
                collapsed_ids.push(pid);
            }
        }
        for cid in collapsed_ids {
            self.power.stats.networks_collapsed += 1;
            let cname = self.name(cid).to_owned();
            self.chronicle.record_actors(
                day,
                vec![cid],
                format_args!("{cname} çevresindeki özel koruma/haraç ağı yeni ödeme alamayıp dağıldı."),
            );
        }

        // Sıcak kapatmada yeni teklif yok; mevcut kayıtlar süresinde kapanır.
        // Ayrıca 0. günde (ilk seçim ve yerel temas öncesi) haraç açılmaz.
        if !self.laws.switches.power_extortion || day < 7 {
            return;
        }

        // Uygun hane-hafta paydası.
        let occupied_adult_homes: Vec<(usize, u32, usize)> = (0..self.homes.len())
            .filter_map(|hi| {
                if self.homes[hi].members == 0 {
                    return None;
                }
                let ri = self.house_rep_index(hi)?;
                if self.people[ri].age() < 18.0
                    || self.people[ri].confined(day, self.laws.stats.quarantine)
                {
                    return None;
                }
                Some((hi, self.homes[hi].house_id, ri))
            })
            .collect();
        self.power.stats.eligible_hh_weeks += occupied_adult_homes.len() as u64;
        if occupied_adult_homes.len() < 2 {
            return;
        }

        let b_cents = self.basic_food_basket_cents();
        let mut evaluated_target_homes: BTreeSet<u32> = BTreeSet::new();

        // Aday aktörler (kişilik eşiğiyle rol atanmaz — yalnız fiziksel/hukuki erişim filtresi,
        // ardından gerçek karar formülü!).
        let actor_indices: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                p.age() >= 18.0
                    && p.needs.health > 0.40
                    && !p.confined(day, self.laws.stats.quarantine)
            })
            .map(|(i, _)| i)
            .collect();

        let active_rival_count = active_protectors.len();

        for ai in actor_indices {
            let p = &self.people[ai];
            let aid = p.id;
            let a_home = p.home;
            let a_hid = self.homes[a_home].house_id;
            let a_door = self.home_door(a_home);
            let risk = p.personality.risk;
            let ambition = p.personality.ambition;
            let phys = p.genome.constitution * p.needs.health;
            let honesty = p.personality.honesty;
            let agreeableness = p.personality.agreeableness;

            // Matematiksel üst sınır ön elemesi (kararı değiştirmez, yüksek performans sağlar):
            // q<=1, support<=1, K>=0, rival>=0, legit>=0 iken bile <= 0 ise bu kişi asla teklif açamaz.
            let upper_bound = 0.25
                + 0.15 * risk
                + 0.12 * ambition
                + 0.10 * phys
                + 0.12
                - 0.14 * honesty
                - 0.10 * agreeableness;
            if upper_bound <= 0.0 {
                continue;
            }

            let (support_net, _) = self.collective_support_for(ai);
            // Haftalık meşru geçim alternatifi (7 günlük ücret akışı; tek günlük değil!).
            let legit_alt_cents = ((self.homes[a_home].wage * 100.0 * 7.0).round() as u64).max(30);
            let q_legit = self.q_basket(legit_alt_cents);
            let penalty_level = self.laws.stats.penalty;
            let hist_pay_rate = self
                .power
                .collectors
                .get(&aid)
                .map(|tr| {
                    let cutoff = day.saturating_sub(60);
                    let mut n = 0u32;
                    let mut paid = 0u32;
                    for &(d, ok) in &tr.demands_60d {
                        if d >= cutoff {
                            n += 1;
                            if ok {
                                paid += 1;
                            }
                        }
                    }
                    if n == 0 {
                        0.35
                    } else {
                        (paid as f32 / n as f32).clamp(0.05, 1.0)
                    }
                })
                .unwrap_or(0.35);

            let other_rivals = active_rival_count
                .saturating_sub(usize::from(active_protectors.contains(&aid)));
            let rival_pressure = (other_rivals as f32 / 2.0).clamp(0.0, 1.0);

            // En yüksek net seçenek farkına sahip yerel uygun hedef haneyi seç.
            let mut best_target: Option<(usize, u32, usize, u64, f32, f32, f32, f32, Vec<u32>)> =
                None;

            for &(thi, thid, tri) in &occupied_adult_homes {
                if thi == a_home || evaluated_target_homes.contains(&thid) {
                    continue;
                }
                // Aynı tahsilatçının aktif 7 günlük koruması altındaki haneye ikinci teklif yok.
                if self
                    .power
                    .protections
                    .get(&thid)
                    .is_some_and(|r| r.protector_id == aid && r.expires_day > day)
                {
                    continue;
                }
                let t_rep = &self.people[tri];
                let t_door = self.home_door(thi);
                let has_local_contact = self.distance(a_door, t_door) <= 38
                    || self.people[ai].trust.contains_key(&t_rep.id);
                if !has_local_contact {
                    continue;
                }
                let free_cash = self.household_power_free_cash(thi);
                let net_inc_60d = self.household_net_livelihood_60d(thi);
                let paid_60d = self.power.house_extortion_paid_60d(thid, day);
                let cap_rem = (net_inc_60d / 10).saturating_sub(paid_60d);
                let max_demand = free_cash.min(cap_rem).min(b_cents);
                if max_demand < 10 {
                    continue;
                }

                let (k_tgt, _j_tgt, _gc, _ce, coll_tgt, signers_tgt) =
                    self.institutional_indices(tri);
                let known_fear = if self.laws.switches.power_status {
                    self.power.fear_of(t_rep.id, aid)
                } else {
                    0.0
                };
                // Hedef bazlı beklenen ödeme oranı: yerel korku/baskı ve geçmiş ödeme payı.
                let exp_pay_rate = (0.50 * hist_pay_rate
                    + 0.50 * (known_fear * (1.0 - k_tgt) + 0.15 * support_net))
                    .clamp(0.05, 1.0);

                // Tavanın 1/4, 1/2 veya tamamından en yüksek seçenek farkını veren tutar.
                let mut candidates_amt = [max_demand / 4, max_demand / 2, max_demand];
                candidates_amt.sort_unstable();
                let mut last_amt = 0u64;
                for amt in candidates_amt {
                    if amt < 10 || amt == last_amt {
                        continue;
                    }
                    last_amt = amt;
                    let exp_col = (amt as f32 * exp_pay_rate).round() as u64;
                    let q_exp = self.q_basket(exp_col);
                    let sanction_cost = 0.16 * k_tgt * (0.60 + penalty_level);
                    let diff = 0.25 * q_exp
                        + 0.15 * risk
                        + 0.12 * ambition
                        + 0.10 * phys
                        + 0.12 * support_net
                        - 0.14 * honesty
                        - 0.10 * agreeableness
                        - 0.25 * k_tgt
                        - sanction_cost
                        - 0.15 * rival_pressure
                        - 0.12 * q_legit;
                    if diff > 0.0
                        && best_target.as_ref().is_none_or(|b| {
                            diff > b.4 || (diff == b.4 && thid < b.1)
                        })
                    {
                        best_target = Some((
                            thi,
                            thid,
                            tri,
                            amt,
                            diff,
                            q_exp,
                            k_tgt,
                            coll_tgt,
                            signers_tgt.clone(),
                        ));
                    }
                }
            }

            let Some((thi, thid, tri, amt, _diff, q_exp, k_tgt, coll_tgt, signers_tgt)) =
                best_target
            else {
                continue;
            };
            evaluated_target_homes.insert(thid);

            let tid = self.people[tri].id;
            let ev_id = self.power.alloc_event_id();
            self.power.stats.extortion_demands += 1;

            // Mevcut rakip koruyucu varsa fiilî refakat / araya girme (gerçek enerji harcanır!).
            let mut escort_mul = 1.0f32;
            let existing_prot = self
                .power
                .protections
                .get(&thid)
                .filter(|r| r.protector_id != aid && r.expires_day > day)
                .cloned();
            if let Some(rec) = existing_prot {
                if let Some(pi_prot) = self.index(rec.protector_id) {
                    let prot = &self.people[pi_prot];
                    let can_intervene = !prot.confined(day, self.laws.stats.quarantine)
                        && prot.needs.health > 0.40
                        && prot.needs.energy > 0.15;
                    let track = self.power.collectors.entry(rec.protector_id).or_default();
                    let cutoff = day.saturating_sub(60);
                    while track.escorts_60d.front().is_some_and(|&(d, _)| d < cutoff) {
                        track.escorts_60d.pop_front();
                    }
                    if can_intervene {
                        self.people[pi_prot].needs.energy =
                            (self.people[pi_prot].needs.energy - 0.08).max(0.0);
                        if let Some(r_mut) = self.power.protections.get_mut(&thid) {
                            r_mut.escorts_done = r_mut.escorts_done.saturating_add(1);
                        }
                        track.escorts_60d.push_back((day, true));
                        self.power.stats.escorts_fulfilled += 1;
                        escort_mul = 0.5;
                        self.people[pi_prot].signal(self.tick, Bubble::Shield);
                    } else {
                        track.escorts_60d.push_back((day, false));
                    }
                }
            }

            // Aktörün gerçek nedensellik izi (formül terimlerinden!).
            if self.laws.switches.causal_trace {
                let tr = build_trace(
                    day,
                    CausalKind::PowerExtortion,
                    extortion_trace_label(&self.household_name(thi)),
                    &[
                        ("beklenen tahsilat", 0.25 * q_exp),
                        ("risk ve hırs", 0.15 * risk + 0.12 * ambition),
                        ("fiziksel üstünlük ve sağlık", 0.10 * phys),
                        ("yerel destek ağı", 0.12 * support_net),
                    ],
                );
                self.people[ai].law.push_decision(tr);
            }

            // Çakışma kuralı: doğrudan duyulan talep G1 korkusuna tek seferlik sınırlı kanıt verir!
            let threat_mag = (0.35 + 0.35 * phys + 0.20 * support_net) * escort_mul;
            self.record_fear_evidence(ev_id, tid, aid, 1.0, threat_mag);

            let fear_val = if self.laws.switches.power_status {
                self.power.fear_of(tid, aid) * escort_mul
            } else {
                0.0
            };

            let obs_protection = self
                .power
                .collectors
                .get(&aid)
                .map(|tr| {
                    let cutoff = day.saturating_sub(60);
                    let mut n = 0u32;
                    let mut ok = 0u32;
                    for &(d, f) in &tr.escorts_60d {
                        if d >= cutoff {
                            n += 1;
                            if f {
                                ok += 1;
                            }
                        }
                    }
                    if n == 0 {
                        0.0
                    } else {
                        (ok as f32 / n as f32).clamp(0.0, 1.0)
                    }
                })
                .unwrap_or(0.0);

            let has_witness = !signers_tgt.is_empty()
                || self.active_guard_indices().iter().any(|&gi| {
                    self.distance(self.people[gi].tile, self.home_door(thi)) <= 42
                });
            let evidence = if has_witness { 0.85 } else { 0.45 };

            let q_amt = self.q_basket(amt);
            let t_safety = self.people[tri].needs.safety;
            let t_risk = self.people[tri].personality.risk;

            // Korkulan zorba karşısında özellikle yalnız (coll_tgt düşük) veya bekçisiz ortamda ödeme baskısı artar.
            let isolation_push = (1.0 - coll_tgt) * 0.22 * fear_val;
            let pay_score = 0.92 * fear_val * (1.0 - 0.55 * k_tgt)
                + isolation_push
                + 0.25 * obs_protection
                - 0.38 * q_amt;
            let refuse_score = 0.18 * t_safety + 0.15 * t_risk - 0.35 * fear_val;
            let report_score = 0.50 * k_tgt + 0.22 * evidence + 0.22 * coll_tgt - 0.48 * fear_val;

            // Kapanışta tavan ve serbest nakit yeniden doğrulanır!
            let free_now = self.household_power_free_cash(thi);
            let cap_now = (self.household_net_livelihood_60d(thi) / 10)
                .saturating_sub(self.power.house_extortion_paid_60d(thid, day));
            let can_pay = amt <= free_now && amt <= cap_now;

            let can_report = self.laws.switches.politics;
            let choice = if can_pay && pay_score > refuse_score && (!can_report || pay_score > report_score) {
                0u8 // Öde
            } else if can_report && report_score > refuse_score {
                2u8 // Başvur / birlikte diren
            } else {
                1u8 // Reddet
            };

            let actor_has_fight_win = self.people[ai].law.fight_wins > 0;
            let aname = self.people[ai].name.clone();
            let tname = self.people[tri].name.clone();

            match choice {
                0 => {
                    // ÖDE: kapalı devre para aktarımı (hane/kişi -> aktör).
                    let paid = self.debit_household(thi, amt);
                    if paid < amt {
                        // Beklenmedik likidite eksikliğinde iade et ve reddet dalına düş.
                        self.homes[thi].coins += paid;
                        self.power.stats.extortion_refused += 1;
                        continue;
                    }
                    self.people[ai].coins += paid;
                    self.power.stats.extortion_paid += 1;
                    self.power.stats.extortion_gross_cents += paid;
                    if actor_has_fight_win {
                        self.power.stats.fight_winners_extortion_net_cents += paid as i64;
                    } else {
                        self.power.stats.non_fighters_extortion_net_cents += paid as i64;
                    }
                    self.people[ai].law.extortion_net_lifetime += paid as i64;

                    let q60 = self.power.extortion_paid_60d.entry(thid).or_default();
                    let cutoff = day.saturating_sub(60);
                    while q60.front().is_some_and(|&(d, _)| d < cutoff) {
                        q60.pop_front();
                    }
                    q60.push_back((day, paid));

                    self.power.protections.insert(
                        thid,
                        ProtectionRecord {
                            event_id: ev_id,
                            protector_id: aid,
                            protector_house_id: a_hid,
                            protected_house_id: thid,
                            protected_rep_id: tid,
                            paid_cents: paid,
                            started_day: day,
                            expires_day: day + 7,
                            escorts_done: 0,
                        },
                    );
                    let trk = self.power.collectors.entry(aid).or_default();
                    while trk.demands_60d.front().is_some_and(|&(d, _)| d < cutoff) {
                        trk.demands_60d.pop_front();
                    }
                    trk.demands_60d.push_back((day, true));
                    trk.total_collected_cents += paid;
                    trk.last_active_day = day;
                    trk.ever_had_protection = true;
                    trk.collapsed_logged = false;

                    self.people[tri].needs.safety =
                        (self.people[tri].needs.safety - 0.10).max(0.0);
                    self.people[tri].remember(day, aid, Interaction::Gossip, -0.14);
                    self.people[ai].signal(self.tick, Bubble::Coin);
                    // Haraç tahsilatı cezasız kaldıkça zorbalık cesareti pekişir (Bandura 1973).
                    if self.power.stats.extortion_paid % 3 == 0 {
                        self.apply_personality_shock(ai, ShockKind::Impunity);
                    }

                    let reason = if self.laws.switches.causal_trace {
                        let tr = build_trace(
                            day,
                            CausalKind::PowerExtortion,
                            format!("{aname} için koruma bedeli ödedi"),
                            &[
                                ("korku ve kurum boşluğu", 0.65 * fear_val * (1.0 - k_tgt)),
                                ("gözlenen koruma hizmeti", 0.25 * obs_protection),
                                ("reddetmeye kıyasla korku baskısı", 0.30 * fear_val),
                            ],
                        );
                        let ph = tr.factors_phrase();
                        self.people[tri].law.push_decision(tr);
                        Some(ph)
                    } else {
                        None
                    };
                    if self.power.stats.extortion_paid <= 6
                        || self.power.stats.extortion_paid % 15 == 0
                    {
                        self.chronicle.record_with_reason(
                            day,
                            vec![aid, tid],
                            format_args!(
                                "{tname} hanesi, {aname} talebi üzerine 7 günlük koruma için {} akçe ödedi.",
                                akce(paid as u64)
                            ),
                            reason,
                        );
                    }
                }
                2 => {
                    // BAŞVUR / BİRLİKTE DİREN: meclise kanıtlı veya tanıklı başvuru!
                    self.power.stats.extortion_reported += 1;
                    let trk = self.power.collectors.entry(aid).or_default();
                    trk.demands_60d.push_back((day, false));

                    let prior_paid = self
                        .power
                        .protections
                        .get(&thid)
                        .filter(|r| r.protector_id == aid)
                        .map_or(0, |r| r.paid_cents);
                    self.power.extortion_complaints.push(ExtortionComplaint {
                        event_id: ev_id,
                        actor_id: aid,
                        victim_id: tid,
                        victim_house_id: thid,
                        day,
                        claimed_paid_cents: prior_paid,
                        evidence,
                        co_signers: signers_tgt.clone(),
                    });
                    self.people[tri].remember(day, aid, Interaction::Gossip, -0.18);
                    self.people[tri].signal(self.tick, Bubble::Shield);

                    let reason = if self.laws.switches.causal_trace {
                        let tr = build_trace(
                            day,
                            CausalKind::PowerExtortion,
                            format!("{aname} hakkında meclise başvurdu"),
                            &[
                                ("kurum ve bekçi güvencesi", 0.55 * k_tgt),
                                ("tanıklık ve kanıt gücü", 0.25 * evidence),
                                ("komşuların ortak desteği", 0.20 * coll_tgt),

                            ],
                        );
                        let ph = tr.factors_phrase();
                        self.people[tri].law.push_decision(tr);
                        Some(ph)
                    } else {
                        None
                    };
                    if (self.power.stats.extortion_reported == 1 && !signers_tgt.is_empty())
                        || self.power.stats.extortion_reported % 20 == 0
                    {
                        let joint = if signers_tgt.is_empty() {
                            String::new()
                        } else {
                            format!(" ({} komşu hanenin desteğiyle)", signers_tgt.len())
                        };
                        self.chronicle.record_with_reason(
                            day,
                            vec![tid, aid],
                            format_args!(
                                "{tname} hanesi, {aname} tarafından istenen haraca boyun eğmeyip{joint} meclise başvurdu."
                            ),
                            reason,
                        );
                    }
                }
                _ => {
                    // REDDET: ödeme yok, otomatik kavga yok; yalnız 7 günlük yerel gerilim G6'ya girer.
                    // Araçsal zorbalık profili (düşük H × yüksek risk × fiziksel güç) reddedilince gerilimi ve gözdağını tırmandırır.
                    let predatory_escalation = (1.0 - self.people[ai].personality.honesty)
                        * self.people[ai].personality.risk
                        * self.people[ai].genome.constitution;
                    self.power.stats.extortion_refused += 1;
                    let trk = self.power.collectors.entry(aid).or_default();
                    trk.demands_60d.push_back((day, false));
                    self.power.extortion_tensions.push(ExtortionTension {
                        event_id: ev_id,
                        actor_id: aid,
                        target_id: tid,
                        created_day: day,
                        expires_day: day + 7,
                        magnitude: (0.45 + 0.35 * q_amt + 0.25 * predatory_escalation).clamp(0.25, 1.0),
                    });
                    if predatory_escalation > 0.22 {
                        let intim_ev = self.power.alloc_event_id();
                        self.record_fear_evidence(intim_ev, tid, aid, 0.85, (0.30 + 0.40 * predatory_escalation).min(0.85));
                    }
                    self.people[tri].remember(day, aid, Interaction::Gossip, -0.12);
                    if self.laws.switches.causal_trace {
                        let tr = build_trace(
                            day,
                            CausalKind::PowerExtortion,
                            format!("{aname} haraç talebini reddetti"),
                            &[
                                ("kişisel güvenlik hissi", 0.20 * t_safety),
                                ("risk ve dik duruş", 0.15 * t_risk),
                                ("ödeme seçeneğinin maliyeti", if can_pay { 0.50 * q_amt } else { 0.0 }),
                            ],
                        );
                        self.people[tri].law.push_decision(tr);
                    }
                }
            }
        }
    }

    /// Mecliste haraç/baskı şikâyetlerinin çözümü (kanıtsız yaptırım YOK!).
    pub(crate) fn resolve_extortion_complaints_in_council(&mut self) {
        let complaints = std::mem::take(&mut self.power.extortion_complaints);
        if complaints.is_empty() {
            return;
        }
        let guard_cov = self.power.guard_coverage();
        let day = self.day;
        for c in complaints {
            // Kanıtsız başvuru açılabilir ama yaptırım için kanıt veya ortak tanık şarttır!
            let has_proof = c.evidence >= 0.50 || !c.co_signers.is_empty();
            if !has_proof {
                continue;
            }
            let Some(ai) = self.index(c.actor_id) else {
                continue;
            };
            // İcra gücü: aktif bekçi veya güçlü ortak destek veya meclis otoritesi gerekir.
            let can_enforce = guard_cov >= 0.25
                || c.co_signers.len() >= 2
                || (self.laws.council.len() >= 3 && self.people[ai].personality.risk < 0.65);
            if !can_enforce {
                self.record_council_outcome(false);
                continue;
            }
            self.record_council_outcome(true);
            self.power.stats.extortion_sanctioned += 1;

            // 1. Koruma kaydını derhal kapat.
            if self
                .power
                .protections
                .get(&c.victim_house_id)
                .is_some_and(|r| r.protector_id == c.actor_id)
            {
                self.power.protections.remove(&c.victim_house_id);
            }

            // 2. Gerçek iade (fail -> hak sahibi, para basmadan!).
            let rest_paid = if c.claimed_paid_cents > 0 {
                let p = self.people[ai].coins.min(c.claimed_paid_cents);
                self.people[ai].coins -= p;
                if let Some(vi) = self.index(c.victim_id) {
                    self.people[vi].coins += p;
                } else {
                    self.laws.stats.treasury_cents += p;
                }
                let rem = c.claimed_paid_cents.saturating_sub(p);
                if rem > 0 {
                    *self
                        .power
                        .unpaid_restitution
                        .entry((c.actor_id, c.victim_id))
                        .or_insert(0) += rem;
                }
                p
            } else {
                0
            };

            // 3. Kademeli meclis cezası (fail -> meclis kasası).
            let fine_target = (85.0 + 160.0 * self.laws.stats.penalty) as u64;
            let fine = self.people[ai].coins.min(fine_target);
            self.people[ai].coins -= fine;
            self.laws.stats.treasury_cents += fine;

            self.power.stats.extortion_restitution_cents += rest_paid;
            self.power.stats.extortion_fines_cents += fine;
            let loss = (rest_paid + fine) as i64;
            if self.people[ai].law.fight_wins > 0 {
                self.power.stats.fight_winners_extortion_net_cents -= loss;
            } else {
                self.power.stats.non_fighters_extortion_net_cents -= loss;
            }
            self.people[ai].law.extortion_net_lifetime -= loss;
            if let Some(trk) = self.power.collectors.get_mut(&c.actor_id) {
                trk.total_restituted_cents += rest_paid;
                trk.total_fined_cents += fine;
            }

            // 4. İtibar, utanç, korku karşı-kanıtı ve G5 soy kolu olumsuz kaydı!
            self.people[ai].law.reputation = (self.people[ai].law.reputation - 0.24).max(-1.0);
            self.people[ai].needs.status = (self.people[ai].needs.status - 0.20).max(0.0);
            if self.laws.switches.shame_guilt {
                self.people[ai].law.shame = (self.people[ai].law.shame + 0.35).min(1.0);
                self.apply_personality_shock(ai, ShockKind::PublicShame);
            }
            self.apply_fear_counter_evidence(c.actor_id, None);
            let a_lid = self.people[ai].lineage_id;
            let a_sur = self.people[ai].surname;
            self.record_lineage_rep_event(c.event_id, a_lid, a_sur, -0.18);
            self.record_crime_day();

            if self.power.stats.extortion_sanctioned <= 6
                || self.power.stats.extortion_sanctioned % 10 == 0
            {
                let aname = self.name(c.actor_id).to_owned();
                let vname = self.name(c.victim_id).to_owned();
                self.chronicle.record_actors(
                    day,
                    vec![c.actor_id, c.victim_id],
                    format_args!(
                        "Meclis, {vname} hanesine yönelik kanıtlı haraç baskısı nedeniyle {aname} hakkında {} akçe ceza ve durdurma kararı verdi.",
                        akce(fine as u64)
                    ),
                );
            }
        }
    }

    // =========================================================================
    // 4. G3 — HİMAYE (FAZ M TOPRAK + BORÇ), SEÇİM ZİYAFETİ VE İFŞA (`power_patronage`)
    // =========================================================================

    /// Seçmen ile aday/sponsor arasındaki Faz M toprak ve borç bağımlılığı (çift saymasız!).
    /// Dönen değer: `(bağ, toprak_bağı, borç_bağı)`.
    pub(crate) fn patronage_tie_between(
        &self,
        voter_idx: usize,
        patron_idx: usize,
    ) -> (f32, f32, f32) {
        if !self.laws.switches.power_patronage || voter_idx == patron_idx {
            return (0.0, 0.0, 0.0);
        }
        let v = &self.people[voter_idx];
        let c = &self.people[patron_idx];
        if v.home == c.home {
            return (0.0, 0.0, 0.0);
        }
        let v_hid = self.homes[v.home].house_id;
        let c_hid = self.homes[c.home].house_id;
        let c_id = c.id;
        let day = self.day;

        // 1. Faz M toprak/konut sözleşmesi bağımlılığı:
        //    `toprak = kullanım_geliri_payı * yenileme_yakınlığı * (1 - ikame)`
        let mut land_tie = 0.0f32;
        let alt_leases = self
            .property
            .listings
            .values()
            .filter(|l| {
                matches!(
                    l.kind,
                    crate::property::ListingKind::ForRentHousing
                        | crate::property::ListingKind::ForLeaseField
                )
            })
            .count();
        let substitutes = (alt_leases as f32 / 2.0).clamp(0.0, 1.0);
        let net_inc_60 = self.household_net_livelihood_60d(v.home).max(1) as f32;

        for ct in self.property.contracts.values() {
            if ct.tenant_house_id != v_hid {
                continue;
            }
            let same_landlord = ct.landlord == OwnerRef::Person(c_id)
                || ct.landlord == OwnerRef::Household(c_hid);
            if !same_landlord {
                continue;
            }
            let use_share = match ct.kind {
                ContractKind::Sharecrop { .. } | ContractKind::FixedFieldLease { .. } => {
                    let cult_n = self.household_cultivated_field_plots(v_hid).len().max(1);
                    (0.72 / cult_n as f32).clamp(0.25, 0.78)
                }
                ContractKind::HousingLease { weekly_rent_cents } => {
                    let rent_60 = (weekly_rent_cents * 8) as f32;
                    (rent_60 / net_inc_60).clamp(0.22, 0.72)
                }
            };
            let rem_days = ct.end_day.saturating_sub(day) as f32;
            let renewal_prox = (1.0 - rem_days / 60.0).clamp(0.15, 1.0);
            let t = (use_share * renewal_prox * (1.0 - 0.85 * substitutes)).clamp(0.0, 1.0);
            if t > land_tie {
                land_tie = t;
            }
        }

        // 2. Sosyal borç + Faz M ipotek bağımlılığı:
        //    `borç = q(60_gün_vadesi) * (1 - ikame_kredi)`
        let mut debt_due_60d = 0u64;
        if self.laws.switches.loans {
            for d in &self.laws.debts {
                let is_borrower = d.borrower == v.id
                    || self.index(d.borrower).is_some_and(|bi| self.people[bi].home == v.home);
                let is_lender = d.lender == c_id
                    || self.index(d.lender).is_some_and(|li| self.people[li].home == c.home);
                if is_borrower && is_lender && d.due <= day + 60 {
                    debt_due_60d = debt_due_60d.saturating_add(d.balance);
                }
            }
        }
        for lien in self.property.liens.values() {
            let is_lender = lien.lender_person_id == c_id
                || self
                    .index(lien.lender_person_id)
                    .is_some_and(|li| self.people[li].home == c.home);
            if lien.borrower_house_id == v_hid && is_lender && lien.due_day <= day + 60 {
                debt_due_60d = debt_due_60d.saturating_add(lien.balance_cents);
            }
        }
        let alt_lenders = self
            .people
            .iter()
            .filter(|q| {
                q.home != v.home
                    && q.home != c.home
                    && q.coins >= 1_200
                    && q.attitude(v.id) >= 0.22
            })
            .take(2)
            .count();
        let credit_sub = (alt_lenders as f32 / 2.0).clamp(0.0, 1.0);
        let debt_tie = if debt_due_60d > 0 {
            (self.q_basket(debt_due_60d) * (1.0 - 0.75 * credit_sub)).clamp(0.0, 1.0)
        } else {
            0.0
        };

        // Aynı malik/alacaklıya çift sayma yok: max(toprak, borç).
        let tie = land_tie.max(debt_tie).clamp(0.0, 1.0);
        (tie, land_tie, debt_tie)
    }

    /// Minnet (30 günde doğrusal söner, yalnız gerçek öğün/af sonrası bilinen sponsora).
    pub(crate) fn current_gratitude(&self, voter_id: u32, sponsor_id: u32) -> f32 {
        let Some(rec) = self.power.gratitudes.get(&(voter_id, sponsor_id)) else {
            return 0.0;
        };
        let elapsed = self.day.saturating_sub(rec.day);
        if elapsed >= 30 {
            return 0.0;
        }
        (rec.strength * (1.0 - elapsed as f32 / 30.0)).clamp(0.0, 1.0)
    }

    /// Seçim oylamasında G3 himaye + G1 hizmet saygısı katkıları.
    /// Dönen: `(delta_vote, prestige_bonus, tie_term, gratitude_term, conflict_pen, has_land, has_debt)`.
    pub(crate) fn vote_power_terms(
        &self,
        voter_idx: usize,
        cand_idx: usize,
    ) -> (f32, f32, f32, f32, f32, bool, bool) {
        let vid = self.people[voter_idx].id;
        let cid = self.people[cand_idx].id;
        let prestige_bonus = if self.laws.switches.power_status && voter_idx != cand_idx {
            0.10 * self.power.prestige_of(vid, cid, PrestigeDomain::Service)
        } else {
            0.0
        };
        if !self.laws.switches.power_patronage || voter_idx == cand_idx {
            return (0.0, prestige_bonus, 0.0, 0.0, 0.0, false, false);
        }
        let observability = if self.laws.switches.secret_ballot {
            0.0
        } else {
            1.0
        };
        let (tie, land_tie, debt_tie) = self.patronage_tie_between(voter_idx, cand_idx);
        let grat = self.current_gratitude(vid, cid);
        let proven_conflict = if self
            .power
            .proven_conflicts
            .get(&cid)
            .is_some_and(|&exp| exp > self.day)
        {
            1.0
        } else {
            0.0
        };
        let grat_term = 0.12 * grat;
        let tie_term = 0.18 * tie * observability;
        let conflict_pen = 0.25 * proven_conflict;
        let delta = (grat_term + tie_term - conflict_pen).clamp(-0.25, 0.30);
        (
            delta,
            prestige_bonus,
            tie_term,
            grat_term,
            conflict_pen,
            land_tie > 0.02,
            debt_tie > 0.02,
        )
    }

    /// Haftalık seçim penceresinde özel seçim ziyafeti ve borç/kira affı teklifleri (G3).
    fn step_g3_weekly(&mut self) {
        let day = self.day;
        // Süresi dolmuş minnet ve çatışma kayıtlarını temizle.
        self.power
            .gratitudes
            .retain(|_, r| day.saturating_sub(r.day) < 30);
        self.power.proven_conflicts.retain(|_, exp| *exp > day);

        if !self.laws.switches.power_patronage || !self.laws.switches.politics {
            return;
        }

        // Olağan seçim son 14 gün penceresi VEYA aktif protesto/erken seçim penceresi.
        let day_in_year = day % u64::from(DAYS_PER_YEAR);
        let in_election_window = day_in_year >= u64::from(DAYS_PER_YEAR) - 14
            || self.laws.protest_active_until > day;
        if !in_election_window {
            return;
        }
        let cycle = day / u64::from(DAYS_PER_YEAR);
        let b_cents = self.basic_food_basket_cents();
        let adult_count = self
            .people
            .iter()
            .filter(|p| p.age() >= 18.0 && !p.confined(day, self.laws.stats.quarantine))
            .count()
            .max(1) as f32;
        let mean_hunger = self.people.iter().map(|p| p.needs.hunger).sum::<f32>()
            / self.people.len().max(1) as f32;
        let audit_risk = if self.active_clerk_index().is_some() {
            0.55
        } else if self.laws.council.len() >= 2 {
            0.25
        } else {
            0.05
        };

        // Muhtemel aday veya servet/toprak sahibi yetişkin sponsorlar (en istekli 3 sponsor).
        let mut sponsors: Vec<(usize, f32)> = self
            .people
            .iter()
            .enumerate()
            .filter_map(|(i, p)| {
                if p.age() < 24.0
                    || p.law.reputation < -0.25
                    || p.confined(day, self.laws.stats.quarantine)
                {
                    return None;
                }
                if self.power.feast_used_cycle.contains(&(cycle, p.id)) {
                    return None;
                }
                let free = self.person_free_cash(i);
                if free < b_cents * 2 {
                    return None;
                }
                let drive = p.personality.ambition + 0.5 * (free as f32 / (b_cents * 12) as f32).min(1.0);
                Some((i, drive))
            })
            .collect();
        sponsors.sort_by(|a, b| b.1.total_cmp(&a.1).then(self.people[a.0].id.cmp(&self.people[b.0].id)));

        for (si, _) in sponsors.into_iter().take(3) {
            let sid = self.people[si].id;
            let shid = self.homes[self.people[si].home].house_id;
            let free = self.person_free_cash(si);
            let max_feast = (free / 4).min(b_cents * 4);
            if max_feast < b_cents {
                continue;
            }
            // Sponsorun bildiği yerel bağ sayısı ve beklenen oy marjı.
            let mut dep_count = 0usize;
            let mut rel_sum = 0.0f32;
            for vi in 0..self.people.len() {
                if vi == si || self.people[vi].age() < 18.0 {
                    continue;
                }
                let (tie, _, _) = self.patronage_tie_between(vi, si);
                if tie > 0.05 {
                    dep_count += 1;
                    rel_sum += ((self.people[si].attitude(self.people[vi].id) + 1.0) * 0.5).clamp(0.0, 1.0);
                }
            }
            let expected_margin = ((dep_count as f32 + 4.0) / adult_count).clamp(0.0, 1.0);
            let avg_rel = if dep_count > 0 {
                rel_sum / dep_count as f32
            } else {
                0.35
            };
            let amb = self.people[si].personality.ambition;
            let gen = self.people[si].personality.generosity;
            // Kişi başı öğün maliyetine göre normalize edilmiş bütçe yükü (`q(cost_per_4_guests)`).
            let q_cost = self.q_basket((max_feast / 4).max(1));
            let need_01 = (mean_hunger * 2.2 + 0.25).clamp(0.15, 1.0);
            let patron_score = 0.30 * expected_margin
                + 0.20 * amb
                + 0.15 * gen * need_01
                + 0.10 * avg_rel
                - 0.25 * q_cost
                - 0.20 * audit_risk;
            if patron_score <= 0.0 {
                continue;
            }

            // 1. ÖZEL SEÇİM ZİYAFETİ: sponsor -> özel emanet -> gerçek gıda tedarikçisi (kamu kasasına DOKUNMAZ!).
            let mut suppliers: Vec<(usize, Good, f32, u64)> = Vec::new();
            for hi in 0..self.homes.len() {
                if hi == self.people[si].home || self.homes[hi].members == 0 {
                    continue;
                }
                let n = self.homes[hi].members as f32;
                let picked = [
                    (Good::Bread, n * 0.8, 0.8),
                    (Good::Meat, n * 0.3, 0.8),
                    (Good::Fish, n * 0.6, 0.8),
                    (Good::Grain, n * 2.0, 1.2),
                    (Good::Flour, n * 0.3, 0.8),
                ]
                .into_iter()
                .find_map(|(good, keep, min_lot)| {
                    let extra = (self.homes[hi].stock[good] - keep).max(0.0);
                    if extra >= min_lot {
                        let unit = ((self.economy.price[good as usize] * 100.0).round() as u64).max(15);
                        Some((hi, good, extra.min(5.0), unit))
                    } else {
                        None
                    }
                });
                if let Some(sup) = picked {
                    suppliers.push(sup);
                }
            }
            if !suppliers.is_empty() {
                // Sponsor -> feast_escrow_cents -> tedarikçiler -> kalan sponsora iade (0 kuruş sapma!).
                self.people[si].coins -= max_feast;
                self.power.feast_escrow_cents += max_feast;

                let mut spent = 0u64;
                let mut meals_bought = 0.0f32;
                for (sup_hi, good, avail, unit_price) in suppliers.into_iter().take(4) {
                    let rem = max_feast.saturating_sub(spent);
                    if rem < unit_price {
                        break;
                    }
                    let units = ((rem / unit_price) as f32).min(avail);
                    if units < 0.5 {
                        continue;
                    }
                    let pay = ((units * unit_price as f32).round() as u64).min(rem);
                    let taken = self.homes[sup_hi].stock.take(good, units);
                    if taken > 0.05 && pay > 0 {
                        self.power.feast_escrow_cents -= pay;
                        self.homes[sup_hi].coins += pay;
                        spent += pay;
                        meals_bought += taken;
                    }
                }
                let leftover = max_feast.saturating_sub(spent);
                if leftover > 0 {
                    self.power.feast_escrow_cents -= leftover;
                    self.people[si].coins += leftover;
                }

                if spent > 0 && meals_bought >= 0.8 {
                    self.power.feast_used_cycle.insert((cycle, sid));
                    self.power.stats.feasts_held += 1;
                    self.power.stats.feast_cost_cents += spent;
                    let ev_id = self.power.alloc_event_id();

                    // Gerçek öğün dağıtımı (en çok 10 erişilebilir yetişkin seçmen; hayalî nakit YOK!).
                    let guests: Vec<usize> = (0..self.people.len())
                        .filter(|&vi| {
                            vi != si
                                && self.people[vi].home != self.people[si].home
                                && self.people[vi].age() >= 18.0
                                && !self.people[vi].confined(day, self.laws.stats.quarantine)
                        })
                        .take(((meals_bought / 0.8).floor() as usize).min(10))
                        .collect();
                    let grat_str = (0.35 + 0.25 * gen).clamp(0.30, 0.65);
                    for gi in &guests {
                        let gid = self.people[*gi].id;
                        self.people[*gi].needs.hunger =
                            (self.people[*gi].needs.hunger - 0.16).max(0.0);
                        self.people[*gi].needs.fun =
                            (self.people[*gi].needs.fun + 0.08).min(1.0);
                        self.power.gratitudes.insert(
                            (gid, sid),
                            GratitudeRecord {
                                strength: grat_str,
                                day,
                                source_event_id: ev_id,
                            },
                        );
                        self.people[*gi].signal(self.tick, Bubble::Food);
                    }
                    // Gönüllü seçim sofrası belgeli zorlama değildir; yalnız düşük dürüstlük/cömertlik
                    // ve yüksek hırs durumunda açık oylamada koşullu oy anlaşması veya kamu fonu
                    // suiistimali olarak kayda geçer (0 kuruş sapma).
                    let dishon = self.people[si].personality.honesty;
                    let is_corrupt = dishon < 0.35 && gen < 0.45 && amb > 0.62;
                    let conditional_vote_deal = is_corrupt
                        && !self.laws.switches.secret_ballot
                        && expected_margin > 0.35;
                    let public_funds_misuse = if is_corrupt
                        && self.laws.stats.mayor_id == Some(sid)
                        && self.laws.stats.treasury_cents >= 100
                    {
                        let skim = (self.laws.stats.treasury_cents / 10).clamp(1, 150);
                        self.laws.stats.treasury_cents -= skim;
                        self.people[si].coins += skim;
                        true
                    } else {
                        false
                    };
                    let ev_score = if conditional_vote_deal || public_funds_misuse {
                        0.72
                    } else {
                        0.35
                    };
                    self.power.patronage_cases.push(PatronageCase {
                        event_id: ev_id,
                        sponsor_id: sid,
                        candidate_id: sid,
                        day,
                        cost_cents: spent,
                        conditional_vote_deal,
                        public_funds_misuse,
                        evidence: ev_score,
                        complainant_id: None,
                        audited: false,
                        upheld: false,
                    });
                    let sname = self.people[si].name.clone();
                    let reason = if self.laws.switches.causal_trace {
                        let tr = build_trace(
                            day,
                            CausalKind::PowerPatronage,
                            "Özel seçim sofrası kurdu",
                            &[
                                ("beklenen oy marjı", 0.30 * expected_margin),
                                ("siyasi hırs", 0.20 * amb),
                                ("cömertlik ve kasaba ihtiyacı", 0.15 * gen * need_01),
                                ("yerel himaye ilişkileri", 0.10 * avg_rel),
                            ],
                        );
                        let ph = tr.factors_phrase();
                        self.people[si].law.push_decision(tr);
                        Some(ph)
                    } else {
                        None
                    };
                    if self.power.stats.feasts_held <= 6 || self.power.stats.feasts_held % 8 == 0 {
                        self.chronicle.record_with_reason(
                            day,
                            vec![sid],
                            format_args!(
                                "{sname} seçim öncesi kendi kesesinden {} akçe harcayarak {} seçmene sofra kurdu.",
                                akce(spent as u64),
                                guests.len()
                            ),
                            reason,
                        );
                    }
                }
            }

            // 2. Kira affı alacak siler; yazılı koşul veya doğrulanmış zorlama olmadan ihlal değildir.
            let target_contract_id = self
                .property
                .contracts
                .iter()
                .find(|(_, ct)| {
                    ct.arrears_cents >= 30
                        && (ct.landlord == OwnerRef::Person(sid)
                            || ct.landlord == OwnerRef::Household(shid))
                })
                .map(|(&cid, _)| cid);
            if let Some(cid) = target_contract_id {
                let (forgiven, thid) = {
                    let ct = self.property.contracts.get_mut(&cid).unwrap();
                    let forg = (ct.arrears_cents / 2).max(20);
                    ct.arrears_cents = ct.arrears_cents.saturating_sub(forg);
                    (forg, ct.tenant_house_id)
                };
                if let Some(thi) = self.house_index_by_id(thid) {
                    if let Some(tri) = self.house_rep_index(thi) {
                        let tid = self.people[tri].id;
                        let ev_id = self.power.alloc_event_id();

                        self.power.gratitudes.insert(
                            (tid, sid),
                            GratitudeRecord {
                                strength: 0.55,
                                day,
                                source_event_id: ev_id,
                            },
                        );
                        self.power.stats.patron_reliefs += 1;
                        let dishon = self.people[si].personality.honesty;
                        let cond_relief = dishon < 0.35
                            && gen < 0.45
                            && amb > 0.62
                            && expected_margin > 0.40;
                        self.power.patronage_cases.push(PatronageCase {
                            event_id: ev_id,
                            sponsor_id: sid,
                            candidate_id: sid,
                            day,
                            cost_cents: forgiven,
                            conditional_vote_deal: cond_relief,
                            public_funds_misuse: false,
                            evidence: if cond_relief { 0.70 } else { 0.30 },
                            complainant_id: None,
                            audited: false,
                            upheld: false,
                        });
                        if self.laws.switches.causal_trace {

                            let tr = build_trace(
                                day,
                                CausalKind::PowerPatronage,
                                "Kiracısının birikmiş kira borcunu affetti",
                                &[
                                    ("beklenen oy marjı", 0.30 * expected_margin),
                                    ("siyasi hırs", 0.20 * amb),
                                    ("cömertlik ve ihtiyaç", 0.15 * gen * need_01),
                                    ("kiracı/himaye bağı", 0.10 * avg_rel),
                                ],
                            );
                            self.people[si].law.push_decision(tr);
                        }
                    }
                }
            }
        }
    }

    /// G3 kâtip/rakip himaye denetimi (haftada en çok 1 dosya, `>= 0.60`; gönüllü sofra yanlış pozitif DEĞİL!).
    pub(crate) fn step_patronage_audit_in_council(&mut self) {
        if !self.laws.switches.power_patronage || !self.laws.switches.politics {
            return;
        }
        let day = self.day;
        self.power
            .patronage_cases
            .retain(|c| day.saturating_sub(c.day) <= 90);

        let auditor = self.active_clerk_index().or_else(|| {
            // Kâtip yoksa meclisteki en bağımsız dürüst üye.
            self.laws
                .council
                .iter()
                .filter_map(|&(id, _)| self.index(id))
                .max_by(|&a, &b| {
                    self.people[a]
                        .personality
                        .honesty
                        .total_cmp(&self.people[b].personality.honesty)
                })
        });
        let Some(au_idx) = auditor else {
            return;
        };
        let au_id = self.people[au_idx].id;
        let is_clerk = self.active_clerk_index() == Some(au_idx);
        let skill = if is_clerk {
            self.people[au_idx].law.ext_skills[crate::person::Profession::Clerk as usize]
        } else {
            self.people[au_idx].personality.honesty * 0.65
        };

        let mut best: Option<(usize, f32, f32, f32)> = None;
        for (idx, c) in self.power.patronage_cases.iter().enumerate() {
            if c.audited || c.sponsor_id == au_id {
                continue;
            }
            let indep = (1.0 - self.people[au_idx].attitude(c.sponsor_id).max(0.0)).clamp(0.1, 1.0);
            let comp_sup = if c.complainant_id.is_some() { 0.8 } else { 0.25 };
            let prio = 0.40 * c.evidence + 0.25 * indep + 0.20 * skill + 0.15 * comp_sup;
            if prio >= 0.60
                && best
                    .is_none_or(|b| prio > b.1 || (prio == b.1 && c.event_id < self.power.patronage_cases[b.0].event_id))
            {
                best = Some((idx, prio, indep, comp_sup));
            }
        }
        let Some((idx, _prio, indep, comp_sup)) = best else {
            return;
        };

        self.power.patronage_cases[idx].audited = true;
        self.power.stats.patron_audits += 1;
        let case = self.power.patronage_cases[idx].clone();

        // İhlal yalnız belgeli koşullu oy anlaşması veya kamu parası suiistimalinde kesinleşir!
        let violation = case.conditional_vote_deal || case.public_funds_misuse;
        if !violation {
            return;
        }
        self.power.patronage_cases[idx].upheld = true;
        self.power.stats.patron_violations_proven += 1;
        self.power.proven_conflicts.insert(case.candidate_id, day + 120);
        self.record_council_outcome(true);

        if let Some(si) = self.index(case.sponsor_id) {
            let fine = self.people[si].coins.min(260);
            self.people[si].coins -= fine;
            self.laws.stats.treasury_cents += fine;
            self.people[si].law.reputation = (self.people[si].law.reputation - 0.22).max(-1.0);
            if self.laws.switches.shame_guilt {
                self.people[si].law.shame = (self.people[si].law.shame + 0.30).min(1.0);
                self.apply_personality_shock(si, ShockKind::PublicShame);
            }
            let lid = self.people[si].lineage_id;
            let sur = self.people[si].surname;
            self.record_lineage_rep_event(case.event_id, lid, sur, -0.16);
        }
        // Mevcut dilekçe ve protesto yoluna bağlanır (otomatik oy iptali YOK!).
        self.laws.petitions.push(Petition {
            author: au_id,
            kind: PetitionKind::Accountability,
            day,
        });
        self.laws.stats.petitions += 1;
        self.laws.unmet_petitions = (self.laws.unmet_petitions + 3).min(40);
        if is_clerk {
            self.laws.services.clerk_catches_total += 1;
            self.broadcast_local_prestige(au_id, PrestigeDomain::Service, 0.55, 36);
        }

        let reason = if self.laws.switches.causal_trace {
            let tr = build_trace(
                day,
                CausalKind::PowerPatronage,
                "Koşullu oy himayesini belgeledi",
                &[
                    ("belgeli kanıt gücü", 0.40 * case.evidence),
                    ("denetçi bağımsızlığı", 0.25 * indep),
                    ("inceleme becerisi", 0.20 * skill),
                    ("şikâyet desteği", 0.15 * comp_sup),
                ],
            );
            let ph = tr.factors_phrase();
            self.people[au_idx].law.push_decision(tr);
            Some(ph)
        } else {
            None
        };
        let au_name = self.name(au_id).to_owned();
        let sp_name = self.name(case.sponsor_id).to_owned();
        self.chronicle.record_with_reason(
            day,
            vec![au_id, case.sponsor_id],
            format_args!(
                "{au_name}, {sp_name} tarafından kira affına bağlı koşullu oy anlaşması yapıldığını belgeledi; meclis ceza kesti."
            ),
            reason,
        );
    }

    // =========================================================================
    // 5. G4 — ONUR, SINIRLI KAN DAVASI, KUŞAK AKTARIMI VE SULH (`power_feuds`)
    // =========================================================================

    /// Ağır olay (ölüm, kavga yarası >= 0.20 veya 7 günde iade edilmemiş >= 7*B hırsızlık) sonrası
    /// sınırlı kan davası açılış değerlendirmesi.
    pub(crate) fn try_open_feud(
        &mut self,
        source_event_id: u64,
        offender_id: u32,
        victim_id: u32,
        severity: f32,
        damage_cents: u64,
        severity_label: &str,
    ) -> Option<u32> {
        self.try_open_feud_with_spouse(
            source_event_id,
            offender_id,
            victim_id,
            None,
            severity,
            damage_cents,
            severity_label,
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn try_open_feud_with_spouse(
        &mut self,
        source_event_id: u64,
        offender_id: u32,
        victim_id: u32,
        victim_spouse: Option<u32>,
        severity: f32,
        damage_cents: u64,
        severity_label: &str,
    ) -> Option<u32> {
        if !self.laws.switches.power_feuds || offender_id == victim_id {
            return None;
        }
        // Aynı kaynak olaydan ikinci dava açılmaz.
        if self
            .power
            .feuds
            .values()
            .any(|f| f.source_event_id == source_event_id)
        {
            return None;
        }
        let off_idx = self.index(offender_id)?;
        let off_lid = self.people[off_idx].lineage_id;
        let off_home = self.people[off_idx].home;

        // Hak sahipleri: mağdur canlıysa kendisi; ölüyse eşi (ölüm öncesi kaydedilen dahil) ve yetişkin çocukları.
        let mut rights_holders: Vec<u32> = Vec::new();
        let mut vic_lid = 0u32;
        if let Some(vi) = self.index(victim_id) {
            if self.people[vi].home == off_home {
                return None;
            }
            vic_lid = self.people[vi].lineage_id;
            rights_holders.push(victim_id);
        } else {
            for p in &self.people {
                if p.spouse == Some(victim_id)
                    || victim_spouse == Some(p.id)
                    || p.parents.is_some_and(|pars| pars.contains(&victim_id))
                {
                    if p.age() >= 16.0 && p.id != offender_id {
                        rights_holders.push(p.id);
                        if vic_lid == 0 {
                            vic_lid = p.lineage_id;
                        }
                    }
                }
            }
        }
        if rights_holders.is_empty() {
            return None;
        }

        let j_town = self.town_j_index();
        let mut carriers: BTreeMap<u32, (f32, u8)> = BTreeMap::new();
        let mut lead_carrier: Option<(usize, f32, f32, f32)> = None;

        for &rh_id in &rights_holders {
            let Some(ri) = self.index(rh_id) else {
                continue;
            };
            let p = &self.people[ri];
            let h_val = (0.50 * severity
                + 0.25 * p.law.honor
                + 0.25 * p.personality.grudges
                - 0.35 * j_town)
                .clamp(0.0, 1.0);
            if h_val >= 0.35 {
                carriers.insert(rh_id, (h_val, 0));
                if lead_carrier.is_none_or(|b| h_val > b.1) {
                    lead_carrier = Some((ri, h_val, p.law.honor, p.personality.grudges));
                }
            }
        }
        let Some((lead_i, _lead_h, lead_honor, lead_grudge)) = lead_carrier else {
            return None;
        };

        let fid = self.power.next_feud_id.max(1);
        self.power.next_feud_id = fid.saturating_add(1);
        let b_cents = self.basic_food_basket_cents();
        let capped_damage = damage_cents.min(14 * b_cents);

        self.power.feuds.insert(
            fid,
            FeudCase {
                id: fid,
                source_event_id,
                root_offender_id: offender_id,
                root_victim_id: victim_id,
                offender_lineage_id: off_lid,
                victim_lineage_id: vic_lid,
                rights_holders: rights_holders.clone(),
                carriers,
                documented_damage_cents: capped_damage,
                opened_day: self.day,
                closed_day: None,
                severity_label: severity_label.to_owned(),
                status: FeudStatus::Open,
            },
        );
        self.power.stats.feuds_opened += 1;

        let reason = if self.laws.switches.causal_trace {
            let tr = build_trace(
                self.day,
                CausalKind::PowerFeud,
                format!("{} nedeniyle kan davası başlattı", severity_label),
                &[
                    ("olayın ağırlığı", 0.50 * severity),
                    ("onur ve caydırıcı ün kaygısı", 0.25 * lead_honor),
                    ("kişisel kin", 0.25 * lead_grudge),
                ],
            );
            let ph = tr.factors_phrase();
            self.people[lead_i].law.push_decision(tr);
            Some(ph)
        } else {
            None
        };
        let lname = self.people[lead_i].name.clone();
        let oname = self.name(offender_id).to_owned();
        let lid = self.people[lead_i].id;
        self.chronicle.record_with_reason(
            self.day,
            vec![lid, offender_id],
            format_args!(
                "{lname}, {severity_label} yüzünden {oname} aleyhine hak ve onur davası açtı."
            ),
            reason,
        );
        Some(fid)
    }

    /// Evlilik / flörtte aktif kan davasının yumuşak cezası (`-min(0.18, 0.18 * H)`, sert veto DEĞİL!).
    pub(crate) fn feud_marriage_penalty(&self, a_id: u32, b_id: u32) -> f32 {
        if !self.laws.switches.power_feuds {
            return 0.0;
        }
        let mut max_h = 0.0f32;
        for f in self.power.feuds.values() {
            if !matches!(f.status, FeudStatus::Open | FeudStatus::Installment { .. }) {
                continue;
            }
            let a_in = f.carriers.get(&a_id).map(|x| x.0);
            let b_in = f.carriers.get(&b_id).map(|x| x.0);
            let a_off = f.root_offender_id == a_id
                || self
                    .index(a_id)
                    .is_some_and(|i| self.people[i].lineage_id == f.offender_lineage_id && f.offender_lineage_id > 0);
            let b_off = f.root_offender_id == b_id
                || self
                    .index(b_id)
                    .is_some_and(|i| self.people[i].lineage_id == f.offender_lineage_id && f.offender_lineage_id > 0);
            if let Some(h) = a_in {
                if b_off && h > max_h {
                    max_h = h;
                }
            }
            if let Some(h) = b_in {
                if a_off && h > max_h {
                    max_h = h;
                }
            }
        }
        (0.18 * max_h).min(0.18)
    }

    /// Haftalık onur güncellemesi, ağır hırsızlık vadesi, kuşak aktarımı, taksit ve sulh müzakeresi.
    fn step_g4_weekly(&mut self) {
        let day = self.day;
        let j_town = self.town_j_index();

        // 1. Haftalık onur güncellemesi (genomdan/soydan hazır gelmez!).
        if self.laws.switches.power_feuds {
            let mut local_honor_by_id: BTreeMap<u32, f32> = BTreeMap::new();
            for p in &self.people {
                local_honor_by_id.insert(p.id, p.law.honor);
            }
            for i in 0..self.people.len() {
                if self.people[i].age() < 16.0 {
                    continue;
                }
                let hi = self.people[i].home;
                let hid = self.homes[hi].house_id;
                let net_inc = self.power.house_net_income_60d(hid, day);
                let herd_inc = self.power.house_herd_income_60d(hid, day);
                let herd_share = if net_inc > 0 {
                    (herd_inc as f32 / net_inc as f32).clamp(0.0, 1.0)
                } else if matches!(
                    self.people[i].law.active_profession,
                    Some(crate::person::Profession::Shepherd | crate::person::Profession::Butcher)
                ) {
                    0.55
                } else {
                    0.0
                };
                // Komşularda gözlenen onur normu (örneksiz 0).
                let mut sum = 0.0f32;
                let mut cnt = 0u32;
                for &oid in self.people[i].trust.keys() {
                    if let Some(&oh) = local_honor_by_id.get(&oid) {
                        sum += oh;
                        cnt += 1;
                    }
                }
                let norm = if cnt > 0 { sum / cnt as f32 } else { 0.0 };
                let target = (0.65 * herd_share * (1.0 - j_town) + 0.35 * norm).clamp(0.0, 1.0);
                self.people[i].law.honor =
                    (0.85 * self.people[i].law.honor + 0.15 * target).clamp(0.0, 1.0);
            }
        }

        // 2. 7 günü geçen iadesiz ağır hırsızlıklar (>= 7*B) dava açabilir.
        let b_cents = self.basic_food_basket_cents();
        let pending = std::mem::take(&mut self.power.pending_heavy_thefts);
        let mut keep_pending = Vec::new();
        for ht in pending {
            if day < ht.day + 7 {
                keep_pending.push(ht);
            } else if self.laws.switches.power_feuds && ht.damage_cents >= 7 * b_cents {
                self.try_open_feud(
                    ht.event_id,
                    ht.thief_id,
                    ht.victim_id,
                    0.70,
                    ht.damage_cents,
                    "ağır ve iadesiz hırsızlık",
                );
            }
        }
        self.power.pending_heavy_thefts = keep_pending;

        // 3. Mevcut davaların sönmesi, kuşaklararası aktarımı, taksit ve sulh müzakeresi.
        let feud_ids: Vec<u32> = self.power.feuds.keys().copied().collect();
        for fid in feud_ids {
            let Some(mut f) = self.power.feuds.get(&fid).cloned() else {
                continue;
            };
            if !matches!(f.status, FeudStatus::Open | FeudStatus::Installment { .. }) {
                continue;
            }

            // Haftalık H *= 0.98 ve ölü / <0.10 taşıyıcı temizliği.
            f.carriers.retain(|&pid, (h, _)| {
                if self.index(pid).is_none() {
                    return false;
                }
                *h *= 0.98;
                *h >= 0.10
            });
            if f.carriers.is_empty() {
                f.status = FeudStatus::Dormant;
                f.closed_day = Some(day);
                self.power.stats.feuds_dormant += 1;
                self.power.feuds.insert(fid, f);
                continue;
            }

            // Kuşak aktarımı: YALNIZ yetişkin çocuğun yaşayan aktif taşıyıcıdan öyküyü öğrenmesiyle (bir kez)!
            // Aynı soyadlı ilgisiz kişiye veya habersiz çocuğa ASLA otomatik aktarılmaz.
            if self.laws.switches.power_feuds && matches!(f.status, FeudStatus::Open) {
                let mut additions: Vec<(u32, u32, f32, u8)> = Vec::new();
                for (&src_id, &(h_src, src_gen)) in &f.carriers {
                    if h_src < 0.25 || src_gen >= 3 {
                        continue;
                    }
                    let Some(si) = self.index(src_id) else {
                        continue;
                    };
                    let children = self.people[si].children.clone();
                    for cid in children {
                        if f.carriers.contains_key(&cid) || cid == f.root_offender_id {
                            continue;
                        }
                        let Some(ci) = self.index(cid) else {
                            continue;
                        };
                        let child = &self.people[ci];
                        if child.age() < 16.0 || child.law.is_estranged(src_id) {
                            continue;
                        }
                        let has_contact = child.home == self.people[si].home
                            || child.attitude(src_id) > 0.0;
                        if !has_contact {
                            continue;
                        }
                        let h_recv = (0.60 * h_src).clamp(0.0, 1.0);
                        if h_recv >= 0.15 {
                            additions.push((cid, src_id, h_recv, src_gen + 1));
                        }
                    }
                }
                for (cid, src_id, h_recv, new_gen) in additions {
                    f.carriers.insert(cid, (h_recv, new_gen));
                    if !f.rights_holders.contains(&cid) {
                        f.rights_holders.push(cid);
                    }
                    self.power.stats.feuds_transmitted += 1;
                    if new_gen > self.power.stats.feuds_max_generation {
                        self.power.stats.feuds_max_generation = new_gen;
                    }
                    let cname = self.name(cid).to_owned();
                    let sname = self.name(src_id).to_owned();
                    let oname = self.name(f.root_offender_id).to_owned();
                    self.chronicle.record_actors(
                        day,
                        vec![cid, src_id, f.root_offender_id],
                        format_args!(
                            "{cname}, {sname} anlatımıyla {oname} hakkındaki eski kan davasını devraldı ({new_gen}. kuşak)."
                        ),
                    );
                }
            }

            // Taksitli sulh ödemesi (en çok 6 hafta, serbest nakitle sınırlı; aksamada yeniden görüşme, otomatik misilleme yok!).
            if let FeudStatus::Installment {
                agreed_total_cents,
                mut paid_cents,
                weekly_installment_cents,
                mut next_due_day,
                mut weeks_left,
                mediator_id,
            } = f.status
            {
                if day >= next_due_day {
                    let rem = agreed_total_cents.saturating_sub(paid_cents);
                    let due = weekly_installment_cents.min(rem);
                    let paid_now = if let Some(oi) = self.index(f.root_offender_id) {
                        let avail = self.person_free_cash(oi);
                        let p = avail.min(due);
                        self.people[oi].coins -= p;
                        p
                    } else {
                        0
                    };
                    if paid_now > 0 {
                        if let Some(ri) = f
                            .rights_holders
                            .iter()
                            .find_map(|&id| self.index(id))
                        {
                            self.people[ri].coins += paid_now;
                        } else {
                            self.laws.stats.treasury_cents += paid_now;
                        }
                        paid_cents += paid_now;
                        self.power.stats.sulh_total_paid_cents += paid_now;
                    }
                    weeks_left = weeks_left.saturating_sub(1);
                    next_due_day = day + 7;
                    if paid_cents >= agreed_total_cents {
                        f.status = FeudStatus::ClosedBySulh;
                        f.closed_day = Some(day);
                        self.power.stats.feuds_closed_sulh += 1;
                        self.power.feuds.insert(fid, f);
                        continue;
                    } else if weeks_left == 0 {
                        // Aksamada yeniden görüşme için `Open` durumuna döner (otomatik misilleme yok).
                        f.status = FeudStatus::Open;
                    } else {
                        f.status = FeudStatus::Installment {
                            agreed_total_cents,
                            paid_cents,
                            weekly_installment_cents,
                            next_due_day,
                            weeks_left,
                            mediator_id,
                        };
                    }
                }
                self.power.feuds.insert(fid, f);
                continue;
            }

            self.power.feuds.insert(fid, f);
            // Açık davalar için haftalık sulh / barış sofrası girişimi (imam veya meclis).
            if self.laws.switches.power_feuds {
                self.try_broker_feud_sulh(fid);
            }
        }
    }

    /// Tapınak veya meclis aracılığıyla rızalı sulh / bedelsiz af müzakeresi (G4).
    pub(crate) fn try_broker_feud_sulh(&mut self, feud_id: u32) -> bool {
        let Some(mut f) = self.power.feuds.get(&feud_id).cloned() else {
            return false;
        };
        if !matches!(f.status, FeudStatus::Open) {
            return false;
        }
        let day = self.day;
        // En az 7 gün geçmiş olmalı ki ilk şok ve arabulucu teması oluşsun.
        if day < f.opened_day + 7 {
            return false;
        }
        let Some(oi) = self.index(f.root_offender_id) else {
            // Fail öldü veya ayrıldıysa hak sahibi rızalı af veya uykuyla kapatabilir.
            let weariness = (day.saturating_sub(f.opened_day) as f32 / 120.0).clamp(0.0, 1.0);
            if weariness >= 0.45 {
                f.status = FeudStatus::Dormant;
                f.closed_day = Some(day);
                self.power.stats.feuds_dormant += 1;
                self.power.feuds.insert(feud_id, f);
                return true;
            }
            return false;
        };
        let Some(ri) = f
            .carriers
            .iter()
            .max_by(|a, b| a.1 .0.total_cmp(&b.1 .0).then(b.0.cmp(a.0)))
            .and_then(|(&id, _)| self.index(id))
        else {
            return false;
        };
        let r_id = self.people[ri].id;
        let max_h = f.carriers.get(&r_id).map_or(0.0, |x| x.0);

        // Bağımsız arabulucu: önce erişilebilir imam, yoksa meclis!
        let imam_idx = self.active_imam_index().filter(|&ii| {
            let iid = self.people[ii].id;
            iid != f.root_offender_id && iid != r_id
        });
        let council_ok = self.laws.switches.politics && self.laws.council.len() >= 2;
        if imam_idx.is_none() && !council_ok {
            return false;
        }
        let mediator_id = imam_idx.map(|ii| self.people[ii].id);
        let mediator_trust = if let Some(mid) = mediator_id {
            let t1 = ((self.people[ri].attitude(mid) + 1.0) * 0.5).clamp(0.0, 1.0);
            let t2 = ((self.people[oi].attitude(mid) + 1.0) * 0.5).clamp(0.0, 1.0);
            0.5 * (t1 + t2) + 0.25 * self.people[ri].personality.devotion
        } else {
            0.50
        }
        .clamp(0.0, 1.0);

        let j_town = self.town_j_index();
        let weariness = (day.saturating_sub(f.opened_day) as f32 / 120.0).clamp(0.0, 1.0);
        let b_cents = self.basic_food_basket_cents();
        let negotiated_base = f
            .documented_damage_cents
            .max(2 * b_cents)
            .min(14 * b_cents);

        // Failin serbest nakdi + rızalı akraba katkısı (zorunlu kesinti ASLA YOK!).
        let offender_free = self.person_free_cash(oi);
        let off_lid = self.people[oi].lineage_id;
        let mut willing_helpers: Vec<(usize, u64)> = Vec::new();
        let mut helper_sum = 0u64;
        if offender_free < negotiated_base && off_lid > 0 {
            for k in 0..self.people.len() {
                if k == oi || k == ri || self.people[k].lineage_id != off_lid {
                    continue;
                }
                if self.people[k].attitude(f.root_offender_id) > 0.25
                    && self.people[k].personality.generosity > 0.45
                {
                    let contrib = self.person_free_cash(k) / 6;
                    if contrib >= 20 {
                        willing_helpers.push((k, contrib));
                        helper_sum = helper_sum.saturating_add(contrib);
                    }
                }
            }
        }
        let total_avail = offender_free.saturating_add(helper_sum);
        let unpaid_pardon = weariness >= 0.30
            && (self.people[ri].personality.generosity + self.people[ri].personality.devotion)
                > 1.05;
        let ifa_trust = if unpaid_pardon {
            1.0
        } else {
            (total_avail as f32 / negotiated_base.max(1) as f32).clamp(0.0, 1.0)
        };

        let sulh_score = 0.35 * mediator_trust
            + 0.25 * ifa_trust
            + 0.20 * weariness
            + 0.20 * j_town
            - 0.35 * max_h;
        if sulh_score <= 0.0 {
            return false;
        }
        // Fail tarafının uzlaşma rızası (yüksek kin + düşük uyumluluk + zayıf kurumda direnebilir).
        let off_accept = 0.35 * mediator_trust
            + 0.20 * weariness
            + 0.25 * j_town
            + 0.20 * self.people[oi].personality.agreeableness
            - 0.25 * self.people[oi].personality.grudges;
        if off_accept <= 0.0 {
            return false;
        }

        let rname = self.people[ri].name.clone();
        let oname = self.people[oi].name.clone();
        let med_str = mediator_id
            .map(|mid| format!("İmam {} aracılığıyla", self.name(mid)))
            .unwrap_or_else(|| "meclis huzurunda".to_owned());

        let build_sulh_reason = || {
            self.laws.switches.causal_trace.then(|| {
                build_trace(
                    day,
                    CausalKind::PowerFeud,
                    "Kan davasında sulh kabul etti",
                    &[
                        ("arabulucu güveni", 0.35 * mediator_trust),
                        ("ifa ve tazminat güvencesi", 0.25 * ifa_trust),
                        ("davanın yıpratıcı süresi", 0.20 * weariness),
                        ("kurumsal otorite", 0.20 * j_town),
                    ],
                )
            })
        };

        if unpaid_pardon && total_avail < negotiated_base / 2 {
            let reason = build_sulh_reason().map(|tr| {
                let ph = tr.factors_phrase();
                self.people[ri].law.push_decision(tr);
                ph
            });
            // Bedelsiz karşılıklı af: dava tek sefer kapanır, aktarım durur!
            f.status = FeudStatus::ClosedByPardon;
            f.closed_day = Some(day);
            self.power.stats.feuds_closed_pardon += 1;
            self.power.feuds.insert(feud_id, f);
            {
                let (ida, idb) = (self.people[ri].id, self.people[oi].id);
                self.people[ri].signal_to(self.tick, Bubble::Handshake, idb);
                self.people[oi].signal_to(self.tick, Bubble::Handshake, ida);
            }
            if let Some(mid) = mediator_id {
                self.laws.services.imam_reconciliations_total += 1;
                self.broadcast_local_prestige(mid, PrestigeDomain::Service, 0.70, 36);
            }
            self.chronicle.record_with_reason(
                day,
                vec![r_id, self.people[oi].id],
                format_args!(
                    "{rname} ile {oname}, {med_str} bedelsiz karşılıklı afla kan davasını kapattı."
                ),
                reason,
            );
            return true;
        }

        // Fiilî tazminat transferi (peşin veya en çok 6 haftalık taksit; 0 kuruş sapma!).
        let agreed = negotiated_base;
        let pay_now = total_avail.min(agreed);
        if pay_now < agreed / 4 {
            return false;
        }
        let reason = build_sulh_reason().map(|tr| {
            let ph = tr.factors_phrase();
            self.people[ri].law.push_decision(tr);
            ph
        });
        let from_off = offender_free.min(pay_now);
        self.people[oi].coins -= from_off;
        let mut rem_from_helpers = pay_now.saturating_sub(from_off);
        for (hk, max_c) in willing_helpers {
            if rem_from_helpers == 0 {
                break;
            }
            let take = max_c.min(rem_from_helpers).min(self.people[hk].coins);
            self.people[hk].coins -= take;
            rem_from_helpers -= take;
        }
        let actual_paid = pay_now.saturating_sub(rem_from_helpers);
        self.people[ri].coins += actual_paid;
        self.power.stats.sulh_total_paid_cents += actual_paid;

        let ev_id = self.power.alloc_event_id();
        let off_sur = self.people[oi].surname;
        self.record_lineage_rep_event(ev_id, off_lid, off_sur, 0.12);
        {
            let (ida, idb) = (self.people[ri].id, self.people[oi].id);
            self.people[ri].signal_to(self.tick, Bubble::Handshake, idb);
            self.people[oi].signal_to(self.tick, Bubble::Handshake, ida);
        }
        if let Some(mid) = mediator_id {
            self.laws.services.imam_reconciliations_total += 1;
            self.broadcast_local_prestige(mid, PrestigeDomain::Service, 0.70, 36);
        }

        if actual_paid >= agreed {
            f.status = FeudStatus::ClosedBySulh;
            f.closed_day = Some(day);
            self.power.stats.feuds_closed_sulh += 1;
            self.power.feuds.insert(feud_id, f);
            self.chronicle.record_with_reason(
                day,
                vec![r_id, self.people[oi].id],
                format_args!(
                    "{rname} ile {oname}, {med_str} {} akçe sulh bedeliyle kan davasını kapattı.",
                    akce(actual_paid as u64)
                ),
                reason,
            );
        } else {
            let remaining = agreed.saturating_sub(actual_paid);
            let weekly_inst = (remaining / 6).max(25);
            f.status = FeudStatus::Installment {
                agreed_total_cents: agreed,
                paid_cents: actual_paid,
                weekly_installment_cents: weekly_inst,
                next_due_day: day + 7,
                weeks_left: 6,
                mediator_id,
            };
            self.power.feuds.insert(feud_id, f);
            self.chronicle.record_with_reason(
                day,
                vec![r_id, self.people[oi].id],
                format_args!(
                    "{rname} ile {oname}, {med_str} {} akçe peşinat ve taksitli sulh anlaşması yaptı.",
                    akce(actual_paid as u64)
                ),
                reason,
            );
        }
        true
    }

    // =========================================================================
    // 6. G6 — TEK ŞİDDET ÇÖZÜMÜ VE MARUZİYET FRENİ KANCALARI
    // =========================================================================

    /// Mevcut kavga çözümü (`resolve_fights`) içinde hedef seçimine girecek G2/G4 sinyalleri.
    /// `power_violence_guardrail == false` ise (korumasız şiddet modu yok!) daima 0 döner.
    /// Dönen: `(ek_provokasyon <= 0.15, karşılık_niyeti, haraç_gerilimi, bağlam)`.
    pub(crate) fn power_fight_signal(
        &self,
        attacker_idx: usize,
        target_idx: usize,
        base_provocation: f32,
    ) -> (f32, f32, f32, FightContext) {
        if !self.laws.switches.power_violence_guardrail {
            return (0.0, 0.0, 0.0, FightContext::Ordinary);
        }
        let p = &self.people[attacker_idx];
        let q = &self.people[target_idx];
        let aid = p.id;
        let bid = q.id;
        let j_town = self.town_j_index();

        // G4 karşılık niyeti: yalnız açık kan davasının aktif taşıyıcısı karşı tarafla temas edince.
        let mut ret_intent = 0.0f32;
        let mut feud_event_id: Option<u64> = None;
        if self.laws.switches.power_feuds {
            for f in self.power.feuds.values() {
                if !matches!(f.status, FeudStatus::Open) {
                    continue;
                }
                if let Some(&(h, _)) = f.carriers.get(&aid) {
                    let target_is_side = f.root_offender_id == bid
                        || (f.offender_lineage_id > 0 && q.lineage_id == f.offender_lineage_id);
                    if target_is_side {
                        let r = 0.35 * h
                            + 0.20 * p.law.honor * base_provocation.clamp(0.0, 1.0)
                            + 0.15 * p.personality.grudges
                            - 0.40 * j_town
                            - 0.20 * p.personality.patience;
                        if r > ret_intent {
                            ret_intent = r;
                            feud_event_id = Some(f.source_event_id);
                        }
                    }
                }
            }
        }

        // G2 haraç reddi gerilimi (son 7 gün, aynı olay ID'si çift sayılmaz).
        let mut ext_tension = 0.0f32;
        if self.laws.switches.power_extortion {
            for t in &self.power.extortion_tensions {
                if t.expires_day <= self.day {
                    continue;
                }
                if feud_event_id == Some(t.event_id) {
                    continue;
                }
                if (t.actor_id == aid && t.target_id == bid)
                    || (t.actor_id == bid && t.target_id == aid)
                {
                    if t.magnitude > ext_tension {
                        ext_tension = t.magnitude;
                    }
                }
            }
        }

        let ctx = match (ret_intent > 0.0, ext_tension > 0.0) {
            (true, true) => FightContext::Overlap,
            (true, false) => FightContext::Feud,
            (false, true) => FightContext::Extortion,
            (false, false) => FightContext::Ordinary,
        };
        let add = (0.10 * ret_intent.max(0.0) + 0.08 * ext_tension).min(0.15);
        (add, ret_intent.max(0.0), ext_tension, ctx)
    }

    // =========================================================================
    // 7. HAFTALIK VE GÜNLÜK DÖNGÜ + TEMİZLİK + ÖLÇÜT RAPORU (`PowerMetrics`)
    // =========================================================================

    pub(crate) fn step_power_daily(&mut self) {
        self.record_daily_guard_observation();
    }

    pub(crate) fn step_power_weekly(&mut self) {
        self.step_g1_weekly();
        self.step_g5_weekly();
        self.step_g2_weekly();
        self.step_g3_weekly();
        self.step_g4_weekly();
    }

    pub(crate) fn forget_power_residents(&mut self, removed: &[u32]) {
        if removed.is_empty() {
            return;
        }
        self.power
            .fear
            .retain(|&(o, t), _| !removed.contains(&o) && !removed.contains(&t));
        self.power
            .prestige_craft
            .retain(|&(o, t), _| !removed.contains(&o) && !removed.contains(&t));
        self.power
            .prestige_service
            .retain(|&(o, t), _| !removed.contains(&o) && !removed.contains(&t));
        self.power
            .gratitudes
            .retain(|&(v, s), _| !removed.contains(&v) && !removed.contains(&s));
        self.power
            .direct_exp
            .retain(|&(o, t), _| !removed.contains(&o) && !removed.contains(&t));
        self.power
            .extortion_tensions
            .retain(|t| !removed.contains(&t.actor_id) && !removed.contains(&t.target_id));
        self.power
            .protections
            .retain(|_, r| !removed.contains(&r.protector_id));
        for f in self.power.feuds.values_mut() {
            for id in removed {
                f.carriers.remove(id);
            }
            f.rights_holders.retain(|id| !removed.contains(id));
        }
    }

    /// Ağır hırsızlık kaydını G4 bekleyen listesine alır (7 günde iade edilmezse dava değerlendirilir).
    pub(crate) fn record_heavy_theft_for_feud(
        &mut self,
        thief_id: u32,
        victim_id: u32,
        damage_cents: u64,
    ) {
        if !self.laws.switches.power_feuds {
            return;
        }
        let b = self.basic_food_basket_cents();
        if damage_cents >= 7 * b {
            let ev_id = self.power.alloc_event_id();
            self.power.pending_heavy_thefts.push(PendingHeavyTheft {
                event_id: ev_id,
                thief_id,
                victim_id,
                damage_cents,
                day: self.day,
            });
        }
    }

    /// Faz 2 denetim ve deney ölçütlerinin tamamını hesaplar.
    pub fn power_metrics(&self) -> PowerMetrics {
        let s = &self.power.stats;
        // G1: aynı anda hem en az bir kişide korku (>=0.15) hem başka birinde saygı (>=0.15) taşıyanlar!
        let mut feared_set: BTreeSet<u32> = BTreeSet::new();
        for (&(_, tgt), &v) in &self.power.fear {
            if v >= 0.15 {
                feared_set.insert(tgt);
            }
        }
        let mut respected_set: BTreeSet<u32> = BTreeSet::new();
        for (&(_, tgt), &v) in self
            .power
            .prestige_craft
            .iter()
            .chain(self.power.prestige_service.iter())
        {
            if v >= 0.15 {
                respected_set.insert(tgt);
            }
        }
        let dual_status_people_n = feared_set.intersection(&respected_set).count();

        // G2: tahsilat HHI (piyasa yoğunlaşması) ve 100 uygun hane-hafta başına ödeme.
        let total_col: f64 = self
            .power
            .collectors
            .values()
            .map(|c| c.total_collected_cents as f64)
            .sum();
        let extortion_hhi = if total_col > 0.0 {
            let hhi: f64 = self
                .power
                .collectors
                .values()
                .filter(|c| c.total_collected_cents > 0)
                .map(|c| {
                    let sh = c.total_collected_cents as f64 / total_col;
                    sh * sh
                })
                .sum();
            Some(hhi)
        } else {
            None
        };
        let extortion_per_100_hh_weeks = if s.eligible_hh_weeks > 0 {
            Some(s.extortion_paid as f64 * 100.0 / s.eligible_hh_weeks as f64)
        } else {
            None
        };
        let extortion_net_cents = s.extortion_gross_cents as i64
            - s.extortion_restitution_cents as i64
            - s.extortion_fines_cents as i64;

        // G3: Hanedanlık (tek soyun muhtarlık payı + en uzun ardışık aynı soy kolu) ve servet -> muhtarlık.
        let (dynasty_top_share, max_consec, wealth_top_q_share, wealth_mean_rank) =
            if self.power.mayor_history.is_empty() {
                (None, 0u32, None, None)
            } else {
                let n = self.power.mayor_history.len();
                let mut by_lin: BTreeMap<u32, usize> = BTreeMap::new();
                let mut best_run = 0u32;
                let mut cur_run = 0u32;
                let mut last_lin: Option<u32> = None;
                let mut top_q = 0usize;
                let mut rank_sum = 0.0f64;
                for &(_, _, lid, wrank) in &self.power.mayor_history {
                    if lid > 0 {
                        *by_lin.entry(lid).or_insert(0) += 1;
                        if last_lin == Some(lid) {
                            cur_run += 1;
                        } else {
                            cur_run = 1;
                            last_lin = Some(lid);
                        }
                        best_run = best_run.max(cur_run);
                    }
                    if wrank >= 0.75 {
                        top_q += 1;
                    }
                    rank_sum += f64::from(wrank);
                }
                let max_lin = by_lin.values().copied().max().unwrap_or(0);
                (
                    Some(max_lin as f64 / n as f64),
                    best_run,
                    Some(top_q as f64 / n as f64),
                    Some(rank_sum / n as f64),
                )
            };

        // G4: aktif kan davaları ve ortalama onur.
        let feuds_active_n = self
            .power
            .feuds
            .values()
            .filter(|f| matches!(f.status, FeudStatus::Open | FeudStatus::Installment { .. }))
            .count();
        let adult_honors: Vec<f32> = self
            .people
            .iter()
            .filter(|p| p.age() >= 16.0)
            .map(|p| p.law.honor)
            .collect();
        let mean_honor = if adult_honors.is_empty() {
            0.0
        } else {
            adult_honors.iter().map(|&x| f64::from(x)).sum::<f64>() / adult_honors.len() as f64
        };

        // Kurumsal indeksler
        let guard_cov = f64::from(self.power.guard_coverage());
        let council_active = self.laws.switches.politics && self.laws.council.len() >= 2;
        let council_enf = f64::from(self.power.council_enforcement(self.day, council_active));
        let mean_k = if self.people.is_empty() {
            0.45 * guard_cov + 0.35 * council_enf
        } else {
            let step = (self.people.len() / 24).max(1);
            let mut k_sum = 0.0f64;
            let mut k_n = 0usize;
            for i in (0..self.people.len()).step_by(step) {
                k_sum += f64::from(self.institutional_indices(i).0);
                k_n += 1;
            }
            k_sum / k_n.max(1) as f64
        };

        let first_contact_mean_bias_n0 = if s.first_contact_trades_n0 > 0 {
            Some(s.first_contact_advantage_sum / s.first_contact_trades_n0 as f64)
        } else {
            None
        };

        PowerMetrics {
            fear_links_n: self.power.fear.len(),
            prestige_craft_links_n: self.power.prestige_craft.len(),
            prestige_service_links_n: self.power.prestige_service.len(),
            dual_status_people_n,
            prestige_master_picks_n: s.prestige_master_picks,
            extortion_demands_n: s.extortion_demands,
            extortion_paid_n: s.extortion_paid,
            extortion_refused_n: s.extortion_refused,
            extortion_reported_n: s.extortion_reported,
            extortion_sanctioned_n: s.extortion_sanctioned,
            extortion_gross_cents: s.extortion_gross_cents,
            extortion_restitution_cents: s.extortion_restitution_cents,
            extortion_fines_cents: s.extortion_fines_cents,
            extortion_net_cents,
            escorts_fulfilled_n: s.escorts_fulfilled,
            networks_collapsed_n: s.networks_collapsed,
            active_protections_n: self.power.protections.len(),
            extortion_per_100_hh_weeks,
            extortion_hhi,
            feasts_held_n: s.feasts_held,
            feast_cost_cents: s.feast_cost_cents,
            patron_reliefs_n: s.patron_reliefs,
            patron_audits_n: s.patron_audits,
            patron_violations_proven_n: s.patron_violations_proven,
            patron_false_positives_n: s.patron_false_positives,
            elections_observed_n: s.elections_observed,
            elections_flipped_by_patronage_n: s.elections_flipped_by_patronage,
            elections_flipped_by_tie_n: s.elections_flipped_by_tie,
            land_dependent_voters_n: s.last_election_land_dep_voters,
            debt_dependent_voters_n: s.last_election_debt_dep_voters,
            dynasty_top_lineage_mayor_share: dynasty_top_share,
            dynasty_max_consecutive_same_lineage: max_consec,
            wealth_mayor_top_quartile_share: wealth_top_q_share,
            wealth_mayor_mean_rank: wealth_mean_rank,
            feuds_opened_n: s.feuds_opened,
            feuds_active_n,
            feuds_transmitted_n: s.feuds_transmitted,
            feuds_max_generation: s.feuds_max_generation,
            feuds_closed_sulh_n: s.feuds_closed_sulh,
            feuds_closed_pardon_n: s.feuds_closed_pardon,
            feuds_dormant_n: s.feuds_dormant,
            sulh_total_paid_cents: s.sulh_total_paid_cents,
            mean_honor,
            lineages_tracked_n: self.power.lineages.len(),
            family_rep_events_pos_n: s.family_rep_events_pos,
            family_rep_events_neg_n: s.family_rep_events_neg,
            family_rep_acquittals_n: s.family_rep_acquittals,
            first_contact_trades_n0: s.first_contact_trades_n0,
            first_contact_trades_n1_3: s.first_contact_trades_n1_3,
            first_contact_trades_n4plus: s.first_contact_trades_n4plus,
            first_contact_mean_bias_n0,
            fights_ordinary_n: s.fights_ordinary,
            fights_extortion_n: s.fights_extortion,
            fights_feud_n: s.fights_feud,
            fights_overlap_n: s.fights_overlap,
            fight_winners_extortion_net_cents: s.fight_winners_extortion_net_cents,
            fight_winners_fines_cents: s.fight_winners_fines_cents,
            fight_winners_net_after_fines_cents: s.fight_winners_extortion_net_cents
                - s.fight_winners_fines_cents as i64,
            non_fighters_extortion_net_cents: s.non_fighters_extortion_net_cents,
            guard_coverage: guard_cov,
            council_enforcement: council_enf,
            mean_k_index: mean_k,
        }
    }
}

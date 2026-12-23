//! Kuşaklararası bilgi aktarımı: çıraklık / öğretme, birey-temelli bilgi (O6 BitSet),
//! kusurlu kopyalama (Henrich 2004 / Vaesen 2016), okul/kâtip arşivi, gerçek unutma ve yeniden keşif.
//!
//! İlkeler:
//! - Teknikler/icatlar küresel değil, bilen yaşayan kişilerin `known_techniques: u64` bit kümesinde taşınır.
//! - Aktarım çıraklık (kusurlu kopyalama), okul ve kâtip arşiviyle olur; usta seçimi kuralı
//!   (`MasterSelectionRule::Prestige | KinLocal | Random`) parametredir.
//! - Bilen son kişi ölür ve okul/kâtip arşivinde kayıt yoksa teknik GERÇEKTEN unutulur (verim düşer, kronik)
//!   ve ileride yeniden keşfedilebilir.

use super::*;
use crate::sim::config::MasterSelectionRule;
use crate::sim::personality::ShockKind;
use std::collections::BTreeSet;

/// Ustalık beceri eşiği.
pub(crate) const MASTER_SKILL: f32 = 0.75;
/// Ebeveyn atölyesinde kendi çocuğunu çırak alabilme beceri eşiği (O5).
const PARENT_WORKSHOP_SKILL: f32 = 0.54;
/// Çırak mezuniyet beceri eşiği.
const GRADUATION_SKILL: f32 = 0.72;
/// Bir ustanın aynı anda alabileceği en fazla çırak.
const MAX_APPRENTICES: usize = 2;

const CRAFT_MASTER_TITLE: [&str; 7] = [
    "çiftçi",
    "oduncu",
    "balıkçı",
    "taş ustası",
    "değirmenci",
    "fırıncı",
    "demirci",
];

const CRAFT_OUTPUT_PHRASE: [&str; 7] = [
    "ekim ve hasat verimi",
    "kereste işleme hızı",
    "balık avı verimi",
    "taş ocağı verimi",
    "un öğütme verimi",
    "ekmek pişirme verimi",
    "alet üretimi",
];

const INVENTION_CATALOG: [[&str; 3]; 7] = [
    [
        "tarlada derin saban yöntemi",
        "tarlada dönüşümlü ekim düzeni",
        "harman için rüzgâr savurma tekniği",
    ],
    [
        "ormanda çift kollu bıçkı yöntemi",
        "tomruk kurutma ve yarma tekniği",
        "kütük devirme kama düzeneği",
    ],
    [
        "gölde ince gözlü serpme ağı",
        "kıyı taş sepeti tuzağı",
        "iki kürekli dengeli av teknesi",
    ],
    [
        "taş ocağında ahşap kama ile yarma tekniği",
        "taş taşıma kızak düzeneği",
        "damar takip eden keski yöntemi",
    ],
    [
        "değirmende çift dişli taş düzeneği",
        "su oluğu basınç kapağı",
        "ince elekli un ayırma tekniği",
    ],
    [
        "fırında ısı tutan kubbe tekniği",
        "ekşi maya saklama usulü",
        "döner kürekli eşit pişirme yöntemi",
    ],
    [
        "demir ocağında yeni körük yöntemi",
        "suyla sertleştirme tekniği",
        "çift yüzlü kalıp dövme usulü",
    ],
];

/// İyelik ekiyle biten ad tamlamasının belirtme hâli: "derin saban yöntemi" → "derin saban yöntemini".
fn belirtme_iyelikli(name: &str) -> String {
    let v = name.chars().rev().find(|c| "aeıioöuü".contains(*c)).unwrap_or('ı');
    let v = match v {
        'a' | 'ı' => 'ı',
        'e' | 'i' => 'i',
        'o' | 'u' => 'u',
        _ => 'ü',
    };
    format!("{name}n{v}")
}

/// Türkçe kurala göre ilk harfi büyütür (i → İ).
fn tr_buyuk_ilk(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some('i') => format!("İ{}", c.as_str()),
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

#[cfg(test)]
#[test]
fn katalog_adlari_belirtme_hali() {
    let got: Vec<String> = INVENTION_CATALOG.iter().flatten().map(|m| belirtme_iyelikli(m)).collect();
    for g in &got {
        assert!(["yöntemini", "düzenini", "tekniğini", "düzeneğini", "ağını", "tuzağını", "teknesini", "kapağını", "usulünü"]
            .iter()
            .any(|e| g.ends_with(e)), "{g}");
    }
    assert_eq!(tr_buyuk_ilk("iki kürekli dengeli av teknesini"), "İki kürekli dengeli av teknesini");
}

/// Bir `known_techniques: u64` bit maskesindeki okunabilir teknik adları.
pub(crate) fn technique_names_from_mask(mask: u64) -> Vec<String> {
    let mut out = Vec::new();
    for j in 0..7 {
        for tier in 0..3 {
            let bit = j * 3 + tier;
            if (mask & (1u64 << bit)) != 0 {
                out.push(INVENTION_CATALOG[j][tier].to_owned());
            }
        }
    }
    out
}

#[inline]
pub(crate) fn job_tech_mask(job: Job) -> u64 {
    if job == Job::Rest {
        return 0;
    }
    0b111u64 << ((job as usize) * 3)
}

impl Sim {
    /// Yaşayan tüm kişilerin bildiği teknikleri birleştirip `active_techniques` ve
    /// zanaat başına canlı verim bonusunu (`craft_invention_bonus`) günceller.
    pub(crate) fn recompute_active_techniques(&mut self) {
        let mut union = 0u64;
        for p in &self.people {
            union |= p.law.known_techniques;
        }
        self.laws.active_techniques = union;
        for j in 0..7 {
            let bits = ((union >> (j * 3)) & 0b111).count_ones();
            self.laws.craft_invention_bonus[j] = (bits as f32 * 0.06).min(0.24);
        }
    }

    /// Kişinin belirli bir zanaatta bizzat bildiği tekniklerden doğan verim çarpanı (O6).
    /// Bilen kişi tam bonusu alır; bilmeyenler teknikten otomatik yararlanmaz.
    pub(crate) fn personal_craft_multiplier(&self, p: &Person, job: Job) -> f32 {
        if job == Job::Rest {
            return 1.0;
        }
        let j = job as usize;
        let personal_bits = ((p.law.known_techniques >> (j * 3)) & 0b111).count_ones();
        let personal_bonus = (personal_bits as f32 * 0.06).min(0.24);
        // Çırağın ustası o tekniği biliyorsa atölyede kısmi yarar (+0.02).
        let master_assist = p
            .law
            .master
            .filter(|&(_, mj)| mj == job)
            .and_then(|(mid, _)| self.index(mid))
            .map(|mi| {
                let extra = (self.people[mi].law.known_techniques & !p.law.known_techniques)
                    & job_tech_mask(job);
                (extra.count_ones() as f32 * 0.02).min(0.06)
            })
            .unwrap_or(0.0);
        (1.0 + personal_bonus + master_assist + self.laws.craft_knowledge_loss[j]).clamp(0.75, 1.45)
    }

    /// Parça 3 Okul kancası: `BuildingKind::School` henüz inşa edilmemişken 1.0 döner;
    /// okul veya kişinin `school_education` değeri arttıkça öğrenme ve icat hızını yükseltir.
    pub(crate) fn school_learning_multiplier(&self, p: &Person) -> f32 {
        let has_school = self
            .map
            .buildings
            .iter()
            .any(|b| b.kind == BuildingKind::School && b.construction >= 4);
        let town_bonus = if has_school { 0.22 } else { 0.0 };
        let teacher_bonus = if self.active_teacher_index().is_some() {
            0.20
        } else {
            0.0
        };
        1.0 + town_bonus + teacher_bonus + 0.30 * p.law.school_education.clamp(0.0, 1.0)
    }

    /// Parça 3 Okul kancası: kasabada faal okul varsa usta kaybının etkisini hafifletir.
    fn school_preservation_factor(&self) -> f32 {
        let has_school = self
            .map
            .buildings
            .iter()
            .any(|b| b.kind == BuildingKind::School && b.construction >= 4);
        if has_school { 0.45 } else { 1.0 }
    }

    /// Haftalık çıraklık eşleştirme, mezuniyet ve okul/kâtip arşivi denetimi (`day % 7 == 0`).
    pub(in crate::sim) fn step_apprenticeships(&mut self) {
        if !self.laws.switches.knowledge {
            return;
        }
        // 1. Geçici usta-kaybı verim düşüşlerini haftalık yavaşça iyileştir.
        for loss in &mut self.laws.craft_knowledge_loss {
            if *loss < 0.0 {
                *loss = (*loss + 0.0045).min(0.0);
            }
        }

        // 2. Mevcut çırakların mezuniyetini / kopmasını denetle.
        let n = self.people.len();
        for i in 0..n {
            let Some((mid, job)) = self.people[i].law.master else {
                continue;
            };
            let Some(m_idx) = self.index(mid) else {
                self.people[i].law.master = None;
                continue;
            };
            let aid = self.people[i].id;
            if self.people[i].law.is_estranged(mid) {
                self.people[i].law.master = None;
                self.people[m_idx]
                    .law
                    .apprentices
                    .retain(|&(id, _)| id != aid);
                continue;
            }
            let graduated =
                self.people[i].skills[job as usize] >= GRADUATION_SKILL || self.people[i].age() >= 26.0;
            if graduated {
                let reached_skill = self.people[i].skills[job as usize] >= 0.56;
                self.people[i].law.master = None;
                self.people[m_idx]
                    .law
                    .apprentices
                    .retain(|&(id, _)| id != aid);
                if reached_skill {
                    self.people[m_idx].law.graduated_apprentices.push((aid, job));
                    self.people[m_idx].needs.meaning =
                        (self.people[m_idx].needs.meaning + 0.14).min(1.0);
                    self.people[m_idx].needs.status =
                        (self.people[m_idx].needs.status + 0.10).min(1.0);
                    self.people[i].needs.status = (self.people[i].needs.status + 0.10).min(1.0);
                    self.broadcast_local_prestige(
                        mid,
                        crate::power::PrestigeDomain::Craft,
                        0.75,
                        32,
                    );
                    let (m_lid, m_sur) = (self.people[m_idx].lineage_id, self.people[m_idx].surname);
                    let ev_id = self.power.alloc_event_id();
                    self.record_lineage_rep_event(ev_id, m_lid, m_sur, 0.10);
                }
            }
        }

        // 3. Yeni çırak-usta eşleşmeleri:
        //    - Dışarıdan çıraklık için usta eşiği `MASTER_SKILL` (0.75)
        //    - O5: Ebeveyn atölyesinde kendi çocuğunu yetiştirme eşiği `PARENT_WORKSHOP_SKILL` (0.54).
        let masters: Vec<(usize, Job, f32, bool)> = self
            .people
            .iter()
            .enumerate()
            .filter_map(|(i, p)| {
                if p.age() < 22.0
                    || p.confined(self.day, self.laws.stats.quarantine)
                    || p.law.apprentices.len() >= MAX_APPRENTICES
                {
                    return None;
                }
                let best = Job::WORK
                    .into_iter()
                    .map(|j| (j, p.skills[j as usize]))
                    .max_by(|a, b| a.1.total_cmp(&b.1))?;
                let full_master = best.1 > MASTER_SKILL;
                let parent_workshop = !p.children.is_empty() && best.1 > PARENT_WORKSHOP_SKILL;
                (full_master || parent_workshop).then_some((i, best.0, best.1, full_master))
            })
            .collect();

        let rule = self.laws.switches.master_selection;
        // C1 çoğunluk yanlılığı paydası: usta işini yapan bağımsız hane payı (iş başına).
        let culture_majority: [f32; 7] = if self.laws.switches.culture_learning {
            let mut homes_per_job: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); 7];
            let mut all_homes = BTreeSet::new();
            for &(mi, job, _, _) in &masters {
                if job == Job::Rest {
                    continue;
                }
                homes_per_job[job as usize].insert(self.people[mi].home);
                all_homes.insert(self.people[mi].home);
            }
            let denom = all_homes.len().max(1) as f32;
            std::array::from_fn(|j| homes_per_job[j].len() as f32 / denom)
        } else {
            [0.5; 7]
        };
        if !masters.is_empty() {
            for i in 0..n {
                let p = &self.people[i];
                if !(14.0..24.0).contains(&p.age())
                    || p.law.master.is_some()
                    || p.confined(self.day, self.laws.stats.quarantine)
                {
                    continue;
                }
                let pid = p.id;
                let p_door = self.home_door(p.home);
                let mut candidates: Vec<(usize, Job, f32, f32, f32)> = masters
                    .iter()
                    .filter_map(|&(mi, job, mskill, full_master)| {
                        if mi == i {
                            return None;
                        }
                        let m = &self.people[mi];
                        let is_parent = p.parents.is_some_and(|pars| pars.contains(&m.id));
                        if !full_master && !is_parent {
                            return None;
                        }
                        if m.law.apprentices.len() >= MAX_APPRENTICES
                            || p.law.is_estranged(m.id)
                            || (!is_parent && p.attitude(m.id) < -0.05)
                        {
                            return None;
                        }
                        if p.skills[job as usize] >= GRADUATION_SKILL {
                            return None;
                        }
                        let tech_cnt = (m.law.known_techniques & job_tech_mask(job)).count_ones() as f32;
                        let same_home = p.home == m.home;
                        let same_surname = p.surname == m.surname;
                        let dist = f32::from(self.distance(p_door, self.home_door(m.home)));
                        let (eff_trust, _, _) = self.power.effective_first_trust(
                            self.laws.switches.power_family_reputation,
                            pid,
                            m.id,
                            m.lineage_id,
                            p.attitude(m.id),
                        );
                        let craft_prestige = if self.laws.switches.power_status {
                            self.power.prestige_of(pid, m.id, crate::power::PrestigeDomain::Craft)
                        } else {
                            0.0
                        };
                        // C3: yakın çevre lehine küçük erişim katkısı (C1 açıkken
                        // `culture_master_score` içinde hesaplanır).
                        // C1 ham girdileri (gözlenen kümede yüzdelik sıraya girer).
                        let tech_share = (tech_cnt / 3.0).clamp(0.0, 1.0);
                        let succ_raw = (mskill * 0.7 + tech_share * 0.3).clamp(0.0, 1.0);
                        let rep_n = ((m.law.reputation.max(-0.2) + 0.2) / 1.2).clamp(0.0, 1.0);
                        let pres_raw = if self.laws.switches.power_status {
                            (0.5 * rep_n + 0.5 * craft_prestige.clamp(0.0, 1.0)).clamp(0.0, 1.0)
                        } else {
                            rep_n
                        };
                        let c3_bonus = if self.laws.switches.culture_networks
                            && !self.laws.switches.culture_learning
                        {
                            let sim_habit = 1.0
                                - ((p.personality.generosity - m.personality.generosity).abs()
                                    + (p.personality.agreeableness - m.personality.agreeableness)
                                        .abs()
                                    + (p.habit[job as usize] - m.habit[job as usize]).abs())
                                    / 3.0;
                            self.culture_access_bonus(pid, m.id, sim_habit)
                        } else {
                            0.0
                        };
                        let score = match rule {
                            // Henrich (2004) + G1: zanaat saygısı (<= 0.20) eklenir; korku ASLA eklenmez!
                            MasterSelectionRule::Prestige => {
                                mskill * 1.15
                                    + 0.28 * tech_cnt
                                    + 0.32 * m.law.reputation.max(-0.2)
                                    + 0.40 * eff_trust
                                    + 0.20 * craft_prestige
                                    + 0.25 * m.personality.generosity
                                    + 0.20 * m.personality.agreeableness
                                    + 0.30 * p.habit[job as usize]
                                    + if is_parent { 0.36 } else if same_home { 0.18 } else { 0.0 }
                            }
                            // Vaesen (2016) karşı modeli: ebeveyn, hane, akraba ve yakın mahalle aktarımı.
                            MasterSelectionRule::KinLocal => {
                                0.38 * mskill
                                    + 0.45 * eff_trust
                                    + if is_parent { 1.15 } else { 0.0 }
                                    + if same_home { 0.55 } else { 0.0 }
                                    + if same_surname { 0.35 } else { 0.0 }
                                    + (1.0 - (dist / 50.0).min(1.0)) * 0.40
                                    + 0.20 * p.habit[job as usize]
                            }
                            MasterSelectionRule::Random => 1.0,
                        };
                        Some((mi, job, score + c3_bonus, succ_raw, pres_raw))
                    })
                    .collect();

                if candidates.is_empty() {
                    continue;
                }
                // C1 açıkken dört yanlı ağırlıklı model + yumuşak seçim (ID sıralı
                // çekim; usta seçim kuralı ayrı deney kolu olarak korunur).
                let picked = if self.laws.switches.culture_learning {
                    // Gözlenen kümede yüzdelik sıra (eşitlikte 0,5 nötr).
                    let succs: Vec<f32> = candidates.iter().map(|&(_, _, _, s, _)| s).collect();
                    let press: Vec<f32> = candidates.iter().map(|&(_, _, _, _, v)| v).collect();
                    let rank_in = |vals: &[f32], v: f32| -> f32 {
                        let lower = vals.iter().filter(|&&x| x < v).count() as f32;
                        let tied = vals.iter().filter(|&&x| (x - v).abs() < 1e-6).count() as f32;
                        (lower + 0.5 * tied) / vals.len().max(1) as f32
                    };
                    let mut weighted: Vec<(usize, Job, f32, usize)> = candidates
                        .into_iter()
                        .map(|(mi, job, _, s, v)| {
                            let (sc, bias) = self.culture_master_score(
                                i,
                                mi,
                                job,
                                &culture_majority,
                                rank_in(&succs, s),
                                rank_in(&press, v),
                            );
                            (mi, job, 0.05f32.max(sc).powi(3), bias)
                        })
                        .collect();
                    weighted.sort_by_key(|&(mi, _, _, _)| self.people[mi].id);
                    let total: f32 = weighted.iter().map(|&(_, _, w, _)| w).sum();
                    let mut draw = self.people[i].law.rng.unit() * total;
                    let mut sel = weighted.len() - 1;
                    for (k, &(_, _, w, _)) in weighted.iter().enumerate() {
                        if draw < w {
                            sel = k;
                            break;
                        }
                        draw -= w;
                    }
                    let (mi, job, _, bias) = weighted[sel];
                    self.laws.culture.stats.bias_wins[bias] += 1;
                    self.laws.culture.stats.learning_events += 1;
                    (mi, job, 0.0)
                } else {
                    match rule {
                        MasterSelectionRule::Random => {
                            candidates.sort_by_key(|&(mi, _, _, _, _)| self.people[mi].id);
                            let idx = self.people[i].law.rng.index(candidates.len());
                            let (mi, job, _, _, _) = candidates[idx];
                            (mi, job, 0.0)
                        }
                        MasterSelectionRule::Prestige | MasterSelectionRule::KinLocal => {
                            let (mi, job, _, _, _) = candidates
                                .into_iter()
                                .max_by(|a, b| {
                                    a.2.total_cmp(&b.2)
                                        .then(self.people[b.0].id.cmp(&self.people[a.0].id))
                                })
                                .unwrap();
                            (mi, job, 0.0)
                        }
                    }
                };
                let (mi, job, _) = picked;
                let is_parent = self.people[i]
                    .parents
                    .is_some_and(|pars| pars.contains(&self.people[mi].id));
                let accept = (0.045
                    + 0.09 * self.people[i].personality.curiosity
                    + 0.08 * self.people[i].personality.diligence
                    + 0.06 * self.people[mi].personality.generosity
                    + if is_parent { 0.08 } else { 0.0 })
                .clamp(0.02, 0.26);
                if self.people[i].law.rng.unit() >= accept {
                    continue;
                }

                let mid = self.people[mi].id;
                if rule == MasterSelectionRule::Prestige
                    && self.laws.switches.power_status
                    && self
                        .power
                        .prestige_of(pid, mid, crate::power::PrestigeDomain::Craft)
                        > 0.01
                {
                    self.power.stats.prestige_master_picks += 1;
                }
                self.power.record_direct_experience(pid, mid, self.day);
                self.power.record_direct_experience(mid, pid, self.day);
                self.people[i].law.master = Some((mid, job));
                self.people[mi].law.apprentices.push((pid, job));
                self.people[i].remember(self.day, mid, Interaction::Apprenticeship, 0.12);
                self.people[mi].remember(self.day, pid, Interaction::Apprenticeship, 0.08);
                self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.10).min(1.0);
                self.people[mi].needs.meaning = (self.people[mi].needs.meaning + 0.10).min(1.0);
                self.people[mi].needs.status = (self.people[mi].needs.status + 0.06).min(1.0);
                {
                    let (ida, idb) = (self.people[i].id, self.people[mi].id);
                    self.people[i].signal_to(self.tick, Bubble::Book, idb);
                    self.people[mi].signal_to(self.tick, Bubble::Book, ida);
                }
                self.laws.stats.apprenticeships += 1;
                // C3: çıraklık fiilî temastır; bağı iki yönlü yaz.
                self.culture_record_contact(pid, mid);
                self.culture_record_contact(mid, pid);
                // C1 kusurlu kopya: gözlenen alışkanlık hedefine gürültülü yaklaşma.
                if self.laws.switches.culture_learning {
                    let j = job as usize;
                    let school = self.people[i].law.school_education.clamp(0.0, 1.0);
                    let eps = (self.people[i].law.rng.unit() * 2.0 - 1.0)
                        * 0.20
                        * (1.0 - 0.5 * school)
                        * 0.75;
                    let target = (self.people[mi].habit[j] + eps).clamp(0.0, 1.0);
                    let youth = ((25.0 - self.people[i].age()) / 13.0).clamp(0.0, 1.0);
                    let eta = (0.04
                        + 0.10 * self.people[i].personality.curiosity
                        + 0.08 * school
                        + 0.08 * youth)
                        .clamp(0.0, 1.0);
                    let old = self.people[i].habit[j];
                    self.people[i].habit[j] = old + eta * (target - old);
                    if self.laws.switches.causal_trace {
                        let tr = crate::sim::causal::build_trace(
                            self.day,
                            crate::sim::causal::CausalKind::CultureLearning,
                            "Ustasından iş alışkanlığı kaptı",
                            &[
                                ("gözlenen usta örneği", 0.55 * eta + 0.10),
                                ("çırak merakı ve gençliği", 0.20),
                                ("okul/kopya gürültüsü", 0.15 * (1.0 - school)),
                            ],
                        );
                        self.people[i].law.push_decision(tr);
                    }
                }

                if self.laws.stats.apprenticeships <= 2 || self.laws.stats.apprenticeships % 18 == 0 {
                    let aname = self.people[i].name.clone();
                    let mname = self.people[mi].name.clone();
                    let title = CRAFT_MASTER_TITLE[job as usize];
                    self.chronicle.record_actors(
                        self.day,
                        vec![pid, mid],
                        format_args!("{aname}, usta {title} {mname}{} yanına çırak girdi.", crate::sim::ilgi_eki(&mname)),
                    );
                }
            }
        }

        // 4. O6: Okul ve kâtip arşivi yazımı / arşivden yeniden öğrenme.
        self.step_knowledge_archive();
    }

    /// O6: Okul (aktif öğretmen) ve belediye kâtibi canlı ustaların tekniklerini yavaşça
    /// arşive geçirir; yaşayan bilen kalmadığında arşivdeki yöntemler okuryazar ustalarca
    /// yeniden hayata geçirilebilir.
    fn step_knowledge_archive(&mut self) {
        let has_school_teacher = self.has_school() && self.active_teacher_index().is_some();
        let has_clerk = self.active_clerk_index().is_some();
        if !has_school_teacher && !has_clerk {
            return;
        }
        // A) Yaşayan ustaların henüz arşivlenmemiş tekniklerini yazıya geçirme.
        let write_prob = match (has_school_teacher, has_clerk) {
            (true, true) => 0.016f32,
            (true, false) => 0.010,
            (false, true) => 0.007,
            (false, false) => 0.0,
        };
        let unarchived_active = self.laws.active_techniques & !self.laws.archived_techniques;
        if unarchived_active != 0 && write_prob > 0.0 {
            for bit in 0..21u32 {
                if (unarchived_active & (1u64 << bit)) == 0 {
                    continue;
                }
                let carriers = self
                    .people
                    .iter()
                    .filter(|p| (p.law.known_techniques & (1u64 << bit)) != 0)
                    .count();
                if carriers == 0 {
                    continue;
                }
                let roll = ((crate::sim::spots::spot_hash(
                    self.seed,
                    0xA4C1 ^ bit,
                    self.day,
                    carriers as u64,
                ) >> 11) as f32)
                    / ((1u64 << 53) as f32);
                if roll < (write_prob * (1.0 + 0.15 * carriers.min(4) as f32)).min(0.10) {
                    self.laws.archived_techniques |= 1u64 << bit;
                }
            }
        }

        // B) Arşivde olup yaşayan taşıyıcısı kalmamış (veya çok azalmış) tekniği okul/kâtip üzerinden okuma.
        let archived = self.laws.archived_techniques;
        if archived == 0 {
            return;
        }
        let mut revived: Vec<(usize, u32, bool)> = Vec::new();
        for bit in 0..21u32 {
            let mask = 1u64 << bit;
            if (archived & mask) == 0 {
                continue;
            }
            let living_zero = (self.laws.active_techniques & mask) == 0;
            let j = (bit / 3) as usize;
            let read_prob = if living_zero { 0.045 } else { 0.008 };
            let n_people = self.people.len();
            if n_people == 0 {
                continue;
            }
            let start = (self.day as usize * 7 + bit as usize) % n_people;
            for offset in 0..n_people {
                let i = (start + offset) % n_people;
                let p = &self.people[i];
                if p.age() < 16.0
                    || (p.law.known_techniques & mask) != 0
                    || p.skills[j] < 0.50
                    || (p.law.school_education < 0.12 && p.personality.curiosity < 0.58)
                {
                    continue;
                }
                let chance = read_prob
                    * (0.60 + 0.60 * p.law.school_education + 0.30 * p.personality.curiosity);
                if self.people[i].law.rng.unit() < chance {
                    revived.push((i, bit, living_zero));
                    break;
                }
            }
        }
        let mut changed = false;
        for (i, bit, was_zero) in revived {
            self.people[i].law.known_techniques |= 1u64 << bit;
            changed = true;
            if was_zero {
                let j = (bit / 3) as usize;
                let tier = (bit % 3) as usize;
                let method = INVENTION_CATALOG[j][tier];
                let pid = self.people[i].id;
                let pname = self.people[i].name.clone();
                self.chronicle.record_actors(
                    self.day,
                    vec![pid],
                    format_args!(
                        "{pname}, kasaba arşivindeki kayıtlardan {} yeniden uygulamaya aldı.",
                        belirtme_iyelikli(method)
                    ),
                );
            }
        }
        if changed {
            self.recompute_active_techniques();
        }
    }

    /// Günlük çırak-usta beceri ve teknik aktarımı (`finish_work` sonrasında çalışır).
    /// O6: Kusurlu kopyalama yasası (Henrich 2004) — beceri aktarımı kopyalama hatasına tabidir,
    /// teknik bitleri ise çıraklık sırasında kusurlu olasılıkla ustadan çırağa geçer.
    pub(in crate::sim) fn apply_apprentice_learning(&mut self) {
        if !self.laws.switches.knowledge {
            return;
        }
        let pairs: Vec<(usize, usize, Job)> = self
            .people
            .iter()
            .enumerate()
            .filter_map(|(i, p)| {
                let (mid, job) = p.law.master?;
                let mi = self.index(mid)?;
                if p.confined(self.day, self.laws.stats.quarantine)
                    || self.people[mi].confined(self.day, self.laws.stats.quarantine)
                {
                    return None;
                }
                Some((i, mi, job))
            })
            .collect();

        let mut tech_changed = false;
        for (ai, mi, job) in pairs {
            let j = job as usize;
            let mskill = self.people[mi].skills[j];
            let askill = self.people[ai].skills[j];
            let same_craft_today = self.people[ai].job == job;

            // Kusurlu kopyalama (Henrich 2004): hedef beceri `mskill - copy_error`,
            // okul eğitimi ve merak kopyalama hatasını daraltır; nadir yaratıcı sıçrama ustayı geçebilir.
            let school_ed = self.people[ai].law.school_education.clamp(0.0, 1.0);
            let curiosity = self.people[ai].personality.curiosity;
            let diligence = self.people[ai].personality.diligence;
            let copy_error = 0.065 * (1.0 - 0.48 * school_ed) * (1.15 - 0.35 * curiosity);
            let target_skill = (mskill - copy_error).max(0.10);

            if askill < target_skill {
                let school_mul = self.school_learning_multiplier(&self.people[ai]);
                let rate = 0.017
                    * (0.55 + 0.45 * curiosity + 0.35 * diligence)
                    * school_mul;
                let gain = (target_skill - askill) * rate * if same_craft_today { 1.4 } else { 0.65 };
                self.people[ai].skills[j] = (askill + gain).min(0.98);
            } else if same_craft_today && curiosity > 0.64 && self.people[ai].law.rng.unit() < 0.012 {
                // Nadir yüksek varyanslı kopyalama sıçraması (ustayı aşma).
                self.people[ai].skills[j] = (askill + 0.008).min(0.98);
            }
            self.people[ai].habit[j] = (self.people[ai].habit[j] + 0.008).min(0.24);
            self.people[ai].needs.meaning = (self.people[ai].needs.meaning + 0.03).min(1.0);
            self.people[mi].needs.meaning = (self.people[mi].needs.meaning + 0.03).min(1.0);

            // O6: Teknik BitSet aktarımı (kusurlu kopyalama: ustadan çırağa garanti değil, olasılıksal).
            let master_techs = self.people[mi].law.known_techniques & job_tech_mask(job);
            let missing = master_techs & !self.people[ai].law.known_techniques;
            if missing != 0 {
                let base_copy = (0.018
                    + 0.038 * curiosity
                    + 0.030 * diligence
                    + 0.035 * school_ed)
                    * (0.65 + 0.35 * mskill)
                    * if same_craft_today { 1.35 } else { 0.45 };
                for tier in 0..3u32 {
                    let bit = (j as u32) * 3 + tier;
                    let mask = 1u64 << bit;
                    if (missing & mask) != 0 && self.people[ai].law.rng.unit() < base_copy {
                        self.people[ai].law.known_techniques |= mask;
                        tech_changed = true;
                    }
                }
            }

            if same_craft_today {
                let mid = self.people[mi].id;
                let aid = self.people[ai].id;
                if self.day % 5 == 0 {
                    self.people[ai].remember(self.day, mid, Interaction::Apprenticeship, 0.025);
                    self.people[mi].remember(self.day, aid, Interaction::Apprenticeship, 0.020);
                    self.people[ai].activity = Activity::Learning;
                    self.people[mi].activity = Activity::Teaching;
                    {
                        let (ida, idb) = (self.people[ai].id, self.people[mi].id);
                        self.people[ai].signal_to(self.tick, Bubble::Book, idb);
                        self.people[mi].signal_to(self.tick, Bubble::Book, ida);
                    }
                }
            }
        }
        if tech_changed {
            self.recompute_active_techniques();
        }
    }

    /// O6: Ölümler sonrası teknik taşıyıcılarını kontrol eder.
    /// Bir tekniği bilen son canlı kişi öldüyse ve arşivde kaydı yoksa yöntem GERÇEKTEN unutulur!
    pub(in crate::sim) fn handle_technique_deaths(&mut self, dead_carriers: &[(u32, String, u64)]) {
        if !self.laws.switches.knowledge {
            return;
        }
        let prev_active = self.laws.active_techniques;
        self.recompute_active_techniques();
        let lost_living = prev_active & !self.laws.active_techniques;
        if lost_living == 0 {
            return;
        }
        for bit in 0..21u32 {
            let mask = 1u64 << bit;
            if (lost_living & mask) == 0 {
                continue;
            }
            let j = (bit / 3) as usize;
            let tier = (bit % 3) as usize;
            let method = INVENTION_CATALOG[j][tier];
            let output_phrase = CRAFT_OUTPUT_PHRASE[j];
            let last_carrier = dead_carriers
                .iter()
                .find(|&&(_, _, m)| (m & mask) != 0);

            if (self.laws.archived_techniques & mask) == 0 {
                // Arşiv kaydı yok → GERÇEK UNUTMA!
                self.laws.technique_forgotten_count += 1;
                self.laws.stats.knowledge_losses += 1;
                self.laws.craft_knowledge_loss[j] =
                    (self.laws.craft_knowledge_loss[j] - 0.06).max(-0.22);
                if let Some((did, dname, _)) = last_carrier {
                    self.chronicle.record_with_reason(
                        self.day,
                        vec![*did],
                        format_args!(
                            "{} bilen son kişi {dname} öldü; yöntem unutuldu ({output_phrase} düştü).",
                            tr_buyuk_ilk(&belirtme_iyelikli(method))
                        ),
                        Some("kural: bilen son kişi öldü ve arşiv kaydı yok".to_owned()),
                    );
                } else {
                    self.chronicle.record_with_reason(
                        self.day,
                        Vec::new(),
                        format_args!(
                            "{} bilen kimse kalmadı; yöntem unutuldu ({output_phrase} düştü).",
                            tr_buyuk_ilk(&belirtme_iyelikli(method))
                        ),
                        Some("kural: yaşayan taşıyıcı kalmadı ve arşiv kaydı yok".to_owned()),
                    );
                }
            }
        }
    }

    /// Usta ölümü → Bilgi kaybı yasası (`mortality` sonrası çağrılır).
    /// Çırak yetiştirmeden ölen usta (`skill > 0.75`) kasabada o alanda geçici verim kaybı yaratır.
    pub(in crate::sim) fn handle_master_deaths(
        &mut self,
        dead_masters: &[(u32, String, Job, f32, String, Vec<u32>)],
    ) {
        if !self.laws.switches.knowledge || dead_masters.is_empty() {
            return;
        }
        let preservation = self.school_preservation_factor();
        for (id, name, job, skill, cause, proteges) in dead_masters {
            let has_living_protege = proteges.iter().any(|pid| self.index(*pid).is_some());
            if has_living_protege {
                continue;
            }
            let j = *job as usize;
            let better_masters = self
                .people
                .iter()
                .filter(|p| p.skills[j] > *skill)
                .count();
            if better_masters > 0 {
                continue;
            }
            let drop = -0.10 * preservation;
            self.laws.craft_knowledge_loss[j] =
                (self.laws.craft_knowledge_loss[j] + drop).max(-0.22);
            self.laws.stats.knowledge_losses += 1;
            let title = CRAFT_MASTER_TITLE[j];
            let output_phrase = CRAFT_OUTPUT_PHRASE[j];
            self.chronicle.record_actors(
                self.day,
                vec![*id],
                format_args!(
                    "Usta {title} {name} çırak yetiştirmeden {cause} öldü; kasabada {output_phrase} yavaşladı."
                ),
            );
        }
    }

    /// Haftalık icat ve yeniden keşif yasası: merak + beceri + çıraklık/okul kancası.
    /// O6: İcat edilen yöntem yalnız mucidin `known_techniques` bitine yazılır; unutulmuş
    /// bir teknik ileride başka bir usta tarafından GERÇEKTEN yeniden keşfedilebilir.
    pub(in crate::sim) fn step_inventions(&mut self) {
        if !self.laws.switches.knowledge {
            return;
        }
        let n = self.people.len();
        let mut inventors: Vec<(usize, Job, u32)> = Vec::new();
        for i in 0..n {
            let p = &self.people[i];
            if p.age() < 20.0
                || p.job == Job::Rest
                || p.confined(self.day, self.laws.stats.quarantine)
                || p.needs.hunger > 0.35
                || p.needs.fun < 0.25
                || p.personality.curiosity < 0.54
            {
                continue;
            }
            let job = p.job;
            let j = job as usize;
            let skill = p.skills[j];
            if skill < 0.66 {
                continue;
            }
            // Bu zanaatta yaşayanların bilmediği (ve arşivde de aktif olmayan) bir teknik yuvası bul.
            let known_or_archived = self.laws.active_techniques | self.laws.archived_techniques;
            let next_tier = (0..3u32).find(|&tier| {
                let bit = (j as u32) * 3 + tier;
                (known_or_archived & (1u64 << bit)) == 0
            });
            let Some(tier) = next_tier else {
                continue;
            };
            let active_in_job = ((known_or_archived >> (j * 3)) & 0b111).count_ones();
            let apprenticeship_boost = if p.law.master.is_some()
                || !p.law.apprentices.is_empty()
                || !p.law.graduated_apprentices.is_empty()
            {
                1.45
            } else {
                1.0
            };
            let school_mul = self.school_learning_multiplier(p);
            let iq_mul = 0.65 + 0.70 * p.intellect();
            let dim = 1.0 / (1.0 + active_in_job as f32 * 1.3);
            let chance = (p.personality.curiosity - 0.50)
                * (skill - 0.60)
                * (0.55 + 0.45 * p.personality.diligence)
                * iq_mul
                * apprenticeship_boost
                * school_mul
                * dim
                * 0.014;
            if self.people[i].law.rng.unit() < chance {
                inventors.push((i, job, tier));
                break; // Haftada en fazla 1 icat.
            }
        }

        for (i, job, tier) in inventors {
            let j = job as usize;
            let bit = (j as u32) * 3 + tier;
            let mask = 1u64 << bit;
            let method = INVENTION_CATALOG[j][tier as usize];
            let rediscovery = (self.laws.ever_discovered_techniques & mask) != 0;

            self.laws.ever_discovered_techniques |= mask;
            self.people[i].law.known_techniques |= mask;
            self.laws.craft_invention_count[j] = self.laws.craft_invention_count[j].saturating_add(1);
            self.recompute_active_techniques();
            // İcat aynı alandaki eski bilgi kaybını da giderir.
            self.laws.craft_knowledge_loss[j] = (self.laws.craft_knowledge_loss[j] + 0.10).min(0.0);
            self.laws.stats.inventions += 1;
            if rediscovery {
                self.laws.technique_rediscovered_count += 1;
            }

            let pid = self.people[i].id;
            let pname = self.people[i].name.clone();
            let output_phrase = CRAFT_OUTPUT_PHRASE[j];
            self.people[i].law.inventions.push(method.to_owned());
            self.people[i].remember(self.day, pid, Interaction::Invention, 0.0);
            self.people[i].needs.status = (self.people[i].needs.status + 0.24).min(1.0);
            self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.22).min(1.0);
            self.people[i].law.reputation = (self.people[i].law.reputation + 0.16).min(1.0);
            self.people[i].signal(self.tick, Bubble::Idea);
            self.apply_personality_shock(i, ShockKind::AchievementInvention);
            self.broadcast_local_prestige(pid, crate::power::PrestigeDomain::Craft, 0.85, 36);
            let (i_lid, i_sur) = (self.people[i].lineage_id, self.people[i].surname);
            let ev_id = self.power.alloc_event_id();
            self.record_lineage_rep_event(ev_id, i_lid, i_sur, 0.12);
            if rediscovery {
                self.chronicle.record_actors(
                    self.day,
                    vec![pid],
                    format_args!(
                        "{pname} yıllar önce unutulan {} yeniden keşfetti ({output_phrase} +%6).",
                        belirtme_iyelikli(method)
                    ),
                );
            } else {
                self.chronicle.record_actors(
                    self.day,
                    vec![pid],
                    format_args!("{pname} {} buldu ({output_phrase} +%6).", belirtme_iyelikli(method)),
                );
            }
        }
    }
}

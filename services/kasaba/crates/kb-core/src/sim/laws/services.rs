//! Hizmet meslekleri ve binaları: öğretmen (okul), şifacı/ebe (şifahane),
//! imam (tapınak bağış havuzu), bekçi (bekçi kulübesi, gece devriyesi) ve kâtip (belediye).
//!
//! İlkeler:
//! - Olay yok, yasa var: kamu kadroları ancak bina tamamlanınca ve kasa yeterliyse açılır;
//!   kasa daralınca kadro kapanır ve kroniğe yazılır.
//! - Kapalı devre para korunumu: her maaş, hasta ücreti ve tapınak bağışı net sıfır transferdir;
//!   `temple_pool_cents` `Sim::public_money()` toplamındadır.

use super::*;
use crate::{
    person::{Profession, PROFESSION_COUNT},
    sim::personality::ShockKind,
};

// Kamu ücreti = çarpan × kasabanın iş günü değeri (yavaş ortalama). Dayanak:
// - Beceri primi: okuryazar/zanaatkâr ücreti emekçinin ~1,5 katı (Clark 2005, JPE 113(6);
//   van Zanden 2009, EREH 13(1); Allen 2001, EEH 38(4)).
// - Köy bekçisi ve imamı köylünün kendi geçimi düzeyinde, köyce beslenirdi (1924 Köy Kanunu;
//   Osmanlı köy imamı ayni bağışla geçinirdi). Şifacı/ebe az bir bağlantı + hasta ücreti alırdı.
// - Ücretler yapışkandır: yıllar içinde yavaş ayarlanır (Parker, Stephenson & Wallis 2023).
const TEACHER_PAY_MUL: f32 = 1.5;
const CLERK_PAY_MUL: f32 = 1.4;
const GUARD_PAY_MUL: f32 = 1.0;
const HEALER_STIPEND_MUL: f32 = 0.5;
const IMAM_PAY_MUL: f32 = 1.0;
const HEALER_PATIENT_FEE: u64 = 25;
/// İş günü değeri ölçülmeden önceki başlangıç (kuruş): canlı 187. yıl ölçümü ~35–40.
pub(crate) const LABOR_DAY_REF_START: f32 = 36.0;

const TEACHER_OPEN_MIN: u64 = 4_200;
const TEACHER_CLOSE_MIN: u64 = 1_600;
const GUARD_OPEN_MIN: u64 = 3_600;
const GUARD2_OPEN_MIN: u64 = 7_500;
const GUARD_CLOSE_MIN: u64 = 1_500;
const CLERK_OPEN_MIN: u64 = 4_000;
const CLERK_CLOSE_MIN: u64 = 1_600;
const HEALER_OPEN_MIN: u64 = 2_400;
const HEALER_CLOSE_MIN: u64 = 1_100;

/// Kasabanın hizmet kadroları, tapınak bağış havuzu ve meslek iş günü sayaçları.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct ServicePosts {
    #[serde(default)]
    pub teacher: Option<u32>,
    #[serde(default)]
    pub healer: Option<u32>,
    #[serde(default)]
    pub imam: Option<u32>,
    #[serde(default)]
    pub guards: Vec<u32>,
    #[serde(default)]
    pub clerk: Option<u32>,
    /// Tapınak bağış havuzu (para korunumu için `public_money()` toplamındadır).
    #[serde(default)]
    pub temple_pool_cents: u64,
    /// Kadro kapanış kroniklerinin sık tekrarını önleyen soğuma günleri.
    #[serde(default)]
    pub post_closed_day: [u64; 5],
    #[serde(default)]
    pub post_opened_once: [bool; 5],
    /// Mevcut salgın boyunca şifacının iyileştirdiği hasta sayısı.
    #[serde(default)]
    pub outbreak_healer_cures: u32,
    #[serde(default)]
    pub outbreak_healer_id: Option<u32>,
    /// Tüm 9 yeni mesleğin toplam iş günü sayaçları.
    #[serde(default)]
    pub prof_work_days: [u64; PROFESSION_COUNT],
    /// İlk 7 klasik mesleğin toplam iş günü sayaçları.
    #[serde(default)]
    pub job_work_days: [u64; 7],
    /// İlk 7 klasik mesleğin toplam ödenen ücreti (kuruş).
    #[serde(default)]
    pub job_pay_cents: [u64; 7],
    /// Kamu ücret dayanağı: birincil işlerde bir iş gününün yavaş ortalama değeri (kuruş).
    #[serde(default)]
    pub labor_day_ref: f32,
    #[serde(default)]
    pub ref_prev_days: u64,
    #[serde(default)]
    pub ref_prev_output: [f64; 4],
    /// Hizmet etkisi sayaçları.
    #[serde(default)]
    pub healer_cures_total: u64,
    #[serde(default)]
    pub guard_catches_total: u64,
    #[serde(default)]
    pub clerk_catches_total: u64,
    #[serde(default)]
    pub imam_reconciliations_total: u64,
}

impl ServicePosts {
    pub(crate) fn holds_any_post(&self, id: u32) -> bool {
        self.teacher == Some(id)
            || self.healer == Some(id)
            || self.imam == Some(id)
            || self.clerk == Some(id)
            || self.guards.contains(&id)
    }

    pub(crate) fn post_of(&self, id: u32) -> Option<Profession> {
        if self.teacher == Some(id) {
            Some(Profession::Teacher)
        } else if self.healer == Some(id) {
            Some(Profession::Healer)
        } else if self.imam == Some(id) {
            Some(Profession::Imam)
        } else if self.guards.contains(&id) {
            Some(Profession::Guard)
        } else if self.clerk == Some(id) {
            Some(Profession::Clerk)
        } else {
            None
        }
    }

    pub(crate) fn purge(&mut self, removed: &[u32]) {
        if self.teacher.is_some_and(|id| removed.contains(&id)) {
            self.teacher = None;
        }
        if self.healer.is_some_and(|id| removed.contains(&id)) {
            self.healer = None;
        }
        if self.imam.is_some_and(|id| removed.contains(&id)) {
            self.imam = None;
        }
        if self.clerk.is_some_and(|id| removed.contains(&id)) {
            self.clerk = None;
        }
        self.guards.retain(|id| !removed.contains(id));
    }
}

impl Sim {
    /// Görev başında ve çalışabilir durumda aktif öğretmen var mı?
    pub(crate) fn active_teacher_index(&self) -> Option<usize> {
        let id = self.laws.services.teacher?;
        let i = self.index(id)?;
        let p = &self.people[i];
        (!self.isolated(p) && p.needs.health >= 0.40 && self.has_school()).then_some(i)
    }

    /// Görev başında ve çalışabilir durumda aktif şifacı/ebe var mı?
    pub(crate) fn active_healer_index(&self) -> Option<usize> {
        let id = self.laws.services.healer?;
        let i = self.index(id)?;
        let p = &self.people[i];
        (!self.isolated(p) && p.needs.health >= 0.40 && self.has_infirmary()).then_some(i)
    }

    /// Görev başında ve çalışabilir durumda aktif imam var mı?
    pub(crate) fn active_imam_index(&self) -> Option<usize> {
        let id = self.laws.services.imam?;
        let i = self.index(id)?;
        let p = &self.people[i];
        (!self.isolated(p) && p.needs.health >= 0.38).then_some(i)
    }

    /// Görev başında ve çalışabilir durumda aktif kâtip var mı?
    pub(crate) fn active_clerk_index(&self) -> Option<usize> {
        let id = self.laws.services.clerk?;
        let i = self.index(id)?;
        let p = &self.people[i];
        (!self.isolated(p) && p.needs.health >= 0.40).then_some(i)
    }

    /// Görev başında ve çalışabilir aktif bekçi indeksleri.
    pub(crate) fn active_guard_indices(&self) -> Vec<usize> {
        if !self.laws.switches.guards_enabled {
            return Vec::new();
        }
        self.laws
            .services
            .guards
            .iter()
            .filter_map(|&id| {
                let i = self.index(id)?;
                let p = &self.people[i];
                (!self.isolated(p) && p.needs.health >= 0.42).then_some(i)
            })
            .collect()
    }

    pub(crate) fn is_active_guard(&self, id: u32) -> bool {
        self.laws.switches.guards_enabled
            && self.laws.services.guards.contains(&id)
            && self
                .index(id)
                .is_some_and(|i| !self.isolated(&self.people[i]) && self.people[i].needs.health >= 0.42)
    }

    /// Kişinin atanmış hizmet kadrosu (varsa) veya günlük üretim mesleği.
    pub(crate) fn person_profession_label(&self, p: &Person) -> Option<String> {
        if let Some(prof) = p.law.active_profession {
            return Some(prof.label().to_owned());
        }
        self.laws
            .services
            .post_of(p.id)
            .map(|prof| prof.label().to_owned())
    }

    /// Kişinin birikmiş beceri, alışkanlık, kadro ve atölye sermayesinden doğan asıl meslek kimliği.
    pub(crate) fn person_primary_vocation(&self, p: &Person) -> Option<String> {
        if let Some(lbl) = self.person_profession_label(p) {
            return Some(lbl);
        }
        if let Some((_, trade)) = p.law.builder_site {
            return Some(trade.label().to_owned());
        }
        if let Some(craft_lbl) = self.top_craft_vocation(p.id) {
            return Some(craft_lbl.to_owned());
        }
        const CLASSIC_TITLES: [&str; 7] = [
            "çiftçi",
            "oduncu",
            "balıkçı",
            "taşçı",
            "değirmenci",
            "fırıncı",
            "demirci",
        ];
        let mut best_score = 0.0f32;
        let mut best_label: Option<&str> = None;

        for (j, title) in CLASSIC_TITLES.iter().enumerate() {
            let s = 0.55 * p.skills[j] + 1.45 * p.habit[j];
            if s > best_score {
                best_score = s;
                best_label = Some(title);
            }
        }
        for (k, prof) in Profession::ALL.iter().enumerate() {
            let s = 0.85 * p.law.ext_skills[k];
            if s > best_score {
                best_score = s;
                best_label = Some(prof.label());
            }
        }
        if p.law.carpenter_skill > best_score {
            best_score = p.law.carpenter_skill;
            best_label = Some("marangoz");
        }
        if p.law.mason_skill > best_score {
            best_score = p.law.mason_skill;
            best_label = Some("duvarcı");
        }
        (best_score >= 0.22).then(|| best_label.unwrap_or_default().to_owned())
    }

    /// Haftalık kamu kadro denetimi: kasa ve bina şartlarına göre açar/kapatır.
    pub(in crate::sim) fn review_service_posts(&mut self) {
        let public_avail = self.treasury + self.laws.stats.treasury_cents;
        let sick_count = self.people.iter().filter(|p| p.law.illness > 0).count();
        let mayor_id = self.laws.stats.mayor_id;

        // Ölen, hapisteki veya artık uygun olmayan görevlileri temizle. Muhtarlık tam zamanlı
        // bir görevdir: seçilen kişi elindeki kamu kadrosunu bırakır (çift maaş yok).
        let invalid = |sim: &Sim, id: u32| -> bool {
            mayor_id == Some(id)
                || sim.index(id).is_none_or(|i| {
                    let p = &sim.people[i];
                    sim.jail(p) || p.age() > 74.0 || p.law.reputation < -0.45
                })
        };
        if self
            .laws
            .services
            .teacher
            .is_some_and(|id| invalid(self, id) || !self.has_school())
        {
            self.laws.services.teacher = None;
        }
        if self
            .laws
            .services
            .healer
            .is_some_and(|id| invalid(self, id) || !self.has_infirmary())
        {
            self.laws.services.healer = None;
        }
        if self.laws.services.imam.is_some_and(|id| invalid(self, id)) {
            self.laws.services.imam = None;
        }
        if self
            .laws
            .services
            .clerk
            .is_some_and(|id| invalid(self, id) || mayor_id == Some(id))
        {
            self.laws.services.clerk = None;
        }
        let guard_cap = self.completed_building_count(BuildingKind::Guardhouse).min(2);
        let invalid_guards: Vec<u32> = self
            .laws
            .services
            .guards
            .iter()
            .copied()
            .filter(|&id| invalid(self, id))
            .collect();
        self.laws
            .services
            .guards
            .retain(|id| !invalid_guards.contains(id));
        if self.laws.services.guards.len() > guard_cap {
            self.laws.services.guards.truncate(guard_cap);
        }

        // 1. Kasa daralınca kamu kadrolarını kapat (yasa: bütçe yetmezse kadro kapanır).
        if self.laws.services.guards.len() > 1 && public_avail < GUARD2_OPEN_MIN / 2 {
            self.laws.services.guards.pop();
        }
        if !self.laws.services.guards.is_empty() && public_avail < GUARD_CLOSE_MIN {
            self.laws.services.guards.clear();
            self.log_post_closed(Profession::Guard, "Kasa daralınca bekçi kadrosu kapandı.");
        }
        if self.laws.services.teacher.is_some() && public_avail < TEACHER_CLOSE_MIN {
            self.laws.services.teacher = None;
            self.log_post_closed(
                Profession::Teacher,
                "Kasa daralınca öğretmen kadrosu kapandı.",
            );
        }
        if self.laws.services.clerk.is_some() && public_avail < CLERK_CLOSE_MIN {
            self.laws.services.clerk = None;
            self.log_post_closed(Profession::Clerk, "Kasa daralınca kâtip kadrosu kapandı.");
        }
        if self.laws.services.healer.is_some() && public_avail < HEALER_CLOSE_MIN && sick_count == 0
        {
            self.laws.services.healer = None;
            self.log_post_closed(Profession::Healer, "Kasa daralınca şifacı kadrosu kapandı.");
        }

        // 2. Koşullar sağlanınca boş kadrolara en uygun kasabalıyı ata.
        if self.has_school()
            && self.laws.services.teacher.is_none()
            && public_avail >= TEACHER_OPEN_MIN
        {
            if let Some(i) = self.pick_service_candidate(Profession::Teacher) {
                let id = self.people[i].id;
                let name = self.people[i].name.clone();
                self.laws.services.teacher = Some(id);
                self.people[i]
                    .law
                    .push_service(format!("{}. gün: okulda öğretmen olarak atandı", self.day + 1));
                self.log_post_opened(
                    Profession::Teacher,
                    id,
                    format!("{name} okulda öğretmen olarak göreve başladı."),
                );
            }
        }

        if self.has_infirmary()
            && self.laws.services.healer.is_none()
            && (public_avail >= HEALER_OPEN_MIN || sick_count >= 2)
        {
            if let Some(i) = self.pick_service_candidate(Profession::Healer) {
                let id = self.people[i].id;
                let name = self.people[i].name.clone();
                self.laws.services.healer = Some(id);
                self.people[i]
                    .law
                    .push_service(format!("{}. gün: şifahanede şifacı oldu", self.day + 1));
                let msg = if !self.laws.services.post_opened_once[Profession::Healer as usize] {
                    format!("Şifahane açıldı, {name} şifacı olarak göreve başladı.")
                } else {
                    format!("{name} şifahanede şifacı olarak göreve başladı.")
                };
                self.log_post_opened(Profession::Healer, id, msg);
            }
        }

        if !self.laws.switches.guards_enabled {
            self.laws.services.guards.clear();
        } else if guard_cap > 0 {
            let desired = if guard_cap >= 2 && public_avail >= GUARD2_OPEN_MIN {
                2
            } else if public_avail >= GUARD_OPEN_MIN {
                1
            } else {
                0
            };
            while self.laws.services.guards.len() < desired {
                let Some(i) = self.pick_service_candidate(Profession::Guard) else {
                    break;
                };
                let id = self.people[i].id;
                let name = self.people[i].name.clone();
                self.laws.services.guards.push(id);
                self.people[i]
                    .law
                    .push_service(format!("{}. gün: bekçi olarak göreve başladı", self.day + 1));
                self.log_post_opened(
                    Profession::Guard,
                    id,
                    format!("{name} kasaba bekçisi olarak göreve başladı."),
                );
            }
        }

        if !self.laws.council.is_empty()
            && self.people.len() >= 65
            && self.laws.services.clerk.is_none()
            && public_avail >= CLERK_OPEN_MIN
        {
            if let Some(i) = self.pick_service_candidate(Profession::Clerk) {
                let id = self.people[i].id;
                let name = self.people[i].name.clone();
                self.laws.services.clerk = Some(id);
                self.people[i]
                    .law
                    .push_service(format!("{}. gün: belediyede kâtip olarak atandı", self.day + 1));
                self.log_post_opened(
                    Profession::Clerk,
                    id,
                    format!("{name} belediyede kâtip olarak göreve başladı."),
                );
            }
        }

        // İmam: tapınak zaten vardır; bağış havuzu veya manevi talep varsa atanır.
        if self.laws.services.imam.is_none()
            && (self.laws.services.temple_pool_cents >= 45 || self.day >= 7)
        {
            if let Some(i) = self.pick_service_candidate(Profession::Imam) {
                let id = self.people[i].id;
                let name = self.people[i].name.clone();
                self.laws.services.imam = Some(id);
                self.people[i]
                    .law
                    .push_service(format!("{}. gün: tapınakta imam olarak göreve başladı", self.day + 1));
                self.log_post_opened(
                    Profession::Imam,
                    id,
                    format!("{name} tapınakta imam olarak göreve başladı."),
                );
            }
        }
    }

    fn log_post_closed(&mut self, prof: Profession, msg: &str) {
        let k = prof as usize;
        if self.laws.services.post_closed_day[k] == 0
            || self.day.saturating_sub(self.laws.services.post_closed_day[k]) >= 120
        {
            self.laws.services.post_closed_day[k] = self.day.max(1);
            self.chronicle.record(self.day, msg);
        }
    }

    fn log_post_opened(&mut self, prof: Profession, actor: u32, msg: String) {
        let k = prof as usize;
        let first = !self.laws.services.post_opened_once[k];
        self.laws.services.post_opened_once[k] = true;
        if first || self.day.saturating_sub(self.laws.services.post_closed_day[k]) <= 30 {
            self.chronicle.record_actors(self.day, vec![actor], msg);
        }
    }

    fn pick_service_candidate(&self, prof: Profession) -> Option<usize> {
        let mayor_id = self.laws.stats.mayor_id;
        let mayor_info = mayor_id
            .and_then(|mid| self.index(mid))
            .map(|mi| (self.people[mi].id, self.people[mi].surname, self.people[mi].personality.honesty));
        let clerk_min_honesty = mayor_info
            .map(|(_, _, h)| if h < 0.45 { 0.24 } else { 0.40 })
            .unwrap_or(0.40);
        self.people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                if p.age() < 20.0
                    || p.age() > 64.0
                    || self.isolated(p)
                    || self.laws.services.holds_any_post(p.id)
                    || p.needs.health < 0.55
                    || p.law.reputation < -0.15
                {
                    return false;
                }
                match prof {
                    Profession::Clerk => mayor_id != Some(p.id) && p.personality.honesty >= clerk_min_honesty,
                    Profession::Guard => {
                        mayor_id != Some(p.id) && p.age() <= 54.0 && p.personality.honesty >= 0.34
                    }
                    Profession::Imam => {
                        mayor_id != Some(p.id) && p.age() >= 24.0 && p.personality.devotion >= 0.48
                    }
                    Profession::Teacher => mayor_id != Some(p.id),
                    Profession::Healer => mayor_id != Some(p.id),
                    _ => false,
                }
            })
            .max_by(|(_, a), (_, b)| {
                let s = |p: &Person| -> f32 {
                    let base = p.law.ext_skills[prof as usize] * 0.65;
                    let favor = if matches!(prof, Profession::Clerk | Profession::Guard) {
                        if let Some((mid, msur, mhon)) = mayor_info {
                            let kin = if p.surname == msur { 0.45 } else { 0.0 };
                            let trust = p.attitude(mid).max(0.0);
                            (1.0 - mhon) * 0.48 * (kin + trust).min(1.0)
                        } else {
                            0.0
                        }
                    } else {
                        0.0
                    };
                    match prof {
                        Profession::Teacher => {
                            base + 0.40 * p.personality.curiosity
                                + 0.30 * p.intellect()
                                + 0.35 * p.personality.patience
                                + 0.25 * p.personality.agreeableness
                                + 0.40 * p.law.school_education
                                + 0.15 * p.law.reputation
                        }
                        Profession::Healer => {
                            base + 0.45 * p.personality.generosity
                                + 0.28 * p.intellect()
                                + 0.35 * p.personality.patience
                                + 0.30 * p.personality.agreeableness
                                + 0.20 * p.personality.curiosity
                                + 0.15 * p.law.reputation
                        }
                        Profession::Imam => {
                            base + 0.60 * p.personality.devotion
                                + 0.30 * p.personality.agreeableness
                                + 0.25 * p.personality.patience
                                + 0.20 * p.law.reputation
                        }
                        Profession::Guard => {
                            base + 0.38 * p.personality.honesty
                                + 0.30 * p.personality.diligence
                                + 0.30 * p.genome.constitution
                                + 0.20 * p.personality.devotion
                                + 0.15 * p.law.reputation
                                + favor
                        }
                        Profession::Clerk => {
                            base + 0.40 * p.personality.honesty
                                + 0.32 * p.intellect()
                                + 0.30 * p.personality.patience
                                + 0.28 * p.personality.diligence
                                + 0.35 * p.law.school_education
                                + 0.15 * p.law.reputation
                                + favor
                        }
                        _ => 0.0,
                    }
                };
                s(a).total_cmp(&s(b)).then(b.id.cmp(&a.id))
            })
            .map(|(i, _)| i)
    }

    /// Sabah atamasında hizmet kadrolusunun görev yerine yönlendirilmesi.
    /// İmam için tapınak havuzu yetersizse `None` döner (yarı-zamanlı: gündüz normal iş, akşam tapınak).
    pub(in crate::sim) fn try_assign_service_morning(
        &mut self,
        occ: &mut BTreeMap<Tile, u16>,
        i: usize,
    ) -> bool {
        let id = self.people[i].id;
        let Some(post) = self.laws.services.post_of(id) else {
            return false;
        };
        if post == Profession::Imam && self.laws.services.temple_pool_cents < 35 {
            // Tapınak havuzu dar: imam gündüz kendi geçimini sağlar, akşam tapınak hizmetini sürdürür.
            return false;
        }
        let home_door = self.home_door(self.people[i].home);
        let (goal, indoors, outdoor_pool) = match post {
            Profession::Teacher => {
                let Some(d) = self.nearest_workplace(home_door, BuildingKind::School) else {
                    return false;
                };
                (d, true, None)
            }
            Profession::Healer => {
                let Some(d) = self.nearest_workplace(home_door, BuildingKind::Infirmary) else {
                    return false;
                };
                (d, true, None)
            }
            Profession::Imam => (self.temple, true, None),
            Profession::Clerk => {
                let d = self
                    .nearest_workplace(home_door, BuildingKind::TownHall)
                    .unwrap_or(self.market);
                (d, true, None)
            }
            Profession::Guard => {
                let gd = self
                    .nearest_workplace(home_door, BuildingKind::Guardhouse)
                    .unwrap_or(self.market);
                (gd, false, Some(self.map.plaza_tiles.clone()))
            }
            _ => return false,
        };

        let act = post.activity();
        let bub = post.bubble();
        let pay = |mul: f32| crate::sim::akce(self.public_pay(mul));
        let (teacher_pay, guard_pay, clerk_pay, healer_pay) = (
            pay(TEACHER_PAY_MUL),
            pay(GUARD_PAY_MUL),
            pay(CLERK_PAY_MUL),
            pay(HEALER_STIPEND_MUL),
        );
        {
            let p = &mut self.people[i];
            p.job = Job::Rest;
            p.job_score = 2.0;
            p.law.active_profession = Some(post);
            p.bubble = bub;
            p.plan_reason = match post {
                Profession::Teacher => format!("Okulda öğretmenlik (meclis maaşı, günde {teacher_pay} akçe)"),
                Profession::Healer => format!("Şifahanede hekimlik ve ebelik (günde {healer_pay} akçe + hasta ücreti)"),
                Profession::Imam => "Tapınakta imamlık (bağış havuzu)".to_owned(),
                Profession::Guard => format!("Bekçi devriyesi (meclis maaşı, günde {guard_pay} akçe)"),
                Profession::Clerk => format!("Belediyede kâtiplik ve hesap denetimi (günde {clerk_pay} akçe)"),
                _ => post.label().to_owned(),
            };
        }
        if let Some(pool) = outdoor_pool {
            if !pool.is_empty() && self.claim_spot_occ(occ, i, &pool, 1, act, false, 0x6A2D) {
                return true;
            }
        }
        let p = &mut self.people[i];
        Self::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            i,
            p,
            goal,
            act,
            indoors,
        );
        true
    }

    /// Yıllık: birincil işlerin (tarla, odun, balık, taş) yıl içindeki toplam çıktısının piyasa
    /// değeri ÷ o işlere harcanan iş günü. Hasat da dahildir. Dayanak yavaş izler (~1,5 yıl).
    pub(in crate::sim) fn update_labor_day_ref(&mut self) {
        use crate::economy::Good;
        const PRIMARY: [(usize, Good); 4] =
            [(0, Good::Grain), (1, Good::Wood), (2, Good::Fish), (3, Good::Stone)];
        let sv = &self.laws.services;
        let days: u64 = PRIMARY.iter().map(|&(j, _)| sv.job_work_days[j]).sum();
        let out: [f64; 4] = PRIMARY.map(|(_, g)| self.economy.output[g as usize]);
        let (prev_days, prev_out) = (sv.ref_prev_days, sv.ref_prev_output);
        let sv = &mut self.laws.services;
        sv.ref_prev_days = days;
        sv.ref_prev_output = out;
        let worked = days.saturating_sub(prev_days);
        if prev_days == 0 || worked < 60 {
            return;
        }
        let value: f64 = PRIMARY
            .iter()
            .enumerate()
            .map(|(k, &(_, g))| (out[k] - prev_out[k]).max(0.0) * f64::from(self.economy.price[g as usize]) * 100.0)
            .sum();
        let day_value = (value / worked as f64) as f32;
        let r = &mut self.laws.services.labor_day_ref;
        if *r <= 0.0 {
            *r = LABOR_DAY_REF_START;
        }
        *r += 0.5 * (day_value.clamp(5.0, 200.0) - *r);
    }

    /// Bir kamu kadrosunun günlük ücreti (kuruş): çarpan × iş günü değeri.
    pub(crate) fn public_pay(&self, mul: f32) -> u64 {
        let r = self.laws.services.labor_day_ref;
        let r = if r > 0.0 { r } else { LABOR_DAY_REF_START };
        (mul * r.clamp(12.0, 120.0)).round() as u64
    }

    /// İş günü sonunda (minute 905) hizmet mesleklerinin ücretlerini öder ve becerilerini artırır.
    pub(in crate::sim) fn finish_service_work(&mut self) {
        let len = self.people.len();
        for i in 0..len {
            let Some(prof) = self.people[i].law.active_profession else {
                continue;
            };
            if !prof.is_service() {
                continue;
            }
            if self.isolated(&self.people[i]) {
                continue;
            }
            let paid = match prof {
                Profession::Teacher => self.spend_public(self.public_pay(TEACHER_PAY_MUL), 1_000),
                Profession::Guard => self.spend_public(self.public_pay(GUARD_PAY_MUL), 1_000),
                Profession::Clerk => self.spend_public(self.public_pay(CLERK_PAY_MUL), 1_000),
                Profession::Healer => self.spend_public(self.public_pay(HEALER_STIPEND_MUL), 900),
                Profession::Imam => {
                    let amt = self.laws.services.temple_pool_cents.min(self.public_pay(IMAM_PAY_MUL));
                    self.laws.services.temple_pool_cents -= amt;
                    amt
                }
                _ => 0,
            };
            let p = &mut self.people[i];
            p.coins += paid;
            p.needs.energy = (p.needs.energy - 0.28).max(0.0);
            p.needs.meaning = (p.needs.meaning + 0.05).min(1.0);
            p.needs.status = (p.needs.status + 0.03).min(1.0);
            let k = prof as usize;
            p.law.ext_skills[k] = (p.law.ext_skills[k] + (1.0 - p.law.ext_skills[k]) * 0.012).min(0.98);
            self.laws.services.prof_work_days[k] += 1;
            self.economy.work_days += 1;
            if let Some(b) = prof.bubble() {
                p.signal(self.tick, b);
            }
        }
    }

    /// Akşam tapınak bağışı (imam havuzu) ve imamın yas tesellisi + anlam desteği.
    pub(in crate::sim) fn apply_imam_temple_service(&mut self) {
        let imam_idx = self.active_imam_index();
        let imam_id = imam_idx.map(|i| self.people[i].id);
        let imam_skill = imam_idx
            .map(|i| self.people[i].law.ext_skills[Profession::Imam as usize])
            .unwrap_or(0.0);

        // 1. İbadet eden dindar/cömert yetişkinler tapınak bağış havuzuna küçük katkı verir (para korunumlu).
        for p in &mut self.people {
            if p.tile == self.temple
                && p.activity == Activity::Praying
                && p.age() >= 18.0
                && Some(p.id) != imam_id
                && p.coins >= 420
                && p.needs.hunger < 0.38
            {
                let urge = 0.55 * p.personality.devotion + 0.45 * p.personality.generosity;
                if urge > 0.46 && p.law.rng.unit() < 0.32 * urge {
                    let give = ((10.0 + 26.0 * urge) as u64).min(p.coins.saturating_sub(350));
                    if give > 0 {
                        p.coins -= give;
                        self.laws.services.temple_pool_cents += give;
                        self.laws.stats.donations += 1;
                        p.needs.meaning = (p.needs.meaning + 0.06).min(1.0);
                        p.needs.status = (p.needs.status + 0.03).min(1.0);
                    }
                }
            }
        }

        // 2. İmam tapınakta ibadet edenlere ekstra anlam, yaslılara yas tesellisi verir.
        let Some(ii) = imam_idx else {
            return;
        };
        let mut comforted = 0u32;
        for i in 0..self.people.len() {
            if i == ii {
                continue;
            }
            let p = &mut self.people[i];
            if p.tile == self.temple && p.activity == Activity::Praying {
                p.needs.meaning = (p.needs.meaning + 0.08 + 0.06 * imam_skill).min(1.0);
                p.needs.belonging = (p.needs.belonging + 0.04).min(1.0);
            } else if (p.tile == self.temple || p.tile == self.graveyard_tile)
                && p.activity == Activity::Mourning
            {
                // Yas tesellisi: yas süresi hafifler, anlam/aidiyet/eğlence toparlanır.
                if p.law.mourning_until > self.day + 1 {
                    p.law.mourning_until -= 1;
                }
                p.needs.meaning = (p.needs.meaning + 0.10 + 0.06 * imam_skill).min(1.0);
                p.needs.belonging = (p.needs.belonging + 0.08).min(1.0);
                p.needs.fun = (p.needs.fun + 0.06).min(1.0);
                comforted += 1;
            }
        }
        if comforted > 0 {
            self.people[ii].needs.meaning = (self.people[ii].needs.meaning + 0.05).min(1.0);
            self.people[ii].law.reputation = (self.people[ii].law.reputation + 0.002).min(1.0);
            self.people[ii].signal(self.tick, Bubble::Prayer);
        }
        // Yarı-zamanlı çalışan imam akşam tapınak hizmetinde de iş günü / beceri kazanır.
        if self.people[ii].law.active_profession != Some(Profession::Imam) && self.minute == 1220 {
            let amt = self.laws.services.temple_pool_cents.min(self.public_pay(IMAM_PAY_MUL) / 2);
            self.laws.services.temple_pool_cents -= amt;
            self.people[ii].coins += amt;
            let k = Profession::Imam as usize;
            self.people[ii].law.ext_skills[k] =
                (self.people[ii].law.ext_skills[k] + (1.0 - self.people[ii].law.ext_skills[k]) * 0.008)
                    .min(0.98);
            self.laws.services.prof_work_days[k] += 1;
        }
    }

    /// Gece bekçi devriyesi (`early_sleepers` sırasında): aktif bekçiler uyanık kalıp sokak/meydan gezer.
    pub(in crate::sim) fn deploy_night_guards(&mut self) {
        let guards = self.active_guard_indices();
        if guards.is_empty() {
            return;
        }
        let mut patrol_targets: Vec<Tile> = Vec::new();
        // Meydan + dolu ev kapılarına yakın karolar devriye güzergâhıdır.
        if !self.map.plaza_tiles.is_empty() {
            patrol_targets.push(self.market);
        }
        for (h, house) in self.homes.iter().enumerate() {
            if house.members > 0 {
                patrol_targets.push(self.home_door(h));
            }
        }
        if patrol_targets.is_empty() {
            return;
        }
        for (slot, gi) in guards.into_iter().enumerate() {
            let pid = self.people[gi].id;
            let pick = (crate::sim::spots::spot_hash(self.seed, pid, self.day, 0x9164 ^ slot as u64)
                as usize)
                % patrol_targets.len();
            let goal = patrol_targets[pick];
            let p = &mut self.people[gi];
            p.going = None;
            p.signal(self.tick, Bubble::Shield);
            Self::depart(
                &self.map,
                &mut self.paths,
                &mut self.movers,
                gi,
                p,
                goal,
                Activity::Patrolling,
                false,
            );
        }
    }

    /// Şifacının günlük hasta muayenesi ve ücret tahsilatı (para korunumlu).
    /// Dönüş: şifacı tarafından bugün muayene edilen hasta indeksleri + şifacı becerisi.
    pub(in crate::sim) fn healer_treat_patients(&mut self) -> (Vec<usize>, f32) {
        let Some(hi) = self.active_healer_index() else {
            return (Vec::new(), 0.0);
        };
        let healer_id = self.people[hi].id;
        let skill = self.people[hi].law.ext_skills[Profession::Healer as usize];
        let capacity = 4 + (5.0 * skill).round() as usize;

        let mut patients: Vec<(usize, f32)> = self
            .people
            .iter()
            .enumerate()
            .filter(|&(i, p)| i != hi && p.law.illness > 0)
            .map(|(i, p)| (i, p.needs.health - f32::from(p.law.illness) * 0.06))
            .collect();
        patients.sort_by(|a, b| a.1.total_cmp(&b.1).then(self.people[a.0].id.cmp(&self.people[b.0].id)));
        patients.truncate(capacity);

        let mut treated = Vec::with_capacity(patients.len());
        for (pi, _) in patients {
            treated.push(pi);
            // Hasta/hane ücreti: hasta cebinden ya da hanesinden şifacıya aktarılır (net 0).
            let phome = self.people[pi].home;
            let from_p = self.people[pi].coins.min(HEALER_PATIENT_FEE);
            let rem = HEALER_PATIENT_FEE - from_p;
            let from_h = self.homes[phome]
                .coins
                .saturating_sub(60 * self.homes[phome].members as u64)
                .min(rem);
            self.people[pi].coins -= from_p;
            self.homes[phome].coins -= from_h;
            self.people[hi].coins += from_p + from_h;
            let healer_home = self.people[hi].home;
            self.homes[healer_home].record_livelihood_income(self.day, from_p + from_h);
            self.people[pi].remember(self.day, healer_id, Interaction::Treatment, 0.06);
            {
                let (ida, idb) = (self.people[pi].id, self.people[hi].id);
                self.people[pi].signal_to(self.tick, Bubble::Medicine, idb);
                self.people[hi].signal_to(self.tick, Bubble::Medicine, ida);
            }
        }
        if !treated.is_empty() {
            let k = Profession::Healer as usize;
            self.people[hi].law.ext_skills[k] =
                (self.people[hi].law.ext_skills[k] + 0.004 * (1.0 - self.people[hi].law.ext_skills[k]))
                    .min(0.98);
            self.people[hi].law.reputation = (self.people[hi].law.reputation + 0.003).min(1.0);
        }
        (treated, skill)
    }

    /// Şifacı tarafından iyileştirilen hastayı kaydeder (salgın sonu kroniği + şok için).
    pub(in crate::sim) fn record_healer_cure(&mut self, patient_idx: usize) {
        self.laws.services.healer_cures_total += 1;
        if self.laws.outbreak.is_some() {
            self.laws.services.outbreak_healer_cures += 1;
            if let Some(hid) = self.laws.services.healer {
                self.laws.services.outbreak_healer_id = Some(hid);
                if let Some(idx) = self.index(hid) {
                    self.laws
                        .names
                        .entry(hid)
                        .or_insert_with(|| self.people[idx].name.clone());
                }
            }
        }
        if self.people[patient_idx].needs.health < 0.72 {
            self.apply_personality_shock(patient_idx, ShockKind::LifesavingHelp);
        }
    }
}

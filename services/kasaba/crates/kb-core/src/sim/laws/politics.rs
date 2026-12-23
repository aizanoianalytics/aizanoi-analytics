//! Politik eylemler ve topluluk kültürü: dilekçeler, meydan protestosu,
//! olağanüstü (erken) seçim, gönüllü bağışlar ve kasaba şenlikleri (festival).
//!
//! İlkeler:
//! - Olay yok, yasa var: dilekçe ve protesto yalnızca gerçek yönetim/geçim
//!   şikâyetlerinden doğar; yetişkinlerin >%30'u katılırsa erken seçim tetiklenir.
//! - Para korunumu: her bağış ve şenlik ödemesi kapalı devre kasadan/kişiden
//!   diğerine aktarılır; `festival_pool_cents` `public_money()` toplamındadır.

use super::*;

impl Sim {
    /// Haftalık dilekçe ve şikâyet birikimi (`day % 7 == 0`, meclisten önce).
    pub(in crate::sim) fn step_petitions(&mut self) {
        if !self.laws.switches.politics {
            return;
        }
        // Süresi dolmuş dilekçeleri temizle (42 gün).
        let day = self.day;
        self.laws.petitions.retain(|p| day.saturating_sub(p.day) <= 42);

        let mayor_id = self.laws.stats.mayor_id;
        let recent_graft = self
            .laws
            .last_graft_day
            .is_some_and(|d| self.day.saturating_sub(d) <= 45);
        let low_infra = self.laws.stats.road < 0.55
            || self.laws.stats.lamps < 0.50
            || self.laws.stats.well < 0.55;
        let high_tax = self.laws.stats.tax_rate > 0.042;
        let has_treasury = self.treasury + self.laws.stats.treasury_cents >= 4_500;
        let relief_off = !self.laws.relief;
        let needs_school = !self.has_school()
            && self.total_or_building_count(BuildingKind::School) == 0
            && self.people.iter().filter(|p| p.age() < 15.0).count() >= 10;
        let needs_infirmary = !self.has_infirmary()
            && self.total_or_building_count(BuildingKind::Infirmary) == 0
            && (self.recent_10y_infections() >= 10
                || self.people.iter().any(|p| p.law.illness > 0));

        for i in 0..self.people.len() {
            let p = &self.people[i];
            if p.age() < 18.0
                || p.confined(self.day, self.laws.stats.quarantine)
                || mayor_id == Some(p.id)
            {
                continue;
            }
            let pid = p.id;
            // Aynı kişi son 21 günde zaten dilekçe verdiyse tekrar yazmasın.
            if self
                .laws
                .petitions
                .iter()
                .any(|pet| pet.author == pid && self.day.saturating_sub(pet.day) < 21)
            {
                continue;
            }

            let h = &self.homes[p.home];
            let hungry = p.needs.hunger > 0.30 || h.stock.food() < h.members as f32 * 1.1;
            let mayor_distrust = mayor_id.is_some_and(|mid| p.attitude(mid) < -0.25);

            let grievance = if recent_graft || mayor_distrust {
                Some((PetitionKind::Accountability, 0.30))
            } else if hungry && relief_off && has_treasury {
                Some((PetitionKind::FoodAid, 0.22 + 0.30 * p.needs.hunger))
            } else if high_tax && low_infra {
                Some((PetitionKind::TaxRelief, 0.22))
            } else if needs_infirmary && (p.needs.health < 0.78 || p.needs.safety < 0.52) {
                Some((PetitionKind::Health, 0.20))
            } else if needs_school && !p.children.is_empty() && p.personality.curiosity > 0.45 {
                Some((PetitionKind::School, 0.18))
            } else if p.needs.safety < 0.40 {
                Some((PetitionKind::Safety, 0.20 + 0.35 * (0.45 - p.needs.safety)))
            } else if p.needs.fun < 0.32 && self.day.saturating_sub(self.laws.last_festival_day) > 40 {
                Some((PetitionKind::Festival, 0.14))
            } else {
                None
            };

            let Some((kind, urgency)) = grievance else {
                continue;
            };
            let civic_drive = 0.28 * p.personality.agreeableness
                + 0.28 * p.personality.sociability
                + 0.20 * p.personality.ambition
                + 0.12 * p.personality.devotion;
            let chance = (urgency * civic_drive * 0.45).clamp(0.0, 0.22);
            if self.people[i].law.rng.unit() < chance {
                self.laws.petitions.push(Petition {
                    author: pid,
                    kind,
                    day: self.day,
                });
                self.laws.stats.petitions += 1;
            }
        }
    }

    /// Meclis toplantısı sırasında dilekçeleri değerlendirir; karşılanmayanlar birikir.
    pub(in crate::sim) fn review_petitions_in_council(&mut self) {
        if self.laws.petitions.is_empty() {
            self.laws.unmet_petitions = self.laws.unmet_petitions.saturating_sub(1);
            return;
        }
        let mut counts = [0u32; 7];
        for pet in &self.laws.petitions {
            counts[pet.kind as usize] += 1;
        }
        let total = self.laws.petitions.len() as u32;
        let clerk_boost = if self.active_clerk_index().is_some() {
            0.08
        } else {
            0.0
        };
        let mayor_responsive = self
            .laws
            .stats
            .mayor_id
            .and_then(|id| self.index(id))
            .map(|i| {
                let p = &self.people[i];
                0.45 * p.personality.generosity
                    + 0.35 * p.personality.agreeableness
                    + 0.20 * p.personality.honesty
                    + clerk_boost
            })
            .unwrap_or(0.35 + clerk_boost);

        let mut addressed = false;
        // 1. Gıda yardımı dilekçesi -> meclis ambar yardımını açabilir.
        if counts[PetitionKind::FoodAid as usize] >= 3
            && !self.laws.relief
            && mayor_responsive > 0.46
        {
            self.laws.relief = true;
            self.laws.relief_petition_until = self.day + 28;
            addressed = true;
            self.chronicle.record(
                self.day,
                format_args!(
                    "{} kasabalının dilekçesiyle meclis ambar yardımını yeniden açtı.",
                    counts[PetitionKind::FoodAid as usize]
                ),
            );
            self.laws
                .petitions
                .retain(|p| p.kind != PetitionKind::FoodAid);
        }
        // 2. Vergi indirim dilekçesi -> duyarlı muhtar vergiyi biraz düşürebilir.
        if counts[PetitionKind::TaxRelief as usize] >= 3
            && self.laws.stats.tax_rate > 0.025
            && mayor_responsive > 0.50
        {
            self.laws.stats.tax_rate = (self.laws.stats.tax_rate - 0.015).max(0.015);
            addressed = true;
            self.laws
                .petitions
                .retain(|p| p.kind != PetitionKind::TaxRelief);
        }
        // 3. Şenlik dilekçesi -> organik şenlik yasasını tetikleyebilir.
        if counts[PetitionKind::Festival as usize] >= 3
            && self.laws.festival_day.is_none()
            && self.day.saturating_sub(self.laws.last_festival_day) >= 28
            && mayor_responsive > 0.44
        {
            self.consider_organic_festival(true);
            if self.laws.festival_day.is_some() {
                addressed = true;
                self.laws
                    .petitions
                    .retain(|p| p.kind != PetitionKind::Festival);
            }
        }

        // Karşılanmayan şikâyetler birikir (özellikle hesap verebilirlik / zimmet / güvenlik).
        let remaining = self.laws.petitions.len() as u32;
        if remaining >= 3 {
            let weight = remaining
                + counts[PetitionKind::Accountability as usize] * 2
                + counts[PetitionKind::Safety as usize];
            self.laws.unmet_petitions = (self.laws.unmet_petitions + weight / 2).min(40);
        } else if addressed || total == 0 {
            self.laws.unmet_petitions = self.laws.unmet_petitions.saturating_sub(2);
        }
    }

    /// Karşılanmayan dilekçeler, zimmet veya yaygın güvensizlik birikince meydanda protesto
    /// (`Activity::Protesting`, `Bubble::Protest`) başlatır. Yetişkinlerin >%30'u katılırsa
    /// olağanüstü (erken) seçim tetiklenir.
    pub(in crate::sim) fn step_protest_and_snap_election(&mut self) {
        let adults: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.age() >= 18.0 && !p.confined(self.day, self.laws.stats.quarantine))
            .map(|(i, _)| i)
            .collect();
        if adults.len() < 12 {
            return;
        }
        let mayor_id = self.laws.stats.mayor_id;
        let recent_graft = self
            .laws
            .last_graft_day
            .is_some_and(|d| self.day.saturating_sub(d) <= 28);
        let mean_safety = adults.iter().map(|&i| self.people[i].needs.safety).sum::<f32>()
            / adults.len() as f32;
        let mean_hunger = adults.iter().map(|&i| self.people[i].needs.hunger).sum::<f32>()
            / adults.len() as f32;
        let high_tax = self.laws.stats.tax_rate > 0.044;
        let mayor_distrust_share = mayor_id
            .map(|mid| {
                adults
                    .iter()
                    .filter(|&&i| self.people[i].attitude(mid) < -0.20)
                    .count() as f32
                    / adults.len() as f32
            })
            .unwrap_or(0.0);

        // Yeni protesto dalgası tetiklenecek mi?
        if self.laws.protest_active_until <= self.day && self.day >= self.laws.protest_cooldown_until
        {
            let grievance_score = self.laws.unmet_petitions as f32 * 0.36
                + if recent_graft { 6.2 } else { 0.0 }
                + if mean_safety < 0.44 { (0.44 - mean_safety) * 14.0 } else { 0.0 }
                + if mean_hunger > 0.24 && !self.laws.relief { (mean_hunger - 0.20) * 12.0 } else { 0.0 }
                + if high_tax && self.laws.stats.road < 0.55 { 2.0 } else { 0.0 }
                + mayor_distrust_share * 4.5;

            if grievance_score >= 7.4 {
                let reason = if recent_graft {
                    "zimmet iddiası ve güvensizlik"
                } else if mean_hunger > 0.24 && !self.laws.relief {
                    "geçim darlığı ve ambar yardımının kapalı olması"
                } else if mean_safety < 0.44 {
                    "güvenlik kaygısı ve karşılanmayan dilekçeler"
                } else if high_tax {
                    "yüksek vergi ve karşılıksız kalan dilekçeler"
                } else {
                    "karşılanmayan dilekçeler"
                };
                self.laws.protest_active_until = self.day + 4;
                self.laws.protest_reason = reason.to_owned();
                self.laws.protest_logged = false;
                self.laws.protest_cooldown_until = self.day + u64::from(DAYS_PER_YEAR) * 5;

                // Katılımcıları belirle (kişilik + şikâyet + yakın dost etkisi).
                let mut participants: Vec<usize> = Vec::new();
                for &i in &adults {
                    let p = &self.people[i];
                    if mayor_id == Some(p.id) {
                        continue;
                    }
                    let own_petition = self.laws.petitions.iter().any(|pet| pet.author == p.id);
                    let personal_grief = (0.50 - p.needs.safety).max(0.0) * 0.65
                        + p.needs.hunger * 0.60
                        + (0.32 - p.needs.fun).max(0.0) * 0.40
                        + if mayor_id.is_some_and(|mid| p.attitude(mid) < -0.20) {
                            0.32
                        } else {
                            0.0
                        }
                        + if recent_graft { 0.30 } else { 0.0 }
                        + if own_petition { 0.20 } else { 0.0 };
                    let disposition = 0.18 * p.personality.risk
                        + 0.14 * (1.0 - p.personality.patience)
                        + 0.08 * (1.0 - p.personality.devotion)
                        + 0.06 * p.personality.sociability
                        - 0.12 * p.personality.agreeableness;
                    let prob = (personal_grief * 0.50 + disposition - 0.10).clamp(0.0, 0.64);
                    if self.people[i].law.rng.unit() < prob {
                        participants.push(i);
                    }
                }
                // Arkadaş klikleri: yakın arkadaşı protestoya çıkanların katılım eğilimi artar.
                let first_wave = participants.clone();
                for &i in &adults {
                    if participants.contains(&i) || mayor_id == Some(self.people[i].id) {
                        continue;
                    }
                    let friend_protesters = self
                        .close_friends(i)
                        .into_iter()
                        .filter(|&(fi, _, _)| first_wave.contains(&fi))
                        .count();
                    if friend_protesters > 0 {
                        let join_p = (0.09 * friend_protesters as f32
                            + 0.08 * self.people[i].personality.sociability)
                            .clamp(0.0, 0.28);
                        if self.people[i].law.rng.unit() < join_p {
                            participants.push(i);
                        }
                    }
                }

                if participants.len() >= 5 {
                    for &i in &participants {
                        self.people[i].law.protesting_until = self.laws.protest_active_until;
                    }
                } else {
                    // Yeterli kalabalık toplanmadıysa protesto gerçekleşmez.
                    self.laws.protest_active_until = 0;
                }
            }
        }
    }

    /// Mevcut tikte olağanüstü seçim tetiklenip tetiklenmeyeceğini saf biçimde yoklar.
    pub(crate) fn snap_election_due_now(&self) -> bool {
        let minute = (self.tick % u64::from(TICKS_PER_DAY)) as u32;
        if (minute != 1110 && minute != 1220)
            || self.laws.protest_active_until <= self.day
            || self.day < self.laws.snap_election_cooldown_until
        {
            return false;
        }
        let adults_total = self.people.iter().filter(|p| p.age() >= 18.0).count().max(1);
        let count = self
            .people
            .iter()
            .filter(|p| p.law.protesting_until > self.day && p.age() >= 18.0)
            .count();
        count >= 5 && count * 100 > adults_total * 30
    }

    /// Akşam meydan protestosunu uygular (`1110` veya `1220`): >%30 yetişkin katılımında
    /// olağanüstü (erken) seçim tetikler.
    pub(in crate::sim) fn resolve_protest_gathering(&mut self) {
        if self.laws.protest_active_until <= self.day {
            return;
        }
        let adults_total = self.people.iter().filter(|p| p.age() >= 18.0).count().max(1);
        let protesters: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.law.protesting_until > self.day && p.age() >= 18.0)
            .map(|(i, _)| i)
            .collect();
        let count = protesters.len();
        if count < 5 {
            return;
        }
        for &i in &protesters {
            let near_plaza = self.distance(self.people[i].tile, self.market) <= 10
                || self.people[i].activity == Activity::Protesting;
            let p = &mut self.people[i];
            if near_plaza {
                p.activity = Activity::Protesting;
                p.indoors = false;
                p.signal(self.tick, Bubble::Protest);
                p.needs.energy = (p.needs.energy - 0.08).max(0.0);
                p.needs.belonging = (p.needs.belonging + 0.05).min(1.0);
            }
        }
        if !self.laws.protest_logged {
            self.laws.protest_logged = true;
            self.laws.stats.protests += 1;
            let reason = self.laws.protest_reason.clone();
            self.chronicle.record_with_reason(
                self.day,
                Vec::new(),
                format_args!(
                    "{count} kasabalı {reason} nedeniyle meydanda protesto düzenledi."
                ),
                Some(reason.clone()),
            );
        }
        // Yetişkinlerin >%30'u katılırsa olağanüstü seçim!
        if count * 100 > adults_total * 30 && self.day >= self.laws.snap_election_cooldown_until {
            self.laws.snap_election_cooldown_until = self.day + u64::from(DAYS_PER_YEAR) * 10;
            self.laws.protest_cooldown_until = self.day + u64::from(DAYS_PER_YEAR) * 6;
            self.laws.protest_active_until = 0;
            self.laws.unmet_petitions = 0;
            self.laws.petitions.clear();
            self.laws.last_graft_day = None;
            for p in &mut self.people {
                p.law.protesting_until = 0;
            }
            self.elect_with_reason(true);
        }
    }

    /// Takvim olayı olmadan tamamen yasadan doğan şenlik girişimi:
    /// bolluk + kasa/bağış yeterliliği + aidiyet/eğlence ihtiyacı + bir kasabalının
    /// (hırslı/sosyal/bağlılığı yüksek) düzenleme girişimi.
    /// Kıtlık, salgın veya yaygın yas dönemlerinde yapılmaz; bereketli yıllarda iki kez olabilir.
    pub(in crate::sim) fn consider_organic_festival(&mut self, from_petition: bool) {
        if !self.laws.switches.festivals
            || self.laws.festival_day.is_some()
            || self.laws.stats.quarantine
            || self.people.len() < 12
        {
            return;
        }
        // En az 24 gün ara: bereketli/istekli bir yılda iki kez olabilir, kıt yılda 0.
        if self.day > 0 && self.day.saturating_sub(self.laws.last_festival_day) < 24 {
            return;
        }

        let pop = self.people.len().max(1) as f32;
        let sick_count = self.people.iter().filter(|p| p.law.illness > 0).count();
        let mourning_count = self
            .people
            .iter()
            .filter(|p| p.law.mourning_until > self.day)
            .count();
        let recent_plague_death = self
            .laws
            .last_disease_death_day
            .is_some_and(|d| self.day.saturating_sub(d) <= 28);
        // Salgın veya yas dönemlerinde şenlik düzenlenmez.
        if sick_count as f32 / pop > 0.045
            || recent_plague_death
            || mourning_count >= 3
            || mourning_count as f32 / pop > 0.04
        {
            return;
        }

        let food_per_capita =
            self.homes.iter().map(|h| h.stock.food()).sum::<f32>() / pop;
        let mean_hunger = self.people.iter().map(|p| p.needs.hunger).sum::<f32>() / pop;
        let mean_fun = self.people.iter().map(|p| p.needs.fun).sum::<f32>() / pop;
        let mean_belonging = self.people.iter().map(|p| p.needs.belonging).sum::<f32>() / pop;

        // Kıtlık / darlık dönemlerinde şenlik düzenlenmez.
        if food_per_capita < 8.5 || mean_hunger > 0.24 {
            return;
        }

        // Girişimci / düzenleyici bul (hırslı, sosyal veya topluluk bağlılığı yüksek yetişkin).
        let organizer = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                p.age() >= 18.0
                    && !p.confined(self.day, self.laws.stats.quarantine)
                    && p.law.mourning_until <= self.day
                    && p.needs.hunger < 0.26
            })
            .map(|(i, p)| {
                let drive = 0.34 * p.personality.ambition
                    + 0.34 * p.personality.sociability
                    + 0.30 * p.personality.devotion
                    + 0.14 * p.personality.generosity
                    + 0.12 * (1.0 - p.needs.status);
                (i, drive)
            })
            .max_by(|a, b| a.1.total_cmp(&b.1).then(self.people[b.0].id.cmp(&self.people[a.0].id)));
        let Some((org_i, org_drive)) = organizer else {
            return;
        };
        if !from_petition && org_drive < 0.62 {
            return;
        }

        // Kasa/bağış durumu + bolluk + aidiyet/eğlence ihtiyacı -> organik olasılık.
        let cost: u64 = (900 + self.people.len() as u64 * 6).clamp(1_200, 2_400);
        let public_avail = self.treasury + self.laws.stats.treasury_cents;
        let active_public_site = self
            .constructions
            .iter()
            .any(|c| c.sponsor == crate::construction::Sponsor::Public);
        let reserve_floor: u64 = if active_public_site { 6_000 } else { 2_200 };
        if public_avail + self.laws.festival_pool_cents < cost + reserve_floor {
            return;
        }

        let abundance = ((food_per_capita - 8.5) / 14.0).clamp(0.0, 1.35);
        let need_pull = (0.66 - mean_fun).max(0.0) * 1.35
            + (0.68 - mean_belonging).max(0.0) * 1.15
            + if self.day.saturating_sub(self.laws.last_festival_day) > 55 {
                0.22
            } else {
                0.0
            };
        let winter_chill = if self.season == 3 { 0.45 } else { 1.0 };
        let treasury_comfort = ((public_avail as f32 - reserve_floor as f32) / 14_000.0).clamp(0.25, 1.25);

        if !from_petition {
            let prob = (0.25
                * abundance
                * (0.38 + need_pull)
                * (org_drive / 0.72)
                * treasury_comfort
                * winter_chill)
                .clamp(0.0, 0.52);
            if self.people[org_i].law.rng.unit() >= prob {
                return;
            }
        }

        // Gönüllü bağışlar: cömert / bağlı / statü arayan yetişkinler havuza katkı verir.
        let mut donors: Vec<(usize, u64)> = Vec::new();
        for (i, p) in self.people.iter().enumerate() {
            if p.age() < 18.0
                || p.confined(self.day, self.laws.stats.quarantine)
                || p.needs.hunger > 0.35
                || p.coins < 850
            {
                continue;
            }
            let urge = 0.45 * p.personality.generosity
                + 0.20 * p.personality.devotion
                + 0.15 * p.personality.sociability
                + 0.15 * p.personality.ambition * (1.0 - p.needs.status)
                + 0.15 * (0.55 - p.needs.fun).max(0.0);
            if urge > 0.48 {
                let contribution = (p.coins.saturating_sub(700) / 30).clamp(30, 180);
                donors.push((i, contribution));
            }
        }
        let pool_target = cost / 2;
        for (i, amt) in donors {
            if self.laws.festival_pool_cents >= pool_target {
                break;
            }
            let take = amt.min(self.people[i].coins.saturating_sub(650));
            if take == 0 {
                continue;
            }
            self.people[i].coins -= take;
            self.laws.festival_pool_cents += take;
            self.laws.stats.donations += 1;
            let pid = self.people[i].id;
            self.people[i].remember(self.day, pid, Interaction::Donation, 0.0);
            self.people[i].needs.status = (self.people[i].needs.status + 0.07).min(1.0);
            self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.06).min(1.0);
            self.people[i].needs.belonging = (self.people[i].needs.belonging + 0.05).min(1.0);
            self.people[i].law.reputation = (self.people[i].law.reputation + 0.004).min(1.0);
            self.people[i].signal(self.tick, Bubble::Gift);
        }

        let needed_from_public = cost.saturating_sub(self.laws.festival_pool_cents);
        let public_avail_now = self.treasury + self.laws.stats.treasury_cents;
        if public_avail_now >= needed_from_public + reserve_floor {
            self.laws.festival_day = Some(self.day + 1);
            self.laws.festival_organizer = Some(self.people[org_i].id);
        }
    }

    /// Planlanmış festival gününde akşam şenliğini gerçekleştirir (`Activity::Celebrating`, `Bubble::Music`).
    pub(in crate::sim) fn resolve_festival(&mut self) {
        if self.laws.festival_day != Some(self.day) {
            return;
        }
        self.laws.festival_day = None;
        let organizer_id = self.laws.festival_organizer.take();
        self.laws.last_festival_day = self.day;

        // Şenlik masrafını (bağış havuzu + kamu kasası) düzenleyici/fırıncılara öde (tam para korunumu).
        let cost: u64 = (900 + self.people.len() as u64 * 6).clamp(1_200, 2_400);
        let from_pool = self.laws.festival_pool_cents.min(cost);
        self.laws.festival_pool_cents -= from_pool;
        let from_public = self.spend_public(cost - from_pool, 200);
        let payout = from_pool + from_public;

        let attendees: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                !p.confined(self.day, self.laws.stats.quarantine)
                    && p.law.mourning_until <= self.day
            })
            .map(|(i, _)| i)
            .collect();
        if attendees.is_empty() {
            // Kimse katılamadıysa para kasaya iade edilir (sıfır kayıp).
            self.laws.stats.treasury_cents += payout;
            return;
        }
        // Şenlik organizasyon/sofra ücretini düzenleyiciye ve katılan yetişkinlere öde.
        let mut organizers: Vec<usize> = Vec::new();
        if let Some(oid) = organizer_id.and_then(|id| self.index(id)) {
            organizers.push(oid);
            self.people[oid].needs.status = (self.people[oid].needs.status + 0.14).min(1.0);
            self.people[oid].needs.meaning = (self.people[oid].needs.meaning + 0.10).min(1.0);
        }
        for &i in &attendees {
            if organizers.len() >= 3 {
                break;
            }
            if self.people[i].age() >= 18.0 && !organizers.contains(&i) {
                organizers.push(i);
            }
        }
        if organizers.is_empty() {
            self.laws.stats.treasury_cents += payout;
        } else {
            let k = organizers.len() as u64;
            for (idx, &oi) in organizers.iter().enumerate() {
                self.people[oi].coins += payout / k + u64::from((idx as u64) < payout % k);
            }
        }

        self.laws.stats.festivals += 1;
        let len = attendees.len();
        for (pos, &i) in attendees.iter().enumerate() {
            let partner_id =
                self.people[attendees[(pos + 1 + self.day as usize % len.max(1)) % len]].id;
            let p = &mut self.people[i];
            p.activity = Activity::Celebrating;
            p.indoors = false;
            p.signal(self.tick, Bubble::Music);
            if partner_id != p.id && !p.law.is_estranged(partner_id) {
                p.remember(self.day, partner_id, Interaction::Festival, 0.06);
            }
            p.needs.fun = (p.needs.fun + 0.30).min(1.0);
            p.needs.belonging = (p.needs.belonging + 0.14).min(1.0);
            p.needs.social = (p.needs.social + 0.22).min(1.0);
            p.needs.meaning = (p.needs.meaning + 0.08).min(1.0);
            p.law.work_streak = 0;
        }

        // Şenlikte küs olan bazı çiftler barışabilir.
        let mut festival_reconciles = Vec::new();
        for &i in &attendees {
            let pid = self.people[i].id;
            let estranged: Vec<u32> = self.people[i]
                .law
                .estranged
                .keys()
                .copied()
                .filter(|&oid| pid < oid)
                .collect();
            for oid in estranged {
                if let Some(j) = self.index(oid) {
                    if attendees.contains(&j) {
                        let agree = 0.5
                            * (self.people[i].personality.agreeableness
                                + self.people[j].personality.agreeableness);
                        let chance = (0.008 + 0.022 * agree).clamp(0.005, 0.035);
                        if self.people[i].law.rng.unit() < chance {
                            festival_reconciles.push((i, j));
                        }
                    }
                }
            }
        }
        for (a, b) in festival_reconciles {
            self.reconcile_pair(a, b, None, false, true);
        }

        // Şenlikte nadiren kavga çıkabilir (aynı kavga yasası).
        self.resolve_fights(self.market, true);

        // Kronik (sakin hikâye akışı: ilk 2 şenlik veya 6 şenlikte 1).
        if self.laws.stats.festivals <= 2 || self.laws.stats.festivals % 6 == 0 {
            if let Some(oid) = organizer_id {
                let oname = self.name(oid).to_owned();
                self.chronicle.record_actors(
                    self.day,
                    vec![oid],
                    format_args!(
                        "{oname} girişimiyle meydanda şenlik kuruldu; {len} kasabalı ortak sofrada buluştu."
                    ),
                );
            } else {
                self.chronicle.record(
                    self.day,
                    format_args!("Meydanda şenlik kutlandı; {len} kasabalı ortak sofrada buluştu."),
                );
            }
        }
    }
}

//! Aşamalı inşaat motoru: talep → emanet bütçe (para korunumlu) → malzeme + marangoz/duvarcı emeği → 0..4 aşamaları.
//!
//! İlkeler:
//! - Olay yok, yasa var: yeni evler kalabalık hane / evlilik baskısından; okul, şifahane,
//!   bekçi kulübesi, marangozhane, kuyu ve sur meclis göstergeleri + dilekçeler + kasadan doğar.
//! - Kapalı devre para korunumu: her şantiyenin `budget_cents` emaneti `Sim::public_money()`
//!   içindedir; malzeme alımı, marangoz/duvarcı ücreti ve kalan iadesi net sıfır transferdir.

use crate::{
    economy::{Good, Household},
    map::Tile,
    person::{Interaction, Job, Person},
    sim::Sim,
    Activity, Bubble, BuildingKind, Sex, DAYS_PER_YEAR,
};
use serde::{Deserialize, Serialize};

/// İnşaat işçiliği uzmanlığı: marangoz (odun/iskele/çatı) veya duvarcı (taş/temel/duvar/sur).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum BuilderTrade {
    Carpenter,
    Mason,
}

impl BuilderTrade {
    pub fn label(self) -> &'static str {
        match self {
            Self::Carpenter => "marangoz",
            Self::Mason => "duvarcı",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Sponsor {
    Household(usize),
    Public,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ConstructionTarget {
    /// `map.buildings` içindeki rezerve yapı (ev, okul, şifahane, bekçi kulübesi vb.).
    Building(usize),
    /// Kasaba suru: `(tile, is_gate)` listesi.
    Wall(Vec<(Tile, bool)>),
    /// Yeni 3×4 tarla parseli (oduncu/marangoz temizler, çiftçi sürer).
    Field { home: usize, tiles: Vec<Tile> },
    /// Hanenin evini bir basamak büyütme (`level` hedef düzey); imecede komşular gelir.
    Upgrade {
        home: usize,
        level: u8,
        imece: bool,
        #[serde(default)]
        target_building_id: Option<usize>,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConstructionSite {
    pub id: u32,
    pub target: ConstructionTarget,
    pub kind_label: String,
    pub building_kind: Option<BuildingKind>,
    pub sponsor: Sponsor,
    pub initiator: Option<u32>,
    pub partner: Option<u32>,
    pub site_tile: Tile,
    pub region_label: String,
    /// Peşin ayrılan emanet bütçe (para korunumu için `public_money()` toplamındadır).
    pub budget_cents: u64,
    pub wood_needed: f32,
    pub wood_stored: f32,
    pub stone_needed: f32,
    pub stone_stored: f32,
    pub work_needed: f32,
    pub work_done: f32,
    /// 0: Temel, 1: İskele, 2: Duvar, 3: Çatı, 4: Tamamlandı.
    pub stage: u8,
    /// Sur için şimdiye kadar haritaya işlenen karo sayısı.
    #[serde(default)]
    pub wall_applied: usize,
    pub started_day: u64,
    #[serde(default)]
    pub stall_days: u32,
}

impl ConstructionSite {
    pub fn preferred_trade(&self) -> BuilderTrade {
        match &self.target {
            ConstructionTarget::Wall(_) => {
                if self.stage == 1 {
                    BuilderTrade::Carpenter
                } else {
                    BuilderTrade::Mason
                }
            }
            ConstructionTarget::Field { .. } => {
                if self.stage < 2 {
                    BuilderTrade::Carpenter
                } else {
                    BuilderTrade::Mason
                }
            }
            ConstructionTarget::Building(_) | ConstructionTarget::Upgrade { .. } => {
                if self.stage == 0 || self.stage == 2 {
                    BuilderTrade::Mason
                } else {
                    BuilderTrade::Carpenter
                }
            }
        }
    }

    pub fn compute_stage(&self) -> u8 {
        let mat_needed = self.wood_needed + self.stone_needed;
        let mat_ratio = if mat_needed > 0.01 {
            ((self.wood_stored.min(self.wood_needed) + self.stone_stored.min(self.stone_needed))
                / mat_needed)
                .clamp(0.0, 1.0)
        } else {
            1.0
        };
        let work_ratio = if self.work_needed > 0.01 {
            (self.work_done / self.work_needed).clamp(0.0, 1.0)
        } else {
            1.0
        };
        if self.wood_stored + 0.01 >= self.wood_needed
            && self.stone_stored + 0.01 >= self.stone_needed
            && self.work_done + 0.01 >= self.work_needed
        {
            return 4;
        }
        let progress = 0.42 * mat_ratio + 0.58 * work_ratio;
        if progress >= 0.75 {
            3
        } else if progress >= 0.50 {
            2
        } else if progress >= 0.25 {
            1
        } else {
            0
        }
    }
}

const HOUSE_BUDGET: u64 = 4_600;
const FIELD_BUDGET: u64 = 750;
/// Yalnız performans emniyeti; asıl sınırı arazi (find_plot), bütçe ve yiyecek belirler.
const MAX_HOMES_SOFT_LIMIT: usize = 160;

impl Sim {
    /// Kasabada tamamlanmış belirli türde yapı sayısı.
    pub(crate) fn completed_building_count(&self, kind: BuildingKind) -> usize {
        self.map
            .buildings
            .iter()
            .filter(|b| b.kind == kind && b.construction >= 4)
            .count()
    }

    /// Kasabada tamamlanmış veya hâlen aktif şantiye hâlindeki belirli türde yapı sayısı.
    pub(crate) fn total_or_building_count(&self, kind: BuildingKind) -> usize {
        self.completed_building_count(kind)
            + self
                .constructions
                .iter()
                .filter(|c| c.building_kind == Some(kind))
                .count()
    }

    pub(crate) fn has_infirmary(&self) -> bool {
        self.completed_building_count(BuildingKind::Infirmary) > 0
    }

    pub(crate) fn has_carpentry(&self) -> bool {
        self.completed_building_count(BuildingKind::Carpentry) > 0
    }

    pub(crate) fn has_school(&self) -> bool {
        self.completed_building_count(BuildingKind::School) > 0
    }

    pub(crate) fn has_wall(&self) -> bool {
        self.map.ground.contains(&crate::Ground::Wall)
    }

    /// Bir hane için aktif ev şantiyesi zaten var mı?
    pub(crate) fn home_has_active_site(&self, home: usize) -> bool {
        self.constructions
            .iter()
            .any(|c| c.sponsor == Sponsor::Household(home))
    }

    /// Aynı evdeki evli çift sayısı (iki evli çift → bölünme baskısı).
    fn married_couples_in_home(&self, home: usize) -> usize {
        let mut count = 0usize;
        for p in &self.people {
            if p.home == home && p.sex == crate::Sex::Female {
                if let Some(sp) = p.spouse {
                    if self.index(sp).is_some_and(|j| self.people[j].home == home) {
                        count += 1;
                    }
                }
            }
        }
        count
    }

    /// Haftalık özel inşaat talebi: kalabalık haneler, yuva kuracak çiftler ve tarlasız haneler.
    pub(crate) fn step_private_construction_demand(&mut self) {
        let active_houses = self
            .constructions
            .iter()
            .filter(|c| c.building_kind == Some(BuildingKind::House))
            .count();
        let empty_homes = self.homes.iter().filter(|h| h.members == 0).count();

        // 1. Yeni ev talebi: boş ev kıtken (<= 2) gerçek bölünme baskısı olan hane veya evlenecek çift ev yaptırır.
        // Kendi evini boşaltıp yan parsele taşınma (sahte bölünme) engellenir: eski evde en az 2 kişi kalmalıdır.
        if active_houses < 2 && empty_homes <= 2 && self.homes.len() + active_houses < MAX_HOMES_SOFT_LIMIT
        {
            // (a) Kalabalık hane (members >= 6 veya aynı evde >= 2 evli çift) -> haneden ayrılacak genç yetişkin/ikinci çift.
            let mut candidate: Option<(usize, usize, Option<usize>, bool)> = None;
            for h in 0..self.homes.len() {
                if self.home_has_active_site(h) {
                    continue;
                }
                let members = self.homes[h].members;
                let couples = self.married_couples_in_home(h);
                let cap = self.homes[h].capacity;
                let overcrowded = members > cap || (couples >= 2 && members >= cap.saturating_sub(1).max(5));
                if !overcrowded {
                    continue;
                }
                // Hanedeki en yaşlı çift (hane kök çifti) yerinde kalır; ayrılmaya uygun genç yetişkin veya ikinci çift seçilir.
                let oldest_parent_id = self
                    .people
                    .iter()
                    .filter(|p| p.home == h && !p.children.is_empty())
                    .max_by_key(|p| p.age_days)
                    .map(|p| p.id);
                let oldest_spouse_id = oldest_parent_id
                    .and_then(|oid| self.index(oid))
                    .and_then(|oi| self.people[oi].spouse);

                let initiator_idx = self
                    .people
                    .iter()
                    .enumerate()
                    .filter(|(_, p)| {
                        if p.home != h
                            || p.age() < 18.0
                            || self.isolated(p)
                            || p.needs.hunger >= 0.40
                        {
                            return false;
                        }
                        // Eski hanede en az 2 kişi kalmalı: kök ebeveynler tüm çocuklarıyla evi boşaltmasın.
                        if Some(p.id) == oldest_parent_id || Some(p.id) == oldest_spouse_id {
                            return false;
                        }
                        true
                    })
                    .max_by(|(_, a), (_, b)| {
                        let score = |p: &Person| {
                            let married_young = if p.spouse.is_some() && p.age() < 45.0 {
                                2.2
                            } else {
                                0.0
                            };
                            married_young
                                + p.personality.ambition
                                + (0.65 - p.needs.belonging).max(0.0)
                                + (p.coins as f32 / 4000.0).min(1.0)
                        };
                        score(a).total_cmp(&score(b)).then(b.id.cmp(&a.id))
                    })
                    .map(|(i, _)| i);
                let Some(init_i) = initiator_idx else {
                    continue;
                };
                let partner_idx = self.people[init_i]
                    .spouse
                    .and_then(|sid| self.index(sid))
                    .filter(|&j| self.people[j].home == h);
                let moving_cnt = 1 + usize::from(partner_idx.is_some());
                if members.saturating_sub(moving_cnt) < 2 {
                    continue;
                }
                let avail = self.available_house_funds(h, init_i, partner_idx);
                if avail >= HOUSE_BUDGET {
                    candidate = Some((h, init_i, partner_idx, false));
                    break;
                }
            }

            // (b) Boş ev azken (<= 1) flört eden / evlenecek çift ev inşaatı başlatır.
            if candidate.is_none() && empty_homes <= 1 {
                for i in 0..self.people.len() {
                    let p = &self.people[i];
                    let Some((cid, prog)) = p.law.courting else {
                        continue;
                    };
                    if prog < 2 || p.spouse.is_some() || p.age() < 22.5 || self.isolated(p) {
                        continue;
                    }
                    let Some(j) = self.index(cid) else {
                        continue;
                    };
                    let q = &self.people[j];
                    if p.id > q.id || q.spouse.is_some() || q.age() < 22.5 || self.isolated(q) {
                        continue;
                    }
                    let (ha, hb) = (p.home, q.home);
                    if self.home_has_active_site(ha) || self.home_has_active_site(hb) {
                        continue;
                    }
                    if self.homes[ha].members < 6 && self.homes[hb].members < 6 {
                        continue;
                    }
                    let avail = self.available_house_funds(ha, i, Some(j));
                    if avail >= HOUSE_BUDGET {
                        candidate = Some((ha, i, Some(j), true));
                        break;
                    }
                }
            }

            if let Some((sponsor_home, init_i, partner_i, for_marriage)) = candidate {
                self.start_private_house_site(sponsor_home, init_i, partner_i, for_marriage);
            }
        }

        // 2. Yeni tarla açma talebi: tarlası olmayan dolu hane veya yüksek tahıl baskısı.
        let active_fields = self
            .constructions
            .iter()
            .filter(|c| matches!(c.target, ConstructionTarget::Field { .. }))
            .count();
        if active_fields < 2 {
            let food_pc = self.homes.iter().map(|h| h.stock.food()).sum::<f32>()
                / self.people.len().max(1) as f32;
            let high_grain_price = self.economy.price[Good::Grain as usize] > 0.78 || food_pc < 16.0;
            for h in 0..self.homes.len() {
                if self.homes[h].members == 0 || self.homes[h].field_id.is_some() {
                    continue;
                }
                if self
                    .constructions
                    .iter()
                    .any(|c| matches!(c.target, ConstructionTarget::Field { home, .. } if home == h))
                {
                    continue;
                }
                let can_self_fund = self.homes[h].coins >= FIELD_BUDGET + 850;
                let public_avail = self.treasury + self.laws.stats.treasury_cents;
                let can_public_help = high_grain_price && public_avail >= FIELD_BUDGET + 5_000;
                if !can_self_fund && !can_public_help {
                    continue;
                }
                let door = self.home_door(h);
                let Some(plot) = self.map.find_field_plot(door) else {
                    continue;
                };
                let (x, y) = self.map.xy(plot[0]);
                let region = self.map.region_label(x, y).to_owned();
                let (sponsor, budget) = if can_self_fund {
                    self.homes[h].coins -= FIELD_BUDGET;
                    (Sponsor::Household(h), FIELD_BUDGET)
                } else {
                    let paid = self.spend_public(FIELD_BUDGET, 4_500);
                    if paid < 300 {
                        self.laws.stats.treasury_cents += paid;
                        continue;
                    }
                    (Sponsor::Public, paid)
                };
                let site_id = self.next_construction_id;
                self.next_construction_id += 1;
                let site_tile = plot[0];
                let hname = self.household_name(h);
                self.constructions.push(ConstructionSite {
                    id: site_id,
                    target: ConstructionTarget::Field { home: h, tiles: plot },
                    kind_label: "tarla".to_owned(),
                    building_kind: None,
                    sponsor,
                    initiator: self.people.iter().find(|p| p.home == h).map(|p| p.id),
                    partner: None,
                    site_tile,
                    region_label: region.clone(),
                    budget_cents: budget,
                    wood_needed: 0.0,
                    wood_stored: 0.0,
                    stone_needed: 0.0,
                    stone_stored: 0.0,
                    work_needed: 9.0,
                    work_done: 0.0,
                    stage: 0,
                    wall_applied: 0,
                    started_day: self.day,
                    stall_days: 0,
                });
                if self.laws.stats.fields_cleared < 4 || self.laws.stats.fields_cleared % 4 == 0 {
                    self.chronicle.record(
                        self.day,
                        format_args!("{hname} için {region} yeni tarla açılmaya başlandı."),
                    );
                }
                break;
            }
        }
    }

    fn available_house_funds(&self, home: usize, init_i: usize, partner_i: Option<usize>) -> u64 {
        let h_avail = self.homes[home].coins.saturating_sub(1_400);
        let i_avail = self.people[init_i].coins.saturating_sub(350);
        let p_avail = partner_i
            .map(|j| self.people[j].coins.saturating_sub(350))
            .unwrap_or(0);
        h_avail + i_avail + p_avail
    }

    fn start_private_house_site(
        &mut self,
        sponsor_home: usize,
        init_i: usize,
        partner_i: Option<usize>,
        for_marriage: bool,
    ) {
        let anchor = self.home_door(sponsor_home);
        let Some((x, y)) = self.map.find_plot(3, 3, BuildingKind::House, Some(anchor)) else {
            return;
        };
        // Emanet bütçeyi sponsor hane + başlatan kişiden tam korunumlu olarak ayır.
        let mut remaining = HOUSE_BUDGET;
        let from_home = self.homes[sponsor_home]
            .coins
            .saturating_sub(1_400)
            .min(remaining);
        self.homes[sponsor_home].coins -= from_home;
        remaining -= from_home;
        let from_init = self.people[init_i]
            .coins
            .saturating_sub(350)
            .min(remaining);
        self.people[init_i].coins -= from_init;
        remaining -= from_init;
        let from_partner = if let Some(j) = partner_i {
            let take = self.people[j].coins.saturating_sub(350).min(remaining);
            self.people[j].coins -= take;
            take
        } else {
            0
        };
        let budget = from_home + from_init + from_partner;
        if budget < HOUSE_BUDGET {
            // Güvenlik iadesi (teorik olarak buraya düşmez ama para korunumu garanti).
            self.homes[sponsor_home].coins += from_home;
            self.people[init_i].coins += from_init;
            if let Some(j) = partner_i {
                self.people[j].coins += from_partner;
            }
            return;
        }

        let bid = self
            .map
            .place_construction_building(BuildingKind::House, x, y, 3, 3, None);
        let door = self.map.door(bid);
        let region = self.map.region_label(x, y).to_owned();
        let site_id = self.next_construction_id;
        self.next_construction_id += 1;

        let init_id = self.people[init_i].id;
        let partner_id = partner_i.map(|j| self.people[j].id);
        let init_name = self.people[init_i].name.clone();
        let surname = self.surname_text(self.people[init_i].surname).to_owned();

        self.constructions.push(ConstructionSite {
            id: site_id,
            target: ConstructionTarget::Building(bid),
            kind_label: "ev".to_owned(),
            building_kind: Some(BuildingKind::House),
            sponsor: Sponsor::Household(sponsor_home),
            initiator: Some(init_id),
            partner: partner_id,
            site_tile: door,
            region_label: region.clone(),
            budget_cents: budget,
            wood_needed: 15.0,
            wood_stored: 0.0,
            stone_needed: 9.0,
            stone_stored: 0.0,
            work_needed: 16.0,
            work_done: 0.0,
            stage: 0,
            wall_applied: 0,
            started_day: self.day,
            stall_days: 0,
        });

        self.people[init_i]
            .law
            .push_construction(format!("{}. gün: {region} yeni ev başlattı", self.day + 1));

        let mut actors = vec![init_id];
        if let Some(pid) = partner_id {
            actors.push(pid);
        }
        if for_marriage {
            if let Some(pid) = partner_id {
                let pname = self.name(pid).to_owned();
                self.chronicle.record_actors(
                    self.day,
                    actors,
                    format_args!(
                        "{init_name} ile {pname} yeni yuva kurmak için {region} ev yaptırmaya başladı."
                    ),
                );
            }
        } else {
            self.chronicle.record_actors(
                self.day,
                actors,
                format_args!(
                    "{surname} hanesi kalabalıklaşınca {init_name} {region} yeni ev yaptırmaya başladı."
                ),
            );
        }
    }

    /// Haftalık mecliste kamu yapısı kararları (dilekçeler + nesnel göstergeler + kasa yeterliliği).
    pub(crate) fn council_public_construction(&mut self) {
        if self.laws.council.is_empty() {
            return;
        }
        // Aynı anda en fazla 1 kamu şantiyesi yürütülür (odaklanmış kaynak).
        if self
            .constructions
            .iter()
            .any(|c| c.sponsor == Sponsor::Public && !matches!(c.target, ConstructionTarget::Field { .. }))
        {
            return;
        }
        let public_avail = self.treasury + self.laws.stats.treasury_cents;
        if public_avail < 8_500 {
            return;
        }

        let pop = self.people.len();
        let children = self.people.iter().filter(|p| p.age() < 15.0).count();
        let mean_safety = self.people.iter().map(|p| p.needs.safety).sum::<f32>()
            / pop.max(1) as f32;
        let mean_hygiene = self.people.iter().map(|p| p.needs.hygiene).sum::<f32>()
            / pop.max(1) as f32;
        let recent_10y_cases = self.recent_10y_infections();
        let recent_yr_crime = self.recent_year_crime();

        let school_petitions = self
            .laws
            .petitions
            .iter()
            .filter(|p| p.kind == crate::sim::laws::PetitionKind::School)
            .count();
        let health_petitions = self
            .laws
            .petitions
            .iter()
            .filter(|p| p.kind == crate::sim::laws::PetitionKind::Health)
            .count();
        let safety_petitions = self
            .laws
            .petitions
            .iter()
            .filter(|p| p.kind == crate::sim::laws::PetitionKind::Safety)
            .count();

        enum PublicPlan {
            Building {
                kind: BuildingKind,
                w: u8,
                h: u8,
                label: &'static str,
                budget: u64,
                wood: f32,
                stone: f32,
                work: f32,
                reason: String,
                clear_petition: Option<crate::sim::laws::PetitionKind>,
            },
            Wall {
                budget: u64,
                wood: f32,
                stone: f32,
                work: f32,
                reason: String,
            },
        }

        let school_n = self.total_or_building_count(BuildingKind::School);
        let infirmary_n = self.total_or_building_count(BuildingKind::Infirmary);
        let guard_n = self.total_or_building_count(BuildingKind::Guardhouse);
        let carpentry_n = self.total_or_building_count(BuildingKind::Carpentry);
        let well_n = self.total_or_building_count(BuildingKind::Well);
        let pen_n = self.total_or_building_count(BuildingKind::PasturePen);
        let weaver_n = self.total_or_building_count(BuildingKind::Weaver);
        let pottery_n = self.total_or_building_count(BuildingKind::Pottery);
        let caravan_post_n = self.total_or_building_count(BuildingKind::CaravanPost);
        let has_wall_or_site = self.has_wall()
            || self
                .constructions
                .iter()
                .any(|c| matches!(c.target, ConstructionTarget::Wall(_)));
        let extra_houses = self.homes.len().saturating_sub(crate::map::INITIAL_HOMES);

        // Öncelik sırasıyla nesnel eşikler + dilekçeler değerlendirilir.
        let plan = if school_n == 0 && (children > 15 || (children >= 12 && school_petitions >= 2))
            && public_avail >= 5_800 + 3_500
        {
            let reason = if school_petitions >= 2 {
                format!("{school_petitions} kasabalının dilekçesi ve {children} çocuk için")
            } else {
                format!(
                    "çocuk sayısı {children}{} ulaştığı için",
                    crate::sim::sayi_yonelme(children as usize)
                )
            };
            Some(PublicPlan::Building {
                kind: BuildingKind::School,
                w: 4,
                h: 4,
                label: "okul",
                budget: 5_800,
                wood: 20.0,
                stone: 14.0,
                work: 22.0,
                reason,
                clear_petition: Some(crate::sim::laws::PetitionKind::School),
            })
        } else if infirmary_n == 0
            && (recent_10y_cases > 20
                || (health_petitions >= 2 && self.laws.stats.infections >= 12))
            && public_avail >= 6_400 + 3_500
        {
            let reason = if health_petitions >= 2 {
                format!("{health_petitions} kasabalının dilekçesi ve salgın deneyimiyle")
            } else {
                format!("son yıllarda {recent_10y_cases} hastalık vakası görüldüğü için")
            };
            Some(PublicPlan::Building {
                kind: BuildingKind::Infirmary,
                w: 4,
                h: 4,
                label: "şifahane",
                budget: 6_400,
                wood: 18.0,
                stone: 18.0,
                work: 24.0,
                reason,
                clear_petition: Some(crate::sim::laws::PetitionKind::Health),
            })
        } else if guard_n == 0
            && (recent_yr_crime > 8 || safety_petitions >= 3)
            && public_avail >= 5_000 + 3_500
        {
            let reason = if safety_petitions >= 3 {
                format!("{safety_petitions} kasabalının güvenlik dilekçesi üzerine")
            } else {
                format!("son yılda {recent_yr_crime} hırsızlık ve kavga yaşandığı için")
            };
            Some(PublicPlan::Building {
                kind: BuildingKind::Guardhouse,
                w: 3,
                h: 3,
                label: "bekçi kulübesi",
                budget: 5_000,
                wood: 14.0,
                stone: 12.0,
                work: 18.0,
                reason,
                clear_petition: Some(crate::sim::laws::PetitionKind::Safety),
            })
        } else if !has_wall_or_site
            && pop > 155
            && (mean_safety < 0.58 || recent_yr_crime > 8 || safety_petitions >= 3)
            && public_avail >= 9_500 + 4_500
        {
            Some(PublicPlan::Wall {
                budget: 9_500,
                wood: 18.0,
                stone: 36.0,
                work: 34.0,
                reason: format!(
                    "nüfus {pop}{} ulaşıp güvenlik kaygısı arttığı için",
                    crate::sim::sayi_yonelme(pop as usize)
                ),
            })
        } else if carpentry_n == 0 && extra_houses >= 4 && public_avail >= 4_800 + 4_000 {
            Some(PublicPlan::Building {
                kind: BuildingKind::Carpentry,
                w: 4,
                h: 3,
                label: "marangozhane",
                budget: 4_800,
                wood: 18.0,
                stone: 10.0,
                work: 18.0,
                reason: "artan yapı işleri ve ahşap ustalığı için".to_owned(),
                clear_petition: None,
            })
        } else if pen_n == 0
            && pop >= 90
            && self.economy.livestock.amount() >= 22.0
            && public_avail >= 4_200 + 3_500
        {
            Some(PublicPlan::Building {
                kind: BuildingKind::PasturePen,
                w: 4,
                h: 3,
                label: "ağıl",
                budget: 4_200,
                wood: 18.0,
                stone: 8.0,
                work: 16.0,
                reason: "büyüyen hayvan sürüsü ve mera düzeni için".to_owned(),
                clear_petition: None,
            })
        } else if weaver_n == 0
            && pop >= 100
            && self.economy.output[Good::Cloth as usize] >= 12.0
            && public_avail >= 4_600 + 3_500
        {
            Some(PublicPlan::Building {
                kind: BuildingKind::Weaver,
                w: 4,
                h: 3,
                label: "dokuma atölyesi",
                budget: 4_600,
                wood: 16.0,
                stone: 12.0,
                work: 18.0,
                reason: "artan yün ve giysi üretimi için".to_owned(),
                clear_petition: None,
            })
        } else if pottery_n == 0
            && pop >= 105
            && self.economy.output[Good::Pottery as usize] >= 12.0
            && public_avail >= 4_600 + 3_500
        {
            Some(PublicPlan::Building {
                kind: BuildingKind::Pottery,
                w: 4,
                h: 3,
                label: "çömlek atölyesi",
                budget: 4_600,
                wood: 14.0,
                stone: 16.0,
                work: 18.0,
                reason: "ambar saklama ve çömlekçilik için".to_owned(),
                clear_petition: None,
            })
        } else if caravan_post_n == 0
            && pop >= 115
            && self.laws.stats.caravan_visits >= 1
            && public_avail >= 5_800 + 4_000
        {
            Some(PublicPlan::Building {
                kind: BuildingKind::CaravanPost,
                w: 5,
                h: 4,
                label: "kervansaray",
                budget: 5_800,
                wood: 20.0,
                stone: 20.0,
                work: 22.0,
                reason: "dış kervan ticaretini ağırlamak için".to_owned(),
                clear_petition: None,
            })
        } else if well_n < 2 && pop > 135 && mean_hygiene < 0.66 && public_avail >= 3_800 + 4_000 {
            Some(PublicPlan::Building {
                kind: BuildingKind::Well,
                w: 2,
                h: 2,
                label: "ikinci kuyu",
                budget: 3_800,
                wood: 8.0,
                stone: 14.0,
                work: 14.0,
                reason: format!("büyüyen kasabada ({pop} kişi) temiz su erişimini artırmak için"),
                clear_petition: None,
            })
        } else if guard_n == 1
            && pop > 175
            && (recent_yr_crime > 10 || safety_petitions >= 3)
            && public_avail >= 5_200 + 4_500
        {
            Some(PublicPlan::Building {
                kind: BuildingKind::Guardhouse,
                w: 3,
                h: 3,
                label: "ikinci bekçi kulübesi",
                budget: 5_200,
                wood: 14.0,
                stone: 16.0,
                work: 18.0,
                reason: "genişleyen mahallelerde caydırıcılığı artırmak için".to_owned(),
                clear_petition: Some(crate::sim::laws::PetitionKind::Safety),
            })
        } else if school_n == 1 && children > 46 && pop > 210 && public_avail >= 6_000 + 5_000 {
            Some(PublicPlan::Building {
                kind: BuildingKind::School,
                w: 4,
                h: 4,
                label: "ikinci okul",
                budget: 6_000,
                wood: 20.0,
                stone: 14.0,
                work: 22.0,
                reason: format!(
                    "çocuk sayısı {children}{} çıktığı için",
                    crate::sim::sayi_yonelme(children as usize)
                ),
                clear_petition: Some(crate::sim::laws::PetitionKind::School),
            })
        } else {
            None
        };

        let Some(plan) = plan else {
            return;
        };

        // Meclis oylaması (cömertlik + sabır + bağlılık + uyumluluk).
        let votes = self
            .laws
            .council
            .iter()
            .filter(|(id, _)| {
                self.index(*id).is_some_and(|i| {
                    let p = &self.people[i];
                    0.35 * p.personality.generosity
                        + 0.25 * p.personality.patience
                        + 0.25 * p.personality.devotion
                        + 0.15 * p.personality.agreeableness
                        > 0.34
                })
            })
            .count();
        if votes * 2 < self.laws.council.len() {
            return;
        }

        match plan {
            PublicPlan::Building {
                kind,
                w,
                h,
                label,
                budget,
                wood,
                stone,
                work,
                reason,
                clear_petition,
            } => {
                let anchor = Some(self.market);
                let Some((x, y)) = self.map.find_plot(w, h, kind, anchor) else {
                    return;
                };
                let paid = self.spend_public(budget, 3_000);
                if paid < budget {
                    self.laws.stats.treasury_cents += paid;
                    return;
                }
                let bid = self.map.place_construction_building(kind, x, y, w, h, None);
                let door = self.map.door(bid);
                let region = self.map.region_label(x, y).to_owned();
                let site_id = self.next_construction_id;
                self.next_construction_id += 1;
                self.constructions.push(ConstructionSite {
                    id: site_id,
                    target: ConstructionTarget::Building(bid),
                    kind_label: label.to_owned(),
                    building_kind: Some(kind),
                    sponsor: Sponsor::Public,
                    initiator: self.laws.stats.mayor_id,
                    partner: None,
                    site_tile: door,
                    region_label: region.clone(),
                    budget_cents: paid,
                    wood_needed: wood,
                    wood_stored: 0.0,
                    stone_needed: stone,
                    stone_stored: 0.0,
                    work_needed: work,
                    work_done: 0.0,
                    stage: 0,
                    wall_applied: 0,
                    started_day: self.day,
                    stall_days: 0,
                });
                if let Some(pk) = clear_petition {
                    self.laws.petitions.retain(|p| p.kind != pk);
                }
                self.chronicle.record(
                    self.day,
                    format_args!("Meclis, {reason} {region} {label} inşaatına karar verdi."),
                );
            }
            PublicPlan::Wall {
                budget,
                wood,
                stone,
                work,
                reason,
            } => {
                let ring = self.map.plan_wall_ring();
                if ring.len() < 20 {
                    return;
                }
                let paid = self.spend_public(budget, 4_000);
                if paid < budget {
                    self.laws.stats.treasury_cents += paid;
                    return;
                }
                let site_tile = ring
                    .iter()
                    .find(|&&(t, gate)| gate && self.map.walkable(t))
                    .map(|&(t, _)| t)
                    .unwrap_or(self.market);
                let site_id = self.next_construction_id;
                self.next_construction_id += 1;
                self.constructions.push(ConstructionSite {
                    id: site_id,
                    target: ConstructionTarget::Wall(ring),
                    kind_label: "sur".to_owned(),
                    building_kind: None,
                    sponsor: Sponsor::Public,
                    initiator: self.laws.stats.mayor_id,
                    partner: None,
                    site_tile,
                    region_label: "kasaba çevresinde".to_owned(),
                    budget_cents: paid,
                    wood_needed: wood,
                    wood_stored: 0.0,
                    stone_needed: stone,
                    stone_stored: 0.0,
                    work_needed: work,
                    work_done: 0.0,
                    stage: 0,
                    wall_applied: 0,
                    started_day: self.day,
                    stall_days: 0,
                });
                self.laws
                    .petitions
                    .retain(|p| p.kind != crate::sim::laws::PetitionKind::Safety);
                self.chronicle.record(
                    self.day,
                    format_args!("Meclis, {reason} kasaba çevresinde sur inşaatına karar verdi."),
                );
            }
        }
    }

    /// Günlük şantiye malzeme tedariği: emanet bütçeden hane stoklarından odun ve taş satın alır.
    /// Tam para korunumlu (site.budget_cents -> seller home/rep coins).
    pub(crate) fn supply_constructions(&mut self) {
        if self.constructions.is_empty() {
            return;
        }
        let reps = self.representatives(false);
        let winter = self.season == 3;
        let mut unmet_wood = 0.0f32;
        let mut unmet_stone = 0.0f32;

        for ci in 0..self.constructions.len() {
            // 1. Özel sponsor kendi fazlasını ücretsiz verebilir.
            if let Sponsor::Household(sh) = self.constructions[ci].sponsor {
                if sh < self.homes.len() && self.homes[sh].members > 0 {
                    let wood_keep = if winter {
                        self.homes[sh].members as f32 * 0.8 + 1.5
                    } else {
                        self.homes[sh].members as f32 * 0.4 + 0.6
                    };
                    let want_w =
                        (self.constructions[ci].wood_needed - self.constructions[ci].wood_stored).max(0.0);
                    if want_w > 0.05 && self.homes[sh].stock[Good::Wood] > wood_keep {
                        let extra_w = want_w.min(self.homes[sh].stock[Good::Wood] - wood_keep);
                        let got = self.homes[sh].stock.take(Good::Wood, extra_w);
                        self.constructions[ci].wood_stored += got;
                    }
                    let want_s = (self.constructions[ci].stone_needed
                        - self.constructions[ci].stone_stored)
                        .max(0.0);
                    if want_s > 0.05 && self.homes[sh].stock[Good::Stone] > 0.5 {
                        let extra_s = want_s.min(self.homes[sh].stock[Good::Stone] - 0.5);
                        let got = self.homes[sh].stock.take(Good::Stone, extra_s);
                        self.constructions[ci].stone_stored += got;
                    }
                }
            }

            // 2. Kalan odun ve taş ihtiyacı kasabadaki fazla stoklu hanelerden satın alınır.
            for good in [Good::Wood, Good::Stone] {
                let needed = match good {
                    Good::Wood => (self.constructions[ci].wood_needed
                        - self.constructions[ci].wood_stored)
                        .max(0.0),
                    Good::Stone => (self.constructions[ci].stone_needed
                        - self.constructions[ci].stone_stored)
                        .max(0.0),
                    _ => 0.0,
                };
                if needed <= 0.05 {
                    continue;
                }
                let unit_cents =
                    ((self.economy.price[good as usize] * 108.0).round() as u64).max(20);
                let mut left = needed;
                let n_homes = self.homes.len();
                let shift = (self.day as usize + ci) % n_homes.max(1);
                for k in 0..n_homes {
                    if left <= 0.05 || self.constructions[ci].budget_cents < unit_cents / 2 {
                        break;
                    }
                    let h = (k + shift) % n_homes;
                    if self.homes[h].members == 0 {
                        continue;
                    }
                    // Ev büyütme şantiyesi yalnız gerçek fazlayı alır; komşunun ocağını söndürmez.
                    let private = matches!(self.constructions[ci].target, ConstructionTarget::Upgrade { .. });
                    let keep = match good {
                        _ if private => {
                            crate::economy::Economy::household_target(&self.homes[h], good, winter)
                        }
                        Good::Wood => {
                            if winter {
                                self.homes[h].members as f32 * 0.75 + 1.4
                            } else {
                                self.homes[h].members as f32 * 0.35 + 0.5
                            }
                        }
                        Good::Stone => 0.4,
                        _ => 0.0,
                    };
                    let avail = (self.homes[h].stock[good] - keep).max(0.0);
                    if avail <= 0.15 {
                        continue;
                    }
                    let afford = self.constructions[ci].budget_cents as f32 / unit_cents as f32;
                    let qty = left.min(avail).min(afford);
                    if qty <= 0.1 {
                        continue;
                    }
                    let cost = ((qty * unit_cents as f32).round() as u64)
                        .clamp(1, self.constructions[ci].budget_cents);
                    let got = self.homes[h].stock.take(good, qty);
                    self.constructions[ci].budget_cents -= cost;
                    if let Some(rep_i) = reps[h] {
                        let cut = cost / 10;
                        self.people[rep_i].coins += cut;
                        self.homes[h].coins += cost - cut;
                    } else {
                        self.homes[h].coins += cost;
                    }
                    match good {
                        Good::Wood => self.constructions[ci].wood_stored += got,
                        Good::Stone => self.constructions[ci].stone_stored += got,
                        _ => {}
                    }
                    left -= got;
                    self.economy.trades += 1;
                }
                match good {
                    Good::Wood => unmet_wood += left,
                    Good::Stone => unmet_stone += left,
                    _ => {}
                }
            }
        }

        // İnşaat malzeme talebi fiyat sinyali üretir -> oduncu ve taş ocağı işçiliğini çeker.
        if unmet_wood > 2.0 {
            let p = &mut self.economy.price[Good::Wood as usize];
            *p = (*p * 1.025).min(0.55 * 2.5);
        }
        if unmet_stone > 2.0 {
            let p = &mut self.economy.price[Good::Stone as usize];
            *p = (*p * 1.030).min(0.44 * 2.5);
        }
    }

    /// Sabah şantiye işçisi (marangoz / duvarcı) değerlendirmesi.
    /// Kişi sabah diğer mesleklerle yarışarak şantiyeye geçebilir (`Activity::Building`, `Bubble::Hammer`).
    pub(crate) fn try_pick_builder_shift(
        &self,
        p: &Person,
        best_job_score: f32,
        site_workers: &[usize],
    ) -> Option<(usize, BuilderTrade)> {
        if self.constructions.is_empty()
            || p.age_days < 15 * DAYS_PER_YEAR
            || p.needs.health < 0.45
            || p.needs.hunger > 0.55
        {
            return None;
        }
        let mut best: Option<(usize, BuilderTrade, f32)> = None;
        for (ci, site) in self.constructions.iter().enumerate() {
            if site.stage >= 4 || site_workers[ci] >= 4 {
                continue;
            }
            if site.work_done + 0.01 >= site.work_needed {
                continue;
            }
            // Yeni tarla açmada aşama 0..2 oduncu/marangoz, 2..4 çiftçi/duvarcı çekilir.
            let trade = site.preferred_trade();
            let skill = match trade {
                BuilderTrade::Carpenter => {
                    p.law.carpenter_skill.max(p.skills[Job::Wood as usize] * 0.75)
                }
                BuilderTrade::Mason => match &site.target {
                    ConstructionTarget::Field { .. } => {
                        p.skills[Job::Farm as usize].max(p.law.mason_skill * 0.7)
                    }
                    _ => p.law.mason_skill.max(p.skills[Job::Quarry as usize] * 0.75),
                },
            };
            let sponsor_pull = match site.sponsor {
                Sponsor::Household(h) if h == p.home => 0.42,
                Sponsor::Public => 0.14 * p.personality.devotion + 0.10 * p.personality.generosity,
                _ => 0.0,
            };
            let wage_pull = if site.budget_cents >= 100 { 0.45 } else { 0.05 };
            // İmece: ev sahibini seven komşu ücret beklemeden yardıma gelir.
            let imece_pull = match (&site.target, site.initiator) {
                (ConstructionTarget::Upgrade { imece: true, home, .. }, Some(init))
                    if *home != p.home && p.attitude(init) > 0.30 =>
                {
                    0.30 + 0.30 * p.personality.sociability
                }
                _ => 0.0,
            };
            let crowd_pen = 0.34 * site_workers[ci] as f32;
            let score = 0.92
                + wage_pull
                + sponsor_pull
                + imece_pull
                + 0.48 * skill
                + 0.18 * p.personality.diligence
                + 0.06 * p.personality.ambition
                - crowd_pen;
            if score > best_job_score && best.is_none_or(|b| score > b.2) {
                best = Some((ci, trade, score));
            }
        }
        best.map(|(ci, trade, _)| (ci, trade))
    }

    /// İş sonu (`finish_work` içi): şantiyedeki marangoz ve duvarcıların emeğini işler,
    /// ücret öder, aşamaları `0..=4` ilerletir ve biten şantiyeleri tamamlar.
    pub(crate) fn finish_construction_work(&mut self) {
        if self.constructions.is_empty() {
            for p in &mut self.people {
                p.law.builder_site = None;
            }
            return;
        }
        let carpentry_mul = if self.has_carpentry() { 1.15 } else { 1.0 };
        let mut worked_sites = vec![false; self.constructions.len()];

        for i in 0..self.people.len() {
            let Some((site_id, trade)) = self.people[i].law.builder_site else {
                continue;
            };
            if self.people[i].activity != Activity::Building {
                continue;
            }
            let Some(ci) = self.constructions.iter().position(|c| c.id == site_id) else {
                continue;
            };
            let p = &mut self.people[i];
            let skill = match trade {
                BuilderTrade::Carpenter => &mut p.law.carpenter_skill,
                BuilderTrade::Mason => &mut p.law.mason_skill,
            };
            let burnout = if p.needs.fun < 0.25 { 0.85 } else { 1.0 };
            let spec_match = if self.constructions[ci].preferred_trade() == trade {
                1.30
            } else {
                0.90
            };
            let effort = (0.72 + 0.28 * p.personality.diligence + 0.46 * *skill)
                * (0.58 + 0.42 * p.needs.health)
                * burnout
                * spec_match
                * carpentry_mul;
            self.constructions[ci].work_done += effort;
            worked_sites[ci] = true;

            *skill += (1.0 - *skill) * 0.025;
            let new_skill = *skill;
            p.needs.energy = (p.needs.energy - 0.37).max(0.0);
            p.needs.meaning = (p.needs.meaning + 0.04).min(1.0);
            p.signal(self.tick, Bubble::Hammer);

            // Emanet bütçeden marangoz/duvarcı gündeliği (tam para korunumlu).
            // İmeceye gelen komşu (başka hane) gündelik almaz.
            let imece_helper = match (&self.constructions[ci].target, self.constructions[ci].initiator) {
                (ConstructionTarget::Upgrade { imece: true, home, .. }, Some(init)) if p.home != *home => Some(init),
                _ => None,
            };
            let wanted_wage = ((65.0 + 45.0 * new_skill) * self.economy.wage_multiplier).round() as u64;
            let wage = if imece_helper.is_some() { 0 } else { wanted_wage.min(self.constructions[ci].budget_cents) };
            self.constructions[ci].budget_cents -= wage;
            p.coins += wage;
            let h = &mut self.homes[p.home];
            h.wage += 0.07 * (wage as f32 / 100.0 - h.wage);
            self.economy.work_days += 1;
            self.laws.stats.builder_work_days += 1;
            // İmeceye gelen komşu: ev sahibiyle karşılıklı gönül borcu.
            if let Some(init) = imece_helper {
                {
                    let day = self.day;
                    self.people[i].remember(day, init, Interaction::Construction, 0.04);
                    if let Some(hi) = self.index(init) {
                        let helper = self.people[i].id;
                        self.people[hi].remember(day, helper, Interaction::Construction, 0.06);
                    }
                    self.laws.dwelling_stats.imece_days += 1;
                }
            }
        }

        // Aşama güncellemesi, sur kademeli boyama ve tamamlanan/tıkanan şantiyeleri ayırma.
        let mut completed = Vec::new();
        let mut stalled = Vec::new();
        let occupied_tiles: Vec<Tile> = self.people.iter().map(|p| p.tile).collect();

        for ci in 0..self.constructions.len() {
            let new_stage = self.constructions[ci].compute_stage();
            let old_stage = self.constructions[ci].stage;
            self.constructions[ci].stage = new_stage;
            if worked_sites[ci] || new_stage > old_stage {
                self.constructions[ci].stall_days = 0;
            } else {
                self.constructions[ci].stall_days += 1;
            }
            match &self.constructions[ci].target {
                ConstructionTarget::Building(bid) => {
                    if let Some(b) = self.map.buildings.get_mut(*bid) {
                        b.construction = new_stage;
                    }
                }
                ConstructionTarget::Wall(ring) => {
                    if new_stage > old_stage && new_stage > 0 {
                        let target_len = (ring.len() * usize::from(new_stage)) / 4;
                        let applied = self.constructions[ci].wall_applied;
                        if target_len > applied {
                            let seg = ring[applied..target_len].to_vec();
                            self.map.apply_wall_segment(&seg, &occupied_tiles);
                            self.constructions[ci].wall_applied = target_len;
                        }
                    }
                }
                ConstructionTarget::Field { .. } | ConstructionTarget::Upgrade { .. } => {}
            }
            if new_stage >= 4 {
                completed.push(ci);
            } else if self.constructions[ci].stall_days > 110 {
                stalled.push(ci);
            }
        }

        // Sondan başa çıkar (indeks kaymasın).
        let mut remove_indices: Vec<(usize, bool)> = completed
            .into_iter()
            .map(|i| (i, true))
            .chain(stalled.into_iter().map(|i| (i, false)))
            .collect();
        remove_indices.sort_by(|a, b| b.0.cmp(&a.0));

        for (ci, is_done) in remove_indices {
            let site = self.constructions.remove(ci);
            if is_done {
                self.complete_construction(site);
            } else {
                self.cancel_stalled_construction(site);
            }
        }
    }

    fn refund_construction_budget(&mut self, sponsor: Sponsor, leftover: u64) {
        if leftover == 0 {
            return;
        }
        match sponsor {
            Sponsor::Household(h) if h < self.homes.len() && self.homes[h].members > 0 => {
                self.homes[h].coins += leftover;
            }
            Sponsor::Household(_) => {
                self.treasury += leftover;
            }
            Sponsor::Public => {
                self.laws.stats.treasury_cents += leftover;
            }
        }
    }

    fn cancel_stalled_construction(&mut self, site: ConstructionSite) {
        self.refund_construction_budget(site.sponsor, site.budget_cents);
        // Depolanmış odun/taş buharlaşmasın: özel sponsor haneye iade edilir.
        if let Sponsor::Household(hid) = site.sponsor {
            if let Some(h) = self.homes.get_mut(hid) {
                h.stock[Good::Wood] += site.wood_stored.max(0.0);
                h.stock[Good::Stone] += site.stone_stored.max(0.0);
            }
        }
        match &site.target {
            ConstructionTarget::Wall(ring) => {
                if site.wall_applied > 0 {
                    let end = site.wall_applied.min(ring.len());
                    self.map.revert_wall_segment(&ring[..end]);
                }
            }
            ConstructionTarget::Building(bid) => {
                // Yarım kalan sahipsiz şantiye karolarını serbest bırak.
                let referenced = self.homes.iter().any(|h| h.building_id == *bid);
                if !referenced {
                    if let Some(b) = self.map.buildings.get(*bid).cloned() {
                        if b.construction < 4 {
                            self.map.demolish_building(*bid);
                        }
                    }
                }
            }
            _ => {}
        }
        let _ = site.id;
    }

    fn complete_construction(&mut self, site: ConstructionSite) {
        self.refund_construction_budget(site.sponsor, site.budget_cents);
        self.laws.stats.constructions_completed += 1;

        match site.target {
            ConstructionTarget::Building(bid) => {
                if let Some(b) = self.map.buildings.get_mut(bid) {
                    b.construction = 4;
                }
                let sponsor_home = match site.sponsor {
                    Sponsor::Household(h) => Some(h),
                    Sponsor::Public => None,
                };
                if let Some(kind) = site.building_kind {
                    self.register_completed_building_plot(bid, kind, sponsor_home);
                }
                if site.building_kind == Some(BuildingKind::House) {
                    let new_home = self.add_household(bid, None);
                    self.move_in_new_house(new_home, &site);
                    self.assign_miri_house_tenure(new_home);
                } else {
                    self.laws.stats.public_buildings += 1;
                    let note = match site.building_kind {
                        Some(BuildingKind::School) => format!(
                            "{} okul tamamlandı ve çocukların eğitimine açıldı.",
                            capitalize_first(&site.region_label)
                        ),
                        Some(BuildingKind::Infirmary) => format!(
                            "{} şifahane tamamlandı ve hastalar için hizmete açıldı.",
                            capitalize_first(&site.region_label)
                        ),
                        Some(BuildingKind::Guardhouse) => format!(
                            "{} {} tamamlandı; kasaba güvenliği güçlendi.",
                            capitalize_first(&site.region_label),
                            site.kind_label
                        ),
                        Some(BuildingKind::Carpentry) => format!(
                            "{} marangozhane tamamlandı; yapı işleri hızlandı.",
                            capitalize_first(&site.region_label)
                        ),
                        _ => format!(
                            "{} {} tamamlandı.",
                            capitalize_first(&site.region_label),
                            site.kind_label
                        ),
                    };
                    self.chronicle.record(self.day, note);
                    if let Some(id) = site.initiator.and_then(|id| self.index(id)) {
                        self.people[id].needs.status =
                            (self.people[id].needs.status + 0.14).min(1.0);
                        self.people[id].needs.meaning =
                            (self.people[id].needs.meaning + 0.12).min(1.0);
                        self.people[id].law.push_construction(format!(
                            "{}. gün: {} tamamlandı",
                            self.day + 1,
                            site.kind_label
                        ));
                    }
                }
            }
            ConstructionTarget::Wall(ring) => {
                let occupied: Vec<Tile> = self.people.iter().map(|p| p.tile).collect();
                if site.wall_applied < ring.len() {
                    self.map.apply_wall_segment(&ring[site.wall_applied..], &occupied);
                }
                self.laws.stats.public_buildings += 1;
                self.chronicle.record(
                    self.day,
                    "Kasaba suru ve giriş kapıları tamamlandı; mahallelerde güvenlik duygusu yükseldi.",
                );
                for p in &mut self.people {
                    p.needs.safety = (p.needs.safety + 0.12).min(1.0);
                }
            }
            ConstructionTarget::Upgrade {
                home,
                level,
                imece,
                target_building_id,
            } => {
                if home < self.homes.len() && self.homes[home].members > 0 {
                    let current_bid = self.homes[home]
                        .residence
                        .and_then(|r| r.building_id())
                        .unwrap_or(self.homes[home].building_id);
                    if target_building_id.is_some_and(|tbid| tbid != current_bid) {
                        return;
                    }
                    self.homes[home].house_level = self.homes[home].house_level.max(level);
                    self.homes[home].sync_capacity_from_level();
                    self.homes[home].house_neglect = 0;
                    self.laws.dwelling_stats.upgrades += 1;
                    if imece {
                        self.laws.dwelling_stats.imece += 1;
                    }
                    let actors: Vec<u32> = site.initiator.into_iter().collect();
                    let who = site
                        .initiator
                        .map_or_else(|| "Bir hanenin".to_owned(), |id| format!("{} hanesinin", self.name(id)));
                    self.chronicle.record_actors(
                        self.day,
                        actors,
                        format_args!(
                            "{who} evi {} oldu ({}).",
                            crate::sim::laws::dwelling::LEVEL_NAMES[usize::from(level.clamp(1, 6)) - 1],
                            if imece { "komşular imeceyle yaptı" } else { "ustalar yaptı" }
                        ),
                    );
                }
            }
            ConstructionTarget::Field { home, tiles } => {
                let fid = self.map.commit_field_plot(tiles.clone());
                let target_home = if home < self.homes.len() && self.homes[home].field_id.is_none()
                {
                    Some(home)
                } else {
                    self.homes
                        .iter()
                        .position(|h| h.members > 0 && h.field_id.is_none())
                };
                if let Some(th) = target_home {
                    self.homes[th].field_id = Some(fid);
                }
                self.register_completed_field_plot(fid, &tiles, target_home);
                self.laws.stats.fields_cleared += 1;
                if self.laws.stats.fields_cleared <= 4 || self.laws.stats.fields_cleared % 4 == 0 {
                    self.chronicle.record(
                        self.day,
                        format_args!(
                            "{} yeni tarla temizlenip sürüldü, ekime hazırlandı.",
                            capitalize_first(&site.region_label)
                        ),
                    );
                }
            }
        }
    }

    /// Tamamlanan yeni eve başlatan kişiyi (ve varsa eşini / küçük çocuklarını) taşır.
    fn move_in_new_house(&mut self, new_home: usize, site: &ConstructionSite) {
        let Some(init_id) = site.initiator else {
            return;
        };
        let Some(init_idx) = self.index(init_id) else {
            return;
        };
        let old_home = self.people[init_idx].home;
        let mut movers_ids = vec![init_id];
        let partner_id = self.people[init_idx].spouse.or(site.partner);
        let mut married_pair = false;

        if let Some(pid) = partner_id {
            if let Some(pi) = self.index(pid) {
                let mutual_bond = self.people[init_idx].law.courting.is_some_and(|(c, _)| c == pid)
                    || self.people[pi].law.courting.is_some_and(|(c, _)| c == init_id)
                    || site.partner == Some(pid);
                if self.people[init_idx].spouse == Some(pid) {
                    movers_ids.push(pid);
                    married_pair = true;
                } else if self.people[init_idx].spouse.is_none()
                    && self.people[pi].spouse.is_none()
                    && mutual_bond
                    && !self.isolated(&self.people[init_idx])
                    && !self.isolated(&self.people[pi])
                    && !self.people[init_idx].law.is_estranged(pid)
                    && !self.close_kin(&self.people[init_idx], &self.people[pi])
                {
                    // Yeni ev tamamlanınca nişanlı/flört eden çift birlikte taşınır ve evlenir.
                    for idx in [init_idx, pi] {
                        if self.people[idx].sex == Sex::Female
                            && !self.people[idx].law.ever_married
                            && self.people[idx].parents.is_some()
                        {
                            self.laws.demography.first_marriage_female_age_sum +=
                                f64::from(self.people[idx].age());
                            self.laws.demography.first_marriage_female_count += 1;
                        }
                        self.people[idx].law.ever_married = true;
                    }
                    self.people[init_idx].spouse = Some(pid);
                    self.people[pi].spouse = Some(init_id);
                    self.people[init_idx].law.courting = None;
                    self.people[pi].law.courting = None;
                    self.people[init_idx].remember(self.day, pid, Interaction::Marriage, 0.27);
                    self.people[pi].remember(self.day, init_id, Interaction::Marriage, 0.27);
                    movers_ids.push(pid);
                    married_pair = true;
                }
            }
        }
        // Çiftin aynı evdeki küçük çocukları da yeni eve taşınır.
        let child_ids: Vec<u32> = self.people[init_idx]
            .children
            .iter()
            .copied()
            .filter(|&cid| {
                self.index(cid).is_some_and(|ci| {
                    self.people[ci].home == old_home
                        && self.people[ci].age() < 16.0
                        && self.people[ci].spouse.is_none()
                })
            })
            .collect();
        movers_ids.extend(child_ids);

        // Köken haneden başlangıç payı (çeyiz + temel erzak; para korunumlu).
        // O11/SF10: Yeni evin taban alanı (m²) sponsorun varlığıyla orantılı doğar (kulübeden konağa).
        let sponsor_wealth = (self.homes[old_home].coins + self.people[init_idx].coins) as f32 / 100.0;
        let area_noise = ((crate::sim::spots::spot_hash(self.seed(), init_id, self.day, 0xE7A1) & 0xFF) as f32
            / 255.0)
            * 0.35
            + 0.85;
        self.homes[new_home].floor_area_sqm =
            ((16.0 + (sponsor_wealth / 12.0).powf(1.30)) * area_noise).clamp(15.0, 260.0);
        self.inherit_house_bot(old_home, new_home);
        let new_door = self.home_door(new_home);
        for &mid in &movers_ids {
            if let Some(mi) = self.index(mid) {
                let prev_h = self.people[mi].home;
                if prev_h != new_home {
                    let denom = self.homes[prev_h].members.max(1) as u64 * 2;
                    let share_coins = self.homes[prev_h].coins / denom;
                    self.homes[prev_h].coins -= share_coins;
                    self.homes[new_home].coins += share_coins;
                    let want_grain = (self.homes[prev_h].stock[Good::Grain]
                        / self.homes[prev_h].members.max(1) as f32)
                        .min(16.0);
                    let grain = self.homes[prev_h].stock.take(Good::Grain, want_grain);
                    let wood = self.homes[prev_h].stock.take(Good::Wood, 2.5);
                    self.homes[new_home].stock[Good::Grain] += grain;
                    self.homes[new_home].stock[Good::Wood] += wood;
                    self.people[mi].home = new_home;
                    self.people[mi].household = new_home as u32;
                    if self.people[mi].going.is_none() {
                        self.people[mi].tile = new_door;
                    }
                    self.people[mi].needs.belonging =
                        (self.people[mi].needs.belonging + 0.24).min(1.0);
                    self.people[mi].needs.hygiene =
                        (self.people[mi].needs.hygiene + 0.14).min(1.0);
                    self.people[mi].needs.status = (self.people[mi].needs.status + 0.10).min(1.0);
                    self.people[mi].remember(self.day, init_id, Interaction::Construction, 0.0);
                    self.people[mi].law.push_construction(format!(
                        "{}. gün: {} yeni eve taşındı",
                        self.day + 1,
                        site.region_label
                    ));
                }
            }
        }
        self.recount();

        let init_name = self.name(init_id).to_owned();
        if married_pair {
            if let Some(pid) = partner_id {
                let pname = self.name(pid).to_owned();
                self.chronicle.record_actors(
                    self.day,
                    vec![init_id, pid],
                    format_args!(
                        "{} yeni ev tamamlandı; {init_name} ile {pname} yeni yuvalarına taşındı.",
                        capitalize_first(&site.region_label)
                    ),
                );
                return;
            }
        }
        self.chronicle.record_actors(
            self.day,
            vec![init_id],
            format_args!(
                "{} yeni ev tamamlandı; {init_name} yeni yuvasına taşındı.",
                capitalize_first(&site.region_label)
            ),
        );
    }

    /// Yeni bir hane kaydı ekler ve tüm paralel hane vektörlerini (bot, sayaçlar) genişletir.
    pub(crate) fn add_household(&mut self, building_id: usize, field_id: Option<usize>) -> usize {
        let idx = self.homes.len();
        let mut h = Household::with_building(building_id, field_id);
        h.house_id = self.next_fresh_house_id();
        h.inheritance_norm = self.laws.switches.inheritance_norm;
        self.homes.push(h);
        self.bot_of_home.push(0);
        self.bot_errors.push(0);
        self.laws.push_home_counters();
        idx
    }
}

fn capitalize_first(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
    }
}

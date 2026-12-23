//! Dakika saati, gündelik kararlar ve demografi.
use crate::{
    bot::{consult, BotCtx, DecisionKind, HouseMem, SharedBot, TownPublic},
    chronicle::Chronicle,
    construction::ConstructionSite,
    economy::{Economy, Good, Household, Stock},
    map::{Tile, TownMap, INITIAL_HOMES},
    path::Paths,
    person::{Interaction, Job, Journey, Person, Personality, SURNAMES},
    rng::Rng,
    *,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub(crate) mod causal;
pub(crate) mod config;
pub(crate) mod demography;
pub(crate) mod inequality;
mod inspect;
mod inspect_place;
mod landscape;
mod metrics;
mod craft;
pub(crate) mod laws;
mod personality;
pub(crate) mod spots;
mod why;
mod ledger;
pub mod records;
pub mod archive;
pub use why::WhyLine;
pub use ledger::{FamilyLedger, LedgerEvent, WealthSplit};
pub use causal::{CausalFactor, CausalKind, DecisionTrace};
pub use config::{InheritanceNorm, LawSwitches, MasterSelectionRule};
pub use craft::{CraftId, CraftMetrics};
pub use demography::{DemographicMetrics, DemographyProcess};
pub use inequality::InequalityAudit;
pub use inspect::PersonLawSnapshot;
pub use inspect_place::PlaceInfo;
pub(crate) use laws::Laws;
pub(crate) use laws::PersonalLaw;
pub use laws::{
    Behavior, BehaviorMix, CultureMetrics, DebtDetail, FamilyLink, LivestockStats, PersonDetail, TownStats,
    TrustDetail,
};
pub use personality::{plasticity, PersonalityShock};

/// Kayıt/checkpoint biçim sürümü (Faz Z: zanaat defteri ve vadeli işler).
pub const SIM_FORMAT_VERSION: u32 = 5;
const FOUNDING_HOMES: usize = 16;
const WEEK: u64 = 7;
const JOB_NAMES: [&str; 8] = [
    "tarla",
    "odun",
    "balık",
    "ocak",
    "değirmen",
    "fırın",
    "demirci",
    "dinlenme",
];

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct Events {
    pub births: u64,
    pub deaths: u64,
    pub arrivals: u64,
    pub departures: u64,
}
#[derive(Clone, Debug)]
pub struct Stats {
    pub year: u64,
    pub population: usize,
    pub events: Events,
    pub mean_wealth: f64,
    pub gini: f64,
    pub mean_trust: f64,
    pub forest: f32,
    pub fish: f32,
    pub bread_price: f32,
    pub genome: [f64; 12],
    pub work_days: u64,
    pub trades: u64,
    pub output: [f64; 7],
    pub winter_hunger: f64,
    pub other_hunger: f64,
    pub money_cents: u64,
    pub personality_std: f64,
    pub genome_personality_diff: f64,
    pub spouse_convergence: f64,
    pub mean_friends: f64,
    /// `[saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen]` ortalamaları.
    pub mean_needs: [f64; 6],
    /// Parça 4 üretim çıktıları: `[süt, yün, et, giysi, çömlek, kurutulmuş_et, tuz]`.
    pub ext_output: [f64; 7],
    pub livestock: f32,
    pub external_coins: u64,
    pub household_gini: f64,
    pub adult_gini: f64,
    pub top10_share: f64,
    pub top10_household_share: f64,
    pub wealth_mobility: f64,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Burial {
    pub person: u32,
    pub name: String,
    pub day: u64,
    pub graveyard: u32,
    pub cause: String,
}

#[derive(Serialize, Deserialize)]
pub struct Sim {
    #[serde(default = "current_sim_format")]
    format_version: u32,
    seed: u64,
    pub(crate) tick: u64,
    minute: u32,
    pub(crate) day: u64,
    pub(crate) season: u32,
    next_id: u32,
    pub(crate) map: TownMap,
    pub(crate) paths: Paths,
    pub(crate) people: Vec<Person>,
    pub(crate) homes: Vec<Household>,
    pub(crate) market: Tile,
    tavern: Tile,
    #[serde(default)]
    temple: Tile,
    graveyard: u32,
    #[serde(default)]
    graveyard_tile: Tile,
    jail: Tile,
    pub(crate) laws: Laws,
    pub(crate) treasury: u64,
    /// Dış dünya / kervan kasası: toplam para = iç + dış bit-bit korunur.
    #[serde(default = "initial_external_coins")]
    pub(crate) external_coins: u64,
    /// Yönetimle gelen ve hazır listede olmayan soyadları; dizin `SURNAMES.len()`'den başlar.
    #[serde(default)]
    pub(crate) custom_surnames: Vec<String>,
    pub(crate) events: Events,
    burials: Vec<Burial>,
    #[serde(default)]
    pedigree: BTreeMap<u32, [u32; 2]>,
    pub(crate) economy: Economy,
    pub(crate) chronicle: Chronicle,
    weather: Weather,
    /// Yönetim panelinden zorlanan hava (bitiş gününe kadar doğal iklimi ezer).
    #[serde(default)]
    pub(crate) natural_anomaly: Option<f32>,
    /// Yönetim panelinden zorlanan hava (bitiş gününe kadar doğal iklimi ezer).
    #[serde(default)]
    pub(crate) admin_weather: Option<crate::admin::WeatherOverride>,
    climate: Rng,
    migration: Rng,
    /// Dış bölgenin durumu ve kasabanın dışarıdaki ünü (göç çekimi yasası).
    #[serde(default)]
    pub(crate) region: laws::attraction::Region,
    /// Dış dünya teması yükü: göçle gelen aileler taşır, günlük söner (salgın girişi yasası).
    #[serde(default)]
    pub(crate) outside_contact: f32,
    pub(crate) movers: Vec<usize>,
    forest_thin: bool,
    fish_thin: bool,
    /// Etkin şantiyeler (ev, kamu yapısı, sur, yeni tarla).
    #[serde(default)]
    pub(crate) constructions: Vec<ConstructionSite>,
    #[serde(default = "first_construction_id")]
    pub(crate) next_construction_id: u32,
    /// Hane → bot kimliği (0 = yerleşik sıradan kasabalı).
    #[serde(default)]
    pub(crate) bot_of_home: Vec<u32>,
    /// Bot kimliği → görünen ad (raporlar için serileşir).
    #[serde(default)]
    bot_names: BTreeMap<u32, String>,
    /// Hane başına bot hata sayacı (tuzak / yakıt aşımı).
    #[serde(default)]
    pub(crate) bot_errors: Vec<u64>,
    /// Çalışan bot kayıtları (checkpoint'e yazılmaz, yeniden kaydedilir).
    #[serde(skip, default = "no_bots")]
    bots: BTreeMap<u32, SharedBot>,
    #[serde(skip, default = "no_bot_seq")]
    next_bot: u32,
    /// Oyuncu modu durumu (sahiplenilen kişi, kalıcı tutumlar, girdi günlüğü, bekleyen soru).
    #[serde(default)]
    pub(crate) player: crate::player::PlayerState,
    /// Faz M: mülkiyet, parsel sicili, kira/yarıcılık, ipotek, baraka ve piyasa defteri.
    #[serde(default)]
    pub(crate) property: crate::property::PropertyRegistry,
    /// Faz 2: güç, korku/saygı, haraç/koruma, himaye, sınırlı kan davası/sulh ve soy kolu itibarı.
    #[serde(default)]
    pub(crate) power: crate::power::PowerState,
    #[serde(default)]
    craft: craft::CraftState,
    /// Gurbet yasası: ayrılanların kasabada kalan parası, havalesi ve mirası.
    #[serde(default)]
    pub(crate) diaspora: laws::diaspora::Diaspora,
    /// Hayvancılık: tek tek hayvanlar, barınaklar ve mera.
    #[serde(default)]
    pub(crate) livestock: laws::livestock::Livestock,
    /// Yıllık kişi kayıt defteri (dönem sıralamaları için; yalnız ölçüm).
    #[serde(default)]
    pub(crate) records: records::RecordBook,
}

fn current_sim_format() -> u32 {
    SIM_FORMAT_VERSION
}
fn first_construction_id() -> u32 {
    1
}
fn initial_external_coins() -> u64 {
    200_000
}
fn no_bots() -> BTreeMap<u32, SharedBot> {
    BTreeMap::new()
}
fn no_bot_seq() -> u32 {
    1
}

impl Sim {
    pub fn new(seed: u64) -> Self {
        Self::new_with_switches(seed, LawSwitches::default())
    }

    pub fn new_with_switches(seed: u64, switches: LawSwitches) -> Self {
        let map = TownMap::new(seed);
        let site = |b| map.door(map.building_index(b).unwrap());
        let (market, tavern, temple, graveyard, graveyard_tile) = (
            site(BuildingKind::Market),
            site(BuildingKind::Tavern),
            site(BuildingKind::Temple),
            map.building_index(BuildingKind::Graveyard).unwrap() as u32,
            site(BuildingKind::Graveyard),
        );
        let jail = site(BuildingKind::Jail);
        let homes: Vec<Household> = (0..INITIAL_HOMES)
            .map(|i| Household::with_building(i, Some(i)))
            .collect();
        let mut laws = Laws::for_homes(INITIAL_HOMES);
        laws.switches = switches;
        let mut sim = Self {
            format_version: SIM_FORMAT_VERSION,
            seed,
            tick: 0,
            minute: 0,
            day: 0,
            season: 0,
            next_id: 0,
            map,
            paths: Paths::default(),
            people: vec![],
            homes,
            market,
            tavern,
            temple,
            graveyard,
            graveyard_tile,
            jail,
            laws,
            treasury: 140_000,
            external_coins: initial_external_coins(),
            custom_surnames: Vec::new(),
            events: Events::default(),
            burials: vec![],
            pedigree: BTreeMap::new(),
            economy: Economy::default(),
            chronicle: Chronicle::default(),
            weather: Weather::Cloudy,
            natural_anomaly: None,
            admin_weather: None,
            climate: Rng::stream(seed, 2),
            migration: Rng::stream(seed, 3),
            region: laws::attraction::Region::default(),
            outside_contact: 0.,
            movers: vec![],
            forest_thin: false,
            fish_thin: false,
            constructions: vec![],
            next_construction_id: 1,
            bot_of_home: vec![0; INITIAL_HOMES],
            bot_names: BTreeMap::new(),
            bot_errors: vec![0; INITIAL_HOMES],
            bots: BTreeMap::new(),
            next_bot: 1,
            player: crate::player::PlayerState::default(),
            property: crate::property::PropertyRegistry::default(),
            power: crate::power::PowerState::default(),
            craft: craft::CraftState::default(),
            diaspora: laws::diaspora::Diaspora::default(),
            livestock: laws::livestock::Livestock::default(),
            records: records::RecordBook::default(),
        };
        for h in 0..FOUNDING_HOMES {
            sim.family(h, if h % 4 == 0 { 5 } else { 4 });
            sim.homes[h].coins = 26_000 + sim.migration.index(5001) as u64;
            sim.homes[h].residence_norm = (sim.migration.unit() - 0.5) * 0.90;
            // O11/SF10: Kurucu evlerde sağa çarpık sanayi öncesi taban alanı dağılımı (18–160 m²).
            let u = sim.migration.unit();
            sim.homes[h].floor_area_sqm = (18.0 + 145.0 * u.powf(2.4)).clamp(16.0, 220.0);
            for p in sim.people.iter_mut().rev().take_while(|p| p.home == h) {
                p.coins = 1500 + u64::from(p.age_days) * 2;
            }
        }
        // Boş kurucu ev parsellerine de doğal taban alanı çeşitliliği ver.
        for h in FOUNDING_HOMES..sim.homes.len() {
            let u = sim.migration.unit();
            sim.homes[h].floor_area_sqm = (18.0 + 130.0 * u.powf(2.3)).clamp(16.0, 200.0);
        }
        sim.ensure_property_initialized();
        sim.ensure_power_initialized();
        sim.update_pasture_capacity();
        sim.refresh_growth();
        sim
    }

    /// Yönetim panelinden gelen tek komutu uygular ve insan-okur sonuç döner.
    pub fn admin_apply(&mut self, cmd: &crate::admin::AdminCommand) -> Result<String, String> {
        cmd.validate()?;
        match cmd {
            crate::admin::AdminCommand::Weather {
                weather,
                temperature,
                days,
            } => {
                match weather {
                    Some(weather) => {
                        self.weather = *weather;
                        if *days > 0 {
                            // Admin sıcaklığı, mevsimsel iklim anomaliine bakımı üzerinden
                            // mevcut ısı/kurak mekanizmalarıyla toprak su stresini etkiler.
                            // Pozitif → avutuzalma riski artar, negatif → kış dondurma artar.
                            let anomaly_shift =
                                crate::admin::temperature_anomaly(*temperature, self.season);
                            self.admin_weather = Some(crate::admin::WeatherOverride {
                                weather: *weather,
                                temperature: *temperature,
                                until_day: self.day + u64::from(*days),
                                anomaly: (self.economy.season_anomaly + anomaly_shift).clamp(-2.4, 2.4),
                            });
                        } else {
                            self.admin_weather = None;
                        }
                        let normal = crate::admin::seasonal_normal_c(self.season);
                        Ok(format!(
                            "Hava {weather:?} olarak zorlandı ({temperature}°C, mevsim normali {normal:.0}°C, {days} gün)."
                        ))
                    }
                    None => {
                        self.admin_weather = None;
                        Ok("Hava zorlaması kaldırıldı; doğal iklim sürüyor.".to_owned())
                    }
                }
            }
            crate::admin::AdminCommand::Immigrate {
                household_name,
                wealth_cents,
                members,
            } => {
                // 1. Hane adını normalize et ve doğrula
                let household_name = household_name.trim();
                if household_name.is_empty() {
                    return Err("hane adı boş olamaz".to_owned());
                }
                if household_name.chars().count() > 80 {
                    return Err("hane adı en fazla 80 karakter".to_owned());
                }

                // 2. Servet kontrolü: dış fonlardan yeterli mi? (tek sefer çıkar)
                if *wealth_cents > self.external_coins {
                    return Err("yetersiz dış fon; göç için yeterli akçe yok.".to_owned());
                }

                // 3. Yeterli kapasiteli ve vacant hane bulun
                let home = (0..self.homes.len())
                    .find(|h| self.is_available_for_new_home(*h) && self.homes[*h].capacity >= members.len())
                    .ok_or_else(|| "Uygun boş hane yok; göçmenler yerleştirilemedi.".to_owned())?;

                // 4. Aile yapısını belirle: yetişkinler ve çocuklar var mı?
                let adult_threshold: u32 = 18;
                let adults: Vec<usize> = members
                    .iter()
                    .enumerate()
                    .filter(|(_, m)| m.age >= adult_threshold)
                    .map(|(i, _)| i)
                    .collect();
                let children: Vec<usize> = members
                    .iter()
                    .enumerate()
                    .filter(|(_, m)| m.age < adult_threshold)
                    .map(|(i, _)| i)
                    .collect();

                // 5. Child-only household reddedilemez (en az bir yetişkin gerekli)
                if adults.is_empty() && !children.is_empty() {
                    return Err("child-only household is invalid; at least one adult required".to_owned());
                }

                // 6. Soyadı: hazır listede varsa o, yoksa hane adı yeni bir soyad olur
                // (ör. "Deha" → "Deha hanesi"; çocuklar da bu soyadla doğar).
                let surname = match crate::person::SURNAMES.iter().position(|s| household_name.contains(s)) {
                    Some(i) => i,
                    None => {
                        let given = household_name
                            .trim_end_matches(" hanesi")
                            .trim_end_matches(" Hanesi")
                            .trim()
                            .to_owned();
                        let pos = match self.custom_surnames.iter().position(|s| *s == given) {
                            Some(pos) => pos,
                            None => {
                                self.custom_surnames.push(given);
                                self.custom_surnames.len() - 1
                            }
                        };
                        crate::person::SURNAMES.len() + pos
                    }
                };

                // 7. Lineage ID tahsis
                let lineage = self.power.alloc_lineage_id(surname);

                // 8. Deterministik personlar oluştur ve IDs topla
                let first_new = self.people.len();
                let mut ids = Vec::with_capacity(members.len());

                for member in members.iter() {
                    let mut p = self.person(home, member.sex, member.age, surname);
                    p.name = member.name.trim().to_owned();
                    // Sağlanan genomu kullan veya rastgele üret (endogenous migration akışı)
                    let genome = member.genome.unwrap_or_else(|| crate::person::Genome::random(&mut self.migration));
                    p.genome = genome;
                    p.personality = crate::person::Personality::from_genome(genome);
                    p.lineage_id = lineage;
                    ids.push(p.id);
                    self.people.push(p);
                }

                let mother = adults.iter().copied().find(|&i| members[i].sex == Sex::Female);
                let father = adults.iter().copied().find(|&i| members[i].sex == Sex::Male);
                if let (Some(mi), Some(fi)) = (mother, father) {
                    let parent_ids = [ids[mi], ids[fi]];
                    for &ci in &children {
                        let minimum = members[ci].age.saturating_add(15);
                        if members[mi].age >= minimum && members[fi].age >= minimum {
                            self.people[first_new + ci].parents = Some(parent_ids);
                            self.pedigree.insert(ids[ci], parent_ids);
                            self.people[first_new + mi].children.push(ids[ci]);
                            self.people[first_new + fi].children.push(ids[ci]);
                        }
                    }
                }

                // 10. Haneyi güncelle: üyeler ve servet (servet externan bir kez çıkar)
                self.homes[home].members = members.len();
                self.external_coins -= wealth_cents;
                self.homes[home].coins += wealth_cents;
                // Mir-i house tenure: doğal aile gibi miras/kira kaydı
                self.assign_miri_house_tenure(home);

                // 11. Events ve chronicle
                self.events.arrivals += members.len() as u64;
                self.chronicle.record(
                    self.day,
                    format_args!(
                        "{household_name} hanesi {} kişiyle kasabaya yerleşti.",
                        members.len()
                    ),
                );
                Ok(format!(
                    "{household_name} hanesi {} kişiyle yerleştirildi (hane #{}, {} kuruş).",
                    members.len(),
                    home + 1,
                    wealth_cents
                ))
            }
        }
    }

    pub fn law_switches(&self) -> LawSwitches {
        self.laws.switches
    }

    pub fn set_law_switches(&mut self, switches: LawSwitches) {
        self.laws.switches = switches;
    }

    pub fn format_version(&self) -> u32 {
        self.format_version
    }
    pub fn home_count(&self) -> usize {
        self.homes.len()
    }
    pub fn constructions(&self) -> &[ConstructionSite] {
        &self.constructions
    }
    pub(crate) fn home_door(&self, home: usize) -> Tile {
        match self.homes.get(home).and_then(|h| h.residence) {
            Some(crate::property::Residence::Outdoors { sleep_tile }) => sleep_tile,
            Some(res) => res
                .building_id()
                .filter(|&bid| bid < self.map.buildings.len() && self.map.buildings[bid].w > 0)
                .map(|bid| self.map.door(bid))
                .unwrap_or(self.market),
            None => self.map.door(self.homes[home].building_id),
        }
    }
    pub(crate) fn home_field(&self, home: usize) -> Option<&[Tile]> {
        self.homes[home]
            .field_id
            .and_then(|fid| self.map.fields.get(fid))
            .map(Vec::as_slice)
    }
    /// En yakın tamamlanmış (`construction >= 4`) işyeri kapısı.
    pub(crate) fn nearest_workplace(&self, from: Tile, kind: BuildingKind) -> Option<Tile> {
        self.map.nearest_completed_door(from, kind)
    }

    /// Haneye bot kaydet; hane hafızası sıfırlanır, ayarlar botun
    /// bildirdiği varsayılanlardan başlar.
    pub fn register_bot(&mut self, home: usize, bot: SharedBot) {
        let id = self.next_bot.max(1);
        self.next_bot = id + 1;
        let n = bot.param_count().min(crate::bot::MAX_PARAMS as u8);
        self.homes[home].bot_params = bot.default_params();
        self.homes[home].bot_nparams = n;
        self.homes[home].bot_mem = HouseMem::default();
        self.bot_names.insert(id, bot.name().to_owned());
        self.bots.insert(id, bot);
        self.bot_of_home[home] = id;
    }

    /// Hanenin bot adı (yoksa `None`).
    pub fn bot_of_home(&self, home: usize) -> Option<String> {
        let id = *self.bot_of_home.get(home)?;
        if id == 0 {
            return None;
        }
        self.bot_names.get(&id).cloned()
    }

    /// Haneye atanmış bot kimliği (yoksa `None`).
    pub fn home_bot_id(&self, home: usize) -> Option<u32> {
        let id = *self.bot_of_home.get(home)?;
        (id != 0).then_some(id)
    }

    /// Hanenin bot hata sayacı (tuzak / yakıt aşımı ile varsayılana dönüş).
    pub fn bot_errors(&self, home: usize) -> u64 {
        self.bot_errors[home]
    }

    fn town_public(&self) -> TownPublic {
        self.laws.town_public()
    }

    /// Yeni hane kuran çocuk, köken hanenin botunu ayarlarıyla devralır.
    /// Ayarlarda aralık %5'i kadar mutasyon olur.
    pub(crate) fn inherit_house_bot(&mut self, from: usize, to: usize) {
        if from == to || self.bot_of_home[to] != 0 || self.homes[to].members > 0 {
            return;
        }
        let id = self.bot_of_home[from];
        if id == 0 {
            return;
        }
        self.bot_of_home[to] = id;
        let n = self.homes[from].bot_nparams;
        let parent = self.homes[from].bot_params;
        let mut rng = Rng::stream(self.seed, 0xB07 ^ ((to as u64) << 32) ^ self.day);
        let mut params = parent;
        for i in 0..n as usize {
            params[i] = (parent[i] + (rng.unit() - 0.5) * 0.1).clamp(0., 1.);
        }
        self.homes[to].bot_params = params;
        self.homes[to].bot_nparams = n;
        self.homes[to].bot_mem = self.homes[from].bot_mem;
    }

    /// Turnuva raporu için hane özeti: üye, toplam akçe, itibar, yaşayan torun.
    pub fn home_summary(&self, home: usize) -> crate::bot::HomeSummary {
        let mut coins = self.homes[home].coins;
        let mut rep = 0.;
        let mut n = 0;
        let mut descendants = 0;
        for p in &self.people {
            if p.home != home {
                continue;
            }
            coins += p.coins;
            rep += p.law.reputation();
            n += 1;
            descendants += usize::from(p.parents.is_some());
        }
        crate::bot::HomeSummary {
            members: self.homes[home].members,
            coins_cents: coins,
            reputation: if n > 0 { rep / n as f32 } else { 0. },
            descendants,
        }
    }

    /// Hane başına oyun-teorisi sayaçları (turnuva raporu için).
    pub fn home_counters(&self, home: usize) -> crate::bot::HomeCounters {
        let l = &self.laws;
        crate::bot::HomeCounters {
            cheats: l.home_cheat[home],
            caught_cheats: l.home_caught[home],
            thefts: l.home_theft[home],
            caught_thefts: l.home_caught_theft[home],
            gifts: l.home_gift[home],
            defaults: l.home_default[home],
            jail_terms: l.home_jail[home],
        }
    }
    /// Dış dünya kasası (kuruş): göçmen servetinin ve kervan ticaretinin kaynağı.
    pub fn external_coins(&self) -> u64 {
        self.external_coins
    }
    /// Soyadı metni: hazır liste ya da yönetimle eklenen özel soyad.
    pub fn surname_text(&self, idx: usize) -> &str {
        SURNAMES
            .get(idx)
            .copied()
            .or_else(|| self.custom_surnames.get(idx.wrapping_sub(SURNAMES.len())).map(String::as_str))
            .unwrap_or("Bilinmeyen")
    }
    pub fn people(&self) -> &[Person] {
        &self.people
    }
    pub fn burials(&self) -> &[Burial] {
        &self.burials
    }
    pub fn chronicle_tail(&self, n: usize) -> Vec<String> {
        self.chronicle.tail(n)
    }
    pub fn chronicle_entries_tail(&self, n: usize) -> Vec<crate::chronicle::ChronicleEntry> {
        self.chronicle.entries_tail(n)
    }
    /// Kroniğin kalıcı dönüm noktalarından hikâye yayları (bkz. `story::sift_events`).
    pub fn stories(&self, since_day: u64) -> Vec<crate::story::Story> {
        let events: Vec<ChronicleEvent> = self.chronicle.events().cloned().collect();
        crate::story::sift_events(&events, since_day, self.day, &|id| self.name(id).to_owned())
    }
    /// Son 256 kaydın yapılı biçimi; dış arşiv yazarı için kayıt sırasındadır.
    pub fn chronicle_events_tail(&self, n: usize) -> Vec<ChronicleEvent> {
        self.chronicle.events_tail(n)
    }

    /// Tutulan dönüm noktaları + sıcak kuyruk. Eski kayda kimlik uydurulmaz.
    pub fn chronicle_events(&self) -> impl DoubleEndedIterator<Item = &ChronicleEvent> {
        self.chronicle.events()
    }

    pub fn chronicle_count(&self) -> u64 {
        self.chronicle.count()
    }

    /// Aktörlerin yaşayan soy kimlikleri (yapısal kayıt için; taşınmış/ölmüş
    /// kimlikler sessizce elenir, 0 yazılmaz).
    pub fn actor_lineages(&self, actors: &[u32]) -> Vec<u32> {
        let mut out: Vec<u32> = actors
            .iter()
            .filter_map(|&id| self.index(id).map(|i| self.people[i].lineage_id))
            .filter(|&lid| lid != 0)
            .collect();
        out.sort_unstable();
        out.dedup();
        out
    }

    /// Yapısal kronik kaydı (06,08): tür + soy/hane/tapu kimliği + karar izi.
    /// `kind` verilmezse metinden kestirilir ama kimlikler yine yazılır.
    #[allow(clippy::too_many_arguments)]
    pub fn record_structured(
        &mut self,
        day: u64,
        actors: Vec<u32>,
        event: impl std::fmt::Display,
        kind: Option<crate::chronicle::EventKind>,
        house_id: Option<u32>,
        plot_id: Option<u32>,
        reason: Option<String>,
        decision: Option<crate::DecisionTrace>,
    ) {
        let lineage_ids = self.actor_lineages(&actors);
        self.chronicle.append(
            day, actors, event, kind, lineage_ids, house_id, plot_id, reason, decision,
        );
    }

    /// Arşiv doluluğu + yıllık kapsam (09): üst katman bunu arayüze yazar.
    pub fn archive_status(&self) -> (usize, usize, u64, std::collections::BTreeMap<u32, usize>) {
        let (hot, archive, total) = self.chronicle.retention();
        let years = self
            .chronicle
            .years()
            .into_iter()
            .map(|(y, rows)| (y, rows.len()))
            .collect();
        (hot, archive, total, years)
    }

    /// Aile serveti kalemleri (07): cep, hane, tapu hakları ayrı.
    pub fn family_wealth(&self, lineage_id: u32) -> WealthSplit {
        self.family_ledger(lineage_id).wealth
    }

    /// Kapalı devre toplamı: iç ve dış nakit ile tüm emanetler.
    pub fn total_money_cents(&self) -> u64 {
        self.treasury
            + self.external_coins
            + self.public_money()
            + self.people.iter().map(|p| p.coins).sum::<u64>()
            + self.homes.iter().map(|h| h.coins).sum::<u64>()
    }
    pub fn tick(&self) -> u64 {
        self.tick
    }
    pub fn seed(&self) -> u64 {
        self.seed
    }
    pub fn run_days(&mut self, n: u32) {
        for _ in 0..u64::from(n) * u64::from(TICKS_PER_DAY) {
            self.step();
        }
    }

    pub fn step(&mut self) {
        if self.player_before_step() {
            return;
        }
        let _player_scope = self.player_consult_scope();
        if !self.movers.is_empty() {
            self.walk(false);
            let boost = self.road_bonus();
            if boost > 0 && self.tick.is_multiple_of(16 - boost * 2) {
                self.walk(true);
            }
        }
        let scheduled = matches!(
            self.minute,
            359 | 360 | 720 | 750 | 905 | 930 | 1110 | 1220 | 1305 | 1325 | 1370 | 1385 | 1400
        ) || matches!(self.minute, 420 | 480 | 540 | 600 | 660 | 780 | 840);
        let before: Vec<(u32, Option<Tile>, Activity, bool)> = if scheduled {
            self.people
                .iter()
                .map(|p| (p.id, p.going.as_ref().map(|j| j.goal), p.activity, p.indoors))
                .collect()
        } else {
            Vec::new()
        };
        match self.minute {
            359 => self.open_day(),
            360 => self.morning(),
            720 => self.lunch(),
            750 => self.resume_work(),
            905 => self.finish_work(),
            930 => self.evening(false),
            1110 => {
                self.contacts(true);
                self.company(self.market, Activity::Trading);
                self.temple_service();
                self.resolve_protest_gathering();
                self.resolve_fights(self.market, false);
                self.trade();
                self.evening(true);
            }
            1220 => {
                self.contacts(false);
                self.company(self.tavern, Activity::Socializing);
                self.resolve_friendships();
                self.resolve_festival();
                self.resolve_protest_gathering();
                self.resolve_fights(self.tavern, false);
                self.temple_service();
                self.send_home();
            }
            1305 => self.early_sleepers(),
            1325 => self.plan_theft(),
            1370 => self.resolve_theft(),
            1385 => self.send_home(),
            1400 => self.night(),
            _ => {}
        }
        // İş sırasında 30-90 dakikada bir komşu iş karosuna geçiş + çocuk koşuşturması.
        if matches!(self.minute, 420 | 480 | 540 | 600 | 660 | 780 | 840) {
            self.drift_spots();
        }
        if scheduled {
            self.stagger_departures(&before);
        }
        self.tick += 1;
        self.minute += 1;
        if self.minute == TICKS_PER_DAY {
            self.minute = 0;
            self.day += 1;
            self.outside_contact *= 0.92;
            self.season =
                ((self.day % u64::from(DAYS_PER_YEAR)) / u64::from(DAYS_PER_SEASON)) as u32;
            if self.day.is_multiple_of(u64::from(DAYS_PER_SEASON)) {
                // Çan dağılımlı (3 uniform toplamı, z ∈ [-2.4, +2.4]) mevsimsel iklim anomalisi.
                let z = (self.climate.unit() + self.climate.unit() + self.climate.unit() - 1.5) * 1.6;
                self.economy.season_anomaly = z.clamp(-2.4, 2.4);
                if self.season == 1 && z >= 1.60 {
                    self.chronicle.record(
                        self.day,
                        "Kurak bir yaz bastırdı; tarlalar kavruldu, göl suyu çekilmeye başladı.",
                    );
                } else if self.season == 0 && z <= -1.60 {
                    self.chronicle.record(
                        self.day,
                        "Geç bahar donu ekili tarlaları vurdu; hasat daralacak gibi görünüyor.",
                    );
                } else if self.season == 3 && z <= -1.60 {
                    self.chronicle.record(
                        self.day,
                        "Olağanüstü sert bir kış çöktü; göl dondu, haneler ambar stoğuna kaldı.",
                    );
                }
            }
        }
        drop(_player_scope);
        self.player_after_step();
    }
    pub fn snapshot(&self) -> Snapshot {
        let mut buildings = self.map.buildings.clone();
        for h in self.homes.iter().filter(|h| h.members > 0 && !h.is_outdoors()) {
            let bid = h.residence.and_then(|r| r.building_id()).unwrap_or(h.building_id);
            if let Some(b) = buildings.get_mut(bid) {
                b.house_level = b.house_level.max(h.house_level);
            }
        }
        for p in &self.people {
            let h = &self.homes[p.home];
            if h.is_outdoors() {
                continue;
            }
            let bid = h
                .residence
                .and_then(|r| r.building_id())
                .unwrap_or(h.building_id);
            if bid < buildings.len()
                && buildings[bid].w > 0
                && p.tile == self.map.door(bid)
                && p.indoors
            {
                let b = &mut buildings[bid];
                b.lit |=
                    (self.minute >= 1080 || self.minute < 420) && p.activity != Activity::Sleeping;
                b.smoke |= self.season == 3 && h.warm;
                b.smoke |= p.activity == Activity::Eating;
            }
        }
        if (750..=905).contains(&self.minute)
            && self.people.iter().any(|p| {
                p.job == Job::Bake
                    && p.activity == Activity::Crafting
                    && self.homes[p.home].stock[Good::Wood] > 0.13
            })
        {
            for b in &mut buildings {
                if b.kind == BuildingKind::Bakery && b.construction >= 4 {
                    b.smoke = true;
                }
            }
        }
        let tavern = self.map.building_index(BuildingKind::Tavern).unwrap();
        buildings[tavern].lit = self.minute >= 1080
            && self
                .people
                .iter()
                .any(|p| p.activity == Activity::Socializing);
        if let Some(temple) = self.map.building_index(BuildingKind::Temple) {
            buildings[temple].lit = self.minute >= 1080
                && self.people.iter().any(|p| p.activity == Activity::Praying);
        }
        if self.light() && !(420..1080).contains(&self.minute) {
            let hall = self.map.building_index(BuildingKind::TownHall).unwrap();
            buildings[hall].lit = true;
        }
        // Yıkılan barakaları (`w == 0`) anlık görüntüden çıkar.
        buildings.retain(|b| b.w > 0 && b.h > 0);
        let land = self.land_condition_tiles();
        let mb = (self.economy.land.moisture.clamp(0., 1.) * 255.).round() as u8;
        Snapshot {
            tick: self.tick,
            width: self.map.width,
            height: self.map.height,
            ground: self.map.ground.clone(),
            growth: self.map.growth.clone(),
            buildings,
            people: self
                .people
                .iter()
                .map(|p| {
                    let h = &self.homes[p.home];
                    let mut view = p.view(
                        self.map.width,
                        h.coins as f32 / (100. * h.members.max(1) as f32),
                    );
                    view.residence = h.residence_kind();
                    self.show_laws(p, &mut view);
                    view
                })
                .collect(),
            weather: self.weather,
            chronicle_tail: self.chronicle.tail(40),
            animals: self.animal_views(),
            shelters: self.shelter_views(),
            town: crate::TownSignsView {
                narh: self
                    .laws
                    .narh
                    .iter()
                    .map(|n| (n.good.label().to_owned(), n.ceiling, n.price * crate::PRICE_TO_AKCE))
                    .collect(),
                pasture_rule: if self.livestock.stint {
                    1
                } else if self.livestock.grazing_fee > 0 {
                    2
                } else {
                    0
                },
                pasture_wear: (self.livestock.degradation * 100.).round().clamp(0., 100.) as u8,
            },
            ecology: {
                // Ekoloji kaynaklı toprak durumu: hasat olgunluğu (`growth`) ile karıştırılmaz.
                // Karo başına: orman örtüsü, tarla toprağı, mera aşınması (landscape.rs).
                crate::EcologyView {
                    health: land.clone(),
                    moisture: vec![mb; self.map.ground.len()],
                }
            },
            land_condition: land,
        }
    }
    pub fn stats(&self) -> Stats {
        let mut wealth = Vec::new();
        let mut genome = [0.; 12];
        let mut mean_needs = [0.; 6];
        let mut trust = 0.;
        let mut links = 0;
        for p in &self.people {
            let h = &self.homes[p.home];
            wealth.push((p.coins as f64 + h.coins as f64 / h.members.max(1) as f64) / 100.);
            for (sum, x) in genome.iter_mut().zip(p.genome.values()) {
                *sum += f64::from(x);
            }
            for (sum, x) in mean_needs.iter_mut().zip([
                p.needs.status,
                p.needs.belonging,
                p.needs.safety,
                p.needs.meaning,
                p.needs.fun,
                p.needs.hygiene,
            ]) {
                *sum += f64::from(x);
            }
            for x in p.trust.values() {
                trust += f64::from(*x);
                links += 1;
            }
        }
        let n = wealth.len().max(1) as f64;
        for x in &mut genome {
            *x /= n;
        }
        for x in &mut mean_needs {
            *x /= n;
        }
        let (personality_std, genome_personality_diff, spouse_convergence, mean_friends) =
            self.personality_metrics();
        wealth.sort_by(f64::total_cmp);
        let total: f64 = wealth.iter().sum();
        let weighted: f64 = wealth
            .iter()
            .enumerate()
            .map(|(i, w)| (2. * i as f64 + 1. - n) * w)
            .sum();
        let audit = self.inequality_audit();
        Stats {
            year: self.tick / TICKS_PER_YEAR,
            population: self.people.len(),
            events: self.events,
            mean_wealth: total / n,
            gini: if total > 0. {
                weighted / (n * total)
            } else {
                0.
            },
            mean_trust: trust / f64::from(links.max(1)),
            forest: self.economy.forest.level(),
            fish: self.economy.fish.level(),
            bread_price: self.economy.price[Good::Bread as usize],
            genome,
            work_days: self.economy.work_days,
            trades: self.economy.trades,
            output: self.economy.base_output_7(),
            winter_hunger: self.economy.winter_hunger / self.economy.winter_samples.max(1) as f64,
            other_hunger: self.economy.other_hunger / self.economy.other_samples.max(1) as f64,
            money_cents: self.total_money_cents(),
            personality_std,
            genome_personality_diff,
            spouse_convergence,
            mean_friends,
            mean_needs,
            ext_output: self.economy.ext_output_7(),
            livestock: self.economy.livestock.amount(),
            external_coins: self.external_coins,
            household_gini: audit.household_gini,
            adult_gini: audit.adult_gini,
            top10_share: audit.top10_person_share,
            top10_household_share: audit.top10_household_share,
            wealth_mobility: audit.wealth_mobility,
        }
    }

    fn person(&mut self, home: usize, sex: Sex, age: u32, surname: usize) -> Person {
        let id = self.next_id;
        self.next_id += 1;
        let mut p = Person::founder(self.seed, id, sex, age, surname, home, self.home_door(home));
        if surname >= SURNAMES.len() {
            // Özel soyadlı soyda doğan çocuk da ailenin soyadını taşır.
            let first = p.name.split_whitespace().next().unwrap_or("").to_owned();
            p.name = format!("{first} {}", self.surname_text(surname));
        }
        // Aile, yaşayan bir kardeşin ya da aynı soyadlı bir kasabalının adını yeni çocuğa
        // koymaz ("Ahmet Yücel'in kardeşi Ahmet Yücel"); boş ad kalmadıysa çekiliş geçerli.
        if let Some(free) = self.free_name(&p.name, sex, id, None) {
            p.name = free;
        }
        p.law.wear = Self::prior_wear(age as f32);
        p
    }

    /// `name` yaşayan başka biri (dizini `skip` olmayan) tarafından taşınıyorsa aynı soyadla
    /// boş bir ad önerir; çakışma yoksa ya da boş ad kalmadıysa `None`.
    fn free_name(&self, name: &str, sex: Sex, id: u32, skip: Option<usize>) -> Option<String> {
        let taken = |cand: &str| self.people.iter().enumerate().any(|(k, q)| Some(k) != skip && q.name == cand);
        if !taken(name) {
            return None;
        }
        let last = name.split_once(' ').map_or("", |(_, l)| l);
        let names = if sex == Sex::Female { crate::person::FEMALE } else { crate::person::MALE };
        let start = Rng::stream(self.seed, 0x4E41_4D45 ^ u64::from(id)).index(names.len());
        (0..names.len()).map(|k| format!("{} {last}", names[(start + k) % names.len()])).find(|c| !taken(c))
    }

    /// Yaşayarak gelen kişinin (kurucu, göçmen) geçmiş yıllarındaki asgari aşınma:
    /// `natural_death_roll`'daki günlük yaşlanma tabanının doğumdan bugüne toplamı
    /// (iyi koşullar varsayımı; geçmiş açlık/hastalık bilinmediği için alt sınır).
    /// Yeni doğan için sıfırdır; bir yaş ya da sonuç atanmaz.
    fn prior_wear(age_years: f32) -> f32 {
        let dpy = DAYS_PER_YEAR as f32;
        // Σ_d WEAR_BASE·(1 + a_d/35), a_d = d/dpy  ≈  WEAR_BASE·dpy·(a + a²/70)
        Self::WEAR_BASE * dpy * (age_years + age_years * age_years / 70.0)
    }
    const WEAR_BASE: f32 = 0.000026;
    // Hem hazır ailelerin doğum geçmişi hem de canlı doğum yasası aynı yaş kapısını kullanır.
    const FIRST_BIRTH_AGE: u32 = 19;

    fn family(&mut self, home: usize, n: usize) {
        let surname = self.migration.index(SURNAMES.len());
        let age = 29 + self.migration.index(14) as u32;
        let fam_lineage = self.power.alloc_lineage_id(surname);
        let (mut mother, mut father) = (
            self.person(home, crate::Sex::Female, age, surname),
            self.person(home, Sex::Male, age + 2, surname),
        );
        mother.lineage_id = fam_lineage;
        father.lineage_id = fam_lineage;
        if self.day > 0 {
            mother.genome = person::Genome::random(&mut self.migration);
            father.genome = person::Genome::random(&mut self.migration);
            mother.personality = Personality::from_genome(mother.genome);
            father.personality = Personality::from_genome(father.genome);
        }
        mother.spouse = Some(father.id);
        father.spouse = Some(mother.id);
        mother.law.ever_married = true;
        father.law.ever_married = true;
        mother.trust.insert(father.id, 0.55);
        father.trust.insert(mother.id, 0.55);
        let mut children = Vec::new();
        // Büyükten küçüğe doğum geçmişi örnekle: ilk doğum doğurgan yaşta,
        // yaşayan kardeşler arasında doğum yasasındaki iki yıllık süre var.
        let mut oldest_possible = age - Self::FIRST_BIRTH_AGE;
        for j in 0..n - 2 {
            let sex = if self.migration.index(2) == 0 {
                crate::Sex::Female
            } else {
                Sex::Male
            };
            let younger_siblings = (n - 3 - j) as u32;
            let youngest_possible = 2 * younger_siblings;
            let child_age = youngest_possible
                + self.migration.index((oldest_possible - youngest_possible + 1) as usize) as u32;
            oldest_possible = child_age.saturating_sub(2);
            let mut p = self.person(home, sex, child_age, surname);
            p.inherit(&mother, &father);
            self.pedigree.insert(p.id, [mother.id, father.id]);
            mother.children.push(p.id);
            father.children.push(p.id);
            children.push(p);
        }
        let youngest_child_days = children.iter().map(|c| c.age_days).min();
        mother.last_birth = youngest_child_days.map(|d| self.day.saturating_sub(u64::from(d)));
        let first_new = self.people.len();
        self.people.extend([mother, father]);
        self.people.extend(children);
        // Aynı anda yaratılan kardeşler birbirinin adını göremedi: toplu kontrol.
        for k in first_new..self.people.len() {
            let (name, sex, id) = (self.people[k].name.clone(), self.people[k].sex, self.people[k].id);
            if let Some(free) = self.free_name(&name, sex, id, Some(k)) {
                self.people[k].name = free;
            }
        }
        let (building_id, field_id, capacity, floor_area_sqm) = (
            self.homes[home].building_id,
            self.homes[home].field_id,
            self.homes[home].capacity,
            self.homes[home].floor_area_sqm,
        );
        let house_id = if self.property.next_house_id > 0 {
            self.next_fresh_house_id()
        } else {
            0
        };
        self.homes[home] = Household {
            stock: Stock::new(n),
            members: n,
            warm: true,
            building_id,
            field_id,
            capacity,
            floor_area_sqm,
            house_id,
            inheritance_norm: self.laws.switches.inheritance_norm,
            ..Household::default()
        };
        if !self.property.plots.is_empty() {
            self.assign_miri_house_tenure(home);
            self.sync_property_views();
        }
    }
    fn update_weather(&mut self) {
        // Yönetim zorlaması sürdüğü gün doğal iklim çekilişini ez.
        // Zaman aşımına geldiğinde override'i iptal; mevsimsel anomaly
        // kalıcı olarak değiştirilmeden doğal devam eder (restore pre-override).
        let natural_anomaly = self.natural_anomaly.unwrap_or(self.economy.season_anomaly);
        let forced = self.admin_weather.filter(|f| self.day <= f.until_day);
        if self.admin_weather.is_some() && forced.is_none() {
            self.admin_weather = None;
            self.economy.season_anomaly = natural_anomaly;
            self.natural_anomaly = None;
        }
        if let Some(f) = forced {
            self.weather = f.weather;
            self.natural_anomaly = Some(natural_anomaly);
            // Girilen sıcaklık mutlak °C'dir: mevsim normalinden sapma iklim anomalisine
            // eklenir (yazın 36°C kuraklık, kışın -15°C sert kış; normal değer etkisiz).
            let shift = crate::admin::temperature_anomaly(f.temperature, self.season);
            self.economy.season_anomaly = (natural_anomaly + shift).clamp(-2.4, 2.4);
            return;
        }
        const STATES: [Weather; 6] = [
            Weather::Clear,
            Weather::Cloudy,
            Weather::Rain,
            Weather::Storm,
            Weather::Snow,
            Weather::Fog,
        ];
        let mut weights = [
            [31, 27, 32, 5, 0, 5],
            [59, 23, 12, 5, 0, 1],
            [34, 32, 19, 4, 0, 11],
            [16, 31, 4, 2, 39, 8],
        ][self.season as usize];
        // Çan dağılımlı mevsim anomalisi hava olasılık bandını kaydırır (uç kuraklık / sert kış).
        let anom = self.economy.season_anomaly;
        if self.season == 1 && anom > 0.7 {
            let boost = (anom * 18.0) as usize;
            weights[0] += boost;
            weights[2] = weights[2].saturating_sub(boost / 2).max(2);
        } else if self.season == 3 && anom < -0.7 {
            let boost = ((-anom) * 20.0) as usize;
            weights[4] += boost;
            weights[3] += boost / 4;
            weights[0] = weights[0].saturating_sub(boost / 2).max(2);
        } else if self.season == 0 && anom < -0.9 {
            let boost = ((-anom) * 14.0) as usize;
            weights[2] += boost;
            weights[3] += boost / 4;
        }
        let old = self.weather as usize;
        if weights[old] > 0 {
            weights[old] += 28;
        }
        if matches!(self.weather, Weather::Storm | Weather::Rain | Weather::Snow) {
            weights[Weather::Cloudy as usize] += 14;
        }
        let mut draw = self.climate.index(weights.iter().sum());
        for (w, s) in weights.into_iter().zip(STATES) {
            if draw < w {
                self.weather = s;
                return;
            }
            draw -= w;
        }
    }
    fn refresh_growth(&mut self) {
        // Orman: kesim kasabaya en yakın ağaçlardan başlar (oduncu giderek uzağa yürür).
        let fish = self.economy.fish.level();
        for (t, value) in self
            .forest_cover_tiles()
            .into_iter()
            .chain(self.map.lake.iter().map(|&t| (t, fish)))
        {
            self.map.growth[t as usize] = (value * 255.).round() as u8;
        }
        for h in &self.homes {
            if let Some(fid) = h.field_id {
                if let Some(field) = self.map.fields.get(fid) {
                    for &t in field {
                        self.map.growth[t as usize] = (h.crop * 255.).round() as u8;
                    }
                }
            }
        }
    }
    fn morning(&mut self) {
        self.paths.maybe_trim();
        self.update_weather();
        self.update_pasture_capacity();
        self.economy
            .grow(&mut self.homes, self.season, self.weather);
        self.tend_soil();
        self.supply_constructions();
        if self.laws.switches.craft_specialization {
            self.start_craft_day();
        }
        for h in &mut self.homes {
            h.crafts = [0; 7];
            h.ext_crafts = [0; 4];
        }
        let mut labor = [0usize; 7];
        let mut prod_labor = [0usize; 4];
        let town_wool: f32 = self.homes.iter().map(|h| h.stock[Good::Wool]).sum();
        let town_meat: f32 = self.homes.iter().map(|h| h.stock[Good::Meat]).sum();
        let mut site_workers = vec![0usize; self.constructions.len()];
        let workers = self
            .people
            .iter()
            .filter(|p| p.age_days >= 14 * DAYS_PER_YEAR)
            .count()
            .max(1) as f32;
        let active_workers = self
            .people
            .iter()
            .filter(|p| p.age_days >= 14 * DAYS_PER_YEAR && !self.isolated(p) && !self.jail(p))
            .count() as f32;
        self.economy.update_labor_scarcity(active_workers);
        // O3: Doğal taşıma kapasitelerine göre yumuşak yoğunlaşma tabanları (zorunlu kota değil).
        let quotas = [
            0.58,
            if self.season == 3 { 0.25 } else { 0.16 },
            0.10,
            0.08,
            0.13,
            0.19,
            0.10,
        ];
        let town_has_fields = self.homes.iter().any(|h| h.members > 0 && h.field_id.is_some());
        // Mesleklerin günlük katma değeri (piyasa fiyatlarıyla ürün − girdi), kabaca bir
        // iş gününün çıktısıyla. İnsanlar kârlı işe yönelir; fiyat tabanı yoktur.
        let job_margin = {
            use crate::economy::{Good as G, BAKE_BATCH, BAKE_WOOD, BREAD_FLOUR, MILL_BATCH, YIELD_GRAIN, YIELD_STONE, YIELD_WOOD};
            let pr = |g: G| self.economy.price[g as usize];
            [
                YIELD_GRAIN * pr(G::Grain),
                YIELD_WOOD * pr(G::Wood),
                (if self.season == 3 { 0.85 } else { 2.05 }) * pr(G::Fish),
                YIELD_STONE * pr(G::Stone),
                MILL_BATCH * (0.8 * pr(G::Flour) + 0.2 * pr(G::Hay) - pr(G::Grain)),
                BAKE_BATCH * (pr(G::Bread) - BREAD_FLOUR * pr(G::Flour) - BAKE_WOOD * pr(G::Wood)),
                1.55 * (pr(G::Tool) - 1.3 * pr(G::Stone) - 0.43 * pr(G::Wood)),
            ]
        };
        let mean_margin = (job_margin.iter().map(|m| m.max(0.)).sum::<f32>() / 7.).max(0.05);
        self.economy.labor_value = mean_margin;
        // Tarlalı hane gelecek hasada kadar yetecek tahılı ambarda tutar (hasat sonbaharda).
        let day_in_year = (self.day % u64::from(DAYS_PER_YEAR)) as f32;
        let harvest_day = 2.5 * DAYS_PER_SEASON as f32;
        let till_harvest = (harvest_day - day_in_year).rem_euclid(DAYS_PER_YEAR as f32);
        for h in &mut self.homes {
            h.grain_reserve = if h.field_id.is_some() {
                h.members as f32 * 0.92 / 0.65 * till_harvest * 0.8
            } else {
                0.
            };
        }
        let has_school = self.has_school();
        let active_teacher = self.active_teacher_index();
        let school_cap = active_teacher
            .map(|ti| {
                8 + (6.0 * self.people[ti].law.ext_skills[crate::person::Profession::Teacher as usize])
                    .round() as usize
            })
            .unwrap_or(0);
        let mut school_today = 0usize;
        let len = self.people.len();
        let offset = self.day as usize % len.max(1);
        let mut bot_market: Vec<Option<bool>> = vec![None; self.homes.len()];
        let mut occ = self.build_outdoor_occupancy();

        for i in (0..len).map(|k| (k + offset) % len) {
            let jailed = self.jail(&self.people[i]);
            let isolated = self.isolated(&self.people[i]);
            let sick = self.sick(&self.people[i]);
            let home = self.people[i].home;
            let home_door = self.home_door(home);
            let has_field = self.homes[home].field_id.is_some();
            self.people[i].law.builder_site = None;
            self.people[i].law.active_profession = None;
            // Hane botu varsa sabah planını (iş + pazar/meyhane isteği) sor.
            let bot_plan = {
                let town = self.town_public();
                let mut ctx = BotCtx {
                    bots: &self.bots,
                    bot_of: &self.bot_of_home,
                    errors: &mut self.bot_errors,
                    town,
                    prices: self.economy.base_prices_7(),
                    seed: self.seed,
                    day: self.day,
                    season: self.season,
                    weather: self.weather as u8,
                };
                let forest = self.economy.forest.level();
                let fish = self.economy.fish.level();
                consult(
                    &mut ctx,
                    DecisionKind::Morning as u32,
                    &mut self.people[i],
                    &mut self.homes[home],
                    |io| {
                        io.payload_f[0] = forest;
                        io.payload_f[1] = fish;
                    },
                )
            };
            if self.people[i].going.is_some() {
                continue;
            }
            if jailed || isolated {
                let p = &mut self.people[i];
                p.job = Job::Rest;
                p.market = false;
                p.social = false;
                p.plan_reason = if jailed {
                    "Meclis kararı: hapis"
                } else {
                    "Hastalık: evde istirahat"
                }
                .into();
                let tile = if jailed { self.jail } else { home_door };
                Self::depart(
                    &self.map,
                    &mut self.paths,
                    &mut self.movers,
                    i,
                    p,
                    tile,
                    if sick { Activity::Sick } else { Activity::Idle },
                    true,
                );
                continue;
            }
            let n = self.homes[home].members as f32;
            {
                let p = &mut self.people[i];
                p.market = false;
                p.social = p.age_days >= 14 * DAYS_PER_YEAR
                    && p.needs.health > 0.38
                    && !(sick && p.needs.health < 0.76)
                    && (p.needs.social < 0.55 + 0.42 * p.personality.sociability
                        || p.needs.fun < 0.40 + 0.18 * p.personality.sociability
                        || p.needs.belonging < 0.38);
            }
            let burnout_rest = 0.25 * (0.30 - self.people[i].needs.fun).max(0.);
            // İleri aşınmış (kırılgan) beden ağır işten çekilir: yaş sınırı değil, aşınma.
            let frail_rest = 3.0 * (self.people[i].law.wear - 0.40).max(0.);
            let mut best = (
                Job::Rest,
                0.27 + (1. - self.people[i].needs.health) * 1.8
                    + (1. - self.people[i].needs.energy) * 0.75
                    + burnout_rest
                    + frail_rest
                    - 0.24 * self.people[i].personality.diligence,
            );
            // Bot kararı varsa iş + sosyallik isteği ondan gelir.
            let mut bot_job = false;
            if let Some((job, flags)) = bot_plan {
                bot_market[home] = Some(flags & 1 != 0);
                if self.people[i].age_days >= 14 * DAYS_PER_YEAR && (0..=7).contains(&job) {
                    let chosen = [
                        Job::Farm,
                        Job::Wood,
                        Job::Fish,
                        Job::Quarry,
                        Job::Mill,
                        Job::Bake,
                        Job::Smith,
                        Job::Rest,
                    ][job as usize];
                    let p = &mut self.people[i];
                    p.job = if chosen == Job::Farm && !has_field {
                        Job::Rest
                    } else {
                        chosen
                    };
                    p.job_score = -1.;
                    p.plan_reason = format!("hane botu: {}", JOB_NAMES[p.job as usize]);
                    p.social = flags & 2 != 0;
                    bot_job = true;
                }
            }
            if !bot_job && self.try_assign_service_morning(&mut occ, i) {
                continue;
            }
            if !bot_job && self.people[i].age_days >= 14 * DAYS_PER_YEAR {
                // O5: Ebeveyn atölyesinde çıraklık/yetişme bilgisini önceden hesapla.
                let mut parent_in_home_craft = [false; 7];
                let mut parent_max_skill = [0.0f32; 7];
                if let Some(pars) = self.people[i].parents {
                    for pid in pars {
                        if let Some(pi) = self.index(pid) {
                            let par = &self.people[pi];
                            for j in 0..7 {
                                parent_max_skill[j] = parent_max_skill[j].max(par.skills[j]);
                                if par.home == home
                                    && (par.job as usize == j || par.skills[j] >= 0.45)
                                {
                                    parent_in_home_craft[j] = true;
                                }
                            }
                        }
                    }
                }
                let master_job = self.people[i].law.master.map(|(mid, mj)| {
                    let is_par = self.people[i].parents.is_some_and(|pars| pars.contains(&mid));
                    (mj, is_par)
                });

                let h = &self.homes[home];
                let p = &mut self.people[i];
                for job in Job::WORK {
                    let j = job as usize;
                    let value = match job {
                        // O3: Yıl boyu gerçekçi tarım işi (sürme, ekim, çapa, gübreleme, çok günlü hasat/harman, kış bakımı).
                        Job::Farm => {
                            if !has_field && !town_has_fields {
                                continue;
                            }
                            let landless_drag = if has_field { 0.0 } else { 0.08 };
                            let food_pull = 0.24 * p.needs.hunger
                                + 0.20 * (1.0 - (h.stock[Good::Grain] / (n * 6.0)).min(1.0));
                            let base = match self.season {
                                0 if has_field && h.crop <= 0.01 => 2.35 + 0.35 * p.personality.patience,
                                0 => 1.50 + 0.28 * (1.0 - h.crop) + 0.22 * (1.0 - h.field_prep),
                                1 => 1.44 + 0.32 * (1.0 - h.crop) + 0.16 * p.personality.patience,
                                2 if has_field && h.crop > 0.03 => 2.45 + 0.30 * p.personality.patience,
                                2 => 1.32 + 0.26 * (1.0 - h.field_prep),
                                _ => 0.96 + 0.28 * (1.0 - h.field_prep),
                            };
                            base + food_pull - landless_drag
                        }
                        Job::Wood => {
                            let wood_target = 3.2 + n * 0.65;
                            let low_wood_pull =
                                0.36 * (1.0 - (h.stock[Good::Wood] / wood_target).min(1.0));
                            0.48 + if self.season == 3 { 0.40 } else if self.season == 2 { 0.16 } else { 0. }
                                + low_wood_pull
                                + 0.82 * self.economy.forest.level()
                                - 0.28 * (h.stock[Good::Wood] / (n + 1.)).min(4.0)
                        }
                        Job::Fish => {
                            0.24 + 0.80 * self.economy.fish.level()
                                + 0.32 * p.needs.hunger
                                + 0.10 * p.personality.risk
                                - 0.34 * h.stock[Good::Fish] / n
                                - if self.season == 3 { 0.26 } else { 0. }
                                - if self.weather == Weather::Storm {
                                    0.45
                                } else {
                                    0.
                                }
                        }
                        Job::Quarry => 0.82 - 0.39 * h.stock[Good::Stone] / (1. + n * 0.45),
                        Job::Mill => {
                            0.87 + 0.44 * (h.stock[Good::Grain] / 12.).min(1.)
                                - 0.30 * (h.stock[Good::Flour] / (n + 1.)).min(3.)
                        }
                        Job::Bake => {
                            0.88 + 0.45 * (h.stock[Good::Flour] / 8.).min(1.)
                                + 0.22 * p.needs.hunger
                                - 0.48 * h.stock[Good::Bread] / n
                        }
                        Job::Smith => {
                            0.83 + 0.21 * h.stock[Good::Stone].min(1.)
                                - 0.37 * (h.stock[Good::Tool] / (1. + n * 0.20)).min(3.)
                        }
                        Job::Rest => unreachable!(),
                    };
                    // Kâr sinyali: işin günlük katma değeri (ürün − girdi) kasabanın
                    // meslek ortalamasına göre; fiyat tabanı/hedefi yok.
                    let scarcity_bonus = crate::economy::Economy::profit_pull(job_margin[j] / mean_margin)
                        * (1. + 0.3 * p.personality.ambition);
                    let curiosity_novelty =
                        0.07 * p.personality.curiosity * (1. - p.habit[j] * 4.5).max(0.);
                    // O5: Ebeveyn atölyesinde çıraklık/yetişme hane-içi zanaat cezasından muaftır.
                    let in_parent_workshop = parent_in_home_craft[j]
                        || master_job == Some((job, true));
                    let home_craft_penalty = if in_parent_workshop {
                        0.0
                    } else if job == Job::Farm && has_field {
                        // Çiftçi ailesi tarlada birlikte çalışabilir.
                        0.12 * h.crafts[j] as f32
                    } else {
                        0.47 * h.crafts[j] as f32
                    };
                    let lineage_bonus = if master_job == Some((job, true)) {
                        0.18
                    } else if master_job.is_some_and(|(mj, _)| mj == job) {
                        0.14
                    } else if parent_in_home_craft[j] {
                        0.08
                    } else if parent_max_skill[j] >= 0.55 {
                        0.05 * parent_max_skill[j]
                    } else {
                        0.0
                    };
                    let score = value
                        + scarcity_bonus
                        + curiosity_novelty
                        + lineage_bonus
                        + 0.56 * p.skills[j]
                        + 1.20 * p.habit[j]
                        + 0.08 * p.rng.unit()
                        + 0.18 * p.personality.diligence
                        - 0.50 * labor[j] as f32 / (1. + workers * quotas[j])
                        - home_craft_penalty;
                    if score > best.1 {
                        best = (job, score);
                    }
                }
            }

            // Şantiye işçiliği (marangoz / duvarcı): mevcut şantiyeler diğer mesleklerle yarışır.
            let builder_pick = if !bot_job {
                self.try_pick_builder_shift(&self.people[i], best.1, &site_workers)
            } else {
                None
            };
            if let Some((ci, trade)) = builder_pick {
                site_workers[ci] += 1;
                let site_id = self.constructions[ci].id;
                let site_tile = self.constructions[ci].site_tile;
                let kind_label = self.constructions[ci].kind_label.clone();
                let perim = self.construction_work_tiles(ci);
                {
                    let p = &mut self.people[i];
                    p.job = Job::Rest;
                    p.job_score = best.1;
                    p.law.builder_site = Some((site_id, trade));
                    p.plan_reason = format!("{}: {} şantiyesi", trade.label(), kind_label);
                    p.bubble = Some(Bubble::Hammer);
                }
                if !self.claim_spot_occ(&mut occ, i, &perim, 2, Activity::Building, false, 0xB01D) {
                    let p = &mut self.people[i];
                    Self::depart(
                        &self.map,
                        &mut self.paths,
                        &mut self.movers,
                        i,
                        p,
                        site_tile,
                        Activity::Building,
                        false,
                    );
                }
                continue;
            }

            // Üretim zinciri meslekleri (çoban, dokumacı, çömlekçi, kasap) klasik 7 işle yarışır.
            let prod_pick = if !bot_job {
                self.try_pick_production_role(i, best.1, &prod_labor, workers, town_wool, town_meat)
            } else {
                None
            };
            if !bot_job && self.laws.switches.craft_specialization
                && self.try_craft_shift(i, prod_pick.map_or(best.1, |(_, score)| score))
            {
                continue;
            }
            if let Some((prof, score)) = prod_pick {
                let slot = (prof as usize).saturating_sub(5);
                if slot < 4 {
                    prod_labor[slot] += 1;
                }
                self.assign_production_morning(&mut occ, i, prof, score);
                continue;
            }

            if !bot_job {
                let p = &mut self.people[i];
                (p.job, p.job_score) = best;
                p.plan_reason = format!(
                    "{}: puan {:.2}, açlık {:.2}, enerji {:.2}, sağlık {:.2}",
                    JOB_NAMES[p.job as usize],
                    p.job_score,
                    p.needs.hunger,
                    p.needs.energy,
                    p.needs.health
                );
                if p.job != Job::Rest
                    && self.laws.switches.causal_trace
                    && p.law.last_job_trace != Some(p.job as u8)
                {
                    let j = p.job as usize;
                    let skill_w = 0.46 * p.skills[j];
                    let habit_w = p.habit[j];
                    let dil_w = 0.18 * p.personality.diligence;
                    let hunger_w = 0.22 * p.needs.hunger;
                    let need_w = (p.job_score - skill_w - habit_w - dil_w).max(0.15);
                    let tr = causal::build_trace(
                        self.day,
                        CausalKind::JobChoice,
                        format!("{} işini seçti", JOB_NAMES[j]),
                        &[
                            ("hane ve mevsim ihtiyacı", need_w),
                            ("meslek becerisi", skill_w),
                            ("alışkanlık ve ustalık", habit_w),
                            ("geçim/açlık baskısı", hunger_w),
                            ("çalışkanlık", dil_w),
                        ],
                    );
                    p.law.last_job_trace = Some(j as u8);
                    p.law.push_decision(tr);
                }
            }
            self.people[i].bubble = None;
            if self.people[i].job == Job::Rest {
                let age_days = self.people[i].age_days;
                // O9 (SF14): Gerçekçi sanayi öncesi okullaşma — aktif öğretmen ve sınıf kapasitesi,
                // okul ücreti (para korunumlu), çocuk emeği fırsat maliyeti ve aile/meslek okuryazarlığı.
                const SCHOOL_FEE: u64 = 18;
                let parent_literate = self.people[i].parents.is_some_and(|pars| {
                    pars.iter().any(|&pid| {
                        self.index(pid).is_some_and(|pi| {
                            self.people[pi].law.school_education >= 0.25
                                || self.laws.services.holds_any_post(pid)
                                || matches!(self.people[pi].job, Job::Smith | Job::Mill | Job::Bake)
                        })
                    })
                });
                let child_age_years = age_days as f32 / DAYS_PER_YEAR as f32;
                let busy_farm_season = self.season != 3 && child_age_years >= 9.5 && has_field;
                let h_members = self.homes[home].members.max(1) as u64;
                let wealthy_family = self.homes[home].coins >= 480 * h_members;
                let can_afford_school = self.homes[home].coins >= 220 * h_members + SCHOOL_FEE;
                let family_wants_school = parent_literate
                    || wealthy_family
                    || (!busy_farm_season && self.people[i].personality.curiosity >= 0.62);
                let go_school = has_school
                    && active_teacher.is_some()
                    && school_today < school_cap
                    && (6 * DAYS_PER_YEAR..14 * DAYS_PER_YEAR).contains(&age_days)
                    && !sick
                    && self.people[i].needs.health >= 0.55
                    && self.people[i].needs.hunger < 0.35
                    && !matches!(self.weather, Weather::Storm)
                    && can_afford_school
                    && family_wants_school
                    && (self.day + u64::from(self.people[i].id)) % 3 != 0;
                if go_school {
                    if let Some(school_door) =
                        self.nearest_workplace(home_door, BuildingKind::School)
                    {
                        school_today += 1;
                        // Okul ücreti: haneden aktif öğretmene (kapalı devre para korunumlu).
                        self.homes[home].coins -= SCHOOL_FEE;
                        if let Some(ti) = active_teacher {
                            self.people[ti].coins += SCHOOL_FEE;
                        } else {
                            self.laws.stats.treasury_cents += SCHOOL_FEE;
                        }
                        let p = &mut self.people[i];
                        p.plan_reason = "Okul dersi (ücretli)".to_owned();
                        p.signal(self.tick, Bubble::Book);
                        Self::depart(
                            &self.map,
                            &mut self.paths,
                            &mut self.movers,
                            i,
                            p,
                            school_door,
                            Activity::Learning,
                            true,
                        );
                        continue;
                    }
                }
                let act = if age_days < 14 * DAYS_PER_YEAR {
                    Activity::Playing
                } else if sick || self.people[i].needs.health < 0.5 {
                    Activity::Sick
                } else {
                    Activity::Idle
                };
                self.people[i].activity = act;
                self.people[i].indoors = act != Activity::Playing;
                if act == Activity::Playing {
                    let _ = self.assign_morning_spot(&mut occ, i, home_door);
                }
            } else {
                let job = self.people[i].job;
                let j = job as usize;
                labor[j] += 1;
                self.homes[home].crafts[j] += 1;
                let fallback = match job {
                    Job::Farm => self
                        .home_field(home)
                        .and_then(|f| f.first().copied())
                        .or_else(|| {
                            // Tarlasız tarım işçisi en yakın ekili komşu tarlasına gider (O3).
                            (0..self.homes.len())
                                .filter(|&hh| self.homes[hh].members > 0 && self.homes[hh].field_id.is_some())
                                .filter_map(|hh| {
                                    let t = *self.home_field(hh)?.first()?;
                                    Some((t, self.distance(home_door, t)))
                                })
                                .min_by_key(|&(_, d)| d)
                                .map(|(t, _)| t)
                        })
                        .unwrap_or(home_door),
                    Job::Wood => self.map.forest_gate,
                    Job::Fish => self
                        .nearest_workplace(home_door, BuildingKind::Dock)
                        .unwrap_or(self.market),
                    Job::Quarry => self
                        .nearest_workplace(home_door, BuildingKind::Quarry)
                        .unwrap_or(self.market),
                    Job::Mill => self
                        .nearest_workplace(home_door, BuildingKind::Mill)
                        .unwrap_or(self.market),
                    Job::Bake => self
                        .nearest_workplace(home_door, BuildingKind::Bakery)
                        .unwrap_or(self.market),
                    Job::Smith => self
                        .nearest_workplace(home_door, BuildingKind::Smithy)
                        .unwrap_or(self.market),
                    Job::Rest => home_door,
                };
                if !self.assign_morning_spot(&mut occ, i, fallback) {
                    let inside = matches!(job, Job::Mill | Job::Bake | Job::Smith);
                    let p = &mut self.people[i];
                    Self::depart(
                        &self.map,
                        &mut self.paths,
                        &mut self.movers,
                        i,
                        p,
                        fallback,
                        job.activity(),
                        inside,
                    );
                }
            }
        }
        for i in self.representatives(false).into_iter().flatten() {
            self.people[i].market = true;
        }
        // Hane botu pazar vetosu: temsilci o gün evde kalır.
        let veto_reps = self.representatives(false);
        for (h, wish) in bot_market.iter().enumerate() {
            if *wish == Some(false) {
                if let Some(i) = veto_reps[h] {
                    self.people[i].market = false;
                }
            }
        }
        self.refresh_growth();
    }
    /// Aynı dakikada verilen kararların yola çıkışını kişiye göre yayar.
    /// Karar zamanı (ekonomi, pazar, meyhane turları) değişmez; yalnız hareketin
    /// başlangıcı kişinin hâlinden türer: yorgun geç kalkar, çalışkan erken çıkar,
    /// evde bebek varsa oyalanır, yaşlı yavaş hazırlanır, sosyal kişi akşam önce
    /// çıkar. Küçük karma (tohum/kimlik/gün) eşit durumdakileri ayırır; RNG akışı
    /// tüketilmez.
    fn stagger_departures(&mut self, before: &[(u32, Option<Tile>, Activity, bool)]) {
        let minute = self.minute;
        let baby_homes: std::collections::BTreeSet<usize> = self
            .people
            .iter()
            .filter(|p| p.age() < 2.0)
            .map(|p| p.home)
            .collect();
        for i in 0..self.people.len() {
            let p = &self.people[i];
            // Kimlikle eşle: gece turunda ölüm/doğum sırayı kaydırabilir.
            let Ok(k) = before.binary_search_by_key(&p.id, |b| b.0) else { continue };
            let (_, prev_goal, prev_act, prev_in) = before[k];
            let Some(j) = p.going.as_ref() else { continue };
            // Zaten yoldaysa (yön değiştirme) ya da beklemesi varsa dokunma.
            if prev_goal.is_some() || j.wait > 0 {
                continue;
            }
            let age = p.age();
            let tired = (1.0 - p.needs.energy).clamp(0.0, 1.0);
            let dil = p.personality.diligence.clamp(0.0, 1.0);
            let soc = p.personality.sociability.clamp(0.0, 1.0);
            let jitter = (spots::spot_hash(self.seed, p.id, self.day, u64::from(minute)) % 7) as f32;
            let lag = match minute {
                // Sabah kalkış ve hazırlık.
                359 | 360 => {
                    if age < 14.0 {
                        12.0 + 25.0 * tired
                    } else {
                        6.0 + 38.0 * tired
                            + 20.0 * (1.0 - dil)
                            + if baby_homes.contains(&p.home) { 12.0 } else { 0.0 }
                            + 15.0 * ((age - 55.0) / 20.0).clamp(0.0, 1.0)
                    }
                }
                // Öğle arası dönüşleri.
                720 | 750 => 2.0 + 14.0 * (1.0 - dil) + 8.0 * tired,
                // İş bitişi: çalışkan biraz daha oyalanır.
                905 => 2.0 + 24.0 * dil,
                // Akşam pazarı, meydan, meyhane: sosyal olan önce çıkar.
                930 | 1110 | 1220 => 3.0 + 30.0 * (1.0 - soc) + 14.0 * tired,
                // Eve dönüş: sosyal olan geç ayrılır, yorgun erken.
                1305 | 1385 | 1400 => 2.0 + 24.0 * soc * (1.0 - tired),
                // İş yeri içi küçük yer değiştirme: saate yayılır.
                420 | 480 | 540 | 600 | 660 | 780 | 840 => {
                    (spots::spot_hash(self.seed, p.id, self.day, 0x5D17 ^ u64::from(minute)) % 50)
                        as f32
                }
                _ => 0.0,
            };
            let wait = (lag + jitter).round().clamp(0.0, 70.0) as u16;
            if wait == 0 {
                continue;
            }
            let p = &mut self.people[i];
            if let Some(j) = p.going.as_mut() {
                j.wait = wait;
            }
            // Beklerken önceki hâlinde kalır (evde uyuyan evde, işte çalışan işte).
            if prev_act != Activity::Walking {
                p.activity = prev_act;
                p.indoors = prev_in;
            }
        }
    }
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn depart(
        map: &TownMap,
        paths: &mut Paths,
        movers: &mut Vec<usize>,
        i: usize,
        p: &mut Person,
        goal: Tile,
        arrive: Activity,
        indoors: bool,
    ) {
        if p.tile == goal {
            p.activity = arrive;
            p.indoors = indoors;
            return;
        }
        // 1-adım komşu geçişleri (iş içi kayma vb.) Paths önbelleğini şişirmeden doğrudan yürür.
        let one_step = map.walkable(goal) && map.neighbors(p.tile).contains(&Some(goal));
        if !one_step && paths.get(map, p.tile, goal).is_none() {
            return;
        }
        p.going = Some(Journey {
            start: p.tile,
            goal,
            step: 1,
            arrive,
            indoors,
            nav_version: map.nav_version,
            wait: 0,
        });
        p.activity = Activity::Walking;
        p.indoors = false;
        movers.push(i);
    }
    fn walk(&mut self, road_only: bool) {
        let (map, paths, people) = (&self.map, &mut self.paths, &mut self.people);
        paths.sync(map);
        self.movers.retain(|&i| {
            let p = &mut people[i];
            let Some(route) = p.going.as_mut() else {
                return false;
            };
            // Kişisel hazırlık: süre dolana dek yerinde kalır, sonra yola çıkar.
            if route.wait > 0 {
                if !road_only {
                    route.wait -= 1;
                    if route.wait == 0 {
                        p.activity = Activity::Walking;
                        p.indoors = false;
                    }
                }
                return true;
            }
            // 1-adım doğrudan komşu yürüyüşü (önbellek araması yok).
            let one_step = route.step == 1
                && route.start == p.tile
                && map.walkable(route.goal)
                && map.neighbors(p.tile).contains(&Some(route.goal));
            let (next, last_step) = if one_step {
                (route.goal, true)
            } else {
                // Haritada yeni bina/sur/yol değişikliği olduysa yürürken rotayı yenile.
                if route.nav_version != map.nav_version {
                    if p.tile == route.goal {
                        p.activity = route.arrive;
                        p.indoors = route.indoors;
                        p.going = None;
                        return false;
                    }
                    if paths.get(map, p.tile, route.goal).is_some() {
                        route.start = p.tile;
                        route.step = 1;
                        route.nav_version = map.nav_version;
                    } else {
                        p.activity = Activity::Idle;
                        p.going = None;
                        return false;
                    }
                }
                let Some(tiles) = paths.get(map, route.start, route.goal) else {
                    p.activity = Activity::Idle;
                    p.going = None;
                    return false;
                };
                if route.step >= tiles.len() {
                    p.activity = route.arrive;
                    p.indoors = route.indoors;
                    p.going = None;
                    return false;
                }
                (tiles[route.step], route.step + 1 == tiles.len())
            };
            if road_only
                && !matches!(
                    map.ground[next as usize],
                    Ground::Road | Ground::Bridge | Ground::Plaza | Ground::Gate
                )
            {
                return true;
            }
            p.dir = if next == p.tile + 1 {
                Dir::Right
            } else if next + 1 == p.tile {
                Dir::Left
            } else if next > p.tile {
                Dir::Down
            } else {
                Dir::Up
            };
            p.tile = next;
            route.step += 1;
            if last_step {
                p.activity = route.arrive;
                p.indoors = route.indoors;
                p.going = None;
                false
            } else {
                true
            }
        });
    }
    fn lunch(&mut self) {
        let winter = self.season == 3;
        for h in &mut self.homes {
            if h.is_outdoors() {
                // Açıkta kalan hane kışın ısınamaz.
                h.warm = !winter;
            } else {
                let shack_mul = match h.residence {
                    Some(crate::property::Residence::Shack { plot_id, .. }) => {
                        let q = self
                            .property
                            .plots
                            .get(&plot_id)
                            .map_or(200, |p| p.structure_quality);
                        1.0 + (700u16.saturating_sub(q) as f32 / 1400.0)
                    }
                    _ => 1.0,
                };
                let need_wood = (0.55 + h.members as f32 * 0.09) * shack_mul;
                h.warm = !winter
                    || (h.members > 0 && h.stock.take(Good::Wood, need_wood) >= need_wood * 0.96);
            }
        }
        self.gifts();
        self.contacts(false);
        let n_homes = self.homes.len();
        let stock_before: Vec<Stock> = self.homes.iter().map(|h| h.stock).collect();
        let well = self.well_bonus();
        // Aynı hanede kıt rasyonu paylaştır; büyük kimlik numarası açlığa mahkûm olmasın.
        let mut needs = vec![0.0f32; n_homes];
        let ration = |p: &Person, craft: &craft::CraftState| {
            // Emzirme çağı (<2 yaş) sofradan az pay alır; çoğu anne sütündendir
            // (E3: anne rasyonu ve bakım bütçesi). Pot yükü bedenle ölçeklenir.
            (if p.age_days < 2 * DAYS_PER_YEAR {
                0.30
            } else if p.age_days < 14 * DAYS_PER_YEAR {
                0.51
            } else if p.job == Job::Rest
                && p.law.builder_site.is_none()
                && p.law.active_profession.is_none()
                && !craft.is_working(p.id)
            {
                0.76
            } else {
                0.92
            }) + if winter { 0.22 } else { 0. }
        };
        for p in &self.people {
            needs[p.home] += ration(p, &self.craft);
        }
        self.food_relief(&needs);
        let shares: Vec<f32> = (0..n_homes)
            .map(|i| {
                if needs[i] > 0. {
                    (self.homes[i].stock.food() / needs[i]).min(1.)
                } else {
                    1.
                }
            })
            .collect();
        let home_doors: Vec<Tile> = (0..n_homes).map(|h| self.home_door(h)).collect();
        let keeps: Vec<crate::economy::Stock> = self
            .homes
            .iter()
            .map(|h| {
                let mut k = crate::economy::Stock::default();
                for g in [Good::Grain, Good::Flour, Good::Meat] {
                    k[g] = crate::economy::Economy::workshop_input(h, g);
                }
                k
            })
            .collect();
        let honey_homes: Vec<f32> = if self.laws.switches.craft_specialization {
            let mut hh = vec![0.0f32; self.homes.len()];
            for hi in 0..self.homes.len() {
                if self.homes[hi].members > 0 {
                    hh[hi] = self.take_honey(hi, 0.05);
                }
            }
            hh
        } else {
            vec![0.0; self.homes.len()]
        };
        for p in &mut self.people {
            let size = ration(p, &self.craft);
            let h = &mut self.homes[p.home];
            let (fed, rich) = h.stock.meal_quality_keeping(size * shares[p.home], &keeps[p.home]);
            if fed > 0.01 {
                p.law.diet += 0.05 * (rich / fed - p.law.diet);
            }
            let lack = (1. - fed / size).max(0.);
            let cloth_shield = if h.has_cloth { 0.015f32 } else { 0.0f32 };
            let exposure: f32 = if winter {
                (0.048f32
                    + if self.weather == Weather::Snow {
                        0.025
                    } else {
                        0.
                    }
                    + if h.warm { 0. } else { 0.145 }
                    - cloth_shield)
                    .max(0.025)
            } else {
                0.
            };
            let recovery = if winter { 0.105 } else { 0.15 };
            p.needs.hunger = (p.needs.hunger + 0.075 + 0.24 * lack - recovery * (1. - lack)
                + exposure)
                .clamp(0., 1.);
            let sewn_cloth = self.laws.switches.craft_specialization
                && self.craft.clothing(h.house_id) >= 0.30;
            let cloth_warmth = if h.has_cloth || sewn_cloth { 0.09f32 } else { 0.0f32 };
            // Deri giyim takımı: temiz ve sağlam giyim hijyeni ve saygınlığı artırır, yırtık
            // giyim düşürür.
            // Terzisi olmayan kasabada herkes aynı eski giyimdedir: eksiklik fark yaratmaz.
            let mut craft_diet_bonus = 0.0f32;
            if self.laws.switches.craft_specialization {
                let d = self.craft.outfit(h.house_id) - 0.35;
                if d > 0. || self.craft.has_tailor() {
                    p.needs.hygiene = (p.needs.hygiene + 0.004 * d).clamp(0., 1.);
                    p.needs.status = (p.needs.status + 0.003 * d).clamp(0., 1.);
                }
                if let Some(row) = self.craft.condition.get(&h.house_id) {
                    let vessel = row[crate::sim::craft::VESSEL];
                    let light = row[crate::sim::craft::LIGHT];
                    if vessel > 0.05 {
                        p.needs.hygiene = (p.needs.hygiene + 0.003 * vessel).clamp(0., 1.);
                        craft_diet_bonus += 0.003 * vessel;
                    }
                    if winter && light > 0.05 {
                        p.needs.fun = (p.needs.fun + 0.005 * light).clamp(0., 1.);
                    }
                }
                if honey_homes[p.home] > 0.001 {
                    craft_diet_bonus += 0.004 * (honey_homes[p.home] / 0.05).min(1.0);
                }
            }
            let outdoor_winter = if h.is_outdoors() && winter { 0.12f32 } else { 0.0f32 };
            p.needs.warmth = (if h.warm {
                if winter {
                    0.71f32 - exposure + cloth_warmth
                } else {
                    0.95f32
                }
            } else {
                0.39f32 - exposure + cloth_warmth - outdoor_winter
            })
            .clamp(0.05, 1.0);
            let cold_resist = 1.20 - 0.40 * p.genome.constitution;
            let hygiene_drag = 0.008 * (0.30 - p.needs.hygiene).max(0.);
            // Beslenme kalitesi: tahıl/ekmekle doyan, et-süt yiyenden yavaş toparlanır.
            // Nötr nokta: kalorinin ~%10'u hayvansal (sanayi öncesi tahıl ağırlıklı köylü diyeti).
            let diet_gain = 0.006 * (p.law.diet - 0.10) + craft_diet_bonus;
            p.needs.health = (p.needs.health + 0.020 + 0.004 * p.genome.constitution + well + diet_gain
                - 0.087 * p.needs.hunger.powi(2)
                - 0.13 * (0.62 - p.needs.warmth).max(0.) * cold_resist
                - hygiene_drag)
            .clamp(0.02, 1.);
            if winter {
                self.economy.winter_hunger += f64::from(p.needs.hunger);
                self.economy.winter_samples += 1;
            } else {
                self.economy.other_hunger += f64::from(p.needs.hunger);
                self.economy.other_samples += 1;
            }
            if p.going.is_none() {
                if p.tile == home_doors[p.home] {
                    p.indoors = true;
                }
                p.activity = Activity::Eating;
                p.bubble = Some(Bubble::Food);
            }
        }
        self.discover_shortfalls(&stock_before);
    }
    fn resume_work(&mut self) {
        let school_doors: Vec<Tile> = self
            .map
            .buildings
            .iter()
            .enumerate()
            .filter(|(_, b)| b.kind == BuildingKind::School && b.construction >= 4)
            .map(|(i, _)| self.map.door(i))
            .collect();
        for p in &mut self.people {
            if p.activity == Activity::Eating {
                if self.craft.is_working(p.id) {
                    p.activity = Activity::Crafting;
                    p.bubble = Some(Bubble::Hammer);
                } else if p.law.builder_site.is_some() {
                    p.activity = Activity::Building;
                    p.bubble = Some(Bubble::Hammer);
                    p.indoors = false;
                } else if let Some(prof) = p.law.active_profession {
                    p.activity = prof.activity();
                    p.bubble = prof.bubble();
                    p.indoors = matches!(
                        prof,
                        crate::person::Profession::Teacher
                            | crate::person::Profession::Healer
                            | crate::person::Profession::Imam
                            | crate::person::Profession::Clerk
                    );
                } else if p.age_days < 14 * DAYS_PER_YEAR && school_doors.contains(&p.tile) {
                    p.activity = Activity::Learning;
                    p.bubble = Some(Bubble::Book);
                    p.indoors = true;
                } else {
                    p.activity = if p.job == Job::Rest && p.age_days < 14 * DAYS_PER_YEAR {
                        Activity::Playing
                    } else {
                        p.job.activity()
                    };
                    p.bubble = None;
                    if p.activity == Activity::Playing {
                        p.indoors = false;
                    }
                }
            }
        }
    }
    fn finish_work(&mut self) {
        let (mut wage, mut n) = (0., 0.);
        let stock_before: Vec<Stock> = self.homes.iter().map(|h| h.stock).collect();
        let teacher_mul = self
            .active_teacher_index()
            .map(|ti| {
                1.65 + 0.35
                    * self.people[ti].law.ext_skills[crate::person::Profession::Teacher as usize]
            })
            .unwrap_or(1.0);
        for i in 0..self.people.len() {
            if self.people[i].activity == Activity::Learning
                && self.people[i].age_days < 14 * DAYS_PER_YEAR
            {
                let p = &mut self.people[i];
                // O9: Gerçekçi okul öğrenme hızı — birkaç yıl düzenli devam okuryazarlık eşiği (0.25) verir.
                let gain = 0.0026
                    * teacher_mul
                    * (0.7 + 0.3 * p.personality.curiosity + 0.2 * p.personality.diligence);
                p.law.school_education = (p.law.school_education + gain).min(1.0);
                p.needs.meaning = (p.needs.meaning + 0.06).min(1.0);
                p.needs.energy = (p.needs.energy - 0.14).max(0.0);
            } else if self.people[i].job != Job::Rest
                && self.people[i].activity == self.people[i].job.activity()
            {
                let (quota, witnessed) = self.quota(i);
                let job = self.people[i].job;
                let home = self.people[i].home;
                // O6 + Faz M: bilgi çarpanı + yarıcılık marjinal pay teşvik çarpanı.
                let mut craft_mul = self.personal_craft_multiplier(&self.people[i], job);
                if job == Job::Farm {
                    craft_mul *= self.farm_incentive_multiplier(home);
                    if self.laws.switches.craft_specialization {
                        craft_mul *= 1.0
                            + 0.08 * self.craft_condition(home, 1)
                            + 0.05 * self.craft_condition(home, crate::sim::craft::HARNESS)
                            + 0.05 * self.craft_condition(home, crate::sim::craft::HOOVES)
                            + 0.04 * self.craft_condition(home, crate::sim::craft::BASKET);
                    }
                } else if job == Job::Fish && self.laws.switches.craft_specialization {
                    craft_mul *= 1.0 + 0.04 * self.craft_condition(home, crate::sim::craft::BASKET);
                }
                let (paid, amount) = {
                    let p = &mut self.people[i];
                    let h = &mut self.homes[home];
                    self.economy
                        .work(p, h, self.season, self.weather, quota, craft_mul)
                };
                self.laws.services.job_work_days[job as usize] += 1;
                self.laws.services.job_pay_cents[job as usize] += (paid * 100.0).round() as u64;
                wage += paid;
                n += 1.;
                self.homes[home].wage += 0.07 * (paid - self.homes[home].wage);
                let paid_cents = (paid * 100.0).round() as u64;
                self.homes[home].record_livelihood_income(self.day, paid_cents);
                self.power.record_house_income(
                    self.homes[home].house_id,
                    self.day,
                    paid_cents,
                    false,
                );
                self.people[i].needs.energy = (self.people[i].needs.energy - 0.37).max(0.);
                // Faz M: tarlasız işçi komşu tarlada gündelikçi olarak çalışırsa ücret işverenden işçiye, ürün işverene!
                if job == Job::Farm && self.homes[home].field_id.is_none() {
                    let g_amt = self.people[i].inventory.take(Good::Grain, 10_000.0);
                    let employer = (0..self.homes.len())
                        .filter(|&eh| {
                            eh != home
                                && self.homes[eh].members > 0
                                && self.homes[eh].field_id.is_some()
                                && self.homes[eh].coins >= 120 * self.homes[eh].members as u64
                        })
                        .max_by_key(|&eh| (self.homes[eh].coins, usize::MAX - eh));
                    if let Some(eh) = employer {
                        let day_wage = ((42.0 * self.economy.wage_multiplier).round() as u64)
                            .min(self.homes[eh].coins / 10)
                            .max(1);
                        self.homes[eh].coins -= day_wage;
                        self.people[i].coins += day_wage;
                        self.homes[home].record_livelihood_income(self.day, day_wage);
                        let kept = self.apply_harvest_property_split(eh, g_amt);
                        self.homes[eh].stock[Good::Grain] += kept;
                        self.property.stats.day_labor_shifts += 1;
                    } else {
                        self.homes[home].stock[Good::Grain] += g_amt;
                    }
                } else if job == Job::Farm && self.people[i].inventory[Good::Grain] > 0.01 {
                    let g_amt = self.people[i].inventory[Good::Grain];
                    let kept = self.apply_harvest_property_split(home, g_amt);
                    self.people[i].inventory[Good::Grain] = kept;
                }
                self.homes[home].stock.deposit(&mut self.people[i].inventory);
                self.check_new_mastery(i, job);
                if witnessed {
                    self.apply_quota_fine(i, amount);
                }
            }
            let p = &mut self.people[i];
            p.needs.social = (p.needs.social - 0.16).max(0.);
        }
        let (prod_wage, prod_n) = self.finish_production_work();
        wage += prod_wage;
        n += prod_n;
        self.finish_service_work();
        self.finish_construction_work();
        let craft_workers = self.craft_shift_ids();
        if self.laws.switches.craft_specialization || self.craft.has_orders() || !craft_workers.is_empty() {
            self.close_craft_day();
        }
        self.farm_shifts(&craft_workers);
        self.public_shifts(&craft_workers);
        self.apply_apprentice_learning();
        for i in 0..self.people.len() {
            if let Some((_, mj)) = self.people[i].law.master {
                self.check_new_mastery(i, mj);
            }
        }
        if n > 0. {
            self.economy.wage += 0.09 * (wage / n - self.economy.wage);
        }
        self.discover_shortfalls(&stock_before);
        self.resource_events();
        self.refresh_growth();
    }
    fn farm_shifts(&mut self, craft_workers: &std::collections::BTreeSet<u32>) {
        if self.season != 0 && self.season != 1 {
            return;
        }
        let n_homes = self.homes.len();
        let mut fields = vec![false; n_homes];
        for i in 0..self.people.len() {
            let p = &self.people[i];
            if p.job != Job::Rest
                || p.law.builder_site.is_some()
                || p.law.active_profession.is_some()
                || craft_workers.contains(&p.id)
                || p.age() < 14.
                || p.needs.health < 0.4
                || self.isolated(p)
            {
                continue;
            }
            let Some(h) = (0..n_homes).find(|&h| {
                !fields[h]
                    && h != p.home
                    && self.homes[h].members > 0
                    && self.homes[h].field_id.is_some()
                    && (0.08..0.94).contains(&self.homes[h].crop)
                    && self.homes[h].coins >= 250 * self.homes[h].members as u64
            }) else {
                break;
            };
            fields[h] = true;
            let shift_pay = ((45.0 * self.economy.wage_multiplier).round() as u64)
                .min(self.homes[h].coins / 8);
            if shift_pay == 0 || self.homes[h].coins < shift_pay {
                continue;
            }
            self.homes[h].coins -= shift_pay;
            self.homes[h].crop = (self.homes[h].crop + 0.028).min(1.);
            self.people[i].coins += shift_pay;
            let ph = self.people[i].home;
            self.homes[ph].record_livelihood_income(self.day, shift_pay);
            self.property.stats.day_labor_shifts += 1;
            self.people[i]
                .plan_reason
                .push_str("; ücretli tarla ırgatlığı");
            self.people[i].needs.energy = (self.people[i].needs.energy - 0.16).max(0.);
            self.economy.work_days += 1;
        }
    }

    pub(crate) fn representatives(&self, present: bool) -> Vec<Option<usize>> {
        let mut reps = vec![None; self.homes.len()];
        for (i, p) in self.people.iter().enumerate() {
            if p.age_days < 14 * DAYS_PER_YEAR
                || self.isolated(p)
                || (present && (!p.market || p.activity != Activity::Trading))
            {
                continue;
            }
            let score = |p: &Person| {
                p.needs.health
                    + 0.20 * p.trade_skill
                    + 0.10 * p.personality.sociability
                    + 0.05 * p.personality.ambition
            };
            if reps[p.home].is_none_or(|j| score(p) > score(&self.people[j])) {
                reps[p.home] = Some(i);
            }
        }
        reps
    }
    fn evening(&mut self, after_market: bool) {
        let dark_streets = !self.light();
        let festival_today = self.laws.festival_day == Some(self.day);
        let mut occ = self.build_outdoor_occupancy();
        let mut plaza_ring_idx = 0usize;
        let mut tavern_ring_idx = 0usize;
        for i in 0..self.people.len() {
            if self.isolated(&self.people[i]) || self.people[i].going.is_some() {
                continue;
            }
            let home_door = self.home_door(self.people[i].home);
            let (mourning, protesting, market, social, stay_safe, wants_pray, prefer_visit) = {
                let p = &self.people[i];
                let mourning = p.law.mourning_until > self.day;
                let protesting = p.law.protesting_until > self.day && p.age() >= 18.0;
                let stay_safe =
                    p.needs.safety < 0.35 && dark_streets && p.personality.risk < 0.55;
                let estranged_temple_pull =
                    if !p.law.estranged.is_empty() && p.personality.devotion > 0.38 {
                        0.12
                    } else {
                        0.0
                    };
                let wants_pray = p.age_days >= 14 * DAYS_PER_YEAR
                    && p.needs.energy > 0.20
                    && (self.laws.services.imam == Some(p.id)
                        || p.needs.meaning
                            < 0.48 + 0.28 * p.personality.devotion + estranged_temple_pull);
                let prefer_visit = p.law.courting.is_some()
                    || (p.age_days >= 14 * DAYS_PER_YEAR
                        && p.needs.energy > 0.22
                        && (self.day + u64::from(p.id)) % 3 == 0);
                (
                    mourning,
                    protesting,
                    p.market,
                    p.social,
                    stay_safe,
                    wants_pray,
                    prefer_visit,
                )
            };
            let goal = if festival_today && after_market && !mourning {
                (self.market, Activity::Celebrating, false)
            } else if protesting && !mourning && (after_market || !market) {
                (self.market, Activity::Protesting, false)
            } else if mourning && (after_market || !market) {
                let place = if self.day % 2 == 0 {
                    self.graveyard_tile
                } else {
                    self.temple
                };
                (place, Activity::Mourning, place == self.temple)
            } else if !after_market && market {
                (self.market, Activity::Trading, false)
            } else if !after_market && !market && wants_pray && !stay_safe {
                (self.temple, Activity::Praying, true)
            } else if after_market && prefer_visit && !stay_safe {
                self.pick_evening_social_target(i).unwrap_or_else(|| {
                    if social {
                        (self.tavern, Activity::Socializing, true)
                    } else {
                        (home_door, Activity::Idle, true)
                    }
                })
            } else if (after_market && social || !after_market && social && !market) && !stay_safe
            {
                (self.tavern, Activity::Socializing, true)
            } else if after_market && wants_pray && !stay_safe {
                (self.temple, Activity::Praying, true)
            } else {
                (home_door, Activity::Idle, true)
            };
            let is_plaza = matches!(
                goal.1,
                Activity::Trading | Activity::Protesting | Activity::Celebrating
            );
            let ring = if is_plaza {
                let r = plaza_ring_idx;
                plaza_ring_idx += 1;
                r
            } else if goal.0 == self.tavern && goal.1 == Activity::Socializing {
                let r = tavern_ring_idx;
                tavern_ring_idx += 1;
                r
            } else {
                0
            };
            self.assign_evening_spot(&mut occ, i, goal.0, goal.1, goal.2, ring);
        }
    }
    fn trade(&mut self) {
        let reps = self.representatives(true);
        // Ortak mutfak ve yakacak için, kasası daralan haneye yetişkinler katkı yapar.
        for p in &mut self.people {
            let h = &mut self.homes[p.home];
            let target = 410 * h.members as u64;
            if h.coins < target {
                let cash_floor = if h.stock.food() < h.members as f32 * 1.5 {
                    100
                } else {
                    400
                };
                let contribution = p.coins.saturating_sub(cash_floor).min(target - h.coins);
                p.coins -= contribution;
                h.coins += contribution;
            }
        }
        self.loans(&reps);
        let town = self.town_public();
        let mut ctx = BotCtx {
            bots: &self.bots,
            bot_of: &self.bot_of_home,
            errors: &mut self.bot_errors,
            town,
            prices: self.economy.base_prices_7(),
            seed: self.seed,
            day: self.day,
            season: self.season,
            weather: self.weather as u8,
        };
        self.economy.world_level = (self.external_coins as f32 / 200_000.0).clamp(0.35, 2.5).powf(0.9);
        self.economy.market(
            &mut self.homes,
            &mut self.people,
            &reps,
            self.day,
            self.season == 3,
            &mut self.laws,
            &mut self.power,
            &mut ctx,
        );
        self.step_caravan();
    }
    fn send_home(&mut self) {
        for i in 0..self.people.len() {
            if !self.jail(&self.people[i])
                && self.people[i].going.is_none()
                && self.people[i].activity != Activity::Sleeping
            {
                let door = self.home_door(self.people[i].home);
                let p = &mut self.people[i];
                Self::depart(
                    &self.map,
                    &mut self.paths,
                    &mut self.movers,
                    i,
                    p,
                    door,
                    Activity::Idle,
                    true,
                );
            }
        }
    }
    fn night(&mut self) {
        self.contacts(false);
        self.progress_health();
        self.step_wounds();
        self.step_livestock_daily();
        self.step_dwellings();
        self.update_daily_needs();
        let doors: Vec<Tile> = (0..self.homes.len()).map(|h| self.home_door(h)).collect();
        for p in &mut self.people {
            if (p.tile == doors[p.home] || p.tile == self.jail) && p.going.is_none() {
                let outdoors = self.homes[p.home].is_outdoors() && p.tile != self.jail;
                p.activity = Activity::Sleeping;
                p.indoors = !outdoors;
                p.bubble = Some(Bubble::Zzz);
                let rest_gain = if outdoors {
                    0.30
                } else if self.homes[p.home].warm {
                    0.51
                } else {
                    0.35
                };
                p.needs.energy = (p.needs.energy + rest_gain).min(1.);
            }
            p.age_days += 1;
        }
        self.record_daily_demography();
        self.record_daily_housing_exposure();
        self.mortality();
        self.close_outbreak();
        if self.day % WEEK == 0 {
            // O9: Okuryazar ebeveynin evde çocuklara sınırlı okuma-yazma aktarımı.
            let literate_parents: Vec<u32> = self
                .people
                .iter()
                .filter(|p| p.age_days >= 16 * DAYS_PER_YEAR && p.law.school_education >= 0.35)
                .map(|p| p.id)
                .collect();
            if !literate_parents.is_empty() {
                for p in &mut self.people {
                    if (6 * DAYS_PER_YEAR..14 * DAYS_PER_YEAR).contains(&p.age_days)
                        && p.law.school_education < 0.32
                        && p.parents
                            .is_some_and(|pars| pars.iter().any(|pid| literate_parents.contains(pid)))
                    {
                        p.law.school_education = (p.law.school_education
                            + 0.0014 * (0.75 + 0.5 * p.personality.curiosity))
                            .min(0.32);
                    }
                }
            }
            self.decay_social_ties();
            self.step_personality_drift();
            self.step_child_intellect_development();
            self.step_jealousy();
            self.step_reconciliation();
            self.step_marital_strain();
            self.step_courtship();
            self.marriages();
            self.foster_lone_children();
            self.births();
            self.step_apprenticeships();
            self.step_inventions();
            let (dep, arr) = (self.events.departures, self.events.arrivals);
            self.step_departure_memory(dep, arr);
            self.step_culture_weekly();
            self.migrate();
            self.step_livestock_weekly();
            self.step_diaspora();
        }
    }

    fn resource_events(&mut self) {
        for (level, thin, down, up) in [
            (
                self.economy.forest.level(),
                &mut self.forest_thin,
                "Orman seyreldi: ağaç yoğunluğu %30’un altına düştü.",
                "Orman yeniden sıklaştı: ağaç yoğunluğu %45’i aştı.",
            ),
            (
                self.economy.fish.level(),
                &mut self.fish_thin,
                "Gölde balık azaldı: stok %30’un altına düştü.",
                "Gölde balık stoku %45’i yeniden aştı.",
            ),
        ] {
            if level < 0.30 && !*thin {
                *thin = true;
                self.chronicle.record(self.day, down);
            } else if level > 0.45 && *thin {
                *thin = false;
                self.chronicle.record(self.day, up);
            }
        }
    }
    /// Eski olum egrisi (karsilastirma kolu, `legacy_mortality_curve`):
    /// Siler + Gompertz-Makeham. `None` = sagkalim;
    /// `Some((neden, kod, hastalik_mi))` = olum.
    fn legacy_death_roll(
        p: &mut Person,
        season: u32,
        has_well: bool,
        has_infirmary: bool,
        has_healer: bool,
        healer_skill: f32,
        virulence: f32,
        mother_mul: f32,
    ) -> Option<(&'static str, usize, bool)> {
        let age = p.age();
        let winter_mul = if season == 3 { 1.22 } else { 1.0 };
        let water_mul = if has_well { 0.93 } else { 1.0 };
        let const_mul = 1.18 - 0.36 * p.genome.constitution;
        // Çocuk gelişimi: hanenin beslenme kalitesi bebek ve çocuk ölümünü etkiler.
        let diet_mul = (1.06 - 0.60 * p.law.diet).clamp(0.90, 1.20);
        // O8: Siler + Gompertz-Makeham yasa ozgu olum yasasi (SF01, SF02, SF03, SF18).
        let early_hazard = if age < 1.0 {
            let base = if p.age_days < 10 { 0.0068 } else { 0.0023 };
            let env = 0.0038 * p.needs.hunger
                + 0.0028 * (0.65 - p.needs.warmth).max(0.0)
                + 0.0020 * (0.50 - p.needs.hygiene).max(0.0);
            (base + env) * const_mul * winter_mul * water_mul * mother_mul * diet_mul
        } else if age < 5.0 {
            let base = 0.00060 * (-0.34 * (age - 1.0)).exp();
            let env = 0.0010 * p.needs.hunger
                + 0.0007 * (0.60 - p.needs.warmth).max(0.0)
                + 0.0006 * (0.45 - p.needs.hygiene).max(0.0);
            (base + env) * const_mul * winter_mul * water_mul * diet_mul
        } else {
            0.0
        };
        let makeham = if age < 5.0 {
            0.0
        } else if age < 15.0 {
            0.000045 * const_mul
        } else {
            0.000080 * const_mul
        };
        let gompertz = 0.000_0036 * (age / 11.0).exp() * const_mul;
        let hunger = 0.036 * (p.needs.hunger - 0.65).max(0.).powi(2);
        let cold = 0.008 * (0.42 - p.needs.warmth).max(0.).powi(2);
        let health = 0.014 * (0.58 - p.needs.health).max(0.).powi(2);
        let sick = Self::disease_risk_detailed(
            p,
            has_infirmary,
            has_healer,
            healer_skill,
            virulence,
            season,
        );
        let total_hazard =
            (early_hazard + makeham + gompertz + hunger + cold + health + sick).min(1.);
        let draw = p.rng.unit();
        if draw >= total_hazard {
            return None;
        }
        if draw < sick {
            return Some(("hastalıktan", 0, true));
        }
        let shares = [early_hazard, makeham + gompertz, hunger, cold, health];
        let bi = (0..5)
            .max_by(|&a, &b| shares[a].total_cmp(&shares[b]))
            .unwrap();
        let (cause, idx) = match bi {
            0 => (
                if age < 1.0 {
                    "bebeklik zayıflığından"
                } else {
                    "çocukluk ateşinden"
                },
                4,
            ),
            1 => ("yaşlılıktan", 5),
            2 => ("açlıktan", 1),
            3 => ("soğuktan", 2),
            _ => ("sağlık sorunları nedeniyle", 3),
        };
        Some((cause, idx, false))
    }

    /// Faz 4 P1: saglik rezervi + kalici asinma (yas egrisi yok).
    /// Rezerv her gun beslenme/barinma/hijyen/bakim ile onarilir, yuk ile tuketilir;
    /// onarilamayan yuk ve yasanmanin kendisi asinmayi buyutur. Olum, rezerv
    /// tukenmesinden ya da akut olaydan dogar. `None` = sagkalim.
    fn natural_death_roll(
        p: &mut Person,
        season: u32,
        has_well: bool,
        has_infirmary: bool,
        has_healer: bool,
        healer_skill: f32,
        virulence: f32,
        mother_mul: f32,
    ) -> Option<(&'static str, usize, bool)> {
        let age = p.age();
        // Eski kayıtlarda rezerv 0 ve bayrak kurulu değilse ilk ölüm adımında
        // 1.0 sayılır (başlatılmamış kabul); bayrak kuruluysa 0.0 gerçek
        // tükenmişliktir ve korunur. İlk adımdan sonra bayrak kurulur.
        let reserve_in = if p.law.health_reserve <= 0.0 && !p.law.health_reserve_init {
            1.0
        } else {
            p.law.health_reserve.max(0.0)
        };
        let constitution = p.genome.constitution;
        let hunger_n = p.needs.hunger;
        let cold_n = (0.62 - p.needs.warmth).max(0.0);
        let hyg_n = (0.50 - p.needs.hygiene).max(0.0);
        let ill_n = if p.law.illness >= 2 {
            1.0
        } else if p.law.illness > 0 {
            0.5
        } else {
            0.0
        };
        let tired_n = (0.55 - p.needs.energy).max(0.0);
        let outdoors_n = if p.indoors { 0.0 } else { 1.0 };
        let resist = 1.20 - 0.40 * constitution;
        // Buyume cagi bedeli: ilk yasta tam, ikinci yasta yarim; sonra sifir.
        // Kucuk beden yuksek gereksinim duyarliligi; bakim ve beslenme iyi
        // degilse hasar hizli birikir. Yas katsayisi degil, fizyolojik yuk ve
        // onarim kapasitesi farkidir.
        let growth_cost = if age < 1.0 {
            0.0075 * (0.5 + hunger_n) + 0.005 * cold_n
        } else if age < 2.0 {
            0.0035 * (0.5 + hunger_n) + 0.0025 * cold_n
        } else {
            0.0
        };
        // Yenidogan gecis yuku (ilk 10 gun): dogumun kendisi fizyolojik sarsintidir;
        // anne bakimi/sutu iyi degilse agirlasir (`mother_mul`: saglikli annede 1,
        // zayifta 1,28, yoksa 1,85). Kademeli yuk, sabit taban degil.
        let transition_cost = if p.age_days < 10 {
            0.0095 * mother_mul
        } else {
            0.0
        };
        let damage = 0.006 * hunger_n.powi(2)
            + 0.010 * cold_n * resist
            + 0.004 * hyg_n
            + 0.010 * ill_n
            + 0.003 * tired_n
            + 0.002 * outdoors_n * cold_n.max(0.15)
            + growth_cost
            + transition_cost;
        let sheltered = p.indoors && p.needs.warmth > 0.55;
        let repair = (0.0065 * (1.0 - hunger_n).max(0.0)
            * (if sheltered { 1.0 } else { 0.35 })
            * (1.0 - 0.7 * ill_n)
            + if has_well { 0.0008 } else { 0.0 })
            * if age < 1.0 {
                0.45
            } else if age < 2.0 {
                0.70
            } else {
                1.0
            };
        let reserve = (reserve_in + repair - damage).clamp(0.0, 1.0);
        // Buyume maliyeti enerji yukudur (rezervi tuketir) ama yaslandirmaz;
        // kalici asinmaya yalniz onarilamayan yikim ve hastalik gecer.
        let wear_unrepaired = (damage - growth_cost - repair).max(0.0);
        let wear = (p.law.wear
            + Self::WEAR_BASE * (1.0 + age / 35.0)
            + 0.40 * wear_unrepaired * (0.3 + age / 80.0)
            + 0.006 * ill_n * if hunger_n > 0.5 { 1.5 } else { 1.0 })
        .max(0.0);
        p.law.health_reserve = reserve;
        p.law.health_reserve_init = true;
        p.law.wear = wear;
        let sick = Self::disease_risk_detailed(
            p,
            has_infirmary,
            has_healer,
            healer_skill,
            virulence,
            season,
        );
        let h_hunger = 0.030 * (hunger_n - 0.65).max(0.0).powi(2);
        let h_cold = 0.032 * (0.45 - p.needs.warmth).max(0.0).powi(2) * resist;
        let h_health = 0.012 * (0.58 - p.needs.health).max(0.0).powi(2);
        let mut h_res = 0.010 * (1.0 - reserve).powi(2);
        // Yorgunluk kirilganligi dogrusal degil hizlanarak artar (K01 eksiklik
        // birikimi): yas katsayisi yok, biriken asinmanin kendisi oldurur.
        // Kırılganlık endeksi (Mitnitski & Rockwood 2005): ölüm riski biriken eksiklikle
        // üstel artar. Yaş değil, aşınmanın kendisi; ileri aşınmada eğri dikleşir
        // (80 yaş civarı ~%8/yıl, 100 yaş civarı ~%30/yıl düzeyine çıkar).
        let frailty = 0.0004 * (9.0 * (wear - 0.40)).exp();
        let mut h_wear = 0.00002 + 0.006 * wear.powf(1.6) + frailty;
        if age < 1.0 {
            h_res *= 3.0 * mother_mul;
            h_wear *= mother_mul;
        } else if age < 5.0 {
            h_res *= 1.5;
        }
        let total_hazard = (h_hunger + h_cold + h_health + h_res + h_wear + sick).min(1.0);
        let draw = p.rng.unit();
        if draw >= total_hazard {
            return None;
        }
        if draw < sick {
            return Some(("hastalıktan", 0, true));
        }
        let shares = [h_hunger, h_cold, h_health, h_res + h_wear];
        let bi = (0..4)
            .max_by(|&a, &b| shares[a].total_cmp(&shares[b]))
            .unwrap();
        let (cause, idx) = match bi {
            0 => ("açlıktan", 1),
            1 => ("soğuktan", 2),
            2 => ("sağlık sorunları nedeniyle", 3),
            _ => (
                if age < 1.0 {
                    "bebeklik zayıflığından"
                } else if age < 5.0 {
                    "çocukluk ateşinden"
                } else if age >= 60.0 {
                    "yaşlılıktan"
                } else {
                    // Biriken aşınma (kırılganlık) öldürdü; "yıpranmadan" "yıpranmadan önce" diye okunuyordu.
                    "bitkinlikten"
                },
                if age < 5.0 { 4 } else { 5 },
            ),
        };
        Some((cause, idx, false))
    }

    fn mortality(&mut self) {
        let mut removed = Vec::new();
        let mut estates = Vec::new();
        let mut property_estates: Vec<crate::sim::laws::DeadPersonEstateInfo> = Vec::new();
        let mut grievers: Vec<(u32, personality::ShockKind)> = Vec::new();
        let mut dead_masters: Vec<(u32, String, Job, f32, String, Vec<u32>)> = Vec::new();
        let mut dead_carriers: Vec<(u32, String, u64)> = Vec::new();
        let mut disease_deaths = 0;
        let has_infirmary = self.has_infirmary();
        let has_well = self.well_bonus() > 0.0;
        let healer_idx = self.active_healer_index();
        let has_healer = healer_idx.is_some();
        let healer_skill = healer_idx
            .map(|hi| self.people[hi].law.ext_skills[crate::person::Profession::Healer as usize])
            .unwrap_or(0.0);
        let virulence = self.laws.outbreak_virulence.max(0.60);
        let season = self.season;
        // O8: Bebekler için annenin hayatta/sağlıklı olup olmadığını önceden hesapla.
        let infant_mother_mul: Vec<f32> = self
            .people
            .iter()
            .map(|p| {
                if p.age_days >= DAYS_PER_YEAR {
                    return 1.0;
                }
                let Some([mother_id, _]) = p.parents else {
                    return 1.0;
                };
                match self.index(mother_id) {
                    Some(mi) if self.people[mi].home == p.home => {
                        if self.people[mi].needs.health < 0.65 || self.people[mi].needs.hunger > 0.45 {
                            1.28
                        } else {
                            1.0
                        }
                    }
                    Some(_) => 1.35,
                    None => 1.85,
                }
            })
            .collect();
        let mut idx_cursor = 0usize;
        // Faz 4 P1: eski Siler/Gompertz eğrisi yalnız karşılaştırma kolunda
        // (`legacy_mortality_curve`); varsayılan yeni rezerv+aşınma mekanizmasıdır.
        let legacy_curve = self.laws.switches.legacy_mortality_curve;
        // Ölen bebeklerin annelerinin emzirmeyi kesmesi için ölüm sonrası kaydı.
        let mut dead_infants: Vec<(u32, Option<[u32; 2]>)> = Vec::new();
        let mut death_notices: Vec<(u32, String, String, u32, u32)> = Vec::new();
        let old_people = std::mem::take(&mut self.people);
        let mut kept_people = Vec::with_capacity(old_people.len());
        for mut p in old_people {
            let mother_mul = infant_mother_mul[idx_cursor];
            idx_cursor += 1;
            let age = p.age();
            // Faz 4 P1: eski Siler/Gompertz egrisi yalniz karsilastirma kolunda
            // (`legacy_mortality_curve`); varsayilan, rezerv + kalici asinma mekanizmasidir.
            let (cause, cause_idx, is_disease) = if legacy_curve {
                let Some(o) = Self::legacy_death_roll(
                    &mut p,
                    season,
                    has_well,
                    has_infirmary,
                    has_healer,
                    healer_skill,
                    virulence,
                    mother_mul,
                ) else {
                    kept_people.push(p);
                    continue;
                };
                o
            } else {
                let Some(o) = Self::natural_death_roll(
                    &mut p,
                    season,
                    has_well,
                    has_infirmary,
                    has_healer,
                    healer_skill,
                    virulence,
                    mother_mul,
                ) else {
                    kept_people.push(p);
                    continue;
                };
                o
            };
            if is_disease {
                disease_deaths += 1;
            }
            self.laws.demography.deaths_by_cause[cause_idx] += 1;
            self.laws.demography.deaths_by_band[demography::age_band(age)] += 1;
            if age < 1.0 {
                self.laws.demography.infant_deaths += 1;
            }
            // P2: ölen bebeğin/çocuğun annesi emzirmeyi keser (süt bağı kaydı kapanır).
            if age < 2.0 {
                dead_infants.push((p.id, p.parents));
            }
            let hid = self.homes[p.home].house_id;
            death_notices.push((p.id, p.name.clone(), cause.to_owned(), hid, p.lineage_id));
            self.burials.push(Burial {
                person: p.id,
                name: p.name.clone(),
                day: self.day,
                graveyard: self.graveyard,
                cause: cause.to_owned(),
            });
            // O6: Teknik bilen kişinin ölümünü kaydet (bilen son kişi öldüyse gerçek unutma denetimi).
            if p.law.known_techniques != 0 {
                dead_carriers.push((p.id, p.name.clone(), p.law.known_techniques));
            }
            // Usta ölümü denetimi (skill > 0.75).
            if let Some((best_job, best_skill)) = Job::WORK
                .into_iter()
                .map(|j| (j, p.skills[j as usize]))
                .max_by(|a, b| a.1.total_cmp(&b.1))
            {
                if best_skill > 0.75 {
                    let proteges: Vec<u32> = p
                        .law
                        .apprentices
                        .iter()
                        .chain(p.law.graduated_apprentices.iter())
                        .filter(|&&(_, j)| j == best_job)
                        .map(|&(id, _)| id)
                        .collect();
                    dead_masters.push((
                        p.id,
                        p.name.clone(),
                        best_job,
                        best_skill,
                        cause.to_owned(),
                        proteges,
                    ));
                }
            }
            let h = &mut self.homes[p.home];
            let share = h.coins / h.members.max(1) as u64;
            h.coins -= share;
            h.members = h.members.saturating_sub(1);
            property_estates.push(crate::sim::laws::DeadPersonEstateInfo {
                person_id: p.id,
                home: p.home,
                house_id: h.house_id,
                spouse: p.spouse,
                children: p.children.clone(),
                inheritance_norm: h.inheritance_norm,
            });
            estates.push((p.home, p.id, p.coins + share, p.spouse, p.children.clone(), p.lineage_id));
            if let Some(sp) = p.spouse {
                grievers.push((sp, personality::ShockKind::BereavementSpouse));
            }
            if let Some([m, f]) = p.parents {
                grievers.push((m, personality::ShockKind::BereavementChild));
                grievers.push((f, personality::ShockKind::BereavementChild));
            }
            self.laws.record_archived_behavior(&p);
            h.stock.deposit(&mut p.inventory);
            self.events.deaths += 1;
            removed.push(p.id);
        }
        self.people = kept_people;
        for (id, name, cause, hid, lineage) in death_notices {
            self.chronicle.append(
                self.day,
                vec![id],
                format!("{name} {cause} öldü."),
                Some(crate::EventKind::Family),
                if lineage != 0 { vec![lineage] } else { Vec::new() },
                Some(hid).filter(|&id| id != 0),
                None,
                None,
                None,
            );
        }
        // P2: ölen bebeğin annesinde emzirme bağı kapanır (sütten kesilme/ayırlık).
        for (_, parents) in dead_infants {
            if let Some([m, _]) = parents {
                if let Some(mi) = self.people.iter().position(|x| x.id == m) {
                    let l = &mut self.people[mi].law;
                    if l.lactating_until > self.day {
                        l.lactating_until = self.day + 7;
                    }
                    l.nursing_intensity *= 0.3;
                }
            }
        }
        for (home, id, estate, spouse, children, lineage) in estates {
            let mut heirs: Vec<_> = children
                .into_iter()
                .filter_map(|id| self.index(id))
                .collect();
            if heirs.is_empty() {
                heirs.extend(spouse.and_then(|id| self.index(id)));
            }
            if heirs.is_empty() {
                self.homes[home].coins += estate;
            } else {
                let n = heirs.len() as u64;
                for (k, i) in heirs.into_iter().enumerate() {
                    self.people[i].coins += estate / n + u64::from((k as u64) < estate % n);
                }
                if estate >= 100 {
                    self.chronicle.append(
                        self.day,
                        vec![id],
                        format!(
                            "{}{} {} akçelik mirası {n} varise pay edildi.",
                            self.name(id),
                            ilgi_eki(self.name(id)),
                            akce(estate as u64)
                        ),
                        Some(crate::EventKind::Title),
                        if lineage != 0 { vec![lineage] } else { Vec::new() },
                        Some(self.homes[home].house_id).filter(|&hid| hid != 0),
                        None,
                        None,
                        None,
                    );
                }
            }
        }
        for _ in 0..disease_deaths {
            self.record_disease_death();
        }
        if !removed.is_empty() {
            self.after_removal(&removed);
            self.settle_property_inheritance(&property_estates);
        }
        self.handle_technique_deaths(&dead_carriers);
        self.handle_master_deaths(&dead_masters);
        for (gid, kind) in grievers {
            if let Some(i) = self.index(gid) {
                if matches!(kind, personality::ShockKind::BereavementSpouse) {
                    let days = self.widow_mourning_days(i);
                    self.people[i].law.widowed_until = self.day + days;
                }
                self.people[i].law.mourning_until = self.day + 6;
                self.people[i].needs.belonging = (self.people[i].needs.belonging - 0.24).max(0.);
                self.people[i].needs.meaning = (self.people[i].needs.meaning - 0.16).max(0.);
                self.people[i].needs.fun = (self.people[i].needs.fun - 0.20).max(0.);
                self.apply_personality_shock(i, kind);
            }
        }
    }

    /// Tek bir kişiyi tam para korunumu, miras, yas ve bilgi kaybı denetimiyle öldürür
    /// (ölümcül kavga ve anne doğum ölümü için).
    pub(in crate::sim) fn kill_person_clean(&mut self, idx: usize, cause: &str) {
        self.kill_person_inner(idx, cause, true);
    }

    /// Ölüm satırı çağıran tarafça (fail adıyla) zaten yazıldıysa kronik tekrarlanmaz.
    pub(in crate::sim) fn kill_person_already_told(&mut self, idx: usize, cause: &str) {
        self.kill_person_inner(idx, cause, false);
    }

    fn kill_person_inner(&mut self, idx: usize, cause: &str, announce: bool) {
        if idx >= self.people.len() {
            return;
        }
        let mut p = self.people.remove(idx);
        let age = p.age();
        self.laws.demography.deaths_by_band[demography::age_band(age)] += 1;
        if age < 1.0 {
            self.laws.demography.infant_deaths += 1;
        }
        // P0: bağımsız ölüm muhasebesi — doğrudan öldürmelerde neden kodu.
        let kill_cause_idx = if cause.contains("doğum") {
            6
        } else if cause.contains("kavga") || cause.contains("darp") || cause.contains("kan ") {
            7
        } else if age < 5.0 {
            4
        } else {
            3
        };
        self.laws.demography.deaths_by_cause[kill_cause_idx] += 1;
        let hid = self.homes[p.home].house_id;
        let lineage = p.lineage_id;
        if announce {
            self.chronicle.append(
                self.day,
                vec![p.id],
                format_args!("{} {} öldü.", p.name, cause),
                Some(crate::EventKind::Family),
                if lineage != 0 { vec![lineage] } else { vec![] },
                Some(hid).filter(|&id| id != 0),
                None,
                None,
                None,
            );
        }
        self.burials.push(Burial {
            person: p.id,
            name: p.name.clone(),
            day: self.day,
            graveyard: self.graveyard,
            cause: cause.to_owned(),
        });
        let dead_carriers = if p.law.known_techniques != 0 {
            vec![(p.id, p.name.clone(), p.law.known_techniques)]
        } else {
            Vec::new()
        };
        let mut dead_masters = Vec::new();
        if let Some((best_job, best_skill)) = Job::WORK
            .into_iter()
            .map(|j| (j, p.skills[j as usize]))
            .max_by(|a, b| a.1.total_cmp(&b.1))
        {
            if best_skill > 0.75 {
                let proteges: Vec<u32> = p
                    .law
                    .apprentices
                    .iter()
                    .chain(p.law.graduated_apprentices.iter())
                    .filter(|&&(_, j)| j == best_job)
                    .map(|&(id, _)| id)
                    .collect();
                dead_masters.push((
                    p.id,
                    p.name.clone(),
                    best_job,
                    best_skill,
                    cause.to_owned(),
                    proteges,
                ));
            }
        }
        let h = &mut self.homes[p.home];
        let share = h.coins / h.members.max(1) as u64;
        h.coins -= share;
        h.members = h.members.saturating_sub(1);
        let prop_estate = crate::sim::laws::DeadPersonEstateInfo {
            person_id: p.id,
            home: p.home,
            house_id: h.house_id,
            spouse: p.spouse,
            children: p.children.clone(),
            inheritance_norm: h.inheritance_norm,
        };
        h.stock.deposit(&mut p.inventory);
        let estate = p.coins + share;
        let mut heirs: Vec<_> = p
            .children
            .iter()
            .filter_map(|&cid| self.index(cid))
            .collect();
        if heirs.is_empty() {
            heirs.extend(p.spouse.and_then(|sid| self.index(sid)));
        }
        if heirs.is_empty() {
            self.homes[p.home].coins += estate;
        } else {
            let n = heirs.len() as u64;
            for (k, hi) in heirs.into_iter().enumerate() {
                self.people[hi].coins += estate / n + u64::from((k as u64) < estate % n);
            }
        }
        let mut grievers: Vec<(u32, personality::ShockKind)> = Vec::new();
        if let Some(sp) = p.spouse {
            grievers.push((sp, personality::ShockKind::BereavementSpouse));
        }
        if let Some([m, f]) = p.parents {
            grievers.push((m, personality::ShockKind::BereavementChild));
            grievers.push((f, personality::ShockKind::BereavementChild));
        }
        self.laws.record_archived_behavior(&p);
        self.events.deaths += 1;
        self.after_removal(&[p.id]);
        self.settle_property_inheritance(&[prop_estate]);
        self.handle_technique_deaths(&dead_carriers);
        self.handle_master_deaths(&dead_masters);
        for (gid, kind) in grievers {
            if let Some(gi) = self.index(gid) {
                if matches!(kind, personality::ShockKind::BereavementSpouse) {
                    let days = self.widow_mourning_days(gi);
                    self.people[gi].law.widowed_until = self.day + days;
                }
                self.people[gi].law.mourning_until = self.day + 6;
                self.people[gi].needs.belonging = (self.people[gi].needs.belonging - 0.24).max(0.);
                self.people[gi].needs.meaning = (self.people[gi].needs.meaning - 0.16).max(0.);
                self.people[gi].needs.fun = (self.people[gi].needs.fun - 0.20).max(0.);
                self.apply_personality_shock(gi, kind);
            }
        }
    }
    fn after_removal(&mut self, removed: &[u32]) {
        self.movers.clear();
        for (index, p) in self.people.iter_mut().enumerate() {
            for id in removed {
                p.trust.remove(id);
            }
            if p.spouse.is_some_and(|s| removed.contains(&s)) {
                p.spouse = None;
            }
            if p.going.is_some() {
                self.movers.push(index);
            }
        }
        self.recount();
        self.forget_residents(removed);
    }
    pub(crate) fn recount(&mut self) {
        for h in &mut self.homes {
            h.members = 0;
        }
        for p in &self.people {
            self.homes[p.home].members += 1;
        }
        let mut emptied_hids = Vec::new();
        for (i, h) in self.homes.iter_mut().enumerate() {
            if h.members == 0 {
                if h.house_id > 0 {
                    emptied_hids.push(h.house_id);
                }
                self.treasury += h.coins;
                h.clear_occupants();
                // Boşalan hane sıradan kasabalıya döner.
                self.bot_of_home[i] = 0;
            }
        }
        if !self.property.plots.is_empty() {
            if !emptied_hids.is_empty() {
                self.property
                    .tenures
                    .retain(|_, t| !emptied_hids.contains(&t.holder_house_id));
                self.property
                    .contracts
                    .retain(|_, c| !emptied_hids.contains(&c.tenant_house_id));
            }
            self.sync_property_views();
        }
    }
    pub(crate) fn close_kin(&self, a: &Person, b: &Person) -> bool {
        let parents = |id: u32| {
            self.pedigree
                .get(&id)
                .copied()
                .or_else(|| self.index(id).and_then(|i| self.people[i].parents))
        };
        let (ap, bp) = (parents(a.id), parents(b.id));
        let grandparents =
            |pp: Option<[u32; 2]>| pp.into_iter().flatten().filter_map(parents).flatten();
        let (ag, bg) = (grandparents(ap), grandparents(bp));
        ap.is_some_and(|pp| pp.contains(&b.id))
            || bp.is_some_and(|pp| pp.contains(&a.id))
            || matches!((ap, bp), (Some(x), Some(y)) if x.iter().any(|id| y.contains(id)))
            || ag.clone().any(|id| {
                id == b.id || bp.is_some_and(|pp| pp.contains(&id)) || bg.clone().any(|g| g == id)
            })
            || bg
                .into_iter()
                .any(|id| id == a.id || ap.is_some_and(|pp| pp.contains(&id)))
    }

    fn marriages(&mut self) {
        let today = self.day;
        let eligible = |p: &Person| {
            p.spouse.is_none()
                && p.age() >= 18.
                && p.needs.health > 0.68
                && p.needs.hunger < 0.45
                && p.law.mourning_until <= today
                && p.law.widowed_until <= today
        };
        for a in 0..self.people.len() {
            let p = &self.people[a];
            if p.sex != crate::Sex::Female || !eligible(p) || self.isolated(p) {
                continue;
            }
            let best = self
                .people
                .iter()
                .enumerate()
                .filter_map(|(b, q)| {
                    if q.sex != Sex::Male
                        || !eligible(q)
                        || self.isolated(q)
                        || q.home == p.home
                        || (p.age() - q.age()).abs() > 17.
                        || p.law.is_estranged(q.id)
                        || self.close_kin(p, q)
                        || !p.law.may_remarry(q.id, p.attitude(q.id).min(q.attitude(p.id)), self.day)
                    {
                        return None;
                    }
                    let bond = 0.5 * (p.attitude(q.id) + q.attitude(p.id));
                    let courting_ready = p
                        .law
                        .courting
                        .is_some_and(|(cid, prog)| cid == q.id && prog >= 2)
                        || q.law
                            .courting
                            .is_some_and(|(cid, prog)| cid == p.id && prog >= 2);
                    // O8 (SF04): Erken modern evlilik örüntüsü — genç yaşta geçim/hane olgunluğu gerekir;
                    // tam bağ (>= 0.99) dışındaki eşleşmelerde geçim ve olgunlaşma eşiği işler.
                    if bond < 0.99 {
                        let min_age = p.age().min(q.age());
                        if min_age < 21.0 && !courting_ready {
                            return None;
                        }
                        let combined_cash = p.coins
                            + q.coins
                            + self.homes[q.home].coins / self.homes[q.home].members.max(1) as u64;
                        if p.age() < 23.0 && combined_cash < 750 {
                            return None;
                        }
                    }
                    // Evlilik kuralı: ya olgunlaşmış flört süreci (progress >= 2) ya da çok güçlü karşılıklı güven.
                    if !courting_ready && bond < 0.52 {
                        return None;
                    }
                    let affinity = 1.
                        - (p.personality.sociability - q.personality.sociability).abs() * 0.45
                        - (p.personality.patience - q.personality.patience).abs() * 0.35
                        - (p.personality.agreeableness - q.personality.agreeableness).abs() * 0.20;
                    let court_bonus = if courting_ready { 0.14 } else { 0.0 };
                    let feud_pen = self.feud_marriage_penalty(p.id, q.id);
                    let score = bond * 0.75
                        + 0.24 * affinity
                        + 0.05 * (q.coins as f32 / 6000.).min(1.)
                        + court_bonus
                        - feud_pen;
                    let threshold = 0.42 - 0.06 * (0.50 - p.needs.belonging).max(0.);
                    (bond >= 0.18 && score > threshold).then_some((b, score))
                })
                .max_by(|a, b| a.1.total_cmp(&b.1));
            let Some((b, _)) = best else {
                continue;
            };
            // O8 (SF04): Yaş-olgunluk hazırlık temposu (yapay yaş duvarı yok; 18-21 yaşta seyrek, 22-27 yaşta yoğun).
            let pair_bond = 0.5
                * (self.people[a].attitude(self.people[b].id)
                    + self.people[b].attitude(self.people[a].id));
            if pair_bond < 0.99 {
                let f_age = self.people[a].age();
                let weekly_ready = if f_age < 22.5 {
                    0.0015
                } else if f_age < 24.5 {
                    0.025
                } else if f_age < 27.0 {
                    0.11
                } else {
                    0.22
                };
                if self.people[a].rng.unit() > weekly_ready {
                    continue;
                }
            }
            let (ha, hb, aid, bid) = (
                self.people[a].home,
                self.people[b].home,
                self.people[a].id,
                self.people[b].id,
            );
            // O4: Yeni evliler ebeveyn evine en yakın boş eve yerleşir; hangi tarafın ailesine
            // yakın olacağı hane normu, ebeveyn bağı, kişilik ve aile imkânından doğar (tek kural değil).
            let (target, chosen_norm) = if self.laws.switches.family_residence {
                let pa = &self.people[a];
                let pb = &self.people[b];
                let parent_trust = |person: &Person| -> f32 {
                    person
                        .parents
                        .map(|pars| {
                            pars.iter()
                                .map(|&pid| person.attitude(pid).max(0.0))
                                .sum::<f32>()
                                * 0.5
                        })
                        .unwrap_or(0.0)
                };
                let norm_pull = 0.38 * (self.homes[hb].residence_norm + self.homes[ha].residence_norm);
                let wa = self.homes[ha].coins as f32;
                let wb = self.homes[hb].coins as f32;
                let wealth_pull = 0.18 * ((wb - wa) / (wa + wb + 500.0));
                let pers_pull = 0.24
                    * ((pb.personality.ambition + pb.personality.devotion)
                        - (pa.personality.ambition + pa.personality.devotion));
                let bond_pull = 0.22 * (parent_trust(pb) - parent_trust(pa));
                let tie = ((spots::spot_hash(self.seed, aid ^ bid.rotate_left(16), self.day, 0x4A1E)
                    & 0xFF) as f32
                    / 255.0
                    - 0.5)
                    * 0.14;
                let groom_side = (norm_pull + wealth_pull + pers_pull + bond_pull + tie) >= 0.0;
                let (anchor_home, other_home) = if groom_side { (hb, ha) } else { (ha, hb) };
                let anchor_door = self.home_door(anchor_home);
                let other_door = self.home_door(other_home);
                let empty_near = (0..self.homes.len())
                    .filter(|&h| self.is_available_for_new_home(h))
                    .min_by_key(|&h| {
                        let d = self.home_door(h);
                        (self.distance(d, anchor_door), self.distance(d, other_door), h)
                    });
                // O4 + SF06: Genç çiftin müstakil birikimi mütevazıysa ve kök evde yer varsa
                // önce ebeveyn ocağına katılır; birikimi yeterliyse veya kök ev doluysa en yakın boş eve geçer.
                let couple_cash = pa.coins + pb.coins;
                let prefer_stem = self.homes[anchor_home].members + 1 <= 7 && couple_cash < 3_800;
                let picked = if prefer_stem {
                    Some(anchor_home)
                } else {
                    empty_near.or_else(|| {
                        [anchor_home, other_home]
                            .into_iter()
                            .filter(|&h| self.homes[h].members < self.homes[h].capacity)
                            .next()
                    })
                };
                let base_norm = 0.5 * (self.homes[ha].residence_norm + self.homes[hb].residence_norm);
                let next_norm = (base_norm * 0.75 + if groom_side { 0.18 } else { -0.18 }).clamp(-0.9, 0.9);
                (picked, next_norm)
            } else {
                let picked = (0..self.homes.len())
                    .find(|&h| self.is_available_for_new_home(h))
                    .or_else(|| {
                        [ha, hb]
                            .into_iter()
                            .filter(|&h| self.homes[h].members < self.homes[h].capacity)
                            .min_by_key(|&h| self.homes[h].members)
                    });
                (picked, 0.0)
            };
            let Some(home) = target else {
                continue;
            };
            // Bakmakla yükümlü olunan çocuklar ebeveynle birlikte taşınır; yeni ocakta
            // hepsine yer yoksa bu evlilik şimdilik olmaz (dul ebeveyn çocuğunu bırakmaz).
            let followers: Vec<usize> = [a, b]
                .into_iter()
                .filter(|&i| self.people[i].home != home)
                .flat_map(|i| self.minor_followers(i))
                .collect();
            let movers = [a, b].into_iter().filter(|&i| self.people[i].home != home).count();
            if !followers.is_empty()
                && self.homes[home].members + movers + followers.len() > self.homes[home].capacity
            {
                continue;
            }
            // Damadın hane botu evliliği veto edebilir (0 = ret).
            let vetoed = {
                let (bond, affin) = {
                    let (pa, pb) = (&self.people[a], &self.people[b]);
                    (
                        0.5 * (pa.attitude(pb.id) + pb.attitude(pa.id)),
                        1. - (pa.personality.sociability - pb.personality.sociability).abs() * 0.45
                            - (pa.personality.patience - pb.personality.patience).abs() * 0.35
                            - (pa.personality.agreeableness - pb.personality.agreeableness).abs()
                                * 0.20,
                    )
                };
                let town = self.town_public();
                let mut ctx = BotCtx {
                    bots: &self.bots,
                    bot_of: &self.bot_of_home,
                    errors: &mut self.bot_errors,
                    town,
                    prices: self.economy.base_prices_7(),
                    seed: self.seed,
                    day: self.day,
                    season: self.season,
                    weather: self.weather as u8,
                };
                let bh = self.people[b].home;
                consult(
                    &mut ctx,
                    DecisionKind::Marriage as u32,
                    &mut self.people[b],
                    &mut self.homes[bh],
                    |io| {
                        io.payload_u[0] = aid;
                        io.payload_f[0] = bond;
                        io.payload_f[1] = affin;
                    },
                )
                .is_some_and(|(v, _)| v == 0)
            };
            if vetoed {
                continue;
            }
            // Boş eve taşınan çift, kadının köken hanesinin botunu devralır.
            self.inherit_house_bot(ha, home);
            if self.people[a].going.is_some() || self.people[b].going.is_some() {
                continue;
            }
            let (aname, bname) = (self.people[a].name.clone(), self.people[b].name.clone());
            let marriage_reason = if self.laws.switches.causal_trace {
                let (pa, pb) = (&self.people[a], &self.people[b]);
                let bond = 0.5 * (pa.attitude(bid) + pb.attitude(aid)).max(0.0);
                let affin = (1.
                    - (pa.personality.sociability - pb.personality.sociability).abs() * 0.45
                    - (pa.personality.patience - pb.personality.patience).abs() * 0.35
                    - (pa.personality.agreeableness - pb.personality.agreeableness).abs() * 0.20)
                    .max(0.0);
                let courted = pa.law.courting.is_some_and(|(cid, _)| cid == bid)
                    || pb.law.courting.is_some_and(|(cid, _)| cid == aid);
                let belong_pull = (0.65 - 0.5 * (pa.needs.belonging + pb.needs.belonging)).max(0.0);
                let wealth_pull = 0.08 * (pb.coins as f32 / 6000.).min(1.0);
                let tr_a = causal::build_trace(
                    self.day,
                    CausalKind::Marriage,
                    format!("{bname} ile evlendi"),
                    &[
                        ("karşılıklı güven", bond * 0.75),
                        ("kişilik uyumu", 0.24 * affin),
                        ("olgunlaşmış flört", if courted { 0.18 } else { 0.0 }),
                        ("aidiyet ihtiyacı", belong_pull * 0.40),
                        ("geçim güvencesi", wealth_pull),
                    ],
                );
                let phrase = tr_a.factors_phrase();
                let tr_b = causal::build_trace(
                    self.day,
                    CausalKind::Marriage,
                    format!("{aname} ile evlendi"),
                    &[
                        ("karşılıklı güven", bond * 0.75),
                        ("kişilik uyumu", 0.24 * affin),
                        ("olgunlaşmış flört", if courted { 0.18 } else { 0.0 }),
                        ("aidiyet ihtiyacı", belong_pull * 0.40),
                    ],
                );
                let decision = Some(tr_a.clone());
                self.people[a].law.push_decision(tr_a);
                self.people[b].law.push_decision(tr_b);
                Some((phrase, decision))
            } else {
                None
            };
            let (marriage_reason, marriage_decision) = match marriage_reason {
                Some((phrase, decision)) => (Some(phrase), decision),
                None => (None, None),
            };
            let was_empty = self.homes[home].members == 0;
            if was_empty {
                self.homes[home].residence_norm = chosen_norm;
                self.homes[home].house_id = self.next_fresh_house_id();
                self.homes[home].inheritance_norm = self.homes[hb].inheritance_norm;
            }
            // SF04: Kurucu olmayan kadının ilk evlenme yaşını kaydet.
            if !self.people[a].law.ever_married && self.people[a].parents.is_some() {
                self.laws.demography.first_marriage_female_age_sum += f64::from(self.people[a].age());
                self.laws.demography.first_marriage_female_count += 1;
            }
            self.people[a].law.ever_married = true;
            self.people[b].law.ever_married = true;
            self.record_structured(
                self.day,
                vec![aid, bid],
                format_args!("{aname} ile {bname} evlendi."),
                Some(crate::EventKind::Family),
                Some(self.homes[home].house_id).filter(|&id| id != 0),
                None,
                marriage_reason,
                marriage_decision,
            );
            // C3: evlilik iki hanenin fiilî ziyaretiyle köprü kurar (fikir dayatması yok).
            if self.laws.switches.culture_networks {
                self.culture_record_contact(aid, bid);
                self.culture_record_contact(bid, aid);
            }
            self.people[a]
                .law
                .push_romance(format!("{}. gün: {bname} ile evlendi", self.day + 1));
            self.people[b]
                .law
                .push_romance(format!("{}. gün: {aname} ile evlendi", self.day + 1));
            let surname = self.people[b].surname;
            let surname_text = self.surname_text(surname).to_owned();
            let a_first = self.people[a].name.split_whitespace().next().unwrap_or("").to_owned();
            let a_old_surname = self.surname_text(self.people[a].surname).to_owned();
            let target_name = format!("{a_first} {surname_text}");
            let name_taken = self
                .people
                .iter()
                .enumerate()
                .any(|(idx, q)| idx != a && q.name == target_name);
            let married_name = if name_taken && a_old_surname != surname_text {
                format!("{a_first} {a_old_surname}-{surname_text}")
            } else {
                target_name
            };
            let target_door = self.home_door(home);
            let mut dowry_from: Vec<(usize, usize)> = Vec::new();
            for (i, other) in [(a, bid), (b, aid)] {
                let p = &mut self.people[i];
                p.spouse = Some(other);
                p.law.married_day = self.day;
                p.law.courting = None;
                p.remember(self.day, other, Interaction::Marriage, 0.27);
                p.needs.belonging = (p.needs.belonging + 0.28).min(1.);
                p.needs.fun = (p.needs.fun + 0.15).min(1.);
                p.needs.meaning = (p.needs.meaning + 0.10).min(1.);
                p.needs.status = (p.needs.status + 0.06).min(1.);
                p.bubble = Some(Bubble::Heart);
                if i == a && p.surname != surname {
                    p.name = married_name.clone();
                    p.surname = surname;
                }
                if p.home != home {
                    dowry_from.push((i, p.home));
                    let old = &mut self.homes[p.home];
                    let dowry = old.coins / (old.members.max(1) as u64 * 2);
                    old.coins -= dowry;
                    let grain = old.stock.take(
                        Good::Grain,
                        (old.stock[Good::Grain] / old.members.max(1) as f32).min(18.),
                    );
                    let wood = old.stock.take(Good::Wood, 3.);
                    self.homes[home].coins += dowry;
                    self.homes[home].stock[Good::Grain] += grain;
                    self.homes[home].stock[Good::Wood] += wood;
                    p.home = home;
                    p.household = home as u32;
                    p.tile = target_door;
                }
            }
            for &k in &followers {
                let c = &mut self.people[k];
                c.home = home;
                c.household = home as u32;
                c.tile = target_door;
            }
            // Çeyiz sürüsü: baba evinin hayvan servetinden pay gelinle (ya da damatla) gider.
            for (i, from) in dowry_from {
                if let Some(what) = self.dowry_animals(from, home) {
                    let id = self.people[i].id;
                    let nm = self.name(id).to_string();
                    self.chronicle.record_actors(
                        self.day,
                        vec![id],
                        format!("{nm}, çeyiz olarak {what} ile yeni evine geçti."),
                    );
                }
            }
            self.recount();
            if was_empty {
                self.assign_miri_house_tenure(home);
                self.sync_property_views();
            }
        }
    }
    /// Kişiyle aynı evde yaşayan, 16 yaşından küçük ve evde başka ebeveyni kalmayan çocukları.
    /// Ebeveyn başka ocağa geçerken bunlar onunla gider.
    fn minor_followers(&self, i: usize) -> Vec<usize> {
        let p = &self.people[i];
        let home = p.home;
        p.children
            .iter()
            .filter_map(|&cid| self.index(cid))
            .filter(|&ci| {
                let c = &self.people[ci];
                c.home == home
                    && c.age_days < 16 * DAYS_PER_YEAR
                    && !c.parents.is_some_and(|pars| {
                        pars.iter().any(|&pid| {
                            pid != p.id && self.index(pid).is_some_and(|pi| self.people[pi].home == home)
                        })
                    })
            })
            .collect()
    }

    /// Eşini kaybedenin evliliğe kapalı kaldığı yas süresi (gün). Sabit bir süre atanmaz:
    /// bağlılık (evlilik süresi ve sadakat) uzatır, bakılacak küçük çocuk ve geçim baskısı kısaltır
    /// (erken modern dul/dul erkek yeniden evliliği: geçim ve çocuk bakımı belirleyici).
    fn widow_mourning_days(&self, i: usize) -> u64 {
        let p = &self.people[i];
        let married_years =
            self.day.saturating_sub(p.law.married_day) as f32 / DAYS_PER_YEAR as f32;
        let attach = (married_years / 15.0).clamp(0.2, 1.0);
        let devotion = 0.4 + 0.6 * p.personality.devotion;
        let young_kids = p
            .children
            .iter()
            .filter_map(|&c| self.index(c))
            .filter(|&c| self.people[c].home == p.home && self.people[c].age_days < 10 * DAYS_PER_YEAR)
            .count();
        let need = if young_kids > 0 { 0.6 } else { 1.0 };
        (6.0 + 36.0 * attach * devotion * need).round() as u64
    }

    /// Yetişkini kalmamış (herkes 16 yaşından küçük) haneler: çocuklar önce yakın akrabanın,
    /// yoksa geçimi yerinde komşu bir ailenin yanına alınır. Ocağın kesesi ve erzakı onlarla gider;
    /// tapu ve hayvanlar boşalan hane yasasıyla yeni haneye geçer.
    fn foster_lone_children(&mut self) {
        let adult = |p: &Person| p.age_days >= 16 * DAYS_PER_YEAR;
        for from in 0..self.homes.len() {
            if self.homes[from].members == 0 {
                continue;
            }
            let kids: Vec<usize> = (0..self.people.len()).filter(|&i| self.people[i].home == from).collect();
            if kids.is_empty() || kids.iter().any(|&i| adult(&self.people[i])) {
                continue;
            }
            let need = kids.len();
            let mut best: Option<(usize, bool, f32)> = None;
            for to in 0..self.homes.len() {
                let h = &self.homes[to];
                if to == from || h.members == 0 || h.members + need > h.capacity {
                    continue;
                }
                let adults: Vec<&Person> = self.people.iter().filter(|q| q.home == to && adult(q)).collect();
                if adults.is_empty() || adults.iter().all(|q| self.isolated(q) || self.jail(q)) {
                    continue;
                }
                let kin = adults
                    .iter()
                    .any(|q| kids.iter().any(|&k| self.close_kin(&self.people[k], q)));
                let food_pc = h.stock.food() / h.members as f32;
                let warmth = adults.iter().map(|q| q.personality.generosity).fold(0.0f32, f32::max);
                let room = (h.capacity - h.members - need) as f32;
                let score = food_pc.min(6.0) * 0.5 + warmth + 0.1 * room;
                let better = match best {
                    None => true,
                    Some((_, bk, bs)) => (kin && !bk) || (kin == bk && score > bs),
                };
                if better {
                    best = Some((to, kin, score));
                }
            }
            let Some((to, kin, _)) = best else {
                continue;
            };
            let coins = std::mem::take(&mut self.homes[from].coins);
            self.homes[to].coins += coins;
            let mut stock = std::mem::take(&mut self.homes[from].stock);
            self.homes[to].stock.deposit(&mut stock);
            let door = self.home_door(to);
            let names: Vec<String> = kids.iter().map(|&k| self.people[k].name.clone()).collect();
            let ids: Vec<u32> = kids.iter().map(|&k| self.people[k].id).collect();
            for &k in &kids {
                let c = &mut self.people[k];
                c.home = to;
                c.household = to as u32;
                c.tile = door;
            }
            let host = self
                .people
                .iter()
                .filter(|q| q.home == to && adult(q))
                .max_by(|x, y| x.age_days.cmp(&y.age_days))
                .map(|q| q.name.clone())
                .unwrap_or_default();
            let plural = names.len() > 1;
            let who = match names.split_last() {
                Some((last, rest)) if !rest.is_empty() => format!("{} ve {last}", rest.join(", ")),
                _ => names.join(""),
            };
            let how = match (kin, plural) {
                (true, false) => "akrabası",
                (true, true) => "akrabaları",
                (false, false) => "komşusu",
                (false, true) => "komşuları",
            };
            let verb = if plural { "alındılar" } else { "alındı" };
            self.chronicle.record_actors(
                self.day,
                ids,
                format_args!("Ocağında büyüğü kalmayan {who}, {how} {host} hanesinin yanına {verb}."),
            );
            self.recount();
        }
    }

    fn births(&mut self) {
        // Faz 4 P2: varsayilan yeni mekanizma; eski sabit kapilar yalniz
        // karsilastirma kolunda (`legacy_birth_gates`).
        if !self.laws.switches.legacy_birth_gates {
            self.births_natural();
            return;
        }
        self.births_legacy();
    }

    /// Eski sabit kapili dogum yasasi (karsilastirma kolu, `legacy_birth_gates`).
    fn births_legacy(&mut self) {
        let year = u64::from(DAYS_PER_YEAR);
        let len = self.people.len();
        let midwife_idx = self.active_healer_index();
        let min_mother_health = if midwife_idx.is_some() { 0.62 } else { 0.66 };
        let mut maternal_deaths: Vec<u32> = Vec::new();
        for i in 0..len {
            let p = &self.people[i];
            let home = p.home;
            let mother_age = p.age();
            // O8 (SF05): Emzirme aralığı — son çocuk hayattaysa 2 yıl, bebek öldüyse 1 yıl.
            let last_child_alive = p
                .children
                .last()
                .is_some_and(|&cid| self.index(cid).is_some());
            let min_spacing = if last_child_alive { year * 2 } else { year };
            if p.sex != crate::Sex::Female
                || !(Self::FIRST_BIRTH_AGE as f32..44.).contains(&mother_age)
                || p.needs.hunger > 0.34
                || p.needs.health < min_mother_health
                || self.homes[home].members >= self.homes[home].capacity
                || self.homes[home].stock.food() < self.homes[home].members as f32 * 1.15
                || p.last_birth.is_some_and(|d| self.day - d < min_spacing)
            {
                continue;
            }
            let Some(spouse) = p.spouse else {
                continue;
            };
            let Ok(j) = self.people.binary_search_by_key(&spouse, |p| p.id) else {
                continue;
            };
            let q = &self.people[j];
            if self.isolated(p)
                || self.isolated(q)
                || q.spouse != Some(p.id)
                || q.home != home
                || q.needs.health < 0.60
                || q.needs.hunger > 0.40
                || q.age() >= 64.
            {
                continue;
            }
            let living_children = p
                .children
                .iter()
                .filter(|&&cid| self.index(cid).is_some())
                .count();
            let age_fec = if mother_age < 31.0 {
                1.0
            } else {
                (1.0 - (mother_age - 31.0) / 15.0).max(0.15)
            };
            let desire = age_fec
                * (0.58 + 0.42 * p.attitude(q.id))
                * (1.0 - 0.11 * living_children as f32).max(0.20);
            if self.people[i].rng.unit() > desire * 0.16 {
                continue;
            }
            let sex = if self.people[i].rng.index(2) == 0 {
                crate::Sex::Female
            } else {
                Sex::Male
            };
            let mother_id = self.people[i].id;
            let mother_health = self.people[i].needs.health;
            let mut baby = self.person(home, sex, 0, self.people[i].surname);
            baby.inherit(&self.people[i], &self.people[j]);
            baby.law.parent_wealth_rank = Some(self.household_wealth_percentile(home));
            self.pedigree
                .insert(baby.id, [self.people[i].id, self.people[j].id]);
            self.people[i].last_birth = Some(self.day);
            self.people[i].children.push(baby.id);
            self.people[j].children.push(baby.id);
            for k in [i, j] {
                self.people[k].needs.belonging = (self.people[k].needs.belonging + 0.20).min(1.);
                self.people[k].needs.meaning = (self.people[k].needs.meaning + 0.15).min(1.);
            }
            // Ebe / şifacı doğum komplikasyon riskini sınırlı azaltır (O2 + O8).
            let midwife_mul = if let Some(mi) = midwife_idx {
                self.people[i].needs.health = (self.people[i].needs.health - 0.025).max(0.25);
                let fee = self.homes[home]
                    .coins
                    .saturating_sub(80 * self.homes[home].members as u64)
                    .min(20);
                self.homes[home].coins -= fee;
                self.people[mi].coins += fee;
                let mid = self.people[mi].id;
                self.people[i].remember(self.day, mid, Interaction::Treatment, 0.08);
                0.85
            } else {
                self.people[i].needs.health = (self.people[i].needs.health - 0.070).max(0.20);
                1.0
            };
            // O8: Doğumda anne ölümü (sanayi öncesi ~%1,0–1,5; yaşlılık ve zayıflıkta yükselir).
            let mmr = (0.011
                + 0.014 * (0.76 - mother_health).max(0.0)
                + if mother_age > 38.0 { 0.006 } else { 0.0 })
                * midwife_mul;
            if self.people[i].rng.unit() < mmr {
                maternal_deaths.push(mother_id);
            }
            self.laws.demography.live_births += 1;
            if let Some(fb) = demography::fertile_band(mother_age) {
                self.laws.demography.births_by_mother_band[fb] += 1;
            }
            let hid = self.homes[home].house_id;
            let actors = vec![self.people[i].id, self.people[j].id, baby.id];
            let line = format!(
                "{} ile {} çiftinin çocuğu {} doğdu.",
                self.people[i].name, self.people[j].name, baby.name
            );
            self.people.push(baby);
            self.record_structured(
                self.day,
                actors,
                line,
                Some(crate::EventKind::Family),
                Some(hid).filter(|&id| id != 0),
                None,
                None,
                None,
            );
            self.homes[home].members += 1;
            self.events.births += 1;
        }
        for mid in maternal_deaths {
            if let Some(mi) = self.index(mid) {
                self.laws.demography.maternal_deaths += 1;
                self.kill_person_clean(mi, "doğum sırasında");
            }
        }
    }
    /// Yasa gore yas egrisi (sert sinir degil, kademeli dogurganlik).
    /// 13'ten once ve 52'den sonra sifir; 20-33 arasi tam verim.
    fn age_fertility(age: f32) -> f32 {
        if age < 13.0 || age >= 52.0 {
            0.0
        } else if age < 17.0 {
            0.25 * (age - 13.0) / 4.0
        } else if age < 33.0 {
            1.0
        } else if age < 47.0 {
            (1.0 - (age - 33.0) / 14.0 * 0.85).max(0.08)
        } else {
            0.08 * (52.0 - age) / 5.0
        }
    }

    /// Vadesi gelen gebeligi cozer: dusuk/olu dogum ya da canli dogum.
    /// Canli dogum mutlaka bu kaydin vadesinde olur; kayitsiz dogum yoktur.
    fn resolve_pregnancy(&mut self, i: usize, midwife_idx: Option<usize>, lact_days: u64) {
        let day = self.day;
        let (health, reserve, hunger, age, _home) = {
            let p = &self.people[i];
            (
                p.needs.health,
                p.law.health_reserve.max(0.0),
                p.needs.hunger,
                p.age(),
                p.home,
            )
        };
        let mut loss_p = 0.05
            + 0.12 * (0.70 - health).max(0.0)
            + 0.10 * (1.0 - reserve)
            + if hunger > 0.60 { 0.10 } else { 0.0 };
        if age < 16.0 || age > 44.0 {
            loss_p += 0.08;
        }
        let loss = self.people[i].rng.unit() < loss_p.clamp(0.0, 0.9);
        // Gebelik kaydi her durumda kapanir.
        self.people[i].law.gestation_due = None;
        self.people[i].law.gestation_start = None;
        if loss {
            self.laws.demography.pregnancy_losses += 1;
            self.laws.demography.birth_gate_hits[6] += 1;
            self.people[i].law.nursing_intensity = 0.0;
            self.people[i].law.gestation_father_id = None;
            self.people[i].law.gestation_father_genome = None;
            if self.laws.switches.causal_trace {
                let tr = causal::build_trace(
                    day,
                    CausalKind::Birth,
                    "Gebelik kaybı",
                    &[
                        ("anne sağlık yükü", (0.70 - health).max(0.0) * 1.4),
                        ("beslenme yükü", (hunger - 0.40).max(0.0)),
                        ("beden yorgunluğu", (1.0 - reserve) * 0.8),
                    ],
                );
                // Kronikte pay yüzdesi değil yalnız etken adları (yüzde, annenin
                // durumu sanılıyordu); yüzdeli iz kişinin karar geçmişinde kalır.
                let phrase = tr
                    .factors
                    .iter()
                    .map(|f| f.label.as_str())
                    .collect::<Vec<_>>()
                    .join(", ");
                self.people[i].law.push_decision(tr);
                let name = self.people[i].name.clone();
                let id = self.people[i].id;
                let line = if phrase.is_empty() {
                    format!("{name}{} gebeliği düşükle sonlandı.", ilgi_eki(&name))
                } else {
                    format!("{name}{} gebeliği düşükle sonlandı ({phrase}).", ilgi_eki(&name))
                };
                self.chronicle.record_actors(day, vec![id], line);
            } else {
                let name = self.people[i].name.clone();
                let id = self.people[i].id;
                self.chronicle.record_actors(
                    day,
                    vec![id],
                    format_args!("{name}{} gebeliği düşükle sonlandı.", ilgi_eki(&name)),
                );
            }
            return;
        }
        self.deliver_live_birth(i, midwife_idx, lact_days);
    }

    /// Kaydi vadesi gelmis gebeligin canli dogum olayi (tek dogum yolu).
    fn deliver_live_birth(&mut self, i: usize, midwife_idx: Option<usize>, lact_days: u64) {
        let day = self.day;
        let home = self.people[i].home;
        let mother_age = self.people[i].age();
        let mother_health = self.people[i].needs.health;
        let mother_reserve = self.people[i].law.health_reserve.max(0.0);
        let spouse = self.people[i].spouse;
        // Biyolojik baba önceliklidir: anne yeniden evlense veya baba ölse bile
        // gebelik kaydındaki kimlik korunur. Kayıt yoksa güncel eşe düşülür.
        let stored_father = self.people[i].law.gestation_father_id;
        let stored_genome = self.people[i].law.gestation_father_genome;
        let father_j = stored_father
            .and_then(|fid| self.index(fid))
            .or_else(|| {
                spouse.and_then(|sid| {
                    self.people.binary_search_by_key(&sid, |p| p.id).ok()
                })
            });
        let sex = if self.people[i].rng.index(2) == 0 {
            crate::Sex::Female
        } else {
            Sex::Male
        };
        let mother_id = self.people[i].id;
        let mut baby = self.person(home, sex, 0, self.people[i].surname);
        // Bebek fizyolojisi anneden ve dogumdan; dusuk rezervle baslar (dogum
        // maliyeti): ilk gunler en savunmasiz donemdir. Saglikli dogum secilimi yok.
        baby.law.health_reserve = (0.45 + 0.30 * mother_reserve).clamp(0.0, 1.0);
        baby.law.wear = 0.0;
        if let Some(j) = father_j {
            baby.inherit(&self.people[i], &self.people[j]);
        } else if let Some(g) = stored_genome {
            // Baba kayıtlarda yok (öldü/gitti): saklanan genomla kalıtım sürer.
            baby.inherit_from_genome(&self.people[i], stored_father.unwrap_or(mother_id), g);
        } else {
            baby.inherit(&self.people[i], &self.people[i]);
        }
        baby.law.health_reserve = (0.45 + 0.30 * mother_reserve).clamp(0.0, 1.0);
        baby.law.parent_wealth_rank = Some(self.household_wealth_percentile(home));
        self.pedigree.insert(
            baby.id,
            [
                mother_id,
                father_j
                    .map(|j| self.people[j].id)
                    .or(stored_father)
                    .unwrap_or(mother_id),
            ],
        );
        // Ölçüm (davranışa karışmaz): doğum aralığı ve ilk doğum yaşı.
        {
            let dem = &mut self.laws.demography;
            if self.people[i].children.is_empty() {
                dem.first_birth_age_sum += f64::from(mother_age);
                dem.first_birth_count += 1;
            } else if let Some(prev) = self.people[i].last_birth.filter(|&d| d > 0) {
                let bin = (day.saturating_sub(prev) / 10).min(31) as usize;
                dem.birth_interval_hist[bin] += 1;
            }
        }
        self.people[i].last_birth = Some(day);
        self.people[i].children.push(baby.id);
        if let Some(j) = father_j {
            self.people[j].children.push(baby.id);
        }
        for k in [i] {
            self.people[k].needs.belonging = (self.people[k].needs.belonging + 0.20).min(1.);
            self.people[k].needs.meaning = (self.people[k].needs.meaning + 0.15).min(1.);
        }
        // Gebelik kaydı kapandı (sağ kalan annede baba kaydı da temizlenir).
        self.people[i].law.gestation_father_id = None;
        self.people[i].law.gestation_father_genome = None;
        if let Some(j) = father_j {
            self.people[j].needs.belonging = (self.people[j].needs.belonging + 0.20).min(1.);
            self.people[j].needs.meaning = (self.people[j].needs.meaning + 0.15).min(1.);
        }
        // Emzirme baslar: dogumda sag kalan, erisilebilir cocuk + uygun anne.
        self.people[i].law.lactating_until = day + lact_days;
        self.people[i].law.nursing_intensity = 1.0;
        // Ebe/dogum destegi riski sinirli azaltir; yardim erisimi ayri durumdur.
        let midwife_mul = if let Some(mi) = midwife_idx {
            self.people[i].needs.health = (self.people[i].needs.health - 0.025).max(0.25);
            let fee = self.homes[home]
                .coins
                .saturating_sub(80 * self.homes[home].members as u64)
                .min(20);
            self.homes[home].coins -= fee;
            self.people[mi].coins += fee;
            let mid = self.people[mi].id;
            self.people[i].remember(day, mid, Interaction::Treatment, 0.08);
            0.85
        } else {
            self.people[i].needs.health = (self.people[i].needs.health - 0.070).max(0.20);
            1.0
        };
        // Anne olumu: rezerv ve yas agirlikli; yardim carpanli.
        let mmr = (0.008
            + 0.012 * (0.76 - mother_health).max(0.0)
            + 0.010 * (1.0 - mother_reserve)
            + if mother_age > 38.0 { 0.006 } else { 0.0 })
            * midwife_mul;
        let maternal_death = self.people[i].rng.unit() < mmr;
        let maternal_id = self.people[i].id;
        self.laws.demography.live_births += 1;
        if let Some(fb) = demography::fertile_band(mother_age) {
            self.laws.demography.births_by_mother_band[fb] += 1;
        }
        // Doğum bir karar değil; nedenler gebelik başlangıcındaki karar izinde
        // ("Gebelik başlangıcı") durur. Kronik satırı sade ve adlıdır.
        {
            let mname = self.people[i].name.clone();
            let line = match father_j {
                Some(j) => format!(
                    "{mname} ile {} çiftinin çocuğu {} dünyaya geldi.",
                    self.people[j].name, baby.name
                ),
                None => format!("{} dünyaya geldi (annesi {mname}).", baby.name),
            };
            // Anne, (varsa) baba, bebek: bebek hep sonda (hikâye eleği buna dayanır).
            let mut actors = vec![mother_id];
            actors.extend(father_j.map(|j| self.people[j].id));
            actors.push(baby.id);
            let hid = self.homes[home].house_id;
            self.people.push(baby);
            self.record_structured(
                day,
                actors,
                line,
                Some(crate::EventKind::Family),
                Some(hid).filter(|&id| id != 0),
                None,
                None,
                None,
            );
        }
        self.homes[home].members += 1;
        self.events.births += 1;
        if maternal_death {
            if let Some(mi) = self.index(maternal_id) {
                self.laws.demography.maternal_deaths += 1;
                self.kill_person_clean(mi, "doğum sırasında");
            }
        }
    }

    /// Faz 4 P2: gebelik kaydi + emzirme amenoresi/enerji dengesi + gebelik kaybi +
    /// cift niyeti (hane karari). Sabit yas/gida/aralik kapilari davranisa
    /// karismaz; yalniz olcum sayaçlarina yansir.
    fn births_natural(&mut self) {
        const GESTATION_DAYS: u64 = 45;
        const LACTATION_DAYS: u64 = 120;
        let midwife_id = self.active_healer_index().map(|idx| self.people[idx].id);
        let day = self.day;
        // 1) Vadesi gelen gebelikler cozulur. Kimlikle takip edilir: dogumda anne
        //    ölümü listeyi kaydırsa da yanlış kişiye doğum veya ebe ödemesi yapılmaz.
        let mut due: Vec<u32> = Vec::new();
        for p in self.people.iter() {
            if p.law.gestation_due.is_some_and(|d| day >= d) {
                due.push(p.id);
            }
        }
        for id in due {
            if let Some(i) = self.index(id) {
                if self.people[i].law.gestation_due.is_some_and(|d| day >= d) {
                    let midwife_idx = midwife_id.and_then(|mid| self.index(mid));
                    self.resolve_pregnancy(i, midwife_idx, LACTATION_DAYS);
                }
            }
        }
        // 2) Emzirme surdurme: bebek yoksa ya da anne tukendiyse erken kesilir.
        //    Takvim sifirlamasi yok; kesilme yalniz freni kaldirir.
        for i in 0..self.people.len() {
            let (nursing, until, baby_alive, hunger, health) = {
                let p = &self.people[i];
                if p.law.nursing_intensity <= 0.0 || day >= p.law.lactating_until {
                    continue;
                }
                let alive = p
                    .children
                    .last()
                    .is_some_and(|&cid| self.index(cid).is_some());
                (
                    p.law.nursing_intensity,
                    p.law.lactating_until,
                    alive,
                    p.needs.hunger,
                    p.needs.health,
                )
            };
            let _ = (nursing, until);
            if !baby_alive || hunger > 0.62 || health < 0.42 {
                let l = &mut self.people[i].law;
                l.nursing_intensity = 0.0;
                if l.lactating_until > day {
                    l.lactating_until = day;
                }
            }
        }
        // 3) Yeni gebe kalma denemeleri (haftalik canli dogum riski degil,
        //    gebelik baslangici riski; dogum vade sonunda ve kayitli olur).
        let len = self.people.len();
        for i in 0..len {
            if i >= self.people.len() {
                break;
            }
            let fert = Self::age_fertility(self.people[i].age());
            if fert <= 0.0 {
                continue;
            }
            if self.people[i].sex != crate::Sex::Female {
                continue;
            }
            if self.people[i].law.gestation_due.is_some() {
                self.laws.demography.birth_gate_hits[7] += 1;
                continue;
            }
            self.laws.demography.birth_gate_hits[0] += 1;
            // -- Adaylik ve karsiliklilik (olum degil, olcum sayaci). --
            let spouse = self.people[i].spouse;
            let j = match spouse.and_then(|sid| {
                self.people.binary_search_by_key(&sid, |p| p.id).ok()
            }) {
                Some(j) => j,
                None => {
                    self.laws.demography.birth_gate_hits[1] += 1;
                    continue;
                }
            };
            let (mutual, same_home, iso_p, iso_q, bond, q_health, q_hunger, q_age) = {
                let p = &self.people[i];
                let q = &self.people[j];
                (
                    q.spouse == Some(p.id) && q.home == p.home,
                    q.home == p.home,
                    self.isolated(p),
                    self.isolated(q),
                    0.5 * (p.attitude(q.id) + q.attitude(p.id)),
                    q.needs.health,
                    q.needs.hunger,
                    q.age(),
                )
            };
            if !mutual || !same_home || iso_p || iso_q {
                self.laws.demography.birth_gate_hits[1] += 1;
                continue;
            }
            // -- Fizyoloji: rezerv + saglik + beslenme (kademeli, sert esik yok). --
            let diet = self.people[i].law.diet;
            let (reserve, health, hunger, age, home) = {
                let p = &self.people[i];
                (
                    p.law.health_reserve.max(0.0),
                    p.needs.health,
                    p.needs.hunger,
                    p.age(),
                    p.home,
                )
            };
            let nutrition = (1.30 - hunger).clamp(0.0, 1.0);
            let physio = fert * (0.25 + 0.75 * reserve) * (0.35 + 0.65 * health)
                * (0.20 + 0.80 * nutrition)
                * (0.96 + 0.40 * diet).min(1.10);
            if physio < 0.10 {
                self.laws.demography.birth_gate_hits[2] += 1;
                // Dusuk fizyolojide olasilik cok kucuk ama sifir degil.
                if self.people[i].rng.unit() > physio * 0.10 {
                    continue;
                }
            }
            // -- Emzirme/dogum sonrasi freni (amenore + enerji dengesi). --
            let (lact_until, nursing) = {
                let p = &self.people[i];
                (p.law.lactating_until, p.law.nursing_intensity)
            };
            let mut frein = 1.0;
            if day < lact_until {
                frein *= (1.0 - 0.94 * nursing.clamp(0.0, 1.0)).max(0.06);
            }
            if let Some(lb) = self.people[i].last_birth {
                if day.saturating_sub(lb) < 60 {
                    frein *= 0.25;
                }
            }
            if frein < 0.99 && self.people[i].rng.unit() > frein {
                self.laws.demography.birth_gate_hits[3] += 1;
                continue;
            }
            // -- Hane karari: cocugun emek getirisi, bakim maliyeti, servet,
            //    kayip cocuk yerine koyma (garantili ikame yok, yalniz egilim). --
            let (members, capacity, has_field, food_pc, wealth_pc, living, ever_born) = {
                let h = &self.homes[home];
                let wealth: u64 = h.coins
                    + self
                        .people
                        .iter()
                        .filter(|x| x.home == home)
                        .map(|x| x.coins)
                        .sum::<u64>();
                let m = h.members.max(1);
                (
                    h.members,
                    h.capacity.max(1),
                    h.field_id.is_some(),
                    h.stock.food() / m as f32,
                    wealth / m as u64,
                    self.people[i]
                        .children
                        .iter()
                        .filter(|&&cid| self.index(cid).is_some())
                        .count(),
                    self.people[i].children.len(),
                )
            };
            let lost = ever_born.saturating_sub(living);
            // Bakim yuku kademeli caydirir, sert yasak degildir: kalabalik ve
            // cok cocuklu hane de (emek getirisiyle) cocuga yonelik olabilir.
            let care_load = 0.08 * living as f32
                + 0.30 * (members as f32 / capacity as f32).max(0.0)
                + 0.15 * nursing.clamp(0.0, 1.0);
            let labor_gain = if has_field { 0.30 } else { 0.12 }
                + 0.10 * (1.0 - (food_pc / 2.0).clamp(0.0, 1.0));
            let wealth_slack =
                ((wealth_pc as f32 - 1200.0) / 3000.0).clamp(-1.0, 1.0) * 0.20;
            let replacement = if lost > 0 { 0.15 } else { 0.0 };
            let spouse_ok = if q_health > 0.45 && q_hunger < 0.60 && q_age < 64.0 {
                0.10
            } else {
                -0.25
            };
            let u_couple = 0.30 * bond + 0.25 * labor_gain + replacement + wealth_slack
                + spouse_ok
                + 0.15 * (1.0 - (age - 20.0).abs() / 25.0).clamp(0.0, 1.0)
                - care_load;
            if u_couple < 0.10 {
                self.laws.demography.birth_gate_hits[4] += 1;
                if self.people[i].rng.unit() > (u_couple + 0.10).clamp(0.0, 0.25) {
                    continue;
                }
            }
            // -- Barinma darligi: sert yasak degil, guclu caydirici. --
            if members >= capacity
                && self.people[i].rng.unit() > (u_couple * 0.30).clamp(0.0, 0.10)
            {
                self.laws.demography.birth_gate_hits[5] += 1;
                continue;
            }
            // -- Haftalik gebelik baslangici. --
            let p_week =
                (0.19 * fert * (0.30 + 0.70 * physio) * (0.35 + 0.65 * frein)
                    * (0.40 + 0.60 * (u_couple + 0.30).clamp(0.0, 1.0)))
                .clamp(0.0, 0.40);
            if self.people[i].rng.unit() > p_week {
                continue;
            }
            // Gebelik kaydi acilir; dogum vade sonunda olur.
            self.people[i].law.gestation_due = Some(day + GESTATION_DAYS);
            self.people[i].law.gestation_start = Some(day);
            // Biyolojik baba gebelik anında kayda girer (yeniden evlilik/ölüm güvenliği).
            self.people[i].law.gestation_father_id = spouse;
            self.people[i].law.gestation_father_genome = Some(self.people[j].genome);
            self.laws.demography.conceptions += 1;
            if self.laws.switches.causal_trace {
                let tr = causal::build_trace(
                    day,
                    CausalKind::Birth,
                    "Gebelik başlangıcı",
                    &[
                        ("çiftin karşılıklı bağı", (bond * 0.9).max(0.0)),
                        ("hanenin emek ihtiyacı", labor_gain.max(0.0)),
                        ("kayıp çocuk özlemi", replacement),
                        ("geçim gücü", (wealth_slack + 0.20).max(0.0)),
                    ],
                );
                self.people[i].law.push_decision(tr);
            }
        }
    }

    fn migrate(&mut self) {
        let reps = self.representatives(false);
        let n_homes = self.homes.len();
        let mut departures = vec![false; n_homes];
        let risks: Vec<(u64, bool)> = (0..n_homes).map(|i| self.household_risk(i)).collect();
        for (i, h) in self.homes.iter_mut().enumerate() {
            if h.members == 0 {
                continue;
            }
            let low_trust = reps[i].is_none_or(|j| {
                let p = &self.people[j];
                p.trust
                    .iter()
                    .filter(|&(id, &value)| value > 0.55 && Some(*id) != p.spouse)
                    .count()
                    < 2
            });
            let wealth = h.coins
                + self
                    .people
                    .iter()
                    .filter(|p| p.home == i)
                    .map(|p| p.coins)
                    .sum::<u64>();
            let fragile = wealth < 1200 * h.members as u64;
            let hunger = self
                .people
                .iter()
                .filter(|p| p.home == i)
                .map(|p| p.needs.hunger)
                .sum::<f32>()
                / h.members as f32;
            let mean_belonging = self
                .people
                .iter()
                .filter(|p| p.home == i)
                .map(|p| p.needs.belonging)
                .sum::<f32>()
                / h.members as f32;
            let mean_safety = self
                .people
                .iter()
                .filter(|p| p.home == i)
                .map(|p| p.needs.safety)
                .sum::<f32>()
                / h.members as f32;
            let (debt, bad_credit) = risks[i];
            let distress = (fragile && h.stock.food() < 1.2 * h.members as f32)
                || hunger > 0.34
                || (fragile && debt > wealth / 2)
                || (bad_credit && wealth < 2500 * h.members as u64)
                || (mean_belonging < 0.22 && low_trust)
                || (mean_safety < 0.22 && fragile);
            h.hardship = if distress && (low_trust || hunger > 0.55 || bad_credit) {
                h.hardship + 1
            } else {
                h.hardship.saturating_sub(1)
            };
            // Mülk sahibi / yerleşik haneler geçici darlıkta hemen sökülmez (9 hafta); kiracı/yeni hane 6 hafta.
            let leave_threshold = if matches!(h.residence_kind(), crate::ResidenceKind::OwnRight) {
                9
            } else {
                6
            };
            departures[i] = h.hardship >= leave_threshold;
        }
        if departures.iter().any(|&yes| yes) {
            let mut removed = Vec::new();
            for (h, &leaves) in departures.iter().enumerate() {
                if !leaves {
                    continue;
                }
                let rep_p = self.people.iter().find(|p| p.home == h).unwrap();
                let name = rep_p.name.clone();
                let rep_id = rep_p.id;
                let hid = self.homes[h].house_id;
                let mig_decision = if self.laws.switches.causal_trace {
                    let members = self.homes[h].members.max(1) as f32;
                    let wealth = self.homes[h].coins
                        + self
                            .people
                            .iter()
                            .filter(|p| p.home == h)
                            .map(|p| p.coins)
                            .sum::<u64>();
                    let cash_strain = (1.0 - wealth as f32 / (1200.0 * members)).clamp(0.0, 1.0);
                    let food_strain = (1.0 - self.homes[h].stock.food() / (1.5 * members)).clamp(0.0, 1.0);
                    let mean_hunger = self
                        .people
                        .iter()
                        .filter(|p| p.home == h)
                        .map(|p| p.needs.hunger)
                        .sum::<f32>()
                        / members;
                    let mean_bel = self
                        .people
                        .iter()
                        .filter(|p| p.home == h)
                        .map(|p| p.needs.belonging)
                        .sum::<f32>()
                        / members;
                    let (debt, bad_credit) = risks[h];
                    let debt_strain = if bad_credit {
                        0.45
                    } else if debt > 0 {
                        (debt as f32 / (wealth as f32 + 100.0)).min(0.40)
                    } else {
                        0.0
                    };
                    let tr = causal::build_trace(
                        self.day,
                        CausalKind::Migration,
                        "Kasabadan ayrıldı",
                        &[
                            ("geçim ve nakit darlığı", cash_strain * 0.55),
                            ("açlık ve gıda sıkıntısı", mean_hunger * 0.60 + food_strain * 0.35),
                            ("destek ve aidiyet eksikliği", (0.55 - mean_bel).max(0.0) * 0.55),
                            ("borç yükü", debt_strain),
                        ],
                    );
                    let phrase = tr.factors_phrase();
                    let decision = Some(tr.clone());
                    if let Some(ri) = self.index(rep_id) {
                        self.people[ri].law.push_decision(tr);
                    }
                    Some((phrase, decision))
                } else {
                    None
                };
                let (mig_reason, mig_trace) = match mig_decision {
                    Some((phrase, decision)) => (Some(phrase), decision),
                    None => (None, None),
                };
                self.record_structured(
                    self.day,
                    vec![rep_id],
                    format_args!("{name} hanesi geçim sıkıntısı ve destek bulamadığı için kasabadan ayrıldı."),
                    Some(crate::EventKind::Family),
                    Some(hid).filter(|&id| id != 0),
                    None,
                    mig_reason,
                    mig_trace,
                );
            }
            // Gurbet defteri: giden her hane tek kayıt (kişiler silinmeden, yakınlar bulunabilsin).
            for (h, &leaves) in departures.iter().enumerate() {
                if leaves {
                    let group: Vec<usize> = (0..self.people.len()).filter(|&i| self.people[i].home == h).collect();
                    let hid = self.homes[h].house_id;
                    self.register_emigrants(&group, Some(hid), false);
                }
            }
            for i in 0..self.people.len() {
                if departures[self.people[i].home] {
                    self.archive_name(i);
                    let p = &self.people[i];
                    self.laws.record_archived_behavior(p);
                }
            }
            let mut departed_hids: Vec<u32> = Vec::new();
            for (h, &leaves) in departures.iter().enumerate() {
                if leaves && self.homes[h].house_id > 0 {
                    departed_hids.push(self.homes[h].house_id);
                }
            }
            let mut left_carriers: Vec<(u32, String, u64)> = Vec::new();
            self.people.retain(|p| {
                if !departures[p.home] {
                    return true;
                }
                if p.law.known_techniques != 0 {
                    left_carriers.push((p.id, p.name.clone(), p.law.known_techniques));
                }
                // Kapalı devre akçe: gidene mal verilir, yerel sikkeler vezneye döner.
                self.treasury += p.coins;
                self.events.departures += 1;
                removed.push(p.id);
                false
            });
            self.handle_emigrant_property(&removed, &departed_hids);
            self.after_removal(&removed);
            self.handle_technique_deaths(&left_carriers);
        }

        // O10 (SF12): Yaşam döngüsü göçü (Schofield 1971 Clayworth):
        // 15–28 yaş arası bekâr gençler hizmetkârlık, kalfalık veya dış evlilik için kasabadan ayrılır.
        let pop_now = self.people.len();
        // Dışarısı kasabadan iyiyse gençler daha çok, kötüyse daha az gider (Lee: iki yönlü fark).
        let out_pull = (1.0 - 0.8 * self.region.pull_ema).clamp(0.6, 1.6);
        if pop_now > 55 {
            let pop_scale = (pop_now as f32 / 85.0).clamp(0.45, 1.45);
            let mut youth_leave: Vec<(usize, String, f32, f32, f32, f32)> = Vec::new();
            for i in 0..self.people.len() {
                let p = &self.people[i];
                let age = p.age();
                if p.spouse.is_some()
                    || !(15.0..29.0).contains(&age)
                    || self.isolated(p)
                    || self.jail(p)
                    || self.laws.services.holds_any_post(p.id)
                {
                    continue;
                }
                let h = &self.homes[p.home];
                if h.members < 2 && p.needs.belonging > 0.40 {
                    continue;
                }
                let crowd_w = if h.members >= 6 {
                    0.0045
                } else if h.members >= 4 {
                    0.0024
                } else {
                    0.0007
                };
                let cash_w = if h.coins < 360 * h.members.max(1) as u64 {
                    0.0024
                } else {
                    0.0006
                };
                let seek_w = 0.0030 * (0.5 * p.personality.curiosity + 0.5 * p.personality.ambition);
                let tie_w = 0.0030 * (0.55 - p.needs.belonging).max(0.0);
                let app_drag = if p.law.master.is_some() { 0.45 } else { 1.0 };
                let prob = ((0.0006 + crowd_w * 0.42 + cash_w * 0.42 + seek_w * 0.45 + tie_w * 0.45)
                    * pop_scale
                    * app_drag
                    * out_pull)
                    .clamp(0.0, 0.014);
                let draw = self.migration.unit();
                if draw < prob {
                    youth_leave.push((i, p.name.clone(), crowd_w, cash_w, seek_w, tie_w));
                }
            }
            if !youth_leave.is_empty() {
                let mut leave_ids: Vec<u32> = Vec::new();
                let mut leave_carriers: Vec<(u32, String, u64)> = Vec::new();
                for (idx, _, _, _, _, _) in &youth_leave {
                    self.register_emigrants(&[*idx], None, false);
                }
                for (idx, name, crowd_w, cash_w, seek_w, tie_w) in &youth_leave {
                    let pid = self.people[*idx].id;
                    leave_ids.push(pid);
                    self.archive_name(*idx);
                    self.laws.record_archived_behavior(&self.people[*idx]);
                    if self.laws.switches.causal_trace {
                        let tr = causal::build_trace(
                            self.day,
                            CausalKind::Migration,
                            "Dış kasabaya çalışmaya / hizmete gitti",
                            &[
                                ("hanedeki kalabalık", *crowd_w),
                                ("geçim ve çeyiz/iş arayışı", *cash_w),
                                ("dış dünyayı keşif ve hırs", *seek_w),
                                ("aidiyet eksikliği", *tie_w),
                            ],
                        );
                        let phrase = tr.factors_phrase();
                        let decision = Some(tr.clone());
                        self.people[*idx].law.push_decision(tr);
                        if leave_ids.len() <= 2 {
                            let hid = self.homes[self.people[*idx].home].house_id;
                            self.record_structured(
                                self.day,
                                vec![pid],
                                format_args!("{name} hizmet ve geçim için komşu yerleşime göç etti."),
                                Some(crate::EventKind::Family),
                                Some(hid).filter(|&id| id != 0),
                                None,
                                Some(phrase),
                                decision,
                            );
                        }
                    }
                }
                let mut affected_homes: Vec<usize> = Vec::new();
                self.people.retain_mut(|p| {
                    if !leave_ids.contains(&p.id) {
                        return true;
                    }
                    if !affected_homes.contains(&p.home) {
                        affected_homes.push(p.home);
                    }
                    if p.law.known_techniques != 0 {
                        leave_carriers.push((p.id, p.name.clone(), p.law.known_techniques));
                    }
                    // Kapalı devre akçe: cebindeki paranın yarısı aile ocağına, yarısı vezneye döner.
                    let to_family = p.coins / 2;
                    let to_treasury = p.coins - to_family;
                    self.homes[p.home].coins += to_family;
                    self.treasury += to_treasury;
                    self.homes[p.home].stock.deposit(&mut p.inventory);
                    self.events.departures += 1;
                    false
                });
                let emptied_houses: Vec<u32> = affected_homes
                    .into_iter()
                    .filter(|&hi| !self.people.iter().any(|p| p.home == hi))
                    .map(|hi| self.homes[hi].house_id)
                    .filter(|&hid| hid != 0)
                    .collect();
                self.handle_emigrant_property(&leave_ids, &emptied_houses);
                self.after_removal(&leave_ids);
                self.handle_technique_deaths(&leave_carriers);
            }
        }

        // Göç çekimi yasası (attraction.rs): dışarıdan geliş, kasabanın bölgeye göre
        // gerçek cazibesinden doğar. Haftalık ölçü yavaş ortalamayla süzülür.
        let pull = self.town_pull();
        self.region.pull_ema += 0.08 * (pull.income_gap - self.region.pull_ema);
        let pull = laws::attraction::Pull { income_gap: self.region.pull_ema, ..pull };

        // 0) Köy dışı evlilik: yerelde eş bulamayan bekâra komşu köyden eş gelir.
        self.marriage_in(pull.network);

        // 1) Hizmetkâr / ırgat (Kussmaul 1981): işgücü açığı ve geçimi olan hane genç tutar;
        //    genç ancak kasabada beklediği gelir bölgedekinden yüksekse gelir.
        let youth_net = pull.youth();
        if youth_net > 0.0 {
            let demand = self.servant_demand();
            if !demand.is_empty() {
                let prob = (0.05 * demand.len().min(6) as f32 * (2.0 * youth_net).min(1.5)
                    * (0.7 + 0.6 * pull.network)
                    * (1.0 + 0.8 * pull.push))
                    .clamp(0.0, 0.45);
                if self.migration.unit() < prob {
                    let target_home = demand[self.migration.index(demand.len())];
                    // Evlilik pazarında kıt olan cinsiyet dışarıdan daha kolay bulunur (köy dışı evlilik ufku).
                    let (mut f_single, mut m_single) = (0u32, 0u32);
                    for p in &self.people {
                        if p.spouse.is_none() && (18 * DAYS_PER_YEAR..33 * DAYS_PER_YEAR).contains(&p.age_days) {
                            if p.sex == crate::Sex::Female {
                                f_single += 1;
                            } else {
                                m_single += 1;
                            }
                        }
                    }
                    let female_p = if f_single < m_single {
                        0.70
                    } else if m_single < f_single {
                        0.30
                    } else {
                        0.50
                    };
                    let sex = if self.migration.unit() < female_p { crate::Sex::Female } else { Sex::Male };
                    let age_years = 15 + self.migration.index(10) as u32; // 15..24 yaş
                    let surname = self.migration.index(SURNAMES.len());
                    let mut newcomer = self.person(target_home, sex, age_years, surname);
                    newcomer.lineage_id = self.power.alloc_lineage_id(surname);
                    let pocket = self.treasury.min(520);
                    self.treasury -= pocket;
                    newcomer.coins = pocket;
                    // Bölgesel okuryazarlık (~%20 okuryazar).
                    newcomer.law.school_education = if self.migration.unit() < 0.20 {
                        0.28 + 0.12 * self.migration.unit()
                    } else {
                        0.04 * self.migration.unit()
                    };
                    for j in 0..7 {
                        newcomer.skills[j] = 0.12 + 0.20 * self.migration.unit();
                    }
                    let n_name = newcomer.name.clone();
                    let nid = newcomer.id;
                    self.people.push(newcomer);
                    self.homes[target_home].members += 1;
                    self.events.arrivals += 1;
                    self.outside_contact += 0.35;
                    let host = self
                        .people
                        .iter()
                        .filter(|p| p.home == target_home && p.id != nid)
                        .max_by_key(|p| p.age_days)
                        .map(|p| p.name.clone())
                        .unwrap_or_default();
                    let tr = causal::build_trace(
                        self.day,
                        CausalKind::Migration,
                        "Kasabaya hizmetkâr olarak geldi",
                        &[
                            ("kasabada beklenen gelir farkı", pull.income_gap.max(0.0)),
                            ("hanenin işgücü açığı", 0.05 * demand.len().min(6) as f32),
                            ("tanıdık ağı", 0.2 * pull.network),
                            ("memleketteki darlık", 0.3 * pull.push),
                        ],
                    );
                    let phrase = tr.factors_phrase();
                    let hid = self.homes[target_home].house_id;
                    self.record_structured(
                        self.day,
                        vec![nid],
                        format_args!("{n_name} çevre köylerden gelip {host} hanesinin yanında hizmetkâr olarak tutuldu."),
                        Some(crate::EventKind::Family),
                        Some(hid).filter(|&id| id != 0),
                        None,
                        Some(phrase),
                        Some(tr),
                    );
                }
            }
        }

        // 2) Aile yerleşimi: boş ev + iş/toprak + engeli aşan net çekim.
        let Some(home) = (0..self.homes.len()).find(|&h| self.is_available_for_new_home(h))
        else {
            return;
        };
        let real_wage = self.economy.wage / self.economy.price[Good::Bread as usize];
        let has_work = self.home_field(home).is_some_and(|f| !f.is_empty()) || real_wage > 0.12;
        let family_net = pull.family();
        if !has_work || family_net <= 0.0 {
            return;
        }
        // Terk edilmiş mülk haberi (§0c): son 8 haftanın net çıkışı boş arzla birleşince ek sinyal.
        let outflow = self.outflow8();
        let cascade = (laws::OUTFLOW_PULL_PER_UNIT * outflow.min(24) as f32)
            .min(laws::OUTFLOW_PULL_CAP)
            * (0.35 + 0.65 * pull.land);
        let attraction = ((0.10 * family_net) * (0.7 + 0.6 * pull.network) * (1.0 + 0.8 * pull.push)
            + cascade)
            .clamp(0.0, 0.25);
        if self.migration.unit() >= attraction {
            return;
        }
        let size = 3 + self.migration.index(3);
        self.family(home, size);
        // Göçle gelen aileler varsayılan botla başlar.
        self.bot_of_home[home] = 0;
        let relocation = self.treasury.min(9500);
        self.treasury -= relocation;
        self.homes[home].coins = relocation;
        self.events.arrivals += size as u64;
        // Yolculuk eden aile dış dünyanın hastalıklarını da taşıyabilir.
        self.outside_contact += size as f32;
        let head = self.people.len() - size;
        let name = self.people[head].name.clone();
        let fam_ids: Vec<u32> = self.people[head..].iter().map(|p| p.id).collect();
        let tr = causal::build_trace(
            self.day,
            CausalKind::Migration,
            "Kasabaya yerleşti",
            &[
                ("kasabada beklenen gelir farkı", pull.income_gap.max(0.0)),
                ("boş toprak ve konut", 0.45 * pull.land),
                ("tanıdık ağı", 0.2 * pull.network),
                ("memleketteki darlık", 0.3 * pull.push),
            ],
        );
        let phrase = tr.factors_phrase();
        let hid = self.homes[home].house_id;
        self.record_structured(
            self.day,
            fam_ids,
            format_args!("{name} hanesi, {size} kişi, kasabada iş ve toprak umuduyla boş bir eve yerleşti."),
            Some(crate::EventKind::Family),
            Some(hid).filter(|&id| id != 0),
            None,
            Some(phrase),
            Some(tr),
        );
    }
}

#[cfg(test)]
mod tests;

/// Kuruşu Türkçe akçe yazımına çevirir (1 akçe = `KURUS_PER_AKCE` kuruş): 1.234,5 · tam ise kuruşsuz (12).
pub(crate) fn akce(cents: u64) -> String {
    let whole = cents / crate::KURUS_PER_AKCE;
    let digits = whole.to_string();
    let mut grouped = String::new();
    for (k, ch) in digits.chars().enumerate() {
        if k > 0 && (digits.len() - k) % 3 == 0 {
            grouped.push('.');
        }
        grouped.push(ch);
    }
    if cents % crate::KURUS_PER_AKCE == 0 {
        grouped
    } else {
        format!("{grouped},{}", cents % crate::KURUS_PER_AKCE)
    }
}

/// Ondalık sayıyı virgüllü Türkçe yazımla verir.
pub(crate) fn tr_dec(x: f64, places: usize) -> String {
    format!("{x:.places$}").replace('.', ",")
}

/// Adın ilgi (tamlayan) eki, kesme işaretiyle: Ergin'in, Kaya'nın, Koç'un.
pub(crate) fn ilgi_eki(name: &str) -> &'static str {
    let last = name.chars().last().unwrap_or('a').to_lowercase().next().unwrap_or('a');
    let vowel = name
        .chars()
        .rev()
        .flat_map(char::to_lowercase)
        .find(|c| "aeıioöuü".contains(*c))
        .unwrap_or('a');
    let ends_vowel = "aeıioöuü".contains(last);
    match (vowel, ends_vowel) {
        ('a' | 'ı', false) => "'ın",
        ('e' | 'i', false) => "'in",
        ('o' | 'u', false) => "'un",
        (_, false) => "'ün",
        ('a' | 'ı', true) => "'nın",
        ('e' | 'i', true) => "'nin",
        ('o' | 'u', true) => "'nun",
        (_, true) => "'nün",
    }
}

/// Adın belirtme eki: Ali'yi, Kaya'yı, Koç'u, Güler'i.
pub(crate) fn belirtme_eki(name: &str) -> &'static str {
    let lower: Vec<char> = name.chars().flat_map(char::to_lowercase).collect();
    let last = lower.last().copied().unwrap_or('a');
    let vowel = lower.iter().rev().find(|c| "aeıioöuü".contains(**c)).copied().unwrap_or('a');
    let ends_vowel = "aeıioöuü".contains(last);
    match (vowel, ends_vowel) {
        ('a' | 'ı', false) => "'ı",
        ('e' | 'i', false) => "'i",
        ('o' | 'u', false) => "'u",
        (_, false) => "'ü",
        ('a' | 'ı', true) => "'yı",
        ('e' | 'i', true) => "'yi",
        ('o' | 'u', true) => "'yu",
        (_, true) => "'yü",
    }
}

/// Sayının yönelme eki (okunuşuna göre): 3'e, 6'ya, 10'a, 20'ye, 100'e.
pub(crate) fn sayi_yonelme(n: usize) -> &'static str {
    if n == 0 {
        return "'a";
    }
    if n % 1000 == 0 || n % 100 == 0 {
        return "'e";
    }
    match (n % 10, (n / 10) % 10) {
        (1 | 3 | 4 | 5 | 8, _) => "'e",
        (2 | 7, _) => "'ye",
        (6, _) => "'ya",
        (9, _) => "'a",
        (_, 2 | 5) => "'ye",
        (_, 7 | 8) => "'e",
        _ => "'a",
    }
}

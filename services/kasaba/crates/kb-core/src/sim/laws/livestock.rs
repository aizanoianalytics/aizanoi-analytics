//! Hayvancılık yasası: koyun, keçi, sığır (inek, boğa, öküz) ve tavuk tek tek yaşar.
//!
//! İlkeler:
//! - Olay yok, yasa var: doğum, ölüm, salgın, kurt ve hırsız birer olasılık yasasıdır;
//!   sürünün büyüklüğü için tavan yoktur — meranın otu, ambardaki saman, hanenin
//!   kesesi ve hastalık sayıyı kendiliğinden belirler. İşler iyi giderse sürü büyür.
//! - Atama değil mekanizma: süt, yün, et ve yumurta hayvanın türünden, yaşından,
//!   kondisyonundan ve yavrusundan doğar; hane kararları (satma, kesme, alma, ahır
//!   yapma, iğdiş etme) yem bütçesi, kese ve ihtiyaçtan çıkar.
//! - Kapalı para: hayvan alım-satımı haneler arası aktarım, kervan satışı
//!   `external_coins` üzerinden, çoban ücreti ve otlakiye resmi hane → hane/kasa.
//! - Belirlenimci: yalnız kendi RNG akışı; sıralar kimliğe göre.
//!
//! Ölçek: bir yıl 60 gün, bir oyun günü ≈ 6 gerçek gün. Yem birimi (`Hay`) ve otlak
//! birimi aynıdır: bir büyükbaş birimi (BB) günde 1 birim yem yer.

use super::*;
use super::diaspora::{ayrilma_eki, yonelme_eki};
use crate::{
    economy::{Good, BASE},
    rng::Rng,
    sim::{akce, belirtme_eki, ilgi_eki},
    OwnerRef,
};
use std::collections::BTreeSet;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[repr(u8)]
pub(crate) enum Species {
    Sheep = 0,
    Goat = 1,
    Cattle = 2,
    Chicken = 3,
}

impl Species {
    pub(crate) fn idx(self) -> usize {
        self as usize
    }
    /// Erişkin bir hayvanın günlük yem ihtiyacı (BB).
    fn base_au(self) -> f32 {
        [0.16, 0.14, 1.0, 0.0][self.idx()]
    }
    /// Damızlık / tam boy yaşı (yıl).
    fn mature_years(self) -> f32 {
        [1.0, 1.0, 2.2, 0.4][self.idx()]
    }
    /// Yaşlılık eşiği (yıl): sonrasında ölüm riski üstel artar.
    fn old_years(self) -> f32 {
        [7.0, 8.0, 13.0, 4.0][self.idx()]
    }
    /// Erişkin yıllık temel ölüm oranı.
    fn adult_mortality(self) -> f32 {
        [0.04, 0.04, 0.025, 0.12][self.idx()]
    }
    /// Gebelik / kuluçka (gün).
    fn gestation(self) -> u64 {
        [25, 25, 46, 4][self.idx()]
    }
    /// Doğumdan sonra laktasyon (gün).
    fn lactation(self) -> u64 {
        [22, 32, 40, 0][self.idx()]
    }
    /// Yavrunun memede kaldığı süre (gün): bu sürede sütün bir kısmını yavru içer.
    fn weaning(self) -> u64 {
        [12, 12, 20, 0][self.idx()]
    }
    /// Laktasyondaki dişinin günlük brüt sütü.
    fn milk(self) -> f32 {
        [0.24, 0.40, 1.15, 0.0][self.idx()]
    }
    /// Yenidoğan günlük ek ölüm tehlikesi (ilk 0,15 yıl).
    fn newborn_hazard(self) -> f32 {
        [0.006, 0.006, 0.004, 0.02][self.idx()]
    }
}

/// Hastalıklar: 1 şap, 2 koyun-keçi çiçeği, 3 tavuk vebası.
const DISEASE_NAMES: [&str; 4] = ["", "şap", "koyun-keçi çiçeği", "tavuk vebası"];

fn disease_hits(d: u8, s: Species) -> bool {
    match d {
        1 => matches!(s, Species::Sheep | Species::Goat | Species::Cattle),
        2 => matches!(s, Species::Sheep | Species::Goat),
        3 => s == Species::Chicken,
        _ => false,
    }
}

const COW_NAMES: [&str; 14] = [
    "Sarıkız", "Karakız", "Benekli", "Kınalı", "Nazlı", "Boncuk", "Akkız", "Gülkız", "Ceylan",
    "Menekşe", "Papatya", "Yıldız", "Çiçek", "Maviş",
];
const OX_NAMES: [&str; 10] = [
    "Karabaş", "Sarıbaş", "Çakır", "Kızıl", "Toros", "Aslan", "Bozok", "Duman", "Kartal", "Tosun",
];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Animal {
    pub id: u32,
    pub species: Species,
    pub female: bool,
    /// İğdiş edilmiş erkek sığır: öküz.
    pub castrated: bool,
    /// Doğum günü (kurucu sürü için eksi olabilir).
    pub born: i64,
    /// Sahip hane (`house_id`); 0 kasaba malı (meclis).
    pub owner: u32,
    /// Beden kondisyonu 0..1.
    pub cond: f32,
    /// Doğum (ya da kuluçkada civciv çıkışı) günü; 0 gebe değil.
    pub due: u64,
    pub lact_until: u64,
    pub young_until: u64,
    pub last_birth: u64,
    /// 0 sağlıklı, 1 şap, 2 çiçek, 3 tavuk vebası.
    pub disease: u8,
    pub sick_until: u64,
    pub immune: [u64; 3],
    /// Öküzün koşum eğitimi 0..1.
    pub trained: f32,
    pub for_sale: bool,
    /// Satışa çıkarıldığı gün (satılmazsa kesilir).
    pub listed_day: u64,
    /// Sığırlarda ad (COW_NAMES / OX_NAMES indeksi).
    pub name: u8,
}

impl Animal {
    #[cfg(test)]
    pub(crate) fn age_years_pub(&self, day: u64) -> f32 {
        self.age_years(day)
    }
    pub(crate) fn age_years(&self, day: u64) -> f32 {
        (day as i64 - self.born).max(0) as f32 / DAYS_PER_YEAR as f32
    }
    fn adult(&self, day: u64) -> bool {
        self.age_years(day) >= self.species.mature_years()
    }
    /// Boy çarpanı: yavru 0,25'ten erişkinde 1'e.
    fn size(&self, day: u64) -> f32 {
        0.25 + 0.75 * (self.age_years(day) / self.species.mature_years()).min(1.0)
    }
    pub(crate) fn au(&self, day: u64) -> f32 {
        let base = match self.species {
            Species::Cattle if self.castrated => 1.15,
            Species::Cattle if !self.female => 1.10,
            s => s.base_au(),
        };
        base * self.size(day)
    }
    fn is_ox(&self, day: u64) -> bool {
        self.species == Species::Cattle && self.castrated && self.age_years(day) >= 2.0
    }
    pub(crate) fn is_bull(&self, day: u64) -> bool {
        self.species == Species::Cattle && !self.female && !self.castrated && self.age_years(day) >= 1.5
    }
    fn breeding_male(&self, day: u64) -> bool {
        !self.female && !self.castrated && self.age_years(day) >= self.species.mature_years() * 0.8
    }
    fn sick(&self, day: u64) -> bool {
        self.disease != 0 && self.sick_until > day
    }
    /// Kesimde çıkan et.
    fn meat(&self, day: u64) -> f32 {
        let adult = match self.species {
            Species::Sheep => 2.4,
            Species::Goat => 2.0,
            Species::Cattle if self.castrated => 21.0,
            Species::Cattle if !self.female => 19.0,
            Species::Cattle => 15.0,
            Species::Chicken => 0.12,
        };
        adult * self.size(day) * (0.6 + 0.4 * self.cond)
    }
    fn display_name(&self) -> Option<&'static str> {
        if self.species != Species::Cattle {
            return None;
        }
        Some(if self.female {
            COW_NAMES[self.name as usize % COW_NAMES.len()]
        } else {
            OX_NAMES[self.name as usize % OX_NAMES.len()]
        })
    }
    /// Türkçe tekil ad: inek, öküz, boğa, dana, buzağı, koç, kuzu, teke, oğlak, horoz, civciv.
    fn kind_word(&self, day: u64) -> &'static str {
        let age = self.age_years(day);
        match self.species {
            Species::Sheep => {
                if age < 0.5 {
                    "kuzu"
                } else if self.female {
                    "koyun"
                } else {
                    "koç"
                }
            }
            Species::Goat => {
                if age < 0.5 {
                    "oğlak"
                } else if self.female {
                    "keçi"
                } else {
                    "teke"
                }
            }
            Species::Cattle => {
                if age < 0.6 {
                    "buzağı"
                } else if self.castrated {
                    if age >= 2.0 { "öküz" } else { "tosun" }
                } else if self.female {
                    if age >= 2.0 { "inek" } else { "düve" }
                } else if age >= 1.5 {
                    "boğa"
                } else {
                    "dana"
                }
            }
            Species::Chicken => {
                if age < 0.15 {
                    "civciv"
                } else if self.female {
                    "tavuk"
                } else {
                    "horoz"
                }
            }
        }
    }
}

/// Hanenin ev yanı barınakları (seviye başına: ahır 4 sığır, ağıl 20 küçükbaş, kümes 15 tavuk).
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Shelter {
    pub ahir: u8,
    pub agil: u8,
    pub kumes: u8,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Outbreak {
    pub disease: u8,
    pub start: u64,
    pub last_case: u64,
    pub cases: u32,
    pub deaths: u32,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct LivestockStats {
    pub births: u64,
    pub deaths_age: u64,
    pub deaths_hunger: u64,
    pub deaths_disease: u64,
    pub deaths_wolf: u64,
    pub deaths_fox: u64,
    pub deaths_newborn: u64,
    pub slaughtered: u64,
    /// Kesim için tutulan kasap (para ya da et payıyla).
    #[serde(default)]
    pub hired_slaughters: u64,
    /// Fiyat beklentisiyle elde tutulan / elden çıkarılan dişi.
    #[serde(default)]
    pub retained: u64,
    #[serde(default)]
    pub liquidated: u64,
    #[serde(default)]
    pub paid_in_share: u64,
    #[serde(default)]
    pub town_bulls: u64,
    /// Tür başına sayaçlar: 0 doğum, 1 yaşlılık, 2 açlık, 3 hastalık, 4 yavru, 5 kurt,
    /// 6 tilki, 7 kesim, 8 ihraç, 9 dışarıdan alım.
    #[serde(default)]
    pub by_species: [[u64; 10]; 4],
    pub sold_internal: u64,
    pub exported: u64,
    pub export_cents: u64,
    pub imported: u64,
    pub import_cents: u64,
    pub stolen: u64,
    pub seized: u64,
    pub dowry: u64,
    pub shelters_built: u64,
    pub disputes: u64,
    pub outbreaks: u64,
    pub fees_cents: u64,
    pub shepherd_cents: u64,
    pub ox_rent_cents: u64,
    pub milk: f64,
    pub wool: f64,
    pub eggs: f64,
    pub meat: f64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Livestock {
    pub animals: Vec<Animal>,
    pub next_id: u32,
    pub initialized: bool,
    pub shelters: BTreeMap<u32, Shelter>,
    /// Merada ayakta duran ot (BB-gün).
    pub forage: f32,
    /// Aşırı otlatma hasarı 0..1 (yeniden büyümeyi düşürür, yavaş onarılır).
    pub degradation: f32,
    /// Çayır parselleri (sahiplenilir/kiralanır) ve sayaçları.
    #[serde(default)]
    pub(crate) meadows: Vec<super::meadow::Meadow>,
    #[serde(default)]
    pub(crate) meadow_stats: super::meadow::MeadowStats,
    /// Son günlerin otlatma doyum açığı (0 tok, 1 aç) — mera kavgasının kökü.
    pub graze_stress: f32,
    /// Bugünkü toplam çoban emeği.
    pub herd_effort: f32,
    /// Hafta boyunca: çobanın emeği (kişi kimliği → emek) ve hanenin otlatılan BB-günü.
    pub shepherd_week: BTreeMap<u32, f32>,
    pub graze_week: BTreeMap<u32, f32>,
    /// Hastalık görülünce hayvanını meraya salmayan hane → tecrit bitişi.
    pub isolating: BTreeMap<u32, u64>,
    /// Kiralık çift: hane → (çift gücü, bitiş günü).
    pub rented_draft: BTreeMap<u32, (f32, u64)>,
    pub outbreaks: Vec<Outbreak>,
    /// Meclisin koyduğu otlakiye resmi (BB-gün başına kuruş); 0 yok.
    pub grazing_fee: u32,
    pub fee_since: u64,
    /// Sürü sınırı (stint): hane ancak kışlatabileceği kadar hayvanı ortak merada otlatır
    /// (İngiliz ortak meralarında "levancy and couchancy", Alp köylerinde inek hakkı).
    #[serde(default)]
    pub stint: bool,
    #[serde(default)]
    pub rule_changes: u32,
    /// Meclisin aldığı kasaba boğası (hayvan kimliği).
    #[serde(default)]
    pub town_bull: Option<u32>,
    pub dispute_days: Vec<u64>,
    /// Kervandan hayvan almak isteyen haneler: (hane, tür, dişi mi, en çok kuruş).
    pub wants: Vec<(u32, Species, bool, u64)>,
    /// Hane sürü büyüklüğü dönüm noktaları (kronik için).
    pub milestones: BTreeMap<u32, u32>,
    /// Geçen hafta çoban ücretinin ödenen payı (hane → 0..1); çoban ödenmeyen sürüyü kollamaz.
    #[serde(default)]
    pub fee_paid: BTreeMap<u32, f32>,
    /// Kasaba içi hayvan fiyatının dış (kervan) değerinden sapması, tür başına (0 = eşit).
    /// İlan (arz) ve alım isteği (talep) dengesiyle haftalık kayar: darlıkta herkes satınca düşer.
    #[serde(default)]
    pub price_dev: [f32; 4],
    pub stats: LivestockStats,
    pub rng: Option<Rng>,
}

impl Livestock {
    fn rng(&mut self, seed: u64) -> &mut Rng {
        self.rng.get_or_insert_with(|| Rng::stream(seed, 0x11FE_57C0))
    }
}

/// Bir hayvanın gece barınağa sığıp sığmadığı (sığır ahıra, küçükbaş ağıla, artan
/// ahır yeri küçükbaşa; tavuk kümese). Kimlik sırasıyla belirlenimci.
fn shelter_flags(animals: &[Animal], shelters: &BTreeMap<u32, Shelter>) -> Vec<bool> {
    let mut left: BTreeMap<u32, (f32, f32, f32)> = BTreeMap::new();
    let mut out = vec![false; animals.len()];
    for (k, a) in animals.iter().enumerate() {
        let Some(s) = shelters.get(&a.owner) else { continue };
        let cap = left
            .entry(a.owner)
            .or_insert((f32::from(s.ahir) * 4.0, f32::from(s.agil) * 20.0, f32::from(s.kumes) * 15.0));
        out[k] = match a.species {
            Species::Cattle if cap.0 >= 1.0 => {
                cap.0 -= 1.0;
                true
            }
            Species::Sheep | Species::Goat if cap.1 >= 1.0 => {
                cap.1 -= 1.0;
                true
            }
            Species::Sheep | Species::Goat if cap.0 >= 0.2 => {
                cap.0 -= 0.2;
                true
            }
            Species::Chicken if cap.2 >= 1.0 => {
                cap.2 -= 1.0;
                true
            }
            _ => false,
        };
    }
    out
}

impl Sim {
    /// Yaşayan haneler: `house_id` → hane dizini.
    pub(in crate::sim) fn live_houses(&self) -> BTreeMap<u32, usize> {
        self.homes
            .iter()
            .enumerate()
            .filter(|(_, h)| h.members > 0 && h.house_id > 0)
            .map(|(i, h)| (h.house_id, i))
            .collect()
    }

    /// Meranın taşıma gücü (BB): mera karoları + ağıl (dönüşümlü otlatma).
    pub(crate) fn pasture_capacity_au(&self) -> f32 {
        let tiles = self.map.pasture_tiles.len() as f32;
        let pens = self.completed_building_count(BuildingKind::PasturePen) as f32;
        let fallow = self.homes.iter().filter(|h| h.members > 0 && h.field_id.is_some()).count() as f32;
        (tiles * 0.035).clamp(28.0, 70.0) + pens * 10.0 + fallow * 1.2
    }

    /// Hanenin en yaşlı yetişkini (kronikte hanenin adı).
    fn house_head(&self, home: usize) -> Option<u32> {
        self.people
            .iter()
            .filter(|p| p.home == home && p.age() >= 16.0)
            .max_by_key(|p| (p.age_days, std::cmp::Reverse(p.id)))
            .map(|p| p.id)
    }

    /// Soğuk baharda meranın kaç gün geç açıldığı (bahar anomalisinin derinliği kadar).
    pub(crate) fn spring_delay(&self) -> u64 {
        if self.season != 0 {
            return 0;
        }
        ((-self.economy.season_anomaly).max(0.0) * 3.0).round() as u64
    }

    /// Kasaba içi değer: et değeri + damızlık primi × türün kasabadaki arz-talep endeksi.
    /// Et değeri tabandır: kasaba ne kadar dolsa da hayvan kasaplık fiyatının altına inmez.
    pub(crate) fn animal_value_cents(&self, a: &Animal) -> u64 {
        let (meat, premium) = self.animal_parts(a);
        let idx = 1.0 + self.livestock.price_dev[a.species.idx()];
        (((meat + premium * idx) * 100.0) as u64).max(10)
    }

    /// Dış değer: et değeri ve damızlık/süt/çift primi (kervan bu fiyattan alır, satar).
    fn animal_base_cents(&self, a: &Animal) -> u64 {
        let (meat, premium) = self.animal_parts(a);
        (((meat + premium) * 100.0) as u64).max(10)
    }

    /// (et değeri, prim) akçe olarak.
    fn animal_parts(&self, a: &Animal) -> (f32, f32) {
        let meat_p = self.economy.price[Good::Meat as usize];
        let idx = (meat_p / BASE[Good::Meat as usize]).clamp(0.6, 1.8);
        let premium = match a.species {
            Species::Sheep if a.female => 3.0,
            Species::Goat if a.female => 2.5,
            Species::Cattle if a.castrated => 6.0 + 20.0 * a.trained,
            Species::Cattle if a.female => 18.0,
            Species::Cattle => 8.0,
            Species::Chicken if a.female => 0.25,
            _ => 0.4,
        } * if a.adult(self.day) { 1.0 } else { 0.4 + 0.6 * a.size(self.day) };
        (a.meat(self.day) * meat_p * 1.15, premium * idx)
    }

    fn new_animal(&mut self, species: Species, female: bool, owner: u32, born: i64, cond: f32) -> Animal {
        let seed = self.seed;
        let lv = &mut self.livestock;
        lv.next_id += 1;
        let id = lv.next_id;
        let name = (lv.rng(seed).next_u64() % 251) as u8;
        Animal {
            id,
            species,
            female,
            castrated: false,
            born,
            owner,
            cond,
            due: 0,
            lact_until: 0,
            young_until: 0,
            last_birth: 0,
            disease: 0,
            sick_until: 0,
            immune: [0; 3],
            trained: 0.0,
            for_sale: false,
            listed_day: 0,
            name,
        }
    }

    /// Kurucu sürü: tarlalı haneler çift öküzü, ineği ve koyunuyla; tarlasızlar birkaç
    /// keçi, koyun ve tavukla başlar. Dağılım rastlantısaldır (saf tip yok).
    fn init_livestock(&mut self) {
        self.livestock.initialized = true;
        let seed = self.seed;
        let day = self.day;
        let homes: Vec<(u32, bool, f32)> = self
            .homes
            .iter()
            .filter(|h| h.members > 0 && h.house_id > 0)
            .map(|h| {
                let wealth = h.coins as f32 / (h.members.max(1) as f32 * 400.0);
                (h.house_id, h.field_id.is_some(), wealth.clamp(0.3, 2.0))
            })
            .collect();
        let y = DAYS_PER_YEAR as f32;
        let mut made: Vec<Animal> = Vec::new();
        for &(hid, field, wealth) in &homes {
            let mut plan: Vec<(Species, bool, bool)> = Vec::new(); // (tür, dişi, öküz)
            let u = |s: &mut Self| s.livestock.rng(seed).unit();
            let pick = |s: &mut Self, n: u64| s.livestock.rng(seed).next_u64() % n.max(1);
            if field {
                let r = u(self);
                let oxen = if r < 0.22 + 0.15 * wealth { 2 } else if r < 0.55 { 1 } else { 0 };
                for _ in 0..oxen {
                    plan.push((Species::Cattle, false, true));
                }
                plan.push((Species::Cattle, true, false));
                if u(self) < 0.12 * wealth {
                    plan.push((Species::Cattle, true, false));
                }
                for _ in 0..(2 + pick(self, 6)) {
                    plan.push((Species::Sheep, true, false));
                }
                for _ in 0..pick(self, 3) {
                    plan.push((Species::Goat, true, false));
                }
            } else {
                if u(self) < 0.18 * wealth {
                    plan.push((Species::Cattle, true, false));
                }
                if u(self) < 0.55 {
                    for _ in 0..(1 + pick(self, 3)) {
                        plan.push((Species::Goat, true, false));
                    }
                }
                if u(self) < 0.45 {
                    for _ in 0..(1 + pick(self, 4)) {
                        plan.push((Species::Sheep, true, false));
                    }
                }
            }
            let hens = if field { 3 + pick(self, 4) } else { 2 + pick(self, 3) };
            for _ in 0..hens {
                plan.push((Species::Chicken, true, false));
            }
            if u(self) < 0.75 {
                plan.push((Species::Chicken, false, false));
            }
            for (sp, female, ox) in plan {
                let r = u(self);
                let span = sp.old_years() - sp.mature_years();
                let age = if !ox && r < 0.20 {
                    sp.mature_years() * (0.3 + 0.6 * u(self))
                } else {
                    sp.mature_years() + span * 0.8 * u(self)
                };
                let born = day as i64 - (age * y) as i64;
                let cond = 0.62 + 0.18 * u(self);
                let mut a = self.new_animal(sp, female, hid, born, cond);
                a.born = born;
                if ox {
                    a.castrated = true;
                    a.trained = if a.age_years(day) >= 2.0 { 0.6 + 0.4 * u(self) } else { 0.0 };
                }
                // Mevsim ortası: bir kısım dişi gebe ya da sağımda başlar.
                if female && a.adult(day) && sp != Species::Chicken {
                    let q = u(self);
                    if q < 0.35 {
                        a.due = day + 1 + (u(self) * sp.gestation() as f32) as u64;
                    } else if q < 0.60 {
                        a.last_birth = day.saturating_sub(5);
                        a.lact_until = day + sp.lactation() / 2;
                    }
                }
                made.push(a);
            }
        }
        // Kasabada en az bir boğa, iki koç ve bir teke bulunsun (sürünün sürmesi için).
        let mut field_houses: Vec<(u32, f32)> = homes.iter().filter(|h| h.1).map(|h| (h.0, h.2)).collect();
        field_houses.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        let anyhouse = homes.first().map(|h| h.0).unwrap_or(0);
        let rich = |k: usize| field_houses.get(k).map(|h| h.0).unwrap_or(anyhouse);
        for (sp, owner) in [
            (Species::Cattle, rich(0)),
            (Species::Sheep, rich(1)),
            (Species::Sheep, rich(2)),
            (Species::Goat, rich(3)),
        ] {
            let born = day as i64 - (sp.mature_years() * 1.6 * y) as i64;
            let a = self.new_animal(sp, false, owner, born, 0.75);
            made.push(a);
        }
        made.sort_by_key(|a| a.id);
        self.livestock.animals = made;
        // Kurucu barınaklar: sürüsü olan hanelerin bir kısmı ahır/ağıl/kümesle başlar.
        for &(hid, field, _) in &homes {
            let mut s = Shelter::default();
            if field && self.livestock.rng(seed).unit() < 0.55 {
                s.ahir = 1;
            }
            if self.livestock.rng(seed).unit() < 0.40 {
                s.agil = 1;
            }
            if self.livestock.rng(seed).unit() < 0.45 {
                s.kumes = 1;
            }
            if s.ahir + s.agil + s.kumes > 0 {
                self.livestock.shelters.insert(hid, s);
            }
        }
        self.livestock.forage = self.pasture_capacity_au() * 12.0;
        let mut au: BTreeMap<u32, f32> = BTreeMap::new();
        for a in &self.livestock.animals {
            *au.entry(a.owner).or_default() += a.au(day);
        }
        for h in &mut self.homes {
            if let Some(v) = au.get(&h.house_id) {
                h.stock[Good::Hay] += v * 18.0;
            }
        }
    }

    /// Günlük hayvan yaşamı: otlak ve yem, kondisyon, hastalık, kurt/tilki, doğum,
    /// süt/yumurta/yün, öküzün eğitimi, gübre ve çift gücü.
    pub(in crate::sim) fn step_livestock_daily(&mut self) {
        if !self.livestock.initialized {
            self.init_livestock();
        }
        let day = self.day;
        let seed = self.seed;
        let season = self.season as usize;
        let winter = season == 3;
        let snow = self.weather == Weather::Snow;
        let day_in_year = day % u64::from(DAYS_PER_YEAR);
        let houses = self.live_houses();
        self.livestock.isolating.retain(|_, until| *until > day);
        self.livestock.rented_draft.retain(|_, v| v.1 > day);
        self.step_meadows();
        // Soğuk baharda ot geç bitirir: mera, anomalinin derinliği kadar gün kapalı kalır ve
        // hayvan ahırda kışlık yemle beslenmeye devam eder. Hane bunu güzden bilemez.
        let late_spring = season == 0 && day % u64::from(DAYS_PER_SEASON) < self.spring_delay();
        let graze_open = !winter && !snow && !late_spring;
        // Sert kışta hayvan ısınmak için daha çok yer.
        let cold_mul = if self.economy.is_severe_winter(self.season) { 1.2 } else { 1.0 };
        let cap_au = self.pasture_capacity_au();
        let forage_cap = cap_au * 20.0;

        // 1. Meranın yeniden büyümesi; güzün hasadı kalkmış tarlaların anızı da otlanır.
        let crop_mul = self.economy.crop_yield_mul(self.season).clamp(0.4, 1.3);
        let grow = cap_au * [1.45, 1.05, 0.50, 0.0][season] * (1.0 - self.livestock.degradation) * crop_mul;
        let stubble = if season == 2 {
            self.homes
                .iter()
                .filter(|h| h.members > 0 && h.field_id.is_some() && h.crop < 0.05)
                .count() as f32
                * 0.5
        } else {
            0.0
        };
        self.livestock.forage = (self.livestock.forage + grow + stubble).min(forage_cap);
        if winter {
            // Kışın ayakta kalan ot kar altında çürür; bahara az şey kalır.
            self.livestock.forage *= 0.96;
        }

        let n = self.livestock.animals.len();
        let sheltered = shelter_flags(&self.livestock.animals, &self.livestock.shelters);
        let grazes: Vec<bool> = self
            .livestock
            .animals
            .iter()
            .map(|a| {
                graze_open
                    && a.species != Species::Chicken
                    && !self.livestock.isolating.contains_key(&a.owner)
            })
            .collect();

        // 2. Ortak mera: talep, arz ve çobanın koruması.
        let mut demand = 0.0f32;
        let mut small_heads = 0.0f32;
        for (k, a) in self.livestock.animals.iter().enumerate() {
            if grazes[k] {
                demand += a.au(day);
                if a.species != Species::Cattle || a.age_years(day) < 1.0 {
                    small_heads += 1.0;
                }
            }
        }
        let guard = if small_heads < 1.0 {
            1.0
        } else {
            (self.livestock.herd_effort * 70.0 / small_heads).min(1.0)
        };
        let graze_eff = 0.88 + 0.12 * guard;
        let r = if demand > 0.0 { (self.livestock.forage / demand).min(1.0) } else { 1.0 };
        {
            let lv = &mut self.livestock;
            lv.forage = (lv.forage - demand * r).max(0.0);
            if graze_open {
                lv.graze_stress = 0.90 * lv.graze_stress + 0.10 * (1.0 - r);
                if lv.forage < 0.12 * forage_cap && r < 0.97 {
                    lv.degradation = (lv.degradation + 0.004).min(0.7);
                } else if lv.forage > 0.40 * forage_cap || (r >= 0.97 && demand < 0.8 * grow.max(0.01)) {
                    // Hafif otlatılan (dinlenen) mera toparlanır.
                    lv.degradation = (lv.degradation - 0.002).max(0.0);
                }
            } else {
                lv.graze_stress *= 0.97;
                lv.degradation = (lv.degradation - 0.001).max(0.0);
            }
            for (k, a) in lv.animals.iter().enumerate() {
                if grazes[k] {
                    *lv.graze_week.entry(a.owner).or_default() += a.au(day);
                }
            }
        }
        let intake = r * graze_eff;

        // 2b. Çayır biçimi: hayvanı olan hane geç baharda ve yazda kışlık otunu biçer.
        // Biçilen ot meranın ayakta duran otundan düşer — otlatmayla biçim aynı toprağı paylaşır.
        let dis = day % u64::from(DAYS_PER_SEASON);
        let mowing = season == 1 || (season == 0 && dis >= 10) || (season == 2 && dis < 4);
        if mowing && !snow {
            let spare = (self.livestock.forage - 0.30 * forage_cap).max(0.0);
            if spare > 1.0 {
                let mut au_of: BTreeMap<u32, f32> = BTreeMap::new();
                for a in &self.livestock.animals {
                    *au_of.entry(a.owner).or_default() += a.au(day);
                }
                // Biçerin gücü tokluğuna bağlıdır: aç olan tırpan sallayamaz.
                let mut adults: BTreeMap<usize, f32> = BTreeMap::new();
                for p in &self.people {
                    if p.age() >= 14.0 && p.age() < 65.0 {
                        *adults.entry(p.home).or_default() += (1.0 - p.needs.hunger).clamp(0.0, 1.0);
                    }
                }
                let mut wish: Vec<(usize, f32)> = Vec::new();
                for (hid, &hi) in &houses {
                    let caution = 1.0 + self.homes[hi].hay_caution;
                    let target = au_of.get(hid).copied().unwrap_or(0.0) * 17.0 * 1.05 * caution;
                    let lack = (target - self.homes[hi].stock[Good::Hay]).max(0.0);
                    let hands = adults.get(&hi).copied().unwrap_or(0.0).min(3.0) * 1.2;
                    let w = lack.min(hands);
                    if w > 0.01 {
                        wish.push((hi, w));
                    }
                }
                let total: f32 = wish.iter().map(|w| w.1).sum();
                if total > 0.0 {
                    let ratio = (spare * 0.5 / total).min(1.0);
                    let mut cut_sum = 0.0;
                    for (hi, w) in wish {
                        // Ağır iş fazladan yedirir (gerçek günde ~1000 kcal → ot birimi başına ~0,35
                        // yiyecek). Hane iki günlük azığının altına inmeden ancak yiyebildiği kadar biçer.
                        let h = &mut self.homes[hi];
                        let reserve = h.members as f32 * 2.0;
                        let can_eat = (h.stock.food() - reserve).max(0.0);
                        let cut = (w * ratio).min(can_eat / MOW_FOOD);
                        if cut <= 0.0 {
                            continue;
                        }
                        h.stock.meal(cut * MOW_FOOD);
                        h.stock[Good::Hay] += cut;
                        cut_sum += cut;
                    }
                    self.livestock.forage -= cut_sum;
                    self.economy.output[Good::Hay as usize] += f64::from(cut_sum);
                }
            }
        }

        // 3. Hane yemi: ahırda/kışın saman ve ot, otlak yetmezse takviye; tavuğa tahıl.
        let mut stall_need: BTreeMap<u32, f32> = BTreeMap::new();
        let mut graze_gap: BTreeMap<u32, f32> = BTreeMap::new();
        let mut herd_au: BTreeMap<u32, f32> = BTreeMap::new();
        let mut hens: BTreeMap<u32, f32> = BTreeMap::new();
        for (k, a) in self.livestock.animals.iter().enumerate() {
            if a.species == Species::Chicken {
                *hens.entry(a.owner).or_default() += a.size(day);
                continue;
            }
            *herd_au.entry(a.owner).or_default() += a.au(day);
            if grazes[k] {
                *graze_gap.entry(a.owner).or_default() += a.au(day) * (1.0 - intake);
            } else {
                *stall_need.entry(a.owner).or_default() += a.au(day) * cold_mul;
            }
        }
        let mut fed_stall: BTreeMap<u32, f32> = BTreeMap::new();
        let mut fed_sup: BTreeMap<u32, f32> = BTreeMap::new();
        let mut fed_hen: BTreeMap<u32, f32> = BTreeMap::new();
        for (&hid, &hi) in &houses {
            let au = herd_au.get(&hid).copied().unwrap_or(0.0);
            let need = stall_need.get(&hid).copied().unwrap_or(0.0);
            if need > 0.0 {
                let got = self.homes[hi].stock.take(Good::Hay, need);
                let ratio = got / need;
                fed_stall.insert(hid, ratio);
                // Yemi tükenen hane bunu unutmaz: gelecek güzlerde daha çok ot ayırır.
                if ratio < 0.95 {
                    let h = &mut self.homes[hi];
                    h.hay_caution = (h.hay_caution + 0.02 * (1.0 - ratio)).min(0.5);
                }
            }
            let gap = graze_gap.get(&hid).copied().unwrap_or(0.0);
            if gap > 0.01 && (season == 0 || r < 0.6) {
                // Kışlık ayrılan yem dokunulmaz; yalnız fazlası takviyeye gider.
                let reserve = match season {
                    2 => au * 15.0,
                    1 => au * 7.5,
                    _ => 0.0,
                };
                let spare = (self.homes[hi].stock[Good::Hay] - reserve).max(0.0);
                let got = self.homes[hi].stock.take(Good::Hay, gap.min(spare));
                fed_sup.insert(hid, got / gap);
            }
            let hn = hens.get(&hid).copied().unwrap_or(0.0);
            if hn > 0.0 {
                let cold = winter || snow;
                let need = hn * if cold { 0.05 } else { 0.010 };
                let got = self.homes[hi].stock.take(Good::Grain, need);
                let ratio = got / need;
                fed_hen.insert(hid, if cold { 0.2 + 0.8 * ratio } else { 0.6 + 0.4 * ratio });
            }
        }

        // 3b. Bakım emeği (kişi-gün/gün): sağmal hayvan ve ahırda duran hayvan çok el ister.
        // Önce çocuklar (8–13) ve yaşlılar yardım eder; kalanı yetişkinin iş gününden düşer.
        // Yetişkin gününün en çok %60'ı hayvana gider; karşılanamayan bakım ihmal olur.
        let mut care: BTreeMap<u32, f32> = BTreeMap::new();
        for (k, a) in self.livestock.animals.iter().enumerate() {
            let milking = a.female && a.lact_until > day;
            let stall = !grazes[k];
            let c = match a.species {
                Species::Cattle if milking => 0.10,
                Species::Cattle => if stall { 0.06 } else { 0.03 },
                Species::Sheep | Species::Goat if milking => 0.02,
                Species::Sheep | Species::Goat => if stall { 0.012 } else { 0.005 },
                Species::Chicken => 0.002,
            };
            *care.entry(a.owner).or_default() += c;
        }
        let mut hands: BTreeMap<usize, (f32, f32)> = BTreeMap::new();
        for p in &self.people {
            let age = p.age();
            let strength = 1.0 - 0.5 * p.needs.hunger.clamp(0.0, 1.0);
            let e = hands.entry(p.home).or_default();
            if (14.0..65.0).contains(&age) {
                e.0 += strength;
            } else if (8.0..14.0).contains(&age) || (65.0..80.0).contains(&age) {
                e.1 += 0.4 * strength;
            }
        }
        let mut neglect: BTreeMap<u32, f32> = BTreeMap::new();
        for (&hid, &hi) in &houses {
            let demand = care.get(&hid).copied().unwrap_or(0.0);
            let (adults, helpers) = hands.get(&hi).copied().unwrap_or((0.0, 0.0));
            let rest = (demand - helpers).max(0.0);
            let share = if adults > 0.05 { (rest / adults).min(0.6) } else { 0.0 };
            self.homes[hi].care_share = share;
            let unmet = (rest - share * adults).max(0.0);
            if demand > 0.0 && unmet > 0.0 {
                neglect.insert(hid, (unmet / demand).min(1.0));
            }
        }

        // 4. Hastalık havuzları: ortak mera, hane ve kasaba.
        let mut pool_graze = [(0.0f32, 0.0f32); 4];
        let mut pool_town = [(0.0f32, 0.0f32); 4];
        let mut pool_house: BTreeMap<(u32, u8), (f32, f32)> = BTreeMap::new();
        for (k, a) in self.livestock.animals.iter().enumerate() {
            for d in 1..=3u8 {
                if !disease_hits(d, a.species) {
                    continue;
                }
                let inf = if a.disease == d && a.sick(day) { 1.0 } else { 0.0 };
                let di = d as usize;
                if grazes[k] {
                    pool_graze[di].0 += inf;
                    pool_graze[di].1 += 1.0;
                }
                pool_town[di].0 += inf;
                pool_town[di].1 += 1.0;
                let e = pool_house.entry((a.owner, d)).or_default();
                e.0 += inf;
                e.1 += 1.0;
            }
        }
        // Dışarıdan bulaşma: kervan ve yolcu teması (outside_contact) riski artırır.
        let contact = self.outside_contact.min(1.0);
        let mut seeded: Vec<(u8, usize)> = Vec::new();
        for d in 1..=3u8 {
            let base = [0.0, 0.0006, 0.0004, 0.0008][d as usize];
            if self.livestock.rng(seed).unit() < base * (1.0 + 4.0 * contact) {
                let cands: Vec<usize> = (0..n)
                    .filter(|&k| {
                        let a = &self.livestock.animals[k];
                        disease_hits(d, a.species) && a.disease == 0 && a.immune[d as usize - 1] <= day
                    })
                    .collect();
                if !cands.is_empty() {
                    let pick = cands[self.livestock.rng(seed).index(cands.len())];
                    seeded.push((d, pick));
                }
            }
        }

        // Kuzu/oğlak/buzağı ve civciv için erkek varlığı.
        let mut town_male = [false; 4];
        let mut house_male: BTreeSet<(u32, Species)> = BTreeSet::new();
        for a in &self.livestock.animals {
            if a.breeding_male(day) {
                town_male[a.species.idx()] = true;
                house_male.insert((a.owner, a.species));
            }
        }

        // 5. Hayvan başına gün.
        let mut milk: BTreeMap<u32, f32> = BTreeMap::new();
        let mut eggs: BTreeMap<u32, f32> = BTreeMap::new();
        let mut dead: Vec<(usize, u8)> = Vec::new(); // (dizin, neden)
        let mut births: Vec<(usize, u32)> = Vec::new(); // (anne dizini, yavru sayısı)
        let mut new_cases: Vec<(u8, usize)> = seeded;
        let mut isolate_try: BTreeSet<u32> = BTreeSet::new();
        let fields: BTreeSet<u32> = houses
            .iter()
            .filter(|(_, &hi)| self.homes[hi].field_id.is_some())
            .map(|(&h, _)| h)
            .collect();
        let mut trained_ox: BTreeMap<u32, u32> = BTreeMap::new();
        let mut has_cow: BTreeSet<u32> = BTreeSet::new();
        let pasture_degr = self.livestock.degradation;
        let browse_fertility =
            (1.0 - 0.75 * pasture_degr - 0.55 * self.livestock.graze_stress).clamp(0.25, 1.0);
        let twin_damp = (1.0 - 1.35 * pasture_degr).clamp(0.15, 1.0);
        for k in 0..n {
            let mut u = [0.0f32; 4];
            for x in &mut u {
                *x = self.livestock.rng(seed).unit();
            }
            let live = houses.contains_key(&self.livestock.animals[k].owner);
            let a = &mut self.livestock.animals[k];
            let age = a.age_years(day);
            let sp = a.species;
            // Yem
            let f = if sp == Species::Chicken {
                if live {
                    fed_hen.get(&a.owner).copied().unwrap_or(0.6)
                } else if winter {
                    0.2
                } else {
                    0.5
                }
            } else if grazes[k] {
                let sup = fed_sup.get(&a.owner).copied().unwrap_or(0.0);
                intake + (1.0 - intake) * sup
            } else if live {
                fed_stall.get(&a.owner).copied().unwrap_or(0.0)
            } else {
                0.15
            };
            // Bakılmayan hayvan yemini de suyunu da eksik alır.
            let neg = neglect.get(&a.owner).copied().unwrap_or(0.0);
            let f = f * (1.0 - 0.5 * neg);
            let lactating = a.lact_until > day;
            let late_preg = a.due > 0 && a.due.saturating_sub(day) < sp.gestation() / 3;
            let working_ox = a.castrated && (season == 0 || season == 2) && fields.contains(&a.owner);
            let dm = if lactating {
                1.25
            } else if late_preg {
                1.15
            } else if working_ox {
                1.10
            } else if age < sp.mature_years() {
                1.10
            } else {
                1.0
            };
            let mut dc = 0.035 * (f - 0.85 * dm);
            if dc > 0.0 {
                dc *= (1.0 - a.cond) * 1.6;
            }
            if winter && !sheltered[k] {
                dc -= if snow { 0.009 } else { 0.004 }
                    * match sp {
                        Species::Sheep => 0.6,
                        Species::Chicken => 1.4,
                        _ => 1.0,
                    };
            }
            let sick = a.sick(day);
            if sick {
                dc -= 0.02;
            }
            a.cond = (a.cond + dc).clamp(0.0, 1.0);

            // Ölüm tehlikeleri (tek zar, nedenine göre).
            let old = sp.old_years();
            let annual = sp.adult_mortality() * if age > old { (0.55 * (age - old)).exp() } else { 1.0 };
            let h_age = annual / DAYS_PER_YEAR as f32;
            let h_starve = if a.cond < 0.15 { 0.03 + 0.25 * (0.15 - a.cond) / 0.15 } else { 0.0 };
            let h_dis = if sick {
                let young = age < sp.mature_years() * 0.5;
                let base = match (a.disease, young) {
                    (1, true) => 0.05,
                    (1, false) => 0.003,
                    (2, true) => 0.05,
                    (2, false) => 0.012,
                    (3, _) => 0.16,
                    _ => 0.0,
                };
                base * (1.4 - a.cond)
            } else {
                0.0
            };
            let h_new = if age < 0.15 {
                sp.newborn_hazard()
                    * (1.6 - a.cond)
                    * (1.0 + neg)
                    * if winter && !sheltered[k] { 1.8 } else { 1.0 }
            } else {
                0.0
            };
            let prey = matches!(sp, Species::Sheep | Species::Goat) || (sp == Species::Cattle && age < 1.0);
            let h_wolf = if sp == Species::Chicken {
                0.0
            } else {
                // Çoban, ücretini ödemeyen hanenin hayvanını kollamaz.
                let paid = self.livestock.fee_paid.get(&a.owner).copied().unwrap_or(1.0);
                let day_risk = if grazes[k] && prey { 0.0010 * (1.0 - guard * paid) } else { 0.0 };
                let night = if sheltered[k] {
                    0.0
                } else if winter {
                    0.0016
                } else {
                    0.0004
                } * if prey { 1.0 } else { 0.3 };
                day_risk + night
            };
            let h_fox = if sp == Species::Chicken {
                if sheltered[k] { 0.0003 } else { 0.003 }
            } else {
                0.0
            };
            let mut acc = 0.0;
            let mut cause = 0u8;
            for (c, h) in [(1u8, h_age), (2, h_starve), (3, h_dis), (4, h_new), (5, h_wolf), (6, h_fox)] {
                acc += h;
                if u[0] < acc {
                    cause = c;
                    break;
                }
            }
            if cause != 0 {
                dead.push((k, cause));
                continue;
            }

            // Hastalığın seyri
            if a.disease != 0 && a.sick_until <= day {
                let d = a.disease as usize;
                a.immune[d - 1] = day + [180, u64::MAX / 2, 120][d - 1];
                a.disease = 0;
            }
            if a.disease != 0 && live {
                isolate_try.insert(a.owner);
            }
            // Bulaşma
            if a.disease == 0 {
                for d in 1..=3u8 {
                    if !disease_hits(d, sp) || a.immune[d as usize - 1] > day {
                        continue;
                    }
                    let di = d as usize;
                    let (hi_i, hi_n) = pool_house.get(&(a.owner, d)).copied().unwrap_or((0.0, 1.0));
                    let b_house = [0.0, 0.8, 0.6, 1.0][di];
                    let b_graze = [0.0, 0.55, 0.35, 0.0][di];
                    let b_town = [0.0, 0.04, 0.03, 0.12][di] * if sheltered[k] { 0.5 } else { 1.0 };
                    let mut lambda = b_house * hi_i / hi_n.max(1.0)
                        + b_town * pool_town[di].0 / pool_town[di].1.max(1.0);
                    if grazes[k] {
                        lambda += b_graze * pool_graze[di].0 / pool_graze[di].1.max(1.0);
                    }
                    if lambda > 0.0 && u[1] < 1.0 - (-lambda).exp() {
                        new_cases.push((d, k));
                        break;
                    }
                }
            }

            // Doğum / kuluçka
            if a.due != 0 {
                if a.cond < 0.30 && u[2] < 0.02 {
                    a.due = 0; // yavru atma
                } else if a.due <= day {
                    let litter = match sp {
                        Species::Sheep => 1 + u32::from(u[2] < (0.08 + 0.22 * a.cond) * twin_damp),
                        Species::Goat => {
                            1 + u32::from(u[2] < (0.30 + 0.25 * a.cond) * twin_damp)
                                + u32::from(u[3] < 0.05 * a.cond * twin_damp)
                        }
                        Species::Cattle => 1 + u32::from(u[2] < 0.02),
                        Species::Chicken => {
                            let clutch = 4.0 + 6.0 * a.cond * u[2];
                            (clutch * (0.7 + 0.2 * a.cond)).round() as u32
                        }
                    };
                    a.due = 0;
                    a.last_birth = day;
                    a.lact_until = day + sp.lactation();
                    a.young_until = day + sp.weaning();
                    births.push((k, litter));
                }
            } else if a.female && !sick {
                let cf = ((a.cond - 0.2) / 0.5).clamp(0.0, 1.0);
                let since = day.saturating_sub(a.last_birth);
                let (ok, p) = match sp {
                    Species::Sheep | Species::Goat => (
                        season == 2 && age >= 0.9 && since >= 15 && town_male[sp.idx()],
                        0.09 * browse_fertility,
                    ),
                    Species::Cattle => (season != 3 && age >= 2.0 && since >= 15 && town_male[2], 0.03),
                    Species::Chicken => (
                        season <= 1 && age >= 0.4 && house_male.contains(&(a.owner, Species::Chicken)),
                        0.025,
                    ),
                };
                if ok && u[3] < p * cf {
                    a.due = day + sp.gestation();
                }
            }

            // Ürün: süt ve yumurta
            if a.female && a.lact_until > day && sp != Species::Chicken {
                let nursing = if a.young_until > day { 0.55 } else { 1.0 };
                let sick_mul = if sick && a.disease == 1 { 0.3 } else if sick { 0.7 } else { 1.0 };
                // Sağılmayan hayvanın sütü kesilir.
                *milk.entry(a.owner).or_default() +=
                    sp.milk() * (0.35 + 0.65 * a.cond) * nursing * sick_mul * (1.0 - 0.6 * neg);
            }
            if sp == Species::Chicken && a.female && age >= 0.4 && a.due == 0 && !sick {
                let lay = [1.0, 1.0, 0.35, 0.0][season];
                *eggs.entry(a.owner).or_default() += 0.022 * lay * (0.3 + 0.7 * a.cond);
            }
            // Öküzün koşum eğitimi ve çift gücü
            if a.castrated && age >= 1.8 && (season == 0 || season == 2) && fields.contains(&a.owner) {
                a.trained = (a.trained + 0.02).min(1.0);
            }
            if a.is_ox(day) && a.trained >= 0.4 {
                *trained_ox.entry(a.owner).or_default() += 1;
            }
            if sp == Species::Cattle && a.female && age >= 2.0 {
                has_cow.insert(a.owner);
            }
        }

        // 6. Yeni vakalar ve salgın kaydı (hayvan başına en çok bir yeni hastalık).
        new_cases.sort_unstable_by_key(|&(d, k)| (k, d));
        new_cases.dedup_by_key(|c| c.1);
        for (d, k) in new_cases {
            if dead.iter().any(|&(j, _)| j == k) {
                continue;
            }
            let dur = [0, 5, 7, 3][d as usize];
            let (owner, label) = {
                let a = &mut self.livestock.animals[k];
                a.disease = d;
                a.sick_until = day + dur;
                let kind = iyelik_bulunma(a.kind_word(day));
                (a.owner, a.display_name().map_or_else(|| kind.clone(), |n| format!("{n} adlı {kind}")))
            };
            self.note_case(d, owner, &label);
        }
        for hid in isolate_try {
            if self.livestock.isolating.contains_key(&hid) {
                continue;
            }
            let Some(&hi) = houses.get(&hid) else { continue };
            let prudence = self
                .house_head(hi)
                .and_then(|id| self.index(id))
                .map(|i| 0.5 * (self.people[i].personality.patience + self.people[i].personality.diligence))
                .unwrap_or(0.5);
            if self.livestock.rng(seed).unit() < prudence * 0.8 {
                self.livestock.isolating.insert(hid, day + 10);
            }
        }

        // 7. Ölümler.
        let mut wolf_loss: BTreeMap<u32, Vec<&'static str>> = BTreeMap::new();
        for &(k, cause) in &dead {
            let a = &self.livestock.animals[k];
            let st = &mut self.livestock.stats;
            st.by_species[a.species.idx()][usize::from(cause).clamp(1, 6)] += 1;
            match cause {
                1 => st.deaths_age += 1,
                2 => st.deaths_hunger += 1,
                3 => {
                    st.deaths_disease += 1;
                    if let Some(o) = self.livestock.outbreaks.iter_mut().find(|o| o.disease == a.disease) {
                        o.deaths += 1;
                    }
                }
                4 => st.deaths_newborn += 1,
                5 => {
                    st.deaths_wolf += 1;
                    wolf_loss.entry(a.owner).or_default().push(a.kind_word(day));
                }
                _ => st.deaths_fox += 1,
            }
        }
        // Kurt baskını: bir hanenin aynı gece birden çok hayvanı gittiyse kayda geçer.
        for (hid, kinds) in wolf_loss {
            if kinds.len() < 2 {
                continue;
            }
            let Some(&hi) = houses.get(&hid) else { continue };
            let Some(head) = self.house_head(hi) else { continue };
            let what = count_words(&kinds);
            let who = self.name(head).to_string();
            self.chronicle.record_actors(
                day,
                vec![head],
                format!("Kurtlar {who} hanesinin sürüsüne daldı: {what} telef oldu."),
            );
        }

        // 8. Doğumlar (anne kimliği sırasıyla).
        let mut newborn: Vec<Animal> = Vec::new();
        for &(k, litter) in &births {
            if dead.iter().any(|&(j, _)| j == k) {
                continue;
            }
            let (sp, owner, mcond) = {
                let a = &self.livestock.animals[k];
                (a.species, a.owner, a.cond)
            };
            for _ in 0..litter {
                let female = self.livestock.rng(seed).unit() < 0.5;
                let b = self.new_animal(sp, female, owner, day as i64, 0.45 + 0.3 * mcond);
                newborn.push(b);
            }
        }
        self.livestock.stats.births += newborn.len() as u64;
        for b in &newborn {
            self.livestock.stats.by_species[b.species.idx()][0] += 1;
        }
        if !dead.is_empty() {
            let gone: BTreeSet<usize> = dead.iter().map(|d| d.0).collect();
            let mut k = 0;
            self.livestock.animals.retain(|_| {
                let keep = !gone.contains(&k);
                k += 1;
                keep
            });
        }
        self.livestock.animals.extend(newborn);

        // 9. Ürünlerin ambara girişi; ilkbaharın 9. günü kırkım.
        for (hid, m) in milk {
            if let Some(&hi) = houses.get(&hid) {
                self.homes[hi].stock[Good::Milk] += m;
                self.economy.output[Good::Milk as usize] += f64::from(m);
                self.livestock.stats.milk += f64::from(m);
            }
        }
        for (hid, e) in eggs {
            if let Some(&hi) = houses.get(&hid) {
                self.homes[hi].stock[Good::Egg] += e;
                self.economy.output[Good::Egg as usize] += f64::from(e);
                self.livestock.stats.eggs += f64::from(e);
            }
        }
        if day_in_year == 9 {
            let mut wool: BTreeMap<u32, f32> = BTreeMap::new();
            for a in &self.livestock.animals {
                if a.age_years(day) < 0.5 {
                    continue;
                }
                let w = match a.species {
                    Species::Sheep => 1.4 * (0.5 + 0.5 * a.cond),
                    Species::Goat => 0.35,
                    _ => continue,
                };
                *wool.entry(a.owner).or_default() += w;
            }
            for (hid, w) in wool {
                if let Some(&hi) = houses.get(&hid) {
                    self.homes[hi].stock[Good::Wool] += w;
                    self.economy.output[Good::Wool as usize] += f64::from(w);
                    self.livestock.stats.wool += f64::from(w);
                }
            }
        }

        // 10. Çift gücü ve gübre.
        for (&hid, &hi) in &houses {
            let own: f32 = match trained_ox.get(&hid).copied().unwrap_or(0) {
                0 if has_cow.contains(&hid) => 0.3,
                0 => 0.0,
                1 => 0.6,
                _ => 1.0,
            };
            let rented = self.livestock.rented_draft.get(&hid).map_or(0.0, |v| v.0);
            let h = &mut self.homes[hi];
            h.draft = own.max(rented);
            if h.field_id.is_some() {
                let au = herd_au.get(&hid).copied().unwrap_or(0.0);
                h.field_prep = (h.field_prep + 0.00035 * au.min(8.0)).min(1.0);
            }
        }

        // 11. Eski soyut sürü göstergesi (çoban kararı ve ekran için) bireylerden türer.
        let total_au: f32 = self.livestock.animals.iter().map(|a| a.au(day)).sum();
        self.economy.livestock.mirror(total_au * 2.3, cap_au * 2.3);
        self.livestock.herd_effort = 0.0;
        self.close_outbreaks();
    }

    /// `place`: hayvanın iyelik + bulunma hâlinde adı ("ineğinde", "Sarıkız adlı ineğinde").
    fn note_case(&mut self, d: u8, owner: u32, place: &str) {
        let day = self.day;
        if let Some(o) = self.livestock.outbreaks.iter_mut().find(|o| o.disease == d) {
            o.cases += 1;
            o.last_case = day;
            return;
        }
        self.livestock.outbreaks.push(Outbreak { disease: d, start: day, last_case: day, cases: 1, deaths: 0 });
        self.livestock.stats.outbreaks += 1;
        let name = DISEASE_NAMES[d as usize];
        let head = self.house_index_by_id(owner).and_then(|hi| self.house_head(hi));
        match head {
            Some(h) => {
                let who = self.name(h).to_string();
                self.chronicle.record_actors(
                    day,
                    vec![h],
                    format!(
                        "Hayvanlar arasında {name} salgını başladı: ilk hastalık {who}{} {place} görüldü.",
                        ilgi_eki(&who)
                    ),
                );
            }
            None => self.chronicle.record(day, format!("Hayvanlar arasında {name} salgını başladı.")),
        }
    }

    fn close_outbreaks(&mut self) {
        let day = self.day;
        let mut ended = Vec::new();
        for (k, o) in self.livestock.outbreaks.iter().enumerate() {
            let active = self.livestock.animals.iter().any(|a| a.disease == o.disease && a.sick(day));
            if !active && day > o.last_case + 4 {
                ended.push(k);
            }
        }
        for k in ended.into_iter().rev() {
            let o = self.livestock.outbreaks.remove(k);
            let name = DISEASE_NAMES[o.disease as usize];
            let text = if o.deaths > 0 {
                format!("{name} salgını geçti: {} hayvan hastalandı, bunlardan {} tanesi öldü.", o.cases, o.deaths)
            } else {
                format!("{name} salgını geçti: {} hayvan hastalandı, ölen olmadı.", o.cases)
            };
            self.chronicle.record(day, cap_first(&text));
        }
    }
}

/// "2 koyun ve 1 kuzu" gibi sayım.
fn count_words(kinds: &[&'static str]) -> String {
    let mut c: BTreeMap<&str, usize> = BTreeMap::new();
    for k in kinds {
        *c.entry(k).or_default() += 1;
    }
    let parts: Vec<String> = c.iter().map(|(k, n)| format!("{n} {k}")).collect();
    match parts.len() {
        0 => String::new(),
        1 => parts[0].clone(),
        _ => format!("{} ve {}", parts[..parts.len() - 1].join(", "), parts[parts.len() - 1]),
    }
}

/// Cins ismin belirtme hâli (kesme işaretsiz, k → ğ yumuşamasıyla): tosunu, ineği, buzağıyı.
fn belirtme_hali(word: &str) -> String {
    let ek = belirtme_eki(word).trim_start_matches('\'');
    match word.strip_suffix('k') {
        Some(stem) if !ek.starts_with('y') => format!("{stem}ğ{ek}"),
        _ => format!("{word}{ek}"),
    }
}

/// Cins ismin 3. tekil iyelik + bulunma hâli: civcivinde, tavuğunda, keçisinde, ineğinde.
fn iyelik_bulunma(word: &str) -> String {
    let ek = belirtme_eki(word).trim_start_matches('\'');
    let v = ek.chars().last().unwrap_or('ı');
    let loc = if matches!(v, 'i' | 'ü') { "nde" } else { "nda" };
    if ek.starts_with('y') {
        return format!("{word}s{v}{loc}");
    }
    let stem = match word.strip_suffix('k') {
        Some(stem) if word.chars().filter(|c| "aeıioöuü".contains(*c)).count() > 1 => format!("{stem}ğ"),
        _ => word.to_owned(),
    };
    format!("{stem}{v}{loc}")
}

#[cfg(test)]
#[test]
fn iyelik_bulunma_cins_isim() {
    let got: Vec<String> =
        ["civciv", "tavuk", "keçi", "inek", "oğlak", "koç", "buzağı", "kuzu", "öküz"].iter().map(|w| iyelik_bulunma(w)).collect();
    assert_eq!(
        got,
        ["civcivinde", "tavuğunda", "keçisinde", "ineğinde", "oğlağında", "koçunda", "buzağısında", "kuzusunda", "öküzünde"]
    );
}

#[cfg(test)]
#[test]
fn belirtme_hali_cins_isim() {
    let got: Vec<String> = ["tosun", "inek", "buzağı", "oğlak", "koç", "teke"].iter().map(|w| belirtme_hali(w)).collect();
    assert_eq!(got, ["tosunu", "ineği", "buzağıyı", "oğlağı", "koçu", "tekeyi"]);
}

/// Bir ot birimi (1 BB-gün) biçip kurutmanın fazladan yedirdiği yiyecek.
const MOW_FOOD: f32 = 0.35;

fn cap_first(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// Hanenin bir hayvanı tutma önceliği (düşük olan önce satılır/kesilir).
fn keep_priority(a: &Animal, day: u64, has_field: bool) -> f32 {
    keep_priority_with(a, day, has_field, false)
}

fn keep_priority_with(a: &Animal, day: u64, has_field: bool, sole_breeder: bool) -> f32 {
    if sole_breeder && a.breeding_male(day) {
        return 12.0;
    }
    let age = a.age_years(day);
    let old = age > a.species.old_years();
    let base = match a.species {
        Species::Cattle if a.castrated => {
            if has_field { 9.0 + a.trained } else { 3.0 }
        }
        Species::Cattle if a.female => 8.0,
        Species::Cattle => 3.5,
        Species::Sheep | Species::Goat if a.female => 6.0,
        Species::Sheep | Species::Goat => 2.0,
        Species::Chicken if a.female => 4.0,
        Species::Chicken => 1.0,
    };
    base + a.cond - if old { 4.0 } else { 0.0 } - if age < a.species.mature_years() && !a.female { 1.0 } else { 0.0 }
}

impl Sim {
    /// Haftalık hayvancılık: sahipsiz sürü, hane kararları, hayvan pazarı, çift kirası,
    /// çoban ücreti, mera kavgası ve otlakiye.
    pub(in crate::sim) fn step_livestock_weekly(&mut self) {
        if !self.livestock.initialized {
            return;
        }
        self.settle_orphan_animals();
        self.manage_herds();
        self.animal_market();
        self.rent_oxen();
        self.settle_grazing_fees();
        self.pasture_disputes();
        self.herd_milestones();
    }

    /// Satıcıya ödeme: yaşayan hane, gurbetçi hesabı ya da kasaba kasası.
    fn pay_animal_owner(&mut self, owner: u32, cents: u64) {
        if owner == 0 {
            self.laws.stats.treasury_cents += cents;
            return;
        }
        if let Some(hi) = self.house_index_by_id(owner) {
            self.homes[hi].coins += cents;
            self.homes[hi].record_livelihood_income(self.day, cents);
            return;
        }
        if self.diaspora.aid_of_house(owner).is_some() {
            self.credit_missing_owner(OwnerRef::Household(owner), cents);
            return;
        }
        // Dağılmış hane: bedel kasabadaki eski üyesinin yeni hanesine; kimse yoksa kasaba malı satışı.
        let heir = self
            .vacated_house_successors(owner)
            .into_iter()
            .filter_map(|id| self.index(id))
            .map(|i| self.people[i].home)
            .find(|&hi| self.homes[hi].members > 0);
        match heir {
            Some(hi) => {
                self.homes[hi].coins += cents;
                self.homes[hi].record_livelihood_income(self.day, cents);
            }
            None => self.laws.stats.treasury_cents += cents,
        }
    }

    /// Kesim: et (ve deri/don) sahibin ambarına; sahibi yoksa hayvan yalnız silinir.
    fn slaughter_animals(&mut self, ids: &BTreeSet<u32>) {
        if ids.is_empty() {
            return;
        }
        let day = self.day;
        let houses = self.live_houses();
        // (et, deri, baş sayısı) sahibine göre; tavuğun derisi işlenmez.
        let mut meat: BTreeMap<u32, (f32, f32, u32)> = BTreeMap::new();
        for a in self.livestock.animals.iter().filter(|a| ids.contains(&a.id)) {
            let e = meat.entry(a.owner).or_default();
            e.0 += a.meat(day);
            if a.species != Species::Chicken {
                e.1 += a.au(day) / 0.16 * 0.4;
                e.2 += 1;
            }
        }
        for a in self.livestock.animals.iter().filter(|a| ids.contains(&a.id)) {
            self.livestock.stats.by_species[a.species.idx()][7] += 1;
        }
        self.livestock.animals.retain(|a| !ids.contains(&a.id));
        self.livestock.stats.slaughtered += ids.len() as u64;
        for (hid, (m, culled, heads)) in meat {
            if let Some(&hi) = houses.get(&hid) {
                let (m, culled) = if heads > 0 { self.butcher_job(hi, m, culled, heads) } else { (m, culled) };
                self.homes[hi].stock[Good::Meat] += m;
                self.economy.output[Good::Meat as usize] += f64::from(m);
                self.livestock.stats.meat += f64::from(m);
                self.craft_cull_byproducts(hi, culled);
            }
        }
    }

    /// Kesimi kim yapar: hanenin en becerikli yetişkini; acemiyse ve kasabada usta kasap
    /// varsa usta tutulur (parayla, nakit yoksa etten pay). Beceri yalnız kesim yaptıkça
    /// artar; usta keserken haneden izleyen de biraz öğrenir (usta-çırak). Acemi kesimde et
    /// ve deri fire verir. Dönüş: (eve kalan et, işlenecek deri).
    fn butcher_job(&mut self, hi: usize, meat: f32, hide: f32, heads: u32) -> (f32, f32) {
        let butcher = crate::person::Profession::Butcher as usize;
        let adults = |p: &crate::person::Person| p.age_days >= 14 * DAYS_PER_YEAR;
        let own = (0..self.people.len())
            .filter(|&i| self.people[i].home == hi && adults(&self.people[i]))
            .max_by(|&a, &b| {
                self.people[a].law.ext_skills[butcher].total_cmp(&self.people[b].law.ext_skills[butcher])
            });
        let own_skill = own.map_or(0.0, |i| self.people[i].law.ext_skills[butcher]);
        let master = (0..self.people.len())
            .filter(|&i| self.people[i].home != hi && adults(&self.people[i]))
            .filter(|&i| self.people[i].law.ext_skills[butcher] >= 0.55)
            .max_by(|&a, &b| {
                self.people[a].law.ext_skills[butcher].total_cmp(&self.people[b].law.ext_skills[butcher])
            });
        let meat_value = meat * self.economy.price[Good::Meat as usize] * 100.0;
        let mut meat_home = meat;
        let (cutter, skill) = match master {
            Some(mi) if own_skill < 0.35 && self.people[mi].law.ext_skills[butcher] > own_skill + 0.25 => {
                // Kasap ücreti: etin değerinin ~%8'i; nakit yoksa etin %12'si.
                let fee = (meat_value * 0.08).round() as u64;
                let mh = self.people[mi].home;
                if fee > 0 && self.homes[hi].coins >= fee * 3 {
                    self.homes[hi].coins -= fee;
                    self.homes[mh].coins += fee;
                    self.homes[mh].record_livelihood_income(self.day, fee);
                } else {
                    let share = meat * 0.12;
                    meat_home -= share;
                    self.homes[mh].stock[Good::Meat] += share;
                    self.livestock.stats.paid_in_share += 1;
                }
                self.livestock.stats.hired_slaughters += 1;
                // Usta keserken hanenin kesimi izleyen yetişkini biraz öğrenir.
                if let Some(oi) = own {
                    let s = &mut self.people[oi].law.ext_skills[butcher];
                    *s = (*s + (1.0 - *s) * (0.006 * heads as f32).min(0.5)).min(1.0);
                }
                let s = self.people[mi].law.ext_skills[butcher];
                (Some(mi), s)
            }
            _ => (own, own_skill),
        };
        if let Some(ci) = cutter {
            // Beceri kesim kesim, azalan getiriyle artar: büyükbaş kesimi daha çok öğretir.
            let s = &mut self.people[ci].law.ext_skills[butcher];
            *s = (*s + (1.0 - *s) * (0.012 * heads as f32).min(0.5)).min(1.0);
        }
        let meat_yield = 0.85 + 0.15 * skill;
        let hide_yield = 0.60 + 0.40 * skill;
        (meat_home * meat_yield, hide * hide_yield)
    }

    /// Hanesi dağılan hayvanlar: hane göçtüyse satılıp bedeli gurbet hesabına geçer;
    /// üyeler kasabada başka hanelere dağıldıysa onlara miras kalır; kimse yoksa kasaba malı olur.
    fn settle_orphan_animals(&mut self) {
        let houses = self.live_houses();
        let day = self.day;
        let orphan_owners: BTreeSet<u32> = self
            .livestock
            .animals
            .iter()
            .filter(|a| a.owner != 0 && !houses.contains_key(&a.owner))
            .map(|a| a.owner)
            .collect();
        for hid in orphan_owners {
            if self.diaspora.aid_of_house(hid).is_some() {
                for a in self.livestock.animals.iter_mut().filter(|a| a.owner == hid && !a.for_sale) {
                    a.for_sale = true;
                    a.listed_day = day;
                }
                continue;
            }
            let heirs: Vec<usize> = self
                .vacated_house_successors(hid)
                .into_iter()
                .filter_map(|id| self.index(id))
                .map(|i| self.people[i].home)
                .filter(|&hi| self.homes[hi].members > 0)
                .collect();
            let mut k = 0usize;
            for a in self.livestock.animals.iter_mut().filter(|a| a.owner == hid) {
                if heirs.is_empty() {
                    a.owner = 0;
                    a.for_sale = true;
                    a.listed_day = day;
                } else {
                    a.owner = self.homes[heirs[k % heirs.len()]].house_id;
                    a.for_sale = false;
                    k += 1;
                }
            }
        }
    }

    fn manage_herds(&mut self) {
        let day = self.day;
        let seed = self.seed;
        let season = self.season as usize;
        let dis = day % u64::from(DAYS_PER_YEAR);
        let houses = self.live_houses();
        let winter_left = if season == 3 {
            (u64::from(DAYS_PER_YEAR) - dis) as f32 + 1.0
        } else {
            17.0
        };
        let late_days = if season == 0 {
            self.spring_delay().saturating_sub(day % u64::from(DAYS_PER_SEASON))
        } else {
            0
        };
        // Türün kasaba içinde satışta bekleyen hayvanı (ucuzdan alım için).
        let mut listed = [0usize; 4];
        for a in &self.livestock.animals {
            if a.for_sale && a.disease == 0 {
                listed[a.species.idx()] += 1;
            }
        }
        let price_idx = self.livestock.price_dev.map(|d| 1.0 + d);
        let cap_au = self.pasture_capacity_au();
        let town_au: f32 = self.livestock.animals.iter().map(|a| a.au(day)).sum();
        let pasture_ok = self.livestock.graze_stress < 0.08
            && self.livestock.degradation < 0.25
            && town_au < cap_au * 1.1;
        let town_bulls = self.livestock.animals.iter().filter(|a| a.is_bull(day)).count();
        let mut town_rams = [0usize; 2];
        let mut breeders = [0usize; 4];
        for a in &self.livestock.animals {
            if a.breeding_male(day) {
                breeders[a.species.idx()] += 1;
                if matches!(a.species, Species::Sheep | Species::Goat) {
                    town_rams[a.species.idx()] += 1;
                }
            }
        }
        let cows_town = self
            .livestock
            .animals
            .iter()
            .filter(|a| a.species == Species::Cattle && a.female && a.adult(day))
            .count();
        let sole = |a: &Animal| a.breeding_male(day) && a.species != Species::Chicken && breeders[a.species.idx()] <= 1;
        // Kasabanın damızlık ihtiyacı: 30 koyun/keçiye bir koç/teke, 25 ineğe bir boğa.
        let mut females = [0usize; 4];
        for a in &self.livestock.animals {
            if a.female && a.adult(day) {
                females[a.species.idx()] += 1;
            }
        }
        let needed = [1 + females[0] / 30, 1 + females[1] / 30, 1 + females[2] / 25, 0];
        // Yedek damızlık: kasaba ihtiyacının bir fazlası kadar genç erkek büyütülür.
        let mut young_reserve = [0usize; 2];
        let mut spare_males = [
            town_rams[0].saturating_sub(needed[0]),
            town_rams[1].saturating_sub(needed[1]),
            town_bulls.saturating_sub(needed[2]),
            0,
        ];
        let mut by_house: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
        for (k, a) in self.livestock.animals.iter().enumerate() {
            by_house.entry(a.owner).or_default().push(k);
        }
        let hay_price = (self.economy.price[Good::Hay as usize] * 100.0).max(1.0);
        // Kasabada satılabilir ot: hanelerin kendi kış ihtiyacı üstündeki stoğu.
        let mut au_by: BTreeMap<u32, f32> = BTreeMap::new();
        for a in &self.livestock.animals {
            *au_by.entry(a.owner).or_default() += a.au(day);
        }
        let town_spare: f32 = houses
            .iter()
            .map(|(hid, &hi)| {
                let own = au_by.get(hid).copied().unwrap_or(0.0) * winter_left;
                (self.homes[hi].stock[Good::Hay] - own).max(0.0)
            })
            .sum();
        let buyers = houses.len().max(1) as f32;
        let mut to_kill: BTreeSet<u32> = BTreeSet::new();
        let mut wants: Vec<(u32, Species, bool, u64)> = Vec::new();
        let mut male_pool = [0usize; 4];
        for a in &self.livestock.animals {
            if !a.female && !a.castrated && a.age_years(day) >= 0.3 {
                male_pool[a.species.idx()] += 1;
            }
        }
        let guard_male = |a: &Animal| {
            !a.female
                && !a.castrated
                && a.species != Species::Chicken
                && a.age_years(day) >= 0.3
                && male_pool[a.species.idx()] <= needed[a.species.idx()] + 1
        };
        let mut keep_bull = town_bulls < 1 + cows_town / 25;
        let _ = needed;
        for (&hid, &hi) in &houses {
            let idxs = by_house.get(&hid).cloned().unwrap_or_default();
            let has_field = self.homes[hi].field_id.is_some();
            let members = self.homes[hi].members.max(1);
            let au: f32 = idxs.iter().map(|&k| self.livestock.animals[k].au(day)).sum();
            // Kışlık yem bütçesi: kalan kış günleri × BB (+ pay). Hane kışın ne kadar
            // süreceğini bilemez; olağan kışa göre hesaplar, yalnız geçmişte yaşadığı
            // açlık kadar fazladan ayırır. Temkin yıllar içinde söner.
            let caution = {
                let h = &mut self.homes[hi];
                h.hay_caution *= 0.97;
                1.0 + h.hay_caution
            };
            let need = au * winter_left * if season <= 2 { caution } else { 1.0 };
            self.homes[hi].fodder_need = match season {
                // Geç bahar: mera açılana dek ahırda yem gider.
                0 => au * late_days as f32,
                3 => need,
                _ => need * 1.05,
            };
            let crop = self.homes[hi].crop;
            let straw_ahead = if has_field && season <= 2 { crop * 185.0 * 0.10 } else { 0.0 };
            let have = self.homes[hi].stock[Good::Hay] + straw_ahead;
            let reserve_cash = members as u64 * 450;
            let free_cash = self.homes[hi].coins.saturating_sub(reserve_cash);
            let afford_hay = (free_cash as f32 / hay_price).min(town_spare / buyers * 2.0);
            let mut steers = 0;
            let mut ewes = [0usize; 2];
            for &k in &idxs {
                let a = &self.livestock.animals[k];
                if a.species == Species::Cattle && a.castrated {
                    steers += 1;
                }
                if a.female && a.adult(day) && matches!(a.species, Species::Sheep | Species::Goat) {
                    ewes[a.species.idx()] += 1;
                }
            }
            // A) Erkek danalar: tarlası olan hane çift için iğdiş eder; kasabada boğa yoksa biri boğa kalır.
            for &k in &idxs {
                let a = &mut self.livestock.animals[k];
                let age = a.age_years(day);
                if a.species == Species::Cattle && !a.female && !a.castrated && (0.8..1.5).contains(&age) {
                    if keep_bull {
                        keep_bull = false;
                    } else if has_field && steers < 2 {
                        a.castrated = true;
                        steers += 1;
                    }
                }
            }
            // A2) Fiyat beklentisi ve dişi elde tutma (sığır döngüsü): hane hayvan fiyatını
            // geçmişine göre okur. Sabırlı hane uzun hafızalıdır, hırslı hane eğilimi büyütür.
            // Fiyat beklentinin üstündeyse genç dişiler damızlığa ayrılır (arz bugün daralır,
            // yarın büyür); altındaysa genç dişiler satılır (bugün bolluk, yarın kıtlık).
            let (patience, ambition) = {
                let adults: Vec<&crate::person::Person> = self
                    .people
                    .iter()
                    .filter(|p| p.home == hi && p.age_days >= 16 * DAYS_PER_YEAR)
                    .collect();
                let n = adults.len().max(1) as f32;
                (
                    adults.iter().map(|p| p.personality.patience).sum::<f32>() / n,
                    adults.iter().map(|p| p.personality.ambition).sum::<f32>() / n,
                )
            };
            let mut signal = [0.0f32; 4];
            for s in 0..4 {
                let e = &mut self.homes[hi].lv_expect[s];
                if *e <= 0.0 {
                    *e = price_idx[s];
                }
                let gap = price_idx[s] / e.max(0.05) - 1.0;
                signal[s] = gap * (1.0 + 0.8 * ambition);
                *e += (0.015 + 0.05 * (1.0 - patience)) * (price_idx[s] - *e);
            }
            if season == 2 {
                // Hane çekirdek damızlığını (türün ilk 3 dişisi) beklentiyle elden çıkarmaz.
                // Damızlık sayımı: satışta olmayan, yarım yaşını geçmiş dişiler (düveler dahil).
                let mut core = [0usize; 4];
                for &k in &idxs {
                    let a = &self.livestock.animals[k];
                    if a.female && !a.for_sale && a.age_years(day) >= 0.5 {
                        core[a.species.idx()] += 1;
                    }
                }
                for &k in &idxs {
                    let a = &mut self.livestock.animals[k];
                    let s = a.species.idx();
                    if core[s] <= 3 {
                        continue;
                    }
                    if a.species == Species::Chicken || !a.female {
                        continue;
                    }
                    let age = a.age_years(day);
                    let young = (0.5..2.5).contains(&age);
                    if signal[s] > 0.10 && a.for_sale && a.adult(day) {
                        a.for_sale = false;
                        self.livestock.stats.retained += 1;
                    } else if signal[s] < -0.10 && young && !a.for_sale {
                        // Kararlılık: her genç dişi için ayrı (belirlenimci) eşik.
                        let h = ((a.id as u64).wrapping_mul(0x9E37_79B9) ^ day) % 100;
                        if (h as f32) < (-signal[s] * 150.0).min(60.0) {
                            core[s] -= 1;
                            a.for_sale = true;
                            a.listed_day = day;
                            self.livestock.stats.liquidated += 1;
                        }
                    }
                }
            }
            // B) Güz ayıklaması: fazla erkek, yaşlı dişi, fazla horoz.
            let mut rooster_kept = false;
            let mut breeder_kept = [false; 2];
            let mut sorted = idxs.clone();
            sorted.sort_by(|&x, &y| {
                let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                b.cond.total_cmp(&a.cond).then(a.id.cmp(&b.id))
            });
            for &k in &sorted {
                let a = &self.livestock.animals[k];
                let age = a.age_years(day);
                let sell = |a: &Animal| !a.for_sale;
                match a.species {
                    Species::Chicken if !a.female && age >= 0.3 => {
                        if rooster_kept {
                            to_kill.insert(a.id);
                        } else {
                            rooster_kept = true;
                        }
                    }
                    Species::Chicken if age > a.species.old_years() => {
                        to_kill.insert(a.id);
                    }
                    Species::Sheep | Species::Goat if season == 2 && !a.female && age >= 0.5 => {
                        let s = a.species.idx();
                        let need_breeder = ewes[s] >= 6 && !breeder_kept[s];
                        let is_breeder = a.breeding_male(day);
                        if need_breeder {
                            breeder_kept[s] = true;
                        } else if is_breeder && spare_males[s] == 0 {
                            // kasabanın tek(ler) damızlığı satılmaz
                        } else if !is_breeder && town_rams[s] + young_reserve[s] < needed[s] + 1 {
                            young_reserve[s] += 1;
                        } else if sell(a) {
                            if is_breeder {
                                spare_males[s] -= 1;
                            }
                            let id = a.id;
                            if let Some(x) = self.livestock.animals.iter_mut().find(|x| x.id == id) {
                                x.for_sale = true;
                                x.listed_day = day;
                            }
                        }
                    }
                    Species::Sheep | Species::Goat if season == 2 && a.female && age > a.species.old_years() => {
                        to_kill.insert(a.id);
                    }
                    Species::Cattle if !a.female && !a.castrated && age >= 1.6 && spare_males[2] > 0 && sell(a) => {
                        spare_males[2] -= 1;
                        let id = a.id;
                        if let Some(x) = self.livestock.animals.iter_mut().find(|x| x.id == id) {
                            x.for_sale = true;
                            x.listed_day = day;
                        }
                    }
                    Species::Cattle if season == 2 && age > a.species.old_years() + 1.0 => {
                        to_kill.insert(a.id);
                    }
                    _ => {}
                }
            }
            // B1) Güzün dört haftadır alıcı bulamayan ilan kesilir (besi ve kurbanlık); mera
            // daralmışsa satılamayan fazla her mevsim kesilir.
            if season == 2
                || ((self.livestock.graze_stress > 0.20 || self.livestock.degradation > 0.25) && season != 3)
            {
                // Az sayıdaki sığır (çift, süt) kesilmez; yaşlısı dışında elde tutulur.
                let cattle_n = idxs.iter().filter(|&&k| self.livestock.animals[k].species == Species::Cattle).count();
                for &k in &idxs {
                    let a = &self.livestock.animals[k];
                    let keep_cow = a.species == Species::Cattle
                        && cattle_n <= 4
                        && a.age_years(day) < Species::Cattle.old_years();
                    if a.for_sale && day.saturating_sub(a.listed_day) >= 28 && !sole(a) && !keep_cow {
                        to_kill.insert(a.id);
                    }
                }
            }
            // B2) Tavuk sürüsü: yılda ~1,3 tahıl yer; hane ancak tahıl artığı kadar tavuk besler.
            let grain = self.homes[hi].stock[Good::Grain];
            let hen_budget = 4.0 + ((grain - members as f32 * 6.0) / 1.3).max(0.0);
            let mut flock: Vec<usize> = idxs
                .iter()
                .copied()
                .filter(|&k| {
                    let a = &self.livestock.animals[k];
                    a.species == Species::Chicken && a.female && a.age_years(day) >= 0.15
                })
                .collect();
            if flock.len() as f32 > hen_budget * 1.15 {
                flock.sort_by(|&x, &y| {
                    let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                    keep_priority(a, day, has_field)
                        .total_cmp(&keep_priority(b, day, has_field))
                        .then(a.id.cmp(&b.id))
                });
                let excess = flock.len() - hen_budget as usize;
                for &k in flock.iter().take(excess) {
                    to_kill.insert(self.livestock.animals[k].id);
                }
            }
            // B3) Mera daralınca büyük sürünün sahibi fazlasını satışa çıkarır; satılmayan kesilir.
            let listed_any = idxs.iter().any(|&k| self.livestock.animals[k].for_sale);
            let stress = self.livestock.graze_stress;
            // Bozulmuş merada adil pay da küçülür: payını aşan hane sürüsünü azaltır.
            let degr = self.livestock.degradation;
            // Sürü sınırı: kışlatabildiği ot (+ bir hayvanlık hak) ile ortak hak payının küçüğü.
            // Hak payı: bozulmamış meranın hane başına düşen yükünün 1,5 katı (ortak hak).
            let stint_cap = (self.homes[hi].hay_at_winter / (17.0 * 1.05) + 1.0)
                .min(1.5 * cap_au * (1.0 - degr) / buyers);
            // Sayım yaz merasına çıkarken ve güzde yapılır (bahar doğumları önce görülür).
            let over_stint = self.livestock.stint && (season == 1 || season == 2) && au > stint_cap;
            if over_stint || (season != 3 && (stress > 0.20 || degr > 0.25) && au > cap_au * (1.0 - degr) / buyers) {
                // Önce küçükbaş elden çıkar; az sayıdaki sığır (çift, süt) elde tutulur.
                let cattle_n = idxs.iter().filter(|&&k| self.livestock.animals[k].species == Species::Cattle).count();
                let mut order: Vec<usize> = idxs
                    .iter()
                    .copied()
                    .filter(|&k| {
                        let a = &self.livestock.animals[k];
                        a.species != Species::Chicken
                            && !(a.species == Species::Cattle && cattle_n <= 4)
                            && !sole(a)
                            && (listed_any == a.for_sale)
                    })
                    .collect();
                order.sort_by(|&x, &y| {
                    let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                    keep_priority(a, day, has_field)
                        .total_cmp(&keep_priority(b, day, has_field))
                        .then(a.id.cmp(&b.id))
                });
                let n_out = if listed_any { order.len() } else { (order.len() as f32 * 0.25).ceil() as usize };
                for &k in order.iter().take(n_out) {
                    let a = &mut self.livestock.animals[k];
                    if a.for_sale && day.saturating_sub(a.listed_day) >= 21 && (stress > 0.25 || degr > 0.25 || over_stint) {
                        to_kill.insert(a.id);
                    } else if !a.for_sale {
                        a.for_sale = true;
                        a.listed_day = day;
                    }
                }
            }
            // C) Yem açığı: güzün ve kışın yemi yetmeyecek hane önce satar, sonra keser.
            if season >= 2 && need > 1.0 {
                let ratio = (have + afford_hay * 0.6) / need;
                if ratio < 0.9 {
                    let mut order: Vec<usize> = idxs
                        .iter()
                        .copied()
                        .filter(|&k| {
                            let a = &self.livestock.animals[k];
                            a.species != Species::Chicken && !sole(a) && !guard_male(a)
                        })
                        .collect();
                    // Dişi çekirdek: bir güzde dişilerin yarısından fazlası elden çıkmaz.
                    let mut fem_total = [0usize; 4];
                    for &k in &idxs {
                        let a = &self.livestock.animals[k];
                        if a.female {
                            fem_total[a.species.idx()] += 1;
                        }
                    }
                    let mut fem_out = [0usize; 4];
                    order.sort_by(|&x, &y| {
                        let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                        keep_priority_with(a, day, has_field, sole(a))
                            .total_cmp(&keep_priority_with(b, day, has_field, sole(b)))
                            .then(a.id.cmp(&b.id))
                    });
                    let mut covered = have + afford_hay * 0.6;
                    let mut projected = need;
                    for k in order {
                        if covered >= projected * 0.95 {
                            break;
                        }
                        let a = &mut self.livestock.animals[k];
                        if a.female {
                            let si = a.species.idx();
                            if (fem_out[si] + 1) * 2 > fem_total[si] {
                                continue;
                            }
                            // Damızlık dişi hanenin birikimidir: kasaplık fiyatına düşmüşken
                            // satmak yerine yemi kısıp kışı çıkarmayı umar.
                            let lost = (1.0 - price_idx[si]).max(0.0);
                            if a.adult(day) && covered >= projected * (0.95 - 0.6 * lost) {
                                continue;
                            }
                            fem_out[si] += 1;
                        }
                        projected -= a.au(day) * winter_left;
                        let late = season == 3 || dis >= 40;
                        if a.for_sale && (late && day.saturating_sub(a.listed_day) >= 7) {
                            to_kill.insert(a.id);
                        } else if !a.for_sale {
                            a.for_sale = true;
                            a.listed_day = day;
                        }
                        covered += 0.0;
                    }
                }
            }
            // D) Açlıkta kesim: ambar boş, hane açsa bir hayvan kesilir.
            let hungry = self
                .people
                .iter()
                .filter(|p| p.home == hi)
                .map(|p| p.needs.hunger)
                .fold(0.0f32, f32::max);
            if self.homes[hi].stock.food() < members as f32 * 0.7 && hungry > 0.35 {
                let pick = idxs
                    .iter()
                    .copied()
                    .filter(|&k| !to_kill.contains(&self.livestock.animals[k].id) && !sole(&self.livestock.animals[k]))
                    .min_by(|&x, &y| {
                        let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                        keep_priority_with(a, day, has_field, sole(a))
                            .total_cmp(&keep_priority_with(b, day, has_field, sole(b)))
                            .then(a.id.cmp(&b.id))
                    });
                if let Some(k) = pick {
                    to_kill.insert(self.livestock.animals[k].id);
                }
            }
            // D2) Darlıkta satış: kesesi boş, ambarı azalmış hane nakit için hayvan ilana çıkarır.
            // Herkes aynı anda satınca alıcı az kalır ve fiyat düşer.
            if self.homes[hi].coins < members as u64 * 150 && self.homes[hi].stock.food() < members as f32 * 4.0 {
                let pick = idxs
                    .iter()
                    .copied()
                    .filter(|&k| {
                        let a = &self.livestock.animals[k];
                        a.species != Species::Chicken
                            && !a.for_sale
                            && !sole(a)
                            && !to_kill.contains(&a.id)
                            && a.age_years(day) >= 0.3
                    })
                    .min_by(|&x, &y| {
                        let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
                        keep_priority_with(a, day, has_field, sole(a))
                            .total_cmp(&keep_priority_with(b, day, has_field, sole(b)))
                            .then(a.id.cmp(&b.id))
                    });
                if let Some(k) = pick {
                    let a = &mut self.livestock.animals[k];
                    a.for_sale = true;
                    a.listed_day = day;
                }
            }
            let wants_before = wants.len();
            // E) Alım isteği: kese, yem ve mera elveriyorsa.
            if season != 3 && pasture_ok {
                let fodder_ok = season == 0 || have >= need * 1.1 + 10.0;
                let count = |sp: Species, female: bool| {
                    idxs.iter()
                        .filter(|&&k| {
                            let a = &self.livestock.animals[k];
                            a.species == sp && a.female == female
                        })
                        .count()
                };
                let hen_n = count(Species::Chicken, true);
                let rooster = count(Species::Chicken, false) > 0;
                let cows = count(Species::Cattle, true);
                let milkers = cows + count(Species::Goat, true) + count(Species::Sheep, true);
                let own_draft = self.homes[hi].draft;
                let free = free_cash;
                let r = self.livestock.rng(seed).unit();
                if hen_n >= 2 && !rooster && free > 150 {
                    wants.push((hid, Species::Chicken, false, free / 4));
                } else if hen_n < 3 && free > 300 && r < 0.5 {
                    wants.push((hid, Species::Chicken, true, free / 3));
                } else if let Some(sp) = [Species::Sheep, Species::Goat]
                    .into_iter()
                    .find(|sp| breeders[sp.idx()] == 0 && ewes[sp.idx()] >= 3 && free > 600)
                {
                    wants.push((hid, sp, false, free / 3));
                } else if town_bulls == 0 && cows > 0 && free > 4_000 {
                    wants.push((hid, Species::Cattle, false, free / 2));
                } else if has_field && own_draft < 0.55 && steers < 2 && free > 6_000 && fodder_ok {
                    wants.push((hid, Species::Cattle, false, free / 2));
                } else if cows == 0 && free > 5_000 && fodder_ok && r < 0.6 {
                    wants.push((hid, Species::Cattle, true, free / 2));
                } else if milkers == 0 && free > 1_000 && r < 0.6 {
                    wants.push((hid, Species::Goat, true, free / 3));
                } else if fodder_ok && free > 2_500 && r < 0.25 + 0.3 * (free as f32 / 20_000.0).min(1.0) {
                    wants.push((hid, Species::Sheep, true, free / 4));
                }
            }
            // E2) Ucuzdan alım: fiyat düşmüşken kesesi ve yemi olan hane, satışa çıkmış
            // hayvanı alır. Darlık yılında sürüler yoksuldan varlıklıya böyle geçer.
            if wants.len() == wants_before && free_cash > 2_000 && season != 3 {
                let cheapest = [Species::Sheep, Species::Goat, Species::Cattle]
                    .into_iter()
                    .filter(|sp| listed[sp.idx()] > 0 && price_idx[sp.idx()] < 0.8)
                    .min_by(|a, b| price_idx[a.idx()].total_cmp(&price_idx[b.idx()]));
                if let Some(sp) = cheapest {
                    let extra = if sp == Species::Cattle { 1.0 } else { 0.2 } * 17.0;
                    let feed_ok = (season <= 1 && pasture_ok) || have >= need * 1.1 + extra;
                    let r = self.livestock.rng(seed).unit();
                    if feed_ok && r < (0.8 - price_idx[sp.idx()]) * 2.0 {
                        wants.push((hid, sp, true, free_cash / 3));
                    }
                }
            }
            // F) Barınak: gece dışarıda kalan hayvan varsa ahır / ağıl / kümes yapılır.
            self.plan_shelter(hid, hi, &idxs);
        }
        self.slaughter_animals(&to_kill);
        // Satılmayan ilanlar: bahar ve yazda beş hafta sonra geri çekilir.
        for a in &mut self.livestock.animals {
            if a.for_sale
                && season < 2
                && a.owner != 0
                && houses.contains_key(&a.owner)
                && day.saturating_sub(a.listed_day) > 35
            {
                a.for_sale = false;
            }
        }
        self.livestock.wants = wants;
    }

    fn plan_shelter(&mut self, hid: u32, hi: usize, idxs: &[usize]) {
        let day = self.day;
        let s = self.livestock.shelters.get(&hid).copied().unwrap_or_default();
        let mut cattle = 0.0f32;
        let mut small = 0.0f32;
        let mut hens = 0.0f32;
        for &k in idxs {
            match self.livestock.animals[k].species {
                Species::Cattle => cattle += 1.0,
                Species::Chicken => hens += 1.0,
                _ => small += 1.0,
            }
        }
        // (tür, odun, taş): yalnız gerçekten sığmayan için.
        let want = if cattle > f32::from(s.ahir) * 4.0 {
            Some((0u8, 8.0f32, 3.0f32))
        } else if small > f32::from(s.agil) * 20.0 + (f32::from(s.ahir) * 4.0 - cattle).max(0.0) * 5.0 {
            Some((1, 5.0, 0.0))
        } else if hens >= 3.0 && hens > f32::from(s.kumes) * 15.0 {
            Some((2, 1.5, 0.0))
        } else {
            None
        };
        let h = &mut self.homes[hi];
        let Some((kind, wood, stone)) = want else {
            h.build_wood = 0.0;
            h.build_stone = 0.0;
            return;
        };
        // Barınağı ancak geçimi yerinde hane yapar (ambar ve kese).
        let n = h.members.max(1) as f32;
        let food_ok = h.stock.food() >= n * 2.0;
        if h.stock[Good::Wood] >= wood + n * 0.3 && h.stock[Good::Stone] >= stone && food_ok {
            h.stock.take(Good::Wood, wood);
            h.stock.take(Good::Stone, stone);
            h.build_wood = 0.0;
            h.build_stone = 0.0;
            let e = self.livestock.shelters.entry(hid).or_default();
            let first = match kind {
                0 => {
                    e.ahir += 1;
                    e.ahir == 1
                }
                1 => {
                    e.agil += 1;
                    e.agil == 1
                }
                _ => {
                    e.kumes += 1;
                    e.kumes == 1
                }
            };
            self.livestock.stats.shelters_built += 1;
            if first || kind == 0 {
                if let Some(head) = self.house_head(hi) {
                    let who = self.name(head).to_string();
                    let what = match (kind, first) {
                        (0, true) => "evinin yanına ahır yaptı",
                        (0, false) => "ahırını büyüttü",
                        (1, _) => "sürüsü için ağıl çevirdi",
                        _ => "tavukları için kümes çattı",
                    };
                    self.chronicle.record_actors(day, vec![head], format!("{who} hanesi {what}."));
                }
            }
        } else if food_ok {
            h.build_wood = wood;
            h.build_stone = stone;
        }
    }

    /// Kasaba içi hayvan pazarı: istekler ucuzdan pahalıya ilanlarla eşleşir.
    fn animal_market(&mut self) {
        let wants = std::mem::take(&mut self.livestock.wants);
        let mut left = Vec::new();
        let day = self.day;
        // Fiyat endeksi: ilandaki hayvan (arz) ile alım isteği (talep) dengesine göre kayar,
        // dış değere doğru yavaşça geri çekilir (kervan ve komşu köyler fiyatı tutar).
        let mut supply = [0.0f32; 4];
        let mut demand = [0.0f32; 4];
        for a in &self.livestock.animals {
            let breeding = (a.female || (a.species == Species::Cattle && a.castrated)) && a.adult(day);
            if a.for_sale && a.disease == 0 && a.owner != 0 && breeding {
                supply[a.species.idx()] += 1.0;
            }
        }
        for w in &wants {
            demand[w.1.idx()] += 1.0;
        }
        for i in 0..4 {
            let (d, s) = (demand[i], supply[i]);
            let pressure = (d - s) / (d + s + 3.0);
            let idx = 1.0 + self.livestock.price_dev[i];
            // Komşu köyler ve kervan hayvanı bu bandın dışında alıp satar (arbitraj bandı).
            let next = (idx * (1.0 + 0.15 * pressure) + 0.05 * (1.0 - idx)).clamp(0.35, 2.0);
            self.livestock.price_dev[i] = next - 1.0;
        }
        for (buyer, sp, female, max) in wants {
            let Some(bi) = self.house_index_by_id(buyer) else { continue };
            let mut best: Option<(u64, usize)> = None;
            for (k, a) in self.livestock.animals.iter().enumerate() {
                if !a.for_sale || a.owner == buyer || a.species != sp || a.disease != 0 {
                    continue;
                }
                let fits = if sp == Species::Cattle && !female { a.castrated || !a.female } else { a.female == female };
                if !fits || a.age_years(day) < 0.3 {
                    continue;
                }
                let v = self.animal_value_cents(a);
                if v <= max && best.is_none_or(|(bv, _)| v < bv) {
                    best = Some((v, k));
                }
            }
            let Some((price, k)) = best else {
                left.push((buyer, sp, female, max));
                continue;
            };
            if self.homes[bi].coins < price {
                continue;
            }
            self.homes[bi].coins -= price;
            let seller = self.livestock.animals[k].owner;
            self.pay_animal_owner(seller, price);
            let a = &mut self.livestock.animals[k];
            a.owner = buyer;
            a.for_sale = false;
            if sp == Species::Cattle && !female && !a.castrated && a.age_years(day) < 1.6 {
                a.castrated = true;
            }
            self.livestock.stats.sold_internal += 1;
            if sp == Species::Cattle {
                let word = self.livestock.animals[k].kind_word(day);
                let nm = self.livestock.animals[k].display_name().unwrap_or("");
                let bh = self.house_head(bi);
                let sh = self.house_index_by_id(seller).and_then(|si| self.house_head(si));
                if let (Some(b), Some(s)) = (bh, sh) {
                    let (bn, sn) = (self.name(b).to_string(), self.name(s).to_string());
                    self.chronicle.record_actors(
                        day,
                        vec![b, s],
                        format!(
                            "{bn}, {sn}{} {nm} adlı {} {} akçeye satın aldı.",
                            ayrilma_eki(&sn),
                            belirtme_hali(word),
                            akce(price)
                        ),
                    );
                }
            }
        }
        self.livestock.wants = left;
    }

    /// Çift kirası: tarlası olup öküzü olmayan, öküz çifti olan haneden haftalık çift tutar;
    /// akraba ya da dost hane imece usulü parasız verir.
    fn rent_oxen(&mut self) {
        let season = self.season;
        if season != 0 && season != 2 {
            return;
        }
        let day = self.day;
        let houses = self.live_houses();
        let mut pairs: BTreeMap<u32, u32> = BTreeMap::new();
        for a in &self.livestock.animals {
            if a.is_ox(day) && a.trained >= 0.4 {
                *pairs.entry(a.owner).or_default() += 1;
            }
        }
        let mut lenders: Vec<u32> = pairs.iter().filter(|(_, &n)| n >= 2).map(|(&h, _)| h).collect();
        let renters: Vec<(u32, usize)> = houses
            .iter()
            .filter(|(h, &hi)| {
                self.homes[hi].field_id.is_some()
                    && self.homes[hi].draft < 0.55
                    && !self.livestock.rented_draft.contains_key(h)
            })
            .map(|(&h, &hi)| (h, hi))
            .collect();
        for (rid, ri) in renters {
            let Some(pos) = lenders.iter().position(|&l| l != rid && houses.contains_key(&l)) else { break };
            let lid = lenders.remove(pos);
            let li = houses[&lid];
            let (rh, lh) = (self.house_head(ri), self.house_head(li));
            let friendly = match (rh, lh) {
                (Some(a), Some(b)) => self
                    .index(a)
                    .is_some_and(|i| self.people[i].attitude(b) > 0.4)
                    || self.index(a).zip(self.index(b)).is_some_and(|(i, j)| self.close_kin(&self.people[i], &self.people[j])),
                _ => false,
            };
            let fee = if friendly { 0 } else { 150u64.min(self.homes[ri].coins / 4) };
            if !friendly && fee < 60 {
                lenders.push(lid);
                continue;
            }
            self.homes[ri].coins -= fee;
            self.homes[li].coins += fee;
            self.homes[li].record_livelihood_income(day, fee);
            self.livestock.stats.ox_rent_cents += fee;
            self.livestock.rented_draft.insert(rid, (0.8, day + 7));
        }
    }

    /// Haftalık çoban ücreti (otlatılan BB-gün başına) ve otlakiye resmi.
    fn settle_grazing_fees(&mut self) {
        let day = self.day;
        let graze = std::mem::take(&mut self.livestock.graze_week);
        let shepherds = std::mem::take(&mut self.livestock.shepherd_week);
        // Önceki haftanın ücret oranlarını sıfırla (otlatmayan veya çobansız hafta eski oran taşımaz).
        self.livestock.fee_paid.clear();
        let total_effort: f32 = shepherds.values().sum();
        // Otlak resmi: yenen otun yerine konacak kuru otun değerinin bir payı; mera bozuldukça
        // artar (otlatmanın başkalarına yüklediği maliyet).
        let fee = if self.livestock.grazing_fee > 0 {
            (self.economy.price[Good::Hay as usize] * 100.0 * (0.15 + 0.6 * self.livestock.degradation)).max(1.0)
        } else {
            0.0
        };
        let mut pool = 0u64;
        for (&hid, &au_days) in &graze {
            let Some(hi) = self.house_index_by_id(hid) else { continue };
            if total_effort > 0.0 {
                let full = (au_days * 3.0) as u64;
                let due = full.min(self.homes[hi].coins / 5);
                self.homes[hi].coins -= due;
                pool += due;
                let ratio = if full == 0 { 1.0 } else { due as f32 / full as f32 };
                self.livestock.fee_paid.insert(hid, ratio);
            }
            if fee > 0.0 {
                let tax = ((au_days * fee) as u64).min(self.homes[hi].coins / 6);
                self.homes[hi].coins -= tax;
                self.laws.stats.treasury_cents += tax;
                self.livestock.stats.fees_cents += tax;
            }
        }
        if pool == 0 {
            return;
        }
        let mut paid = 0u64;
        let list: Vec<(u32, f32)> = shepherds.into_iter().collect();
        for (k, &(pid, e)) in list.iter().enumerate() {
            let share = if k + 1 == list.len() {
                pool - paid
            } else {
                ((pool as f32) * e / total_effort) as u64
            };
            paid += share;
            match self.index(pid) {
                Some(i) => {
                    let hi = self.people[i].home;
                    self.homes[hi].coins += share;
                    self.homes[hi].record_livelihood_income(day, share);
                }
                None => self.laws.stats.treasury_cents += share,
            }
        }
        self.livestock.stats.shepherd_cents += pool;
    }

    /// Mera kavgası: otlak daraldıkça küçük sürü sahibi büyük sürünün sahibine çıkışır;
    /// kavgalar birikince meclis otlakiye resmi koyar, mera toparlanınca kaldırır.
    fn pasture_disputes(&mut self) {
        let day = self.day;
        let seed = self.seed;
        self.livestock.dispute_days.retain(|&d| d + 3 * u64::from(DAYS_PER_YEAR) > day);
        let stress = self.livestock.graze_stress;
        if self.season != 3 && stress > 0.12 {
            let mut au: BTreeMap<u32, f32> = BTreeMap::new();
            for a in self.livestock.animals.iter().filter(|a| a.species != Species::Chicken) {
                *au.entry(a.owner).or_default() += a.au(day);
            }
            au.remove(&0);
            if au.len() >= 2 {
                let mean = au.values().sum::<f32>() / au.len() as f32;
                let (&big, &big_au) = au.iter().max_by(|a, b| a.1.total_cmp(b.1).then(b.0.cmp(a.0))).unwrap();
                let small: Vec<u32> = au.iter().filter(|(_, &v)| v < 0.6 * mean).map(|(&h, _)| h).collect();
                let p = ((stress - 0.10) * 2.0).clamp(0.0, 0.6) * (big_au / mean / 2.0).min(1.0);
                if !small.is_empty() && self.livestock.rng(seed).unit() < p {
                    let s = small[self.livestock.rng(seed).index(small.len())];
                    let bh = self.house_index_by_id(big).and_then(|i| self.house_head(i));
                    let sh = self.house_index_by_id(s).and_then(|i| self.house_head(i));
                    if let (Some(b), Some(c)) = (bh, sh) {
                        if let (Some(bi), Some(ci)) = (self.index(b), self.index(c)) {
                            let heat = 0.5 * (self.people[ci].personality.grudges + (1.0 - self.people[ci].personality.agreeableness));
                            self.people[ci].remember(day, b, Interaction::Jealousy, -0.20 - 0.15 * heat);
                            self.people[bi].remember(day, c, Interaction::Jealousy, -0.12);
                            let (bn, cn) = (self.name(b).to_string(), self.name(c).to_string());
                            self.chronicle.record_actors(
                                day,
                                vec![c, b],
                                format!(
                                    "Mera daraldı: {cn}, sürüsü otlağı tüketen {bn} ile mera yüzünden ağız kavgasına girdi."
                                ),
                            );
                            self.livestock.stats.disputes += 1;
                            self.livestock.dispute_days.push(day);
                        }
                    }
                }
            }
        }
        let recent = self
            .livestock
            .dispute_days
            .iter()
            .filter(|&&d| d + 90 > day)
            .count();
        // Kış başı: hanenin ambarındaki ot, sürü sınırının ölçüsüdür.
        if day % u64::from(DAYS_PER_YEAR) == 3 * u64::from(DAYS_PER_SEASON) {
            for h in &mut self.homes {
                h.hay_at_winter = h.stock[Good::Hay];
            }
        }
        let active = self.livestock.grazing_fee > 0 || self.livestock.stint;
        if !active && (recent >= 3 || self.livestock.degradation > 0.30) {
            self.impose_pasture_rule();
        } else if active
            && day > self.livestock.fee_since + 2 * u64::from(DAYS_PER_YEAR)
            && self.livestock.dispute_days.iter().all(|&d| d + 2 * u64::from(DAYS_PER_YEAR) <= day)
            && self.livestock.degradation < 0.15
        {
            let what = if self.livestock.stint { "sürü sınırını" } else { "otlak resmini" };
            self.livestock.grazing_fee = 0;
            self.livestock.stint = false;
            self.chronicle.record(day, format!("Mera toparlandı; meclis {what} kaldırdı."));
        }
    }

    /// Meclis mera düzeni koyar. Muhtar uzlaşmacı ve dürüstse herkese eşit kural (sürü
    /// sınırı: kışlatabildiğin kadar otlat), hırslıysa ya da kendi sürüsü büyükse parayla
    /// çözülen kural (otlak resmi) seçer. Büyük sürü sahipleri küser, küçükler sevinir.
    pub(in crate::sim) fn impose_pasture_rule(&mut self) {
        let day = self.day;
        let Some(mi) = self.laws.stats.mayor_id.and_then(|id| self.index(id)) else { return };
        let (mayor_id, agree, honest, amb) = {
            let m = &self.people[mi];
            (m.id, m.personality.agreeableness, m.personality.honesty, m.personality.ambition)
        };
        let mut au: BTreeMap<u32, f32> = BTreeMap::new();
        for a in self.livestock.animals.iter().filter(|a| a.species != Species::Chicken) {
            *au.entry(a.owner).or_default() += a.au(day);
        }
        au.remove(&0);
        let mean = au.values().sum::<f32>() / au.len().max(1) as f32;
        let mayor_hid = self.homes[self.people[mi].home].house_id;
        let mayor_big = au.get(&mayor_hid).copied().unwrap_or(0.0) > 1.5 * mean;
        let stint_pull = 0.5 * agree + 0.5 * honest - 0.4 * amb - if mayor_big { 0.3 } else { 0.0 };
        let stint = stint_pull > 0.20;
        self.livestock.stint = stint;
        self.livestock.grazing_fee = u32::from(!stint);
        self.livestock.fee_since = day;
        self.livestock.rule_changes += 1;
        let (mut angry, mut pleased) = (0u32, 0u32);
        for i in 0..self.people.len() {
            if self.people[i].age() < 16.0 || self.people[i].id == mayor_id {
                continue;
            }
            let hid = self.homes[self.people[i].home].house_id;
            let own = au.get(&hid).copied().unwrap_or(0.0);
            let delta = if own > 1.3 * mean {
                if stint { -0.14 } else { -0.08 }
            } else if own < 0.7 * mean {
                0.05
            } else {
                0.0
            };
            if delta == 0.0 {
                continue;
            }
            if delta < 0.0 {
                angry += 1;
            } else {
                pleased += 1;
            }
            self.people[i].remember(day, mayor_id, Interaction::PastureRule, delta);
        }
        let name = self.people[mi].name.clone();
        let text = if stint {
            format!("Muhtar {name} mera için sürü sınırı koydu: her hane ancak kışlatabileceği kadar hayvanı ortak merada otlatacak. {pleased} kişi memnun, {angry} kişi küskün.")
        } else {
            format!("Muhtar {name} otlak resmi koydu: sürü sahipleri merada yenen ot için kasaya resim ödeyecek, mera bozuldukça resim artacak. {pleased} kişi memnun, {angry} kişi küskün.")
        };
        self.chronicle.record_actors(day, vec![mayor_id], text);
    }

    /// Kasaba boğası: kasabada hiç damızlık boğa yoksa ve inek varsa meclis kervandan
    /// kasaba adına bir boğa alır (Alp köylerinin köy boğası, Anadolu'nun köy boğası).
    pub(in crate::sim) fn communal_bull(&mut self, imp_mul: f32) -> u64 {
        let day = self.day;
        let seed = self.seed;
        let bulls = self.livestock.animals.iter().filter(|a| a.is_bull(day)).count();
        let cows = self
            .livestock
            .animals
            .iter()
            .filter(|a| a.species == Species::Cattle && a.female && a.age_years(day) >= 1.5)
            .count();
        if bulls > 0 || cows < 2 {
            return 0;
        }
        // Boğaya en çok ineği olan hane bakar (bakıcı hane; boğa onun ahırında kışlar).
        let mut cows_of: BTreeMap<u32, usize> = BTreeMap::new();
        for a in self.livestock.animals.iter().filter(|a| a.species == Species::Cattle && a.female) {
            *cows_of.entry(a.owner).or_default() += 1;
        }
        let houses = self.live_houses();
        let Some(keeper) = cows_of
            .iter()
            .filter(|(h, _)| houses.contains_key(h))
            .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))
            .map(|(&h, _)| h)
        else {
            return 0;
        };
        let born = day as i64 - (2.5 * DAYS_PER_YEAR as f32) as i64;
        let c0 = 0.6 + 0.15 * self.livestock.rng(seed).unit();
        let a = self.new_animal(Species::Cattle, false, keeper, born, c0);
        let price = ((self.animal_base_cents(&a) as f32) * imp_mul * 1.1) as u64;
        if self.laws.stats.treasury_cents < price * 2 {
            return 0;
        }
        self.laws.stats.treasury_cents -= price;
        self.external_coins += price;
        self.livestock.town_bull = Some(a.id);
        self.livestock.animals.push(a);
        self.livestock.stats.imported += 1;
        self.livestock.stats.by_species[2][9] += 1;
        self.livestock.stats.import_cents += price;
        self.livestock.stats.town_bulls += 1;
        self.chronicle.record(
            day,
            format!("Kasabada damızlık boğa kalmamıştı; meclis kervandan kasaba adına bir boğa aldı ({} akçe); boğaya en çok ineği olan hane bakacak.", crate::sim::akce(price)),
        );
        price
    }

    /// Sürüsü 20, 40, 80… başı geçen hane kayda geçer.
    fn herd_milestones(&mut self) {
        let day = self.day;
        let mut heads: BTreeMap<u32, u32> = BTreeMap::new();
        for a in self.livestock.animals.iter().filter(|a| a.species != Species::Chicken) {
            *heads.entry(a.owner).or_default() += 1;
        }
        // "Sayılı sürü" göreli bir ölçü: eşik aşılsa da kasabanın ilk üç sürüsü arasında
        // değilse kayda geçer ama kronikte duyurulmaz (her 20 başlık sürü haber değildir).
        let mut sizes: Vec<u32> = heads.iter().filter(|(&h, _)| h != 0).map(|(_, &n)| n).collect();
        sizes.sort_unstable_by(|a, b| b.cmp(a));
        let third = sizes.get(2).copied().unwrap_or(0);
        for (hid, n) in heads {
            if hid == 0 {
                continue;
            }
            let prev = self.livestock.milestones.get(&hid).copied().unwrap_or(10);
            if n >= prev * 2 {
                self.livestock.milestones.insert(hid, n);
                if n < third {
                    continue;
                }
                if let Some(head) = self.house_index_by_id(hid).and_then(|i| self.house_head(i)) {
                    let who = self.name(head).to_string();
                    self.chronicle.record_actors(
                        day,
                        vec![head],
                        format!("{who} hanesinin sürüsü {n} başa ulaştı; kasabanın sayılı sürülerinden biri oldu."),
                    );
                }
            }
        }
    }

    /// Kervanla canlı hayvan ticareti: satılık hayvanlar dışarıya, istekler dışarıdan.
    pub(in crate::sim) fn caravan_livestock(&mut self, exp_mul: f32, imp_mul: f32) -> (u64, u64) {
        if !self.livestock.initialized {
            return (0, 0);
        }
        let day = self.day;
        let seed = self.seed;
        let mut export_cents = 0u64;
        let mut sold: Vec<&'static str> = Vec::new();
        let mut gone: BTreeSet<u32> = BTreeSet::new();
        // Dış talep de dış dünyanın akçesiyle sınırlı (mal ihracındaki Hume akışı): kervan,
        // dış akçe bandın tabanına (0,65 × 2000 akçe) inmişse hayvan almaz, kasa daraldıkça az alır.
        let ext_ratio = (self.external_coins as f32 / 200_000.0).clamp(0.35, 2.50);
        let mut room = (30.0 * ext_ratio.powf(1.25)).clamp(4.0, 60.0);
        let mut budget = self.external_coins.saturating_sub(130_000);
        let ids: Vec<usize> = (0..self.livestock.animals.len())
            .filter(|&k| self.livestock.animals[k].for_sale && self.livestock.animals[k].disease == 0)
            .collect();
        for k in ids {
            if room <= 0.0 {
                break;
            }
            let a = &self.livestock.animals[k];
            let price = ((self.animal_base_cents(a) as f32) * exp_mul * 0.9) as u64;
            if price == 0 || price > budget {
                continue;
            }
            budget -= price;
            room -= if a.species == Species::Cattle { 5.0 } else if a.species == Species::Chicken { 0.2 } else { 1.0 };
            let (owner, id, word) = (a.owner, a.id, a.kind_word(day));
            self.external_coins -= price;
            self.pay_animal_owner(owner, price);
            export_cents += price;
            sold.push(word);
            self.livestock.stats.by_species[self.livestock.animals[k].species.idx()][8] += 1;
            gone.insert(id);
        }
        self.livestock.animals.retain(|a| !gone.contains(&a.id));
        self.livestock.stats.exported += gone.len() as u64;
        self.livestock.stats.export_cents += export_cents;

        let mut bought: Vec<&'static str> = Vec::new();
        let wants = std::mem::take(&mut self.livestock.wants);
        let mut heads = 0;
        // communal_bull kendi stats.import_cents artışını yapar; kervan toplamına eklenir.
        let communal_bull_cents = self.communal_bull(imp_mul);
        let mut import_cents = 0u64;
        let mut bulls_now = self.livestock.animals.iter().filter(|a| a.is_bull(day)).count();
        for (buyer, sp, female, max) in wants {
            if heads >= 12 {
                break;
            }
            let Some(bi) = self.house_index_by_id(buyer) else { continue };
            let age_years = sp.mature_years() * (1.0 + self.livestock.rng(seed).unit());
            let born = day as i64 - (age_years * DAYS_PER_YEAR as f32) as i64;
            let c0 = 0.55 + 0.2 * self.livestock.rng(seed).unit();
            let mut a = self.new_animal(sp, female, buyer, born, c0);
            let is_new_bull = sp == Species::Cattle && !female && bulls_now == 0;
            if sp == Species::Cattle && !female && bulls_now > 0 {
                a.castrated = true;
                a.trained = 0.5;
            }
            let price = ((self.animal_base_cents(&a) as f32) * imp_mul * 1.1) as u64;
            if price > max || self.homes[bi].coins < price {
                continue;
            }
            if is_new_bull {
                bulls_now += 1;
            }
            self.homes[bi].coins -= price;
            self.external_coins += price;
            import_cents += price;
            heads += 1;
            bought.push(a.kind_word(day));
            self.livestock.stats.by_species[sp.idx()][9] += 1;
            // Uzak sürülerden gelen hayvan hastalık taşıyabilir.
            let carrier = (1..=3u8).find(|&d| disease_hits(d, sp)).filter(|_| self.livestock.rng(seed).unit() < 0.03);
            let label = a.kind_word(day);
            if let Some(d) = carrier {
                a.disease = d;
                a.sick_until = day + [0, 5, 7, 3][d as usize];
            }
            self.livestock.animals.push(a);
            if let Some(d) = carrier {
                self.note_case(d, buyer, &iyelik_bulunma(label));
            }
        }
        self.livestock.stats.imported += heads as u64;
        self.livestock.stats.import_cents += import_cents;
        let import_cents = import_cents + communal_bull_cents;
        if !sold.is_empty() || !bought.is_empty() {
            let mut parts = Vec::new();
            if !sold.is_empty() {
                parts.push(format!("kasabadan {} satın aldı", count_words(&sold)));
            }
            if !bought.is_empty() {
                parts.push(format!("kasabaya {} sattı", count_words(&bought)));
            }
            self.chronicle.record(day, format!("Kervan {}.", parts.join("; ")));
        }
        (import_cents, export_cents)
    }

    /// Kervanı çeken satılık hayvanların akçe değeri (kervan geliş isteği için).
    pub(in crate::sim) fn animals_for_sale_akce(&self) -> f32 {
        self.livestock
            .animals
            .iter()
            .filter(|a| a.for_sale)
            .map(|a| self.animal_value_cents(a) as f32 / 100.0)
            .sum::<f32>()
            + self.livestock.wants.len() as f32 * 4.0
    }

    /// Hane başına gece çalınabilir hayvan değeri (barınakta olmayan küçükbaş ve tavuk).
    pub(in crate::sim) fn animal_loot_by_home(&self) -> Vec<u64> {
        let mut out = vec![0u64; self.homes.len()];
        if !self.livestock.initialized {
            return out;
        }
        let houses = self.live_houses();
        let sheltered = shelter_flags(&self.livestock.animals, &self.livestock.shelters);
        for (k, a) in self.livestock.animals.iter().enumerate() {
            if a.species == Species::Cattle && a.age_years(self.day) >= 1.0 {
                continue;
            }
            if let Some(&hi) = houses.get(&a.owner) {
                let v = self.animal_value_cents(a) / if sheltered[k] { 4 } else { 1 };
                out[hi] = out[hi].max(v);
            }
        }
        out
    }

    /// Gece hırsızlığında bir hayvan çalınır ve hırsızın evinde kesilir.
    /// Dönen: (çalınan hayvanın adı, kuruş değeri).
    pub(in crate::sim) fn steal_animal(&mut self, victim: usize, thief_home: usize) -> Option<(&'static str, u64)> {
        let day = self.day;
        let hid = self.homes[victim].house_id;
        let sheltered = shelter_flags(&self.livestock.animals, &self.livestock.shelters);
        let pick = self
            .livestock
            .animals
            .iter()
            .enumerate()
            .filter(|(_, a)| a.owner == hid && (a.species != Species::Cattle || a.age_years(day) < 1.0))
            .max_by_key(|(k, a)| (u64::from(!sheltered[*k]) * 1_000_000 + self.animal_value_cents(a), std::cmp::Reverse(a.id)))
            .map(|(k, _)| k)?;
        let a = self.livestock.animals.remove(pick);
        let v = self.animal_value_cents(&a);
        let meat = a.meat(day);
        self.homes[thief_home].stock[Good::Meat] += meat;
        self.livestock.stats.stolen += 1;
        Some((a.kind_word(day), v))
    }

    /// Ödenmeyen borca karşılık hayvan haczi: borçlunun hayvanları (önce satılık ve
    /// değeri düşük olanlar) alacaklı haneye geçer. Dönen: (karşılanan kuruş, açıklama).
    pub(in crate::sim) fn seize_animals_for_debt(&mut self, debtor_home: usize, creditor_home: usize, amount: u64) -> (u64, String) {
        if amount == 0 || debtor_home == creditor_home || !self.livestock.initialized {
            return (0, String::new());
        }
        let day = self.day;
        let dh = self.homes[debtor_home].house_id;
        let ch = self.homes[creditor_home].house_id;
        let has_field = self.homes[debtor_home].field_id.is_some();
        let mut idx: Vec<usize> = (0..self.livestock.animals.len())
            .filter(|&k| self.livestock.animals[k].owner == dh && self.livestock.animals[k].species != Species::Chicken)
            .collect();
        idx.sort_by(|&x, &y| {
            let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
            keep_priority(a, day, has_field).total_cmp(&keep_priority(b, day, has_field)).then(a.id.cmp(&b.id))
        });
        let mut got = 0u64;
        let mut words = Vec::new();
        for k in idx {
            if got >= amount {
                break;
            }
            let v = self.animal_value_cents(&self.livestock.animals[k]);
            if got + v > amount + amount / 2 && got > 0 {
                continue;
            }
            let a = &mut self.livestock.animals[k];
            a.owner = ch;
            a.for_sale = false;
            words.push(a.kind_word(day));
            got += v;
        }
        self.livestock.stats.seized += words.len() as u64;
        (got.min(amount), count_words(&words))
    }

    /// Çeyiz: gelin baba evinden sürü payıyla çıkar — hanenin hayvan servetinin
    /// kişi başı yarısı kadar, önce genç dişiler. Dönen: açıklama.
    pub(in crate::sim) fn dowry_animals(&mut self, from_home: usize, to_home: usize) -> Option<String> {
        if !self.livestock.initialized || from_home == to_home {
            return None;
        }
        let day = self.day;
        let fh = self.homes[from_home].house_id;
        let th = self.homes[to_home].house_id;
        let members = self.homes[from_home].members.max(1) as u64;
        let mut idx: Vec<usize> = (0..self.livestock.animals.len())
            .filter(|&k| {
                let a = &self.livestock.animals[k];
                a.owner == fh && a.female && !a.for_sale
            })
            .collect();
        let total: u64 = idx.iter().map(|&k| self.animal_value_cents(&self.livestock.animals[k])).sum();
        let budget = total / (members * 2);
        if budget < 300 {
            return None;
        }
        // Genç dişi önce (düve, şişek, yumurtaya yeni girmiş tavuk).
        idx.sort_by(|&x, &y| {
            let (a, b) = (&self.livestock.animals[x], &self.livestock.animals[y]);
            a.age_years(day).total_cmp(&b.age_years(day)).then(a.id.cmp(&b.id))
        });
        let mut used = 0u64;
        let mut words = Vec::new();
        let mut cattle = 0;
        for k in idx {
            let v = self.animal_value_cents(&self.livestock.animals[k]);
            let is_cattle = self.livestock.animals[k].species == Species::Cattle;
            if self.livestock.animals[k].age_years(day) < 0.3
                || used + v > budget
                || words.len() >= 8
                || (is_cattle && cattle >= 1)
            {
                continue;
            }
            cattle += usize::from(is_cattle);
            used += v;
            let a = &mut self.livestock.animals[k];
            a.owner = th;
            words.push(a.kind_word(day));
        }
        if words.is_empty() {
            return None;
        }
        self.livestock.stats.dowry += words.len() as u64;
        Some(count_words(&words))
    }

    /// Ekran için tek tek hayvanlar.
    pub(crate) fn animal_views(&self) -> Vec<crate::AnimalView> {
        let day = self.day;
        let houses = self.live_houses();
        let tiles = &self.map.pasture_tiles;
        let graze_open = self.season != 3 && self.weather != Weather::Snow;
        let sheltered = shelter_flags(&self.livestock.animals, &self.livestock.shelters);
        self.livestock
            .animals
            .iter()
            .enumerate()
            .map(|(k, a)| {
                let hi = houses.get(&a.owner).copied();
                let door = hi.map_or(self.market, |h| self.home_door(h));
                let building = hi
                    .and_then(|h| {
                        let home = &self.homes[h];
                        if home.is_outdoors() {
                            None
                        } else {
                            Some(home.residence.and_then(|r| r.building_id()).unwrap_or(home.building_id) as u32)
                        }
                    })
                    .unwrap_or(u32::MAX);
                let (hx, hy) = self.map.xy(door);
                // Sürü sahibine göre merada bir obaya, öküz çift mevsiminde tarlaya.
                let ploughing = a.is_ox(day)
                    && (self.season == 0 || self.season == 2)
                    && hi.and_then(|h| self.homes[h].field_id).is_some();
                let day_tile = if ploughing {
                    hi.and_then(|h| self.homes[h].field_id)
                        .and_then(|f| self.map.fields.get(f))
                        .and_then(|t| t.get((a.id as usize * 7) % t.len().max(1)).copied())
                } else if tiles.is_empty() {
                    None
                } else {
                    let base = (a.owner as usize).wrapping_mul(2654435761) % tiles.len();
                    let spread = (a.id as usize * 13) % 9;
                    Some(tiles[(base + spread) % tiles.len()])
                };
                let (dx, dy) = day_tile.map_or((hx, hy), |t| self.map.xy(t));
                let age = a.age_years(day);
                let form = if age < a.species.mature_years() * 0.5 {
                    3
                } else if a.castrated {
                    2
                } else if a.female {
                    0
                } else {
                    1
                };
                crate::AnimalView {
                    id: a.id,
                    species: a.species as u8,
                    form,
                    building,
                    home_x: hx,
                    home_y: hy,
                    day_x: dx,
                    day_y: dy,
                    out: graze_open
                        && a.species != Species::Chicken
                        && !self.livestock.isolating.contains_key(&a.owner)
                        && (age >= 0.08 || a.species == Species::Cattle),
                    sheltered: sheltered[k],
                    sick: a.sick(day),
                    variant: (a.name % 4),
                    town: self.livestock.town_bull == Some(a.id),
                }
            })
            .collect()
    }

    pub(crate) fn shelter_views(&self) -> Vec<crate::ShelterView> {
        let houses = self.live_houses();
        self.livestock
            .shelters
            .iter()
            .filter_map(|(hid, s)| {
                let hi = *houses.get(hid)?;
                let home = &self.homes[hi];
                if home.is_outdoors() {
                    return None;
                }
                let b = home.residence.and_then(|r| r.building_id()).unwrap_or(home.building_id);
                Some(crate::ShelterView { building: b as u32, ahir: s.ahir, agil: s.agil, kumes: s.kumes })
            })
            .collect()
    }

    /// Özet sayım (tür başına baş sayısı) — denetim ve kronik için.
    pub fn livestock_counts(&self) -> [usize; 4] {
        let mut c = [0usize; 4];
        for a in &self.livestock.animals {
            c[a.species.idx()] += 1;
        }
        c
    }

    pub fn livestock_stats(&self) -> LivestockStats {
        self.livestock.stats.clone()
    }

    /// (öküz, boğa, inek, barınaklı hane, mera doluluğu, otlak hasarı, otlakiye)
    pub fn livestock_detail(&self) -> (usize, usize, usize, usize, f32, f32, u32) {
        let day = self.day;
        let oxen = self.livestock.animals.iter().filter(|a| a.is_ox(day)).count();
        let bulls = self.livestock.animals.iter().filter(|a| a.is_bull(day)).count();
        let cows = self
            .livestock
            .animals
            .iter()
            .filter(|a| a.species == Species::Cattle && a.female && a.age_years(day) >= 2.0)
            .count();
        let cap = self.pasture_capacity_au() * 20.0;
        (
            oxen,
            bulls,
            cows,
            self.livestock.shelters.len(),
            self.livestock.forage / cap.max(1.0),
            self.livestock.degradation,
            self.livestock.grazing_fee,
        )
    }
}

impl Sim {
    /// Borca karşılık hayvan haczi (kişi dizinleri); kayda geçer. Dönen: karşılanan kuruş.
    pub(in crate::sim) fn seize_for_debt(&mut self, borrower: usize, lender: usize, amount: u64) -> u64 {
        let (dh, ch) = (self.people[borrower].home, self.people[lender].home);
        let (got, what) = self.seize_animals_for_debt(dh, ch, amount);
        if got > 0 {
            let (b, l) = (self.people[borrower].id, self.people[lender].id);
            let (bn, ln) = (self.name(b).to_string(), self.name(l).to_string());
            self.chronicle.record_actors(
                self.day,
                vec![b, l],
                format!("{bn}{} ödenmeyen borcuna karşılık {what} {ln}{} geçti.", ilgi_eki(&bn), yonelme_eki(&ln)),
            );
        }
        got
    }
}

impl Sim {
    /// Hanenin hayvanları kısa sayım olarak ("2 inek, 5 koyun"); yoksa boş.
    pub(crate) fn animal_count_words(&self, house_id: u32) -> String {
        let day = self.day;
        let words: Vec<&'static str> = self
            .livestock
            .animals
            .iter()
            .filter(|a| a.owner == house_id)
            .map(|a| a.kind_word(day))
            .collect();
        if words.is_empty() {
            String::new()
        } else {
            count_words(&words)
        }
    }

    /// Haritada tıklanan hayvanın kartı (`AnimalView::id`).
    pub fn animal_info(&self, animal_id: u32) -> Option<crate::sim::PlaceInfo> {
        let day = self.day;
        let a = self.livestock.animals.iter().find(|a| a.id == animal_id)?;
        let kind = a.kind_word(day);
        let mut title = String::new();
        if let Some(n) = a.display_name() {
            title.push_str(n);
            title.push_str(" · ");
        }
        let mut chars = kind.chars();
        if let Some(c) = chars.next() {
            title.extend(c.to_uppercase());
            title.push_str(chars.as_str());
        }
        let mut info = crate::sim::PlaceInfo {
            title,
            ..Default::default()
        };
        let houses = self.live_houses();
        let owner_home = houses.get(&a.owner).copied();
        info.subtitle = if self.livestock.town_bull == Some(a.id) {
            "Kasaba boğası (meclis malı)".into()
        } else if a.owner == 0 {
            "Kasaba malı".into()
        } else {
            match owner_home {
                Some(h) => self.household_name(h),
                None => format!("Hane #{} (dağılmış)", a.owner),
            }
        };
        let age = a.age_years(day);
        info.facts.push((
            "Yaş".into(),
            if age < 1. {
                format!("{:.0} aylık", (age * 12.).max(0.))
            } else {
                format!("{age:.1} yıl")
            },
        ));
        info.facts.push(("Cinsiyet".into(), if a.female { "dişi" } else { "erkek" }.into()));
        info.facts.push(("Kondisyon".into(), format!("%{:.0}", a.cond * 100.)));
        if a.sick(day) {
            let d = ["sağlıklı", "şap", "çiçek", "tavuk vebası"];
            info.facts.push((
                "Sağlık".into(),
                format!("hasta ({}) · {} gün daha", d[(a.disease as usize).min(3)], a.sick_until.saturating_sub(day)),
            ));
        } else {
            info.facts.push(("Sağlık".into(), "sağlıklı".into()));
        }
        if a.due > day {
            info.facts.push(("Gebe".into(), format!("{} gün sonra doğum", a.due - day)));
        }
        if a.lact_until > day {
            info.facts.push(("Süt".into(), "sağılıyor".into()));
        }
        if a.is_ox(day) {
            info.facts.push(("Koşum".into(), format!("eğitim %{:.0}", a.trained * 100.)));
        }
        if a.for_sale {
            info.facts.push(("Pazar".into(), format!("satılık ({}. günden beri)", a.listed_day + 1)));
        }
        if let Some(h) = owner_home {
            let members: Vec<(u32, String)> = self
                .people
                .iter()
                .filter(|p| p.home == h && p.age() >= 12.)
                .map(|p| (p.id, format!("{} · {:.0} yaş", p.name, p.age().floor())))
                .collect();
            if !members.is_empty() {
                info.groups.push(("Sahipleri".into(), members));
            }
            let herd = self.animal_count_words(a.owner);
            if !herd.is_empty() {
                info.notes.push(format!("Hanenin sürüsü: {herd}"));
            }
        }
        Some(info)
    }
}

impl Sim {
    /// Hane başına günlük gübre (büyükbaş birimi; tavuk küçük pay).
    pub(crate) fn manure_by_house(&self) -> BTreeMap<u32, f32> {
        let mut m: BTreeMap<u32, f32> = BTreeMap::new();
        for a in &self.livestock.animals {
            *m.entry(a.owner).or_default() += a.species.base_au().max(0.02);
        }
        m
    }
}

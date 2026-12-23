//! Yıllık kişi kayıt defteri: her yıl başında (gün % 60 == 0) yaşayan herkesin birikimli
//! sayaçları ve servet durumu bir satır olarak yazılır. İki yıl arasındaki fark, seçilen
//! zaman diliminde "kim ne yaptı" sıralamasını verir; ölenler ve göçenler de son
//! satırlarıyla dönem sıralamalarında kalır. Yalnız ölçümdür: simülasyonu etkilemez,
//! RNG tüketmez.
use super::Sim;
use crate::economy::ALL_GOODS;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Satırdaki birikimli sayaç sayısı (sıra `COUNTER_*` sabitleriyle).
pub const RECORD_COUNTERS: usize = 10;
pub const COUNTER_CHILDREN: usize = 0;
pub const COUNTER_WORK_DAYS: usize = 1;
/// Günlük işte üretilen malın piyasa değeri (akçe, hasat hariç).
pub const COUNTER_OUTPUT: usize = 2;
pub const COUNTER_TRADES: usize = 3;
pub const COUNTER_CHEATS: usize = 4;
pub const COUNTER_GIFTS: usize = 5;
pub const COUNTER_FIGHT_WINS: usize = 6;
pub const COUNTER_CONVICTIONS: usize = 7;
pub const COUNTER_INVENTIONS: usize = 8;
pub const COUNTER_APPRENTICES: usize = 9;

/// Bir kişinin bir yıl başındaki durumu.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(from = "RowTuple", into = "RowTuple")]
pub struct PersonYearRow {
    pub id: u32,
    /// Hane kimliği (`house_id`, 0 = bilinmiyor).
    pub house: u32,
    /// Kesesindeki nakit (kuruş).
    pub cash: u64,
    /// Değerlenmiş servet (kuruş): kese + hanenin ambar, hayvan ve toprak değerinden kişi payı.
    pub worth: u64,
    /// İtibar × 100 (-100..100).
    pub reputation: i16,
    /// En iyi klasik iş becerisi × 100 (0..100).
    pub skill: u8,
    pub counters: [u32; RECORD_COUNTERS],
}

type RowTuple = (u32, u32, u64, u64, i16, u8, [u32; RECORD_COUNTERS]);

impl From<RowTuple> for PersonYearRow {
    fn from(t: RowTuple) -> Self {
        Self { id: t.0, house: t.1, cash: t.2, worth: t.3, reputation: t.4, skill: t.5, counters: t.6 }
    }
}
impl From<PersonYearRow> for RowTuple {
    fn from(r: PersonYearRow) -> Self {
        (r.id, r.house, r.cash, r.worth, r.reputation, r.skill, r.counters)
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct RecordYear {
    /// Kaçıncı yılın başı (0 = kuruluş).
    pub year: u32,
    pub rows: Vec<PersonYearRow>,
}

/// Kayıttaki bir kişinin kalıcı künyesi (ölse de kalır).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct RecordName {
    pub name: String,
    pub lineage: u32,
    pub surname: String,
    /// Kasabada doğduysa doğduğu yıl (ekrandaki 1 tabanlı yıl; ilk kaydında bir yaşından küçükse).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub born: Option<u32>,
    /// İlk kayıttaki hane kimliği (doğduğu ya da geldiği hane).
    #[serde(default)]
    pub first_house: u32,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct RecordBook {
    pub years: Vec<RecordYear>,
    pub names: BTreeMap<u32, RecordName>,
    /// Hane kimliği → son bilinen hane adı.
    pub houses: BTreeMap<u32, String>,
}

impl Sim {
    /// Hanenin değerlenmiş varlığı (kuruş): ambar × piyasa fiyatı + hayvanlar + tapulu parsel payları.
    /// Kese (nakit) dahil değildir.
    pub fn household_assets_cents(&self, home: usize) -> u64 {
        let Some(h) = self.homes.get(home) else { return 0 };
        let mut total = 0.0f64;
        for g in ALL_GOODS {
            total += f64::from(h.stock[g].max(0.)) * f64::from(self.economy.price[g as usize]) * 100.0;
        }
        let hid = h.house_id;
        if hid == 0 {
            return total as u64;
        }
        for a in self.livestock.animals.iter().filter(|a| a.owner == hid) {
            total += self.animal_value_cents(a) as f64;
        }
        for (&pid, p) in self.property.plots.iter().filter(|(_, p)| !p.archived) {
            let share = if p.shares.is_empty() {
                if p.owner == crate::OwnerRef::Household(hid) { 1.0 } else { 0.0 }
            } else {
                p.shares
                    .iter()
                    .filter(|(o, _)| *o == crate::OwnerRef::Household(hid))
                    .map(|&(_, bp)| f64::from(bp) / 10_000.0)
                    .sum()
            };
            if share > 0.0 {
                total += share * self.valuate_plot(pid).0 as f64;
            }
        }
        total as u64
    }

    /// Şu anki durumun kayıt satırları (yıl ortasında "şimdi" ucu için).
    /// Tek geçişli ön-toplam: `O(H + A + P)` (eski `O(H * (A + P))` yerine).
    pub fn record_live_rows(&self) -> Vec<PersonYearRow> {
        let mut members: BTreeMap<usize, u64> = BTreeMap::new();
        for p in &self.people {
            *members.entry(p.home).or_default() += 1;
        }
        let mut hid_to_home: BTreeMap<u32, usize> = BTreeMap::new();
        let mut raw_assets: BTreeMap<usize, f64> = BTreeMap::new();
        for &home in members.keys() {
            if let Some(h) = self.homes.get(home) {
                let mut total = 0.0f64;
                for g in ALL_GOODS {
                    total += f64::from(h.stock[g].max(0.)) * f64::from(self.economy.price[g as usize]) * 100.0;
                }
                raw_assets.insert(home, total);
                if h.house_id != 0 {
                    hid_to_home.insert(h.house_id, home);
                }
            }
        }
        if !hid_to_home.is_empty() {
            for a in &self.livestock.animals {
                if let Some(&home) = hid_to_home.get(&a.owner) {
                    *raw_assets.entry(home).or_default() += self.animal_value_cents(a) as f64;
                }
            }
            for (&pid, p) in &self.property.plots {
                if p.archived {
                    continue;
                }
                let mut plot_val: Option<f64> = None;
                if p.shares.is_empty() {
                    if let crate::OwnerRef::Household(hid) = p.owner {
                        if let Some(&home) = hid_to_home.get(&hid) {
                            let val = *plot_val.get_or_insert_with(|| self.valuate_plot(pid).0 as f64);
                            *raw_assets.entry(home).or_default() += val;
                        }
                    }
                } else {
                    for &(owner, bp) in &p.shares {
                        if bp == 0 {
                            continue;
                        }
                        if let crate::OwnerRef::Household(hid) = owner {
                            if let Some(&home) = hid_to_home.get(&hid) {
                                let val = *plot_val.get_or_insert_with(|| self.valuate_plot(pid).0 as f64);
                                *raw_assets.entry(home).or_default() += (f64::from(bp) / 10_000.0) * val;
                            }
                        }
                    }
                }
            }
        }
        let assets: BTreeMap<usize, u64> = raw_assets.into_iter().map(|(k, v)| (k, v.max(0.0) as u64)).collect();
        self.people
            .iter()
            .map(|p| {
                let share = assets.get(&p.home).copied().unwrap_or(0) / members.get(&p.home).copied().unwrap_or(1).max(1);
                let l = &p.law;
                let mut c = [0u32; RECORD_COUNTERS];
                c[COUNTER_CHILDREN] = p.children.len() as u32;
                c[COUNTER_WORK_DAYS] = l.tally.work_days;
                c[COUNTER_OUTPUT] = (l.tally.output_cents / 10).min(u64::from(u32::MAX)) as u32;
                c[COUNTER_TRADES] = l.sales_honest.saturating_add(l.sales_cheated);
                c[COUNTER_CHEATS] = l.sales_cheated;
                c[COUNTER_GIFTS] = l.gifts_given;
                c[COUNTER_FIGHT_WINS] = l.fight_wins;
                c[COUNTER_CONVICTIONS] = u32::from(l.convictions);
                c[COUNTER_INVENTIONS] = l.inventions.len() as u32;
                c[COUNTER_APPRENTICES] = l.graduated_apprentices.len() as u32;
                PersonYearRow {
                    id: p.id,
                    house: self.homes.get(p.home).map_or(0, |h| h.house_id),
                    cash: p.coins,
                    worth: p.coins + share,
                    reputation: (l.reputation * 100.0).round().clamp(-100.0, 100.0) as i16,
                    skill: (p.skills.iter().copied().fold(0.0f32, f32::max) * 100.0).round().clamp(0.0, 100.0) as u8,
                    counters: c,
                }
            })
            .collect()
    }

    /// Yıl başı kaydı (gün 0 kuruluş satırıdır). Aynı yıl iki kez yazılmaz.
    pub(in crate::sim) fn record_year(&mut self) {
        let year = (self.day / u64::from(crate::DAYS_PER_YEAR)) as u32;
        if self.records.years.last().is_some_and(|y| y.year >= year) {
            return;
        }
        let rows = self.record_live_rows();
        for p in &self.people {
            let surname = self.surname_text(p.surname).to_owned();
            let house = self.homes.get(p.home).map_or(0, |h| h.house_id);
            let fresh = !self.records.names.contains_key(&p.id);
            let e = self.records.names.entry(p.id).or_default();
            if fresh {
                e.first_house = house;
                // Kuruluş kaydındaki (yıl 0) bebekler kurucu ailenin geçmişidir, dönem doğumu sayılmaz.
                if year > 0 && p.age_days < crate::DAYS_PER_YEAR {
                    e.born = Some(year);
                }
            }
            e.name.clone_from(&p.name);
            e.lineage = p.lineage_id;
            e.surname = surname;
        }
        let mut homes: Vec<usize> = self.people.iter().map(|p| p.home).collect();
        homes.sort_unstable();
        homes.dedup();
        for home in homes {
            if let Some(hid) = self.homes.get(home).map(|h| h.house_id).filter(|&h| h != 0) {
                let name = self.household_name(home);
                self.records.houses.insert(hid, name);
            }
        }
        self.records.years.push(RecordYear { year, rows });
    }

    pub fn record_book(&self) -> &RecordBook {
        &self.records
    }
    /// Hanenin oturduğu binanın kimliği (görünüm katmanları için).
    pub fn home_building(&self, home: usize) -> Option<u32> {
        self.homes.get(home).map(|h| h.building_id as u32)
    }
}

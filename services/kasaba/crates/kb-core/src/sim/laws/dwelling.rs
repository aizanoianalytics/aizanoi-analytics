//! Ev düzeyi: tek göz kerpiçten konağa altı basamak.
//!
//! Her basamağın bir sığası vardır; sığayı aşan her kişi hanede sağlık ve temizliği aşındırır
//! (kalabalık evde verem ve salgın kolay yayılır). Ev büyütmek pahalıdır ve basamak
//! yükseldikçe katlanır: hane bir şantiye açar; malzemeyi şantiye alır, usta ve duvarcılar
//! gündelikle çalışır ya da komşular imeceye gelir (kendi işlerini bırakarak). Taş
//! temelli ve üstü ev her yıl bakım ister (odun, taş);
//! üç yıl bakımsız kalan ev bir basamak çöker. Ev düzeyi saygınlık getirir.
//! Bütün akçe haneler arasında yer değiştirir (korunum).

use super::super::*;
use crate::economy::Good;


/// Ev sayaçları (birikimli).
#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
pub(crate) struct DwellingStats {
    pub upgrades: u32,
    pub imece: u32,
    pub collapses: u32,
    pub builder_cents: u64,
    /// İmeceye gelen komşuların toplam iş günü.
    #[serde(default)]
    pub imece_days: u64,
}

/// Basamak adları ve sığaları (1..=6).
pub(crate) const LEVEL_NAMES: [&str; 6] =
    ["tek göz kerpiç", "iki göz kerpiç", "taş temelli ev", "avlulu ev", "iki katlı ev", "konak"];
const LEVEL_CAPACITY: [u32; 6] = [2, 4, 6, 8, 10, 13];

pub(crate) fn level_capacity(level: u8) -> u32 {
    LEVEL_CAPACITY[(level.clamp(1, 6) - 1) as usize]
}

impl Sim {
    /// Günlük: kalabalık ve saygınlık etkisi; yılda bir (bahar başı) bakım ve büyütme kararı.
    pub(in crate::sim) fn step_dwellings(&mut self) {
        // İlk gün: her hane üyelerini sığdıran en küçük basamakta başlar (en az iki göz).
        for h in &mut self.homes {
            if h.house_level == 0 && h.members > 0 {
                let mut l = 2u8;
                while l < 4 && level_capacity(l) < h.members as u32 {
                    l += 1;
                }
                h.house_level = l;
                h.sync_capacity_from_level();
            }
        }
        for p in &mut self.people {
            let h = &self.homes[p.home];
            if h.members == 0 || h.house_level == 0 {
                continue;
            }
            let excess = (h.members as f32 - level_capacity(h.house_level) as f32).max(0.0);
            if excess > 0.0 {
                p.needs.health = (p.needs.health - 0.0012 * excess).clamp(0.02, 1.0);
                p.needs.hygiene = (p.needs.hygiene - 0.0030 * excess).clamp(0.0, 1.0);
            }
            p.needs.status = (p.needs.status + 0.0015 * (f32::from(h.house_level) - 2.5)).clamp(0.0, 1.0);
        }
        // Ev için alınan odun ve taş ayrı yığına konur; ocakta yanmaz.
        let winter = self.season == 3;
        for h in &mut self.homes {
            for (k, g, want) in [(0, Good::Wood, h.dwell_wood), (1, Good::Stone, h.dwell_stone)] {
                let rem = (want - h.dwell_store[k]).max(0.0);
                if rem <= 0.0 {
                    continue;
                }
                let base = crate::economy::Economy::household_target(h, g, winter) - rem;
                let mv = (h.stock[g] - base).clamp(0.0, rem);
                if mv > 0.0 {
                    h.stock.take(g, mv);
                    h.dwell_store[k] += mv;
                }
            }
        }
        self.yearly_dwellings();
    }

    /// Her hane yılda bir, bahar ve yaz içinde kendine düşen günde bakım ve büyütmeye bakar
    /// (bütün kasaba aynı gün pazara malzemeye çıkmaz).
    pub(in crate::sim) fn yearly_dwellings(&mut self) {
        let day = self.day;
        let span = u64::from(2 * DAYS_PER_SEASON);
        for hi in 0..self.homes.len() {
            if day % u64::from(DAYS_PER_YEAR) != 3 + (hi as u64 * 37) % span {
                continue;
            }
            let (members, level) = (self.homes[hi].members, self.homes[hi].house_level);
            if members == 0 || level == 0 || self.homes[hi].is_outdoors() || self.home_in_shack(hi) {
                continue;
            }
            // 1) Bakım: kerpiç ev her yıl hanenin kendi emeğiyle çamur sıvanır; taş temelli ve
            // üstü ev basamakla artan odun ve taş ister. Eksik kalan malzeme boşa harcanmaz;
            // gelecek yıl için evde ayrı yığında tutulur.
            let (wood, stone) = if level <= 2 {
                (0.0, 0.0)
            } else {
                (0.5 * f32::from(level), 0.35 * f32::from(level))
            };
            let need_w = (wood - self.homes[hi].dwell_store[0]).max(0.0);
            let need_s = (stone - self.homes[hi].dwell_store[1]).max(0.0);
            let bought_w = self.buy_material(hi, Good::Wood, need_w);
            let bought_s = self.buy_material(hi, Good::Stone, need_s);
            let have_w = self.homes[hi].dwell_store[0] + bought_w;
            let have_s = self.homes[hi].dwell_store[1] + bought_s;
            if have_w >= wood * 0.8 && have_s >= stone * 0.8 {
                let used_w = wood.min(have_w);
                let used_s = stone.min(have_s);
                self.homes[hi].dwell_store[0] = (have_w - used_w).max(0.0);
                self.homes[hi].dwell_store[1] = (have_s - used_s).max(0.0);
                self.homes[hi].house_neglect = 0;
            } else {
                self.homes[hi].dwell_store[0] = have_w;
                self.homes[hi].dwell_store[1] = have_s;
                self.homes[hi].dwell_wood = self.homes[hi].dwell_wood.max(wood);
                self.homes[hi].dwell_stone = self.homes[hi].dwell_stone.max(stone);
                self.homes[hi].house_neglect += 1;
                if self.homes[hi].house_neglect >= 3 && level > 1 {
                    self.homes[hi].house_level -= 1;
                    self.homes[hi].sync_capacity_from_level();
                    self.homes[hi].house_neglect = 0;
                    self.laws.dwelling_stats.collapses += 1;
                    let head = self.home_head(hi);
                    self.chronicle.record_actors(
                        day,
                        head.into_iter().collect(),
                        format_args!(
                            "Bakımsız kalan {} bir bölümü çöktü; ev artık {}.",
                            head.and_then(|id| self.index(id)).map_or_else(
                                || "boş bir evin".to_owned(),
                                |i| format!("{}{} evinin", self.people[i].name, crate::sim::ilgi_eki(&self.people[i].name))
                            ),
                            LEVEL_NAMES[(level - 2) as usize]
                        ),
                    );
                    self.release_dwell_store(hi);
                    continue;
                }
            }
            // 2) Büyütme: kalabalık ya da hırslı hane, gücü yetiyorsa bir basamak çıkar.
            if level >= 6 {
                continue;
            }
            let next = level + 1;
            let crowded = members as u32 > level_capacity(level);
            let (ambition, sociability) = self.home_temper(hi);
            let wants = crowded || ambition > 0.62;
            if !wants {
                self.release_dwell_store(hi);
                continue;
            }
            if self.home_has_active_site(hi) {
                continue;
            }
            // İşçilik (kuruş) basamakla katlanır; malzemeyi şantiye pazardan alır.
            let labour = 900u64 << (next - 2);
            let (wood, stone) = (6.0 * f32::from(next), 4.0 * f32::from(next));
            let mat_cost = ((wood * self.economy.price[Good::Wood as usize]
                + stone * self.economy.price[Good::Stone as usize])
                * 108.0) as u64;
            let purse = self.homes[hi].coins;
            // İmece: sosyal ve sevilen hane komşularını çağırır; işçiliğin çoğu karşılıksızdır.
            let friends = self.home_friends(hi);
            let imece = friends.len() >= 3 && sociability > 0.45;
            let labour_cash = if imece { labour / 4 } else { labour };
            if purse < (labour_cash + mat_cost) * 2 {
                // Gücü yetmeyen hane vazgeçer; biriktirdiği malzeme ambara döner.
                self.release_dwell_store(hi);
                continue;
            }
            self.start_upgrade_site(hi, next, imece, labour_cash + mat_cost, wood, stone);
        }
    }

    /// Ev büyütme şantiyesi: emanet bütçe (işçilik + malzeme) haneden ayrılır; usta ve
    /// duvarcılar gündelikle, imecede komşular çoğunlukla karşılıksız çalışır.
    fn start_upgrade_site(&mut self, hi: usize, next: u8, imece: bool, budget: u64, wood: f32, stone: f32) {
        let day = self.day;
        let budget = budget.min(self.homes[hi].coins);
        self.homes[hi].coins -= budget;
        let stored = self.homes[hi].dwell_store;
        self.homes[hi].dwell_store = [0.0; 2];
        self.homes[hi].dwell_wood = 0.0;
        self.homes[hi].dwell_stone = 0.0;
        let head = self.home_head(hi);
        let site_id = self.next_construction_id;
        self.next_construction_id += 1;
        // İş günü: basamakla artar (yeni ev 16).
        let work = [0.0, 0.0, 6.0, 9.0, 13.0, 18.0][usize::from(next.clamp(1, 6)) - 1];
        let target_building_id = self.homes[hi]
            .residence
            .and_then(|r| r.building_id())
            .or(Some(self.homes[hi].building_id));
        self.constructions.push(crate::construction::ConstructionSite {
            id: site_id,
            target: crate::construction::ConstructionTarget::Upgrade {
                home: hi,
                level: next,
                imece,
                target_building_id,
            },
            kind_label: "ev büyütme".to_owned(),
            building_kind: None,
            sponsor: crate::construction::Sponsor::Household(hi),
            initiator: head,
            partner: None,
            site_tile: self.home_door(hi),
            region_label: String::new(),
            budget_cents: budget,
            wood_needed: wood,
            wood_stored: stored[0].min(wood),
            stone_needed: stone,
            stone_stored: stored[1].min(stone),
            work_needed: work,
            work_done: 0.0,
            stage: 0,
            wall_applied: 0,
            started_day: day,
            stall_days: 0,
        });
        self.homes[hi].stock[Good::Wood] += (stored[0] - wood).max(0.0);
        self.homes[hi].stock[Good::Stone] += (stored[1] - stone).max(0.0);
        self.chronicle.record_actors(
            day,
            head.into_iter().collect(),
            format_args!(
                "{} evini {} yapmak için işe girişti ({}).",
                self.home_name(hi),
                LEVEL_NAMES[usize::from(next) - 1],
                if imece { "komşularını imeceye çağırdı" } else { "usta tuttu" }
            ),
        );
    }

    /// Ev yığınını ambara döndürür ve birikim hedefini siler.
    fn release_dwell_store(&mut self, hi: usize) {
        let h = &mut self.homes[hi];
        h.stock[Good::Wood] += h.dwell_store[0];
        h.stock[Good::Stone] += h.dwell_store[1];
        h.dwell_store = [0.0; 2];
        h.dwell_wood = 0.0;
        h.dwell_stone = 0.0;
    }

    /// Pazardaki fazlası olan hanelerden malzeme alır (bedel satıcıya); alınan miktar.
    fn buy_material(&mut self, hi: usize, g: Good, qty: f32) -> f32 {
        if qty <= 0.0 {
            return 0.0;
        }
        let price = (self.economy.price[g as usize] * 100.0).max(1.0);
        let own = self.homes[hi].stock.take(g, qty);
        let mut got = own;
        let seller_winter = g == Good::Wood;
        for si in 0..self.homes.len() {
            if got >= qty - 0.01 {
                break;
            }
            if si == hi || self.homes[si].members == 0 {
                continue;
            }
            let spare = self.homes[si].stock[g] - crate::economy::Economy::household_target(&self.homes[si], g, seller_winter);
            if spare <= 0.1 {
                continue;
            }
            let want = (qty - got).min(spare);
            let cents = (want * price).round() as u64;
            if cents > self.homes[hi].coins {
                break;
            }
            let taken = self.homes[si].stock.take(g, want);
            let cents = (taken * price).round() as u64;
            self.homes[hi].coins -= cents;
            self.homes[si].coins += cents;
            self.homes[si].record_livelihood_income(self.day, cents);
            self.economy.trades += 1;
            got += taken;
        }
        got
    }

    fn home_in_shack(&self, hi: usize) -> bool {
        let h = &self.homes[hi];
        let bid = h.residence.and_then(|r| r.building_id()).unwrap_or(h.building_id);
        self.map.buildings.get(bid).is_some_and(|b| b.kind == BuildingKind::Shack)
    }

    fn home_head(&self, hi: usize) -> Option<u32> {
        self.people
            .iter()
            .filter(|p| p.home == hi && p.age_days >= 16 * DAYS_PER_YEAR)
            .max_by_key(|p| p.age_days)
            .map(|p| p.id)
    }

    fn home_name(&self, hi: usize) -> String {
        self.home_head(hi)
            .and_then(|id| self.index(id))
            .map_or_else(|| "Bir hane".to_owned(), |i| format!("{} hanesi", self.people[i].name))
    }

    /// Hane yetişkinlerinin ortalama hırsı ve sokulganlığı.
    fn home_temper(&self, hi: usize) -> (f32, f32) {
        let adults: Vec<&crate::person::Person> =
            self.people.iter().filter(|p| p.home == hi && p.age_days >= 16 * DAYS_PER_YEAR).collect();
        let n = adults.len().max(1) as f32;
        (
            adults.iter().map(|p| p.personality.ambition).sum::<f32>() / n,
            adults.iter().map(|p| p.personality.sociability).sum::<f32>() / n,
        )
    }

    /// Haneye iyi gözle bakan (güveni 0,3 üstü) başka hanelerden yetişkinler.
    fn home_friends(&self, hi: usize) -> Vec<u32> {
        let Some(head) = self.home_head(hi) else { return Vec::new() };
        self.people
            .iter()
            .filter(|p| p.home != hi && p.age_days >= 16 * DAYS_PER_YEAR && p.attitude(head) > 0.30)
            .map(|p| p.id)
            .take(8)
            .collect()
    }
}

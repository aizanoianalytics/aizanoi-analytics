//! Çayır parselleri: mera ortak kalır, ama kışlık ot biçilen çayır parsel parsel sahiplenilir
//! ya da kiralanır.
//!
//! Sahipsiz çayırı meclis her yaz en çok ota ihtiyacı olan ve kirayı ödeyebilen haneye
//! kiralar (kira kasaya). Sürüsü büyük ve nakitli hane sahipsiz bir çayırı satın alabilir.
//! Hayvanı olmayan sahip çayırını hayvancıya kiralar (kira sahibine). Biçim yaz sonunda
//! yapılır ve ağır iş azık yedirir. Bütün akçe haneler ile kasa arasında yer değiştirir.

use super::super::*;
use crate::economy::Good;
use serde::{Deserialize, Serialize};

/// Bir çayır parselinden olağan yılda biçilen ot (BB-gün).
const MEADOW_HAY: f32 = 55.0;
/// Biçimin azık bedeli (ot birimi başına yiyecek), meradaki biçimle aynı.
const MOW_FOOD: f32 = 0.35;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Meadow {
    /// Sahip hane (0: kasaba malı).
    pub owner: u32,
    /// Bu yıl biçecek hane (0: boş).
    pub user: u32,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct MeadowStats {
    pub sales: u32,
    pub rent_cents: u64,
    pub hay: f64,
}

impl Sim {
    pub(in crate::sim) fn step_meadows(&mut self) {
        if !self.livestock.initialized {
            return;
        }
        let dy = self.day % u64::from(DAYS_PER_YEAR);
        // Kasaba büyüdükçe yeni çayır açılır (her üç haneye bir parsel); hiç küçülmez.
        let n = (self.homes.iter().filter(|h| h.members > 0).count() / 3).max(4);
        if self.livestock.meadows.len() < n {
            self.livestock.meadows.resize(n, Meadow::default());
        }
        if dy == u64::from(DAYS_PER_SEASON) {
            self.assign_meadows();
        } else if dy == 2 * u64::from(DAYS_PER_SEASON) - 2 {
            self.mow_meadows();
        }
    }

    /// Yaz başı: satış ve kiralama.
    pub(in crate::sim) fn assign_meadows(&mut self) {
        let day = self.day;
        let houses = self.live_houses();
        // Sahibi dağılmış çayır kasabaya döner (mirasçısız mal).
        for m in &mut self.livestock.meadows {
            if m.owner != 0 && !houses.contains_key(&m.owner) {
                m.owner = 0;
            }
        }
        let mut au: std::collections::BTreeMap<u32, f32> = std::collections::BTreeMap::new();
        for a in &self.livestock.animals {
            *au.entry(a.owner).or_default() += a.au(day);
        }
        let hay_price = self.economy.price[Good::Hay as usize].max(0.001) * 100.0;
        // Yıllık kira: biçilecek otun değerinin yarısı (biçim emeği kiracıda kalır).
        let rent = ((MEADOW_HAY * hay_price * 0.5).round() as u64).max(10);
        // Hanenin kışlık ot açığı (17 kış günü).
        let deficit = |hid: u32, hi: usize, s: &Sim| {
            au.get(&hid).copied().unwrap_or(0.0) * 17.0 * 1.05 - s.homes[hi].stock[Good::Hay]
        };
        // 1) Satış: yılda en çok bir sahipsiz çayır, sürüsü en büyük nakitli haneye.
        let price = rent * 6;
        if let Some(k) = self.livestock.meadows.iter().position(|m| m.owner == 0) {
            let buyer = houses
                .iter()
                .filter(|(hid, &hi)| au.get(hid).copied().unwrap_or(0.0) >= 4.0 && self.homes[hi].coins >= price * 2)
                .max_by(|a, b| {
                    au.get(a.0).copied().unwrap_or(0.0).total_cmp(&au.get(b.0).copied().unwrap_or(0.0)).then(b.0.cmp(a.0))
                })
                .map(|(&hid, &hi)| (hid, hi));
            if let Some((hid, hi)) = buyer {
                self.homes[hi].coins -= price;
                self.laws.stats.treasury_cents += price;
                self.livestock.meadows[k].owner = hid;
                self.livestock.meadow_stats.sales += 1;
                let head = self.people.iter().find(|p| p.home == hi && p.age() >= 18.0).map(|p| p.id);
                self.chronicle.record_actors(
                    day,
                    head.into_iter().collect(),
                    format_args!(
                        "{} kasabadan bir çayır parseli satın aldı ({} akçe); kışlık otunu artık kendi çayırından biçecek.",
                        head.and_then(|id| self.index(id))
                            .map_or_else(|| "Bir hane".to_owned(), |i| format!("{} hanesi", self.people[i].name)),
                        crate::sim::akce(price)
                    ),
                );
            }
        }
        // 2) Kullanım: önce sürüsü olan çayır sahipleri kendi çayırını tutar, ardından kalanlar kiralanır.
        let mut taken: std::collections::BTreeSet<u32> = std::collections::BTreeSet::new();
        let mut for_rent: Vec<usize> = Vec::new();
        for k in 0..self.livestock.meadows.len() {
            let owner = self.livestock.meadows[k].owner;
            if owner != 0 && houses.contains_key(&owner) && au.get(&owner).copied().unwrap_or(0.0) >= 1.0 {
                self.livestock.meadows[k].user = owner;
                taken.insert(owner);
            } else {
                self.livestock.meadows[k].user = 0;
                for_rent.push(k);
            }
        }
        for k in for_rent {
            let owner = self.livestock.meadows[k].owner;
            // Kiracı: ot açığı en büyük ve kirayı ödeyebilen hane.
            let renter = houses
                .iter()
                .filter(|(hid, &hi)| {
                    !taken.contains(hid) && **hid != owner && self.homes[hi].coins >= rent * 3 && deficit(**hid, hi, self) > MEADOW_HAY * 0.5
                })
                .max_by(|a, b| deficit(*a.0, *a.1, self).total_cmp(&deficit(*b.0, *b.1, self)).then(b.0.cmp(a.0)))
                .map(|(&hid, &hi)| (hid, hi));
            if let Some((hid, hi)) = renter {
                self.homes[hi].coins -= rent;
                match houses.get(&owner) {
                    Some(&oi) if owner != 0 => {
                        self.homes[oi].coins += rent;
                        self.homes[oi].record_land_income(day, rent);
                    }
                    _ => self.laws.stats.treasury_cents += rent,
                }
                self.livestock.meadow_stats.rent_cents += rent;
                self.livestock.meadows[k].user = hid;
                taken.insert(hid);
            }
        }
    }

    /// Yaz sonu biçimi: kullanan hane çayırın otunu biçer; azığı yettiği kadar.
    fn mow_meadows(&mut self) {
        let houses = self.live_houses();
        let crop_mul = self.economy.crop_yield_mul(1).clamp(0.5, 1.3);
        for k in 0..self.livestock.meadows.len() {
            let user = self.livestock.meadows[k].user;
            let Some(&hi) = houses.get(&user) else { continue };
            let h = &mut self.homes[hi];
            let reserve = h.members as f32 * 2.0;
            let can_eat = (h.stock.food() - reserve).max(0.0);
            let cut = (MEADOW_HAY * crop_mul).min(can_eat / MOW_FOOD);
            if cut <= 0.0 {
                continue;
            }
            h.stock.meal(cut * MOW_FOOD);
            h.stock[Good::Hay] += cut;
            self.economy.output[Good::Hay as usize] += f64::from(cut);
            self.livestock.meadow_stats.hay += f64::from(cut);
        }
    }
}

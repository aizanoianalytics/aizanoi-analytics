//! Salt okunur inceleme erişimcileri (simülasyon durumunu ve belirlenimciliği değiştirmez).

use super::*;
use crate::person::{Job, Profession, PROFESSION_COUNT, SURNAMES};

/// Bir kişinin yasa katmanındaki salt okunur davranış ve ilişki özeti.
#[derive(Clone, Debug)]
pub struct PersonLawSnapshot {
    pub sales_honest: u32,
    pub sales_cheated: u32,
    pub gifts_given: u32,
    pub gifts_declined: u32,
    pub ever_fought: bool,
    pub ever_reconciled: bool,
    pub ever_jealous: bool,
    pub convictions: u8,
    pub defaults: u8,
    pub reputation: f32,
    pub estranged_ids: Vec<u32>,
    pub master: Option<(u32, Job)>,
    pub apprentices_count: usize,
    pub graduated_apprentices_count: usize,
    pub inventions: Vec<String>,
    pub active_profession: Option<Profession>,
    pub ext_skills: [f32; PROFESSION_COUNT],
    pub school_education: f32,
    pub parent_wealth_rank: Option<f32>,
}

impl Sim {
    pub fn day(&self) -> u64 {
        self.day
    }

    pub fn season(&self) -> u32 {
        self.season
    }

    pub fn pasture_tile_count(&self) -> usize {
        self.map.pasture_tiles.len()
    }

    pub fn pasture_pen_count(&self) -> usize {
        self.completed_building_count(BuildingKind::PasturePen)
    }

    /// O(1) hayvan sürüsü durumu: `(mevcut_sürü, otlak_kapasitesi)`.
    pub fn livestock_status(&self) -> (f32, f32) {
        (self.economy.livestock.amount(), self.economy.livestock.capacity())
    }

    pub fn home_door_xy(&self, home: usize) -> (u16, u16) {
        self.map.xy(self.home_door(home))
    }

    pub fn home_has_field(&self, home: usize) -> bool {
        self.homes.get(home).is_some_and(|h| h.field_id.is_some())
    }

    pub fn home_coins(&self, home: usize) -> u64 {
        self.homes.get(home).map_or(0, |h| h.coins)
    }

    pub fn home_members(&self, home: usize) -> usize {
        self.homes.get(home).map_or(0, |h| h.members)
    }

    pub fn pedigree_parents(&self, id: u32) -> Option<[u32; 2]> {
        self.pedigree.get(&id).copied()
    }

    pub fn craft_knowledge_loss(&self) -> [f32; 7] {
        self.laws.craft_knowledge_loss
    }

    pub fn craft_invention_bonus(&self) -> [f32; 7] {
        self.laws.craft_invention_bonus
    }

    /// Kasabanın güncel ortalama günlük ücreti (akçe cinsinden).
    pub fn mean_wage(&self) -> f32 {
        self.economy.wage
    }

    /// O(1) güncel ekmek fiyatı (akçe).
    pub fn bread_price(&self) -> f32 {
        self.economy.price[crate::economy::Good::Bread as usize]
    }

    /// O(1) emek kıtlığı ücret çarpanı (O2 Kara Veba etkisi ölçümü).
    pub fn labor_wage_multiplier(&self) -> f32 {
        self.economy.wage_multiplier
    }

    /// O(1) yaşayan kişilerce bilinen tüm tekniklerin BitSet maskesi (O6).
    pub fn active_techniques_mask(&self) -> u64 {
        self.laws.active_techniques
    }

    /// O(1) okul/kâtip arşivinde kayıtlı tekniklerin BitSet maskesi (O6).
    pub fn archived_techniques_mask(&self) -> u64 {
        self.laws.archived_techniques
    }

    /// O(1) kasaba tarihinde en az bir kez keşfedilmiş tekniklerin BitSet maskesi (O6).
    pub fn ever_discovered_techniques_mask(&self) -> u64 {
        self.laws.ever_discovered_techniques
    }

    /// O(1) gerçek teknik unutulması sayısı (O6).
    pub fn techniques_forgotten(&self) -> u64 {
        self.laws.technique_forgotten_count
    }

    /// O(1) unutulan tekniklerin yeniden keşif sayısı (O6).
    pub fn techniques_rediscovered(&self) -> u64 {
        self.laws.technique_rediscovered_count
    }

    /// Kapanan ciddi salgınların `(gün, vaka, ölüm, şiddet)` kayıtları (O2).
    pub fn outbreak_history(&self) -> &[(u64, u64, u64, f32)] {
        &self.laws.outbreak_history
    }

    /// Bir kişinin bizzat bildiği tekniklerin BitSet maskesi (O6).
    pub fn person_known_techniques_mask(&self, id: u32) -> u64 {
        self.index(id)
            .map_or(0, |i| self.people[i].law.known_techniques)
    }

    /// Bir kişinin son nedensellik izi kararları (en yeni başta).
    pub fn person_decisions(&self, id: u32) -> Vec<DecisionTrace> {
        self.index(id).map_or_else(Vec::new, |i| {
            self.people[i].law.decisions.iter().rev().cloned().collect()
        })
    }

    /// Yaşayan nüfusun 11 kişilik ekseninin ortalaması (O(N), `kb-exp` için).
    pub fn mean_personality(&self) -> [f64; 11] {
        let mut sums = [0.0f64; 11];
        let n = self.people.len();
        if n == 0 {
            return sums;
        }
        for p in &self.people {
            for (s, v) in sums.iter_mut().zip(p.personality.values()) {
                *s += f64::from(v);
            }
        }
        for s in &mut sums {
            *s /= n as f64;
        }
        sums
    }

    /// Aile mahallesi ölçüsü: `(ayni_soyad_ort_mesafe, farkli_soyad_ort_mesafe, ebeveyn_cocuk_ev_mesafesi, rastgele_ev_mesafesi)`.
    pub fn family_neighborhood_distances(&self) -> (f64, f64, f64, f64) {
        let mut home_surname: Vec<Option<usize>> = vec![None; self.homes.len()];
        for p in &self.people {
            if home_surname[p.home].is_none() {
                home_surname[p.home] = Some(p.surname);
            }
        }
        let occupied: Vec<(usize, usize, (u16, u16))> = (0..self.homes.len())
            .filter_map(|h| {
                let s = home_surname[h]?;
                if self.homes[h].members == 0 {
                    return None;
                }
                Some((h, s, self.home_door_xy(h)))
            })
            .collect();
        let (mut same_sum, mut same_n) = (0.0f64, 0u64);
        let (mut diff_sum, mut diff_n) = (0.0f64, 0u64);
        for (idx, &(_, sa, (ax, ay))) in occupied.iter().enumerate() {
            for &(_, sb, (bx, by)) in &occupied[idx + 1..] {
                let d = f64::from(ax.abs_diff(bx) + ay.abs_diff(by));
                if sa == sb {
                    same_sum += d;
                    same_n += 1;
                } else {
                    diff_sum += d;
                    diff_n += 1;
                }
            }
        }
        // Ayrı evde yaşayan yetişkin çocuk ile canlı ebeveyninin ev kapıları arası mesafe.
        let (mut pc_sum, mut pc_n) = (0.0f64, 0u64);
        for p in &self.people {
            let Some([m, f]) = p.parents else { continue };
            let (px, py) = self.home_door_xy(p.home);
            let mut best: Option<f64> = None;
            for pid in [m, f] {
                if let Some(pi) = self.index(pid) {
                    let ph = self.people[pi].home;
                    if ph != p.home {
                        let (qx, qy) = self.home_door_xy(ph);
                        let d = f64::from(px.abs_diff(qx) + py.abs_diff(qy));
                        best = Some(best.map_or(d, |cur| cur.min(d)));
                    }
                }
            }
            if let Some(d) = best {
                pc_sum += d;
                pc_n += 1;
            }
        }
        let all_sum = same_sum + diff_sum;
        let all_n = same_n + diff_n;
        (
            if same_n > 0 { same_sum / same_n as f64 } else { 0.0 },
            if diff_n > 0 { diff_sum / diff_n as f64 } else { 0.0 },
            if pc_n > 0 { pc_sum / pc_n as f64 } else { 0.0 },
            if all_n > 0 { all_sum / all_n as f64 } else { 0.0 },
        )
    }

    pub fn surname_label(surname: usize) -> &'static str {
        SURNAMES.get(surname).copied().unwrap_or("Bilinmeyen")
    }

    pub fn person_law_snapshot(&self, id: u32) -> Option<PersonLawSnapshot> {
        let idx = self.index(id)?;
        let p = &self.people[idx];
        Some(PersonLawSnapshot {
            sales_honest: p.law.sales_honest,
            sales_cheated: p.law.sales_cheated,
            gifts_given: p.law.gifts_given,
            gifts_declined: p.law.gifts_declined,
            ever_fought: p.law.ever_fought,
            ever_reconciled: p.law.ever_reconciled,
            ever_jealous: p.law.ever_jealous,
            convictions: p.law.convictions(),
            defaults: p.law.defaults(),
            reputation: p.law.reputation(),
            estranged_ids: p.law.estranged.keys().copied().collect(),
            master: p.law.master,
            apprentices_count: p.law.apprentices.len(),
            graduated_apprentices_count: p.law.graduated_apprentices.len(),
            inventions: p.law.inventions.clone(),
            active_profession: p.law.active_profession,
            ext_skills: p.law.ext_skills,
            school_education: p.law.school_education,
            parent_wealth_rank: p.law.parent_wealth_rank,
        })
    }
}

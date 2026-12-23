//! Eşitsizlik denetimi ve servet dağılımı ölçümleri.
//!
//! Kişi bazlı Gini'nin yanı sıra hane bazlı Gini, yetişkin bazlı Gini,
//! en zengin %10 payı, kuşaklararası servet hareketliliği ve para dağılımı
//! (kişi / hane / kamu kasası / emanet / dış dünya) ayrı ayrı ölçülür.

use super::*;
use serde::{Deserialize, Serialize};

/// Bir sayı dizisinin (negatif olmayan) standart Gini katsayısı (`0..=1`).
pub fn gini_coefficient(values: &[f64]) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);
    let n = sorted.len() as f64;
    let total: f64 = sorted.iter().sum();
    if total <= 0.0 {
        return 0.0;
    }
    let weighted: f64 = sorted
        .iter()
        .enumerate()
        .map(|(i, w)| (2.0 * i as f64 + 1.0 - n) * w)
        .sum();
    (weighted / (n * total)).clamp(0.0, 1.0)
}

/// En zengin %10 diliminin toplam servet içindeki payı (`0..=1`).
pub fn top_share(values: &[f64], fraction: f64) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);
    let total: f64 = sorted.iter().sum();
    if total <= 0.0 {
        return 0.0;
    }
    let k = ((sorted.len() as f64 * fraction).ceil() as usize).clamp(1, sorted.len());
    let top: f64 = sorted[sorted.len() - k..].iter().sum();
    (top / total).clamp(0.0, 1.0)
}

/// Ayrıntılı eşitsizlik ve para akışı denetim raporu.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct InequalityAudit {
    pub person_gini: f64,
    pub adult_gini: f64,
    pub adult_personal_only_gini: f64,
    pub household_gini: f64,
    pub household_per_capita_gini: f64,
    pub homes_only_gini: f64,
    /// Nakit + tapulu mülk değerlemesi toplamına göre kişi ve hane Gini'si.
    #[serde(default)]
    pub total_wealth_gini: f64,
    #[serde(default)]
    pub household_total_wealth_gini: f64,
    pub top10_person_share: f64,
    pub top10_adult_share: f64,
    pub top10_household_share: f64,
    pub top1_person_share: f64,
    /// Kuşaklararası servet hareketliliği: yetişkin çocukların servet yüzdeliği ile
    /// doğumlarındaki ebeveyn hane yüzdeliği arasındaki ortalama mutlak farkın normalize değeri
    /// (`0` = tamamen donmuş kast, `1` = tam bağımsız hareketlilik, `mean(|r_child - r_parent|) / (1/3)`).
    pub wealth_mobility: f64,
    /// Ham ortalama sıralama kayması (`0..=1`, bağımsız dağılımda ~0,333).
    pub raw_rank_shift: f64,
    /// Ebeveyn çeyreğinden farklı servet çeyreğine geçen yetişkin çocuk oranı (`0..=1`).
    pub quartile_change_rate: f64,
    pub mobility_samples: usize,
    // Para hesapları dökümü (kuruş / cent)
    pub people_coins_total: u64,
    pub adult_coins_total: u64,
    pub child_coins_total: u64,
    pub homes_coins_total: u64,
    pub treasury_reserve_cents: u64,
    pub civic_treasury_cents: u64,
    pub festival_pool_cents: u64,
    pub temple_pool_cents: u64,
    pub debt_collateral_cents: u64,
    pub construction_escrow_cents: u64,
    #[serde(default)]
    pub property_escrow_cents: u64,
    #[serde(default)]
    pub power_escrow_cents: u64,
    pub external_coins_cents: u64,
    /// Pay defteriyle hanelere dağıtılamayan taşınmaz değeri (uzak/göçmüş, meclis).
    #[serde(default)]
    pub external_property_cents: u64,
    /// Üzerinde aktif ipotek olan parsellerin brüt değerleme toplamı.
    #[serde(default)]
    pub mortgaged_property_gross_cents: u64,
    /// Aynı parsellerin ipotek bakiyesi düşülmüş net toplamı.
    #[serde(default)]
    pub mortgaged_property_net_cents: u64,
    // Yapısal dağılım ayrıntıları
    pub children_count: usize,
    pub children_zero_personal: usize,
    pub adults_count: usize,
    pub adults_zero_personal: usize,
    pub occupied_homes: usize,
    pub richest_person_cents: u64,
    pub richest_home_cents: u64,
    pub field_home_mean_wealth: f64,
    pub no_field_home_mean_wealth: f64,
    pub median_person_wealth: f64,
    pub mean_person_wealth: f64,
}

/// Parsel brüt değerini pay defterindeki baz puanlara göre dağıtır.
/// Paylar sabit sırada (küçük `OwnerRef` önce) hesaplanır; bölünemeyen kuruş
/// artığı son paya verilir, toplam her zaman `total` ile birebir korunur.
pub(crate) fn split_basis_points(
    total: u64,
    shares: &[(OwnerRef, u16)],
) -> Vec<(OwnerRef, u64)> {
    let mut ordered = shares.to_vec();
    ordered.sort();
    let mut out = Vec::with_capacity(ordered.len());
    let mut paid = 0u64;
    for (idx, &(owner, bps)) in ordered.iter().enumerate() {
        let amt = if idx + 1 == ordered.len() {
            total.saturating_sub(paid)
        } else {
            (u128::from(total) * u128::from(bps) / 10_000) as u64
        };
        paid = paid.saturating_add(amt);
        out.push((owner, amt));
    }
    out
}

impl Sim {
    /// Parsel değerini paydaşların hanelerine dağıtır: `(hane_endeksi, kuruş)` ve hane
    /// dışı (uzak/göçmüş, meclis) toplam. Aynı hanenin payları tek kalemde birleşir.
    pub(crate) fn household_property_split(&self, plot_id: PlotId) -> (Vec<(usize, u64)>, u64) {
        let mut per_home: Vec<(usize, u64)> = Vec::new();
        let mut external = 0u64;
        let Some(plot) = self.property.plots.get(&plot_id) else {
            return (per_home, external);
        };
        if plot.archived || plot.shares.is_empty() {
            return (per_home, external);
        }
        let val = self.valuate_plot(plot_id).0;
        for (owner, amt) in split_basis_points(val, &plot.shares) {
            let hi = match owner {
                OwnerRef::Household(hid) => self.house_index_by_id(hid),
                OwnerRef::Person(pid) => self.index(pid).map(|pi| self.people[pi].home),
                OwnerRef::Council | OwnerRef::Absentee(_) => None,
            };
            match hi {
                Some(h) => {
                    if let Some(slot) = per_home.iter_mut().find(|(x, _)| *x == h) {
                        slot.1 = slot.1.saturating_add(amt);
                    } else {
                        per_home.push((h, amt));
                    }
                }
                None => external = external.saturating_add(amt),
            }
        }
        per_home.sort();
        (per_home, external)
    }

    /// Bir hanenin mevcut tüm dolu haneler arasındaki servet yüzdelik sırası (`0..=1`).
    pub(crate) fn household_wealth_percentile(&self, home: usize) -> f32 {
        let mut totals: Vec<(usize, u64)> = self
            .homes
            .iter()
            .enumerate()
            .filter(|(_, h)| h.members > 0)
            .map(|(idx, h)| (idx, h.coins))
            .collect();
        if totals.len() <= 1 {
            return 0.5;
        }
        let mut pos_by_home = BTreeMap::new();
        for (pos, &(h_idx, _)) in totals.iter().enumerate() {
            pos_by_home.insert(h_idx, pos);
        }
        for p in &self.people {
            if let Some(&pos) = pos_by_home.get(&p.home) {
                totals[pos].1 += p.coins;
            }
        }
        let target = pos_by_home
            .get(&home)
            .map(|&pos| totals[pos].1)
            .unwrap_or(0);
        let below = totals.iter().filter(|&&(_, w)| w < target).count();
        let equal = totals.iter().filter(|&&(_, w)| w == target).count();
        let rank = below as f32 + 0.5 * equal.saturating_sub(1) as f32;
        (rank / (totals.len() - 1) as f32).clamp(0.0, 1.0)
    }

    /// Kasabanın kapsamlı eşitsizlik ve para dağılımı denetimi.
    pub fn inequality_audit(&self) -> InequalityAudit {
        let mut audit = InequalityAudit::default();
        let mut person_w = Vec::with_capacity(self.people.len());
        let mut adult_w = Vec::new();
        let mut adult_personal = Vec::new();
        let mut adult_indices_w: Vec<(usize, f64)> = Vec::new();

        let mut home_total_cents = vec![0u64; self.homes.len()];
        for (i, h) in self.homes.iter().enumerate() {
            home_total_cents[i] = h.coins;
            audit.homes_coins_total += h.coins;
            if h.members > 0 {
                audit.occupied_homes += 1;
            }
        }

        // Tek değerleme fonksiyonu: her parsel bir kez değerlenir, pay defterindeki
        // baz puanlara göre hanelere dağıtılır; hane dışı pay dış toplamdadır.
        let mut home_prop_cents = vec![0u64; self.homes.len()];
        let mut external_prop_cents = 0u64;
        let plot_ids: Vec<PlotId> = self
            .property
            .plots
            .values()
            .filter(|p| !p.archived && !p.shares.is_empty())
            .map(|p| p.id)
            .collect();
        for pid in plot_ids {
            let val = self.valuate_plot(pid).0;
            if let Some(lien) = self.property.active_lien_for_plot(pid) {
                audit.mortgaged_property_gross_cents =
                    audit.mortgaged_property_gross_cents.saturating_add(val);
                audit.mortgaged_property_net_cents = audit
                    .mortgaged_property_net_cents
                    .saturating_add(val.saturating_sub(lien.balance_cents));
            }
            let (splits, ext) = self.household_property_split(pid);
            for (hi, amt) in splits {
                home_prop_cents[hi] = home_prop_cents[hi].saturating_add(amt);
            }
            external_prop_cents = external_prop_cents.saturating_add(ext);
        }
        audit.external_property_cents = external_prop_cents;

        let mut person_total_w = Vec::with_capacity(self.people.len());
        for (i, p) in self.people.iter().enumerate() {
            let h = &self.homes[p.home];
            let m = h.members.max(1) as f64;
            let w = (p.coins as f64 + h.coins as f64 / m) / 100.0;
            let tw = (p.coins as f64 + (h.coins + home_prop_cents[p.home]) as f64 / m) / 100.0;
            person_w.push(w);
            person_total_w.push(tw);
            home_total_cents[p.home] += p.coins;
            audit.people_coins_total += p.coins;
            if p.coins > audit.richest_person_cents {
                audit.richest_person_cents = p.coins;
            }
            if p.age_days < 18 * DAYS_PER_YEAR {
                audit.children_count += 1;
                audit.child_coins_total += p.coins;
                if p.coins == 0 {
                    audit.children_zero_personal += 1;
                }
            } else {
                audit.adults_count += 1;
                audit.adult_coins_total += p.coins;
                if p.coins == 0 {
                    audit.adults_zero_personal += 1;
                }
                adult_w.push(w);
                adult_personal.push(p.coins as f64 / 100.0);
                adult_indices_w.push((i, w));
            }
        }

        let mut home_w = Vec::new();
        let mut home_total_w = Vec::new();
        let mut home_pc_w = Vec::new();
        let mut home_only_w = Vec::new();
        let (mut f_sum, mut f_n, mut nf_sum, mut nf_n) = (0.0, 0usize, 0.0, 0usize);
        for (i, h) in self.homes.iter().enumerate() {
            if h.members == 0 {
                continue;
            }
            let total = home_total_cents[i];
            if total > audit.richest_home_cents {
                audit.richest_home_cents = total;
            }
            let w = total as f64 / 100.0;
            home_w.push(w);
            home_total_w.push((total + home_prop_cents[i]) as f64 / 100.0);
            home_pc_w.push(w / h.members as f64);
            home_only_w.push(h.coins as f64 / 100.0);
            if h.field_id.is_some() {
                f_sum += w;
                f_n += 1;
            } else {
                nf_sum += w;
                nf_n += 1;
            }
        }

        audit.person_gini = gini_coefficient(&person_w);
        audit.adult_gini = gini_coefficient(&adult_w);
        audit.adult_personal_only_gini = gini_coefficient(&adult_personal);
        audit.household_gini = gini_coefficient(&home_w);
        audit.household_per_capita_gini = gini_coefficient(&home_pc_w);
        audit.homes_only_gini = gini_coefficient(&home_only_w);
        audit.total_wealth_gini = gini_coefficient(&person_total_w);
        audit.household_total_wealth_gini = gini_coefficient(&home_total_w);

        audit.top10_person_share = top_share(&person_w, 0.10);
        audit.top10_adult_share = top_share(&adult_w, 0.10);
        audit.top10_household_share = top_share(&home_w, 0.10);
        audit.top1_person_share = top_share(&person_w, 0.01);

        if !person_w.is_empty() {
            let mut s = person_w.clone();
            s.sort_by(f64::total_cmp);
            audit.mean_person_wealth = s.iter().sum::<f64>() / s.len() as f64;
            audit.median_person_wealth = s[s.len() / 2];
        }
        audit.field_home_mean_wealth = if f_n > 0 { f_sum / f_n as f64 } else { 0.0 };
        audit.no_field_home_mean_wealth = if nf_n > 0 { nf_sum / nf_n as f64 } else { 0.0 };

        // Kuşaklararası servet hareketliliği: yetişkinlerin bugünkü servet yüzdeliği vs
        // doğduklarındaki ebeveyn hane servet yüzdeliği.
        if adult_indices_w.len() >= 4 {
            let mut sorted_adults = adult_indices_w;
            sorted_adults.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
            let denom = (sorted_adults.len() - 1) as f64;
            let mut shift_sum = 0.0f64;
            let mut q_changed = 0usize;
            let mut samples = 0usize;
            for (rank_pos, &(p_idx, _)) in sorted_adults.iter().enumerate() {
                if let Some(parent_rank) = self.people[p_idx].law.parent_wealth_rank {
                    let child_rank = rank_pos as f64 / denom;
                    let pr = f64::from(parent_rank);
                    shift_sum += (child_rank - pr).abs();
                    let cq = (child_rank * 4.0).floor().min(3.0) as u8;
                    let pq = (pr * 4.0).floor().min(3.0) as u8;
                    if cq != pq {
                        q_changed += 1;
                    }
                    samples += 1;
                }
            }
            if samples > 0 {
                audit.mobility_samples = samples;
                audit.raw_rank_shift = shift_sum / samples as f64;
                // Bağımsız iki uniform [0,1] sıralama için E[|U-V|] = 1/3.
                audit.wealth_mobility = (audit.raw_rank_shift * 3.0).clamp(0.0, 1.0);
                audit.quartile_change_rate = q_changed as f64 / samples as f64;
            }
        }

        audit.treasury_reserve_cents = self.treasury;
        audit.civic_treasury_cents = self.laws.stats.treasury_cents;
         audit.festival_pool_cents = self.laws.festival_pool_cents;
         audit.temple_pool_cents = self.laws.services.temple_pool_cents;
         audit.debt_collateral_cents = self.laws.total_debt_collateral();
         audit.construction_escrow_cents = self.constructions.iter().map(|c| c.budget_cents).sum();
         audit.property_escrow_cents = self.property.total_escrow_cents();
         audit.power_escrow_cents = self.power.total_escrow_cents();
         audit.external_coins_cents = self.external_coins;
         audit
        }
        }

        #[cfg(test)]
        mod audit1212 {
        use super::*;
        use crate::{
         OwnerRef, PlotId, PlotKind,
         property::{LienStatus, MortgageLien},
        };

        fn field_plot(sim: &mut Sim) -> PlotId {
         let pid = sim
             .property
             .plots
             .values()
             .find(|p| {
                 !p.archived
                     && !p.common_access
                     && p.kind == PlotKind::Field
                     && p.building_id.is_none()
             })
             .unwrap()
             .id;
         sim.property.listings.clear();
         sim.property.contracts.clear();
         sim.property.tenures.remove(&pid);
         sim.property.plots.get_mut(&pid).unwrap().transfer_lock_until = 0;
         pid
        }

        #[test]
        fn split_basis_points_exact_and_order_stable() {
         use OwnerRef::Person;
         let (a, b) = (Person(7), Person(42));
         let fwd = split_basis_points(10_000, &[(a, 6000), (b, 4000)]);
         let rev = split_basis_points(10_000, &[(b, 4000), (a, 6000)]);
         assert_eq!(fwd, vec![(a, 6000), (b, 4000)]);
         assert_eq!(rev, fwd, "sıra değişimi sonucu değiştirmemeli");
         let total: u64 = fwd.iter().map(|&(_, c)| c).sum();
         assert_eq!(total, 10_000);
        }

        #[test]
        fn co_owned_value_splits_conserve_total() {
         let mut sim = Sim::new(42);
         let pid = field_plot(&mut sim);
         let pa = sim.people[0].id;
         let home_a = sim.people[0].home;
         let pb = sim.people.iter().find(|p| p.home != home_a).unwrap().id;
         sim.property.plots.get_mut(&pid).unwrap().set_co_owners(
             vec![(OwnerRef::Person(pa), 6000), (OwnerRef::Person(pb), 4000)],
             sim.day,
         );
         let val = sim.valuate_plot(pid).0;
         let (splits, ext) = sim.household_property_split(pid);
         assert_eq!(ext, 0, "yerleşik payda dış tutar olmamalı");
         assert_eq!(splits.iter().map(|&(_, c)| c).sum::<u64>(), val, "toplam korunmalı");
         let audit = sim.inequality_audit();
         assert_eq!(audit.external_property_cents, 0);

         // Aynı hane: iki pay tek hanede birleşir, toplam korunur.
         let pc = sim.people.iter().find(|p| p.home == home_a && p.id != pa).unwrap().id;
         sim.property.plots.get_mut(&pid).unwrap().set_co_owners(
             vec![(OwnerRef::Person(pa), 6000), (OwnerRef::Person(pc), 4000)],
             sim.day,
         );
         let (splits, ext) = sim.household_property_split(pid);
         assert_eq!(ext, 0);
         assert_eq!(splits, vec![(home_a, val)], "aynı hane tek kalemde toplanmalı");

         // Dış pay: uzaktaki hissenin karşılığı dış toplamda, kalan hanelerde.
         let aid = sim.absentee_id_for(OwnerRef::Person(pb));
         sim.property.plots.get_mut(&pid).unwrap().set_co_owners(
             vec![(OwnerRef::Person(pa), 6000), (OwnerRef::Absentee(aid), 4000)],
             sim.day,
         );
         let (splits, ext) = sim.household_property_split(pid);
         let home_sum: u64 = splits.iter().map(|&(_, c)| c).sum();
         assert_eq!(home_sum + ext, val, "hane + dış toplam değeri vermeli");
         assert!(ext > 0 && home_sum > 0);
         let audit = sim.inequality_audit();
         assert_eq!(audit.external_property_cents, ext);

         // Elle hesap: [6000, 4000] Gini'si 0.1.
         let g = gini_coefficient(&[6000.0, 4000.0]);
         assert!((g - 0.1).abs() < 1e-12, "el hesabıyla eşleşmeli, g={g}");
        }

        #[test]
        fn split_basis_points_u64_max_does_not_overflow() {
         use OwnerRef::Person;
         let parts = split_basis_points(u64::MAX, &[(Person(1), 6000), (Person(2), 4000)]);
         let total: u64 = parts.iter().map(|&(_, c)| c).sum();
         assert_eq!(total, u64::MAX);
         assert_eq!(parts[0].1, (u128::from(u64::MAX) * 6000 / 10_000) as u64);
        }

        #[test]
        fn remote_majority_keeps_local_area_and_private_shares() {
         let mut sim = Sim::new(42);
         let pid = field_plot(&mut sim);
         let pa = sim.people[0].id;
         let lid = sim.people[0].lineage_id;
         let hid = sim.homes[sim.people[0].home].house_id;
         let aid = sim.absentee_id_for(OwnerRef::Person(sim.people[1].id));
         sim.property.plots.get_mut(&pid).unwrap().set_co_owners(
             vec![(OwnerRef::Absentee(aid), 6000), (OwnerRef::Person(pa), 4000)],
             sim.day,
         );
         let val = sim.valuate_plot(pid).0;
         let (splits, ext) = sim.household_property_split(pid);
         assert_eq!(splits.iter().map(|&(_, c)| c).sum::<u64>() + ext, val);
         assert!(ext > 0);
         let ledger = sim.family_ledger(lid);
         assert!(ledger.owned_plots >= 1);
         assert!(ledger.wealth.personal_plots >= 1);
         let (n, tiles) = sim.household_private_fields(hid);
         assert!(n >= 1);
         assert!(tiles > 0);
         let metrics = sim.property_metrics();
         assert!(metrics.toprak_gini_ozel.is_some() || metrics.ozel_tarla_payi > 0.0);
         let audit = sim.inequality_audit();
         assert_eq!(audit.external_property_cents, ext);
        }

        #[test]
        fn mortgaged_gross_and_net_reported_separately() {
         let mut sim = Sim::new(42);
         let pid = field_plot(&mut sim);
         let pa = sim.people[0].id;
         sim.property.plots.get_mut(&pid).unwrap().set_sole_owner(OwnerRef::Person(pa), sim.day);
         let val = sim.valuate_plot(pid).0;
         let lid = sim.property.next_lien_id;
         sim.property.next_lien_id += 1;
         sim.property.liens.insert(
             lid,
             MortgageLien {
                 estate: false,
                 id: lid,
                 plot_id: pid,
                 borrower_person_id: pa,
                 borrower_house_id: sim.homes[sim.people[0].home].house_id,
                 lender_person_id: sim.people[1].id,
                 principal_cents: 100,
                 balance_cents: 100,
                 rate_bps: 500,
                 valuation_cents: val,
                 start_day: 0,
                 due_day: 90,
                 notice_day: None,
                 status: LienStatus::Active,
             },
         );
         let audit = sim.inequality_audit();
         assert_eq!(audit.mortgaged_property_gross_cents, val);
         assert_eq!(audit.mortgaged_property_net_cents, val - 100, "brüt ve net ayrılmalı");
        }
        }

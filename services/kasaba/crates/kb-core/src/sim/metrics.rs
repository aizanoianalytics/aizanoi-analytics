//! Yıllık inceleme metrikleri: tam tur dökümü ve rapor aracı için adlandırılmış ölçüler.
//! Sayaçlar birikimlidir (rapor yıllık farkı alır); düzeyler o anki değerdir.

use super::*;
use crate::economy::Good;
use crate::sim::laws::livestock::Species;

impl Sim {
    /// Adlandırılmış ölçüler (ad, değer). Yeni bir yasa eklendiğinde buraya satır eklenir.
    pub fn metrics(&self) -> Vec<(&'static str, f64)> {
        let mut m: Vec<(&'static str, f64)> = Vec::new();
        let n = self.people.len().max(1) as f64;
        let mean = |f: &dyn Fn(&Person) -> f32| self.people.iter().map(|p| f64::from(f(p))).sum::<f64>() / n;
        m.push(("ort_aclik", mean(&|p| p.needs.hunger)));
        m.push(("ort_saglik", mean(&|p| p.needs.health)));
        m.push(("ort_sicaklik", mean(&|p| p.needs.warmth)));
        m.push(("ort_statu", mean(&|p| p.needs.status)));
        m.push(("ort_beslenme", mean(&|p| p.law.diet)));
        let (hide, leather) = self.craft.hide_leather_totals();
        m.push(("deri_stok", f64::from(hide)));
        m.push(("gon_stok", f64::from(leather)));
        // Tür başına doğum/ölüm/kesim/ihraç/ithal sayaçları (sığır, keçi, koyun).
        const SPECIES_COLS: [(usize, [&str; 10]); 3] = [
            (2, ["h_sigir_dogum", "h_sigir_yasli", "h_sigir_aclik", "h_sigir_hastalik", "h_sigir_yavru", "h_sigir_kurt", "h_sigir_tilki", "h_sigir_kesim", "h_sigir_ihrac", "h_sigir_ithal"]),
            (1, ["h_keci_dogum", "h_keci_yasli", "h_keci_aclik", "h_keci_hastalik", "h_keci_yavru", "h_keci_kurt", "h_keci_tilki", "h_keci_kesim", "h_keci_ihrac", "h_keci_ithal"]),
            (0, ["h_koyun_dogum", "h_koyun_yasli", "h_koyun_aclik", "h_koyun_hastalik", "h_koyun_yavru", "h_koyun_kurt", "h_koyun_tilki", "h_koyun_kesim", "h_koyun_ihrac", "h_koyun_ithal"]),
        ];
        for (si, cols) in SPECIES_COLS {
            for (k, name) in cols.into_iter().enumerate() {
                m.push((name, self.livestock.stats.by_species[si][k] as f64));
            }
        }
        m.push(("h_imece_gun", self.laws.dwelling_stats.imece_days as f64));
        m.push(("santiye_ev", self.constructions.iter().filter(|c| matches!(c.target, crate::construction::ConstructionTarget::Upgrade { .. })).count() as f64));
        m.push(("mera_kurali", if self.livestock.stint { 2.0 } else if self.livestock.grazing_fee > 0 { 1.0 } else { 0.0 }));
        m.push(("h_mera_karar", f64::from(self.livestock.rule_changes)));
        m.push(("h_kasaba_bogasi", self.livestock.stats.town_bulls as f64));
        m.push(("cayir_parsel", self.livestock.meadows.len() as f64));
        {
            let cm = self.craft_metrics();
            m.push(("h_tabak_dk", cm.minutes[crate::sim::CraftId::Tanner as usize - 1] as f64));
            m.push(("h_terzi_dk", cm.minutes[crate::sim::CraftId::Tailor as usize - 1] as f64));
        }
        m.push(("h_kasap_tutma", self.livestock.stats.hired_slaughters as f64));
        let live: Vec<&crate::economy::Household> = self.homes.iter().filter(|h| h.members > 0).collect();
        let nh = live.len().max(1) as f64;
        m.push(("ev_duzeyi", live.iter().map(|h| f64::from(h.house_level)).sum::<f64>() / nh));
        m.push((
            "kalabalik_hane_payi",
            live.iter()
                .filter(|h| h.house_level > 0 && h.members as u32 > crate::sim::laws::dwelling::level_capacity(h.house_level))
                .count() as f64
                / nh,
        ));
        let ds = &self.laws.dwelling_stats;
        m.push(("h_ev_buyutme", f64::from(ds.upgrades)));
        m.push(("h_imece", f64::from(ds.imece)));
        m.push(("h_ev_cokme", f64::from(ds.collapses)));
        m.push(("cayir_sahipli", self.livestock.meadows.iter().filter(|c| c.owner != 0).count() as f64));
        m.push(("h_cayir_ot", self.livestock.meadow_stats.hay));
        m.push(("h_cayir_kira", self.livestock.meadow_stats.rent_cents as f64 / crate::KURUS_PER_AKCE as f64));
        // Sığır sürüsünün yapısı: inek, boğa, öküz, buzağı.
        let (mut cow, mut bull, mut ox, mut calf) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
        for a in self.livestock.animals.iter().filter(|a| a.species == Species::Cattle) {
            if a.age_years(self.day) < 1.0 {
                calf += 1.0;
            } else if a.female {
                cow += 1.0;
            } else if a.castrated {
                ox += 1.0;
            } else {
                bull += 1.0;
            }
        }
        m.push(("inek", cow));
        m.push(("boga", bull));
        m.push(("okuz", ox));
        m.push(("buzagi", calf));
        m.push(("h_disi_tutma", self.livestock.stats.retained as f64));
        m.push(("h_disi_satma", self.livestock.stats.liquidated as f64));
        let bi = crate::person::Profession::Butcher as usize;
        m.push(("usta_kasap", self.people.iter().filter(|p| p.law.ext_skills[bi] >= 0.55).count() as f64));
        let outfit = if self.laws.switches.craft_specialization {
            self.homes.iter().filter(|h| h.members > 0).map(|h| f64::from(self.craft.outfit(h.house_id))).sum::<f64>()
                / self.homes.iter().filter(|h| h.members > 0).count().max(1) as f64
        } else {
            0.0
        };
        m.push(("giyim_durumu", outfit));
        let ns = &self.laws.narh_stats;
        m.push(("h_narh_konan", f64::from(ns.imposed)));
        m.push(("h_narh_gun", ns.narh_days as f64));
        m.push(("h_karaborsa", ns.black_trades as f64));
        // Beslenme farkı: hane servetine göre en zengin ve en yoksul çeyreğin ortalama beslenmesi.
        let mut by_wealth: Vec<(u64, f32)> = self
            .people
            .iter()
            .map(|p| (self.homes[p.home].coins + p.coins, p.law.diet))
            .collect();
        by_wealth.sort_by_key(|x| x.0);
        let q = (by_wealth.len() / 4).max(1);
        let avg = |xs: &[(u64, f32)]| xs.iter().map(|x| f64::from(x.1)).sum::<f64>() / xs.len().max(1) as f64;
        m.push(("beslenme_yoksul", avg(&by_wealth[..q.min(by_wealth.len())])));
        m.push(("beslenme_zengin", avg(&by_wealth[by_wealth.len().saturating_sub(q)..])));
        m.push(("dis_kasa", self.external_coins as f64 / crate::KURUS_PER_AKCE as f64));
        m.push(("hazine", self.laws.stats.treasury_cents as f64 / crate::KURUS_PER_AKCE as f64));
        let live = self.homes.iter().filter(|h| h.members > 0);
        let (mut food, mut hay, mut houses) = (0.0f64, 0.0f64, 0.0f64);
        for h in live {
            food += f64::from(h.stock.food());
            hay += f64::from(h.stock[Good::Hay]);
            houses += 1.0;
        }
        m.push(("hane", houses));
        m.push(("kisi_basi_yiyecek_stok", food / n));
        m.push(("ot_stok", hay));
        let lv = &self.livestock;
        let mut heads = [0.0f64; 4];
        let mut cond = [0.0f64; 4];
        for a in &lv.animals {
            heads[a.species.idx()] += 1.0;
            cond[a.species.idx()] += f64::from(a.cond);
        }
        for (k, (h, c)) in [("koyun", "kond_koyun"), ("keci", "kond_keci"), ("sigir", "kond_sigir"), ("tavuk", "kond_tavuk")]
            .into_iter()
            .enumerate()
        {
            m.push((h, heads[k]));
            m.push((c, if heads[k] > 0.0 { cond[k] / heads[k] } else { f64::NAN }));
        }
        let _ = Species::Sheep;
        for (k, name) in ["endeks_koyun", "endeks_keci", "endeks_sigir", "endeks_tavuk"].into_iter().enumerate() {
            m.push((name, 1.0 + f64::from(lv.price_dev[k])));
        }
        m.push(("mera_ot", f64::from(lv.forage)));
        m.push(("mera_bozulma", f64::from(lv.degradation)));
        let s = &lv.stats;
        for (name, v) in [
            ("h_dogum", s.births),
            ("h_olum_yas", s.deaths_age),
            ("h_olum_aclik", s.deaths_hunger),
            ("h_olum_hastalik", s.deaths_disease),
            ("h_olum_kurt", s.deaths_wolf),
            ("h_olum_tilki", s.deaths_fox),
            ("h_olum_yavru", s.deaths_newborn),
            ("h_kesim", s.slaughtered),
            ("h_ic_satis", s.sold_internal),
            ("h_ihrac", s.exported),
            ("h_ithal", s.imported),
            ("h_calinan", s.stolen),
            ("h_haciz", s.seized),
            ("h_ceyiz", s.dowry),
        ] {
            m.push((name, v as f64));
        }
        m.push(("h_sut", s.milk));
        m.push(("h_yun", s.wool));
        m.push(("h_yumurta", s.eggs));
        m.push(("h_et", s.meat));
        for (k, name) in ["uretim_tahil", "uretim_un", "uretim_ekmek", "uretim_balik", "uretim_odun", "uretim_tas", "uretim_alet"]
            .into_iter()
            .enumerate()
        {
            m.push((name, self.economy.output[k]));
        }
        m
    }
}

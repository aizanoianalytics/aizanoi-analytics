//! Kervan tüccarı ve kervansaray dış ticaret yasası.
//!
//! İlkeler:
//! - Olay yok, yasa var: kervan takvime göre değil; kasabanın ihracat fazlası, kıt mal ihtiyacı,
//!   yol durumu, kervansaray, güvenlik ve mevsim/hava geçişine göre gelir.
//! - Kapalı devre para korunumu: `Sim.external_coins` dış dünya kasasıdır; ithalatta akçe
//!   kasabadan `external_coins`'e, ihracatta `external_coins`'ten kasabaya geçer.
//!   `iç + dış == başlangıç` bit-bit korunur.
//! - Salgın yasası tutarlılığı: kervan teması `Sim.outside_contact` yükünü artırır.

use super::*;
use crate::{
    economy::{Economy, Good, BASE},
    sim::spots::spot_hash,
};

const CARAVAN_ROUTES: [&str; 4] = [
    "doğu yolundan",
    "batı geçidinden",
    "kuzey yaylasından",
    "güney ovasından",
];

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct CaravanState {
    #[serde(default)]
    pub last_visit_day: u64,
    #[serde(default)]
    pub visits: u64,
    #[serde(default)]
    pub imports_cents: u64,
    #[serde(default)]
    pub exports_cents: u64,
}

/// Kervanın taşıma ve kâr payı: ithal mal dış fiyatın bu katına satılır.
const IMPORT_MARKUP: f32 = 1.25;
/// Kervan ihraç malını dış fiyatın bu oranına alır.
const EXPORT_DISCOUNT: f32 = 0.80;

fn join_turkish(items: &[&'static str]) -> String {
    match items.len() {
        0 => String::new(),
        1 => items[0].to_owned(),
        2 => format!("{} ve {}", items[0], items[1]),
        _ => {
            let head = items[..items.len() - 1].join(", ");
            format!("{head} ve {}", items[items.len() - 1])
        }
    }
}

impl Sim {
    /// Pazar sonrası kervan geliş ve dış ticaret yasası.
    pub(in crate::sim) fn step_caravan(&mut self) {
        if !self.laws.switches.caravan {
            return;
        }
        if self.day < 15 || self.day.saturating_sub(self.laws.caravan.last_visit_day) < 22 {
            return;
        }
        // Fırtına ve kar yolları kapatır.
        if matches!(self.weather, Weather::Storm | Weather::Snow) {
            return;
        }
        let pop = self.people.len();
        if pop < 20 {
            return;
        }
        let winter = self.season == 3;
        let season_pass = match self.season {
            0 => 1.00f32,
            1 => 1.20,
            2 => 1.15,
            _ => 0.28,
        };

        const IMPORT_GOODS: [Good; 7] = [
            Good::Salt,
            Good::Tool,
            Good::Grain,
            Good::Cloth,
            Good::Pottery,
            Good::Wood,
            Good::Stone,
        ];
        const EXPORT_GOODS: [Good; 8] = [
            Good::Wool,
            Good::Cloth,
            Good::Pottery,
            Good::CuredMeat,
            Good::Grain,
            Good::Wood,
            Good::Stone,
            Good::Tool,
        ];

        // 1. Kasabanın gerçek fazla ve kıtlık toplamını hesapla.
        let mut shortages = [0.0f32; 7];
        let mut surpluses = [0.0f32; 8];
        for h in &self.homes {
            if h.members == 0 {
                continue;
            }
            for (idx, &g) in IMPORT_GOODS.iter().enumerate() {
                let target = Economy::household_target(h, g, winter);
                let def = (target * 0.90 - h.stock[g]).max(0.0);
                shortages[idx] += def;
            }
            for (idx, &g) in EXPORT_GOODS.iter().enumerate() {
                let target = Economy::household_target(h, g, winter);
                let sur = (h.stock[g] - target * 1.25).max(0.0);
                surpluses[idx] += sur;
            }
        }
        let total_shortage: f32 = shortages.iter().sum();
        let total_surplus: f32 = surpluses.iter().sum::<f32>() + self.animals_for_sale_akce() * 0.25;
        if total_shortage < 2.0 && total_surplus < 2.0 {
            return;
        }

        // 2. Yol, kervansaray, güvenlik ve suç durumundan geliş olasılığı (yasa).
        let has_post = self.has_caravan_post();
        let road_access = 0.45 + 0.60 * self.laws.stats.road + if has_post { 0.45 } else { 0.0 };
        let mean_safety = self.people.iter().map(|p| p.needs.safety).sum::<f32>() / pop as f32;
        let crime_drag = (self.recent_year_crime() as f32 * 0.018).min(0.40);
        let security = (0.35
            + 0.70 * mean_safety
            + if self.has_wall() { 0.15 } else { 0.0 }
            - crime_drag)
            .clamp(0.18, 1.35);
        let trade_pull = ((total_shortage + total_surplus) / (pop as f32 * 0.95).max(20.0))
            .clamp(0.15, 2.0);
        let prob = (0.026 * trade_pull * road_access * security * season_pass).clamp(0.0, 0.24);

        let roll = ((spot_hash(self.seed, 0xCA4A, self.day, self.laws.caravan.visits) >> 11) as f32)
            / ((1u64 << 53) as f32);
        if roll >= prob {
            return;
        }

        self.execute_caravan_visit(winter, has_post, &IMPORT_GOODS, &shortages, &EXPORT_GOODS, &surpluses);
        self.craft_caravan_inputs(if has_post { 8 } else { 4 });
    }

    /// Kervan ziyaretini gerçekleştirir (testlerden doğrudan da çağrılabilir).
    pub(in crate::sim) fn execute_caravan_visit(
        &mut self,
        winter: bool,
        has_post: bool,
        import_goods: &[Good; 7],
        shortages: &[f32; 7],
        export_goods: &[Good; 8],
        surpluses: &[f32; 8],
    ) -> (u64, u64) {
        let reps = self.representatives(false);
        let cap_units = if has_post { 40.0f32 } else { 24.0f32 };
        // O7: Hume fiyat-akçe akışı + ithalat fiyat esnekliği:
        // dış akçe başlangıç (2000a) üstüne çıktıkça ithalat pahalanır ve hane talebi esnek biçimde daralır;
        // ihracat ve kervan hizmet gelirleri ise cazip hâle gelerek dış akçeyi 0,65x–1,45x bandında dengeler.
        let ext_ratio = (self.external_coins as f32 / 200_000.0).clamp(0.35, 2.50);
        let imp_cap = (cap_units / ext_ratio.powf(1.75)).clamp(2.0, cap_units * 1.45);
        let exp_cap = (cap_units * ext_ratio.powf(1.25)).clamp(8.0, cap_units * 2.40);
        let imp_price_mul = (1.00 * ext_ratio.powf(0.95)).clamp(0.65, 2.40);
        let exp_price_mul = (1.08 * ext_ratio.powf(0.85)).clamp(0.70, 2.30);
        // İthalatın fiyat esnekliği: fiyat yükseldikçe haneler ithal mal tüketimini esnek biçimde kısar.
        let imp_elasticity = (1.0 / imp_price_mul).powf(2.00).clamp(0.10, 1.55);
        let mut import_cents_done = 0u64;
        let mut export_cents_done = 0u64;
        let mut total_units = 0.0f32;
        let mut trades_done = 0u64;
        let mut imported_names: Vec<&'static str> = Vec::new();
        let mut exported_names: Vec<&'static str> = Vec::new();
        let mut traded_goods: Vec<Good> = Vec::new();

        // A) Kıt mal ithali: kervan satar, akçe hanelerden `external_coins`'e geçer.
        let mut imp_ranked: Vec<(Good, f32, f32)> = import_goods
            .iter()
            .enumerate()
            // Dış fiyat: dünya fiyatı (BASE) × Hume düzeyi × taşıma payı. Kasabada daha
            // ucuzsa ithal mal satılmaz.
            .filter(|&(k, g)| {
                shortages[k] > 0.5
                    && self.economy.price[*g as usize] > BASE[*g as usize] * imp_price_mul * IMPORT_MARKUP
            })
            .map(|(k, &g)| {
                let price_ratio = self.economy.price[g as usize] / BASE[g as usize];
                let urgency = shortages[k] * price_ratio * if g == Good::Salt { 1.15 } else { 1.0 };
                (g, shortages[k], urgency)
            })
            .collect();
        imp_ranked.sort_by(|a, b| b.2.total_cmp(&a.2).then((a.0 as u8).cmp(&(b.0 as u8))));

        let mut imp_rem = imp_cap;
        let n_homes = self.homes.len();
        let shift = self.day as usize % n_homes.max(1);
        for (g, _, _) in imp_ranked.into_iter().take(3) {
            if imp_rem <= 0.4 {
                break;
            }
            let unit_cents =
                ((BASE[g as usize] * imp_price_mul * IMPORT_MARKUP * 100.0).round() as u64).max(15);
            let mut sold_good = 0.0f32;
            for step in 0..n_homes {
                if imp_rem <= 0.4 {
                    break;
                }
                let h = (step + shift) % n_homes;
                let Some(rep) = reps[h] else { continue };
                let target = Economy::household_target(&self.homes[h], g, winter);
                let raw_deficit = (target - self.homes[h].stock[g]).max(0.0);
                // Fiyat esnekliği: pahalı ithalata karşı haneler daha az alır.
                let deficit = raw_deficit * imp_elasticity;
                if deficit <= 0.25 {
                    continue;
                }
                let keep_cash = 140 * self.homes[h].members as u64;
                let avail_h = self.homes[h].coins.saturating_sub(keep_cash);
                let avail_p = self.people[rep].coins.saturating_sub(240);
                let purse = avail_h + avail_p;
                if purse < unit_cents / 2 {
                    continue;
                }
                let qty = deficit
                    .min(imp_rem)
                    .min(purse as f32 / unit_cents as f32)
                    .min(5.0);
                if qty <= 0.25 {
                    continue;
                }
                let cost = ((qty * unit_cents as f32).round() as u64).clamp(1, purse);
                let from_h = avail_h.min(cost);
                let from_p = cost - from_h;
                self.homes[h].coins -= from_h;
                self.people[rep].coins -= from_p;
                self.external_coins += cost;
                self.homes[h].stock[g] += qty;
                imp_rem -= qty;
                sold_good += qty;
                total_units += qty;
                import_cents_done += cost;
                trades_done += 1;
            }
            if sold_good > 0.3 {
                imported_names.push(g.label());
                traded_goods.push(g);
            }
        }

        // B) Fazla mal ihracı: kervan alır, akçe `external_coins`'ten hanelere geçer.
        let mut exp_ranked: Vec<(Good, f32, f32)> = export_goods
            .iter()
            .enumerate()
            .filter(|&(k, g)| {
                surpluses[k] > 0.5
                    && !traded_goods.contains(g)
                    && self.economy.price[*g as usize] < BASE[*g as usize] * exp_price_mul * EXPORT_DISCOUNT
            })
            .map(|(k, &g)| {
                let price_ratio = BASE[g as usize] / self.economy.price[g as usize].max(0.1);
                let appeal = surpluses[k] * price_ratio;
                (g, surpluses[k], appeal)
            })
            .collect();
        exp_ranked.sort_by(|a, b| b.2.total_cmp(&a.2).then((a.0 as u8).cmp(&(b.0 as u8))));

        let mut exp_rem = exp_cap;
        for (g, _, _) in exp_ranked.into_iter().take(4) {
            if exp_rem <= 0.4 || self.external_coins < 20 {
                break;
            }
            let unit_cents =
                ((BASE[g as usize] * exp_price_mul * EXPORT_DISCOUNT * 100.0).round() as u64).max(15);
            let mut bought_good = 0.0f32;
            for step in 0..n_homes {
                if exp_rem <= 0.4 || self.external_coins < unit_cents / 2 {
                    break;
                }
                let h = (step + shift) % n_homes;
                let Some(rep) = reps[h] else { continue };
                let target = Economy::household_target(&self.homes[h], g, winter);
                let surplus = (self.homes[h].stock[g] - target * 1.02).max(0.0);
                if surplus <= 0.25 {
                    continue;
                }
                let qty = surplus
                    .min(exp_rem)
                    .min(self.external_coins as f32 / unit_cents as f32)
                    .min(10.0);
                if qty <= 0.25 {
                    continue;
                }
                let cost = ((qty * unit_cents as f32).round() as u64).clamp(1, self.external_coins);
                let taken = self.homes[h].stock.take(g, qty);
                if taken <= 0.01 {
                    continue;
                }
                self.external_coins -= cost;
                let to_rep = cost / 10;
                self.people[rep].coins += to_rep;
                self.homes[h].coins += cost - to_rep;
                self.homes[h].record_livelihood_income(self.day, cost);
                exp_rem -= taken;
                bought_good += taken;
                total_units += taken;
                export_cents_done += cost;
                trades_done += 1;
            }
            if bought_good > 0.3 {
                exported_names.push(g.label());
                traded_goods.push(g);
            }
        }

        // Canlı hayvan: satılık sürü kervana, alım istekleri kervandan.
        let (lv_imp, lv_exp) = self.caravan_livestock(exp_price_mul, imp_price_mul);
        import_cents_done += lv_imp;
        export_cents_done += lv_exp;

        if import_cents_done == 0 && export_cents_done == 0 {
            return (0, 0);
        }

        // C) O7: Kasabanın dışarıya hizmet satışı (kervansaray/han konaklama, yol/pazar resmi,
        // nalbant/demirci/marangoz onarımı ve bekçi kılavuzluğu).
        // Tam para korunumlu: `external_coins -> kasaba`, ödemeler dengesinde ihracat (hizmet) sayılır.
        let trade_volume = import_cents_done + export_cents_done;
        let infra_quality = 0.55
            + 0.45 * self.laws.stats.road
            + if has_post { 0.55 } else { 0.0 }
            + if self.has_wall() { 0.12 } else { 0.0 };
        let service_budget_raw = ((440.0 + (trade_volume as f32) * 0.36)
            * infra_quality
            * ext_ratio.powf(1.35))
            .round() as u64;
        // Dış kasa 0,65x (1300a) tabanının altına hizmetle inmez; dış akçe biriktikçe hizmet alımı büyür.
        let service_budget = service_budget_raw.min(self.external_coins.saturating_sub(130_000));
        if service_budget > 0 {
            self.external_coins -= service_budget;
            export_cents_done += service_budget;
            // 1) Kervansaray / pazar bacı (%45 meclis kasasına).
            let toll = service_budget * 45 / 100;
            self.laws.stats.treasury_cents += toll;
            let mut rem = service_budget - toll;
            // 2) Güvenlik kılavuzluğu (aktif bekçiler arasında pay).
            let guards = self.active_guard_indices();
            if !guards.is_empty() && rem > 0 {
                let gpool = (rem / 3).min(rem);
                let each = gpool / guards.len() as u64;
                if each > 0 {
                    for gi in guards {
                        self.people[gi].coins += each;
                        rem -= each;
                    }
                }
            }
            // 3) Araba/nalbant onarımı ve han erzak hizmeti (en yetkin demirci/marangoz/fırıncıya).
            let mut providers: Vec<usize> = self
                .people
                .iter()
                .enumerate()
                .filter(|(_, p)| {
                    p.age() >= 18.0
                        && !self.isolated(p)
                        && (matches!(p.job, Job::Smith | Job::Bake | Job::Wood)
                            || p.law.carpenter_skill > 0.30)
                })
                .map(|(i, _)| i)
                .collect();
            providers.sort_by(|&a, &b| {
                let sa = self.people[a].skills[Job::Smith as usize]
                    + self.people[a].law.carpenter_skill
                    + self.people[a].skills[Job::Bake as usize];
                let sb = self.people[b].skills[Job::Smith as usize]
                    + self.people[b].law.carpenter_skill
                    + self.people[b].skills[Job::Bake as usize];
                sb.total_cmp(&sa).then(self.people[a].id.cmp(&self.people[b].id))
            });
            providers.truncate(4);
            if !providers.is_empty() && rem > 0 {
                let each = rem / providers.len() as u64;
                for &pi in &providers {
                    self.people[pi].coins += each;
                    rem -= each;
                }
            }
            // Kalan kuruşlar hazineye (sıfır sızıntı garantisi).
            if rem > 0 {
                self.laws.stats.treasury_cents += rem;
            }
        }

        // Arbitraj: kervanla alınıp satılan malın yerel fiyatı kervanın fiyatına yaklaşır.
        for g in traded_goods {
            let idx = g as usize;
            let p = self.economy.price[idx];
            let ext = if exported_names.contains(&g.label()) && !imported_names.contains(&g.label()) {
                BASE[idx] * exp_price_mul * EXPORT_DISCOUNT
            } else {
                BASE[idx] * imp_price_mul * IMPORT_MARKUP
            };
            self.economy.price[idx] = p + 0.12 * (ext - p);
        }
        // Dış haberler pazardaki kasabalılara keyif/merak getirir.
        for rep in reps.into_iter().flatten() {
            let p = &mut self.people[rep];
            p.needs.fun = (p.needs.fun + 0.05).min(1.0);
            p.needs.meaning = (p.needs.meaning + 0.03).min(1.0);
            let pid = p.id;
            p.remember(self.day, pid, Interaction::Caravan, 0.0);
        }

        // Salgın yasası tutarlılığı: kervan dış dünya teması yükünü artırır.
        self.outside_contact += 1.8 + (total_units / 24.0).min(2.4);

        self.laws.caravan.visits += 1;
        self.laws.caravan.last_visit_day = self.day;
        self.laws.caravan.imports_cents += import_cents_done;
        self.laws.caravan.exports_cents += export_cents_done;
        self.laws.stats.caravan_visits = self.laws.caravan.visits;
        self.economy.trades += trades_done;

        // Kronik (genel yön adı — uydurma yer adı yok; ilk 3 ziyaret veya her 5 ziyarette 1).
        let visits = self.laws.caravan.visits;
        if visits <= 3 || visits % 5 == 0 {
            let route = CARAVAN_ROUTES
                [(spot_hash(self.seed, 0x70AD, self.day, visits) as usize) % CARAVAN_ROUTES.len()];
            let line = match (imported_names.is_empty(), exported_names.is_empty()) {
                (false, false) => format!(
                    "Kervan {route} geldi; {} getirdi, {} götürdü.",
                    join_turkish(&imported_names),
                    join_turkish(&exported_names)
                ),
                (false, true) => format!(
                    "Kervan {route} geldi; {} getirdi.",
                    join_turkish(&imported_names)
                ),
                (true, false) => format!(
                    "Kervan {route} geldi; {} götürdü.",
                    join_turkish(&exported_names)
                ),
                (true, true) => format!("Kervan {route} geldi."),
            };
            self.chronicle.record(self.day, line);
        }

        (import_cents_done, export_cents_done)
    }
}

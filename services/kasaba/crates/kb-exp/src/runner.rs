use crate::{
    config::Condition,
    metrics::{self, Snapshot},
};
use kb_core::{power::PowerMetrics, ChronicleEntry, Sim, DAYS_PER_YEAR};
use serde::{Deserialize, Serialize};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Completed,
    Extinct,
    MoneyViolation,
    Panic,
    NonDeterministic,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Endpoints {
    pub population: f64,
    pub household_gini: f64,
    pub mean_trust: f64,
    pub cheat_rate: Option<f64>,
    pub household_size: Option<f64>,
    pub literacy_pct: Option<f64>,
    pub agricultural_work_pct: Option<f64>,
    pub departures_pct: Option<f64>,
    pub crude_deaths_per_thousand: Option<f64>,
    #[serde(default)]
    pub life_expectancy_e0: Option<f64>,
    #[serde(default)]
    pub infant_mortality_q0: Option<f64>,
    #[serde(default)]
    pub child_mortality_4q1: Option<f64>,
    #[serde(default)]
    pub female_first_marriage_age: Option<f64>,
    #[serde(default)]
    pub total_fertility_rate: Option<f64>,
    #[serde(default)]
    pub craft_master_transmission_pct: Option<f64>,
    #[serde(default)]
    pub house_area_gini: Option<f64>,
    #[serde(default)]
    pub homicide_rate_per_100k: Option<f64>,
    #[serde(default)]
    pub max_outbreak_loss_pct: Option<f64>,
    // Faz M — Mülkiyet ölçütleri (SF15-SF17, SF19 ve tanılar)
    #[serde(default)]
    pub toprak_gini_ozel: Option<f64>,
    #[serde(default)]
    pub toprak_gini_tasarruf: Option<f64>,
    #[serde(default)]
    pub top10_tarla_payi: Option<f64>,
    #[serde(default)]
    pub ozel_tarla_payi: Option<f64>,
    #[serde(default)]
    pub konut_kiraci_orani: Option<f64>,
    #[serde(default)]
    pub tam_kiralik_isletme_orani: Option<f64>,
    #[serde(default)]
    pub miri_tasarruf_orani: Option<f64>,
    #[serde(default)]
    pub kira_gelir_p50: Option<f64>,
    #[serde(default)]
    pub tarla_kira_kurus_karo_p50: Option<f64>,
    #[serde(default)]
    pub yarici_isletme_orani: Option<f64>,
    #[serde(default)]
    pub yarici_alan_payi: Option<f64>,
    #[serde(default)]
    pub kayirma_orani: Option<f64>,
    #[serde(default)]
    pub kayirma_tespit_orani: Option<f64>,
    #[serde(default)]
    pub rant_egimi: Option<f64>,
    #[serde(default)]
    pub degerleme_rant_egimi: Option<f64>,
    #[serde(default)]
    pub ortak_hak_alan_payi: Option<f64>,
    #[serde(default)]
    pub baraka_n: Option<f64>,
    #[serde(default)]
    pub af_n: Option<f64>,
    // Faz 2 — Güç, himaye, kan davası ve aile itibarı ölçütleri
    #[serde(default)]
    pub harac_odeme_n: Option<f64>,
    #[serde(default)]
    pub harac_net_kurus: Option<f64>,
    #[serde(default)]
    pub harac_100hh_hafta: Option<f64>,
    #[serde(default)]
    pub harac_ceza_n: Option<f64>,
    #[serde(default)]
    pub ziyafet_n: Option<f64>,
    #[serde(default)]
    pub secim_himaye_donen_n: Option<f64>,
    #[serde(default)]
    pub hanedan_ust_pay: Option<f64>,
    #[serde(default)]
    pub servet_muhtar_ort_sira: Option<f64>,
    #[serde(default)]
    pub kan_davasi_acilan_n: Option<f64>,
    #[serde(default)]
    pub sulh_ve_af_n: Option<f64>,
    #[serde(default)]
    pub kavga_galip_net_kurus: Option<f64>,
    #[serde(default)]
    pub kurum_k: Option<f64>,
    // Faz 3 — Kültürel aktarım, norm ve ritüel ölçütleri + terk edilmiş mülk
    #[serde(default)]
    pub norm_yerlesik_n: Option<f64>,
    #[serde(default)]
    pub norm_dogus_n: Option<f64>,
    #[serde(default)]
    pub norm_cozus_n: Option<f64>,
    #[serde(default)]
    pub rituel_katilim_n: Option<f64>,
    #[serde(default)]
    pub bag_n: Option<f64>,
    #[serde(default)]
    pub bag_ici_pay: Option<f64>,
    #[serde(default)]
    pub mahlul_n: Option<f64>,
    #[serde(default)]
    pub bos_konut_hafta: Option<f64>,
    #[serde(default)]
    pub ogrenme_olayi_n: Option<f64>,
    #[serde(default)]
    pub akran_ceza_n: Option<f64>,
}

impl Endpoints {
    pub const PRIMARY: [&'static str; 5] =
        ["nufus", "hane_gini", "ort_guven", "hile_orani", "tukenis"];
    pub fn get(self, metric: &str) -> Option<f64> {
        match metric {
            "nufus" => Some(self.population),
            "hane_gini" => Some(self.household_gini),
            "ort_guven" => Some(self.mean_trust),
            "hile_orani" => self.cheat_rate,
            "hane_buyuklugu" => self.household_size,
            "okuryazarlik" => self.literacy_pct,
            "tarim_payi" => self.agricultural_work_pct,
            "goc_cikis" => self.departures_pct,
            "kaba_olum" => self.crude_deaths_per_thousand,
            "omur_e0" => self.life_expectancy_e0,
            "bebek_olum_q0" => self.infant_mortality_q0,
            "cocuk_olum_4q1" => self.child_mortality_4q1,
            "kadin_evlenme_yasi" => self.female_first_marriage_age,
            "dogurganlik_tfr" => self.total_fertility_rate,
            "usta_gecis_pct" => self.craft_master_transmission_pct,
            "ev_alani_gini" => self.house_area_gini,
            "cinayet_100k" => self.homicide_rate_per_100k,
            "agir_salgin_kayip_pct" => self.max_outbreak_loss_pct,
            "toprak_gini_ozel" => self.toprak_gini_ozel,
            "toprak_gini_tasarruf" => self.toprak_gini_tasarruf,
            "top10_tarla_payi" => self.top10_tarla_payi,
            "ozel_tarla_payi" => self.ozel_tarla_payi,
            "konut_kiraci_orani" => self.konut_kiraci_orani,
            "tam_kiralik_isletme_orani" => self.tam_kiralik_isletme_orani,
            "miri_tasarruf_orani" => self.miri_tasarruf_orani,
            "kira_gelir_p50" => self.kira_gelir_p50,
            "tarla_kira_kurus_karo_p50" => self.tarla_kira_kurus_karo_p50,
            "yarici_isletme_orani" => self.yarici_isletme_orani,
            "yarici_alan_payi" => self.yarici_alan_payi,
            "kayirma_orani" => self.kayirma_orani,
            "kayirma_tespit_orani" => self.kayirma_tespit_orani,
            "rant_egimi" => self.rant_egimi,
            "degerleme_rant_egimi" => self.degerleme_rant_egimi,
            "ortak_hak_alan_payi" => self.ortak_hak_alan_payi,
            "baraka_n" => self.baraka_n,
            "af_n" => self.af_n,
            "harac_odeme_n" => self.harac_odeme_n,
            "harac_net_kurus" => self.harac_net_kurus,
            "harac_100hh_hafta" => self.harac_100hh_hafta,
            "harac_ceza_n" => self.harac_ceza_n,
            "ziyafet_n" => self.ziyafet_n,
            "secim_himaye_donen_n" => self.secim_himaye_donen_n,
            "hanedan_ust_pay" => self.hanedan_ust_pay,
            "servet_muhtar_ort_sira" => self.servet_muhtar_ort_sira,
            "kan_davasi_acilan_n" => self.kan_davasi_acilan_n,
            "sulh_ve_af_n" => self.sulh_ve_af_n,
            "kavga_galip_net_kurus" => self.kavga_galip_net_kurus,
            "kurum_k" => self.kurum_k,
            "norm_yerlesik" => self.norm_yerlesik_n,
            "norm_dogus" => self.norm_dogus_n,
            "norm_cozus" => self.norm_cozus_n,
            "rituel_katilim" => self.rituel_katilim_n,
            "bag_n" => self.bag_n,
            "bag_ici_pay" => self.bag_ici_pay,
            "mahlul" => self.mahlul_n,
            "bos_konut_hafta" => self.bos_konut_hafta,
            "ogrenme" => self.ogrenme_olayi_n,
            "akran_ceza" => self.akran_ceza_n,
            _ => None,
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Run {
    pub metadata: crate::metadata::Metadata,
    pub condition: String,
    pub seed: u64,
    pub status: Status,
    pub years_observed: u32,
    pub extinction_day: Option<u64>,
    pub detail: Option<String>,
    pub determinism: Option<bool>,
    pub initial_money_cents: Option<u64>,
    pub money_violation: Option<u32>,
    pub endpoints: Option<Endpoints>,
    pub final_state: Option<Snapshot>,
    pub exposure_days: u64,
    pub homicides: u64,
    pub power: Option<PowerMetrics>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub process: Option<kb_core::DemographyProcess>,
    pub power_chronicle: Vec<ChronicleEntry>,
    pub craft_chronicle: Vec<ChronicleEntry>,
    pub ms_per_tick: Option<f64>,
    #[serde(skip)]
    pub csv: String,
}

impl Run {
    // Tükeniş, yalnız ufka ulaşan koşulara koşullanmayan ayrı bir sonuçtur.
    pub fn endpoint(&self, key: &str) -> Option<f64> {
        if key == "tukenis" {
            return match self.status {
                Status::Completed => Some(0.),
                Status::Extinct => Some(1.),
                _ => None,
            };
        }
        if self.status != Status::Completed {
            return None;
        }
        self.endpoints?.get(key)
    }
}

fn once(condition: &dyn Condition, name: &str, seed: u64, years: u32) -> (Run, Duration, u64) {
    let mut elapsed = Duration::ZERO;
    let mut ticks = 0;
    let mut r = Run {
        metadata: crate::metadata::Metadata::new(name, seed, years, condition.switches()),
        condition: name.into(),
        seed,
        years_observed: 0,
        status: Status::Completed,
        extinction_day: None,
        detail: None,
        determinism: None,
        initial_money_cents: None,
        money_violation: None,
        endpoints: None,
        final_state: None,
        exposure_days: 0,
        homicides: 0,
        power: None,
        process: None,
        power_chronicle: Vec::new(),
        craft_chronicle: Vec::new(),
        ms_per_tick: None,
        csv: String::new(),
    };
    let attempt = catch_unwind(AssertUnwindSafe(|| -> Result<(), String> {
        let mut sim = Sim::new(seed);
        condition.apply(&mut sim)?;
        let (mut prev, mut before) = (sim.stats(), sim.town_stats());
        let (first_events, first_stats) = (prev.events, before.clone());
        let initial = prev.money_cents;
        r.initial_money_cents = Some(initial);
        let mut chronicle_count = sim.chronicle_count();
        let mut previous_craft = sim.craft_metrics().clone();
        let mut header = String::new();
        'years: for year in 1..=years {
            for day in 1..=DAYS_PER_YEAR {
                r.exposure_days += sim.people().len() as u64;
                let start = Instant::now();
                sim.run_days(1);
                elapsed += start.elapsed();
                ticks = sim.tick();
                let money = sim.total_money_cents();
                if money != initial {
                    r.status = Status::MoneyViolation;
                    r.money_violation = Some(year);
                    r.detail = Some(format!(
                        "Yıl {year}, gün {day}: {initial} yerine {money} kuruş"
                    ));
                    break 'years;
                }
                let count = sim.chronicle_count();
                if count != chronicle_count {
                    r.power_chronicle.extend(
                        sim.chronicle_entries_tail((count - chronicle_count) as usize)
                            .into_iter()
                            .filter(|e| {
                                [
                                    "harac",
                                    "haraç",
                                    "koruma için",
                                    "seçmene sofra",
                                    "oy anlaşması",
                                    "davas",
                                    "sulh",
                                    "muhtar seçildi",
                                ]
                                .iter()
                                .any(|s| e.text.contains(s))
                            }),
                    );
                    chronicle_count = count;
                }
                if sim.people().is_empty() && r.extinction_day.is_none() {
                    r.extinction_day =
                        Some(u64::from(year - 1) * u64::from(DAYS_PER_YEAR) + u64::from(day));
                }
            }
            let (s, t) = (sim.stats(), sim.town_stats());
            let snap = Snapshot::new(&sim, &s, &t);
            let conserved = s.money_cents == initial;
            metrics::csv_with(
                &mut header,
                &mut r.csv,
                metrics::annual(
                    &s,
                    &prev,
                    &t,
                    &before,
                    &snap,
                    &previous_craft,
                    seed,
                    name,
                    conserved,
                    &r.metadata,
                ),
            );
            r.years_observed = year;
            let rate = |n, scale| {
                metrics::ratio(n, r.exposure_days).map(|x| x * f64::from(DAYS_PER_YEAR) * scale)
            };
            let dem = sim.demographic_metrics();
            let pm = sim.property_metrics();
            let pw = sim.power_metrics();
            let cm = sim.culture_metrics();
            r.endpoints = Some(Endpoints {
                population: s.population as f64,
                household_gini: snap.household_gini,
                mean_trust: snap.mean_trust,
                cheat_rate: metrics::ratio(t.cheats - first_stats.cheats, s.trades),
                household_size: metrics::ratio(s.population as u64, snap.occupied_homes as u64),
                literacy_pct: snap.literacy.map(|x| 100. * x),
                agricultural_work_pct: metrics::ratio(
                    t.job_work_days[0] - first_stats.job_work_days[0],
                    s.work_days,
                )
                .map(|x| 100. * x),
                departures_pct: rate(s.events.departures - first_events.departures, 100.),
                crude_deaths_per_thousand: rate(s.events.deaths - first_events.deaths, 1000.),
                life_expectancy_e0: dem.life_expectancy_e0,
                infant_mortality_q0: dem.infant_mortality_q0,
                child_mortality_4q1: dem.child_mortality_4q1,
                female_first_marriage_age: dem.female_first_marriage_age,
                total_fertility_rate: dem.total_fertility_rate,
                craft_master_transmission_pct: dem.craft_master_transmission_pct,
                house_area_gini: dem.house_area_gini,
                homicide_rate_per_100k: rate(dem.homicides, 100_000.),
                max_outbreak_loss_pct: dem.max_outbreak_loss_pct,
                toprak_gini_ozel: pm.toprak_gini_ozel,
                toprak_gini_tasarruf: pm.toprak_gini_tasarruf,
                top10_tarla_payi: pm.top10_tarla_payi,
                ozel_tarla_payi: Some(pm.ozel_tarla_payi),
                konut_kiraci_orani: pm.konut_kiraci_orani,
                tam_kiralik_isletme_orani: pm.tam_kiralik_isletme_orani_pct,
                miri_tasarruf_orani: pm.miri_tasarruf_orani,
                kira_gelir_p50: pm.kira_gelir_p50,
                tarla_kira_kurus_karo_p50: pm.tarla_kira_kurus_karo_p50,
                yarici_isletme_orani: pm.yarici_isletme_orani,
                yarici_alan_payi: pm.yarici_alan_payi,
                kayirma_orani: pm.kayirma_orani,
                kayirma_tespit_orani: pm.kayirma_tespit_orani,
                rant_egimi: pm.rant_egimi,
                degerleme_rant_egimi: pm.degerleme_rant_egimi,
                ortak_hak_alan_payi: Some(pm.ortak_hak_alan_payi_pct),
                baraka_n: Some(pm.baraka_n as f64),
                af_n: Some(pm.af_n as f64),
                harac_odeme_n: Some(pw.extortion_paid_n as f64),
                harac_net_kurus: Some(pw.extortion_net_cents as f64),
                harac_100hh_hafta: pw.extortion_per_100_hh_weeks,
                harac_ceza_n: Some(pw.extortion_sanctioned_n as f64),
                ziyafet_n: Some(pw.feasts_held_n as f64),
                secim_himaye_donen_n: Some(pw.elections_flipped_by_patronage_n as f64),
                hanedan_ust_pay: pw.dynasty_top_lineage_mayor_share,
                servet_muhtar_ort_sira: pw.wealth_mayor_mean_rank,
                kan_davasi_acilan_n: Some(pw.feuds_opened_n as f64),
                sulh_ve_af_n: Some((pw.feuds_closed_sulh_n + pw.feuds_closed_pardon_n) as f64),
                kavga_galip_net_kurus: Some(pw.fight_winners_net_after_fines_cents as f64),
                kurum_k: Some(pw.mean_k_index),
                norm_yerlesik_n: Some(cm.norm_established_n as f64),
                norm_dogus_n: Some(cm.norm_births as f64),
                norm_cozus_n: Some(cm.norm_collapses as f64),
                rituel_katilim_n: Some(cm.ritual_attendance as f64),
                bag_n: Some(cm.ties_n as f64),
                bag_ici_pay: cm.tie_intra_share,
                mahlul_n: Some(cm.mahlul_n as f64),
                bos_konut_hafta: Some(cm.vacant_house_weeks_total as f64),
                ogrenme_olayi_n: Some(cm.learning_events as f64),
                akran_ceza_n: Some(cm.peer_sanctions as f64),
            });
            r.homicides = dem.homicides;
            r.power = Some(pw);
            r.process = Some(sim.demography_process());
            previous_craft = snap.craft.clone();
            r.final_state = Some(snap);
            if !conserved {
                r.status = Status::MoneyViolation;
                r.money_violation = Some(year);
                r.detail = Some(format!(
                    "Yıl {year}: {initial} yerine {} kuruş",
                    s.money_cents
                ));
                break;
            }
            if r.extinction_day.is_some() {
                r.status = Status::Extinct;
                break;
            }
            (prev, before) = (s, t);
        }
        r.craft_chronicle = sim.craft_notices().to_vec();
        Ok(())
    }));
    match attempt {
        Ok(Ok(())) => {}
        Ok(Err(e)) => {
            r.status = Status::Panic;
            r.detail = Some(e);
        }
        Err(e) => {
            r.status = Status::Panic;
            r.detail = Some(
                e.downcast_ref::<String>()
                    .cloned()
                    .or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string()))
                    .unwrap_or_else(|| "Bilinmeyen panic".into()),
            );
        }
    }
    (r, elapsed, ticks)
}

pub fn run(condition: &dyn Condition, name: &str, seed: u64, years: u32, verify: bool) -> Run {
    let (mut first, elapsed, ticks) = once(condition, name, seed, years);
    if verify && first.status != Status::Panic {
        let (second, _, _) = once(condition, name, seed, years);
        let same = first.csv == second.csv
            && matches!(
                (serde_json::to_vec(&first), serde_json::to_vec(&second)),
                (Ok(a), Ok(b)) if a == b
            );
        first.determinism = Some(same);
        if !same {
            first.detail = Some(format!(
                "İki koşu farklı (ilk: {:?}, ikinci: {:?}); ilk CSV saklandı",
                first.status, second.status
            ));
            first.status = Status::NonDeterministic;
        }
    }
    first.ms_per_tick = (ticks > 0).then(|| elapsed.as_secs_f64() * 1000. / ticks as f64);
    first
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Bots;

    #[test]
    fn deterministic_annual_csv_and_money() {
        let r = run(&Bots(vec![]), "kontrol", 1, 2, true);
        assert_eq!(r.status, Status::Completed);
        assert_eq!(r.determinism, Some(true));
        assert_eq!(r.years_observed, 2);
        let mut lines = r.csv.lines();
        let keys: Vec<_> = lines.next().unwrap().split(',').collect();
        let idx = keys.iter().position(|k| *k == "para_korundu").unwrap();
        for (i, line) in lines.enumerate() {
            let cells: Vec<_> = line.split(',').collect();
            assert_eq!(cells.len(), keys.len());
            assert_eq!(cells[2].parse::<usize>().unwrap(), i + 1);
            assert_eq!(cells[idx], "true");
            let get = |k: &str| cells[keys.iter().position(|x| *x == k).expect("v2 column")];
            assert_eq!(get("sema_surumu"), "2");
            assert_eq!(get("profil"), "Yalın");
            assert_eq!(get("ekmek_fiyati"), get("ekmek_fiyati_ic"));
            assert_eq!(get("ekmek_fiyati_akce").parse::<f32>().unwrap(), get("ekmek_fiyati_ic").parse::<f32>().unwrap() * kb_core::PRICE_TO_AKCE);
            assert_eq!(kb_core::kurus_to_akce(100), 10.);
            assert!(!get("kosu_id").is_empty());
        }
        assert_eq!(metrics::quote("a,\"b"), "\"a,\"\"b\"");
    }

    struct Fails;
    impl Condition for Fails {
        fn apply(&self, _: &mut Sim) -> Result<(), String> {
            panic!("sentinel")
        }
    }
    #[test]
    fn panic_is_per_seed() {
        let r = run(&Fails, "broken", 7, 2, true);
        assert_eq!(r.status, Status::Panic);
        assert_eq!(r.detail.as_deref(), Some("sentinel"));
        assert_eq!(r.endpoint("nufus"), None);
    }

    #[test]
    fn mismatching_repeat_is_not_inferred() {
        use std::sync::atomic::{AtomicU64, Ordering};
        struct Impure(AtomicU64);
        impl Condition for Impure {
            fn apply(&self, sim: &mut Sim) -> Result<(), String> {
                let seed = self.0.fetch_add(1, Ordering::Relaxed);
                *sim = Sim::new(seed);
                Ok(())
            }
        }
        let r = run(&Impure(AtomicU64::new(1)), "impure", 1, 1, true);
        assert_eq!(r.status, Status::NonDeterministic);
        assert_eq!(r.determinism, Some(false));
        assert_eq!(r.endpoint("nufus"), None);
        assert_eq!(r.csv.lines().count(), 2);
    }
}

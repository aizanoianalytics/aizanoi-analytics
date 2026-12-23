//! Faz M — 8 tohum × 150 yıl paralel ölçüm, karşılaştırma ve kendiliğinden mülkiyet öyküsü toplayıcısı.
use kb_core::{InheritanceNorm, LawSwitches, Sim, DAYS_PER_YEAR, TICKS_PER_DAY};
use std::time::Instant;

fn run_one(seed: u64, years: u32, switches: LawSwitches, collect_stories: bool) -> (String, Vec<String>, f64) {
    let total_ticks = u64::from(years) * u64::from(DAYS_PER_YEAR) * u64::from(TICKS_PER_DAY);
    let mut sim = Sim::new_with_switches(seed, switches);
    let money0 = sim.stats().money_cents;
    let t0 = Instant::now();
    let mut stories: Vec<String> = Vec::new();
    let mut seen_count = 0u64;

    for _y in 0..years {
        sim.run_days(DAYS_PER_YEAR);
        if collect_stories && stories.len() < 45 {
            let total_c = sim.chronicle_count();
            let added = (total_c - seen_count) as usize;
            seen_count = total_c;
            if added > 0 {
                for e in sim.chronicle_entries_tail(added.min(256)) {
                    let t = &e.text;
                    let is_prop = t.contains("satışa çıkardı")
                        || t.contains("satın aldı")
                        || t.contains("kayırma")
                        || t.contains("askıya aldı")
                        || t.contains("tahliye")
                        || t.contains("baraka")
                        || t.contains("af tahsis")
                        || t.contains("tapusunu tescil")
                        || t.contains("tam bir eve")
                        || t.contains("ipotek")
                        || t.contains("haciz")
                        || t.contains("yarıcılık")
                        || t.contains("misafir olarak")
                        || t.contains("açıkta kaldı")
                        || t.contains("protesto");
                    if is_prop && stories.len() < 45 {
                        let reason = e
                            .reason
                            .as_deref()
                            .map(|r| format!(" [Neden: {r}]"))
                            .unwrap_or_default();
                        stories.push(format!("  - {}{reason}", e.text));
                    }
                }
            }
        }
    }
    let ms_per_tick = t0.elapsed().as_secs_f64() * 1000.0 / total_ticks as f64;
    let s = sim.stats();
    let pm = sim.property_metrics();
    let dem = sim.demographic_metrics();
    sim.verify_property_invariants()
        .unwrap_or_else(|e| panic!("SICIL DEGISMEZ IHLALI seed={seed}: {e}"));
    assert_eq!(s.money_cents, money0, "PARA KORUNUMU IHLALI seed={seed}");

    let ps = &sim.property_registry().stats;
    let line = format!(
        "S{seed}: pop={:3} e0={:.1} tfr={:.2} cdr={:.1} | ozel_tarla={:.2} gini_oz={:?} gini_ts={:?} | konut_kir={:?} tam_kir={:?} yarici={:?} gund={:4} | kamu_sat={:2} ozel_sat={:3} kayirma={:2}(tesp={:?},ask={}) | ipot={:2} haciz={:2} tahl={:2} miras=({},{},{}) | baraka={:2}(kur={},af={},yik={},ev={}) acikta={} mis={} | rant={:?}(n={},deg={:?}) ortak={:.1}% | {:.5}ms/tik",
        s.population,
        dem.life_expectancy_e0.unwrap_or(0.0),
        dem.total_fertility_rate.unwrap_or(0.0),
        dem.crude_death_rate_per_1000.unwrap_or(0.0),
        pm.ozel_tarla_payi,
        pm.toprak_gini_ozel.map(|v| (v * 1000.0).round() / 1000.0),
        pm.toprak_gini_tasarruf.map(|v| (v * 1000.0).round() / 1000.0),
        pm.konut_kiraci_orani.map(|v| (v * 1000.0).round() / 1000.0),
        pm.tam_kiralik_isletme_orani_pct.map(|v| (v * 10.0).round() / 10.0),
        pm.yarici_isletme_orani.map(|v| (v * 1000.0).round() / 1000.0),
        pm.gundelikci_vardiya_n,
        pm.kamu_satis_n,
        pm.ozel_satis_n,
        pm.kayirma_n,
        pm.kayirma_tespit_orani.map(|v| (v * 100.0).round() / 100.0),
        ps.favoritism_suspended,
        pm.ipotek_n,
        pm.haciz_n,
        pm.tahliye_n,
        ps.inheritance_splits,
        ps.inheritance_coowned,
        ps.inheritance_single_heir,
        pm.baraka_n,
        ps.shacks_built,
        pm.af_n,
        pm.yikim_n,
        pm.baraka_eve_donusum_n,
        pm.acikta_hane_n,
        pm.misafir_hane_n,
        pm.rant_egimi.map(|v| (v * 10000.0).round() / 10000.0),
        pm.rant_ornek_n,
        pm.degerleme_rant_egimi.map(|v| (v * 10000.0).round() / 10000.0),
        pm.ortak_hak_alan_payi_pct,
        ms_per_tick,
    );
    (line, stories, ms_per_tick)
}

fn run_arm(label: &str, seeds: &[u64], years: u32, switches: LawSwitches, collect_stories: bool) {
    println!("\n=== KOL: {label} ({} tohum x {years} yil) ===", seeds.len());
    let results: Vec<(u64, String, Vec<String>, f64)> = std::thread::scope(|s| {
        let handles: Vec<_> = seeds
            .iter()
            .map(|&seed| {
                s.spawn(move || {
                    let (line, st, ms) = run_one(seed, years, switches, collect_stories);
                    (seed, line, st, ms)
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    let mut sum_ms = 0.0;
    for (seed, line, stories, ms) in results {
        println!("{line}");
        sum_ms += ms;
        if collect_stories && !stories.is_empty() && seed <= 103 {
            println!("  [Öykü kayıtları S{seed}]:");
            for l in stories.iter().take(20) {
                println!("{l}");
            }
        }
    }
    println!("Ortalama hız: {:.5} ms/tik", sum_ms / seeds.len() as f64);
}

fn main() {
    let seeds = [101, 102, 103, 104, 105, 106, 107, 108];

    let mut miri = LawSwitches::default();
    miri.property_privatization = false;
    run_arm("miri_kontrol (ozellestirme kapali)", &seeds, 150, miri, false);

    run_arm("tam_faz_m (esit miras)", &seeds, 150, LawSwitches::default(), true);

    let mut single = LawSwitches::default();
    single.inheritance_norm = InheritanceNorm::SingleHeir;
    run_arm("tam_faz_m (tek varis)", &seeds[..4], 150, single, false);
}

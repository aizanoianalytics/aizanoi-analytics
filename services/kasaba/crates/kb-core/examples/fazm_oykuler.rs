//! Faz M — Kendiliğinden mülkiyet öyküleri (kronik + nedensellik izi) ve tek-iş-parçacıklı hız ölçümü.
use kb_core::{LawSwitches, Sim, DAYS_PER_YEAR, TICKS_PER_DAY};
use std::time::Instant;

fn harvest_seed(seed: u64, years: u32) -> (f64, Vec<(u64, String, Option<String>)>) {
    let total_ticks = u64::from(years) * u64::from(DAYS_PER_YEAR) * u64::from(TICKS_PER_DAY);
    let mut sim = Sim::new_with_switches(seed, LawSwitches::default());
    let mut seen = 0u64;
    let mut all: Vec<(u64, String, Option<String>)> = Vec::new();
    let t0 = Instant::now();
    for _ in 0..years {
        sim.run_days(DAYS_PER_YEAR);
        let total = sim.chronicle_count();
        let added = (total - seen) as usize;
        seen = total;
        if added > 0 {
            for e in sim.chronicle_entries_tail(added.min(512)) {
                all.push((e.day, e.text.clone(), e.reason.clone()));
            }
        }
    }
    let ms_per_tick = t0.elapsed().as_secs_f64() * 1000.0 / total_ticks as f64;
    (ms_per_tick, all)
}

fn show_matches(title: &str, entries: &[(u64, String, Option<String>)], pred: impl Fn(&str) -> bool, max_n: usize) {
    println!("\n--- {title} ---");
    let mut shown = 0usize;
    for (i, (day, text, _reason)) in entries.iter().enumerate() {
        if pred(text) {
            let start = i.saturating_sub(2);
            let end = (i + 3).min(entries.len());
            println!("  [Pencere gün {day}]:");
            for (d, t, r) in &entries[start..end] {
                let r_str = r.as_deref().map(|x| format!(" [Neden: {x}]")).unwrap_or_default();
                println!("    g={d:4}: {t}{r_str}");
            }
            shown += 1;
            if shown >= max_n {
                break;
            }
        }
    }
}

fn main() {
    // 1. Temiz tek-iş-parçacıklı hız ölçümü (150 yıl, tohum 101).
    let (ms_single, entries_101) = harvest_seed(101, 150);
    println!("TEK IS PARCACIKLI HIZ (S101, 150 yil): {ms_single:.5} ms/tik (butce < 0.05000 ms/tik)");

    // 2. Ek tohumlardan paralel öykü toplama.
    let others: Vec<(u64, Vec<(u64, String, Option<String>)>)> = std::thread::scope(|s| {
        [102u64, 103, 105, 108]
            .into_iter()
            .map(|seed| s.spawn(move || (seed, harvest_seed(seed, 150).1)))
            .collect::<Vec<_>>()
            .into_iter()
            .map(|h| h.join().unwrap())
            .collect()
    });

    show_matches("S101 KAYIRMA BELGELEME + PROTESTO/TEPKI", &entries_101, |t| t.contains("usulsüz kayırma belgeledi"), 2);
    show_matches("S101 KATIP ASKIYA ALMA -> ACIK ARTIRMA", &entries_101, |t| t.contains("askıya aldı"), 2);
    show_matches("S101 IPOTEK + HACIZ", &entries_101, |t| t.contains("açık haciz satışına çıkarıldı") || t.contains("açık haciz satışıyla"), 3);
    show_matches("S101 BARAKA -> TAM EV DONUSUMU", &entries_101, |t| t.contains("tam bir eve dönüştürdü"), 3);
    show_matches("S101 BARAKA AF BELGESI", &entries_101, |t| t.contains("af tahsis belgesi"), 2);
    show_matches("S101 BARAKA YIKIMI", &entries_101, |t| t.contains("barakası yıkıldı"), 2);
    show_matches("S101 AKRABA MISAFIRLIGI / ACIKTA", &entries_101, |t| t.contains("misafir olarak sığındı") || t.contains("açıkta kaldı"), 3);
    show_matches("S101 YARICILIK / SABIT TARLA KIRASI", &entries_101, |t| t.contains("yarıcılık") || t.contains("sabit tarla kirası"), 3);

    for (seed, entries) in &others {
        show_matches(&format!("S{seed} KAYIRMA + PROTESTO"), entries, |t| t.contains("usulsüz kayırma belgeledi") || t.contains("protesto"), 2);
        show_matches(&format!("S{seed} BARAKA YIKIM / EV DONUSUMU"), entries, |t| t.contains("barakası yıkıldı") || t.contains("tapusunu tescil"), 2);
        show_matches(&format!("S{seed} TAHLIYE + MISAFIR"), entries, |t| t.contains("tahliye edildi") || t.contains("misafir olarak sığındı"), 2);
        show_matches(&format!("S{seed} IPOTEK + HACIZ"), entries, |t| t.contains("açık haciz"), 2);
    }
}

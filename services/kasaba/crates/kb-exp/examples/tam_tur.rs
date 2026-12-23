//! Tam tur dökümü: tam kasaba yasalarıyla bir tohumu N yıl koşturur ve
//! inceleme için yazar: yıllık göstergeler (yillik.tsv), tüm kronik
//! (kronik.tsv), yıl yıl hikâyeler + son vuruşlarının "Neden?" zinciri
//! (hikayeler.txt) ve ölüm nedenleri (olumler.tsv).
//! cargo run -p kb-exp --release --example tam_tur -- [tohum] [yıl] [klasör]
use kb_core::{LawSwitches, Sim, DAYS_PER_YEAR};
use std::collections::BTreeSet;
use std::fmt::Write as _;
use std::fs;

fn main() {
    let mut args = std::env::args().skip(1);
    let seed: u64 = args.next().and_then(|s| s.parse().ok()).unwrap_or(7);
    let years: u32 = args.next().and_then(|s| s.parse().ok()).unwrap_or(150);
    let dir = args.next().unwrap_or_else(|| "tam_tur".to_owned());
    fs::create_dir_all(&dir).expect("klasör");
    let mut sim = Sim::new(seed);
    sim.set_law_switches(LawSwitches::town());
    let money0 = sim.total_money_cents();

    let mut yearly = String::from(
        "yil\tnufus\tdogum\tolum\tgelen\tgiden\tgini\ttoplam_gini\tguven\tort_servet\torman\tbalik\tekmek\tkis_aclik\tmuhtar\tvergi\tceza\tsecim\tmuhtar_degisim\tzimmet\thile\thirsizlik\tbarisma\tkusme\tsalgin_olum\tkasa\n",
    );
    let mut prices = String::new();
    let mut metric = String::new();
    let mut prev_pay = [0u64; 7];
    let mut prev_days = [0u64; 7];
    let mut chron = String::from("gun\tyil\tmetin\tkisiler\tgerekce\n");
    let mut stories = String::new();
    let mut seen_stories: BTreeSet<(String, u64)> = BTreeSet::new();
    let mut last_count = sim.chronicle_count();
    let t0 = std::time::Instant::now();
    for y in 0..years {
        for _ in 0..DAYS_PER_YEAR {
            sim.run_days(1);
            let count = sim.chronicle_count();
            let new = (count - last_count) as usize;
            last_count = count;
            for e in sim.chronicle_entries_tail(new.min(256)) {
                let _ = writeln!(
                    chron,
                    "{}\t{}\t{}\t{}\t{}",
                    e.day + 1,
                    e.day / u64::from(DAYS_PER_YEAR) + 1,
                    e.text,
                    e.actors.iter().map(|a| a.to_string()).collect::<Vec<_>>().join(","),
                    e.reason.unwrap_or_default()
                );
            }
        }
        let st = sim.stats();
        let ts = sim.town_stats();
        let audit = sim.inequality_audit();
        let _ = writeln!(
            yearly,
            "{}\t{}\t{}\t{}\t{}\t{}\t{:.3}\t{:.3}\t{:.3}\t{:.2}\t{:.3}\t{:.3}\t{:.2}\t{:.3}\t{}\t{:.2}\t{:.2}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
            y + 1,
            st.population,
            st.events.births,
            st.events.deaths,
            st.events.arrivals,
            st.events.departures,
            st.gini,
            audit.total_wealth_gini,
            st.mean_trust,
            st.mean_wealth * f64::from(kb_core::PRICE_TO_AKCE),
            st.forest,
            st.fish,
            st.bread_price * kb_core::PRICE_TO_AKCE,
            st.winter_hunger,
            ts.mayor.clone().unwrap_or_default(),
            ts.tax_rate,
            ts.penalty,
            ts.elections,
            ts.mayor_changes,
            ts.embezzlements,
            ts.cheats,
            ts.thefts,
            ts.reconciliations,
            ts.estrangements,
            ts.disease_deaths,
            ts.treasury_cents
        );
        // Fiyatlar (yıl sonu) ve meslek başına bu yılın günlük ortalama ücreti.
        const GOODS: [&str; 16] = [
            "tahil", "un", "ekmek", "balik", "odun", "tas", "alet", "sut", "yun", "et", "kumas", "comlek",
            "pastirma", "tuz", "yumurta", "ot",
        ];
        const JOBS: [&str; 7] = ["ucret_ciftci", "ucret_oduncu", "ucret_balikci", "ucret_tasci", "ucret_degirmenci", "ucret_firinci", "ucret_demirci"];
        if prices.is_empty() {
            let mut head = String::from("yil");
            for g in GOODS.iter().take(ts.prices.len()) {
                let _ = write!(head, "\t{g}");
            }
            for j in JOBS {
                let _ = write!(head, "\t{j}");
            }
            let _ = writeln!(prices, "{head}\tort_ucret\tgundelik_carpan\tiscilik_gun_ucreti");
        }
        let _ = write!(prices, "{}", y + 1);
        for p in &ts.prices {
            let _ = write!(prices, "\t{:.3}", p * kb_core::PRICE_TO_AKCE);
        }
        for j in 0..7 {
            let (pay, days) = (ts.job_pay_cents[j] - prev_pay[j], ts.job_work_days[j] - prev_days[j]);
            let avg = if days > 0 { pay as f64 / days as f64 / kb_core::KURUS_PER_AKCE as f64 } else { f64::NAN };
            let _ = write!(prices, "\t{avg:.3}");
        }
        prev_pay = ts.job_pay_cents;
        prev_days = ts.job_work_days;
        let _ = writeln!(
            prices,
            "\t{:.3}\t{:.3}\t{:.2}",
            ts.mean_wage * kb_core::PRICE_TO_AKCE,
            ts.wage_multiplier,
            (42.0 * ts.wage_multiplier).round() / kb_core::KURUS_PER_AKCE as f32
        );
        let ms = sim.metrics();
        if metric.is_empty() {
            let _ = writeln!(metric, "yil	{}", ms.iter().map(|(k, _)| *k).collect::<Vec<_>>().join("	"));
        }
        let _ = writeln!(metric, "{}	{}", y + 1, ms.iter().map(|(_, v)| format!("{v:.4}")).collect::<Vec<_>>().join("	"));
        // Bu yılın hikâyeleri ve son vuruşlarının nedenleri.
        let since = u64::from(y) * u64::from(DAYS_PER_YEAR);
        let mut header = false;
        for s in sim.stories(since) {
            // Yükseliş başlığı mülk sayısıyla değişir; kişi başı bir kez yazılır.
            let key = if matches!(s.kind, kb_core::story::StoryKind::Rise | kb_core::story::StoryKind::Usurer) {
                (format!("rise:{:?}", s.heroes), 0)
            } else {
                (s.title.clone(), s.first_day)
            };
            if !seen_stories.insert(key) {
                continue;
            }
            if !header {
                let _ = writeln!(stories, "\n######## {}. yıl (nüfus {})", y + 1, st.population);
                header = true;
            }
            let _ = writeln!(stories, "\n[{}] {}", s.kind.label(), s.title);
            for b in &s.beats {
                let _ = writeln!(stories, "    {:>5}. gün  {}", b.day + 1, b.text);
            }
            if let Some(b) = s.beats.last() {
                let why = sim.explain(b.day, &b.text);
                for w in why.iter().skip(1) {
                    let _ = writeln!(stories, "      {}{}", "  ".repeat(w.depth as usize), w.text);
                }
            }
        }
        if sim.people().is_empty() {
            let _ = writeln!(stories, "\n!!! Kasaba {}. yılda boşaldı.", y + 1);
            break;
        }
    }
    let mut deaths = String::from("gun\tyil\tad\tneden\n");
    for b in sim.burials() {
        let _ = writeln!(
            deaths,
            "{}\t{}\t{}\t{}",
            b.day + 1,
            b.day / u64::from(DAYS_PER_YEAR) + 1,
            b.name,
            b.cause
        );
    }
    fs::write(format!("{dir}/yillik.tsv"), yearly).unwrap();
    fs::write(format!("{dir}/fiyat.tsv"), prices).unwrap();
    fs::write(format!("{dir}/metrik.tsv"), metric).unwrap();
    fs::write(format!("{dir}/kronik.tsv"), chron).unwrap();
    fs::write(format!("{dir}/hikayeler.txt"), stories).unwrap();
    fs::write(format!("{dir}/olumler.tsv"), deaths).unwrap();
    println!(
        "tohum {seed}, {years} yıl: nüfus {}, para {} → {} (korunum {}), {:.1} sn",
        sim.people().len(),
        money0,
        sim.total_money_cents(),
        if money0 == sim.total_money_cents() { "tamam" } else { "BOZUK" },
        t0.elapsed().as_secs_f64()
    );
}

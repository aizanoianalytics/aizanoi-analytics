mod anomaly;
mod config;
mod facts;
mod inference;
mod metrics;
mod metadata;
mod teshis;
mod runner;

use config::Experiment;
use rayon::prelude::*;
use runner::{Endpoints, Run, Status};
use serde::Serialize;
use std::{fmt::Write as _, fs, path::Path, process::ExitCode};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const HELP: &str = "kb-exp run <deney.toml|deney.json>\nkb-exp check-olgular [ozet.json]\nkb-exp anomali <deney.toml|deney.json>\nkb-exp teshis <deney.toml|deney.json>";

#[derive(Serialize)]
struct Summary<'a> {
    schema_version: u32,
    experiment: &'a Experiment,
    runs: &'a [Run],
    comparisons: &'a [inference::Comparison],
}

fn fmt(x: Option<f64>) -> String {
    x.map_or_else(|| "—".into(), |x| format!("{x:.5}"))
}

fn report(exp: &Experiment, runs: &[Run], comparisons: &[inference::Comparison]) -> String {
    let mut md = format!("# {}\n\n{} tohum × {} koşul × {} yıl.\n\n| Koşul | Tamamlanan | Tükenen | Teknik hata | Özdeş tekrar | Son nüfus (ortanca) | Hane Gini (ortanca) | Hile oranı (ortanca) |\n|---|---:|---:|---:|---:|---:|---:|---:|\n", exp.name, exp.seeds.len(), exp.conditions.len(), exp.years);
    for condition in &exp.conditions {
        let group: Vec<_> = runs
            .iter()
            .filter(|r| r.condition == condition.name)
            .collect();
        let completed = group
            .iter()
            .filter(|r| r.status == Status::Completed)
            .count();
        let extinct = group.iter().filter(|r| r.status == Status::Extinct).count();
        let same = group.iter().filter(|r| r.determinism == Some(true)).count();
        let median = |metric| {
            fmt(inference::median(
                group.iter().filter_map(|r| r.endpoint(metric)).collect(),
            ))
        };
        let repeat = if exp.verify_determinism {
            format!("{same}/{}", group.len())
        } else {
            "—".into()
        };
        writeln!(
            md,
            "| {} | {completed} | {extinct} | {} | {repeat} | {} | {} | {} |",
            condition.name,
            group.len() - completed - extinct,
            median("nufus"),
            median("hane_gini"),
            median("hile_orani")
        )
        .unwrap();
    }
    md.push_str("\nŞema 2: eski ekmek_fiyati ve ort_servet iç birimdir; akçe için *_akce okuyun.\n");
    for r in runs {
        writeln!(md, "- {} / {}: {} (`{}`)", r.condition, r.seed, r.metadata.profile, r.metadata.run_id).unwrap();
    }
    md.push_str("\n## Eşleştirilmiş fark: koşul − kontrol\n\nTükeniş dışındaki ölçütler iki koşuda da tamamlanan eşler içindir. —: ölçüm yok.\n\n| Koşul | Kontrol | Ölçüt | n | Eksik/Tükenen | Ortanca fark | Bootstrap %95 | W+ | p | Holm p | Cliff δ (marjinal) | Eşli K/K/E | Eşli etki |\n|---|---|---|---:|---|---:|---|---:|---:|---:|---:|---|---:|\n");
    for c in comparisons {
        let ci = c
            .bootstrap95
            .map_or_else(|| "—".into(), |[a, b]| format!("[{a:.5}, {b:.5}]"));
        writeln!(
            md,
            "| {} | {} | {} | {} | {}/{} | {} | {ci} | {} | {} | {} | {} | {} | {} |",
            c.condition,
            c.control,
            c.metric,
            c.differences_by_seed.len(),
            c.missing_pairs,
            c.extinct_pairs,
            fmt(c.median_difference),
            fmt(c.wilcoxon.as_ref().map(|w| w.w_plus)),
            fmt(c.wilcoxon.as_ref().map(|w| w.p)),
            fmt(c.holm_p),
            fmt(c.cliffs_delta),
            format!("{}/{}/{}", c.paired_wins, c.paired_losses, c.paired_ties),
            fmt(c.paired_effect)
        )
        .unwrap();
    }
    md.push_str("\n## Tükenen veya hatalı koşular\n\n");
    let mut failures = runs
        .iter()
        .filter(|r| r.status != Status::Completed)
        .peekable();
    if failures.peek().is_none() {
        md.push_str("Yok.\n");
    }
    for r in failures {
        writeln!(
            md,
            "- {} / {}: {:?}; {} yıl; tükeniş günü: {}; {}",
            r.condition,
            r.seed,
            r.status,
            r.years_observed,
            r.extinction_day
                .map_or_else(|| "—".into(), |d| d.to_string()),
            r.detail.as_deref().unwrap_or("—")
        )
        .unwrap();
    }
    md
}

fn experiment(path: &Path) -> Result<bool> {
    let exp = Experiment::read(path)?;
    let base = path.parent().unwrap_or(Path::new("."));
    let conditions: Vec<_> = exp
        .conditions
        .iter()
        .map(|c| c.load(base))
        .collect::<std::result::Result<_, _>>()?;
    let jobs: Vec<_> = (0..conditions.len())
        .flat_map(|c| exp.seeds.iter().map(move |&seed| (c, seed)))
        .collect();
    let out = Path::new("deney_sonuclari").join(&exp.name);
    fs::create_dir_all("deney_sonuclari")?;
    // Eski yıllık dosyaların yeni deneye karışmasını ya da üzerine yazılmasını önle.
    fs::create_dir(&out).map_err(|e| {
        format!(
            "{}: {e} (yeniden koşmak için farklı deney adı kullanın)",
            out.display()
        )
    })?;
    let runs: Vec<_> = jobs
        .into_par_iter()
        .map(|(i, seed)| {
            let r = runner::run(
                &conditions[i],
                &exp.conditions[i].name,
                seed,
                exp.years,
                exp.verify_determinism,
            );
            eprintln!("{} / {}: {:?}", r.condition, r.seed, r.status);
            r
        })
        .collect();
    let mut comparisons = Vec::new();
    let width = exp.seeds.len();
    for arm in runs[width..].chunks_exact(width) {
        for metric in Endpoints::PRIMARY {
            let mut pairs = Vec::new();
            let mut missing_pairs = 0;
            let mut extinct_pairs = 0;
            for (a, b) in arm.iter().zip(&runs[..width]) {
                match (a.endpoint(metric), b.endpoint(metric)) {
                    (Some(x), Some(y)) => pairs.push((a.seed, x, y)),
                    _ if !matches!(a.status, Status::Completed | Status::Extinct)
                        || !matches!(b.status, Status::Completed | Status::Extinct) =>
                    {
                        missing_pairs += 1
                    }
                    _ if a.status == Status::Extinct || b.status == Status::Extinct => {
                        extinct_pairs += 1
                    }
                    _ => missing_pairs += 1,
                }
            }
            comparisons.push(inference::compare_counts(
                &arm[0].condition,
                &runs[0].condition,
                metric,
                &pairs,
                missing_pairs,
                extinct_pairs,
            ));
        }
    }
    let mut p: Vec<_> = comparisons
        .iter()
        .enumerate()
        .filter_map(|(i, c)| Some((i, c.wilcoxon.as_ref()?.p)))
        .collect();
    for (i, value) in inference::holm(&mut p) {
        comparisons[i].holm_p = Some(value);
    }
    for r in &runs {
        if !r.csv.is_empty() {
            fs::write(out.join(format!("{}-{}.csv", r.condition, r.seed)), &r.csv)?;
        }
    }
    let summary = Summary {
        schema_version: metadata::SCHEMA,
        experiment: &exp,
        runs: &runs,
        comparisons: &comparisons,
    };
    fs::write(out.join("ozet.json"), serde_json::to_vec_pretty(&summary)?)?;
    fs::write(out.join("rapor.md"), report(&exp, &runs, &comparisons))?;
    println!("Sonuç: {}", out.display());
    Ok(runs
        .iter()
        .all(|r| matches!(r.status, Status::Completed | Status::Extinct)))
}

fn cli() -> Result<bool> {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    match (args.first().and_then(|s| s.to_str()), args.len()) {
        (Some("run"), 2) => experiment(Path::new(&args[1])),
        (Some("anomali"), 2) => anomaly::experiment(Path::new(&args[1])),
        (Some("teshis"), 2) => teshis::experiment(Path::new(&args[1])),
        (Some("check-olgular"), 1 | 2) => {
            let path = args
                .get(1)
                .map(Path::new)
                .unwrap_or_else(|| Path::new("deney_sonuclari/ornek_terbiye/ozet.json"));
            let text = facts::check(path)?;
            fs::write(path.with_file_name("olgular.md"), &text)?;
            print!("{text}");
            Ok(true)
        }
        (Some("--help" | "-h"), 1) => {
            println!("{HELP}");
            Ok(true)
        }
        _ => Err(HELP.into()),
    }
}

fn main() -> ExitCode {
    match cli() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

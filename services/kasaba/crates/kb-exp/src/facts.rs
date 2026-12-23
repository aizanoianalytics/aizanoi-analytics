use crate::{
    inference::median,
    runner::{Endpoints, Status},
};
use serde::Deserialize;
use std::{fmt::Write as _, fs, path::Path};

#[derive(Deserialize)]
struct Input {
    schema_version: u32,
    runs: Vec<Observation>,
}
#[derive(Deserialize)]
struct Observation {
    condition: String,
    status: Status,
    endpoints: Option<Endpoints>,
}

// Başvurulan aralık ve metrik eşlemesi belgedeki tablodan okunur; çift kopya yok.
const CATALOG: &str = include_str!("../../../docs/STILIZE_OLGULAR.md");

fn color(values: &[f64], lo: f64, hi: f64, proxy: bool) -> (&'static str, Option<f64>) {
    let Some(mid) = median(values.to_vec()) else {
        return ("ölçülmüyor", None);
    };
    let inside = |v| (lo..=hi).contains(&v);
    let status = if inside(mid) && values.iter().all(|&x| inside(x)) && !proxy {
        "yeşil"
    } else if inside(mid) || values.iter().any(|&x| inside(x)) {
        "sarı"
    } else {
        "kırmızı"
    };
    (status, Some(mid))
}

fn render(data: Input) -> Result<String, Box<dyn std::error::Error>> {
    if !matches!(data.schema_version, 1 | 2) || data.runs.is_empty() {
        return Err("Desteklenmeyen veya boş deney özeti".into());
    }
    let mut groups = std::collections::BTreeMap::<&str, Vec<Endpoints>>::new();
    for r in &data.runs {
        let group = groups.entry(&r.condition).or_default();
        if r.status == Status::Completed {
            group.push(r.endpoints.ok_or("Tamamlanan koşuda ölçüm eksik")?);
        }
    }
    let mut text = String::from("# Stilize olgular — tarama\n\nYalnız tamamlanan koşular; vekil ölçüm yeşil olamaz.\n\n| Koşul | Ölçüt | Tarihsel referans | n | Ortanca | Durum |\n|---|---|---|---:|---:|---|\n");
    for (name, runs) in groups {
        for line in CATALOG.lines().filter(|line| line.starts_with("| SF")) {
            let fields: Vec<_> = line.split('|').skip(1).map(str::trim).collect();
            if fields.len() != 8 {
                return Err(format!("Geçersiz katalog satırı: {line}").into());
            }
            let [id, label, reference, _, _, _, machine, _] = fields[..] else {
                unreachable!()
            };
            let (n, status, mid) = if machine == "—" {
                (0, "ölçülmüyor", None)
            } else {
                let parts: Vec<_> = machine.split_whitespace().collect();
                let [key, lo, hi, kind] = parts[..] else {
                    return Err(format!("Geçersiz katalog eşlemesi: {id}").into());
                };
                let values: Vec<_> = runs.iter().filter_map(|x| x.get(key)).collect();
                if kind == "bilgi" {
                    let mid = median(values.clone());
                    let st = if mid.is_some() { "gözlem" } else { "ölçülmüyor" };
                    (values.len(), st, mid)
                } else {
                    let lo: f64 = lo.parse()?;
                    let hi: f64 = hi.parse()?;
                    if !lo.is_finite()
                        || !hi.is_finite()
                        || lo > hi
                        || !matches!(kind, "dogrudan" | "vekil")
                    {
                        return Err(format!("Geçersiz katalog aralığı: {id}").into());
                    }
                    let (status, mid) = color(&values, lo, hi, kind == "vekil");
                    (values.len(), status, mid)
                }
            };
            let mid = mid.map_or_else(|| "—".into(), |x| format!("{x:.3}"));
            writeln!(
                text,
                "| {name} | {label} | {reference} | {n} | {mid} | {status} |"
            )?;
        }
    }
    Ok(text)
}

pub fn check(path: &Path) -> Result<String, Box<dyn std::error::Error>> {
    render(serde_json::from_slice(&fs::read(path)?)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn traffic_lights_and_catalog() {
        assert_eq!(color(&[1., 2.], 1., 2., false).0, "yeşil");
        assert_eq!(color(&[1., 2.], 1., 2., true).0, "sarı");
        assert_eq!(color(&[1., 4.], 1., 2., false).0, "sarı");
        assert_eq!(color(&[0., 0.5], 1., 2., false).0, "kırmızı");
        assert_eq!(color(&[], 1., 2., false).0, "ölçülmüyor");
        let out = render(Input {
            schema_version: 1,
            runs: vec![Observation {
                condition: "x".into(),
                status: Status::Extinct,
                endpoints: None,
            }],
        })
        .unwrap();
        // Faz M ölçütleri (SF15-SF17, SF19) henüz ölçülmediğinden en az 4 satır "ölçülmüyor" kalır.
        assert!(out.matches("ölçülmüyor").count() >= 4);
    }
}

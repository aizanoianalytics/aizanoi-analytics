//! Tohum-102 nüfus ve stok teşhis raporu (iş 21/22).
//!
//! Nüfus kimliği (başlangıç + doğum + giriş − ölüm − çıkış = bitiş) gün gün
//! denetlenir; yaş grubu, ölüm nedeni, mevsim, hane gıda ve ısınması günlük
//! örneklenir; göç gerekçeleri kronikten aynen alınır. Stokta mal bazında
//! üretim ve yıl sonu sayımı (toplam + kişi başı) raporlanır. Tüketim, işleme,
//! bozulma ve çıkış kalemleri çekirdekte sayaçlanmadığından ayrışmaz; sayım
//! farkı net değişim olarak verilir. Kalori ile ürün adedi karıştırılmaz.
//! Üretim 14 malda (`Stats`); yıl sonu sayımı 16 maldadır (yumurta, ot/saman dahil).

use crate::config::{Condition, Experiment};
use kb_core::{economy::Good, Sim, DAYS_PER_YEAR, TICKS_PER_DAY};
use rayon::prelude::*;
use std::{
    collections::BTreeMap,
    fmt::Write as _,
    fs,
    panic::{catch_unwind, AssertUnwindSafe},
    path::Path,
};

/// Günlük örnekleme dakikası (anomali kartıyla aynı an).
const TESHIS_MINUTE: u32 = 1110;
const MEVSIM: [&str; 4] = ["Bahar", "Yaz", "Sonbahar", "Kış"];
/// `DemographyProcess::deaths_by_cause` sıra açıklaması (çekirdek yorumu).
const OLUM_NEDEN: [&str; 8] = [
    "hastalık",
    "açlık",
    "soğuk",
    "sağlık-yıpranma",
    "bebeklik/çocukluk",
    "yaşlılık-yıpranma",
    "anne",
    "kavga",
];
/// `Stats::{output, ext_output}` kapsadığı 14 mal (yumurta ile ot/saman yok).
const URETIM: [Good; 14] = [
    Good::Grain,
    Good::Flour,
    Good::Bread,
    Good::Fish,
    Good::Wood,
    Good::Stone,
    Good::Tool,
    Good::Milk,
    Good::Wool,
    Good::Meat,
    Good::Cloth,
    Good::Pottery,
    Good::CuredMeat,
    Good::Salt,
];
/// Yıl sonu sayımı: 16 mal (yumurta ve ot/saman dahil).
const MALLAR: [Good; 16] = [
    Good::Grain,
    Good::Flour,
    Good::Bread,
    Good::Fish,
    Good::Wood,
    Good::Stone,
    Good::Tool,
    Good::Milk,
    Good::Wool,
    Good::Meat,
    Good::Cloth,
    Good::Pottery,
    Good::CuredMeat,
    Good::Salt,
    Good::Egg,
    Good::Hay,
];

fn tick_minute(sim: &Sim) -> u32 {
    (sim.tick() % u64::from(TICKS_PER_DAY)) as u32
}

fn yas_grubu(gun_yas: u32) -> usize {
    let yas = f64::from(gun_yas) / f64::from(DAYS_PER_YEAR);
    if yas < 15.0 {
        0
    } else if yas < 29.0 {
        1
    } else if yas < 65.0 {
        2
    } else {
        3
    }
}

pub struct Gun {
    pub gun: u64,
    pub mevsim: &'static str,
    pub nufus: usize,
    pub gruplar: [usize; 4],
    pub dogum: u64,
    pub olum: u64,
    pub giris: u64,
    pub cikis: u64,
    pub isinma: f64,
    pub hane_gida: f64,
    pub tik: u64,
    pub gomuler: Vec<(String, u64)>,
}

pub struct Yil {
    pub yil: u32,
    pub nufus: usize,
    pub uretim: [f64; 14],
    pub sayim: [f64; 16],
    pub tik: u64,
    pub ithalat: u64,
    pub ihracat: u64,
    pub denge: i64,
    pub hayvan: f32,
    pub olum_neden: [u64; 8],
    pub canli_dogum: u64,
}

pub struct Goc {
    pub gun: u64,
    pub yazi: String,
    pub neden: Option<String>,
}

pub struct Teshis {
    pub condition: String,
    pub profil: String,
    pub seed: u64,
    pub run_id: String,
    pub build_id: String,
    pub status: String,
    pub detail: Option<String>,
    pub baslangic: usize,
    pub gunler: Vec<Gun>,
    pub yillar: Vec<Yil>,
    pub gocler: Vec<Goc>,
    pub kimlik_bozuk: Vec<u64>,
}

fn goc_mu(yazi: &str) -> bool {
    ["göç", "Göç", "ayrıldı", "sürgün", "terk"].iter().any(|k| yazi.contains(k))
}

pub fn run_teshis(condition: &dyn Condition, name: &str, seed: u64, years: u32) -> Teshis {
    let meta = crate::metadata::Metadata::new(name, seed, years, condition.switches());
    let mut out = Teshis {
        condition: name.into(),
        profil: meta.profile.into(),
        seed,
        run_id: meta.run_id,
        build_id: meta.build_id.into(),
        status: "tamam".into(),
        detail: None,
        baslangic: 0,
        gunler: Vec::new(),
        yillar: Vec::new(),
        gocler: Vec::new(),
        kimlik_bozuk: Vec::new(),
    };
    let attempt = catch_unwind(AssertUnwindSafe(|| -> Result<(), String> {
        let mut sim = Sim::new(seed);
        condition.apply(&mut sim)?;
        let (mut prev, first_town) = (sim.stats(), sim.town_stats());
        let _ = first_town;
        out.baslangic = prev.population;
        let mut prev_pop = prev.population;
        let mut last_burials = 0usize;
        let mut last_chronicle = 0u64;
        let mut stok_once = prev.output;
        let mut stok_once_ext = prev.ext_output;
        for _ in 1..=years {
            for _ in 1..=DAYS_PER_YEAR {
                let mut steps = 0u64;
                let max_steps = u64::from(TICKS_PER_DAY) + 2;
                while tick_minute(&sim) != TESHIS_MINUTE && steps < max_steps {
                    sim.step();
                    steps += 1;
                }
                let s = sim.stats();
                let day = sim.day();
                let (dogum, olum, giris, cikis) = (
                    s.events.births - prev.events.births,
                    s.events.deaths - prev.events.deaths,
                    s.events.arrivals - prev.events.arrivals,
                    s.events.departures - prev.events.departures,
                );
                if prev_pop + (dogum + giris) as usize != s.population + (olum + cikis) as usize {
                    out.kimlik_bozuk.push(day);
                }
                prev_pop = s.population;
                let mut gruplar = [0; 4];
                let mut isinma = 0.0;
                for p in sim.people() {
                    gruplar[yas_grubu(p.age_days)] += 1;
                    isinma += f64::from(p.needs.warmth);
                }
                let n = sim.people().len().max(1) as f64;
                let mut gida = 0.0;
                let mut hane_n = 0u64;
                let mut gorulen = std::collections::BTreeSet::new();
                for p in sim.people() {
                    if gorulen.insert(p.home) {
                        hane_n += 1;
                        if let Some(d) = sim.person_detail(p.id) {
                            gida += f64::from(d.household_stock.food());
                        }
                    }
                }
                let mut neden: BTreeMap<String, u64> = BTreeMap::new();
                for b in &sim.burials()[last_burials..] {
                    *neden.entry(b.cause.clone()).or_insert(0) += 1;
                }
                last_burials = sim.burials().len();
                out.gunler.push(Gun {
                    gun: day,
                    mevsim: MEVSIM[((day % u64::from(DAYS_PER_YEAR))
                        / u64::from(kb_core::DAYS_PER_SEASON))
                        as usize],
                    nufus: s.population,
                    gruplar,
                    dogum,
                    olum,
                    giris,
                    cikis,
                    isinma: isinma / n,
                    hane_gida: if hane_n > 0 {
                        gida / hane_n as f64
                    } else {
                        0.0
                    },
                    tik: sim.tick(),
                    gomuler: neden.into_iter().collect(),
                });
                let count = sim.chronicle_count();
                if count != last_chronicle {
                    for e in sim.chronicle_entries_tail((count - last_chronicle) as usize) {
                        if goc_mu(&e.text) {
                            out.gocler.push(Goc {
                                gun: e.day,
                                yazi: e.text.clone(),
                                neden: e.reason.clone(),
                            });
                        }
                    }
                    last_chronicle = count;
                }
                let mut esteps = 0u64;
                while tick_minute(&sim) != 0 && esteps < max_steps {
                    sim.step();
                    esteps += 1;
                }
                prev = s;
                if sim.people().is_empty() {
                    out.status = "tukendi".into();
                    break;
                }
            }
            if out.status == "tukendi" {
                break;
            }
            let (s, t) = (sim.stats(), sim.town_stats());
            let yil = s.year as u32;
            let mut sayim = [0.0; 16];
            let mut gorulen = std::collections::BTreeSet::new();
            for p in sim.people() {
                for (i, g) in MALLAR.iter().enumerate() {
                    sayim[i] += f64::from(p.inventory[*g]);
                }
                if gorulen.insert(p.home) {
                    if let Some(d) = sim.person_detail(p.id) {
                        for (i, g) in MALLAR.iter().enumerate() {
                            sayim[i] += f64::from(d.household_stock[*g]);
                        }
                    }
                }
            }
            let dp = sim.demography_process();
            let mut uretim = [0.0; 14];
            for (i, v) in uretim.iter_mut().enumerate() {
                let (yeni, eski) = if i < 7 {
                    (s.output[i], stok_once[i])
                } else {
                    (s.ext_output[i - 7], stok_once_ext[i - 7])
                };
                *v = yeni - eski;
            }
            stok_once = s.output;
            stok_once_ext = s.ext_output;
            out.yillar.push(Yil {
                yil,
                nufus: s.population,
                uretim,
                sayim,
                tik: sim.tick(),
                ithalat: t.trade_imports_cents,
                ihracat: t.trade_exports_cents,
                denge: t.trade_balance_cents,
                hayvan: t.livestock,
                olum_neden: dp.deaths_by_cause,
                canli_dogum: dp.live_births,
            });
        }
        Ok(())
    }));
    match attempt {
        Ok(Ok(())) => {}
        Ok(Err(e)) => {
            out.status = "hata".into();
            out.detail = Some(e);
        }
        Err(e) => {
            out.status = "hata".into();
            out.detail = Some(
                e.downcast_ref::<String>()
                    .cloned()
                    .or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string()))
                    .unwrap_or_else(|| "Bilinmeyen panic".into()),
            );
        }
    }
    out
}

fn esc(v: &str) -> String {
    crate::metrics::quote(v)
}

fn meta_tail(t: &Teshis, tik: u64) -> String {
    format!(
        "{},{},{},{}",
        tik,
        crate::metadata::SCHEMA,
        esc(&t.profil),
        esc(&t.build_id)
    )
}

fn gunluk_csv(t: &Teshis) -> String {
    let mut out = String::from(
        "kosul,kosu_id,tohum,gun,mevsim,nufus,cocuk,genc,yetiskin,yasli,dogum,olum,giris,cikis,isinma_ort,hane_gida_ort,gomu_nedenleri,tik,sema_surumu,profil,derleme_id\n",
    );
    for g in &t.gunler {
        let gomu = g
            .gomuler
            .iter()
            .map(|(k, n)| format!("{k}×{n}"))
            .collect::<Vec<_>>()
            .join("; ");
        let _ = writeln!(
            out,
            "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{:.3},{:.2},{},{}",
            esc(&t.condition),
            esc(&t.run_id),
            t.seed,
            g.gun,
            g.mevsim,
            g.nufus,
            g.gruplar[0],
            g.gruplar[1],
            g.gruplar[2],
            g.gruplar[3],
            g.dogum,
            g.olum,
            g.giris,
            g.cikis,
            g.isinma,
            g.hane_gida,
            esc(&gomu),
            meta_tail(t, g.tik)
        );
    }
    out
}

fn yillik_csv(t: &Teshis) -> String {
    let mut head = String::from("kosul,kosu_id,tohum,yil,nufus");
    for g in URETIM {
        head.push_str(&format!(",uretim_{}", g.label().replace(' ', "_")));
    }
    for g in MALLAR {
        head.push_str(&format!(",sayim_{}", g.label().replace(' ', "_")));
    }
    head.push_str(",stok_toplam,stok_kisi_basi,ithalat_kurus,ihracat_kurus,ticaret_denge_kurus,hayvan,canli_dogum");
    for n in OLUM_NEDEN {
        head.push_str(&format!(",olum_{}", n.replace('/', "_")));
    }
    head.push_str(",tik,sema_surumu,profil,derleme_id\n");
    let mut out = head;
    for y in &t.yillar {
        let _ = write!(
            out,
            "{},{},{},{},{}",
            esc(&t.condition),
            esc(&t.run_id),
            t.seed,
            y.yil,
            y.nufus
        );
        for v in y.uretim {
            let _ = write!(out, ",{v:.2}");
        }
        for v in y.sayim {
            let _ = write!(out, ",{v:.2}");
        }
        let toplam: f64 = y.sayim.iter().sum();
        let kisi = if y.nufus > 0 {
            toplam / y.nufus as f64
        } else {
            0.0
        };
        let _ = writeln!(
            out,
            ",{toplam:.8},{kisi:.8},{},{},{},{},{},{},{}",
            y.ithalat,
            y.ihracat,
            y.denge,
            y.hayvan,
            y.canli_dogum,
            y.olum_neden
                .iter()
                .map(|x| x.to_string())
                .collect::<Vec<_>>()
                .join(","),
            meta_tail(t, y.tik)
        );
    }
    out
}

fn report(exp: &Experiment, runs: &[Teshis]) -> String {
    let mut md = format!(
        "# Teşhis: {}\n\n{} tohum × {} koşul × {} yıl. Günlük örnek 1110. dakikada; yıllık sayım yıl sonu 00:00 sınırında.\n",
        exp.name,
        exp.seeds.len(),
        exp.conditions.len(),
        exp.years
    );
    for t in runs {
        let _ = writeln!(
            md,
            "\n## {} / {} — {} (`{}`, `{}`)\n\nDurum: {}. Başlangıç nüfusu: {}. Kimlik bozulan gün: {}. {} günlük, {} yıllık.",
            t.condition,
            t.seed,
            t.profil,
            t.run_id,
            t.build_id,
            t.status,
            t.baslangic,
            if t.kimlik_bozuk.is_empty() {
                "yok".into()
            } else {
                format!("{} gün: {:?}", t.kimlik_bozuk.len(), t.kimlik_bozuk)
            },
            t.gunler.len(),
            t.yillar.len()
        );
        md.push_str("\nBaşlangıç + doğum + giriş − ölüm − çıkış = bitiş her gün denetlendi.\n");
        md.push_str("\n### Yaş grupları (yıllık)\n\n| Yıl | Nüfus | 0–14 | 15–28 | 29–64 | 65+ |\n|---:|---:|---:|---:|---:|---:|\n");
        for g in t.gunler.iter().filter(|g| (g.gun + 1) % u64::from(DAYS_PER_YEAR) == 0) {
            let _ = writeln!(
                md,
                "| {} | {} | {} | {} | {} | {} |",
                g.gun / u64::from(DAYS_PER_YEAR) + 1,
                g.nufus,
                g.gruplar[0],
                g.gruplar[1],
                g.gruplar[2],
                g.gruplar[3]
            );
        }
        md.push_str("\n### Ölüm nedenleri (kümülatif sayaç)\n\n| Yıl | Canlı doğum | ");
        for n in OLUM_NEDEN {
            let _ = write!(md, "{n} | ");
        }
        md.push_str("\n|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n");
        for y in &t.yillar {
            let _ = write!(md, "| {} | {} | ", y.yil, y.canli_dogum);
            for v in y.olum_neden {
                let _ = write!(md, "{v} | ");
            }
            md.push_str("\n");
        }
        md.push_str("\n### Göç gerekçeleri (kronik, aynen)\n\n");
        if t.gocler.is_empty() {
            md.push_str("Kayıt yok.\n");
        }
        for g in t.gocler.iter().take(60) {
            let _ = writeln!(
                md,
                "- gün {}: {} ({})",
                g.gun,
                g.yazi,
                g.neden.as_deref().unwrap_or("gerekçe yok")
            );
        }
        if t.gocler.len() > 60 {
            let _ = writeln!(md, "…artı {} kayıt.", t.gocler.len() - 60);
        }
        md.push_str("\n### Stok: üretim ve yıl sonu sayımı (ürün adedi; toplam)\n\n");
        md.push_str("| Yıl | Nüfus | ");
        for g in URETIM {
            let _ = write!(md, "üretim {} | sayım {} | ", g.label(), g.label());
        }
        for g in &MALLAR[14..] {
            let _ = write!(md, "sayım {} | ", g.label());
        }
        md.push_str("\n|---:|---:|");
        for _ in 0..(14 * 2 + 2) {
            md.push_str("---:|");
        }
        md.push('\n');
        for y in &t.yillar {
            let _ = write!(md, "| {} | {} | ", y.yil, y.nufus);
            for i in 0..14 {
                let _ = write!(md, "{:.1} | {:.1} | ", y.uretim[i], y.sayim[i]);
            }
            for i in 14..16 {
                let _ = write!(md, "{:.1} | ", y.sayim[i]);
            }
            md.push_str("\n");
        }
        md.push_str("\n### Stok: kişi başı sayım (ürün adedi)\n\n| Yıl | ");
        for g in MALLAR {
            let _ = write!(md, "{} | ", g.label());
        }
        md.push_str("\n|---:|");
        for _ in MALLAR {
            md.push_str("---:|");
        }
        md.push('\n');
        for y in &t.yillar {
            let _ = write!(md, "| {} | ", y.yil);
            for v in y.sayim {
                let _ = write!(
                    md,
                    "{:.2} | ",
                    if y.nufus > 0 { v / y.nufus as f64 } else { 0.0 }
                );
            }
            md.push_str("\n");
        }
        let _ = writeln!(
            md,
            "\nDış ticaret (kümülatif kuruş): ithalat {}, ihracat {}, denge {}; hayvan {:.1}.",
            t.yillar.last().map_or(0, |y| y.ithalat),
            t.yillar.last().map_or(0, |y| y.ihracat),
            t.yillar.last().map_or(0, |y| y.denge),
            t.yillar.last().map_or(0.0, |y| y.hayvan)
        );
    }
    md.push_str("\n## Sınırlar\n\n- Üretim yalnız 14 malda ölçülür (`Stats` yumurta ile ot/samanı taşımaz); yıl sonu sayımı 16 maldır. Tüketim, işleme, bozulma ve çıkış kalemleri çekirdekte sayaçlanmadığından ayrışmaz; sayım farkı net değişimdir.\n- Ölüm nedeni iki kaynaktan gelir: günlük gömü kayıtları (`gömü_nedenleri`) ve kümülatif süreç sayaçları (tablo). İkisi farklı kesitlerdir.\n- Kalori ile ürün adedi karıştırılmadı; tablo ürün adedidir. Isınma ihtiyacı 0–1, hane gıdası kiler yiyecek birimidir.\n");
    md
}

pub fn experiment(path: &Path) -> Result<bool, Box<dyn std::error::Error>> {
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
    let out_dir = Path::new("deney_sonuclari").join(&exp.name);
    fs::create_dir_all("deney_sonuclari")?;
    fs::create_dir(&out_dir).map_err(|e| {
        format!(
            "{}: {e} (yeniden koşmak için farklı deney adı kullanın)",
            out_dir.display()
        )
    })?;
    let runs: Vec<_> = jobs
        .into_par_iter()
        .map(|(i, seed)| {
            let r = run_teshis(&conditions[i], &exp.conditions[i].name, seed, exp.years);
            eprintln!("teshis {} / {}: {}", r.condition, r.seed, r.status);
            r
        })
        .collect();
    fs::write(out_dir.join("teshis.md"), report(&exp, &runs))?;
    let mut gunluk = String::new();
    let mut yillik = String::new();
    for (i, t) in runs.iter().enumerate() {
        let g = gunluk_csv(t);
        let y = yillik_csv(t);
        if i == 0 {
            gunluk.push_str(&g);
            yillik.push_str(&y);
        } else {
            let g_tail = g.lines().skip(1).collect::<Vec<_>>().join("\n");
            if !g_tail.is_empty() {
                gunluk.push_str(&g_tail);
                gunluk.push('\n');
            }
            let y_tail = y.lines().skip(1).collect::<Vec<_>>().join("\n");
            if !y_tail.is_empty() {
                yillik.push_str(&y_tail);
                yillik.push('\n');
            }
        }
    }
    fs::write(out_dir.join("teshis_gunluk.csv"), gunluk)?;
    fs::write(out_dir.join("teshis_yillik.csv"), yillik)?;
    println!("Sonuç: {}", out_dir.display());
    Ok(runs.iter().all(|r| r.status != "hata"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::ConditionSpec;

    fn kisa() -> Teshis {
        let spec = ConditionSpec {
            name: "yalin".into(),
            bots: vec![],
            switches: None,
        };
        run_teshis(&spec.load(Path::new(".")).unwrap(), "yalin", 102, 1)
    }

    #[test]
    fn teshis_kimligi_ve_semasi() {
        let t = kisa();
        assert_eq!(t.status, "tamam");
        assert!(t.kimlik_bozuk.is_empty());
        assert_eq!(t.gunler.len(), DAYS_PER_YEAR as usize);
        assert_eq!(t.yillar.len(), 1);
        assert!(t.baslangic > 0);
        let g = gunluk_csv(&t);
        assert!(g.starts_with("kosul,kosu_id,tohum,gun,mevsim,nufus,"));
        let y = yillik_csv(&t);
        assert!(y.contains("uretim_tahıl") && y.contains("sayim_ekmek"));
        let md = report(
            &Experiment {
                name: "t".into(),
                seeds: vec![102],
                years: 1,
                verify_determinism: true,
                conditions: vec![],
            },
            std::slice::from_ref(&t),
        );
        assert!(md.contains("Başlangıç + doğum + giriş"));
        for csv in [&g, &y] {
            assert!(csv.lines().next().unwrap().ends_with("tik,sema_surumu,profil,derleme_id"));
            assert!(csv.contains(&t.build_id));
        }
        assert!(md.contains(&t.build_id));
        assert!(md.contains(&format!("{} günlük, 1 yıllık", DAYS_PER_YEAR)));
    }

    #[test]
    fn teshis_tekrarlanabilir() {
        let (a, b) = (kisa(), kisa());
        assert_eq!(gunluk_csv(&a), gunluk_csv(&b));
        assert_eq!(yillik_csv(&a), yillik_csv(&b));
    }

    #[test]
    fn stok_payda() {
        let t = kisa();
        let csv = yillik_csv(&t);
        let mut satirlar = csv.lines();
        let baslik = satirlar.next().unwrap();
        let kolonlar: Vec<&str> = baslik.split(',').collect();
        let idx = |ad: &str| kolonlar.iter().position(|k| *k == ad);
        assert_eq!(
            kolonlar.iter().filter(|k| k.starts_with("sayim_")).count(),
            16
        );
        assert_eq!(
            kolonlar.iter().filter(|k| k.starts_with("uretim_")).count(),
            14
        );
        let sayim_idx: Vec<usize> = (0..16)
            .map(|i| {
                let mal = match i {
                    14 => Good::Egg,
                    15 => Good::Hay,
                    _ => MALLAR[i],
                };
                let ad = format!("sayim_{}", mal.label().replace(' ', "_"));
                idx(&ad).unwrap_or_else(|| panic!("eksik sütun: {ad}"))
            })
            .collect();
        assert_eq!(sayim_idx.len(), 16);
        let toplam_idx = idx("stok_toplam").expect("stok_toplam sütunu yok");
        let kisi_idx = idx("stok_kisi_basi").expect("stok_kisi_basi sütunu yok");
        for (satir, y) in satirlar.zip(&t.yillar) {
            let hucre: Vec<&str> = satir.split(',').collect();
            let toplam: f64 = hucre[toplam_idx].parse().unwrap();
            let kisi: f64 = hucre[kisi_idx].parse().unwrap();
            let beklenen = if y.nufus > 0 {
                toplam / y.nufus as f64
            } else {
                0.0
            };
            assert!(
                (kisi - beklenen).abs() <= 1e-8,
                "stok_kisi_basi {kisi} != stok_toplam/nüfus {beklenen}"
            );
        }
    }
}

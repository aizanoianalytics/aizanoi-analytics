//! Faz 1 önce/sonra 5 tohum x 200 yıl ölçüm aracı (Neon).
//!
//! Kullanım:
//!   cargo run --release -p kb-core --example faz1_olcum -- [--years 200] [--out docs/neon/faz1_oncesi.txt]

use kb_core::{person::Job, Profession, Sim, DAYS_PER_YEAR, PROFESSION_COUNT};
use std::collections::BTreeMap;
use std::fs;
use std::time::Instant;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Occ {
    Job(usize),
    Prof(usize),
}

fn primary_occ(sim: &Sim, id: u32, skills: &[f32; 7]) -> Option<Occ> {
    let snap = sim.person_law_snapshot(id)?;
    let mut best_occ = None;
    let mut best_val = 0.25f32;
    for (j, &s) in skills.iter().enumerate() {
        if s > best_val {
            best_val = s;
            best_occ = Some(Occ::Job(j));
        }
    }
    for (k, &s) in snap.ext_skills.iter().enumerate() {
        if s > best_val {
            best_val = s;
            best_occ = Some(Occ::Prof(k));
        }
    }
    if let Some(prof) = snap.active_profession {
        if snap.ext_skills[prof as usize] >= best_val * 0.85 {
            best_occ = Some(Occ::Prof(prof as usize));
        }
    }
    best_occ
}

struct SeedReport {
    seed: u64,
    honesty_y0: f64,
    honesty_y200: f64,
    honesty_delta: f64,
    agree_y0: f64,
    agree_y200: f64,
    pop_min: usize,
    pop_max: usize,
    pop_end: usize,
    serious_outbreaks: u64,
    total_infections: u64,
    total_disease_deaths: u64,
    serious_cfr_pct: f64,
    post_plague_wage_pct: f64,
    post_plague_samples: usize,
    farm_pct: f64,
    shepherd_pct: f64,
    fish_pct: f64,
    craft_pct: f64,
    service_pct: f64,
    occ_trans_any_parent_pct: f64,
    occ_trans_pairs: usize,
    same_sur_dist: f64,
    diff_sur_dist: f64,
    parent_child_dist: f64,
    random_home_dist: f64,
    inventions: u64,
    knowledge_losses: u64,
    tech_forgotten: u64,
    tech_rediscovered: u64,
    ext_end: f64,
    ext_min: f64,
    ext_max: f64,
    ext_ratio: f64,
    money_conserved: bool,
    ms_per_tick: f64,
    dem: kb_core::DemographicMetrics,
    trace_samples: Vec<String>,
}

fn run_seed(seed: u64, years: u32) -> SeedReport {
    let t0 = Instant::now();
    let mut sim = Sim::new(seed);
    let money0 = sim.stats().money_cents;
    let ext_start = kb_core::kurus_to_akce(sim.stats().external_coins);
    let honesty_y0 = sim
        .people()
        .iter()
        .map(|p| f64::from(p.personality.honesty))
        .sum::<f64>()
        / sim.people().len().max(1) as f64;
    let agree_y0 = sim
        .people()
        .iter()
        .map(|p| f64::from(p.personality.agreeableness))
        .sum::<f64>()
        / sim.people().len().max(1) as f64;

    let mut pop_min = sim.people().len();
    let mut pop_max = pop_min;
    let mut ext_min = ext_start;
    let mut ext_max = ext_start;

    // Meslek takibi (her yetişkinin en çok çalıştığı gün bazlı birincil mesleği)
    let mut person_occ_days: BTreeMap<u32, [u32; 16]> = BTreeMap::new();
    let mut person_parents: BTreeMap<u32, [u32; 2]> = BTreeMap::new();

    // Ciddi salgın takibi (yıllık vaka >= 20 ve 1-2 yıl sonraki reel ücret)
    let mut yearly_real_wage: Vec<f64> = Vec::with_capacity(years as usize + 1);
    let mut serious_years: Vec<(usize, u64, u64)> = Vec::new();
    let mut prev_inf = 0u64;
    let mut prev_dd = 0u64;
    let mut money_conserved = true;
    let mut traces_by_kind: BTreeMap<String, String> = BTreeMap::new();

    yearly_real_wage.push(f64::from(sim.mean_wage()) / f64::from(sim.bread_price()).max(0.1));

    for yr in 1..=years {
        let mut wage_sum = 0.0f64;
        let mut wage_n = 0u32;
        for d in 0..DAYS_PER_YEAR {
            sim.run_days(1);
            let pop = sim.people().len();
            pop_min = pop_min.min(pop);
            pop_max = pop_max.max(pop);
            // Her 5 günde bir kişinin o günkü fiili mesleğini kaydet (O(1) fiyat erişimiyle hızlı).
            if d % 5 == 0 {
                let bp = f64::from(sim.bread_price()).max(0.1);
                wage_sum += f64::from(sim.mean_wage()) / bp;
                wage_n += 1;
                for p in sim.people() {
                    if p.age_days < 18 * DAYS_PER_YEAR {
                        continue;
                    }
                    if let Some(par) = p.parents {
                        person_parents.entry(p.id).or_insert(par);
                    }
                    let slot = if let Some(snap) = sim.person_law_snapshot(p.id) {
                        if let Some(prof) = snap.active_profession {
                            Some(7 + prof as usize)
                        } else if p.job != Job::Rest {
                            Some(p.job as usize)
                        } else {
                            None
                        }
                    } else if p.job != Job::Rest {
                        Some(p.job as usize)
                    } else {
                        None
                    };
                    if let Some(sl) = slot {
                        if sl < 16 {
                            person_occ_days.entry(p.id).or_insert([0; 16])[sl] += 1;
                        }
                    }
                }
            }
        }
        if seed == 1 && traces_by_kind.len() < 9 && yr % 5 == 0 {
            for p in sim.people() {
                for tr in sim.person_decisions(p.id) {
                    let k = format!("{:?}", tr.kind);
                    if !traces_by_kind.contains_key(&k) && !tr.factors.is_empty() {
                        traces_by_kind.insert(
                            k.clone(),
                            format!(
                                "[{k}] {} (gün {}): {}",
                                p.name,
                                tr.day + 1,
                                tr.format_summary()
                            ),
                        );
                    }
                }
            }
        }
        let s = sim.stats();
        let t = sim.town_stats();
        if s.money_cents != money0 {
            money_conserved = false;
        }
        let ext_now = kb_core::kurus_to_akce(s.external_coins);
        ext_min = ext_min.min(ext_now);
        ext_max = ext_max.max(ext_now);

        let yr_wage = if wage_n > 0 {
            wage_sum / f64::from(wage_n)
        } else {
            f64::from(sim.mean_wage()) / f64::from(s.bread_price).max(0.1)
        };
        yearly_real_wage.push(yr_wage);

        let yr_inf = t.infections - prev_inf;
        let yr_dd = t.disease_deaths - prev_dd;
        prev_inf = t.infections;
        prev_dd = t.disease_deaths;
        if yr_inf >= 20 {
            serious_years.push((yr as usize, yr_inf, yr_dd));
        }
    }

    let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let total_ticks = f64::from(years) * f64::from(DAYS_PER_YEAR) * f64::from(kb_core::TICKS_PER_DAY);
    let ms_per_tick = elapsed_ms / total_ticks;

    let s = sim.stats();
    let t = sim.town_stats();
    let honesty_y200 = sim
        .people()
        .iter()
        .map(|p| f64::from(p.personality.honesty))
        .sum::<f64>()
        / sim.people().len().max(1) as f64;
    let agree_y200 = sim
        .people()
        .iter()
        .map(|p| f64::from(p.personality.agreeableness))
        .sum::<f64>()
        / sim.people().len().max(1) as f64;

    // Ciddi salgın CFR ve 1-2 yıl sonraki reel ücret değişimi
    let (mut ser_cases, mut ser_deaths) = (0u64, 0u64);
    let (mut wage_delta_sum, mut wage_samples) = (0.0f64, 0usize);
    for &(yr, inf, dd) in &serious_years {
        ser_cases += inf;
        ser_deaths += dd;
        if yr >= 2 && yr + 2 < yearly_real_wage.len() && dd >= 3 {
            let before = yearly_real_wage[yr - 1].max(0.01);
            let after = (yearly_real_wage[yr + 1] + yearly_real_wage[yr + 2]) * 0.5;
            wage_delta_sum += (after - before) / before * 100.0;
            wage_samples += 1;
        }
    }
    let serious_cfr_pct = if ser_cases > 0 {
        ser_deaths as f64 / ser_cases as f64 * 100.0
    } else {
        0.0
    };
    let post_plague_wage_pct = if wage_samples > 0 {
        wage_delta_sum / wage_samples as f64
    } else {
        0.0
    };

    // Meslek iş günü dağılımı
    let jwd = t.job_work_days;
    let pwd = t.prof_work_days;
    let total_wd = (jwd.iter().sum::<u64>() + pwd.iter().sum::<u64>() + t.builder_work_days).max(1) as f64;
    let farm_pct = jwd[Job::Farm as usize] as f64 / total_wd * 100.0;
    let fish_pct = jwd[Job::Fish as usize] as f64 / total_wd * 100.0;
    let shepherd_pct = pwd[Profession::Shepherd as usize] as f64 / total_wd * 100.0;
    let service_wd: u64 = pwd[0..5].iter().sum();
    let service_pct = service_wd as f64 / total_wd * 100.0;
    let craft_pct = 100.0 - farm_pct - fish_pct - shepherd_pct - service_pct;

    // Ebeveyn-çocuk meslek geçişi (fiili iş günü birincil mesleğine göre)
    let mut primary_by_id: BTreeMap<u32, usize> = BTreeMap::new();
    for (&id, counts) in &person_occ_days {
        let total: u32 = counts.iter().sum();
        if total < 6 {
            continue;
        }
        if let Some((slot, _)) = counts.iter().enumerate().max_by_key(|&(_, &c)| c) {
            primary_by_id.insert(id, slot);
        }
    }
    let (mut same_parent, mut pairs) = (0usize, 0usize);
    for (&cid, &cocc) in &primary_by_id {
        let Some(&[m, f]) = person_parents.get(&cid) else { continue };
        let mo = primary_by_id.get(&m).copied();
        let fo = primary_by_id.get(&f).copied();
        if mo.is_none() && fo.is_none() {
            continue;
        }
        pairs += 1;
        if mo == Some(cocc) || fo == Some(cocc) {
            same_parent += 1;
        }
    }
    let occ_trans_any_parent_pct = if pairs > 0 {
        same_parent as f64 / pairs as f64 * 100.0
    } else {
        0.0
    };

    let (same_sur_dist, diff_sur_dist, parent_child_dist, random_home_dist) =
        sim.family_neighborhood_distances();
    let ext_end = kb_core::kurus_to_akce(s.external_coins);
    let _ = primary_occ; // avoid unused warning
    let _ = PROFESSION_COUNT;

    SeedReport {
        seed,
        honesty_y0,
        honesty_y200,
        honesty_delta: honesty_y200 - honesty_y0,
        agree_y0,
        agree_y200,
        pop_min,
        pop_max,
        pop_end: s.population,
        serious_outbreaks: t.serious_outbreaks,
        total_infections: t.infections,
        total_disease_deaths: t.disease_deaths,
        serious_cfr_pct,
        post_plague_wage_pct,
        post_plague_samples: wage_samples,
        farm_pct,
        shepherd_pct,
        fish_pct,
        craft_pct,
        service_pct,
        occ_trans_any_parent_pct,
        occ_trans_pairs: pairs,
        same_sur_dist,
        diff_sur_dist,
        parent_child_dist,
        random_home_dist,
        inventions: t.inventions,
        knowledge_losses: t.knowledge_losses,
        tech_forgotten: sim.techniques_forgotten(),
        tech_rediscovered: sim.techniques_rediscovered(),
        ext_end,
        ext_min,
        ext_max,
        ext_ratio: ext_end / ext_start.max(1.0),
        money_conserved,
        ms_per_tick,
        dem: sim.demographic_metrics(),
        trace_samples: traces_by_kind.into_values().collect(),
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut years = 200u32;
    let mut out_path: Option<String> = None;
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--years" if i + 1 < args.len() => {
                years = args[i + 1].parse().unwrap_or(200);
                i += 2;
            }
            "--out" if i + 1 < args.len() => {
                out_path = Some(args[i + 1].clone());
                i += 2;
            }
            _ => i += 1,
        }
    }

    let handles: Vec<_> = (1u64..=5)
        .map(|seed| std::thread::spawn(move || run_seed(seed, years)))
        .collect();
    let reports: Vec<SeedReport> = handles.into_iter().map(|h| h.join().unwrap()).collect();

    let mut out = String::new();
    out.push_str(&format!("=== FAZ 1 OLCUM ({years} YIL x 5 TOHUM) ===\n"));
    for r in &reports {
        out.push_str(&format!(
            "S{} | nufus {}..{}->{} | durust {:.3}->{:.3} (d={:+.4}) | uyum {:.3}->{:.3} | salgin(ciddi={}, vaka={}, olum={}, CFR={:.1}%, ucret_d={:+.1}% n={}) | meslek(tarla={:.1}%, coban={:.1}%, balik={:.1}%, zanaat={:.1}%, hizm={:.1}%) | gecis={:.1}% (n={}) | mahalle(ayni={:.1}/farkli={:.1}, eb_coc={:.1}/rast={:.1}) | bilgi(icat={}, kayip={}, unutulan={}, yeniden={}) | dis_akce={:.0} ({:.2}x, {:.0}..{:.0}) | para={} | {:.5} ms/tik\n",
            r.seed,
            r.pop_min, r.pop_max, r.pop_end,
            r.honesty_y0, r.honesty_y200, r.honesty_delta,
            r.agree_y0, r.agree_y200,
            r.serious_outbreaks, r.total_infections, r.total_disease_deaths, r.serious_cfr_pct, r.post_plague_wage_pct, r.post_plague_samples,
            r.farm_pct, r.shepherd_pct, r.fish_pct, r.craft_pct, r.service_pct,
            r.occ_trans_any_parent_pct, r.occ_trans_pairs,
            r.same_sur_dist, r.diff_sur_dist, r.parent_child_dist, r.random_home_dist,
            r.inventions, r.knowledge_losses, r.tech_forgotten, r.tech_rediscovered,
            r.ext_end, r.ext_ratio, r.ext_min, r.ext_max,
            r.money_conserved,
            r.ms_per_tick,
        ));
        let d = &r.dem;
        out.push_str(&format!(
            "   DEM S{} | e0={:.1} | q0={:.1} | 4q1={:.1} | evl_k={:.1} | TFR={:.2} | usta_g={:.1}% | ev_gini={:.3} | cinayet={:.1}/100k ({}) | anne_ol={} | salgin_max={:.1}% | kaba_ol={:.1}\n",
            r.seed,
            d.life_expectancy_e0.unwrap_or(-1.0),
            d.infant_mortality_q0.unwrap_or(-1.0),
            d.child_mortality_4q1.unwrap_or(-1.0),
            d.female_first_marriage_age.unwrap_or(-1.0),
            d.total_fertility_rate.unwrap_or(-1.0),
            d.craft_master_transmission_pct.unwrap_or(-1.0),
            d.house_area_gini.unwrap_or(-1.0),
            d.homicide_rate_per_100k.unwrap_or(-1.0),
            d.homicides,
            d.maternal_deaths,
            d.max_outbreak_loss_pct.unwrap_or(-1.0),
            d.crude_death_rate_per_1000.unwrap_or(-1.0),
        ));
    }
    let avg = |f: fn(&SeedReport) -> f64| reports.iter().map(f).sum::<f64>() / reports.len() as f64;
    out.push_str(&format!(
        "ORT | durust_d={:+.4} | CFR={:.1}% | ucret_d={:+.1}% | tarla={:.1}% coban={:.1}% balik={:.1}% | gecis={:.1}% | mahalle ayni/farkli={:.1}/{:.1} eb_coc/rast={:.1}/{:.1} | unutulan={:.1} yeniden={:.1} | dis_akce={:.0} ({:.2}x) | {:.5} ms/tik\n",
        avg(|r| r.honesty_delta),
        avg(|r| r.serious_cfr_pct),
        avg(|r| r.post_plague_wage_pct),
        avg(|r| r.farm_pct),
        avg(|r| r.shepherd_pct),
        avg(|r| r.fish_pct),
        avg(|r| r.occ_trans_any_parent_pct),
        avg(|r| r.same_sur_dist),
        avg(|r| r.diff_sur_dist),
        avg(|r| r.parent_child_dist),
        avg(|r| r.random_home_dist),
        avg(|r| r.tech_forgotten as f64),
        avg(|r| r.tech_rediscovered as f64),
        avg(|r| r.ext_end),
        avg(|r| r.ext_ratio),
        avg(|r| r.ms_per_tick),
    ));
    if let Some(first) = reports.first() {
        out.push_str("\n=== NEDENSELLIK IZI ORNEKLERI (TOHUM 1) ===\n");
        for line in &first.trace_samples {
            out.push_str(&format!("- {line}\n"));
        }
    }
    print!("{out}");
    if let Some(p) = out_path {
        if let Some(parent) = std::path::Path::new(&p).parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(&p, &out).unwrap();
    }
}

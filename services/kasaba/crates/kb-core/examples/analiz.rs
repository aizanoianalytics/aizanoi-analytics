//! Salt okunur davranış ve hayvancılık analiz aracı (Neon).
//!
//! Kullanım:
//!   cargo run --release -p kb-core --example analiz -- --hayvan [--out docs/analiz/hayvan_seyir.csv] [--years 150]
//!   cargo run --release -p kb-core --example analiz -- --tam [--years 200]

use kb_core::{
    person::{Interaction, Job},
    ChronicleEntry, Genome, Personality, Profession, Sex, Sim, DAYS_PER_SEASON, DAYS_PER_YEAR,
    PROFESSION_COUNT,
};
use std::collections::{BTreeMap, BTreeSet};
use std::fs::File;
use std::io::{BufWriter, Write};

const JOB_LABELS: [&str; 7] = [
    "tarla", "odun", "balık", "ocak", "değirmen", "fırın", "demirci",
];
const GENOME_LABELS: [&str; 12] = [
    "comertlik",
    "risk",
    "sabir",
    "kin",
    "durustluk",
    "caliskanlik",
    "sosyallik",
    "merak",
    "hirs",
    "uyumluluk",
    "baglilik",
    "bunye",
];

fn run_hayvan(out_path: &str, years: u32) -> Result<(), String> {
    if let Some(parent) = std::path::Path::new(out_path).parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Klasör oluşturulamadı: {e}"))?;
    }
    let file = File::create(out_path).map_err(|e| format!("Dosya açılamadı: {e}"))?;
    let mut w = BufWriter::new(file);
    writeln!(
        w,
        "tohum,yil,nufus,suru_son,suru_min,suru_maks,suru_bahar,suru_yaz,suru_guz,suru_kis,otlak_kapasite,mera_karo,agil,coban_is_gunu,sut,yun,et"
    )
    .map_err(|e| e.to_string())?;

    let handles: Vec<_> = [1u64, 7, 29]
        .into_iter()
        .map(|seed| {
            std::thread::spawn(move || {
                let mut sim = Sim::new(seed);
                let mut rows = Vec::with_capacity(years as usize + 1);
                let mut prev_shep = 0u64;
                let mut prev_ext = [0.0f64; 7];
                let mut min_all = f32::INFINITY;
                let mut max_all = 0.0f32;
                let mut pinned_years = 0u32;

                let (l0, c0) = sim.livestock_status();
                rows.push(format!(
                    "{seed},0,{},{l0:.2},{l0:.2},{l0:.2},{l0:.2},{l0:.2},{l0:.2},{l0:.2},{c0:.2},{},{},0,0.0,0.0,0.0",
                    sim.people().len(),
                    sim.pasture_tile_count(),
                    sim.pasture_pen_count(),
                ));

                for year in 1..=years {
                    let mut y_min = f32::INFINITY;
                    let mut y_max = 0.0f32;
                    let mut season_end = [0.0f32; 4];

                    for d in 0..DAYS_PER_YEAR {
                        sim.run_days(1);
                        let (lvl, _) = sim.livestock_status();
                        y_min = y_min.min(lvl);
                        y_max = y_max.max(lvl);
                        let s_idx = (d / DAYS_PER_SEASON) as usize;
                        if (d + 1) % DAYS_PER_SEASON == 0 && s_idx < 4 {
                            season_end[s_idx] = lvl;
                        }
                    }
                    let s = sim.stats();
                    let t = sim.town_stats();
                    let shep = t.prof_work_days[Profession::Shepherd as usize] - prev_shep;
                    prev_shep = t.prof_work_days[Profession::Shepherd as usize];
                    let milk = s.ext_output[0] - prev_ext[0];
                    let wool = s.ext_output[1] - prev_ext[1];
                    let meat = s.ext_output[2] - prev_ext[2];
                    prev_ext = s.ext_output;

                    min_all = min_all.min(y_min);
                    max_all = max_all.max(y_max);
                    if (25.5..=26.2).contains(&t.livestock) {
                        pinned_years += 1;
                    }

                    rows.push(format!(
                        "{seed},{year},{},{:.2},{:.2},{:.2},{:.2},{:.2},{:.2},{:.2},{:.2},{},{},{shep},{milk:.1},{wool:.1},{meat:.1}",
                        s.population,
                        t.livestock,
                        y_min,
                        y_max,
                        season_end[0],
                        season_end[1],
                        season_end[2],
                        season_end[3],
                        t.pasture_capacity,
                        sim.pasture_tile_count(),
                        sim.pasture_pen_count(),
                    ));
                }
                let (lf, cf) = sim.livestock_status();
                let summary = format!(
                    "Tohum {seed:2}: son={lf:.2}/{cf:.2} (mera={}, agil={}), 1..{years}y aralik=[{min_all:.2}..{max_all:.2}], [25.5..26.2] takili yil={pinned_years}/{years}",
                    sim.pasture_tile_count(),
                    sim.pasture_pen_count(),
                );
                (rows, summary)
            })
        })
        .collect();

    for h in handles {
        let (rows, summary) = h.join().map_err(|_| "Thread panic".to_owned())?;
        for row in rows {
            writeln!(w, "{row}").map_err(|e| e.to_string())?;
        }
        println!("{summary}");
    }
    w.flush().map_err(|e| e.to_string())?;
    println!("Yazildi: {out_path}");
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Origin {
    Founder,
    Born,
    Immigrant,
}

#[derive(Clone, Debug)]
#[allow(dead_code)]
struct PersonRec {
    id: u32,
    initial_name: String,
    final_name: String,
    initial_surname: usize,
    final_surname: usize,
    sex: Sex,
    origin: Origin,
    first_seen_day: u64,
    last_seen_day: u64,
    max_age_years: f32,
    death_day: Option<u64>,
    death_cause: Option<String>,
    departed: bool,
    parents: Option<[u32; 2]>,
    children: BTreeSet<u32>,
    spouses: BTreeSet<u32>,
    initial_home: usize,
    final_home: usize,
    genome: Genome,
    last_personality: Personality,
    peak_wealth_cents: u64,
    final_wealth_cents: u64,
    wealth_rank_sum: f64,
    wealth_rank_n: u32,
    status_sum: f64,
    status_n: u32,
    sales_honest: u32,
    sales_cheated: u32,
    gifts_given: u32,
    gifts_declined: u32,
    trade_skill_max: f32,
    fights: BTreeSet<(u64, u32)>,
    short_weighted_by: BTreeSet<(u64, u32)>,
    ever_fought: bool,
    ever_reconciled: bool,
    ever_jealous: bool,
    convictions: u8,
    defaults: u8,
    min_rep: f32,
    max_rep: f32,
    final_rep: f32,
    mayor_terms: u32,
    first_mayor_year: Option<u32>,
    embezzled: bool,
    max_skills: [f32; 7],
    max_ext_skills: [f32; PROFESSION_COUNT],
    job_samples: [u32; 7],
    prof_samples: [u32; PROFESSION_COUNT],
    inventions: Vec<String>,
    ever_master_of: Option<Job>,
    had_master: Option<(u32, Job)>,
    graduated_apprentices: usize,
    estranged_ever: BTreeSet<u32>,
    chronicles: Vec<String>,
}

impl PersonRec {
    fn mean_wealth_rank(&self) -> Option<f64> {
        (self.wealth_rank_n > 0).then(|| self.wealth_rank_sum / f64::from(self.wealth_rank_n))
    }
    fn mean_status(&self) -> f64 {
        if self.status_n > 0 {
            self.status_sum / f64::from(self.status_n)
        } else {
            0.5
        }
    }
    fn total_sales(&self) -> u32 {
        self.sales_honest + self.sales_cheated
    }
    fn cheat_rate(&self) -> f64 {
        let tot = self.total_sales();
        if tot == 0 {
            0.0
        } else {
            f64::from(self.sales_cheated) / f64::from(tot)
        }
    }
    fn fight_count(&self) -> usize {
        self.fights.len().max(usize::from(self.ever_fought))
    }
    /// 0..7 klasik işler, 7..16 P4 meslekler (`Profession::ALL`).
    fn primary_career(&self) -> Option<usize> {
        let mut best: Option<(usize, u32)> = None;
        for (k, &c) in self.job_samples.iter().enumerate() {
            if c >= 4 && best.is_none_or(|(_, bc)| c > bc) {
                best = Some((k, c));
            }
        }
        for (k, &c) in self.prof_samples.iter().enumerate() {
            if c >= 4 && best.is_none_or(|(_, bc)| c > bc) {
                best = Some((7 + k, c));
            }
        }
        best.map(|(idx, _)| idx)
    }
}

fn career_label(idx: usize) -> &'static str {
    if idx < 7 {
        JOB_LABELS[idx]
    } else {
        Profession::ALL
            .get(idx - 7)
            .map_or("diğer", |p| p.label())
    }
}

#[derive(Clone, Debug)]
struct CraftExtinction {
    seed: u64,
    craft: &'static str,
    lost_year: f64,
    recovered_year: Option<f64>,
    had_zero_apprentices: bool,
    first_new_master: Option<String>,
}

#[derive(Clone, Debug)]
#[allow(dead_code)]
struct YearSnap {
    year: u32,
    pop: usize,
    homes: usize,
    mean_wealth: f64,
    gini: f64,
    household_gini: f64,
    mobility: f64,
    mean_trust: f64,
    cheat_rate: f64,
    fights: u64,
    estrangements: u64,
    reconciliations: u64,
    protests: u64,
    snap_elections: u64,
    inventions: u64,
    knowledge_losses: u64,
    serious_outbreaks: u64,
    infections: u64,
    disease_deaths: u64,
    caravan_visits: u64,
    external_coins: u64,
    livestock: f32,
    bread_price: f32,
    mayor_id: Option<u32>,
    mayor_name: String,
    mayor_surname: String,
    genome: [f64; 12],
    personality: [f64; 11],
    arrivals: u64,
    departures: u64,
    births: u64,
    deaths: u64,
}

#[derive(Clone, Debug)]
struct SpatialSnapshot {
    year: u32,
    same_surname_dist: f64,
    diff_surname_dist: f64,
    wealth_market_corr: f64,
    near_trust: f64,
    far_trust: f64,
    estranged_edges: usize,
    estranged_components: usize,
    estranged_largest_comp: usize,
    estranged_max_deg: usize,
    estranged_triangles: usize,
    friend_edges: usize,
    friend_clustering: f64,
    friend_largest_comp: usize,
}

#[allow(dead_code)]
struct SeedResult {
    seed: u64,
    years: u32,
    people: BTreeMap<u32, PersonRec>,
    chronicles: Vec<ChronicleEntry>,
    snaps: Vec<YearSnap>,
    extinctions: Vec<CraftExtinction>,
    spatials: Vec<SpatialSnapshot>,
    mayor_history: Vec<(u32, u32, String, usize, bool)>, // (year, id, name, surname, snap)
    departed_chronicles: Vec<String>,
    outbreak_events: Vec<(u32, u64, u64)>, // (year, cases, deaths)
    final_min_pop: usize,
    final_max_pop: usize,
    final_trade_balance_cents: i64,
}

fn pearson(xs: &[f64], ys: &[f64]) -> f64 {
    let n = xs.len().min(ys.len());
    if n < 3 {
        return 0.0;
    }
    let nf = n as f64;
    let mx = xs.iter().take(n).sum::<f64>() / nf;
    let my = ys.iter().take(n).sum::<f64>() / nf;
    let (mut cov, mut vx, mut vy) = (0.0, 0.0, 0.0);
    for i in 0..n {
        let dx = xs[i] - mx;
        let dy = ys[i] - my;
        cov += dx * dy;
        vx += dx * dx;
        vy += dy * dy;
    }
    if vx <= 1e-12 || vy <= 1e-12 {
        0.0
    } else {
        cov / (vx * vy).sqrt()
    }
}

fn compute_spatial_and_graph(sim: &Sim, year: u32) -> SpatialSnapshot {
    // Ev konumları ve hane soyadları
    let mut home_surname: BTreeMap<usize, usize> = BTreeMap::new();
    let mut home_xy: BTreeMap<usize, (u16, u16)> = BTreeMap::new();
    let mut home_wealth: BTreeMap<usize, u64> = BTreeMap::new();
    for h in 0..sim.home_count() {
        if sim.home_members(h) > 0 {
            home_xy.insert(h, sim.home_door_xy(h));
            home_wealth.insert(h, sim.home_coins(h));
        }
    }
    for p in sim.people() {
        home_surname.entry(p.home).or_insert(p.surname);
        if let Some(w) = home_wealth.get_mut(&p.home) {
            *w += p.coins;
        }
    }
    let homes: Vec<usize> = home_xy.keys().copied().collect();
    let (mut same_d, mut same_n, mut diff_d, mut diff_n) = (0.0, 0u64, 0.0, 0u64);
    for a in 0..homes.len() {
        let ha = homes[a];
        let (ax, ay) = home_xy[&ha];
        let sa = home_surname.get(&ha).copied();
        for &hb in &homes[a + 1..] {
            let (bx, by) = home_xy[&hb];
            let d = f64::from(ax.abs_diff(bx)) + f64::from(ay.abs_diff(by));
            if sa.is_some() && sa == home_surname.get(&hb).copied() {
                same_d += d;
                same_n += 1;
            } else {
                diff_d += d;
                diff_n += 1;
            }
        }
    }
    // Pazar merkezi yaklaşık (16+57+2, 12+43+2) = (75, 57)
    let (mx, my) = (75u16, 57u16);
    let mut dists = Vec::new();
    let mut wealths = Vec::new();
    for &h in &homes {
        let (hx, hy) = home_xy[&h];
        dists.push(f64::from(hx.abs_diff(mx)) + f64::from(hy.abs_diff(my)));
        wealths.push(home_wealth[&h] as f64 / 100.0);
    }
    let wealth_market_corr = pearson(&dists, &wealths);

    // Mesafe ↔ güven ilişkisi
    let living: BTreeMap<u32, usize> = sim
        .people()
        .iter()
        .enumerate()
        .map(|(i, p)| (p.id, i))
        .collect();
    let (mut near_t, mut near_n, mut far_t, mut far_n) = (0.0, 0u64, 0.0, 0u64);
    for p in sim.people() {
        let Some(&(px, py)) = home_xy.get(&p.home) else {
            continue;
        };
        for (&oid, &val) in &p.trust {
            let Some(&j) = living.get(&oid) else { continue };
            let q = &sim.people()[j];
            if q.home == p.home {
                continue;
            }
            let Some(&(qx, qy)) = home_xy.get(&q.home) else {
                continue;
            };
            let d = px.abs_diff(qx) + py.abs_diff(qy);
            if d <= 20 {
                near_t += f64::from(val);
                near_n += 1;
            } else if d >= 45 {
                far_t += f64::from(val);
                far_n += 1;
            }
        }
    }

    // Küslük grafiği
    let mut est_adj: BTreeMap<u32, BTreeSet<u32>> = BTreeMap::new();
    let mut fr_adj: BTreeMap<u32, BTreeSet<u32>> = BTreeMap::new();
    for p in sim.people() {
        if let Some(law) = sim.person_law_snapshot(p.id) {
            for oid in law.estranged_ids {
                if living.contains_key(&oid) {
                    est_adj.entry(p.id).or_default().insert(oid);
                    est_adj.entry(oid).or_default().insert(p.id);
                }
            }
        }
        for (&oid, &val) in &p.trust {
            if val > 0.35 && Some(oid) != p.spouse && living.contains_key(&oid) {
                fr_adj.entry(p.id).or_default().insert(oid);
                fr_adj.entry(oid).or_default().insert(p.id);
            }
        }
    }

    let graph_stats = |adj: &BTreeMap<u32, BTreeSet<u32>>| -> (usize, usize, usize, usize, usize, f64) {
        let edges: usize = adj.values().map(|s| s.len()).sum::<usize>() / 2;
        let max_deg = adj.values().map(|s| s.len()).max().unwrap_or(0);
        let mut visited = BTreeSet::new();
        let mut comps = 0usize;
        let mut largest = 0usize;
        for &node in adj.keys() {
            if visited.contains(&node) {
                continue;
            }
            comps += 1;
            let mut stack = vec![node];
            let mut size = 0usize;
            while let Some(u) = stack.pop() {
                if !visited.insert(u) {
                    continue;
                }
                size += 1;
                if let Some(nbrs) = adj.get(&u) {
                    for &v in nbrs {
                        if !visited.contains(&v) {
                            stack.push(v);
                        }
                    }
                }
            }
            largest = largest.max(size);
        }
        // Üçgen ve yerel kümeleme katsayısı
        let mut triangles = 0usize;
        let mut cc_sum = 0.0f64;
        let mut cc_n = 0usize;
        for (&u, nbrs) in adj {
            let k = nbrs.len();
            if k < 2 {
                continue;
            }
            let mut links = 0usize;
            let nv: Vec<u32> = nbrs.iter().copied().collect();
            for a in 0..nv.len() {
                for b in a + 1..nv.len() {
                    if adj.get(&nv[a]).is_some_and(|s| s.contains(&nv[b])) {
                        links += 1;
                        if u < nv[a] && nv[a] < nv[b] {
                            triangles += 1;
                        }
                    }
                }
            }
            cc_sum += (2.0 * links as f64) / (k * (k - 1)) as f64;
            cc_n += 1;
        }
        let cc = if cc_n > 0 { cc_sum / cc_n as f64 } else { 0.0 };
        (edges, comps, largest, max_deg, triangles, cc)
    };

    let (e_edges, e_comps, e_larg, e_maxd, e_tri, _) = graph_stats(&est_adj);
    let (f_edges, _, f_larg, _, _, f_cc) = graph_stats(&fr_adj);

    SpatialSnapshot {
        year,
        same_surname_dist: if same_n > 0 { same_d / same_n as f64 } else { 0.0 },
        diff_surname_dist: if diff_n > 0 { diff_d / diff_n as f64 } else { 0.0 },
        wealth_market_corr,
        near_trust: if near_n > 0 { near_t / near_n as f64 } else { 0.0 },
        far_trust: if far_n > 0 { far_t / far_n as f64 } else { 0.0 },
        estranged_edges: e_edges,
        estranged_components: e_comps,
        estranged_largest_comp: e_larg,
        estranged_max_deg: e_maxd,
        estranged_triangles: e_tri,
        friend_edges: f_edges,
        friend_clustering: f_cc,
        friend_largest_comp: f_larg,
    }
}

fn simulate_seed(seed: u64, years: u32) -> SeedResult {
    let mut sim = Sim::new(seed);
    let mut people: BTreeMap<u32, PersonRec> = BTreeMap::new();
    let mut chronicles: Vec<ChronicleEntry> = Vec::new();
    let mut seen_chron = 0u64;
    let mut snaps: Vec<YearSnap> = Vec::new();
    let mut spatials: Vec<SpatialSnapshot> = Vec::new();
    let mut mayor_history: Vec<(u32, u32, String, usize, bool)> = Vec::new();
    let mut departed_chronicles: Vec<String> = Vec::new();
    let mut outbreak_events: Vec<(u32, u64, u64)> = Vec::new();
    let mut seen_burials = 0usize;
    let mut last_mayor_election_count = 0u64;

    // 7 klasik + 4 üretim zanaatı için usta kaybı/yeniden keşif durumu
    // 0..7: Job::WORK, 7..11: Profession::PRODUCTION (Shepherd, Weaver, Potter, Butcher)
    const CRAFT_NAMES: [&str; 11] = [
        "tarla",
        "odun",
        "balık",
        "ocak",
        "değirmen",
        "fırın",
        "demirci",
        "çoban",
        "dokumacı",
        "çömlekçi",
        "kasap",
    ];
    let mut craft_ever_had_master = [false; 11];
    let mut craft_extinct_start: [Option<(f64, bool)>; 11] = [None; 11];
    let mut extinctions: Vec<CraftExtinction> = Vec::new();

    let mut min_pop = sim.people().len();
    let mut max_pop = sim.people().len();

    let register_people = |sim: &Sim, people: &mut BTreeMap<u32, PersonRec>, is_init: bool| {
        let day = sim.day();
        for p in sim.people() {
            let h_coins = sim.home_coins(p.home);
            let h_mem = sim.home_members(p.home).max(1) as u64;
            let wealth = p.coins + h_coins / h_mem;
            let law = sim.person_law_snapshot(p.id);
            let rec = people.entry(p.id).or_insert_with(|| {
                let origin = if is_init {
                    Origin::Founder
                } else if p.parents.is_some() || p.age_days < DAYS_PER_YEAR {
                    Origin::Born
                } else {
                    Origin::Immigrant
                };
                PersonRec {
                    id: p.id,
                    initial_name: p.name.clone(),
                    final_name: p.name.clone(),
                    initial_surname: p.surname,
                    final_surname: p.surname,
                    sex: p.sex,
                    origin,
                    first_seen_day: day,
                    last_seen_day: day,
                    max_age_years: p.age_days as f32 / DAYS_PER_YEAR as f32,
                    death_day: None,
                    death_cause: None,
                    departed: false,
                    parents: p.parents.or_else(|| sim.pedigree_parents(p.id)),
                    children: BTreeSet::new(),
                    spouses: BTreeSet::new(),
                    initial_home: p.home,
                    final_home: p.home,
                    genome: p.genome,
                    last_personality: p.personality,
                    peak_wealth_cents: wealth,
                    final_wealth_cents: wealth,
                    wealth_rank_sum: 0.0,
                    wealth_rank_n: 0,
                    status_sum: 0.0,
                    status_n: 0,
                    sales_honest: 0,
                    sales_cheated: 0,
                    gifts_given: 0,
                    gifts_declined: 0,
                    trade_skill_max: p.trade_skill,
                    fights: BTreeSet::new(),
                    short_weighted_by: BTreeSet::new(),
                    ever_fought: false,
                    ever_reconciled: false,
                    ever_jealous: false,
                    convictions: 0,
                    defaults: 0,
                    min_rep: 0.0,
                    max_rep: 0.0,
                    final_rep: 0.0,
                    mayor_terms: 0,
                    first_mayor_year: None,
                    embezzled: false,
                    max_skills: p.skills,
                    max_ext_skills: [0.0; PROFESSION_COUNT],
                    job_samples: [0; 7],
                    prof_samples: [0; PROFESSION_COUNT],
                    inventions: Vec::new(),
                    ever_master_of: None,
                    had_master: None,
                    graduated_apprentices: 0,
                    estranged_ever: BTreeSet::new(),
                    chronicles: Vec::new(),
                }
            });
            rec.final_name = p.name.clone();
            rec.final_surname = p.surname;
            rec.last_seen_day = day;
            rec.max_age_years = rec.max_age_years.max(p.age_days as f32 / DAYS_PER_YEAR as f32);
            rec.final_home = p.home;
            rec.last_personality = p.personality;
            rec.peak_wealth_cents = rec.peak_wealth_cents.max(wealth);
            rec.final_wealth_cents = wealth;
            rec.trade_skill_max = rec.trade_skill_max.max(p.trade_skill);
            if let Some(sp) = p.spouse {
                rec.spouses.insert(sp);
            }
            for &ch in &p.children {
                rec.children.insert(ch);
            }
            for k in 0..7 {
                rec.max_skills[k] = rec.max_skills[k].max(p.skills[k]);
            }
            if p.age_days >= 18 * DAYS_PER_YEAR {
                rec.status_sum += f64::from(p.needs.status);
                rec.status_n += 1;
            }
            if !is_init {
                if p.job != Job::Rest {
                    rec.job_samples[p.job as usize] += 1;
                }
            }
            for m in &p.memory {
                match m.kind {
                    Interaction::Fight => {
                        rec.fights.insert((m.day, m.other));
                    }
                    Interaction::ShortWeight => {
                        rec.short_weighted_by.insert((m.day, m.other));
                    }
                    Interaction::Embezzlement => {}
                    _ => {}
                }
            }
            if let Some(l) = law {
                rec.sales_honest = rec.sales_honest.max(l.sales_honest);
                rec.sales_cheated = rec.sales_cheated.max(l.sales_cheated);
                rec.gifts_given = rec.gifts_given.max(l.gifts_given);
                rec.gifts_declined = rec.gifts_declined.max(l.gifts_declined);
                rec.ever_fought |= l.ever_fought;
                rec.ever_reconciled |= l.ever_reconciled;
                rec.ever_jealous |= l.ever_jealous;
                rec.convictions = rec.convictions.max(l.convictions);
                rec.defaults = rec.defaults.max(l.defaults);
                rec.min_rep = rec.min_rep.min(l.reputation);
                rec.max_rep = rec.max_rep.max(l.reputation);
                rec.final_rep = l.reputation;
                rec.graduated_apprentices = rec.graduated_apprentices.max(l.graduated_apprentices_count);
                if let Some(m) = l.master {
                    rec.had_master = Some(m);
                }
                if !is_init {
                    if let Some(prof) = l.active_profession {
                        rec.prof_samples[prof as usize] += 1;
                    }
                }
                for k in 0..PROFESSION_COUNT {
                    rec.max_ext_skills[k] = rec.max_ext_skills[k].max(l.ext_skills[k]);
                }
                for oid in l.estranged_ids {
                    rec.estranged_ever.insert(oid);
                }
                for inv in l.inventions {
                    if !rec.inventions.contains(&inv) {
                        rec.inventions.push(inv);
                    }
                }
            }
        }
    };

    register_people(&sim, &mut people, true);

    let capture_snap = |sim: &Sim, year: u32| -> YearSnap {
        let s = sim.stats();
        let t = sim.town_stats();
        let mut pmean = [0.0f64; 11];
        let n = sim.people().len().max(1) as f64;
        for p in sim.people() {
            for (k, v) in p.personality.values().into_iter().enumerate() {
                pmean[k] += f64::from(v);
            }
        }
        for v in &mut pmean {
            *v /= n;
        }
        let mayor_surname = t
            .mayor_id
            .and_then(|mid| sim.people().iter().find(|p| p.id == mid))
            .map(|p| Sim::surname_label(p.surname).to_owned())
            .unwrap_or_default();
        YearSnap {
            year,
            pop: s.population,
            homes: t.house_count,
            mean_wealth: s.mean_wealth,
            gini: s.gini,
            household_gini: s.household_gini,
            mobility: s.wealth_mobility,
            mean_trust: s.mean_trust,
            cheat_rate: t.cheat_rate,
            fights: t.fights,
            estrangements: t.estrangements,
            reconciliations: t.reconciliations,
            protests: t.protests,
            snap_elections: t.snap_elections,
            inventions: t.inventions,
            knowledge_losses: t.knowledge_losses,
            serious_outbreaks: t.serious_outbreaks,
            infections: t.infections,
            disease_deaths: t.disease_deaths,
            caravan_visits: t.caravan_visits,
            external_coins: t.external_coins_cents,
            livestock: t.livestock,
            bread_price: s.bread_price,
            mayor_id: t.mayor_id,
            mayor_name: t.mayor.unwrap_or_default(),
            mayor_surname,
            genome: s.genome,
            personality: pmean,
            arrivals: s.events.arrivals,
            departures: s.events.departures,
            births: s.events.births,
            deaths: s.events.deaths,
        }
    };

    snaps.push(capture_snap(&sim, 0));

    let mut prev_living: BTreeSet<u32> = sim.people().iter().map(|p| p.id).collect();
    let mut prev_inf = 0u64;
    let mut prev_dd = 0u64;

    for year in 1..=years {
        // 12 adet 5-günlük dilim = 60 gün = 1 yıl
        for step5 in 0..12 {
            sim.run_days(5);
            let cur_pop = sim.people().len();
            min_pop = min_pop.min(cur_pop);
            max_pop = max_pop.max(cur_pop);

            // 1. Kronikleri kayıpsız topla
            let total_chron = sim.chronicle_count();
            if total_chron > seen_chron {
                let delta = (total_chron - seen_chron).min(256) as usize;
                let entries = sim.chronicle_entries_tail(delta);
                for e in entries {
                    if e.text.contains("kasabadan ayrıldı") {
                        departed_chronicles.push(e.text.clone());
                    }
                    if e.text.contains("zimmet") {
                        for &aid in &e.actors {
                            if let Some(r) = people.get_mut(&aid) {
                                if e.text.contains(&r.final_name) || e.actors.len() == 1 || e.actors.last() == Some(&aid) {
                                    r.embezzled = true;
                                }
                            }
                        }
                    }
                    for &aid in &e.actors {
                        if let Some(r) = people.get_mut(&aid) {
                            if r.chronicles.len() < 24 {
                                r.chronicles.push(e.text.clone());
                            }
                        }
                    }
                    chronicles.push(e);
                }
                seen_chron = total_chron;
            }

            // 2. Kişi kayıtlarını güncelle
            register_people(&sim, &mut people, false);

            // 3. Ölümleri ve göçle ayrılanları işle
            let burials = sim.burials();
            for b in &burials[seen_burials..] {
                if let Some(r) = people.get_mut(&b.person) {
                    r.death_day = Some(b.day);
                    r.death_cause = Some(b.cause.clone());
                }
            }
            seen_burials = burials.len();

            let cur_living: BTreeSet<u32> = sim.people().iter().map(|p| p.id).collect();
            for gone_id in prev_living.difference(&cur_living) {
                if let Some(r) = people.get_mut(gone_id) {
                    if r.death_day.is_none() {
                        r.departed = true;
                    }
                }
            }
            prev_living = cur_living;

            // 4. Seçim takibi
            let t_now = sim.town_stats();
            if t_now.elections > last_mayor_election_count {
                let snap_flag = t_now.elections - last_mayor_election_count > 0 && step5 > 0;
                last_mayor_election_count = t_now.elections;
                if let Some(mid) = t_now.mayor_id {
                    let (mname, msurname) = sim
                        .people()
                        .iter()
                        .find(|p| p.id == mid)
                        .map(|p| (p.name.clone(), p.surname))
                        .unwrap_or_else(|| (t_now.mayor.clone().unwrap_or_default(), 0));
                    if let Some(r) = people.get_mut(&mid) {
                        r.mayor_terms += 1;
                        if r.first_mayor_year.is_none() {
                            r.first_mayor_year = Some(year);
                        }
                    }
                    mayor_history.push((year, mid, mname, msurname, snap_flag));
                }
            }

            // 5. Mevsim sonlarında (her 15 günde bir) zanaat usta/çırak kaybı ve yeniden keşif kontrolü
            if (step5 + 1) % 3 == 0 {
                let yr_frac = sim.day() as f64 / f64::from(DAYS_PER_YEAR);
                // 7 klasik zanaat
                for j in 0..7 {
                    let job = [
                        Job::Farm,
                        Job::Wood,
                        Job::Fish,
                        Job::Quarry,
                        Job::Mill,
                        Job::Bake,
                        Job::Smith,
                    ][j];
                    let mut masters: Vec<&kb_core::person::Person> = sim
                        .people()
                        .iter()
                        .filter(|p| p.skills[j] > 0.75)
                        .collect();
                    let apprentices = sim
                        .people()
                        .iter()
                        .filter(|p| {
                            sim.person_law_snapshot(p.id)
                                .is_some_and(|l| l.master.is_some_and(|(_, mj)| mj == job))
                        })
                        .count();
                    for m in &masters {
                        if let Some(r) = people.get_mut(&m.id) {
                            r.ever_master_of = Some(job);
                        }
                    }
                    if !masters.is_empty() {
                        craft_ever_had_master[j] = true;
                        if let Some((lost_yr, zero_app)) = craft_extinct_start[j].take() {
                            masters.sort_by_key(|p| p.id);
                            extinctions.push(CraftExtinction {
                                seed,
                                craft: CRAFT_NAMES[j],
                                lost_year: lost_yr,
                                recovered_year: Some(yr_frac),
                                had_zero_apprentices: zero_app,
                                first_new_master: Some(masters[0].name.clone()),
                            });
                        }
                    } else if craft_ever_had_master[j] && craft_extinct_start[j].is_none() {
                        craft_extinct_start[j] = Some((yr_frac, apprentices == 0));
                    }
                }
                // 4 P4 üretim zanaatı
                for slot in 0..4 {
                    let pk = 5 + slot; // Shepherd..Butcher
                    let c_idx = 7 + slot;
                    let mut masters: Vec<&kb_core::person::Person> = sim
                        .people()
                        .iter()
                        .filter(|p| {
                            sim.person_law_snapshot(p.id)
                                .is_some_and(|l| l.ext_skills[pk] > 0.75)
                        })
                        .collect();
                    if !masters.is_empty() {
                        craft_ever_had_master[c_idx] = true;
                        if let Some((lost_yr, zero_app)) = craft_extinct_start[c_idx].take() {
                            masters.sort_by_key(|p| p.id);
                            extinctions.push(CraftExtinction {
                                seed,
                                craft: CRAFT_NAMES[c_idx],
                                lost_year: lost_yr,
                                recovered_year: Some(yr_frac),
                                had_zero_apprentices: zero_app,
                                first_new_master: Some(masters[0].name.clone()),
                            });
                        }
                    } else if craft_ever_had_master[c_idx] && craft_extinct_start[c_idx].is_none() {
                        craft_extinct_start[c_idx] = Some((yr_frac, true));
                    }
                }
            }
        }

        // Yıl sonu: yetişkin servet yüzdeliği hesapla
        let mut adult_w: Vec<(u32, u64)> = sim
            .people()
            .iter()
            .filter(|p| p.age_days >= 18 * DAYS_PER_YEAR)
            .map(|p| {
                let h_c = sim.home_coins(p.home);
                let h_m = sim.home_members(p.home).max(1) as u64;
                (p.id, p.coins + h_c / h_m)
            })
            .collect();
        adult_w.sort_by_key(|&(id, w)| (w, id));
        if adult_w.len() >= 2 {
            let denom = (adult_w.len() - 1) as f64;
            for (pos, &(id, _)) in adult_w.iter().enumerate() {
                if let Some(r) = people.get_mut(&id) {
                    r.wealth_rank_sum += pos as f64 / denom;
                    r.wealth_rank_n += 1;
                }
            }
        }

        let snap = capture_snap(&sim, year);
        let yr_inf = snap.infections - prev_inf;
        let yr_dd = snap.disease_deaths - prev_dd;
        if yr_inf >= 20 || yr_dd >= 4 {
            outbreak_events.push((year, yr_inf, yr_dd));
        }
        prev_inf = snap.infections;
        prev_dd = snap.disease_deaths;
        snaps.push(snap);

        if year == 100 || year == years {
            spatials.push(compute_spatial_and_graph(&sim, year));
        }
    }

    // Hâlen toparlanmamış kayıpları ekle
    for (j, slot) in craft_extinct_start.into_iter().enumerate() {
        if let Some((lost_yr, zero_app)) = slot {
            extinctions.push(CraftExtinction {
                seed,
                craft: CRAFT_NAMES[j],
                lost_year: lost_yr,
                recovered_year: None,
                had_zero_apprentices: zero_app,
                first_new_master: None,
            });
        }
    }

    let final_t = sim.town_stats();
    SeedResult {
        seed,
        years,
        people,
        chronicles,
        snaps,
        extinctions,
        spatials,
        mayor_history,
        departed_chronicles,
        outbreak_events,
        final_min_pop: min_pop,
        final_max_pop: max_pop,
        final_trade_balance_cents: final_t.trade_balance_cents,
    }
}

fn run_tam(years: u32) -> Result<(), String> {
    std::fs::create_dir_all("docs/analiz").map_err(|e| e.to_string())?;
    std::fs::create_dir_all("target-analiz").map_err(|e| e.to_string())?;

    println!("5 tohum (1..5) x {years} yil paralel kosuluyor...");
    let handles: Vec<_> = (1u64..=5)
        .map(|seed| std::thread::spawn(move || simulate_seed(seed, years)))
        .collect();

    let mut results = Vec::new();
    for h in handles {
        let res = h.join().map_err(|_| "Thread panic".to_owned())?;
        println!(
            "  Tohum {}: tamamlandi ({} kisi kaydi, {} kronik, son nufus {})",
            res.seed,
            res.people.len(),
            res.chronicles.len(),
            res.snaps.last().map_or(0, |s| s.pop),
        );
        results.push(res);
    }

    // 1. docs/analiz/tarih_ozet.csv (her 10 yılda bir: 0, 10, ..., 200)
    {
        let mut w = BufWriter::new(
            File::create("docs/analiz/tarih_ozet.csv").map_err(|e| e.to_string())?,
        );
        writeln!(
            w,
            "tohum,yil,nufus,hane,ort_servet,kisi_gini,hane_gini,hareketlilik,ort_guven,hile_orani,kavga_top,kusme_top,barisma_top,protesto_top,erken_secim_top,icat_top,bilgi_kaybi_top,salgin_ciddi,kervan_top,dis_akce,suru,muhtar_soyad,gen_comert,gen_risk,gen_sabir,gen_kin,gen_durust,gen_caliskan,gen_sosyal,gen_merak,gen_hirs,gen_uyum,gen_baglilik,gen_bunye"
        )
        .map_err(|e| e.to_string())?;
        for r in &results {
            for s in &r.snaps {
                if s.year % 10 != 0 && s.year != years {
                    continue;
                }
                write!(
                    w,
                    "{},{},{},{},{:.2},{:.4},{:.4},{:.4},{:.4},{:.5},{},{},{},{},{},{},{},{},{},{:.1},{:.2},{}",
                    r.seed,
                    s.year,
                    s.pop,
                    s.homes,
                    s.mean_wealth,
                    s.gini,
                    s.household_gini,
                    s.mobility,
                    s.mean_trust,
                    s.cheat_rate,
                    s.fights,
                    s.estrangements,
                    s.reconciliations,
                    s.protests,
                    s.snap_elections,
                    s.inventions,
                    s.knowledge_losses,
                    s.serious_outbreaks,
                    s.caravan_visits,
                    s.external_coins as f64 / 100.0,
                    s.livestock,
                    s.mayor_surname,
                )
                .map_err(|e| e.to_string())?;
                for g in s.genome {
                    write!(w, ",{g:.4}").map_err(|e| e.to_string())?;
                }
                writeln!(w).map_err(|e| e.to_string())?;
            }
        }
    }

    // 2. docs/analiz/genom_kayma.csv (Yıl 0, 50, 100, 150, 200)
    {
        let mut w = BufWriter::new(
            File::create("docs/analiz/genom_kayma.csv").map_err(|e| e.to_string())?,
        );
        writeln!(
            w,
            "tohum,yil,tur,comertlik,risk,sabir,kin,durustluk,caliskanlik,sosyallik,merak,hirs,uyumluluk,baglilik,bunye"
        )
        .map_err(|e| e.to_string())?;
        for r in &results {
            for s in &r.snaps {
                if !matches!(s.year, 0 | 50 | 100 | 150 | 200) && s.year != years {
                    continue;
                }
                write!(w, "{},{},genom", r.seed, s.year).map_err(|e| e.to_string())?;
                for g in s.genome {
                    write!(w, ",{g:.4}").map_err(|e| e.to_string())?;
                }
                writeln!(w).map_err(|e| e.to_string())?;
                write!(w, "{},{},kisilik", r.seed, s.year).map_err(|e| e.to_string())?;
                for p in s.personality {
                    write!(w, ",{p:.4}").map_err(|e| e.to_string())?;
                }
                writeln!(w, ",").map_err(|e| e.to_string())?;
            }
        }
    }

    // 3. docs/analiz/kavgaci_karsilastirma.csv
    let mut fighter_csv = BufWriter::new(
        File::create("docs/analiz/kavgaci_karsilastirma.csv").map_err(|e| e.to_string())?,
    );
    writeln!(
        fighter_csv,
        "tohum,grup,n,ort_servet_akce,zirve_servet_akce,ort_servet_sira,ort_sayginlik,ort_itibar,muhtar_orani,ort_muhtar_donem,evlenme_orani,ort_cocuk,ort_satis,ort_ticaret_beceri,ort_hapis,ort_kusme"
    )
    .map_err(|e| e.to_string())?;

    // 4. docs/analiz/soy_hile_servet.csv
    let mut cheat_csv = BufWriter::new(
        File::create("docs/analiz/soy_hile_servet.csv").map_err(|e| e.to_string())?,
    );
    writeln!(
        cheat_csv,
        "tohum,grup,n_ata,ata_ort_hile,ata_ort_sira,cocuk_n,cocuk_ort_sira,torun_n,torun_ort_sira,torun_ust25_pct,r_hile_servet_sira,r_hile_zirve"
    )
    .map_err(|e| e.to_string())?;

    // 5. docs/analiz/bilgi_kaybi_kesif.csv
    {
        let mut w = BufWriter::new(
            File::create("docs/analiz/bilgi_kaybi_kesif.csv").map_err(|e| e.to_string())?,
        );
        writeln!(
            w,
            "tohum,zanaat,kayip_yili,kesif_yili,sure_yil,cirak_sifir,yeni_usta"
        )
        .map_err(|e| e.to_string())?;
        for r in &results {
            for ex in &r.extinctions {
                let rec = ex
                    .recovered_year
                    .map(|y| format!("{y:.2}"))
                    .unwrap_or_default();
                let dur = ex
                    .recovered_year
                    .map(|y| format!("{:.2}", y - ex.lost_year))
                    .unwrap_or_default();
                writeln!(
                    w,
                    "{},{},{:.2},{rec},{dur},{},{}",
                    ex.seed,
                    ex.craft,
                    ex.lost_year,
                    ex.had_zero_apprentices,
                    ex.first_new_master.as_deref().unwrap_or("")
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    // Kapsamlı ham bulgu dökümü (rapor yazımı için)
    let mut rep = BufWriter::new(
        File::create("target-analiz/analiz_ham_rapor.txt").map_err(|e| e.to_string())?,
    );

    writeln!(rep, "=== 5 TOHUM x {years} YIL KAPSAMLI ANALIZ ===").unwrap();

    // --- BÖLÜM 2A: HİLE ↔ SERVET ↔ TORUNLAR ---
    writeln!(rep, "\n--- 2A: HILE, SERVET VE SOY KALICILIGI ---").unwrap();
    let mut pooled_cheats = Vec::new();
    let mut pooled_ranks = Vec::new();
    let mut pooled_peaks = Vec::new();
    let mut pooled_cheat_rates = Vec::new();
    let mut top10_cheaters = 0usize;
    let mut top10_total = 0usize;
    let mut top10_heavy_cheaters = 0usize;

    for r in &results {
        let mut xs_c = Vec::new();
        let mut xs_r = Vec::new();
        let mut ys_rank = Vec::new();
        let mut ys_peak = Vec::new();
        for p in r.people.values() {
            if p.max_age_years < 25.0 || p.total_sales() < 5 {
                continue;
            }
            let Some(rk) = p.mean_wealth_rank() else {
                continue;
            };
            xs_c.push(f64::from(p.sales_cheated));
            xs_r.push(p.cheat_rate());
            ys_rank.push(rk);
            ys_peak.push(p.peak_wealth_cents as f64 / 100.0);
            if rk >= 0.90 {
                top10_total += 1;
                if p.sales_cheated > 0 {
                    top10_cheaters += 1;
                }
                if p.sales_cheated >= 5 {
                    top10_heavy_cheaters += 1;
                }
            }
        }
        let r_cr = pearson(&xs_c, &ys_rank);
        let r_cp = pearson(&xs_c, &ys_peak);
        let r_rr = pearson(&xs_r, &ys_rank);
        pooled_cheats.extend(&xs_c);
        pooled_cheat_rates.extend(&xs_r);
        pooled_ranks.extend(&ys_rank);
        pooled_peaks.extend(&ys_peak);

        // 3 kuşak kalıcılığı: çok hileli atalar (>=5 hile) vs dürüst atalar (0 hile, >=10 satış) vs zengin hileli atalar (>=5 hile & rk>=0.75)
        for (glabel, filter_fn) in [
            (
                "hileli_ata_5p",
                (|p: &PersonRec| p.sales_cheated >= 5) as fn(&PersonRec) -> bool,
            ),
            (
                "zengin_hileli_ata",
                (|p: &PersonRec| {
                    p.sales_cheated >= 5 && p.mean_wealth_rank().is_some_and(|rk| rk >= 0.75)
                }) as fn(&PersonRec) -> bool,
            ),
            (
                "durust_ata_10p",
                (|p: &PersonRec| p.sales_cheated == 0 && p.sales_honest >= 10)
                    as fn(&PersonRec) -> bool,
            ),
            (
                "zengin_durust_ata",
                (|p: &PersonRec| {
                    p.sales_cheated == 0
                        && p.sales_honest >= 10
                        && p.mean_wealth_rank().is_some_and(|rk| rk >= 0.75)
                }) as fn(&PersonRec) -> bool,
            ),
        ] {
            let mut g0_n = 0usize;
            let mut g0_c_sum = 0.0;
            let mut g0_rk_sum = 0.0;
            let mut g1_rks = Vec::new();
            let mut g2_rks = Vec::new();
            for p in r.people.values() {
                if p.max_age_years < 25.0 || !filter_fn(p) {
                    continue;
                }
                let Some(rk0) = p.mean_wealth_rank() else {
                    continue;
                };
                g0_n += 1;
                g0_c_sum += f64::from(p.sales_cheated);
                g0_rk_sum += rk0;
                for &cid in &p.children {
                    if let Some(ch) = r.people.get(&cid) {
                        if ch.max_age_years >= 25.0 {
                            if let Some(rk1) = ch.mean_wealth_rank() {
                                g1_rks.push(rk1);
                            }
                        }
                        for &gcid in &ch.children {
                            if let Some(gc) = r.people.get(&gcid) {
                                if gc.max_age_years >= 25.0 {
                                    if let Some(rk2) = gc.mean_wealth_rank() {
                                        g2_rks.push(rk2);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            let g0_rk = if g0_n > 0 { g0_rk_sum / g0_n as f64 } else { 0.0 };
            let g0_c = if g0_n > 0 { g0_c_sum / g0_n as f64 } else { 0.0 };
            let g1_rk = if !g1_rks.is_empty() {
                g1_rks.iter().sum::<f64>() / g1_rks.len() as f64
            } else {
                0.0
            };
            let g2_rk = if !g2_rks.is_empty() {
                g2_rks.iter().sum::<f64>() / g2_rks.len() as f64
            } else {
                0.0
            };
            let g2_top25 = if !g2_rks.is_empty() {
                g2_rks.iter().filter(|&&x| x >= 0.75).count() as f64 / g2_rks.len() as f64 * 100.0
            } else {
                0.0
            };
            writeln!(
                cheat_csv,
                "{},{glabel},{g0_n},{g0_c:.2},{g0_rk:.3},{},{g1_rk:.3},{},{g2_rk:.3},{g2_top25:.1},{r_cr:.4},{r_cp:.4}",
                r.seed,
                g1_rks.len(),
                g2_rks.len(),
            )
            .unwrap();
            writeln!(
                rep,
                "S{} {:18}: n={:4}, hile={:5.2}, G0_rk={:.3} -> G1(n={:4})={:.3} -> G2(n={:4})={:.3} (ust25={:.1}%) | r(hile,rk)={:+.3}, r(oran,rk)={:+.3}, r(hile,zirve)={:+.3}",
                r.seed, glabel, g0_n, g0_c, g0_rk, g1_rks.len(), g1_rk, g2_rks.len(), g2_rk, g2_top25, r_cr, r_rr, r_cp
            )
            .unwrap();
        }

        // En çarpıcı 2 hileci-zengin soy örneği (tohum başına)
        let mut rich_cheaters: Vec<&PersonRec> = r
            .people
            .values()
            .filter(|p| {
                p.sales_cheated >= 6
                    && p.mean_wealth_rank().is_some_and(|rk| rk >= 0.78)
                    && !p.children.is_empty()
            })
            .collect();
        rich_cheaters.sort_by(|a, b| {
            b.peak_wealth_cents
                .cmp(&a.peak_wealth_cents)
                .then(b.sales_cheated.cmp(&a.sales_cheated))
        });
        for rc in rich_cheaters.into_iter().take(2) {
            let mut gc_ranks = Vec::new();
            let mut ch_info = Vec::new();
            for &cid in &rc.children {
                if let Some(ch) = r.people.get(&cid) {
                    if let Some(rk1) = ch.mean_wealth_rank() {
                        ch_info.push(format!(
                            "{}(rk={:.2},zirve={:.0}a,hile={})",
                            ch.final_name,
                            rk1,
                            ch.peak_wealth_cents as f64 / 100.0,
                            ch.sales_cheated
                        ));
                    }
                    for &gcid in &ch.children {
                        if let Some(gc) = r.people.get(&gcid) {
                            if let Some(rk2) = gc.mean_wealth_rank() {
                                gc_ranks.push((
                                    gc.final_name.clone(),
                                    rk2,
                                    gc.peak_wealth_cents as f64 / 100.0,
                                    gc.sales_cheated,
                                ));
                            }
                        }
                    }
                }
            }
            writeln!(
                rep,
                "  [ORNEK HILECI SOY S{}] {} (#{}, hile={}/{}, zirve={:.1}a, rk={:.2}, rep={:.2}, muhtar={}) -> cocuklar: [{}] -> torun_n={} (ort_rk={:.2}, ornek: {:?})",
                r.seed,
                rc.final_name,
                rc.id,
                rc.sales_cheated,
                rc.total_sales(),
                rc.peak_wealth_cents as f64 / 100.0,
                rc.mean_wealth_rank().unwrap_or(0.0),
                rc.final_rep,
                rc.mayor_terms,
                ch_info.join("; "),
                gc_ranks.len(),
                if gc_ranks.is_empty() { 0.0 } else { gc_ranks.iter().map(|x| x.1).sum::<f64>() / gc_ranks.len() as f64 },
                gc_ranks.iter().take(3).collect::<Vec<_>>(),
            )
            .unwrap();
            for c in rc.chronicles.iter().take(4) {
                writeln!(rep, "      kronik: {c}").unwrap();
            }
        }
    }
    writeln!(
        rep,
        "HAVUZ (5 tohum, n={}): r(hile_sayisi, servet_sira)={:+.4}, r(hile_orani, servet_sira)={:+.4}, r(hile_sayisi, zirve_servet)={:+.4} | En zengin %10 icinde: en az 1 hile={}/{} ({:.1}%), >=5 hile={}/{} ({:.1}%)",
        pooled_cheats.len(),
        pearson(&pooled_cheats, &pooled_ranks),
        pearson(&pooled_cheat_rates, &pooled_ranks),
        pearson(&pooled_cheats, &pooled_peaks),
        top10_cheaters,
        top10_total,
        top10_cheaters as f64 / top10_total.max(1) as f64 * 100.0,
        top10_heavy_cheaters,
        top10_total,
        top10_heavy_cheaters as f64 / top10_total.max(1) as f64 * 100.0,
    )
    .unwrap();

    // --- BÖLÜM 2B: KAVGACILAR / BASKI ---
    writeln!(rep, "\n--- 2B: KAVGA VE BASKI ANALIZI ---").unwrap();
    let mut f_xs = Vec::new();
    let mut f_w = Vec::new();
    let mut f_st = Vec::new();
    let mut f_may = Vec::new();
    let mut f_mar = Vec::new();
    let mut f_tr = Vec::new();

    for r in &results {
        let adults: Vec<&PersonRec> = r
            .people
            .values()
            .filter(|p| p.max_age_years >= 25.0)
            .collect();
        for p in &adults {
            f_xs.push(p.fight_count() as f64);
            f_w.push(p.mean_wealth_rank().unwrap_or(0.5));
            f_st.push(p.mean_status());
            f_may.push(if p.mayor_terms > 0 { 1.0 } else { 0.0 });
            f_mar.push(if !p.spouses.is_empty() { 1.0 } else { 0.0 });
            f_tr.push(f64::from(p.total_sales()));
        }
        for (glabel, pred) in [
            ("hic_kavga", (|p: &PersonRec| p.fight_count() == 0) as fn(&PersonRec) -> bool),
            ("az_kavga_1_2", (|p: &PersonRec| (1..=2).contains(&p.fight_count())) as fn(&PersonRec) -> bool),
            ("cok_kavga_3p", (|p: &PersonRec| p.fight_count() >= 3) as fn(&PersonRec) -> bool),
            (
                "sert_mizac",
                (|p: &PersonRec| p.genome.agreeableness < 0.30 && p.genome.grudges > 0.65)
                    as fn(&PersonRec) -> bool,
            ),
        ] {
            let grp: Vec<&PersonRec> = adults.iter().copied().filter(|p| pred(p)).collect();
            let n = grp.len();
            if n == 0 {
                continue;
            }
            let nf = n as f64;
            let avg_w = grp.iter().map(|p| p.final_wealth_cents as f64 / 100.0).sum::<f64>() / nf;
            let avg_pk = grp.iter().map(|p| p.peak_wealth_cents as f64 / 100.0).sum::<f64>() / nf;
            let avg_rk = grp.iter().filter_map(|p| p.mean_wealth_rank()).sum::<f64>()
                / grp.iter().filter(|p| p.mean_wealth_rank().is_some()).count().max(1) as f64;
            let avg_st = grp.iter().map(|p| p.mean_status()).sum::<f64>() / nf;
            let avg_rep = grp.iter().map(|p| f64::from(p.final_rep)).sum::<f64>() / nf;
            let may_rate = grp.iter().filter(|p| p.mayor_terms > 0).count() as f64 / nf * 100.0;
            let avg_may = grp.iter().map(|p| f64::from(p.mayor_terms)).sum::<f64>() / nf;
            let mar_rate = grp.iter().filter(|p| !p.spouses.is_empty()).count() as f64 / nf * 100.0;
            let avg_ch = grp.iter().map(|p| p.children.len() as f64).sum::<f64>() / nf;
            let avg_sal = grp.iter().map(|p| f64::from(p.total_sales())).sum::<f64>() / nf;
            let avg_ts = grp.iter().map(|p| f64::from(p.trade_skill_max)).sum::<f64>() / nf;
            let avg_jail = grp.iter().map(|p| f64::from(p.convictions)).sum::<f64>() / nf;
            let avg_est = grp.iter().map(|p| p.estranged_ever.len() as f64).sum::<f64>() / nf;

            writeln!(
                fighter_csv,
                "{},{glabel},{n},{avg_w:.2},{avg_pk:.2},{avg_rk:.3},{avg_st:.3},{avg_rep:.3},{may_rate:.2},{avg_may:.3},{mar_rate:.1},{avg_ch:.2},{avg_sal:.1},{avg_ts:.3},{avg_jail:.3},{avg_est:.2}",
                r.seed
            )
            .unwrap();
            writeln!(
                rep,
                "S{} {:13}: n={:4} | zirve={:6.1}a rk={:.3} | sayg={:.3} rep={:+.3} | muhtar={:4.1}% | evli={:4.1}% cocuk={:.2} | satis={:5.1} tbec={:.2} | hapis={:.2} kusme={:.1}",
                r.seed, glabel, n, avg_pk, avg_rk, avg_st, avg_rep, may_rate, mar_rate, avg_ch, avg_sal, avg_ts, avg_jail, avg_est
            )
            .unwrap();
        }

        // En çok kavga eden & kavgacı olup muhtar/zengin olan uç örnekler
        let mut top_f: Vec<&PersonRec> = adults.iter().copied().filter(|p| p.fight_count() >= 2).collect();
        top_f.sort_by(|a, b| b.fight_count().cmp(&a.fight_count()).then(b.peak_wealth_cents.cmp(&a.peak_wealth_cents)));
        for tf in top_f.iter().take(2) {
            writeln!(
                rep,
                "  [EN KAVGACI S{}] {} (kavga={}, rk={:.2}, zirve={:.1}a, sayg={:.2}, rep={:+.2}, muhtar={}, evli={}, cocuk={}, kusme={})",
                r.seed, tf.final_name, tf.fight_count(), tf.mean_wealth_rank().unwrap_or(0.0),
                tf.peak_wealth_cents as f64 / 100.0, tf.mean_status(), tf.final_rep,
                tf.mayor_terms, !tf.spouses.is_empty(), tf.children.len(), tf.estranged_ever.len()
            )
            .unwrap();
            for c in tf.chronicles.iter().filter(|x| x.contains("kavga") || x.contains("muhtar") || x.contains("barıştı") || x.contains("hapis")).take(4) {
                writeln!(rep, "      kronik: {c}").unwrap();
            }
        }
        let mut mayor_fighters: Vec<&PersonRec> = adults
            .iter()
            .copied()
            .filter(|p| p.fight_count() >= 1 && p.mayor_terms >= 2)
            .collect();
        mayor_fighters.sort_by(|a, b| b.mayor_terms.cmp(&a.mayor_terms).then(b.fight_count().cmp(&a.fight_count())));
        if let Some(mf) = mayor_fighters.first() {
            writeln!(
                rep,
                "  [KAVGACI MUHTAR S{}] {} (kavga={}, muhtar={} donem, rk={:.2}, zirve={:.1}a, rep={:+.2}, evli={}, cocuk={})",
                r.seed, mf.final_name, mf.fight_count(), mf.mayor_terms,
                mf.mean_wealth_rank().unwrap_or(0.0), mf.peak_wealth_cents as f64 / 100.0,
                mf.final_rep, !mf.spouses.is_empty(), mf.children.len()
            )
            .unwrap();
            for c in mf.chronicles.iter().take(5) {
                writeln!(rep, "      kronik: {c}").unwrap();
            }
        }
    }
    writeln!(
        rep,
        "HAVUZ KAVGA KORELASYONLARI (n={}): r(kavga,rk)={:+.4}, r(kavga,sayg)={:+.4}, r(kavga,muhtar)={:+.4}, r(kavga,evli)={:+.4}, r(kavga,satis)={:+.4}",
        f_xs.len(),
        pearson(&f_xs, &f_w),
        pearson(&f_xs, &f_st),
        pearson(&f_xs, &f_may),
        pearson(&f_xs, &f_mar),
        pearson(&f_xs, &f_tr),
    )
    .unwrap();

    // --- BÖLÜM 2C: ZANAAT BİLGİSİ KAYBI VE YENİDEN KEŞİF ---
    writeln!(rep, "\n--- 2C: ZANAAT BILGISI KAYBI VE YENIDEN KESIF ---").unwrap();
    let mut total_ext = 0usize;
    let mut total_zero_app = 0usize;
    let mut total_rec = 0usize;
    let mut dur_sum = 0.0f64;
    let mut max_dur = 0.0f64;
    for r in &results {
        let kl = r.snaps.last().map_or(0, |s| s.knowledge_losses);
        let inv = r.snaps.last().map_or(0, |s| s.inventions);
        let z_ext: Vec<&CraftExtinction> = r.extinctions.iter().filter(|e| e.had_zero_apprentices).collect();
        writeln!(
            rep,
            "S{}: knowledge_losses(usta_olumu)={}, icat={}, gercek_0_usta_olayi={} (0_cirak={})",
            r.seed, kl, inv, r.extinctions.len(), z_ext.len()
        )
        .unwrap();
        for ex in &r.extinctions {
            total_ext += 1;
            if ex.had_zero_apprentices {
                total_zero_app += 1;
            }
            if let Some(ry) = ex.recovered_year {
                total_rec += 1;
                let d = ry - ex.lost_year;
                dur_sum += d;
                max_dur = max_dur.max(d);
            }
            writeln!(
                rep,
                "  * {} kayip={:.1}y -> kesif={:?} (sure={:?}, 0_cirak={}, yeni_usta={:?})",
                ex.craft,
                ex.lost_year,
                ex.recovered_year,
                ex.recovered_year.map(|y| format!("{:.2}y", y - ex.lost_year)),
                ex.had_zero_apprentices,
                ex.first_new_master
            )
            .unwrap();
        }
        // Bilgi kaybı ve icat kronikleri
        for c in r.chronicles.iter().filter(|c| c.text.contains("yavaşladı") || c.text.contains("buldu (")).take(8) {
            writeln!(rep, "    kronik: {}", c.text).unwrap();
        }
    }
    writeln!(
        rep,
        "TOPLAM (5x{years}y): 0-usta olay={total_ext} (0-cirak={total_zero_app}), yeniden_kesif={total_rec}, ort_sure={:.2}y, maks_sure={max_dur:.2}y",
        if total_rec > 0 { dur_sum / total_rec as f64 } else { 0.0 }
    )
    .unwrap();

    // --- BÖLÜM 2D: KENDİLİĞİNDEN ÖRÜNTÜLER ---
    writeln!(rep, "\n--- 2D.1: HANEDANLAR (MUHTARLIK) ---").unwrap();
    for r in &results {
        let mut longest_person = (0u32, String::new());
        let mut cur_p = (u32::MAX, 0u32, String::new());
        let mut longest_surname = (0u32, String::new());
        let mut cur_s = (usize::MAX, 0u32, String::new());
        let mut surname_terms: BTreeMap<usize, u32> = BTreeMap::new();
        let mut parent_child_mayors: Vec<String> = Vec::new();
        let mut mayor_ids: BTreeSet<u32> = BTreeSet::new();

        for (yr, mid, mname, ms, _snap) in &r.mayor_history {
            mayor_ids.insert(*mid);
            *surname_terms.entry(*ms).or_default() += 1;
            if cur_p.0 == *mid {
                cur_p.1 += 1;
            } else {
                cur_p = (*mid, 1, mname.clone());
            }
            if cur_p.1 > longest_person.0 {
                longest_person = (cur_p.1, format!("{} (yıl {} civarı)", cur_p.2, yr));
            }
            if cur_s.0 == *ms {
                cur_s.1 += 1;
            } else {
                cur_s = (*ms, 1, Sim::surname_label(*ms).to_owned());
            }
            if cur_s.1 > longest_surname.0 {
                longest_surname = (cur_s.1, format!("{} (yıl {} civarı)", cur_s.2, yr));
            }
        }
        for &mid in &mayor_ids {
            if let Some(m) = r.people.get(&mid) {
                if let Some(parents) = m.parents {
                    for pid in parents {
                        if mayor_ids.contains(&pid) {
                            let pname = r.people.get(&pid).map_or("?", |x| x.final_name.as_str());
                            let pterms = r.people.get(&pid).map_or(0, |x| x.mayor_terms);
                            parent_child_mayors.push(format!(
                                "{pname}({pterms}d) -> {}({}d, ilk yıl {:?})",
                                m.final_name, m.mayor_terms, m.first_mayor_year
                            ));
                        }
                    }
                }
            }
        }
        let mut top_s: Vec<(usize, u32)> = surname_terms.into_iter().collect();
        top_s.sort_by(|a, b| b.1.cmp(&a.1));
        let top_str: Vec<String> = top_s
            .iter()
            .take(5)
            .map(|(s, c)| format!("{}:{}d", Sim::surname_label(*s), c))
            .collect();
        writeln!(
            rep,
            "S{}: toplam_secim={}, benzersiz_muhtar={}, en_uzun_kisi={}d ({}), en_uzun_soyad={}d ({}), ebeveyn->cocuk_muhtar={}, top_soyad=[{}]",
            r.seed,
            r.mayor_history.len(),
            mayor_ids.len(),
            longest_person.0,
            longest_person.1,
            longest_surname.0,
            longest_surname.1,
            parent_child_mayors.len(),
            top_str.join(", ")
        )
        .unwrap();
        for pc in parent_child_mayors.iter().take(4) {
            writeln!(rep, "    hanedan: {pc}").unwrap();
        }
    }

    writeln!(rep, "\n--- 2D.2: KAN DAVASI ZINCIRLERI ---").unwrap();
    for r in &results {
        let mut pair_fights: BTreeMap<(u32, u32), Vec<u64>> = BTreeMap::new();
        let mut surname_pair_fights: BTreeMap<(usize, usize), BTreeSet<(u32, u32)>> = BTreeMap::new();
        let mut cross_gen_feuds = 0usize;
        for p in r.people.values() {
            for &(day, other) in &p.fights {
                let pair = if p.id < other { (p.id, other) } else { (other, p.id) };
                let v = pair_fights.entry(pair).or_default();
                if !v.contains(&day) {
                    v.push(day);
                }
                if let Some(q) = r.people.get(&other) {
                    if p.final_surname != q.final_surname {
                        let sp = if p.final_surname < q.final_surname {
                            (p.final_surname, q.final_surname)
                        } else {
                            (q.final_surname, p.final_surname)
                        };
                        surname_pair_fights.entry(sp).or_default().insert(pair);
                    }
                }
            }
            // Ebeveyninin kavga ettiği veya küs olduğu kişiyle çocuk da kavga etti mi?
            if let Some(parents) = p.parents {
                let mut parent_enemies = BTreeSet::new();
                for pid in parents {
                    if let Some(pr) = r.people.get(&pid) {
                        for &(_, oid) in &pr.fights {
                            parent_enemies.insert(oid);
                        }
                    }
                }
                if p.fights.iter().any(|&(_, oid)| parent_enemies.contains(&oid)) {
                    cross_gen_feuds += 1;
                }
            }
        }
        let repeat_pairs: Vec<((u32, u32), &Vec<u64>)> = pair_fights
            .iter()
            .filter(|(_, days)| days.len() >= 2)
            .map(|(&k, v)| (k, v))
            .collect();
        let multi_fam: Vec<((usize, usize), usize)> = surname_pair_fights
            .iter()
            .filter(|(_, set)| set.len() >= 2)
            .map(|(&k, s)| (k, s.len()))
            .collect();
        writeln!(
            rep,
            "S{}: benzersiz_kavga_cifti={}, tekrarli_cift(>=2)={}, coklu_aile_ciftleri(>=2)={}, kusak_asan_intikam={}",
            r.seed,
            pair_fights.len(),
            repeat_pairs.len(),
            multi_fam.len(),
            cross_gen_feuds
        )
        .unwrap();
        for ((a, b), days) in repeat_pairs.iter().take(3) {
            let an = r.people.get(a).map_or("?", |x| x.final_name.as_str());
            let bn = r.people.get(b).map_or("?", |x| x.final_name.as_str());
            writeln!(rep, "    tekrarli kavga: {an} <-> {bn} ({} kez, gunler={:?})", days.len(), days).unwrap();
        }
    }

    writeln!(rep, "\n--- 2D.3: DISLANMIS AILELER VE GOCLE AYRILANLAR ---").unwrap();
    for r in &results {
        let departed_p: Vec<&PersonRec> = r.people.values().filter(|p| p.departed).collect();
        let dep_est = departed_p.iter().map(|p| p.estranged_ever.len() as f64).sum::<f64>()
            / departed_p.len().max(1) as f64;
        let dep_rep = departed_p.iter().map(|p| f64::from(p.final_rep)).sum::<f64>()
            / departed_p.len().max(1) as f64;
        let dep_def = departed_p.iter().filter(|p| p.defaults > 0).count();
        let dep_conv = departed_p.iter().filter(|p| p.convictions > 0).count();
        let mut most_est: Vec<&PersonRec> = r.people.values().collect();
        most_est.sort_by(|a, b| b.estranged_ever.len().cmp(&a.estranged_ever.len()));
        let top_est = most_est.first().map(|p| {
            format!(
                "{} (kusme={}, rep={:+.2}, hile={}, kavga={}, hapis={}, ayrildi={})",
                p.final_name, p.estranged_ever.len(), p.final_rep, p.sales_cheated, p.fight_count(), p.convictions, p.departed
            )
        });
        writeln!(
            rep,
            "S{}: ayrilan_kisi={} ({} hane kronigi), ort_kusme={dep_est:.1}, ort_rep={dep_rep:+.3}, temerrutlu={dep_def}, sabikali={dep_conv} | en_dislanan={:?}",
            r.seed,
            departed_p.len(),
            r.departed_chronicles.len(),
            top_est
        )
        .unwrap();
        for dc in r.departed_chronicles.iter().take(3) {
            writeln!(rep, "    ayrilis: {dc}").unwrap();
        }
    }

    writeln!(rep, "\n--- 2D.4: GOCLE GELEN AILELERIN YUKSELISI ---").unwrap();
    for r in &results {
        let imms: Vec<&PersonRec> = r
            .people
            .values()
            .filter(|p| p.origin == Origin::Immigrant && p.max_age_years >= 25.0)
            .collect();
        let imm_ids: BTreeSet<u32> = r
            .people
            .values()
            .filter(|p| p.origin == Origin::Immigrant)
            .map(|p| p.id)
            .collect();
        let imm_children: Vec<&PersonRec> = r
            .people
            .values()
            .filter(|p| {
                p.origin == Origin::Born
                    && p.max_age_years >= 25.0
                    && p.parents.is_some_and(|ps| ps.iter().any(|id| imm_ids.contains(id)))
            })
            .collect();
        let imm_top10 = imms.iter().filter(|p| p.mean_wealth_rank().is_some_and(|x| x >= 0.90)).count();
        let imm_mayors: Vec<&PersonRec> = imms.iter().copied().filter(|p| p.mayor_terms > 0).collect();
        let imm_ch_top10 = imm_children.iter().filter(|p| p.mean_wealth_rank().is_some_and(|x| x >= 0.90)).count();
        let imm_ch_mayors: Vec<&PersonRec> = imm_children.iter().copied().filter(|p| p.mayor_terms > 0).collect();
        let imm_invs: Vec<&PersonRec> = imms
            .iter()
            .chain(imm_children.iter())
            .copied()
            .filter(|p| !p.inventions.is_empty())
            .collect();
        writeln!(
            rep,
            "S{}: gocmen_yetiskin={} (top10={}, muhtar={}) | gocmen_cocugu={} (top10={}, muhtar={}) | icat={}",
            r.seed,
            imms.len(),
            imm_top10,
            imm_mayors.len(),
            imm_children.len(),
            imm_ch_top10,
            imm_ch_mayors.len(),
            imm_invs.len()
        )
        .unwrap();
        for m in imm_mayors.iter().chain(imm_ch_mayors.iter()).take(2) {
            writeln!(
                rep,
                "    gocmen yukselis: {} (origin={:?}, ilk_gun={}, muhtar={}d, rk={:.2}, zirve={:.1}a, icat={:?})",
                m.final_name, m.origin, m.first_seen_day, m.mayor_terms,
                m.mean_wealth_rank().unwrap_or(0.0), m.peak_wealth_cents as f64 / 100.0, m.inventions
            )
            .unwrap();
            for c in m.chronicles.iter().take(4) {
                writeln!(rep, "      kronik: {c}").unwrap();
            }
        }
    }

    writeln!(rep, "\n--- 2D.5: SALGIN SONRASI TOPLUMSAL DEGISIM ---").unwrap();
    for r in &results {
        writeln!(rep, "S{}: ciddi salgin yili sayisi={}", r.seed, r.outbreak_events.len()).unwrap();
        for &(yr, cases, deaths) in r.outbreak_events.iter().take(4) {
            let b_idx = yr.saturating_sub(1) as usize;
            let a_idx = (yr + 5).min(years) as usize;
            if let (Some(sb), Some(sa)) = (r.snaps.get(b_idx), r.snaps.get(a_idx)) {
                writeln!(
                    rep,
                    "  Y{yr} ({cases} vaka, {deaths} olum): pop {}->{}, ort_servet {:.1}->{:.1}, hane_gini {:.3}->{:.3}, baglilik(pers) {:.3}->{:.3}, sosyal(pers) {:.3}->{:.3}, sabir(pers) {:.3}->{:.3}",
                    sb.pop, sa.pop, sb.mean_wealth, sa.mean_wealth,
                    sb.household_gini, sa.household_gini,
                    sb.personality[10], sa.personality[10],
                    sb.personality[6], sa.personality[6],
                    sb.personality[2], sa.personality[2],
                )
                .unwrap();
            }
        }
    }

    writeln!(rep, "\n--- 2D.6: KUSAKLAR BOYUNCA GENOM & KISILIK KAYMASI (Y0 -> Y200) ---").unwrap();
    for k in 0..12 {
        let mut diffs = Vec::new();
        let mut y0_sum = 0.0;
        let mut y2_sum = 0.0;
        for r in &results {
            let v0 = r.snaps[0].genome[k];
            let v2 = r.snaps.last().unwrap().genome[k];
            y0_sum += v0;
            y2_sum += v2;
            diffs.push(v2 - v0);
        }
        let pos_cnt = diffs.iter().filter(|&&d| d > 0.0).count();
        let p_note = if k < 11 {
            let p0 = results.iter().map(|r| r.snaps[0].personality[k]).sum::<f64>() / 5.0;
            let p2 = results.iter().map(|r| r.snaps.last().unwrap().personality[k]).sum::<f64>() / 5.0;
            format!(" | pers: {p0:.3} -> {p2:.3} ({:+.3})", p2 - p0)
        } else {
            String::new()
        };
        writeln!(
            rep,
            "  {:12}: gen {:.3} -> {:.3} ({:+.4}, +yon={}/5, tohumlar={:+.3?}){p_note}",
            GENOME_LABELS[k],
            y0_sum / 5.0,
            y2_sum / 5.0,
            (y2_sum - y0_sum) / 5.0,
            pos_cnt,
            diffs
        )
        .unwrap();
    }

    writeln!(rep, "\n--- 2D.7 & 2D.8: MAHALLE KUMELESMESI & KUS BLOKLARI ---").unwrap();
    for r in &results {
        for sp in &r.spatials {
            writeln!(
                rep,
                "S{} Y{:3}: ayni_soyad_mesafe={:.1} vs farkli={:.1} | r(servet,pazar_mesafe)={:+.3} | yakin_guven={:+.3} vs uzak={:+.3} | kus_kenar={} bilesen={} en_buyuk={} max_deg={} ucgen={} | dost_kenar={} cc={:.3} en_buyuk={}",
                r.seed, sp.year, sp.same_surname_dist, sp.diff_surname_dist,
                sp.wealth_market_corr, sp.near_trust, sp.far_trust,
                sp.estranged_edges, sp.estranged_components, sp.estranged_largest_comp,
                sp.estranged_max_deg, sp.estranged_triangles,
                sp.friend_edges, sp.friend_clustering, sp.friend_largest_comp
            )
            .unwrap();
        }
    }

    writeln!(rep, "\n--- 2D.9: MESLEK SOYLARI (BABADAN/ANNEDEN COCUGA) ---").unwrap();
    let mut career_same = [0u64; 16];
    let mut career_tot = [0u64; 16];
    let mut child_career_dist = [0u64; 16];
    let mut pair_total = 0u64;
    let mut pair_same = 0u64;
    let mut pair_either_parent = 0u64;
    let mut child_with_parents = 0u64;

    for r in &results {
        for ch in r.people.values() {
            let Some(cc) = ch.primary_career() else { continue };
            let Some(parents) = ch.parents else { continue };
            let mut matched_any = false;
            let mut valid_p = false;
            for pid in parents {
                if let Some(pr) = r.people.get(&pid) {
                    if let Some(pc) = pr.primary_career() {
                        valid_p = true;
                        pair_total += 1;
                        career_tot[pc] += 1;
                        child_career_dist[cc] += 1;
                        if pc == cc {
                            pair_same += 1;
                            career_same[pc] += 1;
                            matched_any = true;
                        }
                    }
                }
            }
            if valid_p {
                child_with_parents += 1;
                if matched_any {
                    pair_either_parent += 1;
                }
            }
        }
    }
    let baseline: f64 = child_career_dist
        .iter()
        .map(|&c| {
            let p = c as f64 / pair_total.max(1) as f64;
            p * p
        })
        .sum();
    writeln!(
        rep,
        "HAVUZ (ebeveyn-cocuk cifti={pair_total}): ayni_meslek={pair_same} ({:.1}% vs rastgele taban {:.1}%) | iki ebeveynden biriyle ayni={pair_either_parent}/{child_with_parents} ({:.1}%)",
        pair_same as f64 / pair_total.max(1) as f64 * 100.0,
        baseline * 100.0,
        pair_either_parent as f64 / child_with_parents.max(1) as f64 * 100.0,
    )
    .unwrap();
    for k in 0..16 {
        if career_tot[k] >= 10 {
            let obs = career_same[k] as f64 / career_tot[k] as f64 * 100.0;
            let base = child_career_dist[k] as f64 / pair_total.max(1) as f64 * 100.0;
            writeln!(
                rep,
                "  {:12}: ayni={:4}/{:4} ({:5.1}% vs taban {:4.1}%, oran {:.2}x)",
                career_label(k),
                career_same[k],
                career_tot[k],
                obs,
                base,
                if base > 0.01 { obs / base } else { 0.0 }
            )
            .unwrap();
        }
    }

    // --- BÖLÜM 2E: 5 TOHUM IRAKSAMA ÖZETİ ---
    writeln!(rep, "\n--- 2E: AYNI BASLANGIC DUZENI, FARKLI TARIHLER (TOHUM 1..5, YIL {years}) ---").unwrap();
    for r in &results {
        let sf = r.snaps.last().unwrap();
        let mut s_counts: BTreeMap<usize, usize> = BTreeMap::new();
        for p in r.people.values() {
            if p.death_day.is_none() && !p.departed {
                *s_counts.entry(p.final_surname).or_default() += 1;
            }
        }
        let mut top_fam: Vec<(usize, usize)> = s_counts.into_iter().collect();
        top_fam.sort_by(|a, b| b.1.cmp(&a.1));
        let fam_str: Vec<String> = top_fam
            .iter()
            .take(3)
            .map(|(s, c)| format!("{}({})", Sim::surname_label(*s), c))
            .collect();
        writeln!(
            rep,
            "S{}: pop=[{}..{}]->{}, hane={}, ort_servet={:.1}, hane_gini={:.3}, kavga={}, kusme={}, barisma={}, protesto={}, erken_secim={}, icat={}, bilgi_kaybi={}, ciddi_salgin={}, kervan={} (denge={:+.1}a), suru={:.1}, baskin_soyad=[{}]",
            r.seed,
            r.final_min_pop,
            r.final_max_pop,
            sf.pop,
            sf.homes,
            sf.mean_wealth,
            sf.household_gini,
            sf.fights,
            sf.estrangements,
            sf.reconciliations,
            sf.protests,
            sf.snap_elections,
            sf.inventions,
            sf.knowledge_losses,
            sf.serious_outbreaks,
            sf.caravan_visits,
            r.final_trade_balance_cents as f64 / 100.0,
            sf.livestock,
            fam_str.join(", "),
        )
        .unwrap();
        // İlk 40 yılın kırılma noktası kronikleri
        writeln!(rep, "  [Dallanma kronikleri S{}]", r.seed).unwrap();
        for c in r
            .chronicles
            .iter()
            .filter(|c| {
                c.day <= 50 * u64::from(DAYS_PER_YEAR)
                    && (c.text.contains("zimmet")
                        || c.text.contains("protesto")
                        || c.text.contains("Olağanüstü")
                        || c.text.contains("Salgın sona erdi")
                        || c.text.contains("buldu (")
                        || c.text.contains("yavaşladı")
                        || c.text.contains("Kış darlık")
                        || c.text.contains("Bu kış darlık"))
            })
            .take(10)
        {
            writeln!(rep, "    * {}", c.text).unwrap();
        }
    }

    // --- SEÇKİN GERÇEK KRONİK ALINTILARI ---
    writeln!(rep, "\n--- SECKIN GERCEK KRONIK ALINTILARI (5 TOHUM) ---").unwrap();
    for r in &results {
        writeln!(rep, "=== Tohum {} ===", r.seed).unwrap();
        let cats: [(&str, fn(&str) -> bool); 8] = [
            ("Kış hilesi", |s| s.contains("Bu kış darlık")),
            ("Zimmet/Kâtip", |s| s.contains("zimmet")),
            ("Protesto/Erken seçim", |s| s.contains("protesto") || s.contains("Olağanüstü")),
            ("Kavga/Barışma", |s| s.contains("kavgaya tutuştu") || s.contains("aracılığıyla barıştı")),
            ("Kişilik dönüşümü", |s| s.contains("Eşini kaybettikten") || s.contains("hâle geldi") || s.contains("davranmaya başladı")),
            ("İcat/Bilgi kaybı", |s| s.contains("buldu (") || s.contains("yavaşladı")),
            ("Salgın/Şifacı", |s| s.contains("Salgın sona erdi") || s.contains("salgında")),
            ("Kıskançlık/Göç", |s| s.contains("homurdanmaya") || s.contains("kasabadan ayrıldı")),
        ];
        for (label, pred) in cats {
            let mut shown = 0;
            for c in &r.chronicles {
                if pred(&c.text) {
                    writeln!(rep, "  [{label}] {}", c.text).unwrap();
                    shown += 1;
                    if shown >= 2 {
                        break;
                    }
                }
            }
        }
    }

    fighter_csv.flush().unwrap();
    cheat_csv.flush().unwrap();
    rep.flush().unwrap();
    println!("Tamamlandi! CSV'ler docs/analiz/ altinda, detaylar target-analiz/analiz_ham_rapor.txt icinde.");
    Ok(())
}

fn main() -> std::process::ExitCode {
    let mut args = std::env::args().skip(1);
    let mut mode = String::from("--hayvan");
    let mut out = String::from("docs/analiz/hayvan_seyir.csv");
    let mut years = 150u32;
    let mut years_set = false;
    while let Some(a) = args.next() {
        match a.as_str() {
            "--hayvan" | "--tam" => mode = a,
            "--out" => {
                if let Some(p) = args.next() {
                    out = p;
                }
            }
            "--years" => {
                if let Some(y) = args.next().and_then(|v| v.parse().ok()) {
                    years = y;
                    years_set = true;
                }
            }
            _ => {
                eprintln!("Bilinmeyen argüman: {a}");
                return std::process::ExitCode::FAILURE;
            }
        }
    }
    if mode == "--tam" && !years_set {
        years = 200;
    }
    let res = match mode.as_str() {
        "--hayvan" => run_hayvan(&out, years),
        "--tam" => run_tam(years),
        _ => Err(format!("Bilinmeyen kip: {mode}")),
    };
    match res {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("Hata: {e}");
            std::process::ExitCode::FAILURE
        }
    }
}

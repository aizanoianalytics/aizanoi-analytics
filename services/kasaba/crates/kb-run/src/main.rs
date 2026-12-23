//! Başsız kasaba koşusu: aynı checkpoint düzeni, yıllık CSV, tam kronik.
use kb_core::{Sim, Stats, TownStats, TICKS_PER_YEAR};
use kb_run::{save_dir, Result, StepOutcome, Timeline, DAY};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

struct Options {
    seed: u64,
    years: u64,
    days: u64,
    save_every: u64,
    dir: PathBuf,
    realtime: f64,
    serve_dir: Option<PathBuf>,
    admin_token_file: Option<PathBuf>,
    csv: Option<PathBuf>,
    chronicle: Option<PathBuf>,
    bots: Vec<PathBuf>,
    /// Güç/zanaat/kültür yasaları kapalı eski taban.
    plain: bool,
}

fn parse(mut args: impl Iterator<Item = String>) -> Result<Option<Options>> {
    let mut opts = Options {
        seed: 1,
        years: 0,
        days: 0,
        save_every: 1,
        dir: PathBuf::new(),
        realtime: 0.0,
        serve_dir: None,
        admin_token_file: None,
        csv: None,
        chronicle: None,
        bots: Vec::new(),
        plain: false,
    };
    let mut dir_set = false;
    while let Some(arg) = args.next() {
        let mut value = || args.next().ok_or_else(|| format!("{arg}: değer eksik"));
        let invalid = || format!("{arg}: geçersiz değer");
        match arg.as_str() {
            "--help" | "-h" => return Ok(None),
            "--yalin" => opts.plain = true,
            "--seed" => opts.seed = value()?.parse().map_err(|_| invalid())?,
            "--years" => opts.years = value()?.parse().map_err(|_| invalid())?,
            "--days" => opts.days = value()?.parse().map_err(|_| invalid())?,
            "--save-every-days" => {
                opts.save_every = value()?
                    .parse()
                    .ok()
                    .filter(|&n| n > 0)
                    .ok_or_else(invalid)?;
            }
            "--dir" => {
                opts.dir = value()?.into();
                dir_set = true;
            }
            "--realtime" => {
                opts.realtime = value()?
                    .parse()
                    .ok()
                    .filter(|&x: &f64| x > 0.0 && (6.0 * x).is_finite())
                    .ok_or_else(invalid)?;
            }
            "--serve-dir" => {
                opts.serve_dir = Some(value()?.into());
            }
            "--admin-token-file" => {
                opts.admin_token_file = Some(value()?.into());
            }
            "--csv" => opts.csv = Some(value()?.into()),
            "--chronicle" => opts.chronicle = Some(value()?.into()),
            "--bots" => {
                let list: String = value()?;
                opts.bots = list
                    .split(',')
                    .filter(|s| !s.is_empty())
                    .map(PathBuf::from)
                    .collect();
                if opts.bots.is_empty() {
                    return Err("--bots: en az bir .wasm ver".into());
                }
            }
            _ => return Err(format!("Bilinmeyen seçenek: {arg}").into()),
        }
    }
    // Both --serve-dir and --admin-token-file must be provided together, or neither
    if opts.serve_dir.is_some() != opts.admin_token_file.is_some() {
        return Err("--serve-dir ve --admin-token-file ikisi de ya da hiçbirini belirtmelidir.".into());
    }
    if !dir_set {
        opts.dir = save_dir(opts.seed);
    }
    if opts.years == 0 && opts.days == 0 && opts.realtime <= 0.0 {
        return Err("süre yok: --years, --days ya da --realtime ver".into());
    }
    Ok(Some(opts))
}

const HELP: &str = "kb-run [--seed N] [--years N] [--days N] [--save-every-days N] [--dir KLASÖR]\n        [--realtime HIZ] [--csv DOSYA] [--chronicle DOSYA] [--bots a.wasm,b.wasm] [--yalin]\n--yalin: güç/zanaat/kültür yasaları kapalı eski taban (varsayılan: tam kasaba).\nAylarca açık kalabilir: kb-run --seed 1 --realtime 1\nTurnuva: kb-run --bots bots/a.wasm,bots/b.wasm --seed 1 --years 100";

fn csv_header() -> &'static str {
    "year,day,population,births,deaths,arrivals,departures,mean_wealth,gini,mean_trust,\
     forest,fish,bread_price,work_days,trades,winter_hunger,other_hunger,treasury,\
     mayor,elections,mayor_changes,sick,infections,disease_deaths,quarantine,tax_rate,\
     livestock,caravan_visits,trade_balance_cents,external_coins,household_gini,adult_gini,\
     top10_share,wealth_mobility,active_professions\n"
}

fn csv_row(sim: &Sim) -> String {
    let s: Stats = sim.stats();
    let t: TownStats = sim.town_stats();
    let esc = t.mayor.unwrap_or_default().replace(',', ";");
    format!(
        "{},{},{},{},{},{},{},{:.2},{:.4},{:.4},{:.3},{:.3},{:.2},{},{},{:.1},{:.1},{},{},\
         {},{},{},{},{},{},{:.2},{:.1},{},{},{},{:.4},{:.4},{:.4},{:.4},{}\n",
        s.year,
        sim.tick() / DAY,
        s.population,
        s.events.births,
        s.events.deaths,
        s.events.arrivals,
        s.events.departures,
        s.mean_wealth,
        s.gini,
        s.mean_trust,
        s.forest,
        s.fish,
        s.bread_price,
        s.work_days,
        s.trades,
        s.winter_hunger,
        s.other_hunger,
        t.treasury_cents,
        esc,
        t.elections,
        t.mayor_changes,
        t.sick,
        t.infections,
        t.disease_deaths,
        t.quarantine as u8,
        t.tax_rate,
        t.livestock,
        t.caravan_visits,
        t.trade_balance_cents,
        t.external_coins_cents,
        t.household_gini,
        t.adult_gini,
        t.top10_share,
        t.wealth_mobility,
        t.active_professions
    )
}

fn write_chronicle(path: &Path, time: &Timeline) -> Result<()> {
    let mut out = String::new();
    for e in &time.chronicle {
        let day = e.tick / DAY;
        out.push_str(&format!("{}. gün: {}\n", day + 1, e.text));
    }
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent)?;
    }
    let mut temp = path.as_os_str().to_os_string();
    temp.push(format!(".{}.tmp", std::process::id()));
    fs::write(&temp, out)?;
    fs::rename(&temp, path)?;
    Ok(())
}

fn append_csv(path: &Path, sim: &Sim) -> Result<()> {
    let fresh = !path.exists();
    let mut file = OpenOptions::new().create(true).append(true).open(path)?;
    if fresh {
        file.write_all(csv_header().as_bytes())?;
    }
    file.write_all(csv_row(sim).as_bytes())?;
    file.sync_all()?;
    Ok(())
}

struct Runner {
    time: Timeline,
    dir: PathBuf,
    serve_dir: PathBuf,
    save_every: u64,
    csv: PathBuf,
    chronicle: PathBuf,
    next_year: u64,
    admin_token: String,
}

impl Runner {
    fn open(opts: &Options) -> Result<Self> {
        fs::create_dir_all(&opts.dir)?;
        let auto = opts.dir.join(kb_run::AUTO);
        // In realtime mode, initialize durable checkpoint if absent (first live state)
        let time = if auto.exists() {
            Timeline::load(&auto)?
        } else if opts.plain {
            Timeline::with_switches(opts.seed, kb_core::LawSwitches::default())
        } else {
            Timeline::new(opts.seed)
        };
        if time.sim().seed() != opts.seed {
            return Err(format!(
                "{} başka tohuma ait ({}), --seed {} ile uyuşmuyor",
                auto.display(),
                time.sim().seed(),
                opts.seed
            )
            .into());
        }
        // Canonicalize serve dir after create (realtime only, both-or-neither option)
        let serve_dir = if let Some(ref sd) = opts.serve_dir {
            fs::create_dir_all(sd)?;
            sd.canonicalize()?
        } else {
            opts.dir.clone()
        };
        let csv = opts
            .csv
            .clone()
            .unwrap_or_else(|| opts.dir.join(format!("stats_{}.csv", opts.seed)));
        let chronicle = opts
            .chronicle
            .clone()
            .unwrap_or_else(|| opts.dir.join(format!("chronicle_{}.txt", opts.seed)));
        // Load admin token once from file, safely fail closed empty
        let admin_token = if let Some(ref tf) = opts.admin_token_file {
            let content = std::fs::read_to_string(tf)
                .map_err(|e| format!("token dosyası okunamıyor: {}", e))?;
            let trimmed = content.trim();
            if trimmed.is_empty() {
                return Err("token dosyası boş".into());
            }
            trimmed.to_string()
        } else {
            String::new()
        };
        let next_year = time.sim().tick() / TICKS_PER_YEAR;
        Ok(Self {
            time,
            dir: opts.dir.clone(),
            save_every: opts.save_every,
            csv,
            chronicle,
            next_year,
            serve_dir,
            admin_token,
        })
    }
    fn save_day(&mut self) -> Result<()> {
        // Başsız koşu "bakış" sayılmaz: görülen tik (seen) korunur,
        // böylece izleyici açıldığında "ben yokken" özeti çıkar.
        self.time.autosave(&self.dir)
    }
    fn run_day(&mut self) -> Result<()> {
        let tick = self.time.sim().tick();
        let target = tick.checked_add(DAY - tick % DAY).ok_or("tik sınırı")?;
        self.step_checked(target)?;
        let day = self.time.sim().tick() / DAY;
        if day % self.save_every == 0 {
            self.save_day()?;
        }
        self.note_year()
    }
    /// Tikleri hedefe kadar ilerlet; oyuncu kararı bekliyorsa açıklamalı hata ver.
    /// Kayıt yazmaz: gün/yıl defteri çağırana aittir.
    fn step_checked(&mut self, target: u64) -> Result<()> {
        match self.time.advance_to(target) {
            StepOutcome::Advanced => Ok(()),
            StepOutcome::AwaitingInput => {
                let sim = self.time.sim();
                let prompt = sim.player_prompt().map_or_else(
                    || format!("kişi {:?}", sim.player_active()),
                    |p| format!("kişi {} — {:?}: {} {}", p.person_id, p.kind, p.title, p.subtitle),
                );
                return Err(format!("tik {}: oyuncu kararı bekleniyor ({prompt}). Kaydı kb-view ile açıp yanıtlayın.", sim.tick()).into());
            }
            StepOutcome::Stalled => {
                return Err(format!("tik {}: simülasyon ilerlemedi", self.time.sim().tick()).into());
            }
        }
    }
    fn note_year(&mut self) -> Result<()> {
        let year = self.time.sim().tick() / TICKS_PER_YEAR;
        while self.next_year < year {
            self.time.save_year(&self.dir)?;
            write_chronicle(&self.chronicle, &self.time)?;
            append_csv(&self.csv, self.time.sim())?;
            self.next_year += 1;
        }
        Ok(())
    }
    fn flush(&mut self) -> Result<()> {
        self.save_day()?;
        write_chronicle(&self.chronicle, &self.time)
    }
}

fn main() {
    let opts = match parse(std::env::args().skip(1)) {
        Ok(Some(o)) => o,
        Ok(None) => {
            println!("{HELP}");
            return;
        }
        Err(e) => {
            eprintln!("{e}\n{HELP}");
            std::process::exit(2);
        }
    };
    if !opts.bots.is_empty() {
        if opts.years == 0 {
            eprintln!("turnuva --years ister");
            std::process::exit(2);
        }
        if let Err(e) = tournament(&opts) {
            eprintln!("turnuva: {e}");
            std::process::exit(1);
        }
        return;
    }
    let mut run = match Runner::open(&opts) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("açılış: {e}");
            std::process::exit(1);
        }
    };
    if opts.years > 0 || opts.days > 0 {
        let end = opts
            .years
            .checked_mul(TICKS_PER_YEAR)
            .and_then(|y| opts.days.checked_mul(DAY).and_then(|d| y.checked_add(d)))
            .and_then(|delta| run.time.sim().tick().checked_add(delta))
            .unwrap_or_else(|| {
                eprintln!("koşu: hedef tik taştı");
                std::process::exit(2);
            });
        while run.time.sim().tick() < end {
            if let Err(e) = run.run_day() {
                eprintln!("koşu: {e}");
                std::process::exit(1);
            }
        }
    } else {
        // Gerçek zamanlı: 1x = 6 tik/sn. Günlük kayıt sayesinde kapat-aç güvenli.
        let rate = 6.0 * opts.realtime;
        let mut acc = 0.0;
        let mut last = Instant::now();
        let mut day = run.time.sim().tick() / DAY;
        let mut save_failures: u32 = 0;
        let mut last_save_try: Option<Instant> = None;
        let mut last_poll = Instant::now();
        loop {
            if !run.admin_token.is_empty() && last_poll.elapsed() >= Duration::from_millis(500) {
                if let Err(e) = kb_run::admin_bridge::poll(
                    &run.serve_dir,
                    &run.admin_token,
                    &mut run.time,
                    &run.dir.join(kb_run::AUTO),
                ) {
                    eprintln!("admin bridge poll error: {e}");
                    std::process::exit(1);
                }
                last_poll = Instant::now();
            }
            acc += last.elapsed().as_secs_f64() * rate;
            last = Instant::now();
            // Bir seferce en fazla bir gün; bekleyen kayıtta hız ne olursa olsun hemen dene.
            let tick = run.time.sim().tick();
            let steps = (acc.floor() as u64).min(DAY - tick % DAY);
            if steps == 0 && !run.time.sim().player_is_waiting() {
                std::thread::sleep(Duration::from_millis(5));
                continue;
            }
            acc -= steps as f64;
            let target = tick.saturating_add(steps.max(1));
            if target == tick {
                eprintln!("koşu: tik sınırı");
                std::process::exit(1);
            }
            if let Err(e) = run.step_checked(target) {
                eprintln!("koşu: {e}");
                std::process::exit(1);
            }
            let now = run.time.sim().tick() / DAY;
            if now == day {
                continue;
            }
            let backoff_ok = if save_failures < 2 {
                true
            } else {
                let wait = Duration::from_secs((5u64 << (save_failures - 2).min(4)).min(60));
                last_save_try.is_none_or(|t| t.elapsed() >= wait)
            };
            if now % run.save_every == 0 {
                if backoff_ok {
                    last_save_try = Some(Instant::now());
                    match run.save_day() {
                        Ok(()) => {
                            save_failures = 0;
                            day = now;
                        }
                        Err(e) => {
                            save_failures = save_failures.saturating_add(1);
                            eprintln!("kayıt: {e}");
                        }
                    }
                }
            } else {
                day = now;
            }
            if backoff_ok {
                if let Err(e) = run.note_year() {
                    save_failures = save_failures.saturating_add(1);
                    last_save_try = Some(Instant::now());
                    eprintln!("yıllık: {e}");
                }
            }
        }
    }
    if let Err(e) = run.flush() {
        eprintln!("kapanış: {e}");
        std::process::exit(1);
    }
    println!(
        "bitti: tohum {} gün {} (yıl {})",
        opts.seed,
        run.time.sim().tick() / DAY,
        run.time.sim().tick() / TICKS_PER_YEAR
    );
}

/// Hane botu turnuvası: kurucu haneler botlara eşit dağıtılır, yıl yıl
/// koşulur, bot başına tablo basılır. Hane-bot eşleşmesi ilk dağılımla
/// sabitlenir (evlilik/göç botu değiştirir, rapor ilk haneye yazar).
fn tournament(opts: &Options) -> Result<()> {
    use kb_core::HouseholdBot;
    use std::sync::Arc;

    let n = opts.bots.len();
    let mut files = Vec::new();
    let mut bots: Vec<Arc<dyn HouseholdBot>> = Vec::new();
    for p in &opts.bots {
        let b = kb_bot::WasmBot::load_file(p)?;
        files.push(format!("{} ({} ayar)", b.name(), b.param_count()));
        bots.push(Arc::new(b));
    }
    if n > 16 {
        return Err(format!("turnuva en çok 16 bot destekler ({n} verildi)").into());
    }
    let mut sim = if opts.plain {
        Sim::new(opts.seed)
    } else {
        Sim::new_with_switches(opts.seed, kb_core::LawSwitches::town())
    };
    let mut id_to_bi = std::collections::BTreeMap::new();
    for h in 0..16 {
        let bi = h % n;
        sim.register_bot(h, bots[bi].clone());
        if let Some(id) = sim.home_bot_id(h) {
            id_to_bi.insert(id, bi);
        }
    }
    let home_bi = |s: &Sim, h: usize| -> Option<usize> {
        s.home_bot_id(h).and_then(|id| id_to_bi.get(&id).copied())
    };
    let mut person_years = vec![0u64; n];
    let mut mayor_years = vec![0u64; n];
    for y in 0..opts.years {
        sim.run_days(kb_core::DAYS_PER_YEAR);
        let s = sim.stats();
        eprintln!(
            "yıl {:3}: nüfus {:3} doğum {:3} ölüm {:3} gelen {:3} giden {:3} servet {:.1} güven {:.3} işlem {} hile {:.1}% borç {}/{}",
            y + 1,
            s.population,
            s.events.births,
            s.events.deaths,
            s.events.arrivals,
            s.events.departures,
            s.mean_wealth * f64::from(kb_core::PRICE_TO_AKCE),
            s.mean_trust,
            s.trades,
            sim.town_stats().cheat_rate * 100.,
            sim.town_stats().loans,
            sim.town_stats().defaults,
        );
        let mut pop = vec![0u64; n];
        for p in sim.people() {
            if let Some(bi) = home_bi(&sim, p.home) {
                pop[bi] += 1;
            }
        }
        for (bi, p) in pop.into_iter().enumerate() {
            person_years[bi] += p;
        }
        if let Some(mid) = sim.town_stats().mayor_id {
            if let Some(p) = sim.people().iter().find(|p| p.id == mid) {
                if let Some(bi) = home_bi(&sim, p.home) {
                    mayor_years[bi] += 1;
                }
            }
        }
    }
    println!(
        "turnuva: tohum {} yıl {} bot {}",
        opts.seed,
        opts.years,
        files.join(" | ")
    );
    println!("bot | torun | kişi-yıl | servet | itibar | muhtar-yıl | hile/yakalanma | hapis | hata");
    for bi in 0..n {
        let (mut torun, mut coins, mut rep, mut rep_n) = (0, 0, 0.0f32, 0);
        let (mut cheat, mut caught, mut jail, mut err) = (0, 0, 0, 0);
        for h in 0..sim.home_count() {
            if home_bi(&sim, h) != Some(bi) {
                continue;
            }
            let s = sim.home_summary(h);
            let c = sim.home_counters(h);
            torun += s.descendants;
            coins += s.coins_cents;
            rep += s.reputation * s.members as f32;
            rep_n += s.members;
            cheat += c.cheats;
            caught += c.caught_cheats;
            jail += c.jail_terms;
            err += sim.bot_errors(h);
        }
        println!(
            "{} | {} | {} | {:.1} | {:.3} | {} | {}/{} | {} | {}",
            files[bi],
            torun,
            person_years[bi],
            kb_core::kurus_to_akce(coins),
            if rep_n > 0 { rep / rep_n as f32 } else { 0. },
            mayor_years[bi],
            cheat,
            caught,
            jail,
            err,
        );
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audit_pending_keeps_checkpoint() -> Result<()> {
        let dir = std::env::temp_dir().join(format!("kb-run-pending-{}", std::process::id()));
        if dir.exists() {
            fs::remove_dir_all(&dir)?;
        }
        fs::create_dir(&dir)?;
        let mut time = Timeline::new(19);
        time.sim().player_enqueue(kb_core::PlayerCommand::Input(
            kb_core::PlayerInputKind::Possess { person_id: 1 },
        ));
        time.advance_to(DAY);
        assert!(
            time.sim().player_is_waiting(),
            "bekleme yok: tik={}",
            time.sim().tick()
        );
        time.autosave(&dir)?;
        let path = dir.join(kb_run::AUTO);
        let before = fs::read(&path)?;
        let mut opts = parse(["--days", "1", "--seed", "19"].into_iter().map(String::from))?.unwrap();
        opts.dir = dir.clone();
        let mut run = Runner::open(&opts)?;
        let error = run.run_day().unwrap_err().to_string();
        assert!(error.contains("kişi 1") && error.contains("ElectionCandidacy"), "{error}");
        assert_eq!(fs::read(path)?, before);
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}
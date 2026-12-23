//! Gerçek simülasyon kaynağı: `kb_core::Sim` + checkpoint zaman çizelgesi.
use crate::panels::{
    bar, pct, AwayInfo, ChronicleActor, ChronicleItem, Details, LedgerBadgeRow, LedgerSummary,
    NeedEntry, NeedIcon, Row, Section, StatsDay, StoryLine, TraitEntry, TrustRow,
};
use crate::SnapshotSource;
use kb_core::{economy::Good, person::Job};
use kb_core::{PersonDetail, Snapshot, TownStats, TICKS_PER_YEAR};
use kb_run::{save_dir, Sample, Seen, Timeline, DAY};
use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::path::PathBuf;

#[cfg(not(target_arch = "wasm32"))]
type Clock = std::time::Instant;
#[cfg(target_arch = "wasm32")]
type Clock = f64;

#[cfg(not(target_arch = "wasm32"))]
fn clock_now() -> Clock {
    Clock::now()
}
#[cfg(target_arch = "wasm32")]
fn clock_now() -> Clock {
    macroquad::time::get_time()
}

const HISTORY_CAP: usize = 120;

#[derive(Clone, Copy)]
struct P1Sample {
    personality_std: f32,
    genome_personality_diff: f32,
    spouse_convergence: f32,
    mean_friends: f32,
    mean_needs: [f32; 6],
}

impl P1Sample {
    fn from_stats(st: &kb_core::Stats) -> Self {
        Self {
            personality_std: st.personality_std as f32,
            genome_personality_diff: st.genome_personality_diff as f32,
            spouse_convergence: st.spouse_convergence as f32,
            mean_friends: st.mean_friends as f32,
            mean_needs: std::array::from_fn(|i| st.mean_needs[i] as f32),
        }
    }
}

pub struct Live {
    time: RefCell<Timeline>,
    p1_by_day: RefCell<BTreeMap<u64, P1Sample>>,
    out_dir: Option<PathBuf>,
    watch_dir: Option<PathBuf>,
    watch_mtime: RefCell<Option<std::time::SystemTime>>,
    last_poll: RefCell<Clock>,
    last_day: Cell<u64>,
    last_year: Cell<u64>,
    quiet: Cell<bool>,
    readonly: bool,
    /// Hızlı sarma başladığında alınan örnek ("sen yokken" karşılaştırması).
    ff_mark: RefCell<Option<Sample>>,
    /// Pahalı Aile Defteri önbelleği (10): kişi kimliği -> (kronik sayacı, defter).
    ledger_cache: RefCell<BTreeMap<u32, (u64, Option<kb_core::FamilyLedger>)>>,
    /// Harita kipi (K) önbelleği: (tik, kip, veri). 60 FPS yeniden hesabı önler.
    lens_cache: RefCell<Option<(u64, crate::lens::Lens, crate::lens::LensData)>>,
    /// Sıralamalar önbelleği: (tik, sorgu, sonuç).
    rankings_cache: RefCell<Option<(u64, crate::rankings::RankQuery, crate::rankings::RankedList)>>,
    /// Son otomatik kayıt hatası (arayüz uyarısı için).
    save_error: RefCell<Option<String>>,
    /// Yalnız Seen (görülen) kaydı hatası; ana kayıttan ayrı gösterilir.
    seen_error: RefCell<Option<String>>,
    /// Üst üste otomatik kayıt başarısızlığı (sınırlı geri çekilme sayacı).
    save_failures: Cell<u32>,
    /// Son kayıt denemesi anı (geri çekilme hesabı için).
    last_attempt: Cell<Option<Clock>>,
    /// İzleme: en az bir gerçek checkpoint benimsendi.
    mirror_ready: Cell<bool>,
}

impl Live {
    fn init_p1(time: &Timeline) -> RefCell<BTreeMap<u64, P1Sample>> {
        let mut map = BTreeMap::new();
        let day = time.sim().tick() / DAY;
        map.insert(day, P1Sample::from_stats(&time.sim().stats()));
        RefCell::new(map)
    }
    pub fn fresh(seed: u64) -> Self {
        // Web: yalnız bellek içi taze oyun; kalıcı kayıt/izleme yok.
        #[cfg(not(target_arch = "wasm32"))]
        let out_dir = Some(save_dir(seed));
        #[cfg(target_arch = "wasm32")]
        let out_dir = None;
        let time = Timeline::new(seed);
        let tick = time.sim().tick();
        let p1_by_day = Self::init_p1(&time);
        Self {
            time: RefCell::new(time),
            p1_by_day,
            out_dir,
            watch_dir: None,
            watch_mtime: RefCell::new(None),
            last_poll: RefCell::new(clock_now()),
            last_day: Cell::new(tick / DAY),
            last_year: Cell::new(tick / TICKS_PER_YEAR),
            quiet: Cell::new(false),
            readonly: false,
            ff_mark: RefCell::new(None),
            ledger_cache: RefCell::new(BTreeMap::new()),
            lens_cache: RefCell::new(None),
            rankings_cache: RefCell::new(None),
            save_error: RefCell::new(None),
            seen_error: RefCell::new(None),
            save_failures: Cell::new(0),
            last_attempt: Cell::new(None),
            mirror_ready: Cell::new(false),
        }
    }
    pub fn resume(seed: u64) -> Result<Self, String> {
        let dir = save_dir(seed);
        Self::open_dir(dir, false)
    }
    pub fn load(path: &std::path::Path) -> Result<Self, String> {
        let time = Timeline::load(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let tick = time.sim().tick();
        let dir = path.parent().map(|p| p.to_path_buf());
        let p1_by_day = Self::init_p1(&time);
        Ok(Self {
            time: RefCell::new(time),
            p1_by_day,
            out_dir: dir,
            watch_dir: None,
            watch_mtime: RefCell::new(None),
            last_poll: RefCell::new(clock_now()),
            last_day: Cell::new(tick / DAY),
            last_year: Cell::new(tick / TICKS_PER_YEAR),
            quiet: Cell::new(false),
            readonly: false,
            ff_mark: RefCell::new(None),
            ledger_cache: RefCell::new(BTreeMap::new()),
            lens_cache: RefCell::new(None),
            rankings_cache: RefCell::new(None),
            save_error: RefCell::new(None),
            seen_error: RefCell::new(None),
            save_failures: Cell::new(0),
            last_attempt: Cell::new(None),
            mirror_ready: Cell::new(false),
        })
    }
    pub fn watch(dir: &std::path::Path) -> Result<Self, String> {
        Self::open_dir(dir.to_path_buf(), true)
    }
    fn open_dir(dir: PathBuf, watch: bool) -> Result<Self, String> {
        let auto = dir.join(kb_run::AUTO);
        if !auto.exists() {
            return Err(format!("kayıt yok: {}", auto.display()));
        }
        let time = Timeline::load(&auto).map_err(|e| format!("{}: {e}", auto.display()))?;
        let tick = time.sim().tick();
        let mtime = std::fs::metadata(&auto).and_then(|m| m.modified()).ok();
        let p1_by_day = Self::init_p1(&time);
        Ok(Self {
            time: RefCell::new(time),
            p1_by_day,
            out_dir: if watch { None } else { Some(dir.clone()) },
            watch_dir: if watch { Some(dir) } else { None },
            watch_mtime: RefCell::new(mtime),
            last_poll: RefCell::new(clock_now()),
            last_day: Cell::new(tick / DAY),
            last_year: Cell::new(tick / TICKS_PER_YEAR),
            quiet: Cell::new(false),
            readonly: watch,
            ff_mark: RefCell::new(None),
            ledger_cache: RefCell::new(BTreeMap::new()),
            lens_cache: RefCell::new(None),
            rankings_cache: RefCell::new(None),
            save_error: RefCell::new(None),
            seen_error: RefCell::new(None),
            save_failures: Cell::new(0),
            last_attempt: Cell::new(None),
            mirror_ready: Cell::new(watch),
        })
    }
    /// Web izleyicisi: ilk gerçek checkpoint gelene kadar boş/yerel ilerlemesiz bekleme.
    #[cfg(target_arch = "wasm32")]
    pub fn waiting(seed: u64) -> Self {
        let mut live = Self::fresh(seed);
        live.readonly = true;
        live.quiet.set(true);
        // Var olan izleme akışını (poll_watch + tick) kullan; disk yolu yok.
        live.watch_dir = Some(PathBuf::new());
        live
    }
    pub fn set_quiet(&self, quiet: bool) {
        self.quiet.set(quiet);
    }
    pub fn is_watch(&self) -> bool {
        self.watch_dir.is_some()
    }
    pub fn tick(&self) -> u64 {
        self.time.borrow().sim().tick()
    }
    pub fn player_active(&self) -> Option<u32> {
        self.time.borrow().sim().player_active()
    }
    pub fn player_is_waiting(&self) -> bool {
        self.time.borrow().sim().player_is_waiting()
    }
    pub fn player_prompt(&self) -> Option<kb_core::PlayerPrompt> {
        self.time.borrow().sim().player_prompt().cloned()
    }
    pub fn player_stances(&self) -> kb_core::PlayerStances {
        self.time.borrow().sim().player_stances()
    }
    pub fn player_hud_info(&self) -> Option<kb_core::PlayerHudInfo> {
        self.time.borrow().sim().player_hud_info()
    }
    pub fn player_manual_goal(&self) -> Option<kb_core::ManualGoal> {
        self.time.borrow().sim().player_manual_goal().cloned()
    }
    pub fn player_notice(&self) -> Option<kb_core::PlayerNotice> {
        self.time.borrow().sim().player_notice().cloned()
    }
    pub fn player_relation(&self, target_id: u32) -> (f32, bool) {
        let time = self.time.borrow();
        let sim = time.sim();
        let Some(pid) = sim.player_active() else {
            return (0., false);
        };
        let Some(detail) = sim.person_detail(pid) else {
            return (0., false);
        };
        let estranged = detail.estranged.iter().any(|t| t.id == target_id);
        let trust = sim
            .people()
            .iter()
            .find(|p| p.id == pid)
            .and_then(|p| p.trust.get(&target_id).copied())
            .unwrap_or(0.);
        (trust, estranged)
    }
    /// Karakter oynatma komutları yalnız masaüstü izleyicisinde işlenir.
    /// Herkese açık WASM'da bu giriş noktası derleme düzeyinde etkisizdir.
    pub fn player_cmd(&self, cmd: kb_core::PlayerCommand) {
        #[cfg(target_arch = "wasm32")]
        {
            let _ = cmd;
        }
        #[cfg(not(target_arch = "wasm32"))]
        self.player_cmd_native(cmd);
    }
    #[cfg(not(target_arch = "wasm32"))]
    fn player_cmd_native(&self, cmd: kb_core::PlayerCommand) {
        if self.readonly {
            return;
        }
        let mut time = self.time.borrow_mut();
        let prev_hist = time.history.len();
        time.sim().player_enqueue(cmd);
        time.step();
        // Tam gün sınırında tik ilerlemeden yapılan komutlarda yinelenen history örneğini temizle.
        if time.history.len() > prev_hist && time.history.len() >= 2 {
            let last_t = time.history.back().unwrap().tick;
            let prev_t = time.history[time.history.len() - 2].tick;
            if last_t == prev_t {
                time.history.pop_back();
            }
        }
    }
    pub fn first_adult_id(&self) -> Option<u32> {
        let time = self.time.borrow();
        let snap = time.sim().snapshot();
        snap.people
            .iter()
            .find(|p| !p.indoors && p.age_years >= 18.)
            .or_else(|| snap.people.iter().find(|p| p.age_years >= 18.))
            .map(|p| p.id)
    }
    pub fn second_adult_id(&self, exclude: u32) -> Option<u32> {
        let time = self.time.borrow();
        let sim = time.sim();
        let snap = sim.snapshot();
        let ex_pos = snap
            .people
            .iter()
            .find(|p| p.id == exclude)
            .map(|p| (p.x, p.y));
        // Mümkünse dışarıda ve en yakın başka yetişkini seç.
        snap.people
            .iter()
            .filter(|p| p.id != exclude && p.age_years >= 18. && !p.indoors)
            .min_by(|a, b| {
                let d = |p: &kb_core::PersonView| {
                    ex_pos
                        .map(|(x, y)| (p.x - x).hypot(p.y - y))
                        .unwrap_or(0.)
                };
                d(a).total_cmp(&d(b))
            })
            .or_else(|| {
                snap.people
                    .iter()
                    .find(|p| p.id != exclude && p.age_years >= 18.)
            })
            .map(|p| p.id)
    }
    pub fn market_xy(&self) -> Option<(u16, u16)> {
        let time = self.time.borrow();
        let snap = time.sim().snapshot();
        snap.buildings
            .iter()
            .find(|b| b.kind == kb_core::BuildingKind::Market)
            .map(|b| (b.door_x, b.door_y))
    }
    fn step_until(time: &mut Timeline, target: u64) {
        while time.sim().tick() < target {
            if time.sim().player_is_waiting() {
                break;
            }
            let before = time.sim().tick();
            time.step();
            if time.sim().tick() == before {
                break;
            }
        }
    }
    fn record_p1(&self, time: &Timeline) {
        let day = time.sim().tick() / DAY;
        let mut map = self.p1_by_day.borrow_mut();
        map.entry(day)
            .or_insert_with(|| P1Sample::from_stats(&time.sim().stats()));
        while map.len() > HISTORY_CAP * 2 {
            if let Some(&first) = map.keys().next() {
                map.remove(&first);
            }
        }
    }
    /// İzleme kipinde yeni otomatik kaydı periyodik yükler.
    #[cfg(target_arch = "wasm32")]
    pub fn poll_watch(&self) {
        // Web: yerel simülasyon ilerletilmez; yalnız sunucudan gelen checkpoint
        // ve yönetim komutu uygulanır. Gelen durum yoksa hiçbir şey yapılmaz.
        if let Some(time) = crate::web::take_pending() {
            self.adopt_checkpoint(time);
            crate::web::mark_connected();
        }
        // Tüm yönetim yazmaları sunucu API'sinden geçer; tarayıcı salt okunurdur.
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn poll_watch(&self) {
        let Some(dir) = &self.watch_dir else { return };
        if self.last_poll.borrow().elapsed() < std::time::Duration::from_millis(500) {
            return;
        }
        *self.last_poll.borrow_mut() = clock_now();
        let auto = dir.join(kb_run::AUTO);
        let mtime = std::fs::metadata(&auto).and_then(|m| m.modified()).ok();
        if mtime != *self.watch_mtime.borrow() {
            if let Ok(time) = Timeline::load(&auto) {
                self.adopt_checkpoint(time);
                *self.watch_mtime.borrow_mut() = mtime;
            }
        }
    }
    /// İzleme: sunucu checkpoint'ini esas al. Yerel ayna checkpoint'ten ilerideyse
    /// (sunucu yazarken izleyici 16× yürümeye devam etti) aynı belirlenimci dünyayı
    /// yerel tike kadar yürüt; böylece ekran geri sarmaz, sunucu durumu kaybolmaz.
    fn adopt_checkpoint(&self, mut time: Timeline) {
        let local = self.tick();
        let connected = self.watch_connected();
        if connected && local > time.sim().tick() && local - time.sim().tick() <= 3 * DAY {
            Self::step_until(&mut time, local);
        }
        let tick = time.sim().tick();
        self.record_p1(&time);
        // Yüklemede önbelleği temizle (10).
        self.ledger_cache.borrow_mut().clear();
        *self.lens_cache.borrow_mut() = None;
        *self.rankings_cache.borrow_mut() = None;
        *self.time.borrow_mut() = time;
        self.last_day.set(tick / DAY);
        self.last_year.set(tick / TICKS_PER_YEAR);
        self.mirror_ready.set(true);
    }
    /// İzleme kipinde ilk gerçek checkpoint alındı mı (yerel ayna yürüyebilir mi)?
    pub fn watch_connected(&self) -> bool {
        self.mirror_ready.get()
    }
    #[cfg(target_arch = "wasm32")]
    fn maintain(&self) {}
    #[cfg(not(target_arch = "wasm32"))]
    fn maintain(&self) {
        if self.readonly || self.quiet.get() {
            return;
        }
        let (tick, need_day, need_year) = {
            let time = self.time.borrow();
            let tick = time.sim().tick();
            (
                tick,
                tick / DAY > self.last_day.get(),
                tick / TICKS_PER_YEAR > self.last_year.get(),
            )
        };
        if !need_day && !need_year && self.seen_error.borrow().is_none() {
            return;
        }
        let Some(dir) = &self.out_dir else { return };
        let need_seen = self.seen_error.borrow().is_some();
        // Sınırlı geri çekilme: üst üste kayıp denemelerde diski yormadan bekle.
        // İlk başarısızlıktan sonraki deneme hemen yapılır (03).
        if (need_day || need_year || need_seen) && self.save_failures.get() >= 2 {
            let shift = self.save_failures.get().saturating_sub(2).min(4);
            let wait = std::time::Duration::from_secs((5u64 << shift).min(60));
            if self.last_attempt.get().is_some_and(|t| t.elapsed() < wait) {
                return;
            }
        }
        let time = self.time.borrow_mut();
        let mut day_ok = false;
        let mut any_err = false;
        if need_day {
            self.last_attempt.set(Some(clock_now()));
            match time.autosave(dir) {
                Ok(()) => {
                    // Başarıdan sonra işaretle (03): yazılamayan gün kayıp sayılmaz.
                    self.last_day.set(tick / DAY);
                    *self.save_error.borrow_mut() = None;
                    day_ok = true;
                }
                Err(e) => {
                    *self.save_error.borrow_mut() = Some(e.to_string());
                    any_err = true;
                }
            }
        }
        // Görülen kaydı gün yazımıyla birlikte yazılır; yalnız Seen başarısızsa
        // engel kalkınca aynı tikte yeniden denenir, uyarı temizlenir.
        if day_ok || need_seen {
            if self.save_error.borrow().is_none() {
                self.last_attempt.set(Some(clock_now()));
                match (Seen {
                    seed: time.sim().seed(),
                    sample: Sample::capture(time.sim()),
                })
                .save(dir)
                {
                    Ok(()) => *self.seen_error.borrow_mut() = None,
                    Err(e) => {
                        *self.seen_error.borrow_mut() = Some(e.to_string());
                        any_err = true;
                    }
                }
            }
        }
        if need_year {
            self.last_attempt.set(Some(clock_now()));
            // Yıl belirteci de yazmadan önce güncellenmez (03).
            if time.save_year(dir).is_ok() {
                self.last_year.set(tick / TICKS_PER_YEAR);
                if !need_day || day_ok {
                    *self.save_error.borrow_mut() = None;
                }
            } else {
                any_err = true;
                if self.save_error.borrow().is_none() {
                    *self.save_error.borrow_mut() = Some(format!(
                        "yıl kaydı (yıl {}) yazılamadı. Engel kalkınca aynı yılda yeniden denenecek.",
                        tick / TICKS_PER_YEAR
                    ));
                }
            }
        }
        if any_err {
            self.save_failures
                .set(self.save_failures.get().saturating_add(1));
        } else {
            self.save_failures.set(0);
        }
    }

    /// Son otomatik kayıt denemesi başarısızsa arayüzün göstereceği uyarı (03).
    /// Ana kayıt hatası önceliklidir; yalnız Seen yazılamadıysa ayrı mesaj döner.
    pub fn save_warning(&self) -> Option<String> {
        if let Some(err) = self.save_error.borrow().clone() {
            return Some(format!(
                "otomatik kayıt yazılamadı (gün {}): {err}. Engel kalkınca aynı gün yeniden denenecek.",
                self.last_day.get() + 1
            ));
        }
        self.seen_error.borrow().clone().map(|err| {
            format!("görülen kaydı (seen.json) yazılamadı: {err}. Ana kayıt sağlam.")
        })
    }

    /// Kapanışta: son görüleni işaretle, kaydet.
    #[cfg(target_arch = "wasm32")]
    pub fn save_on_exit(&self) -> Result<(), String> {
        Err("web: kalıcı kayıt yok (yalnız bellek içi oturum)".to_owned())
    }
    #[cfg(not(target_arch = "wasm32"))]
    pub fn save_on_exit(&self) -> Result<(), String> {
        if self.readonly {
            return Ok(());
        }
        let Some(dir) = &self.out_dir else {
            return Ok(());
        };
        let mut time = self.time.borrow_mut();
        time.mark_seen();
        time.autosave(dir).map_err(|e| e.to_string())?;
        Seen {
            seed: time.sim().seed(),
            sample: Sample::capture(time.sim()),
        }
        .save(dir)
        .map_err(|e| e.to_string())
    }
    /// Pahalı Aile Defteri'ni kişi başına önbellekle (10); kronik sayacı değişince geçersizleşir.
    fn cached_ledger(&self, id: u32, time: &Timeline) -> Option<kb_core::FamilyLedger> {
        let counter = time.sim().chronicle_count();
        if let Some((cached, ledger)) = self.ledger_cache.borrow().get(&id) {
            if *cached == counter {
                return ledger.clone();
            }
        }
        let ledger = time.sim().person_family_ledger(id);
        let mut cache = self.ledger_cache.borrow_mut();
        if cache.len() >= 128 {
            cache.clear();
        }
        cache.insert(id, (counter, ledger.clone()));
        ledger
    }

    fn detail(&self, id: u32, time: &Timeline) -> Details {
        let ledger = self.cached_ledger(id, time);
        let Some(d) = time.sim().person_detail(id) else {
            return Details::default();
        };
        let mut out = sections(&d, time.sim(), ledger);
        if let Some(p) = time.sim().people().iter().find(|p| p.id == id) {
            out.household_label = time.sim().household_name(p.home);
        }
        out
    }
    fn history(&self, time: &Timeline) -> Vec<StatsDay> {
        let fallback = P1Sample::from_stats(&time.sim().stats());
        let p1_map = self.p1_by_day.borrow();
        let mut last_p1 = p1_map.values().next().copied().unwrap_or(fallback);
        time.history
            .iter()
            .map(|s| {
                let day = s.tick / DAY;
                if let Some(&sample) = p1_map.get(&day) {
                    last_p1 = sample;
                }
                StatsDay {
                    population: s.population as u32,
                    gini: s.gini as f32,
                    trust: s.trust as f32,
                    cheats: (s.town.cheat_rate) as f32,
                    forest: s.forest,
                    fish: s.fish,
                    treasury: s.town.treasury_cents as f32 / kb_core::KURUS_PER_AKCE as f32,
                    sick: s.town.sick as u32,
                    personality_std: last_p1.personality_std,
                    genome_personality_diff: last_p1.genome_personality_diff,
                    spouse_convergence: last_p1.spouse_convergence,
                    mean_friends: last_p1.mean_friends,
                    mean_needs: last_p1.mean_needs,
                    fights: s.town.fights,
                    estrangements: s.town.estrangements,
                    reconciliations: s.town.reconciliations,
                    jealousy_events: s.town.jealousy_events,
                    petitions: s.town.petitions,
                    protests: s.town.protests,
                    snap_elections: s.town.snap_elections,
                    apprenticeships: s.town.apprenticeships,
                    inventions: s.town.inventions,
                    festivals: s.town.festivals,
                    donations: s.town.donations,
                    courtships: s.town.courtships,
                    knowledge_losses: s.town.knowledge_losses,
                }
            })
            .collect()
    }
    pub fn away(&self) -> Option<AwayInfo> {
        let time = self.time.borrow();
        let seen = time.seen.clone();
        drop(time);
        self.away_from(&seen, "SEN YOKKEN")
    }

    /// Bir örnekten bu yana olanların özeti ve hikâyeleri.
    fn away_from(&self, seen: &Sample, title: &str) -> Option<AwayInfo> {
        let time = self.time.borrow();
        let now = Sample::capture(time.sim());
        if now.tick <= seen.tick {
            return None;
        }
        let tail: Vec<String> = time
            .chronicle
            .iter()
            .filter(|e| e.tick > seen.tick)
            .map(|e| format!("{}. gün: {}", e.tick / DAY + 1, e.text))
            .collect();
        let plagues = tail.iter().filter(|l| l.contains("Salgın")).count() as u64;
        let stories = time
            .sim()
            .stories(seen.tick / DAY)
            .iter()
            .take(7)
            .map(StoryLine::from_story)
            .collect();
        Some(AwayInfo {
            title: title.to_owned(),
            show_counts: true,
            days: now.tick.saturating_sub(seen.tick) / DAY,
            births: now.events.births.saturating_sub(seen.events.births),
            deaths: now.events.deaths.saturating_sub(seen.events.deaths),
            arrivals: now.events.arrivals.saturating_sub(seen.events.arrivals),
            departures: now.events.departures.saturating_sub(seen.events.departures),
            elections: now.town.elections.saturating_sub(seen.town.elections),
            mayor_changes: now.town.mayor_changes.saturating_sub(seen.town.mayor_changes),
            infections: now.town.infections.saturating_sub(seen.town.infections),
            disease_deaths: now.town.disease_deaths.saturating_sub(seen.town.disease_deaths),
            plagues,
            stories,
            recent: tail.into_iter().rev().take(24).rev().collect(),
            notes: Vec::new(),
        })
    }

    /// Hız değişiminde çağrılır: 16× ve üstüne geçerken örnek alır; normal
    /// hıza dönüşte en az 20 gün geçtiyse "sen yokken" özetini verir.
    pub fn note_speed(&self, fast: bool) -> Option<AwayInfo> {
        if fast {
            if self.ff_mark.borrow().is_none() {
                let time = self.time.borrow();
                *self.ff_mark.borrow_mut() = Some(Sample::capture(time.sim()));
            }
            return None;
        }
        let mark = self.ff_mark.borrow_mut().take()?;
        let days = (self.time.borrow().sim().tick() / DAY).saturating_sub(mark.tick / DAY);
        if days < 20 {
            return None;
        }
        self.away_from(&mark, "SEN HIZLI SARARKEN")
    }

    /// Yönetmen için: son yılın öne çıkan hikâyelerinin yaşayan kahramanları.
    pub fn story_heroes(&self) -> Vec<(u32, String)> {
        let time = self.time.borrow();
        let sim = time.sim();
        let since = (sim.tick() / DAY).saturating_sub(u64::from(kb_core::DAYS_PER_YEAR));
        sim.stories(since)
            .iter()
            .take(6)
            .flat_map(|s| s.heroes.iter().map(move |h| (*h, s.title.clone())))
            .filter(|(h, _)| sim.people().iter().any(|p| p.id == *h))
            .collect()
    }

    /// H paneli: son iki yılın hikâyeleri.
    pub fn stories_panel(&self) -> AwayInfo {
        let time = self.time.borrow();
        let sim = time.sim();
        let since = (sim.tick() / DAY).saturating_sub(u64::from(kb_core::DAYS_PER_YEAR) * 2);
        let stories: Vec<StoryLine> = sim
            .stories(since)
            .iter()
            .take(9)
            .map(StoryLine::from_story)
            .collect();
        AwayInfo {
            title: "HİKÂYELER · son iki yıl".to_owned(),
            show_counts: false,
            days: 0,
            births: 0,
            deaths: 0,
            arrivals: 0,
            departures: 0,
            elections: 0,
            mayor_changes: 0,
            infections: 0,
            disease_deaths: 0,
            plagues: 0,
            recent: if stories.is_empty() {
                vec!["Henüz bağlanmış bir hikâye yok; kasaba yaşamaya devam ediyor.".to_owned()]
            } else {
                Vec::new()
            },
            stories,
            notes: Vec::new(),
        }
    }
}

impl SnapshotSource for Live {
    fn explain(&self, day: u64, text: &str) -> Vec<kb_core::WhyLine> {
        self.time.borrow().sim().explain(day, text)
    }
    fn explain_event(&self, event_id: u64) -> Vec<kb_core::WhyLine> {
        self.time.borrow().sim().explain_event(event_id)
    }
    fn archive_status(&self) -> Option<(usize, usize, u64)> {
        let (hot, archive, total, _) = self.time.borrow().sim().archive_status();
        Some((hot, archive, total))
    }
    fn snapshot(&self, tick: u64) -> Snapshot {
        // Web izleyicisi salt okunur: ilk gerçek checkpoint gelene kadar yer tutucu
        // dünya ilerletilmez. Sonrasında yerel ayna sunucu checkpoint'ine kadar yürür;
        // hiçbir şey kaydedilmez ya da sunucuya yazılmaz.
        if self.is_watch() && !self.watch_connected() {
            return self.time.borrow().sim().snapshot();
        }
        {
            let mut time = self.time.borrow_mut();
            let before = time.sim().tick();
            if tick > time.sim().tick() && !time.sim().player_is_waiting() {
                // Gün sınırlarında P1 istatistiklerini yakala
                let cur_day = time.sim().tick() / DAY;
                let target_day = tick / DAY;
                if target_day > cur_day && target_day - cur_day <= 180 {
                    for d in (cur_day + 1)..=target_day {
                        let boundary = (d * DAY).min(tick);
                        Self::step_until(&mut time, boundary);
                        self.record_p1(&time);
                        if time.sim().player_is_waiting() {
                            break;
                        }
                    }
                }
                if tick > time.sim().tick() && !time.sim().player_is_waiting() {
                    Self::step_until(&mut time, tick);
                }
                self.record_p1(&time);
            }
            if time.sim().tick() != before {
                // Tik ilerleyince defter önbelleği geçersizdir (10): kronik sayacı
                // değişmese bile bayat satır aynı tikte yeniden kurulur.
                self.ledger_cache.borrow_mut().clear();
                *self.lens_cache.borrow_mut() = None;
                *self.rankings_cache.borrow_mut() = None;
            }
        }
        self.maintain();
        self.time.borrow().sim().snapshot()
    }
    fn place_info(&self, sel: crate::PlaceSel) -> Option<kb_core::PlaceInfo> {
        let time = self.time.borrow();
        match sel {
            crate::PlaceSel::Building(id) => time.sim().building_info(id),
            crate::PlaceSel::Animal(id) => time.sim().animal_info(id),
        }
    }
    fn person_details(&self, p: &kb_core::PersonView, _s: &Snapshot) -> Details {
        self.detail(p.id, &self.time.borrow())
    }
    fn stats_history(&self, _s: &Snapshot) -> Vec<StatsDay> {
        let time = self.time.borrow();
        let mut h = self.history(&time);
        if h.len() > HISTORY_CAP {
            h.drain(..h.len() - HISTORY_CAP);
        }
        h
    }
    fn chronicle_all(&self) -> Vec<String> {
        self.time
            .borrow()
            .chronicle
            .iter()
            .map(|e| format!("{}. gün: {}", e.tick / DAY + 1, e.text))
            .collect()
    }
    fn chronicle_entries_tail(&self) -> Vec<ChronicleItem> {
        let time = self.time.borrow();
        let sim = time.sim();
        sim.chronicle_events_tail(32)
            .into_iter()
            .map(|ev| {
                let actors = resolve_living_actors(sim, &ev.entry.actors);
                ChronicleItem {
                    event_id: ev.event_id,
                    day: ev.entry.day,
                    text: ev.entry.text,
                    actors,
                }
            })
            .collect()
    }
    fn chronicle_entries_all(&self) -> Vec<ChronicleItem> {
        let time = self.time.borrow();
        let sim = time.sim();
        let tail = sim.chronicle_events_tail(256);
        let total = time.chronicle.len();
        let tail_start = total.saturating_sub(tail.len());
        time.chronicle
            .iter()
            .enumerate()
            .map(|(i, e)| {
                let (event_id, actors) = if i >= tail_start {
                    let ev = &tail[i - tail_start];
                    if ev.entry.text == e.text {
                        (ev.event_id, resolve_living_actors(sim, &ev.entry.actors))
                    } else {
                        (None, Vec::new())
                    }
                } else {
                    (None, Vec::new())
                };
                ChronicleItem {
                    event_id,
                    day: e.tick / DAY,
                    text: format!("{}. gün: {}", e.tick / DAY + 1, e.text),
                    actors,
                }
            })
            .collect()
    }
    fn director_chronicle(&self) -> Vec<(u64, String, Vec<u32>)> {
        let time = self.time.borrow();
        let sim = time.sim();
        let tail = sim.chronicle_entries_tail(256);
        let total = time.chronicle.len();
        let tail_start = total.saturating_sub(tail.len());
        let take_from = total.saturating_sub(128);
        time.chronicle
            .iter()
            .enumerate()
            .skip(take_from)
            .map(|(i, e)| {
                let actors = if i >= tail_start {
                    let entry = &tail[i - tail_start];
                    if entry.text == e.text {
                        entry.actors.clone()
                    } else {
                        Vec::new()
                    }
                } else {
                    Vec::new()
                };
                (e.tick, e.text.clone(), actors)
            })
            .collect()
    }
    fn town_now(&self) -> Option<TownStats> {
        Some(self.time.borrow().sim().town_stats())
    }
    /// Sıralamalar sekmesi: anlık görüntüdeki gerçek kişilerden, simülasyonun
    /// ihtiyaç kayıtlarından ruh hâli/sağlık türetilir; hane adı simülasyondan gelir.
    fn lens_data(&self, s: &Snapshot, lens: crate::lens::Lens) -> Option<crate::lens::LensData> {
        use crate::lens::{Lens, LensData, LensValue};
        if lens == Lens::Off {
            return None;
        }
        let time = self.time.borrow();
        let sim = time.sim();
        let tick = sim.tick();
        if let Some((ct, cl, ref cached)) = *self.lens_cache.borrow() {
            if ct == tick && cl == lens {
                return Some(cached.clone());
            }
        }
        let by_id: BTreeMap<u32, &kb_core::person::Person> = sim.people().iter().map(|p| (p.id, p)).collect();
        let mut data = LensData { lens, ..LensData::default() };
        if lens == Lens::Lineage {
            let mut counts: BTreeMap<u32, (u32, String)> = BTreeMap::new();
            for p in &s.people {
                if let Some(q) = by_id.get(&p.id) {
                    data.people.insert(p.id, LensValue::Group(q.lineage_id));
                    let entry = counts
                        .entry(q.lineage_id)
                        .or_insert_with(|| (0, sim.surname_text(q.surname).to_owned()));
                    entry.0 += 1;
                }
            }
            // En kalabalık soylara çakışmasız sıra → renk ata (16 yüksek kontrastlı renk).
            let mut order: Vec<(u32, u32, String)> = counts.into_iter().map(|(g, (n, nm))| (g, n, nm)).collect();
            order.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
            for (rank, (g, _n, nm)) in order.into_iter().enumerate() {
                let col = crate::lens::palette_color(rank);
                data.lineage_colors.insert(g, col);
                if data.lineage_legend.len() < 6 {
                    data.lineage_legend.push((nm, col));
                }
            }
            // Bina: hanede en çok temsil edilen soy (eşitlikte küçük kimlik).
            let mut votes: BTreeMap<u32, BTreeMap<u32, u32>> = BTreeMap::new();
            for p in &s.people {
                if let Some((q, b)) = by_id.get(&p.id).and_then(|q| Some((q, sim.home_building(q.home)?))) {
                    *votes.entry(b).or_default().entry(q.lineage_id).or_default() += 1;
                }
            }
            for (b, v) in votes {
                if let Some((&g, _)) = v.iter().max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0))) {
                    data.buildings.insert(b, LensValue::Group(g));
                }
            }
            *self.lens_cache.borrow_mut() = Some((tick, lens, data.clone()));
            return Some(data);
        }
        let worth: BTreeMap<u32, f32> = if lens == Lens::Wealth {
            sim.record_live_rows().into_iter().map(|r| (r.id, r.worth as f32)).collect()
        } else {
            BTreeMap::new()
        };
        let raw: BTreeMap<u32, f32> = s
            .people
            .iter()
            .filter_map(|p| {
                let q = by_id.get(&p.id)?;
                let n = &q.needs;
                let v = match lens {
                    Lens::Wealth => *worth.get(&p.id)?,
                    Lens::Health => n.health.clamp(0., 1.),
                    Lens::Mood => {
                        // Sıralamalarla birebir aynı 11 ihtiyaç ortalaması.
                        let parts = [
                            (1. - n.hunger).clamp(0., 1.),
                            n.energy.clamp(0., 1.),
                            n.social.clamp(0., 1.),
                            n.warmth.clamp(0., 1.),
                            n.health.clamp(0., 1.),
                            n.status.clamp(0., 1.),
                            n.belonging.clamp(0., 1.),
                            n.safety.clamp(0., 1.),
                            n.meaning.clamp(0., 1.),
                            n.fun.clamp(0., 1.),
                            n.hygiene.clamp(0., 1.),
                        ];
                        (crate::rankings::mood_index(&parts) / 100.0).clamp(0., 1.)
                    }
                    Lens::Reputation => ((q.reputation() + 1.) / 2.).clamp(0., 1.),
                    Lens::Off | Lens::Lineage => return None,
                };
                Some((p.id, v))
            })
            .collect();
        // Servet geniş dağılır: sıra yüzdeliği; diğerleri zaten 0..1 mutlak ölçektedir.
        let scaled = if lens == Lens::Wealth { crate::lens::percentile_ranks(&raw) } else { raw };
        let mut sums: BTreeMap<u32, (f32, u32)> = BTreeMap::new();
        for p in &s.people {
            let Some(&v) = scaled.get(&p.id) else { continue };
            data.people.insert(p.id, LensValue::Scale(v));
            if let Some(b) = by_id.get(&p.id).and_then(|q| sim.home_building(q.home)) {
                let e = sums.entry(b).or_default();
                e.0 += v;
                e.1 += 1;
            }
        }
        for (b, (sum, n)) in sums {
            data.buildings.insert(b, LensValue::Scale(sum / n.max(1) as f32));
        }
        *self.lens_cache.borrow_mut() = Some((tick, lens, data.clone()));
        Some(data)
    }
    fn rankings(&self, s: &Snapshot, q: crate::rankings::RankQuery) -> Option<crate::rankings::RankedList> {
        let crate::rankings::RankQuery { scope, metric, order, period } = q;
        let time = self.time.borrow();
        let sim = time.sim();
        let tick = sim.tick();
        if let Some((ct, cq, ref cached)) = *self.rankings_cache.borrow() {
            if ct == tick && cq == q {
                return Some(cached.clone());
            }
        }
        let current_year = (sim.day() / u64::from(kb_core::DAYS_PER_YEAR)) as u32 + 1;
        if let crate::rankings::RankPeriod::Range { from, to } = period {
            let live = sim.record_live_rows();
            let list = crate::rankings::build_period_rankings(
                sim.record_book(),
                &live,
                current_year,
                scope,
                metric,
                order,
                from,
                to,
            );
            *self.rankings_cache.borrow_mut() = Some((tick, q, list.clone()));
            return Some(list);
        }
        let iq = sim.town_iq();
        let live_rows: BTreeMap<u32, kb_core::sim::records::PersonYearRow> =
            sim.record_live_rows().into_iter().map(|r| (r.id, r)).collect();
        let by_id: BTreeMap<u32, &kb_core::person::Person> = sim.people().iter().map(|p| (p.id, p)).collect();
        let mut h_cache: BTreeMap<usize, (String, kb_core::HouseholdHoldings)> = BTreeMap::new();
        for p in &s.people {
            let h = p.household as usize;
            h_cache.entry(h).or_insert_with(|| (sim.household_name(h), sim.household_holdings(h)));
        }
        let records: Vec<crate::rankings::PersonRecord> = s
            .people
            .iter()
            .map(|p| {
                let person = by_id.get(&p.id).copied();
                let needs = person.map(|q| {
                    let n = &q.needs;
                    [
                        (1. - n.hunger).clamp(0., 1.),
                        n.energy.clamp(0., 1.),
                        n.social.clamp(0., 1.),
                        n.warmth.clamp(0., 1.),
                        n.health.clamp(0., 1.),
                        n.status.clamp(0., 1.),
                        n.belonging.clamp(0., 1.),
                        n.safety.clamp(0., 1.),
                        n.meaning.clamp(0., 1.),
                        n.fun.clamp(0., 1.),
                        n.hygiene.clamp(0., 1.),
                    ]
                });
                let (h_name, h_hold) = h_cache
                    .get(&(p.household as usize))
                    .cloned()
                    .unwrap_or_default();
                crate::rankings::PersonRecord {
                    id: p.id,
                    name: p.name.clone(),
                    household: p.household,
                    household_name: h_name,
                    age_years: p.age_years,
                    // Anlık görüntü serveti eski 100 kuruşluk birimdedir; ekranın geri kalanı gibi akçeye çevir.
                    wealth: p.wealth * kb_core::PRICE_TO_AKCE,
                    needs,
                    reputation: person.map(|q| (q.reputation() * 100.).clamp(-100., 100.)),
                    children: person.map_or(0, |q| q.children.len() as u32),
                    iq: iq.get(&p.id).map(|&v| f32::from(v)),
                    holdings: Some(h_hold),
                    net_worth: live_rows.get(&p.id).map(|r| r.worth as f32 / kb_core::KURUS_PER_AKCE as f32),
                    skill: live_rows.get(&p.id).map(|r| f32::from(r.skill)),
                    lineage: person.map_or(0, |q| q.lineage_id),
                    lineage_name: person
                        .map(|q| sim.surname_text(q.surname).to_owned())
                        .unwrap_or_default(),
                }
            })
            .collect();
        let mut list = crate::rankings::build_rankings(&records, scope, metric, order);
        list.span = crate::rankings::record_span(sim.record_book(), current_year);
        *self.rankings_cache.borrow_mut() = Some((tick, q, list.clone()));
        Some(list)
    }
}

fn resolve_living_actors(sim: &kb_core::Sim, ids: &[u32]) -> Vec<ChronicleActor> {
    let mut out = Vec::new();
    for &id in ids {
        if out.iter().any(|a: &ChronicleActor| a.id == id) {
            continue;
        }
        if let Some(p) = sim.people().iter().find(|p| p.id == id) {
            out.push(ChronicleActor {
                id,
                name: p.name.clone(),
            });
        }
    }
    out
}

fn find_living_id(sim: &kb_core::Sim, name_or_tagged: &str) -> Option<u32> {
    if let Some(pos) = name_or_tagged.find("[#") {
        let rest = &name_or_tagged[pos + 2..];
        if let Some(end) = rest.find(']') {
            if let Ok(id) = rest[..end].parse::<u32>() {
                if sim.people().iter().any(|p| p.id == id) {
                    return Some(id);
                }
            }
        }
    }
    let clean = crate::font::strip_ids(name_or_tagged);
    let base = clean.split(" (").next().unwrap_or(&clean).trim();
    sim.people().iter().find(|p| p.name == base).map(|p| p.id)
}

const GOODS: [(Good, &str); 16] = [
    (Good::Grain, "Tahıl"),
    (Good::Flour, "Un"),
    (Good::Bread, "Ekmek"),
    (Good::Fish, "Balık"),
    (Good::Wood, "Odun"),
    (Good::Stone, "Taş"),
    (Good::Tool, "Alet"),
    (Good::Milk, "Süt"),
    (Good::Wool, "Yün"),
    (Good::Meat, "Et"),
    (Good::Cloth, "Giysi"),
    (Good::Pottery, "Çömlek"),
    (Good::CuredMeat, "Kurutulmuş et"),
    (Good::Salt, "Tuz"),
    (Good::Egg, "Yumurta"),
    (Good::Hay, "Ot/saman"),
];

fn job_name(job: Job) -> &'static str {
    match job {
        Job::Farm => "tarla",
        Job::Wood => "odun",
        Job::Fish => "balık",
        Job::Quarry => "ocak",
        Job::Mill => "değirmen",
        Job::Bake => "fırın",
        Job::Smith => "demirci",
        Job::Rest => "dinlenme",
    }
}

fn stock_rows(stock: &kb_core::economy::Stock) -> Vec<Row> {
    let mut rows: Vec<Row> = GOODS
        .iter()
        .filter_map(|(g, label)| {
            let v = stock[*g];
            (v > 0.005).then(|| Row::plain(format!("{label} {v:.1}")))
        })
        .collect();
    if rows.is_empty() {
        rows.push(Row::plain("boş".to_owned()));
    }
    rows
}

fn sections(
    d: &PersonDetail,
    sim: &kb_core::Sim,
    ledger: Option<kb_core::FamilyLedger>,
) -> Details {
    let n = d.needs;
    let satiety = (1. - n.hunger).clamp(0., 1.);
    let needs = vec![
        NeedEntry { label: "Tokluk", icon: NeedIcon::Food, value: satiety },
        NeedEntry { label: "Enerji", icon: NeedIcon::Energy, value: n.energy },
        NeedEntry { label: "Sosyallik", icon: NeedIcon::Social, value: n.social },
        NeedEntry { label: "Sıcaklık", icon: NeedIcon::Warmth, value: n.warmth },
        NeedEntry { label: "Sağlık", icon: NeedIcon::Health, value: n.health },
        NeedEntry { label: "Saygınlık", icon: NeedIcon::Status, value: n.status },
        NeedEntry { label: "Aidiyet", icon: NeedIcon::Belonging, value: n.belonging },
        NeedEntry { label: "Güvenlik", icon: NeedIcon::Safety, value: n.safety },
        NeedEntry { label: "Anlam", icon: NeedIcon::Meaning, value: n.meaning },
        NeedEntry { label: "Eğlence", icon: NeedIcon::Fun, value: n.fun },
        NeedEntry { label: "Hijyen", icon: NeedIcon::Hygiene, value: n.hygiene },
    ];

    let g = d.genome.values();
    let pv = d.personality.values();
    let dv = d.personality_delta;
    let psych_labels = [
        "Cömertlik",
        "Risk",
        "Sabır",
        "Kin",
        "Dürüstlük",
        "Çalışkanlık",
        "Sosyallik",
        "Merak",
        "Hırs",
        "Uyumluluk",
        "Bağlılık",
    ];
    let mut traits: Vec<TraitEntry> = psych_labels
        .iter()
        .enumerate()
        .map(|(i, &label)| TraitEntry {
            label,
            genome: g[i],
            personality: Some(pv[i]),
            delta: Some(dv[i]),
        })
        .collect();
    traits.push(TraitEntry {
        label: "Bünye",
        genome: g[11],
        personality: None,
        delta: None,
    });
    // Zekâ: üst çubuk doğuştan genom, alt çubuk çocuklukta gelişmiş etkin değer.
    traits.push(TraitEntry {
        label: "Zekâ",
        genome: d.genome.intellect,
        personality: Some(d.intellect),
        delta: Some(d.intellect - d.genome.intellect),
    });

    let jobs = [
        "Tarla",
        "Odun",
        "Balık",
        "Ocak",
        "Değirmen",
        "Fırın",
        "Demirci",
    ];
    let work_habits: Vec<(&'static str, f32)> = jobs
        .into_iter()
        .zip(d.work_habits.iter().copied())
        .collect();

    let mut general_sections = Vec::new();
    let mut role_rows = Vec::new();
    let vocation = d
        .primary_vocation
        .as_deref()
        .or(d.profession.as_deref())
        .or(d.builder_trade.as_deref());
    if let Some(v) = vocation {
        role_rows.push(Row::plain(format!("Meslek: {v}")));
    }
    role_rows.push(Row::plain(format!("Bugünkü iş: {}", job_name(d.job))));
    role_rows.push(Row::plain(format!("Plan: {}", d.plan_reason)));
    if d.school_education >= 0.05 {
        role_rows.push(Row::plain(format!(
            "Okur / eğitim: %{}",
            (d.school_education * 100.).round() as u32
        )));
    }
    if !d.known_techniques.is_empty() {
        role_rows.push(Row::plain(format!(
            "Bildikleri: {}",
            d.known_techniques.join(", ")
        )));
    }
    let mut ext_parts: Vec<String> = kb_core::person::Profession::ALL
        .iter()
        .enumerate()
        .filter_map(|(k, pr)| {
            let v = d.ext_skills[k];
            (v >= 0.05).then(|| format!("{} %{}", pr.label(), (v * 100.).round() as u32))
        })
        .collect();
    if d.carpenter_skill >= 0.05 {
        ext_parts.push(format!("marangoz %{}", (d.carpenter_skill * 100.).round() as u32));
    }
    if d.mason_skill >= 0.05 {
        ext_parts.push(format!("duvarcı %{}", (d.mason_skill * 100.).round() as u32));
    }
    if !ext_parts.is_empty() {
        role_rows.push(Row::plain(format!("Uzmanlıklar: {}", ext_parts.join(" · "))));
    }
    general_sections.push(Section {
        title: "MESLEK / PLAN",
        rows: role_rows,
    });
    let mut state = vec![Row::plain(format!("İtibar: {:.2}", d.reputation))];
    if let Some(iq) = d.iq {
        state.push(Row::plain(format!(
            "Zekâ: IQ {iq} (kasaba ort. 100) · zekâ %{}",
            (d.intellect * 100.).round() as u32
        )));
    }
    if d.jail_days > 0 {
        state.push(Row::plain(format!("Hapiste ({} gün)", d.jail_days)));
    }
    if d.quarantined {
        state.push(Row::plain("Karantinada".to_owned()));
    } else if d.sick {
        state.push(Row::plain("Hasta".to_owned()));
    }
    general_sections.push(Section {
        title: "DURUM",
        rows: state,
    });
    let mut inv = stock_rows(&d.inventory);
    let home: Vec<String> = GOODS
        .iter()
        .filter_map(|(g, label)| {
            let v = d.household_stock[*g];
            (v > 0.005).then(|| format!("{label} {v:.1}"))
        })
        .collect();
    if !home.is_empty() {
        inv.push(Row::plain(format!("Hane: {}", home.join(" · "))));
    }
    general_sections.push(Section {
        title: "ENVANTER",
        rows: inv,
    });
    let mut money = vec![
        Row::plain(format!("Kese: {:.2} akçe", d.coins_cents as f64 / kb_core::KURUS_PER_AKCE as f64)),
        Row::plain(format!(
            "Hane kasası: {:.2} akçe ({} kişi)",
            d.home_coins_cents as f64 / kb_core::KURUS_PER_AKCE as f64,
            d.home_members.max(1)
        )),
    ];
    for debt in &d.debts {
        money.push(Row::plain(format!(
            "{} {}: {:.2} akçe (vade {}. gün)",
            if debt.borrower == d.name {
                "Borçlu:"
            } else {
                "Alacaklı:"
            },
            if debt.borrower == d.name {
                &debt.lender
            } else {
                &debt.borrower
            },
            debt.balance_cents as f64 / kb_core::KURUS_PER_AKCE as f64,
            debt.due_day + 1
        )));
    }
    general_sections.push(Section {
        title: "PARA / BORÇ",
        rows: money,
    });
    // Aile Defteri pahalıdır: çağıran önbellekten verir (10).
    let family_ledger = ledger.map(|ledger| {
        let mut combined: Vec<(u64, LedgerBadgeRow)> = Vec::new();
        for ev in ledger.title_events.iter().rev().take(3) {
            combined.push((
                ev.day,
                LedgerBadgeRow {
                    tag: "TAPU",
                    year: ev.year,
                    text: ev.text.clone(),
                    tone: 0,
                },
            ));
        }
        for ev in ledger.building_events.iter().rev().take(3) {
            combined.push((
                ev.day,
                LedgerBadgeRow {
                    tag: "YAPI",
                    year: ev.year,
                    text: ev.text.clone(),
                    tone: 1,
                },
            ));
        }
        for ev in ledger.family_events.iter().rev().take(4) {
            combined.push((
                ev.day,
                LedgerBadgeRow {
                    tag: "AİLE",
                    year: ev.year,
                    text: ev.text.clone(),
                    tone: 2,
                },
            ));
        }
        combined.sort_by(|a, b| b.0.cmp(&a.0));
        LedgerSummary {
            surname: ledger.surname,
            living_members: ledger.living_members,
            total_wealth_akce: kb_core::kurus_to_akce(ledger.total_wealth_cents),
            pocket_akce: kb_core::kurus_to_akce(ledger.wealth.pocket_cents),
            house_akce: kb_core::kurus_to_akce(ledger.wealth.house_cents),
            owned_plots: ledger.owned_plots,
            reputation: ledger.reputation,
            drivers: ledger.causal_drivers.into_iter().take(4).collect(),
            events: combined.into_iter().take(7).map(|(_, row)| row).collect(),
        }
    });

    let family: Vec<Row> = d
        .family
        .iter()
        .map(|m| {
            let age_tag = sim
                .people()
                .iter()
                .find(|p| p.id == m.id)
                .map(|p| format!(" ({})", p.age_days / kb_core::DAYS_PER_YEAR))
                .unwrap_or_default();
            Row::link(format!("{}: {}{}", m.relation, m.name, age_tag), m.id)
        })
        .collect();
    let to_trust = |list: &[kb_core::TrustDetail]| -> Vec<TrustRow> {
        list.iter()
            .map(|t| TrustRow {
                id: t.id,
                name: t.name.clone(),
                value: t.value,
            })
            .collect()
    };
    let close_friends = to_trust(&d.close_friends);
    let estranged = to_trust(&d.estranged);
    let courting = d.courting.as_ref().map(|name| {
        let label = format!("Flört: {name}");
        match find_living_id(sim, name) {
            Some(id) => Row::link(label, id),
            None => Row::plain(label),
        }
    });
    let master = d.master.as_ref().map(|m| {
        let label = format!("Usta: {m}");
        match find_living_id(sim, m) {
            Some(id) => Row::link(label, id),
            None => Row::plain(label),
        }
    });
    let apprentices: Vec<Row> = d
        .apprentices
        .iter()
        .map(|a| {
            let label = format!("Çırak: {a}");
            match find_living_id(sim, a) {
                Some(id) => Row::link(label, id),
                None => Row::plain(label),
            }
        })
        .collect();
    let most_trusted = to_trust(&d.most_trusted);
    let least_trusted = to_trust(&d.least_trusted);

    // Faz M: barınma + mülkiyet özeti.
    let residence_line = d.residence.as_ref().map(|r| {
        use kb_core::ResidenceKind as RK;
        let kind_label = match r.kind {
            RK::OwnRight => "Ev sahibi (kendi hakkı)",
            RK::Rented => {
                if d.property_rights.iter().any(|s| s.starts_with("Yarıcı")) {
                    "Yarıcı"
                } else {
                    "Kiracı"
                }
            }
            RK::Guest => "Misafir",
            RK::Shack => "Barakada",
            RK::Outdoors => "Açıkta",
        };
        let mut parts = vec![kind_label.to_owned(), r.owner_label.clone()];
        if let Some(pid) = r.plot_id {
            parts.push(format!("parsel #{pid}"));
        }
        if let Some(bid) = r.building_id {
            parts.push(format!("bina #{bid}"));
        }
        parts.join(" · ")
    });
    let property_rights = d.property_rights.clone();
    let decisions: Vec<String> = d.recent_decisions.iter().take(12).cloned().collect();

    // Düz bölümler (birim testi ve özet erişimi için 11 ihtiyaç + 12 genom)
    let mut flat = Vec::new();
    flat.push(Section {
        title: "İHTİYAÇLAR",
        rows: needs
            .iter()
            .map(|ne| Row::plain(format!("{} {} {}", ne.label, bar(ne.value), pct(ne.value))))
            .collect(),
    });
    flat.push(Section {
        title: "GENOM",
        rows: traits
            .iter()
            .map(|t| Row::plain(format!("{} {} {}", t.label, bar(t.genome), pct(t.genome))))
            .collect(),
    });

    Details {
        demo: false,
        household_label: String::new(),
        coins_cents: Some(d.coins_cents),
        home_coins_cents: Some(d.home_coins_cents),
        home_members: d.home_members,
        general_sections,
        iq: d.iq,
        family_ledger,
        needs,
        traits,
        work_habits,
        family,
        close_friends,
        estranged,
        courting,
        romance_history: d.romance_history.clone(),
        master,
        apprentices,
        inventions: d.inventions.clone(),
        most_trusted,
        least_trusted,
        personality_shocks: d.personality_shocks.clone(),
        memory: d.memory.clone(),
        residence_line,
        property_rights,
        decisions,
        sections: flat,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::SnapshotSource;

    #[test]
    fn audit_save_retry() {
        let mut live = Live::fresh(23);
        let dir = std::env::temp_dir().join(format!("kb-view-retry-{}", std::process::id()));
        assert!(!dir.exists());
        std::fs::write(&dir, b"busy").unwrap();
        live.out_dir = Some(dir.clone());
        live.snapshot(DAY + 1);
        // Başarısız deneme günü işaretlemez; uyarı görünür.
        assert_eq!(live.last_day.get(), 0);
        let warn = live.save_warning().expect("kayıt uyarısı");
        assert!(warn.contains("otomatik kayıt"), "{warn}");
        std::fs::remove_file(&dir).unwrap();
        std::fs::create_dir(&dir).unwrap();
        live.snapshot(DAY + 2);
        // Engel kalkınca aynı aralık yeniden yazılır; uyarı temizlenir.
        assert_eq!(
            Timeline::load(&dir.join(kb_run::AUTO)).unwrap().sim().tick(),
            DAY + 2
        );
        assert_eq!(live.save_warning(), None);
        assert!(live.last_day.get() > 0);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn audit_seen_retry_same_tick() {
        let dir = std::env::temp_dir().join(format!(
            "kb-view-seen-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // Yalnız seen.json engellenir: aynı yol üzerinde bir dizin oluşturulur.
        std::fs::create_dir(dir.join(kb_run::SEEN)).unwrap();
        let mut live = Live::fresh(23);
        live.out_dir = Some(dir.clone());
        live.snapshot(DAY + 1);
        // Ana kayıt sağlam yazılır; yalnız görülen kaydı hatası uyarıya düşer.
        let autosaved = Timeline::load(&dir.join(kb_run::AUTO)).expect("autosave okunmalı");
        assert_eq!(autosaved.sim().tick(), DAY + 1);
        let warn = live.save_warning().expect("seen uyarısı");
        assert!(warn.contains("seen.json"), "{warn}");
        // Engel kalkınca aynı tikte yeniden deneme görüleni yazar, uyarı temizlenir.
        std::fs::remove_dir(dir.join(kb_run::SEEN)).unwrap();
        live.snapshot(DAY + 1);
        Seen::read(&dir).expect("seen.json tekrar okunmalı");
        assert_eq!(live.save_warning(), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn audit_year_retry_same_tick() {
        let dir = std::env::temp_dir().join(format!("kb-view-year-{}", std::process::id()));
        let year = dir.join("year_0001.ckpt.gz");
        std::fs::create_dir_all(&year).unwrap();
        let mut live = Live::fresh(23);
        live.out_dir = Some(dir.clone());
        live.snapshot(TICKS_PER_YEAR);
        assert_eq!(live.last_year.get(), 0);
        assert!(live.save_warning().unwrap().contains("yıl"));
        std::fs::remove_dir(&year).unwrap();
        live.snapshot(TICKS_PER_YEAR);
        assert_eq!(Timeline::load(&year).unwrap().sim().tick(), TICKS_PER_YEAR);
        assert_eq!(live.last_year.get(), 1);
        assert_eq!(live.save_warning(), None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn audit_ledger_cache_tick() {
        let live = Live::fresh(1);
        let id = live.snapshot(0).people[0].id;
        assert!(live.cached_ledger(id, &live.time.borrow()).is_some());
        live.ledger_cache.borrow_mut().get_mut(&id).unwrap().1 = None;
        live.snapshot(1);
        assert!(live.cached_ledger(id, &live.time.borrow()).is_some());
    }

    #[test]
    fn audit_ledger_cache() {
        let live = Live::fresh(1);
        let tick = live.tick();
        let snap = live.snapshot(tick);
        let id = snap.people[0].id;
        assert!(live.ledger_cache.borrow().is_empty());
        let first = live.person_details(&snap.people[0], &snap);
        assert!(live.ledger_cache.borrow().contains_key(&id));
        let again = live.person_details(&snap.people[0], &snap);
        assert_eq!(live.ledger_cache.borrow().len(), 1);
        assert_eq!(
            format!("{:?}", first.family_ledger),
            format!("{:?}", again.family_ledger)
        );
        // Kronik ilerleyince aynı kişi için defter yeniden kurulur.
        let later = live.snapshot(tick + DAY * 3);
        let p = later.people.iter().find(|p| p.id == id).unwrap_or(&later.people[0]);
        let _ = live.person_details(p, &later);
        let (counter, _) = live.ledger_cache.borrow().get(&p.id).cloned().unwrap();
        assert_eq!(counter, live.time.borrow().sim().chronicle_count());
    }

    #[test]
    fn card_bars_match_person_detail_values() {
        let sim = kb_core::Sim::new(1);
        let id = sim.people()[0].id;
        let d = sim.person_detail(id).unwrap();
        let details = sections(&d, &sim, sim.person_family_ledger(d.id));
        let needs = details
            .sections
            .iter()
            .find(|s| s.title == "İHTİYAÇLAR")
            .expect("İHTİYAÇLAR bölümü");
        assert_eq!(details.needs.len(), 11);
        assert_eq!(details.traits.len(), 13);
        let row = |prefix: &str| {
            needs
                .rows
                .iter()
                .map(|r| r.text.clone())
                .find(|t| t.starts_with(prefix))
                .unwrap_or_else(|| panic!("{prefix} satırı yok"))
        };
        let expect = |prefix: &str, v: f32| {
            assert_eq!(row(prefix), format!("{prefix} {} {}", bar(v), pct(v)));
        };
        expect("Tokluk", (1. - d.needs.hunger).clamp(0., 1.));
        expect("Enerji", d.needs.energy);
        expect("Sosyallik", d.needs.social);
        expect("Sıcaklık", d.needs.warmth);
        expect("Sağlık", d.needs.health);
        expect("Saygınlık", d.needs.status);
        expect("Aidiyet", d.needs.belonging);
        expect("Güvenlik", d.needs.safety);
        expect("Anlam", d.needs.meaning);
        expect("Eğlence", d.needs.fun);
        expect("Hijyen", d.needs.hygiene);
    }

    #[test]
    fn harita_kipi_ev_ve_kisileri_boyar() {
        let live = Live::fresh(1);
        let snap = live.snapshot(live.tick());
        let ids: std::collections::BTreeSet<u32> = snap.buildings.iter().map(|b| b.id).collect();
        for lens in crate::lens::Lens::ALL {
            let d = live.lens_data(&snap, lens);
            if lens == crate::lens::Lens::Off {
                assert!(d.is_none());
                continue;
            }
            let d = d.expect("canlı kaynakta kip verisi");
            assert!(!d.people.is_empty(), "{lens:?}: kişi değeri yok");
            assert!(!d.buildings.is_empty(), "{lens:?}: ev değeri yok");
            assert!(d.buildings.keys().all(|b| ids.contains(b)), "{lens:?}: bina kimliği anlık görüntüde yok");
            for v in d.people.values().chain(d.buildings.values()) {
                if let crate::lens::LensValue::Scale(t) = v {
                    assert!((0.0..=1.0).contains(t), "{lens:?}: ölçek dışı {t}");
                }
            }
        }
    }

    #[test]
    fn household_label_shows_surname() {
        let live = Live::fresh(1);
        let tick = live.tick();
        let snap = live.snapshot(tick);
        let p = &snap.people[0];
        let details = live.person_details(p, &snap);
        assert!(
            details.household_label.ends_with("hanesi"),
            "etiket: {}",
            details.household_label
        );
        assert!(!details.household_label.contains("Hane 0"));
    }

    #[test]
    fn player_checkpoint_roundtrip_preserves_state_and_log() {
        let dir = std::env::current_dir()
            .unwrap()
            .join("../../target-oyuncu/player-ckpt-test");
        let path = dir.join("player.ckpt.gz");
        let live = Live::fresh(9);
        let pid = live.first_adult_id().unwrap();
        live.player_cmd(kb_core::PlayerCommand::Input(
            kb_core::PlayerInputKind::Possess { person_id: pid },
        ));
        let mut st = kb_core::PlayerStances::default();
        st.sell = kb_core::SellStance::AlwaysHonest;
        st.ask_morning = false;
        live.player_cmd(kb_core::PlayerCommand::Input(
            kb_core::PlayerInputKind::SetStances(st),
        ));
        let _ = live.snapshot(DAY * 2 + 120);
        live.time.borrow().save(&path).unwrap();

        let loaded = Live::load(&path).unwrap();
        assert_eq!(loaded.player_active(), Some(pid));
        assert_eq!(loaded.player_stances().sell, kb_core::SellStance::AlwaysHonest);
        let next_tick = live.tick() + DAY;
        let s1 = live.snapshot(next_tick);
        let s2 = loaded.snapshot(next_tick);
        assert_eq!(format!("{s1:?}"), format!("{s2:?}"));
        let _ = std::fs::remove_file(&path);
    }
}
//! Kasaba Arenası izleyicisi (pixel art).
mod atlas;
mod demo;
mod director;
mod font;
mod lens;
mod live;
mod panels;
mod player_ui;
mod rankings;
mod ui;
mod video;
mod web;
mod world;
mod zoom;

use atlas::Atlas;
use kb_core::{
    Dir, PlayerCommand, PlayerInputKind, PromptKind, Snapshot, TICKS_PER_DAY,
};
use macroquad::prelude::*;
use panels::{CardTab, ChronicleItem, StatsTab};
use rankings::{RankMetric, RankOrder, RankScope, RankedList};
use std::path::{Path, PathBuf};
use video::{build_segments, encode_mp4, preflight_ffmpeg, video_paths, FrameLog, Segment, VideoPlan};
use world::{people_positions, Scene, View, TILE};

/// Haritada incelenen yer: yapı ya da hayvan (kişi seçiminden ayrı).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PlaceSel {
    Building(u32),
    Animal(u32),
}

pub trait SnapshotSource {
    fn snapshot(&self, tick: u64) -> Snapshot;
    fn person_details(&self, _p: &kb_core::PersonView, _s: &Snapshot) -> panels::Details {
        panels::Details::default()
    }
    fn stats_history(&self, _s: &Snapshot) -> Vec<panels::StatsDay> {
        Vec::new()
    }
    fn chronicle_all(&self) -> Vec<String> {
        Vec::new()
    }
    fn chronicle_entries_tail(&self) -> Vec<ChronicleItem> {
        Vec::new()
    }
    fn chronicle_entries_all(&self) -> Vec<ChronicleItem> {
        self.chronicle_all()
            .into_iter()
            .map(|text| ChronicleItem {
                event_id: None,
                day: 0,
                text,
                actors: Vec::new(),
            })
            .collect()
    }
    fn director_chronicle(&self) -> Vec<(u64, String, Vec<u32>)> {
        Vec::new()
    }
    fn town_now(&self) -> Option<kb_core::TownStats> {
        None
    }
    /// Haritada tıklanan yapı ya da hayvanın kartı.
    fn place_info(&self, _sel: PlaceSel) -> Option<kb_core::PlaceInfo> {
        None
    }
    /// Kronik satırının "Neden?" zinciri.
    fn explain(&self, _day: u64, _text: &str) -> Vec<kb_core::WhyLine> {
        Vec::new()
    }
    /// Yapısal olay kimliğiyle doğrudan "Neden?" zinciri (08).
    fn explain_event(&self, _event_id: u64) -> Vec<kb_core::WhyLine> {
        Vec::new()
    }
    /// Sıcak kuyruk, dönüm noktası arşivi ve toplam kronik sayacı (09).
    fn archive_status(&self) -> Option<(usize, usize, u64)> {
        None
    }
    /// Sıralamalar sekmesi: gerçek kişi/hane verisinden sıralı liste (grafikten ayrı).
    /// Harita kipi katmanı (canlı simülasyon); demo/arşivde yok.
    fn lens_data(&self, _s: &Snapshot, _lens: lens::Lens) -> Option<lens::LensData> {
        None
    }
    fn rankings(&self, _s: &Snapshot, _q: rankings::RankQuery) -> Option<RankedList> {
        None
    }
}

/// Kronik satırından "NEDEN?" paneli (önce yapısal olay kimliği, yoksa gün+metin).
/// Hazır dönem: son `years` yıl (ya da `None` ise kayıt defterinin tamamı), bitiş "şimdi".
fn rank_preset(span: Option<(u32, u32)>, years: Option<u32>) -> rankings::RankPeriod {
    let (first, last) = span.unwrap_or((1, 1));
    let from = years.map_or(first, |n| last.saturating_sub(n - 1).max(first));
    rankings::RankPeriod::Range { from, to: None }
}

/// Dönem başlangıç (`start`) ya da bitiş yılını `d` yıl kaydırır; aralık kayıt sınırlarında
/// ve başlangıç ≤ bitiş olacak biçimde kalır. Bitiş son yıla ulaşınca "şimdi" olur.
fn rank_step_year(period: rankings::RankPeriod, span: Option<(u32, u32)>, start: bool, d: i32) -> rankings::RankPeriod {
    let (first, last) = span.unwrap_or((1, 1));
    let (from, to) = match period {
        rankings::RankPeriod::Range { from, to } => (from, to),
        rankings::RankPeriod::Now => {
            let rankings::RankPeriod::Range { from, to } = rank_preset(span, Some(10)) else { unreachable!() };
            (from, to)
        }
    };
    let to_v = to.unwrap_or(last);
    let shift = |v: u32| (i64::from(v) + i64::from(d)).clamp(i64::from(first), i64::from(last)) as u32;
    let (from, to_v) = if start { (shift(from).min(to_v), to_v) } else { (from, shift(to_v).max(from)) };
    rankings::RankPeriod::Range { from, to: (to_v < last).then_some(to_v) }
}

fn why_panel(source: &dyn SnapshotSource, item: &ChronicleItem) -> Option<panels::AwayInfo> {
    let lines = item
        .event_id
        .map(|eid| source.explain_event(eid))
        .filter(|w| !w.is_empty())
        .unwrap_or_else(|| source.explain(item.day, &item.text));
    (!lines.is_empty()).then(|| panels::AwayInfo::why(lines))
}

const CANVAS: Vec2 = Vec2::new(1260., 780.);
const VIDEO_CANVAS: Vec2 = Vec2::new(1920., 1080.);
const HELP: &str = "kb-view [--seed N] [--demo] [--load DOSYA] [--resume] [--watch KLASÖR]\n  [--day N] [--minute 0..1439] [--zoom 1|2|3|4|5|6|8|10|12] [--center x,y] [--person ID] [--follow ID]\n  [--show-stances] [--show-prompt morning|sale|election]\n  [--show-interact ID|--show-interact-first] [--show-journal] [--show-stories] [--show-why] [--walk-market]\n  [--tab genel|kisilik|iliskiler|hafiza|kararlar] [--stats] [--stats-tab 0|1|2|3] [--lens servet|ruh|saglik|itibar|soy]\n  [--resolution WxH] [--screenshot DOSYA.png] [--director] [--clean-hud]\n  [--hud full|story|none] [--safe-area] [--text-scale 1.0-2.0] [--reduced-motion] [--high-contrast] [--fixed-camera]\n  [--make-video CIKIS.mp4 [--plan tanitim|uzun] [--keep-frames]]\nKB_RECORD=klasör;kare;tik_adımı ile PNG dizisi + frames.csv kaydedilir. 1× = 6 tik/sn.\nTuşlar: G günlük, T tutum, F odak, B geri, N ileri, R yavaşlatma, 0 kontrast, +/- yazı. Masaüstünde P sahiplen/bırak.\nWeb: izleme kipi; sahiplenme/oynatma yoktur, tıklayarak incele ve izle.";
const BASE_RATE: f64 = 6.;
/// Ortak dünya izleme hızı (`ui::SPEEDS` dizini): sunucu ile aynı 16×.
const WATCH_SPEED: usize = 3;

/// Kayıt adımından (kare başına tik) HUD hız düğmesi dizinini seçer.
/// Kayıtta hiçbir zaman 0 ("II") dönmez.
pub fn recording_speed_index(step: u64) -> usize {
    let eff = step.max(1) as f64 * 30. / BASE_RATE;
    ui::SPEEDS
        .iter()
        .enumerate()
        .skip(1)
        .min_by(|a, b| {
            (f64::from(*a.1) - eff)
                .abs()
                .total_cmp(&(f64::from(*b.1) - eff).abs())
        })
        .map(|(i, _)| i)
        .unwrap_or(1)
}

/// Sunum kipi: tam arayüz, hikâye (yalnız altyazı) ya da temiz çekim.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum HudMode {
    #[default]
    Full,
    Story,
    None,
}

impl HudMode {
    fn from_str(raw: &str) -> Option<Self> {
        match raw.to_lowercase().as_str() {
            "full" | "tam" => Some(Self::Full),
            "story" | "hikaye" | "hikâye" => Some(Self::Story),
            "none" | "temiz" | "yok" => Some(Self::None),
            _ => Option::None,
        }
    }
}

/// Görev 23: harita-anlatı geçmişi girdisi (kamera + seçim + sekme).
#[derive(Clone, Copy, Debug, PartialEq)]
struct NavEntry {
    center: Vec2,
    zoom: u32,
    selected: Option<u32>,
    card_tab: CardTab,
}

fn nav_push(back: &mut Vec<NavEntry>, fwd: &mut Vec<NavEntry>, cur: NavEntry) {
    if back.last().is_none_or(|p| {
        p.selected != cur.selected
            || p.center != cur.center
            || p.zoom != cur.zoom
            || p.card_tab as u8 != cur.card_tab as u8
    }) {
        back.push(cur);
        if back.len() > 64 {
            back.remove(0);
        }
        fwd.clear();
    }
}

struct Options {
    tick: u64,
    zoom: u32,
    center: Vec2,
    center_set: bool,
    person: Option<u32>,
    card_tab: CardTab,
    stats: bool,
    stats_tab: StatsTab,
    lens: lens::Lens,
    resolution: Option<Vec2>,
    output: Option<PathBuf>,
    make_video: Option<PathBuf>,
    video_plan: VideoPlan,
    keep_frames: bool,
    director: bool,
    clean_hud: bool,
    hud: HudMode,
    safe_area: bool,
    text_scale: f32,
    reduced_motion: bool,
    high_contrast: bool,
    fixed_camera: bool,
    seed: u64,
    demo: bool,
    load: Option<PathBuf>,
    resume: bool,
    watch: Option<PathBuf>,
    possess: Option<u32>,
    possess_first: bool,
    show_stances: bool,
    show_prompt: Option<PromptKind>,
    show_interact: Option<u32>,
    show_interact_first: bool,
    show_journal: bool,
    show_stories: bool,
    show_why: bool,
    walk_market: bool,
}

impl Options {
    fn parse(mut args: impl Iterator<Item = String>) -> Result<Option<Self>, String> {
        let mut options = Self {
            tick: 0,
            zoom: 3,
            center: vec2(80., 60.) * TILE,
            center_set: false,
            person: None,
            card_tab: CardTab::Genel,
            stats: false,
            stats_tab: StatsTab::Toplum,
            lens: lens::Lens::Off,
            resolution: None,
            output: None,
            make_video: None,
            video_plan: VideoPlan::Tanitim,
            keep_frames: false,
            director: false,
            clean_hud: false,
            hud: HudMode::Full,
            safe_area: false,
            text_scale: 1.0,
            reduced_motion: false,
            high_contrast: false,
            fixed_camera: false,
            seed: 1,
            demo: false,
            load: None,
            resume: false,
            watch: None,
            possess: None,
            possess_first: false,
            show_stances: false,
            show_prompt: None,
            show_interact: None,
            show_interact_first: false,
            show_journal: false,
            show_stories: false,
            show_why: false,
            walk_market: false,
        };
        let (mut day, mut minute) = (20_u64, 540_u64);
        let mut day_set = false;
        while let Some(arg) = args.next() {
            let mut value = || args.next().ok_or_else(|| format!("{arg}: değer eksik"));
            let invalid = || format!("{arg}: geçersiz değer");
            match arg.as_str() {
                "--demo" => options.demo = true,
                "--help" | "-h" => return Ok(None),
                "--seed" => options.seed = value()?.parse().map_err(|_| invalid())?,
                "--load" => options.load = Some(value()?.into()),
                "--resume" => options.resume = true,
                "--watch" => options.watch = Some(value()?.into()),
                "--day" => {
                    day = value()?.parse().map_err(|_| invalid())?;
                    day_set = true;
                }
                "--minute" => {
                    minute = value()?
                        .parse()
                        .ok()
                        .filter(|m| *m < u64::from(TICKS_PER_DAY))
                        .ok_or_else(invalid)?;
                    day_set = true;
                }
                "--zoom" => {
                    options.zoom = value()?
                        .parse()
                        .ok()
                        .filter(|z| zoom::is_valid_zoom(*z))
                        .ok_or_else(invalid)?;
                }
                "--center" => {
                    let coords = value()?;
                    let (x, y) = coords.split_once(',').ok_or_else(invalid)?;
                    let number = |s: &str| {
                        s.parse::<f32>()
                            .ok()
                            .filter(|v| v.is_finite())
                            .ok_or_else(invalid)
                    };
                    options.center = vec2(number(x)?, number(y)?) * TILE;
                    options.center_set = true;
                }
                "--person" | "--follow" => {
                    options.person = Some(value()?.parse().map_err(|_| invalid())?)
                }
                "--tab" => {
                    let raw = value()?;
                    options.card_tab = CardTab::from_str(&raw).ok_or_else(invalid)?;
                }
                "--stats" => options.stats = true,
                "--lens" => {
                    let raw = value()?;
                    options.lens = lens::Lens::from_name(&raw).ok_or_else(invalid)?;
                }
                "--stats-tab" => {
                    let raw = value()?;
                    options.stats_tab = match raw.to_lowercase().as_str() {
                        "0" | "ekonomi" | "nufus" | "nüfus" => StatsTab::Toplum,
                        "1" | "kisilik" | "kişilik" | "p1" => StatsTab::Kisilik,
                        "2" | "siyaset" | "toplum" | "toplum-siyaset" | "p2" => StatsTab::Siyaset,
                        "3" | "siralama" | "sıralama" | "siralamalar" | "sıralamalar" | "rank" => {
                            StatsTab::Siralamalar
                        }
                        _ => return Err(invalid()),
                    };
                }
                "--resolution" => {
                    let raw = value()?;
                    let res_err = || {
                        "--resolution: WxH biçiminde ve 640..=7680 aralığında olmalı (örn. 1280x720)"
                            .to_owned()
                    };
                    let (w, h) = raw
                        .split_once('x')
                        .or_else(|| raw.split_once('X'))
                        .ok_or_else(res_err)?;
                    let parse_dim = |s: &str| {
                        s.parse::<u32>()
                            .ok()
                            .filter(|&v| (640..=7680).contains(&v))
                            .ok_or_else(res_err)
                    };
                    options.resolution = Some(vec2(parse_dim(w)? as f32, parse_dim(h)? as f32));
                }
                "--screenshot" => options.output = Some(value()?.into()),
                "--make-video" => {
                    options.make_video = Some(value()?.into());
                    options.director = true;
                }
                "--plan" => {
                    let raw = value()?;
                    options.video_plan = VideoPlan::from_str(&raw).ok_or_else(invalid)?;
                }
                "--keep-frames" => options.keep_frames = true,
                "--director" => options.director = true,
                "--clean-hud" | "--no-card" => options.clean_hud = true,
                "--hud" => {
                    options.hud = HudMode::from_str(&value()?).ok_or_else(invalid)?;
                }
                "--safe-area" => options.safe_area = true,
                "--text-scale" => {
                    options.text_scale = value()?
                        .parse::<f32>()
                        .ok()
                        .filter(|v| (1.0..=2.0).contains(v))
                        .ok_or_else(invalid)?;
                }
                "--reduced-motion" => options.reduced_motion = true,
                "--high-contrast" => options.high_contrast = true,
                "--fixed-camera" => options.fixed_camera = true,
                "--possess" => {
                    options.possess = Some(value()?.parse().map_err(|_| invalid())?);
                }
                "--possess-first" => options.possess_first = true,
                "--show-stances" => options.show_stances = true,
                "--show-prompt" => {
                    let raw = value()?;
                    options.show_prompt = Some(match raw.to_lowercase().as_str() {
                        "morning" | "sabah" => PromptKind::MorningPlan,
                        "sale" | "satis" | "pazar" => PromptKind::MarketSale,
                        "election" | "secim" => PromptKind::ElectionVote,
                        _ => return Err(invalid()),
                    });
                }
                "--show-interact" => {
                    options.show_interact = Some(value()?.parse().map_err(|_| invalid())?);
                }
                "--show-interact-first" => options.show_interact_first = true,
                "--show-journal" => options.show_journal = true,
                "--show-stories" => options.show_stories = true,
                "--show-why" => options.show_why = true,
                "--walk-market" => options.walk_market = true,
                _ => return Err(format!("Bilinmeyen seçenek: {arg}")),
            }
        }
        if day_set {
            options.tick = day
                .checked_mul(u64::from(TICKS_PER_DAY))
                .and_then(|t| t.checked_add(minute))
                .ok_or_else(|| "Gün değeri çok büyük".to_owned())?;
        }
        Ok(Some(options))
    }
}

struct Record {
    folder: PathBuf,
    count: u32,
    step: u64,
}

impl Record {
    fn from_env() -> Result<Option<Self>, String> {
        let raw = match std::env::var("KB_RECORD") {
            Ok(raw) => raw,
            Err(std::env::VarError::NotPresent) => return Ok(None),
            Err(err) => return Err(format!("KB_RECORD: {err}")),
        };
        let invalid =
            || "KB_RECORD biçimi: klasör;kare;tik_adımı (kare ve adım pozitif)".to_owned();
        let mut parts = raw.rsplitn(3, ';');
        let step = parts
            .next()
            .and_then(|s| s.parse().ok())
            .filter(|n| *n > 0)
            .ok_or_else(invalid)?;
        let count = parts
            .next()
            .and_then(|s| s.parse().ok())
            .filter(|n| *n > 0)
            .ok_or_else(invalid)?;
        let folder = parts
            .next()
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .ok_or_else(invalid)?;
        Ok(Some(Self {
            folder,
            count,
            step,
        }))
    }
}

fn texture_target(size: Vec2) -> RenderTarget {
    let t = render_target(size.x as u32, size.y as u32);
    t.texture.set_filter(FilterMode::Nearest);
    t
}

/// 1080p'de 1×, 4K (2160p) ekranda 2× tam sayı arayüz ölçeği.
pub fn compute_ui_scale(canvas: Vec2) -> f32 {
    if canvas.y >= 1500. && canvas.x >= 2400. {
        2.
    } else {
        1.
    }
}

fn make_canvas(zoom: u32, s: &Snapshot, explicit: Option<Vec2>, offline: bool) -> Vec2 {
    if let Some(res) = explicit {
        return res;
    }
    if zoom == 1 {
        return vec2(s.width as f32, s.height as f32) * TILE;
    }
    if offline {
        CANVAS
    } else {
        // Uzak ara basamaklarda tuval ekranın k katıdır (GPU doku sınırıyla).
        let base = vec2(screen_width().max(960.), screen_height().max(640.));
        let k = zoom::canvas_k().min(4096. / base.x.max(base.y)).max(1.);
        if k != zoom::canvas_k() {
            zoom::set_canvas_k(k);
        }
        (base * k).floor()
    }
}

fn fit(size: Vec2) -> (f32, Vec2) {
    let window = vec2(screen_width(), screen_height());
    let r = window / size;
    let scale = r.x.min(r.y);
    (scale, (window - size * scale) / 2.)
}

fn save_png(t: &RenderTarget, path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    }
    let filename = path
        .to_str()
        .ok_or_else(|| "PNG yolu UTF-8 olmalı".to_owned())?;
    t.texture.get_texture_data().export_png(filename);
    Ok(())
}

struct Drag {
    start: Vec2,
    last: Vec2,
    moved: bool,
}

/// Tam kronik kaydırma çubuğu sürüklemesi (fare ya da dokunma işaretçisi).
struct ChronDrag {
    /// Basma noktasının tutamak tepesine uzaklığı (tuval/UI pikselleri).
    grab: f32,
}

/// Yakınlaştırmayı imleç merkezli uygular; tuval boyutu büyüyüp küçülebilir.
#[allow(clippy::too_many_arguments)]
fn apply_zoom_to(
    zoom: &mut u32,
    next_k: f32,
    center: &mut Vec2,
    size: &mut Vec2,
    target: &mut RenderTarget,
    snapshot: &Snapshot,
    effective_res: Option<Vec2>,
    offline: bool,
    fixed_camera: bool,
    mouse_canvas: Vec2,
    mouse_pos: Vec2,
    next_zoom: u32,
) {
    if (next_zoom == *zoom && (next_k - zoom::canvas_k()).abs() < 0.01)
        || !zoom::is_valid_zoom(next_zoom)
    {
        return;
    }
    zoom::set_canvas_k(if offline { 1. } else { next_k });
    let new_size = make_canvas(next_zoom, snapshot, effective_res, offline);
    if !fixed_camera {
        let (new_scale, new_offset) = fit(new_size);
        let new_mouse = (mouse_pos - new_offset) / new_scale;
        *center = zoom::cursor_centered_center(
            *center,
            *zoom,
            *size,
            mouse_canvas,
            next_zoom,
            new_size,
            new_mouse,
            vec2(snapshot.width as f32, snapshot.height as f32) * TILE,
        );
    }
    *zoom = next_zoom;
    if new_size != *size {
        *size = new_size;
        *target = texture_target(new_size);
    }
}

struct VideoJob {
    out_mp4: PathBuf,
    frames_dir: PathBuf,
    csv_path: PathBuf,
    segments: Vec<Segment>,
    seg_idx: usize,
    seg_frame: u32,
    global_frame: u32,
    keep_frames: bool,
}

async fn run(
    source: &dyn SnapshotSource,
    live: Option<&live::Live>,
    opts: Options,
    record: Option<Record>,
) -> Result<(), String> {
    let atlas = Atlas::new();
    let video_mode = opts.make_video.is_some();
    let offline = opts.output.is_some() || record.is_some() || video_mode;
    if let Some(l) = live {
        l.set_quiet(offline);
    }

    let mut video_job = if let Some(out_mp4) = opts.make_video.clone() {
        preflight_ffmpeg()?;
        let loaded_day = if opts.demo {
            Some(0)
        } else if opts.load.is_some() || opts.resume {
            live.map(|l| l.tick() / u64::from(TICKS_PER_DAY))
        } else {
            None
        };
        let segments = build_segments(opts.video_plan, opts.seed, loaded_day);
        let (frames_dir, csv_path) = video_paths(&out_mp4);
        if frames_dir.exists() {
            let _ = std::fs::remove_dir_all(&frames_dir);
        }
        std::fs::create_dir_all(&frames_dir)
            .map_err(|e| format!("{}: {e}", frames_dir.display()))?;
        println!(
            "Video planı '{}' (tohum {}): {} bölüm, {} kare → {}",
            opts.video_plan.name(),
            opts.seed,
            segments.len(),
            segments.iter().map(|s| s.frames).sum::<u32>(),
            out_mp4.display(),
        );
        Some(VideoJob {
            out_mp4,
            frames_dir,
            csv_path,
            segments,
            seg_idx: 0,
            seg_frame: 0,
            global_frame: 0,
            keep_frames: opts.keep_frames,
        })
    } else {
        None
    };

    let mut frame_log: Option<FrameLog> = if let Some(vj) = &video_job {
        Some(FrameLog::create(&vj.csv_path)?)
    } else if let Some(r) = &record {
        Some(FrameLog::create(&r.folder.join("frames.csv"))?)
    } else {
        None
    };

    let tick0 = if let Some(vj) = &video_job {
        vj.segments[0].start_tick()
    } else {
        match (live, opts.tick) {
            (Some(l), 0) => l.tick(),
            (_, t) => t,
        }
    };

    let effective_res = if video_mode {
        Some(opts.resolution.unwrap_or(VIDEO_CANVAS))
    } else {
        opts.resolution
    };

    let mut clock = tick0 as f64;
    let mut tick = tick0;
    let mut snapshot = source.snapshot(tick);
    let mut previous = snapshot.clone();
    let mut center = if opts.center_set {
        opts.center
    } else {
        vec2(snapshot.width as f32 / 2., snapshot.height as f32 / 2.) * TILE
    };
    let mut zoom = opts.zoom;
    let mut size = make_canvas(zoom, &snapshot, effective_res, offline);
    let mut target = texture_target(size);
    let mut selected = opts.person;
    let mut place: Option<PlaceSel> = None;
    let mut place_scroll = 0usize;
    let mut show_stances = opts.show_stances;
    let mut show_journal = opts.show_journal;
    let mut text_scale = opts.text_scale;
    let mut reduced_motion = opts.reduced_motion;
    let mut high_contrast = opts.high_contrast;
    let fixed_camera = opts.fixed_camera;
    let hud_mode = opts.hud;
    let mut interact_target: Option<(u32, Vec2)> = None;
    let mut follow_player = false;
    let mut was_waiting = false;
    let mut prompt_market = true;
    let mut prompt_tavern = false;

    // Başlangıç oyuncu modu bayraklarını uygula (yalnız masaüstü; herkese açık WASM'da asla).
    if let Some(l) = live.filter(|l| !l.is_watch() && ui::possession_enabled()) {
        let initial_possess = opts
            .possess
            .or_else(|| opts.possess_first.then(|| l.first_adult_id()).flatten());
        if let Some(pid) = initial_possess {
            l.player_cmd(PlayerCommand::Input(PlayerInputKind::Possess {
                person_id: pid,
            }));
            follow_player = true;
            if selected.is_none() {
                selected = Some(pid);
            }
            if opts.walk_market {
                if let Some((mx, my)) = l.market_xy() {
                    let tile = my * snapshot.width + mx;
                    l.player_cmd(PlayerCommand::Input(PlayerInputKind::WalkTo { tile }));
                }
            }
            if let Some(pk) = opts.show_prompt {
                l.player_cmd(PlayerCommand::ForcePromptForPreview(pk));
            }
            let interact_id = opts
                .show_interact
                .or_else(|| opts.show_interact_first.then(|| l.second_adult_id(pid)).flatten());
            if let Some(tid) = interact_id {
                selected = Some(tid);
                let card = ui::card_rect(size);
                let iw = player_ui::interact_menu_rect(size, Vec2::ZERO).w;
                interact_target = Some((tid, vec2((card.x - iw - 10.).max(16.), 150.)));
            }
            snapshot = source.snapshot(tick);
            previous = snapshot.clone();
        }
    }
    let mut card_tab = opts.card_tab;
    let mut stats_tab = opts.stats_tab;
    let mut speed = if let Some(vj) = &video_job {
        recording_speed_index(vj.segments[0].step)
    } else if let Some(r) = record.as_ref() {
        recording_speed_index(r.step)
    } else if live.is_some_and(|l| l.is_watch()) {
        WATCH_SPEED
    } else {
        usize::from(!offline)
    };
    let mut last_nonzero_speed = speed.max(1);
    let mut chronicle = true;
    let mut big_chronicle = false;
    let mut chron_scroll = 0usize;
    let mut chron_drag: Option<ChronDrag> = None;
    let mut chron_touch_id: Option<u64> = None;
    let mut away_scroll = 0usize;
    let mut rank_q = rankings::RankQuery::default();
    // Harita kipi (K tuşu): servet/ruh hâli/sağlık/itibar/soy katmanı.
    let mut map_lens = opts.lens;
    // Sıralama listesi kaydırma (tekerlek); sorgu değişince başa döner.
    let mut rank_scroll: usize = 0;
    let mut stats = opts.stats;
    let mut card_scroll = 0usize;
    let mut journal_scroll = 0usize;
    let mut ledger_jump = false;
    let mut nav_back: Vec<NavEntry> = vec![NavEntry {
        center,
        zoom,
        selected,
        card_tab,
    }];
    let mut nav_forward: Vec<NavEntry> = Vec::new();
    let mut nav_guard = false;
    let mut previous_selection = selected;
    let mut previous_tab = card_tab;
    let mut away = live.and_then(|l| l.away());
    let mut last_fast = false;
    let mut target_center: Option<Vec2> = None;
    let mut last_toast_key: Option<(Option<u64>, String)> = None;
    let mut toast_item: Option<ChronicleItem> = None;
    let mut toast_ttl: f32 = 0.;
    let mut heroes_day: Option<u64> = None;
    let mut show_away = !offline && away.is_some();
    if opts.show_stories {
        if let Some(l) = live {
            away = Some(l.stories_panel());
            show_away = true;
        }
    }
    if opts.show_why {
        // En yeni, zinciri en zengin kronik satırı (ekran görüntüsü denetimi için).
        if let Some(l) = live {
            let best = l
                .chronicle_entries_tail()
                .iter()
                .rev()
                .take(24)
                .map(|it| l.explain(it.day, &it.text))
                .max_by_key(|w| w.len());
            if let Some(lines) = best.filter(|w| !w.is_empty()) {
                away = Some(panels::AwayInfo::why(lines));
                show_away = true;
            }
        }
    }
    let mut director = (opts.director || video_mode).then(|| director::Director::new(opts.seed));
    let mut subtitle: Option<String> = None;
    let mut director_labels = false;
    let mut drag: Option<Drag> = None;
    let mut frame = 0_u32;
    let mut animation = 0_f64;

    loop {
        if !offline && effective_res.is_none() && zoom != 1 {
            let desired = make_canvas(zoom, &snapshot, None, false);
            if desired != size {
                size = desired;
                target = texture_target(size);
            }
        }
        let mut active_seg_name = "klip";
        if let Some(vj) = &video_job {
            let seg = &vj.segments[vj.seg_idx];
            active_seg_name = seg.name;
            speed = recording_speed_index(seg.step);
            tick = seg
                .start_tick()
                .saturating_add(u64::from(vj.seg_frame).saturating_mul(seg.step));
            let now = source.snapshot(tick);
            previous = std::mem::replace(&mut snapshot, now);
        } else if let Some(r) = &record {
            tick = opts
                .tick
                .saturating_add(u64::from(frame).saturating_mul(r.step));
            let now = source.snapshot(tick);
            previous = std::mem::replace(&mut snapshot, now);
        } else if !offline {
            if let Some(l) = live.filter(|l| l.is_watch()) {
                // Ortak dünya: sunucu günde bir checkpoint yazar (16×'te ~15 sn). Arada
                // aynı belirlenimci dünya yerelde sabit 16× yürütülür (ayna); her yeni
                // checkpoint gelince sunucu durumu esas alınır, yerel tike yetiştirilir.
                let before = l.tick();
                l.poll_watch();
                let adopted = l.tick();
                if adopted != before {
                    // Yeni checkpoint geldi: yerel saat geride kaldıysa ileri al.
                    clock = clock.max(adopted as f64);
                    if adopted > tick + 1 {
                        tick = adopted;
                        snapshot = source.snapshot(adopted);
                        previous = snapshot.clone();
                    }
                }
                if l.watch_connected() {
                    clock += get_frame_time().min(0.1) as f64
                        * BASE_RATE
                        * f64::from(ui::SPEEDS[WATCH_SPEED]);
                }
                let now = clock.floor() as u64;
                if now > tick {
                    let capped = now.min(tick.saturating_add(2000));
                    previous = if capped == tick + 1 {
                        std::mem::replace(&mut snapshot, source.snapshot(capped))
                    } else {
                        let p = source.snapshot(capped.saturating_sub(1));
                        snapshot = source.snapshot(capped);
                        p
                    };
                    tick = l.tick();
                    clock = clock.min(tick as f64 + 0.999);
                }
            } else {
                let waiting_now = live.is_some_and(|l| l.player_is_waiting());
                if !waiting_now {
                    clock +=
                        get_frame_time().min(0.1) as f64 * BASE_RATE * f64::from(ui::SPEEDS[speed]);
                    let now = clock.floor() as u64;
                    if now != tick {
                        let capped = now.min(tick.saturating_add(2000));
                        if capped > tick {
                            previous = source.snapshot(capped.saturating_sub(1));
                            snapshot = source.snapshot(capped);
                            tick = live.map(|l| l.tick()).unwrap_or(capped);
                            clock = clock.min(tick as f64 + 0.999);
                        }
                    }
                }
            }
        }
        // Herkese açık WASM'da sahiplenme/oynatma yüzeyi tamamen kapalıdır.
        let possession_ui = !offline && ui::possession_enabled();
        let possessed = if possession_ui { live.and_then(|l| l.player_active()) } else { None };
        let active_prompt = if possession_ui { live.and_then(|l| l.player_prompt()) } else { None };
        let waiting_now = active_prompt.is_some();
        if waiting_now && !was_waiting {
            if speed > 1 {
                speed = 1;
            }
            if let Some(l) = live {
                tick = l.tick();
                clock = tick as f64;
            }
            if let Some(pr) = &active_prompt {
                prompt_market = pr.default_market;
                prompt_tavern = pr.default_tavern;
            }
            interact_target = None;
            show_stances = false;
            stats = false;
            big_chronicle = false;
            show_away = false;
        }
        was_waiting = waiting_now;
        // 16× ve üstünden dönüşte "sen hızlı sararken" hikâyeleri.
        if let Some(l) = live.filter(|_| !offline) {
            let fast = speed >= 3;
            if fast != last_fast {
                if let Some(info) = l.note_speed(fast) {
                    away = Some(info);
                    away_scroll = 0;
                    show_away = true;
                }
                last_fast = fast;
            }
        }
        let player_hud_info = if possession_ui { live.and_then(|l| l.player_hud_info()) } else { None };
        let walk_goal = live.and_then(|l| l.player_manual_goal()).map(|g| g.tile);
        let player_notice = live.and_then(|l| l.player_notice());
        if possessed.is_none() {
            show_stances = false;
            interact_target = None;
            follow_player = false;
        }
        if offline {
            animation = if reduced_motion {
                0.
            } else {
                (tick % 100_000) as f64 / 6.
            };
        } else if speed != 0 && !waiting_now && !reduced_motion {
            animation += get_frame_time() as f64 * (ui::SPEEDS[speed] as f64).sqrt();
        }
        let alpha = if offline || waiting_now || reduced_motion {
            1.
        } else {
            clock.fract() as f32
        };
        let positions = people_positions(
            if offline { &snapshot } else { &previous },
            &snapshot,
            alpha,
        );
        let camera_target = if fixed_camera || director.is_some() {
            target_center = None;
            None
        } else if follow_player && possessed.is_some() {
            target_center = None;
            possessed
        } else if selected.is_some() && (!offline || opts.person.is_some() || possessed.is_some()) {
            selected
        } else {
            None
        };
        let ease_dt = if offline || reduced_motion {
            0.
        } else {
            get_frame_time().min(0.1)
        };
        if let Some(cid) = camera_target {
            if let Some(idx) = snapshot.people.iter().position(|p| p.id == cid) {
                let goal = positions[idx];
                if let Some(tc) = target_center.as_mut() {
                    *tc = goal;
                    if ease_dt <= 0. || center.distance(goal) < 1.5 {
                        center = goal;
                        target_center = None;
                    } else {
                        center += (goal - center) * (1. - (-10. * ease_dt).exp());
                    }
                } else {
                    center = goal;
                }
            }
        } else if let Some(tc) = target_center {
            if ease_dt <= 0. || center.distance(tc) < 1.5 {
                center = tc;
                target_center = None;
            } else {
                center += (tc - center) * (1. - (-10. * ease_dt).exp());
            }
        }
        if let Some(d) = director.as_mut() {
            // Hikâye kahramanları günde bir tazelenir.
            let day_now = tick / u64::from(TICKS_PER_DAY);
            if let Some(l) = live.filter(|_| heroes_day != Some(day_now)) {
                d.set_heroes(l.story_heroes());
                heroes_day = Some(day_now);
            }
            let dt = if reduced_motion {
                0.
            } else if offline {
                1. / 30.
            } else {
                get_frame_time().min(0.1)
            };
            let dir_entries = source.director_chronicle();
            let (c, z, sub, track, labels) = d.update(
                &snapshot,
                &positions,
                tick,
                offline,
                dt,
                center,
                zoom,
                &dir_entries,
                size,
            );
            center = c;
            if z != zoom {
                zoom = z;
                let new_size = make_canvas(zoom, &snapshot, effective_res, offline);
                if new_size != size {
                    size = new_size;
                    target = texture_target(size);
                }
            }
            selected = if opts.clean_hud { None } else { track };
            subtitle = sub;
            director_labels = labels;
        }
        // Ara basamakta tuval ekranın k katı: arayüz de k kat çizilip aynı boyda görünür.
        let ui_k = if !offline && effective_res.is_none() && zoom != 1 {
            zoom::canvas_k()
        } else {
            1.
        };
        let ui_scale = compute_ui_scale(size / ui_k) * ui_k;
        let ui_size = (size / ui_scale).floor();
        font::set_text_scale(text_scale);
        font::set_high_contrast(high_contrast);
        let panels_visible = hud_mode == HudMode::Full;
        let (scale, offset) = fit(size);
        let mouse_canvas = (Vec2::from(mouse_position()) - offset) / scale;
        let mouse_ui = mouse_canvas / ui_scale;
        let on_canvas = Rect::new(0., 0., size.x, size.y).contains(mouse_canvas);
        let mut view = View::new(center, size, zoom, &snapshot);

        // Kronik satırlarını (aktör bağlantılarıyla) hazırla.
        let mut tail_items = source.chronicle_entries_tail();
        if tail_items.is_empty() && !snapshot.chronicle_tail.is_empty() {
            tail_items = snapshot
                .chronicle_tail
                .iter()
                .map(|t| ChronicleItem {
                    event_id: None,
                    day: snapshot.day(),
                    text: t.clone(),
                    actors: Vec::new(),
                })
                .collect();
        }
        let full_chronicle: Vec<ChronicleItem> = big_chronicle
            .then(|| source.chronicle_entries_all())
            .unwrap_or_default();
        if toast_ttl > 0. && !offline {
            toast_ttl = (toast_ttl - get_frame_time().min(0.1)).max(0.);
            if toast_ttl <= 0. {
                toast_item = None;
            }
        }
        if let Some(last) = tail_items.last() {
            let key = (last.event_id, last.text.clone());
            match &last_toast_key {
                None => {
                    // İlk karede başlangıç kayıtlarını sessizce işaretle (spam olmasın).
                    last_toast_key = Some(key);
                }
                Some(prev) if prev != &key => {
                    last_toast_key = Some(key);
                    if !offline {
                        toast_item = Some(last.clone());
                        toast_ttl = 5.0;
                    }
                }
                _ => {}
            }
        }
        // Sıralamalar yalnız sekme açıkken ve tıklama konumu için güncel anlık görüntüden hesaplanır.
        let ranked_now: Option<RankedList> = (stats && stats_tab == StatsTab::Siralamalar)
            .then(|| source.rankings(&snapshot, rank_q))
            .flatten();
        rank_scroll = rank_scroll.min(ranked_now.as_ref().map_or(0, |l| l.rows.len().saturating_sub(1)));
        let ranked_view: Option<RankedList> = ranked_now.as_ref().map(|l| {
            let mut v = l.clone();
            v.rows.drain(..rank_scroll.min(v.rows.len()));
            v
        });

        if selected.is_some() {
            place = None;
        }
        let place_info = place
            .filter(|_| panels_visible && selected.is_none())
            .and_then(|sel| source.place_info(sel));
        if place.is_some() && place_info.is_none() && panels_visible {
            // Yıkılan yapı / ölen hayvan: kart kendiliğinden kapanır.
            place = None;
        }
        let over_place = place_info.is_some() && ui::card_rect(ui_size).contains(mouse_ui);
        let has_player_hud = panels_visible
            && player_hud_info
                .as_ref()
                .is_some_and(|_| !stats && !big_chronicle && !show_away);
        let toast_rect_now = if panels_visible
            && !stats
            && !big_chronicle
            && !show_away
            && active_prompt.is_none()
            && !show_stances
            && toast_ttl > 0.
        {
            toast_item.as_ref().and_then(|it| {
                let top_base = ui::top_bar_rect(ui_size, live.is_some_and(|l| l.is_watch())).bottom();
                let top_y = if map_lens != crate::lens::Lens::Off {
                    top_base + 60.
                } else {
                    top_base + 8.
                };
                let msg = font::strip_ids(&it.text);
                ui::toast_rect(ui_size, has_player_hud, selected.is_some(), top_y, &msg)
            })
        } else {
            None
        };
        let over_card =
            panels_visible && selected.is_some() && ui::card_rect(ui_size).contains(mouse_ui);
        let over_stats =
            panels_visible && stats && ui::stats_rect(ui_size).contains(mouse_ui);
        let over_big =
            panels_visible && big_chronicle && ui::chronicle_big_rect(ui_size).contains(mouse_ui);
        let over_away =
            panels_visible && show_away && ui::away_rect(ui_size).contains(mouse_ui);
        let over_player_hud = has_player_hud
            && player_hud_info.as_ref().is_some_and(|info| {
                player_ui::player_hud_rect(ui_size, show_journal, info.goals.len())
                    .contains(mouse_ui)
                    || (show_journal
                        && player_ui::player_journal_rect(ui_size).contains(mouse_ui))
            });
        let over_journal = has_player_hud
            && show_journal
            && player_ui::player_journal_rect(ui_size).contains(mouse_ui);
        let over_civic = panels_visible
            && !stats
            && !big_chronicle
            && !show_away
            && ui::civic_banner_msg(&snapshot)
                .and_then(|msg| ui::civic_banner_rect(ui_size, has_player_hud, selected.is_some(), &msg))
                .is_some_and(|cr| cr.contains(mouse_ui));
        let over_stances = panels_visible
            && show_stances
            && possessed.is_some()
            && player_ui::stances_panel_rect(ui_size).contains(mouse_ui);
        let over_prompt = active_prompt
            .as_ref()
            .is_some_and(|pr| player_ui::prompt_modal_rect(ui_size, pr).contains(mouse_ui));
        let over_interact = panels_visible
            && interact_target
                .is_some_and(|(_, anchor)| player_ui::interact_menu_rect(ui_size, anchor).contains(mouse_ui));
        let show_chron_hud = panels_visible
            && chronicle
            && !stats
            && !tail_items.is_empty()
            && subtitle.as_deref().unwrap_or("").is_empty();
        let over_chron = show_chron_hud
            && ui::chronicle_rect(ui_size, tail_items.len().max(1)).contains(mouse_ui);
        let over_hud = over_card
            || over_place
            || over_stats
            || over_big
            || over_away
            || over_chron
            || over_player_hud
            || over_civic
            || over_stances
            || over_prompt
            || over_interact
            || (panels_visible
                && (mouse_ui.y < ui::top_bar_bottom() + 2.
                    || mouse_ui.y > ui_size.y - ui::footer_height() - 10.));

        if !offline {
            if let (Some(l), Some(pr)) = (
                live.filter(|l| !l.is_watch() && hud_mode != HudMode::None),
                active_prompt.as_ref(),
            ) {
                // Duraklatan soru penceresi: klavye 1-9 veya tıklama ile cevapla.
                let mut chosen_idx: Option<usize> = None;
                let num_keys = [
                    KeyCode::Key1,
                    KeyCode::Key2,
                    KeyCode::Key3,
                    KeyCode::Key4,
                    KeyCode::Key5,
                    KeyCode::Key6,
                    KeyCode::Key7,
                    KeyCode::Key8,
                    KeyCode::Key9,
                ];
                for (i, k) in num_keys.into_iter().enumerate() {
                    if i < pr.options.len()
                        && player_ui::prompt_option_visible(ui_size, pr, i)
                        && is_key_pressed(k)
                    {
                        chosen_idx = Some(i);
                        break;
                    }
                }
                if on_canvas && is_mouse_button_pressed(MouseButton::Left) {
                    if let Some(hit) = player_ui::prompt_modal_hit(ui_size, pr, mouse_ui) {
                        match hit {
                            player_ui::PromptHit::ToggleMarket => prompt_market = !prompt_market,
                            player_ui::PromptHit::ToggleTavern => prompt_tavern = !prompt_tavern,
                            player_ui::PromptHit::Option(i) => chosen_idx = Some(i),
                        }
                    }
                }
                if let Some(i) = chosen_idx.filter(|&i| i < pr.options.len()) {
                    let opt = &pr.options[i];
                    let out_b = if pr.has_morning_flags {
                        i32::from(prompt_market) | (i32::from(prompt_tavern) << 1)
                    } else {
                        opt.out_b
                    };
                    let cmd = if pr.kind == PromptKind::Succession {
                        let next_person = (opt.out_a >= 0).then_some(opt.out_a as u32);
                        if let Some(nid) = next_person {
                            selected = Some(nid);
                            follow_player = true;
                        } else {
                            follow_player = false;
                        }
                        PlayerCommand::Input(PlayerInputKind::SuccessionPick { next_person })
                    } else {
                        PlayerCommand::Input(PlayerInputKind::Decision {
                            person_id: pr.person_id,
                            kind: pr.decision_kind,
                            phase: pr.phase,
                            out_a: opt.out_a,
                            out_b,
                        })
                    };
                    l.player_cmd(cmd);
                    snapshot = source.snapshot(tick);
                }
            } else if show_stances && !stats && !big_chronicle && !show_away {
                if is_key_pressed(KeyCode::T) || is_key_pressed(KeyCode::Escape) {
                    show_stances = false;
                } else if on_canvas && is_mouse_button_pressed(MouseButton::Left) {
                    if let Some(hit) = player_ui::stances_panel_hit(ui_size, mouse_ui) {
                        match hit {
                            player_ui::StancePanelHit::Close => show_stances = false,
                            other => {
                                if let Some(l) = live.filter(|l| !l.is_watch()) {
                                    let updated =
                                        player_ui::apply_stance_click(l.player_stances(), other);
                                    l.player_cmd(PlayerCommand::Input(
                                        PlayerInputKind::SetStances(updated),
                                    ));
                                }
                            }
                        }
                    } else {
                        show_stances = false;
                    }
                }
            } else if show_away {
                let wheel = mouse_wheel().1;
                if wheel != 0. {
                    let max_away = away
                        .as_ref()
                        .map(|a| ui::away_max_scroll(ui_size, a))
                        .unwrap_or(usize::MAX);
                    away_scroll = away_scroll
                        .saturating_add_signed(if wheel < 0. { 3 } else { -3 })
                        .min(max_away);
                }
                if on_canvas && is_mouse_button_pressed(MouseButton::Left) {
                    // Hikâyeye tıklamak kahramanı seçer ve kamerayı ona götürür.
                    if let Some(hero) = away
                        .as_ref()
                        .and_then(|a| ui::away_hero_at(ui_size, a, away_scroll, mouse_ui))
                    {
                        selected = Some(hero);
                        if Some(hero) != possessed {
                            follow_player = false;
                        }
                        if let Some(idx) = snapshot.people.iter().position(|p| p.id == hero) {
                            if !offline && !reduced_motion && !fixed_camera {
                                target_center = Some(positions[idx]);
                            } else {
                                center = positions[idx];
                                target_center = None;
                            }
                        }
                        show_away = false;
                    } else if ui::away_close_at(ui_size, mouse_ui) || !over_away {
                        show_away = false;
                    }
                }
                if is_key_pressed(KeyCode::Enter)
                    || is_key_pressed(KeyCode::Space)
                    || is_key_pressed(KeyCode::Escape)
                    || is_key_pressed(KeyCode::H)
                {
                    show_away = false;
                }
            } else if big_chronicle {
                let wheel = mouse_wheel().1;
                if wheel != 0. {
                    let max = ui::big_chronicle_max_scroll(ui_size, &full_chronicle);
                    chron_scroll =
                        chron_scroll.saturating_add_signed(if wheel < 0. { 3 } else { -3 });
                    chron_scroll = chron_scroll.min(max);
                }
                // Tam kronik kaydırma çubuğu: işaretçi/dokunma ile tutamak sürükleme ya da
                // track'e tıklayıp tutamağı oraya taşıma (tekerlekten bağımsız gerçek sürükleme).
                let mut touch_drags = false;
                for t in touches() {
                    let t_canvas = (Vec2::from(t.position) - offset) / scale;
                    let t_ui = t_canvas / ui_scale;
                    match t.phase {
                        TouchPhase::Started => {
                            if let Some((g, grab)) = ui::big_chronicle_scrollbar_grab(
                                ui_size,
                                &full_chronicle,
                                chron_scroll,
                                t_ui,
                            ) {
                                chron_touch_id = Some(t.id);
                                chron_drag = Some(ChronDrag { grab });
                                chron_scroll = ui::chron_scroll_from_pointer(&g, t_ui.y, Some(grab)).min(g.max);
                                touch_drags = true;
                            }
                        }
                        TouchPhase::Moved | TouchPhase::Stationary => {
                            if chron_touch_id == Some(t.id) {
                                touch_drags = true;
                                if let (Some(d), Some(g)) = (
                                    &chron_drag,
                                    ui::big_chronicle_scrollbar(ui_size, &full_chronicle, chron_scroll),
                                ) {
                                    chron_scroll = ui::chron_scroll_from_pointer(&g, t_ui.y, Some(d.grab)).min(g.max);
                                }
                            }
                        }
                        TouchPhase::Ended | TouchPhase::Cancelled => {
                            if chron_touch_id == Some(t.id) {
                                chron_touch_id = None;
                                chron_drag = None;
                            }
                        }
                    }
                }
                if chron_touch_id.is_some() && !touch_drags {
                    chron_touch_id = None;
                    chron_drag = None;
                }
                if !touch_drags {
                    if let Some(d) = &chron_drag {
                        if is_mouse_button_down(MouseButton::Left) {
                            if let Some(g) = ui::big_chronicle_scrollbar(ui_size, &full_chronicle, chron_scroll) {
                                chron_scroll = ui::chron_scroll_from_pointer(&g, mouse_ui.y, Some(d.grab)).min(g.max);
                            }
                        } else {
                            chron_drag = None;
                        }
                    }
                }
                if on_canvas && is_mouse_button_pressed(MouseButton::Left) {
                    if let Some((g, grab)) = ui::big_chronicle_scrollbar_grab(
                        ui_size,
                        &full_chronicle,
                        chron_scroll,
                        mouse_ui,
                    ) {
                        chron_drag = Some(ChronDrag { grab });
                        chron_scroll = ui::chron_scroll_from_pointer(&g, mouse_ui.y, Some(grab)).min(g.max);
                    } else if let Some(actor_id) =
                        ui::big_chronicle_actor_at(ui_size, &full_chronicle, chron_scroll, mouse_ui)
                    {
                        selected = Some(actor_id);
                        if Some(actor_id) != possessed {
                            follow_player = false;
                        }
                        big_chronicle = false;
                        chron_drag = None;
                        if let Some(idx) = snapshot.people.iter().position(|p| p.id == actor_id) {
                            if !offline && !reduced_motion && !fixed_camera {
                                target_center = Some(positions[idx]);
                            } else {
                                center = positions[idx];
                                target_center = None;
                            }
                        }
                    } else if let Some(info) = ui::big_chronicle_entry_at(
                        ui_size,
                        &full_chronicle,
                        chron_scroll,
                        mouse_ui,
                    )
                    .and_then(|k| why_panel(source, &full_chronicle[k]))
                    {
                        away = Some(info);
                        away_scroll = 0;
                        show_away = true;
                        big_chronicle = false;
                        chron_drag = None;
                    } else if ui::big_chronicle_close_at(ui_size, mouse_ui) || !over_big {
                        big_chronicle = false;
                        chron_drag = None;
                    }
                }
                if is_key_pressed(KeyCode::C) || is_key_pressed(KeyCode::Escape) {
                    big_chronicle = false;
                    chron_drag = None;
                }
            } else {
                if is_key_pressed(KeyCode::Space) && !live.is_some_and(|l| l.is_watch()) {
                    if speed == 0 {
                        speed = last_nonzero_speed.max(1);
                    } else {
                        last_nonzero_speed = speed;
                        speed = 0;
                    }
                }
                if is_key_pressed(KeyCode::C) {
                    let entries = source.chronicle_entries_all();
                    if entries.is_empty() {
                        chronicle = !chronicle;
                    } else {
                        big_chronicle = true;
                        chron_scroll = 0;
                        chron_drag = None;
                    }
                }
                if is_key_pressed(KeyCode::S) && possessed.is_none() {
                    stats = !stats;
                }
                if let Some(l) = live.filter(|_| is_key_pressed(KeyCode::H)) {
                    away = Some(l.stories_panel());
                    away_scroll = 0;
                    show_away = true;
                }
                if is_key_pressed(KeyCode::Tab) {
                    stats = !stats;
                }
                if live.is_some() && is_key_pressed(KeyCode::K) {
                    map_lens = map_lens.next();
                }
                if let Some(l) = live.filter(|l| !l.is_watch() && ui::possession_enabled()) {
                    if is_key_pressed(KeyCode::P) {
                        if let Some(sel) = selected {
                            if possessed == Some(sel) {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::Release));
                                follow_player = false;
                            } else {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::Possess {
                                    person_id: sel,
                                }));
                                follow_player = true;
                                interact_target = None;
                            }
                        } else if possessed.is_some() {
                            l.player_cmd(PlayerCommand::Input(PlayerInputKind::Release));
                            follow_player = false;
                        }
                    }
                    if possessed.is_some() && !stats {
                        if is_key_pressed(KeyCode::T) {
                            show_stances = !show_stances;
                            interact_target = None;
                        }
                        if is_key_pressed(KeyCode::G) {
                            show_journal = !show_journal;
                        }
                        if is_key_pressed(KeyCode::F) {
                            follow_player = true;
                            selected = possessed;
                        }
                        // WASD / ok tuşları ile adım adım hareket (istatistik kapalıyken).
                        {
                            let step_dir = if is_key_pressed(KeyCode::W) || is_key_pressed(KeyCode::Up) {
                                Some(Dir::Up)
                            } else if is_key_pressed(KeyCode::S) || is_key_pressed(KeyCode::Down) {
                                Some(Dir::Down)
                            } else if is_key_pressed(KeyCode::A) || is_key_pressed(KeyCode::Left) {
                                Some(Dir::Left)
                            } else if is_key_pressed(KeyCode::D) || is_key_pressed(KeyCode::Right) {
                                Some(Dir::Right)
                            } else {
                                None
                            };
                            if let Some(dir) = step_dir {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::StepDir { dir }));
                                follow_player = true;
                                interact_target = None;
                                snapshot = source.snapshot(tick);
                            }
                        }
                    }
                }
                if is_key_pressed(KeyCode::Escape) {
                    if interact_target.is_some() {
                        interact_target = None;
                    } else if show_stances && !stats {
                        show_stances = false;
                    } else if stats {
                        stats = false;
                    } else if place.is_some() {
                        place = None;
                    } else {
                        selected = None;
                    }
                }
                if stats {
                    if is_key_pressed(KeyCode::Key1) {
                        stats_tab = StatsTab::Toplum;
                    } else if is_key_pressed(KeyCode::Key2) {
                        stats_tab = StatsTab::Kisilik;
                    } else if is_key_pressed(KeyCode::Key3) {
                        stats_tab = StatsTab::Siyaset;
                    } else if is_key_pressed(KeyCode::Key4) {
                        stats_tab = StatsTab::Siralamalar;
                    }
                } else if selected.is_some() {
                    if is_key_pressed(KeyCode::Key1) {
                        card_tab = CardTab::Genel;
                    } else if is_key_pressed(KeyCode::Key2) {
                        card_tab = CardTab::Kisilik;
                    } else if is_key_pressed(KeyCode::Key3) {
                        card_tab = CardTab::Iliskiler;
                    } else if is_key_pressed(KeyCode::Key4) {
                        card_tab = CardTab::Hafiza;
                    } else if is_key_pressed(KeyCode::Key5) {
                        card_tab = CardTab::Kararlar;
                    }
                    if is_key_pressed(KeyCode::L) {
                        card_tab = CardTab::Genel;
                        ledger_jump = true;
                    }
                }
                let wheel = mouse_wheel().1;
                if over_stats && stats_tab == StatsTab::Siralamalar && wheel != 0. {
                    let c = ui::rank_controls_n(ui_size, RankMetric::for_query(rank_q.scope, rank_q.period).len());
                    let span = ranked_now.as_ref().and_then(|l| l.span);
                    let d: i32 = if wheel > 0. { 1 } else { -1 };
                    if c.from_label.contains(mouse_ui) || c.from_dec.contains(mouse_ui) || c.from_inc.contains(mouse_ui) {
                        rank_q.period = rank_step_year(rank_q.period, span, true, d);
                        rank_scroll = 0;
                    } else if c.to_label.contains(mouse_ui) || c.to_dec.contains(mouse_ui) || c.to_inc.contains(mouse_ui) {
                        rank_q.period = rank_step_year(rank_q.period, span, false, d);
                        rank_scroll = 0;
                    } else {
                        let total = ranked_now.as_ref().map_or(0, |l| l.rows.len());
                        let visible = c.visible_rows(c.footer_y - 2.);
                        let max = total.saturating_sub(visible);
                        rank_scroll = rank_scroll.saturating_add_signed(if wheel < 0. { 3 } else { -3 }).min(max);
                    }
                } else if over_journal && wheel != 0. {
                    if let Some(info) = &player_hud_info {
                        let max =
                            player_ui::player_journal_max_scroll(ui_size, info.goals.len());
                        journal_scroll = journal_scroll
                            .saturating_add_signed(if wheel < 0. { 1 } else { -1 })
                            .min(max);
                    }
                } else if over_place && !over_stats && wheel != 0. {
                    if let Some(info) = &place_info {
                        place_scroll = place_scroll
                            .saturating_add_signed(if wheel < 0. { 2 } else { -2 })
                            .min(ui::place_max_scroll(ui_size, info));
                    }
                } else if over_card && !over_stats && wheel != 0. {
                    card_scroll =
                        card_scroll.saturating_add_signed(if wheel < 0. { 2 } else { -2 });
                }
                // Görev 12/28: klavye ile günlük kaydırma ve erişim seçenekleri.
                if show_journal {
                    if let Some(info) = &player_hud_info {
                        let max =
                            player_ui::player_journal_max_scroll(ui_size, info.goals.len());
                        if is_key_pressed(KeyCode::PageDown) {
                            journal_scroll = journal_scroll.saturating_add(1).min(max);
                        }
                        if is_key_pressed(KeyCode::PageUp) {
                            journal_scroll = journal_scroll.saturating_sub(1);
                        }
                    }
                }
                if is_key_pressed(KeyCode::R) {
                    reduced_motion = !reduced_motion;
                }
                if is_key_pressed(KeyCode::Key0) {
                    high_contrast = !high_contrast;
                }
                if is_key_pressed(KeyCode::Equal) || is_key_pressed(KeyCode::KpAdd) {
                    text_scale = (text_scale + 0.25).clamp(1.0, 2.0);
                }
                if is_key_pressed(KeyCode::Minus) || is_key_pressed(KeyCode::KpSubtract) {
                    text_scale = (text_scale - 0.25).clamp(1.0, 2.0);
                }
                // Görev 23: B geri, N ileri (harita + seçim + sekme).
                if is_key_pressed(KeyCode::B) {
                    if nav_back.len() >= 2 {
                        if let Some(cur) = nav_back.pop() {
                            nav_forward.push(cur);
                            if let Some(prev) = nav_back.last() {
                                nav_guard =
                                    prev.selected != selected || prev.card_tab != card_tab;
                                center = prev.center;
                                target_center = None;
                                follow_player = false;
                                if !fixed_camera && prev.zoom != zoom {
                                    zoom = prev.zoom;
                                    let new_size = make_canvas(zoom, &snapshot, effective_res, offline);
                                    if new_size != size {
                                        size = new_size;
                                        target = texture_target(size);
                                    }
                                }
                                selected = prev.selected;
                                card_tab = prev.card_tab;
                                card_scroll = 0;
                            }
                        }
                    }
                }
                if is_key_pressed(KeyCode::N) {
                    if let Some(next) = nav_forward.pop() {
                        nav_guard = next.selected != selected || next.card_tab != card_tab;
                        center = next.center;
                        target_center = None;
                        follow_player = false;
                        if !fixed_camera && next.zoom != zoom {
                            zoom = next.zoom;
                            let new_size = make_canvas(zoom, &snapshot, effective_res, offline);
                            if new_size != size {
                                size = new_size;
                                target = texture_target(size);
                            }
                        }
                        selected = next.selected;
                        card_tab = next.card_tab;
                        card_scroll = 0;
                        nav_back.push(next);
                        if nav_back.len() > 64 {
                            nav_back.remove(0);
                        }
                    }
                }
                if on_canvas && ((wheel != 0. && !over_hud) || is_key_pressed(KeyCode::M)) {
                    let (next_zoom, next_k) = if is_key_pressed(KeyCode::M) {
                        if zoom == 1 { (3, 1.) } else { (1, 1.) }
                    } else {
                        zoom::live_step(zoom, zoom::canvas_k(), if wheel > 0. { 1 } else { -1 })
                    };
                    apply_zoom_to(
                        &mut zoom,
                        next_k,
                        &mut center,
                        &mut size,
                        &mut target,
                        &snapshot,
                        effective_res,
                        offline,
                        fixed_camera,
                        mouse_canvas,
                        Vec2::from(mouse_position()),
                        next_zoom,
                    );
                    target_center = None;
                }
                if on_canvas && is_mouse_button_pressed(MouseButton::Left) {
                    let card = ui::card_rect(ui_size);
                    let live_play = live.filter(|l| !l.is_watch());
                    if let Some((tid, anchor)) = interact_target.filter(|_| panels_visible) {
                        if let Some(hit) = player_ui::interact_menu_hit(ui_size, anchor, mouse_ui) {
                            match hit {
                                player_ui::InteractMenuHit::Close => interact_target = None,
                                player_ui::InteractMenuHit::Action(action) => {
                                    if let Some(l) = live_play {
                                        l.player_cmd(PlayerCommand::Input(
                                            PlayerInputKind::Interact {
                                                target_id: tid,
                                                action,
                                            },
                                        ));
                                        snapshot = source.snapshot(tick);
                                    }
                                    interact_target = None;
                                }
                            }
                        } else {
                            interact_target = None;
                        }
                    } else if let Some(step) = panels_visible
                        .then(|| ui::zoom_button_at(ui_size, mouse_ui))
                        .flatten()
                    {
                        let (next_zoom, next_k) =
                            zoom::live_step(zoom, zoom::canvas_k(), if step > 0 { 1 } else { -1 });
                        apply_zoom_to(
                            &mut zoom,
                            next_k,
                            &mut center,
                            &mut size,
                            &mut target,
                            &snapshot,
                            effective_res,
                            offline,
                            fixed_camera,
                            mouse_canvas,
                            Vec2::from(mouse_position()),
                            next_zoom,
                        );
                    } else if let Some(act) =
                        panels_visible.then(|| ui::footer_action_at(ui_size, mouse_ui)).flatten()
                    {
                        match act {
                            ui::FooterAction::Chronicle => {
                                let entries = source.chronicle_entries_all();
                                if entries.is_empty() {
                                    chronicle = !chronicle;
                                } else {
                                    big_chronicle = !big_chronicle;
                                    chron_scroll = 0;
                                    chron_drag = None;
                                }
                            }
                            ui::FooterAction::Stories => {
                                if let Some(l) = live {
                                    away = Some(l.stories_panel());
                                    away_scroll = 0;
                                    show_away = true;
                                }
                            }
                            ui::FooterAction::Stats => {
                                stats = !stats;
                            }
                            ui::FooterAction::MapToggle => {
                                let next_zoom = if zoom == 1 { 3 } else { 1 };
                                apply_zoom_to(
                                    &mut zoom,
                                    1.,
                                    &mut center,
                                    &mut size,
                                    &mut target,
                                    &snapshot,
                                    effective_res,
                                    offline,
                                    fixed_camera,
                                    mouse_canvas,
                                    Vec2::from(mouse_position()),
                                    next_zoom,
                                );
                            }
                        }
                    } else if let Some(i) = panels_visible
                        .then(|| (0..ui::SPEEDS.len()).find(|&i| ui::speed_rect(i, ui_size).contains(mouse_ui)))
                        .flatten()
                    {
                        // Ortak dünya sunucuda sabit 16×: görüntü seçici yalnız
                        // masaüstü yerel oyunda hızı değiştirebilir.
                        if !live.is_some_and(|l| l.is_watch()) {
                            speed = i;
                            if speed > 0 {
                                last_nonzero_speed = speed;
                            }
                        }
                    } else if panels_visible && stats {
                        let r = ui::stats_rect(ui_size);
                        if let Some(st) = ui::stats_tab_at(ui_size, mouse_ui) {
                            stats_tab = st;
                        } else if stats_tab == StatsTab::Siralamalar
                            && !ui::stats_close_at(ui_size, mouse_ui)
                            && over_stats
                        {
                            // Sıralamalar: kapsam/ölçüt/yön düğmeleri ve satır inceleme.
                            let metrics = RankMetric::for_query(rank_q.scope, rank_q.period);
                            let c = ui::rank_controls_n(ui_size, metrics.len());
                            let span = ranked_now.as_ref().and_then(|l| l.span);
                            let big = if is_key_down(KeyCode::LeftShift) || is_key_down(KeyCode::RightShift) { 10 } else { 1 };
                            let before = rank_q;
                            if c.scope_people.contains(mouse_ui) {
                                rank_q.scope = RankScope::People;
                            } else if c.scope_households.contains(mouse_ui) {
                                rank_q.scope = RankScope::Households;
                            } else if c.scope_lineages.contains(mouse_ui) {
                                rank_q.scope = RankScope::Lineages;
                            } else if c.order_high.contains(mouse_ui) {
                                rank_q.order = RankOrder::High;
                            } else if c.order_low.contains(mouse_ui) {
                                rank_q.order = RankOrder::Low;
                            } else if c.mode_now.contains(mouse_ui) {
                                rank_q.period = rankings::RankPeriod::Now;
                            } else if c.mode_range.contains(mouse_ui) && !rank_q.period.is_range() {
                                rank_q.period = rank_preset(span, Some(10));
                            } else if c.preset_all.contains(mouse_ui) {
                                rank_q.period = rank_preset(span, None);
                            } else if c.preset_ten.contains(mouse_ui) {
                                rank_q.period = rank_preset(span, Some(10));
                            } else if c.from_dec.contains(mouse_ui) {
                                rank_q.period = rank_step_year(rank_q.period, span, true, -big);
                            } else if c.from_inc.contains(mouse_ui) {
                                rank_q.period = rank_step_year(rank_q.period, span, true, big);
                            } else if c.to_dec.contains(mouse_ui) {
                                rank_q.period = rank_step_year(rank_q.period, span, false, -big);
                            } else if c.to_inc.contains(mouse_ui) {
                                rank_q.period = rank_step_year(rank_q.period, span, false, big);
                            } else if c.to_label.contains(mouse_ui) && rank_q.period.is_range() {
                                // Bitiş kutusuna tıklamak "şimdi"ye döndürür.
                                if let rankings::RankPeriod::Range { from, .. } = rank_q.period {
                                    rank_q.period = rankings::RankPeriod::Range { from, to: None };
                                }
                            } else if let Some(m) = c.metric_at(metrics, mouse_ui) {
                                rank_q.metric = m;
                            } else if let Some(i) = ui::rank_row_at(
                                ui_size,
                                metrics.len(),
                                ranked_now.as_ref().map_or(0, |l| l.rows.len().saturating_sub(rank_scroll)),
                                mouse_ui,
                            ) {
                                if let Some(entry) = ranked_now.as_ref().and_then(|l| l.rows.get(i + rank_scroll)) {
                                    selected = Some(entry.person_id);
                                    follow_player = false;
                                    stats = false;
                                    card_tab = CardTab::Genel;
                                    card_scroll = 0;
                                    if let Some(idx) =
                                        snapshot.people.iter().position(|p| p.id == entry.person_id)
                                    {
                                        if !offline && !reduced_motion && !fixed_camera {
                                            target_center = Some(positions[idx]);
                                        } else {
                                            center = positions[idx];
                                            target_center = None;
                                        }
                                    }
                                }
                            } else if ui::stats_close_at(ui_size, mouse_ui)
                                || (mouse_ui.x > r.right() - 40. && mouse_ui.y < r.y + 38.)
                            {
                                stats = false;
                            }
                            rank_q.metric = RankMetric::normalize_for(rank_q.scope, rank_q.period, rank_q.metric);
                            if rank_q != before {
                                rank_scroll = 0;
                            }
                        } else if ui::stats_close_at(ui_size, mouse_ui)
                            || (mouse_ui.x > r.right() - 40. && mouse_ui.y < r.y + 38.)
                            || !over_stats
                        {
                            stats = false;
                        }
                    } else if let Some((l, hit)) = live_play.zip(
                        player_hud_info.as_ref().filter(|_| has_player_hud),
                    ).and_then(|(l, info)| {
                        player_ui::player_hud_hit(ui_size, info, show_journal, journal_scroll, mouse_ui)
                            .map(|h| (l, info, h))
                    }).map(|(l, info, h)| (l, (info, h))) {
                        let (info, hit) = hit;
                        match hit {
                            player_ui::PlayerHudHit::Focus => {
                                follow_player = true;
                                selected = Some(info.person_id);
                            }
                            player_ui::PlayerHudHit::Release => {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::Release));
                                follow_player = false;
                            }
                            player_ui::PlayerHudHit::OpenStances => {
                                show_stances = !show_stances;
                            }
                            player_ui::PlayerHudHit::ToggleJournal => {
                                show_journal = !show_journal;
                            }
                            player_ui::PlayerHudHit::JournalGoal(idx) => {
                                let max = player_ui::player_journal_max_scroll(
                                    ui_size,
                                    info.goals.len(),
                                );
                                journal_scroll = idx.min(max);
                            }
                            player_ui::PlayerHudHit::PickRelation(rid) => {
                                selected = Some(rid);
                                follow_player = false;
                                interact_target = Some((rid, mouse_ui + vec2(12., -20.)));
                            }
                        }
                    } else if let Some(info) = place_info.as_ref().filter(|_| over_place) {
                        if let Some(pid) = ui::place_person_at(ui_size, info, place_scroll, mouse_ui) {
                            selected = Some(pid);
                            follow_player = false;
                            card_tab = CardTab::Genel;
                            if let Some(idx) = snapshot.people.iter().position(|p| p.id == pid) {
                                if !offline && !reduced_motion && !fixed_camera {
                                    target_center = Some(positions[idx]);
                                } else {
                                    center = positions[idx];
                                    target_center = None;
                                }
                            }
                        } else if ui::place_close_at(ui_size, mouse_ui) {
                            place = None;
                        }
                    } else if panels_visible && selected.is_some() && card.contains(mouse_ui) {
                        let sel = selected.unwrap();
                        if let Some(l) = live_play.filter(|_| {
                            ui::possession_enabled() && ui::card_possess_rect(ui_size).contains(mouse_ui)
                        }) {
                            if possessed == Some(sel) {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::Release));
                                follow_player = false;
                            } else {
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::Possess {
                                    person_id: sel,
                                }));
                                follow_player = true;
                            }
                        } else if live_play.is_some() && ui::card_secondary_rect(ui_size).contains(mouse_ui) {
                            if possessed == Some(sel) {
                                show_stances = !show_stances;
                            } else if possessed.is_some() {
                                let iw = player_ui::interact_menu_rect(ui_size, Vec2::ZERO).w;
                                interact_target =
                                    Some((sel, vec2((card.x - iw - 10.).max(16.), card.y + 90.)));
                            }
                        } else if let Some(tab) = ui::card_tab_at(ui_size, mouse_ui) {
                            card_tab = tab;
                            card_scroll = 0;
                        } else if let Some(id) = selected.and_then(|_| {
                            ui::card_target_at(
                                ui_size,
                                &source.person_details(
                                    snapshot.people.iter().find(|p| Some(p.id) == selected)?,
                                    &snapshot,
                                ),
                                card_tab,
                                card_scroll,
                                mouse_ui,
                            )
                        }) {
                            selected = Some(id);
                            if Some(id) != possessed {
                                follow_player = false;
                            }
                        } else if ui::card_close_at(ui_size, mouse_ui)
                            || (mouse_ui.x > card.right() - 40. && mouse_ui.y < card.y + 36.)
                        {
                            selected = None;
                        }
                    } else if let Some(tr) = toast_rect_now.filter(|tr| tr.contains(mouse_ui)) {
                        let _ = tr;
                        if let Some(it) = toast_item.take() {
                            toast_ttl = 0.;
                            if let Some(actor) = it.actors.first() {
                                let aid = actor.id;
                                selected = Some(aid);
                                if Some(aid) != possessed {
                                    follow_player = false;
                                }
                                if let Some(idx) = snapshot.people.iter().position(|p| p.id == aid) {
                                    if !offline && !reduced_motion && !fixed_camera {
                                        target_center = Some(positions[idx]);
                                    } else {
                                        center = positions[idx];
                                        target_center = None;
                                    }
                                }
                            } else if let Some(info) = why_panel(source, &it) {
                                away = Some(info);
                                away_scroll = 0;
                                show_away = true;
                            }
                        }
                    } else if over_chron {
                        if let Some(actor_id) = ui::chronicle_actor_at(ui_size, &tail_items, mouse_ui) {
                            selected = Some(actor_id);
                            if Some(actor_id) != possessed {
                                follow_player = false;
                            }
                            if let Some(idx) = snapshot.people.iter().position(|p| p.id == actor_id) {
                                if !offline && !reduced_motion && !fixed_camera {
                                    target_center = Some(positions[idx]);
                                } else {
                                    center = positions[idx];
                                    target_center = None;
                                }
                            }
                        } else if let Some(info) = ui::chronicle_entry_at(ui_size, &tail_items, mouse_ui)
                            .and_then(|k| why_panel(source, &tail_items[k]))
                        {
                            away = Some(info);
                            away_scroll = 0;
                            show_away = true;
                        }
                    } else if !over_hud {
                        drag = Some(Drag {
                            start: mouse_canvas,
                            last: mouse_canvas,
                            moved: false,
                        });
                    }
                }
                // Sağ tık: oyuncu aktifken başka kasabalıya tıklanınca etkileşim menüsü,
                // haritaya tıklanınca A* ile o noktaya yürüyüş başlatır.
                if on_canvas
                    && !over_hud
                    && is_mouse_button_pressed(MouseButton::Right)
                    && possessed.is_some()
                {
                    if let Some(l) = live.filter(|l| !l.is_watch()) {
                        let world_p = view.to_world(mouse_canvas);
                        let clicked_other = snapshot
                            .people
                            .iter()
                            .zip(&positions)
                            .filter(|(v, q)| {
                                !v.indoors
                                    && Some(v.id) != possessed
                                    && Rect::new(q.x - 9., q.y - 25., 18., 28.).contains(world_p)
                            })
                            .max_by(|(_, a), (_, b)| a.y.total_cmp(&b.y))
                            .map(|(v, _)| v.id);
                        if let Some(tid) = clicked_other {
                            selected = Some(tid);
                            interact_target = Some((tid, mouse_ui + vec2(12., -20.)));
                        } else {
                            let tx = (world_p.x / TILE).floor() as i32;
                            let ty = (world_p.y / TILE).floor() as i32;
                            if tx >= 0
                                && ty >= 0
                                && tx < i32::from(snapshot.width)
                                && ty < i32::from(snapshot.height)
                            {
                                let tile = ty as u16 * snapshot.width + tx as u16;
                                l.player_cmd(PlayerCommand::Input(PlayerInputKind::WalkTo {
                                    tile,
                                }));
                                follow_player = true;
                                interact_target = None;
                                snapshot = source.snapshot(tick);
                            }
                        }
                    }
                }
            }
            if let Some(d) = &mut drag {
                if is_mouse_button_down(MouseButton::Left)
                    && (d.moved || d.start.distance_squared(mouse_canvas) > 16.)
                {
                    d.moved = true;
                    if !fixed_camera {
                        selected = None;
                        follow_player = false;
                        target_center = None;
                        center = view.origin
                            + size / (2. * zoom as f32)
                            + (d.last - mouse_canvas) / zoom as f32;
                    }
                    d.last = mouse_canvas;
                }
            }
            view = View::new(center, size, zoom, &snapshot);
            if is_mouse_button_released(MouseButton::Left) {
                if chron_touch_id.is_none() {
                    chron_drag = None;
                }
                if let Some(d) = drag.take().filter(|d| !d.moved) {
                    let p = view.to_world(d.start);
                    selected = snapshot
                        .people
                        .iter()
                        .zip(&positions)
                        .filter(|(v, q)| {
                            !v.indoors && Rect::new(q.x - 7., q.y - 23., 14., 26.).contains(p)
                        })
                        .max_by(|(_, a), (_, b)| a.y.total_cmp(&b.y))
                        .map(|(v, _)| v.id);
                    // Kişi yoksa hayvan, o da yoksa yapı incelenir.
                    let next_place = if selected.is_some() {
                        None
                    } else {
                        world::animal_at(p)
                            .map(PlaceSel::Animal)
                            .or_else(|| world::building_at(&snapshot, p).map(PlaceSel::Building))
                    };
                    if next_place != place {
                        place_scroll = 0;
                    }
                    place = next_place;
                }
            }
        }
        let hovered = if !offline && on_canvas && !over_hud && drag.is_none() {
            let p = view.to_world(mouse_canvas);
            snapshot
                .people
                .iter()
                .zip(&positions)
                .filter(|(v, q)| !v.indoors && Rect::new(q.x - 8., q.y - 24., 16., 27.).contains(p))
                .max_by(|(_, a), (_, b)| a.y.total_cmp(&b.y))
                .map(|(v, _)| v.id)
        } else {
            None
        };
        if selected != previous_selection || card_tab != previous_tab {
            card_scroll = 0;
            if nav_guard {
                nav_guard = false;
            } else if selected.is_some() || previous_selection.is_some() {
                nav_push(
                    &mut nav_back,
                    &mut nav_forward,
                    NavEntry {
                        center,
                        zoom,
                        selected,
                        card_tab,
                    },
                );
            }
            previous_selection = selected;
            previous_tab = card_tab;
        }
        let person = snapshot.people.iter().find(|p| Some(p.id) == selected);
        let details = person
            .map(|p| source.person_details(p, &snapshot))
            .unwrap_or_default();
        card_scroll = card_scroll.min(ui::max_scroll(ui_size, &details, card_tab));
        if ledger_jump {
            ledger_jump = false;
            if selected.is_some() {
                card_scroll = ui::ledger_scroll(ui_size, &details);
            }
        }
        // Seçili kişinin haritadaki bağları: en yakın 4 dost, en küs 3 kişi.
        let ties: Vec<(u32, f32)> = details
            .close_friends
            .iter()
            .take(4)
            .chain(details.estranged.iter().take(3))
            .map(|t| (t.id, t.value))
            .collect();
        let history = stats.then(|| source.stats_history(&snapshot));
        let town = stats.then(|| source.town_now()).flatten();
        let lens_now = source.lens_data(&snapshot, map_lens);
        set_camera(&view.camera(target.clone()));
        clear_background(Color::new(0.10, 0.09, 0.14, 1.));
        Scene {
            atlas: &atlas,
            snapshot: &snapshot,
            positions: &positions,
            view,
            time: animation,
            selected,
            hovered,
            possessed,
            walk_goal,
            director: director_labels,
            ties: &ties,
            lens: lens_now.as_ref(),
        }
        .draw();
        // UI kamerası: 1080p'de 1×, 4K'da 2× tam sayı piksel ölçeklemesi.
        let mut ui_cam = Camera2D::from_display_rect(Rect::new(0., 0., ui_size.x, ui_size.y));
        ui_cam.render_target = Some(target.clone());
        set_camera(&ui_cam);
        let night_dark = if !(360..1200).contains(&snapshot.minute_of_day()) {
            1.
        } else {
            0.
        };
        if hud_mode != HudMode::None {
            ui::draw_vignette(ui_size, night_dark);
        }
        if lens_now.is_some() && !stats {
            let top = ui::top_bar_rect(ui_size, live.is_some_and(|l| l.is_watch())).bottom() + 8.;
            ui::draw_lens_legend(ui_size, top, map_lens, lens_now.as_ref());
        }
        // Çakışmasız kişi üstü ad etiketleri (HUD panellerinin gerisinde, keskin UI çözünürlüğünde).
        let show_notice = panels_visible
            && active_prompt.is_none()
            && !show_stances
            && player_notice
                .as_ref()
                .is_some_and(|n| tick.saturating_sub(n.tick) < 240);
        let civic_rect = if panels_visible && !stats && !big_chronicle && !show_away {
            ui::civic_banner_msg(&snapshot).and_then(|msg| {
                ui::civic_banner_rect(ui_size, has_player_hud, selected.is_some(), &msg)
            })
        } else {
            None
        };
        let civic_bottom = civic_rect.map(|r| r.bottom());
        if panels_visible
            && !stats
            && !big_chronicle
            && !show_away
            && !show_stances
            && active_prompt.is_none()
        {
            let mut blocked = vec![
                ui::top_bar_rect(ui_size, live.is_some_and(|l| l.is_watch())),
                ui::speed_bar_rect(ui_size),
            ];
            if selected.is_some() {
                blocked.push(ui::card_rect(ui_size));
            }
            if has_player_hud {
                if let Some(info) = &player_hud_info {
                    blocked.push(player_ui::player_hud_rect(ui_size, show_journal, info.goals.len()));
                }
                if show_journal {
                    let jr = player_ui::player_journal_rect(ui_size);
                    if jr.h > 0. {
                        blocked.push(jr);
                    }
                }
            }
            if show_chron_hud {
                blocked.push(ui::chronicle_rect(ui_size, tail_items.len().max(1)));
            }
            if let Some(br) = civic_rect {
                blocked.push(br);
            }
            if show_notice {
                if let Some(n) = &player_notice {
                    blocked.push(player_ui::player_notice_rect(
                        n,
                        ui_size,
                        has_player_hud,
                        selected.is_some(),
                        civic_bottom,
                    ));
                }
            }
            if let Some((_, anchor)) = interact_target {
                blocked.push(player_ui::interact_menu_rect(ui_size, anchor));
            }
            ui::draw_world_nameplates(
                &snapshot,
                &positions,
                view,
                ui_scale,
                ui_size,
                selected,
                hovered,
                possessed,
                director_labels,
                !video_mode,
                &blocked,
            );
        }
        let ui_mouse = if offline { vec2(-1., -1.) } else { mouse_ui };
        if panels_visible {
        ui::Hud {
            atlas: &atlas,
            snapshot: &snapshot,
            size: ui_size,
            zoom,
            speed,
            selected: person,
            possessed,
            has_player_hud,
            details: &details,
            card_tab,
            card_scroll,
            stats: history.as_deref(),
            stats_tab,
            ranking: ranked_view
                .as_ref()
                .filter(|_| stats_tab == StatsTab::Siralamalar)
                .map(|l| (l, l.query())),
            town,
            demo_stats: details.demo || opts.demo,
            chronicle: show_chron_hud,
            chronicle_entries: &tail_items,
            big_chronicle: big_chronicle.then_some((full_chronicle.as_slice(), chron_scroll)),
            archive_status: big_chronicle.then(|| source.archive_status()).flatten(),
            away: if show_away {
                away.as_ref().map(|a| (a, away_scroll))
            } else {
                None
            },
            mouse: ui_mouse,
            watch: live.is_some_and(|l| l.is_watch()),
            subtitle: director.as_ref().and_then(|_| subtitle.as_deref()),
        }
        .draw();
        if let Some(info) = place_info.as_ref().filter(|_| !stats && !big_chronicle && !show_away) {
            place_scroll = place_scroll.min(ui::place_max_scroll(ui_size, info));
            ui::draw_place_card(&atlas, info, ui_size, place_scroll, ui_mouse);
        }
        } else {
            // Hikâye kipi: yalnız anlatı alt bandı; temiz (none) kipte hiçbir arayüz katmanı yok.
            if hud_mode == HudMode::Story {
                let story_line = subtitle
                    .as_deref()
                    .filter(|s| !s.is_empty())
                    .map(|s| font::strip_ids(s))
                    .or_else(|| tail_items.last().map(|e| font::strip_ids(&e.text)))
                    .unwrap_or_else(|| {
                        let seasons = ["Bahar", "Yaz", "Sonbahar", "Kış"];
                        let s_lbl = seasons[(snapshot.season() as usize).min(3)];
                        let m = snapshot.minute_of_day();
                        let day_in_year = snapshot.day() % u64::from(kb_core::DAYS_PER_YEAR) + 1;
                        format!(
                            "Yıl {}, {} · Gün {:02} · {:02}:{:02} · {} kişi",
                            snapshot.year() + 1,
                            s_lbl,
                            day_in_year,
                            m / 60,
                            m % 60,
                            snapshot.people.len(),
                        )
                    });
                let max_bw = (ui_size.x * 0.72).clamp(260., 760.);
                let lines: Vec<String> = ui::wrap(&story_line, 15, max_bw - 32.)
                    .into_iter()
                    .take(2)
                    .collect();
                let text_w = lines
                    .iter()
                    .map(|l| font::measure(l, 15))
                    .fold(0.0_f32, f32::max);
                let bw = (text_w + 32.).clamp(220., max_bw);
                let lh = (11. * font::pixel_scale(15) + 4.).max(20.);
                let bh = 14. + lines.len() as f32 * lh;
                let r = Rect::new((ui_size.x - bw) * 0.5, ui_size.y - bh - 34., bw, bh);
                atlas.panel(r);
                draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., Color::new(0.93, 0.76, 0.45, 0.75));
                for (li, ltxt) in lines.iter().enumerate() {
                    let row_r = Rect::new(r.x, r.y + 7. + li as f32 * lh, bw, lh);
                    font::draw(
                        ltxt,
                        r.x + (bw - font::measure(ltxt, 15)) * 0.5,
                        font::centered_baseline(row_r, ltxt, 15),
                        15,
                        Color::new(1., 0.92, 0.76, 1.),
                    );
                }
            }
        }
        if opts.safe_area {
            let m = vec2(ui_size.x * 0.05, ui_size.y * 0.05);
            draw_rectangle_lines(m.x, m.y, ui_size.x - 2. * m.x, ui_size.y - 2. * m.y, 1., Color::new(1., 1., 1., 0.25));
        }
        // Oyuncu Modu katmanları (HUD, bildirim, etkileşim menüsü, tutum paneli, soru penceresi)
        if panels_visible && !stats && !big_chronicle && !show_away {
            if let Some(info) = &player_hud_info {
                player_ui::draw_player_hud(&atlas, info, show_journal, journal_scroll, ui_size, ui_mouse);
            }
            if active_prompt.is_none() && !show_stances {
                if show_notice {
                    if let Some(n) = &player_notice {
                        player_ui::draw_player_notice(
                            &atlas,
                            n,
                            ui_size,
                            has_player_hud,
                            selected.is_some(),
                            civic_bottom,
                        );
                    }
                }
                if let (Some((tid, anchor)), Some(l)) = (interact_target, live) {
                    if let Some(tp) = snapshot.people.iter().find(|p| p.id == tid) {
                        let (trust, estranged) = l.player_relation(tid);
                        player_ui::draw_interact_menu(
                            &atlas, tp, trust, estranged, ui_size, anchor, ui_mouse,
                        );
                    }
                }
            }
            if show_stances && active_prompt.is_none() {
                if let (Some(l), Some(info)) = (live, &player_hud_info) {
                    player_ui::draw_stances_panel(
                        &atlas,
                        &l.player_stances(),
                        &info.name,
                        ui_size,
                        ui_mouse,
                    );
                }
            }
        }
        // Otomatik kayıt uyarısı (03): engel kalkınca aynı gün yeniden denenecek.
        if panels_visible {
            if let Some(warn) = live.and_then(|l| l.save_warning()) {
                let msg = format!("KAYIT SORUNU: {warn}");
                let w = (font::measure(&msg, 14) + 28.).min(ui_size.x - 32.);
                let bh = (9. * font::pixel_scale(14) + 10.).ceil().max(28.);
                let r = Rect::new((ui_size.x - w) / 2., ui_size.y - ui::footer_height() - bh - 12., w, bh);
                ui::draw_pill(
                    r,
                    Color::new(0.45, 0.22, 0.16, 0.95),
                    Color::new(0.95, 0.55, 0.35, 1.),
                    &msg,
                    14,
                    Color::new(1., 0.93, 0.85, 1.),
                );
            }
        }
        if let (Some(tr), Some(it)) = (toast_rect_now, toast_item.as_ref()) {
            let msg = font::strip_ids(&it.text);
            ui::draw_toast_pill(tr, &msg, tr.contains(ui_mouse));
        }
        // İmleç yakınında 2 satırlı bilgi balonu (kişi veya bina).
        if !offline
            && panels_visible
            && on_canvas
            && drag.is_none()
            && !over_hud
            && !stats
            && !big_chronicle
            && !show_away
            && active_prompt.is_none()
            && !show_stances
        {
            if let Some(pid) = hovered {
                if let Some(hp) = snapshot.people.iter().find(|p| p.id == pid) {
                    let l1 = format!("{} ({})", hp.name, hp.age_years.floor() as u32);
                    let l2 = world::activity_label(hp.activity);
                    ui::draw_hover_tooltip(ui_size, ui_mouse, &l1, l2);
                }
            } else if let Some(bid) = world::building_at(&snapshot, view.to_world(mouse_canvas)) {
                if let Some(b) = snapshot.buildings.iter().find(|b| b.id == bid) {
                    let raw = world::building_turkish_place(b.kind);
                    let mut chars = raw.chars();
                    let l1 = match chars.next() {
                        Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                        None => raw.to_owned(),
                    };
                    let l2 = if b.construction < 4 {
                        "İnşaat sürüyor".to_owned()
                    } else {
                        let inside = snapshot
                            .people
                            .iter()
                            .filter(|p| {
                                if !p.indoors {
                                    return false;
                                }
                                let px = p.x.floor() as i32;
                                let py = p.y.floor() as i32;
                                (px == i32::from(b.door_x) && py == i32::from(b.door_y))
                                    || (px >= i32::from(b.x)
                                        && px < i32::from(b.x) + i32::from(b.w)
                                        && py >= i32::from(b.y)
                                        && py < i32::from(b.y) + i32::from(b.h))
                                    || b.owner_household == Some(p.household)
                            })
                            .count();
                        if inside > 0 {
                            format!("{inside} kişi içeride")
                        } else {
                            "Boş / açık".to_owned()
                        }
                    };
                    ui::draw_hover_tooltip(ui_size, ui_mouse, &l1, &l2);
                }
            }
        }
        if !video_mode && hud_mode != HudMode::None {
            if let Some(pr) = &active_prompt {
                player_ui::draw_prompt_modal(
                    &atlas,
                    pr,
                    prompt_market,
                    prompt_tavern,
                    ui_size,
                    ui_mouse,
                );
            }
        }
        set_default_camera();
        clear_background(Color::new(0.10, 0.08, 0.12, 1.));
        let (scale, offset) = fit(size);
        draw_texture_ex(
            &target.texture,
            offset.x,
            offset.y,
            WHITE,
            DrawTextureParams {
                dest_size: Some(size * scale),
                flip_y: true,
                ..Default::default()
            },
        );
        next_frame().await;
        if let Some(path) = &opts.output {
            save_png(&target, path)?;
            break;
        }
        if let Some(log) = frame_log.as_mut() {
            let vrect = director::view_rect(center, zoom as f32, size, &snapshot);
            let outdoor = director::outdoor_in(&snapshot, &positions, vrect, false);
            let night = director::is_night(snapshot.minute_of_day(), snapshot.season());
            let zone = director
                .as_ref()
                .map(|d| d.current_zone())
                .unwrap_or_else(|| director::classify_zone(&snapshot, center));
            let shot = director.as_ref().map(|d| d.shot_no()).unwrap_or(0);
            let fno = video_job.as_ref().map(|v| v.global_frame).unwrap_or(frame);
            log.push(
                fno,
                active_seg_name,
                tick,
                shot,
                zone,
                center.x,
                center.y,
                zoom,
                outdoor,
                night,
                subtitle.as_deref().unwrap_or(""),
            );
        }
        if let Some(vj) = video_job.as_mut() {
            save_png(&target, &vj.frames_dir.join(format!("f{:05}.png", vj.global_frame)))?;
            vj.global_frame += 1;
            vj.seg_frame += 1;
            if vj.seg_frame >= vj.segments[vj.seg_idx].frames {
                vj.seg_idx += 1;
                vj.seg_frame = 0;
                if vj.seg_idx >= vj.segments.len() {
                    break;
                }
                if let Some(d) = director.as_mut() {
                    d.start_new_segment();
                }
            }
        } else if let Some(r) = &record {
            save_png(&target, &r.folder.join(format!("f{frame:05}.png")))?;
            frame += 1;
            if frame >= r.count {
                break;
            }
        }
    }

    if let Some(vj) = video_job {
        if let Some(log) = frame_log.take() {
            log.print_summary(&vj.csv_path);
        }
        println!("ffmpeg ile MP4 birleştiriliyor → {}", vj.out_mp4.display());
        encode_mp4(&vj.frames_dir, &vj.out_mp4)?;
        if !vj.keep_frames {
            let _ = std::fs::remove_dir_all(&vj.frames_dir);
        }
        println!("Tamamlandı: {}", vj.out_mp4.display());
    } else if let (Some(r), Some(log)) = (&record, frame_log.take()) {
        log.print_summary(&r.folder.join("frames.csv"));
    }

    #[cfg(not(target_arch = "wasm32"))]
    if !offline {
        if let Some(l) = live {
            if !l.is_watch() {
                match l.save_on_exit() {
                    Ok(()) => {}
                    Err(e) => eprintln!("kapanış kaydı: {e}"),
                }
            }
        }
    }
    Ok(())
}

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    let (opts, record) = match Options::parse(std::env::args().skip(1)).and_then(|opts| {
        if let Some(opts) = opts {
            Ok(Some((opts, Record::from_env()?)))
        } else {
            Ok(None)
        }
    }) {
        Ok(Some(v)) => v,
        Ok(None) => {
            println!("{HELP}");
            return;
        }
        Err(e) => {
            eprintln!("{e}\n{HELP}");
            std::process::exit(2);
        }
    };
    if opts.output.is_some() && (record.is_some() || opts.make_video.is_some()) {
        eprintln!("--screenshot, --make-video ve KB_RECORD birlikte kullanılamaz");
        std::process::exit(2);
    }
    if opts.make_video.is_some() && record.is_some() {
        eprintln!("--make-video ve KB_RECORD birlikte kullanılamaz");
        std::process::exit(2);
    }
    if opts.demo && (opts.load.is_some() || opts.resume || opts.watch.is_some()) {
        eprintln!("--demo kayıt seçenekleriyle birlikte kullanılamaz");
        std::process::exit(2);
    }
    let conf = Conf {
        window_title: "Kasaba Arenası".to_owned(),
        window_width: if opts.make_video.is_some() { 1280 } else { 1260 },
        window_height: if opts.make_video.is_some() { 720 } else { 780 },
        high_dpi: true,
        sample_count: 1,
        ..Default::default()
    };
    macroquad::Window::from_config(conf, async move {
        if opts.demo {
            if let Err(e) = run(&demo::Demo::new(), None, opts, record).await {
                eprintln!("{e}");
                std::process::exit(1);
            }
            return;
        }
        if let Some(path) = &opts.watch {
            match live::Live::watch(path) {
                Ok(live) => {
                    if let Err(e) = run(&live, Some(&live), opts, record).await {
                        eprintln!("{e}");
                        std::process::exit(1);
                    }
                }
                Err(e) => {
                    eprintln!("{e}");
                    std::process::exit(1);
                }
            }
            return;
        }
        let live = if let Some(path) = &opts.load {
            live::Live::load(path)
        } else if opts.resume {
            live::Live::resume(opts.seed)
        } else {
            Ok(live::Live::fresh(opts.seed))
        };
        match live {
            Ok(live) => {
                if let Err(e) = run(&live, Some(&live), opts, record).await {
                    eprintln!("{e}");
                    std::process::exit(1);
                }
            }
            Err(e) => {
                eprintln!("{e}");
                std::process::exit(1);
            }
        }
    });
}

/// Web: CLI/env/argümansız taze bellek içi oyun (varsayılan tohum 1).
#[cfg(target_arch = "wasm32")]
fn main() {
    let opts = match Options::parse(std::iter::empty::<String>()) {
        Ok(Some(opts)) => opts,
        _ => return,
    };
    let conf = Conf {
        window_title: "Kasaba Arenası".to_owned(),
        window_width: 1260,
        window_height: 780,
        high_dpi: true,
        sample_count: 1,
        ..Default::default()
    };
    macroquad::Window::from_config(conf, async move {
        // İzleyici: sunucudan ilk gerçek durum gelene kadar yerel simülasyon ilerlemez.
        let live = live::Live::waiting(opts.seed);
        if let Err(e) = run(&live, Some(&live), opts, None).await {
            eprintln!("{e}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn presentation_contract() {
        for mode in ["full", "story", "none"] {
            assert!(matches!(Options::parse(["--hud",mode].map(String::from).into_iter()),Ok(Some(_))));
        }
        assert!(Options::parse(["--hud","x"].map(String::from).into_iter()).is_err());
        assert_eq!(HudMode::from_str("story"), Some(HudMode::Story));
        assert_eq!(HudMode::default(), HudMode::Full);
        let o = Options::parse(["--text-scale","1.5"].map(String::from).into_iter())
            .expect("parse")
            .expect("opts");
        assert!((o.text_scale - 1.5).abs() < 0.01);
        assert!(Options::parse(["--text-scale","5"].map(String::from).into_iter()).is_err());
    }

    #[test]
    fn nav_history_push_pop() {
        let a = NavEntry { center: vec2(0., 0.), zoom: 3, selected: Some(1), card_tab: CardTab::Genel };
        let b = NavEntry { center: vec2(10., 0.), zoom: 3, selected: Some(2), card_tab: CardTab::Genel };
        let mut back = Vec::new();
        let mut fwd = Vec::new();
        nav_push(&mut back, &mut fwd, a);
        nav_push(&mut back, &mut fwd, a);
        assert_eq!(back.len(), 1, "tekrarlanan seçim geçmişi şişirmemeli");
        nav_push(&mut back, &mut fwd, b);
        assert_eq!(back.len(), 2);
        let cur = back.pop().unwrap();
        fwd.push(cur);
        assert_eq!(back.last(), Some(&a));
        let next = fwd.pop().unwrap();
        back.push(next);
        assert_eq!(back.last(), Some(&b));
    }
    #[test]
    fn recording_speed_never_shows_paused() {
        for step in [1, 2, 3, 5, 8, 13, 20] {
            let idx = recording_speed_index(step);
            assert!(idx >= 1, "step {step} için hız 0 (II) olmamalı");
            assert!(idx < ui::SPEEDS.len());
        }
    }
}
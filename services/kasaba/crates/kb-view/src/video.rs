//! Tek komutla tanıtım videosu üretimi (`--make-video out.mp4 --seed N --plan tanitim`).
//!
//! Bölümler:
//! 1. Bir gün (şafak → gün batımı ve akşam fenerleri)
//! 2. Dört mevsim (yaz, sonbahar, kış, ilkbahar)
//! 3. İleri sarılmış dönem olayları (Parça 2 olaylı gerçek gün taraması)
//!
//! Her kare için `frames.csv` yazar, ardından `ffmpeg` ile kaynak çözünürlükte
//! (varsayılan `1920×1080`) 30 fps MP4 birleştirir ve özet basar.

use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;

use kb_core::{Activity, Sim, TICKS_PER_DAY};

use crate::director::Zone;

/// Video kayıt planı.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum VideoPlan {
    /// 60 saniyelik dengeli tanıtım (1800 kare, 30 fps).
    #[default]
    Tanitim,
    /// 100 saniyelik genişletilmiş tanıtım (3000 kare, 30 fps).
    Uzun,
}

impl VideoPlan {
    pub fn from_str(s: &str) -> Option<Self> {
        match s.to_lowercase().as_str() {
            "tanitim" | "tanıtım" | "60s" | "kisa" | "kısa" => Some(Self::Tanitim),
            "uzun" | "tam" | "100s" => Some(Self::Uzun),
            _ => None,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            Self::Tanitim => "tanitim",
            Self::Uzun => "uzun",
        }
    }
}

/// Video kayıt bölümü.
#[derive(Clone, Debug)]
pub struct Segment {
    pub name: &'static str,
    pub start_day: u64,
    pub start_minute: u64,
    pub frames: u32,
    pub step: u64,
}

impl Segment {
    pub fn start_tick(&self) -> u64 {
        self.start_day
            .saturating_mul(u64::from(TICKS_PER_DAY))
            .saturating_add(self.start_minute)
    }
}

/// Parça 2 olaylarının (şenlik, protesto, kavga, erken seçim, icat, cenaze/yas, flört)
/// yoğun yaşandığı gerçek bir günü belirlenimci taramayla bulur.
pub fn probe_eventful_day(seed: u64, min_day: u64, max_day: u64) -> (u64, u64) {
    let mut sim = Sim::new(seed);
    sim.set_law_switches(kb_core::LawSwitches::town());
    let day_ticks = u64::from(TICKS_PER_DAY);
    let target_start = min_day * day_ticks;
    while sim.tick() < target_start {
        sim.step();
    }
    let mut prev_chron = sim.chronicle_count();
    let mut best: Option<(u32, u64, u64)> = None;

    for d in min_day..=max_day {
        let mut day_score = 0u32;
        let mut best_minute = 740u64;
        // Öğle-akşam (680..1230) arasındaki aktif P2 faaliyetlerini ve kroniği ölç.
        for &m in &[680u64, 960, 1120, 1180, 1225] {
            let t = d * day_ticks + m;
            while sim.tick() < t {
                sim.step();
            }
            let snap = sim.snapshot();
            let mut act_score = 0u32;
            let mut outdoor = 0usize;
            for p in &snap.people {
                if !p.indoors {
                    outdoor += 1;
                    act_score += match p.activity {
                        Activity::Fighting => 18,
                        Activity::Protesting => 16,
                        Activity::Celebrating => 15,
                        Activity::Courting => 9,
                        Activity::Mourning => 9,
                        Activity::Teaching | Activity::Learning => 6,
                        _ => 0,
                    };
                }
            }
            if outdoor >= 6 && act_score > 0 {
                day_score = day_score.max(act_score);
                best_minute = m.saturating_sub(140).clamp(480, 740);
            }
        }
        let now_chron = sim.chronicle_count();
        if now_chron > prev_chron {
            let added = (now_chron - prev_chron) as usize;
            for e in sim.chronicle_entries_tail(added) {
                if e.text.contains("şenliği") || e.text.contains("protesto") {
                    day_score += 20;
                    best_minute = 700;
                } else if e.text.contains("kavga") || e.text.contains("Olağanüstü seçim") {
                    day_score += 16;
                    best_minute = 700;
                } else if e.text.contains("buldu") || e.text.contains("barıştı") {
                    day_score += 12;
                } else if e.text.contains("çırak") || e.text.contains("evlendi") {
                    day_score += 8;
                }
            }
            prev_chron = now_chron;
        }
        if best.is_none_or(|(s, _, _)| day_score > s) {
            best = Some((day_score, d, best_minute));
        }
        if day_score >= 30 {
            break;
        }
    }
    best.map(|(_, d, m)| (d, m)).unwrap_or((min_day, 680))
}

/// Seçilen plana göre artan kronolojik video bölümlerini üretir.
pub fn build_segments(plan: VideoPlan, seed: u64, loaded_day: Option<u64>) -> Vec<Segment> {
    if let Some(base_day) = loaded_day {
        // Hazır checkpoint verilmişse doğrudan o dönemden 3 bölüm çek.
        return match plan {
            VideoPlan::Tanitim => vec![
                Segment { name: "gun", start_day: base_day + 1, start_minute: 340, frames: 480, step: 2 },
                Segment { name: "mevsim_1", start_day: base_day + 3, start_minute: 470, frames: 210, step: 2 },
                Segment { name: "mevsim_2", start_day: base_day + 18, start_minute: 480, frames: 210, step: 2 },
                Segment { name: "mevsim_3", start_day: base_day + 33, start_minute: 510, frames: 210, step: 2 },
                Segment { name: "mevsim_4", start_day: base_day + 48, start_minute: 470, frames: 210, step: 2 },
                Segment { name: "olaylar", start_day: base_day + 60, start_minute: 700, frames: 480, step: 1 },
            ],
            VideoPlan::Uzun => vec![
                Segment { name: "gun", start_day: base_day + 1, start_minute: 335, frames: 900, step: 1 },
                Segment { name: "mevsim_1", start_day: base_day + 3, start_minute: 470, frames: 300, step: 2 },
                Segment { name: "mevsim_2", start_day: base_day + 18, start_minute: 480, frames: 300, step: 2 },
                Segment { name: "mevsim_3", start_day: base_day + 33, start_minute: 510, frames: 300, step: 2 },
                Segment { name: "mevsim_4", start_day: base_day + 48, start_minute: 470, frames: 300, step: 2 },
                Segment { name: "olaylar", start_day: base_day + 60, start_minute: 680, frames: 900, step: 1 },
            ],
        };
    }

    // İleri sarılmış dönem için gerçek P2 olaylı günü bul (5.–12. yıl arası).
    let (event_day, event_min) = probe_eventful_day(seed, 300, 780);

    match plan {
        VideoPlan::Tanitim => vec![
            // Bölüm 1: Bir yaz günü şafaktan akşam fenerlerine (16 sn, 480 kare, adım 2 → 05:35–21:35)
            Segment { name: "gun_safak_gece", start_day: 20, start_minute: 335, frames: 480, step: 2 },
            // Bölüm 2: Dört mevsim (28 sn = 4×7 sn, 840 kare, adım 2)
            Segment { name: "yaz", start_day: 22, start_minute: 460, frames: 210, step: 2 },
            Segment { name: "sonbahar", start_day: 37, start_minute: 470, frames: 210, step: 2 },
            Segment { name: "kis", start_day: 52, start_minute: 500, frames: 210, step: 2 },
            Segment { name: "ilkbahar", start_day: 64, start_minute: 460, frames: 210, step: 2 },
            // Bölüm 3: İleri sarılmış dönem — Parça 2 olaylı gün (16 sn, 480 kare, adım 1)
            Segment { name: "donem_olaylari", start_day: event_day, start_minute: event_min, frames: 480, step: 1 },
        ],
        VideoPlan::Uzun => vec![
            Segment { name: "gun_safak_gece", start_day: 20, start_minute: 335, frames: 900, step: 1 },
            Segment { name: "yaz", start_day: 22, start_minute: 460, frames: 300, step: 2 },
            Segment { name: "sonbahar", start_day: 37, start_minute: 470, frames: 300, step: 2 },
            Segment { name: "kis", start_day: 52, start_minute: 500, frames: 300, step: 2 },
            Segment { name: "ilkbahar", start_day: 64, start_minute: 460, frames: 300, step: 2 },
            Segment { name: "donem_olaylari", start_day: event_day, start_minute: event_min, frames: 900, step: 1 },
        ],
    }
}

/// Kare kayıt ölçütleri (`frames.csv` yazıcı ve özet hesaplayıcı).
pub struct FrameLog {
    file: std::fs::File,
    pub total: u64,
    pub ge3: u64,
    pub night: u64,
    pub by_zone: BTreeMap<Zone, u64>,
    pub by_segment: BTreeMap<String, (u64, u64, u64)>,
}

impl FrameLog {
    pub fn create(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
            std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        let mut file = std::fs::File::create(path)
            .map_err(|e| format!("{}: {e}", path.display()))?;
        writeln!(
            file,
            "kare,bolum,tik,cekim,bolge,merkez_x,merkez_y,zoom,disarida_kisi,gece,altyazi"
        )
        .map_err(|e| format!("{}: {e}", path.display()))?;
        Ok(Self {
            file,
            total: 0,
            ge3: 0,
            night: 0,
            by_zone: BTreeMap::new(),
            by_segment: BTreeMap::new(),
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn push(
        &mut self,
        frame: u32,
        segment: &str,
        tick: u64,
        shot: u64,
        zone: Zone,
        cx: f32,
        cy: f32,
        zoom: u32,
        outdoor: usize,
        night: bool,
        subtitle: &str,
    ) {
        self.total += 1;
        if outdoor >= 3 {
            self.ge3 += 1;
        }
        if night {
            self.night += 1;
        }
        *self.by_zone.entry(zone).or_insert(0) += 1;
        let seg = self.by_segment.entry(segment.to_owned()).or_insert((0, 0, 0));
        seg.0 += 1;
        if outdoor >= 3 {
            seg.1 += 1;
        }
        if night {
            seg.2 += 1;
        }
        let sub = subtitle.replace('"', "''").replace('\n', " ");
        let _ = writeln!(
            self.file,
            "{frame},{segment},{tick},{shot},{},{cx:.1},{cy:.1},{zoom},{outdoor},{},\"{sub}\"",
            zone.csv_key(),
            u8::from(night),
        );
    }

    pub fn print_summary(&self, csv_path: &Path) {
        let total = self.total.max(1) as f64;
        let ge3_pct = self.ge3 as f64 * 100. / total;
        let night_pct = self.night as f64 * 100. / total;
        println!("=== frames.csv özeti ({}) ===", csv_path.display());
        println!(
            "Toplam kare: {} ({:.1} sn @ 30fps) | >=3 dış kişi: %{:.1} ({}/{}) | Gece: %{:.1} | Farklı bölge: {}",
            self.total,
            self.total as f64 / 30.,
            ge3_pct,
            self.ge3,
            self.total,
            night_pct,
            self.by_zone.len(),
        );
        for (seg, (n, g, ng)) in &self.by_segment {
            let t = (*n).max(1) as f64;
            println!(
                "  bölüm {:<16} kare={:<4} >=3 kişi=%{:5.1}  gece=%{:4.1}",
                seg,
                n,
                *g as f64 * 100. / t,
                *ng as f64 * 100. / t,
            );
        }
        println!("Bölge dağılımı:");
        for (z, n) in &self.by_zone {
            println!(
                "  {:<22} {:>4} kare (%{:4.1})",
                z.label(),
                n,
                *n as f64 * 100. / total
            );
        }
    }
}

fn ffmpeg_bin() -> String {
    if let Ok(bin) = std::env::var("FFMPEG_BIN") {
        let trimmed = bin.trim();
        if !trimmed.is_empty() {
            return trimmed.to_owned();
        }
    }
    if Command::new("ffmpeg")
        .arg("-version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
    {
        return "ffmpeg".to_owned();
    }
    #[cfg(windows)]
    {
        for candidate in [
            r"C:\Program Files\Shotcut\ffmpeg.exe",
            r"C:\ffmpeg\bin\ffmpeg.exe",
            r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
        ] {
            if Path::new(candidate).is_file() {
                return candidate.to_owned();
            }
        }
    }
    "ffmpeg".to_owned()
}

/// Kare üretimine başlamadan önce `ffmpeg` erişimini doğrular.
pub fn preflight_ffmpeg() -> Result<(), String> {
    let bin = ffmpeg_bin();
    let status = Command::new(&bin)
        .arg("-version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| format!("ffmpeg ({bin}) bulunamadı (FFMPEG_BIN veya PATH kontrol edin): {e}"))?;
    if !status.success() {
        return Err(format!("ffmpeg ({bin}) doğrulaması başarısız: {status}"));
    }
    Ok(())
}

/// Geçici PNG dizisini `ffmpeg` ile kaynak çözünürlükte 30 fps H.264 MP4 dosyasına birleştirir.
pub fn encode_mp4(frames_dir: &Path, out_mp4: &Path) -> Result<(), String> {
    if let Some(parent) = out_mp4.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
    }
    let pattern = frames_dir.join("f%05d.png");
    let bin = ffmpeg_bin();
    let status = Command::new(&bin)
        .args([
            "-y",
            "-framerate",
            "30",
            "-i",
            pattern
                .to_str()
                .ok_or_else(|| "Geçici kare yolu UTF-8 olmalı".to_owned())?,
            "-vf",
            "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            out_mp4
                .to_str()
                .ok_or_else(|| "MP4 çıkış yolu UTF-8 olmalı".to_owned())?,
        ])
        .status()
        .map_err(|e| format!("ffmpeg ({bin}) çalıştırılamadı: {e}"))?;
    if !status.success() {
        return Err(format!("ffmpeg hata koduyla çıktı: {status}"));
    }
    Ok(())
}

/// Çıkış MP4 dosyasının yanına `frames.csv` ve geçici kare klasör yollarını üretir.
pub fn video_paths(out_mp4: &Path) -> (PathBuf, PathBuf) {
    let parent = out_mp4
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let stem = out_mp4
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("video");
    let frames_dir = parent.join(format!(".{stem}_frames"));
    let csv_path = parent.join(format!("{stem}_frames.csv"));
    (frames_dir, csv_path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tanitim_plan_totals_60_seconds_at_30fps() {
        let segs = build_segments(VideoPlan::Tanitim, 1, Some(100));
        let total_frames: u32 = segs.iter().map(|s| s.frames).sum();
        assert_eq!(total_frames, 1800, "tanitim planı 60 sn = 1800 kare olmalı");
    }
}

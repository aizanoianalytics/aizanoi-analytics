//! Paylaşılan zaman çizelgesi ve taşınabilir checkpoint biçimi.
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use kb_core::{sim::Events, Sim, TownStats, TICKS_PER_DAY, TICKS_PER_YEAR};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    collections::{BTreeMap, VecDeque},
    fs::{self, File},
    io::{self, BufReader},
    path::{Path, PathBuf},
};

pub mod admin_bridge;

pub const AUTO: &str = "auto.ckpt.gz";
pub const SEEN: &str = "seen.json";
pub const DAY: u64 = TICKS_PER_DAY as u64;
/// Checkpoint biçim sürümü: v5 (Faz 3/M/Z/O destekli; v2, v3 ve v4 dönüşümleri desteklenir).
pub const VERSION: u32 = 5;
const HISTORY: usize = 120;
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub fn save_dir(seed: u64) -> PathBuf {
    Path::new("saves").join(seed.to_string())
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Sample {
    pub tick: u64,
    pub population: usize,
    pub gini: f64,
    pub trust: f64,
    pub forest: f32,
    pub fish: f32,
    pub events: Events,
    pub town: TownStats,
}
impl Sample {
    pub fn capture(sim: &Sim) -> Self {
        let s = sim.stats();
        Self {
            tick: sim.tick(),
            population: s.population,
            gini: s.gini,
            trust: s.mean_trust,
            forest: s.forest,
            fish: s.fish,
            events: s.events,
            town: sim.town_stats(),
        }
    }
}

#[derive(Serialize, Deserialize)]
pub struct Entry {
    pub tick: u64,
    pub text: String,
}

#[derive(Serialize, Deserialize)]
pub struct Timeline {
    version: u32,
    sim: Sim,
    pub history: VecDeque<Sample>,
    pub chronicle: Vec<Entry>,
    pub seen: Sample,
    #[serde(default)]
    pub admin_results: BTreeMap<String, (u64, Option<String>)>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StepOutcome {
    Advanced,
    AwaitingInput,
    Stalled,
}

impl Timeline {
    /// Tam kasaba yasalarıyla yeni zaman çizgisi (bkz. `LawSwitches::town`).
    pub fn new(seed: u64) -> Self {
        Self::with_switches(seed, kb_core::LawSwitches::town())
    }
    pub fn with_switches(seed: u64, switches: kb_core::LawSwitches) -> Self {
        let mut sim = Sim::new(seed);
        sim.set_law_switches(switches);
        let seen = Sample::capture(&sim);
        Self {
            version: VERSION,
            sim,
            history: VecDeque::from([seen.clone()]),
            chronicle: Vec::new(),
            seen,
            admin_results: BTreeMap::new(),
        }
    }
    pub fn sim(&self) -> &Sim {
        &self.sim
    }
    /// Yönetim komutları gibi dışarıdan gelen değişiklikler için.
    pub fn sim_mut(&mut self) -> &mut Sim {
        &mut self.sim
    }
    pub fn step(&mut self) -> StepOutcome {
        let prev_tick = self.sim.tick();
        self.sim.step();
        let tick = self.sim.tick();
        if tick <= prev_tick {
            return if self.sim.player_is_waiting() {
                StepOutcome::AwaitingInput
            } else {
                StepOutcome::Stalled
            };
        }
        let added = (self.sim.chronicle_count() as usize).saturating_sub(self.chronicle.len());
        if added > 0 {
            let lines = self.sim.chronicle_tail(added);
            let skip = lines.len().saturating_sub(added);
            self.chronicle
                .extend(lines.into_iter().skip(skip).map(|text| Entry { tick, text }));
        }
        if tick.is_multiple_of(DAY) {
            if self.history.len() == HISTORY {
                self.history.pop_front();
            }
            self.history.push_back(Sample::capture(&self.sim));
        }
        StepOutcome::Advanced
    }
    /// Hedefe kadar ilerle. Kuyruk boşaltma adımı tik ilerletmez; çağrı başına
    /// bir kez tolere edilir (advance sırasında yeni girdi kuyruğa giremez).
    /// Kalıcı takılma ikinci duraksamada Stalled döner, arayan açıklamalı çıkar.
    pub fn advance_to(&mut self, tick: u64) -> StepOutcome {
        let mut skipped_flush = false;
        while self.sim.tick() < tick {
            match self.step() {
                StepOutcome::Advanced => {}
                StepOutcome::AwaitingInput => return StepOutcome::AwaitingInput,
                StepOutcome::Stalled if !skipped_flush => skipped_flush = true,
                outcome => return outcome,
            }
        }
        StepOutcome::Advanced
    }
    pub fn admin_result(&self, id: &str) -> Option<(u64, Option<String>)> {
        self.admin_results.get(id).cloned()
    }

    /// Apply an admin command to the sim, sync chronicle, and record the result.
    /// Returns (tick, error) where error is None if the command succeeded.
    pub fn apply_admin(&mut self, id: String, cmd: kb_core::admin::AdminCommand) -> (u64, Option<String>) {
        // Delegate to Sim::admin_apply
        let result = self.sim_mut().admin_apply(&cmd);
        let tick = self.sim.tick();
        let err = match result {
            Ok(_) => None,
            Err(e) => Some(e),
        };
        // Sync chronicle after actual mutation using same step() logic
        let added = (self.sim.chronicle_count() as usize).saturating_sub(self.chronicle.len());
        if added > 0 {
            let lines = self.sim.chronicle_tail(added);
            let skip = lines.len().saturating_sub(added);
            self.chronicle
                .extend(lines.into_iter().skip(skip).map(|text| Entry { tick, text }));
        }
        if tick.is_multiple_of(DAY) {
            if self.history.len() == HISTORY {
                self.history.pop_front();
            }
            self.history.push_back(Sample::capture(&self.sim));
        }
        // Store result
        self.admin_results.insert(id, (tick, err.clone()));
        (tick, err)
    }

    pub fn mark_seen(&mut self) {
        self.seen = Sample::capture(&self.sim);
    }
    pub fn save(&self, path: &Path) -> Result<()> {
        atomic(path, |file| {
            let mut zipped = GzEncoder::new(file, Compression::fast());
            serde_json::to_writer(&mut zipped, self)?;
            zipped.finish()?.sync_all()?;
            Ok(())
        })
    }
    pub fn load(path: &Path) -> Result<Self> {
        let file = File::open(path)?;
        let raw: serde_json::Value =
            serde_json::from_reader(BufReader::new(GzDecoder::new(file)))?;
        let file_version = raw
            .get("version")
            .and_then(|v| v.as_u64())
            .map(|v| v as u32)
            .unwrap_or(0);
        if file_version < 2 || file_version > VERSION {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                format!(
                    "uyumsuz checkpoint sürümü: dosya v{file_version}, beklenen v{VERSION} (eski sürüm kayıtları yüklenemez)"
                ),
            )
            .into());
        }
        let mut state: Self = serde_json::from_value(raw)?;
        if file_version < VERSION {
            // Eski sicil ve soy kimlikleri deterministik kurulur; v5'in yeni defteri boş başlar.
            state.sim.ensure_property_initialized();
            state.sim.ensure_power_initialized();
            if file_version < 4 {
                let mut sw = state.sim.law_switches();
                sw.power_status = false;
                sw.power_extortion = false;
                sw.power_patronage = false;
                sw.power_feuds = false;
                sw.power_family_reputation = false;
                sw.power_violence_guardrail = false;
                state.sim.set_law_switches(sw);
            }
            state.version = VERSION;
        } else {
            state.sim.ensure_property_initialized();
            state.sim.ensure_power_initialized();
        }
        if state.sim.format_version() != kb_core::SIM_FORMAT_VERSION
            || state.chronicle.len() as u64 != state.sim.chronicle_count()
            || state.seen.tick > state.sim.tick()
            || state.history.is_empty()
        {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "uyumsuz checkpoint").into());
        }
        Ok(state)
    }
    pub fn autosave(&self, dir: &Path) -> Result<()> {
        self.save(&dir.join(AUTO))?;
        // Yıllık kronik arşivi (09): tutulan olayların tamamı yıl dosyalarına JSONL yazılır.
        // Her satır bir ChronicleEvent; aynı yıla yeniden yazım bayt-birebir aynı metni üretir,
        // böylece bozuk kuyruk ekleri bir sonraki otomatik kayıtta onarılır.
        let events: Vec<kb_core::ChronicleEvent> = self.sim.chronicle_events().cloned().collect();
        for (year, group) in kb_core::sim::archive::split_years(&events) {
            let path = dir.join(kb_core::sim::archive::year_filename(year));
            let mut merged: Vec<kb_core::ChronicleEvent> = Vec::new();
            let mut seen_ids = std::collections::BTreeSet::new();
            let mut seen_keys = std::collections::BTreeSet::new();
            if let Ok(prev) = fs::read_to_string(&path) {
                for line in prev.lines() {
                    if let Ok(ev) = serde_json::from_str::<kb_core::ChronicleEvent>(line) {
                        let dup = match ev.event_id {
                            Some(id) => !seen_ids.insert(id),
                            None => !seen_keys.insert((ev.entry.day, ev.entry.text.clone())),
                        };
                        if !dup {
                            merged.push(ev);
                        }
                    }
                }
            }
            for e in group {
                let dup = match e.event_id {
                    Some(id) => !seen_ids.insert(id),
                    None => !seen_keys.insert((e.entry.day, e.entry.text.clone())),
                };
                if !dup {
                    merged.push(e.clone());
                }
            }
            merged.sort_by_key(|e| (e.entry.day, e.event_id.unwrap_or(u64::MAX)));
            let mut body = String::new();
            for e in &merged {
                body.push_str(&serde_json::to_string(e)?);
                body.push('\n');
            }
            atomic(&path, |mut file| {
                use std::io::Write as _;
                file.write_all(body.as_bytes())?;
                file.sync_all()?;
                Ok(())
            })?;
        }
        Ok(())
    }
    pub fn save_year(&self, dir: &Path) -> Result<()> {
        self.save(&dir.join(format!(
            "year_{:04}.ckpt.gz",
            self.sim.tick() / TICKS_PER_YEAR
        )))
    }
}

#[derive(Serialize, Deserialize)]
pub struct Seen {
    pub seed: u64,
    pub sample: Sample,
}
impl Seen {
    pub fn read(dir: &Path) -> Result<Self> {
        read_json(&dir.join(SEEN))
    }
    pub fn save(&self, dir: &Path) -> Result<()> {
        atomic(&dir.join(SEEN), |mut file| {
            serde_json::to_writer(&mut file, self)?;
            file.sync_all()?;
            Ok(())
        })
    }
}
fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    Ok(serde_json::from_reader(BufReader::new(File::open(path)?))?)
}
fn atomic(path: &Path, write: impl FnOnce(File) -> Result<()>) -> Result<()> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent)?;
    }
    let mut temp = path.as_os_str().to_os_string();
    temp.push(format!(".{}.tmp", std::process::id()));
    let result = (|| {
        write(File::create(&temp)?)?;
        fs::rename(&temp, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn audit_pending_stops_but_replay_advances() {
        use kb_core::{PlayerCommand, PlayerInputKind};
        let mut time = Timeline::new(19);
        time.sim().player_enqueue(PlayerCommand::Input(PlayerInputKind::Possess { person_id: 1 }));
        for _ in 0..5000 {
            time.step();
            if time.sim().player_is_waiting() { break; }
        }
        assert_eq!(time.sim().tick(), 359);
        assert_eq!(time.step(), StepOutcome::AwaitingInput);
        assert_eq!(time.advance_to(DAY), StepOutcome::AwaitingInput);
        let mut replay = Timeline::new(19);
        replay.sim.player_load_replay(time.sim().player_input_log().to_vec());
        replay.advance_to(DAY);
        assert_eq!(replay.sim().tick(), DAY);
    }

    #[test]
    fn checkpoint_continues_bit_for_bit() -> Result<()> {
        let dir = std::env::current_dir()?.join("../../target-live/checkpoint-test");
        let mut live = Timeline::new(1);
        let mut sw = kb_core::LawSwitches::power_on();
        sw.craft_specialization = true;
        sw.craft_apprenticeship = true;
        sw.craft_guilds = true;
        sw.craft_price_review = true;
        live.sim.set_law_switches(sw);
        live.advance_to(DAY * 61 + 384); // yürüyüş ve yıllık olaylardan sonra
        let saved = serde_json::to_value(&live)?;
        assert!(saved["sim"]["power"]["direct_exp"]
            .as_array()
            .is_some_and(|rows| !rows.is_empty()));
        live.mark_seen();
        live.autosave(&dir)?;
        live.autosave(&dir)?; // atomik değiştirme (Windows dahil)
        let mut loaded = Timeline::load(&dir.join(AUTO))?;
        assert_eq!(loaded.seen.tick, live.sim.tick());
        for n in [1, 31, 620, 1999, DAY * 61] {
            let end = live.sim.tick() + n;
            live.advance_to(end);
            loaded.advance_to(end);
            assert_eq!(
                serde_json::to_vec(&live.sim.snapshot())?,
                serde_json::to_vec(&loaded.sim.snapshot())?
            );
            assert_eq!(serde_json::to_vec(&live)?, serde_json::to_vec(&loaded)?);
        }
        assert_eq!(loaded.history.len(), HISTORY);
        assert_eq!(loaded.chronicle.len() as u64, live.sim.chronicle_count());
        fs::remove_file(dir.join(AUTO))?;
        Ok(())
    }

    #[test]
    fn old_checkpoint_version_returns_clear_error() -> Result<()> {
        let dir = std::env::current_dir()?.join("../../target-live/checkpoint-v1-test");
        let path = dir.join("old_v1.ckpt.gz");
        atomic(&path, |file| {
            let mut zipped = GzEncoder::new(file, Compression::fast());
            serde_json::to_writer(&mut zipped, &serde_json::json!({ "version": 1, "sim": {} }))?;
            zipped.finish()?.sync_all()?;
            Ok(())
        })?;
        let err = Timeline::load(&path)
            .err()
            .expect("eski sürüm hata vermeli")
            .to_string();
        assert!(
            err.contains("dosya v1") && err.contains(&format!("beklenen v{VERSION}")),
            "açık sürüm hatası bekleniyordu: {err}"
        );
        fs::remove_file(path)?;
        Ok(())
    }

    #[test]
    fn v2_checkpoint_migrates_to_v3_miri_registry() -> Result<()> {
        // Geriye dönük `BuildingView` / `PersonView` serde default uyumluluğu (Faz M alanları olmadan).
        let legacy_bview: kb_core::BuildingView = serde_json::from_str(
            r#"{"id":1,"kind":"House","x":1,"y":1,"w":3,"h":3,"door_x":2,"door_y":4,"lit":false,"smoke":false,"owner_household":null,"construction":4}"#,
        )?;
        assert_eq!(legacy_bview.plot_id, None);
        assert_eq!(legacy_bview.tenure_status, kb_core::TenureStatus::Miri);
        let legacy_pview: kb_core::PersonView = serde_json::from_str(
            r#"{"id":1,"name":"Ali","household":0,"sex":"Male","age_years":25.0,"look":{"skin":1,"hair_style":1,"hair_color":1,"outfit":1},"x":1.0,"y":1.0,"dir":"Down","activity":"Idle","bubble":null,"indoors":true,"wealth":1.0}"#,
        )?;
        assert_eq!(legacy_pview.residence, kb_core::ResidenceKind::OwnRight);

        let dir = std::env::current_dir()?.join("../../target-live/checkpoint-v2-test");
        let path = dir.join("legacy_v2.ckpt.gz");
        let mut live = Timeline::new(7);
        live.advance_to(DAY * 5);
        let money0 = live.sim.stats().money_cents;
        // Canlı v3 kaydını v2 biçimine indirge (`property` alanını kaldır, `version = 2`, `format_version = 2`).
        let mut raw = serde_json::to_value(&live)?;
        raw["version"] = serde_json::json!(2);
        if let Some(sim_obj) = raw.get_mut("sim").and_then(|v| v.as_object_mut()) {
            sim_obj.remove("property");
            sim_obj.insert("format_version".to_owned(), serde_json::json!(2));
        }
        atomic(&path, |file| {
            let mut zipped = GzEncoder::new(file, Compression::fast());
            serde_json::to_writer(&mut zipped, &raw)?;
            zipped.finish()?.sync_all()?;
            Ok(())
        })?;

        let mut loaded = Timeline::load(&path)?;
        assert_eq!(loaded.version, VERSION);
        assert_eq!(loaded.sim.format_version(), kb_core::SIM_FORMAT_VERSION);
        assert_eq!(loaded.sim.stats().money_cents, money0);
        loaded
            .sim
            .verify_property_invariants()
            .expect("v2->v3 dönüşümünde mîrî sicil değişmezleri geçmeli");
        let end = loaded.sim.tick() + DAY * 10;
        loaded.advance_to(end);
        assert_eq!(loaded.sim.stats().money_cents, money0);
        fs::remove_file(path)?;
        Ok(())
    }

    #[test]
    fn audit_chronicle_archive_autosave_and_repair() -> Result<()> {
        let dir = std::env::temp_dir().join(format!(
            "kb-run-archive-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)?
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir)?;
        let mut time = Timeline::new(19);
        let _ = time.advance_to(DAY * 3);
        time.autosave(&dir)?;

        // Yıllık arşiv: her satır bir ChronicleEvent; sıcak kuyruk kimlikleriyle birebir.
        let archive = dir.join(kb_core::sim::archive::year_filename(1));
        let original = fs::read(&archive)?;
        let text = String::from_utf8(original.clone())?;
        let mut on_disk: std::collections::BTreeMap<u64, serde_json::Value> =
            std::collections::BTreeMap::new();
        for line in text.lines() {
            if line.trim().is_empty() {
                continue;
            }
            let row: serde_json::Value = serde_json::from_str(line)?;
            let id = row["event_id"]
                .as_u64()
                .expect("arşiv satırında event_id olmalı");
            on_disk.insert(id, row);
        }
        assert!(!on_disk.is_empty());
        for event in time.sim().chronicle_events_tail(256) {
            let id = event.event_id.expect("kronik olayında event_id olmalı");
            let expected = serde_json::to_value(&event)?;
            assert_eq!(
                on_disk.get(&id),
                Some(&expected),
                "olay {id} arşiv satırıyla eşleşmeli"
            );
        }

        // Kesik JSON son satırı eklenir; yükleme + otomatik kayıt orijinali onarır.
        let mut corrupted = original.clone();
        corrupted.extend_from_slice(b"{\"bozuk\":");
        fs::write(&archive, &corrupted)?;
        let _loaded = Timeline::load(&dir.join(AUTO))?;
        time.autosave(&dir)?;
        assert_eq!(fs::read(&archive)?, original, "onarılan arşiv orijinal baytlarla eşleşmeli");

        let _ = fs::remove_dir_all(&dir);
        Ok(())
    }
}
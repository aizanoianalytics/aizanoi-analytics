use kb_core::LawSwitches;
use serde::Serialize;
use std::sync::OnceLock;

pub const SCHEMA: u32 = 2;

#[derive(Debug, PartialEq, Serialize)]
pub struct Metadata {
    pub schema_version: u32,
    pub profile: &'static str,
    pub switches: LawSwitches,
    pub build_id: &'static str,
    pub run_id: String,
    pub seed: u64,
    pub condition: String,
    pub years: u32,
}

// FNV-1a yalnız kimlik ayırmak için; güvenlik özeti değildir.
fn fingerprint(bytes: &[u8]) -> String {
    let hash = bytes.iter().fold(0xcbf29ce484222325u64, |h, &b| (h ^ u64::from(b)).wrapping_mul(0x100000001b3));
    format!("{hash:016x}")
}

pub fn resolve_build_id() -> &'static str {
    static BUILD: OnceLock<String> = OnceLock::new();
    BUILD.get_or_init(|| {
        let ver = env!("CARGO_PKG_VERSION");
        let id = std::env::current_exe()
            .ok()
            .and_then(|p| std::fs::metadata(p).ok())
            .map(|m| {
                let t = m
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                fingerprint(format!("{}:{t}", m.len()).as_bytes())
            })
            .unwrap_or_else(|| "unknown".into());
        format!("{ver}-{id}")
    })
}

impl Metadata {
    pub fn new(condition: &str, seed: u64, years: u32, switches: LawSwitches) -> Self {
        let build_id = resolve_build_id();
        let profile = profile_name(switches);
        let key = serde_json::to_vec(&(SCHEMA, build_id, condition, seed, years, switches)).unwrap();
        Self { schema_version: SCHEMA, profile, switches, build_id, run_id: fingerprint(&key), seed, condition: condition.into(), years }
    }
}
/// Koşu anahtarlarından görünen profil adı: anahtarsız Yalın, tam takım Tam kasaba.
pub fn profile_name(sw: LawSwitches) -> &'static str {
    if sw == LawSwitches::default() { "Yalın" }
    else if sw == LawSwitches::town() { "Tam kasaba" } else { "Özel" }
}

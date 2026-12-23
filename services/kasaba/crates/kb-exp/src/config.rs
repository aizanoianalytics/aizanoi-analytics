use kb_core::{SharedBot, Sim};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Experiment {
    pub name: String,
    pub seeds: Vec<u64>,
    pub years: u32,
    #[serde(default = "verify_by_default")]
    pub verify_determinism: bool,
    pub conditions: Vec<ConditionSpec>,
}

fn verify_by_default() -> bool {
    true
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ConditionSpec {
    pub name: String,
    #[serde(default)]
    pub bots: Vec<PathBuf>,
    #[serde(default)]
    pub switches: Option<kb_core::LawSwitches>,
}

// LawSwitches için tek başlangıç kancası: tik 0'da, ölçümden önce.
pub trait Condition: Sync {
    fn switches(&self) -> kb_core::LawSwitches { kb_core::LawSwitches::default() }
    fn apply(&self, sim: &mut Sim) -> Result<(), String>;
}

pub struct Bots(pub Vec<SharedBot>);
impl Condition for Bots {
    fn apply(&self, sim: &mut Sim) -> Result<(), String> {
        if !self.0.is_empty() {
            let homes: BTreeSet<_> = sim.people().iter().map(|p| p.home).collect();
            if self.0.len() > homes.len() {
                return Err("Kurucu hanelerden daha çok bot var".into());
            }
            for (i, home) in homes.into_iter().enumerate() {
                sim.register_bot(home, self.0[i % self.0.len()].clone());
            }
        }
        Ok(())
    }
}

pub struct SpecCondition {
    pub bots: Bots,
    pub switches: Option<kb_core::LawSwitches>,
}

impl Condition for SpecCondition {
    fn switches(&self) -> kb_core::LawSwitches { self.switches.unwrap_or_default() }
    fn apply(&self, sim: &mut Sim) -> Result<(), String> {
        if let Some(sw) = self.switches {
            sim.set_law_switches(sw);
        }
        self.bots.apply(sim)
    }
}

impl ConditionSpec {
    pub fn load(&self, base: &Path) -> Result<SpecCondition, String> {
        let loaded = self
            .bots
            .iter()
            .map(|file| {
                let path = base.join(file);
                kb_bot::WasmBot::load_file(&path)
                    .map(|bot| Arc::new(bot) as SharedBot)
                    .map_err(|e| format!("{} / {}: {e}", self.name, path.display()))
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(SpecCondition {
            bots: Bots(loaded),
            switches: self.switches,
        })
    }
}

pub fn safe_name(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    !s.is_empty()
        && s.len() <= 64
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        && !matches!(lower.as_str(), "con" | "prn" | "aux" | "nul")
        && !((lower.starts_with("com") || lower.starts_with("lpt"))
            && lower.len() == 4
            && lower.as_bytes()[3].is_ascii_digit())
}

impl Experiment {
    pub fn read(path: &Path) -> Result<Self, String> {
        let text = fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let spec: Self = match path.extension().and_then(|e| e.to_str()) {
            Some("toml") => toml::from_str(&text).map_err(|e| e.to_string())?,
            Some("json") => serde_json::from_str(&text).map_err(|e| e.to_string())?,
            _ => return Err("Deney dosyası .toml veya .json olmalı".into()),
        };
        spec.validate()?;
        Ok(spec)
    }

    fn validate(&self) -> Result<(), String> {
        if self.years == 0 || self.seeds.is_empty() || self.conditions.is_empty() {
            return Err("Yıl, tohum ve koşul sayısı pozitif olmalı".into());
        }
        if self.seeds.iter().collect::<BTreeSet<_>>().len() != self.seeds.len() {
            return Err("Tohumlar benzersiz olmalı".into());
        }
        let mut names = BTreeSet::new();
        if !safe_name(&self.name)
            || self
                .conditions
                .iter()
                .any(|c| !safe_name(&c.name) || !names.insert(c.name.to_ascii_lowercase()))
        {
            return Err(
                "Güvenli, benzersiz deney/koşul adları gerekli (ASCII harf, rakam, - ve _)".into(),
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_and_invalid_configs() {
        let cfg: Experiment =
            toml::from_str(include_str!("../deneyler/ornek_terbiye.toml")).unwrap();
        cfg.validate().unwrap();
        assert_eq!(
            (cfg.seeds.len(), cfg.years, cfg.conditions[1].bots.len()),
            (8, 50, 2)
        );
        let mut json: Experiment =
            serde_json::from_str(&serde_json::to_string(&cfg).unwrap()).unwrap();
        json.seeds.push(json.seeds[0]);
        assert!(json.validate().is_err());
        json.seeds.pop();
        json.conditions[1].name = "BOTSUZ".into();
        assert!(json.validate().is_err());
        assert!(!safe_name("../a"));
        assert!(!safe_name("NUL"));
        assert!(toml::from_str::<Experiment>(
            "name='x'\nyears=1\nseeds=[1]\nconditions=[]\nunknown=2"
        )
        .is_err());
    }
}

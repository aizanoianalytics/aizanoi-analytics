//! Yönetim (admin) komutları: JSON sözleşmesi ve aralık doğrulaması.
//!
//! Sözleşme (etiketli `kind`):
//! - `weather`: hava durumu zorlaması (`weather: null` = otomatik), sıcaklık, gün sayısı.
//! - `immigrate`: yeni hane + üyeler (ad, yaş, cinsiyet, genom).
use crate::person::Genome;
use crate::{Sex, Weather};
use serde::{Deserialize, Serialize};

/// Sıcaklık zorlaması (görüntü/rapor amaçlı) ve bitiş günü.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct WeatherOverride {
    pub weather: Weather,
    pub temperature: i8,
    pub until_day: u64,
    /// Anomali eklemek için season_anomaly kaydı (sıcaklık etkisi).
    /// Admin sıcaklığı aktifken toprak su stresini etkiler.
    #[serde(default)]
    pub anomaly: f32,
}

/// Mevsim normal sıcaklığı (°C): ilkbahar, yaz, sonbahar, kış (Orta Anadolu kasabası).
pub fn seasonal_normal_c(season: u32) -> f32 {
    [11.0, 23.0, 13.0, 1.0][(season as usize).min(3)]
}

/// Girilen sıcaklığın iklim anomalisine katkısı: normalden her 10°C sapma ≈ 0.8
/// (kuraklık / sert kış eşiği). Normal sıcaklık etkisizdir.
pub fn temperature_anomaly(temperature: i8, season: u32) -> f32 {
    ((f32::from(temperature) - seasonal_normal_c(season)) * 0.08).clamp(-2.0, 2.0)
}

fn weather_override_default_anomaly() -> f32 {
    0.0
}

/// Tek bir göçmen üyesi. `genome: null` ise sunucu rastgele doğal genom üretir.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AdminMember {
    pub name: String,
    pub age: u32,
    pub sex: Sex,
    #[serde(default)]
    pub genome: Option<Genome>,
}

/// Panelden gelen yönetim komutu.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AdminCommand {
    Weather {
        weather: Option<Weather>,
        temperature: i8,
        days: u16,
    },
    Immigrate {
        household_name: String,
        wealth_cents: u64,
        members: Vec<AdminMember>,
    },
}

pub const MAX_MEMBERS: usize = 12;
pub const MAX_AGE: u32 = 120;
pub const MAX_WEALTH_CENTS: u64 = 1_000_000_000;
pub const MIN_TEMPERATURE: i8 = -50;
pub const MAX_TEMPERATURE: i8 = 60;
pub const MAX_WEATHER_DAYS: u16 = 3650;

fn check_unit(label: &str, value: f32) -> Result<(), String> {
    if value.is_finite() && (0.0..=1.0).contains(&value) {
        Ok(())
    } else {
        Err(format!("{label} 0..1 aralığında olmalı (gelen: {value})"))
    }
}

impl Genome {
    /// Genomun bütün gerçek alanları 0..1 aralığında mı?
    pub fn validate_unit_range(&self) -> Result<(), String> {
        check_unit("cömertlik", self.generosity)?;
        check_unit("risk", self.risk)?;
        check_unit("sabır", self.patience)?;
        check_unit("kin", self.grudges)?;
        check_unit("dürüstlük", self.honesty)?;
        check_unit("çalışkanlık", self.diligence)?;
        check_unit("sosyallik", self.sociability)?;
        check_unit("merak", self.curiosity)?;
        check_unit("hırs", self.ambition)?;
        check_unit("uyumluluk", self.agreeableness)?;
        check_unit("bağlılık", self.devotion)?;
        check_unit("bünye", self.constitution)?;
        check_unit("zekâ", self.intellect)?;
        Ok(())
    }
}

impl AdminMember {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty() {
            return Err("üye adı boş olamaz".to_owned());
        }
        if self.name.chars().count() > 80 {
            return Err("üye adı en fazla 80 karakter".to_owned());
        }
        if self.age > MAX_AGE {
            return Err(format!("yaş 0..{MAX_AGE} aralığında olmalı"));
        }
        if let Some(genome) = &self.genome {
            genome.validate_unit_range()?;
        }
        Ok(())
    }
}

impl AdminCommand {
    pub fn validate(&self) -> Result<(), String> {
        match self {
            AdminCommand::Weather {
                temperature, days, ..
            } => {
                if !(MIN_TEMPERATURE..=MAX_TEMPERATURE).contains(temperature) {
                    return Err(format!(
                        "sıcaklık {MIN_TEMPERATURE}..{MAX_TEMPERATURE} aralığında olmalı"
                    ));
                }
                if *days > MAX_WEATHER_DAYS {
                    return Err(format!("süre en fazla {MAX_WEATHER_DAYS} gün"));
                }
                Ok(())
            }
            AdminCommand::Immigrate {
                household_name,
                wealth_cents,
                members,
            } => {
                if household_name.trim().is_empty() {
                    return Err("hane adı boş olamaz".to_owned());
                }
                if household_name.chars().count() > 80 {
                    return Err("hane adı en fazla 80 karakter".to_owned());
                }
                if *wealth_cents > MAX_WEALTH_CENTS {
                    return Err(format!("servet en fazla {MAX_WEALTH_CENTS} kuruş"));
                }
                if members.is_empty() {
                    return Err("en az bir üye gerekli".to_owned());
                }
                if members.len() > MAX_MEMBERS {
                    return Err(format!("en fazla {MAX_MEMBERS} üye"));
                }
                for member in members {
                    member.validate()?;
                }
                Ok(())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weather_json_contract() {
        let raw = r#"{"kind":"weather","weather":"Snow","temperature":-4,"days":12}"#;
        let cmd: AdminCommand = serde_json::from_str(raw).unwrap();
        assert_eq!(
            cmd,
            AdminCommand::Weather {
                weather: Some(Weather::Snow),
                temperature: -4,
                days: 12
            }
        );
        let auto: AdminCommand =
            serde_json::from_str(r#"{"kind":"weather","weather":null,"temperature":3,"days":0}"#)
                .unwrap();
        assert!(matches!(auto, AdminCommand::Weather { weather: None, .. }));
        assert!(cmd.validate().is_ok());
        let hot = AdminCommand::Weather {
            weather: None,
            temperature: 100,
            days: 0,
        };
        assert!(hot.validate().is_err());
    }

    #[test]
    fn immigrate_json_contract_and_ranges() {
        let raw = r#"{"kind":"immigrate","household_name":"Kaya","wealth_cents":5000,"members":[{"name":"Ali Kaya","age":30,"sex":"Male","genome":null}]}"#;
        let cmd: AdminCommand = serde_json::from_str(raw).unwrap();
        assert!(cmd.validate().is_ok());
        let bad = r#"{"kind":"immigrate","household_name":"Kaya","wealth_cents":5000,"members":[{"name":"Ali","age":30,"sex":"Male","genome":{"generosity":2.0,"risk":0.5,"patience":0.5,"grudges":0.5,"honesty":0.5,"diligence":0.5,"sociability":0.5,"curiosity":0.5,"ambition":0.5,"agreeableness":0.5,"devotion":0.5,"constitution":0.5,"intellect":0.5}}]}"#;
        let cmd: AdminCommand = serde_json::from_str(bad).unwrap();
        assert!(cmd.validate().is_err());
    }
}

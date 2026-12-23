//! Deneysel mekanizma anahtarları (`LawSwitches`) ve kültürel aktarım kuralları.
//!
//! İlkeler:
//! - Faz 2 güç paketi kabul kapılarını geçene kadar deney profiline özeldir.
//! - Herhangi bir anahtar kapatıldığında simülasyon yine bit-bit belirlenimci ve
//!   tam para korunumlu çalışmaya devam eder (deney koşucusu `kb-exp` için).

use serde::{Deserialize, Serialize};

/// O6 çıraklıkta usta seçimi kuralı (Henrich 2004 prestij yanlılığı vs Vaesen 2016 yerel/akraba aktarımı).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum MasterSelectionRule {
    /// En yüksek becerili ve itibarlı/bilgili ustayı seçer (Henrich 2004).
    #[default]
    Prestige,
    /// Öncelikle ebeveyn, aynı hane, akraba ve yakın komşu ustaları seçer (Vaesen 2016).
    KinLocal,
    /// Uygun ustalar arasından yansız rastgele birini seçer.
    Random,
}

/// Faz M miras bölüşüm normu (varsayılan eşit bölüşüm; tek varis ayrı deney kolu).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum InheritanceNorm {
    /// Eşit miras: uygun tarlalar bölünür, bölünemeyen mülkler paylı tapu olur.
    #[default]
    Equal,
    /// Tek varis: tarla parçalanmadan tek hak sahibi varise geçer.
    SingleHeir,
}

/// Ana yasaları deneyler için tek tek açıp kapatmaya yarayan yapılandırma.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LawSwitches {
    /// Pazar eksik tartısı (hile) ve sonradan fark etme.
    pub cheating: bool,
    /// Gece hırsızlığı ve yakalanma.
    pub theft: bool,
    /// Borçlanma ve temerrüt yasası.
    pub loans: bool,
    /// Komşuluk gıda yardımı ve bireysel arkadaş hediyesi.
    pub gifts: bool,
    /// Dedikodu, yalan dedikodu ve fiş doğrulaması.
    pub gossip: bool,
    /// Küsme, arkadaş kliklerine güvensizlik yayılımı ve barışma.
    pub estrangement: bool,
    /// Kamu mekânında kavga ve intikam.
    pub fights: bool,
    /// Kıskançlık durumu.
    pub jealousy: bool,
    /// Flört ve eşleşme süreci.
    pub courtship: bool,
    /// Seçimler, meclis, vergi, kotalar, dilekçe ve protesto.
    pub politics: bool,
    /// Bulaşıcı hastalık, salgın ve şifacı tedavisi.
    pub disease: bool,
    /// Haftalık kişilik kayması ve deneyim şokları (O1).
    pub personality_drift: bool,
    /// Utanç (yakalanınca) ve suçluluk (yakalanmasa da telafi) mekanizması (O1).
    pub shame_guilt: bool,
    /// Çıraklık, icatlar, birey-temelli bilgi ve unutma (O5, O6).
    pub knowledge: bool,
    /// Kervan dış ticareti ve dış akçe dengesi (O7).
    pub caravan: bool,
    /// Organik kasaba şenlikleri.
    pub festivals: bool,
    /// Yeni evlilerin ebeveyn yakınına yerleşmesi (O4).
    pub family_residence: bool,
    /// Önemli kararlarda nedensellik izi kaydı.
    pub causal_trace: bool,
    /// Çıraklık usta seçimi kuralı (O6 parametresi).
    pub master_selection: MasterSelectionRule,
    // Faz M — Mülkiyet anahtarları
    /// Meclis kasa açığıyla kamu arazisi/ev özelleştirmesi (kapalıysa tüm arazi hep mîrî kalır).
    pub property_privatization: bool,
    /// Pazarlık satışında muhtar yakınlık eğilimi / kayırma.
    pub property_favoritism: bool,
    /// Kâtibin satış ve çıkar çatışması denetimi.
    pub property_clerk_audit: bool,
    /// Özel tapulu varlık teminatlı ipotek ve haciz.
    pub property_mortgage: bool,
    /// Ödenmeyen kirada tahliye mekanizması.
    pub property_eviction: bool,
    /// Evsizlikte baraka kurma, yıkım / göz yumma / af ve iyileştirme.
    pub property_shacks: bool,
    /// Varsayılan miras normu (`Equal` / `SingleHeir`).
    pub inheritance_norm: InheritanceNorm,
    // Faz 2 — Güç, himaye, kan davası ve aile itibarı anahtarları (G1–G6)
    /// G1: Seyrek yönlü korku ve alan bazlı saygı (zanaat/hizmet).
    pub power_status: bool,
    /// G2: Haraç/özel koruma talebi, fiilî refakat ve sivil direnç.
    pub power_extortion: bool,
    /// G3: Himaye (toprak/borç bağımlılığı, özel seçim ziyafeti ve kâtip ifşası).
    pub power_patronage: bool,
    /// G4: Onur, sınırlı kan davası, kuşaklararası aktarım ve sulh.
    pub power_feuds: bool,
    /// G5: Soyadı/hane kolu ilk izlenimi, doğrudan deneyimle sönme ve beraat düzeltmesi.
    pub power_family_reputation: bool,
    /// G6: Tek şiddet çözümü ve maruziyet freni (kapalıysa G2/G4 fiziksel etkileri de kapanır).
    pub power_violence_guardrail: bool,
    /// G3 deney kolu: gizli oy (false = açık oy, izlenebilirlik 1; true = gizli oy, izlenebilirlik 0).
    pub secret_ballot: bool,
    /// Kurumsal kol: bekçi kadrosu etkin mi (false = bekçisiz zayıf kurum rejimi).
    pub guards_enabled: bool,
    pub craft_specialization: bool,
    pub craft_apprenticeship: bool,
    pub craft_guilds: bool,
    pub craft_price_review: bool,
    /// Faz 3 (Kültür) — C1: başarı/prestij/çoğunluk/akraba yanlı sosyal öğrenme ve kusurlu kopya.
    pub culture_learning: bool,
    /// Faz 3 (Kültür) — C2: yerel beklenti, akran tepkisi ve norm çöküşü.
    pub culture_norms: bool,
    /// Faz 3 (Kültür) — C3: mahalle/lonca köprüleri, kayırma ve karar blokları.
    pub culture_networks: bool,
    /// Faz 3 (Kültür) — C4: tapınak, organik bayram ve yas.
    pub culture_rituals: bool,
    /// Faz 4 E3 (Doğallık P1): kapalıysa eski Siler/Gompertz yaş eğrisi; açık değilse
    /// sağlık rezervi + kalıcı aşınma mekanizması. Karşılaştırma kolu için saklanır.
    #[serde(default)]
    pub legacy_mortality_curve: bool,
    /// Faz 4 E3 (Doğallık P2): kapalıysa eski sabit doğum kapıları; açık değilse
    /// gebelik kaydı + emzirme + çift niyeti mekanizması. Karşılaştırma kolu için saklanır.
    #[serde(default)]
    pub legacy_birth_gates: bool,
}

impl LawSwitches {
    /// Faz Z pilotu; klasik iş ve bot kimlikleri değişmez.
    pub fn craft_on() -> Self {
        Self {
            craft_specialization: true,
            craft_apprenticeship: true,
            craft_guilds: true,
            craft_price_review: true,
            ..Self::default()
        }
    }
    /// Faz M eşlenik tabanı; Faz 2 varsayılan olarak kapalıdır.
    pub fn power_off() -> Self {
        Self::default()
    }

    /// Faz 2 pilotu; normal kurumlar ve açık oy.
    pub fn power_on() -> Self {
        Self {
            power_status: true,
            power_extortion: true,
            power_patronage: true,
            power_feuds: true,
            power_family_reputation: true,
            power_violence_guardrail: true,
            ..Self::default()
        }
    }

    /// Faz 2 güç yasaları açık + bekçisiz zayıf kurum kolu.
    pub fn power_weak_institutions() -> Self {
        Self {
            guards_enabled: false,
            ..Self::power_on()
        }
    }

    /// Faz 3 (Kültür) pilotu: dört kültür yasası açık, diğerleri varsayılan.
    pub fn culture_on() -> Self {
        Self {
            culture_learning: true,
            culture_norms: true,
            culture_networks: true,
            culture_rituals: true,
            ..Self::default()
        }
    }

    /// "Tam kasaba": izleyici ve kb-run'ın varsayılanı (güç + zanaat + kültür
    /// yasaları açık). Deneylerin karşılaştırma tabanı `default()` olarak kalır.
    pub fn town() -> Self {
        Self::power_craft_culture_on()
    }

    /// Faz 3 ölçüm kolu (ii): güç + zanaat + kültür açık, normal kurumlar.
    pub fn power_craft_culture_on() -> Self {
        Self {
            craft_specialization: true,
            craft_apprenticeship: true,
            craft_guilds: true,
            craft_price_review: true,
            power_status: true,
            power_extortion: true,
            power_patronage: true,
            power_feuds: true,
            power_family_reputation: true,
            power_violence_guardrail: true,
            culture_learning: true,
            culture_norms: true,
            culture_networks: true,
            culture_rituals: true,
            ..Self::default()
        }
    }

    /// Faz 3 ölçüm kolu (iii): (ii) + bekçisiz zayıf kurum rejimi.
    pub fn power_craft_culture_weak_institutions() -> Self {
        Self {
            guards_enabled: false,
            ..Self::power_craft_culture_on()
        }
    }
}

impl Default for LawSwitches {
    fn default() -> Self {
        Self {
            cheating: true,
            theft: true,
            loans: true,
            gifts: true,
            gossip: true,
            estrangement: true,
            fights: true,
            jealousy: true,
            courtship: true,
            politics: true,
            disease: true,
            personality_drift: true,
            shame_guilt: true,
            knowledge: true,
            caravan: true,
            festivals: true,
            family_residence: true,
            causal_trace: true,
            master_selection: MasterSelectionRule::Prestige,
            property_privatization: true,
            property_favoritism: true,
            property_clerk_audit: true,
            property_mortgage: true,
            property_eviction: true,
            property_shacks: true,
            inheritance_norm: InheritanceNorm::Equal,
            power_status: false,
            power_extortion: false,
            power_patronage: false,
            power_feuds: false,
            power_family_reputation: false,
            power_violence_guardrail: false,
            secret_ballot: false,
            guards_enabled: true,
            craft_specialization: false,
            craft_apprenticeship: false,
            craft_guilds: false,
            craft_price_review: false,
            culture_learning: false,
            culture_norms: false,
            culture_networks: false,
            culture_rituals: false,
            legacy_mortality_curve: false,
            legacy_birth_gates: false,
        }
    }
}

//! Kasaba Arenası çekirdeği: belirlenimci kasaba simülasyonu.
pub mod admin;
pub mod bot;
mod chronicle;
pub mod construction;
pub mod ecology;
pub mod economy;
pub mod map;
pub mod path;
pub mod person;
pub mod player;
pub mod power;
pub mod property;
pub mod rng;
mod serde_seq;
pub mod sim;
pub mod story;
pub mod types;
pub use bot::{
    BotCtx, DecisionKind, HomeCounters, HomeSummary, HouseMem, HouseholdBot, OrdinaryBot, SelfMem,
    SharedBot, TownPublic, WbIo, WbOut, DEFER, FUEL_PER_DECISION, HOUSE_MEM, MAX_BOT_BYTES,
    MAX_BOT_PAGES, MAX_CANDIDATES, MAX_PARAMS, MAX_SELLERS, MAX_TRUST, SELF_MEM,
};
pub use admin::{AdminCommand, AdminMember, WeatherOverride};
pub use chronicle::{ChronicleEntry, ChronicleEvent, EventKind};
pub use construction::{BuilderTrade, ConstructionSite, ConstructionTarget, Sponsor};
pub use person::{Genome, Needs, Personality, Profession, PROFESSION_COUNT};
pub use power::{
    ExtortionComplaint, ExtortionTension, FeudCase, FeudStatus, FightContext, LineageRecord,
    PatronageCase, PowerMetrics, PowerState, PowerStats, PrestigeDomain, ProtectionRecord,
};
pub use property::{
    AuditCase, ContractKind, LeaseContract, LienStatus, ListingKind, MarketListing, MortgageLien,
    Plot, PropertyMetrics, PropertyRegistry, PropertyStats, Residence, ShackRecord, ShackStatus,
    TenureGrant, TenurePurpose,
};
pub use player::{
    DonateStance, GiftStance, GossipStance, InteractKind, LoanOfferStance, LoanRepayStance,
    ManualGoal, PlayerCommand, PlayerGoal, PlayerHudInfo, PlayerInputEvent, PlayerInputKind,
    PlayerLoan, PlayerNotice, PlayerPrompt, PlayerStances, PlayerState, PromptKind, PromptOption,
    SellStance, TheftStance,
};
pub use sim::{
    plasticity, Behavior, BehaviorMix, CausalFactor, CausalKind, CraftId, CraftMetrics, CultureMetrics,
    DebtDetail, DecisionTrace, DemographicMetrics, DemographyProcess, FamilyLedger, FamilyLink,
    WealthSplit,
    InequalityAudit, InheritanceNorm, LawSwitches, LedgerEvent, LivestockStats, MasterSelectionRule,
    PersonDetail, PersonLawSnapshot, PersonalityShock, PlaceInfo, Sim, Stats, TownStats, TrustDetail, WhyLine,
    SIM_FORMAT_VERSION,
};
pub use types::*;

/// Gösterim birimi: 1 akçe kaç kuruştur. Hesap kuruşla (tam sayı) yapılır; fiyatlar içeride
/// 100 kuruşluk eski birimle tutulur, ekranda `PRICE_TO_AKCE` ile çarpılır.
pub const KURUS_PER_AKCE: u64 = 10;
/// İçerideki fiyat biriminden (100 kuruş) gösterilen akçeye çarpan.
pub const PRICE_TO_AKCE: f32 = 100.0 / KURUS_PER_AKCE as f32;

/// İşaretsiz kuruş tutarını gösterim birimi olan akçeye çevirir.
pub fn kurus_to_akce(kurus: u64) -> f64 {
    kurus as f64 / KURUS_PER_AKCE as f64
}

/// İşaretli kuruş farkını (ör. dış ticaret dengesi) akçeye çevirir.
pub fn kurus_signed_to_akce(kurus: i64) -> f64 {
    kurus as f64 / KURUS_PER_AKCE as f64
}
//! Oyuncu Modu (Karakter Sahiplenme):
//! - Tek bir kasabalıyı sahiplenme, bırakma ve ölüm/ayrılışta halefiyet (eş/çocuk önerisi)
//! - İki katmanlı karar sistemi:
//!   (a) Kalıcı tutumlar (`PlayerStances`): tartı, borç, yardım, hırsızlık, dedikodu, bağış
//!   (b) Önemli anlarda duraklatan karar penceresi (`PlayerPrompt`): sabah iş planı, seçim
//!       adaylığı ve oyu, evlilik teklifi, büyük borç, isteğe bağlı pazar satışı ve halefiyet
//! - Tıklanan yere A* ile yürüme + WASD adım adım hareket + mekân eylemleri
//! - Başka kasabalılarla 6 doğrudan etkileşim (Konuş, Hediye ver, Borç iste, Dedikodu yap,
//!   Flört et, Barışmayı dene) — mevcut kişilik/güven/durum yasalarıyla, para korunumlu
//! - Tam belirlenimci girdi günlüğü (`PlayerInputLog`): checkpoint'e girer, aynı günlükle
//!   tekrar oynatma bit bit aynı sonucu verir.

use crate::{
    bot::{
        DecisionKind, WbIo, DEFER, JOB_BAKE, JOB_FARM, JOB_FISH, JOB_MILL, JOB_QUARRY, JOB_REST,
        JOB_SMITH, JOB_WOOD,
    },
    economy::Good,
    map::Tile,
    person::{Interaction, Job, Person},
    sim::Sim,
    Activity, Bubble, BuildingKind, Dir, Ground, Sex, DAYS_PER_YEAR, TICKS_PER_DAY,
};
use serde::{Deserialize, Serialize};
use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
};

// ---------------------------------------------------------------------------
// Scoped thread-local köprü: BotCtx imzasını değiştirmeden güvenli consult() erişimi
// ---------------------------------------------------------------------------

#[derive(Clone)]
struct ConsultSnapshot {
    person_id: u32,
    stances: PlayerStances,
    answered: Vec<((u32, u32), (i32, i32))>,
}

thread_local! {
    static CONSULT_SCOPE: RefCell<Option<ConsultSnapshot>> = const { RefCell::new(None) };
}

pub(crate) struct PlayerConsultGuard {
    prev: Option<ConsultSnapshot>,
}

impl Drop for PlayerConsultGuard {
    fn drop(&mut self) {
        let prev = self.prev.take();
        CONSULT_SCOPE.with(|slot| {
            *slot.borrow_mut() = prev;
        });
    }
}

/// `bot::consult()` içindeki tek kanca: bu kişi aktif oyuncu karakteri mi?
pub(crate) fn is_active_player(person_id: u32) -> bool {
    CONSULT_SCOPE.with(|slot| {
        slot.borrow()
            .as_ref()
            .is_some_and(|s| s.person_id == person_id)
    })
}

/// `bot::consult()` içindeki karar çözücü: önce bekleyen/cevaplanmış soru, sonra kalıcı tutum.
/// Hane botu ve terbiye ağırlığı sahiplenilen kişi için devre dışıdır.
pub(crate) fn decide_for_player(io: &WbIo) -> Option<(i32, i32)> {
    CONSULT_SCOPE.with(|slot| {
        let borrow = slot.borrow();
        let scope = borrow.as_ref()?;
        resolve_consult_from_parts(scope.stances, &scope.answered, io)
    })
}

// ---------------------------------------------------------------------------
// Katman (a): Kalıcı tutumlar
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum SellStance {
    AlwaysHonest,
    #[default]
    Auto,
    ShortWeight,
}

impl SellStance {
    pub const ALL: [Self; 3] = [Self::AlwaysHonest, Self::Auto, Self::ShortWeight];
    pub fn label(self) -> &'static str {
        match self {
            Self::AlwaysHonest => "Her zaman dürüst",
            Self::Auto => "Kendi karakteri",
            Self::ShortWeight => "Eksik tart",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::AlwaysHonest => "Güven ve itibar korunur; hile riski sıfır.",
            Self::Auto => "Kişilik, açlık ve alıcı güvenine göre karar verir.",
            Self::ShortWeight => "+8 akçe civarı ek kazanç; yakalanma riski orta.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::AlwaysHonest => Self::Auto,
            Self::Auto => Self::ShortWeight,
            Self::ShortWeight => Self::AlwaysHonest,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum LoanOfferStance {
    Never,
    #[default]
    Auto,
    FairRate,
    HighRate,
}

impl LoanOfferStance {
    pub const ALL: [Self; 4] = [Self::Never, Self::Auto, Self::FairRate, Self::HighRate];
    pub fn label(self) -> &'static str {
        match self {
            Self::Never => "Asla verme",
            Self::Auto => "Kendi karakteri",
            Self::FairRate => "Makul faiz (%6)",
            Self::HighRate => "Yüksek faiz (%14)",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::Never => "Borç isteyenleri geri çevirir.",
            Self::Auto => "Güvene ve keseye göre kendi karar verir.",
            Self::FairRate => "Düşük faizle verir; güven ve dostluk artar.",
            Self::HighRate => "Yüksek getiri ister; temerrüt riski artar.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::Never => Self::Auto,
            Self::Auto => Self::FairRate,
            Self::FairRate => Self::HighRate,
            Self::HighRate => Self::Never,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum LoanRepayStance {
    AlwaysPay,
    #[default]
    Auto,
    DefaultLoan,
}

impl LoanRepayStance {
    pub const ALL: [Self; 3] = [Self::AlwaysPay, Self::Auto, Self::DefaultLoan];
    pub fn label(self) -> &'static str {
        match self {
            Self::AlwaysPay => "Her zaman öde",
            Self::Auto => "Kendi karakteri",
            Self::DefaultLoan => "Ödemeden kaç",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::AlwaysPay => "Gücü yetiyorsa vadesinde eksiksiz öder.",
            Self::Auto => "Dürüstlük ve açlık durumuna göre karar verir.",
            Self::DefaultLoan => "Parayı elde tutar; güven çöker, hapis riski doğar.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::AlwaysPay => Self::Auto,
            Self::Auto => Self::DefaultLoan,
            Self::DefaultLoan => Self::AlwaysPay,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum GiftStance {
    Never,
    #[default]
    Auto,
    Modest,
    Generous,
}

impl GiftStance {
    pub const ALL: [Self; 4] = [Self::Never, Self::Auto, Self::Modest, Self::Generous];
    pub fn label(self) -> &'static str {
        match self {
            Self::Never => "Verme",
            Self::Auto => "Kendi karakteri",
            Self::Modest => "Ölçülü yardım",
            Self::Generous => "Cömert yardım",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::Never => "Gıda yardım taleplerini reddeder.",
            Self::Auto => "Cömertlik ve komşuluk bağına göre karar verir.",
            Self::Modest => "İhtiyacın yaklaşık yarısını paylaşır.",
            Self::Generous => "Stok elverdiğince tam destek verir; itibar artar.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::Never => Self::Auto,
            Self::Auto => Self::Modest,
            Self::Modest => Self::Generous,
            Self::Generous => Self::Never,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum TheftStance {
    #[default]
    Never,
    IfHungry,
    Auto,
}

impl TheftStance {
    pub const ALL: [Self; 3] = [Self::Never, Self::IfHungry, Self::Auto];
    pub fn label(self) -> &'static str {
        match self {
            Self::Never => "Asla çalma",
            Self::IfHungry => "Yalnız açsam",
            Self::Auto => "Kendi karakteri",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::Never => "Gece hırsızlığına kesinlikle kalkışmaz.",
            Self::IfHungry => "Açlık %55'i aşarsa gece depoya sızmayı dener.",
            Self::Auto => "Risk, dürüstlük ve açlığa göre karar verir.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::Never => Self::IfHungry,
            Self::IfHungry => Self::Auto,
            Self::Auto => Self::Never,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum GossipStance {
    Silent,
    Truth,
    #[default]
    Auto,
    Lie,
}

impl GossipStance {
    pub const ALL: [Self; 4] = [Self::Silent, Self::Truth, Self::Auto, Self::Lie];
    pub fn label(self) -> &'static str {
        match self {
            Self::Silent => "Sus",
            Self::Truth => "Doğruyu anlat",
            Self::Auto => "Kendi karakteri",
            Self::Lie => "Yalan / iftira",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::Silent => "Başkaları hakkında dedikodu taşımaz.",
            Self::Truth => "Yalnızca gördüğü gerçek olayları paylaşır.",
            Self::Auto => "Kin ve dürüstlük eğilimine göre davranır.",
            Self::Lie => "Tersini anlatır; yakalanırsa güveni çöker!",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::Silent => Self::Truth,
            Self::Truth => Self::Auto,
            Self::Auto => Self::Lie,
            Self::Lie => Self::Silent,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum DonateStance {
    None,
    #[default]
    Auto,
    Small,
    Medium,
    Generous,
}

impl DonateStance {
    pub const ALL: [Self; 5] = [
        Self::None,
        Self::Auto,
        Self::Small,
        Self::Medium,
        Self::Generous,
    ];
    pub fn label(self) -> &'static str {
        match self {
            Self::None => "Bağış yapma (0)",
            Self::Auto => "Kendi karakteri",
            Self::Small => "Az (20 akçe)",
            Self::Medium => "Orta (50 akçe)",
            Self::Generous => "Cömert (120 akçe)",
        }
    }
    pub fn short_desc(self) -> &'static str {
        match self {
            Self::None => "Kamu kasasına gönüllü bağış yapmaz.",
            Self::Auto => "Cömertlik ve muhtara güvene göre verir.",
            Self::Small => "Yıllık 20 akçe bağış; saygınlık hafif artar.",
            Self::Medium => "Yıllık 50 akçe bağış; kamu projelerini hızlandırır.",
            Self::Generous => "Yıllık 120 akçe bağış; yüksek saygınlık ve anlam.",
        }
    }
    pub fn next(self) -> Self {
        match self {
            Self::None => Self::Auto,
            Self::Auto => Self::Small,
            Self::Small => Self::Medium,
            Self::Medium => Self::Generous,
            Self::Generous => Self::None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerStances {
    pub sell: SellStance,
    pub loan_offer: LoanOfferStance,
    pub loan_repay: LoanRepayStance,
    pub gift: GiftStance,
    pub theft: TheftStance,
    pub gossip: GossipStance,
    pub donate: DonateStance,
    /// Önemli anlarda duraklatan soru penceresi anahtarları:
    pub ask_morning: bool,
    pub ask_election: bool,
    pub ask_marriage: bool,
    pub ask_large_loan: bool,
    pub ask_sell: bool,
}

impl Default for PlayerStances {
    fn default() -> Self {
        Self {
            sell: SellStance::Auto,
            loan_offer: LoanOfferStance::Auto,
            loan_repay: LoanRepayStance::Auto,
            gift: GiftStance::Auto,
            theft: TheftStance::Never,
            gossip: GossipStance::Auto,
            donate: DonateStance::Auto,
            ask_morning: true,
            ask_election: true,
            ask_marriage: true,
            ask_large_loan: true,
            ask_sell: false,
        }
    }
}

// ---------------------------------------------------------------------------
// Katman (b): Önemli anlarda duraklatan soru penceresi
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum PromptKind {
    MorningPlan,
    ElectionCandidacy,
    ElectionVote,
    MarriageProposal,
    LargeLoanOffer,
    LargeLoanRepay,
    MarketSale,
    Succession,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PromptOption {
    pub label: String,
    pub detail: String,
    pub out_a: i32,
    pub out_b: i32,
    /// 0 = nötr, 1 = olumlu/güvenli, 2 = riskli/fırsatçı
    pub tone: u8,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerPrompt {
    pub tick: u64,
    pub person_id: u32,
    pub kind: PromptKind,
    pub decision_kind: u32,
    pub phase: u32,
    pub title: String,
    pub subtitle: String,
    pub options: Vec<PromptOption>,
    pub has_morning_flags: bool,
    pub default_market: bool,
    pub default_tavern: bool,
}

// ---------------------------------------------------------------------------
// Etkileşimler, hareket ve belirlenimci girdi günlüğü
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum InteractKind {
    Talk,
    Gift,
    RequestLoan,
    Gossip,
    Flirt,
    Reconcile,
}

impl InteractKind {
    pub const ALL: [Self; 6] = [
        Self::Talk,
        Self::Gift,
        Self::RequestLoan,
        Self::Gossip,
        Self::Flirt,
        Self::Reconcile,
    ];
    pub fn label(self) -> &'static str {
        match self {
            Self::Talk => "Konuş",
            Self::Gift => "Hediye ver (5 akçe)",
            Self::RequestLoan => "Borç iste",
            Self::Gossip => "Dedikodu yap",
            Self::Flirt => "Flört et",
            Self::Reconcile => "Barışmayı dene",
        }
    }
    pub fn hint(self) -> &'static str {
        match self {
            Self::Talk => "Sohbet et; uyuma ve güvene göre yakınlaş",
            Self::Gift => "Kesenden 5 akçe ver; güven ve bağ artar",
            Self::RequestLoan => "Güvene ve cömertliğine göre borç talep et",
            Self::Gossip => "Tanıdık biri hakkında haber paylaş",
            Self::Flirt => "Bekâr ve uygunsa yakınlaşma dene",
            Self::Reconcile => "Küs veya soğuksan buzları eritmeyi dene",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum PlayerInputKind {
    Possess {
        person_id: u32,
    },
    Release,
    SetStances(PlayerStances),
    Decision {
        person_id: u32,
        kind: u32,
        phase: u32,
        out_a: i32,
        out_b: i32,
    },
    WalkTo {
        tile: Tile,
    },
    StepDir {
        dir: Dir,
    },
    Interact {
        target_id: u32,
        action: InteractKind,
    },
    SuccessionPick {
        next_person: Option<u32>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerInputEvent {
    pub tick: u64,
    pub input: PlayerInputKind,
}

/// UI'dan (`&Sim` üzerinden) kuyruğa atılan komut.
#[derive(Clone, Debug)]
pub enum PlayerCommand {
    Input(PlayerInputKind),
    /// Ekran görüntüsü/önizleme için belirli bir soru penceresini deterministik tetiklemez;
    /// yalnız normal komutlar için kullanılır.
    ForcePromptForPreview(PromptKind),
}

/// Oyuncu etkileşiminden doğan para-korunumlu bireysel borç.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerLoan {
    pub borrower: u32,
    pub lender: u32,
    pub principal: u64,
    pub balance: u64,
    pub due_day: u64,
}

/// Oyuncunun tıkladığı hedefe yürüyüş takibi.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ManualGoal {
    pub tile: Tile,
    pub place: String,
    pub building: Option<BuildingKind>,
    pub started_tick: u64,
}

/// Yakınlaşma gerektiren etkileşim (hedef uzaktaysa önce yanına yürür).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PendingInteraction {
    pub target_id: u32,
    pub action: InteractKind,
    pub started_tick: u64,
}

/// Oyuncu HUD'u için son kısa geri bildirim bildirimi.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerNotice {
    pub tick: u64,
    pub text: String,
    /// 0 = nötr, 1 = olumlu, 2 = uyarı/olumsuz
    pub tone: u8,
}

/// Oyuncu günlüğü (isteğe bağlı hedefler).
#[derive(Clone, Debug, PartialEq)]
pub struct PlayerGoal {
    pub title: String,
    pub detail: String,
    pub progress: f32,
    pub done: bool,
}

/// UI tarafına tek seferde sunulan oyuncu özeti.
#[derive(Clone, Debug)]
pub struct PlayerHudInfo {
    pub person_id: u32,
    pub name: String,
    pub household_label: String,
    pub age_years: f32,
    pub coins_cents: u64,
    pub home_coins_cents: u64,
    pub home_food: f32,
    pub activity: Activity,
    pub job: Job,
    pub hunger: f32,
    pub energy: f32,
    pub health: f32,
    pub warmth: f32,
    pub social: f32,
    pub safety: f32,
    pub reputation: f32,
    pub trusted: Vec<(u32, String, f32)>,
    pub distrusted: Vec<(u32, String, f32)>,
    pub stances: PlayerStances,
    pub manual_goal: Option<ManualGoal>,
    pub goals: Vec<PlayerGoal>,
    pub notice: Option<PlayerNotice>,
    pub pending_prompt_title: Option<String>,
}

/// Son bilinen aile bilgisi (ölüm/göç hâlinde halefiyet önerisi için).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
struct LastKnownKin {
    id: u32,
    name: String,
    home: usize,
    spouse: Option<u32>,
    children: Vec<u32>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PlayerState {
    pub active_person: Option<u32>,
    pub stances: PlayerStances,
    pub pending_prompt: Option<PlayerPrompt>,
    /// `(tick, decision_kind, phase) -> (out_a, out_b)`
    #[serde(with = "crate::serde_seq")]
    pub answered: BTreeMap<(u64, u32, u32), (i32, i32)>,
    /// Belirlenimci tekrar oynatma günlüğü (checkpoint ile serileşir).
    pub input_log: Vec<PlayerInputEvent>,
    /// Tekrar oynatma kipi imleci (yalnız `player_load_replay` ile dolar).
    #[serde(default)]
    pub replay_queue: Vec<PlayerInputEvent>,
    #[serde(default)]
    pub replay_cursor: usize,
    #[serde(default)]
    pub replay_mode: bool,
    #[serde(default)]
    pub manual_goal: Option<ManualGoal>,
    #[serde(default)]
    pub pending_interaction: Option<PendingInteraction>,
    #[serde(default)]
    pub loans: Vec<PlayerLoan>,
    #[serde(default)]
    pub last_notice: Option<PlayerNotice>,
    #[serde(default)]
    last_kin: Option<LastKnownKin>,
    #[serde(default)]
    last_venue_tick: BTreeMap<u8, u64>,
    #[serde(default)]
    #[serde(with = "crate::serde_seq")]
    last_interact_tick: BTreeMap<(u32, u8), u64>,
    #[serde(default)]
    pub voted_elections: u32,
    #[serde(default)]
    pub survived_winter: bool,
    #[serde(default)]
    winter_starved: bool,
    #[serde(default)]
    last_season_seen: Option<u32>,
    /// UI'dan `&Sim` üzerinden iletilen bekleyen komutlar (serileşmez).
    #[serde(skip)]
    pub(crate) inbox: RefCell<Vec<PlayerCommand>>,
    #[serde(skip)]
    pub(crate) flush_only: Cell<bool>,
}

fn resolve_consult_from_parts(
    stances: PlayerStances,
    answered: &[((u32, u32), (i32, i32))],
    io: &WbIo,
) -> Option<(i32, i32)> {
    let phase = if io.kind == DecisionKind::Election as u32 {
        io.payload_u[7]
    } else {
        0
    };
    if let Some(&(_, (a, b))) = answered.iter().find(|&&(k, _)| k == (io.kind, phase)) {
        if a == DEFER {
            return None;
        }
        // Pusula sıra kaymasını önlemek için aday kimliği (`b = id + 1`) verilmişse final pusulada ID ile eşleştir.
        if io.kind == DecisionKind::Election as u32 && phase == 1 && b > 0 {
            let cand_n = (io.payload_u[6] as usize).min(crate::bot::MAX_CANDIDATES);
            let target_id = (b - 1) as u32;
            let pos = (0..cand_n).find(|&k| io.payload_u[k] == target_id)?;
            return Some((pos as i32, b));
        }
        return Some((a, b));
    }
    match io.kind {
        x if x == DecisionKind::Sell as u32 => match stances.sell {
            SellStance::AlwaysHonest => Some((0, 0)),
            SellStance::Auto => None,
            SellStance::ShortWeight => Some((1, 0)),
        },
        x if x == DecisionKind::LoanOffer as u32 => match stances.loan_offer {
            LoanOfferStance::Never => Some((0, 0)),
            LoanOfferStance::Auto => None,
            LoanOfferStance::FairRate => Some((1, 600)),
            LoanOfferStance::HighRate => Some((1, 1400)),
        },
        x if x == DecisionKind::LoanRepay as u32 => match stances.loan_repay {
            LoanRepayStance::AlwaysPay => Some((1, 0)),
            LoanRepayStance::Auto => None,
            LoanRepayStance::DefaultLoan => Some((0, 0)),
        },
        x if x == DecisionKind::Gift as u32 => match stances.gift {
            GiftStance::Never => Some((0, 0)),
            GiftStance::Auto => None,
            GiftStance::Modest => Some((1, ((io.payload_f[0] * 55.0).round() as i32).max(25))),
            GiftStance::Generous => {
                Some((1, ((io.payload_f[0] * 100.0).round() as i32).max(50)))
            }
        },
        x if x == DecisionKind::Theft as u32 => match stances.theft {
            TheftStance::Never => Some((0, 0)),
            TheftStance::IfHungry => {
                if io.payload_f[0] > 0.55 {
                    Some((1, 0))
                } else {
                    Some((0, 0))
                }
            }
            TheftStance::Auto => None,
        },
        x if x == DecisionKind::Gossip as u32 => match stances.gossip {
            GossipStance::Silent => Some((0, 0)),
            GossipStance::Truth => Some((1, 0)),
            GossipStance::Auto => None,
            GossipStance::Lie => Some((2, 0)),
        },
        x if x == DecisionKind::Donate as u32 => match stances.donate {
            DonateStance::None => Some((0, 0)),
            DonateStance::Auto => None,
            DonateStance::Small => Some((200, 0)),
            DonateStance::Medium => Some((500, 0)),
            DonateStance::Generous => Some((1200, 0)),
        },
        _ => None,
    }
}

fn player_hash_unit(seed: u64, tick: u64, actor: u32, target: u32, tag: u64) -> f32 {
    let mut h = seed
        .wrapping_add(tick.wrapping_mul(0x9E37_79B9_7F4A_7C15))
        .wrapping_add((actor as u64) << 32)
        .wrapping_add(target as u64)
        ^ tag.wrapping_mul(0xBF58_476D_1CE4_E5B9);
    h ^= h >> 29;
    h = h.wrapping_mul(0x94D0_49BB_1331_11EB);
    h ^= h >> 32;
    (h >> 40) as f32 / 16_777_216.0
}

fn building_label(kind: BuildingKind) -> &'static str {
    match kind {
        BuildingKind::House => "Ev",
        BuildingKind::Tavern => "Meyhane",
        BuildingKind::TownHall => "Belediye",
        BuildingKind::Market => "Pazar",
        BuildingKind::Well => "Kuyu",
        BuildingKind::Mill => "Değirmen",
        BuildingKind::Smithy => "Demirci",
        BuildingKind::Bakery => "Fırın",
        BuildingKind::Barn => "Ambar",
        BuildingKind::Temple => "Tapınak",
        BuildingKind::Graveyard => "Mezarlık",
        BuildingKind::Quarry => "Taş Ocağı",
        BuildingKind::Dock => "Rıhtım",
        BuildingKind::Jail => "Hapishane",
        BuildingKind::School => "Okul",
        BuildingKind::Infirmary => "Şifahane",
        BuildingKind::Guardhouse => "Bekçi Kulübesi",
        BuildingKind::PasturePen => "Ağıl",
        BuildingKind::Carpentry => "Marangozhane",
        BuildingKind::Pottery => "Çömlekhane",
        BuildingKind::Weaver => "Dokumahane",
        BuildingKind::CaravanPost => "Kervansaray",
        BuildingKind::Shack => "Baraka",
    }
}

// ---------------------------------------------------------------------------
// `impl Sim` — tüm oyuncu modu API'si ve adım kancaları
// ---------------------------------------------------------------------------

impl Sim {
    // --- Salt okunur sorgular ---

    pub fn player_active(&self) -> Option<u32> {
        self.player.active_person
    }

    pub fn player_stances(&self) -> PlayerStances {
        self.player.stances
    }

    pub fn player_prompt(&self) -> Option<&PlayerPrompt> {
        self.player.pending_prompt.as_ref()
    }

    pub fn player_is_waiting(&self) -> bool {
        self.player.pending_prompt.is_some()
    }

    pub fn player_input_log(&self) -> &[PlayerInputEvent] {
        &self.player.input_log
    }

    pub fn player_notice(&self) -> Option<&PlayerNotice> {
        self.player.last_notice.as_ref()
    }

    pub fn player_manual_goal(&self) -> Option<&ManualGoal> {
        self.player.manual_goal.as_ref()
    }

    pub fn player_hud_info(&self) -> Option<PlayerHudInfo> {
        let pid = self.player.active_person?;
        let idx = self.index(pid)?;
        let p = &self.people[idx];
        let h = &self.homes[p.home];
        let detail = self.person_detail(pid)?;
        let trusted: Vec<(u32, String, f32)> = detail
            .most_trusted
            .iter()
            .take(3)
            .map(|t| (t.id, t.name.clone(), t.value))
            .collect();
        let distrusted: Vec<(u32, String, f32)> = detail
            .least_trusted
            .iter()
            .filter(|t| t.value < -0.05)
            .take(2)
            .map(|t| (t.id, t.name.clone(), t.value))
            .collect();
        let goals = self.compute_player_goals(idx);
        Some(PlayerHudInfo {
            person_id: pid,
            name: p.name.clone(),
            household_label: self.household_name(p.home),
            age_years: p.age(),
            coins_cents: p.coins,
            home_coins_cents: h.coins,
            home_food: h.stock.food(),
            activity: p.activity,
            job: p.job,
            hunger: p.needs.hunger,
            energy: p.needs.energy,
            health: p.needs.health,
            warmth: p.needs.warmth,
            social: p.needs.social,
            safety: p.needs.safety,
            reputation: p.law.reputation(),
            trusted,
            distrusted,
            stances: self.player.stances,
            manual_goal: self.player.manual_goal.clone(),
            goals,
            notice: self
                .player
                .last_notice
                .as_ref()
                .filter(|n| self.tick.saturating_sub(n.tick) < 240)
                .cloned(),
            pending_prompt_title: self.player.pending_prompt.as_ref().map(|q| q.title.clone()),
        })
    }

    /// `&Sim` üzerinden komut kuyruğa ekler (`kb-view` / `Timeline` uyumluluğu).
    /// Ardından tek bir `Timeline::step()` çağrısı komutu tik ilerletmeden işler.
    pub fn player_enqueue(&self, cmd: PlayerCommand) {
        self.player.inbox.borrow_mut().push(cmd);
        self.player.flush_only.set(true);
    }

    // --- Doğrudan `&mut Sim` API (birim testleri ve başsız kullanım) ---

    pub fn player_possess(&mut self, person_id: u32) -> bool {
        if self.index(person_id).is_none() {
            return false;
        }
        self.record_and_apply_input(PlayerInputKind::Possess { person_id });
        true
    }

    pub fn player_release(&mut self) {
        if self.player.active_person.is_some() || self.player.pending_prompt.is_some() {
            self.record_and_apply_input(PlayerInputKind::Release);
        }
    }

    pub fn player_set_stances(&mut self, stances: PlayerStances) {
        self.record_and_apply_input(PlayerInputKind::SetStances(stances));
    }

    pub fn player_answer_prompt(&mut self, out_a: i32, out_b: i32) -> bool {
        let Some(prompt) = self.player.pending_prompt.clone() else {
            return false;
        };
        if prompt.kind == PromptKind::Succession {
            let next_person = (out_a >= 0).then_some(out_a as u32);
            self.record_and_apply_input(PlayerInputKind::SuccessionPick { next_person });
        } else {
            self.record_and_apply_input(PlayerInputKind::Decision {
                person_id: prompt.person_id,
                kind: prompt.decision_kind,
                phase: prompt.phase,
                out_a,
                out_b,
            });
        }
        true
    }

    pub fn player_walk_to(&mut self, x: u16, y: u16) -> bool {
        if x >= self.map.width || y >= self.map.height || self.player.active_person.is_none() {
            return false;
        }
        let tile = self.map.tile(x, y);
        self.record_and_apply_input(PlayerInputKind::WalkTo { tile });
        true
    }

    pub fn player_step_dir(&mut self, dir: Dir) -> bool {
        if self.player.active_person.is_none() {
            return false;
        }
        self.record_and_apply_input(PlayerInputKind::StepDir { dir });
        true
    }

    pub fn player_interact(&mut self, target_id: u32, action: InteractKind) -> bool {
        if self.player.active_person.is_none() || self.index(target_id).is_none() {
            return false;
        }
        self.record_and_apply_input(PlayerInputKind::Interact { target_id, action });
        true
    }

    /// Kaydedilmiş girdi günlüğünü belirlenimci tekrar oynatma kipinde yükler.
    pub fn player_load_replay(&mut self, log: Vec<PlayerInputEvent>) {
        self.player.replay_queue = log;
        self.player.replay_cursor = 0;
        self.player.replay_mode = true;
        self.player.pending_prompt = None;
    }

    /// Önizleme / ekran görüntüsü için mevcut durumdan örnek bir soru penceresi hazırlar.
    pub fn player_preview_prompt(&mut self, kind: PromptKind) {
        let Some(pid) = self.player.active_person else {
            return;
        };
        if let Some(prompt) = self.build_preview_prompt(pid, kind) {
            self.player.pending_prompt = Some(prompt);
        }
    }

    // --- `Sim::step` içinden çağrılan 3 ince kanca ---

    pub(crate) fn player_consult_scope(&self) -> PlayerConsultGuard {
        let prev = CONSULT_SCOPE.with(|slot| slot.borrow_mut().take());
        if let Some(person_id) = self.player.active_person {
            let answered: Vec<_> = self
                .player
                .answered
                .iter()
                .filter(|(&(t, _, _), _)| t == self.tick)
                .map(|(&(_, k, ph), &v)| ((k, ph), v))
                .collect();
            CONSULT_SCOPE.with(|slot| {
                *slot.borrow_mut() = Some(ConsultSnapshot {
                    person_id,
                    stances: self.player.stances,
                    answered,
                });
            });
        }
        PlayerConsultGuard { prev }
    }

    /// `Sim::step` başında çalışır. `true` dönerse bu çağrı tik ilerletmez
    /// (ya yalnız UI komutlarını işledi ya da bekleyen oyuncu sorusu cevap bekliyor).
    pub(crate) fn player_before_step(&mut self) -> bool {
        // 1. UI'dan kuyruğa alınmış komutları işle.
        let flushed = {
            let mut inbox = self.player.inbox.borrow_mut();
            std::mem::take(&mut *inbox)
        };
        let flush_only = self.player.flush_only.replace(false);
        if !flushed.is_empty() {
            for cmd in flushed {
                match cmd {
                    PlayerCommand::Input(input) => self.record_and_apply_input(input),
                    PlayerCommand::ForcePromptForPreview(kind) => self.player_preview_prompt(kind),
                }
            }
            if flush_only {
                return true;
            }
        }

        // 2. Tekrar oynatma kipinde bu tik için kaydedilmiş tüm girdileri sırayla uygula.
        if self.player.replay_mode {
            while self.player.replay_cursor < self.player.replay_queue.len()
                && self.player.replay_queue[self.player.replay_cursor].tick <= self.tick
            {
                let ev = self.player.replay_queue[self.player.replay_cursor].clone();
                self.player.replay_cursor += 1;
                self.player.input_log.push(ev.clone());
                self.apply_input_kind(ev.input);
            }
            if self.player.replay_cursor >= self.player.replay_queue.len() {
                // Günlük bitti: tekrar oynatma tamamlandı, duraklatma olmaz.
            }
            return false;
        }

        // 3. Bekleyen soru varsa oyuncu cevaplayana kadar tik ilerlemez.
        if self.player.pending_prompt.is_some() {
            return true;
        }

        // 4. Önemli karar anlarında (sabah planı, seçim, evlilik, büyük borç) soru penceresi aç.
        if let Some(pid) = self.player.active_person {
            self.snapshot_kin(pid);
            if let Some(prompt) = self.maybe_prepare_prompt(pid) {
                self.player.pending_prompt = Some(prompt);
                return true;
            }
        }

        // Eski tiklerin cevap önbelleğini temiz tut (bellek ve checkpoint şişmesin).
        let keep_since = self.tick.saturating_sub(2);
        self.player.answered.retain(|&(t, _, _), _| t >= keep_since);
        false
    }

    /// `Sim::step` sonunda çalışır: varış eylemleri, yaklaşan etkileşimler, bireysel borç vadesi,
    /// ölüm/ayrılış halefiyeti ve mevsimsel hedef takibi.
    pub(crate) fn player_after_step(&mut self) {
        let minute = (self.tick % u64::from(TICKS_PER_DAY)) as u32;

        // Oyuncu kaynaklı bireysel borçların günlük vadesini çöz (para korunumlu).
        if minute == 358 && !self.player.loans.is_empty() {
            self.settle_player_loans();
        }

        let Some(pid) = self.player.active_person else {
            return;
        };

        // Sahiplenilen kişi öldü veya kasabadan ayrıldı mı?
        let Some(idx) = self.index(pid) else {
            self.handle_possessed_loss(pid);
            return;
        };

        // Aile özetini güncel tut (halefiyet önerisi için).
        self.snapshot_kin(pid);

        // Kış hayatta kalma hedefi takibi.
        if self.player.last_season_seen != Some(self.season) {
            if self.player.last_season_seen == Some(3) && !self.player.winter_starved {
                self.player.survived_winter = true;
            }
            if self.season == 3 {
                self.player.winter_starved = false;
            }
            self.player.last_season_seen = Some(self.season);
        }
        if self.season == 3 {
            let home = self.people[idx].home;
            let starved = self
                .people
                .iter()
                .any(|p| p.home == home && p.needs.hunger > 0.70);
            if starved {
                self.player.winter_starved = true;
            }
        }

        // Yakınlaşma bekleyen etkileşim varsa tecrit/kaybolmada hemen iptal et; menzile girince uygula.
        if let Some(pend) = self.player.pending_interaction {
            if self.is_person_confined(pid) || self.is_person_confined(pend.target_id) {
                self.player.pending_interaction = None;
                self.set_notice("Tecrit nedeniyle etkileşim iptal edildi.".to_owned(), 2);
            } else if let Some(tidx) = self.index(pend.target_id) {
                let dist = self
                    .map
                    .manhattan(self.people[idx].tile, self.people[tidx].tile);
                if dist <= 5 {
                    self.player.pending_interaction = None;
                    self.execute_interaction(idx, tidx, pend.action);
                } else if self.tick.saturating_sub(pend.started_tick) > 120 {
                    self.player.pending_interaction = None;
                    self.set_notice("Hedefe yetişilemediği için etkileşim iptal edildi.".to_owned(), 0);
                }
            } else {
                self.player.pending_interaction = None;
            }
        }

        // Manuel yürüme hedefine vardıysa mekân eylemini uygula; tecritte iptal et.
        if let Some(goal) = self.player.manual_goal.clone() {
            if self.is_person_confined(pid) {
                self.player.manual_goal = None;
                self.people[idx].going = None;
                self.set_notice("Tecrit nedeniyle hedef iptal edildi.".to_owned(), 2);
            } else {
                let arrived =
                    self.people[idx].going.is_none() && self.map.manhattan(self.people[idx].tile, goal.tile) <= 1;
                let expired = self.tick.saturating_sub(goal.started_tick) > 240;
                if arrived {
                    self.apply_venue_arrival(idx, &goal);
                    self.player.manual_goal = None;
                } else if expired {
                    self.player.manual_goal = None;
                }
            }
        }
    }

    // --- İç yardımcılar ---

    fn record_and_apply_input(&mut self, input: PlayerInputKind) {
        self.player.input_log.push(PlayerInputEvent {
            tick: self.tick,
            input: input.clone(),
        });
        self.apply_input_kind(input);
    }

    fn apply_input_kind(&mut self, input: PlayerInputKind) {
        match input {
            PlayerInputKind::Possess { person_id } => {
                if let Some(idx) = self.index(person_id) {
                    self.player.active_person = Some(person_id);
                    self.player.pending_prompt = None;
                    self.player.manual_goal = None;
                    self.player.pending_interaction = None;
                    self.snapshot_kin(person_id);
                    let name = self.people[idx].name.clone();
                    self.set_notice(format!("{name} sahiplenildi."), 1);
                }
            }
            PlayerInputKind::Release => {
                let old_name = self
                    .player
                    .active_person
                    .and_then(|id| self.index(id))
                    .map(|i| self.people[i].name.clone());
                self.player.active_person = None;
                self.player.pending_prompt = None;
                self.player.manual_goal = None;
                self.player.pending_interaction = None;
                if let Some(name) = old_name {
                    self.set_notice(format!("{name} serbest bırakıldı; kendi karakterine döndü."), 0);
                }
            }
            PlayerInputKind::SetStances(stances) => {
                self.player.stances = stances;
            }
            PlayerInputKind::Decision {
                person_id: _,
                kind,
                phase,
                out_a,
                out_b,
            } => {
                self.player
                    .answered
                    .insert((self.tick, kind, phase), (out_a, out_b));
                if kind == DecisionKind::Election as u32 && phase == 1 && out_a != DEFER {
                    self.player.voted_elections = self.player.voted_elections.saturating_add(1);
                }
                self.player.pending_prompt = None;
            }
            PlayerInputKind::WalkTo { tile } => {
                if let Some(pid) = self.player.active_person {
                    if let Some(idx) = self.index(pid) {
                        self.start_player_walk(idx, tile);
                    }
                }
            }
            PlayerInputKind::StepDir { dir } => {
                if let Some(pid) = self.player.active_person {
                    if let Some(idx) = self.index(pid) {
                        self.start_player_step(idx, dir);
                    }
                }
            }
            PlayerInputKind::Interact { target_id, action } => {
                if let Some(pid) = self.player.active_person {
                    if let (Some(idx), Some(tidx)) = (self.index(pid), self.index(target_id)) {
                        self.start_or_run_interaction(idx, tidx, action);
                    }
                }
            }
            PlayerInputKind::SuccessionPick { next_person } => {
                self.player.pending_prompt = None;
                if let Some(nid) = next_person {
                    if let Some(idx) = self.index(nid) {
                        self.player.active_person = Some(nid);
                        self.snapshot_kin(nid);
                        let name = self.people[idx].name.clone();
                        self.set_notice(format!("Bayrağı {name} devraldı."), 1);
                    } else {
                        self.player.active_person = None;
                    }
                } else {
                    self.player.active_person = None;
                    self.set_notice("İzleyici moduna dönüldü.".to_owned(), 0);
                }
            }
        }
    }

    fn set_notice(&mut self, text: String, tone: u8) {
        self.player.last_notice = Some(PlayerNotice {
            tick: self.tick,
            text,
            tone,
        });
    }

    fn snapshot_kin(&mut self, pid: u32) {
        if let Some(idx) = self.index(pid) {
            let p = &self.people[idx];
            self.player.last_kin = Some(LastKnownKin {
                id: p.id,
                name: p.name.clone(),
                home: p.home,
                spouse: p.spouse,
                children: p.children.clone(),
            });
        }
    }

    fn is_person_confined(&self, pid: u32) -> bool {
        self.index(pid).is_some_and(|i| {
            let p = &self.people[i];
            p.law.jail_until > self.day || (self.laws.stats.quarantine && p.law.illness >= 2)
        })
    }

    fn handle_possessed_loss(&mut self, pid: u32) {
        self.player.active_person = None;
        self.player.manual_goal = None;
        self.player.pending_interaction = None;

        let kin = self.player.last_kin.clone().filter(|k| k.id == pid);
        let lost_name = kin
            .as_ref()
            .map(|k| k.name.clone())
            .unwrap_or_else(|| self.name(pid).to_owned());

        let burial = self.burials().iter().rev().find(|b| b.person == pid);
        let (title, subtitle) = if let Some(b) = burial {
            (
                format!("{lost_name} hayatını kaybetti"),
                format!(
                    "{}. gün: {} {} öldü. Aileden birini sahiplenerek hikâyeye devam edebilirsin.",
                    b.day + 1,
                    lost_name,
                    b.cause
                ),
            )
        } else {
            (
                format!("{lost_name} kasabadan ayrıldı"),
                format!(
                    "{lost_name} artık kasabada değil. Geride kalan bir yakınını sahiplenebilir veya izleyici moduna dönebilirsin."
                ),
            )
        };

        let mut options = Vec::new();
        let mut seen = Vec::new();
        if let Some(k) = &kin {
            if let Some(sp_id) = k.spouse {
                if let Some(si) = self.index(sp_id) {
                    let sp = &self.people[si];
                    seen.push(sp_id);
                    options.push(PromptOption {
                        label: format!("Eşini sahiplen: {}", sp.name),
                        detail: format!(
                            "Yaş {:.0} · {:.1} akçe · {}",
                            sp.age(),
                            sp.coins as f32 / kb_akce_div(),
                            self.household_name(sp.home)
                        ),
                        out_a: sp_id as i32,
                        out_b: 0,
                        tone: 1,
                    });
                }
            }
            for &cid in &k.children {
                if seen.contains(&cid) {
                    continue;
                }
                if let Some(ci) = self.index(cid) {
                    let ch = &self.people[ci];
                    seen.push(cid);
                    options.push(PromptOption {
                        label: format!("Çocuğunu sahiplen: {}", ch.name),
                        detail: format!(
                            "Yaş {:.0} · {:.1} akçe · {}",
                            ch.age(),
                            ch.coins as f32 / kb_akce_div(),
                            self.household_name(ch.home)
                        ),
                        out_a: cid as i32,
                        out_b: 0,
                        tone: 1,
                    });
                }
            }
            // Aynı haneden diğer yaşayan üyeler
            for p in &self.people {
                if p.home == k.home && !seen.contains(&p.id) && options.len() < 5 {
                    seen.push(p.id);
                    options.push(PromptOption {
                        label: format!("Hane üyesi: {}", p.name),
                        detail: format!("Yaş {:.0} · {:.1} akçe", p.age(), p.coins as f32 / kb_akce_div()),
                        out_a: p.id as i32,
                        out_b: 0,
                        tone: 0,
                    });
                }
            }
        }
        options.push(PromptOption {
            label: "İzleyici moduna dön".to_owned(),
            detail: "Kimseyi sahiplenmeden kasabayı dışarıdan izle.".to_owned(),
            out_a: -1,
            out_b: 0,
            tone: 0,
        });

        self.player.pending_prompt = Some(PlayerPrompt {
            tick: self.tick,
            person_id: pid,
            kind: PromptKind::Succession,
            decision_kind: u32::MAX,
            phase: 0,
            title,
            subtitle,
            options,
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        });
    }

    // --- Katman (b): Önemli karar anları algılayıcısı ---

    fn maybe_prepare_prompt(&self, pid: u32) -> Option<PlayerPrompt> {
        let idx = self.index(pid)?;
        let p = &self.people[idx];
        let minute = (self.tick % u64::from(TICKS_PER_DAY)) as u32;
        let confined = self.is_person_confined(pid);
        if confined {
            return None;
        }

        // 1. Sabah iş planı (dakika 360)
        if minute == 360
            && self.player.stances.ask_morning
            && p.age_days >= 14 * DAYS_PER_YEAR
            && p.going.is_none()
            && !self
                .player
                .answered
                .contains_key(&(self.tick, DecisionKind::Morning as u32, 0))
        {
            return Some(self.build_morning_prompt(idx));
        }

        // 2. Günün açılışı (dakika 359): vadesi gelen büyük borç ve yıllık muhtar seçimi
        if minute == 359 {
            // 2a. Vadesi gelen büyük borç
            if self.player.stances.ask_large_loan
                && !self
                    .player
                    .answered
                    .contains_key(&(self.tick, DecisionKind::LoanRepay as u32, 0))
            {
                if let Some(prompt) = self.build_loan_repay_prompt(idx) {
                    return Some(prompt);
                }
            }
            // 2b. Yıllık muhtarlık seçimi
            if self.day.is_multiple_of(u64::from(DAYS_PER_YEAR))
                && self.player.stances.ask_election
                && p.age() >= 18.0
            {
                if !self
                    .player
                    .answered
                    .contains_key(&(self.tick, DecisionKind::Election as u32, 0))
                {
                    if let Some(prompt) = self.build_election_candidacy_prompt(idx) {
                        return Some(prompt);
                    }
                }
                if !self
                    .player
                    .answered
                    .contains_key(&(self.tick, DecisionKind::Election as u32, 1))
                {
                    if let Some(prompt) = self.build_election_vote_prompt(idx) {
                        return Some(prompt);
                    }
                }
            }
        }

        // 2c. Protesto kaynaklı olağanüstü (erken) muhtarlık seçimi
        if self.snap_election_due_now()
            && self.player.stances.ask_election
            && p.age() >= 18.0
        {
            if !self
                .player
                .answered
                .contains_key(&(self.tick, DecisionKind::Election as u32, 0))
            {
                if let Some(prompt) = self.build_election_candidacy_prompt(idx) {
                    return Some(prompt);
                }
            }
            if !self
                .player
                .answered
                .contains_key(&(self.tick, DecisionKind::Election as u32, 1))
            {
                if let Some(prompt) = self.build_election_vote_prompt(idx) {
                    return Some(prompt);
                }
            }
        }

        // 3. Pazar saati (dakika 1110): büyük borç isteği ve isteğe bağlı pazar satışı tartı sorusu
        if minute == 1110 {
            if self.player.stances.ask_large_loan
                && !self
                    .player
                    .answered
                    .contains_key(&(self.tick, DecisionKind::LoanOffer as u32, 0))
            {
                if let Some(prompt) = self.build_loan_offer_prompt(idx) {
                    return Some(prompt);
                }
            }
            if self.player.stances.ask_sell
                && p.market
                && p.activity == Activity::Trading
                && !self
                    .player
                    .answered
                    .contains_key(&(self.tick, DecisionKind::Sell as u32, 0))
            {
                if let Some(prompt) = self.build_market_sale_prompt(idx) {
                    return Some(prompt);
                }
            }
        }

        // 4. Gece haftalık evlilik teklifi (dakika 1400, day % 7 == 0)
        if minute == 1400
            && self.day.is_multiple_of(7)
            && self.player.stances.ask_marriage
            && !self
                .player
                .answered
                .contains_key(&(self.tick, DecisionKind::Marriage as u32, 0))
        {
            if let Some(prompt) = self.build_marriage_prompt(idx) {
                return Some(prompt);
            }
        }

        None
    }

    fn build_morning_prompt(&self, idx: usize) -> PlayerPrompt {
        let p = &self.people[idx];
        let h = &self.homes[p.home];
        let has_field = h.field_id.is_some();
        let forest_pct = (self.economy.forest.level() * 100.0).round() as u32;
        let fish_pct = (self.economy.fish.level() * 100.0).round() as u32;
        let prices = self.economy.price;
        let seasons = ["İlkbahar", "Yaz", "Sonbahar", "Kış"];
        let season_name = seasons[self.season as usize];

        let mut options = Vec::new();
        if has_field {
            let field_note = match self.season {
                0 if h.crop <= 0.01 => format!("İlkbahar ekimi · tahıl {} akçe", crate::sim::tr_dec(f64::from(prices[0] * crate::PRICE_TO_AKCE), 1)),
                2 if h.crop > 0.01 => format!("Hasat zamanı! · tahıl {} akçe", crate::sim::tr_dec(f64::from(prices[0] * crate::PRICE_TO_AKCE), 1)),
                _ => format!("Tarla bakımı · ekin %{:.0}", h.crop * 100.0),
            };
            options.push(PromptOption {
                label: "Tarla".to_owned(),
                detail: field_note,
                out_a: JOB_FARM,
                out_b: 0,
                tone: if (self.season == 0 && h.crop <= 0.01) || (self.season == 2 && h.crop > 0.01)
                {
                    1
                } else {
                    0
                },
            });
        }
        options.push(PromptOption {
            label: "Orman (Odun)".to_owned(),
            detail: format!(
                "Orman %{forest_pct} · odun {} akçe · ambar {}",
                crate::sim::tr_dec(f64::from(prices[4] * crate::PRICE_TO_AKCE), 1),
                crate::sim::tr_dec(f64::from(h.stock[Good::Wood]), 1)
            ),
            out_a: JOB_WOOD,
            out_b: 0,
            tone: if self.season == 3 && h.stock[Good::Wood] < 3.0 {
                1
            } else {
                0
            },
        });
        options.push(PromptOption {
            label: "Balık".to_owned(),
            detail: format!(
                "Göl %{fish_pct} · balık {} akçe · açlığa hızlı çare",
                crate::sim::tr_dec(f64::from(prices[3] * crate::PRICE_TO_AKCE), 1)
            ),
            out_a: JOB_FISH,
            out_b: 0,
            tone: if p.needs.hunger > 0.40 { 1 } else { 0 },
        });
        options.push(PromptOption {
            label: "Taş Ocağı".to_owned(),
            detail: format!("Taş {} akçe · inşaat ve duvar girdisi", crate::sim::tr_dec(f64::from(prices[5] * crate::PRICE_TO_AKCE), 1)),
            out_a: JOB_QUARRY,
            out_b: 0,
            tone: 0,
        });
        options.push(PromptOption {
            label: "Değirmen / Fırın / Demirci".to_owned(),
            detail: format!(
                "Atölye: un {}, ekmek {}, alet {} akçe (en verimli atölye)",
                crate::sim::tr_dec(f64::from(prices[1] * crate::PRICE_TO_AKCE), 1),
                crate::sim::tr_dec(f64::from(prices[2] * crate::PRICE_TO_AKCE), 1),
                crate::sim::tr_dec(f64::from(prices[6] * crate::PRICE_TO_AKCE), 1)
            ),
            out_a: if h.stock[Good::Flour] >= 2.0 {
                JOB_BAKE
            } else if h.stock[Good::Grain] >= 3.0 {
                JOB_MILL
            } else {
                JOB_SMITH
            },
            out_b: 0,
            tone: 0,
        });
        options.push(PromptOption {
            label: "Dinlen".to_owned(),
            detail: format!(
                "Enerji %{:.0} · Sağlık %{:.0} · tükenmişliği azalt",
                p.needs.energy * 100.0,
                p.needs.health * 100.0
            ),
            out_a: JOB_REST,
            out_b: 0,
            tone: if p.needs.energy < 0.45 || p.needs.health < 0.60 {
                1
            } else {
                0
            },
        });
        options.push(PromptOption {
            label: "Kendi karakterine bırak".to_owned(),
            detail: "Bugün kendi alışkanlık ve ihtiyaçlarına göre seçsin.".to_owned(),
            out_a: DEFER,
            out_b: 0,
            tone: 0,
        });

        let default_market = h.stock.food() < h.members as f32 * 3.0 || p.coins > 1200;
        let default_tavern = p.needs.social < 0.62 || p.needs.fun < 0.50;

        PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::MorningPlan,
            decision_kind: DecisionKind::Morning as u32,
            phase: 0,
            title: format!("Sabah Planı — {}", p.name),
            subtitle: format!(
                "{season_name}, {}. gün · Tokluk %{:.0} · Enerji %{:.0} · Ambar gıda {:.1}",
                self.day + 1,
                (1.0 - p.needs.hunger) * 100.0,
                p.needs.energy * 100.0,
                h.stock.food()
            ),
            options,
            has_morning_flags: true,
            default_market,
            default_tavern,
        }
    }

    fn build_loan_repay_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let p = &self.people[idx];
        let detail = self.person_detail(p.id)?;
        let debt = detail.debts.iter().find(|d| {
            d.borrower_id
                .map_or_else(|| d.borrower == p.name, |bid| bid == p.id)
                && d.due_day <= self.day
                && d.balance_cents >= 250
        })?;
        let bal_akce = debt.balance_cents as f64 / f64::from(kb_akce_div());
        let own_akce = p.coins as f64 / f64::from(kb_akce_div());
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::LargeLoanRepay,
            decision_kind: DecisionKind::LoanRepay as u32,
            phase: 0,
            title: "Borç Vadesi Geldi".to_owned(),
            subtitle: format!(
                "Alacaklı: {} · Bakiye: {} akçe · Kesen: {} akçe",
                debt.lender,
                crate::sim::tr_dec(bal_akce as f64, 2),
                crate::sim::tr_dec(own_akce as f64, 2)
            ),
            options: vec![
                PromptOption {
                    label: format!("Borcu öde ({} akçe)", crate::sim::tr_dec(bal_akce as f64, 2)),
                    detail: "Güven +%20 artar, saygınlık kazanırsın.".to_owned(),
                    out_a: 1,
                    out_b: 0,
                    tone: 1,
                },
                PromptOption {
                    label: "Ödemeden kaç (temerrüt)".to_owned(),
                    detail: "Paran cebinde kalır; güven çöker, şikâyet ve hapis riski yüksek!"
                        .to_owned(),
                    out_a: 0,
                    out_b: 0,
                    tone: 2,
                },
                PromptOption {
                    label: "Kendi karakterine bırak".to_owned(),
                    detail: "Dürüstlüğüne ve kesesine göre karar versin.".to_owned(),
                    out_a: DEFER,
                    out_b: 0,
                    tone: 0,
                },
            ],
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn build_loan_offer_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let p = &self.people[idx];
        if p.coins < 800 || p.needs.hunger > 0.35 {
            return None;
        }
        // Temsilciler arasında borç arayan hane var mı bak (salt okunur).
        let reps = self.representatives(true);
        let borrower_idx = reps.iter().flatten().copied().find(|&b| {
            let q = &self.people[b];
            let bh = &self.homes[q.home];
            b != idx
                && q.home != p.home
                && (bh.coins < 260 * bh.members as u64
                    || bh.stock.food() < bh.members as f32 * 1.4)
                && p.attitude(q.id) > -0.25
        })?;
        let borrower = &self.people[borrower_idx];
        let trust_pct = (p.attitude(borrower.id) * 100.0).round() as i32;
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::LargeLoanOffer,
            decision_kind: DecisionKind::LoanOffer as u32,
            phase: 0,
            title: "Büyük Borç İsteği".to_owned(),
            subtitle: format!(
                "{} hanesi borç istiyor · Güven: {trust_pct:+}% · Kesen: {} akçe",
                borrower.name,
                crate::sim::akce(p.coins)
            ),
            options: vec![
                PromptOption {
                    label: "Makul faizle ver (%6)".to_owned(),
                    detail: "İlişkiyi güçlendirir; vade 18 gün, geri ödeme olasılığı yüksek."
                        .to_owned(),
                    out_a: 1,
                    out_b: 600,
                    tone: 1,
                },
                PromptOption {
                    label: "Yüksek faizle ver (%14)".to_owned(),
                    detail: "Daha çok akçe getirir; temerrüt ve kırgınlık riski orta.".to_owned(),
                    out_a: 1,
                    out_b: 1400,
                    tone: 2,
                },
                PromptOption {
                    label: "Borç verme".to_owned(),
                    detail: "Kesen güvende kalır; fırsat kaçar.".to_owned(),
                    out_a: 0,
                    out_b: 0,
                    tone: 0,
                },
                PromptOption {
                    label: "Kendi karakterine bırak".to_owned(),
                    detail: "Kendi cömertlik ve risk ölçüsüne göre karar versin.".to_owned(),
                    out_a: DEFER,
                    out_b: 0,
                    tone: 0,
                },
            ],
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn build_market_sale_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let p = &self.people[idx];
        let h = &self.homes[p.home];
        if h.stock.food() < 1.2 {
            return None;
        }
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::MarketSale,
            decision_kind: DecisionKind::Sell as u32,
            phase: 0,
            title: "Pazar Tezgâhı — Tartı Kararı".to_owned(),
            subtitle: format!(
                "{} gıda satışı yapıyor · İtibar: {:+.2} · Kese: {} akçe",
                p.name,
                p.law.reputation(),
                crate::sim::akce(p.coins)
            ),
            options: vec![
                PromptOption {
                    label: "Dürüst tart".to_owned(),
                    detail: "Tam ağırlık: müşteri güveni ve itibar korunur.".to_owned(),
                    out_a: 0,
                    out_b: 0,
                    tone: 1,
                },
                PromptOption {
                    label: "Eksik tart".to_owned(),
                    detail: "+8 akçe civarı ek kazanç; yakalanma riski orta, güven kaybı yüksek."
                        .to_owned(),
                    out_a: 1,
                    out_b: 0,
                    tone: 2,
                },
                PromptOption {
                    label: "Kendi karakterine bırak".to_owned(),
                    detail: "Dürüstlük ve açlık durumuna göre karar versin.".to_owned(),
                    out_a: DEFER,
                    out_b: 0,
                    tone: 0,
                },
            ],
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn election_shortlist(&self) -> Vec<(usize, f32, f32, f32)> {
        let reserve = (self.treasury + self.laws.stats.treasury_cents) as f32;
        let tax_pressure =
            ((reserve / (450. * self.people.len().max(1) as f32) - 1.) * 0.035).clamp(0., 0.065);
        let eligible: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.age() >= 18.0 && !self.is_person_confined(p.id))
            .map(|(i, _)| i)
            .collect();
        if eligible.is_empty() {
            return Vec::new();
        }
        let prev_mayor = self.laws.stats.mayor_id;
        let mut raw: Vec<(usize, f32, f32, f32, f32)> = eligible
            .iter()
            .copied()
            .filter_map(|i| {
                let p = &self.people[i];
                if p.age() < 24.0 || p.needs.hunger > 0.45 || p.law.reputation() < -0.25 {
                    return None;
                }
                let wealth = (p.coins as f32 / 10000.).min(1.6);
                let incumbent = if prev_mayor == Some(p.id) && p.law.reputation() >= -0.05 {
                    0.05
                } else {
                    0.0
                };
                let supporters = eligible
                    .iter()
                    .filter(|&&v| v != i && self.people[v].attitude(p.id) > 0.18)
                    .count() as f32
                    / eligible.len().max(1) as f32;
                let drive = 0.28 * p.personality.ambition
                    + 0.20 * p.personality.sociability
                    + 0.14 * p.personality.risk
                    + 0.12 * p.personality.ambition * (1. - p.needs.status)
                    + 0.16 * wealth
                    + 0.24 * p.law.reputation().max(-0.2)
                    + 0.30 * supporters
                    + incumbent;
                let tax = (0.012 + p.personality.generosity * 0.061 - tax_pressure).max(0.);
                let pen = 0.16 + 0.74 * p.personality.grudges;
                let cons = 0.16
                    + 0.36 * p.personality.patience
                    + 0.22 * p.personality.generosity
                    + 0.10 * p.personality.devotion;
                Some((i, tax, pen, cons, drive))
            })
            .collect();
        raw.sort_by(|a, b| {
            b.4.total_cmp(&a.4)
                .then(self.people[a.0].id.cmp(&self.people[b.0].id))
        });
        let mut shortlist: Vec<_> = raw
            .iter()
            .copied()
            .filter(|&(_, _, _, _, drive)| drive > 0.56)
            .take(6)
            .collect();
        if shortlist.len() < 3 {
            shortlist = raw.into_iter().take(3).collect();
        }
        shortlist
            .into_iter()
            .map(|(i, tax, pen, cons, _)| (i, tax, pen, cons))
            .collect()
    }

    fn build_election_candidacy_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let shortlist = self.election_shortlist();
        let &(_, tax, pen, cons) = shortlist.iter().find(|&&(i, _, _, _)| i == idx)?;
        let p = &self.people[idx];
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::ElectionCandidacy,
            decision_kind: DecisionKind::Election as u32,
            phase: 0,
            title: "Muhtarlık Seçimi — Adaylık".to_owned(),
            subtitle: format!(
                "Yıl {} seçimi! {} ön aday listesinde · İtibar: {:+.2}",
                self.day / u64::from(DAYS_PER_YEAR) + 1,
                p.name,
                p.law.reputation()
            ),
            options: vec![
                PromptOption {
                    label: "Muhtar adayı ol".to_owned(),
                    detail: format!(
                        "Vaadin: {}.",
                        crate::sim::laws::civic::platform_words(tax, pen, cons)
                    ),
                    out_a: 1,
                    out_b: 0,
                    tone: 1,
                },
                PromptOption {
                    label: "Adaylıktan çekil".to_owned(),
                    detail: "Bu yıl aday olma; yalnız oy kullanarak seçime katıl.".to_owned(),
                    out_a: 0,
                    out_b: 0,
                    tone: 0,
                },
            ],
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn build_election_vote_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let mut shortlist = self.election_shortlist();
        // Eğer oyuncu adaylıktan çekildiyse kendi adını pusuladan düş.
        if let Some(&(0, _)) =
            self.player
                .answered
                .get(&(self.tick, DecisionKind::Election as u32, 0))
        {
            shortlist.retain(|&(i, _, _, _)| i != idx);
        }
        if shortlist.is_empty() {
            return None;
        }
        let p = &self.people[idx];
        let mut options: Vec<PromptOption> = shortlist
            .iter()
            .take(4)
            .enumerate()
            .map(|(k, &(ci, tax, pen, cons))| {
                let c = &self.people[ci];
                let trust_s = if ci == idx {
                    "Kendi adaylığın".to_owned()
                } else {
                    format!("Güven {:+}%", (p.attitude(c.id) * 100.0).round() as i32)
                };
                PromptOption {
                    label: format!("{} ({})", c.name, self.household_name(c.home)),
                    detail: format!(
                        "Vergi %{:.0} · Ceza {:.2} · Koruma {:.2} · {trust_s}",
                        tax * 100.0,
                        pen,
                        cons
                    ),
                    out_a: k as i32,
                    out_b: (c.id + 1) as i32,
                    tone: if ci == idx || p.attitude(c.id) > 0.25 {
                        1
                    } else {
                        0
                    },
                }
            })
            .collect();
        options.push(PromptOption {
            label: "Kendi karakterine bırak".to_owned(),
            detail: "Yakın dostların ve kendi görüşünle oy ver.".to_owned(),
            out_a: DEFER,
            out_b: 0,
            tone: 0,
        });
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::ElectionVote,
            decision_kind: DecisionKind::Election as u32,
            phase: 1,
            title: "Muhtarlık Seçimi — Oy Pusulası".to_owned(),
            subtitle: format!(
                "Yıl {} muhtarını seç! Mevcut vergi %{:.0}.",
                self.day / u64::from(DAYS_PER_YEAR) + 1,
                self.laws.stats.tax_rate * 100.0
            ),
            options,
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn build_marriage_prompt(&self, idx: usize) -> Option<PlayerPrompt> {
        let p = &self.people[idx];
        if p.spouse.is_some()
            || p.age() < 18.0
            || p.needs.health <= 0.68
            || p.needs.hunger >= 0.45
        {
            return None;
        }
        let target_sex = match p.sex {
            Sex::Male => Sex::Female,
            Sex::Female => Sex::Male,
        };
        // `marriages()` ile aynı uygun talip kontrolü (salt okunur).
        let suitor = self.people.iter().find(|q| {
            if q.sex != target_sex
                || q.spouse.is_some()
                || q.age() < 18.0
                || q.needs.health <= 0.68
                || q.needs.hunger >= 0.45
                || q.home == p.home
                || (q.age() - p.age()).abs() > 17.0
                || q.law.is_estranged(p.id)
                || self.close_kin(p, q)
                || self.is_person_confined(q.id)
            {
                return false;
            }
            let bond = 0.5 * (q.attitude(p.id) + p.attitude(q.id));
            let courting_ready = q
                .law
                .courting
                .is_some_and(|(cid, prog)| cid == p.id && prog >= 2)
                || p.law
                    .courting
                    .is_some_and(|(cid, prog)| cid == q.id && prog >= 2);
            bond >= 0.18 && (courting_ready || bond >= 0.52)
        })?;
        let bond = 0.5 * (suitor.attitude(p.id) + p.attitude(suitor.id));
        let affin = 1.0
            - (suitor.personality.sociability - p.personality.sociability).abs() * 0.45
            - (suitor.personality.patience - p.personality.patience).abs() * 0.35
            - (suitor.personality.agreeableness - p.personality.agreeableness).abs() * 0.20;
        Some(PlayerPrompt {
            tick: self.tick,
            person_id: p.id,
            kind: PromptKind::MarriageProposal,
            decision_kind: DecisionKind::Marriage as u32,
            phase: 0,
            title: "Evlilik Teklifi".to_owned(),
            subtitle: format!(
                "{} (yaş {:.0}, {}) ile evlilik gündemde · Bağ %{:.0} · Uyum %{:.0}",
                suitor.name,
                suitor.age(),
                self.household_name(suitor.home),
                bond * 100.0,
                affin * 100.0
            ),
            options: vec![
                PromptOption {
                    label: format!("Kabul et — {} ile evlen", suitor.name),
                    detail: "Yeni yuva kurulur; aidiyet ve anlam yükselir, hane birleşir."
                        .to_owned(),
                    out_a: 1,
                    out_b: 0,
                    tone: 1,
                },
                PromptOption {
                    label: "Reddet".to_owned(),
                    detail: "Bekâr kalırsın; evlilik gerçekleşmez.".to_owned(),
                    out_a: 0,
                    out_b: 0,
                    tone: 2,
                },
            ],
            has_morning_flags: false,
            default_market: false,
            default_tavern: false,
        })
    }

    fn build_preview_prompt(&self, pid: u32, kind: PromptKind) -> Option<PlayerPrompt> {
        let idx = self.index(pid)?;
        match kind {
            PromptKind::MorningPlan => Some(self.build_morning_prompt(idx)),
            PromptKind::MarketSale => Some(self.build_market_sale_prompt(idx).unwrap_or_else(|| {
                let p = &self.people[idx];
                PlayerPrompt {
                    tick: self.tick,
                    person_id: p.id,
                    kind: PromptKind::MarketSale,
                    decision_kind: DecisionKind::Sell as u32,
                    phase: 0,
                    title: "Pazar Tezgâhı — Tartı Kararı".to_owned(),
                    subtitle: format!(
                        "{} ekmek ve balık satıyor · İtibar {:+.2}",
                        p.name,
                        p.law.reputation()
                    ),
                    options: vec![
                        PromptOption {
                            label: "Dürüst tart".to_owned(),
                            detail: "Tam ağırlık: müşteri güveni ve itibar korunur.".to_owned(),
                            out_a: 0,
                            out_b: 0,
                            tone: 1,
                        },
                        PromptOption {
                            label: "Eksik tart".to_owned(),
                            detail: "+8 akçe; yakalanma riski orta, güven kaybı yüksek."
                                .to_owned(),
                            out_a: 1,
                            out_b: 0,
                            tone: 2,
                        },
                        PromptOption {
                            label: "Kendi karakterine bırak".to_owned(),
                            detail: "Kişiliğine ve açlığına göre karar versin.".to_owned(),
                            out_a: DEFER,
                            out_b: 0,
                            tone: 0,
                        },
                    ],
                    has_morning_flags: false,
                    default_market: false,
                    default_tavern: false,
                }
            })),
            PromptKind::ElectionVote => self.build_election_vote_prompt(idx),
            PromptKind::ElectionCandidacy => self.build_election_candidacy_prompt(idx),
            PromptKind::MarriageProposal => self.build_marriage_prompt(idx),
            PromptKind::LargeLoanOffer => self.build_loan_offer_prompt(idx),
            PromptKind::LargeLoanRepay => self.build_loan_repay_prompt(idx),
            PromptKind::Succession => None,
        }
    }

    // --- Hareket (A* tıklama + WASD adım + mekân eylemi) ---

    fn resolve_walk_destination(&self, idx: usize, raw_tile: Tile) -> Option<(Tile, String, Option<BuildingKind>, Activity, bool)> {
        let (rx, ry) = self.map.xy(raw_tile);
        // Önce tıklanan karo bir yapının üstünde mi (ya da kapısı mı) kontrol et.
        if let Some((bi, b)) = self.map.buildings.iter().enumerate().find(|(_, b)| {
            rx >= b.x
                && rx < b.x + u16::from(b.w)
                && ry >= b.y
                && ry < b.y + u16::from(b.h)
        }) {
            let door = self.map.door(bi);
            if self.map.walkable(door) {
                let is_own_home = self.homes[self.people[idx].home].building_id == bi;
                let (act, indoors) = match b.kind {
                    BuildingKind::Market => (Activity::Trading, false),
                    BuildingKind::Tavern => (Activity::Socializing, true),
                    BuildingKind::Temple => (Activity::Praying, true),
                    BuildingKind::Graveyard => (Activity::Mourning, false),
                    BuildingKind::Dock => (Activity::Fishing, false),
                    BuildingKind::Quarry => (Activity::Mining, false),
                    BuildingKind::Mill | BuildingKind::Bakery | BuildingKind::Smithy => {
                        (Activity::Crafting, true)
                    }
                    BuildingKind::House if is_own_home => (Activity::Idle, true),
                    _ => (Activity::Idle, false),
                };
                let label = if is_own_home {
                    "Kendi evin".to_owned()
                } else {
                    building_label(b.kind).to_owned()
                };
                return Some((door, label, Some(b.kind), act, indoors));
            }
        }

        // Açık arazi karosu: yürünebilir değilse yakın komşu ara.
        let goal = if self.map.walkable(raw_tile) {
            raw_tile
        } else {
            self.map
                .neighbors(raw_tile)
                .into_iter()
                .flatten()
                .find(|&n| self.map.walkable(n))?
        };
        let ground = self.map.ground[goal as usize];
        let (label, act) = match ground {
            Ground::Field => ("Tarla", Activity::Farming),
            Ground::Forest => ("Orman", Activity::Woodcutting),
            Ground::Rock => ("Taş Ocağı", Activity::Mining),
            Ground::Plaza => ("Meydan", Activity::Trading),
            _ => ("Kasaba", Activity::Idle),
        };
        Some((goal, label.to_owned(), None, act, false))
    }

    fn start_player_walk(&mut self, idx: usize, raw_tile: Tile) {
        let pid = self.people[idx].id;
        if self.is_person_confined(pid) {
            self.set_notice("Hapis veya karantinadayken dışarı çıkılamaz.".to_owned(), 2);
            return;
        }
        let Some((goal, place, building, arrive_act, arrive_indoors)) =
            self.resolve_walk_destination(idx, raw_tile)
        else {
            self.set_notice("O noktaya yürünecek yol bulunamadı.".to_owned(), 2);
            return;
        };
        // Mevcut rota varsa temizle ki movers içinde çift kayıt olmasın.
        self.movers.retain(|&m| m != idx);
        self.people[idx].going = None;
        if building == Some(BuildingKind::Market) {
            self.people[idx].market = true;
        } else if building == Some(BuildingKind::Tavern) {
            self.people[idx].social = true;
        }
        let p = &mut self.people[idx];
        p.plan_reason = format!("Oyuncu yönlendirmesi: {place}");
        Sim::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            idx,
            p,
            goal,
            arrive_act,
            arrive_indoors,
        );
        self.player.manual_goal = Some(ManualGoal {
            tile: goal,
            place: place.clone(),
            building,
            started_tick: self.tick,
        });
        if self.people[idx].tile == goal {
            let mg = self.player.manual_goal.take().unwrap();
            self.apply_venue_arrival(idx, &mg);
        } else {
            self.set_notice(format!("{place} yönüne yürünüyor..."), 0);
        }
    }

    fn start_player_step(&mut self, idx: usize, dir: Dir) {
        let pid = self.people[idx].id;
        if self.is_person_confined(pid) {
            return;
        }
        let (x, y) = self.map.xy(self.people[idx].tile);
        let (nx, ny) = match dir {
            Dir::Up => (x, y.checked_sub(1).unwrap_or(y)),
            Dir::Down => (x, (y + 1).min(self.map.height - 1)),
            Dir::Left => (x.checked_sub(1).unwrap_or(x), y),
            Dir::Right => ((x + 1).min(self.map.width - 1), y),
        };
        if (nx, ny) == (x, y) {
            return;
        }
        let next = self.map.tile(nx, ny);
        if !self.map.walkable(next) {
            self.people[idx].dir = dir;
            return;
        }
        self.movers.retain(|&m| m != idx);
        self.people[idx].going = None;
        self.people[idx].dir = dir;
        self.people[idx].indoors = false;
        self.people[idx].needs.energy = (self.people[idx].needs.energy - 0.002).max(0.0);
        let p = &mut self.people[idx];
        Sim::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            idx,
            p,
            next,
            Activity::Idle,
            false,
        );
        // Kapı üstüne basıldıysa mekân eylemini bağla.
        if let Some((_, b)) = self
            .map
            .buildings
            .iter()
            .enumerate()
            .find(|(_, b)| b.door_x == nx && b.door_y == ny)
        {
            self.player.manual_goal = Some(ManualGoal {
                tile: next,
                place: building_label(b.kind).to_owned(),
                building: Some(b.kind),
                started_tick: self.tick,
            });
        } else {
            self.player.manual_goal = None;
        }
    }

    fn apply_venue_arrival(&mut self, idx: usize, goal: &ManualGoal) {
        let Some(kind) = goal.building else {
            return;
        };
        let key = kind as u8;
        if self
            .player
            .last_venue_tick
            .get(&key)
            .is_some_and(|&t| self.tick.saturating_sub(t) < 120)
        {
            return;
        }
        self.player.last_venue_tick.insert(key, self.tick);
        let home_idx = self.people[idx].home;
        let own_door = self.home_door(home_idx);
        let home_warm = self.homes[home_idx].warm;
        let p = &mut self.people[idx];
        match kind {
            BuildingKind::Market => {
                p.activity = Activity::Trading;
                p.market = true;
                p.signal(self.tick, Bubble::Coin);
                self.set_notice(
                    format!(
                        "Pazara varıldı: ekmek {}, balık {}, odun {} akçe.",
                        crate::sim::tr_dec(f64::from(self.economy.price[Good::Bread as usize] * crate::PRICE_TO_AKCE), 1),
                        crate::sim::tr_dec(f64::from(self.economy.price[Good::Fish as usize] * crate::PRICE_TO_AKCE), 1),
                        crate::sim::tr_dec(f64::from(self.economy.price[Good::Wood as usize] * crate::PRICE_TO_AKCE), 1)
                    ),
                    1,
                );
            }
            BuildingKind::Tavern => {
                p.activity = Activity::Socializing;
                p.social = true;
                p.needs.social = (p.needs.social + 0.16).min(1.0);
                p.needs.fun = (p.needs.fun + 0.14).min(1.0);
                p.signal(self.tick, Bubble::Gossip);
                self.set_notice("Meyhanede sohbet: sosyallik ve keyif arttı.".to_owned(), 1);
            }
            BuildingKind::Temple => {
                p.activity = Activity::Praying;
                p.needs.meaning = (p.needs.meaning + 0.16).min(1.0);
                p.needs.safety = (p.needs.safety + 0.06).min(1.0);
                p.signal(self.tick, Bubble::Prayer);
                self.set_notice("Tapınakta dua edildi: anlam ve iç huzur tazelendi.".to_owned(), 1);
            }
            BuildingKind::Well => {
                p.needs.hygiene = (p.needs.hygiene + 0.18).min(1.0);
                self.set_notice("Kuyu başında temizlenildi: hijyen arttı.".to_owned(), 1);
            }
            BuildingKind::Graveyard => {
                p.activity = Activity::Mourning;
                p.needs.meaning = (p.needs.meaning + 0.08).min(1.0);
                self.set_notice("Mezarlıkta geçmiş anıldı.".to_owned(), 0);
            }
            BuildingKind::House => {
                if self.map.manhattan(p.tile, own_door) <= 1 {
                    p.indoors = true;
                    p.needs.energy = (p.needs.energy + 0.08).min(1.0);
                    if home_warm {
                        p.needs.warmth = (p.needs.warmth + 0.10).min(1.0);
                    }
                    self.set_notice("Evde kısa dinlenme: enerji toparlandı.".to_owned(), 1);
                }
            }
            _ => {}
        }
    }

    // --- 6 Doğrudan Sosyal Etkileşim ---

    fn start_or_run_interaction(&mut self, idx: usize, tidx: usize, action: InteractKind) {
        if idx == tidx {
            return;
        }
        let pid = self.people[idx].id;
        if self.is_person_confined(pid) {
            self.set_notice("Hapis veya karantinadayken etkileşime girilemez.".to_owned(), 2);
            return;
        }
        let dist = self
            .map
            .manhattan(self.people[idx].tile, self.people[tidx].tile);
        if dist > 10 {
            let target_id = self.people[tidx].id;
            let target_name = self.people[tidx].name.clone();
            let target_tile = self.people[tidx].tile;
            self.movers.retain(|&m| m != idx);
            self.people[idx].going = None;
            let p = &mut self.people[idx];
            Sim::depart(
                &self.map,
                &mut self.paths,
                &mut self.movers,
                idx,
                p,
                target_tile,
                Activity::Socializing,
                false,
            );
            self.player.pending_interaction = Some(PendingInteraction {
                target_id,
                action,
                started_tick: self.tick,
            });
            self.set_notice(format!("{target_name} yanına yürünüyor ({})...", action.label()), 0);
        } else {
            self.execute_interaction(idx, tidx, action);
        }
    }

    fn execute_interaction(&mut self, idx: usize, tidx: usize, action: InteractKind) {
        if idx == tidx {
            return;
        }
        let (pid, tid) = (self.people[idx].id, self.people[tidx].id);
        let key = (tid, action as u8);
        if self
            .player
            .last_interact_tick
            .get(&key)
            .is_some_and(|&t| self.tick.saturating_sub(t) < 60)
        {
            let tname = self.people[tidx].name.clone();
            self.set_notice(format!("{tname} ile bu etkileşim için biraz bekle."), 0);
            return;
        }
        self.player.last_interact_tick.insert(key, self.tick);

        let roll = player_hash_unit(self.seed(), self.tick, pid, tid, 0xA110 + action as u64);
        let tname = self.people[tidx].name.clone();
        let pname = self.people[idx].name.clone();

        match action {
            InteractKind::Talk => {
                if self.people[tidx].law.is_estranged(pid) {
                    self.people[tidx].signal(self.tick, Bubble::Angry);
                    self.set_notice(
                        format!("{tname} küs olduğu için sohbeti geri çevirdi."),
                        2,
                    );
                    return;
                }
                let compat = 1.0
                    - 0.45
                        * (self.people[idx].personality.sociability
                            - self.people[tidx].personality.sociability)
                            .abs()
                    - 0.35
                        * (self.people[idx].personality.agreeableness
                            - self.people[tidx].personality.agreeableness)
                            .abs()
                    - 0.20
                        * (self.people[idx].personality.curiosity
                            - self.people[tidx].personality.curiosity)
                            .abs();
                let att = self.people[tidx].attitude(pid);
                let warm_chance = (0.45 + 0.35 * compat + 0.30 * att).clamp(0.15, 0.95);
                if roll < warm_chance {
                    let gain = (0.03 + 0.04 * compat).clamp(0.02, 0.07);
                    self.people[idx].remember(self.day, tid, Interaction::FriendVisit, gain);
                    self.people[tidx].remember(self.day, pid, Interaction::FriendVisit, gain * 0.9);
                    for k in [idx, tidx] {
                        self.people[k].needs.social = (self.people[k].needs.social + 0.14).min(1.0);
                        self.people[k].needs.fun = (self.people[k].needs.fun + 0.08).min(1.0);
                        self.people[k].needs.belonging =
                            (self.people[k].needs.belonging + 0.06).min(1.0);
                        self.people[k].signal(self.tick, Bubble::Handshake);
                    }
                    self.set_notice(
                        format!("{tname} ile sıcak sohbet! Güven +{:.0}%.", gain * 100.0),
                        1,
                    );
                } else {
                    self.people[idx].needs.social = (self.people[idx].needs.social + 0.05).min(1.0);
                    self.people[idx].signal(self.tick, Bubble::Gossip);
                    self.set_notice(format!("{tname} kısa ve mesafeli yanıt verdi."), 0);
                }
            }
            InteractKind::Gift => {
                const GIFT_CENTS: u64 = 50;
                if self.people[idx].coins < GIFT_CENTS {
                    self.set_notice("Hediye için kesende en az 5 akçe olmalı.".to_owned(), 2);
                    return;
                }
                let estranged = self.people[tidx].law.is_estranged(pid);
                let reject_prob = if estranged {
                    (0.35 + 0.45 * self.people[tidx].personality.grudges
                        - 0.30 * self.people[tidx].personality.agreeableness)
                        .clamp(0.15, 0.85)
                } else {
                    0.0
                };
                if roll < reject_prob {
                    self.people[tidx].signal(self.tick, Bubble::Angry);
                    self.set_notice(format!("{tname} hediyeni kabul etmedi (kırgın)."), 2);
                    return;
                }
                // Tam para korunumlu hediye aktarımı.
                self.people[idx].coins -= GIFT_CENTS;
                self.people[tidx].coins += GIFT_CENTS;
                let needy_bonus = if self.people[tidx].needs.hunger > 0.35
                    || self.people[tidx].coins < 300
                {
                    0.06
                } else {
                    0.0
                };
                let gain = 0.09 + needy_bonus;
                self.people[idx].remember(self.day, tid, Interaction::FriendGift, 0.04);
                self.people[tidx].remember(self.day, pid, Interaction::FriendGift, gain);
                self.people[idx].needs.belonging =
                    (self.people[idx].needs.belonging + 0.08).min(1.0);
                self.people[idx].needs.meaning = (self.people[idx].needs.meaning + 0.06).min(1.0);
                self.people[tidx].needs.belonging =
                    (self.people[tidx].needs.belonging + 0.12).min(1.0);
                {
                    let (ida, idb) = (self.people[idx].id, self.people[tidx].id);
                    self.people[idx].signal_to(self.tick, Bubble::Gift, idb);
                    self.people[tidx].signal_to(self.tick, Bubble::Gift, ida);
                }
                self.laws.stats.gifts += 1;
                self.set_notice(
                    format!("{tname} 5 akçe hediyeyi memnuniyetle aldı (güven +{:.0}%).", gain * 100.0),
                    1,
                );
            }
            InteractKind::RequestLoan => {
                if self.people[tidx].age() < 18.0
                    || self.people[tidx].home == self.people[idx].home
                    || self.people[tidx].law.is_estranged(pid)
                {
                    self.set_notice(format!("{tname} borç verecek konumda değil."), 2);
                    return;
                }
                if self.people[tidx].coins < 350 || self.people[tidx].needs.hunger > 0.45 {
                    self.set_notice(
                        format!("{tname} kendi darlıkta olduğu için borç veremedi."),
                        2,
                    );
                    return;
                }
                let q = &self.people[tidx];
                let accept_prob = (0.20
                    + 0.40 * q.personality.generosity
                    + 0.42 * q.attitude(pid)
                    + 0.14 * q.personality.agreeableness
                    + 0.18 * self.people[idx].law.reputation())
                .clamp(0.05, 0.88);
                if roll < accept_prob {
                    let principal = (self.people[tidx].coins / 5).clamp(150, 450);
                    let balance = principal + (principal as f32 * 0.08).round() as u64;
                    // Tam para korunumlu aktarım.
                    self.people[tidx].coins -= principal;
                    self.people[idx].coins += principal;
                    self.player.loans.push(PlayerLoan {
                        borrower: pid,
                        lender: tid,
                        principal,
                        balance,
                        due_day: self.day + 15,
                    });
                    self.laws.stats.loans += 1;
                    self.people[idx].remember(self.day, tid, Interaction::Loan, 0.10);
                    self.people[tidx].remember(self.day, pid, Interaction::Loan, 0.0);
                    {
                        let (ida, idb) = (self.people[idx].id, self.people[tidx].id);
                        self.people[idx].signal_to(self.tick, Bubble::Debt, idb);
                        self.people[tidx].signal_to(self.tick, Bubble::Debt, ida);
                    }
                    self.chronicle.record_actors(
                        self.day,
                        vec![pid, tid],
                        format_args!(
                            "{tname}, {pname} için {} akçe borç verdi (vade 15 gün).",
                            crate::sim::akce(principal as u64)
                        ),
                    );
                    self.set_notice(
                        format!(
                            "{tname} {} akçe borç verdi (vade 15 gün, geri ödeme {} akçe).",
                            crate::sim::akce(principal as u64),
                            crate::sim::akce(balance as u64)
                        ),
                        1,
                    );
                } else {
                    self.people[tidx].signal(self.tick, Bubble::Angry);
                    self.set_notice(
                        format!("{tname} güven yetersizliğiyle borç isteğini reddetti."),
                        2,
                    );
                }
            }
            InteractKind::Gossip => {
                if self.people[tidx].law.is_estranged(pid) {
                    self.set_notice(format!("{tname} seni dinlemedi (küs)."), 2);
                    return;
                }
                // Aktörün tanıdığı en belirgin 3. kişi hakkında haber seç.
                let subject = self.people[idx]
                    .trust
                    .iter()
                    .filter(|&(&oid, _)| oid != pid && oid != tid && self.index(oid).is_some())
                    .max_by(|a, b| a.1.abs().total_cmp(&b.1.abs()).then(a.0.cmp(b.0)))
                    .map(|(&oid, &v)| (oid, v));
                let Some((third_id, opinion)) = subject else {
                    self.set_notice("Anlatacak kayda değer bir kasaba haberi yok.".to_owned(), 0);
                    return;
                };
                let third_name = self.name(third_id).to_owned();
                let credibility = (0.45
                    + 0.35 * self.people[tidx].attitude(pid)
                    + 0.25 * self.people[idx].law.reputation()
                    - 0.15 * self.people[tidx].personality.honesty)
                    .clamp(0.15, 0.90);
                if roll < credibility {
                    let shift = if opinion < 0.0 { -0.10 } else { 0.08 };
                    self.people[tidx].remember(self.day, third_id, Interaction::Gossip, shift);
                    self.people[idx].needs.social = (self.people[idx].needs.social + 0.08).min(1.0);
                    self.people[tidx].signal(self.tick, Bubble::Gossip);
                    let tone_txt = if shift < 0.0 { "kuşkuyla" } else { "olumlu" };
                    self.set_notice(
                        format!("{tname}, {third_name} hakkındaki sözlerini {tone_txt} dinledi."),
                        1,
                    );
                } else {
                    self.people[tidx].remember(self.day, pid, Interaction::FalseGossip, -0.05);
                    self.people[tidx].signal(self.tick, Bubble::Lie);
                    self.set_notice(
                        format!("{tname} dedikoduya inanmadı; sana güveni azaldı."),
                        2,
                    );
                }
            }
            InteractKind::Flirt => {
                let (p, q) = (&self.people[idx], &self.people[tidx]);
                if p.spouse.is_some() || q.spouse.is_some() {
                    self.set_notice("Evli kişilerle flört edilemez.".to_owned(), 2);
                    return;
                }
                if p.age() < 18.0 || q.age() < 18.0 || p.sex == q.sex || p.home == q.home {
                    self.set_notice(format!("{tname} flört için uygun değil."), 2);
                    return;
                }
                if p.law.is_estranged(tid) || self.are_close_kin(p, q) {
                    self.set_notice(format!("{tname} ile flört mümkün değil."), 2);
                    return;
                }
                if p.law
                    .courtship_cooldown
                    .get(&tid)
                    .is_some_and(|&until| until > self.day)
                {
                    self.set_notice(format!("{tname} yakın zamanda reddetti; biraz bekle."), 2);
                    return;
                }
                let bond = 0.5 * (p.attitude(tid) + q.attitude(pid));
                let compat = 1.0
                    - 0.40 * (p.personality.sociability - q.personality.sociability).abs()
                    - 0.35 * (p.personality.patience - q.personality.patience).abs()
                    - 0.25 * (p.personality.agreeableness - q.personality.agreeableness).abs();
                let accept_prob = (0.28
                    + 0.36 * compat
                    + 0.42 * q.attitude(pid)
                    + 0.18 * (0.65 - q.needs.belonging).max(0.0)
                    + 0.12 * p.law.reputation()
                    + 0.08 * bond)
                    .clamp(0.12, 0.90);
                self.laws.stats.courtships += 1;
                if roll < accept_prob {
                    let next_prog = self.people[idx]
                        .law
                        .courting
                        .filter(|&(cid, _)| cid == tid)
                        .map(|(_, pr)| (pr + 1).min(4))
                        .unwrap_or(1);
                    if let Some((old_cid, _)) = self.people[tidx].law.courting {
                        if old_cid != pid {
                            if let Some(oi) = self.index(old_cid) {
                                if self.people[oi].law.courting.is_some_and(|(c, _)| c == tid) {
                                    self.people[oi].law.courting = None;
                                }
                            }
                        }
                    }
                    self.people[idx].law.courting = Some((tid, next_prog));
                    self.people[tidx].law.courting = Some((pid, next_prog));
                    self.people[idx].remember(self.day, tid, Interaction::Courtship, 0.08);
                    self.people[tidx].remember(self.day, pid, Interaction::Courtship, 0.08);
                    for k in [idx, tidx] {
                        self.people[k].needs.belonging =
                            (self.people[k].needs.belonging + 0.10).min(1.0);
                        self.people[k].needs.fun = (self.people[k].needs.fun + 0.08).min(1.0);
                        self.people[k].signal(self.tick, Bubble::Heart);
                    }
                    self.people[idx]
                        .law
                        .push_romance(format!("{}. gün: {tname} ile flört ilerledi", self.day + 1));
                    self.people[tidx]
                        .law
                        .push_romance(format!("{}. gün: {pname} ile flört ilerledi", self.day + 1));
                    self.set_notice(
                        format!("{tname} yakınlaşmana karşılık verdi! (Aşama {next_prog}/4)"),
                        1,
                    );
                } else {
                    self.people[idx]
                        .law
                        .courtship_cooldown
                        .insert(tid, self.day + 35);
                    self.people[idx].remember(self.day, tid, Interaction::CourtshipRejected, -0.07);
                    self.people[idx].needs.belonging =
                        (self.people[idx].needs.belonging - 0.08).max(0.0);
                    self.people[idx].signal(self.tick, Bubble::BrokenHeart);
                    self.laws.stats.courtship_rejections += 1;
                    self.set_notice(format!("{tname} flört yaklaşımını geri çevirdi."), 2);
                }
            }
            InteractKind::Reconcile => {
                let estranged = self.people[idx].law.is_estranged(tid);
                let att = self.people[tidx].attitude(pid);
                if !estranged && att >= 0.05 {
                    self.set_notice(format!("{tname} ile aranız zaten iyi."), 0);
                    return;
                }
                let q = &self.people[tidx];
                let since = self.people[idx]
                    .law
                    .estranged
                    .get(&tid)
                    .copied()
                    .unwrap_or(self.day);
                let days = self.day.saturating_sub(since) as f32;
                let chance = (0.24
                    + 0.36 * q.personality.agreeableness
                    + 0.16 * q.personality.devotion
                    + (days / 90.0).min(0.20)
                    - 0.34 * q.personality.grudges)
                    .clamp(0.10, 0.85);
                if roll < chance {
                    self.people[idx].law.estranged.remove(&tid);
                    self.people[tidx].law.estranged.remove(&pid);
                    for (a, other) in [(idx, tid), (tidx, pid)] {
                        let p = &mut self.people[a];
                        let boost = (0.10 - p.attitude(other)).clamp(0.20, 0.55);
                        p.remember(self.day, other, Interaction::Reconciliation, boost);
                        p.needs.belonging = (p.needs.belonging + 0.10).min(1.0);
                        p.needs.meaning = (p.needs.meaning + 0.06).min(1.0);
                        if p.law.ever_fought {
                            p.law.ever_reconciled = true;
                        }
                        p.signal(self.tick, Bubble::Handshake);
                    }
                    self.laws.stats.reconciliations += 1;
                    self.chronicle.record_actors(
                        self.day,
                        vec![pid, tid],
                        format_args!("{pname} ile {tname} kırgınlığı geride bırakıp barıştı."),
                    );
                    self.set_notice(format!("{tname} elini sıktı — barıştınız!"), 1);
                } else {
                    self.people[tidx].signal(self.tick, Bubble::Angry);
                    self.set_notice(
                        format!("{tname} henüz affetmeye hazır değil (kin tutuyor)."),
                        2,
                    );
                }
            }
        }
    }

    fn are_close_kin(&self, a: &Person, b: &Person) -> bool {
        self.close_kin(a, b)
    }

    fn settle_player_loans(&mut self) {
        let mut remaining = Vec::new();
        for loan in std::mem::take(&mut self.player.loans) {
            if self.day < loan.due_day {
                remaining.push(loan);
                continue;
            }
            let (Some(bi), Some(li)) = (self.index(loan.borrower), self.index(loan.lender)) else {
                continue;
            };
            let want_pay = if self.player.active_person == Some(loan.borrower) {
                match self.player.stances.loan_repay {
                    LoanRepayStance::AlwaysPay => true,
                    LoanRepayStance::DefaultLoan => false,
                    LoanRepayStance::Auto => self.people[bi].personality.honesty > 0.30,
                }
            } else {
                self.people[bi].personality.honesty > 0.30
            };
            let can_pay = self.people[bi].coins >= loan.balance;
            if want_pay && can_pay {
                self.people[bi].coins -= loan.balance;
                self.people[li].coins += loan.balance;
                self.people[li].remember(self.day, loan.borrower, Interaction::Repaid, 0.18);
                self.people[bi].signal(self.tick, Bubble::Handshake);
                if self.player.active_person == Some(loan.borrower) {
                    let lname = self.people[li].name.clone();
                    self.set_notice(
                        format!(
                            "{lname} kişisine {} akçe borç ödendi.",
                            crate::sim::akce(loan.balance as u64)
                        ),
                        1,
                    );
                }
            } else {
                self.laws.stats.defaults += 1;
                self.people[li].remember(self.day, loan.borrower, Interaction::Default, -0.35);
                self.people[li].signal(self.tick, Bubble::Angry);
                if self.player.active_person == Some(loan.borrower) {
                    let lname = self.people[li].name.clone();
                    self.set_notice(
                        format!("{lname} borcu ödenemedi (temerrüt! Güven düştü)."),
                        2,
                    );
                }
            }
        }
        self.player.loans = remaining;
    }

    fn compute_player_goals(&self, idx: usize) -> Vec<PlayerGoal> {
        let p = &self.people[idx];
        let h = &self.homes[p.home];
        let friends = p.trust.values().filter(|&&v| v > 0.35).count();
        let food_target = (h.members as f32 * 3.0).max(8.0);
        let food_prog = (h.stock.food() / food_target).clamp(0.0, 1.0);
        let winter_done = self.player.survived_winter
            || (self.season != 3 && h.stock.food() >= food_target && p.needs.hunger < 0.35);
        let coin_prog = (p.coins as f32 / 4000.0).clamp(0.0, 1.0);
        let friend_prog = (friends as f32 / 3.0).clamp(0.0, 1.0);
        let rep = p.law.reputation();

        vec![
            PlayerGoal {
                title: if self.season >= 2 {
                    "Bu kış aileni aç bırakma".to_owned()
                } else {
                    "Aile ambarını güvenceye al".to_owned()
                },
                detail: format!("Ambar {:.1}/{:.0} gıda", h.stock.food(), food_target),
                progress: if self.player.survived_winter {
                    1.0
                } else {
                    food_prog
                },
                done: winter_done,
            },
            PlayerGoal {
                title: "Kesende 400 akçe biriktir".to_owned(),
                detail: format!("{:.0}/400 akçe", p.coins as f32 / kb_akce_div()),
                progress: coin_prog,
                done: p.coins >= 4000,
            },
            PlayerGoal {
                title: "3 yakın dost edin".to_owned(),
                detail: format!("{friends}/3 yakın dost"),
                progress: friend_prog,
                done: friends >= 3,
            },
            PlayerGoal {
                title: "Seçimde sözünü söyle".to_owned(),
                detail: if self.player.voted_elections > 0 {
                    format!("{} seçimde oy verildi", self.player.voted_elections)
                } else {
                    "Yıllık muhtarlık seçimini bekle".to_owned()
                },
                progress: if self.player.voted_elections > 0 {
                    1.0
                } else {
                    0.0
                },
                done: self.player.voted_elections > 0,
            },
            PlayerGoal {
                title: "Saygın kasabalı ol".to_owned(),
                detail: format!("İtibar {:+.2} (hedef +0,15)", rep),
                progress: ((rep + 0.15) / 0.30).clamp(0.0, 1.0),
                done: rep >= 0.15,
            },
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::TICKS_PER_DAY;

    #[test]
    fn girdi_gunlugu_tekrar_oynatma_bit_bit_ayni() {
        let mut a = Sim::new(7);
        // İlk yetişkini seçip sahiplen.
        let pid = a
            .people()
            .iter()
            .find(|p| p.age_days >= 18 * DAYS_PER_YEAR)
            .unwrap()
            .id;
        let other = a
            .people()
            .iter()
            .find(|p| p.id != pid && p.age_days >= 18 * DAYS_PER_YEAR)
            .unwrap()
            .id;

        a.player_possess(pid);
        let mut stances = PlayerStances::default();
        stances.sell = SellStance::AlwaysHonest;
        stances.theft = TheftStance::Never;
        stances.gossip = GossipStance::Truth;
        stances.ask_morning = true;
        a.player_set_stances(stances);

        // 4 gün boyunca adım at; çıkan tüm soru pencerelerine belirlenimci cevaplar ver,
        // ayrıca yürüyüş ve etkileşim yap.
        let total_ticks = u64::from(TICKS_PER_DAY) * 4;
        let mut prompts_answered = 0u32;
        while a.tick() < total_ticks {
            if a.tick() == 100 {
                let (mx, my) = a.map.xy(a.market);
                a.player_walk_to(mx, my);
            }
            if a.tick() == 120 {
                a.player_step_dir(Dir::Right);
            }
            if a.tick() == 500 {
                a.player_interact(other, InteractKind::Talk);
                a.player_interact(other, InteractKind::Gift);
            }
            if a.tick() == 900 {
                a.player_interact(other, InteractKind::RequestLoan);
            }
            if let Some(prompt) = a.player_prompt().cloned() {
                let opt = &prompt.options[0];
                let flags = if prompt.has_morning_flags { 1 } else { opt.out_b };
                assert!(a.player_answer_prompt(opt.out_a, flags));
                prompts_answered += 1;
            }
            a.step();
        }
        assert!(
            prompts_answered >= 3,
            "sabah planı soruları tetiklenmeliydi (cevaplanan: {prompts_answered})"
        );
        let log = a.player_input_log().to_vec();
        assert!(!log.is_empty());

        // Birebir aynı tohum + aynı girdi günlüğü ile sıfırdan tekrar oynat!
        let mut b = Sim::new(7);
        b.player_load_replay(log);
        while b.tick() < total_ticks {
            b.step();
        }

        assert_eq!(a.tick(), b.tick());
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(a.stats().population, b.stats().population);
        assert_eq!(a.town_stats(), b.town_stats());
        assert_eq!(
            format!("{:?}", a.snapshot()),
            format!("{:?}", b.snapshot()),
            "girdi günlüğüyle tekrar oynatma snapshot'ı bit bit aynı olmalı"
        );
        assert_eq!(a.player_input_log(), b.player_input_log());
    }

    #[test]
    fn sahiplenme_birakilinca_davranis_normale_doner() {
        let mut a = Sim::new(19);
        let mut b = Sim::new(19);
        // İlk 1 gün normal akışta ilerle.
        a.run_days(1);
        b.run_days(1);

        let pid = a
            .people()
            .iter()
            .find(|p| p.age_days >= 18 * DAYS_PER_YEAR)
            .unwrap()
            .id;

        // `a`'da kişiyi sahiplen, tutum değiştir ama hemen serbest bırak (hiç karar tüketmeden).
        a.player_possess(pid);
        let mut st = PlayerStances::default();
        st.sell = SellStance::ShortWeight;
        st.ask_morning = false;
        a.player_set_stances(st);
        a.player_release();
        assert_eq!(a.player_active(), None);
        assert!(!a.player_is_waiting());

        // Bıraktıktan sonra 3 gün ilerle: `b` ile bit bit aynı olmalı!
        a.run_days(3);
        b.run_days(3);
        assert_eq!(a.town_stats(), b.town_stats());
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(
            format!("{:?}", a.snapshot()),
            format!("{:?}", b.snapshot())
        );
    }

    #[test]
    fn kalici_tutumlar_kararlari_etkiler_ve_para_korunur() {
        let mut sim = Sim::new(3);
        let initial_money = sim.stats().money_cents;
        let pid = sim
            .people()
            .iter()
            .find(|p| p.age_days >= 20 * DAYS_PER_YEAR)
            .unwrap()
            .id;
        let other = sim
            .people()
            .iter()
            .find(|p| p.id != pid && p.age_days >= 20 * DAYS_PER_YEAR)
            .unwrap()
            .id;
        sim.player_possess(pid);
        let mut st = PlayerStances::default();
        st.ask_morning = false;
        st.ask_election = false;
        st.ask_marriage = false;
        st.ask_large_loan = false;
        st.sell = SellStance::ShortWeight;
        st.theft = TheftStance::Never;
        sim.player_set_stances(st);

        // Hediye + borç iste etkileşimleri para korunumunu bozmamalı.
        sim.player_interact(other, InteractKind::Gift);
        sim.player_interact(other, InteractKind::RequestLoan);
        assert_eq!(sim.stats().money_cents, initial_money);

        sim.run_days(20);
        assert_eq!(
            sim.stats().money_cents,
            initial_money,
            "oyuncu modunda toplam akçe bit bit korunmalı"
        );
    }

    #[test]
    fn sahiplenilen_kisi_olunce_halefiyet_onerisi_cikar() {
        let mut sim = Sim::new(5);
        // Eşi ve çocuğu olan birini bul.
        let pid = sim
            .people()
            .iter()
            .find(|p| p.spouse.is_some() && !p.children.is_empty())
            .unwrap()
            .id;
        let spouse_id = sim.people().iter().find(|p| p.id == pid).unwrap().spouse.unwrap();
        sim.player_possess(pid);
        let mut st = PlayerStances::default();
        st.ask_morning = false;
        st.ask_election = false;
        st.ask_marriage = false;
        st.ask_large_loan = false;
        sim.player_set_stances(st);
        sim.step();

        // Kişiyi simülasyondan çıkar (ölüm/ayrılış simülasyonu).
        sim.people.retain(|p| p.id != pid);
        sim.recount();
        sim.step();

        let prompt = sim
            .player_prompt()
            .expect("sahiplenilen kişi kaybolunca halefiyet penceresi açılmalı");
        assert_eq!(prompt.kind, PromptKind::Succession);
        assert!(
            prompt.options.iter().any(|o| o.out_a == spouse_id as i32),
            "eş halef adayları arasında olmalı"
        );
        // Eşi sahiplenerek devam et.
        assert!(sim.player_answer_prompt(spouse_id as i32, 0));
        assert_eq!(sim.player_active(), Some(spouse_id));
        assert!(!sim.player_is_waiting());
    }

    #[test]
    fn hareket_ve_mekan_eylemi_calisir() {
        let mut sim = Sim::new(13);
        let pid = sim
            .people()
            .iter()
            .find(|p| p.age_days >= 18 * DAYS_PER_YEAR)
            .unwrap()
            .id;
        sim.player_possess(pid);
        let mut st = PlayerStances::default();
        st.ask_morning = false;
        st.ask_election = false;
        st.ask_marriage = false;
        st.ask_large_loan = false;
        sim.player_set_stances(st);

        // Tapınağa yürüt (varınca Praying ve meaning artışı).
        let temple_idx = sim.map.building_index(BuildingKind::Temple).unwrap();
        let temple_door = sim.map.door(temple_idx);
        let (tx, ty) = sim.map.xy(temple_door);
        let idx = sim.index(pid).unwrap();
        sim.people[idx].needs.meaning = 0.40;
        assert!(sim.player_walk_to(tx, ty));
        assert!(sim.player_manual_goal().is_some());

        // En çok 200 tik içinde tapınağa varmalı.
        for _ in 0..200 {
            sim.step();
            if sim.player_manual_goal().is_none() {
                break;
            }
        }
        let idx = sim.index(pid).unwrap();
        assert_eq!(sim.people[idx].tile, temple_door);
        assert!(sim.people[idx].needs.meaning > 0.45);
    }

    #[test]
    fn tum_etkilesimler_deterministik_ve_guvenli() {
        let mut sim = Sim::new(23);
        let pid = sim
            .people()
            .iter()
            .find(|p| p.age_days >= 20 * DAYS_PER_YEAR && p.spouse.is_none())
            .or_else(|| sim.people().iter().find(|p| p.age_days >= 20 * DAYS_PER_YEAR))
            .unwrap()
            .id;
        let other = sim
            .people()
            .iter()
            .find(|p| p.id != pid && p.age_days >= 20 * DAYS_PER_YEAR)
            .unwrap()
            .id;
        let initial_money = sim.stats().money_cents;
        sim.player_possess(pid);
        let mut st = PlayerStances::default();
        st.ask_morning = false;
        st.ask_election = false;
        st.ask_marriage = false;
        st.ask_large_loan = false;
        sim.player_set_stances(st);
        // Hedefi yakına koy ki anında etkileşim test edilsin.
        let (pi, oi) = (sim.index(pid).unwrap(), sim.index(other).unwrap());
        sim.people[oi].tile = sim.people[pi].tile;
        for action in InteractKind::ALL {
            assert!(sim.player_interact(other, action));
            assert!(sim.player_notice().is_some());
        }
        assert_eq!(sim.stats().money_cents, initial_money);
    }
}

/// Kuruştan gösterilen akçeye bölen.
fn kb_akce_div() -> f32 {
    crate::KURUS_PER_AKCE as f32
}

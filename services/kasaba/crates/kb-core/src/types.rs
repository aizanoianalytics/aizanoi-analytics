//! Ortak sözleşme: çekirdek (simülasyon) ile görüntü (izleyici + pixel-art) aynı kimlikleri kullanır.
//! Bu dosyadaki enum sıraları ve alan adları SABİTTİR; değişiklik yalnız ustabaşı onayıyla, sona ekleyerek yapılır.

use serde::{Deserialize, Serialize};

/// 1 tik = 1 oyun dakikası.
pub const TICKS_PER_DAY: u32 = 1440;
pub const DAYS_PER_SEASON: u32 = 15;
pub const SEASONS_PER_YEAR: u32 = 4;
pub const DAYS_PER_YEAR: u32 = DAYS_PER_SEASON * SEASONS_PER_YEAR;
pub const TICKS_PER_YEAR: u64 = (TICKS_PER_DAY * DAYS_PER_YEAR) as u64;

/// Karo boyutu (piksel) — görüntü için.
pub const TILE_PX: u32 = 16;

/// Zemin karosu.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Ground {
    Grass = 0,
    Dirt = 1,
    Road = 2,
    Plaza = 3,
    Water = 4,
    ShallowWater = 5,
    Sand = 6,
    Field = 7,
    Rock = 8,
    Forest = 9,
    Bridge = 10,
    Floor = 11,
    // Genişleme (2026-12): yalnız sona eklenir.
    Pasture = 12,
    Wall = 13,
    Gate = 14,
}

/// Yapı türü (çok karolu). Kapı karosu yapının giriş noktasıdır.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum BuildingKind {
    House = 0,
    Tavern = 1,
    TownHall = 2,
    Market = 3,
    Well = 4,
    Mill = 5,
    Smithy = 6,
    Bakery = 7,
    Barn = 8,
    Temple = 9,
    Graveyard = 10,
    Quarry = 11,
    Dock = 12,
    Jail = 13,
    // Genişleme (2026-12)
    School = 14,
    Infirmary = 15,
    Guardhouse = 16,
    PasturePen = 17,
    Carpentry = 18,
    Pottery = 19,
    Weaver = 20,
    CaravanPost = 21,
    // Faz M: Mülkiyet (2026-12): yalnız sona eklenir.
    Shack = 22,
}

/// Bir kişinin şu anki faaliyeti — görüntü animasyonu ve balon simgesi buna göre seçilir.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Activity {
    Idle = 0,
    Walking = 1,
    Sleeping = 2,
    Eating = 3,
    Farming = 4,
    Woodcutting = 5,
    Fishing = 6,
    Mining = 7,
    Crafting = 8,
    Trading = 9,
    Socializing = 10,
    Praying = 11,
    Stealing = 12,
    Fighting = 13,
    Voting = 14,
    Mourning = 15,
    Sick = 16,
    Playing = 17,
    // Genişleme (2026-12)
    Building = 18,
    Teaching = 19,
    Learning = 20,
    Healing = 21,
    Patrolling = 22,
    Protesting = 23,
    Herding = 24,
    Courting = 25,
    Celebrating = 26,
}

/// Konuşma balonu simgesi — oyun teorisi anlarını gözle görülür kılar.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Bubble {
    Coin = 0,
    Heart = 1,
    Angry = 2,
    Handshake = 3,
    Thief = 4,
    Ballot = 5,
    Food = 6,
    Gossip = 7,
    Sad = 8,
    Zzz = 9,
    Sick = 10,
    Lie = 11,
    Gift = 12,
    Debt = 13,
    // Genişleme (2026-12)
    Book = 14,
    Hammer = 15,
    Shield = 16,
    Protest = 17,
    Prayer = 18,
    Idea = 19,
    BrokenHeart = 20,
    Music = 21,
    Jealous = 22,
    Medicine = 23,
    // Faz M: Mülkiyet (2026-12): yalnız sona eklenir.
    Key = 24,
    Eviction = 25,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Sex {
    Female = 0,
    Male = 1,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Dir {
    Down = 0,
    Left = 1,
    Right = 2,
    Up = 3,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Weather {
    Clear = 0,
    Cloudy = 1,
    Rain = 2,
    Storm = 3,
    Snow = 4,
    Fog = 5,
}

/// Görünüş (doğuştan; kalıtılır): katmanlı sprite seçimi.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Look {
    pub skin: u8,      // 0..6
    pub hair_style: u8, // 0..7
    pub hair_color: u8, // 0..7
    pub outfit: u8,    // 0..7 (meslek/servet rengi görüntüde ayrıca)
}

/// Görüntünün bir kare için ihtiyaç duyduğu, kişi başına salt okunur durum.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersonView {
    pub id: u32,
    pub name: String,
    pub household: u32,
    pub sex: Sex,
    pub age_years: f32,
    pub look: Look,
    /// Karo cinsinden kesirli konum (ara değerlemeli).
    pub x: f32,
    pub y: f32,
    pub dir: Dir,
    pub activity: Activity,
    pub bubble: Option<Bubble>,
    /// Balonun yöneldiği kişi (kim kime); yoksa `None`.
    #[serde(default)]
    pub bubble_target: Option<u32>,
    /// Bina içindeyse görünmez (kapıda kaybolur).
    pub indoors: bool,
    pub wealth: f32,
    /// Faz M: barınma statüsü (kendi hakkı, kiralık, misafir, baraka, açıkta).
    #[serde(default)]
    pub residence: ResidenceKind,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BuildingView {
    pub id: u32,
    pub kind: BuildingKind,
    /// Sol üst karo ve boyut (karo).
    pub x: u16,
    pub y: u16,
    pub w: u8,
    pub h: u8,
    pub door_x: u16,
    pub door_y: u16,
    /// Gece pencereler yansın mı (içeride uyanık biri var).
    pub lit: bool,
    /// Baca dumanı (ocak yanıyor).
    pub smoke: bool,
    pub owner_household: Option<u32>,
    /// İnşaat aşaması: 0 temel, 1 iskele, 2 duvar, 3 çatı, 4 tamamlandı.
    #[serde(default = "complete_stage")]
    pub construction: u8,
    /// Faz M: yapının bağlı olduğu parsel kimliği.
    #[serde(default)]
    pub plot_id: Option<PlotId>,
    /// Faz M: yapının sahiplik / kira / işgal durumu.
    #[serde(default)]
    pub tenure_status: TenureStatus,
    /// Ev düzeyi 1..=6 (tek göz kerpiç … konak); 0: ev değil ya da bilinmiyor.
    #[serde(default)]
    pub house_level: u8,
}

fn complete_stage() -> u8 {
    4
}

/// Bir anlık görüntü: izleyici yalnız bunu okur.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Snapshot {
    pub tick: u64,
    pub width: u16,
    pub height: u16,
    /// width*height zemin (satır öncelikli).
    pub ground: Vec<Ground>,
    /// Ortak kaynak düzeyleri, karo başına 0..255 (orman ağaç yoğunluğu, tarla büyümesi vb.). width*height.
    pub growth: Vec<u8>,
    pub buildings: Vec<BuildingView>,
    pub people: Vec<PersonView>,
    pub weather: Weather,
    /// Son kronik satırları (en yeni sonda).
    pub chronicle_tail: Vec<String>,
    /// Tek tek hayvanlar.
    #[serde(default)]
    pub animals: Vec<AnimalView>,
    /// Ev yanı barınaklar (ahır, ağıl, kümes).
    #[serde(default)]
    pub shelters: Vec<ShelterView>,
    /// Kasaba kurumlarının görünür işaretleri (narh, mera kuralı).
    #[serde(default)]
    pub town: TownSignsView,
    /// Toprak/orman görünür durumu (hasat olgunluğundan ayrı, ekoloji kaynaklı).
    /// Eski anlık görüntülerde boş gelir; görüntü katmanı 255 (sağlıklı) varsayar.
    #[serde(default)]
    pub ecology: EcologyView,
    /// Karo koşulu: 0=yardiniz, 255=tam sağlıklı. Hasattan (growth) ayrı olarak
    /// yorgunluk, aşınma ve hasat maturitesini temsil eder. Görüntü katmanı
    /// 255 (sağlıklı) varsayımsal, eski anlık görüntüler uyumlu kalır.
    #[serde(default)]
    pub land_condition: Vec<u8>,
}

/// Zemin karosu başına toprak durumu; `255` tam sağlıklı, düşük değer yorgun.
/// Yalnız görüntü ipucudur; simülasyonun kayıt formatını etkilemez.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct EcologyView {
    /// Karo başına toprak sağlığı (0..255); boşsa sağlıklı sayılır.
    #[serde(default)]
    pub health: Vec<u8>,
    /// Son hava koşullarının nemi (0..255); kuru yazda düşük, yağışta yüksek.
    #[serde(default)]
    pub moisture: Vec<u8>,
}

/// Yürürlükteki narh ve mera düzeni (pazar ve mera levhaları, durum satırı için).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TownSignsView {
    /// Narhlar: (mal adı, tavan mı, akçe).
    pub narh: Vec<(String, bool, f32)>,
    /// Mera düzeni: 0 yok, 1 sürü sınırı, 2 otlak resmi.
    pub pasture_rule: u8,
    /// Mera bozulması, yüzde.
    pub pasture_wear: u8,
}

/// Ekrandaki bir hayvan. `species`: 0 koyun, 1 keçi, 2 sığır, 3 tavuk.
/// `form`: 0 erişkin dişi, 1 erişkin erkek, 2 öküz, 3 yavru.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct AnimalView {
    pub id: u32,
    pub species: u8,
    pub form: u8,
    /// Sahip hanenin ev yapısı (`u32::MAX`: evsiz/kasaba malı).
    pub building: u32,
    pub home_x: u16,
    pub home_y: u16,
    /// Gündüz otladığı (ya da öküzün sürdüğü) karo.
    pub day_x: u16,
    pub day_y: u16,
    /// Bugün meraya çıkıyor mu (kışın, karda ve tecritte ahırda kalır).
    pub out: bool,
    /// Gece barınakta mı.
    pub sheltered: bool,
    pub sick: bool,
    pub variant: u8,
    /// Meclisin aldığı kasaba boğası.
    #[serde(default)]
    pub town: bool,
}

/// Ev yanı barınak seviyeleri.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ShelterView {
    pub building: u32,
    pub ahir: u8,
    pub agil: u8,
    pub kumes: u8,
}

impl Snapshot {
    pub fn day(&self) -> u64 {
        self.tick / TICKS_PER_DAY as u64
    }
    pub fn minute_of_day(&self) -> u32 {
        (self.tick % TICKS_PER_DAY as u64) as u32
    }
    pub fn year(&self) -> u64 {
        self.tick / TICKS_PER_YEAR
    }
    /// 0 ilkbahar, 1 yaz, 2 sonbahar, 3 kış.
    pub fn season(&self) -> u32 {
        ((self.day() % DAYS_PER_YEAR as u64) / DAYS_PER_SEASON as u64) as u32
    }
}

// ============================================================================
// Faz M — Mülkiyet, parsel ve ikamet ortak sözleşme türleri (yalnız sona eklenir)
// ============================================================================

/// Monoton, yeniden kullanılmayan parsel kimliği.
pub type PlotId = u32;

/// Parsel arazi türü.
#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum PlotKind {
    Residential = 0,
    Field = 1,
    Pasture = 2,
    Forest = 3,
    Lake = 4,
    Waste = 5,
    PublicInfra = 6,
}

impl PlotKind {
    pub fn label(self) -> &'static str {
        match self {
            Self::Residential => "Konut",
            Self::Field => "Tarla",
            Self::Pasture => "Mera",
            Self::Forest => "Orman",
            Self::Lake => "Göl",
            Self::Waste => "Kıraç",
            Self::PublicInfra => "Kamu",
        }
    }
}

/// Tapu maliki referansı (mîrî meclis, hane, kişi veya göç/sürgün pasif hesabı).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum OwnerRef {
    Council,
    Household(u32),
    Person(u32),
    Absentee(u32),
}

impl Default for OwnerRef {
    fn default() -> Self {
        Self::Council
    }
}

/// Yapı/parsel görünür mülkiyet ve kullanım durumu.
#[repr(u8)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum TenureStatus {
    #[default]
    Miri = 0,
    Private = 1,
    Rented = 2,
    Squatter = 3,
    ForSale = 4,
    ForRent = 5,
    Common = 6,
    Public = 7,
}

/// Kişi/hane barınma biçimi (tapu sahipliğinden ayrıdır).
#[repr(u8)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum ResidenceKind {
    #[default]
    OwnRight = 0,
    Rented = 1,
    Guest = 2,
    Shack = 3,
    Outdoors = 4,
}

/// Salt okunur ikamet özeti (kişi kartı ve inceleme için).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResidenceView {
    pub kind: ResidenceKind,
    pub plot_id: Option<PlotId>,
    pub building_id: Option<u32>,
    pub owner_label: String,
}

/// Salt okunur parsel özeti (izleyici katmanı ve inceleme için).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlotView {
    pub id: PlotId,
    pub kind: PlotKind,
    pub owner: OwnerRef,
    pub tenure_status: TenureStatus,
    pub area_tiles: u16,
    pub door_x: u16,
    pub door_y: u16,
    pub building_id: Option<u32>,
    pub mortgaged: bool,
    pub listed_price_cents: Option<u64>,
    pub listed_rent_cents: Option<u64>,
}

/// Hane malvarlığı özeti (sıralamalar için): hayvan başları ve tapulu toprak.
/// Paylı (bölünmemiş miras) parseller hanenin payı oranında sayılır.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct HouseholdHoldings {
    /// Büyükbaş (sığır, öküz, inek, düve, buzağı).
    pub cattle: u32,
    /// Küçükbaş (koyun, keçi).
    pub small: u32,
    /// Kümes (tavuk, horoz).
    pub poultry: u32,
    /// Tapulu tarla sayısı (paylı ise pay oranı).
    pub fields: f32,
    /// Tapulu konut arsası sayısı (paylı ise pay oranı).
    pub house_plots: f32,
    /// Sahip olunan kışlık ot çayırı sayısı.
    pub meadows: u32,
    /// Tapulu toprağın karo alanı (tarla + konut + çayır parseli; paya göre).
    pub land_area: f32,
}

impl HouseholdHoldings {
    /// Hayvan birimi (büyükbaş eşdeğeri): sığır 1, koyun/keçi 0,15, tavuk 0,01.
    pub fn livestock_units(&self) -> f32 {
        self.cattle as f32 + 0.15 * self.small as f32 + 0.01 * self.poultry as f32
    }
    pub fn heads(&self) -> u32 {
        self.cattle + self.small + self.poultry
    }
}

//! Hane ambarları, üretim, hayvan sürüsü, fiyat keşfi ve ortak kaynaklar.
use crate::{
    bot::{consult, BotCtx, DecisionKind, HouseMem},
    person::{Interaction, Job, Person},
    sim::Laws,
    Weather,
};
use serde::{Deserialize, Serialize};
use std::ops::{Index, IndexMut};

pub const GOOD_COUNT: usize = 16;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Good {
    Grain = 0,
    Flour = 1,
    Bread = 2,
    Fish = 3,
    Wood = 4,
    Stone = 5,
    Tool = 6,
    // Parça 4: hayvancılık, zanaat zinciri ve kervan malları (0..7 değişmez).
    Milk = 7,
    Wool = 8,
    Meat = 9,
    Cloth = 10,
    Pottery = 11,
    CuredMeat = 12,
    Salt = 13,
    // Hayvancılık: tavuk yumurtası ve kışlık hayvan yemi (ot + saman).
    Egg = 14,
    Hay = 15,
}
use Good::*;

pub(crate) const ALL_GOODS: [Good; GOOD_COUNT] = [
    Grain, Flour, Bread, Fish, Wood, Stone, Tool, Milk, Wool, Meat, Cloth, Pottery, CuredMeat, Salt,
    Egg, Hay,
];
/// Yiyecek birimi başına kalori (1 birim ≈ 14 300 kcal); yeme sırası: çabuk bozulan önce.
pub(crate) const FOOD_KCAL: [(Good, f32); 8] = [
    (Good::Milk, 0.75),
    (Good::Fish, 1.00),
    (Good::Meat, 1.10),
    (Good::Egg, 0.90),
    (Good::Bread, FOOD_KCAL_BREAD),
    (Good::CuredMeat, 1.25),
    (Good::Flour, FLOUR_KCAL),
    (Good::Grain, 0.65),
];
const FOOD_KCAL_BREAD: f32 = 1.00;
/// Un kalorisi: tahıl (0,65) %80 una döner, kepek kalorinin ~%5'ini götürür.
const FLOUR_KCAL: f32 = 0.65 * 0.95 / (1.0 - BRAN_SHARE);
/// Öğütmede kepeğe ayrılan pay.
const BRAN_SHARE: f32 = 0.20;
/// Evde tahıl/un pişirmek için yiyecek birimi başına odun.
pub(crate) const COOK_WOOD: f32 = 0.08;
/// Tam bir tarlanın hasadı (tahıl birimi, 1 birim ≈ 2,7 kg buğday). Osmanlı çift-hanesi yılda
/// ~1,5-2 ton tahıl kaldırırdı; kalori korunduğu için verim yükseltildi (eskisi 185).
const HARVEST_PER_FIELD: f32 = 240.0;
/// Pastırma: tuzlanıp kurutulan etin kalorisi korunur (1 et ≈ 0,88 pastırma).
pub(crate) const CURED_YIELD: f32 = 1.10 / 1.25;
/// Alıcı hanenin kilerinde tutmak istediği yiyecek (gün).
const FOOD_COVER_DAYS: f32 = 4.0;
/// Kervanın getirdiği mallar (ithal paritesi).
const IMPORTABLE: [Good; 7] = [Salt, Tool, Grain, Cloth, Pottery, Wood, Stone];
/// Yiyecek dışı bir mala bir pazar gününde ayrılan kese payı.
const NONFOOD_SHARE: f32 = 0.20;
/// Fırında ekmek birimi başına odun.
pub(crate) const BAKE_WOOD: f32 = 0.05;

/// Bir iş gününün olağan verimi (birim): meslek kârı (`sim.rs`) ve ham mal maliyeti burada
/// birlikte tanımlanır.
pub(crate) const YIELD_GRAIN: f32 = 2.4;
pub(crate) const YIELD_WOOD: f32 = 2.6;
pub(crate) const YIELD_STONE: f32 = 2.3;
pub(crate) const YIELD_FISH: f32 = 2.0;
/// Değirmenin günde öğüttüğü tahıl ve fırının günde pişirdiği ekmek.
pub(crate) const MILL_BATCH: f32 = 13.0;
pub(crate) const BAKE_BATCH: f32 = 11.0;
/// Ekmek başına un (kalori korunumu) ve fırın odunu.
pub(crate) const BREAD_FLOUR: f32 = FOOD_KCAL_BREAD / FLOUR_KCAL;

pub(crate) const BASE: [f32; GOOD_COUNT] = [
    0.75, 0.95, 1.25, 0.90, 0.55, 0.44, 2.00, // 0..7
    0.85, 1.10, 1.45, 2.40, 1.75, 2.10, 0.85, // 7..14
    1.05, 0.12, // 14..16
];

impl Good {
    pub fn label(self) -> &'static str {
        match self {
            Grain => "tahıl",
            Flour => "un",
            Bread => "ekmek",
            Fish => "balık",
            Wood => "odun",
            Stone => "taş",
            Tool => "demir alet",
            Milk => "süt",
            Wool => "yün",
            Meat => "et",
            Cloth => "giysi",
            Pottery => "çömlek",
            CuredMeat => "kurutulmuş et",
            Salt => "tuz",
            Egg => "yumurta",
            Hay => "ot ve saman",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct Stock([f32; GOOD_COUNT]);
impl Index<Good> for Stock {
    type Output = f32;
    fn index(&self, g: Good) -> &f32 {
        &self.0[g as usize]
    }
}
impl IndexMut<Good> for Stock {
    fn index_mut(&mut self, g: Good) -> &mut f32 {
        &mut self.0[g as usize]
    }
}
impl Stock {
    pub(crate) fn take(&mut self, g: Good, wanted: f32) -> f32 {
        let got = self[g].min(wanted.max(0.));
        self[g] -= got;
        got
    }
    pub(crate) fn deposit(&mut self, stock: &mut Self) {
        for g in ALL_GOODS {
            self[g] += stock[g];
            stock[g] = 0.;
        }
    }
    pub fn food(&self) -> f32 {
        FOOD_KCAL.iter().map(|&(g, k)| k * self[g]).sum()
    }
    pub(crate) fn meal(&mut self, ration: f32) -> f32 {
        self.meal_quality(ration).0
    }
    /// Atölye girdisini (`keep`) koruyarak öğün: hane önce girdinin dışındaki yiyeceği yer,
    /// girdiye ancak öğün başka yoldan doymuyorsa el sürer (kasap etini, değirmenci tahılını,
    /// fırıncı ununu iş için saklar; açlık yine de önce gelir).
    pub(crate) fn meal_quality_keeping(&mut self, ration: f32, keep: &Self) -> (f32, f32) {
        let mut kept = Self::default();
        for g in [Grain, Flour, Meat] {
            let k = keep[g].min(self[g]).max(0.);
            kept[g] = k;
            self[g] -= k;
        }
        let (mut got, mut rich) = self.meal_quality(ration);
        for g in [Grain, Flour, Meat] {
            self[g] += kept[g];
        }
        if got < ration - 0.0001 {
            let (g2, r2) = self.meal_quality(ration - got);
            got += g2;
            rich += r2;
        }
        (got, rich)
    }
    /// Öğün: (alınan kalori, bunun besleyici yiyecekten — et, süt, yumurta, balık, pastırma —
    /// gelen kısmı).
    pub(crate) fn meal_quality(&mut self, ration: f32) -> (f32, f32) {
        // Çabuk bozulanlar önce yenir; kurutulmuş et ve tahıl kış için saklanır.
        let mut got = 0.;
        let mut rich = 0.;
        for (g, kcal) in FOOD_KCAL {
            let rem = (ration - got).max(0.);
            if rem <= 0.0001 {
                break;
            }
            if matches!(g, Flour | Grain) {
                // Tahıl ve un evde pişirilerek yenir (bulgur, çorba, yufka): ocak odun ister.
                // Odun yetmeyen kısım çiğ ya da ıslatılarak yenir, yarı kalori verir.
                let cookable = (self[Wood] / COOK_WOOD).max(0.);
                let cooked = self.take(g, (rem / kcal).min(cookable / kcal)) * kcal;
                self.take(Wood, cooked * COOK_WOOD);
                got += cooked;
                let rem = (ration - got).max(0.);
                got += self.take(g, rem / (kcal * 0.5)) * kcal * 0.5;
            } else {
                let k = self.take(g, rem / kcal) * kcal;
                got += k;
                if matches!(g, Milk | Fish | Meat | Egg | CuredMeat) {
                    rich += k;
                }
            }
        }
        (got, rich)
    }
    pub(crate) fn spoil_with(&mut self, members: usize, winter: bool) -> (bool, bool) {
        let m = members.max(1) as f32;
        let has_pottery = self[Pottery] >= 0.30 * m;
        let has_salt = self[Salt] >= 0.12 * m;
        let has_cloth = self[Cloth] >= 0.35 * m;
        // Çömlek ambar çürümesini %30 azaltır; tuz ek %10 koruma sağlar.
        let mul = if has_pottery { 0.70 } else { 1.0 } * if has_salt { 0.90 } else { 1.0 };
        for (g, loss) in [
            (Milk, 0.36),
            (Fish, 0.32),
            (Egg, 0.05),
            (Hay, 0.004),
            (Meat, 0.24),
            (Bread, 0.20),
            (Flour, 0.042),
            (Grain, 0.012),
            (CuredMeat, 0.010),
        ] {
            self[g] *= 1. - loss * mul;
        }
        if has_salt {
            self.take(Salt, 0.004 * m);
        }
        // Dayanıklı tüketim mallarının doğal aşınması (giysi ve çömlek).
        let cloth_wear = if winter { 0.011 } else { 0.007 } * m;
        self.take(Cloth, cloth_wear);
        self.take(Pottery, 0.004 * m);
        (has_cloth, has_pottery)
    }
    pub(crate) fn new(members: usize) -> Self {
        let n = members as f32;
        Self([
            n * 16.,
            n * 1.5,
            n * 2.,
            0.,
            n * 2.2,
            4.,
            2.,
            n * 0.4,
            0.6,
            n * 0.3,
            n * 0.55,
            n * 0.42,
            0.,
            n * 0.20,
            0.,
            0.,
        ])
    }
}

pub const DEFAULT_HOME_CAPACITY: usize = 8;

#[derive(Default, Serialize, Deserialize)]
pub(crate) struct Household {
    pub stock: Stock,
    pub coins: u64,
    pub members: usize,
    pub crop: f32,
    pub warm: bool,
    pub hardship: u32,
    pub wage: f32,
    pub crafts: [usize; 7],
    /// Parça 4 üretim mesleği günlük sayaçları (`[çoban, dokumacı, çömlekçi, kasap]`).
    #[serde(default)]
    pub ext_crafts: [usize; 4],
    #[serde(default)]
    pub has_cloth: bool,
    #[serde(default)]
    pub has_pottery: bool,
    /// `map.buildings` içindeki gerçek yapı indeksi.
    #[serde(default)]
    pub building_id: usize,
    /// Varsa `map.fields` içindeki tarla parseli indeksi.
    #[serde(default)]
    pub field_id: Option<usize>,
    /// Hane kapasitesi (varsayılan 8).
    #[serde(default = "default_capacity")]
    pub capacity: usize,
    /// Hane bot hafızası (256 B, kalıcı).
    pub bot_mem: HouseMem,
    /// Bot ayar genomu (≤16 parametre) ve sayısı.
    pub bot_params: [f32; 16],
    pub bot_nparams: u8,
    /// Faz 1 (O3): tarla hazırlık/gübreleme/bakım düzeyi (0..=1; hasat verimini artırır).
    #[serde(default)]
    pub field_prep: f32,
    /// Faz 1 (O4): hane yerleşim normu (-1..=+1; eksi gelin tarafı, artı damat tarafı).
    #[serde(default)]
    pub residence_norm: f32,
    /// Faz 1 (O11/SF10): konut taban alanı (m², Kohler vd. 2017 ev büyüklüğü Gini'si).
    #[serde(default = "default_floor_area")]
    pub floor_area_sqm: f32,
    /// Faz M: yeniden kullanılmayan monoton hane kimliği (iktisadi kimlik).
    #[serde(default)]
    pub house_id: u32,
    /// Faz M: hanenin barınma adresi (tapu mülkiyetinden ayrıdır).
    #[serde(default)]
    pub residence: Option<crate::property::Residence>,
    /// Faz M: hanenin kuşaktan öğrendiği miras normu.
    #[serde(default)]
    pub inheritance_norm: crate::sim::InheritanceNorm,
    /// Faz M: 60 günlük kayan net geçim geliri (12 × 5 günlük kova, kuruş).
    #[serde(default)]
    pub income_60d_ring: [u64; 12],
    #[serde(default)]
    pub income_last_bucket: u64,
    /// Faz M: 60 günlük vadesi gelen kira (kuruş, kira/gelir oranı için).
    #[serde(default)]
    pub rent_due_60d_ring: [u64; 12],
    #[serde(default)]
    pub rent_paid_60d_ring: [u64; 12],
    /// Faz M: 60 günlük net toprak geliri (kira + yarıcılık payı, kuruş).
    #[serde(default)]
    pub land_income_60d_ring: [u64; 12],
    /// Faz M: son kiracı tahliye/başvuru bekleme günü.
    #[serde(default)]
    pub housing_cooldown_until: u64,
    /// Hayvancılık: kalan kış için gereken ek ot/saman (pazar talebi).
    #[serde(default)]
    pub fodder_need: f32,
    /// Tarlası olan hanenin gelecek hasada kadar yiyeceği tahıl (ambar payı).
    #[serde(default)]
    pub grain_reserve: f32,
    /// Hanenin hayvan fiyatı beklentisi (tür başına endeks, uyarlanır).
    #[serde(default)]
    pub lv_expect: [f32; 4],
    /// Ev düzeyi (1 tek göz kerpiç .. 6 konak; 0: henüz atanmadı) ve bakımsız geçen yıl.
    #[serde(default)]
    pub house_level: u8,
    /// Tarla toprağının yorgunluğu (0 dinç … 0.65 tükenmiş): üst üste ekim ve kuraklık
    /// yorar; nadas, kış ve hanenin hayvan gübresi onarır. Ürün büyümesini düşürür.
    #[serde(default)]
    pub soil_fatigue: f32,
    #[serde(default)]
    pub house_neglect: u8,
    /// Ev büyütmek için biriktirilen odun/taş hedefi (pazar talebine eklenir).
    #[serde(default)]
    pub dwell_wood: f32,
    #[serde(default)]
    pub dwell_stone: f32,
    /// Ev için ayrılmış (ocağa gitmeyen) odun ve taş yığını.
    #[serde(default)]
    pub dwell_store: [f32; 2],
    /// Kış başında ambardaki ot: "kışlatabildiğin kadar otlat" kuralının ölçüsü.
    #[serde(default)]
    pub hay_at_winter: f32,
    /// Hayvancılık: tarlayı süren çift gücü (0 yok, 1 eğitimli öküz çifti).
    #[serde(default)]
    pub draft: f32,
    /// Hayvancılık: barınak (ahır/ağıl/kümes) yapımı için gereken odun ve taş.
    #[serde(default)]
    pub build_wood: f32,
    #[serde(default)]
    pub build_stone: f32,
    /// Hayvancılık: yetişkin emeğinin hayvan bakımına (sağım, ahır, yem taşıma) giden payı.
    #[serde(default)]
    pub care_share: f32,
    /// Hayvancılık: geçmiş kışlarda yemi tükenmiş hanenin fazladan ayırdığı pay (öğrenilmiş temkin).
    #[serde(default)]
    pub hay_caution: f32,
    /// Kayan tahıl net satış miktarı (narh satıcı hanesini tarla sahibi yerine gerçek satıcıdan ölçmek için).
    #[serde(default)]
    pub grain_net_sold: f32,
}

fn default_capacity() -> usize {
    DEFAULT_HOME_CAPACITY
}
fn default_floor_area() -> f32 {
    45.0
}

impl Household {
    /// Toprak verimliliği (1 dinç … 0.35 tükenmiş).
    pub fn soil_fertility(&self) -> f32 {
        1.0 - self.soil_fatigue.clamp(0.0, 0.65)
    }
    /// Toprak yorgunluğunun ürün büyümesine çarpanı (tükenmiş toprakta ~0.7).
    pub fn soil_yield_mul(&self) -> f32 {
        1.0 - 0.45 * self.soil_fatigue.clamp(0.0, 0.65)
    }
    pub fn with_building(building_id: usize, field_id: Option<usize>) -> Self {
        Self {
            building_id,
            field_id,
            capacity: DEFAULT_HOME_CAPACITY,
            floor_area_sqm: default_floor_area(),
            ..Self::default()
        }
    }

    /// Ev boşaldığında sakin/stok/bot durumunu sıfırlar ama yapı, taban alanı ve tarla bağlarını korur.
    pub fn clear_occupants(&mut self) {
        let (building_id, field_id, capacity, floor_area_sqm, house_id) = (
            self.building_id,
            self.field_id,
            self.capacity,
            self.floor_area_sqm,
            self.house_id,
        );
        *self = Self {
            building_id,
            field_id,
            capacity,
            floor_area_sqm,
            house_id,
            residence: None,
            ..Self::default()
        };
    }

    pub fn residence_kind(&self) -> crate::ResidenceKind {
        self.residence
            .map(|r| r.kind())
            .unwrap_or(crate::ResidenceKind::OwnRight)
    }

    pub fn is_outdoors(&self) -> bool {
        matches!(self.residence, Some(crate::property::Residence::Outdoors { .. }))
    }

    /// Ev basamağından (1..=6) gerçek barınma kapasitesini günceller.
    pub fn sync_capacity_from_level(&mut self) {
        if self.house_level > 0 {
            self.capacity = crate::sim::laws::dwelling::level_capacity(self.house_level) as usize;
        }
    }

    fn sync_ring_bucket(&mut self, day: u64) {
        let bucket = day / 5;
        if bucket <= self.income_last_bucket {
            return;
        }
        let steps = (bucket - self.income_last_bucket).min(12);
        for s in 1..=steps {
            let idx = ((self.income_last_bucket + s) % 12) as usize;
            self.income_60d_ring[idx] = 0;
            self.rent_due_60d_ring[idx] = 0;
            self.rent_paid_60d_ring[idx] = 0;
            self.land_income_60d_ring[idx] = 0;
        }
        self.income_last_bucket = bucket;
    }

    pub fn record_livelihood_income(&mut self, day: u64, cents: u64) {
        if cents == 0 {
            return;
        }
        self.sync_ring_bucket(day);
        let idx = ((day / 5) % 12) as usize;
        self.income_60d_ring[idx] = self.income_60d_ring[idx].saturating_add(cents);
    }

    pub fn record_land_income(&mut self, day: u64, cents: u64) {
        if cents == 0 {
            return;
        }
        self.sync_ring_bucket(day);
        let idx = ((day / 5) % 12) as usize;
        self.land_income_60d_ring[idx] = self.land_income_60d_ring[idx].saturating_add(cents);
        self.income_60d_ring[idx] = self.income_60d_ring[idx].saturating_add(cents);
    }

    pub fn record_rent_due(&mut self, day: u64, due_cents: u64, paid_cents: u64) {
        self.sync_ring_bucket(day);
        let idx = ((day / 5) % 12) as usize;
        self.rent_due_60d_ring[idx] = self.rent_due_60d_ring[idx].saturating_add(due_cents);
        self.rent_paid_60d_ring[idx] = self.rent_paid_60d_ring[idx].saturating_add(paid_cents);
    }

    pub fn income_60d(&self, day: u64) -> u64 {
        let bucket = day / 5;
        if bucket.saturating_sub(self.income_last_bucket) >= 12 {
            return 0;
        }
        let stale = bucket.saturating_sub(self.income_last_bucket);
        let mut sum = 0u64;
        for i in 0..12 {
            let age = (self.income_last_bucket + 12 - i as u64) % 12;
            if age + stale < 12 {
                sum = sum.saturating_add(self.income_60d_ring[i]);
            }
        }
        sum
    }

    pub fn rent_due_60d(&self, day: u64) -> u64 {
        let bucket = day / 5;
        if bucket.saturating_sub(self.income_last_bucket) >= 12 {
            return 0;
        }
        let stale = bucket.saturating_sub(self.income_last_bucket);
        let mut sum = 0u64;
        for i in 0..12 {
            let age = (self.income_last_bucket + 12 - i as u64) % 12;
            if age + stale < 12 {
                sum = sum.saturating_add(self.rent_due_60d_ring[i]);
            }
        }
        sum
    }

    pub fn land_income_60d(&self, day: u64) -> u64 {
        let bucket = day / 5;
        if bucket.saturating_sub(self.income_last_bucket) >= 12 {
            return 0;
        }
        let stale = bucket.saturating_sub(self.income_last_bucket);
        let mut sum = 0u64;
        for i in 0..12 {
            let age = (self.income_last_bucket + 12 - i as u64) % 12;
            if age + stale < 12 {
                sum = sum.saturating_add(self.land_income_60d_ring[i]);
            }
        }
        sum
    }
}

#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Resource {
    amount: f32,
    capacity: f32,
    rate: f32,
    seed_bank: f32,
}
impl Resource {
    pub fn new(capacity: f32, rate: f32) -> Self {
        Self {
            amount: capacity * 0.92,
            capacity,
            rate,
            seed_bank: capacity * 0.015,
        }
    }
    pub fn new_at(capacity: f32, rate: f32, amount: f32, seed_bank: f32) -> Self {
        Self {
            amount: amount.clamp(seed_bank, capacity),
            capacity,
            rate,
            seed_bank,
        }
    }
    pub fn amount(&self) -> f32 {
        self.amount
    }
    pub fn capacity(&self) -> f32 {
        self.capacity
    }
    pub fn set_capacity(&mut self, capacity: f32) {
        self.capacity = capacity.max(self.seed_bank + 1.0);
        if self.amount > self.capacity {
            // Otlak daralırsa aşırı otlatma sürüyü yavaşça kapasiteye çeker.
            self.amount = (self.amount * 0.96).max(self.capacity);
        }
    }
    pub fn level(&self) -> f32 {
        (self.amount / self.capacity.max(1.0)).clamp(0., 1.)
    }
    pub fn add(&mut self, delta: f32) {
        self.amount = (self.amount + delta).clamp(self.seed_bank, self.capacity);
    }
    pub fn take_raw(&mut self, wanted: f32) -> f32 {
        let got = (self.amount - self.seed_bank).max(0.).min(wanted.max(0.));
        self.amount -= got;
        got
    }
    pub fn harvest(&mut self, wanted: f32) -> f32 {
        self.harvest_capped(wanted, None)
    }
    fn harvest_capped(&mut self, wanted: f32, cap: Option<f32>) -> f32 {
        let got = (self.amount - self.seed_bank)
            .max(0.)
            .min(wanted.max(0.) * self.level())
            .min(cap.unwrap_or(f32::INFINITY));
        self.amount -= got;
        got
    }
    /// Bireysel hayvanlardan türeyen gösterge (hayvancılık yasası yazar).
    pub(crate) fn mirror(&mut self, amount: f32, capacity: f32) {
        self.capacity = capacity.max(1.0);
        self.amount = amount.max(0.0);
    }
    pub fn renew(&mut self, factor: f32) {
        self.amount = (self.amount + self.rate * factor * self.amount * (1. - self.level()))
            .clamp(self.seed_bank, self.capacity);
    }
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Economy {
    pub forest: Resource,
    pub fish: Resource,
    #[serde(default = "default_livestock")]
    pub livestock: Resource,
    pub price: [f32; GOOD_COUNT],
    pub trades: u64,
    pub work_days: u64,
    pub winter_hunger: f64,
    pub other_hunger: f64,
    pub winter_samples: u64,
    pub other_samples: u64,
    pub output: [f64; GOOD_COUNT],
    pub wage: f32,
    /// Faz 1 (O2): çalışan yetişkin sayısının yavaş hareketli ortalaması (Kara Veba emek kıtlığı tabanı).
    #[serde(default = "default_labor_ema")]
    pub labor_ema: f32,
    /// Bir iş gününün piyasa değeri (meslek katma değerlerinin ortalaması, sabah güncellenir).
    #[serde(default)]
    pub labor_value: f32,
    /// Dış dünyanın fiyat düzeyi (Hume: dışarıdaki akçe bolluğu); kervan bu düzeyle alıp satar.
    #[serde(default = "default_world_level")]
    pub world_level: f32,
    /// Fiyat beklentisi: her malın yakın geçmiş fiyatının yavaş ortalaması (uyarlanır beklenti).
    #[serde(default)]
    pub expect: [f32; GOOD_COUNT],
    /// Faz 1 (O2): emek kıtlığı ücret çarpanı (`0.82..=1.80`, normalde ~1.0).
    #[serde(default = "default_wage_mul")]
    pub wage_multiplier: f32,
    /// Mevsimsel iklim anomalisi (çan dağılımı `[-2.4, +2.4]`: kuraklık / sert kış / bolluk).
    #[serde(default)]
    pub season_anomaly: f32,
    /// Toprak duyarlılığı: kuraklık/aşırı kullanım ve iyileşme (bkz. `ecology`).
    /// Eski kayıtlar için varsayılan değerlerle geriye uyumludur.
    #[serde(default)]
    pub land: crate::ecology::LandCondition,
}

fn default_livestock() -> Resource {
    Resource::new_at(82.0, 0.048, 38.0, 6.0)
}
fn default_world_level() -> f32 {
    1.0
}

fn default_labor_ema() -> f32 {
    0.0
}
fn default_wage_mul() -> f32 {
    1.0
}

impl Default for Economy {
    fn default() -> Self {
        Self {
            forest: Resource::new(3400., 0.068),
            // Faz 1 (O3): gerçekçi göl taşıma kapasitesi (balıkçılık tüm işgücünü yutmasın).
            fish: Resource::new(2200., 0.062),
            livestock: default_livestock(),
            price: BASE,
            trades: 0,
            work_days: 0,
            winter_hunger: 0.,
            other_hunger: 0.,
            winter_samples: 0,
            other_samples: 0,
            output: [0.; GOOD_COUNT],
            wage: 0.,
            labor_ema: 0.0,
            labor_value: 0.,
            world_level: 1.0,
            expect: BASE,
            wage_multiplier: 1.0,
            season_anomaly: 0.0,
            land: crate::ecology::LandCondition::default(),
        }
    }
}
impl Economy {
    pub fn is_drought(&self, season: u32) -> bool {
        (season == 1 || season == 2) && self.season_anomaly >= 1.35
    }
    pub fn is_severe_winter(&self, season: u32) -> bool {
        season == 3 && self.season_anomaly <= -1.35
    }
    pub fn is_spring_frost(&self, season: u32) -> bool {
        season == 0 && self.season_anomaly <= -1.35
    }
    pub fn crop_yield_mul(&self, season: u32) -> f32 {
        if self.is_drought(season) {
            (1.0 - (self.season_anomaly - 0.80) * 0.42).clamp(0.28, 0.78)
        } else if self.is_spring_frost(season) {
            (1.0 - (-self.season_anomaly - 0.80) * 0.35).clamp(0.40, 0.82)
        } else if season <= 2 && self.season_anomaly > -0.6 && self.season_anomaly < 0.8 {
            (1.0 + 0.08 * (0.4 - (self.season_anomaly - 0.1).abs()).max(0.0)).clamp(0.92, 1.12)
        } else {
            (1.0 - self.season_anomaly.abs() * 0.06).clamp(0.84, 1.05)
        }
    }
    pub fn fish_yield_mul(&self, season: u32) -> f32 {
        if self.is_severe_winter(season) {
            0.18
        } else if self.is_drought(season) {
            0.50
        } else {
            1.0
        }
    }
    /// Bot API v1 için ilk 7 mal fiyatı.
    pub fn base_prices_7(&self) -> [f32; 7] {
        [
            self.price[0],
            self.price[1],
            self.price[2],
            self.price[3],
            self.price[4],
            self.price[5],
            self.price[6],
        ]
    }
    pub fn base_output_7(&self) -> [f64; 7] {
        [
            self.output[0],
            self.output[1],
            self.output[2],
            self.output[3],
            self.output[4],
            self.output[5],
            self.output[6],
        ]
    }
    pub fn ext_output_7(&self) -> [f64; 7] {
        [
            self.output[7],
            self.output[8],
            self.output[9],
            self.output[10],
            self.output[11],
            self.output[12],
            self.output[13],
        ]
    }
    /// Faz 1 (O2): çalışan işgücündeki ani daralmayı (ör. salgın ölümü) ölçer ve ücret çarpanını günceller.
    pub fn update_labor_scarcity(&mut self, active_workers: f32) {
        let w = active_workers.max(6.0);
        if self.labor_ema <= 0.1 {
            self.labor_ema = w;
            self.wage_multiplier = 1.0;
            return;
        }
        // Yavaş ~4 yıllık hareketli ortalama: salgın sonrası emek kıtlığı 2–4 yıl ücretleri yukarı taşır (Alfani 2021).
        self.labor_ema += 0.0045 * (w - self.labor_ema);
        let ratio = (self.labor_ema / w).clamp(0.80, 1.85);
        self.wage_multiplier = ratio.powf(1.05).clamp(0.82, 1.80);
    }

    pub fn grow(&mut self, homes: &mut [Household], season: u32, weather: Weather) {
        let wet = matches!(weather, Weather::Rain | Weather::Storm);
        // Toprak duyarlılığı: ekili tarla oranı gerçek kullanım baskısıdır;
        // olgunluk/crop'tan bağımsız, yalnız ecology modülünde işlenir.
        let cultivated = homes
            .iter()
            .filter(|h| h.members > 0 && h.field_id.is_some() && h.crop > 0.0)
            .count();
        let pressure = cultivated as f32 / homes.len().max(1) as f32;
        self.land.step(season, weather, pressure);
        self.forest.renew(if season == 3 {
            0.52
        } else if wet {
            1.2
        } else {
            1.
        });
        let fish_mul = self.fish_yield_mul(season);
        let crop_mul = self.crop_yield_mul(season);
        self.fish.renew((if season == 3 { 0.64 } else { 1. }) * fish_mul);
        // Hayvan sürüsü otlak taşıma kapasitesine göre mevsimsel büyür; karlı kışta otlak kapanıp zayiat verir.
        let herd_factor = match season {
            0 => (if wet { 1.35 } else { 1.15 }) * crop_mul.max(0.65),
            1 => 1.05 * crop_mul.max(0.55),
            2 => 0.72,
            _ => if weather == Weather::Snow || self.is_severe_winter(season) { 0.0 } else { 0.25 },
        };
        // Sürü artık tek tek hayvanlardan oluşur (hayvancılık yasası); bu gösterge yalnız yansıtılır.
        let _ = herd_factor;
        let winter = season == 3;
        for h in homes {
            if h.field_id.is_some() {
                match season {
                    0 | 1 if h.crop > 0. => {
                        let base_grow = if wet { 0.040 } else { 0.022 };
                        let delta = base_grow * crop_mul * h.soil_yield_mul()
                            - if self.is_drought(season) || self.is_spring_frost(season) { 0.010 } else { 0.0 };
                        h.crop = (h.crop + delta).clamp(0.0, 1.0);
                    }
                    3 => h.crop = 0.,
                    _ => {}
                }
                h.field_prep = (h.field_prep - 0.004).max(0.0);
            } else {
                h.crop = 0.;
                h.field_prep = 0.;
            }
            if h.members > 0 {
                let (has_cloth, has_pottery) = h.stock.spoil_with(h.members, winter);
                h.has_cloth = has_cloth;
                h.has_pottery = has_pottery;
            } else {
                h.has_cloth = false;
                h.has_pottery = false;
            }
            h.grain_net_sold *= 0.96;
        }
    }
    pub fn work(
        &mut self,
        p: &mut Person,
        h: &mut Household,
        season: u32,
        weather: Weather,
        cap: Option<f32>,
        craft_mul: f32,
    ) -> (f32, f32) {
        let job = p.job;
        if job == Job::Rest {
            return (0., 0.);
        }
        let skill = &mut p.skills[job as usize];
        let tool = h.stock.take(Tool, 0.012) / 0.012;
        let burnout = if p.needs.fun < 0.25 { 0.85 } else { 1.0 };
        let effort = (0.67 + 0.30 * p.personality.diligence + 0.43 * *skill)
            * (0.58 + 0.42 * p.needs.health)
            * (1. + 0.15 * tool)
            * burnout
            * craft_mul
            * (1. - h.care_share);
        let (g, amount) = match job {
            // Faz 1 (O3): Tarıma yıl boyu gerçekçi iş (sürme, ekim, çapa, gübreleme, çok günlü hasat/harman, kış bakımı).
            Job::Farm => match season {
                0 => {
                    // İlkbahar: sürme, ekim ve gübreleme.
                    // Çift gücü: öküz çifti sabanı derin ve geniş sürer; çiftsiz hane çapayla eker.
                    let plough = 0.80 + 0.30 * h.draft;
                    if h.crop <= 0.01 {
                        h.crop = ((0.14 + 0.06 * effort + 0.10 * h.field_prep) * plough).min(0.45);
                        h.field_prep = (h.field_prep + 0.05 * effort * plough).min(1.0);
                        (Grain, 0.55 * effort)
                    } else {
                        h.crop = (h.crop + 0.044 * effort * plough).min(0.95);
                        h.field_prep = (h.field_prep + 0.045 * effort * plough).min(1.0);
                        (Grain, 0.65 * effort)
                    }
                }
                1 => {
                    // Yaz: çapa, sulama ve erken ürün bakımı (kışlık ot, emeği ve azığıyla ayrıca biçilir).
                    if h.crop > 0.01 {
                        h.crop = (h.crop + 0.046 * effort).min(1.0);
                    } else {
                        h.crop = (0.20 + 0.06 * effort).min(0.55);
                    }
                    h.field_prep = (h.field_prep + 0.03 * effort).min(1.0);
                    (Grain, 0.78 * effort * (0.85 + 0.25 * h.field_prep))
                }
                2 => {
                    // Sonbahar: çok günlü hasat ve harman; hasat bitince anız sürme ve gübreleme.
                    if h.crop > 0.03 {
                        let slice = (0.20 + 0.12 * effort).min(h.crop);
                        h.crop = (h.crop - slice).max(0.0);
                        let q = slice
                            * HARVEST_PER_FIELD
                            * self.crop_yield_mul(season)
                            * (0.85 + 0.28 * h.field_prep)
                            * (0.88 + 0.12 * effort);
                        // Harmandan saman: kışlık hayvan yemi.
                        h.stock[Hay] += q * 0.12;
                        (Grain, q)
                    } else {
                        h.field_prep = (h.field_prep + 0.08 * effort * (0.80 + 0.30 * h.draft)).min(1.0);
                        (Grain, 0.55 * effort)
                    }
                }
                _ => {
                    // Kış: gübre hazırlığı, ahır/alet onarımı ve bakım (donmuş tarladan taze ürün azdır;
                    // kış beslenmesi sonbahar ambarına dayanır).
                    h.field_prep = (h.field_prep + 0.085 * effort).min(1.0);
                    if h.stock[Wood] >= 0.08 {
                        h.stock.take(Wood, 0.08);
                        h.stock[Tool] += 0.040 * effort;
                    }
                    (Grain, 0.18 * effort * (0.85 + 0.25 * h.field_prep))
                }
            },
            Job::Wood => (
                Wood,
                self.forest
                    .harvest_capped((2.4 + 0.5 * p.personality.risk) * effort, cap),
            ),
            Job::Fish => (
                Fish,
                self.fish.harvest_capped(
                    (if season == 3 { 0.85 } else { 2.05 })
                        * effort
                        * self.fish_yield_mul(season)
                        * if weather == Weather::Storm { 0.45 } else { 1. },
                    cap,
                ),
            ),
            Job::Quarry => (Stone, YIELD_STONE * effort),
            Job::Mill => {
                // Öğütme: tahılın %80'i un, %20'si kepek (hayvan yemi). Kalori korunur, kepek
                // tahıl kalorisinin yaklaşık %5'ini götürür.
                let grain = h.stock.take(Grain, MILL_BATCH * effort);
                h.stock[Hay] += grain * BRAN_SHARE;
                (Flour, grain * (1. - BRAN_SHARE))
            }
            Job::Bake => {
                // Fırın: ekmek undaki kaloriyi aşmaz (1 ekmek = 1,30 un); toplu pişirdiği için
                // ekmek başına evdeki ocaktan az odun yakar.
                let flour_per = BREAD_FLOUR;
                let batch = (BAKE_BATCH * effort)
                    .min(h.stock[Flour] / flour_per)
                    .min(h.stock[Wood] / BAKE_WOOD);
                h.stock.take(Flour, batch * flour_per);
                h.stock.take(Wood, batch * BAKE_WOOD);
                (Bread, batch)
            }
            Job::Smith => {
                let batch = (1.55 * effort)
                    .min(h.stock[Stone] / 1.3)
                    .min(h.stock[Wood] / 0.43);
                h.stock.take(Stone, 1.3 * batch);
                h.stock.take(Wood, 0.43 * batch);
                (Tool, batch)
            }
            Job::Rest => unreachable!(),
        };
        *skill += (1. - *skill)
            * if p.age_days < 18 * crate::DAYS_PER_YEAR {
                0.024
            } else {
                0.010
            };
        p.inventory[g] += amount;
        p.law.tally.work_days += 1;
        p.law.tally.output_cents += (amount.max(0.) * self.price[g as usize] * 100.) as u64;
        self.output[g as usize] += f64::from(amount);
        self.work_days += 1;
        // Ücret, hanenin mevcut akçesinden ödenir (stoktan para yaratılmaz) ve emek kıtlığıyla ölçeklenir (O2).
        let wage_base = if job == Job::Farm { amount.max(1.4) } else { amount };
        let raw_wage = ((8. + wage_base.min(10.) * 6. * self.price[g as usize]) * self.wage_multiplier) as u64;
        let wage = raw_wage.min(h.coins / 8);
        h.coins -= wage;
        p.coins += wage;
        (wage as f32 / 100., amount)
    }

    /// Atölyenin işleyeceği girdi stoku (yiyecek sayılan girdiler için).
    pub(crate) fn workshop_input(h: &Household, g: Good) -> f32 {
        match g {
            Grain => h.crafts[Job::Mill as usize] as f32 * 15.,
            Flour => h.crafts[Job::Bake as usize] as f32 * 16.,
            Meat => h.ext_crafts[3] as f32 * 4.5,
            _ => 0.,
        }
    }

    pub(crate) fn household_target(h: &Household, g: Good, winter: bool) -> f32 {
        let n = h.members as f32;
        // Barakadaki hane bir sonraki iyileştirmeye yetecek odun ve taşı satmaz.
        let shack = matches!(h.residence, Some(crate::property::Residence::Shack { .. }));
        use crate::sim::laws::property::{SHACK_UPGRADE_STONE, SHACK_UPGRADE_WOOD};
        match g {
            Grain => (n * 2.7).max(h.grain_reserve) + h.crafts[Job::Mill as usize] as f32 * 15.,
            Flour => n * 0.21 + h.crafts[Job::Bake as usize] as f32 * 16.,
            Bread => n * 0.95,
            Fish => n * 0.68,
            Wood => {
                (if winter { n * 0.58 + 1.2 } else { n * 0.32 })
                    + h.crafts[Job::Bake as usize] as f32 * 2.4
                    + h.crafts[Job::Smith as usize] as f32
                    + h.ext_crafts[2] as f32 * 1.4
                    + h.ext_crafts[3] as f32 * 0.6
                    + h.build_wood
                    + (h.dwell_wood - h.dwell_store[0]).max(0.)
                    + if shack { SHACK_UPGRADE_WOOD * 0.5 + 1.5 } else { 0. }
            }
            Stone => {
                0.36
                    + h.crafts[Job::Smith as usize] as f32 * 2.9
                    + h.ext_crafts[2] as f32 * 2.4
                    + h.build_stone
                    + (h.dwell_stone - h.dwell_store[1]).max(0.)
                    + if shack { SHACK_UPGRADE_STONE * 0.5 } else { 0. }
            }
            Tool => n * 0.16 + 0.3,
            Milk => n * 0.45,
            Wool => 0.55 + h.ext_crafts[1] as f32 * 4.5,
            Meat => n * 0.35 + h.ext_crafts[3] as f32 * 4.5,
            Cloth => if winter { n * 0.92 } else { n * 0.68 },
            Pottery => n * 0.58,
            CuredMeat => if winter { n * 0.62 } else { n * 0.36 },
            Salt => n * 0.16 + h.ext_crafts[3] as f32 * 0.4,
            Egg => n * 0.12,
            // Kışlık yem: hayvanların kalan kış ihtiyacı (hayvancılık yasası günceller).
            Hay => h.fodder_need,
        }
    }

    /// Kâr çekimi: işin kazancı / ortalama iş günü oranından meslek puanına katkı. Logaritmik ve
    /// doygun: iki kat kazanç belirgin, on kat kazanç daha da belirgin ama sınırsız değil.
    pub(crate) fn profit_pull(ratio: f32) -> f32 {
        0.30 * (0.8 * ratio.max(0.01).ln()).tanh()
    }

    /// Malın beklenen (yakın geçmiş ortalama) fiyatı; meslek seçiminde "pahalı mı" ölçüsü.
    pub(crate) fn expected_price(&self, g: Good) -> f32 {
        let e = self.expect[g as usize];
        if e > 0. { e } else { self.price[g as usize] }
    }

    /// Gündelikçinin bir günlük ücreti (eski akçe); emek kıtlığıyla değişir.
    pub(crate) fn day_wage(&self) -> f32 {
        0.42 * self.wage_multiplier
    }

    pub(crate) fn input_cost_of(&self, g: Good) -> f32 {
        self.input_cost(g)
    }

    /// Satıcının birim girdi maliyeti (bugünkü fiyatlarla); ham mal için sıfır.
    fn input_cost(&self, g: Good) -> f32 {
        let p = |x: Good| self.price[x as usize];
        match g {
            Bread => BREAD_FLOUR * p(Flour) + BAKE_WOOD * p(Wood),
            Flour => (p(Grain) - BRAN_SHARE * p(Hay)) / (1. - BRAN_SHARE),
            Tool => 1.3 * p(Stone) + 0.43 * p(Wood),
            CuredMeat => (p(Meat) + 0.25 * p(Wood) + 0.15 * p(Salt)) / CURED_YIELD,
            // Ham mal: bir gündelikçi gününün ücreti / günlük verim (emeğin fırsat maliyeti).
            Grain => self.day_wage() / YIELD_GRAIN,
            Wood => self.day_wage() / YIELD_WOOD,
            Fish => self.day_wage() / YIELD_FISH,
            Stone => self.day_wage() / YIELD_STONE,
            // Hayvan ürünü: çobanlık/sağım/kırkım gününün ücreti / o günün ürünü.
            Milk => self.day_wage() / 3.0,
            Egg => self.day_wage() / 4.0,
            Wool => self.day_wage() / 2.0,
            // Et: kesimlik hayvanı yetiştirmek aylarca bakım ister; birim başına emek daha çok.
            Meat => self.day_wage() / 0.6,
            Hay => self.day_wage() / 6.0,
            _ => 0.,
        }
    }

    /// Hanelerin yiyecek alım planı (birim, `Good` sırasıyla). Bütçe önce en ucuz kaloriye
    /// gider (tahıl ve unun ocak odunu dahil), sonra varlıklı hane bütçesinin bir kısmını
    /// et/süt/yumurta/balık gibi besleyici yiyeceğe ayırır. Arz kadar plan yapılır.
    fn food_plan(
        &self,
        homes: &[Household],
        reps: &[Option<usize>],
        purse: &[u64],
        day: u64,
        winter: bool,
    ) -> Vec<[f32; GOOD_COUNT]> {
        let mut plan = vec![[0f32; GOOD_COUNT]; homes.len()];
        let mut avail = [0f32; GOOD_COUNT];
        for (h, home) in homes.iter().enumerate() {
            if reps[h].is_none() {
                continue;
            }
            for (g, _) in FOOD_KCAL {
                avail[g as usize] += (home.stock[g] - Self::household_target(home, g, winter)).max(0.);
            }
        }
        let wood_p = self.price[Wood as usize];
        let unit_cost = |g: Good, kcal: f32| {
            let cook = if matches!(g, Grain | Flour) { COOK_WOOD * wood_p } else { 0. };
            (self.price[g as usize] * 1.05 + cook) / kcal
        };
        let mut cheap: Vec<(Good, f32)> = FOOD_KCAL.to_vec();
        cheap.sort_by(|a, b| unit_cost(a.0, a.1).total_cmp(&unit_cost(b.0, b.1)));
        let rich: Vec<(Good, f32)> = cheap
            .iter()
            .copied()
            .filter(|(g, _)| matches!(g, Milk | Meat | Egg | Fish | CuredMeat))
            .collect();
        let ration = if winter { 1.14 } else { 0.92 };
        let n_homes = homes.len();
        let shift = (day as usize * 7) % n_homes.max(1);
        for h in (0..n_homes).map(|k| (k + shift) % n_homes) {
            if reps[h].is_none() || homes[h].members == 0 {
                continue;
            }
            let n = homes[h].members as f32;
            let mut kcal_left = (n * ration * FOOD_COVER_DAYS - homes[h].stock.food()).max(0.);
            if kcal_left < 0.2 {
                continue;
            }
            // Engel yasası: yoksul hane parasının çoğunu yiyeceğe verir, varlıklı az bir kısmını.
            let mut budget = purse[h] as f32 / 100. * 0.75;
            let wealth = (purse[h] as f32 / (n * 1_500.)).clamp(0., 1.);
            let quality = 0.08 + 0.42 * wealth;
            let mut buy = |list: &[(Good, f32)], goal: f32, budget: &mut f32, kcal_left: &mut f32| {
                let mut goal = goal;
                for &(g, kcal) in list {
                    if goal <= 0.05 || *budget <= 0.01 {
                        break;
                    }
                    let gi = g as usize;
                    let per_unit = unit_cost(g, kcal) * kcal;
                    let units = (goal / kcal).min(avail[gi]).min(*budget / per_unit.max(1e-4));
                    if units <= 0.0 {
                        continue;
                    }
                    avail[gi] -= units;
                    plan[h][gi] += units;
                    if matches!(g, Grain | Flour) {
                        plan[h][Wood as usize] += COOK_WOOD * units;
                    }
                    *budget -= units * per_unit;
                    goal -= units * kcal;
                    *kcal_left -= units * kcal;
                }
            };
            let base_goal = kcal_left * (1. - quality);
            buy(&cheap, base_goal, &mut budget, &mut kcal_left);
            let q_goal = kcal_left;
            buy(&rich, q_goal, &mut budget, &mut kcal_left);
            let rest = kcal_left;
            buy(&cheap, rest, &mut budget, &mut kcal_left);
        }
        plan
    }

    pub fn market(
        &mut self,
        homes: &mut [Household],
        people: &mut [Person],
        reps: &[Option<usize>],
        day: u64,
        winter: bool,
        laws: &mut Laws,
        power: &mut crate::power::PowerState,
        ctx: &mut BotCtx,
    ) {
        // Temsilci hane hesabıyla alışveriş yapar; gelmeyen hane işlem yapmaz.
        let mut purse: Vec<u64> = homes.iter().map(|h| h.coins).collect();
        for (h, rep) in reps.iter().enumerate() {
            if let Some(i) = rep {
                purse[h] += people[*i].coins;
            }
        }
        let plan = self.food_plan(homes, reps, &purse, day, winter);
        for g in [
            Bread, Fish, Milk, Meat, CuredMeat, Grain, Flour, Wood, Stone, Tool, Wool, Cloth,
            Pottery, Salt, Egg, Hay,
        ] {
            let base = BASE[g as usize];
            let price = self.price[g as usize];
            let is_food = FOOD_KCAL.iter().any(|&(f, _)| f == g);
            let floor_cost = self.input_cost(g);
            let (mut traded_qty, mut traded_cents) = (0f32, 0f64);
            let target = |h: &Household| Self::household_target(h, g, winter);
            let mut need = vec![0.; homes.len()];
            let mut lots = Vec::new();
            // Narh: (fiyat, tavan mı). Karaborsa lotları ayrıca işaretlenir.
            let narh = laws.narh.iter().find(|n| n.good == g).map(|n| (n.price, n.ceiling));
            let mut black: Vec<bool> = Vec::new();
            let mut withheld = 0f32;
            let (mut demand, mut supply) = (0., 0.);
            let storable = matches!(g, Grain | CuredMeat | Wood);
            let staple = matches!(g, Bread | Fish | Grain | Flour | CuredMeat | Wood);
            let scarcity_now = price > base * 1.15
                || self.season_anomaly >= 1.35
                || self.season_anomaly <= -1.35;
            for (i, h) in homes.iter().enumerate() {
                let Some(rep) = reps[i] else { continue };
                let p = &people[rep];
                let mut want = target(h);
                // Bollukta arbitraj: ucuz dönemde zeki+sabırlı+hırslı ve nakitli hane ambar doldurur.
                if storable
                    && price < base * 0.90
                    && purse[i] > h.members as u64 * 1_400
                    && p.intellect() + p.personality.patience + p.personality.ambition > 1.65
                {
                    want *= 1.35;
                }
                let deficit = want - h.stock[g];
                // Yiyecekte alım bütçe planından gelir (en ucuz kalori önce, sonra kalite);
                // stok hedefi yalnız satıcının kendine ayırdığı paydır.
                let buy = if is_food {
                    // Yiyecek planı + atölye girdisi (değirmene tahıl, fırına un, kasaba et).
                    plan[i][g as usize] + (Self::workshop_input(h, g) - h.stock[g]).max(0.)
                } else {
                    deficit + plan[i][g as usize]
                };
                if buy > 0.25 {
                    // Yiyecek dışı mala hane bütçesinin yalnız bir payı ayrılır: pahalandıkça
                    // daha az alınır.
                    let share = if is_food { 0.75 } else { NONFOOD_SHARE };
                    need[i] = buy.min(purse[i] as f32 * share / (price * 100.));
                    demand += need[i];
                } else if deficit < -0.25 {
                    let mut sell_qty = -deficit;
                    let mut margin = 1. + 0.16 * (p.personality.patience - p.personality.generosity)
                        - 0.18 * ((-deficit) / (want + 1.)).min(1.)
                        - 0.08 * p.trade_skill;
                    // Kıtlıkta fırsatçı stokçuluk: düşük dürüstlük + hırs + zekâ arzı kısıp marjı yükseltir.
                    if staple && scarcity_now && purse[i] > h.members as u64 * 700 {
                        let opp = 0.40 * (1.0 - p.personality.honesty)
                            + 0.30 * p.personality.ambition
                            + 0.30 * p.intellect()
                            - 0.25 * p.personality.generosity;
                        if opp > 0.35 {
                            let hold = (opp * 0.50).clamp(0.15, 0.50);
                            sell_qty *= 1.0 - hold;
                            margin += (opp * 0.38).clamp(0.08, 0.32);
                        }
                    }
                    let perishable = matches!(g, Milk | Fish | Meat | Bread | Egg);
                    let cash_short = purse[i] < h.members as u64 * 500;
                    let glut = (-deficit) / (want + 1.);
                    let Some((ask, is_black)) =
                        Self::seller_ask(price * margin, floor_cost, perishable, cash_short, glut, narh, p)
                    else {
                        withheld += sell_qty;
                        continue;
                    };
                    // Saklanabilen mal pazara parça parça çıkar.
                    if !perishable {
                        sell_qty = sell_qty.min((sell_qty * 0.25).max(1.0));
                    }
                    if sell_qty > 0.25 {
                        lots.push((i, sell_qty, (ask * 100.).round().max(1.) as u64));
                        black.push(is_black);
                        supply += sell_qty;
                    }
                }
            }
            let count = homes.len();
            let shift = day as usize % count.max(1);
            for buyer in (0..count).map(|i| (i + shift) % count) {
                if need[buyer] <= 0.25 {
                    continue;
                }
                let b = reps[buyer].unwrap();
                while need[buyer] > 0.25 {
                    // Hane botu ilk 4 aday arasından satıcı seçer.
                    let bot_pick = {
                        let cands: Vec<(usize, u32, f32, f32)> = lots
                            .iter()
                            .enumerate()
                            .filter(|(_, (s, q, p))| {
                                *s != buyer && *q > 0.25 && purse[buyer] >= *p / 4 + 1
                            })
                            .take(crate::bot::MAX_SELLERS)
                            .map(|(j, (s, _, p))| {
                                let sid = people[reps[*s].unwrap()].id;
                                let trust = people[b].attitude(people[reps[*s].unwrap()].id);
                                (j, sid, *p as f32, trust)
                            })
                            .collect();
                        if cands.is_empty() {
                            None
                        } else {
                            consult(
                                ctx,
                                DecisionKind::Buy as u32,
                                &mut people[b],
                                &mut homes[buyer],
                                |io| {
                                    io.payload_u[4] = cands.len() as u32;
                                    for (k, (_, sid, price, trust)) in cands.iter().enumerate() {
                                        io.payload_u[k] = *sid;
                                        io.payload_f[k] = *price;
                                        io.payload_f[4 + k] = *trust;
                                    }
                                },
                            )
                            .and_then(|(v, _)| {
                                (v >= 0 && (v as usize) < cands.len()).then(|| cands[v as usize].0)
                            })
                        }
                    };
                    let best = bot_pick.or_else(|| {
                        let jealous_target = people[b].law.jealous_target(day);
                        let hungry = people[b].needs.hunger > 0.45;
                        let buyer_purse = purse[buyer];
                        // Karaborsa malına yalnız aç ya da nakitli alıcı razı olur.
                        let black_ok = people[b].needs.hunger > 0.30
                            || purse[buyer] > homes[buyer].members as u64 * 2_000;
                        let pick_lot = |skip_jealous: bool| {
                            lots.iter()
                                .enumerate()
                                .filter(|(jj, (s, q, p))| {
                                    if *s == buyer || *q <= 0.25 || buyer_purse < *p / 4 + 1 {
                                        return false;
                                    }
                                    if black[*jj] && !black_ok {
                                        return false;
                                    }
                                    let sid = people[reps[*s].unwrap()].id;
                                    if people[b].law.is_estranged(sid) {
                                        return false;
                                    }
                                    if skip_jealous && jealous_target == Some(sid) {
                                        return false;
                                    }
                                    true
                                })
                                .min_by(|(_, a), (_, z)| {
                                    let fam_rep_on = laws.switches.power_family_reputation;
                                    let score = |(h, _, price): (usize, f32, u64)| {
                                        let sp = &people[reps[h].unwrap()];
                                        let (eff_trust, _, _) = power.effective_first_trust(
                                            fam_rep_on,
                                            people[b].id,
                                            sp.id,
                                            sp.lineage_id,
                                            people[b].attitude(sp.id),
                                        );
                                        price as f32 * (1. - 0.25 * eff_trust)
                                    };
                                    score(**a).total_cmp(&score(**z))
                                })
                                .map(|(j, _)| j)
                        };
                        pick_lot(true).or_else(|| hungry.then(|| pick_lot(false)).flatten())
                    });
                    let Some(j) = best else { break };
                    let (seller, available, ask) = lots[j];
                    if black[j] {
                        // Karaborsa: yalnız aç ya da nakitli alıcı narh üstüne razı olur.
                        let ok = people[b].needs.hunger > 0.30 || purse[buyer] > homes[buyer].members as u64 * 2_000;
                        if !ok {
                            // Bu alıcı karaborsaya razı değil; lot öteki alıcılara açık kalır.
                            break;
                        }
                        if let Some(n) = laws.narh.iter_mut().find(|n| n.good == g) {
                            n.black_trades += 1;
                        }
                        laws.narh_stats.black_trades += 1;
                    }
                    let qty = need[buyer]
                        .min(available)
                        .min(purse[buyer] as f32 / ask as f32);
                    if qty <= 0.25 {
                        break;
                    }
                    let cost = ((qty * ask as f32).round() as u64).clamp(1, purse[buyer]);
                    let from_person = people[b].coins.min(
                        cost / 3 + (cost - homes[buyer].coins.min(cost)).saturating_sub(cost / 3),
                    );
                    people[b].coins -= from_person;
                    homes[buyer].coins -= cost - from_person;
                    purse[buyer] -= cost;
                    purse[seller] += cost;
                    let s = reps[seller].unwrap();
                    people[s].coins += cost / 10;
                    homes[seller].coins += cost - cost / 10;
                    homes[seller].record_livelihood_income(day, cost);
                    let pressure = 1.
                        - (purse[seller] as f32 / (1200. * homes[seller].members as f32)).min(1.);
                    let (left, right) = people.split_at_mut(b.max(s));
                    let (buyer_person, seller_person) = if b < s {
                        (&mut left[b], &mut right[0])
                    } else {
                        (&mut right[0], &mut left[s])
                    };
                    let delivered = laws.sale(
                        buyer_person,
                        seller_person,
                        (g, qty, day),
                        pressure,
                        &mut homes[seller],
                        ctx,
                    );
                    let actual = homes[seller].stock.take(g, delivered);
                    homes[buyer].stock[g] += actual;
                    if g == Good::Grain {
                        homes[seller].grain_net_sold += actual;
                        homes[buyer].grain_net_sold = (homes[buyer].grain_net_sold - actual).max(0.0);
                    }
                    lots[j].1 -= actual;
                    need[buyer] -= qty;
                    traded_qty += qty;
                    traded_cents += cost as f64;
                    let (bid, sid, s_lid) = (people[b].id, people[s].id, people[s].lineage_id);
                    if laws.switches.power_family_reputation {
                        let (_, bias, n_exp) = power.effective_first_trust(
                            true,
                            bid,
                            sid,
                            s_lid,
                            people[b].attitude(sid),
                        );
                        if n_exp == 0 {
                            power.stats.first_contact_trades_n0 += 1;
                            power.stats.first_contact_advantage_sum += f64::from(bias);
                        } else if n_exp < 4 {
                            power.stats.first_contact_trades_n1_3 += 1;
                        } else {
                            power.stats.first_contact_trades_n4plus += 1;
                        }
                        power.record_direct_experience(bid, sid, day);
                        power.record_direct_experience(sid, bid, day);
                    }
                    power.record_house_income(
                        homes[seller].house_id,
                        day,
                        cost,
                        matches!(g, Good::Milk | Good::Wool | Good::Meat | Good::CuredMeat),
                    );
                    people[b].remember(day, sid, Interaction::Trade, 0.018);
                    people[s].remember(day, bid, Interaction::Trade, 0.014);
                    people[b].trade_skill += (1. - people[b].trade_skill) * 0.012;
                    people[s].trade_skill += (1. - people[s].trade_skill) * 0.012;
                    self.trades += 1;
                }
            }
            self.update_price(g, floor_cost, demand, supply, traded_qty, traded_cents, withheld, narh, laws);
        }
    }

    /// Satıcının istediği fiyat ve karaborsa işareti; `None`: narhta zarar eden dürüst satıcı malı
    /// çeker. Satıcı maliyetinin altına istemeyerek iner: bozulan mal, nakit sıkıntısı ve dolu
    /// pazar ivedilik yaratır, ivedilik arttıkça maliyet tabanı gevşer.
    fn seller_ask(
        wish: f32,
        floor_cost: f32,
        perishable: bool,
        cash_short: bool,
        glut: f32,
        narh: Option<(f32, bool)>,
        p: &Person,
    ) -> Option<(f32, bool)> {
        let urgency = (if perishable { 0.35 } else { 0. }
            + if cash_short { 0.35 } else { 0. }
            + 0.20 * (glut - 1.).clamp(0., 1.))
            .min(0.9);
        let mut ask = wish.max(floor_cost * (1. - urgency));
        let mut is_black = false;
        match narh {
            Some((c, true)) if ask > c => {
                if floor_cost * (1. - urgency) > c {
                    // Dürüst satıcı malı çeker, dürüstlüğü düşük olan el altından pahalı satar.
                    if p.personality.honesty < 0.45 && p.personality.ambition > 0.35 {
                        ask *= 1.10;
                        is_black = true;
                    } else {
                        return None;
                    }
                } else {
                    ask = c;
                }
            }
            Some((f, false)) => ask = ask.max(f),
            _ => {}
        }
        Some((ask, is_black))
    }

    /// Günün sonunda malın fiyatı: işlem fiyatına yaklaşır, karşılanmayan talep ya da satılmayan
    /// arz yönünde kayar, beklenen fiyata hafifçe çekilir; narh sınırı uygulanır.
    #[allow(clippy::too_many_arguments)]
    fn update_price(
        &mut self,
        g: Good,
        floor_cost: f32,
        demand: f32,
        supply: f32,
        traded_qty: f32,
        traded_cents: f64,
        withheld: f32,
        narh: Option<(f32, bool)>,
        laws: &mut Laws,
    ) {
        let base = BASE[g as usize];
        let price = self.price[g as usize];
        // Fiyat: gerçekleşen işlem fiyatına yaklaşır, karşılanmayan talep ya da satılmayan
        // arz yönünde kayar. Tavan, taban ya da sabit referans yoktur (yalnız sayısal koruma).
        let unmet = (demand - traded_qty).max(0.);
        let unsold = (supply - traded_qty).max(0.);
        let mut pressure = (unmet - unsold) / (traded_qty + unmet + unsold + 5.);
        // Narhlı gün sayacı: aynı gün birden çok narh olsa da bir kez.
        let first_narh = laws.narh.first().map(|n| n.good) == Some(g);
        if let Some(n) = laws.narh.iter_mut().find(|n| n.good == g) {
            n.unmet += unmet;
            n.withheld += withheld;
        }
        if first_narh {
            laws.narh_stats.narh_days += 1;
        }
        // İthal pariteyi aşan fiyatta alıcı kervanı bekler (kervan malı dış fiyat × taşıma
        // payıyla getirir); fiyat bu yüzden yukarı itilmez.
        if IMPORTABLE.contains(&g) && price > base * self.world_level * 1.25 {
            pressure = pressure.min(0.);
        }
        let mut next = price;
        if traded_qty > 0.25 {
            let avg = (traded_cents / f64::from(traded_qty) / 100.) as f32;
            next += 0.25 * (avg - price);
        }
        // Beklenen fiyat: işlenmiş malda (ekmek, un, alet, pastırma) bugünkü girdi maliyeti
        // + olağan kâr; ham malda yalnız malın yakın geçmiş fiyatı (uyarlanır beklenti).
        // Ham malın emek maliyeti fiyatı çekmez, yalnız satıcının pazarlık alt sınırıdır.
        let gi = g as usize;
        if self.expect[gi] <= 0. {
            self.expect[gi] = price;
        }
        self.expect[gi] += 0.01 * (price - self.expect[gi]);
        let processed = matches!(g, Bread | Flour | Tool | CuredMeat);
        let anchor = if processed && floor_cost > 0. { floor_cost * 1.12 } else { self.expect[gi] };
        let expected = anchor;
        next = next * (1. + 0.05 * pressure) + 0.06 * (expected - next);
        // Resmî fiyat narhın dışına çıkamaz (karaborsa fiyatı ayrı yaşar).
        let binds = match narh {
            Some((c, true)) => next > c,
            Some((f, false)) => next < f,
            None => false,
        };
        if binds {
            if let Some(n) = laws.narh.iter_mut().find(|n| n.good == g) {
                n.binding += 1;
            }
        }
        next = match narh {
            Some((c, true)) => next.min(c),
            Some((f, false)) => next.max(f),
            None => next,
        };
        self.price[g as usize] = next.clamp(0.002, 10_000.);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn asiri_kesim_ve_yenilenme() {
        let mut forest = Resource::new(1800., 0.05);
        for _ in 0..80 {
            forest.harvest(250.);
            forest.renew(1.);
        }
        assert!(forest.level() < 0.30);
        for _ in 0..160 {
            forest.renew(1.);
        }
        assert!(forest.level() > 0.90);
    }

    #[test]
    fn toprak_duyarliligi_kurakta_yorulur_yagisli_toparlanir() {
        // Ekili (crop > 0) hanelerle kurak yaz ↔ yağışlı yaz kontrastı.
        let make_homes = || -> Vec<Household> {
            (0..8)
                .map(|_| {
                    let mut h = Household::default();
                    h.members = 4;
                    h.crop = 0.5;
                    h.field_id = Some(0);
                    h
                })
                .collect()
        };
        let mut dry = Economy::default();
        let mut wet = Economy::default();
        for _ in 0..60 {
            let mut d = make_homes();
            dry.grow(&mut d, 1, Weather::Clear);
            let mut w = make_homes();
            wet.grow(&mut w, 1, Weather::Rain);
        }
        assert!(
            dry.land.health < 1.0,
            "kurak + ekili toprak yorulmalı: {}",
            dry.land.health
        );
        assert!(
            dry.land.health < wet.land.health,
            "kuru yaz sağlığı yağışlının altında: {} vs {}",
            dry.land.health,
            wet.land.health
        );
        assert!(
            dry.land.health >= 0.35,
            "taban çizgisi korunmalı: {}",
            dry.land.health
        );
        // Tomurcuklanan ürün (growth) yüksek olsa da yorgunluk sinyali ayrıdır.
        assert_ne!(dry.land.health_byte(), 255);
    }

    #[test]
    fn comlek_ve_tuz_curumeyi_azaltir() {
        let mut plain = Stock::default();
        plain[Bread] = 10.0;
        plain[Meat] = 10.0;
        let mut protected = plain;
        protected[Pottery] = 4.0;
        protected[Salt] = 2.0;
        plain.spoil_with(4, false);
        protected.spoil_with(4, false);
        assert!(protected[Bread] > plain[Bread] + 0.5);
        assert!(protected[Meat] > plain[Meat] + 0.5);
    }

    #[test]
    fn ogun_atolye_girdisini_korur_ama_aclikta_yer() {
        let mut keep = Stock::default();
        keep[Meat] = 4.5;
        let mut s = Stock::default();
        s[Meat] = 6.0;
        s[Bread] = 5.0;
        let (got, _) = s.meal_quality_keeping(3.0, &keep);
        assert!((got - 3.0).abs() < 1e-4);
        assert!(s[Meat] >= 4.5 - 1e-4, "kasabın iş eti yenmemeli: {}", s[Meat]);

        let mut hungry = Stock::default();
        hungry[Meat] = 6.0;
        let (got, _) = hungry.meal_quality_keeping(3.0, &keep);
        assert!((got - 3.0).abs() < 1e-4, "başka yiyecek yoksa girdi yenir");
        assert!(hungry[Meat] < 4.5);
    }
}

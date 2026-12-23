//! Hane botu arayüzü ve WASM ABI düzeni.
//!
//! Her hane bir bota bağlıdır (0 = yerleşik sıradan kasabalı, iç hızlı yol).
//! Özel bot atanmış hanelerde motor, karar noktalarında [`consult`] ile bota
//! sorar; bot `DEFER` dönerse, yakıt/tuzak hatası verirse ya da bot yoksa
//! motor gömülü sıradan kasabalı mantığını aynen uygular. Böylece botsuz
//! koşular bit bit eskisiyle aynı kalır.

use crate::{economy::Household, person::Person};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Karar başına yakıt sınırı (wasmi fuel birimi).
pub const FUEL_PER_DECISION: u64 = 100_000;
/// Bot dosyası üst sınırı (bayt).
pub const MAX_BOT_BYTES: usize = 512 * 1024;
/// Bot belleği üst sınırı (sayfa, 64 KiB).
pub const MAX_BOT_PAGES: usize = 16;
/// Hane hafızası (bayt, kalıcı, hane üyeleri paylaşır).
pub const HOUSE_MEM: usize = 256;
/// Kişi hafızası (bayt).
pub const SELF_MEM: usize = 64;
/// Bot ayar parametresi üst sınırı.
pub const MAX_PARAMS: usize = 16;
/// Güven tablosundan robota aktarılan en çok kayıt.
pub const MAX_TRUST: usize = 8;
/// Alış kararında en çok satıcı adayı.
pub const MAX_SELLERS: usize = 4;
/// Oy kararında en çok aday.
pub const MAX_CANDIDATES: usize = 6;
/// `WbOut.a` bu değerse motor gömülü sıradan davranışa döner.
pub const DEFER: i32 = i32::MIN;

/// Karar noktası (`WbIo.kind`).
#[repr(u32)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecisionKind {
    Morning = 0,
    Sell = 1,
    Buy = 2,
    LoanOffer = 3,
    LoanRepay = 4,
    Gift = 5,
    Theft = 6,
    Gossip = 7,
    Election = 8,
    Donate = 9,
    Marriage = 10,
}

/// Sabah iş kimlikleri (motor `Job` sırası).
pub const JOB_FARM: i32 = 0;
pub const JOB_WOOD: i32 = 1;
pub const JOB_FISH: i32 = 2;
pub const JOB_QUARRY: i32 = 3;
pub const JOB_MILL: i32 = 4;
pub const JOB_BAKE: i32 = 5;
pub const JOB_SMITH: i32 = 6;
pub const JOB_REST: i32 = 7;

/// Robota giden / robottan dönen ortak bellek yapısı.
///
/// `#[repr(C)]`, yalnız `u32`/`f32`/`u8` alanlar; toplam 736 bayt, adres 0'a
/// yazılır. Alan sırası ve ofsetler `docs/BOT_API.md` ile birebir aynı
/// tutulmalıdır (test: `abi_ofsetleri`).
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct WbIo {
    pub kind: u32,
    pub person: u32,
    pub home: u32,
    pub day_lo: u32,
    pub day_hi: u32,
    pub season: u32,
    pub weather: u32,
    pub rng_lo: u32,
    pub rng_hi: u32,
    pub needs: [f32; 5],
    pub inv: [f32; 7],
    pub coins_lo: u32,
    pub coins_hi: u32,
    pub home_coins_lo: u32,
    pub home_coins_hi: u32,
    pub members: u32,
    pub home_stock: [f32; 7],
    pub genome: [f32; 7],
    pub trust_ids: [u32; MAX_TRUST],
    pub trust_vals: [f32; MAX_TRUST],
    pub n_trust: u32,
    pub prices: [f32; 7],
    pub tax: f32,
    pub quotas: [f32; 2],
    pub quota_flags: u32,
    pub mayor: u32,
    pub payload_u: [u32; 8],
    pub payload_f: [f32; 8],
    pub n_params: u32,
    pub params: [f32; MAX_PARAMS],
    pub house_mem: [u8; HOUSE_MEM],
    pub self_mem: [u8; SELF_MEM],
    pub out_a: i32,
    pub out_b: i32,
}

impl WbIo {
    pub const SIZE: usize = 736;
    pub fn as_bytes(&self) -> &[u8] {
        debug_assert_eq!(std::mem::size_of::<Self>(), Self::SIZE);
        unsafe { std::slice::from_raw_parts(self as *const _ as *const u8, Self::SIZE) }
    }
    pub fn as_bytes_mut(&mut self) -> &mut [u8] {
        debug_assert_eq!(std::mem::size_of::<Self>(), Self::SIZE);
        unsafe { std::slice::from_raw_parts_mut(self as *mut _ as *mut u8, Self::SIZE) }
    }
    pub fn from_bytes(buf: &[u8]) -> Option<Self> {
        if buf.len() < Self::SIZE {
            return None;
        }
        let mut io = Self::zero();
        io.as_bytes_mut().copy_from_slice(&buf[..Self::SIZE]);
        Some(io)
    }
    pub fn zero() -> Self {
        // SAFETY: tamamı sıfır bit-düzeni her alan için geçerlidir.
        unsafe { std::mem::zeroed() }
    }
}

/// Robot kararı çıktısı (Rust tarafı).
pub struct WbOut {
    pub a: i32,
    pub b: i32,
    pub house_mem: [u8; HOUSE_MEM],
    pub self_mem: [u8; SELF_MEM],
    /// Tuzak / yakıt aşımı / bellek hatası: motor varsayılana döner + sayaç.
    pub error: bool,
}

impl WbOut {
    pub fn defer() -> Self {
        Self {
            a: DEFER,
            b: 0,
            house_mem: [0; HOUSE_MEM],
            self_mem: [0; SELF_MEM],
            error: false,
        }
    }
}

/// Hane botu. `decide` aynı girdiye hep aynı çıktıyı vermelidir.
pub trait HouseholdBot: Send + Sync {
    fn name(&self) -> &str;
    fn param_count(&self) -> u8 {
        0
    }
    fn default_params(&self) -> [f32; MAX_PARAMS] {
        [0.0; MAX_PARAMS]
    }
    fn decide(&self, io: &WbIo) -> WbOut;
    fn error_count(&self) -> u64 {
        0
    }
}

pub type SharedBot = Arc<dyn HouseholdBot>;

/// Yerleşik sıradan kasabalı: her zaman motora bırakır.
///
/// Motorun gömülü mantığı zaten bugünkü davranıştır; bu bot yalnız bir
/// isim/etiket görevi görür, sonuçlar birebir aynı kalır.
pub struct OrdinaryBot;

impl HouseholdBot for OrdinaryBot {
    fn name(&self) -> &str {
        "siradan"
    }
    fn decide(&self, _io: &WbIo) -> WbOut {
        WbOut::defer()
    }
}

/// Hane bot hafızası (256 B). Büyük dizilerde serde `Default` olmadığı için sarmalayıcı.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HouseMem(pub [u8; HOUSE_MEM]);

impl Default for HouseMem {
    fn default() -> Self {
        Self([0; HOUSE_MEM])
    }
}

impl serde::Serialize for HouseMem {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_bytes(&self.0)
    }
}

impl<'de> serde::Deserialize<'de> for HouseMem {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let v: Vec<u8> = serde::Deserialize::deserialize(d)?;
        if v.len() != HOUSE_MEM {
            return Err(serde::de::Error::invalid_length(v.len(), &"256 bytes"));
        }
        let mut a = [0; HOUSE_MEM];
        a.copy_from_slice(&v);
        Ok(Self(a))
    }
}

/// Kişi bot hafızası (64 B).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SelfMem(pub [u8; SELF_MEM]);

impl Default for SelfMem {
    fn default() -> Self {
        Self([0; SELF_MEM])
    }
}

impl serde::Serialize for SelfMem {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_bytes(&self.0)
    }
}

impl<'de> serde::Deserialize<'de> for SelfMem {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let v: Vec<u8> = serde::Deserialize::deserialize(d)?;
        if v.len() != SELF_MEM {
            return Err(serde::de::Error::invalid_length(v.len(), &"64 bytes"));
        }
        let mut a = [0; SELF_MEM];
        a.copy_from_slice(&v);
        Ok(Self(a))
    }
}
/// Kasaba kamu bilgisi (sis perdesi dışı, herkese açık).
#[derive(Clone, Copy)]
pub struct TownPublic {
    /// `u32::MAX` = muhtar yok.
    pub mayor: u32,
    pub tax: f32,
    pub quotas: [f32; 2],
    /// bit0 orman kotası, bit1 göl kotası.
    pub quota_flags: u32,
}

/// Karar sitelerine taşınan bot bağlamı.
pub struct BotCtx<'a> {
    pub bots: &'a BTreeMap<u32, SharedBot>,
    pub bot_of: &'a [u32],
    pub errors: &'a mut [u64],
    pub town: TownPublic,
    pub prices: [f32; 7],
    pub seed: u64,
    pub day: u64,
    pub season: u32,
    pub weather: u8,
}

fn split_u64(v: u64) -> (u32, u32) {
    (v as u32, (v >> 32) as u32)
}

/// Bu karar için belirlenimci tohum (kişi akışlarını oynatmaz).
pub fn bot_seed(seed: u64, day: u64, person: u32, kind: u32) -> u64 {
    let mut h = seed
        .wrapping_add(day.wrapping_mul(0x9E37_79B9_7F4A_7C15))
        .wrapping_add(person as u64);
    h ^= (kind as u64).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    h ^= h >> 29;
    h = h.wrapping_mul(0x94D0_49BB_1331_11EB);
    h ^ (h >> 32)
}

/// Sis perdesi: yalnız kişinin kendi bildiği + kamu bilgisi doldurulur.
pub(crate) fn fill_io(
    io: &mut WbIo,
    kind: u32,
    person: &Person,
    house: &Household,
    ctx: &BotCtx<'_>,
) {
    let (day_lo, day_hi) = split_u64(ctx.day);
    let rng = bot_seed(ctx.seed, ctx.day, person.id, kind);
    let (rng_lo, rng_hi) = split_u64(rng);
    let (coins_lo, coins_hi) = split_u64(person.coins);
    let (hcoins_lo, hcoins_hi) = split_u64(house.coins);
    io.kind = kind;
    io.person = person.id;
    io.home = person.home as u32;
    io.day_lo = day_lo;
    io.day_hi = day_hi;
    io.season = ctx.season;
    io.weather = ctx.weather as u32;
    io.rng_lo = rng_lo;
    io.rng_hi = rng_hi;
    io.needs = [
        person.needs.hunger,
        person.needs.energy,
        person.needs.social,
        person.needs.warmth,
        person.needs.health,
    ];
    let p_traits = person.personality.bot_values();
    for i in 0..7 {
        io.inv[i] = person.inventory[idx(i)];
        io.home_stock[i] = house.stock[idx(i)];
        io.genome[i] = p_traits[i];
        io.prices[i] = ctx.prices[i];
    }
    io.coins_lo = coins_lo;
    io.coins_hi = coins_hi;
    io.home_coins_lo = hcoins_lo;
    io.home_coins_hi = hcoins_hi;
    io.members = house.members as u32;
    let mut n = 0;
    for (&id, &v) in person.trust.iter() {
        if n >= MAX_TRUST {
            break;
        }
        io.trust_ids[n] = id;
        io.trust_vals[n] = v;
        n += 1;
    }
    io.n_trust = n as u32;
    io.tax = ctx.town.tax;
    io.quotas = ctx.town.quotas;
    io.quota_flags = ctx.town.quota_flags;
    io.mayor = ctx.town.mayor;
    io.payload_u = [0; 8];
    io.payload_f = [0.0; 8];
    io.n_params = house.bot_nparams as u32;
    io.params = house.bot_params;
    io.house_mem = house.bot_mem.0;
    io.self_mem = person.bot_mem.0;
    io.out_a = DEFER;
    io.out_b = 0;
}

fn idx(i: usize) -> crate::economy::Good {
    match i {
        0 => crate::economy::Good::Grain,
        1 => crate::economy::Good::Flour,
        2 => crate::economy::Good::Bread,
        3 => crate::economy::Good::Fish,
        4 => crate::economy::Good::Wood,
        5 => crate::economy::Good::Stone,
        _ => crate::economy::Good::Tool,
    }
}

/// Bota sor; `None` = gömülü davranışa devam (bot yok / DEFER / hata).
/// Hata durumunda `ctx.errors[home]` bir artar.
pub(crate) fn consult(
    ctx: &mut BotCtx<'_>,
    kind: u32,
    person: &mut Person,
    house: &mut Household,
    fill: impl FnOnce(&mut WbIo),
) -> Option<(i32, i32)> {
    if crate::player::is_active_player(person.id) {
        let mut io = WbIo::zero();
        fill_io(&mut io, kind, person, house, ctx);
        fill(&mut io);
        return crate::player::decide_for_player(&io);
    }
    let home = person.home;
    let id = ctx.bot_of[home];
    let bot = ctx.bots.get(&id)?.clone();
    let mut io = WbIo::zero();
    fill_io(&mut io, kind, person, house, ctx);
    fill(&mut io);
    let out = bot.decide(&io);
    if out.error {
        ctx.errors[home] += 1;
        return None;
    }
    if out.a == DEFER {
        return None;
    }
    person.bot_mem.0 = out.self_mem;
    house.bot_mem.0 = out.house_mem;
    // "Kimse saf tip değildir": bot hane terbiyesidir, kişiyi tamamen yönetmez. Kişi terbiyeye
    // yaşına, uyumluluğuna ve bağlılığına göre bazen uyar, bazen kendi karakteri ve durumuyla karar verir.
    // Belirlenimci: (tohum, gün, kişi, karar türü) özetinden; RNG akışı tüketilmez.
    if !follows_upbringing(ctx.seed, ctx.day, person, kind) {
        return None;
    }
    Some((out.a, out.b))
}

/// Kişinin bu kararda hane terbiyesine (bota) uyma ağırlığı: gençler daha çok, yaşlılar daha az uyar.
pub(crate) fn upbringing_weight(person: &Person) -> f32 {
    let age = person.age_days as f32 / crate::types::DAYS_PER_YEAR as f32;
    let age_factor = if age < 25. {
        1.0
    } else if age < 60. {
        1.0 - (age - 25.) / 35. * 0.35
    } else {
        0.65
    };
    let p = &person.personality;
    ((0.30 + 0.35 * p.agreeableness + 0.15 * p.devotion) * age_factor).clamp(0.15, 0.75)
}

fn follows_upbringing(seed: u64, day: u64, person: &Person, kind: u32) -> bool {
    let h = bot_seed(seed ^ 0x7E4B_0A11, day, person.id, kind);
    let u = (h >> 11) as f32 / (1u64 << 53) as f32;
    u < upbringing_weight(person)
}

/// Turnuva raporu için hane özeti.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct HomeSummary {
    pub members: usize,
    pub coins_cents: u64,
    pub reputation: f32,
    /// Hâlâ yaşayan, kasabada doğmuş kişiler.
    pub descendants: usize,
}

/// Hane başına oyun-teorisi sayaçları.
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct HomeCounters {
    pub cheats: u64,
    pub caught_cheats: u64,
    pub thefts: u64,
    pub caught_thefts: u64,
    pub gifts: u64,
    pub defaults: u64,
    pub jail_terms: u64,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::offset_of;

    #[test]
    fn abi_ofsetleri() {
        assert_eq!(std::mem::size_of::<WbIo>(), WbIo::SIZE);
        assert_eq!(offset_of!(WbIo, kind), 0);
        assert_eq!(offset_of!(WbIo, person), 4);
        assert_eq!(offset_of!(WbIo, home), 8);
        assert_eq!(offset_of!(WbIo, day_lo), 12);
        assert_eq!(offset_of!(WbIo, season), 20);
        assert_eq!(offset_of!(WbIo, weather), 24);
        assert_eq!(offset_of!(WbIo, rng_lo), 28);
        assert_eq!(offset_of!(WbIo, needs), 36);
        assert_eq!(offset_of!(WbIo, inv), 56);
        assert_eq!(offset_of!(WbIo, coins_lo), 84);
        assert_eq!(offset_of!(WbIo, home_coins_lo), 92);
        assert_eq!(offset_of!(WbIo, members), 100);
        assert_eq!(offset_of!(WbIo, home_stock), 104);
        assert_eq!(offset_of!(WbIo, genome), 132);
        assert_eq!(offset_of!(WbIo, trust_ids), 160);
        assert_eq!(offset_of!(WbIo, trust_vals), 192);
        assert_eq!(offset_of!(WbIo, n_trust), 224);
        assert_eq!(offset_of!(WbIo, prices), 228);
        assert_eq!(offset_of!(WbIo, tax), 256);
        assert_eq!(offset_of!(WbIo, quotas), 260);
        assert_eq!(offset_of!(WbIo, quota_flags), 268);
        assert_eq!(offset_of!(WbIo, mayor), 272);
        assert_eq!(offset_of!(WbIo, payload_u), 276);
        assert_eq!(offset_of!(WbIo, payload_f), 308);
        assert_eq!(offset_of!(WbIo, n_params), 340);
        assert_eq!(offset_of!(WbIo, params), 344);
        assert_eq!(offset_of!(WbIo, house_mem), 408);
        assert_eq!(offset_of!(WbIo, self_mem), 664);
        assert_eq!(offset_of!(WbIo, out_a), 728);
        assert_eq!(offset_of!(WbIo, out_b), 732);
        // Bayt turu kayıpsız olmalı (WASM bellek kopyası).
        let mut io = WbIo::zero();
        io.kind = 7;
        io.out_a = -3;
        io.house_mem[255] = 0xAB;
        let back = WbIo::from_bytes(io.as_bytes()).unwrap();
        assert_eq!((back.kind, back.out_a, back.house_mem[255]), (7, -3, 0xAB));
    }

    struct HataBot;
    impl HouseholdBot for HataBot {
        fn name(&self) -> &str {
            "hata"
        }
        fn decide(&self, _io: &WbIo) -> WbOut {
            WbOut {
                a: 0,
                b: 0,
                house_mem: [0xFF; HOUSE_MEM],
                self_mem: [0xFF; SELF_MEM],
                error: true,
            }
        }
    }

    #[test]
    fn ordinary_bot_ayni_sonuc() {
        use std::sync::Arc;
        let mut a = crate::sim::Sim::new(42);
        let mut b = crate::sim::Sim::new(42);
        for h in 0..16 {
            b.register_bot(h, Arc::new(OrdinaryBot));
        }
        for _ in 0..3 {
            a.run_days(crate::DAYS_PER_YEAR);
            b.run_days(crate::DAYS_PER_YEAR);
        }
        assert_eq!(a.town_stats(), b.town_stats());
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(a.stats().population, b.stats().population);
        assert!((0..16).all(|h| b.bot_errors(h) == 0));
        assert_eq!(b.bot_of_home(3).as_deref(), Some("siradan"));
    }

    #[test]
    fn hata_botu_varsayilana_doner() {
        use std::sync::Arc;
        let mut a = crate::sim::Sim::new(7);
        let mut b = crate::sim::Sim::new(7);
        for h in 0..16 {
            b.register_bot(h, Arc::new(HataBot));
        }
        for _ in 0..3 {
            a.run_days(crate::DAYS_PER_YEAR);
            b.run_days(crate::DAYS_PER_YEAR);
        }
        // Tuzak/yakıt hatası varsayılan davranışa döner: sonuçlar aynı.
        assert_eq!(a.town_stats(), b.town_stats());
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(a.stats().population, b.stats().population);
        // Hata sayacı arttı, hafıza kirlenmedi.
        assert!((0..16).all(|h| b.bot_errors(h) > 0));
        assert!(b.people().iter().all(|p| p.bot_mem.0 == [0; SELF_MEM]));
    }

    #[test]
    fn bot_karari_belirlenimci() {
        use std::sync::Arc;
        struct Sabahci;
        impl HouseholdBot for Sabahci {
            fn name(&self) -> &str {
                "sabahci"
            }
            fn decide(&self, io: &WbIo) -> WbOut {
                if io.kind == DecisionKind::Morning as u32 {
                    // Hep tarla + pazar yok + meyhane yok.
                    return WbOut {
                        a: 0,
                        b: 0,
                        house_mem: io.house_mem,
                        self_mem: io.self_mem,
                        error: false,
                    };
                }
                WbOut::defer()
            }
        }
        let mut a = crate::sim::Sim::new(11);
        let mut b = crate::sim::Sim::new(11);
        for h in 0..16 {
            a.register_bot(h, Arc::new(Sabahci));
            b.register_bot(h, Arc::new(Sabahci));
        }
        for _ in 0..2 {
            a.run_days(crate::DAYS_PER_YEAR);
            b.run_days(crate::DAYS_PER_YEAR);
        }
        assert_eq!(a.town_stats(), b.town_stats());
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
    }
}

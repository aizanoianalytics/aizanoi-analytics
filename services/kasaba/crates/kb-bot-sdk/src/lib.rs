//! Kasaba Arenası hane botu SDK'sı (`no_std`, WASM).
//!
//! Bot, `memory` dışa aktaran ve adres 0'daki [`WbIo`] bloğunu okuyup
//! yazan `wb_decide() -> i32` işlevinden ibarettir. Ayrıntı:
//! `docs/BOT_API.md`.
//!
//! ```ignore
//! use kb_bot_sdk::{define_bot, WbIo};
//! fn karar(io: &mut WbIo) -> i32 {
//!     // ... io.kind'e göre io.out_b'yi yaz, birincil kararı döndür
//!     0
//! }
//! define_bot!(karar);
//! ```
#![no_std]

/// G/Ç bloğu: motor tarafındaki `kb_core::WbIo` ile birebir aynı düzen.
/// Alan ekleme/çıkarma/sıra değişikliği YASAK (ABI sabit).
#[repr(C)]
#[derive(Clone, Copy)]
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
    pub trust_ids: [u32; 8],
    pub trust_vals: [f32; 8],
    pub n_trust: u32,
    pub prices: [f32; 7],
    pub tax: f32,
    pub quotas: [f32; 2],
    pub quota_flags: u32,
    pub mayor: u32,
    pub payload_u: [u32; 8],
    pub payload_f: [f32; 8],
    pub n_params: u32,
    pub params: [f32; 16],
    pub house_mem: [u8; 256],
    pub self_mem: [u8; 64],
    pub out_a: i32,
    pub out_b: i32,
}

impl WbIo {
    pub const SIZE: usize = 736;
}

/// Karar noktası kimlikleri.
pub mod kind {
    pub const MORNING: u32 = 0;
    pub const SELL: u32 = 1;
    pub const BUY: u32 = 2;
    pub const LOAN_OFFER: u32 = 3;
    pub const LOAN_REPAY: u32 = 4;
    pub const GIFT: u32 = 5;
    pub const THEFT: u32 = 6;
    pub const GOSSIP: u32 = 7;
    pub const ELECTION: u32 = 8;
    pub const DONATE: u32 = 9;
    pub const MARRIAGE: u32 = 10;
}

/// Sabah iş kimlikleri.
pub mod job {
    pub const FARM: i32 = 0;
    pub const WOOD: i32 = 1;
    pub const FISH: i32 = 2;
    pub const QUARRY: i32 = 3;
    pub const MILL: i32 = 4;
    pub const BAKE: i32 = 5;
    pub const SMITH: i32 = 6;
    pub const REST: i32 = 7;
}

#[inline]
pub fn coins_lo_hi(io: &WbIo) -> u64 {
    (io.coins_lo as u64) | ((io.coins_hi as u64) << 32)
}

/// Motora bırak: bu kararı gömülü sıradan kasabalı versin.
pub const DEFER: i32 = i32::MIN;

/// Bot giriş noktası: `karar(&mut WbIo) -> i32` işlevini dışa aktarır.
/// Dönen değer birincil karar (`out_a` ile aynı yazılmalıdır).
#[macro_export]
macro_rules! define_bot {
    ($decide:ident) => {
        #[panic_handler]
        fn __kb_panic(_: &core::panic::PanicInfo) -> ! {
            core::arch::wasm32::unreachable()
        }

        #[no_mangle]
        #[allow(deref_nullptr)]
        pub extern "C" fn wb_decide() -> i32 {
            // Adres 0 geçerli WASM belleğidir; `black_box` derleyicinin
            // null-kanıtını perdeleyip `unreachable` üretmesini engeller.
            let io = unsafe { &mut *(core::hint::black_box(0usize) as *mut $crate::WbIo) };
            let a = $decide(io);
            io.out_a = a;
            a
        }
    };
}

/// Parametreli bot: ayar genomu bildirir (`wb_params`, `wb_param_default`).
/// `params` en çok 16 varsayılan değer.
#[macro_export]
macro_rules! define_bot_with_params {
    ($decide:ident, [$($v:expr),*]) => {
        const __KB_DEFAULTS: &[f32] = &[$($v),*];

        #[panic_handler]
        fn __kb_panic(_: &core::panic::PanicInfo) -> ! {
            core::arch::wasm32::unreachable()
        }

        #[no_mangle]
        pub extern "C" fn wb_params() -> i32 {
            __KB_DEFAULTS.len() as i32
        }

        #[no_mangle]
        pub extern "C" fn wb_param_default(i: i32) -> f32 {
            __KB_DEFAULTS.get(i as usize).copied().unwrap_or(0.5)
        }

        #[no_mangle]
        #[allow(deref_nullptr)]
        pub extern "C" fn wb_decide() -> i32 {
            // Adres 0 geçerli WASM belleğidir; `black_box` derleyicinin
            // null-kanıtını perdeleyip `unreachable` üretmesini engeller.
            let io = unsafe { &mut *(core::hint::black_box(0usize) as *mut $crate::WbIo) };
            let a = $decide(io);
            io.out_a = a;
            a
        }
    };
}

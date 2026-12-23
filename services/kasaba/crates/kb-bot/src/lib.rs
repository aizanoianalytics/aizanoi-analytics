//! WASM hane botu: `wasmi` ile yakıt/bellek sınırlı çalıştırma.
//!
//! Bot `.wasm` dosyası içe aktarım yapamaz, `memory` ve `wb_decide() -> i32`
//! dışa aktarır. Girdi/çıktı yapısı adres 0'daki [`WbIo`] bloğudur
//! (ayrıntı: `docs/BOT_API.md`). Karar başına yakıt
//! [`FUEL_PER_DECISION`], tuzak/yakıt aşımı o kararın varsayılan
//! (sıradan kasabalı) davranışa dönmesine ve hata sayacına yol açar.
use kb_core::{
    HouseholdBot, WbIo, WbOut, FUEL_PER_DECISION, MAX_BOT_BYTES, MAX_BOT_PAGES, MAX_PARAMS,
};
use std::sync::atomic::{AtomicU64, Ordering};
use wasmi::{
    errors::{MemoryError, TableError},
    Config, Engine, Linker, Module, ResourceLimiter, Store,
};

struct BotLimiter;

impl ResourceLimiter for BotLimiter {
    fn memory_growing(
        &mut self,
        _current: usize,
        desired: usize,
        maximum: Option<usize>,
    ) -> Result<bool, MemoryError> {
        let cap = MAX_BOT_PAGES * 65536;
        Ok(desired <= cap && maximum.is_none_or(|m| desired <= m))
    }

    fn table_growing(
        &mut self,
        _current: u32,
        desired: u32,
        maximum: Option<u32>,
    ) -> Result<bool, TableError> {
        Ok(desired <= 1024 && maximum.is_none_or(|m| desired <= m))
    }
}

/// wasmi ile çalışan hane botu.
pub struct WasmBot {
    name: String,
    engine: Engine,
    module: Module,
    params: [f32; MAX_PARAMS],
    nparams: u8,
    errors: AtomicU64,
    traps: AtomicU64,
}

impl WasmBot {
    /// `.wasm` baytlarından yükle ve arayüzü doğrula.
    pub fn load(name: &str, bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_BOT_BYTES {
            return Err(format!(
                "bot dosyası çok büyük: {} bayt (sınır {})",
                bytes.len(),
                MAX_BOT_BYTES
            ));
        }
        let mut config = Config::default();
        config.consume_fuel(true);
        let engine = Engine::new(&config);
        let module = Module::new(&engine, bytes).map_err(|e| format!("derleme: {e}"))?;
        if module.imports().next().is_some() {
            return Err("içe aktarım yasak: bot yalnız kendi belleğiyle çalışır".to_owned());
        }
        let probe = Probe::open(&engine, &module)?;
        if probe.pages > MAX_BOT_PAGES {
            return Err(format!(
                "bellek çok büyük: {} sayfa (sınır {})",
                probe.pages, MAX_BOT_PAGES
            ));
        }
        Ok(Self {
            name: name.to_owned(),
            engine,
            module,
            params: probe.params,
            nparams: probe.nparams,
            errors: AtomicU64::new(0),
            traps: AtomicU64::new(0),
        })
    }

    /// Dosyadan yükle.
    pub fn load_file(path: &std::path::Path) -> Result<Self, String> {
        let bytes =
            std::fs::read(path).map_err(|e| format!("{} okunamadı: {e}", path.display()))?;
        let name = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("bot")
            .to_owned();
        Self::load(&name, &bytes)
    }

    /// Tuzak/yakıt dışı dahil toplam başarısız karar (motor varsayılana döndü).
    pub fn trap_count(&self) -> u64 {
        self.traps.load(Ordering::Relaxed)
    }

    fn run(&self, io: &WbIo) -> Result<(i32, i32, [u8; 256], [u8; 64]), String> {
        let mut store = Store::new(&self.engine, BotLimiter);
        store.limiter(|s| s);
        store
            .set_fuel(FUEL_PER_DECISION)
            .map_err(|e| format!("yakıt: {e}"))?;
        let linker = Linker::<BotLimiter>::new(&self.engine);
        let instance = linker
            .instantiate(&mut store, &self.module)
            .and_then(|pre| pre.start(&mut store))
            .map_err(|e| format!("örnekleme: {e}"))?;
        let memory = instance
            .get_memory(&store, "memory")
            .ok_or_else(|| "dişa aktarılan `memory` yok".to_string())?;
        if memory.data_size(&store) > MAX_BOT_PAGES * 65536 {
            return Err("bellek sınırı aşıldı".to_owned());
        }
        if memory.data_size(&store) < WbIo::SIZE {
            return Err("bellek G/Ç bloğundan küçük".to_owned());
        }
        memory
            .write(&mut store, 0, io.as_bytes())
            .map_err(|e| format!("yazma: {e}"))?;
        let decide = instance
            .get_typed_func::<(), i32>(&store, "wb_decide")
            .map_err(|e| format!("`wb_decide() -> i32` yok: {e}"))?;
        let ret = decide
            .call(&mut store, ())
            .map_err(|e| format!("tuzak/yakıt: {e}"))?;
        let mut buf = [0u8; WbIo::SIZE];
        memory
            .read(&store, 0, &mut buf)
            .map_err(|e| format!("okuma: {e}"))?;
        let back = WbIo::from_bytes(&buf).ok_or_else(|| "G/Ç bloğu okunamadı".to_string())?;
        Ok((ret, back.out_b, back.house_mem, back.self_mem))
    }
}

impl Clone for WasmBot {
    fn clone(&self) -> Self {
        Self {
            name: self.name.clone(),
            engine: self.engine.clone(),
            module: self.module.clone(),
            params: self.params,
            nparams: self.nparams,
            errors: AtomicU64::new(0),
            traps: AtomicU64::new(0),
        }
    }
}

impl HouseholdBot for WasmBot {
    fn name(&self) -> &str {
        &self.name
    }
    fn param_count(&self) -> u8 {
        self.nparams
    }
    fn default_params(&self) -> [f32; MAX_PARAMS] {
        self.params
    }
    fn decide(&self, io: &WbIo) -> WbOut {
        match self.run(io) {
            Ok((a, b, house_mem, self_mem)) => WbOut {
                a,
                b,
                house_mem,
                self_mem,
                error: false,
            },
            Err(_) => {
                self.errors.fetch_add(1, Ordering::Relaxed);
                self.traps.fetch_add(1, Ordering::Relaxed);
                WbOut {
                    a: kb_core::DEFER,
                    b: 0,
                    house_mem: [0; 256],
                    self_mem: [0; 64],
                    error: true,
                }
            }
        }
    }
    fn error_count(&self) -> u64 {
        self.errors.load(Ordering::Relaxed)
    }
}

struct Probe {
    pages: usize,
    params: [f32; MAX_PARAMS],
    nparams: u8,
}

impl Probe {
    fn open(engine: &Engine, module: &Module) -> Result<Self, String> {
        let mut store = Store::new(engine, BotLimiter);
        store.limiter(|s| s);
        store
            .set_fuel(FUEL_PER_DECISION)
            .map_err(|e| format!("yakıt: {e}"))?;
        let linker = Linker::<BotLimiter>::new(engine);
        let instance = linker
            .instantiate(&mut store, module)
            .and_then(|pre| pre.start(&mut store))
            .map_err(|e| format!("örnekleme: {e}"))?;
        let memory = instance
            .get_memory(&store, "memory")
            .ok_or_else(|| "dışa aktarılan `memory` yok".to_string())?;
        instance
            .get_typed_func::<(), i32>(&store, "wb_decide")
            .map_err(|_| "`wb_decide() -> i32` dışa aktarılmalı".to_string())?;
        let data_size = memory.data_size(&store);
        if data_size < WbIo::SIZE {
            return Err(format!(
                "bellek çok küçük: {} bayt (en az {} bayt gerekir)",
                data_size,
                WbIo::SIZE
            ));
        }
        let pages = data_size / 65536;
        let mut params = [0.0; MAX_PARAMS];
        let mut nparams = 0;
        if let Ok(f) = instance.get_typed_func::<(), i32>(&store, "wb_params") {
            let n = f
                .call(&mut store, ())
                .map_err(|e| format!("wb_params: {e}"))?;
            if !(0..=MAX_PARAMS as i32).contains(&n) {
                return Err(format!("wb_params aralık dışı: {n}"));
            }
            nparams = n as u8;
            for p in params.iter_mut().take(nparams as usize) {
                *p = 0.5;
            }
            if nparams > 0 {
                if let Ok(def) =
                    instance.get_typed_func::<i32, f32>(&store, "wb_param_default")
                {
                    for i in 0..nparams {
                        if let Ok(v) = def.call(&mut store, i as i32) {
                            params[i as usize] = if v.is_finite() {
                                v.clamp(0., 1.)
                            } else {
                                0.5
                            };
                        }
                    }
                }
            }
        }
        Ok(Self {
            pages,
            params,
            nparams,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::offset_of;

    /// SDK yapısı motor yapısıyla birebir aynı olmalı (tek ABI).
    #[test]
    fn sdk_ile_abi_ayni() {
        assert_eq!(
            std::mem::size_of::<WbIo>(),
            std::mem::size_of::<kb_bot_sdk::WbIo>()
        );
        assert_eq!(WbIo::SIZE, kb_bot_sdk::WbIo::SIZE);
        assert_eq!(offset_of!(WbIo, kind), offset_of!(kb_bot_sdk::WbIo, kind));
        assert_eq!(
            offset_of!(WbIo, payload_u),
            offset_of!(kb_bot_sdk::WbIo, payload_u)
        );
        assert_eq!(
            offset_of!(WbIo, house_mem),
            offset_of!(kb_bot_sdk::WbIo, house_mem)
        );
        assert_eq!(offset_of!(WbIo, out_a), offset_of!(kb_bot_sdk::WbIo, out_a));
        assert_eq!(offset_of!(WbIo, out_b), offset_of!(kb_bot_sdk::WbIo, out_b));
        assert_eq!(WbIo::SIZE, 736);
    }

    fn wat_bot(wat: &str) -> WasmBot {
        let wasm = wat::parse_str(wat).unwrap();
        WasmBot::load("sinama", &wasm).unwrap()
    }

    const HONEST_WAT: &str = r#"
        (module
            (memory (export "memory") 1)
            (func (export "wb_decide") (result i32) i32.const 0))"#;

    const SPIKY_WAT: &str = r#"
        (module
            (memory (export "memory") 1)
            (func (export "wb_decide") (result i32)
                (i32.load (i32.const 0))))"#;

    const LOOP_WAT: &str = r#"
        (module
            (memory (export "memory") 1)
            (func (export "wb_decide") (result i32)
                (loop (br 0))
                i32.const 0))"#;

    /// SPIKY: `kind` alanını (ofset 0) çıkış diye aynen döndürür.
    #[test]
    fn wasm_bot_temel_karar() {
        let bot = wat_bot(SPIKY_WAT);
        let mut io = WbIo::zero();
        io.kind = 5;
        let out = bot.decide(&io);
        assert!(!out.error);
        assert_eq!((out.a, out.b), (5, 0));
        assert_eq!(bot.error_count(), 0);
    }

    /// Sonsuz döngü yakıta takılır, motor varsayılana döner + sayaç artar.
    #[test]
    fn yakit_asimi_varsayilana_doner() {
        let bot = wat_bot(LOOP_WAT);
        let io = WbIo::zero();
        let out = bot.decide(&io);
        assert!(out.error);
        assert_eq!(out.a, kb_core::DEFER);
        assert_eq!(bot.error_count(), 1);
        assert_eq!(bot.trap_count(), 1);
    }

    /// Bellek ve arayüz sınırları yüklemede elenir.
    #[test]
    fn sinirlar_yuklemede_elenir() {
        let big_mem = "(module (memory (export \"memory\") 17)
            (func (export \"wb_decide\") (result i32) i32.const 0))";
        assert!(wat::parse_str(big_mem).ok().and_then(|w| WasmBot::load("x", &w).ok()).is_none());
        let import = "(module (import \"e\" \"f\" (func)) (memory (export \"memory\") 1)
            (func (export \"wb_decide\") (result i32) i32.const 0))";
        assert!(wat::parse_str(import).ok().and_then(|w| WasmBot::load("x", &w).ok()).is_none());
        let no_fn = "(module (memory (export \"memory\") 1))";
        assert!(wat::parse_str(no_fn).ok().and_then(|w| WasmBot::load("x", &w).ok()).is_none());
        assert!(WasmBot::load("x", &vec![0u8; MAX_BOT_BYTES + 1]).is_err());
    }

    /// Aynı girdi her zaman aynı çıktı (10.000 rastgele girdi).
    #[test]
    fn wasm_bot_belirlenimci() {
        let bot = wat_bot(HONEST_WAT);
        let mut rng = kb_core::rng::Rng::new(99);
        let mut io = WbIo::zero();
        for _ in 0..10_000 {
            for b in io.as_bytes_mut() {
                *b = rng.next_u64() as u8;
            }
            let (x, y) = (bot.decide(&io), bot.decide(&io));
            assert!(!x.error && !y.error);
            assert_eq!((x.a, x.b, x.house_mem, x.self_mem), (y.a, y.b, y.house_mem, y.self_mem));
        }
        assert_eq!(bot.error_count(), 0);
    }

    /// Çalışma anında `memory.grow` ile sınır üstü bellek büyütme reddedilir ve NaN ayar temizlenir.
    #[test]
    fn bellek_buyutme_ve_nan_ayar_korunur() {
        let grow_wat = r#"
            (module
                (memory (export "memory") 1)
                (func (export "wb_decide") (result i32)
                    (memory.grow (i32.const 100)))
                (func (export "wb_params") (result i32) i32.const 1)
                (func (export "wb_param_default") (param i32) (result f32)
                    f32.const nan))"#;
        let bot = wat_bot(grow_wat);
        assert!(bot.default_params()[0].is_finite());
        assert_eq!(bot.default_params()[0], 0.5);
        let io = WbIo::zero();
        let out = bot.decide(&io);
        assert!(!out.error);
        assert_eq!(out.a, -1);
    }

    /// İki örnek botla 50 yıllık turnuva çalışıyor.
    #[test]
    #[ignore = "50 yıllık turnuva; release kipinde çalıştırılır"]
    fn elli_yillik_turnuva_iki_bot() {
        use std::sync::Arc;
        let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let a = root.join("../../bots/durust_esnaf.wasm");
        let b = root.join("../../bots/firsatci.wasm");
        for p in [&a, &b] {
            assert!(p.exists(), "{} yok: önce örnek botları derle", p.display());
        }
        let (b0, b1) = (
            WasmBot::load_file(&a).unwrap(),
            WasmBot::load_file(&b).unwrap(),
        );
        println!(
            "botlar: {} ({} ayar) / {} ({} ayar)",
            b0.name(),
            b0.param_count(),
            b1.name(),
            b1.param_count()
        );
        let (a_bot, b_bot): (Arc<dyn kb_core::HouseholdBot>, Arc<dyn kb_core::HouseholdBot>) =
            (Arc::new(b0), Arc::new(b1));
        let mut sim = kb_core::Sim::new(1);
        for h in 0..16 {
            sim.register_bot(h, if h % 2 == 0 { a_bot.clone() } else { b_bot.clone() });
        }
        for _ in 0..50 {
            sim.run_days(kb_core::DAYS_PER_YEAR);
        }
        let s = sim.stats();
        let t = sim.town_stats();
        println!(
            "50y: nüfus {} servet {:.1} hile {:.2}% hatalar a={} b={}",
            s.population,
            s.mean_wealth,
            t.cheat_rate * 100.,
            a_bot.error_count(),
            b_bot.error_count()
        );
        assert!(s.population > 0);
    }
}

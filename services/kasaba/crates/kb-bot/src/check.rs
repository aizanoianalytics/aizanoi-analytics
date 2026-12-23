//! `kb-bot-check`: bot.wasm'ı 10.000 rastgele girdiyle dener.
//!
//! ```sh
//! kb-bot-check bots/durust_esnaf.wasm [--inputs 10000]
//! ```
//! Rapor: tuzak/yakıt sayısı, belirlenimcilik (aynı girdi iki kez),
//! her karar türünde dağılım.
use kb_bot::WasmBot;
use kb_core::{rng::Rng, HouseholdBot, WbIo};
use std::path::PathBuf;

fn main() {
    let mut args = std::env::args().skip(1);
    let mut file: Option<String> = None;
    let mut inputs = 10_000usize;
    while let Some(a) = args.next() {
        match a.as_str() {
            "-h" | "--help" => {
                println!("kullanım: kb-bot-check bot.wasm [--inputs N]");
                return;
            }
            "--inputs" => {
                inputs = args
                    .next()
                    .and_then(|v| v.parse::<usize>().ok())
                    .filter(|&n| n > 0)
                    .unwrap_or_else(|| {
                        eprintln!("--inputs: pozitif sayı ver");
                        std::process::exit(2);
                    });
            }
            _ if a.starts_with('-') => {
                eprintln!("bilinmeyen seçenek: {a}\nkullanım: kb-bot-check bot.wasm [--inputs N]");
                std::process::exit(2);
            }
            _ if file.is_none() => file = Some(a),
            _ => {
                eprintln!("kullanım: kb-bot-check bot.wasm [--inputs N]");
                std::process::exit(2);
            }
        }
    }
    let file = file.unwrap_or_else(|| {
        eprintln!("kullanım: kb-bot-check bot.wasm [--inputs N]");
        std::process::exit(2);
    });
    let bot = WasmBot::load_file(&PathBuf::from(&file)).unwrap_or_else(|e| {
        eprintln!("yükleme: {e}");
        std::process::exit(1);
    });
    let mut rng = Rng::new(0xC4E6);
    let mut io = WbIo::zero();
    let (mut ok, mut err, mut mismatch) = (0usize, 0usize, 0usize);
    let mut kinds = [0usize; 11];
    let mut zeros = 0usize;
    for n in 0..inputs {
        for b in io.as_bytes_mut() {
            *b = rng.next_u64() as u8;
        }
        io.kind = (rng.next_u64() % 11) as u32;
        io.n_trust = io.n_trust.min(8);
        io.n_params = io.n_params.min(16);
        kinds[io.kind as usize] += 1;
        let x = bot.decide(&io);
        let y = bot.decide(&io);
        if x.error || y.error {
            err += 1;
            let _ = n;
            continue;
        }
        ok += 1;
        if x.a == 0 && x.b == 0 {
            zeros += 1;
        }
        if x.a != y.a || x.b != y.b || x.house_mem != y.house_mem || x.self_mem != y.self_mem {
            mismatch += 1;
        }
    }
    println!("bot: {file}");
    println!("girdi: {inputs} (11 karar türüne dağıtıldı)");
    println!("başarılı karar: {ok}, hata/tuzak/yakıt: {err}");
    println!("belirlenimcilik ihlali: {mismatch}");
    println!("sıfır karar oranı: {zeros}/{ok}");
    println!("tür dağılımı: {kinds:?}");
    println!("bot hata sayacı: {}", bot.error_count());
    if err > 0 || mismatch > 0 {
        std::process::exit(1);
    }
}

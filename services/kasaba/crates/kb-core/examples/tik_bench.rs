//! Doğal nüfusla tanı koşusu. 200 kişilik bütçe için tools/qa/tik.py kullan.
use kb_core::{Sim, DAYS_PER_YEAR, TICKS_PER_DAY};
use std::{hint::black_box, time::Instant};

// Bütçe koşusunda tik başına saat çağrısı yok; ölçümden sonra sonucu tüket.
fn five_days(mut sim: Sim) -> u128 {
    let start = Instant::now();
    sim.run_days(5);
    let ns = start.elapsed().as_nanos();
    assert_eq!(black_box(&sim).tick(), u64::from(5 * TICKS_PER_DAY));
    ns
}

pub fn run(make: fn() -> Sim) {
    let cold = five_days(make());
    let warmup = five_days(make());
    let hot = five_days(make());
    let mut sim = make();
    let n = TICKS_PER_DAY * (DAYS_PER_YEAR + 1);
    let mut times = Vec::with_capacity(n as usize);
    for _ in 0..n {
        let start = Instant::now();
        sim.step();
        times.push(start.elapsed().as_nanos());
    }
    assert_eq!(black_box(&sim).tick(), u64::from(n));
    println!(
        "{}",
        serde_json::json!({
            "seed": 1, "day": TICKS_PER_DAY, "year": DAYS_PER_YEAR,
            "cold_ns": cold, "warmup_ns": warmup, "hot_ns": hot, "ticks_ns": times,
        })
    );
}

#[allow(dead_code)]
fn main() {
    run(|| Sim::new(1));
}

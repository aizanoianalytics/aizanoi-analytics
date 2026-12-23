//! Kalabalık hareketi ölçümü ("sinek sürüsü" teşhisi). Yalnız ölçer.
//! cargo run -p kb-exp --release --example hareket -- [tohum] [gün]
//! Saat başına: dışarıdaki kişi, yürüyen, tek dakikada en çok yola çıkan,
//! 1 karo içinde ≥3 komşusu olan dışarıdakilerin payı (kümelenme),
//! yürüyenlerden 1,5 karo içinde aynı yöne yürüyen komşusu olanların payı (kol).
use kb_core::{LawSwitches, Sim};
const DAY: u64 = 1440;

fn main() {
    let mut args = std::env::args().skip(1);
    let seed: u64 = args.next().and_then(|s| s.parse().ok()).unwrap_or(7);
    let day: u32 = args.next().and_then(|s| s.parse().ok()).unwrap_or(1500);
    let mut sim = Sim::new(seed);
    sim.set_law_switches(LawSwitches::town());
    sim.run_days(day);
    let mut prev: Vec<(u32, f32, f32, bool)> = Vec::new();
    let mut was_moving: std::collections::BTreeSet<u32> = Default::default();
    let mut starts_peak = (0usize, 0u64);
    let mut hour = [(0usize, 0usize, 0usize, 0usize, 0usize, 0usize, 0usize); 24];
    let mut peak_minute = (0usize, 0u64);
    for m in 0..DAY {
        sim.step();
        let snap = sim.snapshot();
        let cur: Vec<(u32, f32, f32, bool)> = snap
            .people
            .iter()
            .map(|p| (p.id, p.x, p.y, p.indoors))
            .collect();
        let h = (m / 60) as usize;
        let mut movers = Vec::new();
        let mut departures = 0usize;
        let mut starts = 0usize;
        let mut moving_now = std::collections::BTreeSet::new();
        for &(id, x, y, ind) in &cur {
            if let Ok(k) = prev.binary_search_by_key(&id, |p| p.0) {
                let (_, px, py, pind) = prev[k];
                let d = ((x - px).powi(2) + (y - py).powi(2)).sqrt();
                if !ind && d > 0.01 {
                    movers.push((x, y, x - px, y - py));
                    moving_now.insert(id);
                    if !was_moving.contains(&id) {
                        starts += 1;
                    }
                    if pind {
                        departures += 1;
                    }
                }
            }
        }
        let outdoor: Vec<(f32, f32)> =
            cur.iter().filter(|p| !p.3).map(|p| (p.1, p.2)).collect();
        let clumped = outdoor
            .iter()
            .filter(|a| {
                outdoor
                    .iter()
                    .filter(|b| (a.0 - b.0).abs() <= 1.0 && (a.1 - b.1).abs() <= 1.0)
                    .count()
                    > 3
            })
            .count();
        let column = movers
            .iter()
            .filter(|a| {
                movers.iter().any(|b| {
                    let d2 = (a.0 - b.0).powi(2) + (a.1 - b.1).powi(2);
                    let dot = a.2 * b.2 + a.3 * b.3;
                    d2 > 1e-6 && d2 <= 2.25 && dot > 0.0
                })
            })
            .count();
        let e = &mut hour[h];
        e.0 += outdoor.len();
        e.1 += movers.len();
        e.2 = e.2.max(departures);
        e.3 += clumped;
        e.4 += column;
        e.5 += 1;
        e.6 = e.6.max(movers.len());
        if departures > peak_minute.0 {
            peak_minute = (departures, m);
        }
        if movers.len() >= 30 {
            println!("dk {:02}:{:02} yürüyen {}", m / 60, m % 60, movers.len());
        }
        if starts > starts_peak.0 {
            starts_peak = (starts, m);
        }
        was_moving = moving_now;
        prev = cur;
    }
    println!("tohum {seed} gün {day} nüfus {}", sim.snapshot().people.len());
    println!("saat dışarı yürüyen enÇokYürüyen tekDkÇıkış küme% kol%");
    for (h, e) in hour.iter().enumerate() {
        let n = e.5.max(1) as f32;
        let out = e.0 as f32 / n;
        let mov = e.1 as f32 / n;
        println!(
            "{h:02}   {out:6.1} {mov:6.1} {:6} {:6} {:5.0} {:5.0}",
            e.6,
            e.2,
            100.0 * e.3 as f32 / e.0.max(1) as f32,
            100.0 * e.4 as f32 / e.1.max(1) as f32
        );
    }
    println!(
        "en çok harekete geçen (dışarıdakiler dahil): {} kişi, {:02}:{:02}",
        starts_peak.0,
        starts_peak.1 / 60,
        starts_peak.1 % 60
    );
    println!(
        "en yoğun çıkış: {} kişi aynı dakikada, {:02}:{:02}",
        peak_minute.0,
        peak_minute.1 / 60,
        peak_minute.1 % 60
    );
}

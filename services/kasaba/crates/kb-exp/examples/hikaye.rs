//! Hikâye eleği çıktısı: belli bir günde son N günün hikâyeleri.
//! cargo run -p kb-exp --release --example hikaye -- [tohum] [gün] [geriye_gün]
use kb_core::{LawSwitches, Sim};

fn main() {
    let mut args = std::env::args().skip(1);
    let seed: u64 = args.next().and_then(|s| s.parse().ok()).unwrap_or(7);
    let day: u32 = args.next().and_then(|s| s.parse().ok()).unwrap_or(1500);
    let back: u64 = args.next().and_then(|s| s.parse().ok()).unwrap_or(60);
    let mut sim = Sim::new(seed);
    sim.set_law_switches(LawSwitches::town());
    sim.run_days(day);
    let now = u64::from(day);
    let stories = sim.stories(now.saturating_sub(back));
    println!("tohum {seed} gün {day}: son {back} günde {} hikâye", stories.len());
    let mut by_kind = std::collections::BTreeMap::new();
    for s in &stories {
        *by_kind.entry(s.kind.label()).or_insert(0) += 1;
    }
    println!("türler: {by_kind:?}");
    let full = std::env::var("KB_ALL").is_ok();
    for s in stories.iter().take(if full { usize::MAX } else { 12 }) {
        println!("\n[{}] {}  (ağırlık {:.1})", s.kind.label(), s.title, s.weight);
        for b in &s.beats {
            println!("   {:>5}. gün  {}", b.day + 1, b.text);
        }
    }
    if std::env::var("KB_WHY").is_ok() {
        for s in stories.iter().take(6) {
            let Some(b) = s.beats.last() else { continue };
            println!("
== NEDEN? {}", b.text);
            for w in sim.explain(b.day, &b.text) {
                println!("{}{}", "   ".repeat(w.depth as usize), w.text);
            }
        }
    }
}

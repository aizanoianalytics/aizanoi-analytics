//! Balon/karşı taraf teşhisi (yalnız ölçer).
use kb_core::Sim;
fn main() {
    let mut a = std::env::args().skip(1);
    let seed: u64 = a.next().and_then(|s| s.parse().ok()).unwrap_or(7);
    let day: u32 = a.next().and_then(|s| s.parse().ok()).unwrap_or(1500);
    let minute: u32 = a.next().and_then(|s| s.parse().ok()).unwrap_or(1112);
    let mut sim = Sim::new(seed);
    sim.run_days(day);
    for _ in 0..minute {
        sim.step();
    }
    let s = sim.snapshot();
    let mut acts = std::collections::BTreeMap::new();
    for p in &s.people {
        if !p.indoors {
            *acts.entry(format!("{:?}", p.activity)).or_insert(0) += 1;
        }
    }
    let bub = s.people.iter().filter(|p| p.bubble.is_some()).count();
    let tgt = s.people.iter().filter(|p| p.bubble_target.is_some()).count();
    println!("dışarı faaliyetler {acts:?}");
    println!("balon {bub}, hedefli {tgt}");
    for p in s.people.iter().filter(|p| p.bubble.is_some()).take(12) {
        println!("  {} {:?} -> {:?} ({:?}, iç {})", p.id, p.bubble, p.bubble_target, p.activity, p.indoors);
    }
}

//! Tarayıcı aynası: checkpoint JSON'undan sürdürülen dünya, kesintisiz dünyayla
//! aynı tikte aynı durumu üretmelidir (web 16× akışı buna dayanır).
use kb_core::TICKS_PER_DAY;
use kb_run::Timeline;

fn state(t: &Timeline) -> String {
    serde_json::to_string(t.sim()).unwrap()
}

#[test]
fn checkpoint_resume_matches_continuous_run() {
    let day = u64::from(TICKS_PER_DAY);
    let mut a = Timeline::new(7843282);
    a.advance_to(3 * day);
    let json = serde_json::to_vec(&a).unwrap();
    let mut b: Timeline = serde_json::from_slice(&json).unwrap();
    let t0 = std::time::Instant::now();
    a.advance_to(4 * day + 517);
    let per_tick = t0.elapsed().as_secs_f64() / (day + 517) as f64;
    b.advance_to(4 * day + 517);
    eprintln!("tik başına {:.3} ms", per_tick * 1e3);
    assert_eq!(a.sim().tick(), b.sim().tick());
    assert!(state(&a) == state(&b), "checkpoint'ten sürdürülen dünya ayrıştı");
}

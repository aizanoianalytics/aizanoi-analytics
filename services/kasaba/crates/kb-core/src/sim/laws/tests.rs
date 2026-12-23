use super::*;

#[test]
fn dedikodu_anlatana_guven_oraninda_yayilir() {
    fn perceived(trust: f32) -> f32 {
        let mut sim = Sim::new(5);
        let (speaker, seller) = (sim.people[1].id, sim.people[2].id);
        for p in &mut sim.people[..2] {
            p.tile = sim.market;
            p.activity = Activity::Trading;
        }
        sim.people[0].trust.insert(speaker, trust);
        sim.people[1].genome.honesty = 1.;
        sim.people[1].personality.honesty = 1.;
        sim.people[1].personality.agreeableness = 1.;
        sim.people[1].remember(0, seller, Interaction::ShortWeight, -0.5);
        sim.company(sim.market, Activity::Trading);
        sim.people[0].attitude(seller)
    }
    assert_eq!(perceived(-0.5), 0.);
    assert!(perceived(0.8) < perceived(0.3));
}

#[test]
fn temerrut_guveni_cokertir_ve_sikayet_edilir() {
    let mut sim = Sim::new(5);
    let (borrower, lender) = (sim.people[0].id, sim.people[5].id);
    sim.people[0].coins = 0;
    sim.homes[0].coins = 0;
    sim.people[5].trust.insert(borrower, 0.8);
    sim.laws.debts.push(Debt {
        borrower,
        lender,
        principal: 500,
        balance: 550,
        rate: 0.1,
        due: 1,
        collateral: 0,
    });
    sim.settle_debts();
    assert_eq!(sim.person_detail(borrower).unwrap().debts.len(), 1);
    sim.day = 1;
    sim.settle_debts();
    assert_eq!(sim.town_stats().defaults, 1);
    assert!(sim.people[5].attitude(borrower) < -0.99);
    assert!(matches!(
        sim.laws.complaints.as_slice(),
        [Complaint::Debt(..)]
    ));
}

#[test]
fn kayitsiz_satis_iddiasi_itibari_dusurur() {
    let mut sim = Sim::new(5);
    let (source, target) = (sim.people[1].id, sim.people[2].id);
    for p in &mut sim.people[..2] {
        p.tile = sim.market;
        p.activity = Activity::Trading;
    }
    sim.day = 2;
    sim.people[0].trust.insert(source, 0.7);
    sim.people[0].trust.insert(target, -0.2);
    // İddia sahibiyle değil, hakkında konuşulan kişiyle karşılaşınca tartı kaydı denetlenir.
    sim.people[1].tile = sim.people[3].tile;
    sim.people[2].tile = sim.market;
    sim.people[2].activity = Activity::Trading;
    sim.people[0]
        .law
        .rumors
        .push_back((source, target, 1, -0.2));
    sim.company(sim.market, Activity::Trading);
    assert!(sim.people[0].attitude(source) < 0.);
    assert_eq!(sim.people[0].attitude(target), 0.);
    assert!(sim.people[1].law.reputation < 0.);
}

#[test]
fn hastalik_yalniz_temasta_yayilir() {
    let mut sim = Sim::new(7);
    for p in &mut sim.people[..40] {
        p.tile = sim.tavern;
        p.indoors = true;
        p.law.illness = 3;
    }
    let alone = sim.people[40].id;
    sim.people[40].tile = sim.market;
    sim.people[41].tile = sim.tavern;
    sim.people[41].indoors = true;
    for _ in 0..12 {
        sim.contacts(false);
    }
    assert!(sim.laws.stats.infections > 0);
    assert!(!sim.person_detail(alone).unwrap().sick);
}

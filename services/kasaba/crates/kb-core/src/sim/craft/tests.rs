use super::*;

fn order(sim: &mut Sim, recipe: usize, buyer: usize) -> Shift {
    let tile = sim.people[0].tile;
    sim.people[0].activity = Activity::Crafting;
    let shift = Shift {
        craft: RECIPES[recipe].id,
        recipe,
        seller: 0,
        buyer,
        plot: None,
        tile,
        cents: if buyer == 0 { 0 } else { 123 },
        cost: 10.0,
        value: 123.0,
        practice: 2.0,
        travel: 0.0,
        opportunity: 10.0,
    };
    sim.craft.shifts.insert(sim.people[0].id, shift);
    shift
}

#[test]
fn catalogue_has_all_branches_and_distinguishes_import_lots() {
    let ids: std::collections::BTreeSet<_> = RECIPES.iter().map(|r| r.id as u8).collect();
    assert_eq!(
        ids.into_iter().collect::<Vec<_>>(),
        // Ayakkabıcı (10) ayrı dal değil: terzi deriden takım giyim (elbise + ayakkabı) diker.
        (1..=21).filter(|&id| id != CraftId::Cobbler as u8).collect::<Vec<_>>()
    );
    let mut sim = Sim::new_with_switches(101, LawSwitches::craft_on());
    let hid = sim.homes[0].house_id;
    sim.homes[0].stock[Good::Tool] = 5.0;
    sim.add_lot(hid, Lot::Copper, 12.0);
    sim.add_lot(hid, Lot::Charcoal, 12.0);
    let farrier = RECIPES.iter().find(|r| r.id == CraftId::Farrier).unwrap();
    assert!(!sim.has_craft_inputs(0, farrier));
    sim.add_lot(hid, Lot::Iron, 1.0);
    assert!(sim.has_craft_inputs(0, farrier));
}

#[test]
fn craft_order_spends_and_delivers_once_only_at_a_valid_site() {
    let mut sim = Sim::new_with_switches(101, LawSwitches::craft_on());
    let buyer = 1;
    sim.homes[buyer].coins = 2_000;
    sim.homes[buyer].stock[Good::Tool] = 1.0;
    sim.homes[0].stock[Good::Tool] = 2.0;
    let recipe = RECIPES
        .iter()
        .position(|r| r.id == CraftId::CharcoalBurner)
        .unwrap();
    let m = sim.total_money_cents();
    sim.homes[0].stock[Good::Wood] = 0.0;
    order(&mut sim, recipe, buyer);
    sim.close_craft_day();
    assert_eq!(sim.homes[buyer].coins, 2_000);
    assert_eq!(sim.craft_lot(buyer, Lot::Charcoal), 0.0);

    sim.homes[0].stock[Good::Wood] = 2.0;
    let order = order(&mut sim, recipe, buyer);
    sim.close_craft_day();
    sim.close_craft_day();
    assert_eq!(sim.homes[buyer].coins, 2_000 - order.cents);
    assert!(sim.craft_lot(buyer, Lot::Charcoal) > 0.4);
    assert!((sim.homes[0].stock[Good::Wood] - 0.90).abs() < 1e-6);
    assert_eq!(sim.craft_metrics().paid_orders, 1);
    assert_eq!(sim.total_money_cents(), m);
}

#[test]
fn terzi_musterinin_gonuyle_diker_tabakci_musterinin_derisiyle_isler() {
    let mut sim = Sim::new_with_switches(101, LawSwitches::craft_on());
    let buyer = 1;
    sim.homes[buyer].coins = 4_000;
    sim.homes[0].stock[Good::Tool] = 2.0;
    sim.homes[0].stock[Good::Wood] = 3.0;
    let m = sim.total_money_cents();
    // Usta hanede gön yok; müşteri kendi gönünü getirir.
    let hid = sim.homes[buyer].house_id;
    sim.add_lot(hid, Lot::Leather, 0.60);
    let tailor = RECIPES.iter().position(|r| r.id == CraftId::Tailor).unwrap();
    assert!(!sim.has_craft_inputs(0, &RECIPES[tailor]));
    assert_eq!(sim.craft_source(0, buyer, &RECIPES[tailor]), Some(buyer));
    order(&mut sim, tailor, buyer);
    sim.close_craft_day();
    assert!(sim.craft_lot(buyer, Lot::Leather) < 0.06, "müşterinin gönü kullanılmalı");
    assert!(sim.craft.outfit(hid) > 0.5, "takım giyim teslim edilmeli");
    // Tabakçı: müşterinin ham derisi işlenip gön olarak müşteriye döner.
    sim.add_lot(hid, Lot::Hide, 0.60);
    let tanner = RECIPES.iter().position(|r| r.id == CraftId::Tanner).unwrap();
    assert_eq!(sim.craft_source(0, buyer, &RECIPES[tanner]), Some(buyer));
    // Tabakçı olmayan zanaat müşteri malıyla çalışmaz.
    let smith = RECIPES.iter().position(|r| r.id == CraftId::CharcoalBurner).unwrap();
    sim.homes[0].stock[Good::Wood] = 0.0;
    assert_eq!(sim.craft_source(0, buyer, &RECIPES[smith]), None);
    assert_eq!(sim.total_money_cents(), m);
}

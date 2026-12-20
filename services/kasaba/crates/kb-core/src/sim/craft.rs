//! Faz Z: aynı sabah/iş kapanışı içinde bütçeli, fiziksel zanaat siparişleri.
use super::*;
use serde::{Deserialize, Serialize};

#[cfg(test)]
mod tests;

/// Bot ABI'sinden ve klasik mal/iş indekslerinden bağımsız dal kimlikleri.
#[repr(u8)]
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
pub enum CraftId {
    Sawyer = 1,
    Joiner = 2,
    Mason = 3,
    Brickmaker = 4,
    CharcoalBurner = 5,
    Farrier = 6,
    EdgeGrinder = 7,
    Coppersmith = 8,
    Tanner = 9,
    Cobbler = 10,
    Saddler = 11,
    Ropemaker = 12,
    Basketmaker = 13,
    Dyer = 14,
    Tailor = 15,
    Brewer = 16,
    Beekeeper = 17,
    Chandlery = 18,
    Midwife = 19,
    Barber = 20,
    Wellwright = 21,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
enum Lot {
    Timber,
    Clay,
    Brick,
    Iron,
    Copper,
    Hide,
    Tallow,
    Leather,
    Reed,
    Cord,
    Dye,
    Bark,
    Honey,
    Wax,
    Charcoal,
}

impl Lot {
    fn price(self) -> u64 {
        match self {
            Self::Clay | Self::Reed | Self::Bark => 65,
            Self::Brick | Self::Cord | Self::Tallow => 140,
            Self::Hide | Self::Honey => 170,
            Self::Leather | Self::Timber | Self::Charcoal | Self::Wax => 210,
            Self::Iron | Self::Dye => 270,
            Self::Copper => 360,
        }
    }
}

#[derive(Clone, Copy)]
enum Material {
    Base(Good),
    Lot(Lot),
}

#[derive(Clone, Copy)]
enum Output {
    Lot(Lot),
    Repair,
    Garment,
    Drink,
    Edge,
    Durable(usize),
    HealthVisit(bool),
    Well,
}

pub(super) const SHOE: usize = 2;
pub(super) const HARNESS: usize = 3;
pub(super) const BASKET: usize = 4;
pub(super) const VESSEL: usize = 5;
pub(super) const LIGHT: usize = 6;
pub(super) const DYED: usize = 7;
pub(super) const HOOVES: usize = 8;

struct Recipe {
    id: CraftId,
    label: &'static str,
    inputs: &'static [(Material, f32)],
    output: Output,
    bench: Option<BuildingKind>,
    difficulty: u32,
}

use Material::{Base, Lot as New};

macro_rules! recipe {
    ($id:ident, $label:literal, [$($input:expr),*], $output:expr, $bench:expr, $difficulty:literal) => {
        Recipe {id: CraftId::$id, label: $label, inputs: &[$($input),*], output: $output, bench: $bench, difficulty: $difficulty}
    };
}

const RECIPES: &[Recipe] = &[
    Recipe {
        id: CraftId::Sawyer,
        label: "keresteci",
        inputs: &[(Base(Good::Wood), 1.15)],
        output: Output::Lot(Lot::Timber),
        bench: None,
        difficulty: 3,
    },
    Recipe {
        id: CraftId::Joiner,
        label: "doğramacı",
        inputs: &[(New(Lot::Timber), 0.50)],
        output: Output::Repair,
        bench: None,
        difficulty: 3,
    },
    Recipe {
        id: CraftId::Mason,
        label: "duvarcı",
        inputs: &[(Base(Good::Stone), 0.95), (Base(Good::Wood), 0.14)],
        output: Output::Repair,
        bench: None,
        difficulty: 3,
    },
    Recipe {
        id: CraftId::CharcoalBurner,
        label: "odun kömürcüsü",
        inputs: &[(Base(Good::Wood), 1.1)],
        output: Output::Lot(Lot::Charcoal),
        bench: None,
        difficulty: 3,
    },
    Recipe {
        id: CraftId::EdgeGrinder,
        label: "ağız bakımcısı",
        inputs: &[(Base(Good::Stone), 0.2), (New(Lot::Charcoal), 0.40)],
        output: Output::Edge,
        bench: Some(BuildingKind::Smithy),
        difficulty: 5,
    },
    Recipe {
        id: CraftId::Tailor,
        // Terzi/giyimci: tabakhaneden aldığı deriden takım giyim (elbise + ayakkabı) diker.
        label: "terzi",
        inputs: &[(New(Lot::Leather), 0.55)],
        output: Output::Garment,
        bench: None,
        difficulty: 3,
    },
    Recipe {
        id: CraftId::Brewer,
        label: "bozacı",
        inputs: &[(Base(Good::Grain), 0.62), (Base(Good::Wood), 0.15)],
        output: Output::Drink,
        bench: None,
        difficulty: 3,
    },
    recipe!(
        Brickmaker,
        "tuğlacı",
        [(New(Lot::Clay), 0.9), (Base(Good::Wood), 0.23)],
        Output::Lot(Lot::Brick),
        Some(BuildingKind::Pottery),
        3
    ),
    recipe!(
        Farrier,
        "nalbant",
        [(New(Lot::Iron), 0.2), (New(Lot::Charcoal), 0.3)],
        Output::Durable(HOOVES),
        Some(BuildingKind::Smithy),
        5
    ),
    recipe!(
        Coppersmith,
        "bakırcı",
        [(New(Lot::Copper), 0.35), (New(Lot::Charcoal), 0.2)],
        Output::Durable(VESSEL),
        Some(BuildingKind::Smithy),
        5
    ),
    // Tabakhane: koyun, keçi ve sığır derisini yerli meşe kabuğunun tanenleriyle (odun) veya ithal kabukla işler.
    recipe!(
        Tanner,
        "tabakçı",
        [(New(Lot::Hide), 0.50), (Base(Good::Wood), 0.12)],
        Output::Lot(Lot::Leather),
        None,
        5
    ),
    recipe!(
        Tanner,
        "tabakçı",
        [(New(Lot::Hide), 0.50), (New(Lot::Bark), 0.25)],
        Output::Lot(Lot::Leather),
        None,
        5
    ),
    recipe!(
        Cobbler,
        "ayakkabıcı",
        [(New(Lot::Leather), 0.35), (New(Lot::Cord), 0.08)],
        Output::Durable(SHOE),
        None,
        3
    ),
    recipe!(
        Saddler,
        "semerci",
        [
            (New(Lot::Leather), 0.43),
            (New(Lot::Timber), 0.2),
            (New(Lot::Cord), 0.15)
        ],
        Output::Durable(HARNESS),
        None,
        3
    ),
    recipe!(
        Ropemaker,
        "ipçi",
        [(New(Lot::Reed), 0.65)],
        Output::Lot(Lot::Cord),
        None,
        1
    ),
    recipe!(
        Basketmaker,
        "sepetçi",
        [(New(Lot::Reed), 0.50), (Base(Good::Wood), 0.12)],
        Output::Durable(BASKET),
        None,
        1
    ),
    recipe!(
        Dyer,
        "boyacı",
        [
            (Base(Good::Cloth), 0.6),
            (New(Lot::Dye), 0.15),
            (Base(Good::Wood), 0.16)
        ],
        Output::Durable(DYED),
        Some(BuildingKind::Dock),
        5
    ),
    recipe!(
        Beekeeper,
        "arıcı",
        [(New(Lot::Timber), 0.2)],
        Output::Lot(Lot::Wax),
        None,
        3
    ),
    recipe!(
        Chandlery,
        "mumcu",
        [(New(Lot::Wax), 0.22), (New(Lot::Cord), 0.10)],
        Output::Durable(LIGHT),
        None,
        3
    ),
    recipe!(
        Chandlery,
        "mumcu",
        [(New(Lot::Tallow), 0.30), (New(Lot::Cord), 0.10)],
        Output::Durable(LIGHT),
        None,
        3
    ),
    recipe!(
        Midwife,
        "ebe",
        [(Base(Good::Cloth), 0.20)],
        Output::HealthVisit(true),
        None,
        5
    ),
    recipe!(
        Barber,
        "berber",
        [(Base(Good::Cloth), 0.08)],
        Output::HealthVisit(false),
        None,
        1
    ),
    recipe!(
        Wellwright,
        "kuyu ustası",
        [
            (New(Lot::Brick), 0.25),
            (New(Lot::Timber), 0.15),
            (New(Lot::Cord), 0.2)
        ],
        Output::Well,
        Some(BuildingKind::Well),
        5
    ),
    // Yün kumaştan takım giyim: dokumacının ürettiği kumaşla deri kıtlığında da giyim sağlanır.
    Recipe {
        id: CraftId::Tailor,
        label: "terzi",
        inputs: &[(Base(Good::Cloth), 0.85)],
        output: Output::Garment,
        bench: None,
        difficulty: 3,
    },
];

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Practice {
    skill: f32,
    first_day: u64,
    shifts: u32,

    delivered: u32,
    journeyman_day: Option<u64>,
    journeyman_shifts: u32,
    master_day: Option<u64>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
struct Shift {
    craft: CraftId,
    recipe: usize,
    buyer: usize,
    seller: usize,
    plot: Option<u32>,
    tile: Tile,
    cents: u64,
    cost: f32,
    value: f32,
    practice: f32,
    travel: f32,
    opportunity: f32,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CraftMetrics {
    pub minutes: [u64; 21],
    pub home_minutes: u64,
    pub winter_minutes: u64,
    pub paid_orders: u64,
    pub master_known_parents: u64,
    pub master_same_parent: u64,
    pub master_unknown_parents: u64,
    pub journeymen: u64,
    pub guild_weeks: u64,
    pub cartel_weeks: u64,
}

#[derive(Default, Serialize, Deserialize)]
pub(super) struct CraftState {
    lots: BTreeMap<u32, BTreeMap<Lot, f32>>,
    pub(super) condition: BTreeMap<u32, [f32; 9]>, // dayanıklı hane sonuçları
    birth_care: BTreeMap<u32, u64>,
    practice: BTreeMap<u32, BTreeMap<CraftId, Practice>>,
    shifts: BTreeMap<u32, Shift>,
    metrics: CraftMetrics,
    recent_sales: BTreeMap<CraftId, BTreeMap<u32, (u64, u64, u64)>>,
    cooperative: BTreeMap<CraftId, (u32, u32)>,
    common_quotes: BTreeMap<CraftId, u64>,
    ceilings: BTreeMap<CraftId, u64>,
    trainees: BTreeMap<u32, (u32, Tile)>,
    notices: Vec<crate::ChronicleEntry>,
    /// Terzilik pratiği olan hanelerin dizini (gün başında güncellenir; kayıt/yüklemede korunur).
    #[serde(default)]
    tailor_homes: std::collections::BTreeSet<usize>,
}

impl CraftState {
    pub(super) fn is_working(&self, person: u32) -> bool {
        self.shifts.contains_key(&person) || self.trainees.contains_key(&person)
    }

    pub(super) fn has_orders(&self) -> bool {
        !self.shifts.is_empty()
    }

    /// Hanenin giyim takımının durumu (elbise ve ayakkabının kötüsü).
    pub(super) fn outfit(&self, house_id: u32) -> f32 {
        self.condition.get(&house_id).map_or(0.0, |row| row[0].min(row[SHOE]))
    }
    /// Kasabadaki toplam deri (ham) ve gön (tabaklanmış) stoku.
    pub(super) fn hide_leather_totals(&self) -> (f32, f32) {
        self.lots.values().fold((0.0, 0.0), |acc, row| {
            (acc.0 + row.get(&Lot::Hide).copied().unwrap_or(0.0), acc.1 + row.get(&Lot::Leather).copied().unwrap_or(0.0))
        })
    }
    /// Kasabada terzilik bilen biri var mı (giyim farkı ancak o zaman görünür).
    pub(super) fn has_tailor(&self) -> bool {
        !self.tailor_homes.is_empty()
    }
    pub(super) fn clothing(&self, house_id: u32) -> f32 {
        self.condition.get(&house_id).map_or(0.0, |row| row[0])
    }
}

impl Sim {
    pub fn craft_metrics(&self) -> &CraftMetrics {
        &self.craft.metrics
    }

    /// Kişinin en belirgin Faz Z zanaat dalını döndürür (en az birkaç gün veya beceri birikmişse).
    pub(super) fn top_craft_vocation(&self, person_id: u32) -> Option<&'static str> {
        let map = self.craft.practice.get(&person_id)?;
        let (&craft_id, pr) = map
            .iter()
            .max_by(|a, b| a.1.shifts.cmp(&b.1.shifts).then(a.1.skill.total_cmp(&b.1.skill)).then(a.0.cmp(b.0)))?;
        if pr.shifts >= 3 || pr.skill >= 0.22 {
            RECIPES.iter().find(|r| r.id == craft_id).map(|r| r.label)
        } else {
            None
        }
    }

    pub(super) fn craft_shift_ids(&self) -> std::collections::BTreeSet<u32> {
        self.craft
            .shifts
            .keys()
            .chain(self.craft.trainees.keys())
            .copied()
            .collect()
    }

    pub fn craft_notices(&self) -> &[crate::ChronicleEntry] {
        &self.craft.notices
    }

    fn craft_lot(&self, home: usize, lot: Lot) -> f32 {
        self.craft
            .lots
            .get(&self.homes[home].house_id)
            .and_then(|row| row.get(&lot))
            .copied()
            .unwrap_or(0.0)
    }

    pub(super) fn craft_condition(&self, home: usize, slot: usize) -> f32 {
        self.craft
            .condition
            .get(&self.homes[home].house_id)
            .map_or(0.0, |row| row[slot])
    }

    pub(super) fn take_honey(&mut self, home: usize, amount: f32) -> f32 {
        let hid = self.homes[home].house_id;
        let Some(row) = self.craft.lots.get_mut(&hid) else {
            return 0.0;
        };
        let Some(val) = row.get_mut(&Lot::Honey) else {
            return 0.0;
        };
        let taken = val.min(amount.max(0.0));
        *val -= taken;
        if *val <= 0.001 {
            row.remove(&Lot::Honey);
        }
        taken
    }

    fn add_lot(&mut self, hid: u32, lot: Lot, amount: f32) {
        *self
            .craft
            .lots
            .entry(hid)
            .or_default()
            .entry(lot)
            .or_default() += amount;
    }

    pub(crate) fn craft_cull_byproducts(&mut self, home: usize, culled: f32) {
        if self.laws.switches.craft_specialization && culled > 0.0 {
            let hid = self.homes[home].house_id;
            self.add_lot(hid, Lot::Hide, culled * 0.65);
            self.add_lot(hid, Lot::Tallow, culled * 0.19);
            // Tuzlanmış deri tabakhaneye satılır: kasabanın en deneyimli tabakçısının hanesi
            // (başka hanedeyse) deriyi parayla alır.
            let tanner_home = self
                .people
                .iter()
                .filter_map(|p| {
                    let s = self.craft.practice.get(&p.id)?.get(&CraftId::Tanner)?.skill;
                    (s >= 0.10).then_some((p.home, s))
                })
                .max_by(|a, b| a.1.total_cmp(&b.1))
                .map(|x| x.0);
            if let Some(th) = tanner_home.filter(|&th| th != home) {
                let qty = self.craft_lot(home, Lot::Hide);
                let cents = (qty * Lot::Hide.price() as f32).round() as u64;
                if qty > 0.05 && cents > 0 && self.homes[th].coins >= cents * 2 {
                    self.homes[th].coins -= cents;
                    self.homes[home].coins += cents;
                    self.homes[home].record_livelihood_income(self.day, cents);
                    if let Some(row) = self.craft.lots.get_mut(&hid) {
                        row.remove(&Lot::Hide);
                    }
                    let thid = self.homes[th].house_id;
                    self.add_lot(thid, Lot::Hide, qty);
                }
            }
        }
    }

    /// Yalnız gerçekleşmiş kervan ziyareti ithal girdi teklif eder.
    pub(crate) fn craft_caravan_inputs(&mut self, capacity: usize) {
        if !self.laws.switches.craft_specialization || !self.laws.switches.caravan {
            return;
        }
        const IMPORTS: [Lot; 6] = [
            Lot::Iron,
            Lot::Copper,
            Lot::Clay,
            Lot::Reed,
            Lot::Dye,
            Lot::Bark,
        ];
        let mut orders = Vec::new();
        for (hi, h) in self.homes.iter().enumerate() {
            if h.members == 0 || h.stock[Good::Tool] < 0.1 {
                continue;
            }
            for recipe in RECIPES {
                if recipe
                    .bench
                    .is_some_and(|kind| self.completed_building_count(kind) == 0)
                {
                    continue;
                }
                let need = self.craft_need(hi, recipe.output, self.repair_plot(hi));
                if need <= 0.10 {
                    continue;
                }
                for &(mat, qty) in recipe.inputs {
                    let New(lot) = mat else {
                        continue;
                    };
                    if IMPORTS.contains(&lot) && self.craft_lot(hi, lot) < qty {
                        orders.push((need, hi, lot, qty));
                    }
                }
            }
        }
        orders.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
        let mut loads = 0;
        for (_, hi, lot, qty) in orders {
            if loads >= capacity {
                break;
            }
            if self.craft_lot(hi, lot) >= qty {
                continue;
            }
            let cents = (qty * lot.price() as f32).ceil() as u64;
            if self.household_usable_budget(hi) < cents {
                continue;
            }
            let hid = self.homes[hi].house_id;
            let paid = self.debit_household(hi, cents);
            self.external_coins += paid;
            self.add_lot(hid, lot, qty);
            self.economy.trades += 1;
            loads += 1;
        }
    }

    fn material_qty(&self, home: usize, mat: Material) -> f32 {
        match mat {
            Base(g) => self.homes[home].stock[g],
            New(l) => self.craft_lot(home, l),
        }
    }

    fn has_material(&self, home: usize, mat: Material, qty: f32) -> bool {
        let reserve = match mat {
            Base(Good::Wood) if self.season == 3 => 0.7 * self.homes[home].members as f32,
            Base(Good::Grain) => 1.15 * self.homes[home].members as f32,
            _ => 0.0,
        };
        self.material_qty(home, mat) >= qty + reserve
    }

    fn has_craft_inputs(&self, home: usize, recipe: &Recipe) -> bool {
        self.homes[home].stock[Good::Tool] >= 0.012
            && recipe.inputs.iter().all(|&(mat, qty)| self.has_material(home, mat, qty))
    }

    /// Tabakçı ve terzi müşterinin getirdiği malzemeyle de çalışır (müşteri derisini
    /// tabakhaneye, gönünü terziye götürür); yakıt ve alet ustadan. Dönüş: işlenmiş
    /// malzemenin (lot) geldiği hane.
    fn craft_source(&self, seller: usize, buyer: usize, recipe: &Recipe) -> Option<usize> {
        if self.has_craft_inputs(seller, recipe) {
            return Some(seller);
        }
        if buyer == seller
            || !matches!(recipe.id, CraftId::Tanner | CraftId::Tailor)
            || self.homes[seller].stock[Good::Tool] < 0.012
        {
            return None;
        }
        recipe
            .inputs
            .iter()
            .all(|&(mat, qty)| match mat {
                New(l) => self.craft_lot(buyer, l) >= qty,
                Base(_) => self.has_material(seller, mat, qty),
            })
            .then_some(buyer)
    }

    /// Tarifteki lot girdilerinin bedeli (kuruş).
    fn lot_input_value(recipe: &Recipe) -> f32 {
        recipe
            .inputs
            .iter()
            .map(|&(mat, qty)| match mat {
                New(l) => l.price() as f32 * qty,
                Base(_) => 0.0,
            })
            .sum()
    }

    fn craft_input_cost(&self, recipe: &Recipe) -> f32 {
        self.economy.price[Good::Tool as usize] * 1.2
            + recipe
                .inputs
                .iter()
                .map(|&(mat, qty)| {
                    let price = match mat {
                        Base(g) => self.economy.price[g as usize],
                        New(Lot::Timber) => self.economy.price[Good::Wood as usize] * 2.1,
                        New(Lot::Charcoal) => self.economy.price[Good::Wood as usize] * 1.9,
                        New(lot) => lot.price() as f32 / 100.0,
                    };
                    100.0 * price * qty
                })
                .sum::<f32>()
    }

    fn repair_plot(&self, home: usize) -> Option<u32> {
        let h = &self.homes[home];
        let pid = h.residence?.plot_id()?;
        let plot = self.property.plots.get(&pid)?;
        (!plot.archived
            && plot.structure_quality >= 300
            && plot.structure_quality < 770
            && plot.shares.iter().any(|&(owner, _)| {
                owner == OwnerRef::Household(h.house_id)
                    || matches!(owner, OwnerRef::Person(pid) if self.index(pid).is_some_and(|pi| self.people[pi].home == home))
            }))
        .then_some(pid)
    }

    // İhtiyaç miktarı fiyat değildir; karşılanmış dayanıklı ihtiyaç aynı gün tekrar açılmaz.
    fn craft_need(&self, buyer: usize, output: Output, plot: Option<u32>) -> f32 {
        let h = &self.homes[buyer];
        if h.members == 0 {
            return 0.0;
        }
        match output {
            Output::Lot(Lot::Timber) => {
                if plot.is_some() {
                    (0.5 - self.craft_lot(buyer, Lot::Timber)).max(0.0) * 2.0
                } else {
                    0.0
                }
            }
            Output::Lot(Lot::Charcoal) => {
                if h.stock[Good::Tool] > 0.1 && self.craft_condition(buyer, 1) < 0.4 {
                    (0.4 - self.craft_lot(buyer, Lot::Charcoal)).max(0.0) * 2.5
                } else {
                    0.0
                }
            }
            Output::Lot(lot) => {
                let use_need = match lot {
                    Lot::Brick => {
                        if plot.is_some() || self.laws.stats.well < 0.6 {
                            0.5
                        } else {
                            0.0
                        }
                    }
                    // Hane kendi giyimi için; terzi hanesi satacağı takımlar için deri alır.
                    Lot::Leather => {
                        0.7 * (1.0 - self.craft.outfit(h.house_id))
                            + if self.craft.tailor_homes.contains(&buyer) { 1.1 } else { 0.0 }
                    }
                    Lot::Cord => {
                        0.48 * (1.0
                            - self
                                .craft_condition(buyer, HARNESS)
                                .min(self.craft_condition(buyer, LIGHT)))
                    }
                    Lot::Wax => {
                        if self.season >= 2 || h.stock[Good::Tool] > 0.3 {
                            0.3
                        } else {
                            0.0
                        }
                    }
                    _ => 0.0,
                };
                (use_need - self.craft_lot(buyer, lot)).max(0.0) * 2.5
            }
            Output::Repair => plot.map_or(0.0, |pid| {
                (820 - self.property.plots[&pid].structure_quality) as f32 / 100.0
            }),
            Output::Garment => {
                // Giyim takımı yıpranınca yenilenir; kış yaklaşırken ihtiyaç keskinleşir.
                let worn = self.craft_condition(buyer, 0).min(self.craft_condition(buyer, SHOE));
                let winter = self.season >= 2;
                (if winter { 0.85 } else { 0.55 } - worn).max(0.0)
            }
            Output::Edge => {
                if h.field_id.is_some() && h.stock[Good::Tool] >= 0.1 {
                    (0.9 - self.craft_condition(buyer, 1)).max(0.0)
                } else {
                    0.0
                }
            }
            Output::Drink => {
                if self.season != 3 || h.stock[Good::Pottery] < 0.2 || self.well_bonus() <= 0.0 {
                    return 0.0;
                }
                self.people
                    .iter()
                    .filter(|p| p.home == buyer && p.age() >= 14.0)
                    .map(|p| (0.45 - p.needs.fun).max(0.0))
                    .fold(0.0, f32::max)
            }
            Output::Durable(slot) => {
                let useful = match slot {
                    HARNESS | HOOVES => {
                        h.field_id.is_some() && self.economy.livestock.amount() > 8.0
                    }
                    LIGHT => self.season >= 2,
                    DYED => self.craft_condition(buyer, 0) > 0.30,
                    BASKET => h.field_id.is_some() || h.stock[Good::Fish] > 0.8,
                    VESSEL => h.stock[Good::Pottery] < 0.8,
                    _ => true,
                };
                if useful {
                    (0.80 - self.craft_condition(buyer, slot)).max(0.0)
                } else {
                    0.0
                }
            }
            Output::HealthVisit(maternity) => {
                if self.well_bonus() <= 0.0 {
                    return 0.0;
                }
                if maternity
                    && self
                        .craft
                        .birth_care
                        .get(&h.house_id)
                        .is_some_and(|&until| until >= self.day)
                {
                    return 0.0;
                }
                self.people
                    .iter()
                    .filter(|p| p.home == buyer)
                    .map(|p| {
                        if maternity {
                            if p.sex == Sex::Female
                                && p.last_birth
                                    .is_some_and(|day| day > 0 && self.day - day <= 5)
                                && p.needs.health < 0.93
                            {
                                1.0 - p.needs.health
                            } else {
                                0.0
                            }
                        } else if p.age() >= 14.0 && p.needs.health >= 0.6 {
                            (0.44 - p.needs.hygiene).max(0.0)
                        } else {
                            0.0
                        }
                    })
                    .fold(0.0, f32::max)
            }
            Output::Well => {
                if self.laws.stats.well > 0.0 && !h.is_outdoors() {
                    (0.65 - self.laws.stats.well).max(0.0)
                } else {
                    0.0
                }
            }
        }
    }

    pub(super) fn start_craft_day(&mut self) {
        self.craft.shifts.clear();
        self.craft.trainees.clear();
        if !self.laws.switches.craft_specialization {
            return;
        }
        let tailors: std::collections::BTreeSet<usize> = self
            .people
            .iter()
            .filter(|p| {
                self.craft
                    .practice
                    .get(&p.id)
                    .and_then(|row| row.get(&CraftId::Tailor))
                    .is_some_and(|s| s.skill >= 0.15)
            })
            .map(|p| p.home)
            .collect();
        self.craft.tailor_homes = tailors;
        self.craft.condition.retain(|_, row| {
            // Deri giyim takımı (elbise + ayakkabı) birlikte, ~3 yılda yıpranır; kışın daha hızlı.
            let wear = if self.season == 3 { 0.012 } else { 0.003 };
            row[0] = (row[0] - wear).max(0.0);
            row[1] = (row[1] - if self.season == 2 { 0.048 } else { 0.014 }).max(0.0);
            row[SHOE] = (row[SHOE] - wear).max(0.0);
            for q in &mut row[3..] {
                *q = (*q - 0.018).max(0.0);
            }
            row.iter().any(|&x| x > 0.0)
        });
        self.craft.birth_care.retain(|_, until| *until >= self.day);
        if self.day.is_multiple_of(WEEK) {
            for stock in self.craft.lots.values_mut() {
                stock.retain(|lot, amount| {
                    // Tuzlanıp kurutulan deri aylarca dayanır; iç yağı çabuk bozulur.
                    if *lot == Lot::Hide {
                        *amount *= 0.97;
                    }
                    if *lot == Lot::Tallow {
                        *amount *= 0.82;
                    }
                    if *lot == Lot::Honey {
                        *amount *= 0.90;
                    }
                    *amount > 0.001
                });
            }
            self.craft.lots.retain(|_, stock| !stock.is_empty());
        }
        if self.day.is_multiple_of(WEEK) {
            for h in &self.homes {
                if h.members == 0 {
                    continue;
                }
                if let Some(pid) = h.residence.and_then(|r| r.plot_id()) {
                    if let Some(p) = self.property.plots.get_mut(&pid) {
                        let weather =
                            u16::from(matches!(self.weather, Weather::Storm | Weather::Snow));
                        if p.structure_quality >= 300 && p.is_private() {
                            p.structure_quality =
                                p.structure_quality.saturating_sub(3 + 3 * weather);
                        }
                    }
                }
            }
            self.review_craft_cooperation();
        }
    }

    pub(super) fn try_craft_shift(&mut self, i: usize, classic: f32) -> bool {
        if !self.laws.switches.craft_specialization || classic <= 0.0 {
            return false;
        }
        let p = &self.people[i];
        let seller = p.home;
        if p.age() < 14.0
            || p.needs.health < 0.50
            || p.needs.energy < 0.35
            || p.needs.hunger > 0.55
            || self.homes[seller].is_outdoors()
            || self.craft.shifts.values().any(|s| s.seller == seller)
        {
            return false;
        }
        let money_unit = (self.economy.wage * 100.0).max(28.0);
        let opportunity = classic * money_unit;
        let mut best = None;
        let mut best_net = opportunity;
        for (recipe_index, recipe) in RECIPES.iter().enumerate() {
            let client_material = matches!(recipe.id, CraftId::Tanner | CraftId::Tailor);
            if !client_material && !self.has_craft_inputs(seller, recipe) {
                continue;
            }
            if (recipe.difficulty >= 5 && p.age() < 18.0)
                || (recipe.id == CraftId::Mason
                    && matches!(self.weather, Weather::Snow | Weather::Storm | Weather::Rain))
                || (recipe.id == CraftId::Beekeeper
                    && (self.season > 1
                        || self.map.forest_near.is_empty()
                        || !matches!(self.weather, Weather::Clear | Weather::Cloudy)))
            {
                continue;
            }
            let bench = if let Some(kind) = recipe.bench {
                let Some(tile) = self.nearest_workplace(p.tile, kind) else {
                    continue;
                };
                if self.craft.shifts.values().any(|s| s.tile == tile) {
                    continue;
                }
                Some(tile)
            } else {
                None
            };
            let skill = self
                .craft
                .practice
                .get(&p.id)
                .and_then(|row| row.get(&recipe.id))
                .map_or(0.0, |s| s.skill);
            let cost = self.craft_input_cost(recipe);
            for buyer in
                std::iter::once(seller).chain((0..self.homes.len()).filter(|&h| h != seller))
            {
                let plot = self.repair_plot(buyer);
                let need = self.craft_need(buyer, recipe.output, plot);
                if need <= 0.04
                    || self.craft.shifts.values().any(|s| {
                        s.buyer == buyer
                            && (s.craft == recipe.id
                                || (matches!(recipe.output, Output::Repair)
                                    && matches!(s.craft, CraftId::Mason | CraftId::Joiner)))
                    })
                {
                    continue;
                }
                let Some(src) = self.craft_source(seller, buyer, recipe) else {
                    continue;
                };
                // Müşteri malzemesini getirdiyse yalnız işçilik konuşulur.
                let brought = if src != seller { Self::lot_input_value(recipe) } else { 0.0 };
                let cost = cost - brought;
                let tile = bench.unwrap_or_else(|| {
                    self.home_door(
                        if matches!(
                            recipe.output,
                            Output::Repair | Output::Drink | Output::HealthVisit(_)
                        ) {
                            buyer
                        } else {
                            seller
                        },
                    )
                });
                let travel = self.map.manhattan(p.tile, tile) as f32 * money_unit * 0.012;
                let capacity = 0.68 + 0.32 * skill;
                let willingness = match recipe.output {
                    Output::Lot(_) => cost + 1.45 * money_unit * need.min(1.),
                    Output::Repair => (cost + 1.55 * money_unit * need.min(2.4)) * capacity,
                    Output::Garment => (0.55 * Lot::Leather.price() as f32 + 700.0) * need * capacity,
                    Output::Edge => {
                        (76.0 * self.economy.price[Good::Tool as usize] + 36.0) * need * capacity
                    }
                    Output::Drink => 10.0 + 440.0 * need * capacity,
                    Output::Durable(slot) => {
                        (if slot == HARNESS || slot == HOOVES {
                            340.0
                        } else {
                            235.0
                        }) * need
                            * capacity
                    }
                    Output::HealthVisit(_) => 470.0 * need * capacity,
                    Output::Well => (cost + 390.0 * need) * capacity,
                };
                let willingness = if matches!(recipe.output, Output::Garment) {
                    (willingness - brought).max(0.0)
                } else {
                    willingness
                };
                // Piyasa fiyatı hesap defterine ancak teslimde girer. Hanenin gıda rezervi korunur.
                let mut wanted = (cost + (willingness - cost) * 0.78).max(0.0).floor() as u64;
                if buyer != seller {
                    let hid = self.homes[seller].house_id;
                    if self.laws.switches.craft_guilds
                        && self
                            .craft
                            .cooperative
                            .get(&recipe.id)
                            .is_some_and(|&(a, b)| a == hid || b == hid)
                    {
                        if let Some(&quote) = self.craft.common_quotes.get(&recipe.id) {
                            // Az nakitli usta bugün sipariş kaybetmemeyi yeğler.
                            if self.homes[seller].coins > self.homes[seller].members as u64 * 240 {
                                wanted = wanted.max(quote);
                            }
                        }
                    }
                    if self.laws.switches.craft_price_review {
                        if let Some(&cap) = self.craft.ceilings.get(&recipe.id) {
                            wanted = wanted.min(cap);
                        }
                    }
                    if wanted as f32 > willingness {
                        continue;
                    }
                }
                let cents = if buyer == seller { 0 } else { wanted };
                if buyer != seller
                    && (cents == 0
                        || self.homes[buyer]
                            .coins
                            .saturating_sub(self.homes[buyer].members as u64 * 160)
                            < cents)
                {
                    continue;
                }
                let value = if buyer == seller {
                    willingness
                } else {
                    cents as f32
                };
                // Aynı beceri, gelecek getirisi ve bugünkü verim birer ayrı terimdir.
                let practice = (1.0 - skill) * money_unit * 0.16 * p.personality.patience;
                let net = value + practice - cost - travel;
                if net > best_net {
                    best_net = net;
                    best = Some(Shift {
                        craft: recipe.id,
                        recipe: recipe_index,
                        buyer,
                        seller,
                        plot,
                        tile,
                        cents,
                        value,
                        cost,
                        practice,
                        travel,
                        opportunity,
                    });
                }
            }
        }
        let Some(shift) = best else {
            return self.try_craft_training(i, opportunity);
        };
        Self::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            i,
            &mut self.people[i],
            shift.tile,
            Activity::Crafting,
            true,
        );
        let p = &mut self.people[i];
        if p.tile != shift.tile && p.going.is_none() {
            return false;
        }
        p.job = Job::Rest;
        p.job_score = best_net / money_unit;
        p.plan_reason = format!(
            "Zanaat {:?}: net {:.0}, alternatif {:.0} kuruş",
            shift.craft, best_net, opportunity
        );
        self.craft.shifts.insert(p.id, shift);
        true
    }

    fn try_craft_training(&mut self, i: usize, opportunity: f32) -> bool {
        if !self.laws.switches.craft_apprenticeship || !self.laws.switches.knowledge {
            return false;
        }
        let pupil = &self.people[i];
        let top = self
            .craft
            .shifts
            .iter()
            .filter_map(|(&id, s)| {
                if self.craft.trainees.values().any(|&(m, _)| m == id) {
                    return None;
                }
                let m = self.index(id)?;
                let teacher = &self.people[m];
                let master = self.craft.practice.get(&id)?.get(&s.craft)?;
                if master.skill < 0.65 || (RECIPES[s.recipe].difficulty == 5 && pupil.age() < 18.0)
                {
                    return None;
                }
                let own = self
                    .craft
                    .practice
                    .get(&pupil.id)
                    .and_then(|r| r.get(&s.craft))
                    .map_or(0.0, |x| x.skill);
                let travel = self.map.manhattan(pupil.tile, s.tile) as f32;
                let learning =
                    (master.skill - own) * (40.0 + 100.0 * pupil.personality.curiosity) - travel;
                let mentor_interest =
                    teacher.attitude(pupil.id) * 0.30 + 0.35 * teacher.personality.generosity;
                (own < 0.45
                    && pupil.attitude(id) >= -0.15
                    && mentor_interest > 0.15
                    && learning > opportunity)
                    .then_some((id, s.tile, learning))
            })
            .max_by(|a, b| a.2.total_cmp(&b.2).then(b.0.cmp(&a.0)));
        let Some((mentor, tile, _)) = top else {
            return false;
        };
        Self::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            i,
            &mut self.people[i],
            tile,
            Activity::Crafting,
            true,
        );
        let pupil = &mut self.people[i];
        if pupil.tile != tile && pupil.going.is_none() {
            return false;
        }
        pupil.job = Job::Rest;
        pupil.plan_reason = "Zanaat: gözetimli pratik".into();
        self.craft.trainees.insert(pupil.id, (mentor, tile));
        true
    }

    pub(super) fn close_craft_day(&mut self) {
        let shifts = std::mem::take(&mut self.craft.shifts);
        let trainees = std::mem::take(&mut self.craft.trainees);
        if !self.laws.switches.craft_specialization {
            return;
        }
        for (actor, s) in shifts {
            let Some(i) = self.index(actor) else {
                continue;
            };
            if self.people[i].tile != s.tile
                || self.people[i].activity != Activity::Crafting
                || self.people[i].home != s.seller
                || self.isolated(&self.people[i])
            {
                continue;
            }
            let Some(recipe) = RECIPES.get(s.recipe).filter(|r| r.id == s.craft) else {
                continue;
            };
            let plot = self.repair_plot(s.buyer);
            let Some(src) = self.craft_source(s.seller, s.buyer, recipe) else {
                continue;
            };
            if self.craft_need(s.buyer, recipe.output, plot) <= 0.04
                || (matches!(recipe.output, Output::Repair) && plot != s.plot)
                || self.homes[s.buyer]
                    .coins
                    .saturating_sub(self.homes[s.buyer].members as u64 * 160)
                    < s.cents
            {
                continue;
            }
            let seller_hid = self.homes[s.seller].house_id;
            let buyer_hid = self.homes[s.buyer].house_id;
            let shared_tools = self.laws.switches.craft_guilds
                && self
                    .craft
                    .cooperative
                    .get(&s.craft)
                    .is_some_and(|&(a, b)| a == seller_hid || b == seller_hid);
            self.homes[s.seller]
                .stock
                .take(Good::Tool, if shared_tools { 0.009 } else { 0.012 });
            for &(mat, qty) in recipe.inputs {
                match mat {
                    Base(g) => {
                        self.homes[s.seller].stock.take(g, qty);
                    }
                    New(l) => {
                        let src_hid = self.homes[src].house_id;
                        let slot = self
                            .craft
                            .lots
                            .entry(src_hid)
                            .or_default()
                            .entry(l)
                            .or_default();
                        *slot = (*slot - qty).max(0.0);
                    }
                }
            }
            let skill = self
                .craft
                .practice
                .get(&actor)
                .and_then(|r| r.get(&s.craft))
                .map_or(0.0, |p| p.skill);
            let pupil = trainees.iter().find_map(|(&id, &(mentor, tile))| {
                if mentor != actor {
                    return None;
                }
                let ti = self.index(id)?;
                let p = &self.people[ti];
                (p.tile == tile && p.activity == Activity::Crafting && !self.isolated(p))
                    .then_some(ti)
            });
            let quality = (0.62 + 0.38 * skill) * if pupil.is_some() { 0.94 } else { 1.0 };
            match recipe.output {
                Output::Lot(l) => {
                    let unit = match l {
                        Lot::Timber => 0.82,
                        Lot::Wax => 0.39,
                        Lot::Leather => 0.65,
                        _ => 0.65,
                    };
                    self.add_lot(buyer_hid, l, unit * quality);
                    if l == Lot::Wax {
                        self.add_lot(buyer_hid, Lot::Honey, 0.21 * quality);
                    }
                }
                Output::Repair => {
                    if let Some(plot) = plot.and_then(|pid| self.property.plots.get_mut(&pid)) {
                        plot.structure_quality =
                            (plot.structure_quality + (90.0 * quality) as u16).min(850);
                    }
                }
                Output::Garment => {
                    let row = self.craft.condition.entry(buyer_hid).or_default();
                    row[0] = quality;
                    row[SHOE] = row[SHOE].max(quality * 0.85);
                }
                Output::Edge => self.craft.condition.entry(buyer_hid).or_default()[1] = quality,
                Output::Durable(slot) => {
                    self.craft.condition.entry(buyer_hid).or_default()[slot] = quality
                }
                Output::Well => {
                    self.laws.stats.well = (self.laws.stats.well + 0.14 * quality).min(1.0)
                }
                Output::HealthVisit(maternity) => {
                    if maternity {
                        self.craft.birth_care.insert(buyer_hid, self.day + 5);
                    }
                    for p in self.people.iter_mut().filter(|p| p.home == s.buyer) {
                        if maternity
                            && p.sex == Sex::Female
                            && p.last_birth
                                .is_some_and(|day| day > 0 && self.day - day <= 5)
                        {
                            p.needs.health = (p.needs.health + 0.028 * quality).min(1.0);
                        } else if !maternity && p.age() >= 14.0 && p.needs.health >= 0.6 {
                            p.needs.hygiene = (p.needs.hygiene + 0.16 * quality).min(1.0);
                        }
                    }
                }
                Output::Drink => {
                    for p in self
                        .people
                        .iter_mut()
                        .filter(|p| p.home == s.buyer && p.age() >= 14.0)
                    {
                        p.needs.fun = (p.needs.fun + 0.23 * quality).min(1.0);
                    }
                }
            }
            let paid = s.cents > 0;
            if paid {
                self.homes[s.buyer].coins -= s.cents;
                self.people[i].coins += s.cents;
                self.homes[s.seller].record_livelihood_income(self.day, s.cents);
                self.power
                    .record_house_income(seller_hid, self.day, s.cents, false);
                self.economy.trades += 1;
                self.craft.metrics.paid_orders += 1;
                let row = self
                    .craft
                    .recent_sales
                    .entry(s.craft)
                    .or_default()
                    .entry(seller_hid)
                    .or_default();
                if self.day.saturating_sub(row.0) > 30 {
                    *row = (self.day, 0, 0);
                }
                row.0 = self.day;
                row.1 += s.cents;
                row.2 += 1;
            }
            let minutes = 515; // 360–905, öğle istirahati 30 dk
            self.craft.metrics.minutes[s.craft as usize - 1] += minutes;
            self.craft.metrics.home_minutes += if paid { 0 } else { minutes };
            self.craft.metrics.winter_minutes += if self.season == 3 { minutes } else { 0 };
            self.economy.work_days += 1;
            self.people[i].needs.energy = (self.people[i].needs.energy - 0.30).max(0.0);
            let first = self.record_craft_practice(i, recipe, paid, false);
            if let Some(ti) = pupil {
                self.record_craft_practice(ti, recipe, false, true);
                self.people[ti].needs.energy = (self.people[ti].needs.energy - 0.22).max(0.0);
                self.craft.metrics.minutes[s.craft as usize - 1] += minutes;
                self.craft.metrics.winter_minutes += if self.season == 3 { minutes } else { 0 };
                self.economy.work_days += 1;
            }
            if first && self.laws.switches.causal_trace {
                let tr = causal::build_trace(
                    self.day,
                    CausalKind::JobChoice,
                    format!("{} işini teslim etti", recipe.label),
                    &[
                        (
                            if paid {
                                "tahsil edilen bedel"
                            } else {
                                "evde ikame değeri"
                            },
                            s.value,
                        ),
                        ("beklenen öğrenme", s.practice),
                    ],
                );
                // İnsan dili: ilk ücretli iş bir "ilk adım" anıdır; teknik hesap gerekçe
                // alanında kalır. Kendi hanesi için ilk vardiya kronik değeri taşımaz
                // (kuyruğu doldurup önemli olayları iterdi); yalnız karar izine yazılır.
                let _ = buyer_hid;
                if paid {
                    let text = format!(
                        "{} ilk kez {} olarak iş aldı ve {} akçe karşılığında teslim etti.",
                        self.people[i].name,
                        recipe.label,
                        akce(s.cents)
                    );
                    self.chronicle.record_with_reason(
                        self.day,
                        vec![actor],
                        format_args!("{text}"),
                        Some(tr.factors_phrase()),
                    );
                    if self.craft.notices.len() < 32 {
                        self.craft.notices.extend(self.chronicle.entries_tail(1));
                    }
                }
                self.people[i].law.push_decision(tr);
            }
        }
    }

    fn record_craft_practice(
        &mut self,
        i: usize,
        recipe: &Recipe,
        paid: bool,
        supervised: bool,
    ) -> bool {
        let p = &self.people[i];
        let parents = self.pedigree.get(&p.id).copied();
        let has_master_parent = parents.is_some_and(|ids| {
            ids.iter().any(|id| {
                self.craft
                    .practice
                    .get(id)
                    .and_then(|r| r.get(&recipe.id))
                    .and_then(|r| r.master_day)
                    .is_some_and(|d| d < self.day)
            })
        });
        let state = self
            .craft
            .practice
            .entry(p.id)
            .or_default()
            .entry(recipe.id)
            .or_insert_with(|| Practice {
                first_day: self.day,
                ..Practice::default()
            });
        let first = state.shifts == 0;
        state.shifts += 1;
        let gain = (1.0 - state.skill)
            * (0.055 / recipe.difficulty as f32)
            * if supervised { 1.65 } else { 1.0 };
        state.skill += gain;
        if state.journeyman_day.is_none()
            && state.skill >= 0.45
            && state.shifts >= 30 * recipe.difficulty
            && self.day - state.first_day >= u64::from(DAYS_PER_YEAR * recipe.difficulty)
        {
            state.journeyman_day = Some(self.day);
            state.journeyman_shifts = state.shifts;
            self.craft.metrics.journeymen += 1;
        } else if let Some(day) = state.journeyman_day {
            let further = recipe.difficulty.div_ceil(2);
            if !supervised {
                state.delivered = if paid && state.skill >= 0.85 {
                    state.delivered + 1
                } else {
                    0
                };
            }
            if state.master_day.is_none()
                && state.delivered >= 3
                && state.shifts - state.journeyman_shifts >= 30 * further
                && self.day - day >= u64::from(DAYS_PER_YEAR * further)
            {
                state.master_day = Some(self.day);
                if parents.is_some() {
                    self.craft.metrics.master_known_parents += 1;
                    self.craft.metrics.master_same_parent += u64::from(has_master_parent);
                } else {
                    self.craft.metrics.master_unknown_parents += 1;
                }
            }
        }
        first
    }

    fn review_craft_cooperation(&mut self) {
        self.craft.recent_sales.retain(|_, firms| {
            firms.retain(|_, (day, _, _)| self.day.saturating_sub(*day) <= 30);
            !firms.is_empty()
        });
        self.craft.cooperative.clear();
        self.craft.common_quotes.clear();
        self.craft.ceilings.clear();
        if self.laws.switches.craft_price_review
            && self.active_clerk_index().is_some()
            && !self.laws.council.is_empty()
        {
            for id in [CraftId::Tailor, CraftId::Cobbler, CraftId::Chandlery] {
                let Some(recipe) = RECIPES.iter().find(|r| r.id == id) else {
                    continue;
                };
                if !self
                    .homes
                    .iter()
                    .enumerate()
                    .any(|(h, _)| self.craft_need(h, recipe.output, None) > 0.5)
                {
                    continue;
                }
                let cap = (self.craft_input_cost(recipe) + self.economy.wage * 140.0).ceil() as u64;
                if self.craft.recent_sales.get(&id).is_some_and(|firms| {
                    firms
                        .values()
                        .any(|&(_, receipts, sales)| receipts > cap * sales)
                }) {
                    self.craft.ceilings.insert(id, cap);
                }
            }
        }
        if !self.laws.switches.craft_guilds {
            return;
        }
        for (&craft, firms) in &self.craft.recent_sales {
            let mut willing = firms.iter().filter_map(|(&hid, &(_, receipts, sales))| {
                let h = self.house_index_by_id(hid)?;
                let i = self.house_rep_index(h)?;
                let p = &self.people[i];
                // Satış hacmi başına beklenen ortak tezgâh tasarrufu üyelik zamanına değer mi?
                let gain = receipts as f32 * (0.02 + 0.08 * p.personality.generosity);
                let time_cost = sales as f32 * self.economy.wage * 4.0;
                (sales >= 2 && gain > time_cost).then_some(hid)
            });
            if let (Some(a), Some(b)) = (willing.next(), willing.next()) {
                self.craft.cooperative.insert(craft, (a, b));
                self.craft.metrics.guild_weeks += 1;
                let partner = |hid| {
                    self.house_index_by_id(hid)
                        .and_then(|h| self.house_rep_index(h))
                };
                if let (Some(i), Some(j)) = (partner(a), partner(b)) {
                    let (_, ra, na) = firms[&a];
                    let (_, rb, nb) = firms[&b];
                    let base = (ra + rb) / (na + nb);
                    let outside = if self.laws.switches.caravan
                        && self.day.saturating_sub(self.laws.caravan.last_visit_day) < 28
                    {
                        0.50
                    } else {
                        1.0
                    };
                    let tradeoff = |p: &Person, other: u32, count| {
                        p.personality.patience
                            * (0.50 + 0.50 * p.attitude(other))
                            * count as f32
                            * outside
                            > 1.25
                    };
                    if tradeoff(&self.people[i], self.people[j].id, na)
                        && tradeoff(&self.people[j], self.people[i].id, nb)
                    {
                        self.craft
                            .common_quotes
                            .insert(craft, base + (base / 10).max(1));
                        self.craft.metrics.cartel_weeks += 1;
                    }
                }
            }
        }
    }
}

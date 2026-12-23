//! İzleyici için saatten bağımsız, doğrudan istenen tike sarılabilen örnek kasaba.

use std::cmp::Reverse;
use std::collections::BinaryHeap;

use kb_core::{
    Activity, Bubble, BuildingKind, BuildingView, Dir, Ground, Look, PersonView, Sex, Snapshot,
    Weather, DAYS_PER_SEASON, DAYS_PER_YEAR, TICKS_PER_DAY,
};

use super::SnapshotSource;

type Tile = (u16, u16);
const WIDTH: u16 = 128;
const HEIGHT: u16 = 96;
const HOUSEHOLDS: u32 = 20;
const HOUSE_SIZE: u32 = 3;
const TICKS_PER_TILE: u32 = 2;
const WORK: u32 = 430;
const MARKET: u32 = 845;
const EVENING: u32 = 1030;
const LAST_CALL: u32 = 1170;

pub struct Demo {
    town: Town,
    residents: Vec<Resident>,
}

impl Demo {
    pub fn new() -> Self {
        let mut town = Town::new();
        let tavern = town.building(BuildingKind::Tavern, (58, 39), (5, 4), None);
        town.building(BuildingKind::TownHall, (64, 38), (6, 4), None);
        town.building(BuildingKind::Market, (59, 50), (5, 3), None);
        town.building(BuildingKind::Well, (65, 45), (2, 2), None);
        town.building(BuildingKind::Mill, (82, 42), (4, 4), None);
        town.building(BuildingKind::Smithy, (49, 43), (4, 3), None);
        town.building(BuildingKind::Bakery, (55, 51), (3, 3), None);
        town.building(BuildingKind::Barn, (37, 59), (5, 3), None);
        town.building(BuildingKind::Temple, (93, 41), (5, 4), None);
        town.building(BuildingKind::Graveyard, (102, 40), (7, 5), None);
        town.building(BuildingKind::Quarry, (99, 66), (6, 4), None);
        town.building(BuildingKind::Dock, (79, 54), (4, 1), None);
        town.building(BuildingKind::Jail, (94, 51), (4, 3), None);

        // Yeni mahalle / vitrin bölgesi: tüm 8 yeni yapı + 4 inşaat aşaması (0..3).
        town.building(BuildingKind::Guardhouse, (34, 10), (4, 4), None);
        town.building(BuildingKind::School, (40, 10), (5, 4), None);
        town.building(BuildingKind::Infirmary, (46, 10), (5, 4), None);
        town.building(BuildingKind::CaravanPost, (54, 9), (6, 5), None);
        town.building(BuildingKind::PasturePen, (62, 10), (6, 4), None);
        town.building(BuildingKind::Carpentry, (34, 19), (5, 4), None);
        town.building(BuildingKind::Pottery, (41, 19), (5, 4), None);
        town.building(BuildingKind::Weaver, (48, 19), (5, 4), None);

        // 4 inşaat aşaması yan yana: 0 temel, 1 iskele, 2 yarım duvar, 3 çatı kirişi.
        town.building_stage(BuildingKind::Carpentry, (34, 27), (4, 3), None, 0);
        town.building_stage(BuildingKind::Pottery, (40, 27), (4, 3), None, 1);
        town.building_stage(BuildingKind::Weaver, (46, 27), (4, 3), None, 2);
        town.building_stage(BuildingKind::School, (54, 27), (4, 3), None, 3);

        // Aynı sokağa açılan evler.
        let homes: Vec<_> = [
            (34, 33),
            (40, 33),
            (46, 33),
            (58, 32),
            (64, 32),
            (86, 33),
            (92, 33),
            (98, 33),
            (104, 33),
            (35, 42),
            (41, 42),
            (88, 43),
            (36, 54),
            (42, 54),
            (48, 54),
            (62, 55),
            (66, 55),
            (87, 54),
            (101, 54),
            (107, 54),
        ]
        .into_iter()
        .enumerate()
        .map(|(i, (x, y))| {
            town.building(
                BuildingKind::House,
                (x, y),
                (3 + (i % 3 == 0) as u8, 3),
                Some(i as u32 + 1),
            )
        })
        .collect();

        // Halkalara çevresinde boş taş döşeme olan duraklar ayır; kalanlar tek başına dolaşır.
        let mut stalls: Vec<_> = (47..=54)
            .flat_map(|y| (57..=70).map(move |x| (x, y)))
            .filter(|&p| town.ground[index(p)] == Ground::Plaza)
            .collect();
        stalls.sort_by_key(|&p| mix(index(p) as u64));
        let mut meetings = Vec::new();
        let mut centers = Vec::<Tile>::new();
        for &tile in &stalls {
            let (x, y) = tile;
            if !(-1..=1).all(|dy| {
                (-1..=1).all(|dx| {
                    town.ground[index(((i32::from(x) + dx) as u16, (i32::from(y) + dy) as u16))]
                        == Ground::Plaza
                })
            }) || centers
                .iter()
                .any(|c| c.0.abs_diff(x).max(c.1.abs_diff(y)) < 3)
            {
                continue;
            }
            centers.push(tile);
            let seed = mix(index(tile) as u64);
            let count = 2 + seed % 3;
            for slot in 0..count {
                let angle = std::f32::consts::TAU
                    * (slot as f32 / count as f32 + (seed % 100) as f32 / 100.);
                let (dy, dx) = angle.sin_cos();
                meetings.push((tile, (dx * 0.76, dy * 0.54), true));
            }
        }
        stalls.retain(|t| {
            centers
                .iter()
                .all(|c| c.0.abs_diff(t.0).max(c.1.abs_diff(t.1)) > 1)
        });
        meetings.extend(stalls.into_iter().map(|tile| {
            let seed = mix(index(tile) as u64);
            let jitter = |n| (n as f32 / 255. - 0.5) * 0.68;
            (tile, (jitter(seed & 255), jitter(seed >> 8 & 255)), false)
        }));
        let mut order: Vec<_> = (0..HOUSEHOLDS * HOUSE_SIZE).collect();
        order.sort_by_key(|&id| mix(u64::from(id) + 2603));
        let mut destinations = vec![meetings[0]; order.len()];
        for (i, id) in order.into_iter().enumerate() {
            destinations[id as usize] = meetings[i];
        }
        let residents = (0..HOUSEHOLDS * HOUSE_SIZE)
            .map(|i| {
                Resident::new(
                    i,
                    homes[(i / HOUSE_SIZE) as usize],
                    destinations[i as usize],
                    tavern,
                    &town,
                )
            })
            .collect();
        Self { town, residents }
    }
}

impl Default for Demo {
    fn default() -> Self {
        Self::new()
    }
}

impl SnapshotSource for Demo {
    fn person_details(&self, p: &PersonView, s: &Snapshot) -> crate::panels::Details {
        crate::panels::Details::demo(p, s)
    }

    fn stats_history(&self, s: &Snapshot) -> Vec<crate::panels::StatsDay> {
        crate::panels::demo_history(s)
    }

    fn snapshot(&self, tick: u64) -> Snapshot {
        let day = tick / u64::from(TICKS_PER_DAY);
        let minute = (tick % u64::from(TICKS_PER_DAY)) as u32;
        let season = ((day % u64::from(DAYS_PER_YEAR)) / u64::from(DAYS_PER_SEASON)) as usize;
        let day_in_season = (day % u64::from(DAYS_PER_SEASON)) as u8;
        let weather = weather(season, day_in_season);
        let dark =
            minute < [375, 320, 405, 460][season] || minute >= [1140, 1220, 1070, 990][season];
        let mut buildings = self.town.buildings.clone();
        for b in &mut buildings {
            if b.construction < 4 {
                b.smoke = false;
                b.lit = false;
                continue;
            }
            b.smoke = match b.kind {
                BuildingKind::Bakery => (310..880).contains(&minute),
                BuildingKind::Smithy => (490..950).contains(&minute),
                BuildingKind::Pottery => (440..1300).contains(&minute),
                _ => false,
            };
            b.lit = dark
                && match b.kind {
                    BuildingKind::Bakery => b.smoke,
                    BuildingKind::Guardhouse
                    | BuildingKind::CaravanPost
                    | BuildingKind::Pottery
                    | BuildingKind::Infirmary
                    | BuildingKind::School
                    | BuildingKind::Tavern => true,
                    _ => false,
                };
        }
        let people = self
            .residents
            .iter()
            .map(|resident| {
                let (person, inside) = resident.at(day, minute);
                if let Some(index) = inside {
                    let b = &mut buildings[index];
                    let awake = person.activity != Activity::Sleeping;
                    b.lit |= dark && awake;
                    b.smoke |= (season == 3 && (awake || b.id % 3 == 0))
                        || (awake && person.activity == Activity::Eating);
                }
                person
            })
            .collect();
        let growth = self
            .town
            .ground
            .iter()
            .enumerate()
            .map(|(i, &g)| match g {
                Ground::Field => {
                    let patch =
                        ((i % usize::from(WIDTH) / 5 + i / usize::from(WIDTH) / 4) % 4) as u8;
                    match season {
                        0 => 18 + 6 * day_in_season + patch * 9,
                        1 => 98 + 4 * day_in_season + patch * 12,
                        2 if day_in_season < 4 + patch * 2 => 138 + patch * 11,
                        2 => 219 + patch * 7,
                        _ => patch * 8,
                    }
                }
                Ground::Forest => {
                    let sample = mix(i as u64);
                    if sample % 17 == 0 {
                        (sample % 55) as u8
                    } else {
                        96 + (sample % 160) as u8
                    }
                }
                _ => 0,
            })
            .collect();
        // Ekoloji katmanı: toprak sağlığı/nemi hasat olgunluğundan (growth) ayrı, deterministik.
        let wet: u8 = match weather {
            Weather::Rain => 225,
            Weather::Storm => 235,
            Weather::Fog => 175,
            Weather::Cloudy => 165,
            Weather::Snow => 200,
            Weather::Clear => 85,
        };
        let health = self
            .town
            .ground
            .iter()
            .enumerate()
            .map(|(i, &g)| {
                let sample = (mix(i as u64) % 256) as u8;
                match g {
                    Ground::Field => {
                        let patch =
                            ((i % usize::from(WIDTH) / 5 + i / usize::from(WIDTH) / 4) % 4) as u8;
                        let wear = match season {
                            0 => 6,
                            1 => 16,
                            2 => 28,
                            _ => 20,
                        };
                        let drought = if weather == Weather::Clear && season == 1 {
                            16
                        } else {
                            0
                        };
                        226u8
                            .saturating_sub(wear + day_in_season / 2 + drought)
                            .saturating_add(patch * 4)
                    }
                    Ground::Forest => {
                        if sample % 23 == 0 {
                            60 + sample % 60
                        } else {
                            180 + sample % 70
                        }
                    }
                    Ground::Grass | Ground::Pasture => {
                        if sample % 37 == 0 {
                            105 + sample % 50
                        } else {
                            190 + sample % 60
                        }
                    }
                    _ => 255,
                }
            })
            .collect();
        let moisture = self
            .town
            .ground
            .iter()
            .enumerate()
            .map(|(i, &g)| match g {
                Ground::Water | Ground::ShallowWater | Ground::Bridge => 255,
                Ground::Field | Ground::Grass | Ground::Pasture | Ground::Dirt
                | Ground::Forest => {
                    let jitter = (mix(i as u64 ^ 0x9e37_79b9) % 25) as u8;
                    wet.saturating_sub(12).saturating_add(jitter)
                }
                _ => wet,
            })
            .collect();
        let land_condition = self
            .town
            .ground
            .iter()
            .enumerate()
            .map(|(i, &g)| {
                // Land condition separate from growth: initialized from moisture+health pattern,
                // but independent so harvest maturity doesn't confuse damage rendering.
                let base: u8 = match g {
                    Ground::Field => 200,
                    Ground::Forest => 180,
                    Ground::Grass | Ground::Pasture => 220,
                    Ground::Dirt => 150,
                    Ground::Rock => 100,
                    Ground::Sand => 120,
                    Ground::Road | Ground::Plaza => 255,
                    _ => 255,
                };
                // Add deterministic per-tile jitter based on index so it's repeatable
                let jitter = ((mix(i as u64) >> 3) % 40) as u8;
                base.saturating_add(jitter)
            })
            .collect();
        let ecology = kb_core::EcologyView { health, moisture };
        Snapshot {
            tick,
            width: WIDTH,
            height: HEIGHT,
            ground: self.town.ground.clone(),
            growth,
            land_condition,
            buildings,
            people,
            weather,
            chronicle_tail: chronicle(day, minute, weather),
            animals: Vec::new(),
            shelters: Vec::new(),
            town: Default::default(),
            ecology,
        }
    }
}

struct Town {
    ground: Vec<Ground>,
    buildings: Vec<BuildingView>,
    blocked: Vec<bool>,
}

impl Town {
    fn new() -> Self {
        let len = index((WIDTH - 1, HEIGHT - 1)) + 1;
        let mut town = Self {
            ground: vec![Ground::Grass; len],
            buildings: Vec::new(),
            blocked: vec![false; len],
        };
        // Kümeli ormanlar ve taş ocağının çevresinde kaya çıkıntıları.
        for y in 0..HEIGHT {
            for x in 0..WIDTH {
                let p = (x, y);
                let i = index(p);
                let noise = (mix(i as u64) % 25) as i32;
                let warp_x =
                    (f32::from(y) * 0.29).sin() * 3.8 + (f32::from(x + y) * 0.56).sin() * 1.5;
                let warp_y = (f32::from(x) * 0.26).cos() * 3.5;
                let in_grove = [
                    (18, 22, 19, 14),
                    (22, 44, 13, 17),
                    (21, 79, 17, 13),
                    (55, 83, 17, 8),
                    (108, 16, 18, 12),
                    (116, 78, 12, 13),
                ]
                .into_iter()
                .any(|(cx, cy, rx, ry)| {
                    let dx = (f32::from(x) - cx as f32 + warp_x) / rx as f32;
                    let dy = (f32::from(y) - cy as f32 + warp_y) / ry as f32;
                    dx * dx + dy * dy < 0.78 + noise as f32 * 0.017
                });
                let clearing = [
                    (18, 23, 5, 4),
                    (24, 40, 4, 5),
                    (13, 79, 5, 3),
                    (106, 16, 5, 3),
                ]
                .into_iter()
                .any(|(cx, cy, rx, ry)| {
                    let dx = (f32::from(x) - cx as f32 + warp_x * 0.4) / rx as f32;
                    let dy = (f32::from(y) - cy as f32 + warp_y * 0.4) / ry as f32;
                    dx * dx + dy * dy < 1.
                });
                if in_grove && !clearing {
                    town.ground[i] = Ground::Forest;
                } else if ((96..113).contains(&x) && (65..77).contains(&y) && noise > 6)
                    || noise == 0 && mix(i as u64 + 7) % 4 == 0
                {
                    town.ground[i] = Ground::Rock;
                }
            }
        }
        for strip in [
            (31, 63, 44, 67),
            (30, 70, 44, 75),
            (33, 77, 47, 81),
            (46, 62, 52, 68),
            (56, 64, 68, 68),
            (90, 62, 96, 67),
            (89, 71, 96, 76),
            (59, 72, 68, 76),
        ] {
            let (x0, y0, x1, y1) = strip;
            town.rect((x0, y0), (x1, y1), Ground::Dirt);
            town.rect((x0 + 1, y0 + 1), (x1 - 1, y1 - 1), Ground::Field);
        }
        for (start, end) in [
            ((32, 37), (109, 38)),
            ((27, 47), (111, 49)),
            ((31, 58), (110, 59)),
            ((28, 69), (69, 69)),
            ((84, 69), (97, 69)),
            ((53, 33), (54, 76)),
            ((68, 34), (69, 69)),
            ((86, 36), (87, 70)),
            ((98, 36), (99, 65)),
            ((30, 46), (30, 74)),
            ((45, 58), (45, 80)),
        ] {
            town.rect(start, end, Ground::Road);
        }
        town.rect((57, 43), (70, 54), Ground::Plaza);
        town.rect((64, 42), (68, 42), Ground::Plaza);

        // Yeni kuzey mahallesi: mera, şenlik meydanı, sur duvarı, kapı ve bağlantı yolları.
        town.rect((30, 4), (72, 31), Ground::Grass);
        town.rect((60, 17), (70, 25), Ground::Pasture);
        town.rect((54, 18), (59, 25), Ground::Plaza);
        // Mahalle yolları
        town.rect((51, 4), (52, 36), Ground::Road);
        town.rect((68, 25), (69, 36), Ground::Road);
        town.rect((33, 15), (70, 16), Ground::Road);
        town.rect((33, 24), (53, 25), Ground::Road);
        town.rect((33, 30), (70, 31), Ground::Road);
        // Kuzey sur duvarı ve kapı
        town.rect((31, 6), (71, 6), Ground::Wall);
        town.rect((31, 6), (31, 29), Ground::Wall);
        town.rect((71, 6), (71, 16), Ground::Wall);
        town.ground[index((51, 6))] = Ground::Gate;
        town.ground[index((52, 6))] = Ground::Gate;
        for y in 6..=29 {
            town.blocked[index((31, y))] = true;
        }
        for y in 6..=16 {
            town.blocked[index((71, y))] = true;
        }
        for x in 31..=71 {
            if x != 51 && x != 52 {
                town.blocked[index((x, 6))] = true;
            }
        }

        for y in 0..HEIGHT {
            let center = river_x(y);
            for x in center - 4..=center + 4 {
                town.ground[index((x, y))] = match (y, x.abs_diff(center)) {
                    (47..=49, _) => Ground::Bridge,
                    (_, 0..=2) => Ground::Water,
                    (_, 3) => Ground::ShallowWater,
                    _ => Ground::Sand,
                };
            }
        }
        town
    }

    fn rect(&mut self, (x0, y0): Tile, (x1, y1): Tile, ground: Ground) {
        for y in y0..=y1 {
            for x in x0..=x1 {
                self.ground[index((x, y))] = ground;
            }
        }
    }

    fn building(
        &mut self,
        kind: BuildingKind,
        pos: Tile,
        size: (u8, u8),
        owner: Option<u32>,
    ) -> usize {
        self.building_stage(kind, pos, size, owner, 4)
    }

    fn building_stage(
        &mut self,
        kind: BuildingKind,
        (x, y): Tile,
        (w, h): (u8, u8),
        owner: Option<u32>,
        construction: u8,
    ) -> usize {
        let x1 = x + u16::from(w) - 1;
        let y1 = y + u16::from(h) - 1;
        let door = (x + u16::from(w) / 2, y1);
        assert!(
            (y..=y1).all(|by| (x..=x1).all(|bx| {
                let i = index((bx, by));
                !self.blocked[i]
                    && self.ground[i] != Ground::Floor
                    && !matches!(
                        self.ground[i],
                        Ground::Water | Ground::ShallowWater | Ground::Bridge | Ground::Wall
                    )
            })),
            "Geçersiz yapı konumu: {kind:?} ({x}, {y})"
        );
        self.rect((x, y), (x1, y1), Ground::Floor);
        for by in y..=y1 {
            for bx in x..=x1 {
                self.blocked[index((bx, by))] = (bx, by) != door;
            }
        }

        let i = self.buildings.len();
        self.buildings.push(BuildingView {
            id: i as u32 + 1,
            kind,
            x,
            y,
            w,
            h,
            door_x: door.0,
            door_y: door.1,
            lit: false,
            smoke: false,
            owner_household: owner,
            construction,
            plot_id: None,
            tenure_status: kb_core::TenureStatus::Miri,
            house_level: 0,
        });
        i
    }

    fn door(&self, i: usize) -> Tile {
        (self.buildings[i].door_x, self.buildings[i].door_y)
    }

    fn route(&self, start: Tile, end: Tile) -> Vec<Tile> {
        // A* ana yolları tercih eder; eşitlikleri karo koordinatları çözer.
        let estimate = |(x, y): Tile| u32::from(x.abs_diff(end.0) + y.abs_diff(end.1));
        let mut cost = vec![u32::MAX; self.ground.len()];
        let mut prev = vec![start; self.ground.len()];
        let mut queue = BinaryHeap::new();
        cost[index(start)] = 0;
        queue.push(Reverse((estimate(start), 0, start)));
        while let Some(Reverse((_, distance, (x, y)))) = queue.pop() {
            let p = (x, y);
            if distance != cost[index(p)] {
                continue;
            }
            if p == end {
                let mut path = vec![end];
                while *path.last().unwrap() != start {
                    path.push(prev[index(*path.last().unwrap())]);
                }
                path.reverse();
                return path;
            }
            for q in [
                (x.wrapping_sub(1), y),
                (x + 1, y),
                (x, y.wrapping_sub(1)),
                (x, y + 1),
            ] {
                if q.0 >= WIDTH || q.1 >= HEIGHT {
                    continue;
                }
                let i = index(q);
                if self.blocked[i] || (self.ground[i] == Ground::Floor && q != end) {
                    continue;
                }
                let step = match self.ground[i] {
                    Ground::Water | Ground::ShallowWater => continue,
                    Ground::Road | Ground::Plaza | Ground::Bridge => 1,
                    Ground::Dirt | Ground::Floor => 2,
                    Ground::Grass | Ground::Sand => 3,
                    _ => 5,
                };
                let next = distance + step;
                if next < cost[i] {
                    cost[i] = next;
                    prev[i] = p;
                    queue.push(Reverse((next + estimate(q), next, q)));
                }
            }
        }
        panic!("Demo güzergâhı bulunamadı: {start:?} → {end:?}");
    }
}

fn index((x, y): Tile) -> usize {
    usize::from(y) * usize::from(WIDTH) + usize::from(x)
}

fn river_x(y: u16) -> u16 {
    let bends = [
        (0, 77),
        (14, 83),
        (30, 82),
        (42, 77),
        (54, 74),
        (62, 74),
        (78, 81),
        (95, 79),
    ];
    for pair in bends.windows(2) {
        let [(ay, ax), (by, bx)] = [pair[0], pair[1]];
        if i32::from(y) <= by {
            return (ax + (bx - ax) * (i32::from(y) - ay) / (by - ay)) as u16;
        }
    }
    unreachable!("Nehir harita sınırları içinde örneklenir")
}

// Sabit tohumlu SplitMix karıştırıcısı: takvim ya da çağrı sırası durumu yok.
fn mix(key: u64) -> u64 {
    let key = key.wrapping_add(0x9e3779b97f4a7c15);
    let key = (key ^ (key >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    let key = (key ^ (key >> 27)).wrapping_mul(0x94d049bb133111eb);
    key ^ (key >> 31)
}

struct Resident {
    person: PersonView,
    home: usize,
    tavern: Option<usize>,
    job: Activity,
    shift: u32,
    market_offset: (f32, f32),
    chats: bool,
    to_work: Vec<Tile>,
    to_market: Vec<Tile>,
    after_market: Vec<Tile>,
    from_tavern: Vec<Tile>,
}

impl Resident {
    fn new(
        i: u32,
        home: usize,
        (market, market_offset, chats): (Tile, (f32, f32), bool),
        tavern: usize,
        town: &Town,
    ) -> Self {
        const WOMEN: [&str; 10] = [
            "Ada", "Elif", "Defne", "Zeynep", "İpek", "Ece", "Suna", "Aylin", "Derya", "Deniz",
        ];
        const MEN: [&str; 10] = [
            "Emir", "Eren", "Can", "Kerem", "Mert", "Bora", "Umut", "Barış", "Ozan", "Cem",
        ];
        const FAMILIES: [&str; HOUSEHOLDS as usize] = [
            "Kaya", "Akın", "Ekinci", "Yıldız", "Çınar", "Ünal", "Aydın", "Kurt", "Ayaz", "Güneş",
            "Doğan", "Yalçın", "Demir", "Çelik", "Işık", "Koç", "Taş", "Elmas", "Özer", "Yeşil",
        ];
        let h = i / HOUSE_SIZE;
        let member = i % HOUSE_SIZE;
        let sex = if member == 0 || member == 2 && h % 2 == 0 {
            Sex::Female
        } else {
            Sex::Male
        };
        let names = if sex == Sex::Female { WOMEN } else { MEN };
        let hash = mix(u64::from(i));
        let age = if member == 2 && h % 3 != 0 {
            8 + hash % 9
        } else {
            20 + hash % 56
        };
        let (x, y) = town.door(home);
        let person = PersonView {
            id: i + 1,
            name: format!(
                "{} {}",
                names[(h as usize + member as usize * 3) % names.len()],
                FAMILIES[h as usize]
            ),
            household: h + 1,
            sex,
            age_years: age as f32,
            look: Look {
                skin: (hash % 7) as u8,
                hair_style: ((hash >> 8) & 7) as u8,
                hair_color: if age >= 64 {
                    7
                } else {
                    ((hash >> 16) % 7) as u8
                },
                outfit: ((hash >> 24) & 7) as u8,
            },
            x: f32::from(x) + 0.5,
            y: f32::from(y) + 0.5,
            dir: Dir::Down,
            activity: Activity::Sleeping,
            bubble: None,
            bubble_target: None,
            indoors: true,
            wealth: if age < 18 {
                (hash % 12) as f32
            } else {
                (18 + hash % 230) as f32
            },
            residence: kb_core::ResidenceKind::OwnRight,
        };
        let j = i as u16;
        // İlk 24 sakin gündüz kuzey vitrin mahallesinde 12 yeni faaliyeti ve şenliği canlandırır;
        // kalan 36 sakin klasik tarla, orman, nehir, ocak ve atölye işlerini sürdürür.
        let (work, job) = match i {
            0 => ((36, 30), Activity::Building),
            1 => ((42, 30), Activity::Building),
            2 => ((41, 16), Activity::Learning), // çocuk (h=0, member=2)
            3 => ((48, 30), Activity::Building),
            4 => ((56, 30), Activity::Building),
            5 => ((43, 16), Activity::Learning), // çocuk (h=1, member=2)
            6 => ((42, 15), Activity::Teaching),
            7 => ((48, 15), Activity::Healing),
            8 => ((35, 15), Activity::Patrolling),
            9 => ((51, 10), Activity::Patrolling),
            10 => ((52, 17), Activity::Protesting),
            11 => ((53, 18), Activity::Protesting),
            12 => ((63, 20), Activity::Herding),
            13 => ((67, 22), Activity::Herding),
            14 => ((61, 16), Activity::Courting),
            15 => ((62, 16), Activity::Courting),
            16 => ((55, 20), Activity::Celebrating),
            17 => ((57, 20), Activity::Celebrating),
            18 => ((58, 21), Activity::Celebrating),
            19 => ((57, 23), Activity::Celebrating),
            20 => ((55, 23), Activity::Celebrating),
            21 => ((54, 21), Activity::Celebrating),
            22 => ((39, 15), Activity::Praying),
            23 => ((60, 29), Activity::Mourning),
            24 => ((38, 24), Activity::Fighting),
            25 => ((39, 24), Activity::Fighting),
            _ if age < 18 => ((57 + j % 8, 44 + j / 16), Activity::Playing),
            _ => match j % 10 {
                0 | 1 => ((32 + (j / 10) * 2, 64 + j % 2), Activity::Farming),
                2 | 3 => ((32 + (j / 10) * 2, 71 + j % 2), Activity::Farming),
                4 => ((24 + j / 10, 39 + j / 20), Activity::Woodcutting),
                5 => {
                    let y = 51 + j / 20;
                    ((river_x(y) + 4, y), Activity::Fishing)
                }
                6 => ((101 + j / 20, 71 + j / 20), Activity::Mining),
                7 => ((49 + j / 20, 46), Activity::Crafting),
                8 => ((60 + j / 10, 49), Activity::Trading),
                _ => ((93 + j / 20, 45), Activity::Praying),
            },
        };

        let visits_tavern = age >= 18 && i % 3 != 0;
        let evening = if visits_tavern {
            town.door(tavern)
        } else {
            (x, y)
        };
        let to_work = town.route((x, y), work);
        let to_market = town.route(work, market);
        let max_shift = 150_usize.saturating_sub(to_market.len() * TICKS_PER_TILE as usize);
        let shift = ((hash % 51) as usize).min(max_shift) as u32;
        Self {
            person,
            home,
            tavern: visits_tavern.then_some(tavern),
            job,
            shift,
            market_offset,
            chats,
            to_work,
            to_market,
            after_market: town.route(market, evening),
            from_tavern: if visits_tavern {
                town.route(evening, (x, y))
            } else {
                Vec::new()
            },
        }
    }

    fn at(&self, day: u64, minute: u32) -> (PersonView, Option<usize>) {
        let mut p = self.person.clone();
        let stagger = self.shift;
        let at_home = |p: &mut PersonView| {
            p.activity = if (330 + stagger..WORK + stagger).contains(&minute)
                || (1050..1305 + stagger).contains(&minute)
            {
                Activity::Eating
            } else {
                Activity::Sleeping
            };
        };
        let (departure, path, arrived, destination) = if minute < WORK + stagger {
            at_home(&mut p);
            return (p, Some(self.home));
        } else if minute < MARKET + stagger {
            (WORK, &self.to_work, self.job, None)
        } else if minute < EVENING + stagger {
            let visit = if self.chats {
                Activity::Socializing
            } else if self.job == Activity::Playing {
                Activity::Playing
            } else {
                Activity::Trading
            };
            (MARKET, &self.to_market, visit, None)
        } else if self.tavern.is_some() && minute >= LAST_CALL + stagger {
            (
                LAST_CALL,
                &self.from_tavern,
                Activity::Eating,
                Some(self.home),
            )
        } else {
            (
                EVENING,
                &self.after_market,
                Activity::Socializing,
                self.tavern.or(Some(self.home)),
            )
        };
        let elapsed = minute - departure - stagger;
        let travel = if departure == EVENING {
            elapsed.saturating_sub(8)
        } else {
            elapsed
        };
        let step = (travel / TICKS_PER_TILE) as usize;
        let (tile, dx, dy, inside) = if let Some(next) = path.get(step + 1) {
            p.activity = Activity::Walking;
            let (ax, ay) = path[step];
            let dx = f32::from(next.0) - f32::from(ax);
            let dy = f32::from(next.1) - f32::from(ay);
            p.dir = match (dx as i8, dy as i8) {
                (1, _) => Dir::Right,
                (-1, _) => Dir::Left,
                (_, -1) => Dir::Up,
                _ => Dir::Down,
            };
            let fraction = (travel % TICKS_PER_TILE) as f32 / TICKS_PER_TILE as f32;
            ((ax, ay), dx * fraction, dy * fraction, None)
        } else {
            p.activity = arrived;
            if arrived == Activity::Fishing {
                p.dir = Dir::Left;
            } else if arrived == Activity::Courting {
                p.dir = if p.id % 2 == 1 { Dir::Right } else { Dir::Left };
            } else if arrived == Activity::Fighting {
                p.dir = if p.id % 2 == 1 { Dir::Right } else { Dir::Left };
            } else if arrived == Activity::Teaching || arrived == Activity::Learning {
                p.dir = if arrived == Activity::Teaching { Dir::Down } else { Dir::Up };
            }
            if destination == Some(self.home) {
                at_home(&mut p);
            }
            (*path.last().unwrap(), 0.0, 0.0, destination)
        };
        p.x = f32::from(tile.0) + 0.5 + dx;
        p.y = f32::from(tile.1) + 0.5 + dy;
        let (ox, oy) = self.market_offset;
        // Son durakta halkaya yayıl, çıkışta A* güzergâhına yumuşakça dön.
        let spread = if departure == MARKET && step >= path.len() - 1 {
            ((elapsed - (path.len() as u32 - 1) * TICKS_PER_TILE) as f32 / 8.).min(1.)
        } else if departure == EVENING {
            (1. - elapsed as f32 / 8.).max(0.).powi(3)
        } else {
            0.
        };
        p.x += ox * spread;
        p.y += oy * spread;
        if departure == MARKET && spread > 0. && self.chats {
            p.dir = if ox.abs() * 0.75 > oy.abs() {
                if ox > 0. {
                    Dir::Left
                } else {
                    Dir::Right
                }
            } else if oy > 0. {
                Dir::Up
            } else {
                Dir::Down
            };
        }
        p.indoors = inside.is_some();
        // Herkesin balonu aynı anda çıkmaz; vitrin saatlerinde yeni simgeler net görünür.
        let showcase_window = !p.indoors && (660..810).contains(&minute) && p.id <= 26;
        if showcase_window {
            p.bubble = match p.id {
                1 => Some(Bubble::Hammer),
                3 => Some(Bubble::Idea),
                7 => Some(Bubble::Book),
                8 => Some(Bubble::Medicine),
                9 => Some(Bubble::Shield),
                11 => Some(Bubble::Protest),
                17 | 20 => Some(Bubble::Music),
                23 => Some(Bubble::Prayer),
                24 => Some(Bubble::BrokenHeart),
                25 => Some(Bubble::Jealous),
                _ => None,
            };
        } else if !p.indoors && (u64::from(minute) + mix(day ^ u64::from(p.id)) % 97) % 97 < 9 {
            p.bubble = match p.activity {
                Activity::Trading => {
                    Some([Bubble::Coin, Bubble::Handshake, Bubble::Gift][(p.id % 3) as usize])
                }
                Activity::Playing => Some(Bubble::Heart),
                Activity::Socializing => Some(Bubble::Handshake),
                Activity::Farming | Activity::Fishing => Some(Bubble::Food),
                Activity::Building => Some(Bubble::Hammer),
                Activity::Teaching | Activity::Learning => Some(Bubble::Book),
                Activity::Healing => Some(Bubble::Medicine),
                Activity::Patrolling => Some(Bubble::Shield),
                Activity::Protesting => Some(Bubble::Protest),
                Activity::Praying => Some(Bubble::Prayer),
                Activity::Celebrating => Some(Bubble::Music),
                Activity::Walking if minute >= EVENING => Some(Bubble::Gossip),
                _ => None,
            };
        }
        (p, inside)
    }
}

fn weather(season: usize, day_in_season: u8) -> Weather {
    use Weather::*;
    // Gösterim iklimi: birkaç günlük cepheler, yazın açık, kışın karlı günler.
    const SEASONS: [[Weather; 8]; 4] = [
        [Clear, Cloudy, Rain, Clear, Clear, Fog, Rain, Cloudy],
        [Clear, Clear, Clear, Cloudy, Storm, Clear, Clear, Clear],
        [Fog, Cloudy, Rain, Rain, Storm, Cloudy, Clear, Fog],
        [Cloudy, Snow, Snow, Fog, Clear, Snow, Cloudy, Snow],
    ];
    SEASONS[season][usize::from(day_in_season / 2)]
}

fn chronicle(day: u64, minute: u32, weather: Weather) -> Vec<String> {
    const TAVERN_NOTE: &str = "Meyhanede akşam sohbeti başladı.";
    let mut tail = Vec::new();
    if day > 0 {
        tail.push(format!("Gün {day} · 18:50 — {TAVERN_NOTE}"));
    }
    let day = day + 1;
    let sky = match weather {
        Weather::Clear => "Gökyüzü açık.",
        Weather::Cloudy => "Bulutlar kasabanın üzerinde.",
        Weather::Rain => "Tarlalara yağmur düşüyor.",
        Weather::Storm => "Nehir üzerinde gök gürlüyor.",
        Weather::Snow => "Çatılara kar yağıyor.",
        Weather::Fog => "Nehir kıyısı sis içinde.",
    };
    tail.push(format!("Gün {day} · 00:00 — {sky}"));
    for (time, line) in [
        (330, "Fırında sabah ekmeği hazırlanıyor."),
        (500, "Kasabalılar işlerinin başında."),
        (930, "Meydanda alışveriş sürüyor."),
        (1130, TAVERN_NOTE),
    ] {
        if minute >= time {
            tail.push(format!(
                "Gün {day} · {:02}:{:02} — {line}",
                time / 60,
                time % 60
            ));
        }
    }
    tail
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::{BTreeMap, BTreeSet};

    fn frame(source: &dyn SnapshotSource, day: u64, minute: u32) -> Snapshot {
        source.snapshot(day * u64::from(TICKS_PER_DAY) + u64::from(minute))
    }

    fn tile(p: &PersonView) -> Tile {
        assert!((0.0..f32::from(WIDTH)).contains(&p.x));
        assert!((0.0..f32::from(HEIGHT)).contains(&p.y));
        (p.x as u16, p.y as u16)
    }

    #[test]
    fn town_matches_snapshot_contract() {
        let s = frame(&Demo::new(), 0, 0);
        assert_eq!((s.width, s.height), (128, 96));
        assert_eq!(s.ground.len(), 128 * 96);
        assert_eq!(s.growth.len(), s.ground.len());
        for g in [
            Ground::Water,
            Ground::ShallowWater,
            Ground::Sand,
            Ground::Bridge,
            Ground::Plaza,
            Ground::Road,
            Ground::Field,
            Ground::Forest,
            Ground::Rock,
            Ground::Pasture,
            Ground::Wall,
            Ground::Gate,
        ] {
            assert!(s.ground.contains(&g), "{g:?}");
        }
        assert_eq!(s.ground[index((64, 48))], Ground::Plaza);
        let mut occupied = BTreeSet::new();
        let mut homes = BTreeMap::new();
        assert_eq!(
            s.buildings
                .iter()
                .map(|b| b.id)
                .collect::<BTreeSet<_>>()
                .len(),
            s.buildings.len()
        );
        assert_eq!(
            s.buildings
                .iter()
                .map(|b| b.kind as u8)
                .collect::<BTreeSet<_>>(),
            (0..22).collect()
        );
        assert_eq!(
            s.buildings
                .iter()
                .map(|b| b.construction)
                .collect::<BTreeSet<_>>(),
            (0..=4).collect()
        );
        for b in &s.buildings {
            let xs = b.x..b.x + u16::from(b.w);
            let ys = b.y..b.y + u16::from(b.h);
            assert!(xs.end <= s.width && ys.end <= s.height);
            assert!(xs.contains(&b.door_x) && ys.contains(&b.door_y));
            for y in ys {
                for x in xs.clone() {
                    assert!(occupied.insert((x, y)), "{b:?}");
                    assert_eq!(s.ground[index((x, y))], Ground::Floor);
                }
            }
            if b.kind == BuildingKind::House {
                assert!(homes
                    .insert(b.owner_household.unwrap(), (b.door_x, b.door_y))
                    .is_none());
            }
        }
        assert_eq!(homes.len(), 20);
        assert_eq!(s.people.len(), 60);
        assert_eq!(
            s.people.iter().map(|p| p.id).collect::<BTreeSet<_>>().len(),
            60
        );
        for p in &s.people {
            assert!(p.indoors && p.activity == Activity::Sleeping);
            assert_eq!(tile(p), homes[&p.household]);
            assert!(
                p.look.skin < 7
                    && p.look.hair_style < 8
                    && p.look.hair_color < 8
                    && p.look.outfit < 8
            );
        }
    }

    #[test]
    fn routes_are_continuous_and_residents_follow_daily_routines() {
        let demo = Demo::new();
        let mut bridge_used = false;
        let mut bubble_seen = false;
        let mut previous: Option<Vec<PersonView>> = None;
        for minute in 0..TICKS_PER_DAY {
            let mut current = Vec::new();
            for r in &demo.residents {
                let (p, inside) = r.at(20, minute);
                let t = tile(&p);
                let i = index(t);
                assert!(!demo.town.blocked[i], "{minute}: {p:?}");
                assert!(!matches!(
                    demo.town.ground[i],
                    Ground::Water | Ground::ShallowWater
                ));
                if let Some(before) = &previous {
                    let before = &before[current.len()];
                    assert!(
                        (p.x - before.x).abs() + (p.y - before.y).abs() <= 0.5,
                        "{minute}: {before:?} → {p:?}"
                    );
                }
                if let Some(b) = inside {
                    assert!(p.indoors && p.bubble.is_none());
                    assert_eq!(t, demo.town.door(b));
                }
                bridge_used |=
                    p.activity == Activity::Walking && demo.town.ground[i] == Ground::Bridge;
                bubble_seen |= p.bubble.is_some();
                current.push(p);
            }
            previous = Some(current);
        }
        assert!(bridge_used && bubble_seen);
        let work = frame(&demo, 20, 720);
        assert!(work.people.iter().all(|p| !p.indoors));
        assert!(work.people.iter().any(|p| p.activity == Activity::Farming));
        assert!(
            frame(&demo, 20, 1000)
                .people
                .iter()
                .filter(|p| p.activity == Activity::Trading)
                .count()
                > 10
        );
        let mut rings = BTreeMap::new();
        for r in demo.residents.iter().filter(|r| r.chats) {
            rings
                .entry(r.to_market.last().unwrap())
                .or_insert_with(Vec::new)
                .push(r);
        }
        assert!(!rings.is_empty());
        for ring in rings.values() {
            assert!((2..=4).contains(&ring.len()));
            for r in ring {
                let (p, _) = r.at(20, 1000);
                assert_eq!(p.activity, Activity::Socializing);
            }
        }
        assert!(frame(&demo, 50, 1150)
            .people
            .iter()
            .any(|p| p.indoors && p.activity == Activity::Socializing));
        assert!(frame(&demo, 50, 1420)
            .people
            .iter()
            .all(|p| p.indoors && p.activity == Activity::Sleeping));
    }

    #[test]
    fn calendar_drives_weather_crops_and_lighting() {
        let demo = Demo::new();
        let summer = frame(&demo, 20, 720);
        let autumn = frame(&demo, 35, 720);
        let winter = frame(&demo, 50, 1260);
        assert_eq!(
            (summer.season(), autumn.season(), winter.season()),
            (1, 2, 3)
        );
        assert_eq!(
            (summer.weather, autumn.weather, winter.weather),
            (Weather::Clear, Weather::Rain, Weather::Snow)
        );
        assert_eq!(summer.ground, winter.ground);
        assert!(summer
            .ground
            .iter()
            .enumerate()
            .any(|(i, g)| *g == Ground::Field && summer.growth[i] > winter.growth[i]));
        assert!(summer.buildings.iter().all(|b| !b.lit));
        assert!(winter
            .buildings
            .iter()
            .any(|b| b.kind == BuildingKind::House && b.lit && b.smoke));
        let dawn = frame(&demo, 21, 0);
        let prior_night = frame(&demo, 20, 1439);
        assert_eq!(
            dawn.chronicle_tail.first(),
            prior_night.chronicle_tail.last()
        );
        assert!(summer.chronicle_tail.len() > 1);
        assert!(!summer
            .chronicle_tail
            .iter()
            .any(|line| line.starts_with("Gün 21 · 18:50")));
    }

    #[test]
    fn snapshots_are_repeatable_after_out_of_order_seeks() {
        let demo = Demo::new();
        let fresh = Demo::default();
        for tick in [u64::MAX, 20 * 1440 + 491, 50 * 1440 + 1260, 0] {
            let expected = format!("{:?}", fresh.snapshot(tick));
            let _ = demo.snapshot(tick / 2);
            let actual = demo.snapshot(tick);
            assert_eq!(actual.tick, tick);
            assert_eq!(format!("{actual:?}"), expected);
        }
    }
}

use crate::atlas::{Atlas, HOUSE_LEVEL_KINDS, HOUSE_LEVEL_VARIANTS};
use kb_core::{
    Activity, Bubble, BuildingKind, BuildingView, Ground, PersonView, Sex, Snapshot, Weather, TILE_PX,
};
use macroquad::prelude::*;
use std::collections::BTreeMap;

pub const TILE: f32 = TILE_PX as f32;

pub fn ground_name(g: Ground) -> &'static str {
    match g {
        Ground::Grass => "grass",
        Ground::Dirt => "dirt",
        Ground::Road => "road",
        Ground::Plaza => "plaza",
        Ground::Water => "water",
        Ground::ShallowWater => "shallowwater",
        Ground::Sand => "sand",
        Ground::Field => "field",
        Ground::Rock => "rock",
        Ground::Forest => "forest",
        Ground::Bridge => "bridge",
        Ground::Floor => "floor",
        Ground::Pasture => "pasture",
        Ground::Wall => "wall",
        Ground::Gate => "gate",
    }
}

pub fn building_name(k: BuildingKind) -> &'static str {
    match k {
        BuildingKind::House => "house",
        BuildingKind::Tavern => "tavern",
        BuildingKind::TownHall => "townhall",
        BuildingKind::Market => "market",
        BuildingKind::Well => "well",
        BuildingKind::Mill => "mill",
        BuildingKind::Smithy => "smithy",
        BuildingKind::Bakery => "bakery",
        BuildingKind::Barn => "barn",
        BuildingKind::Temple => "temple",
        BuildingKind::Graveyard => "graveyard",
        BuildingKind::Quarry => "quarry",
        BuildingKind::Dock => "dock",
        BuildingKind::Jail => "jail",
        BuildingKind::School => "school",
        BuildingKind::Infirmary => "infirmary",
        BuildingKind::Guardhouse => "guardhouse",
        BuildingKind::PasturePen => "pasturepen",
        BuildingKind::Carpentry => "carpentry",
        BuildingKind::Pottery => "pottery",
        BuildingKind::Weaver => "weaver",
        BuildingKind::CaravanPost => "caravanpost",
        BuildingKind::Shack => "shack",
    }
}

fn house_level_kind(b: &BuildingView) -> Option<&'static str> {
    if b.kind != BuildingKind::House {
        return None;
    }
    let index = b.house_level.checked_sub(1)?;
    HOUSE_LEVEL_KINDS.get(usize::from(index)).copied()
}

pub fn tenure_sign_key(status: kb_core::TenureStatus) -> Option<&'static str> {
    match status {
        kb_core::TenureStatus::ForSale => Some("decor/sign_sale"),
        kb_core::TenureStatus::ForRent => Some("decor/sign_rent"),
        kb_core::TenureStatus::Miri => Some("decor/flag_miri"),
        _ => None,
    }
}

/// Mülk işareti hangi yakınlaştırmada görünür? Kalabalık yapmaması için
/// satılık/kiralık tabelalar orta zoomda, her yerde olan mîrî bayrağı
/// yalnız iyice yakınlaşınca çizilir. Uzak zoomda hiçbir işaret yok.
pub fn tenure_sign_min_zoom(status: kb_core::TenureStatus) -> Option<u32> {
    match status {
        kb_core::TenureStatus::ForSale | kb_core::TenureStatus::ForRent => Some(3),
        kb_core::TenureStatus::Miri => Some(4),
        _ => None,
    }
}

pub fn should_draw_tenure_sign(status: kb_core::TenureStatus, zoom: u32) -> bool {
    tenure_sign_min_zoom(status).is_some_and(|min| zoom >= min)
}

/// Dram balonları; iş/ibadet/alışveriş gibi gündelik olanlar burada değil.
pub fn is_event_bubble(b: kb_core::Bubble) -> bool {
    matches!(
        b,
        kb_core::Bubble::Thief
            | kb_core::Bubble::Angry
            | kb_core::Bubble::Lie
            | kb_core::Bubble::Ballot
            | kb_core::Bubble::Sick
            | kb_core::Bubble::Heart
            | kb_core::Bubble::Protest
            | kb_core::Bubble::BrokenHeart
            | kb_core::Bubble::Jealous
            | kb_core::Bubble::Idea
            | kb_core::Bubble::Music
            | kb_core::Bubble::Eviction
    )
}

pub fn is_event_activity(a: Activity) -> bool {
    matches!(
        a,
        Activity::Fighting
            | Activity::Protesting
            | Activity::Celebrating
            | Activity::Courting
            | Activity::Mourning
            | Activity::Teaching
            | Activity::Learning
    )
}

pub fn building_turkish_place(kind: BuildingKind) -> &'static str {
    match kind {
        BuildingKind::House => "ev",
        BuildingKind::Tavern => "meyhane",
        BuildingKind::TownHall => "belediye",
        BuildingKind::Market => "pazar",
        BuildingKind::Well => "kuyu",
        BuildingKind::Mill => "değirmen",
        BuildingKind::Smithy => "demirci",
        BuildingKind::Bakery => "fırın",
        BuildingKind::Barn => "ambar",
        BuildingKind::Temple => "tapınak",
        BuildingKind::Graveyard => "mezarlık",
        BuildingKind::Quarry => "ocak",
        BuildingKind::Dock => "rıhtım",
        BuildingKind::Jail => "hapishane",
        BuildingKind::School => "okul",
        BuildingKind::Infirmary => "şifahane",
        BuildingKind::Guardhouse => "bekçi kulübesi",
        BuildingKind::PasturePen => "ağıl",
        BuildingKind::Carpentry => "marangozhane",
        BuildingKind::Pottery => "çömlekhane",
        BuildingKind::Weaver => "dokumahane",
        BuildingKind::CaravanPost => "kervansaray",
        BuildingKind::Shack => "baraka",
    }
}

pub fn activity_label(a: Activity) -> &'static str {
    match a {
        Activity::Idle => "Bekliyor",
        Activity::Walking => "Yürüyor",
        Activity::Sleeping => "Uyuyor",
        Activity::Eating => "Yemek yiyor",
        Activity::Farming => "Tarla işi",
        Activity::Woodcutting => "Odun kesiyor",
        Activity::Fishing => "Balık tutuyor",
        Activity::Mining => "Taş çıkarıyor",
        Activity::Crafting => "Zanaat",
        Activity::Trading => "Alışveriş",
        Activity::Socializing => "Sohbet",
        Activity::Praying => "İbadet ediyor",
        Activity::Stealing => "Gizlice dolaşıyor",
        Activity::Fighting => "Kavga ediyor",
        Activity::Voting => "Oy veriyor",
        Activity::Mourning => "Yas tutuyor",
        Activity::Sick => "Hasta",
        Activity::Playing => "Oynuyor",
        Activity::Building => "İnşaat yapıyor",
        Activity::Teaching => "Ders veriyor",
        Activity::Learning => "Öğreniyor",
        Activity::Healing => "Şifa veriyor",
        Activity::Patrolling => "Devriye geziyor",
        Activity::Protesting => "Protesto ediyor",
        Activity::Herding => "Sürü güdüyor",
        Activity::Courting => "Flört ediyor",
        Activity::Celebrating => "Kutluyor",
    }
}

pub fn hash(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846ca68b);
    x ^ (x >> 16)
}

/// Çatı köşesinde keskin piksel doluluk rozeti (`•N`).
fn draw_indoor_badge(top_right: Vec2, count: usize, selected_inside: bool) {
    const DIGITS: [[u8; 5]; 10] = [
        [0b111, 0b101, 0b101, 0b101, 0b111], // 0
        [0b010, 0b110, 0b010, 0b010, 0b111], // 1
        [0b111, 0b001, 0b111, 0b100, 0b111], // 2
        [0b111, 0b001, 0b111, 0b001, 0b111], // 3
        [0b101, 0b101, 0b111, 0b001, 0b001], // 4
        [0b111, 0b100, 0b111, 0b001, 0b111], // 5
        [0b111, 0b100, 0b111, 0b101, 0b111], // 6
        [0b111, 0b001, 0b010, 0b010, 0b010], // 7
        [0b111, 0b101, 0b111, 0b101, 0b111], // 8
        [0b111, 0b101, 0b111, 0b001, 0b111], // 9
    ];
    let text = if count > 99 { "99".to_owned() } else { count.to_string() };
    let text_w = text.len() as f32 * 4. - 1.;
    let bw = text_w + 8.;
    let bh = 9.;
    let x = (top_right.x - bw).floor();
    let y = top_right.y.floor();
    let border = if selected_inside {
        GOLD
    } else {
        Color::new(0.62, 0.48, 0.34, 0.90)
    };
    draw_rectangle(x, y, bw, bh, Color::new(0.13, 0.10, 0.14, 0.88));
    draw_rectangle_lines(x, y, bw, bh, 1., border);
    let dot_col = if selected_inside {
        GOLD
    } else {
        Color::new(0.96, 0.78, 0.42, 0.95)
    };
    draw_rectangle(x + 2., y + 3., 2., 3., dot_col);
    let fg = Color::new(0.96, 0.92, 0.84, 1.);
    let mut cx = x + 6.;
    for ch in text.bytes() {
        let idx = (ch.saturating_sub(b'0') as usize).min(9);
        for (ry, row) in DIGITS[idx].iter().enumerate() {
            for rx in 0..3 {
                if (row >> (2 - rx)) & 1 == 1 {
                    draw_rectangle(cx + rx as f32, y + 2. + ry as f32, 1., 1., fg);
                }
            }
        }
        cx += 4.;
    }
}

#[derive(Clone, Copy)]
pub struct View {
    pub origin: Vec2,
    pub size: Vec2,
    pub zoom: u32,
}
impl View {
    pub fn new(center: Vec2, size: Vec2, zoom: u32, snapshot: &Snapshot) -> Self {
        let span = size / zoom as f32;
        let map = vec2(snapshot.width as f32, snapshot.height as f32) * TILE;
        let origin = (center - span / 2.)
            .max(Vec2::ZERO)
            .min((map - span).max(Vec2::ZERO))
            .floor();
        Self { origin, size, zoom }
    }
    pub fn to_world(self, screen: Vec2) -> Vec2 {
        self.origin + screen / self.zoom as f32
    }
    fn bounds(self) -> Rect {
        Rect::new(
            self.origin.x,
            self.origin.y,
            self.size.x / self.zoom as f32,
            self.size.y / self.zoom as f32,
        )
    }
    pub fn camera(self, target: RenderTarget) -> Camera2D {
        let mut c = Camera2D::from_display_rect(self.bounds());
        c.render_target = Some(target);
        c
    }
}

pub fn people_positions(before: &Snapshot, now: &Snapshot, t: f32) -> Vec<Vec2> {
    let old: BTreeMap<_, _> = before.people.iter().map(|p| (p.id, p)).collect();
    let old_offsets = crowd_offsets(before);
    let offsets = crowd_offsets(now);
    now.people
        .iter()
        .map(|p| {
            let next = vec2(p.x, p.y) * TILE;
            let offset = offsets.get(&p.id).copied().unwrap_or_default();
            let Some(a) = old.get(&p.id).filter(|a| !a.indoors && !p.indoors) else {
                return next + offset;
            };
            let last = vec2(a.x, a.y) * TILE;
            if last.distance_squared(next) <= 9. * TILE * TILE {
                let old_offset = old_offsets.get(&p.id).copied().unwrap_or_default();
                (last + old_offset).lerp(next + offset, t)
            } else {
                next + offset
            }
        })
        .collect()
}

fn crowd_offsets(s: &Snapshot) -> BTreeMap<u32, Vec2> {
    let mut tiles = BTreeMap::<_, Vec<(u32, Activity)>>::new();
    for p in s.people.iter().filter(|p| !p.indoors) {
        tiles
            .entry((p.x.floor() as i32, p.y.floor() as i32))
            .or_default()
            .push((p.id, p.activity));
    }
    let mut offsets = BTreeMap::new();
    for ((tx, ty), mut entries) in tiles {
        let has_building_door = s
            .buildings
            .iter()
            .any(|b| i32::from(b.door_x) == tx && i32::from(b.door_y) == ty);
        // Tek kişi bile yapı kapısında duruyorsa eşik önüne kaydır ki sprite kapı basamağında net görünsün.
        if entries.len() == 1 {
            if has_building_door {
                offsets.insert(entries[0].0, vec2(0., 11.));
            }
            continue;
        }
        entries.sort_unstable_by_key(|&(id, _)| (hash(id), id));
        let n = entries.len() as f32;
        let celebrating = entries.iter().filter(|(_, a)| *a == Activity::Celebrating).count() >= 3;
        let protesting = entries.iter().filter(|(_, a)| *a == Activity::Protesting).count() >= 3;
        let pair_event = entries.len() <= 3
            && entries.iter().any(|(_, a)| {
                matches!(
                    a,
                    Activity::Fighting
                        | Activity::Courting
                        | Activity::Teaching
                        | Activity::Learning
                        | Activity::Mourning
                )
            });
        // Meydan şenliği / protesto kalabalıklarını tezgâhın güneyindeki açık meydana yay.
        let forward_shift = if celebrating || protesting {
            16.
        } else if has_building_door {
            11.
        } else {
            0.
        };
        if pair_event && entries.len() == 2 {
            // İkili olaylar (kavga, flört, usta-çırak): yan yana net ayrım.
            offsets.insert(entries[0].0, vec2(-8.5, forward_shift));
            offsets.insert(entries[1].0, vec2(8.5, forward_shift + 1.));
            continue;
        }
        let (base_r, grow_r, y_squash) = if celebrating {
            (10.0, 26.0, 0.70)
        } else if protesting {
            (8.5, 22.0, 0.68)
        } else if pair_event {
            (7.0, 8.0, 0.62)
        } else if entries.len() >= 5 {
            (5.5, 13.5, 0.68)
        } else {
            (3.6, 4.4, 0.68)
        };
        for (i, (id, _)) in entries.into_iter().enumerate() {
            let frac = if n > 1. { i as f32 / (n - 1.) } else { 0. };
            let radius = base_r + grow_r * frac.sqrt();
            let (y, x) =
                (i as f32 * 2.3999631 + hash(id) as f32 / u32::MAX as f32 * 0.4).sin_cos();
            offsets.insert(id, vec2(x * radius, y * radius * y_squash + forward_shift));
        }
    }
    offsets
}

fn color(r: f32, g: f32, b: f32) -> Color {
    Color::new(r, g, b, 1.)
}
fn mix(a: Color, b: Color, t: f32) -> Color {
    color(
        a.r + (b.r - a.r) * t,
        a.g + (b.g - a.g) * t,
        a.b + (b.b - a.b) * t,
    )
}
const SUNRISE: [f32; 4] = [370., 325., 405., 460.];
const SUNSET: [f32; 4] = [1140., 1210., 1080., 990.];

fn ambient(minute: f32, season: u32, weather: Weather) -> (Color, f32, f32) {
    let n = if season == 3 {
        color(0.56, 0.67, 0.89)
    } else {
        color(0.37, 0.48, 0.70)
    };
    let d = WHITE;
    let si = (season as usize).min(3);
    let sunrise = SUNRISE[si];
    let sunset = SUNSET[si];
    // (dakika, renk, karanlık 0..1, gün batımı/şafak kızıllığı 0..1)
    let points = [
        (0., n, 1., 0.),
        (sunrise - 55., n, 1., 0.),
        (sunrise + 5., color(1., 0.77, 0.72), 0.42, 0.72),
        (sunrise + 78., d, 0., 0.),
        (sunset - 95., d, 0., 0.),
        (sunset - 22., color(1., 0.79, 0.56), 0.22, 0.92),
        (sunset + 20., color(0.76, 0.57, 0.68), 0.62, 0.48),
        (sunset + 78., n, 1., 0.),
        (1440., n, 1., 0.),
    ];
    for pair in points.windows(2) {
        let [(a, ac, an, ag), (b, bc, bn, bg)] = [pair[0], pair[1]];
        if minute <= b {
            let t = (minute - a) / (b - a);
            let t = t * t * (3. - 2. * t);
            let c = mix(ac, bc, t);
            let mist = match weather {
                Weather::Storm => 0.25,
                Weather::Rain => 0.16,
                Weather::Fog => 0.23,
                Weather::Cloudy => 0.08,
                _ => 0.,
            };
            let day = mix(c, color(c.r * 0.71, c.g * 0.86, c.b * 1.01), mist * 2.);
            let glow = (ag + (bg - ag) * t) * (1. - mist * 2.5).max(0.);
            return (day, an + (bn - an) * t, glow);
        }
    }
    (n, 1., 0.)
}

struct Prop {
    pos: Vec2,
    key: String,
    shadow_w: f32,
}
struct Animal {
    pos: Vec2,
    key: String,
    shadow_w: f32,
    sick: bool,
    /// Kasaba boğası: boynunda çan; `right` başın yönü.
    town: bool,
    right: bool,
}
enum Item<'a> {
    Prop(Prop),
    Animal(Animal),
    Person(&'a PersonView, Vec2),
    Building(&'a BuildingView),
}
impl Item<'_> {
    fn y(&self) -> f32 {
        match self {
            Self::Prop(p) => p.pos.y,
            Self::Animal(a) => a.pos.y,
            Self::Person(_, p) => p.y,
            Self::Building(b) => {
                // Açık zeminli yapılarda (ağıl, iskele) sakinler/hayvanlar üstünde çizilir;
                // kapı eşiğindeki sakinler (door_y + 0.5) yapı duvarının önünde kalır.
                if b.kind == BuildingKind::PasturePen && b.construction >= 4 {
                    (b.y as f32 + 1.1) * TILE
                } else if b.kind == BuildingKind::Dock && b.construction >= 4 {
                    (b.y as f32 + 0.15) * TILE
                } else {
                    (b.y as f32 + b.h as f32 - 0.80) * TILE
                }
            }
        }
    }
}
fn baseline(b: &BuildingView) -> Vec2 {
    vec2(b.x as f32 + b.w as f32 / 2., b.y as f32 + b.h as f32) * TILE
}
fn water(g: Ground) -> bool {
    matches!(g, Ground::Water | Ground::ShallowWater)
}
fn wall_like(g: Ground) -> bool {
    matches!(g, Ground::Wall | Ground::Gate)
}
fn sun_shadow(minute: f32, season: usize) -> Vec2 {
    let day = ((minute - SUNRISE[season]) / (SUNSET[season] - SUNRISE[season])).clamp(0., 1.);
    let east = 2. * day - 1.;
    vec2(east * 28., -3. - east.abs() * 8.)
}

fn doorstep_offset(b: &BuildingView) -> Option<f32> {
    if b.kind != BuildingKind::House {
        None
    } else if house_level_kind(b).is_some() {
        Some(0.) // Yeni cephelerde giriş ortada.
    } else {
        Some([0., 3., 5., -6.][(hash(b.id) % 4) as usize])
    }
}

// İki ayrık çift: bitişik taşlar aynı kalıptan çıkmaz, kamera ve saat etkisizdir.
fn paving_variant(x: i32, y: i32) -> u32 {
    let salt = hash(x as u32 ^ (y as u32).rotate_left(16));
    ((x ^ y) as u32 & 1) | (salt & 2)
}

fn verge_mask(neighbors: [Ground; 4]) -> u8 {
    neighbors.into_iter().enumerate().fold(0, |mask, (i, n)| {
        let soft = matches!(n, Ground::Grass | Ground::Forest | Ground::Pasture | Ground::Dirt);
        mask | (u8::from(soft) << i)
    })
}

thread_local! {
    /// Son karede çizilen hayvanlar (kimlik, dünya konumu): tıklama ile inceleme için.
    static DRAWN_ANIMALS: std::cell::RefCell<Vec<(u32, Vec2)>> = const { std::cell::RefCell::new(Vec::new()) };
    /// Son karede çizilen yapı görselleri (kimlik, görsel dikdörtgeni, taban y).
    static DRAWN_BUILDINGS: std::cell::RefCell<Vec<(u32, Rect, f32)>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// Dünya noktasındaki (son karede çizilmiş) hayvan; en öndeki seçilir.
pub fn animal_at(p: Vec2) -> Option<u32> {
    DRAWN_ANIMALS.with(|d| {
        d.borrow()
            .iter()
            .filter(|(_, q)| Rect::new(q.x - 9., q.y - 14., 18., 16.).contains(p))
            .max_by(|a, b| a.1.y.total_cmp(&b.1.y))
            .map(|(id, _)| *id)
    })
}

/// Dünya noktasındaki yapı: önce son karede çizilen görsel (meydan tabanlı meyhane/pazar
/// gibi yapılarda meydanın tamamı değil yalnız bina), yoksa ev tipi yapıların taban izi.
pub fn building_at(s: &Snapshot, p: Vec2) -> Option<u32> {
    let drawn = DRAWN_BUILDINGS.with(|d| {
        d.borrow()
            .iter()
            .filter(|(_, r, _)| r.contains(p))
            .max_by(|a, b| a.2.total_cmp(&b.2))
            .map(|(id, _, _)| *id)
    });
    if drawn.is_some() {
        return drawn;
    }
    s.buildings
        .iter()
        .filter(|b| matches!(b.kind, BuildingKind::House | BuildingKind::Shack))
        .filter(|b| {
            Rect::new(
                f32::from(b.x) * TILE,
                (f32::from(b.y) - 1.) * TILE,
                f32::from(b.w) * TILE,
                (f32::from(b.h) + 1.) * TILE,
            )
            .contains(p)
        })
        .max_by_key(|b| b.y)
        .map(|b| b.id)
}

// --- Ekoloji katmanı: toprak yorgunluğu hasat olgunluğundan ayrı okunur. ---

/// Karo toprak sağlığı; katman yoksa (eski anlık görüntü) sağlıklı sayılır.
pub fn land_health(s: &Snapshot, index: usize) -> u8 {
    s.ecology.health.get(index).copied().unwrap_or(255)
}

/// Karo nemi; katman yoksa sağlıklı varsayılır.
pub fn land_moisture(s: &Snapshot, index: usize) -> u8 {
    s.ecology.moisture.get(index).copied().unwrap_or(255)
}

fn soil_like(g: Ground) -> bool {
    matches!(
        g,
        Ground::Grass | Ground::Field | Ground::Pasture | Ground::Dirt
    )
}

/// Toprak stresi (0 sağlıklı … 255 çatlamış). Yalnız sağlık ve nemden türetilir;
/// büyüme (hasat olgunluğu) hesaba katılmaz, böylece olgun tarla hasarlı görünmez.
pub fn soil_stress(g: Ground, health: u8, moisture: u8) -> u8 {
    if !soil_like(g) {
        return 0;
    }
    let worn = u16::from(255 - health);
    let dry = u16::from(255 - moisture);
    ((worn * 3 + dry) / 4).min(255) as u8
}

/// Stresli toprağa kuru, çatlamış palet kayması; sağlıklıda ışığı korur.
pub fn soil_tint(light: Color, stress: u8) -> Color {
    let t = (f32::from(stress) / 255.0).clamp(0.0, 1.0) * 0.55;
    mix(light, Color::new(0.55, 0.45, 0.31, light.a), t)
}

/// Ağaç evresi: büyüme olgunluğu sağlıkla çarpılır; yorgun orman seyrelir.
pub fn forest_stage(growth: u8, health: u8) -> u8 {
    let vigour = (u16::from(growth) * u16::from(health) / 255) as u8;
    if vigour < 56 {
        0
    } else if vigour < 131 {
        1
    } else {
        2
    }
}

/// Karo başına ağaç yüzdesi: sağlıklı ormanda 46 (eski davranış), yorgunda seyrek.
pub fn forest_tree_chance(health: u8) -> u32 {
    // Kesilmiş karoda ağaç seyrek: örtü düştükçe neredeyse açık alan.
    u32::from(health.min(150)) * 46 / 150
}

/// Kesilmiş/kurumuş ağaç kütüğü: yalnız sağlık düşükken ve deterministik seyrelmeyle.
pub fn forest_stump(health: u8, seed: u32) -> bool {
    health < 150 && seed % 100 < (150 - u32::from(health)) / 3
}

/// İyileşen saçak: sağlık orta banttayken çayır kenarında düzensiz, bakımsız ot.
pub fn recovering_margin(g: Ground, health: u8, wild_neighbour: bool) -> bool {
    wild_neighbour
        && matches!(g, Ground::Grass | Ground::Pasture)
        && (110..205).contains(&health)
}

#[test]
fn meydan_komsu_tekrari_ve_gecitler() {
    for y in 0..32 {
        for x in 0..32 {
            let v = paving_variant(x, y);
            assert!(v < 4);
            assert_ne!(v, paving_variant(x + 1, y));
            assert_ne!(v, paving_variant(x, y + 1));
        }
    }
    use Ground::*;
    assert_eq!(verge_mask([Grass, Road, Forest, Plaza]), 5);
    assert_eq!(verge_mask([Field, Floor, Bridge, Gate]), 0);
}

fn ground_shadow(atlas: &Atlas, foot: Vec2, size: Vec2, sun: Vec2, dark: f32) {
    let sun = sun * (1. - dark);
    let center = foot + sun * 0.68;
    let size = size + sun.abs() * 1.25;
    atlas.blit(
        atlas.part("ui/shadow"),
        (center - size / 2.).floor(),
        size,
        Color::new(1., 1., 1., 0.77 - dark * 0.27),
    );
}

fn halo(atlas: &Atlas, p: Vec2, radius: f32, strength: f32) {
    atlas.blit(
        atlas.part("ui/glow"),
        (p - Vec2::splat(radius)).floor(),
        Vec2::splat(radius * 2.),
        Color::new(1., 1., 1., strength),
    );
}

fn construct_tier(w: u8) -> &'static str {
    if w <= 2 {
        "s"
    } else if w <= 4 {
        "m"
    } else {
        "l"
    }
}

/// Hayvanın atlas türü ve gölge genişliği: (tür, biçim) → ("sheep", 13).
fn animal_kind(species: u8, form: u8) -> (&'static str, f32) {
    match (species, form) {
        (0, 1) => ("ram", 13.),
        (0, 3) => ("lamb", 8.),
        (0, _) => ("sheep", 13.),
        (1, 1) => ("buck", 12.),
        (1, 3) => ("kid", 8.),
        (1, _) => ("goat", 12.),
        (2, 1) => ("bull", 20.),
        (2, 2) => ("ox", 20.),
        (2, 3) => ("calf", 11.),
        (2, _) => ("cow", 18.),
        (3, 1) => ("rooster", 7.),
        (3, 3) => ("chick", 3.),
        _ => ("hen", 6.),
    }
}

/// Belirlenimci (hash tabanlı) otlama / eşelenme döngüsü: konum kayması, yön ve kare.
fn wander(h: u32, phase: f32, rx: f32, ry: f32) -> (Vec2, u32, u32) {
    let speed = 0.22 + ((h >> 8) % 10) as f32 * 0.02;
    let t = phase * speed + (h % 100) as f32 * 0.13;
    let cycle = t.rem_euclid(6.0);
    let grazing = cycle > 3.6;
    let walk_t = if grazing { 3.6 } else { cycle };
    let ang = (h as f32 * 0.001) + (t / 6.0).floor() * 2.1 + walk_t * 0.55;
    let dx = (ang + 0.05).cos() - ang.cos();
    let frame = if grazing {
        2
    } else {
        ((phase * 3.5 + (h % 7) as f32) as u32) % 2
    };
    (vec2(ang.cos() * rx, ang.sin() * ry), u32::from(dx > 0.), frame)
}

/// Ev barınağının yeri için adaylar (öncelik sırasıyla): arka avlu, yanlar, ön köşeler.
/// 0 ahır, 1 ağıl, 2 kümes. İlk aday aynı zamanda yer bulunamazsa avlunun yeridir.
fn shelter_candidates(b: &BuildingView, kind: usize) -> [Vec2; 5] {
    let foot = baseline(b);
    let back = f32::from(b.h).max(3.) * TILE + 12.;
    let half = (f32::from(b.w) * TILE / 2.).max(28.);
    match kind {
        0 => [
            vec2(17., -back),
            vec2(-17., -back),
            vec2(half + 17., -4.),
            vec2(-half - 17., -4.),
            vec2(half + 17., 24.),
        ],
        1 => [
            vec2(-15., -back + 1.),
            vec2(15., -back + 1.),
            vec2(-half - 18., -2.),
            vec2(half + 18., -2.),
            vec2(-half - 18., 22.),
        ],
        _ => [
            vec2(22., 6.),
            vec2(-22., 6.),
            vec2(half + 9., 0.),
            vec2(-half - 9., 0.),
            vec2(0., -back + 8.),
        ],
    }
    .map(|d| foot + d)
}

/// Barınak sprite'ının ayak noktasına göre kapladığı alan (çakışma denetimi için biraz daraltılmış).
fn shelter_rect(kind: usize, level: u8, pos: Vec2) -> Rect {
    let (w, h) = match (kind, level >= 2) {
        (0, false) => (30., 26.),
        (0, true) => (34., 26.),
        (1, false) => (32., 18.),
        (1, true) => (38., 18.),
        _ => (15., 15.),
    };
    Rect::new(pos.x - w / 2. + 3., pos.y - h + 5., w - 6., h - 6.)
}

pub struct Scene<'a> {
    pub atlas: &'a Atlas,
    pub snapshot: &'a Snapshot,
    pub positions: &'a [Vec2],
    pub view: View,
    pub time: f64,
    pub selected: Option<u32>,
    pub hovered: Option<u32>,
    pub possessed: Option<u32>,
    pub walk_goal: Option<u16>,
    pub director: bool,
    /// Seçili kişinin haritada gösterilecek bağları: (kimlik, güven −1..1).
    pub ties: &'a [(u32, f32)],
    /// Harita kipi katmanı (K tuşu); kapalıyken None.
    pub lens: Option<&'a crate::lens::LensData>,
}
impl Scene<'_> {
    pub fn draw(&self) {
        let Scene {
            atlas,
            snapshot: s,
            positions,
            view,
            time,
            selected,
            hovered,
            possessed,
            walk_goal,
            director,
            ties,
            lens,
        } = *self;
        let facing = facing_overrides(s, positions);
        let phase = time.rem_euclid(120.0) as f32;
        let frame = (phase * 2.5) as usize;
        let season = s.season();
        let winter = u32::from(season == 3);
        let minute = s.minute_of_day() as f32;
        let (light, dark, twilight) = ambient(minute, season, s.weather);
        let sun = sun_shadow(minute, season as usize);
        let mut items = Vec::new();
        let mut lamps = Vec::new();
        let mut pools = Vec::new();
        let bounds = view.bounds();
        let visible = Rect::new(
            bounds.x - 100.,
            bounds.y - 100.,
            bounds.w + 200.,
            bounds.h + 200.,
        );
        let ground = |x: i32, y: i32| {
            if x >= 0 && y >= 0 && x < i32::from(s.width) && y < i32::from(s.height) {
                s.ground[y as usize * s.width as usize + x as usize]
            } else {
                Ground::Grass
            }
        };
        let near_building = |x: i32, y: i32| {
            s.buildings.iter().any(|b| {
                let (bx, by) = (i32::from(b.x), i32::from(b.y));
                x >= bx - 1 && x <= bx + i32::from(b.w) && y >= by - 2 && y < by + i32::from(b.h)
            })
        };
        let river_water = |x: i32, y: i32| {
            let x = x.clamp(0, i32::from(s.width) - 1);
            let y = y.clamp(0, i32::from(s.height) - 1);
            water(ground(x, y)) || ground(x, y) == Ground::Bridge
        };
        let lanterns: Vec<_> = s
            .buildings
            .iter()
            .filter(|b| {
                b.construction >= 4
                    && matches!(
                        b.kind,
                        BuildingKind::House
                            | BuildingKind::Market
                            | BuildingKind::TownHall
                            | BuildingKind::Tavern
                            | BuildingKind::Mill
                            | BuildingKind::School
                            | BuildingKind::Infirmary
                            | BuildingKind::Guardhouse
                            | BuildingKind::CaravanPost
                    )
            })
            .filter(|b| b.kind != BuildingKind::House || b.id % 2 == 0)
            .filter_map(|b| {
                let side = if b.id % 2 == 0 { -1 } else { 1 };
                (1..=4)
                    .flat_map(|dy| {
                        [2 * side, -2 * side, 0]
                            .map(move |dx| (i32::from(b.door_x) + dx, i32::from(b.door_y) + dy))
                    })
                    .find(|&(x, y)| {
                        matches!(ground(x, y), Ground::Road | Ground::Plaza) && !near_building(x, y)
                    })
            })
            .collect();

        // Şenlik algılama: açık alanda Activity::Celebrating olan >= 3 kişi varsa meydan süsü kur.
        let celebrants: Vec<Vec2> = s
            .people
            .iter()
            .zip(positions)
            .filter(|(p, _)| !p.indoors && p.activity == Activity::Celebrating)
            .map(|(_, pos)| *pos)
            .collect();
        let festival_poles: Vec<Vec2> = if celebrants.len() >= 3 {
            let center = celebrants.iter().fold(Vec2::ZERO, |a, b| a + *b) / celebrants.len() as f32;
            let spread = celebrants
                .iter()
                .map(|p| p.distance(center))
                .fold(28.0_f32, f32::max)
                .clamp(34., 68.);
            let count = 6;
            (0..count)
                .map(|i| {
                    let ang = std::f32::consts::TAU * i as f32 / count as f32 + 0.25;
                    let (sy, sx) = ang.sin_cos();
                    center + vec2(sx * spread, sy * spread * 0.72)
                })
                .collect()
        } else {
            Vec::new()
        };

        for y in (visible.y / TILE).floor().max(0.) as i32
            ..((visible.bottom() / TILE).ceil() as i32).min(i32::from(s.height))
        {
            for x in (visible.x / TILE).floor().max(0.) as i32
                ..((visible.right() / TILE).ceil() as i32).min(i32::from(s.width))
            {
                let index = y as usize * s.width as usize + x as usize;
                let seed = hash(index as u32 ^ 0x42321734);
                let g = ground(x, y);
                let growth = s.growth[index];
                let land_cond = s.land_condition[index];
                // land_condition: 0=yardiniz, 255=tam sağlıklı; hasattan (growth) ayrı olarak
                // yorgunluk, aşınma ve hasat maturitesini temsil eder.
                // Stress calculation using land_condition for damage rendering,
                // growth kept for harvest-maturity-only logic (not confused with damage).
                let health = land_cond;
                let moist = land_moisture(s, index);
                let stress = soil_stress(g, health, moist);
                let p = vec2(x as f32, y as f32) * TILE;
                let riverside = g == Ground::Sand
                    && (-1..=1).any(|dy| (-1..=1).any(|dx| water(ground(x + dx, y + dy))));
                let lone_rock = g == Ground::Rock
                    && [(0, -1), (1, 0), (0, 1), (-1, 0)]
                        .into_iter()
                        .all(|(dx, dy)| ground(x + dx, y + dy) != Ground::Rock);
                let terrain = if riverside || lone_rock || (winter == 1 && g == Ground::Sand) {
                    Ground::Grass
                } else if g == Ground::Wall {
                    Ground::Rock
                } else if g == Ground::Gate {
                    Ground::Road
                } else if g == Ground::Floor {
                    s.buildings
                        .iter()
                        .find(|b| {
                            x >= i32::from(b.x)
                                && x < i32::from(b.x) + i32::from(b.w)
                                && y >= i32::from(b.y)
                                && y < i32::from(b.y) + i32::from(b.h)
                        })
                        .map_or(Ground::Floor, |b| match b.kind {
                            BuildingKind::Dock => Ground::Floor,
                            BuildingKind::Tavern
                            | BuildingKind::Market
                            | BuildingKind::TownHall
                            | BuildingKind::Well => Ground::Plaza,
                            BuildingKind::Quarry => Ground::Rock,
                            BuildingKind::PasturePen => Ground::Pasture,
                            _ => Ground::Grass,
                        })
                } else {
                    g
                };
                let name = ground_name(terrain);
                let key = match terrain {
                    Ground::Grass | Ground::Forest => format!(
                        "ground/grass/{season}/{}",
                        if seed % 8 < 5 { 0 } else { 1 + seed % 3 }
                    ),
                    Ground::Pasture => format!("ground/pasture/{season}/{}", seed % 4),
                    Ground::Field if winter == 0 => {
                        format!("ground/field/{}", usize::from(growth) / 64)
                    }
                    Ground::Water => format!(
                        "ground/water/{}",
                        (frame + y as usize / 3 + (seed as usize % 3)) % 4
                    ),
                    Ground::ShallowWater => format!(
                        "ground/shallowwater/{}",
                        (frame + y as usize / 3 + (seed as usize % 3)) % 4
                    ),
                    Ground::Road | Ground::Plaza => {
                        let prefix = if winter == 1 { "ground/winter" } else { "ground" };
                        format!("{prefix}/{name}/{}", paving_variant(x, y))
                    }
                    Ground::Dirt | Ground::Rock | Ground::Field
                        if winter == 1 =>
                    {
                        format!("ground/winter/{name}/{}", seed % 4)
                    }
                    Ground::Dirt | Ground::Rock | Ground::Sand => {
                        format!("ground/{name}/{}", seed % 4)
                    }
                    _ => format!("ground/{name}/0"),
                };
                // Karo bazlı ince ton varyasyonu: geniş meydan ve çayırlarda tekrar hissini kırar.
                let tile_tint = if matches!(
                    terrain,
                    Ground::Grass | Ground::Plaza | Ground::Road | Ground::Dirt | Ground::Pasture
                ) {
                    let strength = if terrain == Ground::Plaza { 0.3 } else { 1.0 };
                    let jitter = (((seed >> 5) % 15) as f32 - 7.0) * 0.0055 * strength;
                    let warm = (((seed >> 11) % 9) as f32 - 4.0) * 0.004 * strength;
                    Color::new(
                        (light.r * (1.0 + jitter + warm)).clamp(0.0, 1.0),
                        (light.g * (1.0 + jitter)).clamp(0.0, 1.0),
                        (light.b * (1.0 + jitter - warm * 0.8)).clamp(0.0, 1.0),
                        light.a,
                    )
                } else {
                    light
                };
                let tile_tint = if soil_like(g) && stress > 40 {
                    soil_tint(tile_tint, stress)
                } else {
                    tile_tint
                };
                atlas.sprite(&key, p, tile_tint);
                if matches!(terrain, Ground::Plaza | Ground::Road) {
                    let mask = verge_mask([ground(x, y-1), ground(x+1, y), ground(x, y+1), ground(x-1, y)]);
                    let ox = p.x + 3. + ((seed >> 8) % 7) as f32;
                    let oy = p.y + 3. + ((seed >> 13) % 9) as f32;
                    if terrain == Ground::Plaza && seed % 7 == 0 {
                        // Geniş, aşınmış bir taşın yalnız iki kenarı ışık alır.
                        let rim = Color::new(light.r, light.g, light.b, 0.17);
                        draw_rectangle(ox-2., oy, 7., 1., rim);
                        draw_rectangle(ox-3., oy+1., 1., 2., rim);
                        draw_rectangle(ox, oy+4., 5., 1., Color::new(0.21, 0.16, 0.23, 0.16));
                    } else if season == 1 && terrain == Ground::Road {
                        let dust = Color::new(light.r, light.g * 0.82, light.b * 0.51, 0.28);
                        draw_rectangle(ox-3., oy, 9., 2., dust);
                        draw_rectangle(ox-1., oy-1., 4., 1., dust);
                        draw_rectangle(ox+2., oy+3., 3., 1., dust);
                    }
                    if mask != 0 {
                        let v = (seed >> 16) % 4;
                        atlas.sprite(&format!("verge/{season}/{v}/{mask}"), p, light);
                    }
                } else if terrain == Ground::Grass && winter == 0 && !near_building(x, y) {
                    // Çayırlarda küçük çim öbekleri ve mevsimsel kır çiçekleri
                    if seed % 7 == 0 {
                        let ox = 2. + ((seed >> 4) % 11) as f32;
                        let oy = 3. + ((seed >> 8) % 10) as f32;
                        let tuft = if season == 2 {
                            Color::new(light.r * 0.46, light.g * 0.42, light.b * 0.20, 1.0)
                        } else {
                            Color::new(light.r * 0.26, light.g * 0.46, light.b * 0.20, 1.0)
                        };
                        draw_rectangle(p.x + ox, p.y + oy, 2., 1., tuft);
                        draw_rectangle(p.x + ox + 1., p.y + oy - 1., 1., 1., tuft);
                    }
                    if seed % 19 == 0 && season <= 2 {
                        let ox = 3. + ((seed >> 6) % 10) as f32;
                        let oy = 3. + ((seed >> 10) % 10) as f32;
                        let petal = match (season, (seed >> 14) % 3) {
                            (0, 0) => Color::new(light.r * 0.96, light.g * 0.80, light.b * 0.86, 1.0),
                            (0, 1) => Color::new(light.r * 0.96, light.g * 0.90, light.b * 0.52, 1.0),
                            (2, _) => Color::new(light.r * 0.84, light.g * 0.54, light.b * 0.20, 1.0),
                            _ => Color::new(light.r * 0.94, light.g * 0.94, light.b * 0.88, 1.0),
                        };
                        draw_rectangle(p.x + ox, p.y + oy, 2., 2., petal);
                    }
                }
                if soil_like(g) && stress > 110 && seed % 5 == 0 {
                    // Kurumuş toprak çatlakları: en fazla üç ince yarık, karo sınırında kalır.
                    let crack = Color::new(0.18, 0.14, 0.11, 0.24 + f32::from(stress) / 255.0 * 0.22);
                    let lines = 1 + stress / 110;
                    for k in 0..lines {
                        let ox = 2. + ((seed >> (6 + k * 4)) % 9) as f32;
                        let oy = 3. + ((seed >> (9 + k * 3)) % 10) as f32;
                        draw_rectangle(p.x + ox, p.y + oy, 4. + ((seed >> 13) % 5) as f32, 1., crack);
                        if k == 0 {
                            draw_rectangle(p.x + ox + 3., p.y + oy + 1., 1., 2., crack);
                        }
                    }
                }
                if stress > 150 && soil_like(g) && seed % 23 == 0 {
                    // Çorak leke: aşınmış toprakta seyrek, soluk toz adası.
                    let dust = Color::new(0.62, 0.55, 0.43, 0.20);
                    draw_rectangle(p.x + 3. + ((seed >> 5) % 7) as f32, p.y + 4., 6., 3., dust);
                }
                if recovering_margin(
                    g,
                    health,
                    [ground(x - 1, y), ground(x + 1, y), ground(x, y - 1), ground(x, y + 1)]
                        .into_iter()
                        .any(|n| matches!(n, Ground::Forest | Ground::Dirt | Ground::Field)),
                ) && seed % 4 == 0
                {
                    // Bakımsız, dağınık saçak: iyileşen kenarda düzensiz yabani ot.
                    let weed = Color::new(light.r * 0.44, light.g * 0.50, light.b * 0.24, 0.85);
                    let ox = 2. + ((seed >> 7) % 11) as f32;
                    let oy = 4. + ((seed >> 11) % 9) as f32;
                    draw_rectangle(p.x + ox, p.y + oy, 1., 3., weed);
                    draw_rectangle(p.x + ox + 2., p.y + oy + 1., 1., 2., weed);
                    draw_rectangle(p.x + ox + 3., p.y + oy - 1., 1., 1., weed);
                }
                if matches!(g, Ground::Water | Ground::ShallowWater) && seed % 7 == 0 {
                    let drift = phase * 0.62 + (seed % 31) as f32 / 31.;
                    let shimmer = (drift * std::f32::consts::PI).sin().abs();
                    let strength = shimmer * (0.28 + twilight * 0.24);
                    let px = p.x + ((seed >> 8) % 9) as f32;
                    let py = p.y + (drift.fract() * 14.).floor();
                    // Gün batımında altın, gece gümüş, gündüz turkuaz parıltı
                    let glint = if twilight > 0.25 {
                        Color::new(1., 0.86, 0.56, strength)
                    } else if dark > 0.55 {
                        Color::new(0.76, 0.88, 1., strength * 0.85)
                    } else {
                        Color::new(light.r * 0.72, light.g * 0.90, light.b * 0.92, strength)
                    };
                    draw_rectangle(px, py, 6., 1., glint);
                    draw_rectangle(px + 2., py - 1., 2., 1., glint);
                }
                if !matches!(g, Ground::Bridge | Ground::Floor | Ground::Wall | Ground::Gate) {
                    let half = TILE / 2.;
                    for j in 0..=1 {
                        for i in 0..=1 {
                            let (qx, qy) = (x + i - 1, y + j - 1);
                            let mask = u8::from(river_water(qx, qy))
                                | u8::from(river_water(qx + 1, qy)) << 1
                                | u8::from(river_water(qx, qy + 1)) << 2
                                | u8::from(river_water(qx + 1, qy + 1)) << 3;
                            if (1..15).contains(&mask) {
                                let mut src = atlas.part(&format!("river/{winter}/{mask}"));
                                src.x += (1 - i) as f32 * half;
                                src.y += (1 - j) as f32 * half;
                                src.w = half;
                                src.h = half;
                                atlas.blit(
                                    src,
                                    p + vec2(i as f32, j as f32) * half,
                                    Vec2::splat(half),
                                    light,
                                );
                            }
                        }
                    }
                }
                if g == Ground::Wall {
                    let mask = u8::from(wall_like(ground(x, y - 1)))
                        | u8::from(wall_like(ground(x + 1, y))) << 1
                        | u8::from(wall_like(ground(x, y + 1))) << 2
                        | u8::from(wall_like(ground(x - 1, y))) << 3;
                    items.push(Item::Prop(Prop {
                        pos: p + vec2(8., 16.),
                        key: format!("wall/{winter}/{mask}"),
                        shadow_w: 18.,
                    }));
                } else if g == Ground::Gate {
                    let horiz = wall_like(ground(x - 1, y)) || wall_like(ground(x + 1, y));
                    let orient = u8::from(!horiz);
                    items.push(Item::Prop(Prop {
                        pos: p + vec2(8., 16.),
                        key: format!("gate/{winter}/{orient}"),
                        shadow_w: 20.,
                    }));
                }
                if g == Ground::Bridge {
                    let rail = |y| {
                        Item::Prop(Prop {
                            pos: p + vec2(8., y),
                            key: "decor/bridge_rail".into(),
                            shadow_w: 0.,
                        })
                    };
                    if water(ground(x, y - 1)) {
                        items.push(rail(2.));
                    }
                    if water(ground(x, y + 1)) {
                        items.push(rail(17.));
                    }
                }
                if g == Ground::Field {
                    let mut mask = 0;
                    for (i, (dx, dy)) in [(0, -1), (1, 0), (0, 1), (-1, 0)].into_iter().enumerate()
                    {
                        let n = ground(x + dx, y + dy);
                        if matches!(n, Ground::Grass | Ground::Forest | Ground::Pasture) {
                            mask |= 1 << i;
                        }
                    }
                    if mask != 0 {
                        atlas.sprite(&format!("edge/{name}/{season}/{mask}"), p, light);
                    }
                }
                if bounds.overlaps(&Rect::new(p.x - 45., p.y - 64., 105., 105.)) {
                    let decor = |key: &str| {
                        format!(
                            "decor/{key}{}",
                            if winter == 1 && matches!(key, "rock" | "bush" | "fence" | "log") {
                                "_snow"
                            } else {
                                ""
                            }
                        )
                    };
                    let forest_tree = g == Ground::Forest
                        && land_cond >= 150
                        || seed % 100 < forest_tree_chance(health);
                    if g == Ground::Forest
                        && !lanterns.contains(&(x, y))
                        && !forest_tree
                        && forest_stump(health, seed)
                    {
                        // Kurumuş/kütükleşmiş orman: atlas parçası yok, küçük kütük çizilir.
                        let ox = 2. + ((seed >> 5) % 11) as f32;
                        let oy = 5. + ((seed >> 9) % 9) as f32;
                        let bark = Color::new(light.r * 0.52, light.g * 0.40, light.b * 0.27, 1.0);
                        let shade = Color::new(light.r * 0.34, light.g * 0.26, light.b * 0.20, 1.0);
                        draw_rectangle(p.x + ox, p.y + oy, 5., 2., bark);
                        draw_rectangle(p.x + ox + 1., p.y + oy - 1., 3., 1., shade);
                    }
                    let prop = if lanterns.contains(&(x, y)) {
                        let lit = dark > 0.26;
                        if lit {
                            let flicker = 0.93 + 0.07 * (phase * 4.5 + (seed % 19) as f32).sin();
                            lamps.push((p + vec2(10., 2.), 22., dark * 0.56 * flicker));
                            pools.push((p + vec2(8., 13.), dark * flicker));
                        }
                        Some(
                            if lit {
                                "decor/lantern_lit"
                            } else {
                                "decor/lantern"
                            }
                            .to_owned(),
                        )
                    } else {
                        match g {
                            Ground::Forest if forest_tree => {
                                let stage = forest_stage(land_cond, health);
                                Some(format!(
                                    "tree/{}/{season}/{stage}",
                                    if seed % 10 < 5 {
                                        0
                                    } else if seed % 10 < 8 {
                                        1
                                    } else {
                                        2
                                    }
                                ))
                            }
                            Ground::Forest if seed % 19 == 0 => Some(decor("log")),
                            Ground::Forest if seed % 11 == 0 && winter == 0 => {
                                Some(decor("mushrooms"))
                            }
                            Ground::Forest if seed % 7 == 0 => Some(decor("bush")),
                            Ground::Grass if winter == 0 && seed % 97 == 0 => {
                                Some("decor/flowers".into())
                            }
                            Ground::Pasture if winter == 0 && seed % 47 == 0 => {
                                Some("decor/flowers".into())
                            }
                            Ground::Grass if seed % 59 == 0 && !near_building(x, y) => {
                                Some(decor("bush"))
                            }
                            Ground::Rock
                                if (lone_rock || seed % 8 == 0) && !near_building(x, y) =>
                            {
                                Some(decor("rock"))
                            }
                            Ground::Sand
                                if seed % 13 < 2 + hash((x / 4 + y / 5 * 137) as u32) % 4
                                    && [
                                        ground(x + 1, y),
                                        ground(x - 1, y),
                                        ground(x, y + 1),
                                        ground(x, y - 1),
                                    ]
                                    .into_iter()
                                    .any(water) =>
                            {
                                Some("decor/reeds".into())
                            }
                            Ground::Plaza if seed % 203 == 0 => Some("decor/barrel".into()),
                            Ground::Dirt if seed % 243 == 0 => Some("decor/wood".into()),
                            Ground::Grass
                                if ground(x, y + 1) == Ground::Field
                                    && (x + y) % 8 > 4
                                    && !near_building(x, y) =>
                            {
                                Some(decor("fence"))
                            }
                            _ => None,
                        }
                    };
                    if let Some(key) = prop {
                        let shift = if key.starts_with("tree/") || key == "decor/reeds" {
                            vec2(
                                ((seed >> 8) % 11) as f32 - 5.,
                                ((seed >> 12) % 7) as f32 - 3.,
                            )
                        } else {
                            Vec2::ZERO
                        };
                        items.push(Item::Prop(Prop {
                            pos: p + vec2(8., 15.) + shift,
                            key,
                            shadow_w: 0.,
                        }));
                    }
                }
            }
        }
        // Hanelerin barınakları ve sürüleri: simülasyondaki her hayvan tek tek.
        let by_id: BTreeMap<u32, &BuildingView> = s
            .buildings
            .iter()
            .filter(|b| b.construction >= 4)
            .map(|b| (b.id, b))
            .collect();
        let mut agil_of: BTreeMap<u32, u8> = BTreeMap::new();
        // Barınak yerleşimi: her barınak adaylarından yapıya, yola, tarlaya ya da başka bir
        // barınağa çakışmayan ilkine kurulur; yer yoksa çizilmez (hayvanlar ilk adayın avlusunda).
        let mut taken: Vec<Rect> = s
            .buildings
            .iter()
            .map(|b| {
                let w = (f32::from(b.w) * TILE).max(if b.kind == BuildingKind::House { 56. } else { 0. });
                let cx = (f32::from(b.x) + f32::from(b.w) / 2.) * TILE;
                Rect::new(cx - w / 2., f32::from(b.y) * TILE - 8., w, f32::from(b.h) * TILE + 8.)
            })
            .collect();
        let open_ground = |r: &Rect| {
            [(r.x, r.y + r.h), (r.x + r.w, r.y + r.h), (r.x + r.w / 2., r.y + r.h), (r.x + r.w / 2., r.y)]
                .into_iter()
                .all(|(x, y)| {
                    let g = ground((x / TILE).floor() as i32, (y / TILE).floor() as i32);
                    !water(g) && !matches!(g, Ground::Road | Ground::Field | Ground::Plaza | Ground::Bridge)
                })
        };
        let mut spots: BTreeMap<u32, [Option<Vec2>; 3]> = BTreeMap::new();
        for sv in &s.shelters {
            let Some(b) = by_id.get(&sv.building) else { continue };
            agil_of.insert(sv.building, sv.agil);
            let mut placed = [None; 3];
            for (k, level) in [sv.ahir, sv.agil, sv.kumes].into_iter().enumerate() {
                if level == 0 {
                    continue;
                }
                let found = shelter_candidates(b, k).into_iter().find(|&pos| {
                    let r = shelter_rect(k, level, pos);
                    open_ground(&r) && !taken.iter().any(|t| t.overlaps(&r))
                });
                if let Some(pos) = found {
                    taken.push(shelter_rect(k, level, pos));
                    placed[k] = Some(pos);
                }
            }
            spots.insert(sv.building, placed);
        }
        for sv in &s.shelters {
            let Some(placed) = spots.get(&sv.building) else { continue };
            for (k, (name, level)) in [("ahir", sv.ahir), ("agil", sv.agil), ("kumes", sv.kumes)]
                .into_iter()
                .enumerate()
            {
                let Some(pos) = placed[k] else { continue };
                if visible.contains(pos) {
                    items.push(Item::Prop(Prop {
                        pos,
                        key: format!("shelter/{name}/{}/{winter}", level.min(2)),
                        shadow_w: 0.,
                    }));
                }
            }
        }
        let spot = |b: &BuildingView, k: usize| {
            spots
                .get(&b.id)
                .and_then(|p| p[k])
                .unwrap_or_else(|| shelter_candidates(b, k)[0])
        };
        let night = !(330. ..=1110.).contains(&minute);
        DRAWN_ANIMALS.with(|d| d.borrow_mut().clear());
        DRAWN_BUILDINGS.with(|d| d.borrow_mut().clear());
        for a in &s.animals {
            // Gece ahırdaki sığır ve kümesteki tavuk görünmez; ağıldaki davar ağılda durur.
            if night && a.sheltered && matches!(a.species, 2 | 3) {
                continue;
            }
            let h = hash(a.id.wrapping_mul(0x9E37_79B1) ^ 0x5EED);
            let unit = |bits: u32| ((h >> bits) % 1000) as f32 / 500. - 1.;
            let door = vec2(f32::from(a.home_x) + 0.5, f32::from(a.home_y) + 1.0) * TILE;
            let home_b = by_id.get(&a.building).copied();
            let has_agil = agil_of.get(&a.building).copied().unwrap_or(0) > 0
                && home_b.is_some_and(|b| spots.get(&b.id).is_some_and(|p| p[1].is_some()));
            let yard = match (a.species, home_b) {
                (3, _) => door + vec2(-8. + unit(0) * 16., 6. + unit(10) * 4.),
                (2, Some(b)) => spot(b, 0) + vec2(unit(0) * 18., -29. - unit(10).abs() * 10.),
                (_, Some(b)) if has_agil && a.sheltered => spot(b, 1) + vec2(unit(0) * 13., -6. + unit(10) * 3.),
                (_, Some(b)) => spot(b, 1) + vec2(unit(0) * 30., -21. - unit(10).abs() * 18.),
                _ => door + vec2(unit(0) * 30., 6. + unit(10) * 10.),
            };
            let pasture = vec2(f32::from(a.day_x) + 0.5, f32::from(a.day_y) + 0.6) * TILE
                + vec2(unit(3) * 12., unit(13) * 8.);
            // Sabah çıkış ve akşam dönüş: her hayvan kendi sırasıyla yürür.
            let go = 380. + (h >> 22) as f32 % 40.;
            let back = 1020. + (h >> 16) as f32 % 40.;
            let walk = 45.;
            let (anchor, walking) = if !a.out || a.species == 3 {
                (yard, None)
            } else if minute < go || minute >= back + walk {
                (yard, None)
            } else if minute < go + walk {
                let t = (minute - go) / walk;
                (yard.lerp(pasture, t), Some(pasture - yard))
            } else if minute < back {
                (pasture, None)
            } else {
                let t = (minute - back) / walk;
                (pasture.lerp(yard, t), Some(yard - pasture))
            };
            let (pos, dir, frame) = match walking {
                Some(v) => (anchor, u32::from(v.x > 0.), ((phase * 4.0 + (h % 7) as f32) as u32) % 2),
                None if night => (anchor, (h >> 5) % 2, if a.species == 3 { 0 } else { 2 }),
                None => {
                    let (r, ry) = match a.species {
                        3 => (6., 4.),
                        2 => (4., 3.),
                        _ => (5., 3.),
                    };
                    let (off, d, f) = wander(h, phase, r, ry);
                    (anchor + off, d, f)
                }
            };
            if !visible.contains(pos) {
                continue;
            }
            DRAWN_ANIMALS.with(|d| d.borrow_mut().push((a.id, pos)));
            let (kind, shadow_w) = animal_kind(a.species, a.form);
            items.push(Item::Animal(Animal {
                pos,
                key: format!("animal/{kind}/{}/{dir}/{frame}", a.variant % 2),
                shadow_w,
                sick: a.sick,
                town: a.town,
                right: dir == 1,
            }));
        }
        // Şenlik direkleri (Y sıralı)
        for &pole in &festival_poles {
            items.push(Item::Prop(Prop {
                pos: pole,
                key: "decor/festival_pole".into(),
                shadow_w: 8.,
            }));
            lamps.push((pole - vec2(3., 22.), 26., 0.32 + dark * 0.48));
        }

        items.extend(
            s.buildings
                .iter()
                .filter(|b| visible.contains(baseline(b)))
                .map(Item::Building),
        );
        items.extend(
            s.people
                .iter()
                .zip(positions)
                .filter(|(p, pos)| !p.indoors && visible.contains(**pos))
                .map(|(p, pos)| Item::Person(p, *pos)),
        );
        items.sort_by(|a, b| a.y().total_cmp(&b.y()));

        // Şenlik dans halkası zemin izi (meydanda sıcak altın halka)
        if festival_poles.len() >= 3 {
            let center = celebrants.iter().fold(Vec2::ZERO, |a, b| a + *b) / celebrants.len() as f32;
            let r = 24. + (phase * 1.8).sin() * 1.5;
            for step in 0..24 {
                let a = std::f32::consts::TAU * step as f32 / 24. + phase * 0.15;
                let pt = center + vec2(a.cos() * r, a.sin() * r * 0.66);
                let col = if step % 2 == 0 {
                    Color::new(0.96, 0.78, 0.42, 0.36)
                } else {
                    Color::new(0.93, 0.55, 0.42, 0.30)
                };
                draw_rectangle(pt.x.floor(), pt.y.floor(), 2., 2., col);
            }
        }

        draw_patio_tables(s, positions, light);

        // İçerideki kişi sayısını ve seçili kişinin içeride olup olmadığını bina başına hesapla.
        let mut indoor_counts: BTreeMap<u32, (usize, bool)> = BTreeMap::new();
        for p in s.people.iter().filter(|p| p.indoors) {
            let px = p.x.floor() as i32;
            let py = p.y.floor() as i32;
            let matched = s
                .buildings
                .iter()
                .find(|b| {
                    (px == i32::from(b.door_x) && py == i32::from(b.door_y))
                        || (px >= i32::from(b.x)
                            && px < i32::from(b.x) + i32::from(b.w)
                            && py >= i32::from(b.y)
                            && py < i32::from(b.y) + i32::from(b.h))
                })
                .or_else(|| {
                    s.buildings
                        .iter()
                        .find(|b| b.owner_household == Some(p.household))
                });
            if let Some(b) = matched {
                let entry = indoor_counts.entry(b.id).or_default();
                entry.0 += 1;
                if selected == Some(p.id) || possessed == Some(p.id) {
                    entry.1 = true;
                }
            }
        }

        for item in &items {
            match item {
                Item::Prop(p) if p.key.starts_with("tree/") => {
                    let tall = p.key.ends_with("/2");
                    ground_shadow(
                        atlas,
                        p.pos - vec2(0., 2.),
                        if tall { vec2(24., 10.) } else { vec2(14., 6.) },
                        sun * if tall { 0.65 } else { 0.20 },
                        dark,
                    );
                }
                Item::Prop(p) if p.shadow_w > 0. => {
                    ground_shadow(
                        atlas,
                        p.pos - vec2(0., 2.),
                        vec2(p.shadow_w, 7.),
                        sun * 0.35,
                        dark,
                    );
                }
                Item::Animal(a) => {
                    ground_shadow(atlas, a.pos, vec2(a.shadow_w, 5.), sun * 0.18, dark);
                }
                Item::Building(b) => {
                    let foot = baseline(b);
                    let width = if b.kind == BuildingKind::House {
                        55.
                    } else {
                        (f32::from(b.w) * TILE).clamp(31., 86.)
                    };
                    let shadow_scale: f32 = match b.construction {
                        0 => 0.15,
                        1 => 0.45,
                        2 => 0.72,
                        3 => 0.88,
                        _ => 1.0,
                    };
                    ground_shadow(
                        atlas,
                        foot - vec2(0., 5.),
                        vec2(width, 14. * shadow_scale.max(0.45)),
                        sun * shadow_scale,
                        dark,
                    );
                    if b.construction >= 4 && matches!(b.kind, BuildingKind::Well | BuildingKind::Market) {
                        let w = if b.kind == BuildingKind::Well { 35. } else { 76. };
                        ground_shadow(atlas, foot, vec2(w, 8.), Vec2::ZERO, dark);
                    }
                    if b.construction >= 4
                        && b.kind == BuildingKind::House
                        && matches!(
                            ground((foot.x / TILE) as i32, (foot.y / TILE) as i32),
                            Ground::Grass | Ground::Dirt
                        )
                    {
                        let offset = doorstep_offset(b).unwrap_or_default();
                        atlas.sprite(
                            &format!("decor/steps/{winter}"),
                            foot + vec2(offset - 6., -3.),
                            light,
                        );
                    }
                }
                Item::Person(_, pos) => {
                    ground_shadow(atlas, *pos, vec2(12., 6.), sun * 0.24, dark);
                    let q = pos.floor();
                    let contact = Color::new(0.12, 0.10, 0.18, 0.46);
                    draw_rectangle(q.x - 5., q.y - 1., 10., 2., contact);
                    draw_rectangle(q.x - 3., q.y + 1., 6., 1., contact);
                }
                _ => {}
            }
        }
        for (p, strength) in pools {
            let size = vec2(43., 26.);
            atlas.blit(
                atlas.part("ui/lamplight"),
                (p - size / 2.).floor(),
                size,
                Color::new(1., 1., 1., strength),
            );
        }
        for item in &items {
            match item {
                Item::Prop(p) => {
                    let src = atlas.part(&p.key);
                    atlas.blit(
                        src,
                        (p.pos - vec2(src.w / 2., src.h - 2.)).floor(),
                        src.size(),
                        light,
                    );
                }
                Item::Animal(a) => {
                    let src = atlas.part(&a.key);
                    // Hasta hayvan solgun, yeşilimsi görünür.
                    let tint = if a.sick {
                        Color::new(light.r * 0.82, light.g * 0.95, light.b * 0.72, light.a)
                    } else {
                        light
                    };
                    atlas.blit(
                        src,
                        (a.pos - vec2(src.w / 2., src.h - 2.)).floor(),
                        src.size(),
                        tint,
                    );
                    if a.town {
                        // Kasaba boğası: boynunda kırmızı kurdele ve pirinç çan.
                        let neck = (a.pos
                            + vec2(if a.right { src.w * 0.22 } else { -src.w * 0.22 }, -src.h * 0.45))
                        .floor();
                        let lit = |c: Color| Color::new(c.r * light.r, c.g * light.g, c.b * light.b, 1.);
                        draw_rectangle(neck.x - 1., neck.y, 3., 1., lit(Color::new(0.78, 0.20, 0.18, 1.)));
                        draw_rectangle(neck.x - 1., neck.y + 1., 3., 3., lit(Color::new(0.93, 0.74, 0.30, 1.)));
                        draw_rectangle(neck.x - 2., neck.y + 3., 5., 1., lit(Color::new(0.93, 0.74, 0.30, 1.)));
                        draw_rectangle(neck.x, neck.y + 4., 1., 1., lit(Color::new(0.45, 0.30, 0.12, 1.)));
                    }
                }
                Item::Building(b) => {
                    let foot = baseline(b);
                    if b.construction < 4 {
                        let tier = construct_tier(b.w);
                        let key = format!("construct/{tier}/{}/{winter}", b.construction);
                        let src = atlas.part(&key);
                        let xy = (foot - vec2(src.w / 2., src.h - 3.)).floor();
                        atlas.blit(src, xy, src.size(), light);
                        DRAWN_BUILDINGS.with(|d| d.borrow_mut().push((b.id, Rect::new(xy.x, xy.y, src.w, src.h), foot.y)));
                        continue;
                    }
                    let lit = u32::from(b.lit && dark > 0.24);
                    let level_kind = house_level_kind(b);
                    let (kind, variant) = match (level_kind, b.kind) {
                        (Some(kind), _) => (kind, hash(b.id) % HOUSE_LEVEL_VARIANTS),
                        (None, BuildingKind::House | BuildingKind::Shack) => {
                            (building_name(b.kind), hash(b.id) % 4)
                        }
                        (None, _) => (building_name(b.kind), 0),
                    };
                    let key = format!("building/{kind}/{variant}/{winter}/{lit}");
                    let src = atlas.part(&key);
                    let xy = (foot - vec2(src.w / 2., src.h - 3.)).floor();

                    atlas.blit(src, xy, src.size(), light);
                    DRAWN_BUILDINGS.with(|d| d.borrow_mut().push((b.id, Rect::new(xy.x, xy.y, src.w, src.h), foot.y)));
                    if let Some(dx) = doorstep_offset(b) {
                        let step = foot.floor() + vec2(dx, -3.);
                        if season == 0 {
                            let wet = Color::new(0.12, 0.20, 0.29, 0.38);
                            draw_rectangle(step.x - 6., step.y, 12., 2., wet);
                            draw_rectangle(step.x - 3., step.y + 2., 7., 1., wet);
                            draw_rectangle(step.x - 4., step.y, 4., 1., Color::new(light.r * 0.74, light.g, light.b, 0.68));
                        }
                        if dark > 0.0 {
                            let rim = Color::new(0.92, 0.78, 0.57, 0.46 * dark);
                            draw_rectangle(step.x - 5., step.y - 1., 10., 1., rim);
                        }
                    }
                    // Çekirdek fırın dumanını yalnız odunla çalışan ustada yakar.
                    if b.kind == BuildingKind::Bakery && b.smoke {
                        let oven = xy + vec2(12., src.h - 16.);
                        draw_rectangle(oven.x, oven.y, 10., 6., color(0.27, 0.14, 0.18));
                        draw_rectangle(oven.x + 1., oven.y + 3., 8., 2., color(0.96, 0.34, 0.12));
                        draw_rectangle(oven.x + 2., oven.y + 3., 5., 1., color(1., 0.82, 0.36));
                    }
                    if lit != 0 {
                        atlas.sprite(
                            &format!("emissive/{kind}/{variant}/{winter}"),
                            xy,
                            mix(light, WHITE, dark * 0.88),
                        );
                        // Akşam/gece yanan pencerelerden zemine yumuşak sıcak ışık sızması.
                        lamps.push((vec2(xy.x + src.w * 0.5, foot.y + 1.), 28., dark * 0.52));
                    }
                    if b.kind == BuildingKind::Mill {
                        atlas.sprite(
                            &format!("mill/blade/{}", (phase * 4.) as usize % 8),
                            xy + vec2(2., 6.),
                            light,
                        );
                    }
                    if lit != 0
                        && !matches!(
                            b.kind,
                            BuildingKind::Market
                                | BuildingKind::Graveyard
                                | BuildingKind::Quarry
                                | BuildingKind::Dock
                                | BuildingKind::Well
                                | BuildingKind::PasturePen
                        )
                    {
                        let flicker = 0.94 + 0.06 * (phase * 5.2 + b.id as f32).sin();
                        match b.kind {
                            BuildingKind::Smithy | BuildingKind::Bakery => {
                                lamps.push((xy + vec2(src.w * 0.76, 8.), 20., dark * 0.44 * flicker));
                            }
                            _ => {}
                        }
                        if winter == 1 {
                            lamps.push((vec2(xy.x + src.w * 0.5, foot.y + 3.), 34., dark * 0.24));
                        }
                        match b.kind {
                            BuildingKind::House if level_kind.is_some() => {
                                // Işığın merkezini seçili cephenin alt pencerelerine koy.
                                if b.house_level == 1 {
                                    lamps.push((
                                        xy + vec2(src.w / 2. + 8., src.h - 16.),
                                        22.,
                                        dark * 0.55 * flicker,
                                    ));
                                } else {
                                    let inset = if b.house_level == 4 { 16. } else { 13. };
                                    let rise = if matches!(b.house_level, 4 | 6) {
                                        28.
                                    } else {
                                        20.
                                    };
                                    for x in [inset, src.w - inset - 1.] {
                                        lamps.push((
                                            xy + vec2(x, src.h - rise),
                                            28.,
                                            dark * 0.68 * flicker,
                                        ));
                                    }
                                }
                            }
                            BuildingKind::Shack => {
                                // Baraka: tek sönük pencere ışığı
                                lamps.push((
                                    xy + vec2(src.w * 0.5, src.h - 16.),
                                    22.,
                                    dark * 0.55 * flicker,
                                ));
                            }
                            BuildingKind::Guardhouse => {
                                // Bekçi kulübesi kapı meşaleleri
                                lamps.push((xy + vec2(src.w * 0.34, src.h - 22.), 30., dark * 0.92 * flicker));
                                lamps.push((xy + vec2(src.w * 0.68, src.h - 22.), 30., dark * 0.92 * flicker));
                            }
                            BuildingKind::Pottery => {
                                // Çömlek fırını kor parıltısı
                                lamps.push((xy + vec2(src.w * 0.82, src.h - 14.), 36., dark * 0.96 * flicker));
                            }
                            BuildingKind::CaravanPost => {
                                // Kervansaray kemer ve avlu fenerleri
                                lamps.push((xy + vec2(src.w * 0.40, src.h - 18.), 34., dark * 0.88 * flicker));
                                lamps.push((xy + vec2(src.w * 0.60, src.h - 18.), 34., dark * 0.88 * flicker));
                            }
                            _ => {
                                for x in [0.30, 0.70] {
                                    lamps.push((
                                        xy + vec2(src.w * x, src.h - 15.),
                                        35.,
                                        dark * 0.91 * flicker,
                                    ));
                                }
                            }
                        }
                    }
                    if b.smoke && !(level_kind.is_some() && b.house_level == 1) {
                        for i in (0..6).rev() {
                            let t = (phase * 0.38 + i as f32 / 6.).fract();
                            let smoke_x = if b.kind == BuildingKind::Pottery {
                                src.w * 0.82
                            } else {
                                src.w * 0.76
                            };
                            let xy = xy
                                + vec2(smoke_x + t * 13. + (t * 9.).sin() * 2., 10. - t * 35.);
                            let c = Color::new(0.79, 0.79, 0.81, (1. - t) * 0.43);
                            let k = 2. + (t * 5.).floor();
                            draw_rectangle(xy.x.floor(), xy.y.floor(), k, k - 1., c);
                            draw_rectangle(
                                xy.x.floor() - 1.,
                                xy.y.floor() + 1.,
                                k + 2.,
                                (k - 3.).max(1.),
                                c,
                            );
                        }
                    }
                    // Mülkiyet işareti: satılık/kiralık tabela + mîrî bayrağı.
                    // Snapshot BuildingView.tenure_status kullanılır; uzak zoomda
                    // çizilmez (kalabalık yapmasın), kapı eşiği yanına sade işaret.
                    if should_draw_tenure_sign(b.tenure_status, view.zoom) {
                        if let Some(sign) = tenure_sign_key(b.tenure_status) {
                            let side = if hash(b.id ^ 0x5EED) % 2 == 0 { -1. } else { 1. };
                            let sign_src = atlas.part(sign);
                            let door_world =
                                vec2(f32::from(b.door_x) + 0.5, f32::from(b.door_y) + 0.5) * TILE;
                            let sign_xy = (door_world
                                + vec2(side * 10. - sign_src.w / 2., -4.)
                                - vec2(0., sign_src.h - 2.))
                            .floor();
                            atlas.blit(sign_src, sign_xy, sign_src.size(), light);
                        }
                    }
                    // Kurum levhaları: narh pazar kapısında, mera düzeni ağılın önünde.
                    let civic_sign = match b.kind {
                        BuildingKind::Market if !s.town.narh.is_empty() => Some("decor/sign_narh"),
                        BuildingKind::PasturePen if s.town.pasture_rule == 1 => {
                            Some("decor/sign_mera_sinir")
                        }
                        BuildingKind::PasturePen if s.town.pasture_rule == 2 => {
                            Some("decor/sign_mera_resm")
                        }
                        _ => None,
                    };
                    if let Some(key) = civic_sign.filter(|_| b.construction >= 4) {
                        let src = atlas.part(key);
                        // Narh levhası tezgâhların, mera kazığı ağıl çitinin dışında (sol alt köşe).
                        let foot =
                            vec2(f32::from(b.x) * TILE - 8., f32::from(b.y + u16::from(b.h)) * TILE);
                        let xy = (foot - vec2(src.w / 2., src.h)).floor();
                        ground_shadow(atlas, xy + vec2(src.w / 2., src.h), vec2(8., 3.), sun * 0.2, dark);
                        atlas.blit(src, xy, src.size(), light);
                    }
                    // İçerideki kişi rozeti (•N) ve pencere silueti (yakın zoomda).
                    if view.zoom >= 2 {
                        if let Some(&(count, has_sel)) = indoor_counts.get(&b.id) {
                            if count > 0 {
                                if lit != 0 && b.kind != BuildingKind::Market {
                                    let win_col = Color::new(0.24, 0.14, 0.12, 0.56);
                                    draw_rectangle(
                                        (xy.x + src.w * 0.5 - 1.).floor(),
                                        (xy.y + src.h - 15.).floor(),
                                        2.,
                                        3.,
                                        win_col,
                                    );
                                }
                                draw_indoor_badge(
                                    vec2((xy.x + src.w - 3.).floor(), (xy.y + 2.).floor()),
                                    count,
                                    has_sel,
                                );
                            }
                        }
                    }
                }
                Item::Person(p, pos) => {
                    if possessed == Some(p.id) {
                        let q = pos.floor();
                        let pulse = 0.72 + 0.28 * (phase * 4.0).sin();
                        let gold_hi = Color::new(0.98, 0.80, 0.36, pulse);
                        let teal_hi = Color::new(0.36, 0.78, 0.78, 0.90);
                        // Belirgin çift piksel zemin halkası (sahiplenilen oyuncu)
                        draw_rectangle(q.x - 9., q.y - 2., 18., 2., gold_hi);
                        draw_rectangle(q.x - 7., q.y + 1., 14., 2., gold_hi);
                        draw_rectangle(q.x - 10., q.y - 1., 2., 2., teal_hi);
                        draw_rectangle(q.x + 8., q.y - 1., 2., 2., teal_hi);
                    } else if selected == Some(p.id) {
                        let q = pos.floor();
                        let pulse = 0.72 + 0.28 * (phase * 3.5).sin();
                        let ring = Color::new(0.96, 0.78, 0.34, pulse * 0.52);
                        draw_rectangle(q.x - 7., q.y - 1., 14., 2., ring);
                        draw_rectangle(q.x - 5., q.y + 1., 10., 1., ring);
                        for dx in [-7., 5.] {
                            draw_rectangle(q.x + dx, q.y - 1., 3., 1., GOLD);
                            draw_rectangle(q.x + dx, q.y - 3., 1., 3., GOLD);
                        }
                    } else if hovered == Some(p.id) {
                        let q = pos.floor();
                        let pulse = 0.68 + 0.24 * (phase * 4.5).sin();
                        let soft = Color::new(1., 0.92, 0.72, pulse);
                        draw_rectangle(q.x - 6., q.y - 1., 4., 1., soft);
                        draw_rectangle(q.x + 2., q.y - 1., 4., 1., soft);
                        draw_rectangle(q.x - 4., q.y + 1., 8., 1., soft);
                    }
                    if p.activity == Activity::Patrolling && dark > 0.24 {
                        let flicker = 0.92 + 0.08 * (phase * 6. + p.id as f32).sin();
                        lamps.push((*pos + vec2(4., -16.), 24., dark * 0.72 * flicker));
                    }
                    // Kavga edenlerin altında nabız atan kırmızı çatışma halkası
                    if p.activity == Activity::Fighting {
                        let q = pos.floor();
                        let pulse = 0.55 + 0.35 * (phase * 10.0 + p.id as f32).sin().abs();
                        let red = Color::new(0.92, 0.24, 0.20, pulse);
                        draw_rectangle(q.x - 8., q.y - 1., 16., 1., red);
                        draw_rectangle(q.x - 6., q.y + 1., 12., 1., red);
                    } else if p.activity == Activity::Stealing {
                        // Gece gizlice dolaşan hırsız için koyu gizlilik gölgesi
                        let q = pos.floor();
                        let dusk = Color::new(0.08, 0.06, 0.14, 0.45);
                        draw_rectangle(q.x - 7., q.y - 1., 14., 2., dusk);
                    }
                    let draw_pos = if p.activity == Activity::Fighting {
                        let jx = ((phase * 22. + p.id as f32 * 3.1).sin()).round();
                        *pos + vec2(jx, 0.)
                    } else {
                        *pos
                    };
                    let light = if selected == Some(p.id) || possessed == Some(p.id) {
                        mix(light, WHITE, dark * 0.36)
                    } else {
                        light
                    };
                    if let Some(&d) = facing.get(&p.id) {
                        let mut turned = (*p).clone();
                        turned.dir = d;
                        draw_person_ext(atlas, &turned, draw_pos, phase, light, 1., dark);
                    } else {
                        draw_person_ext(atlas, p, draw_pos, phase, light, 1., dark);
                    }
                    if p.activity == Activity::Patrolling && dark > 0.24 {
                        let q = draw_pos.floor();
                        let glow = 0.85 + 0.15 * (phase * 7. + p.id as f32).sin();
                        draw_rectangle(q.x + 3., q.y - 14., 2., 2., Color::new(1.0, 0.88, 0.48, glow));
                        draw_rectangle(q.x + 3., q.y - 13., 1., 1., WHITE);
                    }
                    // Kişi başı üstünde 3×3 durum noktası (yalnız mercek kapalıyken ve yakın zoomda).
                    if lens.is_none() && view.zoom >= 3 {
                        let pip = if p.activity == Activity::Fighting
                            || matches!(p.bubble, Some(Bubble::Angry | Bubble::Thief | Bubble::Eviction))
                        {
                            Some(Color::new(0.94, 0.28, 0.24, 0.96))
                        } else if matches!(p.bubble, Some(Bubble::Sick | Bubble::Medicine)) {
                            Some(Color::new(0.62, 0.88, 0.34, 0.96))
                        } else if matches!(p.bubble, Some(Bubble::Sad | Bubble::BrokenHeart | Bubble::Debt)) {
                            Some(Color::new(0.48, 0.68, 0.94, 0.96))
                        } else if selected == Some(p.id) || hovered == Some(p.id) {
                            Some(Color::new(0.98, 0.82, 0.36, 0.96))
                        } else {
                            None
                        };
                        if let Some(c) = pip {
                            let px = draw_pos.x.floor() - 1.;
                            let py = draw_pos.y.floor() - 25.;
                            draw_rectangle(px - 1., py - 1., 5., 5., Color::new(0.08, 0.06, 0.10, 0.85));
                            draw_rectangle(px, py, 3., 3., c);
                        }
                    }
                }
            }
        }
        if let Some(l) = lens {
            draw_lens(s, positions, l);
        }
        draw_ties(s, positions, selected, ties, phase, dark);
        draw_interaction_arcs(s, positions, [selected, hovered], phase, dark);
        // Şenlik bayrak ve fener dizisi (direklerin üst noktalarını birleştirir)
        if festival_poles.len() >= 3 {
            draw_festival_bunting(&festival_poles, phase, dark);
        }
        for (p, r, strength) in lamps {
            halo(atlas, p, r, strength);
        }
        // Gün batımı / şafak sıcak atmosfer parıltısı
        if twilight > 0.05 {
            draw_rectangle(
                bounds.x,
                bounds.y,
                bounds.w,
                bounds.h,
                Color::new(1., 0.60, 0.26, twilight * 0.10),
            );
        }
        draw_weather(s.weather, bounds, phase);
        draw_season_ambience(season as usize, s.weather, bounds, phase, dark);
        // Oyuncu tıklama yürüme hedefi işareti (parlayan köşebent + elmas)
        if let Some(tile) = walk_goal {
            let gx = f32::from(tile % s.width) * TILE;
            let gy = f32::from(tile / s.width) * TILE;
            let pulse = 0.65 + 0.35 * (phase * 5.0).sin();
            let c1 = Color::new(0.36, 0.82, 0.80, pulse);
            let c2 = Color::new(0.98, 0.82, 0.40, pulse);
            draw_rectangle(gx + 1., gy + 1., 4., 1., c1);
            draw_rectangle(gx + 1., gy + 1., 1., 4., c1);
            draw_rectangle(gx + 11., gy + 1., 4., 1., c1);
            draw_rectangle(gx + 14., gy + 1., 1., 4., c1);
            draw_rectangle(gx + 1., gy + 14., 4., 1., c1);
            draw_rectangle(gx + 1., gy + 11., 1., 4., c1);
            draw_rectangle(gx + 11., gy + 14., 4., 1., c1);
            draw_rectangle(gx + 14., gy + 11., 1., 4., c1);
            let bob = (phase * 4.0).sin().round();
            draw_rectangle(gx + 7., gy + 6. + bob, 2., 4., c2);
            draw_rectangle(gx + 6., gy + 7. + bob, 4., 2., c2);
        }
        for item in &items {
            if let Item::Person(p, pos) = item {
                if let Some(b) = p.bubble {
                    let event = is_event_bubble(b) || is_event_activity(p.activity);
                    let focused = selected == Some(p.id)
                        || hovered == Some(p.id)
                        || possessed == Some(p.id);
                    // Gündelik balonlar (alışveriş, iş, uyku, ibadet) küçük ve soluk;
                    // olay balonları büyük: göz önce dramaya gider.
                    let routine = !event
                        && !focused
                        && matches!(
                            b,
                            Bubble::Coin
                                | Bubble::Zzz
                                | Bubble::Hammer
                                | Bubble::Book
                                | Bubble::Prayer
                                | Bubble::Food
                                | Bubble::Medicine
                                | Bubble::Shield
                                | Bubble::Key
                        );
                    // Gündelik balon her an herkeste değil: kişiye göre kaydırılmış
                    // kısa pencerelerde görünür; kalabalık balon tarlasına dönmez.
                    let shown = !routine || (phase * 0.18 + p.id as f32 * 0.618).fract() <= 0.4;
                    let src = atlas.part(&format!("bubble/{}", b as u8));
                    let (scale, alpha) = if event {
                        (1.35, 1.0)
                    } else if routine {
                        (0.75, 0.78)
                    } else {
                        (1.0, 1.0)
                    };
                    let dst = (src.size() * scale).round();
                    let bob = (phase * 3. + p.id as f32).sin().round();
                    let top_left = (*pos - vec2(dst.x / 2., 21. + dst.y + bob)).floor();
                    if shown {
                        atlas.blit(src, top_left, dst, Color::new(1., 1., 1., alpha));
                    }
                }
                // Sahiplenilen kişinin başı üstünde belirgin pixel-art altın taç + ok
                if possessed == Some(p.id) {
                    let bob = (phase * 4.2).sin().round();
                    let extra_y = if p.bubble.is_some() { 18. } else { 0. };
                    let cx = (pos.x - 4.5).floor();
                    let cy = (pos.y - 34. - extra_y + bob).floor();
                    let outline = Color::from_rgba(68, 40, 26, 255);
                    let gold = Color::from_rgba(248, 202, 86, 255);
                    let hi = Color::from_rgba(255, 240, 178, 255);
                    let gem = Color::from_rgba(93, 206, 204, 255);
                    // Taç gövdesi + koyu kontur
                    draw_rectangle(cx - 1., cy + 5., 11., 2., outline);
                    draw_rectangle(cx, cy + 1., 1., 4., gold);
                    draw_rectangle(cx + 1., cy + 2., 1., 3., gold);
                    draw_rectangle(cx + 2., cy + 3., 1., 2., gold);
                    draw_rectangle(cx + 3., cy + 1., 1., 4., gold);
                    draw_rectangle(cx + 4., cy, 1., 5., hi);
                    draw_rectangle(cx + 5., cy + 1., 1., 4., gold);
                    draw_rectangle(cx + 6., cy + 3., 1., 2., gold);
                    draw_rectangle(cx + 7., cy + 2., 1., 3., gold);
                    draw_rectangle(cx + 8., cy + 1., 1., 4., gold);
                    draw_rectangle(cx + 1., cy + 4., 7., 1., gold);
                    draw_rectangle(cx + 4., cy + 3., 1., 1., gem);
                    // Altında küçük aşağı ok
                    draw_rectangle(cx + 3., cy + 7., 3., 1., hi);
                    draw_rectangle(cx + 4., cy + 8., 1., 1., gold);
                }
            }
        }
        let _ = director;
    }
}

/// Meyhane önündeki sohbet halkalarının ortasına küçük ahşap masa: halka
/// boş bir karo çevresinde ≥3 sohbet edenle kurulmuşsa çizilir (yalnız sunum).
fn draw_patio_tables(s: &Snapshot, positions: &[Vec2], light: Color) {
    let Some(tavern) = s.buildings.iter().find(|b| b.kind == BuildingKind::Tavern) else {
        return;
    };
    let door = (i32::from(tavern.door_x), i32::from(tavern.door_y));
    let mut occ: BTreeMap<(i32, i32), u8> = BTreeMap::new();
    for (p, pos) in s.people.iter().zip(positions) {
        if p.indoors || p.activity != Activity::Socializing {
            continue;
        }
        let t = ((pos.x / TILE).floor() as i32, (pos.y / TILE).floor() as i32);
        if (t.0 - door.0).abs() <= 6 && (t.1 - door.1).abs() <= 6 {
            *occ.entry(t).or_default() += 1;
        }
    }
    const SIDES: [(i32, i32); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];
    let mut seen = std::collections::BTreeSet::new();
    let tint = |r: u8, g: u8, b: u8| {
        Color::new(
            r as f32 / 255. * light.r,
            g as f32 / 255. * light.g,
            b as f32 / 255. * light.b,
            1.,
        )
    };
    for &(x, y) in occ.keys() {
        for (dx, dy) in SIDES {
            let c = (x + dx, y + dy);
            if occ.contains_key(&c) || c == door || !seen.insert(c) {
                continue;
            }
            let around = SIDES
                .iter()
                .filter(|d| occ.contains_key(&(c.0 + d.0, c.1 + d.1)))
                .count();
            if around < 3 {
                continue;
            }
            let o = vec2((c.0 as f32 + 0.5) * TILE, (c.1 as f32 + 0.5) * TILE).floor();
            // Gölge, bacaklar, tabla, kenar, iki maşrapa.
            draw_rectangle(o.x - 6., o.y + 3., 13., 2., Color::new(0.08, 0.05, 0.06, 0.28));
            draw_rectangle(o.x - 5., o.y, 1., 4., tint(84, 52, 36));
            draw_rectangle(o.x + 4., o.y, 1., 4., tint(84, 52, 36));
            draw_rectangle(o.x - 6., o.y - 4., 12., 1., tint(62, 38, 28));
            draw_rectangle(o.x - 6., o.y - 3., 12., 3., tint(150, 98, 60));
            draw_rectangle(o.x - 6., o.y - 1., 12., 1., tint(112, 72, 44));
            draw_rectangle(o.x - 3., o.y - 6., 2., 3., tint(222, 204, 170));
            draw_rectangle(o.x + 2., o.y - 6., 2., 3., tint(196, 150, 84));
        }
    }
}

/// Duran kişinin bakacağı yön: balonunun karşı tarafı ya da çevresindeki
/// sohbet grubunun ortası. Yalnız sunum; çekirdekte yön değişmez.
fn facing_overrides(s: &Snapshot, positions: &[Vec2]) -> BTreeMap<u32, kb_core::Dir> {
    let social = |a: Activity| {
        matches!(
            a,
            Activity::Socializing
                | Activity::Trading
                | Activity::Celebrating
                | Activity::Protesting
                | Activity::Courting
                | Activity::Fighting
                | Activity::Idle
                | Activity::Mourning
                | Activity::Voting
        )
    };
    let index: BTreeMap<u32, usize> =
        s.people.iter().enumerate().map(|(i, p)| (p.id, i)).collect();
    let mut out = BTreeMap::new();
    for (i, p) in s.people.iter().enumerate() {
        if p.indoors || matches!(p.activity, Activity::Walking | Activity::Sleeping) {
            continue;
        }
        let Some(&me) = positions.get(i) else { continue };
        let mut look: Option<Vec2> = None;
        if let Some(&t) = p.bubble_target.and_then(|t| index.get(&t)) {
            if !s.people[t].indoors {
                if let Some(&tp) = positions.get(t) {
                    if tp.distance(me) <= 5. * TILE {
                        look = Some(tp - me);
                    }
                }
            }
        }
        if look.is_none() && social(p.activity) {
            let (mut sum, mut n) = (Vec2::ZERO, 0.);
            for (j, q) in s.people.iter().enumerate() {
                if j == i || q.indoors || !social(q.activity) {
                    continue;
                }
                if let Some(&qp) = positions.get(j) {
                    if qp.distance(me) <= 1.7 * TILE {
                        sum += qp;
                        n += 1.;
                    }
                }
            }
            if n > 0. {
                look = Some(sum / n - me);
            }
        }
        let Some(v) = look.filter(|v| v.length() > 1.5) else { continue };
        let d = if v.x.abs() > v.y.abs() * 1.1 {
            if v.x < 0. {
                kb_core::Dir::Left
            } else {
                kb_core::Dir::Right
            }
        } else if v.y > 0. {
            kb_core::Dir::Down
        } else {
            kb_core::Dir::Up
        };
        if d != p.dir {
            out.insert(p.id, d);
        }
    }
    out
}

/// Etkileşim türünün rengi (kim kime yayı).
fn tie_color(b: Bubble) -> Color {
    match b {
        Bubble::Heart | Bubble::Gift | Bubble::Handshake => Color::from_rgba(126, 214, 142, 255),
        Bubble::Coin | Bubble::Debt => Color::from_rgba(240, 202, 96, 255),
        Bubble::Angry
        | Bubble::Lie
        | Bubble::Thief
        | Bubble::Jealous
        | Bubble::BrokenHeart
        | Bubble::Eviction => Color::from_rgba(234, 98, 82, 255),
        Bubble::Gossip => Color::from_rgba(190, 146, 234, 255),
        _ => Color::from_rgba(236, 226, 200, 255),
    }
}

/// Noktalı piksel yay; isteğe bağlı olarak a→b yönünde kayan parlak nokta.
fn pixel_arc(a: Vec2, b: Vec2, lift: f32, c: Color, alpha: f32, phase: f32, runner: bool) {
    let ctrl = (a + b) * 0.5 - vec2(0., lift);
    let len = a.distance(b) + lift;
    let steps = (len / 3.).clamp(4., 80.) as usize;
    let at = |t: f32| {
        let u = 1. - t;
        a * (u * u) + ctrl * (2. * u * t) + b * (t * t)
    };
    // Koyu alt gölgeli 1 px çizgi: her zeminde okunur.
    let steps = steps * 2;
    for k in 1..steps {
        let q = at(k as f32 / steps as f32).floor();
        draw_rectangle(q.x, q.y + 1., 1., 1., Color::new(0.10, 0.07, 0.10, alpha * 0.55));
    }
    for k in 1..steps {
        let q = at(k as f32 / steps as f32).floor();
        draw_rectangle(q.x, q.y, 1., 1., Color::new(c.r, c.g, c.b, alpha));
    }
    if runner {
        let q = at((phase * 0.9).fract()).floor();
        draw_rectangle(q.x - 1., q.y - 1., 3., 3., Color::new(0.10, 0.07, 0.10, alpha * 0.6));
        draw_rectangle(q.x - 1., q.y - 2., 3., 3., Color::new(1., 0.97, 0.88, (alpha + 0.3).min(1.)));
    }
}

/// Kim kime: balonu karşı tarafa yönelmiş kişiler arasında renkli yay.
fn draw_interaction_arcs(
    s: &Snapshot,
    positions: &[Vec2],
    focus: [Option<u32>; 2],
    phase: f32,
    dark: f32,
) {
    let index: BTreeMap<u32, usize> =
        s.people.iter().enumerate().map(|(i, p)| (p.id, i)).collect();
    let alpha = 0.62 + 0.2 * dark;
    for (i, p) in s.people.iter().enumerate() {
        let (Some(b), Some(t)) = (p.bubble, p.bubble_target) else { continue };
        let Some(&j) = index.get(&t) else { continue };
        let q = &s.people[j];
        if p.indoors || q.indoors {
            continue;
        }
        // Sıradan alışveriş yalnız fare/seçim üstündeyken; duygusal olanlar hep.
        let routine = matches!(b, Bubble::Coin);
        if routine && !focus.iter().flatten().any(|&f| f == p.id || f == q.id) {
            continue;
        }
        // Karşılıklı ve aynı türse yay bir kez çizilir.
        if q.bubble_target == Some(p.id) && q.bubble == Some(b) && q.id < p.id {
            continue;
        }
        let (Some(&a), Some(&bp)) = (positions.get(i), positions.get(j)) else { continue };
        let dist = a.distance(bp);
        if !(4.0..=5. * TILE).contains(&dist) {
            continue;
        }
        let lift = 6. + dist * 0.22;
        pixel_arc(
            a - vec2(0., 20.),
            bp - vec2(0., 20.),
            lift,
            tie_color(b),
            alpha,
            phase + p.id as f32 * 0.13,
            true,
        );
    }
}

/// Seçili kişinin dostları (yeşil) ve küs oldukları (kırmızı); kalınlık yerine
/// opaklık = güvenin büyüklüğü.
/// Harita kipi: hane binalarının zeminini boyar, kişilerin başına renkli nokta koyar.
fn draw_lens(s: &Snapshot, positions: &[Vec2], l: &crate::lens::LensData) {
    for b in &s.buildings {
        let Some(&v) = l.buildings.get(&b.id) else { continue };
        let c = crate::lens::value_color_with(l, v);
        let r = Rect::new(
            f32::from(b.x) * TILE,
            f32::from(b.y) * TILE,
            f32::from(b.w) * TILE,
            f32::from(b.h) * TILE,
        );
        draw_rectangle(r.x, r.y, r.w, r.h, Color::new(c.r, c.g, c.b, 0.30));
        draw_rectangle_lines(r.x, r.y, r.w, r.h, 2., Color::new(c.r, c.g, c.b, 0.95));
    }
    for (i, p) in s.people.iter().enumerate() {
        if p.indoors {
            continue;
        }
        let (Some(&v), Some(&pos)) = (l.people.get(&p.id), positions.get(i)) else { continue };
        let c = crate::lens::value_color_with(l, v);
        let q = pos.floor();
        draw_rectangle(q.x - 2., q.y - 27., 5., 5., Color::new(0.08, 0.06, 0.10, 0.9));
        draw_rectangle(q.x - 1., q.y - 26., 3., 3., c);
    }
}

fn draw_ties(
    s: &Snapshot,
    positions: &[Vec2],
    selected: Option<u32>,
    ties: &[(u32, f32)],
    phase: f32,
    dark: f32,
) {
    let Some(sel) = selected else { return };
    let index: BTreeMap<u32, usize> =
        s.people.iter().enumerate().map(|(i, p)| (p.id, i)).collect();
    let Some(&si) = index.get(&sel) else { return };
    if s.people[si].indoors {
        return;
    }
    let Some(&from) = positions.get(si) else { return };
    for &(id, v) in ties {
        let Some(&j) = index.get(&id) else { continue };
        if s.people[j].indoors {
            continue;
        }
        let Some(&to) = positions.get(j) else { continue };
        let dist = from.distance(to);
        if !(4.0..=40. * TILE).contains(&dist) {
            continue;
        }
        let c = if v >= 0. {
            Color::from_rgba(126, 214, 142, 255)
        } else {
            Color::from_rgba(234, 98, 82, 255)
        };
        let alpha = (0.30 + 0.55 * v.abs()).min(0.9) * (0.85 + 0.15 * dark);
        pixel_arc(
            from - vec2(0., 12.),
            to - vec2(0., 12.),
            4. + dist * 0.12,
            c,
            alpha,
            phase,
            false,
        );
        let m = (to - vec2(0., 27.)).floor();
        let mc = Color::new(c.r, c.g, c.b, alpha);
        draw_rectangle(m.x - 1., m.y, 3., 1., mc);
        draw_rectangle(m.x, m.y - 1., 1., 3., mc);
    }
}

fn draw_festival_bunting(poles: &[Vec2], phase: f32, dark: f32) {
    let flags = [
        Color::from_rgba(237, 139, 106, 255), // rose
        Color::from_rgba(236, 192, 106, 255), // gold
        Color::from_rgba(93, 163, 165, 255),  // pool
        Color::from_rgba(156, 185, 97, 255),  // sprout
        Color::from_rgba(246, 171, 176, 255), // pink
    ];
    let n = poles.len();
    for i in 0..n {
        let a = poles[i] - vec2(0., 26.);
        let b = poles[(i + 1) % n] - vec2(0., 26.);
        let segs = 10;
        let mut prev = a;
        for s in 1..=segs {
            let t = s as f32 / segs as f32;
            let sag = (t * std::f32::consts::PI).sin() * 6.5;
            let sway = (phase * 2.4 + i as f32 + t * 3.).sin() * 0.6;
            let pt = a.lerp(b, t) + vec2(0., sag + sway);
            draw_line(
                prev.x.floor(),
                prev.y.floor(),
                pt.x.floor(),
                pt.y.floor(),
                1.,
                Color::from_rgba(75, 46, 50, 235),
            );
            if s < segs {
                let col = flags[(i * 3 + s) % flags.len()];
                draw_rectangle(pt.x.floor() - 1., pt.y.floor() + 1., 3., 2., col);
                draw_rectangle(pt.x.floor(), pt.y.floor() + 3., 1., 2., col);
                // Her 3. düğümde sıcak fener
                if s % 3 == 0 {
                    let glow = Color::new(0.98, 0.72, 0.30, 0.85 + dark * 0.15);
                    draw_rectangle(pt.x.floor() - 1., pt.y.floor() + 1., 3., 4., glow);
                    draw_rectangle(pt.x.floor(), pt.y.floor() + 2., 1., 2., Color::new(1., 0.94, 0.72, 1.));
                }
            }
            prev = pt;
        }
    }
}

pub fn draw_person(atlas: &Atlas, p: &PersonView, foot: Vec2, time: f32, light: Color, scale: f32) {
    draw_person_ext(atlas, p, foot, time, light, scale, 0.);
}

fn draw_person_ext(
    atlas: &Atlas,
    p: &PersonView,
    foot: Vec2,
    time: f32,
    light: Color,
    scale: f32,
    dark: f32,
) {
    let phase = time + p.id as f32 * 0.12;
    let musician = p.activity == Activity::Celebrating && hash(p.id ^ 0x55AA) % 4 == 0;
    let tool: Option<(u32, u32)> = match p.activity {
        Activity::Farming => Some((0, 4 + (phase * 3.0) as u32 % 2)),
        Activity::Woodcutting => Some((1, 4 + (phase * 3.0) as u32 % 2)),
        Activity::Fishing => Some((2, 4 + (phase * 3.0) as u32 % 2)),
        Activity::Mining => Some((3, 4 + (phase * 3.0) as u32 % 2)),
        Activity::Crafting => Some((4, 4 + (phase * 3.0) as u32 % 2)),
        Activity::Building => Some((5, 4 + (phase * 4.2) as u32 % 2)),
        Activity::Teaching => Some((6, 4 + (phase * 2.2) as u32 % 2)),
        Activity::Learning => Some((7, 6)),
        Activity::Healing => Some((8, 4 + (phase * 2.6) as u32 % 2)),
        Activity::Patrolling => {
            let f = (phase * 7.) as u32 % 4;
            Some((if dark > 0.24 { 10 } else { 9 }, f))
        }
        Activity::Protesting => Some((11, 4 + (phase * 4.5) as u32 % 2)),
        Activity::Herding => Some((12, (phase * 2.2) as u32 % 2)),
        Activity::Celebrating if musician => Some((13, 4 + (phase * 4.0) as u32 % 2)),
        _ => None,
    };
    let frame = match p.activity {
        Activity::Walking | Activity::Playing | Activity::Patrolling => (phase * 9.) as u32 % 4,
        Activity::Herding => {
            if (phase * 0.8) as u32 % 3 == 0 {
                1
            } else {
                (phase * 5.) as u32 % 4
            }
        }
        Activity::Eating | Activity::Learning => 6,
        Activity::Praying => 7,
        Activity::Mourning => 8,
        Activity::Fighting => {
            if (phase * 7.5) as u32 % 2 == 0 {
                9
            } else {
                5
            }
        }
        Activity::Protesting => {
            if (phase * 4.5) as u32 % 2 == 0 {
                9
            } else {
                4
            }
        }
        Activity::Celebrating => {
            if musician {
                4 + (phase * 4.0) as u32 % 2
            } else if (phase * 5.0) as u32 % 2 == 0 {
                9
            } else {
                (phase * 5.0) as u32 % 4
            }
        }
        Activity::Courting => {
            if (phase * 2.0) as u32 % 2 == 0 {
                1
            } else {
                0
            }
        }
        _ if tool.is_some() => 4 + (phase * 3.0) as u32 % 2,
        // Sohbet ve pazarlık: kişiye göre kaydırılmış konuşma pencerelerinde el
        // hareketi (kare 4/5), arada dinlerken hafif nefes; donuk heykel yok.
        Activity::Socializing | Activity::Trading | Activity::Voting => {
            let turn = (time * 0.33 + (hash(p.id ^ 0x7A1C) % 97) as f32 / 97.).fract();
            if turn < 0.32 {
                4 + (phase * 2.6) as u32 % 2
            } else if (phase * 0.7).fract() < 0.18 {
                0
            } else {
                1
            }
        }
        // Boşta duran: birkaç saniyede bir nefes (1 px iniş).
        Activity::Idle => {
            if (phase * 0.45).fract() < 0.14 {
                0
            } else {
                1
            }
        }
        _ => 1,
    };
    let body = if p.age_years < 13. {
        2
    } else {
        usize::from(p.sex == Sex::Male)
    };
    let hair = p.look.hair_style.min(7) * 8
        + if p.age_years >= 62. {
            7
        } else {
            p.look.hair_color.min(7)
        };
    let dir = p.dir as u8;
    let sleeping = p.activity == Activity::Sleeping;
    let hop = if p.activity == Activity::Celebrating && !musician {
        ((phase * 5.0).sin().abs() * 2.0).round() * scale
    } else {
        0.
    };
    let foot = foot - vec2(0., hop);
    let origin = (foot - vec2(8., 24.) * scale).floor();

    // Öğretmen kara tahtası (kişinin sağ yanında)
    if p.activity == Activity::Teaching && scale <= 1.5 {
        let board = atlas.part("prop/chalkboard");
        atlas.blit(board, (origin + vec2(12., 3.) * scale).floor(), board.size() * scale, light);
    }

    for (layer, style) in [
        ("skin", p.look.skin.min(6)),
        ("clothes", p.look.outfit.min(7)),
        ("hair", hair),
    ] {
        let src = atlas.part(&format!("person/{layer}/{dir}/{frame}/{body}/{style}"));
        if sleeping {
            draw_sleep_layer(atlas, src, foot, scale, light);
        } else {
            atlas.blit(src, origin, src.size() * scale, light);
        }
        // Yas tutarken koyu pelerin giysi üzerine biner
        if layer == "clothes" && p.activity == Activity::Mourning && !sleeping {
            let cloak = atlas.part(&format!("person/mourning_cloak/{dir}/{body}"));
            atlas.blit(cloak, origin, cloak.size() * scale, light);
        }
    }
    if let Some((tid, tf)) = tool {
        let src = atlas.part(&format!("tool/{tid}/{tf}"));
        let tint = if tid == 10 { WHITE } else { light };
        atlas.blit(src, origin, src.size() * scale, tint);
    }
    if p.age_years >= 62.
        && tool.is_none()
        && !sleeping
        && !matches!(
            p.activity,
            Activity::Eating
                | Activity::Learning
                | Activity::Praying
                | Activity::Fighting
                | Activity::Celebrating
        )
    {
        let src = atlas.part("person/cane");
        atlas.blit(src, origin, src.size() * scale, light);
    }
    if p.activity == Activity::Eating {
        draw_rectangle(
            origin.x + 10. * scale,
            origin.y + 16. * scale,
            3. * scale,
            2. * scale,
            Color::new(light.r * 0.92, light.g * 0.74, light.b * 0.4, 1.),
        );
    }
    // Kavga toz bulutu + darbe kıvılcımı animasyonu
    if p.activity == Activity::Fighting {
        let df = (phase * 8.0) as usize % 4;
        let dust = atlas.part(&format!("fx/dust/{df}"));
        atlas.blit(
            dust,
            (foot - vec2(9., 11.) * scale).floor(),
            dust.size() * scale,
            Color::new(light.r, light.g, light.b, 0.82),
        );
        if ((phase * 12.0 + p.id as f32 * 1.7) as u32) % 3 == 0 {
            let sx = (foot.x + ((phase * 15. + p.id as f32).cos() * 5.0)).floor();
            let sy = (foot.y - 14. * scale + ((phase * 11.).sin() * 3.0)).floor();
            let spark = Color::new(1.0, 0.86, 0.36, 0.92);
            draw_rectangle(sx, sy, 2. * scale, 1. * scale, spark);
            draw_rectangle(sx + 1. * scale, sy - 1. * scale, 1. * scale, 3. * scale, spark);
        }
    }
    // Flört süzülen kalp parçacığı
    if p.activity == Activity::Courting && scale <= 1.5 {
        let lift = (phase * 1.4).fract();
        let heart = atlas.part("fx/mini_heart");
        let hx = origin.x + 4. + (phase * 3.0).sin() * 2.5;
        let hy = origin.y - 3. - lift * 7.;
        atlas.blit(
            heart,
            vec2(hx, hy).floor(),
            heart.size() * scale,
            Color::new(1., 1., 1., (1. - lift * 0.7).clamp(0.25, 1.)),
        );
    }
    // Kutlama müzisyeni süzülen müzik notası
    if musician && scale <= 1.5 {
        let lift = (phase * 1.8).fract();
        let note = atlas.part(&format!("fx/note/{}", (p.id as usize) % 2));
        let nx = origin.x + 9. + (phase * 4.0).cos() * 2.;
        let ny = origin.y - 2. - lift * 8.;
        atlas.blit(
            note,
            vec2(nx, ny).floor(),
            note.size() * scale,
            Color::new(1., 1., 1., (1. - lift * 0.65).clamp(0.3, 1.)),
        );
    }
}

fn draw_sleep_layer(atlas: &Atlas, src: Rect, foot: Vec2, scale: f32, light: Color) {
    atlas.rotated(src, (foot - vec2(8., 15.) * scale).floor(), scale, light);
}

fn draw_weather(weather: Weather, bounds: Rect, phase: f32) {
    let x0 = bounds.x;
    let y0 = bounds.y;
    let (w, h) = (bounds.w, bounds.h);
    match weather {
        Weather::Rain | Weather::Storm | Weather::Snow => {
            let snow = weather == Weather::Snow;
            let storm = weather == Weather::Storm;
            let rate = if storm {
                125.
            } else if snow {
                20.
            } else {
                77.
            };
            let count = ((w * h / 420.).ceil() as u32).min(if storm { 1400 } else { 900 });
            let c = if snow {
                Color::new(0.91, 0.97, 1., 0.67)
            } else {
                Color::new(0.62, 0.78, 0.89, if storm { 0.37 } else { 0.32 })
            };
            for i in 0..count {
                let sx = hash(i * 73 + 41) as f32 / u32::MAX as f32;
                let sy = hash(i * 19 + 2) as f32 / u32::MAX as f32;
                let x = x0
                    + (sx * w
                        + if snow {
                            (phase * 1.8 + sy * 13.).sin() * 12.
                        } else {
                            -phase * rate * 0.32
                        })
                    .rem_euclid(w);
                let y = y0 + (sy * h + phase * rate * (0.6 + sx * 0.7)).rem_euclid(h);
                if snow {
                    draw_rectangle(x.floor(), y.floor(), 1. + (i % 5 == 0) as u32 as f32, 1., c);
                } else {
                    draw_line(
                        x.floor(),
                        y.floor(),
                        x.floor() + 2.,
                        y.floor() - if storm { 8. } else { 5. },
                        1.,
                        c,
                    );
                }
            }
            if storm && phase.rem_euclid(9.) < 0.14 {
                draw_rectangle(x0, y0, w, h, Color::new(0.77, 0.83, 1., 0.18));
            }
        }
        Weather::Fog => {
            draw_rectangle(x0, y0, w, h, Color::new(0.80, 0.86, 0.84, 0.16));
            for i in 0..11 {
                let yy = (i as f32 * h / 11. + phase * 2.).rem_euclid(h) + y0;
                draw_rectangle(
                    x0,
                    yy.floor(),
                    w,
                    h / 21.,
                    Color::new(0.85, 0.88, 0.83, 0.05),
                );
            }
        }
        _ => {}
    }
}

/// Mevsimsel atmosfer parçacıkları: ilkbaharda çiçek yaprakları, yaz gecelerinde ateşböcekleri,
/// sonbaharda rüzgârla savrulan yapraklar.
fn draw_season_ambience(season: usize, weather: Weather, bounds: Rect, phase: f32, dark: f32) {
    if matches!(weather, Weather::Storm | Weather::Rain | Weather::Snow) {
        return;
    }
    let x0 = bounds.x;
    let y0 = bounds.y;
    let (w, h) = (bounds.w, bounds.h);
    let area_count = ((w * h / 3200.).ceil() as u32).clamp(12, 75);
    match season {
        // İlkbahar: gündüz hafif pembe-krem çiçek yaprakları
        0 if dark < 0.35 => {
            for i in 0..area_count {
                let sx = hash(i * 97 + 13) as f32 / u32::MAX as f32;
                let sy = hash(i * 53 + 7) as f32 / u32::MAX as f32;
                let x = x0 + (sx * w + phase * (7. + sx * 5.) + (phase * 1.4 + sy * 9.).sin() * 6.).rem_euclid(w);
                let y = y0 + (sy * h + phase * (9. + sy * 4.)).rem_euclid(h);
                let c = if i % 3 == 0 {
                    Color::new(1.0, 0.84, 0.88, 0.65)
                } else {
                    Color::new(0.98, 0.95, 0.86, 0.55)
                };
                draw_rectangle(x.floor(), y.floor(), 2., 1., c);
            }
        }
        // Yaz gecesi: sıcak altın ateşböcekleri
        1 if dark > 0.32 => {
            let count = (area_count * 2 / 3).max(10);
            for i in 0..count {
                let sx = hash(i * 131 + 29) as f32 / u32::MAX as f32;
                let sy = hash(i * 67 + 17) as f32 / u32::MAX as f32;
                let blink = (phase * (1.8 + sx * 1.5) + sy * 12.).sin();
                if blink < 0.15 {
                    continue;
                }
                let x = x0 + (sx * w + (phase * 0.9 + sy * 11.).cos() * 9.).rem_euclid(w);
                let y = y0 + (sy * h + (phase * 1.1 + sx * 7.).sin() * 7.).rem_euclid(h);
                let alpha = (blink * 0.85 * dark).clamp(0.0, 0.85);
                draw_rectangle(x.floor() - 1., y.floor() - 1., 3., 3., Color::new(0.98, 0.88, 0.36, alpha * 0.28));
                draw_rectangle(x.floor(), y.floor(), 1., 1., Color::new(1.0, 0.96, 0.62, alpha));
            }
        }
        // Sonbahar: gündüz süzülen kızıl/kehribar yapraklar
        2 if dark < 0.45 => {
            for i in 0..area_count {
                let sx = hash(i * 109 + 31) as f32 / u32::MAX as f32;
                let sy = hash(i * 43 + 19) as f32 / u32::MAX as f32;
                let x = x0 + (sx * w + phase * (10. + sx * 6.) + (phase * 2.1 + sy * 8.).sin() * 8.).rem_euclid(w);
                let y = y0 + (sy * h + phase * (11. + sy * 5.)).rem_euclid(h);
                let c = match i % 3 {
                    0 => Color::new(0.86, 0.42, 0.18, 0.72),
                    1 => Color::new(0.92, 0.64, 0.22, 0.70),
                    _ => Color::new(0.72, 0.28, 0.16, 0.68),
                };
                draw_rectangle(x.floor(), y.floor(), 2., 2., c);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{demo::Demo, SnapshotSource};

    #[test]
    fn crowd_separates_same_tile_independent_of_snapshot_order() {
        let mut s = Demo::new().snapshot(0);
        s.people.truncate(4);
        for p in &mut s.people {
            p.x = 63.5;
            p.y = 45.5;
            p.indoors = false;
            p.activity = Activity::Idle;
        }
        let expected = people_positions(&s, &s, 1.);
        let center = vec2(63.5, 45.5) * TILE;
        for (i, p) in expected.iter().enumerate() {
            assert!(p.distance(center) <= 10.0);
            assert!(expected[..i].iter().all(|q| p.distance(*q) > 1.));
        }
        let mut reversed = s.clone();
        reversed.people.reverse();
        assert_eq!(
            people_positions(&s, &reversed, 0.5),
            expected.into_iter().rev().collect::<Vec<_>>()
        );
    }

    #[test]
    fn shadows_rotate_and_shorten_at_solar_noon() {
        for season in 0..4 {
            let start = SUNRISE[season];
            let end = SUNSET[season];
            let morning = sun_shadow(start + 75., season);
            let noon = sun_shadow((start + end) / 2., season);
            let evening = sun_shadow(end - 75., season);
            assert!(morning.x < 0. && evening.x > 0.);
            assert!(noon.length() < morning.length() && noon.length() < evening.length());
        }
    }

    #[test]
    fn tenure_signs_use_snapshot_status_and_stay_sparse() {
        use kb_core::TenureStatus;
        // Satılık/kiralık tabela, mîrî bayrağı; diğer statülerde işaret yok.
        assert_eq!(tenure_sign_key(TenureStatus::ForSale), Some("decor/sign_sale"));
        assert_eq!(tenure_sign_key(TenureStatus::ForRent), Some("decor/sign_rent"));
        assert_eq!(tenure_sign_key(TenureStatus::Miri), Some("decor/flag_miri"));
        for s in [
            TenureStatus::Private,
            TenureStatus::Rented,
            TenureStatus::Squatter,
            TenureStatus::Common,
            TenureStatus::Public,
        ] {
            assert_eq!(tenure_sign_key(s), None);
        }
        // Uzak zoomda hiçbir işaret yok; mîrî bayrağı yalnız iyice yakınken.
        for zoom in 1..3 {
            assert!(!should_draw_tenure_sign(TenureStatus::ForSale, zoom));
            assert!(!should_draw_tenure_sign(TenureStatus::ForRent, zoom));
            assert!(!should_draw_tenure_sign(TenureStatus::Miri, zoom));
        }
        assert!(should_draw_tenure_sign(TenureStatus::ForSale, 3));
        assert!(should_draw_tenure_sign(TenureStatus::ForRent, 3));
        assert!(!should_draw_tenure_sign(TenureStatus::Miri, 3));
        assert!(should_draw_tenure_sign(TenureStatus::Miri, 4));
    }

    #[test]
    fn eski_ev_esigi() {
        let s = Demo::new().snapshot(0);
        let mut house = s
            .buildings
            .iter()
            .find(|b| b.kind == BuildingKind::House)
            .cloned()
            .expect("demo should have a house");
        house.house_level = 0;
        for id in 0..32 {
            house.id = id;
            assert_eq!(
                doorstep_offset(&house),
                Some([0., 3., 5., -6.][(hash(house.id) % 4) as usize])
            );
        }
        house.house_level = 2;
        assert_eq!(doorstep_offset(&house), Some(0.));
        let mut barn = house.clone();
        barn.kind = BuildingKind::Barn;
        assert_eq!(doorstep_offset(&barn), None);
    }

    #[test]
    fn toprak_stresi_hasat_olgunlugundan_bagimsizdir() {
        // Sağlıklı toprak, nemli ya da kuru, stres üretmez.
        assert_eq!(soil_stress(Ground::Field, 255, 255), 0);
        // Yorgunluk ve kuraklık monotonik olarak stresi artırır.
        let worn = soil_stress(Ground::Field, 80, 255);
        let both = soil_stress(Ground::Field, 80, 40);
        assert!(worn > 0 && both > worn);
        // Yalnız sağlık/nem girdisi var; büyüme çağrıya giremez, olgun tarla cezalanmaz.
        assert_eq!(soil_stress(Ground::Field, 220, 200), soil_stress(Ground::Field, 220, 200));
        // Toprak olmayan zeminler etkilenmez.
        assert_eq!(soil_stress(Ground::Rock, 0, 0), 0);
        assert_eq!(soil_stress(Ground::Water, 0, 0), 0);
        assert_eq!(soil_stress(Ground::Road, 0, 0), 0);
    }

    #[test]
    fn stresli_toprak_paleti_deterministik_ve_kuru_tonda() {
        let light = Color::new(0.9, 0.85, 0.75, 1.0);
        let healthy = soil_tint(light, 0);
        assert!((healthy.r - light.r).abs() < 1e-6 && (healthy.g - light.g).abs() < 1e-6);
        let dry = soil_tint(light, 200);
        let parched = soil_tint(light, 255);
        assert_eq!(parched.r, soil_tint(light, 255).r);
        assert_eq!(parched.g, soil_tint(light, 255).g);
        assert!(parched.g < dry.g && dry.g < light.g, "yeşil kanal kurumalı");
        assert!(parched.b < light.b, "mavi kanal kısılmalı");
        assert!((0.0..=1.0).contains(&parched.r) && (0.0..=1.0).contains(&parched.g));
    }

    #[test]
    fn orman_sagligi_agac_sikligini_azaltir_kutuk_birakir() {
        assert_eq!(forest_stage(200, 255), 2);
        assert_eq!(forest_stage(100, 255), 1);
        assert!(forest_stage(200, 60) < forest_stage(200, 255));
        assert_eq!(forest_tree_chance(255), 46, "sağlıklı orman eski sıklığı korur");
        assert_eq!(forest_tree_chance(0), 0, "tamamen kesilmiş karoda ağaç kalmaz");
        assert!(forest_tree_chance(255) > forest_tree_chance(120));
        let trees = |h: u8| (0..1000u32).filter(|&i| i % 100 < forest_tree_chance(h)).count();
        assert!(trees(255) > trees(80) && trees(80) > trees(0));
        let stumps = |h: u8| (0..1000u32).filter(|&i| forest_stump(h, hash(i) & 0xff)).count();
        assert_eq!(stumps(255), 0, "sağlıklı ormanda kütük olmaz");
        assert!(stumps(60) > stumps(140));
        // Tohum 0..255 iken `% 100 < 50` payı ~%58'dir; kesilmiş alanın üçte ikisinden azı kütük.
        assert!(stumps(0) <= 1000 * 2 / 3, "kütük çizimi sınırlı kalmalı");
    }

    #[test]
    fn iyilesen_sacak_yalniz_kenarda_ve_orta_saglikta() {
        assert!(recovering_margin(Ground::Grass, 150, true));
        assert!(!recovering_margin(Ground::Grass, 150, false), "iç çayır saçak değil");
        assert!(!recovering_margin(Ground::Grass, 250, true), "sağlıklıda saçak yok");
        assert!(!recovering_margin(Ground::Forest, 150, true));
    }

    #[test]
    fn ekoloji_katmani_yoksa_saglikli_sayilir() {
        let mut s = crate::demo::Demo::new().snapshot(0);
        let i = 10usize;
        s.ecology.health = Vec::new();
        s.ecology.moisture = Vec::new();
        assert_eq!(land_health(&s, i), 255);
        assert_eq!(land_moisture(&s, i), 255);
        assert_eq!(soil_stress(Ground::Grass, land_health(&s, i), land_moisture(&s, i)), 0);
        s.ecology.health = vec![90; s.ground.len()];
        s.ecology.moisture = vec![70; s.ground.len()];
        assert_eq!(land_health(&s, i), 90);
        assert_eq!(land_moisture(&s, i), 70);
        assert!(soil_stress(Ground::Grass, land_health(&s, i), land_moisture(&s, i)) > 100);
    }
}

//! Otomatik kamera yönetmeni (`--director`).
//!
//! Yalnız `Snapshot` + kronik + sayaçlardan beslenir:
//! - Görüşte ≥3 dış kişi olan çekimleri seçer (boşluk nöbeti dağılan sahneyi keser).
//! - "Kalabalık" etiketi yalnız görüşte ≥6 dış kişi varken çıkar.
//! - Alt yazı çekime zamanca yakın (≤2 gün) ve konulu seçilir, en çok 12 sn görünür.
//! - Bölge çeşitliliği kuralı: aynı bölgeye arka arkaya en çok 2 çekim; tarlalar,
//!   orman kenarı, nehir/iskele, meyhane önü, tapınak/mezarlık, inşaat şantiyesi,
//!   ağıl/mera, sur kapısı, zanaat, taş ocağı ve mahalle rotasyonu.
//! - Parça 2 olaylarına (kavga, protesto, barışma, flört, festival, cenaze, icat,
//!   çıraklık) yüksek puan verir ve doğrudan olayın yerine gider.
//! - Seçimler `(tohum, tik)` ile tamamen belirlenimcidir.

use std::collections::BTreeMap;

use kb_core::{Activity, Bubble, BuildingKind, Ground, Snapshot};
use macroquad::prelude::*;

use crate::world::{hash, TILE};

/// En az çekim süresi: kayıtta 150 kare (30 fps × 5 sn).
pub const MIN_FRAMES: u64 = 150;
/// Etkileşimli kipte en az çekim süresi (duvar saati).
pub const MIN_SECS: f64 = 6.0;
/// Alt yazı en çok 12 sn görünür (kayıtta 360 kare).
pub const SUB_FRAMES: u64 = 360;
pub const SUB_SECS: f64 = 12.0;
/// Alt yazı adaylığı: bu yaştan eski kronik satırı kullanılmaz (2 gün).
const SUB_MAX_AGE: u64 = 2880;

const RISE: [f32; 4] = [370., 325., 405., 460.];
const SET: [f32; 4] = [1140., 1210., 1080., 990.];

/// Kayıt ölçütüyle gece: video karanlık sayılan aralık.
pub fn is_night(minute: u32, season: u32) -> bool {
    let (rise, set) = (RISE[(season as usize).min(3)], SET[(season as usize).min(3)]);
    let m = minute as f32;
    m < rise - 60. || m > set + 60.
}

/// Kasaba bölgeleri — yönetmen çeşitlilik rotasyonu ve `frames.csv` raporlaması için.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Zone {
    Meydan,
    Tarlalar,
    OrmanKenari,
    NehirIskele,
    MeyhaneOnu,
    TapinakMezarlik,
    InsaatSantiyesi,
    AgilMera,
    SurKapisi,
    ZanaatAtolye,
    TasOcagi,
    MahalleSokak,
}

impl Zone {
    pub fn label(self) -> &'static str {
        match self {
            Self::Meydan => "Meydan",
            Self::Tarlalar => "Tarlalar",
            Self::OrmanKenari => "Orman kenarı",
            Self::NehirIskele => "Nehir ve iskele",
            Self::MeyhaneOnu => "Meyhane önü",
            Self::TapinakMezarlik => "Tapınak ve mezarlık",
            Self::InsaatSantiyesi => "İnşaat şantiyesi",
            Self::AgilMera => "Ağıl ve mera",
            Self::SurKapisi => "Sur kapısı",
            Self::ZanaatAtolye => "Zanaat ve atölyeler",
            Self::TasOcagi => "Taş ocağı",
            Self::MahalleSokak => "Mahalle sokakları",
        }
    }

    pub fn csv_key(self) -> &'static str {
        match self {
            Self::Meydan => "meydan",
            Self::Tarlalar => "tarlalar",
            Self::OrmanKenari => "orman_kenari",
            Self::NehirIskele => "nehir_iskele",
            Self::MeyhaneOnu => "meyhane_onu",
            Self::TapinakMezarlik => "tapinak_mezarlik",
            Self::InsaatSantiyesi => "insaat_santiyesi",
            Self::AgilMera => "agil_mera",
            Self::SurKapisi => "sur_kapisi",
            Self::ZanaatAtolye => "zanaat_atolye",
            Self::TasOcagi => "tas_ocagi",
            Self::MahalleSokak => "mahalle_sokak",
        }
    }
}

/// Dünya koordinatını haritadaki en anlamlı kasaba bölgesine eşler (128×96 ve 160×120 uyumlu).
pub fn classify_zone(s: &Snapshot, pos: Vec2) -> Zone {
    let door = |b: &kb_core::BuildingView| {
        vec2(f32::from(b.door_x) + 0.5, f32::from(b.door_y) + 0.5) * TILE
    };
    let tx = (pos.x / TILE).floor() as i32;
    let ty = (pos.y / TILE).floor() as i32;
    let ground_at = |x: i32, y: i32| -> Option<Ground> {
        if x >= 0 && y >= 0 && x < i32::from(s.width) && y < i32::from(s.height) {
            Some(s.ground[y as usize * s.width as usize + x as usize])
        } else {
            None
        }
    };
    let count_ground = |radius: i32, pred: fn(Ground) -> bool| -> usize {
        let mut n = 0;
        for dy in -radius..=radius {
            for dx in -radius..=radius {
                if ground_at(tx + dx, ty + dy).is_some_and(pred) {
                    n += 1;
                }
            }
        }
        n
    };

    // 1. Etkin inşaat şantiyesi (öncelikli — Parça 3 hazırlığı).
    if s.buildings
        .iter()
        .any(|b| b.construction < 4 && door(b).distance(pos) < 6.5 * TILE)
    {
        return Zone::InsaatSantiyesi;
    }
    // 2. Sur kapısı / bekçi kulübesi.
    if s.buildings
        .iter()
        .any(|b| b.kind == BuildingKind::Guardhouse && door(b).distance(pos) < 7.5 * TILE)
        || count_ground(3, |g| matches!(g, Ground::Gate | Ground::Wall)) >= 2
    {
        return Zone::SurKapisi;
    }
    // 3. Ağıl / mera.
    if s.buildings
        .iter()
        .any(|b| b.kind == BuildingKind::PasturePen && door(b).distance(pos) < 7.5 * TILE)
        || count_ground(2, |g| g == Ground::Pasture) >= 3
    {
        return Zone::AgilMera;
    }
    // 4. Tapınak / mezarlık.
    if s.buildings.iter().any(|b| {
        matches!(b.kind, BuildingKind::Temple | BuildingKind::Graveyard)
            && door(b).distance(pos) < 9. * TILE
    }) {
        return Zone::TapinakMezarlik;
    }
    // 5. Taş ocağı.
    if s.buildings
        .iter()
        .any(|b| b.kind == BuildingKind::Quarry && door(b).distance(pos) < 9. * TILE)
    {
        return Zone::TasOcagi;
    }
    // 6. Nehir ve iskele / köprü.
    if s.buildings
        .iter()
        .any(|b| b.kind == BuildingKind::Dock && door(b).distance(pos) < 8.5 * TILE)
        || count_ground(3, |g| {
            matches!(g, Ground::Water | Ground::ShallowWater | Ground::Bridge)
        }) >= 3
    {
        return Zone::NehirIskele;
    }
    // 7. Tarlalar ve ambar.
    if count_ground(3, |g| g == Ground::Field) >= 3
        || s.buildings
            .iter()
            .any(|b| b.kind == BuildingKind::Barn && door(b).distance(pos) < 7. * TILE)
    {
        return Zone::Tarlalar;
    }
    // 8. Orman kenarı.
    if count_ground(4, |g| g == Ground::Forest) >= 6 {
        return Zone::OrmanKenari;
    }
    // 9. Meyhane önü (meydanla karışmasın diye meyhaneye yakınlık önce kontrol edilir).
    if s.buildings
        .iter()
        .any(|b| b.kind == BuildingKind::Tavern && door(b).distance(pos) < 5.5 * TILE)
    {
        return Zone::MeyhaneOnu;
    }
    // 10. Zanaat ve atölyeler (değirmen, demirci, fırın, marangoz, çömlek, dokuma, okul, şifahane, kervansaray).
    if s.buildings.iter().any(|b| {
        matches!(
            b.kind,
            BuildingKind::Mill
                | BuildingKind::Smithy
                | BuildingKind::Bakery
                | BuildingKind::Carpentry
                | BuildingKind::Pottery
                | BuildingKind::Weaver
                | BuildingKind::School
                | BuildingKind::Infirmary
                | BuildingKind::CaravanPost
        ) && door(b).distance(pos) < 6.5 * TILE
    }) {
        return Zone::ZanaatAtolye;
    }
    // 11. Meydan (pazar, belediye, kuyu, meydan taşı).
    if s.buildings.iter().any(|b| {
        matches!(
            b.kind,
            BuildingKind::Market | BuildingKind::TownHall | BuildingKind::Well
        ) && door(b).distance(pos) < 7.5 * TILE
    }) || count_ground(1, |g| g == Ground::Plaza) >= 3
    {
        return Zone::Meydan;
    }
    Zone::MahalleSokak
}

/// Görüş dikdörtgeni: `View` ile aynı kırpma.
pub fn view_rect(center: Vec2, zoom: f32, canvas: Vec2, s: &Snapshot) -> Rect {
    let span = canvas / zoom;
    let map = vec2(s.width as f32, s.height as f32) * TILE;
    let origin = (center - span / 2.)
        .max(Vec2::ZERO)
        .min((map - span).max(Vec2::ZERO));
    Rect::new(origin.x, origin.y, span.x, span.y)
}

/// Görüşteki dışarıda olan kişi sayısı (`settled_only`: yürüyenleri dışla).
pub fn outdoor_in(s: &Snapshot, positions: &[Vec2], rect: Rect, settled_only: bool) -> usize {
    s.people
        .iter()
        .zip(positions.iter())
        .filter(|(p, q)| {
            !p.indoors
                && rect.contains(**q)
                && (!settled_only || p.activity != Activity::Walking)
        })
        .count()
}

struct Shot {
    from_center: Vec2,
    from_zoom: f32,
    to_center: Vec2,
    to_zoom: f32,
    start_frame: u64,
    start_wall: f64,
    len_frames: u64,
    len_secs: f64,
    subtitle: Option<String>,
    subtitle_until_frame: u64,
    subtitle_until_wall: f64,
    track: Option<u32>,
    zone: Zone,
}

struct Candidate {
    center: Vec2,
    zoom: f32,
    label: String,
    weight: f32,
    track: Option<u32>,
    venue: Option<BuildingKind>,
    zone: Zone,
    is_crowd_cell: bool,
    is_p2_event: bool,
}

pub struct Director {
    seed: u64,
    shot: Option<Shot>,
    frame: u64,
    wall: f64,
    offline: bool,
    shots: u64,
    empty_streak: u32,
    last_zone: Option<Zone>,
    zone_streak: u32,
    zone_visits: BTreeMap<Zone, u32>,
    zone_last_shot: BTreeMap<Zone, u64>,
    /// Güncel hikâyelerin kahramanları ve hikâye başlıkları (hikâye eleğinden).
    heroes: Vec<(u32, String)>,
}

impl Director {
    /// Hikâye kahramanlarını bildirir; yönetmen onları izlemeye öncelik verir.
    pub fn set_heroes(&mut self, heroes: Vec<(u32, String)>) {
        self.heroes = heroes;
    }

    pub fn new(seed: u64) -> Self {
        Self {
            seed,
            shot: None,
            frame: 0,
            wall: 0.,
            offline: false,
            shots: 0,
            empty_streak: 0,
            last_zone: None,
            zone_streak: 0,
            zone_visits: BTreeMap::new(),
            zone_last_shot: BTreeMap::new(),
            heroes: Vec::new(),
        }
    }

    /// Yeni video bölümüne geçerken mevcut çekimi sıfırlar (bölge çeşitlilik hafızasını korur!).
    pub fn start_new_segment(&mut self) {
        self.shot = None;
        self.empty_streak = 0;
    }

    /// Kayıt karesi için çekim numarası (`frames.csv`te `cekim` sütunu).
    pub fn shot_no(&self) -> u64 {
        self.shots
    }

    /// Mevcut çekimin bölgesi (`frames.csv`te `bolge` sütunu).
    pub fn current_zone(&self) -> Zone {
        self.shot
            .as_ref()
            .map(|sh| sh.zone)
            .or(self.last_zone)
            .unwrap_or(Zone::Meydan)
    }

    fn map_center(s: &Snapshot) -> Vec2 {
        vec2(s.width as f32, s.height as f32) * TILE / 2.
    }

    fn door_of(s: &Snapshot, kind: BuildingKind) -> Option<Vec2> {
        s.buildings
            .iter()
            .find(|b| b.kind == kind)
            .map(|b| vec2(f32::from(b.door_x) + 0.5, f32::from(b.door_y) + 0.5) * TILE)
    }

    /// Kronik satırının işaret ettiği mekân, etiket ve öncelik.
    fn venue_of(text: &str) -> Option<(BuildingKind, &'static str, f32, bool)> {
        if text.contains("protesto") || text.contains("Olağanüstü seçim") {
            Some((BuildingKind::Market, "Meydan protestosu", 126., true))
        } else if text.contains("kavga") {
            let kind = if text.contains("meyhane") {
                BuildingKind::Tavern
            } else {
                BuildingKind::Market
            };
            Some((kind, "Kavga", 122., true))
        } else if text.contains("şenliği") {
            Some((BuildingKind::Market, "Kasaba şenliği", 124., true))
        } else if text.contains("buldu") {
            Some((BuildingKind::Smithy, "Yeni icat", 122., true))
        } else if text.contains("barıştı") {
            let kind = if text.contains("tapınak") {
                BuildingKind::Temple
            } else {
                BuildingKind::Market
            };
            Some((kind, "Barışma", 116., true))
        } else if text.contains("çırak") {
            Some((BuildingKind::Smithy, "Çıraklık", 104., true))
        } else if text.contains("dilekçe") {
            Some((BuildingKind::TownHall, "Dilekçe", 98., true))
        } else if text.contains("öldü") || text.contains("cenaze") || text.contains("Yas") {
            Some((BuildingKind::Graveyard, "Cenaze ve yas", 108., true))
        } else if text.contains("evlendi") || text.contains("doğdu") {
            Some((BuildingKind::House, "Düğün / yeni doğan", 92., false))
        } else if text.contains("hırsız") || text.contains("hapis") || text.contains("sürüldü") {
            Some((BuildingKind::TownHall, "Meclis kararı", 96., false))
        } else if text.contains("seçim")
            || text.contains("Seçim")
            || text.contains("Muhtar")
            || text.contains("Meclis")
            || text.contains("zimmet")
        {
            Some((BuildingKind::TownHall, "Belediye", 94., false))
        } else if text.contains("Salgın") || text.contains("hasta") {
            Some((BuildingKind::Well, "Salgın günleri", 88., false))
        } else if text.contains("kota") || text.contains("vergi") || text.contains("ambar") {
            Some((BuildingKind::Market, "Pazar", 82., false))
        } else if text.contains("hanesi") && text.contains("yerleşti") {
            Some((BuildingKind::Market, "Yeni hane", 80., false))
        } else {
            None
        }
    }

    /// Çekime en uygun kronik satırı: zamana yakın (≤2 gün) + konu/mekânla ilgili.
    /// Yoksa alt yazı parçası eklenmez.
    fn pick_subtitle(
        entries: &[(u64, String, Vec<u32>)],
        tick: u64,
        venue: Option<BuildingKind>,
        zone: Zone,
    ) -> Option<String> {
        let mut best: Option<(f32, &str)> = None;
        for (t, text, _) in entries {
            if *t > tick || tick - t > SUB_MAX_AGE {
                continue;
            }
            let recency = 1. - (tick - t) as f32 / SUB_MAX_AGE as f32;
            let mut score = recency;
            if let Some((kind, _, _, p2)) = Self::venue_of(text) {
                if venue == Some(kind) {
                    score += 1.6;
                }
                let zone_match = match (zone, kind) {
                    (Zone::TapinakMezarlik, BuildingKind::Temple | BuildingKind::Graveyard) => true,
                    (Zone::MeyhaneOnu, BuildingKind::Tavern) => true,
                    (Zone::Meydan, BuildingKind::Market | BuildingKind::TownHall) => true,
                    (Zone::ZanaatAtolye, BuildingKind::Smithy | BuildingKind::Mill | BuildingKind::Bakery) => true,
                    _ => false,
                };
                if zone_match {
                    score += 1.0;
                }
                if p2 {
                    score += 0.35;
                }
            }
            if score > best.map(|b| b.0).unwrap_or(f32::MIN) {
                best = Some((score, text));
            }
        }
        best.map(|(_, t)| crate::font::strip_ids(kb_core::story::strip_date(t)))
    }

    /// Dış bölge çekimleri için hedef zoom'u ayarla: 3×'te <3 kişi varsa 2× ile ≥3 kişiyi kadraja al.
    fn fit_zoom(center: Vec2, preferred: f32, wide: f32, canvas: Vec2, s: &Snapshot, positions: &[Vec2]) -> f32 {
        let n_pref = outdoor_in(s, positions, view_rect(center, preferred, canvas, s), false);
        if n_pref >= 3 || preferred <= wide {
            return preferred;
        }
        let n_mid = outdoor_in(s, positions, view_rect(center, 3.0_f32.min(preferred), canvas, s), false);
        if n_mid >= 3 {
            return 3.0_f32.min(preferred);
        }
        let n_wide = outdoor_in(s, positions, view_rect(center, wide, canvas, s), false);
        if n_wide >= 3 {
            return wide;
        }
        preferred
    }

    fn pick(
        &self,
        s: &Snapshot,
        positions: &[Vec2],
        tick: u64,
        entries: &[(u64, String, Vec<u32>)],
        canvas: Vec2,
    ) -> (Vec2, f32, Option<String>, Option<u32>, bool, Zone) {
        let wide = if self.offline { 2. } else { 1. };
        let mut cands: Vec<Candidate> = Vec::new();

        // 1. Etkin Parça 2 olay faaliyetleri (en yüksek öncelik — doğrudan olay yerine git).
        {
            let mut by_act: BTreeMap<u8, (Vec<Vec2>, Option<u32>, &'static str, f32, f32, Option<BuildingKind>)> =
                BTreeMap::new();
            for (p, pos) in s.people.iter().zip(positions.iter()) {
                if p.indoors {
                    continue;
                }
                let info = match p.activity {
                    Activity::Fighting => Some((1, "Kavga", 142., 4., None)),
                    Activity::Protesting => Some((2, "Meydan protestosu", 136., 3., Some(BuildingKind::Market))),
                    Activity::Celebrating => Some((3, "Kasaba şenliği", 132., 3., Some(BuildingKind::Market))),
                    Activity::Courting => Some((4, "Flört", 116., 4., None)),
                    Activity::Mourning => Some((5, "Yas ve cenaze", 114., 3., Some(BuildingKind::Graveyard))),
                    Activity::Teaching | Activity::Learning => Some((6, "Usta ve çırak", 104., 3., None)),
                    Activity::Building => Some((7, "İnşaat şantiyesi", 100., 3., None)),
                    Activity::Herding => Some((8, "Ağıl ve mera", 92., 3., Some(BuildingKind::PasturePen))),
                    Activity::Patrolling => Some((9, "Sur devriyesi", 88., 3., Some(BuildingKind::Guardhouse))),
                    _ => None,
                };
                if let Some((key, label, w, z, venue)) = info {
                    let entry = by_act
                        .entry(key)
                        .or_insert_with(|| (Vec::new(), Some(p.id), label, w, z, venue));
                    entry.0.push(*pos);
                }
            }
            for (pts, first_id, label, w, pref_z, venue) in by_act.into_values() {
                let c = pts.iter().fold(Vec2::ZERO, |a, b| a + *b) / pts.len() as f32;
                let z = Self::fit_zoom(c, pref_z, wide, canvas, s, positions);
                let zone = classify_zone(s, c);
                let track = if pts.len() <= 2 { first_id } else { None };
                cands.push(Candidate {
                    center: c,
                    zoom: z,
                    label: label.to_owned(),
                    weight: w + (pts.len().min(10) as f32) * 2.5,
                    track,
                    venue,
                    zone,
                    is_crowd_cell: false,
                    is_p2_event: true,
                });
            }
        }

        // 2. Balonlu kişiler (Parça 2 balonları yüksek puanlı).
        for (p, pos) in s.people.iter().zip(positions.iter()) {
            if p.indoors {
                continue;
            }
            let Some(b) = p.bubble else { continue };
            let (w, is_p2, label_hint) = match b {
                Bubble::Idea => (128., true, "Yeni icat"),
                Bubble::Protest => (124., true, "Protesto"),
                Bubble::Music => (118., true, "Şenlik"),
                Bubble::Thief => (114., false, "Hırsızlık"),
                Bubble::BrokenHeart => (108., true, "Flört"),
                Bubble::Heart => (100., true, "Flört"),
                Bubble::Jealous => (96., true, "Kıskançlık"),
                Bubble::Angry => (92., true, "Tartışma"),
                Bubble::Lie => (84., false, "Pazar gerilimi"),
                Bubble::Book => (84., true, "Çıraklık"),
                Bubble::Medicine => (80., false, "Şifa"),
                Bubble::Prayer => (78., true, "Tapınak"),
                Bubble::Ballot => (76., false, "Seçim"),
                Bubble::Hammer => (76., false, "İnşaat"),
                Bubble::Shield => (74., false, "Devriye"),
                Bubble::Sick => (68., false, "Salgın"),
                Bubble::Debt => (60., false, "Borç"),
                Bubble::Sad => (58., false, "Yas"),
                Bubble::Handshake => (56., true, "Barışma"),
                Bubble::Coin => (42., false, "Pazar"),
                Bubble::Gift => (48., true, "Hediyeleşme"),
                Bubble::Gossip => (36., false, "Sohbet"),
                Bubble::Food => (14., false, "Yemek"),
                Bubble::Key => (72., true, "Mülkiyet"),
                Bubble::Eviction => (94., true, "Tahliye"),
                Bubble::Zzz => (0., false, ""),
            };
            if w <= 0. {
                continue;
            }
            let z = Self::fit_zoom(*pos, 4., wide, canvas, s, positions);
            let zone = classify_zone(s, *pos);
            let track = hash((tick ^ (p.id as u64 * 0x9E3779B1)) as u32) % 10 < 3;
            cands.push(Candidate {
                center: *pos,
                zoom: z,
                label: format!("{} ({label_hint})", p.name),
                weight: w,
                track: track.then_some(p.id),
                venue: None,
                zone,
                is_crowd_cell: false,
                is_p2_event: is_p2,
            });
        }

        // 3. Bölge rotasyon adayları: her kasaba bölgesindeki dışarıdaki kişileri grupla.
        // Böylece kamera yalnız meydanda takılmaz; tarlalar, orman kenarı, nehir/iskele,
        // meyhane önü, tapınak/mezarlık, inşaat, ağıl/mera, sur kapısı, zanaat ve mahalleler gezilir.
        {
            let mut by_zone: BTreeMap<Zone, Vec<Vec2>> = BTreeMap::new();
            for (p, pos) in s.people.iter().zip(positions.iter()) {
                if p.indoors || p.activity == Activity::Sleeping {
                    continue;
                }
                let z = classify_zone(s, *pos);
                by_zone.entry(z).or_default().push(*pos);
            }
            for (zone, pts) in by_zone {
                if pts.is_empty() {
                    continue;
                }
                let c = pts.iter().fold(Vec2::ZERO, |a, b| a + *b) / pts.len() as f32;
                let pref = if pts.len() >= 4 { 3. } else { wide };
                let z = Self::fit_zoom(c, pref, wide, canvas, s, positions);
                let venue = match zone {
                    Zone::Meydan => Some(BuildingKind::Market),
                    Zone::MeyhaneOnu => Some(BuildingKind::Tavern),
                    Zone::TapinakMezarlik => Some(BuildingKind::Temple),
                    Zone::NehirIskele => Some(BuildingKind::Dock),
                    Zone::TasOcagi => Some(BuildingKind::Quarry),
                    Zone::AgilMera => Some(BuildingKind::PasturePen),
                    Zone::SurKapisi => Some(BuildingKind::Guardhouse),
                    Zone::Tarlalar => Some(BuildingKind::Barn),
                    _ => None,
                };
                // Meydan zaten sık seçildiği için dış bölgelere daha dengeli taban ağırlık ver.
                let base_w = if zone == Zone::Meydan { 44. } else { 56. };
                cands.push(Candidate {
                    center: c,
                    zoom: z,
                    label: zone.label().to_owned(),
                    weight: base_w + (pts.len().min(10) as f32) * 3.0,
                    track: None,
                    venue,
                    zone,
                    is_crowd_cell: false,
                    is_p2_event: false,
                });
            }
        }

        // 4. Yerleşik kalabalık hücreleri (8 karoluk ızgara; yürüyen kortejler kalabalık sayılmaz).
        {
            let mut cells: BTreeMap<(i32, i32), Vec<Vec2>> = BTreeMap::new();
            for (p, pos) in s.people.iter().zip(positions.iter()) {
                if p.indoors || p.activity == Activity::Walking {
                    continue;
                }
                cells
                    .entry(((pos.x / (8. * TILE)) as i32, (pos.y / (8. * TILE)) as i32))
                    .or_default()
                    .push(*pos);
            }
            for pts in cells.values().filter(|v| v.len() >= 4) {
                let c = pts.iter().fold(Vec2::ZERO, |a, b| a + *b) / pts.len() as f32;
                let zone = classify_zone(s, c);
                cands.push(Candidate {
                    center: c,
                    zoom: 3.,
                    label: String::new(),
                    weight: 42. + pts.len() as f32 * 4.5,
                    track: None,
                    venue: None,
                    zone,
                    is_crowd_cell: true,
                    is_p2_event: false,
                });
            }
        }

        // 5. Yakın kronik olayları: önce dışarıdaki aktörlerin konumuna, yoksa olay mekânına git.
        for (etick, text, actors) in entries.iter().rev().take(6) {
            if *etick > tick || tick - *etick > 720 {
                continue;
            }
            let Some((kind, why, w, p2)) = Self::venue_of(text) else {
                continue;
            };
            let actor_pos: Vec<Vec2> = actors
                .iter()
                .filter_map(|aid| {
                    s.people
                        .iter()
                        .zip(positions.iter())
                        .find(|(p, _)| p.id == *aid && !p.indoors)
                        .map(|(_, pos)| *pos)
                })
                .collect();
            let center = if !actor_pos.is_empty() {
                actor_pos.iter().fold(Vec2::ZERO, |a, b| a + *b) / actor_pos.len() as f32
            } else if let Some(door) = Self::door_of(s, kind) {
                door
            } else {
                continue;
            };
            let freshness = 1.0 - (tick - *etick) as f32 / 720.0;
            let z = Self::fit_zoom(center, 3., wide, canvas, s, positions);
            let zone = classify_zone(s, center);
            cands.push(Candidate {
                center,
                zoom: z,
                label: why.to_owned(),
                weight: w * (0.72 + 0.28 * freshness),
                track: actors.first().copied().filter(|aid| {
                    s.people.iter().any(|p| p.id == *aid && !p.indoors)
                }),
                venue: Some(kind),
                zone,
                is_crowd_cell: false,
                is_p2_event: p2,
            });
        }

        // 6. Gün doğumu / batımı ve mevsim geçişi genel çekimi.
        {
            let season = (s.season() as usize).min(3);
            let m = s.minute_of_day() as f32;
            if (m - RISE[season]).abs() < 45. {
                let c = Self::map_center(s);
                cands.push(Candidate {
                    center: c,
                    zoom: wide,
                    label: "Şafak".to_owned(),
                    weight: 60.,
                    track: None,
                    venue: None,
                    zone: classify_zone(s, c),
                    is_crowd_cell: false,
                    is_p2_event: false,
                });
            }
            if (m - SET[season]).abs() < 45. {
                let c = Self::map_center(s);
                cands.push(Candidate {
                    center: c,
                    zoom: wide,
                    label: "Gün batımı".to_owned(),
                    weight: 60.,
                    track: None,
                    venue: None,
                    zone: classify_zone(s, c),
                    is_crowd_cell: false,
                    is_p2_event: false,
                });
            }
            if s.day() % 15 < 2 {
                let names = ["İlkbahar", "Yaz", "Sonbahar", "Kış"];
                let c = Self::map_center(s);
                cands.push(Candidate {
                    center: c,
                    zoom: wide,
                    label: format!("{} geldi", names[season]),
                    weight: 66.,
                    track: None,
                    venue: None,
                    zone: classify_zone(s, c),
                    is_crowd_cell: false,
                    is_p2_event: false,
                });
            }
        }

        // 6b. Hikâye kahramanı: dışarıda ve yürümüyorsa, hikâyesinin başlığıyla izlenir.
        for (rank, (hid, title)) in self.heroes.iter().enumerate().take(4) {
            let Some(k) = s.people.iter().position(|p| p.id == *hid) else { continue };
            let p = &s.people[k];
            if p.indoors || matches!(p.activity, Activity::Walking | Activity::Sleeping) {
                continue;
            }
            let center = positions[k];
            cands.push(Candidate {
                center,
                zoom: Self::fit_zoom(center, 4., wide, canvas, s, positions),
                label: title.clone(),
                weight: 74. - rank as f32 * 6.,
                track: Some(*hid),
                venue: None,
                zone: classify_zone(s, center),
                is_crowd_cell: false,
                is_p2_event: false,
            });
        }
        // Kahramanı izleyen her aday biraz öne çıkar.
        for c in &mut cands {
            if c.track.is_some_and(|t| self.heroes.iter().any(|h| h.0 == t)) {
                c.weight *= 1.2;
            }
        }

        // 7. Yedek: kasaba merkezi.
        let fallback_c = Self::map_center(s);
        cands.push(Candidate {
            center: fallback_c,
            zoom: 2.,
            label: "Kasaba günü".to_owned(),
            weight: 5.,
            track: None,
            venue: None,
            zone: classify_zone(s, fallback_c),
            is_crowd_cell: false,
            is_p2_event: false,
        });

        // Görüşteki dış kişi sayılarını ölç (yalnız ≥3 kişili adaylar geçerli; gece yedek).
        let night = is_night(s.minute_of_day(), s.season());
        let ns: Vec<usize> = cands
            .iter()
            .map(|c| outdoor_in(s, positions, view_rect(c.center, c.zoom, canvas, s), false))
            .collect();
        let any_viable = ns.iter().any(|&n| n >= 3);

        // Aynı bölgeye arka arkaya en çok 2 çekim kuralı: başka geçerli bölge varsa yasakla!
        let banned_zone = if self.zone_streak >= 2 {
            self.last_zone
        } else {
            None
        };
        let has_alt_viable = banned_zone.is_some_and(|bz| {
            cands
                .iter()
                .enumerate()
                .any(|(i, c)| c.zone != bz && (!any_viable || ns[i] >= 3))
        });

        let salt = hash((tick ^ self.seed.wrapping_mul(0x9E3779B1)) as u32);
        let mut best = cands.len() - 1;
        let mut best_n = ns[best];
        let mut best_key = f32::MIN;
        for (i, c) in cands.iter().enumerate() {
            if any_viable && ns[i] < 3 {
                continue;
            }
            if has_alt_viable && banned_zone == Some(c.zone) {
                continue;
            }
            let n = ns[i];
            let mut w = c.weight;
            if n < 3 {
                w *= 0.12;
            }
            if night && n < 2 {
                w *= 0.2;
            }
            // Bölge çeşitliliği puanlaması: hiç gezilmemiş bölgelere güçlü bonus,
            // art arda aynı bölgeye güçlü ceza.
            let visits = self.zone_visits.get(&c.zone).copied().unwrap_or(0);
            if visits == 0 {
                w += 38.;
            } else {
                let last_seen = self.zone_last_shot.get(&c.zone).copied().unwrap_or(0);
                let gap = self.shots.saturating_sub(last_seen);
                if gap >= 4 {
                    w += 18.;
                }
                if visits >= 2 && !c.is_p2_event {
                    w -= (visits.saturating_sub(1).min(5) as f32) * 9.;
                }
            }
            if self.last_zone == Some(c.zone) {
                // Arka arkaya 2. çekim için ancak çok önemli bir olay varsa seçilsin.
                w *= if c.is_p2_event { 0.72 } else { 0.45 };
            }
            let jitter = (hash(salt.wrapping_add(i as u32 * 7919)) % 100) as f32 / 100.;
            let key = w + jitter * 4.;
            if key > best_key {
                best_key = key;
                best = i;
                best_n = n;
            }
        }
        let c = &cands[best];
        let place = if c.is_crowd_cell {
            // "Kalabalık" etiketi yalnız görüşte gerçekten ≥6 dış kişi varken.
            if best_n >= 6 {
                format!("Kalabalık ({} kişi)", best_n)
            } else {
                c.zone.label().to_owned()
            }
        } else if c.label.is_empty() {
            c.zone.label().to_owned()
        } else {
            c.label.clone()
        };
        let subtitle = Self::pick_subtitle(entries, tick, c.venue, c.zone).map(|sub| {
            if sub.is_empty() {
                place.clone()
            } else {
                format!("{place} — {sub}")
            }
        });
        (
            c.center,
            c.zoom,
            subtitle.or(Some(place)),
            c.track,
            best_n < 3,
            c.zone,
        )
    }

    /// Her karede (kayıtta her PNG karesinde) çağır.
    /// Dönüş: `(merkez, zoom, alt yazı, takip kişi id, kısa süre ad etiketleri)`.
    #[allow(clippy::too_many_arguments)]
    pub fn update(
        &mut self,
        s: &Snapshot,
        positions: &[Vec2],
        tick: u64,
        offline: bool,
        dt_wall: f32,
        center: Vec2,
        zoom: u32,
        entries: &[(u64, String, Vec<u32>)],
        canvas: Vec2,
    ) -> (Vec2, u32, Option<String>, Option<u32>, bool) {
        self.frame += 1;
        self.wall += dt_wall as f64;
        self.offline = offline;
        let expired = match &self.shot {
            None => true,
            Some(sh) => {
                if offline {
                    self.frame - sh.start_frame >= sh.len_frames
                } else {
                    self.wall - sh.start_wall >= sh.len_secs
                }
            }
        };
        if expired {
            let (to_center, to_zoom, subtitle, track, empty, zone) =
                self.pick(s, positions, tick, entries, canvas);
            // Boş seçim (gece): kısa tut (45-60 kare), şafakta yeni sahneye geç.
            // Dolu çekim 5-8 sn (150-240 kare) → 60 sn videoda ~9-11 çekim ve ≥6 bölge!
            let len_frames = if empty {
                50
            } else {
                MIN_FRAMES + (hash((tick ^ self.seed) as u32) % 90) as u64
            };
            self.shots += 1;
            self.empty_streak = 0;
            if self.last_zone == Some(zone) {
                self.zone_streak += 1;
            } else {
                self.last_zone = Some(zone);
                self.zone_streak = 1;
            }
            *self.zone_visits.entry(zone).or_insert(0) += 1;
            self.zone_last_shot.insert(zone, self.shots);
            let (until_frame, until_wall) = if offline {
                (self.frame + SUB_FRAMES, 0.)
            } else {
                (0, self.wall + SUB_SECS)
            };
            self.shot = Some(Shot {
                from_center: center,
                from_zoom: zoom as f32,
                to_center,
                to_zoom,
                start_frame: self.frame,
                start_wall: self.wall,
                len_frames,
                len_secs: MIN_SECS,
                subtitle,
                subtitle_until_frame: until_frame,
                subtitle_until_wall: until_wall,
                track,
                zone,
            });
        }
        let sh = self.shot.as_ref().unwrap();
        let ease_span = if offline { 24. } else { 1.5 };
        let raw = if offline {
            (self.frame - sh.start_frame) as f32 / ease_span
        } else {
            ((self.wall - sh.start_wall) as f32) / ease_span
        }
        .clamp(0., 1.);
        let e = raw * raw * raw * (raw * (raw * 6. - 15.) + 10.);
        let mut dest = sh.to_center;
        if let Some(id) = sh.track {
            if let Some(i) = s.people.iter().position(|p| p.id == id && !p.indoors) {
                dest = positions[i];
            }
        }
        let c = sh.from_center.lerp(dest, e);
        let z = sh.from_zoom + (sh.to_zoom - sh.from_zoom) * e;
        let labels = if offline {
            self.frame - sh.start_frame < 90
        } else {
            self.wall - sh.start_wall < 3.0
        };
        let lo = if offline { 2. } else { 1. };
        let live_sub = if offline {
            self.frame < sh.subtitle_until_frame
        } else {
            self.wall < sh.subtitle_until_wall
        };
        let subtitle = live_sub.then(|| sh.subtitle.clone()).flatten();
        let out_zoom = z.round().clamp(lo, 4.) as u32;
        let out = (c, out_zoom, subtitle, sh.track, labels);

        // Boşluk nöbeti: görüş 45 kare üst üste <2 kişi ise çekimi erken bitir.
        let n = outdoor_in(s, positions, view_rect(c, out_zoom as f32, canvas, s), false);
        if n < 2 {
            self.empty_streak += 1;
        } else {
            self.empty_streak = 0;
        }
        if self.empty_streak >= 45 {
            self.empty_streak = 0;
            if let Some(sh) = self.shot.as_mut() {
                sh.len_frames = self.frame - sh.start_frame;
                sh.len_secs = self.wall - sh.start_wall;
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{demo::Demo, SnapshotSource};

    fn map_center(s: &Snapshot) -> Vec2 {
        vec2(s.width as f32, s.height as f32) * TILE / 2.
    }

    #[test]
    fn director_picks_are_deterministic() {
        let demo = Demo::new();
        let snap = demo.snapshot(20 * 1440 + 720);
        let pos = vec![vec2(0., 0.); snap.people.len()];
        let canvas = vec2(1260., 780.);
        let mut a = Director::new(7);
        let mut b = Director::new(7);
        let ra = a.update(
            &snap,
            &pos,
            snap.tick,
            true,
            1. / 30.,
            map_center(&snap),
            3,
            &[],
            canvas,
        );
        let rb = b.update(
            &snap,
            &pos,
            snap.tick,
            true,
            1. / 30.,
            map_center(&snap),
            3,
            &[],
            canvas,
        );
        assert_eq!((ra.0, ra.1, ra.2), (rb.0, rb.1, rb.2));
    }

    #[test]
    fn kalabalik_etiketi_goruste_alti_kisi_ister() {
        let demo = Demo::new();
        let snap = demo.snapshot(20 * 1440 + 720);
        let canvas = vec2(1260., 780.);
        let mut s = snap.clone();
        for p in &mut s.people {
            p.x = 63.5;
            p.y = 45.5;
            p.indoors = false;
            p.activity = Activity::Idle;
            p.bubble = None;
        }
        s.people.truncate(4);
        let pos = vec![vec2(63.5, 45.5) * TILE; 4];
        let d = Director::new(7);
        let (_, _, sub, _, _, _) = d.pick(&s, &pos, s.tick, &[], canvas);
        let sub = sub.unwrap();
        assert!(!sub.contains("Kalabalık"), "{sub}");
    }

    #[test]
    fn altyazi_yakinsa_ve_konuluysa() {
        let demo = Demo::new();
        let snap = demo.snapshot(20 * 1440 + 720);
        let canvas = vec2(1260., 780.);
        let pos = vec![vec2(0., 0.); snap.people.len()];
        let d = Director::new(7);
        let entries = vec![(snap.tick + 10, "Gelecek düğün evlendi.".to_owned(), vec![])];
        let (_, _, sub, _, _, _) = d.pick(&snap, &pos, snap.tick, &entries, canvas);
        assert!(sub.is_some());
        assert!(!sub.unwrap().contains("Gelecek"));
        let old = vec![(
            snap.tick.saturating_sub(5000),
            "Çok eski evlendi.".to_owned(),
            vec![],
        )];
        let (_, _, sub, _, _, _) = d.pick(&snap, &pos, snap.tick, &old, canvas);
        assert!(sub.is_some_and(|s| !s.contains("eski")));
    }

    #[test]
    fn ayni_bolgeye_arka_arkaya_en_cok_iki_cekim() {
        let demo = Demo::new();
        let snap = demo.snapshot(20 * 1440 + 600);
        let pos: Vec<Vec2> = snap
            .people
            .iter()
            .map(|p| vec2(p.x, p.y) * TILE)
            .collect();
        let canvas = vec2(1260., 780.);
        let mut d = Director::new(1);
        // İlk iki çekimi zorla Meydan'a sabitleyelim.
        d.last_zone = Some(Zone::Meydan);
        d.zone_streak = 2;
        d.zone_visits.insert(Zone::Meydan, 2);
        let (_, _, _, _, _, picked_zone) = d.pick(&snap, &pos, snap.tick, &[], canvas);
        assert_ne!(
            picked_zone,
            Zone::Meydan,
            "Başka geçerli bölgeler varken aynı bölgeye 3. kez gidilmemeli"
        );
    }

    #[test]
    fn p2_olay_kavga_yuksek_puan_alir() {
        let demo = Demo::new();
        let mut snap = demo.snapshot(20 * 1440 + 600);
        let mut pos: Vec<Vec2> = snap
            .people
            .iter()
            .map(|p| vec2(p.x, p.y) * TILE)
            .collect();
        // 3 kişiyi tarlaya koyup 2'sini kavga ettir.
        let fight_pos = vec2(36., 65.) * TILE;
        for i in 0..3 {
            snap.people[i].indoors = false;
            snap.people[i].x = 36. + i as f32 * 0.4;
            snap.people[i].y = 65.;
            snap.people[i].activity = if i < 2 { Activity::Fighting } else { Activity::Idle };
            pos[i] = vec2(snap.people[i].x, snap.people[i].y) * TILE;
        }
        let canvas = vec2(1260., 780.);
        let d = Director::new(1);
        let (center, _, sub, _, _, _) = d.pick(&snap, &pos, snap.tick, &[], canvas);
        assert!(center.distance(fight_pos) < 4. * TILE, "Kavga yerine gitmeli: {center:?}");
        assert!(sub.unwrap_or_default().contains("Kavga"));
    }
}

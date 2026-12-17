//! Kasaba şablonu (160×120): merkez başlangıç kasabası, dış çeper mera/orman/çimen,
//! organik parsel seçimi (`find_plot`), A* yol bağlantısı ve `nav_version` yönetimi.
use crate::{path::astar, rng::Rng, BuildingKind as B, BuildingView, Ground as G};
use serde::{Deserialize, Serialize};

pub type Tile = u16;
pub const WIDTH: u16 = 160;
pub const HEIGHT: u16 = 120;
pub const INITIAL_HOMES: usize = 22;
/// İlk kurucu ev sayısı (geriye uyumlu sabit adı; çalışma zamanında `Sim::home_count()` kullanılır).
pub const HOMES: usize = INITIAL_HOMES;

/// Merkezdeki başlangıç kasabasını 160×120 tuvalin ortasına oturtan kaydırma.
const OX: u16 = 16;
const OY: u16 = 12;

#[derive(Serialize, Deserialize)]
pub struct TownMap {
    pub width: u16,
    pub height: u16,
    pub ground: Vec<G>,
    pub growth: Vec<u8>,
    pub buildings: Vec<BuildingView>,
    blocked: Vec<bool>,
    pub(crate) fields: Vec<Vec<Tile>>,
    pub(crate) forest: Vec<Tile>,
    pub(crate) lake: Vec<Tile>,
    pub(crate) forest_gate: Tile,
    /// Her yapı, yol veya sur değişikliğinde artar; `Paths` önbelleğini geçersiz kılar.
    #[serde(default)]
    pub(crate) nav_version: u64,
    /// Önbelleklenmiş mekânsal yayılım havuzları (nav_version ile uyumlu).
    #[serde(default)]
    pub(crate) shore_tiles: Vec<Tile>,
    #[serde(default)]
    pub(crate) rock_tiles: Vec<Tile>,
    #[serde(default)]
    pub(crate) plaza_tiles: Vec<Tile>,
    #[serde(default)]
    pub(crate) forest_near: Vec<Tile>,
    #[serde(default)]
    pub(crate) pasture_tiles: Vec<Tile>,
}

impl TownMap {
    pub(crate) fn blank() -> Self {
        let size = usize::from(WIDTH) * usize::from(HEIGHT);
        Self {
            width: WIDTH,
            height: HEIGHT,
            ground: vec![G::Grass; size],
            growth: vec![0; size],
            buildings: vec![],
            blocked: vec![false; size],
            fields: vec![],
            forest: vec![],
            lake: vec![],
            forest_gate: 0,
            nav_version: 0,
            shore_tiles: vec![],
            rock_tiles: vec![],
            plaza_tiles: vec![],
            forest_near: vec![],
            pasture_tiles: vec![],
        }
    }
    pub fn tile(&self, x: u16, y: u16) -> Tile {
        y * self.width + x
    }
    pub fn xy(&self, t: Tile) -> (u16, u16) {
        (t % self.width, t / self.width)
    }
    pub fn manhattan(&self, a: Tile, b: Tile) -> u32 {
        let ((ax, ay), (bx, by)) = (self.xy(a), self.xy(b));
        u32::from(ax.abs_diff(bx)) + u32::from(ay.abs_diff(by))
    }
    pub fn neighbors(&self, t: Tile) -> [Option<Tile>; 4] {
        let (x, y) = self.xy(t);
        [
            (y > 0).then(|| t - self.width),
            (x > 0).then(|| t - 1),
            (x + 1 < self.width).then(|| t + 1),
            (y + 1 < self.height).then(|| t + self.width),
        ]
    }
    pub fn walkable(&self, t: Tile) -> bool {
        let i = t as usize;
        self.ground
            .get(i)
            .is_some_and(|g| !self.blocked[i] && !matches!(g, G::Water | G::ShallowWater | G::Wall))
    }
    fn paint(&mut self, x: u16, y: u16, g: G) {
        let t = self.tile(x, y);
        self.ground[t as usize] = g;
    }
    fn road(&mut self, t: Tile) {
        if self.walkable(t)
            && matches!(
                self.ground.get(t as usize),
                Some(G::Grass | G::Dirt | G::Sand | G::Rock | G::Pasture)
            )
        {
            self.ground[t as usize] = G::Road;
        }
    }
    fn building(&mut self, kind: B, x: u16, y: u16, w: u8, h: u8) -> usize {
        self.building_with_stage(kind, x, y, w, h, 4, None)
    }
    fn building_with_stage(
        &mut self,
        kind: B,
        x: u16,
        y: u16,
        w: u8,
        h: u8,
        construction: u8,
        owner_household: Option<u32>,
    ) -> usize {
        let (door_x, door_y) = (x + u16::from(w) / 2, y + u16::from(h) - 1);
        for yy in y..y + u16::from(h) {
            for xx in x..x + u16::from(w) {
                let i = self.tile(xx, yy) as usize;
                self.blocked[i] = (xx, yy) != (door_x, door_y);
                self.ground[i] = if self.blocked[i] { G::Floor } else { G::Road };
            }
        }
        let id = self.buildings.len();
        self.buildings.push(BuildingView {
            id: id as u32,
            kind,
            x,
            y,
            w,
            h,
            door_x,
            door_y,
            lit: false,
            smoke: false,
            owner_household,
            construction,
            plot_id: None,
            tenure_status: crate::TenureStatus::Miri,
            house_level: 0,
        });
        id
    }
    pub fn door(&self, building: usize) -> Tile {
        let b = &self.buildings[building];
        self.tile(b.door_x, b.door_y)
    }
    pub fn building_index(&self, kind: B) -> Option<usize> {
        self.buildings.iter().position(|b| b.kind == kind)
    }
    /// Tamamlanmış (`construction >= 4`) yapılardan `from` karosuna en yakın olanın kapısı.
    pub fn nearest_completed_door(&self, from: Tile, kind: B) -> Option<Tile> {
        self.buildings
            .iter()
            .enumerate()
            .filter(|(_, b)| b.kind == kind && b.construction >= 4)
            .min_by_key(|(idx, b)| (self.manhattan(from, self.door(*idx)), b.id))
            .map(|(idx, _)| self.door(idx))
    }

    /// Önbelleklenmiş kıyı, kaya, meydan ve kapıya yakın orman havuzlarını yeniler.
    pub(crate) fn rebuild_spot_caches(&mut self) {
        let n = usize::from(self.width) * usize::from(self.height);
        self.shore_tiles.clear();
        self.rock_tiles.clear();
        self.plaza_tiles.clear();
        self.pasture_tiles.clear();
        for i in 0..n {
            let t = i as Tile;
            if !self.walkable(t) {
                continue;
            }
            match self.ground[i] {
                G::Rock => self.rock_tiles.push(t),
                G::Plaza => self.plaza_tiles.push(t),
                G::Pasture => self.pasture_tiles.push(t),
                _ => {}
            }
            let wet = self
                .neighbors(t)
                .into_iter()
                .flatten()
                .any(|m| matches!(self.ground[m as usize], G::Water | G::ShallowWater));
            if wet {
                self.shore_tiles.push(t);
            }
        }
        // Kıyı karolarını iskeleye yakınlıktan uzağa sırala (balıkçılar iskele ve göl/nehir kıyısına yayılır).
        if let Some(dock) = self.building_index(B::Dock).map(|i| self.door(i)) {
            let (dx, dy) = self.xy(dock);
            let w = self.width;
            self.shore_tiles.sort_by_key(|&t| {
                let (x, y) = (t % w, t / w);
                (u32::from(x.abs_diff(dx)) + u32::from(y.abs_diff(dy)), t)
            });
        }
        // Orman karolarını orman kapısına yakınlıktan uzağa sırala (ilk 220 karo yoğun çalışma bölgesi).
        let fg = self.forest_gate;
        let mut f: Vec<Tile> = self
            .forest
            .iter()
            .copied()
            .filter(|&t| self.walkable(t) && self.ground[t as usize] == G::Forest)
            .collect();
        f.sort_by_key(|&t| (self.manhattan(t, fg), t));
        f.truncate(260);
        self.forest_near = f;
    }

    /// Karo koordinatına göre okunur bölge etiketi (kronik anlatımı için).
    pub fn region_label(&self, x: u16, y: u16) -> &'static str {
        let Some(market_idx) = self.building_index(B::Market) else {
            return "kasaba çeperinde";
        };
        let (mx, my) = self.xy(self.door(market_idx));
        let dx = x as i32 - mx as i32;
        let dy = y as i32 - my as i32;
        let dist = dx.abs() + dy.abs();
        if dist <= 18 {
            return "meydan yakınında";
        }
        if dx < -22 && dy.abs() <= 22 {
            "batı çeperinde"
        } else if dx > 22 && dy.abs() <= 22 {
            "doğu yakasında"
        } else if dy < -18 && dx < -10 {
            "kuzeybatı mahallesinde"
        } else if dy < -18 && dx > 10 {
            "kuzeydoğu yakasında"
        } else if dy < -18 {
            "kuzey çeperinde"
        } else if dy > 18 && dx < -10 {
            "güneybatı çeperinde"
        } else if dy > 18 && dx > 10 {
            "güney yakasında"
        } else if dy > 18 {
            "güney çeperinde"
        } else if dx < 0 {
            "batı mahallesinde"
        } else {
            "doğu mahallesinde"
        }
    }

    /// Belirlenimci parsel seçici: `(w+2) × (h+2)` temiz tampon, en yakın yola erişim ve
    /// yapı türüne uygun konum puanıyla en iyi sol-üst `(x, y)` koordinatını döndürür.
    pub fn find_plot(&self, w: u8, h: u8, kind: B, anchor: Option<Tile>) -> Option<(u16, u16)> {
        let wu = u16::from(w);
        let hu = u16::from(h);
        if self.width < wu + 10 || self.height < hu + 10 {
            return None;
        }
        let hub = self
            .building_index(B::Market)
            .map(|i| self.door(i))
            .unwrap_or_else(|| self.tile(self.width / 2, self.height / 2));
        let anchor_tile = anchor.unwrap_or(hub);

        // Mevcut yol/meydan karolarını bir kez topla (örnekleyerek hızlı mesafe hesabı).
        let mut road_samples: Vec<(u16, u16)> = Vec::new();
        for y in (2..self.height - 2).step_by(2) {
            for x in (2..self.width - 2).step_by(2) {
                let g = self.ground[self.tile(x, y) as usize];
                if matches!(g, G::Road | G::Plaza | G::Gate) {
                    road_samples.push((x, y));
                }
            }
        }
        if road_samples.is_empty() {
            road_samples.push(self.xy(hub));
        }

        let is_civic = matches!(
            kind,
            B::School
                | B::Infirmary
                | B::Guardhouse
                | B::Well
                | B::Bakery
                | B::Carpentry
                | B::Weaver
                | B::Pottery
                | B::CaravanPost
        );
        let is_pasture_pen = kind == B::PasturePen;
        let (hx, hy) = self.xy(hub);
        let (ax, ay) = self.xy(anchor_tile);

        let mut best: Option<(i32, u16, u16)> = None;
        for y in 6..self.height - hu - 6 {
            for x in 6..self.width - wu - 6 {
                let (dx, dy) = (x + wu / 2, y + hu - 1);
                // Ön kapının bir adım güneyi de yürünebilir/boş olsun.
                let front_y = dy + 1;
                if front_y + 1 >= self.height {
                    continue;
                }
                // (w+2) x (h+2) tampon kontrolü: mevcut yapı, yol, su, tarla, kaya, sur, orman çekirdeği yok.
                let mut ok = true;
                let mut pasture_hits = 0i32;
                'check: for yy in y.saturating_sub(1)..=y + hu {
                    for xx in x.saturating_sub(1)..=x + wu {
                        let t = self.tile(xx, yy) as usize;
                        if self.blocked[t] {
                            ok = false;
                            break 'check;
                        }
                        match self.ground[t] {
                            G::Grass | G::Dirt => {}
                            G::Pasture => {
                                pasture_hits += 1;
                            }
                            _ => {
                                ok = false;
                                break 'check;
                            }
                        }
                    }
                }
                if !ok {
                    continue;
                }
                // Kapı önü boş olmalı.
                let front_tile = self.tile(dx, front_y) as usize;
                if self.blocked[front_tile]
                    || !matches!(self.ground[front_tile], G::Grass | G::Dirt | G::Pasture | G::Road)
                {
                    continue;
                }

                // En yakın yola Manhattan mesafesi.
                let road_dist = road_samples
                    .iter()
                    .map(|&(rx, ry)| i32::from(rx.abs_diff(dx)) + i32::from(ry.abs_diff(dy)))
                    .min()
                    .unwrap_or(999);
                if road_dist > 34 {
                    continue;
                }

                let hub_dist = i32::from(hx.abs_diff(dx)) + i32::from(hy.abs_diff(dy));
                let anchor_dist = i32::from(ax.abs_diff(dx)) + i32::from(ay.abs_diff(dy));

                // Yapı türüne göre bölge ağırlığı (düşük puan = daha iyi).
                let score = if is_pasture_pen {
                    // Ağıl mera kenarında ve yola erişilebilir olsun.
                    road_dist * 3 + (hub_dist - 36).abs() - pasture_hits * 6
                } else if is_civic {
                    hub_dist * 3 + road_dist * 4 + pasture_hits * 5
                } else {
                    // Evler mahallelere yakın ama merkez meydandan biraz çevrede organik yayılır.
                    let ideal_ring = (hub_dist - 28).abs();
                    anchor_dist * 2 + road_dist * 3 + ideal_ring + pasture_hits * 4
                };

                if best.is_none_or(|(bs, by, bx)| (score, y, x) < (bs, by, bx)) {
                    best = Some((score, y, x));
                }
            }
        }
        best.map(|(_, y, x)| (x, y))
    }

    /// Yeni bir şantiye yapısını haritaya yerleştirir (`construction = 0`), kapısını en yakın yola
    /// A* ile bağlar ve `nav_version`'ı artırır.
    pub fn place_construction_building(
        &mut self,
        kind: B,
        x: u16,
        y: u16,
        w: u8,
        h: u8,
        owner_household: Option<u32>,
    ) -> usize {
        let bid = self.building_with_stage(kind, x, y, w, h, 0, owner_household);
        let door = self.door(bid);
        self.connect_door_to_roads(door);
        self.nav_version = self.nav_version.wrapping_add(1);
        self.rebuild_spot_caches();
        bid
    }

    /// Kapıyı mevcut yol/meydan ağına A* ile bağlar (tarla ve ormandan geçmeden).
    pub(crate) fn connect_door_to_roads(&mut self, door: Tile) {
        let hub = self
            .building_index(B::Market)
            .map(|i| self.door(i))
            .unwrap_or(door);
        // En yakın mevcut yol/meydan karosunu hedef al (yoksa pazar kapısı).
        let target = (0..self.ground.len())
            .filter_map(|i| {
                let t = i as Tile;
                if t != door
                    && self.walkable(t)
                    && matches!(self.ground[i], G::Road | G::Plaza | G::Bridge | G::Gate)
                {
                    Some((self.manhattan(door, t), t))
                } else {
                    None
                }
            })
            .min()
            .map(|(_, t)| t)
            .unwrap_or(hub);

        // Tarla ve orman üzerinden yol geçirmemek için geçici olarak kapat.
        let mut temp_blocked = Vec::new();
        for &t in self.fields.iter().flatten().chain(self.forest.iter()) {
            let idx = t as usize;
            if t != door && t != target && !self.blocked[idx] {
                self.blocked[idx] = true;
                temp_blocked.push(idx);
            }
        }
        let path = astar(self, door, target).or_else(|| astar(self, door, hub));
        for idx in temp_blocked {
            self.blocked[idx] = false;
        }
        let path = path.or_else(|| astar(self, door, hub));
        if let Some(nodes) = path {
            for node in nodes {
                self.road(node);
            }
        }
    }

    /// Yeni bir barakayı (`BuildingKind::Shack`, tamamlanmış aşama) haritaya yerleştirir.
    pub fn place_shack_building(&mut self, x: u16, y: u16) -> usize {
        let bid = self.building_with_stage(B::Shack, x, y, 3, 3, 4, None);
        let door = self.door(bid);
        self.connect_door_to_roads(door);
        self.nav_version = self.nav_version.wrapping_add(1);
        self.rebuild_spot_caches();
        bid
    }

    /// Barakayı yıkarak karolarını yeniden yürünebilir toprağa açar (bina vektör indekslerini kaydırmaz).
    pub fn demolish_building(&mut self, bid: usize) {
        let Some(b) = self.buildings.get_mut(bid) else {
            return;
        };
        if b.w == 0 || b.h == 0 {
            return;
        }
        let (x, y, w, h) = (b.x, b.y, b.w, b.h);
        b.w = 0;
        b.h = 0;
        b.construction = 0;
        b.lit = false;
        b.smoke = false;
        b.owner_household = None;
        b.plot_id = None;
        b.tenure_status = crate::TenureStatus::Miri;
        for yy in y..y + u16::from(h) {
            for xx in x..x + u16::from(w) {
                let i = self.tile(xx, yy) as usize;
                self.blocked[i] = false;
                if matches!(self.ground[i], G::Floor) {
                    self.ground[i] = G::Dirt;
                }
            }
        }
        self.nav_version = self.nav_version.wrapping_add(1);
        self.rebuild_spot_caches();
    }

    /// Fiziksel iyileştirme standardına ulaşan barakayı aynı parselde `BuildingKind::House` yapar.
    pub fn upgrade_shack_to_house(&mut self, bid: usize) {
        if let Some(b) = self.buildings.get_mut(bid) {
            if b.kind == B::Shack && b.w > 0 && b.h > 0 {
                b.kind = B::House;
                b.construction = 4;
                self.nav_version = self.nav_version.wrapping_add(1);
            }
        }
    }

    /// Yeni 3×4 tarla parseli seçer (yalnız boş çimen/toprak; ortak orman ve mera korunur).
    pub fn find_field_plot(&self, near: Tile) -> Option<Vec<Tile>> {
        let (nx, ny) = self.xy(near);
        let mut best: Option<(i32, u16, u16)> = None;
        for y in 6..self.height - 10 {
            for x in 6..self.width - 9 {
                let mut ok = true;
                'blk: for yy in y.saturating_sub(1)..=y + 4 {
                    for xx in x.saturating_sub(1)..=x + 3 {
                        let t = self.tile(xx, yy) as usize;
                        if self.blocked[t] {
                            ok = false;
                            break 'blk;
                        }
                        let inside = yy >= y && yy < y + 4 && xx >= x && xx < x + 3;
                        match self.ground[t] {
                            G::Grass | G::Dirt => {}
                            // Ortak orman ve mera tarla genişlemesine konu olamaz (Faz M).
                            G::Pasture if !inside => {}
                            G::Road if !inside => {}
                            _ => {
                                ok = false;
                                break 'blk;
                            }
                        }
                    }
                }
                if !ok {
                    continue;
                }
                let dist = i32::from(nx.abs_diff(x + 1)) + i32::from(ny.abs_diff(y + 2));
                if best.is_none_or(|(bs, by, bx)| (dist, y, x) < (bs, by, bx)) {
                    best = Some((dist, y, x));
                }
            }
        }
        let (_, y, x) = best?;
        let mut plot = Vec::with_capacity(12);
        for yy in y..y + 4 {
            for xx in x..x + 3 {
                plot.push(self.tile(xx, yy));
            }
        }
        Some(plot)
    }

    /// Temizlenip sürülmüş yeni tarlayı haritaya işler ve parsel indeksini döner.
    pub fn commit_field_plot(&mut self, plot: Vec<Tile>) -> usize {
        for &t in &plot {
            let idx = t as usize;
            if self.ground[idx] == G::Forest {
                self.forest.retain(|&ft| ft != t);
            }
            self.ground[idx] = G::Field;
            self.growth[idx] = 0;
        }
        let fid = self.fields.len();
        self.fields.push(plot);
        self.nav_version = self.nav_version.wrapping_add(1);
        self.rebuild_spot_caches();
        fid
    }

    /// Kasaba çekirdeğini çevreleyen sur + kapı hattını planlar (yol/köprü kesişimlerinde `Gate`,
    /// geri kalan boş çimen/mera/toprak karolarında `Wall`).
    pub fn plan_wall_ring(&self) -> Vec<(Tile, bool)> {
        // Merkez kasabayı çevreleyen makul dikdörtgen halka (nehir doğuda doğal engel oluşturur).
        let (x0, x1) = (OX.saturating_sub(2), OX + 81);
        let (y0, y1) = (OY.saturating_sub(2), OY + 85);
        let mut ring = Vec::new();
        let mut push_tile = |x: u16, y: u16| {
            if x >= self.width || y >= self.height {
                return;
            }
            let t = self.tile(x, y);
            let i = t as usize;
            if self.blocked[i] {
                return;
            }
            match self.ground[i] {
                G::Water | G::ShallowWater | G::Bridge | G::Floor | G::Field | G::Plaza => {}
                G::Road | G::Gate => ring.push((t, true)),
                G::Grass | G::Dirt | G::Pasture | G::Sand | G::Forest | G::Rock => {
                    // Ana yaklaşım noktalarına (kuzey/güney/batı orta eksenleri) kapı bırak.
                    let is_cardinal_gate = (y == y0 || y == y1) && (x == OX + 47 || x == OX + 58)
                        || (x == x0 || x == x1) && (y == OY + 44 || y == OY + 47 || y == OY + 69);
                    ring.push((t, is_cardinal_gate));
                }
                G::Wall => {}
            }
        };
        for x in x0..=x1 {
            push_tile(x, y0);
            push_tile(x, y1);
        }
        for y in y0 + 1..y1 {
            push_tile(x0, y);
            push_tile(x1, y);
        }
        ring.sort_by_key(|&(t, _)| t);
        ring.dedup_by_key(|x| x.0);
        ring
    }

    /// Sur karolarının bir dilimini haritaya uygular; tüm bina kapılarının meydana erişimini korur.
    pub fn apply_wall_segment(&mut self, segment: &[(Tile, bool)], occupied_tiles: &[Tile]) {
        let mut changed = false;
        for &(t, is_gate) in segment {
            let idx = t as usize;
            if self.blocked[idx] {
                continue;
            }
            if matches!(
                self.ground[idx],
                G::Water | G::ShallowWater | G::Bridge | G::Floor | G::Field | G::Plaza
            ) {
                continue;
            }
            // Üzerinde şu an biri duruyorsa veya mevcut yol ise kapı yap ki kimse sıkışmasın.
            let force_gate =
                is_gate || self.ground[idx] == G::Road || occupied_tiles.contains(&t);
            let next = if force_gate { G::Gate } else { G::Wall };
            if self.ground[idx] != next {
                self.ground[idx] = next;
                if next == G::Wall {
                    self.forest.retain(|&ft| ft != t);
                }
                changed = true;
            }
        }
        if !changed {
            return;
        }
        // Bağlantı garantisi: herhangi bir bina kapısı meydana ulaşamıyorsa surdaki engel karosunu kapıya çevir.
        if let Some(hub) = self.building_index(B::Market).map(|i| self.door(i)) {
            let doors: Vec<Tile> = (0..self.buildings.len()).map(|i| self.door(i)).collect();
            for d in doors {
                if astar(self, d, hub).is_none() {
                    // Bu kapıdan en yakın sur karosunu kapıya aç.
                    if let Some(&(gt, _)) = segment
                        .iter()
                        .filter(|&&(t, _)| self.ground[t as usize] == G::Wall)
                        .min_by_key(|&&(t, _)| self.manhattan(d, t))
                    {
                        self.ground[gt as usize] = G::Gate;
                    }
                }
            }
        }
        self.nav_version = self.nav_version.wrapping_add(1);
        self.rebuild_spot_caches();
    }

    /// İptal edilen sur şantiyesinin kısmen ördüğü sur/kapı karolarını çimene döndürür.
    pub fn revert_wall_segment(&mut self, segment: &[(Tile, bool)]) {
        let mut changed = false;
        for &(t, _) in segment {
            if let Some(g) = self.ground.get_mut(t as usize) {
                if matches!(*g, G::Wall | G::Gate) {
                    *g = G::Grass;
                    changed = true;
                }
            }
        }
        if changed {
            self.nav_version = self.nav_version.wrapping_add(1);
            self.rebuild_spot_caches();
        }
    }

    /// Şantiye çevresindeki yürünebilir çalışma karoları (marangoz/duvarcı yayılımı).
    pub fn building_perimeter(&self, bid: usize) -> Vec<Tile> {
        let Some(b) = self.buildings.get(bid) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        let x0 = b.x.saturating_sub(1);
        let y0 = b.y.saturating_sub(1);
        let x1 = (b.x + u16::from(b.w)).min(self.width - 1);
        let y1 = (b.y + u16::from(b.h)).min(self.height - 1);
        for yy in y0..=y1 {
            for xx in x0..=x1 {
                let inside = xx >= b.x
                    && xx < b.x + u16::from(b.w)
                    && yy >= b.y
                    && yy < b.y + u16::from(b.h);
                let t = self.tile(xx, yy);
                if (!inside || t == self.door(bid)) && self.walkable(t) {
                    out.push(t);
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        out
    }

    pub fn new(seed: u64) -> Self {
        let mut m = Self::blank();
        let mut rng = Rng::stream(seed, 1);
        let shift = rng.index(5) as i32 - 2;
        let bridges = [OY + 44 + rng.index(4) as u16, OY + 69 + rng.index(4) as u16];

        // 1. Nehir (kuzeyden güneye tüm 120 satır boyunca).
        for y in 0..HEIGHT {
            let wave = [0, 3, 5, 2, -2, -5, -2, 1, 4, 2, -2, -3, -1, 2, 3];
            let offset = usize::from(y % 8) as i32;
            let i = usize::from(y / 8) % wave.len();
            let center = (i32::from(OX)
                + 87
                + shift
                + (wave[i] * (8 - offset) + wave[(i + 1) % wave.len()] * offset) / 8)
                as u16;
            for x in center - 3..=center + 3 {
                let g = if bridges.contains(&y) {
                    G::Bridge
                } else if x.abs_diff(center) == 3 {
                    G::ShallowWater
                } else {
                    G::Water
                };
                m.paint(x, y, g);
            }
            if bridges.contains(&y) {
                for x in (OX + 35)..=(OX + 114) {
                    let t = m.tile(x, y);
                    m.road(t);
                }
            }
        }

        // 2. Göl (güneydoğuda).
        let (lx, ly) = (OX + 109, OY + 82);
        for y in (ly - 18)..(ly + 14).min(HEIGHT - 2) {
            for x in (lx - 15)..(lx + 15).min(WIDTH - 2) {
                let radius = i32::from(x.abs_diff(lx)).pow(2) + i32::from(y.abs_diff(ly)).pow(2);
                if radius < 132 {
                    let t = m.tile(x, y);
                    m.ground[t as usize] = if radius > 94 {
                        G::ShallowWater
                    } else {
                        G::Water
                    };
                    m.lake.push(t);
                }
            }
        }

        // 3. Dış çeper meraları (`Ground::Pasture`) — organik büyüme ve Parça 4 çobanları için.
        for y in 4..HEIGHT - 4 {
            for x in 4..WIDTH - 4 {
                let t = m.tile(x, y);
                if !m.walkable(t) {
                    continue;
                }
                let in_west_pasture =
                    (18..34).contains(&x) && (OY + 52..OY + 94).contains(&y);
                let in_south_pasture =
                    (OX + 20..OX + 76).contains(&x) && (OY + 88..OY + 100).contains(&y);
                let in_east_pasture =
                    (OX + 112..OX + 132).contains(&x) && (OY + 46..OY + 66).contains(&y);
                let in_north_pasture =
                    (OX + 20..OX + 66).contains(&x) && (12..OY + 10).contains(&y);
                if (in_west_pasture || in_south_pasture || in_east_pasture || in_north_pasture)
                    && rng.index(5) != 0
                {
                    m.paint(x, y, G::Pasture);
                }
            }
        }

        // 4. Dış çeper orman kuşakları (batı, kuzey, güneybatı ve kuzeydoğu).
        for y in 2..HEIGHT - 2 {
            for x in 2..WIDTH - 2 {
                let outer_forest = x < OX + 5
                    || y < OY + 2
                    || (y > HEIGHT - 12 && x < OX + 78)
                    || (x > WIDTH - 14 && y < OY + 54);
                if outer_forest && m.walkable(m.tile(x, y)) && rng.index(6) != 0 {
                    let t = m.tile(x, y);
                    m.paint(x, y, G::Forest);
                    m.forest.push(t);
                }
            }
        }

        // 5. Taş ocağı kayalıkları.
        for y in OY + 14..OY + 29 {
            for x in OX + 108..OX + 119 {
                m.paint(x, y, G::Rock);
            }
        }

        // 6. Merkez meydan ve ana kuzey-güney yolu.
        for y in OY + 40..OY + 53 {
            for x in OX + 53..OX + 66 {
                m.paint(x, y, G::Plaza);
            }
        }
        for y in OY + 6..OY + 90 {
            let t = m.tile(OX + 47, y);
            m.road(t);
        }

        // 7. İlk 22 kurucu ev + hane tarlaları (merkezde).
        for i in 0..INITIAL_HOMES {
            let (x, y) = if i < 18 {
                (OX + 13 + (i % 6) as u16 * 5, OY + 14 + (i / 6) as u16 * 23)
            } else {
                (OX + 96 + ((i - 18) % 4) as u16 * 5, OY + 53)
            };
            let (x, y) = (x + rng.index(2) as u16, y + rng.index(4) as u16);
            m.building(B::House, x, y, 3, 3);
            let mut plot = Vec::new();
            for yy in y + 4..y + 8 {
                for xx in x..x + 3 {
                    m.paint(xx, yy, G::Field);
                    plot.push(m.tile(xx, yy));
                }
            }
            m.fields.push(plot);
        }

        // 8. Başlangıç kamu ve zanaat yapıları.
        let my = OY + 31;
        let bank = (my..my + 4)
            .map(|y| {
                (OX + 73..OX + 96)
                    .find(|&x| !m.walkable(m.tile(x, y)))
                    .unwrap()
            })
            .min()
            .unwrap();
        for (kind, x, y, w, h) in [
            (B::Market, OX + 57, OY + 43, 4, 3),
            (B::TownHall, OX + 54, OY + 34, 5, 4),
            (B::Tavern, OX + 63, OY + 47, 5, 4),
            (B::Temple, OX + 58, OY + 55, 5, 4),
            (B::Well, OX + 64, OY + 40, 2, 2),
            (B::Mill, bank - 4, my, 4, 4),
            (B::Smithy, OX + 52, OY + 59, 4, 4),
            (B::Bakery, OX + 68, OY + 40, 4, 4),
            (B::Barn, OX + 68, OY + 34, 5, 4),
            (B::Graveyard, OX + 65, OY + 17, 6, 5),
            (B::Jail, OX + 62, OY + 34, 4, 4),
            (B::Quarry, OX + 112, OY + 23, 4, 3),
            (B::Dock, OX + 103, OY + 68, 4, 3),
        ] {
            m.building(kind, x, y, w, h);
        }

        m.forest_gate = m.tile(OX + 5, OY + 47);
        // Orman kapısının kendisi her zaman yürünebilir yol/çimen olsun.
        let fg = m.forest_gate as usize;
        if m.ground[fg] == G::Forest {
            m.ground[fg] = G::Dirt;
            m.forest.retain(|&t| t != m.forest_gate);
        }
        let hub = m.door(m.building_index(B::Market).unwrap());
        // Yol açılırken bahçenin veya ormanın üzerinden geçilmez.
        for &t in m.fields.iter().flatten().chain(m.forest.iter()) {
            m.blocked[t as usize] = true;
        }
        for t in (0..m.buildings.len())
            .map(|i| m.door(i))
            .chain([m.forest_gate])
            .collect::<Vec<_>>()
        {
            for node in astar(&m, t, hub)
                .unwrap_or_else(|| panic!("{seed}: {:?} meydana bağlı değil", m.xy(t)))
            {
                m.road(node);
            }
        }
        for &t in m.fields.iter().flatten().chain(m.forest.iter()) {
            m.blocked[t as usize] = false;
        }
        m.rebuild_spot_caches();
        m
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cesitli_tohumlarda_kapilar_ve_parseller() {
        for seed in 0..12 {
            let mut m = TownMap::new(seed);
            assert_eq!((m.width, m.height), (160, 120));
            assert!(m.ground.contains(&G::Pasture));
            let hub = m.door(m.building_index(B::Market).unwrap());
            assert!(m.lake.iter().all(|&t| !m.walkable(t)));
            // En kısa yol kestirme seçebilir; yol ağının kendisini sınarız.
            for (blocked, ground) in m.blocked.iter_mut().zip(&m.ground) {
                *blocked |= !matches!(ground, G::Road | G::Bridge | G::Plaza | G::Gate);
            }
            for (i, b) in m.buildings.iter().enumerate() {
                assert!(!m.walkable(m.tile(b.x, b.y)));
                let route = astar(&m, m.door(i), hub).unwrap();
                assert!(route.iter().all(|&t| matches!(
                    m.ground[t as usize],
                    G::Road | G::Bridge | G::Plaza | G::Gate
                )));
            }
            assert!(m
                .fields
                .iter()
                .flatten()
                .all(|&t| m.ground[t as usize] == G::Field));
            assert!(m.lake.iter().all(|&t| !m.walkable(t)));
        }
    }

    #[test]
    fn organik_parsel_ve_yol_baglantisi() {
        let mut m = TownMap::new(1);
        let hub = m.door(m.building_index(B::Market).unwrap());
        let v0 = m.nav_version;
        let (x, y) = m.find_plot(3, 3, B::House, Some(hub)).unwrap();
        let bid = m.place_construction_building(B::House, x, y, 3, 3, Some(22));
        assert_eq!(m.buildings[bid].construction, 0);
        assert!(m.nav_version > v0);
        // Yol ağı sürekliliğini sına (yalnız yol/köprü/meydan/kapı karoları açıkken bağlantı).
        let mut road_only = TownMap::new(1);
        let (rx, ry) = road_only.find_plot(3, 3, B::House, Some(hub)).unwrap();
        let rbid = road_only.place_construction_building(B::House, rx, ry, 3, 3, Some(22));
        for (blocked, ground) in road_only.blocked.iter_mut().zip(&road_only.ground) {
            *blocked |= !matches!(ground, G::Road | G::Bridge | G::Plaza | G::Gate);
        }
        let route = astar(&road_only, road_only.door(rbid), hub).unwrap();
        assert!(route.iter().all(|&t| matches!(
            road_only.ground[t as usize],
            G::Road | G::Bridge | G::Plaza | G::Gate
        )));

        // Sur + kapı bağlantıyı bozmamalı.
        let ring = m.plan_wall_ring();
        assert!(!ring.is_empty());
        m.apply_wall_segment(&ring, &[]);
        assert!(m.ground.contains(&G::Wall));
        assert!(m.ground.contains(&G::Gate));
        for i in 0..m.buildings.len() {
            assert!(astar(&m, m.door(i), hub).is_some(), "bina {i} kopuk");
        }
    }

    #[test]
    fn road_gecersiz_karoda_paniklemez() {
        let mut m = TownMap::new(1);
        m.road(Tile::MAX);
    }
}

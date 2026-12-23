//! Belirlenimci mekânsal yaşam: çalışma, pazar, meyhane önü, şantiye ve oyun noktaları.
//!
//! İlkeler:
//! - Dış karoda en çok 1 kişi (kalabalık alanlarda 2); üst üste yığılma yok.
//! - Sıfır RNG akışı tüketimi: tüm seçimler `spot_hash(seed, id, day, salt)` ile belirlenimcidir.
//! - Hızlı: `TownMap` önbellek havuzlarını (`shore_tiles`, `rock_tiles`, `plaza_tiles`, `forest_near`)
//!   ve tek geçişli `BTreeMap<Tile, u16>` doluluk haritasını kullanır.

use crate::{
    construction::ConstructionTarget,
    map::{Tile, TownMap},
    person::Job,
    sim::Sim,
    Activity, Ground, Weather,
};
use std::collections::BTreeMap;

/// Salt okunur belirlenimci karma: kişi id + gün + tuz. Sim RNG akışlarına dokunmaz.
pub(crate) fn spot_hash(seed: u64, id: u32, day: u64, salt: u64) -> u64 {
    let mut h = seed
        .wrapping_add(0x9e37_79b9_7f4a_7c15)
        .wrapping_add(u64::from(id).wrapping_mul(0xbf58_476d_1ce4_e5b9))
        .wrapping_add(day.wrapping_mul(0x94d0_49bb_1331_11eb))
        .wrapping_add(salt.wrapping_mul(0x2545_f491_4f6c_dd1d));
    h ^= h >> 29;
    h = h.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    h ^= h >> 27;
    h = h.wrapping_mul(0x94d0_49bb_1331_11eb);
    h ^= h >> 31;
    h
}

/// Merkez çevresinde Manhattan yarıçapı içindeki yürünebilir karolar (merkez hariç).
pub(crate) fn near_tiles(map: &TownMap, center: Tile, radius: u32) -> Vec<Tile> {
    let (cx, cy) = map.xy(center);
    let r = radius as i32;
    let mut out = Vec::new();
    for dy in -r..=r {
        for dx in -r..=r {
            if dx.abs() + dy.abs() > r {
                continue;
            }
            let (x, y) = (cx as i32 + dx, cy as i32 + dy);
            if x < 0 || y < 0 || x >= map.width as i32 || y >= map.height as i32 {
                continue;
            }
            let t = map.tile(x as u16, y as u16);
            if t != center && map.walkable(t) {
                out.push(t);
            }
        }
    }
    out.sort_unstable();
    out
}

impl Sim {
    /// Dışarıdaki (veya dışarıya yürüyen) kişilerin hedef karo başına sayısını tek geçişte çıkarır.
    pub(crate) fn build_outdoor_occupancy(&self) -> BTreeMap<Tile, u16> {
        let mut occ = BTreeMap::new();
        for p in &self.people {
            let (t, indoors) = match &p.going {
                Some(j) => (j.goal, j.indoors),
                None => (p.tile, p.indoors),
            };
            if !indoors {
                let c = occ.entry(t).or_insert(0u16);
                *c = c.saturating_add(1);
            }
        }
        occ
    }

    /// Aday karolar arasından önce tamamen boş (`occ == 0`), yoksa `occ < max_cap` bir karo seçer.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn claim_spot_occ(
        &mut self,
        occ: &mut BTreeMap<Tile, u16>,
        i: usize,
        cands: &[Tile],
        max_cap: u16,
        activity: Activity,
        indoors: bool,
        salt: u64,
    ) -> bool {
        if cands.is_empty() {
            return false;
        }
        // Haftalık çalışma noktası çapası (day/7): her kişi haftalık kendi noktasında çalışır,
        // gün içi 30-90 dk kaymalarla (drift) hareketlenir; Paths önbellek isabeti ~7x artar.
        let (seed, week, id, from) = (self.seed, self.day / 7, self.people[i].id, self.people[i].tile);
        let start = (spot_hash(seed, id, week, salt) % cands.len() as u64) as usize;

        let mut picked = None;
        for cap in 1..=max_cap {
            for k in 0..cands.len() {
                let t = cands[(start + k) % cands.len()];
                if !self.map.walkable(t) {
                    continue;
                }
                if occ.get(&t).copied().unwrap_or(0) < cap {
                    picked = Some(t);
                    break;
                }
            }
            if picked.is_some() {
                break;
            }
        }
        let Some(goal) = picked else {
            return false;
        };
        if self.paths.get(&self.map, from, goal).is_none() {
            return false;
        }
        if !self.people[i].indoors {
            let prev = self.people[i]
                .going
                .as_ref()
                .map(|j| j.goal)
                .unwrap_or(self.people[i].tile);
            if let Some(c) = occ.get_mut(&prev) {
                *c = c.saturating_sub(1);
            }
        }
        if !indoors {
            let c = occ.entry(goal).or_insert(0);
            *c = c.saturating_add(1);
        }
        let p = &mut self.people[i];
        Self::depart(
            &self.map,
            &mut self.paths,
            &mut self.movers,
            i,
            p,
            goal,
            activity,
            indoors,
        );
        true
    }

    /// Şantiye için yürünebilir çalışma karoları.
    pub(crate) fn construction_work_tiles(&self, ci: usize) -> Vec<Tile> {
        let Some(site) = self.constructions.get(ci) else {
            return Vec::new();
        };
        match &site.target {
            ConstructionTarget::Building(bid) => self.map.building_perimeter(*bid),
            ConstructionTarget::Upgrade { home, .. } => {
                let h = &self.homes[*home];
                self.map.building_perimeter(h.residence.and_then(|r| r.building_id()).unwrap_or(h.building_id))
            }
            ConstructionTarget::Field { tiles, .. } => tiles
                .iter()
                .copied()
                .filter(|&t| self.map.walkable(t))
                .collect(),
            ConstructionTarget::Wall(ring) => {
                let mut v: Vec<Tile> = ring
                    .iter()
                    .filter_map(|&(t, _)| {
                        self.map
                            .neighbors(t)
                            .into_iter()
                            .flatten()
                            .find(|&n| self.map.walkable(n))
                    })
                    .take(40)
                    .collect();
                v.sort_unstable();
                v.dedup();
                if v.is_empty() {
                    near_tiles(&self.map, site.site_tile, 4)
                } else {
                    v
                }
            }
        }
    }

    /// Sabah iş veya oyun için belirlenimci dış nokta seçer.
    pub(crate) fn assign_morning_spot(
        &mut self,
        occ: &mut BTreeMap<Tile, u16>,
        i: usize,
        fallback_door: Tile,
    ) -> bool {
        let (id, job, home, age_days, act) = {
            let p = &self.people[i];
            (p.id, p.job, p.home, p.age_days, p.activity)
        };
        if act == Activity::Playing && age_days < 14 * crate::DAYS_PER_YEAR {
            // Çocuklar ev çevresi, meydan ve nehir/göl kıyısında koşuşturur.
            let door = self.home_door(home);
            let mode = spot_hash(self.seed, id, self.day / 7, 0xC1D1) % 3;
            let mut cands = match mode {
                0 => near_tiles(&self.map, door, 4),
                1 => self.map.plaza_tiles.clone(),
                _ => {
                    let mut v: Vec<Tile> = self.map.shore_tiles.iter().copied().take(60).collect();
                    if v.is_empty() {
                        v = near_tiles(&self.map, door, 4);
                    }
                    v
                }
            };
            if cands.is_empty() {
                cands = near_tiles(&self.map, door, 5);
            }
            return self.claim_spot_occ(occ, i, &cands, 2, Activity::Playing, false, 0xC1D5);
        }

        match job {
            Job::Farm => {
                let Some(field) = self.home_field(home).map(|s| s.to_vec()) else {
                    return false;
                };
                if field.is_empty() {
                    return false;
                }
                // Sıra sıra ilerleme: gün + kişi başlangıç sırasından boş karo.
                let start = (self.day as usize + id as usize) % field.len();
                let mut rotated = Vec::with_capacity(field.len());
                for k in 0..field.len() {
                    rotated.push(field[(start + k) % field.len()]);
                }
                self.claim_spot_occ(occ, i, &rotated, 2, Activity::Farming, false, 0xFA11)
            }
            Job::Wood => {
                // Ormanda yola yakın yoğun karolar (büyüme yüksek olanlar öncelikli).
                let mut cands: Vec<Tile> = self
                    .map
                    .forest_near
                    .iter()
                    .copied()
                    .filter(|&t| self.map.growth[t as usize] >= 100)
                    .collect();
                if cands.len() < 12 {
                    cands = self.map.forest_near.clone();
                }
                self.claim_spot_occ(occ, i, &cands, 2, Activity::Woodcutting, false, 0xF02E)
            }
            Job::Fish => {
                // Kıyı boyunca ve iskele kenarında.
                let cands: Vec<Tile> = self.map.shore_tiles.iter().copied().take(120).collect();
                self.claim_spot_occ(occ, i, &cands, 2, Activity::Fishing, false, 0xF154)
            }
            Job::Quarry => {
                // Taş ocağı kaya karoları.
                let cands = self.map.rock_tiles.clone();
                self.claim_spot_occ(occ, i, &cands, 2, Activity::Mining, false, 0x570E)
            }
            Job::Mill | Job::Bake | Job::Smith => {
                // Zanaatkârların yarısı atölye içinde, yarısı kapı önü çalışma alanında görünür.
                let outside = spot_hash(self.seed, id, self.day, 0xC2AF) % 2 == 0
                    && !matches!(self.weather, Weather::Storm | Weather::Snow);
                if outside {
                    let cands = near_tiles(&self.map, fallback_door, 2);
                    if self.claim_spot_occ(occ, i, &cands, 1, Activity::Crafting, false, 0xC2A0) {
                        return true;
                    }
                }
                let p = &mut self.people[i];
                Self::depart(
                    &self.map,
                    &mut self.paths,
                    &mut self.movers,
                    i,
                    p,
                    fallback_door,
                    Activity::Crafting,
                    true,
                );
                true
            }
            Job::Rest => false,
        }
    }

    /// Halka merkezi olabilecek karolar: 4 karo aralıklı kaydırmalı kafes, dört yanı yürünür
    /// (meydanda dört yanı da meydan zemini). Bina kapısı merkez olamaz.
    pub(crate) fn ring_centers(&self, area: &[Tile], plaza_only: bool) -> Vec<Tile> {
        let ok = |t: Tile| {
            self.map.walkable(t)
                && (!plaza_only || self.map.ground[t as usize] == Ground::Plaza)
        };
        area.iter()
            .copied()
            .filter(|&t| {
                let (x, y) = self.map.xy(t);
                // Kaydırmalı (petek) kafes: halkalar arasında en az bir boş karo,
                // komşu halkaların kenarları aynı sıraya düşüp çizgi oluşturmaz.
                let shift = if (y / 4) % 2 == 0 { 1 } else { 3 };
                y % 4 == 1
                    && x % 4 == shift
                    && t != self.tavern
                    && ok(t)
                    && self.map.neighbors(t).iter().flatten().filter(|&&n| ok(n)).count() == 4
            })
            .collect()
    }

    /// `group`. halkanın dört karosu (merkez boş kalır). Haftalık başlangıç, ardışık
    /// gruplar farklı merkezlere düşer.
    pub(crate) fn ring_around(&self, centers: &[Tile], group: u64, salt: u64, plaza_only: bool) -> Vec<Tile> {
        if centers.is_empty() {
            return Vec::new();
        }
        let base = spot_hash(self.seed, 0, self.day / 7, salt) as usize;
        let center = centers[(base + group as usize * 5) % centers.len()];
        self.map
            .neighbors(center)
            .iter()
            .flatten()
            .copied()
            .filter(|&t| {
                self.map.walkable(t)
                    && (!plaza_only || self.map.ground[t as usize] == Ground::Plaza)
            })
            .collect()
    }

    /// Akşam meydan halkaları (pazar / protesto / şenlik) ve sıcak akşam meyhane önü yayılımı.
    pub(crate) fn assign_evening_spot(
        &mut self,
        occ: &mut BTreeMap<Tile, u16>,
        i: usize,
        goal: Tile,
        act: Activity,
        indoors: bool,
        ring_idx: usize,
    ) {
        let id = self.people[i].id;
        // Pazar / protesto / şenlik: meydanda 2-4 kişilik halkalar (karo başı en çok 1, sıkışınca 2).
        if matches!(
            act,
            Activity::Trading | Activity::Protesting | Activity::Celebrating
        ) && !self.map.plaza_tiles.is_empty()
        {
            // Halka: 4 kişi boş bir merkez karonun dört yanında, birbirine dönük.
            // Merkezler 4 karo aralıklı kaydırmalı kafeste; gruplar ardışık merkezlere dağılır.
            let centers = self.ring_centers(&self.map.plaza_tiles.clone(), true);
            let ring = self.ring_around(&centers, (ring_idx / 4) as u64, 0xA100, true);
            if self.claim_spot_occ(occ, i, &ring, 1, act, false, 0xA101) {
                return;
            }
            let all_plaza = self.map.plaza_tiles.clone();
            if self.claim_spot_occ(occ, i, &all_plaza, 2, act, false, 0xA102) {
                return;
            }
        }

        // Yaz/bahar/güz sakin akşamlarında meyhane önünde oturanlar (dışarıda görünür).
        if act == Activity::Socializing && goal == self.tavern {
            let pleasant_evening = self.season != 3
                && !matches!(self.weather, Weather::Storm | Weather::Rain | Weather::Snow);
            let patio_chance = if self.season == 1 { 3 } else { 2 }; // Yazın %67, bahar/güz %50.
            if pleasant_evening && spot_hash(self.seed, id, self.day, 0x7A9E) % 3 < patio_chance {
                // Meyhane önünde sütun değil, kapı çevresinde küçük sohbet halkaları.
                let area = near_tiles(&self.map, self.tavern, 5);
                let centers = self.ring_centers(&area, false);
                let ring = self.ring_around(&centers, (ring_idx / 4) as u64, 0x7A90, false);
                if self.claim_spot_occ(occ, i, &ring, 1, Activity::Socializing, false, 0x7A9F) {
                    return;
                }
                let front = near_tiles(&self.map, self.tavern, 4);
                if self.claim_spot_occ(occ, i, &front, 2, Activity::Socializing, false, 0x7A9F) {
                    return;
                }
            }
        }

        // Flört / bireysel ziyaret dışarıda kapı önü komşu karoya yerleşir (yığılma yok).
        if matches!(act, Activity::Courting | Activity::Socializing) && !indoors {
            let front = near_tiles(&self.map, goal, 2);
            if self.claim_spot_occ(occ, i, &front, 2, act, false, 0xC027) {
                return;
            }
        }

        // Varsayılan (iç mekân veya yedek kapı).
        let p = &mut self.people[i];
        if p.activity != act || p.tile != goal || p.indoors != indoors {
            Self::depart(
                &self.map,
                &mut self.paths,
                &mut self.movers,
                i,
                p,
                goal,
                act,
                indoors,
            );
        }
    }

    /// İş sırasında 30–90 dakikada bir komşu iş karosuna geçiş + çocuk koşuşturması.
    pub(crate) fn drift_spots(&mut self) {
        let mut occ = self.build_outdoor_occupancy();
        let (seed, day, slot) = (self.seed, self.day, u64::from(self.minute));

        for i in 0..self.people.len() {
            let (id, tile, activity, job, home, bsite) = {
                let p = &self.people[i];
                if p.going.is_some() || p.indoors {
                    continue;
                }
                match p.activity {
                    Activity::Farming
                    | Activity::Woodcutting
                    | Activity::Fishing
                    | Activity::Mining
                    | Activity::Building
                    | Activity::Herding
                    | Activity::Patrolling
                    | Activity::Playing => {}
                    _ => continue,
                }
                (p.id, p.tile, p.activity, p.job, p.home, p.law.builder_site)
            };

            // Her 60 dakikada işçilerin ~yarısı komşu iş karosuna kayar (30-90 dk doğal ritim).
            if spot_hash(seed, id, day, slot ^ 0xd41f) % 2 == 0 {
                continue;
            }

            // Çiftçi kendi parselinde sıra sıra sonraki karoya ilerler.
            if activity == Activity::Farming {
                if let Some(field) = self.home_field(home) {
                    if let Some(pos) = field.iter().position(|&t| t == tile) {
                        let next_t = field[(pos + 1) % field.len()];
                        if self.map.walkable(next_t)
                            && occ.get(&next_t).copied().unwrap_or(0) < 2
                        {
                            if let Some(c) = occ.get_mut(&tile) {
                                *c = c.saturating_sub(1);
                            }
                            let c = occ.entry(next_t).or_insert(0);
                            *c = c.saturating_add(1);
                            let p = &mut self.people[i];
                            Self::depart(
                                &self.map,
                                &mut self.paths,
                                &mut self.movers,
                                i,
                                p,
                                next_t,
                                activity,
                                false,
                            );
                        }
                    }
                }
                continue;
            }

            // Şantiye işçisi çevredeki başka bir iskele karosuna geçer.
            if activity == Activity::Building {
                if let Some((site_id, _)) = bsite {
                    if let Some(ci) = self.constructions.iter().position(|c| c.id == site_id) {
                        let perim = self.construction_work_tiles(ci);
                        let mut cands: Vec<Tile> = self
                            .map
                            .neighbors(tile)
                            .into_iter()
                            .flatten()
                            .filter(|&t| {
                                perim.contains(&t) && occ.get(&t).copied().unwrap_or(0) < 1
                            })
                            .collect();
                        cands.sort_unstable();
                        if !cands.is_empty() {
                            let t = cands
                                [(spot_hash(seed, id, day, slot ^ 0x517E) as usize) % cands.len()];
                            if let Some(c) = occ.get_mut(&tile) {
                                *c = c.saturating_sub(1);
                            }
                            let c = occ.entry(t).or_insert(0);
                            *c = c.saturating_add(1);
                            let p = &mut self.people[i];
                            Self::depart(
                                &self.map,
                                &mut self.paths,
                                &mut self.movers,
                                i,
                                p,
                                t,
                                activity,
                                false,
                            );
                        }
                    }
                }
                continue;
            }

            // Diğer dış işler ve oyun: uygun komşu boş karoya (1 adım) geçiş.
            let mut cands: Vec<Tile> = self
                .map
                .neighbors(tile)
                .into_iter()
                .flatten()
                .filter(|&t| {
                    if !self.map.walkable(t) || occ.get(&t).copied().unwrap_or(0) >= 1 {
                        return false;
                    }
                    if activity == Activity::Herding {
                        return self.map.ground[t as usize] == Ground::Pasture;
                    }
                    if activity == Activity::Patrolling {
                        return matches!(
                            self.map.ground[t as usize],
                            Ground::Road | Ground::Plaza | Ground::Bridge | Ground::Gate
                        );
                    }
                    match job {
                        Job::Wood => self.map.ground[t as usize] == Ground::Forest,
                        Job::Fish => self.map.neighbors(t).into_iter().flatten().any(|m| {
                            matches!(
                                self.map.ground[m as usize],
                                Ground::Water | Ground::ShallowWater
                            )
                        }),
                        Job::Quarry => self.map.ground[t as usize] == Ground::Rock,
                        _ => true,
                    }
                })
                .collect();
            cands.sort_unstable();
            if cands.is_empty() {
                continue;
            }
            let t = cands[(spot_hash(seed, id, day, slot ^ 0x99) as usize) % cands.len()];
            if let Some(c) = occ.get_mut(&tile) {
                *c = c.saturating_sub(1);
            }
            let c = occ.entry(t).or_insert(0);
            *c = c.saturating_add(1);
            let p = &mut self.people[i];
            Self::depart(
                &self.map,
                &mut self.paths,
                &mut self.movers,
                i,
                p,
                t,
                activity,
                false,
            );
        }
    }
}

//! Dört yönlü A*: düşük yol maliyeti, dinamik nav_version önbelleği,
//! sıfır-tahsisli (generation-stamped) arama tamponu ve belirlenimci eşitlik çözümü.
use crate::map::{Tile, TownMap};
use crate::Ground;
use serde::{Deserialize, Serialize};
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BinaryHeap},
};

/// Yeniden kullanılabilir A* çalışma tamponu: her aramada 19.200 karoluk sıfırlama/tahsis yapmaz.
#[derive(Default)]
pub(crate) struct AstarScratch {
    seen: Vec<u32>,
    dist: Vec<u32>,
    prev: Vec<Tile>,
    gen: u32,
    open: BinaryHeap<Reverse<(u32, u32, u32, Tile)>>,
}

impl AstarScratch {
    fn reset(&mut self, len: usize) {
        if self.seen.len() != len {
            self.seen.resize(len, 0);
            self.dist.resize(len, u32::MAX);
            self.prev.resize(len, Tile::MAX);
            self.gen = 0;
        }
        self.gen = self.gen.wrapping_add(1);
        if self.gen == 0 {
            self.seen.fill(0);
            self.gen = 1;
        }
        self.open.clear();
    }

    pub fn search(&mut self, map: &TownMap, start: Tile, goal: Tile) -> Option<Vec<Tile>> {
        if !map.walkable(start) || !map.walkable(goal) {
            return None;
        }
        if start == goal {
            return Some(vec![start]);
        }
        if map.neighbors(start).contains(&Some(goal)) {
            return Some(vec![start, goal]);
        }
        self.reset(map.ground.len());
        let gen = self.gen;
        let (gx, gy) = map.xy(goal);
        let h = |t: Tile| {
            let (x, y) = map.xy(t);
            u32::from(x.abs_diff(gx)) + u32::from(y.abs_diff(gy))
        };
        self.seen[start as usize] = gen;
        self.dist[start as usize] = 0;
        let hs = h(start);
        self.open.push(Reverse((hs, hs, 0, start)));
        while let Some(Reverse((_, _, g, t))) = self.open.pop() {
            if self.seen[t as usize] != gen || g != self.dist[t as usize] {
                continue;
            }
            if t == goal {
                let mut result = vec![goal];
                while *result.last().unwrap() != start {
                    result.push(self.prev[*result.last().unwrap() as usize]);
                }
                result.reverse();
                return Some(result);
            }
            for n in map
                .neighbors(t)
                .into_iter()
                .flatten()
                .filter(|&n| map.walkable(n))
            {
                let cost = match map.ground[n as usize] {
                    Ground::Road | Ground::Plaza | Ground::Bridge | Ground::Gate => 1,
                    Ground::Grass
                    | Ground::Dirt
                    | Ground::Sand
                    | Ground::Floor
                    | Ground::Pasture => 3,
                    Ground::Field | Ground::Rock | Ground::Forest => 5,
                    Ground::Water | Ground::ShallowWater | Ground::Wall => continue,
                };
                let step = g + cost;
                let ni = n as usize;
                let best = if self.seen[ni] == gen {
                    self.dist[ni]
                } else {
                    u32::MAX
                };
                if step < best {
                    self.seen[ni] = gen;
                    self.dist[ni] = step;
                    self.prev[ni] = t;
                    let heuristic = h(n);
                    self.open.push(Reverse((step + heuristic, heuristic, step, n)));
                }
            }
        }
        None
    }
}

pub fn astar(map: &TownMap, start: Tile, goal: Tile) -> Option<Vec<Tile>> {
    let mut scratch = AstarScratch::default();
    scratch.search(map, start, goal)
}

#[derive(Default, Serialize, Deserialize)]
pub(crate) struct Paths {
    /// Önbelleğin üretildiği `TownMap::nav_version`.
    #[serde(default)]
    version: u64,
    // Paketlenmiş karo çifti; diziler yalnız nav_version sabitken önbelleklenir.
    routes: BTreeMap<u32, Option<Vec<Tile>>>,
    #[serde(skip)]
    scratch: AstarScratch,
}

impl Paths {
    pub fn sync(&mut self, map: &TownMap) {
        if self.version != map.nav_version {
            self.routes.clear();
            self.version = map.nav_version;
        }
    }
    /// Uzun koşularda bellek ve checkpoint boyutunu sınırlı, belirlenimci tutar.
    pub fn maybe_trim(&mut self) {
        if self.routes.len() > 16_384 {
            self.routes.clear();
        }
    }
    pub fn get(&mut self, map: &TownMap, a: Tile, b: Tile) -> Option<&[Tile]> {
        self.sync(map);
        let key = (u32::from(a) << 16) | u32::from(b);
        if !self.routes.contains_key(&key) {
            // Hızlı yol: tersi önbellekteyse ters çevir, ya da 4-komşu üzerinden
            // zaten hesaplanmış bir rota varsa 1 adım ekleyerek A*'ı atla (tam belirlenimci).
            let rev_key = (u32::from(b) << 16) | u32::from(a);
            let reused = if let Some(Some(rev)) = self.routes.get(&rev_key) {
                if rev.len() >= 2 && map.walkable(a) && map.walkable(b) {
                    let mut v = rev.clone();
                    v.reverse();
                    Some(v)
                } else {
                    None
                }
            } else {
                None
            };
            let route = if reused.is_some() {
                reused
            } else if map.walkable(a) && map.walkable(b) && a != b {
                let mut spliced = None;
                for n in map.neighbors(a).into_iter().flatten() {
                    let nk = (u32::from(n) << 16) | u32::from(b);
                    if let Some(Some(sub)) = self.routes.get(&nk) {
                        if !sub.is_empty() && sub.len() < 260 {
                            let mut v = Vec::with_capacity(sub.len() + 1);
                            v.push(a);
                            v.extend_from_slice(sub);
                            spliced = Some(v);
                            break;
                        }
                    }
                }
                if spliced.is_none() {
                    for m in map.neighbors(b).into_iter().flatten() {
                        let mk = (u32::from(a) << 16) | u32::from(m);
                        if let Some(Some(sub)) = self.routes.get(&mk) {
                            if !sub.is_empty() && sub.len() < 260 {
                                let mut v = Vec::with_capacity(sub.len() + 1);
                                v.extend_from_slice(sub);
                                v.push(b);
                                spliced = Some(v);
                                break;
                            }
                        }
                    }
                }
                spliced.or_else(|| self.scratch.search(map, a, b))
            } else {
                self.scratch.search(map, a, b)
            };
            self.routes.insert(key, route);
        }
        self.routes.get(&key).and_then(|v| v.as_deref())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::map::WIDTH;

    #[test]
    fn yollar_ve_engeller() {
        let mut map = TownMap::blank();
        let (a, b) = (map.tile(2, 2), map.tile(9, 2));
        for x in 2..=9 {
            let t = map.tile(x, 3);
            map.ground[t as usize] = Ground::Road;
        }
        let route = astar(&map, a, b).unwrap();
        assert_eq!(route[1], a + WIDTH);
        assert_eq!(route.len(), 10);
        for y in 0..map.height {
            let t = map.tile(6, y);
            map.ground[t as usize] = Ground::Water;
        }
        assert!(astar(&map, a, b).is_none());
        let bridge = map.tile(6, 5);
        map.ground[bridge as usize] = Ground::Bridge;
        let route = astar(&map, a, b).unwrap();
        assert_eq!(route.first(), Some(&a));
        assert_eq!(route.last(), Some(&b));
        assert!(route.contains(&bridge));
        assert!(route
            .windows(2)
            .all(|p| map.walkable(p[1]) && map.neighbors(p[0]).contains(&Some(p[1]))));

        // Sur duvarı kapatır, kapı açar.
        for y in 0..map.height {
            let t = map.tile(4, y);
            map.ground[t as usize] = Ground::Wall;
        }
        assert!(astar(&map, a, b).is_none());
        let gate = map.tile(4, 3);
        map.ground[gate as usize] = Ground::Gate;
        let route = astar(&map, a, b).unwrap();
        assert!(route.contains(&gate));
    }
}

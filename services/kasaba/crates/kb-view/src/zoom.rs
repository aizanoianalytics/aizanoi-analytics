//! Ayrıntılı yakınlaştırma basamağı ve imleç merkezli kamera koruması.
use macroquad::prelude::Vec2;

/// 1× harita görünümünden 12× yakın plana ayrıntılı basamaklar.
pub const ZOOM_LADDER: [u32; 9] = [1, 2, 3, 4, 5, 6, 8, 10, 12];
pub const MIN_ZOOM: u32 = 1;
pub const MAX_ZOOM: u32 = 12;

/// Basamakta bir üst (ya da merdiven dışındaysa ilk üst) değer.
pub fn zoom_in_from(current: u32) -> u32 {
    ZOOM_LADDER
        .iter()
        .copied()
        .find(|&z| z > current)
        .unwrap_or(MAX_ZOOM)
}

/// Basamakta bir alt (ya da merdiven dışındaysa ilk alt) değer.
pub fn zoom_out_from(current: u32) -> u32 {
    ZOOM_LADDER
        .iter()
        .rev()
        .copied()
        .find(|&z| z < current)
        .unwrap_or(MIN_ZOOM)
}

/// `--zoom` / URL için geçerli basamak denetimi.
pub fn is_valid_zoom(z: u32) -> bool {
    ZOOM_LADDER.contains(&z)
}

/// Canlı izleyicinin yakınlık basamakları: (dünya zoom'u, tuval çarpanı).
/// Tuval ekranın `k` katı çizilip ekrana sığdırılır; ekrandaki ölçek `zoom / k`.
/// Harita (1) ile 2× arasındaki ~3,5 katlık boşluğu 1× ve 1,5× basamakları doldurur.
pub const LIVE_LEVELS: [(u32, f32); 11] = [
    (1, 1.),
    (2, 2.),
    (3, 2.),
    (2, 1.),
    (3, 1.),
    (4, 1.),
    (5, 1.),
    (6, 1.),
    (8, 1.),
    (10, 1.),
    (12, 1.),
];

thread_local! {
    static CANVAS_K: std::cell::Cell<f32> = const { std::cell::Cell::new(1.) };
}

/// Geçerli tuval çarpanı (harita ve tam ekran basamaklarında 1).
pub fn canvas_k() -> f32 {
    CANVAS_K.with(std::cell::Cell::get)
}

pub fn set_canvas_k(k: f32) {
    CANVAS_K.with(|c| c.set(k.clamp(1., 2.)));
}

fn level_index(zoom: u32, k: f32) -> usize {
    LIVE_LEVELS
        .iter()
        .position(|&(z, kk)| z == zoom && (kk - k).abs() < 0.01)
        .unwrap_or_else(|| {
            // Merdiven dışı (ör. --zoom 7): ekrandaki ölçeğe en yakın basamak.
            let e = zoom as f32 / k;
            (0..LIVE_LEVELS.len())
                .min_by(|&a, &b| {
                    let ea = LIVE_LEVELS[a].0 as f32 / LIVE_LEVELS[a].1;
                    let eb = LIVE_LEVELS[b].0 as f32 / LIVE_LEVELS[b].1;
                    (ea - e).abs().total_cmp(&(eb - e).abs())
                })
                .unwrap_or(0)
        })
}

/// Bir basamak yakına (`dir > 0`) ya da uzağa: (zoom, tuval çarpanı).
pub fn live_step(zoom: u32, k: f32, dir: i32) -> (u32, f32) {
    let i = level_index(zoom, k);
    let j = if dir > 0 {
        (i + 1).min(LIVE_LEVELS.len() - 1)
    } else {
        i.saturating_sub(1)
    };
    LIVE_LEVELS[j]
}

pub fn zoom_label(zoom: u32) -> String {
    let e = zoom as f32 / canvas_k();
    if (e - e.round()).abs() < 0.01 {
        format!("{}×", e.round() as u32)
    } else {
        format!("{e:.1}×")
    }
}

/// Yeni yakınlaştırmada imlecin altındaki dünya noktasını koruyacak kamera merkezi.
/// `old_mouse` / `new_mouse` tuval (canvas) uzayındadır; kenar kırpması `View::new` içinde olur.
#[allow(clippy::too_many_arguments)]
pub fn cursor_centered_center(
    old_center: Vec2,
    old_zoom: u32,
    old_size: Vec2,
    old_mouse: Vec2,
    new_zoom: u32,
    new_size: Vec2,
    new_mouse: Vec2,
    map_size: Vec2,
) -> Vec2 {
    let old_span = old_size / old_zoom as f32;
    let old_origin = (old_center - old_span / 2.)
        .max(Vec2::ZERO)
        .min((map_size - old_span).max(Vec2::ZERO));
    let world = old_origin + old_mouse / old_zoom as f32;
    world + (new_size / 2. - new_mouse) / new_zoom as f32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world::{View, TILE};
    use crate::SnapshotSource;
    use macroquad::prelude::vec2;
    use kb_core::Snapshot;

    fn snapshot() -> Snapshot {
        crate::demo::Demo::new().snapshot(20 * 1440 + 720)
    }

    #[test]
    fn ladder_is_strictly_increasing_granular_and_bounded() {
        for w in ZOOM_LADDER.windows(2) {
            assert!(w[1] > w[0]);
        }
        assert_eq!(ZOOM_LADDER[0], 1);
        assert_eq!(*ZOOM_LADDER.last().unwrap(), MAX_ZOOM);
        assert!(ZOOM_LADDER.len() >= 8, "basamak yeterince ayrıntılı olmalı");
        assert_eq!(zoom_out_from(1), 1);
        assert_eq!(zoom_in_from(MAX_ZOOM), MAX_ZOOM);
        assert_eq!(is_valid_zoom(3), true);
        assert_eq!(is_valid_zoom(7), false);
    }

    #[test]
    fn zoom_in_and_out_walk_every_step_both_ways() {
        let mut z = 1;
        let mut seen = vec![z];
        while z < MAX_ZOOM {
            let n = zoom_in_from(z);
            assert!(n > z);
            z = n;
            seen.push(z);
        }
        assert_eq!(seen, ZOOM_LADDER.to_vec());
        while z > 1 {
            let p = zoom_out_from(z);
            assert!(p < z);
            z = p;
        }
        assert_eq!(z, 1);
        // Merdiven dışı değerler de güvenle en yakın basamağa taşınır.
        assert_eq!(zoom_in_from(7), 8);
        assert_eq!(zoom_out_from(7), 6);
    }

    #[test]
    fn every_ladder_step_keeps_world_point_under_cursor() {
        let s = snapshot();
        let map = vec2(s.width as f32, s.height as f32) * TILE;
        let center = vec2(s.width as f32 / 2., s.height as f32 / 2.) * TILE;
        let size = vec2(1260., 780.);
        for pair in ZOOM_LADDER.windows(2) {
            let (z0, z1) = (pair[0], pair[1]);
            let mouse = vec2(880., 420.);
            let before = View::new(center, size, z0, &s).to_world(mouse);
            let new_center = cursor_centered_center(
                center, z0, size, mouse, z1, size, mouse, map,
            );
            let after = View::new(new_center, size, z1, &s).to_world(mouse);
            assert!(
                // Kamera kökeni tam piksele yuvarlanır: 1 dünya pikselinden az kayma kabul.
                after.distance(before) < 1.0,
                "{z0}->{z1}: imleç altındaki nokta kaydı: {before:?} -> {after:?}"
            );
        }
    }

    #[test]
    fn cursor_center_also_works_when_zoom_and_canvas_change_together() {
        let s = snapshot();
        let map = vec2(s.width as f32, s.height as f32) * TILE;
        let center = vec2(s.width as f32 / 2., s.height as f32 / 2.) * TILE;
        let old_size = vec2(1260., 780.);
        let new_size = vec2(960., 640.);
        let old_mouse = vec2(700., 300.);
        let new_mouse = old_mouse; // aynı tuval oranı korunur
        let before = View::new(center, old_size, 3, &s).to_world(old_mouse);
        let c = cursor_centered_center(center, 3, old_size, old_mouse, 5, new_size, new_mouse, map);
        let after = View::new(c, new_size, 5, &s).to_world(new_mouse);
        assert!(after.distance(before) < 0.75, "{before:?} vs {after:?}");
    }

    #[test]
    fn canli_basamaklar_tekduze_ve_iki_yonde_yurur() {
        let scales: Vec<f32> = LIVE_LEVELS.iter().map(|&(z, k)| z as f32 / k).collect();
        for w in scales.windows(2).skip(1) {
            assert!(w[1] > w[0] && w[1] / w[0] <= 2.0 + 1e-3, "{scales:?}");
        }
        let (mut z, mut k) = LIVE_LEVELS[0];
        for want in LIVE_LEVELS.iter().skip(1) {
            (z, k) = live_step(z, k, 1);
            assert_eq!((z, k), *want);
        }
        assert_eq!(live_step(z, k, 1), (z, k));
        for _ in 0..LIVE_LEVELS.len() {
            (z, k) = live_step(z, k, -1);
        }
        assert_eq!((z, k), LIVE_LEVELS[0]);
        assert_eq!(live_step(7, 1., 1), (8, 1.));
    }
}

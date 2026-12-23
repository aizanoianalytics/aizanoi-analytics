use macroquad::prelude::*;
use std::collections::BTreeMap;

const INDEX: &str = include_str!("../../../assets/atlas.json");
const PNG: &[u8] = include_bytes!("../../../assets/atlas.png");

pub const HOUSE_LEVEL_KINDS: [&str; 6] = [
    "house_l1", "house_l2", "house_l3", "house_l4", "house_l5", "house_l6",
];
pub const HOUSE_LEVEL_VARIANTS: u32 = 2;

pub struct Atlas {
    tex: Texture2D,
    slots: BTreeMap<&'static str, Rect>,
}

// Üretecin her satıra tek sözlük girdisi koyan sabit JSON biçimi.
fn parse_index() -> BTreeMap<&'static str, Rect> {
    let mut slots = BTreeMap::new();
    for line in INDEX.lines().map(str::trim).filter(|l| l.starts_with('"')) {
        let (key, rect) = line.split_once(": ").expect("atlas anahtarı");
        let mut values = rect
            .trim_end_matches(',')
            .trim_matches(['[', ']'])
            .split(',')
            .map(|v| v.trim().parse::<u16>().expect("atlas koordinatı") as f32);
        let [x, y, w, h] = std::array::from_fn(|_| values.next().expect("atlas dikdörtgeni"));
        assert!(values.next().is_none());
        assert!(slots
            .insert(key.trim_matches('"'), Rect::new(x, y, w, h))
            .is_none());
    }
    slots
}

impl Atlas {
    pub fn new() -> Self {
        let tex = Texture2D::from_file_with_format(PNG, Some(ImageFormat::Png));
        tex.set_filter(FilterMode::Nearest);
        Self {
            tex,
            slots: parse_index(),
        }
    }

    pub fn part(&self, key: &str) -> Rect {
        *self
            .slots
            .get(key)
            .unwrap_or_else(|| panic!("Atlas parçası yok: {key}"))
    }

    pub fn blit(&self, src: Rect, pos: Vec2, size: Vec2, tint: Color) {
        draw_texture_ex(
            &self.tex,
            pos.x,
            pos.y,
            tint,
            DrawTextureParams {
                source: Some(src),
                dest_size: Some(size),
                ..Default::default()
            },
        );
    }

    pub fn sprite(&self, key: &str, pos: Vec2, tint: Color) {
        let src = self.part(key);
        self.blit(src, pos.floor(), src.size(), tint);
    }

    pub fn rotated(&self, src: Rect, pos: Vec2, scale: f32, tint: Color) {
        draw_texture_ex(
            &self.tex,
            pos.x,
            pos.y,
            tint,
            DrawTextureParams {
                source: Some(src),
                dest_size: Some(src.size() * scale),
                rotation: std::f32::consts::FRAC_PI_2,
                ..Default::default()
            },
        );
    }

    pub fn panel(&self, dest: Rect) {
        draw_rectangle(
            dest.x + 3.,
            dest.y + 4.,
            dest.w,
            dest.h,
            Color::new(0.04, 0.03, 0.06, 0.28),
        );
        draw_rectangle(
            dest.x + 1.,
            dest.y + 2.,
            dest.w,
            dest.h,
            Color::new(0.04, 0.03, 0.06, 0.20),
        );
        let src = self.part("ui/panel");
        let sx = [src.x, src.x + 8., src.x + 16., src.x + 24.];
        let sy = [src.y, src.y + 8., src.y + 16., src.y + 24.];
        let dx = [dest.x, dest.x + 8., dest.right() - 8., dest.right()];
        let dy = [dest.y, dest.y + 8., dest.bottom() - 8., dest.bottom()];
        for y in 0..3 {
            for x in 0..3 {
                self.blit(
                    Rect::new(sx[x], sy[y], 8., 8.),
                    vec2(dx[x], dy[y]),
                    vec2(dx[x + 1] - dx[x], dy[y + 1] - dy[y]),
                    WHITE,
                );
            }
        }
        if dest.w > 18. {
            draw_rectangle(
                dest.x + 8.,
                dest.y + 3.,
                dest.w - 16.,
                1.,
                Color::new(1., 0.94, 0.80, 0.12),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn atlas_bounds_and_contract() {
        let slots = parse_index();
        assert!(slots.len() > 6500);
        let w = u32::from_be_bytes(PNG[16..20].try_into().unwrap()) as f32;
        let h = u32::from_be_bytes(PNG[20..24].try_into().unwrap()) as f32;
        assert!(slots.values().all(|r| r.x >= 0.
            && r.y >= 0.
            && r.w > 0.
            && r.h > 0.
            && r.right() <= w
            && r.bottom() <= h));
        assert_eq!(slots["person/hair/3/9/2/63"].size(), vec2(16., 24.));
        for mask in 0..16 {
            assert!(slots.contains_key(format!("edge/road/3/{mask}").as_str()));
            assert!(slots.contains_key(format!("wall/0/{mask}").as_str()));
            assert!(slots.contains_key(format!("wall/1/{mask}").as_str()));
        }
        for orient in 0..2 {
            assert!(slots.contains_key(format!("gate/0/{orient}").as_str()));
            assert!(slots.contains_key(format!("gate/1/{orient}").as_str()));
        }
        for kind in [
            "school",
            "infirmary",
            "guardhouse",
            "pasturepen",
            "carpentry",
            "pottery",
            "weaver",
            "caravanpost",
        ] {
            for winter in 0..2 {
                assert!(slots.contains_key(format!("building/{kind}/0/{winter}/0").as_str()));
                assert!(slots.contains_key(format!("building/{kind}/0/{winter}/1").as_str()));
            }
        }
        for stage in 0..4 {
            for tier in ["s", "m", "l"] {
                assert!(slots.contains_key(format!("construct/{tier}/{stage}/0").as_str()));
                assert!(slots.contains_key(format!("construct/{tier}/{stage}/1").as_str()));
            }
        }
        for i in 0..26 {
            assert_eq!(slots[format!("bubble/{i}").as_str()].size(), vec2(16., 16.));
        }
        for kind in ["house", "shack"] {
            for v in 0..4 {
                assert!(slots.contains_key(format!("building/{kind}/{v}/0/0").as_str()));
            }
        }
        for (i, kind) in HOUSE_LEVEL_KINDS.into_iter().enumerate() {
            let size = slots[format!("building/{kind}/0/0/0").as_str()].size();
            assert!(size.x <= 64. && size.y <= if i < 2 { 64. } else { 88. });
            for variant in 0..HOUSE_LEVEL_VARIANTS {
                for winter in 0..2 {
                    let plain = slots[format!("building/{kind}/{variant}/{winter}/0").as_str()];
                    let lit = slots[format!("building/{kind}/{variant}/{winter}/1").as_str()];
                    let glow = slots[format!("emissive/{kind}/{variant}/{winter}").as_str()];
                    assert_eq!(plain.size(), size);
                    assert_eq!(lit.size(), size);
                    assert_eq!(glow.size(), size);
                    assert_ne!(plain, lit);
                }
            }
        }
        for sign in ["decor/sign_sale", "decor/sign_rent", "decor/flag_miri"] {
            assert!(slots.contains_key(sign));
        }
        for mask in 1..15 {
            assert_eq!(
                slots[format!("river/1/{mask}").as_str()].size(),
                vec2(16., 16.)
            );
        }
    }
}

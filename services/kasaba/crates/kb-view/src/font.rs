//! Küçük 5×7 ekran yazısı. Türkçe işaretler satır bazında eklenir.
use macroquad::prelude::*;
use std::cell::Cell;

thread_local! {
    static TEXT_SCALE100: Cell<u32> = const { Cell::new(100) };
    static HIGH_CONTRAST: Cell<bool> = const { Cell::new(false) };
}

pub fn set_text_scale(v: f32) {
    let c = v.clamp(1.0, 2.0);
    TEXT_SCALE100.set((c * 100.).round() as u32);
}

pub fn set_high_contrast(v: bool) {
    HIGH_CONTRAST.set(v);
}

pub(crate) fn text_scale_factor() -> f32 {
    TEXT_SCALE100.get() as f32 / 100.
}

fn is_high_contrast() -> bool {
    HIGH_CONTRAST.get()
}

fn effective_size(size: u16) -> u16 {
    ((size as f32 * text_scale_factor()).round() as u16).max(8)
}

const UPPER: [[u8; 7]; 26] = [
    [14, 17, 17, 31, 17, 17, 17],
    [30, 17, 17, 30, 17, 17, 30],
    [14, 17, 16, 16, 16, 17, 14],
    [30, 17, 17, 17, 17, 17, 30],
    [31, 16, 16, 30, 16, 16, 31],
    [31, 16, 16, 30, 16, 16, 16],
    [14, 17, 16, 23, 17, 17, 15],
    [17, 17, 17, 31, 17, 17, 17],
    [7, 2, 2, 2, 2, 2, 7],
    [7, 2, 2, 2, 2, 18, 12],
    [17, 18, 20, 24, 20, 18, 17],
    [16, 16, 16, 16, 16, 16, 31],
    [17, 27, 21, 21, 17, 17, 17],
    [17, 25, 21, 19, 17, 17, 17],
    [14, 17, 17, 17, 17, 17, 14],
    [30, 17, 17, 30, 16, 16, 16],
    [14, 17, 17, 17, 21, 18, 13],
    [30, 17, 17, 30, 20, 18, 17],
    [15, 16, 16, 14, 1, 1, 30],
    [31, 4, 4, 4, 4, 4, 4],
    [17, 17, 17, 17, 17, 17, 14],
    [17, 17, 17, 17, 17, 10, 4],
    [17, 17, 17, 21, 21, 27, 17],
    [17, 17, 10, 4, 10, 17, 17],
    [17, 17, 10, 4, 4, 4, 4],
    [31, 1, 2, 4, 8, 16, 31],
];
const LOWER: [[u8; 7]; 26] = [
    [0, 0, 14, 1, 15, 17, 15],
    [16, 16, 30, 17, 17, 17, 30],
    [0, 0, 14, 16, 16, 17, 14],
    [1, 1, 15, 17, 17, 17, 15],
    [0, 0, 14, 17, 31, 16, 14],
    [6, 8, 8, 30, 8, 8, 8],
    [0, 0, 15, 17, 17, 15, 1],
    [16, 16, 30, 17, 17, 17, 17],
    [2, 0, 6, 2, 2, 2, 7],
    [1, 0, 3, 1, 1, 1, 1],
    [16, 16, 18, 20, 24, 20, 18],
    [6, 2, 2, 2, 2, 2, 7],
    [0, 0, 26, 21, 21, 21, 21],
    [0, 0, 30, 17, 17, 17, 17],
    [0, 0, 14, 17, 17, 17, 14],
    [0, 0, 30, 17, 17, 30, 16],
    [0, 0, 15, 17, 17, 15, 1],
    [0, 0, 22, 24, 16, 16, 16],
    [0, 0, 15, 16, 14, 1, 30],
    [0, 8, 30, 8, 8, 8, 6],
    [0, 0, 17, 17, 17, 17, 15],
    [0, 0, 17, 17, 17, 10, 4],
    [0, 0, 17, 17, 21, 21, 10],
    [0, 0, 17, 10, 4, 10, 17],
    [0, 0, 17, 17, 17, 15, 1],
    [0, 0, 31, 2, 4, 8, 31],
];
const NUMBERS: [[u8; 7]; 10] = [
    [14, 17, 19, 21, 25, 17, 14],
    [4, 12, 4, 4, 4, 4, 14],
    [14, 17, 1, 2, 4, 8, 31],
    [30, 1, 1, 14, 1, 1, 30],
    [2, 6, 10, 18, 31, 2, 2],
    [31, 16, 16, 30, 1, 1, 30],
    [14, 16, 16, 30, 17, 17, 14],
    [31, 1, 2, 4, 8, 8, 8],
    [14, 17, 17, 14, 17, 17, 14],
    [14, 17, 17, 15, 1, 1, 14],
];

fn glyph(c: char) -> [u8; 11] {
    let (base, accent) = match c {
        'ç' => ('c', 1),
        'Ç' => ('C', 1),
        'ş' => ('s', 1),
        'Ş' => ('S', 1),
        'ğ' => ('g', 2),
        'Ğ' => ('G', 2),
        'ı' => ('i', 3),
        'İ' => ('I', 4),
        'ö' => ('o', 5),
        'Ö' => ('O', 5),
        'ü' => ('u', 5),
        'Ü' => ('U', 5),
        'â' => ('a', 6),
        'Â' => ('A', 6),
        'î' => ('i', 6),
        'Î' => ('I', 6),
        'û' => ('u', 6),
        'Û' => ('U', 6),
        _ => (c, 0),
    };
    let body = match base {
        'A'..='Z' => UPPER[base as usize - 'A' as usize],
        'a'..='z' => LOWER[base as usize - 'a' as usize],
        '0'..='9' => NUMBERS[base as usize - '0' as usize],
        ' ' => [0; 7],
        '.' => [0, 0, 0, 0, 0, 0, 4],
        ',' => [0, 0, 0, 0, 0, 4, 8],
        ':' => [0, 0, 4, 0, 4, 0, 0],
        ';' => [0, 0, 4, 0, 4, 0, 8],
        '·' => [0, 0, 0, 4, 0, 0, 0],
        '…' => [0, 0, 0, 0, 0, 0, 21],
        '-' => [0, 0, 0, 14, 0, 0, 0],
        '+' => [0, 4, 4, 31, 4, 4, 0],
        '=' => [0, 0, 31, 0, 31, 0, 0],
        '—' | '−' => [0, 0, 0, 31, 0, 0, 0],
        '–' => [0, 0, 0, 30, 0, 0, 0],
        '°' => [12, 18, 12, 0, 0, 0, 0],
        '"' | '“' | '”' => [10, 10, 20, 0, 0, 0, 0],
        '*' => [0, 4, 21, 14, 21, 4, 0],
        '<' => [2, 4, 8, 16, 8, 4, 2],
        '>' => [8, 4, 2, 1, 2, 4, 8],
        '_' => [0, 0, 0, 0, 0, 0, 31],
        '|' => [4, 4, 4, 4, 4, 4, 4],
        '×' => [0, 0, 17, 10, 4, 10, 17],
        '%' => [25, 25, 2, 4, 8, 19, 19],
        '#' => [10, 10, 31, 10, 31, 10, 10],
        '/' => [1, 1, 2, 4, 8, 16, 16],
        '\'' | '’' => [4, 4, 8, 0, 0, 0, 0],
        '!' => [4, 4, 4, 4, 4, 0, 4],
        '(' => [2, 4, 8, 8, 8, 4, 2],
        ')' => [8, 4, 2, 2, 2, 4, 8],
        '[' => [14, 8, 8, 8, 8, 8, 14],
        ']' => [14, 2, 2, 2, 2, 2, 14],
        '▲' | '↑' => [0, 4, 14, 31, 0, 0, 0],
        '▼' | '↓' => [0, 0, 31, 14, 4, 0, 0],
        '★' => [4, 4, 31, 14, 14, 27, 17],
        '✓' => [0, 1, 2, 20, 12, 4, 0],
        '‹' => [0, 2, 4, 8, 4, 2, 0],
        '›' => [0, 8, 4, 2, 4, 8, 0],
        '→' => [0, 4, 2, 31, 2, 4, 0],
        '&' => [12, 18, 20, 8, 21, 18, 13],
        '?' => [14, 17, 1, 2, 4, 0, 4],
        _ => [14, 17, 1, 2, 4, 0, 4],
    };
    let mut rows = [0; 11];
    rows[2..9].copy_from_slice(&body);
    match accent {
        1 => {
            rows[9] = 4;
            rows[10] = 8;
        }
        2 => {
            if base == 'g' {
                rows[2] = 10;
                rows[3] = 4;
            } else {
                rows[0] = 10;
                rows[1] = 4;
            }
        }
        3 => rows[2] = 0,
        4 => rows[0] = 2,
        5 => {
            if base.is_uppercase() {
                rows[0] = 10;
            } else {
                rows[2] = 10;
            }
        }
        6 => {
            if base == 'i' {
                rows[1] = 4;
                rows[2] = 10;
            } else {
                rows[0] = 4;
                rows[1] = 10;
            }
        }
        _ => {}
    }
    match base {
        'g' | 'q' | 'y' => rows[9] = 14,
        'j' => rows[9] = 6,
        'p' => rows[9] = 16,
        _ => {}
    }
    rows
}
fn columns(rows: &[u8; 11]) -> (u32, u32) {
    let used = rows.iter().fold(0, |a, b| a | b);
    if used == 0 {
        (0, 3)
    } else {
        (used.leading_zeros() - 3, 5 - used.trailing_zeros())
    }
}
fn pixel(size: u16) -> f32 {
    if size >= 23 {
        3.
    } else {
        2.
    }
}
pub(crate) fn pixel_scale(size: u16) -> f32 {
    pixel(effective_size(size))
}
/// Metnin görsel üst/alt satır aralığına göre dikdörtgen içine dikey ortalanmış taban y değeri.
pub(crate) fn centered_baseline(r: Rect, text: &str, size: u16) -> f32 {
    let s = pixel_scale(size);
    let top_rows = if text
        .chars()
        .any(|c| matches!(c, 'İ' | 'Ö' | 'Ü' | 'Ğ' | 'Â' | 'Î' | 'Û'))
    {
        9.
    } else if text.chars().any(|c| c == 'î') {
        8.
    } else {
        7.
    };
    let bot_rows = if text
        .chars()
        .any(|c| matches!(c, 'ç' | 'Ç' | 'ş' | 'Ş' | 'g' | 'ğ' | 'q' | 'y' | 'j' | 'p'))
    {
        2.
    } else {
        0.
    };
    let ideal = r.y + ((r.h + (top_rows - bot_rows) * s) * 0.5).floor();
    let min_y = r.y + top_rows * s + 1.;
    let max_y = r.bottom() - bot_rows * s - 1.;
    if min_y <= max_y {
        ideal.clamp(min_y, max_y)
    } else {
        ideal
    }
}
pub fn measure(text: &str, size: u16) -> f32 {
    let size = effective_size(size);
    text.chars()
        .map(|c| {
            let (a, b) = columns(&glyph(c));
            (b - a + 1) as f32 * pixel(size)
        })
        .sum()
}
/// Metindeki `[#123]` gibi ham kimlik etiketlerini temizler.
pub fn strip_ids(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(pos) = rest.find("[#") {
        let before = &rest[..pos];
        out.push_str(before.trim_end_matches(' '));
        let after = &rest[pos + 2..];
        if let Some(end) = after.find(']') {
            rest = &after[end + 1..];
            if !rest.is_empty()
                && !rest.starts_with([' ', '.', ',', ';', ':', '!', '?', ')'])
                && !out.ends_with(' ')
                && !out.is_empty()
            {
                out.push(' ');
            }
        } else {
            out.push_str(&rest[pos..]);
            return out;
        }
    }
    out.push_str(rest);
    out
}
pub fn draw(text: &str, mut x: f32, y: f32, size: u16, color: Color) {
    let size = effective_size(size);
    let hc = is_high_contrast();
    let s = pixel(size);
    let y = y.floor() - 9. * s;
    x = x.floor();
    for c in text.chars() {
        let rows = glyph(c);
        let (a, b) = columns(&rows);
        for (y0, row) in rows.into_iter().enumerate() {
            for i in a..b {
                if row & (16 >> i) != 0 {
                    let px = x + (i - a) as f32 * s;
                    let py = y + y0 as f32 * s;
                    if hc {
                        draw_rectangle(px - 1., py - 1., s + 2., s + 2., Color::new(0., 0., 0., 0.85));
                    }
                    draw_rectangle(px, py, s, s, color);
                }
            }
        }
        x += (b - a + 1) as f32 * s;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn turkish_accents_have_distinct_glyphs() {
        set_text_scale(1.0);
        for (a, b) in "çğışöüİÇĞŞÖÜ".chars().zip("cgisouICGSOU".chars()) {
            assert_ne!(glyph(a), glyph(b), "{a}/{b}");
        }
        assert_eq!(measure("İI", 16), 16.);
        // Kronik cümlelerindeki noktalı virgül soru işareti gibi çizilmesin.
        assert_ne!(glyph(';'), glyph('?'));
        set_text_scale(1.0);
    }

    #[test]
    fn text_scale_grows_measure() {
        set_text_scale(1.0);
        let base = measure("Kasaba", 16);
        set_text_scale(1.5);
        let big = measure("Kasaba", 16);
        assert!(big > base, "ölçek büyüyünce ölçü artmalı: {base} -> {big}");
        set_high_contrast(true);
        set_high_contrast(false);
        set_text_scale(1.0);
    }
}

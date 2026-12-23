use crate::{
    atlas::Atlas,
    font,
    panels::{
        fmt_delta, AwayInfo, AwayStyle, CardTab, ChronicleActor, ChronicleItem, Details,
        LedgerBadgeRow, NeedIcon, StatsDay, StatsTab, TraitEntry, TrustRow,
    },
    rankings::{RankMetric, RankOrder, RankPeriod, RankQuery, RankScope, RankedList},
    world::{
        activity_label, building_turkish_place, draw_person, is_event_activity, is_event_bubble,
        View, TILE,
    },
};
use kb_core::{PersonView, Snapshot, TownStats, Weather};
use macroquad::prelude::*;

const GOLD_TEXT: Color = Color::new(0.93, 0.76, 0.45, 1.);
const PAPER: Color = Color::new(1., 0.92, 0.76, 1.);
const MUTED: Color = Color::new(0.76, 0.67, 0.67, 1.);
const LINK: Color = Color::new(1., 0.84, 0.55, 1.);
const POS: Color = Color::from_rgba(156, 185, 97, 255);
const NEG: Color = Color::from_rgba(237, 139, 106, 255);
const TEAL: Color = Color::from_rgba(93, 163, 165, 255);
const BAR_BG: Color = Color::new(0.18, 0.14, 0.21, 1.);
const CARD_BG: Color = Color::new(0.24, 0.19, 0.27, 1.);
pub const SPEEDS: [u32; 5] = [0, 1, 4, 16, 64];
const LABELS: [&str; 5] = ["II", "1×", "4×", "16×", "64×"];

/// Karakter sahiplenme/oynatma yalnız masaüstü izleyicisinde vardır.
/// Herkese açık WASM derlemesinde düğmeler ve klavye yolları kapalıdır.
pub const fn possession_enabled() -> bool {
    cfg!(not(target_arch = "wasm32"))
}

/// Üst bilgi çubuğunun ölçeğe göre yüksekliği (1×: 66, 2×: 78).
pub fn top_bar_height() -> f32 {
    let s1 = font::pixel_scale(16).max(font::pixel_scale(17));
    let s2 = font::pixel_scale(21).max(font::pixel_scale(18));
    let pill_h = (9. * font::pixel_scale(13) + 4.).ceil().max(20.);
    let row1 = (9. * s1 + 4.).max(pill_h);
    let row2 = 9. * s2 + 4.;
    let bot_pad = if s2 > 2. { 14. } else { 10. };
    (10. + row1 + 6. + row2 + bot_pad).ceil().max(66.)
}
pub fn top_bar_bottom() -> f32 {
    16. + top_bar_height()
}
/// Alt durum çubuğunun ölçeğe göre yüksekliği (1×..1.5×: 24, 2×: 33).
pub fn footer_height() -> f32 {
    (9. * font::pixel_scale(15) + 6.).ceil().max(24.)
}
fn footer_compact(size: Vec2) -> bool {
    let full_map_w = (font::measure("HARİTA  6×", 15) + 20.).ceil().max(128.);
    let full_acts_w: f32 = FOOTER_ACTIONS
        .iter()
        .map(|(_, lbl)| (font::measure(lbl, 14) + 16.).ceil() + 6.)
        .sum();
    full_map_w + full_acts_w + 36. > size.x
}
pub fn footer_map_rect(size: Vec2) -> Rect {
    let fh = footer_height();
    let w = if footer_compact(size) {
        (font::measure("6×", 15) + 16.).ceil().max(48.)
    } else {
        (font::measure("HARİTA  6×", 15) + 20.).ceil().max(128.)
    };
    Rect::new(size.x - w - 16., size.y - fh - 7., w, fh)
}
pub fn speed_bar_rect(size: Vec2) -> Rect {
    let bw = (font::measure("64×", 19) + 12.).ceil().max(50.);
    let bh = (9. * font::pixel_scale(19) + 10.).ceil().max(34.);
    let gap = 4.;
    let panel_w = (bw * 5. + gap * 4. + 24.).max(294.);
    let panel_h = (bh + 20.).max(54.);
    Rect::new(size.x - panel_w - 16., 16., panel_w, panel_h)
}
pub fn speed_rect(i: usize, size: Vec2) -> Rect {
    let panel = speed_bar_rect(size);
    let gap = 4.;
    let bw = ((panel.w - 24. - gap * 4.) / 5.).floor().max(50.);
    let bh = (panel.h - 20.).max(34.);
    Rect::new(panel.x + 12. + i as f32 * (bw + gap), panel.y + 10., bw, bh)
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FooterAction {
    Chronicle,
    Stories,
    Stats,
    MapToggle,
}
const FOOTER_ACTIONS: [(FooterAction, &str); 4] = [
    (FooterAction::Chronicle, "Kronik C"),
    (FooterAction::Stories, "Hikâye H"),
    (FooterAction::Stats, "Grafik S"),
    (FooterAction::MapToggle, "Harita M"),
];
const FOOTER_ACTIONS_COMPACT: [(FooterAction, &str); 4] = [
    (FooterAction::Chronicle, "C"),
    (FooterAction::Stories, "H"),
    (FooterAction::Stats, "S"),
    (FooterAction::MapToggle, "M"),
];
/// Mobil/dokunmatik için alt çubukta her zaman görünür yakınlaştırma düğmeleri.
/// Dönüş: (eksi, artı). Alt çubuk yüksekliği içindedir; eylem düğmeleriyle çakışmaz.
pub fn zoom_button_rects(size: Vec2) -> (Rect, Rect) {
    let map_r = footer_map_rect(size);
    let bw = (footer_height() * 1.15).ceil().clamp(28., 44.);
    let gap = 4.;
    let y = map_r.y + ((map_r.h - bw) * 0.5).floor().max(0.);
    let plus = Rect::new(map_r.x - 8. - bw, y, bw, bw.min(map_r.h));
    let minus = Rect::new(plus.x - gap - bw, y, bw, bw.min(map_r.h));
    (minus, plus)
}
pub fn zoom_button_at(size: Vec2, mouse: Vec2) -> Option<i32> {
    let (minus, plus) = zoom_button_rects(size);
    if plus.contains(mouse) {
        Some(1)
    } else if minus.contains(mouse) {
        Some(-1)
    } else {
        None
    }
}
fn footer_action_rects(size: Vec2) -> [(FooterAction, &'static str, Rect); 4] {
    let list = if footer_compact(size) {
        &FOOTER_ACTIONS_COMPACT
    } else {
        &FOOTER_ACTIONS
    };
    let map_r = footer_map_rect(size);
    let (zoom_minus, _) = zoom_button_rects(size);
    let mut right = zoom_minus.x - 8.;
    let mut rects = [Rect::new(0., 0., 0., 0.); 4];
    for idx in (0..4).rev() {
        let w = (font::measure(list[idx].1, 14) + 16.).ceil();
        let x = right - w;
        rects[idx] = Rect::new(x, map_r.y, w, map_r.h);
        right = x - 6.;
    }
    std::array::from_fn(|i| (list[i].0, list[i].1, rects[i]))
}
pub fn footer_action_at(size: Vec2, mouse: Vec2) -> Option<FooterAction> {
    footer_action_rects(size)
        .into_iter()
        .find(|(_, _, r)| r.contains(mouse))
        .map(|(a, _, _)| a)
}
pub fn civic_banner_msg(s: &Snapshot) -> Option<String> {
    let mut civic = Vec::new();
    for (good, ceiling, akce) in &s.town.narh {
        let kind = if *ceiling { "tavan" } else { "taban" };
        civic.push(format!("Narh: {good} {kind} {:.1} akçe", akce).replace('.', ","));
    }
    match s.town.pasture_rule {
        1 => civic.push(format!("Mera: sürü sınırı (bozulma %{})", s.town.pasture_wear)),
        2 => civic.push(format!("Mera: otlak resmi (bozulma %{})", s.town.pasture_wear)),
        _ => {}
    }
    (!civic.is_empty()).then(|| civic.join("  ·  "))
}
pub fn civic_banner_rect(size: Vec2, has_player_hud: bool, has_card: bool, msg: &str) -> Option<Rect> {
    let x = if has_player_hud {
        crate::player_ui::player_hud_rect(size, false, 0).right() + 8.
    } else {
        16.
    };
    let right_limit = if has_card {
        card_rect(size).x - 12.
    } else {
        size.x - 16.
    };
    let max_w = right_limit - x;
    if max_w < 180. {
        return None;
    }
    let cap = if has_player_hud {
        max_w
    } else {
        (size.x * 0.5).min(max_w)
    };
    let bh = (9. * font::pixel_scale(15) + 12.).ceil().max(30.);
    let w = (font::measure(msg, 15) + 32.).clamp(160., cap.max(160.));
    Some(Rect::new(x, top_bar_bottom() + 6., w, bh))
}
fn card_vscale() -> f32 {
    let k = crate::font::text_scale_factor();
    1.0 + (k - 1.0) * 0.42
}
pub fn card_rect(size: Vec2) -> Rect {
    let k = crate::font::text_scale_factor();
    // OYUNCU paneliyle üst üste binmemek için kart da yarı genişlikle sınırlıdır.
    let w = (388. * k).min((size.x - 48.) / 2.).max(200.);
    let top_y = top_bar_bottom() + 4.;
    let bot_limit = size.y - footer_height() - 12.;
    let avail_h = (bot_limit - top_y).max(260.);
    let h = avail_h.clamp(460., 660.).min(avail_h);
    Rect::new(size.x - w - 16., top_y, w, h)
}
fn card_header_layout(size: Vec2) -> (f32, f32, f32, f32, f32) {
    let r = card_rect(size);
    let vk = card_vscale();
    let s_cap = font::pixel_scale(16);
    let s_name = font::pixel_scale(23);
    let s_meta = font::pixel_scale(17);
    let s_act = font::pixel_scale(18);
    let s_cash = font::pixel_scale(15);
    let s_pill = font::pixel_scale(12);
    let cap_div_y = (r.y + 34. * vk).max(r.y + 10. + 9. * s_cap + 6.);
    let name_y = cap_div_y + 4. + 9. * s_name;
    let box_y = (name_y + 6.).floor();
    let meta_y = box_y + 2. + 9. * s_meta;
    let act_y = meta_y + 4. + 9. * s_act;
    let cash_y = act_y + 4. + 9. * s_cash;
    let pill_h = (9. * s_pill + 6.).ceil().max(20.);
    let pill_y = cash_y + 5.;
    let header_bot = (box_y + 90.).max(pill_y + pill_h);
    let btn_y = (header_bot + 7.).floor();
    let btn_h = (9. * font::pixel_scale(15) + 8.).ceil().max(28.);
    let tab_y = btn_y + btn_h + 6.;
    let tab_h = (9. * font::pixel_scale(card_tab_font_size(size)) + 8.).ceil().max(26.);
    (box_y, btn_y, btn_h, tab_y, tab_h)
}
pub fn card_possess_rect(size: Vec2) -> Rect {
    let r = card_rect(size);
    let (_, btn_y, btn_h, _, _) = card_header_layout(size);
    let bw = ((r.w - 38.) / 2.).floor();
    Rect::new(r.x + 16., btn_y, bw, btn_h)
}
pub fn card_secondary_rect(size: Vec2) -> Rect {
    let r = card_rect(size);
    let (_, btn_y, btn_h, _, _) = card_header_layout(size);
    let bw = ((r.w - 38.) / 2.).floor();
    Rect::new(r.x + 22. + bw, btn_y, r.w - 38. - bw, btn_h)
}
pub fn card_tab_rect(size: Vec2, i: usize) -> Rect {
    let r = card_rect(size);
    let (_, _, _, tab_y, tab_h) = card_header_layout(size);
    let ws = card_tab_widths(size);
    let gap = 4.;
    let mut x = r.x + 16.;
    for (j, w) in ws.iter().enumerate() {
        if j == i {
            return Rect::new(x, tab_y, *w, tab_h);
        }
        x += *w + gap;
    }
    Rect::new(x, tab_y, ws.get(i).copied().unwrap_or(0.), tab_h)
}
/// Sekme düzeni: ölçülen etikete göre font boyu + tam/kısa etiket seçimi.
/// 15px sığmazsa 14, sonra 13; o da sığmazsa kısa etiketlere geçilir.
fn tab_layout(size: Vec2) -> (u16, [&'static str; 5]) {
    let r = card_rect(size);
    let inner_w = r.w - 32.;
    let gap = 4.;
    let full: [&'static str; 5] = [
        CardTab::Genel.label(),
        CardTab::Kisilik.label(),
        CardTab::Iliskiler.label(),
        CardTab::Hafiza.label(),
        CardTab::Kararlar.label(),
    ];
    for fs in [15u16, 14, 13] {
        let total: f32 = full.iter().map(|t| font::measure(t, fs) + 16.).sum::<f32>() + gap * 4.;
        if total <= inner_w {
            return (fs, full);
        }
    }
    let short: [&'static str; 5] = [
        CardTab::Genel.short_label(),
        CardTab::Kisilik.short_label(),
        CardTab::Iliskiler.short_label(),
        CardTab::Hafiza.short_label(),
        CardTab::Kararlar.short_label(),
    ];
    (13, short)
}
/// Sekmelerin çizimde kullanılan yazı boyu (ölçülerek seçilir).
pub fn card_tab_font_size(size: Vec2) -> u16 {
    tab_layout(size).0
}
/// Sekmenin karta sığan etiketi (gerekirse kısa biçim).
pub fn card_tab_fitted_label(tab: CardTab, size: Vec2) -> &'static str {
    let (_, labels) = tab_layout(size);
    labels[tab as usize]
}
/// Ölçülen etiket genişliklerine göre sekmelerin piksel genişlikleri.
/// Toplam her zaman kart iç genişliğini doldurur; taşma olmaz.
pub fn card_tab_widths(size: Vec2) -> [f32; 5] {
    let r = card_rect(size);
    let inner_w = r.w - 32.;
    let gap = 4.;
    let (fs, labels) = tab_layout(size);
    let mut ws: [f32; 5] = std::array::from_fn(|i| font::measure(labels[i], fs) + 16.);
    let total: f32 = ws.iter().sum::<f32>() + gap * 4.;
    if total < inner_w {
        // Boşluğu eşit dağıt: kart dolu görünsün.
        let extra = (inner_w - gap * 4. - ws.iter().sum::<f32>()) / 5.;
        for w in ws.iter_mut() {
            *w += extra;
        }
    } else if total > inner_w {
        // Kısa etiketle bile sığmazsa orantılı küçült (güvenlik payı).
        let scale = (inner_w - gap * 4.) / ws.iter().sum::<f32>();
        for w in ws.iter_mut() {
            *w *= scale;
        }
    }
    // Kümülatif kaymayı önlemek için son sekmeyi karta hizala.
    let used: f32 = ws.iter().sum::<f32>() + gap * 4.;
    ws[4] += inner_w - used;
    ws
}
pub fn card_tab_at(size: Vec2, mouse: Vec2) -> Option<CardTab> {
    CardTab::ALL
        .into_iter()
        .enumerate()
        .find(|(i, _)| card_tab_rect(size, *i).contains(mouse))
        .map(|(_, t)| t)
}
pub fn stats_rect(size: Vec2) -> Rect {
    let w = (size.x - 32.).clamp(560., 760.).min(size.x - 24.);
    let top_min = 48.;
    let bot_limit = size.y - footer_height() - 14.;
    let max_h = (bot_limit - top_min).max(360.);
    let h = (size.y - 120.).clamp(400., 610.).min(max_h);
    let y = ((bot_limit - h) * 0.5).clamp(top_min, (bot_limit - h).max(top_min));
    Rect::new(((size.x - w) / 2.).max(12.), y, w, h)
}
fn stats_header_bottom(r: Rect) -> f32 {
    let title_y = r.y + 10. + 9. * font::pixel_scale(21);
    let badge_h = (9. * font::pixel_scale(14) + 6.).ceil().max(20.);
    let close_b = close_btn_rect(r).bottom();
    (title_y + 4.).max(r.y + 10. + badge_h).max(close_b) + 5.
}
pub fn stats_tab_rect(size: Vec2, i: usize) -> Rect {
    let r = stats_rect(size);
    let inner_w = r.w - 32.;
    let gap = 6.;
    let tw = ((inner_w - gap * 3.) / 4.).floor();
    let th = (9. * font::pixel_scale(15) + 8.).ceil().max(26.);
    Rect::new(
        r.x + 16. + i as f32 * (tw + gap),
        stats_header_bottom(r) + 6.,
        tw,
        th,
    )
}
pub fn stats_tab_at(size: Vec2, mouse: Vec2) -> Option<StatsTab> {
    StatsTab::ALL
        .into_iter()
        .enumerate()
        .find(|(i, _)| stats_tab_rect(size, *i).contains(mouse))
        .map(|(_, t)| t)
}
/// Sıralamalar sekmesi denetimleri (kapsam, ölçüt, yön) ve liste satır geometrisi.
/// Dar görünümde de panel içinde kalır; grafik hücrelerinden ayrıdır.
#[derive(Clone, Debug)]
pub struct RankControls {
    pub panel: Rect,
    pub scope_people: Rect,
    pub scope_households: Rect,
    pub scope_lineages: Rect,
    pub order_high: Rect,
    pub order_low: Rect,
    /// Zaman dilimi: anlık / dönem kipi, başlangıç ve bitiş yılı adımlayıcıları, hazır aralıklar.
    pub mode_now: Rect,
    pub mode_range: Rect,
    pub from_dec: Rect,
    pub from_label: Rect,
    pub from_inc: Rect,
    pub to_dec: Rect,
    pub to_label: Rect,
    pub to_inc: Rect,
    pub preset_all: Rect,
    pub preset_ten: Rect,
    pub metric_rects: [Rect; RANK_METRIC_SLOTS],
    pub list_top: f32,
    pub row_h: f32,
    pub footer_y: f32,
}
impl RankControls {
    pub fn metric_at(&self, metrics: &[RankMetric], mouse: Vec2) -> Option<RankMetric> {
        metrics
            .iter()
            .copied()
            .enumerate()
            .take(RANK_METRIC_SLOTS)
            .find(|(i, _)| self.metric_rects[*i].contains(mouse))
            .map(|(_, m)| m)
    }
    pub fn visible_rows(&self, mouse_y_max: f32) -> usize {
        let avail = (mouse_y_max.min(self.footer_y - 4.) - self.list_top).max(0.);
        (avail / self.row_h).floor() as usize
    }
}
/// Sıralama metrik düğmesi yuvası (dönem kipi: 14 ölçüt; iki sıra × 8).
pub const RANK_METRIC_SLOTS: usize = 16;
const RANK_METRICS_PER_ROW: usize = 8;

/// Sıralama düğmeleri; metrik düğmeleri o kipteki metrik sayısına göre bir ya da iki sıraya
/// paylaştırılır (liste başlangıcı buna göre kayar).
pub fn rank_controls_n(size: Vec2, metric_count: usize) -> RankControls {
    let r = stats_rect(size);
    let tab_bot = stats_tab_rect(size, 0).bottom();
    let th = (9. * font::pixel_scale(14) + 8.).ceil().max(26.);
    let gap = 6.;
    let row1_y = tab_bot + 8.;
    let bw = (font::measure("Sıralamalar", 14) + 22.).ceil().clamp(70., 104.);
    let scope_people = Rect::new(r.x + 16., row1_y, bw, th);
    let scope_households = Rect::new(scope_people.right() + gap, row1_y, bw, th);
    let scope_lineages = Rect::new(scope_households.right() + gap, row1_y, bw, th);
    let order_low = Rect::new(r.right() - 16. - bw, row1_y, bw, th);
    let order_high = Rect::new(order_low.x - gap - bw, row1_y, bw, th);
    // 2. sıra: zaman dilimi.
    let row2_y = row1_y + th + 6.;
    let inner_w = r.w - 32.;
    let mode_w = (font::measure("Dönem", 14) + 18.).ceil().max(58.);
    let step_w = th;
    let year_w = (font::measure("→ 9999. yıl", 14) + 10.).ceil();
    let preset_w = (font::measure("Son 10", 14) + 16.).ceil();
    let mut x = r.x + 16.;
    let mut place = |w: f32, extra_gap: f32| {
        let rect = Rect::new(x, row2_y, w, th);
        x += w + gap + extra_gap;
        rect
    };
    let mode_now = place(mode_w, 0.);
    let mode_range = place(mode_w, 6.);
    let from_dec = place(step_w, -gap + 1.);
    let from_label = place(year_w, -gap + 1.);
    let from_inc = place(step_w, 4.);
    let to_dec = place(step_w, -gap + 1.);
    let to_label = place(year_w, -gap + 1.);
    let to_inc = place(step_w, 6.);
    let _ = inner_w;
    let preset_all = place(preset_w, 0.);
    let preset_ten = place(preset_w, 0.);
    // 3.-4. sıra: ölçütler.
    let row3_y = row2_y + th + 6.;
    let n = metric_count.clamp(1, RANK_METRIC_SLOTS);
    let rows = n.div_ceil(RANK_METRICS_PER_ROW);
    let per_row = n.div_ceil(rows);
    let mw = ((inner_w - gap * (per_row as f32 - 1.)) / per_row as f32).floor().max(40.);
    let metric_rects = std::array::from_fn(|i| {
        let (row, col) = (i / per_row, i % per_row);
        Rect::new(r.x + 16. + col as f32 * (mw + gap), row3_y + row as f32 * (th + 4.), mw, th)
    });
    let list_top = row3_y + rows as f32 * (th + 4.) + 4.;
    let footer_h = (11. * font::pixel_scale(14) + 12.).max(32.);
    let footer_y = r.bottom() - footer_h;
    let row_h = (11. * font::pixel_scale(15) + 8.).max(28.);
    RankControls {
        panel: r,
        scope_people,
        scope_households,
        scope_lineages,
        order_high,
        order_low,
        mode_now,
        mode_range,
        from_dec,
        from_label,
        from_inc,
        to_dec,
        to_label,
        to_inc,
        preset_all,
        preset_ten,
        metric_rects,
        list_top,
        row_h,
        footer_y,
    }
}
/// Sıralamalar listesinde tıklanan görünür satır dizini (0 tabanlı).
pub fn rank_row_at(size: Vec2, metric_count: usize, row_count: usize, mouse: Vec2) -> Option<usize> {
    let c = rank_controls_n(size, metric_count);
    let r = c.panel;
    if mouse.x < r.x + 14. || mouse.x > r.right() - 14. || mouse.y < c.list_top || mouse.y >= c.footer_y - 2. {
        return None;
    }
    let idx = ((mouse.y - c.list_top) / c.row_h).floor() as usize;
    let visible = c.visible_rows(c.footer_y - 2.);
    (idx < visible && idx < row_count).then_some(idx)
}
pub fn chronicle_big_rect(size: Vec2) -> Rect {
    let w = (size.x - 32.).min(700.);
    let bot_limit = size.y - footer_height() - 16.;
    let h = (size.y - 140.).clamp(440., 620.).min((bot_limit - 40.).max(300.));
    Rect::new(((size.x - w) / 2.).max(16.), ((bot_limit - h) / 2.).max(40.), w, h)
}
pub fn away_rect(size: Vec2) -> Rect {
    let w = (size.x - 32.).min(660.);
    let bot_limit = size.y - footer_height() - 16.;
    let h = 470.0_f32.min((bot_limit - 40.).max(300.));
    Rect::new(((size.x - w) / 2.).max(16.), ((bot_limit - h) / 2.).max(40.), w, h)
}

pub fn away_close_at(size: Vec2, mouse: Vec2) -> bool {
    let r = away_rect(size);
    close_btn_rect(r).contains(mouse)
}
pub fn stats_close_at(size: Vec2, mouse: Vec2) -> bool {
    let r = stats_rect(size);
    close_btn_rect(r).contains(mouse)
}
pub fn card_close_at(size: Vec2, mouse: Vec2) -> bool {
    let r = card_rect(size);
    close_btn_rect(r).contains(mouse)
}

#[derive(Clone, Debug)]
struct LedgerHeaderEntry {
    surname: String,
    living: usize,
    wealth_akce: f64,
    pocket_akce: f64,
    house_akce: f64,
    plots: usize,
    reputation: f32,
}

/// Kart içi tek görsel satır (her sekme aynı kaydırma ve tıklama motorunu kullanır).
enum CardItem {
    Header(String),
    Hint(String),
    Text(String),
    Link(String, u32),
    Need(NeedIcon, &'static str, f32),
    Trait(TraitEntry),
    Habit(&'static str, f32),
    Trust(TrustRow),
    Estranged(TrustRow),
    Shock(String),
    Invention(String),
    Romance(String),
    Decision(String),
    LedgerHeader(LedgerHeaderEntry),
    LedgerDriver(String),
    LedgerEvent(LedgerBadgeRow, String),
    LedgerEventCont(String),
}

impl CardItem {
    fn height(&self) -> f32 {
        let s12 = font::pixel_scale(12);
        let s13 = font::pixel_scale(13);
        let s14 = font::pixel_scale(14);
        let s15 = font::pixel_scale(15);
        let s16 = font::pixel_scale(16);
        match self {
            Self::Header(_) => (11. * s15 + 5.).max(23.),
            Self::Hint(_) => (11. * s14 + 2.).max(19.),
            Self::Text(_) | Self::Link(_, _) => (11. * s16 + 2.).max(20.),
            Self::Need(_, _, _) | Self::Habit(_, _) => (11. * s15 + 4.).max(22.),
            Self::Trait(_) => (9. * s15 + 8. + 9. * s14 + 8.).max(36.),
            Self::Trust(_) | Self::Estranged(_) => (11. * s15 + 5.).max(24.),
            Self::Shock(_) | Self::Invention(_) | Self::Romance(_) | Self::Decision(_) => {
                (11. * s15 + 3.).max(21.)
            }
            Self::LedgerHeader(_) => {
                let row1 = (9. * s13 + 6.).max(10. * s14);
                let row2 = 11. * s14 + 4.;
                (row1 + row2 + 12.).max(44.)
            }
            Self::LedgerDriver(_) => (11. * s14 + 3.).max(20.),
            Self::LedgerEvent(_, _) => (9. * s12 + 8.).max(11. * s14 + 4.).max(22.),
            Self::LedgerEventCont(_) => (11. * s14 + 2.).max(19.),
        }
    }
    fn target(&self) -> Option<u32> {
        match self {
            Self::Link(_, id) => Some(*id),
            Self::Trust(t) | Self::Estranged(t) => Some(t.id),
            _ => None,
        }
    }
}

fn card_viewport(size: Vec2) -> Rect {
    let r = card_rect(size);
    let (_, _, _, tab_y, tab_h) = card_header_layout(size);
    let vp_y = tab_y + tab_h + 10.;
    let foot_h = (11. * font::pixel_scale(14) + 10.).max(26.);
    let vp_h = (r.bottom() - foot_h - vp_y).max(60.);
    Rect::new(r.x + 16., vp_y, r.w - 38., vp_h)
}

fn build_card_items(details: &Details, tab: CardTab, size: Vec2) -> Vec<CardItem> {
    let width = card_viewport(size).w - 8.;
    let mut items = Vec::new();
    match tab {
        CardTab::Genel => {
            // Kart başında hane mührü: önce Aile Defteri, sonra tıklanabilir aile.
            if let Some(ledger) = &details.family_ledger {
                items.push(CardItem::Header("AİLE DEFTERİ".to_owned()));
                items.push(CardItem::LedgerHeader(LedgerHeaderEntry {
                    surname: ledger.surname.clone(),
                    living: ledger.living_members,
                    wealth_akce: ledger.total_wealth_akce,
                    pocket_akce: ledger.pocket_akce,
                    house_akce: ledger.house_akce,
                    plots: ledger.owned_plots,
                    reputation: ledger.reputation,
                }));
                for drv in &ledger.drivers {
                    for part in wrap(drv, 14, width - 14.) {
                        items.push(CardItem::LedgerDriver(part));
                    }
                }
                if !ledger.events.is_empty() {
                    items.push(CardItem::Header(format!("SON SEÇKİ · {} kayıt · tam arşiv değil", ledger.events.len())));
                }
                for ev in &ledger.events {
                    let badge_s = format!("{} Y{}", ev.tag, ev.year);
                    let prefix_w = font::measure(&badge_s, 12).max(58.) + 16.;
                    let parts = wrap(&ev.text, 14, (width - prefix_w - 6.).max(80.));
                    for (idx, part) in parts.into_iter().enumerate() {
                        if idx == 0 {
                            items.push(CardItem::LedgerEvent(ev.clone(), part));
                        } else {
                            items.push(CardItem::LedgerEventCont(part));
                        }
                    }
                }
            }
            // Aile bağları Genel sekmesinde de tıklanabilir (ata/miras takibi).
            if !details.family.is_empty() {
                items.push(CardItem::Header("AİLE".to_owned()));
                for row in &details.family {
                    for part in wrap(&row.text, 16, width) {
                        if let Some(id) = row.target {
                            items.push(CardItem::Link(part, id));
                        } else {
                            items.push(CardItem::Text(part));
                        }
                    }
                }
            }
            if !details.needs.is_empty() {
                items.push(CardItem::Header("İHTİYAÇLAR (11)".to_owned()));
                for n in &details.needs {
                    items.push(CardItem::Need(n.icon, n.label, n.value));
                }
            }
            for sec in &details.general_sections {
                items.push(CardItem::Header(sec.title.to_owned()));
                for row in &sec.rows {
                    for part in wrap(&row.text, 16, width) {
                        if let Some(id) = row.target {
                            items.push(CardItem::Link(part, id));
                        } else {
                            items.push(CardItem::Text(part));
                        }
                    }
                }
            }
            items.push(CardItem::Header("BARINMA / MÜLKİYET".to_owned()));
            if let Some(res) = &details.residence_line {
                for part in wrap(res, 16, width - 8.) {
                    items.push(CardItem::Text(part));
                }
            } else {
                items.push(CardItem::Hint("Barınma kaydı yok.".to_owned()));
            }
            if details.property_rights.is_empty() {
                items.push(CardItem::Hint("Tapulu parsel yok.".to_owned()));
            } else {
                for right in &details.property_rights {
                    for part in wrap(right, 16, width - 8.) {
                        items.push(CardItem::Text(part));
                    }
                }
            }
        }
        CardTab::Kisilik => {
            items.push(CardItem::Header("KİŞİLİK VE DOĞUM GENOMU".to_owned()));
            items.push(CardItem::Hint("Üst çubuk: genom · Alt: kişilik".to_owned()));
            for t in &details.traits {
                items.push(CardItem::Trait(t.clone()));
            }
            if !details.work_habits.is_empty() {
                items.push(CardItem::Header("İŞ ALIŞKANLIKLARI".to_owned()));
                for &(label, val) in &details.work_habits {
                    items.push(CardItem::Habit(label, val));
                }
            }
        }
        CardTab::Iliskiler => {
            items.push(CardItem::Header("AİLE".to_owned()));
            if details.family.is_empty() {
                items.push(CardItem::Hint("Kayıtlı aile bağı yok.".to_owned()));
            } else {
                for row in &details.family {
                    for part in wrap(&row.text, 16, width) {
                        if let Some(id) = row.target {
                            items.push(CardItem::Link(part, id));
                        } else {
                            items.push(CardItem::Text(part));
                        }
                    }
                }
            }
            if let Some(court) = &details.courting {
                items.push(CardItem::Header("FLÖRT".to_owned()));
                for part in wrap(&court.text, 16, width) {
                    if let Some(id) = court.target {
                        items.push(CardItem::Link(part, id));
                    } else {
                        items.push(CardItem::Text(part));
                    }
                }
            }
            if details.master.is_some() || !details.apprentices.is_empty() {
                items.push(CardItem::Header("USTA / ÇIRAKLAR".to_owned()));
                if let Some(m) = &details.master {
                    for part in wrap(&m.text, 16, width) {
                        if let Some(id) = m.target {
                            items.push(CardItem::Link(part, id));
                        } else {
                            items.push(CardItem::Text(part));
                        }
                    }
                }
                for app in &details.apprentices {
                    for part in wrap(&app.text, 16, width) {
                        if let Some(id) = app.target {
                            items.push(CardItem::Link(part, id));
                        } else {
                            items.push(CardItem::Text(part));
                        }
                    }
                }
            }
            items.push(CardItem::Header("YAKIN ARKADAŞLAR".to_owned()));
            if details.close_friends.is_empty() {
                items.push(CardItem::Hint("Henüz yakın dost çevresi yok.".to_owned()));
            } else {
                for t in &details.close_friends {
                    items.push(CardItem::Trust(t.clone()));
                }
            }
            items.push(CardItem::Header("KÜS OLUNANLAR".to_owned()));
            if details.estranged.is_empty() {
                items.push(CardItem::Hint("Küs olduğu kimse yok.".to_owned()));
            } else {
                for t in &details.estranged {
                    items.push(CardItem::Estranged(t.clone()));
                }
            }
            if !details.most_trusted.is_empty() {
                items.push(CardItem::Header("EN GÜVENİLENLER".to_owned()));
                for t in &details.most_trusted {
                    items.push(CardItem::Trust(t.clone()));
                }
            }
            if !details.least_trusted.is_empty() {
                items.push(CardItem::Header("EN AZ GÜVENİLENLER".to_owned()));
                for t in &details.least_trusted {
                    items.push(CardItem::Trust(t.clone()));
                }
            }
        }
        CardTab::Hafiza => {
            if !details.inventions.is_empty() {
                items.push(CardItem::Header("İCATLAR".to_owned()));
                for inv in &details.inventions {
                    for part in wrap(inv, 16, width - 10.) {
                        items.push(CardItem::Invention(part));
                    }
                }
            }
            if !details.romance_history.is_empty() {
                items.push(CardItem::Header("FLÖRT & EŞ GEÇMİŞİ".to_owned()));
                for rom in &details.romance_history {
                    for part in wrap(rom, 16, width - 10.) {
                        items.push(CardItem::Romance(part));
                    }
                }
            }
            items.push(CardItem::Header("SON KİŞİLİK ŞOKLARI".to_owned()));
            if details.personality_shocks.is_empty() {
                items.push(CardItem::Hint("Belirgin yaşam şoku kaydı yok.".to_owned()));
            } else {
                for shock in &details.personality_shocks {
                    for part in wrap(shock, 16, width - 10.) {
                        items.push(CardItem::Shock(part));
                    }
                }
            }
            items.push(CardItem::Header("ETKİLEŞİM HAFIZASI".to_owned()));
            if details.memory.is_empty() {
                items.push(CardItem::Hint("Henüz hafıza kaydı yok.".to_owned()));
            } else {
                for mem in &details.memory {
                    for part in wrap(mem, 16, width - 8.) {
                        items.push(CardItem::Text(part));
                    }
                }
            }
        }
        CardTab::Kararlar => {
            items.push(CardItem::Header("SON KARARLAR & NEDENSELLİK".to_owned()));
            items.push(CardItem::Hint("En yeni başta · etken payları %".to_owned()));
            if details.decisions.is_empty() {
                items.push(CardItem::Hint("Henüz karar izi kaydı yok.".to_owned()));
            } else {
                for dec in &details.decisions {
                    for part in wrap(dec, 16, width - 10.) {
                        items.push(CardItem::Decision(part));
                    }
                }
            }
        }
    }
    items
}

/// L tuşunda Genel sekmesinde Aile Defteri başlığına kaydır (bulunamazsa 0).
pub fn ledger_scroll(size: Vec2, details: &Details) -> usize {
    let items = build_card_items(details, CardTab::Genel, size);
    for (i, it) in items.iter().enumerate() {
        if matches!(it, CardItem::Header(s) if s.contains("AİLE DEFTERİ")) {
            return i.min(max_scroll(size, details, CardTab::Genel));
        }
    }
    0
}
pub fn max_scroll(size: Vec2, details: &Details, tab: CardTab) -> usize {
    let items = build_card_items(details, tab, size);
    let view_h = card_viewport(size).h;
    let total: f32 = items.iter().map(CardItem::height).sum();
    if total <= view_h {
        return 0;
    }
    let mut rem = total;
    let mut skip = 0;
    for it in &items {
        if rem <= view_h {
            break;
        }
        rem -= it.height();
        skip += 1;
    }
    skip
}

/// Kronik metninde tıklanabilir aktör parçası.
#[derive(Clone, Debug)]
struct ChronSpan {
    text: String,
    actor: Option<u32>,
    x: f32,
    w: f32,
}

#[derive(Clone, Debug)]
struct ChronLine {
    spans: Vec<ChronSpan>,
    first: bool,
}

/// Kronik satırını `width` genişliğine sarar ve aktör adlarını tıklanabilir aralık olarak işaretler.
fn wrap_chronicle(text: &str, actors: &[ChronicleActor], size: u16, width: f32) -> Vec<ChronLine> {
    let clean = font::strip_ids(text);
    // Önce metindeki aktör adlarının byte aralıklarını bul (uzun ad önce, çakışmasız).
    let mut sorted_actors: Vec<&ChronicleActor> = actors.iter().filter(|a| !a.name.is_empty()).collect();
    sorted_actors.sort_by(|a, b| b.name.len().cmp(&a.name.len()));
    let mut marks: Vec<Option<u32>> = vec![None; clean.len()];
    for a in &sorted_actors {
        let shared_name = sorted_actors.iter().filter(|o| o.name == a.name).count() > 1;
        let mut search_from = 0;
        while let Some(rel) = clean[search_from..].find(&a.name) {
            let start = search_from + rel;
            let end = start + a.name.len();
            if marks[start..end].iter().all(Option::is_none) {
                for m in &mut marks[start..end] {
                    *m = Some(a.id);
                }
                if shared_name {
                    break;
                }
            }
            search_from = end;
        }
    }
    // Kelime kelime böl (her kelimenin aktör etiketi varsa koru).
    let mut words: Vec<(&str, Option<u32>)> = Vec::new();
    let bytes = clean.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let start = i;
        while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let word = &clean[start..i];
        // Noktalama işaretini aktör adının dışında tut (ör. "Efe Güneş'in" veya "Efe Güneş,").
        let actor = marks[start..i].iter().copied().flatten().next();
        words.push((word, actor));
    }

    let mut raw_lines: Vec<Vec<(String, Option<u32>)>> = Vec::new();
    let mut cur: Vec<(String, Option<u32>)> = Vec::new();
    let mut cur_w = 0.0_f32;
    let space_w = font::measure(" ", size);
    for (word, actor) in words {
        let ww = font::measure(word, size);
        let add_w = if cur.is_empty() { ww } else { space_w + ww };
        if !cur.is_empty() && cur_w + add_w > width {
            raw_lines.push(std::mem::take(&mut cur));
            cur_w = 0.0;
        }
        if !cur.is_empty() {
            let prev_actor = cur.last().and_then(|(_, a)| *a);
            let sp_actor = if prev_actor.is_some() && prev_actor == actor {
                actor
            } else {
                None
            };
            cur.push((" ".to_owned(), sp_actor));
            cur_w += space_w;
        }
        cur.push((word.to_owned(), actor));
        cur_w += ww;
    }
    if !cur.is_empty() {
        raw_lines.push(cur);
    }
    if raw_lines.is_empty() {
        raw_lines.push(vec![(clean, None)]);
    }

    raw_lines
        .into_iter()
        .enumerate()
        .map(|(li, tokens)| {
            // Ardışık aynı actor_id'li parçaları birleştir.
            let mut merged: Vec<(String, Option<u32>)> = Vec::new();
            for (t, a) in tokens {
                if let Some(last) = merged.last_mut() {
                    if last.1 == a {
                        last.0.push_str(&t);
                        continue;
                    }
                }
                merged.push((t, a));
            }
            let mut x = 0.0_f32;
            let spans = merged
                .into_iter()
                .map(|(t, a)| {
                    let w = font::measure(&t, size);
                    let sp = ChronSpan {
                        text: t,
                        actor: a,
                        x,
                        w,
                    };
                    x += w;
                    sp
                })
                .collect();
            ChronLine {
                spans,
                first: li == 0,
            }
        })
        .collect()
}

fn chron_hdr_h() -> f32 {
    (9. * font::pixel_scale(16) + 22.).max(40.)
}
fn chron_first_y(r: Rect) -> f32 {
    r.y + chron_hdr_h() + (9. * font::pixel_scale(17) - 3.).max(15.)
}
fn hud_chronicle_lines(size: Vec2, entries: &[ChronicleItem]) -> (Rect, Vec<ChronLine>) {
    let w = (size.x - 430.).clamp(420., 620.).min(size.x - 32.);
    let mut blocks: Vec<Vec<ChronLine>> = Vec::new();
    let mut total = 0usize;
    for entry in entries.iter().rev() {
        let mut parts = wrap_chronicle(&entry.text, &entry.actors, 17, w - 53.);
        if blocks.is_empty() && parts.len() > 4 {
            parts.truncate(4);
        }
        if !blocks.is_empty() && total + parts.len() > 4 {
            break;
        }
        total += parts.len();
        blocks.push(parts);
        if total >= 4 {
            break;
        }
    }
    let mut shown = Vec::with_capacity(total);
    for mut block in blocks.into_iter().rev() {
        shown.append(&mut block);
    }
    let r = chronicle_rect(size, shown.len().max(1));
    (r, shown)
}

/// Alt soldaki kronik kutusunda tıklanan kişi kimliğini döner.
pub fn chronicle_actor_at(size: Vec2, entries: &[ChronicleItem], mouse: Vec2) -> Option<u32> {
    let (r, shown) = hud_chronicle_lines(size, entries);
    if !r.contains(mouse) {
        return None;
    }
    let rh = chron_row_h();
    let y0 = chron_first_y(r);
    let hit_top = 9. * font::pixel_scale(17);
    for (i, line) in shown.iter().enumerate() {
        let y_base = y0 + rh * i as f32;
        if mouse.y >= y_base - hit_top && mouse.y <= y_base + 5. {
            for sp in &line.spans {
                if let Some(id) = sp.actor {
                    let sx = r.x + 33. + sp.x;
                    if mouse.x >= sx - 2. && mouse.x <= sx + sp.w + 2. {
                        return Some(id);
                    }
                }
            }
        }
    }
    None
}

fn big_chron_per(r: Rect) -> usize {
    let foot_h = (11. * font::pixel_scale(14) + 18.).max(28.);
    let avail = (r.h - chron_hdr_h() - foot_h - 6.).max(chron_row_h());
    ((avail / chron_row_h()).floor() as usize).max(1)
}

/// Tam kronik penceresinde tıklanan kişi kimliğini döner.
pub fn big_chronicle_actor_at(
    size: Vec2,
    entries: &[ChronicleItem],
    scroll: usize,
    mouse: Vec2,
) -> Option<u32> {
    let r = chronicle_big_rect(size);
    if !r.contains(mouse) {
        return None;
    }
    let rh = chron_row_h();
    let per = big_chron_per(r);
    let lines: Vec<ChronLine> = entries
        .iter()
        .flat_map(|e| wrap_chronicle(&e.text, &e.actors, 17, r.w - 53.))
        .collect();
    let start = scroll.min(lines.len().saturating_sub(1));
    let y0 = chron_first_y(r) + 3.;
    let hit_top = 9. * font::pixel_scale(17);
    for (i, line) in lines.iter().skip(start).take(per).enumerate() {
        let y_base = y0 + rh * i as f32;
        if mouse.y >= y_base - hit_top && mouse.y <= y_base + 5. {
            for sp in &line.spans {
                if let Some(id) = sp.actor {
                    let sx = r.x + 33. + sp.x;
                    if mouse.x >= sx - 2. && mouse.x <= sx + sp.w + 2. {
                        return Some(id);
                    }
                }
            }
        }
    }
    None
}

/// Tam kronik penceresinde tıklanan satırın kayıt dizini ("Neden?" için).
pub fn big_chronicle_entry_at(
    size: Vec2,
    entries: &[ChronicleItem],
    scroll: usize,
    mouse: Vec2,
) -> Option<usize> {
    let r = chronicle_big_rect(size);
    if !r.contains(mouse) || mouse.y < r.y + chron_hdr_h() {
        return None;
    }
    let rh = chron_row_h();
    let per = big_chron_per(r);
    let owners: Vec<usize> = entries
        .iter()
        .enumerate()
        .flat_map(|(k, e)| {
            std::iter::repeat(k).take(wrap_chronicle(&e.text, &e.actors, 17, r.w - 53.).len())
        })
        .collect();
    let start = scroll.min(owners.len().saturating_sub(1));
    let y0 = chron_first_y(r) + 3.;
    let row = ((mouse.y - (y0 - 9. * font::pixel_scale(17))) / rh).floor();
    if row < 0. || row as usize >= per {
        return None;
    }
    owners.get(start + row as usize).copied()
}

/// Alt soldaki kronik kutusunda tıklanan satırın kayıt dizini.
pub fn chronicle_entry_at(size: Vec2, entries: &[ChronicleItem], mouse: Vec2) -> Option<usize> {
    let w = (size.x - 430.).clamp(420., 620.).min(size.x - 32.);
    let mut owners: Vec<usize> = Vec::new();
    let mut total = 0usize;
    for (k, entry) in entries.iter().enumerate().rev() {
        let mut n = wrap_chronicle(&entry.text, &entry.actors, 17, w - 53.).len();
        if owners.is_empty() && n > 4 {
            n = 4;
        }
        if !owners.is_empty() && total + n > 4 {
            break;
        }
        total += n;
        let mut block = vec![k; n];
        block.append(&mut owners);
        owners = block;
        if total >= 4 {
            break;
        }
    }
    let r = chronicle_rect(size, owners.len().max(1));
    if !r.contains(mouse) {
        return None;
    }
    let rh = chron_row_h();
    let y0 = chron_first_y(r);
    let row = ((mouse.y - (y0 - 9. * font::pixel_scale(17))) / rh).floor();
    if row < 0. {
        return None;
    }
    owners.get(row as usize).copied()
}

pub fn big_chronicle_close_at(size: Vec2, mouse: Vec2) -> bool {
    let r = chronicle_big_rect(size);
    (close_btn_rect(r).contains(mouse) || (mouse.x > r.right() - 40. && mouse.y < r.y + 38.))
        && r.contains(mouse)
}

fn chron_row_h() -> f32 {
    (9. * font::pixel_scale(17) + 2.).max(20.)
}
pub fn chronicle_rect(size: Vec2, rows: usize) -> Rect {
    let rh = chron_row_h();
    let hdr = chron_hdr_h();
    let h = hdr + 13. + rows.min(4) as f32 * rh;
    let w = (size.x - 430.).clamp(420., 620.).min(size.x - 32.);
    Rect::new(16., size.y - h - (footer_height() + 13.), w, h)
}

/// Kartta tıklanan satırın hedef kişi kimliği (aile / yakın arkadaşlar / güven listesi).
pub fn card_target_at(
    size: Vec2,
    details: &Details,
    tab: CardTab,
    scroll: usize,
    mouse: Vec2,
) -> Option<u32> {
    let vp = card_viewport(size);
    if !vp.contains(mouse) {
        return None;
    }
    let items = build_card_items(details, tab, size);
    let mut y = vp.y;
    for item in items.iter().skip(scroll) {
        let h = item.height();
        if y + h > vp.bottom() + 2. {
            break;
        }
        if mouse.y >= y && mouse.y < y + h {
            return item.target();
        }
        y += h;
    }
    None
}

fn text_at(text: &str, x: f32, y: f32, size: f32, c: Color) {
    font::draw(text, x, y, size as u16, c);
}

/// Sağa taşmayı önlemek için metni "..." ile kısaltır (ölçekli genişliğe göre).
fn fit_ellipsis(text: &str, size: u16, max_w: f32) -> String {
    if font::measure(text, size) <= max_w {
        return text.to_owned();
    }
    let mut out = String::new();
    for ch in text.chars() {
        let probe = format!("{out}{ch}...");
        if font::measure(&probe, size) > max_w {
            break;
        }
        out.push(ch);
    }
    if out.is_empty() {
        "...".to_owned()
    } else {
        out + "..."
    }
}
pub(crate) fn draw_bar(x: f32, y: f32, w: f32, h: f32, v: f32, col: Color) {
    let v = v.clamp(0., 1.);
    draw_rectangle(x, y, w, h, BAR_BG);
    draw_rectangle_lines(x, y, w, h, 1., Color::new(0.32, 0.25, 0.30, 0.9));
    let fill_w = ((w - 2.) * v).round();
    if fill_w > 0. {
        draw_rectangle(x + 1., y + 1., fill_w, (h - 2.).max(1.), col);
        if h >= 6. {
            draw_rectangle(
                x + 1.,
                y + 1.,
                fill_w,
                1.,
                Color::new(
                    (col.r + 0.16).min(1.),
                    (col.g + 0.16).min(1.),
                    (col.b + 0.16).min(1.),
                    0.85,
                ),
            );
        }
    }
}
pub(crate) fn draw_pill(r: Rect, bg: Color, border: Color, label: &str, fs: u16, fg: Color) {
    draw_rectangle(r.x, r.y, r.w, r.h, bg);
    draw_rectangle(r.x + 1., r.y + 1., (r.w - 2.).max(0.), 1., Color::new(1., 0.95, 0.86, 0.14));
    draw_rectangle_lines(r.x, r.y, r.w, r.h, 1., border);
    let fitted = shorten(label, fs, (r.w - 6.).max(8.));
    let lw = font::measure(&fitted, fs);
    let ty = font::centered_baseline(r, &fitted, fs);
    text_at(&fitted, r.x + (r.w - lw) * 0.5, ty, f32::from(fs), fg);
}
pub(crate) fn close_btn_rect(r: Rect) -> Rect {
    let sz = (9. * font::pixel_scale(17) + 6.).ceil().max(22.);
    Rect::new(r.right() - sz - 10., r.y + 9., sz, sz)
}
pub(crate) fn draw_close_btn(r: Rect, mouse: Vec2) {
    let br = close_btn_rect(r);
    let hov = br.contains(mouse);
    draw_rectangle(
        br.x,
        br.y,
        br.w,
        br.h,
        if hov { NEG } else { Color::new(0.26, 0.20, 0.28, 0.9) },
    );
    draw_rectangle_lines(
        br.x,
        br.y,
        br.w,
        br.h,
        1.,
        if hov { PAPER } else { Color::new(0.48, 0.36, 0.34, 0.85) },
    );
    let xw = font::measure("×", 17);
    text_at(
        "×",
        br.x + (br.w - xw) / 2.,
        font::centered_baseline(br, "×", 17),
        17.,
        if hov { Color::new(0.16, 0.12, 0.16, 1.) } else { MUTED },
    );
}
fn caption(text: &str, x: f32, y: f32) {
    text_at(text, x, y, 16., GOLD_TEXT);
}
fn line(x: f32, y: f32, w: f32) {
    draw_rectangle(x, y, w, 1., Color::new(0.50, 0.35, 0.30, 1.));
}
fn shorten(s: &str, size: u16, width: f32) -> String {
    if font::measure(s, size) <= width {
        return s.to_owned();
    }
    let mut s = s.to_owned();
    while !s.is_empty() {
        s.pop();
        if font::measure(&s, size) + font::measure("…", size) <= width {
            break;
        }
    }
    s.push('…');
    s
}

/// Kelime bazında satır kaydırma; panel genişliğine sığmayan metni böler.
pub fn wrap(text: &str, size: u16, width: f32) -> Vec<String> {
    if font::measure(text, size) <= width {
        return vec![text.to_owned()];
    }
    let mut lines = Vec::new();
    let mut cur = String::new();
    for word in text.split_whitespace() {
        if font::measure(word, size) > width {
            if !cur.is_empty() {
                lines.push(std::mem::take(&mut cur));
            }
            let mut part = String::new();
            for c in word.chars() {
                let t = format!("{part}{c}");
                if font::measure(&t, size) <= width {
                    part = t;
                } else {
                    if !part.is_empty() {
                        lines.push(std::mem::take(&mut part));
                    }
                    part = c.to_string();
                }
            }
            cur = part;
            continue;
        }
        let t = if cur.is_empty() {
            word.to_owned()
        } else {
            format!("{cur} {word}")
        };
        if font::measure(&t, size) <= width {
            cur = t;
        } else {
            lines.push(std::mem::take(&mut cur));
            cur = word.to_owned();
        }
    }
    if !cur.is_empty() {
        lines.push(cur);
    }
    if lines.is_empty() {
        lines.push(text.to_owned());
    }
    lines
}

fn draw_need_icon(icon: NeedIcon, x: f32, y: f32) {
    let px = |dx: f32, dy: f32, w: f32, h: f32, c: Color| {
        draw_rectangle(x + dx * 2., y + dy * 2., w * 2., h * 2., c);
    };
    match icon {
        NeedIcon::Food => {
            // Somun ekmek
            px(1., 2., 5., 3., Color::from_rgba(212, 152, 93, 255));
            px(2., 1., 3., 1., Color::from_rgba(236, 192, 106, 255));
            px(1., 4., 5., 1., Color::from_rgba(142, 88, 66, 255));
        }
        NeedIcon::Energy => {
            // Yıldırım / enerji
            px(3., 0., 2., 2., GOLD_TEXT);
            px(2., 2., 3., 1., Color::from_rgba(255, 226, 139, 255));
            px(3., 3., 2., 2., GOLD_TEXT);
            px(2., 5., 2., 1., Color::from_rgba(249, 166, 78, 255));
        }
        NeedIcon::Social => {
            // Konuşma balonu
            px(1., 1., 5., 4., PAPER);
            px(2., 2., 1., 1., CARD_BG);
            px(4., 2., 1., 1., CARD_BG);
            px(2., 5., 1., 1., PAPER);
        }
        NeedIcon::Warmth => {
            // Sıcak alev
            px(2., 1., 2., 4., Color::from_rgba(249, 166, 78, 255));
            px(1., 3., 4., 2., Color::from_rgba(204, 107, 85, 255));
            px(3., 2., 1., 2., Color::from_rgba(255, 226, 139, 255));
        }
        NeedIcon::Health => {
            // Şifa haçı
            px(2., 0., 2., 6., Color::from_rgba(237, 139, 106, 255));
            px(0., 2., 6., 2., Color::from_rgba(237, 139, 106, 255));
            px(2., 2., 2., 2., Color::from_rgba(246, 171, 176, 255));
        }
        NeedIcon::Status => {
            // Altın taç / saygınlık
            px(0., 2., 1., 3., GOLD_TEXT);
            px(2., 1., 2., 4., GOLD_TEXT);
            px(5., 2., 1., 3., GOLD_TEXT);
            px(0., 4., 6., 1., Color::from_rgba(255, 226, 139, 255));
        }
        NeedIcon::Belonging => {
            // Kalp / aidiyet
            px(1., 1., 2., 2., Color::from_rgba(237, 139, 106, 255));
            px(4., 1., 2., 2., Color::from_rgba(237, 139, 106, 255));
            px(1., 2., 5., 2., Color::from_rgba(246, 171, 176, 255));
            px(2., 4., 3., 1., Color::from_rgba(237, 139, 106, 255));
            px(3., 5., 1., 1., Color::from_rgba(172, 81, 77, 255));
        }
        NeedIcon::Safety => {
            // Kalkan / güvenlik
            px(1., 0., 4., 4., Color::from_rgba(67, 139, 149, 255));
            px(2., 4., 2., 2., Color::from_rgba(55, 117, 139, 255));
            px(2., 1., 2., 2., Color::from_rgba(171, 188, 202, 255));
        }
        NeedIcon::Meaning => {
            // Yıldız / kandil anlam
            px(3., 0., 1., 6., GOLD_TEXT);
            px(0., 3., 7., 1., GOLD_TEXT);
            px(2., 2., 3., 3., Color::from_rgba(255, 226, 139, 255));
        }
        NeedIcon::Fun => {
            // Müzik notası / eğlence
            px(2., 1., 4., 1., Color::from_rgba(186, 153, 187, 255));
            px(2., 1., 1., 4., Color::from_rgba(186, 153, 187, 255));
            px(5., 1., 1., 4., Color::from_rgba(186, 153, 187, 255));
            px(1., 4., 2., 2., Color::from_rgba(246, 171, 176, 255));
            px(4., 4., 2., 2., Color::from_rgba(246, 171, 176, 255));
        }
        NeedIcon::Hygiene => {
            // Su damlası / hijyen
            px(3., 0., 1., 2., Color::from_rgba(145, 193, 180, 255));
            px(2., 2., 3., 3., TEAL);
            px(1., 3., 5., 2., TEAL);
            px(2., 3., 1., 1., Color::from_rgba(246, 245, 232, 255));
        }
    }
}

fn bar_color(v: f32) -> Color {
    if v >= 0.65 {
        POS
    } else if v >= 0.35 {
        GOLD_TEXT
    } else {
        NEG
    }
}

fn weather_icon(weather: Weather, is_night: bool, x: f32, y: f32) {
    let block = |dx, dy, w, h, c| draw_rectangle(x + dx, y + dy, w, h, c);
    if weather == Weather::Clear {
        if is_night {
            let moon = Color::new(0.86, 0.89, 0.96, 1.);
            block(7., 4., 9., 3., moon);
            block(5., 7., 5., 10., moon);
            block(7., 17., 9., 3., moon);
            block(14., 6., 3., 2., moon);
            block(14., 16., 3., 2., moon);
            block(19., 4., 2., 2., GOLD_TEXT);
            block(21., 11., 2., 2., moon);
            return;
        }
        block(6., 6., 12., 12., GOLD_TEXT);
        block(8., 4., 8., 16., GOLD_TEXT);
        block(0., 11., 3., 2., GOLD_TEXT);
        block(21., 11., 3., 2., GOLD_TEXT);
        block(11., 0., 2., 3., GOLD_TEXT);
        block(11., 21., 2., 3., GOLD_TEXT);
        return;
    }
    block(2., 8., 21., 8., MUTED);
    block(7., 5., 12., 6., PAPER);
    block(4., 8., 17., 4., PAPER);
    let blue = Color::new(0.47, 0.72, 0.81, 1.);
    match weather {
        Weather::Rain | Weather::Storm => {
            for i in 0..3 {
                block(4. + i as f32 * 6., 18., 2., 5., blue);
            }
            if weather == Weather::Storm {
                block(11., 15., 4., 7., GOLD_TEXT);
            }
        }
        Weather::Snow => {
            for i in 0..3 {
                block(4. + i as f32 * 6., 18. + (i % 2) as f32 * 4., 3., 3., PAPER);
            }
        }
        Weather::Fog => {
            block(1., 18., 21., 2., blue);
            block(7., 22., 15., 2., MUTED);
        }
        _ => {}
    }
}

/// Harita kipi açıklaması: üst çubuğun altında ortada küçük kutu (kip adı + renk ölçeği / ilk soylar).
pub fn draw_lens_legend(size: Vec2, top: f32, lens: crate::lens::Lens, data: Option<&crate::lens::LensData>) {
    use crate::lens::Lens;
    if lens == Lens::Off {
        return;
    }
    let title = format!("Harita kipi: {}  (K: sonraki)", lens.label());
    let (lo, hi) = lens.legend();
    let tw = font::measure(&title, 14);
    let bar_w = 140.;
    let lw = font::measure(lo, 13);
    let hw = font::measure(hi, 13);
    let lineage_items = data.map(|d| d.lineage_legend.as_slice()).unwrap_or(&[]);
    let row2 = if lens.is_categorical() && !lineage_items.is_empty() {
        lineage_items
            .iter()
            .map(|(nm, _)| 14. + font::measure(nm, 12) + 10.)
            .sum::<f32>()
    } else if lens.is_categorical() {
        lw + 12. * 13. + 8.
    } else {
        lw + bar_w + hw + 16.
    };
    let w = (tw.max(row2) + 24.).min(size.x - 16.);
    let r = Rect::new(((size.x - w) / 2.).round(), top, w, 46.);
    draw_rectangle(r.x, r.y, r.w, r.h, Color::new(0.14, 0.11, 0.16, 0.92));
    draw_rectangle_lines(r.x, r.y, r.w, r.h, 1., GOLD_TEXT);
    text_at(&title, r.x + 12., r.y + 17., 14., GOLD_TEXT);
    let y = r.y + 26.;
    if lens.is_categorical() && !lineage_items.is_empty() {
        let mut x = r.x + 12.;
        for (nm, c) in lineage_items {
            let need = 14. + font::measure(nm, 12) + 10.;
            if x + need > r.x + r.w - 6. {
                break;
            }
            draw_rectangle(x, y + 1., 10., 10., *c);
            text_at(nm, x + 13., y + 10., 12., PAPER);
            x += need;
        }
    } else {
        text_at(lo, r.x + 12., y + 11., 13., PAPER);
        let bx = r.x + 12. + lw + 8.;
        if lens.is_categorical() {
            for g in 0..12u32 {
                let c = crate::lens::palette_color(g as usize);
                draw_rectangle(bx + g as f32 * 13., y + 1., 10., 10., c);
            }
        } else {
            let steps = 28;
            for i in 0..steps {
                let c = crate::lens::scale_color(i as f32 / (steps - 1) as f32);
                draw_rectangle(bx + i as f32 * bar_w / steps as f32, y + 1., bar_w / steps as f32 + 0.5, 11., c);
            }
            text_at(hi, bx + bar_w + 8., y + 11., 13., PAPER);
        }
    }
}

/// İmleç yakınında 2 satırlı, ekran sınırlarına kırpılmış bilgi balonu.
pub fn draw_hover_tooltip(size: Vec2, mouse: Vec2, line1: &str, line2: &str) {
    let l1 = shorten(line1, 14, 240.);
    let l2 = shorten(line2, 13, 240.);
    let w = (font::measure(&l1, 14).max(font::measure(&l2, 13)) + 16.).clamp(80., 264.);
    let h = 38.;
    let mut x = mouse.x + 14.;
    let mut y = mouse.y + 14.;
    if x + w > size.x - 8. {
        x = (mouse.x - w - 10.).max(8.);
    }
    if y + h > size.y - footer_height() - 8. {
        y = (mouse.y - h - 10.).max(8.);
    }
    let r = Rect::new(x.floor(), y.floor(), w.ceil(), h);
    draw_rectangle(r.x, r.y, r.w, r.h, Color::new(0.11, 0.09, 0.14, 0.94));
    draw_rectangle_lines(r.x, r.y, r.w, r.h, 1., Color::new(0.76, 0.60, 0.36, 0.95));
    text_at(&l1, r.x + 8., r.y + 15., 14., GOLD_TEXT);
    text_at(&l2, r.x + 8., r.y + 30., 13., PAPER);
}

/// Önemli kronik olayı için tıklanabilir 5 saniyelik bildirim şeridi konumu.
pub fn toast_rect(
    size: Vec2,
    has_player_hud: bool,
    has_card: bool,
    top: f32,
    msg: &str,
) -> Option<Rect> {
    let left_limit = if has_player_hud {
        crate::player_ui::player_hud_rect(size, false, 0).right() + 8.
    } else {
        16.
    };
    let right_limit = if has_card {
        card_rect(size).x - 12.
    } else {
        size.x - 16.
    };
    let max_w = right_limit - left_limit;
    if max_w < 200. {
        return None;
    }
    let w = (font::measure(msg, 13) + 26.).clamp(180., max_w.min(520.));
    let x = left_limit + ((max_w - w) * 0.5).max(0.);
    Some(Rect::new(x.floor(), top.floor(), w.ceil(), 26.))
}

pub fn draw_toast_pill(r: Rect, msg: &str, hovered: bool) {
    let bg = if hovered {
        Color::new(0.24, 0.18, 0.22, 0.96)
    } else {
        Color::new(0.14, 0.11, 0.16, 0.93)
    };
    let border = if hovered {
        GOLD_TEXT
    } else {
        Color::new(0.78, 0.60, 0.36, 0.90)
    };
    let shown = shorten(msg, 13, (r.w - 20.).max(40.));
    draw_pill(r, bg, border, &shown, 13, PAPER);
}

pub fn draw_vignette(size: Vec2, dark: f32) {
    let a = 0.08 + dark * 0.10;
    let strip = (size.x.min(size.y) * 0.065).round().clamp(24., 64.);
    for step in 0..3 {
        let t = 1. - step as f32 / 3.;
        let w = (strip * (1. - step as f32 * 0.30)).floor();
        let col = Color::new(0.05, 0.04, 0.08, a * t * 0.55);
        draw_rectangle(0., 0., size.x, w, col);
        draw_rectangle(0., size.y - w, size.x, w, col);
        draw_rectangle(0., 0., w, size.y, col);
        draw_rectangle(size.x - w, 0., w, size.y, col);
    }
}

pub struct Hud<'a> {
    pub atlas: &'a Atlas,
    pub snapshot: &'a Snapshot,
    pub size: Vec2,
    pub speed: usize,
    pub zoom: u32,
    pub selected: Option<&'a PersonView>,
    pub possessed: Option<u32>,
    pub has_player_hud: bool,
    pub details: &'a Details,
    pub card_tab: CardTab,
    pub card_scroll: usize,
    pub stats: Option<&'a [StatsDay]>,
    pub stats_tab: StatsTab,
    /// Sıralamalar sekmesi: gerçek kişi/hane listesi ve seçili kapsam/ölçüt/yön.
    pub ranking: Option<(&'a RankedList, RankQuery)>,
    pub town: Option<TownStats>,
    pub demo_stats: bool,
    pub chronicle: bool,
    pub chronicle_entries: &'a [ChronicleItem],
    pub big_chronicle: Option<(&'a [ChronicleItem], usize)>,
    pub archive_status: Option<(usize, usize, u64)>,
    pub away: Option<(&'a AwayInfo, usize)>,
    pub mouse: Vec2,
    pub watch: bool,
    pub subtitle: Option<&'a str>,
}
pub fn top_bar_rect(size: Vec2, watch: bool) -> Rect {
    let spd = speed_bar_rect(size);
    let max_w = (spd.x - 24.).max(140.);
    let left_w = (25. + font::measure("KASABA ARENASI", 16) + 14.).max(202.);
    let yr_w = font::measure("Yıl 99", 17);
    let s_w = font::measure("Sonbahar", 13) + 16.;
    let g_w = font::measure("Gün 60", 17);
    let w_w = 30. + font::measure("23:59  ·  Fırtına", 18);
    let live_w = if watch { font::measure("CANLI", 13) + 24. } else { 0. };
    let right_w = (yr_w + 8. + s_w + 8. + g_w + live_w + 18.).max(w_w + 18.).max(336.);
    let desired = (left_w + 14. + right_w).max(552.);
    Rect::new(16., 16., desired.min(max_w), top_bar_height())
}
impl Hud<'_> {
    pub fn draw(&self) {
        let Self {
            atlas,
            snapshot: s,
            size,
            speed,
            zoom,
            selected,
            possessed,
            has_player_hud,
            details,
            card_tab,
            card_scroll,
            stats,
            stats_tab,
            ranking,
            demo_stats,
            chronicle,
            big_chronicle,
            away,
            mouse,
            watch,
            ..
        } = *self;
        let top_r = top_bar_rect(size, watch);
        atlas.panel(top_r);
        draw_rectangle(top_r.x + 6., top_r.y + 6., top_r.w - 12., 2., Color::new(0.93, 0.76, 0.45, 0.55));
        let s_row1 = font::pixel_scale(16).max(font::pixel_scale(17));
        let s_row2 = font::pixel_scale(21).max(font::pixel_scale(18));
        let pill_h = (9. * font::pixel_scale(13) + 4.).ceil().max(20.);
        let row1_h = (9. * s_row1 + 4.).max(pill_h);
        let row1_rect = Rect::new(top_r.x, top_r.y + 8., top_r.w, row1_h);
        let row2_y = (row1_rect.bottom() + 4. + 9. * s_row2).min(top_r.bottom() - 13.);
        let left_w = ((25. + font::measure("KASABA ARENASI", 16) + 12.).max(202.))
            .min(top_r.w * 0.45);
        let div_x = (top_r.x + left_w).floor();
        draw_rectangle(29., row1_rect.y + ((row1_h - 6.) * 0.5).floor(), 6., 6., GOLD_TEXT);
        draw_rectangle(31., row1_rect.y + ((row1_h - 2.) * 0.5).floor(), 2., 2., Color::new(1., 0.96, 0.80, 1.));
        let title_s = shorten("KASABA ARENASI", 16, (div_x - 46.).max(40.));
        caption(&title_s, 41., font::centered_baseline(row1_rect, &title_s, 16));
        let pop_s = shorten(&format!("{} kişi", s.people.len()), 21, (div_x - 36.).max(36.));
        text_at(&pop_s, 30., row2_y, 21., PAPER);
        let sick_cnt = s
            .people
            .iter()
            .filter(|p| p.activity == kb_core::Activity::Sick)
            .count();
        if sick_cnt > 0 {
            let sx = 36. + font::measure(&pop_s, 21);
            let sick_lbl = format!("{sick_cnt} hasta");
            let sw = font::measure(&sick_lbl, 13) + 12.;
            let sp_h = (9. * font::pixel_scale(13) + 4.).ceil().max(19.);
            if sx + sw < div_x - 6. {
                draw_pill(
                    Rect::new(sx, (row2_y - sp_h + 2.).max(row1_rect.bottom() + 1.), sw, sp_h),
                    Color::new(0.42, 0.20, 0.22, 0.95),
                    NEG,
                    &sick_lbl,
                    13,
                    PAPER,
                );
            }
        }
        draw_rectangle(div_x, top_r.y + 9., 1., top_r.h - 19., Color::new(0.50, 0.35, 0.30, 0.85));
        let rx = div_x + 14.;
        let minute = s.minute_of_day();
        let seasons = ["Bahar", "Yaz", "Sonbahar", "Kış"];
        let season_cols = [
            Color::from_rgba(128, 178, 92, 255),
            Color::from_rgba(224, 172, 72, 255),
            Color::from_rgba(216, 118, 72, 255),
            Color::from_rgba(116, 178, 198, 255),
        ];
        let weathers = ["Açık", "Bulutlu", "Yağmur", "Fırtına", "Kar", "Sis"];
        let yr_s = shorten(&format!("Yıl {}", s.year() + 1), 17, (top_r.right() - 10. - rx).max(24.));
        let row1_ty = font::centered_baseline(row1_rect, &yr_s, 17);
        text_at(&yr_s, rx, row1_ty, 17., PAPER);
        let yr_w = font::measure(&yr_s, 17);
        let s_idx = (s.season() as usize).min(3);
        let s_lbl = seasons[s_idx];
        let sw = font::measure(s_lbl, 13) + 14.;
        let s_x = rx + yr_w + 8.;
        let s_avail = top_r.right() - 10. - s_x;
        let s_pill = Rect::new(
            s_x,
            row1_rect.y + ((row1_h - pill_h) * 0.5).floor(),
            sw.min(s_avail.max(0.)),
            pill_h,
        );
        if s_pill.w >= 28. {
            let sc = season_cols[s_idx];
            draw_pill(
                s_pill,
                Color::new(sc.r * 0.32, sc.g * 0.32, sc.b * 0.32, 0.95),
                sc,
                s_lbl,
                13,
                PAPER,
            );
        }
        let live_w = if watch { font::measure("CANLI", 13) + 16. } else { 0. };
        let day_in_year = s.day() % u64::from(kb_core::DAYS_PER_YEAR) + 1;
        let day_s = format!("Gün {:02}", day_in_year);
        let day_x = s_pill.right() + 8.;
        let day_max = (top_r.right() - 12. - live_w - day_x).max(0.);
        if s_pill.w >= 28. && day_max >= 24. {
            text_at(&shorten(&day_s, 17, day_max), day_x, row1_ty, 17., LINK);
        }

        let is_night = !(360..1200).contains(&minute);
        let wx_icon_y = (row2_y - 21.).max(row1_rect.bottom() + 1.);
        weather_icon(s.weather, is_night, rx, wx_icon_y);
        let wx_str = format!(
            "{:02}:{:02}  ·  {}",
            minute / 60,
            minute % 60,
            weathers[(s.weather as usize).min(weathers.len() - 1)]
        );
        let wx_max = top_r.right() - (rx + 30.) - 10.;
        if wx_max >= 16. {
            text_at(&shorten(&wx_str, 18, wx_max), rx + 30., row2_y, 18., PAPER);
        }
        // Gün içi solar ilerleme çubuğu
        let day_frac = (minute as f32 / kb_core::TICKS_PER_DAY as f32).clamp(0., 1.);
        let bar_w = (top_r.right() - 16. - rx).max(0.);
        let bar_y = top_r.bottom() - 8.;
        draw_rectangle(rx, bar_y, bar_w, 3., BAR_BG);
        draw_rectangle(
            rx,
            bar_y,
            (bar_w * day_frac).round(),
            3.,
            if is_night { TEAL } else { GOLD_TEXT },
        );
        if watch {
            let cw = font::measure("CANLI", 13) + 14.;
            draw_pill(
                Rect::new(
                    top_r.right() - cw - 12.,
                    row1_rect.y + ((row1_h - pill_h) * 0.5).floor(),
                    cw,
                    pill_h,
                ),
                Color::new(0.18, 0.34, 0.36, 0.95),
                TEAL,
                "CANLI",
                13,
                PAPER,
            );
        }
        if let Some(msg) = civic_banner_msg(s) {
            if let Some(br) = civic_banner_rect(size, has_player_hud, selected.is_some(), &msg) {
                atlas.panel(br);
                draw_rectangle(br.x + 6., br.y + 6., 3., br.h - 12., GOLD_TEXT);
                let fitted = shorten(&msg, 15, br.w - 30.);
                text_at(
                    &fitted,
                    br.x + 16.,
                    font::centered_baseline(br, &fitted, 15),
                    15.,
                    PAPER,
                );
            }
        }
        let spd_panel = speed_bar_rect(size);
        atlas.panel(spd_panel);
        if speed == 0 {
            draw_rectangle(spd_panel.x + 6., spd_panel.y + 6., spd_panel.w - 12., 2., NEG);
        }
        for (i, label) in LABELS.iter().enumerate() {
            let r = speed_rect(i, size);
            let active = if watch { i == 3 } else { i == speed };
            let hov = r.contains(mouse);
            let bg = if active {
                if i == 0 { NEG } else { GOLD_TEXT }
            } else if hov {
                Color::new(0.38, 0.30, 0.36, 1.)
            } else {
                Color::new(0.23, 0.19, 0.25, 1.)
            };
            let border = if active {
                PAPER
            } else if hov {
                GOLD_TEXT
            } else {
                Color::new(0.42, 0.32, 0.34, 0.85)
            };
            draw_rectangle(r.x, r.y, r.w, r.h, bg);
            draw_rectangle(r.x + 1., r.y + 1., r.w - 2., 1., Color::new(1., 0.96, 0.85, if active { 0.32 } else { 0.08 }));
            draw_rectangle_lines(r.x, r.y, r.w, r.h, 1., border);
            let w = font::measure(label, 19);
            text_at(
                label,
                r.x + (r.w - w) / 2.,
                font::centered_baseline(r, label, 19),
                19.,
                if active { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
            );
        }
        if let Some(p) = selected {
            draw_person_card(
                atlas,
                p,
                possessed,
                details,
                card_tab,
                card_scroll,
                size,
                mouse,
                possession_enabled(),
            );
        }
        if chronicle {
            let (r, shown) = hud_chronicle_lines(size, self.chronicle_entries);
            atlas.panel(r);
            let hdr_y = r.y + 9. * font::pixel_scale(16) + 7.;
            caption("KASABA KRONİĞİ  /  C", r.x + 20., hdr_y);
            line(r.x + 20., r.y + chron_hdr_h() - 6., r.w - 40.);
            let rh = chron_row_h();
            let y0 = chron_first_y(r);
            for (i, cl) in shown.iter().enumerate() {
                let y = y0 + rh * i as f32;
                if cl.first {
                    draw_rectangle(r.x + 21., y - 8., 4., 4., GOLD_TEXT);
                }
                let base_col = if i == shown.len() - 1 { PAPER } else { MUTED };
                draw_chronicle_spans(cl, r.x + 33., y, 17., base_col, mouse);
            }
        }
        if let Some(history) = stats {
            draw_stats(
                atlas,
                stats_rect(size),
                size,
                history,
                stats_tab,
                self.town.as_ref(),
                s.minute_of_day(),
                demo_stats,
                mouse,
                ranking,
            );
        }
        if let Some((entries, scroll)) = big_chronicle {
            draw_big_chronicle(
                atlas,
                chronicle_big_rect(size),
                size,
                entries,
                scroll,
                self.archive_status,
                mouse,
            );
        }
        if let Some(line_txt) = self.subtitle {
            let right = if selected.is_some() {
                card_rect(size).x - 12.
            } else {
                size.x - 20.
            };
            let left = 28.;
            let max_bw = (right - left).max(200.);
            let lines = wrap(line_txt, 17, max_bw - 28.);
            let shown_lines: Vec<String> = lines.into_iter().take(2).collect();
            let text_w = shown_lines
                .iter()
                .map(|l| font::measure(l, 17))
                .fold(0.0_f32, f32::max);
            let bw = (text_w + 28.).min(max_bw);
            let lh = (11. * font::pixel_scale(17) + 2.).max(20.);
            let bh = 12. + shown_lines.len() as f32 * lh;
            let r = Rect::new(
                left + (right - left - bw) / 2.,
                size.y - footer_height() - 14. - bh,
                bw,
                bh,
            );
            atlas.panel(r);
            for (li, ltxt) in shown_lines.iter().enumerate() {
                let row_r = Rect::new(r.x, r.y + 6. + li as f32 * lh, bw, lh);
                text_at(
                    ltxt,
                    r.x + (bw - font::measure(ltxt, 17)) / 2.,
                    font::centered_baseline(row_r, ltxt, 17),
                    17.,
                    PAPER,
                );
            }
        }
        let acts = footer_action_rects(size);
        let map_r = footer_map_rect(size);
        let footer_w = acts[0].2.x - 24.;
        if footer_w >= 88. {
            let hint_r = Rect::new(16., map_r.y, footer_w, map_r.h);
            atlas.panel(hint_r);
            let hint = shorten(
                if possessed.is_some() {
                    "P: bırak · Sağ tık: yürü/etkileş · WASD: adım · T: tutum · G: günlük · F: odakla"
                } else if possession_enabled() {
                    "Tekerlek/+−: yakınlaştır · Tıkla: seç/sürükle · 1-5: sekme"
                } else {
                    "Tekerlek/+−: yakınlaştır · Tıkla: kişiyi incele · 1-5: sekme"
                },
                15,
                (footer_w - 20.).max(20.),
            );
            text_at(&hint, 26., font::centered_baseline(hint_r, &hint, 15), 15., PAPER);
        }
        for (act, lbl, ar) in acts {
            let on = match act {
                FooterAction::Chronicle => big_chronicle.is_some(),
                FooterAction::Stories => away.is_some(),
                FooterAction::Stats => stats.is_some(),
                FooterAction::MapToggle => zoom == 1,
            };
            let hov = ar.contains(mouse);
            let bg = if on {
                GOLD_TEXT
            } else if hov {
                Color::new(0.36, 0.28, 0.34, 1.)
            } else {
                CARD_BG
            };
            let border = if on || hov { GOLD_TEXT } else { Color::new(0.48, 0.35, 0.32, 0.9) };
            let fg = if on { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER };
            draw_pill(ar, bg, border, lbl, 14, fg);
        }
        let (zminus, zplus) = zoom_button_rects(size);
        for (zr, zlbl) in [(zminus, "−"), (zplus, "+")] {
            let hov = zr.contains(mouse);
            draw_pill(
                zr,
                if hov { GOLD_TEXT } else { CARD_BG },
                if hov { GOLD_TEXT } else { Color::new(0.48, 0.35, 0.32, 0.9) },
                zlbl,
                16,
                if hov { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
            );
        }
        atlas.panel(map_r);
        let map_lbl = if footer_compact(size) {
            crate::zoom::zoom_label(zoom)
        } else {
            format!("HARİTA  {}", crate::zoom::zoom_label(zoom))
        };
        let mw = font::measure(&map_lbl, 15);
        text_at(
            &map_lbl,
            map_r.x + (map_r.w - mw) * 0.5,
            font::centered_baseline(map_r, &map_lbl, 15),
            15.,
            if zoom == 1 { GOLD_TEXT } else { PAPER },
        );
        if let Some((info, scroll)) = away {
            draw_away(atlas, away_rect(size), size, info, scroll, mouse);
        }
    }
}

#[allow(clippy::too_many_arguments)]
#[allow(clippy::too_many_arguments)]
fn draw_person_card(
    atlas: &Atlas,
    p: &PersonView,
    possessed: Option<u32>,
    details: &Details,
    tab: CardTab,
    scroll: usize,
    size: Vec2,
    mouse: Vec2,
    possession_ui: bool,
) {
    let r = card_rect(size);
    atlas.panel(r);
    let is_player = possessed == Some(p.id);
    if is_player {
        draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);
    }
    let s_cap = font::pixel_scale(16);
    let s_name = font::pixel_scale(23);
    let s_meta = font::pixel_scale(17);
    let s_act = font::pixel_scale(18);
    let s_cash = font::pixel_scale(15);
    let s_pill = font::pixel_scale(12);
    let vk = card_vscale();
    let cap_str = if details.demo {
        "KASABALI / DEMO"
    } else if is_player {
        "★ OYUNCU KARAKTERİ"
    } else {
        "KASABALI / TAKİP"
    };
    let close_r = close_btn_rect(r);
    let cap_y = r.y + 10. + 9. * s_cap;
    caption(&shorten(cap_str, 16, (close_r.x - (r.x + 18.) - 8.).max(60.)), r.x + 18., cap_y);
    draw_close_btn(r, mouse);
    let cap_div_y = (r.y + 34. * vk).max(cap_y + 6.);
    line(r.x + 16., cap_div_y, r.w - 32.);
    let name_y = cap_div_y + 4. + 9. * s_name;
    let name = shorten(&p.name, 23, r.w - 36.);
    text_at(&name, r.x + 18., name_y, 23., PAPER);
    let (box_y, btn_y, btn_h, tab_y, tab_h) = card_header_layout(size);
    draw_rectangle(r.x + 16., box_y, 66., 90., Color::new(0.46, 0.36, 0.34, 1.));
    draw_rectangle(r.x + 18., box_y + 2., 62., 86., Color::new(0.22, 0.18, 0.25, 1.));
    draw_rectangle(r.x + 31., box_y + 74., 36., 7., Color::new(0.14, 0.11, 0.16, 0.72));
    // Portre her zaman dik duruşla kutu içine ortalanır (uyurken bile çerçeveden taşmaz).
    let mut portrait_p = p.clone();
    if portrait_p.activity == kb_core::Activity::Sleeping {
        portrait_p.activity = kb_core::Activity::Idle;
    }
    draw_person(atlas, &portrait_p, vec2(r.x + 49., box_y + 78.), 0., WHITE, 3.);
    let x = r.x + 94.;
    let household = if details.household_label.is_empty() {
        format!("Hane {}", p.household + 1)
    } else {
        details.household_label.clone()
    };
    let meta_y = box_y + 2. + 9. * s_meta;
    let meta = shorten(&format!("Yaş {:.0} · {household}", p.age_years), 17, r.right() - x - 14.);
    text_at(&meta, x, meta_y, 17., PAPER);
    let act_y = meta_y + 4. + 9. * s_act;
    let act = match details.iq {
        Some(iq) => format!("{} · IQ {iq}", activity_label(p.activity)),
        None => activity_label(p.activity).to_owned(),
    };
    let act = shorten(&act, 18, r.right() - x - 14.);
    text_at(&act, x, act_y, 18., LINK);
    let cash_y = act_y + 4. + 9. * s_cash;
    let cash_header = match details.coins_cents {
        Some(c) => {
            let full = format!(
                "Kese {:.0} · Hane {:.0} akçe ({})",
                c as f64 / kb_core::KURUS_PER_AKCE as f64,
                details.home_coins_cents.unwrap_or(0) as f64 / kb_core::KURUS_PER_AKCE as f64,
                details.home_members.max(1)
            );
            shorten(&full, 15, r.right() - x - 14.)
        }
        None => format!("{:.0} akçe", p.wealth * kb_core::PRICE_TO_AKCE),
    };
    text_at(&cash_header, x, cash_y, 15., GOLD_TEXT);
    let pill_h = (9. * s_pill + 6.).ceil().max(20.);
    let pill_lbl = if p.indoors { "İÇ MEKÂN" } else { "DIŞARIDA" };
    let pill_w = (font::measure(pill_lbl, 12) + 16.).max(84.).min(r.right() - x - 14.);
    draw_pill(
        Rect::new(x, cash_y + 5., pill_w, pill_h),
        if p.indoors { Color::new(0.26, 0.22, 0.29, 0.95) } else { Color::new(0.20, 0.30, 0.23, 0.95) },
        if p.indoors { MUTED } else { POS },
        pill_lbl,
        12,
        if p.indoors { MUTED } else { PAPER },
    );

    // Oyuncu modu eylem çubuğu: Sahiplen / Bırak + Tutumlar / Etkileş.
    // Herkese açık WASM'da sahiplenme düğmesi hiç çizilmez; yalnız inceleme vardır.
    if !possession_ui {
        let ir = Rect::new(r.x + 16., btn_y, r.w - 32., btn_h);
        draw_pill(
            ir,
            BAR_BG,
            Color::new(0.38, 0.28, 0.28, 0.8),
            "İnceleme kipi · tıkla, oku, izle",
            14,
            MUTED,
        );
    } else if !details.demo {
        let pr = card_possess_rect(size);
        let phov = pr.contains(mouse);
        let pbg = if is_player {
            if phov { NEG } else { Color::new(0.42, 0.24, 0.26, 1.) }
        } else if phov {
            GOLD_TEXT
        } else {
            Color::new(0.36, 0.29, 0.22, 1.)
        };
        let plbl = if is_player { "Bırak (P)" } else { "★ Sahiplen (P)" };
        draw_pill(
            pr,
            pbg,
            if is_player { NEG } else { GOLD_TEXT },
            plbl,
            15,
            if phov { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
        );

        let sr = card_secondary_rect(size);
        let shov = sr.contains(mouse);
        let show_second = is_player || possessed.is_some();
        if show_second {
            let border = if is_player { GOLD_TEXT } else { TEAL };
            let slbl = if is_player { "Tutumlar (T)" } else { "Etkileş..." };
            draw_pill(
                sr,
                if shov { border } else { CARD_BG },
                border,
                slbl,
                15,
                if shov { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
            );
        } else {
            draw_pill(sr, BAR_BG, Color::new(0.38, 0.28, 0.28, 0.8), "P ile oyna", 14, MUTED);
        }
    } else {
        let dr = Rect::new(r.x + 16., btn_y, r.w - 32., btn_h);
        draw_pill(
            dr,
            CARD_BG,
            Color::new(0.38, 0.28, 0.28, 0.9),
            "Demo modu · sahiplenme canlı simülasyonda",
            14,
            MUTED,
        );
    }

    // 5 sekmeli çubuk: etiketler ölçülerek yerleştirilir, taşma olmaz.
    let tab_fs = card_tab_font_size(size);
    for (i, t) in CardTab::ALL.into_iter().enumerate() {
        let tr = card_tab_rect(size, i);
        let active = t == tab;
        let hovered = tr.contains(mouse);
        let bg = if active {
            GOLD_TEXT
        } else if hovered {
            Color::new(0.36, 0.28, 0.34, 1.)
        } else {
            CARD_BG
        };
        draw_rectangle(tr.x, tr.y, tr.w, tr.h, bg);
        if !active {
            draw_rectangle(tr.x, tr.bottom() - 1., tr.w, 1., Color::new(0.50, 0.38, 0.32, 1.));
        }
        let raw = card_tab_fitted_label(t, size);
        let lbl = shorten(raw, tab_fs, (tr.w - 6.).max(8.));
        let lw = font::measure(&lbl, tab_fs);
        text_at(
            &lbl,
            tr.x + (tr.w - lw) / 2.,
            font::centered_baseline(tr, &lbl, tab_fs),
            tab_fs as f32,
            if active { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
        );
    }
    line(r.x + 16., tab_y + tab_h + 4., r.w - 32.);

    let vp = card_viewport(size);
    let items = build_card_items(details, tab, size);
    let mut y = vp.y;
    let s14 = font::pixel_scale(14);
    let s15 = font::pixel_scale(15);
    let s16 = font::pixel_scale(16);
    for item in items.iter().skip(scroll) {
        let h = item.height();
        if y + h > vp.bottom() + 2. {
            break;
        }
        let row_r = Rect::new(vp.x, y, vp.w, h);
        let row_hover = row_r.contains(mouse);
        match item {
            CardItem::Header(title) => {
                let fitted = shorten(title, 15, vp.w);
                text_at(&fitted, vp.x, y + 9. * s15 + 1., 15., GOLD_TEXT);
                draw_rectangle(vp.x, y + h - 2., vp.w, 1., Color::new(0.38, 0.28, 0.28, 0.9));
            }
            CardItem::Hint(text) => {
                text_at(&shorten(text, 14, vp.w), vp.x, font::centered_baseline(row_r, text, 14), 14., MUTED);
            }
            CardItem::Text(text) => {
                text_at(&shorten(text, 16, vp.w - 4.), vp.x + 4., font::centered_baseline(row_r, text, 16), 16., PAPER);
            }
            CardItem::Link(text, _) => {
                if row_hover {
                    draw_rectangle(vp.x, y, vp.w, h - 1., Color::new(0.35, 0.27, 0.32, 0.85));
                }
                text_at(&shorten(text, 16, vp.w - 4.), vp.x + 4., font::centered_baseline(row_r, text, 16), 16., LINK);
            }
            CardItem::Need(icon, label, val) => {
                let v = val.clamp(0., 1.);
                draw_need_icon(*icon, vp.x + 1., y + ((h - 12.) * 0.5).max(1.));
                let ty = font::centered_baseline(row_r, label, 15);
                let pct_s = format!("%{}", (v * 100.).round() as u32);
                let pct_w = font::measure(&pct_s, 15);
                let lbl_col = (font::measure("Saygınlık", 15) + 26.).min(vp.w * 0.50);
                text_at(&shorten(label, 15, (lbl_col - 22.).max(30.)), vp.x + 20., ty, 15., PAPER);
                let bar_x = vp.x + lbl_col;
                let bar_w = (vp.right() - pct_w - 8. - bar_x).max(0.);
                if bar_w >= 18. {
                    draw_bar(bar_x, y + ((h - 11.) * 0.5).max(2.), bar_w, 11., v, bar_color(v));
                }
                text_at(&pct_s, vp.right() - pct_w, ty, 15., PAPER);
            }
            CardItem::Trait(t) => {
                let g = t.genome.clamp(0., 1.);
                let top_y = y + 9. * s15;
                if let (Some(pv), Some(dv)) = (t.personality, t.delta) {
                    let pv = pv.clamp(0., 1.);
                    let (arrow, col) = if dv >= 0.015 {
                        ("▲", POS)
                    } else if dv <= -0.015 {
                        ("▼", NEG)
                    } else {
                        ("·", MUTED)
                    };
                    let delta_s = format!("{arrow} genomdan {}", fmt_delta(dv));
                    let dw = font::measure(&delta_s, 14);
                    text_at(&shorten(t.label, 15, (vp.w - dw - 10.).max(40.)), vp.x + 2., top_y, 15., PAPER);
                    text_at(&delta_s, vp.right() - dw, top_y, 14., col);
                    let pct_s = format!("%{}", (pv * 100.).round() as u32);
                    let pw = font::measure(&pct_s, 14);
                    let bx = vp.x + 12.;
                    let bw = (vp.w - pw - 20.).max(40.);
                    let b1_y = top_y + 4.;
                    let row2_bot = y + h - 3.;
                    draw_rectangle(vp.x + 3., b1_y + 1., 5., 4., MUTED);
                    draw_bar(bx, b1_y, bw, 5., g, MUTED);
                    draw_rectangle(vp.x + 3., b1_y + 8., 5., 5., TEAL);
                    draw_bar(bx, b1_y + 6., bw, 8., pv, TEAL);
                    let gx = bx + (bw * g).round();
                    draw_rectangle(gx, b1_y + 5., 2., 9., PAPER);
                    let pct_y = (b1_y + 9. * s14).min(row2_bot);
                    text_at(&pct_s, vp.right() - pw, pct_y, 14., PAPER);
                } else {
                    let bio = "genom · biyolojik";
                    let biow = font::measure(bio, 14);
                    text_at(&shorten(t.label, 15, (vp.w - biow - 10.).max(40.)), vp.x + 2., top_y, 15., PAPER);
                    text_at(bio, vp.right() - biow, top_y, 14., MUTED);
                    let pct_s = format!("%{}", (g * 100.).round() as u32);
                    let pw = font::measure(&pct_s, 14);
                    let bx = vp.x + 12.;
                    let bw = (vp.w - pw - 20.).max(40.);
                    let b1_y = top_y + 6.;
                    let row2_bot = y + h - 3.;
                    draw_rectangle(vp.x + 3., b1_y + 1., 5., 5., POS);
                    draw_bar(bx, b1_y, bw, 8., g, POS);
                    let pct_y = (b1_y + 9. * s14).min(row2_bot);
                    text_at(&pct_s, vp.right() - pw, pct_y, 14., PAPER);
                }
            }
            CardItem::Habit(label, val) => {
                let v = val.clamp(0., 1.);
                let ty = font::centered_baseline(row_r, label, 15);
                let pct_s = format!("%{}", (v * 100.).round() as u32);
                let pct_w = font::measure(&pct_s, 15);
                let lbl_col = (font::measure("Değirmen", 15) + 12.).min(vp.w * 0.45);
                text_at(&shorten(label, 15, (lbl_col - 6.).max(30.)), vp.x + 4., ty, 15., PAPER);
                let bar_x = vp.x + lbl_col;
                let bar_w = (vp.right() - pct_w - 8. - bar_x).max(0.);
                if bar_w >= 18. {
                    draw_bar(bar_x, y + ((h - 10.) * 0.5).max(2.), bar_w, 10., v, GOLD_TEXT);
                }
                text_at(&pct_s, vp.right() - pct_w, ty, 15., PAPER);
            }
            CardItem::Trust(t) => {
                if row_hover {
                    draw_rectangle(vp.x, y, vp.w, h - 1., Color::new(0.35, 0.27, 0.32, 0.85));
                }
                let ty = font::centered_baseline(row_r, &t.name, 15);
                let val_s = format!("{:+}%", (t.value * 100.).round() as i32);
                let vw = font::measure(&val_s, 15);
                let name_max = (vp.w * 0.48).min(175.).max(80.);
                let name_s = shorten(&t.name, 15, name_max);
                text_at(&name_s, vp.x + 4., ty, 15., LINK);
                let mag = t.value.abs().clamp(0., 1.);
                let col = if t.value >= 0. { POS } else { NEG };
                let bx = vp.x + name_max + 10.;
                let bw = (vp.right() - vw - 8. - bx).max(0.);
                if bw >= 16. {
                    draw_bar(bx, y + ((h - 9.) * 0.5).max(2.), bw, 9., mag, col);
                }
                text_at(&val_s, vp.right() - vw, ty, 15., col);
            }
            CardItem::Estranged(t) => {
                if row_hover {
                    draw_rectangle(vp.x, y, vp.w, h - 1., Color::new(0.42, 0.24, 0.26, 0.88));
                } else {
                    draw_rectangle(vp.x, y + 1., vp.w, h - 2., Color::new(0.30, 0.18, 0.21, 0.45));
                }
                draw_rectangle(vp.x + 2., y + 3., 3., h - 6., NEG);
                let ty = font::centered_baseline(row_r, &t.name, 15);
                let val_s = format!("{:+}%", (t.value * 100.).round() as i32);
                let vw = font::measure(&val_s, 15);
                let name_max = (vp.w * 0.48).min(170.).max(80.);
                let name_s = shorten(&t.name, 15, name_max);
                text_at(&name_s, vp.x + 9., ty, 15., NEG);
                let mag = t.value.abs().clamp(0.15, 1.);
                let bx = vp.x + name_max + 14.;
                let bw = (vp.right() - vw - 8. - bx).max(0.);
                if bw >= 16. {
                    draw_bar(bx, y + ((h - 9.) * 0.5).max(2.), bw, 9., mag, NEG);
                }
                text_at(&val_s, vp.right() - vw, ty, 15., NEG);
            }
            CardItem::Shock(text) => {
                draw_rectangle(vp.x + 2., y + 2., 3., h - 4., GOLD_TEXT);
                text_at(&shorten(text, 15, vp.w - 12.), vp.x + 10., font::centered_baseline(row_r, text, 15), 15., LINK);
            }
            CardItem::Invention(text) => {
                draw_rectangle(vp.x + 2., y + 2., 3., h - 4., TEAL);
                text_at(&shorten(text, 15, vp.w - 12.), vp.x + 10., font::centered_baseline(row_r, text, 15), 15., Color::from_rgba(175, 224, 212, 255));
            }
            CardItem::Romance(text) => {
                draw_rectangle(vp.x + 2., y + 2., 3., h - 4., Color::from_rgba(246, 171, 176, 255));
                text_at(&shorten(text, 15, vp.w - 12.), vp.x + 10., font::centered_baseline(row_r, text, 15), 15., Color::from_rgba(248, 206, 208, 255));
            }
            CardItem::Decision(text) => {
                draw_rectangle(vp.x + 2., y + 2., 3., h - 4., TEAL);
                text_at(&shorten(text, 15, vp.w - 12.), vp.x + 10., font::centered_baseline(row_r, text, 15), 15., PAPER);
            }
            CardItem::LedgerHeader(lh) => {
                draw_rectangle(vp.x, y + 2., vp.w, h - 5., BAR_BG);
                draw_rectangle_lines(vp.x, y + 2., vp.w, h - 5., 1., Color::new(0.50, 0.38, 0.30, 0.85));
                let rep_col = if lh.reputation >= 0. { POS } else { NEG };
                let rep_s = format!("İtibar {:+.2}", lh.reputation);
                let pill_w = font::measure(&rep_s, 13) + 12.;
                let pill_h = (9. * font::pixel_scale(13) + 6.).ceil().max(18.);
                let row1_r = Rect::new(vp.x, y + 4., vp.w, pill_h.max(10. * s14));
                let left = fit_ellipsis(
                    &format!("{} Soyu · {} kişi", lh.surname, lh.living),
                    14,
                    (vp.w - pill_w - 24.).max(40.),
                );
                text_at(&left, vp.x + 8., font::centered_baseline(row1_r, &left, 14), 14., GOLD_TEXT);
                draw_pill(
                    Rect::new(vp.right() - pill_w - 6., y + 5., pill_w, pill_h),
                    Color::new(0.24, 0.19, 0.27, 0.95),
                    rep_col,
                    &rep_s,
                    13,
                    rep_col,
                );
                let wealth_str = if lh.pocket_akce > 0.05 || lh.house_akce > 0.05 {
                    format!(
                        "Kese {:.0} + Hane {:.0} akçe · {} parsel",
                        lh.pocket_akce, lh.house_akce, lh.plots
                    )
                } else {
                    format!("Varlık: {:.1} akçe · {} parsel", lh.wealth_akce, lh.plots)
                };
                let total = fit_ellipsis(&wealth_str, 14, (vp.w - 16.).max(40.));
                let row2_r = Rect::new(vp.x, row1_r.bottom() + 2., vp.w, (y + h - 5. - (row1_r.bottom() + 2.)).max(11. * s14));
                text_at(&total, vp.x + 8., font::centered_baseline(row2_r, &total, 14), 14., PAPER);
            }
            CardItem::LedgerDriver(text) => {
                draw_rectangle(vp.x + 2., y + 2., 3., h - 4., GOLD_TEXT);
                text_at(&shorten(text, 14, vp.w - 12.), vp.x + 10., font::centered_baseline(row_r, text, 14), 14., LINK);
            }
            CardItem::LedgerEvent(ev, first_line) => {
                let (bg, col) = match ev.tone {
                    0 => (Color::new(0.36, 0.28, 0.18, 0.95), GOLD_TEXT),
                    1 => (Color::new(0.18, 0.31, 0.33, 0.95), TEAL),
                    _ => (Color::new(0.36, 0.22, 0.24, 0.95), NEG),
                };
                let badge_s = format!("{} Y{}", ev.tag, ev.year);
                let bw = font::measure(&badge_s, 12).max(58.) + 10.;
                let bh = (9. * font::pixel_scale(12) + 6.).ceil().max(18.).min(h - 2.);
                draw_pill(
                    Rect::new(vp.x, y + ((h - bh) * 0.5).floor(), bw, bh),
                    bg,
                    col,
                    &badge_s,
                    12,
                    PAPER,
                );
                let rem_w = (vp.w - bw - 8.).max(20.);
                text_at(&shorten(first_line, 14, rem_w), vp.x + bw + 6., font::centered_baseline(row_r, first_line, 14), 14., PAPER);
            }
            CardItem::LedgerEventCont(text) => {
                let indent = (font::measure("TAPU Y9", 12).max(58.) + 16.).min(vp.w * 0.35);
                text_at(&shorten(text, 14, (vp.w - indent - 4.).max(20.)), vp.x + indent, font::centered_baseline(row_r, text, 14), 14., MUTED);
            }
        }
        y += h;
    }
    let _ = s16;

    let max = max_scroll(size, details, tab);
    if max > 0 {
        let track = vp.h;
        let thumb = (track * 0.30).max(16.).min(track);
        let sx = r.right() - 14.;
        draw_rectangle(sx, vp.y, 4., track, Color::new(0.30, 0.23, 0.28, 1.));
        draw_rectangle(
            sx,
            vp.y + ((track - thumb) * scroll.min(max) as f32 / max as f32).round(),
            4.,
            thumb,
            GOLD_TEXT,
        );
        if scroll > 0 {
            text_at("▲", sx - 2., vp.y + 7. * font::pixel_scale(12), 12., GOLD_TEXT);
        }
        if scroll < max {
            text_at("▼", sx - 2., vp.bottom() - 2., 12., GOLD_TEXT);
        }
    }
    let foot_txt = shorten(
        "Esc: bırak · 1-5: sekme · L: defter · Kaydır",
        14,
        (r.w - 32.).max(40.),
    );
    text_at(
        &foot_txt,
        r.x + 16.,
        r.bottom() - 2. * s14 - 4.,
        14.,
        MUTED,
    );
}

/// Sıralamalar sekmesi: grafik değil, gerçek kişi/hane satırları ve denetimler.
fn draw_rankings(
    _atlas: &Atlas,
    size: Vec2,
    demo: bool,
    ranking: Option<(&RankedList, RankQuery)>,
    mouse: Vec2,
) {
    let q = ranking.map(|(_, q)| q).unwrap_or_default();
    let (scope, metric, order) = (q.scope, q.metric, q.order);
    let metrics = RankMetric::for_query(scope, q.period);
    let c = rank_controls_n(size, metrics.len());
    let r = c.panel;
    let toggle = |rect: Rect, label: &str, on: bool, mouse: Vec2| {
        let hov = rect.contains(mouse);
        let (bg, border, fg) = if on {
            (GOLD_TEXT, GOLD_TEXT, Color::new(0.16, 0.12, 0.16, 1.))
        } else if hov {
            (Color::new(0.36, 0.28, 0.34, 1.), GOLD_TEXT, PAPER)
        } else {
            (CARD_BG, Color::new(0.45, 0.34, 0.32, 0.85), PAPER)
        };
        draw_pill(rect, bg, border, label, 14, fg);
    };
    toggle(c.scope_people, "Kişiler", scope == RankScope::People, mouse);
    toggle(c.scope_households, "Haneler", scope == RankScope::Households, mouse);
    toggle(c.scope_lineages, "Soylar", scope == RankScope::Lineages, mouse);
    toggle(c.order_high, "Yüksek", order == RankOrder::High, mouse);
    toggle(c.order_low, "Düşük", order == RankOrder::Low, mouse);
    // Zaman dilimi satırı.
    let range = q.period.is_range();
    toggle(c.mode_now, "Anlık", !range, mouse);
    toggle(c.mode_range, "Dönem", range, mouse);
    let span = ranking.and_then(|(l, _)| l.span);
    let (from, to) = match q.period {
        RankPeriod::Range { from, to } => (Some(from), to),
        RankPeriod::Now => (None, None),
    };
    let step = |rect: Rect, label: &str, mouse: Vec2| {
        let hov = rect.contains(mouse);
        let (bg, border, fg) = if !range {
            (BAR_BG, Color::new(0.32, 0.26, 0.28, 0.7), MUTED)
        } else if hov {
            (Color::new(0.36, 0.28, 0.34, 1.), GOLD_TEXT, GOLD_TEXT)
        } else {
            (CARD_BG, Color::new(0.45, 0.34, 0.32, 0.85), PAPER)
        };
        draw_pill(rect, bg, border, label, 14, fg);
    };
    let year_box = |rect: Rect, label: &str, mouse: Vec2| {
        let hov = range && rect.contains(mouse);
        let border = if hov { GOLD_TEXT } else { Color::new(0.40, 0.31, 0.32, 0.85) };
        draw_pill(rect, Color::from_rgba(38, 31, 45, 255), border, label, 14, if range { GOLD_TEXT } else { MUTED });
    };
    step(c.from_dec, "<", mouse);
    year_box(c.from_label, &from.map_or_else(|| "başlangıç".to_owned(), |f| format!("{f}. yıl")), mouse);
    step(c.from_inc, ">", mouse);
    step(c.to_dec, "<", mouse);
    let to_text = if range {
        to.map_or_else(|| "→ şimdi".to_owned(), |t| format!("→ {t}. yıl"))
    } else {
        "→ bitiş".to_owned()
    };
    year_box(c.to_label, &to_text, mouse);
    step(c.to_inc, ">", mouse);
    let all_on = range && to.is_none() && span.is_some_and(|(a, _)| from == Some(a));
    let ten_on = range && to.is_none() && span.is_some_and(|(_, b)| from == Some(b.saturating_sub(9).max(1)));
    if c.preset_ten.right() <= r.right() - 12. {
        toggle(c.preset_all, "Tümü", all_on, mouse);
        toggle(c.preset_ten, "Son 10", ten_on, mouse);
    }
    for (i, m) in metrics.iter().enumerate().take(RANK_METRIC_SLOTS) {
        let on = *m == metric;
        let hov = c.metric_rects[i].contains(mouse);
        let (bg, border, fg) = if on {
            (Color::new(0.42, 0.33, 0.22, 1.), GOLD_TEXT, GOLD_TEXT)
        } else if hov {
            (Color::new(0.36, 0.28, 0.34, 1.), GOLD_TEXT, PAPER)
        } else {
            (BAR_BG, Color::new(0.40, 0.31, 0.32, 0.85), MUTED)
        };
        let label = shorten(m.short_label(), 14, c.metric_rects[i].w - 6.);
        draw_pill(c.metric_rects[i], bg, border, &label, 14, fg);
    }
    let Some((list, _)) = ranking else {
        let msg = if demo {
            "Sıralamalar canlı simülasyonun gerçek kişi ve hane verisiyle doldurulur."
        } else {
            "Bu an için sıralanabilir kişi/hane verisi yok."
        };
        let row = Rect::new(r.x + 16., c.list_top, r.w - 32., c.footer_y - c.list_top - 4.);
        text_at(&shorten(msg, 15, row.w - 8.), row.x + 4., font::centered_baseline(row, msg, 15), 15., MUTED);
        return;
    };
    if list.rows.is_empty() {
        let msg = if range && span.is_none() {
            "Kayıt defteri henüz boş: dönem sıralaması ilk yıl başından sonra dolar."
        } else {
            "Bu ölçüt için ölçülebilir kayıt yok."
        };
        let row = Rect::new(r.x + 16., c.list_top, r.w - 32., c.footer_y - c.list_top - 4.);
        text_at(&shorten(msg, 15, row.w - 8.), row.x + 4., font::centered_baseline(row, msg, 15), 15., MUTED);
    }
    let visible = c.visible_rows(c.footer_y - 2.);
    // Değer çubuğu: satırın altında, en büyük mutlak değere göre (bir bakışta oran).
    let vmax = list.rows.iter().map(|r| r.value.abs()).fold(0.0f32, f32::max).max(1e-6);
    for (i, row) in list.rows.iter().take(visible).enumerate() {
        let rr = Rect::new(r.x + 16., c.list_top + i as f32 * c.row_h, r.w - 32., c.row_h - 2.);
        let hov = rr.contains(mouse);
        let bg = if hov {
            Color::new(0.36, 0.28, 0.34, 0.95)
        } else if i % 2 == 0 {
            Color::from_rgba(52, 43, 61, 255)
        } else {
            Color::from_rgba(46, 38, 54, 255)
        };
        draw_rectangle(rr.x, rr.y, rr.w, rr.h, bg);
        let frac = (row.value.abs() / vmax).clamp(0., 1.);
        let bar_col = if row.value < 0. {
            Color::new(0.80, 0.32, 0.28, 0.55)
        } else {
            Color::new(0.95, 0.78, 0.36, 0.45)
        };
        draw_rectangle(rr.x + 40., rr.bottom() - 3., (rr.w - 48.) * frac, 2., bar_col);
        if hov {
            draw_rectangle_lines(rr.x, rr.y, rr.w, rr.h, 1., GOLD_TEXT);
        }
        let base_y = font::centered_baseline(rr, &format!("#{}", row.rank), 15);
        let rank_s = format!("{}.", row.rank);
        let medal = match row.rank {
            1 => GOLD_TEXT,
            2 => Color::new(0.80, 0.82, 0.86, 1.),
            3 => Color::new(0.82, 0.56, 0.34, 1.),
            _ => MUTED,
        };
        text_at(&rank_s, rr.x + 6., base_y, 15., medal);
        let val_s = list.metric.format(row.value);
        let vw = font::measure(&val_s, 15);
        text_at(&val_s, rr.right() - vw - 8., base_y, 15., PAPER);
        let name_x = rr.x + 44.;
        let name_w = (rr.right() - vw - 16. - name_x).max(30.);
        let label = if row.note.is_empty() {
            row.name.clone()
        } else {
            format!("{} · {}", row.name, row.note)
        };
        let label = shorten(&label, 15, name_w);
        text_at(&label, name_x, base_y, 15., if hov { GOLD_TEXT } else { PAPER });
    }
    let foot = if range {
        format!(
            "{} · {} · Shift+</>: 10 yıl, tekerlek: 1 yıl · ölenler de dönemde kalır",
            q.period.label(),
            list.metric.label()
        )
    } else {
        format!("Anlık · {} · Satıra tıkla: kişiyi incele", list.metric.label())
    };
    text_at(
        &shorten(&foot, 14, (r.w - 32.).max(40.)),
        r.x + 16.,
        font::centered_baseline(Rect::new(r.x, c.footer_y, r.w, 24.), &foot, 14),
        14.,
        MUTED,
    );
}

#[allow(clippy::too_many_arguments)]
fn draw_stats(
    atlas: &Atlas,
    r: Rect,
    size: Vec2,
    history: &[StatsDay],
    tab: StatsTab,
    town: Option<&TownStats>,
    minute: u32,
    demo: bool,
    mouse: Vec2,
    ranking: Option<(&RankedList, RankQuery)>,
) {
    draw_rectangle(0., 0., size.x, size.y, Color::new(0.05, 0.04, 0.08, 0.44));
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);
    let close_r = close_btn_rect(r);
    let badge = if demo { "DEMO VERİSİ" } else { "SİMÜLASYON" };
    let bw = font::measure(badge, 14) + 16.;
    let bh = (9. * font::pixel_scale(14) + 6.).ceil().max(20.);
    let badge_x = close_r.x - bw - 10.;
    let title_y = r.y + 10. + 9. * font::pixel_scale(21);
    text_at(
        &shorten("KASABA İSTATİSTİKLERİ", 21, (badge_x - (r.x + 16.) - 10.).max(80.)),
        r.x + 16.,
        title_y,
        21.,
        GOLD_TEXT,
    );
    draw_pill(
        Rect::new(badge_x, r.y + 10., bw, bh),
        BAR_BG,
        if demo { MUTED } else { POS },
        badge,
        14,
        if demo { MUTED } else { POS },
    );
    draw_close_btn(r, mouse);
    let hdr_b = stats_header_bottom(r);
    line(r.x + 16., hdr_b, r.w - 32.);

    // 3 sekme düğmesi: Ekonomi & Nüfus / Kişilik & İhtiyaçlar / Toplum & Siyaset
    let mut tab_bot = hdr_b + 34.;
    for (i, t) in StatsTab::ALL.into_iter().enumerate() {
        let tr = stats_tab_rect(size, i);
        tab_bot = tab_bot.max(tr.bottom());
        let active = t == tab;
        let hovered = tr.contains(mouse);
        let bg = if active {
            GOLD_TEXT
        } else if hovered {
            Color::new(0.36, 0.28, 0.34, 1.)
        } else {
            CARD_BG
        };
        draw_rectangle(tr.x, tr.y, tr.w, tr.h, bg);
        if active {
            draw_rectangle(tr.x + 1., tr.y + 1., tr.w - 2., 2., PAPER);
        } else {
            draw_rectangle_lines(tr.x, tr.y, tr.w, tr.h, 1., Color::new(0.45, 0.34, 0.32, 0.8));
        }
        let lbl = shorten(t.label(), 15, (tr.w - 8.).max(24.));
        let lw = font::measure(&lbl, 15);
        text_at(
            &lbl,
            tr.x + (tr.w - lw) / 2.,
            font::centered_baseline(tr, &lbl, 15),
            15.,
            if active { Color::new(0.16, 0.12, 0.16, 1.) } else { PAPER },
        );
    }

    let sum_y = tab_bot + 6. + 9. * font::pixel_scale(15);
    if tab == StatsTab::Siralamalar {
        draw_rankings(atlas, size, demo, ranking, mouse);
        return;
    }
    let Some(last) = history.last() else {
        text_at("Henüz geçmiş veri yok", r.x + 16., sum_y + 8., 19., MUTED);
        return;
    };
    let hh = minute / 60;
    let mm = minute % 60;

    match tab {
        StatsTab::Siralamalar => {}
        StatsTab::Toplum => {
            if let Some(t) = town {
                let quota = |q: Option<f32>| q.map(|v| format!("{v:.1}")).unwrap_or_else(|| "yok".into());
                let info = format!(
                    "Şimdi {:02}:{:02} (grafik 00:00) · Muhtar: {} · Vergi %{:.0} · Kasa {:.0} akçe · Hasta {} · Kota O:{} B:{}",
                    hh,
                    mm,
                    t.mayor.as_deref().unwrap_or("yok"),
                    t.tax_rate * 100.,
                    t.treasury_cents as f32 / kb_core::KURUS_PER_AKCE as f32,
                    t.sick,
                    quota(t.quotas[0]),
                    quota(t.quotas[1]),
                );
                text_at(&shorten(&info, 15, r.w - 36.), r.x + 18., sum_y, 15., PAPER);
            } else {
                text_at(
                    &shorten(
                        &format!("Şimdi {:02}:{:02} · Grafik son örnek 00:00 · Son {} gün", hh, mm, history.len()),
                        15,
                        r.w - 36.,
                    ),
                    r.x + 18.,
                    sum_y,
                    15.,
                    MUTED,
                );
            }
            type Metric = (&'static str, fn(&StatsDay) -> f32, Color, u8);
            let series: [Metric; 8] = [
                ("Nüfus", |d| d.population as f32, GOLD_TEXT, 0),
                ("Gini", |d| d.gini, NEG, 1),
                ("Ortalama güven", |d| d.trust, Color::from_rgba(145, 193, 180, 255), 2),
                ("Hile oranı", |d| d.cheats, Color::from_rgba(246, 171, 176, 255), 2),
                ("Orman", |d| d.forest, POS, 2),
                ("Balık", |d| d.fish, Color::from_rgba(171, 188, 202, 255), 2),
                ("Kasa", |d| d.treasury, GOLD_TEXT, 3),
                ("Hasta", |d| d.sick as f32, Color::from_rgba(246, 171, 176, 255), 0),
            ];
            let cells = chart_cells(r, size, StatsTab::Toplum);
            let shared = shared_hover(&cells, history.len(), mouse);
            for (i, (label, value, ink, fmt)) in series.into_iter().enumerate() {
                draw_mini_chart(cells[i], label, history, value, ink, fmt, mouse, shared);
            }
        }
        StatsTab::Kisilik => {
            let summary = format!(
                "Şimdi {:02}:{:02} (grafik 00:00) · Ort. yakın dost: {:.2} · Son {} gün",
                hh,
                mm,
                last.mean_friends,
                history.len()
            );
            text_at(&shorten(&summary, 15, r.w - 36.), r.x + 18., sum_y, 15., LINK);
            type Metric = (&'static str, fn(&StatsDay) -> f32, Color, u8);
            let series: [Metric; 9] = [
                ("Kişilik sapması", |d| d.personality_std, GOLD_TEXT, 4),
                ("Genom farkı", |d| d.genome_personality_diff, TEAL, 4),
                ("Eş benzeşmesi", |d| d.spouse_convergence, Color::from_rgba(246, 171, 176, 255), 2),
                ("Ort. Saygınlık", |d| d.mean_needs[0], GOLD_TEXT, 2),
                ("Ort. Aidiyet", |d| d.mean_needs[1], NEG, 2),
                ("Ort. Güvenlik", |d| d.mean_needs[2], Color::from_rgba(171, 188, 202, 255), 2),
                ("Ort. Anlam", |d| d.mean_needs[3], Color::from_rgba(186, 153, 187, 255), 2),
                ("Ort. Eğlence", |d| d.mean_needs[4], POS, 2),
                ("Ort. Hijyen", |d| d.mean_needs[5], Color::from_rgba(145, 193, 180, 255), 2),
            ];
            let cells = chart_cells(r, size, StatsTab::Kisilik);
            let shared = shared_hover(&cells, history.len(), mouse);
            for (i, (label, value, ink, fmt)) in series.into_iter().enumerate() {
                draw_mini_chart(cells[i], label, history, value, ink, fmt, mouse, shared);
            }
        }
        StatsTab::Siyaset => {
            let barisma_pct = if last.estrangements > 0 {
                (last.reconciliations as f32 / last.estrangements as f32 * 100.).round() as u32
            } else {
                0
            };
            let summary = format!(
                "Şimdi {:02}:{:02} (grafik 00:00) · Flört: {} · Barışma/Küsme: %{} · Erken seçim: {} · Bilgi kaybı: {}",
                hh,
                mm,
                last.courtships,
                barisma_pct,
                last.snap_elections,
                last.knowledge_losses,
            );
            text_at(&shorten(&summary, 15, r.w - 36.), r.x + 18., sum_y, 15., LINK);
            let cells = chart_cells(r, size, StatsTab::Siyaset);
            let shared = shared_hover(&cells, history.len(), mouse);
            let cell = |i: usize| cells[i];
            draw_mini_chart(cell(0), "Kavga", history, |d| d.fights as f32, NEG, 0, mouse, shared);
            draw_dual_chart(
                cell(1),
                "Küs/Barış",
                history,
                |d| d.estrangements as f32,
                NEG,
                |d| d.reconciliations as f32,
                POS,
                mouse,
                shared,
            );
            draw_mini_chart(
                cell(2),
                "Kıskançlık",
                history,
                |d| d.jealousy_events as f32,
                Color::from_rgba(186, 206, 108, 255),
                0,
                mouse,
                shared,
            );
            draw_mini_chart(cell(3), "Dilekçe", history, |d| d.petitions as f32, TEAL, 0, mouse, shared);
            draw_dual_chart(
                cell(4),
                "Protesto/Seçim",
                history,
                |d| d.protests as f32,
                NEG,
                |d| d.snap_elections as f32,
                GOLD_TEXT,
                mouse,
                shared,
            );
            draw_mini_chart(
                cell(5),
                "Çıraklık",
                history,
                |d| d.apprenticeships as f32,
                Color::from_rgba(171, 188, 202, 255),
                0,
                mouse,
                shared,
            );
            draw_mini_chart(cell(6), "İcat", history, |d| d.inventions as f32, GOLD_TEXT, 0, mouse, shared);
            draw_mini_chart(
                cell(7),
                "Festival",
                history,
                |d| d.festivals as f32,
                Color::from_rgba(246, 171, 176, 255),
                0,
                mouse,
                shared,
            );
            draw_mini_chart(
                cell(8),
                "Bağış",
                history,
                |d| d.donations as f32,
                Color::from_rgba(145, 193, 180, 255),
                0,
                mouse,
                shared,
            );
        }
    }
    text_at(
        &shorten("Sayım grafikleri 0 tabanlı · Oranlar kendi aralığında · 1-4: sekme · S/Tab: kapat", 14, r.w - 32.),
        r.x + 16.,
        r.bottom() - 2. * font::pixel_scale(14) - 6.,
        14.,
        MUTED,
    );
}

/// Grafik ızgarası: panel içinden hesaplanır (sabit 340/224 yok).
fn chart_cells(panel: Rect, size: Vec2, tab: StatsTab) -> Vec<Rect> {
    let gx = panel.x + 16.;
    let gw = (panel.w - 32.).max(120.);
    let tab_bot = stats_tab_rect(size, 0).bottom();
    let gy = tab_bot + 14. + 9. * font::pixel_scale(15);
    let foot_h = (11. * font::pixel_scale(14) + 12.).max(32.);
    let gh = (panel.bottom() - foot_h - gy).max(80.);
    let gap = 8.;
    let (cols, rows) = match tab {
        StatsTab::Toplum => (2, 4),
        StatsTab::Siralamalar => return Vec::new(),
        _ => (3, 3),
    };
    let cw = ((gw - gap * (cols - 1) as f32) / cols as f32).max(60.);
    let ch = ((gh - gap * (rows - 1) as f32) / rows as f32).max(56.);
    let n = match tab {
        StatsTab::Toplum => 8,
        StatsTab::Siralamalar => 0,
        _ => 9,
    };
    (0..n)
        .map(|i| Rect::new(gx + (i % cols) as f32 * (cw + gap), gy + (i / cols) as f32 * (ch + gap), cw, ch))
        .collect()
}
/// Ortak imleç: fare hangi hücredeyse o gün tüm grafiklerde seçilir.
fn shared_hover(cells: &[Rect], len: usize, mouse: Vec2) -> Option<usize> {
    cells.iter().filter_map(|c| chart_hover_idx(*c, len, mouse)).next()
}
fn fmt_chart_val(v: f32, fmt: u8) -> String {
    if v.is_nan() {
        return "Ölçülmedi".to_owned();
    }
    match fmt {
        0 => format!("{v:.0}"),
        1 => format!("{v:.2}"),
        2 => {
            let pct = v * 100.;
            if pct < 0. {
                format!("-%{:.1}", -pct)
            } else {
                format!("%{:.1}", pct)
            }
        }
        3 => format!("{v:.0} akçe"),
        _ => format!("{v:.3}"),
    }
}

fn chart_hover_idx(box_r: Rect, len: usize, mouse: Vec2) -> Option<usize> {
    if len < 2 || !box_r.contains(mouse) {
        return None;
    }
    let plot_w = (box_r.w - 20.).max(1.);
    let t = ((mouse.x - (box_r.x + 10.)) / plot_w).clamp(0., 1.);
    Some(((t * (len - 1) as f32).round() as usize).min(len - 1))
}

fn draw_mini_chart(
    box_r: Rect,
    label: &str,
    history: &[StatsDay],
    value: fn(&StatsDay) -> f32,
    ink: Color,
    fmt: u8,
    mouse: Vec2,
    shared: Option<usize>,
) {
    let own = box_r.contains(mouse);
    let hov_idx = shared;
    let hdr_h = (9. * font::pixel_scale(15) + 8.).ceil().max(26.).min(box_r.h * 0.48);
    let hdr_r = Rect::new(box_r.x, box_r.y, box_r.w, hdr_h);
    draw_rectangle(box_r.x, box_r.y, box_r.w, box_r.h, Color::from_rgba(52, 43, 61, 255));
    draw_rectangle(box_r.x, box_r.y, box_r.w, hdr_h, Color::from_rgba(44, 36, 52, 255));
    draw_rectangle_lines(
        box_r.x,
        box_r.y,
        box_r.w,
        box_r.h,
        1.,
        if own { GOLD_TEXT } else { Color::from_rgba(86, 70, 86, 255) },
    );
    let vals: Vec<f32> = history.iter().map(value).collect();
    let all_missing = !vals.is_empty() && vals.iter().all(|v| v.is_nan());
    let all_zero = !vals.is_empty() && !all_missing && vals.iter().all(|v| v.abs() < 1e-6);
    let shown_v = hov_idx.map_or_else(|| value(history.last().unwrap()), |idx| value(&history[idx]));
    let mut reading = fmt_chart_val(shown_v, fmt);
    if let Some(idx) = hov_idx {
        let ago = history.len().saturating_sub(1).saturating_sub(idx);
        if ago > 0 {
            reading = format!("{reading} · G-{ago}");
        }
    }
    let reading = shorten(&reading, 15, (box_r.w * 0.56).max(40.));
    let rw = font::measure(&reading, 15);
    let lbl_fit = shorten(label, 15, (box_r.w - rw - 22.).max(24.));
    text_at(&lbl_fit, box_r.x + 8., font::centered_baseline(hdr_r, &lbl_fit, 15), 15., PAPER);
    text_at(
        &reading,
        box_r.right() - 8. - rw,
        font::centered_baseline(hdr_r, &reading, 15),
        15.,
        if hov_idx.is_some() { GOLD_TEXT } else { ink },
    );
    let plot_top = box_r.y + hdr_h + 6.;
    let plot_bot = (box_r.bottom() - 10.).max(plot_top + 12.);
    if all_missing {
        let body_r = Rect::new(box_r.x, plot_top, box_r.w, plot_bot - plot_top);
        text_at("Ölçülmedi", box_r.x + 8., font::centered_baseline(body_r, "Ölçülmedi", 14), 14., MUTED);
        return;
    }
    if all_zero {
        draw_rectangle(box_r.x + 8., plot_bot, box_r.w - 16., 1., Color::from_rgba(74, 61, 78, 255));
        let body_r = Rect::new(box_r.x, plot_top, box_r.w, plot_bot - plot_top);
        text_at(&shorten("Bu dönemde yok", 14, box_r.w - 16.), box_r.x + 8., font::centered_baseline(body_r, "Bu dönemde yok", 14), 14., MUTED);
        return;
    }
    let last = value(history.last().unwrap());
    let (mut low, high) = history
        .iter()
        .map(value)
        .filter(|v| !v.is_nan())
        .fold((last, last), |(lo, hi), v| (lo.min(v), hi.max(v)));
    // Sayım ve kasa grafikleri 0 tabanlıdır; küçük oynamalar yapay uçurum görünmez (29).
    if fmt == 0 || fmt == 3 {
        low = low.min(0.0);
    }
    let plot_h = (plot_bot - plot_top).max(16.);
    for f in [0., 0.5, 1.] {
        let gy = (plot_top + plot_h * f).round();
        draw_rectangle(box_r.x + 8., gy, box_r.w - 16., 1., Color::from_rgba(74, 61, 78, 255));
    }
    let flat = {
        let mut lo = f32::INFINITY;
        let mut hi = f32::NEG_INFINITY;
        for v in history.iter().map(value).filter(|v| !v.is_nan()) {
            lo = lo.min(v);
            hi = hi.max(v);
        }
        (hi - lo).abs() < 1e-6
    };
    let fill = Color::new(ink.r, ink.g, ink.b, 0.18);
    let plot_w = box_r.w - 20.;
    let mut previous: Option<Vec2> = None;
    let mut hov_pt: Option<Vec2> = None;
    for (j, v) in history.iter().map(value).enumerate() {
        if v.is_nan() {
            previous = None;
            continue;
        }
        let frac = if (high - low).abs() < 1e-6 {
            0.5
        } else {
            (v - low) / (high - low)
        };
        let point = vec2(
            box_r.x + 10. + plot_w * j as f32 / (history.len() - 1).max(1) as f32,
            plot_bot - frac * plot_h,
        )
        .round();
        if hov_idx == Some(j) {
            hov_pt = Some(point);
        }
        if let Some(q) = previous {
            if !flat {
                let col_w = (point.x - q.x).max(1.);
                let top_y = q.y.min(point.y);
                draw_rectangle(q.x, top_y, col_w, (plot_bot - top_y).max(1.), fill);
            }
            draw_line(q.x, q.y, point.x, point.y, 2., ink);
        }
        previous = Some(point);
    }
    if let Some(hp) = hov_pt {
        draw_rectangle(hp.x, plot_top, 1., plot_bot - plot_top, Color::new(1., 0.90, 0.62, 0.55));
        draw_rectangle(hp.x - 3., hp.y - 3., 7., 7., GOLD_TEXT);
        draw_rectangle(hp.x - 1., hp.y - 1., 3., 3., PAPER);
    } else if let Some(p) = previous {
        draw_rectangle(p.x - 2., p.y - 2., 5., 5., ink);
    }
    // Oran grafiklerinde kendi aralığının alt/üst sınırını ince yazıyla göster (29).
    if matches!(fmt, 1 | 2 | 4) && !flat && hov_idx.is_none() && plot_h >= 40. {
        let axis_col = Color::new(0.76, 0.67, 0.67, 0.70);
        let hi_s = fmt_chart_val(high, fmt);
        let lo_s = fmt_chart_val(low, fmt);
        let s12 = font::pixel_scale(12);
        text_at(&hi_s, box_r.x + 10., plot_top + 7. * s12 + 1., 12., axis_col);
        text_at(&lo_s, box_r.x + 10., plot_bot - 2., 12., axis_col);
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_dual_chart(
    box_r: Rect,
    label: &str,
    history: &[StatsDay],
    val_a: fn(&StatsDay) -> f32,
    ink_a: Color,
    val_b: fn(&StatsDay) -> f32,
    ink_b: Color,
    mouse: Vec2,
    shared: Option<usize>,
) {
    let own = box_r.contains(mouse);
    let hov_idx = shared;
    let hdr_h = (9. * font::pixel_scale(14) + 8.).ceil().max(26.).min(box_r.h * 0.48);
    let hdr_r = Rect::new(box_r.x, box_r.y, box_r.w, hdr_h);
    draw_rectangle(box_r.x, box_r.y, box_r.w, box_r.h, Color::from_rgba(52, 43, 61, 255));
    draw_rectangle(box_r.x, box_r.y, box_r.w, hdr_h, Color::from_rgba(44, 36, 52, 255));
    draw_rectangle_lines(
        box_r.x,
        box_r.y,
        box_r.w,
        box_r.h,
        1.,
        if own { GOLD_TEXT } else { Color::from_rgba(86, 70, 86, 255) },
    );
    let la = hov_idx.map_or_else(|| val_a(history.last().unwrap()), |idx| val_a(&history[idx]));
    let lb = hov_idx.map_or_else(|| val_b(history.last().unwrap()), |idx| val_b(&history[idx]));
    let ago_s = hov_idx
        .map(|idx| history.len().saturating_sub(1).saturating_sub(idx))
        .filter(|&ago| ago > 0)
        .map(|ago| format!(" G-{ago}"))
        .unwrap_or_default();
    let sb = if lb.is_nan() { "—".to_owned() } else { format!("{lb:.0}{ago_s}") };
    let sep = "/";
    let sa = if la.is_nan() { "—".to_owned() } else { format!("{la:.0}") };
    let wb = font::measure(&sb, 14);
    let ws = font::measure(sep, 14);
    let wa = font::measure(&sa, 14);
    let vals_w = wa + ws + wb;
    let lbl = shorten(label, 14, (box_r.w - vals_w - 22.).max(32.));
    let ty = font::centered_baseline(hdr_r, &lbl, 14);
    text_at(&lbl, box_r.x + 8., ty, 14., PAPER);
    let rx = box_r.right() - 8.;
    text_at(&sb, rx - wb, ty, 14., if hov_idx.is_some() { GOLD_TEXT } else { ink_b });
    text_at(sep, rx - wb - ws, ty, 14., MUTED);
    text_at(&sa, rx - wb - ws - wa, ty, 14., if hov_idx.is_some() { GOLD_TEXT } else { ink_a });
    let plot_top = box_r.y + hdr_h + 6.;
    let plot_bot = (box_r.bottom() - 10.).max(plot_top + 12.);
    let all_missing = history.iter().all(|d| val_a(d).is_nan() && val_b(d).is_nan());
    if all_missing {
        let body_r = Rect::new(box_r.x, plot_top, box_r.w, plot_bot - plot_top);
        text_at("Ölçülmedi", box_r.x + 8., font::centered_baseline(body_r, "Ölçülmedi", 14), 14., MUTED);
        return;
    }
    let vals_zero = history.iter().all(|d| val_a(d).abs() < 1e-6 && val_b(d).abs() < 1e-6);
    if vals_zero {
        draw_rectangle(box_r.x + 8., plot_bot, box_r.w - 16., 1., Color::from_rgba(74, 61, 78, 255));
        let body_r = Rect::new(box_r.x, plot_top, box_r.w, plot_bot - plot_top);
        text_at(&shorten("Bu dönemde yok", 14, box_r.w - 16.), box_r.x + 8., font::centered_baseline(body_r, "Bu dönemde yok", 14), 14., MUTED);
        return;
    }
    let (mut low, high) = history
        .iter()
        .flat_map(|d| [val_a(d), val_b(d)])
        .filter(|v| !v.is_nan())
        .fold((0.0_f32, 0.0_f32), |(lo, hi), v| (lo.min(v), hi.max(v)));
    low = low.min(0.0);
    let plot_h = (plot_bot - plot_top).max(16.);
    for f in [0., 0.5, 1.] {
        let gy = (plot_top + plot_h * f).round();
        draw_rectangle(box_r.x + 8., gy, box_r.w - 16., 1., Color::from_rgba(74, 61, 78, 255));
    }
    let plot_w = box_r.w - 20.;
    let mut guide_x: Option<f32> = None;
    for (val_fn, ink) in [(val_a, ink_a), (val_b, ink_b)] {
        let mut previous: Option<Vec2> = None;
        let mut hov_pt: Option<Vec2> = None;
        for (j, v) in history.iter().map(val_fn).enumerate() {
            if v.is_nan() {
                previous = None;
                continue;
            }
            let frac = if (high - low).abs() < 1e-6 {
                0.5
            } else {
                (v - low) / (high - low)
            };
            let point = vec2(
                box_r.x + 10. + plot_w * j as f32 / (history.len() - 1).max(1) as f32,
                plot_bot - frac * plot_h,
            )
            .round();
            if hov_idx == Some(j) {
                hov_pt = Some(point);
                guide_x = Some(point.x);
            }
            if let Some(q) = previous {
                draw_line(q.x, q.y, point.x, point.y, 2., ink);
            }
            previous = Some(point);
        }
        if let Some(hp) = hov_pt {
            draw_rectangle(hp.x - 3., hp.y - 3., 6., 6., ink);
        } else if let Some(p) = previous {
            draw_rectangle(p.x - 2., p.y - 2., 5., 5., ink);
        }
    }
    if let Some(gx) = guide_x {
        draw_rectangle(gx, plot_top, 1., plot_bot - plot_top, Color::new(1., 0.90, 0.62, 0.55));
    }
}

fn draw_chronicle_spans(
    cl: &ChronLine,
    x0: f32,
    y: f32,
    size: f32,
    base_col: Color,
    mouse: Vec2,
) {
    for sp in &cl.spans {
        let sx = x0 + sp.x;
        if sp.actor.is_some() {
            let hovered =
                mouse.x >= sx - 2. && mouse.x <= sx + sp.w + 2. && mouse.y >= y - 15. && mouse.y <= y + 5.;
            if hovered {
                draw_rectangle(sx - 1., y - 14., sp.w + 2., 17., Color::new(0.36, 0.28, 0.34, 0.85));
            }
            let col = if hovered { GOLD_TEXT } else { LINK };
            text_at(&sp.text, sx, y, size, col);
            draw_rectangle(
                sx,
                y + 2.,
                sp.w,
                1.,
                Color::new(col.r, col.g, col.b, if hovered { 0.95 } else { 0.45 }),
            );
        } else {
            text_at(&sp.text, sx, y, size, base_col);
        }
    }
}

/// Tam kronik dikey kaydırma çubuğu geometrisi (çizim ve işaretçi/dokunma isabeti ortak).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ChronScrollbar {
    /// Geniş, dokunmaya uygun isabet alanı (track).
    pub track: Rect,
    /// Görünür tutamak.
    pub thumb: Rect,
    pub max: usize,
}
fn big_chron_line_count(r: Rect, entries: &[ChronicleItem]) -> usize {
    entries
        .iter()
        .map(|e| wrap_chronicle(&e.text, &e.actors, 17, r.w - 53.).len())
        .sum()
}
/// Tam kronikte kaydırma çubuğu yoksa `None` (tüm satırlar sığıyor).
pub fn big_chronicle_scrollbar(
    size: Vec2,
    entries: &[ChronicleItem],
    scroll: usize,
) -> Option<ChronScrollbar> {
    let r = chronicle_big_rect(size);
    let per = big_chron_per(r);
    let total = big_chron_line_count(r, entries);
    if total <= per {
        return None;
    }
    let max = total - per;
    let rh = chron_row_h();
    let track_top = r.y + chron_hdr_h();
    let track_h = (per as f32 * rh).min(r.h - chron_hdr_h() - 36.);
    let thumb_h = (track_h * per as f32 / total as f32).max(14.).min(track_h);
    let thumb_y = track_top + ((track_h - thumb_h) * scroll.min(max) as f32 / max as f32).round();
    let hit_w = 20.;
    Some(ChronScrollbar {
        track: Rect::new(r.right() - 6. - hit_w, track_top, hit_w, track_h),
        thumb: Rect::new(r.right() - 18., thumb_y, 12., thumb_h),
        max,
    })
}
/// İşaretçi/dokunma yüksekliğinden kaydırma satırına dönüştürür.
/// `grab` tutamağın içinde basıldığında basma noktasının tutamak tepesine uzaklığıdır;
/// track'e doğrudan basıldıysa tutamak işaretçinin altına ortalanır.
pub fn chron_scroll_from_pointer(g: &ChronScrollbar, pointer_y: f32, grab: Option<f32>) -> usize {
    let travel = (g.track.h - g.thumb.h).max(0.);
    if travel <= 0.5 {
        return 0;
    }
    let offset = grab.unwrap_or(g.thumb.h * 0.5);
    let top = (pointer_y - offset).clamp(g.track.y, g.track.y + travel);
    let frac = (top - g.track.y) / travel;
    (frac * g.max as f32).round().clamp(0., g.max as f32) as usize
}
/// Tam kronik scrollbar'ına basıldıysa tutamak kaydırma uzaklığını (grab) döner.
pub fn big_chronicle_scrollbar_grab(
    size: Vec2,
    entries: &[ChronicleItem],
    scroll: usize,
    mouse: Vec2,
) -> Option<(ChronScrollbar, f32)> {
    let g = big_chronicle_scrollbar(size, entries, scroll)?;
    if !g.track.contains(mouse) {
        return None;
    }
    let grab = if g.thumb.contains(mouse) {
        mouse.y - g.thumb.y
    } else {
        g.thumb.h * 0.5
    };
    Some((g, grab))
}

pub fn big_chronicle_max_scroll(size: Vec2, entries: &[ChronicleItem]) -> usize {
    let r = chronicle_big_rect(size);
    let per = big_chron_per(r);
    let total: usize = entries
        .iter()
        .map(|e| wrap_chronicle(&e.text, &e.actors, 17, r.w - 53.).len())
        .sum();
    total.saturating_sub(per)
}

/// Paneldeki görsel satırlar: (metin, biçim, kahraman, satır yüksekliği).
fn away_rows(r: Rect, info: &AwayInfo) -> Vec<(String, AwayStyle, Option<u32>)> {
    let mut rows = Vec::new();
    for (entry, style, hero) in info.lines() {
        let (size, indent) = match style {
            AwayStyle::Head => (18, 0.),
            AwayStyle::Story | AwayStyle::StoryCont => (18, 0.),
            AwayStyle::Beat => (15, 26.),
            AwayStyle::Bullet | AwayStyle::BulletCont => (17, 13.),
        };
        for (k, part) in wrap(&entry, size, r.w - 53. - indent).into_iter().enumerate() {
            let style = match (k, style) {
                (0, s) => s,
                (_, AwayStyle::Story) => AwayStyle::StoryCont,
                (_, AwayStyle::Bullet) => AwayStyle::BulletCont,
                (_, s) => s,
            };
            rows.push((part, style, hero));
        }
    }
    rows
}

fn away_row_h() -> f32 {
    (9. * font::pixel_scale(18) + 4.).max(21.)
}
fn away_hdr_h() -> f32 {
    (9. * font::pixel_scale(16) + 22.).max(40.)
}
fn away_per(r: Rect) -> usize {
    let foot_h = (11. * font::pixel_scale(14) + 18.).max(28.);
    let avail = (r.h - away_hdr_h() - foot_h - 6.).max(away_row_h());
    ((avail / away_row_h()).floor() as usize).max(1)
}
fn away_first_y(r: Rect) -> f32 {
    r.y + away_hdr_h() + 9. * font::pixel_scale(18) + 4.
}

pub fn away_max_scroll(size: Vec2, info: &AwayInfo) -> usize {
    let r = away_rect(size);
    let per = away_per(r);
    away_rows(r, info).len().saturating_sub(per)
}

/// Fare altındaki hikâyenin kahramanı.
pub fn away_hero_at(size: Vec2, info: &AwayInfo, scroll: usize, mouse: Vec2) -> Option<u32> {
    let r = away_rect(size);
    let rows = away_rows(r, info);
    let per = away_per(r);
    let start = scroll.min(rows.len().saturating_sub(1));
    away_hero_at_rows(r, &rows, start, per, mouse)
}

fn draw_big_chronicle(
    atlas: &Atlas,
    r: Rect,
    size: Vec2,
    entries: &[ChronicleItem],
    scroll: usize,
    archive_status: Option<(usize, usize, u64)>,
    mouse: Vec2,
) {
    draw_rectangle(0., 0., size.x, size.y, Color::new(0.05, 0.04, 0.08, 0.40));
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);
    let close_r = close_btn_rect(r);
    let hdr_y = r.y + 9. * font::pixel_scale(16) + 7.;
    let title = match archive_status {
        Some((_, arch, total)) if total > 0 => {
            format!("TAM KRONİK ({} kayıt · arşiv {arch}/{total})  /  C", entries.len())
        }
        _ => format!("TAM KRONİK ({} kayıt)  /  C", entries.len()),
    };
    caption(
        &shorten(&title, 16, (close_r.x - (r.x + 20.) - 10.).max(80.)),
        r.x + 20.,
        hdr_y,
    );
    draw_close_btn(r, mouse);
    line(r.x + 20., r.y + chron_hdr_h() - 6., r.w - 40.);
    let rh = chron_row_h();
    let per = big_chron_per(r);
    let lines: Vec<ChronLine> = entries
        .iter()
        .flat_map(|e| wrap_chronicle(&e.text, &e.actors, 17, r.w - 53.))
        .collect();
    let start = scroll.min(lines.len().saturating_sub(1));
    let y0 = chron_first_y(r) + 3.;
    for (i, cl) in lines.iter().skip(start).take(per).enumerate() {
        let y = y0 + rh * i as f32;
        if cl.first {
            draw_rectangle(r.x + 21., y - 8., 4., 4., GOLD_TEXT);
        }
        draw_chronicle_spans(cl, r.x + 33., y, 17., PAPER, mouse);
    }
    if let Some(g) = big_chronicle_scrollbar(size, entries, scroll) {
        let active = g.track.contains(mouse);
        draw_rectangle(
            r.right() - 15.,
            g.track.y,
            3.,
            g.track.h,
            if active { Color::new(0.50, 0.38, 0.36, 1.) } else { Color::new(0.35, 0.25, 0.29, 1.) },
        );
        draw_rectangle(
            r.right() - 15.,
            g.thumb.y,
            3.,
            g.thumb.h,
            if g.thumb.contains(mouse) { PAPER } else { GOLD_TEXT },
        );
    }
    text_at(
        &shorten("Kişi adına tıkla: git · Çubuğu sürükle/tıkla · Tekerlek: kaydır · C/Esc: kapat", 14, r.w - 40.),
        r.x + 20.,
        r.bottom() - 2. * font::pixel_scale(14) - 6.,
        14.,
        MUTED,
    );
}

fn draw_away(atlas: &Atlas, r: Rect, size: Vec2, info: &AwayInfo, scroll: usize, mouse: Vec2) {
    draw_rectangle(0., 0., size.x, size.y, Color::new(0.05, 0.04, 0.08, 0.40));
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);
    let close_r = close_btn_rect(r);
    let enter_lbl = "Enter: devam";
    let ew = font::measure(enter_lbl, 15);
    let enter_x = close_r.x - ew - 12.;
    let hdr_y = r.y + 9. * font::pixel_scale(16) + 7.;
    caption(
        &shorten(&info.title, 16, (enter_x - (r.x + 20.) - 10.).max(80.)),
        r.x + 20.,
        hdr_y,
    );
    text_at(enter_lbl, enter_x, hdr_y, 15., MUTED);
    draw_close_btn(r, mouse);
    line(r.x + 20., r.y + away_hdr_h() - 6., r.w - 40.);
    let rows = away_rows(r, info);
    let rh = away_row_h();
    let per = away_per(r);
    let start = scroll.min(rows.len().saturating_sub(1));
    let hover = away_hero_at_rows(r, &rows, start, per, mouse);
    let y0 = away_first_y(r);
    let hit_top = 9. * font::pixel_scale(18);
    for (i, (entry, style, hero)) in rows.iter().skip(start).take(per).enumerate() {
        let y = y0 + rh * i as f32;
        let lit = hero.is_some() && *hero == hover;
        if lit && matches!(style, AwayStyle::Story | AwayStyle::StoryCont) {
            draw_rectangle(r.x + 18., y - hit_top, r.w - 42., rh - 1., Color::new(0.35, 0.27, 0.34, 0.72));
        }
        match style {
            AwayStyle::Head => text_at(entry, r.x + 20., y, 18., PAPER),
            AwayStyle::Story => {
                draw_rectangle(r.x + 21., y - 9., 5., 5., GOLD_TEXT);
                text_at(entry, r.x + 33., y, 18., if lit { GOLD_TEXT } else { PAPER });
            }
            AwayStyle::StoryCont => {
                text_at(entry, r.x + 33., y, 18., if lit { GOLD_TEXT } else { PAPER })
            }
            AwayStyle::BulletCont => text_at(entry, r.x + 33., y, 17., PAPER),
            AwayStyle::Beat => text_at(entry, r.x + 47., y, 15., MUTED),
            AwayStyle::Bullet => {
                draw_rectangle(r.x + 21., y - 8., 4., 4., GOLD_TEXT);
                text_at(entry, r.x + 33., y, 17., PAPER);
            }
        }
    }
    if rows.len() > per {
        let max = rows.len() - per;
        let track = (per as f32 * rh).min(r.h - away_hdr_h() - 36.);
        let thumb = (track * per as f32 / rows.len() as f32).max(8.).min(track);
        draw_rectangle(
            r.right() - 15.,
            r.y + away_hdr_h(),
            3.,
            track,
            Color::new(0.35, 0.25, 0.29, 1.),
        );
        draw_rectangle(
            r.right() - 15.,
            r.y + away_hdr_h() + ((track - thumb) * scroll.min(max) as f32 / max as f32).round(),
            3.,
            thumb,
            GOLD_TEXT,
        );
    }
    if !info.stories.is_empty() {
        text_at(
            &shorten("Hikâyeye tıkla: kahramanını izle · Tekerlek: kaydır", 14, r.w - 40.),
            r.x + 20.,
            r.bottom() - 2. * font::pixel_scale(14) - 6.,
            14.,
            MUTED,
        );
    }
}

fn away_hero_at_rows(
    r: Rect,
    rows: &[(String, AwayStyle, Option<u32>)],
    start: usize,
    per: usize,
    mouse: Vec2,
) -> Option<u32> {
    if !r.contains(mouse) {
        return None;
    }
    let rh = away_row_h();
    let y0 = away_first_y(r);
    let k = ((mouse.y - (y0 - 9. * font::pixel_scale(18))) / rh).floor();
    if k < 0. || k as usize >= per {
        return None;
    }
    rows.get(start + k as usize).and_then(|row| row.2)
}

/// Kişi üstü çakışmasız kısa süre ad etiketi (UI uzayında keskin piksel yazı).
#[derive(Clone, Debug)]
pub struct PlacedNameplate {
    pub rect: Rect,
    pub text: String,
    pub accent: bool,
    pub selected: bool,
}

/// Kalabalıkta çakışmadan kişi üstü ad etiketlerini yerleştirir.
/// - Öncelik: imleç altı > takip edilen > P2 olay faaliyeti/balonu > yönetmen kısa süreli etiketleri.
/// - Çakışan etiket bir kademe yukarı kaydırılır; yine çakışırsa çizilmez.
#[allow(clippy::too_many_arguments)]
pub fn layout_nameplates(
    s: &Snapshot,
    positions: &[Vec2],
    view: View,
    ui_scale: f32,
    ui_size: Vec2,
    selected: Option<u32>,
    hovered: Option<u32>,
    possessed: Option<u32>,
    director_labels: bool,
    show_event_names: bool,
    blocked: &[Rect],
) -> Vec<PlacedNameplate> {
    struct Cand {
        priority: u8,
        dist2: f32,
        id: u32,
        anchor: Vec2,
        text: String,
        accent: bool,
        is_sel: bool,
    }
    let to_ui = |world: Vec2| (world - view.origin) * (view.zoom as f32 / ui_scale);
    let top_y = top_bar_bottom() + 4.;
    let bot_margin = footer_height() + 18.;
    let mut safe = Rect::new(
        8.,
        top_y,
        (ui_size.x - 16.).max(100.),
        (ui_size.y - top_y - bot_margin).max(100.),
    );
    if selected.is_some() || possessed.is_some() {
        let card = card_rect(ui_size);
        if card.x > safe.x {
            safe.w = ((card.x - 12. - safe.x).max(100.)).min(safe.w);
        }
    }
    let center_ui = ui_size * 0.5;
    let mut cands: Vec<Cand> = Vec::new();

    // İçeride sahiplenilen veya takip edilen kişi: kapı üstünde etiket (görünür alanda ise).
    for id in [possessed, selected].into_iter().flatten() {
        if cands.iter().any(|c| c.id == id) {
            continue;
        }
        if let Some(p) = s.people.iter().find(|p| p.id == id && p.indoors) {
            let (px, py) = (p.x as u16, p.y as u16);
            if let Some(b) = s.buildings.iter().find(|b| b.door_x == px && b.door_y == py) {
                let place = building_turkish_place(b.kind);
                let door = vec2(f32::from(px) + 0.5, f32::from(py) - 0.8) * TILE;
                let anchor = to_ui(door);
                if !safe.contains(anchor) {
                    continue;
                }
                let is_p = possessed == Some(id);
                cands.push(Cand {
                    priority: if is_p { 6 } else { 4 },
                    dist2: anchor.distance_squared(center_ui),
                    id: p.id,
                    anchor,
                    text: if is_p {
                        format!("★ İçeride: {} ({place})", p.name)
                    } else {
                        format!("İçeride: {} ({place})", p.name)
                    },
                    accent: true,
                    is_sel: true,
                });
            }
        }
    }

    for (p, pos) in s.people.iter().zip(positions.iter()) {
        if p.indoors {
            continue;
        }
        let is_pos = possessed == Some(p.id);
        let is_hov = hovered == Some(p.id);
        let is_sel = selected == Some(p.id);
        let has_ev_bubble = p.bubble.is_some_and(is_event_bubble);
        let has_ev_act = is_event_activity(p.activity);
        let has_any_bubble = p.bubble.is_some();

        let (priority, label, accent) = if is_pos {
            (6, format!("★ {}", p.name), true)
        } else if is_hov {
            (5, format!("{} · {}", p.name, activity_label(p.activity)), true)
        } else if is_sel {
            (4, p.name.clone(), true)
        } else if (show_event_names || director_labels) && (has_ev_act || has_ev_bubble) {
            (3, p.name.clone(), has_ev_act)
        } else if director_labels && has_any_bubble {
            (2, p.name.clone(), false)
        } else if director_labels {
            // Yönetmen açılışında yakın sahnedeki birkaç sakinin adını kısa süre göster.
            (1, p.name.clone(), false)
        } else {
            continue;
        };

        // Balon veya oyuncu tacı varsa etiketi üstüne koy.
        let lift_world = if is_pos {
            if p.bubble.is_some() { 56. } else { 42. }
        } else if has_ev_bubble || (p.bubble.is_some() && has_ev_act) {
            46.
        } else if p.bubble.is_some() {
            39.
        } else {
            25.
        };
        let anchor = to_ui(*pos - vec2(0., lift_world));
        if !safe.contains(anchor) {
            continue;
        }
        cands.push(Cand {
            priority,
            dist2: anchor.distance_squared(center_ui),
            id: p.id,
            anchor,
            text: label,
            accent,
            is_sel: is_sel || is_pos,
        });
    }

    cands.sort_by(|a, b| {
        b.priority
            .cmp(&a.priority)
            .then_with(|| a.dist2.total_cmp(&b.dist2))
            .then_with(|| a.id.cmp(&b.id))
    });

    let mut placed: Vec<PlacedNameplate> = Vec::new();
    let mut ambient_count = 0usize;
    let max_ambient = if director_labels { 6 } else { 5 };

    for c in cands {
        if c.priority <= 3 && ambient_count >= max_ambient {
            continue;
        }
        let text_w = font::measure(&c.text, 14);
        let box_w = text_w + 10.;
        let box_h = (9. * font::pixel_scale(14) + 6.).ceil().max(18.);
        let card_open = selected.is_some() || possessed.is_some();
        let card_r = if card_open { Some(card_rect(ui_size)) } else { None };
        let mut chosen: Option<Rect> = None;
        for dy in [0., -(box_h + 2.)] {
            let x = (c.anchor.x - box_w / 2.)
                .clamp(safe.x, (safe.right() - box_w).max(safe.x))
                .floor();
            let y = (c.anchor.y - box_h + dy).floor();
            let r = Rect::new(x, y, box_w, box_h);
            if y < safe.y || r.bottom() > safe.bottom() {
                continue;
            }
            let padded = Rect::new(r.x - 4., r.y - 3., r.w + 8., r.h + 6.);
            if card_r.is_some_and(|cr| r.overlaps(&cr)) {
                continue;
            }
            if blocked.iter().any(|br| padded.overlaps(br)) {
                continue;
            }
            if !placed.iter().any(|p| p.rect.overlaps(&padded)) {
                chosen = Some(r);
                break;
            }
        }
        if let Some(rect) = chosen {
            if c.priority <= 3 {
                ambient_count += 1;
            }
            placed.push(PlacedNameplate {
                rect,
                text: c.text,
                accent: c.accent,
                selected: c.is_sel,
            });
        }
    }
    placed
}

#[allow(clippy::too_many_arguments)]
pub fn draw_world_nameplates(
    s: &Snapshot,
    positions: &[Vec2],
    view: View,
    ui_scale: f32,
    ui_size: Vec2,
    selected: Option<u32>,
    hovered: Option<u32>,
    possessed: Option<u32>,
    director_labels: bool,
    show_event_names: bool,
    blocked: &[Rect],
) {
    let plates = layout_nameplates(
        s,
        positions,
        view,
        ui_scale,
        ui_size,
        selected,
        hovered,
        possessed,
        director_labels,
        show_event_names,
        blocked,
    );
    for p in plates {
        let r = p.rect;
        let border = if p.selected || p.accent {
            Color::new(0.84, 0.66, 0.36, 0.94)
        } else {
            Color::new(0.45, 0.36, 0.42, 0.82)
        };
        draw_rectangle(r.x + 1., r.y + 1., r.w + 1., r.h + 1., Color::new(0.04, 0.03, 0.06, 0.45));
        draw_rectangle(r.x - 1., r.y - 1., r.w + 2., r.h + 2., border);
        draw_rectangle(r.x, r.y, r.w, r.h, Color::new(0.13, 0.10, 0.16, 0.92));
        draw_rectangle(r.x, r.y, r.w, 1., Color::new(1., 0.94, 0.80, 0.14));
        text_at(
            &p.text,
            r.x + 5.,
            font::centered_baseline(r, &p.text, 14),
            14.,
            if p.selected || p.accent { PAPER } else { Color::new(0.95, 0.90, 0.82, 0.95) },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_chart_values_are_not_percentages() {
        assert_eq!(fmt_chart_val(f32::NAN, 2), "Ölçülmedi");
    }

    #[test]
    fn family_entry_exposes_relatives_and_marks_selection() {
        let mut d = Details::default();
        d.family_ledger = Some(crate::panels::LedgerSummary {
            surname: "Kaya".into(), living_members: 2, total_wealth_akce: 12.,
            pocket_akce: 4., house_akce: 8.,
            owned_plots: 1, reputation: 0., drivers: vec![],
            events: vec![crate::panels::LedgerBadgeRow { tag: "TAPU", year: 2, text: "Parsel devri".into(), tone: 0 }],
        });
        d.family.push(crate::panels::Row::link("Baba: Mehmet Kaya".into(), 3));
        d.needs.push(crate::panels::NeedEntry { label: "Tokluk", icon: crate::panels::NeedIcon::Food, value: 0.9 });
        let items = build_card_items(&d, CardTab::Genel, vec2(960., 640.));
        assert!(items.iter().any(|it| it.target() == Some(3)));
        assert!(items.iter().any(|it| matches!(it, CardItem::Header(s) if s.contains("SEÇKİ"))));
        // Kart başında hane mührü: defter ve aile, ihtiyaçlardan önce gelir.
        let pos_defter = items.iter().position(|it| matches!(it, CardItem::Header(s) if s.contains("AİLE DEFTERİ")));
        let pos_aile = items.iter().position(|it| matches!(it, CardItem::Header(s) if s == "AİLE"));
        let pos_need = items.iter().position(|it| matches!(it, CardItem::Need(..)));
        assert!(pos_defter.is_some() && pos_aile.is_some() && pos_need.is_some());
        assert!(pos_defter.unwrap() < pos_need.unwrap() && pos_aile.unwrap() < pos_need.unwrap());
    }

    #[test]
    fn ledger_header_left_never_overlaps_reputation_pill() {
        let surname = "Çokuzunsoyadıoğulları";
        let rep_s = format!("İtibar {:+.2}", 1.5f32);
        let pill_w = font::measure(&rep_s, 13) + 12.;
        let vp_w = card_viewport(vec2(960., 640.)).w;
        let left = fit_ellipsis(
            &format!("{surname} Soyu · 12 yaşayan"),
            14,
            (vp_w - pill_w - 24.).max(40.),
        );
        assert!(font::measure(&left, 14) + pill_w + 24. <= vp_w + 0.5);
    }

    #[test]
    fn card_layout_scales_without_overflow() {
        crate::font::set_text_scale(2.0);
        let size = vec2(1366., 768.);
        let r = card_rect(size);
        assert!(r.x >= 0. && r.right() <= size.x);
        assert!(r.y >= 80. && r.bottom() <= size.y);
        for i in 0..5 {
            let tr = card_tab_rect(size, i);
            assert!(tr.x >= r.x - 1. && tr.right() <= r.right() + 1.);
            assert!(tr.y >= r.y && tr.bottom() <= r.bottom());
        }
        let vp = card_viewport(size);
        assert!(vp.h >= 120. && vp.bottom() <= r.bottom() + 1.);
        crate::font::set_text_scale(1.0);
    }

    #[test]
    fn selected_name_stays_clear_of_card() {
        use crate::SnapshotSource;
        let mut s = crate::demo::Demo::new().snapshot(720);
        s.people.truncate(1);
        s.people[0].indoors = false;
        let size = vec2(960., 640.);
        let view = View::new(vec2(63.5, 46.5) * TILE, size, 3, &s);
        let pos = [view.origin + vec2(620., 320.) / 3.];
        let plates = layout_nameplates(&s, &pos, view, 1., size, Some(s.people[0].id), None, None, false, true, &[]);
        assert!(plates.iter().all(|p| !p.rect.overlaps(&card_rect(size))));
    }

    #[test]
    fn nameplates_avoid_blocked_panels() {
        use crate::SnapshotSource;
        let mut s = crate::demo::Demo::new().snapshot(720);
        s.people.truncate(1);
        s.people[0].indoors = false;
        let size = vec2(1280., 720.);
        let view = View::new(vec2(63.5, 46.5) * TILE, size, 3, &s);
        let pos = [view.origin + vec2(180., 220.) / 3.];
        let hud = crate::player_ui::player_hud_rect(size, false, 0);
        let plates = layout_nameplates(&s, &pos, view, 1., size, None, Some(s.people[0].id), None, false, true, &[hud]);
        assert!(plates.iter().all(|p| !p.rect.overlaps(&hud)));
    }

    #[test]
    fn top_bar_and_footer_scale_cleanly_at_2x() {
        crate::font::set_text_scale(2.0);
        for size in [vec2(1280., 720.), vec2(1366., 768.), vec2(1920., 1080.)] {
            let top = top_bar_rect(size, false);
            let spd = speed_bar_rect(size);
            assert!(top.right() <= spd.x, "üst çubuk hız barıyla çakıştı: {top:?} vs {spd:?}");
            assert!(spd.right() <= size.x, "hız barı taştı: {spd:?}");
            let map_r = footer_map_rect(size);
            assert!(map_r.right() <= size.x, "harita kutusu taştı: {map_r:?}");
            let acts = footer_action_rects(size);
            assert!(acts[3].2.right() < map_r.x);
            let vp = card_viewport(size);
            let card = card_rect(size);
            assert!(vp.bottom() <= card.bottom(), "kart viewport taştı: {vp:?} vs {card:?}");
        }
        crate::font::set_text_scale(1.0);
    }


    #[test]
    fn stats_clear_toolbar_at_minimum_size() {
        let size = vec2(960., 640.);
        let panel = stats_rect(size);
        assert!(panel.bottom() < footer_action_rects(size)[0].2.y);
        for i in 0..3 {
            let button = stats_tab_rect(size, i);
            assert!(button.h >= 26. && button.right() < panel.right());
            assert_eq!(stats_tab_at(size, button.center()), Some(StatsTab::ALL[i]));
        }
    }

    #[test]
    fn wrap_is_lossless_and_fits_width() {
        let cases = [
            "Ayşe Kurt [#25] ile Murat Bozkurt [#37] evlendi.",
            "Fidan Kara [#36] ile Can Kara [#46] çiftinin çocuğu Murat Kara [#103] doğdu.",
            "Efe Demir 10 oyla muhtar seçildi (vergi %3, ceza 0.77, koruma 0.53).",
            "Tokluk ########## %100",
            "Plan: tarla: puan 3.62, açlık 0.10, enerji 0.85, sağlık 0.97",
        ];
        for text in cases {
            for width in [120., 200., 300., 549.] {
                let parts = wrap(text, 17, width);
                assert!(!parts.is_empty());
                assert!(
                    parts.iter().all(|p| font::measure(p, 17) <= width + 0.01),
                    "{text:?} sığmadı"
                );
                assert!(!parts.iter().any(|p| p.contains('…')), "{text:?} kesildi");
                assert_eq!(
                    parts.join(" "),
                    text.split_whitespace().collect::<Vec<_>>().join(" "),
                    "{text:?} kayıp"
                );
            }
        }
    }

    #[test]
    fn ui_layout_fits_1080p_and_4k_logical_sizes() {
        for size in [vec2(1260., 780.), vec2(1280., 720.), vec2(1920., 1080.)] {
            let card = card_rect(size);
            assert!(card.x >= 0. && card.right() <= size.x);
            assert!(card.y >= 0. && card.bottom() <= size.y - 31.);
            let stats = stats_rect(size);
            assert!(stats.x >= 0. && stats.right() <= size.x);
            assert!(stats.y >= 0. && stats.bottom() <= size.y - 31.);
            let fs = card_tab_font_size(size);
            assert!((13..=15).contains(&fs), "sekme boyu {fs}");
            let mut right = 0.;
            for (i, t) in CardTab::ALL.into_iter().enumerate() {
                let tr = card_tab_rect(size, i);
                assert!(tr.x >= card.x && tr.right() <= card.right());
                // Sekmeler üst üste binmesin, boşluklu dizilsin.
                if i > 0 {
                    assert!(tr.x >= right + 3.9, "sekme çakışması {i}");
                }
                right = tr.right();
                let fitted = card_tab_fitted_label(t, size);
                let shown = shorten(fitted, fs, (tr.w - 6.).max(8.));
                assert!(
                    font::measure(&shown, fs) <= tr.w - 6. + 0.01,
                    "{t:?} taşıyor: {shown:?} genişlik {tr:?}"
                );
            }
            for i in 0..StatsTab::ALL.len() {
                let tr = stats_tab_rect(size, i);
                assert!(tr.x >= stats.x && tr.right() <= stats.right());
                assert!(font::measure(StatsTab::ALL[i].label(), 15) <= tr.w - 6.);
            }
            let acts = footer_action_rects(size);
            for idx in 1..acts.len() {
                assert!(acts[idx - 1].2.right() + 4. <= acts[idx].2.x);
            }
            assert!(acts[3].2.right() + 6. <= size.x - 144.);
            let cb = civic_banner_rect(size, true, true, "Narh: ekmek tavan 2,0 akçe").unwrap();
            assert!(cb.x >= 372. && cb.right() <= card.x - 12. + 0.01);
        }
    }

    #[test]
    fn narrow_640_at_2x_stays_inside_viewport() {
        crate::font::set_text_scale(2.0);
        let size = vec2(640., 640.);
        let top = top_bar_rect(size, false);
        let spd = speed_bar_rect(size);
        assert!(top.x >= 0. && spd.right() <= size.x);
        assert!(top.right() <= spd.x + 0.5, "dar ekranda üst çubuk çakıştı: {top:?} vs {spd:?}");
        let map_r = footer_map_rect(size);
        assert!(map_r.right() <= size.x);
        let acts = footer_action_rects(size);
        assert!(acts[0].2.x >= 8., "alt çubuk sola taştı: {:?}", acts[0].2);
        assert!(acts[3].2.right() < map_r.x);
        crate::font::set_text_scale(1.0);
    }

    #[test]
    fn chronicle_actor_names_are_clickable() {
        let size = vec2(1260., 780.);
        let entries = vec![ChronicleItem {
            event_id: Some(1),
            day: 12,
            text: "Bahar, 2. yıl: Efe Güneş ile Sevgi Kurt meydanda barıştı.".to_owned(),
            actors: vec![
                ChronicleActor { id: 11, name: "Efe Güneş".to_owned() },
                ChronicleActor { id: 22, name: "Sevgi Kurt".to_owned() },
            ],
        }];
        let (r, lines) = hud_chronicle_lines(size, &entries);
        let mut found = Vec::new();
        for (i, line) in lines.iter().enumerate() {
            let y = r.y + 55. + 20. * i as f32;
            for sp in &line.spans {
                if let Some(id) = sp.actor {
                    let hit = chronicle_actor_at(size, &entries, vec2(r.x + 33. + sp.x + sp.w * 0.5, y - 4.));
                    assert_eq!(hit, Some(id));
                    found.push(id);
                }
            }
        }
        assert!(found.contains(&11) && found.contains(&22), "bulunan: {found:?}");
    }

    #[test]
    fn nameplates_never_overlap_in_crowd() {
        use crate::SnapshotSource;
        let demo = crate::demo::Demo::new();
        let mut snap = demo.snapshot(20 * 1440 + 720);
        snap.people.truncate(20);
        for p in &mut snap.people {
            p.x = 63.5;
            p.y = 46.5;
            p.indoors = false;
            p.activity = kb_core::Activity::Celebrating;
            p.bubble = Some(kb_core::Bubble::Music);
        }
        let pos = crate::world::people_positions(&snap, &snap, 1.);
        let size = vec2(1260., 780.);
        let view = View::new(vec2(63.5, 46.5) * TILE, size, 3, &snap);
        let plates = layout_nameplates(&snap, &pos, view, 1., size, None, None, None, true, true, &[]);
        assert!(!plates.is_empty());
        for i in 0..plates.len() {
            for j in (i + 1)..plates.len() {
                assert!(
                    !plates[i].rect.overlaps(&plates[j].rect),
                    "etiketler çakıştı: {:?} vs {:?}",
                    plates[i],
                    plates[j]
                );
            }
        }
    }
}

// --- Yer/hayvan kartı: haritada binaya ya da hayvana tıklanınca (salt okunur). ---

/// Kart satırı: düz bilgi ya da tıklanınca kişi kartını açan bağlantı.
enum PlaceRow {
    Fact(String, String),
    Heading(String),
    Person(u32, String),
    Note(String),
}

fn place_rows(info: &kb_core::PlaceInfo, width: f32) -> Vec<PlaceRow> {
    let mut rows = Vec::new();
    for (k, v) in &info.facts {
        rows.push(PlaceRow::Fact(k.clone(), v.clone()));
    }
    for n in &info.notes {
        for line in wrap(n, 14, width) {
            rows.push(PlaceRow::Note(line));
        }
    }
    for (title, people) in &info.groups {
        rows.push(PlaceRow::Heading(title.clone()));
        if people.is_empty() {
            rows.push(PlaceRow::Note("— kimse yok".into()));
        }
        for (id, text) in people {
            rows.push(PlaceRow::Person(*id, text.clone()));
        }
    }
    rows
}

const PLACE_ROW_H: f32 = 22.;

fn place_body_top(r: Rect) -> f32 {
    r.y + 30. + 13. * font::pixel_scale(20) + 8. + 11. * font::pixel_scale(14) + 14.
}

fn place_visible_rows(r: Rect) -> usize {
    (((r.bottom() - 14.) - place_body_top(r)) / PLACE_ROW_H).floor().max(1.) as usize
}

pub fn place_max_scroll(size: Vec2, info: &kb_core::PlaceInfo) -> usize {
    let r = card_rect(size);
    place_rows(info, r.w - 36.).len().saturating_sub(place_visible_rows(r))
}

pub fn place_close_at(size: Vec2, mouse: Vec2) -> bool {
    close_btn_rect(card_rect(size)).contains(mouse)
}

/// Karttaki kişi satırına tıklandıysa kişi kimliği.
pub fn place_person_at(size: Vec2, info: &kb_core::PlaceInfo, scroll: usize, mouse: Vec2) -> Option<u32> {
    let r = card_rect(size);
    if !r.contains(mouse) {
        return None;
    }
    let top = place_body_top(r);
    if mouse.y < top {
        return None;
    }
    let i = ((mouse.y - top) / PLACE_ROW_H).floor() as usize;
    if i >= place_visible_rows(r) {
        return None;
    }
    match place_rows(info, r.w - 36.).into_iter().skip(scroll).nth(i) {
        Some(PlaceRow::Person(id, _)) => Some(id),
        _ => None,
    }
}

pub fn draw_place_card(atlas: &Atlas, info: &kb_core::PlaceInfo, size: Vec2, scroll: usize, mouse: Vec2) {
    let r = card_rect(size);
    atlas.panel(r);
    draw_rectangle(r.x + 8., r.y + 8., r.w - 16., 2., Color::new(0.93, 0.76, 0.45, 0.75));
    draw_close_btn(r, mouse);
    let x = r.x + 18.;
    let w = r.w - 36.;
    let title_y = r.y + 30. + 11. * font::pixel_scale(20);
    let title = wrap(&info.title, 20, w - 30.).into_iter().next().unwrap_or_default();
    font::draw(&title, x, title_y, 20, PAPER);
    let sub = wrap(&info.subtitle, 14, w).into_iter().next().unwrap_or_default();
    font::draw(&sub, x, title_y + 8. + 11. * font::pixel_scale(14), 14, GOLD_TEXT);
    let top = place_body_top(r);
    draw_rectangle(x, top - 7., w, 1., Color::new(0.48, 0.36, 0.34, 0.7));
    let rows = place_rows(info, w);
    let visible = place_visible_rows(r);
    for (k, row) in rows.iter().skip(scroll).take(visible).enumerate() {
        let ry = top + k as f32 * PLACE_ROW_H;
        let base = ry + 4. + 11. * font::pixel_scale(14);
        match row {
            PlaceRow::Fact(label, value) => {
                font::draw(label, x, base, 14, MUTED);
                let vx = x + (w * 0.38).max(font::measure(label, 14) + 10.);
                let v = wrap(value, 14, (x + w - vx).max(40.)).into_iter().next().unwrap_or_default();
                font::draw(&v, vx, base, 14, PAPER);
            }
            PlaceRow::Heading(t) => {
                font::draw(t, x, base, 14, GOLD_TEXT);
            }
            PlaceRow::Person(_, text) => {
                let hov = Rect::new(x - 4., ry, w + 8., PLACE_ROW_H).contains(mouse);
                if hov {
                    draw_rectangle(x - 4., ry + 1., w + 8., PLACE_ROW_H - 2., Color::new(1., 0.84, 0.55, 0.12));
                }
                let t = wrap(text, 14, w - 12.).into_iter().next().unwrap_or_default();
                font::draw(&format!("› {t}"), x + 4., base, 14, LINK);
            }
            PlaceRow::Note(t) => {
                font::draw(t, x, base, 14, MUTED);
            }
        }
    }
    if rows.len() > visible {
        let track = Rect::new(r.right() - 9., top, 3., visible as f32 * PLACE_ROW_H);
        draw_rectangle(track.x, track.y, track.w, track.h, BAR_BG);
        let max = rows.len() - visible;
        let th = (track.h * visible as f32 / rows.len() as f32).max(18.);
        let ty = track.y + (track.h - th) * scroll.min(max) as f32 / max as f32;
        draw_rectangle(track.x, ty, track.w, th, GOLD_TEXT);
    }
}

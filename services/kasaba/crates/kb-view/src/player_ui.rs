//! Oyuncu Modu arayüzü:
//! - Sol üst Oyuncu HUD'u (ihtiyaçlar, kese, güven, tutum özeti, isteğe bağlı Günlük)
//! - Önemli anlarda duraklatan pixel-art karar soru penceresi
//! - Kalıcı tutumlar ve soru anahtarları paneli (T)
//! - Başka kasabalılar için 6 seçenekli etkileşim menüsü
//! - Sonuç bildirimi (toast)

use crate::{
    atlas::Atlas,
    font,
    ui::{close_btn_rect, draw_bar, draw_close_btn, draw_pill, wrap},
    world::activity_label,
};
use kb_core::{
    InteractKind, PersonView, PlayerHudInfo, PlayerNotice, PlayerPrompt, PlayerStances, PromptKind,
};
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
const DARK_INK: Color = Color::new(0.16, 0.12, 0.16, 1.);
const DIVIDER: Color = Color::new(0.50, 0.35, 0.30, 1.);

fn text_at(text: &str, x: f32, y: f32, size: f32, c: Color) {
    font::draw(text, x, y, size as u16, c);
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

fn bar_color(v: f32) -> Color {
    if v >= 0.65 {
        POS
    } else if v >= 0.35 {
        GOLD_TEXT
    } else {
        NEG
    }
}

/// Küçük 9×7 pixel-art altın taç simgesi (sahiplenilen oyuncu rozeti).
pub fn draw_crown_icon(x: f32, y: f32, scale: f32) {
    let px = |dx: f32, dy: f32, w: f32, h: f32, c: Color| {
        draw_rectangle(x + dx * scale, y + dy * scale, w * scale, h * scale, c);
    };
    let dark = Color::from_rgba(138, 86, 36, 255);
    let gold = Color::from_rgba(246, 198, 92, 255);
    let hi = Color::from_rgba(255, 236, 166, 255);
    let gem = Color::from_rgba(93, 193, 195, 255);
    px(0., 6., 9., 1., dark);
    px(0., 2., 1., 4., gold);
    px(1., 3., 1., 3., gold);
    px(2., 4., 1., 2., gold);
    px(3., 2., 1., 4., gold);
    px(4., 1., 1., 5., hi);
    px(5., 2., 1., 4., gold);
    px(6., 4., 1., 2., gold);
    px(7., 3., 1., 3., gold);
    px(8., 2., 1., 4., gold);
    px(4., 4., 1., 1., gem);
    px(1., 5., 7., 1., gold);
}

// ---------------------------------------------------------------------------
// 1. Sol Üst Oyuncu HUD'u
// ---------------------------------------------------------------------------

fn hud_vscale() -> f32 {
    let k = crate::font::text_scale_factor();
    1.0 + (k - 1.0) * 0.42
}

fn hud_is_compact(r: Rect) -> bool {
    r.h + 1. < 350. * hud_vscale()
}

pub fn player_hud_rect(size: Vec2, _show_journal: bool, _goal_count: usize) -> Rect {
    // Erişilebilirlik ölçeği: panel genişliği ve içeriği yazıyla birlikte büyür.
    let k = crate::font::text_scale_factor();
    let vk = hud_vscale();
    // İki yan panel (OYUNCU + kart) büyük ölçekte üst üste binmesin:
    // her biri pencere genişliğinin yarısını geçemez.
    let w = (348. * k).min((size.x - 48.) / 2.).max(200.);
    let top_y = crate::ui::top_bar_bottom() + 6.;
    let chron_y = crate::ui::chronicle_rect(size, 4).y;
    let journal_reserve = (88. * vk).max(90.);
    let max_h = (chron_y - top_y - 16. - journal_reserve).max(168.);
    let full_h = 350. * vk;
    let compact_h = (188. * vk).min(max_h);
    let h = if full_h <= max_h { full_h } else { compact_h };
    Rect::new(16., top_y, w, h)
}

/// Günlük çekmecesi: ana HUD'un altında, kronik kutusunun üstünde kalan
/// bağımsız kaydırılabilir alan. Yükseklik pencereden hesaplanır; içerik
/// sığmazsa kaydırma ile tüm hedeflere ulaşılır.
pub fn player_journal_rect(size: Vec2) -> Rect {
    let hud = player_hud_rect(size, false, 0);
    let chron = crate::ui::chronicle_rect(size, 4);
    let y = hud.bottom() + 8.;
    let avail = (chron.y - 8. - y).max(0.);
    let h = avail.clamp(0., 340.);
    Rect::new(hud.x, y, hud.w, h)
}

/// Çekmecede aynı anda görünen hedef satır sayısı.
pub fn player_journal_visible(size: Vec2) -> usize {
    let vk = hud_vscale();
    let r = player_journal_rect(size);
    if r.h < 72. * vk {
        return 0;
    }
    (((r.h - 36. * vk) / (40. * vk)).floor() as usize).clamp(1, 8)
}

pub fn player_journal_max_scroll(size: Vec2, goal_count: usize) -> usize {
    goal_count.saturating_sub(player_journal_visible(size).max(1))
}

/// Görünür satırın çekmece içindeki dikdörtgeni (tıklama ile çizim aynı veri).
pub fn player_journal_row_rect(size: Vec2, view_row: usize) -> Rect {
    let vk = hud_vscale();
    let r = player_journal_rect(size);
    Rect::new(r.x + 14., r.y + 30. * vk + view_row as f32 * 40. * vk, r.w - 28., 38. * vk)
}

pub enum PlayerHudHit {
    Focus,
    Release,
    OpenStances,
    ToggleJournal,
    PickRelation(u32),
    JournalGoal(usize),
}

fn hud_focus_rect(r: Rect) -> Rect {
    let bh = (9. * font::pixel_scale(14) + 6.).ceil().max(23.);
    let rw = (font::measure("Bırak", 14) + 14.).ceil().max(56.);
    let fw = (font::measure("Odak", 14) + 14.).ceil().max(58.);
    Rect::new(r.right() - 14. - rw - 6. - fw, r.y + 10., fw, bh)
}

fn hud_release_rect(r: Rect) -> Rect {
    let bh = (9. * font::pixel_scale(14) + 6.).ceil().max(23.);
    let rw = (font::measure("Bırak", 14) + 14.).ceil().max(56.);
    Rect::new(r.right() - 14. - rw, r.y + 10., rw, bh)
}

fn hud_btn_h() -> f32 {
    (9. * font::pixel_scale(15) + 8.).ceil().max(26.)
}

fn hud_button_y(r: Rect) -> f32 {
    // Ölçek büyüyünce içerik alta taşabilir; düğmeler her durumda basılabilir kalır.
    let vk = hud_vscale();
    let bh = hud_btn_h();
    if hud_is_compact(r) {
        r.bottom() - 12. - bh
    } else {
        (r.y + 298. * vk).min(r.bottom() - 28. * vk - bh)
    }
}

fn hud_btn_w(r: Rect) -> f32 {
    // Dar pencerede panel yarı genişlikle sınırlanır; düğmeler panele sığar.
    ((r.w - 36.) / 2.).floor()
}

fn hud_stances_btn_rect(r: Rect) -> Rect {
    Rect::new(r.x + 14., hud_button_y(r), hud_btn_w(r), hud_btn_h())
}

fn hud_journal_btn_rect(r: Rect) -> Rect {
    let bw = hud_btn_w(r);
    Rect::new(r.x + 14. + bw + 8., hud_button_y(r), r.w - 36. - bw, hud_btn_h())
}

struct HudMetrics {
    div1_y: f32,
    name_y: f32,
    sub_y: f32,
    cash_y: f32,
    needs_top: f32,
    need_row_h: f32,
    rel_div_y: f32,
    rel_hdr_y: f32,
    rel_start_y: f32,
    rel_row_h: f32,
    st_div_y: f32,
    st1_y: f32,
    st2_y: f32,
}

fn hud_metrics(r: Rect) -> HudMetrics {
    let vk = hud_vscale();
    let focus_r = hud_focus_rect(r);
    let div1_y = (focus_r.bottom() + 4.).max(r.y + 37. * vk);
    let name_y = div1_y + 3. + 9. * font::pixel_scale(19);
    let sub_y = name_y + 3. + 9. * font::pixel_scale(15);
    let cash_y = sub_y + 3. + 9. * font::pixel_scale(14);
    let needs_top = (cash_y + 6.).max(r.y + 98. * vk);
    let need_row_h = (9. * font::pixel_scale(14) + 3.).max(20. * vk);
    let rel_div_y = needs_top + 3. * need_row_h + 3.;
    let rel_hdr_y = rel_div_y + 3. + 9. * font::pixel_scale(14);
    let rel_start_y = rel_hdr_y + 3.;
    let rel_row_h = (9. * font::pixel_scale(14) + 1.).max(18. * vk);
    let st_div_y = rel_start_y + 3. * rel_row_h + 3.;
    let st1_y = st_div_y + 3. + 9. * font::pixel_scale(14);
    let st2_y = st1_y + 3. + 9. * font::pixel_scale(14);
    HudMetrics {
        div1_y,
        name_y,
        sub_y,
        cash_y,
        needs_top,
        need_row_h,
        rel_div_y,
        rel_hdr_y,
        rel_start_y,
        rel_row_h,
        st_div_y,
        st1_y,
        st2_y,
    }
}

pub fn player_hud_hit(
    size: Vec2,
    info: &PlayerHudInfo,
    show_journal: bool,
    journal_scroll: usize,
    mouse: Vec2,
) -> Option<PlayerHudHit> {
    let r = player_hud_rect(size, show_journal, info.goals.len());
    if r.contains(mouse) {
        if hud_focus_rect(r).contains(mouse) {
            return Some(PlayerHudHit::Focus);
        }
        if hud_release_rect(r).contains(mouse) {
            return Some(PlayerHudHit::Release);
        }
        if hud_stances_btn_rect(r).contains(mouse) {
            return Some(PlayerHudHit::OpenStances);
        }
        if hud_journal_btn_rect(r).contains(mouse) {
            return Some(PlayerHudHit::ToggleJournal);
        }
        if hud_is_compact(r) {
            return None;
        }
        let m = hud_metrics(r);
        let mut y = m.rel_start_y;
        for (id, _, _) in info.trusted.iter().take(2) {
            if Rect::new(r.x + 14., y, r.w - 28., m.rel_row_h).contains(mouse) {
                return Some(PlayerHudHit::PickRelation(*id));
            }
            y += m.rel_row_h;
        }
        if let Some((id, _, _)) = info.distrusted.first() {
            if Rect::new(r.x + 14., y, r.w - 28., m.rel_row_h).contains(mouse) {
                return Some(PlayerHudHit::PickRelation(*id));
            }
        }
        return None;
    }
    // Çekmece satırına tıklanınca hedef kaydırılır (çizimle aynı dikdörtgen).
    if show_journal {
        if let Some(idx) = player_journal_hit(size, info.goals.len(), journal_scroll, mouse) {
            return Some(PlayerHudHit::JournalGoal(idx));
        }
    }
    None
}

pub fn player_journal_hit(size: Vec2, goal_count: usize, scroll: usize, mouse: Vec2) -> Option<usize> {
    let r = player_journal_rect(size);
    if !r.contains(mouse) || player_journal_visible(size) == 0 {
        return None;
    }
    for row in 0..player_journal_visible(size) {
        if player_journal_row_rect(size, row).contains(mouse) {
            let idx = scroll + row;
            if idx < goal_count {
                return Some(idx);
            }
        }
    }
    None
}

pub fn draw_player_hud(
    atlas: &Atlas,
    info: &PlayerHudInfo,
    show_journal: bool,
    journal_scroll: usize,
    size: Vec2,
    mouse: Vec2,
) {
    let r = player_hud_rect(size, show_journal, info.goals.len());
    let vk = hud_vscale();
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);

    let focus_r = hud_focus_rect(r);
    let hdr_row = Rect::new(r.x, r.y + 10., r.w, focus_r.h);
    draw_crown_icon(r.x + 14., hdr_row.y + ((hdr_row.h - 12.) * 0.5).floor(), 2.);
    let title_max = (focus_r.x - (r.x + 36.) - 6.).max(40.);
    let oy_lbl = shorten("OYUNCU", 15, title_max);
    text_at(&oy_lbl, r.x + 36., font::centered_baseline(hdr_row, &oy_lbl, 15), 15., GOLD_TEXT);

    for (btn_r, lbl, active_col) in [
        (focus_r, "Odak", TEAL),
        (hud_release_rect(r), "Bırak", NEG),
    ] {
        let hov = btn_r.contains(mouse);
        draw_pill(
            btn_r,
            if hov { active_col } else { CARD_BG },
            if hov { active_col } else { DIVIDER },
            lbl,
            14,
            if hov { DARK_INK } else { PAPER },
        );
    }

    let m = hud_metrics(r);
    let btn_top = hud_button_y(r);
    draw_rectangle(r.x + 14., m.div1_y, r.w - 28., 1., DIVIDER);

    let name = shorten(&info.name, 19, r.w - 28.);
    text_at(&name, r.x + 14., m.name_y, 19., PAPER);
    let sub = shorten(
        &format!("{} · {}", info.household_label, activity_label(info.activity)),
        15,
        r.w - 28.,
    );
    if m.sub_y + 2. < btn_top {
        text_at(&sub, r.x + 14., m.sub_y, 15., LINK);
    }

    let cash_line = format!(
        "Kese {:.1} · Hane {:.0} · Gıda {:.1}",
        kb_core::kurus_to_akce(info.coins_cents),
        kb_core::kurus_to_akce(info.home_coins_cents),
        info.home_food
    );
    if m.cash_y + 2. < btn_top {
        text_at(&shorten(&cash_line, 14, r.w - 28.), r.x + 14., m.cash_y, 14., GOLD_TEXT);
    }

    let compact = hud_is_compact(r);
    // Dar görünümde çubukları tek satırda, kısa sayısal özetle göster.
    if compact {
        let line = format!(
            "Tok %{} · Sağlık %{} · Enerji %{}",
            ((1. - info.hunger) * 100.).round(),
            (info.health * 100.).round(),
            (info.energy * 100.).round()
        );
        let need_y = m.cash_y + 3. + 9. * font::pixel_scale(14);
        if need_y + 4. < btn_top {
            text_at(&shorten(&line, 14, r.w - 28.), r.x + 14., need_y, 14., PAPER);
        }
    } else {
        // 2 sütunlu 6 temel ihtiyaç çubuğu — etiket ile çubuk arasında temiz boşluk
        let needs = [
            ("Tokluk", (1. - info.hunger).clamp(0., 1.)),
            ("Enerji", info.energy),
            ("Sağlık", info.health),
            ("Isı", info.warmth),
            ("Sosyal", info.social),
            ("Güven", info.safety),
        ];
        let col_w = ((r.w - 28. - 10.) / 2.).floor();
        let lbl_w = (font::measure("Tokluk", 14) + 8.).min(col_w * 0.55);
        let bar_w = (col_w - lbl_w - 4.).max(24.);
        for (i, (lbl, val)) in needs.iter().enumerate() {
            let col = (i % 2) as f32;
            let row = (i / 2) as f32;
            let nx = r.x + 14. + col * (col_w + 10.);
            let ny = m.needs_top + row * m.need_row_h;
            let nr = Rect::new(nx, ny, col_w, m.need_row_h);
            text_at(lbl, nx, font::centered_baseline(nr, lbl, 14), 14., PAPER);
            draw_bar(nx + lbl_w, ny + ((m.need_row_h - 10.) * 0.5).max(2.), bar_w, 10., *val, bar_color(*val));
        }

        draw_rectangle(r.x + 14., m.rel_div_y, r.w - 28., 1., DIVIDER);
        text_at("YAKINLAR / İLİŞKİLER", r.x + 14., m.rel_hdr_y, 14., GOLD_TEXT);

        let mut y = m.rel_start_y;
        if info.trusted.is_empty() && info.distrusted.is_empty() {
            let empty_r = Rect::new(r.x + 14., y, r.w - 28., m.rel_row_h);
            text_at("Henüz belirgin bağ yok.", r.x + 14., font::centered_baseline(empty_r, "Henüz belirgin bağ yok.", 14), 14., MUTED);
        } else {
            for (_, name, val) in info.trusted.iter().take(2) {
                let row_r = Rect::new(r.x + 14., y, r.w - 28., m.rel_row_h);
                if row_r.contains(mouse) {
                    draw_rectangle(row_r.x, row_r.y, row_r.w, row_r.h, Color::new(0.34, 0.27, 0.33, 0.85));
                }
                let ps = format!("{:+}%", (val * 100.).round() as i32);
                let pw = font::measure(&ps, 14);
                let ty = font::centered_baseline(row_r, name, 14);
                text_at(&shorten(name, 14, (row_r.w - pw - 12.).max(40.)), r.x + 16., ty, 14., LINK);
                text_at(&ps, r.right() - 16. - pw, ty, 14., POS);
                y += m.rel_row_h;
            }
            if let Some((_, name, val)) = info.distrusted.first() {
                let row_r = Rect::new(r.x + 14., y, r.w - 28., m.rel_row_h);
                if row_r.contains(mouse) {
                    draw_rectangle(row_r.x, row_r.y, row_r.w, row_r.h, Color::new(0.40, 0.23, 0.25, 0.85));
                }
                let ps = format!("{:+}%", (val * 100.).round() as i32);
                let pw = font::measure(&ps, 14);
                let ty = font::centered_baseline(row_r, name, 14);
                text_at(&shorten(name, 14, (row_r.w - pw - 12.).max(40.)), r.x + 16., ty, 14., NEG);
                text_at(&ps, r.right() - 16. - pw, ty, 14., NEG);
            }
        }

        if m.st_div_y + 16. < btn_top {
            draw_rectangle(r.x + 14., m.st_div_y, r.w - 28., 1., DIVIDER);
            fn short_tag(s: &str) -> &str {
                match s {
                    "Kendi karakteri" => "Oto",
                    "Her zaman dürüst" => "Dürüst",
                    "Asla çalma" => "Asla",
                    "Yalnız açsam" => "Açsam",
                    "Doğruyu anlat" => "Doğru",
                    "Yalan / iftira" => "Yalan",
                    "Ölçülü yardım" => "Ölçülü",
                    "Cömert yardım" => "Cömert",
                    other => other,
                }
            }
            if m.st1_y + 2. < btn_top {
                if let Some(title) = &info.pending_prompt_title {
                    text_at(
                        &shorten(&format!("! BEKLEYEN: {title}"), 14, r.w - 28.),
                        r.x + 14.,
                        m.st1_y,
                        14.,
                        GOLD_TEXT,
                    );
                } else if let Some(goal) = &info.manual_goal {
                    text_at(
                        &shorten(&format!("→ Hedef: {}", goal.place), 14, r.w - 28.),
                        r.x + 14.,
                        m.st1_y,
                        14.,
                        TEAL,
                    );
                } else {
                    let st1 = format!(
                        "Tartı: {} · Hırsız: {}",
                        short_tag(info.stances.sell.label()),
                        short_tag(info.stances.theft.label())
                    );
                    text_at(&shorten(&st1, 14, r.w - 28.), r.x + 14., m.st1_y, 14., PAPER);
                }
            }
            let st2 = format!(
                "Yardım: {} · Dedikodu: {}",
                short_tag(info.stances.gift.label()),
                short_tag(info.stances.gossip.label())
            );
            if m.st2_y + 2. < btn_top {
                text_at(&shorten(&st2, 14, r.w - 28.), r.x + 14., m.st2_y, 14., MUTED);
            }
        }
    }
    let st_btn = hud_stances_btn_rect(r);
    let st_hov = st_btn.contains(mouse);
    draw_pill(
        st_btn,
        if st_hov { GOLD_TEXT } else { CARD_BG },
        GOLD_TEXT,
        "Tutumlar (T)",
        15,
        if st_hov { DARK_INK } else { PAPER },
    );

    let g_btn = hud_journal_btn_rect(r);
    let g_hov = g_btn.contains(mouse);
    let g_bg = if show_journal {
        TEAL
    } else if g_hov {
        Color::new(0.36, 0.28, 0.34, 1.)
    } else {
        CARD_BG
    };
    draw_pill(
        g_btn,
        g_bg,
        TEAL,
        if show_journal { "Günlük ✓ (G)" } else { "Günlük (G)" },
        15,
        if show_journal { DARK_INK } else { PAPER },
    );

    // Kompakt günlük özeti: çekmece kapalıyken bile ilk tamamlanmamış hedef görünür.
    if !compact && !info.goals.is_empty() {
        let done = info.goals.iter().filter(|g| g.done).count();
        let first_open = info
            .goals
            .iter()
            .find(|g| !g.done)
            .map(|g| g.title.as_str())
            .unwrap_or("tamamlandı");
        let summary = format!(
            "Günlük {}/{} · {} (G: tümü)",
            done,
            info.goals.len(),
            first_open
        );
        text_at(
            &shorten(&summary, 13, r.w - 28.),
            r.x + 14.,
            r.bottom() - 2. * font::pixel_scale(13) - 5.,
            13.,
            MUTED,
        );
    }

    if show_journal {
        let jr = player_journal_rect(size);
        let vis = player_journal_visible(size);
        if vis > 0 {
            atlas.panel(jr);
            let done = info.goals.iter().filter(|g| g.done).count();
            let scroll = journal_scroll.min(player_journal_max_scroll(size, info.goals.len()));
            let total = info.goals.len();
            let header = if total > vis {
                format!(
                    "GÜNLÜK {}/{} · {}-{} (tekerlek/PgUp-PgDn)",
                    done,
                    total,
                    scroll + 1,
                    (scroll + vis).min(total)
                )
            } else {
                format!("GÜNLÜK HEDEFLERİ {done}/{total}")
            };
            let hdr_r = Rect::new(jr.x, jr.y + 4., jr.w, 24. * vk);
            text_at(
                &shorten(&header, 14, jr.w - 28.),
                jr.x + 14.,
                font::centered_baseline(hdr_r, &header, 14),
                14.,
                GOLD_TEXT,
            );
            for row in 0..vis {
                let idx = scroll + row;
                let Some(goal) = info.goals.get(idx) else {
                    break;
                };
                // Çizim ile tıklama aynı dikdörtgeni kullanır.
                let gr = player_journal_row_rect(size, row);
                if gr.contains(mouse) {
                    draw_rectangle(gr.x, gr.y, gr.w, gr.h, Color::new(0.34, 0.27, 0.33, 0.85));
                }
                let mark = if goal.done { "✓ " } else { "· " };
                let col = if goal.done { POS } else { PAPER };
                let title_s = shorten(&format!("{mark}{}", goal.title), 14, jr.w - 30.);
                let top_h = (gr.h * 0.54).floor();
                let top_r = Rect::new(gr.x, gr.y, gr.w, top_h);
                text_at(&title_s, gr.x + 2., font::centered_baseline(top_r, &title_s, 14), 14., col);
                let bot_r = Rect::new(gr.x, gr.y + top_h, gr.w, gr.h - top_h);
                let compact_det = goal.detail.replace("Ambar ", "");
                let bar_w = (gr.w * 0.44).clamp(72., 150.);
                draw_bar(
                    gr.x + 4.,
                    bot_r.y + ((bot_r.h - 9.) * 0.5).max(1.),
                    bar_w,
                    9.,
                    goal.progress,
                    if goal.done { POS } else { GOLD_TEXT },
                );
                let det = shorten(&compact_det, 13, (gr.w - bar_w - 18.).max(30.));
                text_at(
                    &det,
                    gr.right() - 4. - font::measure(&det, 13),
                    font::centered_baseline(bot_r, &det, 13),
                    13.,
                    MUTED,
                );
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 2. Duraklatan Karar Soru Penceresi (Layer b)
// ---------------------------------------------------------------------------

fn prompt_option_pitch(prompt: &PlayerPrompt) -> (f32, f32) {
    let k = crate::font::text_scale_factor();
    if prompt.options.len() > 6 {
        (46. * k, 41. * k)
    } else {
        (56. * k, 49. * k)
    }
}

pub fn prompt_modal_rect(size: Vec2, prompt: &PlayerPrompt) -> Rect {
    let k = crate::font::text_scale_factor();
    let w = (748. * k).min(size.x - 32.);
    let flag_h = if prompt.has_morning_flags { 40. * k } else { 0. };
    let (pitch, _) = prompt_option_pitch(prompt);
    let opt_h = prompt.options.len() as f32 * pitch;
    let h = (134.*k + flag_h + opt_h).clamp(260., size.y - 32.);
    Rect::new(((size.x - w) / 2.).max(16.), ((size.y - h) / 2.).max(16.), w, h)
}

pub enum PromptHit {
    ToggleMarket,
    ToggleTavern,
    Option(usize),
}

fn prompt_flag_rects(r: Rect) -> (Rect, Rect) {
    let k = crate::font::text_scale_factor();
    let y = r.y + 92. * k;
    let bw = ((r.w - 52.) / 2.).floor();
    (Rect::new(r.x + 20., y, bw, 28. * k), Rect::new(r.x + 32. + bw, y, bw, 28. * k))
}

fn prompt_option_rect(r: Rect, prompt: &PlayerPrompt, i: usize) -> Rect {
    let k = crate::font::text_scale_factor();
    let start_y = r.y + 94. * k + if prompt.has_morning_flags { 40. * k } else { 0. };
    let (pitch, box_h) = prompt_option_pitch(prompt);
    let available = r.bottom() - start_y - 30.*k;
    let count = prompt.options.len().max(1);
    let cols = if count as f32 * pitch > available { 2 } else { 1 };
    let step = pitch.min(available / count.div_ceil(cols) as f32);
    let width = (r.w - 32.) / cols as f32;
    Rect::new(r.x + 20. + (i%cols) as f32 * width, start_y + (i/cols) as f32 * step, width - 8., box_h.min(step-4.))
}

pub fn prompt_option_visible(size: Vec2, prompt: &PlayerPrompt, i: usize) -> bool {
    let r = prompt_modal_rect(size, prompt);
    prompt_option_rect(r, prompt, i).bottom() <= r.bottom() - 26.
}

pub fn prompt_modal_hit(size: Vec2, prompt: &PlayerPrompt, mouse: Vec2) -> Option<PromptHit> {
    let r = prompt_modal_rect(size, prompt);
    if !r.contains(mouse) {
        return None;
    }
    if prompt.has_morning_flags {
        let (mr, tr) = prompt_flag_rects(r);
        if mr.contains(mouse) {
            return Some(PromptHit::ToggleMarket);
        }
        if tr.contains(mouse) {
            return Some(PromptHit::ToggleTavern);
        }
    }
    for i in 0..prompt.options.len() {
        let or = prompt_option_rect(r, prompt, i);
        if or.bottom() > r.bottom() - 26. {
            break;
        }
        if or.contains(mouse) {
            return Some(PromptHit::Option(i));
        }
    }
    None
}

pub fn draw_prompt_modal(
    atlas: &Atlas,
    prompt: &PlayerPrompt,
    market_on: bool,
    tavern_on: bool,
    size: Vec2,
    mouse: Vec2,
) {
    draw_rectangle(0., 0., size.x, size.y, Color::new(0.06, 0.05, 0.09, 0.56));
    let r = prompt_modal_rect(size, prompt);
    let k = crate::font::text_scale_factor();
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 3., GOLD_TEXT);

    draw_crown_icon(r.x + 20., r.y + 18. * k, 2.);
    let badge = match prompt.kind {
        PromptKind::MorningPlan => "SABAH KARARI",
        PromptKind::ElectionCandidacy | PromptKind::ElectionVote => "MUHTARLIK SEÇİMİ",
        PromptKind::MarriageProposal => "EVLİLİK TEKLİFİ",
        PromptKind::LargeLoanOffer | PromptKind::LargeLoanRepay => "BORÇ KARARI",
        PromptKind::MarketSale => "PAZAR TARTISI",
        PromptKind::Succession => "HALEFİYET",
    };
    text_at(badge, r.x + 44., r.y + 31. * k, 15., GOLD_TEXT);
    let pause_lbl = "DURAKLATILDI · 1×";
    text_at(
        pause_lbl,
        r.right() - 20. - font::measure(pause_lbl, 14),
        r.y + 31. * k,
        14.,
        NEG,
    );

    text_at(&shorten(&prompt.title, 21, r.w - 40.), r.x + 20., r.y + 58. * k, 21., PAPER);
    text_at(&shorten(&prompt.subtitle, 15, r.w - 40.), r.x + 20., r.y + 80. * k, 15., LINK);
    draw_rectangle(r.x + 20., r.y + 86. * k, r.w - 40., 1., DIVIDER);

    if prompt.has_morning_flags {
        let (mr, tr) = prompt_flag_rects(r);
        for (fr, on, lbl) in [
            (mr, market_on, "Pazara uğra (alışveriş)"),
            (tr, tavern_on, "Akşam meyhaneye git"),
        ] {
            let hov = fr.contains(mouse);
            draw_rectangle(
                fr.x,
                fr.y,
                fr.w,
                fr.h,
                if on {
                    Color::new(0.24, 0.34, 0.28, 1.)
                } else if hov {
                    Color::new(0.32, 0.26, 0.33, 1.)
                } else {
                    CARD_BG
                },
            );
            draw_rectangle_lines(fr.x, fr.y, fr.w, fr.h, 1., if on { POS } else { DIVIDER });
            let box_s = if on { "[✓]" } else { "[ ]" };
            let box_w = font::measure(box_s, 15);
            let fy = font::centered_baseline(fr, lbl, 15);
            text_at(box_s, fr.x + 10., fy, 15., if on { POS } else { MUTED });
            let lbl_x = fr.x + 10. + box_w + 8.;
            text_at(
                &shorten(lbl, 15, (fr.right() - 10. - lbl_x).max(20.)),
                lbl_x,
                fy,
                15.,
                PAPER,
            );
        }
    }

    let mut shown_opts = 0usize;
    for (i, opt) in prompt.options.iter().enumerate() {
        let or = prompt_option_rect(r, prompt, i);
        if or.bottom() > r.bottom() - 26. {
            break;
        }
        shown_opts += 1;
        let hov = or.contains(mouse);
        let compact = or.h < 45.*k;
        let accent = match opt.tone {
            1 => POS,
            2 => NEG,
            _ => GOLD_TEXT,
        };
        draw_rectangle(
            or.x,
            or.y,
            or.w,
            or.h,
            if hov {
                Color::new(0.34, 0.27, 0.34, 1.)
            } else {
                CARD_BG
            },
        );
        draw_rectangle(or.x + 1., or.y + 1., or.w - 2., 1., Color::new(1., 0.94, 0.82, 0.08));
        draw_rectangle(or.x, or.y, if hov { 5. } else { 4. }, or.h, accent);
        draw_rectangle_lines(
            or.x,
            or.y,
            or.w,
            or.h,
            1.,
            if hov { GOLD_TEXT } else { DIVIDER },
        );

        let badge_h = (9. * font::pixel_scale(15) + 6.).ceil().max(if compact { 22. } else { 24. }).min(or.h - 4.);
        let badge_w = (font::measure("9", 15) + 14.).ceil().max(24.);
        let badge_r = Rect::new(
            or.x + 12.,
            or.y + ((or.h - badge_h) * 0.5).floor(),
            badge_w,
            badge_h,
        );
        draw_pill(
            badge_r,
            if hov { GOLD_TEXT } else { BAR_BG },
            if hov { PAPER } else { DIVIDER },
            &format!("{}", i + 1),
            15,
            if hov { DARK_INK } else { GOLD_TEXT },
        );

        let tx = badge_r.right() + 10.;
        let max_w = (or.right() - 10. - tx).max(40.);
        if or.h < 36. * hud_vscale() {
            let lbl = shorten(&opt.label, 15, max_w);
            text_at(&lbl, tx, font::centered_baseline(or, &lbl, 15), 15., if hov { GOLD_TEXT } else { PAPER });
        } else {
            let top_r = Rect::new(tx, or.y + 2., max_w, (or.h * 0.52).floor());
            let bot_r = Rect::new(tx, top_r.bottom(), max_w, or.bottom() - top_r.bottom() - 2.);
            let lfs = if compact { 15u16 } else { 16u16 };
            let dfs = if compact { 13u16 } else { 14u16 };
            let lbl = shorten(&opt.label, lfs, max_w);
            let det = shorten(&opt.detail, dfs, max_w);
            text_at(&lbl, tx, font::centered_baseline(top_r, &lbl, lfs), f32::from(lfs), if hov { GOLD_TEXT } else { PAPER });
            text_at(&det, tx, font::centered_baseline(bot_r, &det, dfs), f32::from(dfs), MUTED);
        }
    }

    let extra_note = (shown_opts < prompt.options.len())
        .then(|| format!("+{} diğer seçenek", prompt.options.len() - shown_opts));
    let extra_w = extra_note.as_ref().map_or(0., |s| font::measure(s, 13) + 14.);
    let foot = shorten(
        "1-9 tuşları veya tıkla · Seçimden sonra akış devam eder",
        14,
        (r.w - 40. - extra_w).max(120.),
    );
    text_at(&foot, r.x + 20., r.bottom() - 10., 14., MUTED);
    if let Some(ex) = extra_note {
        text_at(&ex, r.right() - 20. - font::measure(&ex, 13), r.bottom() - 10., 13., LINK);
    }
}

// ---------------------------------------------------------------------------
// 3. Kalıcı Tutumlar Paneli (Layer a — T tuşu)
// ---------------------------------------------------------------------------

pub fn stances_panel_rect(size: Vec2) -> Rect {
    let w = 820.0_f32.min(size.x - 32.);
    let h = (size.y - 56.).clamp(544., 592.).min(size.y - 32.);
    Rect::new(((size.x - w) / 2.).max(16.), ((size.y - h) / 2.).clamp(16., 120.), w, h)
}

pub enum StancePanelHit {
    Close,
    CycleStance(usize),
    TogglePrompt(usize),
}

fn stance_layout(r: Rect) -> (f32, f32, f32, f32, f32) {
    let s19 = font::pixel_scale(19);
    let s14 = font::pixel_scale(14);
    let s15 = font::pixel_scale(15);
    let hdr_h = (9. * s19 + 18.).max(42.);
    let sub_h = (9. * s14 + 8.).max(22.);
    let rows_y = r.y + hdr_h + sub_h;
    let foot_h = (11. * s14 + 12.).max(28.);
    let tog_hdr_h = (9. * s15 + 12.).max(28.);
    let tog_h = (9. * s14 + 8.).max(28.);
    let tog_block = tog_hdr_h + 3. * (tog_h + 5.);
    let avail_rows = (r.bottom() - foot_h - tog_block - 8. - rows_y).max(7. * 30.);
    let pitch = (avail_rows / 7.).min(45.);
    let row_h = (pitch - 6.).max(26.);
    let tog_div_y = (rows_y + 7. * pitch + 2.).max(r.y + 388.);
    let tog_y = (tog_div_y + tog_hdr_h).max(r.y + 416.);
    (rows_y, pitch, row_h, tog_div_y, tog_y)
}

fn stance_row_rect(r: Rect, i: usize) -> Rect {
    let (rows_y, pitch, row_h, _, _) = stance_layout(r);
    Rect::new(r.x + 20., rows_y + i as f32 * pitch, r.w - 40., row_h)
}

fn stance_toggle_rect(r: Rect, i: usize) -> Rect {
    let (_, _, _, _, tog_y) = stance_layout(r);
    let col = (i % 2) as f32;
    let row = (i / 2) as f32;
    let w = ((r.w - 52.) / 2.).floor();
    let tog_h = (9. * font::pixel_scale(14) + 8.).max(28.);
    Rect::new(r.x + 20. + col * (w + 12.), tog_y + row * (tog_h + 5.), w, tog_h)
}

pub fn stances_panel_hit(size: Vec2, mouse: Vec2) -> Option<StancePanelHit> {
    let r = stances_panel_rect(size);
    if !r.contains(mouse) {
        return None;
    }
    if close_btn_rect(r).contains(mouse) || (mouse.x > r.right() - 40. && mouse.y < r.y + 38.) {
        return Some(StancePanelHit::Close);
    }
    for i in 0..7 {
        if stance_row_rect(r, i).contains(mouse) {
            return Some(StancePanelHit::CycleStance(i));
        }
    }
    for i in 0..5 {
        if stance_toggle_rect(r, i).contains(mouse) {
            return Some(StancePanelHit::TogglePrompt(i));
        }
    }
    None
}

pub fn apply_stance_click(mut st: PlayerStances, hit: StancePanelHit) -> PlayerStances {
    match hit {
        StancePanelHit::Close => {}
        StancePanelHit::CycleStance(0) => st.sell = st.sell.next(),
        StancePanelHit::CycleStance(1) => st.loan_offer = st.loan_offer.next(),
        StancePanelHit::CycleStance(2) => st.loan_repay = st.loan_repay.next(),
        StancePanelHit::CycleStance(3) => st.gift = st.gift.next(),
        StancePanelHit::CycleStance(4) => st.theft = st.theft.next(),
        StancePanelHit::CycleStance(5) => st.gossip = st.gossip.next(),
        StancePanelHit::CycleStance(6) => st.donate = st.donate.next(),
        StancePanelHit::CycleStance(_) => {}
        StancePanelHit::TogglePrompt(0) => st.ask_morning = !st.ask_morning,
        StancePanelHit::TogglePrompt(1) => st.ask_election = !st.ask_election,
        StancePanelHit::TogglePrompt(2) => st.ask_marriage = !st.ask_marriage,
        StancePanelHit::TogglePrompt(3) => st.ask_large_loan = !st.ask_large_loan,
        StancePanelHit::TogglePrompt(4) => st.ask_sell = !st.ask_sell,
        StancePanelHit::TogglePrompt(_) => {}
    }
    st
}

pub fn draw_stances_panel(
    atlas: &Atlas,
    st: &PlayerStances,
    player_name: &str,
    size: Vec2,
    mouse: Vec2,
) {
    draw_rectangle(0., 0., size.x, size.y, Color::new(0.06, 0.05, 0.09, 0.48));
    let r = stances_panel_rect(size);
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., GOLD_TEXT);

    let (rows_y, _, _, tog_div_y, _) = stance_layout(r);
    let close_r = close_btn_rect(r);
    let title_y = r.y + 10. + 9. * font::pixel_scale(19);
    draw_crown_icon(r.x + 20., (title_y - 14.).max(r.y + 12.), 2.);
    text_at(
        &shorten(&format!("KALICI TUTUMLAR — {player_name}"), 19, (close_r.x - (r.x + 44.) - 10.).max(80.)),
        r.x + 44.,
        title_y,
        19.,
        GOLD_TEXT,
    );
    draw_close_btn(r, mouse);
    let div_y = (title_y + 6.).max(close_r.bottom() + 4.);
    draw_rectangle(r.x + 20., div_y, r.w - 40., 1., DIVIDER);
    let sub_r = Rect::new(r.x + 20., div_y + 2., r.w - 40., (rows_y - div_y - 4.).max(16.));
    let sub_txt = shorten("Satıra tıkla ve tutumu değiştir (Kendi karakteri = otomatik)", 14, r.w - 40.);
    text_at(&sub_txt, r.x + 20., font::centered_baseline(sub_r, &sub_txt, 14), 14., MUTED);

    let rows: [(&str, &str, &str); 7] = [
        ("Satışta tartı", st.sell.label(), st.sell.short_desc()),
        ("Borç isteğine yanıt", st.loan_offer.label(), st.loan_offer.short_desc()),
        ("Borç vadesinde ödeme", st.loan_repay.label(), st.loan_repay.short_desc()),
        ("Yardım isteğine yanıt", st.gift.label(), st.gift.short_desc()),
        ("Gece hırsızlığı", st.theft.label(), st.theft.short_desc()),
        ("Dedikodu tavrı", st.gossip.label(), st.gossip.short_desc()),
        ("Kamu bağışı miktarı", st.donate.label(), st.donate.short_desc()),
    ];

    let show_desc = 9. * font::pixel_scale(15) + 9. * font::pixel_scale(13) + 8. <= stance_row_rect(r, 0).h;
    for (i, (title, val, desc)) in rows.iter().enumerate() {
        let rr = stance_row_rect(r, i);
        let hov = rr.contains(mouse);
        draw_rectangle(
            rr.x,
            rr.y,
            rr.w,
            rr.h,
            if hov {
                Color::new(0.35, 0.28, 0.35, 1.)
            } else {
                CARD_BG
            },
        );
        draw_rectangle(rr.x + 1., rr.y + 1., rr.w - 2., 1., Color::new(1., 0.94, 0.82, 0.06));
        draw_rectangle_lines(rr.x, rr.y, rr.w, rr.h, 1., if hov { GOLD_TEXT } else { DIVIDER });
        let pill_w = (font::measure("‹ Her zaman dürüst ›", 14) + 18.).max(236.).min(rr.w * 0.48);
        let text_max = (rr.w - pill_w - 30.).max(80.);
        if show_desc {
            let top_r = Rect::new(rr.x + 12., rr.y + 1., text_max, (rr.h * 0.52).floor());
            let bot_r = Rect::new(rr.x + 12., top_r.bottom(), text_max, rr.bottom() - top_r.bottom() - 1.);
            let ts = shorten(title, 15, text_max);
            let ds = shorten(desc, 13, text_max);
            text_at(&ts, rr.x + 12., font::centered_baseline(top_r, &ts, 15), 15., PAPER);
            text_at(&ds, rr.x + 12., font::centered_baseline(bot_r, &ds, 13), 13., MUTED);
        } else {
            let ts = shorten(title, 15, text_max);
            text_at(&ts, rr.x + 12., font::centered_baseline(rr, &ts, 15), 15., PAPER);
        }

        let pill_h = (9. * font::pixel_scale(14) + 6.).ceil().max(25.).min(rr.h - 4.);
        let pill = Rect::new(rr.right() - pill_w - 8., rr.y + ((rr.h - pill_h) * 0.5).floor(), pill_w, pill_h);
        let val_s = shorten(&format!("‹ {val} ›"), 14, pill.w - 10.);
        draw_pill(
            pill,
            if hov { GOLD_TEXT } else { BAR_BG },
            if hov { GOLD_TEXT } else { DIVIDER },
            &val_s,
            14,
            if hov { DARK_INK } else { LINK },
        );
    }

    draw_rectangle(r.x + 20., tog_div_y, r.w - 40., 1., DIVIDER);
    text_at("DURAKLATAN SORU PENCERELERİ", r.x + 20., tog_div_y + 4. + 9. * font::pixel_scale(15), 15., GOLD_TEXT);

    let toggles: [(&str, bool); 5] = [
        ("Sabah iş planını sor", st.ask_morning),
        ("Seçimde adaylık & oy sor", st.ask_election),
        ("Evlilik teklifinde sor", st.ask_marriage),
        ("Büyük borçta sor", st.ask_large_loan),
        ("Pazar satışında tartı sor", st.ask_sell),
    ];
    for (i, (lbl, on)) in toggles.iter().enumerate() {
        let tr = stance_toggle_rect(r, i);
        let hov = tr.contains(mouse);
        draw_rectangle(
            tr.x,
            tr.y,
            tr.w,
            tr.h,
            if *on {
                if hov { Color::new(0.27, 0.38, 0.32, 1.) } else { Color::new(0.22, 0.31, 0.27, 1.) }
            } else if hov {
                Color::new(0.32, 0.26, 0.33, 1.)
            } else {
                CARD_BG
            },
        );
        draw_rectangle_lines(tr.x, tr.y, tr.w, tr.h, 1., if *on { POS } else { DIVIDER });
        let badge_w = (font::measure("KAPALI", 13) + 12.).max(54.).min(tr.w * 0.35);
        let badge = Rect::new(tr.x + 6., tr.y + 3., badge_w, tr.h - 6.);
        draw_pill(
            badge,
            if *on { POS } else { BAR_BG },
            if *on { POS } else { DIVIDER },
            if *on { "AÇIK" } else { "KAPALI" },
            13,
            if *on { DARK_INK } else { MUTED },
        );
        let lbl_x = badge.right() + 8.;
        let lbl_s = shorten(lbl, 14, (tr.right() - 8. - lbl_x).max(20.));
        text_at(&lbl_s, lbl_x, font::centered_baseline(tr, &lbl_s, 14), 14., PAPER);
    }

    text_at(
        &shorten("Değişiklikler girdi günlüğüne işlenir · T / Esc: kapat", 14, r.w - 40.),
        r.x + 20.,
        r.bottom() - 12.,
        14.,
        MUTED,
    );
}

// ---------------------------------------------------------------------------
// 4. Kasabalı Etkileşim Menüsü (6 eylem)
// ---------------------------------------------------------------------------

pub fn interact_menu_rect(size: Vec2, anchor: Vec2) -> Rect {
    let w = 430.0_f32.min(size.x - 32.);
    let h = 398.0_f32.min(size.y - crate::ui::top_bar_bottom() - crate::ui::footer_height() - 24.);
    let top_y = crate::ui::top_bar_bottom() + 6.;
    let x = anchor.x.clamp(16., (size.x - w - 16.).max(16.));
    let y = anchor.y.clamp(top_y, (size.y - h - crate::ui::footer_height() - 12.).max(top_y));
    Rect::new(x, y, w, h)
}

fn interact_layout(r: Rect) -> (f32, f32, f32, f32) {
    let tag_y = r.y + 8. + 9. * font::pixel_scale(14);
    let name_y = tag_y + 3. + 9. * font::pixel_scale(19);
    let rel_y = name_y + 3. + 9. * font::pixel_scale(14);
    let div_y = rel_y + 5.;
    let rows_y = div_y + 6.;
    let foot_h = (11. * font::pixel_scale(13) + 10.).max(24.);
    let avail = (r.bottom() - foot_h - rows_y).max(6. * 32.);
    let pitch = (avail / 6.).min(52.);
    let row_h = (pitch - 5.).max(28.);
    (rows_y, pitch, row_h, div_y)
}

fn interact_row_rect(r: Rect, i: usize) -> Rect {
    let (rows_y, pitch, row_h, _) = interact_layout(r);
    Rect::new(r.x + 14., rows_y + i as f32 * pitch, r.w - 28., row_h)
}

pub enum InteractMenuHit {
    Close,
    Action(InteractKind),
}

pub fn interact_menu_hit(size: Vec2, anchor: Vec2, mouse: Vec2) -> Option<InteractMenuHit> {
    let r = interact_menu_rect(size, anchor);
    if !r.contains(mouse) {
        return None;
    }
    if close_btn_rect(r).contains(mouse) || (mouse.x > r.right() - 34. && mouse.y < r.y + 34.) {
        return Some(InteractMenuHit::Close);
    }
    for (i, kind) in InteractKind::ALL.into_iter().enumerate() {
        if interact_row_rect(r, i).contains(mouse) {
            return Some(InteractMenuHit::Action(kind));
        }
    }
    None
}

pub fn draw_interact_menu(
    atlas: &Atlas,
    target: &PersonView,
    trust: f32,
    estranged: bool,
    size: Vec2,
    anchor: Vec2,
    mouse: Vec2,
) {
    let r = interact_menu_rect(size, anchor);
    atlas.panel(r);
    draw_rectangle(r.x + 6., r.y + 6., r.w - 12., 2., TEAL);

    let tag_y = r.y + 8. + 9. * font::pixel_scale(14);
    let name_y = tag_y + 3. + 9. * font::pixel_scale(19);
    let rel_y = name_y + 3. + 9. * font::pixel_scale(14);
    let (_, _, row_h, div_y) = interact_layout(r);
    text_at("ETKİLEŞİM", r.x + 14., tag_y, 14., TEAL);
    draw_close_btn(r, mouse);
    text_at(&shorten(&target.name, 19, r.w - 54.), r.x + 14., name_y, 19., PAPER);

    let rel_text = if estranged {
        format!("KÜS · Güven {:+}%", (trust * 100.).round() as i32)
    } else {
        format!("Yaş {:.0} · Güven {:+}%", target.age_years, (trust * 100.).round() as i32)
    };
    let rel_col = if estranged || trust < -0.15 {
        NEG
    } else if trust > 0.20 {
        POS
    } else {
        MUTED
    };
    text_at(&rel_text, r.x + 14., rel_y, 14., rel_col);
    draw_rectangle(r.x + 14., div_y, r.w - 28., 1., DIVIDER);

    let show_hint = 9. * font::pixel_scale(15) + 9. * font::pixel_scale(13) + 8. <= row_h;
    for (i, kind) in InteractKind::ALL.into_iter().enumerate() {
        let rr = interact_row_rect(r, i);
        let hov = rr.contains(mouse);
        let accent = match kind {
            InteractKind::Talk | InteractKind::Gift => POS,
            InteractKind::Flirt => Color::from_rgba(246, 171, 176, 255),
            InteractKind::Reconcile => TEAL,
            InteractKind::RequestLoan => GOLD_TEXT,
            InteractKind::Gossip => NEG,
        };
        draw_rectangle(
            rr.x,
            rr.y,
            rr.w,
            rr.h,
            if hov {
                Color::new(0.35, 0.28, 0.35, 1.)
            } else {
                CARD_BG
            },
        );
        draw_rectangle(rr.x, rr.y, 4., rr.h, accent);
        draw_rectangle_lines(rr.x, rr.y, rr.w, rr.h, 1., if hov { GOLD_TEXT } else { DIVIDER });
        let compact_hint = match kind {
            InteractKind::Talk => "Sohbet et; güven ve keyif kazan",
            InteractKind::Gift => "5 akçe ver; bağ güçlenir",
            InteractKind::RequestLoan => "Güvene göre 15 gün vadeli borç",
            InteractKind::Gossip => "Tanıdık biri hakkında haber ver",
            InteractKind::Flirt => "Bekâr ve uygunsa yakınlaş",
            InteractKind::Reconcile => "Küs veya soğuksan barışmayı dene",
        };
        if show_hint {
            let top_r = Rect::new(rr.x + 12., rr.y + 1., rr.w - 20., (rr.h * 0.52).floor());
            let bot_r = Rect::new(rr.x + 12., top_r.bottom(), rr.w - 20., rr.bottom() - top_r.bottom() - 1.);
            let lbl = shorten(kind.label(), 15, rr.w - 20.);
            let hnt = shorten(compact_hint, 13, rr.w - 20.);
            text_at(&lbl, rr.x + 12., font::centered_baseline(top_r, &lbl, 15), 15., if hov { GOLD_TEXT } else { PAPER });
            text_at(&hnt, rr.x + 12., font::centered_baseline(bot_r, &hnt, 13), 13., MUTED);
        } else {
            let lbl = shorten(kind.label(), 15, rr.w - 20.);
            text_at(&lbl, rr.x + 12., font::centered_baseline(rr, &lbl, 15), 15., if hov { GOLD_TEXT } else { PAPER });
        }
    }
    text_at(
        &shorten("Sonuç karakter ve güvene bağlı", 13, r.w - 28.),
        r.x + 14.,
        r.bottom() - 2. * font::pixel_scale(13) - 5.,
        13.,
        MUTED,
    );
}

// ---------------------------------------------------------------------------
// 5. Sonuç Bildirimi (Toast — yan panellerle çakışmaz)
// ---------------------------------------------------------------------------

pub fn player_notice_rect(
    notice: &PlayerNotice,
    size: Vec2,
    has_player_hud: bool,
    has_card: bool,
    civic_bottom: Option<f32>,
) -> Rect {
    let prefix = match notice.tone {
        1 => "✓ ",
        2 => "! ",
        _ => "★ ",
    };
    let full = format!("{prefix}{}", notice.text);
    let left_limit = if has_player_hud {
        player_hud_rect(size, false, 0).right() + 10.
    } else {
        16.
    };
    let right_limit = if has_card {
        crate::ui::card_rect(size).x - 10.
    } else {
        size.x - 16.
    };
    let gap = right_limit - left_limit;
    let line_h = (11. * font::pixel_scale(15) + 4.).max(19.);
    if gap >= 240. {
        let wrap_w = (gap - 38.).clamp(180., 430.);
        let lines = wrap(&full, 15, wrap_w);
        let text_w = lines
            .iter()
            .map(|l| font::measure(l, 15))
            .fold(0.0_f32, f32::max);
        let max_w = gap.min(472.);
        let w = (text_w + 38.).clamp(200.0_f32.min(max_w), max_w);
        let h = 16. + lines.len() as f32 * line_h;
        let x = left_limit + ((gap - w) * 0.5).max(0.);
        let y = civic_bottom
            .map(|b| b + 6.)
            .unwrap_or_else(|| crate::ui::top_bar_bottom() + 6.);
        return Rect::new(x, y, w, h);
    }
    // Yan paneller daralınca üst çubuk ile hız paneli arasındaki boş alanı kullan (sıfır çakışma).
    let top_l = crate::ui::top_bar_rect(size, false).right() + 8.;
    let top_r = crate::ui::speed_bar_rect(size).x - 8.;
    let top_gap = top_r - top_l;
    if top_gap >= 164. {
        let wrap_w = (top_gap - 32.).max(120.);
        let lines: Vec<String> = wrap(&full, 15, wrap_w).into_iter().take(2).collect();
        let text_w = lines
            .iter()
            .map(|l| font::measure(l, 15))
            .fold(0.0_f32, f32::max);
        let w = (text_w + 32.).clamp(150.0_f32.min(top_gap), top_gap);
        let h = (14. + lines.len() as f32 * line_h).min(crate::ui::top_bar_height());
        let x = top_l + ((top_gap - w) * 0.5).max(0.);
        return Rect::new(x, 16., w, h);
    }
    let wrap_w = (size.x - 72.).clamp(200., 480.);
    let lines = wrap(&full, 15, wrap_w);
    let text_w = lines
        .iter()
        .map(|l| font::measure(l, 15))
        .fold(0.0_f32, f32::max);
    let max_w = (size.x - 32.).min(520.);
    let w = (text_w + 38.).clamp(200.0_f32.min(max_w), max_w);
    let h = 16. + lines.len() as f32 * line_h;
    let x = ((size.x - w) * 0.5).clamp(16., (size.x - w - 16.).max(16.));
    let y = (size.y - crate::ui::footer_height() - h - 14.).max(crate::ui::top_bar_bottom() + 6.);
    Rect::new(x, y, w, h)
}

pub fn draw_player_notice(
    atlas: &Atlas,
    notice: &PlayerNotice,
    size: Vec2,
    has_player_hud: bool,
    has_card: bool,
    civic_bottom: Option<f32>,
) {
    let prefix = match notice.tone {
        1 => "✓ ",
        2 => "! ",
        _ => "★ ",
    };
    let full = format!("{prefix}{}", notice.text);
    let r = player_notice_rect(notice, size, has_player_hud, has_card, civic_bottom);
    let line_h = (11. * font::pixel_scale(15) + 4.).max(19.);
    let max_lines = (((r.h - 10.) / line_h).floor() as usize).max(1);
    let lines: Vec<String> = wrap(&full, 15, (r.w - 30.).max(80.))
        .into_iter()
        .take(max_lines)
        .collect();
    atlas.panel(r);
    let accent = match notice.tone {
        1 => POS,
        2 => NEG,
        _ => GOLD_TEXT,
    };
    draw_rectangle(r.x + 6., r.y + 6., 4., r.h - 12., accent);
    let total_h = lines.len() as f32 * line_h;
    let start_y = r.y + ((r.h - total_h) * 0.5).max(4.);
    for (i, line) in lines.iter().enumerate() {
        let row_r = Rect::new(r.x + 16., start_y + i as f32 * line_h, r.w - 24., line_h);
        let fitted = shorten(line, 15, (r.w - 26.).max(40.));
        text_at(
            &fitted,
            r.x + 16.,
            font::centered_baseline(row_r, &fitted, 15),
            15.,
            if i == 0 && notice.tone == 1 { POS } else { PAPER },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use kb_core::PromptOption;

    #[test]
    fn player_panels_fit_standard_resolutions() {
        let sample_prompt = PlayerPrompt {
            tick: 360,
            person_id: 1,
            kind: PromptKind::MorningPlan,
            decision_kind: 0,
            phase: 0,
            title: "Sabah Planı — Arda Kaya".to_owned(),
            subtitle: "İlkbahar, 1. gün".to_owned(),
            options: (0..6)
                .map(|i| PromptOption {
                    label: format!("Seçenek {i}"),
                    detail: "Kısa açıklama satırı".to_owned(),
                    out_a: i,
                    out_b: 0,
                    tone: 0,
                })
                .collect(),
            has_morning_flags: true,
            default_market: true,
            default_tavern: false,
        };
        let compact_prompt = PlayerPrompt {
            options: (0..8)
                .map(|i| PromptOption {
                    label: format!("Seçenek {i}"),
                    detail: "Kısa açıklama".to_owned(),
                    out_a: i,
                    out_b: 0,
                    tone: 0,
                })
                .collect(),
            ..sample_prompt.clone()
        };
        for scale in [1., 1.25, 1.5, 2.] {
            crate::font::set_text_scale(scale);
            for size in [vec2(1280.,720.), vec2(1366.,768.),vec2(1920.,1080.)] {
                for n in 1..=8 {
                    let mut p = compact_prompt.clone();
                    p.options.truncate(n);
                    let modal = prompt_modal_rect(size, &p);
                    for i in 0..n {
                        let row = prompt_option_rect(modal,&p,i);
                        assert!(prompt_option_visible(size,&p,i), "{size:?} scale {scale} option {i}/{n}");
                        assert!(matches!(prompt_modal_hit(size,&p,row.center()),Some(PromptHit::Option(j)) if j == i));
                    }
                }
                assert!(player_journal_visible(size)>0, "journal {size:?} {scale}");
            }
        }
        crate::font::set_text_scale(1.);
        for size in [vec2(1260., 780.), vec2(1280., 720.), vec2(1920., 1080.)] {
            let hud = player_hud_rect(size, true, 3);
            assert!(hud.x >= 0. && hud.right() <= size.x);
            assert!(hud.y >= 80. && hud.bottom() <= size.y - 31.);
            let chron = crate::ui::chronicle_rect(size, 4);
            assert!(
                hud.bottom() + 8. <= chron.y,
                "Oyuncu HUD ({}) kronik kutusuyla ({}) çakışmamalı",
                hud.bottom(),
                chron.y
            );
            // Günlük bağımsız çekmecede: çizim ile tıklama aynı satırda,
            // tüm hedeflere kaydırma ile ulaşılır.
            let jr = player_journal_rect(size);
            let vis = player_journal_visible(size);
            let max = player_journal_max_scroll(size, 9);
            assert!(jr.x >= 0. && jr.right() <= size.x);
            assert!(jr.y >= hud.bottom() + 8. - 0.01);
            assert!(jr.bottom() + 8. <= chron.y + 0.01 || jr.h == 0.);
            assert!(vis >= 1, "çekmece en az bir hedef göstermeli: {size:?}");
            assert_eq!(max, 9usize.saturating_sub(vis.max(1)));
            for row in 0..vis {
                let rr = player_journal_row_rect(size, row);
                assert!(rr.y >= jr.y + 29. && rr.bottom() <= jr.bottom() + 40.);
            }
            // 3 hedef çekmecede kaydırma ile eksiksiz gezilir.
            let vis3 = player_journal_visible(size);
            let max3 = player_journal_max_scroll(size, 3);
            assert_eq!(max3, 3usize.saturating_sub(vis3.max(1)));
            for goal_idx in 0..3 {
                let scroll = goal_idx.min(max3);
                let row = goal_idx - scroll;
                assert!(row < vis3.max(1));
            }

            let pr = prompt_modal_rect(size, &sample_prompt);
            assert!(pr.x >= 0. && pr.right() <= size.x);
            assert!(pr.y >= 0. && pr.bottom() <= size.y);
            let cpr = prompt_modal_rect(size, &compact_prompt);
            for i in 0..compact_prompt.options.len() {
                if prompt_option_visible(size, &compact_prompt, i) {
                    let or = prompt_option_rect(cpr, &compact_prompt, i);
                    assert!(or.h >= 40., "kompakt seçenek kutusu çok dar: {}", or.h);
                }
            }

            let st = stances_panel_rect(size);
            assert!(st.x >= 0. && st.right() <= size.x);
            assert!(st.y >= 0. && st.bottom() <= size.y);
            // Tutum satırları ile duraklatma anahtarları çakışmamalı.
            assert!(stance_row_rect(st, 6).bottom() < st.y + 388.);
            assert!(stance_toggle_rect(st, 0).y > st.y + 412.);
            assert!(stance_toggle_rect(st, 4).bottom() < st.bottom() - 22.);

            let im = interact_menu_rect(size, vec2(900., 220.));
            assert!(im.x >= 0. && im.right() <= size.x);
            assert!(im.y >= 80. && im.bottom() <= size.y - 31.);
        }
    }

    #[test]
    fn panels_scale_with_text_size_without_overlap() {
        crate::font::set_text_scale(2.0);
        // 1080p: 2x ölçekte günlük çekmecesi de sığar; tamamı çakışmasız yerleşir.
        let size = vec2(1920., 1080.);
        let hud = player_hud_rect(size, true, 5);
        assert!(hud.x >= 0. && hud.right() <= size.x);
        assert!(hud.y >= 80. && hud.bottom() <= size.y - 31.);
        // Köşe düğmeleri panel içinde ve üst üste binmeden durur.
        let fb = hud_focus_rect(hud);
        let rb = hud_release_rect(hud);
        assert!(fb.bottom() <= hud.bottom() && rb.bottom() <= hud.bottom());
        assert!(fb.right() <= rb.x + 1.);
        // Alt düğmeler basılabilir alanda ve çakışmadan durur.
        let sb = hud_stances_btn_rect(hud);
        let jb = hud_journal_btn_rect(hud);
        assert!(sb.bottom() <= hud.bottom() && jb.bottom() <= hud.bottom());
        assert!(sb.right() <= jb.x + 1. && jb.right() <= hud.right());
        // Günlük satırları çekmece içinde kalır.
        let jr = player_journal_rect(size);
        let vis = player_journal_visible(size);
        assert!(vis >= 1, "2x ölçekte çekmece boş kalmamalı: {size:?}");
        for row in 0..vis {
            let rr = player_journal_row_rect(size, row);
            assert!(rr.y >= jr.y - 1. && rr.bottom() <= jr.bottom() + 1.);
        }
        if vis > 1 {
            let a = player_journal_row_rect(size, 0);
            let b = player_journal_row_rect(size, 1);
            assert!(a.bottom() <= b.y + 1.);
        }
        // 720p: 2x ölçekte çekmeceye yer kalmayabilir ama panel ve düğmeler
        // pencere dışına taşmamalı, düğmeler üst üste binmemeli.
        let small = vec2(1280., 720.);
        let shud = player_hud_rect(small, true, 5);
        assert!(shud.x >= 0. && shud.right() <= small.x);
        assert!(shud.y >= 80. && shud.bottom() <= small.y - 31.);
        let ssb = hud_stances_btn_rect(shud);
        let sjb = hud_journal_btn_rect(shud);
        assert!(ssb.bottom() <= shud.bottom() && sjb.bottom() <= shud.bottom());
        assert!(ssb.right() <= sjb.x + 1. && sjb.right() <= shud.right());
        // 2x ölçekte bile OYUNCU paneli kişi kartıyla çakışmamalı.
        let scard = crate::ui::card_rect(small);
        assert!(shud.right() <= scard.x + 1.);
        crate::font::set_text_scale(1.0);
    }
}
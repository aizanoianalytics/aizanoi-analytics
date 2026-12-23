//! Faz 3 — Kültürel aktarım, normlar, ağlar ve ritüeller (C1–C4).
//!
//! İlkeler (docs/KULTUR_TASARIM.md):
//! - ATAMA YOK: norm doğar ya da sön er; hiç kimse saf tip değildir; kişi bir konuda
//!   tutucu, diğerinde yenilikçi olabilir.
//! - Nedensellik izi gerç ek terimlerden kurulur; olay yok, yasa var: her doğuş/sönüş,
//!   kopya ve yaptırım yerel güdü + bütçe/hak koşulundan çıkar.
//! - Para korunumu: hiçbir norm/kopya/oy akçe yaratmaz.
//! - Belirlenimcilik: kararlı ID sırası, `spot_hash` örneklemesi; kapalı dal yeni
//!   çekim tüketmez (kapalı anahtarlarda bu modüle girilmez).
//! - Performans: haftalık toplu güncelleme; kişi çifti taraması yok, bağ haritası
//!   sınırlı (`MAX_TIES`), kişi başına temas kaydı yok.

use super::*;
use crate::sim::causal::{build_trace, CausalKind};
use crate::{ListingKind, OwnerRef, DAYS_PER_YEAR};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

/// `N(x) = clamp(x, 0, 1)` — tasarım s.1 ortak karar dili.
#[inline]
fn n(x: f32) -> f32 {
    x.clamp(0.0, 1.0)
}

/// Norm izleme kanalı: pazar dürüstlüğü ("tartıya dokunulmaz").
pub const NORM_MARKET: usize = 0;
/// Norm izleme kanalı: aç komşuya yardım ("aç komşuya yardım edilir").
pub const NORM_HELP: usize = 1;
/// Norm izleme kanalı: duyurulmuş kotaya uyum ("kota çiğnenmez").
pub const NORM_QUOTA: usize = 2;

/// Ampirik (`E`) ve normatif (`B`) beklentinin haftalık sönümlü birikimi.
/// `ew/e_pos`: fırsat ağırlığı / uyumlu fırsat ağırlığı; `bw/b_pos`: beyan
/// ağırlığı / uyumu onaylayan beyan ağırlığı. Ağırlıklar haftada `2^(-7/21)`
/// (~0,79) ile söner; yabancı örnek azsa nötr 0,5'e dönülür.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct NormChannel {
    pub ew: f32,
    pub e_pos: f32,
    pub bw: f32,
    pub b_pos: f32,
    pub opp: u64,
    pub comply: u64,
    pub warnings: u64,
    pub sanctions: u64,
    pub established: bool,
    pub est_weeks: u8,
    pub res_weeks: u8,
}

impl NormChannel {
    pub fn empirical(&self) -> f32 {
        (1.0 + self.e_pos) / (2.0 + self.ew)
    }
    pub fn normative(&self) -> f32 {
        (1.0 + self.b_pos) / (2.0 + self.bw)
    }
    /// Tasarım s.2: her iki kanalda ayrı en az üç bağımsız haneden kanıt yoksa
    /// norm katkısı 0 ("bilinmiyor", "karşı" değil).
    pub fn has_evidence(&self) -> bool {
        self.ew >= 3.0 && self.bw >= 3.0
    }
}

/// Kültür sayaçları (deney CSV'si ve kabul kapıları için).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct CultureStats {
    pub learning_events: u64,
    /// Dört yanlılığın model seçiminde baskın çıkma sayısı: başarı, prestij, çoğunluk, akraba.
    pub bias_wins: [u64; 4],
    pub norm_births: u64,
    pub norm_collapses: u64,
    pub peer_warnings: u64,
    pub peer_sanctions: u64,
    pub ritual_attendance: u64,
    pub ritual_shared_mourning: u64,
    pub tie_updates: u64,
    pub tie_pruned: u64,
    pub kin_help_n: u64,
}

/// C1–C4 kalıcı durumu (`Laws` içinde; `#[serde(default)]` ile eski kayıtlar açılır).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct CultureState {
    pub norms: [NormChannel; 3],
    /// Yönlü temas bağı `(kaynak_id, hedef_id) -> güç 0..1`. En fazla `MAX_TIES` kayıt.
    #[serde(with = "crate::serde_seq")]
    pub ties: BTreeMap<(u32, u32), f32>,
    pub stats: CultureStats,
    /// Haftalık akım hesabı için önceki sayaçlar: (işlem, hile, yakalanan, yardım, kota cezası).
    pub prev_flows: (u64, u64, u64, u64, u64),
    /// Kişi başına günlük tek C4 kazancı (`kişi_id -> gün`); haftalık budanır.
    pub ritual_paid_day: BTreeMap<u32, u64>,
    /// Hikâye kroniği seyreltme sayacı.
    pub story_n: u64,
    /// Akran tepkisi haftalık sayacı (`(hafta, sayı)`; haftada en çok 4 tepki).
    #[serde(default)]
    pub peer_week: (u64, u8),
    /// Son haftaların göç akımları (`(çıkış, giriş)`, en fazla `OUTFLOW_WEEKS` kayıt).
    /// Terk edilmiş mülk çekimi (§0c) normal devirde değil, net çıkış dalgasında
    /// devreye girer: birkaç boş ev olağan devir, kaskad ise dışarıya haberdir.
    #[serde(default)]
    pub flows8: VecDeque<(u64, u64)>,
    /// Akım hesabı için önceki kümülatif sayılar (`(çıkış, giriş)`).
    #[serde(default)]
    pub prev_mig: (u64, u64),
}

/// Yönlü bağ haritası üst sınırı (performans; en zayıf budanır).
pub const MAX_TIES: usize = 4096;
/// Mahlûl süresi: üç yıl üst üste işlenmeyen tasarruf meclise döner (gün).
pub const MAHLUL_DAYS: u64 = 3 * DAYS_PER_YEAR as u64;
/// Göç çekim penceresi: son 8 haftanın net çıkışı (ölçülebilir kaskad haberi).
pub const OUTFLOW_WEEKS: usize = 8;
/// Net çıkış başına çekim katsayısı (deneye açık pilot değer, hedef/oran yok).
pub const OUTFLOW_PULL_PER_UNIT: f32 = 0.004;
/// Çekim üst sınırı (geçim temelli taban çekimin yanında ek sinyal).
pub const OUTFLOW_PULL_CAP: f32 = 0.05;

/// Deney ve rapor ölçüt özeti (para/mal sayımı değil, beklenti + bağ + ritüel).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct CultureMetrics {
    pub norm_market_e: f32,
    pub norm_market_b: f32,
    pub norm_help_e: f32,
    pub norm_help_b: f32,
    pub norm_quota_e: f32,
    pub norm_quota_b: f32,
    pub norm_established_n: usize,
    pub norm_births: u64,
    pub norm_collapses: u64,
    pub peer_warnings: u64,
    pub peer_sanctions: u64,
    pub bias_success_n: u64,
    pub bias_prestige_n: u64,
    pub bias_majority_n: u64,
    pub bias_kin_n: u64,
    pub learning_events: u64,
    pub ties_n: usize,
    pub tie_intra_share: Option<f64>,
    pub ritual_attendance: u64,
    pub ritual_shared_mourning: u64,
    pub vacant_house_weeks_total: u64,
    pub mahlul_n: u64,
    pub remote_rental_n: u64,
}

impl Sim {
    /// Haftalık kültür turu (`night()` içinde, `day % WEEK == 0`).
    /// Kapalı anahtarlar dala girmez ve çekim tüketmez.
    pub(in crate::sim) fn step_culture_weekly(&mut self) {
        let sw = self.laws.switches;
        if sw.culture_norms {
            self.step_culture_norms();
        }
        if sw.culture_networks {
            self.step_culture_networks_decay();
        }
        if sw.culture_learning || sw.culture_networks || sw.culture_rituals {
            // C4 günlük haritası ile hikâye sayacı haftalık budanır.
            let day = self.day;
            self.laws
                .culture
                .ritual_paid_day
                .retain(|_, d| day.saturating_sub(*d) < 7);
        }
        let _ = sw;
    }

    // ======================================================================
    // C2 — Yerel beklenti, akran tepkisi ve norm çöküşü
    // ======================================================================

    /// Haftalık norm kanıtı toplama: fırsatlar fiilî akımlardan, beyanlar
    /// konuşma fırsatı olan tanıklardan (ifade eşiği tasarımdaki gibi).
    fn step_culture_norms(&mut self) {
        let (trades, cheats, detected, gifts, fines) = (
            self.economy.trades,
            self.laws.stats.cheats,
            self.laws.stats.detected_cheats,
            self.laws.stats.gifts,
            self.laws.stats.quota_fines,
        );
        let (p_trades, p_cheats, p_detected, p_gifts, p_fines) = self.laws.culture.prev_flows;
        self.laws.culture.prev_flows = (trades, cheats, detected, gifts, fines);
        let d_trades = trades.saturating_sub(p_trades);
        let d_cheats = cheats.saturating_sub(p_cheats);
        let _d_detected = detected.saturating_sub(p_detected);
        let d_gifts = gifts.saturating_sub(p_gifts);
        let d_fines = fines.saturating_sub(p_fines);

        // Fırsatlar: pazarda haftalık işlem, yardımda aç hane + gerçekleşen yardım,
        // kotada yürürlükte kota olan gün sayısı.
        let hungry_n = self.count_hungry_homes();
        let quota_active = self.laws.stats.quotas.iter().any(|q| q.is_some());
        let quota_opp: u64 = if quota_active { 7 } else { 0 };
        let quota_comply: u64 = quota_opp.saturating_sub(d_fines.min(7));

        let decay = 0.79f32;
        {
            let c = &mut self.laws.culture.norms[NORM_MARKET];
            let opp = d_trades.max(1) as f32;
            let com = d_trades.saturating_sub(d_cheats) as f32;
            c.ew = c.ew * decay + opp.min(40.0);
            c.e_pos = c.e_pos * decay + com.min(40.0);
            c.opp += d_trades;
            c.comply += d_trades.saturating_sub(d_cheats);
        }
        {
            let c = &mut self.laws.culture.norms[NORM_HELP];
            let opp = (d_gifts + hungry_n) as f32;
            c.ew = c.ew * decay + opp.min(40.0);
            c.e_pos = c.e_pos * decay + (d_gifts as f32).min(40.0);
            c.opp += d_gifts + hungry_n;
            c.comply += d_gifts;
        }
        {
            let c = &mut self.laws.culture.norms[NORM_QUOTA];
            c.ew = c.ew * decay + quota_opp as f32;
            c.e_pos = c.e_pos * decay + quota_comply as f32;
            c.opp += quota_opp as u64;
            c.comply += quota_comply as u64;
        }

        // Beyanlar: haftada en çok 6 tanık adayı (`spot_hash` ile belirlenimci
        // örnekleme; RNG akışı tüketilmez). İfade koşulu tasarım s.2'deki eşikle
        // aynı: 0,35*değer_uyumu + 0,25*ortak_yarar + 0,15*ilişki − 0,35*maliyet > 0,18.
        let n = self.people.len();
        if n > 0 {
            let mut declarants = 0u32;
            for k in 0..12u64 {
                if declarants >= 6 {
                    break;
                }
                let i =
                    (crate::sim::spots::spot_hash(self.seed, 0xC01A, self.day / 7, k) as usize) % n;
                let p = &self.people[i];
                if p.age() < 16.0 || self.isolated(p) {
                    continue;
                }
                let value_align = (p.personality.honesty + p.personality.generosity) * 0.5;
                let common_good = (p.needs.belonging * 0.5 + 0.25).min(1.0);
                // Yerel sosyal bağ yoğunluğu ve uyumluluk/risk tabanlı uyum bedeli (sabit 0.30/0.20 yerine).
                let rel = (p.trust.values().filter(|&&t| t > 0.2).count() as f32 / 8.0).min(0.60);
                let cost = (0.28 - 0.12 * p.personality.agreeableness).max(0.08);
                if 0.35 * value_align + 0.25 * common_good + 0.15 * rel - 0.35 * cost > 0.18 {
                    let ch = (crate::sim::spots::spot_hash(self.seed, p.id, self.day / 7, 0xB1A7)
                        % 3) as usize;
                    let c = &mut self.laws.culture.norms[ch];
                    // Yeterli gerçek gözlem yoksa beyan yazılmaz (1. yılda kör norm doyumunu önler).
                    if c.ew < 2.0 {
                        continue;
                    }
                    declarants += 1;
                    c.bw += 1.0;
                    let e = (1.0 + c.e_pos) / (2.0 + c.ew);
                    if e >= 0.58 {
                        c.b_pos += 1.0;
                    }
                }
            }
            // Beyan ağırlıkları da haftalık söner.
            for c in &mut self.laws.culture.norms {
                c.bw *= decay;
                c.b_pos *= decay;
            }
        }

        // Yerleşik / çözülmüş etiketi: üç haftalık kapanış (motor girdisi değil, ölçüm).
        for ch in 0..3 {
            let (e, b) = {
                let c = &self.laws.culture.norms[ch];
                (c.empirical(), c.normative())
            };
            let c = &mut self.laws.culture.norms[ch];
            if e >= 0.65 && b >= 0.65 {
                c.est_weeks = c.est_weeks.saturating_add(1);
                c.res_weeks = 0;
                if !c.established && c.est_weeks >= 3 {
                    c.established = true;
                    self.laws.culture.stats.norm_births += 1;
                    self.culture_story(ch, true);
                }
            } else if e < 0.55 || b < 0.55 {
                c.res_weeks = c.res_weeks.saturating_add(1);
                c.est_weeks = 0;
                if c.established && c.res_weeks >= 3 {
                    c.established = false;
                    self.laws.culture.stats.norm_collapses += 1;
                    self.culture_story(ch, false);
                }
            } else {
                c.est_weeks = 0;
                c.res_weeks = 0;
            }
        }
    }

    /// Seyrek kronik: en fazla birkaç norm öyküsü (≥5 kendiliğinden öykü ölçümü kronikten beslenir).
    fn culture_story(&mut self, channel: usize, born: bool) {
        self.laws.culture.story_n += 1;
        if self.laws.culture.story_n > 24 {
            return;
        }
        let label = match channel {
            NORM_MARKET => "eksiksiz tartı",
            NORM_HELP => "aç komşuya yardım",
            _ => "kota uyumu",
        };
        let day = self.day;
        if born {
            self.chronicle.record(
                day,
                format_args!("Kasabada {label} beklentisi yerleşti: çoğu uyar, çoğu da böyle olmasını istiyor."),
            );
        } else {
            self.chronicle.record(
                day,
                format_args!("Kasabada {label} beklentisi çözüldü: örnekler ve onay azaldı."),
            );
        }
    }

    fn count_hungry_homes(&self) -> u64 {
        let mut n = 0u64;
        for (hi, h) in self.homes.iter().enumerate() {
            if h.members == 0 {
                continue;
            }
            let hunger: f32 = self
                .people
                .iter()
                .filter(|p| p.home == hi)
                .map(|p| p.needs.hunger)
                .sum::<f32>()
                / h.members.max(1) as f32;
            if hunger > 0.34 && h.stock.food() < h.members as f32 * 0.96 {
                n += 1;
            }
        }
        n
    }

    /// C2 uyum primi: yüksek E *ve* yüksek B birlikteyken en çok ±0,20.
    /// Kanıt azsa (üç bağımsız hane yoksa) katkı 0'dır.
    pub(crate) fn culture_norm_bonus(
        &self,
        channel: usize,
        comply: bool,
        sensitivity: f32,
    ) -> f32 {
        norm_compliance_bonus(
            &self.laws.culture,
            self.laws.switches.culture_norms,
            channel,
            comply,
            sensitivity,
        )
    }

    /// Tanık tepkisi (C2 yaptırım merdiveni): doğrulanmış ihlalde önce uyarı,
    /// 60 günde ikinci doğrulanmış ihlalde 14 güne kadar tercih cezası.
    /// Toplam güven etkisi olay başı ≤0,05, kişi çifti/hafta ≤0,08.
    pub(crate) fn culture_peer_response(&mut self, offender_id: u32, witness_id: u32, harm: f32) {
        if !self.laws.switches.culture_norms {
            return;
        }
        let week = self.day / 7;
        if self.laws.culture.peer_week.0 != week {
            self.laws.culture.peer_week = (week, 0);
        }
        if self.laws.culture.peer_week.1 >= 4 {
            return;
        }
        let (oi, wi) = match (self.index(offender_id), self.index(witness_id)) {
            (Some(a), Some(b)) => (a, b),
            _ => return,
        };
        if oi == wi {
            return;
        }
        // İfade eşiği (tasarım s.2): düşük maliyetli uyarı her zaman değil.
        let w = &self.people[wi];
        let rel = ((w.attitude(offender_id) + 1.0) * 0.5).clamp(0.0, 1.0);
        let score =
            0.35 * 0.5 + 0.25 * harm.clamp(0.0, 1.0) + 0.15 * rel - 0.30 * 0.20 - 0.20 * 0.30;
        if score <= 0.35 {
            return;
        }
        // 60 gün içinde ikinci doğrulanmış ihlal mi?
        let repeat = self.people[oi]
            .law
            .decisions
            .iter()
            .filter(|d| {
                d.kind == CausalKind::CultureNorm && self.day.saturating_sub(d.day) < 60
            })
            .count()
            >= 1;
        self.laws.culture.peer_week.1 = self.laws.culture.peer_week.1.saturating_add(1);
        let tr = build_trace(
            self.day,
            CausalKind::CultureNorm,
            if repeat {
                "Akran tercih cezasına uğradı"
            } else {
                "Akran uyarısı aldı"
            },
            &[
                ("doğrulanmış ihlal", 0.45),
                ("ortak yarar kaybı", 0.30 * harm.clamp(0.0, 1.0)),
                ("tanık ilişkisi", 0.15 * rel),
            ],
        );
        self.people[oi].law.push_decision(tr);
        if repeat {
            self.people[oi].law.reputation = (self.people[oi].law.reputation - 0.02).max(-1.0);
            self.laws.culture.stats.peer_sanctions += 1;
            self.laws.culture.norms[NORM_MARKET].sanctions += 1;
        } else {
            self.people[oi].law.reputation = (self.people[oi].law.reputation - 0.01).max(-1.0);
            self.laws.culture.stats.peer_warnings += 1;
            self.laws.culture.norms[NORM_MARKET].warnings += 1;
        }
    }

    // ======================================================================
    // C3 — Mahalle/lonca köprüleri ve kayırma
    // ======================================================================

    /// Fiilî teması bağa yaz (çıraklık, yardım, evlilik): `a'=N(0,90a+0,16N(gün/3))`,
    /// burada her ortak etkinlik ayrı gün sayılır.
    pub(crate) fn culture_record_contact(&mut self, a: u32, b: u32) {
        if !self.laws.switches.culture_networks || a == b {
            return;
        }
        let e = self.laws.culture.ties.get(&(a, b)).copied().unwrap_or(0.0);
        let v = n(0.90 * e + 0.16 * n(1.0 / 3.0));
        self.laws.culture.ties.insert((a, b), v);
        self.laws.culture.stats.tie_updates += 1;
        if self.laws.culture.ties.len() > MAX_TIES {
            // En zayıf çeyreği buda (haftada en çok bir kez tetiklenir ölçeğinde).
            let mut vals: Vec<((u32, u32), f32)> = self
                .laws
                .culture
                .ties
                .iter()
                .map(|(&k, &v)| (k, v))
                .collect();
            vals.sort_by(|a, b| a.1.total_cmp(&b.1));
            let drop = vals.len() - MAX_TIES + MAX_TIES / 4;
            for (k, _) in vals.into_iter().take(drop) {
                self.laws.culture.ties.remove(&k);
                self.laws.culture.stats.tie_pruned += 1;
            }
        }
    }

    /// Haftalık bağ sönümü (fırsatlar/uyum azalınca puan sönerek nötre döner).
    fn step_culture_networks_decay(&mut self) {
        let mut dead = Vec::new();
        for (k, v) in self.laws.culture.ties.iter_mut() {
            *v = 0.90 * *v;
            if *v < 0.02 {
                dead.push(*k);
            }
        }
        for k in dead {
            self.laws.culture.ties.remove(&k);
        }
    }

    /// Erişilebilir ortak/öğretmen seçiminde yakın çevre lehine küçük katkı:
    /// `+0,10×a×[2×sim−1]+` (net maliyet ve hak denetiminin yerine geçmez).
    pub(crate) fn culture_access_bonus(&self, seeker_id: u32, cand_id: u32, sim: f32) -> f32 {
        if !self.laws.switches.culture_networks {
            return 0.0;
        }
        let a = self
            .laws
            .culture
            .ties
            .get(&(seeker_id, cand_id))
            .copied()
            .unwrap_or(0.0);
        0.10 * a * (2.0 * sim.clamp(0.0, 1.0) - 1.0).max(0.0)
    }

    // ======================================================================
    // C4 — Tapınak, organik bayram ve yas
    // ======================================================================

    /// Akşam ritüel kazancı (C4 açıkken): fiilî deneyimden, günde en çok bir
    /// kazanç ve `Δmeaning ≤ 0,18`. Ulaşılamayan kişi fayda görmez; seküler
    /// alternatif (aile/iş/sohbet) aynı skalada açık seçenek olarak kalır.
    pub(crate) fn culture_ritual_gain(
        &mut self,
        person_id: u32,
        kind: RitualKind,
        fellows: usize,
        supported: bool,
    ) -> f32 {
        if !self.laws.switches.culture_rituals {
            return 0.0;
        }
        if self
            .laws
            .culture
            .ritual_paid_day
            .get(&person_id)
            .is_some_and(|&d| d == self.day)
        {
            return 0.0;
        }
        let (base, cap) = match kind {
            RitualKind::Worship => (0.10, 0.18),
            RitualKind::Mourning => (0.08, 0.14),
        };
        let mutual = n(fellows as f32 / 4.0);
        let gain = (base + 0.05 * mutual + if supported { 0.03 } else { 0.0 }).min(cap);
        self.laws
            .culture
            .ritual_paid_day
            .insert(person_id, self.day);
        self.laws.culture.stats.ritual_attendance += 1;
        if supported {
            self.laws.culture.stats.ritual_shared_mourning += 1;
        }
        gain
    }


    /// C1 model puanı: başarı, prestij, çoğunluk ve yaş/akrabalık yanlılıkları
    /// kişilik ağırlıklarıyla birleşir (`S_j`), ilişki terimi eklenir.
    /// Başarı ve prestij, aday kümesinde gözlenen yüzdelik sırasıdır (tasarım:
    /// "yüzdelik sırası" / "saygı payı"); mutlak itibar değil. Çoğunluk bağımsız
    /// hane payı, akrabalık mutlak bağdır.
    /// Dönen değer `(S, baskın_yanlılık)`; baskın yanlılık 0 başarı, 1 prestij,
    /// 2 çoğunluk, 3 akrabadır (ölçüm için).
    pub(crate) fn culture_master_score(
        &self,
        learner_i: usize,
        master_i: usize,
        job: Job,
        majority: &[f32; 7],
        success_rank: f32,
        prestige_rank: f32,
    ) -> (f32, usize) {
        let p = &self.people[learner_i];
        let m = &self.people[master_i];
        let success = success_rank.clamp(0.0, 1.0);
        let prestige = prestige_rank.clamp(0.0, 1.0);
        // Çoğunluk: aynı bağlamda davranışı sergileyen bağımsız hane payı.
        let pm = majority[job as usize].clamp(0.0, 1.0);
        let denom = pm * pm + (1.0 - pm) * (1.0 - pm);
        let majority_x = if denom > 1e-6 {
            (pm * pm / denom).clamp(0.0, 1.0)
        } else {
            0.5
        };
        // Yaş/akrabalık: bakımveren/ebeveyn=1, doğrulanmış yakın akraba=0,6;
        // soyadı ölçüt değildir.
        let age_term = n((m.age() - p.age()) / 25.0) * 0.45;
        let bond = if p.parents.is_some_and(|pars| pars.contains(&m.id)) {
            1.0
        } else if p.home == m.home {
            0.6
        } else {
            0.0
        };
        let kin = (age_term + 0.55 * bond).clamp(0.0, 1.0);
        // Ham ağırlıklar (kişilik) ve toplamlarına bölme.
        let w_s = 0.10 + 0.60 * p.personality.curiosity + 0.20 * p.personality.ambition;
        let w_p = 0.10 + 0.45 * p.personality.sociability + 0.30 * p.personality.ambition;
        let w_m = 0.10 + 0.65 * p.personality.agreeableness * (1.0 - 0.5 * p.personality.curiosity);
        let w_k = 0.10 + 0.45 * p.personality.devotion + 0.30 * p.personality.patience;
        let sum = (w_s + w_p + w_m + w_k).max(1e-6);
        let rel = ((p.attitude(m.id) + 1.0) * 0.5).clamp(0.0, 1.0);
        let mut s =
            (w_s * success + w_p * prestige + w_m * majority_x + w_k * kin) / sum + 0.15 * rel;
        // C3: fiilen erişilebilir ortak seçim bonusu (maliyetin yerine geçmez).
        let sim_habit = 1.0
            - ((p.personality.generosity - m.personality.generosity).abs()
                + (p.personality.agreeableness - m.personality.agreeableness).abs()
                + (p.habit[job as usize] - m.habit[job as usize]).abs())
                / 3.0;
        s += self.culture_access_bonus(p.id, m.id, sim_habit);
        let terms = [w_s * success, w_p * prestige, w_m * majority_x, w_k * kin];
        let mut bias = 0;
        for k in 1..4 {
            if terms[k] > terms[bias] {
                bias = k;
            }
        }
        (s, bias)
    }

    /// Haftalık göç hafızası: çıkış/giriş sayaçlarının haftalık deltasını saklar
    /// (anahtar bağımsız; çekim tüketmez, RNG kullanmaz).
    pub(in crate::sim) fn step_departure_memory(&mut self, departures: u64, arrivals: u64) {
        let (pd, pa) = self.laws.culture.prev_mig;
        self.laws.culture.prev_mig = (departures, arrivals);
        self.laws.culture.flows8.push_back((
            departures.saturating_sub(pd),
            arrivals.saturating_sub(pa),
        ));
        while self.laws.culture.flows8.len() > OUTFLOW_WEEKS {
            self.laws.culture.flows8.pop_front();
        }
    }

    /// Son `OUTFLOW_WEEKS` haftanın net çıkışı (çıkış − giriş, en az 0).
    /// Normal devirde ~0 (çekim kapalı), kaskad sonrası büyük (çekim açık).
    pub(crate) fn outflow8(&self) -> u64 {
        let (d, a): (u64, u64) = self
            .laws
            .culture
            .flows8
            .iter()
            .fold((0, 0), |(d, a), &(wd, wa)| (d + wd, a + wa));
        d.saturating_sub(a)
    }

    /// Deney ölçütleri (O(bağ) + O(1) sayaçlar).
    pub fn culture_metrics(&self) -> CultureMetrics {
        let c = &self.laws.culture;
        let intra = self.culture_intra_share();
        let vacant_weeks = self.property.stats.vacant_house_weeks_total;
        let remote_rentals = self
            .property
            .listings
            .values()
            .filter(|l| {
                l.kind == ListingKind::ForRentHousing && matches!(l.seller, OwnerRef::Absentee(_))
            })
            .count() as u64;
        CultureMetrics {
            norm_market_e: c.norms[NORM_MARKET].empirical(),
            norm_market_b: c.norms[NORM_MARKET].normative(),
            norm_help_e: c.norms[NORM_HELP].empirical(),
            norm_help_b: c.norms[NORM_HELP].normative(),
            norm_quota_e: c.norms[NORM_QUOTA].empirical(),
            norm_quota_b: c.norms[NORM_QUOTA].normative(),
            norm_established_n: c.norms.iter().filter(|x| x.established).count(),
            norm_births: c.stats.norm_births,
            norm_collapses: c.stats.norm_collapses,
            peer_warnings: c.stats.peer_warnings,
            peer_sanctions: c.stats.peer_sanctions,
            bias_success_n: c.stats.bias_wins[0],
            bias_prestige_n: c.stats.bias_wins[1],
            bias_majority_n: c.stats.bias_wins[2],
            bias_kin_n: c.stats.bias_wins[3],
            learning_events: c.stats.learning_events,
            ties_n: c.ties.len(),
            tie_intra_share: intra,
            ritual_attendance: c.stats.ritual_attendance,
            ritual_shared_mourning: c.stats.ritual_shared_mourning,
            vacant_house_weeks_total: vacant_weeks,
            mahlul_n: self.property.stats.mahlul_reversions,
            remote_rental_n: remote_rentals,
        }
    }

    /// Mahalle içi bağ payı (mahalle = `home/8` fiilî adres bloğu; tanımlayıcı, norm değil).
    fn culture_intra_share(&self) -> Option<f64> {
        let ties = &self.laws.culture.ties;
        if ties.len() < 8 {
            return None;
        }
        let home_of = |id: u32| self.index(id).map(|i| self.people[i].home / 8);
        let mut intra = 0usize;
        let mut total = 0usize;
        for &(a, b) in ties.keys() {
            if let (Some(ha), Some(hb)) = (home_of(a), home_of(b)) {
                total += 1;
                if ha == hb {
                    intra += 1;
                }
            }
        }
        (total >= 8).then(|| intra as f64 / total as f64)
    }
}


/// C2 uyum primi (serbest işlev): `Laws` yöntemleri `Sim`'i ödünç alamadığında
/// buradan çağırır. Yüksek E *ve* yüksek B birlikteyken en çok ±0,20;
/// kanıt azsa katkı 0'dır.
pub(crate) fn norm_compliance_bonus(
    culture: &CultureState,
    enabled: bool,
    channel: usize,
    comply: bool,
    sensitivity: f32,
) -> f32 {
    if !enabled {
        return 0.0;
    }
    let c = &culture.norms[channel.min(2)];
    if !c.has_evidence() {
        return 0.0;
    }
    let e = ((c.empirical() - 0.5) / 0.5).clamp(0.0, 1.0);
    let b = ((c.normative() - 0.5) / 0.5).clamp(0.0, 1.0);
    let mag = (0.20 * sensitivity.clamp(0.0, 1.0) * e * b).min(0.20);
    if comply { mag } else { -mag }
}

/// C4 ritüel türü (ibadet / yas; şenlik mevcut organik şenlik yolundadır).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RitualKind {
    Worship,
    Mourning,
}

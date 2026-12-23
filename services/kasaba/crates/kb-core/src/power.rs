//! Faz 2 — Güç, himaye, haraç/koruma, sınırlı kan davası/sulh ve soyadı itibarı veri modeli.
//!
//! İlkeler:
//! - Kimse saf tip değildir: aynı kişi bir çırağa saygın usta, bir komşuya korkulan rakip olabilir.
//! - ATAMA YOK, MEKANİZMA VAR: hiçbir toplu sonuç (cinayet, haraç, hanedan sayısı) sabit hedeflenmez.
//! - Kapalı devre para korunumu: tüm özel seçim ziyafeti emanetleri (`feast_escrow_cents`)
//!   `Sim::public_money()` toplamına girer; aynı kuruş iki yerde sayılmaz.
//! - Soy kolu (`lineage_id`) boşalan `home` slotundan ve ham soyadı dizisinden bağımsızdır.

use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

// JSON nesnesi bileşik anahtar taşımaz. BTree sırasını koruyan kayıt dizisi
// kullan; eski v4 dosyalarında yazılabilen boş nesneyi de okuyabil.
mod pair_keys {
    use super::*;
    use serde::{Deserializer, Serializer};

    pub fn serialize<S: Serializer, V: Serialize>(
        map: &BTreeMap<(u32, u32), V>,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        serializer.collect_seq(map.iter())
    }

    pub fn deserialize<'de, D: Deserializer<'de>, V: Deserialize<'de>>(
        deserializer: D,
    ) -> Result<BTreeMap<(u32, u32), V>, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Compat<V> {
            Pairs(Vec<((u32, u32), V)>),
            Legacy(BTreeMap<(u32, u32), V>),
        }
        Ok(match Compat::deserialize(deserializer)? {
            Compat::Pairs(pairs) => pairs.into_iter().collect(),
            Compat::Legacy(map) => map,
        })
    }
}

/// G1 saygı (prestij) etki alanı: korkudan ayrıdır, zanaat ve hizmet/yardım kanalları ayrılır.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PrestigeDomain {
    Craft,
    Service,
}

/// G2 aktif 7 günlük koruma/haraç kaydı (hane başına en çok bir adet).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProtectionRecord {
    pub event_id: u64,
    pub protector_id: u32,
    pub protector_house_id: u32,
    pub protected_house_id: u32,
    pub protected_rep_id: u32,
    pub paid_cents: u64,
    pub started_day: u64,
    pub expires_day: u64,
    pub escorts_done: u16,
}

/// G2 ödenmeyen haraç talebinin 7 günlük yerel gerilim izi (yalnız G6 mevcut aday fırsatına girer).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct ExtortionTension {
    pub event_id: u64,
    pub actor_id: u32,
    pub target_id: u32,
    pub created_day: u64,
    pub expires_day: u64,
    pub magnitude: f32,
}

/// G2 meclise ulaşan haraç başvurusu / sivil direnç dosyası.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ExtortionComplaint {
    pub event_id: u64,
    pub actor_id: u32,
    pub victim_id: u32,
    pub victim_house_id: u32,
    pub day: u64,
    pub claimed_paid_cents: u64,
    pub evidence: f32,
    pub co_signers: Vec<u32>,
}

/// G2 tahsilatçı bazlı yerel geçmiş (beklenen ödeme oranı, gözlenen koruma ve ağ çöküşü için).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CollectorTrack {
    pub demands_60d: VecDeque<(u64, bool)>,
    pub escorts_60d: VecDeque<(u64, bool)>,
    pub total_collected_cents: u64,
    pub total_restituted_cents: u64,
    pub total_fined_cents: u64,
    pub last_active_day: u64,
    pub ever_had_protection: bool,
    pub collapsed_logged: bool,
}

/// G3 minnet kaydı (gerçek öğün/borç-kira affı sonrası bilinen sponsora; 30 günde doğrusal söner).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct GratitudeRecord {
    pub strength: f32,
    pub day: u64,
    pub source_event_id: u64,
}

/// G3 kâtip/rakip incelemesine açık seçim himayesi dosyası.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PatronageCase {
    pub event_id: u64,
    pub sponsor_id: u32,
    pub candidate_id: u32,
    pub day: u64,
    pub cost_cents: u64,
    /// Belgeli koşullu oy anlaşması veya doğrulanmış zorlama var mı? (Sıradan gönüllü sofra false!)
    pub conditional_vote_deal: bool,
    pub public_funds_misuse: bool,
    pub evidence: f32,
    pub complainant_id: Option<u32>,
    pub audited: bool,
    pub upheld: bool,
}

/// G4 sınırlı kan davası durumu (kişisel küslük tablosundan ayrıdır).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum FeudStatus {
    Open,
    Installment {
        agreed_total_cents: u64,
        paid_cents: u64,
        weekly_installment_cents: u64,
        next_due_day: u64,
        weeks_left: u8,
        mediator_id: Option<u32>,
    },
    ClosedBySulh,
    ClosedByPardon,
    Dormant,
}

/// G4 sınırlı kan davası sicil kaydı.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct FeudCase {
    pub id: u32,
    pub source_event_id: u64,
    pub root_offender_id: u32,
    pub root_victim_id: u32,
    pub offender_lineage_id: u32,
    pub victim_lineage_id: u32,
    pub rights_holders: Vec<u32>,
    /// Etkin taşıyıcılar: `kişi_id -> (H_yoğunluğu [0..1], kuşak_derinliği 0=kök, 1=çocuk, 2=torun...)`.
    pub carriers: BTreeMap<u32, (f32, u8)>,
    pub documented_damage_cents: u64,
    pub opened_day: u64,
    pub closed_day: Option<u64>,
    pub severity_label: String,
    pub status: FeudStatus,
}

/// G4 ağır hırsızlık takip kaydı (7 gün içinde iade edilmezse ve zarar >= 7*B ise dava açabilir).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PendingHeavyTheft {
    pub event_id: u64,
    pub thief_id: u32,
    pub victim_id: u32,
    pub damage_cents: u64,
    pub day: u64,
}

/// G5 soy kolu (lineage) kamusal itibar olayı (beraat/düzeltme ile geri alınabilir).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct LineageRepEvent {
    pub event_id: u64,
    pub day: u64,
    /// Pozitif dürüst/telafi veya negatif doğrulanmış usulsüzlük ağırlığı.
    pub delta: f32,
    pub acquitted: bool,
}

/// G5 bağımsız soy kolu sicili (`lineage_id` -> kamusal itibar `R ∈ [-1, 1]`).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct LineageRecord {
    pub lineage_id: u32,
    pub surname_index: usize,
    pub score: f32,
    pub events: VecDeque<LineageRepEvent>,
}

impl LineageRecord {
    /// Düzeltme/beraat sonrası kalan olaylardan itibarı deterministik biçimde yeniden kurar.
    pub fn recompute_from_events(&mut self, current_day: u64) {
        let mut r = 0.0f32;
        for ev in &self.events {
            if ev.acquitted {
                continue;
            }
            let weeks = current_day.saturating_sub(ev.day) / 7;
            let decay = 0.98f32.powi(weeks.min(400) as i32);
            r = (r + ev.delta * decay).clamp(-1.0, 1.0);
        }
        self.score = r;
    }
}

/// G6 kavga bağlamı (ölçüm ve raporlama için).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum FightContext {
    Ordinary,
    Extortion,
    Feud,
    Overlap,
}

/// Faz 2 birikimli sayaçları.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct PowerStats {
    // G1
    pub prestige_master_picks: u64,
    // G2
    pub extortion_demands: u64,
    pub extortion_paid: u64,
    pub extortion_refused: u64,
    pub extortion_reported: u64,
    pub extortion_sanctioned: u64,
    pub extortion_gross_cents: u64,
    pub extortion_restitution_cents: u64,
    pub extortion_fines_cents: u64,
    pub escorts_fulfilled: u64,
    pub networks_collapsed: u64,
    pub eligible_hh_weeks: u64,
    // G3
    pub feasts_held: u64,
    pub feast_cost_cents: u64,
    pub patron_reliefs: u64,
    pub patron_audits: u64,
    pub patron_violations_proven: u64,
    pub patron_false_positives: u64,
    pub elections_observed: u64,
    pub elections_flipped_by_patronage: u64,
    pub elections_flipped_by_tie: u64,
    pub last_election_land_dep_voters: u64,
    pub last_election_debt_dep_voters: u64,
    // G4
    pub feuds_opened: u64,
    pub feuds_transmitted: u64,
    pub feuds_max_generation: u8,
    pub feuds_closed_sulh: u64,
    pub feuds_closed_pardon: u64,
    pub feuds_dormant: u64,
    pub sulh_total_paid_cents: u64,
    // G5
    pub family_rep_events_pos: u64,
    pub family_rep_events_neg: u64,
    pub family_rep_acquittals: u64,
    pub first_contact_trades_n0: u64,
    pub first_contact_trades_n1_3: u64,
    pub first_contact_trades_n4plus: u64,
    pub first_contact_advantage_sum: f64,
    // G6 & Baskınlık / kavga getirisi
    pub fights_ordinary: u64,
    pub fights_extortion: u64,
    pub fights_feud: u64,
    pub fights_overlap: u64,
    pub fight_winners_extortion_net_cents: i64,
    pub fight_winners_fines_cents: u64,
    pub non_fighters_extortion_net_cents: i64,
}

/// Simülasyon içinde tutulan tam Faz 2 güç durumu.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct PowerState {
    pub next_event_id: u64,
    pub next_feud_id: u32,
    pub next_lineage_id: u32,
    // G1 seyrek yönlü tablolar: (gözlemci_id, hedef_id) -> [0..1]
    #[serde(with = "pair_keys")]
    pub fear: BTreeMap<(u32, u32), f32>,
    #[serde(with = "pair_keys")]
    pub prestige_craft: BTreeMap<(u32, u32), f32>,
    #[serde(with = "pair_keys")]
    pub prestige_service: BTreeMap<(u32, u32), f32>,
    /// Aynı olay ID'sinin aynı gözlemcide iki kez sayılmasını önleyen son kanıt kümesi.
    pub seen_evidence: BTreeSet<(u64, u32)>,
    // G2 haraç / koruma / direnç
    pub protections: BTreeMap<u32, ProtectionRecord>,
    pub extortion_paid_60d: BTreeMap<u32, VecDeque<(u64, u64)>>,
    pub extortion_tensions: Vec<ExtortionTension>,
    pub extortion_complaints: Vec<ExtortionComplaint>,
    pub collectors: BTreeMap<u32, CollectorTrack>,
    #[serde(with = "pair_keys")]
    pub unpaid_restitution: BTreeMap<(u32, u32), u64>,
    // G3 himaye / seçim ziyafeti / ifşa
    #[serde(with = "pair_keys")]
    pub gratitudes: BTreeMap<(u32, u32), GratitudeRecord>,
    pub feast_escrow_cents: u64,
    pub patronage_cases: Vec<PatronageCase>,
    pub proven_conflicts: BTreeMap<u32, u64>,
    pub feast_used_cycle: BTreeSet<(u64, u32)>,
    // G4 kan davası ve sulh
    pub feuds: BTreeMap<u32, FeudCase>,
    pub pending_heavy_thefts: Vec<PendingHeavyTheft>,
    // G5 soy kolu itibarı ve doğrudan deneyim sayacı
    pub lineages: BTreeMap<u32, LineageRecord>,
    #[serde(with = "pair_keys")]
    pub direct_exp: BTreeMap<(u32, u32), (u8, u64)>,
    // Kurum gözlem halkası ve gelir takibi
    pub guard_obs_ring: [u8; 7],
    pub guard_obs_idx: usize,
    pub guard_obs_count: u8,
    pub council_outcomes_60d: VecDeque<(u64, bool)>,
    pub house_income_60d: BTreeMap<u32, VecDeque<(u64, u64)>>,
    pub house_herd_income_60d: BTreeMap<u32, VecDeque<(u64, u64)>>,
    /// Muhtarlık hanedan ve servet-muhtarlık takibi: `(gün, muhtar_id, lineage_id, servet_yüzdeliği)`.
    pub mayor_history: Vec<(u64, u32, u32, f32)>,
    pub stats: PowerStats,
}

impl Default for PowerState {
    fn default() -> Self {
        Self {
            next_event_id: 1,
            next_feud_id: 1,
            next_lineage_id: 1,
            fear: BTreeMap::new(),
            prestige_craft: BTreeMap::new(),
            prestige_service: BTreeMap::new(),
            seen_evidence: BTreeSet::new(),
            protections: BTreeMap::new(),
            extortion_paid_60d: BTreeMap::new(),
            extortion_tensions: Vec::new(),
            extortion_complaints: Vec::new(),
            collectors: BTreeMap::new(),
            unpaid_restitution: BTreeMap::new(),
            gratitudes: BTreeMap::new(),
            feast_escrow_cents: 0,
            patronage_cases: Vec::new(),
            proven_conflicts: BTreeMap::new(),
            feast_used_cycle: BTreeSet::new(),
            feuds: BTreeMap::new(),
            pending_heavy_thefts: Vec::new(),
            lineages: BTreeMap::new(),
            direct_exp: BTreeMap::new(),
            guard_obs_ring: [0; 7],
            guard_obs_idx: 0,
            guard_obs_count: 0,
            council_outcomes_60d: VecDeque::new(),
            house_income_60d: BTreeMap::new(),
            house_herd_income_60d: BTreeMap::new(),
            mayor_history: Vec::new(),
            stats: PowerStats::default(),
        }
    }
}

impl PowerState {
    pub fn alloc_event_id(&mut self) -> u64 {
        let id = self.next_event_id.max(1);
        self.next_event_id = id.saturating_add(1);
        id
    }

    pub fn alloc_lineage_id(&mut self, surname_index: usize) -> u32 {
        let id = self.next_lineage_id.max(1);
        self.next_lineage_id = id.saturating_add(1);
        self.lineages.entry(id).or_insert_with(|| LineageRecord {
            lineage_id: id,
            surname_index,
            score: 0.0,
            events: VecDeque::new(),
        });
        id
    }

    /// Para korunumu için `Sim::public_money()` toplamına eklenen özel Faz 2 emanetleri.
    pub fn total_escrow_cents(&self) -> u64 {
        self.feast_escrow_cents
    }

    pub fn fear_of(&self, observer: u32, target: u32) -> f32 {
        self.fear.get(&(observer, target)).copied().unwrap_or(0.0)
    }

    pub fn prestige_of(&self, observer: u32, target: u32, domain: PrestigeDomain) -> f32 {
        match domain {
            PrestigeDomain::Craft => self
                .prestige_craft
                .get(&(observer, target))
                .copied()
                .unwrap_or(0.0),
            PrestigeDomain::Service => self
                .prestige_service
                .get(&(observer, target))
                .copied()
                .unwrap_or(0.0),
        }
    }

    /// G5: doğrudan farklı gün deneyimi sayısını (0..=255) döndürür.
    pub fn direct_experience_days(&self, observer: u32, target: u32) -> u8 {
        self.direct_exp
            .get(&(observer, target))
            .map_or(0, |&(cnt, _)| cnt)
    }

    /// G5: aynı gün içinde en çok bir kez doğrudan deneyim sayacını artırır.
    pub fn record_direct_experience(&mut self, observer: u32, target: u32, day: u64) {
        if observer == target {
            return;
        }
        let entry = self.direct_exp.entry((observer, target)).or_insert((0, u64::MAX));
        if entry.1 != day {
            entry.0 = entry.0.saturating_add(1);
            entry.1 = day;
        }
    }

    /// G5: soy kolu ilk izlenimiyle etkin güveni hesaplar (kişisel güvene YAZILMAZ!).
    /// `n >= 4` doğrudan gün deneyiminde soy kolu katkısı tam 0 olur.
    pub fn effective_first_trust(
        &self,
        enabled: bool,
        observer_id: u32,
        target_id: u32,
        target_lineage_id: u32,
        personal_trust: f32,
    ) -> (f32, f32, u8) {
        if !enabled || target_lineage_id == 0 {
            return (personal_trust, 0.0, 0);
        }
        let n = self.direct_experience_days(observer_id, target_id);
        if n >= 4 {
            return (personal_trust, 0.0, n);
        }
        let r = self
            .lineages
            .get(&target_lineage_id)
            .map_or(0.0, |l| l.score);
        if r.abs() < 0.005 {
            return (personal_trust, 0.0, n);
        }
        let bonus = 0.25 * r * 0.5f32.powi(i32::from(n));
        ((personal_trust + bonus).clamp(-1.0, 1.0), bonus, n)
    }

    /// G2: bir hanenin son 60 günde TÜM tahsilatçılara ödediği toplam haraç.
    pub fn house_extortion_paid_60d(&self, house_id: u32, day: u64) -> u64 {
        let cutoff = day.saturating_sub(60);
        self.extortion_paid_60d
            .get(&house_id)
            .map(|q| {
                q.iter()
                    .filter(|&&(d, _)| d >= cutoff)
                    .map(|&(_, c)| c)
                    .sum()
            })
            .unwrap_or(0)
    }

    /// Son 60 günlük gerçekleşen net geçim geliri (kredi/miras/varlık satışı hariç).
    pub fn house_net_income_60d(&self, house_id: u32, day: u64) -> u64 {
        let cutoff = day.saturating_sub(60);
        self.house_income_60d
            .get(&house_id)
            .map(|q| {
                q.iter()
                    .filter(|&&(d, _)| d >= cutoff)
                    .map(|&(_, c)| c)
                    .sum()
            })
            .unwrap_or(0)
    }

    /// Son 60 günlük sürü/hayvancılık net katkısı (G4 onur normu için).
    pub fn house_herd_income_60d(&self, house_id: u32, day: u64) -> u64 {
        let cutoff = day.saturating_sub(60);
        self.house_herd_income_60d
            .get(&house_id)
            .map(|q| {
                q.iter()
                    .filter(|&&(d, _)| d >= cutoff)
                    .map(|&(_, c)| c)
                    .sum()
            })
            .unwrap_or(0)
    }

    pub fn record_house_income(&mut self, house_id: u32, day: u64, cents: u64, is_herd: bool) {
        if house_id == 0 || cents == 0 {
            return;
        }
        let cutoff = day.saturating_sub(60);
        let q = self.house_income_60d.entry(house_id).or_default();
        while q.front().is_some_and(|&(d, _)| d < cutoff) {
            q.pop_front();
        }
        if let Some(last) = q.back_mut().filter(|(d, _)| *d == day) {
            last.1 = last.1.saturating_add(cents);
        } else {
            q.push_back((day, cents));
        }
        if is_herd {
            let hq = self.house_herd_income_60d.entry(house_id).or_default();
            while hq.front().is_some_and(|&(d, _)| d < cutoff) {
                hq.pop_front();
            }
            if let Some(last) = hq.back_mut().filter(|(d, _)| *d == day) {
                last.1 = last.1.saturating_add(cents);
            } else {
                hq.push_back((day, cents));
            }
        }
    }

    /// Son 7 günlük fiilî bekçi gözlem kapsamı `[0, 1]`.
    pub fn guard_coverage(&self) -> f32 {
        if self.guard_obs_count == 0 {
            return 0.0;
        }
        let n = usize::from(self.guard_obs_count.min(7));
        let sum: u32 = self.guard_obs_ring[..n].iter().map(|&v| u32::from(v)).sum();
        (sum as f32 / (n as f32 * 100.0)).clamp(0.0, 1.0)
    }

    /// Son 60 günlük meclis icra oranı `[0, 1]`.
    pub fn council_enforcement(&self, day: u64, council_active: bool) -> f32 {
        let cutoff = day.saturating_sub(60);
        let mut decided = 0u32;
        let mut enforced = 0u32;
        for &(d, ok) in &self.council_outcomes_60d {
            if d >= cutoff {
                decided += 1;
                if ok {
                    enforced += 1;
                }
            }
        }
        if decided == 0 {
            if council_active {
                0.5
            } else {
                0.0
            }
        } else {
            (enforced as f32 / decided as f32).clamp(0.0, 1.0)
        }
    }
}

/// Faz 2 denetim ve deney (`kb-exp` / `FAZ2_RAPOR.md`) ölçüt özeti.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct PowerMetrics {
    // G1 — Korku ve saygı
    pub fear_links_n: usize,
    pub prestige_craft_links_n: usize,
    pub prestige_service_links_n: usize,
    pub dual_status_people_n: usize,
    pub prestige_master_picks_n: u64,
    // G2 — Haraç, koruma ve sivil direnç
    pub extortion_demands_n: u64,
    pub extortion_paid_n: u64,
    pub extortion_refused_n: u64,
    pub extortion_reported_n: u64,
    pub extortion_sanctioned_n: u64,
    pub extortion_gross_cents: u64,
    pub extortion_restitution_cents: u64,
    pub extortion_fines_cents: u64,
    pub extortion_net_cents: i64,
    pub escorts_fulfilled_n: u64,
    pub networks_collapsed_n: u64,
    pub active_protections_n: usize,
    pub extortion_per_100_hh_weeks: Option<f64>,
    pub extortion_hhi: Option<f64>,
    // G3 — Himaye, borç, ziyafet ve hanedanlık
    pub feasts_held_n: u64,
    pub feast_cost_cents: u64,
    pub patron_reliefs_n: u64,
    pub patron_audits_n: u64,
    pub patron_violations_proven_n: u64,
    pub patron_false_positives_n: u64,
    pub elections_observed_n: u64,
    pub elections_flipped_by_patronage_n: u64,
    pub elections_flipped_by_tie_n: u64,
    pub land_dependent_voters_n: u64,
    pub debt_dependent_voters_n: u64,
    pub dynasty_top_lineage_mayor_share: Option<f64>,
    pub dynasty_max_consecutive_same_lineage: u32,
    pub wealth_mayor_top_quartile_share: Option<f64>,
    pub wealth_mayor_mean_rank: Option<f64>,
    // G4 — Onur, kan davası ve sulh
    pub feuds_opened_n: u64,
    pub feuds_active_n: usize,
    pub feuds_transmitted_n: u64,
    pub feuds_max_generation: u8,
    pub feuds_closed_sulh_n: u64,
    pub feuds_closed_pardon_n: u64,
    pub feuds_dormant_n: u64,
    pub sulh_total_paid_cents: u64,
    pub mean_honor: f64,
    // G5 — Soyadı itibarı
    pub lineages_tracked_n: usize,
    pub family_rep_events_pos_n: u64,
    pub family_rep_events_neg_n: u64,
    pub family_rep_acquittals_n: u64,
    pub first_contact_trades_n0: u64,
    pub first_contact_trades_n1_3: u64,
    pub first_contact_trades_n4plus: u64,
    pub first_contact_mean_bias_n0: Option<f64>,
    // G6 — Şiddet bağlamı ve kavganın baskınlık getirisi
    pub fights_ordinary_n: u64,
    pub fights_extortion_n: u64,
    pub fights_feud_n: u64,
    pub fights_overlap_n: u64,
    pub fight_winners_extortion_net_cents: i64,
    pub fight_winners_fines_cents: u64,
    pub fight_winners_net_after_fines_cents: i64,
    pub non_fighters_extortion_net_cents: i64,
    pub guard_coverage: f64,
    pub council_enforcement: f64,
    pub mean_k_index: f64,
}

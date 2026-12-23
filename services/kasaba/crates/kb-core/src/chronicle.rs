//! Zaman damgalı, sınırlı anlamlı olay günlüğü.
//!
//! Kronik metinlerinde `[#id]` ham kimlik numaraları gösterilmez; kimlik
//! referansı gerekiyorsa [`ChronicleEntry::actors`] alanında ayrı tutulur.
use crate::{DAYS_PER_SEASON, DAYS_PER_YEAR};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// Yapısal kronik kaydı: okunur metin + ilgili kişi kimlikleri + kısa neden eki (ayrı alanlar).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChronicleEntry {
    pub day: u64,
    pub text: String,
    #[serde(default)]
    pub actors: Vec<u32>,
    /// Önemli olaylarda kısa nedensellik eki (ayrı alan; ana kronik metnini şişirmez).
    #[serde(default)]
    pub reason: Option<String>,
}

/// Yasa doğrudan bildirebilir; eski çağrılarda yalnız bir kez metinden kestirilir.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum EventKind {
    Story(crate::story::Beat),
    Family,
    Title,
    Building,
    #[default]
    Other,
}

/// Kimlik simülasyon içinde artar. Eski kayıtta `None`; metin eşitliği kimlik değildir.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChronicleEvent {
    #[serde(flatten)]
    pub entry: ChronicleEntry,
    #[serde(default)]
    pub event_id: Option<u64>,
    #[serde(default)]
    pub kind: EventKind,
    #[serde(default)]
    pub structured: bool,
    #[serde(default)]
    pub lineage_ids: Vec<u32>,
    #[serde(default)]
    pub house_id: Option<u32>,
    #[serde(default)]
    pub plot_id: Option<u32>,
    #[serde(default)]
    pub decision: Option<crate::DecisionTrace>,
    #[serde(default)]
    pub(crate) milestone: bool,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(from = "SavedChronicle")]
pub(crate) struct Chronicle {
    entries: VecDeque<ChronicleEvent>,
    milestones: VecDeque<ChronicleEvent>,
    count: u64,
}

#[derive(Deserialize)]
struct SavedChronicle {
    entries: VecDeque<ChronicleEvent>,
    #[serde(default)]
    milestones: VecDeque<ChronicleEvent>,
    count: u64,
}

impl From<SavedChronicle> for Chronicle {
    fn from(mut saved: SavedChronicle) -> Self {
        // Eski çift yazımı yalnız tam eşit son ek üzerinden, tekrar sayısını koruyarak tanı.
        for row in saved.entries.iter_mut().chain(&mut saved.milestones) {
            if row.event_id.is_none() && !row.structured {
                row.kind = EventKind::infer(&row.entry.text);
            }
        }
        let mut back = saved.milestones.iter().rev().peekable();
        for row in saved.entries.iter_mut().rev() {
            row.milestone = back.next_if(|m| match row.event_id {
                Some(id) => m.event_id == Some(id),
                None => m.event_id.is_none() && m.entry == row.entry,
            }).is_some();
        }
        Self { entries: saved.entries, milestones: saved.milestones, count: saved.count }
    }
}

pub(crate) fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|s| !s.is_empty())
}

pub(crate) fn classify_entry(text: &str) -> Option<u8> {
    let body = crate::story::strip_date(text);
    // Tam sözcük; "paylaştı" tapu değildir (06).
    if words(body).any(|w| {
        matches!(w, "parsel" | "parseli" | "tapu" | "miras" | "ipotek" | "haciz" | "tasfiye")
            || w == "pay"
    }) {
        Some(1)
    } else if words(body).any(|w| matches!(w, "evi" | "evini" | "çöktü" | "baraka" | "tahliye" | "ahır" | "ağıl" | "kümes")) {
        Some(2)
    } else if crate::story::beat_of(text).is_some()
        || words(body).any(|w| matches!(w, "evlendi" | "öldü" | "boşandı" | "göç" | "barıştı"))
    {
        Some(0)
    } else {
        None
    }
}

fn is_persistent_milestone(text: &str) -> bool {
    crate::story::beat_of(text).is_some()
        || text.contains("tapu")
        || text.contains("miras")
        || text.contains("satın aldı")
        || text.contains("çöktü")
        || text.contains("oldu (")
        || text.contains("tahliye")
        || text.contains("göç")
        || text.contains("sürgün")
        || text.contains("dünyaya geldi")
        || text.contains("evlendi")
        || text.contains("boşandı")
        || text.contains("barıştı")
}

/// Bellek içi sıcak kuyruk ve kalıcı arşiv sınırları (09).
pub const HOT_TAIL: usize = 256;
pub const ARCHIVE_CAP: usize = 4096;

#[test]
fn audit_retention() {
    let mut log = Chronicle::default();
    for n in 1..=10_000 {
        log.record_with_reason(2, vec![1], "tapu", Some(n.to_string()));
        if matches!(n, 4095 | 4096 | 4097 | 10_000) {
            let rows = log.all_story_entries();
            assert_eq!(rows.len(), n.min(4096));
            assert_eq!(rows.last().unwrap().reason, Some(n.to_string()));
        }
    }
}

impl Chronicle {
    pub fn record(&mut self, day: u64, event: impl std::fmt::Display) {
        self.record_with_reason(day, Vec::new(), event, None);
    }

    pub fn record_actors(
        &mut self,
        day: u64,
        actors: Vec<u32>,
        event: impl std::fmt::Display,
    ) {
        self.record_with_reason(day, actors, event, None);
    }

    pub fn record_with_reason(
        &mut self,
        day: u64,
        actors: Vec<u32>,
        event: impl std::fmt::Display,
        reason: Option<String>,
    ) {
        self.append(day, actors, event, None, vec![], None, None, reason, None);
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn append(
        &mut self, day: u64, actors: Vec<u32>, event: impl std::fmt::Display,
        kind: Option<EventKind>, mut lineage_ids: Vec<u32>, house_id: Option<u32>,
        plot_id: Option<u32>, reason: Option<String>, decision: Option<crate::DecisionTrace>,
    ) {
        let season = ["Bahar", "Yaz", "Sonbahar", "Kış"]
            [((day % u64::from(DAYS_PER_YEAR)) / u64::from(DAYS_PER_SEASON)) as usize];
        let year = day / u64::from(DAYS_PER_YEAR) + 1;
        let text = format!("{season}, {year}. yıl: {event}");
        let structured = kind.is_some() || !lineage_ids.is_empty() || house_id.is_some() || plot_id.is_some() || decision.is_some();
        let kind = kind.unwrap_or_else(|| EventKind::infer(&text));
        let milestone = kind != EventKind::Other || (!structured && is_persistent_milestone(&text));
        lineage_ids.retain(|&lid| lid != 0);
        lineage_ids.sort_unstable();
        lineage_ids.dedup();
        self.count += 1;
        let row = ChronicleEvent {
            entry: ChronicleEntry { day, text, actors, reason },
            event_id: Some(self.count), kind, structured, lineage_ids, house_id, plot_id,
            decision, milestone,
        };
        if milestone {
            if self.milestones.len() >= ARCHIVE_CAP {
                self.milestones.pop_front();
            }
            self.milestones.push_back(row.clone());
        }
        if self.entries.len() >= HOT_TAIL {
            self.entries.pop_front();
        }
        self.entries.push_back(row);
    }

    pub fn count(&self) -> u64 {
        self.count
    }

    fn recent(&self, n: usize) -> impl Iterator<Item = &ChronicleEvent> {
        self.entries.iter().skip(self.entries.len().saturating_sub(n))
    }

    pub fn tail(&self, n: usize) -> Vec<String> {
        self.recent(n).map(|e| e.entry.text.clone()).collect()
    }

    pub fn entries_tail(&self, n: usize) -> Vec<ChronicleEntry> {
        self.recent(n).map(|e| e.entry.clone()).collect()
    }

    pub fn events_tail(&self, n: usize) -> Vec<ChronicleEvent> {
        self.recent(n).cloned().collect()
    }

    pub fn events(&self) -> impl DoubleEndedIterator<Item = &ChronicleEvent> {
        let overlap = self.entries.iter().filter(|e| e.milestone).count();
        self.milestones.iter().take(self.milestones.len().saturating_sub(overlap))
            .chain(&self.entries)
    }

    /// Arşiv doluluk bilgisi: (sıcak kuyruk, dönüm noktası arşivi, toplam kayıt).
    pub fn retention(&self) -> (usize, usize, u64) {
        (self.entries.len(), self.milestones.len(), self.count)
    }

    /// Yıllara göre arşiv dökümü (dış yıllık dosya yazarı için girdi).
    pub fn years(&self) -> std::collections::BTreeMap<u32, Vec<&ChronicleEvent>> {
        let mut map: std::collections::BTreeMap<u32, Vec<&ChronicleEvent>> = std::collections::BTreeMap::new();
        for e in self.events() {
            let y = (e.entry.day / u64::from(DAYS_PER_YEAR) + 1) as u32;
            map.entry(y).or_default().push(e);
        }
        map
    }

    #[allow(dead_code)]
    pub fn all_story_entries(&self) -> Vec<ChronicleEntry> {
        let mut rows: Vec<_> = self.events().map(|e| e.entry.clone()).collect();
        rows.sort_by_key(|e| e.day);
        rows
    }
}
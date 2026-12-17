//! Nedensellik izi (Causal Trace): her önemli kararın hangi etkenlerle ne kadar
//! itildiğini (en büyük 3–4 etken + yüzde payları) kaydeder.
//!
//! Örnek çıktı:
//! `"Eksik tarttı: çocukları aç %45, alıcıya güveni düşük %30, kış darlığı %25"`

use serde::{Deserialize, Serialize};

/// Kişi karar geçmişinde izlenen ana karar türleri.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum CausalKind {
    Cheat,
    Theft,
    Help,
    Loan,
    Fight,
    Vote,
    Migration,
    Marriage,
    JobChoice,
    // Faz M — Mülkiyet karar izleri
    PropertySale,
    PropertyLease,
    Mortgage,
    Housing,
    // Faz 2 — Güç, himaye, kan davası ve aile itibarı karar izleri
    PowerExtortion,
    PowerPatronage,
    PowerFeud,
    PowerReputation,
    // Faz 3 — Kültürel aktarım, norm ve ritüel karar izleri
    CultureLearning,
    CultureNorm,
    CultureNetwork,
    CultureRitual,
    // Terk edilmiş mülk — mahlûl iade ve uzaktan tasfiye karar izleri
    PropertyVacant,
    // Faz 4 P2 — gebelik/dogum karar izleri (sona ekleme, eski indeksler korunur)
    Birth,
}

/// Bir kararı iten tek bir etken ve yüzde payı.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CausalFactor {
    pub label: String,
    pub share_pct: u8,
}

/// Yapısal nedensellik izi kaydı.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DecisionTrace {
    pub day: u64,
    pub kind: CausalKind,
    pub action: String,
    pub factors: Vec<CausalFactor>,
}

impl DecisionTrace {
    /// Etkenleri kısa Türkçe pay listesine çevirir: `"çocukları aç %45, kış darlığı %30, ..."`
    pub fn factors_phrase(&self) -> String {
        self.factors
            .iter()
            .map(|f| format!("{} %{}", f.label, f.share_pct))
            .collect::<Vec<_>>()
            .join(", ")
    }

    /// Kişi kartında tek satır özet: `"Eksik tarttı: çocukları aç %45, alıcıya güveni düşük %30, kış darlığı %25"`
    pub fn format_summary(&self) -> String {
        if self.factors.is_empty() {
            self.action.clone()
        } else {
            format!("{}: {}", self.action, self.factors_phrase())
        }
    }

    /// Gün damgalı özet: `"142. gün — Eksik tarttı: ..."`
    pub fn format_dated(&self) -> String {
        format!("{}. gün — {}", self.day + 1, self.format_summary())
    }
}

/// Ham pozitif etken ağırlıklarından en büyük 3–4 etkeni seçip toplamı tam 100 olan
/// belirlenimci yüzde paylarına dönüştürür.
pub(crate) fn build_trace(
    day: u64,
    kind: CausalKind,
    action: impl Into<String>,
    raw: &[(&str, f32)],
) -> DecisionTrace {
    let mut items: Vec<(&str, f32)> = raw
        .iter()
        .copied()
        .filter(|&(_, w)| w.is_finite() && w > 0.001)
        .collect();
    // Azalan ağırlık, eşitlikte alfabetik sıra (tam belirlenimci).
    items.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(b.0)));

    // En fazla 4 etken; 4. etken toplamın %8'inden küçükse 3 etkende bırak.
    if items.len() > 4 {
        items.truncate(4);
    }
    let sum: f32 = items.iter().map(|x| x.1).sum();
    if items.len() == 4 && sum > 0.0 && items[3].1 / sum < 0.08 {
        items.pop();
    }

    let factors = if items.is_empty() {
        Vec::new()
    } else {
        let total: f32 = items.iter().map(|x| x.1).sum();
        let mut exact: Vec<(usize, u8, f32)> = items
            .iter()
            .enumerate()
            .map(|(idx, &(_, w))| {
                let raw_pct = (w / total) * 100.0;
                let base = raw_pct.floor().clamp(0.0, 100.0) as u8;
                (idx, base, raw_pct - f32::from(base))
            })
            .collect();
        let used: u16 = exact.iter().map(|x| u16::from(x.1)).sum();
        let mut rem = 100u16.saturating_sub(used) as usize;
        // En büyük kesirli kalana +1 dağıt (tam 100 garantisi).
        let mut order: Vec<usize> = (0..exact.len()).collect();
        order.sort_by(|&a, &b| exact[b].2.total_cmp(&exact[a].2).then(a.cmp(&b)));
        for &idx in order.iter().take(rem) {
            exact[idx].1 = exact[idx].1.saturating_add(1);
            rem = rem.saturating_sub(1);
        }
        items
            .into_iter()
            .enumerate()
            .map(|(idx, (label, _))| CausalFactor {
                label: label.to_owned(),
                share_pct: exact[idx].1,
            })
            .collect()
    };

    DecisionTrace {
        day,
        kind,
        action: action.into(),
        factors,
    }
}

/// Deterministik kural sonucu (ağırlıklı seçim formülü olmayan hukuki/mekanik sonuç) için
/// sahte yüzde üretmeden dürüst `"kural: ..."` izi üretir.
pub(crate) fn build_rule_trace(
    day: u64,
    kind: CausalKind,
    action: impl Into<String>,
    rule_reason: &str,
) -> (DecisionTrace, String) {
    let phrase = format!("kural: {rule_reason}");
    let trace = DecisionTrace {
        day,
        kind,
        action: format!("{} ({phrase})", action.into()),
        factors: Vec::new(),
    };
    (trace, phrase)
}

//! "Neden?" zinciri: bir kronik satırını, kişilerin karar izleri (etken payları)
//! ve o kişilerin daha önceki olaylarıyla geriye doğru açar. Yalnız okur.

use super::*;
use crate::story::{beat_of, strip_date};

/// Zincirin tek satırı. `depth` 0 olayın kendisi, 1 doğrudan neden, 2 öncesi.
#[derive(Clone, Debug, PartialEq)]
pub struct WhyLine {
    pub depth: u8,
    pub text: String,
    /// Tıklanınca gidilecek kişi.
    pub person: Option<u32>,
}

impl Sim {
    /// Kronik satırı için "Neden?" zinciri. Gün + metinle tam eşleşen kayıt
    /// bulunamazsa boş döner; yanlış günün olayı asla döndürülmez (08).
    /// `text` tarih önekli ya da öneksiz olabilir.
    pub fn explain(&self, day: u64, text: &str) -> Vec<WhyLine> {
        self.explain_for(day, text, None)
    }

    /// Aynı cümlenin iki kişi/gün için kaydedildiği durumda kişiye göre seçer.
    pub fn explain_for(&self, day: u64, text: &str, person: Option<u32>) -> Vec<WhyLine> {
        let want = strip_date(text);
        let rows: Vec<&crate::chronicle::ChronicleEvent> = self.chronicle.events().collect();
        let mut cand: Vec<usize> = rows
            .iter()
            .enumerate()
            .filter(|(_, e)| e.entry.day == day && strip_date(&e.entry.text) == want)
            .map(|(k, _)| k)
            .collect();
        if cand.is_empty() {
            return Vec::new();
        }
        let k = match person {
            Some(pid) => match cand.iter().copied().find(|&k| rows[k].entry.actors.contains(&pid)) {
                Some(k) => k,
                None => return Vec::new(),
            },
            None => cand.remove(cand.len() - 1),
        };
        self.explain_row(&rows, k)
    }

    /// Olay kimliğiyle doğrudan açıklama (08): metin eşitliği kimlik değildir.
    pub fn explain_event(&self, event_id: u64) -> Vec<WhyLine> {
        let rows: Vec<&crate::chronicle::ChronicleEvent> = self.chronicle.events().collect();
        let Some(k) = rows.iter().position(|e| e.event_id == Some(event_id)) else {
            return Vec::new();
        };
        self.explain_row(&rows, k)
    }

    fn explain_row(&self, rows: &[&crate::chronicle::ChronicleEvent], k: usize) -> Vec<WhyLine> {
        let entry = &rows[k].entry;
        let ev = rows[k];
        let line = |depth: u8, text: String, person: Option<u32>| WhyLine {
            depth,
            text,
            person,
        };
        let year = |d: u64| d / u64::from(DAYS_PER_YEAR) + 1;
        let mut out = vec![line(0, strip_date(&entry.text).to_owned(), entry.actors.first().copied())];
        // --- Doğrudan nedenler (depth 1) ---
        if let Some(r) = &entry.reason {
            out.push(line(1, format!("Gerekçe: {r}"), None));
        }
        if let Some(tr) = &ev.decision {
            // Kayıt anındaki karar izi: etken payları karar ağırlığıdır.
            out.push(line(1, format!("Karar: {}", tr.format_summary()), entry.actors.first().copied()));
        }

        let mut actors: Vec<u32> = Vec::new();
        for &a in &entry.actors {
            if !actors.contains(&a) {
                actors.push(a);
            }
        }
        // Aynı önceki olay iki kahramanın altında tekrar yazılmaz.
        let mut shown: Vec<String> = vec![strip_date(&entry.text).to_owned()];
        // Olay türüne uyan karar türleri: ilgisiz kararlar neden diye gösterilmez.
        // Metin türü yoksa yapısal türe göre daraltılır (haraç satırında ahır
        // büyütme listelenmez).
        use crate::story::Beat as B;
        use CausalKind as C;
        let beat_of_event = match ev.kind {
            crate::chronicle::EventKind::Story(b) => Some(b),
            _ => beat_of(&entry.text),
        };
        let relevant: &[CausalKind] = match (ev.kind, beat_of_event) {
            (_, Some(B::Fight | B::Killed | B::Wounded)) => &[C::Fight, C::PowerFeud],
            (_, Some(B::Marriage | B::Separated | B::Reunited | B::Divorced)) => &[C::Marriage],
            (_, Some(B::Purchase)) => &[C::PropertySale],
            (_, Some(B::Mortgage | B::Foreclosure)) => &[C::Mortgage, C::PropertySale],
            (_, Some(B::Eviction)) => &[C::PropertyLease, C::Housing],
            (_, Some(B::Left | B::Arrived)) => &[C::Migration, C::Housing],
            (_, Some(B::Scandal)) => &[C::PowerPatronage, C::PropertySale],
            (_, Some(B::Jailed)) => &[C::Theft, C::Fight, C::Cheat],
            (_, Some(B::Apprentice)) => &[C::CultureLearning, C::JobChoice],
            (_, Some(_)) => &[],
            (crate::chronicle::EventKind::Title, None) => &[C::PropertySale, C::Mortgage],
            (crate::chronicle::EventKind::Building, None) => &[C::PropertyLease, C::Housing],
            (crate::chronicle::EventKind::Family, None) => &[C::Marriage, C::Migration],
            (crate::chronicle::EventKind::Story(_), None) => &[],
            (crate::chronicle::EventKind::Other, None) => &[
                C::Cheat, C::Theft, C::Help, C::Loan, C::Fight, C::PowerExtortion,
                C::PowerPatronage, C::PowerFeud, C::CultureNorm, C::CultureRitual,
            ],
        };
        // "Kısa süre önce" bağlamı için sosyal kararlar.
        let social = [C::Help, C::Loan, C::Cheat, C::Theft, C::Fight, C::PowerFeud, C::PowerExtortion];
        for &a in actors.iter().take(3) {
            let name = self.name(a).to_owned();
            // Olayda doğrudan karar izi zaten varsa ek 3 günlük karar taraması yapma (08).
            if ev.decision.is_none() {
                let traces: Vec<DecisionTrace> = self
                    .person_decisions(a)
                    .into_iter()
                    .filter(|t| relevant.contains(&t.kind))
                    .filter(|t| t.day <= entry.day && t.day + 3 >= entry.day)
                    .filter(|t| entry.reason.as_deref() != Some(t.factors_phrase().as_str()))
                    .take(2)
                    .collect();
                for t in &traces {
                    let why = if t.factors.is_empty() {
                        t.action.clone()
                    } else {
                        format!("{} — çünkü {}", t.action, t.factors_phrase())
                    };
                    out.push(line(1, format!("{name}: {why}"), Some(a)));
                }
            }
            // Bu kişinin daha önceki anlatı olayları yalnız "Aynı dönemde"
            // bağlamıdır; gerekçe satırına taşınmaz (08).
            let horizon = entry.day.saturating_sub(3 * u64::from(DAYS_PER_YEAR));
            let earlier: Vec<&&crate::chronicle::ChronicleEvent> = rows[..k]
                .iter()
                .rev()
                .filter(|e| e.entry.day >= horizon && e.entry.actors.contains(&a) && beat_of(&e.entry.text).is_some())
                .filter(|e| e.entry.text != entry.text)
                .collect();
            let earlier: Vec<&&crate::chronicle::ChronicleEvent> = earlier
                .into_iter()
                .filter(|e| {
                    let t = strip_date(&e.entry.text).to_owned();
                    let fresh = !shown.contains(&t);
                    shown.push(t);
                    fresh
                })
                .take(2)
                .collect();
            for e in earlier {
                out.push(line(
                    2,
                    format!("Aynı dönemde ({}. yıl): {}", year(e.entry.day), strip_date(&e.entry.text)),
                    Some(a),
                ));
            }
            // İçinde bulunduğu ruh hâli / kişilik kayması (en yeni) — bağlamdır.
            if let Some(i) = self.index(a) {
                let p = &self.people[i];
                if let Some(t) = p.law.decisions.iter().rev().find(|t| {
                    social.contains(&t.kind)
                        && t.day + 30 >= entry.day
                        && t.day < entry.day.saturating_sub(3)
                }) {
                    out.push(line(
                        2,
                        format!("Aynı dönemde — {name} kısa süre önce: {}", t.format_summary()),
                        Some(a),
                    ));
                }
            }
        }
        // Bu olay bir hikâyenin parçasıysa (önce yapısal event_id eşleşmesi).
        for s in self.stories(0) {
            let hit = s.beats.iter().any(|b| match (ev.event_id, b.event_id) {
                (Some(eid), Some(bid)) => eid == bid,
                _ => b.day == entry.day && b.text == strip_date(&entry.text),
            });
            if hit {
                out.push(line(1, format!("Hikâyenin parçası: {}", s.title), s.heroes.first().copied()));
                break;
            }
        }
        let mut direct = out.iter().any(|l| l.depth == 1 && !l.text.starts_with("Hikâyenin"));
        if !direct && matches!(beat_of_event, Some(crate::story::Beat::Death)) {
            out.insert(
                1,
                line(
                    1,
                    "Ölüm bir karar değil: yaş ve yıpranma, beslenme, soğuk ve hastalık yasaları birlikte işledi.".to_owned(),
                    None,
                ),
            );
            direct = true;
        }
        if !direct {
            out.insert(
                1,
                line(
                    1,
                    "Bu olay için kayıtlı bir karar yok (bilinmiyor): yasa kendiliğinden işledi (doğa, yaş, şans).".to_owned(),
                    None,
                ),
            );
        }
        out
    }
}
#[test]
fn audit_explain_identity_and_context() {
    let mut sim = Sim::new(23);
    let lid = sim.people[0].lineage_id;
    let a = sim.people[0].id;
    let b = sim.people.iter().find(|p| p.lineage_id != lid).unwrap().id;
    sim.chronicle.record_actors(9, vec![a], "Ayşe evlendi.");
    sim.chronicle.record_actors(10, vec![b], "Ayşe evlendi.");
    let e9 = sim.explain(9, "Ayşe evlendi.");
    let e10 = sim.explain(10, "Ayşe evlendi.");
    assert_eq!(e9.first().and_then(|l| l.person), Some(a));
    assert_eq!(e10.first().and_then(|l| l.person), Some(b));
    assert_eq!(sim.explain_for(10, "Ayşe evlendi.", Some(b)).first().and_then(|l| l.person), Some(b));
    assert!(sim.explain(11, "Ayşe evlendi.").is_empty());
    assert!(e9.iter().filter(|l| l.depth == 2).all(|l| l.text.starts_with("Aynı dönemde")));
    assert!(e9.iter().any(|l| l.text.contains("bilinmiyor")));
    let id = sim.chronicle.events_tail(2).into_iter().find(|e| e.entry.day == 9).unwrap().event_id.unwrap();
    assert_eq!(sim.explain_event(id).first().and_then(|l| l.person), Some(a));
    assert!(sim.explain_event(999_999).is_empty());
}

#[test]
fn audit_explain_wrong_actor_is_empty() {
    let mut s = Sim::new(23);
    s.chronicle.record_actors(12, vec![s.people[0].id], "A evlendi.");
    assert!(s.explain_for(12, "A evlendi.", Some(s.people[1].id)).is_empty());
    assert!(!s.explain_for(12, "A evlendi.", Some(s.people[0].id)).is_empty());
}

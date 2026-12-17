//! Aile Defteri (Family Ledger): soy kolunun gerçekleşmiş olaylarından ve mülkiyet/hane
//! durumundan salt okunur biçimde aile tarihçesi ve gerçek nedensellik özeti çıkarır.
//! Simülasyon durumuna, rastgeleliğe ve kararlara müdahale etmez.

use std::collections::BTreeSet;

use super::*;
use crate::power::FeudStatus;
use crate::story::strip_date;

#[test]
fn audit_defter() {
    let mut sim = Sim::new(23);
    let id = sim.people[0].id;
    let lid = sim.people[0].lineage_id;
    let name = sim.family_ledger(lid).surname;
    let other = sim.people.iter().find(|p| p.lineage_id != lid).unwrap().id;
    sim.chronicle.record_actors(9, vec![id], "Ali ile yiyecek paylaştı.");
    sim.chronicle.record(10, format!("Zzz{name} hanesi tapu devri yaptı."));
    sim.chronicle.record(11, format!("({name}) evi çöktü."));
    sim.chronicle.record_actors(12, vec![other], format!("{name}’in tapu devri."));
    sim.chronicle.record(13, format!("{name}’in pay devri."));
    sim.chronicle.record_actors(14, vec![id], "Ayşe evlendi.");
    let a = sim.family_ledger(lid);
    assert_eq!(a.title_events.iter().map(|e| e.day).collect::<Vec<_>>(), [13]);
    assert_eq!(a.building_events[0].day, 11);
    assert_eq!(a.family_events[0].day, 14);
    // Yapısal kimlik: bütün satırlarda olay kimliği var; yalnız aktörsüz
    // metin eşleşmesi düşük güvenli.
    assert!(a.title_events.iter().all(|e| e.event_id.is_some()));
    assert!(a.title_events.iter().all(|e| e.low_confidence));
    assert!(!a.family_events[0].low_confidence);
    // Servet kalemleri ayrı, toplam korunur.
    assert_eq!(a.wealth.pocket_cents + a.wealth.house_cents, a.total_wealth_cents);
    assert_eq!(a.wealth.personal_plots + a.wealth.household_plots, a.owned_plots);
}

#[test]
fn audit_kind_share_text_is_not_title_when_typed_family() {
    let mut s = Sim::new(23);
    let id = s.people[0].id;
    let lid = s.people[0].lineage_id;
    s.record_structured(
        20,
        vec![id],
        "Ali ile yiyecek paylaştı.",
        Some(crate::EventKind::Family),
        None,
        None,
        None,
        None,
    );
    s.record_structured(
        21,
        vec![id],
        "pay devri",
        Some(crate::EventKind::Family),
        None,
        None,
        None,
        None,
    );
    s.record_structured(
        22,
        vec![id],
        "tapu devri",
        Some(crate::EventKind::Title),
        None,
        None,
        None,
        None,
    );
    let led = s.family_ledger(lid);
    assert!(!led.title_events.iter().any(|e| e.day == 20));
    assert!(!led.title_events.iter().any(|e| e.day == 21));
    assert!(led.title_events.iter().any(|e| e.day == 22));
    assert!(led.family_events.iter().any(|e| e.day == 20));
}

#[test]
fn audit_kin_foreign_actor_does_not_steal_title() {
    let mut s = Sim::new(23);
    let lid = s.people[0].lineage_id;
    let name = s.family_ledger(lid).surname;
    let other = s.people.iter().find(|p| p.lineage_id != lid).unwrap().id;
    s.record_structured(
        23,
        vec![other],
        format!("{name}’in tapu devri."),
        Some(crate::EventKind::Title),
        None,
        None,
        None,
        None,
    );
    assert!(!s.family_ledger(lid).title_events.iter().any(|e| e.day == 23));
}

/// Aile defterindeki tek zaman damgalı kayıt satırı.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LedgerEvent {
    pub day: u64,
    pub year: u32,
    pub text: String,
    pub reason: Option<String>,
    /// Olay kimliği (yapısal kayıtta `Some`, eski metin kaydında `None`).
    #[serde(default)]
    pub event_id: Option<u64>,
    /// Aktör kimliği yoksa yalnız soyadı sözcüğünden eşleşti: düşük güven.
    #[serde(default)]
    pub low_confidence: bool,
}
use serde::{Deserialize, Serialize};

/// Soy kolunun servet kalemleri: cep, hane kasası ve tapu hakları ayrı satırlar (07).
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct WealthSplit {
    /// Yaşayan üyelerin ceplerindeki nakit.
    pub pocket_cents: u64,
    /// Üyelerin oturduğu hanelerin kasasındaki nakit (hane ortak, soya özel değil).
    pub house_cents: u64,
    /// Doğrudan kişi payıyla tutulan parsel sayısı.
    pub personal_plots: usize,
    /// Oturulan hane üzerinden tutulan parsel sayısı.
    pub household_plots: usize,
    /// Akraba bağıyla (ebeveyn/çocuk/defin) eklenen kimlik sayısı.
    pub kin_links: usize,
}

/// Soy kolu için birleştirilmiş Aile Defteri görünümü.
#[derive(Clone, Debug, PartialEq)]
pub struct FamilyLedger {
    pub lineage_id: u32,
    pub surname: String,
    pub living_members: usize,
    pub total_wealth_cents: u64,
    pub owned_plots: usize,
    pub reputation: f32,
    pub family_events: Vec<LedgerEvent>,
    pub building_events: Vec<LedgerEvent>,
    pub title_events: Vec<LedgerEvent>,
    pub causal_drivers: Vec<String>,
    /// Ayrıştırılmış servet (07); `total_wealth_cents` cep+hane toplamı olarak korunur.
    pub wealth: WealthSplit,
}

impl EventKind {
    pub(crate) fn infer(text: &str) -> Self {
        if let Some(beat) = crate::story::beat_of(text) {
            return Self::Story(beat);
        }
        match crate::chronicle::classify_entry(text) {
            Some(1) => Self::Title,
            Some(2) => Self::Building,
            Some(_) => Self::Family,
            None => Self::Other,
        }
    }
}

impl Sim {
    /// Verilen kişiyi soy kolu üzerinden Aile Defteri ile özetler.
    pub fn person_family_ledger(&self, person_id: u32) -> Option<FamilyLedger> {
        let i = self.index(person_id)?;
        let lineage_id = self.people[i].lineage_id;
        Some(self.family_ledger(lineage_id))
    }

    /// Belirli soy kolunun (`lineage_id`) gerçek olaylara dayalı Aile Defterini kurar.
    pub fn family_ledger(&self, lineage_id: u32) -> FamilyLedger {
        let lineage_rec = self.power.lineages.get(&lineage_id);
        let living: Vec<&Person> = self
            .people
            .iter()
            .filter(|p| p.lineage_id == lineage_id)
            .collect();

        let surname_idx = lineage_rec
            .map(|r| r.surname_index)
            .or_else(|| living.first().map(|p| p.surname))
            .unwrap_or(0);
        let surname = self.surname_text(surname_idx).to_owned();
        let reputation = lineage_rec.map_or(0.0, |r| r.score);

        // Yaşayan üyeler + bilinen ebeveynler/çocuklar + defin sicilinden soy adı eşleşenler.
        let mut member_ids: BTreeSet<u32> = BTreeSet::new();
        let mut living_ids: BTreeSet<u32> = BTreeSet::new();
        let mut home_indices: BTreeSet<usize> = BTreeSet::new();
        let mut pocket_cents: u64 = 0;
        let mut max_hunger: f32 = 0.0;
        let mut has_shack_or_outdoors = false;
        let mut has_renter = false;

        for p in &living {
            member_ids.insert(p.id);
            living_ids.insert(p.id);
            home_indices.insert(p.home);
            pocket_cents = pocket_cents.saturating_add(p.coins);
            max_hunger = max_hunger.max(p.needs.hunger);
            if let Some(pars) = p.parents {
                member_ids.insert(pars[0]);
                member_ids.insert(pars[1]);
            }
            for &cid in &p.children {
                member_ids.insert(cid);
            }
        }
        let surname_suffix = format!(" {surname}");
        let surname_shared = self
            .people
            .iter()
            .any(|p| p.lineage_id != lineage_id && p.name.ends_with(&surname_suffix));

        if !surname_shared {
            for b in &self.burials {
                if b.name.ends_with(&surname_suffix) {
                    member_ids.insert(b.person);
                }
            }
        }
        let kin_links = member_ids.difference(&living_ids).count();

        let mut home_cents: u64 = 0;
        let mut house_ids: BTreeSet<u32> = BTreeSet::new();
        for &hi in &home_indices {
            if let Some(h) = self.homes.get(hi) {
                home_cents = home_cents.saturating_add(h.coins);
                house_ids.insert(h.house_id);
                if h.is_outdoors() || h.residence_kind() == ResidenceKind::Shack {
                    has_shack_or_outdoors = true;
                } else if h.residence_kind() == ResidenceKind::Rented {
                    has_renter = true;
                }
            }
        }

        // Tapu hakları kişi payı ve hane payı olarak ayrı sayılır (07).
        // Temsilci uzaktaysa bile yerleşik pay alan/parsel sayısına girer (04).
        let mut personal_plots = 0usize;
        let mut household_plots = 0usize;
        for p in self.property.plots.values() {
            if p.archived {
                continue;
            }
            let mut personal = false;
            let mut household = false;
            for &(o, _) in &p.shares {
                match o {
                    OwnerRef::Person(id) => {
                        if living_ids.contains(&id) {
                            personal = true;
                        }
                    }
                    OwnerRef::Household(hid) => {
                        if house_ids.contains(&hid) {
                            household = true;
                        }
                    }
                    _ => {}
                }
            }
            // Ölen adaşın payı yaşayan üyeye geçmedikçe bu soya yazılmaz.
            if personal {
                personal_plots += 1;
            }
            if household && !personal {
                household_plots += 1;
            }
        }
        let owned_plots = personal_plots + household_plots;
        let total_wealth_cents = pocket_cents.saturating_add(home_cents);

        let mut family_events = Vec::new();
        let mut building_events = Vec::new();
        let mut title_events = Vec::new();

        // Yapısal kimlik önce: soy kimliği, aktör, hane/tapu kimliği. Metin
        // eşleşmesi yalnız aktörsüz eski kayıtta ve düşük güvenle sayılır (06).
        for e in self.chronicle.events() {
            let entry = &e.entry;
            // Yapısal soy kimliği başka soyu gösteriyorsa aktör/metnin ezmesine izin verme.
            if !e.lineage_ids.is_empty()
                && !e.lineage_ids.iter().any(|&lid| lid == lineage_id)
            {
                continue;
            }
            // Okuma anında güvenilir kişi kimliği: aktörlerden yaşayan soyu çöz.
            let mut lineage_hit = e.lineage_ids.iter().any(|&lid| lid == lineage_id);
            if !lineage_hit {
                for &aid in &entry.actors {
                    if let Some(i) = self.index(aid) {
                        if self.people[i].lineage_id == lineage_id {
                            lineage_hit = true;
                            break;
                        }
                    }
                }
            }
            // Yaşayan başka soydan aktör bu deftere yazılmaz (06, 08).
            let foreign_living = entry.actors.iter().any(|&id| {
                self.index(id)
                    .is_some_and(|i| self.people[i].lineage_id != lineage_id)
                    && !living_ids.contains(&id)
            });
            let living_actor = entry.actors.iter().any(|id| living_ids.contains(id));
            let kin_actor = !living_actor
                && entry.actors.iter().any(|id| {
                    member_ids.contains(id) && self.index(*id).is_none()
                });
            let actor_hit = living_actor || (!foreign_living && kin_actor);
            let plot_hit = match e.plot_id {
                Some(pid) => self.property.plots.get(&pid).is_some_and(|p| {
                    !p.archived
                        && p.shares.iter().any(|&(o, _)| match o {
                            OwnerRef::Person(id) => living_ids.contains(&id),
                            OwnerRef::Household(hid) => house_ids.contains(&hid),
                            _ => false,
                        })
                }),
                None => false,
            };
            let house_hit = match e.house_id {
                Some(hid) => house_ids.contains(&hid),
                None => false,
            };
            let text_hit = entry.actors.is_empty()
                && e.lineage_ids.is_empty()
                && surname != "Soy"
                && crate::chronicle::words(&entry.text).any(|word| word == surname);
            if !(lineage_hit || actor_hit || plot_hit || house_hit || text_hit) {
                continue;
            }
            // Yapısal tür ezilmez; yalnız eski/Other kayıtta metin kestirilir (06).
            use crate::story::Beat as SB;
            let bucket = match e.kind {
                crate::chronicle::EventKind::Title => Some(1),
                crate::chronicle::EventKind::Building => Some(2),
                crate::chronicle::EventKind::Family => Some(0),
                crate::chronicle::EventKind::Story(b) => match b {
                    SB::Purchase | SB::Mortgage | SB::Foreclosure => Some(1),
                    SB::Eviction | SB::HerdShelter => Some(2),
                    _ => Some(0),
                },
                crate::chronicle::EventKind::Other => crate::chronicle::classify_entry(&entry.text),
            };
            let Some(bucket) = bucket else {
                continue;
            };
            if bucket != 0 && !lineage_hit && !living_actor && !plot_hit && !house_hit && !text_hit {
                continue;
            }
            let item = LedgerEvent {
                day: entry.day,
                year: (entry.day / u64::from(DAYS_PER_YEAR) + 1) as u32,
                text: strip_date(&entry.text).to_owned(),
                reason: entry.reason.clone(),
                event_id: e.event_id,
                low_confidence: !lineage_hit && !actor_hit && !plot_hit && !house_hit,
            };
            match bucket {
                1 => title_events.push(item),
                2 => building_events.push(item),
                _ => family_events.push(item),
            }
        }
        family_events.sort_by_key(|e: &LedgerEvent| e.day);
        building_events.sort_by_key(|e: &LedgerEvent| e.day);
        title_events.sort_by_key(|e: &LedgerEvent| e.day);

// Gerçek olaylara dayalı nedensellik özeti (uydurma kurgu içermez).
        let mut causal_drivers = Vec::new();
        let purchases = title_events
            .iter()
            .filter(|ev| ev.text.contains("satın aldı") || ev.text.contains("tapu"))
            .count();
        let foreclosures_or_losses = title_events
            .iter()
            .filter(|ev| ev.text.contains("haciz") || ev.text.contains("tasfiye"))
            .count()
            + building_events
                .iter()
                .filter(|ev| ev.text.contains("çöktü") || ev.text.contains("tahliye"))
                .count();
        let migrations: Vec<&LedgerEvent> = family_events
            .iter()
            .filter(|ev| ev.text.contains("göç") || ev.text.contains("sürgün"))
            .collect();

        if total_wealth_cents > 0 || owned_plots > 0 {
            causal_drivers.push(format!(
                "Mevcut durum: {:.1} akçe nakit, {} özel tapulu parsel (soy itibarı {:+.2}).",
                crate::kurus_to_akce(total_wealth_cents),
                owned_plots,
                reputation
            ));
        }
        if purchases > 0 {
            causal_drivers.push(format!(
                "Edinilen mülkler: kayıtlarda {purchases} tapu/alım işlemi görünüyor."
            ));
        }
        if foreclosures_or_losses > 0 {
            let last_loss = title_events
                .iter()
                .chain(building_events.iter())
                .rev()
                .find(|ev| {
                    ev.text.contains("haciz")
                        || ev.text.contains("çöktü")
                        || ev.text.contains("tahliye")
                        || ev.text.contains("tasfiye")
                })
                .map(|ev| ev.text.as_str())
                .unwrap_or("");
            causal_drivers.push(format!(
                "Mülk/yapı kaybı ({foreclosures_or_losses} olay): {last_loss}"
            ));
        }

        for feud in self.power.feuds.values() {
            if feud.offender_lineage_id != lineage_id && feud.victim_lineage_id != lineage_id {
                continue;
            }
            let other_lid = if feud.offender_lineage_id == lineage_id {
                feud.victim_lineage_id
            } else {
                feud.offender_lineage_id
            };
            let other_name = self
                .power
                .lineages
                .get(&other_lid)
                .map(|r| self.surname_text(r.surname_index))
                .unwrap_or("komşu aile");
            let state = match feud.status {
                FeudStatus::Open => "sürüyor",
                FeudStatus::Installment { .. } => "taksitle ödeme aşamasında",
                FeudStatus::ClosedBySulh => "sulh ile kapandı",
                FeudStatus::ClosedByPardon => "beraat/af ile kapandı",
                FeudStatus::Dormant => "soğumuş/uykuda",
            };
            causal_drivers.push(format!(
                "Husumet ({other_name} ailesiyle, {}): {}. yıl başlangıçlı — durum {state}.",
                feud.severity_label,
                feud.opened_day / u64::from(DAYS_PER_YEAR) + 1
            ));
        }

        if let Some(last_mig) = migrations.last() {
            causal_drivers.push(format!(
                "Göç/ayrılık ({} kayıt): {}",
                migrations.len(),
                last_mig.text
            ));
        }

        if has_shack_or_outdoors || has_renter || max_hunger > 0.65 {
            let mut flags = Vec::new();
            if max_hunger > 0.65 {
                flags.push("yüksek açlık baskısı");
            }
            if has_shack_or_outdoors {
                flags.push("baraka/açıkta barınma");
            } else if has_renter {
                flags.push("kiracılık yükü");
            }
            causal_drivers.push(format!("Güncel kırılganlık: {}.", flags.join(", ")));
        }

        FamilyLedger {
            lineage_id,
            surname,
            living_members: living.len(),
            total_wealth_cents,
            owned_plots,
            reputation,
            family_events,
            building_events,
            title_events,
            causal_drivers,
            wealth: WealthSplit {
                pocket_cents,
                house_cents: home_cents,
                personal_plots,
                household_plots,
                kin_links,
            },
        }
    }
}
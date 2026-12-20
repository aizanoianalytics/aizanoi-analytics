//! Gerçek kişi/hane/soy verisinden sıralı listeler (grafiklerden ayrı).
//!
//! İki kip vardır:
//! - **Anlık**: bugünkü durum (kese, değerlenmiş servet, ruh hâli, yaş…).
//! - **Dönem**: simülasyonun yıllık kayıt defterinden (`kb_core::sim::records`) seçilen
//!   başlangıç–bitiş yılları arasında biriken değerler (doğan çocuk, çalışılan gün,
//!   servet artışı…). Ölenler ve kasabadan ayrılanlar da son kayıtlarıyla dönemde yer alır.
//!
//! Ruh hâli endeksi (0-100) kararlı ve belgelenmiş bir türetmedir: 11 ihtiyacın
//! ortalaması. Girdi sırası: tokluk (1 - açlık), enerji, sosyallik, sıcaklık,
//! sağlık, saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen.
use kb_core::sim::records::{self, PersonYearRow, RecordBook};
use std::collections::{BTreeMap, BTreeSet};

pub const NEED_LABELS: [&str; 11] = [
    "Tokluk", "Enerji", "Sosyallik", "Sıcaklık", "Sağlık", "Saygınlık", "Aidiyet",
    "Güvenlik", "Anlam", "Eğlence", "Hijyen",
];

pub const MOOD_DOC: &str = "Ruh hâli endeksi = 11 ihtiyacın ortalaması × 100 (tokluk = 1 - açlık; enerji, sosyallik, sıcaklık, sağlık, saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen)";

/// 11 ihtiyaç vektöründen 0-100 arası ruh hâli endeksi.
pub fn mood_index(needs: &[f32; 11]) -> f32 {
    let sum: f32 = needs.iter().map(|v| v.clamp(0., 1.)).sum();
    (sum / 11. * 100.).clamp(0., 100.)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum RankScope {
    #[default]
    People,
    Households,
    Lineages,
}

impl RankScope {
    pub const ALL: [Self; 3] = [Self::People, Self::Households, Self::Lineages];
    pub fn label(self) -> &'static str {
        match self {
            Self::People => "Kişiler",
            Self::Households => "Haneler",
            Self::Lineages => "Soylar",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum RankOrder {
    #[default]
    High,
    Low,
}

impl RankOrder {
    pub const ALL: [Self; 2] = [Self::High, Self::Low];
    pub fn label(self) -> &'static str {
        match self {
            Self::High => "Yüksek",
            Self::Low => "Düşük",
        }
    }
}

/// Sıralamanın zaman dilimi. Yıllar ekrandaki gibi 1 tabanlıdır ("1. yıl" = kuruluş yılı).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum RankPeriod {
    /// Bugünkü durum.
    #[default]
    Now,
    /// `from` yılının başından `to` yılının sonuna (ya da `None` ise şu ana) kadar.
    Range { from: u32, to: Option<u32> },
}

impl RankPeriod {
    pub fn is_range(self) -> bool {
        matches!(self, Self::Range { .. })
    }
    /// "12.–40. yıl", "12. yıl–şimdi".
    pub fn label(self) -> String {
        match self {
            Self::Now => "Anlık".to_owned(),
            Self::Range { from, to: Some(t) } if t == from => format!("{from}. yıl"),
            Self::Range { from, to: Some(t) } => format!("{from}.–{t}. yıl"),
            Self::Range { from, to: None } => format!("{from}. yıl–şimdi"),
        }
    }
}

/// Kullanıcının seçtiği sıralama sorgusu.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct RankQuery {
    pub scope: RankScope,
    pub metric: RankMetric,
    pub order: RankOrder,
    pub period: RankPeriod,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum RankMetric {
    #[default]
    Wealth,
    Mood,
    Age,
    Health,
    Size,
    Reputation,
    Children,
    Intellect,
    Livestock,
    Land,
    NetWorth,
    Skill,
    // Dönem ölçüleri (kayıt defterinden).
    WorthGain,
    CashGain,
    PeakWorth,
    Births,
    WorkDays,
    Output,
    Trades,
    Cheats,
    Gifts,
    FightWins,
    Convictions,
    Inventions,
    Apprentices,
    RepChange,
}

const PERIOD_METRICS: [RankMetric; 14] = [
    RankMetric::WorthGain,
    RankMetric::CashGain,
    RankMetric::PeakWorth,
    RankMetric::Births,
    RankMetric::WorkDays,
    RankMetric::Output,
    RankMetric::Trades,
    RankMetric::Cheats,
    RankMetric::Gifts,
    RankMetric::FightWins,
    RankMetric::Convictions,
    RankMetric::Inventions,
    RankMetric::Apprentices,
    RankMetric::RepChange,
];

impl RankMetric {
    /// Anlık kipte kapsama göre geçerli metrikler (uydurma satır yok).
    pub fn for_scope(scope: RankScope) -> &'static [RankMetric] {
        match scope {
            RankScope::People => &[
                Self::Wealth,
                Self::NetWorth,
                Self::Mood,
                Self::Age,
                Self::Health,
                Self::Reputation,
                Self::Children,
                Self::Intellect,
                Self::Skill,
            ],
            RankScope::Households => &[
                Self::Wealth,
                Self::NetWorth,
                Self::Mood,
                Self::Size,
                Self::Health,
                Self::Reputation,
                Self::Children,
                Self::Intellect,
                Self::Livestock,
                Self::Land,
            ],
            RankScope::Lineages => &[
                Self::NetWorth,
                Self::Wealth,
                Self::Size,
                Self::Reputation,
                Self::Children,
                Self::Intellect,
                Self::Skill,
            ],
        }
    }
    /// Sorgunun kipine göre (anlık/dönem) geçerli metrikler.
    pub fn for_query(scope: RankScope, period: RankPeriod) -> &'static [RankMetric] {
        if period.is_range() {
            &PERIOD_METRICS
        } else {
            Self::for_scope(scope)
        }
    }
    pub fn is_period(self) -> bool {
        PERIOD_METRICS.contains(&self)
    }
    pub fn normalize(scope: RankScope, metric: RankMetric) -> RankMetric {
        if Self::for_scope(scope).contains(&metric) {
            metric
        } else {
            Self::for_scope(scope)[0]
        }
    }
    pub fn normalize_for(scope: RankScope, period: RankPeriod, metric: RankMetric) -> RankMetric {
        let list = Self::for_query(scope, period);
        if list.contains(&metric) {
            metric
        } else {
            list[0]
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Wealth => "Kese (nakit)",
            Self::Mood => "Ruh hâli endeksi",
            Self::Age => "Yaş",
            Self::Health => "Sağlık",
            Self::Size => "Nüfus",
            Self::Reputation => "İtibar",
            Self::Children => "Çocuk sayısı",
            Self::Intellect => "Zekâ (kasaba IQ)",
            Self::Livestock => "Hayvan varlığı (büyükbaş eşdeğeri)",
            Self::Land => "Toprak (tapulu tarla, arsa, çayır)",
            Self::NetWorth => "Servet (kese + ambar + hayvan + toprak)",
            Self::Skill => "En iyi iş becerisi",
            Self::WorthGain => "Servet artışı",
            Self::CashGain => "Kese artışı",
            Self::PeakWorth => "Dönemdeki en yüksek servet",
            Self::Births => "Doğan çocuk",
            Self::WorkDays => "Çalışılan gün",
            Self::Output => "Üretim değeri (günlük iş, hasat hariç)",
            Self::Trades => "Pazar satışı",
            Self::Cheats => "Eksik tartı",
            Self::Gifts => "Verilen hediye",
            Self::FightWins => "Kazanılan kavga",
            Self::Convictions => "Mahkûmiyet",
            Self::Inventions => "İcat",
            Self::Apprentices => "Yetiştirilen çırak",
            Self::RepChange => "İtibar değişimi",
        }
    }
    pub fn short_label(self) -> &'static str {
        match self {
            Self::Wealth => "Kese",
            Self::Mood => "Moral",
            Self::Age => "Yaş",
            Self::Health => "Sağlık",
            Self::Size => "Nüfus",
            Self::Reputation => "İtibar",
            Self::Children => "Çocuk",
            Self::Intellect => "Zekâ",
            Self::Livestock => "Sürü",
            Self::Land => "Toprak",
            Self::NetWorth => "Servet",
            Self::Skill => "Beceri",
            Self::WorthGain => "Servet+",
            Self::CashGain => "Kese+",
            Self::PeakWorth => "Zirve",
            Self::Births => "Doğum",
            Self::WorkDays => "İş günü",
            Self::Output => "Üretim",
            Self::Trades => "Satış",
            Self::Cheats => "Hile",
            Self::Gifts => "Hediye",
            Self::FightWins => "Kavga",
            Self::Convictions => "Ceza",
            Self::Inventions => "İcat",
            Self::Apprentices => "Çırak",
            Self::RepChange => "İtibar değ.",
        }
    }
    pub fn format(self, value: f32) -> String {
        match self {
            Self::Wealth | Self::NetWorth | Self::PeakWorth | Self::Output => format!("{value:.1} akçe"),
            Self::WorthGain | Self::CashGain => format!("{value:+.1} akçe"),
            Self::Mood | Self::Health => format!("{value:.0}/100"),
            Self::Age => format!("{value:.0} yaş"),
            Self::Size => format!("{value:.0} kişi"),
            Self::Reputation | Self::RepChange => format!("{value:+.0}"),
            Self::Children | Self::Births => format!("{value:.0} çocuk"),
            Self::Intellect => format!("IQ {value:.0}"),
            Self::Livestock => format!("{value:.1} BB"),
            Self::Land => format!("{value:.0} karo"),
            Self::Skill => format!("%{value:.0}"),
            Self::WorkDays => format!("{value:.0} gün"),
            Self::Trades | Self::Cheats => format!("{value:.0} satış"),
            Self::Gifts => format!("{value:.0} hediye"),
            Self::FightWins => format!("{value:.0} kavga"),
            Self::Convictions => format!("{value:.0} ceza"),
            Self::Inventions => format!("{value:.0} icat"),
            Self::Apprentices => format!("{value:.0} çırak"),
        }
    }
    pub fn value_header(self) -> &'static str {
        match self {
            Self::Wealth => "kese (akçe)",
            Self::Mood => "ruh hâli (0-100)",
            Self::Age => "yaş",
            Self::Health => "sağlık (0-100)",
            Self::Size => "nüfus",
            Self::Reputation => "itibar (-100..100)",
            Self::Children => "çocuk",
            Self::Intellect => "kasaba IQ (ort. 100)",
            Self::Livestock => "büyükbaş eşdeğeri (sığır 1, koyun/keçi 0,15, tavuk 0,01)",
            Self::Land => "tapulu alan (karo; paylı mülk payı kadar)",
            Self::NetWorth => "kese + hanenin ambar×fiyat, hayvan ve parsel değerinden kişi payı (akçe)",
            Self::Skill => "en iyi klasik iş becerisi (%)",
            Self::WorthGain => "değerlenmiş servetteki değişim (akçe)",
            Self::CashGain => "kesedeki değişim (akçe)",
            Self::PeakWorth => "dönemin yıl başlarındaki en yüksek servet (akçe)",
            Self::Births => "dönemde doğan çocuk",
            Self::WorkDays => "klasik işlerde çalışılan gün",
            Self::Output => "günlük işte üretilen malın piyasa değeri (akçe)",
            Self::Trades => "pazarda yapılan satış",
            Self::Cheats => "eksik tartılan satış",
            Self::Gifts => "verilen hediye",
            Self::FightWins => "kazanılan kavga",
            Self::Convictions => "meclis cezası",
            Self::Inventions => "bulunan teknik",
            Self::Apprentices => "mezun edilen çırak",
            Self::RepChange => "itibar puanı değişimi",
        }
    }
}

/// Sıralama için tek kişinin gerçek simülasyon kaydı.
#[derive(Clone, Debug, Default)]
pub struct PersonRecord {
    pub id: u32,
    pub name: String,
    pub household: u32,
    pub household_name: String,
    pub age_years: f32,
    pub wealth: f32,
    /// Ruh hâli/sağlık için 11 ihtiyaç (bkz. `NEED_LABELS`); yoksa ilgili metrik dışarıda kalır.
    pub needs: Option<[f32; 11]>,
    /// Kasabadaki itibar (-100..100); bilinmiyorsa `None`.
    pub reputation: Option<f32>,
    /// Doğurduğu/babası olduğu çocuk sayısı.
    pub children: u32,
    /// Kasaba içi zekâ puanı (ortalama 100); bilinmiyorsa `None`.
    pub iq: Option<f32>,
    /// Hanenin hayvan ve toprak varlığı (hane malıdır; üyelerde aynıdır).
    pub holdings: Option<kb_core::HouseholdHoldings>,
    /// Değerlenmiş servet (akçe; kese + hane varlığından kişi payı).
    pub net_worth: Option<f32>,
    /// En iyi klasik iş becerisi (0-100).
    pub skill: Option<f32>,
    /// Soy kimliği (0 = bilinmiyor) ve soy adı ("Akın").
    pub lineage: u32,
    pub lineage_name: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct RankEntry {
    pub rank: usize,
    /// Tıklanınca incelenecek kişi (hanede/soyda: temsilci).
    pub person_id: u32,
    pub name: String,
    pub value: f32,
    pub note: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct RankedList {
    pub scope: RankScope,
    pub metric: RankMetric,
    pub order: RankOrder,
    pub period: RankPeriod,
    /// Kayıt defterinin kapsadığı yıllar (1 tabanlı, ilk–son); dönem seçicisinin sınırları.
    pub span: Option<(u32, u32)>,
    pub rows: Vec<RankEntry>,
}

impl RankedList {
    pub fn query(&self) -> RankQuery {
        RankQuery { scope: self.scope, metric: self.metric, order: self.order, period: self.period }
    }
}

/// Hanenin temsilcisi: en yaşlı üye; eşitlikte en küçük kimlik (kararlı).
fn representative<'a>(members: &[&'a PersonRecord]) -> &'a PersonRecord {
    members
        .iter()
        .copied()
        .max_by(|a, b| {
            a.age_years
                .total_cmp(&b.age_years)
                .then_with(|| b.id.cmp(&a.id))
        })
        .expect("hane üyesi en az bir kişi")
}

fn finish(rows: &mut [RankEntry], order: RankOrder) {
    rows.sort_by(|a, b| {
        let by_value = match order {
            RankOrder::High => b.value.total_cmp(&a.value),
            RankOrder::Low => a.value.total_cmp(&b.value),
        };
        by_value
            .then_with(|| a.name.cmp(&b.name))
            .then_with(|| a.person_id.cmp(&b.person_id))
    });
    for (i, row) in rows.iter_mut().enumerate() {
        row.rank = i + 1;
    }
}

fn lineage_key(p: &PersonRecord) -> (u32, String) {
    if p.lineage != 0 {
        (p.lineage, p.lineage_name.clone())
    } else {
        (0, p.lineage_name.clone())
    }
}

/// Kişi, hane ya da soy sıralaması üretir (anlık kip). Değeri ölçülemeyen kayıtlar
/// atlanır; eşit değerlerde sıra ada ve kimliğe göre kararlıdır.
pub fn build_rankings(
    records: &[PersonRecord],
    scope: RankScope,
    metric: RankMetric,
    order: RankOrder,
) -> RankedList {
    let metric = RankMetric::normalize(scope, metric);
    let mut rows: Vec<RankEntry> = Vec::new();
    match scope {
        RankScope::People => {
            for p in records {
                let Some(value) = person_value(p, metric) else {
                    continue;
                };
                rows.push(RankEntry {
                    rank: 0,
                    person_id: p.id,
                    name: p.name.clone(),
                    value,
                    note: if p.household_name.is_empty() {
                        String::new()
                    } else {
                        p.household_name.clone()
                    },
                });
            }
        }
        RankScope::Households => {
            let mut groups: BTreeMap<u32, Vec<&PersonRecord>> = BTreeMap::new();
            for p in records {
                groups.entry(p.household).or_default().push(p);
            }
            for (hid, members) in groups {
                let Some(value) = household_value(&members, metric) else {
                    continue;
                };
                let rep = representative(&members);
                let name = if rep.household_name.is_empty() {
                    format!("Hane {}", hid + 1)
                } else {
                    rep.household_name.clone()
                };
                let detail = match (metric, members.iter().find_map(|m| m.holdings)) {
                    (RankMetric::Livestock, Some(h)) => format!(
                        "{} büyükbaş, {} küçükbaş, {} kümes · ",
                        h.cattle, h.small, h.poultry
                    ),
                    (RankMetric::Land, Some(h)) => format!(
                        "{} tarla, {} arsa, {} çayır · ",
                        share_text(h.fields),
                        share_text(h.house_plots),
                        h.meadows
                    ),
                    _ => String::new(),
                };
                rows.push(RankEntry {
                    rank: 0,
                    person_id: rep.id,
                    name,
                    value,
                    // Sürü/toprak dökümü önde: dar satırda kesilen kısım temsilci adı olsun.
                    note: format!("{detail}{} kişi · temsilci {}", members.len(), rep.name),
                });
            }
        }
        RankScope::Lineages => {
            let mut groups: BTreeMap<(u32, String), Vec<&PersonRecord>> = BTreeMap::new();
            for p in records {
                groups.entry(lineage_key(p)).or_default().push(p);
            }
            let labels = lineage_labels(groups.keys().cloned());
            for (key, members) in groups {
                let Some(value) = lineage_value(&members, metric) else {
                    continue;
                };
                let rep = representative(&members);
                let homes: BTreeSet<u32> = members.iter().map(|m| m.household).collect();
                rows.push(RankEntry {
                    rank: 0,
                    person_id: rep.id,
                    name: labels.get(&key).cloned().unwrap_or_default(),
                    value,
                    note: format!("{} kişi, {} hane · büyük {}", members.len(), homes.len(), rep.name),
                });
            }
        }
    }
    finish(&mut rows, order);
    RankedList {
        scope,
        metric,
        order,
        period: RankPeriod::Now,
        span: None,
        rows,
    }
}

/// Paylı mülk sayısı: tamsa tam sayı, değilse tek ondalık (virgüllü).
fn share_text(v: f32) -> String {
    if (v - v.round()).abs() < 0.05 {
        format!("{:.0}", v.round())
    } else {
        format!("{v:.1}").replace('.', ",")
    }
}

fn person_value(p: &PersonRecord, metric: RankMetric) -> Option<f32> {
    let v = match metric {
        RankMetric::Wealth => p.wealth,
        RankMetric::NetWorth => p.net_worth?,
        RankMetric::Skill => p.skill?,
        RankMetric::Age => p.age_years,
        RankMetric::Mood => mood_index(&p.needs?),
        RankMetric::Health => p.needs?[4].clamp(0., 1.) * 100.,
        RankMetric::Reputation => p.reputation?,
        RankMetric::Children => p.children as f32,
        RankMetric::Intellect => p.iq?,
        _ => return None,
    };
    v.is_finite().then_some(v)
}

fn mean(vals: impl Iterator<Item = f32>) -> Option<f32> {
    let v: Vec<f32> = vals.collect();
    (!v.is_empty()).then(|| v.iter().sum::<f32>() / v.len() as f32)
}

fn household_value(members: &[&PersonRecord], metric: RankMetric) -> Option<f32> {
    if members.is_empty() {
        return None;
    }
    let value = match metric {
        RankMetric::Size => members.len() as f32,
        RankMetric::Wealth => members.iter().map(|m| m.wealth).sum(),
        RankMetric::NetWorth => {
            let v: Vec<f32> = members.iter().filter_map(|m| m.net_worth).collect();
            if v.is_empty() {
                return None;
            }
            v.iter().sum()
        }
        RankMetric::Mood => mean(members.iter().filter_map(|m| m.needs.as_ref().map(mood_index)))?,
        RankMetric::Health => mean(members.iter().filter_map(|m| m.needs.as_ref().map(|n| n[4].clamp(0., 1.) * 100.)))?,
        RankMetric::Reputation => mean(members.iter().filter_map(|m| m.reputation))?,
        // Hanede çocuk: üyelerin en kalabalık soyu (eşler aynı çocukları sayar).
        RankMetric::Children => members.iter().map(|m| m.children).max().unwrap_or(0) as f32,
        RankMetric::Intellect => mean(members.iter().filter_map(|m| m.iq))?,
        RankMetric::Livestock => members.iter().find_map(|m| m.holdings)?.livestock_units(),
        RankMetric::Land => members.iter().find_map(|m| m.holdings)?.land_area,
        _ => return None,
    };
    value.is_finite().then_some(value)
}

fn lineage_value(members: &[&PersonRecord], metric: RankMetric) -> Option<f32> {
    if members.is_empty() {
        return None;
    }
    let value = match metric {
        RankMetric::Size => members.len() as f32,
        RankMetric::Wealth => members.iter().map(|m| m.wealth).sum(),
        RankMetric::NetWorth => {
            let v: Vec<f32> = members.iter().filter_map(|m| m.net_worth).collect();
            if v.is_empty() {
                return None;
            }
            v.iter().sum()
        }
        RankMetric::Reputation => mean(members.iter().filter_map(|m| m.reputation))?,
        // Soyda çocuk: yaşayan üyelerin çocuk toplamı yarıya bölünür (her çocuk iki ebeveynde sayılır,
        // eş başka soydansa yarım sayılır; kaba ama tutarlı).
        RankMetric::Children => members.iter().map(|m| m.children as f32).sum::<f32>() / 2.0,
        RankMetric::Intellect => mean(members.iter().filter_map(|m| m.iq))?,
        RankMetric::Skill => members.iter().filter_map(|m| m.skill).fold(None, |a: Option<f32>, v| Some(a.map_or(v, |a| a.max(v))))?,
        _ => return None,
    };
    value.is_finite().then_some(value)
}

/// Aynı soyadının birden çok kolu varsa kolları sıralı adlandırır: "Ergin soyu", "Ergin soyu (2. kol)".
fn lineage_labels(keys: impl Iterator<Item = (u32, String)>) -> BTreeMap<(u32, String), String> {
    let mut by_surname: BTreeMap<String, BTreeSet<u32>> = BTreeMap::new();
    for (l, s) in keys {
        by_surname.entry(s).or_default().insert(l);
    }
    let mut out = BTreeMap::new();
    for (s, ls) in by_surname {
        for (i, l) in ls.into_iter().enumerate() {
            let label = if i == 0 { format!("{s} soyu") } else { format!("{s} soyu ({}. kol)", i + 1) };
            out.insert((l, s.clone()), label);
        }
    }
    out
}

/// Kayıt defterindeki yıl dizinleri (0 = kuruluş) → ekrandaki 1 tabanlı yıl aralığı.
pub fn record_span(book: &RecordBook, current_year: u32) -> Option<(u32, u32)> {
    let first = book.years.first()?.year + 1;
    Some((first, current_year.max(first)))
}

/// Dönem sıralaması için kişi başı hesap.
struct PeriodPerson<'a> {
    id: u32,
    base: Option<&'a PersonYearRow>,
    end: &'a PersonYearRow,
    peak: u64,
    alive: bool,
}

/// Kuruş → akçe (1 akçe = 10 kuruş).
fn akce(kurus: f64) -> f32 {
    (kurus / kb_core::KURUS_PER_AKCE as f64) as f32
}

fn period_value(p: &PeriodPerson, metric: RankMetric) -> Option<f32> {
    let zero = [0u32; records::RECORD_COUNTERS];
    let bc = p.base.map_or(&zero, |b| &b.counters);
    let d = |k: usize| p.end.counters[k].saturating_sub(bc[k]) as f32;
    Some(match metric {
        RankMetric::WorthGain => akce(p.end.worth as f64 - p.base.map_or(0.0, |b| b.worth as f64)),
        RankMetric::CashGain => akce(p.end.cash as f64 - p.base.map_or(0.0, |b| b.cash as f64)),
        RankMetric::PeakWorth => akce(p.peak as f64),
        RankMetric::Births => d(records::COUNTER_CHILDREN),
        RankMetric::WorkDays => d(records::COUNTER_WORK_DAYS),
        // Sayaç akçe cinsinden (kuruş/10) tutulur.
        RankMetric::Output => d(records::COUNTER_OUTPUT),
        RankMetric::Trades => d(records::COUNTER_TRADES),
        RankMetric::Cheats => d(records::COUNTER_CHEATS),
        RankMetric::Gifts => d(records::COUNTER_GIFTS),
        RankMetric::FightWins => d(records::COUNTER_FIGHT_WINS),
        RankMetric::Convictions => d(records::COUNTER_CONVICTIONS),
        RankMetric::Inventions => d(records::COUNTER_INVENTIONS),
        RankMetric::Apprentices => d(records::COUNTER_APPRENTICES),
        RankMetric::RepChange => f32::from(p.end.reputation) - p.base.map_or(0.0, |b| f32::from(b.reputation)),
        _ => return None,
    })
}

/// Dönem sıralaması. `live`: şu anki satırlar (`Sim::record_live_rows`), `current_year`: ekrandaki
/// yıl (1 tabanlı). Kişi dönem içinde en az bir kez kayıtta görünmüşse sıralamaya girer.
#[allow(clippy::too_many_arguments)]
pub fn build_period_rankings(
    book: &RecordBook,
    live: &[PersonYearRow],
    current_year: u32,
    scope: RankScope,
    metric: RankMetric,
    order: RankOrder,
    from: u32,
    to: Option<u32>,
) -> RankedList {
    let metric = RankMetric::normalize_for(scope, RankPeriod::Range { from, to }, metric);
    let span = record_span(book, current_year);
    let from = from.max(1);
    let to = to.filter(|&t| t < current_year);
    // Kayıt dizinleri: `y` = (y+1). yılın başı. [from, to] → taban from-1, uç to.
    let base_idx = from - 1;
    let end_idx = to.unwrap_or(u32::MAX);
    let live_map: BTreeMap<u32, &PersonYearRow> = live.iter().map(|r| (r.id, r)).collect();
    let mut people: BTreeMap<u32, PeriodPerson> = BTreeMap::new();
    for y in &book.years {
        if y.year < base_idx || y.year > end_idx {
            continue;
        }
        for r in &y.rows {
            let e = people.entry(r.id).or_insert(PeriodPerson { id: r.id, base: None, end: r, peak: 0, alive: false });
            e.base = e.base.or(Some(r));
            e.end = r;
            e.peak = e.peak.max(r.worth);
        }
    }
    if to.is_none() {
        for r in live {
            let e = people.entry(r.id).or_insert(PeriodPerson { id: r.id, base: None, end: r, peak: 0, alive: true });
            e.end = r;
            e.alive = true;
            e.peak = e.peak.max(r.worth);
        }
    } else {
        for e in people.values_mut() {
            e.alive = live_map.contains_key(&e.id);
        }
    }
    // Dönem başından sonra doğan/gelen kişide taban, dönemdeki ilk kaydıdır (ilk yarım yıl
    // sayılmaz); hiç kaydı olmayan yeni doğan için taban sıfırdır.
    let name_of = |id: u32| book.names.get(&id).map_or_else(|| format!("Kişi {id}"), |n| n.name.clone());
    let mut rows = Vec::new();
    match scope {
        RankScope::People => {
            for p in people.values() {
                let Some(value) = period_value(p, metric).filter(|v| v.is_finite()) else { continue };
                let house = book.houses.get(&p.end.house).cloned().unwrap_or_default();
                let mut note = house;
                if !p.alive {
                    note = if note.is_empty() { "artık kasabada değil".to_owned() } else { format!("{note} · artık kasabada değil") };
                }
                rows.push(RankEntry { rank: 0, person_id: p.id, name: name_of(p.id), value, note });
            }
        }
        RankScope::Households | RankScope::Lineages => {
            let mut groups: BTreeMap<(u32, String), Vec<&PeriodPerson>> = BTreeMap::new();
            for p in people.values() {
                let key = if scope == RankScope::Households {
                    if p.end.house == 0 {
                        continue;
                    }
                    (p.end.house, book.houses.get(&p.end.house).cloned().unwrap_or_else(|| format!("Hane {}", p.end.house)))
                } else {
                    let n = book.names.get(&p.id);
                    let surname = n.map_or_else(String::new, |n| n.surname.clone());
                    (n.map_or(0, |n| n.lineage), surname)
                };
                groups.entry(key).or_default().push(p);
            }
            let labels = lineage_labels(groups.keys().cloned());
            // Hane ve soyda doğum: o dönemde gerçekten doğan bebekler (ebeveyn sayaçlarını
            // toplamak çocuğu iki kez ya da yarım sayardı).
            let mut births: BTreeMap<(u32, String), (f32, u32)> = BTreeMap::new();
            if metric == RankMetric::Births {
                let last = to.unwrap_or(current_year);
                for (&id, n) in &book.names {
                    if !n.born.is_some_and(|b| (from..=last).contains(&b)) {
                        continue;
                    }
                    let key = if scope == RankScope::Households {
                        (n.first_house, book.houses.get(&n.first_house).cloned().unwrap_or_default())
                    } else {
                        (n.lineage, n.surname.clone())
                    };
                    let e = births.entry(key).or_insert((0.0, id));
                    e.0 += 1.0;
                }
            }
            for (key, members) in groups {
                let label = if scope == RankScope::Lineages {
                    labels.get(&key).cloned().unwrap_or_default()
                } else {
                    key.1.clone()
                };
                let value = if metric == RankMetric::Births {
                    Some(births.get(&key).map_or(0.0, |b| b.0))
                } else if metric == RankMetric::RepChange {
                    mean(members.iter().filter_map(|p| period_value(p, metric)))
                } else {
                    Some(members.iter().filter_map(|p| period_value(p, metric)).sum())
                };
                let Some(value) = value.filter(|v| v.is_finite()) else { continue };
                let rep = members
                    .iter()
                    .filter(|p| p.alive)
                    .min_by_key(|p| p.id)
                    .or_else(|| members.iter().min_by_key(|p| p.id))
                    .expect("grup boş değil");
                let living = members.iter().filter(|p| p.alive).count();
                rows.push(RankEntry {
                    rank: 0,
                    person_id: rep.id,
                    name: label,
                    value,
                    note: format!("dönemde {} kişi, {} yaşıyor · {}", members.len(), living, name_of(rep.id)),
                });
            }
        }
    }
    finish(&mut rows, order);
    RankedList { scope, metric, order, period: RankPeriod::Range { from, to }, span, rows }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(id: u32, name: &str, household: u32, age: f32, wealth: f32, needs: Option<[f32; 11]>) -> PersonRecord {
        PersonRecord {
            reputation: None,
            children: 0,
            iq: None,
            holdings: None,
            net_worth: None,
            skill: None,
            lineage: 0,
            lineage_name: String::new(),
            id,
            name: name.to_owned(),
            household,
            household_name: format!("{} hanesi", name.split(' ').last().unwrap_or(name)),
            age_years: age,
            wealth,
            needs,
        }
    }

    #[test]
    fn mood_index_known_inputs() {
        assert_eq!(mood_index(&[0.; 11]), 0.);
        assert!((mood_index(&[1.; 11]) - 100.).abs() < 1e-4);
        let mut n = [0.5; 11];
        n[4] = 1.0; // sağlık
        assert!((mood_index(&n) - (6.0 / 11. * 100.)).abs() < 1e-3);
        // Aralık dışı girdiler kırpılır.
        let mut hi = [2.; 11];
        hi[0] = -1.;
        assert!((0. ..=100.).contains(&mood_index(&hi)));
        assert_eq!(NEED_LABELS.len(), 11);
        assert!(NEED_LABELS[0] == "Tokluk" && NEED_LABELS[10] == "Hijyen");
        assert!(MOOD_DOC.contains("11 ihtiyacın ortalaması"));
    }

    #[test]
    fn zeka_siralamasi_kisi_ve_hane_ortalamasi() {
        let mut a = rec(1, "Ali Kaya", 0, 30., 10., None);
        a.iq = Some(130.);
        let mut b = rec(2, "Ayşe Kaya", 0, 28., 10., None);
        b.iq = Some(110.);
        let mut c = rec(3, "Can Er", 1, 40., 10., None);
        c.iq = Some(115.);
        let d = rec(4, "Bilinmez", 2, 40., 10., None);
        let records = vec![a, b, c, d];
        let people = build_rankings(&records, RankScope::People, RankMetric::Intellect, RankOrder::High);
        assert_eq!(people.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![1, 3, 2]);
        assert_eq!(RankMetric::Intellect.format(people.rows[0].value), "IQ 130");
        let homes = build_rankings(&records, RankScope::Households, RankMetric::Intellect, RankOrder::High);
        assert_eq!(homes.rows.len(), 2, "zekâsı bilinmeyen hane sıralamaya girmez");
        assert!((homes.rows[0].value - 120.).abs() < 1e-3);
    }

    #[test]
    fn people_ranked_by_wealth_high_and_low_with_stable_ties() {
        let records = vec![
            rec(3, "Can", 0, 30., 100., None),
            rec(1, "Ali", 1, 20., 100., None),
            rec(2, "Bora", 2, 40., 50., None),
        ];
        let high = build_rankings(&records, RankScope::People, RankMetric::Wealth, RankOrder::High);
        assert_eq!(high.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![1, 3, 2]);
        assert_eq!(high.rows[0].rank, 1);
        let low = build_rankings(&records, RankScope::People, RankMetric::Wealth, RankOrder::Low);
        assert_eq!(low.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![2, 1, 3]);
    }

    #[test]
    fn mood_and_health_metrics_use_same_inputs_not_fake_rows() {
        let mut good = [0.8; 11];
        good[4] = 0.9;
        let mut poor = [0.2; 11];
        poor[4] = 0.3;
        let records = vec![
            rec(1, "Ali", 0, 20., 10., None),
            rec(2, "Ayşe", 0, 30., 20., Some(good)),
            rec(3, "Can", 1, 40., 30., Some(poor)),
        ];
        let mood = build_rankings(&records, RankScope::People, RankMetric::Mood, RankOrder::High);
        assert_eq!(mood.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![2, 3]);
        assert!((mood.rows[0].value - mood_index(&good)).abs() < 1e-4);
        let health = build_rankings(&records, RankScope::People, RankMetric::Health, RankOrder::High);
        assert_eq!(health.rows[0].person_id, 2);
        assert!((health.rows[0].value - 90.).abs() < 1e-3);
        let age = build_rankings(&records, RankScope::People, RankMetric::Age, RankOrder::High);
        assert_eq!(age.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![3, 2, 1]);
    }

    #[test]
    fn households_aggregate_true_members_and_pick_oldest_representative() {
        let mut a = [0.6; 11];
        a[4] = 0.8;
        let mut b = [0.4; 11];
        b[4] = 0.6;
        let mut records = vec![
            rec(1, "Ali", 0, 45., 100., Some(a)),
            rec(2, "Ayşe", 0, 38., 60., Some(b)),
            rec(3, "Can", 1, 20., 40., Some(b)),
            rec(4, "Duru", 1, 22., 40., Some(a)),
        ];
        // Aynı hanenin üyeleri aynı kararlı hane adını taşır.
        records[0].household_name = "Demir hanesi".to_owned();
        records[1].household_name = "Demir hanesi".to_owned();
        let wealth = build_rankings(&records, RankScope::Households, RankMetric::Wealth, RankOrder::High);
        assert_eq!(wealth.rows.len(), 2);
        assert_eq!(wealth.rows[0].person_id, 1, "hane 0 temsilcisi en yaşlı Ali");
        assert_eq!(wealth.rows[0].name, "Demir hanesi", "hane adı en yaşlı temsilci Ali ile birlikte kullanılmalı");
        assert!((wealth.rows[0].value - 160.).abs() < 1e-3);
        assert!((wealth.rows[1].value - 80.).abs() < 1e-3);
        assert_eq!(wealth.rows[1].person_id, 4, "hane 1 temsilcisi en yaşlı Duru");
        assert!(wealth.rows[1].note.contains("2 kişi"));
        let size = build_rankings(&records, RankScope::Households, RankMetric::Size, RankOrder::High);
        assert_eq!(size.rows.len(), 2);
        assert_eq!(size.rows[0].value, 2.);
        // Eşit büyüklükte ada göre kararlı.
        assert_eq!(size.rows[0].name, "Demir hanesi");
        assert_eq!(size.rows[0].person_id, 1, "hane adı en yaşlı temsilci Ali ile birlikte kullanılmalı");
        let mood = build_rankings(&records, RankScope::Households, RankMetric::Mood, RankOrder::High);
        let expected0 = (mood_index(&a) + mood_index(&b)) / 2.;
        assert!((mood.rows.iter().find(|r| r.name == "Demir hanesi").unwrap().value - expected0).abs() < 1e-3);
    }

    #[test]
    fn out_of_scope_metric_normalizes_and_missing_data_skipped() {
        let records = vec![rec(1, "Ali", 0, 20., 10., None)];
        let r = build_rankings(&records, RankScope::People, RankMetric::Size, RankOrder::High);
        assert_eq!(r.metric, RankMetric::Wealth);
        assert_eq!(r.rows.len(), 1);
        let r = build_rankings(&records, RankScope::Households, RankMetric::Age, RankOrder::High);
        assert_eq!(r.metric, RankMetric::Wealth);
        let r = build_rankings(&records, RankScope::People, RankMetric::Mood, RankOrder::High);
        assert!(r.rows.is_empty(), "ihtiyaç verisi olmayan kişi uydurma satır olmamalı");
        let nan = vec![rec(1, "Ali", 0, 20., f32::NAN, None)];
        let r = build_rankings(&nan, RankScope::People, RankMetric::Wealth, RankOrder::High);
        assert!(r.rows.is_empty());
        assert!(RankMetric::for_scope(RankScope::People).contains(&RankMetric::Age));
        assert!(RankMetric::for_scope(RankScope::Households).contains(&RankMetric::Size));
        assert!(!RankMetric::for_scope(RankScope::Households).contains(&RankMetric::Age));
    }

    #[test]
    fn hayvan_ve_toprak_hane_siralamasi() {
        let mut a = rec(1, "Ali Kaya", 0, 50., 10., None);
        let mut b = rec(2, "Ayşe Kaya", 0, 45., 10., None);
        let mut c = rec(3, "Can Er", 1, 40., 10., None);
        let d = rec(4, "Bilinmez", 2, 40., 10., None);
        let rich = kb_core::HouseholdHoldings { cattle: 2, small: 10, poultry: 20, fields: 1.5, house_plots: 1.0, meadows: 1, land_area: 40.0 };
        let poor = kb_core::HouseholdHoldings { cattle: 0, small: 30, poultry: 0, fields: 1.0, house_plots: 0.0, meadows: 0, land_area: 60.0 };
        a.holdings = Some(rich);
        b.holdings = Some(rich);
        c.holdings = Some(poor);
        let records = vec![a, b, c, d];
        let lv = build_rankings(&records, RankScope::Households, RankMetric::Livestock, RankOrder::High);
        assert_eq!(lv.rows.len(), 2, "varlığı bilinmeyen hane girmez");
        // 30 küçükbaş (4,5 BB) > 2 sığır + 10 küçükbaş + 20 tavuk (3,7 BB).
        assert_eq!(lv.rows[0].person_id, 3);
        assert!((lv.rows[1].value - 3.7).abs() < 1e-3, "2 + 1,5 + 0,2");
        assert!(lv.rows[1].note.contains("2 büyükbaş, 10 küçükbaş, 20 kümes"));
        assert_eq!(RankMetric::Livestock.format(lv.rows[1].value), "3.7 BB");
        let land = build_rankings(&records, RankScope::Households, RankMetric::Land, RankOrder::High);
        assert_eq!(land.rows[0].person_id, 3);
        assert!(land.rows[1].note.contains("1,5 tarla, 1 arsa, 1 çayır"));
        let people = build_rankings(&records, RankScope::People, RankMetric::Land, RankOrder::High);
        assert_eq!(people.metric, RankMetric::Wealth, "kişi kapsamında toprak yok, servete döner");
    }

    fn row(id: u32, house: u32, worth: u64, children: u32, work: u32) -> PersonYearRow {
        let mut counters = [0; records::RECORD_COUNTERS];
        counters[records::COUNTER_CHILDREN] = children;
        counters[records::COUNTER_WORK_DAYS] = work;
        PersonYearRow { id, house, cash: worth / 2, worth, reputation: 0, skill: 50, counters }
    }

    fn book() -> RecordBook {
        let mut b = RecordBook::default();
        for (id, name, lin, sur) in [(1, "Ali Kaya", 7, "Kaya"), (2, "Ayşe Kaya", 7, "Kaya"), (3, "Can Er", 9, "Er")] {
            b.names.insert(id, records::RecordName { name: name.to_owned(), lineage: lin, surname: sur.to_owned(), born: None, first_house: 0 });
        }
        // Kaya hanesinde 2. ve 3. yılda doğan iki bebek (ebeveyn sayaçlarıyla tutarlı).
        for (id, born) in [(4, 2), (5, 3)] {
            b.names.insert(id, records::RecordName { name: format!("Bebek {id} Kaya"), lineage: 7, surname: "Kaya".to_owned(), born: Some(born), first_house: 10 });
        }
        b.houses.insert(10, "Kaya hanesi".to_owned());
        b.houses.insert(20, "Er hanesi".to_owned());
        // Yıl başları 0 (1. yıl), 1 (2. yıl), 2 (3. yıl). Can 2. yıl içinde ölür.
        b.years.push(records::RecordYear { year: 0, rows: vec![row(1, 10, 1000, 1, 0), row(2, 10, 800, 1, 0), row(3, 20, 500, 0, 0)] });
        b.years.push(records::RecordYear { year: 1, rows: vec![row(1, 10, 1500, 2, 40), row(2, 10, 900, 2, 30), row(3, 20, 3000, 0, 50)] });
        b.years.push(records::RecordYear { year: 2, rows: vec![row(1, 10, 1400, 3, 90), row(2, 10, 950, 3, 70)] });
        b
    }

    #[test]
    fn donem_siralamasi_secilen_yillari_ve_olenleri_kapsar() {
        let b = book();
        let live = vec![row(1, 10, 2000, 3, 100), row(2, 10, 1000, 3, 80)];
        // Yalnız 1. yıl: taban yıl 0, uç yıl 1.
        let y1 = build_period_rankings(&b, &live, 3, RankScope::People, RankMetric::WorkDays, RankOrder::High, 1, Some(1));
        assert_eq!(y1.rows.iter().map(|r| (r.person_id, r.value)).collect::<Vec<_>>(), vec![(3, 50.), (1, 40.), (2, 30.)]);
        assert!(y1.rows[0].note.contains("artık kasabada değil"), "ölen kişi dönemde kalır ve işaretlenir");
        // 2. yıldan şimdiye: Can'ın 2. yıl başından sonra kaydı yok → 0.
        let now = build_period_rankings(&b, &live, 3, RankScope::People, RankMetric::WorkDays, RankOrder::High, 2, None);
        assert_eq!(now.rows[0].person_id, 1);
        assert_eq!(now.rows[0].value, 60.);
        assert_eq!(now.period, RankPeriod::Range { from: 2, to: None });
        assert_eq!(now.span, Some((1, 3)));
        // Servet artışı akçe cinsinden (kuruş / 10).
        let g = build_period_rankings(&b, &live, 3, RankScope::People, RankMetric::WorthGain, RankOrder::High, 1, None);
        assert_eq!(g.rows.iter().map(|r| r.person_id).collect::<Vec<_>>(), vec![3, 1, 2]);
        assert!((g.rows[1].value - 100.).abs() < 1e-3);
        assert_eq!(RankMetric::WorthGain.format(g.rows[1].value), "+100.0 akçe");
        let peak = build_period_rankings(&b, &live, 3, RankScope::People, RankMetric::PeakWorth, RankOrder::High, 1, Some(2));
        assert_eq!(peak.rows[0].person_id, 3, "Can'ın zirvesi 2. yıl başında 300 akçe");
    }

    #[test]
    fn donem_hane_ve_soy_toplami_cocugu_iki_kez_saymaz() {
        let b = book();
        let live = vec![row(1, 10, 2000, 3, 100), row(2, 10, 1000, 3, 80)];
        let homes = build_period_rankings(&b, &live, 3, RankScope::Households, RankMetric::Births, RankOrder::High, 1, None);
        assert_eq!(homes.rows[0].name, "Kaya hanesi");
        assert_eq!(homes.rows[0].value, 2., "anne ve baba aynı 2 çocuğu iki kez saymaz");
        let lin_b = build_period_rankings(&b, &live, 3, RankScope::Lineages, RankMetric::Births, RankOrder::High, 3, None);
        assert_eq!(lin_b.rows[0].value, 1., "yalnız 3. yılda doğan bebek");
        let lin = build_period_rankings(&b, &live, 3, RankScope::Lineages, RankMetric::WorkDays, RankOrder::High, 1, None);
        assert_eq!(lin.rows[0].name, "Kaya soyu");
        assert_eq!(lin.rows[0].value, 180.);
        assert!(lin.rows[0].note.contains("2 yaşıyor"));
        // Anlık metrik dönem kipinde dönem listesinin ilkine döner.
        let n = build_period_rankings(&b, &live, 3, RankScope::People, RankMetric::Mood, RankOrder::High, 1, None);
        assert_eq!(n.metric, RankMetric::WorthGain);
        assert_eq!(RankPeriod::Range { from: 12, to: Some(40) }.label(), "12.–40. yıl");
        assert_eq!(RankPeriod::Range { from: 12, to: None }.label(), "12. yıl–şimdi");
    }

    #[test]
    fn soy_anlik_siralamasi() {
        let mut a = rec(1, "Ali Kaya", 0, 50., 100., None);
        let mut b = rec(2, "Veli Kaya", 1, 30., 50., None);
        let mut c = rec(3, "Can Er", 2, 40., 120., None);
        for (p, l, n) in [(&mut a, 7, "Kaya"), (&mut b, 7, "Kaya"), (&mut c, 9, "Er")] {
            p.lineage = l;
            p.lineage_name = n.to_owned();
            p.net_worth = Some(p.wealth * 2.);
        }
        let r = build_rankings(&[a, b, c], RankScope::Lineages, RankMetric::NetWorth, RankOrder::High);
        assert_eq!(r.rows[0].name, "Kaya soyu");
        assert_eq!(r.rows[0].value, 300.);
        assert!(r.rows[0].note.contains("2 kişi, 2 hane"));
    }
}

//! Gerçek kişi/hane verisinden sıralı listeler (grafiklerden ayrı).
//!
//! Ruh hâli endeksi (0-100) kararlı ve belgelenmiş bir türetmedir: 11 ihtiyacın
//! ortalaması. Girdi sırası: tokluk (1 - açlık), enerji, sosyallik, sıcaklık,
//! sağlık, saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen.
use std::collections::BTreeMap;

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
}

impl RankScope {
    pub const ALL: [Self; 2] = [Self::People, Self::Households];
    pub fn label(self) -> &'static str {
        match self {
            Self::People => "Kişiler",
            Self::Households => "Haneler",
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
}

impl RankMetric {
    /// Kişi ve hane kapsamına göre geçerli metrikler (uydurma satır yok).
    pub fn for_scope(scope: RankScope) -> &'static [RankMetric] {
        match scope {
            RankScope::People => &[
                Self::Wealth,
                Self::Mood,
                Self::Age,
                Self::Health,
                Self::Reputation,
                Self::Children,
                Self::Intellect,
            ],
            RankScope::Households => &[
                Self::Wealth,
                Self::Mood,
                Self::Size,
                Self::Health,
                Self::Reputation,
                Self::Children,
                Self::Intellect,
            ],
        }
    }
    pub fn normalize(scope: RankScope, metric: RankMetric) -> RankMetric {
        if Self::for_scope(scope).contains(&metric) {
            metric
        } else {
            Self::for_scope(scope)[0]
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Wealth => "Servet",
            Self::Mood => "Ruh hâli endeksi",
            Self::Age => "Yaş",
            Self::Health => "Sağlık",
            Self::Size => "Hane büyüklüğü",
            Self::Reputation => "İtibar",
            Self::Children => "Çocuk sayısı",
            Self::Intellect => "Zekâ (kasaba IQ)",
        }
    }
    pub fn short_label(self) -> &'static str {
        match self {
            Self::Wealth => "Servet",
            Self::Mood => "Ruh hâli",
            Self::Age => "Yaş",
            Self::Health => "Sağlık",
            Self::Size => "Büyüklük",
            Self::Reputation => "İtibar",
            Self::Children => "Çocuk",
            Self::Intellect => "Zekâ",
        }
    }
    pub fn format(self, value: f32) -> String {
        match self {
            Self::Wealth => format!("{value:.1} akçe"),
            Self::Mood | Self::Health => format!("{value:.0}/100"),
            Self::Age => format!("{value:.0} yaş"),
            Self::Size => format!("{value:.0} kişi"),
            Self::Reputation => format!("{value:+.0}"),
            Self::Children => format!("{value:.0} çocuk"),
            Self::Intellect => format!("IQ {value:.0}"),
        }
    }
    pub fn value_header(self) -> &'static str {
        match self {
            Self::Wealth => "servet (akçe)",
            Self::Mood => "ruh hâli (0-100)",
            Self::Age => "yaş",
            Self::Health => "sağlık (0-100)",
            Self::Size => "hane nüfusu",
            Self::Reputation => "itibar (-100..100)",
            Self::Children => "çocuk",
            Self::Intellect => "kasaba IQ (ort. 100)",
        }
    }
}

/// Sıralama için tek kişinin gerçek simülasyon kaydı.
#[derive(Clone, Debug)]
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
}

#[derive(Clone, Debug, PartialEq)]
pub struct RankEntry {
    pub rank: usize,
    /// Tıklanınca incelenecek kişi (hanede: temsilci).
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
    pub rows: Vec<RankEntry>,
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

/// Kişi ya da hane sıralaması üretir. Değeri ölçülemeyen kayıtlar atlanır;
/// eşit değerlerde sıra ada ve kimliğe göre kararlıdır.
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
                rows.push(RankEntry {
                    rank: 0,
                    person_id: rep.id,
                    name,
                    value,
                    note: format!("{} kişi · temsilci {}", members.len(), rep.name),
                });
            }
        }
    }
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
    RankedList {
        scope,
        metric,
        order,
        rows,
    }
}

fn person_value(p: &PersonRecord, metric: RankMetric) -> Option<f32> {
    let v = match metric {
        RankMetric::Wealth => p.wealth,
        RankMetric::Age => p.age_years,
        RankMetric::Mood => mood_index(&p.needs?),
        RankMetric::Health => p.needs?[4].clamp(0., 1.) * 100.,
        RankMetric::Size => return None,
        RankMetric::Reputation => p.reputation?,
        RankMetric::Children => p.children as f32,
        RankMetric::Intellect => p.iq?,
    };
    v.is_finite().then_some(v)
}

fn household_value(members: &[&PersonRecord], metric: RankMetric) -> Option<f32> {
    if members.is_empty() {
        return None;
    }
    let value = match metric {
        RankMetric::Size => members.len() as f32,
        RankMetric::Wealth => members.iter().map(|m| m.wealth).sum(),
        RankMetric::Mood => {
            let vals: Vec<f32> = members
                .iter()
                .filter_map(|m| m.needs.as_ref().map(mood_index))
                .collect();
            if vals.is_empty() {
                return None;
            }
            vals.iter().sum::<f32>() / vals.len() as f32
        }
        RankMetric::Health => {
            let vals: Vec<f32> = members
                .iter()
                .filter_map(|m| m.needs.as_ref().map(|n| n[4].clamp(0., 1.) * 100.))
                .collect();
            if vals.is_empty() {
                return None;
            }
            vals.iter().sum::<f32>() / vals.len() as f32
        }
        RankMetric::Reputation => {
            let vals: Vec<f32> = members.iter().filter_map(|m| m.reputation).collect();
            if vals.is_empty() {
                return None;
            }
            vals.iter().sum::<f32>() / vals.len() as f32
        }
        // Hanede çocuk: üyelerin en kalabalık soyu (eşler aynı çocukları sayar).
        RankMetric::Children => members.iter().map(|m| m.children).max().unwrap_or(0) as f32,
        RankMetric::Intellect => {
            let vals: Vec<f32> = members.iter().filter_map(|m| m.iq).collect();
            if vals.is_empty() {
                return None;
            }
            vals.iter().sum::<f32>() / vals.len() as f32
        }
        RankMetric::Age => return None,
    };
    value.is_finite().then_some(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(id: u32, name: &str, household: u32, age: f32, wealth: f32, needs: Option<[f32; 11]>) -> PersonRecord {
        PersonRecord {
            reputation: None,
            children: 0,
            iq: None,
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
}

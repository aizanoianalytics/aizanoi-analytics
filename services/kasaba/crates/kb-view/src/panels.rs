use kb_core::{PersonView, Snapshot};

/// Kişi kartı sekmeleri.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum CardTab {
    #[default]
    Genel = 0,
    Kisilik = 1,
    Iliskiler = 2,
    Hafiza = 3,
    Kararlar = 4,
}

impl CardTab {
    pub const ALL: [Self; 5] = [Self::Genel, Self::Kisilik, Self::Iliskiler, Self::Hafiza, Self::Kararlar];
    pub fn label(self) -> &'static str {
        match self {
            Self::Genel => "Genel",
            Self::Kisilik => "Kişilik",
            Self::Iliskiler => "İlişkiler",
            Self::Hafiza => "Hafıza",
            Self::Kararlar => "Kararlar",
        }
    }
    /// Dar kart genişliğine sığmayan durumda kullanılan kısa etiket.
    pub fn short_label(self) -> &'static str {
        match self {
            Self::Genel => "Genel",
            Self::Kisilik => "Kişilik",
            Self::Iliskiler => "İlişki",
            Self::Hafiza => "Hafıza",
            Self::Kararlar => "Karar",
        }
    }
    pub fn from_str(s: &str) -> Option<Self> {
        match s.to_lowercase().as_str() {
            "genel" | "0" => Some(Self::Genel),
            "kisilik" | "kişilik" | "1" => Some(Self::Kisilik),
            "iliskiler" | "ilişkiler" | "2" => Some(Self::Iliskiler),
            "hafiza" | "hafıza" | "3" => Some(Self::Hafiza),
            "kararlar" | "4" => Some(Self::Kararlar),
            _ => None,
        }
    }
}

/// İstatistik paneli sekmeleri.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum StatsTab {
    #[default]
    Toplum = 0,
    Kisilik = 1,
    Siyaset = 2,
    /// Grafiklerden ayrı, gerçek kişi/hane sıralamaları.
    Siralamalar = 3,
}

impl StatsTab {
    pub const ALL: [Self; 4] = [Self::Toplum, Self::Kisilik, Self::Siyaset, Self::Siralamalar];
    /// Dört sekmenin dar panelde de sığan kısa etiketi.
    pub fn label(self) -> &'static str {
        match self {
            Self::Toplum => "Ekonomi",
            Self::Kisilik => "Kişilik",
            Self::Siyaset => "Siyaset",
            Self::Siralamalar => "Sıralamalar",
        }
    }
    pub fn long_label(self) -> &'static str {
        match self {
            Self::Toplum => "Ekonomi & Nüfus",
            Self::Kisilik => "Kişilik & İhtiyaçlar",
            Self::Siyaset => "Toplum & Siyaset",
            Self::Siralamalar => "Sıralamalar (kişi ve hane)",
        }
    }
}

/// Kronik satırında tıklanabilir kişi bağlantısı.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChronicleActor {
    pub id: u32,
    pub name: String,
}

/// Yapısal kronik satırı: metin + yaşayan ilgili aktörler + olay kimliği.
#[derive(Clone, Debug)]
pub struct ChronicleItem {
    pub event_id: Option<u64>,
    pub day: u64,
    pub text: String,
    pub actors: Vec<ChronicleActor>,
}

/// İhtiyaç simgesi (7×7 piksel ikon çizimi için).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NeedIcon {
    Food,
    Energy,
    Social,
    Warmth,
    Health,
    Status,
    Belonging,
    Safety,
    Meaning,
    Fun,
    Hygiene,
}

#[derive(Clone, Debug)]
pub struct NeedEntry {
    pub label: &'static str,
    pub icon: NeedIcon,
    pub value: f32,
}

/// Genom + Kişilik satırı: 11 psikolojik eksende genom + kişilik + fark; Bünye yalnız genom.
#[derive(Clone, Debug)]
pub struct TraitEntry {
    pub label: &'static str,
    pub genome: f32,
    pub personality: Option<f32>,
    pub delta: Option<f32>,
}

/// Tıklanabilir ilişki satırı (güven çubuğuyla).
#[derive(Clone, Debug)]
pub struct TrustRow {
    pub id: u32,
    pub name: String,
    pub value: f32,
}

/// Tıklanabilir satır: `target` aynı kasabaya geçiş yapar.
#[derive(Clone, Debug)]
pub struct Row {
    pub text: String,
    pub target: Option<u32>,
}
impl Row {
    pub fn plain(text: String) -> Self {
        Self { text, target: None }
    }
    pub fn link(text: String, target: u32) -> Self {
        Self {
            text,
            target: Some(target),
        }
    }
}

/// Aile Defteri olay rozeti (`tone`: 0 = Tapu, 1 = Yapı, 2 = Aile).
#[derive(Clone, Debug)]
pub struct LedgerBadgeRow {
    pub tag: &'static str,
    pub year: u32,
    pub text: String,
    pub tone: u8,
}

/// Soy kolu Aile Defteri özet kartı (yapısal görünüm).
#[derive(Clone, Debug)]
pub struct LedgerSummary {
    pub surname: String,
    pub living_members: usize,
    pub total_wealth_akce: f64,
    pub pocket_akce: f64,
    pub house_akce: f64,
    pub owned_plots: usize,
    pub reputation: f32,
    pub drivers: Vec<String>,
    pub events: Vec<LedgerBadgeRow>,
}

impl LedgerSummary {
    /// Kart başında defter girişi (24).
    pub const OPEN_LABEL: &'static str = "Defteri aç";
    pub fn selection_caption(n: usize) -> String {
        format!("SON SEÇKİ · {n} kayıt · tam arşiv değil")
    }
}

/// İzleyicinin sunum modeli: gerçek simülasyonda P1 + P2 PersonDetail'den beslenir.
#[derive(Default)]
pub struct Details {
    pub demo: bool,
    pub household_label: String,
    pub coins_cents: Option<u64>,
    pub home_coins_cents: Option<u64>,
    pub home_members: usize,
    pub general_sections: Vec<Section>,
    /// Kasaba içi zekâ puanı (ortalama 100); örnek/demo kartta yok.
    pub iq: Option<u16>,
    pub family_ledger: Option<LedgerSummary>,
    pub needs: Vec<NeedEntry>,
    pub traits: Vec<TraitEntry>,
    pub work_habits: Vec<(&'static str, f32)>,
    pub family: Vec<Row>,
    pub close_friends: Vec<TrustRow>,
    /// Küs olunan kişiler (Parça 2).
    pub estranged: Vec<TrustRow>,
    /// Etkin flört edilen kişi (Parça 2).
    pub courting: Option<Row>,
    /// Flört ve eş geçmişi (Parça 2).
    pub romance_history: Vec<String>,
    /// Usta bilgisi (Parça 2).
    pub master: Option<Row>,
    /// Etkin çıraklar (Parça 2).
    pub apprentices: Vec<Row>,
    /// Geliştirilen icatlar (Parça 2).
    pub inventions: Vec<String>,
    pub most_trusted: Vec<TrustRow>,
    pub least_trusted: Vec<TrustRow>,
    pub personality_shocks: Vec<String>,
    pub memory: Vec<String>,
    /// Faz M: barınma özeti (tür + malik + parsel/bina).
    pub residence_line: Option<String>,
    /// Faz M: kişinin veya hanesinin tapu/hak özetleri.
    pub property_rights: Vec<String>,
    /// Faz M + Nedensellik izi: son kararlar (gün damgalı okunur özet).
    pub decisions: Vec<String>,
    /// Düz bölümler (geriye uyumluluk ve birim testleri için).
    pub sections: Vec<Section>,
}

pub struct Section {
    pub title: &'static str,
    pub rows: Vec<Row>,
}

/// 0..1 değer için 10 hücrelik çubuk (`#` dolu, `-` boş).
pub fn bar(v: f32) -> String {
    let full = (v.clamp(0., 1.) * 10.).round() as usize;
    let mut s = String::with_capacity(12);
    for i in 0..10 {
        s.push(if i < full { '#' } else { '-' });
    }
    s
}

pub fn pct(v: f32) -> String {
    format!("%{}", (v.clamp(0., 1.) * 100.).round() as u32)
}

/// Türkçe ondalık virgüllü işaretli fark: "+0,12" / "-0,08" / "0,00".
pub fn fmt_delta(d: f32) -> String {
    let rounded = (d * 100.).round() as i32;
    if rounded == 0 {
        "0,00".to_owned()
    } else {
        let sign = if rounded > 0 { '+' } else { '-' };
        let abs = rounded.unsigned_abs();
        format!("{sign}{},{:02}", abs / 100, abs % 100)
    }
}

impl Details {
    pub fn demo(p: &PersonView, s: &Snapshot) -> Self {
        let h = crate::world::hash(p.id ^ 0x51A7);
        let unit = |shift: u32| ((crate::world::hash(h.wrapping_add(shift * 7919)) % 68) as f32 + 16.) / 100.;
        let delta = |shift: u32| {
            let mag = ((crate::world::hash(h.wrapping_add(shift * 3571)) % 14) as f32 + 4.) / 100.;
            if shift % 5 == 4 {
                0.0
            } else if (shift + h) % 2 == 0 {
                mag
            } else {
                -mag
            }
        };
        let needs = vec![
            NeedEntry { label: "Tokluk", icon: NeedIcon::Food, value: (0.45 + unit(1) * 0.5).clamp(0.15, 0.98) },
            NeedEntry { label: "Enerji", icon: NeedIcon::Energy, value: (0.40 + unit(2) * 0.5).clamp(0.15, 0.98) },
            NeedEntry { label: "Sosyallik", icon: NeedIcon::Social, value: unit(3) },
            NeedEntry { label: "Sıcaklık", icon: NeedIcon::Warmth, value: (0.52 + unit(4) * 0.42).clamp(0.2, 0.98) },
            NeedEntry { label: "Sağlık", icon: NeedIcon::Health, value: (0.62 + unit(5) * 0.35).clamp(0.3, 0.99) },
            NeedEntry { label: "Saygınlık", icon: NeedIcon::Status, value: unit(6) },
            NeedEntry { label: "Aidiyet", icon: NeedIcon::Belonging, value: unit(7) },
            NeedEntry { label: "Güvenlik", icon: NeedIcon::Safety, value: unit(8) },
            NeedEntry { label: "Anlam", icon: NeedIcon::Meaning, value: unit(9) },
            NeedEntry { label: "Eğlence", icon: NeedIcon::Fun, value: unit(10) },
            NeedEntry { label: "Hijyen", icon: NeedIcon::Hygiene, value: unit(11) },
        ];
        let trait_names = [
            "Cömertlik",
            "Risk",
            "Sabır",
            "Kin",
            "Dürüstlük",
            "Çalışkanlık",
            "Sosyallik",
            "Merak",
            "Hırs",
            "Uyumluluk",
            "Bağlılık",
        ];
        let mut traits: Vec<TraitEntry> = trait_names
            .iter()
            .enumerate()
            .map(|(i, &label)| {
                let g = unit(20 + i as u32);
                let d = delta(40 + i as u32);
                let pv = (g + d).clamp(0.05, 0.95);
                TraitEntry {
                    label,
                    genome: g,
                    personality: Some(pv),
                    delta: Some(pv - g),
                }
            })
            .collect();
        traits.push(TraitEntry {
            label: "Bünye",
            genome: unit(35),
            personality: None,
            delta: None,
        });
        let family: Vec<Row> = s
            .people
            .iter()
            .filter(|q| q.id != p.id && q.household == p.household)
            .map(|q| {
                let rel = if q.age_years < 16. {
                    "Çocuk"
                } else if p.age_years < 16. {
                    "Ebeveyn"
                } else {
                    "Eş"
                };
                Row::link(format!("{rel}: {} ({:.0} yaş)", q.name, q.age_years), q.id)
            })
            .collect();
        let others: Vec<&PersonView> = s
            .people
            .iter()
            .filter(|q| q.household != p.household)
            .collect();
        let skip = (p.id as usize * 3) % others.len().max(1);
        let close_friends: Vec<TrustRow> = others
            .iter()
            .cycle()
            .skip(skip)
            .take(4.min(others.len()))
            .enumerate()
            .map(|(i, q)| TrustRow {
                id: q.id,
                name: q.name.clone(),
                value: (0.84 - i as f32 * 0.11).clamp(0.38, 0.95),
            })
            .collect();
        let most_trusted = close_friends.clone();
        let least_trusted: Vec<TrustRow> = others
            .iter()
            .rev()
            .cycle()
            .skip(skip)
            .take(3.min(others.len()))
            .enumerate()
            .map(|(i, q)| TrustRow {
                id: q.id,
                name: q.name.clone(),
                value: -(0.46 - i as f32 * 0.12),
            })
            .collect();
        let estranged: Vec<TrustRow> = least_trusted
            .iter()
            .take(1)
            .cloned()
            .collect();
        let courting = others
            .get((skip + 2) % others.len().max(1))
            .map(|q| Row::link(format!("Flört: {}", q.name), q.id));
        let romance_history = vec![
            "22. gün: Akşam yürüyüşünde yakınlaşma başladı.".to_owned(),
        ];
        let master = others
            .get((skip + 4) % others.len().max(1))
            .map(|q| Row::link(format!("Usta: {} (demirci)", q.name), q.id));
        let apprentices: Vec<Row> = others
            .get((skip + 5) % others.len().max(1))
            .map(|q| vec![Row::link(format!("Çırak: {} (demirci)", q.name), q.id)])
            .unwrap_or_default();
        let inventions = if p.id % 5 == 0 {
            vec!["Çift körüklü ocak düzeni (demirci verimi +%6)".to_owned()]
        } else {
            Vec::new()
        };
        let personality_shocks = vec![
            "28. gün: Dar günde komşusundan gördüğü yardım elini daha açık kıldı.".to_owned(),
            "14. gün: Eşini kaybettikten sonra içine kapandı.".to_owned(),
            "6. gün: Pazarda yaşadığı güvensizlikten sonra insanlara daha mesafeli yaklaştı.".to_owned(),
        ];
        let memory = vec![
            "34. gün: Pazarda ekmek paylaştı.".to_owned(),
            "32. gün: Köprüde komşusuyla sohbet etti.".to_owned(),
            "29. gün: Kuyu başında kasaba haberlerini dinledi.".to_owned(),
            "25. gün: Tarladan eve ürün taşıdı.".to_owned(),
        ];
        let general_sections = vec![
            Section {
                title: "MESLEK / PLAN",
                rows: vec![
                    Row::plain(format!("Faaliyet: {}", crate::world::activity_label(p.activity))),
                    Row::plain("Plan: günlük iş ve akşam meydan ziyareti".to_owned()),
                ],
            },
            Section {
                title: "ENVANTER",
                rows: vec![
                    Row::plain("Ekmek 2.4 · Un 1.2 · Odun 3.0".to_owned()),
                    Row::plain(format!("Kese: {:.0} akçe", p.wealth * kb_core::PRICE_TO_AKCE)),
                ],
            },
        ];
        // Demo barınma/mülkiyet çeşitliliği (kimlikten belirlenimci).
        let (residence_line, property_rights) = match p.id % 5 {
            0 => (
                Some("Ev sahibi (kendi hakkı) · Meclis (mîrî) · parsel #3".to_owned()),
                vec!["Mîrî tasarruf: parsel #3 (Konut)".to_owned()],
            ),
            1 => (
                Some("Kiracı · Kaya hanesi · parsel #7".to_owned()),
                vec!["Kiracı: parsel #7 (Konut)".to_owned()],
            ),
            2 => (
                Some("Yarıcı · Çınar hanesi · parsel #11".to_owned()),
                vec!["Yarıcı: parsel #11 (Tarla)".to_owned()],
            ),
            3 => (
                Some("Barakada · Baraka (göz yumulan) · parsel #15".to_owned()),
                Vec::new(),
            ),
            _ => (
                Some("Misafir (Kaya hanesi)".to_owned()),
                Vec::new(),
            ),
        };
        let decisions = vec![
            "34. gün — Eksik tarttı: alıcıya güveni düşük %38, nakit baskısı %31, açlık %31".to_owned(),
            "29. gün — Borç verdi: akrabalık %45, güven %33, merhamet %22".to_owned(),
            "21. gün — Tarla işi seçti: geçim açığı %52, beceri uyumu %28, erişim %20".to_owned(),
        ];
        let surname = p
            .name
            .split_whitespace()
            .last()
            .unwrap_or("Kaya")
            .to_owned();
        let demo_total = f64::from(p.wealth * kb_core::PRICE_TO_AKCE);
        let demo_ledger = LedgerSummary {
            surname: surname.clone(),
            living_members: (1 + p.id as usize % 5).max(1),
            total_wealth_akce: demo_total,
            pocket_akce: (demo_total * 0.35).round(),
            house_akce: (demo_total * 0.65).round(),
            owned_plots: usize::from(p.id % 3 == 0) + usize::from(p.id % 5 == 0),
            reputation: ((p.id % 7) as f32 - 2.0) * 0.14,
            drivers: vec![
                format!("Mevcut durum: {:.1} akçe nakit, soy itibarı izleniyor.", p.wealth * kb_core::PRICE_TO_AKCE),
                "Arşiv başlangıcı: 1. yıl · son seçki tam arşiv değil.".to_owned(),
                format!("{} · ata ve miras bağlantısı Genel sekmesinde.", LedgerSummary::OPEN_LABEL),
            ],
            events: vec![
                LedgerBadgeRow {
                    tag: "TAPU",
                    year: 2,
                    text: format!("{surname} hanesi meydan yakınında parsel edindi."),
                    tone: 0,
                },
                LedgerBadgeRow {
                    tag: "MİRAS",
                    year: 2,
                    text: format!("{surname} soyu parsel hakkını kuşaktan kuşağa aktardı."),
                    tone: 0,
                },
                LedgerBadgeRow {
                    tag: "AİLE",
                    year: 1,
                    text: format!("{} ({surname}) aile ocağını sürdürdü.", p.name),
                    tone: 2,
                },
            ],
        };
        Self {
            demo: true,
            coins_cents: None,
            home_coins_cents: None,
            home_members: 0,
            household_label: p
                .name
                .split_whitespace()
                .last()
                .map(|s| format!("{s} hanesi"))
                .unwrap_or_else(|| format!("Hane {}", p.household)),
            general_sections,
            iq: None,
            family_ledger: Some(demo_ledger),
            needs,
            traits,
            work_habits: vec![
                ("Tarla", unit(60)),
                ("Odun", unit(61)),
                ("Balık", unit(62)),
                ("Zanaat", unit(63)),
            ],
            family,
            close_friends,
            estranged,
            courting,
            romance_history,
            master,
            apprentices,
            inventions,
            most_trusted,
            least_trusted,
            personality_shocks,
            memory,
            residence_line,
            property_rights,
            decisions,
            sections: Vec::new(),
        }
    }
}

/// Gün sıralı küçük grafikler; gerçek modda kasaba geçmişinden, P1 ve P2 metriklerinden gelir.
#[derive(Clone, Copy)]
pub struct StatsDay {
    pub population: u32,
    pub gini: f32,
    pub trust: f32,
    pub cheats: f32,
    pub forest: f32,
    pub fish: f32,
    pub treasury: f32,
    pub sick: u32,
    // P1 CSV metrikleri
    pub personality_std: f32,
    pub genome_personality_diff: f32,
    pub spouse_convergence: f32,
    pub mean_friends: f32,
    /// `[saygınlık, aidiyet, güvenlik, anlam, eğlence, hijyen]`
    pub mean_needs: [f32; 6],
    // P2 sosyal, politik ve kültür zaman serileri
    pub fights: u64,
    pub estrangements: u64,
    pub reconciliations: u64,
    pub jealousy_events: u64,
    pub petitions: u64,
    pub protests: u64,
    pub snap_elections: u64,
    pub apprenticeships: u64,
    pub inventions: u64,
    pub festivals: u64,
    pub donations: u64,
    pub courtships: u64,
    pub knowledge_losses: u64,
}

pub fn demo_history(s: &Snapshot) -> Vec<StatsDay> {
    let day = s.day();
    let population = s.people.len() as u32;
    (day.saturating_sub(23)..=day)
        .enumerate()
        .map(|(idx, d)| {
            let f = (d % 120) as f32;
            let wave = |rate: f32, phase: f32| (f * rate + phase).sin();
            let noise = crate::world::hash(d as u32) as f32 / u32::MAX as f32 - 0.5;
            let step = idx as u64;
            StatsDay {
                population: population.saturating_sub(
                    ((day - d).min(46) as f32 * 0.35 + noise).round().max(0.) as u32,
                ),
                gini: 0.36 + 0.07 * wave(0.16, 0.3) + 0.04 * noise,
                trust: 0.64 + 0.11 * wave(0.14, 0.7) + 0.03 * noise,
                cheats: 0.09 + 0.036 * wave(0.29, 2.0) + 0.025 * noise,
                forest: 0.75 + 0.1 * wave(0.12, 0.5) + 0.02 * noise,
                fish: 0.62 + 0.15 * wave(0.25, 1.2) + 0.055 * noise,
                treasury: 4200. + 900. * wave(0.1, 0.9),
                sick: ((3. + 2. * wave(0.2, 1.1)).round().max(0.) as u32),
                personality_std: (0.165 + 0.018 * wave(0.11, 0.4) + 0.006 * noise).clamp(0.12, 0.28),
                genome_personality_diff: (0.054 + 0.012 * wave(0.09, 1.1) + 0.004 * noise).clamp(0.02, 0.15),
                spouse_convergence: (0.34 + 0.05 * wave(0.08, 0.2) + 0.02 * noise).clamp(0.15, 0.65),
                mean_friends: (3.4 + 0.45 * wave(0.13, 0.9) + 0.15 * noise).clamp(1.2, 4.8),
                mean_needs: [
                    (0.52 + 0.06 * wave(0.15, 0.1)).clamp(0.30, 0.85), // saygınlık
                    (0.71 + 0.05 * wave(0.12, 0.8)).clamp(0.35, 0.88), // aidiyet
                    (0.68 + 0.07 * wave(0.18, 1.4)).clamp(0.35, 0.88), // güvenlik
                    (0.56 + 0.05 * wave(0.10, 2.1)).clamp(0.30, 0.85), // anlam
                    (0.59 + 0.06 * wave(0.22, 0.5)).clamp(0.30, 0.85), // eğlence
                    (0.67 + 0.08 * wave(0.14, 1.9)).clamp(0.35, 0.88), // hijyen
                ],
                fights: 2 + step / 4,
                estrangements: 6 + step / 2,
                reconciliations: 3 + step / 3,
                jealousy_events: 8 + step / 2,
                petitions: 4 + step / 3,
                protests: step / 10,
                snap_elections: u64::from(step >= 16),
                apprenticeships: 5 + step / 3,
                inventions: u64::from(step >= 10) + u64::from(step >= 20),
                festivals: 1 + step / 12,
                donations: 9 + step,
                courtships: 4 + step / 4,
                knowledge_losses: u64::from(step >= 18),
            }
        })
        .collect()
}

/// Hikâye panelinde tek hikâye: tür etiketi, başlık, son vuruş, kahraman.
pub struct StoryLine {
    pub label: &'static str,
    pub title: String,
    pub last: String,
    pub hero: Option<u32>,
}

impl StoryLine {
    pub fn from_story(s: &kb_core::story::Story) -> Self {
        let days_per_year = u64::from(kb_core::DAYS_PER_YEAR);
        let last = s
            .beats
            .last()
            .map(|b| format!("{}. yıl · {}", b.day / days_per_year + 1, b.text))
            .unwrap_or_default();
        Self {
            label: s.kind.label(),
            title: s.title.clone(),
            last,
            hero: s.heroes.first().copied(),
        }
    }
}

/// Panel satırının biçimi.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum AwayStyle {
    /// Özet sayılar.
    Head,
    /// Hikâye başlığı (tıklanınca kahramana gider).
    Story,
    /// Hikâyenin son vuruşu (soluk, girintili).
    Beat,
    /// Ham kronik satırı (hikâye yoksa).
    Bullet,
    /// Kırılan uzun satırın devamı (imsiz).
    StoryCont,
    BulletCont,
}

/// "Ben yokken" / "Hikâyeler" paneli: son bakıştan bu yana ne değişti.
pub struct AwayInfo {
    pub title: String,
    /// Sayı satırları gösterilsin mi (yalnız gerçek "sen yokken" durumunda).
    pub show_counts: bool,
    pub days: u64,
    pub births: u64,
    pub deaths: u64,
    pub arrivals: u64,
    pub departures: u64,
    pub elections: u64,
    pub mayor_changes: u64,
    pub infections: u64,
    pub disease_deaths: u64,
    pub plagues: u64,
    pub stories: Vec<StoryLine>,
    pub recent: Vec<String>,
    /// Hazır satırlar ("Neden?" zinciri gibi); sayılardan sonra gelir.
    pub notes: Vec<(String, AwayStyle, Option<u32>)>,
}

impl AwayInfo {
    /// "Neden?" zinciri paneli.
    pub fn why(lines: Vec<kb_core::WhyLine>) -> Self {
        let notes = lines
            .into_iter()
            .map(|w| {
                let style = match w.depth {
                    0 => AwayStyle::Story,
                    1 => AwayStyle::Bullet,
                    _ => AwayStyle::Beat,
                };
                (w.text, style, w.person)
            })
            .collect();
        Self {
            title: "NEDEN?".to_owned(),
            show_counts: false,
            days: 0,
            births: 0,
            deaths: 0,
            arrivals: 0,
            departures: 0,
            elections: 0,
            mayor_changes: 0,
            infections: 0,
            disease_deaths: 0,
            plagues: 0,
            stories: Vec::new(),
            recent: Vec::new(),
            notes,
        }
    }
    pub fn headline(&self) -> String {
        let days_per_year = u64::from(kb_core::DAYS_PER_YEAR);
        let years = self.days / days_per_year;
        let tail = if years > 0 {
            format!("{} yıl {} gün geçti", years, self.days % days_per_year)
        } else {
            format!("{} gün geçti", self.days)
        };
        format!(
            "{tail}: {} doğum, {} ölüm, {} muhtar değişimi, {} salgın",
            self.births, self.deaths, self.mayor_changes, self.plagues
        )
    }
    /// Panel satırları: (metin, biçim, tıklanınca gidilecek kişi).
    pub fn lines(&self) -> Vec<(String, AwayStyle, Option<u32>)> {
        let mut out = Vec::new();
        if self.show_counts {
            out.push((self.headline(), AwayStyle::Head, None));
            out.push((
                format!(
                    "{} gelen · {} giden · {} seçim · salgın: {} vaka, {} ölüm",
                    self.arrivals,
                    self.departures,
                    self.elections,
                    self.infections,
                    self.disease_deaths
                ),
                AwayStyle::Head,
                None,
            ));
        }
        out.extend(self.notes.iter().cloned());
        if self.stories.is_empty() && self.notes.is_empty() {
            out.extend(
                self.recent
                    .iter()
                    .take(10)
                    .map(|l| (l.clone(), AwayStyle::Bullet, None)),
            );
        }
        for s in &self.stories {
            out.push((format!("{} — {}", s.label, s.title), AwayStyle::Story, s.hero));
            out.push((s.last.clone(), AwayStyle::Beat, s.hero));
        }
        out
    }
}

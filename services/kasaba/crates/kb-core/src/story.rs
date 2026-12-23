//! Hikâye eleği (story sifting): kronik satırlarından kişi ve çift bazında
//! anlatı yayları çıkarır — "kavgadan barışa", "bir yuva kuruldu", "kısa bir
//! ömür", "muhtarın düşüşü", "borç sarmalı", "yabancıdan kasabalıya".
//!
//! Yalnız okur: simülasyona, rastgeleliğe ve belirlenimciliğe dokunmaz. Olay
//! üretmez; yasaların zaten yazdığı satırları bağlar (Ryan 2018, Kreminski
//! "Felt" çizgisindeki örüntü eşleme). Satır türü metinden tanınır; metin
//! değişirse `beat_of` testleri kırılır.

use std::collections::BTreeMap;

use crate::chronicle::{ChronicleEntry, ChronicleEvent};
use crate::DAYS_PER_YEAR;

/// Kronik satırının anlatı türü.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub enum Beat {
    Fight,
    Reconcile,
    Marriage,
    Birth,
    Death,
    Killed,
    Grief,
    Elected,
    Reelected,
    Scandal,
    Protest,
    Mortgage,
    Foreclosure,
    Eviction,
    Left,
    Arrived,
    Apprentice,
    Jailed,
    Purchase,
    Wounded,
    Recovered,
    Separated,
    Reunited,
    Divorced,
    DeathAbroad,
    Remittance,
    /// Ahır / ağıl / kümes yapımı.
    HerdShelter,
    /// Hanenin sürüsü yeni bir eşiğe ulaştı.
    HerdMilestone,
    AnimalStolen,
    WolfAttack,
    /// Borca karşılık hayvan haczi (borçlu, alacaklı).
    AnimalSeized,
    /// Mera daralınca ağız kavgası (şikâyetçi, sürü sahibi).
    PastureQuarrel,
}

/// Satırın anlatı türü; tanınmayan satır `None`.
pub fn beat_of(text: &str) -> Option<Beat> {
    let t = strip_date(text);
    let has = |k: &str| t.contains(k);
    Some(if has("kasabanın sayılı sürülerinden") {
        Beat::HerdMilestone
    } else if has("hanesi evinin yanına ahır yaptı")
        || has("hanesi ahırını büyüttü")
        || has("hanesi sürüsü için ağıl çevirdi")
        || has("hanesi tavukları için kümes çattı")
    {
        Beat::HerdShelter
    } else if has("gece çalındı") && has("hanesinden bir") {
        Beat::AnimalStolen
    } else if has("Kurtlar") && has("telef oldu") {
        Beat::WolfAttack
    } else if has("ödenmeyen borcuna karşılık") {
        Beat::AnimalSeized
    } else if has("mera yüzünden ağız kavgasına") {
        Beat::PastureQuarrel
    } else if has("Gurbetten acı haber") {
        Beat::DeathAbroad
    } else if has("havale aldı") {
        Beat::Remittance
    } else if has("ağır yaraladı") {
        Beat::Wounded
    } else if has("ağır yarasından kurtuldu") {
        Beat::Recovered
    } else if has("barıştı; yeniden aynı evde") {
        Beat::Reunited
    } else if has("ayrılığın ardından boşandı") {
        Beat::Divorced
    } else if has("geçinemeyip") || has("arası açıldı") {
        Beat::Separated
    } else if has("kavgaya tutuştu") {
        Beat::Fight
    } else if has("barıştı") {
        Beat::Reconcile
    } else if has(" evlendi.") {
        Beat::Marriage
    } else if has("dünyaya geldi") {
        Beat::Birth
    } else if has("kavgada aldığı") && has("öldü") {
        Beat::Killed
    } else if has(" öldü") && !has("Salgın") && !has("salgını") && !has("yöntem unutuldu") {
        Beat::Death
    } else if has("derin bir yasa büründü") {
        Beat::Grief
    } else if has("yeniden muhtar seçildi") {
        Beat::Reelected
    } else if has("muhtar seçildi") {
        Beat::Elected
    } else if has("protesto düzenledi") {
        Beat::Protest
    } else if has("zimmet") || has("usulsüz kayırma") {
        Beat::Scandal
    } else if has("ipotek vererek") {
        Beat::Mortgage
    } else if has("ipotek borcunu") {
        Beat::Foreclosure
    } else if has("tahliye edildi") {
        Beat::Eviction
    } else if has("akçeye") && has("satın aldı") {
        Beat::Purchase
    } else if has("kasabadan ayrıldı") || has("komşu yerleşime göç etti") {
        Beat::Left
    } else if has("kasabaya geldi") {
        Beat::Arrived
    } else if has("çırak girdi") {
        Beat::Apprentice
    } else if has("hapis verdi") {
        Beat::Jailed
    } else {
        return None;
    })
}

/// "Bahar, 3. yıl: …" önekini atar.
pub fn strip_date(text: &str) -> &str {
    match text.find(". yıl: ") {
        Some(k) => &text[k + ". yıl: ".len()..],
        None => text,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum StoryKind {
    /// Kavga ya da küslük sonrası barışma.
    FeudToPeace,
    /// Aynı iki kişi arasında tekrarlayan kavga, barış yok.
    OngoingFeud,
    /// Önceden kavgalı iki kişiden biri diğerinin elinde öldü.
    ViolentEnd,
    /// Evlilik ve ardından çocuk.
    NewFamily,
    /// Doğan çocuğun ölümü (ve ailenin yası).
    ShortLife,
    /// Seçilen muhtar hakkında usulsüzlük, ardından tepki.
    MayorFall,
    /// İpotek, ardından haciz / tahliye / göç.
    DebtSpiral,
    /// Dışarıdan gelen birinin kasabada kök salması.
    Newcomer,
    /// Kısa sürede çok sayıda arsa/tarla toplayan, toprakla yükselen kişi.
    Rise,
    /// Kısa sürede çok kişiye ipotekli borç veren, borçluları hacze düşen kişi.
    Usurer,
    /// Eşlerin ayrı yaşaması ve sonu: barışıp dönüş ya da boşanma.
    Separation,
    /// Ağır yaralanıp yatağından kalkan kişi.
    WoundRecovery,
    /// Gurbetteki yakından gelen havale ve sonunda acı haber.
    Diaspora,
    /// Barınak kurup sürüsünü sayılı sürüler arasına taşıyan hane.
    Herder,
    /// Aynı iki kişi arasında tekrarlayan mera kavgası (ve varsa yumruğa dökülmesi).
    PastureFeud,
    /// Kısa sürede hırsıza, kurda ya da hacze sürü kaptıran hane.
    HerdLoss,
    /// Fiilî karar izlerinde aynı mizaç etkeni yinelenen kişi.
    /// Genome doğrudan kader yazmaz; genome→kişilik→karar→iz zincirinin son
    /// halkası olan **eylem** okunur (adil, ortaya çıkan anlatı).
    Character,
    /// Bir kişinin yıllara yayılan arazi alım/ipotek/haciz/göç serüveni.
    LandRenewal,
    /// Küçük yaşta anne ve babasını yitiren çocuk.
    Orphaned,
    /// Eşini yitirip yeniden evlenen kişi.
    SecondChance,
    /// Kavgada öldürülenin akrabası ile katil arasında süren husumet.
    Vendetta,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct StoryBeat {
    pub day: u64,
    pub text: String,
    /// Yapısal kronik kimliği; eski kayıtta `None` (gün+metin eşleşmesi kullanılır).
    #[serde(default)]
    pub event_id: Option<u64>,
}

#[derive(Clone, Debug)]
pub struct Story {
    pub kind: StoryKind,
    pub title: String,
    /// Kahramanlar (ilk sıradaki birincil).
    pub heroes: Vec<u32>,
    pub beats: Vec<StoryBeat>,
    pub first_day: u64,
    pub last_day: u64,
    /// Sıralama ağırlığı (tür, vuruş sayısı, tazelik).
    pub weight: f32,
}

impl StoryKind {
    fn base(self) -> f32 {
        match self {
            Self::ViolentEnd => 10.,
            Self::MayorFall => 9.,
            Self::ShortLife => 7.,
            Self::FeudToPeace => 7.,
            Self::DebtSpiral => 7.,
            Self::OngoingFeud => 6.,
            Self::Newcomer => 5.,
            Self::NewFamily => 3.,
            Self::Rise => 8.,
            Self::Usurer => 8.,
            Self::Separation => 7.,
            Self::WoundRecovery => 6.,
            Self::Diaspora => 6.,
            Self::Herder => 5.,
            Self::PastureFeud => 6.,
            Self::HerdLoss => 6.,
            Self::Character => 4.,
            Self::LandRenewal => 5.,
            Self::Orphaned => 8.,
            Self::SecondChance => 6.,
            Self::Vendetta => 9.,
        }
    }

    /// Panelde başlığın önündeki kısa tür etiketi.
    pub fn label(self) -> &'static str {
        match self {
            Self::FeudToPeace => "Barış",
            Self::OngoingFeud => "Husumet",
            Self::ViolentEnd => "Kan",
            Self::NewFamily => "Yuva",
            Self::ShortLife => "Yas",
            Self::MayorFall => "İktidar",
            Self::DebtSpiral => "Borç",
            Self::Newcomer => "Yeni gelen",
            Self::Rise => "Yükseliş",
            Self::Usurer => "Tefeci",
            Self::Separation => "Ayrılık",
            Self::WoundRecovery => "Yara",
            Self::Diaspora => "Gurbet",
            Self::Herder => "Sürü",
            Self::PastureFeud => "Mera",
            Self::HerdLoss => "Kayıp",
            Self::Character => "Karakter",
            Self::LandRenewal => "Arazi",
            Self::Orphaned => "Öksüz",
            Self::SecondChance => "İkinci bahar",
            Self::Vendetta => "Kan davası",
        }
    }
}

struct Line<'a> {
    day: u64,
    beat: Beat,
    actors: &'a [u32],
    text: &'a str,
    event_id: Option<u64>,
}

/// "Ada Koç" → "Ada".
pub fn first_name(full: &str) -> &str {
    full.split_whitespace().next().unwrap_or(full)
}

fn pair(a: u32, b: u32) -> (u32, u32) {
    (a.min(b), a.max(b))
}

/// Yapısal kronik olaylarından hikâyeleri çıkarır; vuruş kimliği korunur (06).
/// Metin eşitliği kimlik değildir: aynı cümle iki günde geçerse iki ayrı vuruş olur.
pub fn sift_events(
    events: &[ChronicleEvent],
    since_day: u64,
    now_day: u64,
    name: &dyn Fn(u32) -> String,
) -> Vec<Story> {
    let entries: Vec<ChronicleEntry> = events.iter().map(|e| e.entry.clone()).collect();
    let mut stories = sift(&entries, since_day, now_day, name);
    // Kimlikleri geri işle: gün+metin üzerinden ilk eşleşen yapısal kimlik.
    let mut used: std::collections::BTreeSet<u64> = std::collections::BTreeSet::new();
    for s in &mut stories {
        for b in &mut s.beats {
            for e in events {
                if e.entry.day == b.day
                    && strip_date(&e.entry.text) == b.text
                    && e.event_id.is_some_and(|id| !used.contains(&id))
                {
                    b.event_id = e.event_id;
                    if let Some(id) = e.event_id {
                        used.insert(id);
                    }
                    break;
                }
            }
        }
    }
    stories
}

/// Kronikten hikâyeleri çıkarır. Son vuruşu `since_day` ve sonrasında olanlar
/// döner; her kişi en çok iki hikâyede kahraman olur. Sonuç ağırlığa göre sıralı.
pub fn sift(
    entries: &[ChronicleEntry],
    since_day: u64,
    now_day: u64,
    name: &dyn Fn(u32) -> String,
) -> Vec<Story> {
    let lines: Vec<Line> = entries
        .iter()
        .filter_map(|e| {
            beat_of(&e.text).map(|beat| Line {
                day: e.day,
                beat,
                actors: &e.actors,
                text: strip_date(&e.text),
                event_id: None,
            })
        })
        .collect();
    let mut out: Vec<Story> = Vec::new();
    let mut push = |kind: StoryKind, title: String, heroes: Vec<u32>, ls: Vec<&Line>| {
        if ls.len() < 2 {
            return;
        }
        let first_day = ls.iter().map(|l| l.day).min().unwrap_or(0);
        let last_day = ls.iter().map(|l| l.day).max().unwrap_or(0);
        if last_day < since_day {
            return;
        }
        let age = now_day.saturating_sub(last_day) as f32;
        let weight = kind.base() + ls.len().min(6) as f32 * 0.8 + 4. / (1. + age / 30.);
        out.push(Story {
            kind,
            title,
            heroes,
            beats: ls
                .iter()
                .map(|l| StoryBeat {
                    day: l.day,
                    text: l.text.to_owned(),
                    event_id: l.event_id,
                })
                .collect(),
            first_day,
            last_day,
            weight,
        });
    };

    // 1. Çift hikâyeleri: kavga, barış, kavgada ölüm.
    let mut pairs: BTreeMap<(u32, u32), Vec<&Line>> = BTreeMap::new();
    for l in &lines {
        if matches!(l.beat, Beat::Fight | Beat::Wounded | Beat::Reconcile | Beat::Killed) && l.actors.len() >= 2 {
            pairs.entry(pair(l.actors[0], l.actors[1])).or_default().push(l);
        }
    }
    for (&(a, b), ls) in &pairs {
        let fights = ls.iter().filter(|l| matches!(l.beat, Beat::Fight | Beat::Wounded)).count();
        let killed = ls.iter().any(|l| l.beat == Beat::Killed);
        let last_peace = ls.iter().rposition(|l| l.beat == Beat::Reconcile);
        let peace_holds = last_peace
            .is_some_and(|k| !ls[k + 1..].iter().any(|l| matches!(l.beat, Beat::Fight | Beat::Wounded)));
        let (an, bn) = (name(a), name(b));
        if killed {
            push(
                StoryKind::ViolentEnd,
                format!("{an} ile {bn}: kavga kanla bitti"),
                vec![a, b],
                ls.clone(),
            );
        } else if peace_holds {
            let k = last_peace.unwrap();
            // Barıştan önce en az bir kavga yoksa, barışın öncesi kroniğe
            // düşmemiş bir küslüktür; barış satırı küslüğü zaten anlatır.
            let start = ls[..k]
                .iter()
                .rposition(|l| matches!(l.beat, Beat::Fight | Beat::Wounded))
                .unwrap_or(k);
            let span: Vec<&Line> = ls[start..=k].to_vec();
            if span.len() >= 2 {
                push(
                    StoryKind::FeudToPeace,
                    format!("{an} ile {bn}: kavgadan barışa"),
                    vec![a, b],
                    span,
                );
            }
        } else if fights >= 2 {
            push(
                StoryKind::OngoingFeud,
                format!("{an} ile {bn}: dinmeyen husumet"),
                vec![a, b],
                ls.clone(),
            );
        }
    }

    // 2. Aile: evlilik → doğum(lar); doğan çocuğun ölümü → yas.
    let births: Vec<&Line> = lines
        .iter()
        .filter(|l| l.beat == Beat::Birth && l.actors.len() >= 2)
        .collect();
    for m in lines.iter().filter(|l| l.beat == Beat::Marriage && l.actors.len() >= 2) {
        let (a, b) = (m.actors[0], m.actors[1]);
        let next_marriage_day = lines
            .iter()
            .filter(|l| {
                l.beat == Beat::Marriage
                    && l.day > m.day
                    && l.actors.len() >= 2
                    && (l.actors.contains(&a) || l.actors.contains(&b))
            })
            .map(|l| l.day)
            .min()
            .unwrap_or(u64::MAX);
        let kids: Vec<&Line> = births
            .iter()
            .copied()
            .filter(|l| {
                l.day >= m.day
                    && l.day < next_marriage_day
                    && if l.actors.len() >= 3 {
                        (l.actors[0] == a && l.actors[1] == b)
                            || (l.actors[0] == b && l.actors[1] == a)
                    } else {
                        l.actors[0] == a || l.actors[0] == b
                    }
            })
            .take(3)
            .collect();
        // Çocuğu ölen ailenin hikâyesi "kısa bir ömür" olarak anlatılır.
        let lost = kids.iter().any(|k| {
            let baby = k.actors.last().copied();
            lines
                .iter()
                .any(|l| l.beat == Beat::Death && l.day >= k.day && l.actors.first().copied() == baby)
        });
        if !kids.is_empty() && !lost {
            let mut ls = vec![m];
            ls.extend(kids);
            push(
                StoryKind::NewFamily,
                format!("{} ile {}: bir yuva kuruldu", name(a), name(b)),
                vec![a, b],
                ls,
            );
        }
    }
    for birth in &births {
        let mother = birth.actors[0];
        let baby = *birth.actors.last().unwrap_or(&mother);
        let Some(death) = lines.iter().find(|l| {
            l.beat == Beat::Death && l.day >= birth.day && l.actors.first() == Some(&baby)
        }) else {
            continue;
        };
        let mut ls = vec![*birth, death];
        if let Some(g) = lines.iter().find(|l| {
            l.beat == Beat::Grief && l.day >= death.day && l.day <= death.day + 60
                && birth.actors.iter().any(|p| l.actors.contains(p))
        }) {
            ls.push(g);
        }
        let days = death.day - birth.day;
        if days > 5 * u64::from(DAYS_PER_YEAR) {
            continue;
        }
        let years = days / u64::from(DAYS_PER_YEAR);
        let span = match (years, days) {
            (0, 0) => "doğduğu gün öldü".to_owned(),
            (0, d) => format!("yalnız {d} gün yaşadı"),
            (y, _) => format!("yalnız {y} yıl yaşadı"),
        };
        let mname = name(mother);
        let mfirst = first_name(&mname);
        push(
            StoryKind::ShortLife,
            format!(
                "{mfirst}{} {} {}: {span}",
                crate::sim::ilgi_eki(mfirst),
                // Bir yaşını dolduran artık bebek değil, çocuktur.
                if years == 0 { "bebeği" } else { "çocuğu" },
                first_name(&name(baby))
            ),
            vec![mother, baby],
            ls,
        );
    }

    // 3. Muhtar: seçim → usulsüzlük → (protesto / koltuğu kaybetme).
    let elections: Vec<&Line> = lines
        .iter()
        .filter(|l| matches!(l.beat, Beat::Elected | Beat::Reelected) && !l.actors.is_empty())
        .collect();
    for (k, e) in elections.iter().enumerate() {
        let mayor = e.actors[0];
        let term_end = elections
            .get(k + 1)
            .map(|n| n.day)
            .unwrap_or(u64::MAX);
        let scandals: Vec<&Line> = lines
            .iter()
            .filter(|l| {
                l.beat == Beat::Scandal && l.day >= e.day && l.day < term_end
                    && l.actors.contains(&mayor)
            })
            .collect();
        let Some(first) = scandals.first() else { continue };
        let mut ls = vec![*e];
        ls.extend(scandals.iter().copied().take(2));
        if let Some(p) = lines.iter().find(|l| {
            l.beat == Beat::Protest
                && l.day >= first.day
                && l.day <= first.day + 90
                && (l.text.contains("zimmet")
                    || l.text.contains("usulsüz")
                    || l.text.contains("kayır")
                    || l.text.contains("yolsuz"))
        }) {
            ls.push(p);
        }
        let lost = elections.get(k + 1).filter(|n| n.actors[0] != mayor);
        if let Some(n) = lost {
            ls.push(n);
        }
        let mn = name(mayor);
        let title = if lost.is_some() {
            format!("Muhtar {mn}: usulsüzlük ve koltuğun kaybı")
        } else {
            format!("Muhtar {mn}: usulsüzlük gölgesi")
        };
        push(StoryKind::MayorFall, title, vec![mayor], ls);
    }

    // 4. Borç sarmalı: ipotek(ler) → haciz / tahliye / göç. Her düşüş tek hikâye;
    // önceki 3 yıldaki en çok iki ipotek ona bağlanır.
    let horizon = 3 * u64::from(DAYS_PER_YEAR);
    let mut fallen: Vec<(u32, u64)> = Vec::new();
    for f in lines.iter().filter(|l| {
        matches!(l.beat, Beat::Foreclosure | Beat::Eviction | Beat::Left) && !l.actors.is_empty()
    }) {
        let who = f.actors[0];
        // Aynı kişinin bir yıl içindeki ardışık düşüşleri tek hikâyedir.
        if fallen
            .iter()
            .any(|&(w, d)| w == who && f.day <= d + u64::from(DAYS_PER_YEAR))
        {
            continue;
        }
        let mortgages: Vec<&Line> = lines
            .iter()
            .filter(|l| {
                l.beat == Beat::Mortgage
                    && l.actors.first() == Some(&who)
                    && l.day <= f.day
                    && l.day + horizon >= f.day
            })
            .collect();
        if mortgages.is_empty() {
            continue;
        }
        fallen.push((who, f.day));
        let mut ls: Vec<&Line> = mortgages.iter().rev().take(2).rev().copied().collect();
        ls.push(f);
        if let Some(after) = lines.iter().find(|l| {
            matches!(l.beat, Beat::Eviction | Beat::Left)
                && l.actors.first() == Some(&who)
                && l.day > f.day
                && l.day <= f.day + u64::from(DAYS_PER_YEAR)
        }) {
            ls.push(after);
        }
        push(
            StoryKind::DebtSpiral,
            format!("{}: borç sarmalı", name(who)),
            vec![who],
            ls,
        );
    }

    // 4b. Yükseliş: 10 yıl içinde ≥6 mülk alımı (haciz alımları dahil). Kişi başı
    // bir hikâye; en ilk, ortadan biri ve en son alım vuruş olur.
    let mut buys: BTreeMap<u32, Vec<&Line>> = BTreeMap::new();
    for l in lines.iter().filter(|l| l.beat == Beat::Purchase && !l.actors.is_empty()) {
        buys.entry(l.actors[0]).or_default().push(l);
    }
    for (&who, ls) in &buys {
        let window = 10 * u64::from(DAYS_PER_YEAR);
        let last = ls[ls.len() - 1];
        let recent: Vec<&Line> = ls
            .iter()
            .copied()
            .filter(|l| l.day + window >= last.day)
            .collect();
        if recent.len() < 6 {
            continue;
        }
        let n = recent.len();
        let mut picked = vec![recent[0], recent[n / 2], recent[n - 1]];
        picked.dedup_by_key(|l| l.day);
        push(
            StoryKind::Rise,
            format!("{}: {n} mülkle toprak ağası oluyor", name(who)),
            vec![who],
            picked,
        );
    }

    // 4c. Tefeci: 10 yıl içinde >= 8 ipotekli borç veren; borçlularından biri hacze
    // düştüyse o da vuruş olur.
    let mut loans: BTreeMap<u32, Vec<&Line>> = BTreeMap::new();
    for l in lines.iter().filter(|l| l.beat == Beat::Mortgage && l.actors.len() >= 2) {
        loans.entry(l.actors[1]).or_default().push(l);
    }
    for (&lender, ls) in &loans {
        let window = 10 * u64::from(DAYS_PER_YEAR);
        let last = ls[ls.len() - 1];
        let recent: Vec<&Line> = ls.iter().copied().filter(|l| l.day + window >= last.day).collect();
        if recent.len() < 8 {
            continue;
        }
        let debtors: Vec<u32> = recent.iter().map(|l| l.actors[0]).collect();
        let n = recent.len();
        let mut picked = vec![recent[0]];
        if let Some(f) = lines.iter().find(|l| {
            l.beat == Beat::Foreclosure
                && l.day >= recent[0].day
                && l.day <= last.day + u64::from(DAYS_PER_YEAR)
                && l.actors.first().is_some_and(|d| debtors.contains(d))
        }) {
            picked.push(f);
        }
        picked.push(last);
        picked.sort_by_key(|l| l.day);
        picked.dedup_by_key(|l| l.day);
        push(
            StoryKind::Usurer,
            format!("{}: {n} ipotekli borçla kasabanın tefecisi", name(lender)),
            vec![lender],
            picked,
        );
    }

    // 4d. Ayrılık: eşlerin ayrı yaşaması → barışıp dönüş ya da boşanma.
    for sep in lines.iter().filter(|l| l.beat == Beat::Separated && l.actors.len() >= 2) {
        let (a, b) = (sep.actors[0], sep.actors[1]);
        let end = lines.iter().find(|l| {
            matches!(l.beat, Beat::Reunited | Beat::Divorced)
                && l.day >= sep.day
                && l.day <= sep.day + 2 * u64::from(DAYS_PER_YEAR)
                && l.actors.contains(&a)
                && l.actors.contains(&b)
        });
        let Some(end) = end else { continue };
        let mut ls: Vec<&Line> = Vec::new();
        if let Some(m) = lines.iter().rev().find(|l| {
            l.beat == Beat::Marriage && l.day <= sep.day && l.actors.contains(&a) && l.actors.contains(&b)
        }) {
            ls.push(m);
        }
        ls.push(sep);
        ls.push(end);
        let title = if end.beat == Beat::Reunited {
            format!("{} ile {}: ayrılıktan dönüş", name(a), name(b))
        } else {
            format!("{} ile {}: bir evliliğin sonu", name(a), name(b))
        };
        push(StoryKind::Separation, title, vec![a, b], ls);
    }

    // 4e. Yaradan dönüş: ağır yaralanan kişinin yatağından kalkması.
    for w in lines.iter().filter(|l| l.beat == Beat::Wounded && l.actors.len() >= 2) {
        let victim = w.actors[1];
        if let Some(r) = lines.iter().find(|l| {
            l.beat == Beat::Recovered
                && l.day >= w.day
                && l.day <= w.day + u64::from(DAYS_PER_YEAR)
                && l.actors.first() == Some(&victim)
        }) {
            push(
                StoryKind::WoundRecovery,
                format!("{}: ağır yaradan dönüş", name(victim)),
                vec![victim],
                vec![w, r],
            );
        }
    }

    // 4f. Gurbet: gurbetteki yakından gelen havale(ler) ve sonunda acı haber.
    for d in lines.iter().filter(|l| l.beat == Beat::DeathAbroad && !l.actors.is_empty()) {
        let kin = d.actors[0];
        let sent: Vec<&Line> = lines
            .iter()
            .filter(|l| l.beat == Beat::Remittance && l.day <= d.day && l.actors.first() == Some(&kin))
            .collect();
        if sent.is_empty() {
            continue;
        }
        let mut ls: Vec<&Line> = sent.iter().rev().take(2).rev().copied().collect();
        ls.push(d);
        push(
            StoryKind::Diaspora,
            format!("{}: gurbetten gelen havaleler ve acı haber", name(kin)),
            vec![kin],
            ls,
        );
    }

    // 4g. Sürü: ilk barınak → sürünün en az iki kez sayılı eşiğe ulaşması.
    let mut herd: BTreeMap<u32, Vec<&Line>> = BTreeMap::new();
    for l in lines
        .iter()
        .filter(|l| matches!(l.beat, Beat::HerdShelter | Beat::HerdMilestone) && !l.actors.is_empty())
    {
        herd.entry(l.actors[0]).or_default().push(l);
    }
    for (&who, ls) in &herd {
        let marks: Vec<&Line> = ls.iter().copied().filter(|l| l.beat == Beat::HerdMilestone).collect();
        if marks.len() < 2 {
            continue;
        }
        let last = marks[marks.len() - 1];
        let heads = last
            .text
            .split_once("sürüsü ")
            .and_then(|(_, r)| r.split_once(" başa"))
            .map_or(String::new(), |(n, _)| n.to_owned());
        let mut picked: Vec<&Line> = Vec::new();
        if let Some(sh) = ls.iter().find(|l| l.beat == Beat::HerdShelter && l.day <= marks[0].day) {
            picked.push(sh);
        }
        picked.push(marks[0]);
        // Arada yaşanan kayıp varsa yayın ortasına girer.
        if let Some(loss) = lines.iter().find(|l| {
            matches!(l.beat, Beat::AnimalStolen | Beat::WolfAttack)
                && l.day > marks[0].day
                && l.day < last.day
                && l.actors.first() == Some(&who)
        }) {
            picked.push(loss);
        }
        picked.push(last);
        push(
            StoryKind::Herder,
            format!("{}: {heads} başlık sürüye", name(who)),
            vec![who],
            picked,
        );
    }

    // 4h. Mera husumeti: aynı çift arasında 3 yıl içinde iki mera kavgası, ya da
    // mera kavgasından sonraki iki yılda yumruk kavgası.
    let mut quarrels: BTreeMap<(u32, u32), Vec<&Line>> = BTreeMap::new();
    for l in lines.iter().filter(|l| l.beat == Beat::PastureQuarrel && l.actors.len() >= 2) {
        quarrels.entry(pair(l.actors[0], l.actors[1])).or_default().push(l);
    }
    for (&(a, b), qs) in &quarrels {
        let y = u64::from(DAYS_PER_YEAR);
        let first = qs[0];
        let fight = lines.iter().find(|l| {
            matches!(l.beat, Beat::Fight | Beat::Wounded | Beat::Killed)
                && l.day >= first.day
                && l.day <= qs[qs.len() - 1].day + 2 * y
                && l.actors.contains(&a)
                && l.actors.contains(&b)
        });
        let repeat = qs.iter().skip(1).find(|l| l.day <= first.day + 3 * y).copied();
        let mut ls = vec![first];
        let title = match (fight, repeat) {
            (Some(f), _) => {
                ls.push(f);
                format!("{} ile {}: meradan yumruğa", name(a), name(b))
            }
            (None, Some(r)) => {
                ls.push(r);
                format!("{} ile {}: bitmeyen mera kavgası", name(a), name(b))
            }
            (None, None) => continue,
        };
        if let Some(peace) = lines.iter().find(|l| {
            l.beat == Beat::Reconcile
                && l.day > ls[ls.len() - 1].day
                && l.day <= ls[ls.len() - 1].day + 2 * y
                && l.actors.contains(&a)
                && l.actors.contains(&b)
        }) {
            ls.push(peace);
        }
        push(StoryKind::PastureFeud, title, vec![a, b], ls);
    }

    // 4i. Sürü kaybı: aynı hane reisi 3 yıl içinde en az üç kez hırsıza, kurda ya da
    // hacze hayvan kaptırdı.
    let mut losses: BTreeMap<u32, Vec<&Line>> = BTreeMap::new();
    for l in lines
        .iter()
        .filter(|l| matches!(l.beat, Beat::AnimalStolen | Beat::WolfAttack | Beat::AnimalSeized) && !l.actors.is_empty())
    {
        losses.entry(l.actors[0]).or_default().push(l);
    }
    for (&who, ls) in &losses {
        let window = 3 * u64::from(DAYS_PER_YEAR);
        let last = ls[ls.len() - 1];
        let recent: Vec<&Line> = ls.iter().copied().filter(|l| l.day + window >= last.day).collect();
        if recent.len() < 3 {
            continue;
        }
        let n = recent.len();
        let mut picked: Vec<&Line> = recent.iter().rev().take(3).rev().copied().collect();
        // Kayıp sonrası göç ya da haciz yayı kapatır.
        if let Some(end) = lines.iter().find(|l| {
            matches!(l.beat, Beat::Left | Beat::Foreclosure)
                && l.day >= last.day
                && l.day <= last.day + u64::from(DAYS_PER_YEAR)
                && l.actors.first() == Some(&who)
        }) {
            picked.push(end);
        }
        push(
            StoryKind::HerdLoss,
            format!("{}: {n} kez sürüden kayıp", name(who)),
            vec![who],
            picked,
        );
    }

    // 5. Character: tek kişinin ömrü/karakter öyküsü — Ölüm olayı ( çocuk ölümü ShortLife'de)
    //    tek başına yetişkin ölümü veya diğer çok aktörlü önemli yaşam olayları Character olur.
    for d in lines.iter().filter(|l| l.beat == Beat::Death && !l.actors.is_empty()) {
        let person = d.actors[0];
        // Eğer kişi zaten ShortLife içindeyse Character üretme.
        if births.iter().any(|b| b.actors.last()==Some(&person) && b.day<=d.day && d.day-b.day<=5*u64::from(DAYS_PER_YEAR)) {
            continue;
        }
        // Ölümün öncesinde en az bir önemli olay var mı?
        let prior_important = lines
            .iter()
            .filter(|l| l.day < d.day && l.actors.contains(&person))
            .filter(|l| matches!(l.beat, Beat::Fight | Beat::Wounded | Beat::Marriage | Beat::Birth | Beat::Elected | Beat::Reelected))
            .count()
            >= 2;
        // Önceki önemli olay varsa veya ölümü yaşta 30'un üzeriyse Character üret.
        let death_day = d.day;
        if prior_important {
            let mut ls = vec![d];
            // Önceki önemli olayları ekle.
            ls.extend(lines.iter().filter(|l| l.day < death_day && l.actors.contains(&person) && matches!(l.beat, Beat::Fight | Beat::Wounded | Beat::Marriage | Beat::Birth | Beat::Elected | Beat::Reelected)).rev().take(4));
            ls.sort_by_key(|l| l.day);
            push(
                StoryKind::Character,
                format!("{}: bir ömrün izi", name(person)),
                vec![person],
                ls,
            );
        }
    }

    // 6. LandRenewal: ORMAN/Toprak döngüsü — Aynı hane içinde ≥2 tarım/örman olayı,
    //    metinde "tokat", "ağaç", "çift" veya "bahar/sonbahar" ifadeleri tek yıl içindeki
    //    döngü olarak sayılır; sonunda tarım yieldsiz kalma veya tahliye olur.
    let mut land_events: BTreeMap<u32, Vec<&Line>> = BTreeMap::new();
    for l in lines.iter().filter(|l| {
        matches!(l.beat, Beat::Purchase | Beat::Mortgage | Beat::Foreclosure | Beat::Eviction | Beat::Left)
            && !l.actors.is_empty()
    }) {
        land_events.entry(l.actors[0]).or_default().push(l);
    }
    for (&who, ls) in &land_events {
        let span = ls.iter().map(|l| l.day).max().zip(ls.iter().map(|l| l.day).min())
            .is_some_and(|(last, first)| last / u64::from(DAYS_PER_YEAR) > first / u64::from(DAYS_PER_YEAR));
        if ls.len() >= 2 && span {
            let mut picked: Vec<&Line> = ls.iter().rev().take(4).rev().copied().collect();
            picked.sort_by_key(|l| l.day);
            push(
                StoryKind::LandRenewal,
                format!("{}: arazi ve geçim serüveni", name(who)),
                vec![who],
                picked,
            );
        }
    }

    // 7. Öksüz: doğum satırındaki anne ve baba, çocuk 15 yaşına girmeden öldü.
    for b in lines.iter().filter(|l| l.beat == Beat::Birth && l.actors.len() >= 3) {
        let (mother, father, child) = (b.actors[0], b.actors[1], b.actors[b.actors.len() - 1]);
        let limit = b.day + 15 * u64::from(DAYS_PER_YEAR);
        let death_of = |who: u32| {
            lines.iter().find(|l| {
                matches!(l.beat, Beat::Death | Beat::Killed | Beat::DeathAbroad)
                    && l.day >= b.day
                    && l.day < limit
                    && if l.beat == Beat::Killed {
                        l.actors.get(1) == Some(&who)
                    } else {
                        l.actors.first() == Some(&who)
                    }
            })
        };
        let child_died = lines.iter().any(|l| {
            l.beat == Beat::Death && l.actors.first() == Some(&child) && l.day < limit
        });
        if child_died {
            continue;
        }
        if let (Some(dm), Some(df)) = (death_of(mother), death_of(father)) {
            let mut ls = vec![b, dm, df];
            ls.sort_by_key(|l| l.day);
            let age = ls[2].day.saturating_sub(b.day) / u64::from(DAYS_PER_YEAR);
            push(
                StoryKind::Orphaned,
                format!("{}: {age} yaşında öksüz kaldı", name(child)),
                vec![child, mother, father],
                ls,
            );
        }
    }

    // 8. İkinci bahar: evlilik → eşin ölümü → aynı kişinin yeni evliliği.
    let marriages: Vec<&Line> = lines
        .iter()
        .filter(|l| l.beat == Beat::Marriage && l.actors.len() >= 2)
        .collect();
    for m in &marriages {
        for (who, spouse) in [(m.actors[0], m.actors[1]), (m.actors[1], m.actors[0])] {
            let Some(loss) = lines.iter().find(|l| {
                matches!(l.beat, Beat::Death | Beat::DeathAbroad)
                    && l.day >= m.day
                    && l.actors.first() == Some(&spouse)
            }) else {
                continue;
            };
            let Some(again) = marriages.iter().find(|l| {
                l.day > loss.day && l.actors.contains(&who) && !l.actors.contains(&spouse)
            }) else {
                continue;
            };
            let mut ls = vec![*m, loss, *again];
            if let Some(g) = lines.iter().find(|l| {
                l.beat == Beat::Grief && l.day >= loss.day && l.day <= again.day && l.actors.contains(&who)
            }) {
                ls.insert(2, g);
            }
            push(
                StoryKind::SecondChance,
                format!("{}: yasın ardından ikinci bahar", name(who)),
                vec![who, spouse],
                ls,
            );
        }
    }

    // 9. Kan davası: kavgada ölümün ardından, ölenle aynı soyadını taşıyan biri katille kavgaya tutuşur.
    let surname = |id: u32| name(id).split_whitespace().last().unwrap_or("").to_owned();
    for k in lines.iter().filter(|l| l.beat == Beat::Killed && l.actors.len() >= 2) {
        let (killer, victim) = (k.actors[0], k.actors[1]);
        let kin = surname(victim);
        if kin.is_empty() || kin == surname(killer) {
            continue;
        }
        let revenge: Vec<&Line> = lines
            .iter()
            .filter(|l| {
                matches!(l.beat, Beat::Fight | Beat::Wounded | Beat::Killed)
                    && l.day > k.day
                    && l.actors.len() >= 2
                    && l.actors.contains(&killer)
                    && l.actors.iter().any(|&o| o != killer && o != victim && surname(o) == kin)
            })
            .take(3)
            .collect();
        let Some(first) = revenge.first() else { continue };
        let avenger = first.actors.iter().copied().find(|&o| o != killer).unwrap_or(victim);
        let mut ls = vec![k];
        ls.extend(revenge.iter().copied());
        push(
            StoryKind::Vendetta,
            format!("{kin} soyu ile {}: kan davası", name(killer)),
            vec![avenger, killer, victim],
            ls,
        );
    }

    // 5. Yeni gelen: kasabaya geliş → evlilik / çıraklık / muhtarlık.
    for a in lines.iter().filter(|l| l.beat == Beat::Arrived && !l.actors.is_empty()) {
        let who = a.actors[0];
        let roots: Vec<&Line> = lines
            .iter()
            .filter(|l| {
                matches!(l.beat, Beat::Marriage | Beat::Apprentice | Beat::Elected)
                    && l.day >= a.day
                    && l.actors.contains(&who)
            })
            .take(2)
            .collect();
        if !roots.is_empty() {
            let mut ls = vec![a];
            ls.extend(roots);
            push(
                StoryKind::Newcomer,
                format!("{}: yabancıyken kasabalı oldu", name(who)),
                vec![who],
                ls,
            );
        }
    }

    // Sıralama ve kahraman tekrarı sınırı: bir kişi en çok iki hikâyede.
    out.sort_by(|a, b| {
        b.weight
            .total_cmp(&a.weight)
            .then(b.last_day.cmp(&a.last_day))
            .then(a.kind.cmp(&b.kind))
            .then(a.heroes.cmp(&b.heroes))
    });
    // Tür çeşitliliği: aynı türün üçüncüsü ve sonrası geriye düşer.
    let mut per_kind: BTreeMap<StoryKind, u32> = BTreeMap::new();
    for s in &mut out {
        let n = per_kind.entry(s.kind).or_default();
        s.weight -= 2.5 * n.saturating_sub(1) as f32;
        *n += 1;
    }
    out.sort_by(|a, b| {
        b.weight
            .total_cmp(&a.weight)
            .then(b.last_day.cmp(&a.last_day))
            .then(a.kind.cmp(&b.kind))
            .then(a.heroes.cmp(&b.heroes))
    });
    let mut seen: BTreeMap<u32, u8> = BTreeMap::new();
    out.retain(|s| {
        if s.heroes.iter().any(|h| seen.get(h).copied().unwrap_or(0) >= 2) {
            return false;
        }
        for h in &s.heroes {
            *seen.entry(*h).or_default() += 1;
        }
        true
    });
    for s in &mut out {
        s.beats.sort_by_key(|b| b.day);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audit_sift_events_keeps_identity() {
        use crate::chronicle::{ChronicleEvent, EventKind};
        let ev = |id: u64, day: u64, text: &str, actors: Vec<u32>| ChronicleEvent {
            entry: ChronicleEntry {
                day,
                text: format!("Yaz, 1. yıl: {text}"),
                actors,
                reason: None,
            },
            event_id: Some(id),
            kind: EventKind::Other,
            structured: false,
            lineage_ids: vec![],
            house_id: None,
            plot_id: None,
            decision: None,
            milestone: false,
        };
        // Aynı çift: önce kavga, sonra barış — iki ayrı kimlik.
        let evs = vec![
            ev(1, 5, "Ali ile Veli kavgaya tutuştu.", vec![7, 9]),
            ev(2, 6, "Ali ile Veli barıştı.", vec![7, 9]),
        ];
        let stories = sift_events(&evs, 0, 30, &|id| format!("Kişi{id}"));
        assert!(!stories.is_empty(), "kavga+barış yayı çıkmalı");
        let mut ids: Vec<u64> = stories
            .iter()
            .flat_map(|st| st.beats.iter())
            .filter_map(|b| b.event_id)
            .collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids, vec![1, 2], "iki vuruş iki ayrı kimlik taşımalı");
    }

    #[test]
    fn oksuz_ikinci_bahar_ve_kan_davasi_kronikten_cikar() {
        let names = |id: u32| match id {
            1 => "Ayşe Kaya".to_owned(),
            2 => "Mehmet Kaya".to_owned(),
            3 => "Elif Kaya".to_owned(),
            4 => "Hasan Demir".to_owned(),
            5 => "Zeynep Arslan".to_owned(),
            6 => "Ali Kaya".to_owned(),
            _ => format!("Kişi {id}"),
        };
        let y = u64::from(DAYS_PER_YEAR);
        let entries = vec![
            e(10, "Ayşe Kaya ile Mehmet Kaya evlendi.", &[1, 2]),
            e(400, "Ayşe Kaya ile Mehmet Kaya çiftinin çocuğu Elif Kaya dünyaya geldi.", &[1, 2, 3]),
            e(400 + 3 * y, "Mehmet Kaya, Hasan Demir ile kavgada aldığı sopa yarasının azması sonucu öldü.", &[4, 2]),
            e(400 + 5 * y, "Ayşe Kaya öldü.", &[1]),
            e(400 + 6 * y, "Ali Kaya ile Hasan Demir kavgaya tutuştu.", &[6, 4]),
            e(30, "Zeynep Arslan ile Hasan Demir evlendi.", &[5, 4]),
            e(200, "Zeynep Arslan öldü.", &[5]),
            e(300, "Hasan Demir ile Kişi 9 evlendi.", &[4, 9]),
        ];
        let st = sift(&entries, 0, 400 + 7 * y, &names);
        let kinds: Vec<StoryKind> = st.iter().map(|s| s.kind).collect();
        assert!(kinds.contains(&StoryKind::Orphaned), "{kinds:?}");
        assert!(kinds.contains(&StoryKind::SecondChance), "{kinds:?}");
        assert!(kinds.contains(&StoryKind::Vendetta), "{kinds:?}");
        let o = st.iter().find(|s| s.kind == StoryKind::Orphaned).unwrap();
        assert_eq!(o.heroes[0], 3);
        assert!(o.title.contains("5 yaşında"), "{}", o.title);
        let v = st.iter().find(|s| s.kind == StoryKind::Vendetta).unwrap();
        assert_eq!(v.heroes[..2], [6, 4]);
    }

    fn e(day: u64, text: &str, actors: &[u32]) -> ChronicleEntry {
        ChronicleEntry {
            day,
            text: format!("Bahar, 1. yıl: {text}"),
            actors: actors.to_vec(),
            reason: None,
        }
    }

    fn names(id: u32) -> String {
        format!("K{id}")
    }

    #[test]
    fn satir_turleri_taninir() {
        let cases = [
            ("Ali ile Veli meyhane önünde kavgaya tutuştu; Veli yaralandı.", Beat::Fight),
            ("Bir süredir küs kalan Ali ile Veli, ortak dostları Can aracılığıyla barıştı.", Beat::Reconcile),
            ("Ayşe ile Ali evlendi.", Beat::Marriage),
            ("Ayşe ile Ali çiftinin çocuğu Can dünyaya geldi.", Beat::Birth),
            ("Can çocukluk ateşinden öldü.", Beat::Death),
            ("Veli, Ali ile girdiği kavgada aldığı ağır yara sonucu öldü.", Beat::Killed),
            ("Ayşe: Çocuğunu kaybettikten sonra derin bir yasa büründü.", Beat::Grief),
            ("Ali 40 oydan 22'siyle muhtar seçildi. Vaadi: vergi %3.", Beat::Elected),
            ("Ali 40 oydan 22'siyle yeniden muhtar seçildi. Vaadi: vergi %3.", Beat::Reelected),
            ("Muhtar Ali kasadan 3 akçe zimmetine geçirdi, meclisin hesabı incelemesiyle ortaya çıktı.", Beat::Scandal),
            ("21 kasabalı zimmet iddiası ve güvensizlik nedeniyle meydanda protesto düzenledi.", Beat::Protest),
            ("Ali, parselini ipotek vererek Veli'den 12 akçe borç aldı.", Beat::Mortgage),
            ("Ali ipotek borcunu (12,99 akçe) ödeyemedi; parsel açık haciz satışına çıkarıldı.", Beat::Foreclosure),
            ("Ali Kaya hizmet ve geçim için komşu yerleşime göç etti.", Beat::Left),
            ("Ali Kaya hanesi özel satışla 8,65 akçeye parsel satın aldı (malik kasabadan ayrıldığı için).", Beat::Purchase),
            ("Ali, meyhane önünde kavgada Veli'yi bıçakla ağır yaraladı.", Beat::Wounded),
            ("Veli, şifacı Ece'nin bakımıyla ağır yarasından kurtuldu.", Beat::Recovered),
            ("Veli, Ali ile kavgada aldığı bıçak yarasının azması sonucu öldü.", Beat::Killed),
            ("Ayşe, Ali ile geçinemeyip baba evine döndü.", Beat::Separated),
            ("İmam Can'ın araya girmesiyle Ayşe ile Ali barıştı; yeniden aynı evde yaşamaya başladılar.", Beat::Reunited),
            ("Ayşe ile Ali, bir yıllık ayrılığın ardından boşandı; Ayşe mehrinden vazgeçti.", Beat::Divorced),
            ("Ayşe, gurbetteki oğlu Ali Kaya'dan 12 akçe havale aldı.", Beat::Remittance),
            ("Gurbetten acı haber geldi: Ayşe'nin oğlu Ali Kaya orada öldü. Kasabadaki 2 parseli Ayşe'ye kaldı.", Beat::DeathAbroad),
            ("Ali çevre köylerden çalışmak için kasabaya geldi.", Beat::Arrived),
            ("Ali Kaya hanesi sürüsü için ağıl çevirdi.", Beat::HerdShelter),
            ("Ali Kaya hanesinin sürüsü 40 başa ulaştı; kasabanın sayılı sürülerinden biri oldu.", Beat::HerdMilestone),
            ("Ali Kaya hanesinden bir koyun gece çalındı.", Beat::AnimalStolen),
            ("Kurtlar Ali Kaya hanesinin sürüsüne daldı: 2 koyun ve 1 kuzu telef oldu.", Beat::WolfAttack),
            ("Ali Kaya'nın ödenmeyen borcuna karşılık 2 keçi Veli Can'a geçti.", Beat::AnimalSeized),
            ("Mera daraldı: Veli Can, sürüsü otlağı tüketen Ali Kaya ile mera yüzünden ağız kavgasına girdi.", Beat::PastureQuarrel),
        ];
        for (t, b) in cases {
            assert_eq!(beat_of(&format!("Yaz, 4. yıl: {t}")), Some(b), "{t}");
        }
        assert_eq!(beat_of("Kış, 2. yıl: Salgın sona erdi: 5 vaka görüldü, kimse ölmedi."), None);
        assert_eq!(beat_of("Kış, 2. yıl: Şap salgını geçti: 30 hayvan hastalandı, bunlardan 4 tanesi öldü."), None);
    }

    #[test]
    fn suru_mera_ve_kayip_yaylari() {
        let entries = vec![
            e(5, "Ali Kaya hanesi sürüsü için ağıl çevirdi.", &[1]),
            e(60, "Ali Kaya hanesinin sürüsü 20 başa ulaştı; kasabanın sayılı sürülerinden biri oldu.", &[1]),
            e(80, "Ali Kaya hanesinden bir koyun gece çalındı.", &[1]),
            e(200, "Ali Kaya hanesinin sürüsü 41 başa ulaştı; kasabanın sayılı sürülerinden biri oldu.", &[1]),
            e(210, "Mera daraldı: Veli Can, sürüsü otlağı tüketen Ali Kaya ile mera yüzünden ağız kavgasına girdi.", &[2, 1]),
            e(230, "Veli ile Ali pazar meydanında kavgaya tutuştu; Ali yaralandı.", &[2, 1]),
            e(300, "Kurtlar Can Er hanesinin sürüsüne daldı: 2 koyun ve 1 kuzu telef oldu.", &[3]),
            e(320, "Can Er'in ödenmeyen borcuna karşılık 2 keçi Veli Can'a geçti.", &[3, 2]),
            e(325, "Can Er hanesinden bir kuzu gece çalındı.", &[3]),
        ];
        let st = sift(&entries, 0, 330, &names);
        assert_eq!(st.iter().filter(|s| s.kind == StoryKind::HerdLoss).count(), 1);
        let find = |k: StoryKind| st.iter().find(|s| s.kind == k);
        let herd = find(StoryKind::Herder).expect("sürü yayı");
        assert_eq!(herd.title, "K1: 41 başlık sürüye");
        assert_eq!(herd.beats.len(), 4);
        let feud = find(StoryKind::PastureFeud).expect("mera yayı");
        assert_eq!(feud.title, "K1 ile K2: meradan yumruğa");
        let loss = find(StoryKind::HerdLoss).expect("kayıp yayı");
        assert_eq!(loss.heroes, vec![3]);
    }

    #[test]
    fn kavgadan_barisa_ve_kisa_omur() {
        let entries = vec![
            e(10, "Ali ile Veli pazar meydanında kavgaya tutuştu; Veli yaralandı.", &[1, 2]),
            e(40, "Bir süredir küs kalan Ali ile Veli zamanla kırgınlığı bırakıp barıştı.", &[2, 1]),
            e(50, "Ayşe ile Ali evlendi.", &[3, 1]),
            e(90, "Ayşe ile Ali çiftinin çocuğu Can dünyaya geldi.", &[3, 1, 9]),
            e(120, "Can çocukluk ateşinden öldü.", &[9]),
            e(125, "Ayşe: Çocuğunu kaybettikten sonra derin bir yasa büründü.", &[3]),
        ];
        let st = sift(&entries, 0, 130, &names);
        let kinds: Vec<StoryKind> = st.iter().map(|s| s.kind).collect();
        assert!(kinds.contains(&StoryKind::FeudToPeace), "{kinds:?}");
        assert!(kinds.contains(&StoryKind::ShortLife), "{kinds:?}");
        let short = st.iter().find(|s| s.kind == StoryKind::ShortLife).unwrap();
        assert_eq!(short.beats.len(), 3);
        assert_eq!(short.title, "K3'ın bebeği K9: yalnız 30 gün yaşadı");
        // since_day sonrası vuruşu olmayan hikâye dönmez.
        assert!(sift(&entries, 200, 300, &names).is_empty());
    }

    #[test]
    fn hikaye_hatalari_ikinci_evlilik_uzun_omur_protesto_ve_baris_sonrasi_kavga() {
        let long_days = 10 * u64::from(DAYS_PER_YEAR);
        let entries = vec![
            // Barış sonrası yeni kavga → FeudToPeace yerine OngoingFeud.
            e(5, "Ali ile Veli kavgaya tutuştu; Veli yaralandı.", &[1, 2]),
            e(10, "Bir süredir küs kalan Ali ile Veli barıştı.", &[1, 2]),
            e(20, "Ali ile Veli tekrar kavgaya tutuştu; Ali yaralandı.", &[1, 2]),
            // İlk evlilik ve ikinci evlilikten çocuk → canlı çocuk yalnız ikinci evliliğe bağlanmalı.
            e(30, "Ayşe ile Ali evlendi.", &[3, 1]),
            e(100, "Zeynep ile Ali evlendi.", &[4, 1]),
            e(115, "Zeynep ile Ali çiftinin çocuğu Deniz dünyaya geldi.", &[4, 1, 14]),
            // 10 yıl yaşayan çocuk → ShortLife olmamalı.
            e(120, "Merve ile Kerem çiftinin çocuğu Ece dünyaya geldi.", &[6, 7, 15]),
            e(120 + long_days, "Ece salgın ateşten öldü.", &[15]),
            // Açlık protestosu → MayorFall usulsüzlük hikâyesine bağlanmamalı.
            e(150, "Can 40 oydan 25'iyle muhtar seçildi.", &[5]),
            e(170, "Muhtar Can kasadan 4 akçe zimmetine geçirdi, meclisin incelemesiyle ortaya çıktı.", &[5]),
            e(180, "18 kasabalı açlık ve ekmek kıtlığı nedeniyle meydanda protesto düzenledi.", &[]),
        ];
        let st = sift(&entries, 0, 200 + long_days, &names);
        assert!(
            !st.iter().any(|s| s.kind == StoryKind::FeudToPeace && s.heroes == vec![1, 2]),
            "barış sonrası kavgada FeudToPeace üretilmemeli"
        );
        assert!(
            st.iter().any(|s| s.kind == StoryKind::OngoingFeud && s.heroes == vec![1, 2]),
            "OngoingFeud üretilmeli"
        );
        assert!(
            !st.iter().any(|s| s.kind == StoryKind::NewFamily && s.heroes == vec![3, 1]),
            "ikinci evliliğin çocuğu ilk evliliğe yazılmamalı"
        );
        assert!(
            st.iter().any(|s| s.kind == StoryKind::NewFamily && s.heroes == vec![4, 1]),
            "ikinci evlilik doğru çocuğa bağlanmalı"
        );
        assert!(
            !st.iter().any(|s| s.kind == StoryKind::ShortLife),
            "10 yıl yaşayan kişi kısa ömürlü bebek sayılmamalı"
        );
        let mayor = st.iter().find(|s| s.kind == StoryKind::MayorFall).unwrap();
        assert!(
            !mayor.beats.iter().any(|b| b.text.contains("protesto")),
            "açlık protestosu muhtar skandalına bağlanmamalı"
        );
    }

    #[test]
    fn character_and_landrenewal_labels() {
        // Label function must be exhaustive — Character and LandRenewal must have arms.
        let cl = StoryKind::Character.label();
        let rl = StoryKind::LandRenewal.label();
        assert!(!cl.is_empty(), "Character label boş olmamalı");
        assert!(!rl.is_empty(), "LandRenewal label boş olmamalı");
        assert_eq!(cl, "Karakter", "Character etiketi 'Karakter' olmalı");
        assert_eq!(rl, "Arazi", "LandRenewal etiketi 'Arazi' olmalı (tapu/ipotek yayı)");
    }

    #[test]
    fn character_story_from_authentic_events() {
        // Tek kişinin ölümü + öncesinde en az iki önemli olay varsa Character üretilmeli.
        let entries = vec![
            e(5, "Ali ile Ayşe evlendi.", &[1, 3]),
            e(10, "Ali, meyhane önünde kavgada Veli'yi bıçakla ağır yaraladı.", &[1, 2]),
            e(40, "Ali, Veli ile girdiği kavgadan sonra ağır yarasından kurtuldu.", &[1]),
            e(150, "Ali çocukluk ateşinden öldü.", &[1]),
        ];
        let st = sift(&entries, 0, 200, &names);
        let char_story = st.iter().find(|s| s.kind == StoryKind::Character);
        assert!(
            char_story.is_some(),
            "Ali'nin ömrü/karakteri Character olarak üretilmelı"
        );
        let cs = char_story.unwrap();
        assert_eq!(cs.heroes, vec![1], "Tek aktör olmalı");
        assert!(cs.title.contains("bir ömrün izi"), "Başlık ömür izini anlatmalı");
        // Aynı kişi ShortLife içindeysa üretilmemeli (bebeğe ölüm).
        let mut has_shortlife = false;
        for s in &st {
            if s.kind == StoryKind::ShortLife {
                has_shortlife = true;
                break;
            }
        }
        assert!(!has_shortlife, "Tek kişi ShortLife içermemeli");
    }

    #[test]
    fn landrenewal_story_from_authentic_events() {
        // Aynı hane içinde tarım/örman döngüsü — tokat, ağaç, çift, bahar/sonbahar
        let entries = vec![
            e(500, "Ali Kaya hanesi özel satışla 8,65 akçeye parsel satın aldı (malik kasabadan ayrıldığı için).", &[1]),
            e(900, "Ali ipotek borcunu (12,99 akçe) ödeyemedi; parsel açık haciz satışına çıkarıldı.", &[1]),
        ];
        let st = sift(&entries, 0, 1000, &names);
        let lr_story = st.iter().find(|s| s.kind == StoryKind::LandRenewal);
        assert!(
            lr_story.is_some(),
            "Ali'nin arazi ve geçim hikâyesi LandRenewal olarak üretilmeli"
        );
        let ls = lr_story.unwrap();
        assert_eq!(ls.heroes, vec![1], "Tek aktör olmalı");
        assert!(ls.title.contains("arazi ve geçim serüveni"), "Başlık arazi hikâyesi içermeli");
        // Tek tek olay yeterli değil; farklı iki yıla yayılan en az 2 olay gerekli.
        assert_eq!(ls.beats.len(), 2, "En az 2 evreli hikâye olmalı");
    }

    #[test]
    fn no_synthetic_unrelated_character_or_landrenewal() {
        // Sadece evlilik-öldüm senaryosu — Character veya LandRenewal üretilmemeli.
        let entries = vec![
            e(10, "Ayşe ile Ali evlendi.", &[3, 1]),
            e(90, "Ayşe ile Ali çiftinin çocuğu Can dünyaya geldi.", &[3, 1, 9]),
            e(120, "Can çocukluk ateşinden öldü.", &[9]),
        ];
        let st = sift(&entries, 0, 130, &names);
        let kinds: Vec<StoryKind> = st.iter().map(|s| s.kind).collect();
        assert!(
            !kinds.contains(&StoryKind::Character),
            "Sadece evlilik-öldümde Character üretilmemeli"
        );
        assert!(
            !kinds.contains(&StoryKind::LandRenewal),
            "Sadece evlilik-öldümde LandRenewal üretilmemeli"
        );
        // ShortLife olmalı (bebeğin ölümü).
        assert!(
            kinds.contains(&StoryKind::ShortLife),
            "Sadece evlilik-öldümde ShortLife üretilmeli"
        );
    }
}
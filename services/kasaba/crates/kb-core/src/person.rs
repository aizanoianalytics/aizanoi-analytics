//! Kimlik, kalıtım, ihtiyaçlar ve ilişki belleği.
use crate::{
    bot::SelfMem,
    economy::Stock,
    map::Tile,
    rng::Rng,
    Activity,
    Bubble,
    Dir,
    Look,
    PersonView,
    Sex,
    DAYS_PER_YEAR,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

pub(crate) const FEMALE: &[&str] = &[
    "Ada", "Ahu", "Aslı", "Ayşe", "Banu", "Başak", "Bengü", "Bilge", "Ceren", "Çağla", "Defne",
    "Deniz", "Derya", "Dilek", "Ece", "Elif", "Emel", "Esin", "Fatma", "Fidan", "Gökçe", "Gül",
    "Hande", "İpek", "Leyla", "Melek", "Nehir", "Özge", "Pınar", "Selin", "Sema", "Sevgi",
    "Yasemin", "Zehra",
];
pub(crate) const MALE: &[&str] = &[
    "Ahmet", "Ali", "Alp", "Arda", "Barış", "Berk", "Burak", "Can", "Cem", "Cihan", "Doğan", "Efe",
    "Emir", "Emre", "Engin", "Erhan", "Fırat", "Gökhan", "Hakan", "Hasan", "İlker", "Kerem",
    "Levent", "Mehmet", "Mert", "Murat", "Mustafa", "Oğuz", "Onur", "Orhan", "Osman", "Serkan",
    "Umut", "Yusuf",
];
pub(crate) const SURNAMES: &[&str] = &[
    "Akın", "Aksoy", "Arslan", "Aydın", "Bal", "Başar", "Bozkurt", "Bulut", "Can", "Çelik",
    "Demir", "Demirci", "Durmaz", "Erdoğan", "Ergin", "Esen", "Güneş", "Güven", "Kaplan", "Kara",
    "Kaya", "Keskin", "Koç", "Kurt", "Özkan", "Polat", "Sarı", "Sezer", "Taş", "Tekin", "Toprak",
    "Yıldız", "Yılmaz", "Yücel",
];

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Genome {
    pub generosity: f32,
    pub risk: f32,
    pub patience: f32,
    pub grudges: f32,
    pub honesty: f32,
    pub diligence: f32,
    pub sociability: f32,
    #[serde(default = "mid_trait")]
    pub curiosity: f32,
    #[serde(default = "mid_trait")]
    pub ambition: f32,
    #[serde(default = "mid_trait")]
    pub agreeableness: f32,
    #[serde(default = "mid_trait")]
    pub devotion: f32,
    /// Salt biyolojik bünye (sağlık/soğuk/bulaşma direnci); kişilik kaymasına girmez.
    #[serde(default = "mid_trait")]
    pub constitution: f32,
    /// Bilişsel yeti / zekâ genetik tabanı (kalıtım + 0–14 yaş gelişimsel sapmayla birleşir).
    #[serde(default = "mid_trait")]
    pub intellect: f32,
}

fn mid_trait() -> f32 {
    0.5
}

impl Genome {
    pub fn values(self) -> [f32; 12] {
        [
            self.generosity,
            self.risk,
            self.patience,
            self.grudges,
            self.honesty,
            self.diligence,
            self.sociability,
            self.curiosity,
            self.ambition,
            self.agreeableness,
            self.devotion,
            self.constitution,
        ]
    }
    /// Kişilik katmanının 11 psikolojik ekseni (`constitution` hariç).
    pub fn psych_values(self) -> [f32; 11] {
        [
            self.generosity,
            self.risk,
            self.patience,
            self.grudges,
            self.honesty,
            self.diligence,
            self.sociability,
            self.curiosity,
            self.ambition,
            self.agreeableness,
            self.devotion,
        ]
    }
    fn from(
        [generosity, risk, patience, grudges, honesty, diligence, sociability, curiosity, ambition, agreeableness, devotion, constitution]: [f32; 12],
    ) -> Self {
        Self {
            generosity,
            risk,
            patience,
            grudges,
            honesty,
            diligence,
            sociability,
            curiosity,
            ambition,
            agreeableness,
            devotion,
            constitution,
            intellect: 0.5,
        }
    }
    pub(crate) fn random(rng: &mut Rng) -> Self {
        // Çan biçimli dağılım (std ≈ 0,213; %97,2'si [0,08; 0,92] içinde):
        // doğal çeşitlilik korunur, uçlara yığılma olmaz ("kimse saf tip değildir").
        let mut g = Self::from(std::array::from_fn(|_| 0.65 * rng.unit() + 0.35 * rng.unit()));
        g.intellect = (0.50 * rng.unit() + 0.50 * rng.unit()).clamp(0.08, 0.92);
        g
    }
    pub(crate) fn inherit(self, other: Self, rng: &mut Rng) -> Self {
        let (a, b) = (self.values(), other.values());
        // Poligenik Mendel ayrışması (heterozigot varyansı ~ sqrt(p(1-p))):
        // merkezde genetik ve kişilik varyansını (~0,15–0,20) korur, uçlara yaklaştıkça
        // ayrışma doğal olarak daralır ve mutasyon dengesi seçilim/sürüklenmenin
        // herhangi bir ekseni 0 ya da 1'e kilitlemesini engeller.
        let mut g = Self::from(std::array::from_fn(|i| {
            let mid = (a[i] + b[i]) * 0.5;
            let spread = (4.0 * mid * (1.0 - mid)).clamp(0.06, 1.0);
            let seg = (rng.unit() - rng.unit()) * 0.39 * spread;
            let drift_guard = (0.5 - mid) * 0.09;
            (mid + seg + drift_guard).clamp(0.05, 0.95)
        }));
        // Zekâ genetik tabanı: anne-baba ortalaması ± ~0,08 poligenik Mendel ayrışması;
        // ek ±0,18 sapma 0–14 yaş beslenme/hastalık/okul/ev ortamı mekanizmasından doğar.
        let mid_iq = (self.intellect + other.intellect) * 0.5;
        let seg_iq = (rng.unit() - rng.unit()) * 0.16;
        let drift_iq = (0.5 - mid_iq) * 0.06;
        g.intellect = (mid_iq + seg_iq + drift_iq).clamp(0.08, 0.92);
        g
    }
}

/// Dinamik kişilik: 11 psikolojik eksen (`constitution` hariç).
/// Doğumda genomla eşit başlar; yaşam boyu genomun ±0,30 bandında kayar.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Personality {
    pub generosity: f32,
    pub risk: f32,
    pub patience: f32,
    pub grudges: f32,
    pub honesty: f32,
    pub diligence: f32,
    pub sociability: f32,
    pub curiosity: f32,
    pub ambition: f32,
    pub agreeableness: f32,
    pub devotion: f32,
}

impl Personality {
    pub const DELTA_MAX: f32 = 0.30;

    pub fn from_genome(g: Genome) -> Self {
        Self {
            generosity: g.generosity,
            risk: g.risk,
            patience: g.patience,
            grudges: g.grudges,
            honesty: g.honesty,
            diligence: g.diligence,
            sociability: g.sociability,
            curiosity: g.curiosity,
            ambition: g.ambition,
            agreeableness: g.agreeableness,
            devotion: g.devotion,
        }
    }
    pub fn values(self) -> [f32; 11] {
        [
            self.generosity,
            self.risk,
            self.patience,
            self.grudges,
            self.honesty,
            self.diligence,
            self.sociability,
            self.curiosity,
            self.ambition,
            self.agreeableness,
            self.devotion,
        ]
    }
    pub fn from_values(
        [generosity, risk, patience, grudges, honesty, diligence, sociability, curiosity, ambition, agreeableness, devotion]: [f32; 11],
    ) -> Self {
        Self {
            generosity,
            risk,
            patience,
            grudges,
            honesty,
            diligence,
            sociability,
            curiosity,
            ambition,
            agreeableness,
            devotion,
        }
    }
    /// Bot API v1 (`WbIo.genome`) için ilk 7 psikolojik eksen.
    pub fn bot_values(self) -> [f32; 7] {
        [
            self.generosity,
            self.risk,
            self.patience,
            self.grudges,
            self.honesty,
            self.diligence,
            self.sociability,
        ]
    }
    /// Her eksende `personality - genome` farkı.
    pub fn delta_from(self, g: Genome) -> [f32; 11] {
        let (p, gv) = (self.values(), g.psych_values());
        std::array::from_fn(|i| p[i] - gv[i])
    }
    /// Elastik genom çapası: her ekseni `[max(0, g-0.30), min(1, g+0.30)]` bandına kırpar.
    pub fn clamped_to(self, g: Genome) -> Self {
        let (p, gv) = (self.values(), g.psych_values());
        Self::from_values(std::array::from_fn(|i| {
            let lo = (gv[i] - Self::DELTA_MAX).max(0.);
            let hi = (gv[i] + Self::DELTA_MAX).min(1.);
            p[i].clamp(lo, hi)
        }))
    }
}

impl Default for Personality {
    fn default() -> Self {
        Self::from_values([0.5; 11])
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Job {
    Farm,
    Wood,
    Fish,
    Quarry,
    Mill,
    Bake,
    Smith,
    Rest,
}
impl Job {
    pub(crate) const WORK: [Self; 7] = [
        Self::Farm,
        Self::Wood,
        Self::Fish,
        Self::Quarry,
        Self::Mill,
        Self::Bake,
        Self::Smith,
    ];
    pub(crate) fn activity(self) -> Activity {
        match self {
            Self::Farm => Activity::Farming,
            Self::Wood => Activity::Woodcutting,
            Self::Fish => Activity::Fishing,
            Self::Quarry => Activity::Mining,
            Self::Mill | Self::Bake | Self::Smith => Activity::Crafting,
            Self::Rest => Activity::Idle,
        }
    }
}

/// Parça 4 hizmet ve üretim zinciri meslekleri (mevcut `Job` ve Bot API v1 ABI'sini bozmadan genişler).
pub const PROFESSION_COUNT: usize = 9;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Profession {
    Teacher = 0,
    Healer = 1,
    Imam = 2,
    Guard = 3,
    Clerk = 4,
    Shepherd = 5,
    Weaver = 6,
    Potter = 7,
    Butcher = 8,
}

impl Profession {
    pub const ALL: [Self; PROFESSION_COUNT] = [
        Self::Teacher,
        Self::Healer,
        Self::Imam,
        Self::Guard,
        Self::Clerk,
        Self::Shepherd,
        Self::Weaver,
        Self::Potter,
        Self::Butcher,
    ];
    pub const SERVICES: [Self; 5] = [
        Self::Teacher,
        Self::Healer,
        Self::Imam,
        Self::Guard,
        Self::Clerk,
    ];
    pub const PRODUCTION: [Self; 4] = [
        Self::Shepherd,
        Self::Weaver,
        Self::Potter,
        Self::Butcher,
    ];
    pub fn is_service(self) -> bool {
        (self as usize) < 5
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Teacher => "öğretmen",
            Self::Healer => "şifacı",
            Self::Imam => "imam",
            Self::Guard => "bekçi",
            Self::Clerk => "kâtip",
            Self::Shepherd => "çoban",
            Self::Weaver => "dokumacı",
            Self::Potter => "çömlekçi",
            Self::Butcher => "kasap",
        }
    }
    pub(crate) fn activity(self) -> Activity {
        match self {
            Self::Teacher => Activity::Teaching,
            Self::Healer => Activity::Healing,
            Self::Imam => Activity::Praying,
            Self::Guard => Activity::Patrolling,
            Self::Clerk => Activity::Crafting,
            Self::Shepherd => Activity::Herding,
            Self::Weaver | Self::Potter | Self::Butcher => Activity::Crafting,
        }
    }
    pub(crate) fn bubble(self) -> Option<Bubble> {
        match self {
            Self::Teacher => Some(Bubble::Book),
            Self::Healer => Some(Bubble::Medicine),
            Self::Imam => Some(Bubble::Prayer),
            Self::Guard => Some(Bubble::Shield),
            Self::Clerk => Some(Bubble::Book),
            Self::Shepherd | Self::Weaver | Self::Potter | Self::Butcher => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Needs {
    pub hunger: f32,
    pub energy: f32,
    pub social: f32,
    pub warmth: f32,
    pub health: f32,
    #[serde(default = "mid_need")]
    pub status: f32,
    #[serde(default = "mid_need")]
    pub belonging: f32,
    #[serde(default = "mid_need")]
    pub safety: f32,
    #[serde(default = "mid_need")]
    pub meaning: f32,
    #[serde(default = "mid_need")]
    pub fun: f32,
    #[serde(default = "mid_need")]
    pub hygiene: f32,
}

fn mid_need() -> f32 {
    0.6
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Interaction {
    Trade,
    Company,
    Gossip,
    Gift,
    Marriage,
    ShortWeight,
    Loan,
    Repaid,
    Default,
    Theft,
    FalseGossip,
    Embezzlement,
    ReturnedGift,
    FriendVisit,
    FriendGift,
    Courtship,
    CourtshipRejected,
    Jealousy,
    Estrangement,
    Reconciliation,
    Fight,
    Apprenticeship,
    Invention,
    Festival,
    Donation,
    Construction,
    Treatment,
    GuardCatch,
    Audit,
    Caravan,
    /// Muhtarın narh kararı (satıcıyı küstürür, alıcıyı sevindirir).
    Narh,
    /// Meclisin mera düzeni (otlak resmi ya da sürü sınırı).
    PastureRule,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct Memory {
    pub day: u64,
    pub other: u32,
    pub kind: Interaction,
}

#[derive(Serialize, Deserialize)]
pub struct Person {
    pub id: u32,
    pub name: String,
    pub surname: usize,
    pub sex: Sex,
    pub age_days: u32,
    pub parents: Option<[u32; 2]>,
    pub spouse: Option<u32>,
    pub children: Vec<u32>,
    pub household: u32,
    pub home: usize,
    pub look: Look,
    pub needs: Needs,
    pub inventory: Stock,
    pub coins: u64,
    pub skills: [f32; 7],
    pub trade_skill: f32,
    pub genome: Genome,
    #[serde(default)]
    pub personality: Personality,
    pub trust: BTreeMap<u32, f32>,
    pub memory: VecDeque<Memory>,
    pub habit: [f32; 7],
    pub(crate) law: crate::sim::PersonalLaw,
    pub job: Job,
    pub plan_reason: String,
    pub(crate) rng: Rng,
    pub(crate) job_score: f32,
    pub(crate) last_birth: Option<u64>,
    pub(crate) tile: Tile,
    pub(crate) dir: Dir,
    pub(crate) activity: Activity,
    pub(crate) bubble: Option<Bubble>,
    pub(crate) indoors: bool,
    pub(crate) going: Option<Journey>,
    pub(crate) market: bool,
    pub(crate) social: bool,
    /// Kişi bot hafızası (64 B).
    #[serde(default)]
    pub(crate) bot_mem: SelfMem,
    /// Faz 2 (G4/G5): yerleşimden (`home` slotu) ve ham soyadı dizisinden bağımsız soy kolu kimliği.
    #[serde(default)]
    pub lineage_id: u32,
}

#[derive(Serialize, Deserialize)]
pub(crate) struct Journey {
    pub start: Tile,
    pub goal: Tile,
    pub step: usize,
    pub arrive: Activity,
    pub indoors: bool,
    #[serde(default)]
    pub nav_version: u64,
    /// Kararla yola çıkış arasındaki kişisel hazırlık süresi (dakika). Beklerken
    /// kişi önceki yerinde/hâlinde kalır; yalnız hareketin zamanını değiştirir.
    #[serde(default)]
    pub wait: u16,
}

impl Person {
    pub(crate) fn founder(
        seed: u64,
        id: u32,
        sex: Sex,
        age: u32,
        surname: usize,
        home: usize,
        door: Tile,
    ) -> Self {
        let mut rng = Rng::stream(seed, 0x1000 + u64::from(id));
        let names = if sex == Sex::Female { FEMALE } else { MALE };
        // Özel soyad (dizin listenin dışında) `Sim::person` içinde yazılır.
        let name = format!("{} {}", names[rng.index(names.len())], SURNAMES.get(surname).copied().unwrap_or(""));
        let look = Look {
            skin: rng.index(7) as u8,
            hair_style: rng.index(8) as u8,
            hair_color: rng.index(8) as u8,
            outfit: rng.index(8) as u8,
        };
        let genome = Genome::random(&mut rng);
        let personality = Personality::from_genome(genome);
        let skills = std::array::from_fn(|_| {
            if age >= 14 {
                0.12 + 0.38 * rng.unit()
            } else {
                0.
            }
        });
        Self {
            id,
            name,
            surname,
            sex,
            age_days: age * DAYS_PER_YEAR,
            parents: None,
            spouse: None,
            children: vec![],
            household: home as u32,
            home,
            look,
            needs: Needs {
                hunger: 0.1,
                energy: 1.,
                social: 0.6,
                warmth: 0.8,
                health: 1.,
                status: 0.55,
                belonging: 0.65,
                safety: 0.70,
                meaning: 0.60,
                fun: 0.62,
                hygiene: 0.68,
            },
            inventory: Stock::default(),
            coins: 0,
            skills,
            trade_skill: 0.,
            genome,
            personality,
            trust: BTreeMap::new(),
            memory: VecDeque::new(),
            habit: [0.; 7],
            law: crate::sim::PersonalLaw::new(seed, id),
            job: Job::Rest,
            plan_reason: String::new(),
            rng,
            job_score: 0.,
            last_birth: None,
            tile: door,
            dir: Dir::Down,
            activity: Activity::Sleeping,
            bubble: Some(Bubble::Zzz),
            indoors: true,
            going: None,
            market: false,
            social: false,
            bot_mem: SelfMem::default(),
            lineage_id: 0,
        }
    }
    pub(crate) fn inherit(&mut self, mother: &Self, father: &Self) {
        self.parents = Some([mother.id, father.id]);
        self.lineage_id = if self.surname == father.surname && father.lineage_id > 0 {
            father.lineage_id
        } else if mother.lineage_id > 0 {
            mother.lineage_id
        } else {
            father.lineage_id
        };
        // Lamarck yok: çocuk yalnız ebeveynlerin GENOMUNU kalıtır, kişiliklerini değil.
        self.genome = mother.genome.inherit(father.genome, &mut self.rng);
        self.personality = Personality::from_genome(self.genome);
        self.needs.belonging = 0.78;
        self.needs.safety = 0.72;
        self.needs.fun = 0.72;
        self.needs.hygiene = 0.72;
        let mut choose = |x, y| if self.rng.index(2) == 0 { x } else { y };
        self.look = Look {
            skin: choose(mother.look.skin, father.look.skin),
            hair_style: choose(mother.look.hair_style, father.look.hair_style),
            hair_color: choose(mother.look.hair_color, father.look.hair_color),
            outfit: choose(mother.look.outfit, father.look.outfit),
        };
    }
    pub(crate) fn inherit_from_genome(
        &mut self,
        mother: &Self,
        father_id: u32,
        father_genome: Genome,
    ) {
        self.parents = Some([mother.id, father_id]);
        self.lineage_id = mother.lineage_id;
        self.genome = mother.genome.inherit(father_genome, &mut self.rng);
        self.personality = Personality::from_genome(self.genome);
        self.needs.belonging = 0.78;
        self.needs.safety = 0.72;
        self.needs.fun = 0.72;
        self.needs.hygiene = 0.72;
        self.look = mother.look;
    }
    pub(crate) fn age(&self) -> f32 {
        self.age_days as f32 / DAYS_PER_YEAR as f32
    }
    /// Kişinin etkin bilişsel yetisi (genetik taban + 0–14 yaş gelişimsel sapma).
    pub(crate) fn intellect(&self) -> f32 {
        (self.genome.intellect + self.law.intellect_dev).clamp(0.05, 0.98)
    }
    /// Kişinin halk gözündeki güncel itibar puanı (-1..=+1).
    pub fn reputation(&self) -> f32 {
        self.law.reputation()
    }
    pub(crate) fn attitude(&self, other: u32) -> f32 {
        self.trust.get(&other).copied().unwrap_or(0.)
    }
    pub(crate) fn remember(&mut self, day: u64, other: u32, kind: Interaction, change: f32) {
        if self.memory.len() == 32 {
            self.memory.pop_front();
        }
        self.memory.push_back(Memory { day, other, kind });
        let updated = (self.attitude(other) + change).clamp(-1., 1.);
        if updated.abs() >= 0.005 {
            self.trust.insert(other, updated);
        } else {
            self.trust.remove(&other);
        }
    }
    pub(crate) fn view(&self, width: u16, share: f32) -> PersonView {
        PersonView {
            id: self.id,
            name: self.name.clone(),
            household: self.household,
            sex: self.sex,
            age_years: self.age(),
            look: self.look,
            x: f32::from(self.tile % width),
            y: f32::from(self.tile / width),
            dir: self.dir,
            activity: self.activity,
            bubble: self.bubble,
            bubble_target: None,
            indoors: self.indoors,
            wealth: self.coins as f32 / 100. + share,
            residence: crate::ResidenceKind::OwnRight,
        }
    }
}

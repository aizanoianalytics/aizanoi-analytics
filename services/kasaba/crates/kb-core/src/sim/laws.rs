//! Kasabalı, pazar ve meclis arasındaki kalıcı durum.
use super::*;
use crate::person::{Genome, Needs, Personality};
use std::collections::{BTreeMap, VecDeque};

pub(crate) mod attraction;
mod caravan;
pub(crate) mod civic;
pub(crate) mod culture;
pub(crate) mod diaspora;
pub(crate) mod livestock;
mod health;
mod learning;
mod needs;
pub(crate) mod dwelling;
pub(crate) mod meadow;
pub(crate) mod narh;
mod politics;
pub(crate) mod power;
mod production;
pub(crate) mod property;
mod relations;
pub(crate) mod services;
mod social;
pub(crate) use caravan::CaravanState;
pub use livestock::LivestockStats;
pub(crate) use culture::CultureState;
pub use culture::{
    CultureMetrics, MAHLUL_DAYS, NORM_HELP, NORM_MARKET, NORM_QUOTA, OUTFLOW_PULL_CAP,
    OUTFLOW_PULL_PER_UNIT,
};
pub(crate) use property::DeadPersonEstateInfo;
pub(crate) use services::ServicePosts;

/// 150 yıllık "kimse saf tip değildir" ölçümü: aynı kişinin farklı durumlarda
/// dürüst/hileli, cömert/çekingen, kavgacı/barışçı veya kıskanç/yardımsever davranma oranları.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BehaviorMix {
    pub sellers_total: u64,
    pub sellers_never_cheated: u64,
    pub sellers_mixed: u64,
    pub sellers_always_cheated: u64,
    pub mixed_seller_honest_sales: u64,
    pub mixed_seller_total_sales: u64,
    pub donors_total: u64,
    pub donors_never_gave: u64,
    pub donors_mixed: u64,
    pub donors_always_gave: u64,
    pub mixed_donor_given: u64,
    pub mixed_donor_ops: u64,
    /// En az bir kez kavga etmiş toplam kişi sayısı.
    #[serde(default)]
    pub fighters_total: u64,
    /// Kavga etmiş kişiler arasında en az bir kez barışmış olanlar.
    #[serde(default)]
    pub fighters_reconciled: u64,
    /// En az bir kez kıskançlık yaşamış toplam kişi sayısı.
    #[serde(default)]
    pub jealous_total: u64,
    /// Kıskançlık yaşamış kişiler arasında zor günde yardım/hediye verenler.
    #[serde(default)]
    pub jealous_helped: u64,
    /// Kıskandığı kişinin kendisine zor günde yardım etmiş olanlar.
    #[serde(default)]
    pub jealous_helped_target: u64,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub struct Behavior {
    pub cheating: f32,
    pub generosity: f32,
}

/// Faz 4 P1: yeni kayıtlarda ve eksik alanlı eski kayıtlarda rezerv dolu başlar.
fn full_reserve() -> f32 {
    1.0
}

/// Ayrı yaşayan eşlerin kaydı (iki eşte de aynı kayıt tutulur).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Separation {
    pub with: u32,
    pub since: u64,
    pub initiator: u32,
    /// Evden ayrılıp yakınına sığınan eş.
    pub moved: Option<u32>,
    pub from_home: usize,
}

/// Kavga yarası: ağırlık her gün iyileşmeyle azalır; azarsa (enfeksiyon) iyileşme durur
/// ve ölüm riski doğar. Ölüm kavganın kendisinden değil yaranın seyrinden çıkar.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Wound {
    pub severity: f32,
    pub peak: f32,
    pub infected: bool,
    /// Yarayı açan kişi.
    pub by: u32,
    /// 1 = sopa/taş, 2 = bıçak.
    pub weapon: u8,
    pub day: u64,
    #[serde(default)]
    pub tended_by: Option<u32>,
}

#[derive(Serialize, Deserialize)]
pub(crate) struct PersonalLaw {
    habit: Behavior,
    pub(crate) reputation: f32,
    rng: Rng,
    signal: Option<(Bubble, u64)>,
    /// Balonun yöneldiği kişi (yalnız sunum: kim kime).
    #[serde(default)]
    signal_target: Option<u32>,
    voting_until: u64,
    pub(crate) jail_until: u64,
    pub(crate) convictions: u8,
    theft: Option<usize>,
    pub(crate) illness: u8,
    immune: u16,
    #[serde(default)]
    defaults: u8,
    last_short_weight: Option<(u32, u64)>,
    rumors: VecDeque<(u32, u32, u64, f32)>,
    #[serde(default)]
    pub(crate) shocks: VecDeque<PersonalityShock>,
    #[serde(default)]
    pub(crate) hunger_streak: u8,
    #[serde(default)]
    pub(crate) mourning_until: u64,
    /// Eşini kaybedenin evlilik ve flörte kapalı kaldığı son gün (dul yası; `widow_mourning_days`).
    #[serde(default)]
    pub(crate) widowed_until: u64,
    #[serde(default)]
    pub(crate) work_streak: u8,
    #[serde(default)]
    pub(crate) shift_logged: bool,
    #[serde(default)]
    pub(crate) sales_honest: u32,
    #[serde(default)]
    pub(crate) sales_cheated: u32,
    #[serde(default)]
    pub(crate) gifts_given: u32,
    #[serde(default)]
    pub(crate) gifts_declined: u32,
    #[serde(default)]
    pub(crate) first_winter_cheat_logged: bool,
    /// Küs olunan kişiler: `hedef_id -> başlangıç_günü`.
    #[serde(default)]
    pub(crate) estranged: BTreeMap<u32, u64>,
    /// Etkin flört süreci: `(aday_id, ilerleme 0..=4)`.
    #[serde(default)]
    pub(crate) courting: Option<(u32, u8)>,
    /// Reddedilme sonrası bekleme süresi: `aday_id -> bitiş_günü`.
    #[serde(default)]
    pub(crate) courtship_cooldown: BTreeMap<u32, u64>,
    /// Flört ve eş geçmişi (kronik dilinde, en fazla 8 kayıt).
    #[serde(default)]
    pub(crate) romance_history: VecDeque<String>,
    /// Etkin kıskançlık durumu: `(hedef_id, bitiş_günü)` — gen değil durumdur.
    #[serde(default)]
    pub(crate) jealous_of: Option<(u32, u64)>,
    /// En son kıskanılan kişi (zor günde yardım karışıklık ölçümü için).
    #[serde(default)]
    pub(crate) last_jealous_target: Option<u32>,
    /// Akşam bireysel ziyaret veya flört hedefi.
    #[serde(default)]
    pub(crate) visit_target: Option<u32>,
    /// Kavga görüntüsü bitiş tiki.
    #[serde(default)]
    pub(crate) fighting_until: u64,
    /// Meydan protestosuna katılım (bitiş günü).
    #[serde(default)]
    pub(crate) protesting_until: u64,
    /// Çırak için ustası `(usta_id, meslek)`.
    #[serde(default)]
    pub(crate) master: Option<(u32, Job)>,
    /// Usta için etkin çırakları `(çırak_id, meslek)`.
    #[serde(default)]
    pub(crate) apprentices: Vec<(u32, Job)>,
    /// Bu ustanın yetiştirip mezun ettiği çıraklar `(çırak_id, meslek)`.
    #[serde(default)]
    pub(crate) graduated_apprentices: Vec<(u32, Job)>,
    /// Kişinin geliştirdiği icatlar.
    #[serde(default)]
    pub(crate) inventions: Vec<String>,
    /// Parça 3 Okul kancası: eğitim düzeyi `0..=1`.
    #[serde(default)]
    pub(crate) school_education: f32,
    /// Parça 3 inşaat uzmanlığı becerileri (marangoz, duvarcı) ve gün içi şantiye ataması.
    #[serde(default)]
    pub(crate) carpenter_skill: f32,
    #[serde(default)]
    pub(crate) mason_skill: f32,
    #[serde(default)]
    pub(crate) builder_site: Option<(u32, crate::construction::BuilderTrade)>,
    #[serde(default)]
    pub(crate) construction_history: VecDeque<String>,
    /// Karışıklık ölçümü bayrakları ("kimse saf tip değil").
    #[serde(default)]
    pub(crate) ever_fought: bool,
    #[serde(default)]
    pub(crate) ever_reconciled: bool,
    #[serde(default)]
    pub(crate) ever_jealous: bool,
    #[serde(default)]
    pub(crate) ever_helped_while_jealous: bool,
    #[serde(default)]
    pub(crate) ever_helped_envied_target: bool,
    /// Doğum anındaki ebeveyn hane servet yüzdeliği (`0..=1`, kuşaklararası hareketlilik ölçümü).
    #[serde(default)]
    pub(crate) parent_wealth_rank: Option<f32>,
    /// Parça 4 hizmet/üretim meslek becerileri (9 meslek).
    #[serde(default)]
    pub(crate) ext_skills: [f32; crate::person::PROFESSION_COUNT],
    /// Günlük atanan hizmet veya üretim zinciri mesleği.
    #[serde(default)]
    pub(crate) active_profession: Option<crate::person::Profession>,
    /// Hizmet/meslek geçmişi (en fazla 8 kayıt).
    #[serde(default)]
    pub(crate) service_history: VecDeque<String>,
    /// Faz 1 (O1): yakalanmasa da dürüst kişide doğan içsel suçluluk (0..=1).
    #[serde(default)]
    pub(crate) guilt: f32,
    /// Faz 1 (O1): yakalanınca doğan toplumsal utanç (0..=1).
    #[serde(default)]
    pub(crate) shame: f32,
    /// Faz 1 (O1): art arda adil alışveriş/etkileşim sayacı (`FairTreatment` şoku için).
    #[serde(default)]
    pub(crate) honest_trade_streak: u16,
    /// Faz 1 (O6): kişinin bizzat bildiği zanaat/icat teknikleri (BitSet, 0..64).
    #[serde(default)]
    pub(crate) known_techniques: u64,
    /// Faz 1 (Nedensellik İzi): son önemli kararlar ve itici etken payları (en fazla 12).
    #[serde(default)]
    pub(crate) decisions: VecDeque<DecisionTrace>,
    /// Son izlenen iş/meslek yuvası (aynı işi tekrar tekrar günlüğe yığmamak için).
    #[serde(default)]
    pub(crate) last_job_trace: Option<u8>,
    /// Son eksik tartının kısa nedensellik özeti (yakalanırsa kronik reason alanına aktarılır).
    #[serde(default)]
    pub(crate) last_cheat_reason: Option<String>,
    /// Faz 1 (O8/SF04): kişinin daha önce evlenip evlenmediği (ilk evlilik yaşı ölçümü için).
    #[serde(default)]
    pub(crate) ever_married: bool,
    /// Faz 1 (O11/SF08): kişinin ustalık eşiğine (>=0.75) ulaştığı klasik işler bitmaskesi (0..7).
    #[serde(default)]
    pub(crate) mastered_jobs: u8,
    /// Faz 2 (G4): sürü/geçim ve yerel normdan türeyen onur skoru (0..=1; genomdan gelmez!).
    #[serde(default)]
    pub(crate) honor: f32,
    /// Faz 2 (G1/G6): kazanılan kavga sayısı (baskınlık yolu getirisi ölçümü için).
    #[serde(default)]
    pub(crate) fight_wins: u32,
    /// Faz 2 (G2): ömür boyu net haraç/koruma tahsilatı (iade ve cezalar düşülmüş, kuruş).
    #[serde(default)]
    pub(crate) extortion_net_lifetime: i64,
    /// Faz 4 P1: sağlık rezervi (0..1; dolu başlar, beslenme/bakım onarır, yük tüketir).
    /// Eski kayıtlarda 0 gelirse ilk ölüm adımında `health_reserve_init` üzerinden 1.0 sayılır.
    #[serde(default = "full_reserve")]
    pub(crate) health_reserve: f32,
    #[serde(default)]
    pub(crate) health_reserve_init: bool,
    /// Faz 4 P1: geri dönüşsüz kalıcı aşınma (≥0; yaşla ve onarılamayan yükle birikir).
    #[serde(default)]
    pub(crate) wear: f32,
    /// Faz 4 P2: süren gebeliğin vade günü (yoksa None). Doğum yalnız bu kaydın vadesinde olur.
    #[serde(default)]
    pub(crate) gestation_due: Option<u64>,
    /// Faz 4 P2: gebeliğin başladığı gün (kayıp/zamanlama denetimi için).
    #[serde(default)]
    pub(crate) gestation_start: Option<u64>,
    /// Gebelik başlangıcındaki biyolojik baba kimliği (baba ölse veya anne yeniden evlense bile korunur).
    #[serde(default)]
    pub(crate) gestation_father_id: Option<u32>,
    /// Gebelik başlangıcındaki biyolojik babanın genom kopyası (kalıtım için).
    #[serde(default)]
    pub(crate) gestation_father_genome: Option<crate::Genome>,
    /// Faz 4 P2: emzirmenin sürdüğü son gün (bu güne kadar yeni gebe kalma güçlü frenlidir).
    #[serde(default)]
    pub(crate) lactating_until: u64,
    /// Beslenme kalitesi: son öğünlerde kalorinin et/süt/yumurta/balık/pastırmadan gelen payı
    /// (yavaş ortalama). Sağlığı, hastalık direncini, doğurganlığı ve çocuk gelişimini etkiler.
    #[serde(default)]
    pub(crate) diet: f32,
    /// Faz 4 P2: emzirme yoğunluğu (0..1; bebek ölümü/kesilme ile düşer).
    #[serde(default)]
    pub(crate) nursing_intensity: f32,
    /// Kavgada alınmış ağır yara (sopa/bıçak); iyileşme ya da azma yolu günlük işler.
    #[serde(default)]
    pub(crate) wound: Option<Wound>,
    /// Son mahkûmiyet günü (utancın tazeliği için).
    #[serde(default)]
    pub(crate) last_conviction_day: u64,
    /// Son evlilik günü.
    #[serde(default)]
    pub(crate) married_day: u64,
    /// Eşinden ayrı yaşıyorsa ayrılık kaydı.
    #[serde(default)]
    pub(crate) separation: Option<Separation>,
    /// Boşandığı kişiler ve gün (en fazla 4).
    #[serde(default)]
    pub(crate) divorced: Vec<(u32, u64)>,
    /// Bilişsel yeti gelişimsel sapması (0–14 yaş beslenme/hastalık/okul/ev ortamı, `[-0.18, +0.18]`).
    #[serde(default)]
    pub(crate) intellect_dev: f32,
    /// Ömür boyu iş sayaçları (sıralamalar ve dönem kayıt defteri için; davranışı etkilemez).
    #[serde(default)]
    pub(crate) tally: LifeTally,
}

/// Kişinin ömür boyu biriken iş sayaçları (yalnız ölçüm).
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize)]
pub(crate) struct LifeTally {
    /// Klasik işlerde (tarla, odun, balık, taş, değirmen, fırın, demirci) çalışılan gün.
    pub work_days: u32,
    /// Bu günlerde üretilen malın o günkü piyasa değeri (kuruş; hasat hariç, brüt).
    pub output_cents: u64,
}

impl PersonalLaw {
    /// Boşandığı kişiyle yeniden evlenme ancak en az iki yıl geçmiş ve karşılıklı güven
    /// gerçekten onarılmışsa (>= 0,35) mümkündür.
    pub(crate) fn may_remarry(&self, other: u32, trust: f32, day: u64) -> bool {
        self.divorced.iter().all(|&(o, d)| {
            o != other || (day.saturating_sub(d) >= 2 * u64::from(DAYS_PER_YEAR) && trust >= 0.35)
        })
    }
    pub(crate) fn new(seed: u64, id: u32) -> Self {
        let mut rng = Rng::stream(seed, 0x1_0000_0000 + u64::from(id));
        let carpenter_skill = 0.08 + 0.22 * rng.unit();
        let mason_skill = 0.08 + 0.22 * rng.unit();
        let ext_skills = std::array::from_fn(|_| 0.06 + 0.18 * rng.unit());
        Self {
            habit: Behavior::default(),
            reputation: 0.,
            rng,
            signal: None,
            signal_target: None,
            voting_until: 0,
            jail_until: 0,
            convictions: 0,
            theft: None,
            illness: 0,
            immune: 0,
            defaults: 0,
            last_short_weight: None,
            rumors: VecDeque::new(),
            shocks: VecDeque::new(),
            hunger_streak: 0,
            mourning_until: 0,
            widowed_until: 0,
            work_streak: 0,
            shift_logged: false,
            sales_honest: 0,
            sales_cheated: 0,
            gifts_given: 0,
            gifts_declined: 0,
            first_winter_cheat_logged: false,
            estranged: BTreeMap::new(),
            courting: None,
            courtship_cooldown: BTreeMap::new(),
            romance_history: VecDeque::new(),
            jealous_of: None,
            last_jealous_target: None,
            visit_target: None,
            fighting_until: 0,
            protesting_until: 0,
            master: None,
            apprentices: Vec::new(),
            graduated_apprentices: Vec::new(),
            inventions: Vec::new(),
            school_education: 0.0,
            carpenter_skill,
            mason_skill,
            builder_site: None,
            construction_history: VecDeque::new(),
            ever_fought: false,
            ever_reconciled: false,
            ever_jealous: false,
            ever_helped_while_jealous: false,
            ever_helped_envied_target: false,
            parent_wealth_rank: None,
            ext_skills,
            active_profession: None,
            service_history: VecDeque::new(),
            guilt: 0.0,
            shame: 0.0,
            honest_trade_streak: 0,
            known_techniques: 0,
            decisions: VecDeque::new(),
            last_job_trace: None,
            last_cheat_reason: None,
            ever_married: false,
            mastered_jobs: 0,
            honor: 0.0,
            fight_wins: 0,
            extortion_net_lifetime: 0,
            health_reserve: 1.0,
            health_reserve_init: true,
            wear: 0.0,
            gestation_due: None,
            gestation_start: None,
            gestation_father_id: None,
            gestation_father_genome: None,
            lactating_until: 0,
            diet: 0.2,
            nursing_intensity: 0.0,
            wound: None,
            last_conviction_day: 0,
            married_day: 0,
            separation: None,
            divorced: Vec::new(),
            intellect_dev: 0.0,
            tally: LifeTally::default(),
        }
    }

    pub(crate) fn reputation(&self) -> f32 {
        self.reputation
    }

    pub(crate) fn convictions(&self) -> u8 {
        self.convictions
    }

    pub(crate) fn defaults(&self) -> u8 {
        self.defaults
    }

    pub(crate) fn is_estranged(&self, other: u32) -> bool {
        self.estranged.contains_key(&other)
    }

    pub(crate) fn jealous_target(&self, day: u64) -> Option<u32> {
        self.jealous_of
            .filter(|&(_, until)| until > day)
            .map(|(id, _)| id)
    }

    pub(crate) fn push_romance(&mut self, entry: String) {
        if self.romance_history.len() == 8 {
            self.romance_history.pop_front();
        }
        self.romance_history.push_back(entry);
    }

    pub(crate) fn push_construction(&mut self, entry: String) {
        if self.construction_history.len() == 8 {
            self.construction_history.pop_front();
        }
        self.construction_history.push_back(entry);
    }

    pub(crate) fn push_service(&mut self, entry: String) {
        if self.service_history.len() == 8 {
            self.service_history.pop_front();
        }
        self.service_history.push_back(entry);
    }

    pub(crate) fn push_decision(&mut self, trace: DecisionTrace) {
        if self.decisions.len() == 24 {
            self.decisions.pop_front();
        }
        self.decisions.push_back(trace);
    }
}

impl Person {
    pub(super) fn confined(&self, day: u64, quarantine: bool) -> bool {
        self.law.jail_until > day || self.law.illness >= if quarantine { 1 } else { 2 }
    }
    pub(crate) fn signal(&mut self, tick: u64, bubble: Bubble) {
        self.law.signal = Some((bubble, tick + 12));
        self.law.signal_target = None;
    }
    /// Karşı tarafı belli balon (ticaret, dedikodu, kavga, flört…). Yalnız sunum.
    pub(crate) fn signal_to(&mut self, tick: u64, bubble: Bubble, target: u32) {
        self.law.signal = Some((bubble, tick + 12));
        self.law.signal_target = (target != self.id).then_some(target);
    }
}

impl Laws {
    pub(crate) fn record_archived_behavior(&mut self, p: &Person) {
        let b = &mut self.behavior_mix;
        let total_sales = p.law.sales_honest + p.law.sales_cheated;
        if total_sales >= 5 {
            b.sellers_total += 1;
            if p.law.sales_cheated == 0 {
                b.sellers_never_cheated += 1;
            } else if p.law.sales_honest == 0 {
                b.sellers_always_cheated += 1;
            } else {
                b.sellers_mixed += 1;
                b.mixed_seller_honest_sales += u64::from(p.law.sales_honest);
                b.mixed_seller_total_sales += u64::from(total_sales);
            }
        }
        let total_gift_ops = p.law.gifts_given + p.law.gifts_declined;
        if total_gift_ops >= 3 {
            b.donors_total += 1;
            if p.law.gifts_given == 0 {
                b.donors_never_gave += 1;
            } else if p.law.gifts_declined == 0 {
                b.donors_always_gave += 1;
            } else {
                b.donors_mixed += 1;
                b.mixed_donor_given += u64::from(p.law.gifts_given);
                b.mixed_donor_ops += u64::from(total_gift_ops);
            }
        }
        if p.law.ever_fought {
            b.fighters_total += 1;
            if p.law.ever_reconciled {
                b.fighters_reconciled += 1;
            }
        }
        if p.law.ever_jealous {
            b.jealous_total += 1;
            if p.law.ever_helped_while_jealous || p.law.gifts_given > 0 {
                b.jealous_helped += 1;
            }
            if p.law.ever_helped_envied_target {
                b.jealous_helped_target += 1;
            }
        }
    }

    /// Zanaat verim çarpanı: canlı icat artışı + usta kaybından doğan geçici düşüş.
    #[cfg_attr(not(test), allow(dead_code))]
    pub(crate) fn craft_multiplier(&self, job: Job) -> f32 {
        if job == Job::Rest {
            return 1.0;
        }
        let j = job as usize;
        (1.0 + self.craft_invention_bonus[j] + self.craft_knowledge_loss[j]).clamp(0.75, 1.45)
    }

    pub(crate) fn total_debt_collateral(&self) -> u64 {
        self.debts.iter().map(|d| d.collateral).sum()
    }

    pub(crate) fn town_public(&self) -> TownPublic {
        TownPublic {
            mayor: self.stats.mayor_id.unwrap_or(u32::MAX),
            tax: self.stats.tax_rate,
            quotas: [
                self.stats.quotas[0].unwrap_or(0.),
                self.stats.quotas[1].unwrap_or(0.),
            ],
            quota_flags: (self.stats.quotas[0].is_some() as u32)
                | ((self.stats.quotas[1].is_some() as u32) << 1),
        }
    }
}

/// Para alanları akçenin yüzde biridir; kotalar günlük, kişi başı gerçek hasattır.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TownStats {
    pub cheat_rate: f64,
    pub cheats: u64,
    pub detected_cheats: u64,
    pub loans: u64,
    pub defaults: u64,
    pub thefts: u64,
    pub detected_thefts: u64,
    pub gifts: u64,
    pub treasury_cents: u64,
    pub mayor: Option<String>,
    pub mayor_id: Option<u32>,
    pub tax_rate: f32,
    pub penalty: f32,
    pub quotas: [Option<f32>; 2],
    pub quota_fines: u64,
    pub elections: u64,
    pub mayor_changes: u64,
    pub embezzlements: u64,
    pub mean_reputation: f32,
    pub sick: usize,
    pub infections: u64,
    pub disease_deaths: u64,
    #[serde(default)]
    pub serious_outbreaks: u64,
    pub quarantine: bool,
    pub road: f32,
    pub lamps: f32,
    pub well: f32,
    pub mean_cheating_habit: f32,
    pub mean_generosity_habit: f32,
    // Parça 2: sosyal, politik ve kültür sayaçları
    #[serde(default)]
    pub courtships: u64,
    #[serde(default)]
    pub courtship_rejections: u64,
    #[serde(default)]
    pub estrangements: u64,
    #[serde(default)]
    pub reconciliations: u64,
    #[serde(default)]
    pub fights: u64,
    #[serde(default)]
    pub jealousy_events: u64,
    #[serde(default)]
    pub petitions: u64,
    #[serde(default)]
    pub protests: u64,
    #[serde(default)]
    pub snap_elections: u64,
    #[serde(default)]
    pub apprenticeships: u64,
    #[serde(default)]
    pub inventions: u64,
    #[serde(default)]
    pub festivals: u64,
    #[serde(default)]
    pub donations: u64,
    #[serde(default)]
    pub knowledge_losses: u64,
    // Parça 3: dinamik harita, inşaat ve seçim istatistikleri
    #[serde(default)]
    pub house_count: usize,
    /// Dolu ev oranı (`dolu_ev / toplam_ev`, 0..1).
    #[serde(default)]
    pub house_occupancy: f32,
    /// Kapasite doluluk oranı (`nüfus / toplam_ev_kapasitesi`, 0..1).
    #[serde(default)]
    pub capacity_occupancy: f32,
    #[serde(default)]
    pub public_buildings: usize,
    #[serde(default)]
    pub fields_cleared: u64,
    #[serde(default)]
    pub active_constructions: usize,
    #[serde(default)]
    pub constructions_completed: u64,
    #[serde(default)]
    pub builder_work_days: u64,
    #[serde(default)]
    pub has_school: bool,
    #[serde(default)]
    pub has_infirmary: bool,
    #[serde(default)]
    pub has_guardhouse: bool,
    #[serde(default)]
    pub has_wall: bool,
    #[serde(default)]
    pub last_election_voters: usize,
    #[serde(default)]
    pub last_election_eligible: usize,
    #[serde(default)]
    pub last_election_candidates: usize,
    #[serde(default)]
    pub last_election_winner_votes: usize,
    // Parça 4: hizmet meslekleri, hayvancılık, kervan ve eşitsizlik metrikleri
    #[serde(default)]
    pub active_teacher: Option<String>,
    #[serde(default)]
    pub active_healer: Option<String>,
    #[serde(default)]
    pub active_imam: Option<String>,
    #[serde(default)]
    pub active_guards: usize,
    #[serde(default)]
    pub active_clerk: Option<String>,
    #[serde(default)]
    pub temple_pool_cents: u64,
    #[serde(default)]
    pub healer_cures: u64,
    #[serde(default)]
    pub guard_catches: u64,
    #[serde(default)]
    pub clerk_catches: u64,
    #[serde(default)]
    pub imam_reconciliations: u64,
    #[serde(default)]
    pub literacy_rate: f32,
    #[serde(default)]
    pub livestock: f32,
    #[serde(default)]
    pub pasture_capacity: f32,
    #[serde(default)]
    pub caravan_visits: u64,
    #[serde(default)]
    pub trade_imports_cents: u64,
    #[serde(default)]
    pub trade_exports_cents: u64,
    #[serde(default)]
    pub trade_balance_cents: i64,
    #[serde(default)]
    pub external_coins_cents: u64,
    #[serde(default)]
    pub has_pasture_pen: bool,
    #[serde(default)]
    pub has_weaver: bool,
    #[serde(default)]
    pub has_pottery: bool,
    #[serde(default)]
    pub has_caravan_post: bool,
    #[serde(default)]
    pub prof_work_days: [u64; crate::person::PROFESSION_COUNT],
    #[serde(default)]
    pub job_work_days: [u64; 7],
    /// Klasik mesleklerin toplam ödenen ücreti (kuruş).
    #[serde(default)]
    pub job_pay_cents: [u64; 7],
    /// Mal fiyatları (akçe), `Good` sırasıyla.
    #[serde(default)]
    pub prices: Vec<f32>,
    /// Gündelik ücret çarpanı.
    #[serde(default)]
    pub wage_multiplier: f32,
    #[serde(default)]
    pub active_professions: usize,
    #[serde(default)]
    pub household_gini: f64,
    #[serde(default)]
    pub adult_gini: f64,
    #[serde(default)]
    pub top10_share: f64,
    #[serde(default)]
    pub top10_household_share: f64,
    #[serde(default)]
    pub wealth_mobility: f64,
    // Faz 1: bilgi taşıyıcıları, ücret ve emek kıtlığı metrikleri
    #[serde(default)]
    pub techniques_known_active: usize,
    #[serde(default)]
    pub techniques_archived: usize,
    #[serde(default)]
    pub techniques_forgotten: u64,
    #[serde(default)]
    pub techniques_rediscovered: u64,
    #[serde(default)]
    pub mean_wage: f32,
    #[serde(default)]
    pub labor_wage_multiplier: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DebtDetail {
    #[serde(default)]
    pub borrower_id: Option<u32>,
    pub borrower: String,
    pub lender: String,
    pub principal_cents: u64,
    pub balance_cents: u64,
    pub interest_rate: f32,
    pub due_day: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TrustDetail {
    pub id: u32,
    pub name: String,
    pub value: f32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FamilyLink {
    pub id: u32,
    pub name: String,
    pub relation: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersonDetail {
    pub id: u32,
    pub name: String,
    pub age_years: f32,
    pub spouse: Option<String>,
    pub children: Vec<String>,
    pub parents: Vec<String>,
    pub family: Vec<FamilyLink>,
    pub job: Job,
    pub plan_reason: String,
    pub needs: Needs,
    pub inventory: Stock,
    pub household_stock: Stock,
    pub coins_cents: u64,
    #[serde(default)]
    pub home_coins_cents: u64,
    #[serde(default)]
    pub home_members: usize,
    pub debts: Vec<DebtDetail>,
    pub genome: Genome,
    pub personality: Personality,
    /// Her eksende `personality - genome` farkı (11 psikolojik eksen).
    pub personality_delta: [f32; 11],
    pub habit: Behavior,
    pub work_habits: [f32; 7],
    pub reputation: f32,
    /// Etkin zekâ (genom + 0–14 yaş gelişimi), 0..1.
    #[serde(default)]
    pub intellect: f32,
    /// Kasaba içi zekâ puanı (yaşayanlar ortalaması 100, sapma 15); bkz. `Sim::town_iq`.
    #[serde(default)]
    pub iq: Option<u16>,
    /// Kişilik kaymasında kullanılan en yakın 5 arkadaş (`F_i`).
    pub close_friends: Vec<TrustDetail>,
    /// Küs olunan kişiler.
    pub estranged: Vec<TrustDetail>,
    /// Etkin flört edilen kişi (varsa).
    pub courting: Option<String>,
    /// Flört ve eş geçmişi.
    pub romance_history: Vec<String>,
    /// Usta bilgisi (çıraksa).
    pub master: Option<String>,
    /// Etkin çıraklar (ustaysa).
    pub apprentices: Vec<String>,
    /// Geliştirilen icatlar.
    pub inventions: Vec<String>,
    /// Parça 3: inşaat uzmanlığı ve geçmişi.
    pub builder_trade: Option<String>,
    pub carpenter_skill: f32,
    pub mason_skill: f32,
    pub construction_history: Vec<String>,
    /// Parça 4: hizmet / üretim zinciri mesleği, becerileri ve okul eğitimi.
    #[serde(default)]
    pub profession: Option<String>,
    #[serde(default)]
    pub primary_vocation: Option<String>,
    #[serde(default)]
    pub ext_skills: [f32; crate::person::PROFESSION_COUNT],
    #[serde(default)]
    pub school_education: f32,
    #[serde(default)]
    pub service_history: Vec<String>,
    pub most_trusted: Vec<TrustDetail>,
    pub least_trusted: Vec<TrustDetail>,
    /// Son kişilik şokları (kronik dilinde).
    pub personality_shocks: Vec<String>,
    pub memory: Vec<String>,
    pub jail_days: u64,
    pub sick: bool,
    pub quarantined: bool,
    /// Faz 1 (Nedensellik İzi): son kararlar ve itici etken payları (okunur özet).
    #[serde(default)]
    pub recent_decisions: Vec<String>,
    /// Faz 1 (Nedensellik İzi): yapısal karar izleri (en yeni başta).
    #[serde(default)]
    pub decision_traces: Vec<DecisionTrace>,
    /// Faz 1 (O1): güncel suçluluk ve utanç düzeyleri (0..=1).
    #[serde(default)]
    pub guilt: f32,
    #[serde(default)]
    pub shame: f32,
    /// Faz 1 (O6): bu kişinin bizzat bildiği zanaat/icat teknikleri.
    #[serde(default)]
    pub known_techniques: Vec<String>,
    /// Faz M: ikamet durumu (malik / tasarruf / kiracı / misafir / baraka / açıkta).
    #[serde(default)]
    pub residence: Option<crate::ResidenceView>,
    /// Faz M: kişinin veya hanesinin sahip olduğu tapu/hak özetleri.
    #[serde(default)]
    pub property_rights: Vec<String>,
}

#[derive(Clone, Copy, Default, Serialize, Deserialize)]
pub(crate) struct Platform {
    tax: f32,
    penalty: f32,
    conservation: f32,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
struct Debt {
    borrower: u32,
    lender: u32,
    principal: u64,
    balance: u64,
    rate: f32,
    due: u64,
    #[serde(default)]
    collateral: u64,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
enum Complaint {
    Debt(u32, u32, u64),
    Theft(u32, u32),
    Graft(u32, u64),
    Fight(u32, u32, u32),
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) enum PetitionKind {
    TaxRelief,
    FoodAid,
    Safety,
    Accountability,
    Festival,
    School,
    Health,
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub(crate) struct Petition {
    pub(crate) author: u32,
    pub(crate) kind: PetitionKind,
    pub(crate) day: u64,
}
#[derive(Clone, Copy, Serialize, Deserialize)]
struct Shortfall {
    buyer: u32,
    seller: u32,
    home: usize,
    good: Good,
    units: f32,
    day: u64,
}
#[derive(Default, Serialize, Deserialize)]
pub(crate) struct Laws {
    pub(crate) stats: TownStats,
    names: BTreeMap<u32, String>,
    debts: Vec<Debt>,
    shortfalls: Vec<Shortfall>,
    receipts: VecDeque<(u32, u32, u64)>,
    pub(crate) council: Vec<(u32, Platform)>,
    complaints: Vec<Complaint>,
    pressure: [f32; 2],
    pub(crate) outbreak: Option<(u64, u64)>,
    last_victor: Option<u32>,
    #[serde(default)]
    relief: bool,
    #[serde(default)]
    pub(crate) relief_petition_until: u64,
    #[serde(default)]
    pub(crate) home_cheat: Vec<u64>,
    #[serde(default)]
    pub(crate) home_caught: Vec<u64>,
    #[serde(default)]
    pub(crate) home_theft: Vec<u64>,
    #[serde(default)]
    pub(crate) home_caught_theft: Vec<u64>,
    #[serde(default)]
    pub(crate) home_gift: Vec<u64>,
    #[serde(default)]
    pub(crate) home_default: Vec<u64>,
    #[serde(default)]
    pub(crate) home_jail: Vec<u64>,
    #[serde(default)]
    pub(crate) last_theft_day: Option<u64>,
    #[serde(default)]
    pub(crate) last_graft_day: Option<u64>,
    #[serde(default)]
    pub(crate) last_disease_death_day: Option<u64>,
    #[serde(default)]
    pub(crate) behavior_mix: BehaviorMix,
    // Parça 2: politika, şenlik ve bilgi/icat durumu
    #[serde(default)]
    pub(crate) petitions: Vec<Petition>,
    #[serde(default)]
    pub(crate) unmet_petitions: u32,
    /// Yürürlükteki narhlar ve narh sayaçları.
    #[serde(default)]
    pub(crate) narh: Vec<narh::Narh>,
    #[serde(default)]
    pub(crate) narh_stats: narh::NarhStats,
    #[serde(default)]
    pub(crate) dwelling_stats: dwelling::DwellingStats,
    #[serde(default)]
    pub(crate) protest_active_until: u64,
    #[serde(default)]
    pub(crate) protest_reason: String,
    #[serde(default)]
    pub(crate) protest_cooldown_until: u64,
    #[serde(default)]
    pub(crate) protest_logged: bool,
    #[serde(default)]
    pub(crate) snap_election_cooldown_until: u64,
    #[serde(default)]
    pub(crate) festival_day: Option<u64>,
    #[serde(default)]
    pub(crate) festival_organizer: Option<u32>,
    #[serde(default)]
    pub(crate) festival_pool_cents: u64,
    #[serde(default)]
    pub(crate) last_festival_day: u64,
    #[serde(default)]
    pub(crate) craft_invention_bonus: [f32; 7],
    #[serde(default)]
    pub(crate) craft_invention_count: [u8; 7],
    #[serde(default)]
    pub(crate) craft_knowledge_loss: [f32; 7],
    #[serde(default)]
    pub(crate) last_fight_chronicle_year: Option<u64>,
    // Parça 3: kayan pencere göstergeleri (şifahane/bekçi/seçim ölçümleri).
    #[serde(default)]
    pub(crate) infection_days: VecDeque<u64>,
    #[serde(default)]
    pub(crate) crime_days: VecDeque<u64>,
    #[serde(default)]
    pub(crate) election_voters_sum: u64,
    #[serde(default)]
    pub(crate) election_eligible_sum: u64,
    #[serde(default)]
    pub(crate) election_candidates_sum: u64,
    #[serde(default)]
    pub(crate) election_winner_share_sum: f64,
    // Parça 4: hizmet kadroları, meslek iş günü sayaçları ve kervan durumu.
    #[serde(default)]
    pub(crate) services: ServicePosts,
    #[serde(default)]
    pub(crate) caravan: CaravanState,
    /// Faz 3 (Kültür): norm kanıtları, yönlü temas bağları ve ritüel sayaçları.
    #[serde(default)]
    pub(crate) culture: CultureState,
    // Faz 1: mekanizma anahtarları, salgın şiddeti ve birey-temelli bilgi (BitSet) durumu.
    #[serde(default)]
    pub(crate) switches: LawSwitches,
    #[serde(default)]
    pub(crate) outbreak_virulence: f32,
    #[serde(default)]
    pub(crate) archived_techniques: u64,
    #[serde(default)]
    pub(crate) active_techniques: u64,
    #[serde(default)]
    pub(crate) ever_discovered_techniques: u64,
    #[serde(default)]
    pub(crate) technique_forgotten_count: u64,
    #[serde(default)]
    pub(crate) technique_rediscovered_count: u64,
    /// Kapanan ciddi salgın kayıtları: `(gün, vaka, ölüm, şiddet)`.
    #[serde(default)]
    pub(crate) outbreak_history: Vec<(u64, u64, u64, f32)>,
    /// Faz 1 (O8–O11): yaşam tablosu, doğurganlık, ustalık geçişi ve cinayet defteri.
    #[serde(default)]
    pub(crate) demography: crate::sim::demography::DemographyLedger,
}

impl Laws {
    pub(crate) fn for_homes(n: usize) -> Self {
        Self {
            home_cheat: vec![0; n],
            home_caught: vec![0; n],
            home_theft: vec![0; n],
            home_caught_theft: vec![0; n],
            home_gift: vec![0; n],
            home_default: vec![0; n],
            home_jail: vec![0; n],
            ..Self::default()
        }
    }

    pub(crate) fn push_home_counters(&mut self) {
        self.home_cheat.push(0);
        self.home_caught.push(0);
        self.home_theft.push(0);
        self.home_caught_theft.push(0);
        self.home_gift.push(0);
        self.home_default.push(0);
        self.home_jail.push(0);
    }
}

impl Sim {
    pub(crate) fn index(&self, id: u32) -> Option<usize> {
        self.people.binary_search_by_key(&id, |p| p.id).ok()
    }
    pub(crate) fn name(&self, id: u32) -> &str {
        self.index(id)
            .map(|i| self.people[i].name.as_str())
            .or_else(|| self.laws.names.get(&id).map(String::as_str))
            .or_else(|| {
                self.burials
                    .iter()
                    .rev()
                    .find(|b| b.person == id)
                    .map(|b| b.name.as_str())
            })
            .unwrap_or("Bilinmeyen kişi")
    }
    /// Hanenin hayvan ve toprak varlığı (salt okunur, sıralamalar için).
    pub fn household_holdings(&self, home: usize) -> crate::HouseholdHoldings {
        let mut h = crate::HouseholdHoldings::default();
        let Some(hid) = self.homes.get(home).map(|x| x.house_id).filter(|&id| id != 0) else {
            return h;
        };
        for a in self.livestock.animals.iter().filter(|a| a.owner == hid) {
            match a.species {
                livestock::Species::Cattle => h.cattle += 1,
                livestock::Species::Sheep | livestock::Species::Goat => h.small += 1,
                livestock::Species::Chicken => h.poultry += 1,
            }
        }
        h.meadows = self.livestock.meadows.iter().filter(|m| m.owner == hid).count() as u32;
        for p in self.property.plots.values().filter(|p| !p.archived) {
            let share = if p.shares.is_empty() {
                if p.owner == crate::OwnerRef::Household(hid) { 1.0 } else { 0.0 }
            } else {
                p.shares
                    .iter()
                    .filter(|(o, _)| *o == crate::OwnerRef::Household(hid))
                    .map(|&(_, bp)| f32::from(bp) / 10_000.0)
                    .sum()
            };
            if share <= 0.0 {
                continue;
            }
            match p.kind {
                crate::PlotKind::Field => h.fields += share,
                crate::PlotKind::Residential => h.house_plots += share,
                crate::PlotKind::Pasture => {}
                _ => continue,
            }
            h.land_area += share * p.tiles.len() as f32;
        }
        h
    }

    pub fn household_name(&self, home: usize) -> String {
        // Salt okunur hane etiketi (görüntü için): soyadı tekilse "<Soyad> hanesi",
        // aynı soyadı taşıyan birden fazla dolu hane varsa en yaşlı üyenin ön adıyla ayrım.
        let mut members: Vec<&crate::person::Person> =
            self.people.iter().filter(|p| p.home == home).collect();
        if members.is_empty() {
            return format!("Boş hane {}", home + 1);
        }
        members.sort_by(|a, b| b.age_days.cmp(&a.age_days).then(a.id.cmp(&b.id)));
        let head = members[0];
        let surname = head.surname;
        let surname_text = self.surname_text(surname);
        let mut same_surname_homes = std::collections::BTreeSet::new();
        for p in &self.people {
            if p.surname == surname {
                same_surname_homes.insert(p.home);
            }
        }
        if same_surname_homes.len() <= 1 {
            format!("{surname_text} hanesi")
        } else {
            let first = head.name.split_whitespace().next().unwrap_or(surname_text);
            format!("{first} {surname_text} hanesi")
        }
    }
    pub fn town_stats(&self) -> TownStats {
        let mut result = self.laws.stats.clone();
        result.mayor = result.mayor_id.map(|id| self.name(id).to_owned());
        result.cheat_rate = result.cheats as f64 / self.economy.trades.max(1) as f64;
        result.sick = 0;
        for p in &self.people {
            result.mean_reputation += p.law.reputation;
            result.mean_cheating_habit += p.law.habit.cheating;
            result.mean_generosity_habit += p.law.habit.generosity;
            result.sick += usize::from(p.law.illness > 0);
        }
        let n = self.people.len().max(1) as f32;
        result.mean_reputation /= n;
        result.mean_cheating_habit /= n;
        result.mean_generosity_habit /= n;
        let total_homes = self.homes.len();
        let occupied_homes = self.homes.iter().filter(|h| h.members > 0).count();
        let total_cap: usize = self.homes.iter().map(|h| h.capacity.max(1)).sum();
        result.house_count = total_homes;
        result.house_occupancy = if total_homes > 0 {
            occupied_homes as f32 / total_homes as f32
        } else {
            0.0
        };
        result.capacity_occupancy = if total_cap > 0 {
            self.people.len() as f32 / total_cap as f32
        } else {
            0.0
        };
        result.active_constructions = self.constructions.len();
        result.has_school = self.has_school();
        result.has_infirmary = self.has_infirmary();
        result.has_guardhouse = self.completed_building_count(BuildingKind::Guardhouse) > 0;
        result.has_wall = self.has_wall();
        // Parça 4: hizmetler, hayvancılık, kervan ve eşitsizlik özeti
        result.active_teacher = self
            .laws
            .services
            .teacher
            .map(|id| self.name(id).to_owned());
        result.active_healer = self.laws.services.healer.map(|id| self.name(id).to_owned());
        result.active_imam = self.laws.services.imam.map(|id| self.name(id).to_owned());
        result.active_guards = self.laws.services.guards.len();
        result.active_clerk = self.laws.services.clerk.map(|id| self.name(id).to_owned());
        result.temple_pool_cents = self.laws.services.temple_pool_cents;
        result.healer_cures = self.laws.services.healer_cures_total;
        result.guard_catches = self.laws.services.guard_catches_total;
        result.clerk_catches = self.laws.services.clerk_catches_total;
        result.imam_reconciliations = self.laws.services.imam_reconciliations_total;
        let adults_n = self.people.iter().filter(|p| p.age() >= 18.0).count();
        let literate_n = self
            .people
            .iter()
            .filter(|p| p.age() >= 18.0 && p.law.school_education >= 0.25)
            .count();
        result.literacy_rate = if adults_n > 0 {
            literate_n as f32 / adults_n as f32
        } else {
            0.0
        };
        result.livestock = self.economy.livestock.amount();
        result.pasture_capacity = self.economy.livestock.capacity();
        result.caravan_visits = self.laws.caravan.visits;
        result.trade_imports_cents = self.laws.caravan.imports_cents;
        result.trade_exports_cents = self.laws.caravan.exports_cents;
        result.trade_balance_cents =
            self.laws.caravan.exports_cents as i64 - self.laws.caravan.imports_cents as i64;
        result.external_coins_cents = self.external_coins;
        result.has_pasture_pen = self.has_pasture_pen();
        result.has_weaver = self.has_weaver_shop();
        result.has_pottery = self.has_pottery_shop();
        result.has_caravan_post = self.has_caravan_post();
        result.prof_work_days = self.laws.services.prof_work_days;
        result.job_work_days = self.laws.services.job_work_days;
        result.job_pay_cents = self.laws.services.job_pay_cents;
        result.prices = self.economy.price.to_vec();
        result.wage_multiplier = self.economy.wage_multiplier;
        result.active_professions = self
            .laws
            .services
            .job_work_days
            .iter()
            .chain(self.laws.services.prof_work_days.iter())
            .filter(|&&d| d > 0)
            .count()
            + usize::from(self.laws.stats.builder_work_days > 0);
        let audit = self.inequality_audit();
        result.household_gini = audit.household_gini;
        result.adult_gini = audit.adult_gini;
        result.top10_share = audit.top10_person_share;
        result.top10_household_share = audit.top10_household_share;
        result.wealth_mobility = audit.wealth_mobility;
        result.techniques_known_active = self.laws.active_techniques.count_ones() as usize;
        result.techniques_archived = self.laws.archived_techniques.count_ones() as usize;
        result.techniques_forgotten = self.laws.technique_forgotten_count;
        result.techniques_rediscovered = self.laws.technique_rediscovered_count;
        result.mean_wage = self.economy.wage;
        result.labor_wage_multiplier = self.economy.wage_multiplier;
        result
    }
    /// Kasaba içi zekâ ölçeği: yaşayanların etkin zekâsı ortalama 100, sapma 15 olacak
    /// biçimde ölçeklenir. Gerçek bir IQ testi değil; kişinin kasabadaki göreli yeridir.
    pub fn town_iq(&self) -> BTreeMap<u32, u16> {
        let vals: Vec<(u32, f32)> = self.people.iter().map(|p| (p.id, p.intellect())).collect();
        let n = vals.len().max(1) as f32;
        let mean = vals.iter().map(|v| v.1).sum::<f32>() / n;
        let sd = (vals.iter().map(|v| (v.1 - mean).powi(2)).sum::<f32>() / n).sqrt();
        vals.into_iter()
            .map(|(id, v)| {
                let z = if sd > 1e-4 { (v - mean) / sd } else { 0.0 };
                (id, (100.0 + 15.0 * z).round().clamp(40.0, 200.0) as u16)
            })
            .collect()
    }

    pub fn person_detail(&self, id: u32) -> Option<PersonDetail> {
        let idx = self.index(id)?;
        let p = &self.people[idx];
        let close_friends: Vec<TrustDetail> = self
            .close_friends(idx)
            .into_iter()
            .map(|(_, fid, value)| TrustDetail {
                id: fid,
                name: self.name(fid).to_owned(),
                value,
            })
            .collect();
        let estranged: Vec<TrustDetail> = p
            .law
            .estranged
            .keys()
            .filter(|oid| self.index(**oid).is_some())
            .map(|&oid| TrustDetail {
                id: oid,
                name: self.name(oid).to_owned(),
                value: p.attitude(oid),
            })
            .collect();
        let courting = p
            .law
            .courting
            .filter(|(cid, _)| self.index(*cid).is_some())
            .map(|(cid, _)| self.name(cid).to_owned());
        let romance_history: Vec<String> = p.law.romance_history.iter().rev().cloned().collect();
        let master = p
            .law
            .master
            .filter(|(mid, _)| self.index(*mid).is_some())
            .map(|(mid, job)| format!("{} ({})", self.name(mid), JOB_NAMES[job as usize]));
        let apprentices: Vec<String> = p
            .law
            .apprentices
            .iter()
            .filter(|(aid, _)| self.index(*aid).is_some())
            .map(|&(aid, job)| format!("{} ({})", self.name(aid), JOB_NAMES[job as usize]))
            .collect();
        let inventions = p.law.inventions.clone();
        let mut trust: Vec<_> = p
            .trust
            .iter()
            .filter(|(id, _)| self.index(**id).is_some())
            .map(|(&id, &value)| TrustDetail {
                id,
                name: self.name(id).to_owned(),
                value,
            })
            .collect();
        trust.sort_by(|a, b| a.value.total_cmp(&b.value).then(a.id.cmp(&b.id)));
        let name = |id| self.name(id).to_owned();
        let mut family = Vec::new();
        if let Some(id) = p.spouse {
            family.push(FamilyLink {
                id,
                name: name(id),
                relation: "Eş".to_owned(),
            });
        }
        for &id in &p.children {
            family.push(FamilyLink {
                id,
                name: name(id),
                relation: "Çocuk".to_owned(),
            });
        }
        if let Some([a, b]) = p.parents {
            for id in [a, b] {
                family.push(FamilyLink {
                    id,
                    name: name(id),
                    relation: "Ebeveyn".to_owned(),
                });
            }
        }
        Some(PersonDetail {
            id,
            name: p.name.clone(),
            age_years: p.age(),
            spouse: p.spouse.map(name),
            children: p.children.iter().copied().map(name).collect(),
            parents: p.parents.into_iter().flatten().map(name).collect(),
            family,
            job: p.job,
            plan_reason: p.plan_reason.clone(),
            needs: p.needs,
            inventory: p.inventory,
            household_stock: self.homes[p.home].stock,
            coins_cents: p.coins,
            home_coins_cents: self.homes[p.home].coins,
            home_members: self.homes[p.home].members,
            debts: {
                let mut debts: Vec<DebtDetail> = self
                    .laws
                    .debts
                    .iter()
                    .filter(|d| d.borrower == id || d.lender == id)
                    .map(|d| DebtDetail {
                        borrower_id: Some(d.borrower),
                        borrower: name(d.borrower),
                        lender: name(d.lender),
                        principal_cents: d.principal,
                        balance_cents: d.balance,
                        interest_rate: d.rate,
                        due_day: d.due,
                    })
                    .collect();
                for loan in &self.player.loans {
                    if loan.borrower == id || loan.lender == id {
                        debts.push(DebtDetail {
                            borrower_id: Some(loan.borrower),
                            borrower: name(loan.borrower),
                            lender: name(loan.lender),
                            principal_cents: loan.principal,
                            balance_cents: loan.balance,
                            interest_rate: 0.08,
                            due_day: loan.due_day,
                        });
                    }
                }
                debts
            },
            genome: p.genome,
            personality: p.personality,
            personality_delta: p.personality.delta_from(p.genome),
            habit: p.law.habit,
            work_habits: p.habit,
            reputation: p.law.reputation,
            intellect: p.intellect(),
            iq: self.town_iq().get(&id).copied(),
            close_friends,
            estranged,
            courting,
            romance_history,
            master,
            apprentices,
            inventions,
            builder_trade: p.law.builder_site.map(|(_, t)| t.label().to_owned()),
            carpenter_skill: p.law.carpenter_skill,
            mason_skill: p.law.mason_skill,
            construction_history: p.law.construction_history.iter().rev().cloned().collect(),
            profession: self.person_profession_label(p),
            primary_vocation: self.person_primary_vocation(p),
            ext_skills: p.law.ext_skills,
            school_education: p.law.school_education,
            service_history: p.law.service_history.iter().rev().cloned().collect(),
            most_trusted: trust.iter().rev().take(5).cloned().collect(),
            least_trusted: trust.iter().take(5).cloned().collect(),
            personality_shocks: p
                .law
                .shocks
                .iter()
                .rev()
                .map(|s| format!("{}. gün: {}.", s.day + 1, s.text))
                .collect(),
            memory: p
                .memory
                .iter()
                .rev()
                .take(10)
                .map(|m| {
                    let action = match m.kind {
                        Interaction::Trade => "alışveriş yaptı",
                        Interaction::Narh => "narh kararıyla karşılaştı",
                        Interaction::PastureRule => "mera düzeniyle karşılaştı",
                        Interaction::Company => "sohbet etti",
                        Interaction::Gossip => "hakkında bir haber duydu",
                        Interaction::Gift => "ile yiyecek paylaştı",
                        Interaction::Marriage => "ile evlendi",
                        Interaction::ShortWeight => "eksik tartıya karıştı",
                        Interaction::Loan => "ile borç anlaşması yaptı",
                        Interaction::Repaid => "borcunu ödedi",
                        Interaction::Default => "borcunu ödemedi",
                        Interaction::Theft => "hırsızlık yaparken görüldü",
                        Interaction::FalseGossip => "asılsız haber yaydı",
                        Interaction::Embezzlement => "kasadan para aldı",
                        Interaction::ReturnedGift => "yardımın karşılığını verdi",
                        Interaction::FriendVisit => "ile vakit geçirdi",
                        Interaction::FriendGift => "hediye verdi",
                        Interaction::Courtship => "ile yakınlaştı",
                        Interaction::CourtshipRejected => "yaklaşımına karşılık vermedi",
                        Interaction::Jealousy => "karşısında kıskançlık duydu",
                        Interaction::Estrangement => "ile küstü",
                        Interaction::Reconciliation => "ile barıştı",
                        Interaction::Fight => "ile kavga etti",
                        Interaction::Apprenticeship => "çıraklık bağını kurdu",
                        Interaction::Invention => "yeni bir yöntem geliştirdi",
                        Interaction::Festival => "şenlikte bir araya geldi",
                        Interaction::Donation => "kasaba için bağışta bulundu",
                        Interaction::Construction => "yeni yapı inşasına katıldı",
                        Interaction::Treatment => "şifahanede tedavi gördü",
                        Interaction::GuardCatch => "bekçi tarafından yakalandı",
                        Interaction::Audit => "hesap denetimine tabi tutuldu",
                        Interaction::Caravan => "kervanla alışveriş yaptı",
                    };
                    format!("{}. gün: {} — {action}.", m.day + 1, self.name(m.other))
                })
                .collect(),
            jail_days: p.law.jail_until.saturating_sub(self.day),
            sick: p.law.illness != 0,
            quarantined: self.laws.stats.quarantine && p.law.illness >= 2,
            recent_decisions: p
                .law
                .decisions
                .iter()
                .rev()
                .map(DecisionTrace::format_dated)
                .collect(),
            decision_traces: p.law.decisions.iter().rev().cloned().collect(),
            guilt: p.law.guilt,
            shame: p.law.shame,
            known_techniques: learning::technique_names_from_mask(p.law.known_techniques),
            residence: self.person_residence_view(id),
            property_rights: {
                let hid = self.homes[p.home].house_id;
                let mut rights = Vec::new();
                for plot in self.property.plots.values() {
                    if plot.archived {
                        continue;
                    }
                    let owns = plot.owner == crate::OwnerRef::Person(id)
                        || plot.owner == crate::OwnerRef::Household(hid)
                        || plot.shares.iter().any(|&(o, _)| {
                            o == crate::OwnerRef::Person(id) || o == crate::OwnerRef::Household(hid)
                        });
                    if owns {
                        rights.push(format!("Malik: parsel #{} ({})", plot.id, plot.kind.label()));
                    } else if self
                        .property
                        .tenures
                        .get(&plot.id)
                        .is_some_and(|t| t.holder_house_id == hid)
                    {
                        rights.push(format!("Mîrî tasarruf: parsel #{} ({})", plot.id, plot.kind.label()));
                    } else if let Some(c) = self.property.active_contract_for_plot(plot.id) {
                        if c.tenant_house_id == hid {
                            let lbl = match c.kind {
                                crate::property::ContractKind::Sharecrop { .. } => "Yarıcı",
                                _ => "Kiracı",
                            };
                            rights.push(format!("{lbl}: parsel #{} ({})", plot.id, plot.kind.label()));
                        }
                    }
                }
                rights
            },
        })
    }
    pub(super) fn forget_residents(&mut self, removed: &[u32]) {
        if self
            .laws
            .stats
            .mayor_id
            .is_some_and(|id| removed.contains(&id))
        {
            self.laws.stats.mayor_id = self
                .laws
                .council
                .iter()
                .map(|(id, _)| *id)
                .find(|id| self.index(*id).is_some());
            // Vekil muhtar da elindeki kamu kadrosunu hemen bırakır (sabah denetimini beklemez).
            if let Some(new_mayor) = self.laws.stats.mayor_id {
                self.laws.services.purge(&[new_mayor]);
            }
        }
        self.laws.council.retain(|(id, _)| !removed.contains(id));
        self.laws.services.purge(removed);
        self.laws
            .shortfalls
            .retain(|s| self.homes[s.home].members > 0);
        for p in &mut self.people {
            for id in removed {
                p.law.estranged.remove(id);
                p.law.courtship_cooldown.remove(id);
            }
            if p.law.courting.is_some_and(|(id, _)| removed.contains(&id)) {
                p.law.courting = None;
            }
            if p.law.jealous_of.is_some_and(|(id, _)| removed.contains(&id)) {
                p.law.jealous_of = None;
            }
            if p.law.visit_target.is_some_and(|id| removed.contains(&id)) {
                p.law.visit_target = None;
            }
            if p.law.master.is_some_and(|(id, _)| removed.contains(&id)) {
                p.law.master = None;
            }
            p.law.apprentices.retain(|(id, _)| !removed.contains(id));
        }
        self.forget_power_residents(removed);
    }
    pub(super) fn archive_name(&mut self, i: usize) {
        self.laws
            .names
            .insert(self.people[i].id, self.people[i].name.clone());
    }
    pub(super) fn distance(&self, a: Tile, b: Tile) -> u16 {
        let ((ax, ay), (bx, by)) = (self.map.xy(a), self.map.xy(b));
        ax.abs_diff(bx) + ay.abs_diff(by)
    }
    pub(crate) fn record_infection_day(&mut self) {
        let cutoff = self.day.saturating_sub(u64::from(DAYS_PER_YEAR) * 10);
        while self
            .laws
            .infection_days
            .front()
            .is_some_and(|&d| d < cutoff)
        {
            self.laws.infection_days.pop_front();
        }
        self.laws.infection_days.push_back(self.day);
    }
    pub(crate) fn recent_10y_infections(&self) -> usize {
        let cutoff = self.day.saturating_sub(u64::from(DAYS_PER_YEAR) * 10);
        self.laws
            .infection_days
            .iter()
            .filter(|&&d| d >= cutoff)
            .count()
    }
    pub(crate) fn record_crime_day(&mut self) {
        let cutoff = self.day.saturating_sub(u64::from(DAYS_PER_YEAR));
        while self.laws.crime_days.front().is_some_and(|&d| d < cutoff) {
            self.laws.crime_days.pop_front();
        }
        self.laws.crime_days.push_back(self.day);
    }
    pub(crate) fn recent_year_crime(&self) -> usize {
        let cutoff = self.day.saturating_sub(u64::from(DAYS_PER_YEAR));
        self.laws
            .crime_days
            .iter()
            .filter(|&&d| d >= cutoff)
            .count()
    }
    /// Seçim ortalamaları: `(ortalama_katilim_orani, ortalama_aday_sayisi, ortalama_kazanan_payi)`.
    pub fn election_averages(&self) -> (f64, f64, f64) {
        let e = self.laws.stats.elections.max(1) as f64;
        let turnout = if self.laws.election_eligible_sum > 0 {
            self.laws.election_voters_sum as f64 / self.laws.election_eligible_sum as f64
        } else {
            0.0
        };
        let cands = self.laws.election_candidates_sum as f64 / e;
        let share = self.laws.election_winner_share_sum / e;
        (turnout, cands, share)
    }
    pub(super) fn show_laws(&self, p: &Person, view: &mut PersonView) {
        if let Some((bubble, until)) = p.law.signal {
            if self.tick <= until {
                view.bubble = Some(bubble);
                view.bubble_target = p.law.signal_target;
            }
        }
        if p.law.fighting_until > self.tick && !self.jail(p) {
            view.activity = Activity::Fighting;
            view.indoors = false;
        } else if p.law.voting_until > self.tick && !self.jail(p) {
            view.activity = Activity::Voting;
            view.indoors = false;
        }
    }
}

#[cfg(test)]
mod tests;

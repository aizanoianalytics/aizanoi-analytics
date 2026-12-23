//! Dinamik kişilik kayması (Jacobi çift tampon, RNG yok) ve anlık deneyim şokları.
//!
//! Model: `docs/NEON_GORUS.md` (b) bölümü.
//! - Tüm karar yasaları `person.personality` (11 eksen) okur; `genome.constitution`
//!   salt biyolojik kalır ve bu modülde değiştirilmez.
//! - Haftalık kayma (`day % 7 == 0`) çift tamponludur: kişi sırası sonuç değiştirmez.
//! - Her eksen doğuştan genomun ±0,30 bandında tutulur.

use super::*;
use crate::person::Personality;

const ALPHA_H: f32 = 0.010;
const ALPHA_S: f32 = 0.012;
const ALPHA_F: f32 = 0.004;
const FRIEND_TRUST_MIN: f32 = 0.35;
const MAX_FRIENDS: usize = 5;
const SHIFT_CHRONICLE_THRESHOLD: f32 = 0.20;
const MAX_SHOCK_HISTORY: usize = 8;

/// Haftalık yaşlanma ve olgunlaşma kayması (Roberts ve ark. 2006 — 50 yılda ≈ 428 hafta):
/// patience +0,06, risk -0,09, devotion +0,05, curiosity -0,04, honesty +0,03, agreeableness +0,02.
const AGING_DRIFT: [f32; 11] = [
    0.0,      // 0 generosity
    -0.00022, // 1 risk
    0.00015,  // 2 patience
    0.0,      // 3 grudges
    0.00001,  // 4 honesty (normatif olgunlaşma, Roberts ve ark. 2006)
    0.0,      // 5 diligence
    0.0,      // 6 sociability
    -0.00010, // 7 curiosity
    0.0,      // 8 ambition
    0.00005,  // 9 agreeableness (normatif olgunlaşma, Roberts ve ark. 2006)
    0.00012,  // 10 devotion
];

/// Yaşa bağlı kişilik esnekliği π(age):
/// <18: 1,40; 18: 1,00; 44: 0,725; 70+: 0,45.
pub fn plasticity(age_years: f32) -> f32 {
    if age_years < 18.0 {
        1.40
    } else {
        1.00 - 0.55 * ((age_years - 18.0) / 52.0).min(1.0)
    }
}

/// Kişilik üzerinde tek seferlik iz bırakan yaşam şoku.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersonalityShock {
    pub day: u64,
    pub text: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(dead_code)]
pub(crate) enum ShockKind {
    BereavementSpouse,
    BereavementChild,
    SevereHunger,
    Betrayal,
    LifesavingHelp,
    Imprisonment,
    /// Parça 2 kancası (kavga kaybetme / yaralanma).
    FightLoss,
    /// Parça 2 kancası (küs olunan biriyle barışma).
    Reconciliation,
    AchievementMayor,
    /// Parça 2 kancası (icat yapma).
    AchievementInvention,
    SurvivedOutbreak,
    /// Faz 1 (O1): adil muamele / dürüst alışveriş ve borç ödemesi görmek.
    FairTreatment,
    /// Faz 1 (O1): kırgınlık sonrası affedilmek.
    Forgiven,
    /// Faz 1 (O1): hilekârın veya suçlunun meclis/bekçi eliyle cezalandırılmasına tanıklık.
    JusticeWitnessed,
    /// Faz 1 (O1): yakalanıp toplumsal utanç yaşamak (Tangney ve ark. 2007).
    PublicShame,
    /// Faz 1 (O1): travma sonrası olgunlaşma (Tedeschi & Calhoun 2004).
    PostTraumaticGrowth,
    /// Cezasızlık / güç zehirlenmesi (Bandura 1973; Keltner ve ark. 2003):
    /// şiddet veya suistimalle istediğini alıp cezasız kalan kişi daha cüretkâr ve sert hâle gelir.
    Impunity,
    /// Ağır/ölümcül şiddete tanıklık (Janoff-Bulman 1992):
    /// yakın çevrede ölümlü kavga gören kişi daha temkinli ve içine kapanık olur.
    ViolenceWitnessed,
}

impl ShockKind {
    /// 11 psikolojik eksendeki ham delta (plastiklik π(age) ile çarpılır).
    fn deltas(self) -> [f32; 11] {
        // [0:generosity, 1:risk, 2:patience, 3:grudges, 4:honesty,
        //  5:diligence, 6:sociability, 7:curiosity, 8:ambition, 9:agreeableness, 10:devotion]
        let mut d = [0.0f32; 11];
        match self {
            Self::BereavementSpouse | Self::BereavementChild => {
                d[6] = -0.06; // sociability
                d[1] = -0.04; // risk
                d[10] = 0.05; // devotion
                d[2] = 0.03;  // patience
            }
            Self::SevereHunger => {
                d[0] = -0.05; // generosity
                d[4] = -0.025; // honesty
                d[1] = 0.04;  // risk
            }
            Self::Betrayal => {
                d[3] = 0.045;  // grudges
                d[9] = -0.032; // agreeableness
                d[4] = -0.014; // honesty
            }
            Self::LifesavingHelp => {
                d[0] = 0.04;  // generosity
                d[4] = 0.022; // honesty (dar günde dürüst yardımlaşma inancı)
                d[9] = 0.03;  // agreeableness
                d[3] = -0.03; // grudges
            }
            Self::Imprisonment => {
                d[1] = -0.06; // risk
                d[9] = -0.04; // agreeableness
                d[3] = 0.04;  // grudges
            }
            Self::FightLoss => {
                d[1] = -0.05; // risk
                d[3] = 0.055; // grudges
                d[9] = -0.03; // agreeableness
            }
            Self::Reconciliation => {
                d[3] = -0.05; // grudges
                d[4] = 0.016; // honesty
                d[9] = 0.04;  // agreeableness
            }
            Self::AchievementMayor | Self::AchievementInvention => {
                d[8] = 0.05;  // ambition
                d[7] = 0.03;  // curiosity
            }
            Self::SurvivedOutbreak => {
                d[10] = 0.04; // devotion
                d[2] = 0.03;  // patience
                d[4] = 0.015; // honesty
                d[9] = 0.015; // agreeableness
            }
            Self::FairTreatment => {
                d[4] = 0.008;  // honesty
                d[9] = 0.011;  // agreeableness
                d[3] = -0.012; // grudges
            }
            Self::Forgiven => {
                d[0] = 0.020;  // generosity
                d[4] = 0.020;  // honesty
                d[9] = 0.028;  // agreeableness
                d[3] = -0.032; // grudges
            }
            Self::JusticeWitnessed => {
                d[4] = 0.015; // honesty
                d[9] = 0.010; // agreeableness
                d[10] = 0.014; // devotion
            }
            Self::PublicShame => {
                d[1] = -0.035; // risk
                d[6] = -0.030; // sociability
                d[4] = 0.016;  // honesty (yakalanma sonrası pişmanlık/caydırıcılık)
            }
            Self::PostTraumaticGrowth => {
                d[0] = 0.020; // generosity
                d[2] = 0.028; // patience
                d[4] = 0.016; // honesty
                d[9] = 0.020; // agreeableness
                d[10] = 0.026; // devotion
            }
            Self::Impunity => {
                d[1] = 0.032;  // risk
                d[8] = 0.028;  // ambition
                d[9] = -0.024; // agreeableness
                d[4] = -0.018; // honesty
            }
            Self::ViolenceWitnessed => {
                d[1] = -0.038; // risk
                d[6] = -0.025; // sociability
                d[10] = 0.022; // devotion
                d[2] = 0.016;  // patience
            }
        }
        d
    }

    fn chronicle_phrase(self) -> &'static str {
        match self {
            Self::BereavementSpouse => "Eşini kaybettikten sonra içine kapandı",
            Self::BereavementChild => "Çocuğunu kaybettikten sonra derin bir yasa büründü",
            Self::SevereHunger => "Günler süren açlığın ardından elindekini daha sıkı tutmaya başladı",
            Self::Betrayal => "Uğradığı güvensizlikten sonra insanlara daha mesafeli yaklaştı",
            Self::LifesavingHelp => "Dar günde gördüğü yardım sonrası başkalarına daha kolay el uzattı",
            Self::Imprisonment => "Hapis cezasının ardından geri çekilip kırgınlığını içine attı",
            Self::FightLoss => "Kavgada yenilince hem temkinli hem kırgın hâle geldi",
            Self::Reconciliation => "Barıştıktan sonra yüreğindeki kırgınlık hafifledi",
            Self::AchievementMayor => "Muhtar seçilince hedefi büyüdü, yeni arayışlara girdi",
            Self::AchievementInvention => "Yeni bir yöntem geliştirince kendine güveni ve merakı arttı",
            Self::SurvivedOutbreak => "Ağır hastalığı atlattıktan sonra daha sabırlı ve tevekküllü oldu",
            Self::FairTreatment => "Gördüğü adil muamele sonrası sözüne ve ölçüsüne daha çok güvendi",
            Self::Forgiven => "Affedildikten sonra daha dürüst ve uzlaşmacı bir yol tuttu",
            Self::JusticeWitnessed => "Haksızlığın cezasız kalmadığını görünce kurala bağlılığı güçlendi",
            Self::PublicShame => "Yakalanıp mahcup olunca geri çekilip daha temkinli davrandı",
            Self::PostTraumaticGrowth => "Yaşadığı acıdan sonra hayatı daha olgun ve ölçülü karşılamaya başladı",
            Self::Impunity => "Cezasız kalan sertliğinin ardından daha cüretkâr ve gözü kara bir tavır takındı",
            Self::ViolenceWitnessed => "Tanık olduğu kanlı kavganın ardından daha temkinli ve çekingen hâle geldi",
        }
    }
}

/// Gözlemcinin tehdit ve korku duyarlılığı (HEXACO Emotionality türevi, `[0.55, 1.45]`):
/// Gözü pek (`risk`), sabırlı (`patience`) ve güçlü bünyeli (`constitution`) kişiler aynı tehdide
/// daha soğukkanlı kalırken, kırılgan ve çekingen kişiler daha hızlı korku biriktirir.
pub(crate) fn fear_sensitivity(p: &Person) -> f32 {
    let composure = 0.45 * p.personality.risk
        + 0.30 * p.personality.patience
        + 0.25 * p.genome.constitution;
    (1.45 - 0.90 * composure).clamp(0.55, 1.45)
}

/// Kronik için davranışsal (etiketsiz) dönüşüm açıklaması.
fn shift_description(axis: usize, positive: bool) -> &'static str {
    match (axis, positive) {
        (0, true) => "komşularına çok daha kolay el uzatır hâle geldi",
        (0, false) => "elindekini paylaşmakta çok daha çekingen davranmaya başladı",
        (1, true) => "eskisine göre çok daha gözü pek adımlar atmaya başladı",
        (1, false) => "eskisine göre çok daha temkinli davranmaya başladı",
        (2, true) => "yıllar içinde çok daha sabırlı bir tavır edindi",
        (2, false) => "eskisine göre çok daha aceleci davranmaya başladı",
        (3, true) => "yaşadıklarından sonra kırgınlığını uzun süre tutar oldu",
        (3, false) => "eski kırgınlıklarını daha kolay bırakır oldu",
        (4, true) => "sözüne ve ölçüsüne çok daha sıkı bağlandı",
        (4, false) => "zor zamanların etkisiyle kuralları daha kolay esnetir oldu",
        (5, true) => "işe koyulmakta çok daha kararlı bir düzen tutturdu",
        (5, false) => "eskisine göre daha çabuk yorulup işten çekilir oldu",
        (6, true) => "kalabalığa ve sohbete çok daha düşkün hâle geldi",
        (6, false) => "belirgin biçimde içine kapandı",
        (7, true) => "yeni işlere ve arayışlara çok daha meraklı hâle geldi",
        (7, false) => "alıştığı düzene sıkı sıkı bağlandı",
        (8, true) => "kasabada daha fazla söz ve pay aramaya başladı",
        (8, false) => "ön plana çıkma hevesinden belirgin biçimde uzaklaştı",
        (9, true) => "insanlarla orta yolu bulmakta çok daha yumuşak davrandı",
        (9, false) => "insanlarla ilişkisinde çok daha sert ve mesafeli davrandı",
        (10, true) => "tapınağa ve kasaba töresine çok daha sıkı bağlandı",
        (10, false) => "eski alışkanlık ve töre bağlarından belirgin biçimde uzaklaştı",
        _ => "yıllar içinde belirgin bir tavır değişikliği gösterdi",
    }
}

impl Sim {
    /// Haftalık çocukluk bilişsel gelişimi (0–14 yaş): beslenme/kıtlık, hastalık/şifacı,
    /// okul eğitimi ve ebeveyn merakı üzerinden `intellect_dev ∈ [-0.18, +0.18]` birikir.
    pub(in crate::sim) fn step_child_intellect_development(&mut self) {
        let has_healer = self.active_healer_index().is_some();
        let mut updates: Vec<(usize, f32)> = Vec::new();
        for i in 0..self.people.len() {
            let p = &self.people[i];
            if p.age_days >= 14 * DAYS_PER_YEAR {
                continue;
            }
            let nutrition = if p.needs.hunger > 0.35 {
                -0.0022
            } else if p.needs.hunger < 0.16 {
                0.0005
            } else {
                0.0
            };
            let illness = if p.law.illness > 0 {
                if has_healer { -0.0004 } else { -0.0018 }
            } else {
                0.0
            };
            let school = if p.law.school_education > 0.04 {
                0.0011 * (0.5 + p.law.school_education)
            } else {
                0.0
            };
            let parent_cur = p
                .parents
                .map(|pars| {
                    let mut sum = 0.0f32;
                    let mut n = 0.0f32;
                    for pid in pars {
                        if let Some(pi) = self.index(pid) {
                            sum += self.people[pi].personality.curiosity;
                            n += 1.0;
                        }
                    }
                    if n > 0.0 { sum / n } else { 0.5 }
                })
                .unwrap_or(0.5);
            let home_env = (parent_cur - 0.5) * 0.0009;
            let delta = nutrition + illness + school + home_env;
            if delta.abs() > 1e-6 {
                updates.push((i, delta));
            }
        }
        for (i, delta) in updates {
            self.people[i].law.intellect_dev =
                (self.people[i].law.intellect_dev + delta).clamp(-0.18, 0.18);
        }
    }

    /// Kişinin yakın arkadaş kümesi `F_i`: canlı, eşi olmayan ve güveni > 0,35 olan
    /// en fazla 5 kişi (18 yaş altında aynı evdeki canlı ebeveynler otomatik dâhil).
    /// Sıralama: güven azalan, eşitlikte `id` artan (tam belirlenimci).
    pub(crate) fn close_friends(&self, person_idx: usize) -> Vec<(usize, u32, f32)> {
        let p = &self.people[person_idx];
        let mut friends: Vec<(usize, u32, f32)> = p
            .trust
            .iter()
            .filter_map(|(&id, &w)| {
                if w <= FRIEND_TRUST_MIN || Some(id) == p.spouse {
                    return None;
                }
                let j = self.index(id)?;
                Some((j, id, w))
            })
            .collect();

        // Çocuk ve gençler (age < 18) için aynı evdeki ebeveynler kültürel etki kaynağıdır.
        if p.age() < 18.0 {
            if let Some(parents) = p.parents {
                for pid in parents {
                    if let Some(j) = self.index(pid) {
                        if self.people[j].home == p.home {
                            let w = p.attitude(pid).max(0.65);
                            if let Some(existing) = friends.iter_mut().find(|x| x.1 == pid) {
                                existing.2 = existing.2.max(w);
                            } else {
                                friends.push((j, pid, w));
                            }
                        }
                    }
                }
            }
        }

        friends.sort_by(|a, b| b.2.total_cmp(&a.2).then(a.1.cmp(&b.1)));
        friends.truncate(MAX_FRIENDS);
        friends
    }

    /// Haftalık sürekli kişilik kayması (`day % 7 == 0`).
    /// Jacobi çift tamponlu: tüm yeni değerler önceki durumdan hesaplanır, RNG kullanılmaz.
    pub(crate) fn step_personality_drift(&mut self) {
        if !self.laws.switches.personality_drift {
            return;
        }
        let next: Vec<Personality> = (0..self.people.len())
            .map(|i| {
                let p = &self.people[i];
                let gv = p.genome.psych_values();
                let pv = p.personality.values();
                let pi = plasticity(p.age());

                // Eş benzeşmesi terimi
                let spouse_info = p.spouse.and_then(|sid| {
                    let w_s = p.attitude(sid).max(0.0);
                    if w_s <= 0.0 {
                        return None;
                    }
                    let j = self.index(sid)?;
                    Some((w_s, self.people[j].personality.values()))
                });

                // Yakın arkadaş kümesi F_i
                let friends = self.close_friends(i);
                let gamma = (friends.len() as f32 / 3.0).min(1.0);
                let w_sum: f32 = friends.iter().map(|x| x.2).sum();

                let updated = std::array::from_fn(|k| {
                    let homeo = ALPHA_H * (gv[k] - pv[k]);
                    let spouse_term = match spouse_info {
                        Some((w_s, sp)) => ALPHA_S * w_s * (sp[k] - pv[k]),
                        None => 0.0,
                    };
                    let friend_term = if w_sum > 0.0 {
                        let mut acc = 0.0f32;
                        for &(j, _, w) in &friends {
                            acc += (w / w_sum) * (self.people[j].personality.values()[k] - pv[k]);
                        }
                        ALPHA_F * gamma * acc
                    } else {
                        0.0
                    };
                    let delta = homeo + pi * (spouse_term + friend_term + AGING_DRIFT[k]);
                    let lo = (gv[k] - Personality::DELTA_MAX).max(0.0);
                    let hi = (gv[k] + Personality::DELTA_MAX).min(1.0);
                    (pv[k] + delta).clamp(lo, hi)
                });
                Personality::from_values(updated)
            })
            .collect();

        for (i, np) in next.into_iter().enumerate() {
            self.people[i].personality = np;
        }
        for i in 0..self.people.len() {
            self.maybe_log_personality_shift(i, None);
        }
    }

    /// Anlık travma / deneyim şoku uygular, şok geçmişine yazar, eşiği aşınca kroniğe işler.
    pub(crate) fn apply_personality_shock(&mut self, person_idx: usize, kind: ShockKind) {
        if !self.laws.switches.personality_drift {
            return;
        }
        let (age, g, cur) = {
            let p = &self.people[person_idx];
            (p.age(), p.genome, p.personality.values())
        };
        let pi = plasticity(age);
        let deltas = kind.deltas();
        let next = std::array::from_fn(|k| cur[k] + deltas[k] * pi);
        let clamped = Personality::from_values(next).clamped_to(g);
        let phrase = kind.chronicle_phrase().to_owned();
        {
            let p = &mut self.people[person_idx];
            p.personality = clamped;
            if p.law.shocks.len() == MAX_SHOCK_HISTORY {
                p.law.shocks.pop_front();
            }
            p.law.shocks.push_back(PersonalityShock {
                day: self.day,
                text: phrase.clone(),
            });
        }
        self.maybe_log_personality_shift(person_idx, Some(&phrase));
    }

    /// Bir eksende genomdan 0,20'den fazla sapan kişi için ömür boyu TEK kronik satırı yazar.
    fn maybe_log_personality_shift(&mut self, person_idx: usize, shock_reason: Option<&str>) {
        let p = &self.people[person_idx];
        if p.law.shift_logged {
            return;
        }
        let deltas = p.personality.delta_from(p.genome);
        let best = deltas
            .iter()
            .enumerate()
            .max_by(|(_, a), (_, b)| a.abs().total_cmp(&b.abs()));
        let Some((axis, &diff)) = best else {
            return;
        };
        if diff.abs() <= SHIFT_CHRONICLE_THRESHOLD {
            return;
        }
        let name = p.name.clone();
        let desc = shift_description(axis, diff > 0.0);
        self.people[person_idx].law.shift_logged = true;
        if let Some(reason) = shock_reason {
            self.chronicle.record(self.day, format_args!("{name}: {reason}."));
        } else {
            self.chronicle
                .record(self.day, format_args!("{name} {desc}."));
        }
    }

    /// Ölçüm metrikleri: `(kisilik_sapma, genom_kisilik_farki, es_benzesme_orani, ort_dost)`.
    pub(crate) fn personality_metrics(&self) -> (f64, f64, f64, f64) {
        let n = self.people.len();
        if n == 0 {
            return (0.0, 0.0, 0.0, 0.0);
        }
        let nf = n as f64;
        let mut mean = [0.0f64; 11];
        let mut diff_sum = 0.0f64;
        let mut friend_sum = 0usize;
        for (i, p) in self.people.iter().enumerate() {
            let pv = p.personality.values();
            let gv = p.genome.psych_values();
            for k in 0..11 {
                mean[k] += f64::from(pv[k]);
                diff_sum += f64::from((pv[k] - gv[k]).abs());
            }
            friend_sum += self.close_friends(i).len();
        }
        for m in &mut mean {
            *m /= nf;
        }
        let mut var = [0.0f64; 11];
        for p in &self.people {
            let pv = p.personality.values();
            for k in 0..11 {
                let d = f64::from(pv[k]) - mean[k];
                var[k] += d * d;
            }
        }
        let personality_std = var.iter().map(|v| (v / nf).sqrt()).sum::<f64>() / 11.0;
        let genome_personality_diff = diff_sum / (11.0 * nf);
        let mean_friends = friend_sum as f64 / nf;

        // Eş benzeşmesi: evli çiftlerin ortalama L1 uzaklığı vs rastgele yetişkin çiftleri.
        let adults: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.age() >= 18.0)
            .map(|(i, _)| i)
            .collect();
        let dist = |a: &Person, b: &Person| -> f64 {
            let (pa, pb) = (a.personality.values(), b.personality.values());
            (0..11)
                .map(|k| f64::from((pa[k] - pb[k]).abs()))
                .sum::<f64>()
                / 11.0
        };
        let (mut sp_sum, mut sp_cnt) = (0.0f64, 0u64);
        let (mut rn_sum, mut rn_cnt) = (0.0f64, 0u64);
        for (idx_a, &ia) in adults.iter().enumerate() {
            let pa = &self.people[ia];
            for &ib in &adults[idx_a + 1..] {
                let pb = &self.people[ib];
                let d = dist(pa, pb);
                if pa.spouse == Some(pb.id) {
                    sp_sum += d;
                    sp_cnt += 1;
                } else {
                    rn_sum += d;
                    rn_cnt += 1;
                }
            }
        }
        let spouse_convergence = if sp_cnt > 0 && rn_cnt > 0 && rn_sum > 0.0 {
            let d_sp = sp_sum / sp_cnt as f64;
            let d_rn = rn_sum / rn_cnt as f64;
            1.0 - d_sp / d_rn
        } else {
            0.0
        };

        (
            personality_std,
            genome_personality_diff,
            spouse_convergence,
            mean_friends,
        )
    }
}

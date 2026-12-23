//! Gurbet yasası: kasabadan ayrılanların kasabada kalan parası ve mülkü.
//!
//! Ayrılan kişi ya da hane kasabadan kopmaz; bir "gurbetçi" kaydı olur:
//! - **Gurbet parası:** kasabadaki mülkünün satış bedeli, kirası ve alacağı gaip
//!   malik hesabında birikir. Malik bu parayı gurbete çeker (dış dünya kasasına geçer);
//!   kasabada mülkü kalmayınca hesabın tamamını, kalırsa yılda bir payını.
//! - **Havale:** kasabada anası, babası, çocuğu ya da kardeşi kalan gurbetçi, gurbette
//!   tutunabildiği ölçüde ve bağı koptukça azalarak, darlıktaki akrabasına para yollar.
//! - **Gaip malik mirası:** gurbetçi orada ölürse kasabadaki mülkü ve hesabı kasabadaki
//!   varislerine geçer; varisi yoksa hane gurbetteyse aileye, değilse kasaba kasasına
//!   (beytülmal) kalır.
//!
//! Para korunumu: tüm akışlar gaip hesap, `external_coins`, kasaba kasası ve hane/kişi
//! nakdi arasında kuruş kayıpsız yer değiştirir.
use super::*;
use crate::{OwnerRef, PlotId};
use crate::rng::Rng;
use std::collections::BTreeSet;
use crate::sim::InheritanceNorm;

/// Yıl başına haftalık adım sayısı (yasalar 7 günde bir işler).
const WEEKS_PER_YEAR: f32 = DAYS_PER_YEAR as f32 / 7.0;
/// Havale dış dünya kasasını bu tabanın altına indiremez (kervan ticareti için pay).
const EXTERNAL_FLOOR_CENTS: u64 = 120_000;
/// Yeni gaip hesap kimlikleri kişi ve hane kimlikleriyle çakışmasın diye buradan başlar.
const FIRST_AID: u32 = 1_000_000;

const KIND_PERSON: u64 = 0;
const KIND_HOUSE: u64 = 1;

fn origin_key(kind: u64, id: u32) -> u64 {
    (kind << 32) | u64::from(id)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Emigrant {
    pub aid: u32,
    /// Kaydın yüzü: tek göçmen ya da göçen hanenin reisi.
    pub head_id: u32,
    pub name: String,
    pub sex: Sex,
    pub parents: Option<[u32; 2]>,
    /// Bu kayda bağlanan eski malik kimlikleri (`origin_key`).
    pub origins: Vec<u64>,
    pub left_day: u64,
    /// Doğum günü (kurucular simülasyondan önce doğmuş olabilir).
    pub born_day: i64,
    /// Kasabada kalan yakınlar (çocuk, ana-baba, kardeş, ayrılan eş).
    pub kin: Vec<u32>,
    /// Havale eğilimi: cömertlik, bağlılık ve aileye güvenden.
    pub bond: f32,
    /// Gurbette tutunma: çalışkanlık, hırs, zekâ ve şans.
    pub fortune: f32,
    pub exiled: bool,
    pub alive: bool,
    /// Ölümde belirlenen kasabadaki varisler.
    #[serde(default)]
    pub heirs: Vec<u32>,
    #[serde(default)]
    pub remits: u32,
    #[serde(default)]
    pub last_note_day: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct DiasporaStats {
    pub withdrawn_cents: u64,
    pub remitted_cents: u64,
    pub remittances: u32,
    pub inherited_cents: u64,
    pub inherited_plots: u32,
    pub escheat_cents: u64,
    pub deaths_abroad: u32,
    #[serde(default)]
    pub vacated_plots: u32,
    #[serde(default)]
    pub vacated_cents: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub(crate) struct Diaspora {
    pub emigrants: BTreeMap<u32, Emigrant>,
    pub by_origin: BTreeMap<u64, u32>,
    pub next_aid: u32,
    pub rng: Option<Rng>,
    pub stats: DiasporaStats,
    /// Her hanenin en son bilinen üyeleri: üyeler evlilik/taşınmayla dağılıp hane
    /// boşalınca, hanenin tapusu ve alacağı kasabada yaşayan eski üyelerine geçer.
    #[serde(default)]
    pub last_members: BTreeMap<u32, Vec<u32>>,
}

impl Diaspora {
    pub(crate) fn aid_of_person(&self, id: u32) -> Option<u32> {
        self.by_origin.get(&origin_key(KIND_PERSON, id)).copied()
    }
    pub(crate) fn aid_of_house(&self, hid: u32) -> Option<u32> {
        self.by_origin.get(&origin_key(KIND_HOUSE, hid)).copied()
    }
}

/// Adın ayrılma eki: Ali'den, Kaya'dan, Koç'tan, Güler'den.
pub(crate) fn ayrilma_eki(name: &str) -> &'static str {
    let lower: Vec<char> = name.chars().flat_map(char::to_lowercase).collect();
    let last = lower.last().copied().unwrap_or('a');
    let vowel = lower.iter().rev().find(|c| "aeıioöuü".contains(**c)).copied().unwrap_or('a');
    let back = "aıou".contains(vowel);
    let hard = "çfhkpsşt".contains(last);
    match (back, hard) {
        (true, true) => "'tan",
        (true, false) => "'dan",
        (false, true) => "'ten",
        (false, false) => "'den",
    }
}

/// Adın yönelme eki: Ali'ye, Kaya'ya, Koç'a, Güler'e.
pub(crate) fn yonelme_eki(name: &str) -> &'static str {
    let lower: Vec<char> = name.chars().flat_map(char::to_lowercase).collect();
    let last = lower.last().copied().unwrap_or('a');
    let vowel = lower.iter().rev().find(|c| "aeıioöuü".contains(**c)).copied().unwrap_or('a');
    let back = "aıou".contains(vowel);
    let ends_vowel = "aeıioöuü".contains(last);
    match (back, ends_vowel) {
        (true, true) => "'ya",
        (true, false) => "'a",
        (false, true) => "'ye",
        (false, false) => "'e",
    }
}

impl Sim {
    /// Kasabadan ayrılmak üzere olanları gurbetçi defterine yazar (kişiler henüz silinmeden).
    /// `group`: birlikte giden kişilerin dizinleri; `house_id`: hane topluca gidiyorsa.
    pub(in crate::sim) fn register_emigrants(&mut self, group: &[usize], house_id: Option<u32>, exiled: bool) {
        if group.is_empty() {
            return;
        }
        if self.diaspora.next_aid < FIRST_AID {
            self.diaspora.next_aid = FIRST_AID;
        }
        let leaving: Vec<u32> = group.iter().map(|&i| self.people[i].id).collect();
        // Kaydın yüzü: en yaşlı yetişkin.
        let head = *group
            .iter()
            .max_by_key(|&&i| (self.people[i].age_days, std::cmp::Reverse(self.people[i].id)))
            .unwrap();
        let mut kin: Vec<u32> = Vec::new();
        for &i in group {
            let p = &self.people[i];
            for q in &self.people {
                if leaving.contains(&q.id) {
                    continue;
                }
                let is_parent = p.parents.is_some_and(|pp| pp.contains(&q.id));
                let is_child = q.parents.is_some_and(|pp| pp.contains(&p.id));
                let is_sibling = p.parents.is_some()
                    && q.parents.is_some()
                    && p.parents.unwrap().iter().any(|x| q.parents.unwrap().contains(x));
                let is_spouse = p.spouse == Some(q.id);
                if is_parent || is_child || is_sibling || is_spouse {
                    kin.push(q.id);
                }
            }
        }
        kin.sort_unstable();
        kin.dedup();
        let rng = self.diaspora.rng.get_or_insert_with(|| Rng::stream(self.seed, 0x6A5B_E7C1));
        let luck = rng.unit();
        let hp = &self.people[head];
        let kin_trust = kin
            .iter()
            .map(|&k| hp.attitude(k))
            .fold(0.0f32, f32::max);
        let mut bond = 0.20
            + 0.32 * hp.personality.generosity
            + 0.22 * hp.personality.devotion
            + 0.26 * kin_trust.clamp(0.0, 1.0);
        if exiled {
            bond *= 0.45;
        }
        let fortune = (0.10
            + 0.24 * hp.personality.diligence
            + 0.16 * hp.personality.ambition
            + 0.20 * hp.intellect()
            + 0.30 * luck)
            .clamp(0.05, 1.0);
        let aid = self.diaspora.next_aid;
        self.diaspora.next_aid += 1;
        let mut origins: Vec<u64> = leaving.iter().map(|&id| origin_key(KIND_PERSON, id)).collect();
        if let Some(hid) = house_id.filter(|&h| h > 0) {
            origins.push(origin_key(KIND_HOUSE, hid));
        }
        for &o in &origins {
            self.diaspora.by_origin.insert(o, aid);
        }
        let e = Emigrant {
            aid,
            head_id: hp.id,
            name: hp.name.clone(),
            sex: hp.sex,
            parents: hp.parents,
            origins,
            left_day: self.day,
            born_day: self.day as i64 - i64::from(hp.age_days),
            kin,
            bond: bond.clamp(0.02, 1.0),
            fortune,
            exiled,
            alive: true,
            heirs: Vec::new(),
            remits: 0,
            last_note_day: 0,
        };
        self.diaspora.emigrants.insert(aid, e);
    }

    /// Ayrılan malikin tapusunun yazılacağı gaip hesap kimliği (kayıt yoksa eski kimlik).
    pub(in crate::sim) fn absentee_id_for(&self, owner: OwnerRef) -> u32 {
        match owner {
            OwnerRef::Person(id) => self.diaspora.aid_of_person(id).unwrap_or(id),
            OwnerRef::Household(hid) => self.diaspora.aid_of_house(hid).unwrap_or(hid),
            OwnerRef::Absentee(aid) => aid,
            OwnerRef::Council => 0,
        }
    }

    /// Kasabada bulunmayan bir malike gelen para: gurbetçiyse onun hesabına, değilse
    /// (varissiz kapanmış hane ya da ölü kişi) kasaba kasasına — beytülmal.
    pub(in crate::sim) fn credit_missing_owner(&mut self, owner: OwnerRef, amount: u64) {
        let aid = match owner {
            OwnerRef::Person(id) => self.diaspora.aid_of_person(id),
            OwnerRef::Household(hid) => self.diaspora.aid_of_house(hid),
            _ => None,
        };
        let successors = match owner {
            OwnerRef::Household(hid) => self.vacated_house_successors(hid),
            _ => Vec::new(),
        };
        if let Some(aid) = aid {
            *self.property.absentee_accounts.entry(aid).or_insert(0) += amount;
        } else if !successors.is_empty() {
            // Boşalan hanenin alacağı eski üyelerine eşit pay.
            let n = successors.len() as u64;
            for (k, &id) in successors.iter().enumerate() {
                let share = amount / n + u64::from((k as u64) < amount % n);
                let i = self.index(id).unwrap();
                self.people[i].coins += share;
            }
            self.diaspora.stats.vacated_cents += amount;
        } else {
            self.laws.stats.treasury_cents += amount;
            self.diaspora.stats.escheat_cents += amount;
        }
    }

    /// Boşalmış hanenin kasabada yaşayan eski üyeleri.
    pub(in crate::sim) fn vacated_house_successors(&self, hid: u32) -> Vec<u32> {
        self.diaspora
            .last_members
            .get(&hid)
            .map(|m| m.iter().copied().filter(|&id| self.index(id).is_some()).collect())
            .unwrap_or_default()
    }

    /// Boşalan hane yasası: üyeleri dağılmış (ölmemiş, göçmemiş) hanenin tapuları
    /// eski üyelerinin yeni hanelerine miras usulüyle geçer; kimse kalmadıysa meclise.
    fn settle_vacated_houses(&mut self) {
        // Dolu hanelerin üye listesi tazelenir.
        let mut current: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
        for p in &self.people {
            let hid = self.homes[p.home].house_id;
            if hid > 0 {
                current.entry(hid).or_default().push(p.id);
            }
        }
        for (hid, m) in current {
            self.diaspora.last_members.insert(hid, m);
        }
        let mut ghosts: BTreeSet<u32> = BTreeSet::new();
        for p in self.property.plots.values().filter(|p| !p.archived) {
            for o in std::iter::once(p.owner).chain(p.shares.iter().map(|&(o, _)| o)) {
                if let OwnerRef::Household(hid) = o {
                    if hid > 0
                        && self.house_index_by_id(hid).is_none()
                        && self.diaspora.aid_of_house(hid).is_none()
                    {
                        ghosts.insert(hid);
                    }
                }
            }
        }
        let mut changed = false;
        for hid in ghosts {
            let heirs = self.vacated_house_successors(hid);
            let plots: Vec<PlotId> = self
                .property
                .plots
                .values()
                .filter(|p| {
                    !p.archived
                        && (p.owner == OwnerRef::Household(hid)
                            || p.shares.iter().any(|&(o, _)| o == OwnerRef::Household(hid)))
                })
                .map(|p| p.id)
                .collect();
            for pid in plots {
                if self.property.active_listing_for_plot(pid).is_some() {
                    continue; // satış bedeli eski üyelere hesaptan geçer
                }
                self.transfer_plot_on_inheritance(pid, OwnerRef::Household(hid), &heirs, InheritanceNorm::Equal);
                self.diaspora.stats.vacated_plots += 1;
                changed = true;
            }
        }
        // Artık hiçbir şeye sahip olmayan boş hanelerin üye kaydı silinir.
        let owned: BTreeSet<u32> = self
            .property
            .plots
            .values()
            .filter(|p| !p.archived)
            .flat_map(|p| std::iter::once(p.owner).chain(p.shares.iter().map(|&(o, _)| o)))
            .filter_map(|o| if let OwnerRef::Household(h) = o { Some(h) } else { None })
            .collect();
        let listed: BTreeSet<u32> = self
            .property
            .listings
            .values()
            .filter_map(|l| if let OwnerRef::Household(h) = l.seller { Some(h) } else { None })
            .collect();
        let live: BTreeSet<u32> = self.homes.iter().filter(|h| h.members > 0).map(|h| h.house_id).collect();
        self.diaspora
            .last_members
            .retain(|h, _| live.contains(h) || owned.contains(h) || listed.contains(h));
        if changed {
            self.sync_property_views();
        }
    }

    fn absentee_plots(&self, aid: u32) -> Vec<PlotId> {
        self.property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && (p.owner == OwnerRef::Absentee(aid)
                        || p.shares.iter().any(|&(o, _)| o == OwnerRef::Absentee(aid)))
            })
            .map(|p| p.id)
            .collect()
    }

    fn relation_word(&self, e: &Emigrant, kin_id: u32) -> &'static str {
        let Some(ki) = self.index(kin_id) else {
            return "akrabası";
        };
        let k = &self.people[ki];
        let female = e.sex == Sex::Female;
        if e.parents.is_some_and(|pp| pp.contains(&kin_id)) {
            if female { "kızı" } else { "oğlu" }
        } else if k.parents.is_some_and(|pp| pp.contains(&e.head_id)) {
            if female { "annesi" } else { "babası" }
        } else if e.parents.is_some() && k.parents.is_some_and(|kp| e.parents.unwrap().iter().any(|x| kp.contains(x))) {
            "kardeşi"
        } else {
            "yakını"
        }
    }

    /// Haftalık gurbet yasası.
    pub(in crate::sim) fn step_diaspora(&mut self) {
        self.settle_vacated_houses();
        // Kaydı olmayan eski hesaplar (eski kayıt dosyaları): mülkü kalmayınca gurbete çekilir.
        let orphan: Vec<u32> = self
            .property
            .absentee_accounts
            .iter()
            .filter(|(aid, &bal)| bal > 0 && !self.diaspora.emigrants.contains_key(aid))
            .map(|(&aid, _)| aid)
            .collect();
        for aid in orphan {
            if self.absentee_plots(aid).is_empty() {
                let bal = self.property.absentee_accounts.remove(&aid).unwrap_or(0);
                self.external_coins += bal;
                self.diaspora.stats.withdrawn_cents += bal;
            }
        }

        let aids: Vec<u32> = self.diaspora.emigrants.keys().copied().collect();
        let mut finished: Vec<u32> = Vec::new();
        for aid in aids {
            let alive = self.diaspora.emigrants[&aid].alive;
            if alive {
                // 1) Gurbette ölüm: yaşla katlanan risk (Gompertz biçimi).
                let e = &self.diaspora.emigrants[&aid];
                let age = (self.day as i64 - e.born_day).max(0) as f32 / DAYS_PER_YEAR as f32;
                let annual = (0.006 * (0.072 * (age - 25.0)).exp()).clamp(0.003, 0.6);
                let draw = self.diaspora.rng.get_or_insert_with(|| Rng::stream(self.seed, 0x6A5B_E7C1)).unit();
                if draw < annual / WEEKS_PER_YEAR {
                    self.emigrant_died(aid);
                    continue;
                }
                self.emigrant_withdraws(aid);
                self.emigrant_remits(aid);
                let e = &self.diaspora.emigrants[&aid];
                let kin_left = e.kin.iter().any(|&k| self.index(k).is_some());
                let bal = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
                // Kasabayla bağı (yakın, para, mülk) kalmayan kayıt defterden düşer.
                if !kin_left && bal == 0 && self.absentee_plots(aid).is_empty() {
                    finished.push(aid);
                }
            } else {
                // Ölüden sonra gelen satış bedelleri de varislere geçer.
                self.settle_dead_emigrant_account(aid);
                let bal = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
                if bal == 0 && self.absentee_plots(aid).is_empty() && self.property.listings.values().all(|l| l.seller != OwnerRef::Absentee(aid)) {
                    finished.push(aid);
                }
            }
        }
        for aid in finished {
            if let Some(e) = self.diaspora.emigrants.remove(&aid) {
                for o in e.origins {
                    if self.diaspora.by_origin.get(&o) == Some(&aid) {
                        self.diaspora.by_origin.remove(&o);
                    }
                }
            }
            self.property.absentee_accounts.remove(&aid);
        }
    }

    /// Gurbet parası: mülkü kalmayan malik hesabın tamamını, kalan malik yılda ~%20'sini çeker.
    fn emigrant_withdraws(&mut self, aid: u32) {
        let bal = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
        if bal == 0 {
            return;
        }
        let selling = self.property.listings.values().any(|l| l.seller == OwnerRef::Absentee(aid));
        let has_plots = !self.absentee_plots(aid).is_empty();
        let take = if !has_plots && !selling {
            bal
        } else {
            // Bakım payı için iki yıllık küçük bir artık bırakılır.
            let reserve = 150u64.min(bal);
            (((bal - reserve) as f32) * 0.20 / WEEKS_PER_YEAR) as u64
        };
        if take == 0 {
            return;
        }
        *self.property.absentee_accounts.get_mut(&aid).unwrap() -= take;
        self.external_coins += take;
        self.diaspora.stats.withdrawn_cents += take;
    }

    /// Havale: gurbetteki kazancından kasabadaki en darda kalan yakınına para yollar.
    fn emigrant_remits(&mut self, aid: u32) {
        let e = self.diaspora.emigrants[&aid].clone();
        // En çok ihtiyacı olan yakının hanesi (kişi başı nakit en düşük).
        let target = e
            .kin
            .iter()
            .filter_map(|&k| self.index(k).map(|ki| (k, self.people[ki].home)))
            .map(|(k, h)| {
                let members = self.homes[h].members.max(1) as u64;
                let cash = self.homes[h].coins
                    + self.people.iter().filter(|q| q.home == h).map(|q| q.coins).sum::<u64>();
                (k, h, cash / members)
            })
            .min_by_key(|&(k, _, pc)| (pc, k));
        let Some((kin_id, home, cash_pc)) = target else {
            return;
        };
        let years = self.day.saturating_sub(e.left_day) as f32 / DAYS_PER_YEAR as f32;
        // İlk yıllar gurbette tutunma dönemi; sonra bağ yavaşça zayıflar.
        let settle = (years / 1.5).min(1.0);
        let fade = (-years / 22.0).exp();
        let hardship = self.homes[home].hardship as f32;
        let need = ((1.0 - cash_pc as f32 / 2_000.0).clamp(0.0, 1.0) + 0.25 * hardship.min(4.0)).min(1.8);
        let annual = 1.10 * e.bond * e.fortune * settle * fade * (0.35 + need);
        let rng = self.diaspora.rng.get_or_insert_with(|| Rng::stream(self.seed, 0x6A5B_E7C1));
        if rng.unit() >= annual / WEEKS_PER_YEAR {
            return;
        }
        let size = rng.unit();
        let wanted = ((250.0 + 1_300.0 * e.fortune) * (0.6 + 0.8 * size) * (1.0 + 0.5 * need)) as u64;
        let amount = wanted.min(self.external_coins.saturating_sub(EXTERNAL_FLOOR_CENTS));
        if amount < 50 {
            return;
        }
        self.external_coins -= amount;
        self.homes[home].coins += amount;
        self.diaspora.stats.remitted_cents += amount;
        self.diaspora.stats.remittances += 1;
        let first = e.remits == 0;
        let year_gap = self.day.saturating_sub(e.last_note_day) >= 3 * u64::from(DAYS_PER_YEAR);
        let in_need = self.homes[home].hardship >= 2;
        {
            let em = self.diaspora.emigrants.get_mut(&aid).unwrap();
            em.remits += 1;
        }
        if first || (in_need && year_gap) {
            self.diaspora.emigrants.get_mut(&aid).unwrap().last_note_day = self.day;
            let rel = self.relation_word(&e, kin_id);
            let kin_name = self.name(kin_id).to_string();
            let tail = if in_need { "; darlıktaki haneye tam vaktinde yetişti" } else { "" };
            self.chronicle.record_actors(
                self.day,
                vec![kin_id],
                format_args!(
                    "{kin_name}, gurbetteki {rel} {}{} {} akçe havale aldı{tail}.",
                    e.name,
                    ayrilma_eki(&e.name),
                    akce(amount)
                ),
            );
        }
    }

    /// Gaip malik mirası: kasabadaki mülk ve hesap kasabadaki varislere geçer.
    fn emigrant_died(&mut self, aid: u32) {
        self.diaspora.stats.deaths_abroad += 1;
        let e = self.diaspora.emigrants[&aid].clone();
        // Varis sırası: kasabadaki çocuklar, sonra kardeşler, sonra ana-baba, sonra ayrılan eş.
        let living: Vec<u32> = e.kin.iter().copied().filter(|&k| self.index(k).is_some()).collect();
        let children: Vec<u32> = living
            .iter()
            .copied()
            .filter(|&k| self.people[self.index(k).unwrap()].parents.is_some_and(|pp| pp.contains(&e.head_id)))
            .collect();
        let siblings: Vec<u32> = living
            .iter()
            .copied()
            .filter(|&k| {
                e.parents.is_some()
                    && self.people[self.index(k).unwrap()]
                        .parents
                        .is_some_and(|kp| e.parents.unwrap().iter().any(|x| kp.contains(x)))
            })
            .collect();
        let parents: Vec<u32> = living
            .iter()
            .copied()
            .filter(|&k| e.parents.is_some_and(|pp| pp.contains(&k)))
            .collect();
        let heirs = if !children.is_empty() {
            children
        } else if !siblings.is_empty() {
            siblings
        } else if !parents.is_empty() {
            parents
        } else {
            living
        };
        let plots = self.absentee_plots(aid);
        let mut moved_plots = 0u32;
        for pid in plots {
            if self.property.active_listing_for_plot(pid).is_some() {
                continue; // satış sürüyor; bedeli varislere hesaptan geçer
            }
            self.transfer_plot_on_inheritance(
                pid,
                OwnerRef::Absentee(aid),
                &heirs,
                InheritanceNorm::Equal,
            );
            if !heirs.is_empty() {
                moved_plots += 1;
            }
        }
        if !heirs.is_empty() {
            self.diaspora.stats.inherited_plots += moved_plots;
        }
        {
            let em = self.diaspora.emigrants.get_mut(&aid).unwrap();
            em.alive = false;
            em.heirs = heirs.clone();
        }
        let bal_before = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
        self.settle_dead_emigrant_account(aid);
        if !heirs.is_empty() && (moved_plots > 0 || bal_before >= 500) {
            let heir_name = self.name(heirs[0]).to_string();
            let rel = self.relation_word(&e, heirs[0]);
            let what = match (moved_plots, bal_before) {
                (0, b) => format!("{} akçelik alacağı", akce(b)),
                (n, 0) => format!("{n} parseli"),
                (n, b) => format!("{n} parseli ve {} akçesi", akce(b)),
            };
            let more = if heirs.len() > 1 { " ve diğer varislere" } else { "" };
            self.chronicle.record_actors(
                self.day,
                heirs.clone(),
                format_args!(
                    "Gurbetten acı haber geldi: {heir_name}{} {rel} {} orada öldü. Kasabadaki {what} {heir_name}{}{more} kaldı.",
                    crate::sim::ilgi_eki(&heir_name),
                    e.name,
                    yonelme_eki(&heir_name)
                ),
            );
        }
        self.sync_property_views();
    }

    /// Ölmüş gurbetçinin hesabı: varislere eşit pay; varis yoksa göçen hanenin
    /// gurbetteki ailesine (dış dünya), tek göçmense kasaba kasasına (beytülmal).
    fn settle_dead_emigrant_account(&mut self, aid: u32) {
        let bal = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
        if bal == 0 {
            return;
        }
        self.property.absentee_accounts.insert(aid, 0);
        let e = &self.diaspora.emigrants[&aid];
        let heirs: Vec<usize> = e.heirs.iter().filter_map(|&h| self.index(h)).collect();
        let household_abroad = e.origins.iter().any(|&o| o >> 32 == KIND_HOUSE);
        if !heirs.is_empty() {
            let n = heirs.len() as u64;
            for (k, &hi) in heirs.iter().enumerate() {
                let share = bal / n + u64::from((k as u64) < bal % n);
                self.people[hi].coins += share;
            }
            self.diaspora.stats.inherited_cents += bal;
        } else if household_abroad {
            self.external_coins += bal;
            self.diaspora.stats.withdrawn_cents += bal;
        } else {
            self.laws.stats.treasury_cents += bal;
            self.diaspora.stats.escheat_cents += bal;
        }
    }

    pub fn diaspora_stats(&self) -> (DiasporaStats, usize, u64) {
        let abs: u64 = self.property.absentee_accounts.values().sum();
        (self.diaspora.stats.clone(), self.diaspora.emigrants.values().filter(|e| e.alive).count(), abs)
    }
}

#[cfg(test)]
mod tests {
    use super::ayrilma_eki;
    #[test]
    fn ayrilma_eki_uyumu() {
        assert_eq!(ayrilma_eki("Ali"), "'den");
        assert_eq!(ayrilma_eki("Kaya"), "'dan");
        assert_eq!(ayrilma_eki("Koç"), "'tan");
        assert_eq!(ayrilma_eki("Mehmet"), "'ten");
        assert_eq!(ayrilma_eki("Ayşe"), "'den");
        assert_eq!(ayrilma_eki("Umut"), "'tan");
        assert_eq!(super::yonelme_eki("Ali"), "'ye");
        assert_eq!(super::yonelme_eki("Kaya"), "'ya");
        assert_eq!(super::yonelme_eki("Koç"), "'a");
    }
}

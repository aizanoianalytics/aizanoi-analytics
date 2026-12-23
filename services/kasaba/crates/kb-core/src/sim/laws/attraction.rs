//! Göç çekimi yasası: kasabaya dışarıdan gelen, kasabada gerçek bir cazibe olduğu için gelir.
//!
//! Dayanaklar:
//! - Lee (1966) "A Theory of Migration": çıkış yerindeki itici, varış yerindeki çekici etkenler,
//!   aradaki engeller (mesafe, maliyet) ve kişisel seçicilik (genç, bekâr daha kolay yer değiştirir).
//! - Harris & Todaro (1970): göç ücret farkına değil, *beklenen* gelir farkına (ücret × iş bulma
//!   olasılığı) bağlıdır; fark kapanınca göç durur.
//! - Kussmaul (1981) "Servants in Husbandry": 15–24 yaş gençlerin büyük kısmı başka hanelerde
//!   yıllık hizmetkârdır; hizmetkâr, işgücü açığı ve geçimi olan hanenin talebiyle tutulur.
//! - Massey ve ark. (1993) göç ağları: gidenler ve yeni gelenler tanıdık zinciri kurar, yol
//!   maliyetini ve riskini düşürür (zincirleme göç).
//! - Kara Ölüm sonrası yeniden yerleşim: boşalan toprak ve konut, düşük ölümlü yerlerden göç çeker.
//!
//! Hiçbir hedef nüfus ya da oran atanmaz: akış, kasabanın o anki durumu ile dış bölgenin
//! durumu arasındaki farktan doğar; dış bölge kendi yavaş dalgalanmasını ve ara sıra kıtlığını yaşar.
use super::super::*;
use crate::{ListingKind, OwnerRef, PlotKind};
use serde::{Deserialize, Serialize};

/// Dış bölgenin (çevre köyler, ova, kasabalar) kasabaya göre durumu.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Region {
    /// Bölgede beklenen gerçek gelir endeksi (1 = olağan yıl).
    pub wage: f32,
    /// Süren bölgesel kriz (kıtlık/savaş) yıl sayısı.
    pub crisis_left: u32,
    /// Kasabadan dışarı yayılan kötü haber (yakın geçmişin olağandışı ölümleri), yıllık söner.
    pub bad_news: f32,
    /// Geçen yıl sonundaki ölüm sayacı (yıllık fazla ölüm hesabı için).
    pub deaths_mark: u64,
    /// Haftalık çekim ölçüsünün yavaş ortalaması (tek haftanın gürültüsünü süzer).
    pub pull_ema: f32,
}

impl Default for Region {
    fn default() -> Self {
        Self { wage: 1.0, crisis_left: 0, bad_news: 0.0, deaths_mark: 0, pull_ema: 0.0 }
    }
}

/// Bir haftalık çekim ölçüsü ve bileşenleri (nedensellik izi için).
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Pull {
    /// Kasabada beklenen gelir / bölgede beklenen gelir − 1 (Harris–Todaro farkı).
    pub income_gap: f32,
    /// Boş toprak + boş konut arzı (0–1).
    pub land: f32,
    /// Tanıdık ağı (0–1): gurbettekiler ve son gelenler.
    pub network: f32,
    /// Yol ve yerleşme engeli (ağ büyüdükçe düşer).
    pub obstacle: f32,
    /// Bölgedeki darlığın itişi (0 olağan, 1 ağır kriz).
    pub push: f32,
}

impl Pull {
    /// Aile yerleşimi için net çekim (engel düşülmüş).
    pub fn family(&self) -> f32 {
        self.income_gap + 0.45 * self.land - self.obstacle
    }
    /// Genç bekâr için net çekim: taşıyacak hanesi yok, engeli daha hafif (Lee seçiciliği).
    pub fn youth(&self) -> f32 {
        self.income_gap - 0.5 * self.obstacle
    }
}

impl Sim {
    /// Yıllık: dış bölgenin dalgalanması ve kasabanın dışarıdaki ünü (kötü haber).
    pub(in crate::sim) fn step_region_yearly(&mut self) {
        let r = &mut self.region;
        // Bölgesel kriz: ~12 yılda bir başlar, 1–3 yıl sürer (yerel değil, ova ölçeğinde kıtlık/savaş).
        let mut started = false;
        if r.crisis_left > 0 {
            r.crisis_left -= 1;
        } else if self.migration.unit() < 1.0 / 12.0 {
            r.crisis_left = 1 + self.migration.index(3) as u32;
            started = true;
        }
        let shock = (self.migration.unit() - 0.5) * 0.16;
        let target = if r.crisis_left > 0 { 0.72 } else { 1.0 };
        r.wage = (target + 0.6 * (r.wage - target) + shock).clamp(0.55, 1.35);
        // Kötü haber: yıllık ölümlerin olağan düzeyi (~%3,5) aşan kısmı dışarı yayılır.
        let pop = self.people.len().max(1) as f32;
        let deaths = self.events.deaths.saturating_sub(r.deaths_mark) as f32;
        r.deaths_mark = self.events.deaths;
        let excess = (deaths / pop - 0.035).max(0.0);
        r.bad_news = (0.5 * r.bad_news + 4.0 * excess).min(0.5);
        if started {
            self.chronicle.record(
                self.day,
                "Çevre ovalarda kıtlık ve darlık başladı; yollarda iş ve ekmek arayanlar çoğaldı.",
            );
        }
    }

    /// Boş (kiralık/meclis elindeki) konut ve tarla sayısı.
    pub(in crate::sim) fn vacant_land_supply(&self) -> (u64, u64) {
        let mut vacant_houses = 0u64;
        let mut free_fields = 0u64;
        for l in self.property.listings.values() {
            match l.kind {
                ListingKind::ForRentHousing => vacant_houses += 1,
                ListingKind::ForLeaseField => free_fields += 1,
                _ => {}
            }
        }
        for p in self.property.plots.values() {
            if p.archived || p.owner != OwnerRef::Council {
                continue;
            }
            if self.property.tenures.contains_key(&p.id)
                || self.property.active_contract_for_plot(p.id).is_some()
                || self.property.active_listing_for_plot(p.id).is_some()
            {
                continue;
            }
            match p.kind {
                PlotKind::Residential if p.building_id.is_some() => vacant_houses += 1,
                PlotKind::Field => free_fields += 1,
                _ => {}
            }
        }
        (vacant_houses, free_fields)
    }

    /// Kasabanın bu haftaki çekimi: beklenen gelir farkı, toprak, ağ, engel, itiş, güvenlik.
    pub(in crate::sim) fn town_pull(&self) -> Pull {
        let adult = |p: &Person| {
            (16 * DAYS_PER_YEAR..60 * DAYS_PER_YEAR).contains(&p.age_days) && p.law.wear < 0.45
        };
        let mut adults = 0u32;
        let mut idle = 0u32;
        for p in &self.people {
            if !adult(p) || self.jail(p) || self.isolated(p) {
                continue;
            }
            adults += 1;
            if p.job == Job::Rest && p.law.active_profession.is_none() && p.law.builder_site.is_none() {
                idle += 1;
            }
        }
        // İş bulma olasılığı: boşta kalan yetişkin payının tersi (Harris–Todaro istihdam olasılığı).
        let employ = if adults == 0 { 1.0 } else { (1.0 - idle as f32 / adults as f32).clamp(0.2, 1.0) };
        let pop = self.people.len().max(1) as f32;
        let food_pc = self.homes.iter().map(|h| h.stock.food()).sum::<f32>() / pop;
        // Olağan bir yıl 1'e denk gelsin: tam doyum (~2,5 birim/kişi) ve olağan istihdam (~%90)
        // taban kabul edilir; fark yalnız bunlardan sapmadan doğar.
        let food = (food_pc / 2.5).clamp(0.4, 1.1);
        let employ_rel = (employ / 0.90).min(1.10);
        let crime = self.laws.crime_days.len().min(28) as f32 / 28.0;
        let outbreak = if self.laws.outbreak.is_some() { 0.25 } else { 0.0 };
        let safety = (1.0 - 0.3 * (crime - 0.15).max(0.0) - outbreak - self.region.bad_news).clamp(0.2, 1.0);
        let town_income = self.economy.wage_multiplier * employ_rel * food * safety;
        let income_gap = town_income / self.region.wage.max(0.3) - 1.0;
        let (houses, fields) = self.vacant_land_supply();
        let land = (houses + fields).min(12) as f32 / 12.0;
        let recent_in: u64 = self.laws.culture.flows8.iter().map(|&(_, a)| a).sum();
        let network = ((self.diaspora.emigrants.len() as f32 + 2.0 * recent_in as f32) / 24.0).min(1.0);
        let obstacle = 0.22 * (1.0 - 0.6 * network);
        let push = ((1.0 - self.region.wage) / 0.3).clamp(0.0, 1.0);
        Pull { income_gap, land, network, obstacle, push }
    }

    /// Hizmetkâr tutmak isteyen haneler: tarlası olan, çalışabilir yetişkini az, bir boğazı daha
    /// besleyecek erzakı ve kesesi olan, evinde yer bulunan haneler.
    pub(in crate::sim) fn servant_demand(&self) -> Vec<usize> {
        (0..self.homes.len())
            .filter(|&h| {
                let home = &self.homes[h];
                if home.members == 0 || home.members + 1 > home.capacity || home.field_id.is_none() {
                    return false;
                }
                let workers = self
                    .people
                    .iter()
                    .filter(|p| {
                        p.home == h
                            && (14 * DAYS_PER_YEAR..60 * DAYS_PER_YEAR).contains(&p.age_days)
                            && p.law.wear < 0.45
                    })
                    .count();
                let purse: u64 = home.coins
                    + self.people.iter().filter(|p| p.home == h).map(|p| p.coins).sum::<u64>();
                workers <= 2
                    && home.stock.food() >= (home.members + 1) as f32 * 2.0
                    && purse >= 400
            })
            .collect()
    }
}

impl Sim {
    /// Köy dışı evlilik (evlilik ufku): kasabada yaşına uygun eş bulamayan bekâr, komşu köyden
    /// biriyle evlenir ve eş kasabaya gelir. Göçün nedeni ücret değil eştir (Lee: kişisel etken).
    /// Yerel evlilik pazarı ne kadar darsa olasılık o kadar yüksektir; tanıdık ağı kolaylaştırır.
    pub(in crate::sim) fn marriage_in(&mut self, network: f32) {
        let day = self.day;
        let single = |p: &Person| {
            p.spouse.is_none()
                && (22 * DAYS_PER_YEAR..40 * DAYS_PER_YEAR).contains(&p.age_days)
                && p.needs.health > 0.68
                && p.needs.hunger < 0.45
                && p.law.mourning_until <= day
                && p.law.widowed_until <= day
        };
        let singles: Vec<usize> = (0..self.people.len())
            .filter(|&i| single(&self.people[i]) && !self.isolated(&self.people[i]) && !self.jail(&self.people[i]))
            .collect();
        for &i in &singles {
            let p = &self.people[i];
            let age = p.age();
            // Yerelde yaşı uyan karşı cinsten bekâr sayısı: ne kadar azsa dışarıya o kadar bakılır.
            let local = singles
                .iter()
                .filter(|&&j| {
                    let q = &self.people[j];
                    q.sex != p.sex && (q.age() - age).abs() <= 8.0 && !self.close_kin(p, q)
                })
                .count();
            let home = p.home;
            let (pid, psex, psur) = (p.id, p.sex, p.surname);
            if self.homes[home].members + 1 > self.homes[home].capacity
                || self.homes[home].stock.food() < (self.homes[home].members + 1) as f32 * 1.5
            {
                continue;
            }
            let prob = 0.006 * (0.6 + 0.8 * network) / (1.0 + local as f32);
            if self.migration.unit() >= prob {
                continue;
            }
            let sex = if psex == crate::Sex::Female { Sex::Male } else { crate::Sex::Female };
            let sp_age = (age + (self.migration.unit() - 0.5) * 8.0).clamp(18.0, 45.0) as u32;
            // Gelin kocanın soyadını alır: gelen kadınsa yerel soyadla, gelen erkekse kendi soyadıyla.
            let incoming_sur = if sex == crate::Sex::Female { psur } else { self.migration.index(SURNAMES.len()) };
            let mut sp = self.person(home, sex, sp_age, incoming_sur);
            sp.lineage_id = self.power.alloc_lineage_id(incoming_sur);
            let dowry = self.treasury.min(300);
            self.treasury -= dowry;
            sp.coins = dowry;
            sp.spouse = Some(pid);
            sp.law.ever_married = true;
            sp.law.married_day = day;
            sp.trust.insert(pid, 0.55);
            let sid = sp.id;
            let sname = sp.name.clone();
            self.people.push(sp);
            self.homes[home].members += 1;
            self.events.arrivals += 1;
            self.outside_contact += 0.35;
            let lp = &mut self.people[i];
            lp.spouse = Some(sid);
            lp.law.ever_married = true;
            lp.law.married_day = day;
            lp.law.courting = None;
            lp.trust.insert(sid, 0.55);
            if psex == crate::Sex::Female && sex == Sex::Male {
                let first = lp.name.split_whitespace().next().unwrap_or("").to_owned();
                let surname = self.people.last().map(|s| s.surname).unwrap_or(psur);
                let text = self.surname_text(surname).to_owned();
                let lp = &mut self.people[i];
                lp.name = format!("{first} {text}");
                lp.surname = surname;
            }
            let lname = self.people[i].name.clone();
            let hid = self.homes[home].house_id;
            self.record_structured(
                day,
                vec![pid, sid],
                format_args!(
                    "{lname}, kasabada uygun eş bulamayınca komşu köyden {sname} ile evlendi; {sname} kasabaya yerleşti."
                ),
                Some(crate::EventKind::Family),
                Some(hid).filter(|&id| id != 0),
                None,
                Some(format!("yerelde yaşı uyan {local} aday, tanıdık ağı {:.0}%", 100.0 * network)),
                None,
            );
        }
    }
}

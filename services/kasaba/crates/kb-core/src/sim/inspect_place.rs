//! Haritada tıklanan yapı ve hayvan için salt okunur bilgi kartı.
//! Yalnız mevcut durumu okur; simülasyonu ve belirlenimciliği değiştirmez.

use super::*;
use crate::person::{Job, Profession};
use crate::OwnerRef;

/// Tıklanan yer ya da hayvanın kartı. Kişi satırları tıklanınca kişi kartı açılır.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PlaceInfo {
    pub title: String,
    pub subtitle: String,
    /// (etiket, değer) satırları.
    pub facts: Vec<(String, String)>,
    /// Kişi bölümleri: başlık ve (kişi kimliği, satır metni).
    pub groups: Vec<(String, Vec<(u32, String)>)>,
    /// Serbest notlar (ör. ahırdaki hayvanlar).
    pub notes: Vec<String>,
}

pub(crate) fn job_label(job: Job) -> &'static str {
    match job {
        Job::Farm => "çiftçi",
        Job::Wood => "oduncu",
        Job::Fish => "balıkçı",
        Job::Quarry => "taşçı",
        Job::Mill => "değirmenci",
        Job::Bake => "fırıncı",
        Job::Smith => "demirci",
        Job::Rest => "işsiz",
    }
}

fn kind_label(kind: BuildingKind) -> &'static str {
    match kind {
        BuildingKind::House => "Ev",
        BuildingKind::Tavern => "Meyhane",
        BuildingKind::TownHall => "Belediye (meclis)",
        BuildingKind::Market => "Pazar",
        BuildingKind::Well => "Kuyu",
        BuildingKind::Mill => "Değirmen",
        BuildingKind::Smithy => "Demirci",
        BuildingKind::Bakery => "Fırın",
        BuildingKind::Barn => "Ambar",
        BuildingKind::Temple => "Tapınak",
        BuildingKind::Graveyard => "Mezarlık",
        BuildingKind::Quarry => "Taş ocağı",
        BuildingKind::Dock => "Rıhtım",
        BuildingKind::Jail => "Hapishane",
        BuildingKind::School => "Okul",
        BuildingKind::Infirmary => "Şifahane",
        BuildingKind::Guardhouse => "Bekçi kulübesi",
        BuildingKind::PasturePen => "Ağıl",
        BuildingKind::Carpentry => "Marangozhane",
        BuildingKind::Pottery => "Çömlekhane",
        BuildingKind::Weaver => "Dokumahane",
        BuildingKind::CaravanPost => "Kervansaray",
        BuildingKind::Shack => "Baraka",
    }
}

fn tenure_label(t: crate::TenureStatus) -> &'static str {
    use crate::TenureStatus as T;
    match t {
        T::Miri => "mîrî (meclis toprağı)",
        T::Private => "tapulu özel mülk",
        T::Rented => "kirada",
        T::Squatter => "fiilî işgal",
        T::ForSale => "satılık",
        T::ForRent => "kiralık",
        T::Common => "ortak kullanım",
        T::Public => "kamu yapısı",
    }
}

/// Yapıda çalışan meslek(ler): sabit iş ya da uzmanlık.
fn workplace_roles(kind: BuildingKind) -> (Option<Job>, Option<Profession>) {
    match kind {
        BuildingKind::Mill => (Some(Job::Mill), None),
        BuildingKind::Bakery => (Some(Job::Bake), None),
        BuildingKind::Smithy => (Some(Job::Smith), None),
        BuildingKind::Quarry => (Some(Job::Quarry), None),
        BuildingKind::Dock => (Some(Job::Fish), None),
        BuildingKind::School => (None, Some(Profession::Teacher)),
        BuildingKind::Infirmary => (None, Some(Profession::Healer)),
        BuildingKind::Temple => (None, Some(Profession::Imam)),
        BuildingKind::Guardhouse | BuildingKind::Jail => (None, Some(Profession::Guard)),
        BuildingKind::TownHall => (None, Some(Profession::Clerk)),
        BuildingKind::PasturePen => (None, Some(Profession::Shepherd)),
        BuildingKind::Weaver => (None, Some(Profession::Weaver)),
        BuildingKind::Pottery => (None, Some(Profession::Potter)),
        BuildingKind::Market => (None, Some(Profession::Butcher)),
        _ => (None, None),
    }
}

fn akce(kurus: u64) -> String {
    format!("{:.0} akçe", crate::kurus_to_akce(kurus))
}

impl Sim {
    fn residence_building(&self, home: usize) -> Option<usize> {
        let h = &self.homes[home];
        if h.is_outdoors() || h.members == 0 {
            return None;
        }
        Some(h.residence.and_then(|r| r.building_id()).unwrap_or(h.building_id))
    }

    fn owner_ref_label(&self, owner: OwnerRef) -> (String, Option<u32>) {
        match owner {
            OwnerRef::Council => ("Meclis (mîrî)".to_owned(), None),
            OwnerRef::Household(hid) => match self.house_index_by_id(hid) {
                Some(hi) => (
                    self.household_name(hi),
                    self.people.iter().filter(|p| p.home == hi).max_by(|a, b| a.age().total_cmp(&b.age())).map(|p| p.id),
                ),
                None => (format!("Hane #{hid} (dağılmış)"), None),
            },
            OwnerRef::Person(pid) => (self.name(pid).to_owned(), self.index(pid).map(|_| pid)),
            OwnerRef::Absentee(aid) => (format!("Şehir dışı malik (#{aid})"), None),
        }
    }

    fn person_line(&self, p: &Person) -> String {
        let work = match p.law.active_profession {
            Some(pr) => pr.label(),
            None if p.age() < 14. => "çocuk",
            None => job_label(p.job),
        };
        format!("{} · {:.0} yaş · {}", p.name, p.age().floor(), work)
    }

    /// Haritadaki bir yapının kartı (`BuildingView::id`).
    pub fn building_info(&self, building_id: u32) -> Option<PlaceInfo> {
        let bid = building_id as usize;
        let b = self.map.buildings.get(bid).filter(|b| b.w > 0)?;
        let mut info = PlaceInfo {
            title: format!("{} #{}", kind_label(b.kind), b.id),
            ..PlaceInfo::default()
        };
        let stages = ["temel", "iskele", "duvar", "çatı"];
        if b.construction < 4 {
            info.facts.push((
                "İnşaat".into(),
                format!("sürüyor · {}", stages[b.construction.min(3) as usize]),
            ));
        }
        if let Some(plot_id) = self.property.plot_of_building(bid) {
            if let Some(plot) = self.property.plots.get(&plot_id) {
                let (owner, _) = self.owner_ref_label(plot.owner);
                info.facts.push(("Tapu sahibi".into(), owner));
            }
            info.facts.push(("Parsel".into(), format!("#{plot_id}")));
        } else if let Some(hid) = b.owner_household {
            let (owner, _) = self.owner_ref_label(OwnerRef::Household(hid));
            info.facts.push(("Sahibi".into(), owner));
        }
        info.facts.push(("Durum".into(), tenure_label(b.tenure_status).to_owned()));

        // Bu yapıda oturan haneler.
        let resident_homes: Vec<usize> = (0..self.homes.len())
            .filter(|&h| self.residence_building(h) == Some(bid))
            .collect();
        if let Some(&first) = resident_homes.first() {
            info.subtitle = resident_homes
                .iter()
                .map(|&h| self.household_name(h))
                .collect::<Vec<_>>()
                .join(", ");
            let h = &self.homes[first];
            if h.house_level > 0 {
                let names = super::laws::dwelling::LEVEL_NAMES;
                info.facts.push((
                    "Ev".into(),
                    names[(h.house_level.clamp(1, 6) - 1) as usize].to_owned(),
                ));
            }
            for &hi in &resident_homes {
                let h = &self.homes[hi];
                let label = if resident_homes.len() > 1 {
                    format!("{} kesesi", self.household_name(hi))
                } else {
                    "Hane kesesi".into()
                };
                info.facts.push((label, akce(h.coins)));
                if let Some(field) = h.field_id {
                    let _ = field;
                    info.facts.push((
                        "Tarla".into(),
                        format!(
                            "ürün %{:.0} · toprak %{:.0}",
                            h.crop * 100.,
                            h.soil_fertility() * 100.
                        ),
                    ));
                }
                if let Some(s) = self.livestock.shelters.get(&h.house_id) {
                    if s.ahir + s.agil + s.kumes > 0 {
                        info.facts.push((
                            "Barınak".into(),
                            format!("ahır {} · ağıl {} · kümes {}", s.ahir, s.agil, s.kumes),
                        ));
                    }
                }
                let herd = self.animal_count_words(h.house_id);
                if !herd.is_empty() {
                    info.notes.push(format!("Hayvanlar: {herd}"));
                }
            }
            let members: Vec<(u32, String)> = self
                .people
                .iter()
                .filter(|p| resident_homes.contains(&p.home))
                .map(|p| (p.id, self.person_line(p)))
                .collect();
            info.groups.push((format!("Oturanlar ({})", members.len()), members));
        }

        // Çalışanlar: bu türdeki en yakın iş yeri bu yapıysa.
        let (job, prof) = workplace_roles(b.kind);
        if job.is_some() || prof.is_some() {
            let door = self.map.door(bid);
            let workers: Vec<(u32, String)> = self
                .people
                .iter()
                .filter(|p| {
                    (job.is_some_and(|j| p.job == j && p.law.active_profession.is_none())
                        || prof.is_some_and(|pr| p.law.active_profession == Some(pr)))
                        && p.age() >= 12.
                })
                .filter(|p| {
                    let home_door = self.home_door(p.home);
                    self.nearest_workplace(home_door, b.kind)
                        .map_or(true, |t| t == door)
                })
                .map(|p| (p.id, self.person_line(p)))
                .collect();
            info.groups.push((format!("Çalışanlar ({})", workers.len()), workers));
        }
        if b.kind == BuildingKind::TownHall {
            if let Some(mid) = self.laws.stats.mayor_id {
                info.facts.insert(0, ("Başkan".into(), self.name(mid).to_owned()));
            }
            info.facts.push(("Kasaba kesesi".into(), akce(self.treasury)));
        }
        if b.kind == BuildingKind::Market && !self.laws.narh.is_empty() {
            let narh: Vec<String> = self
                .laws
                .narh
                .iter()
                .map(|n| {
                    format!(
                        "{} {} {:.1}",
                        n.good.label(),
                        if n.ceiling { "tavan" } else { "taban" },
                        n.price * crate::PRICE_TO_AKCE
                    )
                })
                .collect();
            info.notes.push(format!("Narh: {}", narh.join(", ")));
        }

        // Şu an içeride olanlar (kapı karosunda, içeride).
        let door = self.map.door(bid);
        let inside: Vec<(u32, String)> = self
            .people
            .iter()
            .filter(|p| p.indoors && p.tile == door)
            .map(|p| (p.id, self.person_line(p)))
            .collect();
        if !inside.is_empty() {
            info.groups.push((format!("Şu an içeride ({})", inside.len()), inside));
        }
        if info.subtitle.is_empty() {
            info.subtitle = if resident_homes.is_empty() && b.kind == BuildingKind::House {
                "Boş ev".into()
            } else {
                tenure_label(b.tenure_status).to_owned()
            };
        }
        Some(info)
    }
}

#[cfg(test)]
mod tests {
    use crate::{BuildingKind, Sim};

    #[test]
    fn kasaba_iq_ortalamasi_100_ve_zekaya_gore_sirali() {
        let sim = Sim::new(7);
        let iq = sim.town_iq();
        assert_eq!(iq.len(), sim.people().len());
        let mean = iq.values().map(|&v| f32::from(v)).sum::<f32>() / iq.len() as f32;
        assert!((mean - 100.).abs() < 1.5, "ortalama {mean}");
        let mut by: Vec<(f32, u16)> = sim.people().iter().map(|p| (p.intellect(), iq[&p.id])).collect();
        by.sort_by(|a, b| a.0.total_cmp(&b.0));
        assert!(by.windows(2).all(|w| w[0].1 <= w[1].1), "zekâ arttıkça IQ düşmemeli");
        let d = sim.person_detail(sim.people()[0].id).unwrap();
        assert_eq!(d.iq, Some(iq[&sim.people()[0].id]));
        assert!(d.intellect > 0. && d.intellect < 1.);
    }

    #[test]
    fn ev_karti_oturanlari_ve_hayvan_karti_sahibini_gosterir() {
        let mut sim = Sim::new(7);
        sim.run_days(3);
        let snap = sim.snapshot();
        let house = snap
            .buildings
            .iter()
            .filter(|b| b.kind == BuildingKind::House)
            .find_map(|b| sim.building_info(b.id).filter(|i| i.groups.iter().any(|(t, g)| t.starts_with("Oturanlar") && !g.is_empty())))
            .expect("en az bir evde oturan olmalı");
        assert!(house.facts.iter().any(|(k, _)| k == "Hane kesesi"), "{house:?}");
        let (_, residents) = house.groups.iter().find(|(t, _)| t.starts_with("Oturanlar")).unwrap();
        for (id, _) in residents {
            assert!(snap.people.iter().any(|p| p.id == *id), "oturan gerçek kişi olmalı");
        }
        let hall = snap.buildings.iter().find(|b| b.kind == BuildingKind::TownHall).unwrap();
        let hall_info = sim.building_info(hall.id).unwrap();
        assert!(hall_info.facts.iter().any(|(k, _)| k == "Kasaba kesesi"));
        let animal = snap.animals.first().expect("kurucu sürü");
        let a = sim.animal_info(animal.id).unwrap();
        assert!(a.facts.iter().any(|(k, _)| k == "Yaş"));
        assert!(!a.subtitle.is_empty());
        assert!(sim.building_info(u32::MAX).is_none());
        assert!(sim.animal_info(u32::MAX).is_none());
    }

    #[test]
    fn toprak_ekimle_yorulur_dinlenince_toparlanir() {
        let mut sim = Sim::new(7);
        let h = (0..sim.homes.len()).find(|&h| sim.homes[h].field_id.is_some() && sim.homes[h].members > 0).unwrap();
        let hid = sim.homes[h].house_id;
        sim.livestock.animals.retain(|a| a.owner != hid);
        sim.season = 1;
        sim.homes[h].crop = 0.5;
        for _ in 0..90 {
            sim.homes[h].crop = 0.5;
            sim.tend_soil();
        }
        let tired = sim.homes[h].soil_fatigue;
        assert!(tired > 0.05, "ekili yaz toprağı yormalı: {tired}");
        sim.season = 0;
        sim.homes[h].crop = 0.0;
        for _ in 0..30 {
            sim.tend_soil();
        }
        assert!(sim.homes[h].soil_fatigue < tired, "nadas onarmalı");
        assert!(sim.homes[h].soil_yield_mul() <= 1.0 && sim.homes[h].soil_yield_mul() >= 0.7);
    }
}

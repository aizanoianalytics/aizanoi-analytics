use super::*;
use std::time::Instant;

fn equal_snapshots(a: Snapshot, b: Snapshot) {
    assert_eq!(
        (a.tick, a.width, a.height, a.weather),
        (b.tick, b.width, b.height, b.weather)
    );
    assert_eq!(a.ground, b.ground);
    assert_eq!(a.growth, b.growth);
    assert_eq!(a.chronicle_tail, b.chronicle_tail);
    assert_eq!(a.buildings.len(), b.buildings.len());
    for (a, b) in a.buildings.iter().zip(&b.buildings) {
        let fields = |v: &BuildingView| {
            (
                v.id,
                v.kind,
                v.x,
                v.y,
                v.w,
                v.h,
                v.door_x,
                v.door_y,
                v.lit,
                v.smoke,
                v.owner_household,
                v.construction,
            )
        };
        assert_eq!(fields(a), fields(b));
    }
    assert_eq!(a.people.len(), b.people.len());
    for (a, b) in a.people.iter().zip(&b.people) {
        assert_eq!(a.name, b.name);
        let fields = |v: &PersonView| {
            (
                v.id,
                v.household,
                v.sex,
                v.look,
                v.dir,
                v.activity,
                v.bubble,
                v.indoors,
            )
        };
        assert_eq!(fields(a), fields(b));
        let numbers = |v: &PersonView| [v.age_years, v.x, v.y, v.wealth].map(f32::to_bits);
        assert_eq!(numbers(a), numbers(b));
    }
}

#[test]
fn uc_gun_belirlenimci() {
    fn serde_supported<T: Serialize + serde::de::DeserializeOwned>() {}
    serde_supported::<Sim>();
    serde_supported::<PersonDetail>();
    serde_supported::<TownStats>();
    let (mut a, mut b) = (Sim::new(42), Sim::new(42));
    for _ in 0..3 * TICKS_PER_DAY {
        a.step();
        b.step();
        if a.tick % 41 == 0 {
            equal_snapshots(a.snapshot(), b.snapshot());
        }
    }
    equal_snapshots(a.snapshot(), b.snapshot());
    assert_ne!(a.snapshot().ground, Sim::new(43).snapshot().ground);
    assert_eq!(a.town_stats(), b.town_stats());
}

#[test]
fn yirmi_yil_nufus_ve_ekonomi() {
    for seed in [1, 29] {
        let mut sim = Sim::new(seed);
        let initial = sim.stats();
        for _ in 0..20 * DAYS_PER_YEAR {
            sim.run_days(1);
            assert!(
                (40..=400).contains(&sim.people.len()),
                "tohum {seed}, gün {}",
                sim.day
            );
            assert!(sim
                .people
                .iter()
                .all(|p| p.memory.len() <= 32 && sim.map.walkable(p.tile)));
        }
        let s = sim.stats();
        assert_eq!(s.money_cents, initial.money_cents);
        assert_eq!(
            s.population as u64,
            initial.population as u64 + s.events.births + s.events.arrivals
                - s.events.deaths
                - s.events.departures
        );
        assert_eq!(s.events.deaths, sim.burials.len() as u64);
        assert!(s.events.births > 0 && s.events.arrivals > 0 && s.events.deaths > 0);
        assert!(s.work_days > 20_000 && s.trades > 1_000 && s.output.into_iter().all(|n| n > 0.));
        assert!(s.forest > 0.3 && s.fish > 0.2);
        assert!(s.winter_hunger > s.other_hunger);
    }
}

#[test]
fn iki_yuz_kiside_tik_hizi() {
    let mut sim = Sim::new(1);
    // Ölçüm dokusu: her işçi yetişkin, ev ve iş yerlerine dağılmış.
    let n_homes = sim.homes.len();
    for i in sim.people.len()..200 {
        let home = i % n_homes;
        let p = sim.person(home, Sex::Female, 25, i % SURNAMES.len());
        sim.people.push(p);
    }
    sim.recount();
    for h in &mut sim.homes {
        h.stock = Stock::new(h.members);
    }
    assert_eq!(sim.people.len(), 200);
    let elapsed = Instant::now();
    sim.run_days(5);
    let ms = elapsed.elapsed().as_secs_f64() * 1000. / f64::from(5 * TICKS_PER_DAY);
    println!("200 kişi, önbellek ısınması dahil: {ms:.5} ms/tik");
    assert!(
        ms < if cfg!(debug_assertions) { 3.0 } else { 0.05 },
        "{ms:.3} ms/tik"
    );
}

#[test]
fn odunsuz_kis_ve_goc_karari() {
    let mut sim = Sim::new(7);
    sim.season = 3;
    sim.weather = Weather::Snow;
    sim.homes[0].stock[Good::Wood] = 0.;
    sim.lunch();
    assert!(!sim.homes[0].warm);
    assert!(
        sim.people[0].needs.health
            < sim
                .people
                .iter()
                .find(|p| p.home == 1)
                .unwrap()
                .needs
                .health
    );
    let money = sim.stats().money_cents;
    sim.homes[0].coins = 0;
    sim.treasury += money - sim.stats().money_cents;
    for p in sim.people.iter_mut().filter(|p| p.home == 0) {
        sim.treasury += p.coins;
        p.coins = 0;
    }
    sim.homes[0].stock = Stock::default();
    sim.homes[0].hardship = 8;
    let members = sim.homes[0].members;
    sim.migrate();
    assert_eq!(sim.events.departures, members as u64);
    assert_eq!(sim.stats().money_cents, money);
}

#[test]
#[ignore = "Üç tohumlu uzun deneme; release kipinde çalıştırılır"]
fn yuz_elli_yil_uc_tohum() {
    let runs = [1, 7, 29].map(|seed| std::thread::spawn(move || balance_run(seed)));
    for run in runs {
        run.join().unwrap();
    }
}

fn balance_run(seed: u64) {
    let mut sim = Sim::new(seed);
    let initial = sim.stats();
    let mut range = (initial.population, initial.population);
    let mut wealth = vec![initial.mean_wealth];
    let mut max_cases = 0;
    let mut quiet = 0;
    let mut cases = 0;
    let mut need_min = [1.0f64; 6];
    let mut need_max = [0.0f64; 6];
    let mut need_sum = [0.0f64; 6];
    let mut pstd_sum = 0.0f64;
    let mut gdiff_sum = 0.0f64;
    let mut spconv_sum = 0.0f64;
    let mut spconv_n = 0u32;
    let mut friends_sum = 0.0f64;
    let mut pop_sum = 0.0f64;
    let mut fest_prev = 0u64;
    let mut fest_yr_0 = 0u32;
    let mut fest_yr_1 = 0u32;
    let mut fest_yr_2p = 0u32;
    let mut occ_sum = 0.0f64;
    let mut cap_occ_sum = 0.0f64;
    let mut chronicle_samples: Vec<String> = Vec::new();
    let mut prev_job_wd = [0u64; 7];
    let mut prev_prof_wd = [0u64; crate::person::PROFESSION_COUNT];
    let mut job_zero_streak = [0u32; 7];
    let mut job_max_zero = [0u32; 7];
    let mut prof_zero_streak = [0u32; crate::person::PROFESSION_COUNT];
    let mut prof_max_zero = [0u32; crate::person::PROFESSION_COUNT];
    let mut prof_first_active_yr = [0u32; crate::person::PROFESSION_COUNT];
    let mut prof_post_start_max_zero = [0u32; crate::person::PROFESSION_COUNT];
    for year in 1..=150 {
        for _ in 0..DAYS_PER_YEAR {
            sim.run_days(1);
            range.0 = range.0.min(sim.people.len());
            range.1 = range.1.max(sim.people.len());
        }
        let s = sim.stats();
        assert_eq!(s.money_cents, initial.money_cents, "{seed}/{year}");
        pop_sum += s.population as f64;
        if year % 50 == 0 {
            wealth.push(s.mean_wealth);
        }
        // Kronik metinlerinde asla [#id] bulunmamalı.
        for entry in sim.chronicle_entries_tail(30) {
            assert!(
                !entry.text.contains("[#"),
                "{seed}/{year}: kronikte ham id: {}",
                entry.text
            );
            let is_major = entry.text.contains("okul")
                || entry.text.contains("şifahane")
                || entry.text.contains("bekçi kulübesi")
                || entry.text.contains("sur")
                || entry.text.contains("marangozhane")
                || entry.text.contains("kuyu")
                || entry.text.contains("ağıl")
                || entry.text.contains("dokuma atölyesi")
                || entry.text.contains("çömlek atölyesi")
                || entry.text.contains("kervansaray")
                || entry.text.contains("Kervan")
                || entry.text.contains("Şifacı")
                || entry.text.contains("Kâtip")
                || entry.text.contains("İmam")
                || entry.text.contains("Bekçi")
                || entry.text.contains("kadrosu kapandı")
                || entry.text.contains("Olağanüstü")
                || entry.text.contains("protesto")
                || entry.text.contains("zimmet")
                || entry.text.contains("buldu (")
                || entry.text.contains("yavaşladı");
            let is_growth = entry.text.contains("yaptırmaya başladı")
                || entry.text.contains("yeni yuvalarına taşındı")
                || entry.text.contains("yeni yuvasına taşındı")
                || entry.text.contains("yeni tarla")
                || entry.text.contains("şenlik");
            if !chronicle_samples.contains(&entry.text)
                && ((is_major && chronicle_samples.len() < 110)
                    || (is_growth && year <= 25 && chronicle_samples.len() < 35)
                    || (entry.text.contains("oydan") && year % 25 == 1 && chronicle_samples.len() < 110))
            {
                chronicle_samples.push(entry.text);
            }
        }
        let ty = sim.town_stats();
        for k in 0..7 {
            if ty.job_work_days[k] > prev_job_wd[k] {
                job_zero_streak[k] = 0;
            } else {
                job_zero_streak[k] += 1;
                job_max_zero[k] = job_max_zero[k].max(job_zero_streak[k]);
            }
            prev_job_wd[k] = ty.job_work_days[k];
        }
        for k in 0..crate::person::PROFESSION_COUNT {
            if ty.prof_work_days[k] > prev_prof_wd[k] {
                if prof_first_active_yr[k] == 0 {
                    prof_first_active_yr[k] = year;
                }
                prof_zero_streak[k] = 0;
            } else {
                prof_zero_streak[k] += 1;
                prof_max_zero[k] = prof_max_zero[k].max(prof_zero_streak[k]);
                if prof_first_active_yr[k] > 0 {
                    prof_post_start_max_zero[k] = prof_post_start_max_zero[k].max(prof_zero_streak[k]);
                }
            }
            prev_prof_wd[k] = ty.prof_work_days[k];
        }
        let f_this_yr = ty.festivals - fest_prev;
        fest_prev = ty.festivals;
        match f_this_yr {
            0 => fest_yr_0 += 1,
            1 => fest_yr_1 += 1,
            _ => fest_yr_2p += 1,
        }
        occ_sum += f64::from(ty.house_occupancy);
        cap_occ_sum += f64::from(ty.capacity_occupancy);
        let now = ty.infections;
        let yearly = now - cases;
        max_cases = max_cases.max(yearly);
        quiet += u32::from(yearly <= 5);
        cases = now;
        for k in 0..6 {
            need_min[k] = need_min[k].min(s.mean_needs[k]);
            need_max[k] = need_max[k].max(s.mean_needs[k]);
            need_sum[k] += s.mean_needs[k];
        }
        pstd_sum += s.personality_std;
        gdiff_sum += s.genome_personality_diff;
        friends_sum += s.mean_friends;
        if year >= 10 {
            spconv_sum += s.spouse_convergence;
            spconv_n += 1;
        }
    }
    let s = sim.stats();
    let t = sim.town_stats();
    let starvation = sim
        .burials()
        .iter()
        .filter(|b| b.cause == "açlıktan")
        .count();
    let mut genome_in_band = [0usize; 12];
    let mut pers_in_band = [0usize; 11];
    for p in &sim.people {
        for (k, v) in p.genome.values().into_iter().enumerate() {
            if (0.08..=0.92).contains(&v) {
                genome_in_band[k] += 1;
            }
        }
        for (k, v) in p.personality.values().into_iter().enumerate() {
            if (0.08..=0.92).contains(&v) {
                pers_in_band[k] += 1;
            }
        }
    }
    let n = sim.people.len().max(1) as f64;
    let min_g_band = genome_in_band
        .iter()
        .map(|&c| c as f64 / n * 100.0)
        .fold(100.0f64, f64::min);
    let min_p_band = pers_in_band
        .iter()
        .map(|&c| c as f64 / n * 100.0)
        .fold(100.0f64, f64::min);
    let mix = sim.behavior_mix();
    let need_avg: [f64; 6] = std::array::from_fn(|k| need_sum[k] / 150.0);
    println!("{seed}: nüfus {range:?}→{}, servet {wealth:.2?}, Gini {:.3}, kasa {:.2}, açlık {starvation}, borç {}/{}, yıllık vaka {:.2}, sakin {quiet}, zirve {max_cases}, ciddi {}, göç {}/{}, hile {:.2}%, muhtar {}", s.population, s.gini, (sim.treasury + t.treasury_cents) as f64 / 100., t.defaults, t.loans, cases as f64 / 150., t.serious_outbreaks, s.events.arrivals, s.events.departures, t.cheat_rate * 100., t.mayor_changes);
    println!(
        "  {seed} P1 kişilik: sapma ort {:.4} (son {:.4}), |p-g| ort {:.4} (son {:.4}), eş_benz ort {:.1}% (son {:.1}%), ort_dost {:.2}, [0.08;0.92] min gen={min_g_band:.1}% pers={min_p_band:.1}%",
        pstd_sum / 150.0,
        s.personality_std,
        gdiff_sum / 150.0,
        s.genome_personality_diff,
        spconv_sum / f64::from(spconv_n.max(1)) * 100.0,
        s.spouse_convergence * 100.0,
        friends_sum / 150.0,
    );
    println!(
        "  {seed} P1 ihtiyaç ort (min..max): sayg {:.2} ({:.2}..{:.2}), aid {:.2} ({:.2}..{:.2}), guv {:.2} ({:.2}..{:.2}), anl {:.2} ({:.2}..{:.2}), egl {:.2} ({:.2}..{:.2}), hij {:.2} ({:.2}..{:.2})",
        need_avg[0], need_min[0], need_max[0],
        need_avg[1], need_min[1], need_max[1],
        need_avg[2], need_min[2], need_max[2],
        need_avg[3], need_min[3], need_max[3],
        need_avg[4], need_min[4], need_max[4],
        need_avg[5], need_min[5], need_max[5],
    );
    let mixed_honest_pct = if mix.mixed_seller_total_sales > 0 {
        mix.mixed_seller_honest_sales as f64 / mix.mixed_seller_total_sales as f64 * 100.0
    } else {
        0.0
    };
    let mixed_donor_pct = if mix.mixed_donor_ops > 0 {
        mix.mixed_donor_given as f64 / mix.mixed_donor_ops as f64 * 100.0
    } else {
        0.0
    };
    let mean_pop = (pop_sum / 150.0).max(1.0);
    let fights_per_100_yr = (t.fights as f64 / 150.0) / (mean_pop / 100.0);
    let recon_pct = if t.estrangements > 0 {
        t.reconciliations as f64 / t.estrangements as f64 * 100.0
    } else {
        0.0
    };
    let fighter_recon_pct = if mix.fighters_total > 0 {
        mix.fighters_reconciled as f64 / mix.fighters_total as f64 * 100.0
    } else {
        0.0
    };
    let jealous_help_pct = if mix.jealous_total > 0 {
        mix.jealous_helped as f64 / mix.jealous_total as f64 * 100.0
    } else {
        0.0
    };
    println!(
        "  {seed} P1 saf-tip-yok: satıcı={} (hiç={}, karışık={}, hep={}; karışık dürüst satış={:.1}%), verici={} (hiç={}, karışık={}, hep={}; karışık verme={:.1}%), kronik={}",
        mix.sellers_total,
        mix.sellers_never_cheated,
        mix.sellers_mixed,
        mix.sellers_always_cheated,
        mixed_honest_pct,
        mix.donors_total,
        mix.donors_never_gave,
        mix.donors_mixed,
        mix.donors_always_gave,
        mixed_donor_pct,
        sim.chronicle_count(),
    );
    println!(
        "  {seed} P2 sosyal/politik: ort_dost={:.2}, flort={} (ret={}), kusme={}, barisma={} ({:.1}%), kavga={} ({:.2}/100k/y), kiskanc={}, dilekce={}, protesto={}, erken_secim={}, cirak={}, bilgi_kaybi={}, icat={}, festival={} ({:.2}/y), bagis={}",
        friends_sum / 150.0,
        t.courtships,
        t.courtship_rejections,
        t.estrangements,
        t.reconciliations,
        recon_pct,
        t.fights,
        fights_per_100_yr,
        t.jealousy_events,
        t.petitions,
        t.protests,
        t.snap_elections,
        t.apprenticeships,
        t.knowledge_losses,
        t.inventions,
        t.festivals,
        t.festivals as f64 / 150.0,
        t.donations,
    );
    println!(
        "  {seed} P2 saf-tip-yok: kavga_eden={} (barisan={} %{:.1}), kiskanan={} (yardim_eden={} %{:.1}, kiskandigina_yardim={})",
        mix.fighters_total,
        mix.fighters_reconciled,
        fighter_recon_pct,
        mix.jealous_total,
        mix.jealous_helped,
        jealous_help_pct,
        mix.jealous_helped_target,
    );
    let (elec_turnout, elec_cands, elec_winner_share) = sim.election_averages();
    println!(
        "  {seed} P3 harita/inşaat: ev_sayisi={} (dolu_ort={:.1}%, son={:.1}%, kap_ort={:.1}%), kamu_yapisi={} (okul={}, sifahane={}, bekci={}, sur={}), acilan_tarla={}, aktif_santiye={}, tamamlanan={}, insaat_is_gunu={}",
        t.house_count,
        occ_sum / 150.0 * 100.0,
        t.house_occupancy * 100.0,
        cap_occ_sum / 150.0 * 100.0,
        t.public_buildings,
        t.has_school,
        t.has_infirmary,
        t.has_guardhouse,
        t.has_wall,
        t.fields_cleared,
        t.active_constructions,
        t.constructions_completed,
        t.builder_work_days,
    );
    println!(
        "  {seed} P3 festival/seçim: festival={} ({:.2}/y; 0-fest={}y, 1-fest={}y, 2+-fest={}y), seçim katılım={:.1}%, ort_aday={:.2}, kazanan_payı={:.1}%",
        t.festivals,
        t.festivals as f64 / 150.0,
        fest_yr_0,
        fest_yr_1,
        fest_yr_2p,
        elec_turnout * 100.0,
        elec_cands,
        elec_winner_share * 100.0,
    );
    let audit = sim.inequality_audit();
    println!(
        "  {seed} P4 ekonomi/kervan: hayvan={:.1}/{:.0}, kervan={}, ithal={:.1}, ihrac={:.1}, denge={:+.1}, dis_akce={:.1}, yapilar(agil={}, dok={}, com={}, kervansaray={}), aktif_meslek={}",
        t.livestock,
        t.pasture_capacity,
        t.caravan_visits,
        t.trade_imports_cents as f64 / 100.0,
        t.trade_exports_cents as f64 / 100.0,
        t.trade_balance_cents as f64 / 100.0,
        t.external_coins_cents as f64 / 100.0,
        t.has_pasture_pen,
        t.has_weaver,
        t.has_pottery,
        t.has_caravan_post,
        t.active_professions,
    );
    println!(
        "  {seed} P4 uretim: sut={:.0} yun={:.0} et={:.0} giysi={:.0} comlek={:.0} kurutulmus={:.0}",
        s.ext_output[0],
        s.ext_output[1],
        s.ext_output[2],
        s.ext_output[3],
        s.ext_output[4],
        s.ext_output[5],
    );
    println!(
        "  {seed} P4 hizmetler: sifaci_tedavi={}, bekci_yakalama={}, katip_yakalama={}, imam_baris={}, okuryazar={:.1}%, tapinak_havuzu={:.2}",
        t.healer_cures,
        t.guard_catches,
        t.clerk_catches,
        t.imam_reconciliations,
        t.literacy_rate * 100.0,
        t.temple_pool_cents as f64 / 100.0,
    );
    println!(
        "  {seed} P4 meslek_is_gunu (max_0_yil): klasik={:?} ({:?}) | P4={:?} (ilk_yil={:?}, acildiktan_sonra_max0={:?})",
        t.job_work_days,
        job_max_zero,
        t.prof_work_days,
        prof_first_active_yr,
        prof_post_start_max_zero,
    );
    println!(
        "  {seed} P4 esitsizlik: kisi_gini={:.3}, yetiskin_gini={:.3}, hane_gini={:.3}, top10_kisi={:.1}%, top10_hane={:.1}%, hareketlilik={:.3} (qchg={:.1}%)",
        audit.person_gini,
        audit.adult_gini,
        audit.household_gini,
        audit.top10_person_share * 100.0,
        audit.top10_household_share * 100.0,
        audit.wealth_mobility,
        audit.quartile_change_rate * 100.0,
    );
    if seed == 1 || seed == 7 || seed == 29 {
        println!("  {seed} P4 kronik ornekleri ({}):", chronicle_samples.len().min(80));
        for line in chronicle_samples.iter().take(80) {
            println!("    * {line}");
        }
    }
    assert!(
        (40..=400).contains(&range.0) && range.1 <= 400,
        "{seed}: {range:?}"
    );
    assert_eq!(t.elections, 150 + t.snap_elections);
    assert!(s.events.arrivals > 0 && t.infections > 0 && t.mayor_changes > 0);
}

fn evlilik_adayi(sim: &mut Sim, home: usize, sex: Sex, surname: usize) {
    let p = sim.person(home, sex, 24, surname);
    sim.people.push(p);
    sim.recount();
}

#[test]
fn ayni_es_ikinci_kez_secilmez() {
    let mut sim = Sim::new(7);
    let a = sim.people.len();
    evlilik_adayi(&mut sim, 16, Sex::Female, 0);
    evlilik_adayi(&mut sim, 17, Sex::Female, 0);
    evlilik_adayi(&mut sim, 18, Sex::Male, 1);
    let (x, y, z) = (sim.people[a].id, sim.people[a + 1].id, sim.people[a + 2].id);
    let old_name = sim.people[a].name.clone();
    for i in [a, a + 1] {
        sim.people[i].trust.insert(z, 1.);
    }
    sim.people[a + 2].trust.extend([(x, 1.), (y, 1.)]);
    sim.marriages();
    sim.marriages();
    assert_eq!(sim.people[a].spouse, Some(z));
    assert_eq!(sim.people[a + 2].spouse, Some(x));
    assert_eq!(sim.people[a + 1].spouse, None);
    assert_ne!(sim.people[a].name, old_name);
    assert!(sim.chronicle_tail(1)[0].contains(&old_name));
}

#[test]
fn ayri_hanelerde_yakin_akraba_evlenemez() {
    for (ap, bp, cousin) in [
        ([99, 100], [99, 101], false),
        ([99, 100], [101, 102], true),
        ([69, 100], [101, 102], false),
    ] {
        let mut sim = Sim::new(7);
        let a = sim.people.len();
        evlilik_adayi(&mut sim, 16, Sex::Female, 0);
        evlilik_adayi(&mut sim, 17, Sex::Male, 1);
        let (x, y) = (sim.people[a].id, sim.people[a + 1].id);
        sim.pedigree.extend([(x, ap), (y, bp)]);
        if cousin {
            sim.pedigree.extend([(99, [200, 201]), (101, [200, 201])]);
        }
        sim.people[a].trust.insert(y, 1.);
        sim.people[a + 1].trust.insert(x, 1.);
        sim.marriages();
        assert_eq!(sim.people[a].spouse, None);
        assert_eq!(sim.people[a + 1].spouse, None);
    }
}

#[test]
fn es_benzesmesi_ve_guvensiz_evlilik() {
    let mut sim = Sim::new(11);
    sim.people.truncate(4);
    for p in &mut sim.people {
        p.trust.clear();
        p.spouse = None;
        p.age_days = 25 * DAYS_PER_YEAR;
    }
    // Çift 1: güveni yüksek (0,90) — belirgin benzeşmeli.
    let (id0, id1) = (sim.people[0].id, sim.people[1].id);
    sim.people[0].spouse = Some(id1);
    sim.people[1].spouse = Some(id0);
    sim.people[0].trust.insert(id1, 0.90);
    sim.people[1].trust.insert(id0, 0.90);
    sim.people[0].genome.generosity = 0.20;
    sim.people[0].personality = Personality::from_genome(sim.people[0].genome);
    sim.people[1].genome.generosity = 0.80;
    sim.people[1].personality = Personality::from_genome(sim.people[1].genome);

    // Çift 2: güvensiz (-0,20) — eş benzeşmesi olmamalı.
    let (id2, id3) = (sim.people[2].id, sim.people[3].id);
    sim.people[2].spouse = Some(id3);
    sim.people[3].spouse = Some(id2);
    sim.people[2].trust.insert(id3, -0.20);
    sim.people[3].trust.insert(id2, -0.20);
    sim.people[2].genome.generosity = 0.20;
    sim.people[2].personality = Personality::from_genome(sim.people[2].genome);
    sim.people[3].genome.generosity = 0.80;
    sim.people[3].personality = Personality::from_genome(sim.people[3].genome);

    let init_gap = (sim.people[0].personality.generosity - sim.people[1].personality.generosity).abs();
    for _ in 0..86 {
        sim.step_personality_drift();
    }
    let gap_trusted = (sim.people[0].personality.generosity - sim.people[1].personality.generosity).abs();
    let gap_untrusted = (sim.people[2].personality.generosity - sim.people[3].personality.generosity).abs();
    // 10 yılda (86 hafta) güveni yüksek çiftte fark belirgin kapanır (~%45+).
    assert!(gap_trusted < init_gap * 0.65, "güvenli çift farkı: {gap_trusted} / {init_gap}");
    // Güvensiz çiftte cömertlik ekseni (yaşlanma kayması 0) sabit kalır.
    assert!((gap_untrusted - init_gap).abs() < 1e-4, "güvensiz çift farkı: {gap_untrusted}");
}

#[test]
fn travma_kaymasi_plastiklik_ve_otuz_bant() {
    let mut sim = Sim::new(13);
    sim.people[0].age_days = 15 * DAYS_PER_YEAR; // π = 1.40
    sim.people[1].age_days = 72 * DAYS_PER_YEAR; // π = 0.45
    for i in [0, 1] {
        sim.people[i].genome.sociability = 0.60;
        sim.people[i].genome.devotion = 0.40;
        sim.people[i].personality = Personality::from_genome(sim.people[i].genome);
    }
    sim.apply_personality_shock(0, personality::ShockKind::BereavementSpouse);
    sim.apply_personality_shock(1, personality::ShockKind::BereavementSpouse);

    let young_drop = 0.60 - sim.people[0].personality.sociability;
    let elder_drop = 0.60 - sim.people[1].personality.sociability;
    assert!(young_drop > elder_drop * 2.5, "genç {young_drop} vs yaşlı {elder_drop}");
    assert!(sim.people[0].personality.devotion > 0.40);

    // Tekrarlı şoklarda ±0,30 bandı asla aşılmaz.
    for _ in 0..30 {
        sim.apply_personality_shock(0, personality::ShockKind::BereavementSpouse);
    }
    let d = sim.people[0].personality.delta_from(sim.people[0].genome);
    for (k, diff) in d.into_iter().enumerate() {
        assert!(diff.abs() <= Personality::DELTA_MAX + 1e-5, "eksen {k}: {diff}");
    }
    let detail = sim.person_detail(sim.people[0].id).unwrap();
    assert!(!detail.personality_shocks.is_empty());
    assert!(detail.personality_shocks[0].contains("Eşini kaybettikten sonra"));
}

#[test]
fn lamarck_yok_cocuk_genomu_yalniz_genomdan() {
    let mut sim = Sim::new(19);
    let mut mother = sim.person(0, Sex::Female, 28, 0);
    let mut father = sim.person(0, Sex::Male, 30, 0);
    mother.genome = crate::person::Genome {
        generosity: 0.30,
        risk: 0.30,
        patience: 0.30,
        grudges: 0.30,
        honesty: 0.30,
        diligence: 0.30,
        sociability: 0.30,
        curiosity: 0.30,
        ambition: 0.30,
        agreeableness: 0.30,
        devotion: 0.30,
        constitution: 0.50,
        intellect: 0.50,
    };
    father.genome = mother.genome;
    // Ebeveyn kişiliklerini üst banda (+0,30 -> 0,60) taşı.
    mother.personality = Personality::from_values([0.60; 11]);
    father.personality = Personality::from_values([0.60; 11]);

    let mut sum_gen = 0.0f64;
    let mut sum_pers_diff = 0.0f64;
    let count = 200;
    for _ in 0..count {
        let mut child = sim.person(0, Sex::Female, 0, 0);
        child.inherit(&mother, &father);
        sum_gen += f64::from(child.genome.generosity);
        sum_pers_diff += f64::from((child.personality.generosity - child.genome.generosity).abs());
    }
    let avg_gen = sum_gen / f64::from(count);
    // Çocukların genom ortalaması 0,60'a (kişilik) değil ~0,30'a (genom) yakın olmalıdır.
    assert!(avg_gen < 0.38, "Lamarck sızıntısı: ortalama {avg_gen}");
    assert!(sum_pers_diff < 1e-5, "yenidoğan kişiliği genomla eşit başlamalı");
}

#[test]
fn kisilik_varyans_korunumu_ve_jacobi_belirlenimci() {
    let mut sim = Sim::new(23);
    // Jacobi: step_personality_drift sıfır RNG tüketir.
    let rng_before: Vec<u64> = sim
        .people
        .iter()
        .map(|p| {
            let mut r = p.rng;
            r.next_u64()
        })
        .collect();
    sim.step_personality_drift();
    let rng_after: Vec<u64> = sim
        .people
        .iter()
        .map(|p| {
            let mut r = p.rng;
            r.next_u64()
        })
        .collect();
    assert_eq!(rng_before, rng_after);

    // 20 yıllık koşuda kişilik varyansı korunur, genom-kişilik farkı canlı kalır ve yeni ihtiyaçlar ölmez.
    sim.run_days(20 * DAYS_PER_YEAR);
    let s = sim.stats();
    assert!(s.personality_std >= 0.13, "homojenleşme: {:.4}", s.personality_std);
    assert!(s.genome_personality_diff >= 0.015, "kayma ölü: {:.4}", s.genome_personality_diff);
    for (k, &v) in s.mean_needs.iter().enumerate() {
        assert!((0.20..=0.95).contains(&v), "ihtiyaç {k} uçta: {v:.3}");
    }
    // PersonDetail tüm yeni alanları doldurur.
    let id = sim.people[0].id;
    let d = sim.person_detail(id).unwrap();
    assert_eq!(d.personality.values().len(), 11);
    assert_eq!(d.genome.values().len(), 12);
    assert!(d.close_friends.len() <= 5);
}

#[test]
fn tapinak_ibadeti_anlami_doldurur() {
    let mut sim = Sim::new(31);
    let i = sim.people.iter().position(|p| p.age() >= 18.0).unwrap();
    sim.people[i].needs.meaning = 0.10;
    sim.people[i].needs.energy = 0.90;
    sim.people[i].market = false;
    sim.people[i].going = None;
    sim.people[i].tile = sim.temple;
    sim.people[i].activity = Activity::Praying;
    sim.temple_service();
    assert!(sim.people[i].needs.meaning > 0.25);
}

#[test]
fn kusme_ticareti_keser_ve_tapinak_barisma_soku_uygular() {
    let mut sim = Sim::new(37);
    let a = sim.people.iter().position(|p| p.age() >= 20.0).unwrap();
    let home_a = sim.people[a].home;
    let b = sim
        .people
        .iter()
        .position(|p| p.age() >= 20.0 && p.home != home_a)
        .unwrap();
    let (aid, bid) = (sim.people[a].id, sim.people[b].id);
    sim.people[a].trust.insert(bid, -0.60);
    sim.people[b].trust.insert(aid, -0.55);
    sim.check_estrangements();
    assert!(sim.people[a].law.is_estranged(bid));
    assert!(sim.people[b].law.is_estranged(aid));
    assert_eq!(sim.town_stats().estrangements, 1);
    assert_eq!(sim.person_detail(aid).unwrap().estranged.len(), 1);

    // Küs oldukları için sohbette güven artmaz.
    sim.people[a].tile = sim.tavern;
    sim.people[b].tile = sim.tavern;
    sim.people[a].activity = Activity::Socializing;
    sim.people[b].activity = Activity::Socializing;
    let trust_before = sim.people[a].attitude(bid);
    sim.company(sim.tavern, Activity::Socializing);
    assert!(sim.people[a].attitude(bid) <= trust_before);

    // Tapınakta barışma: kırgınlık azalır, ShockKind::Reconciliation uygulanır.
    let grudge_before = sim.people[a].personality.grudges;
    sim.reconcile_pair(a, b, None, true, false);
    assert!(!sim.people[a].law.is_estranged(bid));
    assert!(!sim.people[b].law.is_estranged(aid));
    assert!(sim.people[a].attitude(bid) > trust_before);
    assert!(sim.people[a].personality.grudges <= grudge_before);
    assert_eq!(sim.town_stats().reconciliations, 1);
}

#[test]
fn protesto_otuz_yuzde_asinca_erken_secim_tetikler() {
    let mut sim = Sim::new(41);
    sim.open_day(); // İlk seçim yapılsın.
    let elections_before = sim.town_stats().elections;
    assert_eq!(elections_before, 1);

    // Yetişkinlerin >%30'u meydanda protestoya katılsın.
    sim.laws.protest_active_until = sim.day + 5;
    sim.laws.protest_reason = "karşılanmayan dilekçeler".to_owned();
    let adults: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 18.0)
        .map(|(i, _)| i)
        .collect();
    let needed = adults.len() * 40 / 100 + 2;
    for &i in adults.iter().take(needed) {
        sim.people[i].law.protesting_until = sim.day + 5;
        sim.people[i].tile = sim.market;
        sim.people[i].activity = Activity::Protesting;
    }
    sim.resolve_protest_gathering();
    let t = sim.town_stats();
    assert_eq!(t.protests, 1);
    assert_eq!(t.snap_elections, 1);
    assert_eq!(t.elections, elections_before + 1);
    assert!(sim
        .chronicle_tail(3)
        .iter()
        .any(|l| l.contains("Olağanüstü seçimde")));
}

#[test]
fn ciraklik_beceri_aktarimi_ve_usta_olumu_bilgi_kaybi() {
    let mut sim = Sim::new(43);
    let master = sim.people.iter().position(|p| p.age() >= 28.0).unwrap();
    let apprentice = sim
        .people
        .iter()
        .position(|p| (14.0..23.0).contains(&p.age()) && p.id != sim.people[master].id)
        .unwrap_or_else(|| {
            let p = sim.person(0, Sex::Male, 17, 0);
            sim.people.push(p);
            sim.recount();
            sim.people.len() - 1
        });
    let (mid, aid) = (sim.people[master].id, sim.people[apprentice].id);
    sim.people[master].skills[Job::Smith as usize] = 0.90;
    sim.people[apprentice].skills[Job::Smith as usize] = 0.15;
    sim.people[apprentice].job = Job::Smith;
    sim.people[apprentice].law.master = Some((mid, Job::Smith));
    sim.people[master].law.apprentices.push((aid, Job::Smith));

    let before_skill = sim.people[apprentice].skills[Job::Smith as usize];
    for _ in 0..10 {
        sim.apply_apprentice_learning();
    }
    assert!(sim.people[apprentice].skills[Job::Smith as usize] > before_skill + 0.05);
    assert!(sim.person_detail(aid).unwrap().master.is_some());
    assert_eq!(sim.person_detail(mid).unwrap().apprentices.len(), 1);

    // Çıraksız usta ölümü -> bilgi kaybı ve verim düşüşü.
    let mul_before = sim.laws.craft_multiplier(Job::Quarry);
    sim.handle_master_deaths(&[(
        9999,
        "Hasan Çelik".to_owned(),
        Job::Quarry,
        0.95,
        "yaşlılıktan".to_owned(),
        Vec::new(),
    )]);
    assert!(sim.laws.craft_multiplier(Job::Quarry) < mul_before);
    assert_eq!(sim.town_stats().knowledge_losses, 1);
    assert!(sim
        .chronicle_tail(1)
        .first()
        .is_some_and(|l| l.contains("çırak yetiştirmeden")));
}

#[test]
fn icat_kalici_verim_artisi_ve_kiskanclik_durumu() {
    let mut sim = Sim::new(47);
    // Kıskançlık: hırs yüksek + cömertlik/statü düşük + varlıklı komşu.
    let i = sim.people.iter().position(|p| p.age() >= 20.0).unwrap();
    let rich = sim
        .people
        .iter()
        .position(|p| p.age() >= 20.0 && p.home != sim.people[i].home)
        .unwrap();
    sim.people[i].personality.ambition = 0.92;
    sim.people[i].personality.generosity = 0.12;
    sim.people[i].personality.agreeableness = 0.15;
    sim.people[i].needs.status = 0.20;
    sim.people[rich].coins += 40_000;
    sim.people[rich].needs.status = 0.92;
    for _ in 0..25 {
        sim.step_jealousy();
        if sim.town_stats().jealousy_events > 0 {
            break;
        }
    }
    assert!(sim.town_stats().jealousy_events > 0);

    // İcat: merak + yüksek beceri -> kalıcı craft_multiplier artışı + PersonDetail.inventions.
    let inv = sim.people.iter().position(|p| p.age() >= 24.0).unwrap();
    sim.people[inv].job = Job::Smith;
    sim.people[inv].skills[Job::Smith as usize] = 0.96;
    sim.people[inv].personality.curiosity = 0.95;
    sim.people[inv].personality.diligence = 0.95;
    sim.people[inv].needs.hunger = 0.05;
    sim.people[inv].needs.fun = 0.80;
    let mul_before = sim.laws.craft_multiplier(Job::Smith);
    for _ in 0..800 {
        sim.step_inventions();
        if sim.town_stats().inventions > 0 {
            break;
        }
    }
    assert!(sim.town_stats().inventions > 0);
    assert!(sim.laws.craft_multiplier(Job::Smith) > mul_before);
    let detail = sim.person_detail(sim.people[inv].id).unwrap();
    assert!(!detail.inventions.is_empty());
}

#[test]
fn senlik_bagis_kavga_para_korunumu_ve_kronik_kimliksiz() {
    let mut sim = Sim::new(53);
    let money0 = sim.stats().money_cents;
    sim.open_day();
    sim.consider_organic_festival(true);
    assert_eq!(sim.stats().money_cents, money0);
    if let Some(fday) = sim.laws.festival_day {
        sim.day = fday;
        sim.resolve_festival();
        assert_eq!(sim.stats().money_cents, money0);
        assert_eq!(sim.town_stats().festivals, 1);
    }

    // 10 yıl koş: para korunumu tam, kronikte ham [#id] yok.
    sim.run_days(10 * DAYS_PER_YEAR);
    assert_eq!(sim.stats().money_cents, money0);
    for entry in sim.chronicle_entries_tail(256) {
        assert!(!entry.text.contains("[#"), "kronikte ham id: {}", entry.text);
    }
}

#[test]
fn gun3_ogle_yayilim() {
    use std::collections::BTreeMap;
    // Gün 3 öğlen: dışarıdaki kişilerin en az %90'ı farklı karolarda; hiçbir dış karoda >2 kişi yok.
    let mut sim = Sim::new(1);
    sim.run_days(3);
    for _ in 0..800 {
        sim.step();
    }
    assert_eq!((sim.day, sim.minute), (3, 800));
    let mut counts: BTreeMap<Tile, usize> = BTreeMap::new();
    let mut outdoor = 0usize;
    for p in &sim.people {
        if p.indoors {
            continue;
        }
        assert!(sim.map.walkable(p.tile), "yürünemez karoda: {}", p.tile);
        outdoor += 1;
        *counts.entry(p.tile).or_default() += 1;
    }
    assert!(outdoor >= 12, "dışarıda yeterli kişi yok: {outdoor}");
    let unique = counts.len();
    assert!(
        unique as f32 / outdoor as f32 >= 0.90,
        "yayılım yetersiz: {unique}/{outdoor} farklı karo"
    );
    assert!(
        counts.values().all(|&c| c <= 2),
        "ikiden fazla kişi yığılmış dış karo var: {counts:?}"
    );
}

#[test]
fn santiye_ev_asamalari_ve_para_korunumu() {
    let mut sim = Sim::new(19);
    let money0 = sim.stats().money_cents;
    // Tüm boş evleri doldur ve 0. haneyi kalabalık + varlıklı yap.
    for h in 16..sim.homes.len() {
        let p = sim.person(h, Sex::Male, 28, h % SURNAMES.len());
        sim.people.push(p);
    }
    for k in 0..4 {
        let p = sim.person(0, if k % 2 == 0 { Sex::Female } else { Sex::Male }, 24, 0);
        sim.people.push(p);
    }
    sim.recount();
    let extra = 20_000u64;
    let take = sim.treasury.min(extra);
    sim.treasury -= take;
    sim.homes[0].coins += take;
    sim.homes[0].stock[Good::Wood] += 30.0;
    sim.homes[0].stock[Good::Stone] += 25.0;
    assert_eq!(sim.stats().money_cents, money0);

    let homes_before = sim.home_count();
    let buildings_before = sim.map.buildings.len();
    sim.step_private_construction_demand();
    assert_eq!(sim.constructions().len(), 1, "kalabalık hane yeni ev şantiyesi açmalı");
    assert_eq!(sim.stats().money_cents, money0, "emanet bütçe para korunumunu bozmamalı");
    assert_eq!(sim.map.buildings.len(), buildings_before + 1);
    assert_eq!(sim.map.buildings[buildings_before].construction, 0);

    let mut saw_mid_stage = false;
    let mut saw_building_activity = false;
    for _ in 0..35 {
        sim.run_days(1);
        assert_eq!(sim.stats().money_cents, money0);
        let stage = sim.map.buildings[buildings_before].construction;
        if (1..=3).contains(&stage) {
            saw_mid_stage = true;
        }
        if sim.town_stats().builder_work_days > 0 {
            saw_building_activity = true;
        }
        if sim.home_count() > homes_before {
            break;
        }
    }
    assert!(saw_building_activity, "marangoz/duvarcı şantiyede çalışmalı");
    assert!(saw_mid_stage || sim.map.buildings[buildings_before].construction == 4);
    assert_eq!(sim.map.buildings[buildings_before].construction, 4);
    assert_eq!(sim.home_count(), homes_before + 1);
    assert_eq!(sim.stats().money_cents, money0);
}

#[test]
fn secim_katilimi_aday_sayisi_ve_kronik() {
    let mut sim = Sim::new(7);
    sim.open_day();
    let t = sim.town_stats();
    assert!(t.last_election_eligible >= 25);
    let turnout = t.last_election_voters as f32 / t.last_election_eligible as f32;
    assert!(
        (0.45..=0.98).contains(&turnout),
        "gerçekçi katılım bekleniyordu: {:.1}% ({}/{})",
        turnout * 100.0,
        t.last_election_voters,
        t.last_election_eligible
    );
    assert!(
        (2..=5).contains(&t.last_election_candidates),
        "2-5 ciddi aday bekleniyordu: {}",
        t.last_election_candidates
    );
    let share = t.last_election_winner_votes as f32 / t.last_election_voters.max(1) as f32;
    assert!(
        share >= 0.22,
        "aşırı oy bölünmesi olmamalı: {:.1}% ({}/{})",
        share * 100.0,
        t.last_election_winner_votes,
        t.last_election_voters
    );
    let tail = sim.chronicle_tail(5);
    assert!(
        tail.iter().any(|l| l.contains("oydan")),
        "kronikte seçim katılımı olmalı: {tail:?}"
    );
}

#[test]
fn festival_salgin_ve_yas_yasasi() {
    let mut sim = Sim::new(11);
    // Karantina / salgın durumunda festival düzenlenmemeli.
    sim.laws.stats.quarantine = true;
    sim.consider_organic_festival(true);
    assert!(sim.laws.festival_day.is_none());

    // Yaygın yas durumunda festival düzenlenmemeli.
    sim.laws.stats.quarantine = false;
    for p in sim.people.iter_mut().take(5) {
        p.law.mourning_until = sim.day + 10;
    }
    sim.consider_organic_festival(true);
    assert!(sim.laws.festival_day.is_none());

    // Yas ve salgın yoksa, bolluk ve dilekçe/girişimle festival kurulabilir.
    for p in &mut sim.people {
        p.law.mourning_until = 0;
    }
    sim.consider_organic_festival(true);
    assert!(sim.laws.festival_day.is_some());
}

#[test]
fn kamu_yapilari_kancalari_calisir() {
    let mut sim = Sim::new(29);
    // Okul inşa edilince P2 okul kancası devreye girer.
    let mul_before = sim.school_learning_multiplier(&sim.people[0]);
    let (sx, sy) = sim
        .map
        .find_plot(4, 4, BuildingKind::School, Some(sim.market))
        .unwrap();
    let sbid = sim
        .map
        .place_construction_building(BuildingKind::School, sx, sy, 4, 4, None);
    sim.map.buildings[sbid].construction = 4;
    assert!(sim.school_learning_multiplier(&sim.people[0]) > mul_before);

    // Şifahane salgın ölüm riskini düşürür.
    let mut sick_p = sim.person(0, Sex::Male, 40, 0);
    sick_p.law.illness = 5;
    sick_p.needs.health = 0.40;
    assert!(Sim::disease_risk(&sick_p, true) < Sim::disease_risk(&sick_p, false));

    // Bekçi kulübesi + Sur güvenlik ve yol bağlantısını korur.
    let (gx, gy) = sim
        .map
        .find_plot(3, 3, BuildingKind::Guardhouse, Some(sim.market))
        .unwrap();
    let gbid = sim
        .map
        .place_construction_building(BuildingKind::Guardhouse, gx, gy, 3, 3, None);
    sim.map.buildings[gbid].construction = 4;
    assert!(sim.nearest_workplace(sim.market, BuildingKind::Guardhouse).is_some());
}

#[test]
#[ignore = "Eşitsizlik teşhis denetimi (150 yıl x 3 tohum)"]
fn esitsizlik_taban_denetimi() {
    let handles = [1u64, 7, 29].map(|seed| {
        std::thread::spawn(move || {
            let mut sim = Sim::new(seed);
            let mut out = String::new();
            let log_year = |sim: &Sim, yr: u64, buf: &mut String| {
                let a = sim.inequality_audit();
                let s = sim.stats();
                let total = s.money_cents.max(1) as f64;
                buf.push_str(&format!(
                    "S{seed} Y{yr:3} | pop={:3} h={:2} | Gini(kisi={:.3}, yet={:.3}, yet_cep={:.3}, hane={:.3}, hane_kb={:.3}, hane_kasa={:.3}) | top10(k={:.1}%, y={:.1}%, h={:.1}%) top1={:.1}% | mob={:.3}(raw={:.3}, qchg={:.1}%, n={}) | para(kisi={:.1}%, hane={:.1}%, rez={:.1}%, kasa={:.1}%, emanet={:.1}%, dis={:.1}%) | cocuk0={}/{} yet0={}/{} | tarlali={:.0} tarlasiz={:.0} | med={:.1} ort={:.1} maxK={:.0} maxH={:.0}\n",
                    s.population,
                    a.occupied_homes,
                    a.person_gini,
                    a.adult_gini,
                    a.adult_personal_only_gini,
                    a.household_gini,
                    a.household_per_capita_gini,
                    a.homes_only_gini,
                    a.top10_person_share * 100.0,
                    a.top10_adult_share * 100.0,
                    a.top10_household_share * 100.0,
                    a.top1_person_share * 100.0,
                    a.wealth_mobility,
                    a.raw_rank_shift,
                    a.quartile_change_rate * 100.0,
                    a.mobility_samples,
                    a.people_coins_total as f64 / total * 100.0,
                    a.homes_coins_total as f64 / total * 100.0,
                    a.treasury_reserve_cents as f64 / total * 100.0,
                    a.civic_treasury_cents as f64 / total * 100.0,
                    (a.construction_escrow_cents + a.debt_collateral_cents + a.festival_pool_cents + a.temple_pool_cents) as f64 / total * 100.0,
                    a.external_coins_cents as f64 / total * 100.0,
                    a.children_zero_personal,
                    a.children_count,
                    a.adults_zero_personal,
                    a.adults_count,
                    a.field_home_mean_wealth,
                    a.no_field_home_mean_wealth,
                    a.median_person_wealth,
                    a.mean_person_wealth,
                    a.richest_person_cents as f64 / 100.0,
                    a.richest_home_cents as f64 / 100.0,
                ));
            };
            log_year(&sim, 0, &mut out);
            for yr in 1..=150 {
                sim.run_days(DAYS_PER_YEAR);
                if matches!(yr, 25 | 50 | 75 | 100 | 150) {
                    log_year(&sim, yr, &mut out);
                }
            }
            out
        })
    });
    for h in handles {
        print!("{}", h.join().unwrap());
    }
}

#[test]
fn hizmet_kadrolari_kasa_yasasi_ve_etkileri() {
    let mut sim = Sim::new(53);
    let initial_money = sim.stats().money_cents;
    sim.open_day(); // İlk seçim ve meclis oluşsun.

    // Okul, şifahane ve bekçi kulübesi ekle (tamamlanmış).
    for (kind, w, h) in [
        (BuildingKind::School, 4, 4),
        (BuildingKind::Infirmary, 4, 4),
        (BuildingKind::Guardhouse, 3, 3),
    ] {
        let (x, y) = sim.map.find_plot(w, h, kind, Some(sim.market)).unwrap();
        let bid = sim.map.place_construction_building(kind, x, y, w, h, None);
        sim.map.buildings[bid].construction = 4;
    }

    // Tapınak havuzuna bağış ekle (kasadan transfer, para korunumlu).
    let pool_seed = 500u64;
    sim.treasury -= pool_seed;
    sim.laws.services.temple_pool_cents += pool_seed;
    assert_eq!(sim.stats().money_cents, initial_money);

    // Kasa bolken tüm 5 hizmet kadrosu açılmalı.
    sim.review_service_posts();
    let t = sim.town_stats();
    assert!(t.active_teacher.is_some(), "öğretmen açılmalı");
    assert!(t.active_healer.is_some(), "şifacı açılmalı");
    assert!(t.active_imam.is_some(), "imam açılmalı");
    assert!(t.active_guards >= 1, "bekçi açılmalı");
    assert!(t.active_clerk.is_some(), "kâtip açılmalı");

    // Şifacı + şifahane hastalık ölüm riskini yalnızca şifahaneden de belirgin düşürür.
    let mut sick_p = sim.person(0, Sex::Male, 40, 0);
    sick_p.law.illness = 5;
    sick_p.needs.health = 0.40;
    assert!(
        Sim::disease_risk_with_healer(&sick_p, true, true)
            < Sim::disease_risk_with_healer(&sick_p, true, false)
    );

    // Aktif bekçi gece devriyesinde uyanık kalır (`early_sleepers` uyutmaz).
    let guard_id = sim.laws.services.guards[0];
    let gi = sim.index(guard_id).unwrap();
    sim.people[gi].tile = sim.home_door(sim.people[gi].home);
    sim.people[gi].needs.energy = 0.10;
    sim.early_sleepers();
    assert_ne!(sim.people[gi].activity, Activity::Sleeping);

    // Kasa daralınca kamu kadroları (bekçi, öğretmen, kâtip) kapanır ve kroniğe yazılır.
    let drain = sim.treasury + sim.laws.stats.treasury_cents - 500;
    let from_civic = drain.min(sim.laws.stats.treasury_cents);
    sim.laws.stats.treasury_cents -= from_civic;
    sim.treasury -= drain - from_civic;
    sim.homes[0].coins += drain;
    assert_eq!(sim.stats().money_cents, initial_money);

    sim.day = 80;
    sim.review_service_posts();
    let t2 = sim.town_stats();
    assert_eq!(t2.active_guards, 0, "kasa daralınca bekçi kapanmalı");
    assert!(t2.active_teacher.is_none(), "kasa daralınca öğretmen kapanmalı");
    assert!(t2.active_clerk.is_none(), "kasa daralınca kâtip kapanmalı");
    assert!(
        sim.chronicle_tail(10)
            .iter()
            .any(|l| l.contains("Kasa daralınca bekçi kadrosu kapandı")),
        "bekçi kapanışı kronikte olmalı"
    );
    assert_eq!(sim.stats().money_cents, initial_money);
}

#[test]
fn uretim_zinciri_hayvan_surusu_ve_deadlock_yok() {
    let mut sim = Sim::new(59);
    let initial_money = sim.stats().money_cents;
    // Kasap eşiği (nüfus >= 95) için ek yetişkin eklemeden önce normal akışı 3 yıl koştur.
    for _ in 0..3 * DAYS_PER_YEAR {
        sim.run_days(1);
    }
    let s = sim.stats();
    let t = sim.town_stats();
    assert_eq!(s.money_cents, initial_money, "üretim zinciri para korunumu");
    assert!(t.livestock > 6.0, "hayvan sürüsü yaşamalı: {}", t.livestock);
    assert!(s.ext_output[0] > 0.0, "süt üretimi olmalı");
    assert!(s.ext_output[1] > 0.0, "yün üretimi olmalı");
    assert!(s.ext_output[2] > 0.0, "et üretimi olmalı");
    assert!(s.ext_output[3] > 0.0, "giysi üretimi olmalı");
    assert!(s.ext_output[4] > 0.0, "çömlek üretimi olmalı");
    assert!(t.prof_work_days[crate::person::Profession::Shepherd as usize] > 0);
    assert!(t.prof_work_days[crate::person::Profession::Weaver as usize] > 0);
    assert!(t.prof_work_days[crate::person::Profession::Potter as usize] > 0);

    // Nüfus eşiği (>= 95) ve et arzıyla kasap uzmanlığı devreye girer.
    let home_count = sim.homes.len();
    while sim.people.len() < 105 {
        let h = sim.people.len() % home_count;
        let p = sim.person(h, Sex::Male, 28, sim.people.len() % SURNAMES.len());
        sim.people.push(p);
    }
    sim.recount();
    for h in &mut sim.homes {
        if h.members > 0 {
            h.stock[Good::Meat] += 4.0;
            h.stock[Good::Wood] += 3.0;
        }
    }
    // Kasaplık kâr sinyaliyle seçilir: pastırma kıtlığı (pahalı pastırma) kurulur.
    let cm = Good::CuredMeat as usize;
    sim.economy.price[cm] *= 4.0;
    sim.economy.expect[cm] = sim.economy.price[cm];
    // Et arzı sürsün (kesim mevsimi): eklenen et birkaç günde yenip bitmesin.
    for _ in 0..60 {
        for h in &mut sim.homes {
            if h.members > 0 && h.stock[Good::Meat] < 6.0 {
                h.stock[Good::Meat] = 6.0;
            }
        }
        sim.run_days(1);
    }
    assert_eq!(sim.stats().money_cents, initial_money);
    assert!(
        sim.stats().ext_output[5] > 0.0,
        "eşik üstünde kurutulmuş et üretimi olmalı"
    );
    assert!(sim.town_stats().prof_work_days[crate::person::Profession::Butcher as usize] > 0);
}

#[test]
fn kervan_dis_ticaret_para_korunumu_ve_dis_temas() {
    let mut sim = Sim::new(61);
    let initial_money = sim.stats().money_cents;
    let initial_ext = sim.external_coins;
    let initial_contact = sim.outside_contact;

    // Kıtlık (tuz, alet) ve fazla (yün, çömlek) oluştur.
    for h in &mut sim.homes {
        if h.members > 0 {
            h.stock[Good::Salt] = 0.0;
            h.stock[Good::Tool] = 0.0;
            h.stock[Good::Wool] = 10.0;
            h.stock[Good::Pottery] = 10.0;
        }
    }
    sim.day = 30;
    let imp_goods = [
        Good::Salt,
        Good::Tool,
        Good::Grain,
        Good::Cloth,
        Good::Pottery,
        Good::Wood,
        Good::Stone,
    ];
    let exp_goods = [
        Good::Wool,
        Good::Cloth,
        Good::Pottery,
        Good::CuredMeat,
        Good::Grain,
        Good::Wood,
        Good::Stone,
        Good::Tool,
    ];
    let shortages = [25.0, 20.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    let surpluses = [60.0, 0.0, 40.0, 0.0, 0.0, 0.0, 0.0, 0.0];
    // Kervan dış fiyatla iş yapar: kasabada tuz/alet pahalı, yün/çömlek ucuz olmalı.
    for g in [Good::Salt, Good::Tool] {
        sim.economy.price[g as usize] = crate::economy::BASE[g as usize] * 3.0;
    }
    for g in [Good::Wool, Good::Pottery] {
        sim.economy.price[g as usize] = crate::economy::BASE[g as usize] * 0.3;
    }

    let (imp, exp) = sim.execute_caravan_visit(false, false, &imp_goods, &shortages, &exp_goods, &surpluses);
    assert!(imp > 0, "kıt mal ithalatı olmalı");
    assert!(exp > 0, "fazla mal ihracatı olmalı");
    assert_eq!(
        sim.stats().money_cents,
        initial_money,
        "iç + external_coins bit-bit korunmalı"
    );
    assert_eq!(
        sim.external_coins as i64 - initial_ext as i64,
        imp as i64 - exp as i64,
        "dış kasa farkı ithalat - ihracat olmalı"
    );
    assert!(
        sim.outside_contact > initial_contact + 1.5,
        "kervan dış temas yükünü (outside_contact) artırmalı"
    );
    let t = sim.town_stats();
    assert_eq!(t.caravan_visits, 1);
    assert_eq!(t.trade_imports_cents, imp);
    assert_eq!(t.trade_exports_cents, exp);
    assert_eq!(t.trade_balance_cents, exp as i64 - imp as i64);
    let tail = sim.chronicle_tail(5);
    assert!(
        tail.iter()
            .any(|l| l.contains("Kervan") && l.contains("getirdi") && l.contains("götürdü")),
        "kervan kroniği bekleniyordu: {tail:?}"
    );
}

#[test]
fn esitsizlik_metrikleri_ve_para_hesap_tutarliligi() {
    let mut sim = Sim::new(67);
    sim.run_days(2 * DAYS_PER_YEAR);
    let s = sim.stats();
    let t = sim.town_stats();
    let a = sim.inequality_audit();
    let bucket_sum = a.people_coins_total
        + a.homes_coins_total
        + a.treasury_reserve_cents
        + a.civic_treasury_cents
        + a.festival_pool_cents
        + a.temple_pool_cents
        + a.debt_collateral_cents
        + a.construction_escrow_cents
        + a.property_escrow_cents
        + a.power_escrow_cents
        + a.external_coins_cents;
    assert_eq!(bucket_sum, s.money_cents, "tüm para hesapları tam toplanmalı");
    assert!((0.0..=1.0).contains(&a.person_gini));
    assert!((0.0..=1.0).contains(&a.household_gini));
    assert!((0.0..=1.0).contains(&a.adult_gini));
    assert!((0.0..=1.0).contains(&a.top10_person_share));
    assert!((0.0..=1.0).contains(&t.wealth_mobility));
    assert!((t.household_gini - a.household_gini).abs() < 1e-9);
}

#[test]
fn hayvan_surusu_sabit_esige_takilmaz_ve_mevsimle_dalgalanir() {
    use crate::sim::laws::livestock::Species;
    // 1. Tek tek hayvanlar: türler yaşar, sürü mevsimle dalgalanır, tohumlar ayrışır.
    let mut finals = Vec::new();
    for seed in [1u64, 7] {
        let mut sim = Sim::new(seed);
        let money = sim.total_money_cents();
        let (mut min_h, mut max_h) = (usize::MAX, 0usize);
        let (mut spring_sum, mut winter_sum) = (0usize, 0usize);
        // Kasabada doğup iğdiş edilen genç öküz (kurucu öküzler en az 2,2 yaşında başlar).
        let mut saw_young_steer = false;
        for _year in 0..8 {
            for d in 0..DAYS_PER_YEAR {
                sim.run_days(1);
                saw_young_steer |= sim
                    .livestock
                    .animals
                    .iter()
                    .any(|a| a.species == Species::Cattle && a.castrated && a.age_years(sim.day) < 2.2);
                let c = sim.livestock_counts();
                let small = c[0] + c[1];
                min_h = min_h.min(small);
                max_h = max_h.max(small);
                if d == DAYS_PER_SEASON - 1 {
                    spring_sum += small;
                } else if d == DAYS_PER_YEAR - 1 {
                    winter_sum += small;
                }
            }
        }
        let c = sim.livestock_counts();
        assert!(c.iter().all(|&n| n > 0), "tohum {seed}: dört tür de yaşamalı: {c:?}");
        assert!(max_h > min_h + 20, "tohum {seed}: sürü dalgalanmalı ({min_h}..{max_h})");
        assert!(spring_sum > winter_sum, "tohum {seed}: kuzulama sonrası bahar sürüsü kış sonundan büyük olmalı");
        let st = sim.livestock_stats();
        assert!(st.births > 100 && st.milk > 100.0 && st.wool > 50.0 && st.eggs > 20.0);
        assert_eq!(sim.total_money_cents(), money, "tohum {seed}: hayvan ticaretinde para korunmalı");
        // Her hayvanın sahibi yaşayan bir hane, kasaba (0) ya da satıştaki göçmüş hanedir.
        let live = sim.live_houses();
        assert!(sim.livestock.animals.iter().all(|a| a.owner == 0 || live.contains_key(&a.owner) || a.for_sale));
        assert!(saw_young_steer, "tohum {seed}: erkek danalar çift öküzü için iğdiş edilmeli");
        finals.push(c);
    }
    assert_ne!(finals[0], finals[1], "farklı tohumlar aynı sürüye kilitlenmemeli");

    // 2. Ağıl (PasturePen) tamamlandığında meranın taşıma gücü büyür.
    let mut switches = LawSwitches::default();
    switches.politics = false;
    let without_pen = Sim::new_with_switches(11, switches);
    let mut with_pen = Sim::new_with_switches(11, switches);
    let (px, py) = with_pen
        .map
        .find_plot(4, 3, BuildingKind::PasturePen, Some(with_pen.market))
        .unwrap();
    let bid = with_pen
        .map
        .place_construction_building(BuildingKind::PasturePen, px, py, 4, 3, None);
    with_pen.map.buildings[bid].construction = 4;
    assert!(with_pen.pasture_capacity_au() > without_pen.pasture_capacity_au() + 9.0);
}

/// Hayvancılık yasaları: yem yoksa hayvan zayıflar; öküz çifti çift gücü verir;
/// haciz ve hırsızlık hayvanı el değiştirir; para korunur.
#[test]
fn hayvan_yem_cift_haciz_hirsizlik() {
    use crate::sim::laws::livestock::Species;
    let mut sim = Sim::new(5);
    sim.run_days(3);
    let money = sim.total_money_cents();
    let live = sim.live_houses();
    // Çift gücü: eğitimli iki öküzü olan hane 1,0 alır.
    let mut oxen: BTreeMap<u32, u32> = BTreeMap::new();
    for a in &sim.livestock.animals {
        if a.species == Species::Cattle && a.castrated && a.trained >= 0.4 && a.age_years_pub(sim.day) >= 2.0 {
            *oxen.entry(a.owner).or_default() += 1;
        }
    }
    if let Some((&h, _)) = oxen.iter().find(|(_, &n)| n >= 2) {
        assert!((sim.homes[live[&h]].draft - 1.0).abs() < 1e-6);
    }
    // Haciz: borçlunun hayvanı alacaklıya geçer.
    let (&debtor_hid, &dh) = live
        .iter()
        .find(|(h, _)| sim.livestock.animals.iter().any(|a| a.owner == **h && a.species != Species::Chicken))
        .unwrap();
    let (&cred_hid, &ch) = live.iter().find(|(h, _)| **h != debtor_hid).unwrap();
    let before = sim.livestock.animals.iter().filter(|a| a.owner == cred_hid).count();
    let (got, what) = sim.seize_animals_for_debt(dh, ch, 2_000);
    assert!(got > 0 && !what.is_empty());
    assert!(sim.livestock.animals.iter().filter(|a| a.owner == cred_hid).count() > before);
    // Hırsızlık: çalınan hayvan kesilir, et hırsızın ambarına girer.
    let meat0 = sim.homes[ch].stock[Good::Meat];
    let n0 = sim.livestock.animals.len();
    if sim.steal_animal(dh, ch).is_some() {
        assert_eq!(sim.livestock.animals.len(), n0 - 1);
        assert!(sim.homes[ch].stock[Good::Meat] > meat0);
    }
    // Yemsiz kış: ambarlar boşken ahırdaki hayvanlar zayıflar.
    for h in &mut sim.homes {
        h.stock[Good::Hay] = 0.0;
    }
    sim.season = 3;
    let cond0: f32 = sim.livestock.animals.iter().filter(|a| a.species != Species::Chicken).map(|a| a.cond).sum();
    sim.step_livestock_daily();
    let cond1: f32 = sim.livestock.animals.iter().filter(|a| a.species != Species::Chicken).map(|a| a.cond).sum();
    assert!(cond1 < cond0, "yemsiz kışta kondisyon düşmeli");
    assert_eq!(sim.total_money_cents(), money);
}

#[test]
fn law_switches_her_anahtar_belirlenimci_ve_para_korunumlu() {
    use crate::{LawSwitches, MasterSelectionRule};

    let mut cases: Vec<(&str, LawSwitches)> = Vec::new();
    cases.push(("varsayilan", LawSwitches::default()));
    macro_rules! push_off {
        ($field:ident) => {{
            let mut sw = LawSwitches::default();
            sw.$field = false;
            cases.push((stringify!($field), sw));
        }};
    }
    push_off!(cheating);
    push_off!(theft);
    push_off!(loans);
    push_off!(gifts);
    push_off!(gossip);
    push_off!(estrangement);
    push_off!(fights);
    push_off!(jealousy);
    push_off!(courtship);
    push_off!(politics);
    push_off!(disease);
    push_off!(personality_drift);
    push_off!(shame_guilt);
    push_off!(knowledge);
    push_off!(caravan);
    push_off!(festivals);
    push_off!(family_residence);
    push_off!(causal_trace);
    push_off!(property_privatization);
    push_off!(property_favoritism);
    push_off!(property_clerk_audit);
    push_off!(property_mortgage);
    push_off!(property_eviction);
    push_off!(property_shacks);
    for rule in [MasterSelectionRule::KinLocal, MasterSelectionRule::Random] {
        let mut sw = LawSwitches::default();
        sw.master_selection = rule;
        cases.push(("master_rule", sw));
    }
    {
        let mut sw = LawSwitches::default();
        sw.inheritance_norm = crate::InheritanceNorm::SingleHeir;
        cases.push(("inheritance_single_heir", sw));
    }

    for (label, sw) in cases {
        let mut a = Sim::new(42);
        let mut b = Sim::new(42);
        a.set_law_switches(sw);
        b.set_law_switches(sw);
        let money0 = a.stats().money_cents;
        a.run_days(18);
        b.run_days(18);
        let sa = a.stats();
        let sb = b.stats();
        assert_eq!(sa.money_cents, money0, "para korunumu bozuldu ({label})");
        assert_eq!(sa.money_cents, sb.money_cents, "belirlenimcilik para ({label})");
        assert_eq!(sa.population, sb.population, "belirlenimcilik nüfus ({label})");
        assert_eq!(sa.trades, sb.trades, "belirlenimcilik ticaret ({label})");
        assert_eq!(
            a.chronicle.count(),
            b.chronicle.count(),
            "belirlenimcilik kronik ({label})"
        );
    }
}

#[test]
fn o1_olumlu_soklar_utanc_ve_sucluluk() {
    use crate::sim::personality::ShockKind;

    let mut sim = Sim::new(7);
    let idx = sim
        .people
        .iter()
        .position(|p| p.age() >= 20.0 && p.personality.honesty < 0.70)
        .unwrap();
    sim.people[idx].genome.honesty = 0.50;
    sim.people[idx].personality.honesty = 0.50;

    for kind in [
        ShockKind::FairTreatment,
        ShockKind::Forgiven,
        ShockKind::JusticeWitnessed,
        ShockKind::PostTraumaticGrowth,
    ] {
        let before = sim.people[idx].personality.honesty;
        sim.apply_personality_shock(idx, kind);
        let after = sim.people[idx].personality.honesty;
        assert!(
            after > before,
            "{kind:?} şoku dürüstlüğü artırmalı ({before:.4} -> {after:.4})"
        );
    }

    // Utanç şoku riski düşürüp dürüstlüğü artırmalı.
    let risk_before = sim.people[idx].personality.risk;
    let hon_before = sim.people[idx].personality.honesty;
    sim.apply_personality_shock(idx, ShockKind::PublicShame);
    assert!(sim.people[idx].personality.risk < risk_before);
    assert!(sim.people[idx].personality.honesty > hon_before);

    // Suçluluk: yakalanmasa bile dürüst satıcıda suçluluk birikir ve gün içinde yavaşça sönümlenir.
    sim.people[idx].law.guilt = 0.30;
    sim.people[idx].law.shame = 0.25;
    sim.run_days(2);
    if let Some(cur) = sim.people.iter().find(|p| p.id == sim.people[idx].id) {
        assert!(cur.law.guilt < 0.30 && cur.law.guilt > 0.15);
        assert!(cur.law.shame < 0.25 && cur.law.shame > 0.10);
    }
}

#[test]
fn o2_sifaci_etkisi_sinirli_ve_emek_kitligi_ucreti_artirir() {
    let mut sim = Sim::new(11);
    let idx = sim.people.iter().position(|p| p.age() >= 25.0).unwrap();
    sim.people[idx].law.illness = 5;
    sim.people[idx].needs.health = 0.55;
    sim.people[idx].needs.hunger = 0.25;

    let without_healer = Sim::disease_risk_detailed(&sim.people[idx], true, false, 0.0, 1.35, 3);
    for skill in [0.0f32, 0.5, 1.0] {
        let with_healer = Sim::disease_risk_detailed(&sim.people[idx], true, true, skill, 1.35, 3);
        let ratio = with_healer / without_healer;
        assert!(
            (0.80..=0.905).contains(&ratio),
            "O2: şifacı ölüm riskini en çok %10–20 azaltmalı (beceri={skill}, oran={ratio:.3})"
        );
    }

    // Salgın sonrası emek kıtlığı ücret çarpanını yükseltmeli (Kara Veba / Alfani 2021).
    let mut econ = Economy::default();
    for _ in 0..80 {
        econ.update_labor_scarcity(80.0);
    }
    let baseline_mul = econ.wage_multiplier;
    econ.update_labor_scarcity(56.0);
    assert!(
        econ.wage_multiplier > baseline_mul * 1.25,
        "emek %30 daralınca ücret çarpanı belirgin artmalı ({baseline_mul:.2} -> {:.2})",
        econ.wage_multiplier
    );
}

#[test]
fn o3_o7_yil_boyu_tarim_ve_kervan_dis_ticaret_dengesi() {
    let mut sim = Sim::new(17);
    let fi = sim
        .people
        .iter()
        .position(|p| p.age() >= 20.0 && sim.homes[p.home].field_id.is_some())
        .unwrap();
    let home = sim.people[fi].home;
    sim.people[fi].job = Job::Farm;
    sim.homes[home].crop = 0.6;
    sim.homes[home].stock[Good::Wood] = 4.0;
    for season in 0..4u32 {
        let (paid, amt) = sim.economy.work(
            &mut sim.people[fi],
            &mut sim.homes[home],
            season,
            Weather::Clear,
            None,
            1.0,
        );
        assert!(
            paid > 0.0 && amt > 0.0,
            "O3: mevsim {season} tarım çalışması pozitif çıktı üretmeli"
        );
    }

    // O7: Dış akçe 2x düzeyindeyken kervan hizmet + ihracat geliri dış akçeyi dengeye çekmeli ve para korunmalı.
    let mut sim2 = Sim::new(19);
    let money0 = sim2.stats().money_cents;
    // Dış akçeyi yükseltmek için hazineden dışarıya net-sıfır kurgusal aktarım yap.
    let shift = sim2.treasury.min(180_000);
    sim2.treasury -= shift;
    sim2.external_coins += shift;
    let ext_before = sim2.external_coins;
    for h in &mut sim2.homes {
        if h.members > 0 {
            h.stock[Good::Wool] += 8.0;
            h.stock[Good::Grain] += 25.0;
        }
    }
    let imp_goods = [
        Good::Salt,
        Good::Tool,
        Good::Grain,
        Good::Cloth,
        Good::Pottery,
        Good::Wood,
        Good::Stone,
    ];
    let exp_goods = [
        Good::Wool,
        Good::Cloth,
        Good::Pottery,
        Good::CuredMeat,
        Good::Grain,
        Good::Wood,
        Good::Stone,
        Good::Tool,
    ];
    let (imp, exp) = sim2.execute_caravan_visit(
        false,
        true,
        &imp_goods,
        &[4.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0],
        &exp_goods,
        &[30.0, 0.0, 0.0, 0.0, 40.0, 0.0, 0.0, 0.0],
    );
    assert_eq!(sim2.stats().money_cents, money0);
    assert_eq!(
        sim2.external_coins as i128 - ext_before as i128,
        imp as i128 - exp as i128
    );
    assert!(
        exp > imp && sim2.external_coins < ext_before,
        "yüksek dış akçede ihracat + hizmet geliri dış akçeyi aşağı çekmeli (imp={imp}, exp={exp})"
    );
}

#[test]
fn o4_yeni_evliler_ebeveyn_evine_en_yakin_bos_eve_yerlesir() {
    let mut sim = Sim::new(23);
    // Tüm mevcut evleri boşalt, yalnız 1 anne-baba evi (h=0) ve 2 boş aday ev bırak.
    assert!(sim.homes.len() >= 4);
    let anchor = 0usize;
    let anchor_door = sim.home_door(anchor);
    let mut empty_candidates: Vec<(usize, u16)> = (2..sim.homes.len())
        .map(|h| (h, sim.distance(sim.home_door(h), anchor_door)))
        .collect();
    empty_candidates.sort_by_key(|&(_, d)| d);
    let nearest_empty = empty_candidates.first().unwrap().0;
    let farthest_empty = empty_candidates.last().unwrap().0;
    assert!(sim.distance(sim.home_door(nearest_empty), anchor_door)
        < sim.distance(sim.home_door(farthest_empty), anchor_door));

    // Aday evleri boşalt; gelin ve damadı evlendirilecek hâle getir (yüksek birikimle müstakil ev seçsinler).
    let keep_homes = [anchor, 1usize];
    for p in &mut sim.people {
        if !keep_homes.contains(&p.home) {
            p.home = 1;
            p.household = 1;
        }
        p.spouse = None;
    }
    sim.recount();
    let fi = sim
        .people
        .iter()
        .position(|p| p.sex == Sex::Female && p.age() >= 22.0)
        .unwrap();
    let mi = sim
        .people
        .iter()
        .position(|p| p.sex == Sex::Male && p.age() >= 22.0 && p.id != sim.people[fi].id)
        .unwrap();
    sim.people[fi].home = anchor;
    sim.people[fi].household = anchor as u32;
    sim.people[fi].parents = None;
    sim.people[mi].home = 1;
    sim.people[mi].household = 1;
    sim.people[mi].parents = None;
    sim.homes[anchor].residence_norm = -0.8;
    sim.homes[1].residence_norm = -0.8;
    sim.people[fi].coins += 4_000;
    sim.people[mi].coins += 4_000;
    sim.treasury = sim.treasury.saturating_sub(8_000);
    sim.people[fi].needs.health = 0.95;
    sim.people[mi].needs.health = 0.95;
    sim.people[fi].needs.hunger = 0.05;
    sim.people[mi].needs.hunger = 0.05;
    let fid = sim.people[fi].id;
    let mid = sim.people[mi].id;
    sim.people[fi].trust.insert(mid, 1.0);
    sim.people[mi].trust.insert(fid, 1.0);
    sim.recount();
    sim.marriages();

    let bride_home = sim.people.iter().find(|p| p.id == fid).unwrap().home;
    let groom_home = sim.people.iter().find(|p| p.id == mid).unwrap().home;
    assert_eq!(bride_home, groom_home);
    assert_eq!(
        bride_home, nearest_empty,
        "O4: yeni evliler ebeveyn evine en yakın boş eve ({nearest_empty}) yerleşmeli (seçilen={bride_home})"
    );
}

#[test]
fn o5_o6_birey_temelli_bilgi_unutma_arsiv_ve_yeniden_kesif() {
    let mut sim = Sim::new(31);
    let bit = (Job::Smith as u32) * 3; // Demirci 1. teknik
    let mask = 1u64 << bit;
    let s1 = sim.people.iter().position(|p| p.age() >= 22.0).unwrap();
    let s2 = sim
        .people
        .iter()
        .enumerate()
        .position(|(i, p)| i != s1 && p.age() >= 22.0)
        .unwrap();

    sim.people[s1].law.known_techniques |= mask;
    sim.recompute_active_techniques();
    assert_eq!(sim.active_techniques_mask() & mask, mask);
    assert!(
        sim.personal_craft_multiplier(&sim.people[s1], Job::Smith)
            > sim.personal_craft_multiplier(&sim.people[s2], Job::Smith),
        "O6: tekniği yalnızca bilen kişi verim artışı almalı"
    );

    // Arşiv yokken bilen son kişi ölünce teknik GERÇEKTEN unutulur.
    let money0 = sim.stats().money_cents;
    sim.kill_person_clean(s1, "deneysel ölüm");
    assert_eq!(sim.stats().money_cents, money0);
    assert_eq!(sim.active_techniques_mask() & mask, 0);
    assert_eq!(sim.techniques_forgotten(), 1);
    assert!(sim.laws.craft_knowledge_loss[Job::Smith as usize] < 0.0);
    assert!(
        sim.chronicle
            .entries_tail(256)
            .iter()
            .any(|e| e.text.contains("unutuldu") && e.reason.is_some()),
        "O6: unutulan teknik kronikte nedeni ile yer almalı"
    );

    // Arşivde kayıtlı teknikte son taşıyıcı ölse bile unutma sayacı artmamalı.
    let bit2 = (Job::Bake as u32) * 3;
    let mask2 = 1u64 << bit2;
    let b1 = sim.people.iter().position(|p| p.age() >= 22.0).unwrap();
    sim.people[b1].law.known_techniques |= mask2;
    sim.laws.archived_techniques |= mask2;
    sim.recompute_active_techniques();
    sim.kill_person_clean(b1, "deneysel ölüm");
    assert_eq!(
        sim.techniques_forgotten(),
        1,
        "O6: arşiv kaydı olan teknik unutulmamalı"
    );
}

#[test]
fn o8_o9_o10_o11_demografi_okul_goc_ve_nedensellik_izi() {
    let mut sim = Sim::new(5);
    let money0 = sim.stats().money_cents;
    sim.run_days(15 * DAYS_PER_YEAR);
    let s = sim.stats();
    assert_eq!(s.money_cents, money0, "15 yılda tam para korunumu");

    let dem = sim.demographic_metrics();
    assert!(dem.life_expectancy_e0.is_some_and(|e| (15.0..=65.0).contains(&e)));
    assert!(dem.infant_mortality_q0.is_some_and(|q| q > 20.0));
    assert!(dem.house_area_gini.is_some_and(|g| (0.15..=0.80).contains(&g)));
    assert!(dem.crude_death_rate_per_1000.is_some_and(|c| c > 5.0));

    // Nedensellik izi: en az bir kişinin kartında karar izi ve payları toplamı 100 olmalı.
    let mut checked = 0usize;
    for p in sim.people() {
        if let Some(detail) = sim.person_detail(p.id) {
            for tr in &detail.decision_traces {
                if !tr.factors.is_empty() {
                    let sum: u16 = tr.factors.iter().map(|f| u16::from(f.share_pct)).sum();
                    assert_eq!(sum, 100, "etken payları toplamı tam 100 olmalı: {tr:?}");
                    assert!(tr.factors.len() <= 4);
                    checked += 1;
                }
            }
            assert_eq!(detail.recent_decisions.len(), detail.decision_traces.len());
        }
    }
    assert!(checked >= 5, "en az 5 nedensellik izi üretilmeli (bulunan={checked})");
    assert!(
        sim.chronicle
            .entries_tail(256)
            .iter()
            .any(|e| e.reason.is_some()),
        "kronikte en az bir kısa neden eki olmalı"
    );
}

#[test]
fn m1_sicil_miri_baslangic_ve_ikamet_ayrimi() {
    use crate::{property::Residence, BuildingKind, OwnerRef, PlotKind};

    // Enum diskriminant geriye dönük uyumluluğu (append-only).
    assert_eq!(BuildingKind::House as u8, 0);
    assert_eq!(BuildingKind::Shack as u8, 22);
    assert_eq!(crate::Bubble::Key as u8, 24);
    assert_eq!(crate::Bubble::Eviction as u8, 25);

    // Başlangıç mîrî sicili ve değişmezler.
    let mut sim = Sim::new(101);
    sim.verify_property_invariants()
        .expect("başlangıç mülkiyet sicili değişmezleri geçmeli");
    let plots = &sim.property.plots;
    assert!(!plots.is_empty());
    // Başlangıçta özel tapulu parsel sayısı 0 olmalı (tümü mîrî!).
    let private_n = plots.values().filter(|p| !p.archived && p.is_private()).count();
    assert_eq!(private_n, 0, "başlangıçta özel tapu olmamalı, tümü mîrî");
    let commons_n = plots.values().filter(|p| !p.archived && p.common_access).count();
    assert!(commons_n >= 2, "orman/otlak/göl ortak alanı kayıtlı olmalı");

    // İkamet vs mülkiyet ayrımı: özel tapulu bir ev boşaltılıp taşınınca tapu korunur,
    // ilansız boş özel ev yeni hane/evlilik tahsisine ASLA kapalıdır!
    let home_a = (0..sim.homes.len())
        .find(|&h| sim.homes[h].members > 0 && sim.property.plot_of_building(sim.homes[h].building_id).is_some())
        .unwrap();
    let hid_a = sim.homes[home_a].house_id;
    let bid_a = sim.homes[home_a].building_id;
    let pid_a = sim.property.plot_of_building(bid_a).unwrap();
    sim.property.plots.get_mut(&pid_a).unwrap().set_sole_owner(OwnerRef::Household(hid_a), sim.day);
    sim.property.tenures.remove(&pid_a);

    // Hane açıkta kalsa bile özel tapusu silinmez.
    let sleep_tile = sim.find_safe_outdoor_tile(sim.market);
    sim.homes[home_a].residence = Some(Residence::Outdoors { sleep_tile });
    assert_eq!(sim.property.plots[&pid_a].owner, OwnerRef::Household(hid_a));

    // Boş ve ilansız bir özel ev: yeni evli/göçmen tahsisine açık OLMAMALI!
    let empty_h = (0..sim.homes.len())
        .find(|&h| sim.is_unallocated_council_house(h))
        .unwrap();
    let empty_pid = sim.property.plot_of_building(sim.homes[empty_h].building_id).unwrap();
    assert!(sim.is_available_for_new_home(empty_h));
    sim.property
        .plots
        .get_mut(&empty_pid)
        .unwrap()
        .set_sole_owner(OwnerRef::Household(hid_a), sim.day);
    assert!(
        !sim.is_unallocated_council_house(empty_h) && !sim.is_available_for_new_home(empty_h),
        "ilansız boş özel ev tahsis edilmemeli!"
    );

    // Ortak alan türü doğrulaması.
    assert!(sim
        .property
        .plots
        .values()
        .any(|p| p.kind == PlotKind::Forest && p.common_access));
}

#[test]
fn m2_satis_kayirma_katip_ve_hasat_bolusumu() {
    use crate::{
        property::{Bid, ContractKind, LeaseContract, ListingKind, MarketListing, TenureGrant, TenurePurpose},
        OwnerRef, PlotKind,
    };

    // 1. Kasa açığı yokken meclis satış açmaz.
    let mut sim = Sim::new(102);
    sim.laws.stats.treasury_cents = 99_000;
    let money0 = sim.stats().money_cents;
    sim.run_days(21);
    assert_eq!(sim.property.stats.council_sales_auction, 0);
    assert_eq!(sim.property.stats.council_sales_negotiated, 0);
    assert_eq!(sim.stats().money_cents, money0);

    // 2. Rekabetçi teklifler + emanet iadesi + 0 kuruş kayıp + en yüksek teklif akrabadan gelince kayırma YOK!
    let mut sim = Sim::new(102);
    sim.run_days(7); // muhtar/meclis kurulsun
    let mayor_id = sim.laws.stats.mayor_id.expect("muhtar atanmalı");
    let mayor_home = sim.people[sim.index(mayor_id).unwrap()].home;
    let mut active_homes: Vec<usize> = (0..sim.homes.len())
        .filter(|&hi| hi != mayor_home && sim.homes[hi].members > 0 && sim.house_rep_index(hi).is_some())
        .collect();
    let h1 = active_homes.remove(0);
    let h2 = active_homes.remove(0);
    let p1 = sim.people[sim.house_rep_index(h1).unwrap()].id;
    let p2 = sim.people[sim.house_rep_index(h2).unwrap()].id;
    sim.homes[h1].coins += 5_000;
    sim.homes[h2].coins += 5_000;
    // p1'i muhtarın yakın akrabası (aynı soyadı + yüksek güven) yap.
    let p1_idx = sim.index(p1).unwrap();
    let m_idx0 = sim.index(mayor_id).unwrap();
    let mayor_surname = sim.people[m_idx0].surname.clone();
    sim.people[p1_idx].surname = mayor_surname;
    sim.people[m_idx0].personality.honesty = 0.05;
    sim.laws.switches.property_clerk_audit = false;

    let vacant_pid = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && !p.common_access && p.owner == OwnerRef::Council && p.kind == PlotKind::Waste)
        .unwrap()
        .id;
    let money_before = sim.stats().money_cents;
    let h2_before = sim.homes[h2].coins;

    // Akraba EN YÜKSEK teklifi verirse -> kayırma SAYILMAZ!
    sim.homes[h1].coins -= 2_200;
    sim.homes[h2].coins -= 1_800;
    let h2_after_bid = sim.homes[h2].coins;
    let lid = sim.property.next_listing_id;
    sim.property.next_listing_id += 1;
    sim.property.listings.insert(
        lid,
        MarketListing {
            id: lid,
            plot_id: vacant_pid,
            seller: OwnerRef::Council,
            kind: ListingKind::CouncilNegotiated,
            listed_day: sim.day,
            close_day: sim.day + 1,
            reserve_price_cents: 1_500,
            valuation_cents: 2_000,
            bids: vec![
                Bid {
                    bidder_house_id: sim.homes[h1].house_id,
                    bidder_person_id: p1,
                    amount_cents: 2_200,
                    escrow_cents: 2_200,
                    submitted_day: sim.day,
                },
                Bid {
                    bidder_house_id: sim.homes[h2].house_id,
                    bidder_person_id: p2,
                    amount_cents: 1_800,
                    escrow_cents: 1_800,
                    submitted_day: sim.day,
                },
            ],
            suspended_by_clerk: false,
            suspension_reason: None,
            mayor_proposed_bid_idx: None,
            disclosed_conflict: false,
            concealed_conflict: false,
            reason: "test yüksek teklif".to_owned(),
        },
    );
    assert_eq!(sim.stats().money_cents, money_before, "emanet public_money içinde korunmalı");
    sim.run_days(2);
    assert_eq!(sim.stats().money_cents, money_before, "kapanış sonrası tam para korunumu");
    assert_eq!(sim.property.plots[&vacant_pid].owner, OwnerRef::Household(sim.homes[h1].house_id));
    assert_eq!(sim.property.stats.favoritism_completed, 0, "en yüksek teklif akrabadan gelince kayırma sayılmamalı");
    assert_eq!(sim.property.total_escrow_cents(), 0, "kapanış sonrası emanet sıfırlanmalı");
    assert!(sim.homes[h2].coins > h2_after_bid + 1_000, "kaybeden teklif emaneti iade edilmeli");
    let _ = h2_before;

    // 3. Karşı-olgusal kayırma: akraba DAHA DÜŞÜK teklif verip kazanır -> kâtip kanıtla yakalar;
    //    kanıt olmadan düşük fiyat ise 0 yanlış pozitif!
    let vacant_pid2 = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && !p.common_access && p.owner == OwnerRef::Council && p.kind == PlotKind::Waste && p.id != vacant_pid)
        .unwrap()
        .id;
    let m_idx = sim.index(mayor_id).unwrap();
    sim.people[m_idx].personality.honesty = 0.02;
    sim.laws.services.clerk = None; // Kâtip koltuğu boşken muhtar kayırmalı satış kapatır
    let p1_idx2 = sim.index(p1).unwrap();
    sim.people[m_idx].remember(sim.day, p1, Interaction::Gift, 0.9);
    sim.people[p1_idx2].remember(sim.day, mayor_id, Interaction::Gift, 0.9);
    sim.homes[h1].coins += 3_000;
    sim.homes[h2].coins += 3_000;
    sim.homes[h1].coins -= 1_550;
    sim.homes[h2].coins -= 1_900;
    let lid2 = sim.property.next_listing_id;
    sim.property.next_listing_id += 1;
    sim.property.listings.insert(
        lid2,
        MarketListing {
            id: lid2,
            plot_id: vacant_pid2,
            seller: OwnerRef::Council,
            kind: ListingKind::CouncilNegotiated,
            listed_day: sim.day,
            close_day: sim.day + 1,
            reserve_price_cents: 1_500,
            valuation_cents: 2_000,
            bids: vec![
                Bid {
                    bidder_house_id: sim.homes[h1].house_id,
                    bidder_person_id: p1,
                    amount_cents: 1_550,
                    escrow_cents: 1_550,
                    submitted_day: sim.day,
                },
                Bid {
                    bidder_house_id: sim.homes[h2].house_id,
                    bidder_person_id: p2,
                    amount_cents: 1_900,
                    escrow_cents: 1_900,
                    submitted_day: sim.day,
                },
            ],
            suspended_by_clerk: false,
            suspension_reason: None,
            mayor_proposed_bid_idx: None,
            disclosed_conflict: false,
            concealed_conflict: false,
            reason: "test kayırma".to_owned(),
        },
    );
    let m_before2 = sim.stats().money_cents;
    sim.run_days(2);
    assert_eq!(sim.stats().money_cents, m_before2);
    assert_eq!(sim.property.stats.favoritism_completed, 1, "karşı-olgusal kayırma kayda geçmeli");

    // Şimdi kâtip denetimini aç ve güçlü bir kâtip ata -> sonradan dosya denetimiyle yakalamalı ve 0 yanlış pozitif!
    sim.laws.switches.property_clerk_audit = true;
    let clerk_i = (0..sim.people.len())
        .find(|&i| sim.people[i].id != mayor_id && sim.people[i].age() >= 20.0 && sim.people[i].surname != sim.people[sim.index(mayor_id).unwrap()].surname)
        .unwrap();
    let clerk_id = sim.people[clerk_i].id;
    sim.people[clerk_i].law.ext_skills[crate::person::Profession::Clerk as usize] = 0.95;
    sim.people[clerk_i].personality.honesty = 0.95;
    sim.laws.services.clerk = Some(clerk_id);
    sim.run_days(7);
    assert!(sim.property.stats.favoritism_detected >= 1, "kâtip kanıtlı kayırmayı belgelemeli");
    assert_eq!(sim.property.stats.clerk_false_positives, 0, "kanıt olmadan yanlış pozitif olmamalı");

    // 4. Hasat bölüşümü: mîrî sonbahar öşürü vs özel yarıcılık (çifte kesinti YOK, toplam tahıl korunur!).
    let mut hsim = Sim::new(103);
    hsim.season = 2; // Sonbahar
    let fh = (0..hsim.homes.len())
        .find(|&h| hsim.homes[h].members > 0 && hsim.homes[h].field_id.is_some())
        .unwrap();
    let fpid = hsim.property.plot_of_field(hsim.homes[fh].field_id.unwrap()).unwrap();
    hsim.property.tenures.insert(
        fpid,
        TenureGrant {
            plot_id: fpid,
            holder_house_id: hsim.homes[fh].house_id,
            purpose: TenurePurpose::Cultivate,
            granted_day: 0,
            last_active_day: 0,
            weekly_fee_cents: 0,
            tithe_bps: 1000,
            next_due_day: 60,
            arrears_cents: 0,
            unpaid_periods: 0,
            notice_day: None,
            disputed: false,
        },
    );
    let barn0 = hsim.property.council_grain_barn;
    let keep = hsim.apply_harvest_property_split(fh, 10.0);
    assert!((keep - 9.0).abs() < 0.01, "mîrî tarla sonbaharda %10 öşür kesmeli");
    assert!((hsim.property.council_grain_barn - barn0 - 1.0).abs() < 0.01);

    // Özel yarıcılık: malike %40 gider, meclis ambarına ikinci kesinti GİTMEZ!
    let landlord_h = (0..hsim.homes.len())
        .find(|&h| h != fh && hsim.homes[h].members > 0)
        .unwrap();
    let lhid = hsim.homes[landlord_h].house_id;
    hsim.property.tenures.remove(&fpid);
    hsim.property.plots.get_mut(&fpid).unwrap().set_sole_owner(OwnerRef::Household(lhid), 0);
    let cid = hsim.property.next_contract_id;
    hsim.property.next_contract_id += 1;
    hsim.property.contracts.insert(
        cid,
        LeaseContract {
            id: cid,
            plot_id: fpid,
            landlord: OwnerRef::Household(lhid),
            tenant_house_id: hsim.homes[fh].house_id,
            kind: ContractKind::Sharecrop {
                landlord_share_bps: 4000,
                landlord_provides_seed: false,
            },
            start_day: 0,
            end_day: 60,
            next_due_day: 15,
            arrears_cents: 0,
            unpaid_periods: 0,
            notice_day: None,
            disputed: false,
        },
    );
    let barn1 = hsim.property.council_grain_barn;
    let lgrain0 = hsim.homes[landlord_h].stock[Good::Grain];
    let keep2 = hsim.apply_harvest_property_split(fh, 10.0);
    assert!((keep2 - 6.0).abs() < 0.01, "yarıcı %60 almalı");
    assert!((hsim.homes[landlord_h].stock[Good::Grain] - lgrain0 - 4.0).abs() < 0.01, "malik %40 almalı");
    assert!((hsim.property.council_grain_barn - barn1).abs() < 0.001, "özel yarıcılığa ikinci öşür kesilmemeli");
}

#[test]
fn m3_miras_ipotek_tahliye_ve_baraka_dongusu() {
    use crate::{
        property::{
            Bid, ContractKind, LeaseContract, LienStatus, ListingKind, MarketListing, MortgageLien,
            Residence, ShackRecord, ShackStatus,
        },
        BuildingKind, InheritanceNorm, OwnerRef, PlotKind, ResidenceKind,
    };

    // 1. Miras: Equal geometrik tarla bölünmesi vs bölünemeyen ev paylı tapusu vs SingleHeir.
    let mut sim = Sim::new(104);
    let heirs: Vec<u32> = sim.people.iter().filter(|p| p.age() >= 20.0).take(2).map(|p| p.id).collect();
    let dead_id = sim.people.iter().find(|p| !heirs.contains(&p.id) && p.age() >= 20.0).unwrap().id;

    let big_field_pid = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && p.kind == PlotKind::Field && p.tiles.len() >= 8)
        .unwrap()
        .id;
    sim.property.tenures.remove(&big_field_pid);
    sim.property.plots.get_mut(&big_field_pid).unwrap().crop = 0.0;
    sim.property.plots.get_mut(&big_field_pid).unwrap().set_sole_owner(OwnerRef::Person(dead_id), 0);

    let house_pid = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && p.kind == PlotKind::Residential && p.building_id.is_some())
        .unwrap()
        .id;
    sim.property.tenures.remove(&house_pid);
    sim.property.plots.get_mut(&house_pid).unwrap().set_sole_owner(OwnerRef::Person(dead_id), 0);

    // Alacaklı ölümünde ipotek alacağı varise devrolmalı.
    let other_pid = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && p.id != big_field_pid && p.id != house_pid && p.kind == PlotKind::Field)
        .unwrap()
        .id;
    let b_hid = sim.homes[sim.people[sim.index(heirs[1]).unwrap()].home].house_id;
    sim.property.tenures.remove(&other_pid);
    sim.property
        .plots
        .get_mut(&other_pid)
        .unwrap()
        .set_sole_owner(OwnerRef::Household(b_hid), 0);
    let lid_m = sim.property.next_lien_id;
    sim.property.next_lien_id += 1;
    sim.property.liens.insert(
        lid_m,
        MortgageLien {
            estate: false,
            id: lid_m,
            plot_id: other_pid,
            borrower_person_id: heirs[1],
            borrower_house_id: sim.homes[sim.people[sim.index(heirs[1]).unwrap()].home].house_id,
            lender_person_id: dead_id,
            principal_cents: 500,
            balance_cents: 550,
            rate_bps: 1000,
            valuation_cents: 1_500,
            start_day: 0,
            due_day: 90,
            notice_day: None,
            status: LienStatus::Active,
        },
    );

    let estate = crate::sim::laws::property::DeadPersonEstateInfo {
        person_id: dead_id,
        home: sim.people[sim.index(dead_id).unwrap()].home,
        house_id: sim.homes[sim.people[sim.index(dead_id).unwrap()].home].house_id,
        spouse: None,
        children: heirs.clone(),
        inheritance_norm: InheritanceNorm::Equal,
    };
    sim.settle_property_inheritance(&[estate]);

    assert!(sim.property.plots[&big_field_pid].archived, "büyük özel tarla eşit mirasta geometrik bölünmeli");
    assert_eq!(sim.property.stats.inheritance_splits, 1);
    let children_plots: Vec<_> = sim.property.plots.values().filter(|p| p.parent_plot == Some(big_field_pid)).collect();
    assert_eq!(children_plots.len(), 2);
    assert!(sim.property.plots[&house_pid].is_co_owned(), "bölünemeyen ev paylı tapu olmalı");
    assert_eq!(sim.property.plots[&house_pid].shares.iter().map(|&(_, b)| b).sum::<u16>(), 10_000);
    assert!(heirs.contains(&sim.property.liens[&lid_m].lender_person_id), "alacaklı ölünce rehin varise geçmeli");
    sim.verify_property_invariants().expect("miras sonrası sicil değişmezleri geçmeli");

    // Tek varis (SingleHeir) bütünlüğü korumalı.
    let single_pid = children_plots[0].id;
    sim.property.plots.get_mut(&single_pid).unwrap().set_sole_owner(OwnerRef::Person(dead_id), 0);
    let estate_s = crate::sim::laws::property::DeadPersonEstateInfo {
        person_id: dead_id,
        home: 0,
        house_id: 999_999,
        spouse: None,
        children: heirs.clone(),
        inheritance_norm: InheritanceNorm::SingleHeir,
    };
    sim.settle_property_inheritance(&[estate_s]);
    assert!(!sim.property.plots[&single_pid].archived && !sim.property.plots[&single_pid].is_co_owned());
    assert!(sim.property.stats.inheritance_single_heir >= 1);

    // 2. İpotek haczi: alıcısız hacizde zorunlu el koyma YOK; satışlı hacizde harç/alacaklı/artık/açık tam!
    let mut msim = Sim::new(105);
    let bh = (0..msim.homes.len()).find(|&h| msim.homes[h].members > 0 && msim.house_rep_index(h).is_some()).unwrap();
    let lh = (0..msim.homes.len()).find(|&h| h != bh && msim.homes[h].members > 0 && msim.house_rep_index(h).is_some()).unwrap();
    let buyer_h = (0..msim.homes.len()).find(|&h| h != bh && h != lh && msim.homes[h].members > 0 && msim.house_rep_index(h).is_some()).unwrap();
    let bp = msim.people[msim.house_rep_index(bh).unwrap()].id;
    let lp = msim.people[msim.house_rep_index(lh).unwrap()].id;
    let buyp = msim.people[msim.house_rep_index(buyer_h).unwrap()].id;
    let fpid = msim.property.plots.values().find(|p| !p.archived && p.kind == PlotKind::Field).unwrap().id;
    msim.property.tenures.remove(&fpid);
    msim.property.plots.get_mut(&fpid).unwrap().set_sole_owner(OwnerRef::Household(msim.homes[bh].house_id), 0);
    // Borçlu gerçekten temerrütte olsun (nakdi yetersiz).
    msim.homes[bh].coins = 0;
    for p in &mut msim.people {
        if p.home == bh {
            p.coins = 0;
        }
    }
    let money0 = msim.stats().money_cents;
    let lien_id = msim.property.next_lien_id;
    msim.property.next_lien_id += 1;
    msim.property.liens.insert(
        lien_id,
        MortgageLien {
            estate: false,
            id: lien_id,
            plot_id: fpid,
            borrower_person_id: bp,
            borrower_house_id: msim.homes[bh].house_id,
            lender_person_id: lp,
            principal_cents: 800,
            balance_cents: 9_000,
            rate_bps: 1000,
            valuation_cents: 2_000,
            start_day: 0,
            due_day: 1,
            notice_day: None,
            status: LienStatus::ForeclosureListed,
        },
    );
    // Önce alıcısız haciz ilanı -> rehin korunmalı, mülkiyet el değiştirmemeli!
    let ulid = msim.property.next_listing_id;
    msim.property.next_listing_id += 1;
    msim.property.listings.insert(
        ulid,
        MarketListing {
            id: ulid,
            plot_id: fpid,
            seller: OwnerRef::Household(msim.homes[bh].house_id),
            kind: ListingKind::Foreclosure { lien_id },
            listed_day: msim.day,
            close_day: msim.day + 1,
            reserve_price_cents: 999_999,
            valuation_cents: 2_000,
            bids: Vec::new(),
            suspended_by_clerk: false,
            suspension_reason: None,
            mayor_proposed_bid_idx: None,
            disclosed_conflict: false,
            concealed_conflict: false,
            reason: "alıcısız haciz testi".to_owned(),
        },
    );
    msim.run_days(2);
    assert_eq!(msim.property.stats.foreclosures_unsold, 1);
    assert!(msim.property.liens.contains_key(&lien_id), "alıcısız hacizde rehin silinmemeli");
    assert_eq!(msim.property.plots[&fpid].owner, OwnerRef::Household(msim.homes[bh].house_id));
    assert_eq!(msim.stats().money_cents, money0);

    // Göç rehinli tapuyu pasif tasfiye hesabına çevirir; teminat düşmez.
    let departed = msim.homes[bh].house_id;
    msim.handle_emigrant_property(&[], &[departed]);
    assert_eq!(msim.property.plots[&fpid].owner, OwnerRef::Absentee(departed));
    assert!(msim.property.liens.contains_key(&lien_id));
    msim.verify_property_invariants().unwrap();
    // Alıcılı haciz senaryosu için tasfiye ilansız hâle getirilir (henüz teklif yok).
    msim.property.listings.retain(|_, listing| listing.plot_id != fpid);

    // Şimdi alıcılı açık haciz -> harç + alacaklı + artık kuruş kayıpsız!
    msim.property.liens.get_mut(&lien_id).unwrap().balance_cents = 900;
    msim.property.liens.get_mut(&lien_id).unwrap().status = LienStatus::ForeclosureListed;
    msim.homes[buyer_h].coins += 2_000;
    let money1 = msim.stats().money_cents;
    let lender_before = msim.people[msim.index(lp).unwrap()].coins;
    msim.homes[buyer_h].coins -= 1_500;
    let flid = msim.property.next_listing_id;
    msim.property.next_listing_id += 1;
    msim.property.listings.insert(
        flid,
        MarketListing {
            id: flid,
            plot_id: fpid,
            seller: OwnerRef::Household(msim.homes[bh].house_id),
            kind: ListingKind::Foreclosure { lien_id },
            listed_day: msim.day,
            close_day: msim.day + 1,
            reserve_price_cents: 1_000,
            valuation_cents: 2_000,
            bids: vec![Bid {
                bidder_house_id: msim.homes[buyer_h].house_id,
                bidder_person_id: buyp,
                amount_cents: 1_500,
                escrow_cents: 1_500,
                submitted_day: msim.day,
            }],
            suspended_by_clerk: false,
            suspension_reason: None,
            mayor_proposed_bid_idx: None,
            disclosed_conflict: false,
            concealed_conflict: false,
            reason: "açık haciz testi".to_owned(),
        },
    );
    msim.run_days(2);
    assert_eq!(msim.stats().money_cents, money1, "haciz satışında 0 kuruş sapma");
    assert_eq!(msim.property.stats.foreclosures_completed, 1);
    assert!(!msim.property.liens.contains_key(&lien_id));
    assert_eq!(msim.property.plots[&fpid].owner, OwnerRef::Household(msim.homes[buyer_h].house_id));
    assert!(msim.people[msim.index(lp).unwrap()].coins >= lender_before + 900);

    // 3. Kış tahliye ertelemesi + açıkta (odunsuz) + baraka -> af tahsis belgesi (tapu değil!) -> taksit/itiraz -> tapu -> House!
    let mut bsim = Sim::new(106);
    bsim.run_days(46); // Gerçek kış mevsimi (season == 3, day == 46)
    assert_eq!(bsim.season, 3);
    let th = (0..bsim.homes.len()).find(|&h| bsim.homes[h].members > 0 && bsim.property.plot_of_building(bsim.homes[h].building_id).is_some()).unwrap();
    let ll = (0..bsim.homes.len()).find(|&h| h != th && bsim.homes[h].members > 0).unwrap();
    let hpid = bsim.property.plot_of_building(bsim.homes[th].building_id).unwrap();
    let hbid = bsim.homes[th].building_id;
    bsim.property.tenures.remove(&hpid);
    bsim.property.plots.get_mut(&hpid).unwrap().set_sole_owner(OwnerRef::Household(bsim.homes[ll].house_id), 0);
    // Kiracının nakdini sıfırla -> kışın zorla tahliye ertelenmeli!
    bsim.homes[th].coins = 0;
    for p in &mut bsim.people {
        if p.home == th {
            p.coins = 0;
        }
    }
    let cid = bsim.property.next_contract_id;
    bsim.property.next_contract_id += 1;
    bsim.property.contracts.insert(
        cid,
        LeaseContract {
            id: cid,
            plot_id: hpid,
            landlord: OwnerRef::Household(bsim.homes[ll].house_id),
            tenant_house_id: bsim.homes[th].house_id,
            kind: ContractKind::HousingLease { weekly_rent_cents: 800 },
            start_day: 0,
            end_day: 120,
            next_due_day: bsim.day,
            arrears_cents: 2_400,
            unpaid_periods: 3,
            notice_day: Some(bsim.day - 8),
            disputed: false,
        },
    );
    bsim.homes[th].residence = Some(Residence::Rented { plot_id: hpid, building_id: hbid, contract_id: cid });
    bsim.run_days(2);
    assert!(bsim.property.stats.evictions_winter_deferred >= 1, "kışın konut tahliyesi ertelenmeli");
    assert!(bsim.property.contracts.contains_key(&cid), "kış ertelemesinde borç ve sözleşme silinmemeli");

    // Odunsuz, nakitsiz ve akrabasız evsiz hane -> sahte bina kurmadan Outdoors kalmalı!
    bsim.homes[th].stock[Good::Wood] = 0.0;
    bsim.homes[th].coins = 0;
    for p in &mut bsim.people {
        if p.home == th {
            p.coins = 0;
        }
    }
    // Tüm diğer evlerin kapasitesini doldur (akraba sığınması olmasın).
    for (idx, h) in bsim.homes.iter_mut().enumerate() {
        if idx != th {
            h.capacity = h.members;
        }
    }
    let b_count0 = bsim.map.buildings.len();
    bsim.relocate_displaced_household(th, hpid, "test tahliye");
    assert_eq!(bsim.homes[th].residence_kind(), ResidenceKind::Outdoors);
    assert_eq!(bsim.map.buildings.len(), b_count0, "odunsuz haneye sahte baraka yaratılmamalı");

    // Şimdi odun ver -> baraka kur -> af tahsis belgesi (henüz tapu DEĞİL!) -> süre+taksit -> tapu -> House dönüşümü!
    bsim.homes[th].stock[Good::Wood] = 20.0;
    bsim.homes[th].stock[Good::Stone] = 10.0;
    bsim.homes[th].coins = 2_000;
    assert!(bsim.try_build_shack(th, "test baraka"), "odun varken baraka kurulabilmeli");
    let shack_pid = bsim.homes[th].residence.unwrap().plot_id().unwrap();
    let shack_bid = bsim.homes[th].residence.unwrap().building_id().unwrap();
    assert_eq!(bsim.map.buildings[shack_bid].kind, BuildingKind::Shack);
    assert_eq!(bsim.property.plots[&shack_pid].owner, OwnerRef::Council);

    // Koşullu af tahsis belgesi -> İTİRAZ SÜRESİ DOLMADAN TAPU OLMAMALI!
    bsim.property.shacks.insert(
        shack_pid,
        ShackRecord {
            plot_id: shack_pid,
            building_id: shack_bid,
            occupant_house_id: bsim.homes[th].house_id,
            started_day: 0,
            status: ShackStatus::AmnestyCertificate {
                granted_day: bsim.day,
                fee_total_cents: 240,
                fee_paid_cents: 0,
                objection_until: bsim.day + 10,
            },
        },
    );
    bsim.run_days(5);
    assert_eq!(
        bsim.property.plots[&shack_pid].owner,
        OwnerRef::Council,
        "itiraz süresi dolmadan af belgesi tapuya dönüşmemeli"
    );
    bsim.run_days(25);
    assert_eq!(
        bsim.property.plots[&shack_pid].owner,
        OwnerRef::Household(bsim.homes[th].house_id),
        "itiraz ve taksit tamamlanınca baraka tapusu tescil edilmeli"
    );
    assert!(bsim.property.stats.amnesties_registered >= 1);
    // Yeterli odun/taş ile haftalık iyileştirmeler barakayı aynı parselde gerçek House'a yükseltmeli!
    bsim.homes[th].stock[Good::Wood] = 30.0;
    bsim.homes[th].stock[Good::Stone] = 20.0;
    bsim.run_days(28);
    assert_eq!(
        bsim.map.buildings[shack_bid].kind,
        BuildingKind::House,
        "baraka zamanla fiziksel olarak tam eve dönüşmeli"
    );
    assert!(bsim.property.stats.shacks_upgraded_to_house >= 1);
    bsim.verify_property_invariants().expect("baraka-af-ev sonrası sicil değişmezleri geçmeli");
}

#[test]
fn m4_olcutler_law_switches_ve_belirlenimcilik() {
    use crate::{property::SaleComp, LawSwitches, PlotKind};

    // 1. Sentetik Gini (özel alan 0 -> NA) ve merkez–çeper rant eğimi (OLS < 0).
    let mut sim = Sim::new(107);
    let m0 = sim.property_metrics();
    assert_eq!(m0.toprak_gini_ozel, None, "özel tarla yokken toprak_gini_ozel NA olmalı");
    assert_eq!(m0.top10_tarla_payi, None);
    assert!(m0.ortak_hak_alan_payi_pct > 20.0);

    // Mesafe arttıkça düşen 10 sentetik bağımsız emsal -> negatif OLS eğimi.
    sim.property.comps.clear();
    for k in 0..10u16 {
        let dist = 10 + k * 8;
        let price = 4_000u64.saturating_sub(u64::from(k) * 320);
        sim.property.comps.push_back(SaleComp {
            day: sim.day,
            kind: PlotKind::Residential,
            area_tiles: 9,
            price_cents: price,
            quality: 600,
            access_score: 900 - k * 70,
            flood_risk: 50,
            dist_to_market: dist,
            has_building: false,
            structure_value_cents: 0,
            arms_length: true,
        });
    }
    let m1 = sim.property_metrics();
    assert_eq!(m1.rant_ornek_n, 10);
    assert!(
        m1.rant_egimi.is_some_and(|s| s < -0.005),
        "merkezden uzaklaştıkça düşen fiyatlar negatif rant eğimi vermeli: {:?}",
        m1.rant_egimi
    );

    // 2. property_privatization = false -> 5 yıl boyunca %0 özel tarla, 0 kamu satışı, tam para korunumu ve belirlenimcilik!
    let mut sw = LawSwitches::default();
    sw.property_privatization = false;
    let mut a = Sim::new_with_switches(108, sw);
    let mut b = Sim::new_with_switches(108, sw);
    let money0 = a.stats().money_cents;
    a.run_days(5 * DAYS_PER_YEAR);
    b.run_days(5 * DAYS_PER_YEAR);
    assert_eq!(a.stats().money_cents, money0);
    assert_eq!(a.stats().money_cents, b.stats().money_cents);
    assert_eq!(a.stats().population, b.stats().population);
    let pm = a.property_metrics();
    assert_eq!(pm.ozel_tarla_payi, 0.0, "özelleştirme kapalıyken tüm tarlalar mîrî kalmalı");
    assert_eq!(pm.kamu_satis_n, 0);
    a.verify_property_invariants().expect("5 yıl mîrî sicil değişmezi");
}

#[test]
fn nedensellik_izi_gercek_terimlerden_farkli_paylar_uretir() {
    use crate::sim::causal::build_rule_trace;
    use std::collections::BTreeSet;

    // 1. Deterministik kural izi sahte yüzde üretmez, dürüstçe "kural: ..." etiketler.
    let (rtr, rph) = build_rule_trace(
        10,
        CausalKind::Housing,
        "Af bedelini kapatıp tapu aldı",
        "itiraz süresi doldu ve af bedeli tamamlandı",
    );
    assert!(rtr.factors.is_empty(), "deterministik kuralda sahte yüzde listesi olmamalı");
    assert!(rph.starts_with("kural: "));
    assert!(!rtr.format_summary().contains('%'));

    // 2. Baraka kurma kararında iki farklı durumdaki hane FARKLI yüzde payları üretmeli!
    let mut sim = Sim::new(112);
    sim.run_days(5);
    let active_homes: Vec<usize> = (0..sim.homes.len())
        .filter(|&h| sim.homes[h].members > 0 && sim.house_rep_index(h).is_some())
        .take(2)
        .collect();
    assert_eq!(active_homes.len(), 2);
    let (h1, h2) = (active_homes[0], active_homes[1]);
    // Hane 1: düşük nakit, kalabalık, kış mevsimi (barınma açığı + nakit darlığı baskın).
    sim.homes[h1].coins = 10;
    for p in &mut sim.people {
        if p.home == h1 {
            p.coins = 5;
        }
    }
    sim.homes[h1].stock[Good::Wood] = 10.0;
    sim.season = 3;
    assert!(sim.try_build_shack(h1, "test1"));
    let rep1 = sim.house_rep_index(h1).unwrap();
    let tr1 = sim.people[rep1]
        .law
        .decisions
        .back()
        .cloned()
        .expect("h1 baraka izi");

    // Hane 2: yüksek nakit, yaz mevsimi, mevcut barakaya komşu çekimi + erişim baskın.
    sim.homes[h2].coins = 12_000;
    sim.homes[h2].stock[Good::Wood] = 10.0;
    sim.season = 1;
    assert!(sim.try_build_shack(h2, "test2"));
    let rep2 = sim.house_rep_index(h2).unwrap();
    let tr2 = sim.people[rep2]
        .law
        .decisions
        .back()
        .cloned()
        .expect("h2 baraka izi");

    assert_eq!(tr1.kind, CausalKind::Housing);
    assert_eq!(tr2.kind, CausalKind::Housing);
    assert_eq!(tr1.factors.iter().map(|f| u16::from(f.share_pct)).sum::<u16>(), 100);
    assert_eq!(tr2.factors.iter().map(|f| u16::from(f.share_pct)).sum::<u16>(), 100);
    assert_ne!(
        tr1.factors, tr2.factors,
        "aynı karar türünde (baraka) farklı durumlar farklı etken payları üretmeli: {:?} vs {:?}",
        tr1.factors, tr2.factors
    );

    // 3. Uzun koşuda aynı karar türlerinde (oy, iş, mülkiyet) farklı kişiler farklı paylar üretir.
    let mut lsim = Sim::new(103);
    lsim.run_days(6 * DAYS_PER_YEAR);
    let mut by_kind: BTreeMap<u8, BTreeSet<Vec<(String, u8)>>> = BTreeMap::new();
    for p in &lsim.people {
        for tr in &p.law.decisions {
            if !tr.factors.is_empty() {
                let sum: u16 = tr.factors.iter().map(|f| u16::from(f.share_pct)).sum();
                assert_eq!(sum, 100, "etken payları toplamı 100 olmalı: {:?}", tr);
                let sig: Vec<(String, u8)> = tr
                    .factors
                    .iter()
                    .map(|f| (f.label.clone(), f.share_pct))
                    .collect();
                by_kind.entry(tr.kind as u8).or_default().insert(sig);
            }
        }
    }
    assert!(
        by_kind.get(&(CausalKind::JobChoice as u8)).is_some_and(|s| s.len() >= 3),
        "JobChoice farklı kişilerde farklı paylar üretmeli"
    );
    assert!(
        by_kind.get(&(CausalKind::Vote as u8)).is_some_and(|s| s.len() >= 3),
        "Vote farklı kişilerde farklı paylar üretmeli"
    );
}

#[test]
fn g1_korku_ve_saygi_ayrimi_ve_karsi_kanit() {
    use crate::power::PrestigeDomain;

    let mut sim = Sim::new_with_switches(201, LawSwitches::power_on());
    sim.run_days(5);
    let adults: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 20.0)
        .map(|(i, _)| i)
        .take(3)
        .collect();
    assert_eq!(adults.len(), 3);
    let (ti, obs_a, obs_b) = (adults[0], adults[1], adults[2]);
    let (tid, aid, bid) = (sim.people[ti].id, sim.people[obs_a].id, sim.people[obs_b].id);
    let old_trust_a = sim.people[obs_a].attitude(tid);

    // Aynı kişi aynı gün gözlemci A'da korku, gözlemci B'de zanaat saygısı alabilir.
    let ev1 = sim.power.alloc_event_id();
    sim.record_fear_evidence(ev1, aid, tid, 1.0, 0.90);
    // Aynı olay ID'si aynı gözlemcide ikinci kez sayılmaz!
    let f_once = sim.power.fear_of(aid, tid);
    sim.record_fear_evidence(ev1, aid, tid, 1.0, 0.90);
    assert!((sim.power.fear_of(aid, tid) - f_once).abs() < 1e-6);
    assert!(f_once > 0.18);

    let ev2 = sim.power.alloc_event_id();
    sim.record_prestige_evidence(ev2, bid, tid, PrestigeDomain::Craft, 1.0, 0.90);
    assert!(sim.power.prestige_of(bid, tid, PrestigeDomain::Craft) > 0.18);
    assert_eq!(sim.power.fear_of(bid, tid), 0.0);
    assert_eq!(sim.power.prestige_of(aid, tid, PrestigeDomain::Craft), 0.0);
    assert!(sim.power_metrics().dual_status_people_n >= 1);

    // Yalnız korku artınca oy prestij bonusu değişmez!
    let (_, p_bonus_a, _, _, _, _, _) = sim.vote_power_terms(obs_a, ti);
    assert_eq!(p_bonus_a, 0.0, "korku oy prestij bonusu vermemeli");

    // Karşı kanıt korkuyu yarıya indirir; eski kişisel güvene dokunmaz!
    sim.apply_fear_counter_evidence(tid, Some(&[aid]));
    assert!((sim.power.fear_of(aid, tid) - f_once * 0.5).abs() < 1e-4);
    assert!((sim.people[obs_a].attitude(tid) - old_trust_a).abs() < 1e-6);
}

#[test]
fn g2_harac_kurum_farki_tavan_ve_para_korunumu() {
    // 1. Zayıf kurumda (bekçisiz, meclissiz) haraç ödemesi + 0 kuruş sapma.
    let mut sw_weak = LawSwitches::power_weak_institutions();
    sw_weak.politics = false;
    let mut weak = Sim::new_with_switches(202, sw_weak);
    weak.day = 7;
    let adults: Vec<usize> = weak
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 22.0)
        .map(|(i, _)| i)
        .collect();
    let actor_i = adults[0];
    let target_home = weak.people[*adults
        .iter()
        .find(|&&i| weak.people[i].home != weak.people[actor_i].home)
        .unwrap()].home;
    let target_i = weak.house_rep_index(target_home).unwrap();
    let (aid, tid) = (weak.people[actor_i].id, weak.people[target_i].id);
    weak.people[actor_i].personality.risk = 0.92;
    weak.people[actor_i].personality.ambition = 0.92;
    weak.people[actor_i].personality.honesty = 0.08;
    weak.people[actor_i].personality.agreeableness = 0.08;
    weak.people[actor_i].genome.constitution = 0.92;
    // Hedefin serbest nakdi ve önceki korkusu var.
    let th = weak.people[target_i].home;
    weak.homes[th].coins = 25_000;
    let thid = weak.homes[th].house_id;
    let basket = weak.basic_food_basket_cents();
    for h in &weak.homes {
        weak.power.record_house_income(h.house_id, 7, 1, false);
    }
    weak.power.record_house_income(thid, 7, basket * 2, false);
    weak.people[actor_i].remember(7, tid, Interaction::Trade, 0.05);
    let ev = weak.power.alloc_event_id();
    weak.record_fear_evidence(ev, tid, aid, 1.0, 0.95);
    let ev2 = weak.power.alloc_event_id();
    weak.record_fear_evidence(ev2, tid, aid, 1.0, 0.95);
    let ev3 = weak.power.alloc_event_id();
    weak.record_fear_evidence(ev3, tid, aid, 1.0, 0.95);

    let money0 = weak.stats().money_cents;
    weak.step_power_weekly();
    assert_eq!(weak.stats().money_cents, money0, "G2 haraçta 0 kuruş sapma");
    let wm = weak.power_metrics();
    assert!(wm.extortion_demands_n >= 1, "zayıf kurumda talep açılmalı");
    assert!(
        wm.extortion_paid_n >= 1 && wm.extortion_net_cents > 0,
        "zayıf kurumda pozitif net tahsilat mümkün olmalı: {:?}",
        wm
    );
    // 60 günlük ortak tavan (%10 net gelir) asla aşılmaz!
    let cap60 = weak.household_net_livelihood_60d(th) / 10;
    assert!(weak.power.house_extortion_paid_60d(thid, weak.day) <= cap60);

    // 2. Güçlü kurumda (bekçi + meclis) yaptırım & durdurma çalışır ve 0 kuruş sapma!
    let mut strong = Sim::new_with_switches(202, LawSwitches::power_on());
    let smoney0 = strong.stats().money_cents;
    strong.run_days(7);
    strong.power.guard_obs_ring = [100; 7];
    strong.power.guard_obs_count = 7;
    let s_aid = strong.people[actor_i].id;
    let s_tid = strong.people[target_i].id;
    let s_thid = strong.homes[strong.people[target_i].home].house_id;
    strong.people[actor_i].coins += 500;
    let smoney1 = strong.stats().money_cents;
    let ceid = strong.power.alloc_event_id();
    strong.power.extortion_complaints.push(crate::power::ExtortionComplaint {
        event_id: ceid,
        actor_id: s_aid,
        victim_id: s_tid,
        victim_house_id: s_thid,
        day: strong.day,
        claimed_paid_cents: 80,
        evidence: 0.85,
        co_signers: vec![strong.people[adults[2]].id],
    });
    strong.resolve_extortion_complaints_in_council();
    assert_eq!(strong.stats().money_cents, smoney1);
    assert!(strong.power_metrics().extortion_sanctioned_n >= 1);
    let _ = smoney0;
}

#[test]
fn g3_himaye_faz_m_bagimlilik_acik_gizli_oy_ve_ziyafet() {
    use crate::property::{ContractKind, LeaseContract};

    let mut sim = Sim::new_with_switches(203, LawSwitches::power_on());
    sim.run_days(10);
    let adults: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 25.0)
        .map(|(i, _)| i)
        .collect();
    let patron_i = adults[0];
    let voter_i = *adults
        .iter()
        .find(|&&i| sim.people[i].home != sim.people[patron_i].home)
        .unwrap();
    let patron_hid = sim.homes[sim.people[patron_i].home].house_id;
    let voter_hid = sim.homes[sim.people[voter_i].home].house_id;
    let field_pid = sim
        .property
        .plots
        .values()
        .find(|p| p.kind == PlotKind::Field)
        .unwrap()
        .id;

    // Yenilenmesine 5 gün kalmış yarıcılık sözleşmesi -> güçlü toprak bağımlılığı!
    let cid = sim.property.next_contract_id;
    sim.property.next_contract_id += 1;
    sim.property.contracts.insert(
        cid,
        LeaseContract {
            id: cid,
            plot_id: field_pid,
            landlord: OwnerRef::Household(patron_hid),
            tenant_house_id: voter_hid,
            kind: ContractKind::Sharecrop {
                landlord_share_bps: 4500,
                landlord_provides_seed: true,
            },
            start_day: 0,
            end_day: sim.day + 5,
            next_due_day: sim.day + 5,
            arrears_cents: 120,
            unpaid_periods: 1,
            notice_day: None,
            disputed: false,
        },
    );

    // Açık oy (`secret_ballot = false`) -> tie_term > 0; gizli oy (`secret_ballot = true`) -> tie_term == 0!
    let (d_open, _, tie_open, _, _, has_land, _) = sim.vote_power_terms(voter_i, patron_i);
    assert!(has_land, "Faz M sözleşmesi toprak bağı olarak okunmalı");
    assert!(tie_open > 0.05 && d_open > 0.05, "açık oyda bağımlılık farkı > 0 olmalı");

    let mut sw = sim.law_switches();
    sw.secret_ballot = true;
    sim.set_law_switches(sw);
    let (_d_sec, _, tie_sec, _, _, _, _) = sim.vote_power_terms(voter_i, patron_i);
    assert_eq!(tie_sec, 0.0, "gizli oyda bağımlılık izlenebilirliği tam 0 olmalı");

    // Özel seçim ziyafeti: kamu kasasına dokunmaz, 0 kuruş sapma, gönüllü sofra yanlış pozitif değil!
    sw.secret_ballot = false;
    sim.set_law_switches(sw);
    sim.day = 52; // Seçime 8 gün kaldı (14 günlük seçim penceresi)
    // Diğer sponsorların seçilmesini ve daha pahalı bir tedarikçinin sırayı
    // kapatmasını önle: bu mikro test tek gerçek sofra alışını sınar.
    for p in &mut sim.people {
        p.coins = 0;
    }
    for h in &mut sim.homes {
        for good in [Good::Bread, Good::Meat, Good::Fish, Good::Grain, Good::Flour] {
            h.stock[good] = 0.0;
        }
    }
    sim.economy.price[Good::Bread as usize] = 0.25;
    let basket = sim.basic_food_basket_cents();
    sim.people[patron_i].coins = basket * 11;
    sim.people[patron_i].personality.ambition = 0.95;
    sim.people[patron_i].personality.generosity = 0.75;
    // Tedarikçi hanede gerçek ekmek fazlası bulunduğundan emin ol.
    let sup_h = sim.people[voter_i].home;
    sim.homes[sup_h].stock[Good::Bread] += 8.0;
    let money0 = sim.stats().money_cents;
    let treas0 = sim.treasury + sim.laws.stats.treasury_cents;
    sim.step_power_weekly();
    assert_eq!(sim.stats().money_cents, money0, "ziyafet sonrası 0 kuruş sapma");
    assert_eq!(sim.power.feast_escrow_cents, 0, "ziyafet emaneti kapanmalı");
    assert_eq!(
        sim.treasury + sim.laws.stats.treasury_cents,
        treas0,
        "özel seçim ziyafeti kamu kasasına dokunmamalı"
    );
    assert!(sim.power_metrics().feasts_held_n >= 1, "seçim penceresinde özel ziyafet kurulmalı");

    // Gönüllü sofra denetimde yanlış pozitif üretmemeli!
    sim.step_patronage_audit_in_council();
    assert_eq!(sim.power_metrics().patron_false_positives_n, 0);
}

#[test]
fn g4_onur_kan_davasi_kusak_aktarimi_ve_sulh() {
    let mut sim = Sim::new_with_switches(204, LawSwitches::power_on());
    sim.run_days(5);
    // Başlangıç onuru 0 (soydan/genomdan hazır gelmez).
    assert!(sim.people.iter().all(|p| p.law.honor <= 0.05));

    let adults: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 24.0)
        .map(|(i, _)| i)
        .collect();
    let off_i = adults[0];
    let vic_i = *adults
        .iter()
        .find(|&&i| sim.people[i].home != sim.people[off_i].home && !sim.people[i].children.is_empty())
        .unwrap_or(&adults[1]);
    let (oid, vid) = (sim.people[off_i].id, sim.people[vic_i].id);
    sim.people[vic_i].personality.grudges = 0.90;
    sim.people[vic_i].law.honor = 0.80;
    sim.power.guard_obs_ring = [0; 7];
    sim.power.guard_obs_count = 7;

    let ev = sim.power.alloc_event_id();
    let fid = sim
        .try_open_feud(ev, oid, vid, 0.70, 450, "ağır yaralama")
        .expect("ağır olay dava açmalı");
    let h0 = sim.power.feuds[&fid].carriers[&vid].0;
    assert!(h0 >= 0.35);

    // Aynı soyadlı ama ilgisiz kişi H = 0 kalır!
    let unrelated = sim
        .people
        .iter()
        .find(|p| p.id != vid && p.id != oid && p.lineage_id != sim.people[vic_i].lineage_id)
        .unwrap()
        .id;
    assert!(!sim.power.feuds[&fid].carriers.contains_key(&unrelated));

    // Sulh ile kapanış: para korunumlu, tek sefer kapanır, kapanınca karşılık sinyali 0!
    sim.people[off_i].coins = 5_000;
    sim.people[off_i].personality.agreeableness = 0.85;
    sim.people[off_i].personality.grudges = 0.10;
    sim.people[vic_i].personality.devotion = 0.85;
    sim.day += 40;
    let money0 = sim.stats().money_cents;
    let closed = sim.try_broker_feud_sulh(fid);
    assert!(closed, "arabulucuyla sulh kapanmalı");
    assert_eq!(sim.stats().money_cents, money0, "sulh ödemesinde 0 kuruş sapma");
    assert!(matches!(
        sim.power.feuds[&fid].status,
        crate::power::FeudStatus::ClosedBySulh | crate::power::FeudStatus::ClosedByPardon
    ));
    let (add_after, ret_after, _, _) = sim.power_fight_signal(vic_i, off_i, 0.8);
    assert_eq!(ret_after, 0.0, "dava kapanınca karşılık niyeti 0 olmalı");
    assert_eq!(add_after, 0.0);
}

#[test]
fn g5_soyadi_itibari_ilk_izlenim_sonme_ve_beraat() {
    let mut sim = Sim::new_with_switches(205, LawSwitches::power_on());
    let adults: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.age() >= 20.0)
        .map(|(i, _)| i)
        .collect();
    let obs = adults[0];
    let tgt = *adults
        .iter()
        .find(|&&i| sim.people[i].lineage_id != sim.people[obs].lineage_id)
        .unwrap();
    let same_sur_other = *adults
        .iter()
        .find(|&&i| {
            i != obs
                && i != tgt
                && sim.people[i].lineage_id != sim.people[tgt].lineage_id
        })
        .unwrap();
    // Aynı görünen soyadı ama farklı soy kolu (ilgisiz kol!).
    sim.people[same_sur_other].surname = sim.people[tgt].surname;

    let (obs_id, tgt_id, tgt_lid, tgt_sur) = (
        sim.people[obs].id,
        sim.people[tgt].id,
        sim.people[tgt].lineage_id,
        sim.people[tgt].surname,
    );
    let ev_bad = sim.power.alloc_event_id();
    sim.record_lineage_rep_event(ev_bad, tgt_lid, tgt_sur, -0.60);

    // n=0: olumsuz ilk izlenim etkiler; ilgisiz aynı soyadlı kişiyi ETKİLEMEZ!
    let (eff0, bias0, n0) = sim
        .power
        .effective_first_trust(true, obs_id, tgt_id, tgt_lid, 0.0);
    assert_eq!(n0, 0);
    assert!(bias0 < -0.10 && eff0 < -0.10);
    let (_, bias_unrel, _) = sim.power.effective_first_trust(
        true,
        obs_id,
        sim.people[same_sur_other].id,
        sim.people[same_sur_other].lineage_id,
        0.0,
    );
    assert_eq!(bias_unrel, 0.0, "aynı soyadlı ilgisiz kol etkilenmemeli");

    // 4 farklı gün doğrudan temas sonunda soyadı etkisi TAM SIFIR!
    for d in 1..=4 {
        sim.power.record_direct_experience(obs_id, tgt_id, d);
    }
    let (eff4, bias4, n4) = sim
        .power
        .effective_first_trust(true, obs_id, tgt_id, tgt_lid, 0.0);
    assert_eq!(n4, 4);
    assert_eq!(bias4, 0.0, "4 doğrudan deneyim sonunda soyadı bonusu tam 0 olmalı");
    assert_eq!(eff4, 0.0);
    // Kişisel güvene yazılmadı!
    assert_eq!(sim.people[obs].attitude(tgt_id), 0.0);

    // Beraat orijinal olumsuz olayı temizler; ilgisiz iyi işi korur!
    let ev_good = sim.power.alloc_event_id();
    sim.record_lineage_rep_event(ev_good, tgt_lid, tgt_sur, 0.20);
    assert!(sim.acquit_lineage_event(tgt_lid, ev_bad));
    assert!(
        sim.power.lineages[&tgt_lid].score > 0.15,
        "beraat yalnız o olayı silmeli, iyi iş korunmalı: {}",
        sim.power.lineages[&tgt_lid].score
    );
}

#[test]
fn g6_siddet_freni_ve_faz2_anahtar_belirlenimcilik() {
    // 1. power_violence_guardrail = false iken korumasız yeni şiddet yolu kapalıdır.
    let mut sw_no_guard = LawSwitches::power_on();
    sw_no_guard.power_violence_guardrail = false;
    let mut sim0 = Sim::new_with_switches(206, sw_no_guard);
    sim0.power.extortion_tensions.push(crate::power::ExtortionTension {
        event_id: 99,
        actor_id: sim0.people[0].id,
        target_id: sim0.people[5].id,
        created_day: 0,
        expires_day: 10,
        magnitude: 1.0,
    });
    let (add0, ret0, ext0, _) = sim0.power_fight_signal(0, 5, 0.5);
    assert_eq!((add0, ret0, ext0), (0.0, 0.0, 0.0));

    // 2. Üç deney kolu (güç kapalı / güç açık / güç açık + bekçisiz) 5 yılda bit-bit belirlenimci + 0 kuruş sapma!
    for sw in [
        LawSwitches::power_off(),
        LawSwitches::power_on(),
        LawSwitches::power_weak_institutions(),
    ] {
        let mut a = Sim::new_with_switches(207, sw);
        let mut b = Sim::new_with_switches(207, sw);
        let money0 = a.stats().money_cents;
        a.run_days(5 * DAYS_PER_YEAR);
        b.run_days(5 * DAYS_PER_YEAR);
        assert_eq!(a.stats().money_cents, money0, "para korunumu ihlali");
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(a.stats().population, b.stats().population);
        assert_eq!(a.power_metrics(), b.power_metrics(), "Faz 2 bit-bit belirlenimci olmalı");
    }
}

#[test]
fn faz0_mahlul_iadesi_ve_uzaktan_tasfiye() {
    use crate::{ListingKind, OwnerRef, PlotKind, TenurePurpose};
    let mut sim = Sim::new(108);
    let money0 = sim.stats().money_cents;
    // Mahlûl: fiilen kullanılmayan mîrî tarla tasarrufu 180 gün sonra meclise döner.
    let stale_pid = sim
        .property
        .tenures
        .iter()
        .find(|(_, t)| t.purpose == TenurePurpose::Cultivate)
        .map(|(&pid, _)| pid)
        .expect("mîrî tarla tasarrufu olmalı");
    sim.property
        .tenures
        .get_mut(&stale_pid)
        .unwrap()
        .last_active_day = 0;
    // Tarla fiilen işlenmiyor: ürün ve hazırlık sıfır.
    if let Some(plot) = sim.property.plots.get_mut(&stale_pid) {
        plot.crop = 0.0;
        plot.field_prep = 0.0;
    }
    sim.day = 200;
    let m0 = sim.property.stats.mahlul_reversions;
    sim.step_property_weekly();
    assert!(
        sim.property.stats.mahlul_reversions >= m0 + 1,
        "kullanılmayan tasarruflar mahlûl olmalı"
    );
    // Mahlûl sonrası parsel ya boştur ya da aynı hafta yeniden tahsis edilmiştir.
    assert!(
        sim.property
            .tenures
            .get(&stale_pid)
            .is_none_or(|t| t.granted_day == 200),
        "üç yıl kullanılmayan tasarruf mahlûl olup yeniden tahsise açılmalı"
    );
    // Uzaktan tasfiye: göçmüş malikin boş evi kiralık ilana çıkar; bakım pasif
    // hesaptan meclise geçer, para korunur.
    let vacant_pid = sim
        .property
        .plots
        .values()
        .find(|p| {
            !p.archived
                && p.kind == PlotKind::Residential
                && p.building_id.is_some()
                && p.owner == OwnerRef::Council
        })
        .map(|p| p.id)
        .expect("boş mîrî ev parseli olmalı");
    sim.property.plots.get_mut(&vacant_pid).unwrap().set_sole_owner(OwnerRef::Absentee(9999), sim.day);
    // Göç tasfiyesini korunumlu kur: bir haneden 500 kuruşu pasif hesaba aktar.
    let donor = (0..sim.homes.len())
        .find(|&h| sim.homes[h].members > 0 && sim.homes[h].coins >= 600)
        .expect("tasfiye fonu verecek hane olmalı");
    sim.homes[donor].coins -= 500;
    sim.property.absentee_accounts.insert(9999, 500);
    let money1 = sim.stats().money_cents;
    assert_eq!(money1, money0, "kurulum aktarımı korunumlu olmalı");
    let r0 = sim.property.stats.remote_listings_opened;
    sim.step_property_weekly();
    assert!(
        sim.property
            .active_listing_for_plot(vacant_pid)
            .is_some_and(|l| l.kind == ListingKind::ForRentHousing),
        "göçmüş malikin boş evi uzaktan kiraya çıkmalı"
    );
    assert_eq!(sim.property.stats.remote_listings_opened, r0 + 1);
    assert!(
        sim.property.stats.vacant_house_weeks_total >= 1,
        "boş konut haftası sayılmalı"
    );
    assert_eq!(
        sim.stats().money_cents,
        money1,
        "mahlûl + uzaktan bakımda 0 kuruş sapma"
    );
    sim.verify_property_invariants()
        .expect("terk edilmiş mülk sonrası sicil değişmezleri geçmeli");
}

#[test]
fn faz3_kapali_kultur_cekim_tuketmez() {
    // Tüm kültür anahtarları kapalıyken haftalık kültür turu RNG tüketmez ve
    // sayaç yazmaz: aynı tohum aynı dünyada kalır.
    let mut a = Sim::new(109);
    let mut b = Sim::new(109);
    a.run_days(30 * DAYS_PER_YEAR);
    for _ in 0..30 * DAYS_PER_YEAR {
        b.run_days(1);
        if b.day % 7 == 0 {
            b.step_culture_weekly();
        }
    }
    assert_eq!(a.stats().money_cents, b.stats().money_cents);
    assert_eq!(a.stats().population, b.stats().population);
    let m = b.culture_metrics();
    assert_eq!((m.learning_events, m.norm_births, m.ritual_attendance, m.ties_n), (0, 0, 0, 0));
}

#[test]
fn faz3_kultur_acik_belirlenimci_ve_parali() {
    // Dört kültür yasası açıkken 5 yıl: bit-bit belirlenimci + tam para korunumu;
    // yanlılık payları öğrenme olayıyla tutarlı sayılır.
    for sw in [LawSwitches::culture_on(), LawSwitches::power_craft_culture_on()] {
        let mut a = Sim::new_with_switches(110, sw);
        let mut b = Sim::new_with_switches(110, sw);
        let money0 = a.stats().money_cents;
        a.run_days(5 * DAYS_PER_YEAR);
        b.run_days(5 * DAYS_PER_YEAR);
        assert_eq!(a.stats().money_cents, money0, "kültür yasaları para yaratmamalı");
        assert_eq!(a.stats().money_cents, b.stats().money_cents);
        assert_eq!(a.stats().population, b.stats().population);
        let m = a.culture_metrics();
        assert_eq!(
            m.bias_success_n + m.bias_prestige_n + m.bias_majority_n + m.bias_kin_n,
            m.learning_events,
            "yanlılık payları öğrenme olayını tutmalı"
        );
    }
}

#[test]
fn faz3_norm_primi_kanit_ve_tavan() {
    use crate::sim::laws::{NORM_HELP, NORM_MARKET, NORM_QUOTA};
    let mut sim = Sim::new(111);
    // Kanıt yokken ("bilinmiyor") katkı sıfırdır.
    assert_eq!(sim.culture_norm_bonus(NORM_MARKET, true, 1.0), 0.0);
    // Kapalı anahtar asla prim üretmez.
    sim.laws.switches.culture_norms = false;
    sim.laws.culture.norms[NORM_MARKET].ew = 10.0;
    sim.laws.culture.norms[NORM_MARKET].e_pos = 9.0;
    sim.laws.culture.norms[NORM_MARKET].bw = 10.0;
    sim.laws.culture.norms[NORM_MARKET].b_pos = 9.0;
    assert_eq!(sim.culture_norm_bonus(NORM_MARKET, true, 1.0), 0.0);
    // Açıkken ve kanıt varken prim ≤ 0,20; caydırma yönü simetriktir.
    sim.laws.switches.culture_norms = true;
    let bonus = sim.culture_norm_bonus(NORM_MARKET, true, 1.0);
    assert!((0.0..=0.20).contains(&bonus) && bonus > 0.0, "prim {bonus}");
    assert_eq!(sim.culture_norm_bonus(NORM_MARKET, false, 1.0), -bonus);
    let _ = (NORM_HELP, NORM_QUOTA);
}


#[test]
fn founding_children_follow_the_mothers_birth_window_and_spacing() {
    for seed in 101..=108 {
        let sim = Sim::new(seed);
        for mother in sim.people.iter().filter(|p| p.sex == Sex::Female) {
            let mut older = None;
            for id in &mother.children {
                let child = &sim.people[sim.index(*id).unwrap()];
                assert!(mother.age_days - child.age_days >= Sim::FIRST_BIRTH_AGE * DAYS_PER_YEAR);
                if let Some(older_age) = older {
                    assert!(older_age >= child.age_days + 2 * DAYS_PER_YEAR);
                }
                older = Some(child.age_days);
            }
        }
    }
}

#[test]
fn denetim_terkedilmis_hane_tarla_irgatligi_ve_meslek_kimligi() {
    let mut sim = Sim::new(7);
    // Bir boş/üyesiz hane senaryosu: tarlası ekili ama coins == 0, members == 0.
    let worker_id = sim.people.iter().find(|p| p.age() >= 18.0 && p.home != 0).unwrap().id;
    let wi = sim.index(worker_id).unwrap();
    sim.people[wi].job = Job::Rest;
    sim.people[wi].law.builder_site = None;
    sim.people[wi].law.active_profession = None;
    let target_home = (0..sim.homes.len())
        .find(|&h| h != sim.people[wi].home && sim.homes[h].members == 0)
        .unwrap();
    sim.homes[target_home].coins = 0;
    sim.homes[target_home].field_id = Some(target_home);
    sim.homes[target_home].crop = 0.50;
    sim.season = 0;
    let money_before_shift = sim.stats().money_cents;

    let empty_craft = std::collections::BTreeSet::new();
    sim.farm_shifts(&empty_craft);
    assert_eq!(sim.homes[target_home].coins, 0);
    assert_eq!(sim.stats().money_cents, money_before_shift);

    // Kişi kartı alanları: home_coins_cents, primary_vocation ve Türkçe PlotKind etiketi.
    sim.run_days(5);
    let some_adult = sim
        .people
        .iter()
        .find(|p| p.age() >= 18.0 && p.home != target_home)
        .unwrap()
        .id;
    let detail = sim.person_detail(some_adult).expect("kişi detayı dönmeli");
    assert!(detail.home_members >= 1);
    for right in &detail.property_rights {
        assert!(!right.contains("(Residential)") && !right.contains("(Field)"));
    }
}

#[test]
fn dogallik_p0_olum_muhasebesi_tutarli_ve_eksik_hucre_na() {
    // Taze dunyada maruziyet yok: e0/q0/TFR NA (None), sifir degil.
    let fresh = Sim::new(101);
    let m0 = fresh.demographic_metrics();
    assert!(m0.life_expectancy_e0.is_none());
    assert!(m0.infant_mortality_q0.is_none());
    assert!(m0.total_fertility_rate.is_none());
    // Kisa kosuda bile neden kodu toplami, yas bandi toplami ve olay sayacini tutar.
    let mut sim = Sim::new(101);
    sim.run_days(30);
    let dem = &sim.laws.demography;
    let by_cause: u64 = dem.deaths_by_cause.iter().sum();
    let by_band: u64 = dem.deaths_by_band.iter().sum();
    assert_eq!(by_cause, by_band, "neden kodu yas bandini tutmali");
    assert_eq!(by_band, sim.events.deaths as u64);
    // 30 gunde kadin-yil < 25 oldugundan TFR henuz NA.
    assert!(sim.demographic_metrics().total_fertility_rate.is_none());
}

#[test]
fn dogallik_p1_rezerv_araligi_ve_asinma_birikimi() {
    let mut sim = Sim::new(102);
    sim.run_days(6 * DAYS_PER_YEAR);
    assert!(!sim.people.is_empty());
    for p in &sim.people {
        assert!(
            (0.0..=1.0).contains(&p.law.health_reserve),
            "rezerv [0,1] disinda: {}",
            p.law.health_reserve
        );
        assert!(p.law.wear >= 0.0, "asinma negatif olamaz");
    }
    // Ayni dunyada yasli kohort genc kohorttan daha yipranmis olur (ortalamada).
    let mut old_sum = 0.0f32;
    let mut old_n = 0u32;
    let mut young_sum = 0.0f32;
    let mut young_n = 0u32;
    for p in &sim.people {
        if p.age() > 40.0 {
            old_sum += p.law.wear;
            old_n += 1;
        } else if (5.0..10.0).contains(&p.age()) {
            young_sum += p.law.wear;
            young_n += 1;
        }
    }
    if old_n > 0 && young_n > 0 {
        assert!(
            old_sum / old_n as f32 > young_sum / young_n as f32,
            "yasli asinma ort ({}) genc orttan ({}) buyuk olmali",
            old_sum / old_n as f32,
            young_sum / young_n as f32
        );
    }
}

#[test]
fn denetim_karsilikli_flort_ve_oyuncu_etkilesim_zaman_asimi() {
    let mut sim = Sim::new(11);
    sim.player.stances.ask_morning = false;
    sim.player.stances.ask_election = false;
    sim.player.stances.ask_marriage = false;
    sim.player.stances.ask_large_loan = false;

    // Kadın karakterler de uygun bekar taliple evlilik sorusu alabilmeli.
    let fi_idx = sim
        .people
        .iter()
        .position(|p| p.sex == Sex::Female && p.age() >= 19.0)
        .unwrap();
    let fid = sim.people[fi_idx].id;
    let fhome = sim.people[fi_idx].home;
    let fage = sim.people[fi_idx].age();
    if let Some(old_sp) = sim.people[fi_idx].spouse.take() {
        if let Some(oi) = sim.index(old_sp) {
            sim.people[oi].spouse = None;
        }
    }
    let mi_idx = sim
        .people
        .iter()
        .position(|q| {
            q.sex == Sex::Male
                && q.home != fhome
                && q.age() >= 19.0
                && (q.age() - fage).abs() <= 10.0
                && !sim.close_kin(&sim.people[fi_idx], q)
        })
        .unwrap();
    let mid = sim.people[mi_idx].id;
    if let Some(old_sp) = sim.people[mi_idx].spouse.take() {
        if let Some(oi) = sim.index(old_sp) {
            sim.people[oi].spouse = None;
        }
    }
    let (fi, mi) = (sim.index(fid).unwrap(), sim.index(mid).unwrap());
    sim.people[fi].needs.health = 0.95;
    sim.people[fi].needs.hunger = 0.05;
    sim.people[mi].needs.health = 0.95;
    sim.people[mi].needs.hunger = 0.05;
    sim.people[fi].trust.insert(mid, 0.70);
    sim.people[mi].trust.insert(fid, 0.70);
    sim.player_possess(fid);
    let prompt = sim.player_prompt();
    let _ = prompt; // derleme ve güvenli erişim
    sim.player_preview_prompt(crate::PromptKind::MarriageProposal);
    let mprompt = sim.player_prompt().expect("kadın karakter için de evlilik teklifi hazırlanmalı");
    assert_eq!(mprompt.kind, crate::PromptKind::MarriageProposal);

    // Uzak etkileşimde zaman aşımı gerçekleşince etkileşim uzaktan çalışmamalı, iptal edilmeli.
    sim.people[fi].tile = sim.map.tile(4, 4);
    sim.people[mi].tile = sim.map.tile(140, 100);
    sim.player_answer_prompt(0, 0);
    assert!(sim.player_interact(mid, crate::InteractKind::Gift));
    let coins_before = sim.people[sim.index(fid).unwrap()].coins;
    for _ in 0..125 {
        sim.tick += 1;
        let _ = (fid, mid);
    }
    // `player_after_step` simüle edilmeden doğrudan pending kontrolü:
    sim.player_after_step();
    assert!(sim.player.pending_interaction.is_none());
    assert_eq!(sim.people[sim.index(fid).unwrap()].coins, coins_before);
}

#[test]
fn dogallik_karsilastirma_kollari_belirlenimci_ve_korunumlu() {
    // Yeni mekanizma ve eski egri/kapilar ayni tohumda belirlenimci calisir;
    // para korunumu iki kolda da bozulmaz (kisa kosu).
    for seed in [101u64, 102] {
        let mut populations = Vec::new();
        for legacy in [false, true] {
            for _ in 0..2 {
                let mut sim = Sim::new(seed);
                let mut sw = LawSwitches::default();
                sw.legacy_mortality_curve = legacy;
                sw.legacy_birth_gates = legacy;
                sim.set_law_switches(sw);
                sim.run_days(2 * DAYS_PER_YEAR);
                let dem = &sim.laws.demography;
                let by_cause: u64 = dem.deaths_by_cause.iter().sum();
                let by_band: u64 = dem.deaths_by_band.iter().sum();
                assert_eq!(by_cause, by_band);
                assert_eq!(by_band, sim.events.deaths as u64);
                populations.push((legacy, sim.people.len(), sim.events.births, sim.events.deaths));
            }
        }
        assert_eq!(populations[0], populations[1], "yeni kol belirlenimli olmali");
        assert_eq!(populations[2], populations[3], "eski kol belirlenimli olmali");
    }
}

#[test]
fn dogallik_p2_gebeliksiz_dogum_yok_ve_kayit_tutarli() {
    // Her canli dogum onceki bir gebelik kaydindan gelir:
    // canli + kayip <= acilan gebelik; bant toplami canliyi tutar.
    let mut sim = Sim::new(103);
    sim.run_days(3 * DAYS_PER_YEAR);
    let dem = &sim.laws.demography;
    assert!(dem.conceptions > 0, "3 yilda hic gebelik acilmadi");
    assert_eq!(
        dem.live_births,
        dem.births_by_mother_band.iter().sum::<u64>()
    );
    assert!(
        dem.live_births + dem.pregnancy_losses <= dem.conceptions,
        "canli+kayip ({}/{}) gebeligi ({}) asamaz",
        dem.live_births,
        dem.pregnancy_losses,
        dem.conceptions
    );
    assert!(
        dem.birth_gate_hits[0] >= dem.conceptions,
        "deneme sayaci gebelikten kucuk olamaz"
    );
    // Kapi sayaçlari davranisa karismaz, yalniz olculur: toplam deneme,
    // kapi takilmalari + zar cekimlerinden olusur.
    let gates: u64 = dem.birth_gate_hits[1..6].iter().sum();
    assert!(dem.birth_gate_hits[0] >= gates);
}

#[test]
fn kronik_turkce_ekler_ve_akce_yazimi() {
    use crate::sim::{akce, ilgi_eki, sayi_yonelme, tr_dec};
    assert_eq!(ilgi_eki("Ergin"), "'in");
    assert_eq!(ilgi_eki("Kaya"), "'nın");
    assert_eq!(ilgi_eki("Koç"), "'un");
    assert_eq!(ilgi_eki("Gül"), "'ün");
    assert_eq!(ilgi_eki("Başar"), "'ın");
    assert_eq!(sayi_yonelme(6), "'ya");
    assert_eq!(sayi_yonelme(20), "'ye");
    assert_eq!(sayi_yonelme(32), "'ye");
    assert_eq!(sayi_yonelme(40), "'a");
    assert_eq!(sayi_yonelme(100), "'e");
    // 1 akçe = 10 kuruş.
    assert_eq!(akce(123_455), "12.345,5");
    assert_eq!(akce(1_200), "120");
    assert_eq!(akce(7), "0,7");
    assert_eq!(tr_dec(0.5, 2), "0,50");
}

#[test]
fn korku_hassasiyeti_ve_cezasizlik_soklari() {
    use crate::sim::personality::{fear_sensitivity, ShockKind};

    let mut sim = Sim::new(42);
    sim.set_law_switches(LawSwitches::town());
    let (calm, timid, bully) = (0usize, 1usize, 2usize);
    sim.people[calm].personality.risk = 0.90;
    sim.people[calm].personality.patience = 0.90;
    sim.people[calm].genome.constitution = 0.90;
    sim.people[timid].personality.risk = 0.10;
    sim.people[timid].personality.patience = 0.10;
    sim.people[timid].genome.constitution = 0.10;

    assert!(fear_sensitivity(&sim.people[timid]) > fear_sensitivity(&sim.people[calm]));

    let ev = sim.power.alloc_event_id();
    let (cid, tid, bid) = (sim.people[calm].id, sim.people[timid].id, sim.people[bully].id);
    sim.record_fear_evidence(ev, cid, bid, 1.0, 0.70);
    sim.record_fear_evidence(ev, tid, bid, 1.0, 0.70);
    assert!(
        sim.power.fear_of(tid, bid) > sim.power.fear_of(cid, bid),
        "kırılgan gözlemci aynı tehditten daha yüksek korku biriktirmeli"
    );

    // Cezasızlık şoku: risk ve hırs artar, uyumluluk ve dürüstlük düşer.
    sim.people[bully].personality.risk = 0.50;
    sim.people[bully].personality.ambition = 0.50;
    sim.people[bully].personality.agreeableness = 0.50;
    sim.people[bully].personality.honesty = 0.50;
    sim.people[bully].genome.risk = 0.50;
    sim.people[bully].genome.ambition = 0.50;
    sim.people[bully].genome.agreeableness = 0.50;
    sim.people[bully].genome.honesty = 0.50;
    sim.apply_personality_shock(bully, ShockKind::Impunity);
    assert!(sim.people[bully].personality.risk > 0.50);
    assert!(sim.people[bully].personality.ambition > 0.50);
    assert!(sim.people[bully].personality.agreeableness < 0.50);
    assert!(sim.people[bully].personality.honesty < 0.50);

    // Şiddet tanıklığı şoku: risk ve sosyallik düşer, bağlılık ve sabır artar.
    sim.people[timid].personality.risk = 0.50;
    sim.people[timid].personality.sociability = 0.50;
    sim.people[timid].personality.devotion = 0.50;
    sim.people[timid].personality.patience = 0.50;
    sim.people[timid].genome.risk = 0.50;
    sim.people[timid].genome.sociability = 0.50;
    sim.people[timid].genome.devotion = 0.50;
    sim.people[timid].genome.patience = 0.50;
    sim.apply_personality_shock(timid, ShockKind::ViolenceWitnessed);
    assert!(sim.people[timid].personality.risk < 0.50);
    assert!(sim.people[timid].personality.sociability < 0.50);
    assert!(sim.people[timid].personality.devotion > 0.50);
    assert!(sim.people[timid].personality.patience > 0.50);
}

#[test]
fn iq_iklim_stokculuk_ve_bosanma_yasalari() {
    let mut sim = Sim::new(19);
    sim.set_law_switches(LawSwitches::town());
    let money0 = sim.total_money_cents();

    // 1. İklim anomalisi verim çarpanları (kurak yaz / sert kış).
    sim.economy.season_anomaly = 1.8;
    assert!(sim.economy.is_drought(1));
    assert!(sim.economy.crop_yield_mul(1) < 0.70);
    assert!((sim.economy.fish_yield_mul(1) - 0.50).abs() < 1e-5);
    sim.economy.season_anomaly = -1.8;
    assert!(sim.economy.is_severe_winter(3));
    assert!((sim.economy.fish_yield_mul(3) - 0.18).abs() < 1e-5);

    // 2. Çocukluk IQ gelişimi: beslenme + okul vs açlık + hastalık.
    let child_ok = sim.people.iter().position(|p| p.age() < 12.0).unwrap();
    sim.people[child_ok].needs.hunger = 0.05;
    sim.people[child_ok].law.illness = 0;
    sim.people[child_ok].law.school_education = 0.40;
    let before_ok = sim.people[child_ok].law.intellect_dev;
    sim.step_child_intellect_development();
    assert!(sim.people[child_ok].law.intellect_dev > before_ok);

    sim.people[child_ok].needs.hunger = 0.60;
    sim.people[child_ok].law.illness = 5;
    sim.people[child_ok].law.school_education = 0.0;
    let before_bad = sim.people[child_ok].law.intellect_dev;
    sim.step_child_intellect_development();
    assert!(sim.people[child_ok].law.intellect_dev < before_bad);

    // 3. Evlilik içi çatışma ve boşanmada para korunumu.
    let a = sim.people.iter().position(|p| p.spouse.is_some()).unwrap();
    let bid = sim.people[a].spouse.unwrap();
    let b = sim.index(bid).unwrap();
    sim.people[a].trust.insert(bid, -0.95);
    sim.people[b].law.reputation = -0.90;
    sim.people[b].law.convictions = 3;
    sim.people[a].personality.devotion = 0.05;
    sim.people[a].personality.agreeableness = 0.05;
    sim.people[a].personality.patience = 0.05;
    // Evlilik içinde hapis: taze utanç. Önce ayrı yaşama, bir yıl barışma olmazsa boşanma.
    sim.people[b].law.jail_until = u64::MAX / 2;
    let (mut saw_separation, mut divorced) = (false, false);
    for _ in 0..400 {
        sim.step_marital_strain();
        let a = sim.index(sim.people[a].id).unwrap();
        saw_separation |= sim.people[a].law.separation.is_some();
        if sim.people[a].spouse.is_none() {
            divorced = true;
            break;
        }
        sim.day += 7;
    }
    assert!(saw_separation, "boşanmadan önce ayrı yaşama dönemi olmalı");
    assert!(divorced, "ağır güvensizlik ve suç sonrası evlilik sonlanabilmeli");
    assert_eq!(sim.total_money_cents(), money0, "boşanmada para korunumu bozulmamalı");
}

/// Gurbet ve boşalan hane yasaları: ayrılanların ve dağılan hanelerin parası donmaz.
#[test]
fn gurbet_parasi_donmaz_ve_para_korunur() {
    // Mülklü hanenin topluca göçü artık yalnız gerçek darlıkta olur (eski gel-git yok); her tohumda
    // kendiliğinden çıkmayabilir. Bu yüzden 10. yılda en kalabalık hane darlığa düşürülüp göç ettirilir.
    let (mut withdrawn, mut remittances) = (0u64, 0u64);
    for seed in [7u64, 1] {
        let mut sim = Sim::new(seed);
        sim.set_law_switches(LawSwitches::town());
        let total = sim.total_money_cents();
        sim.run_days(DAYS_PER_YEAR * 10);
        let h = (0..sim.homes.len()).max_by_key(|&h| (sim.homes[h].members, h)).unwrap();
        sim.homes[h].hardship = 100;
        sim.run_days(DAYS_PER_YEAR * 60);
        assert_eq!(sim.total_money_cents(), total);
        let (st, _, frozen) = sim.diaspora_stats();
        assert!(frozen * 100 < total * 2, "gaip hesaplarda donan para %2'yi aşmamalı: {frozen}");
        // Mirasçısız ölen/ayrılanın parası hazineye geçer; bu nadir kalmalı.
        assert!(st.escheat_cents * 200 < total, "sahipsiz kalan para çok az olmalı: {}", st.escheat_cents);
        withdrawn += st.withdrawn_cents as u64;
        remittances += st.remittances as u64;
    }
    assert!(withdrawn > 0 && remittances > 0, "çekim {withdrawn}, havale {remittances}");
}

/// Yara yasası: hafif yara kapanır; ağır, azmış yara ya kapanır ya ölümle biter (asılı kalmaz).
#[test]
fn kavga_yarasi_iyilesir_ya_da_azar() {
    let mut sim = Sim::new(3);
    let id = sim.people[0].id;
    let by = sim.people[1].id;
    sim.people[0].law.wound = Some(crate::sim::laws::Wound {
        severity: 0.05, peak: 0.05, infected: false, by, weapon: 1, day: 0, tended_by: None,
    });
    for _ in 0..10 {
        sim.step_wounds();
    }
    assert!(sim.index(id).is_none_or(|i| sim.people[i].law.wound.is_none()));
    for k in 0..sim.people.len().min(6) {
        sim.people[k].law.wound = Some(crate::sim::laws::Wound {
            severity: 0.6, peak: 0.6, infected: true, by, weapon: 2, day: 0, tended_by: None,
        });
    }
    for _ in 0..400 {
        sim.step_wounds();
    }
    assert!(sim.people.iter().all(|p| p.law.wound.is_none()));
}

/// Boşanan çift ancak iki yıl geçip güven onarılınca yeniden evlenebilir.
#[test]
fn bosanan_cift_yeniden_evlenme_kosulu() {
    let mut sim = Sim::new(5);
    let other = sim.people[1].id;
    let y = u64::from(DAYS_PER_YEAR);
    sim.people[0].law.divorced.push((other, 10 * y));
    let l = &sim.people[0].law;
    assert!(!l.may_remarry(other, 0.9, 11 * y), "iki yıl dolmadan olmaz");
    assert!(!l.may_remarry(other, 0.1, 13 * y), "güven onarılmadan olmaz");
    assert!(l.may_remarry(other, 0.5, 13 * y));
    assert!(l.may_remarry(other + 1, 0.0, 10 * y), "başkasıyla evlilik serbest");
}

#[test]
fn kasaba_bogasi_ve_mera_kurali_para_korunumlu() {
    use crate::sim::laws::livestock::Species;
    let mut sim = Sim::new(7);
    sim.run_days(3);
    let money = sim.total_money_cents();
    let day = sim.day;
    // Bütün damızlık boğalar gitsin; inekler kalsın.
    sim.livestock.animals.retain(|a| !a.is_bull(day));
    let cows = sim.livestock.animals.iter().filter(|a| a.species == Species::Cattle && a.female).count();
    assert!(cows >= 2);
    let take = sim.homes[0].coins.min(50_000);
    sim.homes[0].coins -= take;
    sim.laws.stats.treasury_cents += take;
    let paid = sim.communal_bull(1.0);
    assert!(paid > 0, "boğasız kasabada meclis boğa almalı");
    assert_eq!(sim.livestock.animals.iter().filter(|a| a.is_bull(day)).count(), 1);
    // Boğa bir hanenin ahırında (kasaba malı değil) durur.
    assert!(sim.livestock.animals.iter().any(|a| a.is_bull(day) && a.owner != 0));
    assert_eq!(sim.communal_bull(1.0), 0, "boğa varken ikinci boğa alınmaz");
    assert_eq!(sim.total_money_cents(), money);

    // Mera düzeni: resim ya da sürü sınırı konur, büyük sürü sahipleri küser.
    sim.impose_pasture_rule();
    assert!(sim.livestock.stint || sim.livestock.grazing_fee > 0);
    assert_eq!(sim.livestock.rule_changes, 1);
    assert_eq!(sim.total_money_cents(), money);
}

#[test]
fn cayir_kasabayla_buyur_ve_sahipsiz_parsel_doner() {
    let mut sim = Sim::new(3);
    sim.run_days(3);
    let money = sim.total_money_cents();
    sim.step_meadows();
    let n0 = sim.livestock.meadows.len();
    assert!(n0 >= 4);
    // Ölü bir hane kimliğine ait parsel yaz başında kasabaya döner.
    sim.livestock.meadows[0].owner = 999_999;
    sim.day += u64::from(DAYS_PER_SEASON) - sim.day % u64::from(DAYS_PER_YEAR);
    sim.step_meadows();
    assert!(sim.livestock.meadows.iter().all(|m| m.owner != 999_999));
    // Yeni haneler gelince parsel sayısı artar.
    for h in 16..sim.homes.len() {
        let p = sim.person(h, Sex::Male, 28, h % SURNAMES.len());
        sim.people.push(p);
    }
    sim.recount();
    sim.step_meadows();
    assert!(sim.livestock.meadows.len() >= n0);
    assert_eq!(sim.total_money_cents(), money);
}

#[test]
fn ev_malzemesi_ayri_yiginda_birikir_ve_buyutme_para_korunumlu() {
    let mut sim = Sim::new(19);
    sim.run_days(4);
    let money = sim.total_money_cents();
    let hi = (0..sim.homes.len()).find(|&h| sim.homes[h].members > 0).unwrap();
    let level = sim.homes[hi].house_level;
    assert!(level >= 2);
    // Hane büyütmeye karar vermiş: hedef odun/taş, ambarında fazlası var.
    sim.homes[hi].dwell_wood = 18.0;
    sim.homes[hi].dwell_stone = 12.0;
    sim.homes[hi].stock[Good::Wood] += 40.0;
    sim.homes[hi].stock[Good::Stone] += 30.0;
    sim.step_dwellings();
    let store = sim.homes[hi].dwell_store;
    assert!(store[0] > 0.0 && store[0] <= 18.0 + 1e-4, "odun ayrı yığına geçmeli: {store:?}");
    assert!(store[1] > 0.0 && store[1] <= 12.0 + 1e-4);
    // Yığın ocakta yanmaz: stokta odun sıfırlansa da yığın durur.
    sim.homes[hi].stock[Good::Wood] = 0.0;
    sim.step_dwellings();
    assert!(sim.homes[hi].dwell_store[0] >= store[0] - 1e-4);
    assert_eq!(sim.total_money_cents(), money);
}

#[test]
fn karaborsa_reddi_lotu_baska_aliciya_kapatmaz_ve_narh_belirlenimci() {
    let run = |seed| {
        let mut sim = Sim::new(seed);
        sim.run_days(240);
        (sim.laws.narh_stats.imposed, sim.laws.narh_stats.narh_days, sim.economy.price)
    };
    let (a, b) = (run(11), run(11));
    assert_eq!(a.0, b.0);
    assert_eq!(a.1, b.1);
    assert_eq!(a.2, b.2);
}

#[test]
fn gebelik_es_zamanli_anne_olumu_ve_biyolojik_baba_korunur() {
    let mut sim = Sim::new(7);
    let females: Vec<usize> = sim
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.sex == Sex::Female && p.spouse.is_some())
        .map(|(i, _)| i)
        .take(2)
        .collect();
    assert_eq!(females.len(), 2);
    let (m1_idx, m2_idx) = (females[0], females[1]);
    let m1_id = sim.people[m1_idx].id;
    let m2_id = sim.people[m2_idx].id;
    let bio_fid = sim.people[m2_idx].spouse.unwrap();
    let bio_fi = sim.index(bio_fid).unwrap();
    let mut bio_genome = sim.people[bio_fi].genome;
    bio_genome.agreeableness = 0.99;
    sim.people[bio_fi].genome = bio_genome;

    sim.day = 100;
    // M1 yüksek ölüm riski altında, M2 ise biyolojik babası başka biriyle değiştirilmiş gebelikte.
    sim.people[m1_idx].needs.health = 0.05;
    sim.people[m1_idx].law.health_reserve = 0.0;
    sim.people[m1_idx].age_days = 42 * DAYS_PER_YEAR;
    sim.people[m1_idx].law.gestation_due = Some(100);
    sim.people[m1_idx].law.gestation_start = Some(55);

    sim.people[m2_idx].law.gestation_due = Some(100);
    sim.people[m2_idx].law.gestation_start = Some(55);
    sim.people[m2_idx].law.gestation_father_id = Some(bio_fid);
    sim.people[m2_idx].law.gestation_father_genome = Some(bio_genome);
    // Gebelik sırasında M2 başka bir kişiyle evlenmiş olsun; biyolojik baba yine de bio_fid kalmalı.
    let step_fid = sim
        .people
        .iter()
        .find(|p| p.sex == Sex::Male && p.id != bio_fid)
        .unwrap()
        .id;
    sim.people[m2_idx].spouse = Some(step_fid);

    // İlk anneyi doğrudan doğumda öldür ve ardından ikinci annenin aynı gün çözülmesini sına.
    let m1_home = sim.people[m1_idx].home;
    sim.kill_person_clean(m1_idx, "doğum sırasında");
    assert!(sim.index(m1_id).is_none());
    let _ = m1_home;

    sim.births_natural();
    let m2_now = sim.index(m2_id).unwrap();
    assert!(
        sim.people[m2_now].law.gestation_due.is_none(),
        "ikinci annenin gebeliği atlanmamalı"
    );
    if let Some(&baby_id) = sim.people[m2_now].children.last() {
        let ped = sim.pedigree.get(&baby_id).copied().unwrap();
        assert_eq!(ped[0], m2_id);
        assert_eq!(ped[1], bio_fid, "yeni eşe değil biyolojik babaya yazılmalı");
    }
}

#[test]
fn dis_doluluk_256_uzeri_tasmaz_ve_sifir_rezerv_sifirlanmaz() {
    let mut sim = Sim::new(1);
    let t = sim.market;
    for k in 0..260u32 {
        let mut p = sim.person(0, Sex::Male, 25, 0);
        p.id = 90_000 + k;
        p.tile = t;
        p.indoors = false;
        p.going = None;
        sim.people.push(p);
    }
    let occ = sim.build_outdoor_occupancy();
    assert!(occ.get(&t).copied().unwrap_or(0) >= 260);

    // Gerçekten tükenmiş health_reserve (0.0) health_reserve_init=true iken 1.0'a zıplamamalı.
    let mut depleted = sim.person(0, Sex::Male, 25, 0);
    depleted.law.health_reserve = 0.0;
    depleted.law.health_reserve_init = true;
    depleted.needs.hunger = 0.95;
    depleted.needs.warmth = 0.0;
    let _ = Sim::natural_death_roll(&mut depleted, 3, false, false, false, 0.0, 0.0, 1.0);
    assert!(
        depleted.law.health_reserve < 0.2,
        "tükenmiş rezerv 1.0 sayılmamalı: {}",
        depleted.law.health_reserve
    );
}

#[test]
fn payli_mulkiyet_uc_hissedar_satinalim_ve_goc_korunur() {
    use crate::types::{OwnerRef, PlotKind};

    let mut sim = Sim::new(42);

    // 3 kardeş / ortaklı arsa bul veya oluştur: %50, %30, %20.
    let ahmet = sim.people[0].id;
    let mehmet = sim.people[1].id;
    let hasan = sim.people[2].id;
    let pid = sim
        .property
        .plots
        .values()
        .find(|p| !p.archived && !p.common_access && p.kind == PlotKind::Field)
        .map(|p| p.id)
        .expect("en az bir tarla parseli olmalı");

    sim.homes[sim.people[0].home].coins = 500_000;
    let total0 = sim.total_money_cents();
    {
        let plot = sim.property.plots.get_mut(&pid).expect("parsel var");
        plot.set_co_owners(
            vec![
                (OwnerRef::Person(ahmet), 5000),
                (OwnerRef::Person(mehmet), 3000),
                (OwnerRef::Person(hasan), 2000),
            ],
            sim.day,
        );
        plot.transfer_lock_until = sim.day;
    }

    // 1. satın alım: Ahmet yalnız Mehmet'in %30 payını alır; Hasan'ın %20 payı korunur.
    sim.step_private_property_market();
    let plot_after_1 = &sim.property.plots[&pid];
    assert_eq!(plot_after_1.shares.len(), 2, "3. ortak Hasan korunmalı");
    assert!(
        plot_after_1.shares.contains(&(OwnerRef::Person(ahmet), 8000)),
        "Ahmet payı %80 olmalı: {:?}",
        plot_after_1.shares
    );
    assert!(
        plot_after_1.shares.contains(&(OwnerRef::Person(hasan), 2000)),
        "Hasan payı %20 kalmalı: {:?}",
        plot_after_1.shares
    );
    assert_eq!(sim.total_money_cents(), total0);

    // 2. satın alım: kilidi kaldırınca Ahmet kalan %20 payı da alır ve tek malik olur.
    sim.property.plots.get_mut(&pid).unwrap().transfer_lock_until = sim.day;
    sim.step_private_property_market();
    let plot_after_2 = &sim.property.plots[&pid];
    assert!(!plot_after_2.is_co_owned());
    assert_eq!(plot_after_2.owner, OwnerRef::Person(ahmet));
    assert_eq!(sim.total_money_cents(), total0);

    // Göçte 4 senaryo:
    // (a) Yalnız tek malik göçerse Absentee + satış ilanı açılır.
    // (b) Paylı mülkiyette biri göçer, diğeri kalırsa kalanın payı korunur ve zorunlu bütün satış açılmaz.
    // (c) Paylı mülkiyette herkes göçerse tüm paylar Absentee olur ve satış ilanı açılır.
    // (d) Kimse göçmeyen tapu dokunulmaz kalır.
    let all_pids: Vec<_> = sim
        .property
        .plots
        .values()
        .filter(|p| !p.archived && !p.common_access && p.id != pid)
        .map(|p| p.id)
        .collect();
    let p_sole = all_pids[0];
    let p_mixed = all_pids[1];
    let p_all_leave = all_pids[2];
    let p_stay = all_pids[3];

    let d0 = sim.people[3].id;
    let d1 = sim.people[4].id;
    let s0 = sim.people[5].id;
    sim.property.listings.clear();
    sim.property.contracts.clear();
    sim.property.plots.get_mut(&p_sole).unwrap().set_sole_owner(OwnerRef::Person(d0), sim.day);
    sim.property.plots.get_mut(&p_mixed).unwrap().set_co_owners(
        vec![(OwnerRef::Person(d0), 6000), (OwnerRef::Person(s0), 4000)],
        sim.day,
    );
    sim.property.plots.get_mut(&p_all_leave).unwrap().set_co_owners(
        vec![(OwnerRef::Person(d0), 5000), (OwnerRef::Person(d1), 5000)],
        sim.day,
    );
    sim.property.plots.get_mut(&p_stay).unwrap().set_sole_owner(OwnerRef::Person(s0), sim.day);

    sim.handle_emigrant_property(&[d0, d1], &[]);

    assert!(matches!(sim.property.plots[&p_sole].owner, OwnerRef::Absentee(_)));
    assert!(sim.property.active_listing_for_plot(p_sole).is_some());

    let mixed = &sim.property.plots[&p_mixed];
    assert!(mixed.is_co_owned(), "kalan ortak S0 paylı mülkiyette kalmalı");
    assert!(mixed.shares.contains(&(OwnerRef::Person(s0), 4000)));
    assert!(mixed.shares.iter().any(|&(o, b)| matches!(o, OwnerRef::Absentee(_)) && b == 6000));
    assert!(sim.property.active_listing_for_plot(p_mixed).is_none());

    let all_left = &sim.property.plots[&p_all_leave];
    assert!(all_left.shares.iter().all(|&(o, _)| matches!(o, OwnerRef::Absentee(_))));
    assert!(sim.property.active_listing_for_plot(p_all_leave).is_some());

    assert_eq!(sim.property.plots[&p_stay].owner, OwnerRef::Person(s0));
    assert!(sim.property.active_listing_for_plot(p_stay).is_none());
    assert_eq!(sim.total_money_cents(), total0);
}

#[test]
fn cayir_iki_asama_siradan_bagimsiz_ve_sur_iptali_geri_alinir() {
    let mut sim_a = Sim::new(77);
    let mut sim_b = Sim::new(77);

    // Aynı çayırlarda sıra ters çevrilse bile sahibi olan çayır önce sahibine atanmalı.
    if sim_a.livestock.meadows.len() >= 2 && sim_a.homes.len() >= 2 {
        let h0 = sim_a.homes[0].house_id;
        let h1 = sim_a.homes[1].house_id;
        for sim in [&mut sim_a, &mut sim_b] {
            sim.livestock.animals.clear();
            let cattle = |id, owner| crate::sim::laws::livestock::Animal {
                id,
                species: crate::sim::laws::livestock::Species::Cattle,
                owner,
                female: true,
                born: 0,
                cond: 0.9,
                due: 0,
                last_birth: 0,
                lact_until: 0,
                young_until: 0,
                disease: 0,
                sick_until: 0,
                immune: [0; 3],
                castrated: false,
                trained: 0.0,
                for_sale: false,
                listed_day: 0,
                name: 0,
            };
            sim.livestock.animals.push(cattle(90_001, h0));
            sim.livestock.animals.push(cattle(90_002, h0));
            sim.livestock.animals.push(cattle(90_003, h1));
            sim.livestock.animals.push(cattle(90_004, h1));
            sim.livestock.animals.push(cattle(90_005, h1));
            sim.homes[0].coins = 100_000;
            sim.homes[1].coins = 100_000;
            sim.homes[1].stock[crate::economy::Good::Hay] = 0.0;
        }
        sim_a.livestock.meadows.truncate(2);
        sim_b.livestock.meadows.truncate(2);
        sim_a.livestock.meadows[0].owner = 0;
        sim_a.livestock.meadows[1].owner = h0;
        sim_b.livestock.meadows[0].owner = h0;
        sim_b.livestock.meadows[1].owner = 0;

        sim_a.assign_meadows();
        sim_b.assign_meadows();
        assert_eq!(sim_a.livestock.meadows[1].user, h0);
        assert_eq!(sim_b.livestock.meadows[0].user, h0);
        assert_eq!(sim_a.livestock.meadows[0].user, sim_b.livestock.meadows[1].user);
    }

    // Kısmen uygulanmış sur şantiyesi iptal edildiğinde harita karoları temizlenmeli.
    let tiles: Vec<(Tile, bool)> = sim_a
        .map
        .ground
        .iter()
        .enumerate()
        .filter(|(_, g)| **g == crate::types::Ground::Grass)
        .take(3)
        .map(|(idx, _)| (idx as Tile, false))
        .collect();
    if tiles.len() == 3 {
        sim_a.map.apply_wall_segment(&tiles, &[]);
        sim_a.map.revert_wall_segment(&tiles);
        for &(t, _) in &tiles {
            assert_eq!(sim_a.map.ground[t as usize], crate::types::Ground::Grass);
        }
    }

    // Ev bakımsızlıktan çöktüğü yıl aynı günde eski basamaktan büyütme şantiyesi açmamalı.
    sim_a.homes[0].house_level = 3;
    sim_a.homes[0].house_neglect = 2;
    sim_a.homes[0].stock[crate::economy::Good::Wood] = 0.0;
    sim_a.homes[0].stock[crate::economy::Good::Stone] = 0.0;
    sim_a.homes[0].dwell_store = [0.0; 2];
    sim_a.homes[0].coins = 200_000;
    for h in 1..sim_a.homes.len() {
        sim_a.homes[h].stock[crate::economy::Good::Stone] = 0.0;
    }
    sim_a.day = 3; // hi=0 yıllık kontrol günü (3 + 0 % span)
    sim_a.constructions.clear();
    sim_a.yearly_dwellings();
    assert_eq!(sim_a.homes[0].house_level, 2);
    assert!(
        !sim_a.home_has_active_site(0),
        "çökme günü hemen eski basamaktan büyütme açılmamalı"
    );
}

#[test]
fn kronik_donum_noktalari_256_sonrasi_korunur_ve_aile_defteri_olaylari_toplar() {
    let mut sim = Sim::new(19);
    let pid = sim.people[0].id;
    let lid = sim.people[0].lineage_id;
    let pname = sim.people[0].name.clone();
    let other = sim.people[1].id;

    // 1. olay: evlilik + tapu + ev olayı kaydet; sonra 300 ilgisiz olay ekleyerek 256 kuyruğunu taşır.
    sim.chronicle
        .record_actors(5, vec![pid, other], format_args!("{pname} ile {} evlendi.", sim.people[1].name));
    sim.chronicle.record_actors(
        6,
        vec![pid],
        format_args!("{pname} hanesi özel satışla 12,0 akçeye parsel satın aldı."),
    );
    sim.chronicle.record_actors(
        7,
        vec![pid],
        format_args!("Bakımsız kalan {pname}{} evinin bir bölümü çöktü; ev artık iki göz kerpiç.", crate::sim::ilgi_eki(&pname)),
    );
    for k in 0..300u64 {
        sim.chronicle
            .record(10 + k, format_args!("Hava durgun ve pazar olağan geçti ({k})."));
    }
    assert!(sim.chronicle_entries_tail(256).len() == 256);

    // Kalıcı dönüm noktaları 256'dan sonra bile Aile Defteri ve hikâye eleği tarafından görülmeli.
    let ledger = sim.family_ledger(lid);
    assert!(!ledger.family_events.is_empty(), "aile olayı 256 sonrasında da kalmalı");
    assert!(!ledger.title_events.is_empty(), "tapu olayı 256 sonrasında da kalmalı");
    assert!(!ledger.building_events.is_empty(), "konut olayı 256 sonrasında da kalmalı");
    assert!(!ledger.causal_drivers.is_empty(), "gerçek nedensellik özeti üretilmeli");
    let why = sim.explain(6, &format!("{pname} hanesi özel satışla 12,0 akçeye parsel satın aldı."));
    assert!(!why.is_empty(), "why.rs eski dönüm noktasını da açıklayabilmeli");
}

#[test]
fn aile_defteri_soyadi_noktalama_sinirinda_eslesir() {
    let mut sim = Sim::new(23);
    let lid = sim.people[0].lineage_id;
    let surname = sim.family_ledger(lid).surname;

    // Aktör kimliği olmadan yalnızca metinde kesme işareti ve nokta ile geçen soyadı kayıtları.
    sim.chronicle.record(
        15,
        format_args!("Eski Ali {surname}'in evi çöktü."),
    );
    sim.chronicle.record(
        16,
        format_args!("Parsel tapu devri: Ali {surname}."),
    );
    // Benzer ön ek içeren başka bir kelime yanlış eşleşmemeli ("Ak" != "Akşam").
    sim.chronicle.record(
        17,
        format_args!("{surname}başı meydanında baraka kaldırıldı."),
    );

    let ledger = sim.family_ledger(lid);
    assert!(
        ledger.building_events.iter().any(|e| e.text.contains("evi çöktü")),
        "kesme işaretli soyadı ev olayı eşleşmeli: {:?}",
        ledger.building_events
    );
    assert!(
        ledger.title_events.iter().any(|e| e.text.contains("tapu devri")),
        "nokta ile biten soyadı tapu olayı eşleşmeli: {:?}",
        ledger.title_events
    );
    assert!(
        !ledger.building_events.iter().any(|e| e.text.contains("başı meydanında")),
        "bütünleşik kelimelerdeki sahte soyadı eşleşmemeli: {:?}",
        ledger.building_events
    );
}

#[test]
fn admin_immigrant_uses_real_person_ids_home_cash_and_genome() {
    use crate::admin::{AdminCommand, AdminMember};
    use crate::person::Genome;
    let mut sim = Sim::new(7843282);
    let home = (0..sim.homes.len())
        .find(|&h| sim.is_available_for_new_home(h) && sim.homes[h].capacity >= 3)
        .expect("test kurulumunda boş hane olmalı");
    let before = sim.external_coins;
    let genome = Genome {
        generosity: 0.3, risk: 0.4, patience: 0.55, grudges: 0.25,
        honesty: 0.8, diligence: 0.7, sociability: 0.6, curiosity: 0.9,
        ambition: 0.4, agreeableness: 0.65, devotion: 0.75,
        constitution: 0.5, intellect: 0.7,
    };
    let cmd = AdminCommand::Immigrate {
        household_name: "Kaya".into(), wealth_cents: 12345,
        members: vec![
            AdminMember { name: "Anne Kaya".into(), age: 38, sex: Sex::Female, genome: Some(genome) },
            AdminMember { name: "Baba Kaya".into(), age: 41, sex: Sex::Male, genome: None },
            AdminMember { name: "Çocuk Kaya".into(), age: 9, sex: Sex::Male, genome: None },
        ],
    };
    sim.admin_apply(&cmd).expect("geçerli aile eklenmeli");
    assert_eq!(sim.external_coins, before - 12345);
    let people: Vec<_> = sim.people.iter().filter(|p| p.name.ends_with("Kaya")).collect();
    assert_eq!(people.len(), 3);
    assert!(people.iter().all(|p| p.home == home));
    assert_eq!(sim.homes[home].members, 3);
    assert_eq!(&sim.homes[home].coins, &12345);
    assert_eq!(people[0].genome, genome);
    let child = people.iter().find(|p| p.name == "Çocuk Kaya").unwrap();
    assert_eq!(child.parents, Some([people[0].id, people[1].id]));
    assert!(people[0].children.contains(&child.id));
    assert!(people[1].children.contains(&child.id));
    assert_eq!(sim.pedigree[&child.id], [people[0].id, people[1].id]);
}

#[test]
fn admin_ozel_soyad_hane_adinda_ve_yeni_doganda_kalir() {
    use crate::admin::{AdminCommand, AdminMember};
    let mut sim = Sim::new(7843282);
    let cmd = AdminCommand::Immigrate {
        household_name: "Deha".into(), wealth_cents: 1000,
        members: vec![
            AdminMember { name: "Kerem Deha".into(), age: 30, sex: Sex::Male, genome: None },
            AdminMember { name: "Lale Deha".into(), age: 28, sex: Sex::Female, genome: None },
        ],
    };
    sim.admin_apply(&cmd).expect("aile eklenmeli");
    let kerem = sim.people.iter().find(|p| p.name == "Kerem Deha").unwrap();
    let (home, surname) = (kerem.home, kerem.surname);
    assert!(surname >= SURNAMES.len(), "listede olmayan ad özel soyad olmalı");
    assert_eq!(sim.surname_text(surname), "Deha");
    assert_eq!(sim.household_name(home), "Deha hanesi");
    // Bu soyda doğan çocuk da Deha soyadını alır; kayıt gidiş-dönüşünde soyad korunur.
    let baby = sim.person(home, Sex::Female, 0, surname);
    assert!(baby.name.ends_with(" Deha"), "{}", baby.name);
    let back: Sim = serde_json::from_str(&serde_json::to_string(&sim).unwrap()).unwrap();
    assert_eq!(back.household_name(home), "Deha hanesi");
    // Aynı ad ikinci kez gelirse aynı soyad dizini kullanılır.
    let again = AdminCommand::Immigrate {
        household_name: "Deha hanesi".into(), wealth_cents: 0,
        members: vec![AdminMember { name: "Nur Deha".into(), age: 40, sex: Sex::Female, genome: None }],
    };
    sim.admin_apply(&again).expect("ikinci aile");
    let nur = sim.people.iter().find(|p| p.name == "Nur Deha").unwrap();
    assert_eq!(nur.surname, surname);
}

#[test]
fn admin_weather_expires_and_restores_natural_climate() {
    use crate::admin::AdminCommand;
    let mut sim = Sim::new(7843282);
    sim.day = 5;
    sim.update_weather();
    let natural = sim.economy.season_anomaly;
    sim.admin_apply(&AdminCommand::Weather { weather: Some(Weather::Snow), temperature: -12, days: 2 }).unwrap();
    sim.update_weather();
    assert_eq!(sim.weather, Weather::Snow);
    assert!(sim.economy.season_anomaly < natural);
    sim.day = 8;
    sim.update_weather();
    assert!(sim.admin_weather.is_none());
    assert_eq!(sim.economy.season_anomaly, natural);
}

#[test]
fn dul_ebeveyn_cocugunu_yeni_ocaga_goturur() {
    let mut sim = Sim::new(7);
    let a = sim.people.len();
    evlilik_adayi(&mut sim, 16, Sex::Female, 0);
    evlilik_adayi(&mut sim, 18, Sex::Male, 1);
    // Damadın aynı evde yaşayan 3 yaşında çocuğu var; öteki ebeveyni yok (dul).
    let child = sim.person(18, Sex::Female, 3, 1);
    let cid = child.id;
    let groom_id = sim.people[a + 1].id;
    sim.people.push(child);
    let ci = sim.people.len() - 1;
    sim.people[ci].parents = Some([groom_id, 999_999]);
    sim.people[a + 1].children.push(cid);
    sim.recount();
    let (x, z) = (sim.people[a].id, groom_id);
    sim.people[a].trust.insert(z, 1.);
    sim.people[a + 1].trust.insert(x, 1.);
    sim.marriages();
    assert_eq!(sim.people[a].spouse, Some(z));
    let groom_home = sim.people[a + 1].home;
    let ci = sim.index(cid).unwrap();
    assert_eq!(sim.people[ci].home, groom_home, "çocuk babasıyla aynı ocakta kalmalı");
}

#[test]
fn yalniz_kalan_cocuk_akrabanin_yanina_alinir() {
    let mut sim = Sim::new(7);
    // Boş bir eve yalnız bir çocuk koy; nenesi başka bir evde yaşasın.
    let empty = (0..sim.homes.len()).find(|&h| sim.homes[h].members == 0).unwrap();
    let granny_i = sim.people.iter().position(|p| p.age() > 40.0 && sim.homes[p.home].members < 6).unwrap();
    let granny_id = sim.people[granny_i].id;
    let granny_home = sim.people[granny_i].home;
    let parent = sim.person(granny_home, Sex::Male, 30, 0);
    let parent_id = parent.id;
    sim.pedigree.insert(parent_id, [granny_id, 999_998]);
    let mut child = sim.person(empty, Sex::Male, 6, 0);
    child.parents = Some([parent_id, 999_997]);
    let cid = child.id;
    sim.people.push(child);
    sim.homes[empty].coins = 1234;
    sim.recount();
    let before = sim.homes[granny_home].coins;
    sim.foster_lone_children();
    let ci = sim.index(cid).unwrap();
    assert_eq!(sim.people[ci].home, granny_home, "çocuk akrabasının evine geçmeli");
    assert_eq!(sim.homes[granny_home].coins, before + 1234, "ocağın kesesi çocukla gider");
    assert!(sim.chronicle_tail(1)[0].contains("akrabası"));
}

#[test]
fn es_olunce_dul_yasi_evliligi_bekletir() {
    let mut sim = Sim::new(7);
    let a = sim.people.len();
    evlilik_adayi(&mut sim, 16, Sex::Female, 0);
    evlilik_adayi(&mut sim, 18, Sex::Male, 1);
    let (x, z) = (sim.people[a].id, sim.people[a + 1].id);
    sim.people[a].trust.insert(z, 1.);
    sim.people[a + 1].trust.insert(x, 1.);
    sim.people[a].law.widowed_until = sim.day + 20;
    sim.marriages();
    assert_eq!(sim.people[a].spouse, None, "dul yası bitmeden evlenilmez");
    sim.day += 21;
    sim.people[a].law.widowed_until = sim.day - 1;
    sim.marriages();
    assert_eq!(sim.people[a].spouse, Some(z));
    // Süre kişiden ve koşuldan doğar: bağlılık uzatır, küçük çocuk kısaltır.
    let i = a + 1;
    sim.people[i].law.married_day = sim.day.saturating_sub(15 * u64::from(DAYS_PER_YEAR));
    sim.people[i].personality.devotion = 1.0;
    let long = sim.widow_mourning_days(i);
    sim.people[i].personality.devotion = 0.0;
    let short = sim.widow_mourning_days(i);
    assert!(long > short && (6..=42).contains(&long) && short >= 6);
}

#[test]
fn muhtar_kamu_kadrosunu_birakir() {
    let mut sim = Sim::new(7);
    let mid = sim.people[0].id;
    sim.laws.services.teacher = Some(mid);
    sim.laws.services.healer = Some(mid);
    sim.laws.stats.mayor_id = Some(mid);
    sim.review_service_posts();
    assert_ne!(sim.laws.services.teacher, Some(mid));
    assert_ne!(sim.laws.services.healer, Some(mid));
}

#[test]
fn vekil_muhtar_da_kamu_kadrosunu_birakir() {
    // Muhtar ölünce meclisten geçen vekil, sabah denetimini beklemeden kadrosunu bırakır.
    let mut sim = Sim::new(7);
    sim.open_day(); // İlk seçim ve meclis oluşsun.
    let old = sim.people[0].id;
    let heir = sim.people[1].id;
    sim.laws.stats.mayor_id = Some(old);
    let platform = sim.laws.council.first().map(|(_, p)| p.clone()).expect("meclis");
    sim.laws.council = vec![(heir, platform)];
    sim.laws.services.healer = Some(heir);
    sim.forget_residents(&[old]);
    assert_eq!(sim.laws.stats.mayor_id, Some(heir));
    assert_eq!(sim.laws.services.healer, None);
}

#[test]
fn kirilganlik_ileri_asinmada_olumu_hizlandirir() {
    // Aynı kişi: aşınma 0,39 (≈80 yaş) ve 0,60 (≈100 yaş) — yıllık risk belirgin büyümeli.
    let f = |w: f32| 0.00002 + 0.006 * w.powf(1.6) + 0.0004 * (9.0 * (w - 0.40)).exp();
    let year = |w: f32| 1.0 - (1.0 - f(w)).powi(DAYS_PER_YEAR as i32);
    assert!((0.05..0.12).contains(&year(0.39)), "{}", year(0.39));
    assert!(year(0.60) > 0.22, "{}", year(0.60));
}

#[test]
fn bolge_iyiyken_ve_kasaba_kotuyken_goc_gelmez() {
    let mut sim = Sim::new(7);
    for _ in 0..(3 * crate::TICKS_PER_YEAR) {
        sim.step();
    }
    sim.region.wage = 1.35;
    sim.economy.wage_multiplier = 0.82;
    let bad = sim.town_pull();
    assert!(bad.youth() < 0.0 && bad.family() < 0.0, "{bad:?}");
    sim.region.wage = 0.6;
    sim.economy.wage_multiplier = 1.4;
    let good = sim.town_pull();
    assert!(good.income_gap > bad.income_gap + 0.8 && good.push > 0.9, "{good:?}");
}

#[test]
fn kamu_ucreti_is_gunu_degerine_baglidir() {
    // Ücret sabit değil: çarpan × kasabanın yıllık ölçülen iş günü değeri; beceri primi ~1,5.
    let mut sim = Sim::new(7);
    sim.laws.services.labor_day_ref = 40.0;
    assert_eq!(sim.public_pay(1.5), 60);
    assert_eq!(sim.public_pay(1.0), 40);
    // İki yıl koşunca dayanak gerçekleşen üretimden ölçülür (başlangıç değerinden ayrılır).
    let mut sim = Sim::new(7);
    for _ in 0..(2 * crate::TICKS_PER_YEAR + u64::from(crate::TICKS_PER_DAY)) {
        sim.step();
    }
    let r = sim.laws.services.labor_day_ref;
    println!("iş günü dayanağı {r:.1} kuruş");
    assert!(r > 0.0 && (r - super::laws::services::LABOR_DAY_REF_START).abs() > 0.01, "{r}");
}


#[test]
fn yeni_dogana_yasayan_biriyle_ayni_ad_konmaz() {
    let mut sim = Sim::new(77);
    let surname = sim.people[0].surname;
    for k in 0..20 {
        let sex = if k % 2 == 0 { Sex::Male } else { Sex::Female };
        let p = sim.person(0, sex, 0, surname);
        sim.people.push(p);
    }
    let mut names: Vec<&str> = sim.people.iter().map(|p| p.name.as_str()).collect();
    let n = names.len();
    names.sort_unstable();
    names.dedup();
    assert_eq!(names.len(), n, "aynı tam adı taşıyan iki yaşayan kişi olmamalı");
}

#[test]
fn yillik_kayit_defteri_birikimli_ve_parayi_degistirmez() {
    let mut sim = Sim::new_with_switches(91, crate::LawSwitches::town());
    let money0 = sim.stats().money_cents;
    sim.run_days(3 * crate::DAYS_PER_YEAR + 1);
    assert_eq!(sim.stats().money_cents, money0, "kayıt defteri para yaratmamalı");
    let book = sim.record_book();
    let years: Vec<u32> = book.years.iter().map(|y| y.year).collect();
    assert_eq!(years, vec![0, 1, 2, 3]);
    let first = &book.years[1];
    let last = &book.years[3];
    let mut checked = 0;
    for r in &last.rows {
        assert!(r.worth >= r.cash);
        assert!(book.names.contains_key(&r.id));
        if let Some(prev) = first.rows.iter().find(|p| p.id == r.id) {
            for k in [0, 1, 2, 3, 5, 8, 9] {
                assert!(r.counters[k] >= prev.counters[k], "sayaç {k} geri gitmemeli");
            }
            checked += 1;
        }
    }
    assert!(checked > 20);
    assert!(last.rows.iter().any(|r| r.counters[crate::sim::records::COUNTER_WORK_DAYS] > 0));
}

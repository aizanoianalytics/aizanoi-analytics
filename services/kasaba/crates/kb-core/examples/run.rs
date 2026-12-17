use kb_core::{Sim, DAYS_PER_YEAR};

fn run() -> Result<(), String> {
    let (mut seed, mut years) = (1_u64, 20_u32);
    let mut args = std::env::args().skip(1);
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--seed" => {
                seed = args
                    .next()
                    .and_then(|s| s.parse().ok())
                    .ok_or("Geçersiz --seed")?
            }
            "--years" => {
                years = args
                    .next()
                    .and_then(|s| s.parse().ok())
                    .ok_or("Geçersiz --years")?
            }
            "--help" | "-h" => {
                println!("run [--seed TOHUM] [--years YIL]");
                return Ok(());
            }
            _ => return Err(format!("Bilinmeyen seçenek: {flag}")),
        }
    }
    let mut sim = Sim::new(seed);
    let mut prev = sim.stats();
    let mut before = sim.town_stats();
    println!("yil,nufus,dogum,olum,goc_giris,goc_cikis,ort_servet,gini,ort_guven,orman_pct,balik_pct,ekmek_fiyati,comertlik,risk,sabir,kin,durustluk,caliskanlik,sosyallik,is_gunu,islem,tahil,un,ekmek,balik,odun,tas,alet,hile_orani,hile,yakalanan_hile,borc,temerrut,hirsizlik,yakalanan_hirsizlik,yardim,kasa_akce,muhtar,ort_itibar,hasta,hile_aliskanligi,comertlik_aliskanligi,vergi_orani,orman_kotasi,balik_kotasi,kota_cezasi,secim,muhtar_degisti,zimmet,yeni_vaka,hastalik_olumu,karantina,merak,hirs,uyumluluk,baglilik,bunye,kisilik_sapma,genom_kisilik_farki,es_benzesme_orani,ort_dost,ort_sayginlik,ort_aidiyet,ort_guvenlik,ort_anlam,ort_eglence,ort_hijyen,flort,kusme,barisma,kavga,kiskanclik_olayi,dilekce,protesto,erken_secim,ciraklik,icat,festival,bagis,ev_sayisi,ev_doluluk,kamu_yapisi,acilan_tarla,aktif_santiye,sut,yun,et,giysi,comlek,kurutulmus_et,hayvan,kervan_gelis,dis_ticaret_dengesi,dis_akce,hane_gini,yetiskin_gini,en_zengin10,hareketlilik,aktif_meslek,sifahane_tedavi,bekci_yakalama,katip_yakalama,okuryazar_orani");
    for _ in 0..years {
        sim.run_days(DAYS_PER_YEAR);
        let s = sim.stats();
        let (e, p) = (s.events, prev.events);
        print!(
            "{},{},{},{},{},{},{:.3},{:.4},{:.4},{:.2},{:.2},{:.3}",
            s.year,
            s.population,
            e.births - p.births,
            e.deaths - p.deaths,
            e.arrivals - p.arrivals,
            e.departures - p.departures,
            s.mean_wealth,
            s.gini,
            s.mean_trust,
            s.forest * 100.,
            s.fish * 100.,
            s.bread_price
        );
        for value in &s.genome[..7] {
            print!(",{value:.4}");
        }
        print!(
            ",{},{}",
            s.work_days - prev.work_days,
            s.trades - prev.trades
        );
        for (now, before) in s.output.into_iter().zip(prev.output) {
            print!(",{:.2}", now - before);
        }
        let t = sim.town_stats();
        let cheats = t.cheats - before.cheats;
        let quota = |q: Option<f32>| q.map(|x| format!("{x:.2}")).unwrap_or_default();
        print!(
            ",{:.5},{},{},{},{},{},{},{},{:.2},{},{:.4},{},{:.4},{:.4},{:.4},{},{},{},{},{},{},{},{},{}",
            cheats as f64 / (s.trades - prev.trades).max(1) as f64,
            cheats,
            t.detected_cheats - before.detected_cheats,
            t.loans - before.loans,
            t.defaults - before.defaults,
            t.thefts - before.thefts,
            t.detected_thefts - before.detected_thefts,
            t.gifts - before.gifts,
            kb_core::kurus_to_akce(t.treasury_cents),
            t.mayor.as_deref().unwrap_or_default(),
            t.mean_reputation,
            t.sick,
            t.mean_cheating_habit,
            t.mean_generosity_habit,
            t.tax_rate,
            quota(t.quotas[0]),
            quota(t.quotas[1]),
            t.quota_fines - before.quota_fines,
            t.elections - before.elections,
            t.mayor_changes - before.mayor_changes,
            t.embezzlements - before.embezzlements,
            t.infections - before.infections,
            t.disease_deaths - before.disease_deaths,
            t.quarantine,
        );
        for value in &s.genome[7..] {
            print!(",{value:.4}");
        }
        println!(
            ",{:.4},{:.4},{:.4},{:.3},{:.4},{:.4},{:.4},{:.4},{:.4},{:.4},{},{},{},{},{},{},{},{},{},{},{},{},{},{:.4},{},{},{},{:.2},{:.2},{:.2},{:.2},{:.2},{:.2},{:.1},{},{:.2},{:.2},{:.4},{:.4},{:.4},{:.4},{},{},{},{},{:.4}",
            s.personality_std,
            s.genome_personality_diff,
            s.spouse_convergence,
            s.mean_friends,
            s.mean_needs[0],
            s.mean_needs[1],
            s.mean_needs[2],
            s.mean_needs[3],
            s.mean_needs[4],
            s.mean_needs[5],
            t.courtships - before.courtships,
            t.estrangements - before.estrangements,
            t.reconciliations - before.reconciliations,
            t.fights - before.fights,
            t.jealousy_events - before.jealousy_events,
            t.petitions - before.petitions,
            t.protests - before.protests,
            t.snap_elections - before.snap_elections,
            t.apprenticeships - before.apprenticeships,
            t.inventions - before.inventions,
            t.festivals - before.festivals,
            t.donations - before.donations,
            t.house_count,
            t.house_occupancy,
            t.public_buildings,
            t.fields_cleared,
            t.active_constructions,
            s.ext_output[0] - prev.ext_output[0],
            s.ext_output[1] - prev.ext_output[1],
            s.ext_output[2] - prev.ext_output[2],
            s.ext_output[3] - prev.ext_output[3],
            s.ext_output[4] - prev.ext_output[4],
            s.ext_output[5] - prev.ext_output[5],
            t.livestock,
            t.caravan_visits - before.caravan_visits,
            kb_core::kurus_signed_to_akce(t.trade_balance_cents),
            kb_core::kurus_to_akce(t.external_coins_cents),
            t.household_gini,
            t.adult_gini,
            t.top10_share,
            t.wealth_mobility,
            t.active_professions,
            t.healer_cures - before.healer_cures,
            t.guard_catches - before.guard_catches,
            t.clerk_catches - before.clerk_catches,
            t.literacy_rate,
        );
        before = t;
        prev = s;
    }
    println!(
        "\n# Ortalama açlık (0–1): kış {:.4}, diğer mevsimler {:.4}",
        prev.winter_hunger, prev.other_hunger
    );
    println!("# Son 40 kronik satırı");
    for line in sim.chronicle_tail(40) {
        println!("{line}");
    }
    Ok(())
}
fn main() -> std::process::ExitCode {
    match run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            std::process::ExitCode::FAILURE
        }
    }
}

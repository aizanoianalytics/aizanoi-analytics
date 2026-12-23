use kb_core::{Sim, Stats, TownStats};
use serde::Serialize;
use std::{collections::BTreeMap, fmt::Write as _};

// Başlık ve değerleri aynı tanımdan üret: sıra ve birimler run.rs CSV'siyle uyumlu.
pub struct Row(pub Vec<(&'static str, String)>);
impl Row {
    pub fn csv(&self, header: bool) -> String {
        self.0
            .iter()
            .map(|(key, value)| {
                if header {
                    (*key).to_owned()
                } else {
                    quote(value)
                }
            })
            .collect::<Vec<_>>()
            .join(",")
            + "\n"
    }
}

pub fn quote(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_owned()
    }
}

pub fn annual(
    s: &Stats,
    p: &Stats,
    t: &TownStats,
    b: &TownStats,
    extra: &Snapshot,
    previous_craft: &kb_core::CraftMetrics,
    seed: u64,
    condition: &str,
    conserved: bool,
    meta: &crate::metadata::Metadata,
) -> Row {
    let mut cells = Vec::new();
    macro_rules! cols { ($($key:ident: $value:expr),+ $(,)?) => { $(cells.push((stringify!($key), ($value).to_string()));)+ } }
    let output = |i: usize| s.output[i] - p.output[i];
    let ext = |i: usize| s.ext_output[i] - p.ext_output[i];
    let quota = |i: usize| t.quotas[i].map(|x| x.to_string()).unwrap_or_default();
    let opt = |v: Option<f64>| v.map(|x| format!("{x:.5}")).unwrap_or_default();
    let pm = &extra.property;
    let pw = &extra.power;
    cols!(kosul: condition, tohum: seed, yil: s.year, nufus: s.population,
        dogum: s.events.births - p.events.births, olum: s.events.deaths - p.events.deaths,
        goc_giris: s.events.arrivals - p.events.arrivals, goc_cikis: s.events.departures - p.events.departures,
        ort_servet: s.mean_wealth, gini: s.gini, ort_guven: s.mean_trust,
        orman_pct: s.forest * 100., balik_pct: s.fish * 100., ekmek_fiyati: s.bread_price,
        comertlik: s.genome[0], risk: s.genome[1], sabir: s.genome[2], kin: s.genome[3],
        durustluk: s.genome[4], caliskanlik: s.genome[5], sosyallik: s.genome[6],
        is_gunu: s.work_days - p.work_days, islem: s.trades - p.trades,
        tahil: output(0), un: output(1), ekmek: output(2), balik: output(3), odun: output(4), tas: output(5), alet: output(6),
        hile_orani: ratio(t.cheats - b.cheats, s.trades - p.trades).map(|x| x.to_string()).unwrap_or_default(),
        hile: t.cheats - b.cheats, yakalanan_hile: t.detected_cheats - b.detected_cheats,
        borc: t.loans - b.loans, temerrut: t.defaults - b.defaults, hirsizlik: t.thefts - b.thefts,
        yakalanan_hirsizlik: t.detected_thefts - b.detected_thefts, yardim: t.gifts - b.gifts,
        kasa_akce: kb_core::kurus_to_akce(t.treasury_cents), muhtar: t.mayor.as_deref().unwrap_or_default(),
        ort_itibar: t.mean_reputation, hasta: t.sick, hile_aliskanligi: t.mean_cheating_habit,
        comertlik_aliskanligi: t.mean_generosity_habit, vergi_orani: t.tax_rate, orman_kotasi: quota(0), balik_kotasi: quota(1),
        kota_cezasi: t.quota_fines - b.quota_fines, secim: t.elections - b.elections, muhtar_degisti: t.mayor_changes - b.mayor_changes,
        zimmet: t.embezzlements - b.embezzlements, yeni_vaka: t.infections - b.infections,
        hastalik_olumu: t.disease_deaths - b.disease_deaths, karantina: t.quarantine,
        merak: s.genome[7], hirs: s.genome[8], uyumluluk: s.genome[9], baglilik: s.genome[10], bunye: s.genome[11],
        kisilik_sapma: s.personality_std, genom_kisilik_farki: s.genome_personality_diff, es_benzesme_orani: s.spouse_convergence,
        ort_dost: s.mean_friends, ort_sayginlik: s.mean_needs[0], ort_aidiyet: s.mean_needs[1], ort_guvenlik: s.mean_needs[2],
        ort_anlam: s.mean_needs[3], ort_eglence: s.mean_needs[4], ort_hijyen: s.mean_needs[5],
        flort: t.courtships - b.courtships, kusme: t.estrangements - b.estrangements, barisma: t.reconciliations - b.reconciliations,
        kavga: t.fights - b.fights, kiskanclik_olayi: t.jealousy_events - b.jealousy_events,
        dilekce: t.petitions - b.petitions, protesto: t.protests - b.protests, erken_secim: t.snap_elections - b.snap_elections,
        ciraklik: t.apprenticeships - b.apprenticeships, icat: t.inventions - b.inventions, festival: t.festivals - b.festivals,
        bagis: t.donations - b.donations, ev_sayisi: t.house_count, ev_doluluk: t.house_occupancy,
        kamu_yapisi: t.public_buildings, acilan_tarla: t.fields_cleared, aktif_santiye: t.active_constructions,
        sut: ext(0), yun: ext(1), et: ext(2), giysi: ext(3), comlek: ext(4), kurutulmus_et: ext(5), hayvan: t.livestock,
        kervan_gelis: t.caravan_visits - b.caravan_visits, dis_ticaret_dengesi: kb_core::kurus_signed_to_akce(t.trade_balance_cents),
        dis_akce: kb_core::kurus_to_akce(t.external_coins_cents), hane_gini: t.household_gini, yetiskin_gini: t.adult_gini,
        en_zengin10: t.top10_share, hareketlilik: t.wealth_mobility, aktif_meslek: t.active_professions,
        sifahane_tedavi: t.healer_cures - b.healer_cures, bekci_yakalama: t.guard_catches - b.guard_catches,
        katip_yakalama: t.clerk_catches - b.clerk_catches, okuryazar_orani: t.literacy_rate,
        tuz: ext(6), toplam_kurus: s.money_cents, para_korundu: conserved,
        dolu_hane: extra.occupied_homes, bot_hatalari_toplam: extra.bot_errors,
        tarla_is_gunu: t.job_work_days[0] - b.job_work_days[0],
        toprak_gini_ozel: opt(pm.toprak_gini_ozel),
        toprak_gini_tasarruf: opt(pm.toprak_gini_tasarruf),
        top10_tarla_payi: opt(pm.top10_tarla_payi),
        ozel_tarla_payi: format!("{:.5}", pm.ozel_tarla_payi),
        konut_kiraci_orani: opt(pm.konut_kiraci_orani),
        tam_kiralik_isletme_orani: opt(pm.tam_kiralik_isletme_orani_pct),
        miri_tasarruf_orani: opt(pm.miri_tasarruf_orani),
        kira_gelir_p50: opt(pm.kira_gelir_p50),
        kira_gelir_p90: opt(pm.kira_gelir_p90),
        sifir_gelir_kiraci_n: pm.sifir_gelir_kiraci_n,
        tarla_kira_kurus_karo_p50: opt(pm.tarla_kira_kurus_karo_p50),
        yarici_isletme_orani: opt(pm.yarici_isletme_orani),
        yarici_alan_payi: opt(pm.yarici_alan_payi),
        gundelikci_vardiya_n: pm.gundelikci_vardiya_n,
        acikta_hane_n: pm.acikta_hane_n,
        misafir_hane_n: pm.misafir_hane_n,
        baraka_n: pm.baraka_n,
        barakada_kisi_n: pm.barakada_kisi_n,
        barinma_desteksiz_kisi_gun: pm.barinma_desteksiz_kisi_gun,
        aga_hane_n: pm.aga_hane_n,
        net_toprak_geliri_payi: opt(pm.net_toprak_geliri_payi),
        kayirma_n: pm.kayirma_n,
        kayirma_orani: opt(pm.kayirma_orani),
        kayirma_tespit_orani: opt(pm.kayirma_tespit_orani),
        piyasa_alti_iskonto_p50: opt(pm.piyasa_alti_iskonto_p50),
        rant_egimi: opt(pm.rant_egimi),
        rant_ornek_n: pm.rant_ornek_n,
        degerleme_rant_egimi: opt(pm.degerleme_rant_egimi),
        ortak_hak_alan_payi: format!("{:.5}", pm.ortak_hak_alan_payi_pct),
        kamu_satis_n: pm.kamu_satis_n,
        ozel_satis_n: pm.ozel_satis_n,
        ipotek_n: pm.ipotek_n,
        haciz_n: pm.haciz_n,
        tahliye_n: pm.tahliye_n,
        af_n: pm.af_n,
        yikim_n: pm.yikim_n,
        baraka_eve_donusum_n: pm.baraka_eve_donusum_n,
        korku_bag_n: pw.fear_links_n,
        saygi_zanaat_n: pw.prestige_craft_links_n,
        saygi_hizmet_n: pw.prestige_service_links_n,
        cift_statu_kisi_n: pw.dual_status_people_n,
        harac_talep_n: pw.extortion_demands_n,
        harac_odeme_n: pw.extortion_paid_n,
        harac_ret_n: pw.extortion_refused_n,
        harac_basvuru_n: pw.extortion_reported_n,
        harac_ceza_n: pw.extortion_sanctioned_n,
        harac_net_kurus: pw.extortion_net_cents,
        harac_100hh_hafta: opt(pw.extortion_per_100_hh_weeks),
        harac_hhi: opt(pw.extortion_hhi),
        refakat_n: pw.escorts_fulfilled_n,
        ag_cokus_n: pw.networks_collapsed_n,
        ziyafet_n: pw.feasts_held_n,
        himaye_af_n: pw.patron_reliefs_n,
        himaye_ifsa_n: pw.patron_violations_proven_n,
        secim_himaye_donen_n: pw.elections_flipped_by_patronage_n,
        secim_bag_donen_n: pw.elections_flipped_by_tie_n,
        hanedan_ust_pay: opt(pw.dynasty_top_lineage_mayor_share),
        servet_muhtar_ust_ceyrek: opt(pw.wealth_mayor_top_quartile_share),
        servet_muhtar_ort_sira: opt(pw.wealth_mayor_mean_rank),
        kan_davasi_acilan_n: pw.feuds_opened_n,
        kan_davasi_aktif_n: pw.feuds_active_n,
        kan_davasi_kusak_n: pw.feuds_transmitted_n,
        sulh_kapanan_n: pw.feuds_closed_sulh_n,
        af_kapanan_n: pw.feuds_closed_pardon_n,
        ort_onur: format!("{:.5}", pw.mean_honor),
        soy_itibar_pos_n: pw.family_rep_events_pos_n,
        soy_itibar_neg_n: pw.family_rep_events_neg_n,
        ilk_temas_n0: pw.first_contact_trades_n0,
        ilk_temas_n4plus: pw.first_contact_trades_n4plus,
        kavga_olagan_n: pw.fights_ordinary_n,
        kavga_harac_n: pw.fights_extortion_n,
        kavga_dava_n: pw.fights_feud_n,
        kavga_galip_harac_net: pw.fight_winners_extortion_net_cents,
        kavga_galip_ceza: pw.fight_winners_fines_cents,
        bekci_kapsam: format!("{:.5}", pw.guard_coverage),
        kurum_k: format!("{:.5}", pw.mean_k_index));
    let z = &extra.craft;
    let branch_work = std::array::from_fn::<_, 21, _>(|i| z.minutes[i] - previous_craft.minutes[i]);
    let new_work: u64 = branch_work.iter().sum();
    let jobs = t
        .job_work_days
        .iter()
        .zip(b.job_work_days)
        .map(|(&now, old)| (now - old) * 515);
    let professions = t
        .prof_work_days
        .iter()
        .zip(b.prof_work_days)
        .map(|(&now, old)| (now - old) * 515);
    let base_work: Vec<_> = jobs.chain(professions).collect();
    let common_h = entropy(base_work.iter().copied().chain([new_work]));
    let branch_h = entropy(base_work.iter().copied().chain(branch_work));
    cols!(meslek_h_grup: opt(common_h), meslek_h_dal: opt(branch_h),
        etkin_meslek_dal: opt(branch_h.map(f64::exp)),
        ev_zanaati_payi: opt(ratio(z.home_minutes - previous_craft.home_minutes, new_work)),
        kis_zanaati_payi: opt(ratio(z.winter_minutes - previous_craft.winter_minutes, new_work)),
        sf08_z_pct: opt(ratio(z.master_same_parent, z.master_known_parents).map(|x| 100.0 * x)));
    let cu = &extra.culture;
    cols!(norm_pazar_e: format!("{:.5}", cu.norm_market_e), norm_pazar_b: format!("{:.5}", cu.norm_market_b),
        norm_yardim_e: format!("{:.5}", cu.norm_help_e), norm_yardim_b: format!("{:.5}", cu.norm_help_b),
        norm_kota_e: format!("{:.5}", cu.norm_quota_e), norm_kota_b: format!("{:.5}", cu.norm_quota_b),
        norm_yerlesik_n: cu.norm_established_n, norm_dogus: cu.norm_births, norm_cozus: cu.norm_collapses,
        akran_uyari: cu.peer_warnings, akran_ceza: cu.peer_sanctions,
        yanlilik_basari: cu.bias_success_n, yanlilik_prestij: cu.bias_prestige_n,
        yanlilik_cogunluk: cu.bias_majority_n, yanlilik_akraba: cu.bias_kin_n,
        ogrenme_olayi: cu.learning_events, bag_n: cu.ties_n,
        bag_ici_pay: opt(cu.tie_intra_share), rituel_katilim: cu.ritual_attendance,
        rituel_yas_paylasim: cu.ritual_shared_mourning,
        bos_konut_hafta: pm.bos_konut_bos_hafta_toplam, mahlul_n: pm.mahlul_n,
        uzaktan_kira_n: pm.uzaktan_kira_n);
    cols!(zanaat_dakika_toplam: z.minutes.iter().sum::<u64>(), ev_zanaat_dakika_toplam: z.home_minutes,
        kis_zanaat_dakika_toplam: z.winter_minutes, zanaat_satis_toplam: z.paid_orders,
        zanaat_usta_bilinen_toplam: z.master_known_parents, zanaat_usta_ayni_soy_toplam: z.master_same_parent,
        zanaat_usta_bilinmeyen_toplam: z.master_unknown_parents,
        lonca_dal_hafta_toplam: z.guild_weeks, kartel_dal_hafta_toplam: z.cartel_weeks);
    const COLUMNS: [&str; 21] = [
        "z01", "z02", "z03", "z04", "z05", "z06", "z07", "z08", "z09", "z10", "z11", "z12", "z13",
        "z14", "z15", "z16", "z17", "z18", "z19", "z20", "z21",
    ];
    cells.extend(COLUMNS.into_iter().zip(z.minutes.map(|m| m.to_string())));
    cols!(sema_surumu: meta.schema_version, profil: meta.profile, derleme_id: meta.build_id,
        kosu_id: meta.run_id, ekmek_fiyati_ic: s.bread_price,
        ekmek_fiyati_akce: s.bread_price * kb_core::PRICE_TO_AKCE,
        ort_servet_ic: s.mean_wealth, ort_servet_akce: s.mean_wealth * f64::from(kb_core::PRICE_TO_AKCE),
        ort_ucret_ic: t.mean_wage, ort_ucret_akce: t.mean_wage * kb_core::PRICE_TO_AKCE);
    Row(cells)
}

fn entropy(weights: impl Iterator<Item = u64> + Clone) -> Option<f64> {
    let total: u64 = weights.clone().sum();
    (total > 0).then(|| {
        weights
            .filter(|&n| n != 0)
            .map(|n| {
                let p = n as f64 / total as f64;
                -p * p.ln()
            })
            .sum()
    })
}

#[test]
fn entropy_counts_actual_nonzero_work() {
    assert_eq!(entropy([0, 0].into_iter()), None);
    assert_eq!(entropy([0, 10].into_iter()), Some(0.0));
    assert_eq!(entropy([5, 5, 0].into_iter()), Some(std::f64::consts::LN_2));
}

pub fn ratio(n: u64, d: u64) -> Option<f64> {
    (d > 0).then(|| n as f64 / d as f64)
}

#[derive(Debug, PartialEq, Serialize)]
pub struct BotGroup {
    bot: Option<String>,
    homes: usize,
    people: usize,
    cents: u64,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Snapshot {
    pub population: usize,
    pub occupied_homes: usize,
    pub money_cents: u64,
    pub household_gini: f64,
    pub mean_trust: f64,
    pub literacy: Option<f64>,
    pub bot_errors: u64,
    pub mayor: Option<String>,
    pub bot_groups: Vec<BotGroup>,
    pub property: kb_core::PropertyMetrics,
    pub power: kb_core::PowerMetrics,
    pub craft: kb_core::CraftMetrics,
    pub culture: kb_core::CultureMetrics,
}

impl Snapshot {
    pub fn new(sim: &Sim, s: &Stats, t: &TownStats) -> Self {
        let mut bot_groups = BTreeMap::new();
        let mut occupied_homes = 0;
        let mut bot_errors = 0;
        for h in 0..sim.home_count() {
            bot_errors += sim.bot_errors(h);
            let home = sim.home_summary(h);
            if home.members == 0 {
                continue;
            }
            occupied_homes += 1;
            let bot = sim.bot_of_home(h);
            let group = bot_groups.entry(bot.clone()).or_insert(BotGroup {
                bot,
                homes: 0,
                people: 0,
                cents: 0,
            });
            group.homes += 1;
            group.people += home.members;
            group.cents += home.coins_cents;
        }
        Self {
            population: s.population,
            occupied_homes,
            money_cents: s.money_cents,
            household_gini: t.household_gini,
            mean_trust: s.mean_trust,
            literacy: sim
                .people()
                .iter()
                .any(|p| p.age_days >= 18 * kb_core::DAYS_PER_YEAR)
                .then_some(t.literacy_rate.into()),
            bot_errors,
            mayor: t.mayor.clone(),
            bot_groups: bot_groups.into_values().collect(),
            property: sim.property_metrics(),
            power: sim.power_metrics(),
            craft: sim.craft_metrics().clone(),
            culture: sim.culture_metrics(),
        }
    }
}

pub fn csv_with(header: &mut String, csv: &mut String, row: Row) {
    if header.is_empty() {
        *header = row.csv(true);
        csv.push_str(header);
    }
    let _ = write!(csv, "{}", row.csv(false));
}

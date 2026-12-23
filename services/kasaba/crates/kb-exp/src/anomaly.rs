//! Otomatik "doğaya aykırılık" denetimi (docs/DOGALLIK_DENETIMI.md §4).
//!
//! Koşu sırasında hem yıllık hem de günlük örnekleme yapar; bulguları
//! `deney_sonuclari/<ad>/anomali.md` ve `anomali.csv` olarak yazar.
//! Denetçiler saf fonksiyonlardır: sahte veriyle birim testleri her birinin
//! tetiklendiğini doğrular. Eşikler aşağıdaki açıklamalı sabitlerdedir.

use crate::config::{Condition, Experiment};
use kb_core::{
    economy::Good,
    person::{Job, Person},
    Sim, DAYS_PER_YEAR, TICKS_PER_DAY,
};
use rayon::prelude::*;
use std::{
    collections::{BTreeMap, BTreeSet},
    fmt::Write as _,
    fs,
    panic::{catch_unwind, AssertUnwindSafe},
    path::Path,
};

// ============================ Açıklamalı eşikler ============================

/// §4 "ölümsüz/yaşlanmayan kişi": 100 ve üzeri yaş uç değerdir; olayın
/// kendisi otomatik ölüm nedeni değildir, yalnız istatistiksel uyarıdır.
pub const MAX_YAS_YIL: f64 = 100.0;
/// Yaş donması: yıllık iki örnek arasında en az 300 gün geçtiği halde yaş
/// artışı geçen günün yarısından azsa (veya negatifse) uyarı.
pub const YAS_DONMASI_MIN_GUN: u64 = 300;
/// Sayısal alanlarda kayan nokta gürültüsünü aşan negatiflik eşiği.
pub const NEGATIF_EPS: f64 = 1e-3;
/// Ebeveyn–çocuk yaş farkı en az 12 yıl olmalı (imkânsız akrabalık).
pub const MIN_EBEVEYN_YAS_GUN: i64 = 12 * DAYS_PER_YEAR as i64;
/// Sağlıklı bir yetişkinin "hiç çalışmamış" sayılması için gözlenen sağlıklı
/// gün sayısı (2 yıl). Meşru hastalık/hapis günleri sayılmaz.
pub const CALISMAYAN_YETISKIN_GUN: u64 = 2 * DAYS_PER_YEAR as u64;
/// Aynı kişinin kesintisiz muhtar kalması (40+ yıl) sıralama yanlılığı uyarısı.
pub const MUHTAR_AYNI_KISI_YIL: u32 = 40;
/// Nüfus patlaması: 10 yılda en az iki katına çıkma.
pub const NUFUS_PENCERE_YIL: usize = 10;
/// Nüfus çöküşü: 10 yılda en az yarıya inme veya tek yılda %25 düşüş.
pub const NUFUS_COKUS_KAT: f64 = 0.5;
pub const NUFUS_YILLIK_DUSUS: f64 = 0.25;
/// Patlama/çöküş için anlamlı taban nüfus (küçük sayılarda yanlış alarm yok).
pub const NUFUS_MIN: usize = 20;
/// Kişi başı toplam stok 10 yıl boyunca her yıl artıyor ve en az 1,5 katına
/// çıkıyorsa "sonsuz büyüyen stok" eğilim alarmı.
pub const STOK_PENCERE_YIL: usize = 10;
pub const STOK_BUYUME_KAT: f64 = 1.5;
/// Tek meslek yığılması: yıllık işgününün %90'ından fazlası tek işteyse.
pub const TEK_MESLEK_PAY: f64 = 0.90;
/// Tek meslek alarmı için yılda en az bu kadar işgünü gözlenmeli.
pub const TEK_MESLEK_MIN_ISGUNU: u64 = 600;
/// Kış hasadı/ekimi: kış boyunca tarla işgünü başına üretilen tahıl. Normal
/// kış bakımı ~0,18 tahıl/işgünü iken bu eşik (1,0) hasat düzeyi üretimi arar.
pub const KIS_HASAT_TAHIL_ORANI: f64 = 1.0;
/// Kış ölçümü için en az bu kadar tarla işgünü gözlenmeli.
pub const KIS_HASAT_MIN_ISGUNU: u64 = 30;
/// Aynı karoda aynı anda bu sayıdan fazla açık havada insan varsa yığılma.
pub const KARO_YIGILMA_ESIK: usize = 6;
/// Karonun anlık görüntüsünün alınması (gün aralığı).
pub const KARO_ORNEKLEME_GUN: u64 = 30;
/// Bir denetim türü için koşu başına en çok bulgu (CSV taşmasın).
pub const BULGU_LIMIT: usize = 500;

/// Günlük örnekleme saati (dakika): işler atanmış, akşam etkileşimi başlamamış.
const ORNEK_MINUTE: u32 = 1110;
/// İş mesleği etiketleri (`Job::Farm..Smith`, dinlenme hariç).
const IS_ETIKETLERI: [&str; 7] = [
    "tarla",
    "odun",
    "balık",
    "ocak",
    "değirmen",
    "fırın",
    "demirci",
];
/// Tüm mallar (Stock indekslemesi için).
const MALLAR: [Good; 16] = [
    Good::Grain,
    Good::Flour,
    Good::Bread,
    Good::Fish,
    Good::Wood,
    Good::Stone,
    Good::Tool,
    Good::Milk,
    Good::Wool,
    Good::Meat,
    Good::Cloth,
    Good::Pottery,
    Good::CuredMeat,
    Good::Salt,
    Good::Egg,
    Good::Hay,
];

// ================================ Bulgu ====================================

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Finding {
    pub denetim: &'static str,
    pub kosul: String,
    pub tohum: u64,
    pub gun: u64,
    pub tik: Option<u64>,
    pub yil: u64,
    pub kisi: Option<u32>,
    pub hane: Option<u32>,
    pub olcum: String,
    pub esik: String,
    pub aciklama: String,
}

pub struct Ctx<'a> {
    pub kosul: &'a str,
    pub tohum: u64,
}

impl Ctx<'_> {
    #[allow(clippy::too_many_arguments)]
    fn make(
        &self,
        denetim: &'static str,
        gun: u64,
        kisi: Option<u32>,
        hane: Option<u32>,
        olcum: String,
        esik: String,
        aciklama: String,
    ) -> Finding {
        Finding {
            denetim,
            kosul: self.kosul.to_owned(),
            tohum: self.tohum,
            gun,
            tik: None,
            // Gece yarısına denk gelen örneklem tamamlanan yıla aittir (CSV `yil`
            // ile aynı kural); gün içi örneklem içinde bulunduğu yıla aittir.
            yil: if gun % u64::from(DAYS_PER_YEAR) == 0 && gun > 0 {
                gun / u64::from(DAYS_PER_YEAR)
            } else {
                gun / u64::from(DAYS_PER_YEAR) + 1
            },
            kisi,
            hane,
            olcum,
            esik,
            aciklama,
        }
    }
}

// ============================== Denetçiler =================================
// Her fonksiyon saf veriyle çalışır; koşu döngüsü yalnız çağırır.

pub fn extreme_age(c: &Ctx, gun: u64, id: u32, hane: u32, yas: f64) -> Option<Finding> {
    (yas >= MAX_YAS_YIL).then(|| {
        c.make(
            "olumcul_yas",
            gun,
            Some(id),
            Some(hane),
            format!("{yas:.2} yıl"),
            format!(">= {MAX_YAS_YIL:.0} yıl"),
            "100+ yaşayan kişi (ölümsüzlük/aşırı yaş uyarısı)".into(),
        )
    })
}

pub fn age_frozen(
    c: &Ctx,
    gun: u64,
    id: u32,
    hane: u32,
    onceki_gun: u64,
    onceki_yas_gun: u32,
    yas_gun: u32,
) -> Option<Finding> {
    let gecen = gun.saturating_sub(onceki_gun) as i64;
    if gecen < YAS_DONMASI_MIN_GUN as i64 {
        return None;
    }
    let artis = i64::from(yas_gun) - i64::from(onceki_yas_gun);
    ((artis as f64) < 0.5 * gecen as f64).then(|| {
        c.make(
            "yas_donmasi",
            gun,
            Some(id),
            Some(hane),
            format!("{artis} gün / {gecen} gün"),
            format!(">= {:.0} gün", 0.5 * gecen as f64),
            "Yaş ilerlemiyor sayılabilir (yaş donması)".into(),
        )
    })
}

pub fn bad_number(
    c: &Ctx,
    gun: u64,
    kisi: Option<u32>,
    hane: Option<u32>,
    alan: &str,
    deger: f64,
    negatif_olamaz: bool,
) -> Option<Finding> {
    let issue = if !deger.is_finite() {
        Some(("sonlu değil", format!("{deger}")))
    } else if negatif_olamaz && deger < -NEGATIF_EPS {
        Some(("negatif", format!("{deger:.6}")))
    } else {
        None
    };
    issue.map(|(neden, olcum)| {
        c.make(
            "negatif_nan",
            gun,
            kisi,
            hane,
            format!("{alan}={olcum}"),
            "sonlu ve >= 0".into(),
            format!("Sayısal alan {neden}"),
        )
    })
}

pub fn negative_stock(
    c: &Ctx,
    gun: u64,
    kisi: Option<u32>,
    hane: Option<u32>,
    mal: &str,
    deger: f64,
) -> Option<Finding> {
    if !deger.is_finite() {
        return Some(c.make(
            "negatif_stok",
            gun,
            kisi,
            hane,
            format!("{mal}={deger}"),
            "sonlu ve >= 0".into(),
            "Stok NaN/sonsuz".into(),
        ));
    }
    (deger < -NEGATIF_EPS).then(|| {
        c.make(
            "negatif_stok",
            gun,
            kisi,
            hane,
            format!("{mal}={deger:.6}"),
            ">= 0".into(),
            "Negatif stok".into(),
        )
    })
}

pub fn money_drift(c: &Ctx, gun: u64, baslangic: u64, guncel: u64) -> Option<Finding> {
    (baslangic != guncel).then(|| {
        let fark = i128::from(guncel) - i128::from(baslangic);
        c.make(
            "para_sapmasi",
            gun,
            None,
            None,
            format!("{guncel} kuruş ({fark:+} )"),
            format!("== {baslangic} kuruş"),
            "Para korunumu sapması".into(),
        )
    })
}

pub fn kinship_parent(
    c: &Ctx,
    gun: u64,
    cocuk: u32,
    hane: u32,
    ebeveyn: u32,
    cocuk_yas_gun: u32,
    ebeveyn_yas_gun: Option<u32>,
    kendisi: bool,
    yinelenen: bool,
) -> Option<Finding> {
    if kendisi || ebeveyn == cocuk {
        return Some(c.make(
            "akraba_ebeveyn",
            gun,
            Some(cocuk),
            Some(hane),
            format!("ebeveyn={ebeveyn}"),
            "ebeveyn != çocuk".into(),
            "Kişi kendi ebeveyni".into(),
        ));
    }
    if yinelenen {
        return Some(c.make(
            "akraba_ebeveyn",
            gun,
            Some(cocuk),
            Some(hane),
            format!("iki ebeveyn de {ebeveyn}"),
            "iki farklı ebeveyn".into(),
            "Aynı kişi iki kez ebeveyn".into(),
        ));
    }
    let pa = ebeveyn_yas_gun?;
    let fark = i64::from(pa) - i64::from(cocuk_yas_gun);
    (fark < MIN_EBEVEYN_YAS_GUN).then(|| {
        c.make(
            "akraba_ebeveyn",
            gun,
            Some(cocuk),
            Some(hane),
            format!("fark={:.2} yıl", fark as f64 / f64::from(DAYS_PER_YEAR)),
            format!(">= {} yıl", MIN_EBEVEYN_YAS_GUN / DAYS_PER_YEAR as i64),
            format!("Ebeveyn {ebeveyn} çocuktan yeterince büyük değil"),
        )
    })
}

pub fn kinship_spouse(
    c: &Ctx,
    gun: u64,
    id: u32,
    hane: u32,
    es: u32,
    akraba: bool,
    karsilikli_baska: Option<u32>,
) -> Option<Finding> {
    if es == id {
        return Some(c.make(
            "akraba_es",
            gun,
            Some(id),
            Some(hane),
            format!("eş={es}"),
            "eş != kendi".into(),
            "Kişi kendi eşi".into(),
        ));
    }
    if akraba {
        return Some(c.make(
            "akraba_es",
            gun,
            Some(id),
            Some(hane),
            format!("eş={es}"),
            "eş akraba değil".into(),
            "Ebeveyn/çocuk ile evlilik".into(),
        ));
    }
    karsilikli_baska.map(|baska| {
        c.make(
            "akraba_es",
            gun,
            Some(id),
            Some(hane),
            format!("eş={es} ise {baska} diyor"),
            "karşılıklı eş".into(),
            "Karşılıklı eş tutarsızlığı".into(),
        )
    })
}

pub fn winter_harvest(c: &Ctx, gun: u64, tahil_delta: f64, isgunu_delta: u64) -> Option<Finding> {
    if isgunu_delta < KIS_HASAT_MIN_ISGUNU || tahil_delta < 0.0 {
        return None;
    }
    let oran = tahil_delta / isgunu_delta as f64;
    (oran > KIS_HASAT_TAHIL_ORANI).then(|| {
        c.make(
            "mevsimsiz_tarim",
            gun,
            None,
            None,
            format!("{oran:.3} tahıl/işgünü (Δtahıl={tahil_delta:.2}, Δişgünü={isgunu_delta})"),
            format!("<= {KIS_HASAT_TAHIL_ORANI:.2} tahıl/işgünü"),
            "Kışın ekim/hasat düzeyi tahıl üretimi (mevsimsiz davranış)".into(),
        )
    })
}

pub fn never_worked(c: &Ctx, gun: u64, id: u32, hane: u32, saglikli_gun: u64) -> Option<Finding> {
    (saglikli_gun >= CALISMAYAN_YETISKIN_GUN).then(|| {
        c.make(
            "calismayan_yetiskin",
            gun,
            Some(id),
            Some(hane),
            format!("{saglikli_gun} sağlıklı gün"),
            format!(">= {CALISMAYAN_YETISKIN_GUN} gün"),
            "Sağlıklı yetişkin uzun süre hiç çalışmadı".into(),
        )
    })
}

pub fn mayor_tenure(c: &Ctx, gun: u64, id: u32, yil: u32) -> Option<Finding> {
    (yil >= MUHTAR_AYNI_KISI_YIL).then(|| {
        c.make(
            "muhtar_surekli",
            gun,
            Some(id),
            None,
            format!("{yil} yıl"),
            format!(">= {MUHTAR_AYNI_KISI_YIL} yıl"),
            "Aynı kişi sürekli muhtar (sıralama yanlılığı)".into(),
        )
    })
}

pub fn profession_dominance(c: &Ctx, gun: u64, deltalar: &[u64; 7]) -> Option<Finding> {
    let toplam: u64 = deltalar.iter().sum();
    if toplam < TEK_MESLEK_MIN_ISGUNU {
        return None;
    }
    let (i, &maks) = deltalar.iter().enumerate().max_by_key(|(_, &v)| v)?;
    let pay = maks as f64 / toplam as f64;
    (pay > TEK_MESLEK_PAY).then(|| {
        c.make(
            "tek_meslek",
            gun,
            None,
            None,
            format!("{}: {pay:.3} ({maks}/{toplam})", IS_ETIKETLERI[i]),
            format!("<= {TEK_MESLEK_PAY:.2}"),
            "Yıllık işgününün çoğu tek meslekte".into(),
        )
    })
}

pub fn population_boom(
    c: &Ctx,
    gun: u64,
    once: usize,
    simdi: usize,
    pencere_yil: usize,
) -> Option<Finding> {
    (once >= NUFUS_MIN && simdi >= once.saturating_mul(2)).then(|| {
        c.make(
            "nufus_patlama",
            gun,
            None,
            None,
            format!("{once} -> {simdi} ({pencere_yil} yıl)"),
            format!(">= 2× ({NUFUS_MIN}+ nüfus)"),
            "Nüfus patlaması".into(),
        )
    })
}

pub fn population_crash(
    c: &Ctx,
    gun: u64,
    once: usize,
    simdi: usize,
    pencere_yil: usize,
) -> Option<Finding> {
    if once < NUFUS_MIN || once == 0 {
        return None;
    }
    let kat = simdi as f64 / once as f64;
    (kat <= NUFUS_COKUS_KAT).then(|| {
        c.make(
            "nufus_cokus",
            gun,
            None,
            None,
            format!("{once} -> {simdi} ({pencere_yil} yıl, {kat:.2}×)"),
            format!("<= {NUFUS_COKUS_KAT:.2}×"),
            "Nüfus çöküşü".into(),
        )
    })
}

pub fn population_year_drop(c: &Ctx, gun: u64, once: usize, simdi: usize) -> Option<Finding> {
    if once < NUFUS_MIN || once == 0 {
        return None;
    }
    let dusus = (once - simdi.min(once)) as f64 / once as f64;
    (dusus > NUFUS_YILLIK_DUSUS).then(|| {
        c.make(
            "nufus_cokus",
            gun,
            None,
            None,
            format!("{once} -> {simdi} ({dusus:.3})"),
            format!("yıllık düşüş <= {NUFUS_YILLIK_DUSUS:.2}"),
            "Tek yılda sert nüfus düşüşü".into(),
        )
    })
}

pub fn stock_growth(c: &Ctx, gun: u64, gecmis: &[(u64, f64)]) -> Option<Finding> {
    if gecmis.len() < STOK_PENCERE_YIL {
        return None;
    }
    let pencere = &gecmis[gecmis.len() - STOK_PENCERE_YIL..];
    let ilk = pencere[0].1;
    if ilk <= 0.0 {
        return None;
    }
    let artiyor = pencere.windows(2).all(|w| w[1].1 > w[0].1 + NEGATIF_EPS);
    let kat = pencere[pencere.len() - 1].1 / ilk;
    (artiyor && kat >= STOK_BUYUME_KAT).then(|| {
        c.make(
            "stok_buyume",
            gun,
            None,
            None,
            format!(
                "kişi başı {ilk:.2} -> {:.2} ({kat:.2}×)",
                pencere[pencere.len() - 1].1
            ),
            format!("{STOK_PENCERE_YIL} yıl artış, >= {STOK_BUYUME_KAT:.1}×"),
            "Sonsuz büyüyen stok eğilimi".into(),
        )
    })
}

/// Karo örnekleme dakikaları (dönüşümlü): sabah işbaşı, öğle, pazar içi,
/// pazar sonrası/kapanış, gece. 1110 pazar içidir; 1220 pazar sonrasıdır.
pub const KARO_DAKIKALAR: [u32; 5] = [420, 780, 1110, 1220, 1385];

pub fn karo_dakika(day_index: u64) -> u32 {
    KARO_DAKIKALAR[(day_index as usize / KARO_ORNEKLEME_GUN as usize) % KARO_DAKIKALAR.len()]
}

fn karo_tiles(sim: &Sim) -> Vec<((u16, u16), usize)> {
    let snap = sim.snapshot();
    let mut tiles: BTreeMap<(u16, u16), usize> = BTreeMap::new();
    for v in &snap.people {
        if v.indoors {
            continue;
        }
        let x = v.x.max(0.0) as u16;
        let y = v.y.max(0.0) as u16;
        *tiles.entry((x, y)).or_insert(0) += 1;
    }
    tiles.into_iter().collect()
}

pub fn tile_crowd(
    c: &Ctx,
    gun: u64,
    dakika: u32,
    x: u16,
    y: u16,
    adet: usize,
) -> Option<Finding> {
    (adet > KARO_YIGILMA_ESIK).then(|| {
        c.make(
            "karo_yigilma",
            gun,
            None,
            None,
            format!("({x},{y}) = {adet} kişi, dakika {dakika}"),
            format!("> {KARO_YIGILMA_ESIK} kişi, dönüşümlü dakika"),
            "Aynı karoda aşırı yığılma".into(),
        )
    })
}

pub fn property_invariant(c: &Ctx, gun: u64, mesaj: &str) -> Option<Finding> {
    Some(c.make(
        "parsel_cakismasi",
        gun,
        None,
        None,
        mesaj.to_owned(),
        "sicil değişmezleri".into(),
        "Parsel/ev çakışması veya geçersiz tapu".into(),
    ))
}

pub fn dead_person_action(c: &Ctx, gun: u64, id: u32, hane: u32) -> Option<Finding> {
    Some(c.make(
        "defin_canli_kesisimi",
        gun,
        Some(id),
        Some(hane),
        format!("ölü kimlik={id}"),
        "ölü kişi eylemsiz".into(),
        "Ölü kişi hâlâ yaşayanlar arasında".into(),
    ))
}

// ============================ Koşu ve rapor ================================

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RunStatus {
    Completed,
    Extinct,
    Panic,
}

#[derive(Debug)]
pub struct RunAnomaly {
    pub condition: String,
    pub profil: String,
    pub seed: u64,
    pub run_id: String,
    pub build_id: String,
    pub status: RunStatus,
    pub years_observed: u32,
    pub gunluk_ornek: u32,
    pub yillik_ornek: u32,
    pub detail: Option<String>,
    pub findings: Vec<Finding>,
}

struct Collector {
    findings: Vec<Finding>,
    per_check: BTreeMap<&'static str, usize>,
    seen: BTreeSet<String>,
}

impl Collector {
    fn new() -> Self {
        Self {
            findings: Vec::new(),
            per_check: BTreeMap::new(),
            seen: BTreeSet::new(),
        }
    }

    fn once(&mut self, key: String, finding: Option<Finding>) {
        if let Some(f) = finding {
            if self.seen.insert(key) {
                self.raw(f);
            }
        }
    }

    fn raw(&mut self, f: Finding) {
        let n = self.per_check.entry(f.denetim).or_insert(0);
        if *n < BULGU_LIMIT {
            *n += 1;
            self.findings.push(f);
        }
    }
}

#[derive(Default)]
struct NeverWork {
    saglikli_gun: u64,
    calisti: bool,
    bildirildi: bool,
}

fn tick_minute(sim: &Sim) -> u32 {
    (sim.tick() % u64::from(TICKS_PER_DAY)) as u32
}

fn is_working(p: &Person) -> bool {
    if p.job != Job::Rest {
        return true;
    }
    let r = p.plan_reason.as_str();
    if r.is_empty() {
        return false;
    }
    const CALISMAYAN: [&str; 6] = [
        "dinlenme",
        "Hastalık",
        "hapis",
        "Meclis kararı",
        "Oyuncu",
        "Gece hırsızlığı",
    ];
    if CALISMAYAN.iter().any(|x| r.contains(x)) {
        return false;
    }
    const CALISMA_IPUCU: [&str; 20] = [
        "tarla",
        "odun",
        "balık",
        "ocak",
        "değirmen",
        "fırın",
        "demirci",
        "öğretmenlik",
        "hekimlik",
        "imamlık",
        "devriyesi",
        "kâtiplik",
        "çoban",
        "dokumacı",
        "çömlekçi",
        "kasap",
        "şantiyesi",
        "Okul dersi",
        "ücretli kamu bakımı",
        "Zanaat",
    ];
    CALISMA_IPUCU.iter().any(|x| r.contains(x))
}

fn healthy_adult(p: &Person) -> bool {
    let yas = p.age_days as f64 / DAYS_PER_YEAR as f64;
    (18.0..=65.0).contains(&yas)
        && p.needs.health >= 0.55
        && !p.plan_reason.contains("Hastalık")
        && !p.plan_reason.contains("hapis")
}

fn run_one(condition: &dyn Condition, name: &str, seed: u64, years: u32) -> RunAnomaly {
    let meta = crate::metadata::Metadata::new(name, seed, years, condition.switches());
    let mut out = RunAnomaly {
        condition: name.to_owned(),
        profil: meta.profile.into(),
        seed,
        run_id: meta.run_id,
        build_id: meta.build_id.into(),
        status: RunStatus::Completed,
        years_observed: 0,
        gunluk_ornek: 0,
        yillik_ornek: 0,
        detail: None,
        findings: Vec::new(),
    };
    let attempt = catch_unwind(AssertUnwindSafe(|| -> Result<Vec<Finding>, String> {
        let mut sim = Sim::new(seed);
        condition.apply(&mut sim)?;
        let ctx = Ctx {
            kosul: name,
            tohum: seed,
        };
        let initial_money = sim.stats().money_cents;
        let mut col = Collector::new();
        let total_days = u64::from(years) * u64::from(DAYS_PER_YEAR);

        let mut never: BTreeMap<u32, NeverWork> = BTreeMap::new();
        let mut age_prev: BTreeMap<u32, (u64, u32)> = BTreeMap::new();
        let mut dead_ids: BTreeSet<u32> = BTreeSet::new();
        let mut last_burials = 0usize;
        let mut pop_hist: Vec<usize> = Vec::new();
        let mut stock_hist: Vec<(u64, f64)> = Vec::new();
        let mut prev_job_days = [0u64; 7];
        let mut mayor: Option<(u32, u64)> = None;
        let mut mayor_done = false;
        let mut pop_boom_done = false;
        let mut pop_crash_done = false;
        let mut stock_done = false;
        let mut winter_start: Option<(f64, u64)> = None;
        let winter_start_day = u64::from(3 * (DAYS_PER_YEAR / 4));

        for day_index in 1..=total_days {
            let midday_start = col.findings.len();
            let mut steps;
            let max_steps = u64::from(kb_core::TICKS_PER_DAY) + 2;
            // Karo yığılması dönüşümlü dakikada: öğleden önceyse 1110'dan önce, pazar
            // sonrası/gece dakikasındaysa 1110'dan sonra örneklenir (aynı gün içinde).
            let karo_gun = day_index % KARO_ORNEKLEME_GUN == 0;
            let karo_dk = karo_dakika(day_index);
            if karo_gun && karo_dk < ORNEK_MINUTE {
                steps = 0;
                while tick_minute(&sim) != karo_dk && steps < max_steps {
                    sim.step();
                    steps += 1;
                }
                let kday = sim.day();
                for ((x, y), n) in karo_tiles(&sim) {
                    col.once(
                        format!("karo:{kday}:{karo_dk}:{x}:{y}"),
                        tile_crowd(&ctx, kday, karo_dk, x, y, n),
                    );
                }
            }
            steps = 0;
            while tick_minute(&sim) != ORNEK_MINUTE && steps < max_steps {
                sim.step();
                steps += 1;
            }
            let day = sim.day();
            out.gunluk_ornek += 1;
            if day % u64::from(DAYS_PER_YEAR) == winter_start_day && winter_start.is_none() {
                let ws = sim.stats();
                winter_start = Some((ws.output[0], sim.town_stats().job_work_days[0]));
            }
            let people = sim.people();
            let by_id: BTreeMap<u32, usize> =
                people.iter().enumerate().map(|(i, p)| (p.id, i)).collect();

            for p in people {
                let hane = p.home as u32;
                let yas = f64::from(p.age_days) / f64::from(DAYS_PER_YEAR);
                col.once(
                    format!("yas:{}", p.id),
                    extreme_age(&ctx, day, p.id, hane, yas),
                );

                for (alan, deger) in [
                    ("ihtiyaç:hunger", p.needs.hunger),
                    ("ihtiyaç:energy", p.needs.energy),
                    ("ihtiyaç:social", p.needs.social),
                    ("ihtiyaç:warmth", p.needs.warmth),
                    ("ihtiyaç:health", p.needs.health),
                    ("ihtiyaç:status", p.needs.status),
                    ("ihtiyaç:belonging", p.needs.belonging),
                    ("ihtiyaç:safety", p.needs.safety),
                    ("ihtiyaç:meaning", p.needs.meaning),
                    ("ihtiyaç:fun", p.needs.fun),
                    ("ihtiyaç:hygiene", p.needs.hygiene),
                ] {
                    col.once(
                        format!("{}:{alan}", p.id),
                        bad_number(
                            &ctx,
                            day,
                            Some(p.id),
                            Some(hane),
                            alan,
                            f64::from(deger),
                            true,
                        ),
                    );
                }
                for (i, v) in p.personality.values().into_iter().enumerate() {
                    col.once(
                        format!("{}:kisilik{i}", p.id),
                        bad_number(
                            &ctx,
                            day,
                            Some(p.id),
                            Some(hane),
                            "kişilik",
                            f64::from(v),
                            true,
                        ),
                    );
                }
                for (i, v) in p.genome.values().into_iter().enumerate() {
                    col.once(
                        format!("{}:genom{i}", p.id),
                        bad_number(
                            &ctx,
                            day,
                            Some(p.id),
                            Some(hane),
                            "genom",
                            f64::from(v),
                            true,
                        ),
                    );
                }
                for g in MALLAR {
                    let v = p.inventory[g];
                    col.once(
                        format!("{}:stok:{}", p.id, g.label()),
                        negative_stock(&ctx, day, Some(p.id), Some(hane), g.label(), f64::from(v)),
                    );
                }

                if let Some([a, b]) = p.parents {
                    let yinelenen = a == b;
                    for pid in [a, b] {
                        let pa = by_id.get(&pid).map(|&i| people[i].age_days);
                        col.once(
                            format!("{}:ebeveyn:{pid}", p.id),
                            kinship_parent(
                                &ctx,
                                day,
                                p.id,
                                hane,
                                pid,
                                p.age_days,
                                pa,
                                pid == p.id,
                                yinelenen,
                            ),
                        );
                    }
                }
                if p.children.contains(&p.id) {
                    col.once(
                        format!("{}:cocukkendisi", p.id),
                        kinship_parent(
                            &ctx,
                            day,
                            p.id,
                            hane,
                            p.id,
                            p.age_days,
                            Some(p.age_days),
                            true,
                            false,
                        ),
                    );
                }
                if let Some(es) = p.spouse {
                    let (akraba, baska) = by_id.get(&es).map_or((false, None), |&i| {
                        let s = &people[i];
                        let akraba = p.parents.is_some_and(|par| par.contains(&es))
                            || p.children.contains(&es);
                        let baska = match s.spouse {
                            Some(o) if o != p.id => Some(o),
                            _ => None,
                        };
                        (akraba, baska)
                    });
                    col.once(
                        format!("{}:es:{es}", p.id),
                        kinship_spouse(&ctx, day, p.id, hane, es, akraba, baska),
                    );
                }

                if healthy_adult(p) {
                    let e = never.entry(p.id).or_default();
                    if is_working(p) {
                        e.calisti = true;
                    } else if !e.calisti {
                        e.saglikli_gun += 1;
                        if !e.bildirildi {
                            if let Some(f) = never_worked(&ctx, day, p.id, hane, e.saglikli_gun) {
                                e.bildirildi = true;
                                col.once(format!("{}:calismadi", p.id), Some(f));
                            }
                        }
                    }
                }
            }

            let burials = sim.burials();
            for b in &burials[last_burials..] {
                dead_ids.insert(b.person);
            }
            last_burials = burials.len();
            for p in sim.people() {
                if dead_ids.contains(&p.id) {
                    col.once(
                        format!("{}:olu", p.id),
                        dead_person_action(&ctx, day, p.id, p.home as u32).map(|mut f| {
                            f.tik = Some(sim.tick());
                            f
                        }),
                    );
                }
            }

            if karo_gun && karo_dk >= ORNEK_MINUTE {
                steps = 0;
                while tick_minute(&sim) != karo_dk && steps < max_steps {
                    sim.step();
                    steps += 1;
                }
                let kday = sim.day();
                for ((x, y), n) in karo_tiles(&sim) {
                    col.once(
                        format!("karo:{kday}:{karo_dk}:{x}:{y}"),
                        tile_crowd(&ctx, kday, karo_dk, x, y, n),
                    );
                }
            }

            // Gün içi (dakika > 0) bulgular her zaman içinde bulunulan yıla aittir (17).
            for f in &mut col.findings[midday_start..] {
                f.yil = f.gun / u64::from(DAYS_PER_YEAR) + 1;
            }

            // Yıl sonu sayaçları CSV ile aynı sınırda okunur: gün sonu 00:00.
            // Eski sınır (son gün 18:30) bir akşamı dışarıda bırakıyordu.
            steps = 0;
            while tick_minute(&sim) != 0 && steps < max_steps {
                sim.step();
                steps += 1;
            }
            let gday = sim.day();
            if gday % u64::from(DAYS_PER_YEAR) == 0 && gday > 0 {
                let day = gday;
                let yil = gday / u64::from(DAYS_PER_YEAR);
                let s = sim.stats();
                let t = sim.town_stats();

                if let Some((tahil0, isgunu0)) = winter_start.take() {
                    col.once(
                        format!("kis:{yil}"),
                        winter_harvest(
                            &ctx,
                            day,
                            s.output[0] - tahil0,
                            t.job_work_days[0].saturating_sub(isgunu0),
                        ),
                    );
                }

                if let Some(f) = money_drift(&ctx, day, initial_money, s.money_cents) {
                    col.once("para".into(), Some(f));
                }
                for (alan, deger) in [
                    ("stats:mean_wealth", s.mean_wealth),
                    ("stats:gini", s.gini),
                    ("stats:mean_trust", s.mean_trust),
                    ("stats:personality_std", s.personality_std),
                    ("stats:genome_personality_diff", s.genome_personality_diff),
                    ("stats:spouse_convergence", s.spouse_convergence),
                    ("stats:mean_friends", s.mean_friends),
                    ("stats:household_gini", s.household_gini),
                    ("stats:adult_gini", s.adult_gini),
                    ("stats:top10_share", s.top10_share),
                    ("stats:top10_household_share", s.top10_household_share),
                    ("stats:wealth_mobility", s.wealth_mobility),
                ] {
                    col.once(
                        format!("stats:{alan}"),
                        bad_number(&ctx, day, None, None, alan, deger, false),
                    );
                }
                for (i, deger) in s.mean_needs.iter().enumerate() {
                    col.once(
                        format!("stats:ihtiyac{i}"),
                        bad_number(&ctx, day, None, None, "mean_needs", *deger, true),
                    );
                }
                for (alan, deger) in [
                    ("stats:forest", f64::from(s.forest)),
                    ("stats:fish", f64::from(s.fish)),
                    ("stats:bread_price", f64::from(s.bread_price)),
                ] {
                    col.once(
                        format!("stats:{alan}"),
                        bad_number(&ctx, day, None, None, alan, deger, true),
                    );
                }

                let pop = s.population;
                if let Some(&once) = pop_hist.last() {
                    if !pop_crash_done {
                        if let Some(f) = population_year_drop(&ctx, day, once, pop) {
                            pop_crash_done = true;
                            col.once("nufus:yil".into(), Some(f));
                        }
                    }
                }
                pop_hist.push(pop);
                if pop_hist.len() > NUFUS_PENCERE_YIL {
                    let once = pop_hist[pop_hist.len() - 1 - NUFUS_PENCERE_YIL];
                    if !pop_boom_done {
                        if let Some(f) = population_boom(&ctx, day, once, pop, NUFUS_PENCERE_YIL) {
                            pop_boom_done = true;
                            col.once("nufus:patlama".into(), Some(f));
                        }
                    }
                    if !pop_crash_done {
                        if let Some(f) = population_crash(&ctx, day, once, pop, NUFUS_PENCERE_YIL) {
                            pop_crash_done = true;
                            col.once("nufus:cokus".into(), Some(f));
                        }
                    }
                }

                // Kişi başı toplam stok (kişi çantası + hane ambarı).
                let people = sim.people();
                let mut total = 0.0f64;
                let mut reps: BTreeMap<usize, u32> = BTreeMap::new();
                for p in people {
                    for g in MALLAR {
                        total += f64::from(p.inventory[g]);
                    }
                    reps.entry(p.home).or_insert(p.id);
                }
                for (home, id) in reps {
                    if let Some(d) = sim.person_detail(id) {
                        for g in MALLAR {
                            let v = d.household_stock[g];
                            col.once(
                                format!("hane:{home}:stok:{}", g.label()),
                                negative_stock(
                                    &ctx,
                                    day,
                                    None,
                                    Some(home as u32),
                                    g.label(),
                                    f64::from(v),
                                ),
                            );
                            total += f64::from(v);
                        }
                    }
                }
                let per_capita = if pop > 0 { total / pop as f64 } else { 0.0 };
                stock_hist.push((yil, per_capita));
                if !stock_done {
                    if let Some(f) = stock_growth(&ctx, day, &stock_hist) {
                        stock_done = true;
                        col.once("stok:buyume".into(), Some(f));
                    }
                }

                if let Err(e) = sim.verify_property_invariants() {
                    col.once(
                        format!("parsel:{yil}:{e}"),
                        property_invariant(&ctx, day, &e),
                    );
                }

                let mut alive: BTreeSet<u32> = BTreeSet::new();
                for p in sim.people() {
                    alive.insert(p.id);
                    match age_prev.get(&p.id) {
                        Some(&(pg, pa)) => {
                            col.once(
                                format!("{}:yasyas:{}", p.id, yil),
                                age_frozen(&ctx, day, p.id, p.home as u32, pg, pa, p.age_days),
                            );
                        }
                        None => {}
                    }
                    age_prev.insert(p.id, (day, p.age_days));
                }
                age_prev.retain(|id, _| alive.contains(id));
                never.retain(|id, _| alive.contains(id));

                match t.mayor_id {
                    Some(id) => match mayor {
                        Some((mid, start)) if mid == id => {
                            let sure = (yil - start + 1) as u32;
                            if !mayor_done {
                                if let Some(f) = mayor_tenure(&ctx, day, id, sure) {
                                    mayor_done = true;
                                    col.once("muhtar".into(), Some(f));
                                }
                            }
                        }
                        _ => mayor = Some((id, yil)),
                    },
                    None => mayor = None,
                }

                let deltalar: [u64; 7] =
                    std::array::from_fn(|i| t.job_work_days[i].saturating_sub(prev_job_days[i]));
                prev_job_days = t.job_work_days;
                col.once(
                    format!("meslek:{yil}"),
                    profession_dominance(&ctx, day, &deltalar),
                );

                out.years_observed = yil as u32;
                out.yillik_ornek += 1;
            }

            if sim.people().is_empty() {
                out.status = RunStatus::Extinct;
                break;
            }
        }
        Ok(col.findings)
    }));
    match attempt {
        Ok(Ok(findings)) => out.findings = findings,
        Ok(Err(e)) => {
            out.status = RunStatus::Panic;
            out.detail = Some(e);
        }
        Err(e) => {
            out.status = RunStatus::Panic;
            out.detail = Some(
                e.downcast_ref::<String>()
                    .cloned()
                    .or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string()))
                    .unwrap_or_else(|| "Bilinmeyen panic".into()),
            );
        }
    }
    out
}

fn esc(v: &str) -> String {
    crate::metrics::quote(v)
}

fn threshold_table() -> String {
    let rows = [
        ("olumcul_yas", format!("yaş >= {MAX_YAS_YIL:.0} yıl"), "100+ yaşayan; otomatik ölüm nedeni değil, uyarı"),
        ("yas_donmasi", format!(">= {YAS_DONMASI_MIN_GUN} günde yaş artışı < %50"), "Yaşın ilerlememesi"),
        ("negatif_nan", "sonlu ve >= 0".into(), "İhtiyaç/kişilik/genom/ölçüm sayısal alanları"),
        ("negatif_stok", "stok >= 0".into(), "Kişi çantası ve hane ambarı"),
        ("para_sapmasi", "toplam kuruş == başlangıç".into(), "Para korunumu"),
        ("akraba_ebeveyn", format!("ebeveyn yaşı >= çocuk + {} yıl", MIN_EBEVEYN_YAS_GUN / DAYS_PER_YEAR as i64), "Kendi ebeveyni/yaş farkı"),
        ("akraba_es", "karşılıklı ve akraba olmayan eş".into(), "Kendi eşi, ebeveyn/çocuk evliliği, tutarsız eş"),
        ("mevsimsiz_tarim", format!("kış tarla işgünü başına <= {KIS_HASAT_TAHIL_ORANI:.2} tahıl, >= {KIS_HASAT_MIN_ISGUNU} işgünü"), "Kışın hasat/ekim düzeyi tahıl üretimi"),
        ("calismayan_yetiskin", format!(">= {CALISMAYAN_YETISKIN_GUN} sağlıklı gün"), "18–65 yaş, sağlık >= 0,55"),
        ("muhtar_surekli", format!(">= {MUHTAR_AYNI_KISI_YIL} yıl"), "Aynı kişi kesintisiz muhtar"),
        ("tek_meslek", format!("pay > {TEK_MESLEK_PAY:.2}, >= {TEK_MESLEK_MIN_ISGUNU} işgünü"), "Yıllık işgününün tek meslekte yığılması"),
        ("nufus_patlama", format!("{NUFUS_PENCERE_YIL} yılda >= 2×, taban {NUFUS_MIN}"), "Nüfus patlaması"),
        ("nufus_cokus", format!("{NUFUS_PENCERE_YIL} yılda <= {NUFUS_COKUS_KAT:.2}× veya yıllık > {NUFUS_YILLIK_DUSUS:.2}"), "Nüfus çöküşü"),
        ("stok_buyume", format!("{STOK_PENCERE_YIL} yıl artış, >= {STOK_BUYUME_KAT:.1}×"), "Kişi başı toplam stok eğilimi"),
        ("karo_yigilma", format!("> {KARO_YIGILMA_ESIK} açık kişi / karo, {KARO_ORNEKLEME_GUN} günde bir"), "Gün içi aynı karo yığılması"),
        ("parsel_cakismasi", "verify_property_invariants".into(), "Ev/parsel çakışması"),
        ("defin_canli_kesisimi", "ölü kimlik canlı listede olmamalı".into(), "Defin sonrası canlı listede görünen kimlik (aktör + tik kayıtlı)"),
    ];
    let mut md = String::from("| Denetim | Eşik | Açıklama |\n|---|---|---|\n");
    for (k, e, a) in rows {
        let _ = writeln!(md, "| `{k}` | {e} | {a} |");
    }
    md
}

fn report(exp: &Experiment, runs: &[RunAnomaly]) -> String {
    let mut md = format!(
        "# Anomali denetimi: {}\n\n{} tohum × {} koşul × {} yıl. Günlük örnek 1110. dakikada; karo yığılması {KARO_ORNEKLEME_GUN} günde bir dönüşümlü dakikada (1110 pazar içi, 1220 pazar sonrası); yıllık sayaçlar yıl sonu 00:00 sınırında (CSV ile aynı an).\n\n## Eşikler\n\n{}\n## Koşu özeti\n\n| Koşul | Profil | Tohum | Durum | Gözlenen yıl | Bulgu | Örnek | Koşu | Derleme |\n|---|---|---:|---|---:|---:|---|---|---|\n",
        exp.name,
        exp.seeds.len(),
        exp.conditions.len(),
        exp.years,
        threshold_table()
    );
    for r in runs {
        let durum = match r.status {
            RunStatus::Completed => "tamam".to_owned(),
            RunStatus::Extinct => "tükendi".to_owned(),
            RunStatus::Panic => format!("hata: {}", r.detail.as_deref().unwrap_or("—")),
        };
        let _ = writeln!(
            md,
            "| {} | {} | {} | {durum} | {} | {} | {} | `{}` | `{}` |",
            r.condition,
            r.profil,
            r.seed,
            r.years_observed,
            r.findings.len(),
            format!("{} günlük, {} yıllık", r.gunluk_ornek, r.yillik_ornek),
            r.run_id,
            r.build_id
        );
    }

    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    for r in runs {
        for f in &r.findings {
            *counts.entry(f.denetim).or_insert(0) += 1;
        }
    }
    md.push_str("\n## Denetim bazında bulgular\n\n| Denetim | Bulgu |\n|---|---:|\n");
    for (k, n) in counts {
        let _ = writeln!(md, "| `{k}` | {n} |");
    }

    md.push_str("\n## Bulgular\n\nHer denetimden en çok 50 satır burada; tamamı `anomali.csv` içinde.\n\n| Denetim | Koşul | Tohum | Gün | Tik | Yıl | Kişi | Hane | Ölçüm | Eşik | Açıklama |\n|---|---|---|---:|---:|---:|---:|---:|---|---|---|\n");
    let mut per_check: BTreeMap<&str, usize> = BTreeMap::new();
    for r in runs {
        for f in &r.findings {
            let n = per_check.entry(f.denetim).or_insert(0);
            if *n >= 50 {
                continue;
            }
            *n += 1;
            let _ = writeln!(
                md,
                "| `{}` | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |",
                f.denetim,
                f.kosul,
                f.tohum,
                f.gun,
                f.tik.map_or_else(|| "—".into(), |x| x.to_string()),
                f.yil,
                f.kisi.map_or_else(|| "—".into(), |x| x.to_string()),
                f.hane.map_or_else(|| "—".into(), |x| x.to_string()),
                f.olcum,
                f.esik,
                f.aciklama
            );
        }
    }
    if runs.iter().all(|r| r.findings.is_empty()) {
        md.push_str("\nBulgu yok.\n");
    }

    md.push_str(
        "\n## Sınırlar ve eksik erişim\n\n- Kişi başına gerçek çalışma saati sayacı `kb-core` dışa açık değil; \"hiç çalışmayan yetişkin\" iş/`plan_reason` örneklerinden çıkarılıyor. Kesin saat muhasebesi için kişi işgünü erişimi gerekir.\n- Gün içi konum ve faaliyet yalnız `Sim::snapshot()` anlık görüntüsünden okunabiliyor; yığılma 30 günde bir dönüşümlü dakikada örnekleniyor (1110 pazar içi, 1220 pazar sonrası/kapanış).\n- \"defin_canli_kesisimi\" yalnız kimlik yeniden canlanmasını yakalar (gömü kaydı ↔ yaşayan kimlik); bulguda aktör (kişi/hane), gün ve tik kaydı vardır. Ölümden sonraki tekil işlem günlüğü dışa açık değil.\n- Muhtar süresi `TownStats::mayor_id` yıllık örneklerinden sayılır; seçim kazananı kimliği ayrı erişim değil.\n- Ücret ve fiyat kelepçe sayaçları (ham teklif/fark) dışa açık olmadığından bu kartta denetlenmedi.\n",
    );
    md
}

fn csv(runs: &[RunAnomaly]) -> String {
    let mut out = String::from("denetim,kosul,tohum,gun,tik,yil,kisi,hane,olcum,esik,aciklama,kosu_id,sema_surumu,profil,derleme_id\n");
    for r in runs {
        for f in &r.findings {
            let _ = writeln!(
                out,
                "{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
                esc(f.denetim),
                esc(&f.kosul),
                f.tohum,
                f.gun,
                f.tik.map_or_else(String::new, |x| x.to_string()),
                f.yil,
                f.kisi.map_or_else(String::new, |x| x.to_string()),
                f.hane.map_or_else(String::new, |x| x.to_string()),
                esc(&f.olcum),
                esc(&f.esik),
                esc(&f.aciklama),
                esc(&r.run_id),
                crate::metadata::SCHEMA,
                esc(&r.profil),
                esc(&r.build_id)
            );
        }
    }
    out
}

pub fn experiment(path: &Path) -> Result<bool, Box<dyn std::error::Error>> {
    let exp = Experiment::read(path)?;
    let base = path.parent().unwrap_or(Path::new("."));
    let conditions: Vec<_> = exp
        .conditions
        .iter()
        .map(|c| c.load(base))
        .collect::<std::result::Result<_, _>>()?;
    let jobs: Vec<_> = (0..conditions.len())
        .flat_map(|c| exp.seeds.iter().map(move |&seed| (c, seed)))
        .collect();
    let out_dir = Path::new("deney_sonuclari").join(&exp.name);
    fs::create_dir_all("deney_sonuclari")?;
    fs::create_dir(&out_dir).map_err(|e| {
        format!(
            "{}: {e} (yeniden koşmak için farklı deney adı kullanın)",
            out_dir.display()
        )
    })?;
    let runs: Vec<_> = jobs
        .into_par_iter()
        .map(|(i, seed)| {
            let r = run_one(&conditions[i], &exp.conditions[i].name, seed, exp.years);
            eprintln!("anomali {} / {}: {:?}", r.condition, r.seed, r.status);
            r
        })
        .collect();
    fs::write(out_dir.join("anomali.md"), report(&exp, &runs))?;
    fs::write(out_dir.join("anomali.csv"), csv(&runs))?;
    println!("Sonuç: {}", out_dir.display());
    Ok(runs.iter().all(|r| r.status != RunStatus::Panic))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx() -> Ctx<'static> {
        Ctx {
            kosul: "test",
            tohum: 7,
        }
    }

    #[test]
    fn extreme_age_triggers() {
        let c = ctx();
        let f = extreme_age(&c, 36_000, 3, 1, 101.5).unwrap();
        assert_eq!(f.denetim, "olumcul_yas");
        assert!(extreme_age(&c, 36_000, 3, 1, 87.0).is_none());
    }

    #[test]
    fn age_frozen_triggers() {
        let c = ctx();
        let f = age_frozen(&c, 1_000, 4, 2, 600, 2_000, 2_000).unwrap();
        assert_eq!(f.denetim, "yas_donmasi");
        assert!(age_frozen(&c, 1_000, 4, 2, 600, 2_000, 2_400).is_none());
        assert!(age_frozen(&c, 800, 4, 2, 600, 2_000, 1_990).is_none());
    }

    #[test]
    fn bad_number_triggers() {
        let c = ctx();
        assert_eq!(
            bad_number(&c, 1, Some(1), Some(0), "x", f64::NAN, true)
                .unwrap()
                .denetim,
            "negatif_nan"
        );
        assert_eq!(
            bad_number(&c, 1, Some(1), Some(0), "x", -3.0, true)
                .unwrap()
                .denetim,
            "negatif_nan"
        );
        assert!(bad_number(&c, 1, Some(1), Some(0), "x", -0.4, false).is_none());
        assert!(bad_number(&c, 1, Some(1), Some(0), "x", 0.2, true).is_none());
    }

    #[test]
    fn negative_stock_triggers() {
        let c = ctx();
        assert_eq!(
            negative_stock(&c, 1, Some(1), Some(0), "tahıl", -0.1)
                .unwrap()
                .denetim,
            "negatif_stok"
        );
        assert!(negative_stock(&c, 1, Some(1), Some(0), "tahıl", f64::INFINITY).is_some());
        assert!(negative_stock(&c, 1, Some(1), Some(0), "tahıl", 2.0).is_none());
    }

    #[test]
    fn money_drift_triggers() {
        let c = ctx();
        assert_eq!(
            money_drift(&c, 1, 1_000, 999).unwrap().denetim,
            "para_sapmasi"
        );
        assert!(money_drift(&c, 1, 1_000, 1_000).is_none());
    }

    #[test]
    fn kinship_parent_triggers() {
        let c = ctx();
        assert!(kinship_parent(&c, 1, 5, 0, 5, 100, Some(100), true, false).is_some());
        assert!(kinship_parent(&c, 1, 5, 0, 9, 100, Some(100), false, true).is_some());
        assert!(kinship_parent(&c, 1, 5, 0, 9, 100, Some(200), false, false).is_some());
        assert!(kinship_parent(
            &c,
            1,
            5,
            0,
            9,
            100,
            Some(100 + MIN_EBEVEYN_YAS_GUN as u32),
            false,
            false
        )
        .is_none());
    }

    #[test]
    fn kinship_spouse_triggers() {
        let c = ctx();
        assert!(kinship_spouse(&c, 1, 5, 0, 5, false, None).is_some());
        assert!(kinship_spouse(&c, 1, 5, 0, 9, true, None).is_some());
        assert!(kinship_spouse(&c, 1, 5, 0, 9, false, Some(11)).is_some());
        assert!(kinship_spouse(&c, 1, 5, 0, 9, false, None).is_none());
    }

    #[test]
    fn winter_harvest_triggers() {
        let c = ctx();
        let f = winter_harvest(&c, 1, 100.0, 50).unwrap();
        assert_eq!(f.denetim, "mevsimsiz_tarim");
        assert!(winter_harvest(&c, 1, 10.0, 50).is_none());
        assert!(winter_harvest(&c, 1, 100.0, 10).is_none());
    }

    #[test]
    fn never_worked_triggers() {
        let c = ctx();
        assert_eq!(
            never_worked(&c, 1, 2, 0, CALISMAYAN_YETISKIN_GUN)
                .unwrap()
                .denetim,
            "calismayan_yetiskin"
        );
        assert!(never_worked(&c, 1, 2, 0, CALISMAYAN_YETISKIN_GUN - 1).is_none());
    }

    #[test]
    fn mayor_tenure_triggers() {
        let c = ctx();
        assert_eq!(
            mayor_tenure(&c, 1, 2, MUHTAR_AYNI_KISI_YIL)
                .unwrap()
                .denetim,
            "muhtar_surekli"
        );
        assert!(mayor_tenure(&c, 1, 2, MUHTAR_AYNI_KISI_YIL - 1).is_none());
    }

    #[test]
    fn profession_dominance_triggers() {
        let c = ctx();
        let mut d = [10u64; 7];
        d[0] = 5_000;
        assert_eq!(
            profession_dominance(&c, 1, &d).unwrap().denetim,
            "tek_meslek"
        );
        assert!(profession_dominance(&c, 1, &[100; 7]).is_none());
        assert!(profession_dominance(&c, 1, &[1, 1, 1, 1, 1, 1, 10]).is_none());
    }

    #[test]
    fn population_checks_trigger() {
        let c = ctx();
        assert_eq!(
            population_boom(&c, 1, 50, 100, 10).unwrap().denetim,
            "nufus_patlama"
        );
        assert_eq!(
            population_crash(&c, 1, 100, 50, 10).unwrap().denetim,
            "nufus_cokus"
        );
        assert_eq!(
            population_year_drop(&c, 1, 100, 70).unwrap().denetim,
            "nufus_cokus"
        );
        assert!(population_boom(&c, 1, 10, 20, 10).is_none());
        assert!(population_crash(&c, 1, 10, 5, 10).is_none());
        assert!(population_year_drop(&c, 1, 100, 80).is_none());
    }

    #[test]
    fn stock_growth_triggers() {
        let c = ctx();
        let history: Vec<_> = (0..STOK_PENCERE_YIL)
            .map(|i| (i as u64, 10.0 + i as f64))
            .collect();
        assert_eq!(
            stock_growth(&c, 1, &history).unwrap().denetim,
            "stok_buyume"
        );
        let flat: Vec<_> = (0..STOK_PENCERE_YIL).map(|i| (i as u64, 10.0)).collect();
        assert!(stock_growth(&c, 1, &flat).is_none());
    }

    #[test]
    fn yil_siniri_gece_yarisinda_tamamlanan_yildir() {
        let c = ctx();
        assert_eq!(extreme_age(&c, 120, 3, 1, 101.5).unwrap().yil, 2);
        assert_eq!(extreme_age(&c, 119, 3, 1, 101.5).unwrap().yil, 2);
        assert_eq!(extreme_age(&c, 0, 3, 1, 101.5).unwrap().yil, 1);
    }

    #[test]
    fn karo_dakika_doner_ve_pazari_kapsar() {
        let mut mins: Vec<_> = (0..5).map(|k| karo_dakika(30 + k * KARO_ORNEKLEME_GUN)).collect();
        mins.sort();
        assert_eq!(mins, KARO_DAKIKALAR.to_vec());
        assert!(mins.contains(&1110) && mins.contains(&1220));
    }

    #[test]
    fn tile_crowd_triggers() {
        let c = ctx();
        assert_eq!(
            tile_crowd(&c, 1, 1110, 10, 20, KARO_YIGILMA_ESIK + 1)
                .unwrap()
                .denetim,
            "karo_yigilma"
        );
        assert!(tile_crowd(&c, 1, 1220, 10, 20, KARO_YIGILMA_ESIK).is_none());
    }

    #[test]
    fn property_invariant_triggers() {
        let c = ctx();
        assert_eq!(
            property_invariant(&c, 1, "çakışma").unwrap().denetim,
            "parsel_cakismasi"
        );
    }

    #[test]
    fn dead_person_action_triggers() {
        let c = ctx();
        assert_eq!(
            dead_person_action(&c, 1, 2, 0).unwrap().denetim,
            "defin_canli_kesisimi"
        );
    }

    #[test]
    fn ornek_ve_kimlik() {
        let mut r = run_one(&crate::config::Bots(vec![]), "test", 7, 1);
        let meta = crate::metadata::Metadata::new("test", 7, 1, Default::default());
        r.findings.push(extreme_age(&ctx(), 1, 1, 0, 101.).unwrap());
        let data = csv(std::slice::from_ref(&r));
        assert!(data.contains(&meta.build_id) && data.contains(&meta.run_id));
        let exp = Experiment { name: "test".into(), seeds: vec![7], years: 1,
            conditions: vec![], verify_determinism: false };
        let md = report(&exp, &[r]);
        assert!(md.contains(&meta.build_id) && md.contains(&meta.run_id));
        assert!(md.contains(&format!("{} günlük, 1 yıllık", DAYS_PER_YEAR)));
    }

    #[test]
    fn collector_caps_and_dedups() {
        let c = ctx();
        let mut col = Collector::new();
        col.once("a".into(), extreme_age(&c, 1, 1, 0, 101.0));
        col.once("a".into(), extreme_age(&c, 1, 1, 0, 101.0));
        assert_eq!(col.findings.len(), 1);
    }
}

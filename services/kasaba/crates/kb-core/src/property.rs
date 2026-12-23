//! Faz M — Mülkiyet, parsel sicili, tasarruf, kira/yarıcılık, ipotek, baraka ve piyasa veri modeli.
//!
//! İlkeler:
//! - Bir karo en çok bir faal parsele aittir (`tile_to_plot` değişmezi).
//! - Ortak alanlar (`Forest`, `Pasture`, `Lake`) ve kamusal altyapı (`PublicInfra`) satılamaz,
//!   rehnedilemez, işgal edilemez ve tarlaya çevrilemez.
//! - Tapu (`OwnerRef`) ile ikamet (`Residence`) ayrıdır: taşınma tapuyu silmez; misafir ayrı
//!   hane kalır; açıkta kalan için sahte ev indeksi oluşturulmaz.
//! - Çift taraflı defter ve para korunumu: tüm teklif emanetleri ve pasif göçmen/sürgün
//!   hesapları `total_escrow_cents()` üzerinden `Sim::public_money()` toplamına girer.

use crate::{
    economy::Household,
    map::{Tile, TownMap},
    sim::spots::spot_hash,
    BuildingKind, BuildingView, Ground, OwnerRef, PlotId, PlotKind, PlotView, ResidenceKind,
    TenureStatus,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

/// Bir hanenin güncel barınma biçimi (tapu mülkiyetinden bağımsızdır).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Residence {
    /// Kendi özel tapulu veya mîrî tasarruflu konutunda oturuyor.
    OwnRight { plot_id: PlotId, building_id: usize },
    /// Özel kira sözleşmesiyle başkasının evinde oturuyor.
    Rented {
        plot_id: PlotId,
        building_id: usize,
        contract_id: u32,
    },
    /// Akraba/yakın yanında misafir (ayrı iktisadi hane; kasa/stok/bot ayrı, yatak kapasitesi ortak).
    Guest {
        host_home: usize,
        building_id: usize,
    },
    /// Boş mîrî arazide kurulu barakada oturuyor (hukuki statü `ShackRecord`'da).
    Shack { plot_id: PlotId, building_id: usize },
    /// Konutsuz, güvenli açık uyku karosunda barınıyor (sahte bina indeksi yok).
    Outdoors { sleep_tile: Tile },
}

impl Residence {
    pub fn kind(self) -> ResidenceKind {
        match self {
            Self::OwnRight { .. } => ResidenceKind::OwnRight,
            Self::Rented { .. } => ResidenceKind::Rented,
            Self::Guest { .. } => ResidenceKind::Guest,
            Self::Shack { .. } => ResidenceKind::Shack,
            Self::Outdoors { .. } => ResidenceKind::Outdoors,
        }
    }

    pub fn building_id(self) -> Option<usize> {
        match self {
            Self::OwnRight { building_id, .. }
            | Self::Rented { building_id, .. }
            | Self::Guest { building_id, .. }
            | Self::Shack { building_id, .. } => Some(building_id),
            Self::Outdoors { .. } => None,
        }
    }

    pub fn plot_id(self) -> Option<PlotId> {
        match self {
            Self::OwnRight { plot_id, .. }
            | Self::Rented { plot_id, .. }
            | Self::Shack { plot_id, .. } => Some(plot_id),
            Self::Guest { .. } | Self::Outdoors { .. } => None,
        }
    }
}

/// Sicildeki tekil arazi/yapı parseli.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Plot {
    pub id: PlotId,
    pub kind: PlotKind,
    /// Sıralı, benzersiz karo kümesi; alan = `tiles.len()`.
    pub tiles: Vec<Tile>,
    /// Kapı veya erişim noktası karosu.
    pub access_tile: Tile,
    /// Toprak/inşa niteliği (`500..=1000`, sabit nokta ×1000).
    pub quality: u16,
    /// Taşkın/su kenarı riski (`0..=600`, sabit nokta ×1000).
    pub flood_risk: u16,
    /// Pazar/yol erişim puanı (`0..=1000`, `nav_version` değiştikçe yenilenir).
    pub access_score: u16,
    /// Pazar kapısına yaklaşık yol/Manhattan uzaklığı (karo eşdeğeri; rant eğimi için).
    pub dist_to_market: u16,
    pub building_id: Option<usize>,
    pub field_id: Option<usize>,
    /// Birincil / temsilci malik.
    pub owner: OwnerRef,
    /// Bölünemeyen mirasta tamsayı pay defteri (toplam = 10_000 baz puan; mîrîde boş).
    #[serde(default)]
    pub shares: Vec<(OwnerRef, u16)>,
    /// Ortak erişim rejimi (`Forest`, `Pasture`, `Lake`): satılamaz, rehnedilemez, işgal edilemez.
    #[serde(default)]
    pub common_access: bool,
    pub parent_plot: Option<PlotId>,
    pub archived: bool,
    /// Tarla ürün büyümesi (`0..=1`) ve toprak hazırlığı (`0..=1`).
    #[serde(default)]
    pub crop: f32,
    #[serde(default)]
    pub field_prep: f32,
    /// Mevcut ekili ürünü eken hane kimliği (`house_id`); devirde ürün hakkını korur.
    #[serde(default)]
    pub planted_by_house: Option<u32>,
    #[serde(default)]
    pub planted_contract_id: Option<u32>,
    /// Yapı fiziksel kalitesi (`0..=1000`; normal ev ~750, yeni baraka ~200).
    #[serde(default)]
    pub structure_quality: u16,
    /// Af/tescil sonrası kısa spekülasyon önleme devir beklemesi.
    #[serde(default)]
    pub transfer_lock_until: u64,
    #[serde(default)]
    pub last_transfer_day: u64,
    /// Kayıt sürümü (her el değiştirmede artar).
    #[serde(default)]
    pub version: u32,
}

impl Plot {
    pub fn area(&self) -> u16 {
        self.tiles.len() as u16
    }

    pub fn is_private(&self) -> bool {
        matches!(self.owner, OwnerRef::Household(_) | OwnerRef::Person(_))
    }

    /// Bir mevcut ipoteğin fiziksel teminatı el değiştirse de yerinde kalır.
    pub(crate) fn intact_collateral(&self) -> bool {
        !self.archived && !self.tiles.is_empty() && !self.common_access
    }

    pub fn is_council(&self) -> bool {
        self.owner == OwnerRef::Council
    }

    pub fn is_co_owned(&self) -> bool {
        self.shares.len() > 1
    }

    /// Tek malik ataması (pay defterini tutarlı tutar).
    pub fn set_sole_owner(&mut self, owner: OwnerRef, day: u64) {
        self.owner = owner;
        self.shares = match owner {
            OwnerRef::Council => Vec::new(),
            other => vec![(other, 10_000)],
        };
        self.last_transfer_day = day;
        self.version = self.version.saturating_add(1);
    }

    /// Paylı malik ataması (paylar toplamı 10_000 olacak şekilde normalize edilir).
    pub fn set_co_owners(&mut self, mut shares: Vec<(OwnerRef, u16)>, day: u64) {
        shares.retain(|&(_, bps)| bps > 0);
        shares.sort_by_key(|&(o, _)| o);
        // Aynı malikin paylarını birleştir.
        let mut merged: Vec<(OwnerRef, u16)> = Vec::new();
        for (o, bps) in shares {
            if let Some(last) = merged.last_mut().filter(|(lo, _)| *lo == o) {
                last.1 = last.1.saturating_add(bps);
            } else {
                merged.push((o, bps));
            }
        }
        if merged.is_empty() {
            self.set_sole_owner(OwnerRef::Council, day);
            return;
        }
        let sum: u32 = merged.iter().map(|&(_, b)| u32::from(b)).sum();
        if sum != 10_000 && sum > 0 {
            let mut acc = 0u16;
            for (_, b) in &mut merged {
                let scaled = ((u32::from(*b) * 10_000) / sum) as u16;
                *b = scaled;
                acc = acc.saturating_add(scaled);
            }
            merged.retain(|&(_, b)| b > 0);
            if merged.is_empty() {
                self.set_sole_owner(OwnerRef::Council, day);
                return;
            }
            let rem = 10_000u16.saturating_sub(acc);
            if rem > 0 {
                merged[0].1 = merged[0].1.saturating_add(rem);
            }
        }
        // En büyük paylı (eşitlikte küçük ID) birincil temsilci olur.
        self.owner = merged
            .iter()
            .max_by(|a, b| a.1.cmp(&b.1).then_with(|| b.0.cmp(&a.0)))
            .map(|&(o, _)| o)
            .unwrap_or(OwnerRef::Council);
        self.shares = merged;
        self.last_transfer_day = day;
        self.version = self.version.saturating_add(1);
    }
}

/// Mîrî tasarruf amacı.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum TenurePurpose {
    Occupy,
    Cultivate,
}

/// Mîrî tasarruf hakkı kaydı (çıplak mülkiyet mecliste, kullanım hakkı hanede).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TenureGrant {
    pub plot_id: PlotId,
    pub holder_house_id: u32,
    pub purpose: TenurePurpose,
    pub granted_day: u64,
    /// Tasarruf hakkının son fiilî kullanım günü (ekim/hasat/ikamet/kira ödemesi).
    /// Mahlûl (kullanılmayan hakkın meclise dönüşü) denetiminde kullanılır.
    #[serde(default)]
    pub last_active_day: u64,
    /// Konut için haftalık mîrî kullanım bedeli (kuruş); tarlada 0.
    pub weekly_fee_cents: u64,
    /// Tarla için gerçekleşen hasattan aynî öşür oranı (baz puan, ör. 1000 = %10); konutta 0.
    pub tithe_bps: u16,
    pub next_due_day: u64,
    pub arrears_cents: u64,
    pub unpaid_periods: u8,
    pub notice_day: Option<u64>,
    pub disputed: bool,
}

/// Özel kira / ortakçılık sözleşme türü.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ContractKind {
    /// Konut kirası (haftalık sabit kuruş).
    HousingLease { weekly_rent_cents: u64 },
    /// Tarla sabit nakit kirası (mevsimlik sabit kuruş).
    FixedFieldLease { seasonal_rent_cents: u64 },
    /// Ortakçılık / yarıcılık (gerçekleşen hasattan pay, ör. 3500..=5000 bps).
    Sharecrop {
        landlord_share_bps: u16,
        landlord_provides_seed: bool,
    },
}

/// Özel kira veya ortakçılık sözleşmesi.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LeaseContract {
    pub id: u32,
    pub plot_id: PlotId,
    pub landlord: OwnerRef,
    pub tenant_house_id: u32,
    pub kind: ContractKind,
    pub start_day: u64,
    pub end_day: u64,
    pub next_due_day: u64,
    pub arrears_cents: u64,
    pub unpaid_periods: u8,
    pub notice_day: Option<u64>,
    pub disputed: bool,
}

/// İpotek / rehin durumu.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum LienStatus {
    Active,
    Notice,
    ForeclosureListed,
}

/// Özel tescilli parsel üzerine kurulan ipotek (rehin).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MortgageLien {
    /// Varissiz tereke: belediyeye kalan parsel önce rehinli olarak tasfiye edilir.
    #[serde(default)]
    pub(crate) estate: bool,
    pub id: u32,
    pub plot_id: PlotId,
    pub borrower_person_id: u32,
    pub borrower_house_id: u32,
    pub lender_person_id: u32,
    pub principal_cents: u64,
    pub balance_cents: u64,
    pub rate_bps: u16,
    pub valuation_cents: u64,
    pub start_day: u64,
    pub due_day: u64,
    pub notice_day: Option<u64>,
    pub status: LienStatus,
}

/// Baraka / fiilî işgalin hukuki statüsü (fiziksel kaliteden bağımsızdır).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ShackStatus {
    Informal,
    Tolerated,
    DemolitionNotice {
        notice_day: u64,
        urgent: bool,
    },
    /// Af tahsis belgesi (henüz tapu değildir; itiraz süresi ve bedel kapanınca tescil olur).
    AmnestyCertificate {
        granted_day: u64,
        fee_total_cents: u64,
        fee_paid_cents: u64,
        objection_until: u64,
    },
    Legalized,
}

/// Boş mîrî parselde kurulan baraka kaydı.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ShackRecord {
    pub plot_id: PlotId,
    pub building_id: usize,
    pub occupant_house_id: u32,
    pub started_day: u64,
    pub status: ShackStatus,
}

/// Açık piyasa ilanı türü.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ListingKind {
    CouncilAuction,
    CouncilNegotiated,
    PrivateSale,
    Foreclosure { lien_id: u32 },
    ForRentHousing,
    ForLeaseField,
}

/// İlan üzerine verilen fonlanmış teklif (emanet kuruşu `public_money()` içindedir).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Bid {
    pub bidder_house_id: u32,
    pub bidder_person_id: u32,
    pub amount_cents: u64,
    pub escrow_cents: u64,
    pub submitted_day: u64,
}

/// Piyasa ilanı.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MarketListing {
    pub id: u32,
    pub plot_id: PlotId,
    pub seller: OwnerRef,
    pub kind: ListingKind,
    pub listed_day: u64,
    pub close_day: u64,
    pub reserve_price_cents: u64,
    pub valuation_cents: u64,
    pub bids: Vec<Bid>,
    pub suspended_by_clerk: bool,
    pub suspension_reason: Option<String>,
    pub mayor_proposed_bid_idx: Option<usize>,
    pub disclosed_conflict: bool,
    pub concealed_conflict: bool,
    /// Satış veya kira nedeni (kronik ve nedensellik izi için).
    pub reason: String,
}

/// Emsal satış kaydı (fiyat keşfi ve merkez–çeper rant eğimi için).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SaleComp {
    pub day: u64,
    pub kind: PlotKind,
    pub area_tiles: u16,
    pub price_cents: u64,
    pub quality: u16,
    pub access_score: u16,
    pub flood_risk: u16,
    pub dist_to_market: u16,
    pub has_building: bool,
    pub structure_value_cents: u64,
    /// Af, haciz ve ihtilaflı satışlar emsal değildir (`arms_length = false`).
    pub arms_length: bool,
}

/// Kâtip denetimi için satış inceleme dosyası.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AuditCase {
    pub listing_id: u32,
    pub plot_id: PlotId,
    pub mayor_id: u32,
    pub buyer_house_id: u32,
    pub sale_price_cents: u64,
    pub valuation_cents: u64,
    pub best_other_bid_cents: u64,
    pub concealed_conflict: bool,
    pub floor_violation: bool,
    pub counterfactual_favoritism: bool,
    pub day: u64,
    pub audited: bool,
    pub upheld: bool,
}

/// Kümülatif mülkiyet sayaçları ve yıllık izleme serileri.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PropertyStats {
    pub council_sales_auction: u64,
    pub council_sales_negotiated: u64,
    pub private_sales: u64,
    pub favoritism_completed: u64,
    pub favoritism_attempted: u64,
    pub favoritism_detected: u64,
    pub favoritism_suspended: u64,
    pub clerk_audits: u64,
    pub clerk_false_positives: u64,
    pub evictions: u64,
    pub evictions_winter_deferred: u64,
    pub evictions_cured: u64,
    pub mortgages_issued: u64,
    pub foreclosures_completed: u64,
    pub foreclosures_unsold: u64,
    pub shacks_built: u64,
    pub shacks_demolished: u64,
    pub shacks_tolerated: u64,
    pub amnesties_certified: u64,
    pub amnesties_registered: u64,
    pub shacks_upgraded_to_house: u64,
    pub inheritance_splits: u64,
    pub inheritance_coowned: u64,
    pub inheritance_single_heir: u64,
    pub share_buyouts: u64,
    pub day_labor_shifts: u64,
    pub homeless_person_days_total: u64,
    pub homeless_person_days_winter: u64,
    pub shack_person_days_total: u64,
    pub guest_person_days_total: u64,
    pub council_tithe_grain_total: f64,
    pub council_miri_rent_cents_total: u64,
    /// Pazarlık satışlarında değerleme altı iskonto (baz puan, ör. 1500 = %15 iskonto).
    #[serde(default)]
    pub below_market_discounts_bps: Vec<u16>,
    /// Terk edilmiş mülk: boş konutun haftalık sayımı (boş konut süresi ölçümü).
    #[serde(default)]
    pub vacant_house_weeks_total: u64,
    /// Terk edilmiş mülk: kullanılmayan tasarruf hakkının meclise dönüşü (mahlûl).
    #[serde(default)]
    pub mahlul_reversions: u64,
    /// Terk edilmiş mülk: göçmüş malikçe açılan uzaktan ilan sayısı.
    #[serde(default)]
    pub remote_listings_opened: u64,
    /// Terk edilmiş mülk: göçmüş malikten kesilen bakım/vergi toplamı (kuruş).
    #[serde(default)]
    pub remote_upkeep_cents_total: u64,
}

/// Salt okunur mülkiyet, toprak eşitsizliği ve barınma ölçütleri (`kb-exp` & raporlama).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct PropertyMetrics {
    /// SF15: Özel tarla alanı Gini'si (tüm faal haneler dahil, hiç özel tarla yoksa None/NA).
    pub toprak_gini_ozel: Option<f64>,
    /// Tüm faal hanelere dağıtılmış işletme alanı (özel + mîrî + kira + yarıcı) Gini'si.
    pub toprak_gini_tasarruf: Option<f64>,
    /// En büyük %10 hanenin özel tarla alan payı (0..1).
    pub top10_tarla_payi: Option<f64>,
    /// Özel tarla karoları / tüm tarla karoları (0..1).
    pub ozel_tarla_payi: f64,
    /// Özel ücretli konut kiracısı hane / tüm yerleşik hane (0..1).
    pub konut_kiraci_orani: Option<f64>,
    /// SF16: Tamamı sabit nakit kirayla işlenen işletme / tüm faal tarım işletmesi (%0..100).
    pub tam_kiralik_isletme_orani_pct: Option<f64>,
    /// Mîrî tasarruflu konut/tarla oranı (0..1).
    pub miri_tasarruf_orani: Option<f64>,
    /// Konut kiracısı başına 60 günlük vadesi gelen kira / net geçim geliri p50 & p90.
    pub kira_gelir_p50: Option<f64>,
    pub kira_gelir_p90: Option<f64>,
    pub sifir_gelir_kiraci_n: u64,
    /// SF17: Tarla sabit kirası (kuruş/karo/mevsim) p50 & p90.
    pub tarla_kira_kurus_karo_p50: Option<f64>,
    pub tarla_kira_kurus_karo_p90: Option<f64>,
    /// En az bir ortakçılık sözleşmesiyle üreten işletme / tüm faal tarım işletmesi (0..1).
    pub yarici_isletme_orani: Option<f64>,
    /// Ortakçılıkla ekilen tarla karosu / tüm ekilen tarla karosu (0..1).
    pub yarici_alan_payi: Option<f64>,
    pub gundelikci_vardiya_n: u64,
    pub acikta_hane_n: usize,
    pub misafir_hane_n: usize,
    pub baraka_n: usize,
    pub barakada_kisi_n: usize,
    pub barinma_desteksiz_kisi_gun: u64,
    /// Ağa teşhis eşiği (≥3 yıl, ≥3 özel tarla, ≥%10 özel tarla, ≥2 toprak sözleşmesi).
    pub aga_hane_n: usize,
    pub net_toprak_geliri_payi: Option<f64>,
    pub tekrar_buyuk_malik_orani: Option<f64>,
    /// Kayırma ve kâtip denetimi ölçütleri.
    pub kayirma_n: u64,
    pub kayirma_orani: Option<f64>,
    pub kayirma_tespit_orani: Option<f64>,
    pub piyasa_alti_iskonto_p50: Option<f64>,
    /// Merkez–çeper boş konut arsası rant eğimi (ln(kuruş/karo) ~ uzaklık) ve örnek sayısı.
    pub rant_egimi: Option<f64>,
    pub rant_ornek_n: usize,
    /// Emsal yetersizken ayrı tanı olarak değerleme rant eğimi.
    pub degerleme_rant_egimi: Option<f64>,
    /// SF19: Ortak haklı kara karoları (orman + mera) / altyapı dışı tüm kara (%0..100).
    pub ortak_hak_alan_payi_pct: f64,
    /// Göl erişimi ayrı seri (%0..100).
    pub gol_ortak_alan_payi_pct: f64,
    // Özet olay sayaçları
    pub kamu_satis_n: u64,
    pub ozel_satis_n: u64,
    pub ipotek_n: u64,
    pub haciz_n: u64,
    pub tahliye_n: u64,
    pub af_n: u64,
    pub yikim_n: u64,
    pub baraka_eve_donusum_n: u64,
    /// Terk edilmiş mülk: kümülatif boş konut haftası (boş konut süresi).
    pub bos_konut_bos_hafta_toplam: u64,
    /// Terk edilmiş mülk: mahlûl iade sayısı.
    pub mahlul_n: u64,
    /// Terk edilmiş mülk: göçmüş malikin açık uzaktan kira ilanı sayısı.
    pub uzaktan_kira_n: u64,
    }

/// Kasaba mülkiyet sicili ve piyasa durumu (`Sim.property`).
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct PropertyRegistry {
    pub plots: BTreeMap<PlotId, Plot>,
    pub next_plot_id: PlotId,
    pub next_house_id: u32,
    pub next_contract_id: u32,
    pub next_lien_id: u32,
    pub next_listing_id: u32,
    /// Mîrî tasarruf hakları (`PlotId -> TenureGrant`).
    pub tenures: BTreeMap<PlotId, TenureGrant>,
    /// Özel kira ve yarıcılık sözleşmeleri (`ContractId -> LeaseContract`).
    pub contracts: BTreeMap<u32, LeaseContract>,
    /// Aktif ipotekler (`LienId -> MortgageLien`).
    pub liens: BTreeMap<u32, MortgageLien>,
    /// Baraka / fiilî işgal kayıtları (`PlotId -> ShackRecord`).
    pub shacks: BTreeMap<PlotId, ShackRecord>,
    /// Açık piyasa ilanları (`ListingId -> MarketListing`).
    pub listings: BTreeMap<u32, MarketListing>,
    /// Son satış emsalleri (en fazla 160 kayıt).
    pub comps: VecDeque<SaleComp>,
    /// Kâtip denetim dosyaları (en fazla 64 kayıt).
    pub audit_cases: VecDeque<AuditCase>,
    /// Kalıcı göç/sürgün maliklerinin tasfiye nakit hesapları (para korunumu içinde!).
    pub absentee_accounts: BTreeMap<u32, u64>,
    /// Meclis tahıl ambarı (mîrî öşür tahılı burada toplanır, gıda yardımına/pazara gider).
    pub council_grain_barn: f32,
    /// Ardışık haftalık kasa açığı sayacı (≥2 ardışık inceleme olmadan satış önerilmez).
    pub consecutive_deficit_weeks: u8,
    /// En son meclis parsel satış ilanı günü (parça parça özelleştirme temposu için).
    #[serde(default)]
    pub last_council_sale_day: u64,
    /// En son kâtip denetimi/iptali günü (`algılanan_denetim` için).
    pub recent_clerk_audit_day: Option<u64>,
    /// Ağa teşhis serisi: `house_id -> ardışık yıl`.
    pub aga_streak_years: BTreeMap<u32, u8>,
    /// Şimdiye kadar ağa eşiğine ulaşan haneler (tekrar/süreklilik ölçümü için).
    pub ever_aga_houses: BTreeMap<u32, u8>,
    /// Kümülatif sayaçlar.
    pub stats: PropertyStats,
    /// `TownMap.nav_version` senkronizasyon sürümü.
    pub nav_version_synced: u64,
    /// Karo -> faal `PlotId` O(1) dizini (0 = yok; serileştirmede atlanıp yüklemede yeniden kurulur).
    #[serde(skip)]
    pub tile_to_plot: Vec<PlotId>,
    /// Ayrıntılı mülkiyet karar izi halkası (en fazla 120 kayıt; hikâye/denetim için).
    #[serde(default)]
    pub decision_log: VecDeque<String>,
}

impl PropertyRegistry {
    /// Harita geometrisinden ve mevcut hanelerden deterministik başlangıç mîrî sicilini kurar.
    /// Hiçbir haneye başlangıçta özel tapu verilmez; tüm kurucu ev/tarlalar mîrî (meclis) başlar.
    pub(crate) fn init_from_map(map: &TownMap, homes: &mut [Household], seed: u64) -> Self {
        let mut reg = Self {
            next_plot_id: 1,
            next_house_id: 1,
            next_contract_id: 1,
            next_lien_id: 1,
            next_listing_id: 1,
            tile_to_plot: vec![0; usize::from(map.width) * usize::from(map.height)],
            ..Self::default()
        };

        let market_tile = map
            .building_index(BuildingKind::Market)
            .map(|i| map.door(i))
            .unwrap_or_else(|| map.tile(map.width / 2, map.height / 2));

        // 0. Mevcut hanelere benzersiz monoton house_id ata.
        for h in homes.iter_mut() {
            if h.house_id == 0 {
                h.house_id = reg.next_house_id;
                reg.next_house_id += 1;
            }
        }

        // 1. Mevcut binaları kaydet (evler: Residential, kamu/zanaat: PublicInfra).
        let mut bldg_to_plot = BTreeMap::<usize, PlotId>::new();
        for (bid, b) in map.buildings.iter().enumerate() {
            if b.w == 0 || b.h == 0 {
                continue;
            }
            let mut tiles = Vec::with_capacity(usize::from(b.w) * usize::from(b.h));
            for yy in b.y..b.y + u16::from(b.h) {
                for xx in b.x..b.x + u16::from(b.w) {
                    tiles.push(map.tile(xx, yy));
                }
            }
            tiles.sort_unstable();
            let door = map.door(bid);
            let kind = match b.kind {
                BuildingKind::House | BuildingKind::Shack => PlotKind::Residential,
                _ => PlotKind::PublicInfra,
            };
            let sq = if b.kind == BuildingKind::Shack {
                200
            } else {
                760
            };
            let pid = reg.insert_plot(
                map,
                market_tile,
                seed,
                kind,
                tiles,
                door,
                Some(bid),
                None,
                false,
                sq,
            );
            bldg_to_plot.insert(bid, pid);
        }

        // 2. Mevcut tarlaları kaydet (`PlotKind::Field`, mîrî).
        let mut field_to_plot = BTreeMap::<usize, PlotId>::new();
        for (fid, f_tiles) in map.fields.iter().enumerate() {
            if f_tiles.is_empty() {
                continue;
            }
            let mut tiles: Vec<Tile> = f_tiles
                .iter()
                .copied()
                .filter(|&t| reg.tile_to_plot.get(t as usize).copied().unwrap_or(0) == 0)
                .collect();
            tiles.sort_unstable();
            tiles.dedup();
            if tiles.is_empty() {
                continue;
            }
            let access = tiles[0];
            let pid = reg.insert_plot(
                map,
                market_tile,
                seed,
                PlotKind::Field,
                tiles,
                access,
                None,
                Some(fid),
                false,
                0,
            );
            field_to_plot.insert(fid, pid);
        }

        // 3. Dolu hanelerin mevcut ev ve tarlalarına mîrî tasarruf hakkı yaz (tapu DEĞİL!).
        for h in homes.iter_mut() {
            if h.members == 0 {
                h.residence = None;
                continue;
            }
            if let Some(&pid) = bldg_to_plot.get(&h.building_id) {
                reg.tenures.insert(
                    pid,
                    TenureGrant {
                        plot_id: pid,
                        holder_house_id: h.house_id,
                        purpose: TenurePurpose::Occupy,
                        granted_day: 0,
                        last_active_day: 0,
                        weekly_fee_cents: 15,
                        tithe_bps: 0,
                        next_due_day: 15,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
                h.residence = Some(Residence::OwnRight {
                    plot_id: pid,
                    building_id: h.building_id,
                });
            }
            if let Some(fid) = h.field_id {
                if let Some(&fpid) = field_to_plot.get(&fid) {
                    if let Some(p) = reg.plots.get_mut(&fpid) {
                        p.crop = h.crop;
                        p.field_prep = h.field_prep;
                        if h.crop > 0.01 {
                            p.planted_by_house = Some(h.house_id);
                        }
                    }
                    reg.tenures.insert(
                        fpid,
                        TenureGrant {
                            plot_id: fpid,
                            holder_house_id: h.house_id,
                            purpose: TenurePurpose::Cultivate,
                            granted_day: 0,
                        last_active_day: 0,
                            weekly_fee_cents: 0,
                            tithe_bps: 800, // %8 gerçekleşen sonbahar hasadından aynî öşür
                            next_due_day: 60,
                            arrears_cents: 0,
                            unpaid_periods: 0,
                            notice_day: None,
                            disputed: false,
                        },
                    );
                }
            }
        }

        // 4. Ortak erişimli doğal kaynakları ve kamusal altyapıyı kaydet.
        let mut forest_tiles = Vec::new();
        let mut pasture_tiles = Vec::new();
        let mut lake_tiles = Vec::new();
        let mut infra_tiles = Vec::new();
        let lake_set: std::collections::BTreeSet<Tile> = map.lake.iter().copied().collect();

        for i in 0..map.ground.len() {
            let t = i as Tile;
            if reg.tile_to_plot[i] != 0 {
                continue;
            }
            match map.ground[i] {
                Ground::Forest => forest_tiles.push(t),
                Ground::Pasture => pasture_tiles.push(t),
                Ground::Water | Ground::ShallowWater => {
                    if lake_set.contains(&t) {
                        lake_tiles.push(t);
                    } else {
                        infra_tiles.push(t);
                    }
                }
                Ground::Road
                | Ground::Plaza
                | Ground::Bridge
                | Ground::Floor
                | Ground::Wall
                | Ground::Gate
                | Ground::Rock
                | Ground::Sand => {
                    infra_tiles.push(t);
                }
                Ground::Grass | Ground::Dirt | Ground::Field => {}
            }
        }

        if !forest_tiles.is_empty() {
            let access = map.forest_gate;
            reg.insert_plot(
                map,
                market_tile,
                seed,
                PlotKind::Forest,
                forest_tiles,
                access,
                None,
                None,
                true,
                0,
            );
        }
        if !pasture_tiles.is_empty() {
            let access = pasture_tiles[0];
            reg.insert_plot(
                map,
                market_tile,
                seed,
                PlotKind::Pasture,
                pasture_tiles,
                access,
                None,
                None,
                true,
                0,
            );
        }
        if !lake_tiles.is_empty() {
            let access = lake_tiles[0];
            reg.insert_plot(
                map,
                market_tile,
                seed,
                PlotKind::Lake,
                lake_tiles,
                access,
                None,
                None,
                true,
                0,
            );
        }
        if !infra_tiles.is_empty() {
            let access = market_tile;
            reg.insert_plot(
                map,
                market_tile,
                seed,
                PlotKind::PublicInfra,
                infra_tiles,
                access,
                None,
                None,
                false,
                0,
            );
        }

        // 5. Kalan uygun boş Grass/Dirt alanları sabit taramayla 3×3 konut arsası / çorak mîrî parsellere böl.
        // Böylece meclis kasa ihtiyacıyla boş arsa/tarla satabilir, evsizler güvenli boş çorak arsaya baraka kurabilir.
        let mut vacant_res = 0usize;
        let mut vacant_waste = 0usize;
        for y in (8..map.height.saturating_sub(10)).step_by(5) {
            for x in (8..map.width.saturating_sub(10)).step_by(5) {
                // (3+2)x(3+2) güvenlik tamponu: başka parsel, yol, su, orman veya binaya çakışmasın.
                let mut ok = true;
                'blk: for yy in y.saturating_sub(1)..=y + 3 {
                    for xx in x.saturating_sub(1)..=x + 3 {
                        let t = map.tile(xx, yy);
                        let i = t as usize;
                        if !map.walkable(t)
                            || reg.tile_to_plot[i] != 0
                            || !matches!(map.ground[i], Ground::Grass | Ground::Dirt)
                        {
                            ok = false;
                            break 'blk;
                        }
                    }
                }
                if !ok {
                    continue;
                }
                let mut tiles = Vec::with_capacity(9);
                for yy in y..y + 3 {
                    for xx in x..x + 3 {
                        tiles.push(map.tile(xx, yy));
                    }
                }
                let door = map.tile(x + 1, y + 2);
                let dist = map.manhattan(door, market_tile);
                let (kind, cap_ok) = if dist <= 46 && vacant_res < 90 {
                    vacant_res += 1;
                    (PlotKind::Residential, true)
                } else if dist > 46 && vacant_waste < 90 {
                    vacant_waste += 1;
                    (PlotKind::Waste, true)
                } else {
                    (PlotKind::Waste, false)
                };
                if cap_ok {
                    reg.insert_plot(
                        map,
                        market_tile,
                        seed,
                        kind,
                        tiles,
                        door,
                        None,
                        None,
                        false,
                        0,
                    );
                }
            }
        }

        reg.nav_version_synced = map.nav_version;
        reg
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn insert_plot(
        &mut self,
        map: &TownMap,
        market_tile: Tile,
        seed: u64,
        kind: PlotKind,
        mut tiles: Vec<Tile>,
        access_tile: Tile,
        building_id: Option<usize>,
        field_id: Option<usize>,
        common_access: bool,
        structure_quality: u16,
    ) -> PlotId {
        tiles.sort_unstable();
        tiles.dedup();
        let id = self.next_plot_id;
        self.next_plot_id += 1;

        let dist = map.manhattan(access_tile, market_tile).min(u32::from(u16::MAX)) as u16;
        let access_score = (1000u32.saturating_sub(u32::from(dist) * 11)).clamp(80, 1000) as u16;

        // Nehir/göl kenarı taşkın riski ve deterministik toprak/konum niteliği.
        let (ax, ay) = map.xy(access_tile);
        let mut near_water = 0u16;
        for dy in -3i32..=3 {
            for dx in -3i32..=3 {
                let (nx, ny) = (ax as i32 + dx, ay as i32 + dy);
                if nx >= 0 && ny >= 0 && nx < map.width as i32 && ny < map.height as i32 {
                    let g = map.ground[map.tile(nx as u16, ny as u16) as usize];
                    if matches!(g, Ground::Water | Ground::ShallowWater) {
                        near_water = near_water.saturating_add(1);
                    }
                }
            }
        }
        let flood_risk = (near_water * 25).min(550);
        let h = spot_hash(seed, id, u64::from(access_tile), 0x9107);
        let quality_jitter = (h & 0xFF) as u32; // 0..255 (u32 çarpım: u16 taşması önlenir)
        let base_q = match kind {
            PlotKind::Field => 660 + ((quality_jitter * 300) / 255) as u16,
            PlotKind::Residential => 620 + ((quality_jitter * 320) / 255) as u16,
            PlotKind::Waste => 480 + ((quality_jitter * 240) / 255) as u16,
            _ => 700,
        };
        let quality = base_q.clamp(450, 1000);

        for &t in &tiles {
            if let Some(slot) = self.tile_to_plot.get_mut(t as usize) {
                *slot = id;
            }
        }
        self.plots.insert(
            id,
            Plot {
                id,
                kind,
                tiles,
                access_tile,
                quality,
                flood_risk,
                access_score,
                dist_to_market: dist,
                building_id,
                field_id,
                owner: OwnerRef::Council,
                shares: Vec::new(),
                common_access,
                parent_plot: None,
                archived: false,
                crop: 0.0,
                field_prep: 0.0,
                planted_by_house: None,
                planted_contract_id: None,
                structure_quality,
                transfer_lock_until: 0,
                last_transfer_day: 0,
                version: 1,
            },
        );
        id
    }

    /// Yükleme (deserialize) veya parsel bölünmesi sonrası `tile_to_plot` önbelleğini yeniler.
    pub(crate) fn rebuild_tile_index(&mut self, width: u16, height: u16) {
        let len = usize::from(width) * usize::from(height);
        self.tile_to_plot.clear();
        self.tile_to_plot.resize(len, 0);
        for (&pid, plot) in &self.plots {
            if plot.archived {
                continue;
            }
            for &t in &plot.tiles {
                if let Some(slot) = self.tile_to_plot.get_mut(t as usize) {
                    *slot = pid;
                }
            }
        }
    }

    /// `map.nav_version` değiştiğinde parsellerin erişim puanını günceller.
    pub(crate) fn sync_access_scores(&mut self, map: &TownMap, market_tile: Tile) {
        if self.nav_version_synced == map.nav_version {
            return;
        }
        // Yakın yol ve hizmet (kuyu/okul/şifahane) erişimi.
        let mut service_doors: Vec<Tile> = Vec::new();
        for (i, b) in map.buildings.iter().enumerate() {
            if b.construction >= 4
                && matches!(
                    b.kind,
                    BuildingKind::Well
                        | BuildingKind::School
                        | BuildingKind::Infirmary
                        | BuildingKind::Market
                )
            {
                service_doors.push(map.door(i));
            }
        }
        for plot in self.plots.values_mut() {
            if plot.archived {
                continue;
            }
            let dist = map
                .manhattan(plot.access_tile, market_tile)
                .min(u32::from(u16::MAX)) as u16;
            plot.dist_to_market = dist;
            let service_bonus = service_doors
                .iter()
                .map(|&sd| map.manhattan(plot.access_tile, sd))
                .min()
                .map(|d| 120u32.saturating_sub(d * 4))
                .unwrap_or(0);
            plot.access_score = (900u32.saturating_sub(u32::from(dist) * 10) + service_bonus)
                .clamp(80, 1000) as u16;
        }
        self.nav_version_synced = map.nav_version;
    }

    /// Karo hangi faal parsele ait?
    pub fn plot_at_tile(&self, tile: Tile) -> Option<PlotId> {
        self.tile_to_plot
            .get(tile as usize)
            .copied()
            .filter(|&id| id != 0)
    }

    /// Bina hangi faal parsele ait?
    pub fn plot_of_building(&self, building_id: usize) -> Option<PlotId> {
        self.plots
            .values()
            .find(|p| !p.archived && p.building_id == Some(building_id))
            .map(|p| p.id)
    }

    /// Tarla hangi faal parsele ait?
    pub fn plot_of_field(&self, field_id: usize) -> Option<PlotId> {
        self.plots
            .values()
            .find(|p| !p.archived && p.field_id == Some(field_id))
            .map(|p| p.id)
    }

    /// Bir parsel üzerinde aktif özel sözleşme var mı?
    pub fn active_contract_for_plot(&self, plot_id: PlotId) -> Option<&LeaseContract> {
        self.contracts.values().find(|c| c.plot_id == plot_id)
    }

    /// Bir parsel üzerinde aktif ipotek var mı?
    pub fn active_lien_for_plot(&self, plot_id: PlotId) -> Option<&MortgageLien> {
        self.liens.values().find(|l| l.plot_id == plot_id)
    }

    /// Bir parsel için açık piyasa ilanı var mı?
    pub fn active_listing_for_plot(&self, plot_id: PlotId) -> Option<&MarketListing> {
        self.listings.values().find(|l| l.plot_id == plot_id)
    }

    /// Kapalı devre para korunumu: tüm aktif teklif emanetleri + göçmen/sürgün tasfiye hesapları.
    pub fn total_escrow_cents(&self) -> u64 {
        let bids: u64 = self
            .listings
            .values()
            .flat_map(|l| l.bids.iter())
            .map(|b| b.escrow_cents)
            .sum();
        let abs: u64 = self.absentee_accounts.values().copied().sum();
        bids + abs
    }

    /// `BuildingView` alanlarını sicille senkronize eder (`owner_household` artık GERÇEK özel maliktir).
    pub(crate) fn sync_building_views(
        &self,
        buildings: &mut [BuildingView],
        homes: &[Household],
        person_home: &BTreeMap<u32, usize>,
    ) {
        let house_to_idx: BTreeMap<u32, u32> = homes
            .iter()
            .enumerate()
            .map(|(idx, h)| (h.house_id, idx as u32))
            .collect();

        for b in buildings.iter_mut() {
            if b.w == 0 || b.h == 0 {
                b.plot_id = None;
                b.owner_household = None;
                b.tenure_status = TenureStatus::Miri;
                continue;
            }
            if !matches!(b.kind, BuildingKind::House | BuildingKind::Shack) {
                b.tenure_status = TenureStatus::Public;
            }
        }

        for plot in self.plots.values() {
            if plot.archived {
                continue;
            }
            let Some(bid) = plot.building_id else {
                continue;
            };
            let Some(b) = buildings.get_mut(bid) else {
                continue;
            };
            b.plot_id = Some(plot.id);
            if !matches!(b.kind, BuildingKind::House | BuildingKind::Shack) {
                b.owner_household = None;
                b.tenure_status = TenureStatus::Public;
                continue;
            }
            b.owner_household = match plot.owner {
                OwnerRef::Household(hid) => house_to_idx.get(&hid).copied(),
                OwnerRef::Person(pid) => person_home.get(&pid).map(|&idx| idx as u32),
                OwnerRef::Council | OwnerRef::Absentee(_) => None,
            };
            let has_shack = self.shacks.get(&plot.id).is_some_and(|s| {
                !matches!(s.status, ShackStatus::Legalized)
            });
            let listing = self.active_listing_for_plot(plot.id);
            let rented = self.active_contract_for_plot(plot.id).is_some();
            b.tenure_status = if has_shack {
                TenureStatus::Squatter
            } else if let Some(l) = listing {
                match l.kind {
                    ListingKind::ForRentHousing | ListingKind::ForLeaseField => {
                        TenureStatus::ForRent
                    }
                    _ => TenureStatus::ForSale,
                }
            } else if rented {
                TenureStatus::Rented
            } else if plot.is_private() {
                TenureStatus::Private
            } else {
                TenureStatus::Miri
            };
        }
    }

    /// Salt okunur parsel görünümleri (sıralı `PlotId`).
    pub fn plot_views(&self, map: &TownMap) -> Vec<PlotView> {
        self.plots
            .values()
            .filter(|p| !p.archived)
            .map(|p| {
                let (door_x, door_y) = map.xy(p.access_tile);
                let listing = self.active_listing_for_plot(p.id);
                let (listed_price_cents, listed_rent_cents) = match listing {
                    Some(l)
                        if matches!(
                            l.kind,
                            ListingKind::ForRentHousing | ListingKind::ForLeaseField
                        ) =>
                    {
                        (None, Some(l.reserve_price_cents))
                    }
                    Some(l) => (Some(l.reserve_price_cents), None),
                    None => (None, None),
                };
                let tenure_status = if p.common_access {
                    TenureStatus::Common
                } else if p.kind == PlotKind::PublicInfra {
                    TenureStatus::Public
                } else if self
                    .shacks
                    .get(&p.id)
                    .is_some_and(|s| !matches!(s.status, ShackStatus::Legalized))
                {
                    TenureStatus::Squatter
                } else if listed_price_cents.is_some() {
                    TenureStatus::ForSale
                } else if listed_rent_cents.is_some() {
                    TenureStatus::ForRent
                } else if self.active_contract_for_plot(p.id).is_some() {
                    TenureStatus::Rented
                } else if p.is_private() {
                    TenureStatus::Private
                } else {
                    TenureStatus::Miri
                };
                PlotView {
                    id: p.id,
                    kind: p.kind,
                    owner: p.owner,
                    tenure_status,
                    area_tiles: p.area(),
                    door_x,
                    door_y,
                    building_id: p.building_id.map(|b| b as u32),
                    mortgaged: self.active_lien_for_plot(p.id).is_some(),
                    listed_price_cents,
                    listed_rent_cents,
                }
            })
            .collect()
    }

    #[allow(dead_code)]
    pub(crate) fn push_log(&mut self, entry: String) {
        if self.decision_log.len() >= 120 {
            self.decision_log.pop_front();
        }
        self.decision_log.push_back(entry);
    }

    /// Sicil değişmezlerini doğrular (kabul testleri için).
    pub fn verify_invariants(&self, map: &TownMap) -> Result<(), String> {
        let mut seen = vec![0u32; usize::from(map.width) * usize::from(map.height)];
        for (&pid, plot) in &self.plots {
            if plot.archived {
                continue;
            }
            if plot.tiles.is_empty() {
                return Err(format!("Faal parsel #{pid} boş karo kümesine sahip"));
            }
            for &t in &plot.tiles {
                let idx = t as usize;
                if seen[idx] != 0 {
                    return Err(format!(
                        "Karo {t} birden çok faal parsele ait: #{} ve #{pid}",
                        seen[idx]
                    ));
                }
                seen[idx] = pid;
            }
            if plot.common_access {
                if plot.owner != OwnerRef::Council {
                    return Err(format!("Ortak parsel #{pid} meclis dışında malike geçmiş"));
                }
                if self.active_lien_for_plot(pid).is_some() {
                    return Err(format!("Ortak parsel #{pid} üzerinde ipotek var"));
                }
                if self.shacks.contains_key(&pid) {
                    return Err(format!("Ortak parsel #{pid} üzerinde baraka var"));
                }
            }
            if plot.is_private() {
                let sum: u32 = plot.shares.iter().map(|&(_, b)| u32::from(b)).sum();
                if sum != 10_000 {
                    return Err(format!(
                        "Özel parsel #{pid} pay toplamı 10_000 değil: {sum}"
                    ));
                }
            }
        }
        // Bir parselde en çok 1 aktif sözleşme ve en çok 1 aktif ipotek.
        let mut contract_plots = std::collections::BTreeSet::new();
        for c in self.contracts.values() {
            if !contract_plots.insert(c.plot_id) {
                return Err(format!("Parsel #{} için çakışan kira/yarıcılık sözleşmesi", c.plot_id));
            }
        }
        let mut lien_plots = std::collections::BTreeSet::new();
        for l in self.liens.values() {
            if !lien_plots.insert(l.plot_id) {
                return Err(format!("Parsel #{} için birden çok aktif ipotek", l.plot_id));
            }
            let Some(p) = self.plots.get(&l.plot_id) else {
                return Err(format!("İpotek #{} olmayan parsele bağlı", l.id));
            };
            let valid_holder = if l.estate {
                p.is_council()
            } else {
                p.is_private() || matches!(p.owner, OwnerRef::Absentee(_))
            };
            if !p.intact_collateral() || !valid_holder {
                return Err(format!("İpotek #{} uygunsuz parselde (#{})", l.id, l.plot_id));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plot_quality_jitter_all_256_monotonic_no_overflow() {
        for kind in [PlotKind::Field, PlotKind::Residential, PlotKind::Waste] {
            let mut prev = 0u16;
            for j in 0u32..=255 {
                let q = match kind {
                    PlotKind::Field => 660 + ((j * 300) / 255) as u16,
                    PlotKind::Residential => 620 + ((j * 320) / 255) as u16,
                    PlotKind::Waste => 480 + ((j * 240) / 255) as u16,
                    _ => 700,
                }
                .clamp(450, 1000);
                assert!(q >= prev, "{kind:?} jitter {j} geriye düştü: {prev} -> {q}");
                assert!((450..=1000).contains(&q));
                prev = q;
            }
        }
    }
}

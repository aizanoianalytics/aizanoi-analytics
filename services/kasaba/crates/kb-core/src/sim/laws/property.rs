//! Faz M — Mülkiyet, kullanım, piyasa, ipotek, miras ve barınma yasaları.
//!
//! İlkeler:
//! - Olay yok, yasa var: her satış, kayırma, denetim, kira, tahliye, ipotek, miras,
//!   sığınma, baraka, yıkım ve af gerçek yerel güdülerden ve bütçe/hak koşullarından doğar.
//! - Çift taraflı defter ve tam para korunumu: her işlem öncesi bakiye/hak doğrulanır;
//!   yeni para yaratılmaz, tüm teklif emanetleri ve pasif hesaplar `public_money()` içindedir.
//! - Belirlenimcilik: tüm dizinler `BTreeMap`/sıralı `Vec`; mevcut `Rng` akışları bozulmaz.
//! - Nedensellik izi: her önemli mülkiyet kararında `DecisionTrace` + `ChronicleEntry::reason`.

use super::*;
use crate::{
    economy::Good,
    map::Tile,
    property::*,
    sim::causal::{build_rule_trace, build_trace, CausalKind},
    sim::demography::gini_f64,
    sim::personality::ShockKind,
    BuildingKind, OwnerRef, PlotId, PlotKind, PlotView, ResidenceKind, ResidenceView,
    DAYS_PER_YEAR,
};
use std::collections::{BTreeMap, BTreeSet};

/// Temsilci uzakta olsa da kalan yerleşik paydaş varsa tapu hâlâ yerleşik sayılır.
fn has_resident_share(plot: &Plot) -> bool {
    plot.shares
        .iter()
        .any(|&(o, _)| matches!(o, OwnerRef::Person(_) | OwnerRef::Household(_)))
}

/// Temsilci tek başına ancak tek malikse veya tüm paylar uzaktaysa yetkilidir.
fn may_list_whole(plot: &Plot, seller: OwnerRef) -> bool {
    !plot.archived && !plot.common_access && plot.owner == seller
        && seller != OwnerRef::Council
        && plot.shares.iter().all(|&(owner, _)| {
            owner == seller || matches!((seller, owner), (OwnerRef::Absentee(_), OwnerRef::Absentee(_)))
        })
}

const TRANSFER_FEE_BPS: u64 = 300; // %3 tapu harcı (meclis kasasına)
const MIN_COUNCIL_RESERVE_CENTS: u64 = 1_800;
const MIN_FREE_MIRI_HOUSES: usize = 4;
const MIN_FREE_MIRI_FIELDS: usize = 2;
const SHACK_WOOD_COST: f32 = 4.0;
const SHACK_DEMOLITION_COST_CENTS: u64 = 180;
pub(crate) const SHACK_UPGRADE_WOOD: f32 = 8.0;
pub(crate) const SHACK_UPGRADE_STONE: f32 = 4.0;
const SHACK_UPGRADE_COINS: u64 = 650;

/// Bir ölüm anında miras için saklanan temel bilgi.
#[derive(Clone, Debug)]
pub(crate) struct DeadPersonEstateInfo {
    pub person_id: u32,
    pub home: usize,
    pub house_id: u32,
    pub spouse: Option<u32>,
    pub children: Vec<u32>,
    pub inheritance_norm: InheritanceNorm,
}

impl Sim {
    // =========================================================================
    // 1. TEMEL YARDIMCILAR VE ÇİFT TARAFLI DEFTER İŞLEMLERİ
    // =========================================================================

    /// Eski v2 kaydından veya ilk başlatmadan mülkiyet sicilini deterministik olarak garanti eder.
    pub fn ensure_property_initialized(&mut self) {
        if self.property.plots.is_empty() {
            let norm = self.laws.switches.inheritance_norm;
            for h in &mut self.homes {
                h.inheritance_norm = norm;
            }
            self.property = PropertyRegistry::init_from_map(&self.map, &mut self.homes, self.seed);
        } else if self.property.tile_to_plot.len()
            != usize::from(self.map.width) * usize::from(self.map.height)
        {
            self.property
                .rebuild_tile_index(self.map.width, self.map.height);
        }
        self.sync_property_views();
        self.format_version = SIM_FORMAT_VERSION;
    }

    pub(crate) fn sync_property_views(&mut self) {
        let person_home: BTreeMap<u32, usize> =
            self.people.iter().map(|p| (p.id, p.home)).collect();
        self.property
            .sync_building_views(&mut self.map.buildings, &self.homes, &person_home);
    }

    pub fn property_registry(&self) -> &PropertyRegistry {
        &self.property
    }

    pub fn verify_property_invariants(&self) -> Result<(), String> {
        self.property.verify_invariants(&self.map)
    }

    pub fn plot_views(&self) -> Vec<PlotView> {
        self.property.plot_views(&self.map)
    }

    pub fn person_residence_view(&self, person_id: u32) -> Option<ResidenceView> {
        let i = self.index(person_id)?;
        let h = &self.homes[self.people[i].home];
        let res = h.residence.unwrap_or(Residence::OwnRight {
            plot_id: self.property.plot_of_building(h.building_id).unwrap_or(0),
            building_id: h.building_id,
        });
        let owner_label = match res {
            Residence::Outdoors { .. } => "Açıkta (konutsuz)".to_owned(),
            Residence::Guest { host_home, .. } => {
                format!("Misafir ({})", self.household_name(host_home))
            }
            Residence::Shack { plot_id, .. } => match self.property.shacks.get(&plot_id) {
                Some(s) => match s.status {
                    ShackStatus::Informal => "Baraka (fiilî işgal)".to_owned(),
                    ShackStatus::Tolerated => "Baraka (göz yumulan)".to_owned(),
                    ShackStatus::DemolitionNotice { .. } => "Baraka (yıkım tebliği)".to_owned(),
                    ShackStatus::AmnestyCertificate { .. } => "Baraka (af tahsis belgesi)".to_owned(),
                    ShackStatus::Legalized => "Tapulu baraka".to_owned(),
                },
                None => "Baraka".to_owned(),
            },
            Residence::OwnRight { plot_id, .. } | Residence::Rented { plot_id, .. } => {
                match self.property.plots.get(&plot_id).map(|p| p.owner) {
                    Some(OwnerRef::Council) => "Meclis (mîrî)".to_owned(),
                    Some(OwnerRef::Household(hid)) => self
                        .house_index_by_id(hid)
                        .map(|hi| self.household_name(hi))
                        .unwrap_or_else(|| format!("Hane #{hid}")),
                    Some(OwnerRef::Person(pid)) => self.name(pid).to_owned(),
                    Some(OwnerRef::Absentee(aid)) => format!("Şehir dışı malik (#{aid})"),
                    None => "Meclis (mîrî)".to_owned(),
                }
            }
        };
        Some(ResidenceView {
            kind: res.kind(),
            plot_id: res.plot_id(),
            building_id: res.building_id().map(|b| b as u32),
            owner_label,
        })
    }

    pub(crate) fn house_index_by_id(&self, house_id: u32) -> Option<usize> {
        self.homes
            .iter()
            .position(|h| h.house_id == house_id && h.members > 0)
    }

    pub(crate) fn next_fresh_house_id(&mut self) -> u32 {
        let id = self.property.next_house_id.max(1);
        self.property.next_house_id = id + 1;
        id
    }

    /// Hanenin toplam nakit gücü (hane kasası + tüm üyelerin cebi).
    pub(crate) fn household_total_cash(&self, home: usize) -> u64 {
        let base = self.homes.get(home).map_or(0, |h| h.coins);
        let pocket: u64 = self
            .people
            .iter()
            .filter(|p| p.home == home)
            .map(|p| p.coins)
            .sum();
        base + pocket
    }

    /// Hanenin harcanabilir likit bütçesi `B = max(0, nakit - temel_rezerv_G)`.
    pub(crate) fn household_usable_budget(&self, home: usize) -> u64 {
        let Some(h) = self.homes.get(home) else {
            return 0;
        };
        if h.members == 0 {
            return 0;
        }
        let arrears: u64 = self
            .property
            .contracts
            .values()
            .filter(|c| c.tenant_house_id == h.house_id)
            .map(|c| c.arrears_cents)
            .sum::<u64>()
            + self
                .property
                .tenures
                .values()
                .filter(|t| t.holder_house_id == h.house_id)
                .map(|t| t.arrears_cents)
                .sum::<u64>();
        let food_reserve = h.members as u64 * 160;
        let g = food_reserve + arrears;
        self.household_total_cash(home).saturating_sub(g)
    }

    /// Haneden kapalı devre kuruş çeker (önce hane kasası, sonra artan kimlikle yetişkinler).
    pub(crate) fn debit_household(&mut self, home: usize, wanted: u64) -> u64 {
        if wanted == 0 || home >= self.homes.len() {
            return 0;
        }
        let mut taken = self.homes[home].coins.min(wanted);
        self.homes[home].coins -= taken;
        if taken < wanted {
            for p in &mut self.people {
                if p.home == home && taken < wanted {
                    let pull = p.coins.min(wanted - taken);
                    p.coins -= pull;
                    taken += pull;
                }
            }
        }
        taken
    }

    /// Bir malike kapalı devre kuruş yatırır.
    pub(crate) fn credit_owner(&mut self, owner: OwnerRef, amount: u64, is_land_income: bool) {
        if amount == 0 {
            return;
        }
        match owner {
            OwnerRef::Council => {
                self.laws.stats.treasury_cents += amount;
            }
            OwnerRef::Household(hid) => {
                if let Some(hi) = self.house_index_by_id(hid) {
                    self.homes[hi].coins += amount;
                    if is_land_income {
                        self.homes[hi].record_land_income(self.day, amount);
                    }
                } else {
                    self.credit_missing_owner(owner, amount);
                }
            }
            OwnerRef::Person(pid) => {
                if let Some(pi) = self.index(pid) {
                    self.people[pi].coins += amount;
                    if is_land_income {
                        let hi = self.people[pi].home;
                        self.homes[hi].record_land_income(self.day, amount);
                    }
                } else {
                    self.credit_missing_owner(owner, amount);
                }
            }
            OwnerRef::Absentee(aid) => {
                *self.property.absentee_accounts.entry(aid).or_insert(0) += amount;
            }
        }
    }

    /// Parsel gelirini/satış bedelini pay defterine göre tüm maliklere kuruş kayıpsız dağıtır.
    pub(crate) fn credit_plot_owners(
        &mut self,
        plot_id: PlotId,
        amount: u64,
        is_land_income: bool,
    ) {
        if amount == 0 {
            return;
        }
        let Some(plot) = self.property.plots.get(&plot_id) else {
            self.laws.stats.treasury_cents += amount;
            return;
        };
        if plot.shares.is_empty() {
            let owner = plot.owner;
            self.credit_owner(owner, amount, is_land_income);
            return;
        }
        let shares = plot.shares.clone();
        let mut paid = 0u64;
        for (idx, &(owner, bps)) in shares.iter().enumerate() {
            let share_amt = if idx + 1 == shares.len() {
                amount.saturating_sub(paid)
            } else {
                (amount * u64::from(bps)) / 10_000
            };
            paid += share_amt;
            self.credit_owner(owner, share_amt, is_land_income);
        }
        if paid < amount {
            self.credit_owner(shares[0].0, amount - paid, is_land_income);
        }
    }

    /// Hanenin temsilci/baş kişisinin indeksi.
    pub(crate) fn house_rep_index(&self, home: usize) -> Option<usize> {
        self.people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.home == home)
            .max_by(|(_, a), (_, b)| a.age_days.cmp(&b.age_days).then(b.id.cmp(&a.id)))
            .map(|(i, _)| i)
    }

    /// Bir fiziksel binada şu an oturan (ev sahibi/kiracı + misafirler dahil) toplam kişi sayısı.
    pub(crate) fn building_total_occupants(&self, building_id: usize) -> usize {
        self.homes
            .iter()
            .filter(|h| {
                h.members > 0
                    && h.residence
                        .map_or(h.building_id == building_id, |r| {
                            r.building_id() == Some(building_id)
                        })
            })
            .map(|h| h.members)
            .sum()
    }

    /// Bu boş ev slotu tahsise açık mîrî envanter mi? (Özel tapulu boş evi korur!)
    pub(crate) fn is_unallocated_council_house(&self, home: usize) -> bool {
        let Some(h) = self.homes.get(home) else {
            return false;
        };
        if h.members != 0 {
            return false;
        }
        let bid = h.building_id;
        let Some(b) = self.map.buildings.get(bid) else {
            return false;
        };
        if b.w == 0 || b.h == 0 || b.kind != BuildingKind::House || b.construction < 4 {
            return false;
        }
        if self.building_total_occupants(bid) > 0 {
            return false;
        }
        let Some(pid) = self.property.plot_of_building(bid) else {
            return true;
        };
        let Some(plot) = self.property.plots.get(&pid) else {
            return false;
        };
        !plot.archived
            && plot.owner == OwnerRef::Council
            && !self.property.tenures.contains_key(&pid)
            && self.property.active_contract_for_plot(pid).is_none()
            && self.property.active_listing_for_plot(pid).is_none()
            && !self.property.shacks.contains_key(&pid)
    }

    /// Yeni kurulan bir hane (evlilik/göç) bu boş eve yerleşebilir mi?
    /// Ya boş mîrî evdir, ya da maliki tarafından açıkça `ForRentHousing` ilanına çıkarılmış boş özel evdir.
    /// İlanda olmayan özel boş ev ASLA tahsis edilmez!
    pub(crate) fn is_available_for_new_home(&self, home: usize) -> bool {
        if self.is_unallocated_council_house(home) {
            return true;
        }
        let Some(h) = self.homes.get(home) else {
            return false;
        };
        if h.members != 0 {
            return false;
        }
        let bid = h.building_id;
        let Some(b) = self.map.buildings.get(bid) else {
            return false;
        };
        if b.w == 0 || b.h == 0 || b.kind != BuildingKind::House || b.construction < 4 {
            return false;
        }
        if self.building_total_occupants(bid) > 0 {
            return false;
        }
        let Some(pid) = self.property.plot_of_building(bid) else {
            return false;
        };
        self.property
            .active_listing_for_plot(pid)
            .is_some_and(|l| l.kind == ListingKind::ForRentHousing)
            && self.property.active_contract_for_plot(pid).is_none()
    }

    /// Yeni bir haneyi boş mîrî eve (tasarruf hakkı) veya kiralık ilanlı özel eve (kira sözleşmesi) yerleştirir.
    pub(crate) fn assign_miri_house_tenure(&mut self, home: usize) {
        if home >= self.homes.len() {
            return;
        }
        if self.homes[home].house_id == 0 {
            self.homes[home].house_id = self.next_fresh_house_id();
        }
        let hid = self.homes[home].house_id;
        let bid = self.homes[home].building_id;
        let pid = match self.property.plot_of_building(bid) {
            Some(pid) => pid,
            None => return,
        };
        // Özel kiralık ilanlı ev ise gerçek kira sözleşmesi kur!
        let rent_listing = self
            .property
            .active_listing_for_plot(pid)
            .filter(|l| l.kind == ListingKind::ForRentHousing)
            .map(|l| (l.id, l.seller, l.reserve_price_cents));
        if let Some((lid, seller, rent)) = rent_listing {
            let cid = self.property.next_contract_id;
            self.property.next_contract_id += 1;
            self.property.contracts.insert(
                cid,
                LeaseContract {
                    id: cid,
                    plot_id: pid,
                    landlord: seller,
                    tenant_house_id: hid,
                    kind: ContractKind::HousingLease {
                        weekly_rent_cents: rent,
                    },
                    start_day: self.day,
                    end_day: self.day + 60,
                    next_due_day: self.day + 15,
                    arrears_cents: 0,
                    unpaid_periods: 0,
                    notice_day: None,
                    disputed: false,
                },
            );
            self.property.listings.remove(&lid);
            self.homes[home].residence = Some(Residence::Rented {
                plot_id: pid,
                building_id: bid,
                contract_id: cid,
            });
            return;
        }
        if self
            .property
            .plots
            .get(&pid)
            .is_some_and(|p| p.owner == OwnerRef::Council && !p.archived)
            && !self.property.tenures.contains_key(&pid)
        {
            let fee = (self.estimate_weekly_rent(pid) / 3).clamp(12, 22);
            self.property.tenures.insert(
                pid,
                TenureGrant {
                    plot_id: pid,
                    holder_house_id: hid,
                    purpose: TenurePurpose::Occupy,
                    granted_day: self.day,
                    last_active_day: self.day,
                    weekly_fee_cents: fee,
                    tithe_bps: 0,
                    next_due_day: self.day + 15,
                    arrears_cents: 0,
                    unpaid_periods: 0,
                    notice_day: None,
                    disputed: false,
                },
            );
        }
        self.homes[home].residence = Some(Residence::OwnRight {
            plot_id: pid,
            building_id: bid,
        });
        // Evin yanında boş mîrî tarla varsa onu da tasarrufa bağla.
        if let Some(fid) = self.homes[home].field_id {
            if let Some(fpid) = self.property.plot_of_field(fid) {
                if self
                    .property
                    .plots
                    .get(&fpid)
                    .is_some_and(|p| p.owner == OwnerRef::Council && !p.archived)
                    && !self.property.tenures.contains_key(&fpid)
                    && self.property.active_contract_for_plot(fpid).is_none()
                {
                    self.property.tenures.insert(
                        fpid,
                        TenureGrant {
                            plot_id: fpid,
                            holder_house_id: hid,
                            purpose: TenurePurpose::Cultivate,
                            granted_day: self.day,
                    last_active_day: self.day,
                            weekly_fee_cents: 0,
                            tithe_bps: 1000,
                            next_due_day: self.day + 60,
                            arrears_cents: 0,
                            unpaid_periods: 0,
                            notice_day: None,
                            disputed: false,
                        },
                    );
                }
            }
        }
    }

    /// Güvenli, yürünebilir açık uyku karosu bulur (evsiz kalan hane için; sahte bina yok).
    pub(crate) fn find_safe_outdoor_tile(&self, near: Tile) -> Tile {
        let (nx, ny) = self.map.xy(near);
        let mut best: Option<(u32, Tile)> = None;
        for dy in -12i32..=12 {
            for dx in -12i32..=12 {
                let (x, y) = (nx as i32 + dx, ny as i32 + dy);
                if x < 4 || y < 4 || x >= self.map.width as i32 - 4 || y >= self.map.height as i32 - 4
                {
                    continue;
                }
                let t = self.map.tile(x as u16, y as u16);
                if !self.map.walkable(t) {
                    continue;
                }
                if !matches!(
                    self.map.ground[t as usize],
                    Ground::Grass | Ground::Dirt | Ground::Plaza | Ground::Road
                ) {
                    continue;
                }
                let d = self.map.manhattan(t, near);
                if d >= 2 && best.is_none_or(|(bd, bt)| (d, t) < (bd, bt)) {
                    best = Some((d, t));
                }
            }
        }
        best.map(|(_, t)| t).unwrap_or(self.market)
    }

    /// Bir karoyu yalnızca boş/altyapı parsellerinden güvenle ayırır (tekil karo değişmezi için).
    fn detach_tile_if_vacant(&mut self, t: Tile) -> bool {
        let old = self.property.tile_to_plot.get(t as usize).copied().unwrap_or(0);
        if old == 0 {
            return true;
        }
        let can_detach = self.property.plots.get(&old).is_some_and(|op| {
            !op.common_access && op.building_id.is_none() && op.field_id.is_none()
        }) && self.property.active_lien_for_plot(old).is_none();
        if !can_detach {
            return false;
        }
        if let Some(op) = self.property.plots.get_mut(&old) {
            op.tiles.retain(|&ot| ot != t);
            if op.tiles.is_empty() {
                op.archived = true;
            }
        }
        if let Some(slot) = self.property.tile_to_plot.get_mut(t as usize) {
            *slot = 0;
        }
        true
    }

    /// Şantiye tamamlandığında yeni ev/tarlayı sicile kaydeder (bedelsiz özel tapu vermez).
    pub(crate) fn register_completed_building_plot(
        &mut self,
        bid: usize,
        kind: BuildingKind,
        sponsor_home: Option<usize>,
    ) -> PlotId {
        let b = &self.map.buildings[bid];
        let mut tiles = Vec::with_capacity(usize::from(b.w) * usize::from(b.h));
        for yy in b.y..b.y + u16::from(b.h) {
            for xx in b.x..b.x + u16::from(b.w) {
                tiles.push(self.map.tile(xx, yy));
            }
        }
        tiles.sort_unstable();
        tiles.dedup();
        // Eğer bina mevcut boş bir arsanın üstüne kurulduysa o parseli kullan; yoksa yeni parsel aç.
        let existing_pid = tiles
            .iter()
            .filter_map(|&t| self.property.plot_at_tile(t))
            .find(|&pid| {
                self.property.plots.get(&pid).is_some_and(|p| {
                    !p.archived
                        && matches!(p.kind, PlotKind::Residential | PlotKind::Waste)
                        && p.building_id.is_none()
                        && p.field_id.is_none()
                })
            });
        if let Some(pid) = existing_pid {
            // Diğer boş parsellerle çakışan karoları önce ayır.
            for &t in &tiles {
                let owner_pid = self.property.tile_to_plot.get(t as usize).copied().unwrap_or(0);
                if owner_pid != 0 && owner_pid != pid {
                    let _ = self.detach_tile_if_vacant(t);
                }
            }
            if let Some(plot) = self.property.plots.get_mut(&pid) {
                plot.building_id = Some(bid);
                plot.kind = PlotKind::Residential;
                plot.access_tile = self.map.door(bid);
                plot.structure_quality = if kind == BuildingKind::Shack { 200 } else { 780 };
                for &t in &tiles {
                    if !plot.tiles.contains(&t)
                        && self.property.tile_to_plot.get(t as usize).copied().unwrap_or(0) == 0
                    {
                        plot.tiles.push(t);
                        self.property.tile_to_plot[t as usize] = pid;
                    }
                }
                plot.tiles.sort_unstable();
            }
            return pid;
        }
        let mut clean_tiles = Vec::new();
        for &t in &tiles {
            if self.detach_tile_if_vacant(t) {
                clean_tiles.push(t);
            }
        }
        let door = self.map.door(bid);
        if clean_tiles.is_empty() {
            // Tüm karolar zaten bir bina/tarlaya aitse yeni çakışan parsel açma, mevcut parseli döndür.
            if let Some(fallback_pid) = tiles.iter().filter_map(|&t| self.property.plot_at_tile(t)).next() {
                return fallback_pid;
            }
        }
        let pkind = match kind {
            BuildingKind::House | BuildingKind::Shack => PlotKind::Residential,
            _ => PlotKind::PublicInfra,
        };
        let sq = if kind == BuildingKind::Shack { 200 } else { 780 };
        let pid = self.property.insert_plot(
            &self.map,
            self.market,
            self.seed,
            pkind,
            clean_tiles,
            door,
            Some(bid),
            None,
            false,
            sq,
        );
        let _ = sponsor_home;
        pid
    }

    pub(crate) fn register_completed_field_plot(
        &mut self,
        fid: usize,
        tiles: &[Tile],
        target_home: Option<usize>,
    ) -> PlotId {
        let mut clean_tiles = Vec::new();
        for &t in tiles {
            if self.detach_tile_if_vacant(t) {
                clean_tiles.push(t);
            }
        }
        if clean_tiles.is_empty() {
            if let Some(fallback_pid) = tiles.iter().filter_map(|&t| self.property.plot_at_tile(t)).next() {
                return fallback_pid;
            }
        }
        let access = clean_tiles
            .first()
            .copied()
            .or_else(|| tiles.first().copied())
            .unwrap_or(self.market);
        let pid = self.property.insert_plot(
            &self.map,
            self.market,
            self.seed,
            PlotKind::Field,
            clean_tiles,
            access,
            None,
            Some(fid),
            false,
            0,
        );
        if let Some(th) = target_home {
            if th < self.homes.len() && self.homes[th].members > 0 {
                let hid = self.homes[th].house_id;
                self.property.tenures.insert(
                    pid,
                    TenureGrant {
                        plot_id: pid,
                        holder_house_id: hid,
                        purpose: TenurePurpose::Cultivate,
                        granted_day: self.day,
                    last_active_day: self.day,
                        weekly_fee_cents: 0,
                        tithe_bps: 1000,
                        next_due_day: self.day + 60,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
            }
        }
        pid
    }

    // =========================================================================
    // 2. FİYAT KEŞFİ VE DEĞERLEME
    // =========================================================================

    pub(crate) fn market_pressure(&self, kind: PlotKind) -> f32 {
        let open_listings = self
            .property
            .listings
            .values()
            .filter(|l| {
                self.property
                    .plots
                    .get(&l.plot_id)
                    .is_some_and(|p| p.kind == kind)
            })
            .count() as f32;
        let qualified_demand = self
            .homes
            .iter()
            .enumerate()
            .filter(|&(hi, h)| {
                if h.members == 0 {
                    return false;
                }
                let budget = self.household_usable_budget(hi);
                match kind {
                    PlotKind::Residential | PlotKind::Waste => {
                        let needs_home = !matches!(
                            h.residence_kind(),
                            ResidenceKind::OwnRight
                        ) || h.members >= 6;
                        needs_home && budget >= 600
                    }
                    PlotKind::Field => {
                        let farms = self.household_cultivated_field_plots(h.house_id).len();
                        (farms == 0 && budget >= 500) || (farms >= 1 && budget >= 3_500)
                    }
                    _ => false,
                }
            })
            .count() as f32;
        (qualified_demand - open_listings) / (1.0 + qualified_demand + open_listings)
    }

    /// Parsel değerlemesi: `(değerleme_kuruş, ince_piyasa_mı)`.
    pub(crate) fn valuate_plot(&self, plot_id: PlotId) -> (u64, bool) {
        let Some(plot) = self.property.plots.get(&plot_id) else {
            return (500, true);
        };
        let area = f32::from(plot.area().max(1));
        let access = f32::from(plot.access_score) / 1000.0;
        let risk = f32::from(plot.flood_risk) / 1000.0;
        let qual = f32::from(plot.quality) / 1000.0;

        let location_mul = (1.0 + 0.35 * access - 0.30 * risk).clamp(0.55, 1.45);
        let quality_mul = (0.70 + 0.50 * qual).clamp(0.70, 1.25);
        let pressure = self.market_pressure(plot.kind);

        // Yakın tarihli bağımsız emsaller (son 10 yıl; af/haciz/ihtilafsız).
        let cutoff = self.day.saturating_sub(u64::from(DAYS_PER_YEAR) * 10);
        let mut comp_bases: Vec<f32> = self
            .property
            .comps
            .iter()
            .filter(|c| c.arms_length && c.day >= cutoff && c.kind == plot.kind && c.area_tiles > 0)
            .filter_map(|c| {
                let land_price = c.price_cents.saturating_sub(c.structure_value_cents);
                if land_price == 0 {
                    return None;
                }
                let c_loc = (1.0
                    + 0.35 * (f32::from(c.access_score) / 1000.0)
                    - 0.30 * (f32::from(c.flood_risk) / 1000.0))
                    .clamp(0.55, 1.45);
                let c_q = (0.70 + 0.50 * (f32::from(c.quality) / 1000.0)).clamp(0.70, 1.25);
                Some(land_price as f32 / (f32::from(c.area_tiles) * c_loc * c_q))
            })
            .collect();

        let (base_per_tile, thin_market) = if comp_bases.len() >= 3 {
            comp_bases.sort_by(f32::total_cmp);
            (comp_bases[comp_bases.len() / 2].clamp(60.0, 600.0), false)
        } else {
            let grain_p = self.economy.price[Good::Grain as usize].clamp(0.4, 2.0);
            let proxy = match plot.kind {
                PlotKind::Residential => 195.0,
                PlotKind::Field => (165.0 * (grain_p / 0.75)).clamp(110.0, 290.0),
                PlotKind::Waste => 85.0,
                _ => 100.0,
            };
            (proxy, true)
        };

        let structure_val = if let Some(bid) = plot.building_id {
            let sq = f32::from(plot.structure_quality.max(150)) / 1000.0;
            match self.map.buildings.get(bid).map(|b| b.kind) {
                Some(BuildingKind::House) => 2_200.0 * sq,
                Some(BuildingKind::Shack) => 420.0 * sq,
                _ => 0.0,
            }
        } else {
            0.0
        };

        let land_val = base_per_tile * area * quality_mul * location_mul * (1.0 + 0.35 * pressure);
        let total = (land_val + structure_val).round().max(180.0) as u64;
        (total, thin_market)
    }

    pub(crate) fn estimate_weekly_rent(&self, plot_id: PlotId) -> u64 {
        let (val, _) = self.valuate_plot(plot_id);
        let pressure = self.market_pressure(PlotKind::Residential);
        ((val as f32 * 0.0040) * (1.0 + 0.35 * pressure))
            .round()
            .clamp(12.0, 45.0) as u64
    }

    pub(crate) fn estimate_seasonal_field_rent(&self, plot_id: PlotId) -> u64 {
        let (val, _) = self.valuate_plot(plot_id);
        let pressure = self.market_pressure(PlotKind::Field);
        ((val as f32 * 0.025) * (1.0 + 0.35 * pressure))
            .round()
            .clamp(40.0, 180.0) as u64
    }

    // =========================================================================
    // 3. GÜNLÜK VE HAFTALIK MÜLKİYET AKIŞI (`open_day` 359)
    // =========================================================================

    /// Her gün `open_day()` başında: vadeler, kira/ipotek/af/yıkım infazı ve kapanan ilanlar.
    pub(in crate::sim) fn step_property_daily(&mut self) {
        self.property.sync_access_scores(&self.map, self.market);
        self.settle_miri_tenures_daily();
        self.settle_lease_contracts_daily();
        self.settle_mortgages_daily();
        self.settle_shack_orders_daily();
        self.close_due_listings();
        self.sync_property_views();
    }

    /// Haftalık tur (`day % 7 == 0`): kâtip denetimi, meclis satış/baraka kararları, piyasa, tahsis, ipotek, barınma.
    pub(in crate::sim) fn step_property_weekly(&mut self) {
        self.step_vacant_property_weekly();
        self.step_clerk_property_audit();
        self.step_council_privatization();
        self.step_council_shack_review();
        self.step_private_property_market();
        self.step_miri_allocations();
        self.step_mortgage_origination();
        self.step_housing_and_shack_upgrades();
        self.distribute_council_grain_barn();
        self.sync_household_primary_fields();
        self.sync_property_views();
    }


    // =========================================================================
    // 0. TERK EDİLMİŞ MÜLK: uzaktan tasfiye, mahlûl iadesi ve boş konut sayımı
    // =========================================================================

    /// Haftalık terk edilmiş mülk turu: (a) göçmüş malikin boş mülkü uzaktan
    /// satışa/kiraya çıkar (bakım ve vergi maliyeti kendi pasif hesabından
    /// meclis kasasına; para korunur); (b) üç yıl üst üste kullanılmayan mîrî
    /// tasarruf hakkı mahlûl olup meclise döner ve yeniden tahsise açılır;
    /// (c) boş konut haftası sayılır (çekim yasası `migrate()` içinde okur).
    fn step_vacant_property_weekly(&mut self) {
        let day = self.day;
        // (c1) Tasarruf tazeliği: fiilen oturan/işleten hanenin hakkı tazelenir.
        let tenure_pids: Vec<PlotId> = self.property.tenures.keys().copied().collect();
        for pid in tenure_pids {
            let Some(t) = self.property.tenures.get(&pid) else {
                continue;
            };
            let (holder, purpose) = (t.holder_house_id, t.purpose);
            let Some(hi) = self.house_index_by_id(holder) else {
                continue;
            };
            let active = match purpose {
                TenurePurpose::Occupy => {
                    self.homes[hi].members > 0
                        && self.homes[hi].residence.and_then(|r| r.plot_id()) == Some(pid)
                }
                // Fiilî işleme: ekili ürün veya toprak hazırlığı (hakka sahip
                // olmak tek başına kullanım sayılmaz; mahlûl bunu denetler).
                TenurePurpose::Cultivate => {
                    self.homes[hi].members > 0
                        && self.property.plots.get(&pid).is_some_and(|p| {
                            p.crop > 0.02 || p.field_prep > 0.10
                        })
                }
            };
            if active {
                if let Some(t) = self.property.tenures.get_mut(&pid) {
                    t.last_active_day = day;
                }
            }
        }
        // (b) Mahlûl: üç yıl üst üste işlenmeyen/oturulmayan hak meclise döner.
        let stale: Vec<(PlotId, u32, TenurePurpose)> = self
            .property
            .tenures
            .iter()
            .filter(|(_, t)| day.saturating_sub(t.last_active_day) >= MAHLUL_DAYS)
            .map(|(&pid, t)| (pid, t.holder_house_id, t.purpose))
            .collect();
        for (pid, holder, purpose) in stale {
            if purpose == TenurePurpose::Occupy {
                // Oturulan konutta mahlûl yok (oturanın hakkı yukarıda tazelendi).
                let resident = self.house_index_by_id(holder).is_some_and(|hi| {
                    self.homes[hi].members > 0
                        && self.homes[hi].residence.and_then(|r| r.plot_id()) == Some(pid)
                });
                if resident {
                    continue;
                }
            }
            self.property.tenures.remove(&pid);
            self.property.stats.mahlul_reversions += 1;
            if self.laws.switches.causal_trace {
                let tr = build_trace(
                    day,
                    CausalKind::PropertyVacant,
                    "Mîrî hak mahlûl olup meclise döndü",
                    &[
                        ("üç yıl üst üste kullanılmama", 0.65),
                        ("yeniden tahsis edilebilirlik", 0.35),
                    ],
                );
                let phrase = tr.factors_phrase();
                self.chronicle.record_with_reason(
                    day,
                    vec![],
                    format_args!("Parsel #{pid} mahlûl olup meclis tasarrufuna döndü."),
                    Some(phrase),
                );
            } else {
                self.chronicle.record(
                    day,
                    format_args!("Parsel #{pid} mahlûl olup meclis tasarrufuna döndü."),
                );
            }
        }
        // (a) Uzaktan tasfiye + bakım maliyeti; (c2) boş konut sayımı.
        let absentee_pids: Vec<PlotId> = self
            .property
            .plots
            .iter()
            .filter(|(_, p)| !p.archived && matches!(p.owner, OwnerRef::Absentee(_)))
            .map(|(&pid, _)| pid)
            .collect();
        for pid in absentee_pids {
            let Some(plot) = self.property.plots.get(&pid).cloned() else {
                continue;
            };
            let OwnerRef::Absentee(aid) = plot.owner else {
                continue;
            };
            let rented = self.property.active_contract_for_plot(pid).is_some();
            let occupied_by_resident = has_resident_share(&plot)
                && plot
                    .building_id
                    .is_some_and(|bid| self.building_total_occupants(bid) > 0);
            // Bakım ve vergi: yerleşik paydaşın oturduğu evde uzak bakım/boş ev cezası kesilmez.
            let upkeep = if occupied_by_resident {
                0
            } else {
                match plot.kind {
                    PlotKind::Residential if plot.building_id.is_some() => 8,
                    PlotKind::Field => 4,
                    _ => 0,
                }
            };
            if upkeep > 0 {
                let bal = self.property.absentee_accounts.get(&aid).copied().unwrap_or(0);
                let cut = bal.min(upkeep);
                if cut > 0 {
                    *self.property.absentee_accounts.get_mut(&aid).unwrap() -= cut;
                    self.laws.stats.treasury_cents += cut;
                    self.property.stats.remote_upkeep_cents_total += cut;
                }
            }
            if plot.kind == PlotKind::Residential
                && plot.building_id.is_some()
                && !rented
                && !occupied_by_resident
            {
                self.property.stats.vacant_house_weeks_total += 1;
            }
            if !may_list_whole(&plot, plot.owner)
                            || self.property.active_listing_for_plot(pid).is_some()
                || rented
                || plot.transfer_lock_until > day
                || self.property.liens.values().any(|l| l.plot_id == pid)
            {
                continue;
            }
            if plot.kind == PlotKind::Residential && plot.building_id.is_some() {
                let rent = self.estimate_weekly_rent(pid);
                let lid = self.property.next_listing_id;
                self.property.next_listing_id += 1;
                self.property.listings.insert(
                    lid,
                    MarketListing {
                        id: lid,
                        plot_id: pid,
                        seller: plot.owner,
                        kind: ListingKind::ForRentHousing,
                        listed_day: day,
                        close_day: day + 28,
                        reserve_price_cents: rent,
                        valuation_cents: self.valuate_plot(pid).0,
                        bids: Vec::new(),
                        suspended_by_clerk: false,
                        suspension_reason: None,
                        mayor_proposed_bid_idx: None,
                        disclosed_conflict: false,
                        concealed_conflict: false,
                        reason: "uzaktan kiralama (göçmüş malik, bakım/vergi maliyeti)"
                            .to_owned(),
                    },
                );
                self.property.stats.remote_listings_opened += 1;
            } else if !matches!(plot.kind, PlotKind::PublicInfra) && plot.building_id.is_none() {
                self.open_private_sale_listing(
                    pid,
                    plot.owner,
                    "göç/sürgün sonrası uzaktan tasfiye satışı",
                );
                self.property.stats.remote_listings_opened += 1;
            }
        }
    }

    /// Yıl dönümünde ağa süreklilik takibini günceller.
    pub(in crate::sim) fn step_property_yearly(&mut self) {
        let total_private_field_tiles: u32 = self
            .property
            .plots
            .values()
            .filter(|p| !p.archived && p.kind == PlotKind::Field && p.is_private())
            .map(|p| u32::from(p.area()))
            .sum();

        let mut active_hids = BTreeSet::new();
        for h in &self.homes {
            if h.members > 0 && h.house_id > 0 {
                active_hids.insert(h.house_id);
            }
        }
        for hid in active_hids {
            let (own_fields, own_tiles) = self.household_private_fields(hid);
            let tenant_partners: BTreeSet<u32> = self
                .property
                .contracts
                .values()
                .filter(|c| self.owner_belongs_to_house(c.landlord, hid))
                .map(|c| c.tenant_house_id)
                .collect();
            let meets = total_private_field_tiles > 0
                && own_fields >= 3
                && own_tiles * 10 >= total_private_field_tiles
                && tenant_partners.len() >= 2;
            if meets {
                let st = self.property.aga_streak_years.entry(hid).or_insert(0);
                *st = st.saturating_add(1);
                if *st >= 3 {
                    let e = self.property.ever_aga_houses.entry(hid).or_insert(0);
                    *e = e.saturating_add(1);
                }
            } else {
                self.property.aga_streak_years.remove(&hid);
            }

            // Çoklu mülk elde tutma ve bakım yükü: 2. parselden itibaren yıllık bakım/belediye payı.
            let mut extra_vals: Vec<u64> = self
                .property
                .plots
                .values()
                .filter(|p| !p.archived && p.is_private() && self.owner_belongs_to_house(p.owner, hid))
                .map(|p| self.valuate_plot(p.id).0)
                .collect();
            if extra_vals.len() >= 2 {
                extra_vals.sort_unstable();
                // En küçük (temel konut) muaf; ilave her parsel için %1,5 yıllık bakım/vergi payı.
                let extra_sum: u64 = extra_vals.iter().skip(1).sum();
                let due = (extra_sum * 15) / 1_000;
                if due > 0 {
                    if let Some(hi) = self.house_index_by_id(hid) {
                        let usable = self.household_usable_budget(hi);
                        let payable = due.min(usable);
                        if payable > 0 {
                            let paid = self.debit_household(hi, payable);
                            self.laws.stats.treasury_cents += paid;
                        }
                    }
                }
            }
        }
    }

    pub(crate) fn owner_belongs_to_house(&self, owner: OwnerRef, house_id: u32) -> bool {
        match owner {
            OwnerRef::Household(hid) => hid == house_id,
            OwnerRef::Person(pid) => self
                .index(pid)
                .is_some_and(|i| self.homes[self.people[i].home].house_id == house_id),
            OwnerRef::Council | OwnerRef::Absentee(_) => false,
        }
    }

    pub(crate) fn household_private_fields(&self, house_id: u32) -> (usize, u32) {
        let mut cnt = 0usize;
        let mut tiles = 0u32;
        for p in self.property.plots.values() {
            if p.archived || p.kind != PlotKind::Field {
                continue;
            }
            let local_bps: u32 = p
                .shares
                .iter()
                .filter(|(o, _)| self.owner_belongs_to_house(*o, house_id))
                .map(|(_, b)| u32::from(*b))
                .sum();
            if local_bps > 0 {
                cnt += 1;
                tiles += u32::from(p.area()) * local_bps / 10_000;
            } else if p.shares.is_empty() && self.owner_belongs_to_house(p.owner, house_id) {
                cnt += 1;
                tiles += u32::from(p.area());
            }
        }
        (cnt, tiles)
    }

    /// Hanenin şu an fiilen işletmeye yetkili olduğu tarla parselleri.
    pub(crate) fn household_cultivated_field_plots(&self, house_id: u32) -> Vec<PlotId> {
        let mut out = Vec::new();
        for (&pid, plot) in &self.property.plots {
            if plot.archived || plot.kind != PlotKind::Field {
                continue;
            }
            if let Some(c) = self.property.active_contract_for_plot(pid) {
                if c.tenant_house_id == house_id {
                    out.push(pid);
                }
                continue;
            }
            if let Some(t) = self.property.tenures.get(&pid) {
                if t.holder_house_id == house_id {
                    out.push(pid);
                }
                continue;
            }
            if plot.is_private() && self.owner_belongs_to_house(plot.owner, house_id) {
                out.push(pid);
            }
        }
        out
    }

    /// `Household.field_id`, `crop`, `field_prep` alanlarını sicildeki birincil tarla parseliyle eşler.
    pub(crate) fn sync_household_primary_fields(&mut self) {
        for hi in 0..self.homes.len() {
            if self.homes[hi].members == 0 {
                continue;
            }
            let hid = self.homes[hi].house_id;
            let plots = self.household_cultivated_field_plots(hid);
            if let Some(&primary_pid) = plots.first() {
                if let Some(p) = self.property.plots.get(&primary_pid) {
                    self.homes[hi].field_id = p.field_id;
                    // İki yönlü ürün/hazırlık senkronizasyonu: sim `grow`/`work` ile uyumlu kalır.
                    if (self.homes[hi].crop - p.crop).abs() > 0.001 && p.crop > self.homes[hi].crop {
                        self.homes[hi].crop = p.crop;
                    }
                }
            } else {
                self.homes[hi].field_id = None;
            }
        }
    }

    /// Hasat anında (905) mîrî öşür ve yarıcılık pay paylaşımını tek üretim üzerinden uygular.
    /// Aynı ürün iki kez yaratılmaz; özel yarıcılığa ikinci kesinti (öşür) yapılmaz!
    pub(in crate::sim) fn apply_harvest_property_split(
        &mut self,
        worker_home: usize,
        harvested_grain: f32,
    ) -> f32 {
        if harvested_grain <= 0.001 || worker_home >= self.homes.len() {
            return harvested_grain;
        }
        let hid = self.homes[worker_home].house_id;
        let fid = self.homes[worker_home].field_id;
        let pid = fid
            .and_then(|f| self.property.plot_of_field(f))
            .or_else(|| self.household_cultivated_field_plots(hid).into_iter().next());
        let Some(pid) = pid else {
            return harvested_grain;
        };
        // Fiilî işleme tasarruf hakkını tazeler (mahlûl denetimi için).
        if let Some(t) = self.property.tenures.get_mut(&pid) {
            if t.holder_house_id == hid {
                t.last_active_day = self.day;
            }
        }

        // 1. Önce sözleşme (ekim anındaki sözleşme veya aktif sözleşme) — özel yarıcılık.
        let sharecrop_info = self
            .property
            .active_contract_for_plot(pid)
            .or_else(|| {
                self.property
                    .plots
                    .get(&pid)
                    .and_then(|p| p.planted_contract_id)
                    .and_then(|cid| self.property.contracts.get(&cid))
            })
            .and_then(|c| match c.kind {
                ContractKind::Sharecrop {
                    landlord_share_bps, ..
                } => Some((c.landlord, landlord_share_bps)),
                _ => None,
            });

        if let Some((landlord, bps)) = sharecrop_info {
            let landlord_grain = harvested_grain * (f32::from(bps) / 10_000.0);
            let tenant_grain = (harvested_grain - landlord_grain).max(0.0);
            let grain_price = self.economy.price[Good::Grain as usize];
            let est_cents = (landlord_grain * grain_price * 100.0).round() as u64;
            match landlord {
                OwnerRef::Household(lhid) => {
                    if let Some(lhi) = self.house_index_by_id(lhid) {
                        self.homes[lhi].stock[Good::Grain] += landlord_grain;
                        self.homes[lhi].record_land_income(self.day, est_cents);
                    } else {
                        self.property.council_grain_barn += landlord_grain;
                    }
                }
                OwnerRef::Person(lpid) => {
                    if let Some(lpi) = self.index(lpid) {
                        let lhi = self.people[lpi].home;
                        self.homes[lhi].stock[Good::Grain] += landlord_grain;
                        self.homes[lhi].record_land_income(self.day, est_cents);
                    } else {
                        self.property.council_grain_barn += landlord_grain;
                    }
                }
                OwnerRef::Council | OwnerRef::Absentee(_) => {
                    self.property.council_grain_barn += landlord_grain;
                }
            }
            return tenant_grain;
        }

        // 2. Özel kira veya özel öz-tarla: öşür yok, tamamı işleyenin.
        if self.property.plots.get(&pid).is_some_and(|p| p.is_private()) {
            return harvested_grain;
        }

        // 3. Mîrî tasarruf tarlası: yalnız gerçekleşen sonbahar hasadından aynî öşür -> meclis ambarı!
        if self.season == 2 {
            if let Some(t) = self.property.tenures.get(&pid) {
                if t.tithe_bps > 0 && harvested_grain > 2.0 {
                    let tithe = harvested_grain * (f32::from(t.tithe_bps) / 10_000.0);
                    self.property.council_grain_barn += tithe;
                    self.property.stats.council_tithe_grain_total += f64::from(tithe);
                    return (harvested_grain - tithe).max(0.0);
                }
            }
        }
        harvested_grain
    }

    /// İşleyenin marjinal ürün payına göre tarım teşvik çarpanı (Stiglitz 1974 / Shaban 1987).
    pub(in crate::sim) fn farm_incentive_multiplier(&self, home: usize) -> f32 {
        let Some(h) = self.homes.get(home) else {
            return 1.0;
        };
        let pid = h
            .field_id
            .and_then(|f| self.property.plot_of_field(f))
            .or_else(|| self.household_cultivated_field_plots(h.house_id).into_iter().next());
        let Some(pid) = pid else {
            return 0.92;
        };
        if let Some(c) = self.property.active_contract_for_plot(pid) {
            return match c.kind {
                ContractKind::Sharecrop {
                    landlord_share_bps, ..
                } => {
                    let tenant_share = 1.0 - f32::from(landlord_share_bps) / 10_000.0;
                    // Sabit ağır ceza değil; marjinal paya duyarlı yumuşak ödünleşim (~0.92..0.96).
                    (0.86 + 0.16 * tenant_share).clamp(0.88, 1.0)
                }
                ContractKind::FixedFieldLease { .. } => 0.99,
                ContractKind::HousingLease { .. } => 1.0,
            };
        }
        1.0
    }

    // =========================================================================
    // 4. MÎRÎ KİRA, ÖZEL KİRA, TAHLİYE VE İPOTEK VADELERİ
    // =========================================================================

    fn settle_miri_tenures_daily(&mut self) {
        let due_pids: Vec<PlotId> = self
            .property
            .tenures
            .iter()
            .filter(|(_, t)| t.weekly_fee_cents > 0 && t.next_due_day <= self.day)
            .map(|(&pid, _)| pid)
            .collect();

        for pid in due_pids {
            let Some(mut t) = self.property.tenures.remove(&pid) else {
                continue;
            };
            let Some(hi) = self.house_index_by_id(t.holder_house_id) else {
                continue; // Hane kapandı: mîrî hak kendiliğinden meclise döndü.
            };
            t.next_due_day = self.day + 15;
            let total_due = t.weekly_fee_cents + t.arrears_cents;
            // Kısmi ödeme mümkün; gıda için minimum nakdi koruyarak öder.
            let payable = self
                .household_total_cash(hi)
                .saturating_sub(self.homes[hi].members as u64 * 45)
                .min(total_due);
            let paid = self.debit_household(hi, payable);
            self.laws.stats.treasury_cents += paid;
            self.property.stats.council_miri_rent_cents_total += paid;
            self.homes[hi].record_rent_due(self.day, t.weekly_fee_cents, paid);

            let new_arrears = total_due.saturating_sub(paid);
            t.arrears_cents = new_arrears;
            if new_arrears == 0 {
                if t.notice_day.is_some() {
                    self.property.stats.evictions_cured += 1;
                }
                t.unpaid_periods = 0;
                t.notice_day = None;
                t.last_active_day = self.day;
                self.property.tenures.insert(pid, t);
            } else {
                t.unpaid_periods = t.unpaid_periods.saturating_add(1);
                // Mîrî konut tasarrufu uzun süreli (≥5 mevsim) ödenmeme sonrası ihbar açar (döngüsel tahliye yok!).
                if t.unpaid_periods >= 5 && t.notice_day.is_none() && self.laws.switches.property_eviction {
                    t.notice_day = Some(self.day);
                }
                let can_evict = self.laws.switches.property_eviction
                    && !t.disputed
                    && t.unpaid_periods >= 6
                    && t.notice_day.is_some_and(|nd| nd + 7 <= self.day);
                if can_evict && self.season == 3 {
                    self.property.stats.evictions_winter_deferred += 1;
                    self.property.tenures.insert(pid, t);
                } else if can_evict {
                    self.property.stats.evictions += 1;
                    self.homes[hi].housing_cooldown_until = self.day + 30;
                    self.relocate_displaced_household(hi, pid, "uzun süreli mîrî kullanım bedeli borcu");
                } else {
                    self.property.tenures.insert(pid, t);
                }
            }
        }
    }

    fn settle_lease_contracts_daily(&mut self) {
        let cids: Vec<u32> = self.property.contracts.keys().copied().collect();
        for cid in cids {
            let Some(mut c) = self.property.contracts.remove(&cid) else {
                continue;
            };
            let Some(hi) = self.house_index_by_id(c.tenant_house_id) else {
                continue; // Kiracı hane kapandı -> sözleşme sonlandı.
            };
            if !self.property.plots.get(&c.plot_id).is_some_and(|p| !p.archived) {
                continue;
            }
            // Vadesi dolan sözleşmeyi yenile veya sonlandır (tarla ekiliyse hasat sonuna kadar korunur!).
            if c.end_day <= self.day {
                let has_crop = self
                    .property
                    .plots
                    .get(&c.plot_id)
                    .is_some_and(|p| p.kind == PlotKind::Field && p.crop > 0.05);
                if c.arrears_cents == 0 || has_crop {
                    c.end_day = self.day + 60;
                } else {
                    if matches!(c.kind, ContractKind::HousingLease { .. }) {
                        self.relocate_displaced_household(hi, c.plot_id, "kira süresi borçlu sona erdi");
                    }
                    continue;
                }
            }
            let due_now = match c.kind {
                ContractKind::HousingLease { weekly_rent_cents } if c.next_due_day <= self.day => {
                    c.next_due_day = self.day + 7;
                    Some(weekly_rent_cents)
                }
                ContractKind::FixedFieldLease { seasonal_rent_cents }
                    if c.next_due_day <= self.day =>
                {
                    c.next_due_day = self.day + 15;
                    Some(seasonal_rent_cents)
                }
                _ => None,
            };
            let Some(period_due) = due_now else {
                self.property.contracts.insert(cid, c);
                continue;
            };

            let total_due = period_due + c.arrears_cents;
            let payable = self
                .household_total_cash(hi)
                .saturating_sub(self.homes[hi].members as u64 * 35)
                .min(total_due);
            let paid = self.debit_household(hi, payable);
            self.credit_plot_owners(c.plot_id, paid, true);
            if matches!(c.kind, ContractKind::HousingLease { .. }) {
                self.homes[hi].record_rent_due(self.day, period_due, paid);
            }

            let new_arrears = total_due.saturating_sub(paid);
            c.arrears_cents = new_arrears;
            if new_arrears == 0 {
                if c.notice_day.is_some() {
                    self.property.stats.evictions_cured += 1;
                }
                c.unpaid_periods = 0;
                c.notice_day = None;
                self.property.contracts.insert(cid, c);
                continue;
            }

            c.unpaid_periods = c.unpaid_periods.saturating_add(1);
            // Malik tahliye kararı: beklenen yeni kira - boşluk maliyeti - merhamet/güven * telafi beklentisi > 0.
            let landlord_rep = match c.landlord {
                OwnerRef::Person(pid) => self.index(pid),
                OwnerRef::Household(lhid) => {
                    self.house_index_by_id(lhid).and_then(|lhi| self.house_rep_index(lhi))
                }
                _ => None,
            };
            let tenant_rep = self.house_rep_index(hi);
            let (mercy, trust_01) = match (landlord_rep, tenant_rep) {
                (Some(li), Some(ti)) => {
                    let l = &self.people[li];
                    let t = &self.people[ti];
                    (
                        0.5 * l.personality.generosity + 0.5 * l.personality.agreeableness,
                        ((l.attitude(t.id) + 1.0) * 0.5).clamp(0.0, 1.0),
                    )
                }
                _ => (0.4, 0.5),
            };
            let recovery_exp = if paid > 0 { 0.55 } else { 0.25 };
            let rent_base = match c.kind {
                ContractKind::HousingLease { weekly_rent_cents } => weekly_rent_cents.max(1),
                ContractKind::FixedFieldLease { seasonal_rent_cents } => {
                    (seasonal_rent_cents / 4).max(1)
                }
                ContractKind::Sharecrop { .. } => 80,
            };
            let unpaid_term = (f32::from(c.unpaid_periods) / 5.0).clamp(0.20, 1.0) * 0.35;
            let arrears_term =
                (new_arrears as f32 / (rent_base as f32 * 4.0)).clamp(0.10, 1.0) * 0.30;
            let low_trust_term = 0.35 * (1.0 - trust_01) * (1.0 - recovery_exp);
            let strictness_term = 0.25 * (1.0 - mercy);
            let evict_score = unpaid_term + arrears_term + low_trust_term + strictness_term
                - 0.45 * mercy * recovery_exp
                - 0.35 * trust_01 * recovery_exp;

            if c.unpaid_periods >= 3 && c.notice_day.is_none() && evict_score > 0.0 && self.laws.switches.property_eviction {
                c.notice_day = Some(self.day);
                if let Some(ti) = tenant_rep {
                    self.people[ti].signal(self.tick, Bubble::Eviction);
                }
            }

            let enforce = self.laws.switches.property_eviction
                && !c.disputed
                && c.unpaid_periods >= 4
                && c.notice_day.is_some_and(|nd| nd + 7 <= self.day)
                && evict_score > 0.0;

            if enforce && self.season == 3 && matches!(c.kind, ContractKind::HousingLease { .. }) {
                // Kışın zorla tahliye ertelenir, borç silinmez!
                self.property.stats.evictions_winter_deferred += 1;
                self.property.contracts.insert(cid, c);
            } else if enforce {
                self.property.stats.evictions += 1;
                let reason_phrase = if self.laws.switches.causal_trace {
                    let tr = build_trace(
                        self.day,
                        CausalKind::PropertyLease,
                        "Kiracıyı tahliye etti",
                        &[
                            ("ödenmeyen kira vadeleri", unpaid_term),
                            ("birikmiş kira borcu", arrears_term),
                            ("düşük telafi güveni", low_trust_term),
                            ("katı malik tutumu", strictness_term),
                        ],
                    );
                    let ph = tr.factors_phrase();
                    if let Some(li) = landlord_rep {
                        self.people[li].law.push_decision(tr);
                    }
                    Some(ph)
                } else {
                    None
                };
                if let Some(ti) = tenant_rep {
                    let tid = self.people[ti].id;
                    let tname = self.people[ti].name.clone();
                    let plot_label = if matches!(c.kind, ContractKind::HousingLease { .. }) {
                        "kiralık evden"
                    } else {
                        "kiralık tarladan"
                    };
                    self.chronicle.record_with_reason(
                        self.day,
                        vec![tid],
                        format_args!(
                            "{tname} hanesi ödenmeyen kira ({} akçe) nedeniyle {plot_label} tahliye edildi.",
                            akce(new_arrears as u64)
                        ),
                        reason_phrase,
                    );
                    self.people[ti].signal(self.tick, Bubble::Eviction);
                }
                if matches!(c.kind, ContractKind::HousingLease { .. }) {
                    self.relocate_displaced_household(hi, c.plot_id, "kira tahliyesi");
                }
            } else {
                self.property.contracts.insert(cid, c);
            }
        }
    }

    fn settle_mortgages_daily(&mut self) {
        let lids: Vec<u32> = self.property.liens.keys().copied().collect();
        for lid in lids {
            let Some(mut lien) = self.property.liens.remove(&lid) else {
                continue;
            };
            if lien.due_day > self.day {
                self.property.liens.insert(lid, lien);
                continue;
            }
            // Borçlu ödeyebiliyorsa ipoteği kapat; en az %25 kısmi ödeme yapabiliyorsa vade 30 gün uzar.
            let mut extended = false;
            let paid_off = if let Some(hi) = self.house_index_by_id(lien.borrower_house_id) {
                let avail = self.household_usable_budget(hi);
                if avail >= lien.balance_cents {
                    let paid = self.debit_household(hi, lien.balance_cents);
                    self.credit_owner(OwnerRef::Person(lien.lender_person_id), paid, false);
                    if let Some(bi) = self.index(lien.borrower_person_id) {
                        self.people[bi].needs.status = (self.people[bi].needs.status + 0.08).min(1.0);
                    }
                    if let Some(li) = self.index(lien.lender_person_id) {
                        self.apply_personality_shock(li, ShockKind::FairTreatment);
                    }
                    true
                } else if lien.status != LienStatus::ForeclosureListed
                    && avail >= (lien.balance_cents / 4).max(50)
                {
                    let paid = self.debit_household(hi, avail.min(lien.balance_cents));
                    self.credit_owner(OwnerRef::Person(lien.lender_person_id), paid, false);
                    lien.balance_cents = lien.balance_cents.saturating_sub(paid);
                    lien.due_day = self.day + 30;
                    lien.status = LienStatus::Active;
                    lien.notice_day = None;
                    extended = true;
                    lien.balance_cents == 0
                } else {
                    false
                }
            } else {
                false
            };
            if paid_off {
                self.cancel_foreclosure(lid);
                continue;
            }
            if extended {
                self.property.liens.insert(lid, lien);
                continue;
            }
            match lien.status {
                LienStatus::Active => {
                    // 1 meclis haftası telafi/yeniden anlaşma ihbarı.
                    lien.status = LienStatus::Notice;
                    lien.notice_day = Some(self.day);
                    self.property.liens.insert(lid, lien);
                }
                LienStatus::Notice => {
                    if lien.notice_day.is_some_and(|nd| nd + 7 <= self.day) {
                        let (val, _) = self.valuate_plot(lien.plot_id);
                        let reserve = (val / 2).max(150);
                        let seller = self
                            .property
                            .plots
                            .get(&lien.plot_id)
                            .map(|p| p.owner)
                            .unwrap_or(OwnerRef::Household(lien.borrower_house_id));
                        if self.property.active_listing_for_plot(lien.plot_id).is_none() {
                            let listing_id = self.property.next_listing_id;
                            self.property.next_listing_id += 1;
                            self.property.listings.insert(
                                listing_id,
                                MarketListing {
                                    id: listing_id,
                                    plot_id: lien.plot_id,
                                    seller,
                                    kind: ListingKind::Foreclosure { lien_id: lid },
                                    listed_day: self.day,
                                    close_day: self.day + 7,
                                    reserve_price_cents: reserve,
                                    valuation_cents: val,
                                    bids: Vec::new(),
                                    suspended_by_clerk: false,
                                    suspension_reason: None,
                                    mayor_proposed_bid_idx: None,
                                    disclosed_conflict: false,
                                    concealed_conflict: false,
                                    reason: "ipotek temerrüdü nedeniyle açık haciz satışı".to_owned(),
                                },
                            );
                            lien.status = LienStatus::ForeclosureListed;
                            self.chronicle.record_actors(
                                self.day,
                                vec![lien.borrower_person_id, lien.lender_person_id],
                                format!(
                                    "{} ipotek borcunu ({} akçe) ödeyemedi; parsel açık haciz satışına çıkarıldı.",
                                    self.name(lien.borrower_person_id),
                                    akce(lien.balance_cents)
                                ),
                            );
                        }
                    }
                    self.property.liens.insert(lid, lien);
                }
                LienStatus::ForeclosureListed => {
                    self.property.liens.insert(lid, lien);
                }
            }
        }
    }

    fn settle_shack_orders_daily(&mut self) {
        let spids: Vec<PlotId> = self.property.shacks.keys().copied().collect();
        for pid in spids {
            let Some(mut shack) = self.property.shacks.remove(&pid) else {
                continue;
            };
            let hi_opt = self.house_index_by_id(shack.occupant_house_id);
            match shack.status {
                ShackStatus::DemolitionNotice { notice_day, urgent } => {
                    if urgent || notice_day + 7 <= self.day {
                        // Gerçek yıkım bütçesi (meclis -> yerel işçi, kapalı devre!).
                        let paid = self.spend_public(SHACK_DEMOLITION_COST_CENTS, 300);
                        if paid < SHACK_DEMOLITION_COST_CENTS && !urgent {
                            self.laws.stats.treasury_cents += paid;
                            self.property.shacks.insert(pid, shack);
                            continue;
                        }
                        if paid > 0 {
                            if let Some(worker) = self
                                .people
                                .iter()
                                .position(|p| p.age() >= 18.0 && !self.isolated(p))
                            {
                                self.people[worker].coins += paid;
                            } else {
                                self.treasury += paid;
                            }
                        }
                        self.map.demolish_building(shack.building_id);
                        if let Some(plot) = self.property.plots.get_mut(&pid) {
                            plot.building_id = None;
                            plot.structure_quality = 0;
                        }
                        self.property.stats.shacks_demolished += 1;
                        if let Some(hi) = hi_opt {
                            let hname = self.household_name(hi);
                            self.chronicle.record(
                                self.day,
                                format_args!("Meclis kararıyla {hname} barakası yıkıldı."),
                            );
                            self.relocate_displaced_household(hi, pid, "baraka yıkımı");
                        }
                    } else {
                        self.property.shacks.insert(pid, shack);
                    }
                }
                ShackStatus::AmnestyCertificate {
                    granted_day,
                    fee_total_cents,
                    mut fee_paid_cents,
                    objection_until,
                } => {
                    if let Some(hi) = hi_opt {
                        // Haftalık af taksiti (hane -> meclis kasası).
                        if (self.day - granted_day).is_multiple_of(7) && fee_paid_cents < fee_total_cents {
                            let rem = fee_total_cents - fee_paid_cents;
                            let inst = (fee_total_cents / 4).max(60).min(rem);
                            let avail = self
                                .household_total_cash(hi)
                                .saturating_sub(self.homes[hi].members as u64 * 80);
                            let pay = self.debit_household(hi, inst.min(avail));
                            self.laws.stats.treasury_cents += pay;
                            fee_paid_cents += pay;
                        }
                        // İtiraz süresi doldu ve bedel kapandı -> özelleştirme açıksa özel tapu, kapalıysa mîrî tasarruf!
                        if self.day >= objection_until && fee_paid_cents >= fee_total_cents {
                            if self.laws.switches.property_privatization {
                                if let Some(plot) = self.property.plots.get_mut(&pid) {
                                    plot.set_sole_owner(OwnerRef::Household(shack.occupant_house_id), self.day);
                                    plot.transfer_lock_until = self.day + 30;
                                }
                            } else {
                                self.property.tenures.insert(
                                    pid,
                                    TenureGrant {
                                        plot_id: pid,
                                        holder_house_id: shack.occupant_house_id,
                                        purpose: TenurePurpose::Occupy,
                                        granted_day: self.day,
                    last_active_day: self.day,
                                        weekly_fee_cents: 16,
                                        tithe_bps: 0,
                                        next_due_day: self.day + 15,
                                        arrears_cents: 0,
                                        unpaid_periods: 0,
                                        notice_day: None,
                                        disputed: false,
                                    },
                                );
                            }
                            shack.status = ShackStatus::Legalized;
                            self.property.stats.amnesties_registered += 1;
                            self.homes[hi].residence = Some(Residence::OwnRight {
                                plot_id: pid,
                                building_id: shack.building_id,
                            });
                            let hname = self.household_name(hi);
                            let rep_id = self.house_rep_index(hi).map(|ri| self.people[ri].id);
                            let reason = if self.laws.switches.causal_trace {
                                let (tr, ph) = build_rule_trace(
                                    self.day,
                                    CausalKind::Housing,
                                    "Af bedelini kapatıp tapu aldı",
                                    "itiraz süresi doldu, af taksitleri tamamlandı ve fiilî ikamet tescil edildi",
                                );
                                if let Some(ri) = rep_id.and_then(|id| self.index(id)) {
                                    self.people[ri].law.push_decision(tr);
                                    self.people[ri].signal(self.tick, Bubble::Key);
                                }
                                Some(ph)
                            } else {
                                None
                            };
                            self.chronicle.record_with_reason(
                                self.day,
                                rep_id.into_iter().collect(),
                                format_args!(
                                    "{hname}, af tahsis bedelini kapatıp baraka arsasının tapusunu tescil ettirdi."
                                ),
                                reason,
                            );
                        } else {
                            shack.status = ShackStatus::AmnestyCertificate {
                                granted_day,
                                fee_total_cents,
                                fee_paid_cents,
                                objection_until,
                            };
                        }
                    }
                    self.property.shacks.insert(pid, shack);
                }
                _ => {
                    self.property.shacks.insert(pid, shack);
                }
            }
        }
    }

    // =========================================================================
    // 5. İLAN KAPANIŞI, KAYIRMA (FAVORITISM) VE KÂTİP DENETİMİ
    // =========================================================================

    fn mayor_closeness_to_person(&self, mayor_id: u32, other_id: u32) -> f32 {
        let (Some(mi), Some(oi)) = (self.index(mayor_id), self.index(other_id)) else {
            return 0.0;
        };
        let m = &self.people[mi];
        let o = &self.people[oi];
        let kin = if self.close_kin(m, o) || m.surname == o.surname {
            1.0
        } else {
            0.0
        };
        let trust_01 = ((m.attitude(o.id) + 1.0) * 0.5).clamp(0.0, 1.0);
        // Görünür destek vekili (gizli oy okunmaz; yalnız açık güven/yakın ilişki).
        let support = ((o.attitude(m.id) + 0.2) * 0.8).clamp(0.0, 1.0);
        (0.45 * kin + 0.30 * trust_01 + 0.25 * support).clamp(0.0, 1.0)
    }

    fn perceived_audit_level(&self) -> f32 {
        let mut level = 0.08f32;
        if let Some(ci) = self.active_clerk_index() {
            let c = &self.people[ci];
            let skill = c.law.ext_skills[crate::person::Profession::Clerk as usize];
            level += 0.35 + 0.25 * skill + 0.15 * c.personality.honesty;
        }
        if self
            .property
            .recent_clerk_audit_day
            .is_some_and(|d| self.day.saturating_sub(d) <= 45)
        {
            level += 0.18;
        }
        level.clamp(0.0, 0.95)
    }

    fn cancel_foreclosure(&mut self, lien_id: u32) {
        let id = self.property.listings.values().find_map(|l| {
            (l.kind == ListingKind::Foreclosure { lien_id }).then_some(l.id)
        });
        if let Some(listing) = id.and_then(|id| self.property.listings.remove(&id)) {
            for bid in &listing.bids {
                self.refund_bid(bid);
            }
        }
    }

    fn refund_bid(&mut self, bid: &Bid) {
        if bid.escrow_cents == 0 {
            return;
        }
        if let Some(hi) = self.house_index_by_id(bid.bidder_house_id) {
            self.homes[hi].coins += bid.escrow_cents;
        } else {
            self.treasury += bid.escrow_cents;
        }
    }

    fn close_due_listings(&mut self) {
        let due_ids: Vec<u32> = self
            .property
            .listings
            .iter()
            .filter(|(_, l)| l.close_day <= self.day)
            .map(|(&id, _)| id)
            .collect();

        for lid in due_ids {
            let Some(mut listing) = self.property.listings.remove(&lid) else {
                continue;
            };
            // Yalnız satış/haciz ilanları burada kapanır; kira ilanları eşleşmeyle veya süre bitince düşer.
            if matches!(
                listing.kind,
                ListingKind::ForRentHousing | ListingKind::ForLeaseField
            ) {
                for b in &listing.bids {
                    self.refund_bid(b);
                }
                continue;
            }
            let Some(plot_snap) = self.property.plots.get(&listing.plot_id).cloned() else {
                for b in &listing.bids {
                    self.refund_bid(b);
                }
                continue;
            };
            if plot_snap.archived || plot_snap.common_access
                || (listing.kind == ListingKind::PrivateSale
                    && !may_list_whole(&plot_snap, listing.seller))
            {
                for b in &listing.bids {
                    self.refund_bid(b);
                }
                continue;
            }

            // Geçerli teklifleri filtrele (aktif hane, taban/yasal alt sınır üstü).
            let legal_floor = match listing.kind {
                ListingKind::CouncilNegotiated => (listing.valuation_cents * 70) / 100,
                _ => listing.reserve_price_cents,
            };
            let mut valid_indices: Vec<usize> = listing
                .bids
                .iter()
                .enumerate()
                .filter(|(_, b)| {
                    self.house_index_by_id(b.bidder_house_id).is_some()
                        && b.amount_cents >= legal_floor
                        && b.escrow_cents >= b.amount_cents
                })
                .map(|(idx, _)| idx)
                .collect();

            if valid_indices.is_empty() {
                for b in &listing.bids {
                    self.refund_bid(b);
                }
                // Alıcısız haciz: zorunlu bedelsiz el koyma YOK, rehin sürer!
                if let ListingKind::Foreclosure { lien_id } = listing.kind {
                    self.property.stats.foreclosures_unsold += 1;
                    if let Some(lien) = self.property.liens.get_mut(&lien_id) {
                        lien.status = LienStatus::Active;
                        lien.due_day = self.day + 30;
                        lien.notice_day = None;
                    }
                }
                continue;
            }

            // En yüksek saf teklif (eşitlikte erken başvuru, sonra küçük hane ID).
            valid_indices.sort_by(|&a, &b| {
                let ba = &listing.bids[a];
                let bb = &listing.bids[b];
                bb.amount_cents
                    .cmp(&ba.amount_cents)
                    .then(ba.submitted_day.cmp(&bb.submitted_day))
                    .then(ba.bidder_house_id.cmp(&bb.bidder_house_id))
            });
            let highest_idx = valid_indices[0];
            let mut winner_idx = highest_idx;
            let mut counterfactual_favoritism = false;
            let mut concealed_conflict = false;
            let mut floor_violation = false;

            // Pazarlık satışında muhtar tercihi ve kayırma denetimi.
            if listing.kind == ListingKind::CouncilNegotiated
                && self.laws.switches.property_favoritism
            {
                if let Some(mayor_id) = self.laws.stats.mayor_id {
                    if let Some(mi) = self.index(mayor_id) {
                        let mayor_home_id = self.homes[self.people[mi].home].house_id;
                        let honesty = self.people[mi].personality.honesty;
                        let audit_perc = self.perceived_audit_level();

                        let mut best_mayor = (highest_idx, -1.0f32, 0.0f32);
                        for &idx in &valid_indices {
                            let b = &listing.bids[idx];
                            // Muhtar kendi/öz hanesine öneri yapamaz!
                            if b.bidder_house_id == mayor_home_id {
                                continue;
                            }
                            let close = self.mayor_closeness_to_person(mayor_id, b.bidder_person_id);
                            let intent_bonus = 0.50 * (1.0 - honesty) * (1.0 - audit_perc) * close;
                            let price_ratio =
                                b.amount_cents as f32 / listing.valuation_cents.max(1) as f32;
                            let score = price_ratio + intent_bonus;
                            if score > best_mayor.1 {
                                best_mayor = (idx, score, close);
                            }
                        }
                        if best_mayor.0 != highest_idx {
                            // Karşı-olgusal kayırma: bağ puanı çıkarılınca kazanan değişiyor!
                            counterfactual_favoritism = true;
                            self.property.stats.favoritism_attempted += 1;
                            winner_idx = best_mayor.0;
                            if best_mayor.2 >= 0.35 {
                                if honesty < 0.52 {
                                    concealed_conflict = true;
                                } else {
                                    listing.disclosed_conflict = true;
                                }
                            }
                            if listing.bids[winner_idx].amount_cents < listing.reserve_price_cents {
                                floor_violation = true;
                            }
                        }

                        // Kapanış öncesi aktif kâtip ön denetimi: kanıtlı usulsüzlüğü askıya al!
                        if counterfactual_favoritism
                            && self.laws.switches.property_clerk_audit
                            && self.active_clerk_index().is_some()
                        {
                            let ci = self.active_clerk_index().unwrap();
                            let c = &self.people[ci];
                            let c_skill = c.law.ext_skills[crate::person::Profession::Clerk as usize];
                            let c_honesty = c.personality.honesty;
                            let indep = 1.0 - self.mayor_closeness_to_person(mayor_id, c.id);
                            let denetim = 0.40 * c_skill + 0.30 * c_honesty + 0.20 * indep + 0.10;
                            let higher_bid_ev = if listing.bids[highest_idx].amount_cents
                                > listing.bids[winner_idx].amount_cents
                            {
                                let gap_ratio = ((listing.bids[highest_idx].amount_cents
                                    - listing.bids[winner_idx].amount_cents)
                                    as f32
                                    / listing.bids[highest_idx].amount_cents.max(1) as f32)
                                    .clamp(0.0, 1.0);
                                0.22 + 0.38 * gap_ratio
                            } else {
                                0.0
                            };
                            let conflict_ev = if concealed_conflict { 0.35 } else { 0.20 };
                            let evidence_strength = conflict_ev + higher_bid_ev;
                            if denetim + evidence_strength > 1.18 {
                                // Kapanış askıya alındı -> açık artırmaya çevrilir!
                                self.property.stats.favoritism_suspended += 1;
                                self.property.stats.clerk_audits += 1;
                                self.laws.services.clerk_catches_total += 1;
                                self.property.recent_clerk_audit_day = Some(self.day);
                                let clerk_id = c.id;
                                let clerk_name = c.name.clone();
                                let mayor_name = self.name(mayor_id).to_owned();
                                let reason = if self.laws.switches.causal_trace {
                                    let tr = build_trace(
                                        self.day,
                                        CausalKind::PropertySale,
                                        "Kayırmalı satışı askıya aldı",
                                        &[
                                            ("dosyada daha yüksek teklif farkı", higher_bid_ev),
                                            ("kâtip inceleme becerisi", 0.40 * c_skill),
                                            ("kâtip dürüstlüğü", 0.30 * c_honesty),
                                            ("muhtardan bağımsızlık", 0.20 * indep),
                                            ("çıkar çatışması kanıtı", conflict_ev),
                                        ],
                                    );
                                    let ph = tr.factors_phrase();
                                    self.people[ci].law.push_decision(tr);
                                    Some(ph)
                                } else {
                                    None
                                };
                                self.chronicle.record_with_reason(
                                    self.day,
                                    vec![clerk_id, mayor_id],
                                    format_args!(
                                        "Kâtip {clerk_name}, Muhtar {mayor_name}{} pazarlık satış önerisinde daha yüksek teklif saptayıp kapanışı askıya aldı; parsel açık artırmaya çevrildi.",
                    ilgi_eki(&mayor_name)
                                    ),
                                    reason,
                                );
                                // İlanı açık artırmaya çevir ve 7 gün uzat (emanetler korunur!).
                                listing.kind = ListingKind::CouncilAuction;
                                listing.close_day = self.day + 7;
                                listing.suspended_by_clerk = true;
                                listing.suspension_reason =
                                    Some("Kâtip denetimi: daha yüksek geçerli teklif".to_owned());
                                self.property.listings.insert(lid, listing);
                                continue;
                            }
                        }
                    }
                }
            }

            // Kapanışı uygula! Kazanan dışındaki tüm tekliflerin emanetini iade et.
            let win_bid = listing.bids[winner_idx].clone();
            let best_other_bid_cents = valid_indices
                .iter()
                .filter(|&&i| i != winner_idx)
                .map(|&i| listing.bids[i].amount_cents)
                .max()
                .unwrap_or(0);
            for (idx, b) in listing.bids.iter().enumerate() {
                if idx != winner_idx {
                    self.refund_bid(b);
                }
            }
            let price = win_bid.amount_cents;
            let extra_escrow = win_bid.escrow_cents.saturating_sub(price);
            if extra_escrow > 0 {
                if let Some(hi) = self.house_index_by_id(win_bid.bidder_house_id) {
                    self.homes[hi].coins += extra_escrow;
                } else {
                    self.treasury += extra_escrow;
                }
            }

            // Çift taraflı para dağılımı (harç -> rehin kapanışı -> satıcı).
            match listing.kind {
                ListingKind::CouncilAuction | ListingKind::CouncilNegotiated => {
                    self.laws.stats.treasury_cents += price;
                    if listing.kind == ListingKind::CouncilAuction {
                        self.property.stats.council_sales_auction += 1;
                    } else {
                        self.property.stats.council_sales_negotiated += 1;
                        if price < listing.valuation_cents {
                            let disc_bps = (((listing.valuation_cents - price) * 10_000)
                                / listing.valuation_cents.max(1))
                            .min(10_000) as u16;
                            self.property.stats.below_market_discounts_bps.push(disc_bps);
                        }
                    }
                    if counterfactual_favoritism {
                        self.property.stats.favoritism_completed += 1;
                    }
                    // Kâtip denetim dosyası aç (kapanmış pazarlık ve indirimli satışlar incelenebilir).
                    if listing.kind == ListingKind::CouncilNegotiated {
                        if let Some(mayor_id) = self.laws.stats.mayor_id {
                            if self.property.audit_cases.len() >= 64 {
                                self.property.audit_cases.pop_front();
                            }
                            self.property.audit_cases.push_back(AuditCase {
                                listing_id: lid,
                                plot_id: listing.plot_id,
                                mayor_id,
                                buyer_house_id: win_bid.bidder_house_id,
                                sale_price_cents: price,
                                valuation_cents: listing.valuation_cents,
                                best_other_bid_cents,
                                concealed_conflict,
                                floor_violation,
                                counterfactual_favoritism,
                                day: self.day,
                                audited: false,
                                upheld: false,
                            });
                        }
                    }
                }
                ListingKind::PrivateSale => {
                    self.property.stats.private_sales += 1;
                    let fee = (price * TRANSFER_FEE_BPS) / 10_000;
                    self.laws.stats.treasury_cents += fee;
                    let mut net = price.saturating_sub(fee);
                    // Aktif ipotek varsa alıcı bedelinden önce alacaklı kapatılır!
                    if let Some(lien_id) = self
                        .property
                        .active_lien_for_plot(listing.plot_id)
                        .map(|l| l.id)
                    {
                        if let Some(lien) = self.property.liens.remove(&lien_id) {
                            let payoff = net.min(lien.balance_cents);
                            net -= payoff;
                            self.credit_owner(OwnerRef::Person(lien.lender_person_id), payoff, false);
                        }
                    }
                    self.credit_plot_owners(listing.plot_id, net, false);
                }
                ListingKind::Foreclosure { lien_id } => {
                    self.property.stats.foreclosures_completed += 1;
                    let fee = (price * TRANSFER_FEE_BPS) / 10_000;
                    self.laws.stats.treasury_cents += fee;
                    let net = price.saturating_sub(fee);
                    if let Some(lien) = self.property.liens.remove(&lien_id) {
                        let to_lender = net.min(lien.balance_cents);
                        let surplus = net.saturating_sub(to_lender);
                        self.credit_owner(OwnerRef::Person(lien.lender_person_id), to_lender, false);
                        if surplus > 0 {
                            self.credit_plot_owners(listing.plot_id, surplus, false);
                        }
                        let shortfall = lien.balance_cents.saturating_sub(to_lender);
                        if shortfall > 0 {
                            // Yalnız kalan açık sıradan nakit alacak olarak borç yoluna bırakılır (çifte tahsil yok!).
                            self.laws.complaints.push(Complaint::Debt(
                                lien.borrower_person_id,
                                lien.lender_person_id,
                                shortfall,
                            ));
                        }
                        // Eski malik oturuyorsa barınma geçişi başlat (mevcut kiracı varsa kiracı korunur!).
                        if let Some(old_hi) = self.house_index_by_id(lien.borrower_house_id) {
                            if self.homes[old_hi]
                                .residence
                                .and_then(|r| r.plot_id())
                                == Some(listing.plot_id)
                            {
                                self.relocate_displaced_household(
                                    old_hi,
                                    listing.plot_id,
                                    "ipotek haczi nedeniyle konut devri",
                                );
                            }
                        }
                    } else {
                        self.credit_plot_owners(listing.plot_id, net, false);
                    }
                }
                ListingKind::ForRentHousing | ListingKind::ForLeaseField => unreachable!(),
            }

            // Tapu devri: aktif kiracı sözleşmesi bozulmaz, gelecek ödemeler yeni malike gider!
            let new_owner = OwnerRef::Household(win_bid.bidder_house_id);
            if let Some(plot) = self.property.plots.get_mut(&listing.plot_id) {
                plot.set_sole_owner(new_owner, self.day);
            }
            self.property.tenures.remove(&listing.plot_id);
            for c in self.property.contracts.values_mut() {
                if c.plot_id == listing.plot_id {
                    c.landlord = new_owner;
                }
            }

            // Emsal kaydı (af, haciz ve kayırmalı/itirazlı satışlar emsal değildir!).
            let arms_length = matches!(
                listing.kind,
                ListingKind::CouncilAuction | ListingKind::PrivateSale
            ) && !counterfactual_favoritism;
            let structure_val = if plot_snap.building_id.is_some() {
                (2_200.0 * f32::from(plot_snap.structure_quality.max(150)) / 1000.0).round() as u64
            } else {
                0
            };
            if self.property.comps.len() >= 160 {
                self.property.comps.pop_front();
            }
            self.property.comps.push_back(SaleComp {
                day: self.day,
                kind: plot_snap.kind,
                area_tiles: plot_snap.area(),
                price_cents: price,
                quality: plot_snap.quality,
                access_score: plot_snap.access_score,
                flood_risk: plot_snap.flood_risk,
                dist_to_market: plot_snap.dist_to_market,
                has_building: plot_snap.building_id.is_some(),
                structure_value_cents: structure_val,
                arms_length,
            });

            // Alıcı hanenin evsizse/misafirse yeni aldığı boş eve taşınması.
            if let Some(bhi) = self.house_index_by_id(win_bid.bidder_house_id) {
                if let Some(bid) = plot_snap.building_id {
                    let has_tenant = self
                        .property
                        .active_contract_for_plot(listing.plot_id)
                        .is_some();
                    if !has_tenant
                        && matches!(
                            self.homes[bhi].residence_kind(),
                            ResidenceKind::Outdoors | ResidenceKind::Guest | ResidenceKind::Shack
                        )
                    {
                        self.move_household_to_building(
                            bhi,
                            Residence::OwnRight {
                                plot_id: listing.plot_id,
                                building_id: bid,
                            },
                        );
                    }
                }
                let buyer_name = self.name(win_bid.bidder_person_id).to_owned();
                let kind_tr = match plot_snap.kind {
                    PlotKind::Field => "tarla",
                    PlotKind::Residential if plot_snap.building_id.is_some() => "ev ve arsası",
                    PlotKind::Residential => "konut arsası",
                    _ => "parsel",
                };
                let sale_tr = match listing.kind {
                    ListingKind::CouncilAuction => "meclis açık artırmasıyla",
                    ListingKind::CouncilNegotiated => "meclis pazarlık satışıyla",
                    ListingKind::PrivateSale => "özel satışla",
                    ListingKind::Foreclosure { .. } => "açık haciz satışıyla",
                    _ => "satışla",
                };
                let reason = if self.laws.switches.causal_trace {
                    let expected_yield = match plot_snap.kind {
                        PlotKind::Field => 0.60 + 0.25 * (f32::from(plot_snap.quality) / 1000.0),
                        PlotKind::Residential => {
                            0.52 + 0.25 * (f32::from(plot_snap.access_score) / 1000.0)
                        }
                        _ => 0.36,
                    };
                    let security_gap = match self.homes[bhi].residence_kind() {
                        ResidenceKind::Outdoors => 1.0,
                        ResidenceKind::Guest => 0.80,
                        ResidenceKind::Shack => 0.70,
                        ResidenceKind::Rented => 0.55,
                        ResidenceKind::OwnRight => {
                            if plot_snap.kind == PlotKind::Field {
                                0.45
                            } else {
                                0.25
                            }
                        }
                    };
                    let (patience, ambition) = self
                        .index(win_bid.bidder_person_id)
                        .map(|pi| {
                            (
                                self.people[pi].personality.patience,
                                self.people[pi].personality.ambition,
                            )
                        })
                        .unwrap_or((0.5, 0.5));
                    let post_budget = self.household_usable_budget(bhi) + price;
                    let afford_margin =
                        (1.0 - price as f32 / post_budget.max(1) as f32).clamp(0.05, 1.0) * 0.35;
                    let discount_gain = (listing.valuation_cents.saturating_sub(price) as f32
                        / listing.valuation_cents.max(1) as f32)
                        .clamp(0.0, 0.6)
                        * 0.50;
                    let tr = build_trace(
                        self.day,
                        CausalKind::PropertySale,
                        format!("{kind_tr} satın aldı"),
                        &[
                            ("kullanım ve getiri beklentisi", expected_yield * 0.55),
                            ("barınma ve mülkiyet güvencesi", 0.25 * security_gap),
                            ("sabır ve mülk edinme hırsı", 0.15 * patience + 0.12 * ambition),
                            ("uygun fiyat ve bütçe marjı", afford_margin + discount_gain),
                        ],
                    );
                    let ph = tr.factors_phrase();
                    if let Some(pi) = self.index(win_bid.bidder_person_id) {
                        self.people[pi].law.push_decision(tr);
                        self.people[pi].signal(self.tick, Bubble::Key);
                    }
                    Some(ph)
                } else {
                    None
                };
                self.chronicle.record_with_reason(
                    self.day,
                    vec![win_bid.bidder_person_id],
                    format_args!(
                        "{buyer_name} hanesi {sale_tr} {} akçeye {kind_tr} satın aldı ({}).",
                        akce(price as u64),
                        listing.reason
                    ),
                    reason,
                );
            }
        }
    }

    /// Kapanmış pazarlık satışlarında kâtip sonradan dosya denetimi (en yüksek öncelikli 2 dosya).
    fn step_clerk_property_audit(&mut self) {
        if !self.laws.switches.property_clerk_audit {
            return;
        }
        let Some(ci) = self.active_clerk_index() else {
            return;
        };
        let clerk_id = self.people[ci].id;
        let clerk_name = self.people[ci].name.clone();
        let clerk_skill = self.people[ci].law.ext_skills[crate::person::Profession::Clerk as usize];
        let clerk_honesty = self.people[ci].personality.honesty;

        let mut candidates: Vec<(usize, f32)> = self
            .property
            .audit_cases
            .iter()
            .enumerate()
            .filter(|(_, c)| !c.audited)
            .map(|(idx, c)| {
                let disc = (c.valuation_cents.saturating_sub(c.sale_price_cents) as f32
                    / c.valuation_cents.max(1) as f32)
                    .clamp(0.0, 1.0);
                let conf = if c.concealed_conflict { 0.5 } else { 0.0 };
                (idx, disc + conf)
            })
            .collect();
        candidates.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));

        for (idx, _prio) in candidates.into_iter().take(2) {
            let case = self.property.audit_cases[idx].clone();
            self.property.audit_cases[idx].audited = true;
            self.property.stats.clerk_audits += 1;
            self.property.recent_clerk_audit_day = Some(self.day);

            // Kanıt zorunlu: düşük fiyat TEK BAŞINA ihlal değildir!
            let has_evidence = case.concealed_conflict
                || case.floor_violation
                || case.best_other_bid_cents > case.sale_price_cents;
            if !has_evidence {
                continue;
            }
            let indep = 1.0 - self.mayor_closeness_to_person(case.mayor_id, clerk_id);
            let denetim = 0.40 * clerk_skill + 0.30 * clerk_honesty + 0.20 * indep + 0.10;
            if denetim < 0.42 {
                continue;
            }

            self.property.audit_cases[idx].upheld = true;
            self.laws.services.clerk_catches_total += 1;
            if case.counterfactual_favoritism {
                self.property.stats.favoritism_detected += 1;
            } else {
                self.property.stats.clerk_false_positives += 1;
            }

            // Kesinleşen tapu geriye dönük iptal edilmez; kanıtlı ihlale ceza, itibar ve dilekçe/protesto!
            let mayor_name = self.name(case.mayor_id).to_owned();
            if let Some(mi) = self.index(case.mayor_id) {
                let fine = self.people[mi].coins.min(350);
                self.people[mi].coins -= fine;
                self.laws.stats.treasury_cents += fine;
                self.people[mi].law.reputation = (self.people[mi].law.reputation - 0.35).max(-1.0);
                self.people[mi].needs.status = (self.people[mi].needs.status - 0.28).max(0.0);
                if self.laws.switches.shame_guilt {
                    self.people[mi].law.shame = (self.people[mi].law.shame + 0.38).min(1.0);
                    self.apply_personality_shock(mi, ShockKind::PublicShame);
                }
            }
            // Kasabada hesap verebilirlik şikâyeti biriktir -> protesto ve erken seçim yasasına bağlanır!
            self.laws.petitions.push(Petition {
                author: clerk_id,
                kind: PetitionKind::Accountability,
                day: self.day,
            });
            self.laws.stats.petitions += 1;
            self.laws.unmet_petitions = (self.laws.unmet_petitions + 4).min(40);
            for p in &mut self.people {
                if p.id != case.mayor_id {
                    p.remember(self.day, case.mayor_id, Interaction::Audit, -0.22);
                }
            }
            let reason = if self.laws.switches.causal_trace {
                let bid_gap_ev = if case.best_other_bid_cents > case.sale_price_cents {
                    let ratio = ((case.best_other_bid_cents - case.sale_price_cents) as f32
                        / case.best_other_bid_cents.max(1) as f32)
                        .clamp(0.0, 1.0);
                    0.20 + 0.45 * ratio
                } else {
                    0.0
                };
                let floor_disc = (case.valuation_cents.saturating_sub(case.sale_price_cents) as f32
                    / case.valuation_cents.max(1) as f32)
                    .clamp(0.0, 1.0);
                let floor_ev = if case.floor_violation {
                    0.20 + 0.35 * floor_disc
                } else {
                    0.0
                };
                let tr = build_trace(
                    self.day,
                    CausalKind::PropertySale,
                    "Kayırmalı satışı belgeledi",
                    &[
                        ("arşivde daha yüksek teklif farkı", bid_gap_ev),
                        ("gizlenmiş çıkar çatışması", if case.concealed_conflict { 0.40 } else { 0.0 }),
                        ("taban fiyat altı satış", floor_ev),
                        ("kâtip inceleme becerisi", 0.40 * clerk_skill),
                        ("kâtip dürüstlüğü ve bağımsızlığı", 0.30 * clerk_honesty + 0.20 * indep),
                    ],
                );
                let ph = tr.factors_phrase();
                if let Some(ci2) = self.index(clerk_id) {
                    self.people[ci2].law.push_decision(tr);
                }
                Some(ph)
            } else {
                None
            };
            self.chronicle.record_with_reason(
                self.day,
                vec![clerk_id, case.mayor_id],
                format_args!(
                    "Kâtip {clerk_name}, Muhtar {mayor_name}{} pazarlık satışında usulsüz kayırma belgeledi; meclis para cezası kesti ve kasabada tepki yükseldi.",
                    ilgi_eki(&mayor_name)
                ),
                reason,
            );
        }
    }

    // =========================================================================
    // 6. KAMU SATIŞ ÖNERİSİ (KASA AÇIĞI NEDENİYLE ÖZELLEŞTİRME)
    // =========================================================================

    fn step_council_privatization(&mut self) {
        if !self.laws.switches.property_privatization
            || !self.laws.switches.politics
            || self.laws.council.is_empty()
            || self.day < 30
            || self.day < self.property.last_council_sale_day.saturating_add(30)
        {
            return;
        }
        // Haftada en çok bir açık kamu satışı yetkisi.
        let has_active_council_sale = self.property.listings.values().any(|l| {
            matches!(
                l.kind,
                ListingKind::CouncilAuction | ListingKind::CouncilNegotiated
            )
        });
        if has_active_council_sale {
            return;
        }

        // Meclis kasası (`laws.stats.treasury_cents`) zorunlu taahhüt + asgari rezerv karşısında açık veriyor mu?
        let mut obligations = 650u64; // muhtar + bakım
        if self.laws.services.teacher.is_some() {
            obligations += 450;
        }
        if self.laws.services.healer.is_some() {
            obligations += 300;
        }
        if self.laws.services.clerk.is_some() {
            obligations += 400;
        }
        obligations += self.laws.services.guards.len() as u64 * 420;
        let urgent_service = if self.constructions.iter().any(|c| c.sponsor == crate::Sponsor::Public)
            || !self.laws.petitions.is_empty()
        {
            0.55f32
        } else {
            0.15f32
        };

        let council_cash = self.laws.stats.treasury_cents;
        let need_target = obligations + MIN_COUNCIL_RESERVE_CENTS;
        let acik = if council_cash < need_target {
            ((need_target - council_cash) as f32 / MIN_COUNCIL_RESERVE_CENTS as f32).clamp(0.0, 1.0)
        } else {
            0.0
        };

        if acik > 0.05 {
            self.property.consecutive_deficit_weeks =
                self.property.consecutive_deficit_weeks.saturating_add(1);
        } else {
            self.property.consecutive_deficit_weeks = 0;
            return;
        }
        // İki ardışık incelemede pozitif açık şartı!
        if self.property.consecutive_deficit_weeks < 2 {
            return;
        }

        // Asgari mîrî rezerv stoğunu koruyarak uygun boş, ihtilafsız, ortak olmayan parsel seç.
        let total_miri_houses = self
            .property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && p.owner == OwnerRef::Council
                    && p.kind == PlotKind::Residential
                    && p.building_id.is_some()
                    && !self.property.shacks.contains_key(&p.id)
            })
            .count();
        let free_miri_houses = self
            .property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && p.owner == OwnerRef::Council
                    && p.kind == PlotKind::Residential
                    && p.building_id.is_some()
                    && !self.property.tenures.contains_key(&p.id)
                    && self.property.active_contract_for_plot(p.id).is_none()
                    && !self.property.shacks.contains_key(&p.id)
                    && self.property.active_listing_for_plot(p.id).is_none()
            })
            .count();
        let free_miri_fields = self
            .property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && p.owner == OwnerRef::Council
                    && p.kind == PlotKind::Field
                    && !self.property.tenures.contains_key(&p.id)
                    && self.property.active_contract_for_plot(p.id).is_none()
                    && self.property.active_listing_for_plot(p.id).is_none()
            })
            .count();

        let candidates: Vec<PlotId> = self
            .property
            .plots
            .values()
            .filter(|p| {
                if p.archived
                    || p.owner != OwnerRef::Council
                    || has_resident_share(p)
                    || p.common_access
                    || p.kind == PlotKind::PublicInfra
                    || self.property.active_lien_for_plot(p.id).is_some()
                    || self.property.tenures.contains_key(&p.id)
                    || self.property.active_contract_for_plot(p.id).is_some()
                    || self.property.shacks.contains_key(&p.id)
                    || self.property.active_listing_for_plot(p.id).is_none() == false
                {
                    return false;
                }
                match p.kind {
                    PlotKind::Field => free_miri_fields > MIN_FREE_MIRI_FIELDS,
                    PlotKind::Residential if p.building_id.is_some() => {
                        free_miri_houses > MIN_FREE_MIRI_HOUSES && total_miri_houses > 10
                    }
                    PlotKind::Residential | PlotKind::Waste => true,
                    _ => false,
                }
            })
            .map(|p| p.id)
            .collect();

        if candidates.is_empty() {
            return;
        }
        // Gelir odaklı deterministik öncelik: kasa açığı yüksekken önce boş tarla/ev (gerçek gelir), yoksa konut arsası/çorak.
        let mut ranked = candidates;
        ranked.sort_by_key(|&pid| {
            let p = &self.property.plots[&pid];
            let tier = match p.kind {
                PlotKind::Field => 0u8,
                PlotKind::Residential if p.building_id.is_some() => 1u8,
                PlotKind::Residential => 2u8,
                _ => 3u8,
            };
            (tier, pid)
        });
        let top_tier = {
            let p = &self.property.plots[&ranked[0]];
            match p.kind {
                PlotKind::Field => 0u8,
                PlotKind::Residential if p.building_id.is_some() => 1u8,
                PlotKind::Residential => 2u8,
                _ => 3u8,
            }
        };
        let top_slice: Vec<PlotId> = ranked
            .into_iter()
            .filter(|&pid| {
                let p = &self.property.plots[&pid];
                let tier = match p.kind {
                    PlotKind::Field => 0u8,
                    PlotKind::Residential if p.building_id.is_some() => 1u8,
                    PlotKind::Residential => 2u8,
                    _ => 3u8,
                };
                tier == top_tier
            })
            .collect();
        let pick_idx = ((self.day / 7) as usize + self.property.stats.council_sales_auction as usize)
            % top_slice.len();
        let chosen_pid = top_slice[pick_idx];
        let (val, thin_market) = self.valuate_plot(chosen_pid);

        // Meclis oylaması: 0.55*açık + 0.20*acil_hizmet - 0.25*kaybedilen_kira - 0.20*yerel_kıtlık - 0.15*korumacılık > 0.
        let lost_rent = if self
            .property
            .plots
            .get(&chosen_pid)
            .is_some_and(|p| p.building_id.is_some() || p.kind == PlotKind::Field)
        {
            0.35f32
        } else {
            0.10f32
        };
        let local_scarcity = self
            .market_pressure(
                self.property
                    .plots
                    .get(&chosen_pid)
                    .map(|p| p.kind)
                    .unwrap_or(PlotKind::Residential),
            )
            .clamp(0.0, 1.0);

        let mut yes_votes = 0usize;
        let mut voters = 0usize;
        let mut cons_sum = 0.0f32;
        for &(cid, plat) in &self.laws.council {
            if self.index(cid).is_none() {
                continue;
            }
            voters += 1;
            cons_sum += plat.conservation;
            let vote_score = 0.55 * acik
                + 0.20 * urgent_service
                - 0.25 * lost_rent
                - 0.20 * local_scarcity
                - 0.15 * plat.conservation;
            if vote_score > 0.0 {
                yes_votes += 1;
            }
        }
        if voters == 0 || yes_votes * 2 <= voters {
            return;
        }
        let avg_cons = cons_sum / voters as f32;

        // Açık artırma varsayılan; ince piyasa veya acil kasa darlığında ayrı oyla pazarlık açılabilir.
        let negotiated = (thin_market || acik > 0.55)
            && self.laws.switches.property_favoritism
            && self
                .laws
                .stats
                .mayor_id
                .and_then(|mid| self.index(mid))
                .is_some_and(|mi| self.people[mi].personality.honesty < 0.62 || acik > 0.72);
        let (kind, reserve) = if negotiated {
            (ListingKind::CouncilNegotiated, (val * 75) / 100)
        } else {
            (ListingKind::CouncilAuction, (val * 82) / 100)
        };

        let listing_id = self.property.next_listing_id;
        self.property.next_listing_id += 1;
        let reason_text = format!("kasası {} akçeye düşen meclisin satışı", akce(council_cash as u64));
        self.property.listings.insert(
            listing_id,
            MarketListing {
                id: listing_id,
                plot_id: chosen_pid,
                seller: OwnerRef::Council,
                kind,
                listed_day: self.day,
                close_day: self.day + 7,
                reserve_price_cents: reserve.max(150),
                valuation_cents: val,
                bids: Vec::new(),
                suspended_by_clerk: false,
                suspension_reason: None,
                mayor_proposed_bid_idx: None,
                disclosed_conflict: false,
                concealed_conflict: false,
                reason: reason_text.clone(),
            },
        );
        self.property.consecutive_deficit_weeks = 0;
        self.property.last_council_sale_day = self.day;

        let mode_str = if negotiated { "pazarlık usulüyle" } else { "açık artırmayla" };
        let causal_phrase = if self.laws.switches.causal_trace {
            let tr = build_trace(
                self.day,
                CausalKind::PropertySale,
                format!("Meclis mîrî parseli {mode_str} satışa çıkardı"),
                &[
                    ("meclis kasa açığı", 0.55 * acik),
                    ("kamu hizmet giderleri", 0.20 * urgent_service),
                    ("düşük kira kaybı", (0.50 - lost_rent).max(0.0) * 0.50),
                    ("yerel arsa bolluğu", (1.0 - local_scarcity) * 0.20),
                    ("düşük korumacılık direnci", (1.0 - avg_cons).max(0.0) * 0.15),
                ],
            );
            let ph = tr.factors_phrase();
            if let Some(mi) = self.laws.stats.mayor_id.and_then(|id| self.index(id)) {
                self.people[mi].law.push_decision(tr);
            }
            Some(ph)
        } else {
            None
        };
        self.chronicle.record_with_reason(
            self.day,
            self.laws.stats.mayor_id.into_iter().collect(),
            format_args!(
                "Meclis, kasası {} akçeye düştüğü için boş mîrî parseli {mode_str} satışa çıkardı (taban {} akçe).",
                akce(council_cash as u64),
                akce(reserve as u64)
            ),
            causal_phrase,
        );
    }

    // =========================================================================
    // 7. MÎRÎ TAHSİS, ÖZEL PİYASA, TEKLİF VE KİRA/YARICILIK EŞLEŞMESİ
    // =========================================================================

    fn step_miri_allocations(&mut self) {
        // 1. Boş mîrî evleri konutsuz/misafir/kalabalık hanelere puanla tahsis et (faal hakkı almadan!).
        let free_house_plots: Vec<(PlotId, usize)> = self
            .property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && p.owner == OwnerRef::Council
                    && p.kind == PlotKind::Residential
                    && p.building_id.is_some()
                    && !self.property.tenures.contains_key(&p.id)
                    && self.property.active_contract_for_plot(p.id).is_none()
                    && self.property.active_listing_for_plot(p.id).is_none()
                    && !self.property.shacks.contains_key(&p.id)
            })
            .filter_map(|p| {
                let bid = p.building_id?;
                let b = self.map.buildings.get(bid)?;
                (b.w > 0 && b.h > 0 && b.kind == BuildingKind::House && b.construction >= 4)
                    .then_some((p.id, bid))
            })
            .collect();

        for (pid, bid) in free_house_plots {
            if self.building_total_occupants(bid) > 0 {
                continue;
            }
            let rent = (self.estimate_weekly_rent(pid) / 3).clamp(12, 22);
            let best_home = (0..self.homes.len())
                .filter(|&hi| {
                    let h = &self.homes[hi];
                    h.members > 0
                        && h.housing_cooldown_until <= self.day
                        && matches!(
                            h.residence_kind(),
                            ResidenceKind::Outdoors | ResidenceKind::Guest | ResidenceKind::Shack
                        )
                        && self.household_total_cash(hi) >= rent * 3
                })
                .max_by(|&a, &b| {
                    let score = |hi: usize| {
                        let gap = match self.homes[hi].residence_kind() {
                            ResidenceKind::Outdoors => 1.0,
                            ResidenceKind::Guest => 0.72,
                            ResidenceKind::Shack => 0.50,
                            _ => 0.0,
                        };
                        let fit = (self.homes[hi].members as f32 / 6.0).min(1.0);
                        0.45 * gap + 0.25 * fit + 0.20 * 0.6
                    };
                    score(a)
                        .total_cmp(&score(b))
                        .then(self.homes[b].house_id.cmp(&self.homes[a].house_id))
                });
            if let Some(hi) = best_home {
                let hid = self.homes[hi].house_id;
                self.property.tenures.insert(
                    pid,
                    TenureGrant {
                        plot_id: pid,
                        holder_house_id: hid,
                        purpose: TenurePurpose::Occupy,
                        granted_day: self.day,
                    last_active_day: self.day,
                        weekly_fee_cents: rent,
                        tithe_bps: 0,
                        next_due_day: self.day + 15,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
                self.move_household_to_building(
                    hi,
                    Residence::OwnRight {
                        plot_id: pid,
                        building_id: bid,
                    },
                );
            }
        }

        // 2. Boş mîrî tarlaları tarlasız hanelerle eşleştir (öşür %10).
        let free_field_plots: Vec<PlotId> = self
            .property
            .plots
            .values()
            .filter(|p| {
                !p.archived
                    && p.owner == OwnerRef::Council
                    && p.kind == PlotKind::Field
                    && !self.property.tenures.contains_key(&p.id)
                    && self.property.active_contract_for_plot(p.id).is_none()
                    && self.property.active_listing_for_plot(p.id).is_none()
            })
            .map(|p| p.id)
            .collect();

        for pid in free_field_plots {
            let best_home = (0..self.homes.len())
                .filter(|&hi| {
                    self.homes[hi].members > 0
                        && self
                            .household_cultivated_field_plots(self.homes[hi].house_id)
                            .is_empty()
                })
                .max_by(|&a, &b| {
                    let score = |hi: usize| {
                        let food_need = (1.0
                            - self.homes[hi].stock.food()
                                / (self.homes[hi].members.max(1) as f32 * 4.0))
                            .clamp(0.0, 1.0);
                        let farm_skill = self
                            .people
                            .iter()
                            .filter(|p| p.home == hi && p.age() >= 14.0)
                            .map(|p| p.skills[Job::Farm as usize])
                            .fold(0.0f32, f32::max);
                        0.45 * food_need + 0.35 * farm_skill + 0.20 * (self.homes[hi].members as f32 / 6.0).min(1.0)
                    };
                    score(a)
                        .total_cmp(&score(b))
                        .then(self.homes[b].house_id.cmp(&self.homes[a].house_id))
                });
            if let Some(hi) = best_home {
                let hid = self.homes[hi].house_id;
                self.property.tenures.insert(
                    pid,
                    TenureGrant {
                        plot_id: pid,
                        holder_house_id: hid,
                        purpose: TenurePurpose::Cultivate,
                        granted_day: self.day,
                    last_active_day: self.day,
                        weekly_fee_cents: 0,
                        tithe_bps: 1000,
                        next_due_day: self.day + 60,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
            }
        }
    }

    pub(in crate::sim) fn step_private_property_market(&mut self) {
        // 1. Özel malikler: fazla boş evlerini kiraya, fazla tarlalarını kiraya/yarıcılığa veya nakit darlığında satışa çıkarır.
        let private_pids: Vec<PlotId> = self
            .property
            .plots
            .values()
            .filter(|p| !p.archived && p.is_private() && !p.common_access)
            .map(|p| p.id)
            .collect();

        for pid in private_pids {
            if self.property.active_listing_for_plot(pid).is_some()
                || self.property.active_contract_for_plot(pid).is_some()
            {
                continue;
            }
            let Some(plot) = self.property.plots.get(&pid).cloned() else {
                continue;
            };
            // Karma tapuda temsilci, kalan ortaklar adına işlem veya zorunlu devir yapamaz.
            if plot.shares.iter().any(|(o, _)| matches!(o, OwnerRef::Absentee(_)))
                && !may_list_whole(&plot, plot.owner)
            {
                continue;
            }
            let owner_hi = match plot.owner {
                OwnerRef::Household(hid) => self.house_index_by_id(hid),
                OwnerRef::Person(oid) => self.index(oid).map(|i| self.people[i].home),
                _ => None,
            };
            let resident_co = if owner_hi.is_none() && plot.is_co_owned() {
                plot.shares.iter().find_map(|&(o, _)| {
                    let hi = match o {
                        OwnerRef::Household(hid) => self.house_index_by_id(hid),
                        OwnerRef::Person(oid) => self.index(oid).map(|i| self.people[i].home),
                        _ => None,
                    }?;
                    Some((hi, o))
                })
            } else {
                None
            };
            if owner_hi.is_none() && resident_co.is_none() {
                // Pasif/göçmüş malik (veya tüm hissedarları göçmüş paylı tapu): satılığa çıkar.
                if plot.transfer_lock_until <= self.day && may_list_whole(&plot, plot.owner) {
                    self.open_private_sale_listing(pid, plot.owner, "malik kasabadan ayrıldığı için");
                }
                continue;
            }

            // Paylı mülkiyette gönüllü pay satın alımı (karma tapuda yerleşik ortak gurbetçi payını devralabilir).
            if plot.is_co_owned() && plot.transfer_lock_until <= self.day {
                if let Some((buyer_hi, buyer_owner)) =
                    owner_hi.map(|hi| (hi, plot.owner)).or(resident_co)
                {
                    let (val, _) = self.valuate_plot(pid);
                    let target_minor = plot
                        .shares
                        .iter()
                        .copied()
                        .find(|&(o, _)| o != buyer_owner && matches!(o, OwnerRef::Absentee(_)))
                        .or_else(|| plot.shares.iter().copied().find(|&(o, _)| o != buyer_owner));
                    if let Some((minor_owner, minor_bps)) = target_minor {
                        let buyout_price = ((val * u64::from(minor_bps)) / 10_000).max(80);
                        if self.household_usable_budget(buyer_hi) >= buyout_price + 300
                            && self.household_total_cash(buyer_hi) >= buyout_price
                        {
                            let paid = self.debit_household(buyer_hi, buyout_price);
                            self.credit_owner(minor_owner, paid, false);
                            let mut updated_shares: Vec<(OwnerRef, u16)> = plot
                                .shares
                                .iter()
                                .copied()
                                .filter(|&(o, _)| o != minor_owner)
                                .collect();
                            if let Some(primary) =
                                updated_shares.iter_mut().find(|(o, _)| *o == buyer_owner)
                            {
                                primary.1 = primary.1.saturating_add(minor_bps);
                            } else {
                                updated_shares.push((buyer_owner, minor_bps));
                            }
                            if let Some(p) = self.property.plots.get_mut(&pid) {
                                if updated_shares.len() <= 1 {
                                    p.set_sole_owner(buyer_owner, self.day);
                                } else {
                                    p.set_co_owners(updated_shares, self.day);
                                }
                            }
                            self.property.stats.share_buyouts += 1;
                            continue;
                        }
                    }
                }
            }

            let Some(ohi) = owner_hi else {
                continue;
            };
            let ohid = self.homes[ohi].house_id;

            // (a) Özel ev: malik bu evde oturmuyorsa -> kiralık ilanı ver!
            if plot.kind == PlotKind::Residential && plot.building_id.is_some() {
                let occupied_by_owner = self.homes[ohi]
                    .residence
                    .and_then(|r| r.plot_id())
                    == Some(pid);
                if !occupied_by_owner {
                    let rent = self.estimate_weekly_rent(pid);
                    let lid = self.property.next_listing_id;
                    self.property.next_listing_id += 1;
                    self.property.listings.insert(
                        lid,
                        MarketListing {
                            id: lid,
                            plot_id: pid,
                            seller: plot.owner,
                            kind: ListingKind::ForRentHousing,
                            listed_day: self.day,
                            close_day: self.day + 28,
                            reserve_price_cents: rent,
                            valuation_cents: self.valuate_plot(pid).0,
                            bids: Vec::new(),
                            suspended_by_clerk: false,
                            suspension_reason: None,
                            mayor_proposed_bid_idx: None,
                            disclosed_conflict: false,
                            concealed_conflict: false,
                            reason: "boş özel konut kiraya çıkarıldı".to_owned(),
                        },
                    );
                    continue;
                }
            }

            // (b) Özel tarla: malikin birden fazla tarlası, işgücü yoksa veya çiftçilik dışı zanaat/memur hanesiyse -> kiralık/yarıcılık ilanı!
            if plot.kind == PlotKind::Field {
                let (own_fields, _) = self.household_private_fields(ohid);
                let adult_workers = self
                    .people
                    .iter()
                    .filter(|p| p.home == ohi && p.age() >= 14.0 && !self.isolated(p))
                    .count();
                let best_farm_skill = self
                    .people
                    .iter()
                    .filter(|p| p.home == ohi && p.age() >= 14.0 && !self.isolated(p))
                    .map(|p| p.skills[Job::Farm as usize])
                    .fold(0.0f32, f32::max);
                if own_fields > 1 || adult_workers == 0 || best_farm_skill < 0.35 {
                    let rent = self.estimate_seasonal_field_rent(pid);
                    let lid = self.property.next_listing_id;
                    self.property.next_listing_id += 1;
                    self.property.listings.insert(
                        lid,
                        MarketListing {
                            id: lid,
                            plot_id: pid,
                            seller: plot.owner,
                            kind: ListingKind::ForLeaseField,
                            listed_day: self.day,
                            close_day: self.day + 28,
                            reserve_price_cents: rent,
                            valuation_cents: self.valuate_plot(pid).0,
                            bids: Vec::new(),
                            suspended_by_clerk: false,
                            suspension_reason: None,
                            mayor_proposed_bid_idx: None,
                            disclosed_conflict: false,
                            concealed_conflict: false,
                            reason: "fazla veya işletilmeyen özel tarla kira/yarıcılığa açıldı".to_owned(),
                        },
                    );
                    continue;
                }
            }

            // (c) Nakit/likidite baskısı altında özel satış ilanı (kilit yoksa, paydaş onayıyla, al-sat döngüsüz).
            let liquidity_distress = self.household_total_cash(ohi)
                < self.homes[ohi].members as u64 * 120
                && self.homes[ohi].stock.food() < self.homes[ohi].members as f32 * 1.6;
            let surplus_vacant_lot =
                matches!(plot.kind, PlotKind::Residential | PlotKind::Waste) && plot.building_id.is_none();
            let owner_vacant_lots = if surplus_vacant_lot {
                self.property
                    .plots
                    .values()
                    .filter(|p| {
                        !p.archived
                            && self.owner_belongs_to_house(p.owner, ohid)
                            && matches!(p.kind, PlotKind::Residential | PlotKind::Waste)
                            && p.building_id.is_none()
                    })
                    .count()
            } else {
                0
            };
            let held_days = self.day.saturating_sub(plot.last_transfer_day);
            if plot.transfer_lock_until <= self.day
                && !plot.is_co_owned()
                && ((liquidity_distress && held_days >= 45)
                    || (surplus_vacant_lot
                        && owner_vacant_lots >= 2
                        && held_days >= 180
                        && self.household_total_cash(ohi) < 2_500))
            {
                let why = if liquidity_distress {
                    "hane geçim ve nakit baskısı"
                } else {
                    "fazla boş arsa satışı"
                };
                self.open_private_sale_listing(pid, plot.owner, why);
            }
        }

        // 2. Açık satış ilanlarına alıcı teklifleri (bütçe + kullanım/getiri faydası, fonlanmış emanet!).
        let sale_lids: Vec<u32> = self
            .property
            .listings
            .iter()
            .filter(|(_, l)| {
                matches!(
                    l.kind,
                    ListingKind::CouncilAuction
                        | ListingKind::CouncilNegotiated
                        | ListingKind::PrivateSale
                        | ListingKind::Foreclosure { .. }
                )
            })
            .map(|(&id, _)| id)
            .collect();

        for lid in sale_lids {
            let Some(listing) = self.property.listings.get(&lid).cloned() else {
                continue;
            };
            let Some(plot) = self.property.plots.get(&listing.plot_id).cloned() else {
                continue;
            };
            let legal_floor = match listing.kind {
                ListingKind::CouncilNegotiated => (listing.valuation_cents * 70) / 100,
                _ => listing.reserve_price_cents,
            };

            let mut candidate_bidders: Vec<(usize, u32, u64, f32)> = Vec::new();
            for hi in 0..self.homes.len() {
                let h = &self.homes[hi];
                if h.members == 0 {
                    continue;
                }
                if self.owner_belongs_to_house(listing.seller, h.house_id) {
                    continue;
                }
                if listing.bids.iter().any(|b| b.bidder_house_id == h.house_id) {
                    continue;
                }
                let Some(ri) = self.house_rep_index(hi) else {
                    continue;
                };
                let p = &self.people[ri];
                let budget = self.household_usable_budget(hi);
                if budget < legal_floor {
                    continue;
                }
                let security_gap = match h.residence_kind() {
                    ResidenceKind::Outdoors => 1.0,
                    ResidenceKind::Guest => 0.80,
                    ResidenceKind::Shack => 0.70,
                    ResidenceKind::Rented => 0.55,
                    ResidenceKind::OwnRight => {
                        if self.property.plots.get(&listing.plot_id).is_some_and(|pl| pl.kind == PlotKind::Field) {
                            0.45
                        } else {
                            0.25
                        }
                    }
                };
                let expected_yield = match plot.kind {
                    PlotKind::Field => 0.60 + 0.25 * (f32::from(plot.quality) / 1000.0),
                    PlotKind::Residential => 0.52 + 0.25 * (f32::from(plot.access_score) / 1000.0),
                    _ => 0.36,
                };
                let cost_ratio = (legal_floor as f32 / budget.max(1) as f32).clamp(0.0, 1.5);
                let uncertainty = if plot.flood_risk > 200 { 0.35 } else { 0.12 };
                // Azalan marjinal fayda ve idare yükü: 2'den fazla parseli olan hanede ek mülk maliyeti artar.
                let owned_plots = self
                    .property
                    .plots
                    .values()
                    .filter(|pl| !pl.archived && self.owner_belongs_to_house(pl.owner, h.house_id))
                    .count();
                let mgmt_drag = (owned_plots.saturating_sub(2) as f32 * 0.14).min(0.65);
                // HEXACO H × Ambition ve Conscientiousness (Ashton & Lee 2007):
                // Çalışkan+sabırlı uzun vadeli mülk biriktirir; haciz satışında yüksek dürüstlük+cömertlik
                // komşunun darlığından yararlanmakta çekinirken, düşük H × yüksek hırs fırsatçı teklif verir.
                let stewardship = 0.08 * p.personality.diligence * p.personality.patience;
                let foreclosure_ethics = if matches!(listing.kind, ListingKind::Foreclosure { .. }) {
                    let predatory = 0.16 * (1.0 - p.personality.honesty) * p.personality.ambition;
                    let reluctance = if security_gap < 0.70 {
                        0.20 * p.personality.honesty * p.personality.generosity
                    } else {
                        0.0
                    };
                    predatory - reluctance
                } else {
                    0.0
                };
                let util = expected_yield
                    + 0.25 * security_gap
                    + 0.15 * p.personality.patience
                    + 0.12 * p.personality.ambition
                    + stewardship
                    + foreclosure_ethics
                    - 0.42 * cost_ratio
                    - 0.20 * (1.0 - p.personality.risk) * uncertainty
                    - mgmt_drag;
                if util > 0.08 {
                    // Gerçekçi teklif: değerleme ve ödeme gücü arasında (pazarlıkta tabana yakın veya rekabetçi).
                    let max_willing = ((listing.valuation_cents as f32 * (0.88 + 0.26 * util.min(1.0)))
                        .round() as u64)
                        .min(budget);
                    let offer = if listing.kind == ListingKind::CouncilNegotiated {
                        let base_offer = legal_floor.max((listing.valuation_cents * 78) / 100);
                        let bid_bump = ((util * 0.22) * listing.valuation_cents as f32) as u64;
                        (base_offer + bid_bump).min(max_willing).max(legal_floor)
                    } else {
                        max_willing.max(legal_floor)
                    };
                    if offer >= legal_floor && offer <= budget {
                        candidate_bidders.push((hi, p.id, offer, util));
                    }
                }
            }
            candidate_bidders.sort_by(|a, b| b.3.total_cmp(&a.3).then(a.1.cmp(&b.1)));
            // En istekli 3 alıcı fonlanmış teklif (emanet) bırakır.
            for (hi, pid, offer, _) in candidate_bidders.into_iter().take(3) {
                if self.household_usable_budget(hi) < offer
                    || self.household_total_cash(hi) < offer
                {
                    continue;
                }
                let esc = self.debit_household(hi, offer);
                if esc < offer {
                    self.homes[hi].coins += esc;
                    continue;
                }
                let hid = self.homes[hi].house_id;
                if let Some(l) = self.property.listings.get_mut(&lid) {
                    l.bids.push(Bid {
                        bidder_house_id: hid,
                        bidder_person_id: pid,
                        amount_cents: offer,
                        escrow_cents: esc,
                        submitted_day: self.day,
                    });
                }
            }
        }

        // 3. Kiralık konut eşleşmesi (`ForRentHousing`).
        let rent_house_lids: Vec<u32> = self
            .property
            .listings
            .iter()
            .filter(|(_, l)| l.kind == ListingKind::ForRentHousing)
            .map(|(&id, _)| id)
            .collect();
        for lid in rent_house_lids {
            let Some(listing) = self.property.listings.get(&lid).cloned() else {
                continue;
            };
            let Some(bid) = self
                .property
                .plots
                .get(&listing.plot_id)
                .and_then(|p| p.building_id)
            else {
                continue;
            };
            let rent = listing.reserve_price_cents;
            let best_tenant = (0..self.homes.len())
                .filter(|&hi| {
                    let h = &self.homes[hi];
                    h.members > 0
                        && !self.owner_belongs_to_house(listing.seller, h.house_id)
                        && matches!(
                            h.residence_kind(),
                            ResidenceKind::Outdoors | ResidenceKind::Guest | ResidenceKind::Shack
                        )
                        && self.household_total_cash(hi) >= rent * 2
                })
                .max_by(|&a, &b| {
                    let score = |hi: usize| {
                        let gap = match self.homes[hi].residence_kind() {
                            ResidenceKind::Outdoors => 1.0,
                            ResidenceKind::Guest => 0.72,
                            ResidenceKind::Shack => 0.55,
                            _ => 0.0,
                        };
                        let rent_burden = (rent as f32 * 8.0)
                            / (self.homes[hi].income_60d(self.day).max(600) as f32);
                        0.45 * gap + 0.25 * 0.6 - 0.35 * rent_burden.min(1.5)
                    };
                    score(a)
                        .total_cmp(&score(b))
                        .then(self.homes[b].house_id.cmp(&self.homes[a].house_id))
                });
            if let Some(thi) = best_tenant {
                let thid = self.homes[thi].house_id;
                let cid = self.property.next_contract_id;
                self.property.next_contract_id += 1;
                self.property.contracts.insert(
                    cid,
                    LeaseContract {
                        id: cid,
                        plot_id: listing.plot_id,
                        landlord: listing.seller,
                        tenant_house_id: thid,
                        kind: ContractKind::HousingLease {
                            weekly_rent_cents: rent,
                        },
                        start_day: self.day,
                        end_day: self.day + 60,
                        next_due_day: self.day + 15,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
                self.property.listings.remove(&lid);
                self.move_household_to_building(
                    thi,
                    Residence::Rented {
                        plot_id: listing.plot_id,
                        building_id: bid,
                        contract_id: cid,
                    },
                );
            }
        }

        // 4. Tarla kiralama / yarıcılık eşleşmesi (`ForLeaseField`).
        let lease_field_lids: Vec<u32> = self
            .property
            .listings
            .iter()
            .filter(|(_, l)| l.kind == ListingKind::ForLeaseField)
            .map(|(&id, _)| id)
            .collect();
        for lid in lease_field_lids {
            let Some(listing) = self.property.listings.get(&lid).cloned() else {
                continue;
            };
            let seasonal_rent = listing.reserve_price_cents;
            let best_farmer = (0..self.homes.len())
                .filter(|&hi| {
                    let h = &self.homes[hi];
                    if h.members == 0 || self.owner_belongs_to_house(listing.seller, h.house_id) {
                        return false;
                    }
                    let cult = self.household_cultivated_field_plots(h.house_id).len();
                    if cult == 0 {
                        return true;
                    }
                    // İki veya daha fazla yetişkin işgücü olan çiftçi hanesi ek tarla kiralayabilir/yarıcı olabilir.
                    let workers = self
                        .people
                        .iter()
                        .filter(|p| p.home == hi && p.age() >= 14.0 && !self.isolated(p))
                        .count();
                    cult < 2 && workers >= 2
                })
                .max_by(|&a, &b| {
                    let score = |hi: usize| {
                        let landless_bonus = if self
                            .household_cultivated_field_plots(self.homes[hi].house_id)
                            .is_empty()
                        {
                            0.35
                        } else {
                            0.0
                        };
                        let skill = self
                            .people
                            .iter()
                            .filter(|p| p.home == hi && p.age() >= 14.0)
                            .map(|p| p.skills[Job::Farm as usize])
                            .fold(0.0f32, f32::max);
                        let workers = self
                            .people
                            .iter()
                            .filter(|p| p.home == hi && p.age() >= 14.0)
                            .count() as f32;
                        landless_bonus + 0.45 * skill + 0.25 * (workers / 4.0).min(1.0)
                    };
                    score(a)
                        .total_cmp(&score(b))
                        .then(self.homes[b].house_id.cmp(&self.homes[a].house_id))
                });
            if let Some(thi) = best_farmer {
                let thid = self.homes[thi].house_id;
                let was_landless = self.household_cultivated_field_plots(thid).is_empty();
                let farm_skill = self
                    .people
                    .iter()
                    .filter(|p| p.home == thi && p.age() >= 14.0)
                    .map(|p| p.skills[Job::Farm as usize])
                    .fold(0.0f32, f32::max);
                let workers = self
                    .people
                    .iter()
                    .filter(|p| p.home == thi && p.age() >= 14.0)
                    .count() as f32;
                let food_gap = (1.0
                    - self.homes[thi].stock.food() / (self.homes[thi].members.max(1) as f32 * 3.0))
                    .clamp(0.0, 1.0);
                let risk = self
                    .house_rep_index(thi)
                    .map(|ri| self.people[ri].personality.risk)
                    .unwrap_or(0.5);
                let budget = self.household_usable_budget(thi);
                // Nakdi dar veya riskten kaçınan kiracı -> Yarıcılık (%40-%50 pay); nakdi güçlü ve risk alan -> Sabit kira!
                let is_sharecrop = budget < seasonal_rent * 2 || risk < 0.52;
                let kind = if is_sharecrop {
                    let share_bps = if budget < seasonal_rent { 4500 } else { 4000 };
                    ContractKind::Sharecrop {
                        landlord_share_bps: share_bps,
                        landlord_provides_seed: budget < seasonal_rent,
                    }
                } else {
                    ContractKind::FixedFieldLease {
                        seasonal_rent_cents: seasonal_rent,
                    }
                };
                let cid = self.property.next_contract_id;
                self.property.next_contract_id += 1;
                self.property.contracts.insert(
                    cid,
                    LeaseContract {
                        id: cid,
                        plot_id: listing.plot_id,
                        landlord: listing.seller,
                        tenant_house_id: thid,
                        kind,
                        start_day: self.day,
                        end_day: self.day + 60,
                        next_due_day: self.day + 15,
                        arrears_cents: 0,
                        unpaid_periods: 0,
                        notice_day: None,
                        disputed: false,
                    },
                );
                self.property.listings.remove(&lid);
                if let Some(ri) = self.house_rep_index(thi) {
                    let rname = self.people[ri].name.clone();
                    let rid = self.people[ri].id;
                    let c_str = match kind {
                        ContractKind::Sharecrop {
                            landlord_share_bps, ..
                        } => format!("yarıcılık (malik payı %{})", landlord_share_bps / 100),
                        ContractKind::FixedFieldLease {
                            seasonal_rent_cents,
                        } => format!(
                            "sabit tarla kirası (mevsimlik {} akçe)",
                            akce(seasonal_rent_cents as u64)
                        ),
                        _ => "tarla sözleşmesi".to_owned(),
                    };
                    if self.laws.switches.causal_trace {
                        let land_need = if was_landless {
                            0.35 + 0.20 * food_gap
                        } else {
                            0.18 * food_gap
                        };
                        let cash_risk_term = if is_sharecrop {
                            let cash_tight = (1.0
                                - (budget as f32 / (seasonal_rent * 2).max(1) as f32).min(1.0))
                                * 0.35;
                            cash_tight + (1.0 - risk) * 0.25
                        } else {
                            let cash_room = (budget as f32 / (seasonal_rent * 4).max(1) as f32)
                                .clamp(0.10, 1.0)
                                * 0.30;
                            cash_room + risk * 0.25
                        };
                        let cash_label = if is_sharecrop {
                            "nakit darlığı ve hasat paylaşımı"
                        } else {
                            "nakit gücü ve sabit kira tercihi"
                        };
                        let tr = build_trace(
                            self.day,
                            CausalKind::PropertyLease,
                            format!("Tarla sözleşmesi yaptı ({c_str})"),
                            &[
                                ("tarlasız geçim ihtiyacı", land_need),
                                ("çiftçilik becerisi", 0.45 * farm_skill),
                                ("hane işgücü kapasitesi", 0.25 * (workers / 4.0).min(1.0)),
                                (cash_label, cash_risk_term),
                            ],
                        );
                        self.people[ri].law.push_decision(tr);
                    }
                    if self.property.contracts.len() <= 6 || self.property.contracts.len() % 5 == 0 {
                        self.chronicle.record_actors(
                            self.day,
                            vec![rid],
                            format_args!("{rname} hanesi {c_str} ile özel tarla işlemek için anlaştı."),
                        );
                    }
                }
            }
        }
    }

    fn open_private_sale_listing(&mut self, plot_id: PlotId, seller: OwnerRef, reason: &str) {
        if self.property.active_listing_for_plot(plot_id).is_some()
            || !self.property.plots.get(&plot_id).is_some_and(|p| may_list_whole(p, seller))
        {
            return;
        }
        let (val, _) = self.valuate_plot(plot_id);
        let lid = self.property.next_listing_id;
        self.property.next_listing_id += 1;
        self.property.listings.insert(
            lid,
            MarketListing {
                id: lid,
                plot_id,
                seller,
                kind: ListingKind::PrivateSale,
                listed_day: self.day,
                close_day: self.day + 7,
                reserve_price_cents: (val * 80 / 100).max(150),
                valuation_cents: val,
                bids: Vec::new(),
                suspended_by_clerk: false,
                suspension_reason: None,
                mayor_proposed_bid_idx: None,
                disclosed_conflict: false,
                concealed_conflict: false,
                reason: reason.to_owned(),
            },
        );
    }

    // =========================================================================
    // 8. İPOTEK KURULUMU (İKİNCİ TEMİNAT DALI)
    // =========================================================================

    fn step_mortgage_origination(&mut self) {
        if !self.laws.switches.property_mortgage || !self.laws.switches.loans {
            return;
        }
        // En fazla 1 yeni ipotek / hafta (ölçülü kredi).
        let clean_private_plots: Vec<PlotId> = self
            .property
            .plots
            .values()
            .filter(|p| {
                p.intact_collateral()
                    && p.is_private()
                    && !p.is_co_owned()
                    && !self.property.shacks.contains_key(&p.id)
                    && self.property.active_lien_for_plot(p.id).is_none()
                    && self.property.active_listing_for_plot(p.id).is_none()
            })
            .map(|p| p.id)
            .collect();

        for pid in clean_private_plots {
            let Some(plot) = self.property.plots.get(&pid).cloned() else {
                continue;
            };
            let bhi = match plot.owner {
                OwnerRef::Household(hid) => self.house_index_by_id(hid),
                OwnerRef::Person(oid) => self.index(oid).map(|i| self.people[i].home),
                _ => None,
            };
            let Some(bhi) = bhi else { continue };
            let Some(bi) = self.house_rep_index(bhi) else {
                continue;
            };
            let b_cash = self.household_total_cash(bhi);
            let need_cash = b_cash < self.homes[bhi].members as u64 * 260
                || self.homes[bhi].stock.food() < self.homes[bhi].members as f32 * 2.0;
            if !need_cash {
                continue;
            }
            let (val, _) = self.valuate_plot(pid);
            let max_principal = (val * 60) / 100; // temkinli değerlemenin en çok %60'ı!
            let principal = (self.homes[bhi].members as u64 * 320).clamp(250, max_principal.max(250));
            if principal > max_principal || principal < 200 {
                continue;
            }

            let borrower_id = self.people[bi].id;
            let borrower_defaults = self.people[bi].law.defaults();
            let income_60 = self.homes[bhi].income_60d(self.day);
            let income_ratio = (income_60 as f32 / (principal as f32 * 1.4)).clamp(0.0, 1.0);
            let repay_hist = (1.0 - 0.30 * f32::from(borrower_defaults)).clamp(0.0, 1.0);

            // İstekli ve nakdi yeterli alacaklı bul.
            let lender = self
                .people
                .iter()
                .enumerate()
                .filter_map(|(li, q)| {
                    if q.home == bhi
                        || q.age() < 18.0
                        || q.coins < principal + 900
                        || self.isolated(q)
                    {
                        return None;
                    }
                    let trust_01 = ((q.attitude(borrower_id) + 1.0) * 0.5).clamp(0.0, 1.0);
                    let tahsil = 0.45 * repay_hist + 0.25 * trust_01 + 0.30 * income_ratio;
                    (tahsil >= 0.48).then_some((li, tahsil, trust_01))
                })
                .max_by(|a, b| a.1.total_cmp(&b.1).then(self.people[b.0].id.cmp(&self.people[a.0].id)));

            let Some((li, _tahsil, trust_01)) = lender else {
                continue;
            };
            let rate_bps = (1100u16.saturating_sub((trust_01 * 450.0) as u16)).clamp(500, 1300);
            let balance = principal + (principal * u64::from(rate_bps)) / 10_000;

            // Borçlu kabulü: acil ihtiyaç - faiz yükü - (1-risk)*kaybetme riski > 0.
            let b_risk = self.people[bi].personality.risk;
            let urgency = (1.0 - b_cash as f32 / (self.homes[bhi].members as f32 * 300.0)).clamp(0.1, 1.0);
            let accept = urgency - (f32::from(rate_bps) / 10_000.0) - (1.0 - b_risk) * 0.35;
            if accept <= 0.0 {
                continue;
            }

            let lender_id = self.people[li].id;
            self.people[li].coins -= principal;
            self.homes[bhi].coins += principal;
            let lien_id = self.property.next_lien_id;
            self.property.next_lien_id += 1;
            self.property.liens.insert(
                lien_id,
                MortgageLien {
                    estate: false,
                    id: lien_id,
                    plot_id: pid,
                    borrower_person_id: borrower_id,
                    borrower_house_id: self.homes[bhi].house_id,
                    lender_person_id: lender_id,
                    principal_cents: principal,
                    balance_cents: balance,
                    rate_bps,
                    valuation_cents: val,
                    start_day: self.day,
                    due_day: self.day + 90,
                    notice_day: None,
                    status: LienStatus::Active,
                },
            );
            self.property.stats.mortgages_issued += 1;
            let reason = if self.laws.switches.causal_trace {
                let ltv_term = (principal as f32 / val.max(1) as f32).clamp(0.05, 0.70) * 0.45;
                let rate_adv = (0.14 - f32::from(rate_bps) / 10_000.0).max(0.0) * 1.8;
                let tr = build_trace(
                    self.day,
                    CausalKind::Mortgage,
                    "Tapusunu ipotek vererek borç aldı",
                    &[
                        ("acil geçim ve nakit ihtiyacı", urgency),
                        ("risk alma eğilimi", b_risk * 0.35),
                        ("tapu teminat oranı", ltv_term),
                        ("alacaklı güveni ve faiz koşulu", trust_01 * 0.25 + rate_adv),
                    ],
                );
                let ph = tr.factors_phrase();
                self.people[bi].law.push_decision(tr);
                Some(ph)
            } else {
                None
            };
            let bname = self.name(borrower_id).to_owned();
            let lname = self.name(lender_id).to_owned();
            self.chronicle.record_with_reason(
                self.day,
                vec![borrower_id, lender_id],
                format_args!(
                    "{bname}, parselini ipotek vererek {lname}{} {} akçe borç aldı.",
                    crate::sim::laws::diaspora::ayrilma_eki(&lname),
                    akce(principal as u64)
                ),
                reason,
            );
            break;
        }
    }

    // =========================================================================
    // 9. EVSİZLİK, AKRABA SIĞINMASI, BARAKA, MECLİS AF/YIKIM VE İYİLEŞTİRME
    // =========================================================================

    pub(crate) fn move_household_to_building(&mut self, home: usize, res: Residence) {
        if home >= self.homes.len() {
            return;
        }
        self.homes[home].residence = Some(res);
        if let Some(bid) = res.building_id() {
            self.homes[home].building_id = bid;
        }
        let door = self.home_door(home);
        for p in &mut self.people {
            if p.home == home && p.going.is_none() {
                p.tile = door;
            }
        }
    }

    /// Konutunu kaybeden haneyi sırayla: (1) kendi başka evi -> (2) akraba yanı misafir ->
    /// (3) güvenli boş mîrî arsada baraka -> (4) açıkta uyku karosuna taşır.
    pub(crate) fn relocate_displaced_household(
        &mut self,
        home: usize,
        lost_plot: PlotId,
        cause: &str,
    ) {
        if home >= self.homes.len() || self.homes[home].members == 0 {
            return;
        }
        let hid = self.homes[home].house_id;

        // 1. Kendi başka boş özel evi varsa oraya geç.
        let other_own = self
            .property
            .plots
            .values()
            .find(|p| {
                !p.archived
                    && p.id != lost_plot
                    && p.kind == PlotKind::Residential
                    && p.building_id.is_some()
                    && self.owner_belongs_to_house(p.owner, hid)
                    && self.property.active_contract_for_plot(p.id).is_none()
            })
            .and_then(|p| Some((p.id, p.building_id?)));
        if let Some((pid, bid)) = other_own {
            self.move_household_to_building(
                home,
                Residence::OwnRight {
                    plot_id: pid,
                    building_id: bid,
                },
            );
            return;
        }

        // 2. Akraba yanında misafirlik (boş yatak kapasitesi + onay puanı).
        if let Some((host_hi, host_bid, _score, kin_w, trust_w, gen_w, spare_w)) =
            self.find_kin_shelter_host(home)
        {
            self.move_household_to_building(
                home,
                Residence::Guest {
                    host_home: host_hi,
                    building_id: host_bid,
                },
            );
            if let Some(ri) = self.house_rep_index(home) {
                let rid = self.people[ri].id;
                let rname = self.people[ri].name.clone();
                let host_name = self.household_name(host_hi);
                let reason = if self.laws.switches.causal_trace {
                    let tr = build_trace(
                        self.day,
                        CausalKind::Housing,
                        format!("{host_name} yanına sığındı"),
                        &[
                            ("akrabalık bağı", kin_w),
                            ("ev sahibinin güveni", trust_w),
                            ("ev sahibinin cömertliği", gen_w),
                            ("evde boş yatak kapasitesi", spare_w),
                        ],
                    );
                    let ph = tr.factors_phrase();
                    self.people[ri].law.push_decision(tr);
                    Some(ph)
                } else {
                    None
                };
                self.chronicle.record_with_reason(
                    self.day,
                    vec![rid],
                    format_args!("{rname} hanesi ({cause}) {host_name} yanına misafir olarak sığındı."),
                    reason,
                );
            }
            return;
        }

        // 3. Boş güvenli mîrî çorak/konut arsasına baraka kur (malzeme varsa!).
        if self.laws.switches.property_shacks && self.try_build_shack(home, cause) {
            return;
        }

        // 4. Hiçbiri mümkün değilse -> açıkta güvenli uyku karosu (sahte bina yok!).
        let near = self.home_door(home);
        let sleep_tile = self.find_safe_outdoor_tile(near);
        self.homes[home].residence = Some(Residence::Outdoors { sleep_tile });
        for p in &mut self.people {
            if p.home == home && p.going.is_none() {
                p.tile = sleep_tile;
                p.indoors = false;
            }
        }
        if let Some(ri) = self.house_rep_index(home) {
            let rid = self.people[ri].id;
            let rname = self.people[ri].name.clone();
            let reason = if self.laws.switches.causal_trace {
                let (tr, ph) = build_rule_trace(
                    self.day,
                    CausalKind::Housing,
                    "Evsiz kalıp açıkta kaldı",
                    "konut kaybı sonrası boş ev, akraba sığınağı ve baraka imkânı yok",
                );
                self.people[ri].law.push_decision(tr);
                Some(ph)
            } else {
                None
            };
            self.chronicle.record_with_reason(
                self.day,
                vec![rid],
                format_args!("{rname} hanesi ({cause}) sığınacak yer bulamayıp açıkta kaldı."),
                reason,
            );
        }
    }

    fn find_kin_shelter_host(
        &self,
        seeker_home: usize,
    ) -> Option<(usize, usize, f32, f32, f32, f32, f32)> {
        let moving = self.homes[seeker_home].members;
        let seeker_rep = self.house_rep_index(seeker_home)?;
        let sp = &self.people[seeker_rep];
        let mut best: Option<(usize, usize, f32, f32, f32, f32, f32)> = None;

        for hi in 0..self.homes.len() {
            if hi == seeker_home || self.homes[hi].members == 0 {
                continue;
            }
            let Some(res) = self.homes[hi].residence else {
                continue;
            };
            if !matches!(res, Residence::OwnRight { .. } | Residence::Rented { .. }) {
                continue;
            }
            let Some(bid) = res.building_id() else {
                continue;
            };
            let cap = self.homes[hi].capacity;
            let occ = self.building_total_occupants(bid);
            if occ + moving > cap {
                continue;
            }
            let Some(hri) = self.house_rep_index(hi) else {
                continue;
            };
            let hp = &self.people[hri];
            let kin_deg = if self.close_kin(sp, hp) {
                1.0
            } else if sp.surname == hp.surname {
                0.65
            } else {
                0.0
            };
            if kin_deg <= 0.0 {
                continue;
            }
            let trust_01 = ((hp.attitude(sp.id) + 1.0) * 0.5).clamp(0.0, 1.0);
            let crowding = occ as f32 / cap.max(1) as f32;
            let kin_w = 0.40 * kin_deg;
            let trust_w = 0.30 * trust_01;
            let gen_w = 0.20 * hp.personality.generosity;
            let spare_w = 0.40 * (1.0 - crowding).max(0.0);
            let score = kin_w + trust_w + gen_w + 0.20 * 0.85 - 0.40 * crowding;
            if score > 0.32 && best.is_none_or(|b| score > b.2) {
                best = Some((hi, bid, score, kin_w, trust_w, gen_w, spare_w));
            }
        }
        best
    }

    pub(crate) fn try_build_shack(&mut self, home: usize, cause: &str) -> bool {
        if !self.laws.switches.property_shacks || home >= self.homes.len() || self.homes[home].members == 0
        {
            return false;
        }
        // Gerçek malzeme kontrolü: en az SHACK_WOOD_COST odun (stokta yoksa pazardan/başka haneden al!).
        if self.homes[home].stock[Good::Wood] < SHACK_WOOD_COST {
            let need_w = SHACK_WOOD_COST - self.homes[home].stock[Good::Wood];
            let unit_cents = ((self.economy.price[Good::Wood as usize] * 100.0).round() as u64).max(25);
            let cost = ((need_w * unit_cents as f32).ceil() as u64).max(20);
            if self.household_total_cash(home) < cost + 40 {
                return false;
            }
            // Fazla odunu olan bir haneden satın al (kapalı devre!).
            let seller = (0..self.homes.len()).find(|&s| {
                s != home && self.homes[s].members > 0 && self.homes[s].stock[Good::Wood] > need_w + 2.0
            });
            let Some(sh) = seller else {
                return false;
            };
            let paid = self.debit_household(home, cost);
            if paid < cost {
                self.homes[home].coins += paid;
                return false;
            }
            let got = self.homes[sh].stock.take(Good::Wood, need_w);
            self.homes[sh].coins += paid;
            self.homes[home].stock[Good::Wood] += got;
        }
        if self.homes[home].stock[Good::Wood] < SHACK_WOOD_COST - 0.05 {
            return false;
        }

        // Güvenli, boş, ortak olmayan, başkasına ayrılmamış mîrî çorak veya konut arsası seç!
        let existing_shacks: Vec<Tile> = self
            .property
            .shacks
            .keys()
            .filter_map(|pid| self.property.plots.get(pid).map(|p| p.access_tile))
            .collect();
        let demolition_exp = (self.property.stats.shacks_demolished as f32
            / (self.property.stats.shacks_built.max(1) as f32))
            .clamp(0.0, 1.0);

        let mut best: Option<(PlotId, u16, u16, f32, f32, f32, f32, f32)> = None;
        for (&pid, plot) in &self.property.plots {
            if plot.archived
                || plot.owner != OwnerRef::Council
                || plot.common_access
                || !matches!(plot.kind, PlotKind::Waste | PlotKind::Residential)
                || plot.building_id.is_some()
                || plot.field_id.is_some()
                || plot.flood_risk >= 350
                || plot.tiles.len() < 9
                || self.property.tenures.contains_key(&pid)
                || self.property.active_listing_for_plot(pid).is_some()
                || self.property.shacks.contains_key(&pid)
            {
                continue;
            }
            // 3×3 dikdörtgen sol-üst köşe ve tüm karoların yürünebilirliği.
            let (mut min_x, mut min_y) = (u16::MAX, u16::MAX);
            for &t in &plot.tiles {
                let (x, y) = self.map.xy(t);
                min_x = min_x.min(x);
                min_y = min_y.min(y);
            }
            let mut rect_ok = true;
            'chk: for yy in min_y..min_y + 3 {
                for xx in min_x..min_x + 3 {
                    let t = self.map.tile(xx, yy);
                    if !self.map.walkable(t)
                        || !matches!(self.map.ground[t as usize], Ground::Grass | Ground::Dirt)
                    {
                        rect_ok = false;
                        break 'chk;
                    }
                }
            }
            if !rect_ok {
                continue;
            }
            // Komşuluk / varoş kümelenmesi + erişim + güvenlik - yıkım beklentisi.
            let access_01 = f32::from(plot.access_score) / 1000.0;
            let safety_01 = 1.0 - f32::from(plot.flood_risk) / 600.0;
            let neighbor_pull = existing_shacks
                .iter()
                .map(|&st| self.map.manhattan(plot.access_tile, st))
                .min()
                .map(|d| (1.0 - d as f32 / 30.0).max(0.0))
                .unwrap_or(0.2);
            let outer_pref = if plot.kind == PlotKind::Waste { 0.18 } else { 0.0 };
            let score = 0.35 * neighbor_pull
                + 0.30 * access_01
                + 0.25 * safety_01
                + outer_pref
                - 0.30 * demolition_exp;
            if best.is_none_or(|b| score > b.3 || (score == b.3 && pid < b.0)) {
                best = Some((
                    pid,
                    min_x,
                    min_y,
                    score,
                    0.35 * neighbor_pull,
                    0.30 * access_01,
                    0.25 * safety_01,
                    outer_pref,
                ));
            }
        }
        let Some((pid, x, y, _, w_neighbor, w_access, w_safety, w_outer)) = best else {
            return false;
        };

        let cash_before = self.household_total_cash(home);
        let members_f = self.homes[home].members.max(1) as f32;
        let shelter_need = (members_f / 5.0).clamp(0.20, 1.0)
            * if self.season == 3 { 0.45 } else { 0.28 };
        let cash_shortfall = (1.0 - (cash_before as f32 / (members_f * 240.0)).min(1.0)) * 0.35;

        // Odunu harca ve barakayı haritaya kur!
        self.homes[home].stock.take(Good::Wood, SHACK_WOOD_COST);
        let bid = self.map.place_shack_building(x, y);
        if let Some(plot) = self.property.plots.get_mut(&pid) {
            plot.building_id = Some(bid);
            plot.access_tile = self.map.door(bid);
            plot.structure_quality = 200;
        }
        self.homes[home].floor_area_sqm = 16.0;
        let hid = self.homes[home].house_id;
        self.property.shacks.insert(
            pid,
            ShackRecord {
                plot_id: pid,
                building_id: bid,
                occupant_house_id: hid,
                started_day: self.day,
                status: ShackStatus::Informal,
            },
        );
        self.property.stats.shacks_built += 1;
        self.move_household_to_building(
            home,
            Residence::Shack {
                plot_id: pid,
                building_id: bid,
            },
        );
        let region = self.map.region_label(x, y).to_owned();
        if let Some(ri) = self.house_rep_index(home) {
            let rid = self.people[ri].id;
            let rname = self.people[ri].name.clone();
            let reason = if self.laws.switches.causal_trace {
                let tr = build_trace(
                    self.day,
                    CausalKind::Housing,
                    "Boş mîrî arsaya baraka kurdu",
                    &[
                        ("barınma açığı ve hane yükü", shelter_need),
                        ("formel konut için nakit darlığı", cash_shortfall),
                        ("komşu baraka yakınlığı", w_neighbor),
                        ("güvenli ve erişilebilir boş arsa", w_access + w_safety + w_outer),
                    ],
                );
                let ph = tr.factors_phrase();
                self.people[ri].law.push_decision(tr);
                self.people[ri].signal(self.tick, Bubble::Hammer);
                Some(ph)
            } else {
                None
            };
            self.chronicle.record_with_reason(
                self.day,
                vec![rid],
                format_args!(
                    "{rname} hanesi ({cause}) {region} boş mîrî arsaya derme çatma bir baraka kurdu."
                ),
                reason,
            );
        }
        true
    }

    /// Haftalık meclis baraka incelemesi: Yıkım / Göz Yumma / Af-Tahsis oylaması.
    fn step_council_shack_review(&mut self) {
        if !self.laws.switches.property_shacks
            || !self.laws.switches.politics
            || self.laws.council.is_empty()
        {
            return;
        }
        let spids: Vec<PlotId> = self.property.shacks.keys().copied().collect();
        for pid in spids {
            let Some(shack) = self.property.shacks.get(&pid).cloned() else {
                continue;
            };
            if !matches!(shack.status, ShackStatus::Informal | ShackStatus::Tolerated) {
                continue;
            }
            let age_days = self.day.saturating_sub(shack.started_day);
            if age_days < 7 {
                continue;
            }
            let Some(plot) = self.property.plots.get(&pid).cloned() else {
                continue;
            };
            let hi_opt = self.house_index_by_id(shack.occupant_house_id);
            let members = hi_opt.map_or(0, |hi| self.homes[hi].members);
            if members == 0 {
                // Boş kalmış barakayı sessizce temizle.
                self.map.demolish_building(shack.building_id);
                if let Some(p) = self.property.plots.get_mut(&pid) {
                    p.building_id = None;
                    p.structure_quality = 0;
                }
                self.property.shacks.remove(&pid);
                continue;
            }

            let danger = (f32::from(plot.flood_risk) / 600.0).clamp(0.0, 1.0);
            let dispute = if plot.kind == PlotKind::Residential && plot.dist_to_market < 28 {
                0.68
            } else if plot.kind == PlotKind::Residential {
                0.30
            } else {
                0.10
            };
            let displacement = (members as f32 / 5.0).clamp(0.2, 1.0);
            let demo_cost = if self.laws.stats.treasury_cents < 1_000 { 0.70 } else { 0.20 };
            let tenure_01 = (age_days as f32 / 90.0).clamp(0.0, 1.0);
            let voter_pressure = (self.property.shacks.len() as f32 / 6.0).clamp(0.15, 0.85);
            let serviceability = (f32::from(plot.access_score) / 1000.0).clamp(0.1, 1.0);
            let amnesty_eligible = age_days >= 45 && !plot.common_access && plot.owner == OwnerRef::Council && danger < 0.45;

            let (mut v_demo, mut v_amnesty, mut v_tol, mut voters) = (0usize, 0usize, 0usize, 0usize);
            let mut amnesty_gen_sum = 0.0f32;
            for &(cid, plat) in &self.laws.council {
                let Some(ci) = self.index(cid) else { continue };
                voters += 1;
                let p = &self.people[ci];
                let fairness_obj = 0.35 * p.personality.honesty + 0.25 * p.personality.grudges;
                let s_demo = 0.55 * danger
                    + 0.45 * dispute
                    + 0.22 * p.personality.honesty
                    - 0.35 * displacement * p.personality.generosity
                    - 0.20 * demo_cost;
                let s_amnesty = if amnesty_eligible {
                    0.30 * tenure_01
                        + 0.30 * voter_pressure
                        + 0.15 * serviceability
                        + 0.18 * p.personality.generosity
                        - 0.30 * danger
                        - 0.15 * fairness_obj
                } else {
                    -1.0
                };
                let s_tol = 0.15 + 0.10 * plat.conservation;
                if s_demo >= s_amnesty && s_demo >= s_tol {
                    v_demo += 1;
                } else if s_amnesty >= s_demo && s_amnesty >= s_tol {
                    v_amnesty += 1;
                    amnesty_gen_sum += p.personality.generosity;
                } else {
                    v_tol += 1;
                }
            }
            if voters == 0 {
                continue;
            }
            if v_demo * 2 > voters {
                if let Some(s) = self.property.shacks.get_mut(&pid) {
                    s.status = ShackStatus::DemolitionNotice {
                        notice_day: self.day,
                        urgent: danger > 0.70,
                    };
                }
            } else if v_amnesty * 2 > voters && amnesty_eligible {
                let (val, _) = self.valuate_plot(pid);
                let fee_total = ((val * 35) / 100).clamp(180, 900);
                if let Some(s) = self.property.shacks.get_mut(&pid) {
                    s.status = ShackStatus::AmnestyCertificate {
                        granted_day: self.day,
                        fee_total_cents: fee_total,
                        fee_paid_cents: 0,
                        objection_until: self.day + 14,
                    };
                }
                self.property.stats.amnesties_certified += 1;
                if let Some(hi) = hi_opt {
                    let hname = self.household_name(hi);
                    let rep_id = self.house_rep_index(hi).map(|ri| self.people[ri].id);
                    let avg_gen = amnesty_gen_sum / v_amnesty.max(1) as f32;
                    let reason = if self.laws.switches.causal_trace {
                        let tr = build_trace(
                            self.day,
                            CausalKind::Housing,
                            "Meclis baraka için af tahsis belgesi verdi",
                            &[
                                ("yerleşiklik süresi", 0.30 * tenure_01),
                                ("seçmen ve mahalle baskısı", 0.30 * voter_pressure),
                                ("hizmetlenebilir güvenli arsa", 0.15 * serviceability + 0.30 * (1.0 - danger)),
                                ("meclis sosyal duyarlılığı", 0.18 * avg_gen),
                            ],
                        );
                        let ph = tr.factors_phrase();
                        if let Some(mi) = self.laws.stats.mayor_id.and_then(|id| self.index(id)) {
                            self.people[mi].law.push_decision(tr);
                        }
                        Some(ph)
                    } else {
                        None
                    };
                    self.chronicle.record_with_reason(
                        self.day,
                        rep_id.into_iter().collect(),
                        format_args!(
                            "Meclis, {hname} barakası için koşullu af tahsis belgesi verdi (bedel {} akçe, 14 gün itiraz süresi).",
                            akce(fee_total as u64)
                        ),
                        reason,
                    );
                }
            } else if matches!(shack.status, ShackStatus::Informal) {
                let _ = v_tol;
                if let Some(s) = self.property.shacks.get_mut(&pid) {
                    s.status = ShackStatus::Tolerated;
                }
                self.property.stats.shacks_tolerated += 1;
            }
        }
    }

    /// Evsizlerin yeniden barınma arayışı ve barakaların zamanla gerçek eve dönüşmesi (iyileştirme).
    fn step_housing_and_shack_upgrades(&mut self) {
        // 1. Açıkta kalan haneler önce akraba, sonra baraka dener.
        for hi in 0..self.homes.len() {
            if self.homes[hi].members == 0 {
                continue;
            }
            if self.homes[hi].is_outdoors() {
                if let Some((host_hi, host_bid, _, _, _, _, _)) = self.find_kin_shelter_host(hi) {
                    self.move_household_to_building(
                        hi,
                        Residence::Guest {
                            host_home: host_hi,
                            building_id: host_bid,
                        },
                    );
                } else if self.laws.switches.property_shacks {
                    let _ = self.try_build_shack(hi, "evsizlik sonrası barınma");
                }
            }
        }

        // 2. Baraka fiziksel iyileştirmesi (hukuki statüden bağımsız ama güvence yatırımı teşvik eder!).
        let spids: Vec<PlotId> = self.property.shacks.keys().copied().collect();
        for pid in spids {
            let Some(shack) = self.property.shacks.get(&pid).cloned() else {
                continue;
            };
            let Some(hi) = self.house_index_by_id(shack.occupant_house_id) else {
                continue;
            };
            let b_kind = self.map.buildings.get(shack.building_id).map(|b| b.kind);
            if b_kind != Some(BuildingKind::Shack) {
                continue;
            }
            let security_boost = match shack.status {
                ShackStatus::Legalized => 1.0,
                ShackStatus::AmnestyCertificate { .. } => 0.75,
                ShackStatus::Tolerated if self.day.saturating_sub(shack.started_day) >= 35 => 0.45,
                _ => 0.15,
            };
            if security_boost < 0.40 {
                continue;
            }
            // Yeterli odun/taş/nakit varsa aşamalı iyileştirme yap (para korunumlu!).
            let wood_before = self.homes[hi].stock[Good::Wood];
            let stone_before = self.homes[hi].stock[Good::Stone];
            let cash_before = self.household_usable_budget(hi);
            let has_wood = wood_before >= SHACK_UPGRADE_WOOD * 0.5 + 1.5;
            let has_stone = stone_before >= SHACK_UPGRADE_STONE * 0.5;
            let has_cash = cash_before >= SHACK_UPGRADE_COINS / 2;
            if has_wood && (has_stone || has_cash) {
                self.homes[hi].stock.take(Good::Wood, 3.0);
                if has_stone {
                    self.homes[hi].stock.take(Good::Stone, 1.5);
                } else {
                    let cost = (SHACK_UPGRADE_COINS / 3).min(self.household_usable_budget(hi));
                    let paid = self.debit_household(hi, cost);
                    if let Some(worker) = self
                        .people
                        .iter()
                        .position(|p| p.home != hi && p.age() >= 18.0 && !self.isolated(p))
                    {
                        self.people[worker].coins += paid;
                    } else {
                        self.laws.stats.treasury_cents += paid;
                    }
                }
                let new_q = if let Some(plot) = self.property.plots.get_mut(&pid) {
                    plot.structure_quality = (plot.structure_quality + 180).min(850);
                    plot.structure_quality
                } else {
                    0
                };
                self.homes[hi].floor_area_sqm = (self.homes[hi].floor_area_sqm + 7.5).min(48.0);
                if new_q >= 700 {
                    // Yapı standardı sağlandı -> `BuildingKind::House` (aynı parsel, aynı hane!).
                    self.map.upgrade_shack_to_house(shack.building_id);
                    self.property.stats.shacks_upgraded_to_house += 1;
                    let hname = self.household_name(hi);
                    let rep_id = self.house_rep_index(hi).map(|ri| self.people[ri].id);
                    let reason = if self.laws.switches.causal_trace {
                        let mat_ready = (wood_before / (SHACK_UPGRADE_WOOD * 1.5)).clamp(0.10, 1.0)
                            * 0.25
                            + (if has_stone {
                                (stone_before / (SHACK_UPGRADE_STONE * 1.5)).clamp(0.10, 1.0)
                            } else {
                                (cash_before as f32 / SHACK_UPGRADE_COINS.max(1) as f32)
                                    .clamp(0.10, 1.0)
                            }) * 0.22;
                        let family_need = (self.homes[hi].members.max(1) as f32 / 5.0)
                            .clamp(0.15, 1.0)
                            * 0.30
                            + if self.season == 3 { 0.16 } else { 0.0 };
                        let age_tenure = (self.day.saturating_sub(shack.started_day) as f32 / 120.0)
                            .clamp(0.05, 1.0)
                            * 0.22;
                        let tr = build_trace(
                            self.day,
                            CausalKind::Housing,
                            "Barakasını tam eve dönüştürdü",
                            &[
                                ("hak ve af güvencesi", security_boost * 0.45),
                                ("malzeme ve nakit birikimi", mat_ready),
                                ("hane barınma ihtiyacı", family_need),
                                ("yerleşiklik ve biriken onarım", age_tenure),
                            ],
                        );
                        let ph = tr.factors_phrase();
                        if let Some(ri) = rep_id.and_then(|id| self.index(id)) {
                            self.people[ri].law.push_decision(tr);
                            self.people[ri].signal(self.tick, Bubble::Hammer);
                        }
                        Some(ph)
                    } else {
                        None
                    };
                    self.chronicle.record_with_reason(
                        self.day,
                        rep_id.into_iter().collect(),
                        format_args!("{hname} barakasını zamanla onarıp tam bir eve dönüştürdü."),
                        reason,
                    );
                }
            }
        }
    }

    fn distribute_council_grain_barn(&mut self) {
        if self.property.council_grain_barn < 2.0 {
            return;
        }
        // Öşür tahılı ekonomiden kaybolmaz: ambar yardımı veya kıtlıkta bedelsiz dağıtım,
        // olağan zamanda değirmenci/hane talebine piyasa fiyatıyla kapalı devre satış!
        let relief_on = self.laws.relief;
        let grain_price = (self.economy.price[Good::Grain as usize] * 92.0)
            .round()
            .max(20.0) as u64;
        for hi in 0..self.homes.len() {
            if self.property.council_grain_barn < 1.0 {
                break;
            }
            if self.homes[hi].members == 0 {
                continue;
            }
            let members = self.homes[hi].members as f32;
            let food = self.homes[hi].stock.food();
            if (relief_on && food < members * 1.45) || food < members * 0.90 {
                let give = self.property.council_grain_barn.min(members * 1.3);
                self.property.council_grain_barn -= give;
                self.homes[hi].stock[Good::Grain] += give;
            } else if self.property.council_grain_barn > 8.0 && self.homes[hi].stock[Good::Grain] < members * 3.5 {
                let want = (members * 2.0).min(self.property.council_grain_barn - 4.0);
                let cost = ((want * grain_price as f32).round() as u64).max(10);
                if self.household_usable_budget(hi) >= cost {
                    let paid = self.debit_household(hi, cost);
                    self.laws.stats.treasury_cents += paid;
                    self.property.council_grain_barn -= want;
                    self.homes[hi].stock[Good::Grain] += want;
                }
            }
        }
    }

    // =========================================================================
    // 10. MİRAS (EŞİT / TEK VARİS / BÖLÜNME / PAYLI TAPU) VE GÖÇ TASFİYESİ
    // =========================================================================

    /// Aynı gün ölümleri kesinleştikten sonra tüm kişi tapuları, kapanan hane tapuları ve ipotek alacaklarını devreder.
    pub(in crate::sim) fn settle_property_inheritance(&mut self, dead_list: &[DeadPersonEstateInfo]) {
        if dead_list.is_empty() {
            return;
        }
        let mut dead_houses_handled = BTreeSet::new();
        for info in dead_list {
            // 1. Ölen alacaklının ipotek alacakları varislere geçer (ölümle silinmez!).
            let living_heirs: Vec<u32> = self.pick_living_heirs(&info.children, info.spouse);
            let primary_heir = self.pick_single_heir(&living_heirs);

            let lender_liens: Vec<u32> = self
                .property
                .liens
                .iter()
                .filter(|(_, l)| l.lender_person_id == info.person_id)
                .map(|(&lid, _)| lid)
                .collect();
            for lid in lender_liens {
                if let Some(new_lender) = primary_heir {
                    if let Some(lien) = self.property.liens.get_mut(&lid) {
                        lien.lender_person_id = new_lender;
                    }
                } else if self.property.liens.remove(&lid).is_some() {
                    // Varissiz alacaklı: borçlunun borcu meclis masasına değil, kalan hak düşer.
                    self.cancel_foreclosure(lid);
                }
            }

            // 2. Kişi tapulu (`OwnerRef::Person(dead_id)`) parselleri miras paylaştır.
            let person_pids: Vec<PlotId> = self
                .property
                .plots
                .values()
                .filter(|p| {
                    !p.archived
                        && (p.owner == OwnerRef::Person(info.person_id)
                            || p.shares.iter().any(|&(o, _)| o == OwnerRef::Person(info.person_id)))
                })
                .map(|p| p.id)
                .collect();
            for pid in person_pids {
                self.transfer_plot_on_inheritance(
                    pid,
                    OwnerRef::Person(info.person_id),
                    &living_heirs,
                    info.inheritance_norm,
                );
            }

            // 3. Kuşak geçişi veya hane kapanışı:
            // (a) Hane tamamen kapandıysa (`members == 0`), tüm hane tapularını miras paylaştır ve mîrî hakları iade et.
            // (b) Eş de hayatta değilken 2+ çocuklu bir ebeveyn öldüyse (kuşak geçişi), hane özel tarlalarında
            //     miras normu (`Equal` bölünme/paylı tapu vs `SingleHeir` bütünlük) işler; oturulan ev bozulmaz.
            let spouse_alive = info.spouse.is_some_and(|sid| self.index(sid).is_some());
            if info.home < self.homes.len()
                && self.homes[info.home].members == 0
                && dead_houses_handled.insert(info.house_id)
            {
                let house_pids: Vec<PlotId> = self
                    .property
                    .plots
                    .values()
                    .filter(|p| {
                        !p.archived
                            && (p.owner == OwnerRef::Household(info.house_id)
                                || p.shares
                                    .iter()
                                    .any(|&(o, _)| o == OwnerRef::Household(info.house_id)))
                    })
                    .map(|p| p.id)
                    .collect();
                for pid in house_pids {
                    self.transfer_plot_on_inheritance(
                        pid,
                        OwnerRef::Household(info.house_id),
                        &living_heirs,
                        info.inheritance_norm,
                    );
                }
                // Mîrî haklar meclise döner.
                self.property
                    .tenures
                    .retain(|_, t| t.holder_house_id != info.house_id);
                self.property
                    .contracts
                    .retain(|_, c| c.tenant_house_id != info.house_id);
            } else if !spouse_alive
                && living_heirs.len() >= 2
                && info.home < self.homes.len()
                && dead_houses_handled.insert(info.house_id)
            {
                let field_pids: Vec<PlotId> = self
                    .property
                    .plots
                    .values()
                    .filter(|p| {
                        !p.archived
                            && p.kind == PlotKind::Field
                            && (p.owner == OwnerRef::Household(info.house_id)
                                || p.shares
                                    .iter()
                                    .any(|&(o, _)| o == OwnerRef::Household(info.house_id)))
                    })
                    .map(|p| p.id)
                    .collect();
                for pid in field_pids {
                    self.transfer_plot_on_inheritance(
                        pid,
                        OwnerRef::Household(info.house_id),
                        &living_heirs,
                        info.inheritance_norm,
                    );
                }
            }
        }
        self.sync_property_views();
    }

    fn pick_living_heirs(&self, children: &[u32], spouse: Option<u32>) -> Vec<u32> {
        let mut heirs: Vec<u32> = children
            .iter()
            .copied()
            .filter(|&cid| self.index(cid).is_some())
            .collect();
        heirs.sort_unstable();
        heirs.dedup();
        if heirs.is_empty() {
            if let Some(sp) = spouse.filter(|&sid| self.index(sid).is_some()) {
                heirs.push(sp);
            }
        }
        heirs
    }

    /// Tek varis seçimi: bakım/emek katkısı en yüksek hak sahibi (eşitlikte küçük ID; cinsiyet koşulu yok!).
    fn pick_single_heir(&self, heirs: &[u32]) -> Option<u32> {
        heirs
            .iter()
            .copied()
            .max_by(|&a, &b| {
                let score = |id: u32| -> i32 {
                    self.index(id).map_or(0, |i| {
                        let p = &self.people[i];
                        let skill = (p.skills[Job::Farm as usize] * 100.0) as i32;
                        let dil = (p.personality.diligence * 100.0) as i32;
                        skill + dil + (p.age_days as i32 / 30)
                    })
                };
                score(a).cmp(&score(b)).then(b.cmp(&a))
            })
    }

    pub(in crate::sim) fn transfer_plot_on_inheritance(
        &mut self,
        plot_id: PlotId,
        old_owner: OwnerRef,
        heirs: &[u32],
        norm: InheritanceNorm,
    ) {
        let Some(plot) = self.property.plots.get(&plot_id).cloned() else {
            return;
        };
        if heirs.is_empty() {
            // Varissiz özel tapu miras masası yoluyla meclise döner (ipotek varsa açık tasfiye).
            if let Some(p) = self.property.plots.get_mut(&plot_id) {
                if p.is_co_owned() {
                    let mut shares = p.shares.clone();
                    for (owner, _) in &mut shares {
                        if *owner == old_owner {
                            *owner = OwnerRef::Council;
                        }
                    }
                    p.set_co_owners(shares, self.day);
                } else {
                    p.set_sole_owner(OwnerRef::Council, self.day);
                }
                if p.is_council() {
                    if let Some(lien) = self.property.liens.values_mut().find(|l| l.plot_id == plot_id) {
                        lien.estate = true;
                        lien.due_day = lien.due_day.min(self.day);
                    }
                }
            }
            return;
        }
        // Tek varis (norm == SingleHeir veya yalnız 1 varis varsa).
        if norm == InheritanceNorm::SingleHeir || heirs.len() == 1 {
            let heir_id = self.pick_single_heir(heirs).unwrap_or(heirs[0]);
            let new_owner = self
                .index(heir_id)
                .map(|i| OwnerRef::Household(self.homes[self.people[i].home].house_id))
                .unwrap_or(OwnerRef::Person(heir_id));
            if let Some(p) = self.property.plots.get_mut(&plot_id) {
                if p.is_co_owned() {
                    let mut shares = p.shares.clone();
                    for (o, _) in &mut shares {
                        if *o == old_owner {
                            *o = new_owner;
                        }
                    }
                    p.set_co_owners(shares, self.day);
                } else {
                    p.set_sole_owner(new_owner, self.day);
                }
            }
            if heirs.len() > 1 {
                self.property.stats.inheritance_single_heir += 1;
            }
            return;
        }

        // Eşit miras: yeterince büyük, binasız, rehinsiz, sözleşmesiz tarla ise geometrik alt parsellere böl!
        let can_split_field = plot.kind == PlotKind::Field
            && !plot.is_co_owned()
            && plot.building_id.is_none()
            && self.property.active_lien_for_plot(plot_id).is_none()
            && self.property.active_contract_for_plot(plot_id).is_none()
            && plot.crop <= 0.05
            && plot.tiles.len() >= heirs.len() * 4
            && heirs.len() <= 3;

        if can_split_field {
            let chunk = plot.tiles.len() / heirs.len();
            if let Some(old_p) = self.property.plots.get_mut(&plot_id) {
                old_p.archived = true;
                for &t in &old_p.tiles {
                    if let Some(slot) = self.property.tile_to_plot.get_mut(t as usize) {
                        *slot = 0;
                    }
                }
            }
            for (k, &heir_id) in heirs.iter().enumerate() {
                let start = k * chunk;
                let end = if k + 1 == heirs.len() {
                    plot.tiles.len()
                } else {
                    (k + 1) * chunk
                };
                let sub_tiles = plot.tiles[start..end].to_vec();
                let access = sub_tiles[0];
                let new_fid = self.map.fields.len();
                self.map.fields.push(sub_tiles.clone());
                let new_pid = self.property.insert_plot(
                    &self.map,
                    self.market,
                    self.seed,
                    PlotKind::Field,
                    sub_tiles,
                    access,
                    None,
                    Some(new_fid),
                    false,
                    0,
                );
                let new_owner = self
                    .index(heir_id)
                    .map(|i| OwnerRef::Household(self.homes[self.people[i].home].house_id))
                    .unwrap_or(OwnerRef::Person(heir_id));
                if let Some(np) = self.property.plots.get_mut(&new_pid) {
                    np.parent_plot = Some(plot_id);
                    np.set_sole_owner(new_owner, self.day);
                }
            }
            self.property.stats.inheritance_splits += 1;
            return;
        }

        // Bölünemeyen mülk (bina, küçük tarla, rehin/sözleşme): tamsayı paylı tapu!
        let mut new_shares: Vec<(OwnerRef, u16)> = Vec::new();
        let old_bps = if plot.is_co_owned() {
            let mut sum = 0u16;
            for &(o, b) in &plot.shares {
                if o == old_owner {
                    sum = sum.saturating_add(b);
                } else {
                    new_shares.push((o, b));
                }
            }
            sum
        } else {
            10_000
        };
        let n = heirs.len() as u16;
        let each = old_bps / n;
        let rem = old_bps % n;
        for (idx, &heir_id) in heirs.iter().enumerate() {
            let share = each + u16::from((idx as u16) < rem);
            let owner = OwnerRef::Person(heir_id);
            new_shares.push((owner, share));
        }
        if let Some(p) = self.property.plots.get_mut(&plot_id) {
            p.set_co_owners(new_shares, self.day);
        }
        self.property.stats.inheritance_coowned += 1;
    }

    /// Kalıcı göç veya sürgünde özel tapular bedelsiz el konulmaz: `OwnerRef::Absentee` pasif tasfiye hesabına geçer!
    pub(in crate::sim) fn handle_emigrant_property(
        &mut self,
        removed_person_ids: &[u32],
        departed_house_ids: &[u32],
    ) {
        let mut to_list = Vec::new();
        let leaving_owner = |o: OwnerRef| match o {
            OwnerRef::Person(id) => removed_person_ids.contains(&id),
            OwnerRef::Household(hid) => departed_house_ids.contains(&hid),
            _ => false,
        };
        let mut aid_map: BTreeMap<OwnerRef, u32> = BTreeMap::new();
        for p in self.property.plots.values().filter(|p| !p.archived && (p.is_private() || has_resident_share(p))) {
            if leaving_owner(p.owner) {
                aid_map
                    .entry(p.owner)
                    .or_insert_with(|| self.absentee_id_for(p.owner));
            }
            for &(share_owner, _) in &p.shares {
                if leaving_owner(share_owner) {
                    aid_map
                        .entry(share_owner)
                        .or_insert_with(|| self.absentee_id_for(share_owner));
                }
            }
        }
        for (&pid, plot) in &mut self.property.plots {
            if plot.archived || !(plot.is_private() || has_resident_share(plot)) {
                continue;
            }
            if plot.is_co_owned() {
                let mut changed = false;
                let mut new_shares = Vec::with_capacity(plot.shares.len());
                for &(share_owner, bps) in &plot.shares {
                    if let Some(&aid) = aid_map.get(&share_owner) {
                        new_shares.push((OwnerRef::Absentee(aid), bps));
                        changed = true;
                    } else {
                        new_shares.push((share_owner, bps));
                    }
                }
                if changed {
                    plot.set_co_owners(new_shares, self.day);
                    if may_list_whole(plot, plot.owner) {
                        to_list.push((pid, plot.owner));
                    }
                }
            } else if let Some(&aid) = aid_map.get(&plot.owner) {
                plot.set_sole_owner(OwnerRef::Absentee(aid), self.day);
                to_list.push((pid, plot.owner));
            }
        }
        for (pid, owner) in to_list {
            self.open_private_sale_listing(pid, owner, "göç/sürgün sonrası tasfiye satışı");
        }
        // Giden hanelerin mîrî hakları meclise döner.
        self.property
            .tenures
            .retain(|_, t| !departed_house_ids.contains(&t.holder_house_id));
        self.property
            .contracts
            .retain(|_, c| !departed_house_ids.contains(&c.tenant_house_id));
    }

    /// Günlük evsiz/baraka/misafir kişi-gün maruziyeti (`night()` içinde çağrılır).
    pub(in crate::sim) fn record_daily_housing_exposure(&mut self) {
        let winter = self.season == 3;
        for p in &self.people {
            match self.homes[p.home].residence_kind() {
                ResidenceKind::Outdoors => {
                    self.property.stats.homeless_person_days_total += 1;
                    if winter {
                        self.property.stats.homeless_person_days_winter += 1;
                    }
                }
                ResidenceKind::Shack => {
                    self.property.stats.shack_person_days_total += 1;
                }
                ResidenceKind::Guest => {
                    self.property.stats.guest_person_days_total += 1;
                }
                _ => {}
            }
        }
    }

    // =========================================================================
    // 11. MÜLKİYET ÖLÇÜTLERİ VE STİLİZE OLGULAR (SF15–17, SF19)
    // =========================================================================

    pub fn property_metrics(&self) -> PropertyMetrics {
        let active_homes: Vec<(usize, u32)> = self
            .homes
            .iter()
            .enumerate()
            .filter(|(_, h)| h.members > 0 && h.house_id > 0)
            .map(|(i, h)| (i, h.house_id))
            .collect();

        // 1. Özel tarla alanı ve tasarruf (işletilen) tarla alanı dağılımları (tüm faal haneler dahil!).
        let mut private_field_by_house: BTreeMap<u32, f64> =
            active_homes.iter().map(|&(_, hid)| (hid, 0.0)).collect();
        let mut operated_field_by_house: BTreeMap<u32, f64> =
            active_homes.iter().map(|&(_, hid)| (hid, 0.0)).collect();
        let mut total_field_tiles = 0.0f64;
        let mut total_private_field_tiles = 0.0f64;
        let mut sharecrop_field_tiles = 0.0f64;
        let mut fixed_lease_farms: BTreeMap<u32, (usize, usize)> = BTreeMap::new(); // hid -> (fixed_cnt, total_cnt)
        let mut sharecrop_farms: BTreeSet<u32> = BTreeSet::new();

        for (&pid, plot) in &self.property.plots {
            if plot.archived || plot.kind != PlotKind::Field {
                continue;
            }
            let area = f64::from(plot.area());
            total_field_tiles += area;

            if plot.is_private() {
                total_private_field_tiles += area;
                for &(owner, bps) in &plot.shares {
                    let frac = area * (f64::from(bps) / 10_000.0);
                    match owner {
                        OwnerRef::Household(hid) => {
                            if let Some(slot) = private_field_by_house.get_mut(&hid) {
                                *slot += frac;
                            }
                        }
                        OwnerRef::Person(oid) => {
                            if let Some(pi) = self.index(oid) {
                                let hid = self.homes[self.people[pi].home].house_id;
                                if let Some(slot) = private_field_by_house.get_mut(&hid) {
                                    *slot += frac;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            } else if has_resident_share(plot) {
                for &(owner, bps) in &plot.shares {
                    let frac = area * (f64::from(bps) / 10_000.0);
                    match owner {
                        OwnerRef::Household(hid) => {
                            if let Some(slot) = private_field_by_house.get_mut(&hid) {
                                *slot += frac;
                                total_private_field_tiles += frac;
                            }
                        }
                        OwnerRef::Person(oid) => {
                            if let Some(pi) = self.index(oid) {
                                let hid = self.homes[self.people[pi].home].house_id;
                                if let Some(slot) = private_field_by_house.get_mut(&hid) {
                                    *slot += frac;
                                    total_private_field_tiles += frac;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }

            // Fiilen işleten hane (sözleşme > mîrî tasarruf > özel öz-işleme).
            if let Some(c) = self.property.active_contract_for_plot(pid) {
                if let Some(slot) = operated_field_by_house.get_mut(&c.tenant_house_id) {
                    *slot += area;
                }
                let entry = fixed_lease_farms.entry(c.tenant_house_id).or_insert((0, 0));
                entry.1 += 1;
                match c.kind {
                    ContractKind::FixedFieldLease { .. } => entry.0 += 1,
                    ContractKind::Sharecrop { .. } => {
                        sharecrop_field_tiles += area;
                        sharecrop_farms.insert(c.tenant_house_id);
                    }
                    _ => {}
                }
            } else if let Some(t) = self.property.tenures.get(&pid) {
                if let Some(slot) = operated_field_by_house.get_mut(&t.holder_house_id) {
                    *slot += area;
                }
                let entry = fixed_lease_farms.entry(t.holder_house_id).or_insert((0, 0));
                entry.1 += 1;
            } else if plot.is_private() {
                let op_hid = match plot.owner {
                    OwnerRef::Household(hid) => Some(hid),
                    OwnerRef::Person(oid) => {
                        self.index(oid).map(|i| self.homes[self.people[i].home].house_id)
                    }
                    _ => None,
                };
                if let Some(hid) = op_hid {
                    if let Some(slot) = operated_field_by_house.get_mut(&hid) {
                        *slot += area;
                    }
                    let entry = fixed_lease_farms.entry(hid).or_insert((0, 0));
                    entry.1 += 1;
                }
            }
        }

        let priv_vals: Vec<f64> = private_field_by_house.values().copied().collect();
        let priv_sum: f64 = priv_vals.iter().sum();
        let toprak_gini_ozel = if priv_sum > 0.0 && priv_vals.len() >= 2 {
            gini_f64(priv_vals.clone())
        } else {
            None // Hiç özel alan yoksa NA!
        };
        let top10_tarla_payi = if priv_sum > 0.0 && !priv_vals.is_empty() {
            Some(crate::sim::inequality::top_share(&priv_vals, 0.10))
        } else {
            None
        };
        let op_vals: Vec<f64> = operated_field_by_house.values().copied().collect();
        let toprak_gini_tasarruf = if op_vals.iter().sum::<f64>() > 0.0 && op_vals.len() >= 2 {
            gini_f64(op_vals)
        } else {
            None
        };
        let ozel_tarla_payi = if total_field_tiles > 0.0 {
            total_private_field_tiles / total_field_tiles
        } else {
            0.0
        };

        // 2. Kiracılık, mîrî tasarruf, yarıcılık ve kira/gelir dağılımı.
        let mut housed_n = 0usize;
        let mut private_renters_n = 0usize;
        let mut miri_occupants_n = 0usize;
        let mut acikta_hane_n = 0usize;
        let mut misafir_hane_n = 0usize;
        let mut baraka_n = 0usize;
        let mut barakada_kisi_n = 0usize;
        let mut rent_income_ratios: Vec<f64> = Vec::new();
        let mut sifir_gelir_kiraci_n = 0u64;
        let mut total_livelihood_60d = 0u64;
        let mut total_land_income_60d = 0u64;

        for &(hi, _hid) in &active_homes {
            let h = &self.homes[hi];
            let inc = h.income_60d(self.day);
            total_livelihood_60d += inc;
            total_land_income_60d += h.land_income_60d(self.day);
            match h.residence_kind() {
                ResidenceKind::Outdoors => acikta_hane_n += 1,
                ResidenceKind::Guest => {
                    housed_n += 1;
                    misafir_hane_n += 1;
                }
                ResidenceKind::Shack => {
                    housed_n += 1;
                    baraka_n += 1;
                    barakada_kisi_n += h.members;
                }
                ResidenceKind::Rented => {
                    housed_n += 1;
                    private_renters_n += 1;
                    let rdue = h.rent_due_60d(self.day);
                    if inc == 0 {
                        sifir_gelir_kiraci_n += 1;
                    } else if rdue > 0 {
                        rent_income_ratios.push((rdue as f64 / inc as f64).min(5.0));
                    }
                }
                ResidenceKind::OwnRight => {
                    housed_n += 1;
                    if let Some(pid) = h.residence.and_then(|r| r.plot_id()) {
                        if self.property.tenures.contains_key(&pid) {
                            miri_occupants_n += 1;
                        }
                    }
                }
            }
        }
        let konut_kiraci_orani = (housed_n > 0).then(|| private_renters_n as f64 / housed_n as f64);
        let miri_tasarruf_orani = (housed_n > 0).then(|| miri_occupants_n as f64 / housed_n as f64);

        let active_farms_n = fixed_lease_farms.len();
        let full_fixed_farms_n = fixed_lease_farms
            .values()
            .filter(|&&(fixed, total)| total > 0 && fixed == total)
            .count();
        let tam_kiralik_isletme_orani_pct =
            (active_farms_n > 0).then(|| full_fixed_farms_n as f64 / active_farms_n as f64 * 100.0);
        let yarici_isletme_orani =
            (active_farms_n > 0).then(|| sharecrop_farms.len() as f64 / active_farms_n as f64);
        let yarici_alan_payi =
            (total_field_tiles > 0.0).then(|| sharecrop_field_tiles / total_field_tiles);

        let (kira_gelir_p50, kira_gelir_p90) = percentiles_50_90(&mut rent_income_ratios);

        // SF17: Tarla sabit kirası (kuruş / karo / mevsim).
        let mut field_rent_per_tile: Vec<f64> = self
            .property
            .contracts
            .values()
            .filter_map(|c| match c.kind {
                ContractKind::FixedFieldLease {
                    seasonal_rent_cents,
                } => {
                    let area = self.property.plots.get(&c.plot_id)?.area().max(1);
                    Some(seasonal_rent_cents as f64 / f64::from(area))
                }
                _ => None,
            })
            .collect();
        let (tarla_kira_kurus_karo_p50, tarla_kira_kurus_karo_p90) =
            percentiles_50_90(&mut field_rent_per_tile);

        // 3. Ağa teşhis ölçütü & toprak geliri payı.
        let aga_hane_n = self
            .property
            .aga_streak_years
            .values()
            .filter(|&&yrs| yrs >= 3)
            .count();
        let net_toprak_geliri_payi = (total_livelihood_60d > 0)
            .then(|| total_land_income_60d as f64 / total_livelihood_60d as f64);
        let tekrar_buyuk_malik_orani = (!self.property.ever_aga_houses.is_empty()).then(|| {
            let repeated = self
                .property
                .ever_aga_houses
                .values()
                .filter(|&&c| c >= 2)
                .count();
            repeated as f64 / self.property.ever_aga_houses.len() as f64
        });

        // 4. Kayırma ve kâtip denetimi.
        let neg_total = self.property.stats.council_sales_negotiated;
        let kayirma_orani =
            (neg_total > 0).then(|| self.property.stats.favoritism_completed as f64 / neg_total as f64);
        let kayirma_tespit_orani = (self.property.stats.favoritism_completed > 0).then(|| {
            self.property.stats.favoritism_detected as f64
                / self.property.stats.favoritism_completed as f64
        });
        let mut discounts: Vec<f64> = self
            .property
            .stats
            .below_market_discounts_bps
            .iter()
            .map(|&d| f64::from(d) / 10_000.0)
            .collect();
        let (piyasa_alti_iskonto_p50, _) = percentiles_50_90(&mut discounts);

        // 5. Merkez–çeper rant eğimi: OLS ln(kuruş/karo) ~ dist_to_market (≥10 bağımsız boş konut arsası satışı, ≥3 uzaklık).
        let res_sales: Vec<(f64, f64)> = self
            .property
            .comps
            .iter()
            .filter(|c| {
                c.arms_length
                    && c.kind == PlotKind::Residential
                    && !c.has_building
                    && c.area_tiles > 0
                    && c.price_cents > 0
            })
            .map(|c| {
                (
                    f64::from(c.dist_to_market),
                    (c.price_cents as f64 / f64::from(c.area_tiles)).ln(),
                )
            })
            .collect();
        let rant_ornek_n = res_sales.len();
        let rant_egimi = ols_slope_checked(&res_sales, 10, 3);

        // Ayrı tanı: değerleme eğimi (tüm boş konut arsaları üzerinden).
        let val_pts: Vec<(f64, f64)> = self
            .property
            .plots
            .values()
            .filter(|p| !p.archived && p.kind == PlotKind::Residential && p.building_id.is_none())
            .map(|p| {
                let (v, _) = self.valuate_plot(p.id);
                (
                    f64::from(p.dist_to_market),
                    (v as f64 / f64::from(p.area().max(1))).ln(),
                )
            })
            .collect();
        let degerleme_rant_egimi = ols_slope_checked(&val_pts, 5, 3);

        // 6. SF19: Ortak haklı kara karoları (Forest + Pasture) / kent altyapısı dışındaki tüm kara.
        let mut common_land_tiles = 0u64;
        let mut total_non_infra_land_tiles = 0u64;
        let mut lake_tiles = 0u64;
        for (i, &g) in self.map.ground.iter().enumerate() {
            match g {
                Ground::Water | Ground::ShallowWater => {
                    if self.property.plot_at_tile(i as Tile).is_some_and(|pid| {
                        self.property
                            .plots
                            .get(&pid)
                            .is_some_and(|p| p.kind == PlotKind::Lake)
                    }) {
                        lake_tiles += 1;
                    }
                }
                Ground::Road
                | Ground::Plaza
                | Ground::Bridge
                | Ground::Floor
                | Ground::Wall
                | Ground::Gate => {}
                Ground::Forest | Ground::Pasture => {
                    common_land_tiles += 1;
                    total_non_infra_land_tiles += 1;
                }
                Ground::Grass | Ground::Dirt | Ground::Field | Ground::Rock | Ground::Sand => {
                    total_non_infra_land_tiles += 1;
                }
            }
        }
        let ortak_hak_alan_payi_pct = if total_non_infra_land_tiles > 0 {
            common_land_tiles as f64 / total_non_infra_land_tiles as f64 * 100.0
        } else {
            0.0
        };
        let gol_ortak_alan_payi_pct = if total_non_infra_land_tiles + lake_tiles > 0 {
            lake_tiles as f64 / (total_non_infra_land_tiles + lake_tiles) as f64 * 100.0
        } else {
            0.0
        };

        PropertyMetrics {
            toprak_gini_ozel,
            toprak_gini_tasarruf,
            top10_tarla_payi,
            ozel_tarla_payi,
            konut_kiraci_orani,
            tam_kiralik_isletme_orani_pct,
            miri_tasarruf_orani,
            kira_gelir_p50,
            kira_gelir_p90,
            sifir_gelir_kiraci_n,
            tarla_kira_kurus_karo_p50,
            tarla_kira_kurus_karo_p90,
            yarici_isletme_orani,
            yarici_alan_payi,
            gundelikci_vardiya_n: self.property.stats.day_labor_shifts,
            acikta_hane_n,
            misafir_hane_n,
            baraka_n,
            barakada_kisi_n,
            barinma_desteksiz_kisi_gun: self.property.stats.homeless_person_days_total,
            aga_hane_n,
            net_toprak_geliri_payi,
            tekrar_buyuk_malik_orani,
            kayirma_n: self.property.stats.favoritism_completed,
            kayirma_orani,
            kayirma_tespit_orani,
            piyasa_alti_iskonto_p50,
            rant_egimi,
            rant_ornek_n,
            degerleme_rant_egimi,
            ortak_hak_alan_payi_pct,
            gol_ortak_alan_payi_pct,
            kamu_satis_n: self.property.stats.council_sales_auction
                + self.property.stats.council_sales_negotiated,
            ozel_satis_n: self.property.stats.private_sales,
            ipotek_n: self.property.stats.mortgages_issued,
            haciz_n: self.property.stats.foreclosures_completed,
            tahliye_n: self.property.stats.evictions,
            af_n: self.property.stats.amnesties_registered,
            yikim_n: self.property.stats.shacks_demolished,
            baraka_eve_donusum_n: self.property.stats.shacks_upgraded_to_house,
            bos_konut_bos_hafta_toplam: self.property.stats.vacant_house_weeks_total,
            mahlul_n: self.property.stats.mahlul_reversions,
            uzaktan_kira_n: self
                .property
                .listings
                .values()
                .filter(|l| {
                    l.kind == ListingKind::ForRentHousing
                        && matches!(l.seller, OwnerRef::Absentee(_))
                })
                .count() as u64,
        }
    }
}

fn percentiles_50_90(vals: &mut [f64]) -> (Option<f64>, Option<f64>) {
    if vals.is_empty() {
        return (None, None);
    }
    vals.sort_by(f64::total_cmp);
    let n = vals.len();
    let p50 = if n % 2 == 1 {
        vals[n / 2]
    } else {
        0.5 * (vals[n / 2 - 1] + vals[n / 2])
    };
    let idx90 = ((n - 1) as f64 * 0.90).round() as usize;
    (Some(p50), Some(vals[idx90.min(n - 1)]))
}

fn ols_slope_checked(pts: &[(f64, f64)], min_n: usize, min_unique_x: usize) -> Option<f64> {
    if pts.len() < min_n {
        return None;
    }
    let unique_x: BTreeSet<i64> = pts.iter().map(|&(x, _)| x.round() as i64).collect();
    if unique_x.len() < min_unique_x {
        return None;
    }
    let n = pts.len() as f64;
    let mx = pts.iter().map(|&(x, _)| x).sum::<f64>() / n;
    let my = pts.iter().map(|&(_, y)| y).sum::<f64>() / n;
    let var_x: f64 = pts.iter().map(|&(x, _)| (x - mx).powi(2)).sum();
    if var_x <= 1e-6 {
        return None;
           }
           let cov: f64 = pts.iter().map(|&(x, y)| (x - mx) * (y - my)).sum();
           Some(cov / var_x)
        }

        #[cfg(test)]
        mod audit1212 {
           use super::*;

           fn shared(kind: PlotKind, weights: &[u16]) -> (Sim, PlotId) {
               let mut sim = Sim::new(42);
               let pid = sim.property.plots.values().find(|p| {
                   !p.archived && !p.common_access && p.kind == kind
                       && p.building_id.is_some() == (kind == PlotKind::Residential)
               }).unwrap().id;
               sim.property.listings.clear();
               sim.property.contracts.clear();
               sim.property.tenures.remove(&pid);
               let plot = sim.property.plots.get_mut(&pid).unwrap();
               plot.transfer_lock_until = 0;
               let shares = [3, 5, 7].into_iter().zip(weights)
                   .map(|(i, &bps)| (OwnerRef::Person(sim.people[i].id), bps)).collect();
               plot.set_co_owners(shares, sim.day);
               (sim, pid)
           }

           #[test]
           fn closing_rechecks_title_and_splits_remote_proceeds() {
               for stale in [true, false] {
                   let (mut sim, pid) = shared(PlotKind::Field, &[6000, 4000]);
                   let a = sim.people[3].id;
                   let b = sim.people[5].id;
                   sim.handle_emigrant_property(&[a, b], &[]);
                   let listing = sim.property.active_listing_for_plot(pid).unwrap();
                   let lid = listing.id;
                   let price = listing.reserve_price_cents.max(10_000);
                   let home = sim.people[0].home;
                   let hid = sim.homes[home].house_id;
                   sim.property.listings.get_mut(&lid).unwrap().bids.push(Bid {
                       bidder_house_id: hid, bidder_person_id: sim.people[0].id,
                       amount_cents: price, escrow_cents: price, submitted_day: sim.day,
                   });
                   sim.homes[home].coins -= price;
                   let owner = sim.property.plots[&pid].owner;
                   if stale {
                       sim.property.plots.get_mut(&pid).unwrap().set_co_owners(
                           vec![(owner, 6000), (OwnerRef::Person(b), 4000)], sim.day);
                   }
                   let shares = sim.property.plots[&pid].shares.clone();
                   let cash = sim.homes[home].coins;
                   let total = sim.total_money_cents();
                   sim.day += 7;
                   sim.close_due_listings();
                   assert_eq!(sim.total_money_cents(), total);
                   if stale {
                       assert_eq!(sim.homes[home].coins, cash + price);
                       assert_eq!(sim.property.plots[&pid].shares, shares);
                   } else {
                       assert_eq!(sim.property.plots[&pid].owner, OwnerRef::Household(hid));
                       let net = price - price * 3 / 100;
                       let mut sum = 0;
                       for (o, bps) in shares {
                           let OwnerRef::Absentee(id) = o else { panic!() };
                           let paid = sim.property.absentee_accounts[&id];
                           assert!(paid.abs_diff(net * u64::from(bps) / 10_000) <= 1);
                           sum += paid;
                       }
                       assert_eq!(sum, net);
                   }
               }
           }

           #[test]
           fn last_shareholder_can_depart_later() {
               let (mut sim, pid) = shared(PlotKind::Residential, &[6000, 4000]);
               sim.handle_emigrant_property(&[sim.people[3].id], &[]);
               sim.day += 7;
               sim.handle_emigrant_property(&[sim.people[5].id], &[]);
               assert!(sim.property.active_listing_for_plot(pid).is_some());
               assert!(sim.property.plots[&pid].shares.iter().all(|(o, _)| matches!(o, OwnerRef::Absentee(_))));
           }

           #[test]
           fn mixed_title_survives_weekly_liquidation() {
               for kind in [PlotKind::Field, PlotKind::Residential] {
                   for weights in [&[6000, 4000][..], &[4000, 6000], &[5000, 5000], &[5000, 3000, 2000]] {
                       let (mut sim, pid) = shared(kind, weights);
                       sim.handle_emigrant_property(&[sim.people[3].id], &[]);
                       let total = sim.total_money_cents();
                       let shares = sim.property.plots[&pid].shares.clone();
                       for week in 0..=4 {
                           if week > 0 {
                               sim.day += 7;
                               sim.step_property_weekly();
                               sim.close_due_listings();
                           }
                           assert!(sim.property.active_listing_for_plot(pid).is_none(),
                               "{kind:?} {weights:?} week={week}");
                           assert_eq!(sim.property.plots[&pid].shares, shares);
                           assert_eq!(sim.total_money_cents(), total);
                       }
                   }
               }
           }
        }

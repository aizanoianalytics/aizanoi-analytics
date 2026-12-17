use super::*;
use crate::sim::causal::{build_trace, CausalKind};
use crate::sim::personality::ShockKind;

impl Laws {
    pub(crate) fn sale(
        &mut self,
        buyer: &mut Person,
        seller: &mut Person,
        lot: (Good, f32, u64),
        pressure: f32,
        shouse: &mut Household,
        ctx: &mut BotCtx,
    ) -> f32 {
        let (good, qty, day) = lot;
        buyer.signal_to(day * u64::from(TICKS_PER_DAY) + 1110, Bubble::Coin, seller.id);
        seller.signal_to(day * u64::from(TICKS_PER_DAY) + 1110, Bubble::Coin, buyer.id);
        if self.receipts.back().is_some_and(|r| r.2 != day) {
            // Kâtip belediyede kayıt tutuyorsa pazar fişleri daha uzun saklanır (sahte dedikodu yakalama).
            let keep_days = if self.services.clerk.is_some() { 28 } else { 10 };
            while self.receipts.front().is_some_and(|r| r.2 + keep_days < day) {
                self.receipts.pop_front();
            }
        }
        self.receipts.push_back((buyer.id, seller.id, day));
        let scrutiny = 0.35 + 0.35 * buyer.trade_skill - 0.17 * buyer.attitude(seller.id);
        // Hile yasası yalnız gıda mallarını ve kayda değer miktarı kapsar;
        // bot yalnız bu satışlarda sorulur.
        let eligible = self.switches.cheating
            && matches!(
                good,
                Good::Grain | Good::Flour | Good::Bread | Good::Fish
            )
            && qty >= 0.8;
        let bot_cheat = eligible
            .then(|| {
                consult(
                    ctx,
                    DecisionKind::Sell as u32,
                    seller,
                    shouse,
                    |io| {
                        io.payload_u[0] = good as u32;
                        io.payload_f[0] = qty;
                        io.payload_f[1] = pressure;
                        io.payload_f[2] = scrutiny;
                    },
                )
            })
            .flatten();
        let buyer_trust = seller.attitude(buyer.id).max(0.);
        let food_short = (1.
            - shouse.stock.food() / (shouse.members.max(1) as f32 * 2.5))
            .clamp(0., 1.);
        let winter_push = if ctx.season == 3 { 0.08 } else { 0. };
        let cheat = match bot_cheat {
            Some((1, _)) => true,
            Some(_) => false,
            None => {
                // "Kimse saf tip değildir": karar çoklu kişilik ekseni + ihtiyaç + ilişki + durumdan çıkar.
                let kin = seller.parents.is_some_and(|a| a.contains(&buyer.id))
                    || seller.children.contains(&buyer.id)
                    || matches!((seller.parents, buyer.parents), (Some(a), Some(b)) if a.iter().any(|id| b.contains(id)));
                let helped = seller.memory.iter().rev().any(|m| {
                    m.other == buyer.id
                        && matches!(m.kind, Interaction::Gift | Interaction::ReturnedGift)
                        && day.saturating_sub(m.day) < 45
                });
                let loyalty = 0.24 * buyer_trust
                    + if kin { 0.26 } else { 0. }
                    + if helped { 0.22 } else { 0. };
                let desperation = 0.36 * seller.needs.hunger + 0.24 * food_short + winter_push;
                let shame_brake = 0.06 * seller.personality.devotion
                    + 0.06 * seller.personality.agreeableness
                    + 0.08 * seller.law.reputation.max(0.);
                // O1: Utanç ve içsel suçluluk freni.
                let moral_brake = if self.switches.shame_guilt {
                    0.36 * seller.law.guilt + 0.28 * seller.law.shame
                } else {
                    0.0
                };
                let gain = (qty / 5.).min(1.) * 0.20 + 0.32 * pressure + desperation;
                let cost = 0.50 * seller.personality.honesty
                    + scrutiny * (0.23 + 0.19 * seller.personality.patience)
                    + loyalty
                    + shame_brake
                    + moral_brake;
                // C2: yerleşik "tartıya dokunulmaz" beklentisi dürüstlük primidir.
                let sens = (0.40 * seller.personality.agreeableness
                    + 0.30 * seller.personality.devotion
                    + 0.30 * (0.55 - seller.needs.belonging).max(0.0))
                .clamp(0.0, 1.0);
                let norm_term = super::culture::norm_compliance_bonus(
                    &self.culture,
                    self.switches.culture_norms,
                    super::NORM_MARKET,
                    true,
                    sens,
                );
                let propensity = (0.19 + gain - cost
                    + 0.24 * seller.personality.risk
                    + seller.law.habit.cheating
                    - norm_term)
                    .clamp(0., 0.72);
                eligible && seller.law.rng.unit() < propensity
            }
        };
        if cheat {
            seller.law.sales_cheated = seller.law.sales_cheated.saturating_add(1);
            seller.law.honest_trade_streak = 0;
            // O1: Yakalanmasa bile dürüstlüğü yüksek kişide içsel suçluluk doğar (telafi eğilimi + sonraki hile düşüşü).
            if self.switches.shame_guilt && seller.personality.honesty > 0.30 {
                let g_gain = (0.10
                    + 0.55 * (seller.personality.honesty - 0.30)
                    + 0.14 * seller.personality.devotion)
                    .min(0.58);
                seller.law.guilt = (seller.law.guilt + g_gain).min(1.0);
            }
            if self.switches.causal_trace {
                let family_label = if !seller.children.is_empty() && (food_short > 0.15 || seller.needs.hunger > 0.25) {
                    "çocukları aç"
                } else {
                    "hane gıda darlığı"
                };
                let low_trust_push = (0.26 - 0.24 * buyer_trust).max(0.0);
                let trace = build_trace(
                    day,
                    CausalKind::Cheat,
                    "Eksik tarttı",
                    &[
                        (family_label, 0.36 * seller.needs.hunger + 0.24 * food_short),
                        ("alıcıya güveni düşük", low_trust_push),
                        ("kış darlığı", winter_push * 2.2),
                        ("nakit baskısı", 0.32 * pressure),
                        ("yüksek risk eğilimi", 0.24 * seller.personality.risk),
                        ("büyük satış kazancı", (qty / 5.).min(1.) * 0.20),
                        ("eski alışkanlık", seller.law.habit.cheating.max(0.0)),
                    ],
                );
                seller.law.last_cheat_reason = Some(trace.factors_phrase());
                seller.law.push_decision(trace);
            }
            self.stats.cheats += 1;
            self.home_cheat[seller.home] += 1;
            let missing = qty * 0.24;
            self.shortfalls.push(Shortfall {
                buyer: buyer.id,
                seller: seller.id,
                home: buyer.home,
                good,
                day,
                units: qty - missing,
            });
            qty - missing
        } else {
            if eligible {
                seller.law.sales_honest = seller.law.sales_honest.saturating_add(1);
                seller.law.honest_trade_streak = seller.law.honest_trade_streak.saturating_add(1);
                buyer.law.honest_trade_streak = buyer.law.honest_trade_streak.saturating_add(1);
                if self.switches.shame_guilt && seller.law.guilt > 0.0 {
                    seller.law.guilt = (seller.law.guilt - 0.04).max(0.0);
                }
            }
            qty
        }
    }
}

impl Sim {
    pub(in crate::sim) fn discover_shortfalls(&mut self, before: &[Stock]) {
        let mut used: Vec<Stock> = (0..self.homes.len())
            .map(|h| {
                let mut stock = Stock::default();
                if let Some(prev) = before.get(h) {
                    for good in [Good::Grain, Good::Flour, Good::Fish, Good::Bread] {
                        stock[good] = (prev[good] - self.homes[h].stock[good]).max(0.);
                    }
                }
                stock
            })
            .collect();
        let mut pending = std::mem::take(&mut self.laws.shortfalls);
        let mut betrayed: Vec<(usize, u32)> = Vec::new();
        let mut shamed: Vec<usize> = Vec::new();
        let shame_on = self.laws.switches.shame_guilt;
        pending.retain(|s| {
            if s.day + 6 < self.day {
                return false;
            }
            let consumed = used[s.home].take(s.good, s.units);
            if consumed <= 0.0001 {
                return true;
            }
            // Mutfak ve atölye, ilgili malı açtıklarında tartı farkını fark edebilir.
            let (Some(b), Some(j)) = (self.index(s.buyer), self.index(s.seller)) else {
                return false;
            };
            let shome = self.people[j].home;
            let p = &mut self.people[b];
            if p.law.rng.unit() >= 0.33 + 0.30 * p.trade_skill + 0.17 * p.personality.grudges {
                return false;
            }
            self.laws.stats.detected_cheats += 1;
            self.laws.home_caught[shome] += 1;
            p.law.last_short_weight = Some((s.seller, s.day));
            p.law.honest_trade_streak = 0;
            let strict = p.personality.grudges;
            p.remember(
                self.day,
                s.seller,
                Interaction::ShortWeight,
                -0.35 - 0.30 * strict,
            );
            p.needs.safety = (p.needs.safety - 0.08).max(0.);
            p.needs.meaning = (p.needs.meaning - 0.04).max(0.);
            p.signal_to(self.tick, Bubble::Angry, s.seller);
            betrayed.push((b, s.seller));
            // C2: doğrulanmış ihlalde tanık tepkisi (önce uyarı, tekrarda tercih cezası).
            self.culture_peer_response(s.seller, s.buyer, (s.units / 5.0).min(1.0));
            self.people[j].signal(self.tick, Bubble::Lie);
            self.people[j].law.reputation = (self.people[j].law.reputation - 0.045).max(-1.);
            self.people[j].needs.status = (self.people[j].needs.status - 0.14).max(0.);
            let seller_id_g5 = self.people[j].id;
            let seller_cheated_n = self.people[j].law.sales_cheated;
            let seller_lid = self.people[j].lineage_id;
            let seller_sur = self.people[j].surname;
            self.apply_prestige_counter_evidence(seller_id_g5, crate::power::PrestigeDomain::Craft);
            if seller_cheated_n >= 2 {
                let ev_id = self.power.alloc_event_id();
                self.record_lineage_rep_event(ev_id, seller_lid, seller_sur, -0.14);
            }
            // O1: Yakalanınca toplumsal utanç (itibar + kişilik + sonraki hileyi düşüren utanç düzeyi).
            if shame_on {
                let s_gain = (0.24
                    + 0.32 * self.people[j].personality.honesty
                    + 0.18 * self.people[j].personality.devotion)
                    .min(0.68);
                self.people[j].law.shame = (self.people[j].law.shame + s_gain).min(1.0);
                shamed.push(j);
            }
            let cheat_reason = self.people[j].law.last_cheat_reason.clone();
            let first_winter_slip = self.season == 3
                && self.people[j].law.sales_cheated == 1
                && self.people[j].law.sales_honest >= 4
                && !self.people[j].law.first_winter_cheat_logged;
            if first_winter_slip {
                self.people[j].law.first_winter_cheat_logged = true;
                self.chronicle.record_with_reason(
                    self.day,
                    vec![s.seller, s.buyer],
                    format!(
                        "Bu kış darlık içindeki {} ilk kez eksik tarttı; {} bunu kullanınca fark etti.",
                        self.name(s.seller),
                        self.name(s.buyer)
                    ),
                    cheat_reason,
                );
            } else if self.laws.stats.detected_cheats == 1 || strict > 0.82 && s.units > 5. {
                let product = match s.good {
                    Good::Grain => "tahıl",
                    Good::Flour => "un",
                    Good::Fish => "balık",
                    _ => "ekmek",
                };
                self.chronicle.record_with_reason(
                    self.day,
                    vec![s.buyer, s.seller],
                    format!("{}, {} adlı satıcıdan aldığı ürünün ({product}) eksik tartıldığını kullanınca fark etti.", self.name(s.buyer), self.name(s.seller)),
                    cheat_reason,
                );
            }
            false
        });
        self.laws.shortfalls = pending;
        let had_betrayal = !betrayed.is_empty();
        for (b, seller) in betrayed {
            self.apply_personality_shock(b, ShockKind::Betrayal);
            self.ripple_friend_distrust(b, seller, 0.14);
        }
        for s_idx in shamed {
            self.apply_personality_shock(s_idx, ShockKind::PublicShame);
        }
        if had_betrayal {
            self.check_estrangements();
        }
        // O1: Art arda dürüst ticaret deneyimleri "adil muamele" (FairTreatment) olumlu kişilik izi bırakır.
        let mut fair_recipients = Vec::new();
        for (idx, p) in self.people.iter_mut().enumerate() {
            if p.law.honest_trade_streak >= 45 {
                p.law.honest_trade_streak = 0;
                fair_recipients.push(idx);
            }
        }
        for idx in fair_recipients {
            self.apply_personality_shock(idx, ShockKind::FairTreatment);
        }
    }

    pub(in crate::sim) fn household_risk(&self, home: usize) -> (u64, bool) {
        let debt = self
            .laws
            .debts
            .iter()
            .filter(|d| {
                self.index(d.borrower)
                    .is_some_and(|i| self.people[i].home == home)
            })
            .map(|d| d.balance)
            .sum();
        let bad_credit = self
            .people
            .iter()
            .any(|p| p.home == home && p.law.defaults > 0 && p.law.reputation < -0.25);
        (debt, bad_credit)
    }

    pub(in crate::sim) fn loans(&mut self, reps: &[Option<usize>]) {
        if !self.laws.switches.loans {
            return;
        }
        for b in reps.iter().flatten().copied() {
            let p = &self.people[b];
            let h = &self.homes[p.home];
            if h.stock.food() >= h.members as f32 * 1.4
                || h.coins + p.coins >= 170 * h.members as u64
                || self.household_risk(p.home).0 > 0
            {
                continue;
            }
            let projected = (h.wage * 100. * 18.) as u64;
            let liquid = (h.coins + p.coins).saturating_sub(65 * h.members as u64);
            let principal = (110 * h.members as u64).min((liquid + projected) * 4 / 5);
            if principal < 100 {
                continue;
            }
            let collateral = (principal / 5).min(p.coins.saturating_sub(75));
            let Some((j, rate, min, max)) = self
                .people
                .iter()
                .enumerate()
                .filter_map(|(j, q)| {
                    if q.home == p.home
                        || q.coins < 1200 + principal
                        || q.confined(self.day, self.laws.stats.quarantine)
                        || p.attitude(q.id) < 0.18
                    {
                        return None;
                    }
                    let (trust, _, _) = self.power.effective_first_trust(
                        self.laws.switches.power_family_reputation,
                        q.id,
                        p.id,
                        p.lineage_id,
                        q.attitude(p.id),
                    );
                    if trust < 0.20 || p.law.defaults >= 3 {
                        return None;
                    }
                    let min = (0.14 - 0.11 * trust - 0.04 * q.personality.generosity
                        + 0.035 * f32::from(p.law.defaults)
                        - 0.20 * collateral as f32 / principal as f32)
                        .max(0.02);
                    let max =
                        0.035 + 0.15 * p.needs.hunger + 0.07 * (1. - p.personality.patience);
                    (min <= max
                        && trust + 0.39 * q.personality.generosity
                            + 0.16 * q.personality.patience
                            > 0.58)
                        .then_some((j, (min + max) * 0.5, min, max))
                })
                .max_by(|&(a, x, _, _), &(z, y, _, _)| {
                    (p.attitude(self.people[a].id) - 2. * x)
                        .total_cmp(&(p.attitude(self.people[z].id) - 2. * y))
                })
            else {
                continue;
            };
            let (bid, bhome) = (p.id, p.home);
            let lender_id = self.people[j].id;
            let lender_home = self.people[j].home;
            let lender_trust = self.people[j].attitude(bid);
            // Borç verenin hane botu: ver/verme + faiz (binde baz puan döner).
            let loan_answer = {
                let town = self.town_public();
                let mut ctx = BotCtx {
                    bots: &self.bots,
                    bot_of: &self.bot_of_home,
                    errors: &mut self.bot_errors,
                    town,
                    prices: self.economy.base_prices_7(),
                    seed: self.seed,
                    day: self.day,
                    season: self.season,
                    weather: self.weather as u8,
                };
                consult(
                    &mut ctx,
                    DecisionKind::LoanOffer as u32,
                    &mut self.people[j],
                    &mut self.homes[lender_home],
                    |io| {
                        io.payload_u[0] = bid;
                        io.payload_f[0] = principal as f32;
                        io.payload_f[1] = min;
                        io.payload_f[2] = max;
                        io.payload_f[3] = lender_trust;
                    },
                )
            };
            let mut rate = rate;
            if let Some((give, bps)) = loan_answer {
                if give == 0 {
                    continue;
                }
                rate = (bps as f32 / 10_000.).clamp(min, max);
            }
            let (borrower, lender, home) = (bid, lender_id, bhome);
            self.people[j].coins -= principal;
            self.people[b].coins -= collateral;
            self.homes[home].coins += principal;
            self.laws.debts.push(Debt {
                borrower,
                lender,
                principal,
                balance: principal + (principal as f32 * rate).round() as u64,
                rate,
                due: self.day + 18,
                collateral,
            });
            self.laws.stats.loans += 1;
            self.people[b].remember(self.day, lender, Interaction::Loan, 0.12);
            self.people[b].needs.status = (self.people[b].needs.status - 0.05).max(0.);
            self.people[j].remember(self.day, borrower, Interaction::Loan, 0.);
            if self.laws.switches.causal_trace {
                let bhunger = self.people[b].needs.hunger;
                let food_gap = (1.0
                    - self.homes[home].stock.food() / (self.homes[home].members.max(1) as f32 * 1.4))
                    .clamp(0.0, 1.0);
                let cash_gap = (1.0
                    - (self.homes[home].coins + self.people[b].coins) as f32
                        / (170.0 * self.homes[home].members.max(1) as f32))
                    .clamp(0.0, 1.0);
                let b_trust = self.people[b].attitude(lender).max(0.0);
                let b_trace = build_trace(
                    self.day,
                    CausalKind::Loan,
                    "Borç aldı",
                    &[
                        ("ambar gıda darlığı", food_gap * 0.45),
                        ("nakit yetersizliği", cash_gap * 0.40),
                        ("açlık baskısı", bhunger * 0.35),
                        ("alacaklıya güveni", b_trust * 0.30),
                    ],
                );
                self.people[b].law.push_decision(b_trace);
                let l_gen = self.people[j].personality.generosity;
                let l_pat = self.people[j].personality.patience;
                let l_trace = build_trace(
                    self.day,
                    CausalKind::Loan,
                    "Borç verdi",
                    &[
                        ("borçluya güveni", lender_trust.max(0.0)),
                        ("cömertlik", 0.39 * l_gen),
                        ("faiz getirisi", rate * 2.0),
                        ("sabır ve teminat", 0.16 * l_pat + 0.20 * collateral as f32 / principal.max(1) as f32),
                    ],
                );
                self.people[j].law.push_decision(l_trace);
            }
            let (idb, idj) = (self.people[b].id, self.people[j].id);
            self.people[b].signal_to(self.tick, Bubble::Debt, idj);
            self.people[j].signal_to(self.tick, Bubble::Debt, idb);
        }
    }
    pub(in crate::sim) fn settle_debts(&mut self) {
        for d in std::mem::take(&mut self.laws.debts) {
            let lender = self.index(d.lender);
            let borrower = self.index(d.borrower);
            if lender.is_none() {
                if let Some(i) = borrower {
                    self.people[i].coins += d.collateral;
                } else {
                    self.treasury += d.collateral;
                }
                continue;
            }
            let j = lender.unwrap();
            if d.due > self.day && self.index(d.borrower).is_some() {
                self.laws.debts.push(d);
                continue;
            }
            if let Some(i) = borrower {
                let home = self.people[i].home;
                let (balance, rate, collateral) = (d.balance, d.rate, d.collateral);
                // Borçlunun hane botu: öde (1) / kaç (0). Gücü yetmezse yasa uygulanır.
                let repay = {
                    let town = self.town_public();
                    let mut ctx = BotCtx {
                        bots: &self.bots,
                        bot_of: &self.bot_of_home,
                        errors: &mut self.bot_errors,
                        town,
                        prices: self.economy.base_prices_7(),
                        seed: self.seed,
                        day: self.day,
                        season: self.season,
                        weather: self.weather as u8,
                    };
                    let lender = d.lender;
                    consult(
                        &mut ctx,
                        DecisionKind::LoanRepay as u32,
                        &mut self.people[i],
                        &mut self.homes[home],
                        |io| {
                            io.payload_u[0] = lender;
                            io.payload_f[0] = balance as f32;
                            io.payload_f[1] = rate;
                            io.payload_f[2] = collateral as f32;
                        },
                    )
                };
                let p = &self.people[i];
                let pay = p.personality.honesty
                    + 0.28 * p.attitude(d.lender)
                    + 0.22 * p.personality.patience
                    + 0.10 * p.personality.devotion
                    + 0.12 * self.laws.stats.penalty
                    - 0.45 * p.needs.hunger;
                let home = p.home;
                let surplus = self.homes[home]
                    .coins
                    .saturating_sub(35 * self.homes[home].members as u64);
                let remaining = d.balance - d.collateral;
                let afford = p.coins + surplus >= remaining;
                let will_pay = match repay {
                    Some((1, _)) => afford,
                    Some(_) => false,
                    None => afford && pay >= 0.22,
                };
                if will_pay {
                    let own = p.coins.min(remaining);
                    self.people[i].coins -= own;
                    self.homes[home].coins -= remaining - own;
                    self.people[j].coins += d.balance;
                    self.people[j].remember(self.day, d.borrower, Interaction::Repaid, 0.20);
                    self.power.record_direct_experience(d.lender, d.borrower, self.day);
                    self.power.record_direct_experience(d.borrower, d.lender, self.day);
                    let (b_lid, b_sur) = (self.people[i].lineage_id, self.people[i].surname);
                    let ev_id = self.power.alloc_event_id();
                    self.record_lineage_rep_event(ev_id, b_lid, b_sur, 0.08);
                    self.people[i].needs.status = (self.people[i].needs.status + 0.08).min(1.);
                    self.people[j].needs.safety = (self.people[j].needs.safety + 0.06).min(1.);
                    self.people[i].signal_to(self.tick, Bubble::Debt, d.lender);
                    // O1: Borcun zamanında ödenmesi alacaklıda adil muamele (FairTreatment) olumlu izi bırakır.
                    self.apply_personality_shock(j, ShockKind::FairTreatment);
                    continue;
                }
                let default_reason = if self.laws.switches.causal_trace {
                    let b_hunger = self.people[i].needs.hunger;
                    let avail = self.people[i].coins + surplus;
                    let low_cash = if afford {
                        0.0
                    } else {
                        let gap = (remaining.saturating_sub(avail) as f32 / remaining.max(1) as f32)
                            .clamp(0.15, 1.0);
                        0.70 * gap
                    };
                    let low_honesty = (0.60 - self.people[i].personality.honesty).max(0.0);
                    let low_trust = (0.30 - self.people[i].attitude(d.lender)).max(0.0);
                    let low_patience = (0.50 - self.people[i].personality.patience).max(0.0) * 0.22;
                    let tr = build_trace(
                        self.day,
                        CausalKind::Loan,
                        "Borcunu ödemedi",
                        &[
                            ("nakit yetersizliği", low_cash),
                            ("açlık baskısı", 0.45 * b_hunger),
                            ("düşük söz bağlılığı", low_honesty),
                            ("alacaklıya düşük güven", low_trust),
                            ("sabır darlığı", low_patience),
                        ],
                    );
                    let phrase = tr.factors_phrase();
                    self.people[i].law.push_decision(tr);
                    Some(phrase)
                } else {
                    None
                };
                self.people[i].law.reputation = (self.people[i].law.reputation - 0.18).max(-1.);
                self.people[i].law.defaults = self.people[i].law.defaults.saturating_add(1);
                self.people[i].needs.status = (self.people[i].needs.status - 0.22).max(0.);
                self.people[i].needs.safety = (self.people[i].needs.safety - 0.10).max(0.);
                self.people[i].signal_to(self.tick, Bubble::Debt, d.lender);
                self.laws.home_default[home] += 1;
                if self.laws.switches.shame_guilt {
                    self.people[i].law.shame = (self.people[i].law.shame + 0.30).min(1.0);
                }
                let change = -1. - self.people[j].attitude(d.borrower);
                self.people[j].remember(self.day, d.borrower, Interaction::Default, change);
                self.people[j].needs.safety = (self.people[j].needs.safety - 0.12).max(0.);
                self.people[j].signal(self.tick, Bubble::Angry);
                self.apply_personality_shock(j, ShockKind::Betrayal);
                self.laws.stats.defaults += 1;
                self.people[j].coins += d.collateral;
                let seized = self.seize_for_debt(i, j, d.balance - d.collateral);
                self.laws.complaints.push(Complaint::Debt(
                    d.borrower,
                    d.lender,
                    d.balance - d.collateral - seized,
                ));
                self.chronicle.record_with_reason(
                    self.day,
                    vec![d.borrower, d.lender],
                    format!(
                        "{} borcunu ödemedi, {} meclise başvurdu.",
                        self.name(d.borrower),
                        self.name(d.lender)
                    ),
                    default_reason,
                );
                self.check_estrangements();
                continue;
            }
            // Borçlu vadeden önce ölmüşse kasıtlı temerrüt sayılmaz; teminat alacaklıya döner.
            self.people[j].coins += d.collateral;
            if self.burials.iter().any(|b| b.person == d.borrower) {
                continue;
            }
            let change = -1. - self.people[j].attitude(d.borrower);
            self.people[j].remember(self.day, d.borrower, Interaction::Default, change);
            self.people[j].needs.safety = (self.people[j].needs.safety - 0.12).max(0.);
            self.people[j].signal_to(self.tick, Bubble::Angry, d.borrower);
            self.apply_personality_shock(j, ShockKind::Betrayal);
            self.laws.stats.defaults += 1;
            self.laws.complaints.push(Complaint::Debt(
                d.borrower,
                d.lender,
                d.balance - d.collateral,
            ));
            self.chronicle.record_actors(
                self.day,
                vec![d.borrower, d.lender],
                format!(
                    "{} borcunu ödemedi, {} meclise başvurdu.",
                    self.name(d.borrower),
                    self.name(d.lender)
                ),
            );
            self.check_estrangements();
        }
    }

    pub(in crate::sim) fn gifts(&mut self) {
        if !self.laws.switches.gifts {
            return;
        }
        let shame_guilt = self.laws.switches.shame_guilt;
        let reps = self.representatives(false);
        let mut available: Vec<f32> = self.homes.iter().map(|h| h.stock.food()).collect();
        for (home, rep) in reps.iter().enumerate() {
            let Some(i) = *rep else {
                continue;
            };
            let n = self.homes[home].members as f32;
            if available[home] >= n * 0.96 {
                continue;
            }
            let recipient = &self.people[i];
            let mut declined = Vec::new();
            let donor = reps.iter().flatten().copied().filter_map(|j| {
                let p = &self.people[j];
                if p.home == home || available[p.home] <= self.homes[p.home].members as f32 * 3.2 { return None; }
                let kin = p.parents.is_some_and(|a| a.contains(&recipient.id)) || p.children.contains(&recipient.id)
                    || matches!((p.parents, recipient.parents), (Some(a), Some(b)) if a.iter().any(|id| b.contains(id)));
                let distance = self.distance(self.home_door(home), self.home_door(p.home));
                if !kin && distance > 25 { return None; }
                let reciprocity = p.memory.iter().rev().any(|m| m.other == recipient.id && matches!(m.kind, Interaction::Gift) && self.day - m.day < 30);
                // Çoklu faktörlü yardım kararı: kişilik + ilişki + akrabalık + alıcının açlığı + vericinin güvende hissetmesi + suçluluk telafisi.
                // Kıskançlık sert engel değildir; zor günde cömertlik ve acıma kıskançlığı aşabilir.
                let envy_drag = if p.law.jealous_target(self.day) == Some(recipient.id) {
                    0.14
                } else {
                    0.0
                };
                let guilt_reparative = if shame_guilt { 0.26 * p.law.guilt } else { 0.0 };
                let score = 0.80 * p.personality.generosity
                    + 0.14 * p.personality.agreeableness
                    + 0.08 * p.personality.devotion
                    + p.law.habit.generosity
                    + 0.32 * p.attitude(recipient.id)
                    + 0.20 * recipient.needs.hunger
                    + guilt_reparative
                    - 0.16 * (0.50 - p.needs.safety).max(0.)
                    - envy_drag
                    + if kin { 0.24 } else { 0. }
                    + if reciprocity { 0.22 } else { 0. }
                    - f32::from(distance) * 0.006;
                // C2: yerleşik "aç komşuya yardım" beklentisi cömertlik primidir.
                let sens = (0.40 * p.personality.agreeableness
                    + 0.30 * p.personality.devotion
                    + 0.30 * (0.55 - p.needs.belonging).max(0.0))
                .clamp(0.0, 1.0);
                let score = score
                    + self.culture_norm_bonus(super::NORM_HELP, true, sens);
                if score > 0.61 {
                    Some((j, score, reciprocity, kin, distance))
                } else {
                    declined.push(j);
                    None
                }
            }).max_by(|a, b| a.1.total_cmp(&b.1));
            for d in declined {
                self.people[d].law.gifts_declined = self.people[d].law.gifts_declined.saturating_add(1);
            }
            let Some((j, _, reciprocal, kin, dist)) = donor else {
                continue;
            };
            // Vericinin hane botu: ver/verme + miktar (yiyecek birimi %1).
            let need = (n * 0.59 - available[home]).max(0.);
            let needy = self.people[i].id;
            let gift_answer = {
                let town = self.town_public();
                let mut ctx = BotCtx {
                    bots: &self.bots,
                    bot_of: &self.bot_of_home,
                    errors: &mut self.bot_errors,
                    town,
                    prices: self.economy.base_prices_7(),
                    seed: self.seed,
                    day: self.day,
                    season: self.season,
                    weather: self.weather as u8,
                };
                let dh = self.people[j].home;
                consult(
                    &mut ctx,
                    DecisionKind::Gift as u32,
                    &mut self.people[j],
                    &mut self.homes[dh],
                    |io| {
                        io.payload_u[0] = needy;
                        io.payload_f[0] = need;
                    },
                )
            };
            let mut target = n * 0.59;
            if let Some((give, amount)) = gift_answer {
                if give == 0 {
                    continue;
                }
                target = (amount as f32 / 100.).clamp(0., n * 0.59);
                if target <= 0.01 {
                    continue;
                }
            }
            let h = self.people[j].home;
            let mut delivered = 0.;
            for (good, kcal) in [
                (Good::Milk, 0.75),
                (Good::Fish, 1.),
                (Good::Meat, 1.10),
                    (Good::Egg, 0.90),
                (Good::Bread, 1.),
                (Good::CuredMeat, 1.25),
                (Good::Flour, 0.70),
                (Good::Grain, 0.65),
            ] {
                let amount = self.homes[h]
                    .stock
                    .take(good, (target - delivered) / kcal);
                self.homes[home].stock[good] += amount;
                delivered += amount * kcal;
            }
            available[h] -= delivered;
            available[home] += delivered;
            self.laws.stats.gifts += 1;
            self.laws.home_gift[self.people[j].home] += 1;
            self.people[j].law.gifts_given = self.people[j].law.gifts_given.saturating_add(1);
            let (rid, did) = (self.people[i].id, self.people[j].id);
            // C3: gerçekleşen yardım fiilî temastır; güçlü bağdan gelen yardım kayırmadır.
            if self.laws.switches.culture_networks {
                if self
                    .laws
                    .culture
                    .ties
                    .get(&(did, rid))
                    .copied()
                    .unwrap_or(0.0)
                    > 0.3
                {
                    self.laws.culture.stats.kin_help_n += 1;
                }
                self.culture_record_contact(did, rid);
                self.culture_record_contact(rid, did);
            }
            if self.people[j].law.ever_jealous {
                self.people[j].law.ever_helped_while_jealous = true;
            }
            if self.people[j].law.jealous_target(self.day) == Some(rid)
                || self.people[j].law.last_jealous_target == Some(rid)
            {
                self.people[j].law.ever_helped_envied_target = true;
                if self.people[j].law.jealous_target(self.day) == Some(rid) {
                    self.people[j].law.jealous_of = None;
                }
            }
            let kind = if reciprocal {
                Interaction::ReturnedGift
            } else {
                Interaction::Gift
            };
            let urgent_help = self.people[i].needs.hunger > 0.35 || available[home] - delivered < n * 0.65;
            self.people[i].remember(self.day, did, kind, 0.12);
            self.people[i].needs.belonging = (self.people[i].needs.belonging + 0.14).min(1.);
            self.people[i].needs.safety = (self.people[i].needs.safety + 0.10).min(1.);
            // Yalnız alanın hafızasına karşılık bekleyen iyilik kaydedilir.
            self.people[j].remember(self.day, rid, Interaction::Company, 0.02);
            self.people[j].needs.status = (self.people[j].needs.status + 0.08).min(1.);
            self.people[j].needs.meaning = (self.people[j].needs.meaning + 0.08).min(1.);
            self.people[j].needs.belonging = (self.people[j].needs.belonging + 0.08).min(1.);
            if reciprocal {
                if let Some(m) = self.people[j]
                    .memory
                    .iter_mut()
                    .rev()
                    .find(|m| m.other == rid && matches!(m.kind, Interaction::Gift))
                {
                    m.kind = Interaction::ReturnedGift;
                }
            }
            self.people[j].law.reputation = (self.people[j].law.reputation + 0.0015).min(1.);
            let donor_id_g1 = self.people[j].id;
            let recip_id_g1 = self.people[i].id;
            let help_ev = self.power.alloc_event_id();
            self.record_prestige_evidence(
                help_ev,
                recip_id_g1,
                donor_id_g1,
                crate::power::PrestigeDomain::Service,
                1.0,
                0.55,
            );
            let donor_guilt = self.people[j].law.guilt;
            if shame_guilt && donor_guilt > 0.02 {
                self.people[j].law.guilt = (donor_guilt - 0.32).max(0.0);
                self.people[j].needs.meaning = (self.people[j].needs.meaning + 0.08).min(1.0);
            }
            if self.laws.switches.causal_trace {
                let d_gen = self.people[j].personality.generosity;
                let d_trust = self.people[j].attitude(rid).max(0.0);
                let r_hunger = self.people[i].needs.hunger;
                let neighbor_prox = if dist <= 18 { 0.16 } else { 0.0 };
                let tr = build_trace(
                    self.day,
                    CausalKind::Help,
                    "Yiyecek yardımı verdi",
                    &[
                        ("cömertlik", 0.55 * d_gen),
                        ("komşunun açlığı", 0.30 * r_hunger + 0.12),
                        ("güven bağı", 0.32 * d_trust),
                        ("akrabalık", if kin { 0.24 } else { 0.0 }),
                        ("karşılıklı vefa", if reciprocal { 0.22 } else { 0.0 }),
                        ("vicdan telafisi", if shame_guilt { 0.30 * donor_guilt } else { 0.0 }),
                        ("yakın komşuluk", neighbor_prox),
                    ],
                );
                self.people[j].law.push_decision(tr);
            }
            let (idi, idj) = (self.people[i].id, self.people[j].id);
            self.people[i].signal_to(self.tick, Bubble::Gift, idj);
            self.people[j].signal_to(self.tick, Bubble::Gift, idi);
            if urgent_help {
                self.apply_personality_shock(i, ShockKind::LifesavingHelp);
            }
        }
    }

    pub(in crate::sim) fn company(&mut self, venue: Tile, activity: Activity) {
        // Yayılım nedeniyle pazar halkaları ve meyhane önündeki kişiler mekân çevresinde toplanır.
        let radius = if venue == self.tavern { 5 } else { 9 };
        let crowd: Vec<_> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.activity == activity && self.distance(p.tile, venue) <= radius)
            .map(|(i, _)| i)
            .collect();
        let len = crowd.len();
        if len < 2 {
            return;
        }
        let jump = 1 + (self.day as usize / 3) % (len - 1);
        let mut false_gossip_victims: Vec<(usize, u32)> = Vec::new();
        let mut slanderers_shamed: Vec<usize> = Vec::new();
        let mut justice_witnesses: Vec<usize> = Vec::new();
        let gossip_on = self.laws.switches.gossip;
        let shame_on = self.laws.switches.shame_guilt;
        for (k, &i) in crowd.iter().enumerate() {
            let j = crowd[(k + jump) % len];
            let (own, speaker) = (self.people[i].id, self.people[j].id);
            // Küs olan iki kişi birbiriyle sohbet etmez.
            if self.people[i].law.is_estranged(speaker) {
                continue;
            }
            if gossip_on {
            let has_clerk = self.active_clerk_index().is_some();
            let rumor_window = if has_clerk { 20 } else { 8 };
            let mut checked = Vec::new();
            self.people[i].law.rumors.retain(|r| {
                if (r.1 == speaker || has_clerk) && r.2 + rumor_window >= self.day {
                    checked.push(*r);
                    false
                } else {
                    r.2 + rumor_window >= self.day
                }
            });
            for (source, target, day, effect) in checked {
                // Meydandaki satış kaydı (ve kâtip defteri), anlatılan alışverişin olup olmadığını doğrular.
                if !self.laws.receipts.contains(&(source, target, day))
                    && self.index(source).is_some()
                {
                    if has_clerk {
                        self.laws.services.clerk_catches_total += 1;
                        justice_witnesses.push(i);
                    }
                    let p = &mut self.people[i];
                    p.remember(self.day, target, Interaction::Gossip, -effect);
                    p.remember(self.day, source, Interaction::FalseGossip, -1.2);
                    p.signal_to(self.tick, Bubble::Lie, source);
                    false_gossip_victims.push((i, source));
                    let s = self.index(source).unwrap();
                    self.people[s].law.reputation = (self.people[s].law.reputation - 0.12).max(-1.);
                    self.people[s].needs.status = (self.people[s].needs.status - 0.15).max(0.);
                    if shame_on {
                        self.people[s].law.shame = (self.people[s].law.shame + 0.32).min(1.0);
                        slanderers_shamed.push(s);
                    }
                }
            }
            }
            let affinity = 1.
                - 0.65 * (self.people[i].personality.sociability - self.people[j].personality.sociability).abs()
                - 0.35 * (self.people[i].personality.agreeableness - self.people[j].personality.agreeableness).abs();
            let report = self.people[j]
                .memory
                .iter()
                .rev()
                .filter(|m| m.other != own && m.other != speaker && self.index(m.other).is_some())
                .filter_map(|m| {
                    let val: f32 = match m.kind {
                        Interaction::ShortWeight
                        | Interaction::Default
                        | Interaction::Theft
                        | Interaction::Embezzlement
                        | Interaction::FalseGossip => -0.26,
                        Interaction::Gift | Interaction::ReturnedGift | Interaction::Repaid => 0.13,
                        Interaction::Trade => 0.035,
                        _ => return None,
                    };
                    let receipt = self.people[j]
                        .law
                        .last_short_weight
                        .filter(|(id, day)| {
                            *id == m.other
                                && *day + 3 >= self.day
                                && matches!(m.kind, Interaction::ShortWeight)
                        })
                        .map(|(_, day)| day);
                    (self.day - m.day < 20).then_some((m.other, val, receipt))
                })
                .max_by(|a, b| a.1.abs().total_cmp(&b.1.abs()).then(a.2.cmp(&b.2)));
            let jealous_rival = self.people[j]
                .law
                .jealous_target(self.day)
                .filter(|&id| id != own && self.index(id).is_some());
            let rival = jealous_rival.or_else(|| {
                self.people[j]
                    .trust
                    .iter()
                    .find(|&(id, v)| *id != own && *v < -0.25 && self.index(*id).is_some())
                    .map(|(&id, _)| id)
            });
            // Anlatanın hane botu: anlat (1) / sus (0) / yalan (2). Yoksa motor.
            let truth = report;
            let bot_says = truth
                .map(|(third, val, _)| {
                    let listener = self.people[i].id;
                    let town = self.town_public();
                    let mut ctx = BotCtx {
                        bots: &self.bots,
                        bot_of: &self.bot_of_home,
                        errors: &mut self.bot_errors,
                        town,
                        prices: self.economy.base_prices_7(),
                        seed: self.seed,
                        day: self.day,
                        season: self.season,
                        weather: self.weather as u8,
                    };
                    let jh = self.people[j].home;
                    consult(
                        &mut ctx,
                        DecisionKind::Gossip as u32,
                        &mut self.people[j],
                        &mut self.homes[jh],
                        |io| {
                            io.payload_u[0] = third;
                            io.payload_u[1] = listener;
                            io.payload_f[0] = val;
                        },
                    )
                    .map(|(v, _)| v)
                })
                .unwrap_or(None);
            let report = match bot_says {
                Some(0) => None,
                Some(2) => truth.map(|(t, v, _)| (t, -v, Some(self.day.saturating_sub(1)))),
                Some(_) => truth,
                None => {
                    let j_person = &mut self.people[j];
                    let envy_push = if jealous_rival.is_some() {
                        0.12 + 0.14 * j_person.personality.ambition
                    } else {
                        0.0
                    };
                    let false_report = rival.filter(|_| {
                        self.day > 0
                            && j_person.law.rng.unit()
                                < (0.27 * j_person.personality.grudges
                                    + envy_push
                                    - 0.42 * j_person.personality.honesty
                                    - 0.14 * j_person.personality.agreeableness
                                    + j_person.law.habit.cheating)
                                    .max(0.)
                    });
                    false_report
                        .map(|id| (id, -0.26, Some(self.day.saturating_sub(1))))
                        .or(truth)
                }
            };
            let p = &mut self.people[i];
            if activity == Activity::Socializing {
                let friend_warmth = if p.attitude(speaker) > 0.20 { 0.12 } else { 0.06 };
                p.remember(
                    self.day,
                    speaker,
                    Interaction::Company,
                    0.024 + 0.034 * affinity,
                );
                p.needs.social = (p.needs.social + 0.38).min(1.);
                p.needs.fun = (p.needs.fun + 0.17).min(1.);
                p.needs.belonging = (p.needs.belonging + friend_warmth).min(1.);
                p.law.work_streak = 0;
            } else if activity == Activity::Trading {
                p.needs.fun = (p.needs.fun + 0.05).min(1.);
            }
            if gossip_on {
                if let Some((third, val, claim_day)) = report {
                    let effect = val * p.attitude(speaker).max(0.);
                    if effect.abs() > 0.004 {
                        let old = p.attitude(third);
                        p.remember(self.day, third, Interaction::Gossip, effect);
                        p.signal_to(self.tick, Bubble::Gossip, speaker);
                        // Gerçek ve uydurma eksik tartı anlatıları aynı şekilde denetlenir.
                        if let Some(day) = claim_day.filter(|_| p.law.rumors.len() < 32) {
                            p.law
                                .rumors
                                .push_back((speaker, third, day, p.attitude(third) - old));
                        }
                    }
                }
            }
        }
        let had_slander = !false_gossip_victims.is_empty();
        for (v, source) in false_gossip_victims {
            self.apply_personality_shock(v, ShockKind::Betrayal);
            self.ripple_friend_distrust(v, source, 0.14);
        }
        for s in slanderers_shamed {
            self.apply_personality_shock(s, ShockKind::PublicShame);
        }
        for w in justice_witnesses {
            self.apply_personality_shock(w, ShockKind::JusticeWitnessed);
        }
        if had_slander {
            self.check_estrangements();
        }
        if activity != Activity::Socializing {
            return;
        }
        for &i in &crowd {
            let p = &self.people[i];
            if !(15. ..24.).contains(&p.age()) {
                continue;
            }
            let mentor = crowd
                .iter()
                .copied()
                .filter(|&j| {
                    let q = &self.people[j];
                    q.age() >= 25. && q.job != Job::Rest && p.attitude(q.id) > 0.08
                })
                .max_by(|&a, &b| {
                    let success =
                        |q: &Person| (q.coins as f32 / 9000.).ln_1p() + q.law.reputation * 0.85;
                    success(&self.people[a]).total_cmp(&success(&self.people[b]))
                });
            if let Some(j) = mentor {
                let q = &self.people[j];
                let (job, cheating, generosity) = (
                    q.job as usize,
                    (0.45 - q.personality.honesty) * 0.39 + q.law.habit.cheating * 0.52,
                    (q.personality.generosity - 0.5) * 0.32 + q.law.habit.generosity * 0.45,
                );
                self.people[j].needs.meaning = (self.people[j].needs.meaning + 0.06).min(1.);
                self.people[j].needs.status = (self.people[j].needs.status + 0.04).min(1.);
                let p = &mut self.people[i];
                let learn = 0.75 + 0.50 * p.personality.curiosity;
                p.habit[job] = (p.habit[job] + 0.014 * learn).min(0.20);
                p.law.habit.cheating +=
                    0.028 * (cheating.clamp(-0.22, 0.22) - p.law.habit.cheating);
                p.law.habit.generosity +=
                    0.028 * (generosity.clamp(-0.20, 0.20) - p.law.habit.generosity);
            }
        }
    }
}

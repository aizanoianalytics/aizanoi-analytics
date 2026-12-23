use super::*;
use crate::sim::causal::{build_trace, CausalKind};
use crate::sim::personality::ShockKind;

fn visibility(light: f32, distance: u16, awake: bool) -> f32 {
    if !awake || distance > 8 {
        return 0.;
    }
    (0.12 + 0.73 * light) / (1. + f32::from(distance) * 0.65)
}

/// Sayıdan sonra doğal Türkçe "ile" eki ("31'iyle", "24'üyle", "40'ıyla", "50'siyle").
/// Seçim vaadinin kronikte okunur hâli: sayılar yerine kelimeler.
pub(crate) fn platform_words(tax: f32, penalty: f32, conservation: f32) -> String {
    let ceza = if penalty < 0.38 {
        "suça hoşgörülü"
    } else if penalty < 0.56 {
        "suça ölçülü ceza"
    } else {
        "suça sert ceza"
    };
    let doga = if conservation < 0.40 {
        "orman ve av serbest"
    } else if conservation < 0.58 {
        "ormanda ölçülü kesim"
    } else {
        "ormanı koruma"
    };
    let destek = if tax >= 0.045 {
        ", dar gelirliye kamu desteği"
    } else if tax <= 0.015 {
        ", hafif vergi ve serbest piyasa"
    } else {
        ""
    };
    format!("vergi %{:.0}, {ceza}, {doga}{destek}", (tax * 100.).round())
}

fn ile_ek(n: usize) -> &'static str {
    match n % 10 {
        1 | 5 | 8 => "'iyle",
        2 | 7 => "'siyle",
        3 | 4 => "'üyle",
        6 => "'sıyla",
        9 => "'uyla",
        0 => match n % 100 {
            10 | 30 => "'uyla",
            20 | 50 => "'siyle",
            40 | 60 | 90 => "'ıyla",
            70 | 80 => "'iyle",
            _ => "'üyle",
        },
        _ => "'iyle",
    }
}

impl Sim {
    pub(in crate::sim) fn open_day(&mut self) {
        self.settle_debts();
        self.step_property_daily();
        self.step_power_daily();
        if self.laws.switches.politics && self.day.is_multiple_of(u64::from(DAYS_PER_YEAR)) {
            self.elect();
            // Yeni muhtar elindeki kamu kadrosunu hemen bırakır (haftalık denetimi beklemez).
            self.review_service_posts();
            self.public_goods();
        }
        if self.day.is_multiple_of(u64::from(DAYS_PER_YEAR)) {
            self.record_year();
        }
        if self.day > 0 && self.day.is_multiple_of(u64::from(DAYS_PER_YEAR)) {
            self.step_property_yearly();
            self.step_region_yearly();
            self.update_labor_day_ref();
        }
        for (k, level) in [self.economy.forest.level(), self.economy.fish.level()]
            .into_iter()
            .enumerate()
        {
            // Azalan av/odun, geçimini kaynağa bağlayan haneler arasında şikâyet biriktirir.
            let users = self
                .people
                .iter()
                .filter(|p| p.job == [Job::Wood, Job::Fish][k])
                .count();
            self.laws.pressure[k] = (self.laws.pressure[k] * 0.86
                + (0.57 - level).max(0.) * users as f32 * 0.13)
                .min(20.);
        }
        if self.day.is_multiple_of(WEEK) {
            self.step_power_weekly();
            if self.laws.switches.politics {
                self.step_petitions();
                self.council();
            }
            self.step_property_weekly();
            self.step_private_construction_demand();
            if self.laws.switches.politics {
                self.step_protest_and_snap_election();
            }
            if self.laws.switches.festivals {
                self.consider_organic_festival(false);
            }
        }
    }

    fn elect(&mut self) {
        self.elect_with_reason(false);
    }

    pub(super) fn elect_with_reason(&mut self, snap: bool) {
        let reserve = (self.treasury + self.laws.stats.treasury_cents) as f32;
        let tax_pressure =
            ((reserve / (450. * self.people.len().max(1) as f32) - 1.) * 0.035).clamp(0., 0.065);
        let eligible_adults: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.age() >= 18. && !p.confined(self.day, self.laws.stats.quarantine))
            .map(|(i, _)| i)
            .collect();
        if eligible_adults.is_empty() {
            return;
        }

        // 1. Aday olma eşiği: yaş, itibar, hırs, sosyallik, servet ve mevcut muhtarlık.
        let prev_mayor = self.laws.stats.mayor_id;
        let score_candidate = |i: usize| -> (usize, Platform, f32) {
            let p = &self.people[i];
            let wealth = (p.coins as f32 / 10000.).min(1.6);
            let incumbent = if prev_mayor == Some(p.id) && p.law.reputation >= -0.05 {
                0.05
            } else {
                0.0
            };
            // Kasabadaki görünür destek: kendisine güvenen yetişkin oranı.
            let supporters = eligible_adults
                .iter()
                .filter(|&&v| v != i && self.people[v].attitude(p.id) > 0.18)
                .count() as f32
                / eligible_adults.len().max(1) as f32;
            let drive = 0.28 * p.personality.ambition
                + 0.20 * p.personality.sociability
                + 0.14 * p.personality.risk
                + 0.12 * p.personality.ambition * (1. - p.needs.status)
                + 0.16 * wealth
                + 0.24 * p.law.reputation.max(-0.2)
                + 0.30 * supporters
                + incumbent;
            let platform = Platform {
                tax: (0.012 + p.personality.generosity * 0.061 - tax_pressure).max(0.),
                // Ceza sertliği: yalnız kin değil, kuralcılık (honesty + devotion) ve güvenlik kaygısı.
                penalty: (0.12
                    + 0.44 * p.personality.grudges
                    + 0.18 * p.personality.honesty
                    + 0.14 * p.personality.devotion
                    + 0.22 * (0.60 - p.needs.safety).max(0.0))
                .clamp(0.10, 0.95),
                conservation: 0.16
                    + 0.36 * p.personality.patience
                    + 0.22 * p.personality.generosity
                    + 0.10 * p.personality.devotion,
            };
            (i, platform, drive)
        };
        let mut raw_candidates: Vec<(usize, Platform, f32)> = eligible_adults
            .iter()
            .copied()
            .filter(|&i| {
                let p = &self.people[i];
                p.age() >= 24.
                    && p.law.jail_until <= self.day
                    && p.needs.hunger <= 0.45
                    && p.law.reputation >= -0.25
            })
            .map(score_candidate)
            .collect();

        // Kıtlık/kış sabahı tüm yetişkinlerin açlığı eşiği aşsa bile kasaba seçimsiz kalmaz.
        if raw_candidates.is_empty() {
            raw_candidates = eligible_adults
                .iter()
                .copied()
                .filter(|&i| self.people[i].age() >= 24. && self.people[i].law.jail_until <= self.day)
                .map(score_candidate)
                .collect();
        }
        if raw_candidates.is_empty() {
            raw_candidates = eligible_adults
                .iter()
                .copied()
                .filter(|&i| self.people[i].law.jail_until <= self.day)
                .map(score_candidate)
                .collect();
        }

        if raw_candidates.is_empty() {
            return;
        }
        raw_candidates.sort_by(|a, b| {
            b.2.total_cmp(&a.2)
                .then(self.people[a.0].id.cmp(&self.people[b.0].id))
        });

        // Aday eşiği: en az 2, en çok 6 ön aday (sonra ittifak/çekilme ile 2–4 ciddi aday).
        let mut shortlist: Vec<(usize, Platform, f32)> = raw_candidates
            .iter()
            .copied()
            .filter(|&(_, _, drive)| drive > 0.56)
            .take(6)
            .collect();
        if shortlist.len() < 3 {
            shortlist = raw_candidates.into_iter().take(3).collect();
        }

        // Hane botları adaylıktan çekilebilir (0 = olma).
        shortlist.retain(|(i, _, _)| {
            let idx = *i;
            let rep = self.people[idx].law.reputation;
            let home = self.people[idx].home;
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
                DecisionKind::Election as u32,
                &mut self.people[idx],
                &mut self.homes[home],
                |io| {
                    io.payload_u[7] = 0;
                    io.payload_f[0] = rep;
                },
            )
            .is_none_or(|(v, _)| v != 0)
        });
        if shortlist.is_empty() {
            return;
        }

        // 2. İttifak / çekilme yasası: programı çok yakın ve güvendiği daha güçlü bir aday varsa
        // zayıf aday çekilir; böylece 2–4 (genellikle 3–4) ciddi aday yarışır, kazanan %35–60 alır.
        let mut final_cands: Vec<(usize, Platform, usize)> = Vec::new();
        for (i, plat, drive) in shortlist {
            let p = &self.people[i];
            let has_stronger_ally = final_cands.iter().any(|&(strong_i, strong_plat, _)| {
                let q = &self.people[strong_i];
                let policy_gap = 6.0 * (plat.tax - strong_plat.tax).abs()
                    + 0.45 * (plat.penalty - strong_plat.penalty).abs()
                    + 0.55 * (plat.conservation - strong_plat.conservation).abs();
                let trust = p.attitude(q.id);
                let willing = 0.5 * p.personality.agreeableness + 0.3 * p.personality.patience
                    - 0.35 * p.personality.ambition;
                policy_gap < 0.14 && trust > 0.08 && willing > 0.16
            });
            if final_cands.len() >= 3 && (has_stronger_ally || final_cands.len() >= 4 && drive < 0.78)
            {
                continue;
            }
            if final_cands.len() >= 4 {
                break;
            }
            final_cands.push((i, plat, 0));
        }
        let mut candidates = final_cands;
        if candidates.is_empty() {
            return;
        }

        // 3. Seçim katılımı yasası: güvenlik kaygısı, anlam, aidiyet, bağlılık ve olağanüstü seçim.
        let candidate_indices: Vec<usize> = candidates.iter().map(|&(i, _, _)| i).collect();
        let eligible_count = eligible_adults.len();
        let mut total_votes = 0usize;
        // G3 karşı-olgusal sayaçlar (aynı kısa liste, program, bot oyu ve seçmen çekimiyle salt okunur!).
        let mut cf_no_patronage: Vec<usize> = vec![0; candidates.len()];
        let mut cf_no_tie: Vec<usize> = vec![0; candidates.len()];
        let mut land_dep_voters = 0u64;
        let mut debt_dep_voters = 0u64;

        for i in eligible_adults {
            let is_candidate = candidate_indices.contains(&i);
            let will_vote = if is_candidate {
                true
            } else {
                let p = &self.people[i];
                let safety_push = 0.20 * (0.60 - p.needs.safety).max(0.0);
                let snap_push = if snap { 0.14 } else { 0.0 };
                let prob = (0.56
                    + 0.15 * p.needs.meaning
                    + 0.14 * p.needs.belonging
                    + 0.10 * p.personality.devotion
                    + 0.08 * p.personality.sociability
                    + safety_push
                    + snap_push
                    - 0.28 * p.needs.hunger)
                    .clamp(0.35, 0.96);
                self.people[i].law.rng.unit() < prob
            };
            if !will_vote {
                continue;
            }
            total_votes += 1;

            let desired = {
                let p = &self.people[i];
                let commons = matches!(p.job, Job::Fish | Job::Wood);
                let shortage =
                    (0.62 - self.economy.fish.level().min(self.economy.forest.level())).max(0.);
                let jealous_tax = if p.law.jealous_target(self.day).is_some() {
                    0.024
                } else {
                    0.0
                };
                Platform {
                    tax: (0.012 + p.personality.generosity * 0.058 + jealous_tax
                        - tax_pressure
                        - if p.coins < 800 { 0.012 } else { 0. })
                    .max(0.),
                    penalty: 0.12
                        + 0.65 * p.personality.grudges
                        + 0.15 * p.personality.honesty
                        + 0.24 * (0.60 - p.needs.safety).max(0.),
                    conservation: 0.38
                        + 0.08 * p.personality.devotion
                        + shortage * 0.6
                        - if commons { 0.17 } else { 0. },
                }
            };
            // Hane botu ilk 6 aday arasından oy verir (pusula sırası).
            let voted = {
                let ids: Vec<u32> = candidates
                    .iter()
                    .take(crate::bot::MAX_CANDIDATES)
                    .map(|(j, _, _)| self.people[*j].id)
                    .collect();
                let n = ids.len();
                let home = self.people[i].home;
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
                    DecisionKind::Election as u32,
                    &mut self.people[i],
                    &mut self.homes[home],
                    |io| {
                        for (k, id) in ids.iter().enumerate() {
                            io.payload_u[k] = *id;
                        }
                        io.payload_u[6] = n as u32;
                        io.payload_u[7] = 1;
                    },
                )
                .and_then(|(v, _)| (v >= 0 && (v as usize) < n).then_some(v as usize))
            };
            if let Some(winner) = voted {
                candidates[winner].2 += 1;
                cf_no_patronage[winner] += 1;
                cf_no_tie[winner] += 1;
            } else {
                let friends = self.close_friends(i);
                let p = &self.people[i];
                let eval_cand = |idx: usize| {
                    let (j, platform, _) = candidates[idx];
                    let q = &self.people[j];
                    let policy = 5.5 * (desired.tax - platform.tax).abs()
                        + 0.42 * (desired.penalty - platform.penalty).abs()
                        + 0.58 * (desired.conservation - platform.conservation).abs();
                    let trust = if i == j { 0.48 } else { p.attitude(q.id) };
                    // Arkadaş klikleri: yakın dostların güvendiği adaya doğal eğilim.
                    let clique = if friends.is_empty() {
                        0.0
                    } else {
                        friends
                            .iter()
                            .map(|&(fi, _, _)| self.people[fi].attitude(q.id))
                            .sum::<f32>()
                            / friends.len() as f32
                            * 0.14
                    };
                    let base = 0.46 * trust + clique + 0.22 * q.law.reputation - policy;
                    let (delta_pat, prestige_svc, _, grat_term, conf_pen, has_land, has_debt) =
                        self.vote_power_terms(i, j);
                    let total = base + delta_pat + prestige_svc;
                    let no_pat = base + prestige_svc;
                    let no_tie = base + prestige_svc + (grat_term - conf_pen).clamp(-0.25, 0.30);
                    (total, no_pat, no_tie, has_land, has_debt,
                        [0.46 * trust, -policy, 0.22 * q.law.reputation, clique, delta_pat, prestige_svc])
                };
                let evals: Vec<_> = (0..candidates.len()).map(eval_cand).collect();
                if evals.iter().any(|e| e.3) {
                    land_dep_voters += 1;
                }
                if evals.iter().any(|e| e.4) {
                    debt_dep_voters += 1;
                }
                let winner = (0..candidates.len())
                    .max_by(|&a, &b| evals[a].0.total_cmp(&evals[b].0))
                    .unwrap();
                let winner_no_pat = (0..candidates.len())
                    .max_by(|&a, &b| evals[a].1.total_cmp(&evals[b].1))
                    .unwrap();
                let winner_no_tie = (0..candidates.len())
                    .max_by(|&a, &b| evals[a].2.total_cmp(&evals[b].2))
                    .unwrap();
                candidates[winner].2 += 1;
                cf_no_patronage[winner_no_pat] += 1;
                cf_no_tie[winner_no_tie] += 1;
                if self.laws.switches.causal_trace {
                    let (cj, _, _) = candidates[winner];
                    let q = &self.people[cj];
                    let alt = (0..candidates.len()).filter(|&k| k != winner)
                        .max_by(|&a, &b| evals[a].0.total_cmp(&evals[b].0));
                    let weights = evals[winner].5;
                    let other = alt.map_or(weights, |k| evals[k].5);
                    let tr = build_trace(
                        self.day,
                        CausalKind::Vote,
                        format!("{} için oy verdi", q.name),
                        &[
                            ("adaya kişisel güven", weights[0] - other[0]),
                            ("program uyumu", weights[1] - other[1]),
                            ("adayın kasaba itibarı", weights[2] - other[2]),
                            ("yakın dostların eğilimi", weights[3] - other[3]),
                            ("net himaye etkisi", weights[4] - other[4]),
                            ("hizmet saygısı", weights[5] - other[5]),
                        ],
                    );
                    self.people[i].law.push_decision(tr);
                }
            }
            self.people[i].law.voting_until = self.tick + 24;
            self.people[i].signal(self.tick, Bubble::Ballot);
        }
        // Karşı-olgusal kazanan (himaye / bağ sıfırlanınca kim kazanırdı?).
        let cf_win_id = |votes: &[usize]| -> u32 {
            (0..candidates.len())
                .max_by(|&a, &b| {
                    votes[a]
                        .cmp(&votes[b])
                        .then_with(|| self.people[candidates[b].0].id.cmp(&self.people[candidates[a].0].id))
                })
                .map(|k| self.people[candidates[k].0].id)
                .unwrap_or(0)
        };
        let cf_no_pat_winner = cf_win_id(&cf_no_patronage);
        let cf_no_tie_winner = cf_win_id(&cf_no_tie);

        candidates.sort_by(|a, b| {
            b.2.cmp(&a.2)
                .then(self.people[a.0].id.cmp(&self.people[b.0].id))
        });
        let (i, platform, votes) = candidates[0];
        let winner = self.people[i].id;
        let winner_lineage = self.people[i].lineage_id;
        let winner_wealth_rank = self.household_wealth_percentile(self.people[i].home);
        self.power.stats.elections_observed += 1;
        self.power.stats.last_election_land_dep_voters = land_dep_voters;
        self.power.stats.last_election_debt_dep_voters = debt_dep_voters;
        if cf_no_pat_winner != winner {
            self.power.stats.elections_flipped_by_patronage += 1;
        }
        if cf_no_tie_winner != winner {
            self.power.stats.elections_flipped_by_tie += 1;
        }
        self.power
            .mayor_history
            .push((self.day, winner, winner_lineage, winner_wealth_rank));
        let cand_count = candidates.len();
        self.laws.council = candidates
            .iter()
            .take(5)
            .map(|&(i, p, _)| (self.people[i].id, p))
            .collect();
        let newly_elected = self.laws.last_victor != Some(winner);
        let stats = &mut self.laws.stats;
        if self.laws.last_victor.is_some_and(|id| id != winner) {
            stats.mayor_changes += 1;
        }
        self.laws.last_victor = Some(winner);
        stats.mayor_id = Some(winner);
        stats.elections += 1;
        if snap {
            stats.snap_elections += 1;
        }
        stats.tax_rate = platform.tax;
        stats.penalty = platform.penalty;
        stats.last_election_voters = total_votes;
        stats.last_election_eligible = eligible_count;
        stats.last_election_candidates = cand_count;
        stats.last_election_winner_votes = votes;
        self.laws.election_voters_sum += total_votes as u64;
        self.laws.election_eligible_sum += eligible_count as u64;
        self.laws.election_candidates_sum += cand_count as u64;
        if total_votes > 0 {
            self.laws.election_winner_share_sum += votes as f64 / total_votes as f64;
        }
        self.people[i].needs.status = (self.people[i].needs.status + 0.25).min(1.);
        self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.12).min(1.);
        if newly_elected {
            self.apply_personality_shock(i, ShockKind::AchievementMayor);
        }
        let prefix = if snap { "Olağanüstü seçimde " } else { "" };
        let ek = ile_ek(votes);
        let yeniden = if newly_elected { "" } else { "yeniden " };
        self.chronicle.record_actors(
            self.day,
            vec![winner],
            format_args!(
                "{prefix}{} {total_votes} oydan {votes}{ek} {yeniden}muhtar seçildi. Vaadi: {}.",
                self.people[i].name,
                platform_words(platform.tax, platform.penalty, platform.conservation)
            ),
        );
    }

    fn public_goods(&mut self) {
        let Some(i) = self.laws.stats.mayor_id.and_then(|id| self.index(id)) else {
            return;
        };
        let mayor = self.people[i].id;
        let mayor_home = self.people[i].home;
        let mut intake = 0;
        let adults: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| p.age() >= 18.)
            .map(|(i, _)| i)
            .collect();
        let town = self.town_public();
        for i in adults {
            let (tax, suggested) = {
                let p = &self.people[i];
                let tax = (p.coins.saturating_sub(400) as f32 * self.laws.stats.tax_rate) as u64;
                let donate = 0.85 * p.personality.generosity
                    + 0.15 * p.personality.devotion
                    + 0.10 * p.personality.ambition * (1. - p.needs.status)
                    + p.law.habit.generosity
                    + 0.16 * p.attitude(mayor)
                    + if self.laws.switches.shame_guilt { 0.20 * p.law.guilt } else { 0.0 };
                let gift = if donate > 0.71 && p.needs.hunger < 0.35 {
                    (p.coins - tax).saturating_sub(1000) / 70
                } else {
                    0
                };
                (tax, gift)
            };
            // Hane botu bağış miktarını belirler (akçe, üst sınır kasada kalanla).
            let home = self.people[i].home;
            let gift = {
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
                    DecisionKind::Donate as u32,
                    &mut self.people[i],
                    &mut self.homes[home],
                    |io| {
                        io.payload_u[0] = mayor_home as u32;
                        io.payload_f[0] = suggested as f32;
                    },
                )
                .map(|(amt, _)| {
                    (amt.max(0) as u64)
                        .min(self.people[i].coins.saturating_sub(tax).saturating_sub(1000))
                })
                .unwrap_or(suggested)
            };
            self.people[i].coins -= tax + gift;
            let mut temple_share = 0u64;
            if gift > 0 {
                self.laws.stats.donations += 1;
                if self.people[i].personality.devotion > 0.50 {
                    temple_share = gift / 5;
                    self.laws.services.temple_pool_cents += temple_share;
                }
                let pid = self.people[i].id;
                self.people[i].remember(self.day, pid, Interaction::Donation, 0.0);
                self.people[i].needs.status = (self.people[i].needs.status + 0.12).min(1.);
                self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.10).min(1.);
                self.people[i].needs.belonging = (self.people[i].needs.belonging + 0.05).min(1.);
                if self.laws.switches.shame_guilt && self.people[i].law.guilt > 0.02 {
                    self.people[i].law.guilt = (self.people[i].law.guilt - 0.30).max(0.0);
                }
            }
            intake += tax + gift - temple_share;
        }
        self.laws.stats.treasury_cents += intake;
        let clerk_idx = self.active_clerk_index();
        let (clerk_bonus, clerk_honesty) = if let Some(ci) = clerk_idx {
            let c = &self.people[ci];
            let mayor_id = self.people[i].id;
            let same_sur = if c.surname == self.people[i].surname { 0.35 } else { 0.0 };
            let closeness = (c.attitude(mayor_id).max(0.0) + same_sur).clamp(0.0, 1.0);
            // Kâtip muhtara ne kadar yakınsa denetim titizliği düşer; zeki kâtip izi daha kolay çözer.
            let raw = (0.20 + 0.24 * c.intellect()) * (1.0 - 0.58 * closeness);
            (raw.max(0.04), c.personality.honesty)
        } else {
            (0.0, 1.0)
        };
        let mayor_iq = self.people[i].intellect();
        // Akıllı zimmet: yüksek zekâlı muhtar küçük lokma (%8-12) çekip izi gizler; acemi/açgözlü büyük lokma çeker.
        let stealth_bite = mayor_iq > 0.58;
        let base_scrutiny = (0.18 + 0.10 * self.laws.council.len() as f32 + clerk_bonus).min(0.92);
        let scrutiny = if stealth_bite {
            (base_scrutiny * (0.62 - 0.20 * (mayor_iq - 0.58))).clamp(0.14, 0.85)
        } else {
            base_scrutiny
        };
        let pool_tempt = (self.laws.stats.treasury_cents as f32 / 12_000.0).clamp(0.0, 0.22);
        let p = &mut self.people[i];
        let incentive = (0.48 - 0.78 * p.personality.honesty
            + 0.22 * p.personality.risk
            + 0.14 * p.personality.ambition
            + 0.10 * (1.0 - p.personality.honesty) * mayor_iq
            + pool_tempt
            + p.law.habit.cheating
            - 0.16 * p.personality.patience
            - 0.10 * p.personality.devotion
            - 0.18 * scrutiny)
            .clamp(0.0, 0.34);
        let accessible_pool = intake.max(self.laws.stats.treasury_cents / 4);
        if self.laws.stats.treasury_cents >= 600 && accessible_pool >= 400 && p.law.rng.unit() < incentive {
            let divisor = if stealth_bite { 10 } else { 5 };
            let amount = (accessible_pool / divisor)
                .clamp(120, 3_500)
                .min(self.laws.stats.treasury_cents);
            self.laws.stats.embezzlements += 1;
            self.laws.stats.treasury_cents -= amount;
            p.coins += amount;
            if p.law.rng.unit() < scrutiny {
                // Düşük dürüstlüklü kâtip varsa muhtar sus payı (kapalı devre) verip dosyayı kapatabilir.
                let bribed = if let Some(ci) = clerk_idx {
                    let bribe = (amount / 4).min(self.people[i].coins);
                    if clerk_honesty < 0.38 && bribe >= 40 && self.people[ci].law.rng.unit() < (0.55 - clerk_honesty) {
                        self.people[i].coins -= bribe;
                        self.people[ci].coins += bribe;
                        self.people[ci].law.habit.cheating = (self.people[ci].law.habit.cheating + 0.05).min(0.35);
                        true
                    } else {
                        false
                    }
                } else {
                    false
                };
                if !bribed {
                    let mid = self.people[i].id;
                    self.laws.complaints.push(Complaint::Graft(mid, amount));
                } else {
                    self.apply_personality_shock(i, ShockKind::Impunity);
                }
            } else {
                self.people[i].law.habit.cheating = (self.people[i].law.habit.cheating + 0.04).min(0.35);
                self.apply_personality_shock(i, ShockKind::Impunity);
            }
        }
        // Halk desteği vaadi: yüksek vergi/cömert muhtar kasa doluyken dar gelirli hanelere doğrudan yardım dağıtır.
        if self.laws.stats.tax_rate >= 0.045 && self.laws.stats.treasury_cents >= 7_500 {
            let mut needy: Vec<(usize, u64)> = (0..self.homes.len())
                .filter(|&h| self.homes[h].members > 0)
                .map(|h| {
                    let cash = self.homes[h].coins
                        + self.people.iter().filter(|q| q.home == h).map(|q| q.coins).sum::<u64>();
                    (h, cash / self.homes[h].members.max(1) as u64)
                })
                .filter(|&(_, pc)| pc < 900)
                .collect();
            needy.sort_by_key(|&(h, pc)| (pc, h));
            let mut distributed = 0u64;
            let mut helped = 0usize;
            for (h, _) in needy.into_iter().take(6) {
                let grant = self.spend_public(220, 5_500);
                if grant == 0 {
                    break;
                }
                self.homes[h].coins += grant;
                distributed += grant;
                helped += 1;
            }
            if helped >= 2 && distributed > 0 {
                let mname = self.people[i].name.clone();
                let mid = self.people[i].id;
                self.chronicle.record_actors(
                    self.day,
                    vec![mid],
                    format_args!(
                        "Muhtar {mname}, kasadan {} akçeyi dar gelirli {helped} haneye yardım olarak dağıttı.",
                        akce(distributed)
                    ),
                );
            }
        }
        let salary = self.spend_public(650, 0);
        self.people[i].coins += salary;
        // Operasyonel liderlik (Conscientiousness / Barrick & Mount 1991): çalışkan muhtar bakımı verimli yürütür.
        let mayor_eff = 0.84 + 0.32 * self.people[i].personality.diligence;
        let mut conditions = [
            self.laws.stats.road,
            self.laws.stats.lamps,
            self.laws.stats.well,
        ];
        for (kind, cost, wear, gain, job) in [
            (0, 1050, 0.64, 0.60, Job::Quarry),
            (1, 1200, 0.69, 0.59, Job::Smith),
            (2, 950, 0.76, 0.55, Job::Wood),
        ] {
            if let Some(condition) = conditions.get_mut(kind) {
                *condition *= wear;
            }
            let contractor = self
                .people
                .iter()
                .enumerate()
                .filter(|(j, q)| *j != i && q.age() >= 18. && !q.confined(self.day, false))
                .max_by(|(_, a), (_, b)| {
                    let score = |p: &Person| p.skills[job as usize] - p.coins as f32 / 16000.;
                    score(a).total_cmp(&score(b))
                })
                .map(|(j, _)| j);
            if let Some(j) =
                contractor.filter(|_| self.treasury + self.laws.stats.treasury_cents >= cost)
            {
                self.people[j].coins += self.spend_public(cost, 0);
                if let Some(condition) = conditions.get_mut(kind) {
                    *condition = (*condition + gain * mayor_eff).min(1.);
                }
            }
        }
        [
            self.laws.stats.road,
            self.laws.stats.lamps,
            self.laws.stats.well,
        ] = conditions;
    }

    pub(crate) fn spend_public(&mut self, wanted: u64, reserve: u64) -> u64 {
        let available = self.treasury + self.laws.stats.treasury_cents;
        let paid = wanted.min(available.saturating_sub(reserve));
        let civic = paid.min(self.laws.stats.treasury_cents);
        self.laws.stats.treasury_cents -= civic;
        self.treasury -= paid - civic;
        paid
    }

    pub(in crate::sim) fn public_shifts(&mut self, craft_workers: &std::collections::BTreeSet<u32>) {
        let available = self.treasury + self.laws.stats.treasury_cents;
        let slots = (available.saturating_sub(5000) / 12000).min(10) as usize;
        if slots == 0 {
            return;
        }
        let mut applicants: Vec<_> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                p.age() >= 14.
                    && p.needs.health > 0.35
                    && !self.isolated(p)
                    && !craft_workers.contains(&p.id)
                    && ((p.job == Job::Rest
                        && p.law.builder_site.is_none()
                        && p.law.active_profession.is_none())
                        || self.homes[p.home].coins < 160 * self.homes[p.home].members as u64)
            })
            .map(|(i, p)| {
                (
                    i,
                    (p.coins + self.homes[p.home].coins / self.homes[p.home].members.max(1) as u64),
                )
            })
            .collect();
        applicants.sort_by_key(|&(i, cash)| (cash, (i + self.day as usize) % self.people.len()));
        let base_shift_pay = (72.0 * self.economy.wage_multiplier).round() as u64;
        for (i, _) in applicants.into_iter().take(slots) {
            let paid = self.spend_public(base_shift_pay, 5000);
            if paid == 0 {
                break;
            }
            let p = &mut self.people[i];
            p.coins += paid;
            p.needs.energy = (p.needs.energy - 0.12).max(0.);
            self.economy.work_days += 1;
            p.plan_reason.push_str("; ücretli kamu bakımı");
            self.laws.stats.road = (self.laws.stats.road + 0.0008).min(1.);
        }
    }

    pub(in crate::sim) fn food_relief(&mut self, needs: &[f32]) {
        if !self.laws.relief {
            return;
        }
        let n_homes = self.homes.len();
        if n_homes == 0 {
            return;
        }
        let mut hunger = vec![0_f32; n_homes];
        let mut cash: Vec<u64> = self.homes.iter().map(|h| h.coins).collect();
        for p in &self.people {
            hunger[p.home] = hunger[p.home].max(p.needs.hunger);
            cash[p.home] += p.coins;
        }
        let mut recipients: Vec<_> = (0..n_homes)
            .filter(|&h| {
                self.homes[h].stock.food() < needs[h] - 0.05
                    && (hunger[h] > 0.40 || cash[h] < self.homes[h].members as u64 * 110)
            })
            .collect();
        recipients.sort_by(|&a, &b| hunger[b].total_cmp(&hunger[a]).then(a.cmp(&b)));
        let shift = self.day as usize % n_homes;
        for h in recipients {
            let mut deficit = needs[h] - self.homes[h].stock.food();
            for s in (0..n_homes).map(|i| (i + shift) % n_homes) {
                if s == h || deficit <= 0.01 {
                    continue;
                }
                for (good, food) in crate::economy::FOOD_KCAL {
                    let surplus = (self.homes[s].stock.food() - needs[s] * 2.).max(0.);
                    let units = (deficit.min(surplus) / food).min(self.homes[s].stock[good]);
                    if units <= 0.01 {
                        continue;
                    }
                    let price = self.economy.price[good as usize] * 75.;
                    let paid = self.spend_public((units * price).floor().max(1.) as u64, 400);
                    if paid == 0 {
                        return;
                    }
                    let units = self.homes[s]
                        .stock
                        .take(good, units.min(paid as f32 / price));
                    self.homes[s].coins += paid;
                    self.homes[s].record_livelihood_income(self.day, paid);
                    self.homes[h].stock[good] += units;
                    deficit = (deficit - units * food).max(0.);
                }
            }
        }
    }

    fn council(&mut self) {
        if self.laws.council.is_empty() {
            return;
        }
        let level = [self.economy.forest.level(), self.economy.fish.level()];
        for k in 0..2 {
            let votes = self
                .laws
                .council
                .iter()
                .filter(|(_, p)| self.laws.pressure[k] * (0.71 + p.conservation) > 1.15)
                .count();
            let current = self.laws.stats.quotas[k];
            let next = if votes * 2 > self.laws.council.len() {
                Some(if k == 0 { 1.35 } else { 1.65 })
            } else if level[k] > 0.68 && self.laws.pressure[k] < 0.50 {
                None
            } else {
                current
            };
            if current != next {
                self.laws.stats.quotas[k] = next;
                let resource = ["orman", "göl"][k];
                self.chronicle.record(
                    self.day,
                    if let Some(q) = next {
                        format!("Meclis {resource} için kişi başı günlük {} birim kota koydu.", tr_dec(f64::from(q), 2))
                    } else {
                        format!("Meclis {resource} kotasını kaldırdı.")
                    },
                );
            }
        }
        self.review_health();
        let relief = self
            .laws
            .council
            .iter()
            .filter(|(id, policy)| {
                self.index(*id).is_some_and(|i| {
                    0.85 * self.people[i].personality.generosity
                        + 0.15 * self.people[i].personality.agreeableness
                        + policy.conservation
                        > 0.85
                })
            })
            .count()
            * 2
            >= self.laws.council.len();
        if relief != self.laws.relief && self.day >= self.laws.relief_petition_until {
            self.laws.relief = relief;
            self.chronicle.record(
                self.day,
                if relief {
                    "Meclis, kıt rasyonlu haneler için ambar yardımı açtı."
                } else {
                    "Meclis ambar yardımını durdurdu."
                },
            );
        }
        self.review_petitions_in_council();
        self.step_narh();
        self.council_public_construction();
        self.review_service_posts();
        self.resolve_extortion_complaints_in_council();
        self.step_patronage_audit_in_council();
        let mut exiles = Vec::new();
        let mut violent_exiles = Vec::new();
        for complaint in std::mem::take(&mut self.laws.complaints) {
            match complaint {
                Complaint::Debt(borrower, lender, amount) => {
                    if let (Some(i), Some(j)) = (self.index(borrower), self.index(lender)) {
                        let recovered = self.people[i].coins.saturating_sub(100).min(amount);
                        self.people[i].coins -= recovered;
                        self.people[j].coins += recovered;
                    }
                }
                Complaint::Theft(thief, witness) => {
                    if let Some(i) = self.index(thief) {
                        let p = &mut self.people[i];
                        let fine = p.coins.min((95. + 210. * self.laws.stats.penalty) as u64);
                        p.coins -= fine;
                        self.laws.stats.treasury_cents += fine;
                        p.law.convictions += 1;
                        p.law.last_conviction_day = self.day;
                        if p.law.convictions >= 3 {
                            exiles.push(thief);
                        } else {
                            p.law.jail_until = self.day + 2 + (4. * self.laws.stats.penalty) as u64;
                            p.needs.status = (p.needs.status - 0.30).max(0.);
                            p.needs.fun = (p.needs.fun - 0.20).max(0.);
                            p.needs.belonging = (p.needs.belonging - 0.12).max(0.);
                            self.laws.home_jail[p.home] += 1;
                            self.chronicle.record_actors(
                                self.day,
                                vec![thief, witness],
                                format!(
                                    "Meclis, {}{} tanıklığıyla {}{} hırsızlık nedeniyle {} gün hapis verdi.",
                                    self.name(witness),
                                    crate::sim::ilgi_eki(self.name(witness)),
                                    self.name(thief),
                                    crate::sim::laws::diaspora::yonelme_eki(self.name(thief)),
                                    self.people[i].law.jail_until - self.day
                                ),
                            );
                            self.apply_personality_shock(i, ShockKind::Imprisonment);
                            self.apply_fear_counter_evidence(thief, None);
                            let (t_lid, t_sur) = (self.people[i].lineage_id, self.people[i].surname);
                            let ev_id = self.power.alloc_event_id();
                            self.record_lineage_rep_event(ev_id, t_lid, t_sur, -0.16);
                            if self.laws.switches.shame_guilt {
                                self.people[i].law.shame = (self.people[i].law.shame + 0.40).min(1.0);
                                self.apply_personality_shock(i, ShockKind::PublicShame);
                            }
                            if let Some(w) = self.index(witness) {
                                self.people[w].needs.safety =
                                    (self.people[w].needs.safety + 0.06).min(1.);
                                // O1: Suçlunun cezalandırılmasına tanıklık dürüstlük ve kurala bağlılığı pekiştirir.
                                self.apply_personality_shock(w, ShockKind::JusticeWitnessed);
                            }
                        }
                    }
                }
                Complaint::Graft(mayor, amount) => {
                    self.laws.last_graft_day = Some(self.day);
                    if let Some(i) = self.index(mayor) {
                        self.people[i].law.reputation = -1.;
                        self.people[i].needs.status = (self.people[i].needs.status - 0.45).max(0.);
                        for p in &mut self.people {
                            if p.id != mayor {
                                p.remember(self.day, mayor, Interaction::Embezzlement, -1.45);
                                p.needs.meaning = (p.needs.meaning - 0.08).max(0.);
                                p.needs.safety = (p.needs.safety - 0.08).max(0.);
                            }
                        }
                        self.people[i].signal(self.tick, Bubble::Lie);
                        if self.laws.switches.shame_guilt {
                            self.people[i].law.shame = (self.people[i].law.shame + 0.55).min(1.0);
                            self.apply_personality_shock(i, ShockKind::PublicShame);
                        }
                        self.apply_prestige_counter_evidence(mayor, crate::power::PrestigeDomain::Service);
                        let (m_lid, m_sur) = (self.people[i].lineage_id, self.people[i].surname);
                        let ev_id = self.power.alloc_event_id();
                        self.record_lineage_rep_event(ev_id, m_lid, m_sur, -0.20);
                    }
                    if let Some(ci) = self.active_clerk_index() {
                        let clerk_id = self.people[ci].id;
                        let clerk_name = self.people[ci].name.clone();
                        self.laws.services.clerk_catches_total += 1;
                        self.people[ci].remember(self.day, mayor, Interaction::Audit, -0.35);
                        self.people[ci].needs.status = (self.people[ci].needs.status + 0.10).min(1.0);
                        self.apply_personality_shock(ci, ShockKind::JusticeWitnessed);
                        self.chronicle.record_actors(
                            self.day,
                            vec![clerk_id, mayor],
                            format!(
                                "Kâtip {clerk_name} hesap incelemesiyle Muhtar {} hakkında {} akçe zimmet ortaya çıkardı.",
                                self.name(mayor),
                                akce(amount as u64)
                            ),
                        );
                    } else {
                        self.chronicle.record_actors(
                            self.day,
                            vec![mayor],
                            format!(
                                "Muhtar {} kasadan {} akçe zimmetine geçirdi, meclisin hesabı incelemesiyle ortaya çıktı.",
                                self.name(mayor),
                                akce(amount as u64)
                            ),
                        );
                    }
                    self.check_estrangements();
                }
                Complaint::Fight(aggressor, _victim, witness) => {
                    if let Some(i) = self.index(aggressor) {
                        let p = &mut self.people[i];
                        let fine = p.coins.min((60. + 140. * self.laws.stats.penalty) as u64);
                        p.coins -= fine;
                        self.laws.stats.treasury_cents += fine;
                        if p.law.fight_wins > 0 {
                            self.power.stats.fight_winners_fines_cents += fine;
                        }
                        p.law.reputation = (p.law.reputation - 0.08).max(-1.);
                        p.needs.status = (p.needs.status - 0.14).max(0.);
                        let jail_days = if p.law.convictions >= 2 {
                            // Ölümcül kavga veya tekrarlanan şiddet faili ağır hapis alır (3+ sabıkada sürgün).
                            4 + (5. * self.laws.stats.penalty) as u64
                        } else if self.laws.stats.penalty > 0.48 {
                            1 + (2. * self.laws.stats.penalty) as u64
                        } else {
                            0
                        };
                        if p.law.convictions >= 3 {
                            exiles.push(aggressor);
                            violent_exiles.push(aggressor);
                        } else if jail_days > 0 {
                            p.law.jail_until = p.law.jail_until.max(self.day + jail_days);
                            p.needs.fun = (p.needs.fun - 0.14).max(0.);
                            self.laws.home_jail[p.home] += 1;
                            self.apply_personality_shock(i, ShockKind::Imprisonment);
                            self.apply_fear_counter_evidence(aggressor, None);
                        }
                        if let Some(w) = self.index(witness) {
                            self.people[w].needs.safety =
                                (self.people[w].needs.safety + 0.05).min(1.);
                            self.apply_personality_shock(w, ShockKind::JusticeWitnessed);
                        }
                        if jail_days > 0 && self.laws.stats.fights % 5 == 0 {
                            self.chronicle.record_actors(
                                self.day,
                                vec![aggressor, witness],
                                format!(
                                    "Meclis, {}{} tanıklığıyla kavga çıkaran {}{} {} akçe ceza ve {} gün hapis verdi.",
                                    self.name(witness),
                                    crate::sim::ilgi_eki(self.name(witness)),
                                    self.name(aggressor),
                                    crate::sim::laws::diaspora::yonelme_eki(self.name(aggressor)),
                                    akce(fine as u64),
                                    jail_days
                                ),
                            );
                        }
                    }
                }
            }
        }
        if !exiles.is_empty() {
            exiles.sort_unstable();
            exiles.dedup();
            for id in &exiles {
                if let Some(i) = self.index(*id) {
                    if let Some(spouse) = self.people[i].spouse.filter(|s| !exiles.contains(s)) {
                        self.chronicle.record_actors(
                            self.day,
                            vec![*id, spouse],
                            format!(
                                "Meclis, kalıcı sürgün nedeniyle {} ile {} arasındaki evliliği feshetti.",
                                self.name(*id),
                                self.name(spouse)
                            ),
                        );
                    }
                    let exile_reason = if violent_exiles.contains(id) {
                        "tekrarlanan şiddet ve suçtan"
                    } else {
                        "tekrarlanan suçlardan"
                    };
                    self.chronicle.record_actors(
                        self.day,
                        vec![*id],
                        format!(
                            "{} {exile_reason} sürüldü; kasabadan ayrıldı.",
                            self.name(*id)
                        ),
                    );
                    self.archive_name(i);
                }
            }
            let mut exiled_houses = Vec::new();
            let mut exiled_home_counts: BTreeMap<usize, usize> = BTreeMap::new();
            for p in &self.people {
                if exiles.contains(&p.id) {
                    *exiled_home_counts.entry(p.home).or_default() += 1;
                }
            }
            for i in 0..self.people.len() {
                if exiles.contains(&self.people[i].id) {
                    let h = self.people[i].home;
                    let emptying = exiled_home_counts.get(&h).copied().unwrap_or(0)
                        >= self.homes[h].members.max(1);
                    let hid = self.homes[h].house_id;
                    let pass_house = emptying && hid != 0 && !exiled_houses.contains(&hid);
                    self.register_emigrants(&[i], pass_house.then_some(hid), true);
                    if pass_house {
                        exiled_houses.push(hid);
                    }
                    let p = &self.people[i];
                    self.laws.record_archived_behavior(p);
                }
            }
            self.people.retain(|p| {
                if !exiles.contains(&p.id) {
                    return true;
                }
                self.treasury += p.coins;
                self.events.departures += 1;
                false
            });
            self.handle_emigrant_property(&exiles, &exiled_houses);
            self.after_removal(&exiles);
        }
    }

    pub(in crate::sim) fn quota(&mut self, i: usize) -> (Option<f32>, bool) {
        let p = &self.people[i];
        let k = match p.job {
            Job::Wood => 0,
            Job::Fish => 1,
            _ => return (None, false),
        };
        let Some(cap) = self.laws.stats.quotas[k] else {
            return (None, false);
        };
        let (mut observers, mut fear) = (0_u16, 0.);
        for q in &self.people {
            if q.id != p.id
                && self.distance(q.tile, p.tile) <= 6
                && q.activity != Activity::Sleeping
            {
                observers += 1;
                fear += q.personality.grudges;
            }
        }
        let detection = (f32::from(observers) * 0.065 + fear * 0.052).min(0.90);
        // C2: yerleşik "kota çiğnenmez" beklentisi kota uyum primidir.
        let sens = (0.40 * p.personality.agreeableness + 0.30 * p.personality.devotion
            + 0.30 * (0.55 - p.needs.belonging).max(0.0))
        .clamp(0.0, 1.0);
        let norm_term = self.culture_norm_bonus(super::NORM_QUOTA, true, sens);
        let gain = (0.38 + p.needs.hunger * 0.32 + 0.28 * p.personality.risk
            + 0.14 * (0.45 - p.needs.meaning).max(0.)
            - 0.56 * p.personality.honesty
            - 0.12 * p.personality.devotion
            - detection * (0.40 + self.laws.stats.penalty)
            - norm_term)
            .max(0.);
        let p = &mut self.people[i];
        if p.law.rng.unit() >= gain {
            return (Some(cap), false);
        }
        (None, p.law.rng.unit() < detection)
    }
    pub(in crate::sim) fn apply_quota_fine(&mut self, i: usize, units: f32) {
        let p = &mut self.people[i];
        let k = usize::from(p.job == Job::Fish);
        if self.laws.stats.quotas[k].is_none_or(|cap| units <= cap + 0.001) {
            return;
        }
        let fine = p.coins.min((50. + 150. * self.laws.stats.penalty) as u64);
        p.coins -= fine;
        p.law.reputation = (p.law.reputation - 0.045).max(-1.);
        p.signal(self.tick, Bubble::Angry);
        self.laws.stats.quota_fines += 1;
        self.laws.stats.treasury_cents += fine;
    }

    pub(in crate::sim) fn plan_theft(&mut self) {
        if !self.laws.switches.theft {
            return;
        }
        let shame_guilt = self.laws.switches.shame_guilt;
        let animal_loot = self.animal_loot_by_home();
        for i in 0..self.people.len() {
            let p = &self.people[i];
            let home = p.home;
            if p.going.is_some()
                || p.confined(self.day, self.laws.stats.quarantine)
                || p.age() < 14.
            {
                continue;
            }
            let own_members = self.homes[home].members.max(1) as f32;
            let hungry_motive = p.needs.hunger >= 0.19
                && self.homes[home].stock.food() <= own_members * 1.4;
            let my_cash_pc = p.coins as f32 + self.homes[home].coins as f32 / own_members;
            let jealous_tid = p.law.jealous_target(self.day);
            let opportunistic_motive = p.age() >= 15.
                && (my_cash_pc < 1_800.0 || jealous_tid.is_some())
                && (p.personality.honesty < 0.56 || p.personality.risk > 0.52);
            if !hungry_motive && !opportunistic_motive {
                continue;
            }
            let jealous_home = jealous_tid
                .and_then(|tid| self.index(tid))
                .map(|j| self.people[j].home);
            let target = (0..self.homes.len())
                .filter(|&h| h != home && self.homes[h].members != 0)
                .filter_map(|h| {
                    let d = self.distance(p.tile, self.home_door(h));
                    if d > 24 {
                        return None;
                    }
                    let stock = self.homes[h].stock.food();
                    let coins = self.homes[h].coins;
                    let beast = animal_loot[h];
                    let has_loot = if hungry_motive {
                        stock >= 3.0 || coins >= 250 || beast >= 200
                    } else {
                        coins >= 350 || stock >= 4.5 || beast >= 500
                    };
                    if !has_loot {
                        return None;
                    }
                    let food_score = if hungry_motive {
                        stock.min(15.0) * 0.04
                    } else {
                        stock.min(12.0) * 0.015
                    };
                    let coin_score = ((coins + beast / 2).min(4_500) as f32 / 4_500.0) * 0.52;
                    let jealousy_bonus = if jealous_home == Some(h) { 0.18 } else { 0.0 };
                    Some((
                        h,
                        food_score + coin_score + jealousy_bonus - f32::from(d) * 0.020,
                    ))
                })
                .max_by(|a, b| a.1.total_cmp(&b.1));
            let Some((h, value)) = target else {
                continue;
            };
            let goal = self.home_door(h);
            let (danger, _) = self.theft_risk(i, goal);
            let revenge = self
                .people
                .iter()
                .filter(|q| q.home == h)
                .map(|q| q.personality.grudges)
                .fold(0., f32::max);
            let moral_brake = if shame_guilt {
                0.30 * p.law.guilt + 0.25 * p.law.shame
            } else {
                0.0
            };
            let cash_strain = (1.0 - my_cash_pc / 2_200.0).clamp(0.0, 1.0);
            let jealousy_push = if jealous_home == Some(h) { 0.14 } else { 0.0 };
            // HEXACO (Ashton & Lee 2007) + öz-denetim (Gottfredson & Hirschi 1990):
            // Düşük H × yüksek hırs fırsatçı eğilimi artırırken, çalışkanlık ve sabır dürtüsel suçu frenler.
            let dark_opportunism = 0.14 * (1.0 - p.personality.honesty) * p.personality.ambition;
            let self_control_brake = 0.14 * p.personality.diligence + 0.10 * p.personality.patience;
            let gain = 0.35 * p.needs.hunger
                + 0.55 * p.needs.hunger.powi(3)
                + 0.22 * cash_strain
                + jealousy_push
                + dark_opportunism
                + 0.28 * value
                + 0.24 * p.personality.risk
                - 0.58 * p.personality.honesty
                - 0.10 * p.personality.devotion
                - self_control_brake
                - moral_brake
                - danger * (0.22 + 0.24 * revenge + 0.20 * self.laws.stats.penalty)
                - 0.075 * f32::from(p.law.convictions);
            // Hane botu gece hırsızlığına evet/hayır der; hedefi motor seçer.
            let hunger = p.needs.hunger;
            let steal = {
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
                    DecisionKind::Theft as u32,
                    &mut self.people[i],
                    &mut self.homes[home],
                    |io| {
                        io.payload_f[0] = hunger;
                        io.payload_f[1] = danger;
                        io.payload_f[2] = gain;
                    },
                )
                .map(|(v, _)| v == 1)
            };
            let p = &mut self.people[i];
            let steal = steal.unwrap_or_else(|| p.law.rng.unit() < (gain * 0.42).clamp(0.0, 0.35));
            if steal {
                if self.laws.switches.causal_trace {
                    let food_empty = (1.0
                        - self.homes[home].stock.food() / (self.homes[home].members.max(1) as f32 * 1.4))
                        .clamp(0.0, 1.0);
                    let tr = build_trace(
                        self.day,
                        CausalKind::Theft,
                        if hungry_motive {
                            "Gece yiyecek çaldı"
                        } else {
                            "Gece fırsat kollayıp hırsızlık yaptı"
                        },
                        &[
                            ("şiddetli açlık", 0.35 * p.needs.hunger + 0.55 * p.needs.hunger.powi(3)),
                            ("nakit darlığı ve kıskançlık", 0.22 * cash_strain + jealousy_push),
                            ("hane ambarı boş", 0.30 * food_empty),
                            ("yakın hedef varlığı", value.max(0.0) * 0.35),
                            ("yüksek risk eğilimi", 0.24 * p.personality.risk),
                            ("karanlıkta düşük görülme riski", (1.0 - danger).max(0.0) * 0.20),
                        ],
                    );
                    p.law.last_cheat_reason = Some(tr.factors_phrase());
                    p.law.push_decision(tr);
                }
                p.plan_reason = format!(
                    "Gece hırsızlığı: açlık {:.2}, nakit darlığı {cash_strain:.2}, görülme riski {danger:.2}, net getiri {gain:.2}",
                    p.needs.hunger
                );
                p.law.theft = Some(h);
                Self::depart(
                    &self.map,
                    &mut self.paths,
                    &mut self.movers,
                    i,
                    p,
                    goal,
                    Activity::Stealing,
                    false,
                );
            }
        }
    }
    pub(in crate::sim) fn early_sleepers(&mut self) {
        let doors: Vec<Tile> = (0..self.homes.len()).map(|h| self.home_door(h)).collect();
        let active_guards = self.laws.services.guards.clone();
        for p in &mut self.people {
            if active_guards.contains(&p.id) && !p.confined(self.day, self.laws.stats.quarantine) {
                continue;
            }
            if p.going.is_none()
                && p.tile == doors[p.home]
                && p.needs.energy + 0.40 * p.personality.sociability < 0.97
            {
                p.activity = Activity::Sleeping;
                p.indoors = !self.homes[p.home].is_outdoors();
                p.bubble = Some(Bubble::Zzz);
            }
        }
        self.deploy_night_guards();
    }
    fn theft_risk(&self, thief: usize, goal: Tile) -> (f32, Option<usize>) {
        let daylight = if (420..1080).contains(&self.minute) {
            1.
        } else {
            0.
        };
        // Bekçi kulübesi + aktif gece bekçisi devriyesi ve Sur caydırıcılığı.
        let guard_deter = self
            .map
            .nearest_completed_door(goal, BuildingKind::Guardhouse)
            .filter(|&gd| self.distance(gd, goal) <= 28)
            .map(|_| 0.18)
            .unwrap_or(0.0)
            + (self.active_guard_indices().len() as f32 * 0.12).min(0.24);
        let wall_deter = if self.has_wall() { 0.06 } else { 0.0 };
        let light = (daylight + 0.13 + 0.68 * self.laws.stats.lamps + guard_deter + wall_deter)
            .min(1.);
        let (mut unseen, mut best, mut witness) = (1., 0., None);
        for (i, p) in self.people.iter().enumerate() {
            if i == thief || p.activity == Activity::Stealing {
                continue;
            }
            let d = self.distance(p.tile, goal);
            let patrolling_guard =
                p.activity == Activity::Patrolling || self.is_active_guard(p.id);
            let saw = if patrolling_guard && p.activity != Activity::Sleeping && d <= 20 {
                ((0.36 + 0.56 * light) / (1. + f32::from(d) * 0.24)).min(0.92)
            } else {
                visibility(light, d, p.activity != Activity::Sleeping)
            };
            unseen *= 1. - saw;
            if saw > best {
                best = saw;
                witness = Some(i);
            }
        }
        (1. - unseen, witness)
    }
    pub(in crate::sim) fn resolve_theft(&mut self) {
        for i in 0..self.people.len() {
            let Some(h) = self.people[i].law.theft.take() else {
                continue;
            };
            if h >= self.homes.len()
                || self.people[i].activity != Activity::Stealing
                || self.people[i].tile != self.home_door(h)
            {
                continue;
            }
            let home = self.people[i].home;
            let mut got = 0.;
            let mut stolen_val_cents = 0u64;
            let needs_food = self.people[i].needs.hunger >= 0.16
                || self.homes[home].stock.food() < self.homes[home].members.max(1) as f32 * 1.8;
            if needs_food || self.homes[h].coins < 120 {
                for good in [
                    Good::Fish,
                    Good::Bread,
                    Good::Meat,
                    Good::CuredMeat,
                    Good::Milk,
                    Good::Flour,
                    Good::Grain,
                ] {
                    let amount = self.homes[h].stock.take(good, 1.6 - got);
                    self.homes[home].stock[good] += amount;
                    stolen_val_cents += (amount * self.economy.price[good as usize] * 100.0).round() as u64;
                    got += amount;
                }
            }
            let stolen_coins = if self.homes[h].coins >= 120 {
                // Hırsız sandıkta ne bulursa: hanenin parasının rastgele bir payı. Üst sınır sabit
                // akçe değil, kasabanın iş günü değerine bağlı (~20 iş günü; eskiden hep 48 akçe).
                let share = 0.04 + 0.08 * self.people[i].law.rng.unit();
                let cap = (20.0 * self.laws.services.labor_day_ref).max(120.0) as u64;
                let take = ((self.homes[h].coins as f32 * share) as u64)
                    .clamp(60, cap)
                    .min(self.homes[h].coins);
                self.homes[h].coins -= take;
                self.people[i].coins += take;
                stolen_val_cents += take;
                take
            } else {
                0
            };
            let beast_ok = self.animal_loot_by_home().get(h).copied().unwrap_or(0) >= 200;
            let beast = if beast_ok && (stolen_coins == 0 || self.people[i].law.rng.unit() < 0.35) {
                self.steal_animal(h, home)
            } else {
                None
            };
            if let Some((_, v)) = beast {
                stolen_val_cents += v;
            }
            if got < 0.01 && stolen_coins == 0 && beast.is_none() {
                continue;
            }
            // Hayvanın yokluğu sabah fark edilir.
            if let Some((word, _)) = beast {
                if let Some(head) = self.house_rep_index(h).map(|r| self.people[r].id) {
                    let who = self.name(head).to_string();
                    self.chronicle.record_actors(
                        self.day,
                        vec![head],
                        format!("{who} hanesinden bir {word} gece çalındı."),
                    );
                }
            }
            self.laws.stats.thefts += 1;
            self.laws.home_theft[self.people[i].home] += 1;
            self.laws.last_theft_day = Some(self.day);
            self.record_crime_day();
            // O1: Yakalanmasa bile dürüstlüğü yüksek kişide hırsızlık sonrası içsel suçluluk doğar.
            if self.laws.switches.shame_guilt && self.people[i].personality.honesty > 0.30 {
                let g_gain = (0.18
                    + 0.50 * (self.people[i].personality.honesty - 0.30)
                    + 0.15 * self.people[i].personality.devotion)
                    .min(0.65);
                self.people[i].law.guilt = (self.people[i].law.guilt + g_gain).min(1.0);
            }
            let theft_reason = self.people[i].law.last_cheat_reason.clone();
            // Soyulan evin ve yakın komşuların güvenlik hissi düşer.
            let door_h = self.home_door(h);
            let doors: Vec<Tile> = (0..self.homes.len()).map(|hh| self.home_door(hh)).collect();
            let mut victims = Vec::new();
            for (k, q) in self.people.iter_mut().enumerate() {
                if q.home == h {
                    q.needs.safety = (q.needs.safety - 0.25).max(0.);
                    if q.age() >= 14. {
                        victims.push(k);
                    }
                } else if self.map.xy(doors[q.home]).0.abs_diff(self.map.xy(door_h).0)
                    + self.map.xy(doors[q.home]).1.abs_diff(self.map.xy(door_h).1)
                    <= 16
                {
                    q.needs.safety = (q.needs.safety - 0.08).max(0.);
                }
            }
            for v in victims {
                self.apply_personality_shock(v, ShockKind::Betrayal);
            }
            let (chance, witness) = self.theft_risk(i, self.people[i].tile);
            if let Some(j) = witness.filter(|_| self.people[i].law.rng.unit() < chance) {
                let (thief, observer) = (self.people[i].id, self.people[j].id);
                let is_guard = self.is_active_guard(observer);
                // Sivil tanık, hırsızdan yüksek korku duyuyorsa ihbardan çekinebilir (ama bekçi çekinmez).
                let fear_deter = if !is_guard && self.laws.switches.power_status {
                    self.power.fear_of(observer, thief) * 0.55
                } else {
                    0.0
                };
                if fear_deter > 0.05 && self.people[j].law.rng.unit() < fear_deter {
                    self.people[j].remember(self.day, thief, Interaction::Theft, -0.55);
                    self.people[j].needs.safety = (self.people[j].needs.safety - 0.12).max(0.0);
                    continue;
                }
                self.laws.stats.detected_thefts += 1;
                self.laws.home_caught_theft[self.people[i].home] += 1;
                self.people[j].remember(self.day, thief, Interaction::Theft, -0.75);
                self.people[i].law.reputation = (self.people[i].law.reputation - 0.14).max(-1.);
                {
                    let (ida, idb) = (self.people[j].id, self.people[i].id);
                    self.people[j].signal_to(self.tick, Bubble::Thief, idb);
                    self.people[i].signal_to(self.tick, Bubble::Thief, ida);
                }
                self.laws.complaints.push(Complaint::Theft(thief, observer));
                let mut loot_desc = match (got >= 0.01, stolen_coins > 0) {
                    (true, true) => format!("yiyecek ve {} akçe", akce(stolen_coins)),
                    (false, true) => format!("{} akçe", akce(stolen_coins)),
                    (true, false) => "yiyecek".to_owned(),
                    (false, false) => String::new(),
                };
                if let Some((word, _)) = beast {
                    loot_desc = if loot_desc.is_empty() {
                        format!("bir {word}")
                    } else {
                        format!("{loot_desc} ile bir {word}")
                    };
                }
                if is_guard {
                    self.laws.services.guard_catches_total += 1;
                    self.people[j].signal(self.tick, Bubble::Shield);
                    self.people[j].needs.status = (self.people[j].needs.status + 0.08).min(1.0);
                    self.people[i].remember(self.day, observer, Interaction::GuardCatch, -0.15);
                    self.chronicle.record_with_reason(
                        self.day,
                        vec![observer, thief],
                        format!(
                            "Bekçi {} gece devriyesinde {} çalan {}{} yakalayıp meclise bildirdi.",
                            self.name(observer),
                            loot_desc,
                            self.name(thief),
                            crate::sim::belirtme_eki(self.name(thief))
                        ),
                        theft_reason,
                    );
                } else {
                    self.chronicle.record_with_reason(
                        self.day,
                        vec![observer, thief],
                        format!(
                            "{} gece bir evden {} çalan {}{} gördü ve meclise bildirdi.",
                            self.name(observer),
                            loot_desc,
                            self.name(thief),
                            crate::sim::belirtme_eki(self.name(thief))
                        ),
                        theft_reason,
                    );
                }
                self.ripple_friend_distrust(j, thief, 0.14);
                if let Some(vrep) = self.house_rep_index(h) {
                    let vid = self.people[vrep].id;
                    self.record_heavy_theft_for_feud(thief, vid, stolen_val_cents);
                }
                self.check_estrangements();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fener_ve_uyanik_tanik_hirsizligi_gorur() {
        assert!(visibility(0.8, 3, true) > visibility(0.15, 3, true));
        assert!(visibility(0.8, 1, true) > visibility(0.8, 3, true));
        assert_eq!(visibility(1., 0, false), 0.);
    }

    #[test]
    fn kaynak_baskisi_kota_dogurur_ve_uretim_sinirlanir() {
        let mut sim = Sim::new(17);
        sim.elect();
        sim.laws.pressure[0] = 4.;
        sim.council();
        let cap = sim.town_stats().quotas[0].unwrap();
        sim.people[0].job = Job::Wood;
        sim.people[0].activity = Activity::Woodcutting;
        sim.people[0].genome.honesty = 1.;
        sim.people[0].genome.risk = 0.;
        sim.people[0].personality.honesty = 1.;
        sim.people[0].personality.risk = 0.;
        sim.people[0].personality.devotion = 1.;
        sim.people[0].needs.meaning = 0.8;
        sim.finish_work();
        assert!((sim.economy.output[Good::Wood as usize] - f64::from(cap)).abs() < 0.001);
        let coins = sim.people[0].coins;
        sim.apply_quota_fine(0, cap + 1.);
        assert!(sim.people[0].coins < coins);
        assert_eq!(sim.town_stats().quota_fines, 1);
    }

    #[test]
    fn hapis_ve_tekrarinda_surgun() {
        let mut sim = Sim::new(17);
        sim.elect();
        let (thief, witness) = (sim.people[0].id, sim.people[5].id);
        let money = sim.stats().money_cents;
        for conviction in 1..=3 {
            sim.laws.complaints.push(Complaint::Theft(thief, witness));
            sim.council();
            if conviction < 3 {
                assert!(sim.person_detail(thief).unwrap().jail_days > 0);
                sim.morning();
                let i = sim.index(thief).unwrap();
                assert!(
                    sim.people[i].tile == sim.jail
                        || sim.people[i]
                            .going
                            .as_ref()
                            .is_some_and(|j| j.goal == sim.jail)
                );
                for _ in 0..200 {
                    sim.walk(false);
                }
                assert_eq!(sim.people[i].tile, sim.jail);
                sim.day = sim.people[i].law.jail_until;
            }
        }
        assert!(sim.person_detail(thief).is_none());
        assert_eq!(sim.events.departures, 1);
        assert_eq!(sim.stats().money_cents, money);
    }

    #[test]
    fn kitlik_sabahi_secim_atlanmaz() {
        let mut sim = Sim::new(7);
        for p in &mut sim.people {
            p.needs.hunger = 0.55;
        }
        let before = sim.town_stats().elections;
        sim.elect();
        assert_eq!(sim.town_stats().elections, before + 1);
        assert!(sim.town_stats().mayor_id.is_some());
    }
}

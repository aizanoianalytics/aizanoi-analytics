//! Bireysel sosyal ilişkiler: arkadaşlık (ziyaret, birlikte vakit, bireysel hediye),
//! flört ve reddedilme, kıskançlık (durum), küsme/barışma ve kavga/intikam yasaları.
//!
//! İlkeler:
//! - Olay yok, yasa var; tüm sonuçlar kişilik, ihtiyaç, güven ve durumdan doğar.
//! - Kimse saf tip değildir: kıskanan biri zor günde yardım edebilir, kavga eden
//!   biri zamanla veya aracılıkla barışabilir.
//! - Para korunumu ve bit-bit belirlenimcilik korunur.

use super::*;
use crate::sim::causal::{build_trace, CausalKind};
use crate::sim::personality::ShockKind;

/// Küslük başlatan güven eşiği (`trust < -0.35`).
pub(crate) const ESTRANGE_TRUST: f32 = -0.35;

impl Sim {
    /// Bir kişiye yönelik ihanet/saldırı sonrası mağdurun yakın arkadaş çevresinde
    /// faile karşı güven kaybı (arkadaş klikleri / hizipleşme — ayrı klan verisi olmadan).
    pub(in crate::sim) fn ripple_friend_distrust(
        &mut self,
        victim_idx: usize,
        offender_id: u32,
        penalty: f32,
    ) {
        if !self.laws.switches.estrangement {
            return;
        }
        let friends = self.close_friends(victim_idx);
        let victim_id = self.people[victim_idx].id;
        for (fidx, _, w) in friends {
            let f = &mut self.people[fidx];
            if f.id == offender_id || f.id == victim_id {
                continue;
            }
            let drop = -penalty * (0.45 + 0.55 * w);
            f.remember(self.day, offender_id, Interaction::Gossip, drop);
        }
    }

    /// Karşılıklı küsme denetimi: güven `< -0,35` düzeyine inmiş canlı çiftleri küs işaretler.
    pub(in crate::sim) fn check_estrangements(&mut self) {
        if !self.laws.switches.estrangement {
            return;
        }
        let mut pairs: Vec<(usize, usize)> = Vec::new();
        for i in 0..self.people.len() {
            let pid = self.people[i].id;
            let low_targets: Vec<u32> = self.people[i]
                .trust
                .iter()
                .filter(|&(&oid, &v)| {
                    oid != pid
                        && v < ESTRANGE_TRUST
                        && !self.people[i].law.is_estranged(oid)
                        && Some(oid) != self.people[i].spouse
                })
                .map(|(&oid, _)| oid)
                .collect();
            for oid in low_targets {
                if let Some(j) = self.index(oid) {
                    if self.people[i].home == self.people[j].home {
                        continue;
                    }
                    let (a, b) = if i < j { (i, j) } else { (j, i) };
                    if !pairs.contains(&(a, b)) {
                        pairs.push((a, b));
                    }
                }
            }
        }
        for (a, b) in pairs {
            let (aid, bid) = (self.people[a].id, self.people[b].id);
            if self.people[a].law.is_estranged(bid) {
                continue;
            }
            self.people[a].law.estranged.insert(bid, self.day);
            self.people[b].law.estranged.insert(aid, self.day);
            // Küs olan çiftin varsa etkin flörtü biter.
            if self.people[a].law.courting.is_some_and(|(id, _)| id == bid) {
                self.people[a].law.courting = None;
            }
            if self.people[b].law.courting.is_some_and(|(id, _)| id == aid) {
                self.people[b].law.courting = None;
            }
            self.people[a].remember(self.day, bid, Interaction::Estrangement, -0.05);
            self.people[b].remember(self.day, aid, Interaction::Estrangement, -0.05);
            for (k, other) in [(a, bid), (b, aid)] {
                self.people[k].needs.belonging = (self.people[k].needs.belonging - 0.08).max(0.);
                self.people[k].signal_to(self.tick, Bubble::Angry, other);
            }
            self.laws.stats.estrangements += 1;
        }
    }

    /// Küs olan iki kişiyi barıştırır; güveni toparlar, kişilik şoku uygular ve gerekirse kroniğe yazar.
    pub(in crate::sim) fn reconcile_pair(
        &mut self,
        a: usize,
        b: usize,
        mediator: Option<u32>,
        at_temple: bool,
        at_festival: bool,
    ) {
        let (aid, bid) = (self.people[a].id, self.people[b].id);
        if !self.people[a].law.is_estranged(bid) {
            return;
        }
        // Küslüğün bilinen sebebi (kronikte davranış anlatımı için).
        let cause = self.people[a]
            .memory
            .iter()
            .rev()
            .find(|m| {
                m.other == bid
                    && matches!(
                        m.kind,
                        Interaction::ShortWeight
                            | Interaction::Fight
                            | Interaction::FalseGossip
                            | Interaction::Default
                            | Interaction::Theft
                    )
            })
            .or_else(|| {
                self.people[b].memory.iter().rev().find(|m| {
                    m.other == aid
                        && matches!(
                            m.kind,
                            Interaction::ShortWeight
                                | Interaction::Fight
                                | Interaction::FalseGossip
                                | Interaction::Default
                                | Interaction::Theft
                        )
                })
            })
            .map(|m| m.kind);

        self.people[a].law.estranged.remove(&bid);
        self.people[b].law.estranged.remove(&aid);
        for (i, other) in [(a, bid), (b, aid)] {
            let p = &mut self.people[i];
            let cur = p.attitude(other);
            let boost = (0.10 - cur).clamp(0.32, 0.65);
            p.remember(self.day, other, Interaction::Reconciliation, boost);
            p.needs.belonging = (p.needs.belonging + 0.12).min(1.0);
            p.needs.meaning = (p.needs.meaning + 0.08).min(1.0);
            p.needs.fun = (p.needs.fun + 0.05).min(1.0);
            if p.law.ever_fought {
                p.law.ever_reconciled = true;
            }
            p.signal_to(self.tick, Bubble::Handshake, other);
        }
        self.laws.stats.reconciliations += 1;
        // O1: Kırgınlık sonrası affedilen taraf `Forgiven` şokuyla dürüstlük ve uyumluluk kazanır.
        let a_was_wronged = self.people[a].memory.iter().rev().any(|m| {
            m.other == bid
                && matches!(
                    m.kind,
                    Interaction::ShortWeight | Interaction::FalseGossip | Interaction::Default | Interaction::Theft
                )
        });
        let b_was_wronged = self.people[b].memory.iter().rev().any(|m| {
            m.other == aid
                && matches!(
                    m.kind,
                    Interaction::ShortWeight | Interaction::FalseGossip | Interaction::Default | Interaction::Theft
                )
        });
        if a_was_wronged && !b_was_wronged {
            self.apply_personality_shock(a, ShockKind::Reconciliation);
            self.apply_personality_shock(b, ShockKind::Forgiven);
        } else if b_was_wronged && !a_was_wronged {
            self.apply_personality_shock(a, ShockKind::Forgiven);
            self.apply_personality_shock(b, ShockKind::Reconciliation);
        } else {
            self.apply_personality_shock(a, ShockKind::Reconciliation);
            self.apply_personality_shock(b, ShockKind::Reconciliation);
        }

        // Anlamlı barışmaları (aracılı, tapınak, şenlik veya kavga/eksik tartı sonrası) kroniğe yaz.
        let notable = mediator.is_some()
            || at_temple
            || at_festival
            || matches!(cause, Some(Interaction::Fight | Interaction::ShortWeight));
        if notable && (self.laws.stats.reconciliations <= 3 || self.laws.stats.reconciliations % 4 == 0) {
            let reason = match cause {
                Some(Interaction::ShortWeight) => "Eksik tartı yüzünden küs kalan ",
                Some(Interaction::Fight) => "Kavga sonrası küs kalan ",
                Some(Interaction::FalseGossip) => "Asılsız dedikodu yüzünden küs kalan ",
                Some(Interaction::Default) => "Borç anlaşmazlığından küs kalan ",
                Some(Interaction::Theft) => "Hırsızlık kırgınlığıyla küs kalan ",
                _ => "Bir süredir küs kalan ",
            };
            let aname = self.people[a].name.clone();
            let bname = self.people[b].name.clone();
            let mut actors = vec![aid, bid];
            let suffix = if let Some(mid) = mediator {
                actors.push(mid);
                if at_temple {
                    if self.laws.services.imam == Some(mid) {
                        format!(", İmam {} aracılığıyla barıştı.", self.name(mid))
                    } else {
                        format!(
                            ", tapınakta {} aracılığıyla barıştı.",
                            self.name(mid)
                        )
                    }
                } else {
                    format!(
                        ", ortak dostları {} aracılığıyla barıştı.",
                        self.name(mid)
                    )
                }
            } else if at_temple {
                ", tapınaktaki buluşmada barıştı.".to_owned()
            } else if at_festival {
                ", kasaba şenliğinde barıştı.".to_owned()
            } else {
                " zamanla kırgınlığı bırakıp barıştı.".to_owned()
            };
            self.chronicle.record_actors(
                self.day,
                actors,
                format_args!("{reason}{aname} ile {bname}{suffix}"),
            );
        }
    }

    /// Haftalık barışma değerlendirmesi: zaman + uyumluluk + ortak dost aracılığı.
    pub(in crate::sim) fn step_reconciliation(&mut self) {
        let mut candidates: Vec<(usize, usize, Option<u32>)> = Vec::new();
        for i in 0..self.people.len() {
            let pid = self.people[i].id;
            let entries: Vec<(u32, u64)> = self.people[i]
                .law
                .estranged
                .iter()
                .filter(|&(&oid, _)| pid < oid)
                .map(|(&oid, &d)| (oid, d))
                .collect();
            for (oid, since) in entries {
                let Some(j) = self.index(oid) else {
                    continue;
                };
                let days = self.day.saturating_sub(since);
                if days < 28 {
                    continue;
                }
                let (pa, pb) = (&self.people[i], &self.people[j]);
                if pa.confined(self.day, self.laws.stats.quarantine)
                    || pb.confined(self.day, self.laws.stats.quarantine)
                {
                    continue;
                }
                // Ortak dost aracısı var mı?
                let friends_a = self.close_friends(i);
                let friends_b = self.close_friends(j);
                let mediator = friends_a
                    .iter()
                    .filter_map(|&(fi, fid, wa)| {
                        friends_b
                            .iter()
                            .find(|&&(_, fb_id, _)| fb_id == fid)
                            .map(|&(_, _, wb)| {
                                let m = &self.people[fi];
                                let score = wa + wb + 0.6 * m.personality.agreeableness
                                    + 0.3 * m.personality.sociability;
                                (fid, score)
                            })
                    })
                    .max_by(|x, y| x.1.total_cmp(&y.1))
                    .map(|(fid, _)| fid);

                let agree = 0.5 * (pa.personality.agreeableness + pb.personality.agreeableness);
                let grudge = 0.5 * (pa.personality.grudges + pb.personality.grudges);
                let devotion = 0.5 * (pa.personality.devotion + pb.personality.devotion);
                let time_factor = ((days as f32 - 24.0) / 160.0).clamp(0.0, 1.0);
                let med_bonus = if mediator.is_some() { 0.018 } else { 0.0 };
                let belonging_pull =
                    0.012 * (0.55 - 0.5 * (pa.needs.belonging + pb.needs.belonging)).max(0.0);
                let chance = (0.002
                    + 0.013 * agree
                    + 0.005 * devotion
                    + 0.010 * time_factor
                    + med_bonus * 0.7
                    + belonging_pull * 0.7
                    - 0.024 * grudge)
                    .clamp(0.0005, 0.024);
                if self.people[i].law.rng.unit() < chance {
                    candidates.push((i, j, mediator));
                }
            }
        }
        for (a, b, mediator) in candidates {
            self.reconcile_pair(a, b, mediator, false, false);
        }
    }

    /// Evlilik sırasında işlenmiş, henüz tazeliğini koruyan suç utancı: hapiste olmak ya da
    /// evlendikten sonra alınmış ve üzerinden 5 yıl geçmemiş bir mahkûmiyet. Evlenmeden önce
    /// bilinen suç evliliği sarsmaz; utanç yıllar içinde söner.
    fn fresh_shame(&self, i: usize) -> bool {
        let l = &self.people[i].law;
        l.jail_until > self.day
            || (l.convictions > 0
                && l.last_conviction_day >= l.married_day
                && self.day.saturating_sub(l.last_conviction_day) <= 5 * u64::from(DAYS_PER_YEAR))
    }

    /// Kişinin sığınabileceği yakın hanesi: kasabada yaşayan ana-babası, yoksa kardeşi.
    fn kin_refuge(&self, i: usize) -> Option<(usize, &'static str)> {
        let p = &self.people[i];
        let here = p.home;
        let fits = |h: usize| h != here && self.homes[h].members > 0 && self.homes[h].members < self.homes[h].capacity;
        if let Some(pp) = p.parents {
            if let Some(h) = pp.iter().filter_map(|&id| self.index(id)).map(|k| self.people[k].home).find(|&h| fits(h)) {
                return Some((h, "baba evine döndü"));
            }
            if let Some(h) = self
                .people
                .iter()
                .filter(|q| q.id != p.id && q.parents.is_some_and(|qp| qp.iter().any(|x| pp.contains(x))))
                .map(|q| q.home)
                .find(|&h| fits(h))
            {
                return Some((h, "kardeşinin yanına sığındı"));
            }
        }
        None
    }

    fn move_person_home(&mut self, i: usize, home: usize) {
        self.people[i].home = home;
        self.people[i].household = home as u32;
        self.recount();
    }

    /// Haftalık evlilik içi çatışma yasası. Ağır suç utancı, geçim çöküşü ya da uzun süreli
    /// güvensizlik eş bağını aşındırır; töre (`devotion`), küçük çocuklar ve eşten duyulan korku
    /// ayrılığı frenler. Çatışma önce ayrı yaşamaya döner; boşanma ancak barışma olmazsa gelir.
    pub(in crate::sim) fn step_marital_strain(&mut self) {
        self.step_separations();
        let mut starts: Vec<(usize, usize, f32, f32, f32)> = Vec::new();
        for i in 0..self.people.len() {
            let Some(sid) = self.people[i].spouse else {
                continue;
            };
            if self.people[i].id >= sid || self.people[i].law.separation.is_some() {
                continue;
            }
            let Some(j) = self.index(sid) else {
                continue;
            };
            // Evlilik içinde işlenen taze suç diğer eşin güvenini haftalık aşındırır.
            let a_bad = self.fresh_shame(i);
            let b_bad = self.fresh_shame(j);
            if a_bad {
                let aid = self.people[i].id;
                self.people[j].remember(self.day, aid, Interaction::Gossip, -0.04);
            }
            if b_bad {
                let bid = self.people[j].id;
                self.people[i].remember(self.day, bid, Interaction::Gossip, -0.04);
            }
            let (aid, bid) = (self.people[i].id, self.people[j].id);
            let t_ab = self.people[i].attitude(bid);
            let t_ba = self.people[j].attitude(aid);
            let min_trust = t_ab.min(t_ba);
            if !(min_trust < -0.25 || (min_trust < 0.05 && (a_bad || b_bad))) {
                continue;
            }
            // Ayrılığı daha çok incinen taraf (düşük güven) başlatır.
            let (init_i, other_i, other_bad) = if t_ab <= t_ba { (i, j, b_bad) } else { (j, i, a_bad) };
            let p = &self.people[init_i];
            let q = &self.people[other_i];
            let home_idx = p.home;
            let young_kids = self
                .people
                .iter()
                .filter(|c| {
                    c.home == home_idx
                        && c.age() < 12.0
                        && c.parents.is_some_and(|pars| pars.contains(&p.id) || pars.contains(&q.id))
                })
                .count();
            let distrust_w = (-min_trust).max(0.0) * 0.55;
            let shame_w = if other_bad { 0.35 } else { 0.0 };
            let hardship_w = if self.homes[home_idx].hardship >= 3 || p.needs.hunger > 0.40 { 0.20 } else { 0.0 };
            let clash_w = (1.0 - p.personality.agreeableness) * 0.18 + (1.0 - p.personality.patience) * 0.14;
            let strain = distrust_w + shame_w + hardship_w + clash_w;
            let (coll_sup, _) = self.collective_support_for(init_i);
            let spouse_fear = if self.laws.switches.power_status {
                self.power.fear_of(p.id, q.id) * (1.0 - 0.50 * coll_sup)
            } else {
                0.0
            };
            let brake = 0.32 * p.personality.devotion + 0.16 * (young_kids.min(3) as f32 / 3.0) + 0.35 * spouse_fear;
            let prob = ((strain - brake) * 0.08).clamp(0.0, 0.045);
            if prob > 0.0 && self.people[init_i].law.rng.unit() < prob {
                starts.push((init_i, other_i, distrust_w, shame_w, hardship_w));
            }
        }
        for (init_i, other_i, distrust_w, shame_w, hardship_w) in starts {
            let (aid, bid) = (self.people[init_i].id, self.people[other_i].id);
            let (aname, bname) = (self.people[init_i].name.clone(), self.people[other_i].name.clone());
            let from_home = self.people[init_i].home;
            // Ayrılan önce kendi yakınına sığınır; o yoksa eş kendi yakınına gider; ikisi de yoksa
            // aynı çatı altında küs yaşarlar.
            let refuge = self
                .kin_refuge(init_i)
                .map(|(h, w)| (init_i, h, w))
                .or_else(|| self.kin_refuge(other_i).map(|(h, w)| (other_i, h, w)));
            let moved = refuge.map(|(m, _, _)| self.people[m].id);
            for (x, other) in [(init_i, bid), (other_i, aid)] {
                let p = &mut self.people[x];
                p.law.separation = Some(crate::sim::laws::Separation {
                    with: other,
                    since: self.day,
                    initiator: aid,
                    moved,
                    from_home,
                });
                p.needs.belonging = (p.needs.belonging - 0.08).max(0.0);
                p.signal_to(self.tick, Bubble::BrokenHeart, other);
            }
            let reason = if self.laws.switches.causal_trace {
                let tr = build_trace(
                    self.day,
                    CausalKind::Marriage,
                    "Eşinden ayrı yaşamaya başladı",
                    &[
                        ("eşe güvensizlik", distrust_w),
                        ("suç ve toplumsal utanç", shame_w),
                        ("geçim darlığı", hardship_w),
                    ],
                );
                let ph = tr.factors_phrase();
                self.people[init_i].law.push_decision(tr);
                Some(ph)
            } else {
                None
            };
            let line = match refuge {
                Some((m, _, how)) if m == init_i => format!("{aname}, {bname} ile geçinemeyip {how}."),
                Some((_, _, how)) => format!("{aname} ile {bname} arası açıldı; {bname} {how}."),
                None => format!("{aname} ile {bname} arası açıldı; aynı çatı altında küs yaşamaya başladılar."),
            };
            self.chronicle.record_with_reason(self.day, vec![aid, bid], format_args!("{line}"), reason);
            if let Some((m, h, _)) = refuge {
                self.move_person_home(m, h);
            }
        }
    }

    /// Ayrı yaşayan çiftler: araya girenlerle barışma ya da bir yıl sonra kesin boşanma.
    fn step_separations(&mut self) {
        let imam = self.active_imam_index().map(|k| self.people[k].id);
        let pairs: Vec<(usize, usize)> = (0..self.people.len())
            .filter_map(|i| {
                let s = self.people[i].law.separation.as_ref()?;
                (self.people[i].id < s.with).then_some(())?;
                Some((i, self.index(s.with).unwrap_or(usize::MAX)))
            })
            .collect();
        for (i, j) in pairs {
            // Eş öldü, gitti ya da evlilik başka yoldan bittiyse ayrılık kaydı düşer.
            let sep = self.people[i].law.separation.clone().unwrap();
            if j == usize::MAX || self.people[i].spouse != Some(sep.with) {
                self.people[i].law.separation = None;
                if j != usize::MAX {
                    self.people[j].law.separation = None;
                }
                continue;
            }
            let (aid, bid) = (self.people[i].id, self.people[j].id);
            let shame = self.fresh_shame(i) || self.fresh_shame(j);
            // Ayrılıkta öfke yavaşça soğur (taze suç yoksa).
            if !shame {
                for (x, other) in [(i, bid), (j, aid)] {
                    let t = self.people[x].trust.entry(other).or_insert(0.0);
                    *t = (*t + 0.02).min(0.40);
                }
            }
            let (pa, pb) = (&self.people[i], &self.people[j]);
            let kids = self
                .people
                .iter()
                .filter(|c| c.age() < 12.0 && c.parents.is_some_and(|pp| pp.contains(&aid) && pp.contains(&bid)))
                .count();
            let trust = pa.attitude(bid).min(pb.attitude(aid));
            let mediator = imam.filter(|&m| m != aid && m != bid);
            let r = (0.04
                + 0.04 * (pa.personality.agreeableness + pb.personality.agreeableness)
                + 0.04 * (pa.personality.devotion + pb.personality.devotion)
                + 0.06 * (kids.min(3) as f32 / 3.0)
                + if mediator.is_some() { 0.06 } else { 0.0 }
                + 0.12 * (trust + 0.25).clamp(0.0, 1.0))
                * if shame { 0.5 } else { 1.0 };
            let (aname, bname) = (pa.name.clone(), pb.name.clone());
            let draw = self.people[i].law.rng.unit();
            if draw < r {
                // Barışma: ayrılan eve döner.
                for (x, other) in [(i, bid), (j, aid)] {
                    let p = &mut self.people[x];
                    p.law.separation = None;
                    let t = p.trust.entry(other).or_insert(0.0);
                    *t = (*t + 0.25).min(0.60);
                    p.needs.belonging = (p.needs.belonging + 0.10).min(1.0);
                }
                let by = match mediator {
                    Some(m) => format!("İmam {}{} araya girmesiyle", self.name(m), crate::sim::ilgi_eki(self.name(m))),
                    None => "Aile büyüklerinin araya girmesiyle".to_owned(),
                };
                let mut actors = vec![aid, bid];
                actors.extend(mediator);
                self.chronicle.record_actors(
                    self.day,
                    actors,
                    format_args!("{by} {aname} ile {bname} barıştı; yeniden aynı evde yaşamaya başladılar."),
                );
                if let Some(m) = sep.moved {
                    let (mi, home) = if m == aid { (i, self.people[j].home) } else { (j, self.people[i].home) };
                    if self.homes[home].members < self.homes[home].capacity {
                        self.move_person_home(mi, home);
                    }
                }
            } else if self.day.saturating_sub(sep.since) >= u64::from(DAYS_PER_YEAR) {
                self.finalize_divorce(i, j, &sep);
            }
        }
    }

    /// Kesin boşanma: eşlik biter; boşamayı koca başlattıysa mehrini öder, kadın başlattıysa
    /// mehrinden vazgeçer (muhâlaa). Aynı evdeyse biri yakınına ya da boş bir eve çıkar.
    fn finalize_divorce(&mut self, i: usize, j: usize, sep: &crate::sim::laws::Separation) {
        let (aid, bid) = (self.people[i].id, self.people[j].id);
        let (aname, bname) = (self.people[i].name.clone(), self.people[j].name.clone());
        let (husband, wife) = if self.people[i].sex == Sex::Male { (i, j) } else { (j, i) };
        let mut mehr_note = String::new();
        if self.people[husband].sex != self.people[wife].sex {
            if self.people[husband].id == sep.initiator {
                let hh = self.people[husband].home;
                let pool = self.people[husband].coins + self.homes[hh].coins / self.homes[hh].members.max(1) as u64;
                let mehr = (pool / 5).min(3_000);
                let from_pocket = mehr.min(self.people[husband].coins);
                self.people[husband].coins -= from_pocket;
                let from_home = (mehr - from_pocket).min(self.homes[hh].coins);
                self.homes[hh].coins -= from_home;
                let paid = from_pocket + from_home;
                self.people[wife].coins += paid;
                if paid > 0 {
                    mehr_note = format!("; {} mehri olarak {} akçe ödedi", self.people[husband].name, akce(paid));
                }
            } else {
                mehr_note = format!("; {} mehrinden vazgeçti", self.people[wife].name);
            }
        }
        for (x, other) in [(i, bid), (j, aid)] {
            let p = &mut self.people[x];
            p.spouse = None;
            p.law.separation = None;
            p.law.divorced.push((other, self.day));
            if p.law.divorced.len() > 4 {
                p.law.divorced.remove(0);
            }
            p.remember(self.day, other, Interaction::Estrangement, -0.20);
            p.needs.status = (p.needs.status - 0.06).max(0.0);
        }
        self.chronicle.record_actors(
            self.day,
            vec![aid, bid],
            format_args!("{aname} ile {bname}, bir yıllık ayrılığın ardından boşandı{mehr_note}."),
        );
        if self.people[i].home == self.people[j].home {
            let leaver = if self.people[i].id == sep.initiator { i } else { j };
            if let Some((h, _)) = self.kin_refuge(leaver).or_else(|| self.kin_refuge(i + j - leaver)) {
                let m = if self.kin_refuge(leaver).is_some() { leaver } else { i + j - leaver };
                self.move_person_home(m, h);
            } else if let Some(h) = (0..self.homes.len()).find(|&h| self.is_available_for_new_home(h)) {
                self.homes[h].house_id = self.next_fresh_house_id();
                self.people[leaver].home = h;
                self.people[leaver].household = h as u32;
                self.assign_miri_house_tenure(h);
                self.recount();
            }
        }
    }

    /// Günlük yara yasası: kavgada alınan ağır yara her gün biraz kapanır (bünye, beslenme,
    /// şifacı bakımı). Yara her gün azabilir (ağırlık, kış, açlık, zayıf bünye; şifacı riski
    /// düşürür). Azmış yara iyileşmeyi durdurur; ya vücut onu yener ya da ölüm gelir.
    pub(in crate::sim) fn step_wounds(&mut self) {
        let healer = self.active_healer_index();
        let healer_id = healer.map(|h| self.people[h].id);
        let healer_skill = healer.map_or(0.0, |h| {
            self.people[h].law.ext_skills[crate::person::Profession::Healer as usize]
        });
        let winter = if self.season == 3 { 1.0 } else { 0.0 };
        let mut deaths: Vec<(u32, u32, u8)> = Vec::new();
        let mut healed: Vec<(u32, f32, Option<u32>)> = Vec::new();
        for i in 0..self.people.len() {
            if self.people[i].law.wound.is_none() {
                continue;
            }
            let p = &self.people[i];
            let con = p.genome.constitution;
            let hunger = p.needs.hunger;
            // Şifacı bakımı: şifacının kendisi değilse ve yaralı kasabadaysa.
            let tended = healer_id.filter(|&h| h != p.id);
            let care = if tended.is_some() { 0.45 + 0.35 * healer_skill.min(1.0) } else { 0.0 };
            let (d_inf, d_die, d_beat) = (self.people[i].law.rng.unit(), self.people[i].law.rng.unit(), self.people[i].law.rng.unit());
            let pid = self.people[i].id;
            let w = self.people[i].law.wound.as_mut().unwrap();
            if w.tended_by.is_none() {
                w.tended_by = tended;
            }
            if w.infected {
                // Azmış yara: vücut enfeksiyonu yener ya da yenilir.
                let die = (0.05 + 0.10 * w.severity) * (1.0 - 0.3 * care) * (1.25 - 0.5 * con);
                let beat = 0.05 + 0.06 * con + 0.05 * care - 0.04 * hunger;
                if d_die < die {
                    deaths.push((pid, w.by, w.weapon));
                    continue;
                }
                if d_beat < beat.max(0.02) {
                    w.infected = false;
                }
            } else {
                let infect = w.severity
                    * 0.075
                    * (1.0 + 0.5 * winter)
                    * (1.0 + hunger)
                    * (1.4 - con)
                    * (1.0 - 0.35 * care);
                if d_inf < infect {
                    w.infected = true;
                } else {
                    let heal = 0.012 + 0.012 * con + 0.008 * care + if hunger < 0.30 { 0.004 } else { 0.0 };
                    w.severity -= heal;
                }
            }
            let (sev, peak, tb) = (w.severity, w.peak, w.tended_by);
            if sev <= 0.0 {
                healed.push((self.people[i].id, peak, tb));
                self.people[i].law.wound = None;
            } else {
                // Yaralı kişi ağır yaradan dolayı tam sağlığa kavuşamaz ve çabuk yorulur.
                let p = &mut self.people[i];
                p.needs.health = p.needs.health.min(1.0 - sev);
                p.needs.energy = (p.needs.energy - 0.04 * sev).max(0.0);
            }
        }
        for (id, peak, tb) in healed {
            if peak < 0.30 {
                continue;
            }
            let name = self.name(id).to_string();
            let line = match tb.filter(|&h| self.index(h).is_some()) {
                Some(h) => {
                    let hn = self.name(h).to_string();
                    format!("{name}, şifacı {hn}{} bakımıyla ağır yarasından kurtuldu.", crate::sim::ilgi_eki(&hn))
                }
                None => format!("{name}, uzun bir yatağın ardından ağır yarasından kurtuldu."),
            };
            let actors = match tb {
                Some(h) => vec![id, h],
                None => vec![id],
            };
            self.chronicle.record_actors(self.day, actors, format_args!("{line}"));
        }
        for (victim, attacker, weapon) in deaths {
            let Some(vi) = self.index(victim) else { continue };
            let vname = self.people[vi].name.clone();
            let aname = self.name(attacker).to_string();
            let arm = if weapon == 2 { "bıçak" } else { "sopa" };
            self.laws.demography.homicides += 1;
            // Ölüm satırı burada fail adıyla tek kez yazılır (aile defteri için soy ve hane etiketli);
            // `kill_person_already_told` aynı ölümü ikinci kez kroniğe geçirmez.
            let lineage = self.people[vi].lineage_id;
            let hid = self.homes[self.people[vi].home].house_id;
            self.chronicle.append(
                self.day,
                vec![attacker, victim],
                format_args!("{vname}, {aname} ile kavgada aldığı {arm} yarasının azması sonucu öldü."),
                Some(crate::EventKind::Family),
                if lineage != 0 { vec![lineage] } else { vec![] },
                Some(hid).filter(|&id| id != 0),
                None,
                None,
                None,
            );
            // Kanlı sonun faili ağır itibar kaybı ve sabıka alır, kasabada korku uyandırır.
            if let Some(ai) = self.index(attacker) {
                self.people[ai].law.reputation = -1.0;
                self.people[ai].law.convictions = self.people[ai].law.convictions.saturating_add(2);
                self.people[ai].law.last_conviction_day = self.day;
                let ev = self.power.alloc_event_id();
                let tile = self.people[ai].tile;
                let obs: Vec<(u32, u16)> = self
                    .people
                    .iter()
                    .filter(|q| q.id != attacker && q.id != victim && q.age() >= 14.0)
                    .map(|q| (q.id, self.distance(q.tile, tile)))
                    .collect();
                for (oid, dist) in obs {
                    let (rel, mag) = if dist <= 24 { (0.85, 0.75) } else { (0.60, 0.50) };
                    self.record_fear_evidence(ev, oid, attacker, rel, mag);
                }
                for q in &mut self.people {
                    if q.id != attacker && q.id != victim {
                        q.needs.safety = (q.needs.safety - 0.08).max(0.0);
                    }
                }
                let Some(vi) = self.index(victim) else { continue };
                let victim_spouse = self.people[vi].spouse;
                self.kill_person_already_told(vi, "kavgada aldığı yaradan");
                let b_cents = self.basic_food_basket_cents();
                self.try_open_feud_with_spouse(
                    ev,
                    attacker,
                    victim,
                    victim_spouse,
                    1.0,
                    14 * b_cents,
                    "kavgada ölüm",
                );
            } else {
                self.kill_person_already_told(vi, "kavgada aldığı yaradan");
            }
        }
    }

    /// Tapınakta barışma aracılığı (imam / yüksek bağlılıklı tapınak büyüğü kancası).
    pub(in crate::sim) fn temple_reconciliation(&mut self) {
        if self.minute != 1220 || self.day % 3 != 0 {
            return;
        }
        let at_temple: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                p.tile == self.temple
                    && matches!(p.activity, Activity::Praying | Activity::Mourning)
            })
            .map(|(i, _)| i)
            .collect();
        if at_temple.is_empty() {
            return;
        }
        // İmam kadrosu varsa doğrudan barışma aracılığı yapar; yoksa maneviyatı yüksek büyükler.
        let active_imam_id = self.active_imam_index().map(|i| self.people[i].id);
        let elder = active_imam_id.or_else(|| {
            at_temple
                .iter()
                .copied()
                .filter(|&i| {
                    let p = &self.people[i];
                    p.age() >= 28.0
                        && p.personality.devotion > 0.52
                        && p.personality.agreeableness > 0.45
                })
                .max_by(|&a, &b| {
                    let s = |p: &Person| p.personality.devotion + 0.5 * p.personality.agreeableness;
                    s(&self.people[a])
                        .total_cmp(&s(&self.people[b]))
                        .then(self.people[b].id.cmp(&self.people[a].id))
                })
                .map(|i| self.people[i].id)
        });

        let mut pairs: Vec<(usize, usize, Option<u32>)> = Vec::new();
        for &i in &at_temple {
            let pid = self.people[i].id;
            let estranged_ids: Vec<(u32, u64)> = self.people[i]
                .law
                .estranged
                .iter()
                .map(|(&oid, &d)| (oid, d))
                .collect();
            for (oid, since) in estranged_ids {
                if self.day.saturating_sub(since) < 5 {
                    continue;
                }
                let Some(j) = self.index(oid) else {
                    continue;
                };
                let (a, b) = if i < j { (i, j) } else { (j, i) };
                if pairs.iter().any(|&(x, y, _)| x == a && y == b) {
                    continue;
                }
                let both_here = at_temple.contains(&j);
                let med = elder.filter(|&eid| eid != pid && eid != oid);
                if !both_here && med.is_none() {
                    continue;
                }
                let dev = 0.5 * (self.people[a].personality.devotion + self.people[b].personality.devotion);
                let agree = 0.5 * (self.people[a].personality.agreeableness + self.people[b].personality.agreeableness);
                let grudge = 0.5 * (self.people[a].personality.grudges + self.people[b].personality.grudges);
                let imam_boost = if med.is_some() && med == active_imam_id { 1.75 } else { 1.0 };
                let base = if both_here { 0.025 } else { 0.009 };
                let chance = ((base + 0.018 * dev + 0.014 * agree - 0.022 * grudge) * imam_boost)
                    .clamp(0.001, 0.075);
                if self.people[i].law.rng.unit() < chance {
                    pairs.push((a, b, med));
                }
            }
        }
        for (a, b, med) in pairs {
            if med.is_some() && med == active_imam_id {
                self.laws.services.imam_reconciliations_total += 1;
                if let Some(mid) = med {
                    self.broadcast_local_prestige(mid, crate::power::PrestigeDomain::Service, 0.55, 28);
                }
            }
            self.reconcile_pair(a, b, med, true, false);
        }
        // Faz 2 (G4): tapınakta imam veya cemaat aracılığıyla açık kan davası sulh girişimi.
        if self.laws.switches.power_feuds && active_imam_id.is_some() {
            let open_fids: Vec<u32> = self
                .power
                .feuds
                .iter()
                .filter(|(_, f)| matches!(f.status, crate::power::FeudStatus::Open))
                .map(|(&id, _)| id)
                .collect();
            for fid in open_fids {
                if self.try_broker_feud_sulh(fid) {
                    break;
                }
            }
        }
    }

    /// Haftalık sosyal bağ zayıflaması: uzun süre görüşülmeyen yabancı bağlar yavaşça aşınır,
    /// `0.005` altına düşünce gerçekten budanır. Eş, anne-baba, çocuk ve aynı hane üyeleri korunur.
    pub(in crate::sim) fn decay_social_ties(&mut self) {
        let mut home_members: BTreeMap<usize, Vec<u32>> = BTreeMap::new();
        for p in &self.people {
            home_members.entry(p.home).or_default().push(p.id);
        }
        let day = self.day;
        for p in &mut self.people {
            let spouse = p.spouse;
            let parents = p.parents;
            let my_home = p.home;
            let mut drop_ids = Vec::new();
            for (&other, val) in &mut p.trust {
                let is_kin = Some(other) == spouse
                    || parents.is_some_and(|[m, f]| m == other || f == other)
                    || p.children.contains(&other)
                    || home_members
                        .get(&my_home)
                        .is_some_and(|ms| ms.contains(&other));
                if is_kin {
                    continue;
                }
                if *val > 0.0 {
                    let recent = p.memory.iter().rev().any(|m| {
                        m.other == other && day.saturating_sub(m.day) <= 22
                    });
                    if !recent {
                        let step = if *val > 0.08 { 0.014 } else { 0.008 };
                        *val = (*val - step).max(0.0);
                        if *val < 0.005 {
                            drop_ids.push(other);
                        }
                    }
                } else if *val < 0.0 && !p.law.is_estranged(other) {
                    // Küs olmayan küçük kırgınlıklar zamanla hafifler ve sıfıra yakınken budanır.
                    let heal = 0.006 + 0.010 * p.personality.agreeableness * (1.0 - p.personality.grudges);
                    *val = (*val + heal).min(0.0);
                    if val.abs() < 0.005 {
                        drop_ids.push(other);
                    }
                }
            }
            for id in drop_ids {
                p.trust.remove(&id);
            }
            // Süresi dolan kıskançlıkları ve flört beklemelerini temizle.
            if p.law.jealous_of.is_some_and(|(_, until)| until <= day) {
                p.law.jealous_of = None;
            }
            p.law.courtship_cooldown.retain(|_, until| *until > day);
        }
    }

    /// Akşam bireysel arkadaşlık ziyareti ve bireysel hediyeleşme (`1220`).
    /// Hane temsilcisi değil, birey bazında çalışır; para korunumludur.
    pub(in crate::sim) fn resolve_friendships(&mut self) {
        let n = self.people.len();
        if n < 2 {
            return;
        }
        let mut gift_pairs: Vec<(usize, usize, u64, bool)> = Vec::new();
        for i in 0..n {
            let Some(target_id) = self.people[i].law.visit_target.take() else {
                continue;
            };
            let Some(j) = self.index(target_id) else {
                continue;
            };
            if i == j
                || self.people[i].confined(self.day, self.laws.stats.quarantine)
                || self.people[j].confined(self.day, self.laws.stats.quarantine)
                || self.people[i].law.is_estranged(target_id)
            {
                continue;
            }
            let pid = self.people[i].id;
            let same_place = self.distance(self.people[i].tile, self.people[j].tile) <= 4
                || self.distance(self.people[i].tile, self.home_door(self.people[j].home)) <= 4;
            if !same_place {
                continue;
            }

            // Flört buluşması mı, arkadaş ziyareti mi?
            if self.people[i].activity == Activity::Courting
                && self.people[i].law.courting.is_some_and(|(cid, _)| cid == target_id)
            {
                let (pa, pb) = (&self.people[i], &self.people[j]);
                let compat = 1.0
                    - 0.35 * (pa.personality.sociability - pb.personality.sociability).abs()
                    - 0.35 * (pa.personality.agreeableness - pb.personality.agreeableness).abs()
                    - 0.30 * (pa.personality.patience - pb.personality.patience).abs();
                let gain = 0.05 + 0.06 * compat;
                self.people[i].remember(self.day, target_id, Interaction::Courtship, gain);
                self.people[j].remember(self.day, pid, Interaction::Courtship, gain * 0.9);
                for (k, other) in [(i, target_id), (j, pid)] {
                    self.people[k].needs.belonging = (self.people[k].needs.belonging + 0.14).min(1.0);
                    self.people[k].needs.fun = (self.people[k].needs.fun + 0.12).min(1.0);
                    self.people[k].needs.social = (self.people[k].needs.social + 0.18).min(1.0);
                    self.people[k].signal_to(self.tick, Bubble::Heart, other);
                }
                continue;
            }

            // Arkadaş ziyareti / birlikte vakit geçirme.
            let compat = 1.0
                - 0.45 * (self.people[i].personality.sociability - self.people[j].personality.sociability).abs()
                - 0.35 * (self.people[i].personality.agreeableness - self.people[j].personality.agreeableness).abs()
                - 0.20 * (self.people[i].personality.curiosity - self.people[j].personality.curiosity).abs();
            let trust_gain = (0.030 + 0.045 * compat).clamp(0.015, 0.08);
            self.people[i].remember(self.day, target_id, Interaction::FriendVisit, trust_gain);
            self.people[j].remember(self.day, pid, Interaction::FriendVisit, trust_gain * 0.85);
            for k in [i, j] {
                self.people[k].needs.belonging = (self.people[k].needs.belonging + 0.12).min(1.0);
                self.people[k].needs.fun = (self.people[k].needs.fun + 0.14).min(1.0);
                self.people[k].needs.social = (self.people[k].needs.social + 0.24).min(1.0);
                self.people[k].law.work_streak = self.people[k].law.work_streak.saturating_sub(1);
            }

            // Bireysel hediyeleşme değerlendirmesi ("kimse saf tip değil"):
            // kişisel akçe yeterli ve alıcı ihtiyaçlı veya yakın dostsa değerlendirilir.
            let giver = &self.people[i];
            let receiver = &self.people[j];
            let can_spare = self.laws.switches.gifts && giver.coins >= 240 && giver.needs.hunger < 0.40;
            let receiver_need = receiver.needs.hunger > 0.28
                || receiver.coins < 260
                || self.homes[receiver.home].stock.food() < self.homes[receiver.home].members as f32 * 1.4;
            if can_spare && (receiver_need || giver.attitude(target_id) > 0.30) {
                let envied = giver.law.jealous_target(self.day) == Some(target_id);
                let envy_drag = if envied { 0.22 } else { 0.0 };
                let need_pull = if receiver_need { 0.26 } else { 0.0 };
                let guilt_pull = if self.laws.switches.shame_guilt {
                    0.22 * giver.law.guilt
                } else {
                    0.0
                };
                let score = 0.55 * giver.personality.generosity
                    + 0.18 * giver.personality.agreeableness
                    + 0.10 * giver.personality.devotion
                    + 0.22 * giver.attitude(target_id)
                    + need_pull
                    + guilt_pull
                    + 0.12 * (0.55 - giver.needs.belonging).max(0.0)
                    - envy_drag;
                let prob = ((score - 0.42) * 0.75).clamp(0.0, 0.55);
                if self.people[i].law.rng.unit() < prob {
                    let amount = (self.people[i].coins / 28).clamp(15, 75);
                    gift_pairs.push((i, j, amount, receiver_need));
                } else {
                    self.people[i].law.gifts_declined =
                        self.people[i].law.gifts_declined.saturating_add(1);
                }
            }
        }

        // Bireysel para hediyesi (tam para korunumlu: giver.coins -= amt, receiver.coins += amt).
        for (i, j, amt, urgent) in gift_pairs {
            if self.people[i].coins < amt {
                continue;
            }
            let (gid, rid) = (self.people[i].id, self.people[j].id);
            let was_jealous = self.people[i].law.ever_jealous;
            let envied_this = self.people[i].law.jealous_target(self.day) == Some(rid)
                || self.people[i].law.last_jealous_target == Some(rid);
            self.people[i].coins -= amt;
            self.people[j].coins += amt;
            self.people[i].law.gifts_given = self.people[i].law.gifts_given.saturating_add(1);
            let giver_guilt = self.people[i].law.guilt;
            if self.laws.switches.shame_guilt && giver_guilt > 0.02 {
                self.people[i].law.guilt = (giver_guilt - 0.28).max(0.0);
            }
            if self.laws.switches.causal_trace {
                let g_gen = self.people[i].personality.generosity;
                let g_trust = self.people[i].attitude(rid).max(0.0);
                let g_bel = (0.55 - self.people[i].needs.belonging).max(0.0);
                let tr = build_trace(
                    self.day,
                    CausalKind::Help,
                    "Arkadaşına destek oldu",
                    &[
                        ("cömertlik", 0.55 * g_gen),
                        ("dostluk güveni", 0.28 * g_trust),
                        ("arkadaşının darlığı", if urgent { 0.30 } else { 0.0 }),
                        ("vicdan telafisi", if self.laws.switches.shame_guilt { 0.26 * giver_guilt } else { 0.0 }),
                        ("aidiyet arayışı", 0.16 * g_bel),
                    ],
                );
                self.people[i].law.push_decision(tr);
            }
            if was_jealous {
                self.people[i].law.ever_helped_while_jealous = true;
            }
            if envied_this {
                self.people[i].law.ever_helped_envied_target = true;
                // Kıskandığı kişiye zor günde yardım etmek kıskançlığı yumuşatır.
                if self.people[i].law.jealous_target(self.day) == Some(rid) {
                    self.people[i].law.jealous_of = None;
                }
            }
            self.people[i].remember(self.day, rid, Interaction::FriendGift, 0.05);
            self.people[j].remember(self.day, gid, Interaction::FriendGift, 0.11);
            self.people[i].needs.belonging = (self.people[i].needs.belonging + 0.08).min(1.0);
            self.people[i].needs.meaning = (self.people[i].needs.meaning + 0.06).min(1.0);
            self.people[i].law.reputation = (self.people[i].law.reputation + 0.002).min(1.0);
            self.people[j].needs.belonging = (self.people[j].needs.belonging + 0.12).min(1.0);
            self.people[j].needs.safety = (self.people[j].needs.safety + 0.06).min(1.0);
            {
                let (ida, idb) = (self.people[i].id, self.people[j].id);
                self.people[i].signal_to(self.tick, Bubble::Gift, idb);
                self.people[j].signal_to(self.tick, Bubble::Gift, ida);
            }
            self.laws.stats.gifts += 1;
            if urgent && self.people[j].needs.hunger > 0.40 {
                self.apply_personality_shock(j, ShockKind::LifesavingHelp);
            }
        }
    }

    /// Haftalık flört adımı: `Activity::Courting` hedefi kurar, ilerletir veya reddedilme
    /// (`Bubble::BrokenHeart`) üretir.
    pub(in crate::sim) fn step_courtship(&mut self) {
        if !self.laws.switches.courtship {
            return;
        }
        let eligible = |p: &Person| {
            p.spouse.is_none()
                && p.age() >= 18.0
                && p.age() <= 52.0
                && p.needs.health > 0.65
                && p.needs.hunger < 0.45
                && p.law.mourning_until <= self.day
                && p.law.widowed_until <= self.day
        };
        let n = self.people.len();
        let mut handled_pairs: std::collections::BTreeSet<(u32, u32)> =
            std::collections::BTreeSet::new();
        for i in 0..n {
            if !eligible(&self.people[i]) || self.isolated(&self.people[i]) {
                continue;
            }
            // Zaten biriyle flört ediyorsa ilerlemesini kontrol et (karşılıklı çift haftada bir kez işlenir).
            if let Some((cid, prog)) = self.people[i].law.courting {
                let pid = self.people[i].id;
                let pair = (pid.min(cid), pid.max(cid));
                if handled_pairs.contains(&pair) {
                    continue;
                }
                let Some(j) = self.index(cid) else {
                    self.people[i].law.courting = None;
                    continue;
                };
                if !eligible(&self.people[j])
                    || self.people[i].law.is_estranged(cid)
                    || self.people[j].spouse.is_some()
                {
                    self.people[i].law.courting = None;
                    continue;
                }
                if self.people[j].law.courting.is_some_and(|(other, _)| other == pid) {
                    handled_pairs.insert(pair);
                }
                let bond = 0.5 * (self.people[i].attitude(cid) + self.people[j].attitude(self.people[i].id));
                let compat = 1.0
                    - 0.40 * (self.people[i].personality.sociability - self.people[j].personality.sociability).abs()
                    - 0.35 * (self.people[i].personality.patience - self.people[j].personality.patience).abs()
                    - 0.25 * (self.people[i].personality.agreeableness - self.people[j].personality.agreeableness).abs();
                if bond < -0.05 {
                    self.people[i].law.courting = None;
                    continue;
                }
                let keep_chance = (0.48 + 0.32 * compat + 0.25 * bond).clamp(0.15, 0.92);
                if self.people[j].law.rng.unit() < keep_chance {
                    let next = (prog + 1).min(4);
                    self.people[i].law.courting = Some((cid, next));
                    let pid = self.people[i].id;
                    if self.people[j].law.courting.is_none() {
                        self.people[j].law.courting = Some((pid, next));
                    } else if let Some((other_c, op)) = self.people[j].law.courting {
                        if other_c == pid {
                            self.people[j].law.courting = Some((pid, (op + 1).min(4)));
                        }
                    }
                    self.people[i].remember(self.day, cid, Interaction::Courtship, 0.07);
                    self.people[j].remember(self.day, pid, Interaction::Courtship, 0.07);
                    {
                        let (ida, idb) = (self.people[i].id, self.people[j].id);
                        self.people[i].signal_to(self.tick, Bubble::Heart, idb);
                        self.people[j].signal_to(self.tick, Bubble::Heart, ida);
                    }
                } else {
                    // Flört soğudu / reddedildi.
                    let pid = self.people[i].id;
                    let cname = self.people[j].name.clone();
                    let iname = self.people[i].name.clone();
                    self.people[i].law.courting = None;
                    if self.people[j].law.courting.is_some_and(|(id, _)| id == pid) {
                        self.people[j].law.courting = None;
                    }
                    self.people[i].law.courtship_cooldown.insert(cid, self.day + 35);
                    self.people[i].remember(self.day, cid, Interaction::CourtshipRejected, -0.08);
                    self.people[i].needs.belonging = (self.people[i].needs.belonging - 0.10).max(0.0);
                    self.people[i].needs.status = (self.people[i].needs.status - 0.05).max(0.0);
                    self.people[i].signal_to(self.tick, Bubble::BrokenHeart, cid);
                    self.people[i]
                        .law
                        .push_romance(format!("{}. gün: {cname} ile flört karşılık bulmadı", self.day + 1));
                    self.people[j]
                        .law
                        .push_romance(format!("{}. gün: {iname} ile yakınlaşma sona erdi", self.day + 1));
                    self.laws.stats.courtship_rejections += 1;
                }
                continue;
            }

            // Yeni flört başlatma isteği: düşük aidiyet + sosyallik + risk + evlilik/geçim olgunluğu (O8/SF04).
            let p = &self.people[i];
            if p.age() < 22.0 {
                continue;
            }
            let age_readiness = ((p.age() - 21.5) / 5.0).clamp(0.08, 1.0);
            let econ_readiness = ((p.coins as f32 + self.homes[p.home].coins as f32 / self.homes[p.home].members.max(1) as f32) / 1500.0).clamp(0.25, 1.15);
            let desire = ((0.11
                + 0.20 * (0.72 - p.needs.belonging).max(0.0)
                + 0.10 * p.personality.sociability
                + 0.06 * p.personality.risk)
                * age_readiness
                * econ_readiness)
                .clamp(0.012, 0.34);
            if self.people[i].law.rng.unit() >= desire {
                continue;
            }
            let pid = self.people[i].id;
            let best = (0..n)
                .filter_map(|j| {
                    if i == j {
                        return None;
                    }
                    let q = &self.people[j];
                    let p = &self.people[i];
                    if q.sex == p.sex
                        || !eligible(q)
                        || q.age() < 22.0
                        || self.isolated(q)
                        || q.home == p.home
                        || (p.age() - q.age()).abs() > 16.0
                        || p.law.is_estranged(q.id)
                        || p.law.courtship_cooldown.get(&q.id).is_some_and(|&d| d > self.day)
                        || q.law.courting.is_some_and(|(other, _)| other != pid)
                        || self.close_kin(p, q)
                    {
                        return None;
                    }
                    let bond = 0.5 * (p.attitude(q.id) + q.attitude(pid));
                    if bond < 0.02 {
                        return None;
                    }
                    let compat = 1.0
                        - 0.40 * (p.personality.sociability - q.personality.sociability).abs()
                        - 0.35 * (p.personality.patience - q.personality.patience).abs()
                        - 0.25 * (p.personality.agreeableness - q.personality.agreeableness).abs();
                    let feud_pen = self.feud_marriage_penalty(p.id, q.id);
                    let score = 0.65 * bond + 0.30 * compat + 0.05 * q.needs.status - feud_pen;
                    (score > 0.26).then_some((j, score, compat, bond))
                })
                .max_by(|a, b| a.1.total_cmp(&b.1).then(self.people[b.0].id.cmp(&self.people[a.0].id)));

            let Some((j, _, compat, bond)) = best else {
                continue;
            };
            let cid = self.people[j].id;
            self.laws.stats.courtships += 1;

            // Karşı tarafın ilk tepkisi: kabul (flört başlar) veya red (`Bubble::BrokenHeart`).
            let accept_prob = {
                let p = &self.people[i];
                let q = &self.people[j];
                (0.28
                    + 0.36 * compat
                    + 0.42 * q.attitude(pid)
                    + 0.18 * (0.65 - q.needs.belonging).max(0.0)
                    + 0.12 * p.law.reputation
                    + 0.08 * bond)
                    .clamp(0.12, 0.90)
            };
            let cname = self.people[j].name.clone();
            let iname = self.people[i].name.clone();
            if self.people[j].law.rng.unit() < accept_prob {
                self.people[i].law.courting = Some((cid, 1));
                self.people[j].law.courting = Some((pid, 1));
                self.people[i].remember(self.day, cid, Interaction::Courtship, 0.08);
                self.people[j].remember(self.day, pid, Interaction::Courtship, 0.08);
                self.people[i].needs.belonging = (self.people[i].needs.belonging + 0.10).min(1.0);
                self.people[j].needs.belonging = (self.people[j].needs.belonging + 0.10).min(1.0);
                {
                    let (ida, idb) = (self.people[i].id, self.people[j].id);
                    self.people[i].signal_to(self.tick, Bubble::Heart, idb);
                    self.people[j].signal_to(self.tick, Bubble::Heart, ida);
                }
                self.people[i]
                    .law
                    .push_romance(format!("{}. gün: {cname} ile flört başladı", self.day + 1));
                self.people[j]
                    .law
                    .push_romance(format!("{}. gün: {iname} ile flört başladı", self.day + 1));
            } else {
                self.people[i].law.courtship_cooldown.insert(cid, self.day + 35);
                self.people[i].remember(self.day, cid, Interaction::CourtshipRejected, -0.09);
                self.people[i].needs.belonging = (self.people[i].needs.belonging - 0.11).max(0.0);
                self.people[i].needs.status = (self.people[i].needs.status - 0.06).max(0.0);
                self.people[i].signal_to(self.tick, Bubble::BrokenHeart, cid);
                self.people[i]
                    .law
                    .push_romance(format!("{}. gün: {cname} yaklaşımını geri çevirdi", self.day + 1));
                self.laws.stats.courtship_rejections += 1;
            }
        }
    }

    /// Haftalık kıskançlık yasası (gen değil, durum):
    /// `ambition` yüksek + `status` düşük + `generosity` düşük + komşunun belirgin üstünlüğü
    /// → `Bubble::Jealous`, iftira/boykot/yeniden dağıtımcı oy zincirini besler.
    pub(in crate::sim) fn step_jealousy(&mut self) {
        if !self.laws.switches.jealousy {
            return;
        }
        let n = self.people.len();
        if n < 4 {
            return;
        }
        let wealths: Vec<f32> = self
            .people
            .iter()
            .map(|p| {
                let h = &self.homes[p.home];
                (p.coins as f32 + h.coins as f32 / h.members.max(1) as f32) / 100.0
            })
            .collect();
        let mayor_id = self.laws.stats.mayor_id;

        // Yüksek statülü / varlıklı öne çıkan yetişkinler (kıyas odağı).
        let mut prominent: Vec<(usize, f32)> = (0..n)
            .filter(|&j| self.people[j].age() >= 18.0)
            .map(|j| {
                let bonus = if mayor_id == Some(self.people[j].id) { 25.0 } else { 0.0 };
                (j, wealths[j] + 40.0 * self.people[j].needs.status + bonus)
            })
            .collect();
        prominent.sort_by(|a, b| b.1.total_cmp(&a.1).then(self.people[a.0].id.cmp(&self.people[b.0].id)));
        prominent.truncate(12);

        for i in 0..n {
            let p = &self.people[i];
            if p.age() < 18.0
                || p.confined(self.day, self.laws.stats.quarantine)
                || p.law.jealous_target(self.day).is_some()
            {
                continue;
            }
            if p.personality.ambition < 0.50
                || p.personality.generosity > 0.58
                || p.needs.status > 0.56
            {
                continue;
            }
            let pid = p.id;
            let my_wealth = wealths[i];
            let my_status = p.needs.status;
            let target = prominent.iter().find_map(|&(j, _)| {
                if j == i {
                    return None;
                }
                let q = &self.people[j];
                if q.home == p.home
                    || Some(q.id) == p.spouse
                    || p.children.contains(&q.id)
                    || p.parents.is_some_and(|a| a.contains(&q.id))
                {
                    return None;
                }
                let wealth_gap = wealths[j] > my_wealth * 1.45 + 12.0;
                let status_gap = q.needs.status > my_status + 0.18 || mayor_id == Some(q.id);
                if !(wealth_gap || status_gap) {
                    return None;
                }
                // Çok güvendiği yakın dosta kıskançlık daha zor ama imkânsız değil.
                let gap_strength = ((wealths[j] - my_wealth) / (my_wealth + 20.0)).clamp(0.0, 1.5)
                    + (q.needs.status - my_status).max(0.0) * 1.6;
                Some((j, gap_strength))
            });

            let Some((j, gap_strength)) = target else {
                continue;
            };
            let tid = self.people[j].id;
            let p = &mut self.people[i];
            let trust_brake = p.attitude(tid).max(0.0) * 0.14;
            let prob = ((p.personality.ambition - 0.45) * 0.28
                + (0.58 - p.personality.generosity) * 0.22
                + (0.56 - p.needs.status) * 0.20
                + 0.06 * gap_strength
                - 0.12 * p.personality.agreeableness
                - 0.08 * p.personality.devotion
                - trust_brake)
                .clamp(0.0, 0.28);
            if p.law.rng.unit() < prob {
                p.law.jealous_of = Some((tid, self.day + 35));
                p.law.last_jealous_target = Some(tid);
                p.law.ever_jealous = true;
                p.remember(self.day, tid, Interaction::Jealousy, -0.07);
                p.signal_to(self.tick, Bubble::Jealous, tid);
                self.laws.stats.jealousy_events += 1;
                // Nadiren (ilk birkaç veya çok keskin farkta) kronik kaydı (etiket kullanmadan).
                if self.laws.stats.jealousy_events == 1
                    || (self.laws.stats.jealousy_events % 45 == 0 && gap_strength > 0.8)
                {
                    let pname = p.name.clone();
                    let tname = self.people[j].name.clone();
                    self.chronicle.record_actors(
                        self.day,
                        vec![pid, tid],
                        format_args!(
                            "{pname}, varlığı ve saygınlığı yükselen {tname} karşısında uzaklaşıp homurdanmaya başladı."
                        ),
                    );
                }
            }
        }
    }

    /// Kamu mekanında (meyhane, pazar, şenlik) kavga ve intikam yasası (`Activity::Fighting`).
    ///
    /// - Sarhoşluk yok, saldırganlık genomu yok: düşük `agreeableness` + yüksek `grudges` +
    ///   aşağılanma/ihanet/küslük/tükenmişlik birleşiminden nadir doğar (hedef bant: 100 kişi
    ///   başına yılda 1–12 kavga).
    /// - Yaralanma sağlığı düşürür; tanık varsa meclise bildirilir; kaybedene `ShockKind::FightLoss`.
    pub(in crate::sim) fn resolve_fights(&mut self, venue: Tile, festival: bool) {
        if !self.laws.switches.fights {
            return;
        }
        let radius = if venue == self.tavern { 5 } else { 10 };
        let crowd: Vec<usize> = self
            .people
            .iter()
            .enumerate()
            .filter(|(_, p)| {
                self.distance(p.tile, venue) <= radius
                    && p.age() >= 16.0
                    && !p.confined(self.day, self.laws.stats.quarantine)
                    && p.needs.health > 0.35
                    && matches!(
                        p.activity,
                        Activity::Socializing
                            | Activity::Trading
                            | Activity::Celebrating
                            | Activity::Protesting
                    )
            })
            .map(|(i, _)| i)
            .collect();
        if crowd.len() < 2 {
            return;
        }
        let mut fought_today: Vec<usize> = Vec::new();
        for &i in &crowd {
            if fought_today.contains(&i) {
                continue;
            }
            let p = &self.people[i];
            // Hızlı ön eleme: uyumlu veya yakın zamanda kavga etmiş kişi hemen yeni kavga çıkarmaz.
            if p.personality.agreeableness > 0.58 && p.personality.grudges < 0.55 {
                continue;
            }
            if p.memory.iter().rev().any(|m| {
                m.kind == Interaction::Fight && self.day.saturating_sub(m.day) < 12
            }) {
                continue;
            }
            let burnout_push = if p.needs.fun < 0.28 { 0.14 } else { 0.0 };
            let safety_strain = 0.08 * (0.45 - p.needs.safety).max(0.0);
            // Kalabalıkta husumet / ihanet / aşağılanma geçmişi olan uygun hedefleri bul (taban kuralı).
            let eligible_targets: Vec<(usize, f32, bool)> = crowd
                .iter()
                .copied()
                .filter(|&j| j != i && !fought_today.contains(&j) && self.people[j].home != p.home)
                .filter_map(|j| {
                    let q = &self.people[j];
                    let trust = p.attitude(q.id);
                    let estranged = p.law.is_estranged(q.id);
                    let jealous = p.law.jealous_target(self.day) == Some(q.id);
                    let recent_wound = p.memory.iter().rev().any(|m| {
                        m.other == q.id
                            && self.day.saturating_sub(m.day) <= 45
                            && matches!(
                                m.kind,
                                Interaction::Fight
                                    | Interaction::ShortWeight
                                    | Interaction::FalseGossip
                                    | Interaction::Default
                                    | Interaction::Theft
                                    | Interaction::CourtshipRejected
                            )
                    });
                    if !estranged && !recent_wound && !jealous && trust > -0.18 {
                        return None;
                    }
                    let revenge = p.memory.iter().rev().any(|m| {
                        m.other == q.id && m.kind == Interaction::Fight && self.day.saturating_sub(m.day) <= 60
                    });
                    // Kavgacıdan korkan kişi (intikam/kan davası hariç) ona kafa tutmaktan çekinir.
                    let fear_brake = if self.laws.switches.power_status && !revenge {
                        self.power.fear_of(p.id, q.id) * 0.45
                    } else {
                        0.0
                    };
                    let provocation = ((-trust).max(0.0) * 0.40
                        + if estranged { 0.25 } else { 0.0 }
                        + if recent_wound { 0.24 } else { 0.0 }
                        + if revenge { 0.20 } else { 0.0 }
                        + if jealous { 0.12 } else { 0.0 }
                        - fear_brake)
                        .max(0.0);
                    if provocation <= 0.02 {
                        return None;
                    }
                    Some((j, provocation, revenge))
                })
                .collect();

            let Some(&(base_j, base_prov, base_revenge)) = eligible_targets
                .iter()
                .max_by(|a, b| a.1.total_cmp(&b.1))
            else {
                continue;
            };

            // G6: Faz 2 sinyali (G4 karşılık niyeti + G2 haraç gerilimi <= 0.15) yalnız mevcut
            // uygun hedefler arasındaki tercihi değiştirebilir; yeni kavga fırsatı doğurmaz!
            let (j, provocation, revenge, power_add, feud_ret, ext_tens, fight_ctx) =
                if self.laws.switches.power_violence_guardrail {
                    eligible_targets
                        .iter()
                        .map(|&(cand_j, bprov, rev)| {
                            let (p_add, ret_i, ext_t, ctx) =
                                self.power_fight_signal(i, cand_j, bprov);
                            (cand_j, bprov + p_add, rev, p_add, ret_i, ext_t, ctx)
                        })
                        .max_by(|a, b| a.1.total_cmp(&b.1))
                        .unwrap()
                } else {
                    (
                        base_j,
                        base_prov,
                        base_revenge,
                        0.0,
                        0.0,
                        0.0,
                        crate::power::FightContext::Ordinary,
                    )
                };

            let penalty_deter = 0.12 * self.laws.stats.penalty;
            let active_guards = self.active_guard_indices();
            let guard_deter_mul = if active_guards.is_empty() { 1.0 } else { 0.65 };
            let crowd_factor = if festival { 1.25 } else { 1.0 };
            let calc_chance = |prov: f32| {
                let raw = ((0.55 - p.personality.agreeableness).max(0.0) * 0.16
                    + p.personality.grudges * 0.11
                    + p.personality.risk * 0.05
                    // Araçsal/yırtıcı şiddet eğilimi (düşük H × yüksek risk × fiziksel güç):
                    + (1.0 - p.personality.honesty) * p.personality.risk * p.genome.constitution * 0.06
                    + prov * 0.14
                    + burnout_push
                    + safety_strain
                    - 0.08 * p.personality.patience
                    // Öz-denetim freni (Gottfredson & Hirschi 1990): çalışkanlık dürtüsel kavgayı bastırır.
                    - 0.06 * p.personality.diligence
                    - 0.06 * p.personality.devotion
                    - penalty_deter)
                    * crowd_factor
                    * guard_deter_mul;
                (raw * 0.135).clamp(0.0, 0.055)
            };
            let base_chance = calc_chance(base_prov);
            let new_chance = calc_chance(provocation);
            let chance = if self.laws.switches.power_violence_guardrail
                && (power_add > 0.0 || j != base_j)
            {
                let k_local = self.institutional_indices(i).0;
                base_chance.min(new_chance) * (1.0 - 0.25 * k_local)
            } else {
                base_chance
            };
            if self.people[i].law.rng.unit() >= chance {
                continue;
            }

            // Kavga gerçekleşir!
            fought_today.push(i);
            fought_today.push(j);
            match fight_ctx {
                crate::power::FightContext::Ordinary => self.power.stats.fights_ordinary += 1,
                crate::power::FightContext::Extortion => self.power.stats.fights_extortion += 1,
                crate::power::FightContext::Feud => self.power.stats.fights_feud += 1,
                crate::power::FightContext::Overlap => self.power.stats.fights_overlap += 1,
            }
            let fight_reason = if self.laws.switches.causal_trace {
                let pa = &self.people[i];
                // Yeni hedefin etkisi yalnız hedef seçimindedir; girişimin üst sınırı taban formülüdür.
                let target_note = if power_add > 0.0 {
                    format!("; hedef puanına güç katkısı {power_add:.3} (dava {feud_ret:.3}, haraç {ext_tens:.3}: ham sinyaller)")
                } else {
                    String::new()
                };
                let tr = build_trace(
                    self.day,
                    CausalKind::Fight,
                    format!("Kavgaya tutuştu{target_note}"),
                    &[
                        ("taban hedefin tahriki", 0.14 * base_prov),
                        ("kin ve düşük uyumluluk", pa.personality.grudges * 0.11 + (0.55 - pa.personality.agreeableness).max(0.0) * 0.16),
                        ("risk eğilimi", pa.personality.risk * 0.05),
                        ("tükenmişlik", burnout_push),
                        ("güvenlik gerilimi", safety_strain),
                    ],
                );
                let phrase = tr.factors_phrase();
                self.people[i].law.push_decision(tr);
                Some(phrase)
            } else {
                None
            };
            let (aid, bid) = (self.people[i].id, self.people[j].id);
            let strength = |q: &Person| {
                let prime = 1.0 - ((q.age() - 30.0).abs() / 42.0).min(0.55);
                0.42 * q.genome.constitution
                    + 0.34 * q.needs.health
                    + 0.14 * prime
                    + 0.10 * q.personality.risk
            };
            let a_draw = self.people[i].law.rng.unit();
            let b_draw = self.people[j].law.rng.unit();
            let sa = strength(&self.people[i]) + 0.18 * a_draw;
            let sb = strength(&self.people[j]) + 0.18 * b_draw;
            let (winner, loser) = if sa >= sb { (i, j) } else { (j, i) };

            // Kavga kademesi: çoğu kavga itişme ve yumrukla biter. Sopa/taşa ya da bıçağa
            // geçiş, iki taraftan daha öfkelisinin kini, kan davası, meyhane çıkışı ve geçmiş
            // şiddetiyle artar; kalabalık ve bekçi araya girip kavgayı ayırır.
            let guard_near = active_guards
                .iter()
                .any(|&gi| gi != i && gi != j && self.distance(self.people[gi].tile, venue) <= 22);
            let bystanders = crowd.len().saturating_sub(2) as f32;
            let restraint = ((1.0 - (-bystanders / 4.0).exp()) * 0.55
                + if guard_near { 0.25 } else { 0.0 })
            .min(0.85);
            let at_tavern = venue == self.tavern;
            let feud_fight = matches!(
                fight_ctx,
                crate::power::FightContext::Feud | crate::power::FightContext::Overlap
            );
            let volatility = |q: &Person| {
                0.10 * q.personality.grudges
                    + 0.08 * (1.0 - q.personality.agreeableness)
                    + 0.05 * q.personality.risk
                    + if q.law.fight_wins >= 3 { 0.04 } else { 0.0 }
                    + if q.law.convictions > 0 { 0.05 } else { 0.0 }
            };
            let arm_prob = |a: &Person, b: &Person, rev: bool| {
                ((0.02
                    + volatility(a).max(volatility(b))
                    + if rev { 0.10 } else { 0.0 }
                    + if feud_fight { 0.06 } else { 0.0 }
                    + if at_tavern { 0.05 } else { 0.0 })
                    * (1.0 - restraint))
                    .clamp(0.0, 0.5)
            };
            let mut p_arm = arm_prob(&self.people[i], &self.people[j], revenge);
            // G6: güç sinyali hedefi değiştirdiyse şiddet kademesi taban hedefin kademesini aşamaz.
            if self.laws.switches.power_violence_guardrail && j != base_j {
                p_arm = p_arm.min(arm_prob(&self.people[i], &self.people[base_j], base_revenge));
            }
            let esc = if volatility(&self.people[i]) >= volatility(&self.people[j]) { i } else { j };
            let arm_draw = self.people[esc].law.rng.unit();
            let weapon: u8 = if arm_draw < p_arm {
                let blade = 0.12
                    + if revenge || feud_fight { 0.30 } else { 0.0 }
                    + 0.10 * (1.0 - self.people[esc].personality.honesty);
                if self.people[esc].law.rng.unit() < blade { 2 } else { 1 }
            } else {
                0
            };
            let sev_draw = self.people[loser].law.rng.unit();
            let frail = 1.0 - self.people[loser].genome.constitution;
            let gap = (sa - sb).abs();
            let injury_loser = match weapon {
                0 => 0.06 + 0.08 * frail + 0.05 * (gap - 0.12).max(0.0),
                1 => 0.18 + 0.14 * sev_draw + 0.10 * frail,
                _ => 0.28 + 0.20 * sev_draw + 0.10 * frail,
            } * (1.0 - 0.30 * restraint);
            let injury_winner = 0.03 + 0.04 * (1.0 - self.people[winner].genome.constitution);
            self.people[loser].needs.health = (self.people[loser].needs.health - injury_loser).max(0.05);
            self.people[winner].needs.health = (self.people[winner].needs.health - injury_winner).max(0.25);
            let wounded = weapon > 0 && injury_loser >= 0.18;
            if wounded {
                let by = self.people[winner].id;
                let w = &mut self.people[loser].law.wound;
                let sev = (injury_loser + w.as_ref().map_or(0.0, |o| o.severity)).min(0.9);
                *w = Some(crate::sim::laws::Wound {
                    severity: sev,
                    peak: sev,
                    infected: false,
                    by,
                    weapon,
                    day: self.day,
                    tended_by: None,
                });
            }
            self.people[winner].law.fight_wins = self.people[winner].law.fight_wins.saturating_add(1);

            // Faz 2 (G1): gözlenen güç ve zarar korkusu (kazanana karşı, kaybedene karşı-kanıt!).
            let fight_ev_id = self.power.alloc_event_id();
            let (wid_g1, lid_g1) = (self.people[winner].id, self.people[loser].id);
            self.record_fear_evidence(
                fight_ev_id,
                lid_g1,
                wid_g1,
                1.0,
                (0.55 + 0.35 * injury_loser).clamp(0.3, 1.0),
            );
            for &w in &crowd {
                if w == i || w == j {
                    continue;
                }
                let w_id = self.people[w].id;
                self.record_fear_evidence(
                    fight_ev_id,
                    w_id,
                    wid_g1,
                    1.0,
                    (0.28 + 0.30 * injury_loser).clamp(0.2, 0.85),
                );
                // Bıçağın çekildiğini gören yakın tanık kanlı şiddete tanık olmuştur.
                if weapon == 2 && self.distance(self.people[w].tile, venue) <= 12 {
                    self.apply_personality_shock(w, ShockKind::ViolenceWitnessed);
                }
            }
            self.apply_fear_counter_evidence(lid_g1, None);

            for (k, other) in [(i, bid), (j, aid)] {
                let p = &mut self.people[k];
                p.activity = Activity::Fighting;
                p.indoors = false;
                p.law.fighting_until = self.tick + 18;
                p.needs.energy = (p.needs.energy - 0.18).max(0.0);
                p.needs.safety = (p.needs.safety - 0.14).max(0.0);
                p.needs.belonging = (p.needs.belonging - 0.06).max(0.0);
                p.remember(self.day, other, Interaction::Fight, -0.34);
                p.law.ever_fought = true;
                p.signal_to(self.tick, Bubble::Angry, other);
            }
            self.people[i].law.reputation = (self.people[i].law.reputation - 0.05).max(-1.0);
            self.people[loser].needs.status = (self.people[loser].needs.status - 0.12).max(0.0);
            self.laws.stats.fights += 1;
            self.record_crime_day();
            self.apply_personality_shock(loser, ShockKind::FightLoss);
            self.ripple_friend_distrust(j, aid, 0.16);

            // Yakındaki izleyicilerin güvenlik hissi düşer; tanık meclise bildirir.
            let mut witness: Option<usize> = None;
            for &w in &crowd {
                if w == i || w == j {
                    continue;
                }
                self.people[w].needs.safety = (self.people[w].needs.safety - 0.06).max(0.0);
                if witness.is_none_or(|cur| {
                    self.people[w].personality.honesty + self.people[w].personality.devotion
                        > self.people[cur].personality.honesty + self.people[cur].personality.devotion
                }) {
                    witness = Some(w);
                }
            }
            let mut reported = false;
            let guard_witness = active_guards
                .iter()
                .copied()
                .find(|&gi| gi != i && gi != j && self.distance(self.people[gi].tile, venue) <= 22);
            if let Some(gw) = guard_witness {
                let wid = self.people[gw].id;
                self.laws.services.guard_catches_total += 1;
                self.people[gw].signal(self.tick, Bubble::Shield);
                self.laws.complaints.push(Complaint::Fight(aid, bid, wid));
                reported = true;
            } else if let Some(w) = witness {
                let wid = self.people[w].id;
                let w_fear = if self.laws.switches.power_status {
                    self.power.fear_of(wid, wid_g1)
                } else {
                    0.0
                };
                let (coll_sup, _) = self.collective_support_for(w);
                // Tanık kavgacıyı şikâyet edebilir, ancak korku yüksekse (ve ortak desteği yoksa) susabilir.
                let report_prob = (0.38
                    + 0.24 * self.people[w].personality.honesty
                    + 0.18 * self.people[w].personality.devotion
                    + 0.18 * coll_sup
                    - 0.20 * self.people[w].attitude(aid).max(0.0)
                    - 0.52 * w_fear)
                .clamp(0.05, 0.88);
                if self.people[w].law.rng.unit() < report_prob {
                    self.laws.complaints.push(Complaint::Fight(aid, bid, wid));
                    reported = true;
                } else if w_fear >= 0.28 {
                    self.people[w].needs.safety = (self.people[w].needs.safety - 0.06).max(0.0);
                }
            }
            // Cezasızlık / güç zehirlenmesi (Bandura 1973; Keltner 2003):
            // Kavgayı kazanıp (veya öldürüp) şikâyet edilmeyen fail zamanla daha cüretkâr ve sert hâle gelir.
            if !reported {
                self.apply_personality_shock(winner, ShockKind::Impunity);
            }

            // Kronik: ağır yaralama her zaman; sıradan kavga yılda en fazla 1 seçkin satır.
            let year = self.day / u64::from(DAYS_PER_YEAR);
            let place = if festival {
                "şenlik meydanında"
            } else if venue == self.tavern {
                "meyhane önünde"
            } else {
                "pazar meydanında"
            };
            if wounded {
                let wname = self.people[winner].name.clone();
                let lname = self.people[loser].name.clone();
                let arm = if weapon == 2 { "bıçakla" } else { "sopayla" };
                let old = if revenge { "eski husumetle çıkan " } else { "" };
                self.chronicle.record_with_reason(
                    self.day,
                    vec![wid_g1, lid_g1],
                    format_args!(
                        "{wname}, {place} {old}kavgada {lname}{} {arm} ağır yaraladı.",
                        crate::sim::belirtme_eki(&lname)
                    ),
                    fight_reason.clone(),
                );
                self.people[winner].law.reputation = (self.people[winner].law.reputation - 0.15).max(-1.0);
            } else if self.laws.stats.fights == 1 || self.laws.last_fight_chronicle_year != Some(year) {
                self.laws.last_fight_chronicle_year = Some(year);
                let aname = self.people[i].name.clone();
                let bname = self.people[j].name.clone();
                let lname = self.people[loser].name.clone();
                let note = if revenge {
                    format!("{aname}, eski husumetle {place} {bname} ile kavgaya tutuştu; {lname} yaralandı.")
                } else {
                    format!("{aname} ile {bname} {place} kavgaya tutuştu; {lname} yaralandı.")
                };
                self.chronicle
                    .record_with_reason(self.day, vec![aid, bid], note, fight_reason.clone());
            }
            // Faz 2 (G4): ağır yaralama (>= 0.20 sağlık kaybı) kan davası açabilir.
            if injury_loser >= 0.20 {
                let b_cents = self.basic_food_basket_cents();
                self.try_open_feud(
                    fight_ev_id,
                    wid_g1,
                    lid_g1,
                    0.70,
                    5 * b_cents,
                    "ağır yaralanmalı kavga",
                );
            }
            // Tek mekânda aynı akşam en fazla 1 kavga (gerçekçi nadirlik).
            break;
        }
        self.check_estrangements();
    }

    /// Akşam yürüyüşü için bireysel ziyaret veya flört hedefi seçer (eğer uygun varsa).
    pub(in crate::sim) fn pick_evening_social_target(&mut self, i: usize) -> Option<(Tile, Activity, bool)> {
        let p = &self.people[i];
        if p.age() < 14.0 || p.confined(self.day, self.laws.stats.quarantine) {
            return None;
        }
        // 1. Etkin flört varsa buluşma (`Activity::Courting`).
        if let Some((cid, _)) = p.law.courting {
            if let Some(j) = self.index(cid) {
                if !self.people[j].confined(self.day, self.laws.stats.quarantine)
                    && !p.law.is_estranged(cid)
                {
                    let goal = if self.day % 2 == 0 {
                        self.home_door(self.people[j].home)
                    } else {
                        self.market
                    };
                    self.people[i].law.visit_target = Some(cid);
                    return Some((goal, Activity::Courting, false));
                }
            }
        }
        // 2. Bireysel arkadaş ziyareti (ev kapısı veya meyhane).
        let needs_company = p.needs.belonging < 0.76 || p.needs.social < 0.68 || p.needs.fun < 0.64;
        if !needs_company {
            return None;
        }
        let pid = p.id;
        let my_home = p.home;
        let friends = self.close_friends(i);
        // Mevcut yakın arkadaşı ziyaret et veya yeni tanışıklık kur.
        let chosen = if !friends.is_empty() && self.people[i].law.rng.unit() < 0.72 {
            let pick = self.people[i].law.rng.index(friends.len());
            let (j, fid, _) = friends[pick];
            if self.people[j].home != my_home
                && !self.people[j].confined(self.day, self.laws.stats.quarantine)
                && !self.people[i].law.is_estranged(fid)
                && (!self.laws.switches.power_status || self.power.fear_of(pid, fid) < 0.35)
            {
                Some((j, fid))
            } else {
                None
            }
        } else {
            // Yakın komşu veya iş arkadaşıyla yeni dostluk kurma adımı.
            let my_door = self.home_door(my_home);
            let mut pool: Vec<(usize, u32)> = self
                .people
                .iter()
                .enumerate()
                .filter(|&(j, q)| {
                    j != i
                        && q.home != my_home
                        && q.age() >= 14.0
                        && Some(q.id) != self.people[i].spouse
                        && !q.confined(self.day, self.laws.stats.quarantine)
                        && !self.people[i].law.is_estranged(q.id)
                        && self.people[i].attitude(q.id) > -0.10
                        && (self.distance(my_door, self.home_door(q.home)) <= 24
                            || q.job == self.people[i].job && q.job != Job::Rest)
                })
                .map(|(j, q)| (j, q.id))
                .collect();
            if pool.is_empty() {
                None
            } else {
                pool.sort_by_key(|&(_, id)| id);
                let idx = self.people[i].law.rng.index(pool.len());
                Some(pool[idx])
            }
        };
        let (j, fid) = chosen?;
        if fid == pid {
            return None;
        }
        self.people[i].law.visit_target = Some(fid);
        let door = self.home_door(self.people[j].home);
        Some((door, Activity::Socializing, false))
    }
}

use serde::Serialize;
use std::cmp::Ordering;

pub fn median(mut x: Vec<f64>) -> Option<f64> {
    if x.is_empty() {
        return None;
    }
    x.sort_by(f64::total_cmp);
    Some((x[(x.len() - 1) / 2] + x[x.len() / 2]) / 2.)
}

fn bootstrap(d: &[f64]) -> Option<[f64; 2]> {
    if d.len() < 2 {
        return None;
    }
    let mut rng = 0xa126_94a8_d72b_fdd9_u64;
    let mut draw = || {
        rng = rng.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = rng;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
        ((u128::from(z ^ (z >> 31)) * d.len() as u128) >> 64) as usize
    };
    let mut medians: Vec<_> = (0..10_000)
        .map(|_| median(d.iter().map(|_| d[draw()]).collect()).unwrap())
        .collect();
    medians.sort_by(f64::total_cmp);
    Some([medians[249], medians[9749]])
}

#[derive(Debug, Serialize)]
pub struct Wilcoxon {
    pub nonzero_n: usize,
    pub w_plus: f64,
    pub p: f64,
    pub method: &'static str,
}

fn wilcoxon(d: &[f64]) -> Wilcoxon {
    let mut d: Vec<_> = d.iter().copied().filter(|x| *x != 0.).collect();
    d.sort_by(|a, b| a.abs().total_cmp(&b.abs()));
    let mut ranks = Vec::new();
    let mut plus = 0;
    let mut i = 0;
    while i < d.len() {
        let j = i + d[i..].partition_point(|x| x.abs() == d[i].abs());
        let twice_rank = i + 1 + j;
        for x in &d[i..j] {
            ranks.push(twice_rank);
            if *x > 0. {
                plus += twice_rank;
            }
        }
        i = j;
    }
    let total: usize = ranks.iter().sum();
    let (p, method) = if d.len() <= 50 {
        let mut counts = vec![0_u64; total + 1];
        counts[0] = 1;
        let mut reached = 0;
        for r in ranks {
            for w in (0..=reached).rev() {
                counts[w + r] += counts[w];
            }
            reached += r;
        }
        let tail: u64 = counts[..=plus.min(total - plus)].iter().sum();
        (
            (2. * tail as f64 / (1_u64 << d.len()) as f64).min(1.),
            "exact_sign_permutation",
        )
    } else {
        let sd = ranks
            .iter()
            .map(|r| (*r as f64).powi(2))
            .sum::<f64>()
            .sqrt()
            / 2.;
        let z = ((plus as f64 - total as f64 / 2.).abs() - 1.).max(0.) / sd;
        let t = 1. / (1. + 0.2316419 * z);
        let tail = (-z * z / 2.).exp() / (2. * std::f64::consts::PI).sqrt()
            * t
            * (0.319381530
                + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
        ((2. * tail).min(1.), "normal_tie_adjusted")
    };
    Wilcoxon {
        nonzero_n: d.len(),
        w_plus: plus as f64 / 2.,
        p,
        method,
    }
}

fn cliffs(treatment: &[f64], control: &[f64]) -> f64 {
    let mut control = control.to_vec();
    control.sort_by(f64::total_cmp);
    let score: f64 = treatment
        .iter()
        .map(|t| {
            let less = control.partition_point(|c| c < t);
            let greater = control.len() - control.partition_point(|c| c <= t);
            less as f64 - greater as f64
        })
        .sum();
    score / (treatment.len() as f64 * control.len() as f64)
}

pub fn holm(p: &mut [(usize, f64)]) -> Vec<(usize, f64)> {
    p.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(Ordering::Equal));
    let mut previous = 0_f64;
    p.iter()
        .enumerate()
        .map(|(i, &(key, p_value))| {
            previous = previous.max((p_value * (p.len() - i) as f64).min(1.));
            (key, previous)
        })
        .collect()
}

#[derive(Serialize)]
pub struct Comparison {
    pub condition: String,
    pub control: String,
    pub metric: &'static str,
    pub differences_by_seed: Vec<(u64, f64)>,
    pub median_difference: Option<f64>,
    pub bootstrap95: Option<[f64; 2]>,
    pub wilcoxon: Option<Wilcoxon>,
    pub cliffs_delta: Option<f64>,
    pub holm_p: Option<f64>,
    pub paired_wins: usize,
    pub paired_losses: usize,
    pub paired_ties: usize,
    pub paired_n: usize,
    pub missing_pairs: usize,
    pub extinct_pairs: usize,
    pub paired_effect: Option<f64>,
}

#[allow(dead_code)]
pub fn compare(
    condition: &str,
    control: &str,
    metric: &'static str,
    pairs: &[(u64, f64, f64)],
) -> Comparison {
    compare_counts(condition, control, metric, pairs, 0, 0)
}

pub fn compare_counts(
    condition: &str,
    control: &str,
    metric: &'static str,
    pairs: &[(u64, f64, f64)],
    missing_pairs: usize,
    extinct_pairs: usize,
) -> Comparison {
    let (a, b): (Vec<_>, Vec<_>) = pairs.iter().map(|&(_, a, b)| (a, b)).unzip();
    let differences_by_seed: Vec<_> = pairs.iter().map(|&(seed, a, b)| (seed, a - b)).collect();
    let d: Vec<_> = differences_by_seed.iter().map(|&(_, d)| d).collect();
    let (paired_wins, paired_losses, paired_ties) = pairs.iter().fold((0, 0, 0), |(w, l, t), &(_, a, b)| {
        if a > b { (w + 1, l, t) } else if a < b { (w, l + 1, t) } else { (w, l, t + 1) }
    });
    // Eşli etki yalnız sıfır olmayan eşlerden: (kazanım − kayıp) / eşleşen.
    let paired_effect = (paired_wins + paired_losses > 0)
        .then(|| (paired_wins as f64 - paired_losses as f64) / (paired_wins + paired_losses) as f64);
    Comparison {
        condition: condition.into(),
        control: control.into(),
        metric,
        median_difference: median(d.clone()),
        bootstrap95: bootstrap(&d),
        wilcoxon: (!d.is_empty()).then(|| wilcoxon(&d)),
        cliffs_delta: (!d.is_empty()).then(|| cliffs(&a, &b)),
        paired_wins,
        paired_losses,
        paired_ties,
        paired_n: pairs.len(),
        missing_pairs,
        extinct_pairs,
        paired_effect,
        differences_by_seed,
        holm_p: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn matching_changes_only_paired_effect() {
        let a = compare("a", "b", "x", &[(1,1.,1.), (2,2.,2.), (3,3.,3.)]);
        let b = compare("a", "b", "x", &[(1,2.,1.), (2,3.,2.), (3,1.,3.)]);
        assert_eq!(a.cliffs_delta, b.cliffs_delta);
        let ja = serde_json::to_value(a).unwrap();
        let jb = serde_json::to_value(b).unwrap();
        assert_eq!(ja["paired_ties"], 3);
        assert_eq!(ja["paired_n"], 3);
        assert_eq!(ja["missing_pairs"], 0);
        assert_eq!(ja["extinct_pairs"], 0);
        assert_eq!(jb["paired_effect"], 1./3.);
        let c = compare_counts("a", "b", "x", &[(1, 2., 1.)], 2, 1);
        let jc = serde_json::to_value(c).unwrap();
        assert_eq!(jc["paired_n"], 1);
        assert_eq!(jc["missing_pairs"], 2);
        assert_eq!(jc["extinct_pairs"], 1);
    }
    #[test]
    fn signed_ranks_with_zeros_and_ties() {
        let r = wilcoxon(&[1., 1., 2., 0.]);
        assert_eq!((r.nonzero_n, r.w_plus, r.p), (3, 6., 0.25));
        assert_eq!(wilcoxon(&[1., -1., 0.]).p, 1.);
        assert_eq!(wilcoxon(&[0., 0.]).p, 1.);
        assert!(wilcoxon(&[1.; 60]).p < 1e-10);
    }
    #[test]
    fn paired_bootstrap_delta_and_holm() {
        let c = compare("a", "b", "test", &[(1, 3., 2.), (2, 3., 2.)]);
        assert_eq!(c.median_difference, Some(1.));
        assert_eq!(c.bootstrap95, Some([1., 1.]));
        assert_eq!(c.cliffs_delta, Some(1.));
        assert_eq!(cliffs(&[1., 2.], &[1., 2.]), 0.);
        assert_eq!(
            holm(&mut [(2, 0.04), (1, 0.03), (0, 0.01)]),
            [(0, 0.03), (1, 0.06), (2, 0.06)]
        );
    }
}

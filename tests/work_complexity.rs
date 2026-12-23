//! Multi-scale operation work evidence for the broad-phase comparison.
//!
//! These tests feed the broad-phase `operations` in
//! `.performance/contract.json` through `scripts/collect-work-evidence.sh`.
//! Every scale point checks correctness first (identical candidate-pair sets
//! across all algorithms, equal to the all-pairs oracle) and only then records
//! deterministic operation counts. Nothing here reads a clock.
//!
//! When `COLLISION_LAB_WORK_EVIDENCE_DIR` is set, the tests write
//! `<operation>.json` fragments and leave the declared bounds to
//! `coding-tooling performance work`. Without it, they assert the same bounds
//! (and some stricter, exact ones) themselves, so plain `cargo test` catches a
//! regression to all-pairs work.

use collision_lab::workloads::{MovingScene, TiledScene};
use collision_lab::{Algorithm, Scenario};
use spatial_kernels::BroadPhaseResult;

/// One scale point: `(dimensions, metrics)` as `(name, value)` pairs.
type WorkSample = (Vec<(&'static str, u64)>, Vec<(&'static str, u64)>);

/// Directory that `scripts/collect-work-evidence.sh` sets to collect
/// `coding-tooling/work-evidence/v1` samples.
fn work_evidence_dir() -> Option<std::path::PathBuf> {
    std::env::var_os("COLLISION_LAB_WORK_EVIDENCE_DIR").map(Into::into)
}

/// Writes one operation's samples as `<dir>/<operation>.json`.
fn write_work_evidence(dir: &std::path::Path, operation: &str, samples: &[WorkSample]) {
    fn fields(pairs: &[(&str, u64)]) -> String {
        pairs
            .iter()
            .map(|(name, value)| format!("\"{name}\":{value}"))
            .collect::<Vec<_>>()
            .join(",")
    }
    let samples = samples
        .iter()
        .map(|(dimensions, metrics)| {
            format!(
                "{{\"dimensions\":{{{}}},\"metrics\":{{{}}}}}",
                fields(dimensions),
                fields(metrics)
            )
        })
        .collect::<Vec<_>>()
        .join(",");
    std::fs::write(
        dir.join(format!("{operation}.json")),
        format!("{{\"id\":\"{operation}\",\"samples\":[{samples}]}}\n"),
    )
    .expect("work evidence directory must be writable");
}

/// The marginal-rate `linear` rule from coding-tooling's work-complexity
/// contract: no later interval may add more work per added unit than the
/// first interval did.
fn assert_linear(name: &str, points: &[(u64, u64)]) {
    let [(x0, v0), (x1, v1), ..] = points else {
        panic!("{name} needs at least two scale points");
    };
    let reference = (*v1 as i128 - *v0 as i128).max(0);
    let first_width = *x1 as i128 - *x0 as i128;
    for window in points.windows(2).skip(1) {
        let [(xa, va), (xb, vb)] = [window[0], window[1]].map(|(x, v)| (x as i128, v as i128));
        assert!(
            (vb - va) * first_width <= reference * (xb - xa),
            "{name} grows faster than linearly between {xa} and {xb}: {va} -> {vb} \
             (first interval {x0} -> {x1}: {v0} -> {v1})"
        );
    }
}

fn metric(sample: &WorkSample, name: &str) -> u64 {
    sample
        .1
        .iter()
        .find(|(metric, _)| *metric == name)
        .map(|(_, value)| *value)
        .unwrap_or_else(|| panic!("sample is missing metric {name}"))
}

fn series(samples: &[WorkSample], name: &str) -> Vec<(u64, u64)> {
    samples
        .iter()
        .map(|sample| (sample.0[0].1, metric(sample, name)))
        .collect()
}

fn ceil_log2(value: u64) -> u64 {
    u64::from(u64::BITS - (value.max(1) - 1).leading_zeros())
}

// ---------------------------------------------------------------------------
// Fixed-density broad-phase family
// ---------------------------------------------------------------------------

/// Metric name for one algorithm's AABB tests.
const fn aabb_metric(algorithm: Algorithm) -> &'static str {
    match algorithm {
        Algorithm::Naive => "naive-aabb-tests",
        Algorithm::UniformGrid => "uniform-grid-aabb-tests",
        Algorithm::Octree => "octree-aabb-tests",
        Algorithm::SweepAndPrune => "sweep-and-prune-aabb-tests",
        Algorithm::StaticBvh => "static-bvh-aabb-tests",
        Algorithm::DynamicAabbTree => "dynamic-aabb-tree-aabb-tests",
    }
}

/// Runs every algorithm on the fixed-density family. Correctness gate first:
/// the naive all-pairs reference is the oracle and every other algorithm must
/// produce the identical sorted candidate-pair set.
fn broad_phase_samples(scenario: Scenario) -> Vec<WorkSample> {
    TiledScene::TILES_PER_AXIS
        .into_iter()
        .map(|tiles_per_axis| {
            let scene = TiledScene::new(scenario, tiles_per_axis);
            let objects = scene.bodies().len() as u64;
            let results: Vec<(Algorithm, BroadPhaseResult)> = Algorithm::ALL
                .into_iter()
                .map(|algorithm| (algorithm, scene.run(algorithm)))
                .collect();
            let (_, oracle) = &results[0];
            assert_eq!(results[0].0, Algorithm::Naive);
            for (algorithm, result) in &results {
                assert_eq!(
                    result.pairs,
                    oracle.pairs,
                    "{} candidate pairs differ from the all-pairs oracle at {objects} objects",
                    algorithm.as_str()
                );
            }

            let mut metrics = vec![("candidate-pairs", oracle.pairs.len() as u64)];
            metrics.extend(
                results
                    .iter()
                    .map(|(algorithm, result)| (aabb_metric(*algorithm), result.stats.aabb_tests)),
            );
            (vec![("objects", objects)], metrics)
        })
        .collect()
}

/// Bounds shared by both fixed-density families. `exact_local` lists the
/// algorithms whose work must be exactly tile-count × single-tile work.
fn assert_broad_phase_bounds(samples: &[WorkSample], budgets: &[(&str, u64)]) {
    // Naive all-pairs keeps its quadratic comparison role: exactly n(n-1)/2.
    for sample in samples {
        let objects = sample.0[0].1;
        assert_eq!(
            metric(sample, "naive-aabb-tests"),
            objects * (objects - 1) / 2,
            "naive reference must stay the exhaustive all-pairs oracle"
        );
    }

    // Local algorithms: exactly proportional work on replicated tiles, which
    // is stricter than (and implies) the declared linear bound.
    let base = &samples[0];
    let base_objects = base.0[0].1;
    for name in [
        "candidate-pairs",
        "uniform-grid-aabb-tests",
        "dynamic-aabb-tree-aabb-tests",
    ] {
        for sample in samples {
            let tiles = sample.0[0].1 / base_objects;
            assert_eq!(
                metric(sample, name),
                tiles * metric(base, name),
                "{name} at {} objects must be {tiles} × the single-tile work",
                sample.0[0].1
            );
        }
        assert_linear(name, &series(samples, name));
    }

    // Static BVH: median-split tree, near-linear (n log n) but not exactly
    // proportional. Bound it by n·⌈log2 n⌉/2 at every point.
    for sample in samples {
        let objects = sample.0[0].1;
        let tests = metric(sample, "static-bvh-aabb-tests");
        assert!(
            2 * tests <= objects * ceil_log2(objects),
            "static-bvh AABB tests {tests} exceed n·log2(n)/2 at {objects} objects"
        );
    }

    // Octree (fixed max depth) and single-axis sweep-and-prune are expected to
    // grow faster than linearly on this family; they must still stay below 10% of
    // all-pairs from the second scale point on.
    for sample in &samples[1..] {
        let naive = metric(sample, "naive-aabb-tests");
        for name in ["octree-aabb-tests", "sweep-and-prune-aabb-tests"] {
            let tests = metric(sample, name);
            assert!(
                tests * 10 <= naive,
                "{name} {tests} is not below 10% of all-pairs {naive} at {} objects",
                sample.0[0].1
            );
        }
    }

    for &(name, max) in budgets {
        for sample in samples {
            let value = metric(sample, name);
            assert!(
                value <= max,
                "{name} {value} exceeds its budget {max} at {} objects",
                sample.0[0].1
            );
        }
    }
}

#[test]
fn clustered_fixed_density_broad_phase_work_scales_per_algorithm_contract() {
    let samples = broad_phase_samples(Scenario::Clustered);
    if let Some(dir) = work_evidence_dir() {
        write_work_evidence(&dir, "broad-phase-clustered-fixed-density", &samples);
        return;
    }
    // Keep these in sync with .performance/contract.json.
    assert_broad_phase_bounds(
        &samples,
        &[
            ("candidate-pairs", 6_560),
            ("uniform-grid-aabb-tests", 73_040),
            ("dynamic-aabb-tree-aabb-tests", 102_800),
            ("static-bvh-aabb-tests", 61_760),
            ("octree-aabb-tests", 304_729),
            ("sweep-and-prune-aabb-tests", 10_512_360),
            ("naive-aabb-tests", 287_988_000),
        ],
    );
}

#[test]
fn sparse_fixed_density_broad_phase_work_scales_per_algorithm_contract() {
    let samples = broad_phase_samples(Scenario::Uniform);
    if let Some(dir) = work_evidence_dir() {
        write_work_evidence(&dir, "broad-phase-sparse-fixed-density", &samples);
        return;
    }
    // Keep these in sync with .performance/contract.json.
    assert_broad_phase_bounds(
        &samples,
        &[
            ("candidate-pairs", 80),
            ("uniform-grid-aabb-tests", 560),
            ("dynamic-aabb-tree-aabb-tests", 640),
            ("static-bvh-aabb-tests", 14_320),
            ("octree-aabb-tests", 50_660),
            ("sweep-and-prune-aabb-tests", 1_981_160),
            ("naive-aabb-tests", 287_988_000),
        ],
    );
}

// ---------------------------------------------------------------------------
// Retained dynamic-tree frame synchronization
// ---------------------------------------------------------------------------

#[test]
fn retained_dynamic_tree_sync_work_scales_with_moving_bodies_only() {
    let samples: Vec<WorkSample> = MovingScene::SCALES
        .into_iter()
        .map(|scale| {
            let mut scene = MovingScene::new(scale);
            let objects = scene.simulation().bodies().len() as u64;
            // Every body moves, so each frame changes every body's bounds.
            assert_eq!(scene.simulation().counts(), (0, objects as usize));
            // Preparation performed the one full build.
            assert_eq!(
                scene.simulation().retained_broad_phase_stats().full_builds,
                1
            );

            let work = scene.run(|simulation, retained| {
                // Correctness first: the retained answer equals a full
                // snapshot rebuild, which the broad-phase tests above and
                // tests/retained_broad_phase.rs tie to the all-pairs oracle.
                let reference = simulation.rebuild_interactions(Algorithm::UniformGrid);
                let frame = simulation.frame();
                assert!(retained.work.retained);
                assert_eq!(
                    retained.broad_phase.pairs, reference.broad_phase.pairs,
                    "frame {frame} at {objects} objects"
                );
                assert_eq!(retained.pairs, reference.pairs);
                if frame == MovingScene::FRAMES {
                    let oracle = simulation.rebuild_interactions(Algorithm::Naive);
                    assert_eq!(retained.broad_phase.pairs, oracle.broad_phase.pairs);
                }
            });

            (
                vec![("objects", objects)],
                vec![
                    ("full-builds", work.full_builds),
                    ("bodies-materialized", work.bodies_materialized),
                    ("body-updates", work.body_updates),
                    ("reinsertions", work.reinsertions),
                ],
            )
        })
        .collect();

    if let Some(dir) = work_evidence_dir() {
        write_work_evidence(&dir, "retained-dynamic-tree-frame-sync", &samples);
        return;
    }
    // Keep these in sync with .performance/contract.json.
    for sample in &samples {
        let objects = sample.0[0].1;
        assert_eq!(metric(sample, "full-builds"), 0, "{objects} objects");
        assert_eq!(
            metric(sample, "bodies-materialized"),
            0,
            "{objects} objects"
        );
        assert_eq!(
            metric(sample, "body-updates"),
            objects * MovingScene::FRAMES,
            "every moving body is updated exactly once per frame"
        );
        assert!(metric(sample, "reinsertions") <= metric(sample, "body-updates"));
        assert!(metric(sample, "body-updates") <= 81_000);
        assert!(metric(sample, "reinsertions") <= 10_125);
    }
    assert_linear("body-updates", &series(&samples, "body-updates"));
    assert_linear("reinsertions", &series(&samples, "reinsertions"));
}

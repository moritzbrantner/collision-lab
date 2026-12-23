//! Properties of the broad phases, the retained tree and the terrain on seeded random input.
//!
//! The oracles here are written for these tests and share only data types with the lab.

use collision_lab::{
    Algorithm, BlueNoiseTerrainConfig, BlueNoiseTerrainWorld, CollisionLayer, Config,
    InteractionConfig, InteractionKind, MotionConfig, Scenario, Simulation, run_algorithm,
};
use proptest::prelude::*;
use proptest::test_runner::RngSeed;
use spatial_kernels::{Aabb, Body, Pair};

const SEED: u64 = 0xC0111DE;
const ALGORITHMS: [Algorithm; 6] = [
    Algorithm::Naive,
    Algorithm::UniformGrid,
    Algorithm::Octree,
    Algorithm::SweepAndPrune,
    Algorithm::StaticBvh,
    Algorithm::DynamicAabbTree,
];

fn seeded(cases: u32) -> ProptestConfig {
    ProptestConfig {
        cases,
        rng_seed: RngSeed::Fixed(SEED),
        failure_persistence: None,
        ..ProptestConfig::default()
    }
}

/// Boxes on a quarter-unit lattice, so exact touching, flat boxes and equal boxes are common.
/// Ids have gaps and are not in order. The tree keeps one slot per possible id, so they stay small.
fn scenes() -> impl Strategy<Value = Vec<Body>> {
    prop::collection::btree_map(
        0..2_000_u32,
        ([-24_i16..24, -24..24, -24..24], [0_i16..14, 0..14, 0..14]),
        0..48,
    )
    .prop_map(|boxes| {
        let mut bodies: Vec<_> = boxes
            .into_iter()
            .map(|(id, (corner, size))| {
                let min = corner.map(|value| f32::from(value) * 0.25);
                let max = [0, 1, 2].map(|axis| min[axis] + f32::from(size[axis]) * 0.25);
                Body::new(id, Aabb::new(min, max))
            })
            .collect();
        bodies.sort_by_key(|body| body.id.wrapping_mul(0x9E37_79B9));
        bodies
    })
}

/// Two boxes overlap unless a gap lies between them on some axis. Touching counts.
fn overlapping(bodies: &[(u32, Aabb)]) -> Vec<(u32, u32)> {
    let mut found = Vec::new();
    for (index, (left, a)) in bodies.iter().enumerate() {
        for (right, b) in &bodies[..index] {
            let gap = (0..3).any(|axis| a.max[axis] < b.min[axis] || b.max[axis] < a.min[axis]);
            if !gap {
                found.push((*left.min(right), *left.max(right)));
            }
        }
    }
    found.sort_unstable();
    found
}

fn ids(pairs: &[Pair]) -> Vec<(u32, u32)> {
    let mut ids: Vec<_> = pairs.iter().map(|pair| (pair.a, pair.b)).collect();
    ids.sort_unstable();
    ids
}

proptest! {
    #![proptest_config(seeded(1024))]

    #[test]
    fn every_broad_phase_finds_exactly_the_overlapping_pairs(
        bodies in scenes(),
        cell_size in 0.4_f32..6.0,
        fat_margin in 0.0_f32..2.0,
    ) {
        let config = Config { cell_size, fat_margin, ..Config::default() };
        let boxes: Vec<_> = bodies.iter().map(|body| (body.id, body.aabb)).collect();
        let expected = overlapping(&boxes);
        for algorithm in ALGORITHMS {
            let result = run_algorithm(algorithm, config, &bodies);
            prop_assert_eq!(ids(&result.pairs), expected.clone(), "{:?}", algorithm);
            let every_pair = bodies.len() * bodies.len().saturating_sub(1) / 2;
            prop_assert!(result.stats.aabb_tests as usize <= every_pair, "{:?} repeats a test", algorithm);
        }
    }
}

#[derive(Clone, Copy, Debug)]
enum Action {
    Step(f32),
    Query(usize),
    Allow(usize, usize, bool),
    Invalidate,
}

fn actions() -> impl Strategy<Value = Vec<Action>> {
    let action = prop_oneof![
        3 => (0.0_f32..0.2).prop_map(Action::Step),
        // Steps so short that a missed change only shows after a few of them.
        3 => (0.0_f32..0.004).prop_map(Action::Step),
        3 => (0..ALGORITHMS.len()).prop_map(Action::Query),
        1 => (0..2_usize, 0..2_usize, any::<bool>()).prop_map(|(a, b, on)| Action::Allow(a, b, on)),
        1 => Just(Action::Invalidate),
    ];
    prop::collection::vec(action, 1..40)
}

proptest! {
    #![proptest_config(seeded(512))]

    #[test]
    fn a_kept_tree_answers_like_a_fresh_search_after_any_history(
        objects in 1_usize..80,
        seed in any::<u64>(),
        clustered in any::<bool>(),
        fat_margin in 0.0_f32..2.0,
        dynamic_fraction in 0.0_f32..=1.0,
        speed in 0.0_f32..40.0,
        sensor_fraction in 0.0_f32..=1.0,
        actions in actions(),
    ) {
        let config = Config {
            objects,
            seed,
            fat_margin,
            world_extent: 6.0,
            scenario: if clustered { Scenario::Clustered } else { Scenario::Uniform },
            ..Config::default()
        };
        let mut simulation = Simulation::new(
            config,
            MotionConfig { dynamic_fraction, speed },
            InteractionConfig { sensor_fraction },
        );
        // The rules as the default matrix states them: the world does not collide with itself.
        let mut allowed = [[false, true], [true, true]];
        for action in actions.into_iter().chain([Action::Query(5)]) {
            match action {
                Action::Step(seconds) => simulation.step(seconds),
                Action::Invalidate => simulation.invalidate_retained_broad_phase(),
                Action::Allow(a, b, on) => {
                    simulation.set_layer_interaction(CollisionLayer::ALL[a], CollisionLayer::ALL[b], on);
                    allowed[a][b] = on;
                    allowed[b][a] = on;
                }
                Action::Query(algorithm) => {
                    let entities = simulation.entities().to_vec();
                    let boxes: Vec<_> = entities.iter().map(|e| (e.body.id, e.body.aabb)).collect();
                    let entity = |id| entities.iter().find(|e| e.body.id == id).unwrap();
                    let side = |id| usize::from(entity(id).layer != CollisionLayer::WORLD);
                    let touching = overlapping(&boxes);
                    let expected: Vec<_> = touching
                        .iter()
                        .copied()
                        .filter(|&(a, b)| allowed[side(a)][side(b)])
                        .collect();
                    let sensors: Vec<_> = expected
                        .iter()
                        .copied()
                        .filter(|&(a, b)| [a, b].iter().any(|&id| entity(id).interaction == InteractionKind::Sensor))
                        .collect();
                    let result = simulation.interactions(ALGORITHMS[algorithm]);
                    prop_assert_eq!(result.filtered_out, touching.len() - expected.len());
                    prop_assert_eq!(ids(&result.pairs), expected);
                    prop_assert_eq!(ids(&result.sensor_pairs), sensors);
                }
            }
        }
    }
}

proptest! {
    #![proptest_config(seeded(24))]

    #[test]
    fn the_terrain_ray_agrees_with_plain_interpolation(
        seed in any::<u64>(),
        grid_size in 3_usize..24,
        points in prop::collection::vec([-0.99_f64..0.99, -0.99..0.99], 20),
    ) {
        let config = BlueNoiseTerrainConfig { seed, grid_size, site_count: 12, ..Default::default() };
        let world = BlueNoiseTerrainWorld::new(config).unwrap();
        let vertices = world.terrain().vertices();
        for [x, z] in points.into_iter().map(|p| p.map(|v| v * f64::from(config.world_half))) {
            let mut heights = Vec::new();
            for corners in world.terrain().indices().chunks(3) {
                let [a, b, c] = [0, 1, 2].map(|i| vertices[corners[i] as usize].map(f64::from));
                // Shares of the three corners at (x, z), from areas seen from above.
                let area = |p: [f64; 2], q: [f64; 2], r: [f64; 2]| {
                    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
                };
                let [pa, pb, pc] = [a, b, c].map(|v| [v[0], v[2]]);
                let whole = area(pa, pb, pc);
                let shares = [area([x, z], pb, pc), area(pa, [x, z], pc), area(pa, pb, [x, z])]
                    .map(|part| part / whole);
                if shares.iter().all(|&share| share >= -1.0e-9) {
                    heights.push(shares[0] * a[1] + shares[1] * b[1] + shares[2] * c[1]);
                }
            }
            prop_assert!(!heights.is_empty(), "the terrain has a hole at {x}, {z}");
            let contact = world.support_at(x as f32, z as f32).expect("ground below");
            for height in heights {
                prop_assert!((f64::from(contact.height) - height).abs() < 1.0e-3, "{} is not {height}", contact.height);
            }
        }
    }
}

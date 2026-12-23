//! The geometry shown in the lessons, checked against slower methods that work differently.

use collision_lab_wasm::geometry::{
    capsule_capsule_json, obb2_sat_json, obb3_sat_json, sphere_aabb_json, sphere_capsule_json,
};
use collision_lab_wasm::gjk_trace::convex_gjk_trace_json;
use proptest::prelude::*;
use proptest::test_runner::RngSeed;
use serde_json::Value;

type P = [f64; 3];

fn seeded(cases: u32) -> ProptestConfig {
    ProptestConfig {
        cases,
        rng_seed: RngSeed::Fixed(0xC0111DE),
        failure_persistence: None,
        ..ProptestConfig::default()
    }
}

fn read(json: Result<String, wasm_bindgen::JsValue>) -> Value {
    serde_json::from_str(&json.expect("valid input")).expect("valid JSON")
}

fn point(range: f32) -> impl Strategy<Value = [f32; 3]> {
    [-range..range, -range..range, -range..range]
}

fn wide(p: [f32; 3]) -> P {
    p.map(f64::from)
}

fn distance(a: P, b: P) -> f64 {
    (0..3).map(|i| (a[i] - b[i]).powi(2)).sum::<f64>().sqrt()
}

fn between(a: P, b: P, share: f64) -> P {
    [0, 1, 2].map(|i| a[i] + (b[i] - a[i]) * share)
}

/// Smallest value of a convex function on 0 to 1, by cutting the range down.
fn lowest(of: impl Fn(f64) -> f64) -> f64 {
    let (mut low, mut high) = (0.0, 1.0);
    for _ in 0..80 {
        let (left, right) = (low + (high - low) / 3.0, high - (high - low) / 3.0);
        if of(left) < of(right) {
            high = right;
        } else {
            low = left;
        }
    }
    of((low + high) / 2.0)
}

fn to_segment(p: P, [start, end]: [P; 2]) -> f64 {
    lowest(|share| distance(p, between(start, end, share)))
}

struct Block {
    center: P,
    half: P,
    axes: [P; 3],
}

impl Block {
    fn read(value: &Value) -> Self {
        let vector = |value: &Value| [0, 1, 2].map(|i| value[i].as_f64().unwrap());
        Self {
            center: vector(&value["center"]),
            half: vector(&value["halfExtents"]),
            axes: [0, 1, 2].map(|i| vector(&value["axes"][i])),
        }
    }

    fn nearest(&self, p: P) -> P {
        let mut found = self.center;
        for (axis, half) in self.axes.iter().zip(self.half) {
            let along: f64 = (0..3).map(|i| (p[i] - self.center[i]) * axis[i]).sum();
            for i in 0..3 {
                found[i] += axis[i] * along.clamp(-half, half);
            }
        }
        found
    }

    /// Distance to another block, by walking back and forth between the nearest points.
    fn distance(&self, other: &Self) -> f64 {
        let mut p = self.center;
        for _ in 0..4000 {
            let next = self.nearest(other.nearest(p));
            if next == p {
                break;
            }
            p = next;
        }
        distance(p, other.nearest(p))
    }
}

fn flat_block(center: [f32; 2], half: [f32; 2], turn: f32) -> Block {
    let (sin, cos) = f64::from(turn).sin_cos();
    Block {
        center: [f64::from(center[0]), f64::from(center[1]), 0.0],
        half: [f64::from(half[0]), f64::from(half[1]), 0.0],
        axes: [[cos, sin, 0.0], [-sin, cos, 0.0], [0.0, 0.0, 1.0]],
    }
}

/// Blocks and long rods. Rods often miss each other with a gap that only a pair of edges shows.
fn half_extents() -> impl Strategy<Value = [f32; 3]> {
    prop_oneof![
        1 => [0.1_f32..1.2, 0.1..1.2, 0.1..1.2],
        3 => ([1.0_f32..2.5, 0.05..0.2, 0.05..0.2], 0..3_usize).prop_map(|(mut half, along)| {
            half.rotate_right(along);
            half
        }),
    ]
}

/// Largest gap between two point sets along any normal of a line through two points of one set.
/// The edges of both hulls are among these lines.
fn hull_gap(left: &[[f64; 2]], right: &[[f64; 2]]) -> f64 {
    let mut gap = f64::NEG_INFINITY;
    for set in [left, right] {
        for a in set {
            for b in set {
                let normal = [b[1] - a[1], a[0] - b[0]];
                let length = normal[0].hypot(normal[1]);
                if length < 1.0e-9 {
                    continue;
                }
                let along = |p: &[f64; 2]| (p[0] * normal[0] + p[1] * normal[1]) / length;
                let highest = left.iter().map(along).fold(f64::NEG_INFINITY, f64::max);
                let lowest = right.iter().map(along).fold(f64::INFINITY, f64::min);
                gap = gap.max(lowest - highest);
            }
        }
    }
    gap
}

proptest! {
    #![proptest_config(seeded(512))]

    #[test]
    fn capsule_distances_are_the_smallest_ones(
        [a, b, c, d] in [point(3.0), point(3.0), point(3.0), point(3.0)],
        left_radius in 0.05_f32..1.0,
        right_radius in 0.05_f32..1.0,
    ) {
        let left = [wide(a), wide(b)];
        let right = [wide(c), wide(d)];
        prop_assume!(distance(left[0], left[1]) > 0.01 && distance(right[0], right[1]) > 0.01);
        let radii = f64::from(left_radius) + f64::from(right_radius);

        let shown = read(capsule_capsule_json(
            a[0], a[1], a[2], b[0], b[1], b[2], left_radius,
            c[0], c[1], c[2], d[0], d[1], d[2], right_radius,
        ));
        let expected = lowest(|share| to_segment(between(left[0], left[1], share), right));
        prop_assert!((shown["axisDistance"].as_f64().unwrap() - expected).abs() < 1.0e-4);
        prop_assume!((expected - radii).abs() > 1.0e-4);
        prop_assert_eq!(shown["overlaps"].as_bool().unwrap(), expected < radii);

        let shown = read(sphere_capsule_json(
            a[0], a[1], a[2], left_radius,
            c[0], c[1], c[2], d[0], d[1], d[2], right_radius,
        ));
        let expected = to_segment(left[0], right);
        prop_assert!((shown["centerDistance"].as_f64().unwrap() - expected).abs() < 1.0e-4);
        prop_assert!((shown["signedSeparation"].as_f64().unwrap() - (expected - radii)).abs() < 1.0e-4);
    }

    #[test]
    fn the_nearest_point_of_a_box_is_no_farther_than_any_other(
        center in point(3.0),
        radius in 0.05_f32..1.0,
        middle in point(2.0),
        half in [0.05_f32..1.5, 0.05..1.5, 0.05..1.5],
        others in prop::collection::vec([-1.0_f64..=1.0, -1.0..=1.0, -1.0..=1.0], 40),
    ) {
        let shown = read(sphere_aabb_json(
            center[0], center[1], center[2], radius,
            middle[0], middle[1], middle[2], half[0], half[1], half[2],
        ));
        let nearest = [0, 1, 2].map(|i| shown["closestPoint"][i].as_f64().unwrap());
        let found = distance(wide(center), nearest);
        for i in 0..3 {
            prop_assert!((nearest[i] - f64::from(middle[i])).abs() <= f64::from(half[i]) + 1.0e-5);
        }
        for share in others {
            let other = [0, 1, 2].map(|i| f64::from(middle[i]) + share[i] * f64::from(half[i]));
            prop_assert!(found <= distance(wide(center), other) + 1.0e-5);
        }
        prop_assume!((found - f64::from(radius)).abs() > 1.0e-5);
        prop_assert_eq!(shown["overlaps"].as_bool().unwrap(), found < f64::from(radius));
    }

    #[test]
    fn gjk_agrees_with_every_separating_line(
        left in prop::collection::vec([-2.0_f64..2.0, -2.0..2.0], 3..10),
        right in prop::collection::vec([-2.0_f64..2.0, -2.0..2.0], 3..10),
        offset in [-4.0_f64..4.0, -4.0..4.0],
    ) {
        let right: Vec<_> = right.iter().map(|p| [p[0] + offset[0], p[1] + offset[1]]).collect();
        let gap = hull_gap(&left, &right).max(hull_gap(&right, &left));
        prop_assume!(gap.abs() > 1.0e-6);
        let shown = read(convex_gjk_trace_json(
            &serde_json::to_string(&left).unwrap(),
            &serde_json::to_string(&right).unwrap(),
        ));
        prop_assert_eq!(shown["intersection"].as_bool().unwrap(), gap < 0.0, "gap {}: {}", gap, &shown["status"]);
        let steps = shown["steps"].as_array().unwrap();
        prop_assert_eq!(steps.last().unwrap()["terminalStatus"].clone(), shown["status"].clone());
    }
}

proptest! {
    #![proptest_config(seeded(8192))]

    #[test]
    fn separating_axes_agree_with_the_distance_between_boxes(
        [a, b] in [point(1.2), point(1.2)],
        [ha, hb] in [half_extents(), half_extents()],
        [ra, rb] in [point(3.2), point(3.2)],
    ) {
        let shown = read(obb3_sat_json(
            a[0], a[1], a[2], ha[0], ha[1], ha[2], ra[0], ra[1], ra[2],
            b[0], b[1], b[2], hb[0], hb[1], hb[2], rb[0], rb[1], rb[2],
        ));
        let gap = Block::read(&shown["left"]).distance(&Block::read(&shown["right"]));
        // In between, the boxes touch within the accuracy of the walk.
        prop_assume!(!(1.0e-7..1.0e-2).contains(&gap));
        prop_assert_eq!(shown["overlaps"].as_bool().unwrap(), gap < 1.0e-7, "gap {}", gap);

        let shown = read(obb2_sat_json(
            a[0], a[1], ha[0], ha[1], ra[2], b[0], b[1], hb[0], hb[1], rb[2],
        ));
        let gap = flat_block([a[0], a[1]], [ha[0], ha[1]], ra[2])
            .distance(&flat_block([b[0], b[1]], [hb[0], hb[1]], rb[2]));
        prop_assume!(!(1.0e-7..1.0e-2).contains(&gap));
        prop_assert_eq!(shown["overlaps"].as_bool().unwrap(), gap < 1.0e-7, "flat gap {}", gap);
    }
}

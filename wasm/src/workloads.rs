//! The counted workloads, for a run in the visitor's browser.

use collision_lab::{
    Algorithm, Scenario,
    workloads::{MovingScene, TiledScene},
};
use wasm_bindgen::prelude::*;

/// A tiled scene that every broad phase can search. Building it is not part of a run.
#[wasm_bindgen]
pub struct BroadPhaseWorkload(TiledScene);

#[wasm_bindgen]
impl BroadPhaseWorkload {
    #[wasm_bindgen(constructor)]
    pub fn new(scenario: &str, tiles_per_axis: usize) -> Result<Self, JsValue> {
        let scenario = Scenario::parse(scenario).map_err(|error| JsValue::from_str(&error))?;
        Ok(Self(TiledScene::new(scenario, tiles_per_axis)))
    }

    /// Box tests and overlapping pairs.
    pub fn run(&self, algorithm: &str) -> Result<Vec<u32>, JsValue> {
        let algorithm = Algorithm::parse(algorithm).map_err(|error| JsValue::from_str(&error))?;
        let result = self.0.run(algorithm);
        Ok(vec![
            result.stats.aabb_tests as u32,
            result.pairs.len() as u32,
        ])
    }
}

/// A moving scene with its tree. Building both is not part of a run.
#[wasm_bindgen]
pub struct MovingWorkload(MovingScene);

#[wasm_bindgen]
impl MovingWorkload {
    #[wasm_bindgen(constructor)]
    pub fn new(scale: usize) -> Self {
        Self(MovingScene::new(scale))
    }

    /// Full builds, copied bodies, updates and reinsertions over all frames.
    pub fn run(&mut self) -> Vec<u32> {
        let work = self.0.run(|_, _| {});
        [
            work.full_builds,
            work.bodies_materialized,
            work.body_updates,
            work.reinsertions,
        ]
        .map(|count| count as u32)
        .to_vec()
    }
}

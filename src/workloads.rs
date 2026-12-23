//! Named workloads whose work is counted. The contract tests, the evidence collector and the site
//! all run this code, so a visitor's browser has to arrive at the committed counts.

use crate::{
    Algorithm, Config, InteractionConfig, InteractionResult, InteractionWork, MotionConfig,
    Scenario, Simulation, generate_scene, run_algorithm,
};
use spatial_kernels::{Aabb, Body, BroadPhaseResult};

/// Objects in one tile: the 3,000-object clustered scene at world extent 100 has the same density
/// as 375 objects at extent 50.
const TILE_OBJECTS: usize = 375;
const TILE_EXTENT: f32 = 50.0;
/// Distance between tile origins. A tile spans `[-50, 50]` per axis, so a 125-unit pitch leaves a
/// 25-unit gap (ten 2.5-unit grid cells) between tiles; no body can overlap a body of another tile.
const TILE_PITCH: f32 = 125.0;
const FRAME_SECONDS: f32 = 1.0 / 60.0;

fn config(objects: usize, world_extent: f32, scenario: Scenario) -> Config {
    Config {
        objects,
        cell_size: 2.5,
        fat_margin: 0.75,
        seed: 42,
        world_extent,
        half_extent: 0.5,
        scenario,
    }
}

/// `tiles_per_axis³` copies of the same deterministic tile on a cubic lattice.
///
/// Replicating one tile keeps the density, the cluster shape and the per-tile overlap structure
/// identical at every scale, so an algorithm whose work is local to the neighbourhood of each body
/// must do exactly proportional work. Scaling a single scene's extent instead would shrink the
/// cluster surface-to-volume ratio with N and make per-object work drift upward even for a
/// perfectly local algorithm.
#[derive(Clone, Debug)]
pub struct TiledScene {
    config: Config,
    bodies: Vec<Body>,
}

impl TiledScene {
    /// Tiles per axis at each scale point: 375, 3,000, 10,125 and 24,000 objects.
    pub const TILES_PER_AXIS: [usize; 4] = [1, 2, 3, 4];

    /// # Panics
    ///
    /// Panics if the scene does not fit `u32` ids.
    #[must_use]
    pub fn new(scenario: Scenario, tiles_per_axis: usize) -> Self {
        let config = config(TILE_OBJECTS, TILE_EXTENT, scenario);
        let tile = generate_scene(config);
        let mut bodies = Vec::with_capacity(tile.len() * tiles_per_axis.pow(3));
        for x in 0..tiles_per_axis {
            for y in 0..tiles_per_axis {
                for z in 0..tiles_per_axis {
                    let offset = [x, y, z].map(|index| index as f32 * TILE_PITCH);
                    for body in &tile {
                        let id = u32::try_from(bodies.len()).expect("scene fits u32 IDs");
                        let aabb = Aabb {
                            min: [0, 1, 2].map(|axis| body.aabb.min[axis] + offset[axis]),
                            max: [0, 1, 2].map(|axis| body.aabb.max[axis] + offset[axis]),
                        };
                        bodies.push(Body::new(id, aabb));
                    }
                }
            }
        }
        Self { config, bodies }
    }

    #[must_use]
    pub fn bodies(&self) -> &[Body] {
        &self.bodies
    }

    #[must_use]
    pub fn run(&self, algorithm: Algorithm) -> BroadPhaseResult {
        run_algorithm(algorithm, self.config, &self.bodies)
    }
}

/// A clustered scene in which every body moves, answered by the dynamic AABB tree that is kept
/// from frame to frame.
#[derive(Clone, Debug)]
pub struct MovingScene(Simulation);

impl MovingScene {
    /// The scene has `375·k³` objects at world extent `50·k`, so the density stays the same.
    pub const SCALES: [usize; 3] = [1, 2, 3];
    pub const FRAMES: u64 = 8;

    /// Builds the scene and its tree. The build is not part of the counted work.
    #[must_use]
    pub fn new(scale: usize) -> Self {
        let mut simulation = Simulation::new(
            config(
                TILE_OBJECTS * scale.pow(3),
                TILE_EXTENT * scale as f32,
                Scenario::Clustered,
            ),
            MotionConfig {
                dynamic_fraction: 1.0,
                speed: 8.0,
            },
            InteractionConfig::default(),
        );
        simulation.interactions(Algorithm::DynamicAabbTree);
        Self(simulation)
    }

    #[must_use]
    pub const fn simulation(&self) -> &Simulation {
        &self.0
    }

    /// Moves every body and asks for all pairs, once per frame. `after_frame` sees every answer.
    pub fn run(
        &mut self,
        mut after_frame: impl FnMut(&Simulation, &InteractionResult),
    ) -> InteractionWork {
        let mut work = InteractionWork::default();
        for _ in 0..Self::FRAMES {
            self.0.step(FRAME_SECONDS);
            let result = self.0.interactions(Algorithm::DynamicAabbTree);
            work.accumulate(result.work);
            after_frame(&self.0, &result);
        }
        work
    }
}

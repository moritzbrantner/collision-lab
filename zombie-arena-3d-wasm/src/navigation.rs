use std::{
    cmp::Ordering,
    collections::{BTreeSet, BinaryHeap},
};

use wasm_bindgen::prelude::*;

use crate::collision::{aabb_overlaps, actor_aabb, wall_aabb};
use crate::{NAV_CELL, NAV_MAX, NAV_MIN, PLAYER_HALF, Wall, ZOMBIE_HALF, ZombieArena3dWorld};

const BUILT_WALL_ID_BASE: u32 = 10_000;
const BARRICADE_HALF: [f32; 3] = [0.46, 0.72, 0.46];
const BARRICADE_HEALTH: f32 = 100.0;

#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub(crate) struct Cell {
    pub(crate) x: i32,
    pub(crate) z: i32,
}

/// Row-major indexing over the square `min_cell..=max_cell` navigation grid.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct GridBounds {
    min_cell: i32,
    side: usize,
}

impl GridBounds {
    pub(crate) fn new(min_cell: i32, max_cell: i32) -> Self {
        Self {
            min_cell,
            side: usize::try_from(i64::from(max_cell) - i64::from(min_cell) + 1).unwrap_or(0),
        }
    }

    pub(crate) const fn cell_count(self) -> usize {
        self.side * self.side
    }

    pub(crate) fn index(self, cell: Cell) -> Option<usize> {
        let x = usize::try_from(i64::from(cell.x) - i64::from(self.min_cell)).ok()?;
        let z = usize::try_from(i64::from(cell.z) - i64::from(self.min_cell)).ok()?;
        (x < self.side && z < self.side).then_some(x * self.side + z)
    }
}

/// Dense copy of a blocked-cell set for the many membership tests of one search.
struct BlockedGrid {
    bounds: GridBounds,
    cells: Vec<bool>,
}

impl BlockedGrid {
    fn new(bounds: GridBounds, blocked: &BTreeSet<Cell>) -> Self {
        let mut cells = vec![false; bounds.cell_count()];
        for index in blocked.iter().filter_map(|cell| bounds.index(*cell)) {
            cells[index] = true;
        }
        Self { bounds, cells }
    }
}

trait BlockedCells {
    fn is_blocked(&self, cell: Cell) -> bool;
}

impl BlockedCells for BlockedGrid {
    fn is_blocked(&self, cell: Cell) -> bool {
        self.bounds
            .index(cell)
            .is_some_and(|index| self.cells[index])
    }
}

impl BlockedCells for BTreeSet<Cell> {
    fn is_blocked(&self, cell: Cell) -> bool {
        self.contains(&cell)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct OpenNode {
    cell: Cell,
    g: u32,
    h: u32,
}

impl OpenNode {
    fn f(&self) -> u32 {
        self.g.saturating_add(self.h)
    }
}

impl Ord for OpenNode {
    fn cmp(&self, other: &Self) -> Ordering {
        // BinaryHeap is a max-heap. Reverse comparisons so the smallest
        // f/h/cell tuple wins. Cell ordering is the final deterministic tie-break.
        other
            .f()
            .cmp(&self.f())
            .then_with(|| other.h.cmp(&self.h))
            .then_with(|| other.cell.cmp(&self.cell))
    }
}

impl PartialOrd for OpenNode {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct PathSearch {
    pub(crate) path: Vec<Cell>,
    pub(crate) expanded: u32,
}

/// A search that ran out of cells: the goal is sealed off from the start.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct NoRoute {
    pub(crate) expanded: u32,
}

pub(crate) fn astar(
    start: Cell,
    goal: Cell,
    blocked: &BTreeSet<Cell>,
    min_cell: i32,
    max_cell: i32,
) -> Result<PathSearch, NoRoute> {
    if start == goal {
        return Ok(PathSearch {
            path: vec![start],
            expanded: 0,
        });
    }

    let bounds = GridBounds::new(min_cell, max_cell);
    // Callers clamp both cells to the grid, so every search state has an index.
    let Some(start_index) = bounds.index(start) else {
        debug_assert!(false, "search start {start:?} must lie inside the grid");
        return Err(NoRoute { expanded: 0 });
    };
    let blocked = BlockedGrid::new(bounds, blocked);
    let mut open = BinaryHeap::new();
    let mut best_g = vec![u32::MAX; bounds.cell_count()];
    let mut came_from = vec![None; bounds.cell_count()];
    let mut expanded = 0_u32;

    open.push(OpenNode {
        cell: start,
        g: 0,
        h: manhattan(start, goal),
    });
    best_g[start_index] = 0;

    while let Some(current) = open.pop() {
        if current.cell == goal {
            let raw_path = reconstruct_path(start, goal, bounds, &came_from);
            return Ok(PathSearch {
                path: smooth_path(&raw_path, &blocked),
                expanded,
            });
        }

        let current_index = bounds
            .index(current.cell)
            .expect("open cells are in bounds");
        if current.g > best_g[current_index] {
            continue;
        }

        expanded = expanded.saturating_add(1);
        for neighbor in neighbors(current.cell) {
            let Some(neighbor_index) = bounds.index(neighbor) else {
                continue;
            };
            if neighbor != goal && blocked.cells[neighbor_index] {
                continue;
            }

            let next_g = current.g.saturating_add(1);
            if next_g >= best_g[neighbor_index] {
                continue;
            }

            best_g[neighbor_index] = next_g;
            came_from[neighbor_index] = Some(current.cell);
            open.push(OpenNode {
                cell: neighbor,
                g: next_g,
                h: manhattan(neighbor, goal),
            });
        }
    }

    Err(NoRoute { expanded })
}

fn smooth_path(path: &[Cell], blocked: &impl BlockedCells) -> Vec<Cell> {
    if path.len() <= 2 {
        return path.to_vec();
    }

    let mut smoothed = Vec::with_capacity(path.len());
    let mut anchor = 0;
    smoothed.push(path[anchor]);

    while anchor + 1 < path.len() {
        let mut next = anchor + 1;
        for candidate in ((anchor + 1)..path.len()).rev() {
            if line_of_sight(path[anchor], path[candidate], blocked) {
                next = candidate;
                break;
            }
        }
        smoothed.push(path[next]);
        anchor = next;
    }

    smoothed
}

fn line_of_sight(from: Cell, to: Cell, blocked: &impl BlockedCells) -> bool {
    let dx = to.x - from.x;
    let dz = to.z - from.z;
    let steps = dx.unsigned_abs().max(dz.unsigned_abs());
    if steps == 0 {
        return true;
    }

    let mut previous = from;
    for step in 1..=steps {
        let t = step as f32 / steps as f32;
        let current = Cell {
            x: (from.x as f32 + dx as f32 * t).round() as i32,
            z: (from.z as f32 + dz as f32 * t).round() as i32,
        };
        if current != to && blocked.is_blocked(current) {
            return false;
        }

        if current.x != previous.x && current.z != previous.z {
            let side_x = Cell {
                x: current.x,
                z: previous.z,
            };
            let side_z = Cell {
                x: previous.x,
                z: current.z,
            };
            if (side_x != to && blocked.is_blocked(side_x))
                || (side_z != to && blocked.is_blocked(side_z))
            {
                return false;
            }
        }
        previous = current;
    }

    true
}

fn reconstruct_path(
    start: Cell,
    goal: Cell,
    bounds: GridBounds,
    came_from: &[Option<Cell>],
) -> Vec<Cell> {
    let mut path = vec![goal];
    let mut current = goal;
    while current != start {
        let Some(parent) = bounds.index(current).and_then(|index| came_from[index]) else {
            return vec![start];
        };
        current = parent;
        path.push(current);
    }
    path.reverse();
    path
}

fn manhattan(left: Cell, right: Cell) -> u32 {
    left.x
        .abs_diff(right.x)
        .saturating_add(left.z.abs_diff(right.z))
}

pub(crate) fn neighbors(cell: Cell) -> [Cell; 4] {
    [
        Cell {
            x: cell.x - 1,
            z: cell.z,
        },
        Cell {
            x: cell.x,
            z: cell.z - 1,
        },
        Cell {
            x: cell.x,
            z: cell.z + 1,
        },
        Cell {
            x: cell.x + 1,
            z: cell.z,
        },
    ]
}

#[wasm_bindgen]
impl ZombieArena3dWorld {
    pub fn build_json(&mut self, world_x: f32, world_z: f32) -> Result<String, JsValue> {
        if !world_x.is_finite() || !world_z.is_finite() {
            return Err(JsValue::from_str("barricade position must be finite"));
        }

        let cell = snap_cell(world_x, world_z);
        if cell.x <= NAV_MIN || cell.x >= NAV_MAX || cell.z <= NAV_MIN || cell.z >= NAV_MAX {
            return Err(JsValue::from_str("barricades must stay inside the arena"));
        }

        let candidate = Wall {
            id: self.next_barricade_id(),
            position: cell_center(cell),
            half: BARRICADE_HALF,
            low: false,
            health: BARRICADE_HEALTH,
            max_health: BARRICADE_HEALTH,
            destructible: true,
        };
        let bounds = wall_aabb(candidate);

        if self
            .walls
            .iter()
            .any(|wall| aabb_overlaps(bounds, wall_aabb(*wall)))
            || aabb_overlaps(bounds, actor_aabb(self.player.position, PLAYER_HALF))
            || self
                .zombies
                .iter()
                .any(|zombie| aabb_overlaps(bounds, actor_aabb(zombie.position, ZOMBIE_HALF)))
        {
            return Err(JsValue::from_str("that navigation cell is occupied"));
        }

        self.walls.push(candidate);
        self.invalidate_navigation();
        self.refresh_collision_metrics();
        self.snapshot_json()
    }

    pub fn remove_barricade_json(&mut self, world_x: f32, world_z: f32) -> Result<String, JsValue> {
        if !world_x.is_finite() || !world_z.is_finite() {
            return Err(JsValue::from_str("barricade position must be finite"));
        }

        let cell = snap_cell(world_x, world_z);
        let before = self.walls.len();
        self.walls
            .retain(|wall| wall.id < BUILT_WALL_ID_BASE || world_to_cell(wall.position) != cell);
        if self.walls.len() == before {
            return Err(JsValue::from_str(
                "there is no built barricade in that cell",
            ));
        }

        self.invalidate_navigation();
        self.refresh_collision_metrics();
        self.snapshot_json()
    }
}

impl ZombieArena3dWorld {
    fn next_barricade_id(&self) -> u32 {
        self.walls
            .iter()
            .filter(|wall| wall.id >= BUILT_WALL_ID_BASE)
            .map(|wall| wall.id)
            .max()
            .unwrap_or(BUILT_WALL_ID_BASE - 1)
            .saturating_add(1)
    }

    pub(crate) fn invalidate_navigation(&mut self) {
        self.blocked_navigation = blocked_navigation_cells(&self.walls);
        self.navigation_cache_rebuilds_total =
            self.navigation_cache_rebuilds_total.saturating_add(1);
        self.flow_field = None;
        for zombie in &mut self.zombies {
            zombie.path.clear();
            zombie.path_cursor = 0;
            zombie.path_goal = None;
            zombie.next_replan_frame = 0;
        }
    }
}

fn snap_cell(world_x: f32, world_z: f32) -> Cell {
    Cell {
        x: (world_x / NAV_CELL)
            .round()
            .clamp(NAV_MIN as f32, NAV_MAX as f32) as i32,
        z: (world_z / NAV_CELL)
            .round()
            .clamp(NAV_MIN as f32, NAV_MAX as f32) as i32,
    }
}

fn cell_center(cell: Cell) -> [f32; 3] {
    [
        cell.x as f32 * NAV_CELL,
        BARRICADE_HALF[1],
        cell.z as f32 * NAV_CELL,
    ]
}

pub(crate) fn blocked_navigation_cells(walls: &[Wall]) -> BTreeSet<Cell> {
    let mut blocked = BTreeSet::new();
    for x in NAV_MIN..=NAV_MAX {
        for z in NAV_MIN..=NAV_MAX {
            let center = [x as f32 * NAV_CELL, ZOMBIE_HALF[1], z as f32 * NAV_CELL];
            if walls.iter().any(|wall| {
                (center[0] - wall.position[0]).abs() < ZOMBIE_HALF[0] + wall.half[0]
                    && (center[2] - wall.position[2]).abs() < ZOMBIE_HALF[2] + wall.half[2]
            }) {
                blocked.insert(Cell { x, z });
            }
        }
    }
    blocked
}

pub(crate) fn world_to_cell(position: [f32; 3]) -> Cell {
    Cell {
        x: (position[0] / NAV_CELL)
            .round()
            .clamp(NAV_MIN as f32, NAV_MAX as f32) as i32,
        z: (position[2] / NAV_CELL)
            .round()
            .clamp(NAV_MIN as f32, NAV_MAX as f32) as i32,
    }
}

pub(crate) fn cell_to_world(cell: Cell) -> [f32; 3] {
    [
        cell.x as f32 * NAV_CELL,
        ZOMBIE_HALF[1],
        cell.z as f32 * NAV_CELL,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Algorithm, blocked_navigation_cells};

    #[test]
    fn deterministic_astar_routes_through_the_only_gap() {
        let blocked = (-3..=3)
            .filter(|z| *z != 2)
            .map(|z| Cell { x: 0, z })
            .collect::<BTreeSet<_>>();

        let search = astar(Cell { x: -3, z: 0 }, Cell { x: 3, z: 0 }, &blocked, -4, 4)
            .expect("path should exist");

        assert_eq!(search.path.first(), Some(&Cell { x: -3, z: 0 }));
        assert_eq!(search.path.last(), Some(&Cell { x: 3, z: 0 }));
        assert!(search.path.iter().all(|cell| !blocked.contains(cell)));
        assert!(search.path.len() >= 3, "the wall should force a detour");
    }

    #[test]
    fn deterministic_tie_break_is_stable() {
        let blocked = BTreeSet::new();
        let first = astar(Cell { x: 0, z: 0 }, Cell { x: 2, z: 2 }, &blocked, -4, 4)
            .expect("path should exist");
        let second = astar(Cell { x: 0, z: 0 }, Cell { x: 2, z: 2 }, &blocked, -4, 4)
            .expect("path should exist");
        assert_eq!(first.path, second.path);
    }

    #[test]
    fn open_grid_path_is_smoothed_to_endpoints() {
        let search = astar(
            Cell { x: -4, z: -3 },
            Cell { x: 4, z: 3 },
            &BTreeSet::new(),
            -5,
            5,
        )
        .expect("path should exist");
        assert_eq!(
            search.path,
            vec![Cell { x: -4, z: -3 }, Cell { x: 4, z: 3 }]
        );
    }

    #[test]
    fn smoothing_does_not_cut_blocked_corners() {
        let blocked = [Cell { x: 1, z: 0 }, Cell { x: 0, z: 1 }]
            .into_iter()
            .collect::<BTreeSet<_>>();
        assert!(!line_of_sight(
            Cell { x: 0, z: 0 },
            Cell { x: 1, z: 1 },
            &blocked
        ));
    }

    #[test]
    fn astar_reports_no_path_when_goal_is_sealed() {
        let blocked = [
            Cell { x: 0, z: 1 },
            Cell { x: 1, z: 0 },
            Cell { x: 0, z: -1 },
            Cell { x: -1, z: 0 },
        ]
        .into_iter()
        .collect::<BTreeSet<_>>();
        assert!(astar(Cell { x: 0, z: 0 }, Cell { x: 2, z: 2 }, &blocked, -3, 3).is_err());
    }

    #[test]
    fn runtime_barricade_is_destructible_and_updates_navigation() {
        let mut world = ZombieArena3dWorld::new_inner(Algorithm::UniformGrid, 41);
        world.zombies.clear();
        let target = Cell { x: 8, z: 8 };
        assert!(!blocked_navigation_cells(&world.walls).contains(&target));

        world
            .build_json(target.x as f32, target.z as f32)
            .expect("free cell should accept a barricade");
        let built = world
            .walls
            .iter()
            .find(|wall| wall.id >= BUILT_WALL_ID_BASE)
            .expect("built wall should exist");
        assert!(built.destructible);
        assert_eq!(built.health, BARRICADE_HEALTH);
        assert!(blocked_navigation_cells(&world.walls).contains(&target));
        assert!(world.blocked_navigation.contains(&target));

        world
            .remove_barricade_json(target.x as f32, target.z as f32)
            .expect("built barricade should be removable");
        assert!(!blocked_navigation_cells(&world.walls).contains(&target));
        assert!(!world.blocked_navigation.contains(&target));
    }
}

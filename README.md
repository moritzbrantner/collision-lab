# collision-lab

A deterministic Rust playground for learning, comparing, and visualizing collision-detection and spatial-indexing techniques.

**Website:** https://moritzbrantner.github.io/collision-lab/

**Roadmap:** [ROADMAP.md](ROADMAP.md)

The lab is intentionally separate from [`rust-kernels`](https://github.com/moritzbrantner/rust-kernels): reusable algorithms live there; scenarios, instrumentation, semantic interaction policy, comparisons, and visualization live here.

## Modes

### Explanation mode

`/explain/` is the teaching surface. It uses small deterministic scenes, 2D diagrams, and projected 3D geometry to walk through real Rust algorithm decisions one step at a time. It now covers broad-phase pruning from naive all-pairs through grids, sweep-and-prune, BVHs, dynamic AABB trees, and octrees, followed by analytical primitives, 2D/3D OBB SAT, closest-point capsule/common-primitive pairs, and the Rust-backed convex support/GJK lesson.

The web layer does not reimplement collision decisions. It obtains overlap results, execution traces, axes, projections, closest features, GJK support witnesses/simplexes, and work counters from Rust/WASM, then projects that state into SVG. The convex page may materialize the full Minkowski boundary for teaching, but the GJK algorithm does not consume that browser-owned reference geometry.

### Experiment mode

The start page is the full Rust/WASM/Three.js playground, and `/demo/` keeps showing it for existing links. It supports deterministic moving scenes, static and dynamic bodies, solid and sensor interactions, a live world-level interaction matrix, broad-phase metrics, and paused execution traces.

### Analysis mode

`/analysis/` compares deterministic algorithmic work across scene sizes and distributions using Rust/WASM counters rather than browser rendering time.

### Benchmarks

`/benchmarks/` charts the counted work that is committed in `.performance/results.json` and repeats it in the visitor's browser, where every count has to match. Times are shown with the name of the browser.

### Compute mode

`/compute/` separates algorithmic pruning from execution hardware by comparing equivalent Rust/WASM and WebGPU workloads with exact pair-set parity.

Explanation teaches **why** an algorithm works. Experiment explores **when** it works well. Analysis measures **how much work** it performs. Compute asks **where that work should execute**.

## Playable scenarios

- **Zombie Arena** combines broad-phase selection, projectile sweeps, and buildable obstacles in a top-down workload.
- **Zombie Arena 3D** adds vertical movement, A* and flow-field navigation, and 3D projectile CCD.
- **Blue-noise terrain** generates a deterministic indexed heightfield from best-candidate blue-noise sites. Rust owns the mesh and the scenario; Rapier (`rapier3d` 0.36.1) owns the terrain collider, capsule character controller, grounded state and the support ray that reports the active triangle and contact normal. Three.js renders that evidence.

## Current broad phases

- **naive** — checks every unique object pair and serves as the correctness oracle
- **uniform grid** — partitions 3D space into sparse cells and only AABB-tests objects that share at least one cell
- **sweep-and-prune** — sorts intervals and tests only the active set
- **static BVH** — hierarchically rejects groups of bounds
- **dynamic AABB tree** — retains a balanced hierarchy across moving frames using fat AABBs
- **octree** — recursively subdivides crowded 3D regions into eight children

All optimized broad phases are differential-tested against the naive reference and must return the exact same deterministic set of overlapping AABB pairs.

`Simulation::interactions` keeps the dynamic AABB tree alive across frames: `Simulation::step` records which bodies changed bounds, and the next query applies only those updates to the retained `rust-kernels` tree. Every other broad phase rebuilds from a snapshot, and `Simulation::rebuild_interactions` keeps the rebuild path available as a comparison/oracle for every algorithm. Each `InteractionResult` reports deterministic `work` counters (full builds, body updates, reinsertions, materialized bodies), and `tests/retained_broad_phase.rs` compares the retained path frame by frame against an independent all-pairs oracle while ratcheting those counters.

## Current narrow phases

- **sphere ↔ sphere** — exact squared-center-distance test
- **AABB ↔ AABB** — exact interval overlap on all three world axes
- **sphere ↔ AABB** — closest point on the box compared with the sphere radius
- **sphere ↔ capsule** — closest point on the finite capsule axis plus the two radii
- **capsule ↔ capsule** — closest points on two finite segments plus the two radii
- **2D OBB SAT** — four local face axes with explicit 1D projection evidence
- **3D OBB SAT** — six face axes plus nine edge-cross axes, including explicit handling of degenerate parallel cross products
- **convex support mapping + GJK** — shared Rust support queries and GJK intersection truth with optional deterministic trace evidence for the teaching UI

Reusable geometry mechanisms live in `rust-kernels::geometry-kernels`; Collision Lab owns the teaching scenes and visual evidence. Rust-owned EPA penetration depth/normal is the next narrow-phase roadmap slice, followed by contact generation.

## Physics Engine integration

Collision Lab also consumes [`physics-engine`](https://github.com/moritzbrantner/physics-engine) as an external simulation authority for focused engine evidence. The Explanation page executes the engine's public f64 fixed-step API through WASM to inspect its four-shape primitive specialization matrix and a fast-capsule/thin-wedge CCD case. Collision Lab owns the scenarios and presentation only; wedge geometry, primitive dispatch, contact semantics, and CCD stay in Physics Engine rather than being copied into the lab.

### Authored triangle-mesh BVH case study (#158)

`/explain/` also contains an interactive **all-triangle versus retained mesh BVH** lesson based on the [Redbrand cave mesh fixture used by Physics Engine PR #493](https://github.com/moritzbrantner/physics-engine/pull/493). Its versioned copy lives in `wasm/fixtures/redbrand-cave.json`, sourced from `physics-engine` commit `e7b636b7e37c310906eb0f9f96c7585ece406d75` (original MMORPG geometry `9ccc3a57`). The fixture has 14 chunks and 168 triangles. For teaching, the adapter flattens them into one immutable mesh and optionally places 4 or 16 spatially separated copies. **The production engine still owns its distinct fixed authored mesh chunks and movement logic**; no game state or solver is copied here.

- **Algorithm authority:** `geometry-kernels::triangle_mesh::PreparedTriangleMesh3` at Collision Lab's pinned `rust-kernels` revision owns BVH construction, exact segment/capsule queries, stable input triangle IDs, and counted traversal. An exhaustive reference tests every original triangle using the same shared exact segment–triangle kernel; the capsule reference queries each triangle independently with a one-triangle prepared kernel.
- **Trace provenance:** Rust reconstructs the shared kernel's deterministic median-split hierarchy to illustrate parent rejection and candidate leaves. Every ray/segment query checks reconstructed node and leaf counts against the *actual kernel counters*, and fails rather than displaying a divergent trace. The capsule sweep exposes kernel aggregate counters only; it does **not** falsely claim a node-by-node kernel trace.
- **Cost evidence:** reproducible triangle counts, tested leaf counts, visited nodes, one-time prepared nodes and retained payload bytes. The size table uses the same deterministic query and separate copies of the fixture. These are operation counts/retained bytes, **not wall-clock timings or a real MMORPG frame benchmark**; temporary brute-force capsule reference preparation is excluded from retained mesh cost.
- **Limitations:** build/memory overhead, poor pruning for broad or highly overlapping triangles, and a static surface hierarchy that says nothing by itself about moving-body CCD, character response, or solver stability. Ray and segment are two different finite lengths of the same exact kernel segment query.

Focused checks: `cargo test --manifest-path wasm/Cargo.toml authored_mesh_bvh` and `cd web && bun run wasm && bun run test:e2e -- authored-mesh-bvh.spec.ts`. The existing CI and Pages workflows run the corresponding full gates.

## Website development

`web/` uses the stack shared by all labs: a Next.js static export with React, TypeScript, Tailwind 4 and `@moritzbrantner/ui`, and Bun for installs and scripts. The shared frame is described in [project sites](https://github.com/moritzbrantner/ui/blob/main/docs/project-sites.md).

```bash
cd web
bun install
bun run wasm
bun run dev
```

`bun run check` covers formatting, lint, types, unit tests and the static export. `bun run test:e2e` then uses the exported site in a browser, and `bun run test:journeys` walks through it: `web/test/journeys/model.ts` states what a visitor can do and must see, and generated journeys do everything on every page, on a desktop and a phone. Rust decides every collision; the web code only draws the result.

## Run the 10,000-object experiment

```bash
cargo run --release -- --objects 10000 --cell-size 2.5 --scenario uniform --seed 42
```

Try a deliberately harder distribution:

```bash
cargo run --release -- --objects 10000 --cell-size 2.5 --scenario clustered --seed 42
```

Explore grid-size sensitivity:

```bash
for size in 0.5 1 2 5 10 25; do
  cargo run --release -- --objects 10000 --cell-size "$size" --seed 42
done
```

Use `--help` for all parameters.

## Counted work

`src/workloads.rs` and `zombie-arena-3d-wasm/src/work_complexity.rs` hold named, seeded workloads. Every answer is first compared with an oracle, then the work behind it is counted. `.performance/contract.json` sets limits and growth, and `.performance/results.json` holds the exact counts that CI compares.

```bash
scripts/performance.py check
scripts/performance.py update          # after an intended change, explained in the pull request
scripts/performance.py evidence DIR    # Performance Evidence documents
```

`tests/properties.rs` and `wasm/tests/geometry_properties.rs` check the broad phases, the kept tree, the terrain and the lesson geometry on seeded random input against slower methods written for these tests.

## Benchmark the native scenarios against Rapier

Rapier is an external benchmark/reference, not a Collision Lab algorithm implementation. The native benchmark runs the same deterministic uniform and clustered AABB scenes through every Collision Lab broad phase and Rapier, requires exact overlap-pair parity with the naive oracle, and reports median wall-clock time separately from Collision Lab's algorithmic work counters.

```bash
cargo bench --bench rapier_scenarios
```

Use a smaller or larger scene/sample count when needed:

```bash
cargo bench --bench rapier_scenarios -- --objects 1000 --samples 5
cargo bench --bench rapier_scenarios -- --smoke
```

Scene generation and conversion from Collision Lab AABBs into Rapier colliders are outside the timed region. The timed Rapier sample includes acceleration-structure construction, collision detection, and extraction/canonicalization of the exact overlap pairs.

For retained structures, use the temporal motion benchmark:

```bash
cargo bench --bench temporal_motion
```

It precomputes one deterministic clustered 60 Hz motion sequence and then compares a retained Dynamic AABB Tree against rebuilding the dynamic tree, rebuilding a static BVH, Sweep-and-Prune, and a retained Rapier collision pipeline. Initial structure construction and frame generation are excluded from timing. Every measured frame must reproduce the naive pair oracle; the retained tree additionally reports average exact AABB tests and reinsertion count.

## Architecture

```text
rust-kernels
     │
     │ reusable spatial + geometry algorithms + optional traces
     ▼
collision-lab Rust
     │
     ├── deterministic scenes / motion / interaction policy
     ├── correctness and benchmark harness
     │
     └── wasm-bindgen
             │
             ▼
        WebAssembly
         ↙       ↘
      SVG        Three.js
 explanation    experiment
```

## Development gates

Rust gate:

```bash
cargo fmt --all --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
cargo check --manifest-path wasm/Cargo.toml --target wasm32-unknown-unknown
```

Web gate:

```bash
cd web
bun install
bun run wasm
bun run typecheck
bun run build
```

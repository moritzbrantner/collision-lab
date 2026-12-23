"use client";

import { Metric } from "./readouts";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import { useEffect, useMemo, useState } from "react";

import initZombie3dWasm, {
  ZombieArena3dWorld,
} from "../lib/zombie-arena-3d-wasm-pkg/zombie_arena_3d_wasm";

type NavigationMode = "astar" | "flow-field";

type Snapshot = {
  frame: number;
  navigationMode: NavigationMode;
  player: { position: [number, number, number] };
  stats: {
    zombies: number;
    pathReplans: number;
    pathExpanded: number;
    flowFieldBuilds: number;
    flowFieldExpanded: number;
    flowFieldFollowers: number;
    steeringAdjustments: number;
    destroyedBarricadesTotal: number;
  };
};

type BenchmarkResult = {
  mode: NavigationMode;
  frames: number;
  elapsedMs: number;
  planningBuilds: number;
  expandedCells: number;
  followerSteps: number;
  steeringAdjustments: number;
  finalZombies: number;
};

const SEED = 0x5a173d;
const BROAD_PHASE = "uniform-grid";
const FRAME_OPTIONS = [300, 600, 1200] as const;

export function ZombieArena3dNavigationComparison() {
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [frames, setFrames] = useState<number>(600);
  const [results, setResults] = useState<BenchmarkResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void initZombie3dWasm()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  const run = () => {
    if (!ready || running) return;
    setRunning(true);
    setError(null);

    window.setTimeout(() => {
      try {
        const astar = benchmark("astar", frames);
        const flowField = benchmark("flow-field", frames);
        setResults([astar, flowField]);
      } catch (reason) {
        setError(String(reason));
      } finally {
        setRunning(false);
      }
    }, 0);
  };

  const expansionRatio = useMemo(() => {
    if (!results) return null;
    const [astar, flow] = results;
    if (astar.expandedCells === 0) return null;
    return flow.expandedCells / astar.expandedCells;
  }, [results]);

  return (
    <section className="mt-8 overflow-hidden rounded-md border border-border bg-card">
      <div className="border-b border-border p-5 sm:p-6">
        <p className="text-xs font-semibold text-muted-foreground">
          Navigation experiment, same Rust/WASM world
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">One path per zombie or one field for all</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Both runs use the same seed, fixed timestep, stationary player, obstacle field, broad
              phase, zombie spawning, and local separation. Only the global navigation mode changes.
              Planning counters are deterministic; browser runtime is observational.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-muted-foreground">
              Simulated frames
              <NativeSelect
                value={frames}
                disabled={running}
                onChange={(event) => setFrames(Number(event.target.value))}
                className="mt-2"
              >
                {FRAME_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value}, {(value / 60).toFixed(0)} s
                  </option>
                ))}
              </NativeSelect>
            </label>
            <Button size="sm" onClick={run} disabled={!ready || running}>
              {running ? "Running…" : ready ? "Run comparison" : "Loading WASM…"}
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <div className="border-b edge-destructive fill-destructive px-5 py-4 text-sm tone-destructive sm:px-6">
          Comparison failed: {error}
        </div>
      )}

      <div className="p-5 sm:p-6">
        {results ? (
          <>
            <div className="grid gap-4 lg:grid-cols-2">
              {results.map((result) => (
                <ResultCard key={result.mode} result={result} />
              ))}
            </div>
            <div className="mt-5 rounded-md border border-border bg-muted/40 p-4 text-sm leading-6 text-muted-foreground">
              {expansionRatio === null ? (
                <p>No expansion ratio is available for this run.</p>
              ) : (
                <p>
                  The shared flow field expanded{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {(expansionRatio * 100).toFixed(1)}%
                  </span>{" "}
                  as many navigation cells as all A* replans combined in this deterministic
                  workload. It pays for a whole reachable cost field when rebuilt, then every zombie
                  follows that shared result until the goal cell or obstacles change.
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="grid min-h-44 place-items-center rounded-md border border-dashed border-border px-6 text-center text-sm leading-6 text-muted-foreground">
            Run the experiment to compare deterministic planning work. The playable arena above
            continues to use A* by default.
          </div>
        )}
      </div>
    </section>
  );
}

function ResultCard({ result }: { result: BenchmarkResult }) {
  const title = result.mode === "astar" ? "A*, per zombie" : "Flow field, shared";
  return (
    <article className="rounded-md border border-border bg-muted/40 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-foreground">{title}</h3>
        <span className="rounded-full border border-border px-2.5 py-1 font-mono text-xs text-muted-foreground">
          {result.frames} frames
        </span>
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
        <Metric
          label={result.mode === "astar" ? "replans" : "field builds"}
          value={result.planningBuilds}
        />
        <Metric label="cells expanded" value={result.expandedCells} />
        <Metric label="follower steps" value={result.followerSteps} />
        <Metric label="steering adjustments" value={result.steeringAdjustments} />
        <Metric label="final zombies" value={result.finalZombies} />
        <Metric label="browser time" value={`${result.elapsedMs.toFixed(1)} ms`} />
      </dl>
    </article>
  );
}

function benchmark(mode: NavigationMode, frames: number): BenchmarkResult {
  const world = new ZombieArena3dWorld(BROAD_PHASE, SEED);
  let planningBuilds = 0;
  let expandedCells = 0;
  let followerSteps = 0;
  let steeringAdjustments = 0;
  let finalZombies = 0;

  try {
    parseSnapshot(world.set_navigation_mode(mode));
    const started = performance.now();
    for (let frame = 0; frame < frames; frame += 1) {
      const snapshot = parseSnapshot(world.step_json(0, 0, 0, -0.04, -1, false, false));
      if (mode === "astar") {
        planningBuilds += snapshot.stats.pathReplans;
        expandedCells += snapshot.stats.pathExpanded;
      } else {
        planningBuilds += snapshot.stats.flowFieldBuilds;
        expandedCells += snapshot.stats.flowFieldExpanded;
        followerSteps += snapshot.stats.flowFieldFollowers;
      }
      steeringAdjustments += snapshot.stats.steeringAdjustments;
      finalZombies = snapshot.stats.zombies;
    }
    return {
      mode,
      frames,
      elapsedMs: performance.now() - started,
      planningBuilds,
      expandedCells,
      followerSteps,
      steeringAdjustments,
      finalZombies,
    };
  } finally {
    world.free();
  }
}

function parseSnapshot(value: string): Snapshot {
  return JSON.parse(value) as Snapshot;
}

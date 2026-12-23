import committed from "../../.performance/results.json";
import initWasm, { BroadPhaseWorkload, MovingWorkload } from "./wasm-pkg/collision_wasm";

type Sample = { dimensions: Record<string, number>; metrics: Record<string, number> };

/** The committed counts that CI reproduces exactly. */
const operations = new Map<string, Sample[]>(
  committed.map(({ id, samples }) => [id, samples as unknown as Sample[]]),
);

export type Row = { size: number; counts: Record<string, number> };
export type Column = { counter: string; label: string; stroke?: string };
/** Runs one size in this browser. The time belongs to the first counter of its group. */
type Run = (index: number, report: (counts: Record<string, number>, ms: number) => void) => void;
export type Workload = {
  id: string;
  label: string;
  description: string;
  /** What grows from row to row. */
  size: string;
  unit: string;
  /** A stroke puts the column into the chart. */
  columns: Column[];
  rows: Row[];
  run?: Run;
  /** Names of the operations in .performance/contract.json. */
  operations: string[];
};

function rows(...ids: string[]): Row[] {
  const samples = ids.map((id) => operations.get(id)!);
  return samples[0]!.map((sample, index) => ({
    size: Object.values(sample.dimensions)[0]!,
    counts: Object.assign({}, ...samples.map((list) => list[index]!.metrics)),
  }));
}

const algorithms = [
  ["naive", "Naive", "var(--muted-foreground)"],
  ["uniform-grid", "Uniform grid", "var(--chart-4)"],
  ["octree", "Octree", "var(--chart-3)"],
  ["sweep-and-prune", "Sweep and prune", "var(--chart-5)"],
  ["static-bvh", "Static BVH", "var(--chart-1)"],
  ["dynamic-aabb-tree", "Dynamic AABB tree", "var(--chart-2)"],
] as const;

const timed = <T>(work: () => T): [T, number] => {
  const start = performance.now();
  return [work(), performance.now() - start];
};

function broadPhase(id: string, label: string, scenario: string, description: string): Workload {
  return {
    id,
    label,
    description,
    size: "Objects",
    unit: "Box tests",
    columns: [
      { counter: "candidate-pairs", label: "Overlaps" },
      ...algorithms.map(([name, text, stroke]) => ({
        counter: `${name}-aabb-tests`,
        label: text,
        stroke,
      })),
    ],
    rows: rows(`broad-phase-${id}-fixed-density`),
    operations: [`broad-phase-${id}-fixed-density`],
    run(index, report) {
      const scene = new BroadPhaseWorkload(scenario, index + 1);
      for (const [name] of algorithms) {
        const [[tests, pairs], ms] = timed(() => scene.run(name));
        report({ [`${name}-aabb-tests`]: tests!, "candidate-pairs": pairs! }, ms);
      }
      scene.free();
    },
  };
}

export const workloads: Workload[] = [
  broadPhase(
    "clustered",
    "Crowded boxes",
    "clustered",
    "Copies of one crowded scene with 375 boxes, so the crowd never gets denser. A good algorithm needs eight times the tests for eight times the boxes.",
  ),
  broadPhase(
    "sparse",
    "Scattered boxes",
    "uniform",
    "The same number of boxes spread out evenly. Almost nothing touches, so every test is wasted work.",
  ),
  {
    id: "moving",
    label: "Moving boxes",
    description:
      "Every box moves for eight frames. The dynamic AABB tree is kept, and only a box that leaves its larger outer box has to be inserted again.",
    size: "Objects",
    unit: "Boxes",
    columns: [
      { counter: "body-updates", label: "Moved", stroke: "var(--chart-4)" },
      { counter: "reinsertions", label: "Inserted again", stroke: "var(--chart-2)" },
      { counter: "full-builds", label: "Trees rebuilt" },
      { counter: "bodies-materialized", label: "Boxes copied" },
    ],
    rows: rows("retained-dynamic-tree-frame-sync"),
    operations: ["retained-dynamic-tree-frame-sync"],
    run(index, report) {
      const scene = new MovingWorkload(index + 1);
      const [[built, copied, moved, inserted], ms] = timed(() => scene.run());
      report(
        {
          "body-updates": moved!,
          reinsertions: inserted!,
          "full-builds": built!,
          "bodies-materialized": copied!,
        },
        ms,
      );
      scene.free();
    },
  },
  {
    id: "paths",
    label: "Path finding",
    description:
      "Zombies in the 3D arena share one map of the way to the player. More zombies only look it up more often. It is searched again when a wall is built or the player moves to another cell.",
    size: "Zombies",
    unit: "Cells",
    columns: [
      { counter: "expanded-cells", label: "Searched", stroke: "var(--chart-2)" },
      { counter: "follow-lookups", label: "Looked up in 21 frames", stroke: "var(--chart-4)" },
      { counter: "topology-change-expanded-cells", label: "Searched after a new wall" },
      { counter: "goal-change-expanded-cells", label: "Searched after a move" },
    ],
    rows: rows("shared-flow-field-fixed-goal", "shared-flow-field-change-rebuild"),
    operations: ["shared-flow-field-fixed-goal", "shared-flow-field-change-rebuild"],
  },
];

export type Live = { milliseconds: Record<string, number>; matches: boolean };

/** Runs a workload in this browser, size by size, and compares every count with the committed one. */
export async function runHere(workload: Workload, onRow: (row: Live) => void) {
  await initWasm();
  for (const [index, row] of workload.rows.entries()) {
    // Lets the page show the previous row before the next one blocks it.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const live: Live = { milliseconds: {}, matches: true };
    workload.run!(index, (counts, ms) => {
      for (const [counter, count] of Object.entries(counts)) {
        live.matches &&= count === row.counts[counter];
      }
      live.milliseconds[Object.keys(counts)[0]!] = ms;
    });
    onRow(live);
  }
}

/** Browser and system, as a caption for measured times. */
export function browserName(agent: string): string {
  const [, name, version] = /(Firefox|Edg|OPR|Chrome|Version)\/(\d+)/.exec(
    agent.replace(/Chrome(?=.*(Edg|OPR)\/)/, ""),
  ) ?? [null, "an unknown browser", ""];
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", Version: "Safari" };
  const system = /Android|iPhone|iPad|Windows|Mac OS|Linux/.exec(agent)?.[0] ?? "an unknown system";
  return `${names[name!] ?? name} ${version} on ${system}`.replace("  ", " ");
}

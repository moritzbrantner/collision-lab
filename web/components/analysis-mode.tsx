"use client";

import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import { useEffect, useMemo, useState } from "react";

import initWasm, { DemoWorld } from "../lib/wasm-pkg/collision_wasm";
import { BroadPhaseCharts, type BroadPhase } from "./broad-phase-charts";
import { LabTable, monoColumn, type LabColumn } from "./lab-table";
import { count, fewestTestsWords, times } from "../lib/words";

type Scenario = "uniform" | "clustered";

type Measurement = {
  tests: number;
  overlaps: number;
  reduction: number;
};

type AnalysisRow = {
  objects: number;
  possiblePairs: number;
  measurements: Record<BroadPhase, Measurement>;
};

type Snapshot = {
  possiblePairs: number;
  stats: {
    aabbTests: number;
    spatialOverlaps: number;
  };
};

const COUNTS = [50, 100, 250, 500, 1000] as const;
const ALGORITHMS: { id: BroadPhase; label: string; complexity: string }[] = [
  { id: "naive", label: "Naive", complexity: "O(n²)" },
  { id: "uniform-grid", label: "Uniform grid", complexity: "≈ O(n + k)" },
  { id: "octree", label: "Octree", complexity: "distribution-dependent" },
  {
    id: "sweep-and-prune",
    label: "Sweep & prune",
    complexity: "O(n log n + k)",
  },
  {
    id: "static-bvh",
    label: "Static BVH",
    complexity: "hierarchy-dependent",
  },
  {
    id: "dynamic-aabb-tree",
    label: "Dynamic AABB tree",
    complexity: "update/query-dependent",
  },
];

const CHART_LABELS = Object.fromEntries(
  ALGORITHMS.map(({ id, label, complexity }) => [id, `${label}, ${complexity}`]),
) as Record<BroadPhase, string>;

function testsByAlgorithm(row: AnalysisRow) {
  return Object.fromEntries(ALGORITHMS.map(({ id }) => [id, row.measurements[id].tests])) as Record<
    BroadPhase,
    number
  >;
}

const RESULT_COLUMNS: LabColumn<AnalysisRow>[] = [
  monoColumn("objects", "Objects", (row) => row.objects.toLocaleString(), "primary"),
  monoColumn("possible-pairs", "Possible pairs", (row) => row.possiblePairs.toLocaleString()),
  ...ALGORITHMS.map((algorithm): LabColumn<AnalysisRow> => ({
    id: algorithm.id,
    header: algorithm.label,
    accessor: (row) => row.measurements[algorithm.id],
    cellClassName: "px-5 py-4",
    cell: ({ row }) => {
      const measurement = row.measurements[algorithm.id];
      return (
        <>
          <div className="font-mono text-foreground">{measurement.tests.toLocaleString()}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {measurement.reduction.toFixed(2)}% avoided
          </div>
        </>
      );
    },
  })),
];

export function AnalysisMode() {
  const [scenario, setScenario] = useState<Scenario>("uniform");
  const [rows, setRows] = useState<AnalysisRow[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      setRows([]);
      setProgress(0);
      setError(null);
      try {
        await initWasm();
        const nextRows: AnalysisRow[] = [];

        for (let index = 0; index < COUNTS.length; index += 1) {
          if (cancelled) return;
          const objects = COUNTS[index];
          const worldExtent = 12 * Math.cbrt(objects / COUNTS[0]);
          const world = new DemoWorld(scenario, objects, 4, 1.5, 42, worldExtent, 0.6, 0, 0, 0);
          world.set_layer_interaction(1, 1, true);

          const measurements = {} as Record<BroadPhase, Measurement>;
          let possiblePairs = 0;
          for (const algorithm of ALGORITHMS) {
            const snapshot = JSON.parse(world.snapshot_json(algorithm.id)) as Snapshot;
            possiblePairs = snapshot.possiblePairs;
            measurements[algorithm.id] = {
              tests: snapshot.stats.aabbTests,
              overlaps: snapshot.stats.spatialOverlaps,
              reduction:
                possiblePairs === 0 ? 0 : 100 * (1 - snapshot.stats.aabbTests / possiblePairs),
            };
          }
          world.free();

          nextRows.push({ objects, possiblePairs, measurements });
          if (!cancelled) {
            setRows([...nextRows]);
            setProgress(index + 1);
          }
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        }
      } catch (reason) {
        if (!cancelled) setError(String(reason));
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [scenario]);

  const finalRow = rows.at(-1);
  const others = useMemo(
    () =>
      finalRow
        ? ALGORITHMS.filter(({ id }) => id !== "naive")
            .map(({ id, label }) => ({ label, tests: finalRow.measurements[id].tests }))
            .sort((left, right) => left.tests - right.tests)
        : [],
    [finalRow],
  );
  const naiveTests = finalRow?.measurements.naive.tests ?? 0;
  const slowest = others.at(-1);

  return (
    <div className="space-y-8">
      <section className="rounded-md border border-border bg-muted/30 p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">More objects, more tests</h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              Your browser runs the Rust code for each point. The space grows with the number of
              boxes, so they never get more crowded and only the algorithm makes the difference.
            </p>
          </div>
          <label className="text-xs font-semibold text-muted-foreground">
            Scene distribution
            <NativeSelect
              value={scenario}
              onChange={(event) => setScenario(event.target.value as Scenario)}
              className="mt-2"
            >
              <option value="uniform">Uniform</option>
              <option value="clustered">Clustered</option>
            </NativeSelect>
          </label>
        </div>

        <p aria-live="polite" className="mt-5 min-h-14 max-w-3xl leading-7">
          {progress === COUNTS.length && finalRow && slowest ? (
            <>
              <strong className="font-semibold">With {count(finalRow.objects)} boxes:</strong>{" "}
              {fewestTestsWords(others, naiveTests)} {slowest.label} saves the least of the other
              five and still needs {times(naiveTests / slowest.tests)} times fewer than that.
            </>
          ) : null}
        </p>

        <div className="mt-6 min-h-96">
          {rows.length > 0 ? (
            <BroadPhaseCharts
              labels={CHART_LABELS}
              rows={rows.map((row) => ({ objects: row.objects, tests: testsByAlgorithm(row) }))}
            />
          ) : null}
        </div>

        {progress < COUNTS.length && !error && (
          <p className="mt-4 text-sm text-muted-foreground">
            Measuring scene {progress + 1} of {COUNTS.length}
          </p>
        )}
        {error && (
          <p className="mt-4 rounded-lg border edge-destructive fill-destructive p-3 text-sm tone-destructive">
            {error}
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-md border border-border bg-muted/30">
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <h2 className="text-lg font-semibold">Box tests</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Fewer is better. All algorithms find the same overlaps.
          </p>
        </div>
        <LabTable
          className="keep-first"
          columns={RESULT_COLUMNS}
          rows={rows}
          rowKey="objects"
          minWidth="64rem"
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <AnalysisNote
          title="Which one is best depends on the scene"
          copy="Switch to Clustered above, or look at the named scenes below. Crowding, box sizes and the grid cell decide how many pairs are left to test."
        />
        <AnalysisNote
          title="Why the naive method stays"
          copy="It tests every pair, so it cannot miss one. The other five have to find exactly the same pairs, and its curve shows how much work they save."
        />
      </section>
    </div>
  );
}

function AnalysisNote({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/30 p-5">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
    </div>
  );
}

"use client";

import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import { useEffect, useMemo, useState } from "react";

import initWasm, { DemoWorld } from "../lib/wasm-pkg/collision_wasm";
import { LabTable, monoColumn, type LabColumn } from "./lab-table";
import { ScalingChart } from "./scaling-chart";

type AlgorithmId =
  | "naive"
  | "uniform-grid"
  | "octree"
  | "sweep-and-prune"
  | "static-bvh"
  | "dynamic-aabb-tree";

type Scenario = "uniform" | "clustered";

type Measurement = {
  tests: number;
  overlaps: number;
  reduction: number;
};

type AnalysisRow = {
  objects: number;
  possiblePairs: number;
  measurements: Record<AlgorithmId, Measurement>;
};

type Snapshot = {
  possiblePairs: number;
  stats: {
    aabbTests: number;
    spatialOverlaps: number;
  };
};

const COUNTS = [50, 100, 250, 500, 1000] as const;
const ALGORITHMS: { id: AlgorithmId; label: string; complexity: string; stroke: string }[] = [
  { id: "naive", label: "Naive", complexity: "O(n²)", stroke: "var(--muted-foreground)" },
  { id: "uniform-grid", label: "Uniform grid", complexity: "≈ O(n + k)", stroke: "var(--chart-4)" },
  { id: "octree", label: "Octree", complexity: "distribution-dependent", stroke: "var(--chart-3)" },
  {
    id: "sweep-and-prune",
    label: "Sweep & prune",
    complexity: "O(n log n + k)",
    stroke: "var(--chart-5)",
  },
  {
    id: "static-bvh",
    label: "Static BVH",
    complexity: "hierarchy-dependent",
    stroke: "var(--chart-1)",
  },
  {
    id: "dynamic-aabb-tree",
    label: "Dynamic AABB tree",
    complexity: "update/query-dependent",
    stroke: "var(--chart-2)",
  },
];

const CHART_SERIES = ALGORITHMS.map(({ id, label, complexity, stroke }) => ({
  id,
  label: `${label}, ${complexity}`,
  stroke,
}));

function testsByAlgorithm(row: AnalysisRow) {
  return Object.fromEntries(ALGORITHMS.map(({ id }) => [id, row.measurements[id].tests])) as Record<
    AlgorithmId,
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
    cell: (_, row) => {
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

          const measurements = {} as Record<AlgorithmId, Measurement>;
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
  const bestAtLargest = useMemo(() => {
    if (!finalRow) return null;
    return ALGORITHMS.filter((algorithm) => algorithm.id !== "naive")
      .map((algorithm) => ({
        algorithm,
        measurement: finalRow.measurements[algorithm.id],
      }))
      .sort((left, right) => left.measurement.tests - right.measurement.tests)[0];
  }, [finalRow]);

  return (
    <div className="space-y-8">
      <section className="rounded-md border border-border bg-muted/30 p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">More objects, more tests</h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              Each point is computed by the real Rust/WASM implementation. World volume grows with
              object count so average density stays roughly constant; this isolates algorithm
              scaling better than squeezing more objects into the same box.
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

        <div className="mt-6">
          <ScalingChart
            rows={rows.map((row) => ({ size: row.objects, values: testsByAlgorithm(row) }))}
            series={CHART_SERIES}
            unit="Exact AABB tests"
            size="Objects"
          />
        </div>

        {progress < COUNTS.length && !error && (
          <p className="mt-4 text-sm text-muted-foreground">
            Measuring deterministic scene {progress + 1} of {COUNTS.length}…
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
          <h2 className="text-lg font-semibold">Exact AABB tests</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Lower is better. All algorithms must still return the same overlap pair set.
          </p>
        </div>
        <LabTable columns={RESULT_COLUMNS} rows={rows} rowKey="objects" minWidth="64rem" />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <AnalysisNote
          title="Big-O is not the whole story"
          copy="Uniform grids, octrees, sweeps, and BVH-style trees exploit different structure. Distribution, object size, temporal coherence, and tuning determine how much work survives before the exact overlap test."
        />
        <AnalysisNote
          title="The oracle stays visible"
          copy="Naive all-pairs is intentionally retained. Its quadratic curve gives every optimization a fixed correctness baseline and makes the amount of avoided work concrete."
        />
        <AnalysisNote
          title="Current largest scene"
          copy={
            bestAtLargest && finalRow
              ? `${bestAtLargest.algorithm.label} performs ${bestAtLargest.measurement.tests.toLocaleString()} exact tests at ${finalRow.objects.toLocaleString()} objects in this ${scenario} workload.`
              : "Measurements are still running."
          }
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

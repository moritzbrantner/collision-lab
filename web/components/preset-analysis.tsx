"use client";

import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import { useEffect, useMemo, useState } from "react";

import initWasm, {
  preset_analysis_json,
  preset_catalog_json,
} from "../lib/wasm-pkg/collision_wasm";
import { LabTable, type LabColumn } from "./lab-table";

type AlgorithmId =
  | "naive"
  | "uniform-grid"
  | "octree"
  | "sweep-and-prune"
  | "static-bvh"
  | "dynamic-aabb-tree";

type PresetConfig = {
  objects: number;
  scenario: "uniform" | "clustered";
  cellSize: number;
  fatMargin: number;
  seed: number;
  worldExtent: number;
  halfExtent: number;
  dynamicFraction: number;
  speed: number;
  sensorFraction: number;
};

type PresetMeta = {
  id: string;
  title: string;
  description: string;
  config: PresetConfig;
};

type Measurement = {
  algorithm: AlgorithmId;
  aabbTests: number;
  overlaps: number;
  reduction: number;
  pairParity: boolean;
};

type PresetAnalysis = {
  preset: PresetMeta;
  possiblePairs: number;
  overlaps: number;
  pairParity: boolean;
  measurements: Measurement[];
};

const OBJECT_COUNTS = [100, 250, 500] as const;
const ALGORITHMS: { id: AlgorithmId; label: string }[] = [
  { id: "naive", label: "Naive" },
  { id: "uniform-grid", label: "Grid" },
  { id: "octree", label: "Octree" },
  { id: "sweep-and-prune", label: "Sweep" },
  { id: "static-bvh", label: "Static BVH" },
  { id: "dynamic-aabb-tree", label: "Dynamic tree" },
];

const PRESET_COLUMNS: LabColumn<PresetAnalysis>[] = [
  {
    id: "workload",
    header: "Workload",
    accessor: (row) => row.preset.id,
    width: "18rem",
    cellClassName: "px-5 py-5 align-top",
    cell: ({ row }) => (
      <>
        <div className="font-semibold text-foreground">{row.preset.title}</div>
        <div className="mt-1 font-mono text-xs text-muted-foreground">{row.preset.id}</div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{row.preset.description}</p>
        <div
          className={`mt-3 text-xs font-semibold ${row.pairParity ? "tone-success" : "tone-destructive"}`}
        >
          {row.pairParity ? "exact pair parity" : "PAIR MISMATCH"}
        </div>
      </>
    ),
  },
  {
    id: "configuration",
    header: "Rust configuration",
    accessor: (row) => row.preset.config,
    width: "18rem",
    cellClassName: "px-5 py-5 align-top font-mono text-xs leading-6 text-muted-foreground",
    cell: ({ row }) => (
      <>
        <div>
          {row.preset.config.scenario}, seed {row.preset.config.seed}
        </div>
        <div>world ±{row.preset.config.worldExtent.toFixed(2)}</div>
        <div>half extent {row.preset.config.halfExtent.toFixed(2)}</div>
        <div>grid cell {row.preset.config.cellSize.toFixed(2)}</div>
        <div>
          {row.overlaps.toLocaleString()} overlaps / {row.possiblePairs.toLocaleString()} possible
        </div>
      </>
    ),
  },
  ...ALGORITHMS.map((algorithm): LabColumn<PresetAnalysis> => ({
    id: algorithm.id,
    header: algorithm.label,
    headerClassName: "px-4 py-3",
    accessor: (row) =>
      row.measurements.find((measurement) => measurement.algorithm === algorithm.id),
    cellClassName: "px-4 py-5 align-top",
    cell: ({ row }) => {
      const measurement = row.measurements.find((entry) => entry.algorithm === algorithm.id);
      return measurement ? (
        <>
          <div className="font-mono text-sm text-foreground">
            {measurement.aabbTests.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {measurement.reduction.toFixed(1)}% avoided
          </div>
        </>
      ) : (
        <span className="text-muted-foreground">none</span>
      );
    },
  })),
];

export function PresetAnalysis() {
  const [objects, setObjects] = useState<(typeof OBJECT_COUNTS)[number]>(250);
  const [catalog, setCatalog] = useState<PresetMeta[]>([]);
  const [rows, setRows] = useState<PresetAnalysis[]>([]);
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
        const nextCatalog = JSON.parse(preset_catalog_json(objects)) as PresetMeta[];
        if (cancelled) return;
        setCatalog(nextCatalog);

        const nextRows: PresetAnalysis[] = [];
        for (let index = 0; index < nextCatalog.length; index += 1) {
          if (cancelled) return;
          const result = JSON.parse(
            preset_analysis_json(nextCatalog[index].id, objects),
          ) as PresetAnalysis;
          nextRows.push(result);
          setRows([...nextRows]);
          setProgress(index + 1);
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
  }, [objects]);

  const everythingOverlaps = rows.find((row) => row.preset.id === "everything-overlaps");
  const badGrid = rows.find((row) => row.preset.id === "bad-grid");
  const worstCaseExact = useMemo(() => {
    if (!everythingOverlaps) return false;
    return everythingOverlaps.measurements.every(
      (measurement) => measurement.aabbTests === everythingOverlaps.possiblePairs,
    );
  }, [everythingOverlaps]);

  return (
    <section className="overflow-hidden rounded-md border border-border bg-muted/30">
      <div className="border-b border-border p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">Named workloads</h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              These recipes are defined in Rust. The browser asks for a name such as{" "}
              <code className="text-foreground">bad-grid</code> or{" "}
              <code className="text-foreground">everything-overlaps</code>; Rust chooses the world
              extent, distribution, collider size, cell size, seed, and other parameters, then
              measures every broad phase without serializing its pair list.
            </p>
          </div>
          <label className="text-xs font-semibold text-muted-foreground">
            Objects per workload
            <NativeSelect
              value={objects}
              onChange={(event) =>
                setObjects(Number(event.target.value) as (typeof OBJECT_COUNTS)[number])
              }
              className="mt-2"
            >
              {OBJECT_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count.toLocaleString()}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>
      </div>

      {error && (
        <div className="m-5 rounded-md border edge-destructive fill-destructive p-4 text-sm tone-destructive">
          {error}
        </div>
      )}

      {!error && progress < catalog.length && (
        <div className="border-b border-border px-5 py-3 text-sm text-muted-foreground sm:px-7">
          Measuring Rust workload {progress + 1} of {catalog.length}…
        </div>
      )}

      <LabTable
        columns={PRESET_COLUMNS}
        rows={rows}
        rowKey={(row) => row.preset.id}
        minWidth="72rem"
      />

      <div className="grid gap-4 border-t border-border p-5 sm:p-7 md:grid-cols-3">
        <Insight
          title="Bad grid isolates a tuning failure"
          copy={badGrid ? badGridInsight(badGrid) : "Measuring the oversized-cell workload…"}
        />
        <Insight
          title="Everything overlaps"
          copy={
            everythingOverlaps
              ? worstCaseExact
                ? `All ${everythingOverlaps.possiblePairs.toLocaleString()} unique pairs are exact overlaps, so every broad phase must ultimately test them. There is nothing spatial to prune.`
                : "The worst-case invariant did not hold; inspect parity before drawing conclusions."
              : "Measuring the all-overlap workload…"
          }
        />
        <Insight
          title="Same recipe, same work"
          copy="Rust owns each recipe under its name, so every run of a name measures the same scene."
        />
      </div>
    </section>
  );
}

function badGridInsight(row: PresetAnalysis) {
  const grid = row.measurements.find((measurement) => measurement.algorithm === "uniform-grid");
  const baseline = row.measurements.find((measurement) => measurement.algorithm === "naive");
  if (!grid || !baseline || baseline.aabbTests === 0) return "No comparable grid result.";
  const share = (100 * grid.aabbTests) / baseline.aabbTests;
  return `The deliberately oversized cell makes the grid perform ${share.toFixed(1)}% as many exact AABB tests as naive all-pairs in this workload. The algorithm is correct; the spatial partition is simply unhelpful.`;
}

function Insight({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/40 p-5">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
    </div>
  );
}

"use client";

import { ChartLines } from "@moritzbrantner/charts/plain";
import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import { useEffect, useMemo, useState } from "react";

import initWasm, { DemoWorld } from "../lib/wasm-pkg/collision_wasm";
import {
  createWebGpuGridRunner,
  type WebGpuGridMeasurement,
  type WebGpuGridRunner,
} from "../lib/webgpu-grid";
import {
  createWebGpuNaiveRunner,
  type WebGpuNaiveMeasurement,
  type WebGpuNaiveRunner,
} from "../lib/webgpu-naive";
import { LabTable, monoColumn, type LabColumn } from "./lab-table";
import { times } from "../lib/words";

type Scenario = "uniform" | "clustered";

type BodySnapshot = {
  id: number;
  min: [number, number, number];
  max: [number, number, number];
};

type Snapshot = {
  bodies: BodySnapshot[];
  pairs: [number, number][];
  possiblePairs: number;
  stats: {
    aabbTests: number;
    occupiedCells: number | null;
    spatialOverlaps: number;
  };
};

type InteractionMatrix = {
  layers: { bits: number }[];
};

type GpuNaiveSummary = Omit<WebGpuNaiveMeasurement, "bitset">;
type GpuGridSummary = Omit<WebGpuGridMeasurement, "bitset">;

type ComputeRow = {
  objects: number;
  possiblePairs: number;
  overlaps: number;
  cpuNaiveMs: number;
  cpuGridMs: number;
  cpuGridAabbTests: number;
  cpuGridOccupiedCells: number;
  gpuNaive: GpuNaiveSummary | null;
  gpuGrid: GpuGridSummary | null;
  naiveParity: boolean | null;
  gridPairParity: boolean | null;
  gridWorkParity: boolean | null;
};

const COUNTS = [100, 250, 500, 1000, 2500, 5000] as const;
const SAMPLES = 3;
const CELL_SIZE = 4;

const msOrDash = (value: number | null | undefined) => (value == null ? "none" : formatMs(value));
const objectsColumn = monoColumn<ComputeRow>(
  "objects",
  "Objects",
  (row) => row.objects.toLocaleString(),
  "primary",
);

const TIMING_COLUMNS: LabColumn<ComputeRow>[] = [
  objectsColumn,
  monoColumn("cpu-naive", "CPU naive", (row) => formatMs(row.cpuNaiveMs), "primary"),
  monoColumn("gpu-naive", "WebGPU naive", (row) => msOrDash(row.gpuNaive?.totalMs), "primary"),
  monoColumn("cpu-grid", "CPU grid", (row) => formatMs(row.cpuGridMs), "primary"),
  monoColumn("gpu-grid", "WebGPU grid", (row) => msOrDash(row.gpuGrid?.totalMs), "primary"),
  monoColumn("gpu-grid-pass", "GPU grid pass", (row) => msOrDash(row.gpuGrid?.computeMs)),
  {
    id: "fastest",
    header: "Fastest valid",
    accessor: (row) => fastestBackend(row).label,
    cellClassName: "px-5 py-4 font-semibold text-foreground",
  },
];

const GRID_WORK_COLUMNS: LabColumn<ComputeRow>[] = [
  objectsColumn,
  monoColumn("possible-pairs", "Possible pairs", (row) => row.possiblePairs.toLocaleString()),
  monoColumn("cpu-tests", "Grid AABB tests CPU", (row) => row.cpuGridAabbTests.toLocaleString()),
  monoColumn(
    "gpu-tests",
    "Grid AABB tests GPU",
    (row) => row.gpuGrid?.aabbTests.toLocaleString() ?? "none",
  ),
  monoColumn("eliminated", "Eliminated", (row) =>
    formatPercent(1 - row.cpuGridAabbTests / Math.max(1, row.possiblePairs)),
  ),
  monoColumn(
    "occupied-cells",
    "Occupied cells CPU/GPU",
    (row) =>
      `${row.cpuGridOccupiedCells.toLocaleString()} / ${row.gpuGrid?.occupiedCells.toLocaleString() ?? "none"}`,
  ),
  monoColumn(
    "memberships",
    "Memberships",
    (row) => row.gpuGrid?.memberships.toLocaleString() ?? "none",
  ),
  {
    id: "pair-parity",
    header: "Pair parity",
    accessor: (row) => row.gridPairParity,
    cellClassName: "px-5 py-4",
    cell: ({ row }) => <ParityLabel value={row.gridPairParity} />,
  },
  {
    id: "work-parity",
    header: "Work parity",
    accessor: (row) => row.gridWorkParity,
    cellClassName: "px-5 py-4",
    cell: ({ row }) => <ParityLabel value={row.gridWorkParity} />,
  },
];

const GPU_COST_COLUMNS: LabColumn<ComputeRow>[] = [
  objectsColumn,
  monoColumn("naive-prepare", "Naive prepare", (row) => msOrDash(row.gpuNaive?.prepareUploadMs)),
  monoColumn("naive-pass", "Naive pass", (row) => msOrDash(row.gpuNaive?.computeMs)),
  monoColumn("grid-prepare", "Grid prepare", (row) => msOrDash(row.gpuGrid?.prepareUploadMs)),
  monoColumn("grid-build", "Grid build", (row) => msOrDash(row.gpuGrid?.buildPassMs)),
  monoColumn("grid-test", "Grid test", (row) => msOrDash(row.gpuGrid?.testPassMs)),
  monoColumn("grid-submit", "Grid submit→map", (row) => msOrDash(row.gpuGrid?.submitReadbackMs)),
];

export function ComputeMode() {
  const [scenario, setScenario] = useState<Scenario>("uniform");
  const [rows, setRows] = useState<ComputeRow[]>([]);
  const [progress, setProgress] = useState(0);
  const [naiveGpuSetup, setNaiveGpuSetup] = useState<{
    setupMs: number;
    timestampSupported: boolean;
  } | null>(null);
  const [gridGpuSetup, setGridGpuSetup] = useState<{
    setupMs: number;
    timestampSupported: boolean;
  } | null>(null);
  const [gpuUnavailable, setGpuUnavailable] = useState<string | null>(null);
  const [gridGpuUnavailable, setGridGpuUnavailable] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let naiveRunner: WebGpuNaiveRunner | null = null;
    let gridRunner: WebGpuGridRunner | null = null;

    const run = async () => {
      setRows([]);
      setProgress(0);
      setNaiveGpuSetup(null);
      setGridGpuSetup(null);
      setGpuUnavailable(null);
      setGridGpuUnavailable(null);
      setError(null);

      try {
        await initWasm();
        try {
          naiveRunner = await createWebGpuNaiveRunner();
          if (!cancelled) {
            setNaiveGpuSetup({
              setupMs: naiveRunner.setupMs,
              timestampSupported: naiveRunner.timestampSupported,
            });
          }
        } catch (reason) {
          if (!cancelled) setGpuUnavailable(messageOf(reason));
        }

        if (naiveRunner) {
          try {
            gridRunner = await createWebGpuGridRunner();
            if (!cancelled) {
              setGridGpuSetup({
                setupMs: gridRunner.setupMs,
                timestampSupported: gridRunner.timestampSupported,
              });
            }
          } catch (reason) {
            if (!cancelled) setGridGpuUnavailable(messageOf(reason));
          }
        }

        const nextRows: ComputeRow[] = [];
        for (let index = 0; index < COUNTS.length; index += 1) {
          if (cancelled) return;
          const objects = COUNTS[index];
          const worldExtent = 12 * Math.cbrt(objects / COUNTS[0]);
          const world = new DemoWorld(
            scenario,
            objects,
            CELL_SIZE,
            1.5,
            42,
            worldExtent,
            0.6,
            0,
            0,
            0,
          );

          try {
            enableEveryLayerPair(world);
            const naiveSnapshot = JSON.parse(world.snapshot_json("naive")) as Snapshot;
            const gridSnapshot = JSON.parse(world.snapshot_json("uniform-grid")) as Snapshot;
            assertRustOracleContract(naiveSnapshot, gridSnapshot);

            const oracleBitset = pairBitset(naiveSnapshot);
            const rustGridBitset = pairBitset(gridSnapshot);
            if (!bitsetsEqual(oracleBitset, rustGridBitset)) {
              throw new Error(
                `Rust uniform-grid pair parity failed at ${objects.toLocaleString()} objects.`,
              );
            }
            if (gridSnapshot.stats.occupiedCells == null) {
              throw new Error("Rust uniform-grid snapshot did not report occupied cells.");
            }

            const cpuNaiveSamples: number[] = [];
            const cpuGridSamples: number[] = [];
            let cpuNaiveCount = 0;
            let cpuGridCount = 0;
            for (let sample = 0; sample < SAMPLES; sample += 1) {
              let started = performance.now();
              cpuNaiveCount = world.naive_overlap_count();
              cpuNaiveSamples.push(performance.now() - started);

              started = performance.now();
              cpuGridCount = world.uniform_grid_overlap_count();
              cpuGridSamples.push(performance.now() - started);
            }
            if (
              cpuNaiveCount !== naiveSnapshot.stats.spatialOverlaps ||
              cpuGridCount !== naiveSnapshot.stats.spatialOverlaps
            ) {
              throw new Error(
                `Rust benchmark/oracle mismatch at ${objects.toLocaleString()} objects.`,
              );
            }

            const aabbs = packAabbs(naiveSnapshot.bodies);
            const naiveGpuSamples: WebGpuNaiveMeasurement[] = [];
            const gridGpuSamples: WebGpuGridMeasurement[] = [];
            let naiveParity: boolean | null = null;
            let gridPairParity: boolean | null = null;
            let gridWorkParity: boolean | null = null;

            if (naiveRunner) {
              for (let sample = 0; sample < SAMPLES; sample += 1) {
                const measurement = await naiveRunner.run(aabbs, objects);
                naiveGpuSamples.push(measurement);
                naiveParity =
                  (naiveParity ?? true) && bitsetsEqual(oracleBitset, measurement.bitset);
                if (cancelled) return;
              }
            }

            if (gridRunner) {
              for (let sample = 0; sample < SAMPLES; sample += 1) {
                const measurement = await gridRunner.run(aabbs, objects, CELL_SIZE);
                gridGpuSamples.push(measurement);
                gridPairParity =
                  (gridPairParity ?? true) && bitsetsEqual(oracleBitset, measurement.bitset);
                gridWorkParity =
                  (gridWorkParity ?? true) &&
                  measurement.aabbTests === gridSnapshot.stats.aabbTests &&
                  measurement.occupiedCells === gridSnapshot.stats.occupiedCells;
                if (cancelled) return;
              }
            }

            const gpuNaive =
              naiveGpuSamples.length > 0 ? omitNaiveBitset(medianByTotal(naiveGpuSamples)) : null;
            const gpuGrid =
              gridGpuSamples.length > 0 ? omitGridBitset(medianByTotal(gridGpuSamples)) : null;

            nextRows.push({
              objects,
              possiblePairs: naiveSnapshot.possiblePairs,
              overlaps: naiveSnapshot.stats.spatialOverlaps,
              cpuNaiveMs: median(cpuNaiveSamples),
              cpuGridMs: median(cpuGridSamples),
              cpuGridAabbTests: gridSnapshot.stats.aabbTests,
              cpuGridOccupiedCells: gridSnapshot.stats.occupiedCells,
              gpuNaive,
              gpuGrid,
              naiveParity,
              gridPairParity,
              gridWorkParity,
            });
          } finally {
            world.free();
          }

          if (!cancelled) {
            setRows([...nextRows]);
            setProgress(index + 1);
          }
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        }
      } catch (reason) {
        if (!cancelled) setError(messageOf(reason));
      } finally {
        naiveRunner?.destroy();
        gridRunner?.destroy();
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [scenario]);

  const naiveGpuCrossover = useMemo(
    () =>
      rows.find(
        (row) =>
          row.naiveParity === true &&
          row.gpuNaive !== null &&
          row.gpuNaive.totalMs < row.cpuNaiveMs,
      ) ?? null,
    [rows],
  );
  const gridGpuCrossover = useMemo(
    () =>
      rows.find(
        (row) =>
          row.gridPairParity === true &&
          row.gridWorkParity === true &&
          row.gpuGrid !== null &&
          row.gpuGrid.totalMs < row.cpuGridMs,
      ) ?? null,
    [rows],
  );
  const finalRow = rows.at(-1);
  const winner = finalRow ? fastestBackend(finalRow) : null;
  const naiveParityStatus = verificationStatus(
    rows.map((row) => row.naiveParity),
    progress,
    Boolean(gpuUnavailable),
  );
  const gridParityStatus = verificationStatus(
    rows.map((row) =>
      row.gridPairParity == null || row.gridWorkParity == null
        ? null
        : row.gridPairParity && row.gridWorkParity,
    ),
    progress,
    Boolean(gpuUnavailable || gridGpuUnavailable),
  );

  return (
    <div className="space-y-8">
      <section className="rounded-md border border-border bg-muted/30 p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">Four combinations, measured here</h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              A better algorithm tests fewer pairs. A graphics card tests many pairs at once. Here
              both are tried alone and together on the same boxes, and a time only counts when the
              answer is exactly the same.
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
          {progress === COUNTS.length && finalRow ? resultWords(finalRow) : null}
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Outcome
            label="Fastest with the most boxes"
            value={winner?.label ?? "pending"}
            detail={
              winner && finalRow
                ? `${formatMs(winner.ms)} at ${finalRow.objects.toLocaleString()} objects.`
                : "Known when the last scene is measured."
            }
          />
          <Outcome
            label="Naive answers on the GPU"
            value={naiveParityStatus}
            detail="Every overlap has to match the one Rust found."
          />
          <Outcome
            label="Grid answers on the GPU"
            value={gridParityStatus}
            detail="Overlaps, box tests and used cells have to match Rust."
          />
          <Outcome
            label="Starting the GPU"
            value={formatSetup(naiveGpuSetup, gridGpuSetup, gpuUnavailable)}
            detail="Happens once and is not part of the times below."
          />
        </div>

        {gpuUnavailable && (
          <p className="mt-5 rounded-md border edge-warning fill-warning p-4 text-sm leading-6 tone-warning">
            {gpuUnavailable} The CPU is still measured. For the graphics card, open this page in a
            browser with WebGPU, such as a current Chrome or Edge on a computer.
          </p>
        )}
        {gridGpuUnavailable && (
          <p className="mt-5 rounded-md border edge-warning fill-warning p-4 text-sm leading-6 tone-warning">
            The grid could not start on the graphics card: {gridGpuUnavailable}
          </p>
        )}
        {error && (
          <p className="mt-5 rounded-md border edge-destructive fill-destructive p-4 text-sm leading-6 tone-destructive">
            {error}
          </p>
        )}

        <div className="mt-7">
          <TimingChart rows={rows} />
        </div>

        {progress < COUNTS.length && !error && (
          <p className="mt-4 text-sm text-muted-foreground">
            Measuring scene {progress + 1} of {COUNTS.length}, each {SAMPLES} times
          </p>
        )}
      </section>

      <section className="overflow-hidden rounded-md border border-border bg-muted/30">
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <h2 className="text-lg font-semibold">Times</h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
            The time of one answer. For the GPU it includes sending the boxes and reading the answer
            back, but not starting the GPU.
          </p>
        </div>
        <LabTable
          className="keep-first"
          columns={TIMING_COLUMNS}
          rows={rows}
          rowKey="objects"
          minWidth="72rem"
        />
      </section>

      <section className="overflow-hidden rounded-md border border-border bg-muted/30">
        <div className="border-b border-border px-5 py-4 sm:px-7">
          <h2 className="text-lg font-semibold">Does the GPU do the same work?</h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
            Both put each box into every cell it touches and test each pair once. Equal numbers of
            tests and cells show that the GPU runs the same algorithm, not only that it finds the
            same answer.
          </p>
        </div>
        <LabTable
          className="keep-first"
          columns={GRID_WORK_COLUMNS}
          rows={rows}
          rowKey="objects"
          minWidth="70rem"
        />
      </section>

      {gpuUnavailable ? null : (
        <section className="overflow-hidden rounded-md border border-border bg-muted/30">
          <div className="border-b border-border px-5 py-4 sm:px-7">
            <h2 className="text-lg font-semibold">GPU cost breakdown</h2>
            <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">
              Pass-only values require the adapter's timestamp-query feature. Submit→map contains
              queueing, compute, copies, synchronization, and mapping, so it is not additive with
              the pass columns.
            </p>
          </div>
          <LabTable
            className="keep-first"
            columns={GPU_COST_COLUMNS}
            rows={rows}
            rowKey="objects"
            minWidth="76rem"
          />
        </section>
      )}

      {gpuUnavailable ? null : (
        <section className="grid gap-4 md:grid-cols-2">
          <ComputeNote
            title="When the GPU pays off without the grid"
            copy={
              naiveGpuCrossover
                ? `Testing every pair is faster on the GPU from ${naiveGpuCrossover.objects.toLocaleString()} boxes on.`
                : "The CPU has been faster in every scene so far, because sending the boxes to the GPU and reading the answer back takes time too."
            }
          />
          <ComputeNote
            title="When the GPU pays off with the grid"
            copy={
              gridGpuCrossover
                ? `The grid is faster on the GPU from ${gridGpuCrossover.objects.toLocaleString()} boxes on.`
                : "The CPU has been faster in every scene so far. The grid leaves few tests, so there is little to gain from testing many at once."
            }
          />
        </section>
      )}

      <section className="rounded-md border border-border bg-muted/40 p-5 sm:p-7">
        <h2 className="text-lg font-semibold">Measurement contract</h2>
        <div className="mt-4 grid gap-4 text-sm leading-6 text-muted-foreground md:grid-cols-2">
          <p>
            Scene generation stays in Rust with seed 42, fixed 0.6 half-extents, and a {CELL_SIZE}
            -unit grid. World volume grows with object count so average density stays roughly
            stable. Every collision-layer combination is enabled before oracle snapshots, and Rust
            naive remains the final pair-set reference.
          </p>
          <p>
            CPU timings use minimal Rust/WASM methods that run only the selected broad phase and
            return the overlap count; scene generation and JSON snapshots are outside the timer. GPU
            totals begin before per-point buffer preparation and include upload, dispatch,
            synchronization, readback, and decoding.
          </p>
          <p>
            The WebGPU grid uses CPU-prepared integer cell ranges solely to preserve Rust's
            floor-based spatial-hash mapping exactly from the same f32 AABBs. That O(n) preparation
            is included in GPU total time. Cell membership insertion, candidate traversal, global
            pair deduplication, exact AABB tests, and overlap recording execute on the GPU.
          </p>
          <p>
            Grid correctness is deliberately stronger than final-pair parity: the GPU must also
            reproduce Rust's number of occupied cells and unique exact AABB tests. Performance rows
            remain visible on mismatch for diagnosis, but mismatching GPU results are excluded from
            “fastest” and crossover claims.
          </p>
        </div>
      </section>
    </div>
  );
}

const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

function assertRustOracleContract(naive: Snapshot, grid: Snapshot) {
  if (naive.pairs.length !== naive.stats.spatialOverlaps) {
    throw new Error(
      `Rust naive oracle pair list is filtered: expected ${naive.stats.spatialOverlaps}, received ${naive.pairs.length}.`,
    );
  }
  if (grid.pairs.length !== grid.stats.spatialOverlaps) {
    throw new Error(
      `Rust grid oracle pair list is filtered: expected ${grid.stats.spatialOverlaps}, received ${grid.pairs.length}.`,
    );
  }
  if (
    naive.possiblePairs !== grid.possiblePairs ||
    naive.stats.spatialOverlaps !== grid.stats.spatialOverlaps
  ) {
    throw new Error("Rust naive and uniform-grid snapshots disagree before GPU comparison.");
  }
}

function enableEveryLayerPair(world: DemoWorld) {
  const matrix = JSON.parse(world.interaction_matrix_json()) as InteractionMatrix;
  for (let left = 0; left < matrix.layers.length; left += 1) {
    for (let right = left; right < matrix.layers.length; right += 1) {
      world.set_layer_interaction(matrix.layers[left].bits, matrix.layers[right].bits, true);
    }
  }
}

function packAabbs(bodies: BodySnapshot[]) {
  const packed = new Float32Array(bodies.length * 8);
  bodies.forEach((body, index) => {
    const offset = index * 8;
    packed[offset] = body.min[0];
    packed[offset + 1] = body.min[1];
    packed[offset + 2] = body.min[2];
    packed[offset + 3] = 0;
    packed[offset + 4] = body.max[0];
    packed[offset + 5] = body.max[1];
    packed[offset + 6] = body.max[2];
    packed[offset + 7] = 0;
  });
  return packed;
}

function pairBitset(snapshot: Snapshot) {
  const bits = new Uint32Array(Math.ceil(snapshot.possiblePairs / 32));
  const indices = new Map(snapshot.bodies.map((body, index) => [body.id, index]));
  for (const [leftId, rightId] of snapshot.pairs) {
    const leftIndex = indices.get(leftId);
    const rightIndex = indices.get(rightId);
    if (leftIndex == null || rightIndex == null) {
      throw new Error(`Rust returned a pair for an unknown body: ${leftId}, ${rightId}.`);
    }
    const left = Math.min(leftIndex, rightIndex);
    const right = Math.max(leftIndex, rightIndex);
    const index = pairIndex(left, right, snapshot.bodies.length);
    const word = Math.floor(index / 32);
    const bit = index % 32;
    bits[word] |= (1 << bit) >>> 0;
  }
  return bits;
}

function pairIndex(left: number, right: number, count: number) {
  return (left * (2 * count - left - 1)) / 2 + (right - left - 1);
}

function bitsetsEqual(left: Uint32Array, right: Uint32Array) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function median(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)];
}

function medianByTotal<T extends { totalMs: number }>(values: T[]) {
  return [...values].sort((left, right) => left.totalMs - right.totalMs)[
    Math.floor(values.length / 2)
  ];
}

function omitNaiveBitset(measurement: WebGpuNaiveMeasurement): GpuNaiveSummary {
  const { bitset: _bitset, ...summary } = measurement;
  return summary;
}

function omitGridBitset(measurement: WebGpuGridMeasurement): GpuGridSummary {
  const { bitset: _bitset, ...summary } = measurement;
  return summary;
}

function fastestBackend(row: ComputeRow) {
  const candidates = [
    { label: "CPU naive", ms: row.cpuNaiveMs },
    { label: "CPU grid", ms: row.cpuGridMs },
  ];
  if (row.naiveParity === true && row.gpuNaive) {
    candidates.push({ label: "WebGPU naive", ms: row.gpuNaive.totalMs });
  }
  if (row.gridPairParity === true && row.gridWorkParity === true && row.gpuGrid) {
    candidates.push({ label: "WebGPU grid", ms: row.gpuGrid.totalMs });
  }
  return candidates.reduce((best, candidate) => (candidate.ms < best.ms ? candidate : best));
}

function verificationStatus(values: (boolean | null)[], progress: number, unavailable: boolean) {
  if (values.some((value) => value === false)) return "failed";
  if (values.some((value) => value === true)) return "passing";
  if (progress === COUNTS.length && unavailable) return "unavailable";
  return "pending";
}

const TIMING_SERIES: { id: string; label: string; ms(row: ComputeRow): number | undefined }[] = [
  { id: "cpu-naive", label: "CPU/WASM naive", ms: (row) => row.cpuNaiveMs },
  { id: "gpu-naive", label: "WebGPU naive", ms: (row) => row.gpuNaive?.totalMs },
  { id: "cpu-grid", label: "CPU/WASM grid", ms: (row) => row.cpuGridMs },
  { id: "gpu-grid", label: "WebGPU grid", ms: (row) => row.gpuGrid?.totalMs },
];

function TimingChart({ rows }: { rows: ComputeRow[] }) {
  return (
    <ChartLines
      ariaLabel="CPU and WebGPU naive and uniform-grid timing by object count. The table below has every value."
      formatValue={formatMs}
      height={300}
      series={TIMING_SERIES.map(({ id, label, ms }) => ({
        id,
        label,
        points: rows.flatMap((row) => {
          const y = ms(row);
          return y === undefined ? [] : [{ x: row.objects, y }];
        }),
      }))}
      xLabel="Objects"
      xScale="even"
      yLabel="Milliseconds"
      yScale="log"
    />
  );
}

function ParityLabel({ value }: { value: boolean | null }) {
  if (value == null) return <span className="text-muted-foreground">none</span>;
  return value ? (
    <span className="font-semibold tone-success">exact</span>
  ) : (
    <span className="font-semibold tone-destructive">mismatch</span>
  );
}

function Outcome({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="border-t border-border pt-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold text-foreground">{value}</div>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}

function ComputeNote({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/30 p-5">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
    </div>
  );
}

function formatSetup(
  naive: { setupMs: number } | null,
  grid: { setupMs: number } | null,
  unavailable: string | null,
) {
  if (unavailable) return "unavailable";
  if (!naive) return "initializing";
  if (!grid) return `${formatMs(naive.setupMs)} + grid pending`;
  return formatMs(naive.setupMs + grid.setupMs);
}

/** Answers the question of the page for the largest scene. A wrong GPU answer is left out. */
function resultWords(row: ComputeRow) {
  const boxes = `On this device, with ${row.objects.toLocaleString()} boxes,`;
  const faster = (ms: number) => `${times(row.cpuNaiveMs / ms)} times as fast`;
  const grid = `the better algorithm is ${faster(row.cpuGridMs)} as testing every pair`;
  const gpu = row.naiveParity ? row.gpuNaive : null;
  const both = row.gridPairParity && row.gridWorkParity ? row.gpuGrid : null;
  if (!gpu || !both) return `${boxes} ${grid}.`;
  return `${boxes} ${grid} on the CPU. The GPU alone is ${faster(gpu.totalMs)}, and both together are ${faster(both.totalMs)}.`;
}

function formatPercent(value: number) {
  return `${(Math.max(0, Math.min(1, value)) * 100).toFixed(1)}%`;
}

function formatMs(value: number) {
  if (value < 0.1) return `${value.toFixed(3)} ms`;
  if (value < 10) return `${value.toFixed(2)} ms`;
  return `${value.toFixed(1)} ms`;
}

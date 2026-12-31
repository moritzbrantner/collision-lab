"use client";

import { ChartLines } from "@moritzbrantner/charts/plain";
import { Table, type TableColumnDef } from "@moritzbrantner/tables/table";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import Link from "next/link";
import { Suspense, useState, type ReactNode } from "react";

import {
  algorithms,
  browserName,
  runHere,
  testsOf,
  workloads,
  type Live,
  type Row,
  type Workload,
} from "../lib/benchmarks";
import { useQuery } from "../lib/query";
import { BroadPhaseCharts, type BroadPhase } from "./broad-phase-charts";
import { SwipeHint } from "./lab-table";

const source = "https://github.com/moritzbrantner/collision-lab/blob/main";
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

const perAlgorithm = <T,>(read: (algorithm: (typeof algorithms)[number]) => T) =>
  Object.fromEntries(algorithms.map((entry) => [entry.id, read(entry)])) as Record<BroadPhase, T>;

export function Benchmarks() {
  // The exported page is the fallback. Nothing keeps a choice there, so it gets no way to take one.
  return (
    <Suspense fallback={<BenchmarkView show={undefined} />}>
      <LinkedBenchmarks />
    </Suspense>
  );
}

function LinkedBenchmarks() {
  const [query, setQuery] = useQuery();
  return (
    <BenchmarkView id={query.get("workload")} show={(workload) => setQuery({ workload }, "push")} />
  );
}

function BenchmarkView(props: {
  id?: string | null;
  /** Undefined while nothing could keep a choice: the buttons are then disabled. */
  show: ((id: string | undefined) => void) | undefined;
}) {
  const { id, show } = props;
  const workload = workloads.find((entry) => entry.id === id) ?? workloads[0]!;
  const charted = workload.columns.filter((column) => column.charted);
  return (
    <div className="grid grid-cols-1 gap-6">
      <div role="group" aria-label="Workload" className="flex flex-wrap gap-2">
        {workloads.map((entry) => (
          <Button
            key={entry.id}
            variant={entry === workload ? "default" : "outline"}
            aria-pressed={entry === workload}
            disabled={!show}
            onClick={show && (() => show(entry === workloads[0] ? undefined : entry.id))}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <p className="max-w-3xl px-1 leading-7 text-muted-foreground">{workload.description}</p>
      <p className="max-w-3xl px-1 text-lg leading-7">{workload.result(workload.rows.at(-1)!)}</p>
      <BenchmarkRun key={workload.id} workload={workload} ready={!!show}>
        <section className="rounded-md border border-border bg-card p-5" aria-label="Chart">
          {charted.length > 0 ? (
            <ChartLines
              ariaLabel={`${workload.unit} by ${workload.size.toLowerCase()}. The table below has every value.`}
              series={charted.map(({ counter, label }) => ({
                id: counter,
                label,
                points: workload.rows.map((row) => ({ x: row.size, y: row.counts[counter]! })),
              }))}
              xLabel={workload.size}
              xScale="even"
              yLabel={workload.unit}
              yScale="log"
            />
          ) : (
            <BroadPhaseCharts
              labels={perAlgorithm(({ label }) => label)}
              rows={workload.rows.map(({ size, counts }) => ({
                objects: size,
                tests: perAlgorithm(({ id }) => counts[testsOf(id)]!),
              }))}
            />
          )}
        </section>
      </BenchmarkRun>
      <p className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm">
        <a
          className="text-primary inline-flex min-h-10 items-center underline underline-offset-4"
          href={`${source}/${workload.run ? "src/workloads.rs" : "zombie-arena-3d-wasm/src/work_complexity.rs"}`}
        >
          Source of this workload
        </a>
        <a
          className="text-primary inline-flex min-h-10 items-center underline underline-offset-4"
          href={`${source}/.performance/contract.json`}
        >
          Limits checked in CI
        </a>
        {workload.run ? null : (
          <Link
            className="text-primary inline-flex min-h-10 items-center underline underline-offset-4"
            href="/scenarios/zombie-arena-3d/"
          >
            Watch it in the 3D arena
          </Link>
        )}
      </p>
    </div>
  );
}

type TableRow = Row & { live?: Live };

/**
 * The button, the chart and the table, which shows the times of a run.
 * `ready` is false in the exported page, where a run could not show its times.
 */
function BenchmarkRun(props: { workload: Workload; ready: boolean; children: ReactNode }) {
  const { workload, ready, children } = props;
  const [live, setLive] = useState<Live[]>([]);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState(false);
  const run = async () => {
    setLive([]);
    setProblem(false);
    setRunning(true);
    try {
      await runHere(workload, (row) => setLive((rows) => [...rows, row]));
    } catch {
      setProblem(true);
    }
    setRunning(false);
  };
  const done = live.length === workload.rows.length;
  const columns: TableColumnDef<TableRow>[] = [
    {
      id: "size",
      header: workload.size,
      accessor: (row) => number.format(row.size),
    },
    ...workload.columns.map(({ counter, label }): TableColumnDef<TableRow> => ({
      id: counter,
      header: label,
      accessor: (row) => row.counts[counter]!,
      align: "end",
      cell: ({ row }) => {
        const milliseconds = row.live?.milliseconds[counter];
        return (
          <>
            <div>{number.format(row.counts[counter]!)}</div>
            {milliseconds === undefined ? null : (
              <div className="text-xs text-muted-foreground">{number.format(milliseconds)} ms</div>
            )}
          </>
        );
      },
    })),
  ];
  return (
    <div className="grid grid-cols-1 gap-4">
      {workload.run ? (
        <div className="flex flex-wrap items-center gap-4">
          <Button disabled={!ready || running} onClick={run}>
            Run in this browser
          </Button>
          <p role="status" className="text-sm">
            {problem
              ? "The Rust code could not run here."
              : running
                ? "Running"
                : !done
                  ? null
                  : live.every((row) => row.matches)
                    ? "Every count matches."
                    : "Some counts differ from the committed ones."}
          </p>
        </div>
      ) : null}
      {children}
      <SwipeHint />
      <Table
        className="keep-first"
        ariaLabel="All counts"
        density="compact"
        columns={columns}
        rows={workload.rows.map((row, index): TableRow => ({ ...row, live: live[index] }))}
        rowKey="size"
        minWidth={workload.columns.length > 4 ? "64rem" : "44rem"}
      />
      {done ? (
        <p className="px-1 text-sm text-muted-foreground">
          Times measured once in {browserName(navigator.userAgent)}.
        </p>
      ) : null}
    </div>
  );
}

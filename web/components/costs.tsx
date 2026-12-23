"use client";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import Link from "next/link";
import { Suspense, useState, type ReactNode } from "react";

import { browserName, runHere, workloads, type Live, type Row, type Workload } from "../lib/costs";
import { useQuery } from "../lib/query";
import { LabTable, monoColumn, type LabColumn } from "./lab-table";
import { ScalingChart } from "./scaling-chart";

const source = "https://github.com/moritzbrantner/collision-lab/blob/main";
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function Costs() {
  return (
    <Suspense fallback={<CostView show={() => {}} />}>
      <LinkedCosts />
    </Suspense>
  );
}

function LinkedCosts() {
  const [query, setQuery] = useQuery();
  return (
    <CostView id={query.get("workload")} show={(workload) => setQuery({ workload }, "push")} />
  );
}

function CostView({ id, show }: { id?: string | null; show(id: string | undefined): void }) {
  const workload = workloads.find((entry) => entry.id === id) ?? workloads[0]!;
  const series = workload.columns.flatMap(({ counter, label, stroke }) =>
    stroke ? [{ id: counter, label, stroke }] : [],
  );
  return (
    <div className="grid grid-cols-1 gap-6">
      <div role="group" aria-label="Workload" className="flex flex-wrap gap-2">
        {workloads.map((entry) => (
          <Button
            key={entry.id}
            variant={entry === workload ? "default" : "outline"}
            aria-pressed={entry === workload}
            onClick={() => show(entry === workloads[0] ? undefined : entry.id)}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <p className="max-w-3xl px-1 leading-7 text-muted-foreground">{workload.description}</p>
      <CostRun key={workload.id} workload={workload}>
        <section className="rounded-md border border-border bg-card p-5" aria-label="Chart">
          <ScalingChart
            rows={workload.rows.map(({ size, counts }) => ({ size, values: counts }))}
            series={series}
            unit={workload.unit}
            size={workload.size}
          />
        </section>
      </CostRun>
      <p className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm">
        <a
          className="text-primary underline underline-offset-4"
          href={`${source}/${workload.run ? "src/workloads.rs" : "zombie-arena-3d-wasm/src/work_complexity.rs"}`}
        >
          Source of this workload
        </a>
        <a
          className="text-primary underline underline-offset-4"
          href={`${source}/.performance/contract.json`}
        >
          Limits checked in CI
        </a>
        {workload.run ? null : (
          <Link
            className="text-primary underline underline-offset-4"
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

/** The button, the chart and the table, which shows the times of a run. */
function CostRun({ workload, children }: { workload: Workload; children: ReactNode }) {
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
  const columns: LabColumn<TableRow>[] = [
    monoColumn("size", workload.size, (row) => number.format(row.size), "primary"),
    ...workload.columns.map(({ counter, label }): LabColumn<TableRow> => ({
      id: counter,
      header: label,
      accessor: (row) => row.counts[counter]!,
      cellClassName: "px-5 py-4 font-mono tabular-nums",
      cell: (_, row) => {
        const milliseconds = row.live?.milliseconds[counter];
        return (
          <>
            <div className="text-foreground">{number.format(row.counts[counter]!)}</div>
            {milliseconds === undefined ? null : (
              <div className="mt-1 text-xs text-muted-foreground">
                {number.format(milliseconds)} ms
              </div>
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
          <Button disabled={running} onClick={run}>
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
      <div className="overflow-hidden rounded-md border border-border bg-card">
        <LabTable
          columns={columns}
          rows={workload.rows.map((row, index): TableRow => ({ ...row, live: live[index] }))}
          rowKey="size"
          minWidth={workload.columns.length > 4 ? "64rem" : "44rem"}
        />
      </div>
      {done ? (
        <p className="px-1 text-sm text-muted-foreground">
          Times measured once in {browserName(navigator.userAgent)}.
        </p>
      ) : null}
    </div>
  );
}

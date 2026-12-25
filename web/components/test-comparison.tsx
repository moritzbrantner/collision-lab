import { cn } from "@moritzbrantner/ui/lib/cn";

import { count, fewestTestsWords } from "../lib/words";

export type AlgorithmTests<Id extends string> = { id: Id; label: string; tests: number };

/** The box tests of every algorithm on the same frame. Choosing a row shows that algorithm. */
export function TestComparison<Id extends string>({
  rows,
  naive,
  current,
  choose,
}: {
  rows: readonly AlgorithmTests<Id>[];
  /** The tests of the method that tests every pair. */
  naive: number;
  current: Id;
  choose(id: Id): void;
}) {
  return (
    <section aria-labelledby="same-frame" className="border-t border-border p-5">
      <h3 id="same-frame" className="font-semibold">
        The same frame with each algorithm
      </h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        {fewestTestsWords(rows, naive)} Every algorithm finds the same overlaps. Choose one to see
        its steps.
      </p>
      <ul className="mt-3 grid gap-1">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              aria-pressed={row.id === current}
              onClick={() => choose(row.id)}
              className={cn(
                "grid min-h-10 w-full grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4rem] items-center gap-3 rounded-md px-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                row.id === current && "bg-muted font-medium",
              )}
            >
              <span>{row.label}</span>
              <span aria-hidden="true" className="h-2 rounded-full bg-muted-foreground/15">
                <span
                  className="block h-full min-w-1 rounded-full bg-primary"
                  style={{ width: `${(100 * row.tests) / Math.max(1, naive)}%` }}
                />
              </span>
              <span className="text-right font-mono text-xs tabular-nums">{count(row.tests)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

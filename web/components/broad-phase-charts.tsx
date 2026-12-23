import { ChartLines } from "@moritzbrantner/charts/plain";

export type BroadPhase =
  | "naive"
  | "uniform-grid"
  | "octree"
  | "sweep-and-prune"
  | "static-bvh"
  | "dynamic-aabb-tree";

/** Six methods do not fit into one readable chart. Naive is in both, so both have the same scale. */
const groups: { title: string; methods: BroadPhase[] }[] = [
  { title: "Without a tree", methods: ["naive", "uniform-grid", "sweep-and-prune"] },
  { title: "With a tree", methods: ["naive", "octree", "static-bvh", "dynamic-aabb-tree"] },
];

/** Box tests of every broad phase over growing scenes. */
export function BroadPhaseCharts({
  labels,
  rows,
}: {
  labels: Record<BroadPhase, string>;
  rows: readonly { objects: number; tests: Record<BroadPhase, number> }[];
}) {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className="grid content-between gap-3">
          <h3 className="font-semibold">{group.title}</h3>
          <ChartLines
            ariaLabel={`Box tests by objects, ${group.title.toLowerCase()}. The table below has every value.`}
            height={260}
            series={group.methods.map((id) => ({
              id,
              label: labels[id],
              points: rows.map(({ objects, tests }) => ({ x: objects, y: tests[id] })),
            }))}
            xLabel="Objects"
            xScale="even"
            yLabel="Box tests"
            yScale="log"
          />
        </section>
      ))}
    </div>
  );
}

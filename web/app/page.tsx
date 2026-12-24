import type { Metadata } from "next";
import Link from "next/link";

import { AlgorithmVisual } from "../components/algorithm-visual";
import { Chapter } from "../components/lab-page";
import { Playground } from "../components/playground";
import { algorithms } from "../lib/algorithms";

export const metadata: Metadata = {
  // The layout's title template does not reach the page beside it.
  title: { absolute: "Playground · Collision Lab" },
};

export default function HomePage() {
  return (
    <Playground>
      <Chapter
        id="algorithms"
        title="The algorithms"
        description="The naive one tests every pair and is the reference. Each of the others has to return exactly the same pairs."
      >
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {algorithms.map((algorithm) => (
            <li key={algorithm.slug}>
              <Link
                href={`/algorithms/${algorithm.slug}/`}
                className="grid h-full content-start gap-3 rounded-md border border-border bg-card p-4 outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <AlgorithmVisual slug={algorithm.slug} />
                <h3 className="font-semibold">{algorithm.name}</h3>
                <p className="text-sm leading-6 text-muted-foreground">{algorithm.summary}</p>
                <p className="font-mono text-xs text-muted-foreground">{algorithm.complexity}</p>
              </Link>
            </li>
          ))}
        </ul>
      </Chapter>
    </Playground>
  );
}

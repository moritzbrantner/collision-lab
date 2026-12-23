import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AlgorithmVisual } from "../../../components/algorithm-visual";
import { LabPage } from "../../../components/lab-page";
import { algorithms, getAlgorithm } from "../../../lib/algorithms";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return algorithms.map((algorithm) => ({ slug: algorithm.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const algorithm = getAlgorithm((await params).slug);
  return { title: algorithm?.name, description: algorithm?.summary };
}

export default async function AlgorithmPage({ params }: Props) {
  const algorithm = getAlgorithm((await params).slug);
  if (!algorithm) notFound();

  return (
    <LabPage title={algorithm.name} description={algorithm.summary}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <AlgorithmVisual slug={algorithm.slug} />
        <div className="grid content-start gap-5 text-sm leading-6">
          <dl className="grid gap-1.5">
            <dt className="text-muted-foreground">Tests</dt>
            <dd className="font-mono text-xs">{algorithm.complexity}</dd>
            <dt className="mt-2 text-muted-foreground">Memory</dt>
            <dd className="font-mono text-xs">{algorithm.memory}</dd>
          </dl>
          <Points title="Good fit" items={algorithm.bestFor} />
          <Points title="Tradeoffs" items={algorithm.tradeoffs} />
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <a
              className="text-primary underline underline-offset-4"
              href={`https://github.com/moritzbrantner/rust-kernels/blob/main/${algorithm.sourcePath}`}
            >
              Rust source
            </a>
            <Link className="text-primary underline underline-offset-4" href="/#algorithms">
              All algorithms
            </Link>
          </p>
        </div>
      </div>

      <div className="grid gap-x-10 gap-y-8 px-1 lg:grid-cols-2">
        <section className="grid content-start gap-3">
          <h2 className="text-xl font-semibold">How it works</h2>
          {algorithm.explanation.map((paragraph) => (
            <p key={paragraph} className="leading-7 text-muted-foreground">
              {paragraph}
            </p>
          ))}
        </section>
        <section className="grid min-w-0 content-start gap-3">
          <h2 className="text-xl font-semibold">Steps</h2>
          <ol className="grid list-decimal gap-2 pl-5 leading-7 text-muted-foreground">
            {algorithm.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-card p-4 font-mono text-xs leading-6">
            <code>{algorithm.pseudocode}</code>
          </pre>
        </section>
      </div>
    </LabPage>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <section>
      <h2 className="font-medium">{title}</h2>
      <ul className="mt-1 list-disc pl-5 text-muted-foreground">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

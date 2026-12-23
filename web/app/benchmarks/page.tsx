import type { Metadata } from "next";

import { Benchmarks } from "../../components/benchmarks";
import { LabPage } from "../../components/lab-page";

export const metadata: Metadata = {
  title: "Benchmarks",
  description: "The committed work counts of every algorithm, repeated in your browser.",
};

export default function BenchmarksPage() {
  return (
    <LabPage
      title="What an answer costs"
      description="Exact counts, not timings. A change to the Rust code must reproduce them or explain the difference."
    >
      <Benchmarks />
    </LabPage>
  );
}

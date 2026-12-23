import type { Metadata } from "next";

import { Costs } from "../../components/costs";
import { LabPage } from "../../components/lab-page";

export const metadata: Metadata = {
  title: "Costs",
  description: "The committed work counts of every algorithm, repeated in your browser.",
};

export default function CostsPage() {
  return (
    <LabPage
      title="What an answer costs"
      description="Exact counts, not timings. A change to the Rust code must reproduce them or explain the difference."
    >
      <Costs />
    </LabPage>
  );
}

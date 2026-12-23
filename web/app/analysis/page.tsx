import type { Metadata } from "next";

import { AnalysisMode } from "../../components/analysis-mode";
import { LabPage } from "../../components/lab-page";
import { PresetAnalysis } from "../../components/preset-analysis";

export const metadata: Metadata = { title: "Work counts" };

export default function AnalysisPage() {
  return (
    <LabPage
      title="How many tests each algorithm needs"
      description="The Rust kernels count their exact box tests, so the numbers are the same on every device."
    >
      <AnalysisMode />
      <PresetAnalysis />
    </LabPage>
  );
}

import type { Metadata } from "next";

import { ComputeMode } from "../../components/compute-mode";
import { LabPage } from "../../components/lab-page";

export const metadata: Metadata = { title: "CPU and GPU" };

export default function ComputePage() {
  return (
    <LabPage
      title="Better algorithm or faster machine"
      description="Two algorithms run in WebAssembly and in WebGPU. The times are measured on your device."
    >
      <ComputeMode />
    </LabPage>
  );
}

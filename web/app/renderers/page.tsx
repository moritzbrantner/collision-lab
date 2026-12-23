import type { Metadata } from "next";

import { LabPage, Notes } from "../../components/lab-page";
import { RendererComparison } from "../../components/renderer-comparison";

export const metadata: Metadata = { title: "Renderers" };

export default function RenderersPage() {
  return (
    <LabPage
      title="One scene in three renderers"
      description="Three.js on WebGL2, Three.js on WebGPU and wgpu compiled to WebAssembly draw the same Rust scene."
    >
      <RendererComparison />
      <Notes
        items={[
          [
            "What stays the same",
            "Seed, scene, simulation, object count, time step, camera, viewport, cube and flat material.",
          ],
          [
            "What is measured",
            "CPU submission, simulation with transfer, frame interval, renderer start, resource bytes and, where the device allows it, GPU time. Each has its own number.",
          ],
          [
            "What the numbers mean",
            "Continuous integration draws in software, which only shows regressions. A run in your browser shows your device.",
          ],
        ]}
      />
    </LabPage>
  );
}

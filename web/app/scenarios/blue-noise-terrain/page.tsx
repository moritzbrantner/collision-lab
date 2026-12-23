import type { Metadata } from "next";

import { BlueNoiseTerrainScenario } from "../../../components/blue-noise-terrain-scenario";
import { LabPage } from "../../../components/lab-page";

export const metadata: Metadata = {
  title: "Blue-noise terrain",
  description: "Walk and jump on a triangle mesh generated from blue-noise points.",
};

export default function BlueNoiseTerrainPage() {
  return (
    <LabPage
      title="Blue-noise terrain"
      description="Rapier handles slopes and ground contact. The cyan triangle is the one it reports under your feet."
    >
      <BlueNoiseTerrainScenario />
    </LabPage>
  );
}

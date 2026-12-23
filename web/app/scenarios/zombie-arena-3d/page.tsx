import type { Metadata } from "next";

import { LabPage } from "../../../components/lab-page";
import { ZombieArena3dRuntime } from "../../../components/zombie-arena-3d-runtime";

export const metadata: Metadata = {
  title: "Zombie Arena 3D",
  description: "A third-person arena with jumping, pathfinding and swept bullets.",
};

export default function ZombieArena3dPage() {
  return (
    <LabPage
      title="Zombie Arena 3D"
      description="Zombies find their way around everything you build."
    >
      <ZombieArena3dRuntime />
    </LabPage>
  );
}

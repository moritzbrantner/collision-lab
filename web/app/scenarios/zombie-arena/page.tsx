import type { Metadata } from "next";

import { LabPage, Notes } from "../../../components/lab-page";
import { ZombieArenaScenario } from "../../../components/zombie-arena-scenario";

export const metadata: Metadata = {
  title: "Zombie Arena",
  description: "A small top-down game with swappable broad phases and swept bullets.",
};

export default function ZombieArenaPage() {
  return (
    <LabPage
      title="Zombie Arena"
      description="Shoot, build walls and switch the algorithm while you play."
    >
      <ZombieArenaScenario />
      <Notes
        items={[
          [
            "The world changes",
            "Outer walls stay. Barricades appear when you build them and disappear when zombies break them.",
          ],
          [
            "Movement",
            "Player and zombies move one axis at a time against exact wall boxes, so they slide along walls.",
          ],
          [
            "The algorithm changes only the work",
            "All six broad phases report the same overlaps. Switching them does not change the game.",
          ],
          [
            "Bullets do not skip walls",
            "Each shot is a line segment tested against enlarged target boxes. The earliest hit counts, however fast the bullet is.",
          ],
        ]}
      />
    </LabPage>
  );
}

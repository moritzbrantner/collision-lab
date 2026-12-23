import { InteractiveCollisionDemo } from "./interactive-collision-demo";
import { Chapter, LabPage } from "./lab-page";
import { StaticBvhExperiment } from "./static-bvh-experiment";
import type { ReactNode } from "react";

export function Playground({ children }: { children?: ReactNode }) {
  return (
    <LabPage
      title="Find every collision with less work"
      description="Six algorithms look for the same overlapping boxes. Pause the scene to follow one of them step by step."
    >
      <InteractiveCollisionDemo />
      <Chapter
        id="static-bvh"
        title="Skipping whole groups"
        description="A static BVH compares two boxes around groups of objects. If they do not touch, no pair between the groups needs a test."
      >
        <StaticBvhExperiment />
      </Chapter>
      {children}
    </LabPage>
  );
}

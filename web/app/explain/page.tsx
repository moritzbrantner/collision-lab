import type { Metadata } from "next";
import Link from "next/link";

import { AnalyticalPrimitivesExplanation } from "../../components/analytical-primitives-explanation";
import { AuthoredMeshBvhLessonPanel } from "../../components/authored-mesh-bvh-lesson";
import { CommonPrimitivesExplanation } from "../../components/common-primitives-explanation";
import { DynamicAabbExplanation } from "../../components/dynamic-aabb-explanation";
import { ExplanationMode } from "../../components/explanation-mode";
import { Chapter, LabPage } from "../../components/lab-page";
import { Obb3SatExplanation } from "../../components/obb3-sat-explanation";
import { OctreeExplanation } from "../../components/octree-explanation";
import { SatExplanation } from "../../components/sat-explanation";
import { StaticBvhExplanation } from "../../components/static-bvh-explanation";
import { PhysicsEngineIntegrationEvidence } from "./physics-engine-integration/physics-engine-integration-evidence";

export const metadata: Metadata = {
  title: "Lessons",
  description: "Broad phase and narrow phase one decision at a time.",
};

const chapters = [
  ["static-bvh", "Static BVH"],
  ["triangle-mesh", "Triangle mesh"],
  ["dynamic-tree", "Moving objects"],
  ["octree", "Octree"],
  ["primitives", "Spheres and boxes"],
  ["sat-2d", "Rotated boxes in 2D"],
  ["sat-3d", "Rotated boxes in 3D"],
  ["capsules", "Capsules"],
  ["physics-engine", "Physics engine"],
] as const;

export default function ExplainPage() {
  return (
    <LabPage
      title="One collision decision at a time"
      description="First rule out pairs that cannot touch. Then test the exact shapes of the pairs that are left."
    >
      <ExplanationMode />

      <nav aria-label="Lessons" className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-sm">
        {chapters.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="text-primary underline underline-offset-4">
            {label}
          </a>
        ))}
        <Link href="/convex/" className="text-primary underline underline-offset-4">
          Convex shapes
        </Link>
      </nav>

      <Chapter
        id="static-bvh"
        title="Static BVH: reject groups of objects"
        description="One test between two parent boxes can rule out several pairs at once. Orange frames mark a subtree that is skipped."
      >
        <StaticBvhExplanation />
      </Chapter>
      <Chapter
        id="triangle-mesh"
        title="The same idea on a triangle mesh"
        description="This hierarchy rejects groups of triangles in a cave mesh. Move the query and compare it with a test against every triangle."
      >
        <AuthoredMeshBvhLessonPanel />
      </Chapter>
      <Chapter
        id="dynamic-tree"
        title="Dynamic AABB tree: leave room for motion"
        description="Each object sits in a box that is larger than needed. The tree only changes when the object leaves that box. Green marks an object still inside, orange one that is inserted again."
      >
        <DynamicAabbExplanation />
      </Chapter>
      <Chapter
        id="octree"
        title="Octree: eight children per box"
        description="Two flat slices show the lower and the upper half of the box. Step through the choices on X, Y and Z that select each child."
      >
        <OctreeExplanation />
      </Chapter>
      <Chapter
        id="primitives"
        title="Do these shapes really touch?"
        description="The broad phase leaves pairs that might touch. For spheres and boxes a short formula gives the exact answer."
      >
        <AnalyticalPrimitivesExplanation />
      </Chapter>
      <Chapter
        id="sat-2d"
        title="Rotated boxes in 2D: look for one gap"
        description="Each box brings its own two axes. If the shadows of both boxes on one axis do not overlap, the boxes are apart."
      >
        <SatExplanation />
      </Chapter>
      <Chapter
        id="sat-3d"
        title="Rotated boxes in 3D: fifteen axes"
        description="Six axes come from the faces. The other nine come from pairs of edges and find gaps that no face can show."
      >
        <Obb3SatExplanation />
      </Chapter>
      <Chapter
        id="capsules"
        title="Capsules and closest points"
        description="Two shapes with a radius touch when their closest points are nearer than the sum of the radii."
      >
        <CommonPrimitivesExplanation />
      </Chapter>
      <Chapter
        id="physics-engine"
        title="In a physics engine"
        description="The physics engine picks one of these tests for each pair of shapes. A fast capsule also has to hit a thin wedge it would jump over between two frames."
      >
        <PhysicsEngineIntegrationEvidence />
      </Chapter>
    </LabPage>
  );
}

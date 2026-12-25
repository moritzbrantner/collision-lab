import type { Metadata } from "next";

import { ConvexCollisionWorkbench } from "../../components/convex-collision-workbench";
import { Chapter, LabPage, Notes } from "../../components/lab-page";
import { LabTable } from "../../components/lab-table";
import { LessonSteps } from "../../components/lesson";

export const metadata: Metadata = {
  title: "Convex shapes",
  description: "GJK step by step, computed in Rust, on two convex shapes.",
};

const representations = [
  {
    shape: "Single convex hull",
    cost: "lowest",
    fidelity: "loses hollows",
    use: "simple rigid bodies, coarse stand-in",
  },
  {
    shape: "Convex hull with few vertices",
    cost: "very low",
    fidelity: "adjustable",
    use: "fast tests, distant objects",
  },
  {
    shape: "Several convex pieces",
    cost: "one query per piece",
    fidelity: "keeps hollows",
    use: "detailed bodies with hollows",
  },
  {
    shape: "Original triangle mesh",
    cost: "high",
    fidelity: "exact surface",
    use: "static worlds",
  },
];

export default function ConvexPage() {
  return (
    <LabPage
      title="Do two convex shapes overlap?"
      description="GJK searches the difference of both shapes for the origin. Every step below comes from the Rust kernel."
    >
      <ConvexCollisionWorkbench />
      <Notes
        items={[
          [
            "Convex shapes",
            "In a convex shape the line between any two points stays inside. That makes the furthest point in a direction cheap to find. Shapes with hollows become several convex pieces.",
          ],
          [
            "Furthest point",
            "support(A − B, d) = support(A, d) − support(B, −d). Boxes, spheres, hulls and capsules only need to answer this one question.",
          ],
          [
            "The search",
            "If the difference A − B contains the origin, the shapes overlap. GJK builds a triangle from furthest points and moves it toward the origin.",
          ],
          [
            "How deep the overlap is",
            "GJK only answers yes or no. EPA would start from its last triangle and find the depth and the direction. This lab does not have EPA yet.",
          ],
        ]}
      />
      <Chapter
        id="representations"
        title="Which shape to test"
        description="The shape you test decides the cost and how close the answer is to what is drawn."
      >
        <div className="overflow-hidden rounded-md border border-border bg-card">
          <LabTable
            columns={[
              { id: "shape", header: "Shape", accessor: "shape" },
              { id: "cost", header: "Cost", accessor: "cost" },
              { id: "fidelity", header: "Accuracy", accessor: "fidelity" },
              { id: "use", header: "Good for", accessor: "use" },
            ]}
            rows={representations}
            rowKey="shape"
            minWidth="40rem"
          />
        </div>
      </Chapter>
      <p className="px-1 text-sm text-muted-foreground">
        Source:{" "}
        <a
          href="https://doi.org/10.1109/56.2083"
          className="text-primary underline underline-offset-4"
        >
          Gilbert, Johnson and Keerthi, 1988
        </a>
      </p>
      <LessonSteps id="convex" />
    </LabPage>
  );
}

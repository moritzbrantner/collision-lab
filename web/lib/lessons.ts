/** The lessons in the order in which they build on each other. */
export const lessons = [
  { id: "broad-phase", title: "Three ways to skip pairs" },
  { id: "static-bvh", title: "Groups of boxes" },
  { id: "triangle-mesh", title: "Triangle mesh" },
  { id: "dynamic-tree", title: "Moving objects" },
  { id: "octree", title: "Octree" },
  { id: "primitives", title: "Spheres and boxes" },
  { id: "sat-2d", title: "Rotated boxes in 2D" },
  { id: "sat-3d", title: "Rotated boxes in 3D" },
  { id: "capsules", title: "Capsules" },
  { id: "physics-engine", title: "In a physics engine" },
  { id: "convex", title: "Convex shapes", page: "/convex/" },
] as const satisfies readonly { id: string; title: string; page?: string }[];

export type LessonId = (typeof lessons)[number]["id"];

export function lessonHref(lesson: (typeof lessons)[number]): string {
  return "page" in lesson ? lesson.page : `/explain/#${lesson.id}`;
}

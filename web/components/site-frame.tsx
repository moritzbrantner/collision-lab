"use client";

import { PageShell, ShowcaseShell, labCatalog } from "@moritzbrantner/ui/shell";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const pages = [
  { label: "Playground", path: "/", also: ["/demo/", "/algorithms/"] },
  { label: "Lessons", path: "/explain/" },
  { label: "Convex shapes", path: "/convex/" },
  { label: "Scenarios", path: "/scenarios/" },
  { label: "Work counts", path: "/analysis/" },
  { label: "Benchmarks", path: "/benchmarks/" },
  { label: "CPU and GPU", path: "/compute/" },
  { label: "Renderers", path: "/renderers/" },
];

export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const active = (path: string) => (path === "/" ? pathname === path : pathname.startsWith(path));
  return (
    <ShowcaseShell
      projects={labCatalog}
      currentId="collision-lab"
      homeHref="/"
      linkComponent={Link}
      familyLabel="Labs"
      nav={pages.map(({ label, path, also = [] }) => ({
        label,
        href: path,
        active: [path, ...also].some(active),
      }))}
      builtWith={[
        {
          label: "rust-kernels",
          href: "https://github.com/moritzbrantner/rust-kernels",
          description: "Owns the spatial indexes and the geometry tests.",
        },
        {
          label: "physics-engine",
          href: "https://github.com/moritzbrantner/physics-engine",
          description: "Runs the shape pairs and the fast capsule in the lessons.",
        },
        {
          label: "3D Lab crates",
          href: "https://github.com/moritzbrantner/3d-lab/tree/main/crates",
          description: "Move the character rig on the 3D arena page.",
        },
        {
          label: "charts",
          href: "https://github.com/moritzbrantner/charts",
          description: "The charts of the benchmarks and work counts.",
        },
        {
          label: "tables",
          href: "https://github.com/moritzbrantner/tables",
          description: "Shows the measurements.",
        },
        {
          label: "ui",
          href: "https://github.com/moritzbrantner/ui",
          description: "Components, theme and this page frame.",
        },
      ]}
    >
      <PageShell background="none" maxWidth="wide" padding="compact">
        {children}
      </PageShell>
    </ShowcaseShell>
  );
}

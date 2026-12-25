"use client";

import { CheckControl, Metric } from "./readouts";

import { Slider } from "@moritzbrantner/ui/components/stable/slider";

import { Button } from "@moritzbrantner/ui/components/stable/button";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import initWasm, { DemoWorld } from "../lib/wasm-pkg/collision_wasm";
import { count } from "../lib/words";
import { ORBIT_HINT, Viewport, createRenderer, letTouchScroll } from "./viewport";

export type Pair = [number, number];
export type Bounds = { min: [number, number, number]; max: [number, number, number] };
type Body = Bounds & { id: number };
type Snapshot = { bodies: Body[]; pairs: Pair[] };
export type BvhNode = {
  index: number;
  bounds: Bounds;
  depth: number;
  body: number | null;
  left: number | null;
  right: number | null;
  leafCount: number;
  isRoot: boolean;
};
export type BvhStep = {
  left: number;
  right: number;
  kind: "descend" | "pruned" | "leaf-test";
  potentialPairs: number;
  pair: Pair | null;
  overlap: boolean;
};
export type BvhTrace = {
  kind: "static-bvh";
  aabbTests: number;
  nodePairVisits: number;
  prunedPotentialPairs: number;
  representedPairs: number;
  nodes: BvhNode[];
  steps: BvhStep[];
};
type RenderResources = {
  scene: THREE.Scene;
  helperGroup: THREE.Group;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  stepHelpers: THREE.Box3Helper[];
  resizeObserver: ResizeObserver;
  animationFrame: number;
};

const OBJECTS = 48;
const WORLD_EXTENT = 24;
const HALF_EXTENT = 1.1;
const SEED = 1207;

export function StaticBvhExperiment() {
  const mountRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<DemoWorld | null>(null);
  const renderRef = useRef<RenderResources | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [trace, setTrace] = useState<BvhTrace | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [showHierarchy, setShowHierarchy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void initWasm()
      .then(() => {
        if (!active) return;
        const world = new DemoWorld(
          "uniform",
          OBJECTS,
          4,
          1,
          SEED,
          WORLD_EXTENT,
          HALF_EXTENT,
          0,
          0,
          0,
        );
        world.set_layer_interaction(1, 1, true);
        worldRef.current = world;
        setSnapshot(JSON.parse(world.snapshot_json("static-bvh")) as Snapshot);
        setTrace(JSON.parse(world.trace_json("static-bvh")) as BvhTrace);
      })
      .catch((reason: unknown) => setError(String(reason)));

    return () => {
      active = false;
      worldRef.current?.free();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !snapshot) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0d10);
    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 400);
    camera.position.set(40, 32, 40);

    const renderer = createRenderer(mount);
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);
    letTouchScroll(renderer.domElement);

    const helperGroup = new THREE.Group();
    scene.add(helperGroup);
    helperGroup.add(
      boundsHelper(
        {
          min: [-WORLD_EXTENT, -WORLD_EXTENT, -WORLD_EXTENT],
          max: [WORLD_EXTENT, WORLD_EXTENT, WORLD_EXTENT],
        },
        0x52525b,
      ),
    );
    scene.add(new THREE.AxesHelper(7));

    const bodyMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xe4e4e7,
        wireframe: true,
        transparent: true,
        opacity: 0.8,
      }),
      snapshot.bodies.length,
    );
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    snapshot.bodies.forEach((body, index) => {
      applyBounds(body, matrix, position, scale, quaternion);
      bodyMesh.setMatrixAt(index, matrix);
    });
    bodyMesh.instanceMatrix.needsUpdate = true;
    scene.add(bodyMesh);

    let animationFrame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
      if (renderRef.current) renderRef.current.animationFrame = animationFrame;
    };
    render();

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = Math.max(mount.clientWidth, 1);
      const nextHeight = Math.max(mount.clientHeight, 1);
      renderer.setSize(nextWidth, nextHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(mount);

    renderRef.current = {
      scene,
      helperGroup,
      renderer,
      camera,
      controls,
      stepHelpers: [],
      resizeObserver,
      animationFrame,
    };

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
      renderRef.current = null;
      mount.replaceChildren();
    };
  }, [snapshot]);

  const current = useMemo(() => {
    if (!trace?.steps.length) return null;
    return trace.steps[Math.min(stepIndex, trace.steps.length - 1)];
  }, [stepIndex, trace]);

  useEffect(() => {
    const resources = renderRef.current;
    if (!resources || !trace || !current) return;

    resources.stepHelpers.forEach((helper) => disposeHelper(resources.helperGroup, helper));
    resources.stepHelpers = [];
    resources.helperGroup.visible = showHierarchy;
    if (!showHierarchy) return;

    const left = trace.nodes[current.left];
    const right = trace.nodes[current.right];
    const [leftColor, rightColor] = stepColors(current);
    const leftHelper = boundsHelper(left.bounds, leftColor);
    const rightHelper = boundsHelper(right.bounds, rightColor);
    resources.helperGroup.add(leftHelper, rightHelper);
    resources.stepHelpers.push(leftHelper, rightHelper);
  }, [current, showHierarchy, trace]);

  if (error) {
    return (
      <div className="rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        {error}
      </div>
    );
  }
  if (!snapshot || !trace || !current) {
    return (
      <div className="grid min-h-[30rem] place-items-center rounded-md border border-border bg-card text-sm text-muted-foreground">
        Loading the Rust module
      </div>
    );
  }

  const leftNode = trace.nodes[current.left];
  const rightNode = trace.nodes[current.right];
  const maxStep = Math.max(0, trace.steps.length - 1);

  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <div className="grid lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="p-5 max-lg:order-last lg:border-r lg:border-border">
          <h2 className="text-lg font-semibold">One traversal, step by step</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            White wireframes are the boxes of the scene. The two colored ones are the groups Rust
            compares in this step. They turn orange and red when the pair of groups is skipped.
          </p>

          <CheckControl
            label="Show the two groups"
            checked={showHierarchy}
            onChange={setShowHierarchy}
          />

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-muted-foreground">Decision</span>
              <span
                className={`rounded-full border px-2 py-1 text-xs font-semibold ${decisionClass(current.kind)}`}
              >
                {decisionLabel[current.kind]}
              </span>
            </div>
            <p aria-live="polite" className="mt-3 text-sm leading-6 text-foreground">
              {decisionText(current, leftNode, rightNode)}
            </p>
          </div>

          <Slider
            thumbAriaLabel="Step"
            min={0}
            max={maxStep}
            step={1}
            value={[Math.min(stepIndex, maxStep)]}
            onValueChange={([next]) => setStepIndex(next ?? 0)}
            className="mt-5 w-full"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              size="sm"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((value) => Math.max(0, value - 1))}
              variant="outline"
            >
              ← Previous
            </Button>
            <Button
              size="sm"
              disabled={stepIndex >= maxStep}
              onClick={() => setStepIndex((value) => Math.min(maxStep, value + 1))}
              variant="outline"
            >
              Next →
            </Button>
          </div>
          <div className="mt-2 text-center text-xs text-muted-foreground tabular-nums">
            Step {stepIndex + 1} of {trace.steps.length}
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-x-6">
            <Metric label="Box tests" value={trace.aabbTests} />
            <Metric label="Steps" value={trace.nodePairVisits} />
            <Metric label="Pairs skipped" value={trace.prunedPotentialPairs} />
            <Metric label="Pairs in this step" value={current.potentialPairs} />
          </dl>
        </aside>

        <Viewport className="h-[45dvh] min-h-72 lg:h-auto lg:min-h-[32rem]" hint={ORBIT_HINT}>
          <div ref={mountRef} className="absolute inset-0" />
        </Viewport>
      </div>
    </section>
  );
}

export function decisionText(step: BvhStep, left: BvhNode, right: BvhNode) {
  const pairs = `${count(step.potentialPairs)} ${step.potentialPairs === 1 ? "pair" : "pairs"}`;
  if (step.kind === "pruned") {
    return `The two groups do not touch, so the ${pairs} between them ${step.potentialPairs === 1 ? "is" : "are"} skipped (${left.leafCount} × ${right.leafCount} boxes).`;
  }
  if (step.kind === "leaf-test") {
    return step.overlap
      ? "Each group is down to one box. The two boxes overlap."
      : "Each group is down to one box. The two boxes do not overlap.";
  }
  if (step.left === step.right) {
    return `This is one group compared with itself. Rust opens it to compare its halves; ${pairs} inside it are still possible.`;
  }
  return `The two groups overlap, so Rust opens them. The ${pairs} between them are still possible.`;
}

const decisionLabel: Record<BvhStep["kind"], string> = {
  descend: "opened",
  pruned: "skipped",
  "leaf-test": "box test",
};

function decisionClass(kind: BvhStep["kind"]) {
  if (kind === "pruned") return "edge-orange fill-orange tone-orange";
  if (kind === "leaf-test") return "edge-warning fill-warning tone-warning";
  return "edge-info fill-info tone-info";
}

export function stepColors(step: BvhStep): [number, number] {
  if (step.kind === "pruned") return [0xfb923c, 0xef4444];
  if (step.kind === "leaf-test") return step.overlap ? [0xfb7185, 0xfb7185] : [0xfacc15, 0xfacc15];
  return [0x22d3ee, 0xc084fc];
}

function boundsHelper(bounds: Bounds, color: number) {
  return new THREE.Box3Helper(
    new THREE.Box3(
      new THREE.Vector3(bounds.min[0], bounds.min[1], bounds.min[2]),
      new THREE.Vector3(bounds.max[0], bounds.max[1], bounds.max[2]),
    ),
    color,
  );
}

function applyBounds(
  bounds: Bounds,
  matrix: THREE.Matrix4,
  position: THREE.Vector3,
  scale: THREE.Vector3,
  quaternion: THREE.Quaternion,
) {
  position.set(
    (bounds.min[0] + bounds.max[0]) * 0.5,
    (bounds.min[1] + bounds.max[1]) * 0.5,
    (bounds.min[2] + bounds.max[2]) * 0.5,
  );
  scale.set(
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  );
  matrix.compose(position, quaternion, scale);
}

function disposeHelper(parent: THREE.Object3D, helper: THREE.Box3Helper) {
  parent.remove(helper);
  helper.geometry.dispose();
  const material = helper.material;
  if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
  else material.dispose();
}

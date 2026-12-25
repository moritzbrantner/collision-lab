"use client";

import { CheckControl, Metric, RangeControl } from "./readouts";

import { Slider } from "@moritzbrantner/ui/components/stable/slider";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import Link from "next/link";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { InteractionMatrixEditor, type InteractionMatrixData } from "./interaction-matrix-editor";
import initWasm, { DemoWorld } from "../lib/wasm-pkg/collision_wasm";
import { count, gridStepWords, sweepStepWords, times } from "../lib/words";
import { decisionText, stepColors, type BvhStep, type BvhTrace } from "./static-bvh-experiment";
import { TestComparison, type AlgorithmTests } from "./test-comparison";
import {
  ORBIT_HINT,
  Viewport,
  createRenderer,
  letTouchScroll,
  prefersReducedMotion,
} from "./viewport";

type AlgorithmId =
  | "naive"
  | "uniform-grid"
  | "octree"
  | "sweep-and-prune"
  | "static-bvh"
  | "dynamic-aabb-tree";

type Pair = [number, number];
type Bounds = {
  min: [number, number, number];
  max: [number, number, number];
};

type DemoBody = {
  id: number;
  min: [number, number, number];
  max: [number, number, number];
  motion: "static" | "dynamic";
  interaction: "solid" | "sensor";
  layer: string;
  layerBits: number;
  velocity: [number, number, number];
};

type DemoSnapshot = {
  algorithm: AlgorithmId;
  scenario: "uniform" | "clustered";
  frame: number;
  bodies: DemoBody[];
  pairs: Pair[];
  sensorPairs: Pair[];
  counts: {
    static: number;
    dynamic: number;
    solid: number;
    sensor: number;
  };
  stats: {
    aabbTests: number;
    occupiedCells: number | null;
    spatialOverlaps: number;
    filteredOut: number;
    interactionPairs: number;
    sensorPairs: number;
  };
  interactionMatrix: InteractionMatrixData;
  possiblePairs: number;
};

type GridTraceStep = {
  cell: [number, number, number];
  members: number[];
  candidateCount: number;
  testedCount: number;
  overlapCount: number;
  candidatePairs: Pair[];
  testedPairs: Pair[];
  overlappingPairs: Pair[];
};

type GridTrace = {
  kind: "uniform-grid";
  frame: number;
  aabbTests: number;
  cellSize: number;
  steps: GridTraceStep[];
};

type OctreeNode = {
  index: number;
  bounds: Bounds;
  depth: number;
  members: number[];
  children: number[];
  isLeaf: boolean;
};

type OctreeTrace = {
  kind: "octree";
  frame: number;
  aabbTests: number;
  root: number | null;
  leafCount: number;
  occupiedLeafCount: number;
  nodes: OctreeNode[];
};

type SweepTraceStep = {
  current: number;
  intervalMin: number;
  intervalMax: number;
  expired: number[];
  activeBeforeTests: number[];
  testedCount: number;
  overlapCount: number;
  testedPairs: Pair[];
  overlappingPairs: Pair[];
  activeAfter: number[];
};

type SweepTrace = {
  kind: "sweep-and-prune";
  frame: number;
  axis: "x";
  aabbTests: number;
  order: number[];
  steps: SweepTraceStep[];
};

type DynamicTreeNode = {
  index: number;
  bounds: Bounds;
  exactBounds: Bounds | null;
  height: number;
  body: number | null;
  parent: number | null;
  left: number | null;
  right: number | null;
  isRoot: boolean;
};

type DynamicTreeUpdate = {
  id: number;
  reinserted: boolean;
  previousFatBounds: Bounds;
  currentFatBounds: Bounds;
};

type DynamicTreeFocus = DynamicTreeUpdate & {
  heightBefore: number;
  heightAfter: number;
  changedNodes: number[];
  beforeNodes: DynamicTreeNode[];
  afterNodes: DynamicTreeNode[];
};

type DynamicTreeTrace = {
  kind: "dynamic-aabb-tree";
  frame: number;
  fatMargin: number;
  height: number;
  nodeCount: number;
  reinsertionCount: number;
  containedCount: number;
  pairParity: boolean;
  updates: DynamicTreeUpdate[];
  focus: DynamicTreeFocus | null;
  nodes: DynamicTreeNode[];
};

type UnsupportedTrace = {
  kind: "unsupported";
  frame: number;
  algorithm: AlgorithmId;
};

type AlgorithmTrace =
  | GridTrace
  | OctreeTrace
  | SweepTrace
  | DynamicTreeTrace
  | BvhTrace
  | UnsupportedTrace;

type RenderResources = {
  scene: THREE.Scene;
  helperGroup: THREE.Group;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  bodyMesh: THREE.InstancedMesh;
  sensorMesh: THREE.InstancedMesh;
  fatMesh: THREE.InstancedMesh | null;
  pairLines: THREE.LineSegments;
  sensorPairLines: THREE.LineSegments;
  tracePairLines: THREE.LineSegments;
  sweepPlane: THREE.Mesh | null;
  traceCellHelper: THREE.Box3Helper | null;
  dynamicTraceHelpers: THREE.Box3Helper[];
  resizeObserver: ResizeObserver;
  animationFrame: number;
};

const ALGORITHMS: { value: AlgorithmId; label: string }[] = [
  { value: "naive", label: "Naive all-pairs" },
  { value: "uniform-grid", label: "Uniform grid" },
  { value: "octree", label: "Octree" },
  { value: "sweep-and-prune", label: "Sweep and prune" },
  { value: "static-bvh", label: "Static BVH" },
  { value: "dynamic-aabb-tree", label: "Dynamic AABB tree" },
];

const FIXED_TIMESTEP_SECONDS = 1 / 30;
const SENSOR_OUTLINE_PADDING = 0.22;
const MAX_DYNAMIC_TRACE_BOXES = 80;
const MAX_OCTREE_HELPER_BOXES = 120;

export function InteractiveCollisionDemo({
  initialAlgorithm = "uniform-grid",
}: {
  initialAlgorithm?: AlgorithmId;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<DemoWorld | null>(null);
  const renderRef = useRef<RenderResources | null>(null);
  const [wasmReady, setWasmReady] = useState(false);
  const [algorithm, setAlgorithm] = useState<AlgorithmId>(initialAlgorithm);
  const [scenario, setScenario] = useState<"uniform" | "clustered">("clustered");
  const [objects, setObjects] = useState(220);
  const [cellSize, setCellSize] = useState(4);
  const [fatMargin, setFatMargin] = useState(1.5);
  const [dynamicFraction, setDynamicFraction] = useState(0.35);
  const [sensorFraction, setSensorFraction] = useState(0.15);
  const [speed, setSpeed] = useState(8);
  const [seed, setSeed] = useState(42);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showBodies, setShowBodies] = useState(true);
  const [showSolidLinks, setShowSolidLinks] = useState(true);
  const [showSensorOverlays, setShowSensorOverlays] = useState(true);
  const [showHelpers, setShowHelpers] = useState(true);
  const [snapshot, setSnapshot] = useState<DemoSnapshot | null>(null);
  const [trace, setTrace] = useState<AlgorithmTrace | null>(null);
  const [traceStepIndex, setTraceStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The box tests of all algorithms on the paused frame. */
  const [sameFrame, setSameFrame] = useState<AlgorithmTests<AlgorithmId>[]>([]);
  const [startsStill, setStartsStill] = useState(false);

  const worldExtent = 28;
  const halfExtent = 1.15;

  useEffect(() => {
    if (!prefersReducedMotion()) return;
    setStartsStill(true);
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    let active = true;
    initWasm()
      .then(() => {
        if (active) setWasmReady(true);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!wasmReady) return;

    try {
      worldRef.current?.free();
      const world = new DemoWorld(
        scenario,
        objects,
        cellSize,
        fatMargin,
        seed,
        worldExtent,
        halfExtent,
        dynamicFraction,
        speed,
        sensorFraction,
      );
      worldRef.current = world;
      setSnapshot(JSON.parse(world.snapshot_json(algorithm)) as DemoSnapshot);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }

    return () => {
      worldRef.current?.free();
      worldRef.current = null;
    };
    // Switching broad phases should inspect the same world instead of recreating it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    wasmReady,
    scenario,
    objects,
    cellSize,
    fatMargin,
    seed,
    dynamicFraction,
    sensorFraction,
    speed,
  ]);

  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    try {
      setSnapshot(JSON.parse(world.snapshot_json(algorithm)) as DemoSnapshot);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, [algorithm]);

  useEffect(() => {
    if (!isPlaying || !wasmReady) return;

    const timer = window.setInterval(() => {
      const world = worldRef.current;
      if (!world) return;
      try {
        const next = JSON.parse(world.step_json(algorithm, FIXED_TIMESTEP_SECONDS)) as DemoSnapshot;
        // An urgent update every frame would restart a pending navigation on a slow machine forever.
        startTransition(() => setSnapshot(next));
        setError(null);
      } catch (reason) {
        setIsPlaying(false);
        setError(String(reason));
      }
    }, 1000 / 30);

    return () => window.clearInterval(timer);
  }, [algorithm, isPlaying, wasmReady]);

  useEffect(() => {
    const world = worldRef.current;
    if (isPlaying || !world || !snapshot) {
      setTrace(null);
      setTraceStepIndex(0);
      return;
    }

    try {
      const next = JSON.parse(world.trace_json(algorithm)) as AlgorithmTrace;
      setTrace(next);
      setTraceStepIndex(firstStep(next));
      // Brings the kept tree up to date with its steps, so that choosing it later can show them.
      world.trace_json("dynamic-aabb-tree");
      setSameFrame(
        ALGORITHMS.map(({ value, label }) => {
          const { stats } = JSON.parse(world.snapshot_json(value)) as DemoSnapshot;
          return { id: value, label, tests: stats.aabbTests };
        }),
      );
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, [algorithm, isPlaying, snapshot]);

  const currentTraceStep = useMemo(() => {
    if (
      !trace ||
      trace.kind === "unsupported" ||
      trace.kind === "dynamic-aabb-tree" ||
      trace.kind === "octree"
    ) {
      return null;
    }
    if (trace.steps.length === 0) return null;
    return trace.steps[Math.min(traceStepIndex, trace.steps.length - 1)];
  }, [trace, traceStepIndex]);

  const collidingIds = useMemo(() => idsFromPairs(snapshot?.pairs ?? []), [snapshot]);

  const traceFocus = useMemo(() => {
    const active = new Set<number>();
    const current = new Set<number>();
    const overlaps = new Set<number>();
    const testedPairs: Pair[] = [];

    if (trace?.kind === "uniform-grid" && currentTraceStep) {
      const step = currentTraceStep as GridTraceStep;
      step.members.forEach((id) => active.add(id));
      step.overlappingPairs.flat().forEach((id) => overlaps.add(id));
      testedPairs.push(...step.testedPairs);
    } else if (trace?.kind === "sweep-and-prune" && currentTraceStep) {
      const step = currentTraceStep as SweepTraceStep;
      current.add(step.current);
      step.activeBeforeTests.forEach((id) => active.add(id));
      step.overlappingPairs.flat().forEach((id) => overlaps.add(id));
      testedPairs.push(...step.testedPairs);
    } else if (trace?.kind === "dynamic-aabb-tree" && trace.focus) {
      current.add(trace.focus.id);
    }

    return { active, current, overlaps, testedPairs };
  }, [currentTraceStep, trace]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0d10);

    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 500);
    camera.position.set(worldExtent * 1.45, worldExtent * 1.15, worldExtent * 1.45);

    const renderer = createRenderer(mount);
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 0);
    letTouchScroll(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    scene.add(new THREE.AxesHelper(8));

    const helperGroup = new THREE.Group();
    helperGroup.name = "algorithm-helpers";
    scene.add(helperGroup);
    helperGroup.add(
      new THREE.Box3Helper(
        new THREE.Box3(
          new THREE.Vector3(-worldExtent, -worldExtent, -worldExtent),
          new THREE.Vector3(worldExtent, worldExtent, worldExtent),
        ),
        0x71717a,
      ),
    );

    if (algorithm === "uniform-grid") {
      const divisions = Math.max(4, Math.min(40, Math.round((worldExtent * 2) / cellSize)));
      helperGroup.add(new THREE.GridHelper(worldExtent * 2, divisions, 0xa1a1aa, 0x3f3f46));
    }

    let sweepPlane: THREE.Mesh | null = null;
    if (algorithm === "sweep-and-prune") {
      const sweepGeometry = new THREE.BoxGeometry(0.12, worldExtent * 2, worldExtent * 2);
      const sweepMaterial = new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      sweepPlane = new THREE.Mesh(sweepGeometry, sweepMaterial);
      helperGroup.add(sweepPlane);
    }

    const bodyMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        wireframe: true,
        transparent: true,
        opacity: 0.92,
      }),
      objects,
    );
    bodyMesh.count = 0;
    bodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(bodyMesh);

    const sensorMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xf0abfc,
        wireframe: true,
        transparent: true,
        opacity: 0.8,
      }),
      objects,
    );
    sensorMesh.count = 0;
    sensorMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(sensorMesh);

    let fatMesh: THREE.InstancedMesh | null = null;
    if (algorithm === "dynamic-aabb-tree") {
      fatMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({
          color: 0xc4b5fd,
          wireframe: true,
          transparent: true,
          opacity: 0.35,
        }),
        objects,
      );
      fatMesh.count = 0;
      helperGroup.add(fatMesh);
    }

    const pairLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.6 }),
    );
    scene.add(pairLines);

    const sensorPairLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xf0abfc, transparent: true, opacity: 0.9 }),
    );
    scene.add(sensorPairLines);

    const tracePairLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.95 }),
    );
    helperGroup.add(tracePairLines);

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
      camera,
      renderer,
      controls,
      bodyMesh,
      sensorMesh,
      fatMesh,
      pairLines,
      sensorPairLines,
      tracePairLines,
      sweepPlane,
      traceCellHelper: null,
      dynamicTraceHelpers: [],
      resizeObserver,
      animationFrame,
    };

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments ||
          object instanceof THREE.InstancedMesh
        ) {
          object.geometry.dispose();
          const objectMaterial = object.material;
          if (Array.isArray(objectMaterial)) objectMaterial.forEach((entry) => entry.dispose());
          else objectMaterial.dispose();
        }
      });
      renderer.dispose();
      renderRef.current = null;
      mount.replaceChildren();
    };
  }, [algorithm, cellSize, objects, worldExtent]);

  useEffect(() => {
    const resources = renderRef.current;
    if (!resources) return;
    resources.bodyMesh.visible = showBodies;
    resources.pairLines.visible = showSolidLinks;
    resources.sensorMesh.visible = showSensorOverlays;
    resources.sensorPairLines.visible = showSensorOverlays;
    resources.helperGroup.visible = showHelpers;
  }, [showBodies, showHelpers, showSensorOverlays, showSolidLinks]);

  useEffect(() => {
    const resources = renderRef.current;
    if (!resources || !snapshot) return;

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const staticColor = new THREE.Color(0xe4e4e7);
    const dynamicColor = new THREE.Color(0x67e8f9);
    const collisionColor = new THREE.Color(0xfb7185);
    const activeColor = new THREE.Color(0xc4b5fd);
    const currentColor = new THREE.Color(0xfacc15);
    const centers = new Map<number, THREE.Vector3>();

    resources.bodyMesh.count = snapshot.bodies.length;
    let sensorIndex = 0;
    snapshot.bodies.forEach((body, index) => {
      position.set(
        (body.min[0] + body.max[0]) * 0.5,
        (body.min[1] + body.max[1]) * 0.5,
        (body.min[2] + body.max[2]) * 0.5,
      );
      scale.set(body.max[0] - body.min[0], body.max[1] - body.min[1], body.max[2] - body.min[2]);
      matrix.compose(position, quaternion, scale);
      resources.bodyMesh.setMatrixAt(index, matrix);

      let color = body.motion === "dynamic" ? dynamicColor : staticColor;
      if (collidingIds.has(body.id)) color = collisionColor;
      if (traceFocus.active.has(body.id)) color = activeColor;
      if (traceFocus.overlaps.has(body.id)) color = collisionColor;
      if (traceFocus.current.has(body.id)) color = currentColor;
      resources.bodyMesh.setColorAt(index, color);
      centers.set(body.id, position.clone());

      if (body.interaction === "sensor") {
        scale.set(
          body.max[0] - body.min[0] + SENSOR_OUTLINE_PADDING,
          body.max[1] - body.min[1] + SENSOR_OUTLINE_PADDING,
          body.max[2] - body.min[2] + SENSOR_OUTLINE_PADDING,
        );
        matrix.compose(position, quaternion, scale);
        resources.sensorMesh.setMatrixAt(sensorIndex, matrix);
        sensorIndex += 1;
      }
    });
    resources.bodyMesh.instanceMatrix.needsUpdate = true;
    if (resources.bodyMesh.instanceColor) resources.bodyMesh.instanceColor.needsUpdate = true;
    resources.sensorMesh.count = sensorIndex;
    resources.sensorMesh.instanceMatrix.needsUpdate = true;

    if (resources.fatMesh) {
      if (trace?.kind === "dynamic-aabb-tree") {
        const leaves = trace.nodes.filter((node) => node.body !== null);
        resources.fatMesh.count = leaves.length;
        leaves.forEach((node, index) => {
          applyBoundsMatrix(node.bounds, matrix, position, scale, quaternion);
          resources.fatMesh?.setMatrixAt(index, matrix);
        });
        resources.fatMesh.instanceMatrix.needsUpdate = true;
      } else {
        resources.fatMesh.count = 0;
      }
    }

    const sensorKeys = new Set(snapshot.sensorPairs.map(pairKey));
    const solidPairs = snapshot.pairs.filter((pair) => !sensorKeys.has(pairKey(pair)));
    replaceLineGeometry(resources.pairLines, solidPairs.slice(0, 1500), centers);
    replaceLineGeometry(resources.sensorPairLines, snapshot.sensorPairs.slice(0, 1500), centers);
    replaceLineGeometry(resources.tracePairLines, traceFocus.testedPairs, centers);
  }, [collidingIds, snapshot, trace, traceFocus]);

  useEffect(() => {
    const resources = renderRef.current;
    if (!resources) return;

    if (resources.traceCellHelper) {
      disposeBoxHelper(resources.helperGroup, resources.traceCellHelper);
      resources.traceCellHelper = null;
    }
    resources.dynamicTraceHelpers.forEach((helper) =>
      disposeBoxHelper(resources.helperGroup, helper),
    );
    resources.dynamicTraceHelpers = [];

    if (trace?.kind === "uniform-grid" && currentTraceStep) {
      const step = currentTraceStep as GridTraceStep;
      const [x, y, z] = step.cell;
      const helper = new THREE.Box3Helper(
        new THREE.Box3(
          new THREE.Vector3(x * cellSize, y * cellSize, z * cellSize),
          new THREE.Vector3((x + 1) * cellSize, (y + 1) * cellSize, (z + 1) * cellSize),
        ),
        0xfacc15,
      );
      resources.helperGroup.add(helper);
      resources.traceCellHelper = helper;
    }

    if (resources.sweepPlane) {
      resources.sweepPlane.position.x =
        trace?.kind === "sweep-and-prune" && currentTraceStep
          ? (currentTraceStep as SweepTraceStep).intervalMin
          : 0;
    }

    if (trace?.kind === "static-bvh" && currentTraceStep) {
      const step = currentTraceStep as BvhStep;
      const colors = stepColors(step);
      [step.left, step.right].forEach((node, side) => {
        const helper = boundsHelper(trace.nodes[node]!.bounds, colors[side]!);
        resources.helperGroup.add(helper);
        resources.dynamicTraceHelpers.push(helper);
      });
    }

    if (trace?.kind === "octree") {
      const visibleNodes = trace.nodes
        .filter((node) => node.depth <= 2)
        .slice(0, MAX_OCTREE_HELPER_BOXES);
      for (const node of visibleNodes) {
        const color = node.depth === 0 ? 0xe4e4e7 : node.depth === 1 ? 0x22d3ee : 0x52525b;
        const helper = boundsHelper(node.bounds, color);
        resources.helperGroup.add(helper);
        resources.dynamicTraceHelpers.push(helper);
      }
    }

    if (trace?.kind === "dynamic-aabb-tree" && trace.focus) {
      const changed = new Set(trace.focus.changedNodes);
      const changedNodes = trace.focus.afterNodes
        .filter((node) => changed.has(node.index))
        .slice(0, MAX_DYNAMIC_TRACE_BOXES);
      const color = trace.focus.reinserted ? 0xfb923c : 0x4ade80;
      for (const node of changedNodes) {
        const helper = boundsHelper(node.bounds, color);
        resources.helperGroup.add(helper);
        resources.dynamicTraceHelpers.push(helper);
      }
    }
  }, [cellSize, currentTraceStep, trace]);

  const reduction =
    snapshot && snapshot.possiblePairs > 0
      ? 100 * (1 - snapshot.stats.aabbTests / snapshot.possiblePairs)
      : 0;

  const stepOnce = () => {
    const world = worldRef.current;
    if (!world) return;
    try {
      setSnapshot(JSON.parse(world.step_json(algorithm, FIXED_TIMESTEP_SECONDS)) as DemoSnapshot);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  const toggleLayerInteraction = (leftBits: number, rightBits: number, allowed: boolean) => {
    const world = worldRef.current;
    if (!world) return;
    try {
      world.set_layer_interaction(leftBits, rightBits, allowed);
      setSnapshot(JSON.parse(world.snapshot_json(algorithm)) as DemoSnapshot);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  };

  const algorithmLabel = ALGORITHMS.find(({ value }) => value === algorithm)!.label;

  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <div className="grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <div className="relative min-w-0 lg:col-start-2">
          <Viewport
            className="h-[45dvh] min-h-72 lg:h-[min(66dvh,40rem)]"
            hint={ORBIT_HINT}
            loading={snapshot ? undefined : "Loading the Rust module"}
            error={snapshot ? null : error}
          >
            <div ref={mountRef} className="absolute inset-0" />
          </Viewport>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border p-4">
            <div className="flex gap-2">
              <Button className="min-w-20" onClick={() => setIsPlaying((value) => !value)}>
                {isPlaying ? "Pause" : "Play"}
              </Button>
              <Button variant="outline" onClick={stepOnce} disabled={isPlaying}>
                Simulation step
              </Button>
            </div>
            <p className="min-w-60 flex-1 text-sm leading-6 text-muted-foreground">
              {startsStill && !isPlaying && snapshot?.frame === 0
                ? "The scene stands still because your device asks for less motion. Press Play to start it."
                : isPlaying
                  ? "Pause to see what the algorithm did in this frame."
                  : "Paused. A simulation step moves the boxes by one frame."}
              {snapshot ? (
                <span className="block tabular-nums text-foreground">
                  {resultWords(algorithmLabel, snapshot)}
                </span>
              ) : null}
            </p>
          </div>
          {!isPlaying && snapshot && (
            <TraceInspector
              trace={trace}
              bodies={snapshot.bodies.length}
              possiblePairs={snapshot.possiblePairs}
              stepIndex={traceStepIndex}
              onStepChange={setTraceStepIndex}
            />
          )}
          {!isPlaying && snapshot && sameFrame.length > 0 && (
            <TestComparison
              rows={sameFrame}
              naive={snapshot.possiblePairs}
              current={algorithm}
              choose={(id: AlgorithmId) => setAlgorithm(id)}
            />
          )}
        </div>

        <div className="border-t border-border p-5 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-r lg:border-t-0">
          <h2 className="text-lg font-semibold">Moving boxes</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Rust moves the boxes and finds every pair that overlaps. A changed setting starts a new
            scene; another algorithm looks at the same one.
          </p>

          <label className="mt-6 block text-xs font-semibold text-muted-foreground">
            Algorithm
            <NativeSelect
              value={algorithm}
              onChange={(event) => setAlgorithm(event.target.value as AlgorithmId)}
              className="mt-2 w-full"
            >
              {ALGORITHMS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </NativeSelect>
          </label>

          <label className="mt-4 block text-xs font-semibold text-muted-foreground">
            Scene
            <NativeSelect
              value={scenario}
              onChange={(event) => setScenario(event.target.value as "uniform" | "clustered")}
              className="mt-2 w-full"
            >
              <option value="uniform">Uniform</option>
              <option value="clustered">Clustered</option>
            </NativeSelect>
          </label>

          <div className="mt-5 grid gap-4">
            <RangeControl
              label="Objects"
              display={`${objects}`}
              min={40}
              max={600}
              step={20}
              value={objects}
              onChange={setObjects}
            />
            <RangeControl
              label="Moving"
              display={`${Math.round(dynamicFraction * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={dynamicFraction}
              onChange={setDynamicFraction}
            />
            <RangeControl
              label="Sensors"
              display={`${Math.round(sensorFraction * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={sensorFraction}
              onChange={setSensorFraction}
            />
            <RangeControl
              label="Speed"
              display={`${speed.toFixed(1)}`}
              min={0}
              max={20}
              step={0.5}
              value={speed}
              onChange={setSpeed}
            />
            <RangeControl
              label="Grid cell"
              display={`${cellSize.toFixed(1)}`}
              min={1}
              max={12}
              step={0.5}
              value={cellSize}
              onChange={setCellSize}
            />
            <RangeControl
              label="Fat margin"
              display={`${fatMargin.toFixed(1)}`}
              min={0}
              max={5}
              step={0.25}
              value={fatMargin}
              onChange={setFatMargin}
            />
          </div>

          <Button
            size="sm"
            onClick={() => setSeed((value) => value + 1)}
            className="mt-5 w-full"
            variant="outline"
          >
            Regenerate, seed {seed}
          </Button>

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-semibold text-muted-foreground">Scene layers</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <CheckControl label="Bodies" checked={showBodies} onChange={setShowBodies} />
              <CheckControl label="Helpers" checked={showHelpers} onChange={setShowHelpers} />
              <CheckControl
                label="Solid links"
                checked={showSolidLinks}
                onChange={setShowSolidLinks}
              />
              <CheckControl
                label="Sensors"
                checked={showSensorOverlays}
                onChange={setShowSensorOverlays}
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <Legend color="#e4e4e7" label="Static" />
            <Legend color="#67e8f9" label="Dynamic" />
            <Legend color="#fb7185" label="Solid interaction" />
            <Legend color="#f0abfc" label="Sensor or its interaction" />
            <Legend color="#c4b5fd" label="Fat box or active in the trace" />
            <Legend color="#facc15" label="Current trace step" />
          </div>

          {error && snapshot && (
            <p className="mt-5 rounded-lg border edge-destructive fill-destructive p-3 text-xs leading-5 tone-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="min-w-0 border-t border-border lg:col-start-2">
          <div className="grid gap-6 p-5 md:grid-cols-2">
            <InteractionMatrixEditor
              matrix={snapshot?.interactionMatrix ?? null}
              spatialOverlaps={snapshot?.stats.spatialOverlaps ?? null}
              filteredOut={snapshot?.stats.filteredOut ?? null}
              interactionPairs={snapshot?.stats.interactionPairs ?? null}
              sensorPairs={snapshot?.stats.sensorPairs ?? null}
              onToggle={toggleLayerInteraction}
            />

            <dl className="grid content-start text-sm">
              <Metric label="Frame" value={snapshot?.frame.toLocaleString() ?? "none"} />
              <Metric
                label="Interactions"
                value={snapshot?.pairs.length.toLocaleString() ?? "none"}
              />
              <Metric label="Static" value={snapshot?.counts.static.toLocaleString() ?? "none"} />
              <Metric label="Dynamic" value={snapshot?.counts.dynamic.toLocaleString() ?? "none"} />
              <Metric
                label="Solid bodies"
                value={snapshot?.counts.solid.toLocaleString() ?? "none"}
              />
              <Metric
                label="Sensor bodies"
                value={snapshot?.counts.sensor.toLocaleString() ?? "none"}
              />
              <Metric
                label="Box tests"
                value={snapshot?.stats.aabbTests.toLocaleString() ?? "none"}
              />
              <Metric
                label="Tests avoided"
                value={snapshot ? `${reduction.toFixed(2)}%` : "none"}
              />
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The outer grid cells hold one box each. Start where the grid first tests a pair. */
function firstStep(trace: AlgorithmTrace) {
  if (trace.kind !== "uniform-grid") return 0;
  return Math.max(
    0,
    trace.steps.findIndex((step) => step.testedCount > 0),
  );
}

const STEPPED_TITLES = {
  "uniform-grid": "Uniform grid",
  "sweep-and-prune": "Sweep and prune",
  "static-bvh": "Static BVH",
};

const bvhStepWords = (trace: BvhTrace, step: BvhStep) =>
  decisionText(step, trace.nodes[step.left]!, trace.nodes[step.right]!);

function resultWords(label: string, { stats, possiblePairs }: DemoSnapshot) {
  const found = `${label} found ${count(stats.spatialOverlaps)} overlaps with ${count(stats.aabbTests)} box tests`;
  if (stats.aabbTests === 0) return `${found}.`;
  return stats.aabbTests >= possiblePairs
    ? `${found}, one for every pair.`
    : `${found}. Testing every pair takes ${times(possiblePairs / stats.aabbTests)} times as many.`;
}

function TraceInspector({
  trace,
  bodies,
  possiblePairs,
  stepIndex,
  onStepChange,
}: {
  trace: AlgorithmTrace | null;
  bodies: number;
  possiblePairs: number;
  stepIndex: number;
  onStepChange: (index: number) => void;
}) {
  if (!trace) {
    return <TraceCard title="Reading the steps" />;
  }
  if (trace.kind === "unsupported") {
    return (
      <TraceCard title="Naive all-pairs">
        <TraceWords>
          Nothing is skipped here. The first box is tested against the {bodies - 1} others, the
          second against the {bodies - 2} after it, and so on until all {count(possiblePairs)} pairs
          are done.
        </TraceWords>
        <TraceLink href="/explain/#broad-phase">Follow it with six boxes</TraceLink>
      </TraceCard>
    );
  }
  if (trace.kind === "dynamic-aabb-tree") {
    return <DynamicTreeDetails trace={trace} />;
  }
  if (trace.kind === "octree") {
    return <OctreeDetails trace={trace} possiblePairs={possiblePairs} />;
  }
  if (trace.steps.length === 0) {
    return <TraceCard title="No steps in this frame" />;
  }

  const maxIndex = Math.max(0, trace.steps.length - 1);
  const index = Math.min(stepIndex, maxIndex);
  const step = trace.steps[index];

  return (
    <TraceCard
      title={STEPPED_TITLES[trace.kind]}
      aside={`Step ${index + 1} of ${trace.steps.length}`}
    >
      <TraceWords live>
        {trace.kind === "uniform-grid"
          ? gridStepWords(step as GridTraceStep)
          : trace.kind === "sweep-and-prune"
            ? sweepStepWords(step as SweepTraceStep)
            : bvhStepWords(trace, step as BvhStep)}
      </TraceWords>

      <Slider
        thumbAriaLabel="Step"
        min={0}
        max={maxIndex}
        step={1}
        value={[index]}
        onValueChange={([next]) => onStepChange(next ?? 0)}
        className="mt-4 w-full"
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button
          size="sm"
          disabled={index === 0}
          onClick={() => onStepChange(index - 1)}
          variant="outline"
        >
          ← Previous
        </Button>
        <Button
          size="sm"
          disabled={index === maxIndex}
          onClick={() => onStepChange(index + 1)}
          variant="outline"
        >
          Next →
        </Button>
      </div>

      {trace.kind === "uniform-grid" ? (
        <GridStepDetails step={step as GridTraceStep} />
      ) : trace.kind === "sweep-and-prune" ? (
        <SweepStepDetails step={step as SweepTraceStep} />
      ) : (
        <p className="mt-4 leading-5 text-muted-foreground">
          The two colored boxes in the view are the groups of this step. They are orange and red
          when the pair of groups is skipped.
        </p>
      )}
    </TraceCard>
  );
}

function OctreeDetails({ trace, possiblePairs }: { trace: OctreeTrace; possiblePairs: number }) {
  const root = trace.root === null ? null : trace.nodes.find((node) => node.index === trace.root);
  const firstLevel = trace.nodes.filter((node) => node.depth === 1);
  const maxDepth = trace.nodes.reduce((depth, node) => Math.max(depth, node.depth), 0);

  return (
    <TraceCard title="Octree" aside={`Frame ${trace.frame}`}>
      <TraceWords>
        Rust cut the space into {count(trace.leafCount)} parts and split crowded parts again, up to{" "}
        {maxDepth} times. Only boxes in the same part are compared: {count(trace.aabbTests)} tests
        instead of {count(possiblePairs)}.
      </TraceWords>
      <div className="mt-4 grid grid-cols-2 gap-x-6">
        <Metric label="Box tests" value={trace.aabbTests} />
        <Metric label="Nodes" value={trace.nodes.length} />
        <Metric label="Leaves" value={trace.leafCount} />
        <Metric label="Occupied leaves" value={trace.occupiedLeafCount} />
        <Metric label="Max depth" value={maxDepth} />
        <Metric label="Root children" value={root?.children.length ?? 0} />
      </div>
      <p className="mt-4 leading-5 text-muted-foreground">
        White is the whole space, cyan its first eight parts, gray the parts inside those. A box on
        a border belongs to several parts, but each pair is tested only once.
      </p>
      <Metric label="First level" value={`${firstLevel.length} parts`} />
    </TraceCard>
  );
}

function DynamicTreeDetails({ trace }: { trace: DynamicTreeTrace }) {
  const reinsertionIds = trace.updates
    .filter((update) => update.reinserted)
    .slice(0, 12)
    .map((update) => update.id);

  return (
    <TraceCard title="Dynamic AABB tree" aside={`Frame ${trace.frame}`}>
      <TraceWords>
        {trace.updates.length === 0
          ? "The tree was just built for this frame. Press Simulation step to see which boxes can move without changing it."
          : `${count(trace.containedCount)} of ${count(trace.updates.length)} moving boxes stayed inside their larger outer box, so the tree kept them where they were. ${trace.reinsertionCount === 0 ? "None" : count(trace.reinsertionCount)} left it and had to be inserted again.`}
      </TraceWords>

      <div className="mt-4 grid grid-cols-2 gap-x-6">
        <Metric label="Tree height" value={trace.height} />
        <Metric label="Nodes" value={trace.nodeCount} />
      </div>

      <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
        <div className="text-xs text-muted-foreground">Retained-tree parity</div>
        <div
          className={`mt-1 font-mono font-semibold ${trace.pairParity ? "tone-success" : "tone-destructive"}`}
        >
          {trace.pairParity ? "exact pair set verified" : "pair mismatch"}
        </div>
      </div>

      {trace.focus ? (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <Metric label="Followed box" value={String(trace.focus.id)} />
            <span
              className={`rounded-full border px-2 py-1 font-semibold ${trace.focus.reinserted ? "edge-orange fill-orange tone-orange" : "edge-success fill-success tone-success"}`}
            >
              {trace.focus.reinserted ? "left, inserted again" : "inside its outer box"}
            </span>
          </div>
          <Metric label="Fat bound before" value={formatBounds(trace.focus.previousFatBounds)} />
          <Metric label="Fat bound after" value={formatBounds(trace.focus.currentFatBounds)} />
          <Metric
            label="Structural nodes changed"
            value={`${trace.focus.changedNodes.length}, ${formatIds(trace.focus.changedNodes)}`}
          />
          <Metric
            label="Height"
            value={`${trace.focus.heightBefore} → ${trace.focus.heightAfter}`}
          />
          <p className="leading-5 text-muted-foreground">
            The colored boxes are the parts of the tree that changed for this one box. Green means
            it stayed inside its outer box, orange means it left and was inserted again.
          </p>
        </div>
      ) : null}

      <Metric label="Bodies reinserted this frame" value={formatIds(reinsertionIds)} />
    </TraceCard>
  );
}

function GridStepDetails({ step }: { step: GridTraceStep }) {
  return (
    <div className="mt-4 space-y-3">
      <Metric label="Cell" value={`(${step.cell.join(", ")})`} />
      <Metric label="Members" value={`${step.members.length}, ${formatIds(step.members)}`} />
      <div className="grid gap-0">
        <Metric label="Candidates" value={step.candidateCount} />
        <Metric label="New tests" value={step.testedCount} />
        <Metric label="Overlaps" value={step.overlapCount} />
      </div>
      <PairPreview label="New exact tests" pairs={step.testedPairs} />
      <PairPreview label="Overlaps found here" pairs={step.overlappingPairs} />
    </div>
  );
}

function SweepStepDetails({ step }: { step: SweepTraceStep }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="grid grid-cols-2 gap-x-6">
        <Metric label="Current body" value={step.current} />
        <Metric label="New tests" value={step.testedCount} />
      </div>
      <Metric
        label="X interval"
        value={`${step.intervalMin.toFixed(2)} → ${step.intervalMax.toFixed(2)}`}
      />
      <Metric label="Expired" value={formatIds(step.expired)} />
      <Metric label="Active before tests" value={formatIds(step.activeBeforeTests)} />
      <PairPreview label="Pairs tested" pairs={step.testedPairs} />
      <PairPreview label="Overlaps found" pairs={step.overlappingPairs} />
    </div>
  );
}

/** What happened in the paused frame: beside the scene on a wide screen, below it on a phone. */
function TraceCard({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="dark border-t border-border bg-card p-4 text-xs text-foreground lg:absolute lg:right-3 lg:top-3 lg:z-10 lg:max-h-[calc(min(66dvh,40rem)-1.5rem)] lg:w-[24rem] lg:overflow-y-auto lg:rounded-md lg:border lg:bg-card/95 lg:shadow-2xl lg:backdrop-blur">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside ? <span className="text-muted-foreground tabular-nums">{aside}</span> : null}
      </div>
      {children}
    </div>
  );
}

function TraceWords({ children, live = false }: { children: React.ReactNode; live?: boolean }) {
  return (
    <p aria-live={live ? "polite" : undefined} className="mt-2 text-sm leading-6 lg:min-h-24">
      {children}
    </p>
  );
}

function TraceLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="mt-2 inline-flex min-h-10 items-center text-sm text-primary underline underline-offset-4"
    >
      {children}
    </Link>
  );
}

function PairPreview({ label, pairs }: { label: string; pairs: Pair[] }) {
  return (
    <Metric
      label={label}
      value={pairs.length ? pairs.map(([a, b]) => `${a}↔${b}`).join(", ") : "none"}
    />
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="size-2.5 rounded-full border border-foreground/30"
        style={{ background: color }}
      />
      {label}
    </span>
  );
}

function idsFromPairs(pairs: Pair[]) {
  const ids = new Set<number>();
  pairs.forEach(([a, b]) => {
    ids.add(a);
    ids.add(b);
  });
  return ids;
}

function pairKey([a, b]: Pair) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function formatIds(ids: number[]) {
  if (ids.length === 0) return "none";
  const preview = ids.slice(0, 20).join(", ");
  return ids.length > 20 ? `${preview}, … +${ids.length - 20}` : preview;
}

function formatBounds(bounds: Bounds) {
  const min = bounds.min.map((value) => value.toFixed(1)).join(", ");
  const max = bounds.max.map((value) => value.toFixed(1)).join(", ");
  return `[${min}] → [${max}]`;
}

function applyBoundsMatrix(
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

function boundsHelper(bounds: Bounds, color: number) {
  return new THREE.Box3Helper(
    new THREE.Box3(
      new THREE.Vector3(bounds.min[0], bounds.min[1], bounds.min[2]),
      new THREE.Vector3(bounds.max[0], bounds.max[1], bounds.max[2]),
    ),
    color,
  );
}

function disposeBoxHelper(parent: THREE.Object3D, helper: THREE.Box3Helper) {
  parent.remove(helper);
  helper.geometry.dispose();
  const material = helper.material;
  if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
  else material.dispose();
}

function replaceLineGeometry(
  lines: THREE.LineSegments,
  pairs: Pair[],
  centers: Map<number, THREE.Vector3>,
) {
  const positions = new Float32Array(pairs.length * 6);
  pairs.forEach(([a, b], index) => {
    const left = centers.get(a);
    const right = centers.get(b);
    if (!left || !right) return;
    const offset = index * 6;
    positions[offset] = left.x;
    positions[offset + 1] = left.y;
    positions[offset + 2] = left.z;
    positions[offset + 3] = right.x;
    positions[offset + 4] = right.y;
    positions[offset + 5] = right.z;
  });
  lines.geometry.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  lines.geometry = geometry;
}

"use client";

import { Metric } from "./readouts";

import { Button } from "@moritzbrantner/ui/components/stable/button";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

import { Viewport, createRenderer, prefersReducedMotion } from "./viewport";
import initCharacterWasm, {
  HumanoidAnimator,
} from "../lib/zombie-arena-character-wasm-pkg/zombie_arena_character_wasm";

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];
type NodeSpec = {
  name: string;
  parent: number | null;
  translation: Vec3;
  rotation: Quat;
  scale: Vec3;
  part: {
    size: Vec3;
    offset: Vec3;
  };
};
type ModelSnapshot = {
  source: {
    geometry: string;
    animation: string;
    revision: string;
  };
  mesh: {
    vertices: Vec3[];
    indices: number[];
    vertexCount: number;
    triangleCount: number;
  };
  nodes: NodeSpec[];
  clips: {
    name: ClipName;
    duration: number;
    loops: boolean;
  }[];
};
type PoseSnapshot = {
  clip: ClipName;
  time: number;
  duration: number;
  nodes: {
    translation: Vec3;
    rotation: Quat;
    scale: Vec3;
  }[];
};
type ClipName = "idle" | "walk" | "attack" | "death";
type CharacterRuntime = {
  root: THREE.Group;
  joints: THREE.Group[];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
};

const CLIPS: readonly [ClipName, string][] = [
  ["idle", "Idle"],
  ["walk", "Walk"],
  ["attack", "Attack"],
  ["death", "Death"],
];

export function ZombieArenaCharacterLab() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const animatorRef = useRef<HumanoidAnimator | null>(null);
  const clipRef = useRef<ClipName>("walk");
  /** Seconds of the clip that were played. */
  const clipTimeRef = useRef(0);
  const playingRef = useRef(true);
  const [clip, setClip] = useState<ClipName>("walk");
  const [playing, setPlaying] = useState(true);
  const [model, setModel] = useState<ModelSnapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) setPlaying(false);
  }, []);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  const choose = (next: ClipName) => {
    clipRef.current = next;
    clipTimeRef.current = 0;
    setClip(next);
    setPlaying(true);
  };

  useEffect(() => {
    let cancelled = false;
    void initCharacterWasm()
      .then(() => {
        if (cancelled) return;
        const animator = new HumanoidAnimator();
        animatorRef.current = animator;
        setModel(JSON.parse(animator.model_json()) as ModelSnapshot);
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(String(reason));
      });

    return () => {
      cancelled = true;
      animatorRef.current?.free();
      animatorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !ready || !model) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090b);

    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 50);
    camera.position.set(4.2, 3.1, 6.8);
    camera.lookAt(0, 0.8, 0);

    const renderer = createRenderer(mount);
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.replaceChildren(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x18181b, 1.8));
    const key = new THREE.DirectionalLight(0xffffff, 2.8);
    key.position.set(-4, 7, 5);
    key.castShadow = true;
    scene.add(key);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 6),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(8, 16, 0x3f3f46, 0x27272a);
    grid.position.y = 0.01;
    scene.add(grid);

    const player = buildCharacter(
      model,
      new THREE.MeshStandardMaterial({ color: 0x0891b2, roughness: 0.72 }),
    );
    player.root.position.set(-1.35, 1.55, 0);
    scene.add(player.root);

    const zombie = buildCharacter(
      model,
      new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.9 }),
    );
    zombie.root.position.set(1.35, 1.55, 0);
    zombie.root.scale.setScalar(0.96);
    scene.add(zombie.root);

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = Math.max(mount.clientWidth, 1);
      const nextHeight = Math.max(mount.clientHeight, 1);
      renderer.setSize(nextWidth, nextHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(mount);

    let frameHandle = 0;
    let previous = performance.now();
    const render = (now: number) => {
      if (playingRef.current) clipTimeRef.current += Math.max(0, now - previous) / 1000;
      previous = now;
      const animator = animatorRef.current;
      if (animator) {
        const pose = JSON.parse(
          animator.sample_pose_json(clipRef.current, clipTimeRef.current),
        ) as PoseSnapshot;
        applyPose(player, pose);
        applyPose(zombie, pose);
      }
      renderer.render(scene, camera);
      frameHandle = requestAnimationFrame(render);
    };
    frameHandle = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frameHandle);
      resizeObserver.disconnect();
      scene.remove(player.root, zombie.root);
      disposeCharacter(player);
      disposeCharacter(zombie);
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      renderer.dispose();
      mount.replaceChildren();
    };
  }, [model, ready]);

  if (error) {
    return (
      <section className="mt-8 rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        The 3d-lab humanoid preview could not start: {error}
      </section>
    );
  }

  return (
    <section className="mt-8 overflow-hidden rounded-md border border-border bg-card">
      <div className="border-b border-border p-5 sm:p-6">
        <h2 className="text-lg font-semibold">One rig for player and zombie</h2>
        <p className="mt-3 max-w-4xl text-sm leading-6 text-muted-foreground">
          Player and zombie use the same 11-node articulated humanoid. The cube mesh comes from
          <code className="mx-1 text-foreground">three-d-core</code>, while hierarchy transforms,
          quaternion interpolation, keyframes, and animation clips are sampled by
          <code className="mx-1 text-foreground">three-d-animation</code> in Rust/WASM. Three.js
          only turns that model and pose data into visible objects.
        </p>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="p-4 sm:p-6">
          <Viewport
            className="min-h-[28rem] overflow-hidden rounded-md border border-border bg-card"
            loading={ready ? undefined : "Loading the figures"}
          >
            <div
              ref={mountRef}
              className="absolute inset-0"
              role="img"
              aria-label="Player and zombie sharing the same procedural humanoid rig"
            />
          </Viewport>
          <div className="mt-4 flex flex-wrap gap-2">
            {CLIPS.map(([value, label]) => (
              <Button
                size="sm"
                key={value}
                aria-pressed={clip === value}
                onClick={() => choose(value)}
                variant={clip === value ? "default" : "outline"}
              >
                {label}
              </Button>
            ))}
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              disabled={!ready}
              onClick={() => setPlaying((value) => !value)}
            >
              {playing ? "Pause" : "Play"}
            </Button>
          </div>
        </div>

        <aside className="border-t border-border p-5 lg:border-l lg:border-t-0">
          <p className="text-xs font-semibold text-muted-foreground">Shared model</p>
          <div className="mt-3 grid grid-cols-2 gap-x-6">
            <Metric label="joints" value={model?.nodes.length ?? "…"} />
            <Metric label="mesh vertices" value={model?.mesh.vertexCount ?? "…"} />
            <Metric label="triangles" value={model?.mesh.triangleCount ?? "…"} />
            <Metric label="clips" value={model?.clips.length ?? "…"} />
          </div>

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-4 text-xs leading-5 text-muted-foreground">
            <p className="font-semibold text-foreground">Current clip: {clip}</p>
            <p className="mt-2">
              Idle, walk, and attack loop. Death is a one-shot clip that clamps at its final pose.
              Both characters receive the exact same Rust-sampled local joint transforms.
            </p>
          </div>

          <div className="mt-5 space-y-2 text-xs text-muted-foreground">
            <div className="flex justify-between gap-3">
              <span>geometry owner</span>
              <code className="text-foreground">three-d-core</code>
            </div>
            <div className="flex justify-between gap-3">
              <span>animation owner</span>
              <code className="text-foreground">three-d-animation</code>
            </div>
            <div className="flex justify-between gap-3">
              <span>renderer</span>
              <code className="text-foreground">Three.js</code>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

function buildCharacter(model: ModelSnapshot, material: THREE.Material): CharacterRuntime {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(model.mesh.vertices.flat(), 3),
  );
  geometry.setIndex(model.mesh.indices);
  geometry.computeVertexNormals();

  const root = new THREE.Group();
  const joints = model.nodes.map(() => new THREE.Group());
  model.nodes.forEach((node, index) => {
    const joint = joints[index];
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...node.part.offset);
    mesh.scale.set(...node.part.size);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    joint.add(mesh);

    if (node.parent === null) root.add(joint);
    else joints[node.parent]?.add(joint);
  });

  return { root, joints, geometry, material };
}

function applyPose(character: CharacterRuntime, pose: PoseSnapshot) {
  pose.nodes.forEach((node, index) => {
    const joint = character.joints[index];
    if (!joint) return;
    joint.position.set(...node.translation);
    joint.quaternion.set(...node.rotation);
    joint.scale.set(...node.scale);
  });
}

function disposeCharacter(character: CharacterRuntime) {
  character.geometry.dispose();
  character.material.dispose();
}

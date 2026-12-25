"use client";

import { CheckControl, Metric } from "./readouts";

import { Button } from "@moritzbrantner/ui/components/stable/button";
import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import { Viewport, createRenderer, prefersReducedMotion } from "./viewport";
import initZombie3dWasm, {
  ZombieArena3dWorld,
} from "../lib/zombie-arena-3d-wasm-pkg/zombie_arena_3d_wasm";

type Vec3 = [number, number, number];
type ActorSnapshot = {
  id: number;
  position: Vec3;
  half: Vec3;
  health: number;
  maxHealth: number;
};
type PlayerSnapshot = ActorSnapshot & {
  velocity: Vec3;
  aim: Vec3;
  grounded: boolean;
};
type WallSnapshot = {
  id: number;
  position: Vec3;
  half: Vec3;
  low: boolean;
};
type BulletSnapshot = {
  id: number;
  position: Vec3;
  previousPosition: Vec3;
  radius: number;
};
type PathSnapshot = { zombieId: number; waypoints: Vec3[] };
type Arena3dSnapshot = {
  frame: number;
  algorithm: string;
  worldHalf: number;
  fixedDt: number;
  navCell: number;
  player: PlayerSnapshot;
  zombies: ActorSnapshot[];
  walls: WallSnapshot[];
  bullets: BulletSnapshot[];
  debug: {
    overlapPairs: [number, number][];
    sweeps: {
      from: Vec3;
      to: Vec3;
      hit: Vec3 | null;
      hitKind: "wall" | "zombie" | null;
    }[];
    navigation: {
      blocked: [number, number][];
      paths: PathSnapshot[];
    };
  };
  stats: {
    zombies: number;
    walls: number;
    bullets: number;
    kills: number;
    shots: number;
    jumps: number;
    possiblePairs: number;
    aabbTests: number;
    occupiedCells: number;
    overlaps: number;
    ccdTests: number;
    ccdHits: number;
    pathReplans: number;
    pathFound: number;
    pathExpanded: number;
    pathReplansTotal: number;
    pathExpandedTotal: number;
  };
  gameOver: boolean;
};
type RenderResources = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  player: THREE.Group;
  zombies: Map<number, THREE.Group>;
  walls: Map<number, THREE.Mesh>;
  bullets: Map<number, THREE.Mesh>;
  pathLines: Map<number, THREE.Line>;
  pathSignatures: Map<number, string>;
  pathGroup: THREE.Group;
  navGroup: THREE.Group;
  blockedMesh: THREE.InstancedMesh | null;
  blockedSignature: string;
};

const SEED = 0x5a173d;
const DEFAULT_ALGORITHM = "uniform-grid";
const BUILT_WALL_ID_BASE = 10_000;
const BUILD_DISTANCE = 4.0;
const ALGORITHMS = [
  ["naive", "Naive all-pairs"],
  ["uniform-grid", "Uniform Grid"],
  ["sweep-and-prune", "Sweep & Prune"],
  ["static-bvh", "Static BVH"],
  ["dynamic-aabb-tree", "Dynamic AABB Tree"],
  ["octree", "Octree"],
] as const;

const PLAYER_BODY_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x0e7490,
  roughness: 0.7,
});
const PLAYER_ACCENT_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xa5f3fc,
  roughness: 0.55,
});
const ZOMBIE_BODY_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x4d7c0f,
  roughness: 0.92,
});
const ZOMBIE_HEAD_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x84cc16,
  roughness: 0.88,
});
const WALL_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x3f3f46,
  roughness: 0.96,
});
const LOW_WALL_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0x92400e,
  roughness: 0.9,
});
const BARRICADE_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xb45309,
  roughness: 0.86,
});
const BULLET_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xfde68a });
const PATH_MATERIAL = new THREE.LineBasicMaterial({
  color: 0x22d3ee,
  transparent: true,
  opacity: 0.72,
});
const BLOCKED_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xef4444,
  transparent: true,
  opacity: 0.12,
  depthWrite: false,
});

export function ZombieArena3dScenario() {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<ZombieArena3dWorld | null>(null);
  const renderRef = useRef<RenderResources | null>(null);
  const snapshotRef = useRef<Arena3dSnapshot | null>(null);
  const keysRef = useRef(new Set<string>());
  const shootRef = useRef(false);
  const jumpRequestedRef = useRef(false);
  const cameraYawRef = useRef(0);
  const cameraPitchRef = useRef(-0.12);
  const aimRef = useRef<Vec3>([0, -0.04, -1]);
  const [snapshot, setSnapshot] = useState<Arena3dSnapshot | null>(null);
  const [algorithm, setAlgorithm] = useState(DEFAULT_ALGORITHM);
  const [paused, setPaused] = useState(true);
  const [menuOpen, setMenuOpen] = useState(true);
  const [buildMode, setBuildMode] = useState(false);
  const [buildNotice, setBuildNotice] = useState<string | null>(null);
  const [showPaths, setShowPaths] = useState(true);
  const [showNavGrid, setShowNavGrid] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [interactionError, setInteractionError] = useState<string | null>(null);
  /** Looking around needs a mouse that the page can hold. A phone or tablet has none. */
  const [touchOnly, setTouchOnly] = useState(false);
  const [cannotDraw, setCannotDraw] = useState(false);

  useEffect(() => {
    setTouchOnly(
      window.matchMedia("(any-pointer: coarse)").matches &&
        !window.matchMedia("(any-pointer: fine)").matches,
    );
  }, []);

  const applySnapshot = (raw: string) => {
    const next = parseSnapshot(raw);
    snapshotRef.current = next;
    setSnapshot(next);
    return next;
  };

  const clearTransientInput = () => {
    keysRef.current.clear();
    shootRef.current = false;
    jumpRequestedRef.current = false;
  };

  const pauseForMenu = () => {
    clearTransientInput();
    setPaused(true);
    setMenuOpen(true);
    if (document.pointerLockElement === arenaRef.current) document.exitPointerLock();
  };

  const enterGameplay = () => {
    const arena = arenaRef.current;
    if (!arena) return;

    clearTransientInput();
    setInteractionError(null);
    setPaused(true);
    setMenuOpen(false);
    arena.focus();

    const requestPointerLock = () => {
      try {
        void Promise.resolve(arena.requestPointerLock()).catch((reason: unknown) => {
          setPaused(true);
          setMenuOpen(true);
          setInteractionError(`Pointer lock failed: ${String(reason)}`);
        });
      } catch (reason) {
        setPaused(true);
        setMenuOpen(true);
        setInteractionError(`Pointer lock failed: ${String(reason)}`);
      }
    };

    if (document.pointerLockElement !== arena) requestPointerLock();
    if (document.fullscreenElement === arena) return;

    void arena.requestFullscreen().catch((reason: unknown) => {
      if (document.pointerLockElement === arena) document.exitPointerLock();
      setPaused(true);
      setMenuOpen(true);
      setInteractionError(`Fullscreen failed: ${String(reason)}`);
    });
  };

  const leaveToExplanations = () => {
    clearTransientInput();
    setPaused(true);
    setMenuOpen(true);
    setInteractionError(null);

    if (document.pointerLockElement === arenaRef.current) document.exitPointerLock();

    const showExplanations = () => {
      document.getElementById("zombie-arena-3d-explanations")?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start",
      });
    };

    if (document.fullscreenElement === arenaRef.current) {
      void document.exitFullscreen().then(showExplanations).catch(showExplanations);
    } else {
      showExplanations();
    }
  };

  useEffect(() => {
    let cancelled = false;
    void initZombie3dWasm()
      .then(() => {
        if (cancelled) return;
        const world = new ZombieArena3dWorld(DEFAULT_ALGORITHM, SEED);
        worldRef.current = world;
        applySnapshot(world.snapshot_json());
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(String(reason));
      });

    return () => {
      cancelled = true;
      worldRef.current?.free();
      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      if (document.pointerLockElement !== arenaRef.current) return;
      const key = event.key.toLowerCase();
      if (["w", "a", "s", "d"].includes(key)) keysRef.current.add(key);
      if (event.code === "Space" && !event.repeat) {
        jumpRequestedRef.current = true;
        event.preventDefault();
      }
      if (key === "b" && !event.repeat) {
        shootRef.current = false;
        setBuildNotice(null);
        setBuildMode((value) => !value);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.key.toLowerCase());
    };
    const onBlur = () => {
      clearTransientInput();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    const onPointerLockChange = () => {
      const arena = arenaRef.current;
      if (!arena) return;

      if (document.pointerLockElement === arena) {
        setInteractionError(null);
        setMenuOpen(false);
        setPaused(false);
        arena.focus();
        return;
      }

      clearTransientInput();
      if (document.fullscreenElement === arena) {
        setPaused(true);
        setMenuOpen(true);
      }
    };

    const onPointerLockError = () => {
      clearTransientInput();
      setPaused(true);
      setMenuOpen(true);
      setInteractionError("The browser could not lock the pointer. Click Resume to try again.");
    };

    const onFullscreenChange = () => {
      const arena = arenaRef.current;
      if (!arena) return;
      if (document.fullscreenElement !== arena && document.pointerLockElement !== arena) {
        clearTransientInput();
        setPaused(true);
        setMenuOpen(true);
      }
    };

    document.addEventListener("pointerlockchange", onPointerLockChange);
    document.addEventListener("pointerlockerror", onPointerLockError);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      document.removeEventListener("pointerlockerror", onPointerLockError);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!ready || paused) return;
    let frameHandle = 0;
    let previous = performance.now();
    let accumulator = 0;
    const fixedMs = 1000 / 60;

    const frame = (now: number) => {
      const elapsed = Math.min(100, now - previous);
      previous = now;
      accumulator += elapsed;
      let steps = 0;
      const world = worldRef.current;

      while (world && accumulator >= fixedMs && steps < 5) {
        const keys = keysRef.current;
        const forwardInput = Number(keys.has("w")) - Number(keys.has("s"));
        const rightInput = Number(keys.has("d")) - Number(keys.has("a"));
        const yaw = cameraYawRef.current;
        const forwardX = Math.sin(yaw);
        const forwardZ = -Math.cos(yaw);
        const rightX = -forwardZ;
        const rightZ = forwardX;
        const moveX = forwardX * forwardInput + rightX * rightInput;
        const moveZ = forwardZ * forwardInput + rightZ * rightInput;
        const aim = aimRef.current;
        const jump = jumpRequestedRef.current;
        jumpRequestedRef.current = false;
        applySnapshot(
          world.step_json(moveX, moveZ, aim[0], aim[1], aim[2], jump, shootRef.current),
        );
        accumulator -= fixedMs;
        steps += 1;
      }
      if (steps === 5) accumulator = 0;
      frameHandle = requestAnimationFrame(frame);
    };

    frameHandle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameHandle);
  }, [paused, ready]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !ready) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090b);
    scene.fog = new THREE.Fog(0x09090b, 18, 43);

    const width = Math.max(mount.clientWidth, 1);
    const height = Math.max(mount.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(58, width / height, 0.08, 100);
    camera.position.set(0.8, 3.5, 5.5);

    const renderer = createRenderer(mount);
    setCannotDraw(!renderer);
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.replaceChildren(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x18181b, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-8, 16, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    scene.add(sun);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 28),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const navGroup = new THREE.Group();
    const grid = new THREE.GridHelper(26, 26, 0x3f3f46, 0x27272a);
    grid.position.y = 0.018;
    navGroup.add(grid);
    navGroup.visible = false;
    scene.add(navGroup);

    const pathGroup = new THREE.Group();
    scene.add(pathGroup);
    const player = makePlayer();
    scene.add(player);

    const resources: RenderResources = {
      scene,
      camera,
      renderer,
      player,
      zombies: new Map(),
      walls: new Map(),
      bullets: new Map(),
      pathLines: new Map(),
      pathSignatures: new Map(),
      pathGroup,
      navGroup,
      blockedMesh: null,
      blockedSignature: "",
    };
    renderRef.current = resources;

    const resizeObserver = new ResizeObserver(() => {
      const nextWidth = Math.max(mount.clientWidth, 1);
      const nextHeight = Math.max(mount.clientHeight, 1);
      renderer.setSize(nextWidth, nextHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(mount);

    let animationFrame = 0;
    const render = () => {
      const current = snapshotRef.current;
      if (current) {
        updateCameraAndAim(camera, current.player, cameraYawRef, cameraPitchRef, aimRef);
      }
      renderer.render(scene, camera);
      animationFrame = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      disposeResources(resources);
      renderer.dispose();
      mount.replaceChildren();
      renderRef.current = null;
    };
  }, [ready]);

  useEffect(() => {
    const resources = renderRef.current;
    if (!resources || !snapshot) return;
    syncSnapshot(resources, snapshot);
  }, [snapshot]);

  useEffect(() => {
    const resources = renderRef.current;
    if (resources) resources.pathGroup.visible = showPaths;
  }, [showPaths]);

  useEffect(() => {
    const resources = renderRef.current;
    if (resources) resources.navGroup.visible = showNavGrid;
  }, [showNavGrid]);

  const broadPhaseAvoided = useMemo(() => {
    if (!snapshot || snapshot.stats.possiblePairs === 0) return 0;
    return Math.max(0, 100 * (1 - snapshot.stats.aabbTests / snapshot.stats.possiblePairs));
  }, [snapshot]);

  const builtBarricades = useMemo(
    () => snapshot?.walls.filter((wall) => wall.id >= BUILT_WALL_ID_BASE).length ?? 0,
    [snapshot],
  );

  const restart = () => {
    const previous = worldRef.current;
    const world = new ZombieArena3dWorld(algorithm, SEED);
    worldRef.current = world;
    previous?.free();
    applySnapshot(world.snapshot_json());
    setPaused(true);
    setMenuOpen(true);
    setBuildMode(false);
    setBuildNotice(null);
    setInteractionError(null);
    clearTransientInput();
    cameraYawRef.current = 0;
    cameraPitchRef.current = -0.12;
    aimRef.current = [0, -0.04, -1];
  };

  const changeAlgorithm = (nextAlgorithm: string) => {
    setAlgorithm(nextAlgorithm);
    const world = worldRef.current;
    if (!world) return;
    try {
      applySnapshot(world.set_algorithm(nextAlgorithm));
    } catch (reason) {
      setError(String(reason));
    }
  };

  const mutateBarricade = (remove: boolean) => {
    const world = worldRef.current;
    const current = snapshotRef.current;
    if (!world || !current) return;
    const [x, z] = buildTarget(current.player);
    try {
      const raw = remove ? world.remove_barricade_json(x, z) : world.build_json(x, z);
      applySnapshot(raw);
      setBuildNotice(
        remove ? "Barricade removed; routes invalidated." : "Barricade built; routes invalidated.",
      );
    } catch (reason) {
      setBuildNotice(String(reason));
    }
  };

  const unplayable = touchOnly
    ? {
        title: "This game needs a mouse and a keyboard",
        help: "Open this page on a computer to play it. The figures and the path finding comparison below work here, and so do the other two scenarios.",
      }
    : cannotDraw
      ? {
          title: "This browser cannot draw the arena",
          help: "The game needs WebGL. Turn on hardware acceleration in the browser settings, or open this page in another browser. The flat Zombie Arena works without it.",
        }
      : null;

  if (error) {
    return (
      <div className="rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        Zombie Arena 3D could not start: {error}
      </div>
    );
  }

  if (!ready || !snapshot) {
    return (
      <div className="grid min-h-[36rem] place-items-center rounded-md border border-border bg-card text-sm text-muted-foreground">
        Loading the arena
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <div
        id="zombie-arena-3d-explanations"
        className="scroll-mt-6 border-b border-border p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold">
              Third-person shooting with dynamic A* navigation
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Play opens the arena in fullscreen and holds the mouse. Walk with WASD, jump with
              Space, look with the mouse and click to shoot. B switches to building: a click places
              a wall four metres ahead, Shift-click removes one. Zombies then look for a new way
              around it. Escape frees the mouse and opens the menu.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={unplayable !== null}
              onClick={paused ? enterGameplay : pauseForMenu}
            >
              {paused ? "Play fullscreen" : "Pause"}
            </Button>
            <Button size="sm" onClick={restart}>
              Restart
            </Button>
          </div>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 p-4 sm:p-6">
          <div
            ref={arenaRef}
            tabIndex={0}
            role="application"
            aria-label="Third-person 3D Zombie Arena"
            onPointerMove={(event) => {
              if (document.pointerLockElement !== event.currentTarget) return;
              cameraYawRef.current += event.movementX * 0.0032;
              cameraPitchRef.current = THREE.MathUtils.clamp(
                cameraPitchRef.current - event.movementY * 0.0026,
                -0.48,
                0.3,
              );
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              if (document.pointerLockElement !== event.currentTarget) {
                event.currentTarget.focus();
                enterGameplay();
                return;
              }
              if (buildMode) {
                shootRef.current = false;
                mutateBarricade(event.shiftKey);
              } else {
                shootRef.current = true;
              }
            }}
            onPointerUp={() => {
              shootRef.current = false;
            }}
            onPointerCancel={() => {
              shootRef.current = false;
            }}
            onContextMenu={(event) => event.preventDefault()}
            className={`dark text-foreground relative min-h-[34rem] overflow-hidden rounded-md border bg-card outline-none ${
              buildMode
                ? "cursor-cell edge-warning focus:edge-warning"
                : "cursor-crosshair border-border focus:border-primary/60"
            }`}
          >
            <Viewport className="absolute inset-0">
              <div ref={mountRef} className="absolute inset-0" />
            </Viewport>
            <div
              className={`pointer-events-none absolute left-1/2 top-1/2 z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                buildMode ? "edge-warning" : "edge-info"
              }`}
            >
              <span
                className={`absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  buildMode ? "dot-warning" : "dot-info"
                }`}
              />
            </div>
            {buildMode && !menuOpen && (
              <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-lg border edge-warning bg-card/95 px-3 py-2 text-xs font-semibold tone-warning backdrop-blur">
                BUILD, click place, Shift-click remove
              </div>
            )}
            {snapshot.gameOver && !menuOpen && (
              <div className="pointer-events-none absolute inset-x-6 top-6 z-10 rounded-md border edge-destructive fill-destructive p-4 text-center text-sm font-semibold tone-destructive backdrop-blur">
                Run over: press Escape, then restart from the pause menu.
              </div>
            )}
            {menuOpen && (
              <div
                className="absolute inset-0 z-30 grid place-items-center bg-card/95 p-6 backdrop-blur-md"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div className="w-full max-w-md rounded-md border border-border bg-card/95 p-6 shadow-2xl">
                  {unplayable ? (
                    <>
                      <h3 className="text-2xl font-semibold text-foreground">{unplayable.title}</h3>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        {unplayable.help}
                      </p>
                      <Button asChild className="mt-6 w-full" variant="outline">
                        <Link href="/scenarios/">Other scenarios</Link>
                      </Button>
                    </>
                  ) : (
                    <>
                      <h3 className="text-2xl font-semibold text-foreground">
                        {snapshot.frame === 0 ? "Ready to play" : "Paused"}
                      </h3>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        The game waits while the mouse is free. Escape always gives it back to you.
                      </p>
                      {interactionError && (
                        <p
                          className="mt-3 rounded-md border edge-warning fill-warning px-3 py-2 text-xs leading-5 tone-warning"
                          aria-live="polite"
                        >
                          {interactionError}
                        </p>
                      )}
                      <div className="mt-6 grid gap-2 sm:grid-cols-2">
                        <Button size="sm" onClick={enterGameplay}>
                          {snapshot.frame === 0 ? "Play fullscreen" : "Resume"}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            restart();
                            enterGameplay();
                          }}
                          variant="outline"
                        >
                          Restart
                        </Button>
                        <Button
                          size="sm"
                          onClick={leaveToExplanations}
                          className="sm:col-span-2"
                          variant="outline"
                        >
                          Back to explanations
                        </Button>
                      </div>
                      <p className="mt-4 text-xs text-muted-foreground">
                        WASD, Space jump, B build, mouse look, click action, Escape menu
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>WASD, Space jump, B build, mouse look, click action, Escape menu</span>
            <span className="font-mono">
              fixed dt {(snapshot.fixedDt * 1000).toFixed(2)} ms, frame {snapshot.frame}
            </span>
          </div>
        </div>

        <aside className="border-t border-border p-5 xl:border-l xl:border-t-0">
          <label
            className="block text-xs font-semibold text-muted-foreground"
            htmlFor="arena-3d-algorithm"
          >
            Broad phase
          </label>
          <NativeSelect
            id="arena-3d-algorithm"
            value={algorithm}
            onChange={(event) => changeAlgorithm(event.target.value)}
            className="mt-2 w-full"
          >
            {ALGORITHMS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            A* owns navigation; this selector swaps only the collision broad phase.
          </p>

          <Button
            size="sm"
            onClick={() => {
              shootRef.current = false;
              setBuildNotice(null);
              setBuildMode((value) => !value);
            }}
            className="mt-5 w-full"
            variant={buildMode ? "default" : "outline"}
          >
            {buildMode ? "Build mode: ON" : "Build barricades"}
          </Button>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            {buildNotice ??
              "Builds snap to the navigation grid. Shift-click removes only runtime barricades, never static level geometry."}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-x-6">
            <Metric
              label="health"
              value={`${Math.ceil(snapshot.player.health)} / ${snapshot.player.maxHealth}`}
            />
            <Metric label="zombies" value={snapshot.stats.zombies} />
            <Metric label="kills" value={snapshot.stats.kills} />
            <Metric label="barricades" value={builtBarricades} />
          </div>

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
            <p className="text-xs font-semibold text-muted-foreground">A* navigation</p>
            <div className="mt-3 grid grid-cols-2 gap-x-6">
              <Metric label="replans/frame" value={snapshot.stats.pathReplans} />
              <Metric label="paths found" value={snapshot.stats.pathFound} />
              <Metric label="cells expanded" value={snapshot.stats.pathExpanded} />
              <Metric label="total replans" value={snapshot.stats.pathReplansTotal} />
            </div>
            <p className="mt-3 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
              A* searches the deterministic 4-neighbour grid, then string-pulls the result across
              line-of-sight cells without cutting blocked corners.
            </p>
          </div>

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
            <p className="text-xs font-semibold text-muted-foreground">3D collision workload</p>
            <div className="mt-3 grid grid-cols-2 gap-x-6">
              <Metric label="possible pairs" value={snapshot.stats.possiblePairs} />
              <Metric label="AABB tests" value={snapshot.stats.aabbTests} />
              <Metric label="avoided" value={`${broadPhaseAvoided.toFixed(1)}%`} />
              <Metric label="overlaps" value={snapshot.stats.overlaps} />
              <Metric label="CCD tests" value={snapshot.stats.ccdTests} />
              <Metric label="CCD hits" value={snapshot.stats.ccdHits} />
            </div>
          </div>

          <CheckControl label="Show smoothed paths" checked={showPaths} onChange={setShowPaths} />
          <CheckControl
            label="Show navigation grid"
            checked={showNavGrid}
            onChange={setShowNavGrid}
          />
        </aside>
      </div>
    </section>
  );
}

function buildTarget(player: PlayerSnapshot): [number, number] {
  const horizontalLength = Math.hypot(player.aim[0], player.aim[2]);
  const x = horizontalLength > 0.0001 ? player.aim[0] / horizontalLength : 0;
  const z = horizontalLength > 0.0001 ? player.aim[2] / horizontalLength : -1;
  return [player.position[0] + x * BUILD_DISTANCE, player.position[2] + z * BUILD_DISTANCE];
}

function syncSnapshot(resources: RenderResources, snapshot: Arena3dSnapshot) {
  updateActor(resources.player, snapshot.player.position, snapshot.player.aim);
  syncWalls(resources, snapshot.walls);
  syncNavigation(resources, snapshot);
  syncZombies(resources, snapshot.zombies);
  syncBullets(resources, snapshot.bullets);
}

function syncWalls(resources: RenderResources, walls: WallSnapshot[]) {
  const live = new Set(walls.map((wall) => wall.id));
  for (const [id, mesh] of resources.walls) {
    if (live.has(id)) continue;
    resources.scene.remove(mesh);
    mesh.geometry.dispose();
    resources.walls.delete(id);
  }

  for (const wall of walls) {
    let mesh = resources.walls.get(wall.id);
    if (!mesh) {
      const material =
        wall.id >= BUILT_WALL_ID_BASE
          ? BARRICADE_MATERIAL
          : wall.low
            ? LOW_WALL_MATERIAL
            : WALL_MATERIAL;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      resources.scene.add(mesh);
      resources.walls.set(wall.id, mesh);
    }
    mesh.position.set(...wall.position);
    mesh.scale.set(wall.half[0] * 2, wall.half[1] * 2, wall.half[2] * 2);
  }
}

function syncZombies(resources: RenderResources, zombies: ActorSnapshot[]) {
  const live = new Set(zombies.map((zombie) => zombie.id));
  for (const [id, group] of resources.zombies) {
    if (live.has(id)) continue;
    resources.scene.remove(group);
    disposeGeometryTree(group);
    resources.zombies.delete(id);
  }

  for (const zombie of zombies) {
    let group = resources.zombies.get(zombie.id);
    if (!group) {
      group = makeZombie();
      resources.scene.add(group);
      resources.zombies.set(zombie.id, group);
    }
    group.position.set(...zombie.position);
    const line = resources.pathLines.get(zombie.id);
    const positions = line?.geometry.getAttribute("position");
    if (positions && positions.count > 0) {
      const dx = positions.getX(0) - zombie.position[0];
      const dz = positions.getZ(0) - zombie.position[2];
      if (Math.abs(dx) + Math.abs(dz) > 0.001) group.rotation.y = Math.atan2(dx, dz);
    }
  }
}

function syncBullets(resources: RenderResources, bullets: BulletSnapshot[]) {
  const live = new Set(bullets.map((bullet) => bullet.id));
  for (const [id, mesh] of resources.bullets) {
    if (live.has(id)) continue;
    resources.scene.remove(mesh);
    mesh.geometry.dispose();
    resources.bullets.delete(id);
  }

  for (const bullet of bullets) {
    let mesh = resources.bullets.get(bullet.id);
    if (!mesh) {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.06, bullet.radius), 8, 6),
        BULLET_MATERIAL,
      );
      resources.scene.add(mesh);
      resources.bullets.set(bullet.id, mesh);
    }
    mesh.position.set(...bullet.position);
  }
}

function syncNavigation(resources: RenderResources, snapshot: Arena3dSnapshot) {
  const blocked = snapshot.debug.navigation.blocked;
  const blockedSignature = blocked.map(([x, z]) => `${x},${z}`).join(";");
  if (resources.blockedSignature !== blockedSignature) {
    if (resources.blockedMesh) {
      resources.navGroup.remove(resources.blockedMesh);
      resources.blockedMesh.geometry.dispose();
      resources.blockedMesh = null;
    }
    if (blocked.length > 0) {
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(snapshot.navCell * 0.88, 0.025, snapshot.navCell * 0.88),
        BLOCKED_MATERIAL,
        blocked.length,
      );
      const matrix = new THREE.Matrix4();
      blocked.forEach(([x, z], index) => {
        matrix.makeTranslation(x * snapshot.navCell, 0.03, z * snapshot.navCell);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      resources.navGroup.add(mesh);
      resources.blockedMesh = mesh;
    }
    resources.blockedSignature = blockedSignature;
  }

  const live = new Set(snapshot.debug.navigation.paths.map((path) => path.zombieId));
  for (const [id, line] of resources.pathLines) {
    if (live.has(id)) continue;
    resources.pathGroup.remove(line);
    line.geometry.dispose();
    resources.pathLines.delete(id);
    resources.pathSignatures.delete(id);
  }

  for (const path of snapshot.debug.navigation.paths) {
    const signature = path.waypoints.map(([x, , z]) => `${x.toFixed(2)},${z.toFixed(2)}`).join(";");
    if (resources.pathSignatures.get(path.zombieId) === signature) continue;

    const previous = resources.pathLines.get(path.zombieId);
    if (previous) {
      resources.pathGroup.remove(previous);
      previous.geometry.dispose();
    }

    const zombie = snapshot.zombies.find((actor) => actor.id === path.zombieId);
    const points = [
      ...(zombie ? [new THREE.Vector3(zombie.position[0], 0.08, zombie.position[2])] : []),
      ...path.waypoints.map(([x, , z]) => new THREE.Vector3(x, 0.08, z)),
    ];
    if (points.length >= 2) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), PATH_MATERIAL);
      resources.pathGroup.add(line);
      resources.pathLines.set(path.zombieId, line);
    } else {
      resources.pathLines.delete(path.zombieId);
    }
    resources.pathSignatures.set(path.zombieId, signature);
  }
}

function updateActor(group: THREE.Group, position: Vec3, aim: Vec3) {
  group.position.set(...position);
  const horizontal = Math.hypot(aim[0], aim[2]);
  if (horizontal > 0.0001) group.rotation.y = Math.atan2(-aim[0], -aim[2]);
  const gun = group.getObjectByName("gun");
  if (gun) gun.rotation.x = -Math.asin(THREE.MathUtils.clamp(aim[1], -1, 1));
}

function updateCameraAndAim(
  camera: THREE.PerspectiveCamera,
  player: PlayerSnapshot,
  yawRef: { current: number },
  pitchRef: { current: number },
  aimRef: { current: Vec3 },
) {
  const yaw = yawRef.current;
  const pitch = pitchRef.current;
  const horizontal = Math.cos(pitch);
  const aim = new THREE.Vector3(
    Math.sin(yaw) * horizontal,
    Math.sin(pitch),
    -Math.cos(yaw) * horizontal,
  ).normalize();
  aimRef.current = [aim.x, aim.y, aim.z];

  const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const target = new THREE.Vector3(
    player.position[0],
    player.position[1] + 0.55,
    player.position[2],
  );
  const cameraPosition = target
    .clone()
    .addScaledVector(forward, -5.2)
    .addScaledVector(right, 0.85)
    .add(new THREE.Vector3(0, 2.15, 0));
  camera.position.lerp(cameraPosition, 0.22);
  camera.lookAt(target.clone().addScaledVector(aim, 8));
}

function makePlayer() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.9, 6, 10), PLAYER_BODY_MATERIAL);
  body.castShadow = true;
  group.add(body);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.9), PLAYER_ACCENT_MATERIAL);
  gun.name = "gun";
  gun.position.set(0.36, 0.32, -0.45);
  gun.castShadow = true;
  group.add(gun);
  return group;
}

function makeZombie() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.72, 5, 8), ZOMBIE_BODY_MATERIAL);
  body.castShadow = true;
  group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 10, 8), ZOMBIE_HEAD_MATERIAL);
  head.position.y = 0.75;
  head.castShadow = true;
  group.add(head);
  return group;
}

function disposeResources(resources: RenderResources) {
  disposeGeometryTree(resources.scene);
  resources.pathLines.clear();
  resources.pathSignatures.clear();
  resources.zombies.clear();
  resources.walls.clear();
  resources.bullets.clear();
}

function disposeGeometryTree(root: THREE.Object3D) {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) object.geometry.dispose();
  });
}

function parseSnapshot(raw: string): Arena3dSnapshot {
  return JSON.parse(raw) as Arena3dSnapshot;
}

function isEditableTarget(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

"use client";

import { cn } from "@moritzbrantner/ui/lib/cn";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";

import { ViewProblem, prefersReducedMotion } from "./view-problem";

export { prefersReducedMotion };

export const ORBIT_HINT = "Drag to turn, scroll or pinch to zoom";

const DRAWS = "viewport-draws";
const CANNOT_DRAW = "viewport-cannot-draw";

/**
 * Creates the renderer of a scene inside a `Viewport`. Returns null when the browser
 * gives no WebGL context; the `Viewport` then says so and the page around it stays.
 */
export function createRenderer(mount: HTMLElement): THREE.WebGLRenderer | null {
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    // three.js has already logged the reason.
  }
  mount.dispatchEvent(new Event(renderer ? DRAWS : CANNOT_DRAW, { bubbles: true }));
  return renderer;
}

/**
 * A finger that moves up or down scrolls the page, one that starts sideways turns the view.
 * Call it after creating the controls, which otherwise keep every touch.
 */
export function letTouchScroll(canvas: HTMLCanvasElement) {
  canvas.style.touchAction = "pan-y";
}

type Problem = { title: string; help: string };

const noWebGl: Problem = {
  title: "This browser cannot draw the 3D view",
  help: "The view needs WebGL. Turn on hardware acceleration in the browser settings, or open this page in another browser. Everything around the view still works.",
};
const contextLost: Problem = {
  title: "The browser stopped this 3D view",
  help: "The graphics card was reset or ran out of memory. If the view does not come back, reload the page.",
};

/** The dark box around a scene. Says over the scene what is missing, and how to move it. */
export function Viewport(props: {
  children: ReactNode;
  className?: string;
  hint?: string;
  loading?: string;
  /** Why the scene itself could not be computed. */
  error?: string | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<Problem | null>(null);

  // These run before the effect of the surrounding component, which creates the renderer.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const outcomes: [string, Problem | null][] = [
      [DRAWS, null],
      [CANNOT_DRAW, noWebGl],
      ["webglcontextlost", contextLost],
      ["webglcontextrestored", null],
    ];
    const listeners = outcomes.map(([type, next]) => {
      const listener = () => setDrawing(next);
      // Context events do not bubble, so listen on the way down.
      host.addEventListener(type, listener, true);
      return () => host.removeEventListener(type, listener, true);
    });
    return () => listeners.forEach((remove) => remove());
  }, []);

  const problem = props.error
    ? { title: "The scene could not be computed", help: props.error }
    : drawing;
  return (
    <div
      ref={hostRef}
      className={cn("dark relative overflow-hidden text-foreground", props.className)}
    >
      {props.children}
      {problem ? (
        <ViewProblem {...problem} />
      ) : props.loading ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-0 grid place-content-center bg-background p-6 text-center text-sm text-muted-foreground"
        >
          {props.loading}
        </p>
      ) : props.hint ? (
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-card/95 px-3 py-2 text-xs text-muted-foreground backdrop-blur">
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

import { ensureZombieArena3dWasm } from "../lib/zombie-arena-3d-runtime";
import { ZombieArena3dDiagnostics } from "./zombie-arena-3d-diagnostics";
import { ZombieArena3dNavigationComparison } from "./zombie-arena-3d-navigation-comparison";
import { ZombieArena3dScenario } from "./zombie-arena-3d-scenario";
import { ZombieArenaCharacterLab } from "./zombie-arena-character-lab";

export function ZombieArena3dRuntime() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void ensureZombieArena3dWasm()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const releasePointerLock = () => {
      if (document.pointerLockElement) document.exitPointerLock();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") releasePointerLock();
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) releasePointerLock();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  if (error) {
    return (
      <section className="rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        Zombie Arena 3D runtime could not start: {error}
      </section>
    );
  }

  if (!ready) {
    return (
      <section className="grid min-h-[36rem] place-items-center rounded-md border border-border bg-card text-sm text-muted-foreground">
        Loading the shared deterministic Rust/WASM runtime…
      </section>
    );
  }

  return (
    <>
      <ZombieArena3dScenario />
      <ZombieArena3dDiagnostics />
      <ZombieArenaCharacterLab />
      <ZombieArena3dNavigationComparison />
    </>
  );
}

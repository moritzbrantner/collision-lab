"use client";

import { Metric, RangeControl } from "./readouts";

import { useEffect, useState } from "react";

import initWasm, { aabb_aabb_json, sphere_sphere_json } from "../lib/wasm-pkg/collision_wasm";

type SphereRelation = {
  left: { center: [number, number, number]; radius: number };
  right: { center: [number, number, number]; radius: number };
  centerDistanceSquared: number;
  centerDistance: number;
  radiusSum: number;
  radiusSumSquared: number;
  signedSeparation: number;
  overlaps: boolean;
};

type AabbRelation = {
  left: { min: [number, number, number]; max: [number, number, number] };
  right: { min: [number, number, number]; max: [number, number, number] };
  axisOverlap: [number, number, number];
  overlaps: boolean;
};

const SPHERE_A = { x: -1.4, y: 0, radius: 1.2 };
const BOX_A = { x: -1.2, y: 0, halfX: 1.3, halfY: 0.9 };
const VIEW_MIN = -4.5;
const VIEW_MAX = 4.5;
const SVG_WIDTH = 680;
const SVG_HEIGHT = 300;
const PAD_X = 42;
const PAD_Y = 34;
const VIEW_SPAN = VIEW_MAX - VIEW_MIN;
const WORLD_SCALE = Math.min(
  (SVG_WIDTH - PAD_X * 2) / VIEW_SPAN,
  (SVG_HEIGHT - PAD_Y * 2) / VIEW_SPAN,
);
const WORLD_SIZE = VIEW_SPAN * WORLD_SCALE;
const WORLD_ORIGIN_X = (SVG_WIDTH - WORLD_SIZE) / 2;
const WORLD_ORIGIN_Y = (SVG_HEIGHT - WORLD_SIZE) / 2;

export function AnalyticalPrimitivesExplanation() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sphereX, setSphereX] = useState(1.1);
  const [sphereY, setSphereY] = useState(0.4);
  const [boxX, setBoxX] = useState(1.1);
  const [boxY, setBoxY] = useState(0.4);
  const [sphereRelation, setSphereRelation] = useState<SphereRelation | null>(null);
  const [aabbRelation, setAabbRelation] = useState<AabbRelation | null>(null);

  useEffect(() => {
    let active = true;
    void initWasm()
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
    if (!ready) return;
    try {
      setSphereRelation(
        JSON.parse(
          sphere_sphere_json(SPHERE_A.x, SPHERE_A.y, 0, SPHERE_A.radius, sphereX, sphereY, 0, 1),
        ) as SphereRelation,
      );
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, [ready, sphereX, sphereY]);

  useEffect(() => {
    if (!ready) return;
    try {
      setAabbRelation(
        JSON.parse(
          aabb_aabb_json(
            BOX_A.x,
            BOX_A.y,
            0,
            BOX_A.halfX,
            BOX_A.halfY,
            0.5,
            boxX,
            boxY,
            0,
            1,
            1.1,
            0.5,
          ),
        ) as AabbRelation,
      );
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, [boxX, boxY, ready]);

  if (error) {
    return (
      <div className="rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        {error}
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <div className="border-b border-border p-5 sm:p-6">
        <p className="max-w-4xl text-sm leading-6 text-muted-foreground">
          Broad phases only produce candidate pairs. These two queries are exact enough to answer
          the collision question directly for their primitive shapes. Move shape B; every number and
          boolean below is recomputed by the Rust `geometry-kernels` implementation through
          WebAssembly.
        </p>
      </div>

      {!ready || !sphereRelation || !aabbRelation ? (
        <div className="grid min-h-[28rem] place-items-center text-sm text-muted-foreground">
          Loading analytical Rust kernels…
        </div>
      ) : (
        <div className="grid gap-px bg-muted xl:grid-cols-2">
          <SphereLesson
            relation={sphereRelation}
            sphereX={sphereX}
            sphereY={sphereY}
            onSphereX={setSphereX}
            onSphereY={setSphereY}
          />
          <AabbLesson
            relation={aabbRelation}
            boxX={boxX}
            boxY={boxY}
            onBoxX={setBoxX}
            onBoxY={setBoxY}
          />
        </div>
      )}
    </section>
  );
}

function SphereLesson({
  relation,
  sphereX,
  sphereY,
  onSphereX,
  onSphereY,
}: {
  relation: SphereRelation;
  sphereX: number;
  sphereY: number;
  onSphereX: (value: number) => void;
  onSphereY: (value: number) => void;
}) {
  const left = relation.left;
  const right = relation.right;
  const touching = Math.abs(relation.signedSeparation) < 0.001;
  const decision = touching ? "touching" : relation.overlaps ? "overlapping" : "separated";

  return (
    <article className="bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-semibold text-foreground">Two spheres: one distance</h3>
        </div>
        <DecisionBadge overlaps={relation.overlaps} touching={touching} label={decision} />
      </div>

      <div className="mt-5 overflow-hidden rounded-md border border-border bg-muted/40 p-2">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          aria-label="Sphere sphere analytical collision test"
          className="w-full"
        >
          <rect width={SVG_WIDTH} height={SVG_HEIGHT} rx="16" fill="var(--background)" />
          <line
            x1={sx(left.center[0])}
            y1={sy(left.center[1])}
            x2={sx(right.center[0])}
            y2={sy(right.center[1])}
            stroke="var(--muted-foreground)"
            strokeWidth="2"
            strokeDasharray="7 6"
          />
          <circle
            cx={sx(left.center[0])}
            cy={sy(left.center[1])}
            r={radiusPx(left.radius)}
            fill="var(--tint-blue)"
            fillOpacity="0.45"
            stroke="var(--chart-4)"
            strokeWidth="4"
          />
          <circle
            cx={sx(right.center[0])}
            cy={sy(right.center[1])}
            r={radiusPx(right.radius)}
            fill={relation.overlaps ? "var(--tint-red)" : "var(--border)"}
            fillOpacity="0.5"
            stroke={relation.overlaps ? "var(--chart-2)" : "var(--foreground)"}
            strokeWidth="4"
          />
          <PointLabel x={sx(left.center[0])} y={sy(left.center[1])} text="A" />
          <PointLabel x={sx(right.center[0])} y={sy(right.center[1])} text="B" />
          <text
            x={SVG_WIDTH / 2}
            y="26"
            textAnchor="middle"
            fill="var(--muted-foreground)"
            fontSize="12"
          >
            center distance d = {relation.centerDistance.toFixed(3)}
          </text>
        </svg>
      </div>

      <RangeControl
        label="Move B on X"
        display={`${sphereX.toFixed(2)}`}
        min={-0.2}
        max={4.2}
        step={0.05}
        value={sphereX}
        onChange={onSphereX}
      />
      <RangeControl
        label="Move B on Y"
        display={`${sphereY.toFixed(2)}`}
        min={-2.2}
        max={2.2}
        step={0.05}
        value={sphereY}
        onChange={onSphereY}
      />

      <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
        <p className="text-xs font-semibold text-muted-foreground">Rust decision</p>
        <div className="mt-2 overflow-x-auto font-mono text-sm text-foreground">
          d² ≤ (rA + rB)²
        </div>
        <div className="mt-2 font-mono text-sm">
          <span className="text-foreground">{relation.centerDistanceSquared.toFixed(3)}</span>
          <span className="mx-2 text-muted-foreground">≤</span>
          <span className="text-foreground">{relation.radiusSumSquared.toFixed(3)}</span>
          <span
            className={`ml-3 font-semibold ${relation.overlaps ? "tone-success" : "tone-destructive"}`}
          >
            {relation.overlaps ? "true" : "false"}
          </span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
        <Metric label="d" value={relation.centerDistance.toFixed(3)} />
        <Metric label="rA + rB" value={relation.radiusSum.toFixed(3)} />
        <Metric label="signed gap" value={formatSigned(relation.signedSeparation)} />
        <Metric label="decision" value={decision} />
      </dl>
      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        The boolean does not need a square root: Rust compares squared distance directly. The square
        root is calculated only to display the signed separation here.
      </p>
    </article>
  );
}

function AabbLesson({
  relation,
  boxX,
  boxY,
  onBoxX,
  onBoxY,
}: {
  relation: AabbRelation;
  boxX: number;
  boxY: number;
  onBoxX: (value: number) => void;
  onBoxY: (value: number) => void;
}) {
  const separatingAxes = relation.axisOverlap
    .map((value, axis) => ({ value, axis }))
    .filter(({ value }) => value < 0);
  const touching =
    relation.overlaps && relation.axisOverlap.some((value) => Math.abs(value) < 0.001);
  const decision = touching ? "touching" : relation.overlaps ? "overlapping" : "separated";

  return (
    <article className="bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-semibold text-foreground">Two boxes: a gap on one axis</h3>
        </div>
        <DecisionBadge overlaps={relation.overlaps} touching={touching} label={decision} />
      </div>

      <div className="mt-5 overflow-hidden rounded-md border border-border bg-muted/40 p-2">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          aria-label="AABB analytical collision test"
          className="w-full"
        >
          <rect width={SVG_WIDTH} height={SVG_HEIGHT} rx="16" fill="var(--background)" />
          <AabbRect
            bounds={relation.left}
            label="A"
            stroke="var(--chart-4)"
            fill="var(--tint-blue)"
          />
          <AabbRect
            bounds={relation.right}
            label="B"
            stroke={relation.overlaps ? "var(--chart-2)" : "var(--foreground)"}
            fill={relation.overlaps ? "var(--tint-red)" : "var(--border)"}
          />
          <text
            x={SVG_WIDTH / 2}
            y="26"
            textAnchor="middle"
            fill="var(--muted-foreground)"
            fontSize="12"
          >
            shown in XY, Z intervals are fixed and overlapping
          </text>
        </svg>
      </div>

      <RangeControl
        label="Move B on X"
        display={`${boxX.toFixed(2)}`}
        min={-0.4}
        max={4.2}
        step={0.05}
        value={boxX}
        onChange={onBoxX}
      />
      <RangeControl
        label="Move B on Y"
        display={`${boxY.toFixed(2)}`}
        min={-2.6}
        max={2.6}
        step={0.05}
        value={boxY}
        onChange={onBoxY}
      />

      <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
        <p className="text-xs font-semibold text-muted-foreground">
          Signed interval overlap from Rust
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {relation.axisOverlap.map((value, axis) => (
            <div
              key={axis}
              className={`rounded-lg border p-3 ${value < 0 ? "edge-destructive fill-destructive" : value === 0 ? "edge-warning fill-warning" : "border-border bg-muted/30"}`}
            >
              <div className="text-xs text-muted-foreground">{axisName(axis)}</div>
              <div
                className={`mt-1 font-mono text-sm font-semibold ${value < 0 ? "tone-destructive" : value === 0 ? "tone-warning" : "tone-success"}`}
              >
                {formatSigned(value)}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Collision iff X ≥ 0 AND Y ≥ 0 AND Z ≥ 0.{" "}
          {separatingAxes.length
            ? `Separating ${separatingAxes.length === 1 ? "axis" : "axes"}: ${separatingAxes.map(({ axis }) => axisName(axis)).join(", ")}.`
            : "No separating axis exists."}
        </p>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
        <Metric label="X overlap" value={formatSigned(relation.axisOverlap[0])} />
        <Metric label="Y overlap" value={formatSigned(relation.axisOverlap[1])} />
        <Metric label="Z overlap" value={formatSigned(relation.axisOverlap[2])} />
        <Metric label="decision" value={decision} />
      </dl>
      <p className="mt-4 text-xs leading-5 text-muted-foreground">
        This is already the central idea behind SAT: find a separating axis. For AABBs the candidate
        axes are simply world X, Y, and Z; OBB/SAT generalizes which axes must be tested.
      </p>
    </article>
  );
}

function AabbRect({
  bounds,
  label,
  stroke,
  fill,
}: {
  bounds: { min: [number, number, number]; max: [number, number, number] };
  label: string;
  stroke: string;
  fill: string;
}) {
  const x = sx(bounds.min[0]);
  const y = sy(bounds.max[1]);
  const width = sx(bounds.max[0]) - x;
  const height = sy(bounds.min[1]) - y;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx="8"
        fill={fill}
        fillOpacity="0.55"
        stroke={stroke}
        strokeWidth="4"
      />
      <text
        x={x + width / 2}
        y={y + height / 2 + 6}
        textAnchor="middle"
        fill="var(--foreground)"
        fontSize="18"
        fontWeight="700"
      >
        {label}
      </text>
    </g>
  );
}

function PointLabel({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r="5" fill="var(--foreground)" />
      <text x={x + 10} y={y - 10} fill="var(--foreground)" fontSize="14" fontWeight="700">
        {text}
      </text>
    </g>
  );
}

function DecisionBadge({
  overlaps,
  touching,
  label,
}: {
  overlaps: boolean;
  touching: boolean;
  label: string;
}) {
  const classes = touching
    ? "edge-warning fill-warning tone-warning"
    : overlaps
      ? "edge-success fill-success tone-success"
      : "edge-destructive fill-destructive tone-destructive";
  return (
    <span className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${classes}`}>
      {label}
    </span>
  );
}

function sx(value: number) {
  return WORLD_ORIGIN_X + (value - VIEW_MIN) * WORLD_SCALE;
}
function sy(value: number) {
  return WORLD_ORIGIN_Y + (VIEW_MAX - value) * WORLD_SCALE;
}
function radiusPx(radius: number) {
  return radius * WORLD_SCALE;
}
function formatSigned(value: number) {
  const normalized = Math.abs(value) < 0.0005 ? 0 : value;
  return `${normalized >= 0 ? "+" : ""}${normalized.toFixed(3)}`;
}
function axisName(axis: number) {
  return axis === 0 ? "X" : axis === 1 ? "Y" : "Z";
}

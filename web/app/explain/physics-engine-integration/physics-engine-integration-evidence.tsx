"use client";

import { Metric } from "../../../components/readouts";

import { useEffect, useMemo, useState } from "react";

import initWasm, {
  physics_engine_capsule_wedge_ccd_json,
  physics_engine_capabilities_json,
  physics_engine_primitive_matrix_json,
} from "../../../lib/wasm-pkg/collision_wasm";

import { CapabilityLedger } from "./capability-ledger";
import { parseCapabilityLedger, parseSegmentWork } from "./parse-capability-ledger";

type ShapeName = "sphere" | "box" | "capsule" | "wedge";

type PairEvidence = {
  left: ShapeName;
  right: ShapeName;
  specialized: boolean;
  specializedDispatches: number;
  genericFallbackCalls: number;
  supportEvaluations: number;
  satQueries: number;
  satAxesTested: number;
  clipPasses: number;
  primitiveQueries: number;
  primitiveAxesTested: number;
  primitiveVertexTests: number;
  manifoldCandidates: number;
};

type MatrixEvidence = {
  source: "physics-engine";
  sourceRevision: string;
  shapes: ShapeName[];
  allSpecialized: boolean;
  pairs: PairEvidence[];
};

type CcdEvidence = {
  source: "physics-engine";
  sourceRevision: string;
  scenario: "fast-capsule-thin-wedge";
  hit: boolean;
  sweptContacts: number;
  projectileBodyId: number;
  retiredBodyIds: number[];
  primitiveQueries: number;
  primitiveSweepIterations: number;
  genericFallbackCalls: number;
  speed: number;
  stepSeconds: number;
  wedgeHalfThickness: number;
  capsuleRadius: number;
};

const SHAPE_LABELS: Record<ShapeName, string> = {
  sphere: "Sphere",
  box: "Box",
  capsule: "Capsule",
  wedge: "Wedge",
};

const SHAPE_ORDER: ShapeName[] = ["sphere", "box", "capsule", "wedge"];

export function PhysicsEngineIntegrationEvidence() {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "error"; message: string }
    | {
        status: "ready";
        ledger: ReturnType<typeof parseCapabilityLedger>;
        segmentWork: ReturnType<typeof parseSegmentWork>;
        matrix: MatrixEvidence;
        ccd: CcdEvidence;
      }
  >({ status: "loading" });

  useEffect(() => {
    let active = true;
    void initWasm()
      .then(() => {
        if (!active) return;
        const ledger = parseCapabilityLedger(physics_engine_capabilities_json());
        const matrixJson = physics_engine_primitive_matrix_json();
        setState({
          status: "ready",
          ledger,
          segmentWork: parseSegmentWork(matrixJson),
          matrix: JSON.parse(matrixJson) as MatrixEvidence,
          ccd: JSON.parse(physics_engine_capsule_wedge_ccd_json()) as CcdEvidence,
        });
      })
      .catch((reason: unknown) => {
        if (active) setState({ status: "error", message: String(reason) });
      });
    return () => {
      active = false;
    };
  }, []);

  const pairLookup = useMemo(() => {
    const pairs = new Map<string, PairEvidence>();
    for (const pair of state.status === "ready" ? state.matrix.pairs : []) {
      pairs.set(pairKey(pair.left, pair.right), pair);
    }
    return pairs;
  }, [state]);

  if (state.status === "error") {
    return (
      <section className="rounded-md border edge-destructive fill-destructive p-6 text-sm tone-destructive">
        Physics Engine evidence could not be loaded: {state.message}
      </section>
    );
  }

  if (state.status === "loading") {
    return (
      <section className="grid min-h-52 place-items-center rounded-md border border-border bg-card text-sm text-muted-foreground">
        Loading Physics Engine collision evidence…
      </section>
    );
  }

  const { matrix, ccd, ledger, segmentWork } = state;
  const specializedCount = matrix.pairs.filter((pair) => pair.specialized).length;

  return (
    <>
      <CapabilityLedger
        ledger={ledger}
        segmentWork={segmentWork}
        sourceRevision={matrix.sourceRevision}
      />
      <section
        data-testid="physics-engine-integration"
        className="overflow-hidden rounded-md border border-border bg-card"
      >
        <div className="border-b border-border p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-4xl">
              <h2 className="text-lg font-semibold">Which test the engine runs for each pair</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Collision Lab does not copy Physics Engine&apos;s wedge geometry, primitive
                dispatcher, or continuous-collision logic. These results execute the engine&apos;s
                public f32 fixed-step API in WASM and render its deterministic work counters.
              </p>
            </div>
            <div
              data-testid="physics-engine-specialization-summary"
              className="rounded-full border edge-success fill-success px-3 py-1.5 text-xs font-semibold tone-success"
            >
              {specializedCount} / {matrix.pairs.length} specialized
            </div>
          </div>
        </div>

        <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="overflow-x-auto p-4 sm:p-6">
            <table className="w-full min-w-[38rem] border-collapse text-sm">
              <caption className="mb-3 text-left text-xs leading-5 text-muted-foreground">
                Every unordered pair is executed as a real overlapping engine scene. A check means
                the run used a specialized dispatch and zero generic fallbacks.
              </caption>
              <thead>
                <tr>
                  <th className="border-b border-border p-3 text-left font-medium text-muted-foreground">
                    A × B
                  </th>
                  {SHAPE_ORDER.map((shape) => (
                    <th
                      key={shape}
                      className="border-b border-border p-3 text-center font-medium text-muted-foreground"
                    >
                      {SHAPE_LABELS[shape]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SHAPE_ORDER.map((left) => (
                  <tr key={left}>
                    <th className="border-b border-border p-3 text-left font-medium text-muted-foreground">
                      {SHAPE_LABELS[left]}
                    </th>
                    {SHAPE_ORDER.map((right) => {
                      const pair = pairLookup.get(pairKey(left, right));
                      return (
                        <td key={right} className="border-b border-border p-3 text-center">
                          {pair ? (
                            <span
                              className={
                                pair.specialized
                                  ? "font-semibold tone-success"
                                  : "font-semibold tone-warning"
                              }
                              title={
                                pair.specialized
                                  ? `${pair.specializedDispatches} specialized dispatches`
                                  : "Generic fallback observed"
                              }
                            >
                              {pair.specialized ? "✓" : "fallback"}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">none</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-6 overflow-x-auto rounded-md border border-border">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Pair</th>
                    <th className="px-4 py-3 text-right font-medium">Dispatches</th>
                    <th className="px-4 py-3 text-right font-medium">Support</th>
                    <th className="px-4 py-3 text-right font-medium">SAT axes</th>
                    <th className="px-4 py-3 text-right font-medium">Wedge vertices</th>
                    <th className="px-4 py-3 text-right font-medium">Fallbacks</th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.pairs.map((pair) => (
                    <tr key={pairKey(pair.left, pair.right)} className="border-t border-border">
                      <td className="px-4 py-3 text-foreground">
                        {SHAPE_LABELS[pair.left]} ↔ {SHAPE_LABELS[pair.right]}
                      </td>
                      <MetricCell value={pair.specializedDispatches} />
                      <MetricCell value={pair.supportEvaluations} />
                      <MetricCell value={pair.satAxesTested + pair.primitiveAxesTested} />
                      <MetricCell value={pair.primitiveVertexTests} />
                      <MetricCell value={pair.genericFallbackCalls} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className="border-t border-border p-5 sm:p-6 xl:border-l xl:border-t-0">
            <h3 className="text-xl font-semibold text-foreground">Fast capsule, thin wedge</h3>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              The capsule travels far enough to cross the thin wedge within one 1/60-second step.
              The engine&apos;s swept path must catch it instead of relying on frame-end overlap.
            </p>

            <dl
              data-testid="physics-engine-ccd"
              className="mt-5 divide-y divide-border border-y border-border text-sm"
            >
              <Metric label="Swept contact" value={ccd.hit ? "detected" : "missed"} />
              <Metric label="Swept contacts" value={String(ccd.sweptContacts)} />
              <Metric label="Sweep iterations" value={String(ccd.primitiveSweepIterations)} />
              <Metric label="Generic fallbacks" value={String(ccd.genericFallbackCalls)} />
              <Metric
                label="Projectile retired"
                value={ccd.retiredBodyIds.includes(ccd.projectileBodyId) ? "yes" : "no"}
              />
            </dl>

            <p className="mt-5 text-xs leading-5 text-muted-foreground">
              Source revision{" "}
              <span className="font-mono text-muted-foreground">
                {matrix.sourceRevision.slice(0, 10)}
              </span>
              . Physics Engine owns the semantics; this page owns only the scenario and
              presentation.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}

function MetricCell({ value }: { value: number }) {
  return <td className="px-4 py-3 text-right font-mono text-muted-foreground">{value}</td>;
}

function pairKey(left: ShapeName, right: ShapeName) {
  const leftIndex = SHAPE_ORDER.indexOf(left);
  const rightIndex = SHAPE_ORDER.indexOf(right);
  return leftIndex <= rightIndex ? `${left}:${right}` : `${right}:${left}`;
}

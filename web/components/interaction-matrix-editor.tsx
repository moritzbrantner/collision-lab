import { Metric } from "./readouts";
import { Button } from "@moritzbrantner/ui/components/stable/button";
export type MatrixLayer = {
  name: string;
  bits: number;
  allowsBits: number;
};

export type MatrixEntry = {
  left: number;
  right: number;
  allowed: boolean;
};

export type InteractionMatrixData = {
  layers: MatrixLayer[];
  entries: MatrixEntry[];
};

type Props = {
  matrix: InteractionMatrixData | null;
  spatialOverlaps: number | null;
  filteredOut: number | null;
  interactionPairs: number | null;
  sensorPairs: number | null;
  onToggle: (leftBits: number, rightBits: number, allowed: boolean) => void;
};

export function InteractionMatrixEditor({
  matrix,
  spatialOverlaps,
  filteredOut,
  interactionPairs,
  sensorPairs,
  onToggle,
}: Props) {
  if (!matrix) return null;

  const entryMap = new Map(
    matrix.entries.map((entry) => [`${entry.left}:${entry.right}`, entry.allowed] as const),
  );

  return (
    <div className="mt-5 rounded-md border border-border bg-muted/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Interaction matrix</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            World policy after spatial overlap. Click a cell to toggle the pair symmetrically.
          </p>
        </div>
      </div>

      <div
        className="mt-4 grid gap-1.5 text-center text-xs"
        style={{ gridTemplateColumns: `5.5rem repeat(${matrix.layers.length}, minmax(3rem, 1fr))` }}
      >
        <div />
        {matrix.layers.map((layer) => (
          <div
            key={`header-${layer.bits}`}
            className="truncate px-1 py-1 font-semibold capitalize text-muted-foreground"
          >
            {layer.name}
          </div>
        ))}

        {matrix.layers.map((left) => (
          <MatrixRow
            key={left.bits}
            left={left}
            layers={matrix.layers}
            entryMap={entryMap}
            onToggle={onToggle}
          />
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-6">
        <Metric label="Spatial" value={spatialOverlaps} />
        <Metric label="Filtered" value={filteredOut} />
        <Metric label="Accepted" value={interactionPairs} />
        <Metric label="Sensor" value={sensorPairs} />
      </div>
    </div>
  );
}

function MatrixRow({
  left,
  layers,
  entryMap,
  onToggle,
}: {
  left: MatrixLayer;
  layers: MatrixLayer[];
  entryMap: Map<string, boolean>;
  onToggle: Props["onToggle"];
}) {
  return (
    <>
      <div className="truncate px-1 py-2 text-left font-semibold capitalize text-muted-foreground">
        {left.name}
      </div>
      {layers.map((right) => {
        const allowed = entryMap.get(`${left.bits}:${right.bits}`) ?? false;
        return (
          <Button
            size="sm"
            key={`${left.bits}:${right.bits}`}
            aria-label={`${left.name} and ${right.name}: ${allowed ? "enabled" : "disabled"}`}
            aria-pressed={allowed}
            onClick={() => onToggle(left.bits, right.bits, !allowed)}
            variant={allowed ? "default" : "outline"}
          >
            {allowed ? "ON" : "OFF"}
          </Button>
        );
      })}
    </>
  );
}

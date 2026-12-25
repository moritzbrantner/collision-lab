import { Button } from "@moritzbrantner/ui/components/stable/button";
import { cn } from "@moritzbrantner/ui/lib/cn";

const directions = [
  { key: "w", label: "Move forward", arrow: "↑", cell: "col-start-2" },
  { key: "a", label: "Move left", arrow: "←", cell: "col-start-1 row-start-2" },
  { key: "s", label: "Move backward", arrow: "↓", cell: "col-start-2 row-start-2" },
  { key: "d", label: "Move right", arrow: "→", cell: "col-start-3 row-start-2" },
] as const;

/** Holds W, A, S and D for a finger. Hidden on a wide screen that has a mouse. */
export function TouchPad({
  hold,
  className,
}: {
  hold(key: "w" | "a" | "s" | "d", active: boolean): void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Move"
      className={cn("grid grid-cols-3 gap-2 sm:pointer-fine:hidden", className)}
    >
      {directions.map(({ key, label, arrow, cell }) => (
        <Button
          key={key}
          size="sm"
          variant="outline"
          aria-label={label}
          className={cn("size-11 touch-none select-none", cell)}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            hold(key, true);
          }}
          onPointerUp={() => hold(key, false)}
          onPointerCancel={() => hold(key, false)}
        >
          {arrow}
        </Button>
      ))}
    </div>
  );
}

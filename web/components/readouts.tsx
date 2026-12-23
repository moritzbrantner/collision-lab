import { Checkbox } from "@moritzbrantner/ui/components/stable/checkbox";
import { Label } from "@moritzbrantner/ui/components/stable/label";
import { Slider } from "@moritzbrantner/ui/components/stable/slider";
import { useId } from "react";

/** One named value. Several of them read as a list. */
export function Metric({
  label,
  value,
  decimals = false,
}: {
  label: string;
  value: string | number | null;
  decimals?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 border-b border-border py-1.5">
      <dt className="text-xs leading-5 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-mono text-xs leading-5 text-foreground tabular-nums">
        {typeof value === "number"
          ? decimals
            ? value.toFixed(2)
            : value.toLocaleString("en-US")
          : value || "none"}
      </dd>
    </div>
  );
}

export function RangeControl({
  label,
  min,
  max,
  step,
  value,
  display,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** The value as text, with its unit. */
  display?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-2 text-xs">
      <span className="flex items-center justify-between gap-3">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-muted-foreground tabular-nums">
          {display ?? value.toFixed(2)}
        </span>
      </span>
      <Slider
        thumbAriaLabel={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([next]) => onChange(next ?? value)}
      />
    </div>
  );
}

export function CheckControl({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="-ml-3 flex items-center">
      <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)} />
      <Label htmlFor={id} className="min-h-10 flex-1 cursor-pointer text-xs">
        {label}
      </Label>
    </div>
  );
}

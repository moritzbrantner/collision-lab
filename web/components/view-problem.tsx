/** Kept apart from `Viewport`, so that pages that choose their renderer do not load three.js for it. */

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fills a view that cannot show its scene. */
export function ViewProblem({ title, help }: { title: string; help: string }) {
  return (
    <div
      role="alert"
      className="absolute inset-0 z-20 grid place-content-center gap-1 bg-background p-6 text-center text-sm leading-6"
    >
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-muted-foreground">{help}</p>
    </div>
  );
}

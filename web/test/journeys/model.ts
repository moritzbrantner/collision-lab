import { type SnapshotFrom, setup } from "xstate";

/**
 * What a visitor can do and what they must then see, written by hand. It imports
 * nothing from the site, so a wrong page cannot make its own expectation wrong.
 */

type Shown = {
  heading: string;
  /** Buttons that pause and continue a moving scene. */
  pause?: [pause: string, play: string];
  /** The page has a lesson with numbered steps. */
  lesson?: true;
  /** The page has the engine table, which speaks two languages here. */
  engine?: true;
  /** Pressed workload and the start of the last table row. */
  benchmark?: [pressed: string, ...last: string[]];
  tier?: string;
  seed?: string;
  analysis?: true;
};

const playground: Shown = {
  heading: "Find every collision with less work",
  pause: ["Pause", "Play"],
};
const lessons: Shown = { heading: "One collision decision at a time", engine: true };
const benchmarks = (...benchmark: [string, ...string[]]): Shown => ({
  heading: "What an answer costs",
  benchmark,
});
const renderers = (tier: string): Shown => ({ heading: "One scene in three renderers", tier });
const terrain = (seed: string): Shown => ({ heading: "Blue-noise terrain", seed });

/** Every address in the site. */
export const addresses: Record<string, Shown> = {
  "/": playground,
  "/#algorithms": playground,
  "/demo/": playground,
  "/explain/": lessons,
  "/explain/?physics-lang=de&physics-theme=system": lessons,
  "/explain/?physics-lang=en&physics-theme=system": lessons,
  "/convex/": { heading: "Do two convex shapes overlap?", lesson: true },
  "/scenarios/": { heading: "Collision detection in small games" },
  "/scenarios/zombie-arena/": { heading: "Zombie Arena", pause: ["Pause", "Resume"] },
  "/scenarios/zombie-arena-3d/": { heading: "Zombie Arena 3D" },
  "/scenarios/blue-noise-terrain/?seed=73": terrain("73"),
  "/scenarios/blue-noise-terrain/?seed=7": terrain("7"),
  "/analysis/": { heading: "How many tests each algorithm needs", analysis: true },
  "/benchmarks/": benchmarks("Crowded boxes", "24,000", "5,248", "287,988,000"),
  "/benchmarks/?workload=sparse": benchmarks("Scattered boxes", "24,000", "64", "287,988,000"),
  "/benchmarks/?workload=moving": benchmarks("Moving boxes", "10,125", "81,000", "8,081", "0"),
  "/benchmarks/?workload=paths": benchmarks("Path finding", "64", "641", "1,344", "640"),
  "/compute/": { heading: "Better algorithm or faster machine" },
  "/renderers/": renderers("1,000"),
  "/renderers/?renderer=three&objects=100": renderers("100"),
  "/algorithms/naive-broad-phase/": { heading: "Naive broad phase" },
  "/algorithms/uniform-grid/": { heading: "Uniform grid" },
  "/algorithms/octree/": { heading: "Octree" },
  "/algorithms/sweep-and-prune/": { heading: "Sweep and prune" },
  "/algorithms/static-bvh/": { heading: "Static BVH" },
  "/algorithms/dynamic-aabb-tree/": { heading: "Dynamic AABB tree" },
};

export type Event =
  /** A link in the page header, reachable from everywhere. */
  | { type: "OPEN"; link: string; to: string }
  /** A link inside a page. */
  | { type: "FOLLOW"; from: string; link: string; to: string }
  /** An address from a bookmark or a friend. */
  | { type: "ENTER"; to: string }
  | { type: "WORKLOAD"; button: string; to: string }
  | { type: "LANGUAGE"; value: "de" | "en" }
  | { type: "PAUSE" | "STEP" | "PLAY" | "NEXT" | "CLUSTER" | "RUN" | "TIER" | "SEED" }
  | { type: "BACK" | "FORWARD" | "RELOAD" };

const algorithm = (link: string, slug: string): Event => ({
  type: "FOLLOW",
  from: "/",
  link,
  to: `/algorithms/${slug}/`,
});
const scenario = (link: string, to: string): Event => ({
  type: "FOLLOW",
  from: "/scenarios/",
  link,
  to: `/scenarios/${to}`,
});

export const events: Event[] = [
  { type: "PAUSE" },
  { type: "STEP" },
  { type: "PLAY" },
  { type: "NEXT" },
  { type: "CLUSTER" },
  { type: "RUN" },
  { type: "TIER" },
  { type: "SEED" },
  { type: "LANGUAGE", value: "de" },
  { type: "LANGUAGE", value: "en" },
  { type: "WORKLOAD", button: "Crowded boxes", to: "/benchmarks/" },
  { type: "WORKLOAD", button: "Scattered boxes", to: "/benchmarks/?workload=sparse" },
  { type: "WORKLOAD", button: "Moving boxes", to: "/benchmarks/?workload=moving" },
  { type: "WORKLOAD", button: "Path finding", to: "/benchmarks/?workload=paths" },
  algorithm("Naive broad phase", "naive-broad-phase"),
  algorithm("Uniform grid", "uniform-grid"),
  algorithm("Octree", "octree"),
  algorithm("Sweep and prune", "sweep-and-prune"),
  algorithm("Static BVH", "static-bvh"),
  algorithm("Dynamic AABB tree", "dynamic-aabb-tree"),
  { type: "FOLLOW", from: "/algorithms/", link: "All algorithms", to: "/#algorithms" },
  scenario("Zombie Arena", "zombie-arena/"),
  scenario("Zombie Arena 3D", "zombie-arena-3d/"),
  scenario("Blue-noise terrain", "blue-noise-terrain/?seed=73"),
  {
    type: "FOLLOW",
    from: "/benchmarks/?workload=paths",
    link: "Watch it in the 3D arena",
    to: "/scenarios/zombie-arena-3d/",
  },
  { type: "OPEN", link: "Playground", to: "/" },
  { type: "OPEN", link: "Lessons", to: "/explain/" },
  { type: "OPEN", link: "Convex shapes", to: "/convex/" },
  { type: "OPEN", link: "Scenarios", to: "/scenarios/" },
  { type: "OPEN", link: "Work counts", to: "/analysis/" },
  { type: "OPEN", link: "Benchmarks", to: "/benchmarks/" },
  { type: "OPEN", link: "CPU and GPU", to: "/compute/" },
  { type: "OPEN", link: "Renderers", to: "/renderers/" },
  { type: "ENTER", to: "/demo/" },
  { type: "ENTER", to: "/benchmarks/?workload=moving" },
  { type: "ENTER", to: "/renderers/?renderer=three&objects=100" },
  { type: "ENTER", to: "/scenarios/blue-noise-terrain/?seed=7" },
  { type: "ENTER", to: "/explain/?physics-lang=de&physics-theme=system" },
  { type: "BACK" },
  { type: "FORWARD" },
  { type: "RELOAD" },
];

/** Longest history the model follows. */
export const depth = 4;

type Context = {
  history: string[];
  at: number;
  /** Something on the page was used: a scene paused, a lesson advanced, a workload run. */
  used: boolean;
  /** The language of the engine table. The browser remembers it. */
  language: "de" | "en";
};
const address = ({ history, at }: Context) => history[at]!;
const shown = (context: Context) => addresses[address(context)]!;
const page = (to: string) => to.split(/[?#]/)[0]!;

/** An address that names a language wins over the remembered one. */
const named = (to: string, language: Context["language"]) =>
  (/physics-lang=(de|en)/.exec(to)?.[1] as Context["language"] | undefined) ?? language;

/** What was used survives a change of query on the same page, except for a benchmark. */
function arrive(context: Context, at: number, loaded = false): Context {
  const to = context.history[at]!;
  const stays = !loaded && page(to) === page(address(context)) && page(to) !== "/benchmarks/";
  return { ...context, at, used: context.used && stays };
}

function visit(context: Context, to: string, loaded = false): Context {
  if (to === address(context)) return context;
  const history = [...context.history.slice(0, context.at + 1), to];
  return arrive({ ...context, history }, history.length - 1, loaded);
}

/** The page rewrites its own address without a new history entry. */
function rewrite(context: Context, to: string): Context {
  return { ...context, history: context.history.with(context.at, to) };
}

const site = setup({ types: { context: {} as Context, events: {} as Event } });
const move = (next: (context: Context, event: Event) => Context) =>
  site.assign(({ context, event }) => next(context, event));
const to = (event: Event) => ("to" in event ? event.to : "");
const roomFor = (context: Context, next: string) =>
  next === address(context) || context.at + 1 < depth;
const use = move((context) => ({ ...context, used: true }));

export const machine = site.createMachine({
  context: { history: ["/"], at: 0, used: false, language: "en" },
  on: {
    OPEN: {
      guard: ({ context, event }) => roomFor(context, event.to),
      actions: move((context, event) => visit(context, to(event))),
    },
    FOLLOW: {
      guard: ({ context, event }) => {
        const inside = event.from.includes("?")
          ? address(context) === event.from
          : event.from === "/algorithms/"
            ? address(context).startsWith(event.from)
            : page(address(context)) === event.from;
        return inside && roomFor(context, event.to);
      },
      actions: move((context, event) => visit(context, to(event))),
    },
    ENTER: {
      guard: ({ context, event }) => event.to !== address(context) && context.at + 1 < depth,
      actions: move((context, event) => visit(context, to(event), true)),
    },
    WORKLOAD: {
      guard: ({ context, event }) => !!shown(context).benchmark && roomFor(context, event.to),
      actions: move((context, event) => visit(context, to(event))),
    },
    LANGUAGE: {
      guard: ({ context, event }) =>
        !!shown(context).engine && event.value !== named(address(context), context.language),
      actions: move((context, event) => {
        const { value } = event as { value: Context["language"] };
        return {
          ...rewrite(context, `/explain/?physics-lang=${value}&physics-theme=system`),
          language: value,
        };
      }),
    },
    PAUSE: { guard: ({ context }) => !!shown(context).pause && !context.used, actions: use },
    STEP: {
      guard: ({ context }) => shown(context).pause?.[1] === "Play" && context.used,
      // XState only offers events that do something.
      actions: move((context) => ({ ...context })),
    },
    PLAY: {
      guard: ({ context }) => !!shown(context).pause && context.used,
      actions: move((context) => ({ ...context, used: false })),
    },
    NEXT: { guard: ({ context }) => !!shown(context).lesson && !context.used, actions: use },
    CLUSTER: { guard: ({ context }) => !!shown(context).analysis && !context.used, actions: use },
    RUN: {
      guard: ({ context }) =>
        !!shown(context).benchmark && !address(context).endsWith("paths") && !context.used,
      actions: use,
    },
    TIER: {
      guard: ({ context }) => shown(context).tier === "1,000",
      actions: move((context) => rewrite(context, "/renderers/?renderer=three&objects=100")),
    },
    SEED: {
      guard: ({ context }) => shown(context).seed === "73",
      actions: move((context) => rewrite(context, "/scenarios/blue-noise-terrain/?seed=7")),
    },
    BACK: {
      guard: ({ context }) => context.at > 0,
      actions: move((context) => arrive(context, context.at - 1)),
    },
    FORWARD: {
      guard: ({ context }) => context.at + 1 < context.history.length,
      actions: move((context) => arrive(context, context.at + 1)),
    },
    RELOAD: { actions: move((context) => arrive(context, context.at, true)) },
  },
});

export type State = SnapshotFrom<typeof machine>;
export const addressOf = (state: State) => address(state.context);
export const languageOf = ({ context }: State) => named(address(context), context.language);
/** What the visitor sees, without the history behind it. */
export const screenOf = (state: State) => {
  const language = shown(state.context).engine ? ` in ${languageOf(state)}` : "";
  return addressOf(state) + language + (state.context.used ? " used" : "");
};
/** The link leads to the page the visitor is on, without the query it has now. */
export const dropsQuery = ({ context }: State, to: string) =>
  address(context) !== to && page(address(context)) === page(to);

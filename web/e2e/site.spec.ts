import { expect, test, type Page } from "@playwright/test";

const pages = [
  ["", "Find every collision with less work"],
  ["demo/", "Find every collision with less work"],
  ["explain/", "One collision decision at a time"],
  ["convex/", "Do two convex shapes overlap?"],
  ["scenarios/", "Collision detection in small games"],
  ["scenarios/zombie-arena/", "Zombie Arena"],
  ["scenarios/zombie-arena-3d/", "Zombie Arena 3D"],
  ["scenarios/blue-noise-terrain/", "Blue-noise terrain"],
  ["analysis/", "How many tests each algorithm needs"],
  ["compute/", "Better algorithm or faster machine"],
  ["renderers/", "One scene in three renderers"],
  ["algorithms/naive-broad-phase/", "Naive broad phase"],
  ["algorithms/octree/", "Octree"],
] as const;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return errors;
}

for (const [path, heading] of pages) {
  test(`/${path} opens without errors and fits the screen`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path || "./");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByText(/^Loading/)).toHaveCount(0, { timeout: 20_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("the playground pauses, steps and shows the steps of the algorithm", async ({ page }) => {
  await page.goto("./");
  const frame = page.locator("dt", { hasText: /^Frame$/ }).locator("+ dd");
  await expect(frame).not.toHaveText(/^(0|none)$/, { timeout: 20_000 });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Uniform grid", { exact: true }).last()).toBeVisible();
  const paused = Number((await frame.textContent())?.replaceAll(",", ""));
  await page.getByRole("button", { name: "Simulation step" }).click();
  await expect(frame).toHaveText((paused + 1).toLocaleString("en-US"));
});

test("a paused scene says what each algorithm did", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("./");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Pause", exact: true }).click();
  await main.getByRole("button", { name: "Simulation step" }).click();
  const comparison = main.getByRole("region", { name: "The same frame with each algorithm" });
  await expect(comparison).toContainText("needs the fewest box tests");
  for (const [algorithm, words] of [
    ["Naive all-pairs", /Nothing is skipped here/],
    ["Uniform grid", /The yellow cell holds \d+ boxes/],
    ["Octree", /Only boxes in the same part are compared/],
    ["Sweep and prune", /The blue plane reaches the yellow box/],
    ["Static BVH", /(Each group is down to one box|The two groups|This is one group)/],
    ["Dynamic AABB tree", /moving boxes stayed inside their larger outer box/],
  ] as const) {
    await comparison.getByRole("button", { name: algorithm }).click();
    await expect(main.getByText(words).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("without WebGL only the view says so", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  const errors = watchErrors(page);
  await page.goto("./");
  const main = page.getByRole("main");
  await expect(main.getByRole("alert").first()).toContainText("cannot draw the 3D view");
  await main.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(main.getByText("The same frame with each algorithm")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the scene waits for a visitor who asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const main = page.getByRole("main");
  await expect(main.getByText(/your device asks for less motion/)).toBeVisible();
  await main.getByRole("button", { name: "Play", exact: true }).click();
  const frame = page.locator("dt", { hasText: /^Frame$/ }).locator("+ dd");
  await expect(frame).not.toHaveText("0");
});

test("a finger can scroll past a view that turns", async ({ page }) => {
  for (const path of ["./", "scenarios/blue-noise-terrain/"]) {
    await page.goto(path);
    await expect(page.locator("canvas").first()).toHaveCSS("touch-action", "pan-y");
  }
});

const early = [
  ["benchmarks/", "Moving boxes", "?workload=moving"],
  ["renderers/", "100", "?renderer=three&objects=100"],
] as const;
for (const [address, name, query] of early) {
  test(`a choice made before the scripts arrive is kept: ${name}`, async ({ page }) => {
    // As on a slow connection, the page is only its HTML until its scripts are let through.
    let deliver = () => {};
    const late = new Promise<void>((resolve) => (deliver = resolve));
    await page.route(/\.js$/, async (route) => {
      await late;
      await route.continue();
    });
    await page.goto(address, { waitUntil: "commit" });
    const control = page.getByRole("main").getByRole("button", { name, exact: true });
    // The visitor chooses at once. The control may make them wait for the scripts, but not forget.
    const chosen = control.click();
    await Promise.race([chosen, expect(control).toBeDisabled()]);
    deliver();
    await chosen;
    await expect(page).toHaveURL((url) => url.search === query);
    await expect(control).toHaveAttribute("aria-pressed", "true");
  });
}

test("the lessons can be walked through in order", async ({ page }) => {
  await page.goto("explain/#capsules");
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Next: In a physics engine →" }).click();
  await expect(page).toHaveURL(/#physics-engine$/);
  await main.getByRole("link", { name: "Next: Convex shapes →" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Do two convex shapes overlap?");
  await expect(main.getByText("Lesson 11 of 11")).toBeVisible();
  await main.getByRole("link", { name: "← In a physics engine" }).click();
  await expect(page.getByRole("heading", { name: "10. In a physics engine" })).toBeInViewport();
});

test("the theme choice survives a page change and a reload", async ({ page }) => {
  await page.goto("explain/");
  const colorMode = page.getByRole("switch", { name: "Color mode" });
  const before = await page.locator("html").evaluate((html) => html.classList.contains("dark"));
  await colorMode.click();
  const dark = page.locator("html.dark");
  await expect(dark).toHaveCount(before ? 0 : 1);
  await page.getByRole("link", { name: "Scenarios" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Collision detection in small games",
  );
  await expect(dark).toHaveCount(before ? 0 : 1);
  await page.reload();
  await expect(dark).toHaveCount(before ? 0 : 1);
});

test("a slow computer can leave the playground while it plays", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("main").getByRole("button", { name: "Pause" })).toBeVisible();
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "Benchmarks", exact: true }).first().click();
  await expect(page).toHaveURL(/\/benchmarks\/$/, { timeout: 15_000 });
});

test("a benchmark chart reads out the numbers of the table", async ({ page }) => {
  await page.goto("benchmarks/");
  const largest = page.getByRole("row").last().locator("td");
  // The columns of the table: objects, overlaps, naive, grid, octree, sweep, two trees.
  for (const [name, columns] of [
    ["Without a tree", [2, 3, 5]],
    ["With a tree", [2, 4, 6, 7]],
  ] as const) {
    const chart = page.getByRole("region", { name });
    const legend = chart.locator("figcaption");
    await expect(chart.locator("polyline")).toHaveCount(columns.length);
    for (const line of await chart.locator("polyline").all()) {
      await expect(line).not.toHaveCSS("stroke", "none");
    }
    await chart.getByRole("slider").press("Home");
    await expect(legend).toContainText("Objects 375");
    await chart.getByRole("slider").press("End");
    await expect(legend).toContainText("Objects 24,000");
    for (const column of columns) {
      await expect(legend).toContainText(await largest.nth(column).innerText());
    }
  }
});

import { expect, test, type Page } from "@playwright/test";
import { transition } from "xstate";

import {
  type Event,
  type State,
  addressOf,
  addresses,
  languageOf,
  machine,
} from "../test/journeys/model";
import { name, planJourneys, start } from "../test/journeys/plan";

const { journeys } = planJourneys();
const base = process.env.GITHUB_ACTIONS === "true" ? "/collision-lab" : "";
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, label: string) =>
  main(page).getByRole("button", { name: label, exact: true }).first();
const frame = (page: Page) =>
  main(page)
    .locator("dt", { hasText: /^Frame$/ })
    .locator("+ dd");
const engine = (page: Page) => page.getByTestId("physics-engine-capabilities");

async function frameNumber(page: Page) {
  await expect(frame(page)).toHaveText(/^[\d,]+$/);
  return Number((await frame(page).innerText()).replaceAll(",", ""));
}

async function act(page: Page, event: Event, state: State) {
  switch (event.type) {
    case "OPEN": {
      const menu = page.getByRole("button", { name: "Menu" });
      if (await menu.isVisible()) await menu.click();
      return page.getByRole("link", { name: event.link, exact: true }).first().click();
    }
    case "FOLLOW": {
      const card = main(page)
        .getByRole("link")
        .filter({ has: page.getByRole("heading", { name: event.link, exact: true }) });
      const text = main(page).getByRole("link", { name: event.link, exact: true });
      return card.or(text).click();
    }
    case "ENTER":
      return page.goto(`.${event.to}`);
    case "WORKLOAD":
      return button(page, event.button).click();
    case "LANGUAGE":
      return engine(page).getByRole("combobox").first().selectOption(event.value);
    case "PAUSE":
      return button(page, addresses[addressOf(state)]!.pause![0]).click();
    case "PLAY":
      return button(page, addresses[addressOf(state)]!.pause![1]).click();
    case "STEP": {
      const before = await frameNumber(page);
      await button(page, "Simulation step").click();
      return expect(frame(page)).toHaveText((before + 1).toLocaleString("en-US"));
    }
    case "NEXT":
      return button(page, "Next →").click();
    case "CLUSTER":
      return page.getByRole("combobox", { name: "Scene distribution" }).selectOption("clustered");
    case "RUN":
      return button(page, "Run in this browser").click();
    case "TIER":
      return button(page, "100").click();
    case "SEED":
      await page.getByRole("spinbutton", { name: "Terrain seed" }).fill("7");
      return button(page, "Generate").click();
    case "BACK":
      return page.goBack();
    case "FORWARD":
      return page.goForward();
    case "RELOAD":
      return page.reload();
  }
}

/** Before React runs, a page shows its text but does not answer to clicks or to Back. */
async function awake(page: Page) {
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

async function expectState(page: Page, state: State) {
  const address = addressOf(state);
  const shown = addresses[address]!;
  const { used } = state.context;
  await expect(page).toHaveURL(
    ({ pathname, search, hash }) => pathname + search + hash === base + address,
    { timeout: 20_000 },
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(shown.heading);
  await awake(page);
  if (shown.pause) await expect(button(page, shown.pause[used ? 1 : 0])).toBeVisible();
  if (shown.lesson) {
    await expect(button(page, "← Previous")).toBeEnabled({ enabled: used });
  }
  if (shown.engine) await expect(engine(page)).toHaveAttribute("lang", languageOf(state));
  if (shown.tier) {
    await expect(main(page).getByRole("button", { name: shown.tier, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
  if (shown.seed) {
    await expect(page.getByRole("spinbutton", { name: "Terrain seed" })).toHaveValue(shown.seed);
  }
  if (shown.analysis) {
    // The same scenes give these counts in the native command line program.
    const last = main(page).getByRole("table").first().getByRole("row").last();
    await expect(last.getByRole("cell").first()).toHaveText("1,000", { timeout: 20_000 });
    await expect(last).toContainText(used ? "28,157" : "480");
  }
  if (shown.benchmark) {
    const [pressed, ...cells] = shown.benchmark;
    await expect(main(page).locator('[aria-pressed="true"]')).toHaveText(pressed);
    const last = main(page).getByRole("row").last().getByRole("cell");
    for (const [index, text] of cells.entries()) {
      await expect(last.nth(index)).toHaveText(
        used ? new RegExp(`^${text}([\\d,.]+ ms)?$`) : text,
        { timeout: 20_000 },
      );
    }
    if (used) await expect(main(page).getByRole("status")).toHaveText("Every count matches.");
  }
}

test.describe.configure({ mode: "parallel", timeout: 120_000 });

for (const [index, journey] of journeys.entries()) {
  test(`journey ${index + 1} of ${journeys.length}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto("./");
    let state: State = start;
    await expectState(page, state);
    for (const event of journey) {
      const before = state;
      state = transition(machine, state, event)[0];
      await test.step(name(event), async () => {
        await act(page, event, before);
        await expectState(page, state);
      });
    }
    expect(problems).toEqual([]);
  });
}

test("a broken link shows the default instead of failing", async ({ page }) => {
  await page.goto("benchmarks/?workload=nope");
  await expect(main(page).locator('[aria-pressed="true"]')).toHaveText("Crowded boxes");
  await page.goto("renderers/?renderer=nope&objects=nope");
  await expect(button(page, "1,000")).toHaveAttribute("aria-pressed", "true");
  await page.goto("scenarios/blue-noise-terrain/?seed=nope");
  await expect(page.getByRole("spinbutton", { name: "Terrain seed" })).toHaveValue("73");
});

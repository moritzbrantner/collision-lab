import { expect, test } from "@playwright/test";

test("compute lesson measures CPU scenes without WebGPU", async ({ page }) => {
  // The dev server compiles the page on first use.
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    delete (Navigator.prototype as { gpu?: unknown }).gpu;
  });
  await page.goto("compute/");

  await expect(page.getByText("WebGPU is not available in this browser.").first()).toBeVisible();
  const measuredScene = page.getByRole("cell", { name: "1,000", exact: true }).first();
  await expect(measuredScene).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/unknown algorithm/)).toHaveCount(0);

  const table = page.getByRole("table").first();
  await expect(table.getByRole("row")).toHaveCount(7, { timeout: 40_000 });
  const chart = page.getByRole("figure");
  const [, naive, , grid] = await table.getByRole("row").last().getByRole("cell").allInnerTexts();
  await expect(chart.locator("figcaption")).toHaveText(
    `Objects 5,000CPU/WASM naive ${naive}WebGPU naive no valueCPU/WASM grid ${grid}WebGPU grid no value`,
  );
  const points = await chart.locator("polyline").evaluateAll((lines) =>
    lines.map((line) => ({
      stroke: getComputedStyle(line).stroke,
      count: line.getAttribute("points")!.split(" ").filter(Boolean).length,
    })),
  );
  expect(points.map(({ count }) => count)).toEqual([6, 0, 6, 0]);
  expect(points.map(({ stroke }) => stroke)).not.toContain("none");
  await chart.getByRole("slider", { name: "Objects" }).press("Home");
  await expect(chart.locator("figcaption")).toContainText("Objects 100");
});

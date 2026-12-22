import { expect, test } from "@playwright/test";

test("compute lesson measures CPU scenes without WebGPU", async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { gpu?: unknown }).gpu;
  });
  await page.goto("/compute/");

  await expect(page.getByText("WebGPU is not available in this browser.").first()).toBeVisible();
  const measuredScene = page.getByRole("cell", { name: "1,000", exact: true }).first();
  await expect(measuredScene).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/unknown algorithm/)).toHaveCount(0);
});

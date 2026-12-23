import { expect, test } from "@playwright/test";

test("closest-point primitive lesson switches Rust-backed relations", async ({ page }) => {
  await page.goto("explain/");

  const lesson = page.locator("#capsules");

  await expect(lesson.getByText("Closest distance", { exact: true })).toBeVisible();
  await expect(lesson.getByText("Signed separation", { exact: true })).toBeVisible();

  await lesson.getByRole("button", { name: "Sphere ↔ capsule" }).click();
  await expect(lesson.getByText("Capsule parameter t", { exact: true })).toBeVisible();

  await lesson.getByRole("button", { name: "Capsule ↔ capsule" }).click();
  await expect(lesson.getByText("Left parameter t", { exact: true })).toBeVisible();
  await expect(lesson.getByText("Right parameter u", { exact: true })).toBeVisible();

  await lesson.getByLabel("Rotate B").press("End");
  await expect(lesson.getByText("Right parameter u", { exact: true })).toBeVisible();
  await expect(
    lesson.getByText("Closest-point solving and overlap semantics remain in `geometry-kernels`."),
  ).toBeVisible();
});

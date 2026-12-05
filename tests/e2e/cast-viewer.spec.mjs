import { test, expect } from "./fixtures.mjs";

test("the five studio portraits can be posed without starting an episode", async ({ page }) => {
  const errors = [], writes = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", r => { if (r.method() !== "GET") writes.push(r.url()); });
  await page.goto("/cast.html#kevin");
  await expect(page.locator("h1")).toHaveText("Kevin O’Leary");
  for (const name of ["barbara", "lori", "daymond", "mark"]) {
    const actor = page.locator(`[data-actor=${name}]`);
    await actor.click();
    await expect(actor).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("h1")).toHaveText(await actor.textContent());
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Speak" }).click();
  await page.locator("#angle").click();
  await expect(page.locator("#angle")).toHaveText("Front");
  await expect(page.locator("#portrait canvas")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(errors).toEqual([]);
  expect(writes).toEqual([]);
});

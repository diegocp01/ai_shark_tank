import { expect, test } from "./fixtures.mjs";

test("the cast viewer uses the episode meshes for faces, seated and standing views", async ({page}) => {
  const posts = [], errors = [], files = new Set();
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (req.method() === "POST") posts.push(path);
    if (path.startsWith("/models/")) files.add(path);
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/cast.html");
  await expect(page.locator("#status")).toBeEmpty({timeout:20000});
  await expect(page.locator("#portrait canvas")).toHaveCount(1);
  await expect(page.locator("button[data-actor]")).toHaveCount(5);
  expect(files.has("/models/cast/tailored.glb")).toBe(true);
  expect(files.has("/models/cast/lineup.png")).toBe(true);
  const byName = name => page.getByRole("button", {name, exact:true});
  await byName("Seated").click();
  await byName("Speak").click();
  await expect(byName("Speak")).toHaveAttribute("aria-pressed","true");
  await byName("Profile").click();
  await expect(page.locator("#angle")).toHaveText("Front");
  await byName("Reset view").click();
  await expect(page.locator("#angle")).toHaveText("Profile");
  await byName("Hands").click();
  await expect(page.locator("main")).toHaveAttribute("data-frame","hands");
  await expect(page.getByRole("group",{name:"Expression"})).toBeHidden();
  await byName("Ask").click();
  const image=()=>page.locator("#portrait canvas").screenshot();
  await expect(page).toHaveURL(/frame=hands&gesture=question#lineup$/);
  const question=await image();
  await byName("Offer").click();
  await expect(byName("Offer")).toHaveAttribute("aria-pressed","true");
  await expect(page).toHaveURL(/frame=hands&gesture=offer#lineup$/);
  expect((await image()).equals(question),"the gesture is preserved at the camera cut").toBe(false);
  await byName("Rest").click();
  await byName("Full body").click();
  await expect(page.locator("main")).toHaveAttribute("data-frame", "standing");
  await page.locator('[data-actor="lori"]').click();
  await expect(page.locator("main")).toHaveAttribute("data-layout", "solo");
  await expect(page.getByRole("heading")).toHaveText("Lori Greiner");
  await expect(page).toHaveURL(/#lori$/);
  await byName("Smile").click();
  await byName("All five").click();
  await expect(page.locator("main")).toHaveAttribute("data-layout", "lineup");
  await page.setViewportSize({width:320, height:568});
  await byName("Hands").click();
  await expect(byName("Offer")).toBeInViewport({ratio:.99});
  await byName("Face").click();
  await expect(page.locator("#portrait canvas")).toBeInViewport({ratio:.99});
  for (const actor of await page.locator("button[data-actor]").all()) {
    await expect(actor).toBeInViewport({ratio:.98});
  }
  await expect(page.locator("#angle")).toBeInViewport({ratio:.98});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
});

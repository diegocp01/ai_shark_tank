import { expect, test } from "./fixtures.mjs";

test("high quality keeps the current cast when following portrait links in the same tab", async ({page}) => {
  const models = new Set();
  page.on("request",req => {
    const path = new URL(req.url()).pathname;
    if(path.startsWith("/models/")) models.add(path);
  });
  const view="/cast.html?quality=high&angle=-45&expression=smile";
  await page.goto(view+"#kevin");
  const title=page.getByRole("heading");
  await expect(title).toHaveText("Kevin O’Leary",{timeout:20000});
  await expect(page.getByRole("button",{name:"Hands"})).toBeVisible();
  await page.goto(view+"#mark");
  await expect(title).toHaveText("Mark Cuban");
  await expect(page.locator("#quarter")).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("button",{name:"Smile"})).toHaveAttribute("aria-pressed","true");
  await page.goBack();
  await expect(title).toHaveText("Kevin O’Leary");
  expect(models.has("/models/cast/lineup.png")).toBe(true);
  expect([...models].filter(path=>path.endsWith("-rigged.glb"))).toEqual([]);
  await page.goto("/cast.html?archive=blender#kevin");
  await expect(page.locator("header")).toContainText("Blender archive");
  await expect(page.locator("#status")).toBeEmpty({timeout:20000});
  expect(models.has("/models/kevin/kevin-rigged.glb")).toBe(true);
});

test("the cast viewer uses the episode meshes for faces, seated and standing views", async ({page}) => {
  const posts = [], errors = [], files = new Set();
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (req.method() === "POST") posts.push(path);
    if (path.startsWith("/models/")) files.add(path);
  });
  page.on("pageerror", error => errors.push(error.message));
  // A failed WebGL program can leave the controls interactive while an
  // entire garment disappears. Three reports this on the console.
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text().slice(0, 600));
  });
  await page.goto("/cast.html");
  await expect(page.locator("#status")).toBeEmpty({timeout:20000});
  await expect(page.locator("#portrait canvas")).toHaveCount(1);
  await expect(page.locator("button[data-actor]")).toHaveCount(5);
  expect(files.has("/models/cast/tailored.glb")).toBe(true);
  expect(files.has("/models/cast/lineup.png")).toBe(true);
  const byName = name => page.getByRole("button", {name, exact:true});
  await byName('45°').click();
  await expect(byName('45°')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-actor="daymond"]').click();
  await expect(page).toHaveURL(/angle=45#daymond$/);
  await byName('Speak').click();
  await page.reload();
  await expect(page.locator('#status')).toBeEmpty({timeout:20000});
  await expect(byName('45°')).toHaveAttribute('aria-pressed','true');
  await expect(byName('Speak')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('heading')).toHaveText('Daymond John');
  await byName('All five').click();
  await expect(page.locator('main')).toHaveAttribute('data-layout','lineup');
  await expect(byName('45°')).toHaveAttribute('aria-pressed','true');
  await byName("Seated").click();
  await byName("Speak").click();
  await expect(byName("Speak")).toHaveAttribute("aria-pressed","true");
  await byName("Profile").click();
  expect(new URL(page.url()).searchParams.get("angle")).toBe("90");
  await expect(page.locator("#angle")).toHaveText("Front");
  await byName("Reset view").click();
  expect(new URL(page.url()).searchParams.has("angle")).toBe(false);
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

test("turning through either shoulder keeps the grip visible between the navy sleeves", async ({page}) => {
  for (const angle of [90, 131, -90]) {
    await page.goto("/cast.html?frame=deal&detail=grip&pitch=barklight&angle="+angle+"#mark");
    await expect(page.locator("#status")).toBeEmpty({timeout:20000});
    const canvas = page.locator("#portrait canvas");
    const {x,y,width,height} = await canvas.boundingBox();
    // Sample a small patch of the actual shot. The resting arm, the
    // reaching elbow and the back of the jacket can each block this
    // sightline, even though the hands stay at the correct 3D point.
    const side = Math.floor(Math.min(width, height)*.16);
    const clip = {x:x+(width-side)/2, y:y+.45*height-side/2, width:side, height:side};
    const shot = await page.screenshot({clip});
    const coverage = await page.evaluate(async png => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"}));
      const ctx = new OffscreenCanvas(bitmap.width,bitmap.height).getContext("2d");
      ctx.drawImage(bitmap,0,0);
      const {data} = ctx.getImageData(0,0,bitmap.width,bitmap.height);
      let warm = 0;
      for(let i=0;i<data.length;i+=4) {
        if (data[i]>85 && data[i]>1.18*data[i+2] && data[i]>1.04*data[i+1]) warm++;
      }
      return warm*4/data.length;
    }, shot.toString("base64"));
    expect(coverage,"hands in the centre at "+angle+" degrees").toBeGreaterThan(.75);
  }
});

test("a deal opens with Mark first, changes partners, replays and releases the actors for other poses", async ({page}) => {
  const requests = [], errors = [];
  page.on("request", r => { if (r.method() !== "GET") requests.push(r.method()+" "+new URL(r.url()).pathname); });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0,360)); });
  const button = name => page.getByRole("button", {name,exact:true});
  const image = () => page.locator("#portrait canvas").screenshot();
  const ready = () => expect(page.locator("#status")).toBeEmpty({timeout:20000});
  // Loading Mark's writing hand before a founder used to leave the
  // second right hand with no skin weights and abort the first render.
  await page.goto("/cast.html?frame=deal#mark");
  await ready();
  await expect(page.getByRole("heading")).toHaveText("Mark Cuban");
  await expect(button("Pair")).toHaveAttribute("aria-pressed","true");
  const pair = await image();
  await button("Grip").click();
  const close = await image();
  expect(close.equals(pair),"the close-up changes the framing").toBe(false);
  await button("Reverse").click();
  expect((await image()).equals(close),"opposite thumb is visible").toBe(false);
  await button("Reset view").click();
  const timeline = page.getByRole("slider", {name:"Handshake position"});
  await expect(timeline).toHaveValue("0.74");
  await timeline.press("End");
  await expect(timeline).toHaveValue("2.5");
  const released = await image();
  expect(released.equals(close),"the open hands leave the clasp").toBe(false);
  await timeline.fill("0.74");
  await expect(button("Resume handshake")).toBeVisible();
  expect((await image()).equals(released),"seeking backwards restores the clasp").toBe(false);
  await timeline.press("ArrowLeft");
  await expect(timeline).toHaveValue("0.73");
  await button("Pair").click();
  await expect(timeline).toHaveValue("0.73");
  await button("Grip").click();
  expect(new URL(page.url()).searchParams.get("at")).toBe("0.73");
  await page.reload();
  await ready();
  await expect(timeline).toHaveValue("0.73");
  await expect(button("Resume handshake")).toBeVisible();
  await timeline.press("Home");
  await expect(timeline).toHaveValue("0");
  await button("Reset view").click();
  await expect(timeline).toHaveValue("0.74");
  expect(new URL(page.url()).searchParams.has("at")).toBe(false);
  await button("Replay handshake").click();
  await button("Pause handshake").click();
  await button("Resume handshake").click();
  await expect(button("Replay handshake")).toBeVisible({timeout:18000});
  await button("Reset view").click();
  await page.getByRole("combobox",{name:"Founder"}).selectOption({label:"Priya"});
  await ready();
  await page.locator("[data-actor=lori]").click();
  await ready();
  await button("45°").click();
  expect(new URL(page.url()).searchParams.get("detail")).toBe("grip");
  expect(new URL(page.url()).searchParams.get("pitch")).not.toBe("barklight");
  await page.reload();
  await ready();
  await expect(page.getByRole("heading")).toHaveText("Lori Greiner");
  await expect(page.locator("#founder option:checked")).toHaveText("Priya");
  await expect(button("Grip")).toHaveAttribute("aria-pressed","true");
  await expect(button("45°")).toHaveAttribute("aria-pressed","true");
  await page.setViewportSize({width:320,height:568});
  await expect(timeline).toBeInViewport({ratio:.98});
  await timeline.click({position:{x:130,y:15}});
  await expect(button("Resume handshake")).toBeVisible();
  const seconds = Number(await timeline.inputValue());
  expect(seconds).toBeGreaterThan(.9);
  expect(seconds).toBeLessThan(1.3);
  await button("Reset view").click();
  for (const name of ["Deal","Pair","Grip","Replay handshake","Reverse","Reset view"]) {
    await expect(button(name)).toBeInViewport({ratio:.98});
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button("Face").click();
  await expect(page.locator("main")).toHaveAttribute("data-frame","portrait");
  await expect(page.locator("#partner")).toBeHidden();
  await expect(page.locator("#deal-time")).toBeHidden();
  expect(new URL(page.url()).searchParams.has("at")).toBe(false);
  expect(new URL(page.url()).searchParams.has("detail")).toBe(false);
  await button("All five").click();
  await expect(page.locator("main")).toHaveAttribute("data-layout","lineup");
  await button("Deal").click();
  await expect(page.getByRole("heading")).toHaveText("Mark Cuban");
  await button("All five").click();
  await expect(page.locator("main")).toHaveAttribute("data-frame","portrait");
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

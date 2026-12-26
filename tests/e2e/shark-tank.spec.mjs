import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures.mjs";

// Every episode is deterministic, so these assertions are exact: the same pitch
// and seed always produce the same lines, offers, and verdict.

const FAST = "speed=40";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ai-shark-tank:voice", "false"));
});

async function enterTheTank(page) {
  await page.getByRole("button", { name: "Watch episode", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-view", "show");
}

async function waitForVerdict(page) {
  const dialog = page.locator("dialog.end-card");
  await expect(page.locator("body")).toHaveAttribute("data-playback", "finished", { timeout: 40_000 });
  if (!await dialog.isVisible()) {
    // Keyboard activation also verifies access while the transport is hidden.
    await page.getByRole("button", { name: "Show verdict" }).press("Enter");
  }
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("title screen", () => {
  test("shows the lineup without allocating the 3D studio", async ({ page }, testInfo) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "AI Shark Tank" })).toBeVisible();
    await expect(page.locator(".stage canvas")).toHaveCount(0);
    await expect(page.locator(".stage")).toHaveAttribute("data-mood", "lobby");
    await expect(page.locator('#lobby .start-modes button')).toHaveCount(3);
    await expect(page.getByRole('button', {name:'Watch episode', exact:true})).toBeEnabled();
    await expect(page.getByRole('button', {name:'API', exact:true})).toBeDisabled();
    await expect(page.locator('#lobby input:visible, #lobby textarea:visible, #lobby select:visible')).toHaveCount(0);
    await expect(page.locator('.cast-row')).toHaveCount(6);
    await expect(page.locator('[data-actor="rex"]')).toContainText('Kevin O’Leary');
    await expect(page.locator('[data-actor="rex"]')).toContainText('GPT-6.2 Sol');
    await expect(page.locator('[data-actor="luna"]')).toContainText('Claude Opus 5.5');

    // No dashboard chrome: the show itself has no panels.
    await expect(page.locator(".player")).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath("title.png") });
    await page.getByText("The API cast", { exact: true }).click();
    await expect(page.locator('[data-actor="rex"]')).toBeVisible();
  });

  test("full quality uses the same compact cast during playback", async ({page}) => {
    const assets = [];
    page.on("request", request => { if (request.url().includes("/models/")) assets.push(request.url()); });
    await page.goto("/?quality=high");
    await page.locator("#test-button").click();
    await expect(page.locator("#stage")).toHaveAttribute("data-quality","high");
    await expect(page.locator("#stage canvas")).toBeVisible();
    for (const file of ["lineup.png", "founders.png", "tailored.glb"]) {
      await expect.poll(() => assets.some(url => url.endsWith("/models/cast/" + file))).toBe(true);
    }
    expect(assets.some(url => url.endsWith("-rigged.glb"))).toBe(false);
    expect(assets.some(url => /\/(oval|broad)\.glb$/.test(url))).toBe(false);
  });

  test("Surprise me and pitch selection prepare a scripted Test without starting a show", async ({ page }) => {
    const posts = [];
    page.on("request", request => {
      if (request.method() === "POST") posts.push(request.postDataJSON());
    });
    await page.goto("/?quality=low");
    await expect(page.locator("#tonight-title")).toContainText("Barklight Labs");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page.locator("#tonight-title")).not.toContainText("Barklight Labs");
    await page.getByText("Episodes", { exact: true }).click();
    await page.getByRole("radio", { name: /LedgerLoop/ }).click();
    await page.getByLabel("Replay seed").fill("7");
    expect(posts).toEqual([]);
    await enterTheTank(page);
    expect(posts).toEqual([{ mode: "test", pitchId: "ledgerloop", seed: 7 }]);
    await expect(page.locator("#stage")).toHaveAttribute("data-pitch", "ledgerloop");
    await expect(page.locator("#stage")).toHaveAttribute("data-deck-slides", "4");
  });

  test("a custom idea and random seed create a reproducible scripted link", async ({ page }) => {
    const idea = "A rental service for picnic baskets";
    await page.goto("/?quality=low");
    await page.getByText("Episodes", { exact: true }).click();
    await page.getByLabel("Pitch your own idea").fill(idea);
    await page.getByRole("button", { name: "Pick a random seed" }).click();
    const seed = Number(await page.getByLabel("Replay seed").inputValue());
    expect(seed).toBeGreaterThan(1);
    const generated = page.waitForRequest(r => r.url().endsWith("/api/episodes"));
    await page.getByLabel("Pitch your own idea").press("Enter");
    expect((await generated).postDataJSON()).toEqual({ mode: "test", idea, seed });
    await expect(page.locator("body")).toHaveAttribute("data-view", "show");
    await page.reload();
    await expect(page.locator("#tonight-detail")).toHaveText(idea);
    await expect(page.getByLabel("Replay seed")).toHaveValue(String(seed));
  });

  test("API URLs cannot start paid generation automatically", async ({ page }) => {
    const posts=[];page.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
    await page.goto('/?mode=api&pitch=barklight&autoplay=1');
    await expect(page.locator('body')).toHaveClass(/is-ready/);
    await expect(page.locator('body')).toHaveAttribute('data-view','lobby');
    expect(posts).toEqual([]);
  });
});

test.describe("full episode", () => {
  test("Barklight seed 1 plays from the entrance to a handshake with Mark Cuban", async ({ page }, testInfo) => {
    await page.goto(`/?${FAST}`);
    await enterTheTank(page);

    await expect(page).toHaveURL(/pitch=barklight&seed=1/);
    await expect(page.locator(".title-screen")).toBeHidden();
    await expect(page.locator(".onair")).toHaveCount(0);

    const dialog = await waitForVerdict(page);
    await page.screenshot({ path: testInfo.outputPath("barklight-verdict.png") });

    await expect(dialog.locator(".slate-stamp")).toHaveText("Deal");
    await expect(dialog.locator("h2")).toHaveText("Mark Cuban invests in Barklight Labs");
    await expect(dialog.locator(".slate-terms")).toHaveText("$500,000 for 9.5%");
    await expect(dialog.locator(".slate-note")).toHaveText("16% below the asking valuation of $6.25M.");
    await expect(dialog.locator(".slate-facts")).toContainText("Feasibility 44%");

    await dialog.getByRole("button", { name: "Close verdict" }).click();
    await expect(page.locator(".stage")).toHaveAttribute("data-shot", "profile");
    await expect(page.locator(".stage")).toHaveAttribute("data-founder", "standing");
    await expect(page.locator(".lower-third")).toContainText("Deal · Mark Cuban");
    await expect(page.locator("#progress")).toHaveAttribute("aria-valuetext", "Line 25 of 25");
    await expect(page.locator("#transcript li")).toHaveCount(25);
    await expect(page.locator("#transcript li").last()).toContainText("Barklight Labs leaves the tank with $500,000 for 9.5% from Mark Cuban.");
  });

  test("the end slate downloads a markdown feasibility report", async ({ page }) => {
    await page.goto(`/?pitch=ledgerloop&seed=7&${FAST}&autoplay=1`);
    const dialog = await waitForVerdict(page);

    await expect(dialog.locator(".slate-stamp")).toHaveText("Multi-shark deal");
    await expect(dialog.locator("h2")).toHaveText("Daymond John and Kevin O’Leary invest in LedgerLoop");

    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download report" }).click()]);
    const content = await readFile(await download.path(), "utf8");

    expect(download.suggestedFilename()).toBe("ledgerloop-feasibility-report.md");
    expect(content).toContain("# LedgerLoop: AI Shark Tank Feasibility Report");
    expect(content).toContain("**Final terms:** $300,000 for 13.5%");
    expect(content).toContain("## All-Time Shark Tank Stats");
    await expect(page.locator("#toast")).toHaveText("Downloaded ledgerloop-feasibility-report.md");
  });

  test("Sproutsy seed 1 ends with every shark out and the founder walking off", async ({ page }) => {
    await page.goto(`/?pitch=sproutsy&seed=1&${FAST}&autoplay=1`);
    const dialog = await waitForVerdict(page);

    await expect(dialog.locator(".slate-stamp")).toHaveText("No deal");
    await expect(dialog.locator("h2")).toHaveText("Sproutsy leaves without a deal");
    await expect(dialog.locator(".slate-note")).toHaveText("Every shark went out.");
    await expect(dialog.locator(".slate-facts")).toContainText("Good business? No");
    await expect(page.locator(".stage")).toHaveAttribute("data-founder", /exit|offstage/);
  });

  test("skipping to a no-deal verdict leaves the portrait panel clear", async ({page}) => {
    await page.setViewportSize({width:320,height:568});
    await page.addInitScript(() => {
      localStorage.setItem("ai-shark-tank:mutedCaptions", "true");
      localStorage.setItem("ai-shark-tank:graphics", "true");
    });
    await page.goto("/?pitch=sproutsy&seed=1&quality=low");
    await enterTheTank(page);
    await page.getByRole("button", {name:"Skip to verdict"}).click();
    await page.getByRole("button", {name:"Close verdict"}).click();
    await expect(page.locator("#stage")).toHaveAttribute("data-shot","panel");
    await expect(page.locator("#lower-third")).toContainText("No deal");
    await expect(page.locator("#caption")).toBeVisible();
    for (const [width,height] of [[320,568],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.mouse.move(40,100);
      await expect.poll(async () => {
        const [terms,result,caption,player] = await Promise.all(
          ["#lower-third","#results","#caption","#transport"].map(id=>page.locator(id).boundingBox()));
        return terms.y > height * .6 && caption.y + caption.height < terms.y &&
          terms.x + terms.width < result.x && terms.y + terms.height < player.y;
      }).toBe(true);
    }
  });

  test("Test starts with one click and returns to the start options", async ({ page }) => {
    await page.goto(`/?${FAST}`);
    const generated=page.waitForRequest(r=>r.url().endsWith('/api/episodes'));
    await enterTheTank(page);
    expect((await generated).postDataJSON()).toEqual({mode:'test'});
    await expect(page).toHaveURL(/mode=test&pitch=barklight&seed=1/);
    const dialog=await waitForVerdict(page);
    await dialog.getByRole('button',{name:'Next pitch'}).click();
    await expect(page.locator('body')).toHaveAttribute('data-view','lobby');
    await expect(page.locator('#lobby .start-modes button')).toHaveCount(3);
  });
});

test.describe("playback", () => {
  test("pause, next line, skip to verdict, and watch again", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ai-shark-tank:mutedCaptions", "false"));
    await page.goto("/?pitch=odd-sox&seed=1");
    await enterTheTank(page);

    await page.keyboard.press("Space");
    await expect(page.locator("body")).toHaveAttribute("data-playback", "paused");
    await expect(page.locator(".player")).toBeVisible();
    const progress = page.locator("#progress");
    await expect(progress).toHaveAttribute("aria-valuetext", "Line 0 of 26");

    await page.getByRole("button", { name: "Next line" }).click();
    await expect(progress).toHaveAttribute("aria-valuetext", "Line 1 of 26");
    await page.keyboard.press("ArrowRight");
    await expect(progress).toHaveAttribute("aria-valuetext", "Line 2 of 26");
    await page.getByRole("button", { name: "Show captions" }).click();
    await expect(page.locator(".sub-name")).toHaveText("Theo · Founder");
    await expect(page.locator(".stage")).toHaveAttribute("data-shot", /founder-close|pitch-wide/);

    await page.getByRole("button", { name: "Mute studio sound" }).click();
    await expect(page.getByRole("button", { name: "Enable studio sound" })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "2×" }).click();
    await expect(page.getByRole("button", { name: "2×" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Skip to verdict" }).click();
    const dialog = await waitForVerdict(page);
    await expect(dialog.locator("h2")).toHaveText("Barbara Corcoran invests in Odd Sox Club");

    await dialog.getByRole("button", { name: "Watch again" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("body")).toHaveAttribute("data-playback", "playing");
  });

  test("Test reads scripted lines with local browser voices", async ({ page }) => {
    // Silent, deterministic stand-in for window.speechSynthesis, with voices
    // already switched on from a previous visit.
    await page.addInitScript(() => {
      localStorage.setItem("ai-shark-tank:voice", "true");
      window.__spoken = [];
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: {
          getVoices: () => ["Daniel","Samantha"].map(name => ({name, lang: "en-US", localService: true})),
          addEventListener() {},
          speak(utterance) {
            window.__spoken.push(utterance.text);
            setTimeout(() => utterance.onend?.(), 20);
          },
          cancel() {},
          pause() {},
          resume() {},
        },
      });
    });

    await page.goto(`/?pitch=tidetrack&seed=1&${FAST}`);
    await enterTheTank(page);

    const dialog = await waitForVerdict(page);
    const spoken = await page.evaluate(() => window.__spoken);
    expect(spoken).toHaveLength(23);
    expect(spoken.at(-1)).toContain("TideTrack leaves the tank");

    await dialog.getByRole("button", { name: "Close verdict" }).click();
    await expect(page.locator('[data-action="voice"]')).toHaveAttribute("title", "Browser voices");
    await page.getByRole("button", { name: "Turn voices off" }).press("Enter");
    await expect(page.locator("#toast")).toHaveText("Voices off");
    await page.getByRole("button", { name: "Turn voices on" }).press("Enter");
    await expect(page.locator("#toast")).toHaveText("Browser voices on");
  });

  test("the lobby button leaves the show", async ({ page }) => {
    await page.goto("/?pitch=tidetrack&seed=1");
    await enterTheTank(page);
    // Move onto the bar so hover keeps it open while the high-quality models load.
    const bar = await page.locator("#transport").boundingBox();
    await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
    await page.getByRole("button", { name: "Lobby" }).click();

    await expect(page.locator("body")).toHaveAttribute("data-view", "lobby");
    await expect(page.locator("#lobby .start-modes button")).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Watch episode", exact: true })).toBeEnabled();
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("fills the screen without horizontal scrolling", async ({ page }, testInfo) => {
    await page.goto(`/?pitch=dumpling-dynasty&seed=2&${FAST}`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: testInfo.outputPath("phone-title.png") });

    await page.getByRole("button", { name: "Watch episode", exact: true }).tap();
    const dialog = await waitForVerdict(page);
    await expect(dialog.locator("h2")).toHaveText("Mark Cuban and Barbara Corcoran invest in Dumpling Dynasty");

    const showOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(showOverflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: testInfo.outputPath("phone-verdict.png") });
  });
});


test("TV mode has no idle HUD, no automatic result popup, and no external requests", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage["ai-shark-tank:mutedCaptions"] ??= "false";
  });
  const external = [];
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (["http:", "https:"].includes(url.protocol) && url.hostname !== "127.0.0.1") {
      external.push(url.href); return route.abort();
    }
    return route.continue();
  });
  await page.goto("/?pitch=odd-sox&seed=1&speed=40&autoplay=1");
  await expect(page.locator("body")).toHaveAttribute("data-view", "show");
  await expect(page.locator("#caption")).toBeHidden();
  await expect(page.locator("#lower-third")).toBeHidden();
  await expect(page.locator(".bug, .onair, .stamp, .confetti")).toHaveCount(0);
  await page.mouse.move(20, 20);
  await expect(page.locator("#transport")).toHaveCSS("opacity", "0", { timeout: 6000 });
  await expect(page.locator("body")).toHaveAttribute("data-playback", "finished", { timeout: 40000 });
  await expect(page.locator("#verdict")).toBeHidden();
  await page.mouse.move(50, 50);
  await page.getByRole("button", { name: "Show captions" }).click();
  await expect(page.locator("#caption")).toBeVisible();
  await page.getByRole("button", { name: "Show offer graphics" }).click();
  await expect(page.locator("#lower-third")).toBeVisible();
  await page.reload();
  await expect(page.locator("body")).toHaveAttribute("data-captions", "true");
  await expect(page.locator("body")).toHaveAttribute("data-graphics", "true");
  expect(external).toEqual([]);
});

test("scrubbing and transcript replay restore the scene without creating another episode", async ({page}) => {
  const posts = [], errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", req => { if (req.method() === "POST") posts.push(new URL(req.url()).pathname); });
  await page.goto("/?pitch=barklight&quality=low");
  const reply = page.waitForResponse(r => r.url().endsWith("/api/episodes"));
  await enterTheTank(page);
  await page.keyboard.press("Space");
  const {episode} = await (await reply).json();
  const offer = episode.beats.findIndex(beat => beat.kind === "offer");
  expect(offer).toBeGreaterThan(0);
  const slider = page.getByRole("slider", {name: "Jump to line"});
  await slider.focus();
  await slider.press("End");
  await expect(page.locator("#stage")).toHaveAttribute("data-founder", "standing");
  await expect(page.locator("#transcript li")).toHaveCount(episode.beats.length - 1);
  await slider.fill(String(offer + 1));
  await expect(page.locator("#stage")).toHaveAttribute("data-founder", "mark");
  await expect(page.locator("#stage")).toHaveAttribute("data-shot", "shark-medium");
  await expect(page.locator("#transcript li")).toHaveCount(offer);
  await expect(page.locator("body")).toHaveAttribute("data-playback", "paused");
  await page.getByRole("button", {name: "Previous line"}).click();
  await expect(page.locator("#transcript li")).toHaveCount(offer - 1);
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#transcript li")).toHaveCount(offer - 2);
  await page.getByRole("button", {name: "Skip to verdict"}).click();
  await page.locator(".slate-transcript summary").click();
  await page.locator('[data-line="2"]').click();
  await expect(page.locator("body")).toHaveAttribute("data-playback", "playing");
  await expect(page.locator("#stage")).toHaveAttribute("data-shot", "pitch-wide");
  await expect(page.locator("#stage")).toHaveAttribute("data-deck-slide", "1");
  await expect(page.locator("#transcript li")).toHaveCount(2);
  // The verdict opener used to keep focus and act as a second skip.
  await page.keyboard.press("Space");
  await expect(page.locator("body")).toHaveAttribute("data-playback", "paused");
  await expect(page.locator("#verdict")).toBeHidden();
  await slider.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("body")).toHaveAttribute("data-playback", "playing");
  expect(posts).toEqual(["/api/episodes"]);
  expect(errors).toEqual([]);
});

test("muted viewing keeps captions through the next episode and respects an explicit opt-out", async ({page}) => {
  await page.goto("/?pitch=barklight&quality=low");
  const body = page.locator("body");
  await enterTheTank(page);
  await page.keyboard.press("Space");
  await expect(body).toHaveAttribute("data-captions", "true");
  await page.getByRole("button", {name: "Turn voices on"}).click();
  await page.getByRole("button", {name: "Turn voices off"}).click();
  await page.getByRole("button", {name: "Lobby", exact: true}).click();
  await enterTheTank(page);
  await page.keyboard.press("Space");
  await page.getByRole("slider", {name: "Jump to line"}).fill("3");
  await expect(page.locator("#caption")).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.locator("#caption")).toBeHidden();
  await page.reload();
  await enterTheTank(page);
  await expect(body).toHaveAttribute("data-captions", "false");
});

test("product graphics clear on the same frame as the cut to the first question", async ({page}) => {
  await page.goto("/?pitch=barklight&quality=low");
  const reply = page.waitForResponse(response => response.url().endsWith("/api/episodes"));
  await enterTheTank(page);
  await page.keyboard.press("Space");
  const {episode} = await (await reply).json();
  const demoIndex = episode.beats.findLastIndex(beat => beat.kind === "demo");
  expect(demoIndex).toBeGreaterThan(0);
  await page.keyboard.press("i");
  await page.getByRole("slider", {name: "Jump to line"}).fill(String(demoIndex + 1));
  const graphic = page.locator("#lower-third");
  await expect(graphic).toContainText("Product demo");
  await expect(graphic).toHaveCSS("opacity", "1");
  expect(await page.evaluate(() => {
    document.querySelector('[data-action="next"]').click();
    return getComputedStyle(document.querySelector("#lower-third")).visibility;
  })).toBe("hidden");
});

test("captions cover a missing local voice even if browser speech is unsupported", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("ai-shark-tank:voice", "true");
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: undefined });
  });
  await page.goto("/?quality=low");
  await enterTheTank(page);
  await expect(page.locator("#caption")).toBeVisible();
  await expect(page.locator("#sub-text")).toContainText("Avery");
});

test("the deal board pauses, replays aired terms and forgets them when rewound", async ({ page }) => {
  const posts = [];
  page.on("request", req => { if (req.method() === "POST") posts.push(new URL(req.url()).pathname); });
  await page.goto("/?pitch=barklight&quality=low&seed=1");
  const reply = page.waitForResponse(r => r.url().endsWith("/api/episodes"));
  await enterTheTank(page);
  const {episode} = await (await reply).json();
  const offer = episode.beats.findIndex(beat => beat.kind === "offer");
  expect(offer).toBeGreaterThan(0);
  const board = page.getByRole("dialog", {name:"Deal board"});
  const body = page.locator("body");
  await page.keyboard.press("b");
  await expect(body).toHaveAttribute("data-playback", "paused");
  await expect(board.locator('.board-row[data-status="waiting"]')).toHaveCount(5);
  await expect(board.locator("[data-revisit]")).toHaveCount(0);
  await expect(board).toContainText("$500K for 8%");
  await page.keyboard.press("Escape");
  await expect(body).toHaveAttribute("data-playback", "playing");
  await page.keyboard.press("Space");
  const slider = page.getByRole("slider", {name:"Jump to line"});
  await slider.fill(String(offer + 2));
  await expect(page.locator("#timecode")).not.toHaveText(/^00:00/);
  await page.getByRole("button", {name:"Deal board"}).click();
  const revisit = board.locator('[data-revisit="' + offer + '"]');
  await expect(revisit).toHaveAttribute("data-status", "offer");
  await expect(revisit).toContainText(episode.beats[offer].speakerName);
  await revisit.click();
  await expect(body).toHaveAttribute("data-playback", "playing");
  await expect(page.locator("#transcript li")).toHaveCount(offer);
  await page.keyboard.press("Space");
  await expect(board).toBeHidden();
  await expect(body).toHaveAttribute("data-playback", "paused");
  await slider.press("Home");
  await expect(slider).toHaveValue("1");
  await expect(page.locator("#timecode")).toHaveText(/^00:00/);
  await page.getByRole("button", {name:"Deal board"}).click();
  await expect(board.locator("[data-revisit]")).toHaveCount(0);
  await board.getByRole("button", {name:"Back to episode"}).click();
  await expect(board).toBeHidden();
  await expect(body).toHaveAttribute("data-playback", "paused");
  expect(posts).toEqual(["/api/episodes"]);
});

test("a small phone keeps the pitch, captions, controls and deal board in view", async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  await page.addInitScript(() => {
    localStorage.setItem("ai-shark-tank:captions", "true");
    localStorage.setItem("ai-shark-tank:graphics", "true");
  });
  await page.goto("/?pitch=barklight&quality=low&seed=1");
  await enterTheTank(page);
  await page.keyboard.press("Space");
  await expect(page.locator("#stage")).toHaveAttribute("data-shot", "panel");
  await page.keyboard.press("b");
  await expect(page.locator(".board-return")).toBeInViewport({ratio:.99});
  await expect(page.locator(".board-row").last()).toBeInViewport({ratio:.99});
  await page.keyboard.press("Escape");
  await page.getByRole("slider", {name:"Jump to line"}).fill("3");
  const inset = page.locator(".presentation-inset");
  await expect(inset).toBeInViewport({ratio:.99});
  await expect(page.locator("#caption")).toBeVisible();
  await expect.poll(async () => {
    const [slide, captions, controls] = await Promise.all([inset, page.locator("#caption"), page.locator("#transport")]
      .map(element => element.boundingBox()));
    return slide.y + slide.height < captions.y && captions.y + captions.height < controls.y &&
      controls.x + controls.width <= 320;
  }).toBe(true);
  const bar = page.locator("#seek");
  await bar.hover();
  await expect(page.locator("#preview")).toBeInViewport({ratio:.99});
  await expect(page.locator("#preview .board-portrait")).toBeVisible();
  await page.getByRole("button", {name:"Read slide"}).click();
  const slides=page.locator("#slide-reader");
  await expect(slides).toBeVisible();
  await expect(slides.locator("#slide-counter")).toHaveText("2 / 2");
  await expect(slides.locator("[data-next]")).toBeDisabled();
  await expect(slides).not.toContainText("Unit cost");
  await page.keyboard.press("ArrowLeft");
  await expect(slides.locator("#slide-counter")).toHaveText("1 / 2");
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-playback","paused");
  await expect(bar).toHaveValue("3");
  await bar.fill("6");
  await page.getByRole("button",{name:"Play",exact:true}).click();
  await page.keyboard.press("d");
  await expect(page.locator("body")).toHaveAttribute("data-playback","paused");
  await expect(slides).toContainText("Unit cost");
  await expect(slides.locator("#slide-counter")).toHaveText("4 / 4");
  await expect(slides.getByText("Customer acquisition")).toBeInViewport();
  await slides.getByRole("button",{name:"Resume"}).click();
  await expect(page.locator("body")).toHaveAttribute("data-playback","playing");
  await bar.fill("3");
  await page.keyboard.press("d");
  await expect(slides.locator("#slide-counter")).toHaveText("2 / 2");
  await expect(slides).not.toContainText("Unit cost");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator("#verdict")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:568,height:320});
  await page.mouse.move(80,120);
  await expect.poll(async () => {
    const [terms, result, caption, player] = await Promise.all(
      ["#lower-third","#results","#caption","#transport"].map(id=>page.locator(id).boundingBox()));
    return terms.x + terms.width < result.x && result.y + result.height < caption.y &&
      caption.y > 155 && caption.y + caption.height < player.y;
  }).toBe(true);
});

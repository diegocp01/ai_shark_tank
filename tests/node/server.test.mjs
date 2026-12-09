import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import request from "supertest";

import { createLiveProviders, PITCH_SCHEMA } from "../../src/lib/openai/providers.js";
import { resolvePitch } from "../../src/lib/scriptedEngine.js";
import { scriptedClients } from "../fixtures/liveCast.mjs";
import { createApp } from "../../server.js";

let tempDir;
let statsPath;
let app;

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "ai-shark-tank-"));
  statsPath = path.join(tempDir, "all-time-stats.json");
  process.env.AI_SHARK_TANK_STATS_PATH = statsPath;
  app = createApp();
});

after(async () => {
  delete process.env.AI_SHARK_TANK_STATS_PATH;
  await rm(tempDir, { recursive: true, force: true });
});

describe("GET /api/health and /api/config", () => {
  it("reports the scripted provider", async () => {
    const response = await request(app).get("/api/health").expect(200);
    assert.deepEqual(response.body, { status: "ok", provider: "scripted" });
  });

  it("returns sharks, pitches, and phases without leaking scoring weights", async () => {
    const { body } = await request(app).get("/api/config").expect(200);

    assert.deepEqual(body.provider, { id: "scripted", label: "Scripted engine", live: false });
    assert.equal(body.sharks.length, 5);
    assert.equal(body.pitches.length, 10);
    assert.ok(body.pitches.every((pitch) => pitch.prop));
    assert.equal(body.phases.length, 6);
    assert.equal(body.pitches[0].id, "barklight");
    assert.equal(body.pitches[0].valuationUsd, 6_250_000);

    for (const shark of body.sharks) {
      assert.equal(shark.weights, undefined);
      assert.equal(shark.threshold, undefined);
      assert.ok(shark.look && shark.color);
    }
  });
});

describe("POST /api/episodes", () => {
  it("produces the same episode script for the same pitch and seed", async () => {
    const first = await request(app).post("/api/episodes").send({ pitchId: "barklight", seed: 1 }).expect(200);
    const second = await request(app).post("/api/episodes").send({ pitchId: "barklight", seed: 1 }).expect(200);

    assert.deepEqual(first.body.episode, second.body.episode);
    assert.deepEqual(first.body.deck, second.body.deck);
    assert.equal(first.body.deck.provider.id, "mock-html");
    assert.equal(first.body.deck.slides.length, 5);
    assert.equal(first.body.episode.result.headline, "Mark Cuban invests in Barklight Labs");
    assert.equal(first.body.episode.provider, "scripted");
  });

  it("ships a markdown report with the transcript and archive stats", async () => {
    const { body } = await request(app).post("/api/episodes").send({ pitchId: "sproutsy", seed: 1 }).expect(200);

    assert.equal(body.download.fileName, "sproutsy-feasibility-report.md");
    assert.match(body.download.mimeType, /^text\/markdown/);
    assert.match(body.download.content, /^# Sproutsy: AI Shark Tank Feasibility Report/);
    assert.match(body.download.content, /Revenue status \| Already generating revenue/);
    assert.match(body.download.content, /\*\*Outcome:\*\* Sproutsy leaves without a deal/);
    assert.match(body.download.content, /## All-Time Shark Tank Stats/);
    assert.match(body.download.content, /No model calls were made/);
  });

  it("records every episode in the all-time archive", async () => {
    const { body } = await request(app).post("/api/episodes").send({ pitchId: "odd-sox", seed: 1 }).expect(200);
    const archive = JSON.parse(await readFile(statsPath, "utf8"));
    const last = archive.runs.at(-1).episodes[0];

    assert.equal(body.allTime.totalEpisodes, archive.stats.totalEpisodes);
    assert.equal(last.episodeId, "odd-sox-s1");
    assert.equal(last.outcome, "Deal");
    assert.deepEqual(last.investors, ["Barbara Corcoran"]);
    assert.equal(archive.stats.sourceCounts.scripted >= 1, true);
  });

  it("builds an episode from a custom idea", async () => {
    const { body } = await request(app)
      .post("/api/episodes")
      .send({ idea: "a marketplace for renting wedding dresses", seed: 1 })
      .expect(200);

    assert.equal(body.episode.pitch.custom, true);
    assert.equal(body.episode.pitch.startupName, "WeddingDress Works");
  });

  it("rejects bad requests with 400s", async () => {
    const cases = [
      [{}, /pitchId or an idea/],
      [{ pitchId: "nope" }, /Unknown pitch/],
      [{ pitchId: "barklight", seed: 0 }, /Seed must be/],
      [{ pitchId: "barklight", seed: "abc" }, /Seed must be/],
      [{ idea: "x".repeat(400) }, /under 140 characters/],
    ];

    for (const [payload, message] of cases) {
      const response = await request(app).post("/api/episodes").send(payload).expect(400);
      assert.match(response.body.detail, message);
    }
  });
});

describe("POST /api/feasibility-report", () => {
  it("scores free-text pitches deterministically", async () => {
    const payload = {
      startupName: "Barklight Labs",
      founderPitch: "MoodMutt Halo is a smart pet collar that projects emotional lighting scenes based on dog behavior.",
    };
    const first = await request(app).post("/api/feasibility-report").send(payload).expect(200);
    const second = await request(app).post("/api/feasibility-report").send(payload).expect(200);
    const { report, download } = first.body;

    assert.deepEqual(first.body.report, second.body.report);
    assert.equal(first.body.source, "heuristic");
    assert.equal(first.body.startupName, "Barklight Labs");
    assert.equal(typeof report.feasibilityPercent, "number");
    assert.match(report.isGoodBusiness, /^(yes|no)$/);
    assert.match(report.difficulty, /^(easy|medium|hard)$/);
    assert.equal(report.timeToFirstRevenue, "Already generating revenue");
    assert.equal(download.fileName, "barklight-labs-feasibility-report.md");
    assert.match(download.content, /Barklight Labs: AI Shark Tank Feasibility Report/);
  });

  it("requires pitch text", async () => {
    const response = await request(app).post("/api/feasibility-report").send({ startupName: "Empty" }).expect(400);
    assert.match(response.body.detail, /founderPitch, pitchText, or concept/);
  });
});

describe("static routes", () => {
  it("serves the app shell, shared modules, Three.js, and JSON 404s for unknown API routes", async () => {
    const page = await request(app).get("/some/deep/link").expect(200);
    assert.match(page.text, /<title>AI Shark Tank<\/title>/);

    const shared = await request(app).get("/shared/board.js").expect(200);
    assert.match(shared.headers["content-type"], /javascript/);

    const three = await request(app).get("/vendor/three/build/three.module.js").expect(200);
    assert.match(three.headers["content-type"], /javascript/);
    await request(app).get("/vendor/three/examples/jsm/postprocessing/EffectComposer.js").expect(200);

    const missing = await request(app).get("/api/live-episode").expect(404);
    assert.equal(missing.body.detail, "Not found.");
  });
});


it("accepts a replacement deck provider without changing the episode engine", async () => {
  const deckProvider = { id: "test-adapter", label: "Test", live: false, async generateDeck({ episode }) {
    return { title: "Custom provider", slides: [{ title: "Hello", beatId: episode.beats[0].id, html: "<h1>Hello sharks</h1>" }] };
  } };
  const { body } = await request(createApp({ deckProvider })).post("/api/episodes").send({ pitchId: "barklight", seed: 1 }).expect(200);
  assert.equal(body.episode.provider, "scripted");
  assert.equal(body.deck.provider.id, "test-adapter");
  assert.equal(body.deck.slides[0].html, "<h1>Hello sharks</h1>");
});

it('Test bypasses every paid provider even when the server is configured live', async () => {
  let calls = 0;
  const forbidden = () => { calls++; throw new Error('Test must never call a model or TTS provider'); };
  const live = createApp({
    episodeProvider: { id: 'multi-model', live: true, createEpisode: forbidden },
    deckProvider: { id: 'live-html', live: true, generateDeck: forbidden },
    generateIdea: forbidden, speechService: { register: forbidden, describe: () => ({provider:'openai'}) },
    aiSettings: { model:'gpt-6.2-sol' },
  });
  const {body} = await request(live).post('/api/episodes').send({mode:'test'}).expect(200);
  assert.equal(body.episode.provider,'scripted');
  assert.equal(body.deck.provider.id,'mock-html');
  assert.equal(body.speech,null);
  const idea = "A book exchange for boat passengers";
  const custom = await request(live).post('/api/episodes').send({mode:'test', idea, seed:7}).expect(200);
  assert.equal(custom.body.episode.pitch.idea, idea);
  assert.equal(custom.body.episode.seed, 7);
  assert.equal(custom.body.episode.pitch.prop, 'concept');
  assert.equal(custom.body.speech, null);
  assert.equal(calls,0);
});

it('API invents the idea server-side before producing the show, without user input', async () => {
  const calls=[];
  const {createEpisode}=await import('../../src/lib/scriptedEngine.js');
  const live=createApp({
    episodeProvider:{id:'multi-model',live:true,assertConfigured(){calls.push('ready');},async createEpisode(input){calls.push(input);return createEpisode(input);}},
    async generateIdea(theme){assert.equal(theme,undefined);calls.push('idea');return {idea:'A shared tool library for apartment renters'};},
  });
  const {body}=await request(live).post('/api/episodes').send({mode:'api',idea:'Ignored manual input',pitchId:'sproutsy'}).expect(200);
  assert.deepEqual(calls,['ready','idea',{pitchId:'',idea:'A shared tool library for apartment renters',seed:1}]);
  assert.equal(body.episode.pitch.idea,'A shared tool library for apartment renters');
});

it('API is unavailable without configured providers and never silently falls back to Test', async () => {
  await request(app).post('/api/episodes').send({mode:'api'}).expect(503);
  await request(app).post('/api/episodes').send({mode:'other'}).expect(400);
  const {body}=await request(app).get('/api/config').expect(200);
  assert.equal(body.modes.api.available,false);
  assert.equal(body.modes.test.available,true);
  assert.equal(Object.keys(body.cast).length,6);
  assert.equal(body.cast.luna.model,'claude-opus-5-5');
});

it("Budget test invents its own pitch with the budget cast and local deck and voices", async () => {
  const clients = scriptedClients();
  clients.openai.settings.model = "gpt-6-luna";
  clients.anthropic.settings.model = "claude-haiku-5-5";
  const idea = "A refill station for bike commuters";
  const pitch = resolvePitch({pitchId: "barklight"});
  const data = Object.fromEntries(Object.keys(PITCH_SCHEMA.properties).map(key => [key, pitch[key]]));
  const founder = { ...clients.openai, async json(request) {
    if (request.name !== "founder_pitch") return clients.openai.json(request);
    assert.deepEqual(request.input, {idea, seed: 1});
    return {data, metadata: {model: this.settings.model}};
  }};
  let ideas = 0;
  const inventor = { async json(request) {
    ideas++;
    assert.equal(request.name, "startup_idea");
    assert.equal(request.input.theme, "");
    return {data: {idea}, metadata: {model: "gpt-6.2-sol"}};
  }};
  const studio = createApp({ budgetProviders: createLiveProviders(founder, clients.anthropic, inventor) });
  await request(app).post("/api/episodes").send({ mode: "budget" }).expect(503);
  await request(studio).post("/api/episodes").send({ mode: "test" }).expect(200);
  assert.equal(clients.calls.length, 0);
  const { body } = await request(studio).post("/api/episodes").send({ mode: "budget", pitchId: "sproutsy", seed: 3 }).expect(200);
  assert.equal(ideas, 1);
  assert.equal(body.episode.pitch.idea, idea);
  assert.equal(body.episode.generation.idea.model, "gpt-6.2-sol");
  assert.equal(body.episode.generation.pitch.model, "gpt-6-luna");
  assert.equal(body.episode.cast.wes.model, "gpt-6-luna");
  assert.equal(body.episode.cast.luna.model, "claude-haiku-5-5");
  assert.equal(body.deck.provider.live, false);
  assert.equal(body.speech, null);
  assert.match(body.download.content, /device voices/);
  assert.ok(clients.calls.some(call => call.provider === "anthropic"));
});

it("streams real production stages and one final result while keeping JSON clients compatible", async () => {
  const {createEpisode} = await import("../../src/lib/scriptedEngine.js");
  const studio = createApp({ generateIdea: async () => ({idea:"A solar lunchbox"}),
    episodeProvider: {live:true, async createEpisode(input,{progress,signal}) {
      assert.equal(signal.aborted,false);
      progress("Founder is speaking…");
      return createEpisode(input);
    }},
  });
  const response = await request(studio).post("/api/episodes").set("Accept","application/x-ndjson").send({mode:"api"}).expect(200);
  const events = response.text.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(events.slice(0,-1).map(event => event.message), ["Inventing a startup idea…","Developing the founder’s pitch…","Founder is speaking…","Preparing the pitch deck…"]);
  assert.equal(events.at(-1).payload.episode.pitch.idea, "A solar lunchbox");
});

it("cancels Budget generation on disconnect before dispatching the cast", async () => {
  let stopped;
  const cancelled = new Promise(resolve => { stopped = resolve; });
  let turns = 0;
  const studio = createApp({budgetProviders: {
    episodeProvider: {live:true, createEpisode() { turns++; }},
    generateIdea(_, signal) {
      return new Promise((resolve,reject) => signal.addEventListener("abort", () => {
        stopped();
        reject(signal.reason);
      }, {once:true}));
    },
  }});
  const server = studio.listen(0, "127.0.0.1");
  try {
    await new Promise(resolve => server.once("listening", resolve));
    const controller = new AbortController();
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/episodes`, {
      method:"POST", headers:{"Content-Type":"application/json", Accept:"application/x-ndjson"},
      body:JSON.stringify({mode:"budget"}), signal:controller.signal,
    });
    const {value} = await response.body.getReader().read();
    assert.match(new TextDecoder().decode(value), /Inventing a startup/);
    controller.abort();
    await cancelled;
    assert.equal(turns,0);
  } finally { server.closeAllConnections(); server.close(); }
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { beatTiming, CHARS_PER_SECOND, createDirector, listenerCut } from "../../public/js/director.js";

it("cuts to the investor on a late sentence boundary only for a long directed answer",()=>{
  const second="Every light show is an ad we don't pay for.";
  const answer={kind:"answer",speakerId:"founder",targetId:"vera",
    text:"Our customer is a young dog owner who treats their pup like a roommate and posts about them every day. "+second};
  assert.equal(answer.text.slice(listenerCut(answer)),second);
  for(const change of [{kind:"pitch"},{speakerId:"narrator"},{targetId:null},{text:second}]) {
    assert.equal(listenerCut({...answer,...change}),Infinity);
  }
});

const BEATS = [
  { id: "b1", kind: "narration", speakerId: "narrator", text: "Tonight in the tank.", effects: [] },
  { id: "b2", kind: "offer", speakerId: "luna", text: "I'll offer $500,000 for 12%.", effects: [{ type: "offer" }] },
  { id: "b3", kind: "accept", speakerId: "founder", text: "Deal!", tone: "deal", effects: [{ type: "deal" }] },
];

function record() {
  const events = [];
  const hooks = new Proxy(
    {},
    {
      get(_target, name) {
        return (...args) => {
          events.push([name, ...args.map((arg) => (arg && arg.id ? arg.id : arg))]);
        };
      },
    },
  );

  return { events, hooks };
}

function totalMs(beat) {
  const timing = beatTiming(beat);
  return timing.preMs + timing.typeMs + timing.holdMs;
}

describe("director", () => {
  it("gives even a short offer two seconds to read at normal speed", () => {
    for (const type of ["offer", "counter", "revise", "team"]) {
      const offer = { ...BEATS[1], effects: [{type}] };
      assert.ok(beatTiming(offer).holdMs >= 2000);
    }
    assert.ok(beatTiming(BEATS[0]).holdMs < 1500);
  });

  it("types each line, lands its effects once, then finishes", () => {
    const { events, hooks } = record();
    const director = createDirector({ beats: BEATS, hooks, autoRun: false });

    director.play();
    assert.equal(director.state.index, 0);

    director.step(beatTiming(BEATS[0]).preMs + 250);
    const partial = events.filter(([name]) => name === "onType").at(-1);
    assert.equal(partial[2], BEATS[0].text.slice(0, Math.floor(0.25 * CHARS_PER_SECOND)));

    for (const beat of BEATS) {
      director.step(totalMs(beat));
    }

    const landed = events.filter(([name]) => name === "onLanded").map(([, id]) => id);
    assert.deepEqual(landed, ["b1", "b2", "b3"]);
    assert.equal(director.state.status, "finished");
    assert.equal(events.filter(([name]) => name === "onFinish").length, 1);
    assert.ok(events.some(([name, id]) => name === "onThinking" && id === "b2"));
  });

  it("does not advance while paused", () => {
    const { hooks } = record();
    const director = createDirector({ beats: BEATS, hooks, autoRun: false });

    director.play();
    director.pause();
    director.step(60_000);
    assert.equal(director.state.index, 0);
    assert.equal(director.state.status, "paused");

    director.play();
    director.step(totalMs(BEATS[0]) + 1);
    assert.equal(director.state.index, 1);
  });

  it("scales time with speed", () => {
    const { hooks } = record();
    const director = createDirector({ beats: BEATS, hooks, autoRun: false, speed: 4 });

    director.play();
    director.step(totalMs(BEATS[0]) / 4 + 1);
    assert.equal(director.state.index, 1);
  });

  it("next() completes the current line and moves on", () => {
    const { events, hooks } = record();
    const director = createDirector({ beats: BEATS, hooks, autoRun: false });

    director.play();
    director.next();

    assert.equal(director.state.index, 1);
    assert.deepEqual(events.filter(([name]) => name === "onLanded").map(([, id]) => id), ["b1"]);
    const typed = events.filter(([name, id]) => name === "onType" && id === "b1").at(-1);
    assert.equal(typed[2], BEATS[0].text);
  });

  it("finish() lands every remaining beat silently, in order", () => {
    const { events, hooks } = record();
    const director = createDirector({ beats: BEATS, hooks, autoRun: false });

    director.play();
    director.finish();

    const landed = events.filter(([name]) => name === "onLanded");
    assert.deepEqual(landed.map(([, id]) => id), ["b1", "b2", "b3"]);
    assert.ok(landed.every(([, , options]) => options.silent === true));
    assert.equal(director.state.status, "finished");
  });

  it("reveals an offer once at its spoken cue and holds it through the rest of the line", () => {
    const beat = BEATS[1];
    const reveals = [];
    const director = createDirector({ beats: [beat], autoRun: false, hooks: {
      onSpeak: () => new Promise(() => {}),
      onLanded: current => reveals.push(current.id),
    } });
    director.play();
    director.step(totalMs(beat) * 2);
    assert.deepEqual(reveals, []);
    director.reveal(beat);
    director.reveal(beat);
    assert.deepEqual(reveals, [beat.id]);
    assert.equal(director.state.status, "playing");
  });

  it("holds a line until its voice finishes speaking", async () => {
    let finishSpeaking;
    const speech = new Promise((resolve) => {
      finishSpeaking = resolve;
    });
    const director = createDirector({
      beats: BEATS,
      autoRun: false,
      hooks: { onSpeak: (beat) => (beat.id === "b1" ? speech : null) },
    });

    director.play();
    director.step(totalMs(BEATS[0]) * 3);
    assert.equal(director.state.index, 0, "still waiting on speech");

    finishSpeaking();
    await speech;
    director.step(1);
    assert.equal(director.state.index, 1);
  });

  it("releases a missing speech completion without spending its grace period while paused", () => {
    const timeouts = [];
    const director = createDirector({
      beats: BEATS,
      autoRun: false,
      speed: 2,
      hooks: {
        onSpeak: (beat) => beat.id === "b1" ? new Promise(() => {}) : null,
        onSpeechTimeout: (beat) => timeouts.push(beat.id),
      },
    });
    director.play();
    director.step(totalMs(BEATS[0]) / 2 + 1000);
    director.pause();
    director.step(90_000);
    director.play();
    director.setSpeed(40);
    director.step(100);
    assert.equal(director.state.index, 0);
    assert.deepEqual(timeouts, []);
    director.step(15_000);
    assert.equal(director.state.status, "finished");
    assert.deepEqual(timeouts, ["b1"]);
  });
});

describe("seeking an existing episode", () => {
  it("restores only the lines before the target and retains pause and speed", () => {
    const {events, hooks} = record();
    const d = createDirector({beats: BEATS, hooks, speed: 1.5, autoRun: false});
    d.play();
    d.pause();
    d.seek(2);
    assert.equal(d.state.status, "paused");
    assert.equal(d.state.beat.id, "b3");
    assert.equal(d.state.speed, 1.5);
    assert.deepEqual(events.filter(([name]) => name === "onSeek").at(-1)[1], BEATS.slice(0, 2));
    assert.ok(!events.some(([name]) => ["onSpeak", "onLanded"].includes(name)));
    d.seek(-1);
    assert.equal(d.state.index, 0);
    assert.equal(d.state.elapsed, 0);
    assert.equal(d.state.landed, false);
    d.step(50000);
    assert.equal(d.state.index, 0);
    d.finish();
    d.seek(3);
    assert.equal(d.state.status, "playing");
    assert.equal(d.state.beat.id, "b3");
    d.step(totalMs(BEATS.at(-1)));
    assert.equal(d.state.status, "finished");
  });

  it("ignores late speech completion even when the same line is being replayed", async () => {
    const resolvers = [];
    const d = createDirector({
      beats: BEATS, autoRun: false,
      hooks: { onSpeak: () => new Promise(resolve => resolvers.push(resolve)) },
    });
    d.play();
    d.step(300);
    d.seek(0);
    d.step(300);
    resolvers[0]();
    await Promise.resolve();
    assert.equal(d.state.speechDone, false);
    resolvers[1]();
    await Promise.resolve();
    assert.equal(d.state.speechDone, true);
    d.destroy();
    d.seek(1);
    assert.equal(d.state.status, "idle");
  });
});

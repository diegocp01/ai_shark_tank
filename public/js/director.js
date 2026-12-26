// Plays an episode script beat by beat: an optional "thinking" pause, a
// typewriter line, the beat's effects landing, then a hold before the next beat.
// It owns no DOM. Time only moves through step(), so tests can drive it exactly.

// Guide the actor's word cues at reading speed when no voice is available.
// The actual device utterance can still hold the line until it finishes.
export const CHARS_PER_SECOND = 22;

const THINKING_KINDS = new Set(["offer", "out", "bid", "hold", "revise", "accept-counter", "team"]);

export function beatTiming(beat) {
  const length = beat.text?.length || 0;
  let preMs = 260;

  if (beat.kind === "entrance") {
    preMs = 4250;
  } else if (beat.kind === 'accept' || beat.kind === 'decline') {
    preMs = 1340;
  } else if (beat.kind === 'counter' || beat.kind === 'accept-counter') {
    preMs = 990;
  } else if (THINKING_KINDS.has(beat.kind)) {
    preMs = beat.kind === "offer" || beat.kind === "out" ? 1100 : 700;
  } else if (beat.kind === "verdict") {
    preMs = 600;
  }

  const typeMs = (length / CHARS_PER_SECOND) * 1000;
  let holdMs = Math.min(2600, Math.max(900, 650 + length * 7));

  // Make the terms readable on an actual cutaway, including muted playback
  // where the effect lands at the very end of the line.
  if (beat.effects?.some(effect => ["offer", "counter", "team", "revise"].includes(effect.type))) {
    holdMs = Math.max(holdMs, 2100);
  }

  if (beat.tone === "deal" || beat.tone === "no-deal") {
    holdMs += 1200;
  }

  if (beat.kind === "verdict") {
    holdMs = 2400;
  }

  return { preMs, typeMs, holdMs, thinks: THINKING_KINDS.has(beat.kind) };
}

// A stable timeline at 1x. Seeking to a line must give the same timecode
// whether it was reached by playing, skipping or rewinding from the verdict.
export function episodeTimeline(beats) {
  const boundaries = [0];
  for (const beat of beats) {
    const {preMs, typeMs, holdMs} = beatTiming(beat);
    boundaries.push(boundaries.at(-1) + preMs + typeMs + holdMs);
  }
  return boundaries;
}

// Leave short exchanges intact. In a longer explanation, take the listener
// near the last sentence with at least one second of the answer still to go.
export function listenerCut(beat) {
  const {kind,speakerId,targetId,text}=beat;
  if (kind!=="answer" || speakerId!=="founder" || !targetId || text.length<124) return Infinity;
  const low=Math.max(text.length*.51,text.length-66);
  const high=Math.min(text.length*.82,text.length-24);
  const pause=[...text.matchAll(/[.!?,;]\s+/g)].findLast(match=>match.index>=low && match.index<=high);
  if (pause) return pause.index+pause[0].length;
  const word=text.lastIndexOf(" ",Math.floor(high));
  return word>=low ? word+1 : Infinity;
}

export function createDirector({ beats, speed = 1, hooks = {}, clock = null, autoRun = true } = {}) {
  const state = {
    index: -1,
    status: "idle", // idle | playing | paused | finished
    stage: "pre", // pre | typing | holding
    elapsed: 0,
    speed,
    landed: false,
    speechDone: true,
  };
  const scheduler = clock || defaultClock();
  let timer = null;
  let lastNow = null;
  let speechGraceMs = 0;
  let speechVersion = 0;

  function call(name, ...args) {
    return hooks[name]?.(...args);
  }

  function setStatus(status) {
    if (state.status !== status) {
      state.status = status;
      call("onStatus", status);
    }
  }

  function currentBeat() {
    return beats[state.index] || null;
  }

  function beginBeat(index) {
    state.index = index;
    state.stage = "pre";
    state.elapsed = 0;
    state.landed = false;
    state.speechDone = true;
    const beat = currentBeat();
    const timing = beatTiming(beat);
    call("onBeatStart", beat, { index, total: beats.length, timing });

    if (timing.thinks) {
      call("onThinking", beat);
    }
  }

  function land({ silent = false } = {}) {
    if (state.landed) {
      return;
    }

    const beat = currentBeat();
    state.landed = true;
    if (state.stage === "holding" && beat.effects?.length) state.elapsed = 0;
    call("onType", beat, beat.text || "");
    call("onLanded", beat, { silent });
  }

  function endBeat() {
    const beat = currentBeat();
    call("onBeatEnd", beat);

    if (state.index + 1 >= beats.length) {
      finishShow();
      return;
    }

    beginBeat(state.index + 1);
  }

  function finishShow() {
    stopLoop();
    state.stage = "holding";
    setStatus("finished");
    call("onFinish");
  }

  function startSpeech() {
    const beat = currentBeat();
    const result = call("onSpeak", beat, state.speed);

    if (result && typeof result.then === "function") {
      state.speechDone = false;
      // Extra real time after captions finish. System voices may speak more
      // slowly than the text reveal, and cannot run faster than roughly 2x.
      const words = beat.text.trim().split(/\s+/).length;
      const speechRate = Math.min(2, Math.max(0.6, state.speed));
      speechGraceMs = hooks.onSpeechTimeout ? 4000 + (words * 650) / speechRate : Infinity;
      // A seek can land on the same line while an old utterance is resolving.
      const version = ++speechVersion;
      const complete = () => {
        if (version === speechVersion) state.speechDone = true;
      };
      result.then(complete, complete);
    }
  }

  // Advance the show by dtMs of wall-clock time (scaled by speed).
  function step(dtMs) {
    if (state.status !== "playing") {
      return;
    }

    let budget = dtMs * state.speed;

    // Advance blocking and camera moves on the same clock as the dialogue.
    function spend(ms) {
      budget -= ms;
      if (ms > 0) call("onAdvance", ms);
    }

    // Loop so a large dt (tests, background tabs) can cross several stages.
    for (let guard = 0; guard < 1000 && state.status === "playing"; guard += 1) {
      const beat = currentBeat();
      const timing = beatTiming(beat);

      if (state.stage === "pre") {
        const remaining = timing.preMs - state.elapsed;

        if (budget < remaining) {
          state.elapsed += budget;
          spend(budget);
          return;
        }

        spend(remaining);
        state.stage = "typing";
        state.elapsed = 0;
        call("onTypingStart", beat);
        startSpeech();
        continue;
      }

      if (state.stage === "typing") {
        const remaining = timing.typeMs - state.elapsed;

        if (budget < remaining) {
          state.elapsed += budget;
          spend(budget);
          const visible = Math.floor((state.elapsed / 1000) * CHARS_PER_SECOND);
          call("onType", beat, (beat.text || "").slice(0, visible));
          return;
        }

        spend(Math.max(0, remaining));
        if (state.speechDone) land();
        state.stage = "holding";
        state.elapsed = 0;
        continue;
      }

      if (state.speechDone && !state.landed) land();
      const hold = Math.min(budget, timing.holdMs - state.elapsed);
      state.elapsed += hold;
      spend(hold);
      if (state.elapsed < timing.holdMs) {
        return;
      }

      if (!state.speechDone) {
        // Charge only the time that actually played, including a change of
        // playback speed mid-line. A paused director never spends this budget.
        const grace = Math.min(speechGraceMs * state.speed, budget);
        speechGraceMs -= grace / state.speed;
        spend(grace);
        if (speechGraceMs > 0.001) return;
        state.speechDone = true;
        call("onSpeechTimeout", beat);
      }
      if (!state.landed) {
        land();
        if (beat.effects?.length) continue;
      }
      endBeat();
    }
  }

  function loop() {
    const now = scheduler.now();
    const dt = lastNow === null ? 0 : Math.min(250, now - lastNow);
    lastNow = now;
    step(dt);

    if (state.status === "playing") {
      timer = scheduler.setTimeout(loop, 33);
    }
  }

  function startLoop() {
    if (!autoRun) {
      return;
    }

    stopLoop();
    lastNow = scheduler.now();
    timer = scheduler.setTimeout(loop, 33);
  }

  function stopLoop() {
    if (timer !== null) {
      scheduler.clearTimeout(timer);
      timer = null;
    }

    lastNow = null;
  }

  return {
    get state() {
      return { ...state, beat: currentBeat() };
    },
    step,
    speechProgress(beat) {
      if (currentBeat() === beat && !state.speechDone) speechGraceMs = Math.max(speechGraceMs, 12000);
    },
    reveal(beat) {
      if (currentBeat() === beat && state.status === "playing") land();
    },
    play() {
      if (state.status === "finished") {
        return;
      }

      if (state.index < 0) {
        setStatus("playing");
        beginBeat(0);
      } else {
        setStatus("playing");
        call("onResume");
      }

      startLoop();
    },
    pause() {
      if (state.status !== "playing") {
        return;
      }

      stopLoop();
      setStatus("paused");
      call("onPause");
    },
    toggle() {
      if (state.status === "playing") {
        this.pause();
      } else {
        this.play();
      }
    },
    // Reconstruct the board without playing the skipped dialogue, camera or
    // sound cues. A paused viewer can step both ways without starting speech.
    seek(index) {
      if (state.index < 0 || !Number.isInteger(index) || !beats.length || state.status === "idle") return;
      const target = Math.max(0, Math.min(beats.length - 1, index));
      stopLoop();
      ++speechVersion;
      call("onSkip", currentBeat());
      call("onSeek", beats.slice(0, target));
      if (state.status === "finished") setStatus("playing");
      beginBeat(target);
      if (state.status === "playing") startLoop();
    },
    // Complete the current line (text + effects) and move to the next one.
    next() {
      if (state.status === "finished" || state.index < 0) {
        return;
      }

      ++speechVersion;
      call("onSkip", currentBeat());
      land();
      state.speechDone = true;
      endBeat();
    },
    // Jump straight to the end, landing every remaining beat's effects in order.
    finish() {
      if (state.status === "finished") {
        return;
      }

      if (state.index < 0) {
        beginBeat(0);
      }

      ++speechVersion;
      call("onSkip", currentBeat());

      while (state.status !== "finished") {
        land({ silent: true });
        state.speechDone = true;
        call("onBeatEnd", currentBeat());

        if (state.index + 1 >= beats.length) {
          finishShow();
          break;
        }

        state.index += 1;
        state.landed = false;
        call("onBeatStart", currentBeat(), { index: state.index, total: beats.length, timing: beatTiming(currentBeat()), silent: true });
      }
    },
    setSpeed(nextSpeed) {
      state.speed = nextSpeed;
    },
    destroy() {
      stopLoop();
      ++speechVersion;
      setStatus("idle");
    },
  };
}

function defaultClock() {
  return {
    now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
}

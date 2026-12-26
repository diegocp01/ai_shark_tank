import { splitCaptions } from "./captions.js";
import { createOpenAIVoice } from "./openaiVoice.js";
import { createVoice } from "./voice.js";
import { deckSlideAtBeat } from "/shared/deckTimeline.js";
import { bindSlideReader, renderPitchDeck } from "./pitchDeck.js";
import { applyBeat, createBoard } from "/shared/board.js";
import { formatMoneyFull, formatMoneyShort, formatOfferFull, formatPercent } from "/shared/format.js";
import { CHARS_PER_SECOND, createDirector, episodeTimeline, listenerCut } from "./director.js";
import { bindDealBoard } from "./dealBoard.js";
import { icon } from "./icons.js";
import { createStudioSound } from "./studio/sound.js";

const SPEEDS = [1, 1.5, 2, 3];
const $ = (selector) => document.querySelector(selector);

const elements = {
  body: document.body,
  stage: $("#stage"),
  timecode: $("#timecode"),
  apiButton: $("#api-button"),
  budgetButton: $("#budget-button"),
  testButton: $("#test-button"),
  castModels: $("#cast-models"),
  startStatus: $("#start-status"),
  tonightTitle: $("#tonight-title"),
  tonightDetail: $("#tonight-detail"),
  pitchList: $("#pitch-list"),
  ideaInput: $("#idea-input"),
  charCount: $("#char-count"),
  seedInput: $("#seed-input"),
  seedDice: $("#seed-dice"),
  shuffleButton: $("#shuffle-button"),
  lobbyError: $("#lobby-error"),
  lowerThird: $("#lower-third"),
  ltKicker: $("#lt-kicker"),
  ltTitle: $("#lt-title"),
  caption: $("#caption"),
  subName: $("#sub-name"),
  subText: $("#sub-text"),
  transport: $("#transport"),
  progress: $("#progress"),
  progressFill: $("#progress-fill"),
  seek: $("#seek"),
  preview: $("#preview"),
  results: $("#results"),
  chapter: $("#player-chapter"),
  speed: $("#speed"),
  verdict: $("#verdict"),
  dealBoard: $("#deal-board"),
  slideReader: $("#slide-reader"),
  toast: $("#toast"),
  announcer: $("#announcer"),
  transcript: $("#transcript"),
};

const state = {
  config: null,
  view: "lobby",
  mode: "test",
  selection: { pitchId: null, idea: "" },
  soundOn: true,
  episode: null,
  download: null,
  deck: null,
  speech: null,
  deckCanvases: [],
  board: null,
  director: null,
  speed: 1,
  voiceOn: true,
  captions: false,
  graphics: false,
  timeline: [],
  loading: false,
  seeking: false,
  voiceFailed: false,
  captionOverride: null,
};

let studio = null;
let productionRequest = null;
let voice = null;
let deviceVoice = null;
const compactCaptions = matchMedia("(max-width: 599px)");
let captionPhrases = [];
let captionLine = "";
let captionOffset = -1;
const sound = createStudioSound();
const timers = { toast: null, controls: null };
// Like a TV graphic, a lower-third goes out with the cut: it is cleared when
// this test passes for the next beat (null = stays up).
let lowerThirdUntil = null;

// --- Small helpers -----------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function remember(key, value) {
  try {
    localStorage.setItem(`ai-shark-tank:${key}`, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode); the app works without it.
  }
}

function recall(key, fallback) {
  try {
    const raw = localStorage.getItem(`ai-shark-tank:${key}`);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function showToast(message) {
  window.clearTimeout(timers.toast);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  timers.toast = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2400);
}

function sharkById(id) {
  return state.config.sharks.find((shark) => shark.id === id);
}

function colorFor(speakerId) {
  if (speakerId === "founder") {
    return state.episode?.pitch.founder.accent || "#39e0c8";
  }

  return sharkById(speakerId)?.color || "#f6c55b";
}

function stagePitch(pitch) {
  return { ...pitch, askLabel: `Seeking ${formatMoneyShort(pitch.askUsd)} for ${formatPercent(pitch.equityPct)}` };
}

function setView(view) {
  state.view = view;
  elements.body.dataset.view = view;
  elements.stage.dataset.mood = view;
  studio?.setMood(view === "lobby" ? "lobby" : "show");
}

// --- Clock -------------------------------------------------------------------

function formatClock(ms) {
  const total = Math.floor(ms / 1000);
  return [Math.floor(total / 60), total % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

// --- URL -------------------------------------------------------------------------

function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const speed = Number(params.get("speed"));

  return {
    idea: params.get("idea")?.trim(),
    pitchId: params.get("pitch"),
    mode: params.get("mode"),
    seed: Number.parseInt(params.get("seed") || "", 10),
    speed: Number.isFinite(speed) && speed >= 0.25 && speed <= 40 ? speed : null,
    autoplay: params.get("autoplay") === "1",
  };
}

function shareUrl() {
  const params = new URLSearchParams();
  const { pitch, seed } = state.episode;
  params.set("mode", state.mode);
  if (state.mode === "test") {
    if (pitch.custom) params.set("idea", pitch.idea);
    else params.set("pitch", pitch.id);
    params.set("seed", String(seed));
  }
  return `${window.location.origin}/?${params.toString()}`;
}

function syncUrl() {
  const quality = new URLSearchParams(window.location.search).get("quality");
  const keep = quality ? `quality=${quality}` : "";

  if (!state.episode) {
    window.history.replaceState(null, "", keep ? `/?${keep}` : "/");
    return;
  }

  const url = shareUrl().replace(window.location.origin, "");
  window.history.replaceState(null, "", keep ? `${url}&${keep}` : url);
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    showToast("Copy failed. Your browser blocked clipboard access.");
  }
}

// --- Lobby -----------------------------------------------------------------------

function selectedPitch() {
  return state.config.pitches.find((pitch) => pitch.id === state.selection.pitchId) || null;
}

function previewSelection() {
  const pitch = state.selection.idea ? null : selectedPitch();

  elements.stage.dataset.pitch = pitch?.id || "custom";
  if (pitch) {
    $("#episode-number").textContent = "Episode " + String(state.config.pitches.indexOf(pitch)+1).padStart(2,"0");
    $("#episode-terms").textContent = `${formatMoneyShort(pitch.askUsd)} for ${formatPercent(pitch.equityPct)}`;
    elements.tonightTitle.textContent = pitch.startupName;
    elements.tonightDetail.textContent = pitch.tagline;
  } else {
    const idea = state.selection.idea;
    $("#episode-number").textContent = "Custom episode";
    $("#episode-terms").textContent = "";
    elements.tonightTitle.textContent = "Your pitch";
    elements.tonightDetail.textContent = idea ? `${idea[0].toUpperCase()}${idea.slice(1)}` : "Describe a startup and the sharks take it from there.";
  }
}

function renderLineup() {
  elements.pitchList.innerHTML = state.config.pitches
    .map((pitch) => {
      const selected = !state.selection.idea && pitch.id === state.selection.pitchId;
      return `
        <button class="lineup-card" type="button" role="radio" aria-checked="${selected}" tabindex="${selected ? 0 : -1}" data-pitch="${pitch.id}" style="--accent:${pitch.founder.accent}">
          <span class="lineup-icon">${icon(pitch.icon)}</span>
          <span><strong>${escapeHtml(pitch.startupName)}</strong><small>${formatMoneyShort(pitch.askUsd)} for ${formatPercent(pitch.equityPct)}</small></span>
        </button>`;
    })
    .join("");

  if (state.selection.idea) {
    elements.pitchList.querySelector(".lineup-card")?.setAttribute("tabindex", "0");
  }
}

function selectPitch(pitchId, { focus = false } = {}) {
  state.selection.pitchId = pitchId;
  state.selection.idea = "";
  elements.ideaInput.value = "";
  updateCharCount();
  renderLineup();
  previewSelection();
  hideLobbyError();

  if (focus) {
    elements.pitchList.querySelector(`[data-pitch="${pitchId}"]`)?.focus();
  }
}

function updateCharCount() {
  elements.charCount.textContent = `${elements.ideaInput.value.length}/${state.config?.limits.ideaMaxLength ?? 140}`;
}

function readSeed() {
  const seed = Number(elements.seedInput.value);
  return Number.isInteger(seed) && seed >= 1 && seed <= state.config.limits.maxSeed ? seed : null;
}

function renderCast() {
  const actors = [{ id: "founder", displayName: "Founder / presenter" }, ...state.config.sharks];
  elements.castModels.innerHTML = actors.map(actor => {
    const model = state.config.cast[actor.id];
    const label = model.model === "gpt-6.2-sol" ? "GPT-6.2 Sol" : model.model === "claude-opus-5-5" ? "Claude Opus 5.5" : model.model;
    return `<div class="cast-row" data-actor="${actor.id}"><dt>${escapeHtml(actor.displayName)}</dt><dd><span class="model-provider ${model.provider}">${model.provider === "openai" ? "OpenAI" : "Anthropic"}</span>${escapeHtml(label)}</dd></div>`;
  }).join("");
}

function configureVoice(mode) {
  voice?.cancel();
  state.voiceFailed = false;
  voice = mode === "api" ? createOpenAIVoice({
    onError(message) {
      state.voiceOn = false;
      state.voiceFailed = true;
      voice.cancel();
      renderCaptions(true);
      renderTransport();
      showToast(message);
    },
    onActivity(active, speakerId) { if (state.director?.state.status === "playing") studio.setSpeaker(active ? speakerId : null); },
  }) : deviceVoice;
  state.voiceOn = Boolean(voice?.supported && recall("voice", true));
  // Remember an explicit CC choice in silent playback independently of
  // the viewer's usual preference with voices on.
  state.captionOverride = voice?.supported && !state.voiceOn ? recall("mutedCaptions", true) : null;
}

function showLobbyError(message) {
  elements.lobbyError.textContent = message;
  elements.lobbyError.hidden = false;
}

function hideLobbyError() {
  $("#seed-error").hidden = true;
  elements.lobbyError.hidden = true;
}

function setRollLoading(loading) {
  state.loading = loading;
  $("#preparation").hidden = !loading;
  for (const item of document.querySelectorAll(".masthead,.title-card,.studio-footer")) item.inert = loading;
  $("#browse").disabled = !state.config;
  $("#cast-details").disabled = !state.config;
  if (loading) $("#preparation-title").textContent = state.mode === "test" ? elements.tonightTitle.textContent : "Creating your episode";
  $("#test-options").inert = loading || !state.config;
  elements.shuffleButton.disabled = loading || !state.config;
  elements.apiButton.disabled = loading || !state.config?.modes.api.available;
  elements.budgetButton.disabled = loading || !state.config?.modes.budget?.available;
  elements.budgetButton.setAttribute("aria-busy", String(loading && state.mode === "budget"));
  elements.testButton.disabled = loading || !state.config;
  elements.apiButton.setAttribute("aria-busy", String(loading && state.mode === "api"));
  elements.testButton.setAttribute("aria-busy", String(loading && state.mode === "test"));
  elements.startStatus.textContent = loading ? (state.mode === "api" ? "Inventing an idea, building the deck, and preparing the cast. This can take a few minutes…" : state.mode === "budget" ? "Sol is inventing a pitch. Luna and Haiku will play the cast…" : "Preparing the scripted show…") : "";
  $("#availability").textContent = state.config?.modes.api.reason || "";
  $("#cancel-production").hidden = !loading || !productionRequest;
  if (loading) $("#cancel-production").focus({preventScroll:true});
  for(const button of [elements.apiButton,elements.budgetButton]) {
    const mode = button===elements.apiButton ? "api" : "budget";
    const spec = state.config?.modes[mode];
    button.title = spec?.available ? "Generate a new paid episode" : spec?.reason || "Unavailable in this studio";
  }
}

// --- Broadcast graphics -------------------------------------------------------------

function showLowerThird({ kicker, title, color = "#f6c55b", until = null }) {
  lowerThirdUntil = until;
  elements.ltKicker.textContent = kicker;
  elements.ltTitle.textContent = title;
  elements.lowerThird.style.setProperty("--lt-color", color);
  elements.lowerThird.classList.add("is-visible");
}

function hideLowerThird() {
  lowerThirdUntil = null;
  elements.lowerThird.classList.remove("is-visible");
}

function termsFor(offer) {
  const kicker = offer.kicker?.short ? ` + ${offer.kicker.short}` : "";
  return `${formatMoneyFull(offer.cashUsd)} for ${formatPercent(offer.equityPct)}${kicker}`;
}

function namesFor(ids) {
  return ids.map((id) => sharkById(id)?.displayName || id).join(" + ");
}

function graphicForEffect(effect) {
  const ids = effect.sharkIds || (effect.sharkId ? [effect.sharkId] : []);

  switch (effect.type) {
    case "offer":
      return { kicker: `${namesFor(ids)} · Offer`, title: termsFor(effect.offer), color: colorFor(ids[0]) };
    case "revise":
      return { kicker: `${namesFor(ids)} · New offer`, title: termsFor(effect.offer), color: colorFor(ids[0]) };
    case "team":
      return { kicker: `${namesFor(ids)} · Team offer`, title: termsFor(effect.offer), color: colorFor(ids[0]) };
    case "counter":
      return { kicker: `${state.episode.pitch.founder.name} · Counter-offer`, title: termsFor(effect.offer), color: state.episode.pitch.founder.accent };
    case "out":
      return { kicker: namesFor(ids), title: "I'm out", color: "#ff6b6b" };
    case "deal":
      return { kicker: `Deal · ${namesFor(ids)}`, title: termsFor(effect.offer), color: "#f6c55b" };
    case "no_deal":
      return { kicker: "No deal", title: state.episode.pitch.startupName, color: "#ff6b6b" };
    default:
      return null;
  }
}

function setCaption(beat) {
  captionLine = beat.text || "";
  captionOffset = -1;
  captionPhrases = splitCaptions(captionLine, compactCaptions.matches ? 54 : 86);
  const role = beat.speakerId === "founder" ? "Founder" : beat.speakerRole;
  elements.subName.textContent = beat.speakerId === "narrator" ? "Narrator" : `${beat.speakerName} · ${role}`;
  elements.caption.style.setProperty("--who", beat.speakerId === "narrator" ? "#f6c55b" : colorFor(beat.speakerId));
  elements.subText.textContent = "";
  elements.caption.classList.remove("is-visible");
}

function setCaptionText(offset) {
  captionOffset = offset;
  const phrase = captionPhrases.findLast(part => part.start <= offset);
  const label = phrase?.text || "";
  if (elements.subText.textContent !== label) {
    elements.subText.textContent = label;
    elements.caption.classList.toggle("is-visible", Boolean(label));
  }
}

function chapter(beat) {
  switch (beat.kind) {
    case "entrance": case "narration": return "Opening";
    case "pitch": return "The pitch";
    case "demo": return "Product demo";
    case "question": case "answer": return "Questions";
    case "verdict": return "The verdict";
    default: return "Negotiation";
  }
}

function previewLine(line) {
  const beat = state.episode.beats[line - 1];
  return `Line ${line} · ${chapter(beat)} · ${beat.speakerName} · ${formatClock(state.timeline[line-1])}`;
}

function fillProgress(lines) {
  if (state.seeking) return;
  elements.progressFill.style.width = `${100 * lines / state.episode.beats.length}%`;
  const i = Math.floor(lines);
  const ms = state.timeline[i]+(lines-i)*((state.timeline[i+1]||state.timeline[i])-state.timeline[i]);
  const stamp = `${formatClock(ms)} / ${formatClock(state.timeline.at(-1))}`;
  if (elements.timecode.textContent !== stamp) elements.timecode.textContent = stamp;
}

function renderProgress(index) {
  const total = state.episode?.beats.length || 0;
  const done = Math.max(0, Math.min(total, index + 1));
  elements.progress.setAttribute("aria-valuemax", String(total));
  elements.progress.setAttribute("aria-valuenow", String(done));
  elements.progress.setAttribute("aria-valuetext", `Line ${done} of ${total}`);
  const line = Math.min(total, done + 1);
  elements.seek.max = total;
  if (!state.seeking) elements.seek.value = line;
  elements.seek.setAttribute("aria-valuetext", previewLine(line));
  elements.chapter.textContent = `${chapter(state.episode.beats[line - 1])} · ${line} / ${total}`;
  fillProgress(done);
}

// A failed voice must not leave the viewer with a silent pitch. The CC
// control always reflects the visible state and can dismiss the fallback.
function renderCaptions(missing = elements.body.dataset.missingVoice === "true") {
  const enabled = state.captionOverride ?? (state.captions || missing);
  elements.body.dataset.missingVoice = String(missing);
  elements.body.dataset.captions = String(enabled);
  const button = elements.transport.querySelector('[data-action="captions"]');
  button.setAttribute("aria-pressed", String(enabled));
  button.setAttribute("aria-label", enabled ? "Hide captions" : "Show captions");
}

function renderTransport() {
  const status = state.director?.state.status || "idle";
  const toggle = elements.transport.querySelector('[data-action="toggle"]');
  const playing = status === "playing";
  toggle.innerHTML = icon(playing ? "pause" : "play");
  toggle.setAttribute("aria-label", playing ? "Pause" : status === "finished" ? "Show verdict" : "Play");
  toggle.title = status === "finished" ? "Show verdict (Space)" : "Play / pause (Space)";
  elements.results.hidden = status !== "finished";
  elements.body.dataset.playback = status;
  elements.speed.innerHTML = SPEEDS.concat(SPEEDS.includes(state.speed) ? [] : [state.speed])
    .map((speed) => `<button type="button" data-speed="${speed}" aria-pressed="${speed === state.speed}">${speed}×</button>`)
    .join("");
  renderCaptions();
  elements.body.dataset.graphics = String(state.graphics);
  const info = elements.transport.querySelector('[data-action="graphics"]');
  info.setAttribute("aria-pressed", String(state.graphics));
  info.setAttribute("aria-label", state.graphics ? "Hide offer graphics" : "Show offer graphics");
  $("#compact-speed").replaceChildren(...Array.from(elements.speed.children, button => {
    const option = new Option(button.textContent, button.dataset.speed);
    option.selected = Number(option.value) === state.speed;
    return option;
  }));
  const fullscreen = elements.transport.querySelector('[data-action="fullscreen"]');
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.innerHTML = icon(document.fullscreenElement ? "windowed" : "fullscreen");
  fullscreen.setAttribute("aria-label", document.fullscreenElement ? "Leave fullscreen" : "Enter fullscreen");
  const previewButton = $("#sound-preview");
  previewButton.innerHTML = icon(state.soundOn ? "voiceOn" : "voiceOff");
  previewButton.setAttribute("aria-pressed", String(state.soundOn));
  previewButton.title = state.soundOn ? "Mute studio sound" : "Enable studio sound";
  const scoreButton = elements.transport.querySelector('[data-action="score"]');
  scoreButton.innerHTML = icon("music");
  scoreButton.setAttribute("aria-pressed", String(state.soundOn));
  scoreButton.setAttribute("aria-label", state.soundOn ? "Mute studio sound" : "Enable studio sound");
  const voiceButton = elements.transport.querySelector('[data-action="voice"]');
  voiceButton.hidden = !voice?.supported;
  voiceButton.title = voice?.live ? "OpenAI voices" : "Browser voices";
  voiceButton.innerHTML = icon(state.voiceOn ? "voiceOn" : "voiceOff");
  voiceButton.setAttribute("aria-pressed", String(state.voiceOn));
  voiceButton.setAttribute("aria-label", state.voiceOn ? "Turn voices off" : "Turn voices on");
}

function revealControls() {
  elements.body.classList.add("controls-visible");
  window.clearTimeout(timers.controls);
  timers.controls = window.setTimeout(() => elements.body.classList.remove("controls-visible"), 2600);
}

function bindScrubber() {
  const {seek, preview} = elements;
  let lastBeat;
  function showPreview(value) {
    const line = Math.min(Number(seek.max), Math.max(1, value));
    const beat = state.episode.beats[line - 1];
    if (beat !== lastBeat) {
      const shark = sharkById(beat.speakerId);
      const portrait = shark ? `<span class="board-portrait" data-shark="${escapeHtml(shark.id)}" aria-hidden="true"></span>` : "";
      preview.innerHTML = `${portrait}<span class="cue">
          <strong>${escapeHtml(beat.speakerName)}</strong>
          <span><time>${formatClock(state.timeline[line - 1])}</time> ${chapter(beat)} · ${line}</span>
        </span>`;
      lastBeat = beat;
    }
    preview.style.left = `clamp(119px, ${100 * (line - 1) / Math.max(1, seek.max - 1)}%, 100% - 119px)`;
    preview.hidden = false;
  }
  function reset() {
    preview.hidden = true;
    state.seeking = false;
    if (state.director) renderProgress(state.director.state.status === "finished" ? state.episode.beats.length - 1 : state.director.state.index - 1);
  }
  seek.addEventListener("pointermove", event => {
    if (state.seeking || event.pointerType !== "mouse") return;
    const rect = seek.getBoundingClientRect();
    showPreview(1 + Math.round((seek.max - 1) * (event.clientX - rect.left) / rect.width));
  });
  seek.addEventListener("pointerleave", () => { if (!state.seeking) preview.hidden = true; });
  seek.addEventListener("input", () => {
    state.seeking = true;
    showPreview(seek.valueAsNumber);
    elements.progressFill.style.width = `${100 * (seek.value - 1) / Math.max(1, seek.max - 1)}%`;
  });
  seek.addEventListener("change", () => {
    preview.hidden = true;
    state.seeking = false;
    state.director?.seek(seek.valueAsNumber - 1);
    revealControls();
  });
  seek.addEventListener("pointercancel", reset);
  // Dragging back to the same line doesn't fire a change event. Let the
  // native control commit first, then release any uncommitted preview.
  seek.addEventListener("pointerup", () => requestAnimationFrame(() => {
    if (state.seeking) reset();
  }));
  seek.addEventListener("blur", () => { if (state.seeking) reset(); });
}

// --- End slate ---------------------------------------------------------------------

const DIFFICULTY = { easy: "Easy", medium: "Medium", hard: "Hard" };

// Keep the pivotal decisions one click away even on episodes with a
// long transcript. The replay buttons only seek within this episode.
function replayMoments({beats,result}) {
  const first=beats.find(b=>b.effects.some(e=>e.type==='offer' || e.type==='team'));
  const counter=beats.findLast(b=>b.effects.some(e=>e.type==='counter' || e.type==='revise'));
  const exit=beats.findLast(b=>b.effects.some(e=>e.type==='out'));
  const closing=beats.find(b=>b.effects.some(e=>e.type==='deal'||e.type==='no_deal'));
  const moments=[
    [first||beats.find(b=>b.kind==='demo'),first?'First offer':'Demo'],
    [counter||exit,counter?'Counteroffer':'Last exit'],
    [closing,result.outcome==='deal'?'The deal':'Decision'],
  ].filter(([b])=>b).sort(([a],[b])=>a.index-b.index);
  return moments.map(([beat,label])=>`<button type="button" data-moment="${beat.index}"
    aria-label="Replay ${label.toLowerCase()}">${icon('play')}<span>${label}</span><small>${formatClock(state.timeline[beat.index])}</small></button>`).join('');
}

function renderVerdict() {
  const { result, report, pitch } = state.episode;
  const isDeal = result.outcome === "deal";
  const delta = isDeal ? Math.round((result.valuationUsd / result.askValuationUsd - 1) * 100) : 0;
  let note = "Every shark went out.";

  if (isDeal) {
    note =
      delta === 0
        ? "Closed exactly at the asking valuation."
        : `${Math.abs(delta)}% ${delta < 0 ? "below" : "above"} the asking valuation of ${formatMoneyShort(result.askValuationUsd)}.`;
  } else if (result.declinedOffer) {
    note = `${pitch.founder.name} turned down ${formatOfferFull(result.declinedOffer)}.`;
  } else if (result.declinedFrom?.length) {
    note = `${pitch.founder.name} declined the available offers.`;
  }

  elements.verdict.innerHTML = `
    <div class="slate" data-outcome="${result.outcome}">
      <button class="slate-close" type="button" data-action="close-verdict" aria-label="Close verdict">${icon("close")}</button>
      <div class="slate-meta">
        <span class="slate-stamp">${isDeal ? (result.dealType === "Multi-Shark Deal" ? "Multi-shark deal" : "Deal") : "No deal"}</span>
        <span>${escapeHtml(pitch.founder.name)} · Founder</span>
      </div>
      <h2 id="verdict-title">${escapeHtml(result.headline)}</h2>
      <p class="slate-terms">${isDeal ? escapeHtml(formatOfferFull(result.offer)) : "No deal"}</p>
      <p class="slate-note">${escapeHtml(note)}</p>
      <div class="slate-moments" role="group" aria-label="Replay highlights">${replayMoments(state.episode)}</div>
      <ul class="slate-facts">
        <li>Feasibility <b>${report.feasibilityPercent}%</b></li>
        <li>Good business? <b>${report.isGoodBusiness === "yes" ? "Yes" : "No"}</b></li>
        <li>Difficulty <b>${DIFFICULTY[report.difficulty]}</b></li>
        <li>To start <b>${formatMoneyShort(report.minimumInitialInvestmentUsd)}</b></li>
      </ul>
      <p class="slate-risk">${escapeHtml(report.summary)} ${escapeHtml(report.firstSaleNote || report.biggestRisk)}</p>
      <div class="slate-actions">
        <button class="primary" type="button" data-action="replay">${icon("restart")}Watch again</button>
        <button type="button" data-action="new-pitch">${icon("next")}Next pitch</button>
      </div>
      <div class="slate-links">
        <button type="button" data-action="download-report">${icon("download")}Download report</button>
        <button type="button" data-action="download-deck">${icon("download")}Download HTML deck</button>
        ${state.mode === "test" ? `<button type="button" data-action="copy-link">${icon("link")}Copy link</button>` : ""}
        <button type="button" data-action="copy-caption">${icon("copy")}Copy caption</button>
      </div>
      <details class="slate-transcript">
        <summary>Episode transcript</summary>
        <ol>${state.episode.beats.map((beat, index) => `<li>
          <button type="button" data-line="${index}" title="Play from line ${index + 1}">
            ${icon("play")}<span><strong>${escapeHtml(beat.speakerName)}</strong>${escapeHtml(beat.text)}</span>
          </button></li>`).join("")}</ol>
      </details>
    </div>`;
}

function openVerdict() {
  renderVerdict();

  if (!elements.verdict.open) {
    elements.verdict.showModal();
  }

  elements.verdict.scrollTop = 0;
  elements.verdict.querySelector('[data-action="replay"]')?.focus({ preventScroll: true });
}

function closeVerdict() {
  if (elements.verdict.open) {
    elements.verdict.close();
  }
}

// --- Show --------------------------------------------------------------------------

function resetShow() {
  hideLowerThird();
  voice?.cancel();
  sound.clear();
  state.timeline = episodeTimeline(state.episode.beats);
  state.seeking = false;
  elements.preview.hidden = true;
  $("#player-title").textContent = state.episode.pitch.startupName;
  $("#teaser-title").textContent = state.episode.pitch.startupName;
  elements.timecode.textContent = formatClock(0);
  elements.caption.classList.remove("is-visible");
  elements.transcript.innerHTML = "";
  studio.reset();
  studio.setDeck(state.deckCanvases, state.deck);
  voice?.prepare?.(state.episode, state.speech);
  studio.placeFounder("offstage");
  state.board = createBoard(state.episode);
  renderProgress(-1);
}

function appendLine(beat) {
  const item = document.createElement("li");
  item.textContent = `${beat.speakerName}: ${beat.text}`;
  elements.transcript.append(item);
}

// Rebuild only persistent state. Do not synthesize audio, restart the pitch,
// emit old sound cues or announce skipped dialogue to a screen reader.
function restoreScene(history) {
  hideLowerThird();
  studio.reset();
  studio.placeFounder(history.some(beat => beat.kind === "entrance") ? "mark" : "offstage");
  elements.transcript.replaceChildren();
  state.board = createBoard(state.episode);
  for (const beat of history) {
    appendLine(beat);
    state.board = applyBeat(state.board, beat);
  }
  applyStatuses();
  const final = history.flatMap(beat => beat.effects).findLast(e => ["deal", "no_deal"].includes(e.type));
  if (final) {
    if (final.type === "deal") {
      studio.handshake(final.sharkIds[0], 0);
      studio.releaseHandshake();
    }
    showLowerThird(graphicForEffect(final));
  }
}

function applyStatuses(previous) {
  for (const [sharkId, entry] of Object.entries(state.board.sharks)) {
    if (!previous || previous.sharks[sharkId].status !== entry.status) {
      studio.setSharkStatus(sharkId, entry.status, entry);
    }
  }
}

function buildDirector() {
  state.director?.destroy();
  let pitchIntroShown = false;
  let voiceCaptionBeat = null;
  let lastWord = -1;
  let revealOffset = -1;
  let sequence = 0;
  let duration;
  let fraction = 0;
  let reposition = true;
  let reactionAt = Infinity;

  function trackWords(beat, offset, spoken, timing) {
    const start = beat.text.lastIndexOf(" ", Math.max(0, offset - 1)) + 1;
    if (timing) studio.voiceLevel(beat.speakerId,timing);
    if (start !== lastWord && offset<beat.text.length && (!timing || timing.span>0)) {
      lastWord = start;
      const word = beat.text.slice(start).split(/\s/, 1)[0];
      const span=timing?.span ?? (spoken ? undefined : (word.length+.9)/CHARS_PER_SECOND);
      studio.sayWord(beat.speakerId, word, span);
    }
    if (beat.kind === "demo") {
      const cue = /mail truck|treat drawer/i.exec(beat.text);
      if (cue && offset >= cue.index) studio.demoCue(cue[0]);
    }
    if (offset >= reactionAt && offset < beat.text.length) {
      reactionAt = Infinity;
      studio.cutToListener(beat.targetId,beat.index);
    }
    if (spoken && revealOffset >= 0 && offset >= revealOffset) state.director.reveal(beat);
  }
  let jumpedToEnd = false;
  let codaAt = Infinity;

  state.director = createDirector({
    beats: state.episode.beats,
    speed: state.speed,
    hooks: {
      onAdvance(ms) {
        voice?.tick?.();
        studio.advance(ms);
        codaAt-=ms;
        if(codaAt<=0) {
          codaAt=Infinity;
          const won=state.episode.result.outcome==='deal';
          if(!won)studio.setShot('panel');
          if(state.speed<=2)sound.cue(won?'closing':'reflection');
        }
        const { index, stage, elapsed } = state.director.state;
        const { preMs, typeMs, holdMs } = duration;
        const offset = stage === "pre" ? 0 : stage === "typing" ? preMs : preMs + typeMs;
        // Landing an offer can extend a hold. The playhead should never
        // slide backwards while waiting for a voice or an on-air reaction.
        fraction = Math.max(fraction,Math.min(.99, (offset + elapsed) / (preMs + typeMs + holdMs)));
        fillProgress(index + fraction);
      },
      onSeek(history) {
        restoreScene(history);
        reposition = true;
        jumpedToEnd = false;
        pitchIntroShown = false;
      },
      onStatus(status) {
        studio.setPlayback(state.speed, status);
        renderTransport();
      },
      onBeatStart(beat, { index, timing, silent }) {
        duration = timing;
        fraction = 0;
        ++sequence;
        codaAt=Infinity;
        const missing = !voice?.supported || state.voiceFailed || (state.voiceOn && voice.canSpeak && !voice.canSpeak(beat.speakerId));
        renderCaptions(Boolean(missing));
        voiceCaptionBeat = null;
        lastWord = -1;
        reactionAt = Infinity;
        const effect = beat.effects?.[0];
        const term = effect?.offer ? formatPercent(effect.offer.equityPct) : null;
        revealOffset = term ? beat.text.lastIndexOf(term) : effect?.type === "out" ? beat.text.toLowerCase().lastIndexOf("out") : -1;
        renderProgress(index - 1);
        studio.showDeckSlide(deckSlideAtBeat(state.deck, index));

        if (silent) {
          return;
        }
        const paused = state.director.state.status === "paused";
        if (state.voiceOn && !paused) { voice?.prefetch?.(beat); voice?.prefetch?.(state.episode.beats[index + 1]); }

        if (lowerThirdUntil?.(beat)) {
          hideLowerThird();
        }

        if (index === 0 && !paused) sound.cue("opening");
        if (!paused && state.speed<=2 && ['ask','counter','team','revise'].includes(beat.kind))sound.cue('tension');
        if (beat.kind==='verdict')codaAt=timing.preMs+Math.max(940,timing.typeMs-1450);
        const slide = state.deck?.slides[deckSlideAtBeat(state.deck, index)];
        const shot = beat.kind === "answer" && slide?.beatId === beat.id
          ? { name: "deck" } : studio.shotForBeat(beat);
        const covered=studio.directBeat(beat,state.episode.beats,shot,timing);
        if (!covered && shot.name!=="deck" && sharkById(beat.targetId)) reactionAt = listenerCut(beat);
        setCaption(beat);

        if (beat.kind === "entrance") {
          elements.caption.classList.remove("is-visible");
          studio.setSpeaker(null);
          studio.walkTo("mark", timing.preMs);
        } else if (timing.thinks) {
          studio.setSpeaker(beat.speakerId, { phase: "thinking", lookAt: beat.targetId });
        } else {
          studio.setSpeaker(beat.speakerId, { phase: voice?.live && state.voiceOn ? "waiting" : "speaking", lookAt: beat.targetId });
        }

        if (beat.kind === "demo") {
          showLowerThird({
            kicker: "Product demo",
            title: state.episode.pitch.productName,
            color: state.episode.pitch.founder.accent,
            until: next => next.kind !== "demo",
          });
        }
        if (beat.kind === "pitch" && !pitchIntroShown) {
          pitchIntroShown = true;
          const { pitch } = state.episode;
          showLowerThird({
            kicker: `${pitch.startupName} · ${pitch.founder.name}, founder`,
            title: `Seeking ${formatMoneyFull(pitch.askUsd)} for ${formatPercent(pitch.equityPct)}`,
            color: pitch.founder.accent,
            until: (next) => next.kind !== "pitch",
          });
        }

        if (paused && beat.kind !== "entrance") setCaptionText(0);
        if (beat.kind === "verdict" && state.episode.result.outcome !== "deal") {
          studio.walkTo("offstage", 2600);
        }
        if (paused || reposition) studio.snapPose();
        reposition = false;
      },
      onTypingStart(beat) {
        setCaptionText(0);
        if (beat.kind === "entrance") {
          studio.placeFounder("mark");
          studio.setShot("founder-close", "founder");
        }
        studio.setSpeaker(beat.speakerId, { phase: voice?.live && state.voiceOn ? "waiting" : "speaking", lookAt: beat.targetId });
      },
      onType(beat, text) {
        if (voiceCaptionBeat !== beat) {
          trackWords(beat, text.length, false);
          setCaptionText(text.length);
        }
      },
      onLanded(beat, { silent }) {
        const previous = state.board;
        state.board = applyBeat(state.board, beat);
        applyStatuses(previous);
        appendLine(beat);

        if (silent) {
          jumpedToEnd = true;
          return;
        }

        if (voiceCaptionBeat !== beat) setCaptionText(beat.text.length);
        elements.announcer.textContent = `${beat.speakerName}: ${beat.text}`;

        // Let the viewer see a listener absorb an offer before the reply.
        if (beat.effects.some(e=>['offer','team','revise','counter'].includes(e.type))) studio.landedReaction(beat);
        for (const effect of beat.effects) {
          if (state.director.state.status==="playing") sound.cue(effect.type);
          const graphic = graphicForEffect(effect);

          if (graphic) {
            const isFinal = effect.type === "deal" || effect.type === "no_deal";
            showLowerThird({ ...graphic, until: isFinal ? null : () => true });
          }

          if (effect.type === "deal") {
            studio.handshake(effect.sharkIds[0]);
          }
        }
      },
      onBeatEnd() {
        studio.setSpeaker(null);
      },
      onSpeak(beat, speed) {
        if (!state.voiceOn) return null;
        if (!voice.available || (voice.canSpeak && !voice.canSpeak(beat.speakerId))) return null;
        // Some installed voices never emit word boundaries. Keep animating
        // pronunciation and captions on the script clock until a cue arrives.
        voiceCaptionBeat = voice.live ? beat : null;
        const director = state.director;
        const version = sequence;
        const onWord = (offset,timing) => {
          if (state.director !== director || version !== sequence) return;
          voiceCaptionBeat = beat;
          if (!voice.live) director.speechProgress(beat);
          trackWords(beat, offset, !voice.live,timing);
          setCaptionText(offset);
        };
        const speech = voice.live ? voice.speak(beat.speakerId, beat.text, speed, beat.id, onWord)
          : voice.speak(beat.speakerId, beat.text, speed, onWord);
        return speech.then(result => {
          if (state.director === director && version === sequence) {
            if (!state.voiceOn && !state.voiceFailed) {
              voiceCaptionBeat = null;
              return;
            }
            if (result === "unavailable" || state.voiceFailed) {
              voiceCaptionBeat = null;
              renderCaptions(true);
              setCaptionText(Math.max(0, lastWord));
              return;
            }
            if (voiceCaptionBeat !== beat) return;
            setCaptionText(beat.text.length);
            trackWords(beat, beat.text.length, false);
            studio.setSpeaker(null);
          }
        });
      },
      onSpeechTimeout: voice.live ? undefined : () => {
        voiceCaptionBeat = null;
        renderCaptions(true);
        voice.cancel();
      },
      onPause() {
        sound.pause();
        voice?.pause();
      },
      onResume() {
        if(voice?.live)lastWord=-1;
        sound.resume();
        voice?.resume();
      },
      onSkip(beat) {
        ++sequence;
        if (beat.kind === "entrance") studio.placeFounder("mark");
        sound.clear();
        voice?.cancel();
      },
      onFinish() {
        ++sequence;
        if (jumpedToEnd) {
          studio.reset();
          applyStatuses();
          const verdict = state.episode.beats.at(-1);
          const deal = state.episode.result.outcome === "deal";
          const winner = state.episode.result.sharkIds?.[0];
          if (deal && winner) {
            studio.handshake(winner, 0);
            studio.releaseHandshake();
          } else {
            studio.placeFounder("offstage");
            studio.setShot("panel");
          }
          setCaption(verdict);
          setCaptionText(verdict.text.length);
          const finalEffect = state.episode.beats.flatMap(beat => beat.effects).findLast(e => ["deal", "no_deal"].includes(e.type));
          if (finalEffect) showLowerThird(graphicForEffect(finalEffect));
        }
        renderProgress(state.episode.beats.length - 1);
        studio.setSpeaker(null);
        if (jumpedToEnd) studio.snapPose();
        renderTransport();
      },
    },
  });

  renderTransport();
}

function playEpisode() {
  closeVerdict();
  resetShow();
  buildDirector();
  state.director.play();
  revealControls();
}

async function prepareStudio(episode) {
  let panelReady;
  if (!studio) {
    const { createStudio } = await import("./studio/studio.js");
    studio = createStudio({ mount: elements.stage, onFootfall: sound.footfall });
    panelReady = studio.setSharks(state.config.sharks);
  }
  // Load the local meshes before starting the clock or rendering the first shot.
  await Promise.all([panelReady, studio.setPitch(stagePitch(episode.pitch), episode.seed)]);
  if (panelReady) {
    elements.startStatus.textContent = "Lighting the stage…";
    await new Promise(resolve => requestAnimationFrame(resolve));
    await studio.prime(() => {
      elements.startStatus.textContent = "Rendering the opening shot…";
    });
  }
}

async function productionResult(response) {
  if (!response.headers.get("content-type")?.includes("application/x-ndjson")) return response.json();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const {done, value} = await reader.read();
    if (done) throw new Error("The connection closed before the episode was ready.");
    buffer += value;
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const event = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (event.type === "progress") elements.startStatus.textContent = event.message;
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "episode") return event.payload;
    }
  }
}

async function rollCameras(mode = "test") {
  if (!state.config || state.loading) {
    return;
  }

  const body = { mode };
  if (mode === "test") {
    const seed = readSeed();
    if (seed === null) {
      $("#seed-error").textContent = "Choose a whole number from 1 to " + state.config.limits.maxSeed + " for the replay seed.";
      $("#seed-error").hidden = false;
      if (!$("#casting").open) $("#browse").click();
      elements.seedInput.focus();
      return;
    }
    const { idea, pitchId } = state.selection;
    if (idea) Object.assign(body, { idea, seed });
    else if (pitchId !== state.config.pitches[0].id || seed !== state.config.defaults.seed) {
      Object.assign(body, { pitchId, seed });
    }
  }
  $("#casting").close();
  state.mode = mode;
  sound.activate();
  configureVoice(mode);
  void voice?.unlock?.().catch(() => {});
  hideLobbyError();
  productionRequest = new AbortController();
  setRollLoading(true);

  try {
    const response = await fetch("/api/episodes", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: mode === "test" ? "application/json" : "application/x-ndjson" },
      signal: productionRequest.signal,
      body: JSON.stringify(body),
    });
    const payload = await productionResult(response);
    if (productionRequest.signal.aborted) return;

    if (!response.ok || !payload?.episode) {
      throw new Error(payload?.detail || "The studio could not produce that episode.");
    }

    $("#cancel-production").hidden = true;
    elements.startStatus.textContent = "Setting up the studio…";
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const [deckCanvases] = await Promise.all([renderPitchDeck(payload.deck), prepareStudio(payload.episode)]);
    state.deck = payload.deck;
    state.deckCanvases = deckCanvases;
    state.speech = payload.speech;
    state.episode = payload.episode;
    state.download = payload.download;
    setView("show");
    syncUrl();
    playEpisode();
  } catch (error) {
    if (!productionRequest.signal.aborted) showLobbyError(error instanceof Error ? error.message : "The studio could not produce that episode.");
  } finally {
    productionRequest = null;
    setRollLoading(false);
  }
}

function backToLobby() {
  closeVerdict();
  state.director?.destroy();
  state.director = null;
  voice?.cancel();
  hideLowerThird();
  elements.caption.classList.remove("is-visible");
  studio.reset();
  studio.setDeck([]);
  state.speech = null;
  state.deck = null;
  state.deckCanvases = [];
  state.episode = null;
  sound.clear();
  $("#casting").close();
  state.timeline = [];
  syncUrl();
  setView("lobby");
  previewSelection();
}

function downloadReport(download = state.download) {
  if (!download) {
    return;
  }

  const blob = new Blob([download.content], { type: download.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = download.fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Downloaded ${download.fileName}`);
}

// --- Events ------------------------------------------------------------------------

function handleTransportAction(action) {
  const director = state.director;

  switch (action) {
    case "toggle":
      if (director?.state.status === "finished") {
        openVerdict();
      } else {
        director?.toggle();
      }
      break;
    case "next":
      director?.next();
      break;
    case "previous":
      director?.seek(director.state.index - 1);
      break;
    case "finish":
      director?.finish();
      openVerdict();
      break;
    case "board":
      openBoard();
      break;
    case "restart":
      playEpisode();
      break;
    case "captions":
      state.captionOverride = elements.body.dataset.captions !== "true";
      if (state.voiceOn || !voice?.supported || state.voiceFailed) {
        state.captions = state.captionOverride;
        remember("captions", state.captions);
      } else {
        remember("mutedCaptions", state.captionOverride);
      }
      renderCaptions();
      break;
    case "graphics":
      state[action] = !state[action];
      remember(action, state[action]);
      renderTransport();
      break;
    case "fullscreen":
      if (document.fullscreenEnabled) {
        const transition = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        transition.catch(() => showToast("Fullscreen is unavailable in this window."));
      }
      break;
    case "score":
      state.soundOn = !state.soundOn;
      remember("sound", state.soundOn);
      sound.setEnabled(state.soundOn);
      if (state.soundOn) sound.activate();
      renderTransport();
      break;
    case "voice":
      if (!voice?.supported) break;
      state.voiceOn = !state.voiceOn;
      state.voiceFailed = false;
      // Muting reveals captions without overwriting the saved CC choice.
      state.captionOverride = state.voiceOn ? null : true;
      if (!state.voiceOn) remember("mutedCaptions", true);
      renderCaptions(Boolean(state.voiceOn && voice.canSpeak && !voice.canSpeak(director?.state.beat.speakerId)));
      remember("voice", state.voiceOn);
      if (state.voiceOn) void voice?.unlock?.().catch(() => {});

      if (!state.voiceOn) {
        voice?.cancel();
      }

      renderTransport();
      showToast(state.voiceOn ? (voice.live ? "OpenAI voices on" : voice.available ? "Browser voices on" : "No installed device voice available") : "Voices off");
      break;
    case "exit":
      backToLobby();
      break;
    default:
      break;
  }
}

// Closing a dialog normally returns focus to its opener. After a replay,
// that could make Space skip straight to the verdict or reopen the board.
function focusPlayback() {
  elements.transport.focus({ preventScroll: true });
}

const openBoard = bindDealBoard(elements.dealBoard, state, { escapeHtml, revealControls, focusPlayback });
const openSlides = bindSlideReader(elements.slideReader, $("#read-slide"), state, {icon,revealControls});

function bindEvents() {
  compactCaptions.addEventListener("change", () => {
    captionPhrases = splitCaptions(captionLine, compactCaptions.matches ? 54 : 86);
    if (captionOffset >= 0 && state.view === "show") setCaptionText(captionOffset);
  });
  bindScrubber();
  elements.results.addEventListener("click", openVerdict);
  let firstTap = false;
  elements.stage.addEventListener("pointerdown", event => {
    firstTap = event.pointerType === "touch" && state.director?.state.status === "playing" &&
      !elements.body.classList.contains("controls-visible");
  });
  elements.stage.addEventListener("click", () => {
    if (!firstTap && state.view === "show") handleTransportAction("toggle");
    firstTap = false;
  });
  $("#sound-preview").addEventListener("click", () => handleTransportAction("score"));
  $("#browse").addEventListener("click", () => {
    $("#casting").showModal();
    $(".title-card").setAttribute("aria-hidden", "true");
    $("#pitch-list [aria-checked=true]")?.focus({preventScroll:true});
  });
  $("#cast-details").addEventListener("click", () => $("#cast-roster").showModal());
  $("#casting").addEventListener("close", () => $(".title-card").removeAttribute("aria-hidden"));
  $("#play-selection").addEventListener("click", () => void rollCameras());
  for (const sheet of document.querySelectorAll(".studio-sheet")) {
    const dismiss=sheet.querySelector("[data-dismiss]");
    dismiss.innerHTML=icon("close");
    dismiss.addEventListener("click",()=>sheet.close());
    sheet.addEventListener("click",event=>{
      if (event.target!==sheet) return;
      const rect=sheet.getBoundingClientRect();
      if (event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom) sheet.close();
    });
  }
  $("#cancel-production").addEventListener("click", () => productionRequest?.abort());
  function setSpeed(speed) {
    state.speed = speed;
    state.director?.setSpeed(speed);
    studio.setPlayback(speed, state.director?.state.status);
    renderTransport();
  }
  $("#compact-speed").addEventListener("change", event => setSpeed(Number(event.target.value)));
  document.addEventListener("fullscreenchange", renderTransport);
  elements.apiButton.addEventListener("click", () => void rollCameras("api"));
  elements.budgetButton.addEventListener("click", () => void rollCameras("budget"));
  elements.testButton.addEventListener("click", () => void rollCameras("test"));
  elements.transport.addEventListener("click", (event) => {
    const speedButton = event.target.closest("[data-speed]");

    if (speedButton) {
      setSpeed(Number(speedButton.dataset.speed));
      return;
    }

    const actionButton = event.target.closest("[data-action]");

    if (actionButton) {
      handleTransportAction(actionButton.dataset.action);
    }
  });

  for (const type of ["pointermove", "pointerdown", "touchstart"]) {
    window.addEventListener(type, () => state.view === "show" && revealControls(), { passive: true });
  }

  elements.pitchList.addEventListener("click", (event) => {
    const card = event.target.closest("[data-pitch]");

    if (card) {
      selectPitch(card.dataset.pitch);
    }
  });

  elements.pitchList.addEventListener("keydown", (event) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

    if (!(event.key in keys)) {
      return;
    }

    event.preventDefault();
    const ids = state.config.pitches.map((pitch) => pitch.id);
    const current = Math.max(0, ids.indexOf(state.selection.pitchId));
    selectPitch(ids[(current + keys[event.key] + ids.length) % ids.length], { focus: true });
  });

  elements.ideaInput.addEventListener("input", () => {
    state.selection.idea = elements.ideaInput.value.trim();
    updateCharCount();
    renderLineup();
    previewSelection();
    hideLobbyError();
  });

  elements.ideaInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void rollCameras();
    }
  });

  function randomSeed() {
    const max = state.config.limits.maxSeed;
    const previous = readSeed();
    const next = 1 + Math.floor(Math.random() * max);
    elements.seedInput.value = String(previous === next ? 1 + (next % max) : next);
    hideLobbyError();
  }
  elements.seedInput.addEventListener("input", hideLobbyError);
  elements.seedDice.addEventListener("click", randomSeed);
  elements.shuffleButton.addEventListener("click", () => {
    const choices = state.config.pitches.filter(pitch => pitch.id !== state.selection.pitchId);
    const pitch = choices[Math.floor(Math.random() * choices.length)] || state.config.pitches[0];
    randomSeed();
    selectPitch(pitch.id);
  });

  elements.verdict.addEventListener("click", (event) => {
    const replay = event.target.closest("[data-line],[data-moment]");
    if (replay) {
      closeVerdict();
      state.director.seek(Number(replay.dataset.line ?? replay.dataset.moment));
      focusPlayback();
      revealControls();
      return;
    }
    if (event.target === elements.verdict) {
      closeVerdict();
      return;
    }

    switch (event.target.closest("[data-action]")?.dataset.action) {
      case "close-verdict":
        closeVerdict();
        break;
      case "download-deck":
        downloadReport(state.deck?.download);
        break;
      case "download-report":
        downloadReport();
        break;
      case "copy-caption":
        void copyText(state.episode.socialCaption, "Caption copied");
        break;
      case "copy-link":
        void copyText(shareUrl(), "Episode link copied");
        break;
      case "replay":
        playEpisode();
        focusPlayback();
        break;
      case "new-pitch":
        backToLobby();
        $("#browse").click();
        break;
      default:
        break;
    }
  });

  document.addEventListener("keydown", (event) => {
    if (elements.slideReader.open || event.target.closest?.("#slide-reader")) return;
    if (elements.dealBoard.open) {
      if (event.key.toLowerCase()==="b") elements.dealBoard.close();
      return;
    }
    if (state.view !== "show" || elements.verdict.open) {
      return;
    }

    // Preserve the range control's native arrows. Single-letter player
    // shortcuts stay available immediately after dragging the timeline.
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target === elements.seek) {
      const jump = event.shiftKey && ["ArrowLeft", "ArrowRight"].includes(event.key);
      if (!jump && !/^[a-z ]$/i.test(event.key)) return;
      if (jump) event.preventDefault();
    } else if (event.target.closest?.("select, input, textarea") ||
        (event.key === " " && event.target.closest?.("button"))) {
      return;
    }

    revealControls();

    if (event.key === " ") {
      event.preventDefault();
      if (!event.repeat) handleTransportAction("toggle");
    } else if (event.key === "ArrowRight" && event.shiftKey) {
      handleTransportAction("finish");
    } else if (event.key === "ArrowRight") {
      handleTransportAction("next");
    } else if (event.key === "ArrowLeft") {
      handleTransportAction(event.shiftKey ? "restart" : "previous");
    } else if (event.key.toLowerCase() === "i") {
      handleTransportAction("graphics");
    } else if (event.key.toLowerCase() === "b") {
      handleTransportAction("board");
    } else if (event.key.toLowerCase() === "d") {
      openSlides();
    } else if (event.key.toLowerCase() === "f" && !event.metaKey && !event.ctrlKey) {
      handleTransportAction("fullscreen");
    } else if (event.key.toLowerCase() === "c" && !event.metaKey && !event.ctrlKey) {
      handleTransportAction("captions");
    } else if (event.key.toLowerCase() === "r" && !event.metaKey && !event.ctrlKey) {
      handleTransportAction("restart");
    }
  });
}

// --- Boot --------------------------------------------------------------------------

function renderStaticLabels() {
  elements.shuffleButton.innerHTML = icon("dice") + "Surprise me";
  elements.seedDice.innerHTML = icon("dice");
  $("#play-selection").innerHTML = icon("play")+"Watch episode";
  for (const [action, name] of Object.entries({ restart: "restart", previous: "next", toggle: "play", next: "next", finish: "verdict", board: "board", exit: "exit" })) {
    elements.transport.querySelector(`[data-action="${action}"]`).innerHTML = icon(name);
  }

  setRollLoading(false);
}

async function boot() {
  renderStaticLabels();
  const response = await fetch("/api/config");

  if (!response.ok) {
    throw new Error("Could not load the studio configuration.");
  }

  state.config = await response.json();
  deviceVoice = createVoice({ sharks: state.config.sharks });
  configureVoice("test");
  renderCast();

  const url = readUrl();
  state.speed = url.speed ?? 1;
  state.captions = Boolean(recall("captions", false));
  state.graphics = Boolean(recall("graphics", false));
  state.soundOn = Boolean(recall("sound", true));
  sound.setEnabled(state.soundOn);
  const scripted = !url.mode || url.mode === "test";
  const pitch = scripted && state.config.pitches.find(p => p.id === url.pitchId);
  const { ideaMaxLength, maxSeed } = state.config.limits;
  state.selection.pitchId = pitch?.id || state.config.pitches[0].id;
  state.selection.idea = scripted && url.idea ? url.idea.slice(0, ideaMaxLength) : "";
  elements.ideaInput.maxLength = ideaMaxLength;
  elements.ideaInput.value = state.selection.idea;
  elements.seedInput.max = String(maxSeed);
  elements.seedInput.value = String(scripted && url.seed >= 1 ? Math.min(url.seed, maxSeed) : state.config.defaults.seed);
  updateCharCount();
  renderLineup();
  previewSelection();
  renderTransport();
  bindEvents();
  setRollLoading(false);
  setView("lobby");
  elements.body.classList.add("is-ready");

  if (scripted && url.autoplay && (pitch || state.selection.idea)) {
    await rollCameras();
  }
}

boot().catch((error) => {
  console.error(error);
  elements.startStatus.textContent = "";
  showLobbyError(state.config ? "The 3D studio could not load. Reload the page to try again." : "The studio is offline. Check that the server is running, then reload.");
});

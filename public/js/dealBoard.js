import { formatOfferFull, formatOfferShort, formatMoneyShort, impliedValuation } from "/shared/format.js";
import { icon } from "./icons.js";

const labels = {
  waiting: "Listening", out: "Out", offer: "Offer", countered: "Counter",
  team: "Together", deal: "Deal", declined: "Declined",
};

// The board is a snapshot of what has aired. A line can be replayed only
// after its effect lands. In particular, never consult episode.result here.
export function bindDealBoard(dialog, state, { escapeHtml: html, revealControls, focusPlayback }) {
  let pausedForBoard = false;
  let director = null;

  dialog.addEventListener("close", () => {
    if (pausedForBoard && director === state.director) director.play();
    pausedForBoard = false;
    revealControls();
  });
  dialog.addEventListener("click", event => {
    const choice = event.target.closest("[data-revisit]");
    if (choice) {
      pausedForBoard = false;
      dialog.close();
      director.seek(Number(choice.dataset.revisit));
      director.play();
      focusPlayback();
    } else if (event.target.closest("[data-return]")) {
      dialog.close();
    } else if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientY < rect.top || event.clientX > rect.right || event.clientY > rect.bottom) dialog.close();
    }
  });

  return function open() {
    if (!state.board || !state.director || dialog.open) return;
    director = state.director;
    const {status, index, landed} = director.state;
    pausedForBoard = status === "playing";
    if (pausedForBoard) director.pause();
    const { board, episode } = state;
    const aired = episode.beats.slice(0, index + Number(landed));
    const ask = board.ask;
    const valuation = impliedValuation(ask.cashUsd, ask.equityPct);
    const row = shark => {
      const entry = board.sharks[shark.id];
      const last = aired.findLastIndex(beat => beat.effects?.some(effect =>
        effect.sharkId === shark.id || effect.sharkIds?.includes(shark.id)));
      const partners = entry.partners.map(id => episode.sharks.find(s => s.id===id)?.displayName).filter(Boolean);
      const message = [];
      if (partners.length) message.push("With " + partners.join(" + "));
      if (entry.offer) message.push(formatOfferFull(entry.offer));
      if (entry.counter) message.push("Founder countered with " + formatOfferFull(entry.counter));
      if (!message.length) message.push(entry.status === "out" ? "Passed on the pitch" : shark.persona);
      const content = `
        <span class="board-portrait" data-shark="${html(shark.id)}" aria-hidden="true"></span>
        <span class="board-detail">
          <strong>${html(shark.displayName)}</strong>
          ${message.map(text => `<span>${html(text)}</span>`).join("")}
        </span>
        <span class="board-state">${labels[entry.status]}${last >= 0 ? icon("restart") : ""}</span>`;
      const tag = last >= 0 ? "button" : "div";
      const replay = last < 0 ? "" : `type="button" data-revisit="${last}" title="Replay line ${last+1}"`;
      return `<${tag} class="board-row" data-status="${entry.status}" ${replay}>${content}
        ${last>=0 ? `<span class="sr-only">Replay line ${last+1}</span>` : ""}
      </${tag}>`;
    };
    dialog.innerHTML = `
      <header><h2 id="board-title">Deal board</h2>
        <button type="button" data-return aria-label="Close deal board" autofocus>${icon("close")}</button>
      </header>
      <section class="board-pitch">
        <p>${html(episode.pitch.startupName)} · Original ask</p>
        <strong>${html(formatOfferShort(ask))}</strong>
        <span>${valuation ? formatMoneyShort(valuation) + " implied valuation" : ""}</span>
      </section>
      <div class="board-list">${episode.sharks.map(row).join("")}</div>
      <button class="board-return" type="button" data-return>
        ${pausedForBoard ? icon("play")+"Resume episode" : "Back to episode"}
      </button>`;
    dialog.showModal();
    dialog.scrollTop = 0;
  };
}

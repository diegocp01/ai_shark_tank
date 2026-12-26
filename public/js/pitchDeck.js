// Render sanitized HTML with the browser's own layout engine, then use that
// canvas as a normal 3D texture (perspective, occlusion and reflections intact).
export async function renderPitchDeck(deck) {
  if (!deck?.slides?.length) throw new Error("The presentation is missing.");
  return Promise.all(deck.slides.map(async (slide) => {
    const template = document.createElement("template");
    template.innerHTML = slide.html;
    const root = document.createElement("div");
    root.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    root.style.cssText = `width:${deck.width}px;height:${deck.height}px;overflow:hidden;background:#101f28;color:#f6f1e7;font-family:Arial;box-sizing:border-box`;
    root.append(template.content);
    const markup = new XMLSerializer().serializeToString(root);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${deck.width}" height="${deck.height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = deck.width;
    canvas.height = deck.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas;
  }));
}

// Render the same sanitized slide as resizable text, without carrying over
// its fixed 1280 px layout. Keep all content in the original reading order.
function readableCopy(slide,brand) {
  const template = document.createElement("template");
  template.innerHTML = slide.html;
  for (const child of template.content.querySelectorAll("[style]")) child.removeAttribute("style");
  const name=template.content.querySelector("header > span:first-child");
  if(name && name.textContent.trim()===brand) name.remove();
  return template.content;
}

// A 1280 px texture squeezed onto a phone makes 30 px type just 7 px tall.
// Set a short, live-text version in the same space. The slide reader keeps
// the complete text and any custom layout's original reading order.
export function slideInset(slide) {
  const copy = readableCopy(slide);
  const inset = document.createElement("article");
  inset.setAttribute("aria-hidden","true");
  const addText = (parent,tag,text) => {
    const element = document.createElement(tag);
    element.textContent = text.trim();
    parent.append(element);
    return element;
  };
  const heading = copy.querySelector("h1,h2,h3")?.textContent.trim();
  copy.querySelectorAll("header,footer,h1,h2,h3").forEach(node => node.remove());
  const metrics = Array.from(copy.querySelectorAll("div > strong:first-child + p:last-child"));
  const body = addText(inset, "div", "");
  if (metrics.length === 3) {
    addText(body,"small",slide.title);
    const row = addText(body,"div","");
    for (const label of metrics) {
      const cell = addText(row, "div", "");
      addText(cell, "strong", label.previousElementSibling.textContent);
      addText(cell, "span", label.textContent);
      label.parentElement.remove();
    }
  } else {
    addText(body,"h2",heading || slide.title);
  }
  const paragraphs = Array.from(copy.querySelectorAll("p,li"), el => el.textContent.trim()).filter(Boolean);
  const detail = paragraphs.join(" · ") || copy.textContent.trim();
  if (detail) addText(body,"p",detail);
  if (metrics.length !== 3 && slide.title !== heading) addText(body,"small",slide.title);
  return inset;
}

export function bindSlideReader(dialog, button, state, {icon, revealControls}) {
  const section = dialog.querySelector("#slide-copy");
  const previous = dialog.querySelector("[data-prev]");
  const next = dialog.querySelector("[data-next]");
  const back = dialog.querySelector(".slide-back");
  let director, resume = false, index = 0, latest = 0;
  previous.innerHTML = next.innerHTML = icon("next");
  dialog.querySelector("header button").innerHTML = icon("close");

  function show(value) {
    index = Math.max(0, Math.min(latest, value));
    const slide = state.deck.slides[index];
    previous.disabled = index === 0;
    next.disabled = index === latest;
    dialog.querySelector("#slide-counter").textContent = (index+1) + " / " + (latest+1);
    section.setAttribute("aria-label", slide.title);
    section.replaceChildren(readableCopy(slide,state.episode.pitch.startupName));
    section.scrollTop = 0;
  }

  function open() {
    if (!state.deck || !state.director || dialog.open || state.view !== "show") return;
    director = state.director;
    const {status, index:beatIndex} = director.state;
    if (status !== "playing" && status !== "paused") return;
    resume = status === "playing";
    if (resume) director.pause();
    // Slides become available when their cue airs. Going back to the
    // opening of an episode must also rewind the set of available slides.
    latest = state.deck.slides.findLastIndex(slide => slide.beatIndex <= beatIndex);
    if (latest < 0) latest = 0;
    dialog.querySelector("#slide-brand").textContent = state.episode.pitch.startupName;
    back.innerHTML = resume ? icon("play")+"Resume" : "Back to pitch";
    show(latest);
    dialog.showModal();
  }
  button.addEventListener("click",open);
  previous.addEventListener("click",()=>show(index-1));
  next.addEventListener("click",()=>show(index+1));
  dialog.addEventListener("click",event=>{
    if (event.target.closest("[data-close]")) dialog.close();
    else if (event.target === dialog) {
      const rect=dialog.getBoundingClientRect();
      if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener("keydown",event=>{
    if (event.key === "ArrowRight") show(index+1);
    if (event.key === "ArrowLeft") show(index-1);
    if (event.key.toLowerCase() === "d" && !event.metaKey && !event.ctrlKey) dialog.close();
  });
  dialog.addEventListener("close",()=>{
    if (resume && state.director === director) director.play();
    resume = false;
    revealControls();
  });
  return open;
}

// The portrait wall uses the same animated meshes and chair as the episode.
// One renderer and an orbit shared by five viewports keep comparisons aligned.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCharacter } from "./studio/character.js";
import { leadingSide } from "./studio/gesture.js";
import { stageDeal } from "./cast-deal.js";
import { castFounder, restingPose } from "./studio/body.js";
import { chairMaterials, loungeChair } from "./studio/set.js";
import { contactTexture } from "./studio/textures.js";
import { icon } from "./icons.js";

const main = document.querySelector("main");
const mount = document.querySelector("#portrait");
const status = document.querySelector("#status");
const angle = document.querySelector("#angle");
const quarter = document.querySelector("#quarter");
const lineup = document.querySelector("#lineup");
const actors = [...document.querySelectorAll("[data-actor]")];
const modes = [...document.querySelectorAll("[data-mode]")];
const gestures = [...document.querySelectorAll("[data-gesture]")];
const replay = document.querySelector("#replay");
const timeline = document.querySelector("#deal-time");
const founder = document.querySelector("#founder");
const details = [...document.querySelectorAll("[data-detail]")];
const frames = [...document.querySelectorAll("button[data-frame]")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// Quality is a renderer preference everywhere in the studio. Only an
// explicit archive link should replace the current cast with legacy rigs.
const archive = new URLSearchParams(location.search).get("archive") === "blender";
if (archive) {
  document.querySelector("button[data-frame=hands]").hidden = true;
  document.querySelector("button[data-frame=deal]").hidden = true;
  document.querySelector("header > span").textContent = "Blender archive";
  document.title = "Blender archive · AI Shark Tank";
}

async function start() {
  const response = await fetch("/api/config");
  if (!response.ok) throw Error("Failed to load the cast.");
  const { sharks, pitches = [] } = await response.json();
  for (const pitch of pitches) founder.add(new Option(pitch.founder.name,pitch.id));
  if (!pitches.length) document.querySelector("button[data-frame=deal]").hidden = true;
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  // This renderer clears manually before drawing the five viewports. Set
  // transparency before that first clear, including for a single still.
  renderer.setClearColor(0x000000,0);
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software = info && /SwiftShader|llvmpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  renderer.setPixelRatio(Math.min(devicePixelRatio, software ? 1 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .96;
  renderer.autoClear = false;
  mount.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(10, 1, .02, 55);
  const rig = new THREE.PerspectiveCamera();
  rig.position.set(0, 0, 1);
  const orbit = new OrbitControls(rig, renderer.domElement);
  orbit.enablePan = false;
  orbit.minDistance = .48;
  orbit.maxDistance = 2.25;
  orbit.minPolarAngle = 1.01;
  orbit.maxPolarAngle = 1.97;
  orbit.rotateSpeed = .55;
  orbit.zoomSpeed = .81;

  scene.add(new THREE.HemisphereLight("#fceee7", "#e9cede", .86));
  for (const [color, strength, x,y,z] of [
    ["#fff1e2",2.65,-3,3.8,5], ["#d7e4ff",.96,3,1,2], ["#ffdae0",2.1,1,1,-2],
  ]) {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(x,y,z);
    scene.add(light);
  }

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(.89,.65),
    new THREE.MeshBasicMaterial({map:contactTexture(),transparent:true,depthWrite:false}));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.z = .044;
  scene.add(shadow);
  let chair = null;
  const cache = new Map();
  const clock = new THREE.Clock();
  let visible = [], selected = null;
  let mode, degrees, frame, gesture, deal, dealDetail;
  let serial = 0, lastFrame = -1, dirty = true, windows = [];
  const target = new THREE.Vector3();

  function size() {
    const bounds = mount.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    renderer.setSize(mount.clientWidth, mount.clientHeight, false);
    windows = visible.map(({button}) => {
      const rect = selected ? bounds : button.parentElement.getBoundingClientRect();
      const x = Math.round(rect.left - bounds.left);
      const y = Math.round(bounds.bottom - rect.bottom);
      return [x, y, Math.round(rect.right - bounds.left) - x, Math.round(bounds.bottom - rect.top) - y];
    });
    dirty = true;
  }
  const observer = new ResizeObserver(size);
  observer.observe(mount);
  actors.forEach(b => observer.observe(b.parentElement));

  function setView(turn = 0) {
    const azimuth=THREE.MathUtils.degToRad(turn);
    // See the thumb web and the four fingertips rounding the far palm.
    const elevation = frame === "hands" ? .41-.21*Math.abs(Math.sin(azimuth))
      : deal ? (dealDetail === "grip" ? .218 : .038) : 0;
    rig.position.set(Math.sin(azimuth),elevation,Math.cos(azimuth)).normalize();
    orbit.update();
    syncAngle();
    linkView();
    dirty = true;
  }
  function syncAngle() {
    degrees=Math.round(THREE.MathUtils.radToDeg(orbit.getAzimuthalAngle()));
    angle.textContent = deal ? (Math.abs(degrees)>100 ? "Flip back" : "Reverse")
      : Math.abs(degrees) > 65 ? "Front" : "Profile";
    quarter.setAttribute("aria-pressed",Math.abs(degrees)===45);
    dirty = true;
  }
  orbit.addEventListener("change",syncAngle);
  orbit.addEventListener("end",linkView);
  quarter.onclick = () => setView((degrees<0?-1:1)*45);
  angle.onclick = () => setView(deal ? (Math.abs(degrees)>100 ? 0 : 180)
    : Math.abs(degrees)>65 ? 0 : (degrees<0?-90:90));
  const reset = document.querySelector("#reset");
  reset.innerHTML = icon("restart");
  reset.onclick = () => {
    if (deal) {
      deal.hold();
      syncReplay();
    }
    setView();
  };

  function express(name) {
    mode = name;
    for (const {person} of visible) {
      person.setExpression(name === "smile" ? "smile" : null);
      person.setSpeaking(name === "talk");
    }
    modes.forEach(button => button.setAttribute("aria-pressed", button.dataset.mode === name));
    dirty = true;
  }

  function linkView() {
    const url = new URL(location.href);
    if(degrees) url.searchParams.set("angle",degrees);
    else url.searchParams.delete("angle");
    if(!deal && frame!=="hands" && mode!=="neutral") url.searchParams.set("expression",mode);
    else url.searchParams.delete("expression");
    if (frame === "portrait") url.searchParams.delete("frame");
    else url.searchParams.set("frame",frame);
    if (frame === "hands" && gesture !== "rest") url.searchParams.set("gesture",gesture);
    else url.searchParams.delete("gesture");
    if (deal) url.searchParams.set("pitch",founder.value);
    else url.searchParams.delete("pitch");
    if (deal && dealDetail === "grip") url.searchParams.set("detail",dealDetail);
    else url.searchParams.delete("detail");
    if (deal?.started && !deal.playing) url.searchParams.set("at",deal.elapsed.toFixed(2));
    else url.searchParams.delete("at");
    url.hash = selected?.dataset.actor || "lineup";
    if(url.href!==location.href) history.replaceState(null,"",url);
  }

  // Freeze an actual moment of delivery so orbiting the camera never
  // chases a moving wrist. Keep both hands in view when they rest together.
  function showGesture(next) {
    gesture = next;
    for (const actor of visible) {
      const {person,id} = actor;
      person.setExpression(null);
      person.setSpeaking(false);
      person.update(0,.84,true);
      if (next !== "rest") {
        person.setSpeaking(true);
        person.sayWord(next === "question" ? "why" : "$500,000",.84);
        person.update(0,1.19,"cut");
      }
      const together = next === "rest" && ["barbara","kevin","lori"].includes(id);
      const side = next === "rest" ? 1 : leadingSide(id);
      const palm = s => person.root.getObjectByName("actor-hand"+(s>0?"L":"R"))
        .localToWorld(new THREE.Vector3(0,-.061,.012));
      const focus = palm(side);
      if (together) focus.lerp(palm(-side),.5);
      const supported = next === "rest" && !together;
      actor.detail = {focus,side,span:together ? .31 : supported ? .224 : .255,
        angle:supported ? .30 : together ? .10 : 0};
    }
    gestures.forEach(b=>b.setAttribute("aria-pressed",b.dataset.gesture===next));
    linkView();
    dirty = true;
  }

  function syncTime() {
    timeline.value = deal.elapsed.toFixed(2);
    timeline.style.setProperty("--progress", (100 * deal.elapsed / deal.duration) + "%");
    timeline.setAttribute("aria-valuetext", timeline.value + " seconds");
  }
  function syncReplay() {
    syncTime();
    const state = deal.playing ? "Pause" : deal.finished || !deal.started ? "Replay" : "Resume";
    if (replay.title === state+" handshake") return;
    replay.setAttribute("aria-label",state+" handshake");
    replay.title = state+" handshake";
    replay.innerHTML = icon(deal.playing ? "pause" : "play")+"<span>"+state+"</span>";
  }
  function showDetail(next) {
    dealDetail = next;
    details.forEach(b=>b.setAttribute("aria-pressed", b.dataset.detail===next));
    syncReplay();
    setView(degrees);
  }
  details.forEach(b=>b.onclick=()=>showDetail(b.dataset.detail));
  replay.onclick = () => {
    deal.toggle();
    lastFrame = clock.getElapsedTime();
    syncReplay();
    linkView();
    dirty = true;
  };
  // Keep pointer movement local. Update a shareable pose once on release.
  timeline.onchange = linkView;
  timeline.oninput = () => {
    if (!deal) return;
    deal.seek(timeline.valueAsNumber);
    syncReplay();
    dirty = true;
  };
  founder.onchange = () => select(selected, "deal");

  function pose(next, partner, at) {
    frame = next;
    main.dataset.frame = frame;
    const hands = frame === "hands";
    const sitting = frame === "seated" || hands;
    document.querySelector("#expressions").hidden = hands || !!partner;
    document.querySelector("#partner").hidden = !partner;
    document.querySelector("#deal").hidden = !partner;
    timeline.hidden = !partner;
    document.querySelector("#gestures").hidden = !hands;
    if (!hands && !partner) express(mode);
    if (sitting && !chair) {
      chair = loungeChair(chairMaterials());
      scene.add(chair);
    }
    if (chair) chair.visible = sitting;
    shadow.visible = frame === "standing" || frame === "seated";
    shadow.scale.setScalar(sitting ? 1.65 : 1);
    for (const {person, id} of visible) {
      person.setWide(software && !selected && (frame === "standing" || frame === "seated"));
      person.setPose(sitting ? restingPose[id] : "stand");
      person.update(0, clock.elapsedTime, true);
    }
    frames.forEach(button => button.setAttribute("aria-pressed", button.dataset.frame === next));
    if (partner) {
      deal = stageDeal(visible[0].person,partner.person,shadow);
      timeline.max = deal.duration.toFixed(2);
      if (Number.isFinite(at)) deal.seek(at);
      showDetail(dealDetail);
    } else {
      if (hands) showGesture(gesture);
      setView(degrees);
    }
  }

  async function load(button) {
    const id = button.dataset?.actor;
    const shark = id && sharks.find(s => (s.look.model || s.look.portrait) === id);
    const asset = archive && shark?.look.model;
    const model = asset && await new GLTFLoader().loadAsync("/models/" + asset + "/" + asset + "-rigged.glb");
    const person = createCharacter(shark
      ? { look:shark.look, color:shark.color, seed:1+sharks.indexOf(shark) }
      : castFounder(button));
    scene.add(person.root);
    person.root.visible = false;
    if (model) person.attachSkin(model.scene);
    await person.ready;
    person.update(0, 0, true);
    return {button, id, person, original:Boolean(model)};
  }
  function ensure(button) {
    if (!cache.has(button)) cache.set(button, load(button).catch(error => {
      cache.delete(button);
      throw error;
    }));
    return cache.get(button);
  }

  async function select(button, next = frame, at = null) {
    const request = ++serial;
    const pitch = next === "deal" && pitches.find(p=>p.id===founder.value);
    if (pitch && !button) button = actors.find(b=>b.dataset.actor==="mark");
    status.textContent = pitch ? "Loading the pair…" : button ? "Loading portrait…" : "Loading the cast…";
    try {
      const [people,partner] = await Promise.all([
        Promise.all((button ? [button] : actors).map(ensure)),
        pitch ? ensure(pitch) : null,
      ]);
      if (request !== serial) return;
      deal?.clear();
      deal = null;
      visible = people;
      selected = button;
      main.dataset.layout = button ? "solo" : "lineup";
      lineup.hidden = !button;
      document.querySelector("h1").textContent = button?.textContent || "Meet the cast";
      actors.forEach(el => el.setAttribute("aria-pressed", el === button));
      pose(next,partner,at);
      size();
      status.textContent = "";
    } catch {
      if (request === serial) status.textContent = "Portrait unavailable. Select a name to retry.";
    }
  }
  actors.forEach(button => button.onclick = () => select(!deal && selected === button ? null : button));
  modes.forEach(button => button.onclick = () => { express(button.dataset.mode); linkView(); });
  gestures.forEach(button => button.onclick = () => showGesture(button.dataset.gesture));
  frames.forEach(button => button.onclick = () => select(selected,button.dataset.frame));
  lineup.onclick = () => select(null,deal ? "portrait" : frame);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && selected && event.target !== founder) lineup.click();
  });
  function openLink() {
    const options = new URLSearchParams(location.search);
    mode = modes.find(b=>b.dataset.mode===options.get("expression"))?.dataset.mode || "neutral";
    degrees = THREE.MathUtils.clamp(Math.round(Number(options.get("angle")) || 0),-180,180);
    const next = frames.find(b => !b.hidden && b.dataset.frame === options.get("frame"))?.dataset.frame || "portrait";
    gesture = gestures.find(b => b.dataset.gesture === options.get("gesture"))?.dataset.gesture || "rest";
    const actor = actors.find(b => "#" + b.dataset.actor === location.hash);
    dealDetail = options.get("detail")==="grip" ? "grip" : "pair";
    founder.value = (pitches.find(p=>p.id===options.get("pitch")) || pitches[0])?.id || "";
    const at = options.get("at")?.trim();
    return select(actor || (archive && !location.hash ? actors[0] : null), next, at ? Number(at) : null);
  }
  // Opening an adjacent portrait in an existing tab only changes the
  // fragment. The browser does not reload the module in that case.
  window.addEventListener("hashchange",openLink);
  await openLink();

  function aim({person, id, original, detail}, aspect, height) {
    const label = (selected ? actors[0] : null)?.clientHeight || (height < 340 ? 40 : 60);
    const room = THREE.MathUtils.clamp(label / height, .055, .24);
    const tilt = Math.abs(Math.sin(orbit.getAzimuthalAngle()));
    let span;
    camera.position.copy(rig.position);
    if (deal) {
      span = deal.frame(target,aspect,room,dealDetail==="grip",camera.position);
    } else if (frame === "portrait") {
      span = Math.max(.305/(1-room), (.178 + .076*tilt)/aspect);
      if (original) {
        const offset = ({ kevin:.033, mark:.022, barbara:-.011 })[id] || 0;
        target.set(0, 1.54 + offset, .035);
        span *= 1.45;
      } else {
        person.headPosition(target);
        target.y -= span*(room*.43+.023);
        // Centre the whole skull as the ear and occiput come into view.
        target.z += THREE.MathUtils.lerp(.043,-.002,tilt**.61);
      }
    } else if (frame === "hands") {
      span = Math.max(.264/(1-room), detail.span/aspect);
      target.copy(detail.focus);
      target.y -= span*room*.38;
    } else {
      const sit = frame === "seated";
      const h = sit ? 1.52 : 2.01;
      const fit = Math.min(...windows.map(([, , w, h]) => w/h));
      span = Math.max(h/(1-room), (sit ? .882+.330*tilt : .70)/fit);
      target.set(0, h*.486-room*span*.5, sit ? .084*tilt : .02);
    }
    const distance = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
    if (frame === "hands") {
      // A slight three-quarter view separates the resting wrist from its
      // support. Fade this offset out on the way to the profile.
      camera.position.applyAxisAngle(camera.up,detail.angle*(1-tilt));
      camera.position.x *= detail.side;
    }
    camera.position.multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  const words = ["Welcome", "to", "the", "tank", "what", "are", "your", "sales"];
  let previousWord = -1;
  let pending = null, nextIdle = 0;
  renderer.setAnimationLoop(() => {
    const now = clock.getElapsedTime();
    if (document.hidden || !visible.length || windows.length !== visible.length || (!dirty && now - lastFrame < 1/30)) return;
    // Five software-rendered portraits can cost more than a full second.
    // Keep at most one draw in flight so stale poses never queue in front
    // of a click. Leave a little time for input after a slow idle frame.
    if (pending) {
      if (gl.clientWaitSync(pending, 0, 0) === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(pending);
      pending = null;
      nextIdle = now + Math.min(.25, (now - lastFrame) * .35);
    }
    if (!dirty && !deal && now < nextIdle) return;
    const still = deal ? !deal.playing : frame === "hands" || (reducedMotion.matches && mode !== "talk");
    if (still && !dirty) return;
    const dt = Math.min(.1, now - lastFrame);
    lastFrame = now;
    dirty = false;
    const time = still ? .5 : now;
    const word = Math.floor(time * 3.1);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    visible.forEach((actor, index) => {
      const {person} = actor;
      const [x,y,width,height] = windows[index];
      if (width <= 0 || height <= 0) return;
      if (deal) {
        if (deal.playing) {
          deal.advance(dt);
          if (deal.playing) syncTime();
          else { syncReplay(); linkView(); }
        }
      } else if (frame !== "hands") {
        if (mode === "talk" && word !== previousWord) person.sayWord(words[(word + index) % words.length], time);
        person.update(dt, time, still);
      }
      if (chair?.visible) person.seatContacts(chair.userData.contacts);
      aim(actor, width/height, height);
      renderer.setScissor(x,y,width,height);
      renderer.setViewport(x,y,width,height);
      if (deal) deal.render(renderer,scene,camera);
      else {
        person.root.visible = true;
        renderer.render(scene,camera);
        person.root.visible = false;
      }
    });
    if (software) pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    previousWord = word;
  });
}

start().catch(() => { status.textContent = "To view the cast, check the server and enable WebGL 2."; });

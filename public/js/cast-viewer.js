// The portrait review uses the same actors and expression controls as the
// show. It reads the public cast configuration and never starts an episode.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCharacter } from "./studio/character.js";

const mount = document.querySelector("#portrait");
const status = document.querySelector("#status");
const angle = document.querySelector("#angle");
const actors = [...document.querySelectorAll("[data-actor]")];
const modes = [...document.querySelectorAll("[data-mode]")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const compact = new URLSearchParams(location.search).get("quality") !== "high";

async function start() {
  const response = await fetch("/api/config");
  if (!response.ok) throw Error("Failed to load the cast.");
  const { sharks } = await response.json();
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.96;
  mount.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(20, 1, 0.02, 12);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.minDistance = 0.68;
  orbit.maxDistance = 2.5;
  orbit.minPolarAngle = 0.98;
  orbit.maxPolarAngle = 1.98;
  scene.add(new THREE.HemisphereLight("#fceee7", "#e9cede", 0.86));
  for (const [color, strength, x,y,z] of [
    ["#fff1e2",2.65,-3,3.8,5], ["#d7e4ff",0.96,3,1,2], ["#ffdae0",2.1,1,1,-2]
  ]) {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(x,y,z);
    scene.add(light);
  }

  const clock = new THREE.Clock();
  const cache = new Map();
  let current, requested, mode = "neutral";
  function setView(side) {
    const distance = Math.max(1.35, 0.96 / camera.aspect);
    const theta = side ? Math.PI/2 : 0.1;
    camera.position.set(distance*Math.sin(theta), 0.04, distance*Math.cos(theta)).add(orbit.target);
    orbit.update();
  }
  orbit.addEventListener("change", () => {
    angle.textContent = Math.abs(orbit.getAzimuthalAngle()) > 0.7 ? "Front" : "Profile";
  });
  angle.onclick = () => setView(angle.textContent === "Profile");
  new ResizeObserver(() => {
    camera.aspect = mount.clientWidth / mount.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(mount.clientWidth, mount.clientHeight, false);
    setView(angle.textContent === "Front");
  }).observe(mount);

  function express(name) {
    mode = name;
    current?.setExpression(name === "smile" ? "smile" : null);
    current?.setSpeaking(name === "talk");
    modes.forEach(button => button.setAttribute("aria-pressed", button.dataset.mode === name));
  }
  async function load(id) {
    const shark = sharks.find(s => (s.look.model || s.look.portrait) === id);
    const asset = compact ? null : shark.look.model;
    const model = asset && await new GLTFLoader().loadAsync(`/models/${asset}/${asset}-rigged.glb`);
    const a = createCharacter({ look:shark.look, color:shark.color, seed:1+sharks.indexOf(shark) });
    scene.add(a.root);
    a.root.visible = false;
    if (model) a.attachSkin(model.scene);
    return a;
  }
  async function select(button) {
    const id = button.dataset.actor;
    requested = button;
    status.textContent = "Loading portrait…";
    if (!cache.has(id)) cache.set(id, load(id));
    try {
      const actor = await cache.get(id);
      if (requested !== button) return;
      if (current) current.root.visible = false;
      current = actor;
      current.root.visible = true;
      const offset = compact ? 0 : ({ kevin:0.033, mark:0.022, barbara:-0.011 })[id] || 0;
      orbit.target.set(0, 1.54 + offset, 0.035);
      setView(false);
      express(mode);
      history.replaceState(null, "", "#" + id);
      actors.forEach(el => el.setAttribute("aria-pressed", el === button));
      document.querySelector("h1").textContent = button.textContent;
      status.textContent = "";
    } catch {
      cache.delete(id);
      if (requested === button) status.textContent = "Portrait unavailable. Select the name to retry.";
    }
  }
  actors.forEach(b => b.onclick = () => select(b));
  modes.forEach(b => b.onclick = () => express(b.dataset.mode));
  select(actors.find(b => "#" + b.dataset.actor === location.hash) ?? actors[0]);
  const previewWords = ["Welcome", "to", "the", "tank"];
  let previousWord = -1;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    const time = reducedMotion.matches && mode !== "talk" ? 1.2 : clock.elapsedTime;
    const word = Math.floor(time * 3);
    if (mode === "talk" && word !== previousWord) {
      current?.sayWord(previewWords[word % previewWords.length], time);
      previousWord = word;
    }
    current?.update(dt, time);
    renderer.render(scene, camera);
  });
}
start().catch(() => { status.textContent = "To view the cast, check the server and enable WebGL 2."; });

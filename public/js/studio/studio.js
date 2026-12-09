// The 3D studio: renderer, cast, blocking, and the director of photography.
// Exposes the same calls the app uses to drive the show (who is speaking,
// shark statuses, founder walks, handshakes, and camera shots).

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { PortraitFocusPass } from "./lens.js";
import { createCharacter } from "./character.js";
import { hasRig } from "./skin.js";
import { addStudioLights, createSet, FOUNDER_MARK, seatTransform } from "./set.js";

const HALLWAY_ENTRY = new THREE.Vector3(11.2, 0, 0);
const HALLWAY_EXIT = new THREE.Vector3(13.5, 0, 0);
const SEATED_HEAD_Y = 1.24;
const LOBBY_CAMERA = { pos: [7.55, 1.48, -3.75], target: [1.0, 1.04, 0.72], fov: 38 };
const STANDING_HEAD_Y = 1.66;

// Each shark's resting body language.
const RESTING_POSE = {
  rex: "sit",
  luna: "sitCrossLegs",
  max: "sit",
  vera: "sitCrossLegs",
  wes: "sitSlouch",
};

// Shots are framed for 16:9. On narrower screens (portrait phones) widen the
// vertical field of view so most of the 16:9 width still fits.
function fitFov(fov, aspect, maxFov = 70) {
  const wide = 16 / 9;

  if (aspect >= wide) {
    return fov;
  }

  const half = THREE.MathUtils.degToRad(fov / 2);
  const horizontal = Math.atan(Math.tan(half) * wide);
  const fitted = 2 * Math.atan((Math.tan(horizontal) * 0.62) / aspect);
  return Math.min(maxFov, Math.max(fov, THREE.MathUtils.radToDeg(fitted)));
}

// Rigged character models, loaded once. A missing or unrigged file just
// leaves that shark on its procedural look.
const modelCache = new Map();

function loadRiggedModel(name) {
  if (!modelCache.has(name)) {
    const url = `/models/${name}/${name}-rigged.glb`;
    modelCache.set(
      name,
      new GLTFLoader()
        .loadAsync(url)
        .then((gltf) => (hasRig(gltf.scene) ? gltf.scene : null))
        .catch(() => null),
    );
  }

  return modelCache.get(name);
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function disposeTree(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];

      for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    }
  });
}

function requestedQuality() {
  const requested = new URLSearchParams(window.location.search).get("quality");
  return requested === "low" || requested === "high" ? requested : null;
}

// Software WebGL (no GPU acceleration) gets the light mode automatically.
function isSoftwareRenderer(renderer) {
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /swiftshader|llvmpipe|software|basic render/i.test(String(name));
  } catch {
    return false;
  }
}

export function createStudio({ mount, onFootfall }) {
  let renderer;

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch (error) {
    console.warn("WebGL is unavailable; the studio will run without 3D.", error);
    mount.classList.add("no-webgl");
    return createNullStudio(mount);
  }

  const quality = requestedQuality() || (isSoftwareRenderer(renderer) ? "low" : "high");
  // Light mode renders at reduced resolution and frame rate, without shadows.
  const frameInterval = quality === "high" ? 0 : 1 / 24;
  let sinceFrame = Infinity;
  mount.dataset.quality = quality;
  renderer.setPixelRatio(quality === "high" ? Math.min(window.devicePixelRatio || 1, 2) : 0.85);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral tone mapping keeps skin hue in bright key light (ACES bleaches it).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#050302");
  scene.fog = new THREE.Fog("#070403", 16, 34);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 80);
  const set = createSet({ quality });
  scene.add(set.root);
  addStudioLights(scene, { quality });

  let composer = null;
  let bloom = null;
  let focusPass = null;

  if (quality === "high") {
    const target = new THREE.WebGLRenderTarget(16, 16, { samples: 4, type: THREE.HalfFloatType });
    target.depthTexture = new THREE.DepthTexture(16, 16, THREE.UnsignedIntType);
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    focusPass = new PortraitFocusPass(camera);
    focusPass.enabled = false;
    composer.addPass(focusPass);
    bloom = new UnrealBloomPass(new THREE.Vector2(16, 16), 0.18, 0.45, 1.04);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  const sharks = new Map();
  let sharkOrder = [];
  let founder = null;
  let founderLook = null;
  let speakerId = null;
  let speakerLookAt = null;
  let mood = "lobby";
  const statuses = new Map();
  const shot = { name: "establishing", focus: null, from: new THREE.Vector3(), target: new THREE.Vector3(), drift: new THREE.Vector3(), fov: 34, start: 0 };
  const clock = new THREE.Clock();
  let time = 0;
  const founderMotion = { mode: "offstage", from: new THREE.Vector3(), to: new THREE.Vector3(), start: 0, duration: 0, face: -Math.PI / 2, onArrive: null };
  let handshakeId = null;
  let releaseAt = Infinity;
  function releaseHandshake() {
    if (!handshakeId) return;
    founder?.setHandshake(false);
    sharks.get(handshakeId)?.setHandshake(false);
    releaseAt = Infinity;
    mount.dataset.founder = "standing";
    setShot("profile");
  }
  let entranceStyle = "hop";
  let previousFootstep = -1;
  let previousProgress = 0;
  let jumpHeight = 0;
  let playbackSpeed = 1;
  let playbackStatus = "idle";
  let renderedTime = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // --- Layout helpers --------------------------------------------------------

  function seatOf(sharkId) {
    return seatTransform(Math.max(0, sharkOrder.indexOf(sharkId)));
  }

  function rightOf(forward) {
    return new THREE.Vector3(-forward.z, 0, forward.x);
  }

  function headOf(id) {
    if (id === "founder") {
      return founder ? founder.headPosition() : FOUNDER_MARK.clone().setY(STANDING_HEAD_Y);
    }

    const character = sharks.get(id);
    return character ? character.headPosition() : seatOf(id).position.clone().setY(SEATED_HEAD_Y);
  }

  function handshakeSpot(sharkId) {
    const { position, forward } = seatOf(sharkId);
    return position.clone().addScaledVector(forward, 1.12);
  }

  // --- Camera -----------------------------------------------------------------

  function computeShot(name, focusId, variant = 0) {
    const side = variant % 2 ? -1 : 1;

    switch (name) {
      case "panel":
        return { pos: [6.2, 1.42, 1.3], target: [0.55, 1.0, -0.12], fov: 36, dolly: 0.45 };
      case "profile":
        return { pos: [3.1, 1.02, 5.7], target: [0.4, 1.0, -0.7], fov: 34, dolly: 0.35 };
      case "pitch-wide":
        return { pos: [-1.1, 1.64, -0.6], target: [5.95, 1.48, 1.05], fov: 43, dolly: 0.12 };
      case "deck":
        return { pos: [2.1, 1.95, 0.18], target: [6.5, 1.95, 2.2], fov: 34, dolly: 0 };
      case "product":
        return { pos: [4.22, 1.52, 0.82], target: [6.35, 1.23, 1.65], fov: 33, dolly: 0.12 };
      case "hallway":
        return { pos: [-0.35, 1.8, 0.7], target: [9.5, 1.32, -0.05], fov: 23, dolly: 0.3 };
      case "founder-close":
        return { pos: [3.38, 1.58, 0.84 + 0.12 * side], target: [FOUNDER_MARK.x, 1.47, 0], fov: 29, dolly: 0.25 };
      case "shark-close": {
        const { position, forward } = seatOf(focusId);
        const right = rightOf(forward);
        const pos = position.clone().addScaledVector(forward, 1.75).addScaledVector(right, -0.48 - 0.14 * side).setY(1.28);
        const target = position.clone().addScaledVector(forward, 0.05).setY(1.13);
        return { pos: pos.toArray(), target: target.toArray(), fov: 28, dolly: 0.18 };
      }
      case "shark-medium": {
        const { position, forward } = seatOf(focusId);
        const right = rightOf(forward);
        const pos = position.clone().addScaledVector(forward, 2.75).addScaledVector(right, -0.56 - 0.17 * side).setY(1.3);
        const target = position.clone().setY(0.92);
        return { pos: pos.toArray(), target: target.toArray(), fov: 32, dolly: 0.25 };
      }
      case "ots": {
        const { position, forward } = seatOf(focusId);
        const right = rightOf(forward);
        const lean = position.z > 0.01 ? -1 : position.z < -0.01 ? 1 : side;
        const pos = position.clone().addScaledVector(forward, -1.15).addScaledVector(right, 0.5 * lean).setY(1.64);
        return { pos: pos.toArray(), target: [FOUNDER_MARK.x, 1.36, 0], fov: 31, dolly: 0.15 };
      }
      case "deal-walk": {
        const { position, forward } = seatOf(focusId);
        const start = founder?.root.position || FOUNDER_MARK;
        const middle = position.clone().lerp(start, 0.53).setY(0.96);
        const side = position.z > 0 ? -1 : 1;
        const pos = middle.clone().addScaledVector(rightOf(forward), 4.9 * side).addScaledVector(forward, 0.5).setY(1.58);
        return { pos: pos.toArray(), target: middle.toArray(), fov: 45, dolly: 0.2 };
      }
      case "handshake": {
        const id = focusId || handshakeId || sharkOrder[0];
        const { position, forward } = seatOf(id);
        const spot = handshakeSpot(id);
        const middle = position.clone().lerp(spot, 0.5);
        const right = rightOf(forward);
        const towardCenter = Math.abs(position.z) < 0.01 ? 1 : position.z > 0 ? -1 : 1;
        const pos = spot.clone().addScaledVector(forward, 0.12).addScaledVector(right, 1.95 * towardCenter).setY(1.48);
        return { pos: pos.toArray(), target: middle.clone().setY(1.31).toArray(), fov: 38, dolly: 0.25 };
      }
      case "establishing":
      default:
        return { pos: [2.8, 3.05, 8.4], target: [2.4, 0.85, -0.2], fov: 38, dolly: 0.7 };
    }
  }

  function setShot(name, focusId = null, variant = 0) {
    const resolved = name === "wide" ? "establishing" : name;
    const spec = computeShot(resolved, focusId, variant);
    shot.name = resolved;
    shot.focus = focusId;
    shot.from.fromArray(spec.pos);
    shot.target.fromArray(spec.target);
    shot.drift.copy(shot.target).sub(shot.from).normalize().multiplyScalar(spec.dolly);
    shot.fov = spec.fov;
    shot.start = time;
    set.board.setDemo(resolved === "product");
    if (focusPass) {
      focusPass.enabled = mood !== "lobby" && ["product", "founder-close", "shark-close", "shark-medium", "ots", "handshake"].includes(resolved);
      focusPass.uniforms.focusMeters.value = shot.from.distanceTo(shot.target);
    }
    mount.dataset.shot = resolved;
    updateCamera(true);
  }

  function updateCamera(cut = false) {
    if (mood === "lobby") {
      if (camera.aspect < 0.85) {
        // The title occupies the lower half on phones. Give the upper frame to the panel.
        camera.position.set(2.5, 1.44, -3.45);
        camera.fov = 45;
        camera.lookAt(0.42, 0.36, -0.86);
        camera.updateProjectionMatrix();
        return;
      }
      // A slow drift across the panel from the founder's side of the room.
      const sway = reducedMotion ? 0 : Math.sin(time * 0.06);
      camera.position.set(LOBBY_CAMERA.pos[0] + sway * 0.3, LOBBY_CAMERA.pos[1] + Math.sin(time * 0.17) * 0.05, LOBBY_CAMERA.pos[2] + sway * 0.5);
      camera.fov = fitFov(LOBBY_CAMERA.fov, camera.aspect);
      camera.lookAt(LOBBY_CAMERA.target[0], LOBBY_CAMERA.target[1], LOBBY_CAMERA.target[2] + sway * 0.25);
      camera.updateProjectionMatrix();
      return;
    }

    if (shot.name === "hallway" && founder) {
      // Track from inside the aquarium tunnel to a full-body frame on the mark.
      const x = founder.root.position.x;
      const reveal = THREE.MathUtils.smoothstep(11.2 - x, 0.7, 5.9);
      camera.position.set(x - 3.9, 1.22 + reveal * 0.22, -0.4 - reveal * 1.45);
      camera.lookAt(x, 1.04, 0);
      camera.fov = fitFov(35 - reveal * 4, camera.aspect);
      camera.updateProjectionMatrix();
      return;
    }
    const progress = reducedMotion ? 0 : easeInOut(Math.min(1, (time - shot.start) / 9));
    camera.position.copy(shot.from).addScaledVector(shot.drift, progress);

    const isPortrait = ["founder-close", "shark-close", "shark-medium", "product"].includes(shot.name);
    const fov = shot.name === "deck" ? fitFov(34, camera.aspect, 130) : isPortrait && camera.aspect < 0.85 ? shot.fov * 1.28 : fitFov(shot.fov, camera.aspect, shot.name === "pitch-wide" ? 82 : 70);

    if (cut || camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    camera.lookAt(shot.target);
  }

  // --- Cast -------------------------------------------------------------------

  function sharkPoseFor(id) {
    const status = statuses.get(id) || "waiting";

    if (status === "out") {
      return "sit";
    }

    if (["offer", "team", "countered"].includes(status)) {
      return "sitLean";
    }

    return RESTING_POSE[id] || "sit";
  }

  function refreshLooks() {
    const founderHead = founder && founderMotion.mode !== "offstage" ? headOf("founder") : FOUNDER_MARK.clone().setY(STANDING_HEAD_Y);
    const talker = speakerId && speakerId !== "narrator" ? speakerId : null;

    for (const [id, character] of sharks) {
      if (id === handshakeId) {
        character.setLookTarget(founder ? headOf("founder") : founderHead);
      } else if (talker && talker !== id && talker !== "founder") {
        character.setLookTarget(headOf(talker));
      } else {
        character.setLookTarget(founderHead);
      }
    }

    if (founder) {
      if (founderMotion.mode === "walking" || founderMotion.mode === "exit") {
        founder.setLookTarget(null);
      } else if (handshakeId) {
        founder.setLookTarget(headOf(handshakeId));
      } else if (talker && talker !== "founder") {
        founder.setLookTarget(headOf(talker));
      } else if (speakerLookAt && sharks.has(speakerLookAt)) {
        founder.setLookTarget(headOf(speakerLookAt));
      } else {
        founder.setLookTarget(new THREE.Vector3(0.5, SEATED_HEAD_Y, 0));
      }
    }
  }

  function moveFounder(to, durationMs, mode = "walking", onArrive = null) {
    if (!founder) {
      return;
    }

    founderMotion.from.copy(founder.root.position);
    founderMotion.to.copy(to);
    founderMotion.start = time;
    previousFootstep = -1;
    previousProgress = 0;
    jumpHeight = 0;
    founderMotion.duration = Math.max(0.01, durationMs / 1000);
    founderMotion.mode = mode;
    founderMotion.onArrive = onArrive;
    founder.setWalking(true);
    mount.dataset.founder = mode;
  }

  function updateFounder(dt) {
    if (!founder || !["walking", "exit", "approach"].includes(founderMotion.mode)) {
      return;
    }

    const progress = Math.min(1, (time - founderMotion.start) / founderMotion.duration);
    // Short acceleration and braking ramps leave a steady walking pace in between.
    const ramp = 0.12;
    const rampDistance = (u) => u * u / (2 * ramp * (1 - ramp));
    const distance = progress < ramp ? rampDistance(progress)
      : progress > 1 - ramp ? 1 - rampDistance(1 - progress) : (progress - ramp / 2) / (1 - ramp);
    founder.root.position.lerpVectors(founderMotion.from, founderMotion.to, distance);
    if (founderMotion.mode === "walking") founder.setEntrance(progress, entranceStyle);
    const hopping = founderMotion.mode === "walking" && entranceStyle === "hop";
    const flight = THREE.MathUtils.clamp((progress - 0.42) / 0.14, 0, 1);
    jumpHeight = hopping ? 0.18 * 4 * flight * (1 - flight) : 0;
    const step = Math.floor(founderMotion.from.distanceTo(founder.root.position) / 0.63);
    const landing = hopping && previousProgress < 0.56 && progress >= 0.56;
    if (playbackSpeed <= 2 && (landing || (step > previousFootstep && !(hopping && progress >= 0.38 && progress < 0.64)))) {
      onFootfall?.(landing);
    }
    previousFootstep = step;
    previousProgress = progress;
    if (founderMotion.mode === "approach" && handshakeId && progress >= 0.43) {
      const shark = sharks.get(handshakeId);
      const seat = seatOf(handshakeId);
      shark.setPose("stand");
      shark.root.position.copy(seat.position).addScaledVector(seat.forward, 0.42 * THREE.MathUtils.smoothstep(progress, 0.45, 0.97));
    }
    const heading = founderMotion.to.clone().sub(founderMotion.from);

    if (heading.lengthSq() > 0.0001) {
      const yaw = Math.atan2(heading.x, heading.z);
      const turn = yaw - founder.root.rotation.y;
      founder.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10));
    }

    if (progress >= 1) {
      founder.setWalking(false);
      const arrive = founderMotion.onArrive;
      const mode = founderMotion.mode;
      founderMotion.mode = mode === "exit" ? "offstage" : "standing";
      founderMotion.onArrive = null;
      mount.dataset.founder = mode === "exit" ? "offstage" : mode === "approach" ? "handshake" : "mark";
      arrive?.();
    }
  }

  function faceFounder(yaw) {
    founderMotion.face = yaw;
  }

  // --- Render loop ------------------------------------------------------------

  function resize() {
    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    composer?.setSize(width, height);
    bloom?.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  observer?.observe(mount);
  resize();

  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4();
  const actorBounds = new THREE.Sphere(new THREE.Vector3(), 1.25);
  function inFrame(character) {
    actorBounds.center.copy(character.root.position);
    actorBounds.center.y += 0.92;
    return frustum.intersectsSphere(actorBounds);
  }

  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta();
    sinceFrame += delta;

    if (sinceFrame < frameInterval) {
      return;
    }

    const wallDt = Math.min(0.25, sinceFrame === Infinity ? delta : sinceFrame);
    if (mood === "lobby" || playbackStatus === "finished") time += wallDt;
    const dt = Math.min(0.5, time - renderedTime);
    renderedTime = time;
    sinceFrame = 0;

    if (founder && founderMotion.mode === "standing" && !handshakeId) {
      const turn = founderMotion.face - founder.root.rotation.y;
      founder.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 6));
    }

    refreshLooks();

    updateCamera();
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const character of sharks.values()) {
      character.root.visible = inFrame(character);
      if (character.root.visible) character.update(dt, time);
    }

    if (founder) {
      founder.root.visible = founderMotion.mode !== "offstage" && inFrame(founder);
      if (founder.root.visible) founder.update(dt, time);
    }
    const location = founderMotion.mode === "offstage" ? null : founder?.root.position;
    set.update(time, location?.x, location?.z, founderMotion.mode === "walking" ? jumpHeight : 0);

    if (composer) {
      composer.render(dt);
    } else {
      renderer.render(scene, camera);
    }
  });

  return {
    setSharks(list) {
      for (const character of sharks.values()) {
        scene.remove(character.root);
        disposeTree(character.root);
      }

      sharks.clear();
      sharkOrder = list.map((shark) => shark.id);

      list.forEach((shark, index) => {
        const { position, yaw } = seatTransform(index);
        const character = createCharacter({ look: shark.look, color: shark.color, seed: index + 1, pose: RESTING_POSE[shark.id] || "sit" });
        character.root.position.copy(position);
        character.root.rotation.y = yaw;
        character.root.userData.seat = { position: position.clone(), yaw };
        scene.add(character.root);
        sharks.set(shark.id, character);

        // Rigged models are heavy (hundreds of thousands of triangles); light mode keeps the procedural look.
        if (shark.look?.model && quality === "high") {
          void loadRiggedModel(shark.look.model).then((model) => {
            if (model && sharks.get(shark.id) === character) {
              character.attachSkin(cloneSkinned(model));
              mount.dataset[`${shark.id}Model`] = shark.look.model;
            }
          });
        }
      });
    },
    advance(ms) {
      time += ms / 1000;
      updateFounder(ms / 1000);
      if (time >= releaseAt) releaseHandshake();
    },
    setPlayback(speed, status) {
      playbackSpeed = speed;
      playbackStatus = status;
    },
    setPitch(pitch, seed = 1) {
      entranceStyle = reducedMotion ? "stride" : ["hop", "wave", "stride"][(seed - 1) % 3];
      const look = {
        top: pitch.founder.top || ({
          hardware: "open-collar", food: "open-collar", consumer: "blazer",
          climate: "turtleneck", health: "turtleneck",
        }[pitch.category] || "suit"),
        suit: pitch.founder.suit,
        skin: pitch.founder.skin,
        hair: pitch.founder.hair,
        hairStyle: pitch.founder.hairStyle,
        beard: pitch.founder.beard,
        lashes: pitch.founder.lashes,
        brows: "soft",
        mouth: "smile",
      };
      const key = JSON.stringify([look, pitch.founder.name, pitch.founder.accent]);

      if (key !== founderLook) {
        const previous = founder;
        founder = createCharacter({ look, color: pitch.founder.accent, seed: Array.from(pitch.founder.name || "Founder").reduce((value, char) => value * 31 + char.charCodeAt(0) >>> 0, 0), pose: "stand" });

        if (previous) {
          founder.root.position.copy(previous.root.position);
          founder.root.rotation.y = previous.root.rotation.y;
          scene.remove(previous.root);
          disposeTree(previous.root);
        } else {
          founder.root.position.copy(HALLWAY_EXIT);
        }

        scene.add(founder.root);
        founderLook = key;
      }

      set.board.setPitch(pitch);
      mount.dataset.pitch = pitch.id || "custom";
    },
    setDeck(canvases) {
      set.deck.setSlides(canvases);
      mount.dataset.deckSlides = String(canvases.length);
      mount.dataset.deckSlide = canvases.length ? "0" : "";
    },
    showDeckSlide(index) {
      set.deck.showSlide(index);
      mount.dataset.deckSlide = String(index);
    },
    placeFounder(position) {
      if (!founder) {
        return;
      }

      founder.setWalking(false, true);
      founder.setHandshake(false);
      founderMotion.mode = position === "mark" ? "standing" : "offstage";
      founder.root.position.copy(position === "mark" ? FOUNDER_MARK : HALLWAY_EXIT);
      founder.root.rotation.y = -Math.PI / 2;
      faceFounder(-Math.PI / 2);
      mount.dataset.founder = position;
    },
    walkTo(position, durationMs = 2000) {
      if (!founder) {
        return;
      }

      if (position === "mark") {
        if (founderMotion.mode === "offstage") {
          founder.root.position.copy(HALLWAY_ENTRY);
        }

        faceFounder(-Math.PI / 2);
        moveFounder(FOUNDER_MARK, durationMs, "walking");
      } else {
        founder.setHandshake(false);
        moveFounder(HALLWAY_EXIT, durationMs * 1.6, "exit");
      }
    },
    handshake(sharkId, durationMs = 3100) {
      const shark = sharks.get(sharkId);

      if (!founder || !shark) {
        return;
      }

      handshakeId = sharkId;
      const { position, forward } = seatOf(sharkId);
      const spot = handshakeSpot(sharkId);
      setShot("deal-walk", sharkId);
      const finishHandshake = () => {
        setShot("handshake", sharkId);
        const yaw = Math.atan2(-forward.x, -forward.z);
        founder.root.rotation.y = yaw;
        shark.setPose("stand");
        const standSpot = position.clone().addScaledVector(forward, 0.42);
        shark.root.position.copy(standSpot);
        const contact = position.clone().addScaledVector(forward, 0.77).setY(1.04);
        founder.setHandshake(true, contact);
        shark.setHandshake(true, contact);
        releaseAt = time + 1.65;
      };
      if (durationMs === 0) {
        founder.setWalking(false, true);
        founder.root.position.copy(spot);
        founderMotion.mode = "standing";
        founderMotion.onArrive = null;
        mount.dataset.founder = "handshake";
        finishHandshake();
      } else {
        moveFounder(spot, durationMs, "approach", finishHandshake);
      }
    },
    releaseHandshake,
    sayWord(id, word) {
      (id === "founder" ? founder : sharks.get(id))?.sayWord(word, time);
    },
    demoCue(cue) { set.board.demoCue(cue); },
    setSpeaker(actorId, { phase = "speaking", lookAt = null } = {}) {
      speakerId = actorId;
      speakerLookAt = lookAt;

      for (const [id, character] of sharks) {
        character.setSpeaking(id === actorId && phase === "speaking");
        character.setThinking(id === actorId && phase === "thinking");
      }

      founder?.setSpeaking(actorId === "founder" && phase === "speaking");
    },
    setSharkStatus(sharkId, status) {
      statuses.set(sharkId, status);
      const character = sharks.get(sharkId);

      if (character && sharkId !== handshakeId) {
        character.setPose(sharkPoseFor(sharkId));
      }

      character?.setExpression(status === "out" ? "frown" : ["offer", "team", "countered", "deal"].includes(status) ? "smile" : null);
    },
    setShot,
    shotForBeat(beat) {
      const variant = beat.index || 0;

      if (beat.kind === "verdict") {
        return beat.tone === "deal" ? { name: founderMotion.mode === "approach" ? "deal-walk" : releaseAt === Infinity ? "profile" : "handshake", focus: handshakeId } : { name: "pitch-wide" };
      }

      if (beat.speakerId === "narrator") {
        return { name: "panel" };
      }

      if (beat.kind === "entrance") {
        return { name: "hallway" };
      }

      if (beat.kind === "demo") return { name: "product" };

      if (beat.kind === "pitch") {
        return { name: "pitch-wide" };
      }

      if (beat.kind === "question") {
        return { name: "shark-close", focus: beat.speakerId, variant };
      }

      if (beat.kind === "answer") {
        return { name: variant % 3 === 0 ? "profile" : "founder-close", focus: "founder", variant };
      }

      if (beat.kind === "offer" || beat.kind === "out") {
        return { name: "shark-medium", focus: beat.speakerId, variant };
      }

      if (beat.speakerId === "founder") {
        return beat.targetId && sharks.has(beat.targetId)
          ? { name: variant % 2 ? "ots" : "founder-close", focus: beat.targetId, variant }
          : { name: "founder-close", variant };
      }

      return { name: "shark-close", focus: beat.speakerId, variant };
    },
    setMood(next) {
      mood = next;
      if (mood === "lobby" && focusPass) focusPass.enabled = false;
      mount.dataset.mood = next;
    },
    reset() {
      statuses.clear();

      if (handshakeId) {
        const shark = sharks.get(handshakeId);

        if (shark) {
          shark.setHandshake(false);
          shark.root.position.copy(shark.root.userData.seat.position);
        }
      }

      handshakeId = null;
      releaseAt = Infinity;

      for (const [id, character] of sharks) {
        character.setPose(RESTING_POSE[id] || "sit");
        character.setSpeaking(false);
        character.setThinking(false);
        character.setExpression(null);
      }

      founder?.setHandshake(false);
      speakerId = null;
      speakerLookAt = null;
      setShot("establishing");
    },
    destroy() {
      renderer.setAnimationLoop(null);
      observer?.disconnect();
      renderer.dispose();
    },
  };
}

// Same interface, no 3D, for browsers without WebGL.
function createNullStudio(mount) {
  const noop = () => {};
  return {
    setSharks: noop,
    setPlayback: noop,
    advance: noop,
    setPitch(pitch) {
      mount.dataset.pitch = pitch.id || "custom";
    },
    setDeck(canvases) {
      mount.dataset.deckSlides = String(canvases.length);
      mount.dataset.deckSlide = canvases.length ? "0" : "";
    },
    showDeckSlide(index) { mount.dataset.deckSlide = String(index); },
    placeFounder(position) {
      mount.dataset.founder = position;
    },
    walkTo(position) {
      mount.dataset.founder = position === "mark" ? "mark" : "offstage";
    },
    handshake() {
      mount.dataset.founder = "handshake";
    },
    releaseHandshake() { mount.dataset.founder = "standing"; mount.dataset.shot = "profile"; },
    demoCue: noop,
    sayWord: noop,
    setSpeaker: noop,
    setSharkStatus: noop,
    setShot(name) {
      mount.dataset.shot = name;
    },
    shotForBeat: () => ({ name: "establishing" }),
    setMood(next) {
      mount.dataset.mood = next;
    },
    reset: noop,
    destroy: noop,
  };
}

// The 3D studio: renderer, cast, blocking, and the director of photography.
// Exposes the same calls the app uses to drive the show (who is speaking,
// shark statuses, founder walks, handshakes, and camera shots).

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PortraitFocusPass } from "./lens.js";
import { createPortraitPanel } from "./portrait-panel.js";
import { slideInset } from "../pitchDeck.js";
import { CLASP, STAND_FORWARD, castFounder, chairRise, restingPose } from "./body.js";
import { GREETING, planHandshake } from "./performance.js";
import { softwareFrameQueue } from "./software-frames.js";
import { firstNote } from './props.js';
import { coverage, cutAt, motivation, performanceAt } from "./acting.js";
import { createCharacter } from "./character.js";
import { addStudioLights, createSet, FOUNDER_MARK, seatTransform } from "./set.js";

const HALLWAY_ENTRY = new THREE.Vector3(11.2, 0, 0);
const HALLWAY_EXIT = new THREE.Vector3(13.5, 0, 0);
const SEATED_HEAD_Y = 1.24;
const LOBBY_CAMERA = { pos: [7.55, 1.48, -3.75], target: [1.0, 1.04, 0.72], fov: 38 };
const STANDING_HEAD_Y = 1.66;

function restFor(look) {
  return restingPose[look?.portrait || look?.model] || "sit";
}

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

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function disposeTree(object) {
  const released = new Set();
  function release(resource) {
    if (!resource || released.has(resource) || resource.userData?.sharedPattern) return;
    released.add(resource);
    resource.dispose();
  }
  object.traverse((child) => {
    if (child.isMesh) {
      if (child.isInstancedMesh) release(child);
      release(child.geometry);
      release(child.skeleton);
      const materials = Array.isArray(child.material) ? child.material : [child.material];

      for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) release(value);
        release(material);
      }
    }
  });
}

function requestedQuality() {
  const requested = new URLSearchParams(window.location.search).get("quality");
  return requested === "low" || requested === "high" ? requested : null;
}

// Use a single frame for the reach, clasp and release. Measure from the
// taller crown to the lower relaxed hand, even when captions or controls
// are temporarily hidden. A hover must never move the camera.
export function dealFrame(host, guest, distance, width, height) {
  // Match the positions of the terms card and player in styles.css.
  const landscape = width > height && height <= 500;
  const above = landscape ? 60 : width <= 760 ? 89 : width / height <= 1.3 ? 104 : 0;
  const below = landscape ? 144 : width <= 560 ? 239 : 213;
  const usable = Math.max(.36, 1 - (above + below) / height);
  const top = Math.max(host.shoulder.y, guest.shoulder.y) + .48;
  // Allow for the investor's free hand and the founder's near hand
  // dropping below the cuff at the end of the release.
  const bottom = Math.min(
    host.shoulder.y - host.arm - host.forearm - .196,
    guest.shoulder.y - guest.arm - guest.forearm - .229,
  );
  const vertical = (top - bottom) / usable;
  const span = Math.max(vertical, (distance + .4) * height / width);
  return { span, target: top - vertical * (.5 - above / height) };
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

  const gl = renderer.getContext();
  const queue = softwareFrameQueue(gl);
  const software = Boolean(queue);
  const quality = requestedQuality() || (software || matchMedia("(pointer: coarse)").matches ? "low" : "high");
  // Keep the first frame responsive on CPU renderers, even with high effects selected.
  const frameInterval = 1 / (software ? 24 : quality === "high" ? 60 : 30);
  let sinceFrame = Infinity;
  mount.dataset.quality = quality;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral tone mapping keeps skin hue in bright key light (ACES bleaches it).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = quality === "high" ? .91 : 1.0;
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  mount.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#050302");
  scene.fog = new THREE.Fog("#070403", 16, 34);
  if (quality === "high" && !software) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  }
  scene.environmentIntensity = 0.24;

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.05, 80);
  const set = createSet({ quality, software, environment: scene.environment });
  const portraitPanel = createPortraitPanel(renderer,scene);
  scene.add(set.root);
  const followFill = addStudioLights(scene, { quality, software });

  let composer = null;
  let bloom = null;
  let focusPass = null;

  if (quality === "high") {
    const target = new THREE.WebGLRenderTarget(16, 16, { samples: software ? 0 : 4, type: THREE.HalfFloatType });
    target.depthTexture = new THREE.DepthTexture(16, 16, THREE.UnsignedIntType);
    composer = new EffectComposer(renderer, target);
    // Only the 3D pass has mesh edges. The lens and glow passes draw a
    // screen quad. Repeating 4x MSAA and depth resolves there is costly,
    // particularly on a Retina display. The output pass swaps back.
    if (!software) {
      composer.writeBuffer.samples = 0;
      composer.writeBuffer.depthTexture = null;
      composer.writeBuffer.depthBuffer = false;
    }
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
  const cues=new Map();
  let coveragePlan=null, mainShot=null, beatStart=0, beatSpan=0, insert=null, negotiating=false;

  function directBeat(beat,script,primary,timing) {
    beatStart=time;
    beatSpan=(timing.preMs+timing.typeMs+timing.holdMs)/1000;
    mainShot=primary;
    insert=null;
    coveragePlan=!reducedMotion && playbackSpeed<=2 ? coverage(beat,script,statuses,sharkOrder) : null;
    negotiating=coveragePlan?.kind==='bid' || beat.kind==='accept';
    const answer=script.find(b=>b.kind==='answer' && b.text.length>=73);
    const previousNotes=answer && answer.index<beat.index;
    const writer=sharkOrder.indexOf('wes')-1;
    set.desks.forEach((desk,i)=>desk.reset(i===writer && previousNotes && !reducedMotion,
      i===writer ? firstNote(answer?.text) : null));
    cues.clear();
    function direct(actor,id,index) {
      const cue=reducedMotion ? null : motivation(beat,coveragePlan,id,index,statuses.get(id),time);
      if(cue)cues.set(id,cue);
      const desk=cue?.business==='notes' ? set.desks[index-1] : cue?.business==='water' ? set.desks[index] : null;
      actor?.direct(cue,desk);
    }
    sharkOrder.forEach((id,i)=>direct(sharks.get(id),id,i));
    direct(founder,'founder',5);
    setShot(primary.name,primary.focus,primary.variant);
    return !!coveragePlan && coveragePlan.kind!=='bid';
  }

  function directCut() {
    if(!coveragePlan || handshakeId)return;
    if(coveragePlan.kind==='bid') {
      if(!insert && mainShot.name==='shark-medium' && time-beatStart>2.55 && beatSpan>6.1 && playbackSpeed<=2) {
        insert='terms';
        setShot('shark-close',mainShot.focus,mainShot.variant);
      }
      return;
    }
    const next=playbackSpeed>2 ? null : cutAt(coveragePlan,time-beatStart,beatSpan);
    if(next===insert)return;
    insert=next;
    if(!next) {
      setShot(mainShot.name,mainShot.focus,mainShot.variant);
      return;
    }
    const id=coveragePlan.id;
    if(next==='shark-close')sharks.get(id)?.listen(time);
    setShot(next,next==='product'?null:id);
  }
  const shot = { name: "establishing", focus: null, from: new THREE.Vector3(), target: new THREE.Vector3(), drift: new THREE.Vector3(), fov: 34, start: 0 };
  const framing = new THREE.Vector3();
  const clock = new THREE.Clock();
  let time = 0;
  const founderMotion = { mode: "offstage", from: new THREE.Vector3(), to: new THREE.Vector3(), start: 0, duration: 0, face: -Math.PI / 2, onArrive: null };
  let handshakeId = null;
  let clasp = {...CLASP, distance:2*CLASP.reach, tilt:0};
  let releaseAt = Infinity;
  let reactionAt = Infinity;
  function releaseHandshake() {
    if (!handshakeId) return;
    const investor = sharks.get(handshakeId);
    const release = Math.min(time,releaseAt);
    founder?.finishGreeting(release);
    investor?.finishGreeting(release);
    // Give the investor the first nod, then let the founder respond.
    if (!reducedMotion) {
      investor?.listen(time + .08);
      founder?.listen(time + .74);
    }
    // Hold both profiles through the exchange, then finish over the
    // founder’s shoulder. Seeking directly to the verdict skips the hold.
    reactionAt = time + (time >= releaseAt && !reducedMotion ? 2.34 : 0);
    releaseAt = Infinity;
    mount.dataset.founder = "standing";
    const start = shot.start;
    setShot("profile");
    // Continue the move through the release until the reaction cut.
    shot.start = start;
  }
  let entranceStyle = "stride";
  let slides = [];
  let slideIndex = 0;
  let portraitInsert = null;
  let insertFraction = .42;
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
    return position.clone().addScaledVector(forward, STAND_FORWARD + clasp.distance);
  }

  // --- Camera -----------------------------------------------------------------

  function dealPair(id) {
    const {position,forward}=seatOf(id);
    const middle=position.clone().addScaledVector(forward, STAND_FORWARD + clasp.reach).setY(1.345);
    // The camera looks just past the founder. At the far end of the
    // row it must clear the heads of the other seated investors, while
    // on the near end a smaller angle shows the founder's free hand.
    const yaw = THREE.MathUtils.degToRad(3 + 4 * THREE.MathUtils.smoothstep(position.z, -2.5, 0));
    const pos=middle.clone().addScaledVector(rightOf(forward),-3.87*Math.cos(yaw))
      .addScaledVector(forward,3.87*Math.sin(yaw)).setY(1.525);
    return {pos:pos.toArray(),target:middle.toArray(),fov:29,dolly:.23};
  }

  function computeShot(name, focusId, variant = 0) {
    const side = variant % 2 ? -1 : 1;

    switch (name) {
      case "panel":
        return { pos: [8.04, 1.30, .045], target: [.5, .794, 0], fov: 28.1, dolly: .12 };
      case "profile": {
        if (handshakeId) return dealPair(handshakeId);
        // Shoot past the deck. The founder looks into open space on
        // the left and the figures on the slide stay out of the face.
        return { pos: [2.82,1.53,1.83], target: [FOUNDER_MARK.x,1.31,-.247], fov: 22.6, dolly: .16 };
      }
      case "pitch-wide":
        return { pos: [.99, 1.37, -.42], target: [5.62, 1.25, .74], fov: 41, dolly: .08 };
      case "deck":
        return { pos: [2.1, 1.95, 0.18], target: [6.5, 1.95, 2.2], fov: 34, dolly: 0 };
      case "product":
        return { pos: [4.22, 1.62, .91], target: [6.24, 1.14, 1.59], fov: 21.8, dolly: .12 };
      case "hallway":
        return { pos: [-0.35, 1.8, 0.7], target: [9.5, 1.32, -0.05], fov: 23, dolly: 0.3 };
      case "founder-close":
        return { pos: [3.18, 1.57, .59 + .12 * side], target: [FOUNDER_MARK.x, 1.47, 0], fov: 18.5, dolly: .09 };
      case "notebook":
      case "business":
      case "exchange": {
        const {position,forward}=seatOf(focusId);
        const lateral=rightOf(forward).negate();
        const from=(x,y,z)=>position.clone().addScaledVector(lateral,x).addScaledVector(forward,z).setY(y);
        // Square the insert to the sheet. Looking across the pen from
        // the thumb side keeps the numbers legible as they are written.
        if(name==='notebook') {
          const {folio}=set.desks[sharkOrder.indexOf(focusId)-1];
          const at=(x,y,z)=>folio.localToWorld(new THREE.Vector3(x,y,z)).toArray();
          return {pos:at(.225,.621,.222),target:at(.003,.054,-.005),fov:24.8,dolly:.036,
            up:new THREE.Vector3(-.13,0,1).transformDirection(folio.matrixWorld)};
        }
        if(name==='exchange') {
          const other=seatOf(coveragePlan?.partner);
          const midpoint=position.clone().lerp(other.position,.5);
          const axis=forward.clone().lerp(other.forward,.5).normalize();
          // Look along the row at a slight angle. Leave room for the
          // nearer armrest as both speakers settle back in their seats.
          const pos=midpoint.clone().addScaledVector(axis,3.95)
            .addScaledVector(lateral,.74).setY(1.22);
          return {pos:pos.toArray(),target:midpoint.addScaledVector(lateral,.074).setY(1.062).toArray(),fov:23.8,dolly:.115};
        }
        if (coveragePlan?.kind==='notes')return {pos:from(-1.48,1.56,2.08).toArray(),
          target:from(-.257,.80,.164).toArray(),fov:32,dolly:.06};
        return {pos:from(1.37,1.34,1.89).toArray(),target:from(.265,.913,.13).toArray(),fov:27,dolly:.10};
      }
      case "shark-close": {
        const { position, forward } = seatOf(focusId);
        const right = rightOf(forward);
        const pos = position.clone().addScaledVector(forward, 2.06).addScaledVector(right, (focusId === "rex" ? -.11 : -.39) - .12 * side).setY(1.27);
        const target = position.clone().addScaledVector(forward, -.03).setY(1.212);
        return { pos: pos.toArray(), target: target.toArray(), fov: 15.35, dolly: .085 };
      }
      case "shark-medium": {
        const { position, forward } = seatOf(focusId);
        const right = rightOf(forward);
        const pos = position.clone().addScaledVector(forward, 2.75).addScaledVector(right, -0.56 - 0.17 * side).setY(1.24);
        const target = position.clone().setY(1.008);
        return { pos: pos.toArray(), target: target.toArray(), fov: 22.7, dolly: .155 };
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
        const pos = middle.clone().addScaledVector(rightOf(forward), -4.9).addScaledVector(forward, 0.5).setY(1.58);
        return { pos: pos.toArray(), target: middle.toArray(), fov: 45, dolly: 0.2 };
      }
      case "handshake":
        return dealPair(focusId || handshakeId || sharkOrder[0]);
      case "establishing":
      default:
        return { pos: [2.8, 3.05, 8.4], target: [2.4, 0.85, -0.2], fov: 38, dolly: 0.7 };
    }
  }

  function setShot(name, focusId = null, variant = 0) {
    sinceFrame = Infinity;
    const resolved = name === "wide" ? "establishing" : name;
    const spec = computeShot(resolved, focusId, variant);
    shot.name = resolved;
    shot.focus = focusId;
    shot.from.fromArray(spec.pos);
    shot.target.fromArray(spec.target);
    framing.copy(shot.target);
    shot.drift.copy(shot.target).sub(shot.from).normalize().multiplyScalar(spec.dolly);
    shot.fov = spec.fov;
    shot.up = spec.up;
    shot.start = time;
    // The opening crane begins behind the founder's presentation screen.
    // Clear the rig in camera without changing the set or its reflections.
    camera.near = resolved === "panel" ? 3.5 : .05;
    set.board.setDemo(resolved === "product");
    if (focusPass) {
      focusPass.uniforms.clip.value.x = camera.near;
      focusPass.enabled = mood !== "lobby" && !software;
      const tight = ["product", "founder-close", "shark-close", "shark-medium", "business", "notebook", "exchange", "ots", "handshake", "profile", "hallway"].includes(resolved);
      focusPass.uniforms.lens.value.y = tight ? .0134 : resolved === "panel" ? .0036 : .001;
    }
    mount.dataset.shot = resolved;
    mount.dataset.action = insert ? coveragePlan.kind : "";
    mount.dataset.focus = focusId || "";
    updateInsert();
    updateCamera(true);
  }

  // On portrait phones, reflow the aired slide below the founder.
  function updateInsert() {
    const narrow = camera.aspect < .78;
    const active = narrow && (shot.name==="deck" || shot.name==="pitch-wide")
      && founderMotion.mode==="standing" && !handshakeId;
    const next = active ? slides[slideIndex] : null;
    if (portraitInsert!==next) {
      portraitInsert?.remove();
      portraitInsert = next || null;
      set.deck.showInsert(Boolean(portraitInsert));
      if (portraitInsert) {
        portraitInsert.className = "presentation-inset";
        mount.append(portraitInsert);
      }
    }
    if (portraitInsert) insertFraction = portraitInsert.offsetTop / (mount.clientHeight || 1);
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

    const portrait = camera.aspect < .85;
    if (shot.name === "hallway" && founder) {
      // Track from inside the aquarium tunnel to a full-body frame on the mark.
      const x = founder.root.position.x;
      const reveal = THREE.MathUtils.smoothstep(11.2 - x, 0.7, 5.9);
      camera.position.set(x - 3.9, 1.22 + reveal * 0.22, -0.4 - reveal * 1.45);
      camera.lookAt(x, portrait?.905:1.04, 0);
      camera.fov = portrait ? 37-reveal*3 : fitFov(35 - reveal * 4, camera.aspect);
      if (focusPass) focusPass.uniforms.focusMeters.value=Math.hypot(3.9,camera.position.z);
      camera.updateProjectionMatrix();
      return;
    }
    const progress = reducedMotion ? 0 : easeInOut(Math.min(1, (time - shot.start) / 9));
    camera.position.copy(shot.from).addScaledVector(shot.drift, progress);
    shot.target.copy(framing);

    const angleFor = (span,depth) => THREE.MathUtils.radToDeg(2*Math.atan(span/(2*depth)));
    const isPortrait = ["founder-close", "shark-close", "shark-medium", "product"].includes(shot.name);
    let focalDistance;
    let fov = isPortrait && portrait ? shot.fov * 1.28 : fitFov(shot.fov, camera.aspect);
    if (shot.name==="panel") {
      // Keep both outer armrests even on 4:3 displays.
      fov=angleFor(Math.max(2.38,6.19/camera.aspect),7.09);
      if (!reducedMotion && camera.aspect >= 1.24) {
        // Land at eye height as the narrator finishes introducing the panel.
        const lift = (1 - Math.min(1, (time - shot.start) / 6.8)) ** 2;
        camera.position.x += .62 * lift;
        camera.position.y += .57 * lift;
        camera.position.z += .76 * lift;
        shot.target.z += .074 * lift;
      }
    } else if (portraitInsert && founder) {
      const head = founder.headPosition();
      camera.position.set(3.11+.07*progress,head.y+.02,shot.name==="deck"?.53:-.38);
      // Fit the head and shoulders above the slide and its optional strap.
      const height = Math.max(.459/Math.max(.235,insertFraction),.49/camera.aspect);
      shot.target.copy(head);
      shot.target.y -= height*(.486-insertFraction*.43);
      fov=angleFor(height,camera.position.distanceTo(shot.target));
    } else if (shot.name==="deck") {
      fov=angleFor(Math.max(2.06,3.40/camera.aspect),4.77);
    } else if (shot.name==="pitch-wide") {
      fov=angleFor(Math.max(3.09,5.66/Math.max(.74,camera.aspect)),4.8);
      if (portrait && founder && ["exit","offstage"].includes(founderMotion.mode)) {
        camera.position.set(2.2,1.42,.28);
        shot.target.set(Math.min(8.6,founder.root.position.x),1.04,0);
        fov=angleFor(3.18,camera.position.distanceTo(shot.target));
      }
    } else if (shot.name==="profile" && handshakeId && time >= reactionAt) {
      const { forward } = seatOf(handshakeId);
      const face = headOf(handshakeId);
      const push = reducedMotion ? 0 : easeInOut(Math.min(1, (time - reactionAt) / 6));
      // Focus on the eyes beyond the nearer shoulder. Keep that shoulder
      // peripheral even in a square crop or a tall portrait viewport.
      camera.position.copy(face).addScaledVector(forward, 1.62 - .093 * push)
        .addScaledVector(rightOf(forward), portrait ? -.963 : -.884);
      camera.position.y += .027;
      shot.target.copy(face).addScaledVector(forward, portrait ? .029 : Math.min(.20, camera.aspect * .115));
      // Portrait graphics sit above the action. Reserve space for the
      // terms card on short phones as well as the captions below it.
      const height = Math.max(.679, .481 / camera.aspect);
      shot.target.y -= portrait ? height * .142 : .102;
      focalDistance = camera.position.distanceTo(face) - .04;
      fov = angleFor(height, focalDistance + .085 * push);
    } else if (handshakeId && (shot.name === "handshake" || shot.name === "profile")) {
      const { span, target } = dealFrame(
        sharks.get(handshakeId).greeting, founder.greeting, clasp.distance, frameWidth, frameHeight,
      );
      shot.target.y = target;
      const depth = camera.position.distanceTo(shot.target);
      fov = angleFor(span, depth + .19 * progress);
    } else if (shot.name==="deal-walk" && founder) {
      // Pan with the two performers, closing the frame as they meet. On
      // phones, travel alongside the founder outside the arc of chairs.
      const seat = seatOf(handshakeId || shot.focus);
      const lead = founder.root.position;
      const judge=sharks.get(handshakeId || shot.focus).root.position;
      const gap=lead.distanceTo(judge);
      const drawIn=1-THREE.MathUtils.smoothstep(gap,clasp.distance,5);
      if (portrait) {
        const settle=1-THREE.MathUtils.smoothstep(gap,clasp.distance,1.6);
        shot.target.copy(lead).addScaledVector(seat.forward,-.125-.217*settle).setY(.93+.12*settle);
        camera.position.copy(shot.target).addScaledVector(rightOf(seat.forward),-3.17)
          .addScaledVector(seat.forward,-.59+1.62*drawIn).setY(1.42);
        fov=angleFor(Math.max(2.36,1.10/camera.aspect),camera.position.distanceTo(shot.target));
      } else if (!reducedMotion) {
        shot.target.lerpVectors(judge,lead,.514).setY(.932+.248*drawIn);
        const width=gap+1.4+.5*drawIn;
        const height=Math.max(width/camera.aspect,2.45-.68*drawIn);
        fov=angleFor(height,camera.position.distanceTo(shot.target));
      }
    } else if (["business","notebook","exchange"].includes(shot.name)) {
      const book=shot.name==="notebook";
      const two=shot.name==="exchange";
      const distance=camera.position.distanceTo(shot.target);
      const height=book ? Math.max(.232,.219/camera.aspect)
        : two ? Math.max(1.129,2.11/camera.aspect)
        : coveragePlan?.kind==='notes' ? Math.max(1.405,.824/camera.aspect)
        : Math.max(1.09,.683/camera.aspect);
      if (two && portrait) {
        // Cut to a single on a narrow screen, with room for the eyeline.
        const head=headOf(shot.focus);
        shot.target.copy(head);
        if (coveragePlan?.partner) shot.target.lerp(headOf(coveragePlan.partner),.023);
        shot.target.y-=.15;
      } else if (two) {
        // Leave the hands above the controls. Frame from the seated eye
        // line so a nod from either actor doesn't tilt the whole shot.
        shot.target.y=SEATED_HEAD_Y-Math.min(.34,.214*height);
      }
      fov=angleFor(two && portrait?.804:height-.025*progress,distance);
    } else if (portrait && shot.name==="ots") {
      fov=23;
    } else if (shot.name==="shark-medium" && sharks.has(shot.focus)) {
      // Frame to the performer's height. On a phone the armrests define
      // the minimum width, so hands stay in frame during the offer.
      const head=headOf(shot.focus);
      const height=Math.max(1.06,.815/camera.aspect);
      shot.target.y=head.y-(portrait?.221:.259)*height;
      fov=angleFor(height-.039*progress,camera.position.distanceTo(shot.target));
    } else if (shot.name==="profile" && founder) {
      const head=founder.headPosition();
      shot.target.y=head.y-(portrait?.418:.322);
      if (portrait) {
        shot.target.z=-.048;
        fov=angleFor(Math.max(1.47,.67/camera.aspect),camera.position.distanceTo(shot.target));
      }
    } else if (portrait && shot.name==="product") {
      shot.target.y=1.094;
      fov=angleFor(.819/camera.aspect,2.18);
    }

    if (cut || camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // Keep the eyes on the upper third. Each performer has a different
    // seated and standing height, including changes when negotiating.
    if (shot.name === "shark-close" || shot.name === "founder-close") {
      const person = shot.name === "founder-close" ? founder : sharks.get(shot.focus);
      if (person) {
        const face = person.headPosition();
        if (face.y > 1) {
          const drop = shot.name === "founder-close" ? .104 : .092;
          // A slightly off-axis push toward the eyes, with lead room
          // on the side of the frame the performer is looking into.
          const push=reducedMotion?0:easeInOut(Math.min(1,(time-shot.start)/(negotiating?4.1:6.8)));
          const across=rightOf(face.clone().sub(camera.position).setY(0).normalize());
          const sign=shot.name==='founder-close'?1:-1;
          camera.position.addScaledVector(across,sign*.089*push);
          shot.target.copy(face).addScaledVector(across,sign*(portrait?.007:.027));
          const squeeze=negotiating?.922-.06*push:1-.026*push;
          shot.target.y -= drop*squeeze + (portrait ? .038 : 0);
          camera.position.y = face.y + .012+.009*(1-push);
          camera.fov = fov*squeeze;
          camera.updateProjectionMatrix();
          focalDistance = camera.position.distanceTo(face)-.055;
        }
      }
    }
    if (shot.up) camera.up.copy(shot.up);
    camera.lookAt(shot.target);
    if (shot.up) camera.up.set(0,1,0);
    if (focusPass?.enabled) focusPass.uniforms.focusMeters.value = focalDistance ?? camera.position.distanceTo(shot.target);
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

    return restFor(sharks.get(id)?.look);
  }

  function refreshLooks() {
    const founderHead = founder && founderMotion.mode !== "offstage" ? headOf("founder") : FOUNDER_MARK.clone().setY(STANDING_HEAD_Y);
    const talker = speakerId && speakerId !== "narrator" ? speakerId : null;

    for (const [id, character] of sharks) {
      const cue=cues.get(id);
      const exchange=cue?.partner && performanceAt(cue,time).glance>.48;
      const waiting=cue && time-cue.start<cue.delay;
      const bidder=insert==='reaction' && id===shot.focus && cue?.respondTo;
      if(bidder && sharks.has(bidder)) {
        character.setLookTarget(headOf(bidder));
      } else if(exchange) {
        character.setLookTarget(headOf(cue.partner));
      } else if (id === handshakeId) {
        character.setLookTarget(founder ? headOf("founder") : founderHead);
      } else if (!waiting && talker && talker !== id && talker !== "founder") {
        character.setLookTarget(headOf(talker));
      } else {
        character.setLookTarget(founderHead);
      }
    }

    if (founder) {
      const response=insert==='reaction' && shot.focus==='founder' && cues.get('founder')?.respondTo;
      if (founderMotion.mode === "walking" || founderMotion.mode === "exit") {
        founder.setLookTarget(null);
      } else if (handshakeId) {
        founder.setLookTarget(headOf(handshakeId));
      } else if (response && sharks.has(response)) {
        founder.setLookTarget(headOf(response));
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
    previousFootstep = 0;
    previousProgress = 0;
    jumpHeight = 0;
    founderMotion.duration = Math.max(0.01, durationMs / 1000);
    founderMotion.mode = mode;
    updateInsert();
    founderMotion.onArrive = onArrive;
    founderMotion.walk=founder.walkBetween(founderMotion.from,founderMotion.to);
    mount.dataset.founder = mode;
  }

  function updateFounder(dt) {
    if (!founder || !["walking", "exit", "approach"].includes(founderMotion.mode)) {
      return;
    }

    const progress = Math.min(1, (time - founderMotion.start) / founderMotion.duration);
    const step=founderMotion.walk(progress);
    if (founderMotion.mode === "walking") founder.setEntrance(progress, entranceStyle);
    const hopping = founderMotion.mode === "walking" && entranceStyle === "hop";
    const flight = THREE.MathUtils.clamp((progress - 0.42) / 0.14, 0, 1);
    jumpHeight = hopping ? 0.18 * 4 * flight * (1 - flight) : 0;
    const landing = hopping && previousProgress < 0.56 && progress >= 0.56;
    if (playbackSpeed <= 2 && (landing || (step > previousFootstep && !(hopping && progress >= 0.38 && progress < 0.64)))) {
      onFootfall?.(landing,step);
    }
    previousFootstep = step;
    previousProgress = progress;
    if (founderMotion.mode === "approach" && handshakeId && progress >= .08) {
      const shark = sharks.get(handshakeId);
      const seat = seatOf(handshakeId);
      const transfer = chairRise((progress-.08)/.81);
      shark.setRise(transfer);
      shark.prepareGreeting(progress);
      founder.prepareGreeting(progress);
      shark.root.position.copy(seat.position).addScaledVector(seat.forward, transfer.forward);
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

  let frameWidth = 1, frameHeight = 1;
  function resize() {
    sinceFrame = Infinity;
    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;
    frameWidth = width;
    frameHeight = height;
    // Budget the HDR targets in physical pixels. At 2x density, a large
    // window otherwise costs four full frames of bandwidth per refresh.
    const ratio = software ? .75 : quality === "high"
      ? Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2_457_600 / (width * height))) : 1;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    // The composer was created at 1x. Pass the actual (rounded) buffer size,
    // then keep the soft glow at half resolution, independently of detail.
    const {width: w, height: h} = renderer.domElement;
    composer?.setSize(w,h);
    bloom?.setSize(w*.5,h*.5);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    updateInsert();
  }

  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  observer?.observe(mount);
  resize();

  const frustum = new THREE.Frustum();
  let lastPanelShadow = -Infinity;
  const projection = new THREE.Matrix4();
  const actorBounds = new THREE.Sphere(new THREE.Vector3(), 1.25);
  function inFrame(character) {
    actorBounds.center.copy(character.root.position);
    actorBounds.center.y += 0.92;
    return frustum.intersectsSphere(actorBounds);
  }

  function drawFrame() {
    const delta = clock.getDelta();
    // A software renderer can spend seconds redrawing the final panel
    // behind the results. Keep that frame until a resize, seek or replay.
    const held = playbackStatus === "paused" || (software && playbackStatus === "finished");
    if (mood === "lobby" || document.hidden || (held && sinceFrame !== Infinity)) return;
    sinceFrame += delta;

    // A small scheduling tolerance prevents a 16.6 ms refresh from
    // repeatedly missing a 16.67 ms interval and halving the frame rate.
    if (sinceFrame+.0015 < frameInterval) {
      return;
    }

    const cut = sinceFrame === Infinity;
    if (queue && !queue.ready(cut)) return;
    const wallDt = Math.min(0.25, cut ? delta : sinceFrame);
    if (playbackStatus === "finished") time += wallDt;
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
    const gallery = shot.name==="panel" && camera.aspect<1.24 && sharks.size===5;
    const wideShot=["establishing","panel","hallway","pitch-wide","deal-walk","ots"].includes(shot.name);
    const distant = wideShot && !gallery && !portraitInsert;
    set.soles.reset();
    let seatIndex = 0;
    for (const character of sharks.values()) {
      const appeared = !character.root.visible;
      character.root.visible = gallery || inFrame(character);
      if (character.root.visible) {
        character.setWide(distant && shot.name!=="ots");
        character.update(dt, time, appeared && "cut");
        character.seatContacts(set.seats[seatIndex].contacts);
        if (distant) character.footContacts(set.soles.add);
      }
      seatIndex++;
    }

    if (founder) {
      const appeared = !founder.root.visible;
      founder.root.visible = shot.name !== "panel" && founderMotion.mode !== "offstage" && inFrame(founder);
      if (founder.root.visible) {
        founder.setWide(distant && shot.name!=="hallway");
        founder.update(dt, time, appeared && "cut");
        founder.footContacts(set.soles.add);
      }
    }
    const location = founderMotion.mode === "offstage" ? null : founder?.root.position;
    followFill(handshakeId ? location : null);
    set.update(time, location?.x, location?.z, founderMotion.mode === "walking" ? jumpHeight : 0);

    set.reflectFloor(distant, time,
      ["walking","approach","exit"].includes(founderMotion.mode));
    // The wide panel is seated. Keep fine motion and contact shading at
    // full rate, but reuse its two large shadow maps between light passes.
    const reuse = shot.name==="panel" && !gallery && !handshakeId && !cut && time-lastPanelShadow < .095;
    renderer.shadowMap.autoUpdate = !reuse;
    if (!reuse) lastPanelShadow = shot.name==="panel" ? time : -Infinity;
    if (gallery) {
      portraitPanel([...sharks.values()],set.seats,reducedMotion?0:easeInOut(Math.min(1,(time-shot.start)/7)));
    } else if (composer) {
      composer.render(dt);
    } else {
      renderer.render(scene, camera);
    }
    if (mood === "show") queue?.submitted();
  }

  return {
    async prime(onSlowFrame) {
      // Compile the opening shot and upload the meshes behind the title.
      // The director, sound and subtitles must start together after that.
      if (mood !== "lobby" || document.hidden) return;
      mood="priming";
      try {
        setShot("panel");
        // Start all variants together so expensive skin and garment shaders
        // can link off the UI thread. Compile in the same colour space as
        // the first frame, including the direct portrait render on phones.
        if (renderer.extensions.has("KHR_parallel_shader_compile")) {
          const previous = renderer.getRenderTarget();
          let ready;
          try {
            if (composer && camera.aspect >= 1.24) renderer.setRenderTarget(composer.readBuffer);
            ready = renderer.compileAsync(scene,camera);
          } finally {
            renderer.setRenderTarget(previous);
          }
          await ready;
        }
        drawFrame();
        const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        if (fence) {
          gl.flush();
          const start=performance.now();
          // CPU renderers may compile the first draw after returning
          // from render(). Starting the clock then can skip the opening
          // narration. Poll without queuing extra frames on a busy GPU.
          const budget=software ? 30_000 : 2500;
          let notified=false;
          try {
            while (gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
              const elapsed=performance.now()-start;
              if (elapsed>=budget || gl.isContextLost()) break;
              if (!notified && elapsed>1500) {
                notified=true;
                onSlowFrame?.();
              }
              await new Promise(resolve=>setTimeout(resolve,software ? 40 : 8));
            }
          } finally {
            gl.deleteSync(fence);
          }
        }
      } finally {
        mood="lobby";
        sinceFrame=Infinity;
      }
    },
    setSharks(list) {
      for (const character of sharks.values()) {
        scene.remove(character.root);
        disposeTree(character.root);
      }

      sharks.clear();
      sharkOrder = list.map((shark) => shark.id);

      list.forEach((shark, index) => {
        const { position, yaw } = seatTransform(index);
        const character = createCharacter({ look: shark.look, color: shark.color, seed: index + 1, pose: restFor(shark.look) });
        character.root.position.copy(position);
        character.root.rotation.y = yaw;
        character.root.userData.seat = { position: position.clone(), yaw };
        scene.add(character.root);
        sharks.set(shark.id, character);
      });
      return Promise.all(Array.from(sharks.values(), character => character.ready));
    },
    advance(ms) {
      time += ms / 1000;
      directCut();
      updateFounder(ms / 1000);
      if (time >= releaseAt) releaseHandshake();
    },
    setPlayback(speed, status) {
      playbackSpeed = speed;
      playbackStatus = status;
      sinceFrame = Infinity;
    },
    snapPose() {
      if (founder && founderMotion.mode === "standing") founder.root.rotation.y = founderMotion.face;
      refreshLooks();
      for (const actor of sharks.values()) actor.update(0, time, true);
      founder?.update(0, time, true);
      sinceFrame = Infinity;
      updateCamera(true);
    },
    setPitch(pitch, seed = 1) {
      entranceStyle = reducedMotion ? "stride" : ["stride", "wave", "stride"][(seed - 1) % 3];
      const role = castFounder(pitch);
      const key = JSON.stringify([pitch.founder.name,role]);

      if (key !== founderLook) {
        const previous = founder;
        founder = createCharacter(role);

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
      return founder.ready;
    },
    setDeck(canvases, deck) {
      slides = deck?.slides?.map(slideInset) || canvases;
      slideIndex = 0;
      set.deck.setSlides(canvases);
      updateInsert();
      mount.dataset.deckSlides = String(canvases.length);
      mount.dataset.deckSlide = canvases.length ? "0" : "";
    },
    showDeckSlide(index) {
      slideIndex = index;
      set.deck.showSlide(index);
      updateInsert();
      mount.dataset.deckSlide = String(index);
    },
    placeFounder(position) {
      if (!founder) {
        return;
      }

      founder.setWalking(false, true);
      founder.setHandshake(false);
      founderMotion.mode = position === "mark" ? "standing" : "offstage";
      updateInsert();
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
        moveFounder(HALLWAY_EXIT, durationMs * 2.35, "exit");
      }
    },
    handshake(sharkId, durationMs = 3100) {
      const shark = sharks.get(sharkId);

      if (!founder || !shark) {
        return;
      }

      handshakeId = sharkId;
      clasp = planHandshake(shark.greeting,founder.greeting);
      reactionAt = Infinity;
      const { position, forward } = seatOf(sharkId);
      const spot = handshakeSpot(sharkId);
      setShot("deal-walk", sharkId);
      const finishHandshake = () => {
        setShot("handshake", sharkId);
        const yaw = Math.atan2(-forward.x, -forward.z);
        faceFounder(yaw);
        founder.root.rotation.y = yaw;
        shark.setPose("stand", true);
        const standSpot = position.clone().addScaledVector(forward, STAND_FORWARD);
        shark.root.position.copy(standSpot);
        const contact = position.clone().addScaledVector(forward, STAND_FORWARD + clasp.reach).setY(clasp.height);
        founder.setExpression("smile");
        shark.setExpression("smile");
        founder.setHandshake(true, contact, shark, -clasp.tilt, time);
        shark.setHandshake(true, contact, founder, clasp.tilt, time);
        releaseAt = time + GREETING.release;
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
    directBeat,
    landedReaction(beat) {
      if(!coveragePlan || coveragePlan.kind!=='bid' || playbackSpeed>2 || handshakeId)return;
      const id=coveragePlan.id;
      const actor=id==='founder'?founder:sharks.get(id);
      if(!actor || id===speakerId)return;
      // Read the price first. The competing bidder looks up on the
      // reveal, not at the beginning of a sentence explaining the terms.
      const cue=cues.get(id);
      if(cue) {
        cue.start=time;
        cue.delay=.036;
        cue.respondTo=beat.speakerId;
      }
      insert='reaction';
      this.cutToListener(id,beat.index);
    },
    voiceLevel(id,timing) {
      (id === "founder" ? founder : sharks.get(id))?.voiceLevel(timing);
    },
    sayWord(id, word, span) {
      (id === "founder" ? founder : sharks.get(id))?.sayWord(word, time, span);
    },
    demoCue(cue) { set.board.demoCue(cue); },
    cutToListener(id,variant=0) {
      if (handshakeId || reducedMotion || playbackSpeed>2) return;
      const actor=id==="founder"?founder:sharks.get(id);
      if (!actor || id===speakerId) return;
      // Only the camera changes sides. The speaker's mouth, sound,
      // transcript and both eye lines continue on the same clock.
      setShot(id==="founder"?"founder-close":"shark-close",id,variant);
      actor.listen(time);
    },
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

      if (["counter","accept","ask"].includes(beat.kind) && beat.speakerId==="founder") {
        return {name:"founder-close",focus:"founder",variant};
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
      if (mood === "lobby") queue?.clear();
      renderer.setAnimationLoop(mood === "show" ? drawFrame : null);
      if (focusPass) focusPass.enabled = mood === "show" && !software;
      mount.dataset.mood = next;
    },
    reset() {
      statuses.clear();
      cues.clear();
      coveragePlan=mainShot=insert=null;
      negotiating=false;
      for (const desk of set.desks)desk.reset();
      for (const actor of sharks.values())actor.direct(null);
      founder?.direct(null);
      founderMotion.onArrive = null;

      if (handshakeId) {
        const shark = sharks.get(handshakeId);

        if (shark) {
          shark.setHandshake(false);
          shark.root.position.copy(shark.root.userData.seat.position);
        }
      }

      handshakeId = null;
      reactionAt = Infinity;
      releaseAt = Infinity;

      for (const [id, character] of sharks) {
        character.setPose(restFor(character.look));
        character.setSpeaking(false);
        character.setThinking(false);
        character.setExpression(null);
      }

      founder?.setHandshake(false);
      founder?.setExpression(null);
      founder?.setSpeaking(false);
      speakerId = null;
      speakerLookAt = null;
      setShot("establishing");
    },
    destroy() {
      queue?.clear();
      renderer.setAnimationLoop(null);
      observer?.disconnect();
      portraitInsert?.remove();
      for(const pass of composer?.passes??[]) pass.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}

// Same interface, no 3D, for browsers without WebGL.
function createNullStudio(mount) {
  const noop = () => {};
  return {
    prime: noop,
    directBeat(beat,script,shot) {this.setShot(shot.name);},
    landedReaction: noop,
    voiceLevel: noop,
    setSharks: noop,
    setPlayback: noop,
    snapPose: noop,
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
    cutToListener: noop,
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

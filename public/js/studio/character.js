// One performance rig drives the tailored cast and the low-cost stand-ins
// retained for missing assets. Units are metres and characters face +Z.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { articulateFingers, fitGrip, gestureRig, leadingSide } from './gesture.js';
import { articulationAt, mouthCues, phrasing } from './delivery.js';
import { performanceAt } from './acting.js';
import { detailControl } from './detail.js';
import { SEAT, buildFor, fitLeg, fitSkirt, restingPose, risingLegs, seatedLegs, standingHeight, standingLegs } from "./body.js";
import { fitUpperBody, fitHands } from "./upperBody.js";
import { wristWear } from "./wristwear.js";
import { suiting, tailorJacket, torsoRadius } from "./wardrobe.js";
import { GREETING, claspWeight, createHandshakeSolver, entranceAction, greetingFor, greetingLift, greetingReach, planWalk, stridePose } from "./performance.js";
import { installPortrait } from "./portrait.js";
import { createRetarget } from "./skin.js";
import { outfitTexture, shadeHex, surfaceTexture } from "./textures.js";

const HEAD_R = 0.122;
const STILL_ACTION = entranceAction(0, "stride");
const STILL_GAIT = stridePose(0, 0, STILL_ACTION);
// Hair and beard pieces are spheres of HEAD_R scaled to the sculpted head.
const HEAD_SCALE = [0.86, 1.15, 0.97];
const HEAD_DEPTH = 1.1;
const HEAD_WIDTH = 0.94;

// Side profile of the skull (radius, height): cranium, temples, cheekbones,
// jaw, and chin. Revolved and squashed into a head shape.
const HEAD_PROFILE = [
  [0.0, -0.13], [0.03, -0.127], [0.05, -0.116], [0.066, -0.095], [0.079, -0.068], [0.09, -0.036],
  [0.098, 0.0], [0.102, 0.042], [0.1, 0.078], [0.09, 0.106], [0.071, 0.125], [0.041, 0.137], [0.0, 0.142],
];

function headRadiusAt(y) {
  for (let index = 1; index < HEAD_PROFILE.length; index += 1) {
    const [r1, y1] = HEAD_PROFILE[index - 1];
    const [r2, y2] = HEAD_PROFILE[index];

    if (y <= y2) {
      return r1 + ((y - y1) / (y2 - y1)) * (r2 - r1);
    }
  }

  return 0;
}

// Where the face surface is, in head space, at a given height and side offset.
function faceZ(y, x = 0) {
  const radius = headRadiusAt(y);
  const across = x / HEAD_WIDTH;
  return HEAD_DEPTH * Math.sqrt(Math.max(0, radius * radius - across * across));
}

function sculptedGeometry({ from = -0.13, to = 0.142, grow = 1, phiStart = 0, phiLength = Math.PI * 2 } = {}) {
  const curve = new THREE.SplineCurve(HEAD_PROFILE.map(([radius, y]) => new THREE.Vector2(radius * grow, y * (grow > 1 ? 1.01 : 1))));
  const points = curve.getPoints(48).filter((point) => point.y >= from - 0.0001 && point.y <= to + 0.0001);
  return new THREE.LatheGeometry(points, 56, phiStart, phiLength);
}

const POSES = {
  stand: {
    pelvisY: 0.93,
    spine: [0, 0, 0],
    neck: [0, 0, 0],
    shoulderL: [0.05, 0, 0.1],
    elbowL: [-0.22, 0, 0],
    shoulderR: [0.05, 0, -0.1],
    elbowR: [-0.22, 0, 0],
    hipL: [0, 0, 0.03],
    kneeL: [0, 0, 0],
    hipR: [0, 0, -0.03],
    kneeR: [0, 0, 0],
  },
  sit: {
    pelvisY: SEAT.hip,
    spine: [-0.12, 0, 0],
    neck: [0.06, 0, 0],
    shoulderL: [-.18, 0, .36],
    elbowL: [-1.08, -.04, 0],
    shoulderR: [-.14, 0, -.35],
    elbowR: [-1.06, .095, 0],
    hipL: [-1.31, 0.06, 0],
    kneeL: [1.31, 0, 0],
    hipR: [-1.31, -0.06, 0],
    kneeR: [1.31, 0, 0],
  },
  // Leaning in, hands together: interested.
  sitLean: {
    pelvisY: SEAT.hip,
    spine: [0.14, 0, 0],
    neck: [-0.1, 0, 0],
    shoulderL: [-0.62, 0, 0.1],
    elbowL: [-1.15, -.76, 0],
    shoulderR: [-0.62, 0, -0.1],
    elbowR: [-1.04, .80, 0],
    hipL: [-1.31, 0.09, 0],
    kneeL: [1.31, 0, 0],
    hipR: [-1.31, -0.09, 0],
    kneeR: [1.31, 0, 0],
  },
  // Sitting back with arms crossed: out.
  sitCrossed: {
    pelvisY: SEAT.hip,
    spine: [-0.2, 0, 0],
    neck: [0.12, 0, 0],
    shoulderL: [-0.38, 0, 0.16],
    elbowL: [-1.7, -1.05, 0],
    shoulderR: [-0.38, 0, -0.16],
    elbowR: [-1.7, 1.05, 0],
    hipL: [-1.31, 0.06, 0],
    kneeL: [1.31, 0, 0],
    hipR: [-1.31, -0.06, 0],
    kneeR: [1.31, 0, 0],
  },
  // Slouched, legs wide: the wildcard's resting pose.
  sitSlouch: {
    pelvisY: SEAT.hip - .008,
    spine: [-0.24, 0, 0],
    neck: [0.16, 0, 0],
    shoulderL: [-.26, 0, .39],
    elbowL: [-1.10, -.035, 0],
    shoulderR: [-.42, 0, -.22],
    elbowR: [-1.04, .63, 0],
    hipL: [-1.27, 0.24, 0],
    kneeL: [1.27, 0, 0],
    hipR: [-1.27, -0.24, 0],
    kneeR: [1.27, 0, 0],
  },
  // Legs crossed at the knee.
  sitCrossLegs: {
    pelvisY: SEAT.hip + .006,
    spine: [-0.1, 0, 0],
    neck: [0.06, 0, 0],
    shoulderL: [-0.3, 0, 0.2],
    elbowL: [-1.05, -.63, 0],
    shoulderR: [-0.3, 0, -0.2],
    elbowR: [-1.09, .72, 0],
    hipL: [-1.72, -.493, 0],
    kneeL: [1.32, 0, 0],
    hipR: [-1.31, .170, 0],
    kneeR: [1.31, 0, 0],
  },
};

function addMesh(parent, geo, material, { position, rotation, scale, shadow = true } = {}) {
  const mesh = new THREE.Mesh(geo, material);

  if (position) {
    mesh.position.set(position[0], position[1], position[2]);
  }

  if (rotation) {
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  }

  if (scale !== undefined) {
    const value = Array.isArray(scale) ? scale : [scale, scale, scale];
    mesh.scale.set(value[0], value[1], value[2]);
  }

  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function group(parent, position = [0, 0, 0]) {
  const node = new THREE.Group();
  node.position.set(position[0], position[1], position[2]);
  parent.add(node);
  return node;
}

function standard(color, roughness = 0.7, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
}

// Jacket body from the hem (below the waist) up to the collar, sampled evenly
// in height so the painted outfit texture maps without stretching.
function torsoGeometry() {
  const points = [];
  const bottom = -0.13;
  const top = 0.5;

  for (let index = 0; index <= 30; index += 1) {
    const y = bottom + (index / 30) * (top - bottom);
    points.push(new THREE.Vector2(torsoRadius(y), y));
  }

  return new THREE.LatheGeometry(points, 56, Math.PI, Math.PI * 2);
}

// A shaped crew-neck dress follows the rib cage and slopes up the
// trapezius. The actual portrait supplies the skin inside the opening.
function dressBodice(parent, material) {
  const rings = [[-.13,.187,.116],[.08,.178,.112],[.25,.200,.135],
    [.35,.217,.144],[.408,.218,.121],[.439,.194,.099],
    [.461,.140,.080],[.486,.078,.060],[.505,.067,.057]];
  const positions = [], indices = [];
  const sides = 64;
  for (const [row,[height,width,depth]] of rings.entries()) {
    for (let side=0; side<sides; side++) {
      const angle = 2*Math.PI*side/sides;
      const collar = THREE.MathUtils.smoothstep(height,.38,.51);
      const front = Math.cos(angle);
      positions.push(width*Math.sin(angle),height-.008*collar*Math.max(0,front),depth*front-.017*collar);
      if (row) {
        const c=row*sides+side, d=row*sides+(side+1)%sides;
        indices.push(c-sides,d-sides,c,d-sides,d,c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  addMesh(parent,geometry,material);
}

function taperedLimb(parent, material, { top, bottom, length, joint = true }) {
  // Elliptical sleeve/trouser sections with a turned hem and compressed
  // cloth at the bend. The ridges disappear into the joint during flexion.
  const profile = [[1, .87], [.984, 1.06], [.96, 1.06], [.94, .98], [.88, 1.02],
    [.74, 1.05], [.56, 1.08], [.42, 1.04], [.18, 1.015], [.06, 1], [0, .98]];
  const outline = profile.map(([t, ease]) =>
    new THREE.Vector2(THREE.MathUtils.lerp(top, bottom, t) * ease, -t * length));
  const geometry = new THREE.LatheGeometry(outline, 32);
  const points = geometry.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const t = -points.getY(i) / length;
    const phi = Math.atan2(points.getX(i), points.getZ(i));
    const folds = Math.exp(-((t-0.88)**2) / 0.06) * Math.cos(t*32 + 1.4*Math.sin(phi)) * 0.024;
    points.setX(i, points.getX(i) * (0.96 + folds));
    points.setZ(i, points.getZ(i) * (1.06 + folds));
  }
  geometry.computeVertexNormals();
  addMesh(parent, geometry, material);
  if (joint) addMesh(parent, new THREE.SphereGeometry(top, 18, 12), material, { scale: [0.96, 0.89, 1.04] });
  if (joint) addMesh(parent, new THREE.SphereGeometry(bottom, 18, 12), material, { position: [0, -length, 0], scale: [0.97, 0.78, 1.05] });
}

function seededRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A cap of hair hugging the skull, tilted back so the hairline sits high at
// the front and low at the nape.
// Hair grown from the skull's own profile, so it always hugs the head. The
// hairline sits at `front` on the forehead, `side` above the ears, and
// `back` at the nape; vertices below it slide up onto the hairline.
function hairCap(head, material, { grow = 1.07, front = 0.078, side = 0.018, back = -0.07 } = {}) {
  const geo = sculptedGeometry({ from: Math.min(front, side, back) - 0.012, grow });
  const position = geo.attributes.position;

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    const facing = (1 + Math.cos(Math.atan2(x, z))) / 2;
    const cut = facing >= 0.5 ? side + (front - side) * (facing - 0.5) * 2 : back + (side - back) * facing * 2;

    if (y < cut) {
      const radius = headRadiusAt(cut) * grow;
      const length = Math.hypot(x, z) || 1;
      position.setXYZ(index, (x / length) * radius, cut, (z / length) * radius);
    }
  }

  position.needsUpdate = true;
  geo.computeVertexNormals();
  return addMesh(head, geo, material, { scale: [HEAD_WIDTH, 1, HEAD_DEPTH] });
}

function curlCluster(head, material, { shell = 1.16, count = 52, minRadius = 0.03, maxRadius = 0.042, cover = 1.75, tilt = 0.5, seed = 4 }) {
  const random = seededRandom(seed);
  const parts = [];
  const axis = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt));
  const golden = Math.PI * (3 - Math.sqrt(5));

  for (let index = 0; index < count * 3 && parts.length < count; index += 1) {
    const y = 1 - (index / (count * 3 - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const theta = golden * index;
    const direction = new THREE.Vector3(Math.cos(theta) * ring, y, Math.sin(theta) * ring);

    if (direction.angleTo(axis) > cover) {
      continue;
    }

    const radius = minRadius + random() * (maxRadius - minRadius);
    const sphere = new THREE.SphereGeometry(radius, 14, 10);
    sphere.translate(
      direction.x * HEAD_R * shell * HEAD_SCALE[0],
      direction.y * HEAD_R * shell * HEAD_SCALE[1] + 0.006,
      direction.z * HEAD_R * shell * HEAD_SCALE[2] - 0.008,
    );
    parts.push(sphere);
  }

  return addMesh(head, mergeGeometries(parts), material);
}

function buildHair(head, look, material) {
  switch (look.hairStyle) {
    case "bald":
      // A close-cropped band around the back and sides; bare crown.
      addMesh(head, sculptedGeometry({ from: -0.055, to: 0.045, grow: 1.022, phiStart: Math.PI / 2 - 0.55, phiLength: Math.PI + 1.1 }), material, {
        scale: [HEAD_WIDTH, 1, HEAD_DEPTH],
      });
      break;
    case "shaved":
      hairCap(head, material, { grow: 1.012, front: 0.09, side: 0.03, back: -0.05 });
      break;
    case "feathered": {
      // Short, full, layered: lots of crown volume with flicked-out sides.
      hairCap(head, material, { grow: 1.13, front: 0.07, side: -0.01, back: -0.07 });
      addMesh(head, new THREE.SphereGeometry(0.1, 28, 20), material, { position: [0, 0.1, -0.012], scale: [1.12, 0.62, 1.1] });

      for (const side of [1, -1]) {
        addMesh(head, new THREE.SphereGeometry(0.05, 20, 14), material, {
          position: [side * 0.098, -0.03, -0.01],
          rotation: [0, 0, side * -0.5],
          scale: [0.7, 1.15, 1.25],
        });
      }

      addMesh(head, new THREE.SphereGeometry(0.07, 24, 16), material, {
        position: [0.03, 0.09, 0.07],
        rotation: [0.6, 0, -0.42],
        scale: [1.4, 0.42, 0.85],
      });
      break;
    }
    case "sidepart":
      hairCap(head, material, { grow: 1.08, front: 0.08, side: 0.016, back: -0.07 });
      addMesh(head, new THREE.SphereGeometry(0.072, 24, 16), material, {
        position: [0.03, 0.098, 0.03],
        rotation: [0.2, 0, -0.32],
        scale: [1.15, 0.5, 1.05],
      });
      break;
    case "buzz":
      hairCap(head, material, { grow: 1.03, front: 0.088, side: 0.022, back: -0.06 });
      break;
    case "slick":
      hairCap(head, material, { grow: 1.07, front: 0.092, side: 0.02, back: -0.07 });
      addMesh(head, new THREE.SphereGeometry(0.08, 24, 16), material, {
        position: [0, 0.092, -0.01],
        scale: [1, 0.55, 1.25],
      });
      break;
    case "bun":
      hairCap(head, material, { grow: 1.06, front: 0.09, side: 0.022, back: -0.06 });
      addMesh(head, new THREE.SphereGeometry(0.064, 24, 18), material, { position: [0, 0.1, -0.105] });
      break;
    case "bob": {
      hairCap(head, material, { grow: 1.09, front: 0.076, side: -0.02, back: -0.09 });
      const shell = new THREE.SphereGeometry(HEAD_R * 1.22, 48, 28, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0.32, 1.52);
      addMesh(head, shell, material, { position: [0, -0.005, -0.006], scale: HEAD_SCALE });
      addMesh(head, new THREE.SphereGeometry(0.07, 24, 16), material, {
        position: [-0.02, 0.088, 0.074],
        rotation: [0.62, 0, 0.3],
        scale: [1.45, 0.4, 0.8],
      });
      break;
    }
    case "long-wavy":
    case "long-straight": {
      const wavy = look.hairStyle === "long-wavy";
      hairCap(head, material, { grow: 1.09, front: 0.084, side: 0.0, back: -0.1 });
      addMesh(head, new THREE.CapsuleGeometry(0.115, wavy ? 0.26 : 0.3, 8, 20), material, {
        position: [0, -0.13, -0.07],
        scale: [1.18, 1, 0.58],
      });

      for (const side of [1, -1]) {
        addMesh(head, new THREE.CapsuleGeometry(0.04, 0.22, 6, 14), material, {
          position: [side * 0.106, -0.085, 0.03],
          rotation: [0.12, 0, side * (wavy ? 0.12 : 0.05)],
        });

        if (wavy) {
          addMesh(head, new THREE.SphereGeometry(0.046, 16, 12), material, { position: [side * 0.115, -0.2, 0.01] });
        }
      }

      addMesh(head, new THREE.SphereGeometry(0.068, 24, 16), material, {
        position: [0.03, 0.082, 0.07],
        rotation: [0.4, 0, -0.35],
        scale: [1.3, 0.42, 0.8],
      });
      break;
    }
    case "curly":
      hairCap(head, material, { grow: 1.08, front: 0.074, side: 0.004, back: -0.06 });
      curlCluster(head, material, { shell: 1.1, count: 60, minRadius: 0.026, maxRadius: 0.036, cover: 1.68, tilt: 0.5, seed: 4 });
      break;
    case "curly-short":
      hairCap(head, material, { grow: 1.05, front: 0.08, side: 0.014, back: -0.06 });
      curlCluster(head, material, { shell: 1.07, count: 70, minRadius: 0.019, maxRadius: 0.026, cover: 1.62, tilt: 0.52, seed: 8 });
      break;
    case "short":
    default:
      hairCap(head, material, { grow: 1.075, front: 0.08, side: 0.016, back: -0.07 });
      addMesh(head, new THREE.SphereGeometry(0.075, 28, 18), material, {
        position: [0.012, 0.088, 0.058],
        rotation: [0.55, 0, -0.18],
        scale: [1.25, 0.46, 0.95],
      });
      break;
  }
}

function buildFace(head, look, materials) {
  const { skin } = materials;

  addMesh(head, sculptedGeometry(), skin, { scale: [HEAD_WIDTH, 1, HEAD_DEPTH] });

  for (const side of [1, -1]) {
    const ear = group(head, [side * 0.093, -0.004, -0.004]);
    addMesh(ear, new THREE.SphereGeometry(0.028, 18, 14), materials.skinShade, { scale: [0.42, 1, 0.72] });
    addMesh(ear, new THREE.TorusGeometry(0.014, 0.0045, 6, 16), materials.skinShade, {
      position: [side * 0.006, 0.002, 0.004],
      rotation: [0, Math.PI / 2, 0],
      scale: [1, 1.4, 1],
    });
    addMesh(head, new THREE.SphereGeometry(0.019, 16, 12), materials.blush, {
      position: [side * 0.056, -0.032, faceZ(-0.032, side * 0.056) - 0.003],
      scale: [1.4, 0.8, 0.35],
      shadow: false,
    });
  }

  // Nose: bridge, tip, and nostril wings.
  addMesh(head, new THREE.CapsuleGeometry(0.0075, 0.03, 6, 12), materials.nose, {
    position: [0, -0.006, faceZ(-0.006) + 0.002],
    rotation: [0.28, 0, 0],
  });
  addMesh(head, new THREE.SphereGeometry(0.0125, 18, 14), materials.nose, {
    position: [0, -0.03, faceZ(-0.03) + 0.008],
    scale: [1.05, 0.9, 0.95],
  });

  for (const side of [1, -1]) {
    addMesh(head, new THREE.SphereGeometry(0.0078, 12, 10), materials.nose, {
      position: [side * 0.0118, -0.034, faceZ(-0.034, side * 0.0118) + 0.003],
      scale: [1, 0.8, 0.9],
    });
  }

  if (look.beard) {
    const beardMaterial = look.beard === "stubble" ? materials.stubble : materials.hair;
    addMesh(head, sculptedGeometry({ from: -0.13, to: -0.03, grow: 1.05, phiStart: -1.8, phiLength: 3.6 }), beardMaterial, {
      scale: [HEAD_WIDTH, 1, HEAD_DEPTH],
      shadow: false,
    });
    addMesh(head, new THREE.CapsuleGeometry(0.0082, 0.034, 6, 12), beardMaterial, {
      position: [0, -0.05, faceZ(-0.05) + 0.004],
      rotation: [0, 0, Math.PI / 2],
      shadow: false,
    });
  }

  const eyes = [];
  const lids = [];

  for (const side of [1, -1]) {
    const eye = group(head, [side * 0.039, 0.014, faceZ(0.014, side * 0.039) - 0.0165]);
    addMesh(eye, new THREE.SphereGeometry(0.0205, 24, 18), materials.eyeWhite, { shadow: false });
    const iris = group(eye);
    addMesh(iris, new THREE.SphereGeometry(0.0112, 20, 14), materials.iris, {
      position: [0, 0, 0.0168],
      scale: [1, 1, 0.42],
      shadow: false,
    });
    addMesh(iris, new THREE.SphereGeometry(0.0058, 16, 10), materials.pupil, {
      position: [0, 0, 0.0198],
      scale: [1, 1, 0.4],
      shadow: false,
    });
    addMesh(iris, new THREE.SphereGeometry(0.0024, 10, 8), materials.catchlight, {
      position: [0.0035, 0.0042, 0.0212],
      shadow: false,
    });
    const lid = addMesh(eye, new THREE.SphereGeometry(0.0216, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), materials.lid, {
      rotation: [-0.62, 0, 0],
      shadow: false,
    });
    eye.scale.set(0.88, 0.7, 1);
    eyes.push(iris);
    lids.push(lid);
  }

  const brows = [];
  const browShapes = {
    stern: [0.34, -0.005],
    soft: [-0.08, 0.004],
    flat: [0, 0],
    arched: [-0.24, 0.008],
    raised: [-0.16, 0.012],
  };
  const [tilt, lift] = browShapes[look.brows] || browShapes.soft;

  for (const side of [1, -1]) {
    const browY = 0.054 + lift * (side === 1 || look.brows !== "raised" ? 1 : -0.6);
    const brow = addMesh(head, new THREE.CapsuleGeometry(0.0034, 0.032, 6, 12), materials.brow, {
      position: [side * 0.04, browY, faceZ(browY, side * 0.04) + 0.003],
      rotation: [0, side * 0.42, Math.PI / 2 + side * tilt],
      shadow: false,
    });
    brow.userData.baseY = brow.position.y;
    brows.push(brow);
  }

  const mouth = group(head, [0, -0.07, faceZ(-0.07) + (look.beard ? 0.009 : 0.004)]);
  const idle = group(mouth);
  const mouthMaterial = materials.mouth;

  switch (look.mouth) {
    case "frown":
      addMesh(idle, new THREE.TorusGeometry(0.02, 0.0042, 8, 24, Math.PI), mouthMaterial, { position: [0, -0.012, 0], shadow: false });
      break;
    case "neutral":
      addMesh(idle, new THREE.CapsuleGeometry(0.0045, 0.03, 6, 12), look.beard ? materials.lips : mouthMaterial, {
        rotation: [0, 0, Math.PI / 2],
        shadow: false,
      });
      break;
    case "grin":
      addMesh(idle, new THREE.CircleGeometry(0.027, 28, Math.PI, Math.PI), mouthMaterial, { position: [0, 0.008, 0.002], shadow: false });
      addMesh(idle, new THREE.CircleGeometry(0.024, 28, Math.PI, Math.PI), materials.teeth, {
        position: [0, 0.008, 0.0035],
        scale: [1, 0.38, 1],
        shadow: false,
      });
      break;
    case "lipstick":
      addMesh(idle, new THREE.CapsuleGeometry(0.0068, 0.024, 6, 12), materials.lips, {
        position: [0, 0.004, 0],
        rotation: [0, 0, Math.PI / 2],
        shadow: false,
      });
      addMesh(idle, new THREE.CapsuleGeometry(0.0078, 0.02, 6, 12), materials.lips, {
        position: [0, -0.007, 0],
        rotation: [0, 0, Math.PI / 2],
        shadow: false,
      });
      break;
    case "smile":
    default:
      addMesh(idle, new THREE.TorusGeometry(0.021, 0.0042, 8, 24, Math.PI), mouthMaterial, {
        position: [0, 0.012, 0],
        rotation: [0, 0, Math.PI],
        shadow: false,
      });
      break;
  }

  const talk = addMesh(mouth, new THREE.SphereGeometry(0.017, 20, 14), materials.mouthInside, {
    scale: [1.3, 0.6, 0.45],
    shadow: false,
  });
  talk.name = 'Fallback speaking mouth';
  talk.visible = false;

  if (look.glasses) {
    for (const side of [1, -1]) {
      const round = look.glasses === "round";
      addMesh(head, new THREE.TorusGeometry(round ? 0.025 : 0.026, round ? 0.0042 : 0.0034, 8, 32), materials.frame, {
        position: [side * 0.04, 0.013, faceZ(0.013, side * 0.04) + 0.012],
        scale: round ? [1.04, 0.98, 1] : [1.18, 0.86, 1],
        shadow: false,
      });
      addMesh(head, new THREE.BoxGeometry(0.004, 0.004, 0.1), materials.frame, {
        position: [side * 0.088, 0.016, 0.052],
        rotation: [0, side * 0.1, 0],
        shadow: false,
      });
    }

    addMesh(head, new THREE.CylinderGeometry(0.0026, 0.0026, 0.02, 8), materials.frame, {
      position: [0, 0.016, faceZ(0.016) + 0.012],
      rotation: [0, 0, Math.PI / 2],
      shadow: false,
    });
  }

  if (look.earrings === "hoop") {
    for (const side of [1, -1]) {
      addMesh(head, new THREE.TorusGeometry(0.015, 0.0024, 8, 24), materials.gold, {
        position: [side * 0.096, -0.04, 0.0],
        rotation: [0, Math.PI / 2, 0],
        shadow: false,
      });
    }
  } else if (look.earrings === "pearl") {
    for (const side of [1, -1]) {
      addMesh(head, new THREE.SphereGeometry(0.008, 12, 10), materials.pearl, {
        position: [side * 0.096, -0.03, 0.004],
        shadow: false,
      });
    }
  }

  if (look.shades) {
    for (const side of [1, -1]) {
      addMesh(head, new THREE.SphereGeometry(0.028, 20, 14), materials.shades, {
        position: [side * 0.036, 0.13, 0.048],
        rotation: [-0.95, 0, 0],
        scale: [1.25, 0.75, 0.32],
        shadow: false,
      });
    }

    addMesh(head, new THREE.BoxGeometry(0.028, 0.004, 0.006), materials.frame, { position: [0, 0.134, 0.058], rotation: [-0.95, 0, 0] });
  }

  return { eyes, lids, brows, idleMouth: idle, talkMouth: talk };
}

function buildHand(hand, skin, side) {
  const proxyHand = group(hand);
  addMesh(proxyHand, new THREE.SphereGeometry(1, 18, 14), skin, { position: [0, -0.042, 0.002], scale: [0.037, 0.046, 0.021] });
  const fingers = [];
  const lengths = [0.044, 0.055, 0.06, 0.054];
  for (let i = 0; i < 4; i++) {
    const length = lengths[i];
    const base = group(proxyHand, [side * (i - 1.5) * 0.015, -0.069, 0.006]);
    base.rotation.z = side * (i-1.5) * 0.035;
    addMesh(base, new THREE.CapsuleGeometry(0.0078, length*0.46, 3, 9), skin,
      { position: [0, -length*0.27, 0] });
    const tip = group(base, [0, -length*0.55, 0]);
    addMesh(tip, new THREE.CapsuleGeometry(0.0066, length*0.34, 3, 9), skin,
      { position: [0, -length*0.22, 0] });
    fingers.push({ base, tip });
  }
  const thumb = addMesh(proxyHand, new THREE.CapsuleGeometry(0.0095, 0.038, 4, 10), skin, {
    position: [side * 0.032, -0.048, 0.016], rotation: [-0.36, 0, side * 0.50],
  });
  addMesh(proxyHand,new THREE.CylinderGeometry(.027,.023,.067,24),skin,{position:[0,.006,0]});
  return { fingers, thumb };
}

function fallbackSleeves(shoulder,elbow,materials,side,body) {
  const upperSleeve = group(shoulder);
  addMesh(upperSleeve, new THREE.SphereGeometry(0.06, 24, 18), materials.sleeve, { position: [side * 0.004, -0.004, 0], scale: [1, 0.85, 1] });
  taperedLimb(upperSleeve, materials.sleeve, { top: 0.058, bottom: 0.05, length: body.arm });
  const lowerSleeve = group(elbow);
  lowerSleeve.scale.y = body.forearm/.25;
  taperedLimb(lowerSleeve, materials.sleeve, { top: 0.05, bottom: 0.039, length: 0.235, joint: false });
  addMesh(lowerSleeve, new THREE.CylinderGeometry(0.039, 0.036, 0.014, 20, 1, true), materials.cuff,
    { position: [0, -0.240, 0], scale: [0.98, 1, 1.06] });
}

function fallbackCoat(spine,look,materials,color) {
  const previewCoat = group(spine);
  if (look.top === "dress") dressBodice(previewCoat, materials.sleeve);
  else {
    addMesh(previewCoat, torsoGeometry(), materials.jacket, { scale: [1.14, 1, 0.72] });
    tailorJacket(previewCoat, look, color);
  }

  if (look.top === "turtleneck") {
    addMesh(previewCoat, new THREE.TorusGeometry(0.056, 0.03, 12, 28), materials.collar, {
      position: [0, 0.49, 0],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.1, 1, 1.5],
    });
  } else if (look.top !== "open-collar" && look.top !== "dress") {
    addMesh(previewCoat, new THREE.CylinderGeometry(0.052, 0.067, 0.034, 32, 1, true), materials.collar, { position: [0, 0.495, 0.004] });
  }
}

// The garment and hand meshes are fitted once their local pattern arrives.
// Only build the old separate pieces if an asset actually fails to load.
function buildArm(shoulder, body) {
  const elbow = group(shoulder, [0, -body.arm, 0]);
  elbow.rotation.order = "YXZ";
  const hand = group(elbow, [0, -body.forearm, 0]);
  const radius = group(elbow, [0, -body.forearm, 0]);
  return { elbow, hand, radius };
}

let clothGrain;

export function createCharacter({ look: rawLook, color = "#39e0c8", seed = 1, pose = "stand" }) {
  const look = {
    top: "suit",
    suit: "#24324f",
    skin: "#e3aa83",
    hair: "#2a1e18",
    hairStyle: "short",
    brows: "soft",
    mouth: "smile",
    ...rawLook,
  };
  const random = seededRandom(seed * 977 + 13);
  const delivery = phrasing(seed);
  const person = look.model || look.portrait || look.faceShape;
  const lead = leadingSide(person);
  const dress = look.top === "blazer" || look.top === "dress";
  const body = buildFor(look,seed);
  const materials = {
    skin: standard(look.skin, 0.6, { emissive: shadeHex(look.skin, -0.55), emissiveIntensity: 0.06 }),
    skinShade: standard(shadeHex(look.skin, -0.08), 0.6),
    lid: look.lashes ? standard("#22161a", 0.5) : standard(shadeHex(look.skin, -0.06), 0.6),
    blush: standard("#ff7f7a", 0.9, { transparent: true, opacity: 0.08, depthWrite: false }),
    nose: standard(shadeHex(look.skin, -0.04), 0.6, { emissive: shadeHex(look.skin, -0.55), emissiveIntensity: 0.1 }),
    hair: standard(look.hair, look.hairStyle === "slick" ? 0.32 : 0.62),
    stubble: standard(shadeHex(look.hair, -0.45), 0.95, { transparent: true, opacity: 0.2, depthWrite: false }),
    brow: standard(shadeHex(look.hair, new THREE.Color(look.hair).getHSL({}).l > 0.5 ? -0.55 : -0.15), 0.8),
    eyeWhite: standard("#f6f3ee", 0.22),
    iris: standard("#3d2616", 0.3),
    pupil: standard("#080506", 0.18),
    catchlight: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    mouth: standard("#6b2229", 0.55),
    mouthInside: standard("#3a1015", 0.6),
    teeth: standard("#fbf8f2", 0.3),
    lips: standard(look.lipstick || shadeHex(look.skin, -0.25), 0.4),
    frame: standard("#121317", 0.3),
    gold: new THREE.MeshStandardMaterial({ color: "#e2b54b", metalness: 1, roughness: 0.28 }),
    pearl: standard("#fbf6ee", 0.2),
    shades: new THREE.MeshStandardMaterial({ color: "#14254d", metalness: 0.4, roughness: 0.12 }),
    jacket: ["open-collar", "suit", "blazer"].includes(look.top) ? suiting(look.suit,look.portrait === 'daymond' ? 'stripe' : 'herringbone') : new THREE.MeshStandardMaterial({ map: outfitTexture(look, color), roughness: 0.78 }),
    sleeve: ["dress","turtleneck"].includes(look.top) ? suiting(look.suit,"knit") : standard(look.suit, 0.8),
    cuff: standard(look.top === "turtleneck" || look.top === "dress" ? look.suit : "#e9ecf0", 0.7),
    collar: standard(look.top === "turtleneck" ? shadeHex(look.suit, 0.12) : "#f1f3f6", 0.65),
    trousers: suiting(dress ? look.suit : look.trousers || shadeHex(look.suit, -.108)),
    shin: look.top === "dress" ? standard(look.skin, .58)
      : standard(look.top === "blazer" ? look.suit : shadeHex(look.trousers || look.suit, -.18), .82),
    skirt: look.top === "dress",
    shoe: standard(dress ? "#19141a" : look.model === "mark" ? "#382119" : "#211b1b", .32),
    sole: standard("#0c0908", 0.6),
    heel: body.heel,
  };

  const root = new THREE.Group();
  const fabric = clothGrain ??= surfaceTexture("fabric");
  fabric.userData.sharedPattern = true;
  for (const name of ["jacket", "sleeve", "trousers"]) {
    materials[name].bumpMap = fabric;
    materials[name].bumpScale = 0.0009;
  }
  const pelvis = group(root, [0, POSES[pose].pelvisY, 0]);

  const spine = group(pelvis, [0, 0.03, 0]);
  // Fit the whole shoulder girdle, including the sleeve skeleton. Compensate
  // at the skull so tailoring never squeezes a face or its expression shapes.
  spine.scale.set(body.width, body.height, body.depth);

  // Lavalier head, metal clip and a short loop of cable lie on the lapel.
  const mic = group(spine, [0.084, 0.351, 0.136]);
  mic.rotation.set(0.06, 0.24, -0.26);
  addMesh(mic, new RoundedBoxGeometry(0.008, 0.022, 0.005, 2, 0.002), materials.frame);
  addMesh(mic, new THREE.CapsuleGeometry(0.005, 0.006, 4, 10), materials.sole, { position: [0.006, 0.009, 0.003] });
  addMesh(mic, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.005, 0, 0), new THREE.Vector3(0.012, -0.03, 0.006),
    new THREE.Vector3(-0.002, -0.036, 0)), 12, 0.001, 5, false), materials.frame);

  // Remove the jacket's nonuniform scale before rotating the neck. Otherwise
  // a head turn alters the distance from the skull to the collar.
  const socket = group(spine, [0, .47, .005]);
  socket.scale.set(1, 1, 1).divide(spine.scale);
  const neck = group(socket);
  // Set the atlas joint ahead of the collar. Preserve the cervical
  // length and overall stature when varying the slope of the nape.
  const projection = person ? body.projection : 0;
  const height = Math.sqrt(.105**2 - projection**2);
  const headPivot = group(neck, [0, height, projection]);
  const head = group(headPivot, [0, .16 + body.rise - height, -.009]);
  head.scale.set(...body.skull);
  let face;
  const limbs = {};
  const palms = [];
  const legs = [];
  // The torso scales non-uniformly with the wearer's measurements.
  // Cancel this before rotating the humerus. Otherwise the forearm grows
  // as it turns towards the camera and even a watch changes shape.
  const girdle = group(spine);
  girdle.scale.set(1,1,1).divide(spine.scale);

  for (const [name, side] of [["L", 1], ["R", -1]]) {
    const shoulder = group(girdle, [side*.20*body.width, .42*body.height, -.006*body.depth]);
    const arm = buildArm(shoulder,body);
    limbs[`shoulder${name}`] = shoulder;
    limbs[`elbow${name}`] = arm.elbow;

    arm.hand.scale.set(...body.hand);
    // Keep the cuff and watch fitted to the forearm, not the hand's bend.
    arm.radius.scale.set(Math.sqrt(body.hand[0]),1,Math.sqrt(body.hand[2]));
    if (side === 1) wristWear(arm.radius,look);
    const hip = group(pelvis, [side * body.hip, -0.04, 0]);
    hip.rotation.order = "YXZ";
    const leg = fitLeg(hip, materials, side, body);
    legs.push(leg);
    limbs[`hip${name}`] = hip;
    limbs[`knee${name}`] = leg.knee;
    limbs[`foot${name}`] = leg.foot;
    limbs[`hand${name}`] = arm.hand;
    const poseHand = gestureRig(person,spine,shoulder,arm.elbow,arm.hand,side,head);
    palms.push({ ...arm, side, poseHand });
  }

  const drape = materials.skirt ? fitSkirt(pelvis,limbs,materials,body) : null;
  const joints = { pelvis, spine, neck, head: headPivot, ...limbs };
  for (const [name, node] of Object.entries({ ...joints, skull: head })) node.name = `actor-${name}`;
  // Store the actual articulated orientation, not Euler angles. Those can wrap
  // by a full turn during pronation. Bound fast changes when a performer
  // releases a pose, including the near-straight singularity of an IK elbow.
  const actuators = [];
  for (const side of ["L","R"]) {
    for (const [part, rate] of [["shoulder",7.2],["elbow",9.4],["hand",11.6]]) {
      actuators.push({joint:limbs[part+side],rate,previous:new THREE.Quaternion()});
    }
  }
  let posed = false;
  const greeting = greetingFor(body,person);
  const investor = Boolean(look.model || look.portrait);
  const weightShift = new THREE.Vector3();
  const handshakeSolve = createHandshakeSolver(root, limbs.shoulderR, limbs.elbowR, limbs.handR);
  let skin = null;
  let upperBody = null;
  const handsReady = fitHands(palms, materials.skin, look, () => !skin && root.parent);
  let coatReady;
  if (["suit", "blazer", "open-collar", "dress", "turtleneck"].includes(look.top)) {
    coatReady = fitUpperBody({ spine, limbs, materials, look, body, mic, accent: color, stillNeeded: () => !skin && root.parent }).then((garment) => {
      upperBody = garment;
    });
  }
  let portrait = null;
  function proceduralHead() {
    const neckProfile = [[0.064, -0.018], [0.056, 0.012], [0.047, 0.045], [0.045, 0.08], [0.05, 0.113]];
    addMesh(neck, new THREE.LatheGeometry(neckProfile.map(([r, y]) => new THREE.Vector2(r, y)), 32), materials.skin, { scale: [1, 1, 0.88] });
    const proxyHead = group(head);
    face = buildFace(proxyHead, look, materials);
    buildHair(proxyHead, look, look.hairStyle === "shaved" ? materials.stubble : materials.hair);
  }
  // An anonymous rig can be posed before it joins a scene. Only cast
  // members with an assigned portrait need the asynchronous head build.
  const headReady = person
    ? installPortrait({head,look,materials,seed,stillNeeded: () => !skin && root.parent})
        .then(model => { portrait = model; })
    : proceduralHead();
  function fallback() {
    if (!upperBody) fallbackCoat(spine,look,materials,color);
    for (const palm of palms) {
      if (!upperBody) fallbackSleeves(palm.elbow.parent,palm.elbow,materials,palm.side,body);
      if (!palm.anatomical) Object.assign(palm,buildHand(palm.hand,materials.skin,palm.side));
    }
    if (!portrait && !face) proceduralHead();
  }
  const current = {};
  let target = POSES[pose];
  const motions = new Map(Object.values(POSES).map(source => {
    const motions = { ...source };
    const seat = Number(source !== POSES.stand);
    // A change of attention can tip the trunk forward. Leave a seated
    // actor's weight, planted feet and resting hands on the same supports.
    const legs=(seat && POSES[restingPose[person]]) || source;
    motions.pelvisY=legs.pelvisY;
    for (const [side, sign] of [["L",1], ["R",-1]]) {
      const leg = seat ? seatedLegs(body,sign,legs["hip"+side],legs.pelvisY) : standingLegs(body,sign);
      motions["hip"+side] = leg.hip;
      motions["knee"+side] = leg.knee;
      motions["foot"+side] = leg.ankle;
    }
    return [source,motions];
  }));

  function usePose() {
    for (const [name, value] of Object.entries(motions.get(target))) {
      current[name] = Array.isArray(value) ? [...value] : value;
    }
  }
  usePose();

  const state = {
    transfer: null,
    cue:null, desk:null, energy:1, speechPhase:null,
    speaking: false,
    wordAt: -Infinity,
    wordDuration: 0.25,
    sounds: [],
    thinking: false,
    walking: false,
    path: null,
    walkSpeed: 0,
    distance: 0,
    lastStep: new THREE.Vector3(),
    strideStrength: 0,
    entrance: { progress: 0, style: "stride" },
    expression: null,
    smile: 0,
    frown: 0,
    emphasis: 0,
    stroke: 0,
    follow: 0,
    precise: 0,
    question: 0,
    thought: 0,
    gesture: 0.7 + random() * 0.4,
    phase: random() * Math.PI * 2,
    nextBlink: 1 + random() * 3,
    listeningAt: -Infinity,
    blinkUntil: 0,
    lookTarget: null,
    headYaw: 0,
    headPitch: 0,
    chestYaw: 0,
    handshake: 0,
    gripTilt: 0,
    greetingStart: 0,
    preparation: 0,
    paired: false,
    releaseStart: 0,
    contact: null,
    reach: 0,
  };
  const scratch = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const heel = new THREE.Vector3(), ball = new THREE.Vector3();
  const lidOpen = look.brows === "stern" ? -0.34 : -0.62;
  let selectDetail;

  function apply(name, values, extra = [0, 0, 0]) {
    joints[name].rotation.set(values[0] + extra[0], values[1] + extra[1], values[2] + extra[2]);
  }

  return {
    root,
    head,
    look,
    greeting,
    footContacts(add) {
      for (const side of [-1, 1]) {
        const foot = side < 0 ? limbs.footL : limbs.footR;
        foot.updateWorldMatrix(true, false);
        heel.set(0, -body.ankle, -.022*body.shoe).applyMatrix4(foot.matrixWorld);
        ball.set(-side*.005, -body.ankle, .115*body.shoe).applyMatrix4(foot.matrixWorld);
        add(heel, ball, body.shoe, body.heel);
      }
    },
    // Landmarks in world space let the upholstery pick up the moving
    // shadows of the sleeves and thighs, including when the actor stands.
    seatContacts(points) {
      for (let i = 0; i < palms.length; i++) {
        const { hand, elbow } = palms[i];
        hand.updateWorldMatrix(true, false);
        points[5*i].setFromMatrixPosition(elbow.parent.matrixWorld);
        points[5*i+1].setFromMatrixPosition(elbow.matrixWorld);
        points[5*i+2].setFromMatrixPosition(hand.matrixWorld);
        const knee = i === 0 ? limbs.kneeL : limbs.kneeR;
        knee.updateWorldMatrix(true, false);
        points[5*i+3].setFromMatrixPosition(knee.parent.matrixWorld);
        points[5*i+4].setFromMatrixPosition(knee.matrixWorld);
      }
      points[10].set(0, .037, -.047).applyMatrix4(spine.matrixWorld);
      points[11].set(0, .345, -.046).applyMatrix4(spine.matrixWorld);
    },
    // If a local asset fails, its procedural stand-in remains visible.
    ready: Promise.allSettled([handsReady, coatReady, headReady]).then(results => {
      if (!skin && root.parent) fallback();
      selectDetail = detailControl(root);
      return results;
    }),
    setWide(wide) { selectDetail?.(wide); },
    get pose() {
      return target;
    },
    setPose(name, immediate = false) {
      state.transfer = null;
      target = POSES[name] || POSES.stand;
      if (immediate) usePose();
    },
    setRise(transfer) {
      state.transfer = transfer;
    },
    setSpeaking(on) {
      if (on!==state.speaking) {
        state.wordAt=-Infinity;
        delivery.reset();
        state.energy=1;
        state.speechPhase=null;
      }
      state.speaking = on;
    },
    direct(cue,desk=null) {
      state.cue=cue;
      state.desk=desk;
    },
    sayWord(word, time, span) {
      const {duration,shapes}=mouthCues(word);
      state.wordAt = time;
      state.wordDuration = span ? Math.min(1.46,Math.max(.074,span)) : duration;
      state.sounds = shapes;
      delivery.cue(word,time);
    },
    voiceLevel({energy,phase}) {
      state.energy=energy;
      state.speechPhase=phase;
    },
    setThinking(on) {
      state.thinking = on;
    },
    listen(time) {
      state.listeningAt = time;
    },
    setWalking(on, snap = false) {
      if (state.path) {
        state.strideStrength = 0;
        state.path = null;
      }
      if (on && !state.walking) {
        state.lastStep.copy(root.position);
        state.distance = 0;
      }
      state.walking = on;
      if (!on) {
        state.entrance.progress = 0;
        if (snap) state.strideStrength = 0;
      }
    },
    walkBetween(from,to) {
      const heading = Math.atan2(to.x-from.x,to.z-from.z);
      const angle=heading-root.rotation.y;
      const travel=planWalk(body,from.distanceTo(to),Math.atan2(Math.sin(angle),Math.cos(angle)));
      this.setWalking(true);
      return progress=>{
        const path=travel(progress);
        root.position.lerpVectors(from,to,path.fraction);
        root.rotation.y=heading+path.yaw;
        state.path=path;
        return path.step;
      };
    },
    setWalkSpeed(speed) {
      state.walkSpeed = THREE.MathUtils.clamp(speed, 0, 3);
    },
    setEntrance(progress, style = "stride") {
      state.entrance.progress = progress;
      state.entrance.style = style;
    },
    prepareGreeting(progress) {
      // Release a speaking gesture before the last step. When the investor
      // rises, leave enough time for a supporting hand to clear the chair.
      state.preparation = THREE.MathUtils.smoothstep(progress,.612,.96);
    },
    setHandshake(on, contact = null, partner = null, tilt = 0, startTime = 0) {
      state.handshake = on ? 1 : 0;
      state.paired = on && Boolean(partner?.greeting);
      state.preparation = state.paired ? 1 : 0;
      if (on) {
        palms.find(p=>p.side<0).partner=partner?.root.getObjectByName('actor-handR');
        state.contact=contact?.clone() || null;
        state.gripTilt=tilt;
        state.greetingStart=startTime;
      }
    },
    finishGreeting(time = state.greetingStart + GREETING.release) {
      // Keep the free arm by the hip through the reaction shot. Reverting
      // to the pitch stance here lifts it as the other hand is letting go.
      state.handshake = 0;
      state.releaseStart = time;
    },
    setLookTarget(vector) {
      if (!vector) {
        state.lookTarget = null;
      } else if (state.lookTarget) {
        state.lookTarget.copy(vector);
      } else {
        state.lookTarget = vector.clone();
      }
    },
    setExpression(name) {
      state.expression = name;
      skin?.setExpression(name);
    },
    // Swap the procedural body for a rigged model driven by the same joints.
    attachSkin(model) {
      root.updateMatrixWorld(true);
      const procedural = [];
      root.traverse((node) => node.isMesh && procedural.push(node));
      // Bind with the joints at rest so the model's rest pose lines up.
      const saved = Object.values(joints).map((node) => [node, node.rotation.clone()]);
      saved.forEach(([node]) => node.rotation.set(0, 0, 0));
      root.add(model);
      skin = createRetarget(model, { root, joints, skinTone: look.skin });
      skin.setExpression(state.expression);
      saved.forEach(([node, rotation]) => node.rotation.copy(rotation));
      procedural.forEach((mesh) => {
        mesh.visible = false;
      });
    },
    headPosition(out = new THREE.Vector3()) {
      return head.getWorldPosition(out);
    },
    update(dt, time, snap = false) {
      dt = Math.max(0, Math.min(dt, 0.1));
      const blend = snap ? 1 : 1 - Math.exp(-dt * 6);
      if (snap) {
        // A camera cut can reveal an actor halfway through a word or
        // reaction. Only a deliberate timeline jump discards those cues.
        if (snap !== "cut") {
          state.wordAt = -Infinity;
          state.listeningAt = -Infinity;
          delivery.reset();
        }
        state.blinkUntil = 0;
        if (state.nextBlink <= time) state.nextBlink = time + 1 + random() * 3;
      }

      const transfer=state.transfer;
      const source=motions.get(target);
      const destination=motions.get(POSES.stand);
      for (const [name, value] of Object.entries(source)) {
        if (Array.isArray(value)) {
          for (let axis = 0; axis < 3; axis += 1) {
            current[name][axis] = transfer
              ? THREE.MathUtils.lerp(value[axis],destination[name][axis],transfer.lift)
              : THREE.MathUtils.lerp(current[name][axis],value[axis],blend);
          }
        } else {
          current[name] = transfer ? THREE.MathUtils.lerp(value,destination[name],transfer.lift)
            : THREE.MathUtils.lerp(current[name],value,blend);
        }
      }
      if (transfer) {
        for (const [side,sign] of [["L",1],["R",-1]]) {
          const leg=risingLegs(body,sign,source,transfer);
          current["hip"+side]=leg.hip;
          current["knee"+side]=leg.knee;
          current["foot"+side]=leg.ankle;
        }
      }

      const elapsed=time-state.greetingStart;
      if(state.paired) {
        // A jump straight to the result starts and ends the deal on
        // one frame. Do not replay the withdrawal on the next frame.
        const skipped=!state.handshake && state.releaseStart<=state.greetingStart;
        const seconds=state.handshake ? elapsed : time-state.releaseStart;
        state.reach=skipped ? 0 : greetingReach(seconds,investor,!state.handshake);
      } else {
        state.reach += (state.handshake - state.reach) * blend;
      }
      const t = time + state.phase;
      state.emphasis += ((state.speaking ? 1 : 0) - state.emphasis) * blend;
      state.thought += ((state.thinking ? 1 : 0) - state.thought) * blend;
      const talking = state.emphasis;
      const think = state.thought;
      const accent = delivery.sample(time);
      const stress = Number.isFinite(state.wordAt) ? accent.weight : .34*Math.max(0, Math.sin(t * 1.85 + Math.sin(t * .52)));
      const support = Number.isFinite(state.wordAt) ? accent.follow : .26*Math.max(0, Math.sin(t * 1.4 + 1.3));
      const armBlend=snap?1:1-Math.exp(-dt*10);
      state.stroke += (talking*state.gesture*stress-state.stroke)*armBlend;
      state.follow += (talking*state.gesture*support*.78-state.follow)*armBlend;
      state.precise += (Number(accent.precise)-state.precise)*armBlend;
      state.question += (Number(accent.question)-state.question)*armBlend;
      const gesture = state.stroke;
      const gestureL = state.follow;
      const breath = Math.sin(t * 1.6) * 0.012;
      const seated = target !== POSES.stand;
      // A listening reaction: tip toward the speaker and give a quiet double nod.
      const acting=performanceAt(!transfer && !state.walking && !state.handshake ? state.cue : null,time);
      if(acting.reach>0) {
        if(state.desk)acting.action=state.desk.action(root,acting);
        else if(acting.business==='tie') {
          // Straighten the knot, then run the thumb down the blade.
          const slide=THREE.MathUtils.smoothstep(acting.elapsed,2.54,3.31);
          acting.action={chest:true,position:[-.075,.321-.068*slide,.194],
            direction:[.69,.644,-.334],normal:[-.11,-.29,-.96],pinch:.77};
        }
      }
      const listening = seated ? (1 - talking) * (1 - think) : 0;
      const reactionPhase = (t*(.83+state.gesture*.23)+.52*Math.sin(.47*t))%(6.9+state.phase*.79);
      const nodBeat = (center, width) => Math.exp(-(((reactionPhase - center) / width) ** 2));
      const attention=time-state.listeningAt;
      const absorb=(center,width)=>Math.exp(-(((attention-center)/width)**2))*(1-talking);
      const liftBrow=absorb(.30,.29);
      const listenTilt=absorb(.84,.55);
      const listenNod = listening * ((.047+.019*Math.sin(t*.519))*nodBeat(1.05,.22)
        + (.017+.017*Math.cos(t*.443))*nodBeat(1.49,.18));
      // Stage travel drives foot placement. The speed control also lets an
      // actor rehearse in place when there is no translation.
      const moved = Math.hypot(root.position.x - state.lastStep.x, root.position.z - state.lastStep.z);
      const distance = state.walking ? moved || state.walkSpeed * dt : 0;
      state.distance += distance/body.leg;
      state.lastStep.copy(root.position);
      const travel = state.walking ? Math.min(1, distance / Math.max(dt * 0.54, 0.0001)) : 0;
      const path=state.path;
      state.strideStrength = path ? path.strength :
        THREE.MathUtils.lerp(state.strideStrength,travel,1-Math.exp(-dt*10));
      const action = state.walking ? entranceAction(state.entrance.progress, state.entrance.style) : STILL_ACTION;
      const gait = path || (state.walking || state.strideStrength > .001 ? stridePose(state.distance, state.strideStrength, action) : STILL_GAIT);
      const walkArm = gait.arm;
      const seatBlend = transfer ? 1-transfer.lift : THREE.MathUtils.smoothstep(POSES.stand.pelvisY - current.pelvisY, 0, 0.27);
      const planted = (1-seatBlend)*(1-state.strideStrength);
      const rise = THREE.MathUtils.lerp(standingHeight(body)-POSES.stand.pelvisY, .83*(body.leg-1)+body.ankle-.057, state.strideStrength);
      pelvis.position.y = path ? path.y : current.pelvisY + rise*(1-seatBlend) + (gait.y-POSES.stand.pelvisY)*body.leg;
      pelvis.position.x = path ? path.shift : .016*gait.sway + body.shift*planted;
      pelvis.position.z = -SEAT.inset*seatBlend;
      pelvis.rotation.z = path ? 0 : -0.022 * gait.sway;
      const greetingWeight=state.paired && !path ? planted*state.reach : 0;
      const stroke=greetingWeight ? greetingLift(elapsed) : 0;
      if(greetingWeight) {
        weightShift.copy(greeting.balance).multiplyScalar(greetingWeight);
        weightShift.y+=.12*stroke*greetingWeight;
        pelvis.position.add(weightShift);
      }
      // The eyes lead a turn and the shoulder girdle follows a moment later.
      // The resting wrists stay in chair space as the ribcage moves under them.
      const address = (1-state.reach)*(seatBlend+planted);
      const braced=(person==="barbara"||person==="mark") ? think : 0;
      // A look down the row recruits the upper back after the eyes have
      // turned. The hips and the hands stay anchored in the chair.
      const exchange = acting.glance*seatBlend*(1-think);
      const follow = state.lookTarget && !snap ?
        state.headYaw*(.23+.43*braced+.26*exchange)*address : 0;
      state.chestYaw += (follow-state.chestYaw)*(snap?1:1-Math.exp(-dt*2.9));
      const transferLean=transfer ? (.51-current.spine[0])*transfer.lean : 0;
      // Differentiate the weight over a crossed knee from a reclined pose.
      // Release that weight before reaching or standing.
      const settle=seatBlend*(1-acting.reach)*(1-think)*(1-state.reach)*(1-(transfer?.lean??0));
      const relaxed=person==='daymond'||person==='lori';
      const forward=person==='lori'?.031:person==='daymond'?-.041:0;
      const incline = settle*(forward+(relaxed?.026:.082)*exchange) + acting.slump*(seatBlend+planted*.36)+body.stoop*(planted+.58*seatBlend)+(greeting.lean-.37*stroke)*state.reach+transferLean;
      const emphasis = gesture*.055+think*.034;
      // Keep the supporting shoulder over the armrest through a turn.
      // Otherwise rolling both actors inward lifts the far elbow off its pad.
      const balance=person==='daymond' ? -.154*settle : (person==="lori"?.041:.148)*exchange;
      const counterweight = acting.shift*(seatBlend+.67*planted)-(.035+balance)*state.chestYaw
        + .012*seatBlend*Math.sin(t*.48+seed) - .026*(path?.sway ?? 0);
      // Shift the rib cage towards the loaded elbow before solving the
      // arms. A folded right forearm needs the opposite roll.
      const supportLean = person==="mark" ? .053*seatBlend*(1-.76*talking)*(1-think)*(1-state.reach)
        : person==="daymond" ? .074*settle*(1-.43*talking)
        : person==="lori" ? -.065*settle*(1-.67*talking) : 0;
      // Turn the right shoulder into the grip. Counter-rotate at the neck
      // to maintain eye contact while leaving the feet on their marks.
      // Even a sitter whose right shoulder rested behind the left
      // needs it in front at contact, especially at the lowest point.
      const present=body.turn*planted+greeting.turn*state.reach;
      apply("spine", current.spine, [incline + breath + state.strideStrength * .06 + listenNod * .6 + emphasis,
        acting.turn*seatBlend + state.chestYaw + walkArm * .14 + gesture * .048 + body.tilt*seatBlend + present,
        counterweight - supportLean + body.tilt*.68*seatBlend + Math.sin(t * .69) * .007 + gesture * .018 + body.shift*.86*planted]);
      const leanWithChest=.33*(incline-transferLean)+(person==="mark"?.048:0)*state.reach;
      apply("neck", current.neck,[leanWithChest-.8*incline-.5*emphasis,-present,-body.shift*.71*planted-.48*counterweight+.48*supportLean]);
      const legBlend = (1-seatBlend)*THREE.MathUtils.smoothstep(state.strideStrength+action.crouch,0,.88);
      for (const [side, step] of [["L", gait.left], ["R", gait.right]]) {
        if (path || greetingWeight) {
          const leg=path ? step : standingLegs(body,side==="L"?1:-1,weightShift);
          joints["hip"+side].rotation.set(...leg.hip);
          joints["knee"+side].rotation.set(...leg.knee);
          joints["foot"+side].rotation.set(...leg.ankle);
          continue;
        }
        const sign=side==="L"?1:-1;
        for (const [joint,angle] of [["hip",step.thigh],["knee",step.knee],["foot",step.ankle]]) {
          const name=joint+side;
          const [x,y,z]=current[name];
          joints[name].rotation.set(THREE.MathUtils.lerp(x,angle,legBlend),y*(1-legBlend),
            THREE.MathUtils.lerp(z,joint==="hip"?.028*sign:joint==="foot"?-.028*sign:0,legBlend));
        }
      }
      if (!skin) {
        for (const leg of legs) leg.flex(seatBlend);
        drape?.(transfer?.forward);
      }
      // The hand mesh curls toward local +Z. Pronate it over the armrest,
      // relax it beside the thigh when standing and supinate on emphasis.
      const wrist = -1.36 - seatBlend * 1.31;
      joints.handR.rotation.set(.16 * seatBlend, -wrist + gesture * 1.37 + action.greeting * 1.32, action.greeting * Math.sin(t * 14) * .4);
      joints.handL.rotation.set(.15 * seatBlend, wrist - gestureL * 1.24, 0);
      // Barbara's left hand rests across the right one. Uncover the
      // knuckles before extending the right arm to the founder.
      const reach = person==="barbara" && !state.preparation
        ? THREE.MathUtils.smoothstep(state.reach,.22,.99) : state.reach;
      const right = [
        current.shoulderR[0] - gesture * 0.53 - walkArm - action.greeting * 1.33,
        current.shoulderR[1],
        current.shoulderR[2] - gesture * 0.16 - action.greeting * 0.94,
      ];
      const rightElbow = [current.elbowR[0] - gesture * 0.59 - action.greeting * 1.35, current.elbowR[1] + action.greeting * 0.3, current.elbowR[2]];
      const thinkShoulder = [-1.2, 0, -0.22];
      const thinkElbow = [-2.4, 0.5, 0];
      const reachShoulder = [-1.2, 0.1, -0.05];
      const reachElbow = [-0.32, 0, 0];

      for (let axis = 0; axis < 3; axis += 1) {
        right[axis] += (thinkShoulder[axis] - right[axis]) * think * 0.92;
        rightElbow[axis] += (thinkElbow[axis] - rightElbow[axis]) * think * 0.92;
        right[axis] += (reachShoulder[axis] - right[axis]) * reach;
        rightElbow[axis] += (reachElbow[axis] - rightElbow[axis]) * reach;
      }

      joints.shoulderR.rotation.set(right[0], right[1], right[2]);
      joints.elbowR.rotation.set(rightElbow[0], rightElbow[1], rightElbow[2]);
      apply("shoulderL", current.shoulderL, [-gestureL * 0.32 + walkArm, 0, 0]);
      apply("elbowL", current.elbowL, [-gestureL * 0.4, 0, 0]);

      // Gaze: the head turns toward the look target, the eyes go a bit further.
      let yaw = 0;
      let pitch = 0;

      if (state.lookTarget) {
        head.getWorldPosition(scratch);
        const direction = state.lookTarget.clone().sub(scratch);
        neck.getWorldQuaternion(scratchQuat);
        direction.applyQuaternion(scratchQuat.invert());
        yaw = Math.atan2(direction.x, direction.z);
        pitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
      }

      if(acting.down) {
        yaw=THREE.MathUtils.lerp(yaw,(acting.business==='water'?1:-1)*.63,acting.down);
        pitch=THREE.MathUtils.lerp(pitch,-.77,acting.down);
      }
      const limit=.95+.185*exchange;
      yaw = THREE.MathUtils.clamp(yaw,-limit,limit);
      pitch = Math.max(-0.45-.32*acting.down, Math.min(0.45, pitch));
      const gazeBlend = snap ? 1 : 1 - Math.exp(-dt * 5);
      state.headYaw += (yaw * 0.78 - state.headYaw) * gazeBlend;
      const aim=.6+.27*state.reach;
      state.headPitch += (pitch * aim - state.headPitch) * gazeBlend;
      // A propped cheek can't turn all the way into the near shoulder.
      // Follow the speaker with the eyes and ribcage during this pose.
      const turn=THREE.MathUtils.lerp(state.headYaw,Math.max(-.15,state.headYaw),braced);
      const nod = talking * (Math.sin(t*3.31)*.007-accent.nod) - listenNod;
      // Neck motion carries the gaze before the head turns above it. The
      // blended base of the anatomical neck stays parked in the collar.
      neck.rotation.x -= state.headPitch * 0.35;
      const cervicalTurn=neck.rotation.y + turn * .60;
      neck.rotation.y = THREE.MathUtils.clamp(cervicalTurn,-.45,.45);
      // Carry the remaining few degrees at the skull when the base of
      // the neck has reached its limit during a side glance.
      const remaining=exchange*(cervicalTurn-neck.rotation.y);
      headPivot.rotation.set(-.56*leanWithChest-state.headPitch*.65+.136*acting.down-nod-think*.045-.025*liftBrow+.062*absorb(.81,.21)+acting.nod
          +(person==="lori"?-.067:person==="daymond"?.046:0)*settle*exchange,
        turn*.40+remaining,acting.tip+think*.035+Math.sin(t*.7)*.008+lead*listenTilt*.049
          +(person==='lori'?-.083:person==='daymond'?.035:0)*exchange*settle);

      // During the clasp, measure the remaining sight line in skull
      // space. The advancing shoulder tilts the neck, especially when
      // a taller participant bends to meet the other person's eyes.
      let eyePitch=pitch-state.headPitch,eyeYaw=yaw-turn;
      if (state.lookTarget && reach>.001) {
        head.getWorldPosition(scratch);
        head.getWorldQuaternion(scratchQuat);
        scratch.subVectors(state.lookTarget,scratch).applyQuaternion(scratchQuat.invert());
        const dip=Math.atan2(scratch.y,Math.hypot(scratch.x,scratch.z));
        // Leave a little upward travel to the eyes. Let the chin follow
        // the nod instead of holding both faces square like a level.
        const tuck=THREE.MathUtils.clamp(-dip*.86+.014,-.029,.098)*reach;
        headPivot.rotation.x+=tuck;
        eyePitch=THREE.MathUtils.lerp(eyePitch,dip+tuck,reach);
        eyeYaw=THREE.MathUtils.lerp(eyeYaw,Math.atan2(scratch.x,scratch.z),reach);
      }

      if (face) for (const eye of face.eyes) {
        eye.rotation.set(-eyePitch * 0.7 - think * 0.35, eyeYaw * 0.6, 0);
      }

      for (const palm of palms) {
        const hold = palm.side < 0 ? reach : 0;
        const carried = (seatBlend+planted)*(1-hold);
        const loose=Math.max(state.preparation, palm.side>0 ? state.reach : 0);
        const leading=palm.side===lead;
        const fingers = palm.poseHand(carried,seatBlend,current.spine[0],talking,leading?gesture:gestureL,think,t,
          loose,state.question,state.precise,transfer,acting);
        const rest = .34 + .45 * (1 - talking);
        if (palm.anatomical) {
          const contact = state.paired ? claspWeight(hold) : THREE.MathUtils.smoothstep(hold,.35,.975);
          const offer = state.paired ? THREE.MathUtils.smoothstep(hold,.10,.46) : 0;
          const ease = THREE.MathUtils.lerp(rest*.65,fingers?.curl??rest*.65,carried);
          const bend = THREE.MathUtils.clamp(ease,0,1);
          articulateFingers(palm.anatomical,person,leading,bend,seatBlend,talking,
            leading?gesture:gestureL,state.precise,state.question,contact,fingers?.support,loose,offer);
          if (palm.side<0) {
            if (!state.handshake && !contact) palm.partner=null;
            fitGrip(palm.anatomical,palm.hand.scale,palm.partner?.scale,contact);
          }
          if(fingers?.hold) {
            const {morphTargetInfluences:weights,morphTargetDictionary:poses}=palm.anatomical;
            const w=THREE.MathUtils.smoothstep(fingers.hold,.17,.98);
            for(let i=0;i<weights.length;i++)weights[i]*=1-w;
            const {pinch=0,grip=0,roll=0}=acting.action;
            if(acting.business==='notes' && poses.write!=null && poses.rollPen!=null) {
              weights[poses.write]=w*(1-roll);
              weights[poses.rollPen]=w*roll;
            } else weights[poses.pinch]+=pinch*w;
            weights[poses.grip]+=grip*w;
            weights[poses.relax]+=(1-grip-pinch)*w;
          }
        }
        if (!palm.fingers) continue;
        palm.fingers.forEach(({ base, tip }, i) => {
          base.rotation.x = -rest - hold * (0.54 + (3-i)*0.044);
          tip.rotation.x = -rest * 0.9 - hold * 0.92;
        });
        palm.thumb.rotation.x = -0.36 - hold * 0.42;
      }

      // Blinks.
      if (time > state.nextBlink) {
        state.blinkUntil = time + 0.164;
        state.nextBlink = time + 2.4 + random() * 3.6;
      }

      const lidAngle = time < state.blinkUntil ? 1.05 : lidOpen;

      if (face) for (const lid of face.lids) {
        lid.rotation.x += (lidAngle - lid.rotation.x) * (1 - Math.exp(-dt * (time < state.blinkUntil ? 55 : 22)));
      }

      const wordPhase = state.speechPhase ?? (time - state.wordAt) / state.wordDuration;
      const {jaw:articulation, round:roundedVowel, spread, bite, seal} =
        articulationAt(state.sounds, state.speaking ? wordPhase : 0);
      if (face) {
        face.idleMouth.visible = !skin && !state.speaking;
        face.talkMouth.visible = !skin && state.speaking;
        face.talkMouth.scale.y = 0.09 + articulation * 0.5;
        face.talkMouth.scale.x = 1 - roundedVowel * 0.25;
        for (const brow of face.brows) {
          brow.position.y = brow.userData.baseY + talking * 0.0028 * Math.max(0, Math.sin(t * 4.1)) + think * 0.004;
        }
      }
      // A listener's eyes briefly shift from the speaker's eyes to their
      // mouth. Fixations hold between saccades and stop for the cast viewer.
      const glance = state.lookTarget ? THREE.MathUtils.smoothstep(nodBeat(2.36,.68),.26,.46) : 0;
      const sightX = .047*glance*Math.sin(.63*t) + lead*.028*liftBrow;
      const sightY = -.072*glance - .058*think - .026*listenTilt;
      const inquiry = Math.min(1,acting.doubt+.76*think+.62*liftBrow+.52*state.question*talking+.18*gesture);
      // Lids meet rapidly, stay closed briefly, and open more slowly.
      const until = state.blinkUntil-time;
      const blink = THREE.MathUtils.smoothstep(until,0,.086)*(1-THREE.MathUtils.smoothstep(until,.111,.164));
      const smile = state.expression === "smile"
        ? (.185+.06*Math.sin(t*1.1))*(1-.62*talking)*(1-acting.doubt)*(1-acting.startle)+.097*state.reach : .21*state.reach;
      state.smile += (Math.min(.302,smile+acting.smile) - state.smile) * blend;
      state.frown += ((state.expression === "frown" ? 0.8 : 0) - state.frown) * blend;
      // Let the two smiles arrive a beat apart. Unwind the grin as
      // the hands part, leaving the quieter reaction for the next shot.
      const answer=elapsed-(investor ? 0 : .14);
      const acknowledge=greetingWeight*THREE.MathUtils.smoothstep(answer,.24,.66)*
        (1-THREE.MathUtils.smoothstep(answer,.95,1.54))*(1-talking);
      if (!skin) portrait?.update({ yaw: eyeYaw * (.62+.36*exchange)+sightX, pitch: eyePitch+sightY,
        mouth: articulation * .80 * state.energy + acting.startle*.128*(1-talking),
        round: roundedVowel*state.energy, spread:spread*state.energy, bite:bite*state.energy, seal,
        narrow:acting.narrow, asym:acting.asym, startle:acting.startle,
        cheek:Math.min(1,spread*.47+articulation*.52+.29*gesture)*state.energy,
        blink, inquiry, acknowledge, greeting: reach*(1-.75*talking), smile: state.smile, frown: Math.min(1,state.frown+acting.press),
        brow: Math.min(.0038,gesture*.0015+think*.0011+liftBrow*.0009+acting.raise*.0029) });
      if (state.contact && reach > 0.001) handshakeSolve(state.contact, reach, elapsed, state.gripTilt, state.paired);
      for (const {joint,rate,previous} of actuators) {
        if (posed && !snap) {
          const distance=previous.angleTo(joint.quaternion);
          if (distance>dt*rate) joint.quaternion.slerp(previous,1-dt*rate/distance);
        }
        previous.copy(joint.quaternion);
      }
      posed = true;
      for (const {radius,hand,track} of palms) {
        // Pronation belongs to the forearm. A watch rotates with this bone
        // but does not follow the flexion of the hand through the cuff.
        const {y,w}=hand.quaternion;
        radius.quaternion.set(0,y,0,w).normalize();
        track?.();
      }
      if (!skin) upperBody?.update(seatBlend);
      skin?.update({ gripPoint:state.contact, gripTilt:state.gripTilt, reach, stageTime:time, time: t, dt, articulation, blinking: time < state.blinkUntil, procPelvisY: pelvis.position.y });
    },
  };
}

export { POSES };

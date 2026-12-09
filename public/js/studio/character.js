// Procedural, rigged 3D people for the studio. Each character is a joint
// hierarchy (pelvis > spine > neck > head, shoulders > elbows, hips > knees)
// built from smooth primitives, so it can sit, stand, walk, gesture, and look
// at whoever is talking. Units are meters; characters face +z.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fitUpperBody, fitHands } from "./upperBody.js";
import { suiting, tailorJacket, torsoRadius } from "./wardrobe.js";
import { createHandshakeSolver, entranceAction, stridePose } from "./performance.js";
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
    pelvisY: 0.646,
    spine: [-0.12, 0, 0],
    neck: [0.06, 0, 0],
    shoulderL: [-0.12, 0, 0.26],
    elbowL: [-1.02, -0.32, 0],
    shoulderR: [-0.12, 0, -0.26],
    elbowR: [-1.02, 0.32, 0],
    hipL: [-1.31, 0.06, 0],
    kneeL: [1.31, 0, 0],
    hipR: [-1.31, -0.06, 0],
    kneeR: [1.31, 0, 0],
  },
  // Leaning in, hands together: interested.
  sitLean: {
    pelvisY: 0.646,
    spine: [0.14, 0, 0],
    neck: [-0.1, 0, 0],
    shoulderL: [-0.62, 0, 0.1],
    elbowL: [-1.05, -0.6, 0],
    shoulderR: [-0.62, 0, -0.1],
    elbowR: [-1.05, 0.6, 0],
    hipL: [-1.31, 0.09, 0],
    kneeL: [1.31, 0, 0],
    hipR: [-1.31, -0.09, 0],
    kneeR: [1.31, 0, 0],
  },
  // Sitting back with arms crossed: out.
  sitCrossed: {
    pelvisY: 0.646,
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
    pelvisY: 0.638,
    spine: [-0.24, 0, 0],
    neck: [0.16, 0, 0],
    shoulderL: [-0.08, 0, 0.3],
    elbowL: [-1.00, -0.25, 0],
    shoulderR: [-0.08, 0, -0.3],
    elbowR: [-1.00, 0.25, 0],
    hipL: [-1.27, 0.24, 0],
    kneeL: [1.27, 0, 0],
    hipR: [-1.27, -0.24, 0],
    kneeR: [1.27, 0, 0],
  },
  // Legs crossed at the knee.
  sitCrossLegs: {
    pelvisY: 0.652,
    spine: [-0.1, 0, 0],
    neck: [0.06, 0, 0],
    shoulderL: [-0.3, 0, 0.2],
    elbowL: [-0.97, -0.38, 0],
    shoulderR: [-0.3, 0, -0.2],
    elbowR: [-0.97, 0.38, 0],
    hipL: [-1.72, -0.36, 0],
    kneeL: [1.32, 0, 0],
    hipR: [-1.31, 0.04, 0],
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

const ROUNDED = new Set(["o","u","w","oo","ou","sh","ch"]);
function jawOpening(sound) {
  if (!sound || /^[mbp]$/.test(sound)) return 0;
  if (sound === "a") return .9;
  if (ROUNDED.has(sound)) return .59;
  if (/^(e|i|ee|y)$/.test(sound)) return .40;
  if (/^[fvsz]$/.test(sound)) return .12;
  return .29;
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
  const geometry = new THREE.LatheGeometry(outline, 24);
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

function buildHand(parent, skin, side) {
  const hand = group(parent);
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
  return { hand, proxyHand, fingers, thumb };
}

function buildArm(shoulder, materials, side) {
  const upperSleeve = group(shoulder);
  addMesh(upperSleeve, new THREE.SphereGeometry(0.06, 24, 18), materials.sleeve, { position: [side * 0.004, -0.004, 0], scale: [1, 0.85, 1] });
  taperedLimb(upperSleeve, materials.sleeve, { top: 0.058, bottom: 0.05, length: 0.27 });
  const elbow = group(shoulder, [0, -0.27, 0]);
  elbow.rotation.order = "YXZ";
  const lowerSleeve = group(elbow);
  taperedLimb(lowerSleeve, materials.sleeve, { top: 0.05, bottom: 0.039, length: 0.235, joint: false });
  addMesh(lowerSleeve, new THREE.CylinderGeometry(0.039, 0.036, 0.014, 20, 1, true), materials.cuff,
    { position: [0, -0.240, 0], scale: [0.98, 1, 1.06] });
  addMesh(elbow, new THREE.CylinderGeometry(0.031, 0.026, 0.055, 16), materials.skin,
    { position: [0, -0.245, 0], scale: [1.04, 1, 0.86] });
  const palm = buildHand(group(elbow, [0, -0.25, 0]), materials.skin, side);
  const { hand } = palm;
  if (side === 1) {
    addMesh(hand, new THREE.CylinderGeometry(0.038, 0.036, 0.017, 22), materials.shoe,
      { position: [0, -0.005, 0], scale: [0.94, 1, 0.76] });
    addMesh(hand, new THREE.CylinderGeometry(0.014, 0.0145, 0.006, 20), materials.gold,
      { position: [0.015, -0.005, 0.024], rotation: [Math.PI/2, 0, -0.2] });
  }
  return { elbow, upperSleeve, lowerSleeve, ...palm };
}

function buildLeg(hip, materials) {
  taperedLimb(hip, materials.trousers, { top: 0.084, bottom: 0.066, length: 0.42 });
  const knee = group(hip, [0, -0.42, 0]);
  taperedLimb(knee, materials.shin, { top: 0.064, bottom: 0.05, length: 0.4, joint: false });
  const foot = group(knee, [0, -0.41, 0]);

  if (materials.heel) {
    addMesh(foot, new THREE.SphereGeometry(0.04, 18, 12), materials.shoe, { position: [0, -0.02, 0.05], scale: [0.85, 0.6, 1.7] });
    addMesh(foot, new THREE.CylinderGeometry(0.007, 0.005, 0.06, 8), materials.shoe, { position: [0, -0.03, -0.02] });
  } else {
    addMesh(foot, new THREE.SphereGeometry(0.052, 20, 14), materials.shoe, { position: [0, -0.018, 0.06], scale: [1.0, 0.62, 1.9] });
    addMesh(foot, new RoundedBoxGeometry(0.1, 0.022, 0.27, 2, 0.008), materials.sole, { position: [0, -0.046, 0.045] });
  }

  return { knee, foot };
}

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
  const dress = look.top === "blazer" || look.top === "dress";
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
    jacket: ["open-collar", "suit", "blazer"].includes(look.top) ? suiting(look.suit) : new THREE.MeshStandardMaterial({ map: outfitTexture(look, color), roughness: 0.78 }),
    sleeve: standard(look.suit, 0.8),
    cuff: standard(look.top === "turtleneck" || look.top === "dress" ? look.suit : "#e9ecf0", 0.7),
    collar: standard(look.top === "turtleneck" ? shadeHex(look.suit, 0.12) : "#f1f3f6", 0.65),
    trousers: standard(dress ? look.suit : look.trousers || shadeHex(look.suit, -0.28), 0.82),
    shin: standard(dress ? look.skin : look.trousers ? shadeHex(look.trousers, -0.06) : shadeHex(look.suit, -0.32), dress ? 0.58 : 0.82),
    shoe: standard(dress ? shadeHex(look.suit, -0.35) : "#1c130e", 0.28),
    sole: standard("#0c0908", 0.6),
    heel: dress,
  };

  const root = new THREE.Group();
  const fabric = surfaceTexture("fabric");
  for (const name of ["jacket", "sleeve", "trousers"]) {
    materials[name].bumpMap = fabric;
    materials[name].bumpScale = 0.0009;
  }
  const pelvis = group(root, [0, POSES[pose].pelvisY, 0]);
  addMesh(pelvis, new THREE.CapsuleGeometry(0.11, 0.13, 8, 18), materials.trousers, {
    position: [0, -0.02, -0.01],
    rotation: [0, 0, Math.PI / 2],
    scale: [1, 1, 0.82],
  });

  const spine = group(pelvis, [0, 0.03, 0]);
  const previewCoat = group(spine);
  if (look.top === "dress") dressBodice(previewCoat, materials.sleeve);
  else {
    addMesh(previewCoat, torsoGeometry(), materials.jacket, { scale: [1.14, 1, 0.72] });
    tailorJacket(previewCoat, look, color);
  }

  if (look.top === "turtleneck") {
    addMesh(spine, new THREE.TorusGeometry(0.056, 0.03, 12, 28), materials.collar, {
      position: [0, 0.49, 0],
      rotation: [Math.PI / 2, 0, 0],
      scale: [1.1, 1, 1.5],
    });
  } else if (look.top !== "open-collar" && look.top !== "dress") {
    addMesh(previewCoat, new THREE.CylinderGeometry(0.052, 0.067, 0.034, 32, 1, true), materials.collar, { position: [0, 0.495, 0.004] });
  }

  // Lavalier head, metal clip and a short loop of cable lie on the lapel.
  const mic = group(spine, [0.084, 0.351, 0.136]);
  mic.rotation.set(0.06, 0.24, -0.26);
  addMesh(mic, new RoundedBoxGeometry(0.008, 0.022, 0.005, 2, 0.002), materials.frame);
  addMesh(mic, new THREE.CapsuleGeometry(0.005, 0.006, 4, 10), materials.sole, { position: [0.006, 0.009, 0.003] });
  addMesh(mic, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.005, 0, 0), new THREE.Vector3(0.012, -0.03, 0.006),
    new THREE.Vector3(-0.002, -0.036, 0)), 12, 0.001, 5, false), materials.frame);

  const neck = group(spine, [0, 0.47, 0]);
  const neckProfile = [[0.064, -0.018], [0.056, 0.012], [0.047, 0.045], [0.045, 0.08], [0.05, 0.113]];
  const proxyNeck = addMesh(neck, new THREE.LatheGeometry(neckProfile.map(([r, y]) => new THREE.Vector2(r, y)), 32), materials.skin, { scale: [1, 1, 0.88] });
  const headPivot = group(neck, [0, 0.105, 0]);
  const head = group(headPivot, [0, 0.055, -0.009]);
  head.scale.setScalar(1.02);
  const proxyHead = group(head);
  const face = buildFace(proxyHead, look, materials);
  buildHair(proxyHead, look, look.hairStyle === "shaved" ? materials.stubble : materials.hair);

  const limbs = {};
  const palms = [];

  for (const [name, side] of [["L", 1], ["R", -1]]) {
    const shoulder = group(spine, [side * 0.2, 0.42, -0.006]);
    const arm = buildArm(shoulder, materials, side);
    limbs[`shoulder${name}`] = shoulder;
    limbs[`elbow${name}`] = arm.elbow;

    const hip = group(pelvis, [side * 0.094, -0.04, 0]);
    hip.rotation.order = "YXZ";
    const leg = buildLeg(hip, materials);
    limbs[`hip${name}`] = hip;
    limbs[`knee${name}`] = leg.knee;
    limbs[`foot${name}`] = leg.foot;
    limbs[`hand${name}`] = arm.hand;
    palms.push({ ...arm, side });
  }

  const joints = { pelvis, spine, neck, head: headPivot, ...limbs };
  for (const [name, node] of Object.entries({ ...joints, skull: head })) node.name = `actor-${name}`;
  const handshakeSolve = createHandshakeSolver(root, limbs.shoulderR, limbs.elbowR, limbs.handR);
  let skin = null;
  let upperBody = null;
  void fitHands(palms, materials.skin, () => !skin && root.parent);
  if (["suit", "blazer", "open-collar"].includes(look.top)) {
    fitUpperBody({ spine, limbs, materials, look, accent: color, stillNeeded: () => !skin && root.parent }).then((garment) => {
      if (!garment) return;
      upperBody = garment;
      previewCoat.visible = false;
      for (const arm of palms) {
        arm.upperSleeve.visible = false;
        arm.lowerSleeve.visible = false;
      }
      // Match the lapel microphone to the depth of the fitted chest.
      mic.position.set(.081, .346, .073);
    });
  }
  let portrait = null;
  installPortrait({ head, look, materials, seed, stillNeeded: () => !skin && root.parent }).then((model) => {
    if (model) {
      portrait = model;
      proxyHead.visible = false;
      proxyNeck.visible = false;
    }
  });
  const current = {};
  let target = POSES[pose];

  for (const [name, value] of Object.entries(target)) {
    current[name] = Array.isArray(value) ? [...value] : value;
  }

  const state = {
    speaking: false,
    wordAt: -Infinity,
    wordDuration: 0.25,
    sounds: [],
    thinking: false,
    walking: false,
    walkSpeed: 0,
    distance: 0,
    lastStep: new THREE.Vector3(),
    strideStrength: 0,
    entrance: { progress: 0, style: "stride" },
    expression: null,
    smile: 0,
    frown: 0,
    emphasis: 0,
    thought: 0,
    gesture: 0.7 + random() * 0.4,
    phase: random() * Math.PI * 2,
    nextBlink: 1 + random() * 3,
    blinkUntil: 0,
    lookTarget: null,
    headYaw: 0,
    headPitch: 0,
    handshake: 0,
    contact: null,
    reach: 0,
  };
  const scratch = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const lidOpen = look.brows === "stern" ? -0.34 : -0.62;

  function apply(name, values, extra = [0, 0, 0]) {
    joints[name].rotation.set(values[0] + extra[0], values[1] + extra[1], values[2] + extra[2]);
  }

  return {
    root,
    head,
    look,
    get pose() {
      return target;
    },
    setPose(name) {
      target = POSES[name] || POSES.stand;
    },
    setSpeaking(on) {
      state.speaking = on;
    },
    sayWord(word, time) {
      state.wordAt = time;
      state.wordDuration = Math.min(0.65, 0.12 + word.length * 0.04);
      // Short visual cues travel from consonant to vowel and back to closure.
      state.sounds = word.toLowerCase().match(/th|sh|ch|ee|oo|ou|[a-z]/g) || [];
    },
    setThinking(on) {
      state.thinking = on;
    },
    setWalking(on, snap = false) {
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
    setWalkSpeed(speed) {
      state.walkSpeed = THREE.MathUtils.clamp(speed, 0, 3);
    },
    setEntrance(progress, style = "stride") {
      state.entrance.progress = progress;
      state.entrance.style = style;
    },
    setHandshake(on, contact = null) {
      state.handshake = on ? 1 : 0;
      if (on) state.contact = contact?.clone() || null;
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
    update(dt, time) {
      dt = Math.max(0, Math.min(dt, 0.1));
      const blend = 1 - Math.exp(-dt * 6);

      for (const [name, value] of Object.entries(target)) {
        if (Array.isArray(value)) {
          for (let axis = 0; axis < 3; axis += 1) {
            current[name][axis] += (value[axis] - current[name][axis]) * blend;
          }
        } else {
          current[name] += (value - current[name]) * blend;
        }
      }

      state.reach += (state.handshake - state.reach) * blend;
      const t = time + state.phase;
      state.emphasis += ((state.speaking ? 1 : 0) - state.emphasis) * blend;
      state.thought += ((state.thinking ? 1 : 0) - state.thought) * blend;
      const talking = state.emphasis;
      const think = state.thought;
      const stress = Math.max(0, Math.sin(t * 1.85 + Math.sin(t * 0.52)));
      const gesture = talking * state.gesture * stress;
      const gestureL = talking * state.gesture * Math.max(0, Math.sin(t * 1.4 + 1.3)) * 0.68;
      const breath = Math.sin(t * 1.6) * 0.012;
      const seated = target !== POSES.stand;
      // A listening reaction: tip toward the speaker and give a quiet double nod.
      const listening = seated ? (1 - talking) * (1 - think) : 0;
      const reactionPhase = ((t * (0.87 + state.gesture * 0.19)) % 6.8);
      const nodBeat = (center, width) => Math.exp(-(((reactionPhase - center) / width) ** 2));
      const listenNod = listening * (0.068 * nodBeat(1.05, 0.18) + 0.035 * nodBeat(1.49, 0.15));
      // Stage travel drives foot placement. The speed control also lets an
      // actor rehearse in place when there is no translation.
      const moved = Math.hypot(root.position.x - state.lastStep.x, root.position.z - state.lastStep.z);
      const distance = state.walking ? moved || state.walkSpeed * dt : 0;
      state.distance += distance;
      state.lastStep.copy(root.position);
      const travel = state.walking ? Math.min(1, distance / Math.max(dt * 0.54, 0.0001)) : 0;
      state.strideStrength += (travel - state.strideStrength) * (1 - Math.exp(-dt * 10));
      const action = state.walking ? entranceAction(state.entrance.progress, state.entrance.style) : STILL_ACTION;
      const gait = state.walking || state.strideStrength > .001 ? stridePose(state.distance, state.strideStrength, action) : STILL_GAIT;
      const walkArm = gait.arm;
      pelvis.position.y = current.pelvisY + gait.y - POSES.stand.pelvisY;
      pelvis.position.x = 0.016 * gait.sway;
      pelvis.rotation.z = -0.022 * gait.sway;
      apply("spine", current.spine, [breath + state.strideStrength * 0.06 + listenNod * 0.6,
        walkArm * 0.14 + gesture * 0.048, Math.sin(t * 0.69) * 0.007 + gesture * 0.018]);
      apply("neck", current.neck);
      const legBlend = seated ? 0 : Math.min(1, state.strideStrength * 2 + action.crouch * 8);
      for (const [side, step] of [["L", gait.left], ["R", gait.right]]) {
        apply("hip" + side, current["hip" + side], [step.thigh * legBlend, 0, 0]);
        apply("knee" + side, current["knee" + side], [step.knee * legBlend, 0, 0]);
        joints["foot" + side].rotation.x = step.ankle * legBlend;
      }
      // The right wrist opens on an emphasis, then settles against the body.
      const seatBlend = THREE.MathUtils.smoothstep(POSES.stand.pelvisY - current.pelvisY, 0, 0.27);
      joints.handR.rotation.set(gesture * 0.12, -0.12 - 0.62 * seatBlend + gesture * 0.43, action.greeting * Math.sin(t * 14) * 0.4);
      joints.handL.rotation.set(-gestureL * 0.13, 0.12 + 0.56 * seatBlend - gestureL * 0.35, 0);
      const reach = state.reach;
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

      for (const palm of palms) {
        const hold = palm.side < 0 ? state.reach : 0;
        const rest = 0.12 + 0.13 * (1 - talking);
        if (palm.anatomical) {
          const contact = THREE.MathUtils.smoothstep(hold, .58, 1);
          palm.anatomical.morphTargetInfluences[0] = THREE.MathUtils.lerp(rest * .4, 1, contact);
        }
        palm.fingers.forEach(({ base, tip }, i) => {
          base.rotation.x = -rest - hold * (0.54 + (3-i)*0.044);
          tip.rotation.x = -rest * 0.9 - hold * 0.92;
        });
        palm.thumb.rotation.x = -0.36 - hold * 0.42;
      }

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

      yaw = Math.max(-0.95, Math.min(0.95, yaw));
      pitch = Math.max(-0.45, Math.min(0.45, pitch));
      state.headYaw += (yaw * 0.78 - state.headYaw) * (1 - Math.exp(-dt * 5));
      state.headPitch += (pitch * 0.6 - state.headPitch) * (1 - Math.exp(-dt * 5));
      const nod = talking * Math.sin(t * 4.1) * 0.022 - listenNod;
      // Neck motion carries the gaze before the head turns above it. The
      // blended base of the anatomical neck stays parked in the collar.
      neck.rotation.x -= state.headPitch * 0.35;
      neck.rotation.y += state.headYaw * 0.60;
      headPivot.rotation.set(-state.headPitch * 0.65 - nod - think * 0.045,
        state.headYaw * 0.40, think * 0.035 + Math.sin(t * 0.7) * 0.008);

      for (const eye of face.eyes) {
        eye.rotation.set(-(pitch - state.headPitch) * 0.7 - think * 0.35, (yaw - state.headYaw) * 0.6, 0);
      }

      // Blinks.
      if (time > state.nextBlink) {
        state.blinkUntil = time + 0.13;
        state.nextBlink = time + 2.4 + random() * 3.6;
      }

      const lidAngle = time < state.blinkUntil ? 1.05 : lidOpen;

      for (const lid of face.lids) {
        lid.rotation.x += (lidAngle - lid.rotation.x) * (1 - Math.exp(-dt * (time < state.blinkUntil ? 55 : 22)));
      }

      face.idleMouth.visible = !skin && !portrait && !state.speaking;
      face.talkMouth.visible = !skin && !portrait && state.speaking;

      const wordPhase = (time - state.wordAt) / state.wordDuration;
      const phase = THREE.MathUtils.clamp(wordPhase,0,1);
      const active = state.speaking && wordPhase >= 0 && wordPhase < 1;
      const soundAt = phase*Math.max(0,state.sounds.length-1);
      const before = state.sounds[Math.floor(soundAt)], after = state.sounds[Math.ceil(soundAt)];
      const mix = THREE.MathUtils.smoothstep(soundAt%1,0,1);
      const envelope = active ? Math.min(1,phase*9,(1-phase)*8) : 0;
      const articulation = envelope*THREE.MathUtils.lerp(jawOpening(before),jawOpening(after),mix);
      const roundedVowel = envelope*THREE.MathUtils.lerp(Number(ROUNDED.has(before)),Number(ROUNDED.has(after)),mix);
      face.talkMouth.scale.y = 0.09 + articulation * 0.5;
      face.talkMouth.scale.x = 1 - roundedVowel * 0.25;
      for (const brow of face.brows) {
        brow.position.y = brow.userData.baseY + talking * 0.0028 * Math.max(0, Math.sin(t * 4.1)) + think * 0.004;
      }
      const smile = state.expression === "smile" ? 0.23 + 0.10 * Math.sin(t * 1.1) : 0;
      state.smile += (smile - state.smile) * blend;
      state.frown += ((state.expression === "frown" ? 0.8 : 0) - state.frown) * blend;
      if (!skin) portrait?.update({ yaw: (yaw - state.headYaw) * 0.62, pitch: pitch - state.headPitch,
        mouth: articulation * 0.80, round: roundedVowel, blink: Math.max(0, 1 - Math.abs((time - state.blinkUntil + 0.065) / 0.075)),
        smile: state.smile, frown: state.frown, brow: gesture * 0.0015 + think * 0.002 });
      if (state.contact && state.reach > 0.001) handshakeSolve(state.contact, state.reach, time);
      if (!skin) upperBody?.update();
      skin?.update({ gripPoint:state.contact, reach:state.reach, stageTime:time, time: t, dt, articulation, blinking: time < state.blinkUntil, procPelvisY: pelvis.position.y });
    },
  };
}

export { POSES };

// Fit the suit in bind space so the lapels, pockets and shirt keep their
// layers when the actor leans. Coordinates are in metres, +Z toward camera.
import { BufferAttribute, BufferGeometry, MathUtils } from "three";

const smooth = (lo, hi, v) => MathUtils.smoothstep(v, lo, hi);
const bell = (v, center, radius) => Math.exp(-(((v - center) / radius) ** 2));

function sleeveFraction(x, y) {
  const armhole = smooth(1.12, 1.36, y);
  const middle = 0.209 - 0.025 * armhole;
  const width = 0.008 + 0.051 * armhole;
  const cap = 1 - smooth(1.383, 1.469, y) * (1 - smooth(0.148, 0.245, x));
  return smooth(middle - width, middle + width, x) * cap;
}

function fitSuitWeights(mesh, vertex, x, y, sleeve, skeleton) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const side = x > 0 ? skeleton.left : skeleton.right;
  // Reuse the original pelvis/thigh blend at the hem, and the chest along
  // the armscye. Vertices below the underarm follow their own sleeve only.
  const body = [];
  let total = 0;
  for (let channel = 0; channel < 4; channel++) {
    const bone = skinIndex.getComponent(vertex, channel);
    const weight = skinWeight.getComponent(vertex, channel);
    if (weight > 0 && !skeleton.armBones.has(bone)) {
      body.push([bone, weight]);
      total += weight;
    }
  }
  if (total === 0) body.push([skeleton.chest, 1]);
  for (const part of body) part[1] *= (1 - sleeve) / (total || 1);
  const upper = smooth(1.031, 1.178, y);
  // Cloth ends above the wrist joint, allowing the hand to rotate in its cuff.
  body.push([side.forearm, sleeve * (1 - upper)], [side.upperarm, sleeve * upper]);
  body.sort((a, b) => b[1] - a[1]);
  const kept = body.slice(0, 4);
  const sum = kept.reduce((n, part) => n + part[1], 0);
  for (let i = 0; i < 4; i++) {
    skinIndex.setComponent(vertex, i, kept[i]?.[0] ?? 0);
    skinWeight.setComponent(vertex, i, (kept[i]?.[1] ?? 0) / sum);
  }
}

// The open shirt in the navy suit was made of flat triangle patches ending
// above the coat. Cut a continuous shirt front and turn its collar down over
// the curved chest. Retain the separate cuffs in the original geometry.
function fitOpenCollar(mesh, chest) {
  const source = mesh.geometry;
  const attributes = Object.entries(source.attributes);
  const buffers = Object.fromEntries(attributes.map(([name]) => [name, []]));
  const cuffIndices = new Map();
  const indices = [];
  const original = source.index.array;
  for (let i = 0; i < original.length; i += 3) {
    if (Math.abs(source.attributes.position.getX(original[i])) <= 0.18) continue;
    for (let j = i; j < i + 3; j++) {
      const index = original[j];
      if (!cuffIndices.has(index)) {
        cuffIndices.set(index, buffers.position.length / 3);
        for (const [name, attr] of attributes) {
          const begin = index * attr.itemSize;
          buffers[name].push(...attr.array.subarray(begin, begin + attr.itemSize));
        }
      }
      indices.push(cuffIndices.get(index));
    }
  }
  function vertex(x, y, z) {
    buffers.position.push(x, y, z);
    buffers.normal.push(0, 0, 0);
    buffers.uv?.push(x, y);
    buffers.skinIndex.push(chest, 0, 0, 0);
    buffers.skinWeight.push(1, 0, 0, 0);
  }
  function grid(rows, cols, position) {
    const start = buffers.position.length / 3;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++) {
        vertex(...position(row / rows, col / cols));
        if (row === 0 || col === 0) continue;
        const d = start + row * (cols + 1) + col,
          a = d - cols - 2;
        indices.push(a, a + 1, d, a, d, d - 1);
      }
    }
  }
  // Horizontal sections of the underlying blazer, in metres.
  const sections = [
    [1.13, 0.189, 0.141, 0.02],
    [1.25, 0.204, 0.137, 0.021],
    [1.35, 0.213, 0.12, 0.025],
    [1.397, 0.211, 0.105, 0.029],
    [1.43, 0.177, 0.09, 0.007],
    [1.47, 0.094, 0.072, -0.016],
    [1.489, 0.07, 0.063, -0.02],
  ];
  function chestFront(x, y) {
    let k = 1;
    while (k < sections.length - 1 && sections[k][0] < y) k++;
    const a = sections[k - 1],
      b = sections[k],
      t = MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
    const w = MathUtils.lerp(a[1], b[1], t),
      depth = MathUtils.lerp(a[2], b[2], t);
    return depth * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) - MathUtils.lerp(a[3], b[3], t);
  }
  // The yoke turns back over the clavicles to meet the skin. Without this
  // turn, a 3 cm gap opens above the placket in the profile camera.
  grid(52, 32, (t, u) => {
    const across = 2 * u - 1;
    const x = across * (0.005 + 0.052 * t + 0.013 * bell(t, 0.86, 0.085));
    const theta = Math.asin(MathUtils.clamp(x / 0.06, -1, 1));
    const y = MathUtils.lerp(1.15, 1.495 - 0.022 * bell(theta, 0, 0.31), t);
    const outer = chestFront(x, y) + 0.006;
    const inner = 0.014 + 0.045 * Math.cos(theta);
    const inset = smooth(0.915, 1, t);
    return [x, y, MathUtils.lerp(outer, inner, inset)];
  });
  for (const side of [-1, 1]) {
    grid(12, 72, (v, u) => {
      const theta = MathUtils.lerp(0.32, Math.PI, side === 1 ? 1 - u : u);
      const front = Math.max(0, Math.cos(theta));
      const tip = bell(theta, 0.32, 0.34);
      const angle = theta + v * 0.13 * front * front;
      const x = side * Math.sin(angle) * (0.061 + 0.016 * v);
      const y = 1.503 - 0.008 * front - v * (0.021 + 0.034 * tip);
      const roll = 0.002 * Math.sin(Math.PI * v);
      const arc = 0.017 + Math.cos(angle) * (0.053 + 0.011 * v + roll);
      const stay = smooth(0.30, 0.84, front) * smooth(0, 0.42, v);
      return [x, y, MathUtils.lerp(arc, chestFront(x, y) + 0.009, stay)];
    });
  }
  const geometry = new BufferGeometry();
  for (const [name, attr] of attributes) {
    geometry.setAttribute(
      name,
      new BufferAttribute(new attr.array.constructor(buffers[name]), attr.itemSize, attr.normalized),
    );
  }
  geometry.setIndex(indices);
  mesh.geometry = geometry;
}

export function fitTailoring(mesh) {
  if (!mesh.isSkinnedMesh) return;
  const material = mesh.material.name;
  const shell = /textured black worsted/i.test(material);
  const garment = /^(suit|shirt|pocket square|tie)\s*\|/i.test(material);
  const trousers = /jeans|trousers/i.test(material);
  if (!(garment || shell || trousers)) return;
  if (mesh.geometry.userData.tailored) return;
  const bones = mesh.skeleton.bones.map((bone) => bone.name.replace(/[._]/g, "").toLowerCase());
  const armBones = new Set(bones.flatMap((name, i) => (/^(forearm|upperarm|hand)/.test(name) ? [i] : [])));
  const arm = (side) => ({ upperarm: bones.indexOf("upperarm" + side), forearm: bones.indexOf("forearm" + side) });
  const rig = { left: arm("l"), right: arm("r"), chest: bones.indexOf("chest"), armBones };
  if (material === "Shirt | pale blue cotton") fitOpenCollar(mesh, rig.chest);
  else mesh.geometry = mesh.geometry.clone();
  const geo = mesh.geometry;
  geo.userData = { ...geo.userData, tailored: true };
  const positions = geo.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    // Keep the separately skinned waistband inside the jacket when seated.
    if (trousers) {
      const tucked = smooth(0.86, 0.94, y);
      positions.setXYZ(i, x * (1 - 0.12 * tucked), y, -0.025 + (z + 0.025) * (1 - 0.34 * tucked));
      continue;
    }
    if (y < 0.865 || y > 1.51) continue;
    const half = Math.abs(x);
    const sleeve = sleeveFraction(half, y);
    const front = smooth(-0.018, 0.074, z);
    // Fullness over the ribs, a shallow sternum and a little suppression at
    // the waist give the lapel a convex support instead of a straight ramp.
    const chest = bell(y, 1.325, 0.103) * (0.014 + 0.012 * bell(half, 0.083, 0.052));
    const waist = bell(y, 1.135, 0.112);
    let newZ = z + (1 - sleeve) * (front * (chest - 0.012 * waist) + 0.011 * (1 - front) * bell(y, 1.35, 0.14));
    let newX = x * (1 - (1 - sleeve) * 0.045 * waist);
    let newY = y;
    if (shell && half > 0.144) {
      fitSuitWeights(mesh, i, x, y, sleeve, rig);
      // Project the elbow behind the forearm and let cloth gather along the
      // inside bend, with two folds dying out toward the side seam.
      const centerX = 0.273 + 0.055 * (1.105 - y);
      const radialX = (half - centerX) / 0.055;
      const localFront = smooth(-0.02, 0.05, z);
      const fullness = 0.0038 * bell(y, 1.047, 0.048) - 0.002 * bell(y, 1.107, 0.025);
      const foldY = y + 0.014 * radialX;
      const crease =
        0.0035 * (bell(foldY, 1.106, 0.009) - 0.6 * bell(foldY, 1.12, 0.008) + 0.65 * bell(foldY, 1.087, 0.01));
      newZ += sleeve * (localFront * crease - (1 - localFront) * 0.0065 * bell(y, 1.107, 0.034));
      newX += Math.sign(x) * sleeve * radialX * fullness;
      // Ease the crown of the sleeve into the slope of the jacket shoulder.
      newY -= 0.009 * bell(half, 0.214, 0.052) * smooth(1.32, 1.405, y);
    }
    positions.setXYZ(i, newX, newY, newZ);
  }
  positions.needsUpdate = true;
  if (shell) {
    geo.attributes.skinIndex.needsUpdate = true;
    geo.attributes.skinWeight.needsUpdate = true;
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

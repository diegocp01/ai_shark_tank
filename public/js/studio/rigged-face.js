import * as THREE from "three";

// Fair the lower neck of the authored head meshes into their existing
// torso join. The previous short cylindrical fit ended in a shelf below the jaw.
// Work only below the jaw and behind the chin; preserve all facial vertices and
// expression deltas. No third-party geometry is copied into the character.
function fairNeckJoin(mesh, geometry, root, skull) {
  if (!/anatomical_(face|head)/i.test(mesh.name) || !mesh.morphTargetDictionary) return;
  const male = /Mark|Kevin/i.test(mesh.name);
  const positions = geometry.attributes.position;
  const localToActor = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const actorToLocal = localToActor.clone().invert();
  const p = new THREE.Vector3();
  const centerZ = male ? 0.018 : 0.008; // Metres, glTF +Z forward.
  const changed = [];
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(localToActor);
    const blend = 1 - THREE.MathUtils.smoothstep(p.y, skull.y + (male ? 0.035 : 0.025), skull.y + (male ? 0.1 : 0.075));
    // The front of the jaw/chin remains the original likeness.
    const preserveChin = THREE.MathUtils.smoothstep(p.z - centerZ, male ? 0.055 : 0.035, male ? 0.085 : 0.065);
    const amount = blend * (1 - preserveChin);
    if (amount <= 0) continue;
    const angle = Math.atan2(p.x, p.z - centerZ);
    // A neck narrows above the collar, then flows into the jaw; it is not a
    // straight cylinder with the source shoulder mantle compressed at its top.
    const taper = THREE.MathUtils.smoothstep(p.y, skull.y - 0.055, skull.y + 0.055);
    const rx = male ? THREE.MathUtils.lerp(0.057, 0.046, taper) : 0.041;
    const rz = male ? THREE.MathUtils.lerp(0.052, 0.043, taper) : 0.039;
    const neckX = rx * Math.sin(angle),
      neckZ = centerZ + rz * Math.cos(angle);
    p.x = THREE.MathUtils.lerp(p.x, neckX, amount);
    p.z = THREE.MathUtils.lerp(p.z, neckZ, amount);
    p.applyMatrix4(actorToLocal);
    positions.setXYZ(i, p.x, p.y, p.z);
    changed.push([i, amount]);
  }
  if (!changed.length) return;
  const originalNormals = geometry.attributes.normal.clone();
  geometry.computeVertexNormals();
  const repairedNormals = geometry.attributes.normal;
  geometry.setAttribute("normal", originalNormals);
  // UV/material splits duplicate vertices in glTF. Average coincident normals
  // before writing them back, otherwise the repaired band becomes faceted.
  const normalGroups = new Map();
  const keyAt = (i) =>
    `${Math.round(positions.getX(i) * 1e6)},${Math.round(positions.getY(i) * 1e6)},${Math.round(positions.getZ(i) * 1e6)}`;
  for (let i = 0; i < positions.count; i++) {
    const key = keyAt(i);
    const n = normalGroups.get(key) || new THREE.Vector3();
    n.x += repairedNormals.getX(i);
    n.y += repairedNormals.getY(i);
    n.z += repairedNormals.getZ(i);
    normalGroups.set(key, n);
  }
  const n = new THREE.Vector3();
  for (const [i, amount] of changed) {
    n.fromBufferAttribute(originalNormals, i)
      .lerp(normalGroups.get(keyAt(i)).clone().normalize(), amount)
      .normalize();
    originalNormals.setXYZ(i, n.x, n.y, n.z);
  }
  mesh.userData.neckJoinFaired = changed.length;
}

// The separate torso and face use identical neck radii. Give their overlap the
// same surface normal, and tuck the hidden torso tip inside the facial surface
// so coincident triangles do not leave a bright ring during head turns.
function finishNeckSurface(mesh, geometry, root, skull) {
  const female = /Lori|Barbara/i.test(mesh.name);
  if (!female) return;
  const positions = geometry.attributes.position,
    normals = geometry.attributes.normal;
  const toActor = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const normalToActor = new THREE.Matrix3().getNormalMatrix(toActor);
  const normalToLocal = normalToActor.clone().invert();
  const toLocal = toActor.clone().invert();
  const p = new THREE.Vector3(),
    n = new THREE.Vector3(),
    radial = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(toActor);
    if (Math.abs(p.x) > 0.06 || Math.abs(p.z - 0.008) > 0.055) continue;
    const blend =
      THREE.MathUtils.smoothstep(p.y, skull.y - 0.055, skull.y - 0.025) *
      (1 - THREE.MathUtils.smoothstep(p.y, skull.y + 0.015, skull.y + 0.05));
    if (blend <= 0) continue;
    radial.set(p.x / 0.041 ** 2, 0, (p.z - 0.008) / 0.039 ** 2).normalize();
    n.fromBufferAttribute(normals, i).applyMatrix3(normalToActor).normalize();
    n.lerp(radial, blend).normalize().applyMatrix3(normalToLocal).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
    if (!mesh.morphTargetDictionary) {
      const tuck = 0.001 * THREE.MathUtils.smoothstep(p.y, skull.y - 0.025, skull.y - 0.012);
      p.addScaledVector(radial, -tuck).applyMatrix4(toLocal);
      positions.setXYZ(i, p.x, p.y, p.z);
    }
  }
}

// The authored faces and torso necks overlap, but their original weights were
// assigned independently. Use the same bind-space blend on every skin surface
// at the join, so a head turn cannot peel one surface away from the other.
// Facial geometry, expression deltas, bone positions and inverse binds stay intact.
export function alignNeckWeights(model, root, findBone) {
  const neck = findBone(model, "neck"),
    head = findBone(model, "head"),
    chest = findBone(model, "chest");
  if (!neck || !head || !chest) return;
  root.updateMatrixWorld(true);
  const base = root.worldToLocal(neck.getWorldPosition(new THREE.Vector3()));
  const skull = root.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
  const length = skull.y - base.y;
  if (length < 0.04 || length > 0.18) return;
  const upper = skull.y + 0.035;
  const p = new THREE.Vector3();
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || mesh.userData.neckWeightsAligned) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // Clothes, pearls, hair and rigid facial features retain their authored rig.
    if (!materials.every((material) => /skin|anatomy/i.test(material.name) && !/crease/i.test(material.name))) return;
    const bones = mesh.skeleton.bones;
    const ids = [bones.indexOf(chest), bones.indexOf(neck), bones.indexOf(head)];
    if (ids.some((id) => id < 0)) return;
    const geometry = mesh.geometry.clone(); // Loaded skins share geometry across actors.
    fairNeckJoin(mesh, geometry, root, skull);
    finishNeckSurface(mesh, geometry, root, skull);
    const positions = geometry.attributes.position,
      weights = geometry.attributes.skinWeight,
      indices = geometry.attributes.skinIndex;
    let changed = 0;
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      root.worldToLocal(p);
      if (p.y < base.y || p.y > upper || Math.abs(p.x - base.x) > 0.1 || Math.abs(p.z - base.z) > 0.11) continue;
      const headWeight = THREE.MathUtils.smoothstep(p.y, base.y + length * 0.6, upper);
      const neckWeight = (1 - headWeight) * THREE.MathUtils.smoothstep(p.y, base.y, base.y + length * 0.6);
      indices.setXYZW(i, ids[0], ids[1], ids[2], 0);
      weights.setXYZW(i, 1 - headWeight - neckWeight, neckWeight, headWeight, 0);
      changed++;
    }
    if (changed) {
      mesh.geometry = geometry;
      mesh.userData.neckWeightsAligned = changed;
      mesh.userData.neckHeadY = skull.y;
    } else geometry.dispose();
  });
}

// The imported study cages use an elongated front-to-back head and the Mark,
// Lori and Barbara basis already contains an open smile. Fit their proportions
// in bind space, including hair, teeth, tongue and the corresponding morphs.
// All distances are metres in the studio's +Z-forward convention.
const headFit = {
  mark: {
    low: 1.468,
    high: 1.592,
    lip: 1.586,
    sink: 0.033,
    back: 0.024,
    depth: 0.85,
    chin: 0.013,
    neck: [1.48, 1.555, 0.057, 0.05],
    smileBias: 0.8,
  },
  barbara: {
    low: 1.402,
    high: 1.535,
    lip: 1.548,
    sink: 0.039,
    back: 0.022,
    depth: 0.86,
    chin: 0.003,
    neck: [1.426, 1.494, 0.041, 0.039],
    smileBias: 1.15,
  },
  lori: {
    low: 1.406,
    high: 1.534,
    lip: 1.548,
    sink: 0.025,
    back: 0.017,
    depth: 0.89,
    chin: 0.002,
    neck: [1.426, 1.494, 0.041, 0.039],
    smileBias: 1.12,
  },
  kevin: { low: 1.486, high: 1.557, lip: 1.565, sink: 0.005, back: 0.005, depth: 0.96, chin: 0.002, smileBias: 0 },
};

function fitPoint(out, x, y, z, fit, isTooth, skinSurface) {
  const crown = THREE.MathUtils.smoothstep(y, fit.low, fit.high);
  const front = THREE.MathUtils.smoothstep(z, 0.055, 0.11);
  const jaw = Math.exp(-(((y - fit.lip + 0.02) / 0.02) ** 2));
  const cheek = Math.exp(-(((y - fit.lip) / 0.041) ** 2));
  const strength = fit.smileBias > 0 ? 1 : 0.25;
  const lip = Math.exp(-(((y - fit.lip) / 0.014) ** 2));
  const chinPad = THREE.MathUtils.smoothstep(z, 0.06, 0.145) * jaw;
  out.set(
    x * (1 - 0.042 * cheek * front * strength),
    y - crown * fit.sink - chinPad * fit.chin,
    z - crown * (fit.back + (1 - fit.depth) * (z - 0.025)) - 0.007 * lip * front * strength - (isTooth ? 0.0038 : 0),
  );
  if (skinSurface && fit.neck && y < fit.neck[1] + 0.074) {
    const [base, jawline, rx, rz] = fit.neck;
    // Reconstruct the soft tissue silhouette below the mandible. Source
    // mantle vertices had been collapsed to a constant cylinder, yielding a
    // lip on the back of the neck and a sharp right angle at the throat.
    const center = fit === headFit.mark ? 0.015 : 0.008;
    const azimuth = Math.atan2(x, z - center);
    const forward = Math.max(0, Math.cos(azimuth));
    const blend =
      THREE.MathUtils.smoothstep(y, base - 0.015, base + 0.012) *
      (1 - THREE.MathUtils.smoothstep(y, jawline - 0.004 - forward * 0.018, jawline + 0.073 - forward * 0.056));
    const height = THREE.MathUtils.smoothstep(y, base, jawline + 0.045);
    const waisting = Math.sin(Math.PI * height);
    const xRadius = rx * (1 - 0.09 * waisting + 0.13 * height * height);
    const zRadius = rz * (1 - 0.025 * waisting + 0.36 * height * height);
    const midline = center + 0.01 * height;
    out.x = THREE.MathUtils.lerp(out.x, xRadius * Math.sin(azimuth), blend);
    out.z = THREE.MathUtils.lerp(out.z, midline + zRadius * Math.cos(azimuth), blend);
  }
  return out;
}

export function fitRiggedFace(model) {
  let face, skinBody;
  model.traverse((node) => {
    if (node.isSkinnedMesh && /peach_skin$/i.test(node.name)) skinBody = node;
    if (node.isMesh && /anatomical_(face|head)/i.test(node.name)) face = node;
  });
  if (!face || face.userData.profileFitted) return;
  const fit = Object.entries(headFit).find(([name]) => face.name.toLowerCase().includes(name))?.[1];
  if (!fit) return;
  const out = new THREE.Vector3(),
    base = new THREE.Vector3(),
    delta = new THREE.Vector3();
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || mesh.userData.profileFitted) return;
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    // Joined hair meshes can include long locks below the jaw. Most remaining
    // face pieces are rigid to the head and sit entirely above the neckline.
    const namedHeadPart =
      /hair|brow|teeth|tongue|eye|lash|pupil|iris|temple|earring|liner|mouth|crease|pixie|pearl|brushed_gold/i.test(mesh.name);
    const skinJoin = mesh.userData.neckWeightsAligned && mesh !== face;
    if (mesh !== face && !namedHeadPart && !skinJoin) return;
    if (bounds.max.y < fit.low) return;
    const working = mesh.userData.neckWeightsAligned ? geometry : geometry.clone();
    mesh.geometry = working;
    const positions = working.attributes.position;
    const shapes = working.morphAttributes.position || [];
    const smile = shapes[mesh.morphTargetDictionary?.smile];
    const opening = shapes[mesh.morphTargetDictionary?.mouthOpen];
    const teeth = /teeth/i.test(mesh.name);
    if (teeth) {
      // Enamel sits in the shadow of the lips, even under the front fill light.
      mesh.material = mesh.material.clone();
      mesh.material.color.multiplyScalar(0.43);
    }
    const data = working.attributes.normal;
    const alongX = new THREE.Vector3(),
      alongY = new THREE.Vector3(),
      alongZ = new THREE.Vector3();
    const nx = new THREE.Vector3(),
      ny = new THREE.Vector3(),
      nz = new THREE.Vector3(),
      normal = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      let x = positions.getX(i),
        y = positions.getY(i),
        z = positions.getZ(i);
      if (y < fit.low || (/pearl|brushed_gold/i.test(mesh.name) && y < 1.51) || (skinJoin && Math.abs(x) > 0.11)) continue;
      if (smile && opening && fit.smileBias) {
        // Undo the retraction in the source Basis. Only the oral region needs
        // closing: eye expression and aged cheek pigmentation remain intact.
        const facial =
          THREE.MathUtils.smoothstep(z, 0.065, 0.117) * (1 - THREE.MathUtils.smoothstep(Math.abs(y - fit.lip), 0.025, 0.061));
        const amount = fit.smileBias * facial;
        x -= amount * (smile.getX(i) + 0.12 * opening.getX(i));
        y -= amount * (smile.getY(i) + 0.12 * opening.getY(i));
        z -= amount * (smile.getZ(i) + 0.12 * opening.getZ(i));
      }
      fitPoint(base, x, y, z, fit, teeth, mesh === face || skinJoin);
      // Transform the authored normal via the local deformation gradient.
      // Unlike recomputing triangles, this preserves smoothing across UV seams.
      if (data && (mesh === face || skinJoin)) {
        const epsilon = 0.00012;
        fitPoint(alongX, x + epsilon, y, z, fit, teeth, mesh === face || skinJoin).sub(base);
        fitPoint(alongY, x, y + epsilon, z, fit, teeth, mesh === face || skinJoin).sub(base);
        fitPoint(alongZ, x, y, z + epsilon, fit, teeth, mesh === face || skinJoin).sub(base);
        normal.fromBufferAttribute(data, i);
        nx.crossVectors(alongY, alongZ).multiplyScalar(normal.x);
        ny.crossVectors(alongZ, alongX).multiplyScalar(normal.y);
        nz.crossVectors(alongX, alongY).multiplyScalar(normal.z);
        normal.copy(nx).add(ny).add(nz).normalize();
        data.setXYZ(i, normal.x, normal.y, normal.z);
      }
      for (const shape of shapes) {
        delta.fromBufferAttribute(shape, i);
        if (delta.lengthSq() < 1e-15) continue;
        fitPoint(out, x + delta.x, y + delta.y, z + delta.z, fit, teeth, mesh === face || skinJoin).sub(base);
        shape.setXYZ(i, out.x, out.y, out.z);
      }
      if (mesh === face && opening) {
        // Draw the corners inward on an open vowel. The original opening
        // target stretches the lips sideways into a fixed toothy grin.
        const lips = THREE.MathUtils.smoothstep(z, 0.104, 0.13)
          * Math.exp(-((x / 0.041) ** 2) - ((y - fit.lip) / 0.019) ** 2);
        opening.setX(i, opening.getX(i) - 0.53 * lips * x);
        opening.setZ(i, opening.getZ(i) + 0.005 * lips);
      }
      if (teeth && fit.smileBias) {
        base.y += /lower/i.test(mesh.name) ? -0.001 : 0.0017;
      }
      if (/mouth_interior/i.test(mesh.name)) {
        base.y = fit.lip - fit.sink + (base.y - (fit.lip - fit.sink)) * 0.54;
        base.z -= 0.007;
      }
      positions.setXYZ(i, base.x, base.y, base.z);
    }
    if (mesh === face) relaxThroat(working, fit);
    positions.needsUpdate = true;
    working.computeBoundingBox();
    working.computeBoundingSphere();
    mesh.userData.profileFitted = true;
  });
  continuousNeck(face, skinBody, fit);
}

// Relax the original under-jaw rings after fitting. Several cage rows were
// folded onto the same cylindrical band during export. Treat UV splits as
// one surface vertex so neither the fairing nor the shading opens a seam.
function relaxThroat(geometry, fit) {
  if (!fit.neck) return;
  const position = geometry.attributes.position,
    normals = geometry.attributes.normal;
  const unique = [],
    vertices = new Map(),
    remap = new Uint32Array(position.count);
  const p = new THREE.Vector3();
  const low = fit.neck[0] - 0.012;
  const high = fit.lip - fit.sink - 0.008;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const key = [p.x, p.y, p.z].map((v) => Math.round(v * 1e6)).join(",");
    if (!vertices.has(key)) {
      vertices.set(key, unique.length);
      const jaw = high + 0.019 * (1 - THREE.MathUtils.smoothstep(p.z, 0.01, 0.091));
      const weight =
        THREE.MathUtils.smoothstep(p.y, low, low + 0.018) * (1 - THREE.MathUtils.smoothstep(p.y, jaw - 0.014, jaw + 0.008));
      unique.push({ p: p.clone(), neighbors: new Set(), delta: new THREE.Vector3(), normal: new THREE.Vector3(), weight });
    }
    remap[i] = vertices.get(key);
  }
  const indices = geometry.index?.array;
  if (!indices) return;
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]],
      b = remap[indices[i + 1]],
      c = remap[indices[i + 2]];
    unique[a].neighbors.add(b).add(c);
    unique[b].neighbors.add(a).add(c);
    unique[c].neighbors.add(a).add(b);
  }
  const throat = unique.filter((node) => node.weight > 0 && node.neighbors.size);
  for (let pass = 0; pass < 22; pass++) {
    for (const node of throat) {
      node.delta.set(0, 0, 0);
      for (const j of node.neighbors) node.delta.add(unique[j].p);
      node.delta
        .divideScalar(node.neighbors.size)
        .sub(node.p)
        .multiplyScalar(0.52 * node.weight);
    }
    for (const node of throat) node.p.add(node.delta);
  }
  const ab = new THREE.Vector3(),
    ac = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const a = unique[remap[indices[i]]],
      b = unique[remap[indices[i + 1]]],
      c = unique[remap[indices[i + 2]]];
    n.crossVectors(ab.subVectors(b.p, a.p), ac.subVectors(c.p, a.p));
    a.normal.add(n);
    b.normal.add(n);
    c.normal.add(n);
  }
  throat.forEach((node) => node.normal.normalize());
  for (let i = 0; i < position.count; i++) {
    const { p, normal, weight } = unique[remap[i]];
    if (weight <= 0) continue;
    position.setXYZ(i, p.x, p.y, p.z);
    n.fromBufferAttribute(normals, i).lerp(normal, weight).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
}

// Cut along existing mesh edges. Each boundary carries the exact skin weights
// of its neighbour, so there is no double surface to open up during head turns.
function collarBoundary(mesh, height, keepTop) {
  const g = mesh.geometry,
    pos = g.attributes.position,
    ix = g.index;
  if (!ix) return null;
  const kept = [],
    border = new Map();
  const intersections = new Map();
  const extra = [];
  let nextVertex = pos.count;
  const above = (i) => (keepTop ? pos.getY(i) >= height : pos.getY(i) <= height);
  function crossing(a, b) {
    const id = a < b ? a + ":" + b : b + ":" + a;
    if (intersections.has(id)) return intersections.get(id);
    const t = (height - pos.getY(a)) / (pos.getY(b) - pos.getY(a));
    const i = nextVertex++;
    intersections.set(id, i);
    const x = THREE.MathUtils.lerp(pos.getX(a), pos.getX(b), t),
      z = THREE.MathUtils.lerp(pos.getZ(a), pos.getZ(b), t);
    border.set(Math.round(x * 1e7) + ":" + Math.round(z * 1e7), i);
    extra.push({ a, b, t });
    return i;
  }
  for (let k = 0; k < ix.count; k += 3) {
    const a = ix.getX(k),
      b = ix.getX(k + 1),
      c = ix.getX(k + 2);
    const keepA = above(a),
      keepB = above(b),
      keepC = above(c);
    if (keepA && keepB && keepC) {
      kept.push(a, b, c);
      continue;
    }
    if (!keepA && !keepB && !keepC) continue;
    const polygon = [];
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (above(from)) polygon.push(from);
      if (above(from) !== above(to)) polygon.push(crossing(from, to));
    }
    for (let i = 1; i < polygon.length - 1; i++) kept.push(polygon[0], polygon[i], polygon[i + 1]);
  }
  if (border.size < 8) return null;
  const skinIndex = g.attributes.skinIndex,
    skinWeight = g.attributes.skinWeight;
  const newWeights = extra.map(({ a, b, t }) => {
    const sum = new Map();
    for (const [v, part] of [
      [a, 1 - t],
      [b, t],
    ])
      for (let k = 0; k < 4; k++) {
        const bone = skinIndex.getComponent(v, k);
        sum.set(bone, (sum.get(bone) || 0) + part * skinWeight.getComponent(v, k));
      }
    const selected = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = selected.reduce((sum, v) => sum + v[1], 0);
    while (selected.length < 4) selected.push([0, 0]);
    return selected.map(([i, w]) => [i, w / total]);
  });
  function extend(name, source) {
    const dst = new THREE.BufferAttribute(
      new source.array.constructor(nextVertex * source.itemSize),
      source.itemSize,
      source.normalized,
    );
    dst.array.set(source.array);
    extra.forEach(({ a, b, t }, j) => {
      const i = pos.count + j;
      for (let k = 0; k < source.itemSize; k++) {
        const value =
          name === "skinIndex"
            ? newWeights[j][k][0]
            : name === "skinWeight"
              ? newWeights[j][k][1]
              : THREE.MathUtils.lerp(source.getComponent(a, k), source.getComponent(b, k), t);
        dst.setComponent(i, k, value);
      }
    });
    return dst;
  }
  for (const [name, attr] of Object.entries(g.attributes)) g.setAttribute(name, extend(name, attr));
  for (const [name, attrs] of Object.entries(g.morphAttributes))
    g.morphAttributes[name] = attrs.map((attr) => extend(name, attr));
  const points = [...border.values()]
    .map((i) => {
      const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i);
      return { i, p, angle: (Math.atan2(p.x, p.z - 0.008) + Math.PI * 2) % (Math.PI * 2) };
    })
    .sort((a, b) => a.angle - b.angle);
  return { points, kept, mesh };
}

function continuousNeck(face, body, fit) {
  if (!body || ![headFit.barbara, headFit.lori].includes(fit)) return;
  const lower = collarBoundary(body, 1.405, false);
  // Preserve the chin, cheeks and back of the skull. Both boundaries are in
  // the smooth portion below the jaw, clear of the mouth and its morphs.
  const jawFloor = fit === headFit.barbara ? 1.468 : 1.48;
  const upper = collarBoundary(face, jawFloor, true);
  if (!lower || !upper) return;
  // A facial blendshape must not tear its sewn boundary. Ease any residual
  // cage displacement into the cervical skinning 12 mm below the chin.
  const facePositions = face.geometry.attributes.position;
  for (const delta of face.geometry.morphAttributes.position) {
    for (let i = 0; i < delta.count; i++) {
      const amount = THREE.MathUtils.smoothstep(facePositions.getY(i), jawFloor + 0.0001, jawFloor + 0.012);
      if (amount < 1) delta.setXYZ(i, delta.getX(i) * amount, delta.getY(i) * amount, delta.getZ(i) * amount);
    }
  }
  const points = [],
    weights = [],
    boneIds = [],
    triangles = [];
  function boundaryWeights(mesh, i) {
    const g = mesh.geometry.attributes;
    return Array.from({ length: 4 }, (_, k) => [g.skinIndex.getComponent(i, k), g.skinWeight.getComponent(i, k)]);
  }
  function mixWeights(a, b, t) {
    const sum = new Map();
    for (const [items, part] of [
      [a, 1 - t],
      [b, t],
    ])
      for (const [id, w] of items) sum.set(id, (sum.get(id) || 0) + part * w);
    const result = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = result.reduce((sum, [, w]) => sum + w, 0);
    while (result.length < 4) result.push([0, 0]);
    return result.map(([i, w]) => [i, w / total]);
  }
  function add(p, influences, angle) {
    const i = points.length / 3;
    points.push(p.x, p.y, p.z);
    for (const [id, w] of influences) {
      boneIds.push(id);
      weights.push(w);
    }
    return { i, angle };
  }
  function sample(boundary, angle) {
    const ring = boundary.points;
    const next = ring.findIndex((point) => point.angle > angle);
    const j = next < 0 ? 0 : next,
      k = (j + ring.length - 1) % ring.length;
    const a = ring[k],
      b = ring[j];
    let end = b.angle,
      start = a.angle,
      u = angle;
    if (j === 0) end += Math.PI * 2;
    if (u < start) u += Math.PI * 2;
    const t = (u - start) / Math.max(0.000001, end - start);
    return {
      p: a.p.clone().lerp(b.p, t),
      weights: mixWeights(boundaryWeights(boundary.mesh, a.i), boundaryWeights(boundary.mesh, b.i), t),
    };
  }
  const lowerVertices = lower.points.map(({ p, i, angle }) => add(p, boundaryWeights(body, i), angle));
  const rings = [lowerVertices];
  for (let row = 1; row < 15; row++) {
    const t = row / 15,
      ring = [];
    for (let col = 0; col < 64; col++) {
      const angle = (col * Math.PI * 2) / 64;
      const lowSample = sample(lower, angle),
        highSample = sample(upper, angle);
      const l = lowSample.p,
        h = highSample.p;
      const mid = new THREE.Vector3(0.041 * Math.sin(angle), THREE.MathUtils.lerp(l.y, h.y, t), 0.008 + 0.04 * Math.cos(angle));
      // Flow into the clavicles at the lower end and the floor of the jaw at
      // the upper end. Small asymmetric slopes avoid a parallel-sided tube.
      const lowerMix = (1 - t) ** 3.4,
        upperMix = t ** 2.4;
      const p = mid.clone();
      p.x += lowerMix * (l.x - mid.x) + upperMix * (h.x - mid.x);
      p.z += lowerMix * (l.z - mid.z) + upperMix * (h.z - mid.z);
      ring.push(add(p, mixWeights(lowSample.weights, highSample.weights, t * t * (3 - 2 * t)), angle));
    }
    rings.push(ring);
  }
  rings.push(upper.points.map(({ p, i, angle }) => add(p, boundaryWeights(face, i), angle)));
  // Zipper the unique authored boundary vertices to the uniform interior.
  for (let row = 0; row < rings.length - 1; row++) {
    const a = rings[row],
      b = rings[row + 1];
    let ai = 0,
      bi = 0;
    while (ai < a.length || bi < b.length) {
      const nextA = ai < a.length ? a[(ai + 1) % a.length].angle + (ai + 1 === a.length ? Math.PI * 2 : 0) : Infinity;
      const nextB = bi < b.length ? b[(bi + 1) % b.length].angle + (bi + 1 === b.length ? Math.PI * 2 : 0) : Infinity;
      const av = a[ai % a.length].i,
        bv = b[bi % b.length].i;
      if (nextA <= nextB) {
        triangles.push(av, a[(ai + 1) % a.length].i, bv);
        ai++;
      } else {
        triangles.push(av, b[(bi + 1) % b.length].i, bv);
        bi++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(boneIds, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  g.setIndex(triangles);
  g.computeVertexNormals();
  for (const [boundary, ring] of [
    [lower, rings[0]],
    [upper, rings.at(-1)],
  ]) {
    // Match the normals on both sides of the seam.
    const norm = boundary.mesh.geometry.attributes.normal;
    const tubeN = g.attributes.normal,
      n = new THREE.Vector3(),
      combined = new THREE.Vector3();
    for (let j = 0; j < ring.length; j++) {
      const i = ring[j].i,
        source = boundary.points[j].i;
      combined.fromBufferAttribute(norm, source).add(n.fromBufferAttribute(tubeN, i)).normalize();
      tubeN.setXYZ(i, combined.x, combined.y, combined.z);
      norm.setXYZ(source, combined.x, combined.y, combined.z);
    }
    boundary.mesh.geometry.setIndex(boundary.kept);
  }
  const neck = new THREE.SkinnedMesh(g, body.material);
  neck.name = "Joined_cervical_skin";
  neck.userData.neckWeightsAligned = true;
  neck.userData.profileFitted = true;
  neck.frustumCulled = false;
  neck.castShadow = neck.receiveShadow = true;
  body.parent.add(neck);
  neck.bind(body.skeleton, body.bindMatrix);
}

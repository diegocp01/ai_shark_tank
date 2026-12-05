import * as THREE from "three";
import { sculpt } from "./likeness.js";
import { dressHair } from "./swept-hair.js";

const smooth = THREE.MathUtils.smoothstep;
const falloff = (x, y) => Math.exp(-x * x - y * y);

// The two assets share the same facial cage. Dimensions here are millimetres
// about the eye line after the neck, jaw and lip alignment.
function faceShape(barbara, eye) {
  return (out, x, y, z) => {
    const front = smooth(z, 0.053, 0.098) * smooth(y - eye, -0.13, -0.107);
    if (!front) return out.set(x, y, z);
    const a = Math.abs(x * 1000);
    const h = (y - eye) * 1000;
    const orbit = falloff((a - 30) / 21, h / 14);
    const arch = falloff((a - 24) / 27, (h - 17) / 9);
    const cheek = falloff((a - 42) / 21, (h + 23) / 17);
    const hollow = falloff((a - 46) / 15, (h + 47) / 23);
    const nose = falloff(a / 16, (h + 33) / 21);
    const base = falloff(a / 12, (h + 42) / 9);
    const lip = falloff((a / 36) ** 2, (h + 59) / 14);
    const cupid = falloff((a - 5) / 9, (h + 58) / 6);
    const corner = falloff((a - 25) / 9, (h + 60) / 12);
    const chin = falloff(a / 41, (h + 89) / 21);
    const jaw = falloff((a - 41) / 18, (h + 68) / 21);
    const dx =
      (a - 28) * orbit * (barbara ? 0.12 : 0.19) +
      a * (lip * (barbara ? 0.31 : 0.25) + nose * (barbara ? 0.18 : 0.03) + 0.32 * base) +
      (barbara ? 1 : -2.7) * cheek +
      1.4 * hollow +
      (barbara ? 2.4 : -1.8) * jaw;
    const dy =
      (0.022 * (a - 29) - (barbara ? 0.11 : 0.24) * h) * orbit +
      (barbara ? 4.5 : 5.4) * arch +
      2.7 * cheek -
      (barbara ? 4.2 : 5) * nose -
      (barbara ? 4 : 5.5) * lip +
      (barbara ? 3.8 : 3.1) * corner +
      1.4 * cupid +
      (barbara ? 1.4 : 2.8) * falloff(a / 24, (h + 69) / 7) +
      1.3 * base -
      (barbara ? 11 : 16) * chin -
      (barbara ? 4.2 : 5.8) * jaw;
    const dz =
      (barbara ? 3.6 : 3) * cheek -
      (barbara ? 1.2 : 0.75) * falloff((a - 18 + (h + 41) * 0.56) / 3.6, (h + 52) / 15) +
      3 * hollow -
      (barbara ? 2.7 : 2) * nose +
      1.2 * base +
      (barbara ? 0.5 : 2) * lip +
      (barbara ? 1.2 : 2.5) * chin +
      jaw;
    return out.set(
      x + 0.001 * front * Math.sign(x) * smooth(a, 0, 6) * dx,
      y + 0.001 * front * dy,
      z + 0.001 * front * dz,
    );
  };
}

function makeup(barbara, eye) {
  return (c, x, y, z) => {
    if (z < 0.062) return;
    const a = Math.abs(x * 1000),
      h = (y - eye) * 1000;
    const blush = falloff((a - 47) / 19, (h + 27) / 18);
    const socket = falloff((a - 34) / 19, (h - 5) / 9);
    const outer = falloff((a - 42) / 8, (h - 1) / 5);
    const lash = falloff((a - 31) / 14, (h + 3) / 2.5);
    const pigment = 0.46 * socket + 0.42 * outer + 0.84 * lash;
    // The source pigment already delineates the vermilion border.
    const lip = h < -40 ? smooth(c.r / c.g, 1.99, barbara ? 2.96 : 2.42) : 0;
    c.multiplyScalar(1 - Math.min(0.91, pigment));
    c.r *= 1 - (barbara ? 0.46 : 0.31) * lip;
    c.g *= 1 - 0.09 * blush - (barbara ? 0.63 : 0.44) * lip;
    c.b *= 1 - 0.08 * blush - (barbara ? 0.47 : 0.25) * lip;
  };
}

function paintEye(mesh, barbara, warp) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const pupil = /pupil/.test(mesh.name);
  const ring = /limbal/.test(mesh.name);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  const color = new THREE.Color();
  const white = new THREE.Color(2.2, 2.3, 2.3);
  const base = new THREE.Color(pupil ? 0x130e10 : ring ? 0x2a2726 : barbara ? 0x687e85 : 0x684332);
  const points = new THREE.Vector3();
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    points.fromBufferAttribute(pos, i);
    center.x += Math.abs(points.x);
    center.y += points.y;
  }
  center.divideScalar(pos.count);
  // Let the pupil and iris keep their roundness as the lids change shape.
  const fit = (out, x, y, z) => {
    const mid = Math.sign(x) * center.x;
    warp(out, mid, center.y, z);
    const radius = pupil ? 1.4 : 1;
    out.x += (x - mid) * radius * (barbara ? 0.85 : 0.94);
    out.y += (y - center.y) * radius * (barbara ? 1.09 : 0.94);
    return out;
  };
  for (let i = 0; i < pos.count; i++) {
    points.fromBufferAttribute(pos, i);
    const x = (points.x - Math.sign(points.x) * center.x) * 1000;
    const y = (points.y - center.y) * 1000;
    const fleck = Math.sin(21 * Math.atan2(y, x) + Math.hypot(x, y));
    const light = 0.54 - y * 0.04 + 0.13 * fleck;
    color.copy(base).multiplyScalar(light);
    if (pupil) color.lerp(white, falloff((x + 1.28) / 0.61, (y - 1.04) / 0.42));
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  sculpt(mesh, fit);
  mesh.geometry.setAttribute("color", colors);
  mesh.material = mesh.material.clone();
  mesh.material.color.set(0xffffff);
  mesh.material.vertexColors = true;
}

export function fitWomen(model, root, findBone) {
  let face;
  const parts = [],
    hair = [];
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    if (/^(Barbara|Lori).*anatomical_face/.test(mesh.name)) face = mesh;
    if (/brow|lashes|liner|eyes|iris|teeth|anatomical_face|Joined_cervical_skin/i.test(mesh.name)) parts.push(mesh);
    if (/pixie|hair/i.test(mesh.name)) hair.push(mesh);
  });
  if (!face) return;
  const barbara = face.name.startsWith("Barbara");
  const eye = barbara ? 1.57 : 1.584;
  const warp = faceShape(barbara, eye);
  for (const mesh of parts) {
    if (/iris|pupil/.test(mesh.name)) paintEye(mesh, barbara, warp);
    else sculpt(mesh, warp, mesh === face ? makeup(barbara, eye) : null);
    if (/natural_enamel/i.test(mesh.name)) {
      const { position, normal } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i);
        position.setX(i, x + 0.00023 * normal.getX(i));
        position.setY(i, position.getY(i) - 0.003 - 0.0011 * smooth(Math.abs(x), 0.01, 0.023));
      }
      mesh.material.color.multiplyScalar(1.8);
    }
    if (/warm_ivory/.test(mesh.name)) {
      mesh.material = mesh.material.clone();
      mesh.material.color.multiplyScalar(0.48);
    }
    if (/Brow_base|Upper_liner/.test(mesh.name)) {
      const p = mesh.geometry.attributes.position,
        n = mesh.geometry.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const width = /liner/.test(mesh.name)
          ? 0.001 * smooth(Math.abs(p.getX(i)), 0.017, 0.037)
          : (barbara ? 0.0007 : 0.00115) * (1 - smooth(Math.abs(p.getX(i)), 0.032, 0.058));
        p.setY(i, p.getY(i) + width * n.getY(i));
        p.setZ(i, p.getZ(i) + 0.3 * width);
      }
    }
    const morphs = mesh.geometry.morphAttributes.position;
    if (!morphs) continue;
    const smile = morphs[mesh.morphTargetDictionary.smile];
    const opening = morphs[mesh.morphTargetDictionary.mouthOpen];
    if (!smile || !opening) continue;
    // Both sitters have a wide, open smile. Preserve a closed lip at rest.
    for (let i = 0; i < smile.array.length; i++) {
      smile.array[i] = smile.array[i] * (barbara ? 2.65 : 2.45) + opening.array[i] * 0.4;
    }
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < 0.056 || p.getY(i) < eye - 0.09) continue;
      const a = Math.abs(p.getX(i) * 1000),
        h = (p.getY(i) - eye) * 1000;
      const cheek = falloff((a - 38) / 25, (h + 16) / 13);
      const corner = falloff((a - 28) / 15, (h + 62) / 15);
      const center = falloff(a / 16, (h + 62) / 11);
      smile.setY(i, smile.getY(i) + 0.008 * cheek + 0.007 * corner + 0.006 * center);
      smile.setZ(i, smile.getZ(i) + 0.004 * cheek);
    }
  }
  const head = findBone(model, "head");
  // The mouth cavity has the same brightly lit skin as the exterior. Recess
  // a dark palate behind the dental arch, in rest space of the head bone.
  const palate = new THREE.SphereGeometry(1, 24, 12);
  palate.scale(0.041, 0.026, 0.012);
  palate.translate(0, eye - 0.069, barbara ? 0.073 : 0.082);
  palate.applyMatrix4(face.skeleton.boneInverses[face.skeleton.bones.indexOf(head)]);
  head.add(new THREE.Mesh(palate, new THREE.MeshBasicMaterial({ color: 0x301115 })));
  dressHair(face, hair, barbara, eye, head, findBone(model, "chest"));
}

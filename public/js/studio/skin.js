// Drives a rigged GLB character (Blender armature with the bone names below)
// from the procedural joint rig in character.js. The procedural joints stay
// invisible and keep doing all the animation (poses, walking, gestures, gaze);
// every frame each bone copies its joint's orientation. Because the Blender rest
// pose stands with arms slightly out, each limb gets a rest correction so that
// "joint at zero" means the limb hangs straight down, as it does procedurally.

import * as THREE from "three";
import { alignNeckWeights, fitRiggedFace } from "./rigged-face.js";
import { fitTailoring } from "./rigged-tailoring.js";
import { fitRiggedGrip } from "./rigged-grip.js";
import { createHandshakeSolver } from "./performance.js";
import { fitMen } from "./likeness-men.js";
import { fitWomen } from "./likeness-women.js";
import { fitComplexion } from "./complexion.js";

// Bone -> procedural joint. Bones that share a joint keep their rest offset.
const BONE_TO_JOINT = {
  pelvis: "pelvis",
  spine: "spine",
  chest: "spine",
  neck: "neck",
  head: "head",
  jaw: "head",
  "upperarm.L": "shoulderL",
  "forearm.L": "elbowL",
  "hand.L": "handL",
  "upperarm.R": "shoulderR",
  "forearm.R": "elbowR",
  "hand.R": "handR",
  "thigh.L": "hipL",
  "shin.L": "kneeL",
  "foot.L": "footL",
  "thigh.R": "hipR",
  "shin.R": "kneeR",
  "foot.R": "footR",
};

// Limb bones that should hang straight down when their joint is at rest,
// with the child bone that marks the limb's far end.
const STRAIGHTEN = {
  "upperarm.L": "forearm.L",
  "forearm.L": "hand.L",
  "upperarm.R": "forearm.R",
  "forearm.R": "hand.R",
  "thigh.L": "shin.L",
  "shin.L": "foot.L",
  "thigh.R": "shin.R",
  "shin.R": "foot.R",
};
const INHERIT_CORRECTION = { "hand.L": "forearm.L", "hand.R": "forearm.R", "foot.L": "shin.L", "foot.R": "shin.R" };

const PROCEDURAL_STAND_PELVIS_Y = 0.93;
const DOWN = new THREE.Vector3(0, -1, 0);

function findBone(model, name) {
  let found = null;

  // Exporters turn "upperarm.L" into "upperarmL" or "upperarm_L"; accept all.
  const wanted = name.replace(/[._]/g, "").toLowerCase();
  model.traverse((node) => {
    if (!found && node.isBone && node.name.replace(/[._]/g, "").toLowerCase() === wanted) {
      found = node;
    }
  });
  return found;
}

export function hasRig(model) {
  return Boolean(findBone(model, "pelvis") && findBone(model, "head") && findBone(model, "upperarm.L"));
}

// Scale skin to the studio's tone, keeping the model's painted variation.
function matchSkinTone(model, tone, root) {
  const target = new THREE.Color(tone);
  root.updateMatrixWorld(true);
  const worldToRoot = root.matrixWorld.clone().invert();

  model.traverse((node) => {
    // Skin meshes: Kevin's "...Skin_|_<tone>" and "..._anatomical_head", Lori's
    // "..._anatomical_face" and "..._warm_peach_skin". Every Kevin part is prefixed
    // "Kevin_skin_", so match case-sensitively.
    if (!node.isMesh || !/Skin_\|_|anatomical_(head|face)|_skin$/.test(node.name)) {
      return;
    }

    // SkeletonUtils shares materials with the cached asset. Keep a local
    // pigment correction so a second bind can change tone without repainting.
    if (node.userData.skinPigment) {
      node.material.color.fromArray(node.userData.skinPigment).multiply(target);
      return;
    }
    node.material = node.material.clone();
    const colors = node.geometry.attributes.color;

    if (colors && node.material.vertexColors) {
      const average = new THREE.Color(0, 0, 0);

      for (let index = 0; index < colors.count; index += 1) {
        average.r += colors.getX(index) / colors.count;
        average.g += colors.getY(index) / colors.count;
        average.b += colors.getZ(index) / colors.count;
      }

      // Anchor the neck pigment to the body's tone. The face keeps its painted
      // variation, but an average over lips/eyes must not tint the neck seam.
      if (node.userData.neckWeightsAligned) {
        const positions = node.geometry.attributes.position;
        const point = new THREE.Vector3();
        const headY = node.userData.neckHeadY;
        const toRoot = new THREE.Matrix4().multiplyMatrices(worldToRoot, node.matrixWorld);
        for (let i = 0; i < colors.count; i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(toRoot);
          const amount = 1 - THREE.MathUtils.smoothstep(point.y, headY + 0.025, headY + 0.07);
          if (amount <= 0) continue;
          colors.setXYZ(i,
            THREE.MathUtils.lerp(colors.getX(i), average.r, amount),
            THREE.MathUtils.lerp(colors.getY(i), average.g, amount),
            THREE.MathUtils.lerp(colors.getZ(i), average.b, amount));
        }
      }
      node.userData.skinPigment = [1 / average.r, 1 / average.g, 1 / average.b];
    } else {
      node.userData.skinPigment = [1, 1, 1];
    }
    node.material.color.fromArray(node.userData.skinPigment).multiply(target);
  });
}

export function createRetarget(model, { root, joints, skinTone = null }) {
  alignNeckWeights(model, root, findBone);
  fitRiggedFace(model);
  if (skinTone) {
    matchSkinTone(model, skinTone, root);
  }

  const rootInverse = new THREE.Quaternion();
  const scratch = new THREE.Quaternion();
  const bones = [];

  root.updateMatrixWorld(true);
  rootInverse.copy(root.getWorldQuaternion(new THREE.Quaternion())).invert();

  for (const [name, jointName] of Object.entries(BONE_TO_JOINT)) {
    const bone = findBone(model, name);

    if (bone && joints[jointName]) {
      bones.push({ name, bone, joint: joints[jointName], restWorld: rootInverse.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())), correction: new THREE.Quaternion() });
    }
  }

  const byName = Object.fromEntries(bones.map((entry) => [entry.name, entry]));
  const head = new THREE.Vector3();
  const tail = new THREE.Vector3();

  for (const [name, childName] of Object.entries(STRAIGHTEN)) {
    const entry = byName[name];
    const child = byName[childName];

    if (entry && child) {
      entry.bone.getWorldPosition(head);
      child.bone.getWorldPosition(tail);
      const direction = tail.sub(head).applyQuaternion(rootInverse).normalize();
      entry.correction.setFromUnitVectors(direction, DOWN);
    }
  }

  for (const [name, parentName] of Object.entries(INHERIT_CORRECTION)) {
    if (byName[name] && byName[parentName]) {
      byName[name].correction.copy(byName[parentName].correction);
    }
  }

  // Parents before children, so each bone's parent orientation is final.
  const order = bones.slice().sort((a, b) => depth(a.bone) - depth(b.bone));
  const pelvis = byName.pelvis;
  const pelvisRest = pelvis ? root.worldToLocal(pelvis.bone.getWorldPosition(new THREE.Vector3())) : null;
  const pelvisTarget = new THREE.Vector3();
  // Cache per-bone world rotations for the frame. This runs on every visible
  // rig and avoids thousands of short-lived quaternion objects per second.
  const desired = new Map(order.map(({ bone }) => [bone, new THREE.Quaternion()]));
  const parentOrientation = new THREE.Quaternion();

  function depth(node) {
    let count = 0;

    for (let parent = node.parent; parent; parent = parent.parent) {
      count += 1;
    }

    return count;
  }

  const palmCorrection = fitRiggedGrip(model);
  const morphMeshes = [];
  model.traverse((node) => {
    // Full-strength fabric sheen from Blender reads as gray satin under the
    // studio's lights; keep a soft velvet edge in the fabric's own color.
    if (node.isMesh && node.material.sheen > 0.35) {
      node.material = node.material.clone();
      node.material.sheen = 0.35;
      node.material.sheenRoughness = Math.max(node.material.sheenRoughness ?? 0, 0.8);
      node.material.sheenColor?.copy(node.material.color).lerp(new THREE.Color(1, 1, 1), 0.08);
    }

    if (node.isMesh) {
      fitTailoring(node);
      node.castShadow = true;
      node.receiveShadow = true;
      node.frustumCulled = false;

      if (node.morphTargetDictionary) {
        morphMeshes.push(node);
      }
    }
  });

  if (!model.userData.likenessFitted) {
    fitMen(model, root, findBone);
    fitWomen(model, root, findBone);
    model.traverse(fitComplexion);
    model.userData.likenessFitted = true;
  }

  function setMorph(name, value) {
    for (const mesh of morphMeshes) {
      const index = mesh.morphTargetDictionary[name];

      if (index !== undefined) {
        mesh.morphTargetInfluences[index] = value;
      }
    }
  }

  const wrist = byName["hand.R"];
  const upper = byName["upperarm.R"], forearm = byName["forearm.R"];
  const handshakeSolve = wrist && forearm && upper ? createHandshakeSolver(
    root, upper.bone, forearm.bone, wrist.bone, (palmCorrection ?? wrist.correction).clone().multiply(wrist.restWorld)
  ) : null;

  let mouth = 0, eyelids = 0;
  const expression = { smile: 0, frown: 0, targetSmile: 0, targetFrown: 0 };

  return {
    setExpression(name) {
      expression.targetSmile = name === "smile" ? 1 : 0;
      expression.targetFrown = name === "frown" ? 1 : 0;
    },
    update({ time, dt, speaking, blinking, procPelvisY, gripPoint, reach, stageTime }) {
      root.updateMatrixWorld(true);
      rootInverse.copy(root.getWorldQuaternion(scratch)).invert();

      for (const entry of order) {
        const world = desired.get(entry.bone);
        entry.joint.getWorldQuaternion(world).premultiply(rootInverse).multiply(entry.correction).multiply(entry.restWorld);
        const parent = entry.bone.parent;
        if (desired.has(parent)) {
          parentOrientation.copy(desired.get(parent));
        } else {
          parent.getWorldQuaternion(parentOrientation).premultiply(rootInverse);
        }
        entry.bone.quaternion.copy(parentOrientation.invert().multiply(world));
      }

      if (pelvis) {
        // Sitting lowers the hips by as much as it lowers the procedural pelvis.
        pelvisTarget.copy(pelvisRest).setY(pelvisRest.y + procPelvisY - PROCEDURAL_STAND_PELVIS_Y);
        root.localToWorld(pelvisTarget);
        pelvis.bone.position.copy(pelvis.bone.parent.worldToLocal(pelvisTarget));
      }

      if (gripPoint && reach > 0.001) handshakeSolve?.(gripPoint, reach, stageTime);
      if (palmCorrection) setMorph("grip", THREE.MathUtils.smoothstep(reach ?? 0, .58, 1));

      // Let the lips meet between syllables. A smile already opens the
      // dental arch, so it needs less additional jaw travel during speech.
      const syllable = Math.abs(Math.sin(time * 10.5 + Math.sin(time * 3.3) * 1.4));
      const talk = speaking ? Math.max(0, syllable - 0.22) * (0.40 + 0.073 * Math.sin(time * 5.1)) : 0;
      mouth += (talk - mouth) * (1 - Math.exp(-dt * 32));
      eyelids += ((blinking ? 1 : 0) - eyelids) * (1 - Math.exp(-dt * (blinking ? 54 : 25)));
      setMorph("blink", eyelids);
      const blend = 1 - Math.exp(-dt * 4);
      expression.smile += (expression.targetSmile - expression.smile) * blend;
      expression.frown += (expression.targetFrown - expression.frown) * blend;
      setMorph("mouthOpen", mouth * (1 - 0.36 * expression.smile));
      setMorph("smile", expression.smile * 0.40);
      setMorph("frown", expression.frown * 0.48);
    },
  };
}

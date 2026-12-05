import * as THREE from "three";

// Foot trajectories are in metres relative to the actor. During stance the
// shoe travels backwards at the same speed as the root travels forwards.
const THIGH = 0.42;
const SHIN = 0.41;
const STRIDE = 1.22;
const STANCE = 0.58;
const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => value * value * (3 - 2 * value);

export function entranceAction(progress, style) {
  // Load through the knees, push off, tuck, then absorb the weight on landing.
  const air = clamp((progress - 0.42) / 0.14);
  const flight = style === 'hop' ? 4 * air * (1 - air) : 0;
  const dip = (start, width) => Math.sin(Math.PI * clamp((progress - start) / width)) ** 2;
  return {
    lift: flight * 0.18,
    tuck: flight * 0.065,
    crouch: style === 'hop' ? 0.073 * dip(0.35, 0.07) + 0.09 * dip(0.56, 0.075) : 0,
    greeting: style === 'wave' || style === 'hop' ? dip(0.64, 0.32) : 0,
  };
}

export function stridePose(distance, strength, action) {
  const phase = distance / STRIDE;
  const angle = phase * Math.PI * 2;
  const hips = 0.93 - (0.077 + 0.009 * Math.cos(2 * angle)) * strength - action.crouch;
  function leg(offset) {
    const cycle = (phase + offset) % 1;
    const swing = clamp((cycle - STANCE) / (1 - STANCE));
    const step = cycle < STANCE ? 0.5 - cycle / STANCE : smooth(swing) - 0.5;
    const arch = Math.sin(Math.PI * swing);
    const forward = step * STRIDE * STANCE * strength;
    const lift = 0.098 * arch ** 1.4 * strength + action.tuck;
    const down = hips - 0.04 - (0.057 + lift);
    const radius = Math.min(THIGH + SHIN, Math.hypot(forward, down));
    const knee = Math.acos(Math.max(-1, Math.min(1, (radius * radius - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN))));
    const thigh = -Math.atan2(forward, down) - Math.atan2(SHIN * Math.sin(knee), THIGH + SHIN * Math.cos(knee));
    const roll = -0.12 * Math.cos(2 * Math.PI * cycle) * strength;
    return { thigh, knee, ankle: roll - thigh - knee };
  }
  return {
    left: leg(0), right: leg(0.5), y: hips + action.lift,
    sway: Math.sin(angle) * strength,
    arm: Math.cos(angle) * 0.37 * strength,
  };
}

// Position both segments from measured joint distances. Each rig can have
// different arm lengths, while the palms still meet the same stage mark.
export function createHandshakeSolver(root, upper, forearm, wrist, wristRest) {
  const shoulder = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const axis = new THREE.Vector3(), pole = new THREE.Vector3();
  const wristGoal = new THREE.Vector3(), elbowGoal = new THREE.Vector3();
  const oldDirection = new THREE.Vector3(), newDirection = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), desired = new THREE.Quaternion();
  const parent = new THREE.Quaternion(), rootRotation = new THREE.Quaternion();
  const grip = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)));
  if (wristRest) grip.multiply(wristRest);

  function aim(node, child, goal, weight) {
    const origin = node.getWorldPosition(oldDirection);
    newDirection.copy(goal).sub(origin).normalize();
    child.getWorldPosition(hand);
    oldDirection.subVectors(hand, origin).normalize();
    rotation.setFromUnitVectors(oldDirection, newDirection);
    node.getWorldQuaternion(desired).premultiply(rotation);
    node.parent.getWorldQuaternion(parent).invert();
    node.quaternion.slerp(desired.premultiply(parent), weight);
  }

  return (contact, weight, time) => {
    root.getWorldQuaternion(rootRotation);
    upper.getWorldPosition(shoulder);
    forearm.getWorldPosition(elbow);
    wrist.getWorldPosition(hand);
    const upperLength = shoulder.distanceTo(elbow), lowerLength = elbow.distanceTo(hand);
    // The reference point is between the two palms, ahead of each wrist.
    wristGoal.set(-0.018, 0.003, -0.054).applyQuaternion(rootRotation).add(contact);
    wristGoal.y += Math.sin(time*7.6) * 0.017;
    axis.subVectors(wristGoal, shoulder);
    const distance = Math.min(axis.length(), upperLength + lowerLength - 0.00001);
    axis.normalize();
    const projection = (upperLength**2 - lowerLength**2 + distance**2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, upperLength**2 - projection**2));
    pole.set(-0.64, -1, -0.16).applyQuaternion(rootRotation);
    pole.addScaledVector(axis, -pole.dot(axis)).normalize();
    elbowGoal.copy(shoulder).addScaledVector(axis, projection).addScaledVector(pole, bend);
    aim(upper, forearm, elbowGoal, weight);
    aim(forearm, wrist, wristGoal, weight);
    desired.copy(rootRotation).multiply(grip);
    wrist.parent.getWorldQuaternion(parent).invert();
    wrist.quaternion.slerp(desired.premultiply(parent), weight);
  };
}

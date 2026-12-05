import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";

// Mark and Kevin share the two anatomical hands built in scripts/mark_body.py.
// Their rig stops at the wrist. Recover the right palm's axes from that build
// in glTF coordinates so its thumb faces up at contact and fingers can close.
export function fitRiggedGrip(model) {
  let hands;
  model.traverse(node => {
    if (node.isSkinnedMesh && node.material.name === "Skin | mature warm tone") hands = node;
  });
  if (!hands) return null;

  const wrist = new Vector3(-.282, .899, .048);
  const distal = new Vector3(-.04, -.997, .07).normalize();
  const across = new Vector3(-.43, .08, .90);
  across.addScaledVector(distal, -across.dot(distal)).normalize();
  const inward = new Vector3().crossVectors(across, distal);
  const frame = new Matrix4().makeBasis(across.clone().negate(), distal.clone().negate(), inward);
  const correction = new Quaternion().setFromRotationMatrix(frame).invert();
  if (hands.morphTargetDictionary?.grip !== undefined) return correction;

  const geometry = hands.geometry.clone();
  const closed = geometry.clone();
  const positions = closed.attributes.position;
  const point = new Vector3();
  const scale = .104;
  const radius = .031;
  for (let i = 0; i < positions.count; i++) {
    if (positions.getX(i) > 0) continue;
    point.fromBufferAttribute(positions, i).sub(wrist);
    const x = point.dot(across) / scale;
    const length = point.dot(distal) / scale;
    const restCurl = scale * .13 * Math.max(0, length - .75) ** 2;
    const depth = point.dot(inward) - restCurl;
    const thumb = MathUtils.smoothstep(x, .34, .49) * MathUtils.smoothstep(depth / scale, .17, .29);
    const finger = scale * Math.max(0, length - (.73 + .12 * x)) * (1 - thumb);
    const angle = finger / radius * .91;
    // Carry the entire cross-section around the other palm, starting at
    // the knuckles. The thumb folds independently over the opposite hand.
    const arc = radius - (depth + .003);
    const tip = thumb * MathUtils.smoothstep(length, .32, 1);
    const gather = .026 * x * MathUtils.smoothstep(length, .92, 1.58);
    point.add(wrist)
      .addScaledVector(distal, arc * Math.sin(angle) - finger - .018 * tip)
      .addScaledVector(inward, arc * (1 - Math.cos(angle)) - restCurl)
      .addScaledVector(across, -.043 * tip - gather);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  closed.computeVertexNormals();
  positions.name = "grip";
  geometry.morphTargetsRelative = false;
  geometry.morphAttributes.position = [positions];
  geometry.morphAttributes.normal = [closed.attributes.normal];
  hands.geometry = geometry;
  hands.updateMorphTargets();
  return correction;
}

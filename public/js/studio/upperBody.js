// A fitted, continuous jacket built from the studio's original Blender garment.
// One skin spans the chest and both sleeves, so the shoulder and elbow stay sewn
// together through a handshake. Each actor binds it to their own pose rig.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let pattern;
const smooth = THREE.MathUtils.smoothstep;

function elbowPleats(geometry) {
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  geometry.morphAttributes.position = [1, -1].map(side => {
    const deltas = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i) * side;
      const y = positions.getY(i);
      if (x < .146 || Math.abs(y - .15) > .108) continue;
      // Only sleeve vertices, never the adjacent side of the rib cage.
      const weights = geometry.attributes.skinWeight;
      const indices = geometry.attributes.skinIndex;
      let armWeight = 0;
      for (let lane = 0; lane < 4; lane++) {
        if (indices.getComponent(i, lane) !== 0) armWeight += weights.getComponent(i, lane);
      }
      const z = positions.getZ(i) + .006;
      const interior = smooth(z, -.012, .033);
      const envelope = Math.exp(-(((y - .15) / .049) ** 2));
      const fold = interior * .0065 * Math.cos((y - .15) * 185 + (x - .2) * 22);
      const elbowPoint = .010 * (1 - interior);
      const radial = (fold + elbowPoint) * envelope * armWeight;
      deltas[i * 3] = normals.getX(i) * radial;
      deltas[i * 3 + 1] = normals.getY(i) * radial;
      deltas[i * 3 + 2] = normals.getZ(i) * radial;
    }
    return new THREE.BufferAttribute(deltas, 3);
  });
  geometry.morphTargetsRelative = true;
}

function garmentPattern() {
  if (!pattern) {
    pattern = new GLTFLoader().loadAsync('/models/cast/tailored.glb').then(({scene}) => {
      elbowPleats(scene.getObjectByName('Wool').geometry);
      return scene.children[0].children;
    }).catch(() => []);
  }
  return pattern;
}

// Medallions alternate by half a repeat across the pale blue silk.
function patternedSilk() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#f1f7ff';
  c.fillRect(0,0,128,128);
  for (const [x,y] of [[32,32],[96,96]]) {
    c.save();
    c.translate(x,y);
    c.strokeStyle = '#33598b';
    c.lineWidth = 3;
    for (let i=0; i<4; i++) {
      c.beginPath();
      c.moveTo(0,4);
      c.bezierCurveTo(-17,16,0,16,0,26);
      c.bezierCurveTo(0,16,17,16,0,4);
      c.stroke();
      c.rotate(Math.PI/2);
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function fitSilk(geometry, tie) {
  const {position, uv} = geometry.attributes;
  for (let i=0; i<position.count; i++) {
    const y = position.getY(i);
    if (tie) {
      // Fill the space between the spread collar points with a Windsor.
      const knot = smooth(y,.420,.467);
      position.setX(i,position.getX(i)*(1.24+.32*knot));
      position.setY(i,y+.018*smooth(y,.365,.420));
      position.setZ(i,position.getZ(i)-.006*knot);
    }
    uv.setXY(i,position.getX(i)*54,position.getY(i)*54);
  }
}

export async function fitUpperBody({ spine, limbs, materials, look, accent, stillNeeded }) {
  const pieces = await garmentPattern();
  if (!stillNeeded() || !pieces.length) return null;
  const bones = [spine, limbs.shoulderL, limbs.elbowL, limbs.shoulderR, limbs.elbowR];
  const inverses = bones.map((bone) => {
    const position = new THREE.Vector3();
    for (let joint = bone; joint !== spine; joint = joint.parent) position.add(joint.position);
    return new THREE.Matrix4().makeTranslation(-position.x, -position.y, -position.z);
  });
  const skeleton = new THREE.Skeleton(bones, inverses);
  const wool = materials.jacket;
  const lapel = wool.clone();
  lapel.color.multiplyScalar(.83);
  lapel.roughness = .64;
  const silk = new THREE.MeshStandardMaterial({color: look.tie || accent, roughness: .48});
  const daymond = look.portrait === "daymond";
  if (daymond) {
    silk.map = patternedSilk();
    materials.cuff.color.set("#c5d7e3");
    materials.collar.color.copy(materials.cuff.color);
  }
  const fabric = { Wool: wool, Cotton: materials.cuff, Lapels: lapel, Square: silk, Tie: silk, Buttons: materials.shoe };
  // The band hugs the sloped nape. Build it directly to the neck's measured
  // elliptical section, including a turned lip that catches the key light.
  const bandShape = [[.066,.475],[.071,.482],[.069,.498],[.066,.506],[.063,.505]]
    .map(([radius,height]) => new THREE.Vector2(radius,height));
  const bandGeometry = new THREE.LatheGeometry(bandShape,64);
  const bandVertices = bandGeometry.attributes.position;
  for (let i = 0; i < bandVertices.count; i++) {
    const z = bandVertices.getZ(i);
    const front = Math.max(0, z / .073);
    const flare = 1 - smooth(bandVertices.getY(i), .477, .503);
    bandVertices.setZ(i, z + .010 * front * front * flare);
  }
  bandGeometry.computeVertexNormals();
  const band = new THREE.Mesh(bandGeometry, materials.collar);
  band.scale.z = .84;
  band.position.z = -.017;
  band.castShadow = true;
  spine.add(band);
  for (const elbow of [limbs.elbowL, limbs.elbowR]) {
    const cuffShape = [[.028, -.259], [.032, -.256], [.033, -.239], [.033, -.233]]
      .map(([radius, height]) => new THREE.Vector2(radius, height));
    const cuff = new THREE.Mesh(new THREE.LatheGeometry(cuffShape, 36), materials.cuff);
    cuff.position.z = .001;
    cuff.scale.z = 1.03;
    cuff.castShadow = true;
    elbow.add(cuff);
  }
  let shell;
  for (const part of pieces) {
    if (part.name.startsWith("Hand")) continue;
    if (part.name === 'Tie' && look.top !== 'suit') continue;
    const mesh = new THREE.SkinnedMesh(part.geometry.clone(), fabric[part.name]);
    if (daymond && mesh.material === silk) fitSilk(mesh.geometry,part.name === 'Tie');
    mesh.name = 'Tailored ' + part.name;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    spine.add(mesh);
    if (part.name === 'Wool') shell = mesh;
  }
  shell.geometry.addEventListener('dispose', () => skeleton.dispose());
  return {
    update() {
      for (const [index, joint] of [limbs.elbowL, limbs.elbowR].entries()) {
        const bend = 2 * Math.acos(Math.min(1, Math.abs(joint.quaternion.w)));
        shell.morphTargetInfluences[index] = smooth(bend, 0.18, 1.65);
      }
    },
  };
}

export async function fitHands(palms, skin, stillNeeded) {
  const pieces = await garmentPattern();
  if (!stillNeeded()) return;
  for (const palm of palms) {
    const source = pieces.find(piece => piece.name === (palm.side > 0 ? "HandL" : "HandR"));
    if (!source) continue;
    const hand = new THREE.Mesh(source.geometry.clone(), skin);
    hand.name = "Anatomical " + source.name;
    hand.castShadow = true;
    hand.receiveShadow = true;
    palm.hand.add(hand);
    palm.proxyHand.visible = false;
    palm.anatomical = hand;
  }
}

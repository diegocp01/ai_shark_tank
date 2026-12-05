import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Vector3 } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createRetarget } from "../../public/js/studio/skin.js";

function boundaryVertices(index) {
  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const a = index[t + corner], b = index[t + (corner + 1) % 3];
      const key = Math.min(a, b) + ":" + Math.max(a, b);
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, [a, b]);
    }
  }
  return new Set([...edges.values()].flat());
}

// These necklines are exposed by the dresses. Verify the actual animated
// attachment, including lip articulation and a turn toward the next speaker.
for (const actor of ["barbara", "lori"]) {
  test(actor + " has a continuous neckline when the actor turns and speaks", async () => {
    const bytes = await readFile(new URL("../../public/models/" + actor + "/" + actor + "-rigged.glb", import.meta.url));
    const source = (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), ""))
      .scene;
    const cache = [];
    const materials = new Map();
    source.traverse((mesh) => {
      if (mesh.isMesh && /anatomical_face|peach_skin/.test(mesh.name)) {
        materials.set(mesh.material, mesh.material.color.clone());
        const geometry = mesh.geometry;
        cache.push(
          [geometry.attributes.position, geometry.attributes.position.array.slice()],
          [geometry.attributes.skinWeight, geometry.attributes.skinWeight.array.slice()],
          [geometry.index, geometry.index.array.slice()],
        );
      }
    });
    assert.equal(cache.length, 6);
    const model = cloneSkinned(source);
    const options = { root: model, joints: {}, skinTone: 0xf6cdb5 };
    createRetarget(model, options);
    const neck = model.getObjectByName("Joined_cervical_skin");
    assert.ok(neck?.isSkinnedMesh);
    const neckGeometry = neck.geometry;
    // Attaching a second time should neither add a bridge nor change its weights.
    createRetarget(model, options);
    assert.equal(model.getObjectsByProperty("name", neck.name).length, 1);
    assert.equal(neck.geometry, neckGeometry);
    for (const [attribute, snapshot] of cache) assert.deepEqual(attribute.array, snapshot, "cached GLB data remains unchanged");
    for (const [material, color] of materials) assert.ok(material.color.equals(color), "cached GLB retains its original tone");
    const byPoint = new Map();
    const key = (p) => [p.x, p.y, p.z].map((x) => Math.round(x * 1e6)).join(":");
    const pos = new Vector3();
    model.traverse((mesh) => {
      if (mesh === neck || !mesh.isSkinnedMesh || !mesh.userData.neckWeightsAligned) return;
      const geometry = mesh.geometry;
      for (const i of new Set(geometry.index.array)) {
        pos.fromBufferAttribute(geometry.attributes.position, i);
        byPoint.set(key(pos), [mesh, i]);
      }
    });
    const joined = [];
    for (const i of boundaryVertices(neck.geometry.index.array)) {
      pos.fromBufferAttribute(neck.geometry.attributes.position, i);
      const match = byPoint.get(key(pos));
      assert.ok(match, "every boundary vertex meets retained skin");
      joined.push([i, ...match]);
    }
    assert.ok(joined.length > 50, "retained face and torso edges both participate");
    const ys = joined.map(([i]) => neck.geometry.attributes.position.getY(i));
    assert.ok(Math.max(...ys) - Math.min(...ys) > 0.05, "tests both ends of the neck");
    function checkSeam() {
      model.updateMatrixWorld(true);
      const a = new Vector3(), b = new Vector3();
      for (const [i, mesh, j] of joined) {
        neck.getVertexPosition(i, a).applyMatrix4(neck.matrixWorld);
        mesh.getVertexPosition(j, b).applyMatrix4(mesh.matrixWorld);
        assert.ok(a.distanceTo(b) < 0.00002, "skin separates by less than 0.02 mm");
      }
    }
    checkSeam();
    model.getObjectByName("neck").rotation.y += 0.21;
    model.getObjectByName("head").rotation.y += 0.32;
    model.traverse((mesh) => {
      if (mesh.morphTargetDictionary?.mouthOpen !== undefined)
        mesh.morphTargetInfluences[mesh.morphTargetDictionary.mouthOpen] = 0.6;
    });
    checkSeam();
  });
}

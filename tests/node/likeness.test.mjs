import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3 } from "three";
import { sculpt } from "../../public/js/studio/likeness.js";

test("a facial sculpt changes expression endpoints and shading without editing the shared cage", () => {
  const source = new BufferGeometry();
  source.setAttribute("position", new Float32BufferAttribute([1,2,3], 3));
  source.setAttribute("normal", new Float32BufferAttribute([0,0,1], 3));
  source.morphTargetsRelative = true;
  source.morphAttributes.position = [new Float32BufferAttribute([1,0,0], 3)];
  const mesh = new Mesh(source);
  const g = sculpt(mesh, (out,x,y,z) => out.set(x,y,z+x*x), c => c.setRGB(1,0.5,0.5));
  assert.deepEqual([...g.attributes.position.array], [1,2,4]);
  assert.deepEqual([...g.morphAttributes.position[0].array], [1,0,3]);
  const normal = new Vector3().fromBufferAttribute(g.attributes.normal,0);
  assert.ok(normal.distanceTo(new Vector3(-2,0,1).normalize()) < 0.0001);
  assert.ok(mesh.material.vertexColors);
  assert.equal(g.attributes.color.getY(0), 0.5);
  assert.equal(source.attributes.position.getZ(0), 3);
  assert.equal(source.attributes.normal.getZ(0), 1);
  assert.equal(source.morphAttributes.position[0].getZ(0), 0);
  assert.equal(source.attributes.color, undefined);
});

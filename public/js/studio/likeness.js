import * as THREE from "three";

// The Blender exports share bind-space coordinates across lids, lashes,
// teeth, lips and skin. Apply the same sculpt to each expression endpoint
// so those surfaces keep meeting after a blink, smile or spoken vowel.
export function sculpt(mesh, warp, pigment) {
  const g = mesh.geometry = mesh.geometry.clone();
  const { position, normal } = g.attributes;
  const shapes = g.morphAttributes.position || [];
  const base = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const dx = new THREE.Vector3(), dy = new THREE.Vector3(), dz = new THREE.Vector3();
  const color = new THREE.Color();
  if (pigment && !g.attributes.color) {
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3));
    mesh.material = mesh.material.clone();
    mesh.material.vertexColors = true;
  }
  const colors = g.attributes.color;
  const h = 0.00008;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (pigment) {
      color.fromBufferAttribute(colors, i);
      pigment(color, x, y, z);
      colors.setXYZ(i, color.r, color.g, color.b);
    }
    if (!warp) continue;
    warp(base, x, y, z);
    if (normal && (base.x !== x || base.y !== y || base.z !== z)) {
      // Cofactor of the deformation Jacobian preserves split shading normals.
      warp(dx, x+h, y, z);
      warp(dy, x, y+h, z);
      warp(dz, x, y, z+h);
      dx.sub(base); dy.sub(base); dz.sub(base);
      n.crossVectors(dy, dz).multiplyScalar(normal.getX(i))
        .addScaledVector(p.crossVectors(dz, dx), normal.getY(i))
        .addScaledVector(p.crossVectors(dx, dy), normal.getZ(i)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    position.setXYZ(i, base.x, base.y, base.z);
    for (const shape of shapes) {
      const a = shape.getX(i), b = shape.getY(i), c = shape.getZ(i);
      if (!a && !b && !c) continue;
      warp(p, x+a, y+b, z+c);
      shape.setXYZ(i, p.x-base.x, p.y-base.y, p.z-base.z);
    }
  }
  g.boundingBox = g.boundingSphere = null;
  return g;
}

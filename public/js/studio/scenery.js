// Architecture is batched by finish. A wall of mullions and practical lights
// should cost the renderer the same on a phone as an empty pane of glass.
import * as THREE from "three";
import { skylineTexture, signTexture } from "./textures.js";

const finish = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const light = (color, level = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(level) });

function boxBatch(group) {
  const batches = new Map();
  const marker = new THREE.Object3D();
  return {
    add(material, x, y, z, width, height, depth, angle = 0) {
      if (!batches.has(material)) batches.set(material, []);
      marker.position.set(x, y, z);
      marker.rotation.z = angle;
      marker.scale.set(width, height, depth);
      marker.updateMatrix();
      batches.get(material).push(marker.matrix.clone());
    },
    finish() {
      const cube = new THREE.BoxGeometry();
      for (const [material, matrices] of batches) {
        const mesh = new THREE.InstancedMesh(cube, material, matrices.length);
        matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    },
  };
}

// A cyclorama behind real glazing. Perspective, contact shadows and parallax
// come from the different depths of the sill, glass and acoustic wall returns.
function windowBay(width, height, picture, materials) {
  const group = new THREE.Group();
  const batch = boxBatch(group);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), picture);
  pane.position.y = height / 2;
  group.add(pane);
  const panes = Math.max(2, Math.round(width / 1.65));
  for (let i = 0; i <= panes; i++) {
    const x = width * (i / panes - 0.5);
    batch.add(materials.iron, x, height / 2, 0.08, 0.055, height, 0.12);
    batch.add(materials.brass, x + 0.022, height / 2, 0.151, 0.009, height, 0.013);
  }
  for (const y of [0.04, height * 0.8, height - 0.04]) {
    batch.add(materials.iron, 0, y, 0.09, width + 0.06, 0.065, 0.14);
  }
  batch.add(materials.walnut, 0, -0.09, 0.12, width + 0.3, 0.18, 0.38);
  batch.add(materials.brass, 0, -0.185, 0.17, width + 0.28, 0.023, 0.3);
  batch.add(materials.warm, 0, -0.213, 0.14, width + 0.12, 0.014, 0.18);
  batch.finish();
  return group;
}

function logoFrieze(group, z, materials) {
  const box = boxBatch(group);
  box.add(materials.iron, 3.6, 2.15, z, 8.9, 3.35, 0.22);
  box.add(materials.brass, 3.6, 3.88, z + 0.1, 9.08, 0.032, 0.18);
  box.add(materials.brass, 3.6, 0.42, z + 0.1, 9.08, 0.032, 0.18);
  for (let i = 0; i < 62; i++) {
    const x = -0.78 + i * 0.144;
    box.add(materials.rib, x, 2.15, z + 0.14, 0.075, 3.3, 0.1);
  }
  box.finish();
  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.3),
    new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, depthWrite: false }),
  );
  logo.position.set(3.65, 2.28, z + 0.22);
  group.add(logo);
}

export function dressSoundstage(root, materials) {
  const m = {
    ...materials,
    iron: finish("#18222c", 0.37, 0.58),
    brass: finish("#c09a64", 0.34, 0.68),
    rib: finish("#34505c", 0.48, 0.45),
    warm: light("#ffd093", 1.4),
    cool: light("#82ddef", 1.1),
  };
  const picture = new THREE.MeshBasicMaterial({ map: skylineTexture() });
  // The center window establishes dusk behind the panel. The returns leave
  // backlit walnut visible on both sides of the host desk.
  for (const [x, z, yaw, width] of [
    [-1.37, 0, Math.PI / 2, 6.2],
    [8.45, 4.15, -Math.PI / 2, 3.95],
    [8.45, -4.15, -Math.PI / 2, 3.95],
  ]) {
    const bay = windowBay(width, 2.67, picture, m);
    bay.position.set(x, 0.78, z);
    bay.rotation.y = yaw;
    root.add(bay);
  }
  logoFrieze(root, -9.8, m);
  const trim = boxBatch(root);
  // Shallow fins around the entrance catch alternating warm/cool kick light.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      trim.add(m.walnut, 8.41 - Math.sin((i / 7) * Math.PI) * 0.09, 1.94, side * (1.28 + i * 0.1), 0.19, 3.86, 0.054);
    }
    for (let x = 9.1; x < 17.3; x += 1.32) {
      trim.add(m.iron, x, 1.44, side * 1.068, 0.068, 2.89, 0.058);
      trim.add(m.cool, x - 0.023, 1.47, side * 1.032, 0.015, 2.5, 0.012);
    }
    trim.add(m.brass, 11.65, 0.014, side * 0.91, 10.4, 0.015, 0.037);
    trim.add(m.cool, 13.06, 0.11, side * 1.029, 8.6, 0.016, 0.035);
    // Inlaid footlights across the transition from the tank tunnel to the rug.
    for (let x = 6.9; x < 10.4; x += 0.32) {
      trim.add(m.warm, x, 0.012, side * 0.75, 0.095, 0.012, 0.027);
    }
  }
  for (const z of [-7.5, -3.48, 3.48, 7.5]) {
    trim.add(m.iron, -1.3, 2.22, z, 0.3, 4.42, 0.26);
    trim.add(m.brass, -1.13, 2.22, z + 0.085, 0.05, 4.42, 0.035);
    trim.add(m.warm, -1.11, 1.83, z, 0.023, 1.3, 0.052);
    trim.add(m.brass, -1.14, 1.13, z, 0.1, 0.11, 0.12);
  }
  // A console and illuminated exhibit niches give the master shot depth.
  const sidewall = -9.52;
  trim.add(m.walnut, 3.55, 0.61, sidewall, 8.9, 0.18, 0.62);
  trim.add(m.warm, 3.55, 0.513, sidewall + 0.23, 8.73, 0.012, 0.04);
  for (const x of [-0.25, 1.2, 5.9, 7.35]) {
    trim.add(m.iron, x, 0.25, sidewall, 0.17, 0.5, 0.42);
  }
  for (const x of [0.05, 7.05]) {
    trim.add(m.iron, x, 1.47, sidewall + 0.02, 1.06, 1.53, 0.29);
    trim.add(m.brass, x, 2.24, sidewall + 0.19, 1.11, 0.026, 0.09);
    trim.add(m.warm, x, 2.21, sidewall + 0.2, 0.95, 0.026, 0.045);
    const sculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(0.205, 0.031, 72, 8), m.brass);
    sculpture.position.set(x, 1.39, sidewall + 0.26);
    root.add(sculpture);
    trim.add(m.marble, x, 0.96, sidewall + 0.2, 0.41, 0.17, 0.34);
    trim.add(m.brass, x, 1.084, sidewall + 0.2, 0.048, 0.15, 0.043);
  }
  // Compact linen lamps at the ends of the panel separate the seating row
  // from the scenery and suggest practical sources for its warm edge light.
  const linen = new THREE.MeshStandardMaterial({
    color: "#f6dca9",
    emissive: "#eab56d",
    emissiveIntensity: 0.7,
    roughness: 0.95,
  });
  for (const z of [-3.74, 3.74]) {
    const x = -0.83;
    trim.add(m.walnut, x, 0.53, z, 0.62, 0.09, 0.55);
    trim.add(m.iron, x, 0.26, z, 0.35, 0.52, 0.34);
    trim.add(m.brass, x, 0.615, z, 0.25, 0.085, 0.25);
    trim.add(m.brass, x, 0.923, z, 0.033, 0.59, 0.033);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.245, 0.34, 40), linen);
    shade.position.set(x, 1.27, z);
    root.add(shade);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.244, 0.007, 6, 40), m.brass);
    hem.rotation.x = Math.PI / 2;
    hem.position.set(x, 1.1, z);
    root.add(hem);
  }
  trim.finish();
}

// The frosted split doors are driven by the performer's position. This also
// works in reverse on walkout, at any chosen playback speed.
export function entranceDoors(root) {
  const doors = [];
  const frame = finish("#1d3039", 0.42, 0.45);
  const metal = finish("#a6804e", 0.35, 0.65);
  const ice = light("#9bdcea", 1.25);
  const glass = new THREE.MeshStandardMaterial({
    color: "#246073",
    transparent: true,
    opacity: 0.79,
    roughness: 0.23,
    metalness: 0.28,
  });
  for (const side of [-1, 1]) {
    const door = new THREE.Group();
    const b = boxBatch(door);
    b.add(glass, 0, 1.44, 0, 0.064, 2.83, 1.06);
    for (let i = 0; i < 9; i++) b.add(frame, -0.044, 0.22 + 0.3 * i, 0, 0.018, 0.024, 1.07);
    b.add(metal, -0.051, 1.44, -side * 0.518, 0.069, 2.87, 0.055);
    b.add(ice, -0.09, 1.44, -side * 0.52, 0.01, 2.63, 0.013);
    b.finish();
    root.add(door);
    doors.push(door);
  }
  return (founderX) => {
    const open = Number.isFinite(founderX) ? 1 - THREE.MathUtils.smoothstep(Math.abs(founderX - 8.7), 1.65, 3.4) : 0;
    doors.forEach((door, index) => door.position.set(8.74, 0, (index * 2 - 1) * (0.55 + open * 1.08)));
  };
}

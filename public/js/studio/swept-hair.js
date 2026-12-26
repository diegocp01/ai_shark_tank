import * as THREE from "three";

// Guide curves run from the side part to the temple, behind the ear, and
// down the nape. Units are millimetres relative to the eye line.
function pixie(side) {
  const front = side === 1 ? [
    [[-34,65,104], [-16,59,119], [25,42,122], [61,23,98], [78,-8,64]],
    [[-32,85,91], [-4,97,110], [55,69,101], [82,26,70], [77,-10,53]],
    [[-29,109,64], [9,118,82], [65,91,74], [91,44,44], [82,3,31]],
    [[-23,115,33], [12,126,40], [77,88,24], [93,27,8], [75,-44,4]],
  ] : [
    [[-34,65,104], [-51,54,95], [-65,37,82], [-71,14,68], [-73,-12,59]],
    [[-32,85,91], [-62,70,87], [-80,38,62], [-83,19,48], [-80,0,40]],
    [[-29,109,64], [-61,98,58], [-87,62,41], [-91,26,23], [-81,3,22]],
    [[-23,115,33], [-63,100,26], [-92,53,13], [-88,8,3], [-75,-44,4]],
  ];
  return [...front,
    [[-16,107,2], [side*48,97,-22], [side*80,49,-31], [side*77,-12,-22], [side*56,-62,-6]],
    [[-13,98,-21], [side*30,82,-47], [side*51,32,-60], [side*47,-26,-46], [side*32,-73,-11]],
    [[-11,89,-34], [-5,73,-55], [0,30,-70], [0,-26,-53], [0,-78,-19]],
  ];
}

function waves(side) {
  const front = side === 1 ? [
    [[-26,74,112], [6,50,127], [52,6,115], [70,-26,94], [67,-102,84]],
    [[-24,91,94], [17,99,108], [85,47,92], [106,-29,83], [80,-100,106]],
    [[-22,108,65], [25,119,83], [89,69,68], [113,-26,72], [104,-95,105]],
    [[-19,114,43], [26,122,50], [90,70,43], [114,-24,55], [126,-105,95]],
  ] : [
    [[-26,74,112], [-51,43,105], [-67,3,91], [-72,-49,87], [-63,-107,78]],
    [[-24,91,94], [-69,68,88], [-93,14,72], [-103,-55,85], [-80,-102,93]],
    [[-22,108,65], [-68,91,66], [-96,16,51], [-110,-50,81], [-99,-98,95]],
    [[-19,114,43], [-68,99,39], [-99,22,34], [-112,-49,64], [-114,-111,82]],
  ];
  front.forEach((path, i) => {
    const x = 60 + i * 21;
    const z = 119 - 3 * i * i;
    path.push(
      [side * (x + 20), -164 - i * 3, 69 - i * 4],
      [side * (x + 7), -220, 73 - i * 5],
      [side * (x - 6), -268, z - 15],
      [side * (x + 4), -327, z],
      [side * (x + 18), -394, z - 21],
    );
  });
  const back = [
    [[-19,114,43], front[3][1], [side*98,55,37], [side*104,-32,31], [side*100,-116,-19]],
    [[-14,107,9], [side*60,98,-7], [side*91,46,-14], [side*104,-32,-21], [side*98,-120,-59]],
    [[-10,101,-14], [side*46,88,-35], [side*66,31,-56], [side*62,-42,-59], [side*66,-108,-76]],
    [[-8,93,-29], [0,71,-56], [0,29,-73], [0,-41,-74], [0,-120,-87]],
  ];
  back.forEach((path, i) => {
    const x = side * [125, 104, 58, 0][i];
    const arch = 0.0014 * x * x;
    path.push([x, -185, -88 + arch], [x * 0.92, -282, -117 + arch], [x, -375, -118 + arch]);
  });
  return [front, back];
}

// A mipmapped strand pattern follows the longitudinal UVs of each lock.
// Fine highlights average out at wide camera angles.
function strands() {
  const width = 512;
  const data = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const x = (i * 2 * Math.PI) / width;
    const shade = 189 + 26 * Math.sin(11 * x) + 18 * Math.cos(29 * x) + 17 * Math.cos(79 * x) + 25 * Math.sin(211 * x);
    data.fill(Math.min(255, shade), 4 * i, 4 * i + 3);
    data[4 * i + 3] = 255;
  }
  const map = new THREE.DataTexture(data, width, 1);
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const { smoothstep, clamp } = THREE.MathUtils;

export function dressHair(face, old, cropped, eye, head, chest, compact = false) {
  const skull = face.skeleton.bones.indexOf(head);
  const body = face.skeleton.bones.indexOf(chest);
  if (skull < 0 || body < 0) return;
  const pos = [],
    rgb = [],
    uv = [],
    bones = [],
    weights = [],
    indices = [];
  const light = new THREE.Color(cropped ? 0xffe6b7 : 0xffebc4);
  const shadow = new THREE.Color(cropped ? 0x643a29 : 0x804f29);
  const color = new THREE.Color();

  function layer(guides, side, rear) {
    const curves = guides.map((path) => new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))));
    const columns = compact ? (cropped ? 26 : 15) : (cropped ? 34 : 18);
    const rows = compact ? (cropped ? 18 : 32) : (cropped ? 26 : 45);
    const points = curves.map(() => new THREE.Vector3());
    const loft = new THREE.CatmullRomCurve3(points);
    const p = new THREE.Vector3(),
      n = new THREE.Vector3();
    const tangent = new THREE.Vector3(),
      across = new THREE.Vector3();
    const wisps = rear ? 0 : cropped ? 38 : 25;
    for (let i = -wisps; i <= columns; i++) {
      const loose = i < 0;
      const radial = loose ? 5 : compact ? 7 : 10;
      const seed = i + side * 9;
      const first = pos.length / 3;
      const short = cropped ? 0.12 : !rear && side < 0 ? 0.29 : 0.15;
      const length = loose
        ? 0.68 + 0.3 * Math.sin(seed * 1.7)
        : 1 - short * (0.57 + 0.42 * Math.sin(i * 0.7) + 0.13 * Math.cos(3 * i));
      const blonde = 0.72 + 0.22 * Math.cos(seed * 1.2) + 0.16 * Math.sin(seed * 2.8);
      const strip = loose ? (i / wisps) ** 2 * columns * 0.93 : i;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const sweep = Math.sin(Math.PI * t);
        const s = strip + (loose ? 1.6 : 0.48) * sweep * Math.sin(seed * 0.28 + t * (cropped ? 2.4 : 6));
        const u = clamp(s / columns, 0, 1);
        for (let k = 0; k < points.length; k++) curves[k].getPoint(t * length, points[k]);
        loft.getPoint(u, p);
        loft.getPoint(u > 0.5 ? u - 1 / columns : u + 1 / columns, across).sub(p);
        if (u > 0.5) across.negate();
        // Broad, overlapping elliptical sections form an opaque mantle
        // through the part. Turn the strip with the changing scalp normal.
        const step = across.length();
        across.normalize();
        const nearest = curves[Math.round(u * (curves.length - 1))];
        nearest.getTangent(t * length, tangent);
        n.crossVectors(tangent, across).multiplyScalar(side).normalize();
        if (loose) {
          p.addScaledVector(across, Math.min(0, s) * step);
          p.addScaledVector(n, 1.7 + sweep * (3.6 + 1.8 * Math.cos(seed)));
        } else {
          p.addScaledVector(n, 2.4 * sweep * Math.sin(seed * 0.6 + t * 7));
        }
        if (!cropped && !rear) {
          const wave = smoothstep(-p.y, 60, 170);
          p.x += side * wave * 13 * Math.sin(seed * 0.21 + 0.045 * p.y);
          p.z += wave * 11 * Math.cos(seed * 0.26 + 0.043 * p.y);
        }
        if (compact) {
          // The episode skull is shallower than the full Blender head. Pull
          // the temple locks in, then let them clear the coat at the clavicle.
          p.z -= cropped ? 10 : 7;
          p.x *= cropped ? .96 : .935;
          if (!cropped && !rear) {
            // Sweep the fringe clear of both eyelids.
            p.x += side * 15 * Math.exp(-((p.y / 45) ** 2));
            p.z += smoothstep(-p.y, 112, 216) * 52;
            p.x += side * 6 * smoothstep(-p.y, 90, 180);
          }
        }
        const taper = 1 - 0.99 * smoothstep(t, cropped ? 0.82 : 0.72, 1);
        const width = loose ? (1.3 + 0.92 * Math.cos(seed)) * sweep + 0.026 : Math.max(3.1, step * 1.36) * taper;
        const depth = loose ? width * 0.48 : ((cropped ? 3.1 : 4.6) + 1.1 * Math.sin(seed * 2.2 + t * 7) * sweep) * taper;
        const tips = cropped ? 1 - 0.54 * smoothstep(-p.y, -32, 16) : 1;
        const dye = blonde * (0.15 + 0.85 * smoothstep(t, 0, cropped ? 0.21 : 0.12)) * tips;
        const pin = cropped ? 0 : smoothstep(-p.y, 45, 195);
        for (let k = 0; k < radial; k++) {
          const a = (2 * Math.PI * k) / radial;
          const w = Math.cos(a) * width,
            d = Math.sin(a) * depth;
          pos.push(
            (p.x + w * across.x + d * n.x) * 0.001,
            eye + (p.y + w * across.y + d * n.y) * 0.001,
            (p.z + w * across.z + d * n.z) * 0.001,
          );
          uv.push(i * 0.39 + 0.36 * Math.cos(a), t);
          color.copy(shadow).lerp(light, dye * (0.35 + 0.65 * Math.max(0, Math.sin(a))));
          rgb.push(color.r, color.g, color.b);
          bones.push(skull, body, 0, 0);
          weights.push(1 - pin, pin, 0, 0);
          if (j > 0) {
            const start = first + (j - 1) * radial;
            const a = start + k,
              b = start + ((k + 1) % radial);
            indices.push(a, b, a + radial, b, b + radial, a + radial);
          }
        }
      }
    }
  }

  for (const side of [-1, 1]) {
    if (cropped) layer(pixie(side), side, false);
    else waves(side).forEach((guides, i) => layer(guides, side, i === 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(bones, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: strands(),
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const hair = new THREE.SkinnedMesh(geometry, material);
  hair.name = cropped ? "Barbara swept pixie" : "Lori blonde waves";
  hair.bind(face.skeleton, face.bindMatrix);
  hair.frustumCulled = false;
  hair.castShadow = true;
  face.parent.add(hair);
  for (const mesh of old) mesh.removeFromParent();
}

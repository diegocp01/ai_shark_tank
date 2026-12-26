// Cut garment pieces follow the torso surface; their piping and edges catch
// the key light when a presenter turns. Coordinates are azimuth and height.
import * as THREE from 'three';

// Woven twill in linear colour. The long strands vary along the warp, the
// short diagonal ridges alternate direction every few millimetres. Mipmaps
// preserve the average dye colour in the full panel and the wider shots.
const patterns = new Map();
function weave(pattern) {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  let state = 47;
  const noise = () => ((state = (Math.imul(state,1664525)+1013904223) >>> 0) / 4294967296) - .5;
  const warp = Array.from({length:size}, () => noise()*34);
  const weft = Array.from({length:size}, () => noise()*27);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const direction = pattern === 'herringbone' && (x & 32) ? -1 : 1;
      const ridge = 14 * Math.cos((x + direction*y)*Math.PI/4) + 8 * Math.cos((x-y)*Math.PI/2);
      // Broken twill for cloth and narrow vertical ribs for knitwear.
      const rib = pattern==="knit" ? 18*Math.cos(x*Math.PI/4 + .48*Math.sin(y*Math.PI/4)) : 0;
      const line = pattern === "stripe" ? (x%32 < 2 ? 30 : -4) : 0;
      const value = Math.min(255,214 + ridge + rib + warp[x] + weft[y] + 45*noise() + line);
      const i = (y*size+x)*4;
      pixels.set([value, value, value, 255], i);
    }
  }
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(pattern==="knit"?14:10, 7);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  tex.userData.sharedPattern=true;
  return tex;
}

export function suiting(color, pattern = "plain") {
  if (!patterns.has(pattern)) patterns.set(pattern, weave(pattern));
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(1.09), map:patterns.get(pattern), roughness:0.82 });
}

export function torsoRadius(y) {
  if (y < 0.02) return 0.158 + 0.016 * THREE.MathUtils.smoothstep(0.02 - y, 0, 0.15);
  if (y < 0.38) return 0.158 + 0.05 * THREE.MathUtils.smoothstep(y, 0.02, 0.38);
  const t = (y - 0.38) / 0.12;
  return 0.208 * Math.sqrt(Math.max(0, 1 - t ** 2.4)) + 0.052 * t * t;
}

function point(angle, y, offset) {
  const r = torsoRadius(y);
  return new THREE.Vector3(Math.sin(angle) * (r * 1.14 + offset), y, Math.cos(angle) * (r * 0.72 + offset));
}

function panel(parent, contour, material, depth) {
  const outline = contour.map(([a, y]) => new THREE.Vector2(a, y));
  const faces = THREE.ShapeUtils.triangulateShape(outline, []);
  const vertices = [];
  const normals = [];
  const subdivisions = 20;
  function vertex(a, b, c, i, j) {
    const u = i / subdivisions, v = j / subdivisions, w = 1-u-v;
    const angle = a.x*w+b.x*u+c.x*v;
    const y = a.y*w+b.y*u+c.y*v;
    const pos = point(angle, y, depth);
    const radial = point(angle + 0.0001, y, depth).sub(pos);
    const up = point(angle, y + 0.0001, depth).sub(pos);
    const normal = radial.cross(up).normalize();
    normals.push(normal.x, normal.y, normal.z);
    vertices.push(pos.x, pos.y, pos.z);
  }
  for (const [ia, ib, ic] of faces) {
    const a = outline[ia], b = outline[ib], c = outline[ic];
    for (let i = 0; i < subdivisions; i++) {
      for (let j = 0; j < subdivisions-i; j++) {
        vertex(a,b,c,i,j); vertex(a,b,c,i+1,j); vertex(a,b,c,i,j+1);
        if (i+j < subdivisions-1) {
          vertex(a,b,c,i+1,j); vertex(a,b,c,i+1,j+1); vertex(a,b,c,i,j+1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
}

export function tailorJacket(spine, look, accent) {
  if (!['suit', 'blazer', 'open-collar'].includes(look.top)) return;
  const cloth = new THREE.MeshStandardMaterial({ color: look.suit, roughness: 0.74, side: THREE.DoubleSide });
  cloth.color.multiplyScalar(0.79);
  const fold = new THREE.MeshStandardMaterial({ color:'#f2f0e9', side:THREE.DoubleSide, roughness:0.8 });
  const lining = new THREE.MeshStandardMaterial({color: look.top === 'blazer' ? '#e2d6ca' : '#dedfe2', roughness: 0.82, side: THREE.DoubleSide });
  panel(spine, [[-.45,.496],[.45,.496],[0,.095]], lining, 0.003);
  for (const side of [-1, 1]) {
    const sideOf = (contour) => contour.map(([a,y]) => [a*side,y]);
    panel(spine, sideOf([[.44,.494],[.84,.467],[.69,.430],[.88,.409],[.040,.062],[.005,.124]]), cloth, 0.012);
    if (look.top !== 'blazer') {
      panel(spine, sideOf([[.030,.496],[.60,.488],[.44,.457],[.20,.427]]), fold, 0.016);
    }
    const edge = new THREE.CatmullRomCurve3([[.91,.409],[.68,.326],[.39,.204],[.056,.072]]
      .map(([a,y]) => point(a*side,y,0.013)));
    spine.add(new THREE.Mesh(new THREE.TubeGeometry(edge, 20, 0.0009, 4, false), cloth));
  }
  if (look.top === 'open-collar') {
    const neck = new THREE.MeshStandardMaterial({color:look.skin,roughness:0.63,side:THREE.DoubleSide});
    panel(spine, [[-.25,.499],[.25,.499],[0,.406]], neck, 0.008);
  }
  const pocket = [[.72,.293],[1.19,.307],[1.20,.296],[.72,.282]];
  panel(spine, [[.79,.297],[.85,.310],[.90,.306],[1.04,.323],[1.1,.301]], fold, 0.005);
  panel(spine, pocket, cloth, 0.008);
  const buttonMat = new THREE.MeshStandardMaterial({ color: '#24201c', roughness:0.39 });
  for (const y of [.080, -.008]) {
    const button = new THREE.Mesh(new THREE.CylinderGeometry(.0071,.0067,.003,16), buttonMat);
    button.position.copy(point(.027, y, .005));
    button.rotation.x=Math.PI/2;
    spine.add(button);
  }
  if (look.top === 'suit') {
    const silk = new THREE.MeshStandardMaterial({color:look.tie || accent, roughness:0.46, side:THREE.DoubleSide});
    panel(spine, [[-.118,.492],[.118,.492],[.061,.452],[-.061,.452]], silk, 0.014);
    panel(spine, [[-.058,.452],[.058,.452],[.098,.151],[0,.114],[-.098,.151]], silk, 0.006);
  }
}

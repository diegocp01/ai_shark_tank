// A lightweight, expressive head for founders and the procedural panel.
// The two CC0 anatomical cages, expressions and fitting guides are bundled
// locally. All styling, casting, and skin pigmentation happens in the studio.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { dressHair } from "./swept-hair.js";
import { fitPanel, loadComplexion, panelHair } from "./compact-panel.js";

import { installCastHead } from "./cast-head.js";
import { portraits } from "./cast-landmarks.js";

const faces = new Map();
const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;

function load(source) {
  if (!faces.has(source)) {
    faces.set(source, new GLTFLoader().loadAsync('/models/cast/' + source + '.glb')
      .then(({ scene }) => scene.children[0]).catch(() => null));
  }
  return faces.get(source);
}

function ball(parent, mat, position, scale) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
  mesh.position.fromArray(position);
  mesh.scale.fromArray(scale);
  parent.add(mesh);
  return mesh;
}

function tube(points, radius, smoothness = 16) {
  const path = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(path, smoothness, radius, 5, false);
}

function makeScalp(scalp, theta, phi, offset) {
  const column = (((theta / TAU) % 1) + 1) % 1 * 48;
  const row = clamp((phi - 0.001) / 2.48 * 18, 0, 17.999);
  const x = Math.floor(column), y = Math.floor(row);
  const next = (x + 1) % 48;
  const lerp = THREE.MathUtils.lerp;
  const r0 = lerp(scalp[y * 48 + x], scalp[y * 48 + next], column - x);
  const r1 = lerp(scalp[(y + 1) * 48 + x], scalp[(y + 1) * 48 + next], column - x);
  const radius = lerp(r0, r1, row - y) + offset;
  return new THREE.Vector3(Math.sin(theta) * Math.sin(phi) * radius,
    Math.cos(phi) * radius + 0.021, Math.cos(theta) * Math.sin(phi) * radius - 0.003);
}

// Fine, curved fibres follow the comb direction. Mipmaps naturally filter
// their highlights away on a wide shot. All hair texture is generated locally.
function hairFibres(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ddd'; ctx.fillRect(0, 0, 1024, 512);
  for (let i=0; i<2100; i++) {
    const start = (i * 0.61803398875 % 1) * 1040 - 8;
    const bend = Math.sin(i*1.4 + seed) * 4.0;
    const light = Math.sin(i*103.76+seed);
    ctx.strokeStyle = light>0 ? 'rgba(255,255,255,.33)' : 'rgba(60,60,60,.21)';
    ctx.lineWidth = 0.3 + (i%5)*0.10;
    for (const seam of start < 12 ? [0, 1024] : start > 1012 ? [0,-1024] : [0]) {
      ctx.beginPath(); ctx.moveTo(start+seam, -1);
      ctx.bezierCurveTo(start+seam+bend*2,110,start+seam-bend*2,340,start+seam+bend,513);
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}

function styleHair(parent, look, materials, scalp, seed) {
  const style = look.hairStyle;
  const long = ['long-straight', 'long-wavy', 'bob', 'feathered'].includes(style);
  const cropped = ['buzz', 'shaved', 'bald'].includes(style);
  const curly = style === 'curly' || style === 'curly-short';
  const volume = cropped ? 0.0009 : curly ? 0.012 : 0.008;
  const shade = materials.hair.color;
  const columns = 104, rows = 25;
  const verts = [], colors = [], uvs = [], inds = [];
  const color = new THREE.Color();
  function hairline(theta) {
    const front = Math.cos(theta);
    // An arc above the ears with a lower temple corner.
    const temple = 0.17 * Math.exp(-(((Math.abs(Math.sin(theta)) - 0.77) / 0.17) ** 2));
    const barberCut = long || style === 'bun' ? 0 : 0.17 * (1-front)*0.5;
    const edge = 0.009*Math.sin(31*theta+seed) + 0.004*Math.sin(53*theta);
    return 1.56 - 0.59 * front + temple - barberCut + edge + 0.026 * Math.sin(theta * 3 + seed)
      + (long ? 0.12 : 0) - (style === 'slick' ? 0.11 : 0);
  }
  function point(theta, t, lift = 0) {
    const phi = THREE.MathUtils.lerp(style === 'bald' ? 1.44 : 0.006, hairline(theta), t);
    const part = Math.max(0, Math.cos(theta-0.62));
    const swept = !cropped && !curly && !long && style !== 'bun' ? .008*part*Math.sin(t*Math.PI)**1.5 : 0;
    const body = volume * (0.25 + 0.9*Math.sin(t*Math.PI)) * (1 - .76*THREE.MathUtils.smoothstep(t,.72,1));
    return makeScalp(scalp, theta, phi, body + lift + 0.0010 + swept);
  }
  for (let i = 0; i <= columns; i++) {
    const a = TAU * i / columns;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const theta = a + (cropped ? 0 : (0.85+0.25*Math.sin(a)) * (1 - t) ** 1.45);
      const coord = point(theta, t);
      verts.push(...coord.toArray());
      uvs.push(i/columns, 1-t);
      const fiber = Math.sin(a * 31 + 2.3 * Math.sin(t * 5) + seed);
      color.copy(shade).multiplyScalar(0.78 + 0.2 * fiber + 0.12 * Math.cos(a * 17));
      const fade = long || curly || style === 'bun' ? 0.02 : 0.27;
      color.lerp(materials.skin.color, fade*THREE.MathUtils.smoothstep(t,.84,1)*(.72-.28*Math.cos(theta)));
      colors.push(color.r, color.g, color.b);
      if (i < columns && j < rows && (style !== 'bald' || Math.cos(theta) < 0.12)) {
        const a0 = i * (rows + 1) + j, b0 = a0 + rows + 1;
        inds.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(inds);
  geo.computeVertexNormals();
  const surface = new THREE.MeshStandardMaterial({ vertexColors: true, map:hairFibres(seed), roughness: cropped ? 0.86 : 0.74, side: THREE.DoubleSide });
  const cap = new THREE.Mesh(geo, surface);
  parent.add(cap);
  if (cropped) return;

  const parts = [];
  const count = curly ? 115 : 94;
  for (let i = 0; i < count; i++) {
    const a = TAU * i / count;
    const line = [];
    for (let j = 0; j <= 10; j++) {
      const t = 0.09 + (0.80 + 0.08*Math.cos(i*7.66)) * j / 10;
      const theta = a + (0.85+0.25*Math.sin(a)) * (1 - t) ** 1.45 + (curly ? 0.10 * Math.cos(t * 26 + i) : 0);
      line.push(point(theta, t, curly ? 0.002 + 0.003 * Math.sin(t * 25 + i) : 0.00012));
    }
    parts.push(tube(line, curly ? 0.0028 : 0.00038, curly ? 28 : 14));
  }
  if (curly) {
    for (let i = 0; i < 200; i++) {
      const a = i * 2.399963;
      const t = Math.sqrt((i + 0.5) / 200);
      const center = point(a, t, 0.001);
      const coil = new THREE.IcosahedronGeometry(0.008, 1);
      coil.scale(1.1, 0.83, 1);
      coil.translate(center.x, center.y, center.z);
      // Match the attributes used by the strand tubes before batching.
      const indexed = new THREE.BufferGeometry().copy(coil);
      indexed.setIndex(Array.from({ length: coil.attributes.position.count }, (_, index) => index));
      parts.push(indexed);
      coil.dispose();
    }
  }
  if (long) {
    // Layer overlapping tapered locks down the nape; leave the face and mic clear.
    const length = style === 'feathered' ? 0.066 : style === 'bob' ? 0.12 : 0.24;
    for (let i = 0; i < 54; i++) {
      const a = 0.98 + (TAU - 1.96) * i / 53;
      const top = point(a, 0.81);
      const lengthHere = length * (0.91 + 0.09 * Math.sin(i * 5.1));
      const path = [];
      for (let j = 0; j <= 13; j++) {
        const t = j / 13;
        const radius = 0.09 + 0.026 * Math.sin(Math.PI * t * 0.9);
        const wave = style === 'long-wavy' ? 0.009 * Math.sin(t * 10 + i * 0.23) : 0;
        path.push(new THREE.Vector3(
          THREE.MathUtils.lerp(top.x, Math.sin(a) * (radius + wave), t),
          top.y - lengthHere * t,
          THREE.MathUtils.lerp(top.z, Math.cos(a) * radius - 0.018, t)));
      }
      const lock = tube(path, 0.010, 14);
      // Feather the tips of each strand.
      const positions = lock.attributes.position;
      for (let row = 0; row <= 14; row++) {
        const p = path[Math.round(row / 14 * 13)];
        for (let k = 0; k <= 5; k++) {
          const index = row * 6 + k;
          const v = new THREE.Vector3().fromBufferAttribute(positions, index);
          v.sub(p).multiplyScalar(1 - 0.83 * (row / 14) ** 3).add(p);
          positions.setXYZ(index, v.x, v.y, v.z);
        }
      }
      lock.computeVertexNormals();
      parts.push(lock);
    }
  }
  if (style === 'bun') {
    const loc = [0, 0.074, -0.105];
    ball(parent, materials.hair, loc, [0.052, 0.050, 0.048]);
    for (let i = 0; i < 8; i++) {
      const line = [];
      for (let j = 0; j <= 20; j++) {
        const phi = 0.06 + 3.0 * j / 20;
        const theta = i / 8 * TAU + phi * 1.5;
        line.push(new THREE.Vector3(0.05 * Math.cos(theta) * Math.sin(phi),
          loc[1] + 0.05 * Math.cos(phi), loc[2] + 0.05 * Math.sin(theta) * Math.sin(phi)));
      }
      parts.push(tube(line, 0.0033));
    }
  }
  const strands = materials.hair.clone();
  strands.color.multiplyScalar(0.86);
  strands.roughness = 0.72;
  const locks = new THREE.Mesh(mergeGeometries(parts), strands);
  parts.forEach((part) => part.dispose());
  parent.add(locks);
}

function makeBrows(parent, brow, material, seed, panel) {
  const holders = [];
  for (const sign of [1, -1]) {
    const holder = new THREE.Group();
    parent.add(holder);
    holders.push(holder);
    const vertices = [], colors = [], indices = [], uvs = [];
    for (let i=0; i<brow.length; i++) {
      const [x,y,z] = brow[i];
      const t = i/(brow.length-1);
      const size = panel?.name === 'kevin' ? .0055 : panel ? .0036 : .0023;
      const width = .00025+size*Math.sin(Math.PI*t)**.65*(1.1-.60*t);
      const grain = .88 + .12*Math.sin(seed+i*11.3);
      for (const edge of [-1,0,1]) {
        vertices.push(sign*x,y+edge*width,z + (edge===0 ? .00075 : 0));
        colors.push(grain,grain,grain);
        if (panel) uvs.push(t,.5+.5*edge);
      }
      if (i===brow.length-1) break;
      for (let j=0; j<2; j++) {
        const a=i*3+j;
        indices.push(a,a+3,a+1,a+1,a+3,a+4);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const pigment = material.clone();
    pigment.transparent = true;
    pigment.depthWrite = false;
    pigment.opacity = panel ? .56 : .35;
    if (panel) {
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      pigment.color.set(panel.profile.brow);
      pigment.map = panel.browMap;
    }
    pigment.side=THREE.DoubleSide;
    pigment.vertexColors=true;
    holder.add(new THREE.Mesh(geometry,pigment));
  }
  return holders;
}

let skinRelief;
function skinMaterial(geometry) {
  // Fine, stationary pore relief belongs in the skin's normal response. It
  // fades into the mip chain naturally when the camera leaves a close-up.
  if (!skinRelief) {
    const size = 128;
    const pixels = new Uint8Array(size*size*4);
    let state = 3881;
    function random() { state = (Math.imul(state,1664525)+1013904223)>>>0; return state/4294967296; }
    function pixel(x,y,height) {
      const i = (((y+size)%size)*size+(x+size)%size)*4;
      pixels.set([height,height,height,255],i);
    }
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) pixel(x,y,178+Math.floor(random()*18));
    for (let i=0; i<1650; i++) {
      const x=Math.floor(random()*size), y=Math.floor(random()*size);
      pixel(x,y,96+Math.floor(random()*43)); pixel(x+1,y,157); pixel(x,y+1,165);
    }
    skinRelief = new THREE.DataTexture(pixels,size,size);
    skinRelief.wrapS = skinRelief.wrapT = THREE.RepeatWrapping;
    skinRelief.generateMipmaps = true;
    skinRelief.magFilter = THREE.LinearFilter;
    skinRelief.minFilter = THREE.LinearMipmapLinearFilter;
    skinRelief.needsUpdate = true;
  }
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count*2);
  for (let i=0; i<position.count; i++) {
    uv[i*2] = (position.getX(i)+.61*position.getZ(i))*32;
    uv[i*2+1] = (position.getY(i)+.22*position.getZ(i))*32;
  }
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  return new THREE.MeshStandardMaterial({vertexColors:true,roughness:.63,bumpMap:skinRelief,bumpScale:.00012});
}

function paintFace(geometry, look, seed, upperRim) {
  const positions = geometry.getAttribute('position');
  const lips = geometry.getAttribute('_lip');
  const colors = new Float32Array(positions.count * 3);
  const base = new THREE.Color(look.skin);
  const lip = look.lipstick ? new THREE.Color(look.lipstick) : base.clone().multiply(new THREE.Color(0.94, 0.58, 0.61));
  const whiskers = new THREE.Color(look.hair);
  const paint = new THREE.Color();
  const innerLip = new THREE.Color("#64332e");
  for (let i = 0; i < positions.count; i++) {
    const x = Math.abs(positions.getX(i)), y = positions.getY(i), z = positions.getZ(i);
    const cheek = Math.exp(-(((x-0.047)/0.023)**2 + ((y+0.027)/0.020)**2)) * clamp(z*12, 0, 1);
    const scatter = Math.sin(x*1800+y*1300+z*720+seed);
    paint.copy(base);
    const orbital = Math.exp(-(((x-.028)/.019)**2+((y-.005)/.006)**2))*clamp(z*11,0,1);
    const nose = Math.exp(-((x/.015)**2+((y+.031)/.011)**2))*clamp(z*12,0,1);
    paint.g *= 1 - 0.12*cheek - .085*nose - .060*orbital;
    paint.r *= 1 - .075*orbital;
    paint.b *= 1 - 0.095*cheek - .070*nose;
    paint.multiplyScalar(0.99 + scatter * 0.015);
    if (look.beard && y < 0.005 && z > -0.018) {
      const jawline = -0.065 + 0.071 * (x/0.09) ** 1.7;
      const sideburn = THREE.MathUtils.smoothstep(jawline-y, 0, 0.014);
      const whisker = x < 0.028 && y < -0.036 && y > -0.057 ? 0.58 : 0;
      const amount = Math.max(sideburn, whisker) * (look.beard === 'stubble' ? 0.43 : 0.88);
      paint.lerp(whiskers, amount * (0.94 + 0.06 * scatter));
    }
    paint.lerp(lip, clamp((lips?.getX(i) || 0) * 1.8, 0, 1));
    // Tint the inner cheek behind the lip rim. This small area becomes
    // visible beside the teeth in a three-quarter view with an open jaw.
    if (x<.028 && y<-.029 && y>-.080 && z>.048) {
      let k=1;
      while (k<upperRim.length-1 && positions.getX(upperRim[k])<x) k++;
      const lo=upperRim[k-1], hi=upperRim[k];
      const fraction=clamp((x-positions.getX(lo))/(positions.getX(hi)-positions.getX(lo)),0,1);
      const edgeY=THREE.MathUtils.lerp(positions.getY(lo),positions.getY(hi),fraction);
      const edgeZ=THREE.MathUtils.lerp(positions.getZ(lo),positions.getZ(hi),fraction);
      const inside=THREE.MathUtils.smoothstep(edgeZ-z,.0008,.006);
      paint.lerp(innerLip,inside*(1-THREE.MathUtils.smoothstep(Math.abs(y-edgeY),.005,.015)));
    }
    paint.toArray(colors, i*3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// The mouth cavity terminates on the same animated vertices as the lips.
// From a profile angle a fixed sphere would expose the skin-coloured inner jaw.
function oralLining(face, rims, material) {
  const geometry = face.geometry, pos = geometry.getAttribute('position');
  const width = Math.min(...rims.map(rim => pos.getX(rim.at(-1))));
  const steps = 24;
  const columns = [];
  for (let col = 0; col <= steps; col++) {
    const x = (2*col/steps-1)*width;
    columns.push(rims.map(rim => {
      let hi = 1;
      while (hi < rim.length-1 && pos.getX(rim[hi]) < Math.abs(x)) hi++;
      const lo = rim[hi-1], end = rim[hi];
      const t = (Math.abs(x)-pos.getX(lo))/(pos.getX(end)-pos.getX(lo));
      return { lo, end, t, sign: x<0 ? -1 : 1 };
    }));
  }
  function surface(attribute, basis) {
    const vertices = [];
    const point = ({lo,end,t,sign}) => new THREE.Vector3(
      sign*THREE.MathUtils.lerp(attribute.getX(lo),attribute.getX(end),t),
      THREE.MathUtils.lerp(attribute.getY(lo),attribute.getY(end),t),
      THREE.MathUtils.lerp(attribute.getZ(lo),attribute.getZ(end),t));
    for (const [top, bottom] of columns) {
      const start=point(top), end=point(bottom);
      for (let row=0; row<=4; row++) {
        const t=row/4;
        const v=start.clone().lerp(end,t);
        // The edge overlaps each inner lip by half a millimetre. The throat
        // curves backwards behind the dental arcade at its centre.
        if (basis) {
          v.y += .0007*(1-2*t);
          v.z -= .0005+.012*Math.sin(t*Math.PI);
        }
        vertices.push(v.x,v.y,v.z);
      }
    }
    return new THREE.Float32BufferAttribute(vertices,3);
  }
  const indices = [];
  for (let i=0; i<steps; i++) for (let j=0; j<4; j++) {
    const a=i*5+j;
    indices.push(a,a+1,a+5,a+5,a+1,a+6);
  }
  const inner = new THREE.BufferGeometry();
  inner.setAttribute('position',surface(pos,true));
  inner.setIndex(indices);
  inner.computeVertexNormals();
  inner.morphAttributes.position=geometry.morphAttributes.position.map(delta=>surface(delta,false));
  inner.morphTargetsRelative=true;
  const oral=material.clone();
  oral.side=THREE.DoubleSide;
  oral.roughness=.9;
  const lining=new THREE.Mesh(inner,oral);
  lining.morphTargetInfluences=face.morphTargetInfluences;
  return lining;
}

// Relax only the lower jaw and cheek silhouette. Keep the dental arch,
// lip seams and eyelid loops intact for the expression targets.
function softenJaw(geometry) {
  const { position } = geometry.attributes;
  const triangles = geometry.index.array;
  const neighbors = new Map();
  for (let i = 0; i < triangles.length; i++) {
    const vertex = triangles[i];
    const y = position.getY(vertex);
    const x = Math.abs(position.getX(vertex));
    if (y < -.115 || y > -.006 || x < .032 || position.getZ(vertex) < .003) continue;
    if (!neighbors.has(vertex)) neighbors.set(vertex, new Set());
    const start = i - i%3;
    neighbors.get(vertex).add(triangles[start+(i+1)%3]).add(triangles[start+(i+2)%3]);
  }
  const original = position.clone();
  const sum = new THREE.Vector3(), p = new THREE.Vector3();
  for (let pass = 0; pass < 4; pass++) {
    original.copyArray(position.array);
    for (const [index, ring] of neighbors) {
      sum.set(0,0,0);
      for (const neighbor of ring) sum.add(p.fromBufferAttribute(original, neighbor));
      p.fromBufferAttribute(original, index);
      const influence = THREE.MathUtils.smoothstep(Math.abs(p.x), .032, .048)
        * THREE.MathUtils.smoothstep(p.y, -.115, -.089)
        * THREE.MathUtils.smoothstep(-p.y, .006, .032);
      p.lerp(sum.divideScalar(ring.size), .64*influence);
      position.setXYZ(index,p.x,p.y,p.z);
    }
  }
}

export async function installPortrait({ head, look, materials, seed, stillNeeded }) {
  if (portraits[look.portrait || look.model] || look.faceShape) {
    try {
      return await installCastHead({head,look,materials,seed,stillNeeded});
    } catch (error) {
      console.warn('Using the compact portrait fallback.',error);
    }
  }
  const shape = look.faceShape || (look.lashes || look.top === 'dress' || look.top === 'blazer' ? 'oval' : 'broad');
  const [source, complexion] = await Promise.all([load(shape), loadComplexion(look, shape)]);
  if (!source || !stillNeeded()) {
    complexion?.dispose();
    return null;
  }
  const group = new THREE.Group();
  group.name = 'Anatomical portrait';
  const geometry = source.geometry.clone();
  const panel = fitPanel(geometry,source.userData,look);
  const guide = panel?.guide || source.userData;
  // Lift the skull off the shirt and taper the mandible toward the chin.
  // Lengthen only the exposed neck; the lowest skin ring stays inside the collar.
  const points = geometry.attributes.position;
  const lift = panel ? .004 : .005;
  group.position.y = lift;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const base = 1 - THREE.MathUtils.smoothstep(y,-.160,-.079);
    const jaw = Math.exp(-(((y+.071)/.033)**2)) * THREE.MathUtils.smoothstep(z,-.025,.045);
    const neckTaper = look.lashes ? .23 : .12;
    points.setXYZ(i,x*(1-.062*jaw-neckTaper*base), y-lift*base, z*(1-.13*base)-.004*base);
  }
  softenJaw(geometry);
  geometry.computeVertexNormals();
  // Blendshape normals must follow lip roll, jaw movement and lid closure.
  // Build each relative normal once, using the fitted skin as the basis.
  const posed = new THREE.BufferGeometry();
  posed.setIndex(geometry.index);
  const vertices = points.clone();
  posed.setAttribute('position', vertices);
  geometry.morphAttributes.normal = geometry.morphAttributes.position.map(delta => {
    for (let i = 0; i < vertices.array.length; i++) vertices.array[i] = points.array[i] + delta.array[i];
    posed.computeVertexNormals();
    const normals = posed.attributes.normal.clone();
    for (let i = 0; i < normals.array.length; i++) normals.array[i] -= geometry.attributes.normal.array[i];
    return normals;
  });
  const pigment = panel && complexion ? {...look, skin:'#ffffff', lipstick:'#ffffff', beard:null} : look;
  paintFace(geometry, pigment, seed, guide.lipRims[0]);
  const skin = skinMaterial(geometry);
  skin.map = complexion;
  if (panel) {
    skin.roughness = .56;
    materials.eyeWhite.color.set('#bbb1a8');
    materials.iris.color.set(panel.profile.iris);
    materials.teeth.color.set('#d9cbbf');
  }
  const positions = geometry.getAttribute('position');
  const indices = new Uint16Array(positions.count*4);
  const weights = new Float32Array(positions.count*4);
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i), z = positions.getZ(i);
    const jaw = THREE.MathUtils.smoothstep(z,.005,.064);
    const anchor = 1-THREE.MathUtils.smoothstep(y,-.147-lift,-.064-.045*jaw);
    indices[i*4+1] = 1;
    weights[i*4] = 1-anchor; weights[i*4+1] = anchor;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights,4));
  const face = new THREE.SkinnedMesh(geometry, skin);
  const skull = new THREE.Bone(), neckBase = new THREE.Bone();
  face.add(skull, neckBase);
  face.bind(new THREE.Skeleton([skull,neckBase]));
  face.morphTargetDictionary = source.morphTargetDictionary;
  group.add(face);
  const { eyes, brow, scalp, mouth, lipRims } = guide;
  const glasses = panel?.name === 'kevin' ? null : look.glasses;
  group.add(oralLining(face,lipRims,materials.mouthInside));
  const eyeRadius = panel ? .0144 : .0148;
  const irisGroups = [];
  for (const center of eyes) {
    ball(group, materials.eyeWhite, center, [eyeRadius, eyeRadius, eyeRadius]);
    const iris = new THREE.Group();
    iris.position.fromArray(center);
    group.add(iris);
    irisGroups.push(iris);
    ball(iris, materials.pupil, [0, 0, eyeRadius * 0.94], [0.00645, 0.00645, 0.0009]);
    ball(iris, materials.iris, [0, 0, eyeRadius], [0.00595, 0.00595, 0.0008]);
    ball(iris, materials.pupil, [0, 0, eyeRadius + 0.001], [0.0031, 0.0031, 0.00045]);
    const catchY = .00185;
    ball(iris, materials.catchlight, [-.0021, catchY, eyeRadius + .00115], [.00088, .00072, .00036]);
    if (glasses) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0016, 8, 32), materials.frame);
      frame.position.set(center[0], center[1], center[2]+0.026);
      frame.scale.set(1.18, look.glasses === 'round' ? 1 : 0.72, 1);
      group.add(frame);
      const side = Math.sign(center[0]);
      group.add(new THREE.Mesh(tube([
        new THREE.Vector3(side*0.059, 0.017, center[2]+0.025),
        new THREE.Vector3(side*0.079, 0.021, center[2]+0.014),
        new THREE.Vector3(side*0.087, 0.013, -0.009)], 0.0015), materials.frame));
    }
  }
  if (glasses) {
    group.add(new THREE.Mesh(tube([new THREE.Vector3(-0.006, 0.016, eyes[0][2]+0.026),
      new THREE.Vector3(0, 0.019, eyes[0][2]+0.028),
      new THREE.Vector3(0.006, 0.016, eyes[0][2]+0.026)], 0.0014), materials.frame));
  }
  if (look.earrings || panel?.name === 'daymond') {
    for (const side of [-1, 1]) {
      const stud = panel?.name === 'daymond';
      const p = new THREE.Vector3(side*(stud ? .080 : panel ? .073 : .085), panel ? -.024 : -.015, .006);
      if (panel) panel.fit(p);
      if (stud) {
        const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(.0033),
          new THREE.MeshStandardMaterial({color:'#edf4ff', metalness:.41, roughness:.14}));
        gem.position.copy(p);
        group.add(gem);
      } else {
        ball(group, materials.pearl, p.toArray(), [.006,.006,.006]);
      }
    }
  }
  if (panel) {
    if (panel.name === 'lori' || panel.name === 'barbara') {
      dressHair(face, [], panel.name === 'barbara', eyes[0][1], skull, neckBase, true);
    }
    panelHair(group,panel,(theta,phi,offset) => panel.fit(makeScalp(scalp,theta,phi,offset)),hairFibres);
  } else {
    styleHair(group, look, materials, scalp, seed);
  }
  const brows = makeBrows(group, brow, materials.brow, seed, panel);
  const mouthY = mouth[1]+0.002;
  const teethZ = mouth[2]-(panel ? .0045 : .002);

  const crowns = [];
  for (let i = 0; i < 8; i++) {
    const x = (i-3.5)*(panel ? .0066 : .0061);
    const tooth = new RoundedBoxGeometry(panel ? .00695 : .0061, panel ? .011 : .0075, 0.0035, 2, 0.0007);
    tooth.translate(x, mouthY, teethZ - 0.002 - 0.010*(x/0.025)**2);
    if (panel) {
      // Curve each crown around the same arc. This keeps the adjacent
      // incisors together when the camera moves to a three-quarter view.
      const { position, normal } = tooth.attributes;
      const n = new THREE.Vector3();
      for (let j = 0; j < position.count; j++) {
        const side = position.getX(j);
        position.setZ(j, position.getZ(j) + 16*(x*x - side*side));
        n.fromBufferAttribute(normal, j);
        n.x += 32*side*n.z;
        n.normalize();
        normal.setXYZ(j,n.x,n.y,n.z);
      }
    }
    crowns.push(tooth);
  }
  const teeth = new THREE.Mesh(mergeGeometries(crowns), materials.teeth);
  teeth.scale.x = panel?.profile.lipWidth || 1;
  group.add(teeth);
  crowns.forEach((part) => part.dispose());
  const variation = panel ? 0 : Math.sin(seed*7.5+look.suit.charCodeAt(2));
  group.scale.set(1 + 0.035*variation, 1 - 0.025*variation, 1);
  group.traverse((part) => { if (part.isMesh) part.castShadow = !panel || !part.material.transparent; });
  head.add(group);
  const pivot = head.parent, neck = pivot.parent, socket = neck.parent;
  const bindPosition = new THREE.Vector3().copy(neck.position).add(pivot.position).add(head.position)
    .addScaledVector(group.position,head.scale.y);
  bindPosition.z -= pivot.position.z;
  const bindFrame = new THREE.Matrix4().compose(bindPosition,new THREE.Quaternion(),
    new THREE.Vector3().multiplyVectors(head.scale,group.scale));
  neckBase.matrixAutoUpdate = false;
  return {
    update({ yaw, pitch, mouth, round, blink, smile, frown, brow: lift }) {
      const keys = face.morphTargetDictionary;
      const relaxedSmile = (panel?.profile.smile || 0)*(1-smile)*(1-frown);
      const grin = panel ? Math.max(0, smile-.025) : 0;
      const daymond = panel?.name === 'daymond';
      face.morphTargetInfluences[keys.mouthOpen] = mouth*(panel?.profile.jawTravel || (.94+.08*variation)) - .21*relaxedSmile + (daymond ? .48 : .20)*grin*(1-mouth);
      teeth.visible = mouth > .085 || grin > .12;
      face.morphTargetInfluences[keys.round] = round;
      // The clavicle end stays in chest space even as both neck joints rotate.
      face.updateWorldMatrix(true,false);
      neckBase.matrix.copy(face.matrixWorld).invert().multiply(socket.matrixWorld).multiply(bindFrame);
      neckBase.matrixWorldNeedsUpdate = true;
      const lid = (panel?.profile.lid ?? .065) + (daymond ? .30 : .24)*grin;
      face.morphTargetInfluences[keys.blink] = THREE.MathUtils.lerp(lid,1,blink);
      face.morphTargetInfluences[keys.smile] = smile + relaxedSmile;
      face.morphTargetInfluences[keys.frown] = frown;
      for (const eye of irisGroups) eye.rotation.set((panel ? .075 : .03)-pitch, yaw, 0);
      for (const holder of brows) holder.position.y = lift;
    },
  };
}

import * as THREE from "three";

// Project an original pigment/relief map onto the fitted face, in millimetres
// about the eyes. UVs move with the expression and skin weights; no picture
// is projected from the camera and no photo is loaded at runtime.
const actors = {
  barbara: { eye: 1.570, cheek: 30, temple: 0.03, folds: 1.25, flush: 0.8, seed: 31 },
  kevin: { eye: 1.638, cheek: 31.5, temple: 0.061, folds: 1, flush: 0.75, seed: 35 },
  lori: { eye: 1.584, cheek: 30, temple: 0.03, folds: 0.41, flush: 0.76, seed: 67 },
  mark: { eye: 1.620, cheek: 32, temple: 0.040, folds: 0.84, flush: 0.64, seed: 19 },
};
const neutral = 198;
const span = 220;
const top = 96;
const maps = new Map();

function paint(name, { cheek, flush, folds, seed }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d");
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = `rgb(${neutral},${neutral},${neutral})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / span;
  ctx.scale(scale, -scale);
  ctx.translate(span / 2, -top);
  // A feathered patch of pigment, with radii independent of face resolution.
  function wash(x, y, rx, ry, rgb, opacity) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const brush = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    brush.addColorStop(0, `rgba(${rgb},${opacity})`);
    brush.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = brush;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  // Two soft shoulders, a valley and a narrow lit edge, tapering at both
  // ends. One texture supplies the fine relief and the crease's local color.
  function fold(x0, y0, ax, ay, bx, by, x1, y1, width, strength) {
    const path = new Path2D();
    path.moveTo(x0, y0);
    path.bezierCurveTo(ax, ay, bx, by, x1, y1);
    function stroke(rgb, w, a) {
      const ink = ctx.createLinearGradient(x0, y0, x1, y1);
      const peak = a * folds * strength;
      ink.addColorStop(0, `rgba(${rgb},0)`);
      ink.addColorStop(0.23, `rgba(${rgb},${peak})`);
      ink.addColorStop(0.65, `rgba(${rgb},${peak * 0.8})`);
      ink.addColorStop(1, `rgba(${rgb},0)`);
      ctx.strokeStyle = ink;
      ctx.lineWidth = width * w;
      ctx.stroke(path);
    }
    stroke("71,37,39", 3.5, 0.09);
    stroke("71,37,39", 1.4, 0.24);
    stroke("71,37,39", 0.58, 0.25);
    ctx.save();
    ctx.translate(0.18 * width, -1.08 * width);
    stroke("255,244,240", 1.25, 0.53);
    ctx.restore();
  }

  const male = name === "kevin" || name === "mark";
  wash(0,-37,22,17,"238,114,114",0.41 * flush);
  wash(0,43,67,43,"237,203,186",0.28);
  if (name === "lori") wash(0,-12,91,109,"174,129,79",0.44);
  wash(0,-15,5,16,"255,236,233",0.38);
  wash(0,-51,4,9,"128,81,62",0.24);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    wash(cheek+10,-29,36,30,"252,101,124",0.22 * flush);
    wash(cheek,-8,23,12,"118,95,119",0.42);
    wash(cheek+4,-17,15,9,"254,224,224",0.4);
    wash(16,-4,10,15,"101,53,52",0.45);
    wash(57,-39,21,22,"131,89,81",0.28);
    wash(69,5,19,53,"90,67,63",0.32);
    if (male) {
      // A cooler cast on a clean-shaven jaw.
      wash(28,-75,37,37,"95,136,161",0.27);
      wash(cheek,5,23,11,"65,40,29",0.66);
      if (name === "kevin") wash(28,13,21,4,"38,29,25",0.72);
      wash(cheek-4,-4,14,5,"99,55,43",0.23);
    } else {
      wash(cheek+5,4,20,10,"64,49,55",name === "lori" ? 0.6 : 0.46);
      wash(cheek+9,-1,10,5,"37,28,32",0.66);
      wash(cheek,-2,18,5,"43,22,30",0.59);
      if (name === "barbara") {
        fold(35,-27,44,-24,48,-18,52,-14,0.88,0.77);
        fold(36,-36,44,-37,50,-30,51,-27,0.72,0.47);
      }
      fold(14,-37,17,-43,34,-48,34,-73,1.02,0.96);
      fold(18,-9,29,-17,39,-11,44,-8,0.78,0.74);
    }
    const c = cheek + 13, h = side * 0.75;
    fold(c,-1,c+4,2,c+9,2+h,c+17,5,0.68,0.83);
    fold(c,-2,c+8,0,c+13,-4+h,c+21,-3,0.75,1);
    fold(c-1,-4,c+5,-3,c+8,-8+h,c+17,-11,0.64,0.88);
    fold(c-3,-6,c+3,-7,c+5,-11+h,c+11,-15,0.48,0.68);
    fold(cheek-11,-5,cheek-3,-10,cheek+9,-6,cheek+12,-5,0.48,0.69);
    fold(5,9,9,16,4,23+h,13,31,1.1,male ? 0.87 : 0.42);
    if (name === "mark") {
      fold(44,-37,39,-52,34,-58,36,-77,1.3,0.58);
    } else if (name === "kevin" || name === "barbara") {
      fold(38,-49,42,-62,31,-77,34,-81,0.67,0.65);
      fold(34,-53,39,-68,28,-75,30,-91,0.92,0.78);
    }
    ctx.restore();
  }
  if (male) {
    fold(-42,35,-9,25,18,38,37,32,0.74,0.72);
    fold(-51,44,-16,37,24,49,55,41,0.84,0.67);
    fold(-24,50,0,46,18,54,37,51,0.62,0.64);
  }

  // Patches of sun colour and fine pores. Fade to neutral where the face
  // meets the ears, scalp and neck, including the clamped texel border.
  for (let i = 0; i < 270; i++) {
    wash((rand()-.5)*138, rand()*142-75, 2+rand()*8, 2+rand()*5,
      rand()<0.46 ? "242,103,97" : "240,226,222", 0.07+rand()*0.11);
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let v = 1; v < canvas.height-1; v++) {
    const y = (top - v/scale + 6)/110;
    for (let u = 1; u < canvas.width-1; u++) {
      const x = (u/scale-span/2)/88;
      const gain = THREE.MathUtils.clamp((1-x*x-y*y)*5, 0, 1);
      const j = (v*canvas.width+u)*4;
      const grain = (rand() + rand() - 1) * (male ? 26 : 18);
      for (let k = 0; k < 3; k++) data[j+k] = neutral + (data[j+k] + grain - neutral) * gain;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = name + " skin relief";
  return tex;
}

export function fitComplexion(mesh) {
  if (!mesh.isSkinnedMesh || !/anatomical_(face|head)/i.test(mesh.name) || typeof document === "undefined") return;
  const name = Object.keys(actors).find(key => mesh.name.toLowerCase().includes(key));
  if (!name || mesh.material.map) return;
  const actor = actors[name];
  if (!maps.has(name)) maps.set(name, paint(name, actor));
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const coords = new Float32Array(2*pos.count);
  for (let i = 0; i < pos.count; i++) {
    // Beyond the temple, reach the neutral margin at the back of the ear.
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const side = Math.max(0, actor.temple - z);
    coords[2*i] = 0.5 + (x + Math.sign(x)*side)*1000/span;
    coords[2*i+1] = z < -0.025 ? 0 : 1 - (top - (y-actor.eye)*1000)/span;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(coords,2));
  const mat = mesh.material = mesh.material.clone();
  mat.map = mat.bumpMap = maps.get(name);
  mat.bumpScale = 0.76;
  mat.color.multiplyScalar(255/neutral);
  if (mesh.userData.skinPigment) mesh.userData.skinPigment = mesh.userData.skinPigment.map(x=>x*255/neutral);
}

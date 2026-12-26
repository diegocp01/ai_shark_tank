// Canvas-painted textures for the 3D studio: outfit fronts, the rug, the
// product display board, the neon sign, and wood/marble surfaces.

import * as THREE from "three";
import { iconSvg } from "../icons.js";

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")];
}

function toTexture(canvas, { repeat = null, srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);

  if (srgb) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }

  texture.anisotropy = 8;

  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }

  return texture;
}

export function shadeHex(hex, amount) {
  const color = new THREE.Color(hex);
  const target = amount < 0 ? new THREE.Color(0, 0, 0) : new THREE.Color(1, 1, 1);
  return `#${color.lerp(target, Math.abs(amount)).getHexString()}`;
}

function seeded(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polygon(context, points, fill) {
  context.beginPath();
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
  context.fillStyle = fill;
  context.fill();
}

function fabricNoise(context, width, height, seed, alpha = 0.05) {
  const random = seeded(seed);

  for (let index = 0; index < 2600; index += 1) {
    const x = random() * width;
    const y = random() * height;
    context.fillStyle = random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    context.fillRect(x, y, 1 + random() * 3, 1);
  }
}

// Wraps around the torso lathe: x = around the body (front center at 512),
// y = top (shoulders) to bottom (waist).
export function outfitTexture(look, accent) {
  const [canvas, context] = makeCanvas(1024, 512);
  const cx = 512;
  const base = look.suit;
  context.fillStyle = base;
  context.fillRect(0, 0, 1024, 512);
  fabricNoise(context, 1024, 512, 7);

  // Side seams catch a little shadow.
  const seam = context.createLinearGradient(0, 0, 1024, 0);
  seam.addColorStop(0, "rgba(0,0,0,0.25)");
  seam.addColorStop(0.25, "rgba(0,0,0,0)");
  seam.addColorStop(0.75, "rgba(0,0,0,0)");
  seam.addColorStop(1, "rgba(0,0,0,0.25)");
  context.fillStyle = seam;
  context.fillRect(0, 0, 1024, 512);

  const lapels = (depth = 330) => {
    polygon(context, [[cx - 64, 0], [cx - 130, 0], [cx - 96, 60], [cx - 118, 92], [cx - 16, depth], [cx - 4, depth - 40]], shadeHex(base, -0.28));
    polygon(context, [[cx + 64, 0], [cx + 130, 0], [cx + 96, 60], [cx + 118, 92], [cx + 16, depth], [cx + 4, depth - 40]], shadeHex(base, -0.28));
    context.strokeStyle = shadeHex(base, 0.12);
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(cx - 118, 92);
    context.lineTo(cx - 16, depth);
    context.moveTo(cx + 118, 92);
    context.lineTo(cx + 16, depth);
    context.stroke();
  };
  const pocketSquare = () => {
    polygon(context, [[cx + 150, 150], [cx + 196, 136], [cx + 200, 158], [cx + 154, 170]], accent);
    context.fillStyle = "rgba(0,0,0,0.25)";
    context.fillRect(cx + 140, 168, 74, 5);
  };
  const finPin = () => {
    context.beginPath();
    context.moveTo(cx - 96, 150);
    context.bezierCurveTo(cx - 92, 128, cx - 80, 116, cx - 64, 112);
    context.bezierCurveTo(cx - 70, 124, cx - 72, 138, cx - 70, 150);
    context.closePath();
    context.fillStyle = accent;
    context.fill();
  };
  const buttons = (y) => {
    for (const offset of [0, 70]) {
      context.beginPath();
      context.arc(cx, y + offset, 7, 0, Math.PI * 2);
      context.fillStyle = shadeHex(base, -0.45);
      context.fill();
    }
  };

  switch (look.top) {
    case "turtleneck": {
      context.strokeStyle = "rgba(0,0,0,0.08)";
      context.lineWidth = 3;

      for (let x = 0; x < 1024; x += 14) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, 512);
        context.stroke();
      }

      context.strokeStyle = "#e8c15a";
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(cx - 60, 0);
      context.quadraticCurveTo(cx, 170, cx + 60, 0);
      context.stroke();
      polygon(context, [[cx, 150], [cx + 16, 182], [cx - 16, 182]], accent);
      break;
    }
    case "dress": {
      // Solid dress with a soft V neckline and a fine gold chain.
      polygon(context, [[cx - 82, 0], [cx + 82, 0], [cx, 210]], shadeHex(look.skin, -0.04));
      context.strokeStyle = shadeHex(base, -0.25);
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(cx - 82, 0);
      context.lineTo(cx, 210);
      context.lineTo(cx + 82, 0);
      context.stroke();
      context.strokeStyle = "#e8c15a";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(cx - 46, 0);
      context.quadraticCurveTo(cx, 110, cx + 46, 0);
      context.stroke();
      context.fillStyle = "rgba(0,0,0,0.12)";
      context.fillRect(0, 330, 1024, 14);
      break;
    }
    case "blazer":
      polygon(context, [[cx - 70, 0], [cx + 70, 0], [cx, 300]], "#e6ddd2");
      lapels(340);
      pocketSquare();
      finPin();
      buttons(380);
      break;
    case "open-collar":
      polygon(context, [[cx - 76, 0], [cx + 76, 0], [cx, 300]], "#e2e6eb");
      polygon(context, [[cx - 40, 0], [cx + 40, 0], [cx, 150]], shadeHex(look.skin, -0.05));
      polygon(context, [[cx - 76, 0], [cx - 30, 0], [cx - 54, 90]], "#ffffff");
      polygon(context, [[cx + 76, 0], [cx + 30, 0], [cx + 54, 90]], "#ffffff");
      context.strokeStyle = "#e8c15a";
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(cx - 34, 6);
      context.quadraticCurveTo(cx, 120, cx + 34, 6);
      context.stroke();
      lapels(340);
      finPin();
      buttons(380);
      break;
    case "suit":
    default:
      polygon(context, [[cx - 64, 0], [cx + 64, 0], [cx, 280]], "#dfe4ea");
      polygon(context, [[cx - 66, 0], [cx - 8, 0], [cx - 40, 70]], "#eceff3");
      polygon(context, [[cx + 66, 0], [cx + 8, 0], [cx + 40, 70]], "#eceff3");
      polygon(context, [[cx - 15, 18], [cx + 15, 18], [cx + 11, 52], [cx - 11, 52]], shadeHex(look.tie || accent, -0.25));
      polygon(context, [[cx - 11, 52], [cx + 11, 52], [cx + 22, 250], [cx, 284], [cx - 22, 250]], look.tie || accent);
      context.strokeStyle = "rgba(0,0,0,0.12)";
      context.lineWidth = 3;

      for (let y = 80; y < 260; y += 26) {
        context.beginPath();
        context.moveTo(cx - 22, y);
        context.lineTo(cx + 22, y + 14);
        context.stroke();
      }

      lapels(330);
      pocketSquare();
      finPin();
      buttons(370);
      break;
  }

  // Waist shadow.
  const waist = context.createLinearGradient(0, 380, 0, 512);
  waist.addColorStop(0, "rgba(0,0,0,0)");
  waist.addColorStop(1, "rgba(0,0,0,0.22)");
  context.fillStyle = waist;
  context.fillRect(0, 380, 1024, 132);

  return toTexture(canvas);
}

export function surfaceTexture(kind = "leather") {
  const [canvas, ctx] = makeCanvas(512, 512);
  const random = seeded(kind === "leather" ? 42 : 19);
  const image = ctx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const noise = random();
      const weave = kind === "fabric" ? (x % 4 < 2 ? 18 : -18) + (y % 4 < 2 ? 12 : -12) : 0;
      const grain = kind === "wood" ? Math.sin(y * 1.8 + Math.sin(x * 0.03) * 2) * 18 : 0;
      const v = Math.round(180 + noise * 65 + weave + grain);
      const i = (y * 512 + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  if (kind === "leather") {
    ctx.strokeStyle = "rgba(45,45,45,0.2)"; ctx.lineWidth = 0.65;
    for (let i = 0; i < 1600; i++) {
      const x = random() * 512, y = random() * 512;
      ctx.beginPath(); ctx.ellipse(x, y, 1 + random() * 3, 1 + random() * 2, random() * 3, 0, Math.PI * 2); ctx.stroke();
    }
  }
  return toTexture(canvas, { repeat: kind === "fabric" ? [10, 10] : [2, 2], srgb: false });
}

export function rugTexture() {
  const [canvas, c] = makeCanvas(1024, 720);
  const random = seeded(11);
  const gold = "#c99e67", ochre = "#b98154", blue = "#29334a", jade = "#578080";
  const ivory = "#e5ca9d", rust = "#984e3c", wine = "#6f3031", ink = "#311d22";
  // Alternating guard stripes, a double floral meander and a lobed medallion.
  // Keep the details in the weave rather than adding geometry under the feet.
  for (const [gap, dye] of [[0,ink],[4,gold],[6,wine],[15,ochre],[18,blue],
    [73,ochre],[76,wine],[86,ivory],[89,blue],[96,gold],[98,rust],[101,wine]]) {
    c.fillStyle = dye;
    c.fillRect(gap,gap,1024-2*gap,720-2*gap);
  }
  function flower(x,y,r,base,petal,eye,count=8) {
    c.save();
    c.translate(x,y);
    c.scale(r,r);
    c.beginPath();
    for(let j=0;j<4*count;j++){
      const a=(Math.PI/2)*j/count;
      const d=[1,.75,.59,.75][j%4];
      c.lineTo(d*Math.cos(a),d*Math.sin(a));
    }
    c.closePath();
    c.fillStyle=base;c.fill();c.lineWidth=.064;c.strokeStyle=eye;c.stroke();
    c.fillStyle=petal;
    c.beginPath();
    for(let k=0;k<count;k++){
      c.moveTo(.67,0);
      c.ellipse(.45,0,.22,.115,0,0,Math.PI*2);
      c.rotate(Math.PI*2/count);
    }
    c.fill();
    c.fillStyle=eye;
    c.beginPath();c.arc(0,0,.205,0,Math.PI*2);c.fill();
    c.restore();
  }
  function vine(x,y,len,angle,n) {
    c.save();c.translate(x,y);c.rotate(angle);
    const d=len/n;
    for(let i=0;i<n;i++) {
      const s=i%2?1:-1;
      c.strokeStyle=ochre;c.lineWidth=2.4;
      c.beginPath();c.moveTo(0,0);
      c.bezierCurveTo(d*.35,s*26,d*.65,s*26,d,0);c.stroke();
      polygon(c,[[d*.36,0],[d*.5,-s*18],[d*.64,0],[d*.5,s*9]],jade);
      flower(0,0,18,i%2?rust:ochre,i%2?gold:wine,ivory);
      c.translate(d,0);
    }
    c.restore();
  }
  for(const y of [46,674]) vine(46,y,932,0,18);
  for(const x of [46,978]) vine(x,46,628,Math.PI/2,12);
  for (let i=0;i<106;i++) for (const y of [10,81,639,710]) {
    c.fillStyle=gold;c.fillRect(i*9.6+6,y,4,2);
  }
  for (let j=0;j<74;j++) for (const x of [10,81,943,1014]) {
    c.fillStyle=gold;c.fillRect(x,j*9.6+6,2,4);
  }
  for (let row=-5;row<=5;row++) for (let col=-8;col<=8;col++) {
    const x=512+col*46, y=360+row*45;
    const alt=(row+col)%2;
    flower(x,y,alt?8:16,alt?rust:blue,alt?gold:jade,alt?ochre:gold,alt?4:8);
    if(row===5 || col===8)continue;
    for (const s of [1,-1]) {
      c.strokeStyle=rust;c.lineWidth=2;
      c.beginPath();c.moveTo(x,y+22.5*(1-s));
      c.bezierCurveTo(x+27,y+24,x+16,y+19,x+46,y+22.5*(1+s));c.stroke();
    }
  }
  for(const [x,y] of [[181,183],[843,183],[181,537],[843,537]]){
    flower(x,y,80,blue,jade,ochre,12);flower(x,y,33,rust,ivory,ochre);
  }
  c.translate(512,360);
  c.scale(1.4,1);
  flower(0,0,233,blue,rust,gold,24);
  flower(0,0,146,jade,blue,ivory,16);
  flower(0,0,93,wine,gold,ochre,12);
  flower(0,0,42,blue,ivory,gold);
  c.resetTransform();
  for(let y=0;y<720;y+=2) {
    c.fillStyle=y%4?"#ffe4b91c":"#2e151831";
    c.fillRect(0,y,1024,1);
  }
  for(let x=0;x<1024;x+=2){
    c.fillStyle=random()>.4?"#ffdeaa1b":"#2f191b47";
    c.fillRect(x,0,1,720);
  }
  return toTexture(canvas);
}

// A board's cathedral grain bends around knots. Staggered ends and a narrow
// bevel vary the reflections without adding seams to the stage geometry.
export function woodTexture({ base = "#65432f", seed = 3, planks = true } = {}) {
  const [canvas, context] = makeCanvas(1024, 512);
  const random = seeded(seed);
  context.fillStyle = base;
  context.fillRect(0, 0, 1024, 512);
  const rows = planks ? 8 : 2;
  for (let row = 0; row < rows; row++) {
    const height = 512 / rows;
    const top = row * height;
    context.save();
    context.beginPath(); context.rect(0, top, 1024, height); context.clip();
    context.fillStyle = `rgba(255,210,153,${random()*0.12})`;
    context.fillRect(0, top, 1024, height);
    const knotX = random() * 1024, knotY = top + height * random();
    for (let line = 0; line < height * 2; line++) {
      const y = top + line / 2;
      const bend = 0.7 + Math.max(0, 1 - Math.abs(y - knotY) / 32) * 16;
      context.beginPath();
      for (let x = 0; x <= 1024; x += 8) {
        const t = Math.PI * 2 * (x - knotX) / 1024;
        const grain = y + bend * Math.pow((Math.cos(t) + 1) / 2, 12) + Math.sin(t*2 + row)*2;
        if (x) context.lineTo(x, grain); else context.moveTo(x, grain);
      }
      context.strokeStyle = line % 5 ? `rgba(23,10,7,${0.03+random()*0.16})` : 'rgba(255,202,137,.25)';
      context.lineWidth = 0.5 + random();
      context.stroke();
    }
    if (planks) {
      const end = Math.round(random() * 1024);
      context.fillStyle = 'rgba(25,12,10,.7)';
      context.fillRect(0, top, 1024, 1.8); context.fillRect(end,top,1.8,height);
      context.fillStyle = 'rgba(255,207,152,.26)';
      context.fillRect(0, top+2, 1024, 1); context.fillRect(end+2,top,1,height);
    }
    context.restore();
  }
  return toTexture(canvas, {repeat: [1, 1]});
}

export function leatherTexture() {
  const [canvas, ctx] = makeCanvas(192,192);
  ctx.fillStyle = '#e7ddcc'; ctx.fillRect(0,0,192,192);
  const random = seeded(13);
  for (let i = 0; i < 4800; i++) {
    const x=random()*192, y=random()*192;
    ctx.fillStyle = 'rgba(65,42,28,.15)';
    ctx.fillRect(x, y, 0.8+random()*2.3, 0.9);
    ctx.fillStyle = 'rgba(255,248,222,.29)';
    ctx.fillRect(x,y+1.15,1.7,0.8);
  }
  return toTexture(canvas, {repeat: [3,3]});
}

export function skylineTexture() {
  const map = new THREE.TextureLoader().load("/waterfront.jpg");
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function marbleTexture() {
  const [canvas, context] = makeCanvas(512, 512);
  context.fillStyle = "#efece7";
  context.fillRect(0, 0, 512, 512);
  const random = seeded(5);

  for (let index = 0; index < 18; index += 1) {
    context.strokeStyle = `rgba(120,115,110,${0.08 + random() * 0.14})`;
    context.lineWidth = 0.6 + random() * 2;
    context.beginPath();
    let x = random() * 512;
    let y = 0;
    context.moveTo(x, y);

    while (y < 512) {
      x += random() * 40 - 20;
      y += 20 + random() * 30;
      context.lineTo(x, y);
    }

    context.stroke();
  }

  return toTexture(canvas);
}

export function signTexture() {
  const [canvas, c] = makeCanvas(1024, 256);
  c.font = "900 118px Arial, sans-serif";
  c.textBaseline = "alphabetic";
  const width = c.measureText("AI").width;
  const start = (1024-width-40-c.measureText("SHARK TANK").width)/2;
  const silver = ["#fcffff","#d5e5f1","#819cb5","#deebf6","#f8ffff"];
  const gold = ["#ffedc3","#ffe5a5","#b68141","#e6bc75","#ffebbf"];
  for(const [word,x,colors] of [["AI",start,gold],["SHARK TANK",start+width+40,silver]]) {
    const metal = c.createLinearGradient(x,82,x+4,172);
    colors.forEach((color,i)=>metal.addColorStop([0,.35,.57,.72,1][i],color));
    c.shadowColor=colors[2]+"88";
    c.shadowBlur=14;
    c.fillStyle=colors[2];
    c.fillText(word,x,176);
    c.shadowBlur=0;
    c.fillStyle=metal;
    c.fillText(word,x,170);
    c.lineWidth=1.8;
    c.strokeStyle=colors[0];c.strokeText(word,x,170);
  }
  return toTexture(canvas);
}

// A lateral aquarium backing, with a submerged reef and fractured shafts
// from the surface. The entrance has its own end pane so it reads from head-on.
export function hallTexture() {
  const [canvas, ctx] = makeCanvas(768,384);
  const g=ctx.createLinearGradient(0,0,0,384);
  g.addColorStop(0,'#99d6d7');g.addColorStop(0.09,'#438aa4');g.addColorStop(0.42,'#155470');g.addColorStop(1,'#092c3a');
  ctx.fillStyle=g;ctx.fillRect(0,0,768,384);
  const random=seeded(502);
  ctx.save();
  for(let i=0;i<45;i++){
    const x=random()*1000-65,w=5+random()*28;
    const ray=ctx.createLinearGradient(0,0,0,338);
    ray.addColorStop(0,'rgba(220,253,247,.10)');ray.addColorStop(1,'rgba(192,241,245,0)');
    ctx.fillStyle=ray;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+w,0);ctx.lineTo(x+w-95,350);ctx.lineTo(x-150,350);ctx.fill();
  }
  for(let tier=0;tier<3;tier++) {
    const y=289+tier*27;
    ctx.fillStyle=['#19485c','#103a4e','#092b38'][tier];
    ctx.beginPath();ctx.moveTo(0,384);
    for(let x=0;x<=768;x+=6) ctx.lineTo(x,y-13*Math.sin(x*0.035+tier)-8*Math.sin(x*0.013)+random()*6);
    ctx.lineTo(768,384);ctx.fill();
  }
  // Fine suspended particles and shoals sit behind the moving foreground fish.
  for(let i=0;i<560;i++){
    ctx.fillStyle=`rgba(191,232,225,${0.03+random()*0.16})`;
    ctx.fillRect(random()*768,random()*384,.7+random()*1.8,1);
  }
  ctx.fillStyle='#20526a';
  for(let i=0;i<60;i++){
    const x=100+random()*360,y=150+Math.sin(x*.015)*18+random()*57;
    ctx.beginPath();ctx.ellipse(x,y,3.8,1.2,-.12,0,Math.PI*2);ctx.fill();polygon(ctx,[[x-3,y],[x-6,y-1.8],[x-6,y+2]],'#20526a');
  }
  ctx.restore();
  return toTexture(canvas);
}

export function contactTexture() {
  const [canvas, ctx] = makeCanvas(96,96);
  const gradient = ctx.createRadialGradient(48,48,3,48,48,47);
  gradient.addColorStop(0,'rgba(13,14,17,.62)');
  gradient.addColorStop(.48,'rgba(16,13,13,.34)');
  gradient.addColorStop(1,'rgba(16,13,13,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  return toTexture(canvas);
}

function wrapText(context, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;

    if (context.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }

  if (line) {
    lines.push(line);
  }

  return lines;
}

// The founder's product display, like the boards founders roll into the tank.
export function createBoardTexture() {
  const [canvas, context] = makeCanvas(1024, 1280);
  const texture = toTexture(canvas);
  let token = 0;
  let demo = false;
  let lastPitch, lastIcon;

  function draw(pitch, iconImage) {
    const accent = pitch.founder?.accent || "#39e0c8";
    if (demo) {
      context.fillStyle = "#102630"; context.fillRect(0,0,1024,1280);
      const halo = context.createRadialGradient(512, 846, 1, 512, 846, 730);
      halo.addColorStop(0, shadeHex(accent,-0.78)); halo.addColorStop(1,"#0b1c28");
      context.fillStyle = halo; context.fillRect(0,0,1024,1280);
      context.font = "bold 65px sans-serif"; context.textAlign = "center"; context.fillStyle = "#d3ded7";
      context.fillText(pitch.productName || "",512,159,860);
      texture.needsUpdate = true; return;
    }
    context.fillStyle = "#f5f3ef";
    context.fillRect(0, 0, 1024, 1280);
    const sheen = context.createLinearGradient(0, 0, 1024, 1280);
    sheen.addColorStop(0, '#142d39'); sheen.addColorStop(1, '#091621');
    context.fillStyle = sheen; context.fillRect(0,0,1024,1280);
    context.fillStyle = accent; context.fillRect(72,78,118,13);
    context.textAlign = 'left';
    context.font = '650 38px sans-serif';
    context.fillStyle = '#bcd4d8';
    context.fillText(String(pitch.startupName || '').toUpperCase(),72,175,880);
    context.fillStyle = '#f6efe2';
    context.font = 'bold 110px Georgia, serif';
    const names=wrapText(context,pitch.productName || '',882).slice(0,3);
    names.forEach((line,i) => context.fillText(line,68,325+i*110,886));
    const tagY = 401 + (names.length-1)*110;
    context.font='42px sans-serif';context.fillStyle='#c5d3d5';
    wrapText(context,pitch.tagline || '',850).slice(0,3).forEach((line,i)=>context.fillText(line,72,tagY+i*55,870));
    const disk=context.createRadialGradient(512,891,15,512,891,382);
    disk.addColorStop(0,shadeHex(accent,-0.66)); disk.addColorStop(1,'rgba(9,22,33,0)');
    context.fillStyle=disk; context.fillRect(100,565,824,672);
    context.strokeStyle=shadeHex(accent,-0.55);context.lineWidth=2;
    for(const radius of [177,207,249]){
      context.beginPath();context.arc(512,891,radius,0,Math.PI*2);context.stroke();
    }
    if(iconImage) context.drawImage(iconImage,405,784,214,214);
    context.fillStyle=accent;context.fillRect(72,1168,880,3);
    context.fillStyle='#f4e7cb';context.font='bold 43px sans-serif';
    context.fillText(pitch.askLabel || '',72,1235,880);
    texture.needsUpdate = true;
  }

  return {
    texture,
    setDemo(active) {
      if (demo === active) return;
      demo = active;
      if (lastPitch) draw(lastPitch,lastIcon);
    },
    setPitch(pitch) {
      lastPitch = pitch; lastIcon = null;
      token += 1;
      const current = token;
      const accent = pitch.founder?.accent || "#39e0c8";
      draw(pitch, null);
      const image = new Image();
      image.onload = () => {
        if (current === token) { lastIcon = image; draw(pitch, image); }
      };
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(pitch.icon, accent))}`;
    },
  };
}

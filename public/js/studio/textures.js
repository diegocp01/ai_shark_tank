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
  const [canvas, context] = makeCanvas(1024, 720);
  context.fillStyle = "#6a1a1f";
  context.fillRect(0, 0, 1024, 720);
  const border = (inset, color, width) => {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.strokeRect(inset, inset, 1024 - inset * 2, 720 - inset * 2);
  };
  border(18, "#1f2c4d", 34);
  border(48, "#d6a45a", 6);
  border(70, "#2b3d66", 14);
  border(92, "#d6a45a", 3);
  const random = seeded(11);

  for (let index = 0; index < 900; index += 1) {
    context.fillStyle = `rgba(${random() > 0.5 ? "255,220,160" : "20,10,20"},${0.05 + random() * 0.06})`;
    context.fillRect(110 + random() * 804, 110 + random() * 500, 4 + random() * 10, 2);
  }

  const medallion = (x, y, size) => {
    context.save();
    context.translate(x, y);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#8c2b2c";
    context.strokeStyle = "#d6a45a";
    context.lineWidth = 6;
    context.fillRect(-size, -size, size * 2, size * 2);
    context.strokeRect(-size, -size, size * 2, size * 2);
    context.fillStyle = "#1f2c4d";
    context.fillRect(-size * 0.55, -size * 0.55, size * 1.1, size * 1.1);
    context.fillStyle = "#d6a45a";
    context.fillRect(-size * 0.18, -size * 0.18, size * 0.36, size * 0.36);
    context.restore();
  };
  medallion(512, 360, 110);

  for (const [x, y] of [[200, 200], [824, 200], [200, 520], [824, 520]]) {
    medallion(x, y, 34);
  }

  // Warp and weft continue through the borders, stitching the whole pattern
  // into one textile. Tiny stepped rosettes fill the field around the mark.
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 9; col++) {
      const x = 141 + col*92 + (row%2)*18, y = 137 + row*105;
      if (Math.abs(x-512)+Math.abs(y-360)<200) continue;
      polygon(context,[[x-8,y],[x,y-11],[x+8,y],[x,y+11]],'#ab6960');
      context.fillStyle='#dfba85';context.fillRect(x-2,y-2,4,4);
    }
  }
  for(let i=0;i<1024;i+=2) {
    context.fillStyle=i%4 ? 'rgba(255,216,171,.05)' : 'rgba(27,17,20,.14)';
    context.fillRect(i,0,1,720);
  }
  for(let i=0;i<720;i+=3) {context.fillStyle='rgba(246,217,178,.08)';context.fillRect(0,i,1024,1);}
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
  const [canvas, ctx] = makeCanvas(1536, 640);
  const random = seeded(1927);
  const sky = ctx.createLinearGradient(0,0,0,640);
  sky.addColorStop(0,'#233b56'); sky.addColorStop(0.42,'#577488');
  sky.addColorStop(0.68,'#bf9183'); sky.addColorStop(1,'#283e4b');
  ctx.fillStyle = sky; ctx.fillRect(0,0,1536,640);
  // Broad, irregular bands of cloud soften the bright horizon.
  for (let i=0; i<64; i++) {
    const x=random()*1536,y=40+random()*318,w=90+random()*270,h=12+random()*24;
    ctx.save(); ctx.translate(x,y); ctx.scale(w,h);
    const cloud=ctx.createRadialGradient(0,0,0,0,0,1);
    cloud.addColorStop(0,'rgba(248,190,167,.055)'); cloud.addColorStop(1,'rgba(244,170,165,0)');
    ctx.fillStyle=cloud; ctx.fillRect(-1,-1,2,2); ctx.restore();
  }
  const waterline=486;
  for(let tier=0;tier<3;tier++) {
    let x=-10;
    while(x<1536) {
      const w=Math.floor(8+random()*23+tier*6);
      const h=24+random()*61+tier*9+Math.pow(random(),4)*144 + 45*Math.pow(Math.cos(x / 1536 * 7.5),4);
      const y=waterline-h;
      const colors=[['#718089','#798994'],['#445969','#506476'],['#2c4253','#374d5a']][tier];
      ctx.fillStyle=colors[0]; ctx.fillRect(x,y,w,h);
      ctx.fillStyle=colors[1]; ctx.fillRect(x+w*0.67,y,w*0.33,h);
      if(random()>0.4) {
        const capH=6+random()*14;
        ctx.fillRect(x+w*0.18,y-capH,w*.58,capH);
        if(random()>0.6) ctx.fillRect(x+w*0.48,y-capH-18,1.5,18);
      }
      for(let wy=y+5; wy<waterline-4; wy+=7+tier) {
        for(let wx=x+3;wx<x+w-3;wx+=5+tier*2) {
          if(random()<0.38) {
            ctx.fillStyle=random()>0.61?'rgba(255,211,150,.78)':'rgba(184,218,231,.39)';
            ctx.fillRect(wx,wy,1.1+tier*.5,1.2+tier*.15);
          }
        }
      }
      x+=w+random()*6;
    }
  }
  // The suspension bridge's cables and piers give the panoramic backing a
  // recognizable human scale behind a shoulder shot.
  ctx.strokeStyle='#273d4e';ctx.fillStyle='#334855';
  const deck=449;
  ctx.fillRect(760,deck,770,4);
  const towers=[908,1240];
  for (const x of towers) {
    for (const shift of [-3,4]) ctx.fillRect(x+shift,377,3,waterline-377);
    ctx.fillRect(x-4,380,13,4);ctx.fillRect(x-4,393,13,3);
  }
  for (const [l,r] of [[576,908],[908,1240],[1240,1572]]) {
    ctx.lineWidth=1.4; ctx.beginPath();
    ctx.moveTo(l,378);ctx.quadraticCurveTo((l+r)/2,504,r,378);ctx.stroke();
    ctx.lineWidth=0.7;
    for(let x=l+12;x<r;x+=12){
      const u=(x-l)/(r-l),y=378+252*u*(1-u);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,deck);ctx.stroke();
    }
  }
  const river=ctx.createLinearGradient(0,waterline,0,640);
  river.addColorStop(0,'#5a6e78'); river.addColorStop(1,'#213b4b');
  ctx.fillStyle=river;ctx.fillRect(0,waterline,1536,640-waterline);
  for(let i=0;i<4300;i++){
    const y=random()*(640-waterline), x=random()*1536;
    ctx.fillStyle=random()>.86?'rgba(239,186,130,.31)':'rgba(177,209,214,.13)';
    ctx.fillRect(x,waterline+y,2+random()*(3+y*0.08),0.6+random());
  }
  return toTexture(canvas);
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
  const [canvas, context] = makeCanvas(1024, 256);
  context.clearRect(0, 0, 1024, 256);
  context.font = "800 120px 'Bricolage Grotesque', 'Instrument Sans', sans-serif";
  context.textBaseline = "middle";
  context.textAlign = "left";
  const gap = 36;
  const aiWidth = context.measureText("AI").width;
  const wordWidth = context.measureText("SHARK TANK").width;
  const left = (1024 - (aiWidth + gap + wordWidth)) / 2;
  context.shadowColor = "#39e0c8";
  context.shadowBlur = 28;
  context.fillStyle = "#f6c55b";
  context.fillText("AI", left, 132);
  context.fillStyle = "#e9fffb";
  context.fillText("SHARK TANK", left + aiWidth + gap, 132);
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

// Fit the neutral face and its expression targets in atlas coordinates.
// This file has no DOM or WebGL dependencies. A worker can prepare the
// vertex buffers while the main thread binds clothing and lights the set.
import { portraits } from './cast-landmarks.js';

const clamp = (x,a,b) => Math.max(a, Math.min(b,x));
const lerp = (a,b,t) => (1-t)*a + t*b;
function ramp(x,a,b) {
  if (x <= a) return 0;
  if (x >= b) return 1;
  const t = (x-a)/(b-a);
  return t*t*(3-2*t);
}
export const atlasWidth = 1488, atlasHeight = 510;
export const targets = ['jaw', 'round', 'smile', 'frown', 'blink', 'raise', 'spread', 'inquiry', 'bite', 'constrict', 'smirk', 'cheek'];
export const gaussian = (x, width) => Math.exp(-((x / width) ** 2));

// Cubic interpolation along the sagittal sections. Slopes flatten at a
// local extremum to keep the temple and the chin inside their silhouettes.
export function section(rows, y) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < y) i++;
  const a = rows[Math.max(i-1,0)], b = rows[i], c = rows[i+1], d = rows[Math.min(rows.length-1,i+2)];
  const h = c[0] - b[0], t = clamp((y - b[0])/h, 0, 1);
  return b.slice(1).map((v,j) => {
    const k = j+1;
    const left = (v-a[k])*(c[k]-v) < 0 ? 0 : (c[k]-a[k]) * h/(c[0]-a[0]);
    const right = (d[k]-c[k])*(c[k]-v) < 0 ? 0 : (d[k]-v) * h/(d[0]-b[0]);
    return lerp(v,c[k],t*t*(3-2*t)) + t*(1-t)*((1-t)*left - t*right);
  });
}

function lipCurve(curve,f) {
  const s=clamp((1+f)*4,0,8), i=Math.min(7,Math.floor(s));
  // Rounded transitions through the nine measured points of contact.
  const u=s-i;
  const from=curve[i], to=curve[i+1];
  const a=(to-curve[Math.max(0,i-1)])*.5, b=(curve[Math.min(8,i+2)]-from)*.5;
  return lerp(from,to,u*u*(3-2*u))+u*(1-u)*((1-u)*a-u*b);
}

function mouthAt(p,x) {
  const [offset,left,right,curve] = p.lips;
  const f = (x-offset)/(x < offset ? left : right);
  return {f,y:lipCurve(curve,f)};
}

function canthus(p,x) {
  const eye = p.eyes[Number(x > 0)];
  const [cx,cy,outer,inner,above,below] = eye;
  const dx = (x-cx) * Math.sign(cx);
  const u = clamp(dx/(dx > 0 ? outer : inner), -1, 1);
  const h = (1-u*u) ** .78;
  const tilt = (p === portraits.kevin ? 2.5 : 1) * u;
  return {
    eye, top: cy - above*h + 3*u*u + tilt,
    bottom: cy + below*h + 3*u*u + tilt,
  };
}

// Shape the frontal and temporal planes, including a concave orbit with
// a convex lid wrapping the cornea. The nose has separate bridge, tip,
// alar folds and a short columella. Relief is independent of pigment.
function relief(p,x,y,z) {
  const a = Math.abs(x);
  const [tip, wing, reach] = p.nose;
  const bridge = ramp(y,p.eyeLine-40,tip+8) * (1-ramp(y,tip-1,tip+30));
  const nasalWidth = lerp(16,wing*.55, ramp(y,p.eyeLine,tip));
  const ridge = (12 + (reach-12)*bridge) * gaussian(x,nasalWidth) *
    ramp(y,p.eyeLine-38,p.eyeLine+3) * (1-ramp(y,tip+11,tip+34));
  const nostril = gaussian(a-wing*.68,wing*.29)*gaussian(y-tip-6,12);
  const lobe = gaussian(x,wing*.53)*gaussian(y-tip+1,15);
  const ala = gaussian(a-wing,.17*wing)*gaussian(y-tip-8,9);
  z += .685*ridge + 8*lobe + 15*nostril - 2.5*ala;
  z -= 4 * gaussian(a-wing*.50,6)*gaussian(y-tip-14,3.8);
  const [cx,cy] = p.eyes[Number(x>0)];
  const dx = x-cx, dy = y-cy;
  z += 11*gaussian(a-82,31)*gaussian(dy-44,42);
  z += 7*gaussian(dx,38)*gaussian(dy+24,16);
  z -= 12*gaussian(dx,34)*gaussian(dy,23);
  const orbit = (1-ramp(Math.abs(dx),23,36)) * (1-ramp(Math.abs(dy),11,25));
  z = lerp(z, globe(p,cx,dx,dy) + 2.4, orbit);
  const { f, y: contact } = mouthAt(p,x);
  const lip = y-contact;
  const weight = Math.max(0,1-f*f);
  const [, , , , top, bottom] = p.lips;
  const muzzle = gaussian(x,55)*gaussian(lip,32);
  z += 7*muzzle + weight * (
    (6 + top*.36) * gaussian(lip+top*.49,top*.46) +
    (6 + bottom*.28) * gaussian(lip-bottom*.43,bottom*.45) -
    1.7*gaussian(lip,1.6));
  z -= 4.9*gaussian(Math.abs(f)-1,.22)*gaussian(lip,9);
  z -= 5*gaussian(x,30)*gaussian(lip-bottom-6,8);
  z += 2.1*gaussian(a-9,5)*gaussian(lip+20,13);
  z += p.chinPad*gaussian(x,42)*gaussian(y-p.chin+32,25);
  z -= 2.5*gaussian(a-wing-(y-tip-12)*.44,5)*gaussian(y-tip-37,28);
  return z;
}

export function globe(p,cx,dx,dy) {
  // Scleral curvature and the slightly steeper corneal dome.
  return (p === portraits.lori ? 134 : p === portraits.barbara ? 130 : 139)
    - (dx*dx+dy*dy)/75 - Math.sign(cx)*dx*.22 + 2.3*gaussian(Math.hypot(dx,dy),11);
}

const still = targets.map(() => [0,0,0]);
function facialMotion(p, x, y, upper, lid, upperLid, mask) {
  if (!mask) return still;
  const {f,y: seam} = mouthAt(p,x);
  const [, , , , , , travel, left, right] = p.lips;
  const lip = y-seam;
  const a = Math.abs(f), within = Math.max(0,1-f*f);
  const rim = gaussian(lip,20) * (1-ramp(a,.73,1.36));
  const commissure = gaussian(a-1,.43)*gaussian(lip,25);
  const cheek = gaussian(Math.abs(x)-77,36)*gaussian(lip+49,38);
  const mandible = ramp(lip,-4,39) * (1-ramp(Math.abs(x),40,143));
  const {lift,falloff,bias,slide,corners,purse} = p.speech;
  // The corners stay joined through the entire stroke. A wider arch
  // exposes the side teeth while a rounder one draws in the corners.
  // The middle of the upper lip rolls toward the incisors, the two
  // peaks rise on either side, and the centre of the lower lip drops
  // with the jaw. Each curve still resolves to zero at both corners.
  const aperture = within**falloff * (1+bias*f);
  const arch = p.lipLift ? lipCurve(p.lipLift,f) :
    .84*gaussian(a-.34,.23)+.47*gaussian(f,.14);
  const roll = arch*gaussian(lip,13);
  // As the jaw opens, the lower lip loses the indentation made by the
  // upper lip at rest. A small roll remains over the lower incisors.
  const settle = (p.lips[3][4]-seam)*gaussian(lip,10)*within;
  const floor = 1+.177*f*f+.047*gaussian(a-.37,.268);
  const open = upper ? -lift*gaussian(lip,17)*aperture-roll/travel
    : lerp((1-lift)*aperture*floor+.53*settle/travel,mandible,ramp(lip,0,40));
  const sideways = slide*(upper ? .15*rim : lerp(.15*rim+.85*aperture,mandible,ramp(lip,0,34)));
  const width = x < 0 ? left : right;
  const [cx,cy] = lid.eye;
  const lidClose = lerp(lid.top,lid.bottom,.79)-(upperLid?lid.top:lid.bottom);
  const smileGap = p===portraits.kevin ? 0 : p===portraits.mark ? 4.9 : p===portraits.daymond ? 6 : 3.3;
  const cornerLift = width*commissure+(p===portraits.mark ? 2 : 0)*commissure;
  const squint = gaussian(x-cx,29)*gaussian(y-cy-13,13);

  const blink = lidClose * (1-ramp(Math.abs(y-cy),10,22));
  const dz = globe(p,cx,x-cx,y+blink-cy)-globe(p,cx,x-cx,y-cy);
  const brow = gaussian(x-cx,34)*gaussian(y-cy+35,14);
  const lifted = (cx>0) === (bias>0);
  const furrow = gaussian(x-cx*.56,18)*gaussian(y-cy+26,16);
  const halfSmile = lifted ? commissure+.36*cheek : 0;
  // Pull only the preferred corner. Keep both lip rows together so this
  // expression can coexist with a complete closure on M, P and B.
  const favoured=ramp((bias>0?1:-1)*x,-13,38);
  const pull=favoured*(commissure+.46*cheek);
  const malar=gaussian(Math.abs(x)-67,34)*gaussian(lip+68,33);
  const dimple=gaussian(a-1.19,.15)*gaussian(lip+6,13);
  // Form a small central aperture while the outer lip turns inwards.
  // Upper lip moves over the incisors. A labiodental consonant draws
  // only the soft lower rim back under them, with the chin still free.
  const funnel = 1.1*within**3*rim;
  // The rim at either corner converges as the orbicularis narrows the
  // opening. Multiply this correction by both jaw and lip rounding so
  // a small "w" and a wide "o" have the same smooth, sealed outer edge.
  const rimY = upper ? -lift*travel*aperture-arch :
    (1-lift)*travel*aperture*floor+.53*(p.lips[3][4]-seam)*within;
  const converge = -(1-within**(2.59-.73*falloff))*rimY*gaussian(lip,20.7);
  const curl = 4.8*gaussian(a-.66,.33)*gaussian(lip,18);
  const tuck = within*gaussian(lip,10.3);
  return [
    [sideways-x*(purse-.19)*rim, travel*open-corners*(commissure+.36*cheek),
      -7*mandible-1.6*rim+1.1*cheek-(upper?.75*roll*within:0)],
    [-x*(purse+.154)*rim, (upper ? -1 : 1)*funnel+4.9*rim+1.2*within*rim+curl,
      (6.3+11*purse)*rim+(3.5+10*purse)*commissure],
    [x*(p===portraits.kevin?.087:.179)*rim, -cornerLift-6*cheek-2.8*rim-
      (upper?1:-1)*smileGap*within*rim-2.3*squint, 4*cheek-6*commissure+1.2*squint],
    [-x*.04*rim, 6*commissure-1.4*rim, 2*rim],
    [0,blink,dz],
    [0,-5*brow,1.3*brow],
    [x*.119*rim, -(1.6*commissure+1.9*cheek)-(upper?2.7:1)*within*rim, -3.7*rim-1.8*commissure],
    [-Math.sign(cx)*1.9*furrow, (lifted?-8:2.2)*brow+1.2*furrow-2.7*halfSmile, 2.1*brow-1.7*halfSmile],
    [-x*.031*rim,-(upper ? 3.3 : 2.2)*tuck,(upper ? .85 : -7.6)*tuck],
    [0,converge,0],
    [Math.sign(x)*3.6*pull,-7.8*pull-.91*squint*favoured,-3.3*pull+4*cheek*favoured],
    [Math.sign(x)*1.8*cheek,-3.2*malar-2.1*cheek,5.2*malar+2*cheek-2.2*dimple],
  ].map(delta=>delta.map(n=>n*mask));
}

// All components use the same rest-frame registration. Only the neck and
// hair that lie against the clavicle need a second bone.
export function sampleGrid(p, mapped, hairMaterial, name, cols, rows, sample, animate = false, openings = []) {
  const count = (rows+1)*(cols+1);
  const triples = () => new Float32Array(count*3);
  const points = triples(), uv = new Float32Array(count*2), patches = triples(), cheeks = triples(), colors = triples();
  const indices = new (count>65535 ? Uint32Array : Uint16Array)(6*cols*(rows-openings.length));
  const deltas = animate ? targets.map(triples) : [];
  const strands = hairMaterial ? new Float32Array(count*4) : null;
  let weights, bones, next = 0;
  const unit = p.mm/1000;
  const width = p.study ? 1254/2.25 : atlasWidth;
  const height = p.study ? 1254/2.25 : atlasHeight;
  for (let j=0; j<=rows; j++) for (let i=0; i<=cols; i++) {
    const v = sample(i,j);
    const {x,y,z,s=x,t=y,light=1,anchor=0} = v;
    const k = j*(cols+1)+i;
    const base = k*3;
    points[base]=x*unit;
    points[base+1]=(p.eyeLine-y)*unit+.011;
    points[base+2]=z*unit;
    uv[2*k]=clamp(p.center+s,p.span[0],p.span[1])/width;
    uv[2*k+1]=1-clamp(t,14,height-15)/height;
    if(p.study && mapped) {
      const hair = name==='Shoulder waves' || name==='Nape' || name==='Chignon';
      const crown = name==='Crown' ? Math.max(1-ramp(y,77,95),ramp(Math.abs(x),99,128)) : 0;
      const beard = name==='Sculpted head' && p.beard ? ramp(y,342-54*ramp(Math.abs(x),75,110),373-67*ramp(Math.abs(x),75,110)) * ramp(Math.abs(x)+Math.max(0,y-346)*1.75,63,94) : 0;
      const hairline = name==='Sculpted head' ? 1-ramp(y,73,88) : 0;
      const tint = Math.max(hair ? 1 : hairline,crown,beard*.85);
      const pigment = beard>0 ? 1-beard*(.78+.14*Math.cos(x*44+y*31)) : 1;
      for (let c=0;c<3;c++) colors[base+c]=light*pigment*lerp(p.skinTint[c],p.hairTint[c],tint);
    } else colors[base]=colors[base+1]=colors[base+2]=light;
    const [px,py,mix] = v.patch || [0,0,0];
    patches[base]=(p.center+px)/width; patches[base+1]=1-py/height; patches[base+2]=mix;
    const [qx,qy,tint] = v.cheek || [0,0,0];
    cheeks[base]=(p.center+qx)/width; cheeks[base+1]=1-qy/height; cheeks[base+2]=tint;
    if (strands) {
      if (v.comb) strands.set(v.comb,k*4);
      strands[k*4+3]=v.fade||0;
    }
    if (animate) for(let m=0; m<targets.length; m++) {
      const d = v.motion[m];
      deltas[m][base]=d[0]*unit; deltas[m][base+1]=-d[1]*unit; deltas[m][base+2]=d[2]*unit;
    }
    if (v.anchor !== undefined) {
      bones ??= new Uint16Array(count*4);
      weights ??= new Float32Array(count*4);
      bones[k*4+1]=1;
      weights[k*4]=1-anchor;
      weights[k*4+1]=anchor;
    }
    if (i<cols && j<rows && !openings.includes(j)) {
      const a=j*(cols+1)+i, b=a+cols+1;
      indices[next++]=a; indices[next++]=b; indices[next++]=a+1;
      indices[next++]=a+1; indices[next++]=b; indices[next++]=b+1;
    }
  }
  return {name, cols, rows, openings, points, uv, patches, cheeks, colors, indices, weights, bones, strands, deltas};
}

// Extend hair and skin around the sides with a second, tangential UV
// chart. Projecting the frontal chart onto the occiput stretches its edges.
export function sidePatch(p,angle,x,y,z) {
  const ca = Math.cos(angle);
  const temple = (p===portraits.daymond ? 1 : p===portraits.kevin ? .78 : 0) * (1-ramp(y,p.eyeLine-40,p.eyeLine+54));
  const mix = 1-ramp(ca,.14+.10*temple,.57-.04*temple);
  // Keep this entire chart on clean skin. Interpolating coordinates across
  // the eyes would otherwise put a second eyelash under the jaw in profile.
  const height = p.study ? 135 : p===portraits.barbara ? 156 : p===portraits.lori ? 124 : p===portraits.mark ? 117 : 102;
  const lateral = 34*Math.sin(.013*z+.014*x-.008*y)+5*Math.cos(.062*y-.022*x)+3*Math.sin(.064*z+.082*x+.065*y);
  const vertical = height+(p===portraits.barbara?6:12)*Math.sin(y*.042+.018*z+.009*x)+2*Math.cos(.084*x+.051*z-.087*y);
  // On a bare scalp continue the falloff across the temple. Sampling
  // the centre of the bright forehead on the side creates a false ridge.
  if (p===portraits.daymond || p===portraits.kevin) {
    const px = (p===portraits.daymond?91:78)+9*Math.sin(y*.023+z*.024)+.32*lateral;
    const py = 114+.70*(vertical-100)+5*Math.sin(x*.031+y*.045);
    return [px,py,mix];
  }
  return [lateral,vertical,mix];
}

export function cheekPatch(p,x,y,z,mix) {
  const ux = (78+10*Math.sin(z*.052+y*.021)+5*Math.cos(y*.046-.008*x)+2*Math.cos(y*.09-.013*z));
  const uy = p.eyeLine+68+13*Math.sin(y*.04-z*.028)+5*Math.cos(z*.052)+4*Math.sin(.059*x-.043*y);
  return [ux,uy,mix];
}

export function cranium(p) {
  const line = p.eyeLine, seam = p.lips[3][4];
  const top = p.sections[0][0], chin = p.sections.at(-1)[0]-.01;
  const rings = [top];
  // Duplicate each closure line. The shared edges meet exactly at rest,
  // while the distinct upper and lower loops separate for speech and blinks.
  const band = (end, count) => {
    const start = rings.at(-1);
    for(let j=1;j<=count;j++) rings.push(lerp(start,end,j/count));
  };
  band(top+10,6); band(line-34,29); band(line,12);
  const topLid = rings.length-1;
  rings.push(line); band(line+31,11); band(seam-24,22); band(seam,10);
  const upper = rings.length-1;
  rings.push(seam); band(seam+24,11); band(chin-8,15); band(chin,6);
  const across=128, nape=54;
  const sections = rings.map(y=>section(p.sections,y));
  const mesh = sampleGrid(p,true,false,'Sculpted head',across+nape,rings.length-1,(i,j)=>{
    const base = rings[j], [left,right,front,side,rear] = sections[j];
    // Keep sufficient resolution on the sagittal features while avoiding
    // a long final triangle stretched all the way from the temple to the ear.
    const f = 2*i/across-1;
    const theta = i <= across ? f*Math.PI*.5-.214*Math.sin(f*Math.PI) : Math.PI*(.5+(i-across)/nape);
    const u = Math.sin(theta), cos = Math.cos(theta);
    const x = u*(u<0 ? left:right);
    const mask = ramp(cos,.04,.53);
    const lid = canthus(p,x);
    const mouth = mouthAt(p,x);
    const lidY = j<=topLid ? lid.top : lid.bottom;
    const eyeShift = (lidY-line)*(1-ramp(Math.abs(base-line),0,32))*(1-ramp(Math.abs(x-lid.eye[0]),26,39));
    const mouthShift = (mouth.y-seam)*(1-ramp(Math.abs(base-seam),0,34))*(1-ramp(Math.abs(x),53,76));
    const y = base+(eyeShift+mouthShift)*mask;
    const z0 = side + (cos>=0 ? front-side : side-rear)*cos;
    const z = mask===0 ? z0 : lerp(z0,relief(p,x,y,z0),mask*ramp(base,top,top+30)*(1-ramp(base,chin-20,chin)));
    // Shared cheek vertices must keep identical deltas beyond the
    // measured lip corners, even where the rim slopes down into a fold.
    const topLip = j<=upper || (j===upper+1 && Math.abs(mouth.f)>=1);
    const motion = facialMotion(p,x,y,topLip,lid,j<=topLid,Math.max(ramp(cos,0,.65),ramp(z,8,94)*ramp(y,seam+15,seam+65)));
    const lowerCheek = ramp(y,line+34,line+92)*(1-ramp(cos,.31,.61));
    const s = x * (.94+.06*ramp(cos,0,.58)-.051*lowerCheek);
    const [su,sv,blend] = sidePatch(p,theta,x,y,z);
    const cut = (p===portraits.daymond || p===portraits.kevin) ? 4 : 25;
    // At the crown all longitudes meet on the same patch of skin.
    // Ease the darker temple chart out before it pinches into a point.
    const pole=(p===portraits.daymond || p===portraits.kevin) ? 1-ramp(base,top,top+51) : 0;
    const t = y + (cut+12*pole)*(1-ramp(base,top,top+65));
    const jawShade = ramp(y,p.eyeLine+78,p.chin)*ramp(130-z,0,76);
    const stubble = p===portraits.daymond ? (.121+.053*Math.sin(x*37+y*119))
      *ramp(-cos,-.55,-.06)*ramp(y,36,125)*(1-ramp(y,187,253)) : 0;
    const ambient = 1 - .30*ramp(-cos,-.37,.76)*(1-pole) - .38*jawShade - .17*ramp(y,p.chin-28,p.chin) - stubble;
    const cheek = cheekPatch(p,x,y,z,p===portraits.daymond
      ? .11+.71*ramp(y,line-136,line+90)
      : .21+.61*ramp(y,line-41,line+76));
    return {x,y,z,s,t,light:ambient,motion,patch:[su,sv,blend*(1-pole)],cheek};
  },true,[topLid,upper]);
  mesh.lip = {row:upper,width:across+nape+1,center:across/2};
  return mesh;
}

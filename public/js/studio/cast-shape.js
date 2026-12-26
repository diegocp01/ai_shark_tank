// Fit the neutral face and its expression targets in atlas coordinates.
// This file has no DOM or WebGL dependencies. A worker can prepare the
// vertex buffers while the main thread binds clothing and lights the set.
import { portraits } from './cast-landmarks.js';
import { neckband } from './neckline.js';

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

// Shared by the undercoat in the skin grid and the individual beard
// follicles. Follow the fitted lip line even on a very asymmetric mouth.
export function beardDensity(p,x,y,z) {
  if(y<p.eyeLine-20 || z<1) return 0;
  const {f,y:contact}=mouthAt(p,x);
  const dist=y-contact, w=Math.abs(x), a=Math.abs(f);
  const sideburn=ramp(w,98,121)*(1-ramp(z,37,71))*ramp(z,1,24)
    *ramp(y,p.eyeLine-20,p.eyeLine+13);
  const edge=5-.57*(w-61)-.004*(w-68)**2+2.3*Math.sin(.14*x);
  const side=ramp(dist,edge-18,edge+13)*ramp(a,.93,1.43);
  const jaw=ramp(dist,p.lips[5]+9-14*a,p.lips[5]+27-11*a);
  const tuft=(1-ramp(w,7,21))*ramp(dist,p.lips[5]+1,p.lips[5]+11);
  const arch=y-contact+p.lips[4]+10-11*a*a;
  const moustache=(1-ramp(Math.abs(arch),3,14))*(1-ramp(a,.92,1.29))*(.59+.32*ramp(w,0,9));
  const density=Math.max(sideburn,side,jaw,.89*moustache,.72*tuft);
  return density*ramp(z,1,23)*(1-ramp(y+.0035*x*x,p.chin-3,p.chin+13));
}

export function eyeTilt(p) {
  return p.eyeTilt ?? (p===portraits.kevin ? 1.9 : p===portraits.barbara ? -.8 : .35);
}

export function canthus(p,x) {
  const eye = p.eyes[Number(x > 0)];
  const [cx,cy,outer,inner,above,below] = eye;
  const dx = (x-cx) * Math.sign(cx);
  const u = clamp(dx/(dx > 0 ? outer : inner), -1, 1);
  // The lower rim is flatter through its middle. The peak of the upper
  // lid is slightly nasal, the low point of the lower lid slightly lateral.
  const h = Math.max(0,1-u*u);
  const corner=2.05*u*u+eyeTilt(p)*u;
  return {
    eye, top: cy - above*h**.83*(1-.15*u)+corner,
    bottom: cy + below*h**.79*(1+.13*u)+corner,
  };
}

// Invert the founder fit around each landmark. Pigment and the skin
// opening must meet on the same contour, even on a wide, sloping mouth
// or an eye whose outer corner sits above the original photograph.
function founderUV(p,x,y,lid,mouth) {
  const source=p.guide;
  const [cx,cy,outer,inner]=lid.eye;
  const dx=x-cx, dy=y-cy;
  const eye=(1-ramp(Math.abs(dx),28,46))*(1-ramp(Math.abs(dy),13,43));
  const [tip,wing]=p.nose;
  const nose=(1-ramp(Math.abs(x),wing,wing+17))*(1-ramp(Math.abs(y-tip),15,38));
  const {f,y:contact}=mouth;
  const gap=y-contact, index=gap<0?4:5;
  const lip=(1-ramp(Math.abs(f),.97,1.51))*(1-ramp(Math.abs(gap),p.lips[index],43));
  let s=x, t=y;
  if(eye) {
    const ref=source.eyes[Number(cx>0)], out=dx*cx>0;
    const mapped=ref[0]+dx*(out?ref[2]/outer:ref[3]/inner);
    const old=canthus(source,mapped);
    const edge=dy<0?'top':'bottom';
    s+=(mapped-x)*eye;
    t+=(old[edge]-lid[edge])*eye;
  }
  if(nose) {
    s+=x*(source.nose[1]/wing-1)*nose;
    t+=(source.nose[0]-tip)*nose;
  }
  if(lip) {
    s+=(source.lips[0]+f*source.lips[f<0?1:2]-x)*lip;
    t+=(lipCurve(source.lips[3],f)+gap*source.lips[index]/p.lips[index]-y)*lip;
  }
  if(p.style==='buzz') {
    // The source has a longer fringe. Expose forehead all the way to the
    // new cut without duplicating the old hairline on the skin below it.
    const fringe=(1-ramp(y,128,188))*ramp(Math.abs(x),52,108);
    s*=1-.28*fringe;
    t=Math.max(t,111+fringe*20+.21*(t-111));
  }
  return [s-x,t-y];
}

function nasalRelief(p,x,y) {
  const [tip,wing,reach]=p.nose;
  const [root,convexity,radius,flare,drift]=p.profile;
  const [turn,septum,roll]=p.nasalBase || [.11,9.25,2.35];
  const dy=y-tip, t=(y-p.eyeLine)/(tip-p.eyeLine);
  const axis=x-drift*ramp(t,-.18,.94), a=Math.abs(axis);
  // The bony bridge ends above the tip. The two lobules sit on top of
  // the cartilage, with a short curved return below and a separate septum.
  const bridge=root*ramp(t,-.61,-.09)+(reach*.545-root)*ramp(t,-.13,1.0)
    +convexity*gaussian(t-.49,.34);
  const span=lerp(17.7,wing*.55,ramp(t,0,.96))+2.9*gaussian(t-.05,.28);
  const u=dy-turn;
  const bulb=ramp(radius,15.6,19.4);
  const turnUnder=.5-.5*Math.tanh((u-12.2-.76*bulb)/(3.1+.134*radius+.84*bulb));
  const dorsum=bridge*gaussian(axis,span)*turnUnder;
  const dome=gaussian(Math.hypot(axis,4.6)-6,radius*(1+.102*bulb));
  const tipPad=(reach*.184+3.7)*dome*gaussian(u-.3,radius*.878)*turnUnder;
  const columella=septum*gaussian(axis,9.3)*gaussian(u-16.7,7.8);
  const sill=.558*wing+.19*(dy-12);
  const floor=dy-12+.19*(a-sill)-.009*(a-sill)**2;
  const wingPad=gaussian(a-.71*wing,.30*wing)*gaussian(dy-6,12.4);
  // A broad wing overlaps more of the dome. Seat it behind the apex
  // rather than adding two full cartilage thicknesses at the overlap.
  const ala=flare*(1.13-.36*dome)*wingPad
    +(roll*.72+1.81)*gaussian(a-sill,.25*wing)*gaussian(floor+4.6,5.8);
  const nostril=gaussian(a-sill,wing*.21)*gaussian(floor,4.2);
  const groove=gaussian(a-wing+.018*(dy-6)**2,wing*.115)*gaussian(dy-7,13);
  // Curl the alar rim out toward the cheek, then tuck it back under
  // the nostril. Use the unrolled coordinate for the colour chart.
  const rim=gaussian(a-.837*wing,.153*wing)*gaussian(dy-7.8,8.8);
  const lateral=Math.sign(axis)*(.165*flare*rim-.91*nostril);
  // Roll the tip over the septum. Mapping only in Z makes every
  // silhouette a wedge with the nostrils printed on its outer slope.
  const drop=(4.9+turn*.7+2.5*bulb)*gaussian(u-7.9,9.9+3.1*bulb)*dome
    +(1.29-1.33*bulb)*wingPad-1.79*nostril+.98*rim;
  return {depth:dorsum+tipPad+columella+ala-7.3*nostril-4.13*groove,
    drop,lateral,shade:.61*nostril+.148*groove};
}

// Shape the frontal and temporal planes, including a concave orbit with
// a convex lid wrapping the cornea. The nose has separate bridge, tip,
// alar folds and a short columella. Relief is independent of pigment.
const defaultLipProfile = [7.45,2.36,2.45,3.5];
function relief(p,x,y,z,lid,mouth) {
  const a = Math.abs(x);
  const [tip, wing] = p.nose;
  const [brow,cheek,hollow,jowl,upper,lower]=p.planes;
  const [cx,cy] = p.eyes[Number(x>0)];
  const dx = x-cx, dy = y-cy;
  // The bridge turns into an arch below the brow. Preserve the hollow
  // at the root while carrying the brow ridge toward the midline.
  z += .37*brow*gaussian(x,27)*gaussian(dy+26,17);
  const lateral=dx*Math.sign(cx);
  z += cheek*gaussian(a-78,36)*gaussian(dy-47+.34*lateral,38);
  z -= hollow*gaussian(a-97,25)*gaussian(dy-87,38);
  z += jowl*gaussian(a-83,39)*gaussian(y-p.chin+72,41);
  z += brow*gaussian(dx,38)*gaussian(dy+28+.16*lateral,16);
  z -= 8.3*gaussian(dx,33)*gaussian(dy,22);
  const orbit=(1-ramp(Math.abs(dx),21,37))*(1-ramp(Math.abs(dy),10,29));
  if(orbit) {
    const top=y-lid.top, bottom=y-lid.bottom;
    const hood=gaussian(top+3.4,4.8)-.76*gaussian(top+9.2,3.1);
    const pad=gaussian(bottom-3,4.2)+.64*gaussian(bottom-10,6.5);
    const volume=1.52+(1.95*hood+1.45*pad)*gaussian(lateral,29);
    z=lerp(z,globe(p,cx,dx,dy)+volume,orbit);
  }
  const { f, y: contact } = mouth;
  const lip = y-contact;
  const weight = Math.max(0,1-f*f);
  const [, , , , top, bottom] = p.lips;
  const [projection,setback,mentalis] = p.lipProfile || defaultLipProfile;
  const muzzle=gaussian(x,55)*gaussian(lip,39);
  const bow=gaussian(a-11,7), centre=gaussian(x,8);
  // Paired peaks and a central tubercle on the upper lip. The fuller
  // lower lip rolls back into the labiomental fold before the chin.
  const peaks=upper*(1+.16*bow+.12*centre)*gaussian(lip+top*(.45+.17*bow),top*.7);
  const bolsters=lower*(1+.156*gaussian(a-13,11))*gaussian(lip-bottom*.46,bottom*.622);
  z += projection*muzzle+weight*(peaks+bolsters-2.95*gaussian(lip,2.87)
    +3.18*gaussian(lip-bottom*.68,12.6));
  z -= 4.2*gaussian(Math.abs(f)-1,.24)*gaussian(lip,10);
  z -= 3.1*gaussian(x,32)*gaussian(lip-bottom-6,10);
  // Keep the lower vermilion behind the upper one in profile, then let
  // the soft tissue bridge the groove into the projecting chin pad.
  z -= setback*gaussian(x,35)*ramp(lip,-4,.29*bottom)*(1-ramp(lip,.73*bottom,bottom+9));
  z += mentalis*gaussian(x,45)*gaussian(lip-bottom-16,14+.8*mentalis);
  z += (2.7*bow-1.1*centre)*gaussian(lip+top+8,13);
  z += p.chinPad*gaussian(x,46)*gaussian(y-p.chin+33,28);
  const fold=a-wing-(y-tip-10)*.47+.0025*(y-tip-28)**2;
  z += (2.15*gaussian(fold-9,12)-2.3*gaussian(fold,5.9))*gaussian(y-tip-38,32);
  return z;
}

export function globe(p,cx,dx,dy) {
  // Scleral curvature and the slightly steeper corneal dome.
  return (p === portraits.lori ? 134 : p === portraits.barbara ? 130 : 139)
    - (dx*dx+dy*dy)/71 - Math.sign(cx)*dx*.247 + 3.1*gaussian(Math.hypot(dx,dy),11.3);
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
  const aperture = within**falloff * (1+bias*f) * (1-.57*ramp(a,.62,1));
  const arch = p.lipLift ? lipCurve(p.lipLift,f) :
    .84*gaussian(a-.34,.23)+.47*gaussian(f,.14);
  const roll = arch*gaussian(lip,13);
  // As the jaw opens, the lower lip loses the indentation made by the
  // upper lip at rest. A small roll remains over the lower incisors.
  const settle = (p.lips[3][4]-seam)*gaussian(lip,10)*within;
  const floor = 1+.123*f*f+.047*gaussian(a-.37,.268);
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
  const chin = gaussian(x-2*slide,42)*gaussian(y-p.chin+37,32);
  const ala = gaussian(Math.abs(x)-p.nose[1]*.79,13)*gaussian(y-p.nose[0]-7,14);
  const cheekFold = gaussian(a-1.06,.15)*gaussian(lip+24,25);
  // The jaw is hinged behind the cheek. Opening draws the chin back and
  // gently down, while the upper rim everts and the lower rim rolls in.
  const lipRoll = gaussian(lip,upper?10:15)*within;
  const retract=(p.lipProfile || defaultLipProfile)[3];
  const sine = Math.sign(x);
  const jawSlide = slide*chin*.46+sine*(ala*.52-.9*commissure);
  const relax = (2.3-.42*corners)*commissure;
  return [
    [sideways-x*(purse-.147)*rim+jawSlide, travel*open+relax-.36*corners*cheek-1.23*ala,
      -(5.6+.073*travel)*mandible-1.69*chin-1.2*rim+1.1*cheek+1.05*ala+
        (upper ? .65*lipRoll-.82*roll*within : -retract*lipRoll)],
    [-x*(purse+.154)*rim, (upper ? -1 : 1)*funnel+4.9*rim+1.2*within*rim+curl,
      (6.3+11*purse)*rim+(3.5+10*purse)*commissure],
    [x*(p===portraits.kevin?.087:.148)*rim+sine*1.62*ala, -cornerLift-6*cheek-2.8*rim-
      (upper?1:-1)*smileGap*within*rim-2.3*squint-1.91*ala, 4*cheek-6*commissure+1.2*squint-1.9*cheekFold],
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
      const hair = hairMaterial && name!=='Crown';
      const crown = name==='Crown' ? Math.max(1-ramp(y,77,95),ramp(Math.abs(x),99,128)) : 0;
      const beard = name==='Sculpted head' && p.beard ? beardDensity(p,x,y,z)*(v.beard??1) : 0;
      const hairline = name==='Sculpted head' && p.style!=='buzz' ? 1-ramp(y,73,88) : 0;
      const tint = Math.max(hair ? 1 : hairline,crown,beard*.87);
      const pigment = 1-beard*(.71+.115*Math.cos(x*44+y*31));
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
  const underside=ramp(y,p.chin-103,p.chin-31);
  const fade = 1-ramp(ca,.14+.10*temple+.139*underside,.57-.04*temple+.174*underside);
  const recession = p===portraits.mark||p.study ? ramp(Math.abs(x),81,109)*
    (1-ramp(y,p.eyeLine-17,p.eyeLine+18)) : 0;
  const mix = lerp(fade,1,recession);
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

// Follow an oblique edge from under the chin, around the angle of
// the mandible and up to the nape. The throat shares that entire loop,
// including the jaw displacement, normals and texture coordinates.
function cervicalPoint(p,fit,a,q,rim) {
  const fullness = p===portraits.kevin ? 1 : p===portraits.daymond ? .76 :
    p===portraits.mark ? .55 : p===portraits.barbara ? .47 : .24;

  const {x:x0,y:y0,z:z0}=rim;
  const {rise,height,depth,sy,sz,open}=fit;
  const rear=ramp(-Math.cos(a),-.056,.66);
  const low=p.eyeLine+64-51*rear, high=p.eyeLine+(open?285:197)/p.mm;
  const y=lerp(y0,high,q*(.52+.48*q));
  const dist=y-y0;
  const v=(y-low)/(high-low);
  const flared = ramp(v,.55,1);
  const taper = 1-.149*Math.sin(v*Math.PI);
  // A sternomastoid runs from behind each ear to the medial clavicle.
  // Fit it to the exposed neck, independent of how far the shirt opens.
  const descent=ramp(y-p.eyeLine,82,297);
  const tendon = Math.abs(a)-(1.91-1.43*descent);
  const muscle = gaussian(tendon,.253)*Math.sin(descent*Math.PI)**.68;
  // Widen towards the collar behind the sternomastoid. The strip
  // in front of it stays hollow instead of swelling with the nape.
  const traps=ramp(Math.abs(a),1.15,2.52)*ramp(v,.28,.66);
  const r = p.neck*(taper+.046+.02*fullness)+21*flared+(13-3*fullness)*muscle+7.4*traps;
  const breadth = (r-4*rear*(1-v))*(1-.08*rear*(1-ramp(v,0,.28)));
  let x = breadth*Math.sin(a)*(open?1-.29*ramp(v,.61,.82):1);
  // Carry the tissue under the mandible back to the hyoid, then turn
  // down into the throat. The fold rises towards the angle of the jaw.
  const below = y-p.chin+49*(1-Math.cos(a));
  const jaw = gaussian(a,.85)*gaussian(below+27,42+fullness*16);
  // A short, nearly horizontal floor of the mouth gives way to a
  // hollow above the thyroid cartilage. A fuller jaw softens this turn.
  const hyoid = gaussian(a,.74)*gaussian(below-30,24)*ramp(dist,0,21);
  const larynx = gaussian(a,.276)*gaussian(below-61,14);
  const collar = ramp(below,9,78);
  const hollow = gaussian(tendon+.28,.15)*gaussian(below-9,68);
  const skinFold = below-36-6*Math.sin(3*a+.32)+11*(1-Math.cos(a));
  const line = gaussian(skinFold,3.8)+.53*gaussian(skinFold-23,4.3);
  let z = -16 + .91*r*Math.cos(a)-11*v + (36+17*fullness)*jaw
    + (6.2+2*fullness)*larynx + 9*collar*gaussian(a,.87) - 5.3*hollow - 1.05*line*fullness;
  z+=rear*(-6*gaussian(v-.26,.16)+9.6*gaussian(v-.461,.15));
  const behind = ramp(Math.abs(a),1.4,1.92);
  const h=.47+(rise+sy*(.011+(p.eyeLine-y)*p.mm*.001))/height;
  if(open) {
    // The open placket exposes the suprasternal notch below the collar.
    // Flare the skin into the shirt and tuck the end under its first button.
    const target=.045+.012*ramp(.5-h,-.018,.055)-.018*ramp(.4-h,0,.024)-.042*a*a;
    z=lerp(z,(target*depth+.004)/(p.mm*.001*sz),ramp(.56-h,0,.09)*(1-ramp(Math.abs(a),.56,1.37)));
  }
  // The lower jaw turns in under the chin and curves into the throat.
  // Preserve the posterior width beneath the ear before the collar flares.
  const face=Math.max(0,Math.cos(a));
  const extent=38-23*face+4*fullness+7*rear;
  const roll=1-Math.exp(-dist/extent);
  // Match the incoming tangent, then let the larger muscles take over.
  const fair=dist*Math.exp(-dist/9);
  x=lerp(x0,x,roll)+fair*(rim.dx-(x-x0)/extent);
  z=lerp(z0,z,roll)+fair*(rim.dz-(z-z0)/extent);
  z-=(29-16*fullness)*hyoid;
  const mandible=gaussian(Math.abs(a)-.96,.60);
  const angle=mandible*ramp(dist,0,25)*gaussian(dist-37,33);
  x-=Math.sin(a)*angle*(11-5*fullness);
  // Work in shirt space here. The torso and skull are scaled independently,
  // so a small presenter can have a thicker neck than a taller investor.
  // Press the skin inside the seam over the last few centimetres without
  // shrinking the jaw or the exposed throat between two open leaves.
  const seam=rim.band;
  if(seam && h<seam.y+.045) {
    const dx=p.mm*.001*fit.sx/fit.width, dz=p.mm*.001*sz/depth;
    const u=Math.sin(a),c=Math.cos(a);
    const overlap=(x*dx-seam.x)*u+(z*dz-.004/depth-seam.z)*c;
    const inset=Math.max(0,overlap+.0032)*ramp(1-c,.25,.84)*ramp(seam.y-h,-.045,-.002);
    x-=u*inset/dx;
    z-=c*inset/dz;
  }
  // Under a closed collar the unseen base must taper back into the
  // chest. Otherwise a wide neck can pierce the thinnest knit at its hem.
  if(!open) {
    const tuck=ramp(.493-h,0,.036);
    x*=1-.24*tuck;
    z=lerp(z,-11,tuck*.53);
  }
  const t = p.study ? 486 + 116*(v-.55) : 454 + 113*(v-.49);
  const s = Math.sin(a)*Math.min(84,p.neck*.87);
  const plane = .354*muscle-.207*hollow-.16*jaw+.087*larynx-.13*line*(.38+.62*fullness);
  // Ambient contact follows the neckband from the front of the throat
  // to the raised edge behind the ear. Keep the open V in the light.
  const level=seam?.y??((p===portraits.lori?.496:.504)-(open?.026:.013)*face**2);
  const band=(1-ramp(h,level-.006,level+.015))*(open?ramp(Math.abs(a),.26,.67):1);
  const contact = .112*gaussian(v-(open?.52:.66),.066)+.285*band;
  // Blend a second patch from the jaw into the neck. The under-chin
  // occlusion fades down the sternocleidomastoid to the clavicle.
  const throat = lerp(.30+.19*ramp(Math.abs(a),.72,1.73),1.14,ramp(v,.27,open?.50:.71))
    +.48*plane-.03*flared-contact;
  const nape = .69-.083*gaussian(y-p.eyeLine-142,42)+.07*ramp(v,.32,.53)-.13*ramp(v,.51,.65)+.06*muscle;
  const patch = cheekPatch(p,x,y,z,(open?.58:.36)+.21*ramp(Math.abs(a),.18,1.2));
  const [px,py] = sidePatch(p,a,x,y,z);
  const mix = lerp(patch[2],1,behind);

  const drift=ramp(dist,0,39+26*behind);
  const blend=(u,v)=>lerp(u,v,drift);
  const light=blend(rim.light,lerp(throat,nape,rear))*(1-.25*angle-.21*hyoid);
  const collarY=p.eyeLine+(.011+(rise+height*(.47-level))/sy)*1000/p.mm;
  const anchor=ramp(dist,1,Math.max(32,collarY-y0+7));
  // Turn the underside back into the chin before descending the throat.
  // Keep the curve monotonic even in a wide open vowel.
  const floor=dist*(.69-.33*fullness)*gaussian(dist-11,30)*gaussian(a,.74);
  const jawFollow=1-ramp(dist,0,Math.min(94,high-y0));
  return {
    x,y:y-floor,z,s:blend(rim.s,s),t:blend(rim.t,t),light,anchor,
    patch:[blend(rim.patch[0],px),blend(rim.patch[1],py),blend(rim.patch[2],mix)],
    cheek:[blend(rim.cheek[0],patch[0]),blend(rim.cheek[1],patch[1]),
      blend(rim.cheek[2],lerp(patch[2],.21+.61*ramp(y,p.eyeLine-41,p.eyeLine+76),behind)/mix)],
    motion:rim.motion.map(d=>[d[0]*jawFollow,d[1]*jawFollow,d[2]*jawFollow]),
    beard:1-ramp(dist,0,24),
  };
}

function longitude(p,a,chin) {
  const c=Math.cos(a),u=Math.sin(a);
  const end=chin-(chin-p.eyeLine-75)*(1-c)*(.5+.245*(1+c))
    +(p.occipital?.drop??0)*ramp(-c,.09,.92);
  const start=lerp(p.eyeLine+17,p.lips[3][4]+17,ramp(c,.15,.78));
  const across=.66*p.neck+40;
  const nape=p.occipital;
  const radius=nape ? nape.base-9 : p.neck*.58+62;
  const z=-9+c*(c>0 ? 131 : radius);
  let occiput;
  if(c<0) {
    // On a narrow neck the last face sections are already inside the
    // neck radius. Fit one tangent-continuous arc from the skull to the
    // nape, avoiding a hollow followed by a second bump under the hair.
    const from=p.eyeLine-(nape?.turn??35);
    const back=y=>{
      const [,,,side,rear]=section(p.sections,y);
      return side+(side-rear)*c;
    };
    const initial=back(from),span=end-from;
    const incoming=span*(back(from+1)-back(from-1))*.5;
    const outgoing=span*(.22-.056*c);
    occiput=(base,depth)=>{
      if(base<=from) return depth;
      const t=(base-from)/span;
      // The external occipital bump sits just above the nuchal line.
      // Let it soften towards the mastoid instead of flattening the
      // whole rear plane between the fullest part and the collar.
      // Peak at 40 percent of the turn. The value and slope are zero
      // at both ends, so each fit still meets its neck without a ridge.
      const crest=(nape?.crest??2.63)*(t/.4)**2*((1-t)/.6)**3*c*c;
      const curve=lerp(initial,z,t*t*(3-2*t))+t*(1-t)*((1-t)*incoming-t*outgoing)-crest;
      return lerp(depth,curve,ramp(-c,.05,.65));
    };
  }
  return {a,u,c,start,end,compress:Math.min(.64,(chin-end)/(end-start)),
    x:u*across,z,occiput};
}

// Sample the same directions at the hairline as at the facial midline.
export function frontAngle(f) {
  return f*Math.PI*.5-.214*Math.sin(f*Math.PI);
}

export function cranium(p,fit={rise:.16,height:1,depth:1,sy:1,sz:1,open:false}) {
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
  rings.push(line); band(line+31,11);
  // Concentrate loops under the nose and along the first millimetre of
  // each lip. This keeps highlights continuous without a denser skull.
  band(p.nose[0]-9,6); band(p.nose[0]+21,14); band(seam-24,6);
  band(seam-6,7); band(seam,4);
  const upper = rings.length-1;
  rings.push(seam); band(seam+6,4); band(seam+24,8); band(chin-8,15); band(chin,6);
  const across=128, nape=54;
  const sections = rings.map(y=>section(p.sections,y));
  const columns = Array.from({length:across+nape+1},(_,i)=>{
    const f=2*i/across-1;
    const a=i<=across ? frontAngle(f)
      : Math.PI*(.5+(i-across)/nape);
    return longitude(p,a>Math.PI?a-2*Math.PI:a,chin);
  });
  const jaw=rings.length-1, neckRows=36;
  const mental=section(p.sections,p.chin-30)[2]+p.chinPad-122;
  const rim=[];
  const mesh=sampleGrid(p,true,false,'Sculpted head',across+nape,jaw+neckRows,(i,j)=>{
    const {u,c:cos,a:theta,start,end,compress}=columns[i];
    if(j>jaw) return cervicalPoint(p,fit,theta,(j-jaw)/neckRows,rim[i]);
    const d=Math.max(0,rings[j]-start);
    const arc=d/(chin-start);
    const base=d ? start+(end-start)*arc*(1+compress*(1-arc)) : rings[j];
    const [left,right,front,side,rear]=d ? section(p.sections,base) : sections[j];
    const z0=side+(cos>=0 ? front-side : side-rear)*cos;
    // A raised zygomatic arch runs from each cheekbone toward the ear.
    // Beneath it the masseter widens into the corner of the lower jaw.
    const dy=base-line;
    const temple=-3.5*gaussian(dy+18,33);
    const arch=5.1*gaussian(dy-26-.16*(z0-38),19);
    const masseter=p.planes[3]*gaussian(dy-100,40)-p.planes[2]*gaussian(dy-73,22);
    const sidePlane=gaussian(z0-62,52)*(temple+arch+masseter)*ramp(1-cos,.18,.55);
    const drop=end-base;
    const angleOfJaw=gaussian(z0-47,42)*ramp(1-cos,.25,.76)*gaussian(dy-126,42);
    // Rows are tightly packed at the chin. Measure the transition behind
    // the ear in physical height so that compression doesn't concentrate
    // the whole turn from skull to neck into the last millimetre.
    const mastoid=ramp(.46-cos,0,.65);
    const descent=lerp(ramp(arc,.4,1),1-ramp(drop,0,Math.min(end-start,63)),mastoid);
    const x=lerp(u*((u<0 ? left:right)+sidePlane),columns[i].x+.22*u*drop,descent)
      +u*(4.3+.55*p.planes[3])*angleOfJaw;
    const mask = ramp(cos,.04,.53);
    const lid = canthus(p,x);
    const mouth = mouthAt(p,x);
    const lidY = j<=topLid ? lid.top : lid.bottom;
    const eyeShift = (lidY-line)*(1-ramp(Math.abs(base-line),0,32))*(1-ramp(Math.abs(x-lid.eye[0]),26,39));
    const mouthShift = (mouth.y-seam)*(1-ramp(Math.abs(base-seam),0,34))*(1-ramp(Math.abs(x),53,76));
    let y = base+(eyeShift+mouthShift)*mask;
    const faceZ=mask===0 ? z0 : lerp(z0,relief(p,x,y,z0,lid,mouth),mask*ramp(base,top,top+30));
    const nasal=mask>0 && Math.abs(x)<72 && y>line-56 && y<p.nose[0]+53
      ? nasalRelief(p,x,y) : null;
    // Meet the throat at a glancing angle on the underside of the chin
    // and a much shallower slope across the occiput.
    const contour=columns[i].z+(cos>0
      ? cos*mental*(1-Math.exp(-drop/16.5))+.19*cos*(1-cos)*drop
      : cos*.68*drop);
    const depth=lerp(faceZ+(nasal?.depth??0)*mask,contour,ramp(arc,.35+.06*cos,.96));
    const z=cos<0 ? columns[i].occiput(base,depth) : depth;
    // Shared cheek vertices must keep identical deltas beyond the
    // measured lip corners, even where the rim slopes down into a fold.
    const topLip = j<=upper || (j===upper+1 && Math.abs(mouth.f)>=1);
    const motion = facialMotion(p,x,y,topLip,lid,j<=topLid,Math.max(ramp(cos,0,.65),ramp(z,8,94)*ramp(y,seam+15,seam+65)));
    const lowerCheek = ramp(y,line+34,line+92)*(1-ramp(cos,.31,.61));
    const [ds,dt]=p.guide && mask ? founderUV(p,x,y,lid,mouth) : [0,0];
    // The front study includes a swept fringe. Recede the temple into
    // clean skin under the shorter, sculpted hairline in profile.
    const recede=(p===portraits.mark || p.study && p.style!=='buzz') ?
      (1-ramp(y,p.eyeLine-87,p.eyeLine-41))*ramp(Math.abs(x),46,109) : 0;
    const s = x * (.94+.06*ramp(cos,0,.58)-.051*lowerCheek-.164*recede)+mask*ds;
    const [su,sv,blend] = sidePatch(p,theta,x,y,z);
    const cut = (p===portraits.daymond || p===portraits.kevin) ? 4 : 25;
    // At the crown all longitudes meet on the same patch of skin.
    // Ease the darker temple chart out before it pinches into a point.
    const pole=(p===portraits.daymond || p===portraits.kevin) ? 1-ramp(base,top,top+51) : 0;
    const edge = y + (cut+12*pole)*(1-ramp(base,top,top+65))+mask*dt;
    const bare=p===portraits.mark||p.study && p.style!=='buzz';
    const forehead=(p===portraits.mark?111:117)+10*recede;
    const t=bare&&edge<forehead ? forehead+.5*(forehead-edge) : edge;
    const jawShade = ramp(y,p.eyeLine+78,p.chin)*ramp(130-z,0,76);
    const stubble = p===portraits.daymond ? (.121+.053*Math.sin(x*37+y*119))
      *ramp(-cos,-.55,-.06)*ramp(y,36,125)*(1-ramp(y,187,253)) : 0;
    const earShade=gaussian(z-(p.ear[4]??5),32)*gaussian(y-p.ear[1]-4,p.ear[2]*.91);
    const ambient = 1 - .30*ramp(-cos,-.37,.76)*(1-pole) - .38*jawShade - .17*ramp(y,p.chin-28,p.chin) - stubble-.27*earShade
      - (nasal?.shade??0);
    const cheek = cheekPatch(p,x,y,z,p===portraits.daymond
      ? .11+.71*ramp(y,line-136,line+90)
      : .21+.61*ramp(y,line-41,line+76));
    if(nasal) y+=nasal.drop*mask;
    const vertex={x:x+(nasal?.lateral??0)*mask,y,z,s,t,light:ambient,motion,
      patch:[su,sv,blend*(1-pole)],cheek,anchor:0};
    if(j===jaw-3)rim[i]=vertex;
    if(j===jaw) {
      const before=rim[i];
      vertex.dx=(x-before.x)/(y-before.y);
      vertex.dz=(z-before.z)/(y-before.y);
      if(fit.top) vertex.band=neckband(fit.width,fit.top,theta,.78);
      rim[i]=vertex;
    }
    return vertex;
  },true,[topLid,upper]);
  // Both wet margins meet on the curve of the eye. The upper lid rolls
  // down farther than the lower lid rises. Expressions can move their
  // point of contact, but must never pull a closed eye apart again.
  const width=across+nape+1;
  const blink=targets.indexOf('blink');
  for(let i=0;i<=across;i++) {
    const a=3*(topLid*width+i), b=a+3*width;
    for(let k=0;k<3;k++) {
      const top=a+k, bottom=b+k;
      const up=mesh.points[top], down=mesh.points[bottom];
      const close=mesh.deltas[blink];
      const meet=lerp(up+close[top],down+close[bottom],.5);
      close[top]=meet-up;
      close[bottom]=meet-down;
      for(const delta of mesh.deltas) {
        if(delta===close) continue;
        delta[top]=delta[bottom]=lerp(delta[top],delta[bottom],.71);
      }
    }
  }
  mesh.jawRow = jaw;
  mesh.lip = {row:upper,width,center:across/2};
  return mesh;
}

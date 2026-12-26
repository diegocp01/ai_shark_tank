// Body dimensions are independent of the face. A standing actor's hip height
// follows the leg chain, while a seated actor always bears weight on the seat.
import * as THREE from 'three';

const {smoothstep,lerp,clamp} = THREE.MathUtils;
// The cushion compresses roughly a centimetre under a seated actor. The
// same dimensions drive the chair mesh, resting wrists and foot placement.
export const SEAT = { cushion: .495, arm: .702, inset: .058, hip: .591 };
export const restingPose = { kevin: "sit", daymond: "sit", mark: "sitSlouch", barbara: "sitLean", lori: "sitCrossLegs" };

// The episode seed directs the entrance. Only the pitch and the name
// determine a presenter's fit, so a replay never recasts the speaker.
export function castFounder({founder,category}) {
  const {name,accent,skin,suit,hair,hairStyle,beard,lashes,voiceRegister}=founder;
  const top=founder.top || ({
    hardware:'open-collar',food:'open-collar',consumer:'blazer',
    climate:'turtleneck',health:'turtleneck',
  }[category] || 'suit');
  // A consumer pitch gets a blazer. Keep its shoe last independent of
  // the jacket, since ankle height sets the pelvis and handshake reach.
  const look={top,suit,skin,hair,hairStyle,beard,lashes,
    footwear:founder.footwear || (top==='dress'?'pump':'oxford'),
    faceShape:voiceRegister==='higher'?'oval':'broad',brows:'soft',mouth:'smile'};
  const seed=Array.from(name || 'Founder').reduce((v,c)=>(v*31+c.charCodeAt(0))>>>0,0);
  return {look,color:accent,seed,pose:'stand'};
}

// Shoulder to elbow and elbow to wrist are physical lengths in metres.
// They stay independent of chest, hip and garment width during rotation.
const stance = {
  barbara: { shift: .026, step:-.092, turnout:.128, turn: .114, arm:.282, forearm:.229, stoop:.063, slope:.011, hand:[.925,.928,.90] },
  kevin:   { shift:-.011, step: .082, turnout:.175, turn:-.058, arm:.304, forearm:.264, stoop:.106, slope:.018, hand:[1.075,1.043,1.10] },
  daymond: { shift: .015, step: .121, turnout:.233, turn: .079, arm:.289, forearm:.254, stoop:.074, slope:.009, hand:[1.115,1.033,1.107] },
  lori:    { shift:-.036, step: .108, turnout:.107, turn:-.142, arm:.289, forearm:.234, stoop:.034, slope:.012, hand:[.94,.950,.924] },
  mark:    { shift: .038, step:-.144, turnout:.138, turn: .096, arm:.329, forearm:.272, stoop:.091, slope:.021, hand:[1.062,1.097,1.05] },
};

const fit = {
  // Bicep, sleeve (at cuff) and shoulder padding vary independently. Girth
  // and taper apply to the torso, so the waist never changes the arm size.
  // Sternum height, abdominal projection and forward displacement of
  // the joint under the occiput from the collar are in metres.
  kevin:   { width:.978, height:1.022, depth:1.14, girth:1.085, taper: .087, chest:.012, sternum:.317, abdomen:.019, sleeve:1.03, bicep:1.008, pad:.91,
    leg:1.035, hip:.096, thigh:1.07, ankle:.057, shoe:1, spread:.072, stance:.041, tilt:-.018, skull:[1.070,1.025,1.04], rise:.004, projection:.030 },
  daymond: { width:1.022, height:.952, depth:1.185, girth:1.082, taper:-.057, chest:.025, sternum:.309, abdomen:.016, sleeve:1.055, bicep:1.033, pad:1.1,
    leg:.971, hip:.098, thigh:1.115, ankle:.057, shoe:.975, spread:.166, stance:.058, tilt:.013, skull:[1.097,1.039,1.075], rise:.002, projection:.027 },
  mark:    { width:1.066, height:1.116, depth:1.121, girth:1.022, taper:-.059, chest:.033, sternum:.326, abdomen:.024, sleeve:1.015, bicep:.972, pad:.74,
    leg:1.122, hip:.095, thigh:1.014, ankle:.057, shoe:1.09, spread:.009, stance:.077, tilt:.03, skull:[1.073,1.008,1.095], rise:.004, projection:.032 },
  lori:    { width:.842, height:.97, depth:.994, girth:1.0, taper:-.177, chest:.051, sternum:.281, abdomen:.005, sleeve:.866, bicep:.756, pad:.12,
    leg:.995, hip:.085, thigh:.947, ankle:.095, shoe:1, spread:-.036, stance:.008, tilt:-.023, skull:[1.083,1.015,1.053], rise:.007, projection:.021 },
  barbara: { width:.794, height:.933, depth:.932, girth:1.01, taper:-.126, chest:.035, sternum:.275, abdomen:.009, sleeve:.94, bicep:.784, pad:.84,
    leg:.949, hip:.083, thigh:.892, ankle:.095, shoe:.948, spread:-.09, stance:.015, tilt:.011, skull:[1.039,.991,1.01], rise:-.002, projection:.024 },
};

export function buildFor(look,seed=1) {
  const person = look.portrait || look.model;
  if (fit[person]) return { ...fit[person], ...stance[person], heel:fit[person].ankle>.07 };
  const slim = look.faceShape === 'oval';
  const heel = look.footwear ? look.footwear==='pump' : look.top === 'blazer' || look.top === 'dress';
  const varied = look.faceShape || look.top !== 'suit';
  const length = varied ? Math.sin(seed*1.431)*.045 : 0;
  const frame = varied ? Math.cos(seed*3.41)*.065 : 0;
  const reach=look.faceShape ? .032*Math.sin(seed*.927) : 0;
  const mass=look.faceShape ? .071*Math.cos(seed*1.283) : 0;
  const carriage=look.faceShape?Math.cos(seed*.331):0;
  const palm=slim?[.934,.957,.93]:[1.024,1.056,1.03];
  return {
    width:(slim?.844:.979)+frame, height:(slim?.996:1.061)+length*.63,
    depth:(slim?.957:1.035)+frame+.45*mass, girth:1+frame*.7+mass, taper:(slim?-.124:-.068)+frame+.79*mass,
    chest:slim?.027:.021, sternum:slim?.288:.312, abdomen:.007+.067*mass, sleeve:(slim?.934:1)+frame, leg:(slim?.986:1)+length,
    bicep:(slim?.84:.906)+frame+.61*mass, pad:look.top==='dress'||look.top==='turtleneck'?.15:.77,
    hip:slim?.085:.092, thigh:(slim?.944:1)+frame+.71*mass, heel, ankle:heel?.095:.057, shoe:slim?.97:1,
    spread:0, stance:slim?.014:.051, tilt:0, skull:slim?[1.036,1,1]:[1.075,.99,1.101],
    rise:.008+.003*carriage, projection:(slim?.022:.026)-.0025*carriage,
    shift:slim?-.027:.019, step:slim?.102+.017*carriage:-.116+.025*carriage, turnout:(slim?.134:.165)+.036*carriage, turn:slim?-.08:.054,
    arm:(slim?.299:.312)*(1+reach), forearm:(slim?.238:.259)*(1+.63*reach+.37*length),
    stoop:(slim?.045:.067)+.013*carriage, slope:(slim?.012:.016)+.004*carriage,
    hand:[palm[0]*(1+.44*mass),palm[1]*(1+reach),palm[2]*(1+.5*mass)],
  };
}

// Horizontal sections of a single leg. First column is the distance from the
// hip (mm at nominal height), followed by width, depth, fore/aft offset.
const trouserCut = [
  [-81,0,0,-12],[-62,56,73,-11],[-25,85,101,-11],[22,91,114,-9],[85,89,109,-3],
  [161,84,98,3],[254,74,84,4],[327,65,75,3],[386,63,71,2],[420,62,69,2],
  [457,60,65,0],[515,60,67,-5],[562,58,66,-7],[644,53,59,-5],[748,48,54,-1],
  [774,48,52,-1],[790,50,55,1],[801,50,56,1],[807,47,53,1],[809,44,51,1],
];
const legCut = [
  [0,88,101,0],[62,87,102,2],[149,78,92,7],[218,68,87,9],[307,54,69,5],
  [364,50,60,3],[399,52,56,0],[420,52,57,1],[450,48,55,-4],[489,48,56,-8],
  [552,51,62,-14],[584,49,60,-15],[651,39,49,-11],[719,30,38,-5],[748,27,34,-3],
];
// Sections down the exposed ankle and foot. The first value is the drop
// in millimetres from the ankle, followed by width, heel and instep.
const ankleForm=[
  [-103,26,-34,27],[-80,27,-37,31],[-61,25,-33,30],[-39,24,-31,28],
  [-21,24,-30,28],[-7,25,-33,31],[6,24,-33,40],[16,23,-31,56],
  [25,23,-20,75],[38,24,14,98],[48,30,39,119],[57,32,66,135],
  [65,28,80,139],[70,20,92,135],
];
const bell=(x,r)=>Math.exp(-((x/r)**2));

function instepAt([drop,r,back,front],a,side) {
  const u=Math.sin(a),v=Math.cos(a);
  // The lateral ankle bone sits lower than the medial one. Round the
  // heel, narrow the arch and guide the toe box slightly inwards.
  const bone=bell(drop+7-6*side*u,11)*Math.abs(u)**6;
  const z=lerp(back,front,(1+v)*.5);
  const arch=bell(z-39,31)*smoothstep(drop,13,50);
  const x=(r+3.6*bone-arch*(4-2.6*u*side))*u-side*7*smoothstep(z,39,144);
  const tendon=bell(u-.11*side,.18)*Math.max(0,v)*bell(drop,34);
  const value=(1-.15*bone+.047*tendon)*(1-.37*smoothstep(drop,33,61))
    *(.936+.064*smoothstep(drop,-78,-52));
  return [x*.001,-drop*.001,(z+1.6*tendon)*.001,value];
}

function sections(rows, n) {
  const output=[];
  for(let k=1;k<rows.length;k++) {
    const a=rows[k-1],b=rows[k],c=rows[Math.max(0,k-2)],d=rows[Math.min(k+1,rows.length-1)];
    const count=Math.max(2,Math.ceil((b[0]-a[0])/n));
    for(let j=0;j<count;j++) {
      const u=j/count, h=b[0]-a[0];
      output.push(a.map((v,i)=>{
        const s=(b[i]-c[i])/(b[0]-c[0]),t=(d[i]-a[i])/(d[0]-a[0]);
        return lerp(v,b[i],u*u*(3-2*u))+h*u*(1-u)*((1-u)*s-u*t);
      }));
    }
  }
  output.push(rows.at(-1));
  return output;
}

// Duplicate the first sample at the UV seam, but share its shading normal.
// Recalculate after bending so a vertical line never bisects a kneecap.
function ringNormals(geometry,steps) {
  geometry.computeVertexNormals();
  const {normal}=geometry.attributes;
  const n=new THREE.Vector3(),other=n.clone();
  for(let a=0;a<normal.count;a+=steps+1) {
    const b=a+steps;
    n.fromBufferAttribute(normal,a).add(other.fromBufferAttribute(normal,b)).normalize();
    normal.setXYZ(a,n.x,n.y,n.z);
    normal.setXYZ(b,n.x,n.y,n.z);
  }
}

function surface(parent, name, material, rings, steps, sample) {
  const indices=[], points=[], uv=[], colors=[];
  for(let j=0;j<rings;j++) {
    for(let i=0;i<=steps;i++) {
      const [x,y,z,shade=1]=sample(j,i/steps*2*Math.PI);
      points.push(x,y,z);
      colors.push(shade,shade,shade);
      uv.push(i/steps,j/(rings-1));
      if(!i||!j) continue;
      const d=j*(steps+1)+i,b=d-steps-1;
      indices.push(b-1,d-1,b,b,d-1,d);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  ringNormals(geo,steps);
  const mesh=new THREE.Mesh(geo,material);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.name=name;
  parent.add(mesh);
  return mesh;
}

function fabric(material) {
  const cloth=material.clone();
  cloth.vertexColors=true;
  return cloth;
}

// Both the trouser yoke and a knit hem are fitted to this same oval.
export function trouserWaist(body) {
  const cinch=body.girth+.8*body.taper;
  return {
    waist:Math.min((body.hip+.070*body.thigh)*.954,(.181*cinch-.011)*body.width),
    lowerBack:Math.min(.126,.13*cinch*body.depth-.012),
    beltFront:Math.min(.078,.099*body.depth*cinch-.012),
  };
}

// Cut each trouser half from the waistband down through the inseam. A
// third of the top loop is sewn to the other half on the sagittal plane.
// The rest forms the waistband. Below this the grain turns with the thigh.
function trouserYoke(hip,side,body,geometry,profile,steps) {
  const {position:p,color}=geometry.attributes;
  const end=254;
  const span=(end-profile[0][0])*.001*body.leg;
  const reach=end*.001*body.leg;
  // The top edge sits at the waist, well above the widest part of the
  // seat. Match the jacket's suppression here without narrowing the thigh.
  const {waist,lowerBack,beltFront}=trouserWaist(body);
  const seams=[];
  for(let i=0;i<=steps;i++) {
    const a=i*2*Math.PI/steps;
    const u=side*Math.sin(a),v=Math.cos(a);
    const at=Math.asin(clamp(u,-1,1));
    const turn=clamp((at+Math.PI/6)*.75,0,Math.PI/2);
    const depth=Math.cos(turn)*Math.sign(v);
    const front=Math.max(0,depth);
    const inside=clamp((-at-Math.PI/6)*3/Math.PI,0,1);
    const width=waist*Math.sin(turn);
    const rise=smoothstep(inside,0,1);
    const back=Math.max(0,-depth);
    const baseY=.079-.176*rise;
    const baseZ=beltFront*front-lowerBack*back-.027*(1-Math.abs(depth));
    const arc=Math.sin(Math.PI*rise);
    const z=baseZ*Math.cos(Math.PI*.5*rise)+(.029*front-.041*back)*arc;
    const x=side*width;
    const saddle=smoothstep(inside,0,.54);
    const tangent=new THREE.Vector3(side*(.071*Math.sin(turn)+.056*saddle),
      -.242*(1-saddle)-.053*saddle,.031*front-.82*lowerBack*back+.052*saddle);
    const seated=new THREE.Vector3(side*(.033*Math.sin(turn)+.018*saddle),
      -.092*front*(1-saddle),.138*front*(1-.45*saddle));
    const extension=.024*rise+front*.023*arc;
    seams.push({top:new THREE.Vector3(x,baseY,z),tangent,seated,u,v,front,inside,extension});
  }
  const pattern=[];
  for(let j=0;j<profile.length&&profile[j][0]<end;j++) {
    const distance=profile[j][0];
    const t=(distance-profile[0][0])/(end-profile[0][0]);
    const s=t*t*(3-2*t);
    const bow=t*(1-t)**2;
    const grain=4*t*(1-t);
    for(let i=0;i<=steps;i++) {
      const k=j*(steps+1)+i;
      const {top,tangent,seated,u,v,front,inside,extension}=seams[i];
      const fromHip=top.clone().sub(hip.position).multiplyScalar(1-s).addScaledVector(tangent,bow);
      const bend=seated.clone().multiplyScalar(bow);
      // The adductor mass fills the upper inseam, then runs diagonally
      // into the medial knee. Leave ease here when the wearer stands.
      // Transfer that slack to the inner fold as the thigh comes up.
      const inner=smoothstep(-u,.41,.98)*smoothstep(t,.043,.551)*(1-smoothstep(t,.58,1));
      const fullness=(.0061+.066*body.stance)*inner;
      fromHip.x-=side*fullness;
      bend.x+=side*(fullness+.075*bow*smoothstep(inside,0,.54));
      // Fold into the lap on the bias, with finer gathers at the fly.
      const line=t+.27*u+.078*v+.053*side+.112*inside;
      const tuck=(bell(line-.486,.071)-.62*bell(line-.558,.04))*smoothstep(-u,-.73,.77);
      const bias=bell(t-.54,.22)*bell(u+.34,.51)*grain;
      const folds=(.0053*tuck+.0014*Math.sin(36*line-4*u)+.0011*Math.sin(58*t+3*u))*front*grain+
        .0038*bias*Math.sin(t*49+u*14+side);
      bend.y+=folds-.013*grain*front*(1-inside);
      bend.z+=.24*folds+extension*(1-s);
      const shape=smoothstep(distance,0,130);
      const w=lerp(.092*body.thigh*side*u,p.getX(k),shape);
      const d=lerp(.105*body.thigh*v,p.getZ(k),shape);
      const leg=new THREE.Vector3(w*s,-reach*s+span*t*t*(1-t),d*s);
      const fly=bell(top.x,.007)*front*(1-smoothstep(inside,.41,.92))*bell(t,.078);
      fromHip.z-=.0022*fly*(1-s);
      const shade=lerp(.83-.4*inside-.16*fly,color.getX(k),s)+folds*21;
      color.setXYZ(k,shade,shade,shade);
      const soften=smoothstep(t,0,.19)*(1-smoothstep(t,.49,.84))*smoothstep(-u,.03,.51)
        *(1-smoothstep(inside,.15,.78))*front;
      pattern.push({fromHip,bend,leg,seat:grain*(1-smoothstep(t,.69,1)),soften});
    }
  }
  // Round the turn from fly to thigh before animation. Smoothing the
  // coefficients once is equivalent to smoothing every posed surface.
  for (const key of ["fromHip","bend","leg"]) {
    const copy=Array.from({length:steps},()=>new THREE.Vector3());
    for(let j=steps+1;j<pattern.length;j+=steps+1) {
      for(let pass=0;pass<8;pass++) {
        for(let i=0;i<steps;i++) copy[i].copy(pattern[j+i][key]);
        for(let i=0;i<=steps;i++) {
          const row=pattern[j+i];
          const f=.31*row.soften;
          row[key].multiplyScalar(1-2*f)
            .addScaledVector(copy[(i+steps-1)%steps],f).addScaledVector(copy[(i+1)%steps],f);
        }
      }
    }
  }
  const point=new THREE.Vector3(),inverse=new THREE.Quaternion();
  return seatBlend=>{
    inverse.copy(hip.quaternion).invert();
    const support=SEAT.cushion-hip.parent.position.y-hip.position.y;
    for(let k=0;k<pattern.length;k++) {
      const {fromHip,bend,leg,seat}=pattern[k];
      point.copy(leg).applyQuaternion(hip.quaternion).add(fromHip).addScaledVector(bend,seatBlend);
      // Let the cushion compress the underside of the fabric. It restores
      // its round section as soon as the knee leaves the chair.
      if(point.y<support) point.y+=.85*(support-point.y)*seatBlend*seat;
      point.applyQuaternion(inverse);
      p.setXYZ(k,point.x,point.y,point.z);
    }
  };
}

// A crease breaks at the patella, follows the taper over the calf, and gathers
// against the shoe. The surface wraps the moving knee instead of two tubes
// intersecting one another at a hinged seam.
export function fitLeg(hip,materials,side,body) {
  const knee=new THREE.Group(),foot=new THREE.Group();
  const upper=.42*body.leg,lower=.41*body.leg;
  knee.position.y=-upper;
  foot.position.y=-lower;
  hip.add(knee);
  knee.add(foot);
  const bare=materials.skirt;
  const profile=sections(bare?legCut:trouserCut,bare?6:8);
  if(bare) {
    for (const row of profile) {
      const slim=.64+.36*smoothstep(row[0],301,398);
      row[1]*=slim; row[2]*=slim;
    }
  }
  const cloth=fabric(bare?materials.shin:materials.trousers);
  const steps=48;
  const bends=[], footPoints=[];
  const rings=materials.heel ? sections(ankleForm,5) : [];
  const exposed=bare ? rings.filter(row=>row[0]>-79) : [];
  const mesh=surface(hip,bare?'Leg':'Pressed trousers',cloth,profile.length+exposed.length,steps,(j,a)=>{
    if(j>=profile.length) {
      const row=exposed[j-profile.length];
      const [x,y,z,shade]=instepAt(row,a,side);
      footPoints.push({x,y,z,t:smoothstep(row[0],-79,18)});
      return [x,y-upper-lower,z,shade];
    }
    const [distance,rx,rz,offset]=profile[j];
    const u=Math.sin(a),v=Math.cos(a);
    const outer=side*u;
    const ankle=smoothstep(distance,522,794);
    const size=lerp(body.thigh,body.thigh*.53+.47,ankle);
    const waist=bare?1:lerp(.81,1,smoothstep(distance,16,178));
    const kneecap=Math.exp(-(((distance-416)/39)**2));
    const rise=bare?0:Math.exp(-(((distance-112)/94)**2));
    // The front crease twists slightly with the shin. At the break of
    // the trouser it flattens against the tongue of the shoe.
    const twist=outer+.076*ankle-.052*bell(distance-450,131);
    const pressed=bare?0:(1-kneecap*.92-ankle**3*.65)*bell(twist,.157)*(1-rise);
    const ridge=distance-747+(outer-.37*side)*21+v*8;
    const breakFold=bare?0:bell(ridge-9,15)*3.6-bell(ridge+9,11)*3.5;
    const tension=distance-476+46*outer+v*11-8*side;
    const diagonal=bare?0:(2.5*bell(tension-12,18)-2.9*bell(tension+5,16))
      *smoothstep(-outer,-.72,.48);
    const bias=distance-166+66*outer-12*side;
    const drag=bell(bias,19)-.69*bell(bias-23,14)+.54*bell(bias-43,23);
    const folds=bare?0:
      rise*(Math.sin(distance*.089+outer*3.1+side*.7)*3.3+Math.sin(distance*.155+outer*4.8)*1.5)*Math.max(0,v)+
      3.1*drag*smoothstep(-outer,-.46,.68)*Math.max(0,v)+
      kneecap*(1-v*.65)*2.6*Math.sin(distance*.155+outer*2.7)+
      ankle**3*(1-Math.abs(v)**18)*Math.sin(distance*.127+outer*3.7+v*1.7)*2.3+breakFold+diagonal;
    const calf=bell(distance-533+outer*25,63);
    const swell=bare?(4.3*calf-1.7*kneecap*outer-2.6*bell(distance-467,24)
      +3*bell(distance-428+14*outer,17)*u*u-1.5*bell(distance-503+25*outer,40)*Math.max(0,v)):0;
    const x=(rx+folds+swell)*size*lerp(waist,1,.5)*u;
    const shin=bell(outer+.26,.24)*bell(distance-592,125);
    const kneecapEdge=bell(distance-444+outer*7,9)*Math.max(0,v)**4;
    const crest=7.1*kneecap*Math.max(0,v)**6+2.8*shin*Math.max(0,v)
      -2.1*calf*Math.max(0,-v)-1.7*kneecapEdge;
    const z=(rz+folds+pressed*4)*size*waist*v+offset+(bare?crest:0);
    const hem=bare?0:ankle**5*(7*v+Math.sin(a*3)*1.4)+(materials.heel?24*ankle:0);
    const down=(distance-420)*body.leg-hem;
    const t=smoothstep(down,-105,105);
    // A fan of folds bunches toward the inside seam. The broad front
    // panel is progressively drawn taut over the patella during flexion.
    const pocket=down+outer*32-6*side;
    const slack=bare?0:(4.8*bell(pocket+8,11)-3.9*bell(pocket-9,13)
      +3.1*bell(pocket-29,11)-2.8*bell(pocket+32,12))*smoothstep(-v,-.39,.77);
    bends.push({down,t,z,x:x*.001,sideFold:slack*u*.001,soft:Math.exp(-((down/84)**2)),
      fold:bare?0:2.6*Math.sin(distance*.166+3*outer)*smoothstep(-v,-.18,.6)+slack*v});
    const seam=bell(v+.07,.067)*smoothstep(outer,.72,.99);
    const shade=bare ? .932-.55*(1-smoothstep(distance,350,432))+.083*shin
      -.08*kneecap*(1-v)-.06*calf*outer-.15*bell(distance-454,21)*v**4-.042*kneecapEdge :
      1-.18*(1-smoothstep(distance,18,174))-.37*rise*Math.max(0,-outer)
        -.06*pressed-.19*rise+.026*folds-.17*seam-.27*smoothstep(distance,796,809);
    return [x*.001,-upper-down*.001,z*.001,shade];
  });
  mesh.frustumCulled=false;
  const {geometry}=mesh;
  if (bare) {
    geometry.setAttribute('restLeg', geometry.attributes.position.clone());
    const {color}=geometry.attributes;
    for(let j=0;j<profile.length;j++) {
      const d=profile[j][0];
      for(let i=0;i<=steps;i++) {
        const k=j*(steps+1)+i, a=i*Math.PI*2/steps;
        const warmth=bell(d-422,38)*Math.max(0,Math.cos(a))+.48*bell(d-745,34);
        const tone=.027*Math.sin(d*.067+side*a*3)+.012*Math.cos(d*.145-a*7.0);
        const base=color.getX(k);
        color.setXYZ(k,base*(1+.085*warmth+tone),base*(1-.116*warmth+tone),
          base*(1-.105*warmth-.62*tone));
      }
    }
  }
  const yoke=!bare && trouserYoke(hip,side,body,geometry,profile,steps);
  const prevHip=new THREE.Quaternion();
  let prevSeat;
  const pos=geometry.attributes.position;
  pos.setUsage(THREE.DynamicDrawUsage);
  let previous=Infinity;
  const previousFoot=new THREE.Quaternion(), bent=new THREE.Vector3(), ankle=bent.clone();
  function flex(seatBlend) {
    const angle=knee.rotation.x;
    const fit=yoke && (prevSeat!==seatBlend||prevHip.angleTo(hip.quaternion)>.0005);
    if(!fit && Math.abs(angle-previous)<.0005 && (!bare || previousFoot.angleTo(foot.quaternion)<.0005))return;
    if(fit) {
      yoke(seatBlend);
      prevHip.copy(hip.quaternion);
      prevSeat=seatBlend;
    }
    previousFoot.copy(foot.quaternion);
    previous=angle;
    const sn=Math.sin(angle),cs=Math.cos(angle);
    for(let j=0;j<profile.length;j++) {
      const first=j*(steps+1);
      const t=bends[first].t;
      if(t===0) continue;
      const sine=t===1?sn:Math.sin(t*angle),cosine=t===1?cs:Math.cos(t*angle);
      for(let i=first;i<=first+steps;i++) {
        const {down,z,x,sideFold,soft,fold}=bends[i];
        const axial=Math.abs(down)>42?Math.max(0,down):(down+42)**2/168;
        const depth=z+angle*soft*(fold+(bare?1.8:-1.2));
        if(sideFold)pos.setX(i,x+sideFold*angle);
        // Rotate cross sections about the hinge, preserving the volume over
        // the kneecap and tucking excess material into the popliteal fold.
        pos.setY(i,-upper-(down+axial*(cs-1)+depth*sine)*.001);
        pos.setZ(i,(-axial*sn+depth*cosine)*.001);
      }
    }
    // The instep and shin share their surface and normal field. Blend the
    // pointed foot into the calf during a step or while crossing the legs.
    for(let j=0;j<footPoints.length;j++) {
      const {x,y,z,t}=footPoints[j];
      bent.set(x,y,z);
      ankle.copy(bent).applyQuaternion(foot.quaternion);
      bent.lerp(ankle,t).add(foot.position).applyQuaternion(knee.quaternion).add(knee.position);
      pos.setXYZ(profile.length*(steps+1)+j,bent.x,bent.y,bent.z);
    }
    ringNormals(geometry,steps);
    pos.needsUpdate=true;
  }
  if(!bare && materials.heel) {
    surface(foot,'Instep',fabric(materials.skin),rings.length,steps,(j,a)=>instepAt(rings[j],a,side));
  }
  buildShoe(foot,materials,side,body);
  return {knee,foot,flex};
}

// Sections along the last. Distances in millimetres from the ankle's
// projection on the floor. The heel and forefoot both carry weight.
const oxford=[
  [-65,0,39,39],[-63,19,25,65],[-56,33,17,86],[-38,42,16,94],
  [-10,43,17,91],[24,42,19,97],[51,42,18,94],[80,48,13,76],
  [110,53,12,56],[133,52,12,49],[163,46,14,46],[193,38,18,46],
  [209,25,21,43],[217,12,25,38],[219,0,30,30],
];
const pump=[
  [-48,0,94,94],[-44,20,70,110],[-32,32,65,116],[-12,35,59,108],
  [13,35,54,82],[45,32,36,60],[75,37,15,39],[97,43,6,40],
  [117,43,5,47],[137,35,5,43],[168,22,9,35],[189,8,14,26],[196,0,18,18],
];
function buildShoe(foot,materials,side,body) {
  const heel=materials.heel;
  const scale=body.shoe;
  const ankle=body.ankle;
  const curve=sections(heel?pump:oxford,9);
  function upper(name,rows,mat,sole=false) {
    surface(foot,name,mat,rows.length,40,(j,a)=>{
      const [length,r,base,high]=rows[j];
      const tip=smoothstep(length,45,205);
      const shift=-side*tip*(heel?12:10);
      const width=r*(sole?1.04:1);
      const u=Math.sin(a),v=Math.cos(a);
      let bottom=base,top=high;
      if(sole) {
        bottom=heel?base-5:lerp(6,0,smoothstep(length,25,94))+8*tip**6;
        top=base+3;
      }
      // A flat lasting board seats the leather on the welt. Only the
      // upper half of a dress shoe has an arched section.
      const welt=.5+.5*Math.sign(v)*(1-(1-Math.abs(v))**5);
      const leather=v<0?.18*(1+v)**4:1-.82*(1-v)**1.15;
      const y=lerp(bottom,top,sole?welt:leather);
      const x=shift+Math.sign(u)*Math.abs(u)**.74*width;
      return [x*scale*.001, y*.001-ankle,length*.001*scale,1-.24*Math.max(0,-v)];
    });
  }
  upper('Welt',curve,fabric(materials.sole),true);
  upper(heel?'Patent leather pump':'Calfskin Oxford',curve,fabric(materials.shoe));
  const block=new THREE.Mesh(
    heel?new THREE.CylinderGeometry(.009,.005,.068,12):new THREE.CylinderGeometry(.042,.04,.012,24),
    materials.sole);
  block.position.set(0,(heel?.034:.006)-ankle,-.022*scale);
  block.scale.set(scale,1,scale*(heel?1:1.08));
  block.castShadow=true;
  foot.add(block);
  if(heel) return;
  const sock=new THREE.Mesh(new THREE.CylinderGeometry(.030,.031,.093,24),materials.trousers);
  sock.position.y=.044;
  foot.add(sock);
  for(let k=0;k<4;k++) {
    const z=.045+k*.009,y=.096-.0045*k;
    const lace=new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-.021,y-.007,z),new THREE.Vector3(0,y+.01,z-.002),
      new THREE.Vector3(.021,y-.007,z)),10,.00135,5,false),materials.sole);
    lace.position.y=-ankle;
    lace.scale.set(scale,1,scale);
    foot.add(lace);
  }
}

// The skirt is a single surface. Its hem follows both thighs, including
// the lifted leg in the crossed pose. Near the waist the grain stays upright.
export function fitSkirt(pelvis,limbs,materials,body) {
  const n=72, rows=56;
  const cloth=fabric(materials.trousers);
  cloth.side=THREE.DoubleSide;
  const skirt=surface(pelvis,'Pencil skirt',cloth,rows+1,n,(j,theta)=>{
    const side=Math.cos(theta)+.08;
    const seam=.32*bell(side,.07)-.136*bell(side-.10,.048);
    const shade=(j===rows ? .44 : j===rows-1 ? 1.22 : j===rows-2 ? .82 : 1)-seam;
    return [.17*Math.sin(theta),.066-.508*j/rows,.105*Math.cos(theta),shade];
  });
  skirt.frustumCulled=false;
  const {geometry}=skirt;
  const {position}=geometry.attributes;
  const left=new THREE.Vector3(),right=left.clone(),across=left.clone(),front=left.clone();
  const axis=left.clone(),middle=left.clone(),halfSpan=left.clone(),p=left.clone();
  const prevL=new THREE.Quaternion(),prevR=new THREE.Quaternion();
  let height=Infinity, advance=0;
  function drape(forward=0) {
    const {hipL,hipR}=limbs;
    if(Math.abs(height-pelvis.position.y)<.0001 && Math.abs(advance-forward)<.0001 &&
      prevL.angleTo(hipL.quaternion)<.0005 &&
      prevR.angleTo(hipR.quaternion)<.0005) return;
    prevL.copy(hipL.quaternion);
    prevR.copy(hipR.quaternion);
    height=pelvis.position.y;
    advance=forward;
    const sitting=1-smoothstep(height,SEAT.hip+.085,SEAT.hip+.192);
    // Spread the change in tension around the hem as the knees uncross.
    const gap=Math.abs(hipL.rotation.y-hipR.rotation.y);
    const pull=49-22*smoothstep(gap,.142,.46)*(1-smoothstep(gap,.538,.686));
    const length=.396*body.leg;
    for(let j=0;j<=rows;j++) {
      const q=j/rows;
      const t=Math.max(0,(q-.17)/.83);
      const transition=smoothstep(q,0,.37);
      const drop=t*length;
      left.set(0,-drop,0).applyQuaternion(hipL.quaternion).add(hipL.position);
      right.set(0,-drop,0).applyQuaternion(hipR.quaternion).add(hipR.position);
      middle.lerpVectors(left,right,.5);
      halfSpan.subVectors(left,right).multiplyScalar(.5);
      axis.set(0,-1,0).applyQuaternion(hipL.quaternion).add(p.set(0,-1,0).applyQuaternion(hipR.quaternion)).normalize();
      axis.lerp(p.set(0,-1,0),1-transition).normalize();
      across.set(1,0,0).addScaledVector(axis,-axis.x).normalize();
      front.crossVectors(axis,across);
      const width=lerp(.096,.063,t);
      const sweep=lerp(.131,.079,t);
      const weight=sitting*smoothstep(axis.z,.52,.89);
      // Standing, the skirt hangs from a continuous hip line. Following
      // both thigh centres immediately would pinch it between the legs.
      const hip=1-Math.max(0,1-q/.35)**1.62;
      const drape=smoothstep(q,.19,.72);
      const slack=.24+.76*sitting;
      for(let i=0;i<=n;i++) {
        const a=Math.PI*2*i/n;
        const u=Math.sin(a),v=Math.cos(a);
        const flanks=smoothstep(Math.abs(u),.33,.87);
        const diagonal=q+.123*u-.059*v;
        const gather=bell(diagonal-.47,.19)*Math.cos(48*diagonal+1.1);
        const flute=bell(q-.77,.25)*(Math.sin(6*a-2.7*q)+.4*Math.cos(a*15+q*3.7));
        const hem=bell(q-.981,.012)*.0017-.0026*smoothstep(q,.983,1);
        // Tension on the raised knee pulls two folds from the side seam.
        // Keep the fabric directly under the wrist smooth.
        const biasLine=q-.773+.23*v+.094*u;
        const tension=weight*flanks*(1-smoothstep(v,.36,.79));
        const crease=tension*(.0073*bell(biasLine,.052)-.0047*bell(biasLine-.064,.042)
          +.0054*bell(biasLine+.16,.047)-.0038*bell(biasLine+.102,.045));
        const fold=slack*(Math.sin(t*33+u*2.8)*bell(q-.34,.18)*.0036+flanks*.0042*gather)
          +Math.sin(a*7+q)*.0012+flanks*.0049*flute+hem+crease;
        const bias=Math.tanh((across.dot(halfSpan)*u+front.dot(halfSpan)*v)*pull);
        p.copy(middle).addScaledVector(halfSpan,bias).addScaledVector(across,u*(width+fold)).addScaledVector(front,v*(sweep+fold));
        // A crossed knee pulls the high side of the hem upward. Let the
        // unsupported cloth hang past the other thigh in a shallow arc.
        const loose=(.009*Math.sin(a-.42)+.004*Math.sin(3*a+.53)-.006*bias
          +weight*(.014*flanks-.026*bell(v+.57,.414)))*t**3;
        p.addScaledVector(axis,loose);
        const waist=.114+.27*q;
        const x=lerp(lerp((.114+.055*hip)*u,p.x,drape),lerp(waist*u,p.x,transition),sitting);
        const y=lerp(lerp(.107-q*(length+.147),p.y,drape),lerp(.107-q*.65,p.y,transition),sitting);
        const z=lerp(lerp((.088+.031*hip)*v-.018,p.z,drape),lerp((.088+q*.096)*v-.018,p.z,transition),sitting);
        // The underside rests on the cushion, then curves over its front
        // edge. Ease some of the displaced cloth out toward each side.
        const frontEdge=smoothstep(z+advance,.233,.351);
        const clearance=SEAT.cushion-height-.004-.066*frontEdge;
        const lift=weight*Math.max(0,clearance-y+.012);
        const compression=lift<.024 ? lift*lift/.048 : lift-.012;
        position.setXYZ(j*(n+1)+i,x+.14*u*compression,y+compression,z+.092*compression);
      }
    }
    position.needsUpdate=true;
    ringNormals(geometry,n);
  }
  return drape;
}

// Find the drop at which the straighter knee carries the weight. Both soles
// stay level, including when one foot is forward and the hips are off centre.
export function standingHeight(body,shift=null) {
  const length=.83*body.leg;
  const spread=length*body.stance;
  const x=body.shift+(shift?.x??0), z=shift?.z??0;
  // Whichever ankle is farther from its hip limits how high both hips
  // can sit. Allow a small amount of bend even on the straighter side.
  const longest=Math.max((spread-x)**2+(body.step-z)**2,(spread+x)**2+(body.step+z)**2);
  return .04+body.ankle+Math.sqrt(length**2-longest)-.002;
}

export function standingLegs(body,side,shift=null) {
  const down=standingHeight(body)-.04-body.ankle+(shift?.y??0);
  const lateral=side*.83*body.leg*body.stance-body.shift-(shift?.x??0);
  const forward=side*body.step-(shift?.z??0);
  const sole=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,side*body.turnout,0));
  return solveLeg(body,lateral,forward,down,side*body.turnout*.48,sole);
}

// Two-bone IK. Keep the knee pointed out along the natural line of the
// thigh. The ankle cancels the shin rotation to maintain the sole angle.
export function solveLeg(body,lateral,step,down,yaw,sole) {
  const a=.42*body.leg, b=.41*body.leg;
  const x=lateral*Math.cos(yaw)-step*Math.sin(yaw);
  const z=step*Math.cos(yaw)+lateral*Math.sin(yaw);
  const bend=Math.acos(clamp((x*x+z*z+down*down-a*a-b*b)/(2*a*b),-1,1));
  const along=a+b*Math.cos(bend);
  const roll=Math.asin(clamp(x/along,-1,1));
  const pitch=-Math.atan2(z,down)-Math.atan2(b*Math.sin(bend),along*Math.cos(roll));
  const foot=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,yaw,roll,"YXZ"))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(bend,0,0))).invert()
    .multiply(sole);
  const ankle=new THREE.Euler().setFromQuaternion(foot);
  return {hip:[pitch,yaw,roll],knee:[bend,0,0],ankle:[ankle.x,ankle.y,ankle.z]};
}

export const STAND_FORWARD = .42;
// Neutral blocking for single-actor previews. The episode fits both reaches.
export const CLASP = { reach: .485, height: 1.067 };

// Find the floor with each foot, bring the shoulders over the knees, then
// lift and unfold. The pelvis and the stage use the same transfer clock.
export function chairRise(progress) {
  const p=clamp(progress,0,1);
  const lift=smoothstep(p,.428,.962);
  const lean=smoothstep(p,.174,.49)*(1-smoothstep(p,.49,.927));
  const forward=STAND_FORWARD*(.38*smoothstep(p,.21,.508)+.62*smoothstep(p,.437,.887));
  return {p,lift,lean,forward};
}

export function risingLegs(body,side,seat,{p,forward,lift}) {
  const suffix=side>0?"L":"R";
  const hip=seat["hip"+suffix],knee=seat["knee"+suffix],foot=seat["foot"+suffix];
  const a=.42*body.leg, b=.41*body.leg;
  const reach=-a*Math.sin(hip[0])-b*Math.sin(hip[0]+knee[0]);
  const y=seat.pelvisY-.04-a*Math.cos(hip[0])-b*Math.cos(hip[0]+knee[0]);
  const crossed=hip[0]<-1.72;
  const move=side>0?smoothstep(p,.045,.286):smoothstep(p,.266,.428);
  const swing=Math.sin(Math.PI*move);
  // Express the starting and final shoe positions in chair space. After
  // each plant they're fixed there even as the body moves away from it.
  const x=lerp(reach*Math.sin(hip[1]),side*(a+b)*body.stance,move)+swing*(crossed?.047:0);
  const z=lerp(reach*Math.cos(hip[1])-SEAT.inset,STAND_FORWARD+side*body.step,move)+swing*(crossed?.077:0);
  const height=lerp(y,body.ankle,move)+swing*(crossed?.073:.024);
  const yaw=lerp(hip[1],side*body.turnout*.48,move);
  const sole=new THREE.Quaternion().setFromEuler(new THREE.Euler(...hip,"YXZ"))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...knee)))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...foot)))
    .slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(0,side*body.turnout,0)),move);
  const down=lerp(seat.pelvisY,standingHeight(body),lift)-.04-height;
  return solveLeg(body,x-body.shift*lift,z-forward+SEAT.inset*(1-lift),down,yaw,sole);
}

// At rest, solve the thigh pitch for the actual seat height, ankle stack and
// shin angle. The top leg in a crossed pose is deliberately off the floor.
export function seatedLegs(body,side,hip,seatHeight) {
  const crossed=clamp((-hip[0]-1.31)/.41,0,1);
  const shinPitch = side===1 ? .104 : -.133;
  const rest=Math.acos(clamp((seatHeight-.04-body.ankle-.41*body.leg*Math.cos(shinPitch))/(.42*body.leg),-.85,.85));
  const angle=lerp(-rest,-1.78,crossed);
  const lower=lerp(shinPitch,-.22,crossed);
  const yaw=hip[1]+side*body.spread*(1-crossed);
  return {
    hip:[angle,yaw,0],
    knee:[lower-angle,0,0],
    ankle:[-lower+.36*crossed,side*.061,0],
  };
}

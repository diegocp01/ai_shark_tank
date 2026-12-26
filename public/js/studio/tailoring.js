// The wool shell and the pieces on top share a cutting block in spine space.
// Keep lapel, shirt front, buttons and piping registered through every fit.
import * as THREE from 'three';
import { SEAT, trouserWaist } from './body.js';
import { neckband } from './neckline.js';

const {smoothstep:ramp,lerp}=THREE.MathUtils;
const bell=(x,w)=>Math.exp(-((x/w)**2));
const block=[
  // Spine y, half width, depth, centre of the original wool sections (metres)
  [-.123,.1785,.1162,-.0432],[-.114,.1833,.121,-.0432],[-.063,.1814,.118,-.0451],
  [.035,.1814,.1267,-.0422],[.143,.1833,.1354,-.0384],[.261,.1979,.1315,-.0394],
  [.359,.2066,.119,-.041],[.405,.2047,.106,-.039],[.437,.1717,.090,-.032],
  [.476,.096,.068,-.020],[.495,.071,.061,-.02],[.522,.066,.059,-.02],
];

// Lay the cotton on a smooth cutting form. Linear slices put hard horizontal
// highlights on every shirt and tie even though the underlying wool is curved.
function slope(i,k) {
  const a=block[Math.max(0,i-1)], b=block[i], c=block[Math.min(block.length-1,i+1)];
  if (b===a || b===c) return (c[k]-a[k])/(c[0]-a[0]);
  const l=(b[k]-a[k])/(b[0]-a[0]), r=(c[k]-b[k])/(c[0]-b[0]);
  return l*r<=0?0:2*l*r/(l+r);
}

function chestAt(x,y) {
  let i=1;
  while(i<block.length-1&&block[i][0]<y) i++;
  const a=block[i-1], b=block[i];
  const u=THREE.MathUtils.clamp((y-a[0])/(b[0]-a[0]),0,1);
  const span=b[0]-a[0];
  const value=k=>lerp(a[k],b[k],u*u*(3-2*u))+span*u*(1-u)*((1-u)*slope(i-1,k)-u*slope(i,k));
  const width=value(1);
  return value(3)+value(2)*Math.sqrt(Math.max(.001,1-(x/width)**2));
}

function weave(body,x,y,z,arm,open) {
  const side=x<0?-1:1;
  const a=Math.abs(x);
  const waist=bell(y-.135,.142);
  const fitted=body.pad<.3;
  const rib=bell(y-body.sternum,fitted?.085:.102);
  const front=ramp(z,-.018,.045);
  const ease=1-ramp(y,.31,.477);
  const torso=1-arm;
  const cap=bell(y-.409,.066)*ramp(a,.069,.214);
  const centre=.20+.017*ramp(y,-.06,.243);
  const upper=bell(y-.279,.115);
  const size=lerp(body.sleeve,body.bicep,ramp(y,.072,.231));
  // A jacket needs clearance around the working elbow. Keep the sleeve
  // head broad and taper from the forearm, leaving the cuff size alone.
  const straight=ramp(body.width,.895,.968);
  const sleeve=(size-1+(.025+.109*straight)*bell(y-.169,.112)
    +.034*straight*bell(y-.302,.092)-.041*bell(y-.064,.048)
    +.052*(1-ramp(y,-.088,-.052)))*arm;
  const inner=bell(a-.136,.04)*bell(y-.275,.084);
  // Cloth lies over the plane of the sternum and spans the rib cage.
  // A knit follows the contours closer than a canvas-backed jacket.
  const fullness=bell(a-.082,.064);
  const bridge=fitted?.73:.92;
  const arch=bell(y-body.sternum-.038,.095);
  const chest=body.chest*lerp(bridge,1,fullness)*rib*(1-.73*ramp(a,.100,.192));
  const under=bell(y-body.sternum+.089-.15*(a-.088),.037)*bell(a-.091,.079);
  // On a broad frame the lining bridges the small of the back. Let
  // the jacket hang from the blades, with room over the abdomen.
  const abdomen=body.abdomen*bell(y-.132,.142)*bell(a,.158);
  const hollow=bell(a-.139,.026)*bell(y-.346-.16*(a-.14),.055);
  // Shaped side seams and abdomen, with distinct sleeve ease at the elbow.
  const spread=((body.girth-1)*ease+body.taper*waist*(1-.41*straight))*torso;
  const tail=straight*torso*ramp(.092-y,0,.155);
  let width=a*(1+spread-.013*tail)+(a-centre)*sleeve;
  // Cloth gathers diagonally on the inside of the arm, with a straighter
  // seam along the outer line of the sleeve.
  const inside=ramp(centre-a,-.052,.048);
  const grain=2.2*(a-centre)+z;
  const puckers=Math.sin(y*128+grain*31+side*2)+.48*Math.sin(y*201+z*39);
  const cuffRipples=Math.cos(114*y-30*grain+side)*.00135*bell(y-.019,.061);
  const sleeveSet=bell(y-.065+.48*z+.15*grain,.015)-.8*bell(y-.047+.41*z+.16*grain,.010);
  const forearm=arm*sleeveSet*(.0014+.0016*inside);
  const wrinkle=(puckers*(.00039+.00165*inside)*bell(y-.213,.094)+cuffRipples)*arm;
  // Carry the outside seam down the humerus. The fabric falls straight
  // below the sleeve head, with a little inward pull towards the axilla.
  width-=cap*.003+arm*(upper*.009+.004*bell(y-.333,.047)*ramp(a,.194,.252));
  width+=torso*ramp(a,.053,.175)*(.006*arch-.005*bell(y-.179,.086)
    +.006*bell(y-.008,.065));
  // Preserve the deltoid and triceps while the cloth draws in above
  // the elbow. The change in radius dies out before the forearm.
  const deltoid=bell(y-.349,.051);
  const muscle=arm*(.033*deltoid+.022*bell(y-.245,.064));
  width+=muscle*(a-centre);
  width+=wrinkle*(a-centre)*18;
  width+=forearm*(a-centre)*21;
  let depth=z+z*spread+(z+.004)*sleeve;
  // Front and back of the sleeve have different ease. The biceps
  // peak above the crease. A straighter run of cloth covers the triceps.
  depth+=muscle*(z+.006)-arm*(z+.006)*(.016*upper+.017*bell(y-.211,.064));
  const hinge=arm*ramp(a,.187,.244);
  const shear=y-.252+.46*z+.12*(a-.226)+.007*side;
  const ridgeFold=bell(shear,.019)-.9*bell(shear-.022,.012);
  const valley=bell(shear+.059-.74*z,.013)-.81*bell(shear+.079-.74*z,.01);
  const scye=bell(y-.31,.061)*bell(a-.214,.054);
  const pullBack=y-.341-.57*(a-.187)+.312*z-.011*side;
  const backFold=(bell(pullBack,.014)-.82*bell(pullBack+.018,.011))*scye;
  const rumple=(.0028*ridgeFold+.002*valley)*hinge+.0032*arm*backFold;
  width+=rumple;
  depth+=(.003*backFold*torso+ramp(-z,.012,.062)*rumple)*-.79;
  depth+=front*torso*(chest+abdomen-.007*hollow-(fitted?.008:.003)*under);
  depth+=arm*(.0038*bell(y-.241,.064)*front-.0047*bell(y-.258,.086)*(1-front));
  depth+=front*torso*(body.taper*.14*waist+(.006+.003*straight)*bell(y-.191,.154));
  depth+=.004*cap-.011*inner;
  // Project the abdomen forward. The back has its own contour, so a
  // broad chest doesn't produce a matching hump behind the shoulders.
  depth+=torso*(-.009*bell(y-.302,.128)+.007*bell(y-.067,.127));
  // The shell hugs the lower back and drapes over the hips.
  const dorsal=ramp(-z,.026,.142);
  const bow=bell(y-.288,.133)*(.017+.036*(body.girth-1));
  const nape=bell(y-.409,.036)*.0056;
  depth+=torso*dorsal*((.029-.019*straight)*bell(y-.11,.127)
    +.015*bell(y+.117,.082)+.51*bow+nape+.006*straight*bell(y-.267,.103));
  depth+=tail*ramp(-z,.008,.125)*.013;
  // Fold the back into the waist with two unequal diagonal ripples
  // between the side darts. Keep ease over the blades and hips.
  const waistLine=y-.141+.39*a+.007*side+.015*Math.sin(11*x);
  const flanks=torso*ramp(-z,.051,.098)*bell(a-.104,.068);
  const drag=bell(waistLine,.02)-.65*bell(waistLine-.024,.011);
  const lower=bell(waistLine+.029+.31*a,.018)-.61*bell(waistLine+.049+.31*a,.012);
  depth+=flanks*(.0058*drag+.0041*lower);
  width-=flanks*(.004*drag+.0024*lower);
  // The two side panels are suppressed at the waist. Fabric spanning the
  // shoulder blades pulls into a diagonal fold above each rear dart.
  const scapula=bell(y-.337,.113)*bell(a-.105,.058);
  const backDart=bell(a-.116+.034*bell(y-.149,.175),.012)*bell(y-.158,.195);
  const foldBack=y-.227-.72*(a-.112)+.008*side;
  const diagonal=bell(a-.13,.057)*(bell(foldBack,.024)-.61*bell(foldBack-.026,.027));
  depth+=torso*ramp(-z,.035,.116)*(
    -.008*scapula+.0032*backDart+.0034*diagonal+.0037*bell(a,.012));
  // Compression at the elbow, front darts and soft diagonal drape down
  // from the armhole. These also break up the highlight on smooth sleeves.
  const dart=bell(a-(.099+.07*y),.0055)*bell(y-.18,.145);
  const fold=bell(y-.255+(a-.14)*.53,.068)*ramp(a,.097,.165);
  const pull=bell(y-.129-.46*a,.042)+.65*bell(y-.120+.41*a,.035);
  const pressure=ramp(a,.03,.081)*bell(a-.112,.097)*pull;
  const pullLine=y-.122-(a-.035)*(.47+.09*side);
  const tension=bell(a-.125,.072)*ramp(a,.015,.065)*ramp(y,.054,.12);
  const crease=.0031*fold*Math.sin(134*y+48*a+side)-.0035*dart+
    .0025*pressure*Math.cos(141*(y-.13)-61*a+side*.6)+
    tension*(.0046*bell(pullLine,.022)-.004*bell(pullLine-.022,.013)
      -.0026*bell(pullLine+.032,.014));
  depth+=torso*front*crease;
  depth+=(wrinkle+forearm)*z*17;
  // Bias folds in the front of the armhole hang off the sleeve seam.
  // Let the outer ridge trail into the biceps as the arm comes forward.
  const tensionLine=y-.302-.84*(a-.182)+.41*z+.014*side;
  const pinch=arm*front*bell(a-.189,.047)*bell(y-.299,.079);
  depth+=pinch*(.0068*bell(tensionLine,.019)-.0052*bell(tensionLine-.022,.012)
    +.0036*bell(tensionLine-.046,.016)-.0031*bell(tensionLine+.042,.018));
  // Tailor's pad and sleeve head. A coat holds a line over the acromion,
  // while a fine dress follows the natural slope of the shoulder.
  const roping=bell(arm-.539,.097);
  const join=bell(arm-.45,.046);
  const pad=bell(a-.211,.055)*ramp(y,.292,.419);
  // Carry the line from the trapezius to the sleeve seam. The old
  // shoulder pad peaked beyond the joint when the humerus rotated.
  const trap=bell(a-.132,.055)*ramp(y,.348,.442);
  const shoulderLift=cap*(.002-body.slope*ramp(a,.078,.238))+
    (.003+.003*body.pad)*trap+body.pad*(pad*.008+(.006*roping-.002*join)*ramp(y,.348,.429));
  width+=body.pad*(cap*.002+.0074*bell(a-.228,.029)*ramp(y,.366,.414));
  const ridge=bell(arm-.577,.103)*ramp(y,.27,.396);
  const seam=.0031*bell(arm-.45,.083)+.0016*join;
  depth+=(.0065*bell(arm-.65,.18)-seam+.0037*ridge)*front;
  depth+=ramp(-z,.054,.105)*(.73*seam-.0061*ridge);
  const lengthen=(body.arm-.27)*arm*ramp(.42-y,0,.27);
  const sleeveEnd=(.025+(side<0 && !fitted?.0022:0))*arm*ramp(.16-y,.01,.235);
  const height=y+shoulderLift-.003*ramp(a,.207,.246)*arm-lengthen+sleeveEnd;
  if(open && z>-.008) {
    const cutaway=(1-ramp(a,.048,.069))*ramp(y,.39,.457);
    depth-=.091*cutaway;
  }
  return [side*width,height,depth];
}

// Calculate the standing and seated position of a jacket point together.
// Welt pockets and the lower button use the same deformation as the shell.
function quarter(body,x,y,z,arm,w,h,d) {
  const a=Math.abs(x);
  const tail=ramp(.104-y,0,.163)*(1-arm);
  const front=ramp(z,-.055,.042);
  const clearance=.028+.017*bell(a-.105,.067)+.012*(1-body.width)
    +.017*ramp(a,.064,.156)+.015*bell(y+.101,.051)-.021*body.taper;
  const overThigh=ramp(a,.083,.151)*ramp(-y,.057,.105)*ramp(body.height,.958,1.08);
  const roll=tail*clearance*front+.033*overThigh*ramp(z,-.058,.009)*(1-arm);
  const flare=tail*(.074+.45*(1-body.width)-.36*body.taper+.054*ramp(a,.115,.181));
  const fall=.003*tail*Math.sin(56*x+8*y+.7);
  // A seated jacket opens at the lower button and folds across the belt.
  // Stagger the pressure on the two sides as the fabric meets the thighs.
  const pleat=bell(y+.007,.084)*front*(1-arm)*(.14+.86*ramp(a,.052,.126));
  const across=y+.33*a+.148*x+.012*Math.sin(30*x+9*y);
  const wave=Math.sin(91*across+.6)+.38*Math.cos(158*y-49*a+29*x);
  // The front hem rides up over each thigh with a small drop between
  // the knees. Above the fold the cloth stands proud of the waistband.
  const contact=front*tail;
  const lap=contact*bell(a-.123,.061)*ramp(-y,.005,.107);
  const belly=front*(1-arm)*bell(y-.042,.102)*bell(a,.143);
  // At the seat, take up the extra length across the lower back in
  // two folds. Let the hem itself curl under the seat of the trousers.
  const rear=ramp(-z,-.013,.058)*(1-arm);
  const drape=ramp(.036-y,0,.16)*rear;
  const seatY=(SEAT.cushion-SEAT.hip-.034)/body.height;
  const compression=(seatY+.144)*drape;
  const buckle=y+.046+.13*a+.005*Math.sin(48*x);
  const slack=rear*(.0065*bell(buckle,.022)-.004*bell(buckle-.026,.017));
  const tuck=rear*ramp(-y,.077,.128);
  // The shorter, more tapered blazer wraps under the hip above the
  // cushion. Without this return the two side vents splay out like fins.
  const wrap=(1-ramp(body.width,.78,.92))*ramp(-body.taper,.056,.107)*
    ramp(a,.055,.137)*ramp(-y,.023,.107)*(1-ramp(z,-.003,.059))*(1-arm);
  const turn=wrap*ramp(-y,.103,.144);
  const slouch=ramp(body.height,1.055,1.116)*drape;
  return [w*(1+flare),h-.021*tail+fall,d+roll,
    -w*(flare*.64+.125*tuck+.136*wrap+.129*turn),
    contact*(.092+.043*x)+.0014*wave*pleat+.012*lap+compression+.008*slouch-.001*wrap,
    -.74*roll+.0014*contact*Math.sin(y*92+a*17)+.0041*pleat*wave+.014*belly+.010*lap+
      .012*drape+.019*tuck-slack+.025*wrap+.024*turn];
}

// The pattern is authored as a closed surface. Give each front quarter
// its own edge down the centre line, retaining all skin and bend weights.
// A buttoned jacket can open below its last button. An open jacket falls
// to either side of the shirt as far up as the notch. Split the back
// hem separately for a centre vent under the lower spine.
function splitCoat(geo,height) {
  const p=geo.attributes.position, faces=geo.index.array;
  const seam=[], right=new Map();
  for (let i=0;i<p.count;i++) {
    if(Math.abs(p.getX(i))>1e-6 || p.getY(i)>(p.getZ(i)<0?.071:height)) continue;
    right.set(i,p.count+seam.length);
    seam.push(i);
  }
  for (let f=0;f<faces.length;f+=3) {
    if(p.getX(faces[f])+p.getX(faces[f+1])+p.getX(faces[f+2])<0) continue;
    for(let i=f;i<f+3;i++) faces[i]=right.get(faces[i])??faces[i];
  }
  function addEdge(attr) {
    const n=attr.itemSize;
    const data=new attr.array.constructor(attr.array.length+seam.length*n);
    data.set(attr.array);
    seam.forEach((from,i)=>data.set(attr.array.subarray(n*from,n*from+n),attr.array.length+n*i));
    return new THREE.BufferAttribute(data,n,attr.normalized);
  }
  for(const [key,attr] of Object.entries(geo.attributes)) geo.setAttribute(key,addEdge(attr));
  geo.morphAttributes.position=geo.morphAttributes.position.map(addEdge);
  const sort=(a,b)=>p.getY(a)-p.getY(b);
  const front=seam.filter(i=>p.getZ(i)>=0).sort(sort);
  const rear=seam.filter(i=>p.getZ(i)<0).sort(sort);
  // The narrow fold between the overlapping panels faces the inside
  // of the coat. From the side it must hide the set behind the actor.
  const lining=[];
  for (let j=1;j<rear.length;j++) {
    const a=rear[j-1], b=rear[j];
    lining.push(a,b,right.get(a),b,right.get(b),right.get(a));
  }
  return {split:p.count, edges:front.length?[front,front.map(i=>right.get(i))]:null, lining};
}

// Advancing the shoulder pulls a diagonal across the back and pushes
// the spare cloth in the sleeve up towards the armhole. Work in the
// original cutting pattern, before the shoulder and forearm rotate.
function shoulderPull(x,y,z,arm,knit) {
  const side=Math.sign(x), a=Math.abs(x);
  const fold=(r,w)=>.69*bell(r-1.45*w,1.53*w)-bell(r,w);
  const u=a-.215, v=z+.006;
  const flank=(1-arm)*ramp(-z,.028,.109)*ramp(a,.022,.131)*bell(y-.188,.101);
  const bias=y-.176-.63*(a-.123)-.17*(z+.115)+.011*side+.011*bell(a-.09,.06);
  const back=flank*(.0066*fold(bias,.012)+.0047*fold(bias+.049-.29*u,.013)
    +.0041*fold(bias-.058+.31*u,.016));
  // Sleeve cap. Leave the crown smooth, concentrate the tension on
  // the outer arm below it, then trail off around the triceps.
  const across=y-.297+.26*u-.55*v+.005*side+.006*Math.sin(32*v-14*u);
  const cap=arm*ramp(u,-.038,.032)*bell(y-.289,.071)*ramp(v,-.064,-.017);
  const fan=cap*(.0052*fold(across,.0094)+.0037*fold(across+.043-.43*v,.008)
    +.003*fold(across-.039+.21*u+.22*v,.008));
  const elbow=y-.182+.54*u-.41*v;
  const crook=arm*bell(y-.172,.076)*ramp(v,-.047,.042)*(.39+.61*ramp(-u,-.038,.03));
  const sleeve=fan+crook*(.0051*fold(elbow,.008)+.0042*fold(elbow+.048-.71*u,.007)
    +.0032*fold(elbow-.053-.16*u+.5*v,.009));
  const radial=sleeve/Math.max(.043,Math.hypot(u,v));
  const scale=knit?.69:1;
  return [side*scale*(radial*u+.61*back),-.27*scale*sleeve,scale*(radial*v-.89*back),
    THREE.MathUtils.clamp(-scale*(sleeve+back)*63,-.12,.48)];
}

// The bottom rings of a knit meet the waistband. Keep them in pelvis
// space as the shoulders turn. Ease the original chest pattern into
// the shorter ribbed hem without stacking two layers over the hips.
function knitHem(body,dress) {
  const {waist,beltFront,lowerBack}=trouserWaist(body);
  const bottom=((dress?.098:.064)-.03)/body.height;
  return (x,y,z,w,h,d)=>{
    const theta=Math.atan2(x/.18,(z+.043)/.12);
    const u=Math.sin(theta), v=Math.cos(theta);
    const t=THREE.MathUtils.clamp((y+.12338)/.34338,0,1);
    // Match the slope of the chest at the upper end. Keep the densely
    // sampled rings below it in order as the pattern shortens.
    const line=bottom+(.22-bottom)*t+.5*(.12338+bottom)*(t**3-t)+h-y;
    const fold=bell(y+.103,.014)-.52*bell(y+.069,.009);
    const knit=dress?.0011:.0028;
    const raised=knit*fold;
    const width=(dress?.121:waist+.011)+raised;
    const edge=dress ? (.092+raised)*v-.018 :
      ((v>0?beltFront+.010:lowerBack+.010)+raised)*v-.027*(1-Math.abs(v));
    const release=ramp(y,-.077,.149);
    return [lerp(u*width/body.width,w,release),line,
      lerp(edge/body.depth,d,release),1-ramp(y,-.031,.16)];
  };
}

export function cutWool(geo,body,look) {
  const jacket=look.top!=='dress' && look.top!=='turtleneck';
  const walkingCoat=jacket && Boolean(look.faceShape);
  const knitBand=jacket ? null : knitHem(body,look.top==='dress');
  const unbuttoned=look.model==='mark';
  const double=look.portrait==='daymond';
  const {split,edges,lining}=jacket ? splitCoat(geo,double?-Infinity:unbuttoned?.43:.04) : {split:Infinity};
  const {position:p,skinWeight,skinIndex}=geo.attributes;
  const colors=[];
  const seams=[];
  const gather=new Float32Array(p.count*3);
  const drag=[new Float32Array(p.count*3),new Float32Array(p.count*3)];
  const waist=[new Float32Array(p.count*3),new Float32Array(p.count*3)];
  const steps=jacket ? [new Float32Array(p.count*3),new Float32Array(p.count*3)] : [];
  for(let i=0;i<p.count;i++) {
    const original=p.getX(i), y=p.getY(i), originalZ=p.getZ(i);
    let arm=0;
    for(let j=0;j<4;j++) if(skinIndex.getComponent(i,j)!==0) arm+=skinWeight.getComponent(i,j);
    // The skirt of a jacket is held by the hips. Its chest follows
    // the spine. Blend through the waist and keep the lapels free.
    const hip=ramp(-originalZ,-.012,.061)*ramp(.157-y,0,.212);
    if(!arm && hip>0) {
      skinIndex.setXYZW(i,0,5,0,0);
      skinWeight.setXYZW(i,1-hip,hip,0,0);
    }
    const side=original>1e-6 || i>=split ? 1 : -1;
    const edge=jacket?ramp(originalZ,.006,.044)*Math.max(0,1-Math.abs(original)/.156)*(1-arm):0;
    const vent=ramp(.036-y,0,.176);
    const opening=unbuttoned ? (.057+.010*ramp(y,.144,.40))*(1-ramp(y,.372,.429))+.027*vent : double?0:.024*vent**2;
    const x=original+side*opening*edge;
    const z=opening*edge ? originalZ+chestAt(x,y)-chestAt(original,y) : originalZ;
    const [w,h,d]=weave(body,x,y,z,arm,look.top==='open-collar');
    const a=Math.abs(x);
    const underarm=bell(a-.16,.061)*bell(y-.238,.14);
    const lapelX=unbuttoned ? .057+(y-.14)*.303 : .012+(y-.14)*.434;
    const lapel=jacket?bell(a-lapelX,.013)*ramp(y,.116,.247)*ramp(z,-.012,.045):0;
    const seam=bell(double?original+.06:original,.007)*edge*bell(y-.035,.125);
    const corner=ramp(-y,.013,.128)*(1-ramp(Math.abs(original),.002,.084))*ramp(z,.009,.053);
    const hem=(double||!jacket?0:corner*.036)*(1-arm);
    const shoulder=.25*bell(arm-.45,.067)*bell(y-.377,.091);
    const dart=.26*bell(a-.099-.07*y,.006)*bell(y-.2,.142)*ramp(z,0,.038);
    const hinge=arm*bell(y-.157,.069);
    const sleeveFold=.027*Math.cos(137*y+48*x+34*z)*hinge;
    const fastener=bell(a-(double?.055:unbuttoned?.074:.008),.014)*
      (bell(y-.121,.013)+bell(y-.034,.013))*ramp(z,0,.038);
    // Two free edges with a 15 mm overlap. A crease and a small
    // shadow down the inner flap keep the slit legible in profile.
    const slit=jacket&&!arm ? ramp(.071-y,0,.161)*ramp(-z,.059,.109) : 0;
    const facing=slit*(1-ramp(a,0,.068));
    const underlap=side>0?facing:0;
    const shade=Math.max(.23,1-.58*underarm-.44*lapel-.33*seam-.104*hinge-.30*corner-shoulder-dart+sleeveFold-.54*fastener
      -.71*underlap*bell(a-.008,.018)+.17*facing*bell(a,.007));
    colors.push(shade,shade,shade);
    const setIn=lerp((arm-.45)*.16,a-.19,ramp(y,.354,.435));
    seams.push(setIn,original,originalZ,y);
    // A standing jacket falls outside the trouser waistband. As the hips
    // flex, the front quarters bunch up above the thigh instead of piercing it.
    const [px,py,pz,dx,dy,dz]=jacket?quarter(body,x,y,z,arm,w,h,d):[w,h,d,0,0,0];
    // Bias folds radiate out of a knit side seam and flatten where the
    // ribbing is under tension across the chest.
    const knit=!jacket ? (1-arm)*ramp(z,-.031,.025)*ramp(a,.02,.12) : 0;
    const diagonal=y+.17*a+.08*x+.006*Math.sin(21*x+11*y);
    const slack=knit*((.0037*Math.sin(109*diagonal+.42)+.0023*Math.cos(181*y-48*a))*bell(y-.122,.074)
      +.0032*Math.cos(125*(y-.47*a))*bell(y-.245,.057)*ramp(a,.083,.169));
    const ease=edge*vent*(unbuttoned?.018:double?0:.009);
    // The crossed quarters bridge the trouser fly and break against the
    // two thighs at different heights. Keep the overlap above the belt.
    const wrap=double ? edge*vent : 0;
    const lap=unbuttoned?0:double?.019*wrap:.026*edge*vent;
    const sweep=double?ramp(z,-.03,.06)*(1-arm)*ramp(.084-y,0,.116):0;
    const press=y+.025-.26*a+.15*x+.012*Math.sin(39*x);
    const curl=sweep*(.012*bell(press,.022)-.005*bell(press+.027,.017)
      +.009*bell(press-.061,.021));
    gather.set([dx+side*ease,dy+.009*wrap,dz-ease*.14+lap+curl],i*3);
    if (y>.017 && y<.453 && a>.02) {
      const [rx,ry,rz,shade]=shoulderPull(x,y,z,arm,!jacket);
      drag[Number(side<0)].set([rx,ry,rz],i*3);
      geo.attributes.pleat.setY(i,shade);
    }
    // The pelvis supports a seated coat at both side seams. As one
    // shoulder drops, the cloth above the loaded hip buckles outward.
    // End the folds before the central fastening and lapel edges.
    if(!arm && y>-.05 && y<.26) {
      const line=y-.085+.38*(a-.088)+side*.12*z;
      const weight=ramp(a,.046,.116)*bell(y-.085,.084)*ramp(z,-.092,.058);
      const ridge=weight*(.0072*bell(line,.018)-.0046*bell(line-.024,.013)
        +.0056*bell(line-.047,.019)-.0032*bell(line+.024,.012));
      waist[Number(side<0)].set([side*.66*ridge,-.28*ridge,.84*ridge],i*3);
    }
    let tuck=0, rise=0;
    if(walkingCoat && !arm && y<.01) {
      // The walking coat hangs from the hip. Leave ease at the front of
      // the thigh but let gravity turn the outer edge back over the side.
      const fall=ramp(-y,.024,.118)*ramp(z,-.044,.037);
      const outer=ramp(a,.086,.142);
      rise=fall*(.009+.013*bell(a-.079,.052));
      const narrow=1-ramp(body.width,.792,.86);
      const full=ramp(body.depth,.969,1.08);
      const easing=.012*(fall+bell(y+.032,.067));
      tuck=fall*(outer*(.004+.026*ramp(body.height,.96,1.076))+.0035*bell(a-.067,.031)
        -.003*bell(a-.02,.025) + .004*full)
        -narrow*easing*ramp(z,-.02,.06) - narrow*.017*fall*outer;
    }
    if (unbuttoned && !arm && y<.065) {
      // A seated jacket needs room over the thighs. When open and
      // standing the same length of cloth hangs beside the fly.
      const fall=ramp(-y,-.029,.110)*ramp(z,-.052,.029);
      const seat=ramp(a,.080,.147);
      tuck=fall*(.028+.022*seat)+.006*bell(y+.023,.032)*ramp(z,.003,.055)*ramp(-y,-.065,-.004);
      // Turn the free corner in toward the fly. Leave a little more
      // room over the thigh, where the hem has to follow the stride.
      const skirt=ramp(-y,.037,.123)*ramp(z,-.009,.042);
      const fold=skirt*(1-ramp(a,.075,.11));
      tuck+=.006*fold-.009*skirt*bell(a-.134,.023);
      rise=.005*(fall+fold);
      gather[3*i+1]-=rise;
      gather[3*i+2]+=tuck;
    }
    if(jacket && !arm && y<.035) {
      // The leading thigh lifts and carries just its half of the jacket.
      const lift=ramp(.035-y,0,.157)*ramp(z,-.054,.026)*(.34+.66*ramp(a,0,.064));
      const width=ramp(body.depth,.959,1.055);
      const drape=walkingCoat ? .454+.21*bell(a-.099,.031)+.344*bell(a-.016,.027)
        - .083*width - .058*ramp(a,.095,.142) : 1 + (unbuttoned ? .28*bell(a-.126,.023) : 0);
      steps[Number(side<0)].set([side*.012*lift,.046*lift,.055*lift*drape],i*3);
    }
    // The edge of the wool belongs under the neckband. Cut it below the
    // top button rather than leaving a strip of suit above the knot.
    const throat=jacket?ramp(y,.443,.494)*ramp(z,-.049,.021)*(1-ramp(a,.063,.112)):0;
    const flap=(side>0?.0045:-.002)*facing+.002*slit*bell(a-.03,.012);
    if(knitBand && !arm && y<.22) {
      const [bx,by,bz,pelvis]=knitBand(x,y,z,w,h,d+slack);
      skinIndex.setXYZW(i,0,5,0,0);
      skinWeight.setXYZW(i,1-pelvis,pelvis,0,0);
      p.setXYZ(i,bx,by,bz);
      continue;
    }
    // The trailing thigh lifts a long coat at the rear quarter. Maintain
    // an uninterrupted centre vent and return to the fitted seat on a chair.
    const haunch=jacket && !arm ? ramp(-z,.011,.091)*ramp(.015-y,.017,.145)
      *bell(a-.109,.095) : 0;
    const room=.006+.016*ramp(body.height,.975,1.079)*(1-ramp(body.depth,1.053,1.16));
    const give=haunch*room;
    gather[i*3]-=side*give*.36;
    gather[i*3+2]+=give;
    p.setXYZ(i,px-side*.0075*facing+side*give*.36,py+hem+rise-.014*throat+.004*underlap,
      pz+slack+(unbuttoned?.011:double?0:.003)*edge-.017*throat-tuck+flap-give);
  }
  for (const morph of [gather,...steps,...waist,...drag]) geo.morphAttributes.position.push(new THREE.BufferAttribute(morph,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('seam',new THREE.Float32BufferAttribute(seams,4));
  geo.computeVertexNormals();
  // A bent wool sleeve has different highlights and valleys. Derive each
  // normal target from the cut garment, including its length and taper.
  const pose=new THREE.BufferGeometry();
  pose.setIndex(geo.index);
  const moved=p.clone(), normal=geo.attributes.normal;
  pose.setAttribute('position',moved);
  geo.morphAttributes.normal=geo.morphAttributes.position.map(delta=>{
    for(let i=0;i<p.array.length;i++) moved.array[i]=p.array[i]+delta.array[i];
    pose.computeVertexNormals();
    const out=pose.attributes.normal.clone();
    for(let i=0;i<out.array.length;i++) out.array[i]-=normal.array[i];
    return out;
  });

  // Attach the inside fold after deriving normals so the overlap
  // retains a pressed edge through the seated and walking morphs.
  if(lining?.length) geo.setIndex([...geo.index.array,...lining]);
  return edges;
}

function attach(parent,geometry,material,name) {
  if(material.vertexColors && !geometry.attributes.color) {
    geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3));
  }
  const item=new THREE.Mesh(geometry,material);
  item.name=name;
  item.castShadow=item.receiveShadow=true;
  parent.add(item);
  return item;
}

// A grid laid from bottom to top and from screen left to right. Turned
// pieces reverse winding to preserve normals on the opposite side.
function piece(parent,name,mat,across,down,flip,point) {
  const pos=[],uv=[],index=[],colors=[];
  for(let j=0;j<=down;j++) {
    for(let i=0;i<=across;i++) {
      const [x,y,z,light=1]=point(i/across,j/down);
      pos.push(x,y,z);
      uv.push(x*1.88+z*.25,(y+.6)*2.52);
      colors.push(light,light,light);
      if(!i||!j) continue;
      const d=i+j*(across+1),b=d-across-1;
      if(flip) index.push(b-1,d-1,b, b,d-1,d);
      else index.push(b-1,b,d-1, b,d,d-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return attach(parent,g,mat,name);
}

function edge(parent,points,material,thickness=.00077) {
  return attach(parent,new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p.slice(0,3)))),
    points.length*2,thickness,5,false),material,'Turned edge');
}

const frontOf=(body,x,y,z=0,shade=1)=>{
  const [w,h,d]=weave(body,x,y,chestAt(x,y),0,false);
  return [w,h,d+z,shade];
};

function quarterAt(body,x,y,rise) {
  const depth=chestAt(x,y);
  const [w,h,d]=weave(body,x,y,depth,0,false);
  return quarter(body,x,y,depth,0,w,h,d+rise);
}

// Give surface details the same sit/stand blend as the wool underneath.
function movingPiece(spine,name,material,w,h,flip,follow,point) {
  const delta=[];
  const mesh=piece(spine,name,material,w,h,flip,(u,v)=>{
    const [x,y,z,dx,dy,dz,light]=point(u,v);
    delta.push(dx,dy,dz);
    return [x,y,z,light];
  });
  mesh.geometry.morphAttributes.position=[new THREE.Float32BufferAttribute(delta,3)];
  mesh.geometry.morphTargetsRelative=true;
  mesh.updateMorphTargets();
  follow.push(blend=>mesh.morphTargetInfluences[0]=blend);
  return mesh;
}

function tailoredMaterial(material,brightness,roughness) {
  const m=material.clone();
  m.color.multiplyScalar(brightness);
  m.vertexColors=true;
  m.side=THREE.DoubleSide;
  if(roughness) m.roughness=roughness;
  return m;
}

// A cut rim around a recessed face catches the narrow strip lights. Map
// the holes and crossed threads to the front plane so they filter out as
// a single detail in a wide shot.
let buttonFace;
export function buttonPattern(radius,finish) {
  if(!buttonFace) {
    const n=96;
    const pixels=new Uint8Array(n*n*4);
    for(let i=0;i<n*n;i++) {
      const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1;
      const r=Math.hypot(x,y);
      const hole=Math.hypot(Math.abs(x)-.218,Math.abs(y)-.218);
      const fibre=bell(Math.abs(x)-Math.abs(y),.046)*(1-ramp(r,.223,.353));
      const grain=.033*Math.sin(x*24+y*5+3*Math.sin(y*7+2*x));
      const base=.896+grain-.31*bell(r-.662,.073);
      const c=Math.round(255*lerp(base*ramp(hole,.078,.146),.72,fibre));
      pixels.set([c,c,c,255],i*4);
    }
    buttonFace=new THREE.DataTexture(pixels,n,n);
    buttonFace.generateMipmaps=true;
    buttonFace.minFilter=THREE.LinearMipmapLinearFilter;
    buttonFace.magFilter=THREE.LinearFilter;
    buttonFace.needsUpdate=true;
  }
  // Thread shank goes through the wool. The rim sits just proud of it.
  const form=[[0,-1.14],[.226,-1.14],[.252,-.17],[.78,-.17],[.949,-.135],[1,-.07],[1,.10],[.954,.165],
    [.859,.199],[.768,.184],[.67,.074],[.52,.050],[0,.056]];
  const geometry=new THREE.LatheGeometry(form.map(([r,h])=>new THREE.Vector2(r*radius,h*radius)),32);
  const {position,uv}=geometry.attributes;
  for(let i=0;i<position.count;i++) uv.setXY(i,.5+position.getX(i)/radius*.5,.5+position.getZ(i)/radius*.5);
  const material=finish.clone();
  material.map=buttonFace;
  material.roughness=.29;
  if(radius>.005) material.color.multiplyScalar(2.65);
  return {geometry,material};
}

function tie(spine,body,silk,stand,peak) {
  const mat=tailoredMaterial(silk,1,.60);
  const blade=piece(spine,'Silk tie',mat,20,54,false,(u,v)=>{
    const s=2*u-1;
    const x=s*lerp(.033,.010,v)*ramp(v,-.13,.43)-.0017*Math.sin(4*v);
    const y=lerp(peak?.218:.174,.464,v)+.006*Math.abs(s)*(1-v);
    const tuck=bell(s+.14-.23*(1-v),.295)*ramp(y,.381,.455);
    const ridge=bell(Math.abs(s)-.51,.27)*ramp(y,.30,.446);
    const roll=.0027*(1-s*s)-.0044*tuck+.0031*ridge+.0011*Math.cos(5*s+.65)*v;
    const tuckIn=.018*(1-ramp(v,0,.051));
    return frontOf(body,x,y,.007+.004*ramp(v,.0,.52)+roll-tuckIn,
      .90+.10*(1-s*s)-.43*tuck+.19*ridge-.58*ramp(y,.435,.454)-.14*Math.abs(s)**8);
  });
  // Wrap all the way around the knot. Its underturn meets the cotton when
  // seen from either shoulder and the top edge tucks inside the collar.
  const tied=(u,v)=>{
    const angle=(u-.5)*Math.PI*2;
    const s=Math.sin(angle);
    const turn=ramp(v,0,.115)*(1-ramp(v,.864,1));
    const x=s*(.012+.0097*ramp(v,0,.88))*(.84+.16*turn)+.0016*(1-v);
    const y=lerp(.449,.4884,v)+.0014*s*s-.0013*s*(1-v)-.0011*v;
    const wrap=(.010+.004*turn+.0016*Math.cos(4*s-6*v))*Math.cos(angle);
    const crease=bell(v+.16*s-.19,.072)*bell(s-.58,.53);
    return frontOf(body,x,y,.0105+wrap-.00084*crease,
      .64+.31*turn+.069*Math.sin(v*4)-.236*Math.abs(s)**5-.138*crease);
  };
  const knot=piece(spine,'Windsor knot',mat,44,24,false,tied);
  piece(spine,'Knot turn',mat,44,6,false,(u,v)=>{
    const [x,y,z]=tied(u,1);
    return [x*(1-v),y-.007*v+.002*Math.sin(v*Math.PI),lerp(z,.038,v),.64-.54*v];
  });
  // The knot rests against a band of silk tucked under both collar leaves.
  const necktie=piece(spine,'Tie band',mat,50,6,false,(u,v)=>{
    const t=(u-.5)*.202;
    const [x,y,z]=stand(t,.161+.091*Math.abs(2*u-1)+.362*v);
    const fold=Math.sin(v*Math.PI);
    return [x*1.012,y,z+.00092+.00084*fold,.18+.17*fold-.12*Math.abs(2*u-1)];
  });
  for (const panel of [blade,knot,necktie]) {
    const {uv}=panel.geometry.attributes;
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*29,uv.getY(i)*23);
  }
}

// The stand follows the base of the neck. Across the front its folded top
// rolls down toward the knot, with two cut ends for an unbuttoned shirt.
function collarStand(spine,body,material,top) {
  const open=top==='open-collar';
  function at(u,v) {
    const gap=open?.314+.066*v:0;
    const a=lerp(gap,Math.PI*2-gap,u);
    const {x,y,z:edgeZ,tied,face,rear,fold}=neckband(body.width,top,a,v);
    let z=edgeZ;
    if(tied&&face>0) {
      // The band flares out at its sewn edge to meet the cotton on the
      // chest. Starting the flare at the neck lets the wool show through.
      const bib=frontOf(body,x,y,.006)[2];
      const flare=ramp(face,.33,.61)*(1-ramp(v,.12,.68));
      z=lerp(z,bib,flare);
    }
    const shadow=.84+.12*face-(.64+.05*rear)*fold-(open?.052:.15)*(1-v)**2-.085*bell(v-.67,.05)+.084*bell(v-.77,.056)
      -(tied?(.33+.22*bell(v-.23,.149))*ramp(face,0,.63)*(1-ramp(v,.21,.58)):0);
    return [x,y,z,shadow];
  }
  piece(spine,'Collar stand',material,94,20,false,at);
  edge(spine,Array.from({length:69},(_,i)=>at(i/68,.78)),material,.00086);
  return at;
}

function collarPoints(spine,body,cotton,open,stand,wide) {
  for (const side of [-1,1]) {
    // The pressed edge is sewn into the stand and turns outward into a
    // triangular leaf. Its point lifts just clear of the rolled lapel.
    const at=(u,v)=>{
      const seam=lerp(open?.001:.045,open?.197:.223,u);
      const [a,b,c]=stand(side===1?seam:1-seam,.80);
      const pointX=open?.061+.003*side:wide?.060:.046;
      const pointY=(open?.419-.003*side:wide?.429:.427)+.001*side;
      const x=side*(lerp(pointX,wide?.079:.074,u)+.003*Math.sin(u*1.66)*Math.sin(Math.PI*v)*v);
      const y=lerp(pointY,.446,u)+.0019*Math.sin(u*Math.PI);
      const [sx,sy,sz]=frontOf(body,x,y,.016+.002*(1-u)+.006*ramp(u,.47,.88));
      const turn=Math.sin(Math.PI*v);
      const seamRoll=bell(u-.088,.028)+bell(v-.061,.026);
      const fold=.0034*Math.sin(Math.PI*u)*turn+.0055*turn
        -.0042*ramp(u,.24,.96)*(1-ramp(v,.1,.84))+.0051*bell(v-.57,.25)*u**2*turn
        -.00115*bell(u-.106,.066)*turn+.0008*bell(u-.042,.042)*turn-.00031*seamRoll
        +(open?.0035*bell(v-.71,.22)*(1-u)*side:0);
      const shade=.84+.135*Math.cos(3.4*u)-.20*ramp(v,.76,1)-.12*bell(u-.93,.14)
        -.06*bell(v,.04)-.105*seamRoll-.10*(1-ramp(u,0,.32))*ramp(v,.51,.85);
      return [lerp(sx,a,v)+side*(.0018+.003*u-.002*side*u)*turn,
              lerp(sy,b,v)+.004*turn*u,lerp(sz,c,v)+fold+.0004,shade];
    };
    const points=Array.from({length:24},(_,i)=>at(0,i/23));
    piece(spine,'Spread collar',cotton,31,32,side<0,at);
    edge(spine,points,cotton,.00039);
    edge(spine,Array.from({length:12},(_,i)=>at(i/11,0)),cotton,.00036);
    // A narrow turned-under facing gives the leaf thickness in side views.
    piece(spine,'Collar facing',cotton,3,24,side<0,(u,v)=>{
      const [x,y,z]=at(0,v);
      const turn=.004*u*ramp(v,0,.083);
      return [x+side*turn,y-.25*turn,z-1.75*turn,.71-.32*u];
    });
    if(open) {
      // A tucked return behind the leaf covers the shirt yoke when seen
      // over the far shoulder. End it below the fold of the neckband.
      piece(spine,'Shirt yoke',cotton,7,24,side<0,(u,v)=>{
        const [x,y,z]=at(0,v);
        const [sx,sy,sz]=frontOf(body,side*lerp(.047,.031,v),.409+.049*v,-.0005);
        return [lerp(x+side*.0007,sx,u),lerp(y-.0006,sy,u),
          lerp(z-.002,sz,u)-.002*Math.sin(u*Math.PI),.49+.29*u];
      });
    }
  }
}

function lapels(spine,body,look,lapel,cloth,shirt,follow) {
  const blazer=look.top==='blazer',open=look.top==='open-collar', mark=look.model==='mark';
  const peak=look.portrait==='daymond';
  for(const side of [-1,1]) {
    const at=(u,v)=>{
      const edgeX=lerp(mark?.057:-.005,blazer?.077:mark?.067:peak?.062:.071,v);
      // On a double-breasted coat one lapel crosses the other and
      // continues to the upper fastening below the bottom of the tie.
      const wrap=peak && side>0 ? .06*(1-ramp(v,0,.28)) : 0;
      const width=(blazer?.055:peak?.101:.072)*(mark?v**.91:.12+.88*v**.89);
      const x=side*(edgeX+width*u)-wrap;
      const y=lerp(peak?.184:.14,.410,v)-.006*u*(1-v)+(peak?.034:.014)*u*v+.004*side*(1-v)
        -wrap*.856;
      const roll=.006+(mark?.005+.009*ramp(v,0,.22):.010)*(1-u)**2+.002*Math.sin(v*5)+.005*(1-u)*Math.sin(Math.PI*v);
      const shininess=.78+.31*Math.sin(Math.PI*u)-.22*ramp(u,.93,1)
        -.135*bell(u-.936,.012)-.11*bell(u-.028,.012);
      const underlap=peak && side<0 ? .025*(1-ramp(v,.032,.134)) : 0;
      return frontOf(body,x,y,roll+.002*Number(side===1)-.15*wrap-underlap,shininess);
    };
    piece(spine,'Rolled lapel',lapel,18,46,side<0,at);
    edge(spine,Array.from({length:24},(_,i)=>at(1,i/23)),cloth,.00093);
    const upper=(u,v)=>{
      const x=side*lerp(lerp(blazer?.077:mark?.067:peak?.062:.071,blazer?.109:.12,u),lerp(blazer?.071:.064,.083,u),v);
      const y=lerp(lerp(.410,.441,u),lerp(.471,.463,u),v);
      const rise=.007+.006*(1-u)+.002*Math.sin(v*Math.PI)-.012*ramp(v,.56,1);
      const turn=1-ramp(v,.03,.25);
      return frontOf(body,x,y,rise+(.007*turn-.002)*(1-u)**4,.81+.17*u);
    };
    // Turn the outside of the gorge down into the shoulder. The return
    // continues into the coat collar so the white shirt stays underneath.
    const returnEdge=(point,t,v)=>{
      const [x,y,z]=point;
      const back=ramp(v,0,.15);
      return [x*(1-.15*t),
        y-(.009+.006*(1-back))*t-.0015*Math.sin(Math.PI*t),
        z-lerp(.015,.19*(z+.016),back)*t,.61-.42*t];
    };
    piece(spine,'Notch',lapel,17,14,side<0,(u,v)=>{
      const s=u*17;
      return s<=13 ? upper(s/13,v) : returnEdge(upper(1,v),(s-13)/4,0);
    });
    // The jacket collar rolls from the notch over the shoulder, closing
    // across the nape with a narrow strip of shirt still visible above.
    const rollBack=(u,v)=>{
      const [nx,ny,nz]=upper(u,1);
      const a=lerp(.89+.16*u,Math.PI,v);
      const snug=(.004+.005*ramp(-Math.cos(a),0,.83))*(1-ramp(u,0,.82));
      const back=ramp(-Math.cos(a),.1,.97);
      const radius=.073+.031*u+.003*Math.sin(Math.PI*u)-snug
        -.013*back*ramp(u,.09,1);
      const bend=ramp(v,0,.24);
      const x=side*radius*Math.sin(a);
      const y=.496-.034*u-.009*Math.cos(a)-.006*ramp(v,.36,1)+.002*Math.sin(3.14*u);
      const z=-.013+Math.cos(a)*radius*.986-.006*u+.014*u*ramp(v,.31,.91);
      return [lerp(nx,x,bend),lerp(ny,y,bend),lerp(nz,z,bend),
        .83+.18*Math.sin(Math.PI*u)-.21*ramp(u,.94,1)-.16*bell(v,.015)];
    };
    if(!blazer) {
      // Roll the free edge back into the wool. The extra four columns
      // share the top surface's boundary and close the silhouette at
      // the nape, even when a seated shoulder moves below the collar.
      piece(spine,'Coat collar',lapel,16,44,side<0,(u,v)=>{
        if(u<=.75) return rollBack(u/.75,v);
        return returnEdge(rollBack(1,v),(u-.75)*4,v);
      });
      edge(spine,Array.from({length:30},(_,i)=>rollBack(1,i/29)),cloth,.00086);
    }
    // Back the notch with the undercollar, so a profile view never
    // sees through the jacket between the two folded pieces.
    piece(spine,'Undercollar',cloth,13,8,side<0,(u,v)=>{
      // Both boundaries come from the actual cut. An independent patch
      // can leave a triangular opening when the shirt is unbuttoned.
      const start=blazer?.077:mark?.067:peak?.062:.071;
      const fraction=((blazer?.109:.12)-start)/(blazer?.055:peak?.086:.072);
      const from=at(u*fraction,1),to=upper(u,0);
      const inset=Math.sin(v*Math.PI)*(.004+.008*u);
      return [lerp(from[0],to[0],v),lerp(from[1],to[1],v),
        lerp(from[2],to[2],v)-inset,.58-.23*Math.sin(Math.PI*v)];
    });
    // A shallow welt under a pocket flap. The bottom corners turn
    // into the side panels, with the loose edge just below the jet.
    const flap=mark||look.faceShape;
    movingPiece(spine,'Waist pocket',lapel,26,14,side<0,follow,(u,v)=>{
      const x=side*lerp(mark?.091:.067,flap?.167:.154,u);
      const corner=1-ramp(Math.min(u,1-u),0,.11);
      const y=flap ? .024+.046*v-.016*u+.007*corner*(1-v)
        : .007+.022*v-.035*u+.009*Math.sin(Math.PI*u);
      const turn=.009*(1-ramp(u,0,.104))+.021*ramp(u,.82,1);
      if (!flap) return [...quarterAt(body,x,y,.006+.003*Math.sin(v*3.14)-turn),v<.15?.42:.92];
      const hem=bell(v-.12,.117), welt=bell(v-.9,.088);
      const inset=.010+.0033*hem+.003*welt+.003*Math.sin(v*Math.PI)-turn;
      const color=.82+.22*hem-.58*bell(v-.79,.063)-.34*corner-.45*(1-ramp(v,.0,.11));
      return [...quarterAt(body,x,y,inset),color];
    });
  }
  if (!open) return;
  movingPiece(spine,'Button placket',shirt,14,64,false,follow,(u,v)=>{
    const y=lerp(mark?.058:.178,.4+.009*(1-u),v);
    const seam=bell(u-.124,.052)+bell(u-.88,.052);
    const rise=.0078+.0011*Math.sin(u*Math.PI)-.00028*seam;
    return [...quarterAt(body,lerp(-.009,.009,u),y,rise),.87+.16*Math.sin(u*Math.PI)-.12*seam];
  });
}

// Turn the cut edge back into the coat. Reuse the shell's actual seam
// positions and all of their morph deltas so the facing cannot pull
// loose at the buckle, over a raised thigh, or during a stride.
function lineCoat(spine,body,shell,edges,trim,follow,mark) {
  const {attributes:{position:p},morphAttributes}=shell.geometry;
  for (const [index,rows] of edges.entries()) {
    const side=index?1:-1;
    const columns=8;
    const facing=piece(spine,'Jacket facing',trim,columns,rows.length-1,side<0,(u,v)=>{
      const i=rows[Math.round(v*(rows.length-1))];
      const roll=.0014*Math.sin(Math.PI*ramp(u,0,.36));
      return [p.getX(i)-side*(.021*u+roll),p.getY(i)-.003*u,
        p.getZ(i)-.061*u*u,.83-.52*u];
    });
    facing.geometry.morphAttributes.position=morphAttributes.position.map(delta=>{
      const a=new Float32Array(rows.length*(columns+1)*3);
      let offset=0;
      for(const i of rows) {
        const point=delta.array.subarray(i*3,i*3+3);
        for(let k=0;k<=columns;k++,offset+=3)a.set(point,offset);
      }
      return new THREE.BufferAttribute(a,3);
    });
    facing.geometry.morphTargetsRelative=true;
    facing.updateMorphTargets();
    facing.morphTargetInfluences=shell.morphTargetInfluences;
  }
  movingPiece(spine,'Lining',trim,16,mark?34:12,false,follow,(u,v)=>{
    const x=(u-.5)*(mark?.202:.174), y=lerp(mark?-.092:-.103,mark?.407:.058,v);
    const point=quarterAt(body,x,y,-.036);
    if(mark) {
      const turn=.041*ramp(-y,-.012,.103);
      point[2]-=turn;
      point[5]+=turn;
    }
    return [...point,.42];
  });
}

function openFront(spine,body,materials,follow) {
  const belt=tailoredMaterial(materials.shoe,.84,.51);
  const steel=new THREE.MeshStandardMaterial({color:0xb6b8bb,roughness:.43,metalness:.72,vertexColors:true});
  // Trouser waistband underneath the turned edges and shirt.
  movingPiece(spine,'Waistband',tailoredMaterial(materials.trousers,.76),32,28,false,follow,(u,v)=>{
    const x=(u-.5)*.216;
    const y=lerp(-.072,.042,v);
    const point=quarterAt(body,x,y,-.011);
    const turn=.021*ramp(-y,-.005,.085);
    point[2]-=turn;
    point[5]+=turn;
    return [...point,.67+.24*v];
  });
  movingPiece(spine,'Leather belt',belt,32,10,false,follow,(u,v)=>
    [...quarterAt(body,(u-.5)*.143,lerp(.027,.062,v),.007+.002*Math.sin(v*Math.PI)-.016*ramp(Math.abs(u-.5),.28,.47)),.67+.24*v]);
  for(const sign of [-1,1]) {
    movingPiece(spine,'Buckle',steel,8,4,false,follow,(u,v)=>
      [...quarterAt(body,(u-.5)*.054,.044+sign*.015+(v-.5)*.004,.011+.002*Math.sin(v*Math.PI)),.9]);
    movingPiece(spine,'Buckle',steel,4,8,false,follow,(u,v)=>
      [...quarterAt(body,sign*.025+(u-.5)*.004,.044+(v-.5)*.032,.011+.002*Math.sin(u*Math.PI)),.9]);
  }
}

function breastPocket(spine,body,silk,lapel,plain) {
  const linen=tailoredMaterial(silk,1.04,.62);
  const points=plain?[.014,.016,.017,.016,.017]:[.019,.032,.022,.037,.016];
  piece(spine,'Folded square',linen,28,10,false,(u,v)=>{
    const h=Math.min(3,Math.floor(u*4));
    const peak=lerp(points[h],points[h+1],u*4-h);
    const x=.105+.053*u;
    const y=.316+.008*u+peak*v;
    return frontOf(body,x,y,.006+.002*Math.sin(u*14+v*1.9),.82+.18*Math.cos(15*u+v));
  });
  piece(spine,'Breast welt',lapel,22,5,false,(u,v)=>
    frontOf(body,.093+.073*u,.307+.011*u+.015*v,.009+v*.001,v<.3?.71:1));
}

// Drape a closed necklace over the finished cutting block, once, in spine
// coordinates. Read the fabric under the beads, including the two raised
// lapels. At the shoulder the support direction turns from front to up.
function drapeNecklace(path,spine,shell) {
  const surfaces=['Rolled lapel','Notch','Shirt front','Collar stand','Undercollar'];
  const cloth=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const panels=[shell,...spine.children.filter(child=>surfaces.includes(child.name))]
    .map(mesh=>new THREE.Mesh(mesh.geometry,cloth));
  const ray=new THREE.Raycaster();
  ray.far=.089;
  const front=path.map(point=>{
    const upper=ramp(point.y,.402,.476);
    const normal=new THREE.Vector3(.11*Math.sign(point.x)*upper,upper,1-upper).normalize();
    ray.ray.origin.copy(point).addScaledVector(normal,.049);
    ray.ray.direction.copy(normal).negate();
    const [contact]=ray.intersectObjects(panels,false);
    return {normal,offset:contact ? .049-contact.distance+.0066 : .003};
  });
  cloth.dispose();
  // The string can bridge a notch but cannot pass through its high edge.
  for(let pass=0;pass<3;pass++) {
    const offsets=front.map(({offset})=>offset);
    for(const [i,fit] of front.entries()) {
      const a=offsets[(i+offsets.length-1)%offsets.length], b=offsets[(i+1)%offsets.length];
      fit.offset=Math.max(fit.offset,.45*(a+b)+.1*fit.offset);
    }
  }
  return new THREE.CatmullRomCurve3(path.map((point,i)=>
    point.addScaledVector(front[i].normal,front[i].offset).multiply(spine.scale)),true);
}

export function dressFront({spine,body,materials,look,mic,wool,silk,shell,edges}) {
  const follow=[];
  const open=look.top==='open-collar';
  const mark=look.model==='mark';
  const knit=look.top==='dress'||look.top==='turtleneck';
  const blazer=look.top==='blazer';
  const lapel=tailoredMaterial(wool,1.085,.72);
  const cotton=tailoredMaterial(materials.collar,.925,.79);
  const trim=tailoredMaterial(wool,.68,.75);
  const shirt=tailoredMaterial(materials.cuff,.855,.83);
  const bandMat=tailoredMaterial(knit?wool:materials.collar,knit?.78:open?.91:.82,.81);
  const peak=look.portrait==='daymond';
  const stand=collarStand(spine,body,bandMat,look.top);
  if(knit) {
    mic.position.set(...frontOf(body,.048,.418,.005).slice(0,3));
    return;
  }
  for (const side of [-1,1]) {
    const shirtAt=(u,v)=>{
      const y=lerp(mark?.044:peak?.204:.16,blazer?.469:.459,v);
      const width=(mark?.066+.003*ramp(y,.16,.42):lerp(.005,.08,v))-(mark?.015:blazer?.012:.026)*ramp(y,.433,.487)
        +(open?.005*ramp(y,.376,.424):0);
      const cut=open?.026*ramp(y,.397,.469)+.0013*side*bell(y-.435,.023)-.0008*(1-ramp(y,.368,.405)):-.0001;
      const x=side*lerp(cut,width,u);
      const fold=(.0012*Math.sin(9*u+7*v)+.00053*Math.cos(17*u-10*v))*Math.sin(Math.PI*v)*ramp(v,.1,.7);
      const points=open?.063:.045;
      const shade=bell(x-side*points,.022)*bell(y-.440,.027);
      const tuckShadow=blazer?.18*ramp(y,.454,.469):
        .35*ramp(y,.433,.48)+.26*bell(y-.423,.026)*bell(x-side*.055,.033);
      const tieShadow=!open&&!blazer ? .45*bell(Math.abs(x)-.019,.008)*bell(y-.410,.054)
        +.24*bell(x,.028)*ramp(y,.18,.43) : 0;
      const shadow=.43*ramp(u,.72,1)+.35*shade+tieShadow-.04*bell(y-.282,.108)+tuckShadow;
      const gather=mark ? bell(y-.114,.075)*(.0035*Math.sin(y*114+6*u+side)+.0011*Math.cos(y*167-2.7*u)) : 0;
      const tuck=mark ? .006*(1-ramp(y,.04,.09))+.009*ramp(u,.62,.91)*(1-ramp(y,.30,.35)) : 0;
      const behindNotch=mark?.005*ramp(y,.347,.379)*(1-ramp(y,.417,.444))*ramp(u,.42,.73):0;
      const pull=mark?.0025*bell(y-.243,.172)*Math.sin((y+.30*x)*88.5+1.1):0;
      const flat=open?ramp(u,.109,.32):1;
      const behindTie=open || blazer ? 0 : .013*(1-ramp(y,peak?.204:.16,peak?.247:.203));
      const base=quarterAt(body,x,y,.0055+(fold+gather+pull)*flat-tuck+behindNotch-behindTie);
      let light=Math.max(.21,1-shadow+.042*Math.cos(17*u+v*13));
      if (open) {
        // Join the cotton to the curved bottom edge of the neckband.
        // Its folded front edge continues from the top button into the V.
        const lip=bell(u,.16)*ramp(y,.393,.424);
        const seam=bell(u-.084,.028)*ramp(y,.405,.433);
        // The button band is a double thickness of cotton. Preserve
        // a continuous overlap and the pressed channel down its edge.
        const bandEdge=Math.abs(x)-.0126;
        if(side>0) base[2]+=.00055*bell(x,.0038)*(1-ramp(y,.368,.405));
        const pressed=1-ramp(y,.372,.408);
        const stitch=bell(bandEdge,.0018)*pressed;
        base[2]+=.002*lip-.00032*seam+.0019*pressed*(1-ramp(bandEdge,-.004,.004))-.0007*stitch;
        light+=.056*pressed*bell(x,.011)-.118*stitch;
        const t=Math.asin(u*.856)/(2*Math.PI-.7);
        const band=stand(side>0?t:1-t,0);
        for(let k=0;k<3;k++)base[k]=lerp(base[k],band[k],ramp(y,.428,.459));
        base[2]-=.006*ramp(u,.94,1)*bell(y-.412,.049);
        light+=.055*lip-.112*seam-.21*ramp(y,.444,.459);
      }
      if (!open) {
        // Meet the base of the stand. Continuing the shirt all the way
        // to its top edge otherwise cuts a straight line through the knot.
        const t=Math.asin(u*.982)/(2*Math.PI);
        const band=stand(side>0?t:1-t,0);
        for(let k=0;k<3;k++) base[k]=lerp(base[k],band[k],ramp(v,blazer?.858:.896,1));
        if(blazer) {
          base[2]+=(.0017*Math.cos(23*u)+.001+.013*ramp(u,.47,.91))*bell(v-.91,.047);
          light+=.092*bell(v-.975,.011)-.21*bell(v-.997,.01);
        }
      }
      return [...base,light];
    };
    movingPiece(spine,'Shirt front',shirt,22,62,side<0,follow,shirtAt);
    if (open) {
      // Use the very same edge vertices. A second, slightly offset V
      // shows the jacket through the shirt on a three-quarter view.
      const rows=mark?12:16;
      const bandRows=14;
      piece(spine,'Inside placket',shirt,8,rows+bandRows,side<0,(u,v)=>{
        const j=v*(rows+bandRows);
        const [x,y,z]=j>rows ? stand(side>0?0:1,(j-rows)/14) : shirtAt(0,1-(rows-j)/62);
        const folded=ramp(u,0,.36);
        return [x+side*(.008*u-.0017*Math.sin(Math.PI*folded)),y,z-.035*u,
          .84-.45*u-.12*folded];
      });
    }
  }
  lapels(spine,body,look,lapel,trim,shirt,follow);
  if(edges) lineCoat(spine,body,shell,edges,trim,follow,mark);
  if(mark) openFront(spine,body,materials,follow);
  if(!blazer) {
    collarPoints(spine,body,cotton,open,stand,look.portrait==='daymond');
    breastPocket(spine,body,silk,lapel,look.model==='kevin');
    if(!open) tie(spine,body,silk,stand,peak);
  }
  mic.position.set(...frontOf(body,.084,.357,.021).slice(0,3));
  mic.rotation.set(-.08,.27,-.23);
  function button(x,y,{geometry,material}) {
    const m=attach(spine,geometry,material,'Button');
    const elevation=mark && x!==0 ? .0101 : !x?.0115:.0055;
    const [px,py,pz,dx,dy,dz]=quarterAt(body,x,y,elevation);
    m.position.set(px,py,pz);
    if(dy) follow.push(blend=>m.position.set(px+blend*dx,py+blend*dy,pz+blend*dz));
    m.rotation.set(Math.PI/2,.45+Math.sin(y*118),-x*2.6);
  }
  if(open) {
    const pearl=buttonPattern(.0046,materials.pearl);
    for (const y of (mark?[.367,.297,.226,.154,.086]:[.367,.297,.226])) button(0,y,pearl);
  }
  const buttons = peak ? [-.055,.055] : mark ? [-.074] : [.008];
  const horn=buttonPattern(.0078,blazer ? materials.gold : materials.shoe);
  for(const x of buttons) for(const y of [.122,.035]) button(x,y,horn);
  if(look.model==='barbara') {
    // Carry the strand all the way around the stand collar. Equal arc
    // lengths keep the pearls together even where they roll over the lapel.
    const path=[];
    for(let i=0;i<=32;i++) {
      const a=(i/32-.5)*Math.PI;
      const x=.09*Math.sin(a),y=.453-.106*Math.cos(a);
      const roll=bell(Math.abs(x)-.081,.018)*ramp(y,.373,.428);
      const [w,h,d]=frontOf(body,x,y,.0113+.0078*roll+.0014*ramp(y,.398,.445));
      path.push(new THREE.Vector3(w,h,d));
    }
    for(let i=0;i<=18;i++) {
      const a=lerp(1.218,2*Math.PI-1.218,i/18);
      const [x,y,z]=stand(a/(2*Math.PI),.085+.128*ramp(-Math.cos(a),-.38,1));
      path.push(new THREE.Vector3(x+.0066*Math.sin(a),y,z+.0066*Math.cos(a)));
    }
    const chain=drapeNecklace(path,spine,shell);
    // Space and size beads in metres, before returning to the narrower
    // jacket frame. Otherwise the shoulder scale flattens the pearls.
    const count=Math.round(chain.getLength()/.01018);
    const inverse=spine.scale.clone().setScalar(1).divide(spine.scale);
    const cord=new THREE.TubeGeometry(chain,144,.00092,6,true).scale(inverse.x,inverse.y,inverse.z);
    attach(spine,cord,materials.gold,'Necklace');
    const pearls=new THREE.InstancedMesh(new THREE.SphereGeometry(.00497,16,12),materials.pearl,count);
    pearls.name='Pearls';
    const m=new THREE.Matrix4();
    for(let i=0;i<pearls.count;i++) {
      const pt=chain.getPointAt(i/pearls.count).multiply(inverse);
      m.makeScale(inverse.x,inverse.y,inverse.z).setPosition(pt);
      pearls.setMatrixAt(i,m);
    }
    pearls.castShadow=true;
    spine.add(pearls);
  }
  return blend=>follow.forEach(move=>move(blend));
}

// Three-dimensional portraits fitted to the supplied neutral reference.
// Geometry is in atlas units until it enters the actor's metre-scale rig.
// The neutral UVs stay bound to the skin when the jaw, lips and lids move.
import * as THREE from 'three';
import { portraitMaterial } from './cast-skin.js';
import { eyePair } from './cast-eyes.js';
import { oralCavity } from './cast-mouth.js';
import { dressPanelHair, facialHair } from './cast-groom.js';
import { addDistantGrid } from './detail.js';
import { portraits, founderStudy } from './cast-landmarks.js';
import { gaussian, sampleGrid, section, targets } from './cast-shape.js';
import { prepareShape } from './shape-pool.js';

const { clamp, smoothstep: ramp, lerp } = THREE.MathUtils;
const atlasCache = new Map();

function loadAtlas(founder) {
  const name=founder ? 'founders' : 'lineup';
  if(!atlasCache.has(name)) {
    const pending = new THREE.TextureLoader().loadAsync('/models/cast/'+name+'.png').then(map=>{
      map.colorSpace=THREE.SRGBColorSpace;
      map.anisotropy=4;
      map.userData.sharedPattern=true;
      return map;
    }).catch(error=>{atlasCache.delete(name);throw error;});
    atlasCache.set(name,pending);
  }
  return atlasCache.get(name);
}

function surface(p, material, name, cols, rows, sample, animate) {
  const grid = sampleGrid(p,Boolean(material.map),material.userData.hair,name,cols,rows,sample,animate);
  return bindGrid(grid,material);
}

function bindGrid(grid,material) {
  const {name,cols,rows,openings,points,uv,patches,cheeks,colors,indices,weights,bones,strands,deltas}=grid;
  const animate=deltas.length>0;
  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(indices,1));
  const attribute = (data,size) => new THREE.BufferAttribute(data,size);
  geo.setAttribute('position',attribute(points,3));
  geo.setAttribute('uv',attribute(uv,2));
  geo.setAttribute('patchUv',attribute(patches,3));
  geo.setAttribute('cheekUv',attribute(cheeks,3));
  if(strands) geo.setAttribute('comb',attribute(strands,4));
  geo.setAttribute('color',attribute(colors,3));
  // The lip and lid rows are split only where they need to open. Share
  // normals everywhere else, including the temple, cheek and nape seams.
  function joinedNormals(geometry) {
    geometry.computeVertexNormals();
    if (!openings.length) return;
    const pos=geometry.attributes.position;
    const n=geometry.attributes.normal;
    const temp=new THREE.Vector3(), end=new THREE.Vector3();
    function join(i,j) {
      temp.fromBufferAttribute(pos,i);
      end.fromBufferAttribute(pos,j);
      if(temp.distanceToSquared(end)>1e-13) return;
      temp.fromBufferAttribute(n,i).add(end.fromBufferAttribute(n,j)).normalize();
      n.setXYZ(i,temp.x,temp.y,temp.z);
      n.setXYZ(j,temp.x,temp.y,temp.z);
    }
    for(const j of openings) for(let i=0;i<=cols;i++) join(j*(cols+1)+i,(j+1)*(cols+1)+i);
    for(let j=0;j<=rows;j++) join(j*(cols+1),j*(cols+1)+cols);
    if(name==='Sculpted head')for(let i=0;i<=cols;i++)n.setXYZ(i,0,1,0);
  }
  joinedNormals(geo);
  if (animate) {
    geo.morphAttributes.position = deltas.map((delta,index)=>{
      const m = attribute(delta,3);
      m.name = targets[index];
      return m;
    });
    geo.morphTargetsRelative = true;
    // Normals for the deformed skin are just as important as the neutral fit.
    const pose = new THREE.BufferGeometry();
    pose.setIndex(geo.index);
    const pts = geo.attributes.position.clone();
    pose.setAttribute('position',pts);
    geo.morphAttributes.normal = deltas.map(delta=>{
      for(let i=0;i<delta.length;i++) pts.array[i] = points[i]+delta[i];
      joinedNormals(pose);
      const n=pose.attributes.normal.clone();
      for(let i=0;i<delta.length;i++) n.array[i]-=geo.attributes.normal.array[i];
      return n;
    });
  }
  if (weights) {
    geo.setAttribute('skinIndex',attribute(bones,4));
    geo.setAttribute('skinWeight',attribute(weights,4));
  }
  if (cols >= 40 && rows >= 30) addDistantGrid(geo,cols,rows,openings,animate?2:3);
  const mesh = weights ? new THREE.SkinnedMesh(geo,material) : new THREE.Mesh(geo,material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = !!material.userData.portrait;
  return mesh;
}

function ears(p, parent, mat, materials) {
  const [,cy,ry,rx,centre=5]=p.ear;
  const unit=p.mm*.001;
  // Depth, upper setback, lobule length and ear projection. The tip
  // leans back relative to the jaw and the lobe inclines towards it.
  const [depth,tilt,lobeLength,flare]=p===portraits.kevin ? [33,7,7,1.13] :
    p===portraits.daymond ? [30,9.7,3,.84] :
    p===portraits.barbara ? [28,7.6,3,.92] :
    p===portraits.mark ? [34,11.5,6,1.08] : p.guide ? [32.5,11,4,1.02] : [30,9,2,.93];
  for(const side of [-1,1]) {
    const cols=88, rows=46;
    const ear=surface(p,mat,'Auricle',cols,rows+10,(i,j)=>{
      const a=side*i/cols*Math.PI*2;
      const foldBack=Math.max(0,(j-rows)/10);
      const r=j<=rows ? .938*j/rows : .938-.15*foldBack**2+.037*Math.sin(foldBack*Math.PI);
      const v=Math.sin(a)*r,u=Math.cos(a)*r;
      const hill=(x,y,w,h)=>gaussian(u-x,w)*gaussian(v-y,h);
      // Trace each branch in the plane of the ear. Positive u points
      // toward the cheek. The Y-shaped fold rises behind the ear canal.
      const curl=gaussian(r-.822,.116)*(1-ramp(v,.21,.84)*.93)*
        (1-.91*ramp(u,.18,.83)*ramp(v,-.35,.04));
      const bowl=hill(-.01,.13,.39,.32);
      const canal=hill(.221,.158,.161,.16);
      const crus=gaussian(v+.184+.36*u,.078)*gaussian(u-.3,.36);
      const ridge=gaussian(u+.406-.89*(v-.028)**2,.145)*gaussian(v-.083,.427);
      const superior=gaussian(u+.286+.28*(v+.369),.113)*gaussian(v+.406,.242);
      const fork=gaussian(v+.336+.23*(u+.255),.091)*gaussian(u+.048,.31);
      const fossa=hill(.011,-.573,.29,.128);
      const scapha=gaussian(r-.628,.097)*gaussian(u+.42,.53)*(1-ramp(v,.12,.51));
      const tragus=hill(.46,.16,.17,.175);
      const anti=hill(-.091,.422,.21,.12);
      const notch=hill(.215,.386,.116,.14);
      const lobe=hill(.06,.72,.53,.263);
      const rimFold=gaussian(r-.69,.084)*ramp(v,-.82,-.39)*(1-ramp(u,.08,.54));
      const fold=.84*ridge+.69*superior+.77*fork;
      const ridgeDepth=(.71*curl+.77*fold+.59*crus+.96*tragus+.66*anti+.57*lobe
        -.27*bowl-.22*scapha-.19*fossa-.25*canal-.26*notch-.083*rimFold);
      const y=cy+ry*v-.062*ry*u+lobeLength*ramp(v,.45,.92)+side*1.18;
      const width=section(p.sections,y)[Number(side>0)];
      const z=centre+u*(depth-5.1*v)+tilt*v+3.7*lobe-2.6*hill(.77,.19,.34,.23)-1.25*tragus;
      // Turn the rim back into the head and soften the attached part
      // of the lobule. The lower curl finishes below the anti-tragus.
      const rim=(1-.44*v*v)*(1-.133*v);
      const root=ramp(u,.22,.93)*(1-.81*tragus);
      const lower=ramp(v,.60,.96);
      // Recess the attachment into the curve behind the temple. The
      // helix keeps its projection even when the root moves posteriorly.
      const recess=Math.max(0,5-z)*.059*(1+foldBack);
      const relief=(11.5-u*8.7*flare+rx*ridgeDepth)*rim
        -(10+5.6*lower)*r**13-6*root-31*foldBack;
      // Retain the folds inside the helix without letting the tragus
      // or a branch of the antihelix spike beyond its outer silhouette.
      const edge=17.4-4.2*v*v-2.6*v;
      const over=Math.max(0,relief-edge);
      const x=side*(width-recess+relief-over+5.4*Math.tanh(over/5.4));
      const s=side*(78+u*23-v*6);
      const light=.64+.49*curl+.44*fold+.31*crus-.22*bowl-.49*canal-.19*scapha
        -.21*fossa+.44*tragus+.42*anti-.26*notch+.38*lobe-.127*rimFold;
      return {x,y:y-5.4*lower*foldBack,z:z+4.4*foldBack-3.6*gaussian(u+.64,.46)*ramp(foldBack,0,.26),
        s:s+13*foldBack,t:p.eyeLine+55+v*31+11*foldBack,
        light:Math.max(.04,light*(1-.55*ramp(foldBack,.03,.56))*(1-.184*root))};
    });
    parent.add(ear);
    if(p===portraits.barbara || p===portraits.daymond) {
      const pearl=p===portraits.barbara;
      const gem=new THREE.Mesh(pearl?new THREE.SphereGeometry(.004,24,16):new THREE.IcosahedronGeometry(.00292,0),
        pearl?materials.pearl:new THREE.MeshPhongMaterial({color:0xf1f6ff,specular:0xfffcf5,shininess:19,flatShading:true}));
      gem.name=pearl?'Pearl':'Stud';
      const lobeY=cy+ry*.686+side*1.18+1.2;
      const x=section(p.sections,lobeY)[Number(side>0)]+(pearl?12:11);
      gem.position.set(side*x*unit,.011+(p.eyeLine-lobeY)*unit,(pearl?23:21.2)*unit);
      gem.rotation.set(.27,side*.56,-.16);
      parent.add(gem);
    }
  }
}

export async function installCastHead({head,look,materials,seed,stillNeeded}) {
  const name = look.portrait || look.model || look.faceShape;
  const p = portraits[name] || founderStudy(look,seed);

  if(p.study) {
    const swatch = (hex,reference,amount) => {
      const base = new THREE.Color(reference).toArray();
      return new THREE.Color(hex).toArray().map((x,i)=>clamp((x/base[i])**amount,.16,4.6));
    };
    p.skinTint=swatch(look.skin,'#e4ad88',.84);
    p.hairTint=swatch(look.hair,'#39251e',.73);
  }
  const pivot=head.parent, neck=pivot.parent, socket=neck.parent;
  const {x:width,y:height,z:depth}=socket.parent.scale;
  const fit={open:look.top==='open-collar',rise:pivot.position.y+head.position.y,
    width,height,depth,top:look.top,sx:head.scale.x,sy:head.scale.y,sz:head.scale.z};
  const [atlas,shape] = await Promise.all([loadAtlas(p.study),prepareShape(name,p,fit)]);
  if (!stillNeeded()) return null;
  const group = new THREE.Group();
  group.name = 'Anatomical portrait';
  const mat = portraitMaterial(atlas,p);
  const skin = bindGrid(shape,mat);
  skin.userData.lip = shape.lip;
  const skull = new THREE.Bone(), base = new THREE.Bone();
  skin.add(skull,base);
  skin.bind(new THREE.Skeleton([skull,base]));
  group.add(skin);
  if (p===portraits.daymond || p.beard) group.add(facialHair(p,skin));
  const gaze = eyePair(p,group,atlas,skin,shape.openings[0],surface);
  const speak = oralCavity(p,group,skin,surface);
  ears(p,group,mat,materials);
  dressPanelHair({p,name,group,mat,shape,skeleton:skin.skeleton,sample:section,surface});
  head.add(group);
  const offset=neck.position.clone().add(pivot.position).add(head.position);
  // The atlas joint projects forward of C7. Keep its forward travel out
  // of the bind frame so the skin shades down into a stationary collar.
  offset.z-=pivot.position.z;
  const bind=new THREE.Matrix4().compose(offset,new THREE.Quaternion(),head.scale);
  base.matrixAutoUpdate=false;
  const keys = skin.morphTargetInfluences;
  // The degree of parting at a smile differs from the travel during speech.
  // Keep Kevin’s lips together and let the founder answer a beat later.
  const enthusiasm = p.study ? .96 : ({kevin:.36,mark:.88,daymond:.75}[name] ?? .84);
  const reserve = {daymond:.45,kevin:.26}[name] ?? .60;
  const gap = {kevin:0,mark:.32,daymond:.33}[name] ?? .21;
  const lift = p.study ? .132 : name==="mark" ? .055 : 0;
  return {
    update({yaw,pitch,mouth,round,spread=0,bite=0,seal=0,blink,smile,frown,brow,inquiry=0,narrow=0,startle=0,asym=0,cheek=0,greeting=0,acknowledge=0}) {
      skin.updateWorldMatrix(true,false);
      base.matrix.copy(skin.matrixWorld).invert().multiply(socket.matrixWorld).multiply(bind);
      base.matrixWorldNeedsUpdate=true;
      const expression = Math.min(1,smile*3.3)*(1-seal)*(1-.58*round-.37*bite);
      // A quiet acknowledgement draws one corner and lifts the cheek
      // without holding the jaw open during the whole handshake.
      const warmth=greeting*expression;
      const joy=acknowledge*enthusiasm;
      const grin=expression-reserve*warmth*(1-joy);
      const open = mouth + (1-mouth) * grin * (gap+lift*joy) * (1-.9*greeting*(1-joy));
      const close = Math.max(blink,.169*expression+.081*joy,narrow);
      keys[0]=open;
      keys[1]=round;
      keys[2]=grin;
      keys[3]=frown;
      const lidRest = p===portraits.daymond ? .141 : p===portraits.mark ? .164 : p===portraits.lori ? .150 : .095;
      keys[4]=lerp(lidRest*(1-startle),1,close);
      keys[5]=brow/.003;
      keys[6]=spread*(1-.51*grin);
      keys[7]=inquiry;
      keys[8]=bite;
      keys[9]=open*round;
      keys[10]=Math.min(1,asym+.52*warmth)*(1-.73*round)*(1-.62*grin);
      keys[11]=Math.min(1,cheek+.4*asym+.6*narrow+.54*warmth);
      gaze(yaw,pitch);
      speak(open,grin,round);
    },
  };
}

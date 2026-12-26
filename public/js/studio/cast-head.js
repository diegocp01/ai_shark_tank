// Three-dimensional portraits fitted to the supplied neutral reference.
// Geometry is in atlas units until it enters the actor's metre-scale rig.
// The neutral UVs stay bound to the skin when the jaw, lips and lids move.
import * as THREE from 'three';
import { portraitMaterial } from './cast-skin.js';
import { eyePair } from './cast-eyes.js';
import { oralCavity } from './cast-mouth.js';
import { dressPanelHair, goatee } from './cast-groom.js';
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
  const [,cy,ry,rx] = p.ear;
  const unit = p.mm/1000;
  for(const side of [-1,1]) {
    // The ear faces out and slightly forward. A helix curls around its
    // recessed bowl, with a second ridge above the tragus and a soft lobe.
    const ear = surface(p,mat,'Auricle',68,46,(i,j)=>{
      const a = side*i/68*Math.PI*2;
      const foldBack = Math.max(0,(j-36)/10);
      const r = j<=36 ? .912*j/36 : .912-.145*foldBack**2+.051*Math.sin(foldBack*Math.PI);
      const v = Math.sin(a)*r, u = Math.cos(a)*r;
      // The rim folds into the bowl before it reaches the front of the ear.
      // Two branches of the antihelix enclose a small triangular fossa.
      const helix = gaussian(r-.847,.104)*(1-.84*ramp(u,.28,.84)*ramp(v,-.33,.11));
      const lower = gaussian(u+.33-.70*(v-.013)**2,.147)*gaussian(v-.13,.46);
      const crus = gaussian(u+.17+.22*v,.124)*gaussian(v+.38,.21);
      const branch = gaussian(u-.08+1.11*(v+.39),.172)*gaussian(v+.415,.149);
      const fold = lower+crus+.73*branch;
      const tragus = gaussian(u-.552,.151)*gaussian(v-.13,.181);
      const anti = gaussian(u-.11,.215)*gaussian(v-.471,.124);
      const canal = gaussian(u-.301,.166)*gaussian(v-.11,.157);
      const lobe = gaussian(v-.747,.261)*gaussian(u,.499);
      const concha = gaussian(u-.084,.399)*gaussian(v-.104,.345);
      const scapha = gaussian(r-.649,.103)*gaussian(u+.39,.56)*(1-ramp(v,.1,.5));
      const y = cy+ry*v-.067*ry*u;
      const z = 5 + u*(29-5.4*v)+11*v+3.1*lobe-3.8*gaussian(v-.225,.17)*ramp(u,.25,.89);
      const width = section(p.sections,y)[Number(side>0)];
      const ridge = rx*(.44*helix+.37*fold+.54*tragus+.28*anti+.34*lobe-.22*concha-.14*scapha-.24*canal);
      const rim = (1-.35*v*v)*(1-.17*v);
      const x = side*(width + (9.7-10.8*u + ridge)*rim-14*r**13-31*foldBack);
      const s = side*(76 + u*16 - v*5);
      const shade = .611+.43*helix+.23*fold-.297*concha-.241*canal-.207*scapha+.31*tragus+.29*lobe+.24*anti;
      return {x,y,z:z+8*foldBack-3.6*gaussian(u+.64,.46)*ramp(foldBack,0,.26),
        s:s+13*foldBack,t:p.eyeLine+55+v*23+11*foldBack,
        light:Math.max(.09,shade*(1-.47*ramp(foldBack,.03,.56)))};
    });
    parent.add(ear);
    if (p===portraits.barbara || p===portraits.daymond) {
      const pearl = p===portraits.barbara;
      const gem = new THREE.Mesh(pearl?new THREE.SphereGeometry(.004,20,12):new THREE.IcosahedronGeometry(.0027,0),
        pearl?materials.pearl:new THREE.MeshStandardMaterial({color:0xf5fcff,roughness:.1,metalness:.24}));
      gem.position.set(side*(section(p.sections,cy+ry*.70)[Number(side>0)]+7)*unit,.011+(p.eyeLine-cy-ry*.70)*unit,24*unit);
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
  const {y:height,z:depth}=socket.parent.scale;
  const fit={open:look.top==='open-collar',rise:pivot.position.y+head.position.y,
    height,depth,sy:head.scale.y,sz:head.scale.z};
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
  if (p===portraits.daymond) group.add(goatee(p,skin));
  const gaze = eyePair(p,group,atlas,skin,shape.openings[0],surface);
  const speak = oralCavity(p,group,skin,surface);
  ears(p,group,mat,materials);
  dressPanelHair({p,name,group,mat,skeleton:skin.skeleton,sample:section,surface});
  head.add(group);
  const offset=neck.position.clone().add(pivot.position).add(head.position);
  const bind=new THREE.Matrix4().compose(offset,new THREE.Quaternion(),head.scale);
  base.matrixAutoUpdate=false;
  const keys = skin.morphTargetInfluences;
  return {
    update({yaw,pitch,mouth,round,spread=0,bite=0,seal=0,blink,smile,frown,brow,inquiry=0,narrow=0,startle=0,asym=0,cheek=0}) {
      skin.updateWorldMatrix(true,false);
      base.matrix.copy(skin.matrixWorld).invert().multiply(socket.matrixWorld).multiply(bind);
      base.matrixWorldNeedsUpdate=true;
      const grin = Math.min(1,smile*3.3)*(1-seal)*(1-.58*round-.37*bite);
      const gap = p===portraits.kevin ? 0 : p===portraits.mark ? .32 : p===portraits.daymond ? .33 : .21;
      const open = mouth + (1-mouth) * grin * gap;
      const close = Math.max(blink,.169*grin,narrow);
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
      keys[10]=asym*(1-.73*round)*(1-.62*grin);
      keys[11]=Math.min(1,cheek+.4*asym+.6*narrow);
      gaze(yaw,pitch);
      speak(open,grin,round);
    },
  };
}

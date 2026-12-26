// Three-dimensional portraits fitted to the supplied neutral reference.
// Geometry is in atlas units until it enters the actor's metre-scale rig.
// The neutral UVs stay bound to the skin when the jaw, lips and lids move.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dressPanelHair, goatee } from './cast-groom.js';
import { addDistantGrid } from './detail.js';
import { portraits, founderStudy } from './cast-landmarks.js';
import { atlasWidth, atlasHeight, cheekPatch, gaussian, globe, sampleGrid, section, sidePatch, targets } from './cast-shape.js';
import { prepareShape } from './shape-pool.js';

const { clamp, smoothstep: ramp, lerp } = THREE.MathUtils;
const square = x => x * x;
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

// The atlas was lit diffusely. Modulate it by the moving surface normal,
// without applying a second set of hard key-light shadows to the eye sockets.
function portraitMaterial(atlas) {
  const material = new THREE.MeshBasicMaterial({map:atlas,vertexColors:true,side:THREE.DoubleSide});
  material.userData.portrait = true;
  material.onBeforeCompile = shader => {
    shader.vertexShader = `
      attribute vec3 patchUv;
      attribute vec3 cheekUv;
      varying float aquarium;
      varying vec3 sideMap;
      varying vec3 cheekMap;
      varying vec3 castNormal;
      varying vec3 restPoint;
    ` + shader.vertexShader
      .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )','#if 1')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        castNormal = transformedNormal;
        aquarium = smoothstep(7., 10.26, modelMatrix[3].x);
        sideMap = patchUv;
        cheekMap = cheekUv;
        restPoint = position;
      `);
    shader.fragmentShader = `
      varying float aquarium;
      varying vec3 sideMap;
      varying vec3 cheekMap;
      varying vec3 castNormal;
      varying vec3 restPoint;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      // Preserve micro-contrast in profile where the source is less dense.
      // Rest coordinates keep the skin grain attached during motion.
      vec3 cell = fract(restPoint * 1389.);
      vec3 hash = fract(floor(restPoint*1389.) * vec3(.1031,.11369,.13787));
      hash += dot(hash,hash.yzx+19.19);
      float grain = fract((hash.x+hash.y)*hash.z)-.5;
      float fine = 1.-smoothstep(.00031,.0011,length(fwidth(restPoint)));
      vec2 st = restPoint.xy + vec2(.64,-.46)*restPoint.z;
      float skin = smoothstep(.01,.14,cheekMap.z);
      vec2 scatter = sin(1829.*st+2.*sin(514.*st.yx)) + .73*sin(2377.*st.yx);
      vec2 shift = scatter*vec2(.00134,.0039)*skin*sideMap.z;
      vec4 lateral = mix(texture2D(map,sideMap.xy+shift),texture2D(map,cheekMap.xy-shift),cheekMap.z);
      diffuseColor *= mix(texture2D(map,vMapUv),lateral,sideMap.z);
      diffuseColor.rgb *= 1.+grain*(.061+.19*skin)*fine*sideMap.z*(.68+length(cell-.5));
    `).replace('#include <opaque_fragment>', `
      vec3 n = normalize(castNormal);
      // Diffuse wrap from a broad softbox, cool fill from the windows,
      // and a warmer grazing scatter where the light crosses the ear.
      vec3 keyDir=normalize(vec3(-.46,.53,.78));
      float key = smoothstep(-.56,1.13,dot(n,keyDir));
      float bounce = smoothstep(-.35,1.2,dot(n,normalize(vec3(.73,.15,.59))));
      float edge = pow(max(0.,1.0-abs(n.z)),2.8) * smoothstep(-.75,.2,n.y);
      float neckShade=1.-smoothstep(-.138,-.082,restPoint.y);
      float ear=smoothstep(.055,.078,abs(restPoint.x))*(1.-smoothstep(.031,.073,restPoint.z));
      outgoingLight *= vec3(.68,.658,.655)+key*vec3(.535,.498,.46)+bounce*vec3(.125,.177,.231);
      // Bounce falls off beneath the jaw and at the turn of the cheek.
      float jaw=neckShade*(1.-smoothstep(-.54,.11,n.y));
      outgoingLight *= mix(vec3(1.),vec3(.81,.765,.751),neckShade);
      outgoingLight *= 1.-.24*jaw;
      outgoingLight += (vec3(.027,.019,.014)+vec3(.052,.012,.005)*ear)*edge;
      float soft=pow(max(0.,dot(n,normalize(keyDir+vec3(0.,0.,1.)))),19.);
      float rim=pow(max(0.,dot(n,normalize(vec3(.81,.51,-.12)))),4.);
      outgoingLight+=vec3(.018,.016,.015)*soft*(1.-neckShade)*(.94+grain*.36*fine)
        +vec3(.034,.029,.027)*rim*(1.-.85*neckShade);
      outgoingLight *= mix(vec3(1.), vec3(.72,.905,1.108), aquarium);
      #include <opaque_fragment>`);
  };
  return material;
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
  return mesh;
}

// A curved eye cap lives beneath the actual opening in the lid mesh. Rotate
// the iris on that surface and let the upper lid occlude it during a blink.
function eyePair(p, parent, atlas) {
  const unit = p.mm/1000;
  const px = new THREE.Vector2(1/atlasWidth,-1/atlasHeight);
  if (p.study) px.set(2.25/1254,-2.25/1254);
  const caps = p.eyes.map(([cx,cy,,,above,below,radius])=>{
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        iris: {value:new THREE.Color(p.iris)}, radius: {value:radius},
        source: {value:atlas}, pixel: {value:px},
        centre: {value:new THREE.Vector2((p.center+cx)*px.x,1+cy*px.y)}, sight: {value:new THREE.Vector2()},
        lids: {value:new THREE.Vector2(above,below)},
      },
      vertexShader: `
        varying vec2 local;
        void main(){
          local = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 local;
        uniform vec3 iris;
        uniform float radius;
        uniform sampler2D source;
        uniform vec2 centre,pixel,sight,lids;
        float spot(vec2 pos,float width){
          return exp(-dot(pos,pos)/(width*width));
        }
        void main(){
          vec2 d = (local - sight)/radius;
          float r = length(d);
          float a = atan(d.y,d.x+.0001);
          float grain = (.15*sin(a*53.+r*2.)+.14*sin(a*32.+r*6.)+.09*cos(a*75.-r*8.))
                        * (1.-smoothstep(.5,1.4,fwidth(a)*22.));
          vec3 pigment = iris * (.74 + grain + .32*d.y) * (1.0-.8*smoothstep(.69,1.07,r));
          pigment = mix(vec3(.003,.0019,.0017),pigment,smoothstep(.40,.52,r));
          // The iris carries the person's radial texture with the gaze. Only
          // sample the area between the photographed lids at straight ahead.
          vec2 q = local-sight;
          vec3 fibers = texture2D(source,centre+pixel*q).rgb;
          float inside = smoothstep(-lids.x,-lids.x+2.,q.y)*(1.-smoothstep(lids.y-2.,lids.y,q.y));
          float irisWeight = inside*(1.-smoothstep(.73,1.,r));
          float shade = smoothstep(-lids.x+1.,lids.y*.91,local.y-3.*pow(abs(local.x)/26.,2.));
          vec3 white = mix(vec3(.43,.374,.345),vec3(.158,.069,.052),smoothstep(9.,27.,abs(local.x)));
          float edge = max(.065,.72*fwidth(r));
          vec3 col = mix(pigment,white,smoothstep(1.-edge,1.+edge,r));
          col *= .27+.68*shade;
          col = mix(col,fibers,.76*irisWeight);
          // Pink inner canthus, occlusion under the upper lid and a narrow
          // specular return from the tear film at the bottom of the globe.
          float corner = smoothstep(12.,27.,abs(local.x));
          col = mix(col,texture2D(source,centre+pixel*local).rgb,.73*corner);
          float tear = spot(vec2(local.x*.085,local.y-lids.y+1.1),.93);
          col += vec3(.083,.071,.064)*tear;
          vec2 light = local - sight*.62;
          col += vec3(.021,.026,.032)*spot(light+vec2(1.,4.),5.);
          // Integrate the reflected studio lights over the pixel at panel
          // distance so a catchlight doesn't flicker as the eye turns.
          vec2 pixelSize=fwidth(local);
          float blur=min(11.,.095*dot(pixelSize,pixelSize));
          col += vec3(.53,.49,.45)*spot(light+vec2(3.2,2.7),sqrt(1.49+blur))*1.49/(1.49+blur);
          col += vec3(.25,.32,.39)*spot(light+vec2(-2.5,3.3),sqrt(.64+blur))*.64/(.64+blur);
          gl_FragColor = vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const width = 31;
    const mesh = surface(p, mat, 'Cornea',32,18,(i,j)=>{
      const dx=(i/16-1)*width, dy=(j/9-1)*17;
      const z=globe(p,cx,dx,dy)-ramp(Math.abs(dx),18,31)*7-ramp(Math.abs(dy),10,17)*9;
      return {x:cx+dx,y:cy+dy,z};
    });
    const {position,uv}=mesh.geometry.attributes;
    for(let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)/unit-cx,(.011-position.getY(i))/unit+p.eyeLine-cy);
    parent.add(mesh);
    return mat.uniforms.sight.value;
  });
  return (yaw,pitch)=>{
    for (const sight of caps) sight.set(clamp(yaw*24,-8,8),clamp(-pitch*23,-5,5));
  };
}

function oralCavity(p, parent, skin) {
  const unit = p.mm/1000;
  const seam = p.lips[3][4], span = (p.lips[1]+p.lips[2])*.5;
  const [left,right,front,side] = section(p.sections,seam);
  // Dental midline is fixed to the maxilla. The lower teeth and tongue
  // descend with the mandible. Recess both arches behind the lip contact.
  const arch = x => front + 4 - (front-side)*(1-Math.sqrt(1-square(x/(x<0?left:right)))) - 10*square(x/span);
  // Join the actual inner lip vertices all the way to the throat, so an
  // oblique camera cannot see through the far corner of the mouth.
  const lining = new THREE.MeshBasicMaterial({color:'#471e25', vertexColors:true, side:THREE.DoubleSide});
  const {row,width,center} = skin.userData.lip;
  const g = skin.geometry;
  const start = row*width+center;
  const cols = Math.ceil(span / left * center) + 4;
  const point = (attr,index,v) => new THREE.Vector3().fromBufferAttribute(attr,index)
    .lerp(new THREE.Vector3().fromBufferAttribute(attr,index+width),v);
  const throat = surface(p,lining,'Oral cavity',2*cols,18,(i,j)=>{
    const vertex = start-cols+i;
    const v = j/18;
    const pos = point(g.attributes.position,vertex,v);
    const depth = Math.sin(v*Math.PI)**.61;
    const centre = (pos.x/unit - p.lips[0])/span;
    // The tongue rises from the floor of the mouth. Blending it into
    // the lining lets it follow both the jaw hinge and the lip corners.
    const tongue = gaussian(v-.68,.126)*gaussian(centre,.59);
    const groove = 1-.39*gaussian(centre,.075);
    return {x:pos.x/unit,y:p.eyeLine+(.011-pos.y)/unit,z:pos.z/unit-.14-44*depth+9*tongue*groove,
      light:(lerp(.50,.097,depth)+1.25*tongue*groove)*(1-.68*ramp(Math.abs(centre),.56,1)),
      motion:g.morphAttributes.position.map(attr=>{
        const d = point(attr,vertex,v);
        return [d.x/unit,-d.y/unit,d.z/unit];
      })};
  },true);
  throat.morphTargetInfluences=skin.morphTargetInfluences;
  parent.add(throat);

  const enamel = new THREE.MeshBasicMaterial({color:'#f2e5d7',vertexColors:true,side:THREE.DoubleSide});
  const [central,lateral,canine,midline,curve]=p.dental ?? [16.4,13.4,11.9,0,.053];
  const buildArch = bottom => {
    const pieces = [];
    // Lower central incisors are narrower. Tuck each side tooth around
    // the curve of the arch and bevel the incisal edge into the mouth.
    const widths = bottom ? [central*.647,lateral*.865,canine,11.3,10.3] : [central,lateral,canine,10.7,9.3];
    for(const sign of [-1,1]) {
      let cursor = .023;
      for(const [index,width] of widths.entries()) {
        const w = width*(1+.041*Math.sin(p.center*.37+index*2.54+sign));
        const centre = sign*(cursor+w*.5)+midline*(bottom?.47:1);
        cursor+=w;
        const edge = seam + (bottom ? p.speech.lower : p.speech.upper)
          - Math.abs(centre)*(bottom?.041:curve) - (index===1 && !bottom ? 1.05 : 0)
          + .53*Math.sin(p.center+centre*.11);
        const turn=.68*Math.cos(p.center*.69+index*1.21+sign);
        const tooth = surface(p,enamel,'Enamel',8,9,(i,j)=>{
          const u=i/4-1,v=bottom ? 1-j/9 : j/9;
          const roll = ramp(v,.71,1);
          const x=centre+.519*w*u*(1-.078*roll-.04*(1-v)**3);
          const bevel=(index===2 ? 2.28 : 1.22)*u**4+.28*Math.sin(u*1.4+index);
          const y=edge+(bottom?1:-1)*(14*(1-Math.min(1,v*1.19))+bevel+.64*roll+.26*turn*u);
          const z=arch(x)-5.45-1.46*u*u-3.5*roll**3-(bottom?6.2:0)+turn*u;
          const occlusion = Math.max(.048,1-1.18*square(x/(1.05*span)));
          const glint = gaussian(u+.28+.31*turn,.31)*gaussian(v-.68,.16);
          const cheek=1-ramp(Math.abs(x)/span,.48,1);
          const light=(bottom?.242:.647)*(.25+.75*ramp(v,.16,.78))*
            (1-.15*u*u-.23*u**6-.52*roll**4+.152*glint)*occlusion*(.59+.41*cheek);
          return {x,y,z,light};
        });
        pieces.push(tooth.geometry);
      }
    }
    const mesh=new THREE.Mesh(mergeGeometries(pieces),enamel);
    mesh.name=bottom?'Mandibular arch':'Maxillary arch';
    parent.add(mesh);
    return mesh;
  };
  const teeth=buildArch(false),lower=buildArch(true);
  const ivory = enamel.color.clone();
  return (open,smile,round)=>{
    // The overhanging lip casts a shadow into the dental arch.
    enamel.color.copy(ivory).multiplyScalar(1-.82*round);
    teeth.visible = open+.1*smile>.033;
    lower.visible = open>.152;
    lower.position.y = -p.lips[6]*unit*open*(.50+.32*round);
    lower.position.x = p.speech.slide*unit*open;
    lower.position.z = -6*unit*open;
  };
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

function cervicalSkin(p,mat,open,head) {
  const torso=head.parent.parent.parent.parent;
  const scale=torso.scale;
  const rise=head.parent.position.y+head.position.y;
  const fullness = p===portraits.kevin ? 1 : p===portraits.daymond ? .76 :
    p===portraits.mark ? .55 : p===portraits.barbara ? .47 : .24;
  return surface(p,mat,'Cervical skin',112,64,(i,j)=>{
    const a = (i/112-.5)*2*Math.PI, v=j/64;
    const flared = ramp(v,.55,1);
    const taper = 1-.132*Math.sin(v*Math.PI);
    const tendon = Math.abs(a)-(1.87-v*(open?1.98:1.64));
    const muscle = gaussian(tendon,.22)*Math.sin(v*Math.PI);
    const r = p.neck*(taper+.043+.025*fullness)+24*flared+7.9*muscle;
    const rear = ramp(-Math.cos(a),-.056,.66);
    const y = lerp(p.eyeLine+64-51*rear,p.eyeLine+(open?285:197)/p.mm,v);
    // Begin inside the occiput. The neck bows back at the nuchal line,
    // then rolls into the trapezius instead of ending at a flat cylinder.
    const breadth = (r-8*rear*(1-v))*(1-.196*rear*(1-ramp(v,0,.28)));
    const x = breadth*Math.sin(a)*(open?1-.29*ramp(v,.61,.82):1);
    // Carry the tissue under the mandible back to the hyoid, then turn
    // down into the throat. The fold rises towards the angle of the jaw.
    const below = y-p.chin+49*(1-Math.cos(a));
    const jaw = gaussian(a,.85)*gaussian(below+27,42+fullness*16);
    const larynx = gaussian(a,.304)*gaussian(below-38,22);
    const collar = ramp(below,9,78);
    const hollow = gaussian(tendon+.28,.15)*gaussian(below-9,68);
    const skinFold = below-36-6*Math.sin(3*a+.32)+11*(1-Math.cos(a));
    const line = gaussian(skinFold,3.8)+.53*gaussian(skinFold-23,4.3);
    let z = -16 + .91*r*Math.cos(a)-11*v + (36+17*fullness)*jaw
      + (5+2*fullness)*larynx + 9*collar*gaussian(a,.87) - 2.8*hollow - 1.05*line*fullness;
    z+=rear*(-8*gaussian(v-.29,.13)+6*gaussian(v-.48,.14));
    // At each lateral station follow the actual back of the measured skull
    // into the nape. A rounded contact removes the ledge that a simple
    // intersection leaves beneath the hairline, even when the head turns.
    const behind = ramp(Math.abs(a),1.4,1.92);
    if(behind>0 && y<p.eyeLine+180) {
      const [left,right,,side,back] = section(p.sections,y);
      const occiput = side-(side-back)*Math.sqrt(Math.max(0,1-square(x/(x<0?left:right))));
      const radius = 48+12*behind;
      const overlap = Math.max(0,1-Math.abs(occiput+3-z)/radius);
      const contact = Math.min(z,occiput+3)-.25*radius*square(overlap);
      z=lerp(z,contact,behind*ramp(y,p.eyeLine+8,p.eyeLine+43));
    }
    const h=.47+(rise+head.scale.y*(.011+(p.eyeLine-y)*p.mm*.001))/scale.y;
    if(open) {
      // The open placket exposes the suprasternal notch below the collar.
      // Flare the skin into the shirt and tuck the end under its first button.
      const target=.045+.012*ramp(.5-h,-.018,.055)-.018*ramp(.4-h,0,.024)-.042*a*a;
      z=lerp(z,(target*scale.z+.004)/(p.mm*.001*head.scale.z),ramp(.56-h,0,.09)*(1-ramp(Math.abs(a),.56,1.37)));
    }
    const t = p.study ? 486 + 116*(v-.55) : 454 + 113*(v-.49);
    const s = Math.sin(a)*Math.min(84,p.neck*.87);
    const plane = .196*muscle-.10*hollow-.16*jaw+.072*larynx-.13*line*(.38+.62*fullness);
    // Ambient contact follows the neckband from the front of the throat
    // to the raised edge behind the ear. Keep the open V in the light.
    const face=Math.max(0,Math.cos(a));
    const level=(p===portraits.lori?.496:.504)-(open?.026:.013)*face**2;
    const band=(1-ramp(h,level-.006,level+.015))*(open?ramp(Math.abs(a),.26,.67):1);
    const contact = .112*gaussian(v-(open?.52:.66),.066)+.285*band;
    // Blend a second patch from the jaw into the neck. The under-chin
    // occlusion fades down the sternocleidomastoid to the clavicle.
    const throat = lerp(.30,1.14,ramp(v,.27,open?.50:.71))+.45*plane-.03*flared-contact;
    const nape = .69-.17*gaussian(y-p.eyeLine-142,42)+.07*ramp(v,.32,.53)-.13*ramp(v,.51,.65)+.06*muscle;
    const patch = cheekPatch(p,x,y,z,(open?.58:.36)+.21*ramp(Math.abs(a),.18,1.2));
    const [px,py] = sidePatch(p,a,x,y,z);
    const mix = lerp(patch[2],1,behind);
    return {x,y,z,s,t,anchor:open?ramp(v,.24,.52):ramp(v,.32,.87),
      patch:[px,py,mix],
      cheek:[patch[0],patch[1],lerp(patch[2],.21+.61*ramp(y,p.eyeLine-41,p.eyeLine+76),behind)/mix],
      light:lerp(throat,nape,rear)};
  });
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
  const [atlas,shape] = await Promise.all([loadAtlas(p.study),prepareShape(name,p)]);
  if (!stillNeeded()) return null;
  const group = new THREE.Group();
  group.name = 'Anatomical portrait';
  const mat = portraitMaterial(atlas);
  const skin = bindGrid(shape,mat);
  skin.userData.lip = shape.lip;
  const throat = cervicalSkin(p,mat,look.top==='open-collar',head);
  const skull = new THREE.Bone(), base = new THREE.Bone();
  throat.add(skull,base);
  throat.bind(new THREE.Skeleton([skull,base]));
  group.add(skin,throat);
  if (p===portraits.daymond) group.add(goatee(p,skin));
  const gaze = eyePair(p,group,atlas);
  const speak = oralCavity(p,group,skin);
  ears(p,group,mat,materials);
  dressPanelHair({p,name,group,mat,skeleton:throat.skeleton,sample:section,surface});
  head.add(group);
  const pivot=head.parent, neck=pivot.parent, socket=neck.parent;
  const offset=neck.position.clone().add(pivot.position).add(head.position);
  const bind=new THREE.Matrix4().compose(offset,new THREE.Quaternion(),head.scale);
  base.matrixAutoUpdate=false;
  const keys = skin.morphTargetInfluences;
  return {
    update({yaw,pitch,mouth,round,spread=0,bite=0,seal=0,blink,smile,frown,brow,inquiry=0,narrow=0,startle=0,asym=0,cheek=0}) {
      throat.updateWorldMatrix(true,false);
      base.matrix.copy(throat.matrixWorld).invert().multiply(socket.matrixWorld).multiply(bind);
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

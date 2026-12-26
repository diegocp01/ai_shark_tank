// The Shark Tank set in 3D. The sharks sit in an arc of lounge chairs facing
// the founder's mark on the rug; behind them is the glowing slat wall with
// skyline glazing, and behind the founder is the aquarium hallway.

import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { dressSoundstage, entranceDoors } from "./scenery.js";
import { deskProps } from './props.js';
import { SEAT } from "./body.js";
import { populateAquarium } from "./aquarium.js";
import { productDisplay } from "./product.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  createBoardTexture,
  contactTexture,
  hallTexture,
  leatherTexture,
  marbleTexture,
  rugTexture,
  signTexture,
  woodTexture,
} from "./textures.js";

export const FOUNDER_MARK = new THREE.Vector3(5.2, 0, 0);
export const HALLWAY_START = new THREE.Vector3(14.5, 0, 0);
const ARC_RADIUS = 5.0;
const SEAT_ANGLES = [30, 15, 0, -15, -30].map((degrees) => (degrees * Math.PI) / 180);

export function seatTransform(index) {
  const angle = SEAT_ANGLES[index];
  const position = new THREE.Vector3(FOUNDER_MARK.x - ARC_RADIUS * Math.cos(angle), 0, ARC_RADIUS * Math.sin(angle));
  const toFounder = FOUNDER_MARK.clone().sub(position);
  const yaw = Math.atan2(toFounder.x, toFounder.z);
  return { position, yaw, forward: toFounder.normalize() };
}

function box(width, height, depth, material, { radius = 0.02, segments = 2 } = {}) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, segments, radius), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function place(mesh, parent, position, rotation = [0, 0, 0]) {
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

// Upholstery welts follow the rolled front edge of the leather pads.
function backCushion(materials) {
  const pad = new THREE.Group();
  place(box(.68,.33,.134,materials.leather,{radius:.048,segments:3}),pad,[0,0,-.003]);
  const path = new THREE.Shape();
  path.moveTo(-.261, -.129);
  path.lineTo(.261, -.129);
  path.quadraticCurveTo(.306, -.129, .306, -.084);
  path.lineTo(.306, .084);
  path.quadraticCurveTo(.306, .129, .261, .129);
  path.lineTo(-.261, .129);
  path.quadraticCurveTo(-.306, .129, -.306, .084);
  path.lineTo(-.306, -.084);
  path.quadraticCurveTo(-.306, -.129, -.261, -.129);
  const seam = path.getSpacedPoints(128).slice(0,-1).map(p => new THREE.Vector3(p.x,p.y,.064));
  const curve=new THREE.CatmullRomCurve3(seam,true);
  const welt = new THREE.TubeGeometry(curve,128,.0036,6,true);
  pad.add(new THREE.Mesh(welt,materials.piping));
  // Inflate the leather inside the welt. The filling is pinched into the
  // thread channel, rises at the rim and settles behind the spine.
  const xyz=[0,0,.075],uv=[0,0],faces=[];
  const n=seam.length;
  function ring(size,inset,depth,pucker) {
    for(let i=0;i<n;i++) {
      const p=seam[i],t=curve.getTangent(i/n);
      const x=(p.x-t.y*inset)*size,y=(p.y+t.x*inset)*size;
      const wrinkle=.54*Math.cos(i*1.41+size*1.7)+.43*Math.cos(i*.93)+.28*Math.sin(i*2.492);
      const z=depth+pucker*wrinkle-.0023*(1-size)*Math.cos(x*13);
      const a=xyz.length/3,b=i===n-1?a-n+1:a+1;
      xyz.push(x,y,z);
      uv.push(x*2.5,y*2.5);
      if (a<=n) faces.push(0,a,b);
      else faces.push(a-n,a,b,b,b-n,a-n);
    }
  }
  for(const [r,h] of [[.16,.077], [.39,.079], [.66,.081], [.84,.080], [.94,.076]]) {
    ring(r,.011,h,.00072*r);
  }
  ring(1,.012,.0705,.00043);
  ring(1,.008,.069,.00005);
  ring(1,.006,.0696,.00017);
  ring(1,.003,.065,.00024);
  ring(1,0,.057,0);
  const surface=new THREE.BufferGeometry();
  surface.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  surface.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  surface.setIndex(faces);
  surface.computeVertexNormals();
  const cushion=new THREE.Mesh(surface,materials.leather);
  cushion.castShadow=cushion.receiveShadow=true;
  pad.add(cushion);
  // Pairs of saddle stitches follow the piping around the corners.
  const stitch=new THREE.InstancedMesh(new THREE.BoxGeometry(.0058,.0012,.0011),materials.thread,198);
  const pin=new THREE.Object3D();
  for(let i=0;i<stitch.count;i++) {
    const point=curve.getPointAt(i/stitch.count);
    const tangent=curve.getTangentAt(i/stitch.count);
    pin.position.set(point.x-.008*tangent.y,point.y+.008*tangent.x,.0695);
    pin.rotation.z=Math.atan2(tangent.y,tangent.x);
    pin.updateMatrix();
    stitch.setMatrixAt(i,pin.matrix);
  }
  pad.add(stitch);
  return pad;
}

export function chairMaterials(slatWood = woodTexture({ base: "#97714f", seed: 6, planks: false })) {
  const hide = leatherTexture();
  return {
    walnut: new THREE.MeshStandardMaterial({ color: "#b8a197", map: slatWood, roughness: 0.38 }),
    piping: new THREE.MeshStandardMaterial({ color: "#9c8269", roughness: .53 }),
    thread: new THREE.MeshStandardMaterial({ color: "#e9d4b0", roughness: .9 }),
    leather: new THREE.MeshStandardMaterial({ color: "#d1c6b6", map: hide, bumpMap: hide, bumpScale: 0.00048, roughness: 0.56 }),
    chrome: new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 1, roughness: 0.22 }),
    base: new THREE.MeshStandardMaterial({ color: "#2a2c31", metalness: 0.6, roughness: 0.35 }),
  };
}

// The two horizontal cushions have a crown, welt and a recessed stitch
// channel. Rings of increasing radius leave enough vertices across the top
// for the filling to yield locally under a moving forearm or thigh.
function leatherPad(material, narrow=false) {
  const w=narrow?.045:.34, d=narrow?.24:.272, half=narrow?.018:.062;
  const r=narrow?.016:.051, corner=narrow?.019:.074;
  const run=[];
  const cornerSamples=narrow?4:7;
  for(let q=0;q<4;q++) {
    const a=q*Math.PI/2;
    const x=Math.sign(Math.cos(a+.3)),z=Math.sign(Math.sin(a+.3));
    for(let j=0;j<=cornerSamples;j++) {
      const angle=a+j*Math.PI/(2*cornerSamples);
      run.push([x,z,Math.cos(angle),Math.sin(angle)]);
    }
    const horizontal=q%2===0;
    const n=horizontal?(narrow?3:25):(narrow?25:19);
    for(let j=1;j<n;j++) {
      const t=1-2*j/n;
      run.push(horizontal?[x*t,z,0,z]:[x,z*t,x,0]);
    }
  }
  const crown=half+(narrow?.00044:.0021), give=narrow?.00145:.0055;
  const n=run.length, positions=[0,crown,0], uv=[0,0], indices=[];
  const seam=[0,crown,give*(crown/half)**3];
  const arc=[];
  let length=0;
  run.forEach(([x,z,u,v],i)=>{
    const [bx,bz,bu,bv]=run[(i+1)%n];
    arc.push(length);
    length+=Math.hypot((bx-x)*(w-corner)+(bu-u)*corner,(bz-z)*(d-corner)+(bv-v)*corner);
  });
  function ring(f,inset,y,pucker=0) {
    for(let i=0;i<n;i++) {
      const [x,z,u,v]=run[i];
      const X=(x*(w-corner)+u*(corner-inset))*f;
      const Z=(z*(d-corner)+v*(corner-inset))*f;
      const grain=.65*Math.sin(arc[i]*169+f*3)+.45*Math.cos(arc[i]*98-f*6);
      const a=positions.length/3,b=i===n-1?a-n+1:a+1;
      positions.push(X,y+pucker*grain,Z);
      // Unfold the grain outward around the curved edge of the pad.
      const fold=Math.max(0,half-y);
      uv.push((X+u*fold)*2.14,(Z+v*fold)*2.14);
      seam.push(arc[i],y,give*Math.max(0,y/half)**3);
      if(a<=n) indices.push(0,b,a);
      else indices.push(a-n,b,a,a-n,b-n,b);
    }
  }
  for(let i=1;i<=7;i++) {
    const f=i/7;
    ring(f,r,half+(crown-half)*(1-f*f),f*(narrow?.00011:.00051));
  }
  for(let i=1;i<=5;i++) {
    const angle=i*Math.PI/10;
    ring(1,r*(1-Math.sin(angle)),half-r*(1-Math.cos(angle)),(narrow?.00010:.00042)*Math.cos(angle));
  }
  // Keep the side seam below the load-bearing surface, inside the turn.
  const piping=narrow?.0012:.0029;
  for(const [inset,h] of [[.3,1.22],[-.44,.8],[-.62,.22],[-.41,-.24],[.56,-.71],[0,-1.45]]) {
    ring(1,piping*inset,h*piping);
  }
  for(let i=0;i<=4;i++) {
    const angle=i*Math.PI/8;
    ring(1,r*(1-Math.cos(angle)),-half+r*(1-Math.sin(angle)));
  }
  const bottom=positions.length/3;
  positions.push(0,-half,0);
  uv.push(0,0);
  seam.push(0,-half,0);
  for(let i=0;i<n;i++) indices.push(bottom-n+i,bottom-n+(i+1)%n,bottom);
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('welting',new THREE.Float32BufferAttribute(seam,3));
  geometry.computeVertexNormals();
  const cushion=new THREE.Mesh(geometry,material);
  cushion.name=narrow?'Armrest pad':'Seat cushion';
  cushion.castShadow=cushion.receiveShadow=true;
  return cushion;
}

// Cushions receive soft, short-range shadows from the limbs. Work in world
// space so the shadow follows both seated gestures and getting out of a chair.
// The same shader works in the comparison viewer without a stage shadow map.
function shadeCushions(leather, points, bearing=false) {
  const cloth = leather.clone();
  if(bearing) cloth.defines={...cloth.defines, UPHOLSTERY:1};
  cloth.onBeforeCompile = shader => {
    shader.uniforms.joints = {value: points};
    shader.vertexShader = `
      varying vec3 cushion;
      #ifdef UPHOLSTERY
        attribute vec3 welting;
        varying vec2 welt;
        uniform vec3 joints[12];
        float compression(vec3 p,vec3 a,vec3 b,vec2 radius) {
          vec3 axis=b-a;
          float t=clamp(dot(p-a,axis)/max(.0001,dot(axis,axis)),0.,1.);
          return 1.-smoothstep(.0,.052,length(p-a-axis*t)-mix(radius.x,radius.y,t));
        }
      #endif
    ` + shader.vertexShader.replace('#include <project_vertex>',`
      cushion=(modelMatrix*vec4(transformed,1.)).xyz;
      #ifdef UPHOLSTERY
        welt=welting.xy;
        if(welting.z>0.) {
          float depth=0.;
          for(int i=0;i<2;i++) {
            int k=5*i;
            depth=max(depth,compression(cushion,joints[k+1],joints[k+2],vec2(.053,.037)));
            depth=max(depth,compression(cushion,joints[k+3],joints[k+4],vec2(.103,.089)));
          }
          transformed.y-=welting.z*depth;
          cushion.y-=welting.z*depth;
        }
      #endif
      #include <project_vertex>
    `);
    shader.fragmentShader = `
      varying vec3 cushion;
      #ifdef UPHOLSTERY
        varying vec2 welt;
      #endif
      uniform vec3 joints[12];
      float softContact(vec3 a, vec3 b, vec2 radius, float spread) {
        vec3 v = b - a;
        float t = clamp(dot(cushion - a, v) / max(.0001, dot(v, v)), 0., 1.);
        vec3 delta = cushion - (a + v*t);
        float r = mix(radius.x, radius.y, t);
        return smoothstep(r*.77, r+spread, length(delta));
      }
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      float back = softContact(joints[10], joints[11], vec2(.149, .158), .127);
      float leatherLight = mix(.27, 1., back);
      for (int i=0; i<2; i++) {
        int k = i * 5;
        float upper = softContact(joints[k], joints[k+1], vec2(.074,.059), .078);
        float lower = softContact(joints[k+1], joints[k+2], vec2(.053,.036), .070);
        float leg = softContact(joints[k+3], joints[k+4], vec2(.102,.085), .087);
        leatherLight *= mix(.21, 1., min(leg,min(upper, lower)));
      }
      #ifdef UPHOLSTERY
        float stitch=welt.x*120.;
        float thread=1.-smoothstep(.24,.39,abs(fract(stitch)-.5));
        float edge=abs(welt.y-.0042);
        float focus=1.-smoothstep(.0012,.0048,fwidth(welt.y)+fwidth(welt.x));
        float groove=.52*exp(-abs(welt.y+.0016)*885.)+.38*exp(-edge*1080.);
        float seam=thread*(1.-smoothstep(.00029,.00086,edge));
        outgoingLight*=1.+focus*(.72*seam-groove);
      #endif
      outgoingLight *= mix(vec3(.027,.017,.012), vec3(1.), leatherLight);
      #include <opaque_fragment>
    `);
  };
  return cloth;
}

export function loungeChair(finish) {
  const chair = new THREE.Group();
  const points = Array.from({length:12}, () => new THREE.Vector3(0,-20,0));
  chair.userData.contacts = points;
  const materials = {...finish, leather:shadeCushions(finish.leather, points)};
  const bearing=shadeCushions(finish.leather,points,true);
  const drop=.55-SEAT.cushion;
  place(box(.8,.1,.62,materials.walnut,{radius:.04}),chair,[0,.38-drop,-.051]);
  place(box(.774,.018,.59,materials.base,{radius:.008}),chair,[0,.333-drop,-.05]);
  place(leatherPad(bearing),chair,[0,SEAT.cushion-.062,-.044]);
  const back = new THREE.Group();
  place(box(0.8, 0.755, 0.09, materials.walnut, { radius: 0.045 }), back, [0, 0.377, 0]);
  place(backCushion(materials), back, [0, 0.24, 0.07]);
  place(backCushion(materials), back, [0, 0.575, 0.07]);
  place(back, chair, [0, .42-drop, -.328], [-.14, 0, 0]);

  for (const side of [1, -1]) {
    place(box(0.1, 0.05, 0.54, materials.walnut, { radius: 0.022 }), chair, [side * .323, SEAT.arm-.056, -.037]);
    place(leatherPad(bearing,true), chair, [side * .323, SEAT.arm-.018, -.037]);
    place(box(0.06, 0.31, 0.06, materials.walnut, { radius: 0.02 }), chair, [side * .323, .59-drop, -.24]);
    // Meet the wood outside the leather cushion. The mounting shoes
    // sit against the seat frame and underside of the armrest.
    place(box(.019,.249,.053,materials.base,{radius:.007}),chair,[side*.356,.498,.087],[.19,0,0]);
    place(box(.033,.017,.079,materials.chrome,{radius:.005}),chair,[side*.357,.383,.065]);
    place(box(.037,.013,.073,materials.chrome,{radius:.004}),chair,[side*.352,.616,.109]);
  }

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.035, .04, .31-drop, 20), materials.chrome);
  stem.castShadow = true;
  place(stem, chair, [0, .2-drop*.5, -.02]);

  for (let index = 0; index < 5; index += 1) {
    const foot = box(0.043, 0.03, 0.342, materials.base, { radius: 0.012 });
    const pivot = new THREE.Group();
    place(foot, pivot, [0, 0.050, 0.17],[.106,0,0]);
    place(new THREE.Mesh(new THREE.CylinderGeometry(.023,.024,.021,16),materials.base),pivot,[0,.0105,.318]);
    place(box(.022,.006,.289,materials.chrome,{radius:.003}),pivot,[0,.067,.162],[.106,0,0]);
    place(pivot, chair, [0, 0, -0.02], [0, index * Math.PI * 2 / 5, 0]);
  }

  return chair;
}

// Four tiny transmission materials made the browser draw the entire studio
// again through the floor mirror and through the glass. Draw a turned crystal
// edge, a meniscus and the reflected studio softboxes directly on each cup.
function tumbler() {
  const section = [
    [0,0],[.027,0],[.029,.0008],[.030,.003],[.030,.01],
    [.0338,.126],[.0337,.1294],[.0333,.130],[.0325,.130],[.032,.1294],
    [.032,.126],[.0309,.087],[.0309,.085],[.0295,.083],[.027,.0828],[0,.0828]
  ];
  const geometry = new THREE.LatheGeometry(section.map(([x,y])=>new THREE.Vector2(x,y)),56);
  const glass = new THREE.ShaderMaterial({
    transparent:true, depthWrite:true, side:THREE.DoubleSide, forceSinglePass:true,
    vertexShader:`
      varying vec3 viewAt,wall;
      varying float h;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        wall=normalMatrix*normal;
        viewAt=-p.xyz;
        h=position.y;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 viewAt,wall;
      varying float h;
      float streak(float p,float center,float w) {
        return 1.-smoothstep(w*.29,w+fwidth(p)*.65,abs(p-center));
      }
      void main() {
        vec3 n=normalize(wall),v=normalize(viewAt);
        float angle=dot(n,v);
        float fresnel=pow(1.-abs(angle),3.);
        float x=dot(n,normalize(cross(vec3(.0,1.,.0),v)));
        float box=.56*streak(x,-.585,.048)+.29*streak(x,-.53,.016)+.42*streak(x,.746,.076);
        float base=streak(h,.006,.0042);
        float rim=streak(h,.1293,.0013);
        float meniscus=streak(h,.084,.0016);
        float wet=1.-smoothstep(.083,.086,h);
        float level=smoothstep(.63,.95,abs(n.y));
        float highlight=box*(1.-.87*level)+.68*rim+.41*meniscus*(1.-.87*level)+.36*base;
        vec3 color=mix(vec3(.37,.47,.55),vec3(.082,.212,.288),wet);
        color=mix(color,vec3(.82,.92,1.),level*.38+.15*fresnel);
        color+=vec3(.87,.97,1.09)*highlight+vec3(.76,.81,.83)*fresnel*(1.-.86*level);
        color+=vec3(.72,.47,.16)*streak(x,.13,.12)*base;
        float opacity=.047+.21*wet+.23*level+.64*highlight+.44*fresnel*(1.-.72*level);
        gl_FragColor=vec4(color,min(.93,opacity)*(gl_FrontFacing?1.:.46));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  return new THREE.Mesh(geometry,glass);
}

function sideTable(materials) {
  const table = new THREE.Group();
  const disc=(rTop,rBase,height,y,finish)=>{
    const piece=new THREE.Mesh(new THREE.CylinderGeometry(rTop,rBase,height,48),finish);
    piece.castShadow=piece.receiveShadow=true;
    place(piece,table,[0,y,0]);
  };
  disc(.197,.202,.019,.01,materials.base);
  disc(.166,.195,.012,.026,materials.brass);
  disc(.083,.139,.044,.054,materials.walnut);
  disc(.076,.087,.37,.256,materials.walnut);
  disc(.107,.078,.042,.459,materials.brass);
  const rib=new THREE.InstancedMesh(new THREE.CylinderGeometry(.006,.008,.364,8),materials.darkWood,28);
  const m = new THREE.Matrix4();
  for(let i=0;i<rib.count;i++) {
    const a=i*Math.PI*2/rib.count;
    m.makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-.03));
    m.setPosition(.081*Math.sin(a),.256,.081*Math.cos(a));
    rib.setMatrixAt(i,m);
  }
  table.add(rib);
  for (const y of [.078,.438]) disc(.091,.091,.014,y,materials.brass);
  place(box(.448,.016,.358,materials.brass,{radius:.008}),table,[0,.479,0]);
  place(box(.472,.031,.382,materials.marble,{radius:.014}),table,[0,.502,0]);

  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.004,32),materials.brass);
  place(coaster,table,[-.12,.52,.05]);
  const water=place(tumbler(),table,[-.12,.522,.05]);
  const folio = new THREE.Group();
  place(folio, table, [.08,.518,-.02], [0,.2,0]);
  for (const y of [.002,.018]) {
    place(box(.197,.004,.266,materials.notebook,{radius:.002}),folio,[0,y,0]);
  }
  place(box(.19,.012,.258,materials.piping,{radius:.002}),folio,[0,.010,0]);
  for(const x of [-.077,.076]) place(box(.0016,.001,.258,materials.piping,{radius:.0004}),folio,[x,.0205,0]);
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(.0049,.005,.142,12),materials.notebook);
  place(pen,folio,[.038,.025,0],[Math.PI/2,0,Math.PI-.27137]);
  place(new THREE.Mesh(new THREE.ConeGeometry(.0049,.014,12),materials.brass),pen,[0,.078,0]);
  for(const y of [-.066,-.026,.064]) {
    place(new THREE.Mesh(new THREE.CylinderGeometry(.0052,.0053,.005,12),materials.brass),pen,[0,y,0]);
  }
  place(box(.0018,.035,.0016,materials.brass,{radius:.0007}),pen,[0,-.048,-.0051]);
  table.userData.props=deskProps(folio,pen,water);
  return table;
}

function slatWall(materials, { width, height, x }) {
  const wall = new THREE.Group();
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = 8;
  glowCanvas.height = 256;
  const glowContext = glowCanvas.getContext("2d");
  const gradient = glowContext.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#401806");
  gradient.addColorStop(0.45, "#c78351");
  gradient.addColorStop(0.75, "#bc703e");
  gradient.addColorStop(1, "#3a1404");
  glowContext.fillStyle = gradient;
  glowContext.fillRect(0, 0, 8, 256);
  const glowMap = new THREE.CanvasTexture(glowCanvas);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", emissiveMap: glowMap, emissiveIntensity: 0.54 }),
  );
  place(backing, wall, [x - 0.06, height / 2, 0], [0, Math.PI / 2, 0]);
  const slat = new THREE.BoxGeometry(0.07, 0.112, width);

  const count = Math.ceil((height - 0.06) / 0.162);
  const slats = new THREE.InstancedMesh(slat, materials.slat, count);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    slats.setMatrixAt(i, matrix.makeTranslation(x, 0.06 + 0.162*i, 0));
  }
  slats.receiveShadow = true;
  wall.add(slats);

  for (const z of [-width / 2 + 0.1, -2.9, 2.9, width / 2 - 0.1]) {
    const column = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, 0.22), materials.darkWood);
    column.receiveShadow = true;
    place(column, wall, [x + 0.05, height / 2, z]);
  }

  return wall;
}

function displayBoard(boardTexture, materials) {
  const board = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 2.125),
    new THREE.MeshStandardMaterial({ map: boardTexture, emissiveMap: boardTexture, emissive: "#ffffff", emissiveIntensity: 0.37, roughness: 0.58 }),
  );
  panel.receiveShadow = true;
  place(panel, board, [0, 1.42, 0.03]);
  place(box(1.78, 2.2, 0.05, materials.boardFrame, { radius: 0.01 }), board, [0, 1.42, 0]);

  for (const side of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 10), materials.chrome);
    place(leg, board, [side * 0.7, 0.18, -0.02]);
  }

  return board;
}

function planter(materials) {
  const plant = new THREE.Group();
  place(box(0.5, 0.55, 0.5, materials.pot, { radius: 0.03 }), plant, [0, 0.275, 0]);
  // Tapered, folded leaf strips collect different highlights on each side
  // of the central vein. Each planter draws its entire crown in one pass.
  const vertices = [];
  for (let leaf = 0; leaf < 58; leaf++) {
    const angle = leaf * 2.39996;
    const length = 0.72 + (leaf % 7) * 0.115;
    const reach = 0.13 + (leaf % 6) * 0.06;
    const point = (t, side) => {
      const width = 0.042 * Math.pow(Math.sin(t * Math.PI), 0.7);
      const dist = 0.035 + reach * t * t - (side === 0 ? 0.011 : 0);
      return [Math.cos(angle)*dist - Math.sin(angle)*width*side, 0.49 + length*(t - 0.22*t*t), Math.sin(angle)*dist + Math.cos(angle)*width*side];
    };
    for (let segment = 0; segment < 6; segment++) {
      const low = segment/6, high = (segment+1)/6;
      for(const side of [-1,0]) vertices.push(...point(low,side),...point(high,side),...point(high,side+1),...point(low,side),...point(high,side+1),...point(low,side+1));
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  leaves.computeVertexNormals();
  plant.add(new THREE.Mesh(leaves, materials.leaf));
  return plant;
}

function hallway(materials) {
  const hall = new THREE.Group();
  const length = 9;
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: "#000000",
    emissive: "#ffffff",
    emissiveMap: hallTexture(),
    emissiveIntensity: 1.25,
    roughness: 0.3,
  });

  for (const side of [1, -1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.9), wallMaterial);
    place(wall, hall, [8.6 + length / 2, 1.45, side * 2.74], [0, side === 1 ? Math.PI : 0, 0]);
  }

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.2), materials.hallFloor);
  floor.receiveShadow = true;
  place(floor, hall, [8.6 + length / 2, 0.004, 0], [-Math.PI / 2, 0, 0]);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.2), materials.darkWood);
  place(ceiling, hall, [8.6 + length / 2, 2.9, 0], [Math.PI / 2, 0, 0]);
  const strip = new THREE.MeshStandardMaterial({ color: "#000", emissive: "#dff2ff", emissiveIntensity: 2.4 });

  for (let x = 9.2; x < 8.6 + length; x += 1.3) {
    place(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 1.6), strip), hall, [x, 2.88, 0]);
  }

  // The water has depth behind the mullions. The back panel closes
  // the end of the tank beyond the walk and meets the two side walls.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.91),wallMaterial);
  place(back, hall, [8.6 + length - .02, 1.45, 0], [0, -Math.PI / 2, 0]);
  for (const side of [-1,1]) {
    // Raise the tank floor above the timber slab. Leave the central
    // walking surface and its foot shadows at their own finished height.
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(length,1.67),materials.hallFloor);
    place(bed,hall,[8.6+length/2,.035,side*1.925],[-Math.PI/2,0,0]);
    const ripples = new THREE.Mesh(new THREE.PlaneGeometry(length,1.67),wallMaterial);
    place(ripples,hall,[8.6+length/2,2.899,side*1.925],[Math.PI/2,0,0]);
    place(new THREE.Mesh(new THREE.BoxGeometry(length,.143,.098),materials.base),
      hall,[8.6+length/2,.054,side*1.078]);
  }
  return {group:hall, update:populateAquarium(hall,wallMaterial,materials.hallFloor)};
}

function entranceWall(materials) {
  const wall = new THREE.Group();
  const panel = materials.panelWood;

  for (const [z, width] of [[5.55, 8.9], [-5.55, 8.9]]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.4, width), panel);
    mesh.receiveShadow = true;
    place(mesh, wall, [8.6, 2.2, z]);
  }

  place(new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 2.2), panel), wall, [8.6, 3.65, 0]);
  const frameMaterial = new THREE.MeshStandardMaterial({ color: "#000", emissive: "#ffdcaa", emissiveIntensity: 1.24 });

  for (const z of [1.12, -1.12]) {
    place(new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.9, 0.05), frameMaterial), wall, [8.48, 1.45, z]);
  }

  place(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 2.29), frameMaterial), wall, [8.48, 2.9, 0]);
  place(box(.065,.64,2.33,materials.base,{radius:.022}),wall,[8.456,3.265,0]);
  for(const y of [2.96,3.57]) place(box(.067,.019,2.34,materials.brass,{radius:.006}),wall,[8.438,y,0]);
  const letters = signTexture();
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.19,.5475),
    new THREE.MeshBasicMaterial({ map:letters, transparent:true, depthWrite:false }),
  );
  place(sign, wall, [8.39,3.27,0], [0, -Math.PI / 2, 0]);

  return wall;
}

// Group fixed furniture by finish and spatial bay. The renderer can still
// cull the entrance and each bank of seats independently on close shots.
function batchFurniture(root) {
  root.updateMatrixWorld(true);
  const bins = new Map();
  root.traverse((mesh) => {
    if (mesh.userData.handProp || !mesh.isMesh || mesh.isInstancedMesh || mesh.material.transparent || !mesh.geometry.attributes.uv) return;
    const point = mesh.getWorldPosition(new THREE.Vector3());
    const key = [mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, Math.floor(point.x/4), Math.floor(point.z/3)].join(':');
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(mesh);
  });
  for (const meshes of bins.values()) {
    if (meshes.length < 2) continue;
    const geometries = meshes.map(({geometry,matrixWorld}) => {
      const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      return copy.applyMatrix4(matrixWorld);
    });
    const combined = mergeGeometries(geometries);
    geometries.forEach((geometry) => geometry.dispose());
    if (!combined) continue;
    const first = meshes[0];
    const merged = new THREE.Mesh(combined, first.material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    meshes.forEach((mesh) => mesh.removeFromParent());
    root.add(merged);
  }
}

// Project the support under each shoe independently. Taking a step lifts the
// heel before the toe. The contact on the other foot stays sharp throughout.
function soleShadows(root, contact, actorCount) {
  const count = actorCount * 4;
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  plane.setAttribute("strength", opacity.setUsage(THREE.DynamicDrawUsage));
  const material = contact.clone();
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float strength; varying float contactAlpha;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n contactAlpha = strength;");
    shader.fragmentShader = "varying float contactAlpha;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.a *= contactAlpha;");
  };
  const stamps = new THREE.InstancedMesh(plane, material, count);
  stamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  stamps.frustumCulled = false;
  stamps.renderOrder = 1;
  stamps.count = 0;
  root.add(stamps);

  const matrix = new THREE.Matrix4();
  const dimensions = new THREE.Vector3();
  function stamp(anchor, yaw, width, length) {
    const lift = THREE.MathUtils.smoothstep(anchor.y, .002, .113);
    if (lift >= 1) return;
    dimensions.set(width + lift*.13, 1, length + lift*.12);
    matrix.makeRotationY(yaw).scale(dimensions).setPosition(anchor.x, .009, anchor.z);
    stamps.setMatrixAt(stamps.count, matrix);
    opacity.setX(stamps.count++, 1 - lift);
  }
  return {
    reset() {
      stamps.count = 0;
      opacity.needsUpdate = stamps.instanceMatrix.needsUpdate = true;
    },
    add(heel, ball, scale, pump) {
      const yaw = Math.atan2(ball.x - heel.x, ball.z - heel.z);
      stamp(heel, yaw, (pump ? .097 : .185)*scale, (pump ? .116 : .254)*scale);
      stamp(ball, yaw, (pump ? .172 : .206)*scale, (pump ? .236 : .29)*scale);
    },
  };
}

export function createSet({ quality = "high", software = false, environment = null } = {}) {
  const root = new THREE.Group();
  const floorWood = woodTexture({ base: "#503931", seed: 3 });
  floorWood.repeat.set(16, 24);
  floorWood.anisotropy=6;
  const slatWood = woodTexture({ base: "#97714f", seed: 6, planks: false });
  const materials = {
    ...chairMaterials(slatWood),
    brass: new THREE.MeshStandardMaterial({ color: "#cba779", metalness: .56, roughness: .34 }),
    marble: new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.18 }),
    notebook: new THREE.MeshStandardMaterial({ color: "#1d2129", roughness: 0.6 }),
    slat: new THREE.MeshStandardMaterial({ color: "#af9487", map: slatWood, roughness: 0.54 }),
    darkWood: new THREE.MeshStandardMaterial({ color: "#2a1a10", roughness: 0.7 }),
    panelWood: new THREE.MeshStandardMaterial({ color: "#d1a789", map: slatWood, roughness: 0.65 }),
    boardFrame: new THREE.MeshStandardMaterial({ color: "#3f5357", metalness: 0.5, roughness: 0.37 }),
    pot: new THREE.MeshStandardMaterial({ color: "#2b2f36", roughness: 0.5 }),
    leaf: new THREE.MeshStandardMaterial({ color: "#58825e", roughness: 0.65, side: THREE.DoubleSide }),
    hallFloor: new THREE.MeshStandardMaterial({ color: "#21344a", roughness: 0.26, metalness: 0.18 }),
  };

  const reflectFloor = quality === "high" && !software;
  let reflection = null;
  let mirrorTime=0, moving=false;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({
      map: floorWood, color: "#f0e9e3", bumpMap: floorWood, bumpScale: .00089,
      // At grazing incidence the white softboxes in the lighting probe
      // can replace the entire walnut grain. The planar pass supplies
      // the room reflection. Keep the probe as a faint satin highlight.
      envMap: environment, envMapIntensity: .068,
      roughness: .53, metalness: .028, transparent: reflectFloor,
      opacity: reflectFloor ? .896 : 1,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  // Composite the floor before the contact shadows at every camera angle.
  // Its centre can be closer to the camera than the rear row of glides.
  floor.renderOrder = -2;
  floor.receiveShadow = true;
  root.add(floor);

  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.7), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.92 }));
  rug.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  rug.position.set(FOUNDER_MARK.x + 0.15, 0.006, 0);
  rug.receiveShadow = true;
  root.add(rug);

  root.add(slatWall(materials, { width: 20, height: 4.8, x: -1.5 }));

  for (const z of [10, -10]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(11, 4.8, 0.2), materials.panelWood);
    side.receiveShadow = true;
    place(side, root, [3.6, 2.4, z]);
  }

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14, 22), new THREE.MeshStandardMaterial({ color: "#0b0806", roughness: 0.9 }));
  place(ceiling, root, [3.6, 4.8, 0], [Math.PI / 2, 0, 0]);

  const contact = new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(1,1);
  const footprints=[];
  function groundShadow(x,z,width,depth,yaw=0) {
    const m=new THREE.Matrix4().makeRotationY(yaw);
    m.multiply(new THREE.Matrix4().makeRotationX(-Math.PI/2));
    m.scale(new THREE.Vector3(width,depth,1)).setPosition(x,.008,z);
    footprints.push(m);
  }

  const seats = [], desks=[];

  for (let index = 0; index < SEAT_ANGLES.length; index += 1) {
    const { position, yaw } = seatTransform(index);
    const chair = loungeChair(materials);
    chair.position.copy(position);
    chair.rotation.y = yaw;
    root.add(chair);
    const x=position.x-.02*Math.sin(yaw),z=position.z-.02*Math.cos(yaw);
    groundShadow(x,z,1.62,1.43,yaw);
    for(let i=0;i<5;i++) {
      const a=yaw+i*Math.PI*2/5;
      const dx=Math.sin(a),dz=Math.cos(a);
      groundShadow(x+.21*dx,z+.21*dz,.155,.415,a);
      groundShadow(x+.318*dx,z+.318*dz,.111,.112,a);
    }
    seats.push({ position, yaw, contacts:chair.userData.contacts });
  }

  for (let index = 0; index < SEAT_ANGLES.length - 1; index += 1) {
    const angle = (SEAT_ANGLES[index] + SEAT_ANGLES[index + 1]) / 2;
    const table = sideTable(materials);
    table.position.set(FOUNDER_MARK.x - (ARC_RADIUS - 0.2) * Math.cos(angle), 0, (ARC_RADIUS - 0.2) * Math.sin(angle));
    table.rotation.y = Math.atan2(FOUNDER_MARK.x - table.position.x, -table.position.z);
    groundShadow(table.position.x,table.position.z,.86,.86);
    groundShadow(table.position.x,table.position.z,.602,.602);
    root.add(table);
    desks.push(table.userData.props);
  }

  const board = createBoardTexture();
  const boardMesh = displayBoard(board.texture, materials);
  boardMesh.position.set(6.75, 0, 1.65);
  boardMesh.rotation.y = Math.atan2(0.4 - 6.75, -0.6 - 1.65);

  const plantA = planter(materials);
  plantA.position.set(7.9, 0, -3.5);
  root.add(plantA);
  const plantB = planter(materials);
  plantB.position.set(7.9, 0, 3.4);
  root.add(plantB);
  for (const plant of [plantA,plantB]) groundShadow(plant.position.x,plant.position.z,1.14,1.14);
  const supports = new THREE.InstancedMesh(shadowPlane,contact,footprints.length);
  footprints.forEach((m,i)=>supports.setMatrixAt(i,m));
  root.add(supports);

  dressSoundstage(root, materials);
  root.add(entranceWall(materials));
  batchFurniture(root);
  root.add(boardMesh);
  // A restrained, local planar reflection under the varnished timber surface.
  // A planar mirror draws the entire cast a second time. Reserve it for GPUs.
  if (reflectFloor) {
    reflection = new Reflector(new THREE.PlaneGeometry(40, 40), {
      textureWidth: 640, textureHeight: 640, multisample: 0, color: 0x897c6e, clipBias: 0.003,
    });
    // A satin floor spreads highlights vertically and softens the edges
    // of reflected windows. Filter the cached projection in linear light.
    const polish=reflection.getRenderTarget().texture;
    polish.generateMipmaps=true;
    polish.minFilter=THREE.LinearMipmapLinearFilter;
    reflection.material.fragmentShader=reflection.material.fragmentShader.replace(
      "vec4 base = texture2DProj( tDiffuse, vUv );",`
        vec2 point=vUv.xy/vUv.w;
        vec4 base=.40*textureLod(tDiffuse,point,2.);
        vec2 d=vec2(.0007,.010);
        base+=.22*(textureLod(tDiffuse,point+d,2.4)+textureLod(tDiffuse,point-d,2.4));
        base+=.08*(textureLod(tDiffuse,point+2.1*d,3.)+textureLod(tDiffuse,point-2.1*d,3.));
      `);
    // Reproject the last reflection during a slow dolly over seated feet.
    // A cut, approaching founder or step updates the moving reflection
    // immediately. Skip the mirror pass entirely for waist-up shots.
    const reflect=reflection.onBeforeRender;
    const lastEye=new THREE.Vector3(), lastLook=new THREE.Quaternion();
    let lastTime=-Infinity, lastFov, lastAspect;
    reflection.onBeforeRender=function(renderer,scene,camera,...args) {
      if(!moving && mirrorTime-lastTime<.24 && camera.fov===lastFov && camera.aspect===lastAspect &&
          lastEye.distanceToSquared(camera.position)<.000225 && lastLook.angleTo(camera.quaternion)<.005) return;
      lastEye.copy(camera.position);
      lastLook.copy(camera.quaternion);
      lastFov=camera.fov;
      lastAspect=camera.aspect;
      lastTime=mirrorTime;
      reflect.call(this,renderer,scene,camera,...args);
    };
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.y = -0.012;
    root.add(reflection);
  }

  // The full 16:9 slide lives on the physical set. A portrait insert can
  // take its place without changing the slide shown when rotating back.
  const presentation = new THREE.Group();
  presentation.position.set(6.5, 0, 2.2);
  presentation.rotation.y = Math.atan2(0.4 - 6.5, -0.6 - 2.2);
  const screenMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), screenMaterial);
  place(screen, presentation, [0, 1.95, 0.071]);
  place(box(3.3, 1.9, 0.14, materials.boardFrame, { radius: 0.025 }), presentation, [0, 1.95, 0]);
  for (const side of [-1, 1]) {
    place(box(0.065, 1.08, 0.08, materials.chrome), presentation, [side * 1.05, 0.54, 0]);
    place(box(0.45, 0.045, 0.65, materials.boardFrame), presentation, [side * 1.05, 0.025, 0]);
  }
  presentation.visible = false;
  root.add(presentation);
  let slideTextures = [];

  let showingDemo = false;
  let usingInsert = false;
  function updateDisplay() {
    const showingSlides = slideTextures.length > 0 && !showingDemo;
    presentation.visible = showingSlides && !usingInsert;
    boardMesh.visible = !showingSlides;
    // Fill the entire macro lens, including wide and anamorphic displays.
    boardMesh.scale.x = showingDemo ? 1.95 : 1;
    // The demo pedestal would cover the foot of the slide from the panel.
    sample.root.visible = !showingSlides;
  }
  const moveDoors = entranceDoors(root);
  moveDoors();
  // Tight ambient occlusion keeps the feet planted on the rug even when
  // realtime shadow maps are disabled. At takeoff it spreads and fades.
  const footShade = new THREE.Mesh(shadowPlane, contact.clone());
  footShade.rotation.x = -Math.PI / 2;
  footShade.visible = false;
  root.add(footShade);
  const sample = productDisplay(materials);
  const sampleShadow=new THREE.Mesh(shadowPlane,contact);
  place(sampleShadow,sample.root,[0,.008,0],[-Math.PI/2,0,0]);
  sampleShadow.scale.set(1.69,1.69,1);
  for(const side of [-1,1]) {
    const support=new THREE.Mesh(shadowPlane,contact);
    place(support,presentation,[side*1.05,.008,0],[-Math.PI/2,0,0]);
    support.scale.set(.91,1.12,1);
  }
  root.add(sample.root);
  const hall = hallway(materials);
  root.add(hall.group);

  return {
    root,
    seats, desks,
    soles: soleShadows(root, contact, seats.length + 1),
    reflectFloor(visible, time, walking) {
      if (!reflection) return;
      reflection.visible=visible;
      floor.material.opacity=visible?.896:1;
      mirrorTime=time;
      moving=walking;
    },
    board: {
      demoCue(cue) { sample.demoCue(cue); },
      setDemo(active) {
        showingDemo = active;
        updateDisplay();
        board.setDemo(active);
        sample.setDemo(active);
      },
      setPitch(pitch) {
        board.setPitch(pitch);
        sample.setPitch(pitch);
      },
    },
    deck: {
      showInsert(active) {
        usingInsert = active;
        updateDisplay();
      },
      setSlides(canvases = []) {
        slideTextures.forEach(texture => texture.dispose());
        slideTextures = canvases.map(canvas => {
          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 4;
          return texture;
        });
        screenMaterial.map = slideTextures[0] || null;
        screenMaterial.needsUpdate = true;
        updateDisplay();
      },
      showSlide(index) {
        if (slideTextures[index]) screenMaterial.map = slideTextures[index];
      },
    },
    update(time, founderX, founderZ = 0, hopHeight = 0) {
      footShade.visible = Number.isFinite(founderX) && Number.isFinite(founderZ);
      if (footShade.visible) {
        const lift = THREE.MathUtils.smoothstep(hopHeight, 0, 0.2);
        footShade.position.set(founderX, 0.014, founderZ);
        footShade.scale.set(0.7 + lift*0.17, 0.48 + lift*0.13, 1);
        footShade.material.opacity = (quality === "high" ? 0.45 : 0.85) * (1 - lift*0.57);
      }
      sample.update(time);
      moveDoors(founderX);
      hall.update(time,founderX);
    },
  };
}

export function addStudioLights(scene, { quality = "high", software = false } = {}) {
  const shadowSize = quality === "high" && !software ? 2048 : 1024;
  scene.add(new THREE.HemisphereLight("#d8e2ff", "#866459", .39));

  const panelKey = new THREE.SpotLight("#fff1e4", 28, 18, .79, .52, 1.4);
  panelKey.position.set(4.35, 4.12, 1.42);
  panelKey.target.position.set(0.6, 1.05, -.28);
  panelKey.castShadow = true;
  panelKey.shadow.mapSize.set(shadowSize, shadowSize);
  panelKey.shadow.bias = -0.0004;
  panelKey.shadow.normalBias = .005;
  scene.add(panelKey, panelKey.target);

  const founderKey = new THREE.SpotLight("#fff2e8", 26, 16, 0.42, 0.6, 1.4);
  founderKey.position.set(2.7, 4.65, 1.75);
  founderKey.target.position.set(FOUNDER_MARK.x, 1.0, 0);
  founderKey.castShadow = true;
  founderKey.shadow.mapSize.set(shadowSize, shadowSize);
  founderKey.shadow.bias = -0.0004;
  founderKey.shadow.normalBias = .005;
  scene.add(founderKey, founderKey.target);

  const panelFill = new THREE.SpotLight("#bfd9ff", 15, 14, 0.8, 0.9, 1.6);
  panelFill.position.set(5.8, 2.12, -2.45);
  panelFill.target.position.set(0.5, 1.0, 0);
  scene.add(panelFill, panelFill.target);

  // A broad practical illuminates the demonstration stand, particularly the
  // product insert where the presenter key falls off toward the screen.
  const demoKey = new THREE.SpotLight("#ffefdc", 7, 8, 0.52, 0.83, 1.5);
  demoKey.position.set(4.6, 3.65, 2.25);
  demoKey.target.position.set(6.3, 1.1, 1.68);
  scene.add(demoKey, demoKey.target);

  // Warm rim light from the glowing wall behind the panel.
  for (const z of [2.2, 0, -2.2]) {
    const rim = new THREE.PointLight("#ffd7ad", 5.2, 4.3, 1.95);
    rim.position.set(-.96, 2.13, z);
    scene.add(rim);
  }

  if (quality === "high" && !software) {
    // A soft pool of light on each seat.
    for (const index of [0, 1, 2, 3, 4]) {
      const { position, forward } = seatTransform(index);
      const pool = new THREE.SpotLight("#ffe6c8", 2.6, 7, 0.34, 0.9, 1.5);
      pool.position.copy(position).addScaledVector(forward, 1.4).setY(4.2);
      pool.target.position.copy(position).setY(0.9);
      scene.add(pool, pool.target);
    }
  }

  const hallBlue = new THREE.PointLight("#72b7fb", 7.1, 7.2, 1.6);
  hallBlue.position.set(9.85, 3.04, 0);
  // A neutral source at the portal keeps the palms and shirt readable as
  // the presenter moves from the aquarium light into the studio key.
  const doorway = new THREE.PointLight("#ffedd9", 5.25, 6.3, 1.6);
  doorway.position.set(8, 2.37, -.31);
  scene.add(hallBlue, doorway);

  // Warm washes on the wood panels either side of the entrance.
  for (const z of [3.2, -3.2]) {
    const wash = new THREE.SpotLight("#ffb978", 14, 9, 0.5, 0.9, 1.5);
    wash.position.set(5.4, 4.3, z);
    wash.target.position.set(8.5, 1.8, z * 1.15);
    scene.add(wash, wash.target);
  }

  const founderFill = new THREE.PointLight("#9fc8ff", 4, 7, 1.8);
  founderFill.position.set(7.4, 2.0, 1.6);
  scene.add(founderFill);
  // As the two people meet, the presenter leaves the pool of light at
  // the mark. Bring the existing fill around to the camera side, above
  // the two wrists. Derive it from position so a seek lands on the
  // same lighting as the walk, with no extra shadow map or light.
  const mark=founderFill.position.clone(), cool=founderFill.color.clone();
  const warm=new THREE.Color("#ffe6d2");
  const pair=new THREE.Vector3();
  return location=>{
    const t=location ? THREE.MathUtils.smoothstep(FOUNDER_MARK.x-location.x,0,3.1) : 0;
    if(location) pair.set(location.x-.69,2.54,location.z-2.44);
    founderFill.position.lerpVectors(mark,pair,t);
    founderFill.position.y+=4.8*t*(1-t);
    founderFill.color.lerpColors(cool,warm,t);
  };
}

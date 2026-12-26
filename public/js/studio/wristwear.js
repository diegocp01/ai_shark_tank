// All dimensions here are in metres in the distal forearm frame. Jewellery
// follows the roll of the radius while the palm can flex independently.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function enamel(light, gold, sport) {
  const face = document.createElement('canvas');
  face.width = face.height = 256;
  const c = face.getContext('2d');
  const marks = light ? '#252d33' : gold ? '#ffe4a6' : '#eff6f9';
  const shadow = light ? '#918774' : '#050b0f';
  c.translate(128,128);
  const dye = c.createLinearGradient(-55,-133,78,121);
  dye.addColorStop(0, light ? '#e2cfb2' : '#0c1423');
  dye.addColorStop(.42, light ? '#fff9e8' : gold ? '#325c51' : '#2b4056');
  dye.addColorStop(.83, light ? '#e9dfcd' : '#0f1721');
  dye.addColorStop(1, light ? '#f6f5f1' : '#27364e');
  c.fillStyle = dye;
  c.fillRect(-128,-128,256,256);
  // A fine minute track and polished applied batons sit beneath the
  // crystal. The pattern filters down to a quiet rim at panel distance.
  for (let i=0; i<60; i++) {
    const hour = i%5===0;
    const w = hour ? (sport ? 10 : 6) : 1.6;
    const h = hour ? 23 : 6;
    c.fillStyle = shadow;
    c.fillRect(-w/2-1,-116,w+2,h+2);
    c.fillStyle = marks;
    c.fillRect(-w/2,-117,w,h);
    if (hour) {
      c.fillStyle = light ? '#dbc285' : '#a69b81';
      c.fillRect(-w/2,-117,w*.3,h);
    }
    c.rotate(Math.PI/30);
  }
  c.beginPath();
  c.arc(0,0,121,0,2*Math.PI);
  c.strokeStyle=marks;
  c.stroke();
  for (const [a,length,width,colour] of [[-52,65,11,marks],[59,91,7,marks],[141,108,2.4,'#eab163']]) {
    c.save();
    c.rotate(a*Math.PI/180);
    c.fillStyle = colour;
    c.shadowColor = '#0008';
    c.shadowOffsetX = c.shadowOffsetY = 2;
    c.beginPath();
    c.moveTo(-width*.45,14);
    c.lineTo(-width*.52,-length*.68);
    c.lineTo(0,-length);
    c.lineTo(width*.52,-length*.68);
    c.lineTo(width*.45,14);
    c.fill();
    c.restore();
  }
  c.fillStyle=gold?'#fadc98':'#aab4c1';
  c.beginPath();
  c.arc(0,0,6,0,2*Math.PI);
  c.fill();
  const map=new THREE.CanvasTexture(face);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return new THREE.MeshStandardMaterial({map,roughness:.19,metalness:.14});
}

function polish(gold, steel = false) {
  const metal = new THREE.MeshStandardMaterial({
    color: gold ? '#d7a65a' : steel ? '#696e75' : '#c6cbd4', metalness:.72, roughness:.25,
  });
  // Reflection of the long overhead softbox, including in the neutral
  // comparison viewer where there is no environment map.
  metal.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 strip=reflect(-normalize(vViewPosition),normal);
      float glint=1.-smoothstep(.03,.235,abs(strip.y-.36+.32*strip.x));
      outgoingLight+=diffuseColor.rgb*(.052+.56*glint*(.7+.3*strip.z));
      outgoingLight+=vec3(.58,.62,.68)*pow(max(0.,strip.x),27.);
      #include <opaque_fragment>
    `);
  };
  return metal;
}

function band(radius, width, start=0, span=Math.PI*2, count=52) {
  const curve = [[radius-.002,-.5],[radius-.0005,-.5],[radius,-.41],
    [radius+.0002,.39],[radius-.00013,.5],[radius-.002,.5]];
  const shape = curve.map(([r,u])=>new THREE.Vector2(r,u*width));
  return new THREE.LatheGeometry(shape,count,start,span).scale(1,1,.758);
}

function mount(parent,shape,finish,name) {
  const mesh = new THREE.Mesh(shape,finish);
  mesh.name=name;
  mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}

export function wristWear(radius, look) {
  const person = look.portrait || look.model;
  const fine = look.top==='blazer'||look.top==='dress';
  const linked = person==='barbara';
  const gold = person==='daymond'||person==='lori';
  const sport = person==='mark';
  const polished=polish(gold,sport);
  const wrist=new THREE.Group();
  // The wider cases need a few more millimetres beyond the shirt cuff.
  wrist.position.set(-.00072,fine ? .006 : .0057,.00035);
  radius.add(wrist);
  if (person==='lori') {
    // A slim double bangle with alternating satin and bright settings.
    const pieces=[band(.027,.0023).translate(0,.0027,0),band(.0264,.0018).translate(0,-.0025,0)];
    const stones=[];
    for (let i=0;i<14;i++) {
      const a=i*Math.PI/7;
      const x=.0265*Math.sin(a),z=.0202*Math.cos(a);
      pieces.push(new THREE.SphereGeometry(.00252,10,8).scale(1,1.52,1).translate(x,0,z));
      stones.push(new THREE.SphereGeometry(.00176,9,6).translate(x*1.05,0,z*1.065));
    }
    mount(wrist,mergeGeometries(pieces),polished,'Gold bangle');
    mount(wrist,mergeGeometries(stones),new THREE.MeshStandardMaterial({
      color:'#fff1d5',roughness:.18,emissive:'#4b3d29',
    }),'Settings');
    return;
  }
  const r=fine?.0121:sport?.0188:gold?.0182:.0164;
  const width=fine?.0101:sport?.0196:.0163;
  const bandMat=new THREE.MeshStandardMaterial({
    color:linked?'#726e6d':gold?'#42221a':sport?'#1e252f':'#161210',
    metalness:linked?.61:.04,roughness:linked?.3:.52,
  });
  const strap=band(linked?.0268:.0279,width);
  mount(wrist,strap,bandMat,'Wristwatch');
  const parts=[];
  if (linked) {
    const step=Math.PI/16;
    for (let i=0;i<32;i++) {
      parts.push(band(.02765,width,i*step,.908*step,3));
      parts.push(band(.02803,width*.45,(i+.38)*step,.926*step,3));
    }
  } else {
    // The buckle sits on the palm side of the wrist. Follow the band
    // curvature so neither the pin nor the leather keeper can float.
    const stitching=[band(.0293,width+.0029,.61,.134,6)];
    for(const sign of [-1,1]) {
      parts.push(band(.0293,.00155,-.314,.628,12).translate(0,sign*(width+.0015)*.5,0));
      parts.push(new THREE.CylinderGeometry(.001,.001,width+.0025,10)
        .translate(sign*.0088,0,.02084));
    }
    parts.push(new THREE.CylinderGeometry(.00068,.00072,.0104,10)
      .rotateZ(Math.PI*.491).rotateY(-.083).translate(.004,0,.02154));
    const step=Math.PI/30;
    for (const s of [-1,1]) for(let i=0;i<60;i++) {
      stitching.push(band(.0284,.00057,i*step,.64*step,2).translate(0,s*width*.391,0));
    }
    const thread=bandMat.clone();
    thread.color.multiplyScalar(4.8);
    mount(wrist,mergeGeometries(stitching),thread,'Strap stitching');
  }
  for (const s of [-1,1]) {
    for(const edge of [-1,1]) {
      parts.push(new THREE.BoxGeometry(r*.47,.0026,.0034).rotateY(-s*.49)
        .translate(s*r*.951,edge*width*.51,-.0178));
    }
  }
  const casework=[[.51,-.0034],[.94,-.0034],[1,-.0025],[1,.00083],
    [.96,.00122],[1,.00162],[.994,.0028],[.944,.0036],[.867,.0036],[.835,.0031],[.82,.0016]];
  parts.push(new THREE.LatheGeometry(casework.map(([u,v])=>new THREE.Vector2(r*u,v)),56)
    .rotateX(-Math.PI/2).translate(0,0,-.01965));
  parts.push(new THREE.CylinderGeometry(.002,.002,.0025,16).translate(0,-r,-.01975));
  mount(wrist,mergeGeometries(parts),polished,'Watch case');
  mount(wrist,new THREE.CircleGeometry(r*.86,56).rotateZ(-Math.PI/2).rotateY(Math.PI)
    .translate(0,0,-.02229),enamel(linked||person==='kevin',gold,sport),'Crystal');
}

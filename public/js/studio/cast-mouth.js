import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gaussian, section } from './cast-shape.js';
import { portraits } from './cast-landmarks.js';

const {smoothstep:ramp} = THREE.MathUtils;
const square = x => x*x;

// A shadow from the photographed lip cannot follow a new vowel. Sample
// both edges of the animated mouth and project the opening into the mouth
// in head space. The five rays stay attached in profile and at every LOD.
function dentalLight(skin,unit,span,start,width) {
  const tooth = new THREE.MeshBasicMaterial({color:0xf8ede0,vertexColors:true,side:THREE.DoubleSide});
  const samples = Array.from({length:5},(_,i)=>{
    const x = (i-2)*span*.449*unit;
    const points=skin.geometry.attributes.position;
    let index=start;
    while(points.getX(index)>x) --index;
    while(points.getX(index+1)<x) ++index;
    return Math.abs(points.getX(index)-x)<Math.abs(points.getX(index+1)-x)?index:index+1;
  });
  const edge = samples.map(()=>new THREE.Vector3());
  const point = new THREE.Vector3();
  const shift = new THREE.Vector2();
  tooth.onBeforeCompile = shader=>{
    shader.uniforms.lipEdge={value:edge};
    shader.uniforms.jawShift={value:shift};
    shader.vertexShader = `
      attribute float mandibular;
      varying vec2 enamelPosition;
      varying float throughCheek;
      uniform vec2 jawShift;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      enamelPosition=(position.xy+mandibular*jawShift)*1000.;
      vec3 view=normalize(-(modelViewMatrix*vec4(position,1.)).xyz);
      throughCheek=smoothstep(.03,.73,abs(dot(view,normalize(normalMatrix[2]))));
    `);
    shader.fragmentShader=`
      uniform vec3 lipEdge[5];
      varying vec2 enamelPosition;
      varying float throughCheek;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 limits=lipEdge[0].yz;
      for(int i=1;i<5;i++) {
        float stepWidth=max(.1,lipEdge[i].x-lipEdge[i-1].x);
        limits=mix(limits,lipEdge[i].yz,clamp((enamelPosition.x-lipEdge[i-1].x)/stepWidth,0.,1.));
      }
      float opening=limits.x-limits.y;
      float underLip=limits.x-enamelPosition.y;
      float bounce=enamelPosition.y-limits.y;
      float key=smoothstep(-1.33,4.31,underLip)*(.53+.47*smoothstep(-.5,2.7,bounce));
      float light=smoothstep(-.1,5.6,opening);
      float returnLight=.49+.51*throughCheek;
      diffuseColor.rgb*=mix(vec3(.11,.062,.061),vec3(1.06,1.07,1.09),(.12+.88*key)*light*returnLight);
    `);
  };
  function update(lower) {
    shift.copy(lower.position);
    // Both lip loops follow the skull. Sample before the neck bones bind.
    const vertex=THREE.Mesh.prototype.getVertexPosition;
    for(let i=0;i<samples.length;i++) {
      vertex.call(skin,samples[i],point);
      const {x,y}=point;
      vertex.call(skin,samples[i]+width,point);
      edge[i].set(.5*(x+point.x),y,point.y).multiplyScalar(1000);
    }
  }
  return {tooth,update};
}

export function oralCavity(p, parent, skin, surface) {
  const unit = p.mm/1000;
  const seam = p.lips[3][4], span = (p.lips[1]+p.lips[2])*.5;
  const [left,right,front,side] = section(p.sections,seam);
  // Dental midline is fixed to the maxilla. The lower teeth and tongue
  // descend with the mandible. Recess both arches behind the lip contact.
  const arch = x => front + 4 - (front-side)*(1-Math.sqrt(1-square(x/(x<0?left:right)))) - 10*square(x/span);
  // Join the actual inner lip vertices all the way to the throat, so an
  // oblique camera cannot see through the far corner of the mouth.
  const lining = new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.DoubleSide});
  const {row,width,center} = skin.userData.lip;
  const g = skin.geometry;
  const start = row*width+center;
  const cols = Math.ceil(span / left * center) + 4;
  const point = (attr,index,v) => new THREE.Vector3().fromBufferAttribute(attr,index)
    .lerp(new THREE.Vector3().fromBufferAttribute(attr,index+width),v);
  const rows=32;
  const throat = surface(p,lining,'Oral cavity',2*cols,rows,(i,j)=>{
    const vertex = start-cols+i;
    const v = j/rows;
    // Roll inward over a few millimetres of tissue. Use the same fraction
    // for every target so both ends stay sealed on a closed consonant.
    const edge = Math.min(v,1-v);
    const fraction = v + .072*(1-2*v)*(1-Math.exp(-edge*33))*gaussian(edge,.128);
    const pos = point(g.attributes.position,vertex,fraction);
    const depth = Math.sin(v*Math.PI);
    const centre = (pos.x/unit - p.lips[0])/span;
    // The tongue rises from the floor of the mouth. Blending it into
    // the lining lets it follow both the jaw hinge and the lip corners.
    const tongue = gaussian(v-.668,.158)*gaussian(centre,.62);
    const groove = 1-.31*gaussian(centre,.091);
    const recess = 1-.76*ramp(Math.abs(centre),.62,1);
    // A rolled inner rim turns into the cheek before the back molars.
    const z = pos.z/unit-.04-recess*(42*depth**1.45-13*tongue*groove);
    return {x:pos.x/unit,y:p.eyeLine+(.011-pos.y)/unit,z,
      motion:g.morphAttributes.position.map(attr=>{
        const d = point(attr,vertex,fraction);
        return [d.x/unit,-d.y/unit,d.z/unit];
      })};
  },true);
  const colors=throat.geometry.attributes.color;
  const rim=new THREE.Color(p===portraits.daymond?0x743a31:p===portraits.barbara?0x953c48:0xa45752);
  const deep=new THREE.Color(0x1c0d0f), tongueTone=new THREE.Color(0x7b4644);
  const shade=new THREE.Color();
  for(let j=0;j<=rows;j++) for(let i=0;i<=2*cols;i++){
    const idx=j*(2*cols+1)+i;
    const v=j/rows, edge=Math.min(v,1-v);
    const u=(throat.geometry.attributes.position.getX(idx)/unit-p.lips[0])/span;
    const groove=1-.42*gaussian(u,.08);
    const tongue=gaussian(v-.69+.062*u*u,.133)*gaussian(u,.54);
    const glint=gaussian(v-.934,.024)*gaussian(u,.69);
    shade.copy(deep).lerp(tongueTone,.58*groove*tongue)
      .lerp(rim,(v<.5?.46:.67)*gaussian(edge,.091))
      .multiplyScalar(1-.8*ramp(Math.abs(u),.42,1));
    colors.setXYZ(idx,shade.r+.038*glint,shade.g+.021*glint,shade.b+.021*glint);
  }
  throat.morphTargetInfluences=skin.morphTargetInfluences;
  parent.add(throat);

  const {tooth:enamel,update:shadeTeeth}=dentalLight(skin,unit,span,start,width);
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
        const tooth = surface(p,enamel,'Enamel',10,11,(i,j)=>{
          const u=i/5-1,v=bottom ? 1-j/11 : j/11;
          const roll = ramp(v,.72,1);
          const x=centre+.522*w*u*(1-.109*roll-.07*(1-v)**3);
          const bevel=(index===2 ? 2.36*u*u : (.81+.46*index)*u**4)+.32*Math.sin(u*1.4+index);
          const y=edge+(bottom?1:-1)*(14*(1-Math.min(1,v*1.192))+bevel+.47*roll+.54*turn*u);
          const z=arch(x)-5.84-1.36*u*u-3.6*roll**2-(bottom?5.5:0)+turn*u-.79*(1-v)**2;
          const occlusion=Math.max(.052,1-1.1*square(x/span));
          const glint = gaussian(u+.34+.37*turn,.31)*gaussian(v-.61,.165);
          const cheek=1-ramp(Math.abs(x)/span,.39,.97);
          const light=(bottom?.276:.521)*(.36+.64*ramp(v,.065,.69))*
            (1-.29*u*u-.24*u**6-.48*roll**2+.19*glint+.055*turn)*occlusion*(.4+.6*cheek);
          return {x,y,z,light};
        });
        pieces.push(tooth.geometry);
      }
    }
    const geometry=mergeGeometries(pieces);
    const jaw=new Float32Array(geometry.attributes.position.count).fill(Number(bottom));
    geometry.setAttribute('mandibular',new THREE.BufferAttribute(jaw,1));
    const mesh=new THREE.Mesh(geometry,enamel);
    mesh.name=bottom?'Mandibular arch':'Maxillary arch';
    parent.add(mesh);
    return mesh;
  };
  const teeth=buildArch(false),lower=buildArch(true);
  const ivory = enamel.color.clone();
  return (open,smile,round)=>{
    // The overhanging lip casts a shadow into the dental arch.
    enamel.color.copy(ivory).multiplyScalar((1-.82*round)*(1+.39*smile));
    teeth.visible = open+.1*smile>.033;
    lower.visible = open>.152;
    lower.position.y = -p.lips[6]*unit*open*(.429+.32*round);
    lower.position.x = p.speech.slide*unit*open;
    lower.position.z = -6*unit*open;
    if(teeth.visible || lower.visible) shadeTeeth(lower);
  };
}

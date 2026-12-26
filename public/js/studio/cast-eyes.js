import * as THREE from 'three';
import { atlasHeight, atlasWidth, canthus, eyeTilt, globe, targets } from './cast-shape.js';
import { portraits } from './cast-landmarks.js';
import { addDistantCut, strandSamples } from './detail.js';

const {clamp,lerp,smoothstep:ramp}=THREE.MathUtils;

// Reflect the actual key and fill in the tear film. Work in the face's
// coordinate system so that turning the camera also moves the reflections.
const vertexShader=/* glsl */ `
  #include <common>
  #include <lights_pars_begin>
  varying vec2 local;
  varying vec3 keyHalf,fillHalf,eyeView;
  void main(){
    local=uv;
    vec4 mv=modelViewMatrix*vec4(position,1.);
    vec3 V=normalize(-mv.xyz);
    vec3 key=normalize(vec3(-.45,.54,.71)), fill=normalize(vec3(.6,.26,.68));
    #if NUM_DIR_LIGHTS > 0
      key=directionalLights[0].direction;
      #if NUM_DIR_LIGHTS > 1
        fill=directionalLights[1].direction;
      #endif
    #elif NUM_SPOT_LIGHTS > 1
      // At the founder mark the panel key is behind the face.
      key=normalize(spotLights[0].position-mv.xyz);
      fill=normalize(spotLights[1].position-mv.xyz);
      if(dot(key,normalMatrix[2])<dot(fill,normalMatrix[2])) {
        vec3 tmp=key;
        key=fill;
        fill=tmp;
      }
      #if NUM_SPOT_LIGHTS > 2
        vec3 bounce=normalize(spotLights[2].position-mv.xyz);
        if(dot(bounce,normalMatrix[2])>dot(fill,normalMatrix[2])) fill=bounce;
      #endif
    #endif
    keyHalf=normalize((V+key)*mat3(modelViewMatrix));
    fillHalf=normalize((V+fill)*mat3(modelViewMatrix));
    eyeView=normalize(V*mat3(modelViewMatrix));
    gl_Position=projectionMatrix*mv;
  }`;

const fragmentShader=/* glsl */ `
  varying vec2 local;
  varying vec3 keyHalf,fillHalf,eyeView;
  uniform vec3 iris;
  uniform float radius,side,tilt,blink,ambient;
  uniform sampler2D source;
  uniform vec2 centre,pixel,sight,lids,span;
  float spot(vec2 p,float variance){return exp(-dot(p,p)/variance);}
  float reflection(vec3 h,vec2 lens,float variance,float blur){
    vec2 d=lens-h.xy*vec2(15.,-15.);
    return spot(d,variance+blur)*variance/(variance+blur)*smoothstep(.18,.57,h.z);
  }
  void main(){
    float u=clamp(local.x*side/(local.x*side>0.?span.x:span.y),-1.,1.);
    float lidArc=2.05*u*u+tilt*u;
    float top=lidArc-lids.x*pow(1.-u*u,.83)*(1.-.15*u);
    float bottom=lidArc+lids.y*pow(1.-u*u,.79)*(1.+.13*u);
    float height=bottom-top;
    top+=.79*blink*height;
    bottom-=.21*blink*height;

    // Trace from the curved tear film to the recessed iris. Differentiate
    // the dome in globe() in atlas units, with a downward image Y axis.
    // Keep the lids, corners and catchlights on the outer surface.
    vec2 lens=local-.57*sight;
    vec3 observer=normalize(eyeView);
    float dome=spot(lens,127.69);
    vec2 slope=local/35.5+vec2(side*.247,0.)+.04856*lens*dome;
    vec3 normal=normalize(vec3(slope.x,-slope.y,1.));
    vec3 ray=refract(-observer,normal,1./1.376);
    float chamber=.89+2.65*dome;
    vec2 q=local-sight+vec2(ray.x,-ray.y)*chamber/max(.51,-ray.z);
    // The measured radii already include the frontal magnification.
    q+=slope*(.264*chamber);
    vec2 d=q/radius;
    d*=1.+.034*abs(sight)/radius;
    float r=length(d);
    float a=atan(d.y,d.x+.0001);
    float edge=clamp(fwidth(r)*.7,.035,.39);
    float fine=1.-smoothstep(.65,2.1,fwidth(a)*16.);
    float fibres=.12*cos(a*13.+r*5.)+.09*sin(a*21.-r*4.)
      +(.16*sin(a*52.+r*2.)+.128*sin(a*33.+r*6.)+.15*cos(a*87.-r*8.))*fine;
    vec3 colour=iris*(.73+fibres+.34*d.y);
    vec3 sampleIris=texture2D(source,centre+pixel*q,-.4).rgb;
    // Omit the two white reflections in the neutral photography.
    float inside=smoothstep(-lids.x,-lids.x+2.,q.y)*(1.-smoothstep(lids.y-2.,lids.y,q.y));
    float clean=1.-smoothstep(.12,.36,max(sampleIris.r,sampleIris.b));
    colour=mix(colour,sampleIris,.52*inside*clean*(1.-smoothstep(.76,.91,r)));
    colour*=1.-.85*smoothstep(.71,1.02,r);
    float collar=.45+.037*sin(a*12.)+.04*fibres;
    colour=mix(vec3(.004,.0027,.0025),colour,smoothstep(.35-edge,collar+.09+edge,r));

    // The temporal corners recede into the socket. A warmer, slightly
    // translucent nasal corner sits between the sclera and the caruncle.
    float corner=smoothstep(.34,.96,abs(u));
    vec3 white=mix(vec3(.475,.433,.412),vec3(.229,.118,.106),corner);
    float above=smoothstep(-.65,7.8,local.y-top);
    float below=smoothstep(-.56,4.5,bottom-local.y);
    float occlusion=(.25+.74*above)*(.62+.38*below);
    // The receding sclera picks up less light near the temporal corner.
    // Trace a few faint vessels away from it in the fixed lid frame.
    float incidence=clamp(dot(normal,observer),0.,1.);
    float network=0.;
    for(int i=0;i<3;i++){
      float root=float(i)*4.3-2.97+side;
      float path=root*(1.23-abs(u)*.37)+.78*sin(8.*u+root)+.32*cos(26.*u+root);
      network+=spot(vec2(local.y-path,0.),.098);
    }
    white*=occlusion*(1.-.24*corner)*(.61+.39*incidence)*ambient;
    white*=1.-vec3(.024,.158,.171)*network*smoothstep(.37,.83,abs(u))
      *(1.-smoothstep(.53,1.31,fwidth(local.y)));
    vec3 col=mix(colour*(.51+.64*above),white,smoothstep(.921-edge,1.061+edge,r));
    float inner=smoothstep(.64,.88,-u);
    col=mix(col,texture2D(source,centre+pixel*local).rgb,.74*inner+.49*smoothstep(.67,1.,u));

    // Keep the angular size and energy of each softbox as the shot widens.
    vec2 pixelSize=fwidth(local);
    float blur=min(62.,.087*dot(pixelSize,pixelSize));
    col+=vec3(.57,.56,.55)*reflection(keyHalf,lens,1.75,blur);
    col+=vec3(.18,.22,.29)*reflection(fillHalf,lens,.88,blur);
    col+=vec3(.034,.038,.049)*reflection(keyHalf,lens,29.,blur);
    float film=pow(1.-incidence,3.)*above*below;
    col+=vec3(.087,.112,.136)*film*(1.-corner);
    float wet=spot(vec2(.084*local.x,bottom-local.y-.66),.52+blur);
    col+=vec3(.17,.15,.14)*wet*.52/(.52+blur);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function eyePair(p,parent,atlas,skin,row,surface) {
  const unit=p.mm/1000;
  const pixel=p.study ? new THREE.Vector2(2.25/1254,-2.25/1254) :
    new THREE.Vector2(1/atlasWidth,-1/atlasHeight);
  const caps=p.eyes.map(([cx,cy,outer,inner,above,below,radius],i)=>{
    const [refX,refY]=(p.guide||p).eyes[i];
    const mat=new THREE.ShaderMaterial({
      lights:true,vertexShader,fragmentShader,
      uniforms:{
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
        iris:{value:new THREE.Color(p.iris)}, radius:{value:radius},
        ambient:{value:p.study ? clamp(.64+.25*p.skinTint[1],.69,.95) : 1},
        source:{value:atlas}, pixel:{value:pixel}, side:{value:Math.sign(cx)},
        tilt:{value:eyeTilt(p)},
        centre:{value:new THREE.Vector2((p.center+refX)*pixel.x,1+refY*pixel.y)},
        sight:{value:new THREE.Vector2()}, lids:{value:new THREE.Vector2(above,below)},
        span:{value:new THREE.Vector2(outer,inner)}, blink:{value:0},
      },
    });
    const cap=surface(p,mat,'Cornea',40,20,(i,j)=>{
      const dx=(i/20-1)*31, dy=(j/10-1)*17;
      const z=globe(p,cx,dx,dy)-ramp(Math.abs(dx),18,31)*7-ramp(Math.abs(dy),10,17)*9;
      return {x:cx+dx,y:cy+dy,z};
    });
    const {position,uv}=cap.geometry.attributes;
    for(let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)/unit-cx,(.011-position.getY(i))/unit+p.eyeLine-cy);
    parent.add(cap);
    return mat.uniforms;
  });
  lidSkin(p,skin,row,pixel);
  parent.add(lidMargins(p,skin,row));
  return (yaw,pitch)=>{
    for(const {sight,side,blink} of caps) {
      sight.value.set(clamp(yaw*24,-8,8)-side.value*.29,clamp(-pitch*23,-5,5)+.79);
      blink.value=skin.morphTargetInfluences[4];
    }
  };
}

// During a blink the upper lid reveals skin that is folded away in the
// guide. Pull a clean swatch from the inner lid so the photographed lashes
// don't stretch across it as the real lash roots move downwards.
function lidSkin(p,skin,row,pixel) {
  const unit=p.mm*.001;
  const {width,center}=skin.userData.lip;
  const pos=skin.geometry.attributes.position;
  const chart=new THREE.BufferAttribute(new Float32Array(pos.count*3),3);
  for(let j=row-10;j<=row;j++) for(let i=0;i<=2*center;i++) {
    const k=j*width+i;
    const x=pos.getX(k)/unit, y=p.eyeLine+(.011-pos.getY(k))/unit;
    const {eye:[cx,,outer,inner],top}=canthus(p,x);
    const u=(x-cx)*Math.sign(cx);
    const distance=top-y;
    const weight=ramp(u,-inner-2,-inner+10)*(1-ramp(u,outer-7,outer+4))
      *(1-ramp(distance,8,17))*(j===row?.26:1);
    const [refX,refY]=(p.guide||p).eyes[Number(cx>0)];
    const s=p.center+refX+Math.sign(cx)*(.38*u-12);
    chart.setXYZ(k,s*pixel.x,1+(refY-15-.48*distance)*pixel.y,weight);
  }
  skin.geometry.setAttribute('lidChart',chart);
}
// The lashes grow out of the actual split edge. Interpolate all expression
// targets from its neighbouring vertices, adding a downward sweep on closure.
// One draw per face, with only the moist rim retained in a wide shot.
function lidMargins(p,skin,row) {
  const unit=p.mm*.001;
  const {width,center}=skin.userData.lip;
  const position=skin.geometry.attributes.position;
  const poses=skin.geometry.morphAttributes.position;
  const points=[], colours=[], triangles=[], motion=poses.map(()=>[]);
  const closed=targets.indexOf('blink');
  const long=p===portraits.lori || p===portraits.barbara || p.lashes;
  let seed=Math.floor(p.center*173);
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const at=(source,a,t,axis)=>lerp(source.array[a*3+axis],source.array[(a+1)*3+axis],t);
  function vertex({a,t},x,y,z,rgb,alpha,down=0,back=0) {
    points.push(at(position,a,t,0)+x*unit,at(position,a,t,1)+y*unit,at(position,a,t,2)+z*unit);
    colours.push(...rgb,alpha);
    for(let m=0;m<poses.length;m++) {
      const v=poses[m];
      motion[m].push(at(v,a,t,0),at(v,a,t,1)-(m===closed?down*unit:0),at(v,a,t,2)-(m===closed?back*unit:0));
    }
  }
  function join() {
    const b=points.length/3-4;
    triangles.push(b,b+1,b+2,b+2,b+1,b+3);
  }
  // Traverse from the nose outward on each side.
  const edges=[];
  for(const [cx,,outer,inner] of p.eyes) for(const upper of [true,false]) {
    const side=Math.sign(cx);
    const start=(row+Number(!upper))*width+center;
    const sample=f=>{
      const x=(cx+side*lerp(-inner,outer,f))*unit;
      let a=start;
      while(side*(position.getX(a+side)-x)<0) a+=side;
      if(side<0) --a;
      return {a,t:(x-position.getX(a))/(position.getX(a+1)-position.getX(a))};
    };
    edges.push({sample,side,upper});
    const blush=p===portraits.daymond ? [.276,.088,.053] : [.50,.238,.197];
    for(let i=0;i<=40;i++) {
      const f=i/40, root=sample(f);
      const weight=ramp(f,0,.17)*(1-ramp(f,.94,1));
      vertex(root,0,0,.18,upper?[.022,.008,.006]:blush,.84*weight);
      vertex(root,0,(upper?-.58:.53)*weight,-2.45,upper?[.012,.004,.002]:[.26,.075,.06],weight);
      if(i) join();
    }
  }
  const far=triangles.slice();
  for(const {sample,side,upper} of edges) {
    const count=upper ? long?76:55 : long?31:20;
    for(let i=0;i<count;i++) {
      const f=.115+.857*(i+random()*.74)/count;
      const root=sample(f);
      const density=Math.sin(Math.PI*f)**.58;
      const length=(upper?(long?11.8:7.6):4.5)*(.59+.55*random())*(.44+.62*density);
      const sweep=side*(.87*f-.24+.32*(random()-.5));
      const curl=(upper?1:-1)*(.46+random()*.39);
      const opacity=(long?.89:.64)*(upper?1:.67)*(.59+random()*.4);
      const brown=(long?.009:.026)*(.57+random());
      const tint=[brown,brown*.57,brown*.35];
      for(let k=0;k<5;k++) {
        const t=k/4, d=length*t;
        const w=(upper&&long?.292:.224)*(1-.95*t);
        const x=d*sweep, y=curl*d*(t-.18), z=.22+d*(1-.25*t);
        for(const s of [-1,1]) {
          vertex(root,x+s*w,y,z,tint,opacity*(1-.66*t*t),upper?d*(.57+.61*t):0,upper?d*t*.27:0);
        }
        if(k) join();
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,4));
  geometry.setIndex(triangles);
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=motion.map((points,i)=>{
    const attr=new THREE.Float32BufferAttribute(points,3);
    attr.name=targets[i];
    return attr;
  });
  addDistantCut(geometry,far);
  const material=new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,vertexColors:true,forceSinglePass:true,
  });
  material.onBeforeCompile=strandSamples;
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Lid margins and lashes';
  mesh.morphTargetInfluences=skin.morphTargetInfluences;
  return mesh;
}

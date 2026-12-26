// The colour at the part comes from the same atlas as the skin. The back
// uses its own comb direction, so it never samples a neighbouring portrait.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addDistantCut, strandSamples } from './detail.js';
import { beardDensity, frontAngle } from './cast-shape.js';
const {lerp, smoothstep: ramp} = THREE.MathUtils;
const tau = Math.PI*2;

// A continuous chart along the comb direction keeps fine highlights attached
// to a lock as it bends. Fade out each spatial frequency before it aliases.
function groomMaterial(map,name,p) {
  const swatch={
    barbara:[0x4b3725,0xb49471,0xefdbba],
    lori:[0x49301f,0xb19470,0xe8cda4],
    mark:[0x160f0c,0x392b25,0x705948],
  }[name] || [0x170e09,0x39251e,0x745640];
  const material = new THREE.MeshPhongMaterial({
    map,vertexColors:true,side:THREE.DoubleSide,specular:0x090706,shininess:19,
    alphaTest:.26,alphaToCoverage:true,
  });
  material.userData.hair=true;
  if(name==='mark') material.defines={...material.defines,SILVER_TEMPLES:1};
  if(p.style==='buzz') material.defines={...material.defines,CLIPPED_HAIR:1};
  material.onBeforeCompile=shader=>{
    strandSamples(shader);
    shader.uniforms.dye={value:swatch.map(hex=>new THREE.Color(hex))};
    // Sample the same skin as the temporal plane, compensating for the
    // colour already applied to the hair. Each short strand tapers into it.
    const scale=p.study ? 1254/2.25 : 0;
    shader.uniforms.hairlineSkin={value:new THREE.Vector2(p.center/(scale||1488),
      1-(p.study?135:name==='barbara'?156:117)/(scale||510))};
    shader.uniforms.below={value:new THREE.Vector3(...(p.study?
      p.skinTint.map((c,i)=>c/p.hairTint[i]):[1,1,1]))};
    shader.vertexShader = `
      attribute vec3 patchUv;
      attribute vec4 comb;
      centroid varying vec3 chart;
      centroid varying vec4 lock;
      #ifdef SILVER_TEMPLES
        varying float temple;
      #endif
      centroid varying vec3 capNormal;
      centroid varying vec3 viewPoint;
    `+shader.vertexShader
      .replace('#include <defaultnormal_vertex>',`#include <defaultnormal_vertex>
        capNormal=transformedNormal; chart=patchUv; lock=comb;
        #ifdef SILVER_TEMPLES
          vec2 atEar=(position.yz-vec2(.023,.012))/vec2(.046,.065);
          temple=exp(-dot(atEar,atEar))*smoothstep(.035,.067,abs(position.x));
        #endif
      `)
      .replace('#include <project_vertex>',`#include <project_vertex>
        viewPoint=mvPosition.xyz;`);
    shader.fragmentShader=`
      uniform vec3 dye[3];
      uniform vec2 hairlineSkin;
      uniform vec3 below;
      centroid varying vec3 chart;
      centroid varying vec4 lock;
      #ifdef SILVER_TEMPLES
        varying float temple;
      #endif
      centroid varying vec3 capNormal;
      centroid varying vec3 viewPoint;
      float root(float a) {return fract(sin(mod(a,1073.)*19.07)*15261.267);}
      float band(float a) {
        float f=fract(a), i=floor(a);
        float n=mix(root(i),root(i+1.),smoothstep(.13,.87,f));
        return (n-.5)*(1.-smoothstep(.29,1.23,fwidth(a)));
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 n=normalize(capNormal);
      vec3 keyDirection=normalize(vec3(-.42,.66,.72));
      #if NUM_DIR_LIGHTS > 0
        keyDirection=directionalLights[0].direction;
      #elif NUM_SPOT_LIGHTS > 1
        vec3 k=normalize(spotLights[0].position-viewPoint);
        vec3 b=normalize(spotLights[1].position-viewPoint);
        keyDirection=normalize(mix(k,b,smoothstep(-.07,.13,b.z-k.z)));
      #endif
      float depth=.84+.24*max(0.,dot(n,keyDirection));
      float f=lock.x+2.12*sin(.021*lock.y+.058*lock.x)+.76*sin(.058*lock.y+.178*lock.x);
      f+=.86*sin(.035*lock.y-.23*f)+.43*sin(.041*lock.y+.73*f);
      float bunch=band(.077*f)+.75*band(.159*f+4.);
      float thread=band(.53*f+.7)+.76*band(.81*f+15.)+.64*band(1.43*f);
      float crossComb=band(.187*f+.032*lock.y+11.)+.8*band(.28*f-.017*lock.y);
      float dyeMix=clamp(.406+.184*bunch+.305*thread+.175*crossComb,.01,.95);
      vec3 strand=mix(dye[0],dye[1],smoothstep(.05,.55,dyeMix));
      strand=mix(strand,dye[2],smoothstep(.52,1.07,dyeMix));
      vec3 source=mix(texture2D(map,vMapUv).rgb,texture2D(map,chart.xy).rgb,chart.z);
      vec3 base=mix(source,strand,lock.z);
      #ifdef SILVER_TEMPLES
        // Narrow, uneven wisps of grey follow the comb over the ears.
        // Preserve the local average when the strands become subpixel.
        float ash=smoothstep(.16,.66,thread+.43*crossComb+.31*bunch);
        base=mix(base,vec3(.38,.35,.338),temple*(.166+.68*ash));
      #endif
      vec2 grad=vec2(dFdx(lock.x),dFdy(lock.x));
      vec3 tangent=dFdy(viewPoint)*grad.x-dFdx(viewPoint)*grad.y;
      tangent*=inversesqrt(dot(tangent,tangent)+1.e-12);
      // Two lobes along a lock, at different offsets to the cuticle.
      // A back light picks up fine strands as the wearer turns.
      vec3 eye=normalize(-viewPoint);
      vec3 halfKey=normalize(keyDirection+eye);
      float glint=dot(normalize(tangent+.066*n),halfKey);
      vec3 rear=normalize(vec3(.86,.51,-.32));
      float rimDot=dot(normalize(tangent-.137*n),normalize(rear+eye));
      float sheen=pow(max(0.,1.-rimDot*rimDot),28.)*smoothstep(.07,.74,dot(n,rear));
      float shine=pow(max(0.,1.-glint*glint),14.);
      float tone=1.+lock.z*(.34*thread+.26*bunch+.14*crossComb);
      float lightRake=pow(max(0.,dot(n,normalize(vec3(.5,.48,.67)))),5.);
      vec3 fibres=depth*base*tone + lock.z*shine*(.018+.022*thread+.009*bunch)*vec3(1.,.91,.84)
        + lightRake*vec3(.022,.018,.014)*(.4+.5*bunch+.32*thread);
      float combMask=clamp(.63+thread*.59+.37*bunch,.12,1.25);
      fibres+=combMask*(.37+.63*lock.z)*(
        vec3(.081,.058,.034)*sheen+vec3(.026,.025,.026)*shine*depth);
      float tip=clamp(lock.w*(.82+.59*thread+.44*crossComb+.34*bunch),0.,1.);
      vec2 pore=vec2(.012*sin(.038*f),.012*cos(.032*lock.y+.025*f));
      vec3 scalp=texture2D(map,hairlineSkin+pore).rgb*below*(.32+.18*max(0.,n.z));
      #ifdef CLIPPED_HAIR
        // A short cut shows skin between the clipped ends. The grain
        // lives in the comb chart and fades to its mean at a distance.
        vec2 follicle=vec2(f+.19*lock.y,lock.y)*.87;
        float detail=1.-smoothstep(.63,1.82,length(fwidth(follicle)));
        float stubble=(root(dot(floor(follicle),vec2(1.,71.)))-.5)*detail;
        vec3 fade=mix(dye[0],dye[1],.34+.42*thread);
        fibres=mix(fade,scalp,clamp(.18+.71*lock.w+.63*stubble,0.,1.))*(.67+.26*depth+.16*n.z);
        tip=smoothstep(.64,1.24,lock.w+.24*stubble);
      #endif
      diffuseColor.rgb*=mix(fibres,scalp,tip*.78);
      diffuseColor.a*=1.-tip;
    `).replace('#include <opaque_fragment>',`
      vec3 directHair=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.0001));
      vec3 bounceHair=reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.0001));
      vec3 softKey=vec3(.39,.354,.34)+.53*bounceHair+.96*directHair/(1.+.6*directHair);
      outgoingLight=diffuseColor.rgb*softKey+reflectedLight.directSpecular*.48;
      #include <opaque_fragment>
    `);
  };
  return material;
}

const hairlines = {
  mark: [[0,52],[.35,53],[.58,54],[.85,65],[1.012,89],[1.071,122],[1.173,158],
    [1.241,186],[1.253,226],[1.34,239],[1.43,235],[1.57,209],[1.75,195],
    [1.92,215],[2.12,290],[2.43,326],[2.8,334],[3.15,337]],
  barbara: [[0,108],[.51,128],[.79,155],[1,193],[1.13,228],[1.48,211],[1.73,237],[2.22,320],[2.86,344],[3.15,347]],
  lori: [[0,65],[.35,79],[.62,115],[.84,164],[1.27,274],[1.63,324],[2.47,346],[3.15,370]],
  kevin: [[0,85],[1.18,128],[1.33,218],[1.53,202],[1.78,216],[2,265],[2.54,288],[3.15,305]],
};
const waved=[[0,88],[.42,94],[.77,114],[1.03,136],[1.13,153],[1.22,191],
  [1.25,247],[1.37,257],[1.48,239],[1.70,213],[1.87,222],[2.04,284],
  [2.13,332],[2.32,365],[2.59,376],[2.88,391],[3.15,389]];
const cropped=[[0,79],[.38,83],[.62,96],[.87,123],[1.05,162],[1.14,206],
  [1.19,229],[1.26,232],[1.39,208],[1.57,212],[1.75,238],[1.99,294],
  [2.19,315],[2.42,323],[2.76,322],[2.95,328],[3.15,325]];

// The rear of the skull turns into the neck much sooner than the face
// turns under the chin. Interpolate its actual rear grid and bone weights
// instead of extending a circular cap downward into empty space.
function napeGuide(p,{lip:{center,width},rows,points,weights,colors},line,grey) {
  const rear=width-1-2*center;
  const unit=p.mm*.001;
  function column(i,h) {
    let lo=0,hi=rows;
    while(hi>lo+1) {
      const j=(lo+hi)>>1;
      if(points[(i+j*width)*3+1]>h) lo=j;
      else hi=j;
    }
    const a=i+lo*width,b=a+width;
    const t=(h-points[3*a+1])/(points[3*b+1]-points[3*a+1]||1);
    return [lerp(points[3*a],points[3*b],t)/unit,lerp(points[3*a+2],points[3*b+2],t)/unit,
      lerp(weights[4*a+1],weights[4*b+1],t)];
  }
  // Diffuse contact at the edge of the cut between the individual hairs.
  for(let i=0;i<rear;i++) {
    const a=Math.PI*(.5+i/rear);
    const angle=a>Math.PI ? tau-a : a;
    const end=line(angle);
    for(let j=0;j<rows;j++){
      const b=3*(2*center+i+width*j);
      const y=p.eyeLine+(.011-points[b+1])/unit;
      const tone=(grey?.052:.27)*ramp(y,end-104,end-23)*(1-ramp(y,end-21,end+21));
      for(let k=0;k<3;k++) colors[b+k]*=1-tone;
    }
  }
  return (angle,y)=>{
    const a=angle<0?angle+tau:angle;
    const i=2*center+rear*(a/Math.PI-.5),lo=Math.floor(i);
    const h=.011+(p.eyeLine-y)*unit;
    const left=column(lo,h),right=column(lo+1,h);
    return left.map((v,k)=>lerp(v,right[k],i-lo));
  };
}

// Invert the shoulder guide around the part. Both the cap and its loose
// layer must evaluate the same strand at a crossing. Blending unrelated
// phases there produces short crosswise bands as the part widens.
const partAt = y => .205+.79*ramp(y,31,216);
// Scattered follicles soften the cast shadow of the hair over the brow.
// Use the same angular stations as the skull so the edge follows a turn.
function hairlineShade(p,shape,edge) {
  const {lip:{center,width},points,colors,jawRow}=shape;
  for(let i=0;i<=center*2;i++) {
    const a=frontAngle(i/center-1);
    const temple=ramp(Math.abs(a),.47,1.36);
    const end=edge(Math.abs(a))+2.7*Math.sin(a*32)+1.26*Math.cos(a*82);
    for(let j=0;j<=jawRow;j++) {
      const b=3*(i+width*j);
      const y=p.eyeLine+(.011-points[b+1])*1000/p.mm;
      if(y>end+32) break;
      const occlusion=1-ramp(y,end-7,end+10+4*temple);
      for(let k=0;k<3;k++) colors[b+k]*=1-occlusion*(.85-.35*temple);
    }
  }
}

function partComb(a,y) {
  const f=Math.abs(a), part=partAt(y);
  const phase=f<part ? 107*f/part : f<1.70 ? 107+142*(f-part)/(1.70-part)
    : lerp(249,Math.PI*136,(f-1.70)/(Math.PI-1.70));
  return a<0?tau*136-phase:phase;
}

function scalp(p,name,sample,surface,mat,shape) {
  const grey = name==='kevin', pixie = name==='barbara';
  const flowing = name==='lori'||p.style==='long-straight'||p.style==='bob';
  const line = hairlines[name] || (name==='broad' && p.style!=='buzz' ? waved : cropped);
  const short=!grey && !flowing && p.style!=='bun';
  const buzz=p.style==='buzz';
  const swept=name==='mark'||(name==='broad'&&!buzz);
  const wave=name==='broad' && p.style==='short';
  if(swept) hairlineShade(p,shape,f=>sample(line,f)[0]);
  const start = grey ? 1.34 : 0;
  const top = grey ? 89 : p.sections[0][0]+.02;
  const guide=flowing ? null : napeGuide(p,shape,f=>sample(line,f)[0],grey);
  function at(a,t,rootAngle=a) {
    if(a>Math.PI) a-=tau;
    if(a<-Math.PI) a+=tau;
    const f = Math.abs(a), u = Math.sin(a), c = Math.cos(a);
    const [end] = sample(line,f);
    const ripple = .65*Math.sin(a*89+t*5)+.52*Math.sin(113*a-3*t);
    // A strand keeps the height of its own follicle while sweeping
    // backwards across the slope of a receding hairline.
    const crownAngle=Math.abs(rootAngle);
    const hairTop = grey ? top + 65*(1-ramp(crownAngle,1.26,1.72))
      +76*ramp(crownAngle,1.84,2.96)+6*Math.sin(crownAngle*65) : top;
    const soften=short&&!buzz;
    const fringe=short?(3.2*Math.sin(a*66)+2.3*Math.cos(a*89)+2.9*Math.cos(a*15))*ramp(f,.87,1.23):0;
    const temple=name==='mark'?6*Math.sin((f-.84)*12)*ramp(f,.56,1)*(1-ramp(f,1.13,1.28))
      +2.4*Math.sin(a*11+t*3)+3.1*u:0;
    const y = lerp(hairTop,end+temple+(pixie ? 9*u : 0)+ripple*1.35+fringe,t);
    const [left,right,front,side,back] = sample(p.sections,y);
    const sweep = (flowing ? .129 : pixie ? .48 : -.36)*Math.sin(t*2.74)-t*.164;
    const tuck=short?ramp(f,1.72,2.41)*ramp(t,.56,.98):0;
    const direction = a + sweep + .071*Math.sin(a*3+t*3.2)+.033*Math.sin(a*7-t*6.3)
      +tuck*(.032*Math.sin(11*a+2*t)+.029*Math.cos(23*a-t*6));
    const root = 1-ramp(t,.84,1);
    const clump = 2.2*Math.sin(22*direction)+1.3*Math.sin(57*direction-.11*t);
    const fade = ramp(t,0,.20)*(1-ramp(t,.77,1));
    const softness=ramp(f,1.35,1.67)*ramp(t,.015,.34)*(1-ramp(t,.76,.99));
    const coil=p.style==='curly-short' ? 10+6*Math.sin(t*44+Math.sin(a*32)*3)+2*Math.cos(36*a-t*18) : 0;
    const styled=soften ? fade*(2+3*Math.cos(12*direction))*(1-ramp(f,1.31,2.21))*(swept?.54:1) : 0;
    const rollIn=flowing ? 4.3*ramp(t,.904,1)*ramp(f,.25,.63) : 0;
    const lift = grey ? .51+.78*softness : buzz ? 2.58+.27*ripple :
      (3.6+.62*clump+.36*ripple+coil)*root+1.32+1.1*ramp(f,1.28,1.88)+styled-rollIn;
    let x = ((u<0 ? left : right)+lift)*u;
    let z = side+((c>0 ? front-side : side-back)+lift)*c;
    let anchor=0;
    // The skull starts its turn toward the nape above the ear. Follow
    // that turn from its first ring, including the short cut at the back.
    // Waiting until the eye line exposes a band of scalp on a rear view.
    if(guide && f>Math.PI*.5 && y>p.eyeLine-55) {
      const [skinX,skinZ,weight]=guide(a,y);
      const follow=ramp(-c,.01,.29)*ramp(y,p.eyeLine-55,p.eyeLine-24);
      const off=grey?.65:lerp(lift+1.27,-1.45,ramp(t,.84,1));
      x=lerp(x,skinX+off*u,follow);
      z=lerp(z,skinZ+off*c,follow);
      anchor=weight*follow;
    }
    // A cropped occiput turns toward the nape first. Longer hair drapes
    // across that turn, then tucks in behind each ear. At the front lift
    // the forelock away from the hairline, leaving the temples shorter.
    let crest=0;
    if(swept) {
      const rear=ramp(-c,.01,.85);
      const topFade=1-ramp(y,47,206);
      const wavelet=Math.sin(14*a+7*t+1.8*Math.sin(5*t+7*a))+.56*Math.sin(27*a-9*t);
      const lift=wave?.93:p.style==='slick'?.36:name==='mark'?.58:.63;
      const forelock=ramp(t,0,.51)*(1-ramp(t,.51,1))*ramp(c,.31,.937);
      const side=fade*(2.9+2.63*wavelet)*ramp(y,9,57);
      const back=(wave?6.8:5.7)*rear*ramp(t,.17,.59)*(1-ramp(t,.868,.997));
      const height=8+16*Math.exp(-(((z+12)/108)**2))+2.1*Math.sin(.072*z+.033*x)+1.41*Math.cos(.082*x-.024*z);
      // A fuller swept quiff rises above the hairline and turns back
      // over the crown. The thinning cut leaves the temples exposed.
      const rise=wave?9:name==='mark'?6:0;
      const brush=topFade*ramp(z,-199,-46)*(1-ramp(t,.57,.99));
      crest=lift*(topFade*height+forelock*((wave?12:2)+3*wavelet)+side*topFade)
        +brush*rise*(1+.23*Math.sin(.038*x+.018*z)+.056*wavelet*ramp(t,0,.24));
      // Round off the front above the roots. Carry the highest part
      // back toward the parietal ridge so it survives a chin-up pose.
      const curlOver=Math.exp(-(((z+96)/104)**2))*topFade;
      if(wave) {
        const arc=Math.exp(-(((z-52)/64)**2));
        // The crest runs off-centre. Let the sides fall away above
        // the temples so the forward sweep has no flat corners.
        const slope=ramp(Math.abs(x+16),28,133);
        crest+=15*curlOver+(arc*14-15*ramp(z,62,123))*topFade*(1-ramp(t,.53,.97))
          +(2.26*wavelet-15*slope)*topFade*fade;
      }
      z-=rise*brush*.28;
      x-=rise*brush*.27;
      const volume=lift*(side+forelock*(wave?5:2)+5*fade)+back+4.7*curlOver*fade;
      x+=u*volume;
      z+=c*volume;
    }
    const tone = .9 + .12*Math.sin(direction*93)+.085*Math.cos(31*direction)+.047*clump;
    const s = x*(p.study?.955:.73+.27*ramp(c,.36,.80));
    const shear = t-.42*a + .12*Math.sin(a*3+t*3);
    const grain = Math.sin(a+t*1.2);
    let chart;
    if (grey) chart=[136+1.6*Math.cos(6*direction),125+74*t,softness*.91];
    else if (p.study) chart=[75*Math.sin(1.9*a-t*.8),40+14*Math.sin(shear*5),1-ramp(c,.25,.72)];
    else if (name==='lori') chart=[123+8*Math.sin(11*direction),419+52*grain,1-ramp(c,.17,.86)];
    else if (pixie) chart=[37*Math.sin(2*a+.9*t),61+11*Math.sin(2.6*shear),1-ramp(c,.18,.77)];
    else chart=[62*Math.sin(a*2-.8*t),37+7*Math.sin(6*shear),1-ramp(c,.22,.74)];
    const texY=y+(pixie ? 32 : 27)*(1-ramp(y,top,top+88));
    const sideBlend=ramp(f,flowing?.26:.39,flowing?.87:1.17);
    const comb=[(direction+(a<0?tau:0))*136,y,sideBlend*(.85+.14*ramp(f,1.03,1.79))];
    if(swept) {
      // The temple runs back over the ear and the lower cut changes
      // direction again. Keep the grain attached to the turning skull.
      const away=ramp(f,.36,1.26)*(1-ramp(f,2.59,3.12));
      comb[0]+=Math.sign(a)*away*(.47*y+12*Math.sin(5*a+.046*y));
      comb[2]=Math.max(comb[2],.94-.27*ramp(c,.32,.92));
    }
    if(flowing) comb[0]=partComb(a,y);
    const ends=buzz ? 1.19*ramp(t,.7-.37*ramp(f,.59,1.48),1)
      :short?1.29*ramp(f,.72,1.16)*ramp(t,lerp(.88,.74,tuck),1)
      :flowing?.61*ramp(f,.58,.92)*ramp(t,.81,1):.91*ramp(t,.84,1)*ramp(f,.64,1.04);
    // Lift the roots on either side of the part. Fade the lift at the
    // temples so that the hairline still meets the skin.
    const crown=name==='lori' ? 1-ramp(y,4,117) : 0;
    const part=1-Math.exp(-((x+29+.18*z)**2)/540);
    const volume=crown*(4+part*(11+.043*x+2*Math.sin(x*.16+z*.041)));
    const feather=swept?Math.max(ends,.81*ramp(t,.872,1)*(1-ramp(f,.92,1.3))):ends;
    return {x,y:y-(grey ? 0 : 2*root)-styled*1.2-volume-crest,z,s:grey?x*.26:s,t:grey?110+.08*y:texY,patch:chart,comb,fade:feather,anchor,
      light:lerp(wave?.414:1,grey ? .9 : (wave?.314:.84)+.18*tone,ramp(f,.56,1.4))*(1-crown*(.10+.33*(1-part)))};
  }
  // The first few millimetres of height sweep a large radius around
  // the crown. A linear descent lets a distant triangle pass through
  // the skull. Cluster rings at the pole and close it on a single point.
  const rows = 54;
  const cap = surface(p,mat,'Crown',256,rows,(i,j)=>{
    const a=start+(tau-start*2)*i/256, v=j/rows;
    const root=at(a>Math.PI ? a-tau : a, grey ? v : v*(1-.94*(1-v)**2));
    if (j===0 && !grey) {
      root.x=0;
      root.z=p.sections[0][4];
      root.comb[2]=1;
    }
    return root;
  });
  return {cap,at};
}

// Lay the width across the projected tangent. A fixed strip on the scalp
// turns edge-on and vanishes along the very outline it should soften.
// Rotate each fibre with the same weighted bones as its two endpoints.
function fibreShader(shader) {
  strandSamples(shader);
  shader.vertexShader='attribute vec4 strand;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    vec3 axis=strand.xyz;
    #ifdef USE_SKINNING
      axis=mat3(skinMatrix)*axis;
    #endif
    vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);
    vec3 across=cross(mat3(modelViewMatrix)*axis,normalize(-mvPosition.xyz));
    mvPosition.xyz+=across*inversesqrt(dot(across,across)+1.e-7)*(.001*strand.w);
    gl_Position=projectionMatrix*mvPosition;
  `);
}

// Fine, tapered hair ribbons follow the actual surface. Their direction and
// individual spacing are fixed in the rest pose, avoiding shimmer between cuts.
function wisps(p,paths,mat,anchored=false) {
  const pos=[], colors=[], index=[], strands=[], bones=[], weights=[], distant=[];
  const unit=p.mm/1000;
  for(const [strand,{path,width,shade}] of paths.entries()) {
    // One fibre in seven is enough for glints at panel distance. Each
    // selected fibre still starts and ends at its exact attachment points.
    let a=pos.length/3;
    for(let j=0;j<path.length;j++) {
      const {x,y,z,anchor=0} = path[j];
      const t=j/(path.length-1);
      const side=path[Math.min(path.length-1,j+1)];
      const prev=path[Math.max(0,j-1)];
      const dx=side.x-prev.x,dy=side.y-prev.y,dz=side.z-prev.z;
      // Pack the rest tangent and signed half-width (mm) into eight bytes.
      const f=32767/Math.max(.001,Math.hypot(dx,dy,dz));
      const half=Math.min(1,width*p.mm*(1-.88*t*t));
      const i=pos.length/3;
      for(const sign of [-1,1]){
        pos.push(x*unit,(p.eyeLine-y)*unit+.011,z*unit);
        colors.push(...shade, (.47+.53*ramp(t,0,.21))*(1-ramp(t,.71,1)));
        strands.push(dx*f,-dy*f,dz*f,sign*half*32767);
        if(anchored){bones.push(0,1,0,0);weights.push(1-anchor,anchor,0,0);}
      }
      if(j>0)index.push(i-2,i-1,i,i-1,i+1,i);
      if (strand%7===0 && j>0 && (j%3===0 || j===path.length-1)) {
        distant.push(a,a+1,i,a+1,i+1,i);
        a=i;
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  g.setAttribute('strand',new THREE.Int16BufferAttribute(strands,4,true));
  if(anchored){
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  }
  g.setIndex(index);
  addDistantCut(g,distant);
  const mesh=anchored ? new THREE.SkinnedMesh(g,mat) : new THREE.Mesh(g,mat);
  mesh.name='Flyaways';
  return mesh;
}

// Sweep the two front sections down from the part, over the temples and
// forward onto the jacket. The ends share the collar's fixed reference bone.
function longHair(p,mat,sample,surface,finish,fibres,rand,scalpAt) {
  // Row, distance to centre of face, face depth, outer width, side depth.
  const flow = [
    [24,20,76,108,3],[49,35,112,122,5],[87,58,138,145,9],[149,98,123,154,0],
    [219,115,101,166,-2],[269,118,100,163,3],[330,111,107,153,8],
    [398,99,120,150,30],[465,109,116,177,34],[525,122,130,203,60],
    [602,125,152,234,114],[685,129,172,231,144],[770,142,196,208,166],[835,142,217,172,187],
  ];
  const paths=[];
  for(const sign of [-1,1]){
    function point(u,v,lift=0,station=null){
      const bob=p.style==='bob';
      const end = bob ? 468+15*Math.sin(4*u)+5*Math.sin(26*u)+4*Math.cos(39*u+sign)
        : 782+40*Math.sin(8*u+sign)-128*u+46*Math.sin(41*u)+22*Math.cos(33*u+2*sign);
      const y=station??lerp(26,Math.min(833,end),v);
      const [inner,face,outer,side] = sample(flow,y);
      // The seam between front and back falls over the shoulder ridge.
      // Curve the outer fibres forward as they come to rest on the chest.
      const drape = ramp(y,455,664);
      const angle = u*Math.PI*(.55-.064*drape);
      const wave = ramp(y,201,465);
      const curl = wave*(10*Math.sin(y*.027+sign*1.4+3*u)+5*Math.sin(y*.04+u*5)
        +7*Math.sin(y*.018+sign*1.16+u*6));
      const turn = u+.036*wave*Math.sin(y*.022+u*2.7);
      const lock = Math.sin(turn*31+sign)*2.7+Math.sin(turn*63+sign)*1.32+.83*Math.sin(turn*172);
      const spread = 1-ramp(v,.72,1)*.67;
      // Comb the front section away from the cheek and let it fall forward
      // again at the jaw. The deeper side of the part clears more of the
      // temple in profile. Fade the bend towards the underlying layer.
      const tuck=p.study ? 0 : (sign>0?1:.49)*ramp(y,108,249)*(1-ramp(y,308,472));
      const sweep=tuck*(1-ramp(u,.02,.65));
      const ear=p.study?19*ramp(y,158,235)*(1-ramp(y,323,414)):0;
      const x = lerp(inner,outer,Math.sin(angle)*spread + .48*(1-spread)) + curl +
        (lock+lift+ear)*Math.sin(angle) + (sign>0?-.7:3.4) + 4*Math.sin(y*.01)+7.9*sweep
        -(bob?28*ramp(y,397,497):0);
      const z = lerp(side,face,Math.cos(angle))+(lock+lift)*Math.cos(angle)+
        12*Math.sin(u*6)+wave*10*Math.cos(y*.03+5*u)-34*sweep;
      const anchor=ramp(y,327,560);
      // Sample the blonde section below the ear, following strand direction.
      const tex = 124 + 7.6*Math.sin(10.3*u+.9*sign)+1.2*Math.cos(u*37);
      const sourceY = p.study ? 42+12*Math.cos(u*3.6+v*4) : 381+89*v+5*Math.sin(u*4);
      const under=ramp(u,.35,.99);
      // Continue the same angular sections across the part. Each lock
      // leaves the crown along a different path, with no horizontal hair seam.
      const part = partAt(y);
      const azimuth = sign*lerp(part,1.70,u);
      const limit = sample(hairlines.lori,Math.abs(azimuth))[0];
      const root = scalpAt(azimuth,Math.min(1,(y+8)/(limit+8)));
      const drift = 14*Math.sin(13*u+sign)+6*Math.sin(27*u);
      const blend = ramp(y,53+drift,230+drift-24*u);
      const emergence = ramp(y,39+drift*.38,124+drift);
      const rootLift = -3+emergence*(3.71+lift+lock*.61);
      const rootX = root.x+Math.sin(azimuth)*rootLift;
      const rootZ = root.z+Math.cos(azimuth)*rootLift;
      const tone = (.83+.048*Math.cos(turn*184)+.024*lock+.117*Math.sin(36*turn+v*2))*
        (1-.37*under-.17*wave*ramp(y,410,589)*(1-ramp(y,689,816))-.21*sweep);
      // The section is still within a millimetre of the crown when it
      // first breaks through. Keep its root tone as it leaves the cap.
      const leave = ramp(y,81+drift,221+drift);
      const rampUV = Math.max(root.patch[2], ramp(y,49+drift,200+drift-65*u));
      const phase = (sign>0?107:tau*136-107)+sign*(u*142+wave*2.4*Math.sin(10*u+.018*y));
      return {x:lerp(rootX,sign*x,blend), y:lerp(root.y,y,blend), z:lerp(rootZ,z,blend),
        s:root.s,t:root.t,anchor,
        patch:[p.study?80*Math.cos(4*turn+v):tex,sourceY,rampUV],
        comb:[phase,y,lerp(root.comb[2],rampUV*(.68+.22*under),blend)],
        light:lerp(root.light,tone,leave)};
    }
    const sheet = surface(p,mat,'Shoulder waves',108,92,(i,j)=>point(i/108,j/92));
    finish(sheet);
    // The hair above the ear sweeps away from the skin diagonally. Trace
    // the individual roots over the join to the first front section.
    for(let i=0;i<276;i++) {
      const start=.29+rand()*.61, fall=rand()*.35+.12;
      const height=1.9+rand()**2*3.4, age=.69+rand()*.23;
      const path=[];
      for(let j=0;j<=12;j++) {
        const t=j/12, theta=sign*(start+t*fall);
        const r=scalpAt(theta,lerp(age,1,t));
        const raise=height*Math.sin(t*Math.PI)+3.7*t;
        r.x+=Math.sin(theta)*raise;
        r.z+=Math.cos(theta)*raise;
        r.y+=18*t*t;
        path.push(r);
      }
      paths.push({path,width:.19+rand()*.25,shade:fibres()});
    }
    // Separately tapered locks leave the part at different heights. Build
    // the rolled surface and the finer fibres from the same path, including
    // the gradual change of bone weights from head to collar. Each group
    // is merged for one draw call without bridging adjacent locks.
    if(p.style!=='bob') {
      const guides=Array.from({length:11},(_,i)=>({
        start:54+113*rand(),root:(i-.48+rand()*.61)/12,
        end:628+196*rand()-30*i/11,phase:tau*rand(),sweep:.08+.12*rand(),
        width:.034+.053*rand(),lift:5.3+rand()*12,dye:.73+.42*rand()
      }));
      function lockAt(k,t,s,fly=0) {
        const g=guides[k];
        const y=lerp(g.start,g.end,t);
        const progress=(y-26)/Math.max(g.end-26,697);
        const roll=Math.sin(t*7+g.phase)*(t*.8+.2);
        const grow=ramp(t,0,.28);
        const fringe=1-ramp(t,.67,1);
        const turn=g.root+g.sweep*roll+.039*Math.sin(15*t+g.phase);
        const width=g.width*(.08+.92*grow)*fringe;
        const ridge=(1-s*s)*(g.lift+Math.cos(7*s+2*t))*(1-.43*roll);
        const rise=lerp(-5,(1.2+ridge+fly)*fringe,grow);
        const u=turn+width*s;
        const r=point(u,progress,rise,y);
        const tail=ramp(t,.64,1);
        r.x+=sign*tail*(31*roll+19*Math.cos(g.phase));
        r.z+=grow*(6.8*Math.cos(g.phase+5*t)+tail*10);
        // Ease out of the underlying colour at the root. Abrupt changes
        // leave dark rectangular ends on the temple in a profile view.
        const blend=ramp(t,.044,.31);
        r.light*=lerp(1,g.dye*(1.14-.37*s*s+.107*Math.sin(s*8+t)),blend);
        // Keep a fibre's coordinate from root to tip. Crossfading the
        // phase with the cap draws horizontal rings when the values wrap
        // at the part, particularly on the far side of the head.
        r.comb[0]=k*45+124*g.root+s*8+Math.sin(g.phase+t*5);
        r.comb[2]=lerp(r.comb[2],.77+.15*Math.abs(s),blend);
        return r;
      }
      const steps=58, across=10;
      const locks=[];
      for(let k=0;k<guides.length;k++) {
        const lock=surface(p,mat,'Shoulder waves',across,steps,(i,j)=>lockAt(k,j/steps,2*i/across-1));
        locks.push(lock.geometry);
        for(let i=0;i<25;i++) {
          const path=[],s=2*rand()-1,h=1+rand()*2.86;
          for(let j=0;j<=25;j++) {
            const t=j/25;
            path.push(lockAt(k,t,s+.094*Math.sin(6*t+k),h*Math.sin(Math.PI*t)));
          }
          paths.push({path,width:.18+.33*rand(),shade:fibres()});
        }
      }
      const layer=new THREE.SkinnedMesh(mergeGeometries(locks),mat);
      layer.name='Tapered locks';
      layer.castShadow=true;
      finish(layer);
    }
    for(let i=0;i<650;i++){
      const u=rand()*.98;
      const begin=.014+.70*rand()**2,end=Math.min(.998,begin+.24+rand()*.5);
      const shift=(rand()-.5)*.095;
      const height=1.1+rand()**4*8;
      const path=[];
      for(let j=0;j<=20;j++){
        const t=j/20, age=lerp(begin,end,t);
        path.push(point(u+shift*Math.sin(Math.PI*t),age, height*Math.sin(t*Math.PI)));
      }
      paths.push({path,width:.18+.55*rand(),shade:fibres()});
    }
    if(!p.study) {
      // A few fine, loosely grouped hairs separate from the inside of
      // the wave. Trace them from the same roots and weights as the locks.
      for(let cluster=0;cluster<8;cluster++) {
        const start=72+76*rand(), end=379+228*rand();
        const depth=3+rand()**1.6*21, phase=rand()*tau;
        const u0=rand()*.12;
        for(let i=0;i<13;i++) {
          const path=[],v0=u0+.032*rand(),lift=depth+6*rand();
          const turn=phase+rand()*.6,span=end+rand()*45;
          for(let j=0;j<=23;j++) {
            const t=j/23,y=lerp(start,span,t),w=Math.sin(t*Math.PI);
            const s=point(v0+.058*Math.sin(5*t+turn)*w,(y-26)/720,-3+w*lift,y);
            s.x+=sign*w*(4.7*Math.sin(turn+8*t)-.62*lift);
            path.push(s);
          }
          paths.push({path,width:.225+rand()*.33,shade:fibres()});
        }
      }
    }
  }
  // Continue the part down the occiput and nape. The rear locks leave the
  // same crown at different heights, arch over the back of the coat, then
  // taper. The outermost columns lie underneath the two front sections.
  const back = [
    [40,118,143,0],[84,143,184,1],[149,152,195,1],[215,152,192,0],
    [298,148,182,-5],[370,148,176,-8],[435,154,171,-8],[490,173,184,-9],
    [548,194,219,-14],[614,215,268,-13],[749,203,314,-17],[827,191,309,-20],
  ];
  function nape(u,v,lift=0) {
    const long=p.style!=='bob';
    const end=long ? 729+49*Math.sin(38*u)+34*Math.sin(123*u)+29*Math.cos(u*63)
                   : 475+12*Math.sin(u*19)+5*Math.sin(u*41);
    const y=lerp(25,end,v);
    const wave=ramp(y,180,411);
    const sweep=.023*Math.sin(7*u+y*.024)+.014*Math.cos(u*19+y*.014);
    const turn=u+sweep*wave;
    // Fan the rear curtain back across the shoulder blade. Its sides part
    // just above the dress, while the centre follows the spine.
    const fall=long ? ramp(y,431,661) : 0;
    const arc=1.225+1.24*fall;
    const a=lerp(arc,2*Math.PI-arc,turn);
    const sa=Math.sin(a),ca=Math.cos(a);
    const [span,depth,line]=sample(back,y);
    const lock=6.2*Math.sin(turn*89)+2.9*Math.cos(turn*203)+1.3*Math.sin(turn*449);
    const sway=wave*(9*Math.sin(.022*y+u*24)+5*Math.sin(y*.049+u*8));
    const offset=lock+lift+sway;
    const ear=p.study?19*ramp(y,158,235)*(1-ramp(y,323,414)):0;
    // Tuck the forward ends underneath the locks that fall over the ear.
    // Without the undercut the rear sheet slices through those locks just
    // above the shoulder when the head turns towards the conversation.
    const undercut=21*(1-ramp(Math.min(a,tau-a),1.36,1.77))*
      ramp(y,151,311)*(1-ramp(y,433,569));
    const x=sa*(span+offset+ear-undercut-26*ramp(v,.83,1))*(1+.345*fall);
    const z=line+ca*(depth+offset)+.36*sway+12*fall;
    const radial=a>Math.PI?a-2*Math.PI:a;
    const root=scalpAt(radial,Math.min(1,(y+8)/(sample(hairlines.lori,Math.abs(radial))[0]+8)));
    const drift=18*Math.sin(u*28)+16*Math.sin(u*77);
    const blend=ramp(y,65+drift,224+drift);
    const raise=lerp(-4,3+lock*.35+lift,ramp(y,46+drift,127+drift));
    const light=.715+.076*Math.cos(turn*311)+.068*Math.sin(turn*126)+.011*lock;
    const texX=p.study ? 74*Math.cos(turn*12+v*2) : 121+10*Math.sin(turn*26)+1.6*Math.cos(turn*67);
    const texY=p.study ? 42+12*Math.sin(v*5+turn*13) : 421+57*Math.sin(v*5+turn*15);
    const phase=ramp(y,69+drift*.51,260+drift);
    return {x:lerp(root.x+sa*raise,x,blend),y:lerp(root.y,y,blend),z:lerp(root.z+ca*raise,z,blend),
      s:root.s,t:root.t,patch:[lerp(root.patch[0],texX,phase),lerp(root.patch[1],texY,phase),1],
      comb:[lerp(1.225,tau-1.225,u)*136+3*wave*Math.sin(13*u+.022*y),y,lerp(root.comb[2],.77,phase)],
      light:lerp(root.light,light,ramp(y,89,198)),anchor:ramp(y,320,565)};
  }
  finish(surface(p,mat,'Nape',140,65,(i,j)=>nape(i/140,j/65)));
  for(let i=0;i<670;i++){
    const u=.015+rand()*.97, begin=rand()*.66,end=Math.min(.996,begin+.43+.36*rand());
    const height=1.4+rand()**3*7.0,drift=(rand()-.5)*.025;
    const path=[];
    for(let j=0;j<=18;j++) {
      const f=j/18;
      path.push(nape(u+drift*Math.sin(f*Math.PI),lerp(begin,end,f),height*Math.sin(f*Math.PI)));
    }
    paths.push({path,width:.19+rand()*.44,shade:fibres()});
  }
  return paths;
}

// Short, curled hairs break up the shadow under the chin. Sampling the
// surface triangles gives every root the same barycentric weights in all
// of the face's speech and expression shapes, including sideways jaw travel.
export function facialHair(p, skin) {
  const full=p.study && p.beard;
  const {attributes:{position,normal}, index, morphAttributes} = skin.geometry;
  const unit = p.mm*.001;
  let seed = 3148;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const vertices=[], indices=[], colours=[];
  const motion = morphAttributes.position.map(() => []);
  const a=new THREE.Vector3(),b=a.clone(),c=a.clone(),s=a.clone(),tmp=a.clone();
  const outward=a.clone(), axis=a.clone(), across=a.clone(), root=a.clone(), tip=a.clone();
  const tones = [0x180f0b,0x21130f,0x271a14,0x372823,0x473935,0x68544a,0x988579,0xb1a395]
    .map(colour=>new THREE.Color(colour));
  if(full) for(const tone of tones) tone.multiply(new THREE.Color().fromArray(p.hairTint));
  function tuft(x, y) {
    const w=Math.abs(x);
    // Hair narrows alongside the mouth, widens across the jaw and tapers
    // gently under the chin. Leave a break above the lower lip.
    if (y>388 && w<68) {
      const edge=Math.max(395+17*Math.cos(w*.032), 363+w*.63);
      return ramp(y,edge-6,edge+4)*(1-ramp(w,65,69));
    }
    if (y>327 && y<411) {
      const side=1-ramp(Math.abs(w-64+((y-359)/11)**2),3,9);
      const tuft=(1-ramp(w,7,18))*ramp(y,366,373)*(1-ramp(y,381,391));
      if (side>0 || tuft>0) return Math.max(.75*side,tuft);
    }
    const arch=320+.006*w*w+.63*Math.sin(.23*x);
    return .72*(1-ramp(Math.abs(y-arch),4,9))*(1-ramp(w,48,60));
  }
  const last = Math.min(index.count,skin.geometry.drawRange.count);
  for (let j=0;j<last;j+=3) {
    const i0=index.getX(j),i1=index.getX(j+1),i2=index.getX(j+2);
    a.fromBufferAttribute(position,i0);
    if(full ? a.y>.011+20*unit || a.z<0 :
        a.y>.011-98*unit || Math.abs(a.x)>77*unit || a.z<47*unit) continue;
    b.fromBufferAttribute(position,i1);
    c.fromBufferAttribute(position,i2);
    const area=tmp.subVectors(b,a).cross(s.subVectors(c,a)).length()*.5;
    const count=area/(unit*unit)*(full?.174:.27);
    for (let h=rand();h<count;h++) {
      const u=Math.sqrt(rand()), v=rand(), wa=1-u, wb=u*(1-v), wc=u*v;
      root.copy(a).multiplyScalar(wa).addScaledVector(b,wb).addScaledVector(c,wc);
      const x=root.x/unit,y=p.eyeLine+(.011-root.y)/unit;
      // Fade around the jaw edge before the underside turns toward the neck.
      const edge = full ? beardDensity(p,x,y,root.z/unit) :
        ramp(root.z/unit,85,121)*(1-ramp(Math.abs(x),51,70)*ramp(y,410,447))
        *(1-ramp(y+.0047*x*x,p.chin-12,p.chin+3));
      if (rand()>=(full ? edge : tuft(x,y)*edge)) continue;
      const sample = (field,to) => to.fromBufferAttribute(field,i0).multiplyScalar(wa)
        .addScaledVector(tmp.fromBufferAttribute(field,i1),wb)
        .addScaledVector(tmp.fromBufferAttribute(field,i2),wc);
      sample(normal,outward).normalize();
      const chin=ramp(y,382,436);
      const turn=.46*Math.sin(x*.8+1.6*y)+.56*(rand()-.5);
      const upper=full ? y<p.lips[3][4] && Math.abs(x)<62 : y<337;
      axis.set((upper?.54:-.19)*Math.sign(x)+turn,-1,.09-.44*chin).normalize();
      across.crossVectors(outward,axis).normalize();
      const length=unit*(1.9+rand()*3.4+chin*(1.9+rand()*3.3))*(.34+.66*edge);
      const width=unit*(.139+rand()*.243);
      const tone=tones[rand()<(full?.018:.094)?5+Math.floor(rand()*3):Math.floor(rand()*5)];
      const first=vertices.length/3;
      const curl=turn*.24*length;
      // Two bends followed by a single tip. Vary specular brightness along
      // the strand so light catches the kinks over the underlying texture.
      for (let k=0;k<5;k++) {
        const t=k===4 ? 1 : k<2 ? 0 : .55;
        const w=k===4 ? 0 : (k%2?1:-1)*width*(1-.42*t);
        tip.copy(root).addScaledVector(axis,length*t)
          .addScaledVector(outward,unit*(.08+1.26*Math.sin(t*2.62)))
          .addScaledVector(across,w+curl*Math.sin(t*3.14));
        vertices.push(tip.x,tip.y,tip.z);
        const light=k<2?.55:k===4?.82:1.21;
        colours.push(tone.r*light,tone.g*light,tone.b*light);
      }
      indices.push(first,first+1,first+2,first+1,first+3,first+2,first+2,first+3,first+4);
      for(let m=0;m<motion.length;m++) {
        sample(morphAttributes.position[m],s);
        for(let k=0;k<5;k++) motion[m].push(s.x,s.y,s.z);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  geometry.setIndex(indices);
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=motion.map((delta,i)=>{
    const attribute=new THREE.Float32BufferAttribute(delta,3);
    attribute.name=morphAttributes.position[i].name;
    return attribute;
  });
  addDistantCut(geometry,[]);
  const beard=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false,opacity:.72,
  }));
  beard.material.forceSinglePass=true;
  beard.material.onBeforeCompile=strandSamples;
  beard.name=full?'Beard':'Goatee';
  beard.morphTargetInfluences=skin.morphTargetInfluences;
  return beard;
}

// Overlapping sections follow the scalp in 3D. Both edges and the root
// of a section dive underneath the crown, leaving a rounded, tapered lock
// in relief. Its finest fibres use the identical guide as the solid volume.
// Comb in overlapping groups. The longer locks lift off the forehead,
// change direction over the parietal ridge, then disappear into shorter
// hair. Work in the scalp's polar chart so even the curled tips follow
// the underlying skull and its skinning at the nape.
function brushedLocks(p,name,at,rand) {
  const young=p.style==='short', slick=p.style==='slick';
  const sweep=young?1.16:slick?.37:.74;
  const count=young?127:89;
  const quiff=young?38:25;
  function bundle(k) {
    const fringe=k<quiff;
    const side=k%2?1:-1;
    const theta=fringe ? (k+rand())/quiff*1.94-.97 :
      side*(.79+2.29*(k-quiff+rand())/(count-quiff));
    const high=fringe || k%4<2;
    const seed=rand()*tau;
    const start=high?.018+.238*rand():.33+.355*rand();
    const end=fringe ? .765+.23*rand() : Math.min(.982,start+.29+.271*rand());
    const drift=fringe ? (young?-.83:-.45)+rand()*.69 : side*(.37+rand()*.43);
    const angle=side*(.041+.052*rand())*sweep;
    const width=(.057+.104*rand())*(high?1:.73);
    const order=1.56+2.04*rand();
    const length=(fringe?young?14:13:high?11:5.2)*(.54+.78*rand())*sweep;
    const shade=.8+rand()*.36;
    return (t,s,fly=0)=>{
      const w=Math.sin(t*Math.PI),h=w**.67;
      const turn=seed+order*t*2.5+.24*s+.013*fly*seed;
      const comb=theta+drift*(.75-t)+angle*Math.cos(turn)*h
        +(young&&fringe ? .33*Math.sin(4.1*t)*w : 0);
      const a=comb+width*s*(.21+.79*h);
      const c=Math.cos(a),u=Math.sin(a);
      const v=lerp(start,end,t)+w*(.021*Math.sin(turn+.61)+s*.024);
      const node=at(a,v);
      const crown=1-ramp(node.y,-2,131);
      const roll=.78+.234*Math.sin(turn+.24)+.16*Math.cos(1.7*turn+6*s);
      const rise=h*(length*(1-.934*s*s)*roll+fly)-1.92;
      // Crest vertically at the top, lift normal to the head at the
      // temples and bend the end back underneath the wave in front.
      const radial=rise*(1-.73*crown);
      node.x+=u*radial;
      node.z+=c*radial+Number(fringe)*length*w*(.014-.546*Math.sin(tau*t));
      node.y-=rise*(.25+.874*crown);
      const light=ramp(rise,-1,3);
      node.comb=[seed*119+width*s*141+1.17*Math.sin(turn+.347*s),138*t+seed*24,
        lerp(node.comb[2],.964,light)];
      node.light*=lerp(.59,shade*(1.13-.39*s*s+.106*Math.cos(turn)),light);
      node.fade+=.54*ramp(Math.abs(s),.71,1);
      node.fade*=1-light;
      return node;
    };
  }
  return {count,bundle};
}

function shortLayers(p,name,mat,at,surface,finish,rand,paths,fibres) {
  const pixie=name==='barbara', slick=p.style==='slick', curl=p.style==='curly-short';
  const brush=name==='mark'||(name==='broad'&&!curl) ? brushedLocks(p,name,at,rand) : null;
  const count=brush?.count??(pixie?56:48);
  const across=brush?8:6, down=brush?22:16, pieces=[], far=[];
  function layer(k) {
    const side=k%2?1:-1;
    const fringe=k<16;
    const phase=tau*rand();
    const a=fringe ? (k+rand())/16*1.73-.865 :
      side*(.74+2.27*(k-16+rand())/(count-16));
    const begin=fringe ? .027+.255*rand() : .069+.36*rand();
    const end=fringe ? .65+.33*rand() : Math.min(.983,begin+.392+.441*rand());
    const sweep=fringe ? (pixie?.94:slick?-.16:-.39)*(.36+rand()) : side*(.09+.25*rand());
    const w=(.052+.098*rand())*(pixie?.83:1);
    const rise=(fringe?pixie?3.71:7.5:4.7)*(.72+.77*rand())*(slick?.57:1);
    const tone=.87+.28*rand(), bend=.014+.03*rand();
    return function lock(t,s,fly=0) {
      const life=Math.sin(Math.PI*t);
      const roll=phase+t*(curl?16:6);
      const angle=a+sweep*(t-.33)+bend*Math.sin(roll)
        +s*w*(.22+.78*life**.58);
      const v=lerp(begin,end,t);
      const node=at(angle,v);
      const high=(1-.84*s*s)*rise*(.97+.17*Math.cos(roll)+.104*Math.sin(9*s+roll));
      const lift=life**.74*(high+fly)-1.93;
      const level=ramp(node.y,p.sections[0][0],110);
      node.x+=lift*Math.sin(angle)*level;
      node.z+=lift*Math.cos(angle)*(.33+.67*level);
      node.y-=lift*(1-.89*level);
      const width=116*w*s;
      node.comb=[phase*99+width+.95*Math.sin(roll+s),node.y,
        lerp(node.comb[2],.88,ramp(lift,-.6,4)*(pixie&&fringe?.53:1))];
      node.light*=lerp(.94,tone*(1.07-.16*s*s),ramp(lift,-2,3));
      return node;
    };
  }
  for(let k=0;k<count;k++) {
    const lock=brush?brush.bundle(k):layer(k);
    const phase=k*1.738;
    const patch=surface(p,mat,'Feathered layers',across,down,
      (i,j)=>lock(j/down,2*i/across-1));
    pieces.push(patch.geometry);
    // As in the main cap, the wider cut uses fewer samples on each arc.
    const start=k*(across+1)*(down+1);
    for(let j=0;j<down;j+=2) for(let i=0;i<across;i+=2) {
      const b=start+j*(across+1)+i,c=b+2*(across+1);
      far.push(b,c,b+2,b+2,c,c+2);
    }
    for(let n=0;n<(brush?14:10);n++) {
      const path=[], s=rand()*1.69-.845, above=.91+rand()**3*(brush?14.2:5.42);
      for(let j=0;j<=down;j++) {
        const t=j/down;
        path.push(lock(t,s+.133*Math.sin(t*7+phase+4*s),above));
      }
      paths.push({path,width:.161+(brush?.47:.31)*rand(),shade:fibres()});
    }
  }
  const geometry=mergeGeometries(pieces);
  addDistantCut(geometry,far);
  const hair=new THREE.SkinnedMesh(geometry,mat);
  hair.name='Feathered layers';
  hair.castShadow=true;
  finish(hair);
}

// Wrapped sections around a tucked centre, with the strand chart aligned
// to the twist. Each loop leaves and returns to the back of the scalp.
function chignon(p,mat,surface,paths,rand,fibres) {
  function coil(a,b,lift=0) {
    // Return to the same section on the hidden side of each loop.
    const wrap=a+.53*Math.sin(b)+.18*Math.sin(a*3+b);
    const wave=3.7*Math.cos(8*wrap)+1.32*Math.sin(17*wrap+3*b);
    const section=38+wave+lift+2.6*Math.sin(3*a);
    const radius=42+section*Math.cos(b)+2.3*Math.sin(5*a);
    const x=radius*Math.cos(a);
    const y=radius*Math.sin(a);
    const shade=ramp(radius,1,51)*(.95+.061*Math.sin(11*wrap)+wave*.032);
    return {x:x+.13*y,y:111+1.06*y-.16*x,
      z:-196+1.39*section*Math.sin(b)-.14*y+.19*x+5*Math.sin(4*a+b),
      s:61*Math.sin(wrap),t:41+11*Math.cos(wrap*2),light:.24+.74*shade,
      comb:[wrap*65,43*b,.94]};
  }
  const bun=surface(p,mat,'Chignon',108,40,(i,j)=>coil(i/108*tau,j/40*tau));
  for(let i=0;i<490;i++) {
    const a=rand()*tau, b=rand()*tau, rise=1.47+rand()**3*7.6;
    const sweep=1.23+.79*rand(), path=[];
    for(let j=0;j<=14;j++){
      const t=j/14;
      path.push(coil(a-.39*sweep*t,b+sweep*t,rise*Math.sin(Math.PI*t)));
    }
    paths.push({path,shade:fibres(),width:.21+.33*rand()});
  }
  bun.castShadow=true;
  return bun;
}

export function dressPanelHair({p,name,group,mat,shape,skeleton,sample,surface}) {
  if(name==='daymond')return;
  mat=groomMaterial(mat.map,name,p);
  const {cap,at}=scalp(p,name,sample,surface,mat,shape);
  if(name!=='kevin') finish(cap);
  let state=7213+p.center;
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const swatches={
    mark:[0x160f0d,0x3a2a24,0x422d22,0x6b5043,0x776155],
    kevin:[0x51473f,0x897f76,0xaaa7a2,0x989493,0xe0d9cf],
    barbara:[0x554131,0xa38967,0xe6cda8,0x846749,0xcdad82],
    lori:[0x654632,0xc3a57b,0xefd3af,0x976f49,0xdfc49e],
  }[name] || [0x1b1110,0x412b21,0x584035,0x61463c,0x774d38];
  const fibres=()=>{
    const tone=new THREE.Color(swatches[Math.floor(rand()*swatches.length)]).toArray();
    const dye=name==='broad' && p.style==='short' ? .63 : 1;
    return p.study ? tone.map((x,i)=>x*p.hairTint[i]*dye) : tone;
  };
  const fine=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:name==='lori'?.23:.31,depthWrite:false});
  fine.onBeforeCompile=fibreShader;
  const grey=name==='kevin';
  const paths=[];
  // Short swept silver hairs above the temples, with a diffuse receding
  // edge. The skull remains visible through the sparse points at the top.
  if(grey) for (const side of [-1,1]) {
    for(let i=0;i<820;i++) {
      const u=rand(),start=1.202+rand()*.512+.168*(1-u);
      const length=.079+.135*rand();
      const y0=84+110*u+rand()**2*12,fall=12+23*rand();
      const height=.96+rand()**3*3.8;
      const path=[];
      for(let j=0;j<=7;j++) {
        const t=j/7,y=y0+t*fall;
        const [l,r,front,atSide,back]=sample(p.sections,y);
        const a=side*(start+length*t+.018*Math.sin(t*4+y0)*Math.sin(t*Math.PI));
        const lift=.75+height*Math.sin(Math.PI*t)-1.2*t**3;
        path.push({x:((side===1?r:l)+lift)*Math.sin(a),y,
          z:atSide+((Math.cos(a)>0?front-atSide:atSide-back)+lift)*Math.cos(a)});
      }
      paths.push({path,width:.13+.29*rand(),shade:fibres()});
    }
  }
  const buzz=p.style==='buzz';
  for(let i=0;i<(grey?3050:buzz?2150:1050);i++){
    const angle=(grey?1.33:0)+rand()*(grey?1.81:Math.PI);
    const sign=rand()>.5?1:-1;
    const start=grey ? .87*rand()**1.12 : .04+rand()*.87;
    const length=Math.min(1-start,buzz?.009+.024*rand():grey?.065+.198*rand():.15+rand()*.46);
    const lift=buzz?.49+1.21*rand():grey?.6+2.9*rand()**3:1.6+6.1*rand()**3;
    const path=[];
    const direction=buzz ? .013*sign : grey ? sign*(.06+.115*rand()+.054*Math.sin(6*angle+start*4))
      : name==='barbara'?.29:name==='mark'?-.29:sign*.18;
    const steps=buzz?3:grey?7:10;
    for(let j=0;j<=steps;j++) {
      const t=j/steps, v=start+t*length;
      const a=angle*sign+direction*t+(grey?.009*Math.sin(angle*4+t*6):0);
      const node=at(a,v,angle);
      const bulge=Math.sin(t*Math.PI)*lift;
      node.x+=Math.sin(a)*bulge;
      node.y-=(1-v)*bulge;
      node.z+=Math.cos(a)*bulge;
      path.push(node);
    }
    paths.push({path,width:grey?.15+rand()*.39:.14+.4*rand(),shade:fibres()});
  }
  if (!grey && !buzz && name!=="lori") {
    for(let i=0;i<620;i++) {
      const sign=rand()>.5?1:-1;
      const angle=sign*(.98+rand()*1.77);
      const start=.56+.39*rand(),length=1-start;
      const spread=sign*(.04+.20*rand()), w=.8+rand()**2*2.6;
      const finish=2+rand()**1.45*(name==="barbara"?14:10);
      const path=[];
      for(let j=0;j<=9;j++){
        const u=j/9, a=angle+spread*u;
        const point=at(a,start+u*length);
        point.y+=finish*u**3;
        point.x+=Math.sin(a)*w*Math.sin(Math.PI*u);
        point.z+=Math.cos(a)*w*Math.sin(Math.PI*u);
        path.push(point);
      }
      paths.push({path,width:.22+rand()*.43,shade:fibres()});
    }
  }
  // Short hairs at the temples blend into the skin above the ear. Follow
  // the skull all the way to each tip so a turn never reveals a flat fan.
  const croppedCut=name==="mark"||name==="barbara"||(p.study&&!['bun','bob','long-straight','buzz'].includes(p.style));
  if(croppedCut) for(const sign of [-1,1]) {
    for(let i=0;i<680;i++) {
      const a=sign*(.78+.92*rand());
      const slope=sign*(.05+.18*rand());
      const start=.54+.41*rand();
      const length=2+Math.pow(rand(),2)*(name==="mark"?19:24);
      const height=1.35+.8*rand(),phase=rand()*tau;
      const path=[];
      for(let j=0;j<=8;j++) {
        const t=j/8,theta=a-slope*(1-t)+.0062*Math.sin(4*t+phase);
        const base=at(theta,lerp(start,1,t));
        const y=base.y+length*t**3;
        const [left,right,front,side,back]=sample(p.sections,y);
        const lift=height+3.7*(1-t)+.88*Math.sin(4*t+phase);
        const c=Math.cos(theta);
        path.push({x:((sign<0?left:right)+lift)*Math.sin(theta),y,
          z:side+((c<0?side-back:front-side)+lift)*c});
      }
      const grey=name==="mark" && rand()<.57 && Math.abs(a)>1.03;
      const shade=grey?new THREE.Color(0xb7a89a).multiplyScalar(.4+.55*rand()).toArray():fibres();
      paths.push({path,width:.33+rand()*.51,shade});
    }
  }
  // Taper the back with successively shorter, overlapping locks. The
  // tips continue just past the bulk of the hair, breaking up the outline.
  if(croppedCut) for(let i=0;i<960;i++) {
    const a=(rand()<.5?-1:1)*(1.74+rand()*1.41);
    const start=.78+rand()*.189;
    const sweep=(rand()-.36)*.154;
    const length=6+rand()**1.26*21;
    const height=1.85+rand()*2.4;
    const path=[];
    for(let j=0;j<=6;j++) {
      const t=j/6, theta=a+sweep*t;
      const node=at(theta,lerp(start,1,t));
      const rise=height*(.52+.71*Math.sin(Math.PI*t));
      node.x+=Math.sin(theta)*rise;
      node.z+=Math.cos(theta)*rise;
      node.y+=length*t*t;
      path.push(node);
    }
    paths.push({path,width:.38+rand()*.64,shade:fibres()});
  }
  if (name==='lori') {
    // A few finer hairs leave the crown, then fall back into the locks.
    // Reuse the same comb surface and batched geometry at both distances.
    for (let i=0;i<420;i++) {
      const start=(rand()-.5)*tau, travel=Math.sin(start)*(.22+.45*rand());
      const age=.01+.42*rand(), span=.22+.32*rand();
      const lift=1.9+rand()**3*9, path=[];
      for(let j=0;j<=16;j++) {
        const f=j/16, a=start+travel*f;
        const pt=at(a,age+span*f);
        const h=lift*Math.sin(f*Math.PI);
        pt.x+=h*Math.sin(a);
        pt.y-=h*.88;
        pt.z+=h*Math.cos(a);
        path.push(pt);
      }
      paths.push({path,width:.16+.33*rand(),shade:fibres()});
    }
  }
  if(buzz || p.style==='bun') {
    // A few millimetres of irregular roots keep the edge from reading as
    // a hard cap. The short cut follows the skull, the tied hair sweeps up.
    for(let i=0;i<1350;i++) {
      const theta=(rand()-.5)*tau, start=buzz?.91+.059*rand():.82+.142*rand(),path=[];
      const sweep=(buzz?.013:.117)*Math.sign(theta),length=(buzz?3.5:14)*rand()**1.74;
      const end=buzz?start+.046:1;
      const lift=.65+rand()*(buzz?.62:2.4);
      for(let j=0;j<=5;j++) {
        const t=j/5,a=theta+sweep*(1-t),pt=at(a,lerp(start,end,t));
        const h=lift*Math.sin(Math.PI*t);
        pt.x+=Math.sin(a)*h;pt.z+=Math.cos(a)*h;pt.y+=length*t*t;
        path.push(pt);
      }
      paths.push({path,width:.22+rand()*.4,shade:fibres()});
    }
  }
  // Fine roots cross the boundary between the forehead and the combed
  // volume. Start each fibre on the skull and lift it into the nearby
  // bundle. Shorter, greying fibres turn back above the older temples.
  if(name==='mark'||name==='broad'&&!buzz) {
    const mature=name==='mark';
    for(let i=0;i<960;i++) {
      const theta=(rand()-.5)*2.94;
      const side=Math.sign(theta), temple=ramp(Math.abs(theta),.74,1.36);
      const phase=tau*rand(), arc=(.036+.204*rand())*lerp(-1,side,temple);
      const length=(.127+.422*rand())*(1-.57*temple);
      const lift=(2.69+10.11*rand()**2)*(1-.56*temple);
      const root=(3+9*rand()**1.53+2.6*Math.sin(theta*27))*(1-.44*temple);
      const path=[];
      for(let j=0;j<=10;j++) {
        const t=j*.1,w=Math.sin(Math.PI*t);
        const a=theta+arc*t+.021*w*Math.sin(phase+t*8);
        const pt=at(a,1-length*t);
        const h=(lift+.82*Math.sin(phase+t*9))*w+.92-1.92*t**4;
        pt.y+=root*(1-t)**3-h*(.81-.51*temple);
        pt.x+=h*Math.sin(a);pt.z+=h*Math.cos(a);
        path.push(pt);
      }
      const silver=mature&&rand()<.304*temple;
      const shade=silver?new THREE.Color(0xb9aaa1).multiplyScalar(.4+.44*rand()).toArray():fibres();
      paths.push({path,width:.18+.44*rand(),shade});
    }
  }
  if(croppedCut) shortLayers(p,name,mat,at,surface,finish,rand,paths,fibres);
  if(p.style==='bun') group.add(chignon(p,mat,surface,paths,rand,fibres));
  finish(wisps(p,paths,fine,true));
  function finish(mesh) {
    mesh.bind(skeleton,new THREE.Matrix4());
    mesh.frustumCulled=false;
    group.add(mesh);
  }
  if(name==='lori'||p.style==='long-straight'||p.style==='bob'){
    const ends=longHair(p,mat,sample,surface,finish,fibres,rand,at);
    finish(wisps(p,ends,fine,true));
  }
}

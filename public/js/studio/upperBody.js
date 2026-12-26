// A fitted, continuous jacket built from the studio's original Blender garment.
// One skin spans the chest and both sleeves, so the shoulder and elbow stay sewn
// together through a handshake. Each actor binds it to their own pose rig.
import * as THREE from 'three';
import { skinGrain } from './skin-detail.js';
import { trackPalm, readPalm, shadeHand, shadeLap } from './hand-contact.js';
import { buttonPattern, cutWool, dressFront } from './tailoring.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let pattern, cottonWeave;
const smooth = THREE.MathUtils.smoothstep;

function elbowPleats(geometry,body,knit) {
  const positions = geometry.attributes.position;
  const bell = (x,w) => Math.exp(-((x/w)**2));
  // Pressed cloth folds into a narrow valley with a softer raised edge.
  const crease = (d,r) => .66*bell(d-r*1.65,r*1.65) - bell(d,r);
  const cavity = new Float32Array(2*positions.count);
  // The pattern is lengthened after this step. All elbows still hinge
  // at y=.15 here. Only the drape past that point varies with arm length.
  const slack = .65+.72*smooth(body.sleeve-body.bicep,-.019,.16);
  geometry.morphAttributes.position = [1, -1].map(side => {
    const bias=side*.121+(body.turn*1.19+body.stoop-.07);
    const biasLength=(body.arm-.304)*.245+.0041*side;
    const compression=(knit?.82:1.07)*(.65+.41*slack);
    const deltas = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i) * side;
      const y = positions.getY(i);
      if (x < .137 || Math.abs(y - .15) > .123) continue;
      // Only sleeve vertices, never the adjacent side of the rib cage.
      const weights = geometry.attributes.skinWeight;
      const indices = geometry.attributes.skinIndex;
      let armWeight = 0;
      for (let lane = 0; lane < 4; lane++) {
        if (indices.getComponent(i, lane) !== 0) armWeight += weights.getComponent(i, lane);
      }
      const z = positions.getZ(i) + .006;
      if (armWeight < .01) continue;
      const u = x-.209;
      const dy = y-.150-.003*side;
      const interior = smooth(z, -.032, .024);
      const envelope = bell(dy,.089)*armWeight;
      const pitch = dy+.13*z+bias*u+.003*Math.sin(49*u+23*z+side);
      // A shallow fan of creases above and below the flexion line.
      // Terminate each at a different point along the outside seam.
      const first = pitch-.022-(.44+bias)*u-.48*side*z-biasLength;
      const second = pitch+.036+.29*u+.18*side*z;
      const gather = pitch-.069+.24*u+.28*z+.75*biasLength;
      const outer = pitch+.075-.49*u+.1*z+.44*biasLength;
      const fold = .0093*crease(first,.0055)*bell(u+.016,.063)
        + .0087*crease(second,.0059)*bell(u-.015,.056)
        + .0061*crease(gather,.0054)*bell(z-.019,.047)
        + .0053*crease(outer,.0062)*bell(u-.016,.052);
      // The outside of the elbow retains volume as the inside compresses.
      const back = 1-interior;
      const elbowPoint = .012*back*bell(dy-.004,.038);
      // Blending the two bone transforms shortens the radius through the
      // crook. Allow cloth to bridge that concavity instead of pinching in.
      const ease = (.006+.011*interior)*bell(dy,.046);
      const edge = bell(u-.045,.034);
      const pinch = edge*(.0060*crease(dy-.45*z-.002,.0056)
        +.0035*crease(dy+.46*z+.043-biasLength,.0064));
      // Keep the flatter weight-bearing surface of the outer elbow.
      const textile = (fold*(.22+.84*interior)+.83*pinch)*compression;
      const radial = (textile+elbowPoint+ease)*envelope;
      cavity[2*i]=Math.min(.55,Math.max(-.083,-textile*envelope*54));
      const size = Math.max(.016,Math.hypot(u,z));
      deltas[i * 3] = side * radial * u / size;
      deltas[i * 3 + 1] = -envelope * (.004*back+.38*fold);
      deltas[i * 3 + 2] = radial * z / size;
    }
    return new THREE.BufferAttribute(deltas, 3);
  });
  geometry.setAttribute('pleat',new THREE.BufferAttribute(cavity,2));
  geometry.morphTargetsRelative = true;
}

function garmentPattern() {
  if (!pattern) {
    pattern = new GLTFLoader().loadAsync('/models/cast/tailored.glb').then(({scene}) => {
      return scene.children[0].children;
    }).catch(() => []);
  }
  return pattern;
}

// Medallions alternate by half a repeat across the pale blue silk.
function patternedSilk() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#f1f7ff';
  c.fillRect(0,0,128,128);
  for (const [x,y] of [[32,32],[96,96]]) {
    c.save();
    c.translate(x,y);
    c.strokeStyle = '#33598b';
    c.lineWidth = 3;
    for (let i=0; i<4; i++) {
      c.beginPath();
      c.moveTo(0,4);
      c.bezierCurveTo(-17,16,0,16,0,26);
      c.bezierCurveTo(0,16,17,16,0,4);
      c.stroke();
      c.rotate(Math.PI/2);
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Approximate the soft loss of fill under the chin and between the sleeve
// and the ribs. Measure after skinning. As the elbow lifts the occlusion
// travels across the shirt and opens up along the side seam.
function garmentLight(spine,limbs) {
  const points=Array.from({length:9},()=>new THREE.Vector3());
  const head=spine.getObjectByName("actor-head");
  const arms=[limbs.handL,limbs.handR];
  function update() {
    head.updateWorldMatrix(true,false);
    points[8].set(0,-.039,.061).applyMatrix4(head.matrixWorld);
    for(let i=0;i<2;i++) {
      const hand=arms[i], elbow=hand.parent, j=4*i;
      hand.updateWorldMatrix(true,false);
      points[j+1].setFromMatrixPosition(elbow.matrixWorld);
      points[j].setFromMatrixPosition(elbow.parent.matrixWorld).lerp(points[j+1],.34);
      points[j+2].setFromMatrixPosition(hand.matrixWorld);
      points[j+3].set(0,-.122,.029).applyMatrix4(hand.matrixWorld);
    }
  }
  function apply(shader) {
    shader.uniforms.occluder={value:points};
    shader.vertexShader=`
      uniform vec3 occluder[9];
      varying float clothLight;
      float distanceToSleeve(vec3 p,vec3 a,vec3 b,float r) {
        vec3 ab=b-a;
        vec3 d=p-a-ab*clamp(dot(p-a,ab)/max(.0001,dot(ab,ab)),0.,1.);
        return smoothstep(r,r+.093,length(d));
      }
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 pCloth=(modelMatrix*vec4(transformed,1.)).xyz;
      float visibleFill=1.;
      for(int i=0;i<2;i++) {
        int j=i*4;
        float elbow=distanceToSleeve(pCloth,occluder[j],occluder[j+1],.049);
        float cuff=distanceToSleeve(pCloth,occluder[j+1],occluder[j+2],.038);
        float palm=distanceToSleeve(pCloth,occluder[j+2],occluder[j+3],.023);
        visibleFill=min(visibleFill,min(mix(.08,1.,elbow),min(cuff,palm)));
      }
      #ifdef USE_SKINNING
        // The sleeves themselves don't cast this shadow on their own surface.
        visibleFill=mix(visibleFill,1.,smoothstep(-.034,.013,seam.x));
      #endif
      float jawShadow=smoothstep(.031,.177,distance(pCloth,occluder[8]));
      clothLight=mix(.41,1.,visibleFill)*mix(.498,1.,jawShadow);
    `);
    shader.fragmentShader='varying float clothLight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
      #ifdef STANDARD
        // At grazing angles the rim light can wash the wool collar white.
        // Soften that lobe on the rough cloth, retaining silk and horn.
        vec3 clothSpec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        vec3 clothLimit=vec3(.043)+.21*diffuseColor.rgb;
        outgoingLight-=smoothstep(.61,.72,roughness)*clothSpec*(clothSpec/(clothLimit+clothSpec));
      #endif
      outgoingLight*=clothLight;
      #include <opaque_fragment>`);
  }
  return {update,apply};
}

// Keep the stitch lines attached to the cut pattern through elbow and
// shoulder motion. Filter them at distance to avoid a crawling dotted line.
function sewEdges(wool, look, light, body) {
  const compression=new THREE.Vector3();
  const pull=new THREE.Vector2();
  wool.userData.pull=pull;
  wool.userData.compression=compression;
  wool.onBeforeCompile = shader => {
    light.apply(shader);
    shader.uniforms.clothLoad={value:compression};
    shader.uniforms.advance={value:pull};
    shader.uniforms.fastening = {value:look.portrait==="daymond" ? -.066 : look.top==="dress" ? 1 : .005};
    shader.uniforms.sleeveFit = {value:new THREE.Vector2((body.arm-.304)*.245,body.sleeve-body.bicep)};
    shader.vertexShader = "attribute vec4 seam; attribute vec2 pleat; uniform vec2 advance; varying float flex; varying vec4 cut; varying float creaseShade;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        cut=seam;
        flex=position.x>0. ? morphTargetInfluences[0] : morphTargetInfluences[1];
        creaseShade=pleat.x*flex+pleat.y*(position.x>0. ? advance.x : advance.y);
      `);
    shader.fragmentShader = `
      ${skinGrain}
      uniform vec3 clothLoad;
      uniform float fastening;
      uniform vec2 sleeveFit;
      varying float flex;
      varying vec4 cut;
      varying float creaseShade;
      float welt(float offset, float scale) {
        float d = max(.0002, fwidth(offset));
        return (1.-smoothstep(.0001,scale+d*.73,abs(offset)))*min(1.,scale*1.65/d);
      }
      // Height in mm across a single pressed fold. A narrow trough and
      // its softer raised edge occupy opposite sides of the line.
      float tuck(float d, float width) {
        float t=d/width;
        float raised=(t-1.61)*.68;
        return .58*exp(-raised*raised)-exp(-t*t);
      }
    ` + shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float dart=abs(cut.y)-.093-.067*cut.w;
      float face=smoothstep(.0,.064,cut.z);
      float fasteningEdge = cut.y - fastening - .0007*sin(cut.w*34.);
      float taper = smoothstep(-.085,-.045,cut.w)*(1.-smoothstep(.125,.20,cut.w));
      float press = welt(cut.x,.0012);
      float shoulder = welt(cut.x-.003,.0014);
      float sleeve = smoothstep(.04,.076,cut.x);
      float cuff = welt(cut.w+.083,.001)*sleeve;
      float back = welt(cut.z+.006,.0016)*sleeve*(1.-smoothstep(.30,.40,cut.w));
      float upperBack = smoothstep(.058,.10,-cut.z)*(1.-sleeve);
      float waist = (cut.w-.149)/.175;
      float suppression=abs(cut.y)-.116+.034*exp(-waist*waist);
      float vent=welt(cut.y,.0019)+.72*welt(suppression,.0015);
      float raised=welt(cut.y-.0031,.0014)+.6*welt(suppression+.0026,.0013);
      float sideSeam=welt(dart,.00125)*smoothstep(.02,.068,cut.w)*(1.-smoothstep(.27,.34,cut.w));
      float centre=welt(fasteningEdge,.0023)*taper;
      float edge=welt(fasteningEdge-.003,.0018)*taper;
      // Deeper folds lose more skylight as the elbow closes. One row
      // of fine stitching follows the outside seam around the cuff.
      float seamThread=cut.z*530.+cut.y*361.;
      float stitch=.5+.5*cos(6.283*seamThread)*max(0.,1.-fwidth(seamThread));
      float lip=welt(cut.w+.086,.0013)*sleeve;
      // These short bias folds stay fixed to the wool pattern. At the
      // armpit they radiate toward the cap. At the elbow the inner pleats
      // close before the outer elbow takes the load.
      float u=abs(cut.y)-.21, v=cut.z+.006;
      float hand=sign(cut.y);
      float pitch=cut.w-.15-.004*hand-sleeveFit.x;
      float bias=.003*sin(53.*u+24.*v+hand)+.012*hand*v;
      float ease=.78+.38*smoothstep(.0,.15,sleeveFit.y);
      float inner=1.-smoothstep(-.038,.042,u);
      float depth=smoothstep(-.046,.043,v);
      float footprint=length(fwidth(cut.yzw));
      float crisp=1.-smoothstep(.0034,.015,footprint);
      // Short tufts in a brushed face catch light at different angles.
      // Keep the coarser, irregular yarn visible after the finest weave
      // has mipmapped away. All coordinates follow the original pattern.
      vec2 grainUv=vec2(cut.y+.59*cut.z,cut.w+.27*cut.z);
      float fleck=mottling(grainUv*vec2(468.,287.));
      float fibre=mottling(grainUv*vec2(138.,56.));
      float thread=mottling(grainUv*vec2(824.,106.));
      float strands=1.-smoothstep(.00042,.0026,footprint);
      float tuft=(.072*fibre+.128*fleck)*crisp+.16*thread*strands;
      diffuseColor.rgb*=1.+tuft;
      float crease=0.;
      if(sleeve>.001 && crisp>0.) {
        // As the cuff rises, spare cloth moves into the crook of the elbow.
        float band=pitch+.13*v+bias+.011*(1.-flex)*depth;
        float transverse=band-.022-.44*u-.48*hand*v;
        float outer=smoothstep(.004,.058,u);
        float pull=
          tuck(transverse,.0048)*(.41+.59*depth) +
          .87*tuck(band+.036+(.31+.119*hand)*u+.18*hand*v,.0045) +
          .68*tuck(band-.067+.34*u+.28*v,.0037)*depth +
          .55*tuck(band+.078-.52*u+.1*v,.0038)*(1.-inner*.63) +
          .64*tuck(pitch-.45*v-.002,.0043)*outer;
        float head=band-.129-.72*u+.18*v;
        float hanging=u-.011+.14*(cut.w-.34)+bias;
        float taperFold=1.-smoothstep(.025,.081,abs(cut.w-.318));
        float drag=inner*(tuck(head,.0062)+.57*tuck(head-.022,.004))+
          .63*taperFold*tuck(hanging,.0068)*depth;
        float cuffFold=tuck(cut.w-.068+.81*v+.41*u,.0054)
         +.73*tuck(cut.w-.042+.48*v+.21*u,.0036);
        // Wider folds roll over one another above the bent elbow.
        // The outer seam stays under tension and is comparatively smooth.
        float roll=pitch-.072+.32*hand*v-.69*u+bias;
        float stack=tuck(roll,.0084)+.78*tuck(roll+.048+.32*u-.51*v,.0077)
          +.64*tuck(roll-.041-.11*u+.32*v,.0063);
        float tension=1.-smoothstep(.04,.085,abs(v-.031));
        crease=crisp*sleeve*ease*(1.48*flex*pull*(.57+.43*depth)+.91*drag+.69*cuffFold
          +(.086+.93*flex)*stack*(.19+.81*tension));
      }
      // Compress the flank bearing the torso's weight. Fan the bias
      // creases out from the fastening and release them on standing.
      float pullSide=clothLoad.y*hand;
      float diagonal=cut.w-.099+(.36+.21*pullSide)*abs(cut.y-fastening)
        +.015*pullSide+.007*sin(41.*cut.y+clothLoad.z);
      float tension=(1.-sleeve)*crisp*face*smoothstep(.029,.11,abs(cut.y));
      crease+=tension*clothLoad.x*(.84+.37*pullSide)*(
        tuck(diagonal,.0068)+.71*tuck(diagonal-.038-.18*cut.y,.0056)
        +.42*tuck(diagonal+.033,.0053));
      // Radial drag lines from the armhole and the inside of the elbow
      // are wider than stitches and still read in the two-shot.
      float pit=cut.w-.245+(.53-.14*hand)*(abs(cut.y)-.14);
      float drape=(1.-sleeve)*face*smoothstep(.063,.142,abs(cut.y));
      float push=flex*crisp*drape*(1.-smoothstep(.304,.352,cut.w));
      crease+=push*(1.02*tuck(pit+.012,.0072)+.86*tuck(pit-.028-.12*hand*cut.y,.0054)
        +.48*tuck(pit+.041-.28*abs(cut.y-.12),.0045));
      // A bias line runs from the armhole toward the centre seam
      // when the shoulder advances. The vent remains pressed below.
      float balance=cut.w-.227-.72*(abs(cut.y)-.112)+.008*hand;
      float blade=smoothstep(.043,.146,abs(cut.y));
      float ventEnd=1.-smoothstep(-.112,.082,cut.w);
      crease+=upperBack*crisp*(blade*(.24+.39*flex)*(
        tuck(balance,.016)+.84*tuck(balance+.039+.13*cut.y,.011))
        +.63*ventEnd*tuck(cut.y-.018,.0074));
      float relief=crease-.64*press+.36*shoulder-.35*back-.41*cuff+.32*lip+.034*tuft;
      diffuseColor.rgb*=clamp(1.+.38*crease,.39,1.33);
      diffuseColor.rgb*=1.-creaseShade;
      diffuseColor.rgb*=1.-.42*press+.21*shoulder-.39*cuff-.34*back+.23*lip*stitch;
      diffuseColor.rgb*=1.-face*(.49*centre-.16*edge+.18*sideSeam);
      diffuseColor.rgb*=max(.16,1.-upperBack*(.42*vent-.23*raised+ventEnd*welt(cut.y,.0024)*.42));
      if (fastening>.9) {
        float frontHair=face*(1.-sleeve)*smoothstep(.304,.458,cut.w);
        float shoulderFall=1.-smoothstep(.019,.069,abs(abs(cut.y)-.107));
        float rib=cut.y*293.+cut.w*4.;
        float knit=cos(rib*6.283)*max(0.,1.-2.1*fwidth(rib));
        diffuseColor.rgb*=(1.-.50*frontHair*shoulderFall)*(1.+.145*knit);
        float gather=cut.w-.156-.023*hand-.12*abs(cut.y)+.01*sin(28.*cut.y);
        float fold=crisp*face*(1.-sleeve)*smoothstep(.023,.103,abs(cut.y))*
          (tuck(gather,.007)+.86*tuck(gather+.043+.27*cut.y,.005)+.66*tuck(gather-.03,.005));
        relief+=fold;
        diffuseColor.rgb*=clamp(1.+.34*fold,.51,1.24);
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 tx=dFdx(vViewPosition), ty=dFdy(vViewPosition);
      vec3 axisX=cross(ty,normal), axisY=cross(normal,tx);
      float denom=dot(tx,axisX);
      vec3 offset=axisX*dFdx(relief)+axisY*dFdy(relief);
      normal=normalize(normal+.00186*sign(denom)*offset/max(abs(denom),1.e-9));
    `).replace('#include <opaque_fragment>',`
      // The fine pile of brushed wool catches a broad grazing highlight.
      // Use the deformed normal so it travels with the bent sleeve.
      float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
      float nap=grazing*grazing*(.53+.47*max(dot(normal,vec3(-.6,.72,.35)),0.));
      outgoingLight+=(.013+.176*sqrt(max(vec3(0.),diffuseColor.rgb)))*nap*(1.+tuft);
      // A raking fill brings out the nap of black knitwear. An overhead
      // strip lights the projecting folds, leaving the valleys in shadow.
      float rake=max(dot(normal,normalize(vec3(-.43,.78,.42))),0.);
      float topLight=smoothstep(.18,.92,rake);
      outgoingLight+=vec3(.016,.016,.018)*topLight*(fastening>.9?1.0:.74)
        *(.73+.51*max(0.,crease)+tuft)*(1.-.45*creaseShade);
      outgoingLight*=clamp(1.+.082*crease+.41*tuft,.69,1.27);
      #include <opaque_fragment>
    `);
  };
}

// Trace the cut edge of this actor's coat in the same coordinates as
// the cotton cuff. The last rings are attached entirely to the forearm.
function sleeveTrim(geometry,side,body,buttons) {
  const {position,seam,skinIndex}=geometry.attributes;
  const forearm=side>0 ? 2 : 4;
  const coords=new Map(), edge=[];
  let end=Infinity;
  const joint=new THREE.Vector3(side*.2,.42-body.arm,-.006);
  for(let i=0;i<position.count;i++) {
    if(skinIndex.getX(i)!==forearm || seam.getW(i)>.005) continue;
    const p=new THREE.Vector3().fromBufferAttribute(position,i).sub(joint);
    coords.set(i,p);
    end=Math.min(end,seam.getW(i));
  }
  for(const [i,p] of coords) {
    if(seam.getW(i)===end) edge.push(p);
  }
  // Fold the wool inward and meet the linen. The cuff is an ellipse,
  // and the two sides of the hem finish at slightly different heights.
  const inside=[], index=[];
  edge.sort((a,b)=>Math.atan2(a.x,a.z)-Math.atan2(b.x,b.z));
  let opening=Infinity;
  for(const [i,p] of edge.entries()) {
    opening=Math.min(opening,Math.hypot(p.x,p.z));
    inside.push(p.x,p.y,p.z, p.x*.95,p.y+.0006,p.z*.95, p.x*.61,p.y+.008,p.z*.61);
    for(let j=0;j<2;j++) {
      const a=i*3+j, b=((i+1)%edge.length)*3+j;
      index.push(a,b,a+1,b,b+1,a+1);
    }
  }
  const lining=new THREE.BufferGeometry();
  lining.setAttribute('position',new THREE.Float32BufferAttribute(inside,3));
  lining.setIndex(index);
  lining.computeVertexNormals();
  if(buttons) {
    // Seat each button on the actual sleeve. The row follows its taper.
    const axis=new THREE.Vector3(side*.79,0,-.614).normalize();
    const point=new THREE.Vector3(), ray=new THREE.Ray(new THREE.Vector3(),axis);
    const matrix=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion()
      .setFromUnitVectors(new THREE.Vector3(0,1,0),axis));
    const triangles=geometry.index.array;
    for(let i=0;i<triangles.length;i+=3) {
      const a=coords.get(triangles[i]);
      if(!a) continue;
      const b=coords.get(triangles[i+1]),c=coords.get(triangles[i+2]);
      if(!b||!c) continue;
      for(let k=0;k<buttons.count;k++) {
        ray.origin.y=-.205+.012*k;
        if(ray.intersectTriangle(a,b,c,false,point)) {
          buttons.setMatrixAt(k,matrix.setPosition(point.addScaledVector(axis,.001)));
        }
      }
    }
  }
  return {lining,opening};
}

function wristCuff(elbow,side,style,cotton,opening) {
  const fine=style==='dress'||style==='blazer'||style==='turtleneck';
  // Fold back under the linen at the wrist, stitch a channel parallel to
  // the edge, then let the top half gather into the coat sleeve.
  const rows=[
    [.017,-.211,.22],[.026,-.225,.33],[.028,-.231,.49],[.029,-.232,.64],
    [.030,-.2326,.84],[.0314,-.232,.99],[.0318,-.231,.95],
    [.0319,-.2299,.96],[.0316,-.2293,.65],[.032,-.2286,.99],
    [.0322,-.227,.93],[.0327,-.222,.83],[.0337,-.218,.61],[.034,-.211,.39],[.034,-.204,.28]
  ];
  const geo=new THREE.LatheGeometry(rows.map(([r,h])=>new THREE.Vector2(r,h)),88);
  const {position,uv}=geo.attributes;
  const colors=[];
  for(let i=0;i<position.count;i++) {
    const a=2*Math.PI*uv.getX(i), t=side*a;
    const [radius,y,light]=rows[i%rows.length];
    const vent=Math.sin(.5*(t-1.93))**2;
    const placket=Math.exp(-vent*964);
    const tuck=Math.exp(-vent*68);
    const fold=.00065*Math.cos(6*t+24*y)+.00028*Math.sin(13*t-64*y)+.001*tuck-.001*placket;
    // Open the knit binding over the bones at the sides of the wrist.
    const stretch=fine?.00134*smooth(-y,.220,.230):0;
    // The upper edge of the cotton gathers under the turned wool.
    const loose=radius+fold+stretch;
    const r=loose<.032?loose:.032+.00121*Math.tanh((loose-.032)/.00121);
    const rise=.0026*Math.sin(t+.23)+.0012*Math.cos(3*t)+.004*tuck;
    position.setXYZ(i,r*Math.sin(a),y+rise,r*Math.cos(a)*.994);
    const value=light*(1-.53*placket-.12*tuck+.036*Math.sin(12*t+47*y));
    colors.push(value,value,value);
    uv.setXY(i,.052*a,(y+rise)*2);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  // The loom pattern wraps at the UV boundary, the lighting joins there.
  const {normal}=geo.attributes;
  for(let i=0;i<rows.length;i++) {
    const end=normal.count-rows.length+i;
    const n=new THREE.Vector3().fromBufferAttribute(normal,i)
      .add(new THREE.Vector3().fromBufferAttribute(normal,end)).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
    normal.setXYZ(end,n.x,n.y,n.z);
  }
  const cuff=new THREE.Mesh(geo,cotton);
  // Keep the gather inside the narrowest part of the hem.
  const fit=opening/.03378;
  cuff.scale.set(fit,1,fit);
  // The unadorned wrist can show a little more linen. Finish the
  // other sleeve short enough to leave the watch free to turn.
  if(side<0 && !fine) cuff.position.y=-.0058;
  cuff.name='Turned cuff';
  cuff.castShadow=cuff.receiveShadow=true;
  elbow.add(cuff);
}

export async function fitUpperBody({ spine, limbs, materials, look, body, mic, accent, stillNeeded }) {
  const pieces = await garmentPattern();
  if (!stillNeeded() || !pieces.length) return null;
  const bones = [spine, limbs.shoulderL, limbs.elbowL, limbs.shoulderR, limbs.elbowR];
  // The chest panel is measured in pattern space. Each sleeve hangs from
  // a rigid shoulder in metres. Give the forearm its own length along
  // the fabric grain so the turned edge ends at the wrist for every fit.
  const inverses = bones.map((bone,i) => {
    if (bone===spine) return new THREE.Matrix4();
    const lower=i%2===0;
    const side=i<3?1:-1;
    const shift=new THREE.Matrix4().makeTranslation(-side*.2,lower?body.arm-.42:-.42,.006);
    return new THREE.Matrix4().makeScale(1,lower?body.forearm/.25:1,1).multiply(shift);
  });
  // Sixth joint carries the back hem with the pelvis. Its bind pose
  // includes the shirt's fit but no bend or twist of the spine.
  bones.push(spine.parent);
  inverses.push(new THREE.Matrix4().makeScale(body.width,body.height,body.depth).setPosition(spine.position));
  const skeleton = new THREE.Skeleton(bones, inverses);
  const knit = look.top === 'dress' || look.top === 'turtleneck';
  const wool = (knit ? materials.sleeve : materials.jacket).clone();
  wool.vertexColors = true;
  wool.color.multiplyScalar(look.model === 'barbara' ? .75 : knit ? 1.86 : 1.38);
  wool.roughness = knit ? .77 : .74;
  const silk = new THREE.MeshStandardMaterial({color: look.tie || accent, roughness: .59});
  for (const material of [silk,materials.collar,materials.cuff]) {
    material.bumpMap=wool.bumpMap;
    material.bumpScale=.0005;
  }
  // Garment UVs are in pattern space. Resolve the cotton grain at portrait
  // distance, leaving the much finer threads for grazing highlights.
  const oxford=cottonWeave ??= wool.bumpMap.clone();
  oxford.repeat.set(4.22,3.18);
  for (const material of [materials.collar,materials.cuff]) {
    material.map=oxford;
    material.color.multiplyScalar(1.18);
  }
  const daymond = look.portrait === "daymond";
  if (daymond) {
    silk.map = patternedSilk();
    materials.cuff.color.set("#c5d7e3").multiplyScalar(1.18);
    materials.collar.color.copy(materials.cuff.color);
  }
  const light=garmentLight(spine,limbs);
  const start=spine.children.length;
  const geometry = pieces.find(part => part.name === 'Wool').geometry.clone();
  elbowPleats(geometry,body,knit);
  const edges=cutWool(geometry,body,look);
  const shell = new THREE.SkinnedMesh(geometry,wool);
  const moveFront=dressFront({spine,body,look,materials,mic,wool,silk,shell,edges});
  for(const piece of spine.children.slice(start)) {
    if(piece.isMesh)piece.material.onBeforeCompile=light.apply;
  }
  sewEdges(wool,look,light,body);
  const updateLap=shadeLap(spine.parent,limbs);
  const upper=new THREE.Vector3();
  const cotton=materials.cuff.clone();
  cotton.vertexColors=true;
  const cuffButtons=knit?null:buttonPattern(.0062,look.top==='blazer'?materials.gold:materials.shoe);
  for (const [elbow,side] of [[limbs.elbowL,1],[limbs.elbowR,-1]]) {
    const sleeve=new THREE.Group();
    sleeve.scale.y=body.forearm/.25;
    elbow.add(sleeve);
    const buttons=knit?null:new THREE.InstancedMesh(cuffButtons.geometry,cuffButtons.material,look.top==='blazer'?3:4);
    const {lining,opening}=sleeveTrim(geometry,side,body,buttons);
    wristCuff(sleeve,side,look.top,cotton,opening);
    const turning=new THREE.Mesh(lining,new THREE.MeshStandardMaterial({
      color:wool.color.clone().multiplyScalar(.36),roughness:.88,side:THREE.DoubleSide,
    }));
    turning.name="Sleeve lining";
    sleeve.add(turning);
    if (!buttons) continue;
    buttons.name='Sleeve buttons';
    sleeve.add(buttons);
  }
  shell.name = 'Tailored Wool';
  shell.bind(skeleton,new THREE.Matrix4());
  shell.frustumCulled = false;
  shell.castShadow = shell.receiveShadow = true;
  spine.add(shell);
  return {
    update(seatBlend) {
      moveFront?.(seatBlend);
      light.update();
      updateLap();
      const load=THREE.MathUtils.clamp(spine.rotation.x*2.4,-.45,1);
      wool.userData.compression.set(seatBlend*(.75+.47*load),
        THREE.MathUtils.clamp(-5*spine.rotation.z,-1,1),2.5*spine.rotation.y);
      shell.morphTargetInfluences[2] = seatBlend;
      for (const [index, joint] of [limbs.elbowL, limbs.elbowR].entries()) {
        const side=index===0?1:-1;
        upper.set(0,-1,0).applyQuaternion(joint.parent.quaternion);
        const forward=smooth(upper.z,.16,.67)*(1-seatBlend*.87);
        shell.morphTargetInfluences[(knit?5:7)+index]=forward;
        wool.userData.pull.setComponent(index,forward);
        const crease=smooth(.36+.41*load-side*spine.rotation.z*3.38,0,1);
        shell.morphTargetInfluences[knit ? 3+index : 5+index]=seatBlend*crease;
        // Rotation about the long axis rolls the forearm without bending it.
        const {x,z} = joint.quaternion;
        const bend = Math.acos(Math.max(-1, 1-2*(x*x+z*z)));
        shell.morphTargetInfluences[index] = smooth(bend, 0.18, 1.65);
        if(!knit) {
          const thigh = index===0 ? limbs.hipL : limbs.hipR;
          const flexion=spine.rotation.x-thigh.rotation.x;
          shell.morphTargetInfluences[3+index]=(1-seatBlend)*smooth(flexion,.15,.82);
        }
      }
    },
  };
}

function handSkin(skin,look,other,own,side) {
  const complexion=skin.clone();
  complexion.vertexColors=true;
  complexion.roughness=.71;
  complexion.color.multiplyScalar(1.10);
  const closing={value:0};
  complexion.userData.closing=closing;
  const polish=look.model==="barbara" ? "#af4656" : look.model==="lori" ? "#dea797" : "#c78c80";
  const natural=look.model!=="barbara"&&look.model!=="lori";
  const mature=["kevin","barbara","mark"].includes(look.model);
  // Surface detail is fixed to the rest mesh, including during a grasp.
  // Fade tiny structures away below a pixel so the hands don't shimmer.
  complexion.onBeforeCompile=shader=>{
    shader.uniforms.closing=closing;
    shader.uniforms.thumbSide={value:side};
    shader.uniforms.lacquer={value:new THREE.Color(polish)};
    shader.uniforms.coating={value:natural?.24:.81};
    shader.uniforms.textureDepth={value:mature?1:.51};
    shadeHand(shader,other,own);
    shader.vertexShader=`
      uniform float closing;
      attribute vec3 _nail;
      attribute vec4 _joint;
      varying vec4 jointUv;
      varying vec3 handPoint, nailUv;
    `+shader.vertexShader.replace("#include <begin_vertex>",
        `#include <begin_vertex>
        handPoint=position*1000.; nailUv=_nail; jointUv=_joint;
        // Only the soft pad stretches as it flattens onto the other
        // hand. Keep the nail bed compact on the distal phalanx.
        float thumb=smoothstep(17.,27.,handPoint.z);
        nailUv.xy*=1.+closing*mix(vec2(.094,.34),vec2(.14,.62),thumb);
        nailUv.y+=closing*mix(.031,-.13,thumb);`);
    shader.fragmentShader=`
      varying vec3 handPoint,nailUv;
      varying vec4 jointUv;
      varying float handShade;
      uniform vec3 lacquer;
      uniform float coating,textureDepth,thumbSide;
      ${skinGrain}
    `+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 skinUv=handPoint.xy+handPoint.z*vec2(.28,.62);
      float fine=1.-smoothstep(.41,1.8,length(fwidth(handPoint)));
      float grain=skinHash(floor(skinUv*2.35))-.5;
      float flush=mottling(skinUv*.17);
      float tone=mottling(skinUv*.49);
      float wrist=1.-smoothstep(-20.,14.,handPoint.y);
      diffuseColor.rgb*=mix(.55,1.,wrist);
      float uPalm=thumbSide*handPoint.x, depth=-handPoint.y;
      float dorsal=(1.-smoothstep(-4.,6.,handPoint.z))*(1.-smoothstep(87.,98.,depth))*wrist;
      // Follow the four rays of the hand pattern from the wrist to their
      // staggered knuckles. The rest mesh includes the 1.121 length fit.
      vec4 endX=vec4(-31.,-17.,-1.,16.);
      vec4 endY=vec4(62.,69.,74.,73.)*1.121;
      vec4 along=clamp(depth/endY,0.,1.);
      vec4 strand=uPalm-endX*(.50+.50*along);
      vec4 reach=depth-endY;
      vec4 arc=exp(-strand*strand*.047-reach*reach*.00099);
      float tendon=dorsal*dot(arc,vec4(.53,.86,.91,.72));
      vec4 tips=exp(-strand*strand*.018-reach*reach*.011);
      float heads=dorsal*dot(tips,vec4(.81,.89,1.,.95));
      float capillary=sin(.167*skinUv.x+.093*skinUv.y+2.22*mottling(skinUv*.057));
      float vein=exp(-capillary*capillary*13.)*dorsal*textureDepth*(1.-smoothstep(42.,84.,depth));
      float pores=mottling(skinUv*1.43);
      float freckle=smoothstep(.23,.46,mottling(skinUv*.35))*textureDepth;
      float lines=cos(skinUv.y*3.8+sin(skinUv.x*.57)+2.*flush)*fine;
      diffuseColor.rgb*=1.+flush*vec3(.125,.198,.22)+.126*tone+.185*fine*grain+.072*textureDepth*tendon;
      diffuseColor.rgb*=1.-.18*freckle-vec3(.174,.052,.018)*vein+.031*lines*textureDepth
        +vec3(.078,-.042,-.037)*heads;
      // Two independently tracked joint pads per finger. Filter their
      // shallow skin folds out as the camera pulls away.
      float creaseDist = abs(jointUv.y)<abs(jointUv.z) ? jointUv.y : jointUv.z;
      float padFade = jointUv.w * (1.-smoothstep(3.2,8.,abs(jointUv.x)));
      float ridge = creaseDist-.033*jointUv.x*jointUv.x + .3*tone+.25*flush;
      float focus = 1.-smoothstep(.25,2.1,fwidth(creaseDist));
      float recess = exp(-ridge*ridge*4.1)+.69*exp(-pow(abs(ridge+1.37)*2.4,2.))+
        .56*exp(-pow(abs(ridge-1.62)*2.5,2.));
      diffuseColor.rgb*=1.-padFade*(vec3(.058,.137,.132)*exp(-ridge*ridge*.045)+.29*focus*recess);
      // Two transverse folds and the arc around the thenar eminence.
      // Mirror the coordinates, so the crease follows either thumb.
      float palmSide=smoothstep(1.,11.,handPoint.z)*(1.-jointUv.w);
      float palmArea=palmSide*smoothstep(3.,18.,depth)*(1.-smoothstep(74.,91.,depth));
      float high=depth-65.-.31*uPalm+.004*uPalm*uPalm+1.48*flush;
      float middle=depth-49.-.32*uPalm-.009*uPalm*uPalm+1.03*flush;
      float heel=uPalm+.4-.0109*(depth-28.)*(depth-28.)+.87*flush;
      float folds=exp(-high*high*.61)*(1.-smoothstep(4.,18.,uPalm))
        +.98*exp(-middle*middle*.72)*smoothstep(-28.,-9.,uPalm)
        +.97*exp(-heel*heel*.57)*(1.-smoothstep(58.,72.,depth));
      float gather=palmArea*(.49+.51*fine)*folds;
      diffuseColor.rgb*=1.+palmSide*vec3(.147,.103,.121)
        -vec3(.159,.258,.236)*gather;
      vec2 plate=abs(nailUv.xy);
      float rim=pow(plate.x,2.65)+pow(plate.y,2.65);
      float facing=1.-smoothstep(.94,1.54,nailUv.z);
      float nail=facing*(1.-smoothstep(.69,1.08,rim));
      float cuticle=exp(-abs(rim-.98)*6.3)*facing;
      // A translucent nail bed, a paler half-moon above the cuticle
      // and a thin free edge. A polish coat only shows a little of these.
      float moon=1.-smoothstep(.23,.50,length(nailUv.xy*vec2(.75,1.)-vec2(0.,-1.03)));
      float tip=smoothstep(.59,.83,nailUv.y+.17*pow(plate.x,2.));
      vec3 pigment=mix(diffuseColor.rgb*vec3(1.12,1.05,1.19),lacquer,coating);
      pigment+=vec3(.171,.139,.091)*(tip+.57*moon)*(1.-coating);
      pigment*=1.-.11*rim;
      diffuseColor.rgb=mix(diffuseColor.rgb,pigment,nail)*(1.-.21*cuticle);
      // Warm the narrow penumbra of a fingertip in contact.
      diffuseColor.rgb*=mix(vec3(1.),vec3(handShade),vec3(.88,.97,1.));
    `).replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor+.073*tone,.49-.25*coating,nail);
    `).replace("#include <normal_fragment_maps>",`
      #include <normal_fragment_maps>
      // Perturb the nail plate and fine knuckle creases in screen space.
      // Subpixel changes fade with distance to prevent moving highlights.
      float height=(nail*(1.-.55*plate.x*plate.x)-.35*cuticle-.28*padFade*recess
        +.081*pores+.083*textureDepth*lines-1.12*gather)*fine + (.82*vein+1.21*tendon)*textureDepth+1.38*heads;
      vec3 tx=dFdx(vViewPosition),ty=dFdy(vViewPosition);
      vec3 u=cross(ty,normal), v=cross(normal,tx);
      float det=dot(tx,u);
      normal=normalize(normal+.00033*sign(det)*(u*dFdx(height)+v*dFdy(height))/max(abs(det),1.e-8));
    `).replace("#include <opaque_fragment>",`
      // Warm diffuse light through the fingers and beneath the cuff.
      // Retain the contact darkening where the two palms overlap.
      float exposure=dot(reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.001)),vec3(.24,.64,.12));
      float rimLight=1.-abs(dot(normal,normalize(vViewPosition)));
      outgoingLight+=diffuseColor.rgb*vec3(.136,.077,.056)*(1.-smoothstep(.14,.88,exposure))
        *(1.+.44*rimLight)*(1.-.75*nail);
      outgoingLight*=mix(.79,1.,handShade);
      #include <opaque_fragment>
    `);
  };
  return complexion;
}

// The two patterns are immutable. Each actor gets their own skeleton,
// joint scales, material and independent expression weights. Sharing
// the pattern lets the GPU keep just one copy of each hand's shape data.
function handPattern(geometry) {
  // A cloned BufferGeometry can share userData with its source. Check
  // the actual buffers so loading the writer first can't mark the
  // founder's unbound right hand as already skinned.
  if (geometry.hasAttribute("skinIndex") && geometry.hasAttribute("skinWeight")) return geometry;
  const {position}=geometry.attributes;
  const indices=new Uint16Array(position.count*4);
  const weights=new Float32Array(position.count*4);
  // The palm follows the wrist, the sleeve end follows the forearm.
  for (let i=0;i<position.count;i++) {
    const weight=smooth(position.getY(i),-.033,.016);
    indices[i*4+1]=1;
    weights[i*4]=1-weight;
    weights[i*4+1]=weight;
  }
  geometry.setAttribute("skinIndex",new THREE.BufferAttribute(indices,4));
  geometry.setAttribute("skinWeight",new THREE.BufferAttribute(weights,4));
  return geometry;
}

// On a pen grip the pad of the thumb still meets the index, while
// the other three fingers fold behind the barrel and rest on the paper.
// Keep this local to the writer so no shared hand or handshake is edited.
function writingHand(source) {
  const g=source.geometry.clone();
  const {pinch,grip}=source.morphTargetDictionary;
  const p=g.attributes.position;
  for (const key of ['position','normal']) {
    const shapes=g.morphAttributes[key];
    const writing=shapes[pinch].clone();
    const a=shapes[pinch], b=shapes[grip];
    for(let i=0;i<p.count;i++) {
      const finger=smooth(p.getX(i),-.013,-.006)*smooth(-p.getY(i),.072,.095);
      const w=finger*(.63+.13*smooth(p.getX(i),.006,.022));
      for(let j=0;j<3;j++) {
        const k=i*3+j;
        writing.array[k]=THREE.MathUtils.lerp(a.array[k],b.array[k],w);
      }
    }
    writing.name='write';
    shapes.push(writing);
  }
  return g;
}

export async function fitHands(palms, skin, look, stillNeeded) {
  const pieces = await garmentPattern();
  if (!stillNeeded()) return;
  for (const palm of palms) {
    const other=palms.find(part=>part!==palm);
    const contacts=Array.from({length:14},()=>new THREE.Vector3());
    const own=Array.from({length:14},()=>new THREE.Vector3());
    const complexion=handSkin(skin,look,contacts,own,palm.side);
    const source = pieces.find(piece => piece.name === (palm.side > 0 ? "HandL" : "HandR"));
    if (!source) continue;
    const writer=(look.model==='mark'||look.portrait==='mark') && palm.side===-1;
    const pattern=handPattern(source.geometry);
    const geometry=writer ? writingHand(source) : pattern;
    const hand = new THREE.SkinnedMesh(geometry, complexion);
    // GLTFLoader gives the pose names to the mesh, not its vertex buffers.
    // Cloning the writer's pattern otherwise leaves numeric keys for every
    // gesture except "write" and a permanently extended hand at the deal.
    hand.morphTargetDictionary={...source.morphTargetDictionary};
    if(writer) hand.morphTargetDictionary.write=geometry.morphAttributes.position.length-1;
    hand.name = "Anatomical " + source.name;
    hand.castShadow = hand.receiveShadow = true;
    hand.frustumCulled = false;
    palm.hand.add(hand);
    const skeleton=new THREE.Skeleton([palm.hand,palm.radius],[new THREE.Matrix4(),new THREE.Matrix4()]);
    hand.bind(skeleton,new THREE.Matrix4());
    palm.track=trackPalm(palm,geometry);
    // Sample after both actors have moved. The same shadows work through
    // the approach, the grasp and the release of a handshake.
    hand.onBeforeRender=()=>{
      const partner=palm.partner;
      const grasp=hand.morphTargetInfluences[hand.morphTargetDictionary.handshake];
      complexion.userData.closing.value=grasp;
      const meeting=partner && grasp>.24;
      readPalm(meeting?partner:other.hand,contacts);
      readPalm(palm.hand,own);
    };
    palm.anatomical = hand;
  }
}

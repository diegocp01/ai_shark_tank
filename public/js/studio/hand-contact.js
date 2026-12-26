// Very short range occlusion. The two palm capsules and five digits move
// with the anatomical hand even with no shadow map or screen-space pass.
import * as THREE from 'three';
import { legSurface } from './skin-detail.js';

const palms = new WeakMap();
const patterns = new WeakMap();
// Centres in the unposed left-hand pattern, millimetres. The ten
// digit samples follow the joints and fingertips. Four more sit along
// the radial and ulnar edges of the hand, where the other pads land.
const stations = [
  [0,-16,1], [-3,-65,2], [-26,-65,1], [16,-71,1],
  [29,-52,25], [34,-85,35], [17,-102,3], [16,-147,12],
  [-2,-106,1], [-4,-157,13], [-17,-101,0], [-20,-146,12],
  [-29,-86,3], [-28,-115,16],
  [18,-9,-12], [14,-34,-11], [-27,-17,-5], [-25,-65,-6],
];
export const GRIP_SAMPLES = stations.length;

// Average the local displacement on the ring around each station once
// for the imported pattern. Each instance then needs just 18 weighted
// points, independent of the resolution of its hand mesh.
function samplePattern(geometry, side) {
  if (patterns.has(geometry)) return patterns.get(geometry);
  const vertex = new THREE.Vector3(), movement = new THREE.Vector3();
  const position = geometry.attributes.position;
  const shapes = geometry.morphAttributes.position;
  const samples = stations.map(([x,y,z], i) => {
    const origin = new THREE.Vector3(side*x,y,z).multiplyScalar(.001);
    const deltas = shapes.map(() => new THREE.Vector3());
    const extent = i < 4 ? .017 : .012;
    let sum = 0;
    for (let k = 0; k < position.count; k++) {
      vertex.fromBufferAttribute(position,k);
      const w = 1 - vertex.distanceToSquared(origin)/(extent*extent);
      if (w <= 0) continue;
      sum += w*w;
      shapes.forEach((shape, j) => {
        movement.fromBufferAttribute(shape,k);
        if (!geometry.morphTargetsRelative) movement.sub(vertex);
        deltas[j].addScaledVector(movement,w*w);
      });
    }
    if (sum > 0) for (const delta of deltas) delta.divideScalar(sum);
    return {origin, deltas};
  });
  patterns.set(geometry, samples);
  return samples;
}

export function trackPalm(palm, geometry) {
  const samples = samplePattern(geometry, palm.side);
  const points = samples.map(() => new THREE.Vector3());
  palms.set(palm.hand, points);
  return () => {
    const weights = palm.anatomical.morphTargetInfluences;
    palm.hand.updateWorldMatrix(true,false);
    for (let i = 0; i < samples.length; i++) {
      const {origin, deltas} = samples[i];
      const p = points[i].copy(origin);
      for (let k = 0; k < deltas.length; k++) {
        if (weights[k]) p.addScaledVector(deltas[k], weights[k]);
      }
      p.applyMatrix4(palm.hand.matrixWorld);
    }
  };
}

export function readPalm(joint, points, offset = 0, count = 14) {
  const source = palms.get(joint);
  if (source) {
    for (let i = 0; i < count; i++) points[offset+i].copy(source[i]);
  } else {
    for (let i = 0; i < count; i++) points[offset+i].setFromMatrixPosition(joint.matrixWorld);
  }
}

// The diffuse shadow is wider than a physical finger. The closest edge
// carries a much tighter contact, particularly along a row of fingertips.
const distanceField = `
  float padLight(vec3 p, vec3 a, vec3 b, float radius) {
    vec3 d=b-a;
    float t=clamp(dot(p-a,d)/max(.00001,dot(d,d)),0.,1.);
    float gap=length(a+t*d-p);
    return .72*smoothstep(radius*.75,radius*2.,gap)
          +.28*smoothstep(radius*.9,radius*3.35,gap);
  }
`;

export function shadeHand(shader, points, own) {
  shader.uniforms.opposite = {value:points};
  shader.uniforms.digits = {value:own};
  shader.vertexShader = distanceField + `
    uniform vec3 opposite[${GRIP_SAMPLES}], digits[14];
    varying float handShade;
    // Only a pad above the tangent plane can shade this point. In
    // particular, a finger should not cast a shadow on its own nail.
    float betweenFingers(vec3 p, vec3 n, vec3 a, vec3 b, float radius) {
      vec3 axis=b-a;
      vec3 delta=a-p+axis*clamp(dot(p-a,axis)/max(1.e-7,dot(axis,axis)),0.,1.);
      float gap=max(length(delta),.00001);
      return (1.-smoothstep(.85,2.6,gap/radius))*smoothstep(-.04,.72,dot(n,delta)/gap);
    }
  ` + shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    vec3 handPos=(modelMatrix*vec4(transformed,1.)).xyz;
    vec3 outward=inverseTransformDirection(transformedNormal,viewMatrix);
    float shade=padLight(handPos,opposite[0],opposite[1],.023);
    float contact=0.;
    if(distance(handPos,opposite[1]) < .165) {
      shade=min(shade,padLight(handPos,opposite[2],opposite[3],.016));
      // The palm centre can be behind the skin while a thumb rests on
      // top. Test the local tangent at the closest pad on each finger.
      for(int j=4;j<14;j+=2) {
        float radius=j==4?.014:.0107;
        float light=padLight(handPos,opposite[j],opposite[j+1],radius);
        shade=min(shade,light);
        vec3 toward=opposite[j+1]-handPos;
        float side=dot(outward,toward)/max(.00001,length(toward));
        contact=max(contact,(1.-light)*smoothstep(-.09,.53,side));
      }
    }
    // An overlying finger occludes the palm underneath, with less
    // darkening on the back of the finger that faces the studio lights.
    float side=dot(outward,normalize(opposite[1]-handPos+vec3(.00001)));
    float fold=0.;
    for(int j=4;j<14;j+=2) {
      fold=max(fold,betweenFingers(handPos,outward,digits[j],digits[j+1],j==4?.011:.0086));
    }
    handShade=mix(.51,.21,smoothstep(-.69,.49,side))*(1.-shade)+shade;
    handShade*=(1.-.53*fold)*(1.-.54*contact);
    // The finger pads wrap over the two edges of the other palm. Track
    // those surfaces too, so the inner thumb picks up the same shadow
    // that its pad casts onto the other person's hand.
    if (closing > .35) {
      float rim=min(padLight(handPos,opposite[14],opposite[15],.0078),
                    padLight(handPos,opposite[16],opposite[17],.0059));
      handShade*=mix(1.,.32+.68*rim,smoothstep(.35,.94,closing));
    }
  `);
}

export function shadeLap(pelvis,limbs) {
  const pads = Array.from({length:28}, () => new THREE.Vector3());
  function contacts(shader) {
    shader.uniforms.pads = {value:pads};
    shader.vertexShader = distanceField + `
      uniform vec3 pads[28];
      varying float contactLight;
      float lapShadow(vec3 p, int i) {
        if(distance(p,pads[i+1]) > .165) return 1.;
        // The small contact beneath each pad meets a softer penumbra
        // under the arch of the hand. Sum the contributions of adjacent
        // fingers so a small gap between them does not light up the lap.
        float palm=padLight(p,pads[i],pads[i+1],.033);
        float base=padLight(p,pads[i+2],pads[i+3],.030);
        float light=min(palm,base);
        float shadow=0.;
        for(int j=4;j<14;j+=2) {
          float digit=padLight(p,pads[i+j],pads[i+j+1],j==4?.016:.014);
          light=min(light,digit);
          shadow+=1.-digit;
        }
        return (.11+.89*light)*exp2(-.38*shadow-.44*(2.-palm-base));
      }
    ` + shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 lapPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      contactLight=.17+.83*lapShadow(lapPoint,0)*lapShadow(lapPoint,14);
    `);
    shader.fragmentShader = 'varying float contactLight;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', 'outgoingLight *= contactLight;\n#include <opaque_fragment>');
  }
  pelvis.traverse(node => {
    if (node.name==='Leg') node.material.onBeforeCompile = shader => {
      contacts(shader);
      legSurface(shader);
    };
    else if (['Pressed trousers','Pencil skirt'].includes(node.name)) node.material.onBeforeCompile = contacts;
  });
  return () => {
    readPalm(limbs.handL,pads);
    readPalm(limbs.handR,pads,14);
  };
}

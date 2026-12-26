import * as THREE from 'three';
import { skinGrain } from './skin-detail.js';
import { portraits } from './cast-landmarks.js';

// The supplied guide includes soft, frontal lighting. Preserve its variation
// in pigment, but let the scene lights form the planes and specular lobes.
// Every lookup stays in the neutral skin frame as the jaw and brows move.
export function portraitMaterial(atlas,p) {
  const material=new THREE.MeshPhongMaterial({
    map:atlas, vertexColors:true, side:THREE.DoubleSide,
    specular:0x201e1c, shininess:26,
  });
  material.userData.portrait=true;
  const scale=p.mm*.001;
  const centre=.011+(p.eyeLine-p.lips[3][4])*scale;
  const radius=(p.lips[1]+p.lips[2])*.5*scale;
  const vermilion=new THREE.Vector4(centre,radius,p.lips[4]*scale,p.lips[5]*scale);
  material.onBeforeCompile=shader=>{
    shader.uniforms.mouthFit={value:vermilion};
    shader.uniforms.templeHair={value:p===portraits.kevin ? 1 : p===portraits.daymond ? -1 : 0};
    shader.vertexShader = `
      attribute vec3 patchUv;
      attribute vec3 cheekUv;
      varying vec3 sideMap;
      varying vec3 cheekMap;
      varying vec3 restPoint;
      attribute vec3 lidChart;
      varying vec3 lidMap;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      sideMap = patchUv;
      cheekMap = cheekUv;
      restPoint = position;
      #ifdef USE_MORPHTARGETS
        lidMap=vec3(lidChart.xy,lidChart.z*smoothstep(.23,.95,morphTargetInfluences[4]));
      #else
        lidMap=vec3(0.);
      #endif
    `);
    shader.fragmentShader = skinGrain+`
      varying vec3 sideMap;
      varying vec3 cheekMap;
      varying vec3 restPoint;
      varying vec3 lidMap;
      uniform vec4 mouthFit;
      uniform float templeHair;

      // Neighbouring slices share the same corners. A pore is a point in
      // the volume, even at a grazing angle on the crown or below the ear.
      float tissueField(vec3 q) {
        vec2 cell=q.xy+floor(q.z)*vec2(13.,17.);
        return mix(mottling(cell),mottling(cell+vec2(13.,17.)),smoothstep(0.,1.,fract(q.z)));
      }

      // Turn fine pigment variation into relief in the tangent plane of
      // the deformed surface. There is no shared UV tangent at an ear seam.
      vec3 skinNormal(vec3 n, vec3 v, float height) {
        vec3 x=dFdx(v), y=dFdy(v);
        vec3 a=cross(y,n), b=cross(n,x);
        float area=dot(x,a);
        vec3 slope=sign(area)*(a*dFdx(height)+b*dFdy(height))/max(1.e-11,abs(area));
        return normalize(n-slope*min(1.,.155/(length(slope)+.00001)));
      }
    `+shader.fragmentShader.replace('#include <map_fragment>', `
      float lateral=sideMap.z;
      float front=1.-lateral;
      float density=length(fwidth(restPoint))*1000.;
      float fine=1.-smoothstep(.35,1.65,density);
      vec3 local=1000.*restPoint;
      // Move the texture across the temple in the sagittal plane instead
      // of stretching the last column of the portrait around the skull.
      vec2 st=vec2(local.x+.68*local.z,local.y-.23*local.z+.17*local.x);
      vec2 lateralST=vec2(local.z-.27*local.x,local.y+.12*local.z);
      float tissue=mottling(st*.23);
      float detail=tissueField(local*1.24+2.21*tissue);
      float pore=tissueField(local.zxy*2.38);
      float fleck=tissueField(.49*local);
      // Borrow broad colour from the cheeks. Fine colour on the sides is
      // generated locally, so no patch of forehead gets folded into a
      // visible swirl when the jaw turns away from the camera.
      float level=clamp(log2(max(1.,density*1.63)),1.43,3.7);
      vec4 lateralSkin=mix(textureLod(map,sideMap.xy,level),
                           textureLod(map,cheekMap.xy,level),cheekMap.z);
      vec4 pigment=mix(texture2D(map,vMapUv,-.43),lateralSkin,lateral);
      vec3 softColour=textureLod(map,vMapUv,2.24).rgb;
      vec3 fibre=clamp(pigment.rgb-softColour,vec3(-.078),vec3(.078))*front;
      pigment.rgb=max(vec3(.001),pigment.rgb+fibre*.31*fine);
      if(lidMap.z>0.) pigment.rgb=mix(pigment.rgb,textureLod(map,lidMap.xy,1.64).rgb,lidMap.z*.91);
      float grain=(detail*.85+pore*.53)*fine;
      float speckles=smoothstep(.301,.462,fleck)*fine;
      pigment.rgb*=1.+(.153+.24*lateral)*grain
        +(.038+.082*lateral)*tissue+vec3(.061,.107,.158)*fleck*(.26+1.22*lateral)
        -vec3(.18,.27,.31)*speckles*(.21+lateral);
      if (templeHair!=0.) {
        float rear=1.-smoothstep(-89.,-24.,local.z);
        float edge=-2.+.51*local.z+8.*rear;
        float rise=60.-.27*abs(local.z+19.)+4.*tissue;
        float cap=smoothstep(edge-11.,edge+18.,local.y)*(1.-smoothstep(rise-22.,rise+7.,local.y));
        cap*=1.-smoothstep(11.,35.,local.z+6.*tissue);
        if (templeHair>0.) {
          float fibre=mottling(vec2(1.74*(lateralST.x-.71*lateralST.y)+1.57*tissue,.31*lateralST.y));
          vec3 silver=vec3(.19,.174,.164)*(1.+.91*fibre*fine);
          pigment.rgb=mix(pigment.rgb,silver,.49*cap);
        } else {
          float follicles=smoothstep(.105,.35,detail-.39*pore);
          pigment.rgb*=1.-cap*(.052+.25*fine*follicles);
        }
      }
      diffuseColor*=pigment;
      float lipY=restPoint.y-mouthFit.x;
      float lipDist=length(vec2(restPoint.x/mouthFit.y,lipY/(lipY>0.?mouthFit.z:mouthFit.w)));
      float lip=(1.-smoothstep(.61,1.08,lipDist))*smoothstep(.046,.07,restPoint.z);
      float neck=1.-smoothstep(-.138,-.085,restPoint.y);
      float ear=smoothstep(.052,.077,abs(restPoint.x))*(1.-smoothstep(.022,.061,restPoint.z));
      float nose=smoothstep(.079,.101,restPoint.z);
      float height=.000035*grain+.000185*dot(fibre,vec3(.3,.55,.15))*fine;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=skinNormal(normal,-vViewPosition,height);
      float oil=(.77+.42*nose+lip*.91+.17*lateral+.245*tissue)*(1.-.53*neck);
      specularStrength*=oil;
    `).replace('#include <opaque_fragment>', `
      // Shoulder, forehead and the side of a face all see the same pools
      // of light. Roll off overlapping spots, keeping a warm diffuse floor
      // where the ear, cheek and nose turn away from the key.
      vec3 n=normal;
      vec3 albedo=max(diffuseColor.rgb,vec3(.0001));
      vec3 direct=reflectedLight.directDiffuse/albedo;
      vec3 fill=reflectedLight.indirectDiffuse/albedo;
      vec3 wrap=vec3(.284,.254,.253)+fill*.69;
      vec3 light=wrap+1.29*direct/(1.+.60*direct);
      float turn=1.-abs(dot(n,normalize(vViewPosition)));
      float scatter=turn*turn*(1.-neck*.68);
      vec3 sheen=reflectedLight.directSpecular;
      outgoingLight=albedo*light+.102*sheen/(.105+sheen);
      outgoingLight+=scatter*(vec3(.016,.012,.009)+ear*vec3(.062,.011,.005));
      outgoingLight*=mix(vec3(1.),vec3(.85,.814,.795),neck);
      #include <opaque_fragment>
    `);
  };
  return material;
}

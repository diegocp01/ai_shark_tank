// Backlit reef sharks in the water on either side of the walk-in.
// One mesh and one draw call. Units are fractions of total length.
import * as THREE from 'three';

export function reefShark() {
  const vertices=[], indices=[], colors=[];
  const back=new THREE.Color('#174063'), flank=new THREE.Color('#286786');
  const underside=new THREE.Color('#709aa8'), tip=new THREE.Color('#10283e');
  const temp=new THREE.Color();
  function section(count,sides,point) {
    const start=vertices.length/3;
    for(let i=0;i<count;i++) {
      for(let j=0;j<sides;j++) {
        const a=2*Math.PI*j/sides;
        const [x,y,z,color]=point(i,Math.cos(a),Math.sin(a));
        vertices.push(x,y,z);
        colors.push(color.r,color.g,color.b);
        if (!i) continue;
        const p=start+i*sides+j,q=start+i*sides+(j+1)%sides;
        indices.push(p-sides,q-sides,q,p-sides,q,p);
      }
    }
  }
  // Nose to peduncle. The flattened snout broadens into the gills,
  // followed by the deep chest and a slight lift into the caudal fin.
  const stations=[
    [.455,.001,0,0],[.449,.001,.007,.014],[.432,.002,.015,.028],
    [.403,.002,.024,.039],[.36,.001,.036,.051],[.314,.002,.046,.058],
    [.255,.004,.057,.064],[.18,.006,.065,.066],[.083,.007,.068,.064],
    [-.014,.009,.066,.06],[-.108,.011,.055,.048],[-.201,.013,.037,.033],
    [-.269,.013,.026,.022],[-.318,.014,.017,.014],[-.349,.016,.023,.012],
    [-.372,.024,.012,.008],[-.385,.03,0,0],
  ];
  section(stations.length,32,(i,u,v)=>{
    const [x,y,h,w]=stations[i];
    const white=1-THREE.MathUtils.smoothstep(u,-.55,-.21);
    temp.copy(back).lerp(flank,.74*(1-u*u)).lerp(underside,white);
    return [x,y+h*u,w*v,temp];
  });
  // Each row describes the leading edge, trailing edge, span and half
  // thickness of a foil. Both lobes of the tail share the same root.
  function foil(rows,side=0,drop=0) {
    section(rows.length,12,(i,u,v)=>{
      const [lead,trail,h,r]=rows[i];
      const s=i/(rows.length-1);
      const x=THREE.MathUtils.lerp(trail,lead,.5+.5*u);
      temp.copy(flank).lerp(back,.83*s).lerp(tip,THREE.MathUtils.smoothstep(s,.66,1));
      return side ? [x,drop-h*.36+r*v,side*h,temp] : [x,h,r*v,temp];
    });
  }
  foil([[.127,-.034,.057,.014],[.094,-.008,.079,.011],[.067,-.009,.108,.007],
    [.031,-.021,.14,.005],[-.018,-.047,.169,.002],[-.073,-.073,.188,0]]);
  foil([[-.194,-.257,.03,.007],[-.223,-.25,.06,.004],[-.262,-.262,.077,0]]);
  foil([[-.327,-.381,.007,.014],[-.351,-.411,.042,.011],[-.386,-.423,.074,.008],
    [-.424,-.45,.115,.006],[-.472,-.51,.153,.004],[-.511,-.526,.185,.002],[-.545,-.545,.201,0]]);
  foil([[-.329,-.391,.018,.012],[-.355,-.398,-.013,.009],[-.391,-.417,-.055,.005],
    [-.452,-.452,-.118,0]]);
  for(const s of [-1,1]) {
    foil([[.28,.129,.024,.011],[.24,.126,.071,.011],[.202,.113,.099,.008],
      [.135,.08,.141,.006],[.062,.026,.185,.004],[-.02,-.02,.219,0]],s,-.015);
    foil([[-.069,-.146,.022,.007],[-.1,-.144,.055,.004],[-.176,-.176,.078,0]],s,-.024);
    const eye=new THREE.Color('#041021');
    section(9,12,(i,u,v)=>{
      const depth=Math.sin(Math.PI*i/8);
      return [.384+.006*u*depth,.008+.005*v*depth,s*(.044-.003*Math.cos(Math.PI*i/8)),eye];
    });
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const shafts=`
  float glimmer(vec2 p, float t) {
    p+=.37*vec2(sin(p.y*2.71+t),sin(p.x*2.12-t));
    float light=sin(p.x*3.+.93*t)+sin(p.y*4.-1.07*t)+sin((p.x-p.y)*4.81+.45*t);
    return .036/(light*light+.036);
  }
`;

export function populateAquarium(hall,water,floor) {
  const clock={value:0};
  const hide=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  hide.onBeforeCompile=shader=>{
    shader.uniforms.tide=clock;
    const varyings='uniform float tide; varying vec3 local; varying float along;\n';
    shader.vertexShader=varyings+'attribute float phase;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        local=position;
        float lengthwise=.455-position.x;
        float stroke=phase+tide*(3.38+sin(phase)*.41)-lengthwise*5.21;
        // A travelling lateral wave, strongest at the free tip of the tail.
        float amplitude=.106*pow(max(0.,(lengthwise-.12)*1.14),2.);
        transformed.z+=amplitude*sin(stroke);
        transformed.x+=amplitude*.27*sin(stroke)*sin(stroke);
        along=(instanceMatrix*vec4(transformed,1.)).x;
      `);
    shader.fragmentShader=varyings+shafts+
      shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        // The tank ends behind the jambs. Keep the animal at full scale
        // while the snout, body and tail pass out of sight in sequence.
        if(along<8.65 || along>17.56) discard;
        float gill=local.x-local.y*.17+4.*local.y*local.y;
        float fold=abs(fract((gill-.287)*94.)-.5);
        if(gill>.287 && gill<.34 && abs(local.y+.006)<.021) {
          diffuseColor.rgb*=mix(.41,1.,smoothstep(.0,.18,fold));
        }
        float dappling=glimmer(14.*local.xz+local.y*4.,tide*1.33);
        diffuseColor.rgb*=.72+.45*dappling*smoothstep(-.02,.05,local.y);
      `);
  };
  const routes=[
    // Initial x, height, depth, length, metres per second, yaw, phase.
    [12.64,1.62,1.91,2.43,-.80,.16,.28],
    [12.42,1.12,-1.83,1.96,.70,.08,2.2],
    [15.23,1.93,-1.64,1.37,-.53,-.19,4],
    [14.57,.76,2.02,1.19,.44,.18,5.3],
  ];
  const geo=reefShark();
  geo.setAttribute('phase',new THREE.InstancedBufferAttribute(new Float32Array(routes.map(r=>r[6])),1));
  const school=new THREE.InstancedMesh(geo,hide,routes.length);
  school.name='Reef sharks';
  school.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  school.boundingSphere=new THREE.Sphere(new THREE.Vector3(13.1,1.45,0),5.6);
  hall.add(school);
  const transform=new THREE.Object3D();
  // Soft moving caustics on the far side of the water, reflected in
  // the walkway at grazing angles. Both lights use the show's clock.
  for (const material of [water,floor]) {
    material.customProgramCacheKey=()=>material===water?'water':'walkway';
    material.onBeforeCompile=shader=>{
      shader.uniforms.tide=clock;
      shader.vertexShader='varying vec3 hallP;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        hallP=(modelMatrix * vec4(position,1.)).xyz;
      `);
      shader.fragmentShader='uniform float tide; varying vec3 hallP;\n'+shafts+
        shader.fragmentShader.replace('#include <opaque_fragment>',(material===water?`
          float h=smoothstep(.14,2.97,hallP.y);
          vec2 p=vec2(hallP.x+hallP.z-.21*hallP.y,hallP.y);
          if (hallP.y>2.898) p.y+=.55*hallP.z;
          float glow=glimmer(p*vec2(1.71,6.)+tide*.08,tide*.55);
          float beam=.5+.5*sin(p.x*8.+sin(2.49*p.x+tide*.3)+tide*.4);
          outgoingLight*=.86+.11*beam+glow*h*h*.42;
          outgoingLight+=vec3(.08,.24,.24)*(pow(h,5.)+.048*beam);
          if (hallP.y>2.898) outgoingLight=mix(vec3(.025,.134,.18),vec3(.28,.75,.8),glow);
        `:`
          vec2 p=hallP.xz;
          float edge=smoothstep(.2,1.12,abs(p.y));
          float light=glimmer(p*vec2(2.1,5.7),tide*.67);
          float strip=fract((p.x-9.1)/1.32+.5)-.5;
          float seam=smoothstep(0.,.013,abs(strip));
          float reflection=.56+.20*cos(4.8*p.x)+.26*exp(-26.*strip*strip);
          outgoingLight*=.83+.17*seam;
          outgoingLight+=vec3(.011,.061,.091)*(.27+edge)*(reflection+.22*light);
          if(abs(p.y)>1.09) {
            outgoingLight=vec3(.003,.021,.033)*(.64+light*.5+.31*sin(9.*p.x+3.*p.y));
          }
        `)+'\n#include <opaque_fragment>');
    };
  }
  let started=null;
  return (time,founderX)=>{
    if (founderX==null) started=null;
    else started ??= time;
    const t=clock.value=started===null?0:time-started;
    for(let i=0;i<routes.length;i++) {
      const [initial,y,z,length,speed,angle,a]=routes[i];
      const x=7+THREE.MathUtils.euclideanModulo(initial-7+t*speed,12.2);
      const bob=t*.83+a;
      transform.position.set(x,y+.074*Math.sin(bob),z+.09*Math.cos(bob));
      transform.rotation.set(.09*Math.sin(bob),angle+(speed>0?0:Math.PI)+.085*Math.sin(t*1.47+a),.033*Math.cos(bob));
      transform.scale.setScalar(length);
      transform.updateMatrix();
      school.setMatrixAt(i,transform.matrix);
    }
    school.instanceMatrix.needsUpdate=true;
  };
}

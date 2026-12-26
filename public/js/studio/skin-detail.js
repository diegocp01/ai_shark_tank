// Shared, non-repeating pigmentation in the skin's unposed coordinates.
export const skinGrain = `
  float skinHash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+19.19);
    return fract((q.x+q.y)*q.z);
  }
  float mottling(vec2 p) {
    vec2 b=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(skinHash(b),skinHash(b+vec2(1,0)),f.x),
               mix(skinHash(b+vec2(0,1)),skinHash(b+vec2(1)),f.x),f.y)-.5;
  }
`;

// The knee flexes by updating the position buffer. Keep a material-space
// copy of the original points so pores and tendons stay on the same skin.
export function legSurface(shader) {
  shader.vertexShader = `
    attribute vec3 restLeg;
    varying vec3 shin;
  ` + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n shin=restLeg*1000.;');
  shader.fragmentShader = skinGrain + `
    varying vec3 shin;
    float softBand(float d, float r) { return exp(-d*d/(r*r)); }
  ` + shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec2 st=shin.xy+shin.z*vec2(.36,-.24);
    float local=1.-smoothstep(.56,2.9,length(fwidth(shin)));
    float grain=skinHash(floor(st*2.44))-.5;
    float tone=mottling(st*.137);
    float flush=mottling(st*.047);
    float colour=sin(7.*tone+shin.x*.5);
    float front=smoothstep(-6.,54.,shin.z);
    float cap=-shin.y-419.;
    float knee=softBand(cap,47.)*front;
    float bone=softBand(shin.x-.048*cap,12.)*softBand(cap-112.,111.);
    float fold=cap-31.+.021*shin.x*shin.x+1.33*tone;
    float crease=(softBand(fold,1.28)+.42*softBand(fold-4.,1.1))*front*softBand(shin.x,24.);
    float speckle=smoothstep(.29,.47,mottling(st*.41+23.));
    diffuseColor.rgb*=1.+.102*local*grain+.079*tone+vec3(.091,.154,.188)*flush
      -.133*speckle*local+.052*bone*front-vec3(.046,.091,.096)*crease;
    diffuseColor.rgb*=1.+vec3(.046,-.024,-.048)*knee+colour*.016*knee*local;
  `).replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+.086+.072*tone-.07*knee,.42,.82);
  `);
}

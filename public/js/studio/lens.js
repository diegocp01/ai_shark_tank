// Reuse the beauty pass depth texture for lens falloff and contact shadows.
// Depth is reconstructed in metres to keep feet grounded in both wide and
// telephoto shots. Foreground samples cannot bleed into the background.
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

const vertexShader = `
  varying vec2 uvFrame;
  void main() {
    uvFrame=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

const frame = `
  varying vec2 uvFrame;
  uniform sampler2D tDiffuse,depthMap;
  uniform vec2 clip;
  uniform float focusMeters;
  float distanceFor(float z) {
    return clip.x*clip.y/(clip.y+z*(clip.x-clip.y));
  }
  float distanceAt(vec2 uv) {
    return distanceFor(texture2D(depthMap,uv).r);
  }`;

// Filter in linear light before spreading the distant highlights into discs.
// Average each 4x4 footprint with a focus mask in alpha. A dark suit or a
// lock of hair should never contribute to a patch of sky behind the speaker.
function distantLayer() {
  return new ShaderPass({
    uniforms:{
      tDiffuse:{value:null},depthMap:{value:null},
      clip:{value:new THREE.Vector2()},focusMeters:{value:2},
    },
    vertexShader,
    fragmentShader:`
      ${frame}
      void main() {
        // Pair each colour with its own depth, even on an odd-sized buffer.
        // Bilinear colour can otherwise pull the nearer side across an edge.
        ivec2 size=textureSize(tDiffuse,0);
        ivec2 start=ivec2(uvFrame*vec2(size))-ivec2(2);
        vec4 accum=vec4(0.);
        for(int y=0;y<4;y++) for(int x=0;x<4;x++) {
          ivec2 p=clamp(start+ivec2(x,y),ivec2(0),size-ivec2(1));
          float z=texelFetch(depthMap,p,0).r;
          float w=smoothstep(.26,.92,distanceFor(z)-focusMeters);
          accum+=vec4(texelFetch(tDiffuse,p,0).rgb,1.)*w;
        }
        gl_FragColor=accum/16.;
      }`,
  });
}

// Integrate the aperture on the small masked image. At full resolution a
// sparse gather leaves a copy of the window pattern at each sample point.
function aperturePass() {
  return new ShaderPass({
    uniforms:{
      tDiffuse:{value:null},depthMap:{value:null},clip:{value:new THREE.Vector2()},
      focusMeters:{value:2},radius:{value:new THREE.Vector2()},
    },
    vertexShader,
    fragmentShader:`
      ${frame}
      uniform vec2 radius;
      void main() {
        vec4 sum=texture2D(tDiffuse,uvFrame);
        float coc=smoothstep(.22,1.83,distanceAt(uvFrame)-focusMeters);
        if(coc>.002){
          vec2 dir=vec2(.28,.96);
          for(int i=0;i<60;i++) {
            dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
            vec2 p=uvFrame+dir*radius*coc*sqrt((float(i)+1.0)/61.);
            sum+=texture2D(tDiffuse,p);
          }
          sum*=1./61.;
        }
        gl_FragColor=sum;
      }`,
  });
}

export class PortraitFocusPass extends ShaderPass {
  constructor(camera) {
    super({
      uniforms: {
        tDiffuse: { value: null }, depthMap: { value: null }, distant: {value:null},
        clip: { value: new THREE.Vector2(camera.near,camera.far) },
        pixel: { value: new THREE.Vector2() }, focusMeters: { value: 2 },
        lens: { value: new THREE.Vector2() },
      },
      vertexShader,
      fragmentShader: `
        ${frame}
        uniform sampler2D distant;
        uniform vec2 pixel, lens;
        vec3 pointAt(vec2 uv, float d) {
          return vec3((uv - .5) * d * lens.x / pixel, -d);
        }
        void main() {
          float center = distanceAt(uvFrame);
          // Blur accelerates on the near side of focus. A shoulder close
          // to the lens should fall away faster than the set behind a face.
          float focusError = abs(center - focusMeters) * max(1.,focusMeters/center);
          float blur = smoothstep(.22, 1.83, focusError) * lens.y;
          vec3 source = texture2D(tDiffuse,uvFrame).rgb;
          bool farBlur = center>focusMeters && lens.y>.005;
          float weight = 1.;
          vec3 sum = source;
          vec3 pos = pointAt(uvFrame, center);
          vec3 normal = normalize(cross(dFdx(pos), dFdy(pos)) + vec3(0.,0.,1e-10));
          // Depth steps across silhouettes give an invalid local normal.
          // Reject those fragments and soften contacts with the lens.
          float local=(1.-smoothstep(.014,.075,fwidth(center)))*(1.-smoothstep(.0005,.0037,blur));
          float occlusion = 0.;
          float radius = min(.049,.089/(center*lens.x));
          vec2 dir = vec2(.28,.96);
          const int taps = 16;
          for (int i = 0; i < taps; i++) {
            float n = (float(i)+.5)/float(taps);
            dir = mat2(-.73737,-.67549,.67549,-.73737)*dir;
            vec2 offset = dir * pixel;
            if(local>0.) {
              vec2 p = uvFrame + offset * radius * (.047 + n*n);
              vec3 v = pointAt(p,distanceAt(p))-pos;
              float r = max(.0001,length(v));
              float horizon = max(0.,dot(v,normal)/r-.135);
              occlusion += horizon * (1.-smoothstep(.012,.115,r)) * smoothstep(.0005,.003,r);
            }
            if(blur>.0002 && !farBlur) {
              vec2 uv = uvFrame + offset * sqrt(n) * blur;
              float w = smoothstep(-.43,-.09,distanceAt(uv)-center);
              sum += texture2D(tDiffuse,uv).rgb*w;
              weight += w;
            }
          }
          vec3 color = sum/weight;
          if(farBlur && blur>.0002) {
            vec4 layer=texture2D(distant,uvFrame);
            float mask=smoothstep(.019,.24,layer.a)*smoothstep(.0002,.0036,blur);
            color=mix(source,layer.rgb/max(.019,layer.a),mask);
          }
          color *= max(.46,1.-occlusion*local*(1.81/float(taps)));
          vec2 frame = (uvFrame-.5)*vec2(1.13,.87);
          color *= 1.-.31*smoothstep(.055,.54,dot(frame,frame));
          gl_FragColor = vec4(color,1.);
        }`,
    });
    this.camera3D=camera;
    this.prefilter=distantLayer();
    this.farTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
    this.aperture=aperturePass();
    this.discs=this.farTarget.clone();
    this.uniforms.distant.value=this.discs.texture;
  }
  render(renderer,writeBuffer,readBuffer,...args) {
    this.uniforms.depthMap.value=readBuffer.depthTexture;
    this.uniforms.pixel.value.set(readBuffer.height/readBuffer.width,1);
    this.uniforms.lens.value.x=2*Math.tan(this.camera3D.fov*Math.PI/360);
    if(this.uniforms.lens.value.y>.005) {
      this.farTarget.setSize(Math.ceil(readBuffer.width/4),Math.ceil(readBuffer.height/4));
      this.discs.setSize(this.farTarget.width,this.farTarget.height);
      for(const layer of [this.prefilter.uniforms,this.aperture.uniforms]) {
        layer.clip.value.copy(this.uniforms.clip.value);
        layer.focusMeters.value=this.uniforms.focusMeters.value;
        layer.depthMap.value=readBuffer.depthTexture;
      }
      this.aperture.uniforms.radius.value.copy(this.uniforms.pixel.value).multiplyScalar(this.uniforms.lens.value.y);
      this.prefilter.render(renderer,this.farTarget,readBuffer);
      this.aperture.render(renderer,this.discs,this.farTarget);
    }
    super.render(renderer,writeBuffer,readBuffer,...args);
  }
  dispose() {
    this.prefilter.dispose();
    this.aperture.dispose();
    this.discs.dispose();
    this.farTarget.dispose();
    super.dispose();
  }
}

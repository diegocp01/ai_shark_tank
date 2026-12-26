// Reuse the beauty pass depth texture for lens falloff and contact shadows.
// Depth is reconstructed in metres to keep feet grounded in both wide and
// telephoto shots. Foreground samples cannot bleed into the background.
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export class PortraitFocusPass extends ShaderPass {
  constructor(camera) {
    super({
      uniforms: {
        tDiffuse: { value: null }, depthMap: { value: null },
        clip: { value: new THREE.Vector2(camera.near,camera.far) },
        pixel: { value: new THREE.Vector2() }, focusMeters: { value: 2 },
        lens: { value: new THREE.Vector2() },
      },
      vertexShader: `
        varying vec2 uvFrame;
        void main() {
          uvFrame = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, depthMap;
        uniform vec2 pixel, clip, lens;
        uniform float focusMeters;
        varying vec2 uvFrame;
        float distanceAt(vec2 uv) {
          float z = texture2D(depthMap, uv).r;
          return clip.x * clip.y / (clip.y + z * (clip.x - clip.y));
        }
        vec3 pointAt(vec2 uv, float d) {
          return vec3((uv - .5) * d * lens.x / pixel, -d);
        }
        void main() {
          float center = distanceAt(uvFrame);
          // Blur accelerates on the near side of focus. A shoulder close
          // to the lens should fall away faster than the set behind a face.
          float focusError = abs(center - focusMeters) * max(1.,focusMeters/center);
          float blur = smoothstep(.22, 1.83, focusError) * lens.y;
          vec3 sum = texture2D(tDiffuse, uvFrame).rgb;
          float weight = 1.;
          vec3 pos = pointAt(uvFrame, center);
          vec3 normal = normalize(cross(dFdx(pos), dFdy(pos)) + vec3(0.,0.,1e-10));
          float occlusion = 0.;
          float radius = min(.049,.089/(center*lens.x));
          vec2 dir = vec2(.28,.96);
          const int taps = 16;
          for (int i = 0; i < taps; i++) {
            float n = (float(i)+.5)/float(taps);
            dir = mat2(-.73737,-.67549,.67549,-.73737)*dir;
            vec2 offset = dir * pixel;
            vec2 p = uvFrame + offset * radius * (.087 + n*n);
            vec3 v = pointAt(p,distanceAt(p))-pos;
            float r = max(.0001,length(v));
            float horizon = max(0.,dot(v,normal)/r-.135);
            occlusion += horizon * (1.-smoothstep(.01,.145,r)) * smoothstep(.0005,.003,r);
            if(blur>.0002) {
              vec2 uv = uvFrame + offset * sqrt(n) * blur;
              float w = smoothstep(-.43, -.09, distanceAt(uv) - center);
              sum += texture2D(tDiffuse, uv).rgb * w;
              weight += w;
            }
          }
          vec3 color = sum/weight;
          color *= max(.44,1.-occlusion*(1.91/float(taps)));
          vec2 frame = (uvFrame-.5)*vec2(1.13,.87);
          color *= 1.-.31*smoothstep(.055,.54,dot(frame,frame));
          gl_FragColor = vec4(color,1.);
        }`,
    });
    this.camera3D=camera;
  }
  render(renderer,writeBuffer,readBuffer,...args) {
    this.uniforms.depthMap.value=readBuffer.depthTexture;
    this.uniforms.pixel.value.set(readBuffer.height/readBuffer.width,1);
    this.uniforms.lens.value.x=2*Math.tan(this.camera3D.fov*Math.PI/360);
    super.render(renderer,writeBuffer,readBuffer,...args);
  }
}

// Use the existing beauty pass's depth buffer to soften scenery behind the
// interview subject. Taps on the wrong side of a silhouette are discarded.
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export class PortraitFocusPass extends ShaderPass {
  constructor(camera) {
    super({
      uniforms: {
        tDiffuse: { value: null }, depthMap: { value: null },
        clip: { value: new THREE.Vector2(camera.near, camera.far) },
        pixel: { value: new THREE.Vector2() }, focusMeters: { value: 2 },
      },
      vertexShader: `
        varying vec2 uvFrame;
        void main() {
          uvFrame = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, depthMap;
        uniform vec2 pixel, clip;
        uniform float focusMeters;
        varying vec2 uvFrame;
        float distanceAt(vec2 uv) {
          float z = texture2D(depthMap, uv).r;
          return clip.x * clip.y / (clip.y + z * (clip.x - clip.y));
        }
        void main() {
          float center = distanceAt(uvFrame);
          float blur = smoothstep(0.3, 2.2, abs(center - focusMeters)) * 0.0038;
          vec3 sum = texture2D(tDiffuse, uvFrame).rgb;
          float weight = 1.;
          for (int i = 0; i < 12; i++) {
            float n = float(i) + 0.5;
            vec2 disk = vec2(cos(n * 2.4), sin(n * 2.4)) * sqrt(n / 12.);
            vec2 uv = uvFrame + disk * blur * pixel;
            float w = smoothstep(-0.55, -0.12, distanceAt(uv) - center);
            sum += texture2D(tDiffuse, uv).rgb * w;
            weight += w;
          }
          gl_FragColor = vec4(sum / weight, 1.);
        }`,
    });
  }
  render(renderer, writeBuffer, readBuffer, ...args) {
    this.uniforms.depthMap.value = readBuffer.depthTexture;
    this.uniforms.pixel.value.set(readBuffer.height / readBuffer.width, 1);
    super.render(renderer, writeBuffer, readBuffer, ...args);
  }
}

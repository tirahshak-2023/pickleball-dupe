import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Ambient occlusion that skips see-through things (chain-link, leaf cards,
// overlays), which would otherwise shade as if they were solid walls.
class CourtAO extends GTAOPass {
  _overrideVisibility() {
    super._overrideVisibility();
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      const m = o.material;
      if (!o.visible || !m || Array.isArray(m)) return;
      if (o.userData.noAO || m.transparent || m.alphaTest > 0) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

// Broadcast-camera look: a little extra colour and contrast, warm highlights,
// cool shadows, a soft vignette and very fine grain. Runs after tone mapping.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.22 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 1.05);
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);
      col += vec3(0.014, 0.006, -0.01) * smoothstep(0.5, 1.0, l);
      col += vec3(-0.006, 0.0, 0.01) * (1.0 - smoothstep(0.0, 0.4, l));
      vec2 d = vUv - 0.5;
      d.x *= 1.3;
      col *= 1.0 - uVignette * smoothstep(0.25, 0.9, length(d));
      col += (hash(vUv * 1024.0 + uTime) - 0.5) * 0.01;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

// Long-lens depth of field for the TV shots: a gather blur whose radius
// follows each pixel's distance from the focal plane (scatter-as-gather, so
// a blurred background can't smear over a sharp subject in front of it).
const DofShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2(1e-3, 1e-3) },
    uFocus: { value: 5 }, uAperture: { value: 0 }, uMaxBlur: { value: 14 }, uNear: { value: 0.1 }, uFar: { value: 3000 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uTexel;
    uniform float uFocus, uAperture, uMaxBlur, uNear, uFar;
    varying vec2 vUv;
    float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
    float coc(float z) { return min(uMaxBlur, uAperture * abs(1.0 - uFocus / z)); }
    void main() {
      // nearest depth around the pixel, so antialiased edges (part subject,
      // part background) stay sharp with the subject instead of smearing
      float zc = viewZ(vUv);
      zc = min(zc, viewZ(vUv + vec2(uTexel.x, 0.0)));
      zc = min(zc, viewZ(vUv - vec2(uTexel.x, 0.0)));
      zc = min(zc, viewZ(vUv + vec2(0.0, uTexel.y)));
      zc = min(zc, viewZ(vUv - vec2(0.0, uTexel.y)));
      float cc = coc(zc);
      vec3 sum = texture2D(tDiffuse, vUv).rgb;
      float wsum = 1.0;
      for (int i = 0; i < 28; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / 28.0) * uMaxBlur;
        float a = fi * 2.39996323;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float zs = viewZ(uv);
        float reach = zs > zc ? min(coc(zs), cc) : coc(zs);
        float w = smoothstep(r - 1.5, r, reach);
        sum += texture2D(tDiffuse, uv).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(sum / wsum, 1.0);
    }`,
};

// Bloom bright-pass: only the energy above the threshold glows (so sunlit
// lines and shirts stay crisp while glints flare), and the open sky, which is
// missing from the AO depth buffer, is left out so it can't haze the picture.
const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform float luminosityThreshold;
  uniform float maxExcess;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float e = clamp(l - luminosityThreshold, 0.0, maxExcess);
    float sky = step(0.99999, texture2D(tDepth, vUv).x) * (1.0 - smoothstep(12.0, 20.0, l));
    gl_FragColor = vec4(c * (e / max(l, 1e-4)) * (1.0 - sky), 1.0);
  }`;

export class Post {
  constructor(renderer, scene, camera, quality = { ratio: 1.5, maxRatio: 2, samples: 4, ao: true, bloom: true }) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    this.maxRatio = Math.min(window.devicePixelRatio || 1, quality.maxRatio);
    this.ratio = Math.min(this.maxRatio, quality.ratio);
    renderer.setPixelRatio(this.ratio);

    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.samples });
    const composer = new EffectComposer(renderer, target);
    composer.setPixelRatio(this.ratio);
    composer.setSize(size.x, size.y);
    composer.addPass(new RenderPass(scene, camera));

    this.ao = new CourtAO(scene, camera, size.x, size.y);
    this.ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1 });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    this.ao.blendIntensity = 0.9;
    composer.addPass(this.ao);

    this.dof = new ShaderPass(DofShader);
    this.dof.uniforms.tDepth.value = this.ao.depthTexture;
    this.dof.uniforms.uNear.value = camera.near;
    this.dof.uniforms.uFar.value = camera.far;
    this.dof.enabled = false;
    composer.addPass(this.dof);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.4, 1.8);
    const bright = this.bloom.materialHighPassFilter;
    bright.uniforms.tDepth = { value: this.ao.depthTexture };
    bright.uniforms.maxExcess = { value: 3 };
    bright.fragmentShader = BRIGHT_FRAG;
    bright.needsUpdate = true;
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    this.composer = composer;

    this.t = 0;
    this.acc = 0;
    this.frames = 0;
    this.setQuality(quality);
  }

  setQuality(q) {
    this.q = q;
    this.ao.enabled = !!q.ao;
    const n = q.ao === 'light' ? 6 : 12;
    this.ao.updateGtaoMaterial({ samples: n });
    this.ao.updatePdMaterial({ samples: n });
    this.bloom.enabled = !!q.bloom;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== q.samples) { rt.samples = q.samples; rt.dispose(); }
    }
    this.maxRatio = Math.min(window.devicePixelRatio || 1, q.maxRatio);
    const r = Math.min(this.maxRatio, q.ratio);
    if (r !== this.ratio) {
      this.ratio = r;
      this.renderer.setPixelRatio(r);
      this.composer.setPixelRatio(r);
    }
  }

  setSize(w, h) {
    this.composer.setSize(w, h);
  }

  // Focus distance in metres; aperture as blur (in fractions of the screen
  // height) for something infinitely far away. 0 turns it off.
  setDof(focus, aperture) {
    // the blur reads the AO pass's depth, so it needs AO switched on
    this.dof.enabled = aperture > 0 && this.ao.enabled;
    if (!this.dof.enabled) return;
    const size = this.renderer.getDrawingBufferSize(this._size || (this._size = new THREE.Vector2()));
    const u = this.dof.uniforms;
    u.uFocus.value = focus;
    u.uAperture.value = aperture * size.y;
    u.uMaxBlur.value = Math.min(18, 0.016 * size.y);
    u.uTexel.value.set(1 / size.x, 1 / size.y);
  }

  render(dt) {
    this.t += dt;
    this.grade.uniforms.uTime.value = this.t % 100;
    this.composer.render(dt);
    this.adapt(dt);
  }

  // Trade resolution for frame rate when the GPU can't keep up.
  adapt(dt) {
    if (this.t < 4) return;
    this.acc += dt;
    this.frames++;
    if (this.acc < 2) return;
    const avg = this.acc / this.frames;
    this.acc = 0;
    this.frames = 0;
    let r = this.ratio;
    if (avg > 0.021) r = Math.max(0.6, r - 0.25);
    else if (avg < 0.0095) r = Math.min(this.maxRatio, r + 0.25);
    if (r === this.ratio) return;
    this.ratio = r;
    this.renderer.setPixelRatio(r);
    this.composer.setPixelRatio(r);
  }
}

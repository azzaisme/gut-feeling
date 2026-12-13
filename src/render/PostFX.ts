/**
 * Restrained soft bloom for High only (spec §12.3; never on Low or Medium — docs/DECISIONS.md
 * performance rule: on Medium it measurably doubled software-rendered frame time, see PERFORMANCE.md). Cost: the scene renders into one full-size RGBA8 target, then three tiny passes at 1/4
 * resolution (bright → blur H → blur V) and one composite to the screen — 4 extra draw calls, no
 * HDR targets, no mip chain.
 *
 * No new scene shader variants: the scene target is flagged like an XR target, so three.js keeps
 * tone mapping and sRGB output *in the scene materials* exactly as when drawing to the screen —
 * the same program cache keys on every tier, so switching Low ↔ Medium never compiles a material.
 * The bloom works on the display-ready (tone-mapped, sRGB) image; the composite only adds the
 * blurred highlights back. The three post programs are compiled in the boot warm-up.
 */
import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class PostFX {
  private readonly sceneRT: WebGLRenderTarget;
  private readonly a: WebGLRenderTarget;
  private readonly b: WebGLRenderTarget;
  private readonly quad: Mesh;
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly bright: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly composite: ShaderMaterial;
  private readonly size = new Vector2();
  /** Bloom strength (restrained; raised slightly during the ending). */
  intensity = 0.55;

  constructor() {
    this.sceneRT = new WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
    this.sceneRT.texture.colorSpace = SRGBColorSpace;
    // three.js keeps tone mapping + output colour space for XR targets; mark ours the same way so
    // the scene's programs are identical to the direct-to-screen path (no recompiles per tier).
    (this.sceneRT as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.a = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.b = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.bright = new ShaderMaterial({
      uniforms: { tSrc: { value: null as Texture | null }, uTexel: { value: new Vector2() } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
        void main() {
          // 4-tap box downsample, then a soft-knee threshold on display luma.
          vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
                 + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
          c *= 0.25;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float k = smoothstep(0.58, 0.95, l);
          gl_FragColor = vec4(c * k, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.blur = new ShaderMaterial({
      uniforms: { tSrc: { value: null as Texture | null }, uDir: { value: new Vector2() } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb * 0.2270;
          c += (texture2D(tSrc, vUv + uDir * 1.3846).rgb + texture2D(tSrc, vUv - uDir * 1.3846).rgb) * 0.3162;
          c += (texture2D(tSrc, vUv + uDir * 3.2308).rgb + texture2D(tSrc, vUv - uDir * 3.2308).rgb) * 0.0703;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.composite = new ShaderMaterial({
      uniforms: { tScene: { value: this.sceneRT.texture }, tBloom: { value: this.b.texture }, uIntensity: { value: this.intensity } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uIntensity; varying vec2 vUv;
        void main() {
          vec3 s = texture2D(tScene, vUv).rgb;
          vec3 b = texture2D(tBloom, vUv).rgb;
          // Screen blend: highlights glow without clipping the image or washing out darks.
          vec3 c = 1.0 - (1.0 - s) * (1.0 - b * uIntensity);
          // M10 grade: a touch more saturation, warm lifted shadows and a soft vignette.
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.14);
          c += vec3(0.035, 0.012, 0.01) * (1.0 - l);
          vec2 vq = vUv - 0.5;
          c *= 1.0 - 0.32 * smoothstep(0.32, 0.85, length(vq * vec2(1.25, 1.0)));
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.composite);
    this.quad.frustumCulled = false;
  }

  private resize(renderer: WebGLRenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(1, this.size.x);
    const h = Math.max(1, this.size.y);
    if (this.sceneRT.width !== w || this.sceneRT.height !== h) {
      this.sceneRT.setSize(w, h);
      const qw = Math.max(1, Math.round(w / 4));
      const qh = Math.max(1, Math.round(h / 4));
      this.a.setSize(qw, qh);
      this.b.setSize(qw, qh);
    }
  }

  private pass(renderer: WebGLRenderer, mat: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.cam);
  }

  /** Scene → target, bloom at quarter resolution, composite to the screen. */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera): void {
    this.resize(renderer);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);
    this.bright.uniforms.tSrc!.value = this.sceneRT.texture;
    (this.bright.uniforms.uTexel!.value as Vector2).set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
    this.pass(renderer, this.bright, this.a);
    this.blur.uniforms.tSrc!.value = this.a.texture;
    (this.blur.uniforms.uDir!.value as Vector2).set(1 / this.a.width, 0);
    this.pass(renderer, this.blur, this.b);
    this.blur.uniforms.tSrc!.value = this.b.texture;
    (this.blur.uniforms.uDir!.value as Vector2).set(0, 1 / this.a.height);
    this.pass(renderer, this.blur, this.a);
    this.composite.uniforms.tBloom!.value = this.a.texture;
    this.composite.uniforms.uIntensity!.value = this.intensity;
    this.pass(renderer, this.composite, prev);
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.a.dispose();
    this.b.dispose();
    this.quad.geometry.dispose();
    this.bright.dispose();
    this.blur.dispose();
    this.composite.dispose();
  }
}

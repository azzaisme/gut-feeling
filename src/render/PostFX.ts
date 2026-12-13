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
  DepthTexture,
  Mesh,
  PerspectiveCamera,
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
  /** M11 High depth haze: a quarter-res blurred copy of the whole scene (no threshold). */
  private readonly c: WebGLRenderTarget;
  private readonly d: WebGLRenderTarget;
  /** M11: bloom resolution divisor (4 on High, 8 on the cheap Medium bloom). */
  private div = 4;
  /** M11: fake depth of field / distance haze (High only). */
  dof = false;
  /** M13: FXAA in the composite (Low/Medium). */
  fxaa = 0;
  /** M13: bloom passes (Medium/High). */
  bloomOn = true;
  /** Warm-up: run every pass once whatever the tier. */
  forceAll = false;
  /** Tier multiplier on the bloom strength (Medium is gentler). */
  tierIntensity = 1;
  private readonly quad: Mesh;
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly bright: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly composite: ShaderMaterial;
  private readonly size = new Vector2();
  /** Bloom strength (restrained; raised slightly during the ending). */
  intensity = 0.34;
  /** Bloom soft-knee threshold on display luma (lo, hi). */
  readonly knee = new Vector2(0.82, 1.0);
  /** M13 A/B: -1 = tier default, else force the FXAA amount. */
  fxaaOverride = -1;

  constructor() {
    this.sceneRT = new WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
    // M11: depth as a texture (same render, no extra pass) for the High distance haze.
    this.sceneRT.depthTexture = new DepthTexture(1, 1);
    this.sceneRT.texture.colorSpace = SRGBColorSpace;
    // M13 (RENDER_AUDIT F3): the shaders already write sRGB-encoded display values (XR-flag path
    // below), so store them in plain RGBA8 — an SRGB8_ALPHA8 target would encode them a second time
    // (halving 8-bit precision near white: banding in glows) and decode on read. The colour space
    // stays sRGB only for the program key; internalFormat decides the storage (texture + MSAA
    // renderbuffer alike, so the resolve formats match).
    this.sceneRT.texture.internalFormat = 'RGBA8';
    // three.js keeps tone mapping + output colour space for XR targets; mark ours the same way so
    // the scene's programs are identical to the direct-to-screen path (no recompiles per tier).
    (this.sceneRT as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.a = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.b = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.c = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.d = new WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    this.bright = new ShaderMaterial({
      uniforms: { tSrc: { value: null as Texture | null }, uTexel: { value: new Vector2() }, uKnee: { value: new Vector2(0.82, 1.0) } },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uTexel; uniform vec2 uKnee; varying vec2 vUv;
        void main() {
          // 4-tap box downsample, then a soft-knee threshold on display luma.
          vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
                 + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
          c *= 0.25;
          // M13: threshold on the brightest channel, not luma — a saturated amber/lime glow blooms
          // in its own hue while the rose fog/haze/walls (max channel < ~0.8) stay out of it.
          float l = max(c.r, max(c.g, c.b));
          // uKnee (lo, hi): the bloom threshold; (-2, -1) passes everything (haze downsample).
          float k = smoothstep(uKnee.x, uKnee.y, l);
          k *= k;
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
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.b.texture },
        uIntensity: { value: this.intensity },
        tHaze: { value: this.d.texture },
        tDepth: { value: this.sceneRT.depthTexture },
        uDof: { value: 0 },
        uClip: { value: new Vector2(0.05, 220) },
        uRange: { value: new Vector2(22, 62) },
        uHazeTexel: { value: new Vector2(1, 1) },
        uFxaa: { value: 0 },
        uTexel: { value: new Vector2(1, 1) },
      },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uIntensity; varying vec2 vUv;
        uniform sampler2D tHaze; uniform sampler2D tDepth; uniform float uDof; uniform vec2 uClip; uniform vec2 uRange; uniform vec2 uHazeTexel;
        uniform float uFxaa; uniform vec2 uTexel;
        // M13 (RENDER_AUDIT F2): FXAA (3.11 "console" variant) on the tone-mapped, display-ready scene
        // — after tone mapping, before bloom/grade, so the blurred passes never re-alias it.
        vec3 gfFxaa(vec2 uv) {
          vec3 rgbM = texture2D(tScene, uv).rgb;
          const vec3 L = vec3(0.299, 0.587, 0.114);
          float lNW = dot(texture2D(tScene, uv + vec2(-1.0, -1.0) * uTexel).rgb, L);
          float lNE = dot(texture2D(tScene, uv + vec2(1.0, -1.0) * uTexel).rgb, L);
          float lSW = dot(texture2D(tScene, uv + vec2(-1.0, 1.0) * uTexel).rgb, L);
          float lSE = dot(texture2D(tScene, uv + vec2(1.0, 1.0) * uTexel).rgb, L);
          float lM = dot(rgbM, L);
          float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
          float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
          if (lMax - lMin < max(0.0312, lMax * 0.125)) return rgbM;
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
          float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
          dir = clamp(dir * rcp, -8.0, 8.0) * uTexel;
          vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb + texture2D(tScene, uv + dir * 0.5).rgb);
          float lB = dot(b, L);
          return (lB < lMin || lB > lMax) ? a : b;
        }
        void main() {
          vec3 s = uFxaa > 0.5 ? gfFxaa(vUv) : texture2D(tScene, vUv).rgb;
          if (uDof > 0.0) {
            // M11 fake depth of field: distant layers soften toward a blurred copy of the scene.
            float dz = texture2D(tDepth, vUv).x;
            float vz = uClip.x * uClip.y / (uClip.y - dz * (uClip.y - uClip.x));
            float k = smoothstep(uRange.x, uRange.y, vz) * uDof;
            // M12: a wider, softer far blur — four taps of the quarter-res blurred copy spread by
            // the blur amount (cheap bokeh-like widening; 4 fetches of a small texture).
            vec2 o = uHazeTexel * (1.0 + 2.5 * k);
            vec3 hz = texture2D(tHaze, vUv + vec2(o.x, o.y)).rgb + texture2D(tHaze, vUv + vec2(-o.x, o.y)).rgb
                    + texture2D(tHaze, vUv + vec2(o.x, -o.y)).rgb + texture2D(tHaze, vUv + vec2(-o.x, -o.y)).rgb;
            s = mix(s, hz * 0.25, k);
          }
          vec3 b = texture2D(tBloom, vUv).rgb;
          // Screen blend: highlights glow without clipping the image or washing out darks.
          vec3 c = 1.0 - (1.0 - s) * (1.0 - b * uIntensity);
          // M10 grade: a touch more saturation, warm lifted shadows and a soft vignette.
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.14);
          c += vec3(0.035, 0.012, 0.01) * (1.0 - l);
          // M12: warm pink/peach grade — peach mids, a rosy tint in the highlights.
          c *= mix(vec3(1.0), vec3(1.035, 0.985, 0.97), smoothstep(0.2, 0.9, l));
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
    }
    const qw = Math.max(1, Math.round(w / this.div));
    const qh = Math.max(1, Math.round(h / this.div));
    if (this.a.width !== qw || this.a.height !== qh) {
      this.a.setSize(qw, qh);
      this.b.setSize(qw, qh);
    }
    const hw = Math.max(1, Math.round(w / 4));
    const hh = Math.max(1, Math.round(h / 4));
    if (this.dof && (this.c.width !== hw || this.c.height !== hh)) {
      this.c.setSize(hw, hh);
      this.d.setSize(hw, hh);
    }
  }

  /** M11 tier set-up: High = quarter-res bloom + depth haze; Medium = cheap eighth-res bloom. */
  configure(level: 'low' | 'medium' | 'high'): void {
    this.div = level === 'high' ? 4 : 8;
    // M12: multisampled scene target (MSAA ×4, High only — Medium stays cheap; M13 revisits AA globally) — smooth silhouettes on the
    // organic shapes. The depth texture is resolved from the multisampled depth by three.js.
    // Changing the sample count reallocates the target (no program changes).
    const samples = level === 'high' ? 4 : 0;
    if (this.sceneRT.samples !== samples) {
      this.sceneRT.samples = samples;
      this.sceneRT.dispose();
    }
    this.dof = level === 'high';
    this.tierIntensity = level === 'high' ? 1 : 0.75;
    // M13 AA per tier: High MSAA ×4 (geometry edges) — Medium and Low FXAA in the composite (the
    // canvas antialias flag cannot help a render-target path). Low skips the bloom passes entirely
    // (scene → composite: one extra full-screen pass for AA + the shared grade).
    this.fxaa = level === 'high' ? 0 : 1;
    this.bloomOn = level !== 'low';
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
    const bloom = this.bloomOn || this.forceAll;
    if (bloom) {
      this.bright.uniforms.tSrc!.value = this.sceneRT.texture;
      (this.bright.uniforms.uKnee!.value as Vector2).copy(this.knee);
      (this.bright.uniforms.uTexel!.value as Vector2).set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
      this.pass(renderer, this.bright, this.a);
      this.blur.uniforms.tSrc!.value = this.a.texture;
      (this.blur.uniforms.uDir!.value as Vector2).set(1 / this.a.width, 0);
      this.pass(renderer, this.blur, this.b);
      this.blur.uniforms.tSrc!.value = this.b.texture;
      (this.blur.uniforms.uDir!.value as Vector2).set(0, 1 / this.a.height);
      this.pass(renderer, this.blur, this.a);
    }
    if (this.dof) {
      // Whole-scene quarter-res blur for the distance haze (3 tiny passes, High only).
      this.bright.uniforms.tSrc!.value = this.sceneRT.texture;
      (this.bright.uniforms.uKnee!.value as Vector2).set(-2, -1);
      this.pass(renderer, this.bright, this.c);
      (this.bright.uniforms.uKnee!.value as Vector2).copy(this.knee);
      this.blur.uniforms.tSrc!.value = this.c.texture;
      (this.blur.uniforms.uDir!.value as Vector2).set(1.5 / this.c.width, 0);
      this.pass(renderer, this.blur, this.d);
      this.blur.uniforms.tSrc!.value = this.d.texture;
      (this.blur.uniforms.uDir!.value as Vector2).set(0, 1.5 / this.c.height);
      this.pass(renderer, this.blur, this.c);
      (this.composite.uniforms.uHazeTexel!.value as Vector2).set(1 / this.c.width, 1 / this.c.height);
      const pc = camera as PerspectiveCamera;
      if (pc.isPerspectiveCamera) (this.composite.uniforms.uClip!.value as Vector2).set(pc.near, pc.far);
    }
    this.composite.uniforms.tHaze!.value = this.c.texture;
    this.composite.uniforms.uDof!.value = this.dof ? 0.72 : 0;
    this.composite.uniforms.tBloom!.value = this.a.texture;
    this.composite.uniforms.uIntensity!.value = this.bloomOn ? this.intensity * this.tierIntensity : 0;
    this.composite.uniforms.uFxaa!.value = this.fxaaOverride >= 0 ? this.fxaaOverride : this.fxaa;
    (this.composite.uniforms.uTexel!.value as Vector2).set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
    this.pass(renderer, this.composite, prev);
  }

  /** M13 audit: every render target this chain owns (size, MSAA samples, format, colour space). */
  describe(): { name: string; w: number; h: number; samples: number; colorSpace: string; type: number; depth: boolean }[] {
    const d = (name: string, t: WebGLRenderTarget) => ({ name, w: t.width, h: t.height, samples: t.samples, colorSpace: t.texture.colorSpace, type: t.texture.type, depth: !!t.depthTexture || t.depthBuffer });
    return [d('scene', this.sceneRT), d('bloomA', this.a), d('bloomB', this.b), d('hazeC', this.c), d('hazeD', this.d)];
  }

  dispose(): void {
    this.sceneRT.dispose();
    this.a.dispose();
    this.b.dispose();
    this.c.dispose();
    this.d.dispose();
    this.quad.geometry.dispose();
    this.bright.dispose();
    this.blur.dispose();
    this.composite.dispose();
  }
}

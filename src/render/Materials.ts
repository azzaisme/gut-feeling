/**
 * Shared material library (spec §12.2): a handful of materials reused by every view so draw calls
 * scale with materials, not objects. Animation runs in the vertex shader from one shared time
 * uniform plus per-instance attributes updated at simulation rate (4 Hz), never per frame.
 */
import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Vector4, type Texture, type WebGLProgramParametersWithUniforms } from 'three';

/**
 * World pulse (spec §2 opening "a living pulse travels across the tissue", §11 Stage 5 "whole-world
 * neural pulse"): one expanding luminous ring shared by every tissue, villus and machine material.
 * origin.xyz = centre, origin.w = current radius (m); strength 0 = off (branch skipped).
 */
export const WORLD_PULSE = { origin: { value: new Vector4(0, 0, 0, -100) }, strength: { value: 0 }, color: { value: new Color('#ffd6a8') } };

/** GLSL: ring emission at world position `w` (uniforms uWP*). */
const WORLD_PULSE_GLSL = `
if (uWPStrength > 0.001) {
  float wpD = distance(vWorld, uWPOrigin.xyz);
  float wpX = (wpD - uWPOrigin.w) * 0.36;
  totalEmissiveRadiance += uWPColor * exp(-wpX * wpX) * uWPStrength;
}`;
const WORLD_PULSE_UNIFORMS = 'uniform vec4 uWPOrigin;\nuniform float uWPStrength;\nuniform vec3 uWPColor;';

/**
 * M13 (RENDER_AUDIT F6): hue-preserving emissive limiter. Overlapping emissive terms used to clip
 * channels to white; this soft-knees the *brightest channel* (linear, before tone mapping) and
 * scales the whole vector by the same factor, so a hot amber stays amber and keeps its pattern.
 * Knee 0.9, ceiling 1.7 (Neutral tone mapping then compresses the top smoothly).
 */
const KEEP_HUE_GLSL = `
{
  float gfM = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
  if (gfM > 0.9) totalEmissiveRadiance *= (0.9 + 0.8 * (1.0 - exp(-(gfM - 0.9) / 0.8))) / gfM;
}`;

function bindWorldPulse(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uWPOrigin = WORLD_PULSE.origin;
  shader.uniforms.uWPStrength = WORLD_PULSE.strength;
  shader.uniforms.uWPColor = WORLD_PULSE.color;
}

/**
 * M13 image-based lighting (RENDER_AUDIT F7). The env texture is assigned per material, not via
 * `scene.environment`: three.js 0.187 uses `scene.environmentIntensity` for every material lit by
 * the scene environment and ignores `material.envMapIntensity`, so per-family IBL strength needs an
 * explicit `envMap`. Tissue/pads/etc. opt out (envMapIntensity 0 → no envMap, no IBL cost).
 */
const IBL_MATERIALS = new Set<MeshStandardMaterial>();
let iblTexture: Texture | null = null;
export function setSharedEnvironment(tex: Texture | null): void {
  iblTexture = tex;
  for (const m of IBL_MATERIALS) {
    m.envMap = tex;
    m.needsUpdate = true;
  }
}
function withIbl(m: MeshStandardMaterial): MeshStandardMaterial {
  if (m.envMapIntensity > 0) {
    IBL_MATERIALS.add(m);
    m.envMap = iblTexture;
    const d = m.dispose.bind(m);
    m.dispose = () => {
      IBL_MATERIALS.delete(m);
      d();
    };
  }
  return m;
}

/** GLSL: cheap 2D value noise (0..1), used for organic mottling and vessel ridges. */
const NOISE_GLSL = `
float gfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gfNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gfHash(i), gfHash(i + vec2(1.0, 0.0)), u.x), mix(gfHash(i + vec2(0.0, 1.0)), gfHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`;

/**
 * Mucus coat (owner, after the gloop pass: "cover everything in mucus, I want it to feel kind of
 * gross"). One shared GLSL block in every organic program — tissue, machines, glass, villi,
 * microbes, the tool: a milky yellow-green slime film over the colour (thin everywhere, thick
 * blotches, pooled on downward faces), mirror-glossy, with glistening highlights, a tinted slimy fresnel sheen and slow drip
 * trails sliding down steep surfaces. It runs at the
 * emissive stage — before the lights are evaluated — so it changes diffuse colour and roughness for
 * real. `amount` is a GLSL float expression (per-program strength).
 */
export const MUCUS = { color: [0.78, 0.86, 0.36] as const, base: 0.2 };
function mucusGlsl(amount: string, extra = ''): string {
  const [r, g, b] = MUCUS.color;
  return `
{
  vec3 muN = inverseTransformDirection(normal, viewMatrix);
  float muRim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  vec3 muP = vWorld;
  float muBlob = gfNoise(muP.xz * 1.1 + vec2(muP.y * 1.3, -muP.y * 0.9)) * 0.65 + gfNoise(muP.xz * 3.1 - muP.y * 2.2 + 5.0) * 0.35;
  // Gravity: slime pools on downward faces.
  float muDown = smoothstep(0.1, -0.6, muN.y);
  // Drip trails: lanes along the surface's horizontal tangent, each sliding down at its own pace.
  float muSteep = 1.0 - abs(muN.y);
  // Two fixed world-axis lane sets (lanes along x on faces looking ±z, along z on faces looking ±x),
  // so a thin curved strut never gets a different lane per pixel (that aliased into scratches).
  float muTrail = 0.0;
#ifndef GF_MUCUS_LITE
  for (int k = 0; k < 2; k++) {
    float lane = (k == 0 ? vWorld.x : vWorld.z) * 5.0;
    float id = floor(lane) + float(k) * 57.0;
    float drip = gfNoise(vec2(id * 3.7, vWorld.y * 0.75 + uTime * (0.04 + 0.08 * gfHash(vec2(id, 1.7)))));
    float w = 1.0 - abs(fract(lane) - 0.5) * 2.0;
    float facing = k == 0 ? abs(muN.z) : abs(muN.x);
    muTrail = max(muTrail, smoothstep(0.6, 0.85, drip) * smoothstep(0.2, 0.7, w) * smoothstep(0.35, 0.75, facing));
  }
  muTrail *= muSteep;
#endif
  float mucusK = clamp(${MUCUS.base.toFixed(2)} + 0.55 * smoothstep(0.35, 0.8, muBlob) + 0.45 * muDown + 0.25 * muTrail, 0.0, 1.0) * (${amount});
  vec3 muCol = vec3(${r.toFixed(2)}, ${g.toFixed(2)}, ${b.toFixed(2)});
  // Thin film everywhere = clear and glossy (no colour); thick slime = yellow-green, semi-opaque.
  float muThick = smoothstep(0.45, 0.85, mucusK);
  // (Owner: mucus is geometry, not paint — the film only tints faintly where it is thick.)
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + muCol * 0.2, muThick * 0.25);
  roughnessFactor = mix(roughnessFactor, 0.05, mucusK);
  // Glistening: tight highlights from a light above the viewer's shoulder (reads as wet slime from
  // every angle), broader tinted sheen around them, and a slimy fresnel edge.
  vec3 muV = normalize(vViewPosition);
  vec3 muL = normalize((viewMatrix * vec4(-0.3, 1.0, 0.25, 0.0)).xyz);
  float muH = max(dot(normal, normalize(muL + muV)), 0.0);
  totalEmissiveRadiance += vec3(1.0, 1.0, 0.9) * pow(muH, 60.0) * 0.8 * mucusK;
  totalEmissiveRadiance += muCol * pow(muH, 14.0) * 0.1 * muThick;
  totalEmissiveRadiance += muCol * pow(muRim, 2.5) * 0.22 * mucusK;
  ${extra}
}`;
}

/** Up to six healing roots per region (thriving colonies): xyz + strength 0–1. */
export const HEAL_SEEDS = 6;

/**
 * Peristaltic pulse (spec §8.2, §12.3): a squeezing wave across the marked band, visual-only
 * vertex deformation of the tissue (collision never moves). Shared by every tissue material and
 * written once per frame from the active event (band = minX, maxX, minZ, maxZ; amount 0–1).
 */
export const PERISTALSIS = { band: { value: new Vector4(0, 0, 0, 0) }, amount: { value: 0 } };

export interface SharedUniforms {
  time: { value: number };
  /** Regional healing 0–1 (tissue tint and vein glow). */
  heal: { value: number };
  /**
   * Healing spreads from its roots (spec §12.3): thriving colonies heal the tissue around them
   * before the regional average catches up. xyz = position, w = strength 0–1 (0 = unused).
   */
  seeds?: { value: Vector4[] };
}

export function makeSeeds(): { value: Vector4[] } {
  return { value: Array.from({ length: HEAL_SEEDS }, () => new Vector4(0, -100, 0, 0)) };
}

/** Tissue: vertex-coloured, dull when damaged, warmer with glowing veins when healed. */
export function tissueMaterial(u: SharedUniforms): MeshStandardMaterial {
  // M13: no IBL on tissue — its wet-floor reflection is already shaded in (an env reflection on top
  // washed the floor pink at grazing angles in the A/B, RENDER_AUDIT fix 6).
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0, envMapIntensity: 0 });
  m.defines = { ...(m.defines ?? {}), ...mucusDefines() };
  const seeds = u.seeds ?? (u.seeds = makeSeeds());
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    shader.uniforms.uHeal = u.heal;
    shader.uniforms.uSeeds = seeds;
    bindWorldPulse(shader);
    shader.uniforms.uPulseBand = PERISTALSIS.band;
    shader.uniforms.uPulseAmt = PERISTALSIS.amount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vWorld;\nvarying vec3 vWN;\nuniform float uTime;\nuniform vec4 uPulseBand;\nuniform float uPulseAmt;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = aGlow;
        vWN = normalize(mat3(modelMatrix) * objectNormal);
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        if (uPulseAmt > 0.001) {
          float inX = smoothstep(uPulseBand.x - 3.0, uPulseBand.x, vWorld.x) * (1.0 - smoothstep(uPulseBand.y, uPulseBand.y + 3.0, vWorld.x));
          float inZ = smoothstep(uPulseBand.z - 3.0, uPulseBand.z, vWorld.z) * (1.0 - smoothstep(uPulseBand.w, uPulseBand.w + 3.0, vWorld.z));
          float squeeze = sin(vWorld.x * 0.55 - uTime * 3.2) * 0.5 + 0.5;
          transformed.y += uPulseAmt * inX * inZ * squeeze * squeeze * 0.22;
          vGlow += uPulseAmt * inX * inZ * squeeze * 0.6;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uHeal;\nuniform vec4 uSeeds[${HEAL_SEEDS}];\nvarying float vGlow;\nvarying vec3 vWorld;\nvarying vec3 vWN;\nfloat healHere;\nfloat streamK;\nfloat floorK;\nfloat wetK;\nfloat hazeK;\nfloat vesselK;\n${NOISE_GLSL}\n${WORLD_PULSE_UNIFORMS}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Local healing around thriving colonies spreads ahead of the regional average.
        float local = 0.0;
        for (int i = 0; i < ${HEAL_SEEDS}; i++) {
          vec4 sd = uSeeds[i];
          float r = 3.0 + 9.0 * sd.w;
          local = max(local, sd.w * (1.0 - smoothstep(r * 0.35, r, distance(vWorld.xz, sd.xz))));
        }
        healHere = clamp(uHeal + local * (1.0 - uHeal) * 0.85, 0.0, 1.0);
        // M9 palette: damaged tissue is a dull mauve-brown, healed tissue a saturated coral/rose
        // (the unhealthy → healthy contrast stays readable as gameplay feedback).
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 dull = mix(vec3(lum), diffuseColor.rgb, 0.55) * vec3(0.74, 0.62, 0.66) + vec3(0.03, 0.015, 0.02);
        vec3 lush = mix(vec3(lum), diffuseColor.rgb, 1.32) * vec3(1.1, 0.96, 1.0) + vec3(0.03, 0.0, 0.015);
        diffuseColor.rgb = mix(dull, clamp(lush, 0.0, 1.0), healHere);
        // M10: soft organic mottling from value noise (no stripes): rose ↔ coral, light ↔ deep.
        vec2 mp = vWorld.xz + vec2(vWorld.y * 0.7, -vWorld.y * 0.5);
        float mA = gfNoise(mp * 0.22) * 0.65 + gfNoise(mp * 0.61 + 7.3) * 0.35;
        float mB = gfNoise(mp * 0.07 - 3.1);
        diffuseColor.rgb *= 0.86 + 0.26 * mA;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.78, 0.9), 0.2 + 0.5 * mB);
        // Wet floor with a branching red vessel network (ridges of two warped noise octaves).
        floorK = smoothstep(0.55, 0.9, vWN.y) * (1.0 - smoothstep(0.6, 2.2, vWorld.y));
        vesselK = 0.0;
        // Gloop: slick wet patches pooled on the floor (darker, more saturated, mirror-glossy).
        wetK = floorK * smoothstep(0.34, 0.6, gfNoise(vWorld.xz * 0.16 + 3.7) * 0.7 + gfNoise(vWorld.xz * 0.5 - 1.3) * 0.3) * (0.55 + 0.45 * healHere);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.66, 0.72), wetK);
        // Floors lean rose/mauve (not orange) like the art target's wet tissue.
        float fl = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(fl), diffuseColor.rgb, 0.7) * vec3(0.84, 0.64, 0.82), floorK);
        if (floorK > 0.01) {
          vec2 fp = vWorld.xz * 0.34;
          vec2 warp = vec2(gfNoise(fp * 0.7 + 4.1), gfNoise(fp * 0.7 - 2.7)) * 2.2;
          float r1 = 1.0 - abs(gfNoise(fp + warp) * 2.0 - 1.0);
          float r2 = 1.0 - abs(gfNoise(fp * 2.3 + warp * 1.7 + 11.0) * 2.0 - 1.0);
          vesselK = floorK * max(smoothstep(0.962, 0.992, r1), smoothstep(0.975, 0.995, r2) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.03, 0.08), vesselK * (0.5 + 0.4 * healHere));
        }
        // Upper walls and vault fade into the warm haze (background glow instead of a dark lid).
        hazeK = smoothstep(4.5, 15.0, vWorld.y);
        #ifdef USE_FOG
        diffuseColor.rgb = mix(diffuseColor.rgb, fogColor * 0.8, hazeK * 0.4);
        #endif
        // Glowing streams are merged into the tissue mesh and marked by aGlow <= -2 (edge = -3).
        streamK = vGlow < -1.0 ? clamp(3.0 + vGlow, 0.0, 1.0) : 0.0;
        if (streamK > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.2, 0.26), streamK * 0.9);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float vein = max(vGlow, 0.0) * (0.25 + 0.75 * healHere) * (0.7 + 0.3 * sin(uTime * 1.3 + vWorld.x * 0.15 + vWorld.z * 0.11)) * (1.0 - 0.7 * hazeK);
        // Veins shift from ember orange (damaged) to warm amber-rose (healed).
        totalEmissiveRadiance += mix(vec3(1.0, 0.45, 0.3), vec3(1.0, 0.62, 0.5), healHere) * vein * 0.6;
        // Soft-tissue translucency approximation (spec §12.3): warm amber rim at grazing angles
        // (the "backlit" look of the art target), stronger on healed tissue.
        float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance += mix(vec3(0.5, 0.18, 0.2), vec3(1.0, 0.5, 0.32), healHere) * rim * rim * rim * (0.12 + 0.22 * healHere);
        // Wet floor: fake reflection of the bright haze at grazing angles, glossier when healed.
        #ifdef USE_FOG
        // M12: glossier wet floor — a stronger grazing reflection of the haze.
        totalEmissiveRadiance += fogColor * floorK * pow(rim, 4.0) * (0.1 + 0.3 * healHere) * (1.0 - vesselK);
        // Gloop: the wet patches mirror the bright haze strongly, with a crisp edge highlight.
        totalEmissiveRadiance += fogColor * wetK * (pow(rim, 2.5) * 0.45 + 0.04) * (1.0 - vesselK);
        // Backlit haze band behind the coral (rim of the vault), darker toward the zenith.
        float hazeBand = smoothstep(6.0, 10.5, vWorld.y) * (1.0 - smoothstep(12.0, 19.0, vWorld.y));
        totalEmissiveRadiance += fogColor * (hazeK * 0.05 + hazeBand * (0.25 + 0.3 * healHere)) * vec3(1.15, 1.0, 0.85);
        #endif
        totalEmissiveRadiance += vec3(1.0, 0.25, 0.25) * vesselK * 0.12 * healHere;
        if (streamK > 0.0) {
          // Shallow luminous cyan stream: two drifting ripple sets, brighter where healed.
          float rip = sin(vWorld.x * 1.9 + vWorld.z * 1.4 - uTime * 2.2) * 0.5 + 0.5;
          float rip2 = sin(-vWorld.x * 1.2 + vWorld.z * 2.3 - uTime * 1.6) * 0.5 + 0.5;
          totalEmissiveRadiance += vec3(0.04, 0.55, 0.72) * streamK * (0.3 + 0.35 * healHere + 0.45 * rip * rip2);
          // M12: glossy mirror strip — the bright haze reflected at grazing angles, broken by ripples,
          // plus sparkles where ripple crests catch the light.
          #ifdef USE_FOG
          totalEmissiveRadiance += mix(fogColor, vec3(0.6, 1.0, 1.0), 0.5) * streamK * pow(rim, 4.0) * (0.06 + 0.12 * rip) * (0.5 + 0.5 * healHere);
          #endif
          totalEmissiveRadiance += vec3(0.85, 1.0, 1.0) * streamK * smoothstep(0.93, 0.99, rip * rip2) * 0.5;
        }
        ${mucusGlsl('(1.0 - streamK) * (1.0 - 0.6 * hazeK)')}
        ${WORLD_PULSE_GLSL}
        ${KEEP_HUE_GLSL}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, floorK * (0.4 + 0.6 * healHere) * (1.0 - vesselK));\nroughnessFactor = mix(roughnessFactor, 0.06, wetK);');
  };
  m.customProgramCacheKey = () => 'tissue-v6';
  return m;
}

const MACHINE_VERTEX_HEAD = `#include <common>
attribute vec4 aAnim;
attribute float aGlow;
uniform float uTime;
varying float vGlow;
varying vec4 vAnim;
varying vec3 vWorld;
#ifdef GF_SAC
attribute vec4 aFill;
varying vec4 vFill;
varying vec3 vLocal;
#endif
#ifdef GF_FACE
uniform float uFaceR;
varying vec3 vFace;
#endif`;

const MACHINE_VERTEX_BODY = `#include <begin_vertex>
vGlow = aGlow;
vAnim = aAnim;
#ifdef GF_SAC
vFill = aFill;
vLocal = position;
#endif
float act = aAnim.y;
float mode = aAnim.w;
float live = mode > 1.5 ? 0.0 : 1.0;
float breathe = live * sin(uTime * (1.4 + act * 1.6) + aAnim.x) * (0.02 + 0.035 * act);
float wave = live * sin(position.y * 3.2 - uTime * (2.0 + act * 2.5) + aAnim.x) * 0.035 * act;
transformed.xz *= 1.0 + breathe + wave;
transformed.y *= 1.0 + breathe * 0.4;
float g = smoothstep(0.0, 1.0, aAnim.z);
transformed.y *= max(g, 0.02);
transformed.xz *= mix(0.25, 1.0, g);
#ifdef USE_INSTANCING
vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`;

/**
 * Microbe faces (M9 art pass): a face is drawn in the plane facing the camera, measured from the
 * instance centre in view space and normalised by the cell's radius — no face meshes, no texture,
 * one shared program for colony bacteria and white blood cells.
 */
const FACE_VERTEX = `#include <project_vertex>
#ifdef GF_FACE
#ifdef USE_INSTANCING
vec4 faceC = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float faceS = length(instanceMatrix[0].xyz) * uFaceR;
#else
vec4 faceC = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float faceS = uFaceR;
#endif
vFace = vec3((mvPosition.xy - faceC.xy) / max(faceS, 1e-4), -faceC.z);
#endif`;

const MACHINE_FRAGMENT_HEAD = `#include <common>
uniform float uTime;
varying float vGlow;
varying vec4 vAnim;
varying vec3 vWorld;
#ifdef GF_SAC
varying vec4 vFill;
varying vec3 vLocal;
#endif
#ifdef GF_FACE
varying vec3 vFace;
#endif
${NOISE_GLSL}
${WORLD_PULSE_UNIFORMS}`;

/** Shared: a soft fixed-direction specular glint (wet/glass highlight without extra lights). */
const GLINT = `float glint = pow(max(dot(normal, normalize(vec3(-0.35, 0.62, 0.7))), 0.0), 42.0);`;

const MACHINE_EMISSIVE = `#include <emissivemap_fragment>
float actF = vAnim.y;
float modeF = vAnim.w;
float pulse = 0.75 + 0.25 * sin(uTime * 3.0 + vAnim.x);
float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
float rimM = 1.0 - facing;
${GLINT}
#ifdef GF_SAC
// ---- Glass organism shell (M9): fresnel rim, glint, emissive inner liquid whose level and colour
// come from real machine state (aFill), rising bubbles. No transmission/refraction. The lattice is
// real geometry (ribs/arches in the body mesh), so the shell itself stays clean.
float hasLiq = step(-50.0, vFill.x);
float liq = hasLiq * (1.0 - smoothstep(vFill.x - 0.015, vFill.x + 0.015, vLocal.y));
float meniscus = hasLiq * (1.0 - smoothstep(0.0, 0.05, abs(vLocal.y - vFill.x)));
float bub = 0.0;
if (liq > 0.001) {
  float ang = atan(vLocal.z, vLocal.x);
  // Bubble cells in metres (big landmark domes get proportionally larger, but not huge, bubbles).
  float bR = max(0.4, length(vLocal.xz));
  float bS = clamp(bR / 1.3, 1.0, 2.2);
  vec2 bq = vec2(ang * bR * 1.85, vLocal.y) / bS;
  vec2 bp = vec2(bq.x, bq.y * 5.5 - uTime * (0.5 + 1.5 * actF));
  vec2 bc = floor(bp);
  float bh = fract(sin(dot(bc, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 bo = fract(bp) - 0.5 - (vec2(bh, fract(bh * 7.13)) - 0.5) * 0.5;
  float bl = length(bo);
  // M11: bubbles read as glassy spheres (bright rim, lighter core), more of them, two sizes.
  bub = ((1.0 - smoothstep(0.1, 0.15, bl)) * 0.45 + (1.0 - smoothstep(0.02, 0.05, abs(bl - 0.11))) * 0.8) * step(0.38, bh) * liq;
  vec2 bp2 = vec2(bq.x * 0.5, bq.y * 2.4 - uTime * (0.3 + 0.9 * actF));
  vec2 bc2 = floor(bp2);
  float bh2 = fract(sin(dot(bc2, vec2(39.3468, 11.135))) * 43758.5453);
  vec2 bo2 = fract(bp2) - 0.5 - (vec2(bh2, fract(bh2 * 5.31)) - 0.5) * 0.4;
  float bl2 = length(bo2);
  bub += ((1.0 - smoothstep(0.17, 0.24, bl2)) * 0.3 + (1.0 - smoothstep(0.025, 0.06, abs(bl2 - 0.19))) * 0.75) * step(0.6, bh2) * liq;
}
float liveS = modeF > 1.5 ? 0.35 : 1.0;
vec3 liqCol = vFill.yzw;
vec3 shell = diffuseColor.rgb;
diffuseColor.rgb = mix(shell, pow(liqCol, vec3(1.4)), liq * 0.95);
// M12: clearer glass above the liquid (less milky), a fuller liquid body.
diffuseColor.a = clamp(0.03 + 0.42 * rimM * rimM + liq * (0.7 + 0.25 * rimM) + meniscus * 0.35 + glint * 0.6, 0.0, 0.96);
// M10: luminous liquid — saturated, glowing from within (brighter toward the core and the bottom),
// a bright meniscus and sparkling bubbles; the shell gets a strong pearly fresnel rim.
float core = 0.65 + 0.35 * facing;
float depthGlow = 1.0 + 0.5 * (1.0 - smoothstep(0.0, max(0.2, vFill.x), vLocal.y));
vec3 liqDeep = pow(liqCol, vec3(1.7));
// M11: a hot, bright core (golden for amber liquids) fading to the saturated colour at the edges.
// M12: hotter, brighter core (bright gold for amber liquids, like the art target's fermenter).
vec3 liqHot = min(liqCol * vec3(1.1, 1.08, 0.6) + vec3(0.05, 0.03, 0.0), vec3(1.0));
vec3 liqGlow = mix(liqDeep, liqHot, core * core * 0.85);
totalEmissiveRadiance += liqGlow * liq * (0.4 + 0.42 * actF) * pulse * liveS * (0.6 + 0.4 * core) * depthGlow;
// M13: meniscus and bubbles glow in the liquid's own hue (no white added to every channel).
totalEmissiveRadiance += liqHot * meniscus * 1.25 * liveS + mix(vec3(1.0, 0.97, 0.9), liqHot, 0.7) * bub * 0.9 * liveS;
totalEmissiveRadiance += mix(shell, vec3(1.0, 0.93, 0.86), 0.25) * rimM * rimM * rimM * mix(0.45, 0.7, liq);
// Strong glass highlights: a sharp glint and a tall window streak.
float streak = smoothstep(0.92, 0.985, dot(normal, normalize(vec3(-0.62, 0.28, 0.73)))) + 0.5 * smoothstep(0.95, 0.995, dot(normal, normalize(vec3(0.55, 0.55, 0.63))));
// M13: highlights tinted by what lies behind the glass (liquid or shell), not pure white.
totalEmissiveRadiance += mix(vec3(1.0, 0.97, 0.93), liqHot, 0.3 * liq) * (glint * 0.7 + streak * 0.32);
diffuseColor.a = clamp(diffuseColor.a + streak * 0.35, 0.0, 0.97);
#endif
// M11 organic frames (lattice, filigree cages, root legs): parts with aGlow >= 2 are drawn as
// glossy, honey-like translucent "caramel" (fake transmission: glowing thin edges, a warm inner
// light, a sharp wet highlight) instead of plastic. The remaining aGlow (minus 2) is the usual mask.
// aGlow bands: 0–1 flesh · 2–3 caramel/pearl frame · 4–5 metal · 6–7 mucus mass.
float mucK = step(5.5, vGlow);
float metalK = step(3.5, vGlow) * (1.0 - mucK);
float frameK = step(1.5, vGlow) * (1.0 - metalK) * (1.0 - mucK);
float glowV = vGlow - 2.0 * frameK - 4.0 * metalK - 6.0 * mucK;
#ifndef GF_SAC
if (mucK > 0.5) {
  // ---- Mucus mass (pours, drips, floor slicks; owner: "covered in mucus" like the reference):
  // thick pearly ivory goo — creamy body, warm light soaking through its rounded edges, a soft
  // inner glow and sharp wet glints. Opaque (it is thick), glossy (roughness below).
  vec3 muCream = vec3(0.95, 0.88, 0.66);
  float muSoak = pow(rimM, 1.6);
  // Flow streaks: faint lines running down the goo (it is moving), slowly sliding.
  float muFlow = smoothstep(0.55, 0.95, 0.5 + 0.5 * sin((vWorld.x * 2.3 + vWorld.z * 1.7) * 9.0 + gfNoise(vec2(vWorld.y * 2.0 - uTime * 0.3, vWorld.x + vWorld.z)) * 4.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, muCream, 0.62) * (0.8 + 0.12 * facing + 0.1 * muFlow);
  // Light soaking through thick translucent goo: warm amber at the thin edges, a faint inner glow.
  totalEmissiveRadiance += vec3(1.0, 0.82, 0.5) * (0.1 + 0.5 * muSoak) + vec3(1.0, 0.98, 0.94) * glint * 0.6;
  // Wet glisten from any viewpoint: a tight highlight from a light above the viewer's shoulder.
  vec3 muL2 = normalize((viewMatrix * vec4(-0.3, 1.0, 0.25, 0.0)).xyz);
  float muH2 = max(dot(normal, normalize(muL2 + normalize(vViewPosition))), 0.0);
  totalEmissiveRadiance += vec3(1.0, 0.99, 0.95) * (pow(muH2, 70.0) * 0.9 + pow(muH2, 12.0) * 0.08);
}
#endif
#ifndef GF_SAC
if (frameK > 0.5) {
  vec3 fc = diffuseColor.rgb;
  float liveF = modeF > 1.5 ? 0.5 : 1.0;
  float thin = pow(rimM, 1.6);
  // Deeper, saturated core; lighter, glowing edges where the frame is thin (light passes through).
  // Body: the frame's own colour, slightly deeper where it faces the viewer (thick core).
  diffuseColor.rgb = fc * (liveF > 0.9 ? 0.6 + 0.2 * facing : 0.72 + 0.18 * facing);
  // Honey-like transmission: thin edges glow a lighter, warmer tint of the frame colour.
  vec3 honey = min(fc * vec3(1.08, 1.0, 0.86) + vec3(0.1, 0.08, 0.02), vec3(1.0));
  totalEmissiveRadiance += honey * (0.08 + 0.5 * thin) * liveF;
  // Warm light from the liquid inside, scattered through the frame.
  totalEmissiveRadiance += fc * vec3(1.0, 0.82, 0.6) * (0.05 + 0.1 * actF) * pulse * liveF;
  // Glassy wet highlights: a sharp glint and a soft sheen band.
  float sheen = pow(max(dot(normal, normalize(vec3(0.25, 0.85, 0.45))), 0.0), 9.0);
  totalEmissiveRadiance += honey * (glint * 0.65 + sheen * 0.16);
}
#endif
vec3 glowCol = diffuseColor.rgb * glowV * (0.55 + 1.2 * actF) * pulse;
if (modeF > 0.5 && modeF < 1.5) glowCol = vec3(1.0, 0.35, 0.25) * glowV * (0.5 + 0.5 * step(0.0, sin(uTime * 7.0)));
if (modeF > 1.5) glowCol *= 0.15;
totalEmissiveRadiance += glowCol;
#ifndef GF_SAC
// Living translucency: a warm subsurface-like rim and a wet glint (weaker when dormant).
// Gloop: gummy gel — light soaks through the thin edges and a faint glow fills the body.
totalEmissiveRadiance += (diffuseColor.rgb * (0.05 + rimM * rimM * 0.42) * (modeF > 1.5 ? 0.25 : 1.0) + mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.9), 0.6) * glint * (modeF > 1.5 ? 0.06 : 0.16)) * (1.0 - frameK) * (1.0 - metalK) * (1.0 - mucK);
#endif
#ifdef GF_FACE
// ---- M12 jelly microbes: soft translucent body (light wraps round the edge, a lighter jelly core
// and a soft pastel rim light), then a cute face — big glossy oval eyes (closed while dormant)
// with two highlights, blush and a small mood smile (activity).
{
  float jRim = rimM * rimM;
  vec3 jelly = min(diffuseColor.rgb * 1.25 + 0.08, vec3(1.0));
  totalEmissiveRadiance += jelly * (0.1 + 0.55 * jRim) * (modeF > 1.5 ? 0.45 : 1.0);
  totalEmissiveRadiance += mix(jelly, vec3(1.0, 0.95, 0.98), 0.5) * pow(rimM, 4.0) * 0.25;
  totalEmissiveRadiance += mix(jelly, vec3(1.0), 0.6) * glint * 0.32;
}
if (vFace.z < 16.0 && facing > 0.25) {
  vec2 fp = vFace.xy;
  float fade = 1.0 - smoothstep(9.0, 16.0, vFace.z);
  vec2 ex = vec2(abs(fp.x) - 0.3, fp.y - 0.12);
  float sleep = step(1.5, modeF);
  float eyeD = length(ex * vec2(1.0, 0.72));
  float eye = mix(1.0 - smoothstep(0.175, 0.215, eyeD), (1.0 - smoothstep(0.03, 0.06, abs(ex.y + 0.02))) * step(abs(ex.x), 0.17), sleep);
  float shine = (1.0 - sleep) * max(1.0 - smoothstep(0.045, 0.07, length(ex - vec2(0.05, 0.08))), 0.7 * (1.0 - smoothstep(0.018, 0.035, length(ex - vec2(-0.055, -0.07)))));
  float mood = clamp(actF * 1.6, 0.0, 1.0);
  vec2 mc = vec2(fp.x, fp.y + 0.1 - 0.16 * mood);
  float arc = abs(length(mc) - 0.16 * mix(1.4, 1.0, mood));
  float mouth = (1.0 - smoothstep(0.028, 0.055, arc)) * step(abs(fp.x), 0.15) * step(fp.y, -0.1) * (1.0 - sleep * 0.5);
  float blush = (1.0 - smoothstep(0.07, 0.15, length(vec2(abs(fp.x) - 0.52, fp.y + 0.12)))) * 0.5;
  float ink = max(eye, mouth) * fade;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.52, 0.62), blush * fade);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.03, 0.08), ink);
  totalEmissiveRadiance *= 1.0 - ink * 0.92;
  totalEmissiveRadiance += vec3(1.0, 0.45, 0.55) * blush * fade * 0.15;
  totalEmissiveRadiance += vec3(1.0) * shine * fade * 1.1;
}
#endif
#ifdef GF_SAC
${mucusGlsl('0.6', 'diffuseColor.a = clamp(diffuseColor.a + mucusK * 0.22, 0.0, 0.97); // milky smears on the glass')}
#elif defined(GF_FACE)
${mucusGlsl('0.55')}
#else
${mucusGlsl('(1.0 - 0.5 * metalK) * (1.0 - mucK)')}
#endif
${WORLD_PULSE_GLSL}
${KEEP_HUE_GLSL}`;

/**
 * M13 material families inside the shared body program (RENDER_AUDIT F7), keyed by the aGlow band
 * every part already carries: living flesh (aGlow 0–1) = material roughness (0.55); caramel/pearl
 * organic frames (2–3) glossy 0.3; metal parts (4–5: the held tool's bronze and brass) metalness
 * 0.92, roughness 0.34 — they reflect the cavern environment instead of looking like plastic.
 */
/**
 * "Gloop" (owner, after M13: "look better and gloopier"): every living surface wears a wet film — a
 * real clearcoat lobe (MeshPhysical) over the base colour, reflecting the cavern environment, so
 * flesh, villi and microbes read slick and jelly-like instead of dry clay. One shared definition.
 */
export const GLOOP = { flesh: { coat: 1, coatRoughness: 0.1 }, jelly: { coat: 1, coatRoughness: 0.06 }, villus: { coat: 0.9, coatRoughness: 0.12 } } as const;
/**
 * The clearcoat lobe is part of the program key, so it follows the tier chosen at boot (like
 * landmark tessellation): Low keeps the cheaper single-lobe programs (coat 0), Medium/High coat.
 */
let coatOn = true;
export function setGloopTier(level: 'low' | 'medium' | 'high'): void {
  coatOn = level !== 'low';
}
/** Low: the mucus coat drops its animated drip-trail loop (cheaper fragment cost on the iGPU tier). */
const mucusDefines = (): Record<string, string> => (coatOn ? {} : { GF_MUCUS_LITE: '' });
const coat = (c: { coat: number; coatRoughness: number }) => ({ clearcoat: coatOn ? c.coat : 0, clearcoatRoughness: c.coatRoughness });
export const FAMILY = { flesh: { roughness: 0.45, metalness: 0 }, frame: { roughness: 0.3, metalness: 0 }, metal: { roughness: 0.34, metalness: 0.92 }, glass: { roughness: 0.08, metalness: 0 }, jelly: { roughness: 0.4, metalness: 0 }, mucus: { roughness: 0.04, metalness: 0 } } as const;
const MACHINE_FAMILY_ROUGHNESS = `#include <roughnessmap_fragment>
#ifndef GF_SAC
roughnessFactor = mix(roughnessFactor, ${FAMILY.frame.roughness.toFixed(2)}, step(1.5, vGlow) * (1.0 - step(3.5, vGlow)));
roughnessFactor = mix(roughnessFactor, ${FAMILY.metal.roughness.toFixed(2)}, step(3.5, vGlow) * (1.0 - step(5.5, vGlow)));
roughnessFactor = mix(roughnessFactor, ${FAMILY.mucus.roughness.toFixed(2)}, step(5.5, vGlow));
#endif`;
const MACHINE_FAMILY_METALNESS = `#include <metalnessmap_fragment>
#ifndef GF_SAC
metalnessFactor = mix(metalnessFactor, ${FAMILY.metal.metalness.toFixed(2)}, step(3.5, vGlow) * (1.0 - step(5.5, vGlow)));
#endif`;

type MachineVariant = 'body' | 'sac' | 'face';

function machineShader(m: MeshStandardMaterial, u: SharedUniforms, key: string, variant: MachineVariant = 'body', faceR?: { value: number }): void {
  m.defines = { ...(m.defines ?? {}), ...mucusDefines(), ...(variant === 'sac' ? { GF_SAC: '' } : {}), ...(variant === 'face' ? { GF_FACE: '' } : {}) };
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    if (faceR) shader.uniforms.uFaceR = faceR;
    bindWorldPulse(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', MACHINE_VERTEX_HEAD).replace('#include <begin_vertex>', MACHINE_VERTEX_BODY).replace('#include <project_vertex>', FACE_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', MACHINE_FRAGMENT_HEAD)
      .replace('#include <emissivemap_fragment>', MACHINE_EMISSIVE)
      .replace('#include <roughnessmap_fragment>', MACHINE_FAMILY_ROUGHNESS)
      .replace('#include <metalnessmap_fragment>', MACHINE_FAMILY_METALNESS);
  };
  m.customProgramCacheKey = () => key;
}

/** Opaque living tissue of machines (instanced): glossy, saturated, with a subsurface-like rim. */
export function machineBodyMaterial(u: SharedUniforms): MeshStandardMaterial {
  const m = new MeshPhysicalMaterial({ vertexColors: true, roughness: FAMILY.flesh.roughness, metalness: 0, envMapIntensity: 0.55, ...coat(GLOOP.flesh), emissive: new Color('#000000') });
  machineShader(m, u, 'machine-body-v4');
  return withIbl(m);
}

/**
 * Glass organism shells (instanced, M9): translucent fresnel glass with lattice ribs and a live
 * emissive liquid fill read from the per-instance `aFill` attribute (level in model metres, rgb).
 */
export function machineSacMaterial(u: SharedUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: FAMILY.glass.roughness, metalness: 0, envMapIntensity: 1.0, transparent: true, opacity: 1, depthWrite: false, side: DoubleSide });
  machineShader(m, u, 'machine-glass-v4', 'sac');
  return withIbl(m);
}

/**
 * Cute microbes (M9): colony bacteria and white blood cells share this program. `faceRadius` is
 * the cell's radius in model units (faces scale with the instance). Needs `aAnim` per instance
 * (x phase, y mood/activity, z growth, w mode: 2 = asleep).
 */
export function microbeMaterial(u: SharedUniforms, faceRadius: number, opts: { roughness?: number; emissive?: string; emissiveIntensity?: number } = {}): MeshStandardMaterial {
  const m = new MeshPhysicalMaterial({ vertexColors: true, roughness: opts.roughness ?? FAMILY.jelly.roughness, metalness: 0, envMapIntensity: 0.7, ...coat(GLOOP.jelly), emissive: new Color(opts.emissive ?? '#000000'), emissiveIntensity: opts.emissiveIntensity ?? 1 });
  machineShader(m, u, 'microbe-face-v2', 'face', { value: faceRadius });
  return withIbl(m);
}

/** Build ghost: translucent living silhouette, tinted by validity. */
export function ghostMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: 0.38, depthWrite: false });
}

/** Additive glow (beams, highlights, packets' halo). */
export function glowMaterial(color: string, opacity = 0.6): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending });
}

/**
 * Swaying villus material shared by the niche fringe and the giant villus forest (one program).
 * `droop` 0–1 bends unhealthy villi over; healing stands them upright (spec §11 Stage 2 payoff).
 */
export function villusSwayMaterial(u: SharedUniforms, droop: { value: number }): MeshStandardMaterial {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.5, envMapIntensity: 0.3, ...coat(GLOOP.villus), emissive: new Color('#3d0d1a'), emissiveIntensity: 0.5 });
  m.defines = { ...(m.defines ?? {}), ...mucusDefines() };
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    shader.uniforms.uDroop = droop;
    bindWorldPulse(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\nvarying float vTipK;\nvarying vec2 vSeg;\nvarying vec3 vUpV;\nuniform float uDroop;\nuniform float uTime;\n${NOISE_GLSL}\n${WORLD_PULSE_UNIFORMS}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // M11: segmented, bumpy fingers — ridge normals tilt along the villus axis.
        normal = normalize(normal + vUpV * vSeg.y * 0.12);`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Grooves between segments are deeper and redder; ridges catch light.
        diffuseColor.rgb *= mix(vec3(0.95, 0.92, 0.94), vec3(1.01), vSeg.x);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // M10/M11: luminous, slightly translucent coral — a lighter subsurface rim, light glowing
        // through the thin ridges, and bright luminous tips.
        float vRim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float vTip = smoothstep(0.55, 0.95, vTipK);
        float liveV = 1.0 - 0.6 * uDroop;
        totalEmissiveRadiance += diffuseColor.rgb * (0.07 + 0.44 * vRim * vRim + 0.04 * vSeg.x * vRim) * liveV;
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.8) * pow(vRim, 3.0) * 0.22 * liveV;
        totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.74), 0.18) * vTip * (0.3 + 0.1 * sin(vWorld.x * 2.1 + vWorld.z * 1.7)) * liveV;
        ${mucusGlsl('0.9')}
        ${WORLD_PULSE_GLSL}
        ${KEEP_HUE_GLSL}`,
      );
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uDroop;\nvarying vec3 vWorld;\nvarying float vTipK;\nvarying vec2 vSeg;\nvarying vec3 vUpV;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        float h = max(0.0, position.y);
        vTipK = clamp(h / 3.0, 0.0, 1.0);
        // M11: segment ridges + small bumps (displacement on the near LOD's height segments; the
        // far LOD keeps the shading-only ridges).
        float segA = h * 7.0 + phase * 0.7;
        vSeg = vec2(0.5 + 0.5 * cos(segA), -sin(segA));
        float bumps = sin(position.x * 9.0 + position.y * 5.0 + phase) * sin(position.z * 8.0 - position.y * 4.0) * 0.018;
        transformed += objectNormal * ((vSeg.x - 0.5) * 0.018 + bumps) * (1.0 - 0.6 * vTipK) * step(0.05, h);
        vUpV = normalize(normalMatrix * (mat3(instanceMatrix) * vec3(0.0, 1.0, 0.0)));
        float bend = h * 0.07;
        transformed.x += sin(uTime * 0.9 + phase) * bend + uDroop * h * h * 0.09 * sin(phase * 3.1);
        transformed.z += cos(uTime * 0.7 + phase * 1.3) * bend + uDroop * h * h * 0.09 * cos(phase * 2.3);
        transformed.y -= uDroop * h * h * 0.05;
        vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`,
      );
  };
  m.customProgramCacheKey = () => 'villus-sway-v6';
  return withIbl(m);
}

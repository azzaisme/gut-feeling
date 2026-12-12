/**
 * Shared material library (spec §12.2): a handful of materials reused by every view so draw calls
 * scale with materials, not objects. Animation runs in the vertex shader from one shared time
 * uniform plus per-instance attributes updated at simulation rate (4 Hz), never per frame.
 */
import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, Vector4, type WebGLProgramParametersWithUniforms } from 'three';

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

function bindWorldPulse(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uWPOrigin = WORLD_PULSE.origin;
  shader.uniforms.uWPStrength = WORLD_PULSE.strength;
  shader.uniforms.uWPColor = WORLD_PULSE.color;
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
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, envMapIntensity: 0 });
  const seeds = u.seeds ?? (u.seeds = makeSeeds());
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    shader.uniforms.uHeal = u.heal;
    shader.uniforms.uSeeds = seeds;
    bindWorldPulse(shader);
    shader.uniforms.uPulseBand = PERISTALSIS.band;
    shader.uniforms.uPulseAmt = PERISTALSIS.amount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vWorld;\nuniform float uTime;\nuniform vec4 uPulseBand;\nuniform float uPulseAmt;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = aGlow;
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
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uHeal;\nuniform vec4 uSeeds[${HEAL_SEEDS}];\nvarying float vGlow;\nvarying vec3 vWorld;\nfloat healHere;\n${WORLD_PULSE_UNIFORMS}`)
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
        vec3 dull = diffuseColor.rgb * vec3(0.72, 0.62, 0.6) + vec3(0.03, 0.02, 0.0);
        diffuseColor.rgb = mix(dull, diffuseColor.rgb * vec3(1.04, 1.0, 0.98), healHere);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float vein = vGlow * (0.25 + 0.75 * healHere) * (0.7 + 0.3 * sin(uTime * 1.3 + vWorld.x * 0.15 + vWorld.z * 0.11));
        totalEmissiveRadiance += vec3(1.0, 0.5, 0.32) * vein * 0.55;
        // Soft-tissue translucency approximation (spec §12.3): warm rim at grazing angles.
        float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance += vec3(0.55, 0.2, 0.16) * rim * rim * rim * (0.1 + 0.12 * healHere);
        ${WORLD_PULSE_GLSL}`,
      );
  };
  m.customProgramCacheKey = () => 'tissue-v3';
  return m;
}

const MACHINE_VERTEX_HEAD = `#include <common>
attribute vec4 aAnim;
attribute float aGlow;
uniform float uTime;
varying float vGlow;
varying vec4 vAnim;
varying vec3 vWorld;`;

const MACHINE_VERTEX_BODY = `#include <begin_vertex>
vGlow = aGlow;
vAnim = aAnim;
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

const MACHINE_FRAGMENT_HEAD = `#include <common>
uniform float uTime;
varying float vGlow;
varying vec4 vAnim;
varying vec3 vWorld;
${WORLD_PULSE_UNIFORMS}`;

const MACHINE_EMISSIVE = `#include <emissivemap_fragment>
float actF = vAnim.y;
float modeF = vAnim.w;
float pulse = 0.75 + 0.25 * sin(uTime * 3.0 + vAnim.x);
vec3 glowCol = diffuseColor.rgb * vGlow * (0.3 + 0.9 * actF) * pulse;
if (modeF > 0.5 && modeF < 1.5) glowCol = vec3(1.0, 0.35, 0.25) * vGlow * (0.5 + 0.5 * step(0.0, sin(uTime * 7.0)));
if (modeF > 1.5) glowCol *= 0.15;
totalEmissiveRadiance += glowCol;
// Living translucency: a soft warm rim (stronger on lively machines, none when dormant).
float rimM = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
totalEmissiveRadiance += diffuseColor.rgb * rimM * rimM * (modeF > 1.5 ? 0.04 : 0.16);
${WORLD_PULSE_GLSL}`;

function machineShader(m: MeshStandardMaterial, u: SharedUniforms, key: string): void {
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    bindWorldPulse(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', MACHINE_VERTEX_HEAD).replace('#include <begin_vertex>', MACHINE_VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', MACHINE_FRAGMENT_HEAD).replace('#include <emissivemap_fragment>', MACHINE_EMISSIVE);
  };
  m.customProgramCacheKey = () => key;
}

/** Opaque living tissue of machines (instanced). */
export function machineBodyMaterial(u: SharedUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0, emissive: new Color('#000000') });
  machineShader(m, u, 'machine-body-v2');
  return m;
}

/** Translucent sacs and bladders (instanced). */
export function machineSacMaterial(u: SharedUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false, side: DoubleSide });
  machineShader(m, u, 'machine-sac-v2');
  return m;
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
  const m = new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.55, emissive: new Color('#3d0d1a'), emissiveIntensity: 0.5 });
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = u.time;
    shader.uniforms.uDroop = droop;
    bindWorldPulse(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\n${WORLD_PULSE_UNIFORMS}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${WORLD_PULSE_GLSL}`);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uDroop;\nvarying vec3 vWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        float h = max(0.0, position.y);
        float bend = h * 0.07;
        transformed.x += sin(uTime * 0.9 + phase) * bend + uDroop * h * h * 0.09 * sin(phase * 3.1);
        transformed.z += cos(uTime * 0.7 + phase * 1.3) * bend + uDroop * h * h * 0.09 * cos(phase * 2.3);
        transformed.y -= uDroop * h * h * 0.05;
        vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`,
      );
  };
  m.customProgramCacheKey = () => 'villus-sway-v3';
  return m;
}

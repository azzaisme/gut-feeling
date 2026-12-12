/**
 * Procedural living-organism models for every Stage 1 structure (spec §12.2 machine bible).
 * Each model is one merged opaque "body" geometry plus an optional translucent "sac", built once
 * and drawn with InstancedMesh. Origin = ground centre; local −z is the machine's back.
 */
import {
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
  Vector2,
} from 'three';
import { RESOURCES } from '../data/resources';
import { mergeParts, wobble, type Part } from './GeometryKit';

export interface MachineModel {
  body: BufferGeometry;
  sac: BufferGeometry | null;
}

const lathe = (pts: [number, number][], seg = 20) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);

function rootPad(radius: number, color = '#b8635a'): Part {
  return { geometry: wobble(new CylinderGeometry(radius, radius * 1.15, 0.18, 20, 1), 0.05, 2.2), color, color2: '#8e4448', position: [0, 0.07, 0] };
}

function collector(): MachineModel {
  const funnel = lathe([[0.5, 0], [0.55, 0.3], [0.5, 0.8], [0.62, 1.3], [0.95, 1.85], [1.4, 2.35], [1.5, 2.45], [1.38, 2.5]], 28);
  return {
    body: mergeParts([
      rootPad(1.35),
      { geometry: wobble(funnel, 0.04, 3), color: '#e9967e', color2: '#c96b66' },
      { geometry: new TorusGeometry(1.42, 0.09, 8, 36), color: '#ffcf8a', glow: 0.9, position: [0, 2.47, 0], rotation: [Math.PI / 2, 0, 0] },
      // Root tendrils.
      ...[0, 1, 2, 3, 4].map((i): Part => ({ geometry: new CapsuleGeometry(0.1, 0.9, 3, 6), color: '#b45d5a', position: [Math.cos(i * 1.256) * 0.9, 0.18, Math.sin(i * 1.256) * 0.9], rotation: [Math.PI / 2, 0, i * 1.256 + Math.PI / 2] })),
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.85, 20, 14), color: '#ffd3b0', glow: 0.25, position: [0, 1.05, 0], scale: [1, 0.85, 1] }]),
  };
}

function digester(): MachineModel {
  const seg = (x: number, r: number): Part => ({ geometry: wobble(new SphereGeometry(r, 20, 14), 0.035, 4, x), color: '#e98f86', color2: '#c4626b', position: [x, 0.95, 0], scale: [1, 0.85, 0.9] });
  const lobe = (res: 'sugar' | 'amino' | 'lipid' | 'fibre', p: [number, number, number]): Part => ({ geometry: new SphereGeometry(0.28, 12, 10), color: RESOURCES[res].color, glow: 0.8, position: p });
  return {
    body: mergeParts([
      rootPad(1.5),
      seg(-0.85, 0.72),
      seg(0, 0.86),
      seg(0.85, 0.72),
      // Segment rings.
      { geometry: new TorusGeometry(0.72, 0.06, 6, 24), color: '#a84c5c', position: [-0.42, 0.95, 0], rotation: [0, Math.PI / 2, 0] },
      { geometry: new TorusGeometry(0.72, 0.06, 6, 24), color: '#a84c5c', position: [0.42, 0.95, 0], rotation: [0, Math.PI / 2, 0] },
      lobe('sugar', [1.45, 0.62, 0.3]),
      lobe('amino', [0.8, 0.52, 1.15]),
      lobe('lipid', [-0.4, 0.52, 1.2]),
      lobe('fibre', [-1.45, 0.62, 0.3]),
      { geometry: lathe([[0.35, 0], [0.3, 0.3], [0.42, 0.55]], 14), color: '#d27a70', position: [0, 0.55, -1.0], rotation: [-Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.62, 16, 12), color: '#ffc0a8', glow: 0.4, position: [0, 1.55, 0], scale: [1.6, 0.55, 0.9] }]),
  };
}

function vacuole(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.95),
      { geometry: lathe([[0.75, 0], [0.8, 0.15], [0.55, 0.4], [0.35, 0.5]], 20), color: '#d98576', color2: '#b55c5e' },
      { geometry: new TorusGeometry(0.62, 0.05, 6, 24), color: '#ffe3c4', glow: 0.6, position: [0, 1.0, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.92, 24, 18), color: '#ffe6d8', glow: 0.15, position: [0, 1.1, 0], scale: [1, 0.95, 1] }]),
  };
}

function starterColony(): MachineModel {
  return {
    body: mergeParts([
      { geometry: wobble(new CylinderGeometry(1.15, 1.3, 0.24, 24, 1), 0.06, 2.6), color: '#7b4a3c', color2: '#5e3a32', position: [0, 0.1, 0] },
      { geometry: wobble(new SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 3), color: '#a26a4a', color2: '#7d4f3a', glow: 0.15, position: [0, 0.18, 0], scale: [1.2, 0.35, 1.2] },
    ]),
    sac: null,
  };
}

function relay(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.45),
      { geometry: new CylinderGeometry(0.12, 0.2, 0.45, 8), color: '#c9706a', position: [0, 0.3, 0] },
      { geometry: new TorusKnotGeometry(0.22, 0.07, 48, 8, 2, 3), color: '#f0a08c', glow: 0.5, position: [0, 0.55, 0] },
    ]),
    sac: null,
  };
}

function distributor(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.75),
      { geometry: new CapsuleGeometry(0.2, 0.5, 4, 10), color: '#e39383', color2: '#c66e6e', position: [0, 0.4, -0.25], rotation: [Math.PI / 2.6, 0, 0] },
      { geometry: new CapsuleGeometry(0.16, 0.5, 4, 10), color: '#e39383', color2: '#c66e6e', position: [-0.3, 0.42, 0.3], rotation: [-Math.PI / 2.8, 0, Math.PI / 5] },
      { geometry: new CapsuleGeometry(0.16, 0.5, 4, 10), color: '#e39383', color2: '#c66e6e', position: [0.3, 0.42, 0.3], rotation: [-Math.PI / 2.8, 0, -Math.PI / 5] },
      { geometry: new SphereGeometry(0.3, 14, 10), color: '#f2b49a', glow: 0.55, position: [0, 0.5, 0] },
    ]),
    sac: null,
  };
}

function uptakeSocket(): MachineModel {
  const bristles: Part[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    bristles.push({ geometry: new CapsuleGeometry(0.06, 0.32, 2, 6), color: '#ffb1a0', glow: 0.5, position: [Math.cos(a) * 0.62, 0.38, Math.sin(a) * 0.62], rotation: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] });
  }
  return {
    body: mergeParts([
      { geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.32], [0.25, 0.12], [0.0, 0.08]], 22), color: '#d9786c', color2: '#b65660' },
      ...bristles,
    ]),
    sac: null,
  };
}

function fibreOverflow(): MachineModel {
  const fringe: Part[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    fringe.push({ geometry: new ConeGeometry(0.08, 0.55, 5), color: RESOURCES.fibre.color, glow: 0.4, position: [Math.cos(a) * 0.55, 0.42, Math.sin(a) * 0.55], rotation: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
  }
  return {
    body: mergeParts([{ geometry: lathe([[0.8, 0], [0.75, 0.22], [0.45, 0.3], [0.2, 0.05], [0, 0.02]], 20), color: '#a86a55', color2: '#7f5043' }, ...fringe]),
    sac: null,
  };
}

function wasteDrain(): MachineModel {
  const gills: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    gills.push({ geometry: new SphereGeometry(0.16, 8, 6), color: '#6d4a4f', position: [Math.cos(a) * 0.62, 0.18, Math.sin(a) * 0.62], scale: [1.6, 0.6, 0.6], rotation: [0, -a, 0] });
  }
  return {
    body: mergeParts([
      { geometry: lathe([[0.85, 0], [0.82, 0.2], [0.5, 0.26], [0.3, 0.0]], 22), color: '#8a5a5a', color2: '#5f3d44' },
      { geometry: new CylinderGeometry(0.32, 0.32, 0.02, 16), color: '#24141a', position: [0, 0.03, 0] },
      ...gills,
    ]),
    sac: null,
  };
}

export const MODEL_BUILDERS: Readonly<Record<string, () => MachineModel>> = {
  collector,
  digester,
  vacuole,
  starterColony,
  relay,
  distributor,
  uptakeSocket,
  fibreOverflow,
  wasteDrain,
};

/** A single cute rounded bacterium for colony clusters (instanced). */
export function bacteriumGeometry(): BufferGeometry {
  return mergeParts([{ geometry: new CapsuleGeometry(0.09, 0.16, 3, 8), color: '#ffffff', glow: 0.6 }]);
}

/** Output port bud and input port collar (instanced, tinted by resource). */
export function portGeometries(): { out: BufferGeometry; in: BufferGeometry } {
  return {
    out: mergeParts([
      { geometry: new SphereGeometry(0.16, 12, 8), color: '#ffffff', glow: 0.7 },
      { geometry: new ConeGeometry(0.11, 0.22, 8), color: '#ffffff', glow: 0.7, position: [0, 0.17, 0] },
    ]),
    in: mergeParts([
      { geometry: new TorusGeometry(0.15, 0.06, 8, 16), color: '#ffffff', glow: 0.7, rotation: [Math.PI / 2, 0, 0] },
      { geometry: new SphereGeometry(0.08, 8, 6), color: '#2a1018' },
    ]),
  };
}

/** Pathogen patch: dark plum spiky opportunist blob (spec §9.1 visual). */
export function pathogenGeometry(): BufferGeometry {
  const parts: Part[] = [{ geometry: wobble(new IcosahedronGeometry(0.6, 2), 0.12, 5), color: '#4a1f3a', color2: '#2e1426', glow: 0.1 }];
  for (let i = 0; i < 10; i++) {
    const a = i * 2.399;
    const y = 0.2 + (i % 3) * 0.12;
    parts.push({ geometry: new ConeGeometry(0.07, 0.55, 5), color: '#d9792f', glow: 0.8, position: [Math.cos(a) * 0.5, y, Math.sin(a) * 0.5], rotation: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1] });
  }
  return mergeParts(parts);
}

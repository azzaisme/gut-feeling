/**
 * Procedural living-organism models for every Stage 1 structure (spec §12.2 machine bible).
 * Each model is one merged opaque "body" geometry plus an optional translucent "sac", built once
 * and drawn with InstancedMesh. Origin = ground centre; local −z is the machine's back.
 */
import {
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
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

// ---- Stage 2 models (spec §12.2 machine bible) ----

/** Y-shaped living node whose two outlet lobes contract with the output ratio (port buds scale). */
function splitter(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.8),
      { geometry: new CapsuleGeometry(0.24, 0.55, 4, 12), color: '#e7a08a', color2: '#c4706c', position: [0, 0.45, -0.3], rotation: [Math.PI / 2.4, 0, 0] },
      { geometry: wobble(new SphereGeometry(0.3, 14, 10), 0.03, 6), color: '#f4b59a', color2: '#d98a7a', glow: 0.4, position: [-0.42, 0.5, 0.35], scale: [1, 0.9, 1.25] },
      { geometry: wobble(new SphereGeometry(0.3, 14, 10), 0.03, 6, 2), color: '#f4b59a', color2: '#d98a7a', glow: 0.4, position: [0.42, 0.5, 0.35], scale: [1, 0.9, 1.25] },
      { geometry: new SphereGeometry(0.33, 14, 10), color: '#ffd0a8', glow: 0.65, position: [0, 0.58, 0] },
      // Muscular ring that sets the ratio.
      { geometry: new TorusGeometry(0.3, 0.06, 6, 20), color: '#b3505e', position: [0, 0.58, 0.1], rotation: [Math.PI / 2.4, 0, 0] },
    ]),
    sac: null,
  };
}

/** Inverted Y: two translucent inlet sacs and a single rhythmic outlet. */
function merger(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.8),
      { geometry: new CapsuleGeometry(0.2, 0.45, 4, 12), color: '#e39383', color2: '#c66e6e', position: [-0.35, 0.42, -0.3], rotation: [-Math.PI / 2.6, 0, -Math.PI / 6] },
      { geometry: new CapsuleGeometry(0.2, 0.45, 4, 12), color: '#e39383', color2: '#c66e6e', position: [0.35, 0.42, -0.3], rotation: [-Math.PI / 2.6, 0, Math.PI / 6] },
      { geometry: lathe([[0.32, 0], [0.26, 0.25], [0.2, 0.45], [0.26, 0.6]], 16), color: '#f0a890', glow: 0.55, position: [0, 0.5, 0.35], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: new SphereGeometry(0.3, 14, 10), color: '#ffe0cc', glow: 0.3, position: [-0.5, 0.55, -0.45] },
      { geometry: new SphereGeometry(0.3, 14, 10), color: '#ffe0cc', glow: 0.3, position: [0.5, 0.55, -0.45] },
    ]),
  };
}

/** Brush-like villus cup that draws particles into the tissue beneath. */
function absorptionNode(): MachineModel {
  const brush: Part[] = [];
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 14 : 8;
    const r = ring === 0 ? 0.72 : 0.38;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.2;
      const h = 0.55 + ring * 0.25;
      brush.push({ geometry: new CapsuleGeometry(0.07, h, 2, 6), color: ring === 0 ? '#ffb3a0' : '#9ff0d8', glow: 0.6, position: [Math.cos(a) * r, 0.35 + h / 2, Math.sin(a) * r], rotation: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] });
    }
  }
  return {
    body: mergeParts([
      { geometry: lathe([[0.95, 0], [0.9, 0.22], [0.7, 0.38], [0.3, 0.3], [0, 0.22]], 24), color: '#d9786c', color2: '#b65660' },
      ...brush,
    ]),
    sac: null,
  };
}

/** Layered translucent filtering organ with a cyan clean-water sac and a separate waste port. */
function waterRecycler(): MachineModel {
  const layers: Part[] = [];
  for (let i = 0; i < 4; i++) {
    layers.push({ geometry: wobble(new CylinderGeometry(0.75 - i * 0.08, 0.8 - i * 0.08, 0.22, 22, 1), 0.03, 5, i), color: i % 2 ? '#c98a8a' : '#e3a69a', color2: '#b07074', glow: 0.25, position: [0.25, 0.35 + i * 0.3, -0.1] });
  }
  return {
    body: mergeParts([
      rootPad(1.25),
      ...layers,
      { geometry: lathe([[0.18, 0], [0.24, 0.3], [0.16, 0.5]], 12), color: '#6d4a4f', position: [1.1, 0.2, 0.4], rotation: [0, 0, -Math.PI / 2] },
      { geometry: new TorusGeometry(0.5, 0.05, 6, 20), color: '#9ff5ff', glow: 0.9, position: [-0.75, 1.0, 0.2], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: new SphereGeometry(0.55, 18, 14), color: '#7fe8ff', glow: 0.55, position: [-0.75, 0.95, 0.2], scale: [1, 1.15, 1] },
      { geometry: new SphereGeometry(0.7, 18, 12), color: '#ffd9cc', glow: 0.15, position: [0.25, 1.55, -0.1], scale: [1, 0.45, 1] },
    ]),
  };
}

function colonyPad(color: string, color2: string): Part[] {
  return [
    { geometry: wobble(new CylinderGeometry(1.15, 1.3, 0.24, 24, 1), 0.06, 2.6), color: '#7b4a3c', color2: '#5e3a32', position: [0, 0.1, 0] },
    { geometry: wobble(new SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 3), color, color2, glow: 0.2, position: [0, 0.18, 0], scale: [1.2, 0.32, 1.2] },
  ];
}

/** Generalist guild: rounded buds on a root pad. */
function generalistColony(): MachineModel {
  const buds: Part[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    buds.push({ geometry: new SphereGeometry(0.22 + (i % 3) * 0.05, 12, 8), color: '#f6c48a', color2: '#e8a070', glow: 0.35, position: [Math.cos(a) * 0.6, 0.32, Math.sin(a) * 0.6] });
  }
  return { body: mergeParts([...colonyPad('#a26a4a', '#7d4f3a'), ...buds]), sac: null };
}

/** Fibre guild: a forest of thin swaying filaments. */
function fibreColony(): MachineModel {
  const fil: Part[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.399;
    const r = 0.25 + (i % 4) * 0.22;
    const h = 0.8 + (i % 5) * 0.22;
    fil.push({ geometry: new CapsuleGeometry(0.045, h, 2, 5), color: '#8fe07a', color2: '#5fae54', glow: 0.5, position: [Math.cos(a) * r, 0.3 + h / 2, Math.sin(a) * r], rotation: [Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18] });
  }
  return { body: mergeParts([...colonyPad('#6f7a45', '#4f5a33'), ...fil]), sac: null };
}

/** Protein guild: stacked capsule cells. */
function proteinColony(): MachineModel {
  const caps: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257;
    for (let k = 0; k < 3; k++) {
      caps.push({ geometry: new CapsuleGeometry(0.15, 0.22, 3, 8), color: '#f08ab8', color2: '#c65a8c', glow: 0.4, position: [Math.cos(a) * 0.62, 0.34 + k * 0.34, Math.sin(a) * 0.62], rotation: [0, 0, Math.PI / 2 + k * 0.4] });
    }
  }
  return { body: mergeParts([...colonyPad('#8a4a5a', '#673744'), ...caps]), sac: null };
}

/** Tissue seep: a wet cleft in the floor that wells clean water. */
function waterSeep(): MachineModel {
  const lips: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lips.push({ geometry: new SphereGeometry(0.2, 10, 8), color: '#d98a80', position: [Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6], scale: [1.4, 0.6, 0.8], rotation: [0, -a, 0] });
  }
  return {
    body: mergeParts([{ geometry: lathe([[0.85, 0], [0.8, 0.18], [0.45, 0.22], [0.25, 0.06], [0, 0.04]], 22), color: '#c9776e', color2: '#a65a5c' }, ...lips]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), color: '#7fe8ff', glow: 0.6, position: [0, 0.05, 0], scale: [1, 0.5, 1] }]),
  };
}

// ---- Stage 3 models (spec §12.2 machine bible) ----

/** Fermenter: a bell-shaped bubble chamber with a liquid (SCFA) spout and a gas chimney on top. */
function fermenter(): MachineModel {
  const bell = lathe([[1.3, 0], [1.35, 0.25], [1.25, 0.6], [1.05, 1.4], [0.85, 2.0], [0.55, 2.4], [0.3, 2.55]], 28);
  const ribs: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ribs.push({ geometry: new CapsuleGeometry(0.07, 1.6, 2, 6), color: '#b8606e', position: [Math.cos(a) * 1.1, 1.05, Math.sin(a) * 1.1], rotation: [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22] });
  }
  return {
    body: mergeParts([
      rootPad(1.5),
      { geometry: wobble(lathe([[1.45, 0], [1.42, 0.3], [1.3, 0.45], [0, 0.45]], 28), 0.04, 2.5), color: '#9a5a5e', color2: '#7a4048', position: [0, 0.05, 0] },
      ...ribs,
      // Gas chimney on the crown (distinct silver outlet).
      { geometry: lathe([[0.32, 0], [0.22, 0.25], [0.18, 0.45], [0.26, 0.6]], 14), color: RESOURCES.gas.color, glow: 0.6, position: [0, 2.45, 0] },
      // Liquid (SCFA) spout low on the side.
      { geometry: lathe([[0.22, 0], [0.18, 0.3], [0.24, 0.5]], 12), color: RESOURCES.scfa.color, glow: 0.7, position: [-1.35, 0.55, 0.55], rotation: [0, 0, Math.PI / 2] },
      { geometry: new TorusGeometry(1.32, 0.08, 6, 32), color: '#ffcf8a', glow: 0.7, position: [0, 0.48, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: bell, color: '#ffe8d0', glow: 0.18, position: [0, 0.45, 0], scale: [0.96, 0.96, 0.96] },
      // Fermenting liquid inside the bell (mint, the SCFA it makes).
      { geometry: new SphereGeometry(0.9, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), color: '#7dffc8', glow: 0.55, position: [0, 1.25, 0], scale: [1.15, 0.7, 1.15] },
    ]),
  };
}

/** Enzyme gland: a violet vesicle organ with rippling secretory pods. */
function enzymeGland(): MachineModel {
  const pods: Part[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    const r = 0.55 + (i % 2) * 0.2;
    pods.push({ geometry: wobble(new SphereGeometry(0.3 + (i % 3) * 0.06, 12, 10), 0.04, 5, i), color: '#b78cff', color2: '#8a5ed8', glow: 0.6, position: [Math.cos(a) * r, 0.75 + (i % 3) * 0.28, Math.sin(a) * r] });
  }
  return {
    body: mergeParts([
      rootPad(1.15, '#6a4a7a'),
      { geometry: wobble(new SphereGeometry(0.72, 20, 14), 0.05, 3), color: '#8e5aa8', color2: '#6a3a88', glow: 0.25, position: [0, 0.8, 0], scale: [1, 0.9, 1] },
      ...pods,
      { geometry: lathe([[0.2, 0], [0.16, 0.3], [0.22, 0.45]], 12), color: RESOURCES.enzyme.color, glow: 0.9, position: [0, 0.45, 1.05], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.62, 16, 12), color: '#e8d8ff', glow: 0.35, position: [0, 1.65, 0], scale: [1, 0.75, 1] }]),
  };
}

/** Gas vent: a fluted breathing chimney over its bubble pool. */
function gasVent(): MachineModel {
  const flutes: Part[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    flutes.push({ geometry: new CapsuleGeometry(0.09, 1.9, 2, 6), color: '#9ad8cc', color2: '#6ab0a4', glow: 0.35, position: [Math.cos(a) * 0.42, 1.2, Math.sin(a) * 0.42], rotation: [Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08] });
  }
  return {
    body: mergeParts([
      { geometry: wobble(lathe([[0.95, 0], [0.9, 0.2], [0.62, 0.35], [0.5, 0.6]], 22), 0.04, 3), color: '#7a5a6a', color2: '#5a3e50' },
      { geometry: lathe([[0.5, 0.3], [0.42, 1.2], [0.38, 1.9], [0.55, 2.35], [0.62, 2.45]], 20), color: '#b8a0b0', color2: '#8a7a90', position: [0, 0, 0] },
      ...flutes,
      { geometry: new TorusGeometry(0.58, 0.07, 6, 24), color: '#c9f5ea', glow: 0.8, position: [0, 2.45, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.4, 14, 10), color: '#d8f0ff', glow: 0.5, position: [0, 2.6, 0], scale: [1, 0.55, 1] }]),
  };
}

/** Routing valve: a pinching muscular sphincter (its aperture is a live per-instance ring). */
function routingValve(): MachineModel {
  return {
    body: mergeParts([
      rootPad(0.7),
      { geometry: new CapsuleGeometry(0.22, 0.9, 4, 12), color: '#d98a8a', color2: '#b0606a', position: [0, 0.45, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: wobble(new TorusGeometry(0.38, 0.17, 10, 24), 0.03, 6), color: '#c0606e', color2: '#983e52', glow: 0.2, position: [0, 0.5, 0] },
      { geometry: new SphereGeometry(0.1, 8, 6), color: '#ffd27a', glow: 1, position: [0, 0.95, 0] },
    ]),
    sac: null,
  };
}

/** SCFA uptake socket: tissue cup with mint bristles. */
function scfaSocket(): MachineModel {
  const bristles: Part[] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    bristles.push({ geometry: new CapsuleGeometry(0.06, 0.4, 2, 6), color: '#7dffc8', glow: 0.6, position: [Math.cos(a) * 0.6, 0.4, Math.sin(a) * 0.6], rotation: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] });
  }
  return {
    body: mergeParts([{ geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.32], [0.25, 0.12], [0.0, 0.08]], 22), color: '#8a6a78', color2: '#6a4e5e' }, ...bristles]),
    sac: null,
  };
}

// ---- Stage 4 models (spec §12.2 machine bible) ----

/** Mucus gland: pearl-white gland with a translucent slow extrusion and a protective film skirt. */
function mucusGland(): MachineModel {
  const lobes: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    lobes.push({ geometry: wobble(new SphereGeometry(0.42, 14, 10), 0.04, 4, i), color: '#f4eef8', color2: '#d8cce6', glow: 0.35, position: [Math.cos(a) * 0.62, 0.62, Math.sin(a) * 0.62], scale: [1, 0.85, 1] });
  }
  return {
    body: mergeParts([
      rootPad(1.25, '#a88aa0'),
      { geometry: wobble(lathe([[1.1, 0], [1.05, 0.25], [0.85, 0.5], [0, 0.55]], 24), 0.05, 3), color: '#c8b0c4', color2: '#a890a8' },
      ...lobes,
      { geometry: wobble(new SphereGeometry(0.7, 20, 14), 0.05, 3), color: '#fbf6ff', color2: '#e6dcf0', glow: 0.3, position: [0, 1.05, 0], scale: [1, 1.15, 1] },
      // Extrusion nozzle (pearl) and its glossy collar.
      { geometry: lathe([[0.28, 0], [0.2, 0.35], [0.26, 0.55]], 14), color: RESOURCES.mucus.color, glow: 0.9, position: [0, 1.75, 0] },
      { geometry: new TorusGeometry(1.08, 0.07, 6, 30), color: '#ffffff', glow: 0.6, position: [0, 0.3, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      // The slow translucent extrusion: a pearly bead hanging from the nozzle, and the film skirt.
      { geometry: new SphereGeometry(0.32, 14, 10), color: '#f2ecff', glow: 0.6, position: [0, 2.3, 0], scale: [1, 1.35, 1] },
      { geometry: new SphereGeometry(1.25, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f6f2ff', glow: 0.25, position: [0, 0.05, 0], scale: [1, 0.22, 1] },
    ]),
  };
}

/** Defensive colony: dense low shield-shaped buds on a mat, with a protective halo ring — not a turret. */
function defensiveColony(): MachineModel {
  const buds: Part[] = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399;
    const r = 0.25 + (i % 5) * 0.18;
    buds.push({ geometry: wobble(new SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0.03, 5, i), color: '#d8f0b0', color2: '#a8d088', glow: 0.35, position: [Math.cos(a) * r, 0.16, Math.sin(a) * r], scale: [1.3, 0.75, 1] });
  }
  return {
    body: mergeParts([
      ...colonyPad('#7a8a5a', '#5a6a40'),
      ...buds,
      // A low shield-like dome at the root (protective, not offensive).
      { geometry: wobble(new SphereGeometry(0.62, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 3), color: '#eef6d8', color2: '#c8dca8', glow: 0.4, position: [0, 0.18, 0], scale: [1.4, 0.7, 1] },
      { geometry: new TorusGeometry(1.15, 0.06, 6, 36), color: '#fff2b0', glow: 0.9, position: [0, 0.2, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(1.2, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f0ffe0', glow: 0.3, position: [0, 0.1, 0], scale: [1, 0.55, 1] }]),
  };
}

/** Immune beacon: tall neural receptor; its three charge lobes are live instances (MachineViews). */
function immuneBeacon(): MachineModel {
  const dendrites: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    dendrites.push({ geometry: new CapsuleGeometry(0.05, 0.9, 2, 5), color: '#e0c8ff', glow: 0.6, position: [Math.cos(a) * 0.35, 3.05, Math.sin(a) * 0.35], rotation: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
  }
  return {
    body: mergeParts([
      rootPad(1.0, '#8a6a8a'),
      { geometry: wobble(lathe([[0.55, 0], [0.42, 0.4], [0.24, 1.2], [0.2, 2.2], [0.3, 2.6], [0.42, 2.75]], 16), 0.03, 3), color: '#c8a8d8', color2: '#9a7ab8', glow: 0.3 },
      { geometry: new TorusGeometry(0.62, 0.06, 6, 24), color: '#d8c0f0', glow: 0.5, position: [0, 2.55, 0], rotation: [Math.PI / 2, 0, 0] },
      ...dendrites,
      { geometry: new SphereGeometry(0.18, 10, 8), color: '#ffffff', glow: 1, position: [0, 3.25, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.5, 16, 10), color: '#efe0ff', glow: 0.4, position: [0, 2.95, 0], scale: [1, 0.7, 1] }]),
  };
}

/** Relief outlet: a low gilled drain over its outlet channel. */
function reliefOutlet(): MachineModel {
  const gills: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    gills.push({ geometry: new TorusGeometry(0.5, 0.06, 4, 10, Math.PI * 0.7), color: '#a08070', color2: '#806050', glow: 0.2, position: [Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55], rotation: [Math.PI / 2, 0, a] });
  }
  return {
    body: mergeParts([
      { geometry: wobble(lathe([[0.9, 0], [0.86, 0.3], [0.66, 0.6], [0.42, 0.66], [0.3, 0.2], [0.0, 0.05]], 24), 0.04, 3), color: '#8a6a5e', color2: '#6a4e46' },
      ...gills,
      { geometry: new TorusGeometry(0.44, 0.07, 6, 22), color: '#ffb07a', glow: 0.8, position: [0, 0.66, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new CircleGeometry(0.36, 20).rotateX(-Math.PI / 2), color: '#1a1014', glow: 0, position: [0, 0.3, 0] }]),
  };
}

/** Mucus repair socket: a raw damaged-tissue cup with a pearl rim that the film spreads from. */
function mucusSocket(): MachineModel {
  const nubs: Part[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    nubs.push({ geometry: new SphereGeometry(0.1, 8, 6), color: '#f2ecff', glow: 0.7, position: [Math.cos(a) * 0.68, 0.26, Math.sin(a) * 0.68] });
  }
  return {
    body: mergeParts([{ geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.3], [0.25, 0.1], [0.0, 0.06]], 22), color: '#9a5a7a', color2: '#7a3e5c' }, ...nubs]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f6f2ff', glow: 0.5, position: [0, 0.06, 0], scale: [1, 0.4, 1] }]),
  };
}

/** Reserve vault: large multi-lobed bladder with fill marks; live fill + reserve band in MachineViews. */
function reserveVault(): MachineModel {
  const lobes: Part[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    lobes.push({ geometry: wobble(lathe([[0.62, 0], [0.7, 0.25], [0.5, 0.55], [0.0, 0.6]], 16), 0.03, 3, i), color: '#c98a7e', color2: '#9c5e62', position: [Math.cos(a) * 0.95, 0.05, Math.sin(a) * 0.95] });
  }
  const marks: Part[] = [0.25, 0.5, 0.75].map((f): Part => ({ geometry: new TorusGeometry(1.32, 0.035, 4, 32), color: '#ffe3c4', glow: 0.55, position: [0, 0.35 + 1.9 * f, 0], rotation: [Math.PI / 2, 0, 0] }));
  return {
    body: mergeParts([
      rootPad(1.55),
      ...lobes,
      { geometry: lathe([[1.1, 0], [1.2, 0.2], [0.9, 0.45], [0.6, 0.5]], 24), color: '#d98576', color2: '#b55c5e' },
      ...marks,
      { geometry: new TorusGeometry(0.42, 0.07, 6, 20), color: '#ffd8b8', glow: 0.7, position: [0, 2.45, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: new SphereGeometry(1.3, 28, 20), color: '#ffe6d8', glow: 0.12, position: [0, 1.3, 0], scale: [1, 0.95, 1] },
      { geometry: new SphereGeometry(0.7, 18, 12), color: '#ffe6d8', glow: 0.12, position: [0.95, 0.75, 0.55] },
      { geometry: new SphereGeometry(0.7, 18, 12), color: '#ffe6d8', glow: 0.12, position: [-0.95, 0.75, 0.55] },
    ]),
  };
}

/** Nutrient mixer: interleaved lobes around a churning core; pale-rainbow orbs orbit while it works (MachineViews). */
function nutrientMixer(): MachineModel {
  const lobes: Part[] = [];
  const tints = ['#ffb52e', '#ff4fa8', '#6fd36a', '#4fd8ff'];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    lobes.push({ geometry: wobble(new SphereGeometry(0.62, 16, 12), 0.04, 3, i), color: '#d7958a', color2: tints[i]!, glow: 0.15, position: [Math.cos(a) * 0.85, 0.85, Math.sin(a) * 0.85], scale: [0.85, 1.25, 0.85], rotation: [0, -a, 0.35] });
  }
  return {
    body: mergeParts([
      rootPad(1.5),
      ...lobes,
      { geometry: wobble(lathe([[0.55, 0], [0.6, 0.5], [0.45, 1.4], [0.25, 1.9], [0.32, 2.05]], 18), 0.03, 3), color: '#e7a59a', color2: '#b8707a' },
      { geometry: new TorusGeometry(0.4, 0.07, 6, 22), color: '#f3e9ff', glow: 0.9, position: [0, 2.05, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: new SphereGeometry(0.6, 18, 12), color: '#f6eeff', glow: 0.45, position: [0, 1.65, 0], scale: [1, 0.8, 1] }]),
  };
}

/** Regulator: a small synapse cluster; its directional light signal is a live orb (MachineViews). */
function regulator(): MachineModel {
  const parts: Part[] = [rootPad(0.75, '#8a6a8a')];
  parts.push({ geometry: wobble(lathe([[0.32, 0], [0.26, 0.4], [0.16, 0.9], [0.22, 1.05]], 14), 0.03, 3), color: '#c8a8d8', color2: '#8a6aa8', glow: 0.25 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({ geometry: new CapsuleGeometry(0.04, 0.55, 2, 5), color: '#e0c8ff', glow: 0.5, position: [Math.cos(a) * 0.28, 1.15, Math.sin(a) * 0.28], rotation: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1] });
    parts.push({ geometry: new SphereGeometry(0.09, 8, 6), color: '#f4e8ff', glow: 0.9, position: [Math.cos(a) * 0.55, 1.38, Math.sin(a) * 0.55] });
  }
  return { body: mergeParts(parts), sac: mergeParts([{ geometry: new SphereGeometry(0.3, 14, 10), color: '#efe0ff', glow: 0.5, position: [0, 1.15, 0] }]) };
}

/** Adaptive regulator: a larger branching synapse crown; the forecast indicator is live (MachineViews). */
function adaptiveRegulator(): MachineModel {
  const parts: Part[] = [rootPad(1.0, '#7a5a86')];
  parts.push({ geometry: wobble(lathe([[0.45, 0], [0.36, 0.5], [0.22, 1.3], [0.3, 1.6]], 16), 0.03, 3), color: '#c0a0e0', color2: '#7a5aa8', glow: 0.25 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push({ geometry: new CapsuleGeometry(0.05, 0.85, 2, 5), color: '#e4d0ff', glow: 0.5, position: [Math.cos(a) * 0.4, 1.85, Math.sin(a) * 0.4], rotation: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
    for (const k of [-0.35, 0.35]) parts.push({ geometry: new CapsuleGeometry(0.03, 0.35, 2, 4), color: '#f0e4ff', glow: 0.6, position: [Math.cos(a + k * 0.4) * 0.78, 2.25, Math.sin(a + k * 0.4) * 0.78], rotation: [Math.sin(a + k) * 1.2, 0, -Math.cos(a + k) * 1.2] });
    parts.push({ geometry: new SphereGeometry(0.08, 8, 6), color: '#ffffff', glow: 1, position: [Math.cos(a) * 0.86, 2.4, Math.sin(a) * 0.86] });
  }
  return { body: mergeParts(parts), sac: mergeParts([{ geometry: new SphereGeometry(0.42, 16, 10), color: '#efe0ff', glow: 0.5, position: [0, 1.75, 0], scale: [1, 0.8, 1] }]) };
}

/** Aperture ring for valves and vents: scaled per instance by actual openness (spec §12.2). */
export function apertureGeometry(): BufferGeometry {
  return mergeParts([{ geometry: new TorusGeometry(0.3, 0.09, 8, 20), color: '#ffffff', glow: 0.7 }]);
}

export const MODEL_BUILDERS: Readonly<Record<string, () => MachineModel>> = {
  reserveVault,
  nutrientMixer,
  regulator,
  adaptiveRegulator,
  mucusGland,
  defensiveColony,
  immuneBeacon,
  reliefOutlet,
  mucusSocket,
  fermenter,
  enzymeGland,
  gasVent,
  routingValve,
  scfaSocket,
  collector,
  digester,
  vacuole,
  starterColony,
  relay,
  distributor,
  uptakeSocket,
  fibreOverflow,
  wasteDrain,
  splitter,
  merger,
  absorptionNode,
  waterRecycler,
  generalistColony,
  fibreColony,
  proteinColony,
  waterSeep,
};

/** A single cute rounded bacterium for colony clusters (instanced). */
export function bacteriumGeometry(): BufferGeometry {
  // Kept low-poly (performance beats visuals): hundreds of these are drawn at once.
  return mergeParts([{ geometry: new CapsuleGeometry(0.09, 0.16, 2, 6), color: '#ffffff', glow: 0.6 }]);
}

/** Output port bud and input port collar (instanced, tinted by resource). */
export function portGeometries(): { out: BufferGeometry; in: BufferGeometry } {
  return {
    out: mergeParts([
      { geometry: new SphereGeometry(0.16, 10, 6), color: '#ffffff', glow: 0.7 },
      { geometry: new ConeGeometry(0.11, 0.22, 8), color: '#ffffff', glow: 0.7, position: [0, 0.17, 0] },
    ]),
    in: mergeParts([
      { geometry: new TorusGeometry(0.15, 0.06, 6, 12), color: '#ffffff', glow: 0.7, rotation: [Math.PI / 2, 0, 0] },
      { geometry: new SphereGeometry(0.08, 6, 4), color: '#2a1018' },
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

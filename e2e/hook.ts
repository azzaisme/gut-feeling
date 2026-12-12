/** Shared typing of the read-only debug hook (and the e2e-only test bridge) for the e2e specs. */
export type Game = {
  stage: number;
  time: number;
  biomass: number;
  ap: number;
  machines: number;
  links: { id: string; source: string; sourcePort: string; target: string; targetPort: string; resource: string; flow: number; gifted: boolean }[];
  colony: { vitality: number; population: number; feed: number; dormant: boolean; harvested: number } | null;
  sugarDelivered: number;
  gates: number[];
  openGates: string[];
  director: string[];
  caption: string;
  mode: string;
  biomassFromColonies: number;
  region: string;
  unlocked: string[];
  structures: { id: string; defId: string; region: string; resource: string | null; mature: boolean; gifted: boolean; status: string; statusResource: string | null; open: boolean; stamp: string | null }[];
  pressure: { niche: number; villus: number; basin: number; distal: number };
  basinVisible: boolean;
  drawnMachines: number;
  diagnosticsOpen: boolean;
  blueprints: { id: string; name: string; machines: number; links: number }[];
  event: { id: string; phase: string } | null;
  results: { id: string; success: boolean }[];
  villusVisible: boolean;
  nicheVisible: boolean;
  slots: (string | null)[];
  distalVisible: boolean;
  patches: { id: string; region: string; kind: string; strength: number; coated: boolean }[];
  orders: { id: string; beacon: string | null; patch: string; region: string; phase: string; eta: number; t: number; removed: number; emergency: boolean }[];
  beacons: { id: string; region: string; charge: number; cooldown: number; gifted: boolean }[];
  pathogenViews: { patches: number; cells: number; films: number; defence: number } | null;
  discoveredNodes: string[];
  regions: Record<string, { B: number; P: number; H: number; G: number; R: number }>;
  offer: { region: string; patch: string; offeredAt: number } | null;
  inspectorOpen: boolean;
  mapOpen: boolean;
  consumed: { enzyme: number; sugar: number };
  ordersDispatched: number;
  ordersCompleted: number;
  adaptations: string[];
  adaptationsOpen: boolean;
  valves: { id: string; by: string; open: boolean; override: boolean; passing: boolean }[];
  regulators: { id: string; rules: number; tier: string }[];
  buffers: Record<string, Record<string, number>>;
  membraneMeshes: number;
  neuralLines: number;
  finale: { status: string; elapsed: number; forecastLeft: number; attempt: number; interventions: number; success: boolean | null; wonAt: number | null; history: number };
  sandbox: { active: boolean; goal: number; completed: number };
  checkpoint: number;
  rng: number[];
  consoleOpen: boolean;
  endingT: number | null;
};

export type Bridge = {
  setAutoTick(on: boolean): void;
  runReferenceFinalePrep(undersized?: boolean): { time: number; gate5: number | null; log: { label: string; results: string[] }[] };
  approachPort(m: string, p: string): void;
  lookAtPort(m: string, p: string): void;
  lookAt(x: number, y: number, z: number): void;
  teleport(x: number, y: number, z: number, yaw?: number): void;
  runTicks(n: number): number;
  runReferenceStage1(max?: number): { time: number; gate: number | null; log: { label: string; results: string[] }[] };
  runReferenceCampaign(max?: number): { time: number; gate1: number | null; gate2: number | null; log: { label: string; results: string[] }[] };
  runReferenceCampaign3(max?: number): { time: number; gate1: number | null; gate2: number | null; gate3: number | null; log: { label: string; results: string[] }[] };
  runReferenceCampaign4(max?: number): { time: number; gate1: number | null; gate2: number | null; gate3: number | null; gate4: number | null; log: { label: string; results: string[] }[] };
  runReferenceCampaign5(max?: number): { time: number; gate4: number | null; gate5: number | null; log: { label: string; results: string[] }[] };
  findSpot(defId: string, padId: string, hx: number, hz: number): [number, number, number] | null;
  densify(targetLinks?: number): { links: number; machines: number };
  pathogenStress(patches?: number): { patches: number; orders: number; results: unknown[] };
  machinesNear(x: number, z: number, r?: number): { id: string; defId: string; x: number; y: number; z: number }[];
  command(c: Record<string, unknown>): { ok: boolean; entity?: string; reason?: string }[];
  grantBiomass(n: number): void;
  portPosition(m: string, p: string): [number, number, number];
};

export type AudioInfo = {
  state: string;
  muted: boolean;
  buses: Record<'master' | 'music' | 'sfx' | 'neural' | 'ambient', number>;
  voices: number;
  voicesByCue: Record<string, number>;
  peakVoices: number;
  refused: { gap: number; 'cue-cap': number; 'global-cap': number };
  started: number;
  emitters: number;
  globalCap: number;
  caps: Record<string, number>;
  bars: number;
  mood: string;
  rms: number;
};

export type Hook = {
  frames(): number;
  audio(): AudioInfo;
  audioBurst(cue: string, n: number): number;
  settings(): Record<string, unknown> & { bindings: Record<string, string[]> };
  state(): string;
  perf(): { programs: number; drawCalls: number; ticks: number; simTime: number; tier: string };
  sim(): { tick: number } | null;
  game(): Game | null;
  player(): { x: number; y: number; z: number; grounded: boolean } | null;
  pointerLocked(): boolean;
  samplePixels(): Promise<{ distinct: number; width: number; height: number }>;
  test: Bridge;
};

declare global {
  interface Window {
    __gf: Hook;
  }
}

/**
 * Wait until `n` more frames have rendered (aim, prompts, view syncs and input are processed once
 * per frame). Replaces fixed wall-clock sleeps, which fail when software rendering slows down.
 */
export async function settle(page: import('@playwright/test').Page, n = 3): Promise<void> {
  const f0 = await page.evaluate(() => window.__gf.frames());
  await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n] as [number, number], { timeout: 30_000, polling: 16 });
}

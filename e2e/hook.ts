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
};

export type Bridge = {
  approachPort(m: string, p: string): void;
  lookAtPort(m: string, p: string): void;
  lookAt(x: number, y: number, z: number): void;
  teleport(x: number, y: number, z: number, yaw?: number): void;
  runTicks(n: number): number;
  runReferenceStage1(max?: number): { time: number; gate: number | null; log: { label: string; results: string[] }[] };
};

export type Hook = {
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

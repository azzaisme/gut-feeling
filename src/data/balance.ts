/**
 * Balance data (spec §6.2, §6.3, §7.1, §7.2). Every tuning number the simulation uses lives here or
 * in the sibling data files — never as a scattered constant. Changes from the spec baseline are
 * documented inline and in STATUS.md (tuning log).
 */
import type { FoodComponent } from './resources';

export const SIM = {
  dt: 0.25,
  epsilon: 1e-6,
} as const;

export const ECONOMY = {
  startingBiomass: 45,
  startingAP: 0,
  /** Host emergency reserve (spec §6.2): +rate/s while the balance is below `cap`, never above it. */
  emergencyRate: 0.15,
  emergencyCap: 12,
  /** One-time expansion stipend granted when a new stage unlocks (spec §7.3). */
  stageStipend: 30,
  /** AP per stage milestone (spec §6.4). */
  stageAP: 3,
  /** AP for the first success of each host event type (spec §6.4). */
  firstEventAP: 1,
  /** Biomass for a repeat event success (spec §8.2). */
  repeatEventBiomass: 8,
  /** Undo window for the last build/link/demolish, simulation seconds (spec §5). */
  undoSeconds: 10,
  /** Build snap grid (spec §5). */
  snap: 0.5,
  /** Rotation increments (spec §5: R rotates 45°). */
  rotationStep: Math.PI / 4,
  /** Minimum gap between machine footprints, metres. */
  clearance: 0.25,
  repairCost: 2,
  repairAmount: 30,
  /** Fast-travel nodes are discovered on foot within this radius (spec §5). */
  nodeRadius: 4,
} as const;

/** Colony growth (spec §6.3). */
export const COLONY = {
  startVitality: 35,
  startPopulation: 20,
  vitalityGain: 0.45,
  populationGain: 0.3,
  /** Starvation (missing sugar) and water absence vitality loss per second at zero feed. */
  starveLoss: 0.35,
  thirstLoss: 0.6,
  /** Population decline per second at zero feed. */
  populationLoss: 0.12,
  dormantBelow: 20,
  resumeAbove: 30,
  /**
   * Tuning (M1): a dormant colony revives at this fraction of the normal vitality gain, so
   * reviving the withered starter frame is a visible effort rather than an instant pop.
   */
  dormantGainFactor: 0.5,
  harvestVitality: 45,
  /** factor = min(1, vitality / vitalityRef, population / populationRef). */
  vitalityRef: 70,
  populationRef: 65,
  viableVitality: 55,
  viablePopulation: 40,
  crowdingFree: 6,
  crowdingStep: 0.1,
  crowdingMin: 0.5,
} as const;

/** Machine integrity (spec §7.2). */
export const INTEGRITY = {
  start: 100,
  dormantBelow: 20,
  damageHighStress: 0.1,
  damageAcid: 0.25,
  recover: 0.12,
  stressPressure: 75,
  stressPathogen: 70,
} as const;

/** Regional environment model (spec §7.2). */
export const ENVIRONMENT = {
  feedWindowSeconds: 15,
  sinkWindowSeconds: 10,
  hydrationBase: 30,
  hydrationScale: 65,
  hydrationTau: 35,
  nutrientBase: 20,
  nutrientScale: 65,
  nutrientAbsorbCap: 15,
  nutrientTau: 30,
  barrierBase: 0.04,
  barrierMucus: 0.3,
  barrierMucusRef: 0.25,
  barrierScfa: 0.16,
  barrierScfaRef: 0.2,
  /**
   * Tuning (M3): SCFA incorporation counts up to 2× its reference rate (spec: min(1, s/0.20)).
   * At the spec cap the best healing a Stage 3 basin can get (+0.20/s) is outpaced by its pathogen
   * drag once P > 67, so the basin would decline until Stage 4 tools arrive — a forced circular
   * dependency that spec §7.3 forbids. With 2×, a fermenter feeding the SCFA socket (≥ 0.4/s) lifts
   * the basin barrier past 65, where its residual patches start to decay.
   */
  barrierScfaMax: 2,
  barrierPathogen: 0.003,
  barrierPressure: 0.002,
  barrierPressureFree: 45,
  starterBonus: 0.12,
  starterBonusFeed: 0.8,
  starterBonusPathogen: 15,
  barrierNaturalCap: 90,
  /**
   * Tuning (M5): pathogen and pressure drag never pull the barrier below this scar floor (healing
   * terms and events still apply). Together with PATHOGENS.carryingP an untended distal colon now
   * settles near B 20 / P 65 — damaged, readable and recoverable — instead of B 0 / P 100.
   */
  barrierScarFloor: 20,
  /**
   * Stage 1–2 tissue healing sockets accept sugar (spec §7.2). Sugar absorbed at uptake sockets
   * counts toward the SCFA healing term at this weight until SCFA exists.
   */
  sugarHealingWeight: 1,
  pressureDecay: 0.025,
  /**
   * Pressure G (spec §7.2): dG/dt = leak·gasLeak − vent·gasVent − decay·G + host − passiveRelief.
   * Tuning (M3): the spec's coefficients (0.35 / 0.65) are scaled ×30 together (10.5 / 19.5). At the
   * spec values the largest possible leak (one blocked fermenter, 0.15 gas/s) settles G at 2.1, so
   * pressure could never threaten anything and the vent would be pointless. Scaled, one leaking
   * fermenter settles at G ≈ 63 (just above the Stage 3 limit of 60), two drive it towards 100,
   * and the leak : vent ratio stays exactly the spec's. Decay keeps the spec's 0.025/s.
   */
  pressureLeak: 10.5,
  pressureVent: 19.5,
  /** Passive relief while a vent with a clear outlet exists in the region (spec §7.2: .15/s). */
  pressurePassiveRelief: 0.15,
  /** Recovery score weights R = wH·H + wN·N + wB·B + wP·(100−P) + wG·(100−G) + wV·V. */
  recovery: { h: 0.2, n: 0.2, b: 0.25, p: 0.2, g: 0.1, v: 0.05 },
  /** R cap without a fed, viable beneficial colony (generalist/fibre/protein) in the region. */
  desertedCap: 55,
} as const;

/** Pathogen patch model (spec §9.1). */
export const PATHOGENS = {
  growth: 0.12,
  barrierRef: 110,
  strengthRef: 110,
  /** Extra growth while a waste/residual buffer within `wasteRadius` is over 90 % full. */
  wasteBonus: 0.04,
  wasteFull: 0.9,
  wasteRadius: 10,
  passiveDecay: 0.06,
  passiveDecayBarrier: 65,
  earlyDecay: 0.1,
  earlyDecayBelowP: 15,
  /** Regional P = capped sum of patch strengths / 2. */
  pDivisor: 2,
  maxStrength: 100,
  maxPerRegion: 8,
  /** A fed defensive colony within `defenceRadius` of its root subtracts this per second, capped. */
  defenceRadius: 10,
  defencePerColony: 0.28,
  defenceCap: 0.56,
  /** Mucus-coated patch: −0.12/s for 30 s. Each coat uses `coatMucus` units incorporated at the region's mucus repair socket. */
  coatRate: 0.12,
  coatSeconds: 30,
  coatMucus: 4,
  /** Spread (spec §9.1): P > 50 for 30 s seeds a patch of 8 at a nearby susceptible anchor, taking 8 from the source; 60 s cooldown per region. */
  spreadP: 50,
  spreadHold: 30,
  spreadStrength: 8,
  spreadCooldown: 60,
  /** Shared-gate spread only while both regions' barriers are below this. */
  gateBarrier: 50,
  /**
   * Tuning (M5, spec §1.1 "readable emergencies", §7.3 "no forced circular dependency"): the residual
   * community's carrying capacity. Natural growth (incl. the waste bonus) stops while a region's P is
   * at or above this, so an untended colon degrades to a readable plateau (P ≈ 65, below the P > 70
   * integrity-damage line) instead of collapsing to P 100. Seeded nests (Residual bloom) and spread
   * still happen; every suppression tool works as before. The spec formula is unchanged below it.
   */
  carryingP: 65,
} as const;

/** Immune support orders (spec §9.2). */
export const IMMUNITY = {
  /** While charging, a beacon consumes real enzyme and sugar per second and gains charge. */
  enzymeRate: 0.12,
  sugarRate: 0.15,
  chargeRate: 5,
  maxCharge: 100,
  orderCost: 100,
  cooldown: 45,
  globalCap: 2,
  cells: 3,
  /** White blood cell travel speed along the walkable spline (m/s); ETA is clamped to 3–6 s. */
  cellSpeed: 7,
  etaMin: 3,
  etaMax: 6,
  /** Suppression: strength −2/s total for up to 15 s, then the cells retract. */
  suppressRate: 2,
  suppressSeconds: 15,
  retractSeconds: 3,
  /** Emergency director-assisted dispatch: P > 75 for 20 s with no working beacon; once per 180 s; free, −15 on one patch. */
  emergencyP: 75,
  emergencyHold: 20,
  emergencyEvery: 180,
  emergencyStrength: 15,
  /** An unanswered emergency offer lapses after this long (never fires on its own). */
  emergencyOfferSeconds: 45,
} as const;

/** Host supply (spec §6.2, §7.3). Quiet supply per collector site. */
export const HOST = {
  quietFood: 0.3,
  quietWater: 0.25,
  quietMix: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 } satisfies Record<FoodComponent, number>,
  /**
   * Quiet supply per accessible collector site by campaign stage (spec §7.3: 0.6/0.40 per site from
   * Stage 2, 0.9/0.55 from Stage 3, 1.2/0.75 from Stage 4).
   */
  quietByStage: [
    { fromStage: 1, food: 0.3, water: 0.25 },
    { fromStage: 2, food: 0.6, water: 0.4 },
    { fromStage: 3, food: 0.9, water: 0.55 },
    { fromStage: 4, food: 1.2, water: 0.75 },
  ],
  /**
   * Authored quiet composition per site (spec §7.3 "authored schedule of composition"). The villus
   * site is protein-rich so its protein guild can be fed locally (tuning, see STATUS M2 log).
   */
  siteMix: {
    niche: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    villus: { sugar: 0.36, amino: 0.37, lipid: 0.1, fibre: 0.17 },
    // Basin (proximal colon): the most fibre of any site, so one fermenter runs from local supply at
    // under half rate and the Fibre-rich meal fills it (spec §11 Stage 3). Tuning (M3): 0.5 fibre let
    // the reference finish Stage 3 at 11.3 sim min, below the 12–22 min band.
    basin: { sugar: 0.32, amino: 0.2, lipid: 0.16, fibre: 0.32 },
    // Distal colon (tuning, M4): lipid and fibre in the ratio one fermenter + one mucus gland use
    // (lipid ≈ 0.6 × fibre), amino just under one enzyme gland, the rest sugar for defensive colonies
    // and beacons — so a balanced distal factory never jams a digester lobe on quiet supply.
    distal: { sugar: 0.37, amino: 0.2, lipid: 0.16, fibre: 0.27 },
  } satisfies Record<string, Record<FoodComponent, number>>,
  /**
   * Part of a site's quiet water share delivered through its tissue seep (a named host source),
   * the rest to its collector. Allocated exactly once: seep + collector = the site's water.
   */
  seepWater: 0.12,
} as const;

/** Local suitability of each guild per region, 0.75–1.0 (spec §6.3, §7.2). Scales growth and yield. */
export const SUITABILITY: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  generalist: { niche: 1, villus: 0.9, basin: 0.85, distal: 0.8 },
  protein: { niche: 0.8, villus: 1, basin: 0.95, distal: 0.9 },
  fibre: { niche: 0.75, villus: 0.85, basin: 1, distal: 1 },
  defensive: { niche: 0.9, villus: 0.9, basin: 1, distal: 1 },
};

/** Progression rewards beyond stage gates (spec §6.4). */
export const PROGRESSION = {
  /** First viable new guild (other than the starter generalist) grants this much AP once. */
  firstGuildAP: 1,
  /** Hold counters tolerate a harmless flicker of this many seconds (spec §11). */
  holdGrace: 1,
} as const;

/** Seeded event scheduler (spec §8.2). */
export const SCHEDULER = {
  /**
   * The authored first event of a stage starts its forecast this long after the stage's region
   * opens (Stage 2: Breakfast 75 s after the villus opens; Stage 3: the Fibre-rich meal 150 s after
   * the basin opens, enough to walk in and grow a fermenter before the pressure lesson).
   */
  firstGapAfterUnlock: { 2: 75, 3: 150, 4: 120, 5: 90 } as Readonly<Record<number, number>>,
  /** Quiet gap between one event's result and the next forecast (seeded uniform). */
  gapMin: 70,
  gapMax: 130,
  /** An event type may not repeat within this many previous events (relaxed if nothing else fits). */
  antiRepeat: 2,
  /** Authored first event of a stage, before weighted seeded selection takes over. */
  authoredFirst: { 2: 'breakfast', 3: 'fibreRich', 4: 'residualBloom', 5: 'mixedDinner' } as Readonly<Record<number, string>>,
} as const;

/** Automation (spec §10): regulators send control signals only. */
export const AUTOMATION = {
  /** Default hysteresis, units. */
  hysteresis: 5,
  /** Evaluate once per second. */
  evalSeconds: 1,
  /** Minimum time between two changes of one valve. */
  minChangeSeconds: 3,
  /** Adaptive regulator emergency policy: its region's P above / H below these, or a colony this weak. */
  emergencyP: 60,
  emergencyH: 35,
  emergencyVitality: 30,
} as const;

/** Stage 5 storage gate (spec §7.3): units held in real storage buffers (vacuoles, reserve vaults). */
export const STAGE5 = {
  water: 30,
  mixed: 30,
  recovery: 65,
  guilds: 3,
  hold: 15,
} as const;

import { Quaternion, Vector3 } from 'three';
import { NICHE } from '../data/niche';
import { PlayerController, type MoveIntent } from '../player/Controller';
import { Input } from '../player/Input';
import { GameRenderer } from '../render/GameRenderer';
import { MachineViews } from '../render/MachineViews';
import { MembraneViews } from '../render/MembraneViews';
import { buildNicheView, type NicheView } from '../render/NicheScene';
import { buildVillusView, type VillusView } from '../render/VillusScene';
import { buildBasinView, type BasinView } from '../render/BasinScene';
import { buildDistalView, type DistalView } from '../render/DistalScene';
import { PathogenViews } from '../render/PathogenViews';
import { DISTAL } from '../data/distal';
import { PERISTALSIS, setGloopTier, setSharedEnvironment } from '../render/Materials';
import { VILLUS } from '../data/villus';
import { BASIN } from '../data/basin';
import { regionAtPoint } from '../data/world';
import { activeModifiers } from '../sim/EventModifiers';
import { throttledLinks } from '../sim/Network';
import { RESOURCES } from '../data/resources';
import { isQualityLevel, tierForGpu, type QualityLevel } from '../render/QualityPresets';
import { ToolViews } from '../render/ToolViews';
import { ToolViewModel } from '../render/ToolViewModel';
import { createNewGame } from '../sim/Entities';
import { FixedClock } from '../sim/FixedClock';
import { Simulation } from '../sim/Simulation';
import type { WorldState } from '../sim/WorldState';
import { Catalogue } from '../ui/Catalogue';
import { Hud } from '../ui/Hud';
import { Inspector } from '../ui/Inspector';
import { AdaptationsPanel } from '../ui/Adaptations';
import { PerfOverlay, type PerfSnapshot } from '../ui/PerfOverlay';
import { StatsPanel, gpuRendererString, type StatsValues } from '../ui/StatsPanel';
import { Screens } from '../ui/Screens';
import { focusSafely } from '../ui/dom';
import { CollisionWorld } from '../world/CollisionWorld';
import { buildWorldCollision, type WorldGates } from '../world/WorldLayout';
import { NeuralLog } from '../ui/NeuralLog';
import { RegionMap } from '../ui/RegionMap';
import { ACESFilmicToneMapping, AgXToneMapping, Color, FogExp2, Frustum, Matrix4, NeutralToneMapping, NoToneMapping, Sphere, type Texture } from 'three';
const TONE_MAPPINGS = { aces: ACESFilmicToneMapping, neutral: NeutralToneMapping, agx: AgXToneMapping, none: NoToneMapping } as const;
import { Gameplay } from './Gameplay';
import { RollingSamples } from './PerfStats';
import { renderAuditOf } from '../render/RenderAudit';
import { withTessellation } from '../render/GeometryKit';
import { setLodView } from '../render/LodView';
import { buildCavernEnvironment } from '../render/Environment';
import { installTestBridge } from './TestBridge';
import { SettingsStore, defaultSettings, type Settings } from './Settings';
import { FinaleConsole } from '../ui/FinaleConsole';
import { EndingDirector, endingWarmupMesh } from './Ending';
import { SaveStore, MANUAL_SLOTS, RESUMABLE_SLOTS, ALL_SLOTS, SLOT_LABELS, exportFileName, migrateLegacy, type ManualSlot, type SlotId, type SaveResult } from '../persistence/SaveStore';
import { AutosavePolicy, type AutosaveReason } from '../persistence/Autosave';
import { ago, playtime, type SlotAction, type SlotsMode } from '../ui/SlotsScreen';
import { finaleActive, retryFromCheckpoint } from '../sim/Finale';
import { viableGuilds } from '../sim/Colonies';
import { TRAVEL_NODES } from '../data/world';
import { FINALE } from '../data/finale';
import type { ResultsData } from '../ui/Screens';
import { CONTROL_STATES, StateMachine, type AppState } from './StateMachine';
import { AudioDirector, type Emitter } from '../audio/AudioDirector';
import { WorldPulseDriver } from '../render/WorldPulse';
import { glowMaterial } from '../render/Materials';
import { Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';
import { AudioObserver, musicFor, nearbyEmitters, recoveryOf } from '../audio/AudioObserver';
import type { CueId } from '../audio/Synth';
import { defaultBindings, keyLabel, rebind } from '../player/Keybinds';
import type { Action } from '../player/Input';

export interface GameAppOptions {
  debug: boolean;
  /** Benchmark pinning from the URL (`?quality=low&adaptive=0`); not persisted. */
  pinnedQuality: QualityLevel | null;
  pinnedAdaptive: boolean | null;
}

export interface Session {
  sim: Simulation;
  controller: PlayerController;
  gameplay: Gameplay;
  /** Immutable pre-test checkpoint (spec §11.1), kept across retries and in its own save slot. */
  checkpoint: string | null;
  /** The manual slot this run belongs to (chosen at New Game, or the slot it was loaded from / last saved to). */
  slot: ManualSlot | null;
  /** Last successful manual save: simulated time and wall-clock ISO time. */
  lastManual: { time: number; at: string; slot: ManualSlot } | null;
  /** Last autosave attempt. */
  lastAuto: { at: string; ok: boolean; reason: AutosaveReason; message: string | null } | null;
}

const SPAWN = new Vector3(...NICHE.spawn);
/** Where the last glowing microbe floats in the menu scene (beside the withered starter colony). */
const MICROBE_AT: [number, number, number] = [4.9, 1.25, -2.6];

function buildMenuMicrobe(): Group {
  const g = new Group();
  g.name = 'menu-microbe';
  const core = new Mesh(new SphereGeometry(0.16, 14, 10), new MeshBasicMaterial({ color: '#fff0b8' }));
  const halo = new Mesh(new SphereGeometry(0.42, 14, 10), glowMaterial('#ffc46a', 0.32));
  halo.renderOrder = 4;
  g.add(core, halo);
  g.visible = false;
  return g;
}

/** Radians of look per pixel of mouse movement at sensitivity 1. */
const BASE_LOOK = 0.0022;
const INTRO_SWEEP_SECONDS = 2.8;

const _eye = new Vector3();
const _fwd = new Vector3();
const _q = new Quaternion();
const _lookTarget = new Vector3(0, 1.2, -5);
// M9 palette: warm rose/amber haze instead of near-black fog (soft depth gradient, art target).
// M10: bright peach/rose haze — distant arches and the vault glow instead of sinking into plum.
const FOG_NICHE = new Color('#a04c60');
const FOG_VILLUS = new Color('#a85462');
const FOG_BASIN = new Color('#b0605e');
const FOG_DISTAL = new Color('#a04e68');
/** Tone-mapping exposure per region (spec §12.3 "exposure tuned per region without abrupt jumps"). */
// M13: Neutral tone mapping has no ACES pre-gain (×1/0.6), so the per-region exposures are ×1.15
// of the M12 values (A/B in RENDER_AUDIT: mid-tones match, highlights keep their hue).
const EXPOSURE = { niche: 1.06, villus: 1.09, basin: 1.13, distal: 1.09 };
const _fogTarget = new Color();
const _lodDir = new Vector3();
/** Region portals: the corridors are the only openings between regions (spec §15.4 culling). */
const PORTAL_NV = new Sphere(new Vector3(VILLUS.boundaryX, 3.2, 0), 5.5);
const PORTAL_VB = new Sphere(new Vector3(BASIN.boundaryX, 3.2, 0), 5.5);
const PORTAL_BD = new Sphere(new Vector3(BASIN.center[0], 3.2, DISTAL.boundaryZ), 5.5);
const PORTAL_RANGE = 40;
const _frustum = new Frustum();
const _proj = new Matrix4();

/**
 * Owns the screen/state machine, the fixed simulation clock, the render loop and the lifecycle
 * (blur/visibility/pointer-lock pauses, context loss, teardown). Simulation logic lives in sim/.
 */
export class GameApp {
  readonly sm = new StateMachine();
  readonly settings: SettingsStore;
  readonly clock = new FixedClock();
  private renderer: GameRenderer | null = null;
  private world: NicheView | null = null;
  private villus: VillusView | null = null;
  private basin: BasinView | null = null;
  private distal: DistalView | null = null;
  private pathogenViews: PathogenViews | null = null;
  /** Regions drawn this frame (spec §15.4 region visibility culling). */
  private readonly visibleRegions = new Set<string>(['niche']);
  private visibleKey = 'niche';
  private machineViews: MachineViews | null = null;
  private membraneViews: MembraneViews | null = null;
  private toolViews: ToolViews | null = null;
  /** M11 held link tool (camera child, toggleable). */
  private viewModel: ToolViewModel | null = null;
  private readonly catalogue: Catalogue;
  private readonly inspector: Inspector;
  private collisionKey = '';
  /** Beacon selected for map targeting (spec §9.2). */
  private mapBeacon: string | null = null;
  private readonly journal: NeuralLog;
  private readonly adaptations: AdaptationsPanel;
  private readonly map: RegionMap;
  private menuState: WorldState = createNewGame('menu');
  private readonly collision = new CollisionWorld();
  private input: Input | null = null;
  private readonly screens: Screens;
  private readonly hud: Hud;
  private readonly perfOverlay: PerfOverlay | null;
  /** M12: release "Show performance" panel (Settings). */
  private readonly statsPanel: StatsPanel;
  private readonly statsValues: StatsValues = { fps: 0, frameP50: 0, frameP95: 0, tier: '-', renderScale: 1, dpr: 1, drawCalls: 0, triangles: 0, gpu: 'unknown' };
  private lastStats = 0;
  private session: Session | null = null;
  private settingsReturn: 'menu' | 'pause' = 'menu';
  private readonly frameTimes = new RollingSamples(600);
  private readonly cpuTimes = new RollingSamples(600);
  private readonly tickTimes = new RollingSamples(600);
  private lastFrame = 0;
  /** Frames rendered since boot (tests wait on frames, not on wall-clock time). */
  private frameCount = 0;
  private fpsFrames = 0;
  private fpsWindowStart = 0;
  private fps = 0;
  private lastOverlay = 0;
  private elapsed = 0;
  private bobPhase = 0;
  private intro = { t: 0, from: new Vector3(), fromQ: new Quaternion() };
  private readonly intent: MoveIntent = { moveX: 0, moveZ: 0, sprint: false, jump: false };
  private readonly mouse = { x: 0, y: 0 };
  private lockPending = false;
  private pendingPixelSample: ((r: { distinct: number; width: number; height: number }) => void) | null = null;
  private readonly disposers: (() => void)[] = [];
  private readonly console: FinaleConsole;
  private ending: EndingDirector | null = null;
  private creditsReturn: 'menu' | 'results' = 'menu';
  /** Local saves (spec §16): IndexedDB → localStorage → memory; opened during boot. */
  private store: SaveStore | null = null;
  private readonly autosave = new AutosavePolicy();
  /** Slot chosen for the next New Game. */
  private pendingSlot: ManualSlot | null = null;
  private slotsReturn: 'menu' | 'pause' = 'menu';
  private slotsMode: SlotsMode = 'load';
  private continueSlot: SlotId | null = null;
  private menuRefreshSeq = 0;
  /** Counts for tests/diagnostics (read-only hook). */
  private readonly saveStats = { autosaves: 0, autosaveFailures: 0, manual: 0, manualFailures: 0, lastReason: '' as string, contextLostSaved: null as boolean | null };
  /** Test bridge only: when false the frame loop does not advance the simulation (runTicks does). */
  autoTick = true;
  /** Sound (spec §14): created lazily on the first user gesture. */
  readonly audio = new AudioDirector();
  private readonly audioObserver = new AudioObserver();
  private readonly emitterList: Emitter[] = [];
  private emitterTimer = 0;
  private emittersOn = false;
  /** Toggle-sprint latch (spec §13.3). */
  private sprintLatched = false;
  /** Shared world-pulse ring: menu living pulse, gate pulses, Stage 5 whole-world neural pulse. */
  readonly pulses = new WorldPulseDriver();
  private gatesSeen = -1;
  /** The single surviving glowing microbe behind the main menu (spec §2 opening). */
  private menuMicrobe: Group | null = null;

  constructor(private readonly root: HTMLElement, private readonly opts: GameAppOptions) {
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    this.settings = new SettingsStore(storage, defaultSettings(prefersReduced));
    const uiLayer = document.createElement('div');
    uiLayer.id = 'ui';
    root.append(uiLayer);
    this.hud = new Hud(uiLayer);
    this.screens = new Screens(uiLayer, {
      onNewGame: () => void this.newGame(),
      onStory: () => {
        // Replay the pre-story without starting a run (stays in MENU state).
        this.screens.storyOnly = true;
        this.screens.show('intro');
      },
      onEnterWorld: () => void this.enterWorld(),
      onIntroBack: () => {
        if (this.screens.storyOnly) {
          this.screens.storyOnly = false;
          this.screens.show('menu');
        } else this.go('MENU');
      },
      onResume: () => void this.enterWorld(),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
      onSettingsChange: (patch) => this.settings.update(patch),
      onSettingsReset: () => {
        this.settings.reset();
        this.screens.renderSettings(this.settings.get(), this.settings.lastError);
      },
      onRebind: (action, code, swap) => {
        const r = rebind(this.settings.get().bindings, action, code, swap);
        if (r.ok) this.settings.update({ bindings: r.bindings });
        this.screens.renderSettings(this.settings.get(), this.settings.lastError);
        if (r.ok) focusSafely(document.getElementById(`key-${action}`));
        return r;
      },
      onResetKeys: () => {
        this.settings.update({ bindings: defaultBindings() });
        this.screens.renderSettings(this.settings.get(), this.settings.lastError);
        focusSafely(document.getElementById('btn-reset-keys'));
      },
      onToggleFullscreen: () => void this.toggleFullscreen(),
      onCredits: () => {
        this.creditsReturn = this.sm.state === 'RESULTS' ? 'results' : 'menu';
        this.screens.show('credits');
      },
      onCloseCredits: () => this.screens.show(this.creditsReturn),
      onMainMenu: () => this.leaveToMenu(),
      onRetryBoot: () => void this.retry(),
      onReload: () => window.location.reload(),
      onContinue: () => void this.continueLatest(),
      onOpenSlots: (mode) => void this.openSlots(mode),
      onSlotAction: (mode, action, slot, file) => void this.slotAction(mode, action, slot, file),
      onCloseSlots: () => this.closeSlots(),
      onRetryFinale: () => this.retryFinale(),
      onReturnToBuilding: () => this.returnToBuilding(),
      onContinueEcosystem: () => this.continueEcosystem(),
      onSkipEnding: () => this.finishEnding(),
    });
    this.screens.reducedMotion = this.settings.get().reducedMotion;
    this.catalogue = new Catalogue(uiLayer, {
      onBuild: (defId) => {
        const g = this.session?.gameplay;
        if (!g) return;
        const slot = g.slots.indexOf(defId);
        if (slot >= 0) g.selectSlot(slot);
        else {
          g.setMode('build');
          g.build.select(defId);
        }
        this.closePanel();
      },
      onStamp: (id) => {
        this.session?.gameplay.startStamp(id);
        this.closePanel();
      },
      onRenameBlueprint: (id, name) => {
        this.panelCommand({ type: 'RenameBlueprint', id, name });
        const s = this.session?.sim.state;
        if (s) this.catalogue.open(s.stage, s.biomass, s.blueprints);
      },
      onDeleteBlueprint: (id) => {
        this.panelCommand({ type: 'DeleteBlueprint', id });
        const s = this.session?.sim.state;
        if (s) this.catalogue.open(s.stage, s.biomass, s.blueprints);
      },
      onAssign: (defId, slot) => {
        this.session?.gameplay.assignSlot(defId, slot);
        this.hud.setHotbar(this.session?.gameplay.slots ?? [], this.session?.gameplay.selected ?? -1, this.session?.sim.state.biomass ?? 0, this.session?.sim.state.stage ?? 1);
      },
      onClose: () => this.closePanel(),
    });
    this.inspector = new Inspector(uiLayer, {
      onRemoveLink: (id) => this.panelCommand({ type: 'RemoveLink', id }),
      onSetResource: (id, resource) => this.panelCommand({ type: 'SetMachineConfig', id, resource }),
      onSetReserve: (id, reserve) => this.panelCommand({ type: 'SetMachineConfig', id, reserve }),
      onSetSplit: (id, ratio, overflow) => this.panelCommand({ type: 'SetMachineConfig', id, ...(ratio !== undefined ? { ratio } : {}), ...(overflow !== undefined ? { overflow } : {}) }),
      onSetValve: (id, patch) => this.panelCommand({ type: 'SetMachineConfig', id, ...patch }),
      onSetFill: (id, fillBelow) => this.panelCommand({ type: 'SetMachineConfig', id, fillBelow }),
      onSetRule: (id, rule, ruleId) => this.panelCommand({ type: 'SetRegulatorRule', id, rule, ...(ruleId ? { ruleId } : {}) }),
      onRemoveRule: (id, ruleId) => this.panelCommand({ type: 'RemoveRegulatorRule', id, ruleId }),
      onResumeValve: (id) => this.panelCommand({ type: 'ResumeValveControl', id }),
      onSendOrder: (beacon, patch) => {
        this.panelCommand({ type: 'SendImmuneOrder', beacon, patch });
      },
      onPickOnMap: (beacon) => {
        const s = this.session;
        if (!s) return;
        this.inspector.close();
        this.mapBeacon = beacon;
        const f = s.controller.getFeet(new Vector3());
        this.map.open(s.sim.state, [f.x, f.z], s.controller.yaw, beacon);
      },
      onCancelStamp: (stamp) => {
        this.panelCommand({ type: 'CancelStamp', stamp });
        this.closePanel();
      },
      onRepair: (id) => this.panelCommand({ type: 'Repair', id }),
      onDemolish: (id) => {
        this.panelCommand({ type: 'DemolishMachine', id });
        this.closePanel();
      },
      onPin: (id) => {
        if (this.session) this.session.gameplay.pinned = id;
        this.closePanel();
      },
      onClose: () => this.closePanel(),
    });
    this.journal = new NeuralLog(uiLayer, { onClose: () => this.closePanel() });
    this.adaptations = new AdaptationsPanel(uiLayer, {
      onPurchase: (id) => {
        this.panelCommand({ type: 'PurchaseAdaptation', id });
        const s = this.session?.sim.state;
        if (s) this.adaptations.render(s);
      },
      onReset: () => {
        this.panelCommand({ type: 'ResetAdaptations' });
        const s = this.session?.sim.state;
        if (s) this.adaptations.render(s);
      },
      onClose: () => this.closePanel(),
    });
    this.console = new FinaleConsole(uiLayer, {
      onBegin: () => this.beginFinale(),
      onClose: () => this.closePanel(),
    });
    this.map = new RegionMap(uiLayer, {
      onClose: () => this.closePanel(),
      onTarget: (beacon, patch) => {
        const s = this.session;
        if (!s) return;
        const r = s.gameplay.command({ type: 'SendImmuneOrder', beacon, patch }, true)[0];
        s.gameplay.afterTicks(1, this.elapsed);
        if (r?.ok) this.closePanel();
        else {
          const f = s.controller.getFeet(new Vector3());
          this.map.render(s.sim.state, [f.x, f.z], s.controller.yaw);
        }
      },
      onTravel: (node) => {
        const s = this.session;
        if (!s) return;
        if (s.gameplay.travel(node)) this.closePanel();
      },
      onAcceptEmergency: () => {
        const s = this.session;
        if (!s) return;
        s.gameplay.command({ type: 'AcceptEmergencyDispatch' }, true);
        s.gameplay.afterTicks(1, this.elapsed);
        this.closePanel();
      },
      onWaypoint: (p, label) => {
        const g = this.session?.gameplay;
        if (!g) return;
        if (!p) {
          g.setWaypoint(null);
          return;
        }
        g.setWaypoint(p);
        this.hud.showToast(`Waypoint: ${label}`, false, this.elapsed);
        this.closePanel();
      },
    });
    this.perfOverlay = opts.debug ? new PerfOverlay(uiLayer) : null;
    this.statsPanel = new StatsPanel(uiLayer);
    this.statsPanel.setVisible(this.settings.get().showPerformance);
    // Audio: unlock on any gesture (Start/Resume included); soft UI clicks; a gentle cue for
    // every rejected action (the toast already says why — critical alerts are always visual).
    const unlock = () => void this.audio.unlock();
    this.listen(window, 'pointerdown', unlock, true);
    this.listen(window, 'keydown', unlock, true);
    this.listen(uiLayer, 'click', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('button')) this.audio.cue('ui');
    });
    this.hud.onBadToast = () => this.audio.cue('invalid');
    this.listen(document, 'fullscreenchange', () => {
      if (this.screens.visible === 'settings') this.screens.renderSettings(this.settings.get(), this.settings.lastError);
    });
    this.applyDomSettings(this.settings.get());
    this.sm.onChange((to, from) => this.onStateChange(to, from));
    this.settings.onChange((s) => this.applySettings(s));

    this.listen(window, 'keydown', (e) => this.onKeyDown(e as KeyboardEvent));
    this.listen(window, 'blur', () => this.pauseIfPlaying());
    this.listen(document, 'visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.pauseIfPlaying();
      this.lastFrame = 0;
    });
    // Errors thrown inside the frame loop or boot are handled as fatal there (with Retry);
    // other stray errors are logged so they show up in the console and in smoke tests.
    this.listen(window, 'unhandledrejection', (e) => console.error('[gut-feeling] unhandled rejection:', (e as PromiseRejectionEvent).reason));
  }

  private listen(t: EventTarget, type: string, fn: (e: Event) => void, capture = false): void {
    t.addEventListener(type, fn, capture);
    this.disposers.push(() => t.removeEventListener(type, fn, capture));
  }

  get state(): AppState {
    return this.sm.state;
  }

  // ---------------------------------------------------------------- boot
  async boot(): Promise<void> {
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    try {
      this.screens.show('boot');
      this.screens.setBootProgress(0.05, 'Starting renderer…');
      await nextFrame();
      const renderer = new GameRenderer(this.root, {
        onContextLost: () => this.onContextLost(),
        onContextRestored: () => this.onContextRestored(),
        onScaleChange: (_c, line) => console.info(line),
      });
      this.renderer = renderer;
      // M13: first-launch tier from the GPU (software → Low, integrated → Medium, discrete → High);
      // a stored choice always wins, and Settings can override it (persisted).
      this.detectedTier = tierForGpu(gpuRendererString(renderer.renderer.getContext()));
      this.settings.setDetectedQuality(this.detectedTier);
      const s = this.settings.get();
      renderer.setQuality(this.qualityLevel(s), s.resolutionScale, this.adaptiveEnabled(s));
      renderer.camera.fov = s.fov;
      renderer.camera.updateProjectionMatrix();

      this.screens.setBootProgress(0.3, 'Growing the landing niche…');
      await nextFrame();
      // M13: procedural IBL environment (PMREM, generated once before the materials exist; again
      // after a context restore). Assigned per material family (Materials.setSharedEnvironment).
      this.environment = buildCavernEnvironment(renderer.renderer);
      setSharedEnvironment(this.environment.texture);
      // Gloop: the wet clearcoat lobe follows the boot tier (Low keeps cheaper programs).
      setGloopTier(renderer.preset.level);
      // M13: landmark/scatter/cavern tessellation follows the tier picked at boot (shared factories).
      const built = withTessellation(renderer.preset.level, () => {
        const world = buildNicheView(renderer.preset);
        return {
          world,
          villus: buildVillusView(world.scene, world.uniforms, renderer.preset),
          basin: buildBasinView(world.scene, world.uniforms, renderer.preset),
          distal: buildDistalView(world.scene, world.uniforms, renderer.preset),
          pathogens: new PathogenViews(world.scene, world.uniforms),
        };
      });
      this.world = built.world;
      this.villus = built.villus;
      this.basin = built.basin;
      this.distal = built.distal;
      this.pathogenViews = built.pathogens;
      this.menuMicrobe = buildMenuMicrobe();
      this.world.scene.add(this.menuMicrobe);
      this.setWorldCollision({ nicheOpen: false, villusEastOpen: false, basinSouthOpen: false });

      this.screens.setBootProgress(0.55, 'Growing living machines…');
      await nextFrame();
      this.machineViews = new MachineViews(this.world.scene, this.world.uniforms, renderer.preset.level);
      this.machineViews.setDetail(renderer.preset.detail);
      this.machineViews.setTier(renderer.preset.level);
      this.membraneViews = new MembraneViews(this.world.scene, this.world.uniforms);
      this.membraneViews.setPatterns(this.settings.get().patterns);
      this.toolViews = new ToolViews(this.world.scene);
      // The camera joins the scene so its child (the held tool) is drawn.
      this.world.scene.add(renderer.camera);
      this.viewModel = new ToolViewModel(renderer.camera, this.world.uniforms);
      this.viewModel.setEnabled(s.toolViewModel);

      this.screens.setBootProgress(0.75, 'Preparing shaders…');
      await nextFrame();
      this.input = new Input(renderer.canvas);
      this.input.bindings = { ...this.settings.get().bindings };
      this.input.onPointerLockChange = (locked) => {
        if (!locked) this.pauseIfPlaying();
      };
      this.placeMenuCamera(0);
      // Warm every program the session can use (machines, membranes, packets, ghosts, icons) so
      // nothing compiles during play.
      this.machineViews.primeForWarmup(true);
      this.membraneViews.primeForWarmup(true);
      this.toolViews.primeForWarmup(true);
      this.viewModel.primeForWarmup(true);
      this.villus.primeForWarmup(true);
      this.basin.primeForWarmup(true);
      this.distal.primeForWarmup(true);
      this.pathogenViews.primeForWarmup(true);
      PERISTALSIS.amount.value = 1; // the pulse branch is uniform-driven (same program); exercise it once
      const droplet = endingWarmupMesh(); // the ending tour's droplet (M6)
      this.world.scene.add(droplet);
      renderer.warm(this.world.scene);
      this.world.scene.remove(droplet);
      PERISTALSIS.amount.value = 0;
      this.machineViews.primeForWarmup(false);
      this.membraneViews.primeForWarmup(false);
      this.toolViews.primeForWarmup(false);
      this.villus.primeForWarmup(false);
      this.basin.primeForWarmup(false);
      this.distal.primeForWarmup(false);
      this.pathogenViews.primeForWarmup(false);
      this.showMenuWorld();

      this.screens.setBootProgress(0.92, 'Opening saves…');
      await this.openStore();

      this.screens.setBootProgress(1, 'Ready');
      console.info(renderer.profileLine('boot'));
      this.lastFrame = 0;
      renderer.renderer.setAnimationLoop((t) => this.frame(t));
      this.go('MENU');
      this.installDebugHook();
    } catch (err) {
      this.fatal(err);
    }
  }

  private async retry(): Promise<void> {
    this.teardownRuntime();
    if (this.sm.state === 'ERROR') this.sm.go('BOOT');
    await this.boot();
  }

  private fatal(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    console.error('[gut-feeling] fatal:', err);
    this.renderer?.renderer.setAnimationLoop(null);
    this.input?.releaseLock();
    this.hud.setVisible(false);
    this.sm.go('ERROR');
    this.screens.showError(message);
  }

  private teardownRuntime(): void {
    this.session = null;
    this.input?.dispose();
    this.input = null;
    this.machineViews?.dispose();
    this.machineViews = null;
    this.membraneViews?.dispose();
    this.membraneViews = null;
    this.toolViews?.dispose();
    this.toolViews = null;
    this.villus?.dispose();
    this.villus = null;
    this.basin?.dispose();
    this.basin = null;
    this.distal?.dispose();
    this.distal = null;
    this.pathogenViews?.dispose();
    this.pathogenViews = null;
    this.menuMicrobe?.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      (m.material as MeshBasicMaterial | undefined)?.dispose();
    });
    this.menuMicrobe = null;
    this.pulses.clear();
    this.world?.dispose();
    this.world = null;
    this.collision.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }

  // ---------------------------------------------------------------- states
  private go(to: AppState): void {
    if (!this.sm.go(to)) console.warn(`[gut-feeling] ignored illegal transition ${this.sm.state} → ${to}`);
  }

  private onStateChange(to: AppState, from: AppState): void {
    const input = this.input;
    const controlling = CONTROL_STATES.has(to);
    if (input) {
      input.enabled = controlling;
      if (!controlling) {
        input.clear();
        input.releaseLock();
      }
    }
    this.hud.setVisible(controlling || to === 'PANEL');
    if (to !== 'PANEL') {
      this.catalogue.close();
      this.inspector.close();
      this.journal.close();
      this.map.close();
      this.console.close();
    }
    if (!controlling) {
      this.toolViews?.hideAll();
      this.hud.setFlowLabels(null);
      this.flowItems.length = 0;
    }
    switch (to) {
      case 'MENU':
        this.ending?.dispose();
        this.ending = null;
        this.session = null; // the previous run stops ticking and is released
        this.showMenuWorld();
        this.screens.show('menu');
        void this.refreshContinue();
        break;
      case 'RESULTS':
        this.screens.show('results');
        break;
      case 'ENDING':
        this.screens.show('ending');
        break;
      case 'PANEL':
        this.screens.show('none');
        break;
      case 'INTRO':
        this.startSession();
        if (this.session) this.session.slot = this.pendingSlot;
        this.intro.t = 0;
        if (this.renderer) {
          this.intro.from.copy(this.renderer.camera.position);
          this.intro.fromQ.copy(this.renderer.camera.quaternion);
        }
        this.screens.show('intro');
        break;
      case 'PLAYING':
      case 'FINALE':
      case 'SANDBOX':
        this.screens.show('none');
        this.screens.setPauseNotice(null);
        if (from === 'INTRO') this.hud.resetHint();
        this.clock.reset(); // no catch-up spike after resume
        this.lastFrame = 0;
        this.renderer?.adaptive.resetWindow();
        break;
      case 'PAUSED':
        this.updatePauseSaveInfo();
        this.screens.show('pause');
        break;
      default:
        break;
    }
  }

  /**
   * Start a session from a new game or from a canonical state (checkpoint restore, saved ecosystem):
   * views and collision are rebuilt from the state, never from serialized meshes (spec §16).
   */
  private startSession(from?: { state: WorldState; spawn?: { position: Vector3; yaw: number; pitch?: number }; checkpoint?: string | null }): void {
    const state = from?.state ?? createNewGame(`run-${Date.now().toString(36)}`);
    const sim = new Simulation(state);
    // Collision follows the gates already open in this state (a loaded or restored world), so the
    // player stands on every region the save has opened.
    const open = state.progress.openGates;
    this.setWorldCollision({ nicheOpen: open.includes('niche-outlet'), villusEastOpen: open.includes('villus-east'), basinSouthOpen: open.includes('basin-south') });
    let spawn = SPAWN;
    let yaw: number = NICHE.spawnYaw;
    if (from?.spawn) {
      spawn = from.spawn.position;
      yaw = from.spawn.yaw;
    } else if (from && state.player) {
      // A save resumes exactly where the engineer stood (validated: finite, inside an open region).
      spawn = new Vector3(...state.player.position);
      yaw = state.player.yaw;
    } else if (from) {
      const node = TRAVEL_NODES.find((n) => n.id === state.progress.lastSafeNode) ?? TRAVEL_NODES[0]!;
      spawn = new Vector3(...node.position);
      yaw = node.yaw;
    }
    this.membraneViews?.reset();
    this.machineViews?.resetTransitions();
    this.hud.resetSession(state);
    const controller = new PlayerController(this.collision, spawn, yaw);
    if (from?.spawn?.pitch !== undefined) controller.pitch = from.spawn.pitch;
    else if (from && !from.spawn && state.player) controller.pitch = state.player.pitch;
    const world = this.world;
    if (!world || !this.villus || !this.basin || !this.distal || !this.pathogenViews || !this.machineViews || !this.membraneViews || !this.toolViews) throw new Error('views not ready');
    const gameplay = new Gameplay({
      sim,
      controller,
      hud: this.hud,
      machines: this.machineViews,
      membranes: this.membraneViews,
      tools: this.toolViews,
      niche: world,
      villus: this.villus,
      basin: this.basin,
      distal: this.distal,
      pathogens: this.pathogenViews,
      collision: this.collision,
      openCatalogue: () => this.openPanel('catalogue'),
      openInspector: (id) => this.openPanel('inspector', id),
      openJournal: () => this.openPanel('journal'),
      openMap: (beacon?: string) => this.openPanel('map', beacon),
      openAdaptations: () => this.openPanel('adaptations'),
      openConsole: () => this.openPanel('console'),
    });
    gameplay.onGatesChanged = (open) => this.setWorldCollision({ nicheOpen: open.includes('niche-outlet'), villusEastOpen: open.includes('villus-east'), basinSouthOpen: open.includes('basin-south') });
    this.session = { sim, controller, gameplay, checkpoint: from?.checkpoint ?? null, slot: null, lastManual: null, lastAuto: null };
    this.autosave.reset(state);
    gameplay.keyName = (a) => keyLabel(this.settings.get().bindings[a][0]);
    this.audioObserver.reset();
    this.sprintLatched = false;
    gameplay.syncViews(true);
    this.clock.reset();
    this.tickTimes.clear();
  }

  /** The play state a session returns to from pause, panels or results. */
  private playState(): AppState {
    const s = this.session?.sim.state;
    if (s?.sandbox.active) return 'SANDBOX';
    if (s && finaleActive(s)) return 'FINALE';
    return 'PLAYING';
  }

  // ---------------------------------------------------------------- final test (spec §11.1, §11.2)
  /** Begin pressed (and confirmed) at the console: a validated command, then the checkpoint. */
  private beginFinale(): void {
    const s = this.session;
    if (!s) return;
    const r = s.gameplay.command({ type: 'StartFinale' }, true)[0];
    this.captureCheckpoint();
    if (r?.ok) {
      this.closePanel();
    } else if (this.console.isOpen) {
      this.console.render(s.sim.state);
    }
  }

  /** Take the immutable checkpoint the simulation encoded when StartFinale committed. */
  private captureCheckpoint(): void {
    const s = this.session;
    if (!s || s.sim.checkpoint === null) return;
    s.checkpoint = s.sim.checkpoint;
    s.sim.checkpoint = null;
    // The independent pre-test checkpoint slot (spec §16): survives a reload, used by Retry.
    const text = s.checkpoint;
    void this.store?.saveText('checkpoint', text).then((r) => {
      if (!r.ok) this.hud.showToast(`Pre-test checkpoint not stored: ${r.message}`, true, this.elapsed);
    });
  }

  /** Called every frame while a session exists: route the test's outcome to the right screen. */
  private watchFinale(): void {
    const s = this.session;
    if (!s) return;
    this.captureCheckpoint();
    const st = s.sim.state;
    const state = this.sm.state;
    if (state === 'PLAYING' && finaleActive(st)) this.go('FINALE');
    if (state !== 'FINALE') return;
    if (st.finale.status === 'won') {
      this.autosaveNow('finale-result');
      this.beginEnding();
    } else if (st.finale.status === 'failed') {
      this.autosaveNow('finale-result');
      this.showResults();
    }
  }

  private beginEnding(): void {
    const r = this.renderer;
    const s = this.session;
    if (!r || !s || !this.world) {
      this.showResults();
      return;
    }
    this.go('ENDING');
    this.ending = new EndingDirector(this.world.scene, r.camera, r.renderer, s.sim.state, this.settings.get().reducedMotion);
    this.screens.setEnding('tour', null, 0);
  }

  private finishEnding(): void {
    if (this.sm.state !== 'ENDING') return;
    this.ending?.dispose();
    this.ending = null;
    this.showResults();
  }

  private showResults(): void {
    const s = this.session?.sim.state;
    if (!s || !s.finale.result) return;
    const r = s.finale.result;
    const fmt = (t: number) => `${Math.floor(t / 3600) > 0 ? `${Math.floor(t / 3600)} h ` : ''}${Math.floor((t % 3600) / 60)} min ${Math.floor(t % 60)} s`;
    const data: ResultsData = {
      success: r.success,
      attempt: r.attempt,
      weakest: r.weakest,
      metrics: r.success ? r.metrics.filter((m) => m.id === 'globalRecovery' || m.id.startsWith('guild-')) : r.metrics.filter((m) => !m.ok).concat(r.metrics.filter((m) => m.ok && m.id === 'globalRecovery')),
      stats: [
        { label: 'Playtime (simulated)', value: fmt(s.time) },
        { label: 'Recovered regions (recovery ≥ 65)', value: `${Object.values(s.regions).filter((x) => x.unlocked && x.recovery >= 65).length} of 4` },
        { label: 'Viable guilds', value: `${viableGuilds(s).length} of 3` },
        { label: 'Material delivered', value: `${Math.round(s.stats.materialDelivered).toLocaleString('en')} units` },
        { label: 'Pathogen patches suppressed', value: String(s.stats.pathogensSuppressed) },
        { label: 'Structures grown', value: String(s.stats.structuresGrown) },
        { label: 'Host events buffered', value: String(s.stats.eventsBuffered) },
        { label: 'Interventions during the final test', value: String(r.interventions) },
      ],
      achievement: r.success && s.finale.minimalIntervention ? `Hands off: the ecosystem passed with ${r.interventions} intervention${r.interventions === 1 ? '' : 's'} (≤ ${FINALE.minimalInterventions}).` : null,
      canRetry: !!this.session?.checkpoint,
    };
    this.screens.renderResults(data);
    this.go('RESULTS');
  }

  /** Retry from checkpoint: exact restore of world, currencies and RNG; views rebuilt from it. */
  private retryFinale(): void {
    const s = this.session;
    if (!s || !s.checkpoint) return;
    const restored = retryFromCheckpoint(s.checkpoint, s.sim.state);
    const position = s.controller.getFeet(new Vector3());
    const keep = { slot: s.slot, lastManual: s.lastManual, lastAuto: s.lastAuto };
    this.startSession({ state: restored, spawn: { position, yaw: s.controller.yaw, pitch: s.controller.pitch }, checkpoint: s.checkpoint });
    if (this.session) Object.assign(this.session, keep);
    void this.enterWorld();
  }

  /** Return to Building: keep the post-test world, end the test's conditions, restore the scheduler. */
  private returnToBuilding(): void {
    const s = this.session;
    if (!s) return;
    s.gameplay.command({ type: 'ReturnToBuilding' }, true);
    void this.enterWorld();
  }

  /** Continue ecosystem: the post-game sandbox from the winning state (spec §11.2). */
  private continueEcosystem(): void {
    const s = this.session;
    if (!s) return;
    s.gameplay.command({ type: 'BeginSandbox' }, true);
    void this.enterWorld();
  }

  // ---------------------------------------------------------------- persistence (spec §16)
  private async openStore(): Promise<void> {
    if (this.store) return;
    let idb: IDBFactory | null = null;
    try {
      idb = typeof indexedDB !== 'undefined' ? indexedDB : null;
    } catch {
      idb = null; // some sandboxed iframes throw on access
    }
    const ls = () => {
      try {
        return window.localStorage;
      } catch {
        return null;
      }
    };
    this.store = await SaveStore.open({ indexedDB: idb, localStorage: ls });
    console.info(`[gut-feeling] saves: ${this.store.kind}${this.store.openNote ? ` (${this.store.openNote})` : ''}`);
    try {
      const m = await migrateLegacy(this.store, ls());
      if (m === 'migrated') console.info('[gut-feeling] moved the earlier won-ecosystem save into the Autosave slot');
    } catch (err) {
      console.warn('[gut-feeling] legacy save migration skipped:', err);
    }
  }

  /** Main menu Continue: shown only when a save fully validates (newest first). */
  private async refreshContinue(): Promise<void> {
    const seq = ++this.menuRefreshSeq;
    const store = this.store;
    if (!store) {
      this.screens.setContinue(null);
      return;
    }
    await store.whenIdle();
    const latest = await store.latestValid();
    if (seq !== this.menuRefreshSeq || this.sm.state !== 'MENU') return;
    this.continueSlot = latest?.slot ?? null;
    this.screens.setContinue(latest ? { label: SLOT_LABELS[latest.slot], meta: latest.meta } : null);
  }

  /** New Game: a fresh player starts at once in Slot 1; otherwise choose a slot (confirm overwrite). */
  private async newGame(): Promise<void> {
    if (this.sm.state !== 'MENU') return;
    this.screens.storyOnly = false;
    const infos = this.store ? await this.store.list(RESUMABLE_SLOTS) : [];
    if (this.sm.state !== 'MENU') return;
    if (!infos.some((i) => i.meta)) {
      this.pendingSlot = 'slot1';
      this.go('INTRO');
      return;
    }
    await this.openSlots('new');
  }

  private async continueLatest(): Promise<void> {
    const slot = this.continueSlot;
    if (!slot || this.sm.state !== 'MENU') return;
    await this.loadSlot(slot);
  }

  private async openSlots(mode: SlotsMode): Promise<void> {
    const st = this.sm.state;
    if (st !== 'MENU' && st !== 'PAUSED') return;
    this.slotsReturn = st === 'PAUSED' ? 'pause' : 'menu';
    this.slotsMode = mode;
    this.screens.slots.setStatus(null);
    await this.renderSlots();
    if (this.sm.state === st) this.screens.show('slots');
  }

  private async renderSlots(): Promise<void> {
    const store = this.store;
    const slots = store ? await store.list(ALL_SLOTS) : ALL_SLOTS.map((slot) => ({ slot, label: SLOT_LABELS[slot], meta: null }));
    const inRun = this.slotsReturn === 'pause' && !!this.session;
    this.screens.renderSlots({ mode: this.slotsMode, slots, current: inRun ? (this.session?.slot ?? null) : null, persistent: store?.persistent ?? false, note: store?.openNote ?? null, inRun });
  }

  private closeSlots(): void {
    if (this.screens.visible !== 'slots') return;
    if (this.slotsReturn === 'pause') {
      this.updatePauseSaveInfo();
      this.screens.show('pause');
    } else {
      this.screens.show('menu');
      void this.refreshContinue();
    }
  }

  private async slotAction(_mode: SlotsMode, action: SlotAction, slot: SlotId, file?: File): Promise<void> {
    const store = this.store;
    if (!store) return;
    const status = (text: string, bad = false) => this.screens.slots.setStatus(text, bad);
    switch (action) {
      case 'new':
        if (this.sm.state !== 'MENU' || !(MANUAL_SLOTS as readonly string[]).includes(slot)) return;
        this.pendingSlot = slot as ManualSlot;
        this.go('INTRO');
        return;
      case 'save': {
        const s = this.session;
        if (!s || !(MANUAL_SLOTS as readonly string[]).includes(slot)) return;
        status('Saving…');
        const r = await this.manualSave(slot as ManualSlot);
        await this.renderSlots();
        status(r.ok ? `Saved to ${SLOT_LABELS[slot]} at ${new Date(r.meta.savedAt).toLocaleTimeString()}.` : `${SLOT_LABELS[slot]}: ${r.message}`, !r.ok);
        return;
      }
      case 'load':
        status('Loading…');
        await this.loadSlot(slot);
        return;
      case 'export': {
        const text = await store.rawText(slot);
        if (!text) {
          status(`${SLOT_LABELS[slot]} is empty.`, true);
          return;
        }
        const meta = (await store.list([slot]))[0]?.meta ?? null;
        const ok = this.download(exportFileName(slot, meta), text);
        status(ok ? `Exported ${SLOT_LABELS[slot]} as ${exportFileName(slot, meta)} (check your downloads).` : 'Export failed: this page is not allowed to download files.', !ok);
        return;
      }
      case 'import': {
        if (!file) return;
        status('Checking the file…');
        const r = await store.importFile(slot, file);
        await this.renderSlots();
        status(r.ok ? `Imported into ${SLOT_LABELS[slot]}: Stage ${r.meta.stage}, ${playtime(r.meta.playtime)} played.` : `Import ${r.message}. ${SLOT_LABELS[slot]} is unchanged.`, !r.ok);
        return;
      }
      case 'delete': {
        const ok = await store.remove(slot);
        if (ok && this.session?.slot === slot) this.session.slot = null;
        await this.renderSlots();
        status(ok ? `${SLOT_LABELS[slot]} deleted.` : `Could not delete ${SLOT_LABELS[slot]}.`, !ok);
        return;
      }
    }
  }

  /** Start a browser download of `text` (Export Save). False when the page may not download. */
  private download(name: string, text: string): boolean {
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    } catch (err) {
      console.warn('[gut-feeling] export failed:', err);
      return false;
    }
  }

  /** Load and validate a slot, then resume it exactly (state, pose, finale phase, checkpoint). */
  private async loadSlot(slot: SlotId): Promise<void> {
    const store = this.store;
    const from = this.sm.state;
    if (!store || (from !== 'MENU' && from !== 'PAUSED')) return;
    const r = await store.load(slot);
    if (this.sm.state !== from) return;
    if (!r.ok) {
      if (this.screens.visible === 'slots') this.screens.slots.setStatus(`${r.message}. Nothing was changed.`, true);
      else void this.refreshContinue();
      return;
    }
    const checkpoint = await store.checkpointFor(r.state);
    if (this.sm.state !== from) return;
    this.startSession({ state: r.state, checkpoint });
    const s = this.session;
    if (!s) return;
    s.slot = (MANUAL_SLOTS as readonly string[]).includes(slot) ? (slot as ManualSlot) : null;
    if (s.slot) s.lastManual = { time: r.state.time, at: r.meta.savedAt, slot: s.slot };
    const f = r.state.finale.status;
    if (f === 'failed' || (f === 'won' && !r.state.sandbox.active)) {
      // Saved at the final test's result: show that result again (Retry / Continue ecosystem).
      this.showResults();
      return;
    }
    await this.enterWorld();
  }

  /** Write the player's pose into the state right before it is encoded (never read by the sim). */
  private poseInto(s: Session): void {
    const f = s.controller.getFeet(new Vector3());
    if (![f.x, f.y, f.z, s.controller.yaw, s.controller.pitch].every(Number.isFinite)) return;
    const region = regionAtPoint(f.x, f.z);
    s.sim.state.player = s.sim.state.regions[region]?.unlocked ? { position: [f.x, f.y, f.z], yaw: s.controller.yaw, pitch: Math.max(-1.55, Math.min(1.55, s.controller.pitch)) } : null;
  }

  private async manualSave(slot: ManualSlot): Promise<SaveResult> {
    const s = this.session;
    const store = this.store;
    if (!s || !store) return { ok: false, reason: 'denied', message: 'no game to save' };
    this.poseInto(s);
    const r = await store.save(slot, s.sim.state);
    if (r.ok) {
      this.saveStats.manual++;
      s.slot = slot;
      s.lastManual = { time: r.meta.playtime, at: r.meta.savedAt, slot };
    } else {
      this.saveStats.manualFailures++;
      console.warn(`[gut-feeling] save to ${slot} failed: ${r.message}`);
    }
    return r;
  }

  /**
   * Autosave now (spec §16: interval, stage, finale start/result, menu exit, context loss). The
   * snapshot is encoded synchronously at a tick boundary; the write completes asynchronously.
   */
  private autosaveNow(reason: AutosaveReason): Promise<SaveResult> | null {
    const s = this.session;
    const store = this.store;
    if (!s || !store) return null;
    this.poseInto(s);
    this.autosave.taken(s.sim.state);
    this.saveStats.lastReason = reason;
    const p = store.save('autosave', s.sim.state);
    void p.then((r) => {
      s.lastAuto = { at: r.ok ? r.meta.savedAt : new Date().toISOString(), ok: r.ok, reason, message: r.ok ? null : r.message };
      if (r.ok) {
        this.saveStats.autosaves++;
        if (reason === 'stage' || reason === 'finale-start') this.hud.showToast('Autosaved', false, this.elapsed);
      } else {
        this.saveStats.autosaveFailures++;
        console.warn(`[gut-feeling] autosave (${reason}) failed: ${r.message}`);
        if (this.session === s) this.hud.showToast(`Autosave failed — ${r.message}`, true, this.elapsed);
      }
      if (this.sm.state === 'PAUSED' && this.session === s) this.updatePauseSaveInfo();
    });
    return p;
  }

  /**
   * Called from the frame loop after the tick loop, i.e. between ticks: commands are atomic and only
   * applied at the start of a tick, so a snapshot here never holds half a transaction (queued,
   * unapplied commands are not part of the state). Waits while a previous write is in flight.
   */
  private maybeAutosave(s: Session): void {
    const store = this.store;
    if (!store) return;
    const boundary = !store.busy;
    const reason = this.autosave.due(s.sim.state, boundary);
    if (reason) this.autosaveNow(reason);
  }

  /** Main menu from pause or results: autosave the run (manual menu exit), then leave. */
  private leaveToMenu(): void {
    const st = this.sm.state;
    // A mid-test exit is saved too: the final test resumes in its exact phase.
    if (this.session && (st === 'PAUSED' || st === 'RESULTS')) this.autosaveNow('menu-exit');
    this.go('MENU');
  }

  /** Pause screen: last saved times and the main-menu confirmation text. */
  private updatePauseSaveInfo(): void {
    const s = this.session;
    if (!s) return;
    const parts: string[] = [];
    if (s.lastManual) parts.push(`Last saved to ${SLOT_LABELS[s.lastManual.slot]} ${ago(s.lastManual.at)}`);
    else parts.push('Not saved to a slot yet');
    if (s.lastAuto) parts.push(s.lastAuto.ok ? `autosave ${ago(s.lastAuto.at)}` : `last autosave failed (${s.lastAuto.message ?? 'unknown error'})`);
    if (this.store && !this.store.persistent) parts.push('this browser cannot keep saves after the tab closes — use Save → Export');
    this.screens.setPauseSaved(`${parts.join(' · ')}.`);
    const since = s.lastManual ? s.sim.state.time - s.lastManual.time : s.sim.state.time;
    this.screens.setMenuConfirm(
      s.lastManual && since < 1
        ? 'Return to the main menu? Everything is saved.'
        : `Return to the main menu? ${s.lastManual ? `Your last manual save was ${playtime(since)} of play ago` : 'This run is not in a save slot'}; leaving writes it to the Autosave slot (Continue resumes it).`,
    );
  }

  /** Static world collision; sealed membranes disappear (and the corridor opens) as gates open. */
  private setWorldCollision(g: WorldGates): void {
    const key = `${g.nicheOpen}/${g.villusEastOpen}/${g.basinSouthOpen}`;
    if (this.collisionKey === key && this.collision.triangleCount > 0) return;
    this.collisionKey = key;
    this.collision.build(buildWorldCollision(g));
  }

  /** The menu shows the withered starter niche (not ticking). */
  private showMenuWorld(): void {
    this.menuState = createNewGame('menu');
    this.membraneViews?.reset();
    this.machineViews?.resetTransitions();
    this.machineViews?.sync(this.menuState);
    this.membraneViews?.sync(this.menuState);
    this.world?.sync(this.menuState);
    this.villus?.sync(this.menuState);
    this.basin?.sync(this.menuState);
    this.distal?.sync(this.menuState);
    this.pathogenViews?.sync(this.menuState);
    this.world?.setBuildMode(false);
    this.villus?.setBuildMode(false);
    this.basin?.setBuildMode(false);
    this.distal?.setBuildMode(false);
    this.setWorldCollision({ nicheOpen: false, villusEastOpen: false, basinSouthOpen: false });
  }

  private openPanel(kind: 'catalogue' | 'inspector' | 'journal' | 'map' | 'adaptations' | 'console', id?: string): void {
    this.mapBeacon = kind === 'map' ? (id ?? this.session?.gameplay.nearestBeacon() ?? null) : this.mapBeacon;
    const s = this.session;
    if (!s || !CONTROL_STATES.has(this.sm.state)) return;
    this.go('PANEL');
    if (kind === 'catalogue') this.catalogue.open(s.sim.state.stage, s.sim.state.biomass, s.sim.state.blueprints);
    else if (kind === 'journal') this.journal.open(s.sim.state);
    else if (kind === 'adaptations') this.adaptations.open(s.sim.state);
    else if (kind === 'console') this.console.open(s.sim.state);
    else if (kind === 'map') {
      const f = s.controller.getFeet(new Vector3());
      this.map.open(s.sim.state, [f.x, f.z], s.controller.yaw, this.mapBeacon);
    } else if (id) this.inspector.open(id, s.sim.state);
  }

  /** Commands from panels validate at a paused transaction boundary (spec §15.2). */
  private panelCommand(c: Parameters<Gameplay['command']>[0]): void {
    const s = this.session;
    if (!s) return;
    s.gameplay.command(c, true);
    if (this.inspector.isOpen) this.inspector.render(s.sim.state);
    s.gameplay.afterTicks(1, this.elapsed);
  }

  private closePanel(): void {
    this.console.close();
    this.catalogue.close();
    this.inspector.close();
    this.journal.close();
    this.map.close();
    this.adaptations.close();
    if (this.sm.state === 'PANEL') void this.enterWorld();
  }

  private pauseIfPlaying(): void {
    if (CONTROL_STATES.has(this.sm.state)) this.go('PAUSED');
  }

  /** Called from a click (user gesture): acquire pointer lock and enter play. */
  private async enterWorld(): Promise<void> {
    const input = this.input;
    if (!input || this.lockPending) return;
    if (this.renderer?.contextLost) return;
    const from = this.sm.state;
    if (from !== 'INTRO' && from !== 'PAUSED' && from !== 'PANEL' && from !== 'RESULTS' && from !== 'MENU') return;
    if ((from === 'RESULTS' || from === 'MENU') && !this.session) return;
    this.lockPending = true;
    const ok = await input.requestLock();
    this.lockPending = false;
    if (this.sm.state !== from) return;
    // PLAYING, FINALE or SANDBOX — whichever the session is in (spec §15.1 state machine).
    const target = from === 'INTRO' ? 'PLAYING' : this.playState();
    if (ok) {
      this.go(target);
      // New Game: the chosen slot holds the run from its first moment (overwrite was confirmed).
      if (from === 'INTRO' && this.session?.slot) void this.manualSave(this.session.slot);
    } else {
      const msg = 'The browser did not capture the mouse. Click again — browsers refuse for about a second after Esc.';
      if (from === 'INTRO') this.screens.showIntroNotice(msg);
      else {
        if (from === 'PANEL' || from === 'RESULTS' || from === 'MENU') {
          if (from !== 'PANEL') this.go(target);
          this.go('PAUSED');
        }
        // Already PAUSED (e.g. a save loaded from the pause menu's slot list): show the pause
        // screen with its Resume button, never leave another screen up without a way forward.
        if (this.screens.visible !== 'pause') {
          this.updatePauseSaveInfo();
          this.screens.show('pause');
        }
        this.screens.setPauseNotice(msg);
      }
    }
  }

  private openSettings(): void {
    this.settingsReturn = this.sm.state === 'PAUSED' ? 'pause' : 'menu';
    this.screens.renderSettings(this.settings.get(), this.settings.lastError);
    this.screens.show('settings');
  }

  private closeSettings(): void {
    this.screens.show(this.settingsReturn);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code === 'F3' && this.perfOverlay) {
      e.preventDefault();
      this.perfOverlay.toggle();
      return;
    }
    if (this.sm.state === 'PANEL') {
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox';
      if (e.code === 'Escape') {
        e.preventDefault();
        this.catalogue.close();
        this.inspector.close();
        this.journal.close();
        this.map.close();
        this.adaptations.close();
        this.console.close();
        this.go('PAUSED');
        return;
      }
      if (!typing && this.map.isOpen && this.map.handleKey(e.code)) {
        e.preventDefault();
        return;
      }
      const b = this.settings.get().bindings;
      const is = (a: Action) => b[a].includes(e.code);
      if (!typing && ((is('catalogue') && this.catalogue.isOpen) || (is('interact') && this.inspector.isOpen) || (is('journal') && this.journal.isOpen) || (is('map') && this.map.isOpen) || (is('adaptations') && this.adaptations.isOpen) || (is('interact') && this.console.isOpen))) {
        e.preventDefault();
        this.closePanel();
      }
      return;
    }
    if (e.code !== 'Escape') return;
    // The browser itself releases pointer lock on Esc; pointerlockchange drives the pause.
    // Here Esc only navigates back inside menus, so it is never handled twice.
    const screen = this.screens.visible;
    if (screen === 'settings') this.closeSettings();
    else if (screen === 'slots') this.closeSlots();
    else if (screen === 'credits') this.screens.show(this.creditsReturn);
    else if (screen === 'ending') this.finishEnding();
    else if (screen === 'intro') {
      if (this.screens.storyOnly) {
        this.screens.storyOnly = false;
        this.screens.show('menu');
      } else this.go('MENU');
    }
    else if (CONTROL_STATES.has(this.sm.state)) this.go('PAUSED');
  }

  // ---------------------------------------------------------------- settings
  private qualityLevel(s: Settings): QualityLevel {
    return this.opts.pinnedQuality ?? s.quality;
  }

  private adaptiveEnabled(s: Settings): boolean {
    return this.opts.pinnedAdaptive ?? s.adaptiveResolution;
  }

  /** HTML-side settings: UI scale, subtitle size, high contrast, patterns, key hints, audio mix. */
  private applyDomSettings(s: Settings): void {
    const root = document.documentElement;
    root.style.fontSize = `${(16 * s.uiScale).toFixed(2)}px`;
    root.style.setProperty('--ui-scale', String(s.uiScale));
    root.style.setProperty('--subtitle-scale', s.subtitleSize === 'small' ? '0.85' : s.subtitleSize === 'large' ? '1.35' : '1');
    root.classList.toggle('hc-labels', s.highContrast);
    root.classList.toggle('cb-patterns', s.patterns);
    root.classList.toggle('reduced-motion', s.reducedMotion);
    const k = (a: Action) => keyLabel(s.bindings[a][0]);
    this.hud.setKeyHints(k);
    this.screens.setControlsHint(`Mouse look · ${k('forward')}${k('left')}${k('back')}${k('right')} move · ${k('sprint')} sprint${s.toggleSprint ? ' (toggle)' : ''} · ${k('jump')} jump · ${k('link')} link · ${k('catalogue')} grow · ${k('interact')} inspect · Esc pause and release the cursor`);
    this.audio.setMix({ master: s.masterVolume, music: s.musicVolume, sfx: s.sfxVolume, neural: s.neuralVolume, ambient: s.ambientVolume, muted: s.muted });
    if (this.input) this.input.bindings = { ...s.bindings };
    this.membraneViews?.setPatterns(s.patterns);
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (err) {
      console.warn('[gut-feeling] fullscreen refused:', err);
    }
    if (this.screens.visible === 'settings') this.screens.renderSettings(this.settings.get(), this.settings.lastError);
  }

  private applySettings(s: Settings): void {
    this.applyDomSettings(s);
    this.statsPanel.setVisible(s.showPerformance);
    this.screens.reducedMotion = s.reducedMotion;
    const r = this.renderer;
    if (!r) return;
    const level = this.qualityLevel(s);
    const prevShadows = r.preset.shadows;
    r.setQuality(level, s.resolutionScale, this.adaptiveEnabled(s));
    if (r.camera.fov !== s.fov) {
      r.camera.fov = s.fov;
      r.camera.updateProjectionMatrix();
    }
    this.villus?.applyQuality(r.preset);
    this.basin?.applyQuality(r.preset);
    this.distal?.applyQuality(r.preset);
    this.machineViews?.setDetail(r.preset.detail);
    this.machineViews?.setTier(r.preset.level);
    this.viewModel?.setEnabled(s.toolViewModel);
    if (this.world) {
      this.world.applyQuality(r.preset);
      if (prevShadows !== r.preset.shadows) {
        // Shadow state is part of the program key: recompile now, in the menu, not during play.
        this.world.scene.traverse((o) => {
          const m = (o as { material?: { needsUpdate: boolean } }).material;
          if (m) m.needsUpdate = true;
        });
        r.warm(this.world.scene);
      }
    }
    console.info(r.profileLine('settings'));
  }

  // ---------------------------------------------------------------- context loss
  private onContextLost(): void {
    this.pauseIfPlaying();
    this.screens.setContextText('The browser reset the graphics context. The game is paused; waiting for it to come back…');
    this.screens.setContextLost(true);
    // Preserve the latest state (spec §15.3): an autosave right now, reported on the overlay.
    const st = this.sm.state;
    if (this.session && st !== 'ENDING' && st !== 'MENU' && st !== 'INTRO') {
      void this.autosaveNow('context-lost')?.then((r) => {
        this.saveStats.contextLostSaved = r.ok;
        this.screens.setContextText(
          r.ok
            ? 'The browser reset the graphics context. The game is paused and your progress was saved to the Autosave slot. Waiting for the picture to come back…'
            : `The browser reset the graphics context. The game is paused. Autosave failed (${r.message}) — your last successful save is kept.`,
        );
      });
    }
  }

  private onContextRestored(): void {
    this.screens.setContextLost(false);
    if (this.world && this.renderer) {
      this.environment?.dispose();
      this.environment = buildCavernEnvironment(this.renderer.renderer);
      setSharedEnvironment(this.environment.texture);
      this.renderer.warm(this.world.scene);
    }
  }

  // ---------------------------------------------------------------- frame loop
  private frame(now: number): void {
    const renderer = this.renderer;
    const world = this.world;
    if (!renderer || !world) return;
    try {
      const t0 = performance.now();
      this.frameCount++;
      const dt = this.lastFrame === 0 ? 0 : Math.max(0, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.elapsed += Math.min(dt, 0.1);
      const state = this.sm.state;
      const s = this.settings.get();
      const reducedMotion = s.reducedMotion;
      const session = this.session;

      // Fixed-step simulation (only in ticking states).
      if (session && this.sm.ticking && this.autoTick) {
        const ticks = this.clock.advance(dt);
        for (let i = 0; i < ticks; i++) {
          const ts = performance.now();
          session.sim.tick();
          this.tickTimes.push(performance.now() - ts);
        }
      }
      if (session && this.sm.ticking) this.maybeAutosave(session);
      if (session && (CONTROL_STATES.has(state) || state === 'PANEL')) session.gameplay.afterTicks(dt, this.elapsed);
      if (session) this.watchFinale();

      const cam = renderer.camera;
      if (session && CONTROL_STATES.has(state) && this.input) {
        const input = this.input;
        input.consumeMouse(this.mouse);
        session.controller.look(this.mouse.x, this.mouse.y, BASE_LOOK * s.sensitivity, s.invertY);
        const it = this.intent;
        it.moveZ = (input.isDown('forward') ? 1 : 0) - (input.isDown('back') ? 1 : 0);
        it.moveX = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
        if (s.toggleSprint) {
          if (input.wasPressed('sprint')) this.sprintLatched = !this.sprintLatched;
          if (it.moveX === 0 && it.moveZ === 0) this.sprintLatched = false;
          it.sprint = this.sprintLatched;
        } else it.sprint = input.isDown('sprint');
        it.jump = input.wasPressed('jump');
        session.controller.update(dt, it);
        if (it.moveX !== 0 || it.moveZ !== 0) this.hud.fadeHint();
        this.placePlayerCamera(session.controller, dt, s.headBob && !reducedMotion);
        session.gameplay.frame(input, dt, this.elapsed);
        this.viewModel?.update(dt, this.elapsed, { visible: true, linking: session.gameplay.mode === 'link', moving: it.moveX !== 0 || it.moveZ !== 0, motion: s.headBob && !reducedMotion });
        input.endFrame();
        this.updateFlowLabels(session, dt);
      } else if (state === 'ENDING' && this.ending) {
        this.viewModel?.update(dt, this.elapsed, { visible: false, linking: false, moving: false, motion: false });
        const f = this.ending.update(Math.min(dt, 0.1));
        this.screens.setEnding(f.beat, f.line, f.fade);
        if (f.done) this.finishEnding();
      } else if (state === 'MENU' || state === 'BOOT') {
        this.viewModel?.update(dt, this.elapsed, { visible: false, linking: false, moving: false, motion: false });
        this.placeMenuCamera(reducedMotion ? 0 : this.elapsed);
      } else if (state === 'INTRO' && session) {
        this.intro.t += dt;
        const k = reducedMotion ? 1 : Math.min(1, this.intro.t / INTRO_SWEEP_SECONDS);
        const e = k * k * (3 - 2 * k);
        session.controller.getEye(_eye);
        cam.position.lerpVectors(this.intro.from, _eye, e);
        _q.setFromEuler(cam.rotation.set(session.controller.pitch, session.controller.yaw, 0, 'YXZ'));
        cam.quaternion.slerpQuaternions(this.intro.fromQ, _q, e);
      }

      // Region visibility culling (spec §15.4): a region is drawn only when the camera is in it or
      // can see it through a corridor portal; machines and packets follow the same set.
      cam.updateMatrixWorld();
      this.cullRegions(world, session);
      this.updateFog(world, cam.position.x, dt, cam.position.z);
      // Peristaltic pulse: visual-only tissue squeeze over the marked band (spec §12.3).
      const mods = session ? activeModifiers(session.sim.state) : null;
      const band = mods?.band ?? null;
      const target = band && !reducedMotion ? 1 : 0;
      PERISTALSIS.amount.value += (target - PERISTALSIS.amount.value) * Math.min(1, dt * 1.5);
      if (band) PERISTALSIS.band.value.set(band.minX, band.maxX, band.minZ, band.maxZ);
      world.animate(this.elapsed, dt, reducedMotion);
      this.villus?.animate(this.elapsed, dt, reducedMotion);
      this.basin?.animate(this.elapsed, dt, reducedMotion);
      this.distal?.animate(this.elapsed, dt, reducedMotion);
      this.pathogenViews?.animate(this.elapsed, dt, reducedMotion);
      this.machineViews?.animate(dt, reducedMotion);
      this.membraneViews?.animate(this.elapsed, dt, reducedMotion);
      renderer.render(world.scene);

      if (this.pendingPixelSample) this.samplePixelsNow();
      this.audioFrame(dt, state);
      this.updatePulses(dt, state, reducedMotion);

      const cpuMs = performance.now() - t0;
      if (dt > 0) {
        const frameMs = dt * 1000;
        this.frameTimes.push(frameMs);
        this.cpuTimes.push(cpuMs);
        if (state !== 'BOOT') renderer.sampleFrame(frameMs, cpuMs);
      }
      this.updateFps(now);
    } catch (err) {
      this.fatal(err);
    }
  }

  /**
   * World pulses: the menu's living pulse from the surviving microbe; a pulse from the player at
   * each stage gate; at Stage 5 three whole-world neural pulses from the healing arch, then a slow
   * pulse of the recovered network every 24 s; pulses during the ending.
   */
  private updatePulses(dt: number, state: AppState, reducedMotion: boolean): void {
    const p = this.pulses;
    const st = this.session?.sim.state;
    const menu = state === 'MENU' || state === 'BOOT';
    if (this.menuMicrobe) {
      this.menuMicrobe.visible = menu;
      if (menu) {
        const t = this.elapsed;
        this.menuMicrobe.position.set(MICROBE_AT[0] + Math.sin(t * 0.7) * 0.25, MICROBE_AT[1] + Math.sin(t * 1.3) * (reducedMotion ? 0 : 0.18), MICROBE_AT[2] + Math.cos(t * 0.5) * 0.2);
        const halo = this.menuMicrobe.children[1];
        if (halo) halo.scale.setScalar(1 + (reducedMotion ? 0 : 0.18 * Math.sin(t * 2.2)));
      }
    }
    if (menu) {
      this.gatesSeen = -1;
      p.ambient(dt, 6.5, { x: MICROBE_AT[0], y: 0, z: MICROBE_AT[2], maxR: 34, speed: 7, strength: 1.0, color: '#ffc890' });
    } else if (st) {
      const gates = st.progress.gatesCompleted.length;
      if (this.gatesSeen >= 0 && gates > this.gatesSeen) {
        const newest = st.progress.gatesCompleted[st.progress.gatesCompleted.length - 1];
        if (newest === 5) {
          // Stage 5 payoff (spec §11): the whole world answers — three sweeps through every region.
          const a = DISTAL.arch.center;
          for (let i = 0; i < 3; i++) p.trigger({ x: a[0], y: 6, z: a[2], maxR: 230, speed: 30, strength: 0.85, color: '#e8c8ff' }, i === 0);
        } else {
          const c = this.renderer?.camera.position;
          if (c) p.trigger({ x: c.x, y: 0, z: c.z, maxR: 48, speed: 14, strength: 0.8, color: '#ffe0a8' }, true);
        }
      }
      this.gatesSeen = gates;
      const recovered = st.progress.gatesCompleted.includes(5);
      const a = DISTAL.arch.center;
      p.ambient(dt, state === 'ENDING' ? 5 : 24, recovered || state === 'ENDING' ? { x: a[0], y: 6, z: a[2], maxR: 230, speed: 30, strength: state === 'ENDING' ? 0.8 : 0.45, color: '#e8c8ff' } : null);
    } else p.ambient(dt, 0, null);
    p.update(dt, reducedMotion);
  }

  /** Sound per frame: listener, ambient beds, music scheduling, cues from the simulation, emitters. */
  private audioFrame(dt: number, state: AppState): void {
    const a = this.audio;
    const session = this.session;
    if (state === 'MENU' || state === 'BOOT' || state === 'INTRO') a.prepareStep();
    const st = session?.sim.state ?? null;
    // Cues are observed even while muted so unmuting never releases a burst of stale cues.
    const cues = st && state !== 'ENDING' ? this.audioObserver.observe(st) : null;
    if (!a.running) return;
    const cam = this.renderer?.camera;
    if (!cam) return;
    const scene = state === 'MENU' || state === 'BOOT' || state === 'INTRO' || !session ? 'menu' : state === 'ENDING' ? 'ending' : state === 'RESULTS' ? 'results' : state === 'PAUSED' || state === 'PANEL' ? 'paused' : 'game';
    cam.getWorldDirection(_fwd);
    a.setListener(cam.position.x, cam.position.y, cam.position.z, _fwd.x, _fwd.y, _fwd.z);
    const here = regionAtPoint(cam.position.x, cam.position.z);
    a.update({ scene, region: here, recovery: recoveryOf(st), music: musicFor(st, scene) });
    if (cues && scene === 'game') {
      for (const c of cues) {
        const occluded = c.pos ? regionAtPoint(c.pos.x, c.pos.z) !== here : false;
        a.cue(c.cue, { ...(c.pos ? { pos: c.pos } : {}), ...(c.variant !== undefined ? { variant: c.variant } : {}), ...(c.gain !== undefined ? { gain: c.gain } : {}), occlusion: occluded ? 1 : 0 });
      }
    }
    this.emitterTimer += dt;
    if (this.emitterTimer >= 0.25) {
      this.emitterTimer = 0;
      if (st && scene === 'game') {
        nearbyEmitters(st, cam.position.x, cam.position.z, this.emitterList);
        a.setEmitters(this.emitterList, (e) => regionAtPoint(e.x, e.z) !== here);
        this.emittersOn = true;
      } else if (this.emittersOn) {
        a.clearEmitters();
        this.emittersOn = false;
      }
    }
  }

  private flowTimer = 0;
  private readonly nearby: { id: string; x: number; y: number; z: number; d: number }[] = [];
  private readonly flowItems: { x: number; y: number; text: string; color: string }[] = [];

  /** Alt held (spec §10): label nearby links with their real flow, ~10 Hz, ≤ 12 labels. */
  private updateFlowLabels(session: Session, dt: number): void {
    const g = session.gameplay;
    if (!g.flowsHeld) {
      if (this.flowItems.length) {
        this.flowItems.length = 0;
        this.hud.setFlowLabels(null);
      }
      return;
    }
    this.flowTimer += dt;
    if (this.flowTimer < 0.1 && this.flowItems.length) return;
    this.flowTimer = 0;
    const r = this.renderer;
    const mv = this.membraneViews;
    if (!r || !mv) return;
    const cam = r.camera;
    mv.nearbyLinks(cam.position.x, cam.position.y, cam.position.z, 14, this.nearby);
    const st = session.sim.state;
    const throttled = throttledLinks(st);
    const w = r.canvas.clientWidth;
    const h = r.canvas.clientHeight;
    this.flowItems.length = 0;
    for (const n of this.nearby) {
      if (this.flowItems.length >= 12) break;
      const l = st.links[n.id];
      if (!l) continue;
      _eye.set(n.x, n.y + 0.25, n.z).project(cam);
      if (_eye.z > 1 || Math.abs(_eye.x) > 1.05 || Math.abs(_eye.y) > 1.05) continue;
      const res = RESOURCES[l.resource];
      this.flowItems.push({ x: (_eye.x * 0.5 + 0.5) * w, y: (-_eye.y * 0.5 + 0.5) * h, text: `${res.icon} ${l.flow.toFixed(2)}/s${l.flow <= 1e-4 ? ' · empty' : ''}${throttled.has(l.id) ? ' · ×0.5' : ''}`, color: res.color });
    }
    this.hud.setFlowLabels(this.flowItems);
  }

  /** Decide which regions are drawn (camera region + regions visible through a portal). */
  private cullRegions(world: NicheView, session: Session | null): void {
    const cam = this.renderer?.camera;
    if (!cam) return;
    const p = cam.position;
    // M13: the instanced LOD buckets (villi, scatter) cull well behind this view direction.
    setLodView(cam.getWorldDirection(_lodDir), cam.fov, cam.aspect);
    const here = regionAtPoint(p.x, p.z);
    _proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_proj);
    // A portal counts only within PORTAL_RANGE: beyond it the corridor is a fogged slit and the
    // region behind it is not worth its vertices (performance beats visuals, docs/DECISIONS.md).
    const nv = p.distanceTo(PORTAL_NV.center) < PORTAL_RANGE && _frustum.intersectsSphere(PORTAL_NV);
    const vb = p.distanceTo(PORTAL_VB.center) < PORTAL_RANGE && _frustum.intersectsSphere(PORTAL_VB);
    const bd = p.distanceTo(PORTAL_BD.center) < PORTAL_RANGE && _frustum.intersectsSphere(PORTAL_BD);
    const niche = here === 'niche' || (here === 'villus' && nv);
    const villus = here === 'villus' || (here === 'niche' && nv) || (here === 'basin' && vb);
    const basin = here === 'basin' || (here === 'villus' && vb) || (here === 'distal' && bd);
    const distal = here === 'distal' || (here === 'basin' && bd);
    if (world.region.visible !== niche) world.region.visible = niche;
    this.villus?.setVisible(villus, p);
    this.basin?.setVisible(basin, p);
    this.distal?.setVisible(distal, p);
    const key = `${niche ? 'n' : ''}${villus ? 'v' : ''}${basin ? 'b' : ''}${distal ? 'd' : ''}`;
    if (key !== this.visibleKey) {
      this.visibleKey = key;
      this.visibleRegions.clear();
      if (niche) this.visibleRegions.add('niche');
      if (villus) this.visibleRegions.add('villus');
      if (basin) this.visibleRegions.add('basin');
      if (distal) this.visibleRegions.add('distal');
      this.machineViews?.setVisibleRegions(this.visibleRegions);
      this.membraneViews?.setVisibleRegions(this.visibleRegions);
      this.pathogenViews?.setVisibleRegions(this.visibleRegions);
      session?.gameplay.syncViews(true);
      if (!session) this.machineViews?.sync(this.menuState);
    }
  }

  /** Fog colour and density follow the region the camera is in (no recompiles: uniforms only). */
  private updateFog(world: NicheView, x: number, dt: number, z = 0): void {
    const fog = world.scene.fog;
    if (!(fog instanceof FogExp2)) return;
    const k = Math.max(0, Math.min(1, (x - 24) / 16));
    const kb = Math.max(0, Math.min(1, (x - 88) / 12));
    const kd = x > BASIN.boundaryX ? Math.max(0, Math.min(1, (z - 27) / 12)) : 0;
    const target = 0.018 - 0.005 * k + 0.002 * kb + 0.001 * kd;
    fog.density += (target - fog.density) * Math.min(1, dt * 2 + (dt === 0 ? 1 : 0));
    _fogTarget.copy(FOG_NICHE).lerp(FOG_VILLUS, k).lerp(FOG_BASIN, kb).lerp(FOG_DISTAL, kd);
    fog.color.lerp(_fogTarget, Math.min(1, dt * 2 + (dt === 0 ? 1 : 0)));
    const bg = world.scene.background;
    if (bg instanceof Color) bg.copy(fog.color);
    // Exposure eases with the same region weights (never during the ending tour, which owns it).
    const r = this.renderer?.renderer;
    if (r && !this.ending) {
      const ex = EXPOSURE.niche + (EXPOSURE.villus - EXPOSURE.niche) * k;
      const exB = ex + (EXPOSURE.basin - ex) * kb;
      const exD = exB + (EXPOSURE.distal - exB) * kd;
      const exT = exD * (this.renderer?.exposureScale ?? 1);
      const next = r.toneMappingExposure + (exT - r.toneMappingExposure) * Math.min(1, dt * 1.5 + (dt === 0 ? 1 : 0));
      if (Math.abs(next - r.toneMappingExposure) > 1e-4) r.toneMappingExposure = next;
    }
  }

  private placeMenuCamera(t: number): void {
    const cam = this.renderer?.camera;
    if (!cam) return;
    const a = 1.2 + t * 0.04;
    cam.position.set(Math.cos(a) * 14, 4.6 + Math.sin(t * 0.21) * 0.4, -5 + Math.sin(a) * 14);
    cam.lookAt(_lookTarget);
  }

  private placePlayerCamera(c: PlayerController, dt: number, bob: boolean): void {
    const cam = this.renderer?.camera;
    if (!cam) return;
    c.getEye(cam.position);
    if (bob && c.grounded) {
      const speed = c.horizontalSpeed;
      this.bobPhase += speed * dt * 1.7;
      cam.position.y += Math.sin(this.bobPhase * 2) * 0.03 * Math.min(1, speed / 5);
    }
    cam.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
  }

  private updateFps(now: number): void {
    this.fpsFrames++;
    if (this.fpsWindowStart === 0) this.fpsWindowStart = now;
    const span = now - this.fpsWindowStart;
    if (span >= 1000) {
      this.fps = (this.fpsFrames * 1000) / span;
      this.fpsFrames = 0;
      this.fpsWindowStart = now;
    }
    if (this.statsPanel.visible && now - this.lastStats >= 250) {
      this.lastStats = now;
      this.fillStats();
      this.statsPanel.update(this.statsValues);
    }
    if (this.perfOverlay && now - this.lastOverlay >= 250) {
      this.lastOverlay = now;
      this.perfOverlay.update(this.perfSnapshot());
    }
  }

  /** Fill the reused stats object in place (called at most 4 Hz while the panel shows). */
  private fillStats(): void {
    const v = this.statsValues;
    const r = this.renderer;
    v.fps = this.fps;
    v.frameP50 = this.frameTimes.percentile(50);
    v.frameP95 = this.frameTimes.percentile(95);
    if (!r) return;
    v.tier = r.preset.level;
    v.renderScale = r.adaptive.scale * r.userScale;
    v.dpr = r.renderer.getPixelRatio();
    v.drawCalls = r.renderer.info.render.calls;
    v.triangles = r.renderer.info.render.triangles;
    if (v.gpu === 'unknown' && !this.gpuQueried) {
      this.gpuQueried = true;
      v.gpu = gpuRendererString(r.renderer.getContext());
    }
  }

  private gpuQueried = false;
  /** M13: tier picked from the GPU renderer string at boot. */
  private detectedTier: QualityLevel = 'medium';
  private environment: { texture: Texture; dispose(): void } | null = null;

  perfSnapshot(): PerfSnapshot {
    const r = this.renderer;
    const info = r?.renderer.info;
    const gl = r?.renderer.getContext();
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      state: this.sm.state,
      fps: this.fps,
      frameP50: this.frameTimes.percentile(50),
      frameP95: this.frameTimes.percentile(95),
      frameP99: this.frameTimes.percentile(99),
      cpuP95: this.cpuTimes.percentile(95),
      drawCalls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      programs: info?.programs?.length ?? 0,
      tickP95: this.tickTimes.percentile(95),
      ticks: this.session?.sim.state.tick ?? 0,
      simTime: this.session?.sim.state.time ?? 0,
      tier: r?.preset.level ?? '-',
      pixelRatio: r?.renderer.getPixelRatio() ?? 0,
      adaptiveScale: r?.adaptive.scale ?? 1,
      buffer: gl ? `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}` : '-',
      heapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
    };
  }

  // ---------------------------------------------------------------- debug hook (read-only)
  private samplePixelsNow(): void {
    const resolve = this.pendingPixelSample;
    this.pendingPixelSample = null;
    if (!resolve || !this.renderer) return;
    const src = this.renderer.canvas;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return resolve({ distinct: 0, width: src.width, height: src.height });
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) seen.add(((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0));
    resolve({ distinct: seen.size, width: src.width, height: src.height });
  }

  private installDebugHook(): void {
    if (!this.opts.debug) return;
    const hook = {
      state: () => this.sm.state,
      /** Frames rendered so far (aim, prompts and view syncs update once per frame). */
      frames: () => this.frameCount,
      /** The travelling world-pulse ring, if any (menu living pulse, Stage 5 neural pulse). */
      pulse: () => this.pulses.ring,
      pulsesStarted: () => this.pulses.started,
      perf: () => this.perfSnapshot(),
      profile: () => this.renderer?.profileLine() ?? '',
      sim: () => this.session?.sim.view ?? null,
      /** Compact read-only gameplay summary for tests. */
      game: () => {
        const s = this.session?.sim.state;
        if (!s) return null;
        const col = Object.values(s.machines).find((m) => m.colony);
        return {
          stage: s.stage,
          time: s.time,
          biomass: s.biomass,
          ap: s.adaptationPoints,
          machines: Object.keys(s.machines).length,
          links: Object.values(s.links).map((l) => ({ id: l.id, source: l.source, sourcePort: l.sourcePort, target: l.target, targetPort: l.targetPort, resource: l.resource, flow: l.flow, gifted: l.gifted })),
          colony: col?.colony ? { vitality: col.colony.vitality, population: col.colony.population, feed: col.colony.feed, dormant: col.colony.dormant, harvested: col.colony.harvested } : null,
          sugarDelivered: s.progress.sugarDelivered.niche,
          gates: s.progress.gatesCompleted.slice(),
          openGates: s.progress.openGates.slice(),
          director: s.director.messages.map((m) => m.id),
          caption: this.hud.captionShown,
          mode: this.session?.gameplay.mode ?? 'none',
          biomassFromColonies: s.ledger.biomassEarned.colony ?? 0,
          region: this.session?.gameplay.playerRegion ?? 'niche',
          unlocked: Object.values(s.regions).filter((r) => r.unlocked).map((r) => r.id),
          structures: Object.values(s.machines).map((m) => ({ id: m.id, defId: m.defId, region: m.region, resource: m.settings.resource, mature: m.maturation >= 1, gifted: m.gifted, status: m.status.code, statusResource: m.status.resource, open: m.settings.open, stamp: m.stamp })),
          pressure: { niche: s.regions.niche.pressure, villus: s.regions.villus.pressure, basin: s.regions.basin.pressure, distal: s.regions.distal.pressure },
          event: s.host.event ? { id: s.host.event.id, phase: s.host.event.phase } : null,
          results: s.host.results.map((r) => ({ id: r.id, success: r.success })),
          villusVisible: this.villus?.group.visible ?? false,
          basinVisible: this.basin?.group.visible ?? false,
          distalVisible: this.distal?.group.visible ?? false,
          patches: s.patches.map((p) => ({ id: p.id, region: p.region, kind: p.kind, strength: p.strength, coated: p.coated > 0, position: p.position })),
          orders: s.immune.orders.map((o) => ({ id: o.id, beacon: o.beacon, patch: o.patch, region: o.region, phase: o.phase, eta: o.eta, t: o.t, removed: o.removed, emergency: o.emergency })),
          beacons: Object.values(s.machines).filter((m) => m.beacon).map((m) => ({ id: m.id, region: m.region, charge: m.beacon!.charge, cooldown: m.beacon!.cooldown, gifted: m.gifted })),
          pathogenViews: this.pathogenViews?.stats ?? null,
          discoveredNodes: s.progress.discoveredNodes.slice(),
          regions: Object.fromEntries(Object.values(s.regions).map((r) => [r.id, { B: r.barrier, P: r.pathogen, H: r.hydration, G: r.pressure, R: r.recovery }])),
          offer: s.immune.offer,
          consumed: { enzyme: s.ledger.consumed.enzyme ?? 0, sugar: s.ledger.consumed.sugar ?? 0 },
          ordersDispatched: s.stats.ordersDispatched,
          ordersCompleted: s.immune.completed,
          inspectorOpen: this.inspector.isOpen,
          mapOpen: this.map.isOpen,
          drawnMachines: this.machineViews?.drawnMachines ?? 0,
          diagnosticsOpen: this.session?.gameplay.diagnosticsOpen ?? false,
          blueprints: s.blueprints.map((b) => ({ id: b.id, name: b.name, machines: b.machines.length, links: b.links.length })),
          nicheVisible: this.world?.region.visible ?? false,
          slots: this.session?.gameplay.slots.slice() ?? [],
          adaptations: s.adaptations.slice(),
          adaptationsOpen: this.adaptations.isOpen,
          valves: Object.values(s.machines).filter((m) => m.control).map((m) => ({ id: m.id, by: m.control!.by, open: m.control!.open, override: m.control!.override, passing: m.passing })),
          regulators: Object.values(s.machines).filter((m) => m.regulator).map((m) => ({ id: m.id, rules: m.regulator!.rules.length, tier: m.regulator!.tier })),
          buffers: Object.fromEntries(Object.values(s.machines).filter((m) => !m.fixed).map((m) => [m.id, { ...m.buffers }])),
          membraneMeshes: this.membraneViews?.drawnMeshes ?? 0,
          neuralLines: this.toolViews?.neuralCount ?? 0,
          finale: { status: s.finale.status, elapsed: s.finale.elapsed, forecastLeft: s.finale.forecastLeft, attempt: s.finale.attempt, interventions: s.finale.interventions, success: s.finale.result?.success ?? null, wonAt: s.finale.wonAt, history: s.finale.history.length },
          sandbox: { active: s.sandbox.active, goal: s.sandbox.goal, completed: s.sandbox.completed.length },
          checkpoint: this.session?.checkpoint ? this.session.checkpoint.length : 0,
          rng: s.rng.slice(),
          consoleOpen: this.console.isOpen,
          endingT: this.ending?.t ?? null,
        };
      },
      player: () => {
        const c = this.session?.controller;
        if (!c) return null;
        const f = c.getFeet(new Vector3());
        return { x: f.x, y: f.y, z: f.z, grounded: c.grounded, yaw: c.yaw, pitch: c.pitch, speed: c.horizontalSpeed };
      },
      pointerLocked: () => this.input?.isLocked ?? false,
      /** Samples the canvas right after the next render (test read-back; not for timing runs). */
      samplePixels: () => new Promise<{ distinct: number; width: number; height: number }>((resolve) => (this.pendingPixelSample = resolve)),
      clockStats: () => ({ totalTicks: this.clock.totalTicks, droppedSeconds: this.clock.droppedSeconds }),
      /** Audio graph inspection (spec §14 evidence): context state, bus gains, voices, output level. */
      audio: () => ({ ...this.audio.stats(), rms: this.audio.outputRms() }),
      /** Try to start `n` identical voices of a cue right now; returns how many the caps admitted. */
      audioBurst: (cue: string, n: number) => {
        let ok = 0;
        for (let i = 0; i < n; i++) if (this.audio.cue(cue as CueId, { detune: 0 })) ok++;
        return ok;
      },
      /** Save system state (spec §16 evidence): backend, slot of this run, last saves, counters. */
      saves: () => {
        const s = this.session;
        return { kind: this.store?.kind ?? 'none', persistent: this.store?.persistent ?? false, busy: this.store?.busy ?? false, note: this.store?.openNote ?? null, slot: s?.slot ?? null, lastManual: s?.lastManual ?? null, lastAuto: s?.lastAuto ?? null, continueSlot: this.continueSlot, ...this.saveStats };
      },
      /** GPU resources alive in the renderer (memory checks across new game / load cycles). */
      gpu: () => {
        const info = this.renderer?.renderer.info;
        return { geometries: info?.memory.geometries ?? 0, textures: info?.memory.textures ?? 0, programs: info?.programs?.length ?? 0, audioVoices: this.audio.stats().voices };
      },
      /** Current settings (persisted separately from saves). */
      settings: () => ({ ...this.settings.get(), bindings: { ...this.settings.get().bindings } }),
      /**
       * M13 render audit (debug only): renderer configuration, render targets and a per-mesh
       * breakdown of what the current camera draws (frustum-culled like three.js: triangles ×
       * instances, material type and flags). Read-only; allocates, so never call it in a timing run.
       */
      /**
       * M13 A/B switch (debug only): change tone mapping / exposure / bloom on the live frame so a
       * root cause can be isolated on identical content. Tone-mapping changes recompile programs
       * (debug screenshots only — never used in play or timing runs).
       */
      renderTweak: (o: { toneMapping?: 'aces' | 'neutral' | 'agx' | 'none'; exposureScale?: number; bloom?: number; knee?: [number, number]; fxaa?: number }) => {
        const r = this.renderer;
        if (!r) return null;
        if (o.toneMapping) {
          r.renderer.toneMapping = TONE_MAPPINGS[o.toneMapping];
          this.world?.scene.traverse((x) => {
            const m = (x as { material?: { needsUpdate: boolean } }).material;
            if (m) m.needsUpdate = true;
          });
        }
        if (o.exposureScale !== undefined) r.exposureScale = o.exposureScale;
        if (o.bloom !== undefined) r.post.intensity = o.bloom;
        if (o.knee) r.post.knee.set(o.knee[0], o.knee[1]);
        if (o.fxaa !== undefined) r.post.fxaaOverride = o.fxaa;
        return r.post.describe();
      },
      /** M13: the GPU-detected default tier (first-launch pick). */
      detectedTier: () => this.detectedTier,
      renderAudit: () => (this.renderer && this.world ? renderAuditOf(this.renderer, this.world.scene) : null),
      /** Clears the rolling frame stats so a measurement window starts clean. */
      resetFrameStats: () => {
        this.frameTimes.clear();
        this.cpuTimes.clear();
      },
    };
    (window as unknown as { __gf: typeof hook }).__gf = hook;
    // Test-only command bridge: compiled in only for the e2e build (VITE_TEST_BRIDGE=1).
    if (import.meta.env.VITE_TEST_BRIDGE === '1') installTestBridge(hook as unknown as Record<string, unknown>, () => this.session, {
      setAutoTick: (on: boolean) => {
        this.autoTick = on;
        this.clock.reset();
      },
    });
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) d();
    this.audio.dispose();
    this.teardownRuntime();
  }
}

export function readUrlOptions(search: string, dev: boolean): GameAppOptions {
  const p = new URLSearchParams(search);
  const q = p.get('quality');
  const a = p.get('adaptive');
  return {
    debug: dev || p.has('debug'),
    pinnedQuality: isQualityLevel(q) ? q : null,
    pinnedAdaptive: a === '0' ? false : a === '1' ? true : null,
  };
}

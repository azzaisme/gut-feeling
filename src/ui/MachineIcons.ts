/**
 * Hotbar machine glyphs (M10 HUD polish toward the art target's icon hotbar): tiny inline SVG
 * silhouettes per model family, tinted with the machine's signature colour. Purely decorative —
 * the slot keeps its key, name and cost text (no information removed).
 */
const FAMILY: Record<string, string> = {
  fermenter: 'dome', enzymeGland: 'crystal', vacuole: 'bladder', reserveVault: 'bladder2', digester: 'segments', collector: 'funnel',
  gasVent: 'fountain', immuneBeacon: 'beacon', mucusGland: 'pearls', defensiveColony: 'shield', nutrientMixer: 'orbs', waterRecycler: 'bladder',
  generalistColony: 'colony', fibreColony: 'fronds', proteinColony: 'colony', starterColony: 'colony', regulator: 'crown', adaptiveRegulator: 'crown',
  routingValve: 'ring', splitter: 'fork', merger: 'fork', distributor: 'fork', relay: 'knot', absorptionNode: 'fronds', reliefOutlet: 'ring',
};
const TINT: Record<string, string> = {
  fermenter: '#ffb02e', enzymeGland: '#c49aff', vacuole: '#7fe8ff', reserveVault: '#9fe8ff', digester: '#ffa868', collector: '#ffb890', gasVent: '#c4f7ea',
  immuneBeacon: '#b8ff5a', mucusGland: '#fff4fc', defensiveColony: '#b8ffb0', nutrientMixer: '#f3e9ff', waterRecycler: '#5fe8ff', generalistColony: '#8ff0dc',
  fibreColony: '#b4f07a', proteinColony: '#ff9cd0', starterColony: '#8ff0dc', regulator: '#d8b8ff', adaptiveRegulator: '#d8b8ff', routingValve: '#ffd27a',
};

const SHAPES: Record<string, (c: string) => string> = {
  dome: (c) => `<path d="M4 20h16M6 20c0-8 3-13 6-13s6 5 6 13" fill="${c}" fill-opacity=".55" stroke="#ffe4c8" stroke-width="1.2"/><path d="M9 20c0-6 1.4-11 3-13M15 20c0-6-1.4-11-3-13" stroke="#ffe4c8" stroke-width=".8" fill="none"/>`,
  crystal: (c) => `<path d="M12 3l3 7-3 6-3-6z M7 9l2 5-2 4-2-4z M17 9l2 5-2 4-2-4z" fill="${c}"/><ellipse cx="12" cy="19" rx="8" ry="2.5" fill="#f08e92"/>`,
  bladder: (c) => `<circle cx="12" cy="12" r="7.5" fill="${c}" fill-opacity=".5" stroke="#eafcff" stroke-width="1.2"/><path d="M5 13c3 2 11 2 14 0v1c-1 5-13 5-14 0z" fill="${c}"/>`,
  bladder2: (c) => `<circle cx="8.5" cy="13" r="5.5" fill="${c}" fill-opacity=".55" stroke="#eafcff"/><circle cx="15.5" cy="13" r="5.5" fill="${c}" fill-opacity=".55" stroke="#eafcff"/>`,
  segments: (c) => `<circle cx="6" cy="13" r="4" fill="${c}" fill-opacity=".6"/><circle cx="12" cy="12" r="5" fill="${c}" fill-opacity=".7"/><circle cx="18" cy="13" r="4" fill="${c}" fill-opacity=".6"/>`,
  funnel: (c) => `<path d="M3 6h18l-6 7v7h-6v-7z" fill="${c}" fill-opacity=".65" stroke="#ffe0d0"/>`,
  fountain: (c) => `<path d="M8 20c2-4 2-8 0-12h8c-2 4-2 8 0 12z" fill="${c}" fill-opacity=".55" stroke="#eafff8"/><circle cx="12" cy="5" r="2.2" fill="#fff"/>`,
  beacon: () => `<circle cx="12" cy="6" r="3" fill="#c58aff"/><circle cx="12" cy="12" r="3" fill="#5fe8ff"/><circle cx="12" cy="18" r="3" fill="#b8ff5a"/><path d="M7 21c0-9 1-17 5-19 4 2 5 10 5 19" fill="none" stroke="#ffe4f0" stroke-width=".9"/>`,
  pearls: (c) => `<circle cx="8" cy="10" r="4" fill="${c}"/><circle cx="15" cy="9" r="4.5" fill="${c}"/><circle cx="12" cy="15" r="4" fill="${c}"/><circle cx="7" cy="8.5" r="1" fill="#fff"/>`,
  shield: (c) => `<path d="M12 3l7 3v6c0 5-4 8-7 9-3-1-7-4-7-9V6z" fill="${c}" fill-opacity=".35" stroke="#f2ffe0" stroke-width="1.2"/><circle cx="12" cy="11" r="1.6" fill="${c}"/><circle cx="9.5" cy="12.5" r="1.4" fill="${c}"/><circle cx="14.5" cy="12.5" r="1.4" fill="${c}"/><circle cx="12" cy="14.5" r="1.4" fill="${c}"/>`,
  orbs: () => `<circle cx="12" cy="13" r="5" fill="#f3e9ff" fill-opacity=".6"/><circle cx="6" cy="8" r="2" fill="#ffb0d0"/><circle cx="18" cy="8" r="2" fill="#a8f0ff"/><circle cx="12" cy="20" r="2" fill="#d8ff9a"/>`,
  colony: (c) => `<ellipse cx="12" cy="18" rx="9" ry="3" fill="#e07a86"/><circle cx="8" cy="13" r="3.6" fill="${c}"/><circle cx="15" cy="12" r="4.2" fill="${c}"/><circle cx="14" cy="11" r=".8" fill="#222"/><circle cx="16.5" cy="11" r=".8" fill="#222"/>`,
  fronds: (c) => `<ellipse cx="12" cy="19" rx="8" ry="2.5" fill="#e07a86"/><path d="M8 18V8M11 18V5M14 18V7M17 18V10" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`,
  crown: (c) => `<path d="M5 17l2-9 3 5 2-7 2 7 3-5 2 9z" fill="${c}" fill-opacity=".7" stroke="#fff"/><rect x="5" y="17" width="14" height="3" rx="1.5" fill="#e8a8c8"/>`,
  ring: (c) => `<circle cx="12" cy="12" r="6.5" fill="none" stroke="#d98a8a" stroke-width="3.5"/><circle cx="12" cy="12" r="2.4" fill="${c}"/>`,
  fork: () => `<path d="M12 21v-7M12 14L6 6M12 14l6-8" stroke="#f3a49a" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="12" cy="14" r="2.6" fill="#ffe4d4"/>`,
  knot: () => `<circle cx="12" cy="11" r="5" fill="none" stroke="#f0a08c" stroke-width="2.5"/><path d="M12 16v5" stroke="#c9706a" stroke-width="2.5"/>`,
  blob: (c) => `<circle cx="12" cy="12" r="7" fill="${c}" fill-opacity=".6"/>`,
};

/** Inline SVG markup for a machine's hotbar glyph (static strings only). */
export function machineIconSvg(modelKey: string): string {
  const fam = FAMILY[modelKey] ?? 'blob';
  const shape = (SHAPES[fam] ?? SHAPES.blob!)(TINT[modelKey] ?? '#ffc8b0');
  return `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">${shape}</svg>`;
}

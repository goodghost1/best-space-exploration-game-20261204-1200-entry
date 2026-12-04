// discoveries.js — the 40 anomalies. Each surveyed site can hide one anomaly;
// finding it writes a log entry, pays a score bonus, and often changes the
// next move (a fuel cache, a pirate warning, a shortcut, a crew story).
// Anomalies are dealt to sites from the master seed, so the same seed hides
// the same wonders in the same places.

export const ANOMALY_COUNT = 40;

const KINDS = [
  // kind, weight, score bonus, effect tag
  { kind: 'signal',   weight: 8, bonus: 250, effect: 'none' },
  { kind: 'cache',    weight: 6, bonus: 200, effect: 'fuel' },
  { kind: 'relic',    weight: 6, bonus: 400, effect: 'relics' },
  { kind: 'life',     weight: 5, bonus: 350, effect: 'bio' },
  { kind: 'warning',  weight: 5, bonus: 150, effect: 'hazard' },
  { kind: 'shortcut', weight: 4, bonus: 300, effect: 'route' },
  { kind: 'archive',  weight: 6, bonus: 300, effect: 'data' },
];

const TEXT = {
  signal: [
    'A repeating signal in prime numbers. Someone counted here.',
    'A beacon still pinging after nine thousand years. It knows our name.',
    'The signal answers the scan with our own pulse, delayed by a breath.',
    'Static resolves into a lullaby in no language the ship knows.',
  ],
  cache: [
    'A buried fuel cache, still sealed. The last crew left it for us.',
    'Ice veins thick enough to fill the tanks twice over.',
    'A supply pod from a lost survey, manifest intact, fuel untouched.',
    'The drill bites into a pocket of refined volatiles. Free thrust.',
  ],
  relic: [
    'A monolith that hums when the scanner passes. It hums back in tune.',
    'Dead tech, warm to the touch. The drill crew will not stop staring.',
    'A ring of black glass, older than the star it orbits.',
    'The relic unfolds like a flower when the sun hits it. Then closes.',
  ],
  life: [
    'Spores that glow when spoken to. Dimas wants a sample. Sari wants two.',
    'A tide pool full of creatures that spell out prime numbers.',
    'The jungle sings at dusk. The log will not do it justice.',
    'A migration of light across the ice. Nothing here should migrate.',
  ],
  warning: [
    'Pirate transponder codes scratched into the rock. They were here first.',
    'The flare charts are wrong. This star bites harder than the books say.',
    'Asteroid scars on the ridge, fresh. Something hunts in this belt.',
    'A warning buoy, dead for a century: TURN BACK. We log it and go on.',
  ],
  shortcut: [
    'A gravity eddy that shaves a day off the jump to the next system.',
    'The charts missed a stable lane. The route home just got shorter.',
    'A Lagrange pocket where the ship coasts free. Fuel saved, time saved.',
    'An old jump beacon, still aligned. The next system is suddenly close.',
  ],
  archive: [
    'A data vault that opens for our survey codes. It was waiting for us.',
    'Star charts of a sky no one has seen, filed under our ship’s name.',
    'The archive holds a map of all twelve systems — drawn before we left.',
    'A library that indexes itself by our questions. We ask better ones.',
  ],
};

/**
 * Deal anomaly ids to site ids. The first 40 sites (in galaxy order) that
 * the seed picks get one anomaly each; the rest stay ordinary.
 * Returns a Map siteId -> anomaly { id, kind, text, bonus, effect }.
 */
export function dealAnomalies(rng, totalSites) {
  const ids = [];
  for (let i = 0; i < totalSites; i++) ids.push(i);
  const chosen = rng.shuffled(ids).slice(0, ANOMALY_COUNT);
  const bag = [];
  for (const k of KINDS) {
    for (let i = 0; i < k.weight; i++) bag.push(k);
  }
  const kinds = rng.shuffled(bag);
  const out = new Map();
  chosen.forEach((siteId, i) => {
    const def = kinds[i % kinds.length];
    const lines = TEXT[def.kind];
    out.set(siteId, {
      id: i,
      kind: def.kind,
      text: lines[i % lines.length],
      bonus: def.bonus,
      effect: def.effect,
    });
  });
  return out;
}

/** Human label for an anomaly kind, shown in the log. */
export function anomalyLabel(kind) {
  return {
    signal: 'SIGNAL',
    cache: 'FUEL CACHE',
    relic: 'RELIC',
    life: 'LIFE SIGN',
    warning: 'WARNING',
    shortcut: 'SHORTCUT',
    archive: 'ARCHIVE',
  }[kind] || 'ANOMALY';
}

/** What the effect tag does when the anomaly is found. */
export function anomalyEffectText(effect) {
  return {
    none: '',
    fuel: ' +30 FUEL',
    relics: ' +3 RELICS',
    bio: ' +3 BIO',
    hazard: ' Hazards marked on the map.',
    route: ' Jump fuel cost halved for the next jump.',
    data: ' +3 DATA',
  }[effect] || '';
}

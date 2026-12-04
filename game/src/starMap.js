// starMap.js — the galaxy: 12 star systems in 4 acts, 48 planets, 6 trade
// stations, jump routes and the hazard map. Everything here is generated
// once from the master seed, so the same seed always charts the same sky.
//
// Acts (the expedition's 3-system arcs, difficulty rising):
//   ACT I  Verdant Reach   systems 1-3   — gentle, teaches scan + collect
//   ACT II Ember Belt      systems 4-6   — asteroid fields, first pirates
//   ACT III Frost Expanse  systems 7-9   — solar flares, thin fuel stops
//   ACT IV Eventide Deep   systems 10-12 — pirate nests, the richest sites
//
// Each system holds 4 planets; each planet holds 1 survey site, so the
// galaxy holds 12 x 4 = 48 sites worth reaching.

import { SplitMix64 } from './rng.js';

export const SYSTEM_COUNT = 12;
export const PLANETS_PER_SYSTEM = 4;
export const TOTAL_SITES = 48;
export const ACTS = [
  { name: 'VERDANT REACH', tint: '#7fd08a', hazard: 'calm', blurb: 'Garden worlds and quiet lanes. Learn the scan.' },
  { name: 'EMBER BELT', tint: '#ff9a4d', hazard: 'asteroids', blurb: 'Rock fields crowd the lanes. Fly careful.' },
  { name: 'FROST EXPANSE', tint: '#8ec9ff', hazard: 'flares', blurb: 'Cold suns flare without warning. Watch the sky.' },
  { name: 'EVENTIDE DEEP', tint: '#c78bff', hazard: 'pirates', blurb: 'Raiders nest in the dark. Rich sites, sharp teeth.' },
];

const SYSTEM_NAMES = [
  'KAPUAS', 'BARITO', 'MAHAKAM', 'KAHAYAN', 'MENDALAM', 'SEKAYAM',
  'MELAWI', 'KETAPANG', 'SAMBAS', 'LANDAK', 'SERAWAI', 'BELANTIK',
];
const PLANET_SUFFIX = ['Prime', 'Minor', 'Tertiary', 'Far'];
const STAR_CLASSES = ['G2V', 'K5V', 'M1V', 'F7V', 'A9V', 'K2V', 'G8V', 'M3V', 'B6V', 'K7V', 'F2V', 'G5V'];

/** Planet biomes, one per planet flavour, with the resource it is rich in. */
export const BIOMES = {
  jungle:   { label: 'Jungle World',   color: '#4caf6d', rich: 'bio',   sky: '#1d3a2a' },
  desert:   { label: 'Desert World',   color: '#d9a441', rich: 'ore',   sky: '#3a2c14' },
  ice:      { label: 'Ice World',      color: '#a8d8f0', rich: 'ice',   sky: '#16283a' },
  gas:      { label: 'Gas Giant',      color: '#c98a5a', rich: 'gas',   sky: '#2e1f16' },
  volcanic: { label: 'Volcanic World', color: '#e0522e', rich: 'ore',   sky: '#33140d' },
  ocean:    { label: 'Ocean World',    color: '#3d8fd1', rich: 'bio',   sky: '#0f2438' },
  relic:    { label: 'Relic World',    color: '#b48ce8', rich: 'relics', sky: '#241a38' },
  archive:  { label: 'Archive World',  color: '#7fd0c9', rich: 'data',  sky: '#122e2b' },
};
const BIOME_KEYS = Object.keys(BIOMES);

/**
 * Build the whole galaxy from one seed. Returns { systems, stations, routes }.
 * A system: { index, name, starClass, act, x, y, planets, station, hazards }.
 * A planet: { index, name, biome, orbit, angle, radius, site }.
 * A site: { id, name, resource, yield, anomalyId, charted }.
 */
export function generateGalaxy(seed) {
  const rng = new SplitMix64(seed);
  const systems = [];
  const stations = [];

  for (let s = 0; s < SYSTEM_COUNT; s++) {
    const act = Math.floor(s / 3);
    const sysRng = rng.child(`system-${s}`);
    const angle = (s / SYSTEM_COUNT) * Math.PI * 2 - Math.PI / 2;
    const arm = 170 + (s % 3) * 95 + sysRng.range(-22, 22);
    const planets = [];
    const biomes = sysRng.shuffled(BIOME_KEYS).slice(0, PLANETS_PER_SYSTEM);
    for (let p = 0; p < PLANETS_PER_SYSTEM; p++) {
      const biome = biomes[p];
      const orbit = 210 + p * 165 + sysRng.range(-28, 28);
      planets.push({
        index: p,
        name: `${SYSTEM_NAMES[s]} ${PLANET_SUFFIX[p]}`,
        biome,
        orbit,
        angle: sysRng.range(0, Math.PI * 2),
        radius: 26 + sysRng.range(0, 22) + (biome === 'gas' ? 22 : 0),
        site: {
          id: s * PLANETS_PER_SYSTEM + p,
          name: siteName(sysRng, biome),
          resource: BIOMES[biome].rich,
          yield: 2 + sysRng.int(0, 3) + act,
          anomalyId: -1, // filled by discoveries.js
          charted: false,
        },
      });
    }
    const system = {
      index: s,
      name: SYSTEM_NAMES[s],
      starClass: STAR_CLASSES[s],
      act,
      x: Math.cos(angle) * arm,
      y: Math.sin(angle) * arm * 0.82,
      planets,
      station: null,
      asteroidCount: act === 1 ? sysRng.int(14, 20) : act === 0 ? 4 : act === 2 ? 8 : 12,
      pirateNest: act === 3 || (act === 1 && s === 5),
      flareRisk: act === 2 ? 0.5 : act === 3 ? 0.3 : 0.08,
    };
    systems.push(system);
  }

  // Six trade stations, one per two systems, on the even systems' hub worlds.
  const stationSystems = [0, 2, 4, 6, 8, 10];
  const stationNames = ['PORT KALIMANTAN', 'HALO MARKET', 'EMBER EXCHANGE', 'FROST DOCK', 'DEEP ANCHOR', 'LAST LIGHT'];
  stationSystems.forEach((sysIdx, i) => {
    const station = {
      index: i,
      name: stationNames[i],
      system: sysIdx,
      // Stations sit at a fixed offset from their system's star.
      ox: (i % 2 === 0 ? 1 : -1) * (150 + i * 12),
      oy: (i < 3 ? -1 : 1) * (120 + i * 9),
    };
    systems[sysIdx].station = station;
    stations.push(station);
  });

  // Jump routes: a ring through all 12 systems plus three shortcuts.
  const routes = [];
  for (let s = 0; s < SYSTEM_COUNT; s++) {
    routes.push([s, (s + 1) % SYSTEM_COUNT]);
  }
  routes.push([0, 6], [3, 9], [1, 10]);

  return { systems, stations, routes };
}

/** A survey-site name that fits its biome, from the seeded stream. */
function siteName(rng, biome) {
  const table = {
    jungle: ['Canopy Ruins', 'Spore Basin', 'Vine Shelf', 'Howler Grove'],
    desert: ['Dune Sea', 'Glass Crater', 'Salt Flats', 'Buried Gate'],
    ice: ['Frost Shelf', 'Blue Crevasse', 'Glacier Tomb', 'Snow Choir'],
    gas: ['Storm Eye', 'Cloud Reef', 'Amber Band', 'Lightning Belt'],
    volcanic: ['Ash Caldera', 'Magma Vent', 'Obsidian Field', 'Ember Pit'],
    ocean: ['Tide Shelf', 'Coral Spire', 'Deep Trench', 'Kelp Forest'],
    relic: ['Silent Monolith', 'Dead Signal', 'Hollow Spire', 'Star Shrine'],
    archive: ['Data Vault', 'Beacon Field', 'Echo Array', 'Memory Reef'],
  };
  return rng.pick(table[biome]);
}

/** The route neighbours of one system index. */
export function routeNeighbours(galaxy, systemIndex) {
  const out = [];
  for (const [a, b] of galaxy.routes) {
    if (a === systemIndex) out.push(b);
    else if (b === systemIndex) out.push(a);
  }
  return out;
}

/** Distance between two systems on the map (map units). */
export function systemDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

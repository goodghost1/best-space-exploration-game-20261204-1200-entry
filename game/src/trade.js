// trade.js — the 6 trade stations and the 5 ship upgrades.
// Stations buy cargo at drifting prices and sell fuel; the upgrade bay
// sells one rank each of engine, tank, scanner, drill and shield.
// Upgrades are permanent, one purchase each, and change how the ship flies.

import { RESOURCE_TYPES, RESOURCE_INFO, stationPrices, fuelPrice } from './resources.js';

export const UPGRADE_COUNT = 5;

export const UPGRADES = [
  {
    id: 'engine',
    name: 'ION ENGINE Mk.II',
    cost: 220,
    blurb: '+40% thrust, +15% top speed. The ship stops feeling heavy.',
  },
  {
    id: 'tank',
    name: 'AUX FUEL TANK',
    cost: 180,
    blurb: '+60 max fuel. Longer legs between stations.',
  },
  {
    id: 'scanner',
    name: 'DEEP SCANNER',
    cost: 260,
    blurb: '+70% scan radius, anomalies ping twice as far.',
  },
  {
    id: 'drill',
    name: 'CORE DRILL',
    cost: 200,
    blurb: '+1 yield on every site surveyed. The rock gives up more.',
  },
  {
    id: 'shield',
    name: 'AEGIS SHIELD',
    cost: 240,
    blurb: 'Halves asteroid and pirate damage. The hull says thanks.',
  },
];

/** The trade state for one station visit: prices and fuel cost. */
export function stationOffer(stationSeed) {
  return {
    prices: stationPrices(stationSeed),
    fuelPrice: fuelPrice(stationSeed),
  };
}

/** Sell every unit of one resource; returns the credits earned. */
export function sellResource(cargo, prices, type) {
  const n = cargo[type] || 0;
  const earned = n * (prices[type] || 0);
  cargo[type] = 0;
  return earned;
}

/** Sell the whole hold; returns the credits earned. */
export function sellAllCargo(cargo, prices) {
  let earned = 0;
  for (const t of RESOURCE_TYPES) {
    earned += (cargo[t] || 0) * (prices[t] || 0);
    cargo[t] = 0;
  }
  return earned;
}

/** Buy fuel up to the tank's free space; returns { bought, cost }. */
export function buyFuel(state, offer) {
  const room = Math.floor(state.maxFuel - state.fuel);
  if (room <= 0) return { bought: 0, cost: 0 };
  const afford = Math.floor(state.credits / offer.fuelPrice);
  const bought = Math.min(room, afford);
  const cost = bought * offer.fuelPrice;
  state.fuel += bought;
  state.credits -= cost;
  return { bought, cost };
}

/** Buy one upgrade by id; returns true when the purchase lands. */
export function buyUpgrade(state, id) {
  const up = UPGRADES.find((u) => u.id === id);
  if (!up || state.upgrades[id]) return false;
  if (state.credits < up.cost) return false;
  state.credits -= up.cost;
  state.upgrades[id] = true;
  applyUpgrade(state, id);
  return true;
}

/** Apply an upgrade's effect to the live ship state. */
export function applyUpgrade(state, id) {
  if (id === 'tank') {
    state.maxFuel += 60;
    state.fuel += 60;
  }
  // engine / scanner / drill / shield are read live from state.upgrades
  // by ship.js, starMap scanning and the hazard code.
}

/** One-line price list for the trade panel. */
export function priceLines(offer) {
  return RESOURCE_TYPES.map((t) => ({
    type: t,
    label: RESOURCE_INFO[t].label,
    color: RESOURCE_INFO[t].color,
    price: offer.prices[t],
  }));
}

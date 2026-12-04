// resources.js — the 6 resource types, the cargo hold, and their values.
// Every surveyed site yields one resource type; stations buy them at prices
// that drift per system, so a smart route sells where the price is high.

export const RESOURCE_TYPES = ['ore', 'ice', 'gas', 'relics', 'bio', 'data'];

export const RESOURCE_INFO = {
  ore:    { label: 'ORE',    color: '#d9a441', base: 12, blurb: 'Raw metal, always wanted.' },
  ice:    { label: 'ICE',    color: '#a8d8f0', base: 9,  blurb: 'Water ice for fuel and life.' },
  gas:    { label: 'GAS',    color: '#c98a5a', base: 14, blurb: 'Volatiles for the reactors.' },
  relics: { label: 'RELICS', color: '#b48ce8', base: 40, blurb: 'Dead-tech artefacts. Priceless.' },
  bio:    { label: 'BIO',    color: '#4caf6d', base: 18, blurb: 'Living samples, carefully kept.' },
  data:   { label: 'DATA',   color: '#7fd0c9', base: 26, blurb: 'Archive cores and star charts.' },
};

/** A fresh empty cargo hold: one count per resource type. */
export function emptyCargo() {
  const cargo = {};
  for (const t of RESOURCE_TYPES) cargo[t] = 0;
  return cargo;
}

/** Total units in a cargo hold. */
export function cargoTotal(cargo) {
  let n = 0;
  for (const t of RESOURCE_TYPES) n += cargo[t];
  return n;
}

/** Value of a cargo hold at a given price table (credits). */
export function cargoValue(cargo, prices) {
  let v = 0;
  for (const t of RESOURCE_TYPES) v += cargo[t] * (prices[t] || 0);
  return v;
}

/**
 * Price table for one station: base price drifted by the station's seed,
 * so the same station always quotes the same prices on the same seed, but
 * stations differ — selling at the right dock matters.
 */
export function stationPrices(stationSeed) {
  const prices = {};
  let s = stationSeed >>> 0;
  for (const t of RESOURCE_TYPES) {
    // Tiny deterministic hash walk: no RNG object needed, pure function.
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const drift = 0.7 + ((s % 1000) / 1000) * 0.8; // 0.70x .. 1.50x
    prices[t] = Math.max(2, Math.round(RESOURCE_INFO[t].base * drift));
  }
  return prices;
}

/** Fuel price per unit at a station (credits). */
export function fuelPrice(stationSeed) {
  return 2 + ((stationSeed >>> 7) % 3); // 2..4 credits per fuel unit
}

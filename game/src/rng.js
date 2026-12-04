// rng.js — one seeded RNG for the whole game (SplitMix64).
// Every random choice in STARFALL CARTOGRAPHER comes from this file, so the
// same seed always builds the same galaxy, the same anomalies and the same
// pirate patrols. Each subsystem gets a child RNG derived from the master
// seed plus its own name, so systems stay independent and stable.

/** SplitMix64 state: a single 64-bit word kept as a BigInt. */
export class SplitMix64 {
  constructor(seed) {
    // The seed is folded so that seed 0 and tiny seeds still spread well.
    this.state = (BigInt(seed >>> 0) + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
  }

  /** Next unsigned 64-bit value. */
  nextU64() {
    this.state = (this.state + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
    let z = this.state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
    return z ^ (z >> 31n);
  }

  /** Uniform double in [0, 1). Uses the top 53 bits of the next word. */
  next() {
    return Number(this.nextU64() >> 11n) / 9007199254740992;
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Uniform double in [min, max). */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /** Pick one element of an array. */
  pick(array) {
    return array[Math.floor(this.next() * array.length)];
  }

  /** True with probability p (0..1). */
  chance(p) {
    return this.next() < p;
  }

  /** Fisher-Yates shuffle that returns a new array. */
  shuffled(array) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const t = out[i];
      out[i] = out[j];
      out[j] = t;
    }
    return out;
  }

  /** A child RNG for one subsystem: same master seed + a name = same stream. */
  child(name) {
    return new SplitMix64(hashSeed(this.state, name));
  }
}

/**
 * Fold a 64-bit state and a name into a fresh 32-bit seed. FNV-1a over the
 * name, mixed with the low word of the state, so two subsystems never share
 * a stream even when they are built in the same order.
 */
export function hashSeed(state, name) {
  let h = 0x811c9dc5;
  const s = String(name);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const low = Number(state & 0xffffffffn) >>> 0;
  h ^= low;
  h = Math.imul(h, 0x01000193);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Hash a short string to an unsigned 32-bit seed (for named seeds). */
export function seedFromString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

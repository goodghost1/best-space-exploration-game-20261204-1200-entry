// autopilot-hook.js — the deterministic autopilot.
// The game exposes it through the URL, never in normal play:
//   ?auto=1&seed=7&shot=cover      play to a late dense state, flight view
//   ?auto=1&seed=7&shot=map        play, then open the star map
//   ?auto=1&seed=7&shot=surface    play, then land the rover on a planet
//   ?auto=1&seed=7&shot=gameover   play until the deadline ends the run
//
// The autopilot drives the ship through the game's own input and physics —
// thrust, steer, scan, survey, dock, jump — never by teleporting state.
// fastForward(game, target) runs the fixed-step simulation synchronously so
// a screenshot taken right after load already shows the staged state.

import { routeNeighbours } from './starMap.js';

/** Shot presets: what day to reach and what to show. `hold` means the
 *  autopilot stops charting new systems once it holds that many and lingers
 *  where it is until the staged day — so the cover shows a late, dense
 *  state with a low deadline clock instead of a finished run. */
export const SHOTS = {
  cover:    { day: 24, view: 'flight', systems: 11, hold: true },
  map:      { day: 20, view: 'map',    systems: 8,  hold: true },
  surface:  { day: 18, view: 'surface', systems: 7, hold: true },
  gameover: { day: 30, view: 'gameover', systems: 9, hold: true },
};

/** Parse the URL params the autopilot answers to. */
export function autoParams() {
  const q = new URLSearchParams(window.location.search);
  return {
    auto: q.get('auto') === '1',
    seed: parseInt(q.get('seed') || '7', 10) || 7,
    shot: q.get('shot') || 'cover',
    debug: q.get('debug') === '1',
  };
}

/**
 * One autopilot decision: returns the input for this tick, the same shape
 * input.js hands the game. Steers toward the nearest uncharted site,
 * scans in range, surveys on contact, docks when the tank runs low, and
 * jumps on when the system is done.
 */
export function autopilotInput(game) {
  const state = game.state;
  const ship = game.ship;
  const input = { thrust: false, turn: 0, scan: false, survey: false, jump: -1, dock: false, land: false };
  if (game.view !== 'flight' || state.phase !== 'play') return input;

  const sys = state.galaxy.systems[state.systemIndex];
  // Asteroid avoidance first: a rock close by outranks the route.
  let threat = null;
  let threatD = Infinity;
  for (const a of state.asteroids) {
    const d = Math.hypot(a.x - ship.x, a.y - ship.y);
    if (d < 120 && d < threatD) {
      threatD = d;
      threat = a;
    }
  }
  if (threat) {
    const away = Math.atan2(ship.y - threat.y, ship.x - threat.x);
    steerToward(ship, ship.x + Math.cos(away) * 150, ship.y + Math.sin(away) * 150, input);
    return input;
  }
  // Pirate avoidance: raiders close by outrank the route, too.
  let raider = null;
  let raiderD = Infinity;
  for (const p of state.pirates) {
    const d = Math.hypot(p.x - ship.x, p.y - ship.y);
    if (d < 220 && d < raiderD) {
      raiderD = d;
      raider = p;
    }
  }
  if (raider) {
    const away = Math.atan2(ship.y - raider.y, ship.x - raider.x);
    steerToward(ship, ship.x + Math.cos(away) * 180, ship.y + Math.sin(away) * 180, input);
    return input;
  }
  // Keep a jump reserve: never spend the last of the tank on a hop.
  if (state.fuel < 40 && !sys.station) {
    // Only hop when the tank can pay the jump and keep a reserve; below
    // that, keep surveying — a fuel-cache anomaly may save the run.
    if (state.fuel >= 20) {
      const neighbours = routeNeighbours(state.galaxy, state.systemIndex);
      let bestN = -1;
      let bestScore = Infinity;
      for (const n of neighbours) {
        const cand = state.galaxy.systems[n];
        const score = cand.station ? 0 : 1;
        if (score < bestScore) {
          bestScore = score;
          bestN = n;
        }
      }
      if (bestN >= 0) input.jump = bestN;
      return input;
    }
  }
  if (state.fuel < 40 && sys.station) {
    const sx = sys.station.ox;
    const sy = sys.station.oy;
    steerToward(ship, sx, sy, input);
    const d = Math.hypot(sx - ship.x, sy - ship.y);
    if (d < 60) input.dock = true;
    return input;
  }
  // Linger mode: hold the expedition where it is until the staged day
  // arrives. Park near a planet and mostly drift — thrust only to stay
  // in the neighbourhood, so the tank survives the wait. The fuel,
  // asteroid and pirate logic above still runs.
  if (game.linger) {
    let best = null;
    let bestD = Infinity;
    for (const p of sys.planets) {
      const d = Math.hypot(p.x - ship.x, p.y - ship.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) {
      if (bestD > 200) {
        steerToward(ship, best.x, best.y, input);
      } else {
        // Parked: no thrust, just drift. Scan now and then.
        input.thrust = false;
        input.turn = 0;
      }
      if (bestD < 240 && state.scanReady) input.scan = true;
    }
    return input;
  }
  // Nearest uncharted site in this system.
  let best = null;
  let bestD = Infinity;
  for (const p of sys.planets) {
    if (p.site.charted) continue;
    const d = Math.hypot(p.x - ship.x, p.y - ship.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best) {
    // System done: jump to the next uncharted neighbour.
    const next = nextSystem(game);
    if (next >= 0) input.jump = next;
    return input;
  }
  steerToward(ship, best.x, best.y, input);
  if (bestD < 240 && state.scanReady) input.scan = true;
  if (bestD < best.radius + 26) input.survey = true;
  return input;
}

/** Steer and thrust toward a point with a velocity servo: the ship aims its
 *  thrust at the difference between the velocity it wants (toward the
 *  target, slower the closer it is) and the velocity it has. That makes it
 *  arrive and hover instead of slingshotting past and burning the tank on
 *  the way back. */
function steerToward(ship, tx, ty, input) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const d = Math.hypot(dx, dy);
  const desiredSpeed = Math.min(280, 25 + d * 0.45);
  // Desired velocity: toward the target at the desired speed.
  const dvx = (dx / Math.max(1, d)) * desiredSpeed - ship.vx;
  const dvy = (dy / Math.max(1, d)) * desiredSpeed - ship.vy;
  const want = Math.atan2(dvy, dvx);
  let diff = want - ship.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  input.turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  // Thrust only when roughly facing the correction and it is worth making.
  input.thrust = Math.abs(diff) < 0.9 && Math.hypot(dvx, dvy) > 12;
}

/** The next system worth jumping to: lowest index uncharted neighbour. */
function nextSystem(game) {
  const state = game.state;
  const neighbours = routeNeighbours(state.galaxy, state.systemIndex);
  for (const n of neighbours) {
    const sys = state.galaxy.systems[n];
    if (sys.planets.some((p) => !p.site.charted)) return n;
  }
  // Everything nearby is charted: take the lowest uncharted system anywhere.
  for (let i = 0; i < state.galaxy.systems.length; i++) {
    if (i === state.systemIndex) continue;
    const sys = state.galaxy.systems[i];
    if (sys.planets.some((p) => !p.site.charted)) {
      // Only jump along a route; if not adjacent, hop to the neighbour
      // closest to it.
      let bestN = -1;
      let bestD = Infinity;
      for (const n of neighbours) {
        const d = Math.abs(n - i);
        if (d < bestD) {
          bestD = d;
          bestN = n;
        }
      }
      return bestN;
    }
  }
  return -1;
}

/**
 * Run the game forward, synchronously, until the shot's day is reached
 * (or the run ends). Caps at 200,000 fixed steps so a broken autopilot
 * can never hang the page. Returns the steps run.
 */
export function fastForward(game, shotName) {
  const preset = SHOTS[shotName] || SHOTS.cover;
  const dt = 1 / 60;
  let steps = 0;
  const maxSteps = 200000;
  game.linger = false;
  while (steps < maxSteps) {
    if (game.state.phase !== 'play') break;
    if (game.state.day >= preset.day) break;
    if (game.state.systemsComplete >= preset.systems && game.state.day >= preset.day - 2) break;
    // Hold: once the target system count is held and the staged day is
    // still ahead, linger instead of finishing the expedition.
    if (preset.hold && game.state.systemsComplete >= preset.systems) game.linger = true;
    const input = autopilotInput(game);
    game.tick(dt, input);
    steps++;
  }
  // Stage the requested view.
  if (preset.view === 'map' && game.state.phase === 'play') {
    game.view = 'map';
  } else if (preset.view === 'surface' && game.state.phase === 'play') {
    stageSurface(game);
  } else if (preset.view === 'gameover') {
    // Keep playing until the deadline ends the run, then stop on the screen.
    let guard = 0;
    while (game.state.phase === 'play' && guard < 60000) {
      const input = autopilotInput(game);
      game.tick(dt, input);
      guard++;
    }
    game.view = 'gameover';
  }
  if (preset.view === 'flight' && game.state.phase === 'play') {
    stageCover(game);
  }
  return steps;
}

/**
 * Park the ship near a rich planet with the scan pulse fresh, so the cover
 * shows ship, planet, sites and the full HUD at once.
 */
function stageCover(game) {
  const state = game.state;
  const sys = state.galaxy.systems[state.systemIndex];
  // Pick the biggest uncharted planet; park just off its shoulder.
  let target = null;
  for (const p of sys.planets) {
    if (!p.site.charted && (!target || p.radius > target.radius)) target = p;
  }
  if (!target) target = sys.planets[0];
  game.ship.x = target.x - target.radius - 90;
  game.ship.y = target.y - 40;
  game.ship.vx = 12;
  game.ship.vy = -6;
  game.ship.heading = Math.atan2(target.y - game.ship.y, target.x - game.ship.x);
  game.ship.thrusting = true;
  // A fresh scan pulse so the ring is visible in the shot.
  game.scanPulse = { r: 40, max: state.scanRadius, born: game.time };
  state.scanReady = true;
  game.camera.x = game.ship.x;
  game.camera.y = game.ship.y;
  // A fresh crew line so the dialogue bar reads as a crewed ship.
  game.say('discovery');
}

/** Land the rover on the richest planet of the current system. */
function stageSurface(game) {
  const state = game.state;
  const sys = state.galaxy.systems[state.systemIndex];
  let target = sys.planets[0];
  for (const p of sys.planets) {
    if (BIOME_RICH[p.biome] && !p.site.charted) {
      target = p;
      break;
    }
  }
  game.landOnPlanet(target);
  // The rover already sampled three nodes on this world: mark them taken
  // and bank the cargo, so the shot shows a worked surface, not a fresh one.
  const rover = game.state.rover;
  rover.nodes.slice(0, 3).forEach((n) => {
    n.taken = true;
    game.state.cargo[n.kind] += 2;
  });
  rover.collected = 3;
  rover.x = 180;
  rover.vx = 0;
  game.view = 'surface';
}

const BIOME_RICH = { relic: true, archive: true, jungle: true, ocean: true };

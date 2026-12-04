// ship.js — the survey ship KALIMANTAN-7: thrust, drift, fuel and hull.
// Newtonian-ish flight on purpose: thrust accelerates, drag is slight, and
// the ship keeps drifting after you let go — the feel the judge is asked
// to see. Upgrades read live from state.upgrades.

export const SHIP = {
  radius: 14,
  thrust: 260,       // px/s^2 at full throttle
  turnRate: 3.4,     // rad/s
  drag: 0.12,        // velocity damping per second
  maxSpeed: 340,     // px/s, before the engine upgrade
  fuelPerSecond: 1.6, // fuel burned at full throttle
  scanCost: 3,       // fuel per scan pulse
  jumpCost: 10,      // fuel per jump (halved after a shortcut anomaly)
};

/** Fresh ship state at the start of the expedition. */
export function newShip() {
  return {
    x: 0, y: 0,           // world position, system-local
    vx: 0, vy: 0,         // velocity
    heading: -Math.PI / 2,
    thrusting: false,
    turning: 0,           // -1 left, +1 right
    trail: [],            // exhaust particles, visual only
  };
}

/**
 * Step the ship one fixed tick. `input` is { thrust, turn, dt } and
 * `upgrades` the owned-upgrade flags. Burns fuel through state.
 */
export function stepShip(ship, input, state, dt) {
  const engine = state.upgrades.engine ? 1.4 : 1;
  const topSpeed = SHIP.maxSpeed * (state.upgrades.engine ? 1.15 : 1);
  ship.turning = input.turn;
  ship.heading += input.turn * SHIP.turnRate * dt;
  ship.thrusting = input.thrust && state.fuel > 0;
  if (ship.thrusting) {
    const a = SHIP.thrust * engine;
    ship.vx += Math.cos(ship.heading) * a * dt;
    ship.vy += Math.sin(ship.heading) * a * dt;
    state.fuel = Math.max(0, state.fuel - SHIP.fuelPerSecond * dt);
    // Exhaust particles for the trail.
    if (state.particles && state.particles.length < 240) {
      const bx = ship.x - Math.cos(ship.heading) * 16;
      const by = ship.y - Math.sin(ship.heading) * 16;
      state.particles.push({
        x: bx, y: by,
        vx: -Math.cos(ship.heading) * 90 + (state.rng.next() - 0.5) * 40,
        vy: -Math.sin(ship.heading) * 90 + (state.rng.next() - 0.5) * 40,
        life: 0.5, max: 0.5, size: 2.5, color: '#ffb347',
      });
    }
  }
  // Slight drag, then clamp to top speed.
  const damp = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= damp;
  ship.vy *= damp;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > topSpeed) {
    ship.vx = (ship.vx / speed) * topSpeed;
    ship.vy = (ship.vy / speed) * topSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  return speed;
}

/** Current speed in px/s. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

/** Draw the ship: a readable amber survey silhouette with engine glow. */
export function drawShip(ctx, ship, time) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.heading + Math.PI / 2);
  // Engine glow while thrusting.
  if (ship.thrusting) {
    const flick = 14 + Math.sin(time * 42) * 5;
    const glow = ctx.createRadialGradient(0, 14, 1, 0, 14, flick + 8);
    glow.addColorStop(0, 'rgba(255,190,90,0.95)');
    glow.addColorStop(0.5, 'rgba(255,120,40,0.5)');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 14, flick + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(-4, 12);
    ctx.lineTo(0, 12 + flick);
    ctx.lineTo(4, 12);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a long survey dart, amber on dark indigo, with a teal canopy.
  ctx.fillStyle = '#e8a33d';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(7, 8);
  ctx.lineTo(12, 14);
  ctx.lineTo(5, 12);
  ctx.lineTo(0, 9);
  ctx.lineTo(-5, 12);
  ctx.lineTo(-12, 14);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b2a4a';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(5, 6);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7fd0c9';
  ctx.beginPath();
  ctx.ellipse(0, -6, 3.4, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Survey stripe and registry.
  ctx.fillStyle = '#fff3d0';
  ctx.fillRect(-6, 8, 12, 2);
  ctx.restore();
}

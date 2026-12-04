// main.js — the game loop and the expedition itself.
// STARFALL CARTOGRAPHER: pilot the survey ship KALIMANTAN-7 through 12 star
// systems, chart 48 planets, find 40 anomalies, trade at 6 stations, and get
// the chart home before the supernova ends day 30.
//
// Structure: Game owns the state machine (title / play / gameover) and the
// three views (flight / map / surface). The systems in src/ own their jobs:
// rng, starMap, ship, planets, resources, discoveries, crew, trade, hud,
// audio, input and the autopilot hook.

import { SplitMix64 } from './rng.js';
import { generateGalaxy, routeNeighbours, SYSTEM_COUNT, PLANETS_PER_SYSTEM, TOTAL_SITES, BIOMES } from './starMap.js';
import { newShip, stepShip, drawShip, SHIP } from './ship.js';
import { drawPlanet, drawSiteMarker, drawStation, shade, hexA } from './planets.js';
import { emptyCargo, cargoValue, RESOURCE_TYPES, RESOURCE_INFO } from './resources.js';
import { dealAnomalies, anomalyLabel, anomalyEffectText } from './discoveries.js';
import { CREW_LINES, crewById } from './crew.js';
import { UPGRADES, stationOffer, sellResource, sellAllCargo, buyFuel, buyUpgrade } from './trade.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import {
  W, H, panel, drawTopBar, drawShipBars, drawCargoPanel, drawLogPanel,
  drawDialogueBar, drawBanner, drawTradePanel, drawStarMap, drawTitleScreen,
  drawGameOverScreen, drawPauseScreen, drawStarfield, STAR_MAP_GEOMETRY,
} from './hud.js';
import { autoParams, autopilotInput, fastForward } from './autopilot-hook.js';

export const DAY_LENGTH = 25; // seconds of flight per expedition day
export const DEADLINE_DAYS = 30;

export class Game {
  constructor(canvas, params) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.params = params || autoParams();
    this.seed = this.params.seed;
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.time = 0;
    this.trauma = 0;
    this.camera = { x: 0, y: 0 };
    this.view = 'flight';
    this.scanPulse = null;
    this.navTarget = null;
    this.last = performance.now();
    this.acc = 0;
    this.initState();
    if (this.params.auto) {
      // The autopilot stages a late, dense state before the first frame,
      // so a screenshot taken right after load already shows the game.
      this.beginExpedition();
      fastForward(this, this.params.shot);
      if (this.params.debug) {
        const s = this.state;
        const charted = s.galaxy.systems.reduce((n, y) => n + y.planets.filter((p) => p.site.charted).length, 0);
        document.title = JSON.stringify({
          phase: s.phase, view: this.view, day: +s.day.toFixed(1),
          system: s.systemIndex + 1, systemsComplete: s.systemsComplete,
          charted, anomalies: s.anomaliesFound, score: s.score,
          credits: s.credits, fuel: +s.fuel.toFixed(1), hull: +s.hull.toFixed(1),
          cargo: s.cargo, upgrades: Object.keys(s.upgrades), log: s.log.length,
          outcome: s.outcome,
        });
      }
      this.render();
    }
  }

  /** Build a fresh expedition from the seed. */
  initState() {
    const rng = new SplitMix64(this.seed);
    const galaxy = generateGalaxy(this.seed);
    const anomalies = dealAnomalies(rng.child('anomalies'), TOTAL_SITES);
    // Attach anomaly ids to their sites.
    for (const [siteId, anomaly] of anomalies) {
      const sys = galaxy.systems[Math.floor(siteId / PLANETS_PER_SYSTEM)];
      sys.planets[siteId % PLANETS_PER_SYSTEM].site.anomalyId = anomaly.id;
    }
    this.state = {
      seed: this.seed,
      rng,
      galaxy,
      anomalies,
      phase: 'title',
      paused: false,
      systemIndex: 0,
      day: 0,
      score: 0,
      credits: 120,
      creditsEarned: 0,
      fuel: 100,
      maxFuel: 100,
      hull: 100,
      maxHull: 100,
      cargo: emptyCargo(),
      upgrades: {},
      log: [],
      dialogue: null,
      dialogueUntil: 0,
      banner: null,
      scanReady: true,
      scanCooldown: 0,
      scanRadius: 260,
      particles: [],
      asteroids: [],
      pirates: [],
      flareTimer: 18,
      flareWarn: 0,
      flareActive: 0,
      systemsComplete: 0,
      anomaliesFound: 0,
      stars: this.makeStars(rng),
      time: 0,
      lastPrices: null,
      offer: null,
      dockedStation: null,
      shortcutJump: false,
      outcome: null,
      revealed: new Set(),
      rover: null,
    };
    this.ship = newShip();
    this.ship.x = 0;
    this.ship.y = -300;
    this.enterSystem(0);
  }

  /** Three parallax star layers, seeded once. */
  makeStars(rng) {
    const layers = [
      { size: 1, alpha: 0.5, points: [] },
      { size: 2, alpha: 0.75, points: [] },
      { size: 3, alpha: 1, points: [] },
    ];
    const counts = [140, 70, 26];
    layers.forEach((layer, li) => {
      const lrng = rng.child(`stars-${li}`);
      for (let i = 0; i < counts[li]; i++) {
        layer.points.push({
          x: lrng.range(0, W),
          y: lrng.range(0, H),
          tw: lrng.range(0.6, 2.2),
          ph: lrng.range(0, Math.PI * 2),
        });
      }
    });
    return layers;
  }

  /** Start the expedition: title -> play, crew speaks, pad starts. */
  beginExpedition() {
    this.state.phase = 'play';
    this.view = 'flight';
    this.audio.ensure();
    this.audio.startPad();
    this.say('start');
    this.addLog('DAY 1', 'KALIMANTAN-7 departs. Twelve systems, thirty days.', 'info');
    this.addLog('BRIEF', 'Scan planets (SPACE), survey sites (E), dock (T), jump (M).', 'info');
  }

  /** (Re)build a system's live hazards when the ship jumps in. */
  enterSystem(index) {
    const state = this.state;
    state.systemIndex = index;
    const sys = state.galaxy.systems[index];
    const rng = state.rng.child(`hazards-${index}`);
    // Planet world positions from their seeded orbits.
    for (const p of sys.planets) {
      p.x = Math.cos(p.angle) * p.orbit;
      p.y = Math.sin(p.angle) * p.orbit * 0.85;
    }
    // Asteroids in a belt ring around the star.
    state.asteroids = [];
    for (let i = 0; i < sys.asteroidCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(300, 720);
      state.asteroids.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r * 0.85,
        vx: rng.range(-14, 14),
        vy: rng.range(-10, 10),
        r: rng.range(7, 20),
        rot: rng.range(0, Math.PI * 2),
        spin: rng.range(-0.4, 0.4),
      });
    }
    // Pirates in nests.
    state.pirates = [];
    if (sys.pirateNest) {
      const n = index >= 9 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        state.pirates.push({
          x: rng.range(-500, 500),
          y: rng.range(-400, 400),
          vx: 0, vy: 0,
          cooldown: 0,
          retreating: 0,
        });
      }
    }
    state.flareTimer = 14 + rng.range(0, 16);
    state.flareWarn = 0;
    state.flareActive = 0;
    this.ship.x = 0;
    this.ship.y = -300;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.ship.heading = -Math.PI / 2;
    this.camera.x = this.ship.x;
    this.camera.y = this.ship.y;
    if (state.phase === 'play') this.say('newSystem');
  }

  // ---------------------------------------------------------------- loop

  start() {
    const loop = (now) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.acc += dt;
      const step = 1 / 60;
      let n = 0;
      while (this.acc >= step && n < 5) {
        this.tick(step, this.buildKeyboardInput());
        this.acc -= step;
        n++;
      }
      if (n === 5) this.acc = 0;
      this.render();
      this.input.endFrame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Build the input object for one tick from the keyboard and mouse. */
  buildKeyboardInput() {
    const k = this.input;
    const input = { thrust: false, turn: 0, scan: false, survey: false, jump: -1, dock: false, land: false };
    if (this.state.phase !== 'play' || this.state.paused) return input;
    if (this.view === 'flight') {
      input.thrust = k.down('ArrowUp', 'w', 'W');
      input.turn = (k.down('ArrowRight', 'd', 'D') ? 1 : 0) - (k.down('ArrowLeft', 'a', 'A') ? 1 : 0);
      input.scan = k.hit(' ');
      input.survey = k.hit('e', 'E');
      input.dock = k.hit('t', 'T');
      input.land = k.hit('l', 'L');
      if (k.hit('m', 'M')) {
        this.view = 'map';
        this.audio.click();
      }
    } else if (this.view === 'surface') {
      if (k.hit('l', 'L') || k.hit('Escape')) this.liftOff();
    } else if (this.view === 'map') {
      if (k.hit('m', 'M') || k.hit('Escape')) {
        this.view = 'flight';
        this.audio.click();
      }
      if (k.click()) this.mapClick();
    }
    return input;
  }

  /** One fixed simulation step. `input` is the autopilot or keyboard shape. */
  tick(dt, input) {
    const state = this.state;
    this.time += dt;
    state.time = this.time;
    if (state.phase === 'title') {
      if (this.input.hit('Enter') || this.input.click()) this.beginExpedition();
      this.updateParticles(dt);
      return;
    }
    if (state.phase === 'gameover') {
      if (this.input.hit('Enter')) {
        this.initState();
        this.beginExpedition();
      }
      this.updateParticles(dt);
      return;
    }
    // Pause toggles outside the sim.
    if (this.input.hit('Escape') && this.view !== 'surface' && !state.dockedStation) {
      state.paused = !state.paused;
      this.audio.click();
    }
    if (state.paused) return;
    // Trade panel input, while the sim holds still.
    if (state.dockedStation) {
      this.tradeKeys();
      return;
    }
    // The day clock never stops: the supernova is the deadline.
    state.day += dt / DAY_LENGTH;
    if (state.day >= DEADLINE_DAYS) {
      this.gameOver(state.systemsComplete >= SYSTEM_COUNT ? 'complete' : 'supernova');
      return;
    }
    if (Math.floor(state.day) === 29 && !state.lastDaySaid) {
      state.lastDaySaid = true;
      this.say('lastDay');
      this.addLog('DAY 30', 'Last day. Whatever we have charted is what we bring home.', 'warn');
    }
    if (this.view === 'surface') {
      this.tickSurface(dt);
      return;
    }
    if (this.view === 'map') return; // map is a planning pause; the clock runs on

    // --- flight sim ---
    stepShip(this.ship, input, state, dt);
    state.scanCooldown = Math.max(0, state.scanCooldown - dt);
    state.scanReady = state.scanCooldown <= 0;
    if (input.scan && state.scanReady) this.fireScan();
    if (input.survey) this.trySurvey();
    if (input.dock) this.tryDock();
    if (input.land) this.tryLand();
    if (input.jump >= 0) this.tryJump(input.jump);
    this.updateHazards(dt);
    this.updateParticles(dt);
    this.updateScanPulse(dt);
    this.updateCamera(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    if (this.time > state.dialogueUntil) state.dialogue = null;
    if (state.banner && this.time - state.banner.born > 3.4) state.banner = null;
    // Mouse nav target: click a planet to mark it.
    if (this.input.click()) this.flightClick();
    if (state.fuel <= 0 && !state.fuelWarned) {
      state.fuelWarned = true;
      this.say('lowFuel');
      this.addLog('FUEL', 'Tanks dry. Find a station or a fuel cache.', 'warn');
    }
    if (state.fuel > 25) state.fuelWarned = false;
    if (state.fuel < 25 && state.fuel > 0 && !state.lowFuelSaid) {
      state.lowFuelSaid = true;
      this.say('lowFuel');
    }
    if (state.fuel > 40) state.lowFuelSaid = false;
  }

  // ------------------------------------------------------------- scanning

  /** Fire the scan pulse: reveal sites inside the radius, spend fuel. */
  fireScan() {
    const state = this.state;
    if (state.fuel < SHIP.scanCost) return;
    state.fuel -= SHIP.scanCost;
    state.scanCooldown = 2.5;
    state.scanReady = false;
    const radius = state.upgrades.scanner ? state.scanRadius * 1.7 : state.scanRadius;
    this.scanPulse = { r: 30, max: radius, born: this.time };
    this.audio.scan();
    const sys = state.galaxy.systems[state.systemIndex];
    let found = 0;
    for (const p of sys.planets) {
      const d = Math.hypot(p.x - this.ship.x, p.y - this.ship.y);
      if (d < radius + p.radius && !state.revealed.has(p.site.id)) {
        state.revealed.add(p.site.id);
        found++;
      }
    }
    if (found > 0) {
      this.addLog('SCAN', `${found} site${found > 1 ? 's' : ''} revealed in ${sys.name}.`, 'info');
    }
  }

  /** Try to survey the nearest planet in range. */
  trySurvey() {
    const state = this.state;
    const sys = state.galaxy.systems[state.systemIndex];
    let best = null;
    let bestD = Infinity;
    for (const p of sys.planets) {
      const d = Math.hypot(p.x - this.ship.x, p.y - this.ship.y);
      if (d < p.radius + 34 && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return;
    if (best.site.charted) {
      this.addLog('SURVEY', `${best.name} already charted. The log holds it.`, 'info');
      return;
    }
    this.chartSite(best);
  }

  /** Chart one site: resources, score, maybe an anomaly, a log entry. */
  chartSite(planet) {
    const state = this.state;
    const site = planet.site;
    site.charted = true;
    const yieldN = site.yield + (state.upgrades.drill ? 1 : 0);
    state.cargo[site.resource] += yieldN;
    state.score += 100;
    this.audio.collect();
    this.burst(planet.x, planet.y, RESOURCE_INFO[site.resource].color, 18);
    const anomaly = state.anomalies.get(site.id);
    let line = `${planet.name} surveyed: +${yieldN} ${RESOURCE_INFO[site.resource].label}, +100 score.`;
    if (anomaly) {
      state.anomaliesFound++;
      state.score += anomaly.bonus;
      line += ` ANOMALY ${anomaly.id + 1}/40: ${anomaly.text}${anomalyEffectText(anomaly.effect)}`;
      this.applyAnomalyEffect(anomaly);
      this.showBanner(`ANOMALY ${anomaly.id + 1}/40 — ${anomalyLabel(anomaly.kind)}`, anomaly.text, '#b48ce8');
      this.audio.discovery();
      this.say('discovery');
      this.addLog('ANOMALY', line, 'anomaly');
    } else {
      this.addLog('SURVEY', line, 'info');
    }
    const sys = state.galaxy.systems[state.systemIndex];
    if (sys.planets.every((p) => p.site.charted)) {
      state.systemsComplete++;
      state.score += 500;
      this.showBanner(`SYSTEM ${sys.name} CHARTED`, 'All four sites logged. +500 score.', '#7fd08a');
      this.addLog('SYSTEM', `${sys.name} complete: 4/4 sites. +500 score. Systems ${state.systemsComplete}/12.`, 'info');
      if (state.systemsComplete >= SYSTEM_COUNT) this.gameOver('complete');
    }
  }

  /** Apply an anomaly's gameplay effect. */
  applyAnomalyEffect(anomaly) {
    const state = this.state;
    if (anomaly.effect === 'fuel') state.fuel = Math.min(state.maxFuel, state.fuel + 30);
    else if (anomaly.effect === 'relics') state.cargo.relics += 3;
    else if (anomaly.effect === 'bio') state.cargo.bio += 3;
    else if (anomaly.effect === 'data') state.cargo.data += 3;
    else if (anomaly.effect === 'route') state.shortcutJump = true;
    else if (anomaly.effect === 'hazard') {
      const sys = state.galaxy.systems[state.systemIndex];
      for (const p of sys.planets) state.revealed.add(p.site.id);
    }
  }

  // -------------------------------------------------------------- hazards

  updateHazards(dt) {
    const state = this.state;
    const sys = state.galaxy.systems[state.systemIndex];
    // Asteroids drift and hurt on contact.
    for (const a of state.asteroids) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.spin * dt;
      const d = Math.hypot(a.x - this.ship.x, a.y - this.ship.y);
      if (d < a.r + SHIP.radius) {
        this.damageShip(state.upgrades.shield ? 3 : 6, 'asteroid');
        // Bounce the rock away so it cannot hit twice in one pass.
        const push = Math.atan2(this.ship.y - a.y, this.ship.x - a.x);
        a.x -= Math.cos(push) * 30;
        a.y -= Math.sin(push) * 30;
        this.ship.vx += Math.cos(push) * 60;
        this.ship.vy += Math.sin(push) * 60;
      }
    }
    // Pirates chase inside 500, hit once, then retreat.
    for (const p of state.pirates) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.retreating = Math.max(0, p.retreating - dt);
      const d = Math.hypot(p.x - this.ship.x, p.y - this.ship.y);
      if (p.retreating > 0) {
        const away = Math.atan2(p.y - this.ship.y, p.x - this.ship.x);
        p.x += Math.cos(away) * 170 * dt;
        p.y += Math.sin(away) * 170 * dt;
      } else if (d < 500) {
        const toward = Math.atan2(this.ship.y - p.y, this.ship.x - p.x);
        p.x += Math.cos(toward) * 135 * dt;
        p.y += Math.sin(toward) * 135 * dt;
        if (d < 30 && p.cooldown <= 0) {
          this.damageShip(state.upgrades.shield ? 4 : 8, 'pirate');
          p.cooldown = 8;
          p.retreating = 6;
          this.say('pirate');
          this.addLog('PIRATE', 'Raider clipped the hull. They broke off — for now.', 'warn');
        }
      }
    }
    // Solar flares: a warning, then the burn.
    if (state.flareActive > 0) {
      state.flareActive -= dt;
      state.hull -= (state.upgrades.shield ? 0.75 : 1.5) * dt;
      if (state.hull <= 0) {
        this.gameOver('lost');
        return;
      }
    } else if (state.flareWarn > 0) {
      state.flareWarn -= dt;
      if (state.flareWarn <= 0) {
        state.flareActive = 5;
        this.audio.alarm();
        this.addLog('FLARE', 'Solar flare! Hull taking damage — shield helps.', 'warn');
      }
    } else {
      state.flareTimer -= dt;
      if (state.flareTimer <= 0) {
        if (state.rng.chance(sys.flareRisk)) {
          state.flareWarn = 3;
          this.say('flare');
          this.showBanner('SOLAR FLARE INBOUND', 'Brace — the star is about to bite.', '#ff6b5e');
        }
        state.flareTimer = 16 + state.rng.range(0, 18);
      }
    }
  }

  /** Damage the hull, with shake, sound and a possible game over.
   *  Hits inside 0.8 s of the last one are ignored, so one rock cannot
   *  chew the hull in a single pass. */
  damageShip(amount, kind) {
    const state = this.state;
    if (this.time - (state.lastDamageAt || -10) < 0.8) return;
    state.lastDamageAt = this.time;
    state.hull -= amount;
    this.trauma = Math.min(1, this.trauma + 0.45);
    this.audio.thud();
    this.burst(this.ship.x, this.ship.y, '#ff6b5e', 10);
    if (state.hull <= 0) {
      state.hull = 0;
      this.gameOver('lost');
    }
  }

  // -------------------------------------------------------------- trading

  /** Try to dock at the system's station when in range. */
  tryDock() {
    const state = this.state;
    const sys = state.galaxy.systems[state.systemIndex];
    if (!sys.station) {
      this.addLog('DOCK', 'No station in this system. The nearest dock is on the map.', 'info');
      return;
    }
    const d = Math.hypot(sys.station.ox - this.ship.x, sys.station.oy - this.ship.y);
    if (d > 80) {
      this.addLog('DOCK', `${sys.station.name} is ${Math.round(d)} units off. Fly closer.`, 'info');
      return;
    }
    state.dockedStation = sys.station;
    state.offer = stationOffer(sys.station.index * 7919 + this.seed);
    state.lastPrices = state.offer.prices;
    this.say('trade');
    this.audio.click();
    if (this.params.auto) this.autoTrade();
  }

  /** The autopilot's dock routine: sell most of the hold, fuel up, buy upgrades.
   *  Dr. Lestari keeps 3 units of ore, ice, gas and bio as archive samples,
   *  and 10 relics and 10 data cores — the expedition's proof is its best
   *  finds, but the surplus pays for fuel. Fuel is bought with what is left
   *  after holding back the price of the cheapest unfitted upgrade, so the
   *  ship actually gets its shield. */
  autoTrade() {
    const state = this.state;
    const keep = { ore: 3, ice: 3, gas: 3, bio: 3, relics: 10, data: 10 };
    for (const t of RESOURCE_TYPES) {
      if (state.cargo[t] > keep[t]) {
        const sell = state.cargo[t] - keep[t];
        const earned = sell * state.offer.prices[t];
        state.cargo[t] = keep[t];
        state.credits += earned;
        state.creditsEarned += earned;
      }
    }
    const nextUp = UPGRADES.filter((u) => !state.upgrades[u.id]).sort((a, b) => a.cost - b.cost)[0];
    const held = Math.min(nextUp ? nextUp.cost : 0, state.credits);
    state.credits -= held;
    buyFuel(state, state.offer);
    state.credits += held;
    const order = ['shield', 'tank', 'engine', 'scanner', 'drill'];
    for (const id of order) {
      if (buyUpgrade(state, id)) {
        this.addLog('UPGRADE', `${UPGRADES.find((u) => u.id === id).name} fitted.`, 'info');
      }
    }
    state.dockedStation = null;
    state.offer = null;
  }

  /** Keyboard handling while the trade panel is open. */
  tradeKeys() {
    const k = this.input;
    const state = this.state;
    if (k.hit('Escape') || k.hit('t', 'T')) {
      state.dockedStation = null;
      state.offer = null;
      this.audio.click();
      return;
    }
    const sellKeys = { 1: 'ore', 2: 'ice', 3: 'gas', 4: 'relics', 5: 'bio', 6: 'data' };
    for (const [key, type] of Object.entries(sellKeys)) {
      if (k.hit(key)) {
        const earned = sellResource(state.cargo, state.offer.prices, type);
        if (earned > 0) {
          state.credits += earned;
          state.creditsEarned += earned;
          this.audio.collect();
          this.addLog('TRADE', `Sold ${RESOURCE_INFO[type].label} for ${earned} cr.`, 'info');
        }
      }
    }
    if (k.hit('0')) {
      const earned = sellAllCargo(state.cargo, state.offer.prices);
      state.credits += earned;
      state.creditsEarned += earned;
      if (earned > 0) this.addLog('TRADE', `Sold the whole hold for ${earned} cr.`, 'info');
      this.audio.collect();
    }
    if (k.hit('f', 'F')) {
      const { bought, cost } = buyFuel(state, state.offer);
      if (bought > 0) {
        this.addLog('TRADE', `Bought ${bought} fuel for ${cost} cr.`, 'info');
        this.audio.collect();
      }
    }
    const upKeys = { q: 'engine', w: 'tank', e: 'scanner', r: 'drill', t: 'shield' };
    for (const [key, id] of Object.entries(upKeys)) {
      if (k.hit(key)) {
        if (buyUpgrade(state, id)) {
          this.say('upgrade');
          this.addLog('UPGRADE', `${UPGRADES.find((u) => u.id === id).name} fitted.`, 'info');
          this.audio.discovery();
        }
      }
    }
  }

  // -------------------------------------------------------------- jumping

  /** Jump to a connected system (from the map or the autopilot). */
  tryJump(target) {
    const state = this.state;
    if (!routeNeighbours(state.galaxy, state.systemIndex).includes(target)) return;
    const cost = state.shortcutJump ? 6 : SHIP.jumpCost;
    if (state.fuel < cost) {
      this.addLog('JUMP', `Jump needs ${cost} fuel — only ${Math.floor(state.fuel)} left.`, 'warn');
      return;
    }
    state.fuel -= cost;
    if (state.shortcutJump) {
      state.shortcutJump = false;
      this.addLog('JUMP', 'Shortcut eddy spent — the jump cost half.', 'info');
    }
    this.audio.jump();
    this.burst(this.ship.x, this.ship.y, '#8ec9ff', 24);
    this.enterSystem(target);
    this.view = 'flight';
    const sys = state.galaxy.systems[target];
    this.addLog('JUMP', `Arrived ${sys.name}, system ${target + 1}/12. ${sys.planets.length} worlds to chart.`, 'info');
  }

  /** Click on the star map: jump to a connected system. */
  mapClick() {
    const state = this.state;
    const mx = this.input.mouse.clickX;
    const my = this.input.mouse.clickY;
    const cx = STAR_MAP_GEOMETRY.cx;
    const cy = STAR_MAP_GEOMETRY.cy;
    const scale = STAR_MAP_GEOMETRY.scale;
    for (const sys of state.galaxy.systems) {
      const sx = cx + sys.x * scale;
      const sy = cy + sys.y * scale;
      if (Math.hypot(mx - sx, my - sy) < 22) {
        if (sys.index === state.systemIndex) return;
        this.tryJump(sys.index);
        return;
      }
    }
  }

  /** Click in flight: mark a planet as the nav target. */
  flightClick() {
    const state = this.state;
    const wx = this.camera.x + (this.input.mouse.clickX - W / 2);
    const wy = this.camera.y + (this.input.mouse.clickY - H / 2);
    const sys = state.galaxy.systems[state.systemIndex];
    for (const p of sys.planets) {
      if (Math.hypot(wx - p.x, wy - p.y) < p.radius + 20) {
        this.navTarget = { x: p.x, y: p.y, name: p.name };
        this.audio.click();
        return;
      }
    }
    this.navTarget = { x: wx, y: wy, name: null };
  }

  // -------------------------------------------------------------- surface

  /** Try to land the rover on the nearest planet in range. */
  tryLand() {
    const state = this.state;
    const sys = state.galaxy.systems[state.systemIndex];
    let best = null;
    let bestD = Infinity;
    for (const p of sys.planets) {
      const d = Math.hypot(p.x - this.ship.x, p.y - this.ship.y);
      if (d < p.radius + 34 && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) this.landOnPlanet(best);
  }

  /** Enter the surface view on one planet: rover, nodes, terrain. */
  landOnPlanet(planet) {
    const state = this.state;
    const rng = state.rng.child(`surface-${planet.site.id}`);
    const nodes = [];
    for (let i = 0; i < 5; i++) {
      nodes.push({
        x: rng.range(80, W - 80),
        kind: planet.site.resource,
        taken: false,
      });
    }
    state.rover = {
      planet,
      x: W / 2,
      vx: 0,
      nodes,
      collected: 0,
      terrainSeed: planet.site.id * 97 + 13,
    };
    this.view = 'surface';
    this.say('surface');
    this.addLog('SURFACE', `Rover down on ${planet.name}. Five nodes to sample.`, 'info');
    this.audio.click();
  }

  /** Lift off back to orbit. */
  liftOff() {
    this.state.rover = null;
    this.view = 'flight';
    this.audio.jump();
  }

  /** Rover driving and node collection, one tick. */
  tickSurface(dt) {
    const state = this.state;
    const rover = state.rover;
    if (!rover) {
      this.view = 'flight';
      return;
    }
    const k = this.input;
    const left = k.down('ArrowLeft', 'a', 'A');
    const right = k.down('ArrowRight', 'd', 'D');
    if (left) rover.vx -= 260 * dt;
    if (right) rover.vx += 260 * dt;
    rover.vx *= Math.max(0, 1 - 2.4 * dt);
    rover.vx = Math.max(-220, Math.min(220, rover.vx));
    rover.x += rover.vx * dt;
    rover.x = Math.max(40, Math.min(W - 40, rover.x));
    const y = this.surfaceY(rover.x, rover.terrainSeed);
    void y;
    if (k.hit('e', 'E')) {
      for (const node of rover.nodes) {
        if (!node.taken && Math.abs(node.x - rover.x) < 46) {
          node.taken = true;
          rover.collected++;
          state.cargo[node.kind] += 2;
          state.score += 25;
          this.audio.collect();
          this.addLog('ROVER', `Sampled ${RESOURCE_INFO[node.kind].label} node. +2 cargo, +25 score.`, 'info');
        }
      }
    }
    if (this.input.hit('m', 'M')) this.liftOff();
  }

  /** Terrain height at screen x for a surface seed (layered sines). */
  surfaceY(x, seed) {
    const base = H - 190;
    return (
      base +
      Math.sin(x * 0.006 + seed) * 26 +
      Math.sin(x * 0.013 + seed * 1.7) * 14 +
      Math.sin(x * 0.031 + seed * 0.6) * 6
    );
  }

  // -------------------------------------------------------------- helpers

  /** Camera follows the ship, smoothed, with trauma shake. */
  updateCamera(dt) {
    const t = 1 - Math.pow(0.001, dt);
    this.camera.x += (this.ship.x - this.camera.x) * t;
    this.camera.y += (this.ship.y - this.camera.y) * t;
  }

  /** Expand and fade the scan pulse ring. */
  updateScanPulse(dt) {
    if (!this.scanPulse) return;
    this.scanPulse.r += 520 * dt;
    if (this.scanPulse.r >= this.scanPulse.max) this.scanPulse = null;
  }

  /** Step particles; dead ones leave the array. */
  updateParticles(dt) {
    const ps = this.state.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) {
        ps.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.98;
      p.vy *= 0.98;
    }
  }

  /** A burst of particles at a world point. */
  burst(x, y, color, n) {
    const state = this.state;
    for (let i = 0; i < n; i++) {
      if (state.particles.length >= 240) break;
      const a = state.rng.range(0, Math.PI * 2);
      const sp = state.rng.range(40, 180);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.7,
        max: 0.7,
        size: 2 + state.rng.range(0, 2.5),
        color,
      });
    }
  }

  /** Add a line to the expedition log (kept to the last 40). */
  addLog(tag, text, kind) {
    const state = this.state;
    state.log.push({ tag, text, kind: kind || 'info' });
    if (state.log.length > 40) state.log.shift();
  }

  /** One crew line, by event key, shown for a few seconds. */
  say(event) {
    const lines = CREW_LINES[event];
    if (!lines) return;
    const line = lines[this.state.rng.int(0, lines.length - 1)];
    this.state.dialogue = line;
    this.state.dialogueUntil = this.time + 6;
    this.addLog(crewById(line.who).name.toUpperCase(), line.text, 'crew');
  }

  /** A centre-screen banner. */
  showBanner(title, sub, color) {
    this.state.banner = { title, sub, color: color || '#ffb347', born: this.time };
  }

  /** End the run: complete, supernova, or lost. */
  gameOver(outcome) {
    const state = this.state;
    if (state.phase === 'gameover') return; // the first ending stands
    state.phase = 'gameover';
    state.outcome = outcome;
    this.view = 'gameover';
    if (outcome === 'complete') {
      state.score += 1000;
      this.addLog('MISSION', 'Chart complete. +1000 score. The supernova can have the sky.', 'info');
      this.say('complete');
    } else if (outcome === 'lost') {
      this.addLog('MISSION', 'Hull lost. The chart we made is what survives.', 'warn');
    } else {
      this.addLog('MISSION', 'Day 30. The supernova arrived on schedule.', 'warn');
    }
    this.audio.alarm();
  }

  // -------------------------------------------------------------- render

  render() {
    const ctx = this.ctx;
    const state = this.state;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    if (state.phase === 'title') {
      drawTitleScreen(ctx, state, this.time);
      ctx.restore();
      return;
    }
    if (state.phase === 'gameover') {
      drawGameOverScreen(ctx, state);
      ctx.restore();
      return;
    }
    if (this.view === 'map') {
      drawStarMap(ctx, state);
      drawTopBar(ctx, state);
      ctx.restore();
      return;
    }
    if (this.view === 'surface') {
      this.renderSurface(ctx, state);
      ctx.restore();
      return;
    }
    this.renderFlight(ctx, state);
    if (state.dockedStation) drawTradePanel(ctx, state);
    if (state.paused) drawPauseScreen(ctx);
    ctx.restore();
  }

  /** The flight view: starfield, sun, planets, hazards, ship, HUD. */
  renderFlight(ctx, state) {
    // Backdrop.
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#070d24');
    bg.addColorStop(0.6, '#050914');
    bg.addColorStop(1, '#03060f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const sys = state.galaxy.systems[state.systemIndex];
    const shake = this.trauma * this.trauma;
    const shx = shake * 10 * Math.sin(this.time * 47);
    const shy = shake * 10 * Math.sin(this.time * 39 + 2);
    // Camera transform: world -> screen.
    const camX = this.camera.x + shx;
    const camY = this.camera.y + shy;
    ctx.save();
    ctx.translate(W / 2 - camX, H / 2 - camY);
    // Parallax starfield in world space (screen-space stars, shifted).
    this.renderStarsWorld(ctx, camX, camY);
    // The system's star.
    this.renderSun(ctx, sys);
    // Orbit rings.
    ctx.strokeStyle = 'rgba(142,201,255,0.10)';
    ctx.lineWidth = 1;
    for (const p of sys.planets) {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.orbit, p.orbit * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Station.
    if (sys.station) drawStation(ctx, sys.station.ox, sys.station.oy, this.time, sys.station.name);
    // Planets + site markers.
    for (const p of sys.planets) {
      drawPlanet(ctx, p, p.x, p.y, p.radius, this.time);
      if (state.revealed.has(p.site.id) || p.site.charted) {
        drawSiteMarker(ctx, p.x, p.y - p.radius - 18, p.site, RESOURCE_INFO[p.site.resource].color, this.time, state.revealed.has(p.site.id));
      }
      // Planet name label.
      ctx.fillStyle = 'rgba(232,236,255,0.75)';
      ctx.font = '11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y + p.radius + 16);
      ctx.fillStyle = 'rgba(154,163,199,0.8)';
      ctx.fillText(BIOMES[p.biome].label, p.x, p.y + p.radius + 30);
    }
    // Asteroids.
    for (const a of state.asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.fillStyle = '#8a7a63';
      ctx.beginPath();
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2;
        const rr = a.r * (0.75 + ((i * 37) % 10) / 28);
        if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(-a.r * 0.25, -a.r * 0.3, a.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Pirates.
    for (const p of state.pirates) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(this.ship.y - p.y, this.ship.x - p.x) + Math.PI / 2);
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(9, 10);
      ctx.lineTo(0, 5);
      ctx.lineTo(-9, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ff6b5e';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PIRATE', p.x, p.y - 20);
    }
    // Scan pulse ring.
    if (this.scanPulse) {
      const frac = this.scanPulse.r / this.scanPulse.max;
      ctx.strokeStyle = `rgba(127,208,201,${0.8 * (1 - frac)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.ship.x, this.ship.y, this.scanPulse.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Nav target line.
    if (this.navTarget) {
      ctx.strokeStyle = 'rgba(255,179,71,0.5)';
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(this.ship.x, this.ship.y);
      ctx.lineTo(this.navTarget.x, this.navTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffb347';
      ctx.beginPath();
      ctx.arc(this.navTarget.x, this.navTarget.y, 10, 0, Math.PI * 2);
      ctx.stroke();
      if (this.navTarget.name) {
        ctx.fillStyle = '#ffb347';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this.navTarget.name, this.navTarget.x, this.navTarget.y - 16);
      }
    }
    // Particles (exhaust + bursts).
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // The ship.
    drawShip(ctx, this.ship, this.time);
    // Flare wash.
    if (state.flareWarn > 0 || state.flareActive > 0) {
      const pulse = state.flareActive > 0 ? 0.22 : 0.08 + 0.06 * Math.sin(this.time * 10);
      ctx.fillStyle = `rgba(255,110,60,${pulse})`;
      ctx.fillRect(camX - W / 2, camY - H / 2, W, H);
      ctx.fillStyle = '#ffb347';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(state.flareActive > 0 ? '!! SOLAR FLARE — HULL TAKING DAMAGE !!' : '!! SOLAR FLARE INBOUND !!', camX, camY - H / 2 + 120);
    }
    ctx.restore();
    // HUD, screen space.
    drawTopBar(ctx, state);
    drawShipBars(ctx, state);
    drawCargoPanel(ctx, state);
    drawLogPanel(ctx, state);
    drawDialogueBar(ctx, state);
    drawBanner(ctx, state.banner, this.time);
  }

  /** The sun: a glowing disc with a seeded corona flicker. */
  renderSun(ctx, sys) {
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 150);
    glow.addColorStop(0, 'rgba(255,220,140,0.95)');
    glow.addColorStop(0.25, 'rgba(255,170,80,0.45)');
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${sys.name} ${sys.starClass}`, 0, 58);
  }

  /** Screen-space stars, parallaxed by the camera. */
  renderStarsWorld(ctx, camX, camY) {
    const layers = this.state.stars;
    layers.forEach((layer, li) => {
      const par = 0.12 * (li + 1);
      for (const s of layer.points) {
        const x = (((s.x - camX * par) % W) + W) % W;
        const y = (((s.y - camY * par) % H) + H) % H;
        const tw = 0.5 + 0.5 * Math.sin(this.time * s.tw + s.ph);
        ctx.fillStyle = `rgba(232,236,255,${(0.25 + 0.55 * tw) * layer.alpha})`;
        ctx.fillRect(x + camX - W / 2, y + camY - H / 2, layer.size, layer.size);
      }
    });
  }

  /** The surface view: rover on procedurally drawn terrain. */
  renderSurface(ctx, state) {
    const rover = state.rover;
    const biome = BIOMES[rover.planet.biome];
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, shade(biome.sky, 18));
    sky.addColorStop(0.7, biome.sky);
    sky.addColorStop(1, '#050914');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    drawStarfield(ctx, state, this.time);
    // The system's star low on the horizon.
    ctx.fillStyle = 'rgba(255,220,140,0.9)';
    ctx.beginPath();
    ctx.arc(1080, 150, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,170,80,0.3)';
    ctx.beginPath();
    ctx.arc(1080, 150, 60, 0, Math.PI * 2);
    ctx.fill();
    // Terrain: two layered sine ridges.
    ctx.fillStyle = shade(biome.color, -45);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, this.surfaceY(x, rover.terrainSeed) + 46);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade(biome.color, -18);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, this.surfaceY(x, rover.terrainSeed));
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // Craters.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 6; i++) {
      const cx = 120 + i * 200 + ((rover.terrainSeed * (i + 3)) % 60);
      const cy = this.surfaceY(cx, rover.terrainSeed) + 8;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Resource nodes: glowing crystals.
    for (const node of rover.nodes) {
      if (node.taken) continue;
      const ny = this.surfaceY(node.x, rover.terrainSeed);
      const pulse = 0.6 + 0.4 * Math.sin(this.time * 3 + node.x);
      ctx.fillStyle = hexA(RESOURCE_INFO[node.kind].color, pulse);
      ctx.beginPath();
      ctx.moveTo(node.x, ny - 26);
      ctx.lineTo(node.x + 9, ny - 6);
      ctx.lineTo(node.x - 9, ny - 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8ecff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(RESOURCE_INFO[node.kind].label, node.x, ny - 32);
    }
    // Site flag on the surveyed spot.
    const flagX = W - 180;
    const flagY = this.surfaceY(flagX, rover.terrainSeed);
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(flagX, flagY);
    ctx.lineTo(flagX, flagY - 44);
    ctx.stroke();
    ctx.fillStyle = rover.planet.site.charted ? '#7fd08a' : '#ffb347';
    ctx.beginPath();
    ctx.moveTo(flagX, flagY - 44);
    ctx.lineTo(flagX + 30, flagY - 36);
    ctx.lineTo(flagX, flagY - 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8ecff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(rover.planet.site.name, flagX + 6, flagY - 52);
    // The rover.
    const ry = this.surfaceY(rover.x, rover.terrainSeed);
    ctx.save();
    ctx.translate(rover.x, ry);
    ctx.fillStyle = '#e8a33d';
    ctx.beginPath();
    ctx.roundRect(-26, -22, 52, 16, 5);
    ctx.fill();
    ctx.fillStyle = '#1b2a4a';
    ctx.beginPath();
    ctx.roundRect(-14, -34, 26, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#7fd0c9';
    ctx.beginPath();
    ctx.roundRect(-10, -32, 18, 9, 3);
    ctx.fill();
    ctx.fillStyle = '#0c1226';
    for (const wx of [-18, 0, 18]) {
      ctx.beginPath();
      ctx.arc(wx, -2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a4668';
      ctx.beginPath();
      ctx.arc(wx, -2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c1226';
    }
    ctx.restore();
    // Surface HUD.
    drawTopBar(ctx, state);
    panel(ctx, 12, 56, 420, 86, `SURFACE — ${rover.planet.name} · ${BIOMES[rover.planet.biome].label}`);
    ctx.fillStyle = '#9aa3c7';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ARROWS drive the rover · E sample a node · L lift off', 24, 92);
    ctx.fillStyle = '#e8ecff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`NODES SAMPLED ${rover.collected}/5   ·   SITE ${rover.planet.site.charted ? 'CHARTED ✓' : 'UNCHARTED — survey from orbit (E)'}`, 24, 116);
    ctx.fillText(`RESOURCE HERE: ${RESOURCE_INFO[rover.planet.site.resource].label} · YIELD ${rover.planet.site.yield}`, 24, 134);
    drawLogPanel(ctx, state);
    drawDialogueBar(ctx, state);
    drawBanner(ctx, state.banner, this.time);
  }
}

// ------------------------------------------------------------ boot

const canvas = document.getElementById('game');
const game = new Game(canvas);
window.__starfall = game;
if (!game.params.auto) game.start();

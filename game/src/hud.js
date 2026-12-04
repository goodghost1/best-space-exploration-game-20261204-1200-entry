// hud.js — every panel the player reads: the top bar (score, system, clock),
// the credits corner, the cargo panel, the expedition log, the crew dialogue
// bar, discovery banners, the trade panel, the star map, and the title and
// game-over screens. One palette throughout: deep-space indigo + amber.
//
// The four required elements live here and are drawn on every gameplay
// frame: SCORE at the top, CREDITS in a corner, the SYSTEM (sector) number,
// and the game-over screen with the final score.

import { RESOURCE_TYPES, RESOURCE_INFO, cargoValue } from './resources.js';
import { UPGRADES } from './trade.js';
import { crewById } from './crew.js';
import { BIOMES } from './starMap.js';
import { hexA } from './planets.js';

export const W = 1280;
export const H = 800;
const AMBER = '#ffb347';
const AMBER_DIM = '#c98a3d';
const INK = '#e8ecff';
const INK_DIM = '#9aa3c7';
const PANEL = 'rgba(10,16,38,0.86)';
const PANEL_LINE = 'rgba(255,179,71,0.55)';

/** Panel helper: rounded rect with an amber hairline. */
export function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  if (title) {
    ctx.fillStyle = AMBER;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 10, y + 16);
    ctx.strokeStyle = 'rgba(255,179,71,0.25)';
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 22);
    ctx.lineTo(x + w - 10, y + 22);
    ctx.stroke();
  }
}

/** The top bar: SCORE left, SYSTEM + DAY centre, CREDITS + HULL right. */
export function drawTopBar(ctx, state) {
  ctx.fillStyle = 'rgba(5,9,20,0.92)';
  ctx.fillRect(0, 0, W, 46);
  ctx.strokeStyle = PANEL_LINE;
  ctx.beginPath();
  ctx.moveTo(0, 46);
  ctx.lineTo(W, 46);
  ctx.stroke();

  // SCORE — top left, biggest number on the screen.
  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px monospace';
  ctx.fillText('SCORE', 12, 18);
  ctx.fillStyle = INK;
  ctx.font = 'bold 22px monospace';
  ctx.fillText(String(state.score).padStart(6, '0'), 12, 40);

  // System / sector + day clock — top centre.
  const sys = state.galaxy.systems[state.systemIndex];
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`SYSTEM ${state.systemIndex + 1}/12 — ${sys.name} · SECTOR ${sys.act + 1}/4 ${['VERDANT REACH', 'EMBER BELT', 'FROST EXPANSE', 'EVENTIDE DEEP'][sys.act]}`, W / 2, 20);
  const dayFrac = state.day / 30;
  ctx.fillStyle = dayFrac > 0.8 ? '#ff6b5e' : AMBER;
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`DAY ${Math.min(30, Math.floor(state.day) + 1)}/30  ·  SUPERNOVA IN ${Math.max(0, 30 - Math.floor(state.day))} DAYS`, W / 2, 40);

  // CREDITS + HULL — top right corner.
  ctx.textAlign = 'right';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px monospace';
  ctx.fillText('CREDITS', W - 12, 18);
  ctx.fillStyle = INK;
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`${state.credits} cr`, W - 12, 40);
  // Hull pips under the credits.
  const pips = 5;
  for (let i = 0; i < pips; i++) {
    const lit = state.hull > (i / pips) * state.maxHull;
    ctx.fillStyle = lit ? (state.hull < state.maxHull * 0.35 ? '#ff6b5e' : '#7fd08a') : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(W - 14 - i * 18, 40 + 14, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Fuel and hull bars, just under the top bar. */
export function drawShipBars(ctx, state) {
  const bw = 260;
  const x = 12;
  const y = 56;
  bar(ctx, x, y, bw, 12, state.fuel / state.maxFuel, '#ffb347', `FUEL ${Math.floor(state.fuel)}/${state.maxFuel}`);
  bar(ctx, x, y + 20, bw, 12, state.hull / state.maxHull, '#7fd08a', `HULL ${Math.floor(state.hull)}/${state.maxHull}`);
  // Scan cooldown + jump readiness, right of the bars.
  ctx.textAlign = 'left';
  ctx.fillStyle = state.scanReady ? '#7fd0c9' : INK_DIM;
  ctx.font = 'bold 12px monospace';
  ctx.fillText(state.scanReady ? '[SPACE] SCAN READY' : '[SPACE] SCAN…', x + bw + 14, y + 10);
  ctx.fillStyle = INK_DIM;
  ctx.fillText(`[M] MAP   [L] LAND   [T] DOCK   [E] SURVEY`, x + bw + 14, y + 30);
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(4, w * Math.max(0, Math.min(1, frac))), h, 4);
  ctx.fill();
  ctx.fillStyle = '#050914';
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 5, y + 9);
}

/** Left panel: the 6-resource cargo hold with counts and hold value. */
export function drawCargoPanel(ctx, state) {
  const x = 12;
  const y = 104;
  const w = 188;
  const h = 30 + RESOURCE_TYPES.length * 24 + 30;
  panel(ctx, x, y, w, h, 'CARGO HOLD');
  let yy = y + 44;
  for (const t of RESOURCE_TYPES) {
    const info = RESOURCE_INFO[t];
    ctx.fillStyle = info.color;
    ctx.beginPath();
    ctx.arc(x + 18, yy - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(info.label, x + 30, yy);
    ctx.textAlign = 'right';
    ctx.fillText(`x${state.cargo[t]}`, x + w - 12, yy);
    yy += 24;
  }
  const value = cargoValue(state.cargo, state.lastPrices);
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`HOLD VALUE  ${value} cr`, x + 10, yy + 8);
}

/** Right panel: the expedition log — what was found, newest first. */
export function drawLogPanel(ctx, state) {
  const w = 252;
  const x = W - w - 12;
  const y = 104;
  const h = 330;
  panel(ctx, x, y, w, h, `EXPEDITION LOG  ${state.log.length} ENTRIES`);
  const entries = state.log.slice(-11);
  let yy = y + 42;
  ctx.textAlign = 'left';
  for (const e of entries) {
    if (yy > y + h - 32) break;
    const color = e.kind === 'anomaly' ? '#b48ce8' : e.kind === 'warn' ? '#ff6b5e' : e.kind === 'crew' ? '#7fd0c9' : INK_DIM;
    ctx.fillStyle = color;
    ctx.font = 'bold 11px monospace';
    ctx.fillText(e.tag, x + 10, yy);
    ctx.fillStyle = INK;
    ctx.font = '11px monospace';
    const lines = wrapText(ctx, e.text, x + 10, yy + 13, w - 20, 13);
    yy += 13 + lines * 13 + 6;
  }
}

/** Wrap one string into lines inside a width; returns lines used. */
export function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lh);
      line = word;
      lines++;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, y + lines * lh);
    lines++;
  }
  return lines;
}

/** Bottom bar: the crew member speaking, plus the controls hint. */
export function drawDialogueBar(ctx, state) {
  const y = H - 62;
  panel(ctx, 12, y, W - 24, 50, null);
  if (state.dialogue) {
    const who = crewById(state.dialogue.who);
    ctx.fillStyle = who.color;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${who.name} · ${who.role}`, 24, y + 20);
    ctx.fillStyle = INK;
    ctx.font = '13px monospace';
    ctx.fillText(state.dialogue.text, 24, y + 38);
  } else {
    ctx.fillStyle = INK_DIM;
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('WASD / ARROWS thrust & steer · SPACE scan · E survey · M star map · L land · T dock · ESC pause', 24, y + 30);
  }
}

/** A centre-screen banner for discoveries and warnings (fades on its own). */
export function drawBanner(ctx, banner, time) {
  if (!banner) return;
  const age = time - banner.born;
  const alpha = age < 0.3 ? age / 0.3 : age > 2.6 ? Math.max(0, 1 - (age - 2.6) / 0.6) : 1;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 560;
  const h = 74;
  const x = (W - w) / 2;
  const y = 120;
  panel(ctx, x, y, w, h, null);
  ctx.fillStyle = banner.color || AMBER;
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(banner.title, W / 2, y + 32);
  ctx.fillStyle = INK;
  ctx.font = '13px monospace';
  ctx.fillText(banner.sub || '', W / 2, y + 56);
  ctx.restore();
}

/** The trade panel overlay: prices, fuel, the 5 upgrades, buy hints. */
export function drawTradePanel(ctx, state) {
  ctx.fillStyle = 'rgba(3,6,16,0.72)';
  ctx.fillRect(0, 0, W, H);
  const w = 760;
  const h = 560;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  panel(ctx, x, y, w, h, `${state.dockedStation.name} — TRADE DOCK · SYSTEM ${state.dockedStation.system + 1}/12`);
  const offer = state.offer;
  let yy = y + 48;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = 'bold 13px monospace';
  ctx.fillText('SELL CARGO  (press 1-6 to sell one resource, 0 to sell all)', x + 20, yy);
  yy += 26;
  const priceRows = [
    ['ore', '1'], ['ice', '2'], ['gas', '3'], ['relics', '4'], ['bio', '5'], ['data', '6'],
  ];
  for (const [type, key] of priceRows) {
    const info = RESOURCE_INFO[type];
    ctx.fillStyle = info.color;
    ctx.beginPath();
    ctx.arc(x + 30, yy - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = '13px monospace';
    ctx.fillText(`[${key}] ${info.label}`, x + 44, yy);
    ctx.fillText(`held x${state.cargo[type]}`, x + 220, yy);
    ctx.fillStyle = AMBER;
    ctx.fillText(`${offer.prices[type]} cr each`, x + 340, yy);
    yy += 24;
  }
  ctx.fillStyle = INK;
  ctx.font = '13px monospace';
  ctx.fillText(`[0] SELL ALL — ${cargoValue(state.cargo, offer.prices)} cr`, x + 44, yy + 4);
  yy += 34;
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`FUEL  [F] buy — ${offer.fuelPrice} cr/unit · tank ${Math.floor(state.fuel)}/${state.maxFuel}`, x + 20, yy);
  yy += 30;
  ctx.fillStyle = INK;
  ctx.font = 'bold 13px monospace';
  ctx.fillText('SHIP UPGRADES  (press Q W E R T to buy)', x + 20, yy);
  yy += 24;
  const keys = ['Q', 'W', 'E', 'R', 'T'];
  UPGRADES.forEach((up, i) => {
    const owned = !!state.upgrades[up.id];
    ctx.fillStyle = owned ? '#7fd08a' : INK;
    ctx.font = '13px monospace';
    ctx.fillText(`[${keys[i]}] ${up.name} — ${up.cost} cr ${owned ? '· FITTED' : ''}`, x + 44, yy);
    ctx.fillStyle = INK_DIM;
    ctx.font = '12px monospace';
    ctx.fillText(up.blurb, x + 44, yy + 15);
    yy += 36;
  });
  ctx.fillStyle = INK_DIM;
  ctx.font = '12px monospace';
  ctx.fillText('ESC / T — undock and fly on. Credits are spent here, not in space.', x + 20, y + h - 16);
}

/** Star-map geometry, shared by the map view and its click handling. */
export const STAR_MAP_GEOMETRY = { scale: 1.2, cx: W / 2, cy: H / 2 + 10 };

/** The star map view: all 12 systems, routes, charted counts, the ship. */
export function drawStarMap(ctx, state) {
  ctx.fillStyle = 'rgba(3,6,16,0.94)';
  ctx.fillRect(0, 46, W, H - 46);
  const cx = STAR_MAP_GEOMETRY.cx;
  const cy = STAR_MAP_GEOMETRY.cy;
  const scale = STAR_MAP_GEOMETRY.scale;
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 20px monospace';
  ctx.fillText('STAR MAP — THE KALIMANTAN CHART', cx, 60);
  ctx.fillStyle = INK_DIM;
  ctx.font = '13px monospace';
  ctx.fillText('Click a connected system to plot a jump · [M] close · jump costs 10 fuel', cx, 82);

  // Routes.
  ctx.strokeStyle = 'rgba(142,201,255,0.35)';
  ctx.lineWidth = 1;
  for (const [a, b] of state.galaxy.routes) {
    const sa = state.galaxy.systems[a];
    const sb = state.galaxy.systems[b];
    ctx.beginPath();
    ctx.moveTo(cx + sa.x * scale, cy + sa.y * scale);
    ctx.lineTo(cx + sb.x * scale, cy + sb.y * scale);
    ctx.stroke();
  }
  // Systems.
  for (const sys of state.galaxy.systems) {
    const sx = cx + sys.x * scale;
    const sy = cy + sys.y * scale;
    const charted = sys.planets.filter((p) => p.site.charted).length;
    const here = sys.index === state.systemIndex;
    const act = ['VERDANT REACH', 'EMBER BELT', 'FROST EXPANSE', 'EVENTIDE DEEP'][sys.act];
    ctx.fillStyle = hexA(BIOMES[sys.planets[0].biome].color, 0.9);
    ctx.beginPath();
    ctx.arc(sx, sy, here ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = here ? AMBER : 'rgba(232,236,255,0.5)';
    ctx.lineWidth = here ? 3 : 1;
    ctx.beginPath();
    ctx.arc(sx, sy, here ? 15 : 11, 0, Math.PI * 2);
    ctx.stroke();
    if (sys.station) {
      ctx.fillStyle = AMBER;
      ctx.font = 'bold 11px monospace';
      ctx.fillText('◈ ' + sys.station.name, sx, sy - 22);
    }
    ctx.fillStyle = here ? AMBER : INK;
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`${sys.index + 1}. ${sys.name} ${sys.starClass}`, sx, sy + 28);
    ctx.fillStyle = charted === 4 ? '#7fd08a' : INK_DIM;
    ctx.font = '12px monospace';
    ctx.fillText(`${charted}/4 sites · ${act}`, sx, sy + 44);
    if (here) {
      ctx.fillStyle = AMBER;
      ctx.font = 'bold 11px monospace';
      ctx.fillText('▲ KALIMANTAN-7', sx, sy + 60);
    }
  }
  // Footer tally.
  const totalCharted = state.galaxy.systems.reduce((n, s) => n + s.planets.filter((p) => p.site.charted).length, 0);
  ctx.fillStyle = INK;
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`CHARTED ${totalCharted}/48 SITES · ${state.anomaliesFound}/40 ANOMALIES · DAY ${Math.floor(state.day) + 1}/30 · FUEL ${Math.floor(state.fuel)}`, cx, H - 24);
}

/** Title screen: the ship, the brief, the counted systems. */
export function drawTitleScreen(ctx, state, time) {
  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, W, H);
  drawStarfield(ctx, state, time);
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 54px monospace';
  ctx.fillText('STARFALL', W / 2, 170);
  ctx.fillText('CARTOGRAPHER', W / 2, 228);
  ctx.fillStyle = INK;
  ctx.font = '16px monospace';
  ctx.fillText('Chart 12 systems · 48 planets · 6 resources · 40 anomalies · 5 upgrades', W / 2, 268);
  ctx.fillText('3 crew · 6 trade stations · 1 supernova deadline', W / 2, 292);
  ctx.fillStyle = '#7fd0c9';
  ctx.font = '14px monospace';
  ctx.fillText('You pilot the survey ship KALIMANTAN-7. The star will die in 30 days.', W / 2, 330);
  ctx.fillText('Every route is a decision: fuel, time, and what the next world hides.', W / 2, 352);
  // The ship, big and readable, drifting over the title.
  ctx.save();
  ctx.translate(W / 2, 470 + Math.sin(time * 0.8) * 8);
  ctx.scale(3.2, 3.2);
  ctx.rotate(Math.sin(time * 0.4) * 0.08);
  drawTitleShip(ctx);
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 20px monospace';
  ctx.fillText('— PRESS ENTER TO LAUNCH —', W / 2, 600);
  ctx.fillStyle = INK_DIM;
  ctx.font = '13px monospace';
  ctx.fillText('WASD / ARROWS fly · SPACE scan · E survey · M star map · L land · T dock', W / 2, 640);
  ctx.fillText('A complete expedition: score top, credits corner, system number, log of finds.', W / 2, 664);
  ctx.fillText('Seed ' + state.seed + ' · same seed, same galaxy, every time.', W / 2, 700);
}

function drawTitleShip(ctx) {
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
  ctx.fillStyle = '#7fd0c9';
  ctx.beginPath();
  ctx.ellipse(0, -6, 3.4, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3d0';
  ctx.fillRect(-6, 8, 12, 2);
}

/** Game-over screen: the final score, the tally, and what the chart holds. */
export function drawGameOverScreen(ctx, state) {
  ctx.fillStyle = 'rgba(3,6,16,0.88)';
  ctx.fillRect(0, 0, W, H);
  drawStarfield(ctx, state, state.time);
  const won = state.outcome === 'complete';
  const title = won ? 'CHART COMPLETE' : state.outcome === 'lost' ? 'SHIP LOST' : 'SUPERNOVA';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7fd08a' : '#ff6b5e';
  ctx.font = 'bold 44px monospace';
  ctx.fillText(title, W / 2, 150);
  ctx.fillStyle = INK;
  ctx.font = '18px monospace';
  ctx.fillText(
    won
      ? 'Twelve systems charted. The KALIMANTAN-7 turns for home with the map.'
      : state.outcome === 'lost'
        ? 'The hull gave out among the stars. The chart we made is what survives.'
        : 'The star died on schedule. The chart we made is what survives.',
    W / 2, 190,
  );
  // FINAL SCORE — the biggest number on the screen.
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 16px monospace';
  ctx.fillText('FINAL SCORE', W / 2, 260);
  ctx.fillStyle = INK;
  ctx.font = 'bold 64px monospace';
  ctx.fillText(String(state.score).padStart(6, '0'), W / 2, 330);
  const totalCharted = state.galaxy.systems.reduce((n, s) => n + s.planets.filter((p) => p.site.charted).length, 0);
  const rows = [
    `SYSTEMS CHARTED   ${state.systemsComplete}/12`,
    `SITES SURVEYED    ${totalCharted}/48`,
    `ANOMALIES FOUND   ${state.anomaliesFound}/40`,
    `CARGO SOLD        ${state.creditsEarned} cr earned in trade`,
    `DAYS FLOWN        ${Math.min(30, Math.floor(state.day) + 1)}/30`,
    `UPGRADES FITTED   ${Object.keys(state.upgrades).length}/5`,
  ];
  ctx.font = '16px monospace';
  let yy = 390;
  for (const row of rows) {
    ctx.fillStyle = INK;
    ctx.fillText(row, W / 2, yy);
    yy += 30;
  }
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 18px monospace';
  ctx.fillText('— PRESS ENTER TO FLY AGAIN —', W / 2, yy + 30);
  ctx.fillStyle = INK_DIM;
  ctx.font = '13px monospace';
  ctx.fillText(`Seed ${state.seed} · the same galaxy waits for the next run.`, W / 2, yy + 62);
}

/** Pause overlay. */
export function drawPauseScreen(ctx) {
  ctx.fillStyle = 'rgba(3,6,16,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = AMBER;
  ctx.font = 'bold 36px monospace';
  ctx.fillText('PAUSED', W / 2, H / 2 - 10);
  ctx.fillStyle = INK_DIM;
  ctx.font = '14px monospace';
  ctx.fillText('ESC to resume · the supernova waits for no one, except just now', W / 2, H / 2 + 24);
}

/** The background starfield, three parallax layers, seeded positions. */
export function drawStarfield(ctx, state, time) {
  if (!state.stars) return;
  for (const layer of state.stars) {
    for (const s of layer.points) {
      const tw = 0.5 + 0.5 * Math.sin(time * s.tw + s.ph);
      ctx.fillStyle = `rgba(232,236,255,${(0.25 + 0.55 * tw) * layer.alpha})`;
      ctx.fillRect(s.x, s.y, layer.size, layer.size);
    }
  }
  // A faint indigo nebula wash, two blobs.
  ctx.fillStyle = 'rgba(80,60,160,0.07)';
  ctx.beginPath();
  ctx.ellipse(300, 220, 260, 140, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(200,120,60,0.05)';
  ctx.beginPath();
  ctx.ellipse(980, 600, 300, 160, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

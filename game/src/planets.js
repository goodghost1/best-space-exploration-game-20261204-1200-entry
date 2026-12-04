// planets.js — procedural planet art and survey-site markers.
// Every planet is drawn from its biome and seed: banded gas giants, cratered
// ice worlds, jungle continents, volcanic cracks. No image files, no network:
// the canvas is the art department.

import { BIOMES } from './starMap.js';

/** Draw one planet at (x, y) with radius r, from its biome and a seed. */
export function drawPlanet(ctx, planet, x, y, r, time) {
  const biome = BIOMES[planet.biome];
  const seed = planet.index * 131 + planet.orbit;
  ctx.save();
  ctx.translate(x, y);

  // Atmosphere halo.
  const halo = ctx.createRadialGradient(0, 0, r * 0.85, 0, 0, r * 1.35);
  halo.addColorStop(0, hexA(biome.color, 0.35));
  halo.addColorStop(1, hexA(biome.color, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Body: clip to the disc, then paint the biome's surface.
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
  body.addColorStop(0, shade(biome.color, 55));
  body.addColorStop(0.55, biome.color);
  body.addColorStop(1, shade(biome.color, -55));
  ctx.fillStyle = body;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  if (planet.biome === 'gas') drawGasBands(ctx, r, seed, time);
  else if (planet.biome === 'ice') drawCraters(ctx, r, seed, 7, '#ffffff');
  else if (planet.biome === 'volcanic') drawCracks(ctx, r, seed);
  else drawContinents(ctx, r, seed, biome.color);

  // Terminator: the night side.
  const night = ctx.createLinearGradient(-r, -r, r, r);
  night.addColorStop(0, 'rgba(2,4,18,0)');
  night.addColorStop(0.75, 'rgba(2,4,18,0.42)');
  night.addColorStop(1, 'rgba(2,4,18,0.72)');
  ctx.fillStyle = night;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();

  // Rings for gas giants.
  if (planet.biome === 'gas') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.42);
    ctx.strokeStyle = 'rgba(220,190,140,0.5)';
    ctx.lineWidth = r * 0.14;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.75, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,220,180,0.28)';
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Horizontal storm bands for gas giants, drifting slowly with time. */
function drawGasBands(ctx, r, seed, time) {
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y = -r + ((i + 0.5) / bands) * r * 2;
    const w = Math.sqrt(Math.max(0, r * r - y * y)) * 2;
    const tone = (hash(seed, i) % 2 === 0) ? 28 : -22;
    ctx.fillStyle = hexA(shade('#c98a5a', tone), 0.55);
    ctx.fillRect(-w / 2, y - r * 0.09, w, r * 0.18);
  }
  // The storm eye, slowly circling.
  const ex = Math.cos(time * 0.12 + seed) * r * 0.35;
  const ey = Math.sin(time * 0.09 + seed) * r * 0.2;
  ctx.fillStyle = 'rgba(232,120,60,0.85)';
  ctx.beginPath();
  ctx.ellipse(ex, ey, r * 0.3, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,120,0.7)';
  ctx.beginPath();
  ctx.ellipse(ex, ey, r * 0.16, r * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Crater pocks for ice and desert worlds. */
function drawCraters(ctx, r, seed, count, color) {
  for (let i = 0; i < count; i++) {
    const a = hash(seed, i * 7 + 1) / 1000 * Math.PI * 2;
    const d = (hash(seed, i * 7 + 2) / 1000) * r * 0.72;
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const cr = r * (0.08 + (hash(seed, i * 7 + 3) / 1000) * 0.14);
    ctx.fillStyle = hexA(color, 0.28);
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexA(color, 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Glowing cracks for volcanic worlds. */
function drawCracks(ctx, r, seed) {
  ctx.strokeStyle = 'rgba(255,120,40,0.85)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    let x = -r + (hash(seed, i * 3 + 1) / 1000) * r * 2;
    let y = -r + (hash(seed, i * 3 + 2) / 1000) * r * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (hash(seed, i * 11 + s) / 1000 - 0.5) * r * 0.5;
      y += (hash(seed, i * 13 + s) / 1000 - 0.2) * r * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

/** Blotchy continents for terrestrial worlds. */
function drawContinents(ctx, r, seed, base) {
  for (let i = 0; i < 5; i++) {
    const a = hash(seed, i * 5 + 1) / 1000 * Math.PI * 2;
    const d = (hash(seed, i * 5 + 2) / 1000) * r * 0.55;
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const cr = r * (0.22 + (hash(seed, i * 5 + 3) / 1000) * 0.3);
    ctx.fillStyle = hexA(shade(base, -28), 0.75);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cr, cr * 0.62, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // Polar cap for the cold ones, cloud wisps for the wet ones.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 3; i++) {
    const y = -r * 0.55 + i * r * 0.5;
    const w = r * (0.9 - Math.abs(y) / r * 0.4);
    ctx.beginPath();
    ctx.ellipse((hash(seed, 40 + i) / 1000 - 0.5) * r, y, w * 0.6, r * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draw a survey-site marker above a planet: a pulsing diamond, amber when
 * uncharted, green when charted, with the site's resource colour at its heart.
 */
export function drawSiteMarker(ctx, x, y, site, resourceColor, time, revealed) {
  const pulse = 1 + Math.sin(time * 3 + site.id) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.strokeStyle = site.charted ? '#7fd08a' : '#ffb347';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 0);
  ctx.lineTo(0, 11);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = resourceColor;
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  if (revealed && !site.charted) {
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SITE', 0, -16);
  }
  ctx.restore();
}

/** Draw a trade station: a rotating ring dock with amber running lights. */
export function drawStation(ctx, x, y, time, label) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 0.25);
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#8ec9ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#ffb347' : '#7fd0c9';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 22, Math.sin(a) * 22, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.rotate(-time * 0.25);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, 0, -30);
  ctx.restore();
}

/** Tiny deterministic hash: two ints -> 0..999. Pure function, no RNG. */
function hash(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h % 1000;
}

/** Lighten (positive) or darken (negative) a #rrggbb colour by amount. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) + amount;
  let g = ((n >> 8) & 0xff) + amount;
  let b = (n & 0xff) + amount;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** A #rrggbb colour with an alpha channel, as rgba(). */
export function hexA(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 0xff},${(n >> 8) & 0xff},${n & 0xff},${alpha})`;
}

# STARFALL CARTOGRAPHER: chart 12 systems, 48 planets, 6 resources, 40 anomalies, 5 upgrades, 3 crew, 6 trade routes, 1 supernova deadline

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/goodghost1/best-space-exploration-game-20261204-1200-entry/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/goodghost1/best-space-exploration-game-20261204-1200-entry/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

You pilot the survey ship **KALIMANTAN-7** to chart 12 star systems and bring
the map home before the supernova ends day 30. Fuel and time make every
route a decision: scan a planet, survey its site, sell the cargo at a trade
dock, fit an upgrade, and jump on — or the star dies with the chart unfinished.

## The counted systems

- **12 star systems** in 4 sectors (Verdant Reach, Ember Belt, Frost Expanse, Eventide Deep), one seeded galaxy per seed — same seed, same sky
- **48 planets / survey sites**, 4 per system, 8 procedural biomes (jungle, desert, ice, gas giant, volcanic, ocean, relic, archive)
- **6 resource types** — ore, ice, gas, relics, bio, data — with a cargo hold and per-station prices that drift
- **40 anomalies** with a discovery log that changes the next move: fuel caches, pirate warnings, shortcut eddies, archives
- **5 ship upgrades** — engine, tank, scanner, drill, shield — bought at trade docks
- **3 named crew** — Capt. Mara Voss, Eng. Dimas Prasetyo, Dr. Sari Lestari — who talk when the expedition turns
- **6 trade stations** with their own prices, fuel, and upgrade bays
- **Hazards** — asteroid fields, solar flares, pirate nests
- **A 30-day expedition deadline** — the supernova clock at the top of every screen

## How to play

Serve `game/` with any static server and open `game/index.html` in desktop
Chrome. No network, no build step, no files outside `game/`.

- **WASD / arrows** — thrust and steer (the ship drifts; brake by thrusting against your velocity)
- **SPACE** — scan pulse, reveals survey sites in range
- **E** — survey a site in range / sample a rover node
- **M** — star map; click a connected system to jump (10 fuel)
- **L** — land the rover on a planet / lift off
- **T** — dock at a trade station (1–6 sell, 0 sell all, F buy fuel, QWERT buy upgrades)
- **ESC** — pause

Score is at the top, credits in the top-right corner, the system/sector
number in the centre, and the game-over screen shows the final score with
the full expedition tally.

## Screenshots

- `1-cover.png` — late expedition, system 11/12, day 23/30, score 019900
- `2-map.png` — the Kalimantan chart: 12 systems, routes, stations
- `3-surface.png` — rover on MELAWI Prime, sampling BIO nodes
- `4-gameover.png` — the supernova arrives; final score 016350

## Structure

`game/src/` holds one file per job: `rng.js` (SplitMix64, one seeded RNG),
`starMap.js` (the galaxy), `ship.js` (thrust/drift/fuel), `planets.js`
(procedural planet art), `resources.js` (cargo and prices), `discoveries.js`
(the 40 anomalies), `crew.js` (dialogue), `trade.js` (stations and
upgrades), `hud.js` (every panel), `audio.js` (WebAudio synth, no files),
`input.js` (keyboard and mouse), `autopilot-hook.js` (a deterministic
autopilot exposed only through `?auto=1&seed=…&shot=…`, used to stage the
screenshots), `main.js` (the loop, views, hazards).

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with `buildDossier` from
`vendor/makefun-game.ts`.

## License

MIT — see [LICENSE](LICENSE).

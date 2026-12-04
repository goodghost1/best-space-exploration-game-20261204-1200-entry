// crew.js — the three named crew of the KALIMANTAN-7. Each one talks when
// the expedition turns: a discovery, low fuel, a new system, a pirate on the
// scope, the last day. Their lines are the game's voice; the log keeps the
// last lines they said, so the screenshots read as a crewed ship.

export const CREW = [
  {
    id: 'mara',
    name: 'Capt. Mara Voss',
    role: 'COMMAND',
    color: '#ffb347',
    blurb: 'Ex-navy, steady hands, keeps the countdown honest.',
  },
  {
    id: 'dimas',
    name: 'Eng. Dimas Prasetyo',
    role: 'ENGINEERING',
    color: '#7fd0c9',
    blurb: 'Can hear a fuel pump lie. Talks to the reactor like family.',
  },
  {
    id: 'sari',
    name: 'Dr. Sari Lestari',
    role: 'XENOLOGY',
    color: '#b48ce8',
    blurb: 'Reads dead worlds like diaries. Never wrong about a spore.',
  },
];

/** Contextual lines, keyed by event. main.js picks one per event. */
export const CREW_LINES = {
  start: [
    { who: 'mara', text: 'Twelve systems, thirty days, one supernova. Chart them all, KALIMANTAN-7.' },
    { who: 'dimas', text: 'Tanks full, drill warm, scanner singing. She is ready, Captain.' },
    { who: 'sari', text: 'Forty wonders out there, if the old charts are honest. Let us find out.' },
  ],
  discovery: [
    { who: 'sari', text: 'Log it. Whatever this is, it changes the next move.' },
    { who: 'mara', text: 'That one goes in the log in bold. The chart just got richer.' },
    { who: 'dimas', text: 'Beautiful. And, for once, not trying to kill us.' },
  ],
  newSystem: [
    { who: 'mara', text: 'New system on the scope. Four worlds, four reasons to land.' },
    { who: 'sari', text: 'I can already see the sites from here. Scanner, earn your keep.' },
    { who: 'dimas', text: 'Jump clean. Reactor humming like a cat. Onward.' },
  ],
  lowFuel: [
    { who: 'dimas', text: 'Fuel under a quarter, Captain. I am not joking this time.' },
    { who: 'mara', text: 'Find a station or a cache. Drifting is not a plan.' },
  ],
  flare: [
    { who: 'dimas', text: 'Solar flare! Shield up, eyes down, hold on to something.' },
    { who: 'mara', text: 'The star is throwing a tantrum. Ride it out.' },
  ],
  pirate: [
    { who: 'mara', text: 'Pirate on the scope. Shield up, guns warm, do not blink.' },
    { who: 'dimas', text: 'They want our cargo. They can have the empty crates.' },
  ],
  trade: [
    { who: 'dimas', text: 'Docked. Prices look fair. Sell the ore, keep the relics.' },
    { who: 'mara', text: 'Good stop. Buy fuel first, upgrades second, souvenirs never.' },
  ],
  upgrade: [
    { who: 'dimas', text: 'New part fitted. She will feel it in her bones.' },
    { who: 'mara', text: 'Money well spent. The ship thanks you, in her way.' },
  ],
  surface: [
    { who: 'sari', text: 'Boots on alien ground. The rover is yours — mind the craters.' },
    { who: 'dimas', text: 'Rover checks green. Bring me back something that glows.' },
  ],
  lastDay: [
    { who: 'mara', text: 'Last day. Whatever we have charted is what we bring home.' },
    { who: 'sari', text: 'Thirty days felt like thirty minutes. Finish the chart, Captain.' },
  ],
  complete: [
    { who: 'mara', text: 'Twelve systems. Forty-eight worlds. The chart is complete. Take us home.' },
    { who: 'sari', text: 'We did it. The supernova can have the sky — we have its map.' },
  ],
};

/** Look up a crew member by id. */
export function crewById(id) {
  return CREW.find((c) => c.id === id) || CREW[0];
}

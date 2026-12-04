// audio.js — WebAudio synth only. No audio files, no network: every sound
// is an oscillator and a gain envelope built at play time. The ambient pad
// is a slow detuned pair that starts on the first user gesture.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.padOn = false;
    this.thrustNodes = null;
  }

  /** Create the context on the first user gesture (browsers demand it). */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  /** One short tone: frequency, duration, wave, volume, optional slide. */
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** The scan pulse: a ping that falls as it travels. */
  scan() {
    this.tone(880, 0.5, 'sine', 0.22, 220);
    this.tone(1320, 0.3, 'sine', 0.1, 660);
  }

  /** A discovery landing: a little major arpeggio. */
  discovery() {
    this.tone(523.25, 0.18, 'triangle', 0.25);
    setTimeout(() => this.tone(659.25, 0.18, 'triangle', 0.25), 90);
    setTimeout(() => this.tone(783.99, 0.34, 'triangle', 0.28), 180);
  }

  /** A coin-like pickup blip for a surveyed site. */
  collect() {
    this.tone(660, 0.12, 'square', 0.12, 990);
  }

  /** A dull thud for an asteroid hit. */
  thud() {
    this.tone(120, 0.25, 'sawtooth', 0.25, 45);
  }

  /** Alarm for flares and pirates: two rising notes. */
  alarm() {
    this.tone(440, 0.16, 'square', 0.14, 620);
    setTimeout(() => this.tone(440, 0.16, 'square', 0.14, 620), 190);
  }

  /** The jump whoosh: filtered noise is overkill; a long slide reads fine. */
  jump() {
    this.tone(180, 0.7, 'sawtooth', 0.16, 1400);
    setTimeout(() => this.tone(1400, 0.4, 'sine', 0.12, 220), 350);
  }

  /** A soft click for UI buttons and the map. */
  click() {
    this.tone(1200, 0.05, 'sine', 0.12);
  }

  /** Start the low ambient pad (two detuned sines through a slow LFO). */
  startPad() {
    if (!this.ctx || this.padOn || this.muted) return;
    try {
      const g = this.ctx.createGain();
      g.gain.value = 0.05;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = 'sine';
      o2.type = 'sine';
      o1.frequency.value = 55;
      o2.frequency.value = 55.7;
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      o1.connect(g);
      o2.connect(g);
      g.connect(this.master);
      o1.start();
      o2.start();
      lfo.start();
      this.padOn = true;
    } catch {
      this.padOn = false;
    }
  }
}

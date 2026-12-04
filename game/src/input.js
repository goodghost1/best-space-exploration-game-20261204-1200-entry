// input.js — keyboard and mouse state for the expedition.
// WASD / arrows fly, Space scans, E interacts, M opens the star map,
// L lands the rover, T docks at a station, Esc pauses, Enter starts.
// Mouse: click a planet to set a nav target, click HUD buttons to act.

export class Input {
  constructor(canvas) {
    this.keys = {};
    this.pressed = {}; // edge-triggered: true only on the frame the key went down
    this.mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!this.keys[e.key]) this.pressed[e.key] = true;
      this.keys[e.key] = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key] = false;
    });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.clickX = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.clickY = (e.clientY - r.top) * (canvas.height / r.height);
      this.mouse.clicked = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouse.down = false;
    });
    // Losing the window clears held keys so the ship never flies on alone.
    window.addEventListener('blur', () => {
      this.keys = {};
    });
  }

  /** True while the key is held. Accepts several aliases. */
  down(...names) {
    return names.some((n) => !!this.keys[n]);
  }

  /** True only on the frame the key went down. Accepts several aliases. */
  hit(...names) {
    return names.some((n) => !!this.pressed[n]);
  }

  /** True only on the frame the mouse was clicked. */
  click() {
    return this.mouse.clicked;
  }

  /** Clear the edge-triggered flags at the end of each frame. */
  endFrame() {
    this.pressed = {};
    this.mouse.clicked = false;
  }
}

// Two jobs only: choose where (aim) and how hard (hold, then release).
// Mouse: point to aim, hold any button. Keyboard: arrows / WASD move the
// target, hold Space (or J/K/L). Gamepad: either stick aims, hold A/B/X/Y.
const CHARGE_KEYS = { Space: 'drive', KeyJ: 'drive', KeyK: 'slice', KeyL: 'lob', KeyI: 'flat' };
const AIM_KEYS = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};
const AIM_SPEED = 5.5; // m/s across the opponent's court
const PAD_STYLES = ['drive', 'slice', 'lob', 'flat']; // A, B, X, Y
const clampUnit = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);

export class Input {
  constructor({ game, world, actions }) {
    this.game = game;
    this.world = world;
    this.actions = actions;
    this.keys = new Set();
    this.moveKeys = new Set();
    this.chargeKeys = new Set();
    this.mouse = { x: 0, y: 0.3, active: false, down: 0 };
    this.padPrev = [];
    this.padHeld = false;
    this.networkElapsed = 0;
    const canvas = world.canvas;

    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const code = e.code;
      if (AIM_KEYS[code]) {
        // with your own movement, WASD runs the player and only the arrows aim
        if (code.startsWith('Key') && this.game.controls.movement !== 'auto') this.moveKeys.add(code);
        else { this.keys.add(code); this.mouse.active = false; }
        e.preventDefault();
        return;
      }
      if (CHARGE_KEYS[code]) {
        e.preventDefault();
        if (!e.repeat && !this.chargeKeys.has(code)) {
          this.chargeKeys.add(code);
          if (this.chargeKeys.size === 1) this.press(CHARGE_KEYS[code]);
        }
        return;
      }
      if (e.repeat) return;
      switch (code) {
        case 'KeyP': case 'Escape': actions.pause(); break;
        case 'KeyM': actions.mute(); break;
        case 'KeyR': actions.replay(); break;
        case 'KeyC': actions.camera(); break;
        case 'Enter': case 'NumpadEnter': actions.next(); break;
        default:
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.moveKeys.delete(e.code);
      if (this.chargeKeys.delete(e.code) && this.chargeKeys.size === 0) this.release();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.moveKeys.clear();
      if (this.chargeKeys.size || this.mouse.down) this.release();
      this.chargeKeys.clear();
      this.mouse.down = 0;
    });

    window.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      this.mouse.active = true;
    });
    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (this.mouse.down++ === 0) this.press(e.shiftKey ? 'flat' : e.button === 2 ? 'slice' : e.button === 1 ? 'lob' : 'drive');
    });
    window.addEventListener('mouseup', () => {
      if (!this.mouse.down) return;
      this.mouse.down = Math.max(0, this.mouse.down - 1);
      if (this.mouse.down === 0) this.release();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  press(style = 'drive') {
    this.actions.unlockAudio?.();
    this.game.pressShot(style);
  }

  release() {
    this.game.releaseShot();
  }

  update(dt) {
    const g = this.game;
    let dx = 0, dz = 0;
    for (const c of this.keys) {
      const d = AIM_KEYS[c];
      if (d === 'left') dx -= 1;
      else if (d === 'right') dx += 1;
      else if (d === 'up') dz -= 1;
      else if (d === 'down') dz += 1;
    }
    const pad = this.pollPad();
    if (pad) { dx += pad.x; dz += pad.z; }
    let mx = 0, mz = 0;
    for (const c of this.moveKeys) {
      const d = AIM_KEYS[c];
      if (d === 'left') mx -= 1;
      else if (d === 'right') mx += 1;
      else if (d === 'up') mz -= 1;
      else if (d === 'down') mz += 1;
    }
    if (pad) { mx += pad.mx; mz += pad.mz; }
    const side = g.localSide || 'near';
    const sign = side === 'near' ? 1 : -1;
    g.moveInput.x = clampUnit(g.online ? mx * sign : mx);
    g.moveInput.z = clampUnit(g.online ? mz * sign : mz);
    if (dx || dz) {
      const a = g.clampAim(g.aim);
      g.aim.x = a.x + dx * AIM_SPEED * dt * (g.online ? sign : 1);
      g.aim.z = a.z + dz * AIM_SPEED * dt * (g.online ? sign : 1);
      const c = g.clampAim(g.aim, side);
      g.aim.x = c.x;
      g.aim.z = c.z;
    } else if (this.mouse.active) {
      this.world.aimFromScreen(this.mouse.x, this.mouse.y, g.aim);
      const c = g.clampAim(g.aim, side);
      g.aim.x = c.x;
      g.aim.z = c.z;
    }
    if (g.online && g.sendOnlineInput) {
      this.networkElapsed += dt;
      if (this.networkElapsed >= 1 / 20) {
        this.networkElapsed %= 1 / 20;
        g.sendOnlineInput({
          type: 'state', side,
          move: { x: g.moveInput.x, z: g.moveInput.z },
          aim: g.clampAim(g.aim, side),
        });
      }
    }
  }

  pollPad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    let p = null;
    for (const x of navigator.getGamepads()) if (x && x.connected) { p = x; break; }
    if (!p) return null;
    const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
    const own = this.game.controls.movement !== 'auto';
    // with your own movement: left stick runs, right stick aims; otherwise either stick aims
    const x = own ? dz(p.axes[2] || 0) : dz(p.axes[0] || 0) + dz(p.axes[2] || 0);
    const z = own ? dz(p.axes[3] || 0) : dz(p.axes[1] || 0) + dz(p.axes[3] || 0);
    const mx = own ? dz(p.axes[0] || 0) : 0, mz = own ? dz(p.axes[1] || 0) : 0;
    if (x || z) this.mouse.active = false;
    const pressed = (b) => p.buttons[b] && p.buttons[b].pressed;
    const held = PAD_STYLES.findIndex(pressed) >= 0;
    if (held && !this.padHeld) this.press(PAD_STYLES[PAD_STYLES.findIndex(pressed)]);
    else if (!held && this.padHeld) this.release();
    this.padHeld = held;
    if (pressed(9) && !this.padPrev[9]) this.actions.pause();
    if (pressed(8) && !this.padPrev[8]) this.actions.camera();
    if (pressed(5) && !this.padPrev[5]) this.actions.replay();
    this.padPrev = p.buttons.map((b) => b.pressed);
    return { x, z, mx, mz };
  }
}

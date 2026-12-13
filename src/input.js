// One press = one shot. The key you press picks the shot family, the moment
// you press is your timing, Shift (or RB) held at that moment means attack,
// and the aim locks where it is at the press. Nothing is decided by how long
// a key is held.
//
// Keyboard (both sets always work):
//   J or Space  drive      K or E  soft (dink, drop, reset, block)
//   L or Q      lob        I or R  chop / spin serve
//   Shift held at the press: attack
//   Mouse or arrow keys aim. WASD sets where you wait (or aims, if your player
//   moves on its own).
// Gamepad: left stick moves (or aims), right stick aims,
//          A drive · B soft · X chop · Y lob · RB attack · LB replay.
export const SHOT_KEYS = {
  KeyJ: 'drive', Space: 'drive',
  KeyK: 'soft', KeyE: 'soft',
  KeyL: 'lob', KeyQ: 'lob',
  KeyI: 'chop', KeyR: 'chop',
};
export const PRIMARY_KEY = { drive: 'J', soft: 'K', lob: 'L', chop: 'I' };
export const ALT_KEY = { drive: 'Space', soft: 'E', lob: 'Q', chop: 'R' };
export const FAMILY_ORDER = ['drive', 'soft', 'lob', 'chop'];
export const SHOT_NAMES = { drive: 'Drive', soft: 'Soft', lob: 'Lob', chop: 'Chop' };
const ATTACK_KEYS = ['ShiftLeft', 'ShiftRight'];
const WASD = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const AIM_SPEED = 5.5; // m/s across the opponent's court
const PAD_SHOTS = ['drive', 'soft', 'chop', 'lob']; // A, B, X, Y
const clampUnit = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);

export class Input {
  constructor({ game, world, actions }) {
    this.game = game;
    this.world = world;
    this.actions = actions;
    this.aimKeys = new Set();
    this.moveKeys = new Set();
    this.held = new Set();
    this.mouse = { x: 0, y: 0.3, active: false };
    this.padPrev = [];
    this.lastPress = null; // { family, attack, t } for the HUD
    const canvas = world.canvas;

    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const code = e.code;
      this.held.add(code);
      if (SHOT_KEYS[code]) {
        e.preventDefault();
        if (!e.repeat) this.shoot(SHOT_KEYS[code], this.attackHeld() || e.shiftKey);
        return;
      }
      if (ATTACK_KEYS.includes(code)) { e.preventDefault(); return; }
      const ownFeet = this.game.controls.movement !== 'auto';
      if (WASD[code] || ARROWS[code]) {
        e.preventDefault();
        // WASD moves you (where you wait, or where you run in manual); arrows always aim
        if (WASD[code] && ownFeet) this.moveKeys.add(code);
        else { this.aimKeys.add(code); this.mouse.active = false; }
        return;
      }
      if (e.repeat) return;
      switch (code) {
        // Esc pauses and must never also take the browser out of full screen (owner, 2026-12-12)
        case 'KeyP': case 'Escape': e.preventDefault(); actions.pause(); break;
        case 'KeyM': actions.mute(); break;
        case 'KeyV': actions.replay(); break;
        case 'KeyG': actions.clip?.(); break;
        case 'KeyC': actions.camera(); break;
        case 'Enter': case 'NumpadEnter': actions.next(); break;
        default:
      }
    });
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      this.aimKeys.delete(e.code);
      this.moveKeys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.aimKeys.clear();
      this.moveKeys.clear();
    });

    window.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      this.mouse.active = true;
    });
    // the mouse only aims; a click skips between points or a replay
    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.actions.unlockAudio?.();
      const g = this.game;
      if (g.state === 'dead' || g.state === 'replay') actions.next();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setLayout() {} // both key sets are always live (kept for old callers)

  attackHeld() {
    return ATTACK_KEYS.some((k) => this.held.has(k)) || !!this.padAttack;
  }

  shoot(family, attack) {
    this.actions.unlockAudio?.();
    const g = this.game;
    this.refreshAim(0);
    this.lastPress = { family, attack, t: performance.now() };
    g.pressShot(family, g.localKey || g.localSide || 'near', false, { attack, aim: { ...g.aim } });
  }

  dirOf(code) { return WASD[code] || ARROWS[code]; }

  refreshAim(dt) {
    const g = this.game;
    const side = g.localSide || 'near';
    const sign = side === 'near' ? 1 : -1;
    let dx = 0, dz = 0;
    for (const c of this.aimKeys) {
      const d = this.dirOf(c);
      if (d === 'left') dx -= 1; else if (d === 'right') dx += 1; else if (d === 'up') dz -= 1; else if (d === 'down') dz += 1;
    }
    if (this.padAim) { dx += this.padAim.x; dz += this.padAim.z; }
    if (dx || dz) {
      const a = g.clampAim(g.aim, side);
      a.x += dx * AIM_SPEED * dt * (g.online ? sign : 1);
      a.z += dz * AIM_SPEED * dt * (g.online ? sign : 1);
      const c = g.clampAim(a, side);
      g.aim.x = c.x; g.aim.z = c.z;
    } else if (this.mouse.active) {
      this.world.aimFromScreen(this.mouse.x, this.mouse.y, g.aim);
      const c = g.clampAim(g.aim, side);
      g.aim.x = c.x; g.aim.z = c.z;
    }
  }

  update(dt) {
    const g = this.game;
    this.pollPad();
    let mx = 0, mz = 0;
    for (const c of this.moveKeys) {
      const d = this.dirOf(c);
      if (d === 'left') mx -= 1; else if (d === 'right') mx += 1; else if (d === 'up') mz -= 1; else if (d === 'down') mz += 1;
    }
    if (this.padMove) { mx += this.padMove.x; mz += this.padMove.z; }
    const side = g.localSide || 'near';
    const sign = side === 'near' ? 1 : -1;
    g.moveInput.x = clampUnit(g.online ? mx * sign : mx);
    g.moveInput.z = clampUnit(g.online ? mz * sign : mz);
    // online, the client samples move and aim itself every tick (see OnlineClient.sampleLocal)
    this.refreshAim(dt);
    g.uiAttack = this.attackHeld(); // HUD only: attack names on the key chips
  }

  pollPad() {
    this.padAim = this.padMove = null;
    this.padAttack = false;
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    let p = null;
    for (const x of navigator.getGamepads()) if (x && x.connected) { p = x; break; }
    if (!p) return;
    // menus have their own gamepad handling
    if (document.body.classList.contains('menu-open')) { this.padPrev = p.buttons.map((b) => b.pressed); return; }
    const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
    const own = this.game.controls.movement !== 'auto';
    const x = own ? dz(p.axes[2] || 0) : dz(p.axes[0] || 0) + dz(p.axes[2] || 0);
    const z = own ? dz(p.axes[3] || 0) : dz(p.axes[1] || 0) + dz(p.axes[3] || 0);
    if (x || z) { this.padAim = { x, z }; this.mouse.active = false; }
    if (own) this.padMove = { x: dz(p.axes[0] || 0), z: dz(p.axes[1] || 0) };
    const pressed = (b) => p.buttons[b] && p.buttons[b].pressed;
    this.padAttack = pressed(5);
    PAD_SHOTS.forEach((family, b) => { if (pressed(b) && !this.padPrev[b]) this.shoot(family, this.padAttack); });
    if (pressed(9) && !this.padPrev[9]) this.actions.pause();
    if (pressed(8) && !this.padPrev[8]) this.actions.camera();
    if (pressed(4) && !this.padPrev[4]) this.actions.replay();
    this.padPrev = p.buttons.map((b) => b.pressed);
  }
}

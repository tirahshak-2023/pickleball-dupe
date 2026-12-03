// One press = one shot. The key you press picks the shot family, the moment
// you press is your timing, Shift (or RB) held at that moment means attack,
// and the aim locks where it is at the press. Nothing is decided by how long
// a key is held.
//
// Two keyboard layouts (Settings → Controls):
//   mouse: the pointer aims; left hand plays shots around WASD
//          Space drive · E soft · Q lob · R chop · Shift attack · WASD move (manual/hybrid)
//   keys:  both hands on the keyboard; WASD / arrows aim
//          J drive · K soft · L lob · I chop · Shift or Space attack
// Gamepad: left stick moves (manual) or aims, right stick aims,
//          A drive · B soft · X chop · Y lob · RB attack · LB replay.
export const LAYOUTS = {
  mouse: { shots: { Space: 'drive', KeyE: 'soft', KeyQ: 'lob', KeyR: 'chop' }, attack: ['ShiftLeft', 'ShiftRight'] },
  keys: { shots: { KeyJ: 'drive', KeyK: 'soft', KeyL: 'lob', KeyI: 'chop' }, attack: ['ShiftLeft', 'ShiftRight', 'Space'] },
};
export const SHOT_NAMES = { drive: 'Drive', soft: 'Soft', lob: 'Lob', chop: 'Chop' };
const WASD = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const AIM_SPEED = 5.5; // m/s across the opponent's court
const PAD_SHOTS = ['drive', 'soft', 'chop', 'lob']; // A, B, X, Y
const clampUnit = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);

export class Input {
  constructor({ game, world, actions, layout = 'mouse' }) {
    this.game = game;
    this.world = world;
    this.actions = actions;
    this.layout = LAYOUTS[layout] ? layout : 'mouse';
    this.aimKeys = new Set();
    this.moveKeys = new Set();
    this.held = new Set();
    this.mouse = { x: 0, y: 0.3, active: false };
    this.padPrev = [];
    const canvas = world.canvas;

    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const code = e.code;
      const L = LAYOUTS[this.layout];
      this.held.add(code);
      if (L.shots[code]) {
        e.preventDefault();
        if (!e.repeat) this.shoot(L.shots[code], this.attackHeld());
        return;
      }
      if (L.attack.includes(code)) { e.preventDefault(); return; }
      const ownFeet = this.game.controls.movement !== 'auto';
      if (WASD[code] || ARROWS[code]) {
        e.preventDefault();
        // mouse layout: WASD runs your player (when movement is yours), arrows nudge the aim
        // keys layout: WASD and arrows aim (movement is automatic)
        if (this.layout === 'mouse' && WASD[code] && ownFeet) this.moveKeys.add(code);
        else if (this.layout === 'keys' && ARROWS[code] && ownFeet) this.moveKeys.add(code);
        else { this.aimKeys.add(code); this.mouse.active = false; }
        return;
      }
      if (e.repeat) return;
      switch (code) {
        case 'KeyP': case 'Escape': actions.pause(); break;
        case 'KeyM': actions.mute(); break;
        case 'KeyV': actions.replay(); break;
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

  setLayout(layout) {
    if (LAYOUTS[layout]) this.layout = layout;
    this.aimKeys.clear();
    this.moveKeys.clear();
  }

  attackHeld() {
    return LAYOUTS[this.layout].attack.some((k) => this.held.has(k)) || !!this.padAttack;
  }

  shoot(family, attack) {
    this.actions.unlockAudio?.();
    const g = this.game;
    this.refreshAim(0);
    g.pressShot(family, g.localSide || 'near', false, { attack, aim: { ...g.aim } });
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

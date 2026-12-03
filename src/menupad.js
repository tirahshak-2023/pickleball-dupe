// Gamepad navigation for menus and dialogs (standard mapping): the d-pad or
// left stick moves focus to the nearest control in that direction, A presses
// it, B goes back. In-play gamepad input stays in input.js.
const FOCUSABLE = 'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])';
const DIRS = { up: 12, down: 13, left: 14, right: 15 };

export class MenuPad {
  constructor({ scope, back }) {
    this.scope = scope;
    this.back = back;
    this.prev = null; // button states last frame; null until a menu is showing
    this.dir = null;
    this.repeat = 0;
    if (typeof window !== 'undefined') {
      const off = () => document.body.classList.remove('pad-nav');
      window.addEventListener('pointerdown', off, true);
      window.addEventListener('mousemove', off, true);
    }
  }

  pad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected) return p;
    return null;
  }

  update(dt) {
    const p = this.pad();
    const scope = p && this.scope();
    if (!scope) { this.prev = null; this.dir = null; return; }
    const down = p.buttons.map((b) => b.pressed);
    // buttons already held when the menu appeared (A from a shot) don't count
    const prev = this.prev || down;
    this.prev = down;
    const hit = (i) => down[i] && !prev[i];

    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    let dir = null;
    for (const [d, i] of Object.entries(DIRS)) if (down[i]) dir = d;
    if (!dir && Math.max(Math.abs(ax), Math.abs(ay)) > 0.55) dir = Math.abs(ay) > Math.abs(ax) ? (ay > 0 ? 'down' : 'up') : (ax > 0 ? 'right' : 'left');
    if (dir !== this.dir) {
      this.dir = dir;
      this.repeat = 0.4;
      if (dir) this.move(scope, dir);
    } else if (dir) {
      this.repeat -= dt;
      if (this.repeat <= 0) { this.repeat = 0.13; this.move(scope, dir); }
    }

    if (hit(0)) {
      const el = document.activeElement;
      if (el && el !== document.body && scope.contains(el)) { document.body.classList.add('pad-nav'); el.click(); }
      else this.move(scope, 'down');
    } else if (hit(1)) {
      this.back(scope);
    }
  }

  controls(scope) {
    return [...scope.querySelectorAll(FOCUSABLE)].filter((e) => !e.disabled && e.getClientRects().length && !e.closest('[hidden]'));
  }

  focus(el) {
    document.body.classList.add('pad-nav');
    el.focus({ focusVisible: true });
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  // Spatial navigation: the closest control whose centre lies that way, with
  // sideways distance counting double; up/down fall back to document order.
  move(scope, dir) {
    const els = this.controls(scope);
    if (!els.length) return;
    const cur = document.activeElement;
    const i = els.indexOf(cur);
    if (i < 0) { this.focus(els[0]); return; }
    const centre = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const [cx, cy] = centre(cur);
    let best = null, bestScore = Infinity;
    for (const e of els) {
      if (e === cur) continue;
      const [x, y] = centre(e);
      const dx = x - cx, dy = y - cy;
      const along = dir === 'down' ? dy : dir === 'up' ? -dy : dir === 'right' ? dx : -dx;
      const across = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
      if (along <= 4) continue;
      const score = along + across * 2;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (!best && (dir === 'up' || dir === 'down')) best = els[(i + (dir === 'down' ? 1 : -1) + els.length) % els.length];
    if (best) this.focus(best);
  }
}

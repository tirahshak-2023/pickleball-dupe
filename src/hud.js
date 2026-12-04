import { previewContext, previewName, previewRisk } from './preview.js';
import { PRIMARY_KEY, FAMILY_ORDER } from './input.js';

const $ = (id) => document.getElementById(id);
const MPH = 2.237;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);

export class Hud {
  constructor({ world = null } = {}) {
    this.world = world;
    this.attract = false;
    this.online = false;
    this.localSide = 'near';
    this.e = {
      hud: $('hud'),
      bug: $('scorebug'),
      info: $('sb-info'),
      near: $('sb-near'),
      far: $('sb-far'),
      nearName: $('sb-near-name'),
      farName: $('sb-far-name'),
      call: $('callout'),
      callBig: $('callout-big'),
      callSub: $('callout-sub'),
      serve: $('servecall'),
      serveScore: $('servecall-score'),
      serveHint: $('servecall-hint'),
      feed: $('feed'),
      bounce: $('ind-bounce'),
      kitchen: $('ind-kitchen'),
      flash: $('flash'),
      hint: $('hint'),
      replay: $('replay-tag'),
      lower: $('lower'),
      wipe: $('wipe'),
      over: $('over'),
    };
    this.callTimer = 0;
    this.flashTimer = 0;
    this.lastScore = null;
  }

  // ------------------------------------------------------------------ match
  matchStart(game) {
    this.online = game.online;
    this.localSide = game.localSide;
    if (this.online) {
      // online: the same real names on both players' screens (slots come from the server)
      for (const side of ['near', 'far']) {
        const name = esc(this.onlineName(side, 0));
        this.e[`${side}Name`].innerHTML = game.doubles ? `${name}<small>/ ${esc(this.onlineName(side, 1))}</small>` : name;
      }
      $('sb-event').textContent = 'ONLINE';
    } else {
      const d = game.diff ? game.diff.name.toUpperCase() : '';
      const me = esc(this.plates?.near || 'YOU'), them = esc(this.plates?.far || 'OPPONENTS');
      this.e.nearName.innerHTML = game.doubles ? `${me}<small>/ PARTNER</small>` : me;
      this.e.farName.innerHTML = game.doubles ? 'OPPONENTS<small>DOUBLES</small>' : `${them}<small>${esc(this.plates?.farTag || d)}</small>`;
      if (this.plates?.event) $('sb-event').textContent = this.plates.event;
    }
    this.e.feed.innerHTML = '';
    this.e.over.classList.remove('show');
    const help = $('helpbar');
    help.classList.remove('intro');
    void help.offsetWidth;
    help.classList.add('intro');
    this.lastScore = null;
    this.replay(false);
    this.replayHint(false);
    this.score(game);
  }

  // Online player names by side and slot (0 = the human, 1 = their AI partner).
  onlineName(side, index) {
    const slot = this.onlineSlots?.[`${side}${index}`];
    if (slot?.name) return slot.name;
    return index ? 'PARTNER' : side === this.localSide ? 'YOU' : 'OPPONENT';
  }

  score(game) {
    const m = game.match;
    if (!m) return;
    this.world?.drawScoreboard(m.score, m.server, m.doubles, m.serverNumber);
    const fmt = m.bestOf > 1 ? `GAME ${m.gameNo} · BEST OF ${m.bestOf}` : `${m.doubles ? 'DOUBLES · ' : ''}GAME TO ${m.target} · WIN BY ${m.winBy}`;
    this.e.info.textContent = fmt;
    for (const side of ['near', 'far']) {
      const row = this.e[side];
      const pts = row.querySelector('.sb-pts');
      const val = String(m.score[side]);
      if (pts.textContent !== val) {
        pts.textContent = val;
        if (this.lastScore) {
          row.classList.remove('bump');
          void row.offsetWidth;
          row.classList.add('bump');
        }
      }
      row.classList.toggle('serving', m.server === side);
      const marker = row.querySelector('.srv');
      marker.textContent = m.doubles && m.server === side ? String(m.serverNumber) : '';
      marker.setAttribute('aria-label', m.server === side ? `Serving${m.doubles ? `, server ${m.serverNumber}` : ''}` : '');
      const g = row.querySelector('.sb-games');
      g.textContent = m.bestOf > 1 ? String(m.games[side]) : '';
      g.style.display = m.bestOf > 1 ? '' : 'none';
    }
    this.lastScore = { ...m.score };
  }

  // ------------------------------------------------------------------ calls
  call(big, sub, color = '#ffffff') {
    if (this.attract) return;
    const c = this.e.call;
    this.e.callBig.textContent = big;
    this.e.callSub.textContent = sub || '';
    c.style.setProperty('--accent', color);
    c.classList.remove('show');
    void c.offsetWidth;
    c.classList.add('show');
    this.callTimer = 2.8;
  }

  serveCall(callout, humanServing, serverSide = 'near', serverNumber = 1, serverPlayer = 0) {
    if (this.attract) return;
    this.replayHint(false);
    const serverLabel = this.online
      ? serverSide === this.localSide && serverPlayer === 0 ? 'YOUR SERVE' : `${esc(this.onlineName(serverSide, serverPlayer))} SERVING`
      : humanServing ? 'YOUR SERVE' : serverSide === 'near' ? 'PARTNER TO SERVE' : `${esc((this.plates?.far || 'OPPONENTS').split(' ').pop())} TO SERVE`;
    this.e.serveScore.innerHTML = `<small>${serverLabel}${serverNumber > 1 ? ` · SERVER ${serverNumber}` : ''}</small>${callout}`;
    const touch = typeof document !== 'undefined' && document.documentElement.classList.contains('is-touch');
    this.e.serveHint.innerHTML = humanServing && touch
      ? 'Swipe toward the service box to serve · curve the swipe for a spin serve'
      : humanServing && !this.online
      ? 'Aim at the service box · <b>J</b> drive · <b>K</b> soft · <b>L</b> lob · <b>I</b> spin serve · <b>Shift</b> for power'
      : this.online && serverSide === this.localSide
        ? 'Aim at the service box · <b>J K L I</b> to serve'
        : '';
    this.e.serve.classList.add('show');
  }

  hideServeCall() { this.e.serve.classList.remove('show'); }

  clearFeedback() {
    for (const d of this.e.feed.children) d.classList.add('out');
  }

  feedback(title, quality, color = '#ffffff', speed = 0) {
    if (this.attract) return;
    const div = document.createElement('div');
    div.className = 'fb';
    div.style.setProperty('--accent', color);
    const mph = speed > 0 ? `<span class="mph">${Math.round(speed * MPH)}<small>MPH</small></span>` : '';
    div.innerHTML = `<span class="t">${title}</span>${quality ? `<span class="q">${quality}</span>` : ''}${mph}`;
    this.e.feed.prepend(div);
    while (this.e.feed.children.length > 3) this.e.feed.lastChild.remove();
    setTimeout(() => div.classList.add('out'), 1700);
    setTimeout(() => div.remove(), 2200);
  }

  // The timing grade, big in the middle of the screen for a moment.
  grade(text, color = '#7dffa0', name = '', big = false) {
    if (this.attract) return;
    const el = this.e.grade || (this.e.grade = $('grade'));
    if (!el) return;
    el.querySelector('.g').textContent = text;
    el.querySelector('.n').textContent = name;
    el.style.setProperty('--gc', color);
    el.classList.remove('go');
    el.classList.toggle('big', big);
    void el.offsetWidth;
    el.classList.add('go');
  }

  // Key chips under the aim: what J / K / L / I would play right now.
  shotKeys(game) {
    const el = this.e.keys || (this.e.keys = $('shot-keys'));
    if (!el) return;
    const ctx = this.attract || !game || game.paused ? null : previewContext(game);
    const show = !!ctx && !ctx.committed;
    if (show !== this._keysShown) { el.classList.toggle('show', show); this._keysShown = show; }
    if (!show) return;
    const attack = !!game.uiAttack && !ctx.serve;
    const items = FAMILY_ORDER.map((f) => [f, previewName(ctx, f, attack), previewRisk(ctx, f, attack) > 0.35]);
    const sig = `${ctx.serve}|${attack}|${items.map((i) => i[1] + i[2]).join(',')}`;
    if (sig !== this._keysSig) {
      this._keysSig = sig;
      el.innerHTML = items.map(([f, n, r]) => `<span class="k${r ? ' risky' : ''}"><b>${PRIMARY_KEY[f]}</b>${esc(n)}</span>`).join('');
      el.classList.toggle('attack', attack);
      el.classList.toggle('serve', !!ctx.serve);
    }
    const w = game.timingScale?.() || 1;
    el.classList.toggle('now', !ctx.serve && ctx.dt !== undefined && Math.abs(ctx.dt) < 0.05 * w);
    const p = this.world?.toScreen?.(ctx.target.x, 0, ctx.target.z);
    if (p) {
      const x = Math.max(150, Math.min(window.innerWidth - 150, p.x)), y = Math.max(60, Math.min(window.innerHeight - 90, p.y));
      el.style.setProperty('--sx', `${x.toFixed(1)}px`);
      el.style.setProperty('--sy', `${y.toFixed(1)}px`);
    }
  }

  flash(text) {
    if (this.attract) return;
    const f = this.e.flash;
    f.textContent = text;
    f.classList.remove('show');
    void f.offsetWidth;
    f.classList.add('show');
  }

  indicators(letBounce, kitchen) {
    if (this.attract) { letBounce = false; kitchen = false; }
    this.e.bounce.classList.toggle('on', letBounce);
    this.e.kitchen.classList.toggle('on', kitchen);
  }

  replayHint(show) {
    if (this.attract) show = false;
    this.e.hint.innerHTML = show ? '<b>V</b> replay &nbsp;·&nbsp; <b>Enter</b> or click to skip ahead' : '';
    this.e.hint.classList.toggle('show', !!show);
  }

  replay(on) {
    document.body.classList.toggle('replaying', !!on);
    if (on) this.replayHint(false);
    else if (this.e.hint) this.e.hint.classList.remove('show');
  }

  // TV caption under the close-up of the point's winner.
  lowerThird(info) {
    const el = this.e.lower;
    if (this.attract || !info) { el.classList.remove('show'); return; }
    el.style.setProperty('--team', `var(--${info.side})`);
    el.querySelector('.nm').textContent = info.name;
    el.querySelector('.st').innerHTML = info.stat;
    el.classList.add('show');
  }

  // Broadcast wipe in and out of replays; the cut happens behind it.
  wipe() {
    const w = this.e.wipe;
    w.classList.remove('go');
    void w.offsetWidth;
    w.classList.add('go');
  }

  // ------------------------------------------------------------------ end of match
  matchOver(game) {
    if (this.attract) return;
    const m = game.match, s = game.stats;
    const youWon = m.winner === (this.online ? this.localSide : 'near');
    $('over-title').textContent = youWon ? 'YOU WIN' : this.online ? `${this.onlineName(m.winner, 0)} WINS` : `${(this.plates?.far || 'OPPONENTS').split(' ').pop().toUpperCase()} WINS`;
    $('over-title').style.color = youWon ? '#7dffa0' : '#ff7a6b';
    $('over-sub').textContent = this.online ? `Online ${game.doubles ? 'doubles · AI partners' : 'singles'} · ${m.bestOf > 1 ? `best of ${m.bestOf} · games to ${m.target}` : `game to ${m.target} · win by ${m.winBy}`}`
      : `${this.plates?.event ? this.plates.event + ' · ' : ''}${game.doubles ? 'Doubles' : game.diff.name + ' opponent'} · ${m.bestOf > 1 ? `best of ${m.bestOf}` : 'one game to 11'}`;
    $('over-games').innerHTML = m.history
      .map((g, i) => `<span class="${(g.near > g.far) === (!this.online || this.localSide === 'near') ? 'w' : 'l'}">G${i + 1} <b>${g.near}–${g.far}</b></span>`)
      .join('');
    const rows = [
      ['Rallies won', s.near.rallies, s.far.rallies],
      ['Winners', s.near.winners, s.far.winners],
      ['Aces', s.near.aces, s.far.aces],
      ['Errors', s.near.errors, s.far.errors],
      ['Faults', s.near.faults, s.far.faults],
      ['Shots played', s.near.shots, s.far.shots],
      ['Fastest shot', `${Math.round(s.near.fastest * MPH)} mph`, `${Math.round(s.far.fastest * MPH)} mph`],
    ];
    $('over-stats').innerHTML =
      `<tr><th></th><th class="you">${this.online ? esc(this.onlineName('near', 0)) : esc((this.plates?.near || 'YOU').toUpperCase())}</th><th class="rivals">${this.online ? esc(this.onlineName('far', 0)) : esc((this.plates?.far || 'OPPONENTS').toUpperCase())}</th></tr>` +
      rows.map(([k, a, b]) => `<tr><td>${k}</td><td>${a}</td><td>${b}</td></tr>`).join('') +
      `<tr class="span"><td>Longest rally</td><td colspan="2">${s.longest} shots</td></tr>`;
    this.e.over.classList.add('show');
    this.hideServeCall();
    this.replayHint(false);
  }

  update(dt, game) {
    if (this.callTimer > 0) {
      this.callTimer -= dt;
      if (this.callTimer <= 0) this.e.call.classList.remove('show');
    }
    this.power(this.attract || !game ? null : game.chargeView());
    this.shotKeys(game);
  }

  // Power meter: fills while you hold, freezes when you let go.
  power(view) {
    const el = this.e.power || (this.e.power = $('power'));
    if (!el) return;
    // one press per shot: just name the shot you've chosen, no power bar
    const show = !!view && view.active;
    if (show !== this._powerShown) { el.classList.toggle('show', show); this._powerShown = show; }
    if (!view) return;
    const pct = Math.round(view.power * 100);
    if (pct !== this._pct) {
      this._pct = pct;
      el.style.setProperty('--p', `${pct}%`);
      el.style.setProperty('--pc', view.power < 0.35 ? '#7dffa0' : view.power < 0.7 ? '#ffe14d' : '#ff7a4a');
    }
    const label = view.cue === 'now' ? 'NOW' : view.label ? view.label.toUpperCase() : 'DRIVE · SOFT · LOB · CHOP';
    if (view.cue !== this._cue) { this._cue = view.cue; el.classList.toggle('cue', view.cue === 'now'); }
    if (label !== this._plabel) { this._plabel = label; el.querySelector('.pw-label').textContent = label; }
    el.classList.toggle('idle', !view.active);
    el.classList.toggle('locked', view.active && !view.holding);
  }

  hideTransient() {
    this.e.call.classList.remove('show');
    this.hideServeCall();
    this.replayHint(false);
    this.lowerThird(null);
    this.indicators(false, false);
    this.e.feed.innerHTML = '';
  }
}

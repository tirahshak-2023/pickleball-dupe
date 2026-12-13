import { previewContext, previewName, previewRisk } from './preview.js';
import { PRIMARY_KEY, FAMILY_ORDER } from './input.js';

const $ = (id) => document.getElementById(id);
const MPH = 2.237;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);

// The toss, timeout and gesture pieces are built at runtime (index.html is unchanged).
const TOSS_WORDS = { heads: 'Heads', tails: 'Tails', serve: 'Serve', receive: 'Receive', defer: 'Defer' };
const TIMEOUT_TITLES = { default: 'TIME OUT', player: 'TIME OUT', medical: 'MEDICAL TIME OUT', between: 'BETWEEN GAMES' };
const GESTURE_WORDS = { clap: 'Clap', thumbs: 'Thumbs up', gg: 'Good game', sorry: 'Sorry', nice: 'Nice shot', letsgo: "Let's go" };
const GESTURE_SECS = 2.6; // how long a gesture stays on screen
const MATCH_UI_CSS = `
.mu-panel { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); min-width: 300px; max-width: 92vw; display: none;
  padding: 14px 18px; border-radius: 10px; background: rgba(10, 16, 26, 0.86); color: #fff; text-align: center; z-index: 40; pointer-events: auto;
  font: 600 15px/1.35 system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4); }
.mu-panel.show { display: block; }
.mu-title { font-size: 13px; letter-spacing: 0.14em; color: #dcf54a; }
.mu-line { margin-top: 4px; }
.mu-timer { margin-top: 4px; font-size: 22px; font-variant-numeric: tabular-nums; }
.mu-timer:empty { display: none; }
.mu-buttons { margin-top: 10px; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.mu-panel button { font: 700 14px system-ui, sans-serif; padding: 9px 16px; border-radius: 7px; border: 0; background: #dcf54a; color: #10151d; cursor: pointer; }
.mu-panel button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.mu-panel button[hidden] { display: none; }
#timeout-notes { margin-top: 8px; text-align: left; font-weight: 500; }
#timeout-notes:empty { display: none; }
#timeout-notes p { margin: 4px 0 0; }
.sb-to { font-size: 11px; opacity: 0.85; margin: 0 6px; letter-spacing: 0.06em; }
.sb-to:empty { display: none; }
#gesture-feed { position: absolute; right: 22px; top: 120px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; z-index: 40; pointer-events: none; }
#gesture-feed div { padding: 6px 12px; border-radius: 16px; background: rgba(10, 16, 26, 0.8); color: #fff; font: 600 14px system-ui, sans-serif; }
`;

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
      caption: $('caption'),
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
    this.game = game;
    this.hideMatchUi();
    if (this.ui) this.ui.counterSig = null;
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
    this.e.over?.classList.remove('show');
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
      : this.online && humanServing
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

  // A subtitle for a voice: who ('umpire' | 'play' | 'colour') and what they say, for about as long as they say it.
  caption(who, text, secs = 2) {
    const c = this.e.caption;
    if (!c || this.attract) return;
    c.className = `show ${who}`;
    c.firstChild.textContent = who === 'umpire' ? 'Umpire' : 'Commentary';
    c.lastChild.textContent = text ? text[0].toUpperCase() + text.slice(1) : '';
    clearTimeout(this.captionTimer);
    this.captionTimer = setTimeout(() => { c.className = ''; }, (secs + 0.9) * 1000);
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

  // ------------------------------------------------------------------ toss, timeouts, gestures
  // Ids: #toss-panel (#toss-title, #toss-line, #toss-timer, #toss-buttons),
  // #timeout-panel (#timeout-title, #timeout-timer, #timeout-notes,
  // #timeout-resume), #sb-to-near / #sb-to-far (timeouts left) and #gesture-feed.
  buildMatchUi() {
    if (this.ui !== undefined || typeof document === 'undefined') return this.ui || null;
    const root = this.e.hud || document.body;
    if (!root) return null;
    const make = (tag, id, cls, parent) => {
      const el = document.createElement(tag);
      if (id) el.id = id;
      if (cls) el.className = cls;
      parent.appendChild(el);
      return el;
    };
    if (!$('match-ui-style')) make('style', 'match-ui-style', null, document.head).textContent = MATCH_UI_CSS;
    const toss = make('div', 'toss-panel', 'mu-panel', root);
    toss.setAttribute('role', 'dialog');
    toss.setAttribute('aria-labelledby', 'toss-title');
    const ui = {
      toss, tossTitle: make('div', 'toss-title', 'mu-title', toss), tossLine: make('div', 'toss-line', 'mu-line', toss),
      tossTimer: make('div', 'toss-timer', 'mu-timer', toss), tossButtons: make('div', 'toss-buttons', 'mu-buttons', toss),
      timeout: make('div', 'timeout-panel', 'mu-panel', root), counters: {}, gestures: make('div', 'gesture-feed', null, root),
      tossSig: '', timeoutSig: '', counterSig: '',
    };
    ui.timeout.setAttribute('role', 'dialog');
    ui.timeout.setAttribute('aria-labelledby', 'timeout-title');
    ui.timeoutTitle = make('div', 'timeout-title', 'mu-title', ui.timeout);
    ui.timeoutLine = make('div', 'timeout-line', 'mu-line', ui.timeout);
    ui.timeoutTimer = make('div', 'timeout-timer', 'mu-timer', ui.timeout);
    ui.timeoutNotes = make('div', 'timeout-notes', null, ui.timeout);
    const row = make('div', null, 'mu-buttons', ui.timeout);
    ui.resume = make('button', 'timeout-resume', null, row);
    ui.resume.type = 'button';
    ui.resume.textContent = 'Resume';
    ui.resume.addEventListener('click', () => this.game?.resumeTimeout?.());
    ui.gestures.setAttribute('aria-live', 'polite');
    // a press on a panel is the panel's, never the court's (no skip, no shot)
    for (const el of [toss, ui.timeout]) {
      for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click']) el.addEventListener(type, (ev) => ev.stopPropagation());
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation(); });
    }
    for (const side of ['near', 'far']) {
      const r = this.e[side];
      if (!r) continue;
      const span = document.createElement('span');
      span.id = `sb-to-${side}`;
      span.className = 'sb-to';
      r.insertBefore(span, r.querySelector('.sb-games'));
      ui.counters[side] = span;
    }
    this.ui = ui;
    return ui;
  }

  // Every frame: the toss prompt, the timeout panel and the counters follow the match.
  matchUi(game) {
    if (typeof document === 'undefined') return;
    if (game) this.game = game;
    if (this.attract || !game?.match) { this.hideMatchUi(); return; }
    const ui = this.buildMatchUi();
    if (!ui) return;
    this.renderToss(ui, game.tossView?.(), game);
    this.renderTimeout(ui, game.timeoutView?.(), game);
    const left = game.timeoutsLeft?.();
    const sig = left ? `${left.near}|${left.far}` : '';
    if (sig !== ui.counterSig) {
      ui.counterSig = sig;
      for (const side of ['near', 'far']) {
        const el = ui.counters[side];
        if (!el) continue;
        el.textContent = left ? `TO ${left[side]}` : '';
        el.setAttribute('aria-label', left ? `${left[side]} timeout${left[side] === 1 ? '' : 's'} left` : '');
      }
    }
  }

  hideMatchUi() {
    const ui = this.ui;
    if (!ui) return;
    ui.toss.classList.remove('show');
    ui.timeout.classList.remove('show');
    ui.tossSig = ui.timeoutSig = '';
  }
  // The toss prompt: shown only when it is this person's call or choice.
  renderToss(ui, v, game) {
    const show = !!v && v.active && v.ceremony && !!v.prompt;
    if (!show) {
      if (ui.tossSig) { ui.tossSig = ''; ui.toss.classList.remove('show'); }
      return;
    }
    const left = v.secondsLeft === null ? '' : String(Math.ceil(v.secondsLeft));
    if (ui.tossTimer.textContent !== left) ui.tossTimer.textContent = left;
    const opts = v.prompt === 'call' ? ['heads', 'tails'] : v.options;
    const sig = `${v.prompt}|${opts.join()}|${v.prompted}|${v.picks.length}`;
    if (sig === ui.tossSig) return;
    ui.tossSig = sig;
    const first = v.picks.length === 0 || v.picks.every((p) => p.choice === 'defer');
    ui.tossTitle.textContent = v.prompt === 'call' ? 'CALL THE TOSS' : first ? 'YOU WON THE TOSS' : 'YOUR PICK';
    ui.tossLine.textContent = v.prompt === 'call' ? v.prompted ? 'The umpire asks again: heads or tails?' : 'Heads or tails?'
      : first ? 'Serve, receive, choose an end, or defer.' : 'Take what is left.';
    ui.tossButtons.textContent = '';
    for (const o of opts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.choice = o;
      // ends are named from where you stand now (the toss is played at the starting ends)
      b.textContent = TOSS_WORDS[o] || (o.slice(4) === v.ends?.[v.local] ? 'This end' : 'Other end');
      b.addEventListener('click', () => (v.prompt === 'call' ? game.tossCall?.(o) : game.tossChoose?.(o)));
      ui.tossButtons.appendChild(b);
    }
    ui.toss.classList.add('show');
    ui.tossButtons.firstChild?.focus?.({ preventScroll: true });
  }

  // The timeout panel: title, clock, notes (a coach or analyst fills them), resume.
  renderTimeout(ui, t, game) {
    if (!t) {
      if (ui.timeoutSig) { ui.timeoutSig = ''; ui.timeout.classList.remove('show'); }
      return;
    }
    const s = Math.ceil(t.left);
    const clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (ui.timeoutTimer.textContent !== clock) ui.timeoutTimer.textContent = clock;
    ui.resume.hidden = !t.canResume;
    const sig = `${t.kind}|${t.side}|${t.game}|${t.at.near}-${t.at.far}`;
    if (sig === ui.timeoutSig) return;
    ui.timeoutSig = sig;
    ui.timeoutTitle.textContent = TIMEOUT_TITLES[t.kind] || 'TIME OUT';
    const who = t.side ? game.who?.(t.side) || t.side : null;
    ui.timeoutLine.textContent = t.kind === 'between' ? `Game ${t.game} is over · change ends`
      : t.kind === 'default' ? `Score ${t.at.near}-${t.at.far}` : who || '';
    ui.timeoutNotes.textContent = '';
    ui.timeout.classList.add('show');
  }

  // What a coach or analyst points out during a timeout: a list of short lines.
  timeoutNotes(lines = []) {
    const ui = this.buildMatchUi();
    if (!ui) return;
    ui.timeoutNotes.textContent = '';
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = typeof line === 'string' ? line : `${line.title ? `${line.title}: ` : ''}${line.text || ''}`;
      ui.timeoutNotes.appendChild(p);
    }
  }

  // A preset gesture from another player (or your own), online only.
  gesture({ name = 'PLAYER', gesture, mine = false } = {}) {
    if (this.attract) return;
    const ui = this.buildMatchUi();
    if (!ui || !GESTURE_WORDS[gesture]) return;
    const div = document.createElement('div');
    div.textContent = `${mine ? 'You' : name}: ${GESTURE_WORDS[gesture]}`;
    ui.gestures.prepend(div);
    while (ui.gestures.children.length > 3) ui.gestures.lastChild.remove();
    setTimeout(() => div.remove(), GESTURE_SECS * 1000);
  }

  // ------------------------------------------------------------------ end of match
  matchOver(game) {
    if (this.attract) return;
    // the menus' results screen shows the end of the match; without the old #over card there is nothing to fill
    if (!this.e.over) { this.hideServeCall(); this.replayHint(false); return; }
    const m = game.match, s = game.stats;
    const youWon = m.winner === (this.online ? this.localSide : 'near');
    $('over-title').textContent = youWon ? 'YOU WIN' : this.online ? `${this.onlineName(m.winner, 0)} WINS` : `${(this.plates?.far || 'OPPONENTS').split(' ').pop().toUpperCase()} WINS`;
    $('over-title').style.color = youWon ? '#7dffa0' : '#ff7a6b';
    $('over-sub').textContent = this.online ? `Online ${game.doubles ? 'doubles · AI partners' : 'singles'} · ${m.bestOf > 1 ? `best of ${m.bestOf} · games to ${m.target}` : `game to ${m.target} · win by ${m.winBy}`}`
      : `${this.plates?.event ? this.plates.event + ' · ' : ''}${game.doubles ? 'Doubles' : game.diff.name + ' opponent'} · ${m.bestOf > 1 ? `best of ${m.bestOf} · games to ${m.target}` : `one game to ${m.target}`}`;
    if (game.forfeited) $('over-sub').textContent += ` · ${game.endReason === 'disconnect' ? 'disconnected' : 'retired'}: ${game.forfeited === (this.online ? this.localSide : 'near') ? 'you' : 'opponents'}`;
    $('over-games').innerHTML = (game.gamesPlayed?.() || m.history)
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
    this.matchUi(game);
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
    this.hideMatchUi();
  }
}

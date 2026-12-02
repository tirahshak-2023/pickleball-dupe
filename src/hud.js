const $ = (id) => document.getElementById(id);
const MPH = 2.237;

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
      const nearName = this.localSide === 'near' ? 'YOU' : 'OPPONENT';
      const farName = this.localSide === 'far' ? 'YOU' : 'OPPONENT';
      this.e.nearName.innerHTML = game.doubles ? `${nearName}<small>+ PARTNER</small>` : nearName;
      this.e.farName.innerHTML = game.doubles ? `${farName}<small>+ PARTNER</small>` : farName;
    } else {
      const d = game.diff ? game.diff.name.toUpperCase() : '';
      this.e.nearName.innerHTML = game.doubles ? 'YOU<small>+ PARTNER</small>' : 'YOU';
      this.e.farName.innerHTML = game.doubles ? 'RIVALS<small>DOUBLES</small>' : `RIVALS<small>${d}</small>`;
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

  score(game) {
    const m = game.match;
    if (!m) return;
    this.world?.drawScoreboard(m.score, m.server, m.doubles, m.serverNumber);
    const fmt = m.bestOf > 1 ? `GAME ${m.gameNo} · BEST OF ${m.bestOf}` : m.doubles ? 'DOUBLES · GAME TO 11 · WIN BY 2' : 'GAME TO 11 · WIN BY 2';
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
      ? serverSide !== this.localSide ? 'OPPONENT SERVING' : serverPlayer === 0 ? 'YOUR SERVE' : 'PARTNER SERVING'
      : humanServing ? 'YOUR SERVE' : serverSide === 'near' ? 'PARTNER SERVING' : 'RIVALS SERVING';
    this.e.serveScore.innerHTML = `<small>${serverLabel}${serverNumber > 1 ? ` · SERVER ${serverNumber}` : ''}</small>${callout}`;
    this.e.serveHint.innerHTML = humanServing && !this.online
      ? 'Point at the box, <b>hold</b> the mouse button to build power, <b>release</b> to serve. Keys: arrows + hold <b>Space</b>.'
      : this.online && serverSide === this.localSide
        ? 'Hold to build power, then release to serve.'
        : '';
    this.e.serve.classList.add('show');
  }

  hideServeCall() { this.e.serve.classList.remove('show'); }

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
    this.e.hint.innerHTML = show ? '<b>R</b> replay &nbsp;·&nbsp; <b>Enter</b> or click to skip ahead' : '';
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
    $('over-title').textContent = youWon ? 'YOU WIN' : this.online ? 'OPPONENT WINS' : 'RIVALS WIN';
    $('over-title').style.color = youWon ? '#7dffa0' : '#ff7a6b';
    $('over-sub').textContent = this.online ? `${game.doubles ? 'Online partner match' : 'Online singles'} · one game to 11`
      : `${game.doubles ? 'Doubles' : game.diff.name + ' opponent'} · ${m.bestOf > 1 ? `best of ${m.bestOf}` : 'one game to 11'}`;
    $('over-games').innerHTML = m.history
      .map((g, i) => `<span class="${g.near > g.far ? 'w' : 'l'}">G${i + 1} <b>${g.near}–${g.far}</b></span>`)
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
      `<tr><th></th><th class="you">${this.online && this.localSide === 'far' ? 'OPPONENT' : 'YOU'}</th><th class="rivals">${this.online && this.localSide === 'far' ? 'YOU' : this.online ? 'OPPONENT' : 'RIVALS'}</th></tr>` +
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
  }

  // Power meter: fills while you hold, freezes when you let go.
  power(view) {
    const el = this.e.power || (this.e.power = $('power'));
    if (!el) return;
    const show = !!view;
    if (show !== this._powerShown) { el.classList.toggle('show', show); this._powerShown = show; }
    if (!view) return;
    const pct = Math.round(view.power * 100);
    if (pct !== this._pct) {
      this._pct = pct;
      el.style.setProperty('--p', `${pct}%`);
      el.style.setProperty('--pc', view.power < 0.35 ? '#7dffa0' : view.power < 0.7 ? '#ffe14d' : '#ff7a4a');
    }
    const label = view.cue === 'now' ? 'RELEASE!' : view.label ? view.label.toUpperCase() : 'DRIVE · SLICE · LOB';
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

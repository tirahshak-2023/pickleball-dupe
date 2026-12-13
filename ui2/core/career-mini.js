// Career training sessions you can play (owner: every session type has its own small game; "Just do it" skips it).
// A score from 0 to 1 goes back to the career (CA.sessionResult): a great session adds a little to what it builds,
// a poor one takes a little away. The lift game can end in a slip (poor form), which the body remembers.
// Three kinds of play run every game:
//   timing:  press when the moving marker is in the green band (intervals, rhythm, lift, breath)
//   targets: tap the right things before they fade, leave the wrong ones (targets, roller, focus)
//   choice:  answer a call: a direction, a pattern, the right feed (ladder, film, feed)
// Art: each game has an [data-art] slot with a plain SVG the owner's art can replace.
(() => {
  const S = PB.S;
  const ART = {
    court: '<svg viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" fill="none" stroke="currentColor" stroke-width="3"/><path d="M60 4v72M4 28h112M4 52h112" stroke="currentColor" stroke-width="2" opacity=".6"/></svg>',
    bar: '<svg viewBox="0 0 120 80"><rect x="10" y="36" width="100" height="8" rx="3" fill="currentColor"/><rect x="14" y="20" width="12" height="40" rx="3" fill="currentColor"/><rect x="94" y="20" width="12" height="40" rx="3" fill="currentColor"/></svg>',
    lung: '<svg viewBox="0 0 120 80"><circle cx="60" cy="40" r="30" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="60" cy="40" r="12" fill="currentColor" opacity=".5"/></svg>',
    note: '<svg viewBox="0 0 120 80"><path d="M44 60V18l40-8v42" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="36" cy="60" r="9" fill="currentColor"/><circle cx="76" cy="52" r="9" fill="currentColor"/></svg>',
    body: '<svg viewBox="0 0 120 80"><circle cx="60" cy="14" r="9" fill="currentColor"/><path d="M60 24v30M60 54l-14 22M60 54l14 22M42 34h36" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>',
    eye: '<svg viewBox="0 0 120 80"><path d="M10 40q50-40 100 0q-50 40-100 0z" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="60" cy="40" r="12" fill="currentColor"/></svg>',
    film: '<svg viewBox="0 0 120 80"><rect x="10" y="12" width="100" height="56" rx="6" fill="none" stroke="currentColor" stroke-width="4"/><path d="M52 28l22 12-22 12z" fill="currentColor"/></svg>',
    feet: '<svg viewBox="0 0 120 80"><path d="M20 10h80M20 30h80M20 50h80M20 70h80M20 10v60M100 10v60" stroke="currentColor" stroke-width="3"/><ellipse cx="45" cy="40" rx="7" ry="11" fill="currentColor"/><ellipse cx="75" cy="20" rx="7" ry="11" fill="currentColor"/></svg>',
    ball: '<svg viewBox="0 0 120 80"><circle cx="60" cy="40" r="22" fill="currentColor"/><circle cx="52" cy="34" r="3" fill="#000" opacity=".4"/><circle cx="66" cy="46" r="3" fill="#000" opacity=".4"/><circle cx="68" cy="32" r="3" fill="#000" opacity=".4"/></svg>',
  };
  // what each game is, in a line, and how it plays
  const GAMES = {
    intervals: { name: 'Interval sprints', art: 'court', kind: 'timing', how: 'Press Space (or tap) as the marker crosses the green band. Eight sprints.', reps: 8, speed: 1.15, band: 0.16 },
    rhythm: { name: 'Dance cardio', art: 'note', kind: 'timing', how: 'Press on the beat, as the marker reaches the green band. Ten beats.', reps: 10, speed: 1.5, band: 0.14 },
    lift: { name: 'Strength sets', art: 'bar', kind: 'timing', how: 'Press to finish each lift in the green band. Pressing in the red is a slip in form.', reps: 6, speed: 0.95, band: 0.2, slip: true },
    breath: { name: 'Breathing and stretching', art: 'lung', kind: 'timing', how: 'Press as each breath reaches the top. Slow and steady. Six breaths.', reps: 6, speed: 0.6, band: 0.22 },
    targets: { name: 'Target practice', art: 'court', kind: 'targets', how: 'Tap each target before it fades. Twelve targets.', count: 12, life: 1500, bad: 0 },
    roller: { name: 'Foam roller', art: 'body', kind: 'targets', how: 'Find the tight spots and roll them out (tap them). Ten spots.', count: 10, life: 2200, bad: 0 },
    focus: { name: 'Focus work', art: 'eye', kind: 'targets', how: 'Tap the ball only. Leave the distractions alone.', count: 14, life: 1300, bad: 0.35 },
    ladder: { name: 'Footwork ladder', art: 'feet', kind: 'choice', how: 'Step where the call says, fast. Arrow keys or the buttons.', rounds: 12, time: 1600, choices: [['up', '▲ Up'], ['left', '◀ Left'], ['right', 'Right ▶'], ['down', '▼ Down']] },
    film: { name: 'Film study', art: 'film', kind: 'choice', how: 'Watch the rally, then name the shot that keeps coming. Six clips.', rounds: 6, time: 5000, choices: [['dink', 'Dink'], ['drive', 'Drive'], ['lob', 'Lob'], ['drop', 'Drop']], film: true },
    feed: { name: 'Feeding your students', art: 'ball', kind: 'choice', how: 'Your student calls the drill: feed the ball they need. Eight feeds.', rounds: 8, time: 2600, choices: [['dink', 'Soft dink'], ['drive', 'Fast drive'], ['lob', 'High lob'], ['drop', 'Third-shot drop']], feed: true },
  };
  const FEED_CALL = { dink: ['Short and soft, please', 'Kitchen work!'], drive: ['Give me pace', 'Fast one at my body'], lob: ['Over my head', 'Make me run back'], drop: ['Drop it in', 'Make me reset'] };
  PB.miniGames = GAMES;
  let M = null; // the running game: { id, g, done, score, slip, onDone, ... }

  const stop = () => { if (!M) return; M.stage?.destroy?.(); M.stage = null; (M.timers || []).forEach((t) => { clearTimeout(t); clearInterval(t); }); if (M.raf) cancelAnimationFrame(M.raf); M.timers = []; };
  const T = (ms, fn) => { const t = setTimeout(fn, ms); M.timers.push(t); return t; };
  const box = () => document.querySelector('#overlay .rm-play');
  const word = (s) => (s >= 0.85 ? 'A great session' : s >= 0.6 ? 'A good session' : s >= 0.35 ? 'An ordinary session' : 'A poor session');

  // Open a game. onDone({ score, slip }) runs when the player presses Done.
  PB.mini = (id, onDone, o = {}) => {
    const g = GAMES[id]; if (!g) return;
    stop();
    M = { id, g, onDone, title: o.title || g.name, by: o.by || null, started: false, done: false, score: 0, slip: false, timers: [], hits: 0, tries: 0 };
    PB.openSheet('rcMini', {});
  };
  PB.sheet('rcMini', {
    kind: 'modal', cls: 'rm-sheet',
    render() {
      if (!M) return '';
      const g = M.g;
      const head = `<div class="rm-h"><span class="rm-art" data-art="${M.id}">${ART[g.art]}</span><div><small>Training session${M.by ? ` · with ${esc(M.by)}` : ''}</small><h3>${esc(M.title)}</h3><p>${esc(g.how)}</p></div></div>`;
      if (M.done) {
        return `<div class="rm-wrap"><div class="rm-stage"><canvas class="rm-cv" width="420" height="590"></canvas><b class="rm-pose"></b></div><div class="rm-side">${head}<div class="rm-res"><b>${word(M.score)}</b><p>${M.slip ? 'One lift went wrong: your form slipped. Your back felt it.' : M.score >= 0.6 ? 'It shows in what the session builds.' : 'The session still counts, just for a little less.'}</p></div>
          <div class="mact">${K.btn('Done', { k: 'pri', act: 'rcMiniDone', primary: true })}</div></div></div>`;
      }
      return `<div class="rm-wrap"><div class="rm-stage"><canvas class="rm-cv" width="420" height="590"></canvas><b class="rm-pose"></b></div>
        <div class="rm-side">${head}<div class="rm-play rm-${g.kind}" tabindex="0">${M.started ? '' : '<p class="rm-wait">Press Start: your player does every rep you do.</p>'}</div>
        <div class="mact"><button class="btn ghost" data-act="rcMiniQuit">Stop, just do it</button>${M.started ? '' : K.btn('Start', { k: 'pri', act: 'rcMiniGo', primary: true })}</div></div></div>`;
    },
    after() { stage(); if (M && M.started && !M.done) draw(); },
    leave() { stop(); M?.stage?.destroy(); },
  });
  PB.acts.rcMiniGo = () => { M.started = true; PB.refreshSheet(); begin(); return false; };
  PB.acts.rcMiniQuit = () => { stop(); M = null; PB.closeOverlay(true); return false; };
  PB.acts.rcMiniDone = () => { const m = M; stop(); M = null; PB.closeOverlay(true); m.onDone?.({ score: m.score, slip: m.slip }); PB.refresh(); return false; };
  const finish = (score, slip = false) => { stop(); M.done = true; M.score = PB.clamp(score, 0, 1); M.slip = slip; PB.sfx(score >= 0.6 ? 'win' : 'tick'); PB.refreshSheet(); };

  const begin = () => ({ timing, targets, choice })[M.g.kind]();
  // the player doing the session: the game's own 3D athlete in your look (src/ui2/portrait.js activity)
  const stage = () => {
    const cv = document.querySelector('#overlay .rm-cv'); if (!M || !cv || !window.PB3D?.activity) return;
    M.stage?.destroy();
    try { M.stage = PB3D.activity(cv, { look: G.myLook(), name: (G.profile().name || 'YOU').slice(0, 10), number: '7' }, M.id, { view: 'full', w: 420, h: 590, turn: -0.25 }); } catch (e) { M.stage = null; }
    pose();
  };
  const pose = () => { const el = document.querySelector('#overlay .rm-pose'); if (el && M?.stage) el.textContent = M.stage.name || ''; };
  const move = (fn) => { try { fn(M?.stage); } catch (e) { /* the picture is extra */ } setTimeout(pose, 30); };
  const draw = () => {};

  // ---- timing: a marker sweeps back and forth; press in the band
  function timing() {
    const g = M.g, el = box(); if (!el) return;
    el.innerHTML = `<div class="rm-track"><i class="rm-band"></i><i class="rm-mark"></i></div><p class="rm-count"></p><button class="btn sec rm-press">Press</button>`;
    const band = el.querySelector('.rm-band'), mark = el.querySelector('.rm-mark'), count = el.querySelector('.rm-count');
    let rep = 0, hits = 0, slip = false, t0 = performance.now(), centre = 0.5;
    const place = () => { centre = 0.25 + Math.random() * 0.5; band.style.left = `${(centre - g.band / 2) * 100}%`; band.style.width = `${g.band * 100}%`; };
    const pos = () => { const t = (performance.now() - t0) / 1000 * g.speed; const p = t % 2; return p < 1 ? p : 2 - p; };
    const loop = () => { if (!M || M.done) return; const x = pos(); mark.style.left = `${x * 100}%`; M.stage?.level(x); M.raf = requestAnimationFrame(loop); };
    const press = () => {
      if (!M || M.done) return;
      const d = Math.abs(pos() - centre);
      const ok = d <= g.band / 2, near = d <= g.band;
      if (ok) hits++; else if (near) hits += 0.5;
      if (g.slip && !near && d > 0.3) slip = true;
      PB.sfx(ok ? 'perfect' : near ? 'tick' : 'bad');
      el.classList.remove('hit', 'miss'); void el.offsetWidth; el.classList.add(ok ? 'hit' : 'miss');
      rep++; count.textContent = `${rep} of ${g.reps}`;
      move((st) => st?.beat(ok));
      if (rep >= g.reps) return finish(hits / g.reps, slip);
      place();
    };
    place(); count.textContent = `0 of ${g.reps}`; loop();
    el.querySelector('.rm-press').addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
    M.key = (e) => { if (e.code === 'Space' || e.code === 'Enter') { press(); return false; } };
  }

  // ---- targets: things pop up; tap the good ones, leave the bad ones
  function targets() {
    const g = M.g, el = box(); if (!el) return;
    el.innerHTML = `<div class="rm-field">${ART[g.art]}</div><p class="rm-count"></p>`;
    const field = el.querySelector('.rm-field'), count = el.querySelector('.rm-count');
    let n = 0, good = 0, goodSeen = 0, badTapped = 0;
    const spawn = () => {
      if (!M || M.done) return;
      if (n >= g.count) return T(g.life, () => finish(PB.clamp((good - badTapped) / Math.max(1, goodSeen), 0, 1)));
      n++;
      const bad = Math.random() < g.bad;
      if (!bad) goodSeen++;
      const b = document.createElement('button');
      b.className = `rm-t ${bad ? 'bad' : ''}`; b.setAttribute('aria-label', bad ? 'Distraction' : 'Target');
      b.style.left = `${8 + Math.random() * 80}%`; b.style.top = `${10 + Math.random() * 70}%`;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (b.dataset.gone) return; b.dataset.gone = 1; if (bad) { badTapped++; PB.sfx('bad'); } else { good++; PB.sfx('perfect'); move((st) => st?.beat(true)); } b.classList.add('got'); setTimeout(() => b.remove(), 200); });
      field.append(b);
      T(g.life, () => { b.dataset.gone = 1; b.classList.add('out'); setTimeout(() => b.remove(), 200); });
      count.textContent = `${n} of ${g.count}`;
      T(g.life * 0.6, spawn);
    };
    spawn();
    M.key = null;
  }

  // ---- choice: a call, then pick the answer before the time runs out
  function choice() {
    const g = M.g, el = box(); if (!el) return;
    el.innerHTML = `<div class="rm-call"></div><div class="rm-clock"><i></i></div><div class="rm-opts">${g.choices.map(([id, l]) => `<button class="btn sec" data-c="${id}">${esc(l)}</button>`).join('')}</div><p class="rm-count"></p>`;
    const call = el.querySelector('.rm-call'), clock = el.querySelector('.rm-clock i'), count = el.querySelector('.rm-count');
    let round = 0, right = 0, want = null, open = false, timer = null;
    const next = () => {
      if (!M || M.done) return;
      if (round >= g.rounds) return finish(right / g.rounds);
      round++; count.textContent = `${round} of ${g.rounds}`;
      want = g.choices[Math.floor(Math.random() * g.choices.length)][0];
      if (g.film) {
        // a rally of five shots; the shot that repeats is the answer
        const others = g.choices.map((c) => c[0]).filter((x) => x !== want);
        const seq = [want, others[Math.floor(Math.random() * 3)], want, others[Math.floor(Math.random() * 3)], want].sort(() => Math.random() - 0.5);
        call.innerHTML = `<small>Opponent's shots this rally</small><b>${seq.map((s) => g.choices.find((c) => c[0] === s)[1]).join(' · ')}</b>`;
      } else if (g.feed) {
        const lines = FEED_CALL[want];
        call.innerHTML = `<small>Your student</small><b>“${esc(lines[Math.floor(Math.random() * lines.length)])}”</b>`;
      } else call.innerHTML = `<small>Step</small><b class="rm-big">${esc(g.choices.find((c) => c[0] === want)[1])}</b>`;
      open = true;
      clock.style.transition = 'none'; clock.style.width = '100%'; void clock.offsetWidth;
      clock.style.transition = `width ${g.time}ms linear`; clock.style.width = '0%';
      timer = T(g.time, () => answer(null));
    };
    const answer = (id) => {
      if (!open) return; open = false; clearTimeout(timer);
      const ok = id === want; if (ok) right++;
      move((st) => { if (g.choices.some((c) => c[0] === 'up')) st?.dir(id || want); else st?.beat(ok); });
      PB.sfx(ok ? 'perfect' : 'bad');
      el.classList.remove('hit', 'miss'); void el.offsetWidth; el.classList.add(ok ? 'hit' : 'miss');
      T(260, next);
    };
    el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); answer(b.dataset.c); }));
    M.key = (e) => { const k = { ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down' }[e.code]; if (k && g.choices.some((c) => c[0] === k)) { answer(k); return false; } const n = /^Digit([1-4])$/.exec(e.code); if (n) { answer(g.choices[+n[1] - 1]?.[0]); return false; } };
    next();
  }

  // keys go to the running game first
  const prevKey = PB.onKey;
  PB.onKey = (e) => {
    if (PB.overlay?.id === 'rcMini' && M && M.started && !M.done && M.key) { const r = M.key(e); if (r === false) { e.preventDefault(); return false; } }
    return prevKey ? prevKey(e) : undefined;
  };
})();

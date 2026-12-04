// The Academy: the tutorial as a game mode. A ball machine feeds you, time
// slows as the ball arrives, and in the first drills the game freezes on the
// perfect moment and waits for you to press the right key. Each ball is
// judged (where it landed, which shot, how well timed) and you retry until
// the drill's goal is met. Then you serve and play a real point.
// Skippable at any time; once finished or skipped it never starts on its own
// again (profile.seen.tutorial), but How to Play can replay it.
import { COURT } from './constants.js';

const KEY = { drive: 'J', soft: 'K', lob: 'L', chop: 'I' };
const NAME = { drive: 'Drive', soft: 'Soft', lob: 'Lob', chop: 'Chop' };
const SWIPE = {
  drive: 'Swipe firmly toward a deep spot',
  soft: 'Short, gentle swipe into their kitchen',
  lob: 'Slow, long swipe deep',
  chop: 'Swipe, then pull your finger down at the end',
};
// Where the hand's swipe starts, bends and ends (% of the screen) and how long it takes.
const GESTURE = {
  drive: [62, 86, 52, 30, undefined, undefined, 1.5],
  attack: [62, 86, 50, 34, undefined, undefined, 1.1],
  soft: [62, 86, 55, 58, undefined, undefined, 1.7],
  lob: [62, 88, 50, 18, undefined, undefined, 2.2],
  chop: [62, 86, 54, 40, 56, 54, 1.9],
  serve: [62, 86, 38, 30, undefined, undefined, 1.6],
  tap: [50, 59, 50, 59, undefined, undefined, 1.4],
};
const HAND_SVG = '<svg viewBox="0 0 64 80"><path d="M24 6c4 0 6 3 6 7v24l2-1c2-1 5 0 6 2l1 2c2-1 5 0 6 2l1 2c2-1 5 0 6 3l2 14c1 9-4 17-13 19l-8 1c-7 1-13-3-16-9L8 52c-2-3 0-7 3-8 3-1 6 0 7 3l2 4V13c0-4 2-7 4-7z" fill="#fff" stroke="#11161c" stroke-width="3" stroke-linejoin="round"/></svg>';
const COACH_SVG = '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="40" fill="#123526"/><path d="M14 80c2-16 12-22 26-22s24 6 26 22z" fill="#d9f23a"/><path d="M33 58l7 8 7-8" fill="none" stroke="#123526" stroke-width="3"/>' +
  '<path d="M30 60c0 8 4 12 10 12" fill="none" stroke="#e8e8e8" stroke-width="1.5"/><circle cx="40" cy="73" r="2.4" fill="#cfd6dc"/>' +
  '<rect x="33" y="48" width="14" height="12" rx="5" fill="#b07a55"/><ellipse cx="40" cy="36" rx="15" ry="17" fill="#c68b62"/>' +
  '<path d="M24 32c0-12 7-18 16-18s16 6 16 18c-4-5-10-7-16-7s-12 2-16 7z" fill="#2a1c14"/><path d="M22 27c2-10 9-15 18-15s16 5 18 15z" fill="#e2432a"/><path d="M38 27h28c0 3-2 4-6 4H38z" fill="#b83420"/>' +
  '<ellipse cx="34" cy="37" rx="1.8" ry="2.2" fill="#1b130e"/><ellipse cx="46" cy="37" rx="1.8" ry="2.2" fill="#1b130e"/><path d="M31 32.5q3-2 6 0M43 32.5q3-2 6 0" stroke="#2a1c14" stroke-width="1.6" fill="none"/>' +
  '<ellipse class="mouth" cx="40" cy="45.5" rx="4" ry="1.6" fill="#7a3324"/></svg>';
const kitchen = (c) => c.in && c.depth <= COURT.nvz + 0.05;
const deep = (c) => c.in && c.depth >= 3.6;

// Each drill: where you stand, how the machine feeds, what counts as a make.
const DRILLS = {
  drive: {
    title: 'Drive', family: 'drive', goal: 3, freeze: true, spot: [0.3, 6.3],
    feed: () => ({ x: 0.9, depth: 5.0, mode: 'apex', value: 1.9, spin: 30, vmax: 13 }),
    text: 'The machine feeds you. Aim deep into their court with the mouse, then press <kbd>J</kbd> (or <kbd>Space</kbd>) when the ring closes on the ball. The game will wait for you the first times.',
    touch: 'When the ring closes on the ball, swipe up firmly to a deep spot. Where your swipe ends is the target.',
    judge: (c) => (deep(c) ? null : !c.in ? 'Out. Aim inside the lines.' : 'In, but short. Aim deeper.'),
  },
  dink: {
    title: 'Dink', family: 'soft', goal: 3, freeze: true, spot: [0.2, COURT.nvz + 0.35],
    feed: () => ({ x: 0.5, depth: 1.25, mode: 'apex', value: 1.45, spin: -20, vmax: 11 }),
    text: 'At the kitchen line. Aim into their kitchen (the zone by the net) and press <kbd>K</kbd> (or <kbd>E</kbd>) for a dink: soft, low and unattackable.',
    touch: 'Kitchen line now. A short, gentle swipe that ends in their kitchen is a dink.',
    judge: (c) => (kitchen(c) ? null : !c.in ? 'Out. Softer and shorter.' : 'Too deep: it lands past their kitchen and can be attacked.'),
  },
  drop: {
    title: 'Third-shot drop', family: 'soft', goal: 2, freeze: false, spot: [0, COURT.halfL + 0.2], hits: 2,
    feed: () => ({ x: -0.4, depth: 5.6, mode: 'apex', value: 2.1, spin: 30, vmax: 13 }),
    text: 'The most important shot in pickleball. From the baseline, aim into their kitchen and press <kbd>K</kbd>. The ball arcs down into the kitchen so you can move up to the net. No freeze now: time it yourself.',
    touch: 'From the back: a gentle swipe into their kitchen. No freeze this time, you time it.',
    judge: (c) => (kitchen(c) ? null : !c.in ? 'Out.' : 'It landed deep. A drop has to fall into the kitchen.'),
  },
  putaway: {
    title: 'Put-away', family: 'drive', attack: true, goal: 2, freeze: true, spot: [0.2, COURT.nvz + 0.4],
    feed: () => ({ x: 0.55, depth: 3.6, mode: 'apex', value: 2.3, spin: 10, vmax: 12 }),
    text: 'A ball that sits up above the net is a gift. Hold <kbd>Shift</kbd> and press <kbd>J</kbd> to attack it: a put-away. Attacking a low ball is a gamble, attacking a high one is how points are won.',
    touch: 'Ball sitting up high? That\'s a gift. A fast, sharp swipe puts it away.',
    judge: (c) => (c.in ? null : 'Out. Keep it inside the lines.'),
  },
  reset: {
    title: 'Block and reset', family: 'soft', goal: 2, freeze: false, spot: [0, 4.6],
    feed: () => ({ x: 0.3, depth: 4.9, mode: 'clear', value: 0.3, spin: 70, vmax: 17 }),
    text: 'Caught in the middle of the court against a hard drive? Don\'t swing hard back. Press <kbd>K</kbd> to block it softly into their kitchen: a reset.',
    touch: 'Hard drive coming. Don\'t swing big: a short, soft swipe blocks it back.',
    judge: (c) => (c.in && c.depth <= COURT.nvz + 1.2 ? null : !c.in ? 'Out.' : 'Too deep: reset it short, into or near the kitchen.'),
  },
  footwork: {
    title: 'Footwork', family: null, goal: 3, freeze: false, spot: [0, 4.8], keepSpot: true,
    feed: (n) => ({ x: n % 2 ? -1.4 : 1.4, depth: 1.5, mode: 'apex', value: 1.5, spin: -20, vmax: 11 }),
    text: 'Where you wait matters. Hold <kbd>W</kbd> to move up to the kitchen line (<kbd>S</kbd> moves back). Dinks come left and right: hit three from the kitchen line with your feet set. Shots on the run or at full stretch spray.',
    touch: 'Tap just behind the kitchen line to wait there, then dink three with your feet set.',
    judge: (c) => (!c.in ? 'Out.' : c.from > 3.3 ? (c.touch ? 'Hit it from the kitchen line: tap just behind it first.' : 'Hit it from the kitchen line: hold W to move up first.') : c.balance < 0.8 ? 'Stretched or on the run. Wait nearer the middle so you\u2019re set.' : null),
  },
  lob: {
    title: 'Lob', family: 'lob', goal: 1, freeze: true, spot: [0.2, COURT.nvz + 0.35],
    feed: () => ({ x: 0.5, depth: 1.25, mode: 'apex', value: 1.45, spin: -20, vmax: 11 }),
    text: 'An opponent crowding the net can be lobbed. Aim deep and press <kbd>L</kbd> (or <kbd>Q</kbd>). With <kbd>Shift</kbd> it\'s a lower, faster offensive lob.',
    touch: 'They\'re crowding the net. A slow, long swipe lobs it over them.',
    judge: (c) => (c.in && c.depth >= 4.2 ? null : !c.in ? 'Long. Aim inside the baseline.' : 'Too short: a short lob gets smashed.'),
  },
  chop: {
    title: 'Chop', family: 'chop', goal: 1, freeze: true, spot: [0.3, 6.3],
    feed: () => ({ x: 0.9, depth: 5.0, mode: 'apex', value: 1.9, spin: 30, vmax: 13 }),
    text: 'Press <kbd>I</kbd> (or <kbd>R</kbd>) to chop: a high-to-low swing with heavy backspin that skids and stays low.',
    touch: 'Swipe, then pull down at the end: a chop with heavy backspin.',
    judge: (c) => (c.in ? null : 'Out.'),
  },
  timing: {
    title: 'Timing', family: null, goal: 3, freeze: false, slow: false, spot: [0.3, 6.0],
    feed: (n) => ({ x: [0.9, -0.7, 0.3][n % 3], depth: 5.0, mode: 'apex', value: [1.9, 2.2, 1.6][n % 3], spin: 30, vmax: 14 }),
    text: 'Full speed now. Any shot, but land three timed <b>Good</b> or <b>Perfect</b>: press as the ring touches the ball. Early or late shots are weaker and less accurate.',
    touch: 'Full speed. Lift your finger as the ring touches the ball. Three good ones.',
    judge: (c) => (!c.in ? 'Out.' : c.grade === 'PERFECT' || c.grade === 'GOOD' ? null : `${c.grade.charAt(0) + c.grade.slice(1).toLowerCase()}. Press as the ring touches the ball.`),
  },
};

function steps(touch) {
  const T = (k, t) => (touch ? t : k);
  return [
    { id: 'welcome', info: true, auto: 3.6, title: 'Coach Rae',
      text: T('Hey, I\'m Coach Rae. Nine quick drills with the ball machine, then a real point. Your player runs; <b>you</b> pick the shot and time it.',
        'Hey, I\'m Coach Rae. Nine quick drills, then a real point. Your player runs; <b>you</b> swipe the shots.') },
    ...['drive', 'dink', 'drop', 'putaway', 'reset', 'footwork', 'lob', 'chop', 'timing'].map((id) => ({ id, drill: DRILLS[id] })),
    { id: 'rules', info: true, auto: 9, title: 'Real points',
      text: 'Two rules: the return and the third shot must bounce, and no volleys with a foot in the kitchen (the zone by the net).' },
    { id: 'serve', serve: true, title: 'Serve',
      text: T('Aim at the service box diagonally opposite and press <kbd>J</kbd> for a drive serve, <kbd>K</kbd> soft, <kbd>L</kbd> lob or <kbd>I</kbd> spin serve. Land one in.',
        'Your serve: swipe to the box diagonally across. Land one in.') },
    { id: 'point', point: true, title: 'Play a point',
      text: 'Now a real point against me. Let the return bounce, drop into the kitchen, attack only balls that sit up.' },
    { id: 'done', info: true, last: true, title: 'You\'re ready',
      text: T('Only the server scores. Games to 11, win by 2. Long rallies drain the energy bar; refuel between points with <kbd>1</kbd>–<kbd>4</kbd>. Your first event is waiting in Career.',
        'Only the server scores. Games to 11, win by 2. Long rallies drain the energy bar; tap your bag between points to refuel. Your first event is waiting in Career.') },
  ];
}

export class Tutorial {
  constructor({ game, onExit, touch = false }) {
    this.game = game;
    this.onExit = onExit;
    this.touch = touch;
    this.steps = steps(touch);
    this.i = 0;
    this.el = document.getElementById('tut') || this.build();
    this.prompt = document.getElementById('tut-prompt') || this.buildPrompt();
    game.onShot = (e) => this.onShot(e);
    game.onRallyEnd = (e) => this.onRallyEnd(e);
    // straight onto the drill court: the machine is set up while you read
    game.beginDrill(this);
    game.drillSpot(0.3, 6.3);
    this.render();
  }

  build() {
    const el = document.createElement('div');
    el.id = 'tut';
    el.innerHTML = '<div class="tut-bar"><small id="tut-step"></small><i id="tut-dots"></i><span id="tut-goal"></span><button class="ghost" id="tut-skip">SKIP</button></div>' +
      `<div class="tut-coach"><div class="coach-face" aria-hidden="true">${COACH_SVG}</div>` +
      '<div class="coach-bubble"><b id="tut-title"></b><p id="tut-text"></p><div id="tut-status"></div><button class="menu-primary inline" id="tut-next">GOT IT</button></div></div>';
    document.getElementById('hud').appendChild(el);
    return el;
  }

  buildPrompt() {
    const el = document.createElement('div');
    el.id = 'tut-prompt';
    el.innerHTML = '<kbd></kbd><b></b><small></small>';
    document.getElementById('hud').appendChild(el);
    // phones: a hand on the court that shows the swipe
    const hand = document.createElement('div');
    hand.id = 'tut-hand';
    hand.innerHTML = `<svg class="trail"><path/></svg><div class="finger">${HAND_SVG}</div><b></b>`;
    document.getElementById('hud').appendChild(hand);
    this.hand = hand;
    return el;
  }

  // The coach talks: the mouth moves for about as long as the line takes to read.
  talk(ms) {
    clearTimeout(this.talkT);
    this.el.classList.add('talking');
    this.talkT = setTimeout(() => this.el.classList.remove('talking'), ms);
  }

  // The swipe (or tap) for a shot, drawn on the court by a hand. null hides it.
  gesture(kind, now = false) {
    const h = this.hand || document.getElementById('tut-hand');
    if (!h || !this.touch) return;
    if (!kind) { h.className = ''; return; }
    const g = GESTURE[kind];
    if (h.dataset.kind !== kind || !h.className) {
      h.dataset.kind = kind;
      h.style.setProperty('--x0', g[0] + '%'); h.style.setProperty('--y0', g[1] + '%');
      h.style.setProperty('--x1', g[2] + '%'); h.style.setProperty('--y1', g[3] + '%');
      h.style.setProperty('--x2', (g[4] ?? g[2]) + '%'); h.style.setProperty('--y2', (g[5] ?? g[3]) + '%');
      h.style.setProperty('--dur', g[6] + 's');
      // the trail in screen pixels, so it draws as one clean stroke
      const W = h.clientWidth || innerWidth, H = h.clientHeight || innerHeight, P = (x, y) => `${(x * W) / 100} ${(y * H) / 100}`;
      const path = h.querySelector('path');
      h.querySelector('svg').setAttribute('viewBox', `0 0 ${W} ${H}`);
      path.setAttribute('d', kind === 'tap' ? '' : `M${P(g[0], g[1])} L${P(g[2], g[3])}${g[4] !== undefined ? ` L${P(g[4], g[5])}` : ''}`);
      const len = kind === 'tap' ? 0 : path.getTotalLength?.() || 0;
      path.style.strokeDasharray = `${len}`;
      h.style.setProperty('--len', `${len}`);
      h.className = '';
      void h.offsetWidth;
    }
    h.className = `show g-${kind === 'tap' ? 'tap' : 'swipe'}${now ? ' now' : ''}`;
    h.querySelector('b').textContent = now ? 'NOW!' : '';
  }

  get step() { return this.steps[this.i]; }

  render() {
    const st = this.step, g = this.game;
    document.body.classList.add('tutorial');
    this.el.classList.add('show');
    const title = st.drill ? st.drill.title : st.title;
    const drills = this.steps.filter((s) => s.drill);
    const di = drills.indexOf(st);
    this.el.querySelector('#tut-step').textContent = st.drill ? `DRILL ${di + 1}/${drills.length} · ${title.toUpperCase()}` : 'ACADEMY';
    this.el.querySelector('#tut-title').textContent = st.drill ? `Drill ${di + 1} · ${title}` : title;
    const line = st.drill ? (this.touch ? st.drill.touch : st.drill.text) : st.text;
    this.el.querySelector('#tut-text').innerHTML = line;
    this.talk(Math.min(3200, 500 + line.replace(/<[^>]+>/g, '').length * 28));
    this.autoT = st.auto ?? null;
    this.el.querySelector('#tut-dots').innerHTML = this.steps.map((_, i) => `<span class="${i < this.i ? 'done' : i === this.i ? 'on' : ''}"></span>`).join('');
    const next = this.el.querySelector('#tut-next');
    next.style.display = st.info ? '' : 'none';
    next.textContent = st.last ? 'FINISH' : 'GOT IT';
    next.onclick = () => (st.last ? this.exit('done') : this.advance());
    this.el.querySelector('#tut-skip').onclick = () => this.exit('skipped');
    this.el.querySelector('#tut-skip').style.display = st.last ? 'none' : '';
    this.el.classList.remove('pass');
    this.status('');
    this.made = 0;
    this.tries = 0;
    this.goal();
    this.showPrompt(null);
    this.gesture(st.serve ? 'serve' : null);
    g.timeScale = 1;
    if (st.drill) this.startDrill(st.drill);
    else if (st.serve || st.point) {
      if (g.drill) g.endDrill({ server: 'near' });
      else if (st.serve && !g.humanServing('near')) { g.match.server = 'near'; }
      this.served = false;
    }
  }

  goal() {
    const st = this.step, el = this.el.querySelector('#tut-goal');
    if (!st.drill) { el.innerHTML = ''; return; }
    const n = st.drill.goal;
    el.innerHTML = Array.from({ length: n }, (_, i) => `<span class="${i < this.made ? 'ok' : ''}"></span>`).join('') + `<em>${this.made} / ${n}</em>`;
  }

  status(text, ok = null) {
    const el = this.el.querySelector('#tut-status');
    el.innerHTML = text;
    el.className = ok === true ? 'ok' : ok === false ? 'bad' : '';
    this.el.classList.toggle('has-status', !!text);
    if (text) this.talk(Math.min(2200, 400 + text.replace(/<[^>]+>/g, '').length * 26));
  }

  advance() {
    if (this.i < this.steps.length - 1) { this.i++; this.render(); }
  }

  // ------------------------------------------------------------ drills
  startDrill(d) {
    const g = this.game;
    g.beginDrill(this);
    g.drillSpot(d.spot[0], d.spot[1]);
    this.d = d;
    this.phase = 'wait';
    this.waitT = 1.4;
    this.shot = null;
  }

  feed() {
    const g = this.game, d = this.d;
    if (!d.keepSpot) g.homeBiases.near = { x: d.spot[0], depth: d.spot[1] };
    const f = d.feed(this.tries);
    // aim the feed at your forehand, wherever you stand
    if (g.feedBall({ ...f, x: d.spot[0] + f.x * 0.6, hits: d.hits || 3 })) {
      this.phase = 'live';
      this.liveT = 0;
      this.shot = null;
      this.pressedAt = null;
      this.tries++;
    }
  }

  onShot(e) {
    if (this.step.serve) { if (e.serve) { this.served = true; this.gesture(null); } return; }
    if (!this.d || this.phase !== 'live' || e.serve) return;
    this.shot = e;
    this.game.timeScale = 1;
    this.showPrompt(null);
  }

  // a ball is down: judge it
  onBounce(x, z, out, ref) {
    if (this.phase !== 'live') return;
    const g = this.game;
    if (ref.lastHitter === 'far') {
      // the fed ball bounced twice on your side: it got past you
      if (z > 0 && ref.bounces >= 2) this.result(false, this.missText());
      return;
    }
    if (z > 0) { this.result(false, 'Into the net. Aim a little higher or softer.'); return; }
    const c = { in: !out, depth: -z * g.near.sgn, x, family: this.shot?.family, attack: !!this.shot?.attack, grade: this.shot?.grade || 'GOOD', label: this.shot?.label || '',
      balance: this.shot?.balance ?? 1, from: this.shot?.depth ?? 9, touch: this.touch };
    const d = this.d;
    if (d.family && c.family !== d.family) { this.result(false, `That was a ${this.shot?.label || NAME[c.family]}. This drill wants ${this.touch ? SWIPE[d.family].toLowerCase() : `<kbd>${KEY[d.family]}</kbd> ${NAME[d.family].toLowerCase()}`}.`); return; }
    if (d.attack && !c.attack) { this.result(false, this.touch ? 'Swipe faster to attack.' : 'Hold <kbd>Shift</kbd> as you press to attack.'); return; }
    const why = d.judge(c);
    this.result(!why, why || `${c.label || 'Nice'} · ${c.grade.charAt(0) + c.grade.slice(1).toLowerCase()}`);
  }

  onFault(f) {
    if (this.phase !== 'live') return;
    this.result(false, /BOUNCE/.test(f) ? 'Fault: this ball has to bounce before you hit it.' : `${f}: stay behind the kitchen line to volley.`);
  }

  missText() {
    if (this.pressedAt === null) return this.touch ? 'Missed it. Swipe as the ring closes on the ball.' : `Missed it. Press <kbd>${KEY[this.d.family || 'drive']}</kbd> as the ring closes on the ball.`;
    return 'Mistimed. Press as the ring touches the ball.';
  }

  result(ok, text) {
    const g = this.game;
    this.phase = 'judged';
    g.ref.live = false;
    g.timeScale = 1;
    this.showPrompt(null);
    if (ok) this.made++;
    this.goal();
    this.status(text, ok);
    g.hud.grade(ok ? 'NICE' : 'TRY AGAIN', ok ? '#7dffa0' : '#ff8a65', '', ok);
    this.waitT = 1.2;
    if (this.made >= this.d.goal) {
      this.phase = 'done';
      this.el.classList.add('pass');
      setTimeout(() => this.advance(), 1300);
    }
  }

  showPrompt(family, now = false) {
    const el = this.prompt;
    if (this.touch) {
      // phones: the hand shows it; keep showing the swipe for the first couple of balls
      el.classList.remove('show');
      const d = this.d;
      const demo = d && this.phase !== 'judged' && (family || (this.made === 0 && this.tries <= 2 && this.phase !== 'done'));
      this.gesture(demo ? (d.family === null && d.keepSpot && !family ? 'tap' : d.attack ? 'attack' : family || d.family || 'drive') : null, now);
      return;
    }
    if (!family) { el.classList.remove('show'); return; }
    const d = this.d;
    el.querySelector('kbd').textContent = this.touch ? '☝' : (d.attack ? `Shift + ${KEY[family]}` : KEY[family]);
    el.querySelector('b').textContent = this.touch ? SWIPE[family].toUpperCase() : `${d.attack ? 'ATTACK · ' : ''}${NAME[family].toUpperCase()}`;
    el.querySelector('small').textContent = now ? (this.touch ? 'LIFT YOUR FINGER NOW' : 'PRESS NOW') : '';
    el.classList.add('show');
    el.classList.toggle('now', now);
  }

  onRallyEnd(e) {
    const st = this.step;
    if (st.serve) {
      if (this.served && !(e.shots <= 1 && /^FAULT/.test(e.reason))) { this.status('In. That\'s a serve.', true); this.pass(); }
      else if (this.served) { this.status(`${e.reason.replace('FAULT · ', 'Fault: ').toLowerCase()}. Serve again.`, false); this.served = false; this.gesture('serve'); }
      this.game.match.server = 'near';
    } else if (st.point) {
      this.status(e.winner === 'near' ? 'Point to you.' : 'Point to the coach. That\'s pickleball.', e.winner === 'near');
      this.pass();
    }
  }

  pass() {
    if (this.passing) return;
    this.passing = true;
    this.el.classList.add('pass');
    setTimeout(() => { this.passing = false; this.advance(); }, 1600);
  }

  update(dt) {
    const g = this.game, st = this.step;
    if (st?.info && this.autoT !== null) {
      this.autoT -= dt;
      if (this.autoT <= 0) { this.autoT = null; if (!st.last) this.advance(); }
    }
    if (!st || !st.drill || !this.d) return;
    if (this.phase === 'wait' || this.phase === 'judged') {
      this.showPrompt(null);
      this.waitT -= dt;
      if (this.waitT <= 0) this.feed();
      return;
    }
    if (this.phase !== 'live') return;
    this.liveT += dt;
    if (this.liveT > 7) { this.phase = 'wait'; this.waitT = 0.3; g.ref.live = false; return; }
    const c = g.charges.near;
    if (this.pressedAt === null && c.pressT > g.ref.lastHitT) this.pressedAt = g.time;
    const ring = g.timingRing();
    if (this.shot || this.pressedAt !== null && !ring) { g.timeScale = 1; this.showPrompt(null); return; }
    if (!ring) { g.timeScale = 1; return; }
    const fam = this.d.family || 'drive';
    if (this.pressedAt !== null) { g.timeScale = this.d.slow === false ? 1 : 0.45; this.showPrompt(null); return; }
    // slow down as it arrives; in the first drills, stop dead on the perfect moment
    if (this.d.freeze && ring.dt <= 0.004) { g.timeScale = 0; this.showPrompt(fam, true); return; }
    if (this.d.slow !== false && ring.dt < 0.4) g.timeScale = this.d.freeze ? 0.35 : 0.5;
    this.showPrompt(this.d.freeze ? fam : null, false);
  }

  exit(how) {
    const g = this.game;
    g.timeScale = 1;
    g.onShot = null;
    g.onRallyEnd = null;
    this.showPrompt(null);
    this.gesture(null);
    clearTimeout(this.talkT);
    this.el.classList.remove('show');
    document.body.classList.remove('tutorial');
    this.done = true;
    this.onExit?.(how);
  }
}

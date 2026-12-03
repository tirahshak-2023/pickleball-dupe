// The tutorial: a practice match (nothing is scored) with a coach card that
// walks through every control and the key rules. Each step waits for you to
// actually do the thing. Skippable at any time; once finished or skipped it
// never starts on its own again (profile.seen.tutorial), but How to Play can
// replay it.

const K = (touch, keys) => (touch ? touch.t : keys);

// Steps: info steps have a Next button; action steps finish when `done` returns true.
export function tutorialSteps({ touch, layout }) {
  const kb = layout === 'keys'
    ? { aim: '<kbd>WASD</kbd>', drive: '<kbd>J</kbd>', soft: '<kbd>K</kbd>', lob: '<kbd>L</kbd>', chop: '<kbd>I</kbd>', attack: '<kbd>Shift</kbd>' }
    : { aim: 'the <b>mouse</b>', drive: '<kbd>Space</kbd>', soft: '<kbd>E</kbd>', lob: '<kbd>Q</kbd>', chop: '<kbd>R</kbd>', attack: '<kbd>Shift</kbd>' };
  const T = (t) => ({ t });
  return [
    { id: 'welcome', title: 'Welcome to Center Court', info: true,
      text: 'A quick practice session: aiming, the four shot families, attacking, timing and the rules that decide points. Nothing here is scored. Skip any time.' },
    { id: 'aim', title: 'Aim',
      text: K(touch && T('Your swipe aims: the ball goes where your finger ends up. Swipe toward a spot on their side to try it — or wait for the next step.'),
        `Move ${kb.aim} over the far court. The ring on the court is your target. Your aim locks the moment you press a shot.`),
      done: (s) => s.aimMoved > 2.2 || (touch && s.shots > 0) },
    { id: 'serve', title: 'Serve',
      text: K(touch && T('Swipe toward the service box diagonally opposite to serve. A curved swipe is a spin serve.'),
        `Aim at the service box diagonally opposite, then press ${kb.drive} for a drive serve. ${kb.soft} soft serve · ${kb.lob} lob serve · ${kb.chop} spin serve.`),
      done: (s) => s.serves > 0 },
    { id: 'bounce', title: 'Two-bounce rule', info: true,
      text: 'The return must bounce, and so must the third shot. After that you may volley (hit it in the air). Volleying the return or the third shot is a fault.' },
    { id: 'drive', title: 'Drive',
      text: K(touch && T('When the ball comes to you, swipe firmly toward a deep spot. That\'s a drive (topspin). Your player runs it down for you.'),
        `When the ball comes to you, press ${kb.drive}. That's the drive family: drives, punch and roll volleys, counters and overheads. Your player runs the ball down.`),
      done: (s) => s.byFamily.drive > 0 },
    { id: 'soft', title: 'Soft game',
      text: K(touch && T('Now a short, gentle swipe that ends in their kitchen (the zone by the net). That\'s a dink or a drop.'),
        `Aim into their kitchen (the zone by the net) and press ${kb.soft}. From the baseline it's a third-shot drop, in the middle a reset, at the line a dink.`),
      done: (s) => s.byFamily.soft > 0 },
    { id: 'attack', title: 'Attack',
      text: K(touch && T('A fast, sharp swipe is an attack. Attack balls that sit up above the net. Off a low ball it finds the tape or sails long.'),
        `Hold ${kb.attack} while you press a shot to attack. Off a ball above the net it's safe and hard to return. Off a low ball it finds the tape or sails long. Try one.`),
      done: (s) => s.attacks > 0 },
    { id: 'lobchop', title: 'Lob and chop',
      text: K(touch && T('A slow, long swipe deep is a lob over a player at the net. Pull your finger down at the end of a swipe for a chop (backspin).'),
        `${kb.lob} lobs over a player crowding the net (with ${kb.attack}: a lower, offensive lob). ${kb.chop} chops: heavy backspin that stays low. Play either one.`),
      done: (s) => s.byFamily.lob + s.byFamily.chop > 0 },
    { id: 'timing', title: 'Timing',
      text: K(touch && T('Pro timing: a ring closes on the ball. Lift your finger as it touches the ball. Early or late shots are weaker. Land one Good or Perfect.'),
        'Pro timing is on for this step: a ring closes on the ball. Press as it touches the ball. Early or late shots are weaker. Land one Good or Perfect.'),
      timing: 'manual', done: (s) => s.goodTimed > 0 },
    { id: 'kitchen', title: 'The kitchen', info: true,
      text: 'You can\'t volley with a foot in the non-volley zone (NVZ, "the kitchen"), and if a volley\'s momentum carries you in, it\'s still a fault. Let the ball bounce there, or stay behind the line.' },
    { id: 'scoring', title: 'Scoring', info: true,
      text: 'Only the serving side scores. Win a rally on their serve for a side out. Games go to 11, win by 2. In doubles, both partners serve before a side out (the game starts at 0-0-2).' },
    { id: 'fuel', title: 'Energy and fuel', info: true,
      text: 'Long rallies tire everyone: the thin bar under each name on the scoreboard. Tired players run slower and hit less cleanly. Between points, use food and first aid from your bag (' + (touch ? 'tap the icons' : 'keys <kbd>1</kbd>–<kbd>4</kbd>') + '). Buy more in the Pro Shop.' },
    { id: 'done', title: 'You\'re ready', info: true, last: true,
      text: 'That\'s everything. Your first event, the Oak Hollow Park League, is waiting in Career. You can replay this tutorial from How to Play.' },
  ];
}

export class Tutorial {
  constructor({ game, onExit, touch = false, layout = 'mouse' }) {
    this.game = game;
    this.onExit = onExit;
    this.steps = tutorialSteps({ touch, layout });
    this.i = 0;
    this.s = { aimMoved: 0, serves: 0, shots: 0, attacks: 0, goodTimed: 0, byFamily: { drive: 0, soft: 0, lob: 0, chop: 0 } };
    this.el = document.getElementById('tut') || this.build();
    this.lastAim = null;
    this.savedTiming = game.controls.timing;
    game.onShot = (e) => this.shot(e);
    this.render();
  }

  build() {
    const el = document.createElement('div');
    el.id = 'tut';
    el.innerHTML = '<div class="tut-top"><small id="tut-step"></small><button class="ghost" id="tut-skip">SKIP TUTORIAL</button></div>' +
      '<b id="tut-title"></b><p id="tut-text"></p><div class="tut-foot"><i id="tut-dots"></i><button class="menu-primary inline" id="tut-next">NEXT</button></div>';
    document.getElementById('hud').appendChild(el);
    return el;
  }

  shot(e) {
    const s = this.s;
    if (e.serve) { s.serves++; return; }
    s.shots++;
    if (s.byFamily[e.family] !== undefined) s.byFamily[e.family]++;
    if (e.attack) s.attacks++;
    if (this.step.timing && (e.grade === 'PERFECT' || e.grade === 'GOOD')) s.goodTimed++;
  }

  get step() { return this.steps[this.i]; }

  render() {
    const st = this.step;
    this.game.controls.timing = st.timing || this.savedTiming;
    document.body.classList.add('tutorial');
    this.el.classList.add('show');
    this.el.querySelector('#tut-step').textContent = `TUTORIAL · ${this.i + 1} / ${this.steps.length}`;
    this.el.querySelector('#tut-title').textContent = st.title;
    this.el.querySelector('#tut-text').innerHTML = st.text;
    this.el.querySelector('#tut-dots').innerHTML = this.steps.map((_, i) => `<span class="${i < this.i ? 'done' : i === this.i ? 'on' : ''}"></span>`).join('');
    const next = this.el.querySelector('#tut-next');
    next.style.display = st.info ? '' : 'none';
    next.textContent = st.last ? 'FINISH' : 'NEXT';
    next.onclick = () => (st.last ? this.exit('done') : this.advance());
    this.el.querySelector('#tut-skip').onclick = () => this.exit('skipped');
    this.el.querySelector('#tut-skip').style.display = st.last ? 'none' : '';
    this.el.classList.remove('pass');
  }

  advance() {
    if (this.i < this.steps.length - 1) { this.i++; this.render(); }
  }

  update() {
    const g = this.game, st = this.step;
    if (!st) return;
    const a = g.aim;
    if (a) {
      if (this.lastAim) this.s.aimMoved += Math.hypot(a.x - this.lastAim.x, a.z - this.lastAim.z);
      this.lastAim = { x: a.x, z: a.z };
    }
    if (!st.info && !this.passing && st.done(this.s)) {
      // a short "nice" beat before the next card
      this.passing = true;
      this.el.classList.add('pass');
      setTimeout(() => { this.passing = false; this.advance(); }, 900);
    }
  }

  exit(how) {
    this.game.controls.timing = this.savedTiming;
    this.game.onShot = null;
    this.el.classList.remove('show');
    document.body.classList.remove('tutorial');
    this.done = true;
    this.onExit?.(how);
  }
}

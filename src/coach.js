// Coach Rae on court: the lessons of your first Quick Play (owner, 2026-12-11).
// The menus' Rae (ui2/core/guide.js) sends you here; on court she teaches inside a real match against a bot:
//   the serve (aim, the four serves), the return (let it bounce), timing (the ring), every shot family
//   (drive, soft, lob, chop) and power (Shift attacks), the kitchen, scoring, energy and refuelling, timeouts.
// For the first incoming balls time slows and stops on the perfect moment and waits for your press, like the
// Academy drills; after that she only comments. Each lesson shows once. Skippable; Settings can replay it.
// Her picture is the game's own 3D athlete (window.PB3D), not a drawing.
const RAE = { look: { skin: 3, hair: 'ponytail', hairColor: '#2a1c14', top: '#e2432a', shorts: '#123526', paddle: '#d9f23a', headwear: 'visor', build: 'athletic' }, name: 'RAE', number: '1' };
const KEY = { drive: 'J', soft: 'K', lob: 'L', chop: 'I' };
const NAME = { drive: 'Drive', soft: 'Soft shot', lob: 'Lob', chop: 'Chop' };
// the shot she asks for on each of the first incoming balls (any shot is fine; this is what she shows)
const BALLS = [
  { family: 'drive', title: 'Timing: the ring', text: 'A ball is coming. The ring closes on it: press <kbd>J</kbd> when the ring touches the ball. That\'s a <b>drive</b>, fast and deep. I\'ll stop time for you the first few.', touch: 'A ball is coming. Lift your finger when the ring touches the ball: a firm swipe deep is a <b>drive</b>.' },
  { family: 'soft', title: 'The soft shot', text: '<kbd>K</kbd> is the soft shot: a <b>dink</b> or a <b>drop</b> that lands in their kitchen, the zone by the net. It\'s how good players win points.', touch: 'A short, gentle swipe into their kitchen is a <b>dink</b>. Soft wins points.' },
  { family: 'lob', title: 'The lob', text: '<kbd>L</kbd> lobs it high over them. Great when they crowd the net, risky when they don\'t.', touch: 'A slow, long swipe deep is a <b>lob</b>, over their heads.' },
  { family: 'drive', attack: true, title: 'Power: attack', text: 'Power comes from <kbd>Shift</kbd>: hold it as you press <kbd>J</kbd> to <b>attack</b>. A ball sitting up above the net is a gift: smash it. Attacking a low ball is a gamble.', touch: 'A fast, sharp swipe <b>attacks</b>. Smash balls that sit up high.' },
  { family: 'chop', title: 'The chop', text: '<kbd>I</kbd> is the <b>chop</b>: high to low with heavy backspin, so it skids and stays low. <kbd>Shift</kbd> + <kbd>L</kbd> is a low, fast attacking lob.', touch: 'Swipe, then pull down at the end: a <b>chop</b> that stays low.' },
];
const GRADE = {
  PERFECT: 'Perfect timing. That\'s the one.',
  GOOD: 'Good timing.',
  EARLY: 'Early: wait until the ring touches the ball.',
  LATE: 'Late: press a moment sooner, as the ring meets the ball.',
};

export class MatchCoach {
  constructor({ game, onExit, touch = false, name = 'you' }) {
    this.game = game; this.onExit = onExit; this.touch = touch; this.name = name;
    this.seen = new Set(); this.balls = 0; this.hits = 0; this.rallies = 0; this.queue = []; this.cur = null; this.autoT = null; this.done = false;
    this.pressedAt = null; this.waiting = null;
    this.el = this.build();
    game.onShot = (e) => this.onShot(e);
    game.onRallyEnd = (e) => this.onRallyEnd(e);
    this.say('hello', 'On court', `This is a real match against a bot, ${this.name}. Your player runs on their own; <b>you</b> choose the shot and when to hit it. ${this.touch ? 'Your finger aims and swings.' : 'The <b>mouse</b> (or arrow keys) aims; <kbd>Esc</kbd> pauses.'}`, { auto: 6, pose: 'bounce' });
  }

  build() {
    const host = document.getElementById('hud') || document.body;
    const el = document.createElement('div');
    el.id = 'mcoach';
    el.innerHTML = '<div class="mc-card"><img class="mc-face" alt=""><div class="mc-bub"><small>COACH RAE</small><b></b><p></p><div class="mc-row"><button class="mc-skip">Skip lessons</button><button class="mc-ok">Got it</button></div></div></div><div class="mc-prompt"><kbd></kbd><div class="mc-swipe"><i class="trail"></i><i class="dot"></i><span>☝</span></div><b></b><small></small></div><div class="mc-swipe mc-onp"><i class="trail"></i><i class="dot"></i><span>☝</span></div>';
    host.appendChild(el);
    el.querySelector('.mc-ok').onclick = () => this.next();
    el.querySelector('.mc-skip').onclick = () => this.exit('skipped');
    if (!document.getElementById('mcoach-css')) {
      const st = document.createElement('style'); st.id = 'mcoach-css';
      st.textContent = `html.mc-on #servecall-hint{visibility:hidden}
#mcoach{position:fixed;inset:0;pointer-events:none;z-index:60;font-family:inherit}
#mcoach .mc-card{position:absolute;left:2.2vw;bottom:15vh;display:flex;align-items:flex-end;gap:0;max-width:min(560px,46vw);opacity:0;transform:translateX(-30px);transition:opacity .25s,transform .25s}
#mcoach.show .mc-card{opacity:1;transform:none;pointer-events:auto}
#mcoach .mc-face{width:clamp(90px,9vw,150px);height:clamp(90px,9vw,150px);border-radius:50%;object-fit:cover;background:radial-gradient(circle at 50% 35%,#2f6b4f,#123526);border:4px solid #d9f23a;box-shadow:0 8px 30px rgba(0,0,0,.5);flex:0 0 auto;z-index:1}
#mcoach.talk .mc-face{animation:mcTalk .5s ease-in-out infinite alternate}
@keyframes mcTalk{to{transform:translateY(-4px) rotate(-2deg)}}
#mcoach .mc-bub{margin-left:-18px;padding:14px 18px 12px 30px;background:rgba(10,18,30,.92);border:2px solid #d9f23a;border-radius:4px 16px 16px 4px;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.45)}
#mcoach .mc-bub small{display:block;font:800 11px/1 system-ui;letter-spacing:.18em;color:#d9f23a}
#mcoach .mc-bub>b{display:block;font-size:clamp(17px,1.4vw,24px);margin:6px 0 4px}
#mcoach .mc-bub p{margin:0;font-size:clamp(13px,1vw,17px);line-height:1.4;color:#e4ecf4}
#mcoach .mc-bub p.ok{color:#7dffa0}#mcoach .mc-bub p.bad{color:#ffb08a}
#mcoach kbd{display:inline-block;min-width:1.5em;padding:1px 6px;border:1px solid rgba(255,255,255,.4);border-radius:4px;background:rgba(255,255,255,.12);font:700 .9em system-ui;text-align:center}
#mcoach .mc-row{display:flex;justify-content:flex-end;gap:10px;margin-top:10px}
#mcoach button{font:800 13px system-ui;letter-spacing:.08em;text-transform:uppercase;padding:7px 14px;border:0;border-radius:3px;cursor:pointer}
#mcoach .mc-ok{background:#d9f23a;color:#123526}#mcoach .mc-skip{background:transparent;color:#9fb0c4}
#mcoach.noOk .mc-ok{display:none}
#mcoach .mc-prompt{position:absolute;left:76%;top:34vh;transform:translateX(-50%) scale(.9);display:flex;flex-direction:column;align-items:center;gap:4px;opacity:0;transition:opacity .15s,transform .15s}
#mcoach .mc-prompt.show{opacity:1;transform:translateX(-50%) scale(1)}
#mcoach .mc-prompt kbd{font-size:clamp(28px,3vw,52px);padding:6px 18px;border:3px solid #fff;background:rgba(10,18,30,.85)}
#mcoach .mc-prompt b{font:900 clamp(18px,1.6vw,30px) system-ui;letter-spacing:.12em;color:#fff;text-shadow:0 2px 10px #000}
#mcoach .mc-prompt small{font:900 clamp(16px,1.3vw,24px) system-ui;letter-spacing:.2em;color:#d9f23a;text-shadow:0 2px 10px #000}
#mcoach .mc-prompt.now kbd{border-color:#d9f23a;animation:mcPulse .45s ease-in-out infinite alternate}
@keyframes mcPulse{to{transform:scale(1.12)}}
@media (max-height:600px){#mcoach .mc-card{bottom:26vh;max-width:58vw}}
#mcoach .mc-swipe{display:none;position:relative;width:clamp(90px,9vw,150px);height:clamp(130px,14vw,220px)}
#mcoach.touch .mc-prompt kbd{display:none}#mcoach.touch .mc-swipe{display:block}
#mcoach .mc-swipe .trail{position:absolute;left:50%;bottom:12%;width:8px;height:0;margin-left:-4px;border-radius:4px;background:linear-gradient(0deg,rgba(217,242,58,0),#d9f23a);animation:mcTrail 1.3s ease-in infinite}
#mcoach .mc-swipe .dot{position:absolute;left:50%;bottom:10%;width:26px;height:26px;margin-left:-13px;border-radius:50%;border:3px solid #fff;background:rgba(217,242,58,.35);animation:mcDot 1.3s ease-in infinite}
#mcoach .mc-swipe span{position:absolute;left:50%;bottom:0;font-size:clamp(40px,4vw,70px);margin-left:-.35em;filter:drop-shadow(0 4px 10px #000);animation:mcFinger 1.3s ease-in infinite}
@keyframes mcTrail{0%{height:0;opacity:1}70%{height:70%;opacity:1}100%{height:70%;opacity:0}}
@keyframes mcDot{0%{bottom:10%;opacity:1}70%{bottom:78%;opacity:1}100%{bottom:78%;opacity:0}}
@keyframes mcFinger{0%{bottom:0;opacity:1}70%{bottom:68%;opacity:1}100%{bottom:68%;opacity:0}}
#mcoach .mc-prompt.serve{left:50%;top:auto;bottom:30vh}
#mcoach .mc-prompt.serve kbd{border-color:#d9f23a;animation:mcPulse .6s ease-in-out infinite alternate}
@media (max-height:600px){#mcoach .mc-card{max-width:48vw}#mcoach .mc-prompt.serve{left:79%;bottom:16vh}}
#mcoach .mc-swipe.mc-onp{position:absolute;display:none;transform:translate(-50%,-100%)}
#mcoach.touch.onp .mc-swipe.mc-onp{display:block}#mcoach.touch.onp .mc-prompt .mc-swipe{display:none}`;
      document.head.appendChild(st);
    }
    el.classList.toggle('touch', !!this.touch);
    this.face('bounce');
    return el;
  }

  face(pose) {
    const img = this.el?.querySelector('.mc-face');
    try { if (img && window.PB3D) img.src = window.PB3D.url(RAE, { view: 'bust', pose, w: 300, h: 300 }); } catch { /* the picture is optional */ }
  }

  // Show a line. o: { auto: seconds to stay, wait: true = stays until the lesson is done, ok: false = no button, tone, pose }
  say(id, title, text, o = {}) {
    if (this.done || (id && this.seen.has(id))) return false;
    if (id) this.seen.add(id);
    const item = { id, title, text, ...o };
    if (this.cur && !this.cur.wait && !o.now) { this.queue.push(item); return true; }
    this.show(item);
    return true;
  }
  show(item) {
    this.cur = item;
    const el = this.el;
    el.querySelector('.mc-bub b').innerHTML = item.title;
    const p = el.querySelector('.mc-bub p');
    p.innerHTML = item.text; p.className = item.tone || '';
    el.classList.add('show', 'talk');
    document.documentElement.classList.add('mc-on'); // the HUD's serve hint repeats the lesson and peeks out from under the card
    el.classList.toggle('noOk', item.wait === true);
    clearTimeout(this.talkT);
    this.talkT = setTimeout(() => el.classList.remove('talk'), Math.min(3500, 400 + item.text.replace(/<[^>]+>/g, '').length * 30));
    if (item.pose) this.face(item.pose);
    this.autoT = item.auto ?? (item.wait ? null : 7);
  }
  next() {
    this.cur = null;
    if (this.queue.length) this.show(this.queue.shift());
    else { this.el.classList.remove('show'); document.documentElement.classList.remove('mc-on'); }
  }
  hush() { if (this.cur?.wait) { this.cur = null; this.next(); } }

  prompt(fam, attack, now, serve = false) {
    const el = this.el.querySelector('.mc-prompt');
    if (!fam) { el.classList.remove('show', 'now', 'serve'); return; }
    el.querySelector('kbd').textContent = attack ? `Shift + ${KEY[fam]}` : KEY[fam];
    el.querySelector('b').textContent = serve ? (this.touch ? 'SWIPE UP TO SERVE' : 'DRIVE SERVE') : `${attack ? 'ATTACK · ' : ''}${NAME[fam].toUpperCase()}`;
    el.querySelector('small').textContent = serve ? (this.touch ? 'TOWARD THE LIT BOX' : `PRESS ${KEY[fam]} TO SERVE`) : now ? (this.touch ? 'LIFT YOUR FINGER NOW' : 'PRESS NOW') : (this.touch ? 'SWIPE' : '');
    el.classList.add('show'); el.classList.toggle('now', !!now); el.classList.toggle('serve', !!serve);
  }

  // on a phone, the serve's swipe demo starts on your player ("put your finger on your player, then swipe up"),
  // not in a corner of the screen
  placeSwipe() {
    const el = this.el, cam = this.game.world?.camera, on = this.touch && !!cam && el.querySelector('.mc-prompt.serve.show');
    const me = on && (this.game.serverAthlete?.() || this.game.near); // the serve prompt only shows on your own serve
    if (!me?.pos?.clone) { el.classList.remove('onp'); return; }
    const v = me.pos.clone(); v.y = 0.9; v.project(cam);
    if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) { el.classList.remove('onp'); return; }
    const sw = el.querySelector('.mc-onp');
    sw.style.left = `${((v.x + 1) / 2) * innerWidth}px`; sw.style.top = `${((1 - v.y) / 2) * innerHeight}px`;
    el.classList.add('onp');
  }

  onShot(e) {
    const g = this.game;
    if (e.serve) {
      if (this.waiting === 'serve' || this.serveHint) { this.serveHint = false; this.prompt(null); }
      if (this.waiting === 'serve') { this.waiting = null; this.hush(); this.say(null, 'Served', 'Now the return has to bounce on your side, and your next shot has to bounce on theirs. After that, volleys are fine.', { auto: 6, tone: 'ok', pose: 'pump' }); }
      return;
    }
    g.timeScale = 1;
    this.prompt(null);
    if (this.waiting === 'ball') { this.waiting = null; this.hush(); }
    this.hits++;
    if (this.hits <= 8 && e.grade) {
      const tip = GRADE[e.grade] || '';
      const fam = BALLS[Math.min(this.hits - 1, BALLS.length - 1)];
      const asked = this.hits <= BALLS.length ? fam.family : null;
      const what = e.label || NAME[e.family] || 'Shot';
      const extra = asked && e.family !== asked ? ` (That was a ${what.toLowerCase()}. Any shot is fine; try ${this.touch ? 'that swipe' : `<kbd>${KEY[asked]}</kbd>`} next time.)` : '';
      this.say(null, `${what} · ${(e.grade || '').toLowerCase()}`, `${tip}${extra}`, { auto: 3.2, now: true, tone: /PERFECT|GOOD/.test(e.grade) ? 'ok' : 'bad', pose: /PERFECT/.test(e.grade) ? 'pump' : 'ready' });
    }
  }

  onRallyEnd(e) {
    const g = this.game;
    g.timeScale = 1; this.prompt(null); this.pressedAt = null;
    if (this.waiting === 'ball') { this.waiting = null; this.hush(); }
    this.rallies++;
    const r = String(e.reason || '');
    if (/KITCHEN|NVZ|VOLLEY/i.test(r)) this.say('kitchen', 'The kitchen', 'No volleys with a foot in the kitchen, the zone by the net. Step back behind the line before you hit a ball out of the air.', { auto: 8, pose: 'ready' });
    else if (/BOUNCE/i.test(r)) this.say('bounce', 'Let it bounce', 'The serve and the return must both bounce before anyone volleys. Wait for it.', { auto: 7 });
    else if (/NET/i.test(r) && e.loser === 'near') this.say('net', 'Into the net', 'Aim a little deeper, or use the soft shot with a bit more height.', { auto: 5 });
    if (this.rallies === 1) this.say('score', 'Scoring', 'Only the server scores a point. This game goes to ' + (g.match?.target || 11) + ', win by 2. The score reads: server\'s points, receiver\'s points' + (g.doubles ? ', then server 1 or 2.' : '.'), { auto: 8, pose: 'ready' });
    if (this.rallies === 4 || (this.rallies > 1 && (g.near.energy ?? 1) < 0.8)) this.say('energy', 'Energy', `Long rallies drain the energy bar under your name. Tired players hit weaker and slower. Between points, ${this.touch ? 'tap your bag' : 'press <kbd>1</kbd>–<kbd>4</kbd>'} to refuel: water, a banana, an energy gel, an isotonic drink. Three per match.`, { auto: 11, pose: 'relax' });
    if (this.rallies === 6) this.say('timeout', 'Timeouts', `Losing points in a row? ${this.touch ? 'Pause and call a' : 'Press <kbd>T</kbd> for a'} timeout: it breaks their run and gives you some energy back. <kbd>Esc</kbd> shows every control.`, { auto: 9 });
    if (this.rallies === 9) this.say('bye', 'You\'ve got it', 'That\'s everything for now. Play the match out; I\'ll see you after. Win or lose, Quick Play never costs you Level.', { auto: 7, pose: 'cheer' });
    if (this.rallies >= 9 && this.seen.has('bye')) this.finishSoon = 8;
  }

  update(dt) {
    if (this.done) return;
    const g = this.game;
    this.placeSwipe();
    if (this.autoT !== null && this.cur && !this.cur.wait) { this.autoT -= dt / Math.max(0.2, g.timeScale || 1); if (this.autoT <= 0) { this.autoT = null; this.next(); } }
    if (this.finishSoon != null && !this.cur) { this.finishSoon -= dt; if (this.finishSoon <= 0) { this.exit('done'); return; } }
    // your serve: the big key (or the swipe on a phone) stays up until you serve, for your first three serves
    if (g.humanServing?.() && !this.seen.has('serve')) {
      this.waiting = 'serve';
      this.say('serve', 'Your serve', this.touch ? 'Put your finger on your player, then <b>swipe up</b> toward the lit box diagonally across the net, and let go. A firm swipe is a fast serve, a gentle one is soft.'
        : 'Press <kbd>J</kbd> to serve. The lit box diagonally across the net is your target; the arrow keys move your aim. Later: <kbd>K</kbd> soft, <kbd>L</kbd> lob, <kbd>I</kbd> spin.', { wait: true, now: true, pose: 'ready' });
    }
    if (g.humanServing?.() && (this.serves || 0) < 3 && !this.serveHint) { this.serveHint = true; this.serves = (this.serves || 0) + 1; this.prompt('drive', false, false, true); }
    if (this.serveHint && !g.humanServing?.()) { this.serveHint = false; this.prompt(null); }
    if (g.match && g.state === 'serving' && !g.servesFor?.('near') && !this.seen.has('return')) {
      this.say('return', 'Their serve', 'Let it bounce, then return it deep. Deep returns keep them back at the baseline.', { auto: 6 });
    }
    // the first incoming balls: slow down, stop on the perfect moment, wait for the press
    if (this.balls >= BALLS.length || g.state !== 'rally') return;
    const c = g.charges?.near;
    const ring = g.timingRing?.();
    if (!ring) { if (this.waiting === 'ball' && g.timeScale !== 1) g.timeScale = 1; return; }
    if (this.waiting !== 'ball') {
      if (this.cur?.wait) return;
      const b = BALLS[this.balls];
      this.waiting = 'ball'; this.ballAt = g.ref?.lastHitT ?? g.time; this.pressedAt = null;
      this.say(null, b.title, this.touch ? b.touch : b.text, { wait: true, now: true, pose: 'ready' });
      this.balls++;
    }
    const b = BALLS[this.balls - 1];
    if (this.pressedAt === null && c && c.pressT > (this.ballAt ?? 0)) this.pressedAt = g.time;
    if (this.pressedAt !== null) { g.timeScale = 0.6; this.prompt(null); return; }
    if (ring.dt <= 0.004) { g.timeScale = 0; this.prompt(b.family, b.attack, true); return; }
    if (ring.dt < 0.45) g.timeScale = 0.35;
    this.prompt(b.family, b.attack, false);
  }

  exit(how) {
    if (this.done) return;
    this.done = true;
    const g = this.game;
    g.timeScale = 1; g.onShot = null; g.onRallyEnd = null;
    clearTimeout(this.talkT);
    this.el.remove(); document.documentElement.classList.remove('mc-on');
    this.onExit?.(how);
  }
}
export { RAE };

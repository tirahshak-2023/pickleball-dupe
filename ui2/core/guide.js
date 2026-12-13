// Coach Rae in the menus (owner, 2026-12-11): a companion who appears at the side of the screen the very first
// time you do anything, points at the real button with a spotlight, and waits for you to press it.
//   welcome:  "I'm Rae. I'll be with you till the end of this." -> Quick Play -> format -> court -> Play.
//             On court, src/coach.js takes over: serve, timing, every shot, power, the kitchen, scoring, energy.
//   after:    the results, then the hub: chests, the free chest (your daily bonus), your Level, quests,
//             playing friends online, and where everything else is.
//   first visits: Shop, Locker, Crew, Season, Quests, Profile, Friends, Online, Settings, How to play, and Career
//             (new career, the week planner, the days, match day, retirement).
// Every tour shows once (profile.seen.guide). The round "Ask Rae" button replays the tour of the screen you are
// on; Settings -> Coach replays everything, or turns Rae off. Rae is the game's own 3D athlete: a short loop of
// rendered frames (window.PB3D), not a drawing.
(() => {
  const S = PB.S, A = PB.acts, $ = PB.$;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const RAE = { look: { skin: 3, hair: 'ponytail', hairColor: '#2a1c14', top: '#e2432a', shorts: '#123526', paddle: '#d9f23a', headwear: 'visor', build: 'athletic' }, name: 'RAE', number: '1' };
  PB.rae = RAE;
  const P = () => G.profile();
  const seen = () => { const p = P(); p.seen = p.seen || {}; return (p.seen.guide = p.seen.guide || {}); };
  const save = () => G.commit();
  const name = () => esc(P().name || 'there');
  const key = (k, t) => (PB.touch ? t : k);
  const LVL = ['[data-go="profile"].lvl', '[data-go="profile"].plate'];

  // ---- the tours ------------------------------------------------------------------------------------------
  // step: { screen, title, text, target (selector or list), click (wait for a press on the target), go (the screen
  // that press leads to), pose, ready (() => bool) }. A tour starts on its screen the first time when() is true.
  const TOURS = {
    // kept for Settings -> Coach ("First steps again" plays the first match again); never starts on its own
    welcome: {
      screen: 'hub', when: () => false,
      steps: [
        { title: () => `Hey ${name()}, I’m Rae`, text: 'I’m your coach. I’ll be with you till the end of this: every match, every season, every final.', pose: 'cheer' },
      ],
    },
    // after the first match (no player made yet): the result, then making your player
    results: {
      screen: 'results', pre: true, when: () => !!S.session?.first,
      steps: [
        { title: 'That’s your first match', text: () => `Win or lose, that’s how you learn. I’m Rae, your coach: I’ll be with you till the end of this, every match, every season, every final. ${S.created ? '' : 'Next: let’s make you look like you.'}`, pose: 'cheer' },
      ],
    },
    create: {
      screen: 'create', pre: true, when: () => !S.created,
      steps: [
        { title: 'Now make it you', text: 'Your face, your hair, your build, your colours. Go through the tabs, or take the court as you are. You can change all of it later in the Locker.', pose: 'ready' },
        { title: 'Done?', text: 'Press this when you like what you see. I’ll show you around after.', target: '[data-act="created"]', click: true, pose: 'bounce' },
      ],
    },
    hub2: {
      screen: 'hub', when: () => true,
      steps: [
        { title: () => `Welcome home, ${name()}`, text: 'This is home. One minute and you’ll know where everything is. Places you haven’t been yet wear a lime NEW tag, so you always know what’s left.', pose: 'cheer' },
        { title: 'Your Level', text: 'This number is your Level, from 2.00 to 8.00. Win ranked matches online or with your crew and it climbs; it opens new courts as it goes.', target: LVL, pose: 'ready' },
        { title: 'Chests', text: 'Online and crew wins drop chests into these four slots. Tap one to start its timer. Only one unlocks at a time, so start the next as soon as one opens.', target: '[data-act="chest"]' },
        { title: 'Your daily bonus', text: 'The free chest refills by itself. Claim it whenever it’s ready: tap it now.', target: '[data-act="freeChest"]', click: true, go: 'chest', optional: true },
        { screen: 'chest', title: 'Open it', text: 'Tap to open. Coins, gear and fuel for your bag. Gear you already own turns into Coins.', pose: 'cheer' },
        { screen: 'hub', title: 'Daily quests', text: 'Three small goals a day, with Coins and season points. You can swap one each day.', target: '[data-go="quests"]' },
        { screen: 'hub', title: 'Play your friends', text: 'Online, then Friend: send your room code, or invite someone from your friends list. Friendly matches don’t touch your Level.', target: '[data-act="hubMode"][data-v="online"]' },
        { screen: 'hub', title: 'The rest is yours', text: 'Career is a whole pro life. Crew is your team. Shop and Locker are your gear. The NEW tags show what you haven’t seen; I’ll walk you through each the first time. Tap my face up here whenever you need me.', target: '.rae-ib', pose: 'cheer' },
      ],
    },
    shop: { screen: 'shop', steps: [
      { title: 'The Shop', text: 'Today holds the daily deals, new every day. Coins only buy gear and skip chest timers: never Level, never skill.', target: '[data-act="tab"][data-v="today"]' },
      { title: 'Chests and gear', text: 'Chests are a surprise; gear is what you want, at a set price. Paddles trade power for control, shoes give speed, kit is how you look.', target: '[data-act="tab"][data-v="gear"]' },
      { title: 'Fuel', text: 'Food and drinks for your bag. In a match, between points, they give you energy back.', target: '[data-act="tab"][data-v="fuel"]' },
    ] },
    locker: { screen: 'locker', steps: [
      { title: 'Your Locker', text: 'Everything you own, by slot. Tap an item to see what it does; wear it with one press.', target: ['[data-act="tab"][data-v="paddle"]'] },
      { title: 'Not sure?', text: 'Best puts on your strongest set for you.', target: '[data-act="mbest"]' },
    ] },
    crew: { screen: 'crew', steps: [
      { title: 'Crews', text: 'A crew is your team. Crew battles against other crews raise everyone’s Level and fill the crew’s treasury for perks.', pose: 'ready' },
      { title: 'Join or start one', text: 'Join an open crew here, or start your own and invite your friends.', target: ['[data-act="crewCreate"]', '[data-act="crewJoin"]'] },
    ] },
    season: { screen: 'season', steps: [
      { title: 'The season', text: 'Every match earns season points and moves you along this track. Each tier pays out the moment you reach it. The track resets when the season ends.' },
    ] },
    quests: { screen: 'quests', steps: [
      { title: 'Quests', text: 'Daily and weekly goals. Don’t like one? Swap it, once a day.', target: '[data-act="qswap"]' },
    ] },
    profile: { screen: 'profile', steps: [
      { title: 'Your profile', text: 'Your Level for each format, the ranks you have reached and the courts you have opened.', target: '[data-act="tab"][data-v="levels"]' },
    ] },
    friends: { screen: 'friends', steps: [
      { title: 'Friends', text: 'Share your player code and add theirs. Then play them from Online, Friend.', pose: 'ready' },
    ] },
    ohow: { screen: 'ohow', steps: [
      { title: 'Online', text: 'Ranked moves your Level. Friendly is for fun. Room makes a private game: send the code to a friend.', target: '[data-act="o2"][data-v="room"]' },
    ] },
    settings: { screen: 'settings', steps: [
      { title: 'Settings', text: 'Controls, video and sound, accessibility. The Coach tab replays any of my lessons, and Try everything opens every feature.', target: '[data-act="tab"][data-v="coach"]' },
    ] },
    howto: { screen: 'howto', steps: [
      { title: 'How to play', text: 'Drills with the ball machine: each shot on its own, as many times as you like. The full lesson is the Academy.', target: '[data-act="mdrill"]' },
    ] },
    careerNew: { screen: 'career', ready: () => !!$('#app .rc-new') && !!G.profile().career, steps: [
      { title: 'Career', text: 'A whole pro life: you plan each week, train, enter opens, play your matches, join a club, maybe play for your country. It has its own money, in dollars, and its own Career Level.', pose: 'cheer' },
      { title: 'Who you are', text: 'Pick your age, the events you play in and your nation, then start.', target: '[data-act="rcCreate"]' },
    ] },
    // a staged career (2026-12-12): the student's own tours, naming only what a student has
    careerStudent: { screen: 'career', ready: () => !!$('#app .rs-home .rs-grid') && !$('#app .rs-ci'), steps: [
      { title: 'Your academy', text: 'This is your life as a student now: train, work, play your academy matches, win.', pose: 'cheer' },
      { title: 'Your coach', text: 'Your coach tells you the next step, in words. Listen: when they think you are ready, they put your name down for tournaments.', target: '.rs-card' },
      { title: 'Your money', text: 'The term, your classes and your living costs go out every week. Your job pays per shift. Keep an eye on it.', target: '.rs-card:nth-child(3)' },
      { title: 'Your week', text: 'Tap a training day to choose. Work days belong to your job, Saturday is your academy match, Sunday you rest.', target: '.rs-week' },
      { title: 'Then live it', text: 'Start the week and live it one day at a time.', target: '[data-act="rcStart"]', pose: 'bounce' },
    ] },
    careerNational: { screen: 'career', ready: () => !!$('#app .rs-home .rs-nat'), steps: [
      { title: 'The National Championship', text: 'Once a season the best players in the country meet. You need an invitation: a good regional ranking, a deep run at an open, or a good result last year.', target: '.rs-nat', pose: 'cheer' },
      { title: 'Keep earning it', text: 'Next year’s invitation is not promised. Keep your results up.', target: '.rs-ci .rs-card:last-child' },
    ] },
    careerCircuit: { screen: 'career', ready: () => !!$('#app .rs-home .rs-ci'), steps: [
      { title: 'Tournaments', text: 'Your coach put your name down. You play real tournaments now: eight players, knockout, one game to 11.', target: '.rs-ci .rs-card', pose: 'cheer' },
      { title: 'Who enters you', text: 'For now your coach picks your tournaments. Win one and you choose your own.', target: '.rs-events' },
      { title: 'Results', text: 'Every result goes here. Reach a final and the region starts to notice you.', target: '.rs-grid .rs-card:nth-child(3)' },
      { title: 'Your week', text: 'Tournaments are at the weekend. Train in the week, then go and play.', target: '.rs-week', pose: 'bounce' },
    ] },
    careerStudentMatch: { screen: 'career', ready: () => !!$('#app .rs-home .rw-step'), steps: [
      { title: 'Academy match', text: 'Your coach gives you a plan: follow it or play your own game. Then it is one game to 11.', target: '.rw-step', pose: 'ready' },
    ] },
    careerWeek: { screen: 'career', ready: () => !!$('#app .rw-strip') && !$('#app .rs-home'), steps: [
      { title: 'Plan your week', text: 'Seven days, each with a day and an evening. Tap one to choose: training, rest, a night out. The arrows show what goes up and what goes down.', target: '.rw-strip' },
      { title: 'Not sure?', text: 'Ask for a pick. With a coach on your staff, the plan is theirs, with the reason.', target: '[data-sheet="rcPick"]' },
      { title: 'Events', text: 'Enter opens here. Entries close the week before; match days show in your week.', target: '.rc-side' },
      { title: 'Then live it', text: 'Start the week and live it one day at a time.', target: '[data-act="rcStart"]', pose: 'bounce' },
    ] },
    careerDay: { screen: 'career', ready: () => !!$('#app .rw-prog'), steps: [
      { title: 'One day at a time', text: 'Each day: the session, who ran it, and your evening.', target: '.rw-today' },
      { title: 'Play the session', text: 'Do the session as a short game: do it well and it builds a little more. Or just carry on: it counts either way.', target: '[data-act="rcSession"]' },
      { title: 'Next day', text: 'When you are done with today, move on.', target: '[data-act="rcNextDay"]' },
    ] },
    careerMatch: { screen: 'career', ready: () => !!$('#app .rw-step') && !$('#app .rs-home'), steps: [
      { title: 'Match day', text: 'Match day runs as steps: the physio checks you, the coach gives you a plan (follow it or play your own game), then you play.', target: '.rw-step', pose: 'ready' },
    ] },
    careerAfter: { screen: 'career', ready: () => !!$('#app .rw-after'), steps: [
      { title: 'After the match', text: 'Look after your body before you leave: an ice bath or a massage helps tomorrow. And say thanks to the people around you.', target: '.rw-after' },
    ] },
    careerRetired: { screen: 'career', ready: () => !!$('#app .ra-news, #app .ra-opt'), steps: [
      { title: 'What a career', text: 'The papers are writing about you. Take some time off. When you are ready, I’ll ask what comes next: an academy of your own, buying into a club, or nothing at all. I’m still here.', pose: 'cheer' },
    ] },
  };
  PB.tours = TOURS;

  // ---- the runtime ------------------------------------------------------------------------------------------
  const R = { tour: null, i: 0, waitGo: null, typing: null, frames: {}, anim: null, pose: null, suspended: false };
  const stepOf = () => (R.tour ? TOURS[R.tour].steps[R.i] : null);
  const screenOf = (st) => st.screen || TOURS[R.tour].screen;
  const val = (x) => (typeof x === 'function' ? x() : x);
  const visible = (e) => e && e.getClientRects().length && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
  const find = (sel) => {
    if (!sel) return null;
    for (const s of [].concat(sel)) {
      for (const root of [$('#overlay'), $('#app')]) { const el = root && [...root.querySelectorAll(s)].find(visible); if (el) return el; }
    }
    return null;
  };
  const stage = () => $('#ui-stage');
  const host = () => {
    let el = $('#rae');
    if (!el && stage()) {
      el = document.createElement('div'); el.id = 'rae'; el.className = `rae-${ROUTE}`;
      el.innerHTML = `<div class="rae-block"></div><div class="rae-spot"></div>
        <div class="rae-card"><div class="rae-fig"><img alt=""></div><div class="rae-bub"><small>COACH RAE <i></i></small><b></b><p></p>
        <div class="rae-act"><button class="rae-skip">Skip</button><button class="rae-next">Next</button></div></div></div>`;
      stage().appendChild(el);
      el.querySelector('.rae-next').addEventListener('click', (e) => { e.stopPropagation(); nextBtn(); });
      el.querySelector('.rae-skip').addEventListener('click', (e) => { e.stopPropagation(); end(true); });
      el.querySelector('.rae-block').addEventListener('click', (e) => { e.stopPropagation(); nudge(); });
    }
    return el;
  };

  // Rae's frames: a short loop per pose, rendered once by the game's own 3D athlete and cached.
  const frames = (pose) => {
    if (R.frames[pose]) return R.frames[pose];
    const n = pose === 'cheer' || pose === 'pump' ? 10 : 8, out = [];
    try { for (let k = 0; k < n; k++) out.push(PB3D.url(RAE, { view: 'half', pose, t: (k / n) * (pose === 'cheer' ? 1.6 : 1.2), w: 420, h: 500 })); } catch (e) { /* no 3D: the card still works */ }
    return (R.frames[pose] = out);
  };
  const animate = (pose = 'ready') => {
    const img = $('#rae .rae-fig img'); if (!img) return;
    if (R.pose === pose && R.anim) return;
    clearInterval(R.anim); R.pose = pose;
    const f = frames(pose); if (!f.length) return;
    let k = 0; img.src = f[0];
    R.anim = setInterval(() => { k = (k + 1) % f.length; if (pose !== 'cheer' && pose !== 'pump') img.src = f[k]; else if (k < f.length) img.src = f[Math.min(k, f.length - 1)]; }, pose === 'cheer' ? 110 : 130);
  };

  // Type the line out; a press on Next finishes it first.
  const type = (p, html) => {
    clearInterval(R.typing);
    const plain = html.replace(/<[^>]+>/g, ''); let n = 0;
    p.textContent = '';
    R.typing = setInterval(() => { n += 2; if (n >= plain.length) { clearInterval(R.typing); R.typing = null; p.innerHTML = html; } else p.textContent = plain.slice(0, n); }, 16);
    p.dataset.full = html;
  };

  function layout() {
    const el = host(), st = stepOf();
    if (!el) return;
    const show = !!st && !R.suspended && !!PB.live && (screenOf(st) === PB.cur || screenOf(st) === '*');
    el.classList.toggle('on', show);
    // her face on the top bar's Ask Rae button (rendered once, then the bar shows it)
    if (!PB.raeFace && window.PB3D) { try { PB.raeFace = PB3D.url(RAE, { view: 'face', pose: 'ready', w: 120, h: 120 }); const b = $('#app .rae-ib'); if (b) b.innerHTML = `<img src="${PB.raeFace}" alt="">`; } catch (e) { /* the icon stays */ } }
    if (!show) return;
    const t = find(st.target), sc = PB.scale || 1, sr = stage().getBoundingClientRect();
    const spot = el.querySelector('.rae-spot'), card = el.querySelector('.rae-card');
    el.classList.toggle('click', !!(st.click && t));
    if (t) {
      const r = t.getBoundingClientRect(), pad = 10;
      // a slanted card (Route B) gets a slanted spotlight of its own shape, not the box around the slant
      let sk = 0;
      const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(t).transform || '');
      if (m) { const [, , c, d] = m[1].split(',').map(Number); if (Math.abs(c) > 0.01 && d) sk = Math.atan(c / d); }
      const w = (sk ? t.offsetWidth : r.width / sc) + pad * 2, h = (sk ? t.offsetHeight : r.height / sc) + pad * 2;
      const x = (r.left + r.width / 2 - sr.left) / sc - w / 2, y = (r.top + r.height / 2 - sr.top) / sc - h / 2;
      Object.assign(spot.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, transform: sk ? `skewX(${sk}rad)` : '' });
      spot.classList.toggle('sk', !!sk);
      spot.hidden = false;
      // the card sits on the side away from the target
      const right = x + w / 2 < PB.W / 2 && y + h / 2 > PB.H * 0.38;
      card.classList.toggle('r', right);
      // never cover the thing she points at: if the card (at the bottom) would overlap it, the card goes to the top
      card.classList.remove('top');
      const cr = card.getBoundingClientRect(), ch = cr.height / sc, cx0 = (cr.left - sr.left) / sc, cx1 = cx0 + cr.width / sc;
      const sh = sr.height / sc, overlapX = x < cx1 && x + w > cx0;
      if (overlapX && y + h > sh - ch - 30 && y > ch + 40) card.classList.add('top');
    } else { spot.hidden = true; card.classList.remove('r', 'top'); }
    el.classList.toggle('dim', !t);
  }

  function render() {
    const el = host(), st = stepOf(); if (!el || !st) return;
    const tour = TOURS[R.tour];
    el.querySelector('.rae-bub b').innerHTML = val(st.title);
    type(el.querySelector('.rae-bub p'), val(st.text));
    el.querySelector('.rae-bub small i').innerHTML = tour.steps.length > 1 ? tour.steps.map((_, k) => `<em class="${k < R.i ? 'd' : k === R.i ? 'o' : ''}"></em>`).join('') : '';
    const t = find(st.target);
    const nx = el.querySelector('.rae-next');
    nx.hidden = !!(st.click && t && !st.optional);
    nx.textContent = st.click && st.optional ? 'Later' : R.i === tour.steps.length - 1 ? 'Done' : 'Next';
    el.querySelector('.rae-skip').hidden = tour.steps.length < 2 || R.i === tour.steps.length - 1;
    animate(st.pose || 'bounce');
    layout();
    // cards that slide in move after the first measure: measure again once they settle
    clearTimeout(R.re1); clearTimeout(R.re2); R.re1 = setTimeout(layout, 320); R.re2 = setTimeout(layout, 800);
    PB.sfx('open');
  }

  function start(id, i = 0) {
    if (!TOURS[id] || seen().off) return false;
    R.tour = id; R.i = i; R.waitGo = null; R.suspended = false;
    render(); return true;
  }
  // Next button: first finishes the line being typed, then moves on
  function nextBtn() {
    const el = $('#rae .rae-bub p');
    if (R.typing && el) { clearInterval(R.typing); R.typing = null; el.innerHTML = el.dataset.full; return; }
    // "Later" on an optional press: skip the steps that would have happened behind it
    const st = stepOf(), steps = TOURS[R.tour]?.steps || [];
    if (st?.click && st.optional && st.go) while (steps[R.i + 1] && screenOf(steps[R.i + 1]) === st.go) R.i++;
    next();
  }
  function next() {
    const tour = TOURS[R.tour]; if (!tour) return;
    if (R.i >= tour.steps.length - 1) { end(false); return; }
    R.i++;
    const st = stepOf();
    if (screenOf(st) !== PB.cur) { R.suspended = true; layout(); return; } // waits for you to get there
    R.suspended = false;
    render();
  }
  function end(skipped) {
    if (R.tour) { seen()[R.tour] = skipped ? 'skipped' : true; save(); }
    R.tour = null; R.waitGo = null; R.suspended = false;
    clearInterval(R.anim); R.anim = null; R.pose = null;
    layout();
    // straight into the next tour that is due on this screen
    setTimeout(check, 250);
  }
  const nudge = () => { const s = $('#rae .rae-spot'); if (!s) return; s.classList.remove('nudge'); void s.offsetWidth; s.classList.add('nudge'); PB.sfx('bad'); };

  // Which tour is due here?
  function check() {
    if (R.tour || seen().off || !PB.live || PB.overlay) return;
    for (const [id, t] of Object.entries(TOURS)) {
      if (id[0] === '_' || seen()[id] || t.screen !== PB.cur) continue;
      if (!P()?.created && !t.pre) continue;
      if (t.when && !t.when()) continue;
      if (t.ready && !t.ready()) continue;
      if (start(id)) return;
    }
  }
  // "Ask Rae": the tour of this screen again (the one that fits what is on screen)
  function ask() {
    if (seen().off) { PB.toast('Rae is off. Turn her on in Settings, Coach.'); return; }
    const list = Object.entries(TOURS).filter(([, t]) => t.screen === PB.cur && (!t.ready || t.ready()));
    const pick = list.find(([id]) => id !== 'welcome' && id !== 'results') || list[0];
    if (pick) start(pick[0]);
    else start('_tip');
  }
  TOURS._tip = { screen: '*', steps: [{ title: 'I’m here', text: 'Nothing new on this screen. Settings, Coach replays any of my lessons.', pose: 'ready' }] };

  // While Rae is talking, only her card and the spotlighted button can be pressed (owner, 2026-12-12:
  // "you are allowing me to click anything and everything"). A press anywhere else nudges the spotlight.
  const talking = () => { const st = stepOf(); return st && !R.suspended && $('#rae')?.classList.contains('on') ? st : null; };
  const lockOut = (e) => {
    const st = talking(); if (!st) return false;
    if (e.target.closest?.('#rae .rae-card')) return false;
    const t = find(st.target);
    if (st.click && t && t.contains(e.target)) return false;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.();
    return true;
  };
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'dblclick', 'contextmenu']) document.addEventListener(ev, (e) => { lockOut(e); }, { capture: true, passive: false });
  document.addEventListener('click', (e) => {
    if (lockOut(e)) { nudge(); return; }
    const st = talking(); if (!st || !st.click) return;
    const t = find(st.target);
    if (!t || !t.contains(e.target)) return;
    const id = R.tour;
    setTimeout(() => {
      if (R.tour !== id) return;
      if (st.go) { R.waitGo = st.go; if (PB.cur === st.go) { R.waitGo = null; next(); } }
      else next();
    }, 60);
  }, true);

  // "How will I know if I need to come back?" (owner, 2026-12-12): every way into a place you haven't been
  // wears a lime NEW tag until Rae has shown you round it.
  const DOORS = {
    shop: '[data-go="shop"]', locker: '[data-go="locker"]', crew: '[data-go="crew"],[data-act="hubMode"][data-v="crew"]',
    season: '[data-go="season"]', quests: '[data-go="quests"]', profile: '[data-go="profile"]:not(.lvl):not(.plate)',
    friends: '[data-go="friends"]', ohow: '[data-act="hubMode"][data-v="online"]', settings: '[data-go="settings"]',
    howto: '[data-go="howto"],[data-act="hubMode"][data-v="practice"]', careerNew: '[data-act="hubMode"][data-v="career"],[data-go="career"]',
  };
  PB.newDoors = () => (P()?.created && !seen().off ? Object.keys(DOORS).filter((id) => !seen()[id]) : []);
  const tagDoors = () => {
    const app = $('#app'); if (!app) return;
    app.querySelectorAll('.rae-new').forEach((x) => x.remove());
    for (const id of PB.newDoors()) {
      app.querySelectorAll(DOORS[id]).forEach((el) => {
        if (el.closest('#rae') || el.querySelector('.rae-new')) return;
        if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        const tag = document.createElement('i'); tag.className = 'rae-new'; tag.textContent = 'NEW'; tag.setAttribute('aria-label', 'Not visited yet');
        el.appendChild(tag);
      });
    }
  };
  PB.tagDoors = tagDoors;

  // Scroll boxes: mark the ones that really scroll and which edges have more behind them (see real.css .sc-y).
  const SCROLLERS = '.rc-body,.mt-lk .mt-grid,.mt-deals,.gl-grid,.mt-cbody,.mt-main.tp,.pbody,.sheet,.modal,.fl-frows,.fl-frs,.cr-sum,.cr-fx,.cr-res';
  const markScroll = (el) => {
    const can = el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY);
    el.classList.toggle('sc-y', can);
    el.classList.toggle('sc-up', can && el.scrollTop > 4);
    el.classList.toggle('sc-dn', can && el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    // a "more below" cue on the page's main scroll box, until you reach the end
    if (el.classList.contains('rc-body')) {
      let cue = el.parentElement.querySelector(':scope > .sc-more');
      const want = can && el.classList.contains('sc-dn');
      if (want && !cue) { cue = document.createElement('div'); cue.className = 'sc-more'; cue.innerHTML = `${ic('down') || '↓'} More below`; el.parentElement.appendChild(cue); }
      if (cue) {
        if (!want) cue.remove();
        else { const pr = el.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect(), sc = PB.scale || 1; Object.assign(cue.style, { left: `${(r.left - pr.left + r.width / 2) / sc}px`, top: `${(r.bottom - pr.top) / sc - 40}px` }); }
      }
    }
  };
  const markAll = () => {
    const app = $('#ui-stage'); if (!app) return;
    // the page's main button belongs to the page, not to the scroll box (a faded box would fade it too)
    app.querySelectorAll('.rc-body .rc-go').forEach((g) => { const page = g.closest('.rx'); if (page) { page.querySelectorAll(':scope > .rc-go').forEach((x) => x.remove()); page.appendChild(g); } });
    app.querySelectorAll(SCROLLERS).forEach(markScroll);
  };
  PB.markScroll = markAll;
  document.addEventListener('scroll', (e) => { if (e.target?.matches?.(SCROLLERS)) markScroll(e.target); }, true);
  addEventListener('resize', () => setTimeout(markAll, 60));

  // after every render: follow the tour across screens, re-place the spotlight, start what is due
  const prevAfter = PB.after_render;
  PB.after_render = (def) => {
    prevAfter?.(def);
    try { PB.tryAllCheck(); netBanner(); tagDoors(); markAll(); setTimeout(markAll, 350); } catch (e) { /* never block a screen */ }
    if (TOURS._tip) TOURS._tip.screen = PB.cur;
    if (R.tour) {
      if (R.waitGo && PB.cur === R.waitGo) { R.waitGo = null; next(); return; }
      const st = stepOf();
      if (st && screenOf(st) === PB.cur) { if (R.suspended) { R.suspended = false; render(); } else layout(); }
      else { R.suspended = true; layout(); }
      return;
    }
    layout();
    setTimeout(check, 350);
  };
  addEventListener('resize', () => layout());

  // keys while Rae talks: Enter = Next (or presses the spotlighted button), Esc = skip
  const prevKey = PB.onKey;
  PB.onKey = (e) => {
    const st = stepOf();
    if (st && !R.suspended && screenOf(st) === PB.cur && !PB.overlay) {
      if (e.key === 'Enter') { e.preventDefault(); const t = find(st.target); if (st.click && t) t.click(); else nextBtn(); return false; }
      if (e.key === 'Escape') { e.preventDefault(); end(true); return false; }
      if (!/^(Tab|Shift|Control|Alt|Meta)$/.test(e.key)) { e.preventDefault(); return false; }
    }
    return prevKey ? prevKey(e) : undefined;
  };

  // ---- offline: say so where it matters, and what still works ------------------------------------------------
  const NET = ['ohow', 'ofriend', 'oroom', 'search', 'friends', 'crew'];
  const netBanner = () => {
    const app = $('#app'); if (!app) return;
    app.querySelector('.net-off')?.remove();
    if (navigator.onLine !== false || !NET.includes(PB.cur)) return;
    const b = document.createElement('div'); b.className = 'net-off'; b.setAttribute('role', 'status');
    b.innerHTML = `${ic('info')}<span><b>You’re offline.</b> Online matches, friends and crews come back when you reconnect. Quick Play, Career and the Academy work offline.</span>`;
    app.appendChild(b);
  };
  addEventListener('offline', () => { PB.toast('You’re offline. Quick Play, Career and the Academy still work.', 'bad'); netBanner(); });
  addEventListener('online', () => { PB.toast('Back online.'); netBanner(); });

  // ---- Settings -> Coach, and the Try everything switch ------------------------------------------------------
  PB.guide = { start, end, check, ask, reset: () => { const s = seen(), off = s.off; P().seen.guide = { off }; save(); }, R };
  A.raeReplay = ({ v }) => {
    const s = seen();
    if (v === 'all') { P().seen.guide = { off: s.off }; const c = P().seen; c.coach = {}; save(); PB.toast('All my lessons will show again.'); }
    else if (v === 'match') { P().seen.coach = {}; save(); PB.toast('Your next Quick Play has my lessons on court.'); }
    else if (v === 'welcome') { delete s.results; delete s.hub2; P().seen.coach = {}; save(); PB.closeOverlay?.(true); return A.firstMatch(); }
    else { delete s[v]; save(); PB.go(TOURS[v]?.screen || 'hub'); }
    return false;
  };
  A.raeAsk = () => { ask(); return false; };
  A.raeOff = () => { const s = seen(); s.off = !s.off; save(); if (s.off) end(true); PB.toast(s.off ? 'Rae is off. Turn her back on here any time.' : 'Rae is back.'); };
  A.tryAll = () => { const p = P(); p.tryAll = !p.tryAll; save(); PB.tryAllCheck(); save(); PB.toast(p.tryAll ? 'Every court and every piece of gear is open.' : 'Back to the normal unlocks.'); };
  A.academy = () => { G.tutorial(); return false; };
  A.careerJump = ({ v }) => {
    const p = P();
    if (!p.tryAll || !p.career) return;
    PB.toast('Playing your career forward…');
    PB.after(60, () => { const r = G.careerAuto.jumpTo(p.career, v); save(); PB.toast(r.ok ? `Done: ${r.weeks} weeks played.` : r.message); PB.go('career'); });
  };
  PB.coachTab = () => {
    const s = seen(), p = P();
    const row = PB.rsRow;
    const tog = (on, act) => `<button class="rs-tog ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" data-act="${act}"><i></i><span>${on ? 'On' : 'Off'}</span></button>`;
    return row('Coach Rae', 'Shows you around the first time you do anything.', tog(!s.off, 'raeOff'))
      + row('Try everything', 'Every court and every piece of gear open now, for trying things out. Career keeps its own story: its parts open as your career gets there.', tog(!!p.tryAll, 'tryAll'))
      + row('First steps again', 'Your first match with me on court, then the tour of home.', K.btn('Replay', { k: SEC, size: 'sm', act: 'raeReplay', v: 'welcome' }))
      + row('Lessons on court', 'Rae teaches again in your next Quick Play: serve, timing, shots, power, energy.', K.btn('Turn on', { k: SEC, size: 'sm', act: 'raeReplay', v: 'match' }))
      + row('Every screen tour', 'Shop, Locker, Crew, Career and the rest show their tour again.', K.btn('Replay all', { k: SEC, size: 'sm', act: 'raeReplay', v: 'all' }))
      + row('The Academy', 'Nine drills with the ball machine, then a real point.', K.btn('Go to the Academy', { k: SEC, size: 'sm', act: 'academy' }))
      + (p.tryAll && p.career && !p.career.retired && p.career.moments?.on && G.careerAuto
        ? row('Jump my career to', 'Plays your career forward week by week, the way a hard-working player would. Only while Try everything is on.',
          `<span class="rc-row">${[['circuit', 'Circuit'], ['national', 'National'], ['pro', 'Pro'], ['retired', 'Retired']].map(([k, n]) => K.btn(n, { k: SEC, size: 'sm', act: 'careerJump', v: k })).join('')}</span>`)
        : '');
  };

  // Try everything starts on (owner, 2026-12-11: "give me access to everything right now"); Settings turns it off.
  // It opens courts and gear only. Career unlocks as the career goes (owner, 2026-12-12): a career that Try
  // everything opened earlier is put back on its own story (src/career/index.js closeEverything).
  PB.tryAllCheck = () => {
    const p = P(); if (!p) return;
    if (p.tryAll === undefined) { p.tryAll = true; save(); }
    if (p.career?.tryAll && !p.career.retired && G.career?.closeEverything) { G.career.closeEverything(p.career); save(); }
  };
})();

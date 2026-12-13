// ROUTE B · How to play: the academy. Ten short drills, the shot keys, the timing ring, and Coach Rae. Never forced.
S.mh = S.mh ?? { sel: null };
M_.drillSel = () => { const d = S.mh.sel; if (d !== null && d !== undefined) return d; const n = D.DRILLS.findIndex((_, i) => !S.drills.has(i)); return n < 0 ? 0 : n; };
PB.act('mdsel', ({ i }) => { S.mh.sel = +i; });
PB.act('mdrill', () => { PB.sfx('go'); G.tutorial(); return false; }); // the Academy runs all drills in order, then a real point


M_.ring = (cls, size = 120) => `<svg class="mt-rg2 ${cls}" width="${size}" height="${size}" viewBox="0 0 120 120"><circle cx="60" cy="60" r="16" class="ball"/><circle cx="60" cy="60" r="30" class="tg"/><circle cx="60" cy="60" r="56" class="rn"/></svg>`;
M_.howDrills = () => `<div class="mt-dgrid">${D.DRILLS.map(([n, t], i) => {
  const done = S.drills.has(i), sel = M_.drillSel() === i;
  return `<button class="mt-sk mt-dr ${sel ? 'sel' : ''} ${done ? 'done' : ''}" data-act="mdsel" data-i="${i}" aria-pressed="${sel}" aria-label="Drill ${i + 1}, ${esc(n)}, ${done ? 'done' : 'not done'}"><b class="mt-drn">${i + 1}</b><span><b>${esc(n)}</b><small>${esc(t)}</small></span>${done ? `<span class="mt-tag ok">${ic('check')}Done</span>` : ''}</button>`;
}).join('')}</div>`;
M_.howKeys = () => `<div class="mt-kcs">${D.SHOTS.map(([id, k, n, t]) => `<div class="mt-kc mt-sk"><span class="mt-key"><b>${k}</b></span><h3>${n}</h3><small>${t}</small></div>`).join('')}</div>
  <div class="mt-kcs3">${[['Shift', 'Attack', 'Hold it with a shot for a harder, riskier hit. It tires you faster.'], ['← ↑ ↓ →', 'Aim', 'Pick where the ball goes: left, right, short, deep.'], ['W A S D', 'Move', 'Only in Manual or Hybrid movement. Casual moves for you.']].map(([k, n, t]) => `<div class="mt-kc3 mt-sk"><span class="mt-key wide"><b>${k}</b></span><span><h3>${n}</h3><small>${t}</small></span></div>`).join('')}</div>`;
M_.howTiming = () => `<div class="mt-tm"><div class="mt-demo">${M_.ring('go', 330)}<small>Press the shot key as the outer ring closes on the ball</small></div>
  <div class="mt-grades">${[['PERFECT', 'Ring lands on the ball', 'var(--ok)', 'pf', 'Most power and control'], ['GOOD', 'A hair either side', 'var(--cy)', 'gd', 'Solid, safe contact'], ['EARLY', 'Ring still wide', 'var(--gold)', 'er', 'Weak and floaty, drifts out'], ['LATE', 'Ring already gone', 'var(--bad)', 'lt', 'Mishit, often into the net']].map(([g, a, c, cls, t]) => `<div class="mt-gr mt-sk" style="--rc:${c}">${M_.ring(cls, 96)}<span><b style="color:${c}">${g}</b><small>${a}</small></span><em>${t}</em></div>`).join('')}</div></div>`;

PB.screen('howto', {
  title: 'How to play',
  laws: [
    ['active', 'Nothing here is required. Back is always one key away, and the academy teaches by playing short drills, not by reading a manual.'],
    ['chunking', 'Drills, keys and timing are three tabs; the ten drills sit in two short columns of five.'],
    ['goal', 'The header counts drills done (3 of 10) and the primary button always points at the next one you have not finished.'],
    ['mental', 'The key chart uses the same J K L I layout as the match screen, so what you learn here is what you press there.'],
    ['working', 'The timing ring is demonstrated, not described: an animated ring closes beside four labelled examples of early, perfect, good and late.'],
    ['aesthetic', 'The coach is a speech-bubble card with a monogram, not a character, so the academy stays as quiet as a menu.'],
    ['restorff', 'One orange button, "Start drill". The coach speaks in the only speech bubble on the screen.'],
  ],
  render() {
    const tab = PB.tab('howto', 'drills'), i = M_.drillSel(), d = D.DRILLS[i], done = S.drills.size;
    const tabs = K.tabs([['drills', 'Drills'], ['keys', 'Shot keys'], ['timing', 'Timing ring']], tab);
    const body = { drills: M_.howDrills, keys: M_.howKeys, timing: M_.howTiming }[tab]();
    const say = { drills: `Drill ${i + 1}: ${d[1]}. It takes under a minute, and you can skip any of them.`, keys: 'Four shots, four keys. Start with J and K. The rest will come when you play.', timing: 'Do not chase perfect. Good timing wins most points.' }[tab];
    return `<div class="mt-l mt-hwrap"><div class="mt-head">${K.ribbon('How to play', 'Academy · learn by playing')}<span class="sp"></span><div class="mt-hprog"><small>Drills done</small><b>${done}<em> of ${D.DRILLS.length}</em></b>${K.bar(PB.pct(done, 0, D.DRILLS.length), { cls: 'thin', col: 'var(--ok)' })}</div></div>
      <div class="mt-tabrow">${tabs}</div><div class="mt-pbody2">${body}</div></div>
      <div class="mt-ipw mt-coachw"><div class="mt-ip mt-bubble" style="--rc:var(--cy)"><i class="mt-glow"></i><span class="mt-coachav">R</span><div class="mt-ipt"><small>Coach Rae</small><p class="mt-say">${esc(say)}</p>${tab === 'drills' ? `` : ''}</div></div></div>
      <div class="mt-foot">${K.btn(done ? 'Replay the Academy' : 'Start the Academy', { k: 'pri', size: 'lg', icon: 'play', act: 'mdrill', primary: true })}</div>`;
  },
});

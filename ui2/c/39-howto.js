// ROUTE C · Tips (How to play): Drills as cards, Shot keys, Timing. Optional: learn by playing.
PB.act('mdrill', () => { PB.sfx('go'); G.tutorial(); return false; }); // the Academy runs all drills in order, then a real point

PB.screen('howto', {
  title: 'How to play', nav: 'howto',
  laws: [
    ['active', 'Nothing here is forced. Three tabs, drills as cards you can skip, and the main button just says Start drill.'],
    ['chunking', 'Ten drills, four shot keys and one timing ring are split across three tabs, so each page teaches one thing.'],
    ['working', 'The key map is drawn as real keycaps with the shot name beside them, so no one has to remember what L does.'],
    ['goal', 'Finished drills carry a teal tick and the page opens on the first one you have not done.'],
    ['similarity', 'The four shots use the same keycap everywhere: here, on the shot bar in a match and in Settings.'],
    ['restorff', 'The timing ring is the only thing that moves on the page, so your eyes go straight to the idea that is hardest to explain in words.'],
  ],
  render() {
    const T = PB.tab('howto', 'drills'), tabs = K.tabs([['drills', 'Drills'], ['keys', 'Shot keys'], ['timing', 'Timing']], T);
    let body, bar;
    if (T === 'drills') {
      let sel = S.mt.sel.drill; if (sel === undefined || !D.DRILLS[+sel]) sel = String(D.DRILLS.findIndex((_, i) => !S.drills.has(i)) >= 0 ? D.DRILLS.findIndex((_, i) => !S.drills.has(i)) : 0); S.mt.sel.drill = sel;
      const d = D.DRILLS[+sel], done = S.drills.has(+sel);
      body = `<div class="mt-drs mt-in">${D.DRILLS.map(([n, g], i) => M_.pick(`<span class="mt-dr ${S.drills.has(i) ? 'done' : ''} ${String(i) === sel ? 'on' : ''}"><i class="no">${String(i + 1).padStart(2, '0')}</i><strong>${n}</strong><small>${g}</small><span class="st">${S.drills.has(i) ? `${ic('check')}Done` : 'To do'}</span></span>`, 'msel', 'drill', String(i), `Drill ${i + 1}, ${n}, ${S.drills.has(i) ? 'done' : 'not done'}`)).join('')}</div>`;
      bar = M_.bar(`<div class="mt-bt"><b>${String(+sel + 1).padStart(2, '0')} · ${d[0]}</b><span>${d[1]}.</span><span>${done ? 'You have done this one. Repeat it any time.' : 'Optional. You can also just play a match and learn as you go.'}</span></div>`, K.btn(done ? 'Replay the Academy' : 'Start the Academy', { k: 'pri', size: 'lg', icon: 'play', act: 'mdrill', primary: true }));
    } else if (T === 'keys') {
      body = `<div class="mt-kw"><div class="mt-kcs mt-in">${D.SHOTS.map(([id, k, n, desc]) => `<div class="mt-kc"><span class="mt-kbd big">${k}</span><strong>${n}</strong><small>${desc}</small></div>`).join('')}</div>
        <div class="mt-kx">${[['Shift', 'Attack: hold for a harder shot'], ['← ↑ → ↓', 'Aim where the ball goes'], ['W A S D', 'Move around the court']].map(([k, t]) => `<span><span class="mt-kbd">${k}</span>${t}</span>`).join('')}</div></div>`;
    } else {
      body = `<div class="mt-tm mt-in"><div class="mt-tring"><i class="tg"></i><i class="cl"></i><b>Press</b></div>
        <div class="mt-tl"><p>A ring closes in on the ball. Press the shot key as it meets the line.</p>
          ${[['PERFECT', 'Ring meets the line', 'p'], ['GOOD', 'Close to the line', 'g'], ['EARLY', 'Ring is still wide', 'e'], ['LATE', 'Ring has passed the line', 'l']].map(([a, b, c]) => `<div class="g ${c}"><b>${a}</b><span>${b}</span></div>`).join('')}</div></div>`;
    }
    bar = bar || M_.bar(`<div class="mt-bt"><b>${T === 'keys' ? 'Four shots, four keys' : 'Timing is the skill'}</b><span>${T === 'keys' ? 'The same keys work in every mode. Change presets in Settings.' : 'Wider or tighter windows are in Settings.'}</span></div>`, K.btn('Try a drill', { k: 'pri', size: 'lg', icon: 'target', act: 'tab', v: 'drills', primary: true }));
    return `<div class="mt-pg how">
      ${M_.head('How to play', 'Learn by playing · nothing here is required', '')}
      <div class="mt-tabrow">${tabs}${T === 'drills' ? `<span class="mt-sub">${S.drills.size} of ${D.DRILLS.length} done</span>` : ''}</div>
      <div class="mt-main tp">${body}</div>${bar}
    </div>`;
  },
});

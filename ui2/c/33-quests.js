// ROUTE C · Quests: Daily / Weekly tabs, three tall cards. A finished quest is itself the claim button; one "Claim all" sits bottom right.
// the save's real rewards (core/state.js S.questReward); quests and the daily bonus pay themselves,
// so there is nothing here that adds coins (core/state.js answers the claim buttons)
Object.defineProperty(M_, 'QREW', { configurable: true, get: () => { const r = S.questReward || {}; const v = (k, l) => [r[k]?.coins || 0, r[k]?.season || 0, l]; return { daily: v('daily', 'Daily'), weekly: v('weekly', 'Weekly') }; } });
Object.defineProperty(M_, 'BONUS', { configurable: true, get: () => S.questReward?.allDailies?.coins || 0 });
PB.act('mqclaim', ({ k, i }) => PB.acts.qclaim({ k, i }));

PB.screen('quests', {
  title: 'Quests',
  laws: [
    ['hicks', 'Two tabs and three cards each. The six quests never share a screen.'],
    ['goal', 'Every card shows a progress ring and a count, and the bar at the bottom shows how close you are to the daily bonus.'],
    ['restorff', 'Only a finished quest lights up in teal and pulses. In-progress cards stay quiet, so the thing to do is obvious.'],
    ['fitts', 'Claim all is the one large plum button, bottom right; a finished card can also be tapped directly to claim it.'],
    ['zeigarnik', 'Reset timers count down on the page, so unfinished quests keep nudging you back before they expire.'],
    ['tesler', 'The bonus pays out the moment the third daily is claimed. There is no separate step to remember.'],
  ],
  render() {
    const T = PB.tab('quests', 'daily'), list = S.quests[T], [coin, pts, label] = M_.QREW[T];
    const ready = list.filter((q) => q[1] >= q[2] && !q[3]).length, end = S.mt.qend[T];
    const tabs = K.tabs([['daily', 'Daily', S.quests.daily.filter((q) => q[1] >= q[2] && !q[3]).length], ['weekly', 'Weekly', S.quests.weekly.filter((q) => q[1] >= q[2] && !q[3]).length]], T);
    const R = 56, C = 2 * Math.PI * R;
    const cards = list.map((q, i) => {
      const [txt, pr, goal, done] = q, ok = pr >= goal, st = done ? 'done' : ok ? 'ready' : '';
      const ring = `<div class="mt-ring"><svg viewBox="0 0 140 140"><circle cx="70" cy="70" r="${R}" class="bg"/><circle cx="70" cy="70" r="${R}" class="fg" stroke-dasharray="${(C * PB.clamp(pr / goal, 0, 1)).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 70 70)"/></svg><b>${done ? ic('check') : `${Math.min(pr, goal)}<small>/${goal}</small>`}</b></div>`;
      const body = `<span class="qk">${label} ${i + 1}</span><strong>${esc(txt)}</strong>${ring}<span class="qr"><span>${M_.coins(coin)}</span><span><b>+${pts}</b> season pts</span></span>
        <span class="qs ${st}">${done ? `${ic('check')}Claimed` : ok ? `Tap to claim` : `${goal - pr} to go`}</span>`;
      const swap = T === 'daily' && !ok && !done ? `<button class="mt-swap" data-act="qswap" data-i="${i}" ${S.swaps ? '' : 'disabled'} aria-label="Swap this quest">${ic('swap')}<span>${S.swaps ? 'Swap' : 'Used'}</span></button>` : '';
      return ok && !done
        ? `<button class="mt-qc ready" data-act="mqclaim" data-k="${T}" data-i="${i}" aria-label="Claim ${esc(txt)}">${body}</button>`
        : `<div class="mt-qc ${st}">${body}${swap}</div>`;
    }).join('');
    const n = S.quests.daily.filter((q) => q[3]).length;
    const left = T === 'daily'
      ? `<div class="mt-bt wide"><b>${S.mt.bonus ? 'Daily bonus claimed' : `Finish all three: bonus ${M_.BONUS} Coins`}</b>${K.bar(S.mt.bonus ? 100 : n / 3 * 100, { cls: 'big', col: 'var(--gold)', label: S.mt.bonus ? 'Done' : `${n} / 3 claimed` })}</div>`
      : `<div class="mt-bt"><b>Weekly quests</b><span>They ask for variety, not grinding. Different shots and different modes all count.</span></div>`;
    const btn = ready ? K.btn(`Claim all (${ready})`, { k: 'plum', size: 'lg', icon: 'gift', act: 'mqall', v: T, primary: true }) : K.btn('Play a match', { k: 'pri', size: 'lg', icon: 'play', act: 'hubMode', v: 'quick', primary: true });
    return `<div class="mt-pg qst">
      ${M_.head('Quests', 'Variety, not grinding', `<span class="mt-sub">${label} quests reset in <u data-end="${end}">${PB.tl(end - Date.now())}</u></span>${K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true })}`)}
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-main mt-in">${cards}</div>
      ${M_.bar(left, btn)}
    </div>`;
  },
});

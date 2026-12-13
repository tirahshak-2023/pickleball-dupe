// ROUTE B · Quests: three daily, three weekly, one "claim all". Progress reads like a stat graphic.
S.mq = S.mq ?? { bonus: false };
M_.T = { get day() { return S.questEnds?.daily || Date.now(); }, get week() { return S.questEnds?.weekly || Date.now(); } }; // the real reset times (core/state.js)
M_.qreward = (k) => { const r = S.questReward?.[k] || { coins: 0, season: 0 }; return [r.coins, r.season]; }; // the save's real rewards
M_.qbonus = () => S.questReward?.allDailies || { coins: 0, season: 0 };
M_.dailyDone = () => S.quests.daily.filter((q) => q[3]).length;

M_.qrow = (k, i, q) => {
  const [text, cur, goal, claimed] = q, ready = cur >= goal, [c, p] = M_.qreward(k), pct = PB.pct(cur, 0, goal);
  const act = claimed ? `<span class="mt-tag ok">${ic('check')}Claimed</span>`
    : ready ? K.btn('Claim', { k: 'sec', size: 'sm', icon: 'gift', act: 'qclaim', d: { k, i } }).replace('data-act="qclaim"', `data-act="qclaim" data-sfx="coin"`)
      : k === 'daily' ? `<button class="mt-swap" data-act="qswap" data-i="${i}" ${S.swaps ? '' : 'disabled'} aria-label="Swap this quest">${ic('swap')}<span>${S.swaps ? 'Swap' : 'No swaps left'}</span></button>` : `<span class="mt-tag">${ic('lock')}${goal - cur} to go</span>`;
  return `<div class="mt-q ${claimed ? 'claimed' : ready ? 'ready' : ''}">
    <div class="mt-qn"><b>${claimed ? ic('check') : cur}</b><small>${claimed ? 'Done' : `of ${goal}`}</small></div>
    <div class="mt-qm"><p>${esc(text)}</p>${K.bar(pct, { cls: 'big', col: claimed ? 'var(--ok)' : ready ? 'var(--ok)' : 'var(--cy)', label: ready || claimed ? 'Complete' : `${pct}%` })}
      <div class="mt-qr"><span>${M_.coins(c)}</span><span class="mt-pts">+${p} season pts</span></div></div>
    <div class="mt-qa">${act}</div></div>`;
};

PB.screen('quests', {
  title: 'Quests',
  laws: [
    ['chunking', 'Two tabs, Daily and Weekly, each with three quests. A tab badge tells you what is ready to claim on the one you are not looking at.'],
    ['goal', 'Every bar shows how far you are and the number still to go; the daily bonus segments fill as you claim, pulling you to the third.'],
    ['restorff', 'Only "Claim all" is orange. Individual Claim buttons are cyan, so the one fast path stands out.'],
    ['tesler', 'Claiming six things one by one is complexity we absorbed: one button claims everything that is ready, on both tabs, bonus included.'],
    ['zeigarnik', 'Unfinished quests keep their numbers and progress bars visible, and each tab keeps its own reset timer.'],
  ],
  render() {
    const tab = PB.tab('quests', 'daily'), k = tab === 'weekly' ? 'weekly' : 'daily';
    const n = M_.claimable(), dd = M_.dailyDone(), elig = dd === 3 && !S.mq.bonus, ready = n + (elig ? 1 : 0);
    const rdy = (kk) => S.quests[kk].filter((q) => q[1] >= q[2] && !q[3]).length + (kk === 'daily' && elig ? 1 : 0);
    const tabs = K.tabs([['daily', 'Daily', rdy('daily')], ['weekly', 'Weekly', rdy('weekly')]], k);
    const body = K.panel(k === 'daily' ? 'Today' : 'This week', S.quests[k].map((q, i) => M_.qrow(k, i, q)).join(''), { cls: 'mt-qp', aside: `${ic('clock')} Resets in <b data-end="${M_.T[k === 'daily' ? 'day' : 'week']}">…</b>` });
    const bonus = k === 'daily' ? `<div class="mt-bonus ${elig ? 'ready' : ''}">
        <i>${ic('gift')}</i><div><b>Finish all three dailies</b><small>Bonus · +${M_.qbonus().coins} Coins · +${M_.qbonus().season} season points</small></div>
        <div class="mt-segs">${[0, 1, 2].map((s) => `<i class="${s < dd ? 'f' : ''}"></i>`).join('')}<em>${S.mq.bonus ? 'Bonus claimed' : `${dd} of 3 claimed`}</em></div>
        ${elig ? K.btn('Claim bonus', { k: 'sec', size: 'sm', icon: 'gift', act: 'mbonus' }) : ''}
      </div>` : '';
    return `<div class="mt-wrap">
      <div class="mt-head">${K.ribbon('Quests', 'Variety pays · not grinding')}</div>
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-qone">${body}${bonus}</div>
    </div>
    <div class="mt-foot">${ready ? K.btn(`Claim all (${ready})`, { k: 'pri', size: 'lg', icon: 'gift', act: 'mclaimall', primary: true }) : K.btn('Play to make progress', { k: 'pri', size: 'lg', icon: 'play', go: 'play', primary: true })}</div>`;
  },
  after(el) { PB.$$('[data-end]', el).forEach((e) => { e.textContent = PB.tl(+e.dataset.end - Date.now()); }); },
});

// ROUTE B · Hub (Home). Minimal: one tall glass card per way to play, a slim chest strip. No characters, no photos.
const hubChest = (c, i) => {
  if (!c) return `<button class="cs empty" data-act="chest" data-v="${i}" aria-label="Empty slot"><span>${ic('plus')}</span></button>`;
  const r = D.RARITY[c.t];
  const t = c.st === 'ready' ? '<b class="rdy">Open</b>' : c.st === 'unlocking' ? `<b data-end="${c.end}">${PB.tl(c.end - Date.now())}</b>` : c.st === 'queued' ? '<b>Queued</b>' : `<b>${r.h}h</b>`;
  return `<button class="cs ${c.st}" style="--rc:${r.col}" data-act="chest" data-v="${i}" ${c.st === 'ready' ? 'data-sfx="chest"' : ''} aria-label="${r.n} chest, ${c.st}">${K.chest(c.t, c.st === 'ready')}${t}</button>`;
};
PB.screen('hub', {
  title: 'Home', nav: 'hub', wash: 'hub', noBack: true,
  laws: [
    ['hicks', 'Four cards, four ways to play. Quests, season and friends sit behind the top-bar icons, so the decision on this page is only "how do I want to play?".'],
    ['restorff', 'Only the focused card lifts and shows its orange edge, so what Enter will do is always obvious.'],
    ['chunking', 'Modes are one group and chests another; the gap between them tells you which is which.'],
    ['zeigarnik', 'Chest timers keep counting here and a ready chest glows green.'],
    ['jakobs', 'Console sports games (FIFA, Real Cricket) open on a row of mode cards. Players already know how this works.'],
    ['fitts', 'Each card is about 400 by 520 px and the whole card is the target.'],
  ],
  render() {
    const p = S.prefs, fm = D.FORMATS.find((f) => f[0] === p.format)[1], len = D.LENGTHS.find((l) => l[0] === p.length)[1];
    const nb = D.CREW.battles.find((b) => b.playable) || D.CREW.battles[0], claim = ['daily', 'weekly'].reduce((n, k) => n + S.quests[k].filter((q) => q[1] >= q[2] && !q[3]).length, 0);
    const CARDS = [
      ['quick', 'Quick Play', 'ball', 'Practice against a bot', `${fm} · ${len.replace(/^(One game|Quick game) to /, 'to ')}`],
      ['online', 'Online', 'globe', 'Ranked or with a friend', `Level ${S.lv.singles.toFixed(2)}`],
      ['crew', 'Crew', 'crew', !S.crew.member ? 'Join or start a crew' : nb ? `${D.CREW.name} vs ${nb.vs}` : D.CREW.name, !S.crew.member ? 'Play together' : nb ? (nb.state || nb.when) : 'Practise with your crew'],
      ['career', 'Career', 'career', S.career.locked ? PB.CAREER_LOCKED : S.career.staged ? (S.career.next || S.career.stageName) : S.career.started ? (S.career.next ? `Next: ${S.career.next}` : `$${PB.fmt(S.career.money)} · Level ${S.career.level}`) : 'Start your pro life',
        S.career.locked ? 'Locked' : S.career.staged ? S.career.stageName : S.career.started ? `Season ${S.career.season} · Week ${S.career.wk}` : 'Your own sim career'],
    ];
    return `<div class="hubb">
      <div class="hcards">${CARDS.map(([id, name, icon, a, b], i) => `<button class="hc ${id} ${id === 'career' && S.career.locked ? 'locked' : ''}" data-act="hubMode" data-v="${id}" ${i === 0 ? 'data-primary' : ''}><i class="wm">${ic(icon)}</i><small>${esc(b)}</small><b>${name}</b><em>${esc(a)}</em><span class="go">${id === 'career' && S.career.locked ? `${ic('lock')}<span>Locked</span>` : `${ic('play')}<span>${id === 'career' && !S.career.started ? 'Start' : 'Play'}</span>`}</span></button>`).join('')}</div>
      <div class="chests"><small>Chests</small><div>${S.chests.map(hubChest).join('')}<button class="cs free ${S.free.n > 0 ? 'ready' : ''}" ${S.free.n > 0 ? 'data-act="freeChest" data-sfx="chest"' : 'disabled'}>${K.chest('free')}<b ${S.free.n > 0 ? 'class="rdy"' : `data-end="${S.free.next}"`}>${S.free.n > 0 ? 'Free' : PB.tl(S.free.next - Date.now())}</b></button></div></div>
      ${claim ? `<button class="hint-claim" data-go="quests"><span>${ic('quests')}${claim} quest${claim > 1 ? 's' : ''} ready to claim</span></button>` : ''}
    </div>`;
  },
});

// ROUTE C · Hub (Home). Real Cricket-style: left text menu, a row of tall mode cards (the middle one lifts), chests on the right edge,
// two promo strips below. No characters, no photos.
const hubChestC = (c, i) => {
  if (!c) return `<button class="rc empty" data-act="chest" data-v="${i}" aria-label="Empty slot">${ic('plus')}</button>`;
  const r = D.RARITY[c.t];
  const t = c.st === 'ready' ? 'OPEN' : c.st === 'unlocking' ? `<u data-end="${c.end}">${PB.tl(c.end - Date.now())}</u>` : c.st === 'queued' ? 'QUEUE' : `${r.h}H`;
  return `<button class="rc ${c.st}" data-act="chest" data-v="${i}" ${c.st === 'ready' ? 'data-sfx="chest"' : ''} aria-label="${r.n} chest, ${c.st}">${K.chest(c.t, c.st === 'ready')}<small>${t}</small>${c.st === 'ready' ? '<i class="dotbadge">!</i>' : ''}</button>`;
};
PB.screen('hub', {
  title: 'Home', nav: 'hub', noBack: true,
  laws: [
    ['hicks', 'Five cards, five ways to play. Quests, season and friends sit in the top bar, so this page asks one question: how do you want to play?'],
    ['restorff', 'Only the middle card is large and lit in teal. Arrow keys or the pointer move the light, so the focus is always obvious.'],
    ['serial', 'Quick Match is the centre and the default; Career and Practice sit at the ends where people also look first.'],
    ['chunking', 'Menu on the left, modes in the middle, chests on the right edge, offers at the bottom: four zones, each with one job.'],
    ['zeigarnik', 'A ready chest has a red dot and a timer keeps counting on the right edge.'],
    ['jakobs', 'This is the layout Real Cricket and many sports games use for home, so no one has to learn it.'],
  ],
  render() {
    const p = S.prefs, fm = D.FORMATS.find((f) => f[0] === p.format)[1], len = D.LENGTHS.find((l) => l[0] === p.length)[1];
    const nb = D.CREW.battles.find((b) => b.playable) || D.CREW.battles[0], g = D.GBY[S.deal?.id], tier = PB.tierOf();
    const nextReward = D.TRACK.find((r) => r.t > tier);
    const cards = [
      ['Career', 'career', { act: 'hubMode', v: 'career', lock: S.career.locked ? 'Locked' : '', sub: S.career.locked ? PB.CAREER_LOCKED : S.career.staged ? (S.career.next || S.career.stageName) : S.career.started ? `Week ${S.career.wk}${S.career.next ? ` · ${S.career.next}` : ''}` : 'Start your pro life' }],
      ['Online', 'globe', { act: 'hubMode', v: 'online', tag: 'Ranked', sub: `Level ${S.lv.singles.toFixed(2)}` }],
      ['Quick match', 'ball', { act: 'hubMode', v: 'quick', primary: true, sub: `${fm} · ${len}` }],
      ['Crew', 'crew', { act: 'hubMode', v: 'crew', sub: !S.crew.member ? 'Join or start a crew' : nb ? `${nb.state} · vs ${nb.vs}` : D.CREW.name }],
      ['Practice', 'target', { go: 'howto', sub: `10 drills · ${S.drills.size} done` }],
    ];
    return `<div class="hubc">
      <div class="mrow tilts">${cards.map(([t, i, o]) => K.card(t, i, { ...o, cls: 'tilt' })).join('')}</div>
      <div class="dots">${cards.map((_, i) => `<i class="${i === 2 ? 'on' : ''}"></i>`).join('')}</div>
      <aside class="rcol">${S.chests.map(hubChestC).join('')}${S.free.n > 0 ? `<button class="rc ready free" data-act="freeChest" data-sfx="chest">${K.chest('free', true)}<small>FREE</small><i class="dotbadge">!</i></button>` : `<button class="rc free" disabled>${K.chest('free')}<small><u data-end="${S.free.next}">${PB.tl(S.free.next - Date.now())}</u></small></button>`}</aside>
      <div class="promos">
        <div class="promo a"><span class="pt"><b>Daily deal</b><small>${S.deal.bought ? 'Added to your locker' : `${esc(g.name)} · 30% off`}</small></span>${S.deal.bought ? '' : K.btn(`Buy ${K.coin(Math.round(g.price * 0.7))}`, { k: 'plum', size: 'sm', act: 'buy', d: { what: 'deal' } })}</div>
        <div class="promo b"><span class="pt"><b>Season · tier ${tier}</b><small>${nextReward ? `Next reward at tier ${nextReward.t}: ${nextReward.ch ? D.RARITY[nextReward.ch].n + ' chest' : nextReward.c + ' coins'}` : 'Season complete'}</small></span>${K.btn('Track', { k: 'ghost', size: 'sm', go: 'season' })}</div>
      </div>
    </div>`;
  },
  after(el) {
    const cards = PB.$$('.mcard', el), dots = PB.$$('.dots i', el);
    const sel = (c) => { cards.forEach((x, i) => { x.classList.toggle('sel', x === c); dots[i]?.classList.toggle('on', x === c); }); };
    cards.forEach((c) => { c.addEventListener('mouseenter', () => sel(c)); c.addEventListener('focus', () => sel(c)); });
    sel(cards[2]);
  },
});

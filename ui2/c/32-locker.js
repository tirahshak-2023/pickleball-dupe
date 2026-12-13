// ROUTE C · Locker: a catalogue of owned and locked gear, a small live 3D athlete on a dark stage (the only character allowed here).
// Tap a card to try it on the athlete, then press the one Equip button.
M_.LG = { paddle: ['paddle'], shoes: ['shoes'], kit: ['kit'], extra: ['head', 'eyes', 'band'] };
M_.ltab = () => { const t = PB.tab('locker', 'paddle'); return ['head', 'eyes', 'band'].includes(t) ? 'extra' : M_.LG[t] ? t : 'paddle'; };
M_.lockItems = (tab) => {
  const list = D.GEAR.filter((g) => M_.LG[tab].includes(g.slot));
  const rank = (g) => (S.equipped[g.slot] === g.id ? 0 : S.owned.has(g.id) ? 1 : 2);
  return list.map((g, i) => [g, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
};
PB.act('mwear', (a, el, e) => {
  const g = D.GBY[a.id], off = S.equipped[g.slot] === a.id && g.slot !== 'kit' && g.slot !== 'paddle';
  PB.acts.wear(a, el, e);
  PB.toast(off ? `Took off ${esc(g.name)}` : `Wearing ${esc(g.name)}`); PB.sfx('go');
});
PB.act('mbest', () => {
  const ar = D.ARENAS[PB.arenaIdx()], swaps = [];
  if (M_.mount) M_.turn = M_.mount.turn;
  for (const slot of ['paddle', 'shoes', 'kit', 'band', 'eyes']) {
    const cur = D.GBY[S.equipped[slot]], pool = D.GEAR.filter((g) => g.slot === slot && S.owned.has(g.id));
    const best = pool.sort((a, b) => M_.score(b) - M_.score(a) || a.tier - b.tier)[0];
    if (best && (!cur ? (slot === 'eyes' || slot === 'band') : M_.score(best) > M_.score(cur))) { S.equipped[slot] = best.id; swaps.push(best.name); }
  }
  PB.toast(swaps.length ? `Best for ${esc(ar.n)}: ${esc(swaps.join(', '))}` : `Already your best setup for ${esc(ar.n)}`);
  PB.sfx(swaps.length ? 'perfect' : 'tick');
});
PB.act('mtoshop', ({ id }) => {
  const g = D.GBY[id]; S.tab.shop = 'gear'; S.mt.shopTier = g.rar; S.mt.pg.shopg = 0;
  S.mt.sel.shop = id === S.deal.id && !S.deal.bought ? 'deal' : 'gear:' + id; PB.closeOverlay(true); PB.go('shop'); return false;
});

PB.screen('locker', {
  title: 'Locker', nav: 'locker',
  laws: [
    ['hicks', 'Four tabs, at most four cards a page and one Equip button. All 18 pieces never appear as a wall.'],
    ['working', 'The athlete wears what you tap, and the effects box shows the total of what you have on, so nothing is held in your head.'],
    ['tesler', '"Best for my arena" does the tier maths for you: it wears the owned pieces that count most under your arena cap.'],
    ['doherty', 'Selecting a card changes the live 3D athlete at once; Equip answers with a toast and the card gets its teal Equipped frame.'],
    ['restorff', 'One teal Equip button on the page. Equipped cards have a teal rim; the card you tapped is lifted and outlined in white.'],
    ['mental', 'It is a card collection: owned cards are bright, locked cards are dimmed with a lock and a price, like every sports game catalogue.'],
  ],
  render() {
    const tab = M_.ltab(), items = M_.lockItems(tab), cap = M_.cap(), ar = D.ARENAS[PB.arenaIdx()], nx = M_.nextCap();
    let sel = S.mt.sel.locker; if (!items.find((g) => g.id === sel)) sel = items[0].id; S.mt.sel.locker = sel;
    const g = D.GBY[sel], owned = S.owned.has(sel), eq = S.equipped[g.slot] === sel, opt = g.slot !== 'kit' && g.slot !== 'paddle';
    const per = M_.page('lock' + tab, items, 4);
    const tabs = K.tabs([['paddle', 'Paddle'], ['shoes', 'Shoes'], ['kit', 'Kit'], ['extra', 'Extras']], tab);
    const cards = per.items.map((x) => {
      const o = S.owned.has(x.id), e = S.equipped[x.slot] === x.id;
      return M_.pick(M_.gear(x, { on: x.id === sel, lock: !o, eq: e, badge: o ? '' : `<span class="rnd">${ic('lock')}</span>`, foot: `<span>Tier ${x.tier}</span>${e ? `<span class="eqt">${ic('check')}Equipped</span>` : o ? '<span>Owned</span>' : `<span class="lk">${M_.coins(x.price)}</span>`}` }), 'msel', 'locker', x.id, `${x.name}, ${o ? (e ? 'equipped' : 'owned') : 'locked'}`);
    }).join('');
    const tot = M_.totals(), fxs = Object.entries(tot).sort((a, b) => b[1] - a[1]);
    const fxHtml = fxs.length ? fxs.map(([k, v]) => `<span><b>+${v}%</b>${k}</span>`).join('') : '<em>Look only: no stat boosts yet</em>';
    const left = `${K.gearIcon(g)}<div class="mt-bt"><b>${esc(g.name)}</b><span>${K.tierName(g.rar)} · Tier ${g.tier} · ${D.SLOTS[g.slot]} · ${M_.isLook(g) ? 'Look only, never changes stats' : esc(g.fx)}</span><span>${!owned ? `<em>Not owned yet.</em> Find it in the Store for ${fmt(g.price)} Coins.` : M_.over(g) ? `Counts as Tier ${cap} while you play at ${esc(ar.n)}.` : eq ? 'You are wearing this.' : 'Tap Equip to wear it.'}</span></div>`;
    let btn;
    if (!owned) btn = K.btn('Get in Store', { k: 'plum', size: 'lg', icon: 'shop', act: 'mtoshop', d: { id: g.id }, primary: true });
    else if (eq && !opt) btn = '';
    else if (eq) btn = K.btn('Take off', { k: 'ghost', size: 'lg', act: 'mwear', d: { id: g.id }, primary: true });
    else btn = K.btn('Equip', { k: 'pri', size: 'lg', icon: 'check', act: 'mwear', d: { id: g.id }, primary: true });
    const bestOnly = !btn;
    return `<div class="mt-pg lkr">
      ${M_.head('Locker', 'My gear · catalogue', K.btn('Edit look', { k: 'ghost', size: 'sm', icon: 'user', go: 'create' }))}
      <div class="mt-tabrow">${tabs}${per.pager}</div>
      <div class="mt-main st">
        <div class="mt-row scroll-keep">${cards}</div>
        <aside class="mt-stage" aria-label="Your athlete">
          <canvas id="mtlock" width="480" height="420" aria-label="Your athlete, drag to turn"></canvas>
          <span class="mt-tryon ${eq ? '' : 'on'}">${owned ? 'Trying on' : 'Preview · not owned'}</span><small class="mt-drag">Drag to turn</small>
          <div class="mt-fx"><h4>Effects you have on</h4><div class="mt-fxc">${fxHtml}</div>
            <p class="mt-cap">${ic('shield')}<span><b>${esc(ar.n)} caps gear at Tier ${cap}.</b>${nx ? ` Tier ${cap + 1} counts from Level ${nx.min.toFixed(2)}.` : ''}</span></p></div>
        </aside>
      </div>
      ${M_.bar(left, `${K.btn('Best for my arena', bestOnly ? { k: 'pri', size: 'lg', icon: 'bolt', act: 'mbest', primary: true } : { k: 'ghost', icon: 'bolt', act: 'mbest' })}${btn}`)}
    </div>`;
  },
  after(el) {
    const m = M_.mount = PB.mount3D('#mtlock', 'me', { view: 'full', pose: 'ready', turn: M_.turn || 0 });
    const sel = S.mt.sel.locker;
    if (m && sel && S.equipped[D.GBY[sel].slot] !== sel) m.set(PB.lookWith(sel));
  },
});

// ROUTE C · Store: a catalogue. Today / Chests / Gear; on Gear a tier list at the left and a row of collectible cards.
// Tap a card to select it, then press the one Buy button.
// Everything here is the real store (meta/store.js storeView): today's deals, chest prices, the gear catalogue,
// plus fuel for your match bag and a crew slot when you are in a crew.
M_.shopItems = (tab) => {
  const own = (id) => S.owned.has(id), st = S.store;
  if (tab === 'today') {
    const deals = st.deals.map((d) => d.kind === 'chest'
      ? { key: `deal:${d.index}`, kind: 'chest', t: d.type, price: d.price, was: d.full !== d.price ? d.full : 0, owned: d.bought, what: `deal:${d.index}` }
      : D.GBY[d.id] ? { key: `deal:${d.index}`, kind: 'gear', g: D.GBY[d.id], price: d.price, was: d.full !== d.price ? d.full : 0, owned: d.bought || own(d.id), what: `deal:${d.index}` } : null).filter(Boolean);
    if (S.crew.member && D.CREW.slotPrice) deals.push({ key: 'crew', kind: 'crew', price: D.CREW.slotPrice, owned: false, what: 'crew' });
    return deals;
  }
  if (tab === 'chests') return st.chests.map((c) => ({ key: 'chest:' + c.type, kind: 'chest', t: c.type, price: c.price, owned: false, what: 'chest:' + c.type }));
  if (tab === 'fuel') return G.meta.fuel.FUEL_ORDER.map((id) => { const f = G.meta.fuel.FUEL[id]; return { key: 'fuel:' + id, kind: 'fuel', f, price: f.price, owned: false, what: id, n: S.bag?.[id] || 0 }; });
  const list = st.items.map((x) => ({ g: D.GBY[x.id], x })).filter((e) => e.g && e.g.rar === S.mt.shopTier).map(({ g, x }) => ({ key: 'gear:' + g.id, kind: 'gear', g, price: x.price, owned: x.owned || own(g.id), what: 'gear:' + g.id }));
  return [...list.filter((e) => !e.owned), ...list.filter((e) => e.owned)];
};
M_.shopCard = (e, on) => {
  let card;
  if (e.kind === 'gear') {
    const g = e.g;
    card = M_.gear(g, {
      on, badge: e.was ? '<span class="dmt">-30%</span>' : '',
      foot: `<span>Tier ${g.tier}</span>${e.owned ? `<span class="own">${ic('check')}Owned</span>` : `<span>${e.was ? `<s>${fmt(e.was)}</s>` : ''}${M_.coins(e.price)}</span>`}`,
    });
  } else if (e.kind === 'chest') {
    const r = D.RARITY[e.t];
    card = K.gearCard({ rar: e.t, rating: `${r.h}h`, icon: K.chest(e.t), name: `${K.tierName(e.t)} chest`, line: `${r.n} · opens right away`, chips: ['Coins', 'Often a new piece'], cls: `mt-gcard ${on ? 'on' : ''}`, foot: `<span>Opens now</span>${M_.coins(e.price)}` });
  } else if (e.kind === 'fuel') {
    card = K.gearCard({ rar: 'common', rating: `×${e.n}`, icon: `<span class="mt-crewi">${ic('food')}</span>`, name: esc(e.f.name), line: esc(e.f.blurb), chips: ['Match bag', 'Up to 3 per match'], cls: `mt-gcard ${on ? 'on' : ''}`, foot: `<span>${e.n} in bag</span><span>${M_.coins(e.price)}</span>` });
  } else {
    card = K.gearCard({ rar: 'rare', rating: '+1', icon: `<span class="mt-crewi">${ic('crew')}</span>`, name: 'Crew slot', line: `Room for one more in ${esc(D.CREW.name)}`, chips: ['One more member'], cls: `mt-gcard ${on ? 'on' : ''}`, foot: `<span>For your crew</span><span>${M_.coins(e.price)}</span>` });
  }
  const label = e.kind === 'gear' ? e.g.name : e.kind === 'chest' ? `${K.tierName(e.t)} chest` : e.kind === 'fuel' ? e.f.name : 'Crew slot';
  return M_.pick(card, 'msel', 'shop', e.key, `${label}, ${e.owned ? 'owned' : e.price + ' coins'}`);
};
PB.act('mtolock', ({ id }) => { const g = D.GBY[id]; S.tab.locker = g.slot; S.mt.sel.locker = id; S.mt.pg.locker = 0; PB.closeOverlay(true); PB.go('locker'); return false; });
PB.act('mtier', ({ v }) => { S.mt.shopTier = v; S.mt.pg.shopg = 0; });

PB.screen('shop', {
  title: 'Store', nav: 'shop',
  laws: [
    ['hicks', 'Three tabs, four tiers, one row of at most five cards. Nothing else competes for the eye, so choosing takes one glance.'],
    ['restorff', 'The Buy button is the only plum bar of colour on the page. The selected card is lifted and outlined in white; everything else stays calm.'],
    ['working', 'The bar at the bottom always repeats what you picked: its name, tier, effect, what your arena makes of it, and what you are short by.'],
    ['mental', 'Tiers use the same Bronze, Silver, Gold, Legendary colours as every card in the game, so the frame colour tells you the value.'],
    ['fitts', 'Buy is 80px tall and sits bottom right, where your eyes finish. Coins are never mixed with Level or skill: the header says so.'],
    ['doherty', 'A purchase shows a toast, the coin total in the top bar updates at once and the card flips to Owned.'],
  ],
  render() {
    const T = PB.tab('shop', 'today');
    const items = M_.shopItems(T);
    let sel = S.mt.sel.shop; if (!items.find((e) => e.key === sel)) sel = (items.find((e) => !e.owned) || items[0])?.key;
    S.mt.sel.shop = sel;
    const e = items.find((x) => x.key === sel) || { kind: 'none', price: 0, owned: true };
    const per = M_.page('shopg', items, T === 'gear' ? 5 : 4);
    const tabs = K.tabs([['today', 'Today'], ['chests', 'Chests'], ['gear', 'Gear'], ['fuel', 'Match bag']], T);
    const tiers = ['legendary', 'epic', 'rare', 'common'].map((r) => {
      const all = S.store.items.filter((x) => D.GBY[x.id]?.rar === r), left = all.filter((x) => !x.owned && !S.owned.has(x.id)).length;
      return `<button class="${S.mt.shopTier === r ? 'on' : ''}" style="--tc:${K.tierCol(r)}" data-act="mtier" data-v="${r}" aria-pressed="${S.mt.shopTier === r}"><b>${K.tierName(r)}</b><small>${left ? `${left} to collect` : 'All owned'}</small></button>`;
    }).join('');
    const short = e.price - S.coins, cap = M_.cap();
    let left, btn;
    if (e.kind === 'gear') {
      const g = e.g, over = M_.over(g);
      left = `${K.gearIcon(g)}<div class="mt-bt"><b>${esc(g.name)}</b><span>${K.tierName(g.rar)} · Tier ${g.tier} · ${D.SLOTS[g.slot]} · ${M_.isLook(g) ? 'Look only, never changes stats' : esc(g.fx)}</span><span>${over ? `<em>Your arena caps gear at Tier ${cap}, so this counts as Tier ${cap} for now.</em>` : `Counts in full at your arena (cap Tier ${cap}).`}${e.was ? ` <em>30% off today.</em>` : ''}</span></div>`;
    } else if (e.kind === 'chest') {
      left = `<span class="mt-bchest">${K.chest(e.t)}</span><div class="mt-bt"><b>${K.tierName(e.t)} chest</b><span>Coins and often a gear piece you do not own yet.</span><span>Opens the moment you buy it: no timer.</span></div>`;
    } else {
      left = e.kind === 'fuel' ? `<span class="gicon" style="--gc:#f2b84b">${ic('food')}</span><div class="mt-bt"><b>${esc(e.f.name)}</b><span>${esc(e.f.blurb)}</span><span>${e.n} in your bag. Use it from the pause menu or keys 1–4 in a match.</span></div>`
        : e.kind === 'crew' ? `<span class="gicon" style="--gc:#27d3dc">${ic('crew')}</span><div class="mt-bt"><b>Crew slot</b><span>Room for one more member in ${esc(D.CREW.name)}.</span></div>`
        : '<div class="mt-bt"><b>Nothing here today</b><span>New offers arrive every day.</span></div>';
    }
    if (e.owned) btn = e.kind === 'gear' ? K.btn('In your locker', { k: 'ghost', size: 'lg', icon: 'locker', act: 'mtolock', d: { id: e.g.id }, primary: true }) : '';
    else if (short > 0) { btn = K.btn(`Need ${fmt(short)} more Coins`, { k: 'plum', size: 'lg', icon: 'lock', off: true }); }
    else if (e.kind === 'none') btn = '';
    else btn = K.btn(e.price ? `${e.kind === 'chest' ? 'Buy and open' : 'Buy'} ${K.coin(e.price)}` : e.kind === 'chest' ? 'Open free chest' : 'Take it free', { k: 'plum', size: 'lg', act: e.kind === 'fuel' ? 'fuel' : 'buy', ...(e.kind === 'fuel' ? { v: e.what } : { d: { what: e.what } }), primary: true });
    const row = `<div class="mt-row scroll-keep ${T === 'gear' ? '' : 'c4'}">${per.items.map((x) => M_.shopCard(x, x.key === sel)).join('')}</div>`;
    return `<div class="mt-pg shp">
      ${M_.head('Store', 'Coins only · Coins never buy Level or skill', T === 'today' ? `<span class="mt-sub">New offers in <u data-end="${Date.now() + S.store.msToReset}">${PB.tl(S.store.msToReset)}</u></span>` : '')}
      <div class="mt-tabrow">${tabs}${per.pager}</div>
      <div class="mt-main">${T === 'gear' ? `<nav class="mt-tiers" aria-label="Gear tier">${tiers}</nav>` : ''}${row}</div>
      ${M_.bar(left, btn)}
    </div>`;
  },
});

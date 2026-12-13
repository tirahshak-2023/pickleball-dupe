// ROUTE B · Shop: pick on the left, a tier-coloured item panel on the right, one orange Buy. Coins only. No characters, no photos.
// The real store (meta/store.js storeView): today's deals, chest prices and the catalogue; plus fuel for the match bag
// and, in a crew, a crew slot. Keys: deal:<index> · gear:<id> · chest:<type> · fuel:<id> · crew.
M_.dealKeys = () => [...S.store.deals.filter((d) => d.kind === 'chest' || D.GBY[d.id]).map((d) => `deal:${d.index}`), ...(S.crew.member && D.CREW.slotPrice ? ['crew'] : [])];
M_.shopInfo = (key) => {
  const [k, id] = String(key || 'today').split(':');
  if (k === 'deal') {
    const d = S.store.deals[+id];
    if (d.kind === 'chest') { const r = D.RARITY[d.type]; return { key, kind: 'chest', t: d.type, deal: true, bought: d.bought, owned: d.bought, price: d.price, old: d.full !== d.price ? d.full : 0, name: `${r.n} chest`, rar: d.type, what: key, over: `Daily deal${d.discount ? ` · −${Math.round(d.discount * 100)}%` : ''}`, fx: 'Opens right away: Coins, and a chance at a gear piece.' }; }
    const g = D.GBY[d.id];
    return { key, kind: 'gear', g, deal: true, bought: d.bought, owned: d.bought || S.owned.has(g.id), price: d.price, old: d.full !== d.price ? d.full : 0, name: g.name, rar: g.rar, what: key, over: `Daily deal${d.discount ? ` · −${Math.round(d.discount * 100)}%` : ''}` };
  }
  if (k === 'gear') { const g = D.GBY[id], x = S.store.items.find((y) => y.id === id); return { key, kind: 'gear', g, owned: S.owned.has(g.id) || !!x?.owned, price: x?.price ?? g.price, old: 0, name: g.name, rar: g.rar, what: key, over: D.SLOTS[g.slot] }; }
  if (k === 'chest') { const r = D.RARITY[id], c = S.store.chests.find((y) => y.type === id); return { key, kind: 'chest', t: id, owned: false, price: c?.price ?? r.price, name: `${r.n} chest`, rar: id, what: key, over: 'Opens right away', fx: 'Coins, and a chance at a gear piece. Contents depend on your rank and arena.' }; }
  if (k === 'fuel') { const f = G.meta.fuel.FUEL[id]; return { key, kind: 'fuel', f, id, owned: false, price: f.price, name: f.name, rar: 'common', what: id, over: `Match bag · ${S.bag?.[id] || 0} in your bag`, fx: `${f.blurb} Use it from the pause menu, or keys 1–4 in a match. Up to 3 per match.` }; }
  return { key: 'crew', kind: 'crew', owned: false, price: D.CREW.slotPrice || 0, name: 'Crew slot', what: 'crew', over: D.CREW.name, fx: `Room for one more member in ${D.CREW.name}: ${D.CREW.all.length} of ${D.CREW.capacity} places used.` };
};
M_.shopTabKeys = (tab) => tab === 'today' ? M_.dealKeys() : tab === 'chests' ? S.store.chests.map((c) => 'chest:' + c.type) : tab === 'fuel' ? G.meta.fuel.FUEL_ORDER.map((id) => 'fuel:' + id)
  : S.store.items.filter((x) => D.GBY[x.id]?.slot === S.mshop.slot).map((x) => 'gear:' + x.id);
M_.shopCur = (tab) => { const ks = M_.shopTabKeys(tab); if (ks.includes(S.mshop.sel)) return S.mshop.sel; return tab === 'gear' ? (ks.find((k) => !S.owned.has(k.slice(5))) || ks[0]) : tab === 'chests' ? (ks.find((k) => k === 'chest:rare') || ks[0]) : ks[0]; };

// The right-hand panel: the item's art in its tier colour, then what it does and what it costs.
M_.shopPanel = (i) => {
  const short = i.price - S.coins, can = short <= 0, g = i.g, col = i.kind === 'gear' ? D.RARITY[g.rar].col : i.kind === 'chest' ? D.RARITY[i.t].col : i.kind === 'fuel' ? 'var(--gold)' : D.CREW.a;
  const art = i.kind === 'gear' ? `<span class="mt-ipic">${K.gearIcon(g)}</span>` : i.kind === 'chest' ? `<span class="mt-ipic chest">${K.chest(i.t)}</span>` : i.kind === 'fuel' ? `<span class="mt-ipic">${ic('food')}</span>` : `<span class="mt-ipic"><span class="mt-crest">${D.CREW.tag}</span></span>`;
  const meta = i.kind === 'gear' ? `<div class="mt-gm">${K.rarity(g.rar)}${M_.tier(g)}</div>` : i.kind === 'chest' ? `<div class="mt-gm">${K.rarity(i.t)}</div>` : '';
  const fx = i.kind === 'gear' ? (M_.isLook(g) ? '<span class="mt-tag cy">Look only</span><p>Never changes your stats.</p>' : `<p>${esc(g.fx)}</p>`) : `<p>${esc(i.fx)}</p>`;
  const cap = i.kind === 'gear' && M_.over(g) ? `<p class="mt-capn">${ic('shield')}Your arena counts this as Tier ${M_.cap()}.</p>` : '';
  const price = i.owned ? '<span class="mt-tag ok">' + ic('check') + 'Owned</span>' : `<span class="mt-pr">${i.old ? `<s>${fmt(i.old)}</s>` : ''}${M_.coins(i.price)}</span>`;
  const wallet = i.owned ? '' : can ? `<div class="mt-wal"><small>You have ${fmt(S.coins)} · ${fmt(S.coins - i.price)} left after</small></div>` : `<div class="mt-wal bad"><small><b>Need ${fmt(short)} more</b> · you have ${fmt(S.coins)}</small>${K.bar(PB.pct(S.coins, 0, i.price), { cls: 'thin', col: 'var(--bad)' })}</div>`;
  return `<div class="mt-ip" style="--rc:${col}"><i class="mt-glow"></i>${art}<div class="mt-ipt"><small>${i.over}</small><h2>${esc(i.name)}</h2>${meta}${fx}${cap}<div class="mt-icp">${price}</div>${wallet}</div></div>`;
};
M_.shopFoot = (i) => {
  if (i.owned) return i.kind === 'gear' ? K.btn('Open in Locker', { k: 'pri', size: 'lg', icon: 'locker', act: 'mtolocker', d: { id: i.g.id }, primary: true }) : K.btn('Bought today', { k: 'pri', size: 'lg', icon: 'check', off: true });
  const can = S.coins >= i.price;
  return K.btn(can ? (i.price ? `Buy · ${fmt(i.price)} Coins` : (i.kind === 'chest' ? 'Open free chest' : 'Take it free')) : `Need ${fmt(i.price - S.coins)} more`, { k: 'pri', size: 'lg', icon: can ? 'coin' : 'lock', act: i.kind === 'fuel' ? 'fuel' : 'buy', ...(i.kind === 'fuel' ? { v: i.what } : { d: { what: i.what } }), primary: true, off: !can });
};
M_.shopSel = (key) => {
  if (S.mshop.sel === key) return;
  S.mshop.sel = key;
  const i = M_.shopInfo(key);
  PB.$$('.mt-pick').forEach((b) => b.classList.toggle('sel', b.dataset.key === key));
  PB.$('#mtinfo').innerHTML = M_.shopPanel(i); PB.$('#mtfoot').innerHTML = M_.shopFoot(i);
};

const M_shopBuy = PB.acts.buy;
PB.acts.buy = (a, el, e) => {
  const before = S.coins, r = M_shopBuy(a, el, e);
  if (S.coins < before) { M_.bought = a.what; if (!String(a.what).startsWith('chest')) M_.spent = before - S.coins; }
  return r;
};
PB.act('mtolocker', ({ id }) => { S.tab.locker = M_.lkTab(D.GBY[id].slot); PB.go('locker'); return false; });
PB.act('mslot', ({ v }) => { S.mshop.slot = v; S.mshop.sel = null; });
PB.act('mslotstep', ({ v }) => { const ks = Object.keys(D.SLOTS), i = ks.indexOf(S.mshop.slot); S.mshop.slot = ks[(i + +v + ks.length) % ks.length]; S.mshop.sel = null; });

PB.act('mdealpage', ({ v, n }) => { const dk = M_.dealKeys(), cur = Math.floor(Math.max(0, dk.indexOf(S.mshop.sel)) / 3), to = PB.clamp(cur + +v, 0, +n - 1); S.mshop.sel = dk[to * 3] || S.mshop.sel; });
M_.dealCard = (key) => {
  const i = M_.shopInfo(key), sel = M_.shopCur('today') === key;
  if (i.kind === 'crew') return `<button class="mt-sk tall mt-dc mt-pick ${sel ? 'sel' : ''}" data-key="crew" style="--rc:${D.CREW.a}"><span class="mt-flag">For your crew</span><span class="mt-crest">${esc(D.CREW.tag)}</span><b>Crew slot</b><small>${esc(i.fx)}</small><span class="mt-dp">${M_.coins(i.price)}</span></button>`;
  const r = D.RARITY[i.rar], flag = `<span class="mt-flag deal">${i.bought ? 'Deal bought' : i.over}</span>`;
  const price = `<span class="mt-dp">${i.owned ? `<span class="mt-tag ok">${ic('check')}${i.kind === 'gear' ? 'Owned' : 'Bought'}</span>` : `${i.old ? `<s>${fmt(i.old)}</s>` : ''}${M_.coins(i.price)}`}</span>`;
  if (i.kind === 'chest') return `<button class="mt-sk tall mt-dc mt-pick ${sel ? 'sel' : ''}" data-key="${key}" style="--rc:${r.col}" aria-label="${esc(i.name)}">${flag}${K.chest(i.t)}<b>${esc(i.name)}</b><small>Opens right away</small>${price}</button>`;
  const g = i.g;
  return `<button class="mt-sk tall mt-dc mt-pick ${sel ? 'sel' : ''}" data-key="${key}" style="--rc:${r.col}" aria-label="${esc(g.name)}, ${i.owned ? 'owned' : fmt(i.price) + ' coins'}">${flag}
    ${K.gearIcon(g)}<b>${esc(g.name)}</b><span class="mt-gm">${K.rarity(g.rar)}${M_.tier(g)}</span>
    <small>${M_.isLook(g) ? 'Look only' : esc(g.fx)}</small>${price}</button>`;
};
M_.fuelCard = (key) => {
  const i = M_.shopInfo(key), sel = M_.shopCur('fuel') === key;
  return `<button class="mt-sk tall mt-cc mt-pick ${sel ? 'sel' : ''}" data-key="${key}" style="--rc:var(--gold)" aria-label="${esc(i.name)}, ${fmt(i.price)} coins"><i class="mt-halo"></i><span class="mt-fuel">${ic('food')}</span><b>${esc(i.name)}</b><small>${S.bag?.[i.id] || 0} in your bag</small><span class="mt-dp">${M_.coins(i.price)}</span></button>`;
};
M_.chestCard = (key) => {
  const i = M_.shopInfo(key), r = D.RARITY[i.t], sel = M_.shopCur('chests') === key;
  return `<button class="mt-sk tall mt-cc mt-pick ${sel ? 'sel' : ''}" data-key="${key}" style="--rc:${r.col}" aria-label="${r.n} chest, ${fmt(i.price)} coins">
    <i class="mt-halo"></i>${K.chest(i.t)}<b>${r.n}</b><small>Opens right away</small><span class="mt-dp">${M_.coins(i.price)}</span></button>`;
};
M_.shopGear = (key) => {
  const i = M_.shopInfo(key), g = i.g, r = D.RARITY[g.rar], sel = M_.shopCur('gear') === key;
  return `<div class="mt-gc"><button class="mt-sk mt-gcb mt-pick ${sel ? 'sel' : ''}" data-key="${key}" style="--rc:${r.col}" aria-label="${esc(g.name)}, ${i.owned ? 'owned' : fmt(i.price) + ' coins'}">${K.gearIcon(g)}
    <span class="mt-gt"><b>${esc(g.name)}</b><span class="mt-gm">${K.rarity(g.rar)}${M_.tier(g)}</span><span class="mt-gf">${M_.isLook(g) ? '<span class="mt-tag cy">Look only</span>' : `<small>${esc(g.fx)}</small>`}${i.owned ? `<span class="mt-tag ok">${ic('check')}Owned</span>` : M_.coins(i.price)}</span></span></button></div>`;
};

PB.screen('shop', {
  title: 'Shop', nav: 'shop',
  laws: [
    ['restorff', 'Exactly one orange thing: the Buy button. Everything else is glass or cyan, so the purchase is the only thing that jumps out.'],
    ['choice', 'One row of four tabs. Today has three cards, Chests four, and Gear shows one slot at a time (stepped with the arrows) so you never face more than five pieces.'],
    ['working', 'The panel on the right keeps the price, what is left afterwards and what the item does in view, in the item\'s own tier colour, so nothing needs remembering.'],
    ['goal', 'When you cannot afford something the panel shows the shortfall and a bar of how close you are, turning a "no" into a goal.'],
    ['doherty', 'Selecting a card (tap, click or arrow) changes the panel at once; buying changes the coin count, flashes the card and fires a toast.'],
    ['aesthetic', 'No character and no photo: the tier colour, a glow and a big icon carry the item, which keeps the page calm and quick to read.'],
  ],
  render() {
    const t0 = PB.tab('shop', 'today'), tab = ['today', 'chests', 'gear', 'fuel'].includes(t0) ? t0 : 'today', key = M_.shopCur(tab), i = M_.shopInfo(key);
    S.mshop.sel = key;
    const tabs = K.tabs([['today', 'Today'], ['chests', 'Chests'], ['gear', 'Gear'], ['fuel', 'Match bag']], tab);
    const slots = Object.keys(D.SLOTS), si = slots.indexOf(S.mshop.slot);
    // Today: three deals at a time (a calmer page); the page follows the selected deal, so keys still walk them all
    const dk = M_.dealKeys(), per = 3, pages = Math.max(1, Math.ceil(dk.length / per)), dp = Math.max(0, Math.floor(Math.max(0, dk.indexOf(key)) / per));
    const body = tab === 'today' ? `${pages > 1 ? `<div class="mt-step"><button data-act="mdealpage" data-v="-1" data-n="${pages}" aria-label="Earlier deals" ${dp ? '' : 'disabled'}>${ic('back')}</button><b>Today’s deals</b><em>${dp + 1} of ${pages}</em><button data-act="mdealpage" data-v="1" data-n="${pages}" aria-label="More deals" ${dp < pages - 1 ? '' : 'disabled'}>${ic('next')}</button></div>` : ''}<div class="mt-deals">${dk.slice(dp * per, dp * per + per).map(M_.dealCard).join('')}</div>`
      : tab === 'chests' ? `<div class="mt-chests">${M_.shopTabKeys('chests').map(M_.chestCard).join('')}</div>`
        : tab === 'gear' ? `<div class="mt-step"><button data-act="mslotstep" data-v="-1" aria-label="Previous slot">${ic('back')}</button><b>${D.SLOTS[S.mshop.slot]}</b><em>${si + 1} of ${slots.length}</em><button data-act="mslotstep" data-v="1" aria-label="Next slot">${ic('next')}</button></div><div class="mt-grid r3 mt-sg">${M_.shopTabKeys('gear').map(M_.shopGear).join('')}</div>`
          : `<div class="mt-chests">${M_.shopTabKeys('fuel').map(M_.fuelCard).join('')}</div>`;
    const fair = M_.note('shield', tab === 'chests' ? '<b>Coins never buy Level or skill.</b> A chest holds Coins and sometimes gear.' : `<b>Coins never buy Level or skill.</b> Your arena counts gear up to Tier ${M_.cap()}.`);
    const reset = tab === 'today' ? `<span class="mt-reset">${ic('clock')}<small>Deals reset in</small><b data-end="${Date.now() + S.store.msToReset}">${PB.tl(S.store.msToReset)}</b></span>` : '';
    return `<div class="mt-l mt-shl">
      <div class="mt-head">${K.ribbon('Shop', 'Coins only · never Level or skill')}<span class="sp"></span>${reset}</div>
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-shopbody">${body}</div>
      <div class="mt-fair">${fair}</div>
    </div>
    <div class="mt-ipw" id="mtinfo">${M_.shopPanel(i)}</div>
    <div class="mt-foot" id="mtfoot">${M_.shopFoot(i)}</div>`;
  },
  after(el) {
    PB.$$('.mt-pick', el).forEach((b, k) => {
      const f = () => M_.shopSel(b.dataset.key); b.addEventListener('focus', f); b.addEventListener('click', f);
      if (el.classList.contains('fresh')) { b.classList.add('mt-in'); b.style.animationDelay = k * 70 + 'ms'; }
    });
    if (M_.bought) { const b = PB.$(`.mt-pick[data-key="${M_.bought}"]`, el); if (b) b.classList.add('mt-pop'); const f = PB.$('#mtfoot .btn', el); if (f) f.classList.add('mt-pop'); M_.bought = null; }
  },
});

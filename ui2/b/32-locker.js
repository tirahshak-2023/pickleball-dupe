// ROUTE B · Locker: list-left, live 3D preview right. Turn the athlete, try on anything, wear it with one press.
{
  const wear0 = PB.acts.wear;
  PB.acts.wear = (a, el, e) => {
    const g = D.GBY[a.id], off = S.equipped[g.slot] === a.id && g.slot !== 'kit' && g.slot !== 'paddle';
    const r = wear0(a, el, e);
    PB.toast(off ? `Took off ${esc(g.name)}` : `Wearing ${esc(g.name)}`); PB.sfx('go');
    return r;
  };
}
M_.score = (g) => M_.eff(g).reduce((n, e) => n + e.v, 0);
PB.act('mbest', () => {
  const cap = M_.cap(), ar = D.ARENAS[PB.arenaIdx()], swaps = [];
  for (const slot of ['paddle', 'shoes', 'kit', 'band', 'eyes']) {
    const cur = D.GBY[S.equipped[slot]], pool = D.GEAR.filter((g) => g.slot === slot && S.owned.has(g.id));
    const best = pool.sort((a, b) => M_.score(b) - M_.score(a) || a.tier - b.tier)[0];
    if (best && (!cur ? (slot === 'eyes' || slot === 'band') : M_.score(best) > M_.score(cur))) { S.equipped[slot] = best.id; swaps.push(best.name); }
  }
  if (M_.mount) M_.turn = M_.mount.turn;
  PB.toast(swaps.length ? `Best for ${esc(ar.n)}: ${esc(swaps.join(', '))}` : `Already your best setup for ${esc(ar.n)}`);
  PB.sfx(swaps.length ? 'perfect' : 'tick');
});

M_.TIPS = { paddle: 'Paddles add power, spin or control. Look-only paddles never change a stat.', shoes: 'Shoes add speed, endurance or recovery. The tier cap applies to every piece.', kit: 'Your kit changes how you look and, for most kits, a little endurance or recovery.', head: 'Headwear is look only. It never changes your stats.', eyes: 'Eyewear protects your eyes on bright courts.', band: 'Grip and support lower your injury risk and add a little grip.' };
M_.gearCard = (g) => {
  const owned = S.owned.has(g.id), eq = S.equipped[g.slot] === g.id, r = D.RARITY[g.rar], opt = g.slot !== 'kit' && g.slot !== 'paddle';
  const cue = eq ? (opt ? '<span class="mt-wearcue off">Remove</span>' : '') : owned ? '<span class="mt-wearcue">Wear</span>' : `<span class="mt-lockcue">${g.price ? M_.coins(g.price) : '<b>Locked</b>'}</span>`;
  const fx = M_.isLook(g) ? '<span class="mt-tag cy">Look only</span>' : `<small>${esc(g.fx)}</small>`;
  return `<div class="mt-gc"><button class="mt-sk mt-gcb ${eq ? 'sel' : ''} ${owned ? '' : 'dim'}" style="--rc:${r.col}" data-gid="${g.id}" ${owned ? `data-act="wear" data-id="${g.id}"` : `data-act="mshopfor" data-id="${g.id}"`} aria-label="${esc(g.name)}, ${r.n}, tier ${g.tier}, ${owned ? (eq ? 'equipped' : 'owned') : 'locked'}">
    ${K.gearIcon(g)}
    <span class="mt-gt"><b>${esc(g.name)}</b><span class="mt-gm">${PB.tab('locker', 'paddle') === 'extras' ? `<em class="mt-slotl">${{ head: 'Head', eyes: 'Eyes', band: 'Grip' }[g.slot]}</em>` : ''}${K.rarity(g.rar)}${M_.tier(g)}</span><span class="mt-gf">${fx}${cue}</span></span></button>
    ${eq ? `<span class="mt-eqtag mt-tag ok">${ic('check')}Equipped</span>` : ''}
    <button class="mt-gci" data-sheet="mt-gear" data-id="${g.id}" aria-label="Details for ${esc(g.name)}">${ic('info')}</button></div>`;
};

M_.statChips = () => {
  const t = M_.totals(), on = M_.STATS.filter(([k]) => t[k]);
  return on.length ? on.map(([k, l, i]) => `<span class="mt-fxc">${ic(i)}<b>${l}</b><em>+${t[k].toFixed(1)}%</em></span>`).join('') : '<span class="mt-fxc"><b>No bonuses yet</b></span>';
};

PB.screen('locker', {
  title: 'Locker', nav: 'locker',
  laws: [
    ['hicks', 'Four tabs (Paddle, Shoes, Kit, Extras) and at most six cards at once. The 18 pieces of gear never appear in one wall.'],
    ['working', 'One slim strip under the cards shows what your gear adds up to and what your arena counts, so nothing is held in your head.'],
    ['tesler', '"Best for my arena" does the tier maths for you: it wears the owned pieces that count most under your arena cap.'],
    ['doherty', 'Wearing or trying on an item changes the live 3D athlete immediately; a toast confirms what changed.'],
    ['restorff', 'One orange button on the whole screen. Equipped cards are cyan, so "what I have on" is never confused with "what I should press".'],
    ['region', 'Cards and the stat strip share one glass column on the left; the athlete is the only character in the menus and gets the lit stage on the right.'],
  ],
  render() {
    const tab = PB.tab('locker', 'paddle'), slots = M_.lkSlots(tab), items = slots.flatMap((sl) => D.GEAR.filter((g) => g.slot === sl));
    const cap = M_.cap(), ar = D.ARENAS[PB.arenaIdx()], nx = M_.nextCap();
    const tabs = K.tabs([['paddle', 'Paddle'], ['shoes', 'Shoes'], ['kit', 'Kit'], ['extras', 'Extras']], tab);
    return `<div class="mt-l mt-lk">
      <div class="mt-head">${K.ribbon('Locker', 'Your gear · drag the athlete to turn')}</div>
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-grid scroll-keep ${items.length > 4 ? 'r3' : ''}">${items.map(M_.gearCard).join('')}</div>
      <div class="mt-fxs"><span class="mt-fxl">Your gear adds</span>${M_.statChips()}<span class="mt-fxcap">${ic('shield')}<b>Arena cap · Tier ${cap}</b><em>${esc(ar.n)} counts higher tiers as Tier ${cap}${nx ? `; Tier ${cap + 1} from Level ${nx.min.toFixed(2)}` : ''}. Look-only items never change stats.</em></span></div>
    </div>
    ${M_.stage('<canvas id="mtlock" aria-label="Your athlete, drag to turn"></canvas><i class="mt-prev" id="mtprev"></i>', 'mt-lockstage')}
    <div class="mt-foot">${K.btn('Edit look', { k: 'sec', icon: 'user', go: 'create' })}${K.btn('Best for my arena', { k: 'pri', size: 'lg', icon: 'bolt', act: 'mbest', primary: true })}</div>`;
  },
  after(el) {
    const m = M_.mount = PB.mount3D('#mtlock', 'me', { view: 'full', pose: 'ready', turn: M_.turn || 0 });
    const tag = PB.$('#mtprev', el);
    PB.$$('.mt-gcb', el).forEach((b) => {
      const on = () => { if (!m) return; const g = D.GBY[b.dataset.gid]; m.set(PB.lookWith(g.id)); tag.innerHTML = `<small>${S.equipped[g.slot] === g.id ? 'Wearing' : S.owned.has(g.id) ? 'Try on' : 'Preview · not owned'}</small><b>${esc(g.name)}</b>`; tag.classList.add('on'); };
      const off = () => { if (!m) return; m.set(PB.spec('me')); tag.classList.remove('on'); };
      b.addEventListener('mouseenter', on); b.addEventListener('focus', on); b.addEventListener('mouseleave', off); b.addEventListener('blur', off);
    });
    if (el.classList.contains('fresh')) PB.$$('.mt-gc', el).forEach((c, i) => { c.style.animationDelay = i * 50 + 'ms'; c.classList.add('in'); });
  },
});

PB.sheet('mt-gear', {
  render(ds) {
    const g = D.GBY[ds.id], r = D.RARITY[g.rar], owned = S.owned.has(g.id), eq = S.equipped[g.slot] === g.id, cap = M_.cap();
    const rows = M_.fx(g).map((x) => x.k ? `<div class="mt-fxr"><b>${x.k}</b><span>+${x.v}%</span><em>${M_.over(g) ? `counts +${(x.v * cap / g.tier).toFixed(1)}%` : 'counts in full'}</em></div>` : `<div class="mt-fxr"><b>${esc(x.raw)}</b></div>`).join('');
    return `<div class="mt-sh" style="--rc:${r.col}"><div class="mt-shh">${K.gearIcon(g)}<div><small>${D.SLOTS[g.slot]}</small><h2>${esc(g.name)}</h2><div class="mt-gm">${K.rarity(g.rar)}${M_.tier(g)}</div></div></div>
      <div class="mt-fxl">${M_.isLook(g) ? '<div class="mt-fxr"><b>Look only</b><em>Never changes your stats</em></div>' : rows}</div>
      ${M_.note('shield', M_.over(g) ? `Your arena caps gear at <b>Tier ${cap}</b>, so this Tier ${g.tier} piece counts as Tier ${cap} for now.` : `Counts in full at your arena (cap <b>Tier ${cap}</b>). Matchmaking compares tiers so gear never wins a match for you.`)}
      <div class="mt-sha">${owned ? K.btn(eq ? 'Equipped' : 'Wear it', { k: eq ? 'ghost' : 'pri', size: 'lg', icon: eq ? 'check' : 'bolt', act: 'wear', d: { id: g.id }, primary: !eq, off: eq && (g.slot === 'kit' || g.slot === 'paddle') }) : K.btn(`See in Shop · ${fmt(g.price)}`, { k: 'pri', size: 'lg', icon: 'shop', act: 'mshopfor', d: { id: g.id }, primary: true })}</div></div>`;
  },
});
PB.act('mshopfor', ({ id }) => { const g = D.GBY[id]; S.mshop.sel = 'gear:' + id; S.mshop.slot = g.slot; S.tab.shop = 'gear'; PB.closeOverlay(true); PB.go('shop'); return false; });

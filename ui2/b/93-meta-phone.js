// ROUTE B · META · PHONE. Only runs when PB.phone; desktop render is untouched.
// Locker: no hover on touch, so TAP a card to try it on the live 3D athlete, then the one orange button wears it (or opens it in the Shop).
// Crew > Members: the primary moves to the title row so it never covers the last member row.
if (PB.phone) {
  S.mph = S.mph ?? { pick: null };
  const g0 = M_.gearCard;
  M_.gearCard = (g) => g0(g).replace(/ data-act="(?:wear|mshopfor)" data-id="[^"]+"/, ` data-pick="${g.id}"`).replace('class="mt-sk mt-gcb ', `class="mt-sk mt-gcb ${S.mph.pick === g.id ? 'pk' : ''} `);

  const lkFoot = () => {
    const pick = S.mph.pick && D.GBY[S.mph.pick], edit = K.btn('Edit look', { k: 'sec', size: 'sm', icon: 'user', go: 'create' });
    const best = K.btn('Best for my arena', { k: 'pri', size: 'lg', icon: 'bolt', act: 'mbest', primary: true });
    if (!pick) return edit + best;
    const own = S.owned.has(pick.id), eq = S.equipped[pick.slot] === pick.id, opt = pick.slot !== 'kit' && pick.slot !== 'paddle';
    if (!own) return edit + K.btn(`See in Shop · ${fmt(pick.price)}`, { k: 'pri', size: 'lg', icon: 'shop', act: 'mshopfor', d: { id: pick.id }, primary: true });
    if (!eq) return edit + K.btn(`Wear ${esc(pick.name)}`, { k: 'pri', size: 'lg', icon: 'bolt', act: 'wear', d: { id: pick.id }, primary: true });
    return (opt ? K.btn('Take off', { k: 'sec', size: 'sm', act: 'wear', d: { id: pick.id } }) : edit) + best;
  };

  const lk = PB.screens.locker, r0 = lk.render, a0 = lk.after;
  lk.render = function (p) {
    const cap = M_.cap();
    return r0.call(this, p)
      .replace(/<div class="mt-foot">[\s\S]*?<\/div>\s*$/, `<div class="mt-foot" id="mtlkfoot">${lkFoot()}</div>`)
      .replace(/<em>[^<]*counts higher tiers[^<]*<\/em>/, `<em>Higher tiers count as Tier ${cap}. Look-only never changes stats.</em>`);
  };
  lk.after = function (el) {
    a0.call(this, el);
    const m = M_.mount, tag = PB.$('#mtprev', el), foot = PB.$('#mtlkfoot', el);
    const pick = (id) => {
      const g = D.GBY[id], eq = S.equipped[g.slot] === id;
      S.mph.pick = id;
      PB.$$('.mt-gcb', el).forEach((x) => x.classList.toggle('pk', x.dataset.gid === id));
      if (m) m.set(PB.lookWith(id));
      tag.innerHTML = `<small>${eq ? 'Wearing' : S.owned.has(id) ? 'Try on' : 'Preview · not owned'}</small><b>${esc(g.name)}</b>`; tag.classList.add('on');
      foot.innerHTML = lkFoot();
    };
    PB.$$('.mt-gcb', el).forEach((b) => { const n = b.cloneNode(true); b.replaceWith(n); n.addEventListener('click', () => { PB.sfx('tick'); pick(n.dataset.gid); }); });
    if (S.mph.pick) pick(S.mph.pick);
  };
  const tab0 = PB.acts.tab;
  PB.acts.tab = (a, el, e) => { if (a.s === 'locker') S.mph.pick = null; return tab0(a, el, e); };

  const cd = PB.screens.crew, c0 = cd.render;
  cd.render = function (p) {
    const h = c0.call(this, p);
    return PB.tab('crew', 'home') === 'members' ? h.replace('<div class="mt-foot">', '<div class="mt-foot up">') : h;
  };
}

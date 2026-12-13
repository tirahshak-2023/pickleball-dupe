// ROUTE C · META (prefix 3): shared helpers for Store, Locker, Quests, Season, Profile, Friends, Crew, Settings, Tips.
// Everything is prefixed M_ / mt- so it never collides with other workers in the shared scope.
const M_ = {
  // Gear tiers only count up to what your arena allows (spec 8.5): arenas 1-2 = Tier 1, 3-4 = Tier 2, 5-6 = Tier 3, 7-8 = Tier 4.
  cap: () => 1 + Math.floor(PB.arenaIdx() / 2),
  nextCap() { const c = M_.cap(); return c < 4 ? D.ARENAS[c * 2] : null; },
  fx: (g) => g.fx.split(' · ').map((s) => { const m = /^\+(\d+)%\s+([a-z]+)/.exec(s); return m ? { k: m[2], v: +m[1], raw: s } : { k: null, raw: s }; }),
  eff(g) { const f = Math.min(1, M_.cap() / g.tier); return M_.fx(g).filter((x) => x.k).map((x) => ({ k: x.k, v: +(x.v * f).toFixed(1), full: x.v })); },
  totals() { const t = {}; Object.values(S.equipped).forEach((id) => { if (id) M_.eff(D.GBY[id]).forEach((e) => { t[e.k] = +((t[e.k] || 0) + e.v).toFixed(1); }); }); return t; },
  score: (g) => M_.eff(g).reduce((n, e) => n + e.v, 0),
  isLook: (g) => g.fx === 'Look only',
  over: (g) => g.tier > M_.cap(),
  rarOf: (level) => ['common', 'common', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary'][PB.rankIdx(level)],
  claimable: () => ['daily', 'weekly'].reduce((n, k) => n + S.quests[k].filter((q) => q[1] >= q[2] && !q[3]).length, 0),
  who: (id) => (D.RV[id] ? D.RV[id].name : id),
  ST: { Online: 'on', 'In a match': 'busy', Offline: 'off', 'Computer-run': 'on' },
  state: (st) => `<span class="mt-st ${M_.ST[st] || 'off'}"><i></i>${st}</span>`,
  coins: (n) => `<span class="mt-c"><i class="coin-i"></i>${fmt(n)}</span>`,
  fmtDate: (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),

  // page furniture
  head: (title, over, right = '') => `<div class="mt-hd">${K.ribbon(title, over)}<div class="mt-hr">${right}</div></div>`,
  bar: (left, right, cls = '') => `<div class="mt-bar ${cls}"><div class="mt-bl">${left}</div><div class="mt-br">${right}</div></div>`,
  seg: (items, cur, act, k) => `<div class="mt-seg" role="group">${items.map(([id, l]) => `<button class="${String(cur) === String(id) ? 'on' : ''}" aria-pressed="${String(cur) === String(id)}" data-act="${act}" data-k="${k}" data-v="${id}"><span>${l}</span></button>`).join('')}</div>`,
  sw: (on, act, k, label) => `<button class="mt-sw ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${label}" data-act="${act}" data-k="${k}"><i></i><span>${on ? 'On' : 'Off'}</span></button>`,
  note: (icon, html, cls = '') => `<p class="mt-note ${cls}"><i>${ic(icon)}</i><span>${html}</span></p>`,
  // Paging for catalogue rows. Returns the slice plus the pager markup.
  page(key, arr, per) {
    if (PB.phone) per = 99; // phone: one scrolling strip instead of pages
    const pages = Math.max(1, Math.ceil(arr.length / per)); const pg = PB.clamp(S.mt.pg[key] || 0, 0, pages - 1); S.mt.pg[key] = pg;
    const pager = pages > 1 ? `<div class="mt-pager"><button class="mt-pb" aria-label="Previous page" ${pg ? '' : 'disabled'} data-act="mpage" data-k="${key}" data-v="-1" data-n="${pages}">${ic('back')}</button><span class="mt-dots">${Array.from({ length: pages }, (_, i) => `<i class="${i === pg ? 'on' : ''}"></i>`).join('')}</span><button class="mt-pb" aria-label="Next page" ${pg < pages - 1 ? '' : 'disabled'} data-act="mpage" data-k="${key}" data-v="1" data-n="${pages}">${ic('next')}</button></div>` : '';
    return { items: arr.slice(pg * per, pg * per + per), pager, pg, pages };
  },
  // A selectable card: the whole card is a real button (Enter works), tap to select, then use the single action button.
  pick: (html, act, k, v, label, cls = '') => `<button class="mt-pick ${cls}" data-act="${act}" data-k="${k}" data-v="${esc(v)}" aria-label="${esc(label)}">${html}</button>`,
  // The standard gear card for Store and Locker.
  gear(g, o = {}) {
    const r = g.rar, chips = M_.isLook(g) ? ['Look only'] : M_.fx(g).map((x) => esc(x.raw));
    return K.gearCard({
      rar: r, rating: g.tier, icon: K.gearIcon(g), name: esc(g.name), line: `${D.SLOTS[g.slot]} · ${K.tierName(r)}`, chips,
      cls: `mt-gcard ${o.on ? 'on' : ''} ${o.lock ? 'mt-lock' : ''} ${o.eq ? 'mt-eq' : ''} ${M_.over(g) ? 'mt-over' : ''}`,
      badge: o.badge, foot: o.foot,
    });
  },
  // Confirm sheet where Cancel is the focused default and the red action is kept apart from it.
  danger: (id, title, body, yes, act) => {
    PB.sheet(id, { kind: 'modal', render: () => `<h3>${title}</h3><div class="mbody">${body}</div><div class="mact">${K.btn('Cancel', { k: 'ghost', close: true, primary: true })}${K.btn(yes, { k: 'danger', act, d: {} })}</div>` });
    PB.openSheet(id);
  },
  count(el) { if (!el.classList.contains('fresh')) return; PB.$$('[data-cu]', el).forEach((n) => PB.countUp(n, +n.dataset.cu, 700, +(n.dataset.dec || 0))); },
};
S.mt = S.mt ?? {
  sel: {}, pg: {}, shopTier: 'rare', code: '', friend: 'mia-santos', bonus: false,
  get qend() { return S.questEnds || { daily: Date.now(), weekly: Date.now() }; }, // the real reset times (core/state.js)
  crew: { join: 'request', window: 'weekends', col: 0 },
};

// ---- shared actions ---------------------------------------------------------------------------------------------
PB.act('msel', ({ k, v }) => { S.mt.sel[k] = v; PB.sfx('tick'); });
PB.act('mpage', ({ k, v, n }) => { S.mt.pg[k] = PB.clamp((S.mt.pg[k] || 0) + +v, 0, +n - 1); });
// Keep the live 3D preview where the player turned it when a re-render rebuilds the canvas.
['wear', 'buy'].forEach((n) => { const f = PB.acts[n]; PB.acts[n] = (a, el, e) => { if (M_.mount) M_.turn = M_.mount.turn; return f(a, el, e); }; });

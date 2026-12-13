// ROUTE B · META (prefix 3): shared helpers for Shop, Locker, Quests, Season, Profile, Friends, Crew, Settings, How to play.
// Everything here is prefixed M_ / mt- so it never collides with the other workers in the shared scope.
const M_ = {
  // Gear tiers only count up to what your arena allows (spec 8.5): arenas 1-2 = Tier 1, 3-4 = Tier 2, 5-6 = Tier 3, 7-8 = Tier 4.
  cap: () => 1 + Math.floor(PB.arenaIdx() / 2),
  nextCap() { const c = M_.cap(); return c < 4 ? D.ARENAS[c * 2] : null; },
  STATS: [['power', 'Power', 'bolt'], ['spin', 'Spin', 'swap'], ['control', 'Control', 'target'], ['grip', 'Grip', 'paddle'], ['speed', 'Speed', 'run'], ['endurance', 'Endurance', 'heart'], ['recovery', 'Recovery', 'medical'], ['support', 'Support', 'shield']],
  fx: (g) => g.fx.split(' · ').map((s) => { const m = /^\+(\d+)%\s+([a-z]+)/.exec(s); return m ? { k: m[2], v: +m[1], raw: s } : { k: null, raw: s }; }),
  eff(g) { const f = Math.min(1, M_.cap() / g.tier); return M_.fx(g).filter((x) => x.k).map((x) => ({ k: x.k, v: +(x.v * f).toFixed(1), full: x.v })); },
  totals() { const t = {}; Object.values(S.equipped).forEach((id) => { if (id) M_.eff(D.GBY[id]).forEach((e) => { t[e.k] = +((t[e.k] || 0) + e.v).toFixed(1); }); }); return t; },
  isLook: (g) => g.fx === 'Look only',
  over: (g) => g.tier > M_.cap(),
  tier(g) { const o = M_.over(g); return `<span class="mt-tier ${o ? 'over' : ''}" title="${o ? `Counts as Tier ${M_.cap()} in your arena` : ''}"><b>Tier ${g.tier}</b>${o ? `<em>→ ${M_.cap()}</em>` : ''}</span>`; },
  coins: (n) => `<span class="mt-c"><i class="coin-i"></i>${fmt(n)}</span>`,
  claimable: () => ['daily', 'weekly'].reduce((n, k) => n + S.quests[k].filter((q) => q[1] >= q[2] && !q[3]).length, 0),
  // Glow pool + light beam under a 3D figure (same broadcast lighting as the hub)
  stage: (inner = '', cls = '') => `<div class="mt-stage ${cls}"><i class="beam"></i><i class="pool"></i>${inner}</div>`,
  hex: (col, txt, size = 64) => `<svg class="mt-hex" width="${size}" height="${size * 1.1}" viewBox="0 0 64 70"><path d="M32 2l27 15v36L32 68 5 53V17z" fill="${col}"/><path d="M32 8l22 12v30L32 62 10 50V20z" fill="#070d1f" opacity=".85"/><path d="M32 8l22 12v30L32 62 10 50V20z" fill="none" stroke="${col}" stroke-width="2.5"/><text x="32" y="43" text-anchor="middle" font-family="Barlow Condensed" font-style="italic" font-weight="800" font-size="${String(txt).length > 2 ? 20 : 30}" fill="#fff">${txt}</text></svg>`,
  note: (icon, html, cls = '') => `<p class="mt-note ${cls}"><i>${ic(icon)}</i><span>${html}</span></p>`,
  // Count big numbers up on a fresh screen (Doherty: the screen answers immediately)
  count(el) { if (!el.classList.contains('fresh')) return; PB.$$('[data-cu]', el).forEach((n) => PB.countUp(n, +n.dataset.cu, 700, +(n.dataset.dec || 0))); },
  // Pills: a second level of choice that Q/E leave alone (not role=tab)
  pills: (items, cur, act, extra = '') => `<div class="mt-pills">${items.map(([id, l]) => `<button class="${cur === id ? 'on' : ''}" aria-pressed="${cur === id}" data-act="${act}" data-v="${id}" ${extra}><span>${l}</span></button>`).join('')}</div>`,
  who: (id) => D.RV[id] ? D.RV[id].name : id,
  ago: (t) => t,
  ST: { Online: 'on', 'Computer-run': 'on', 'In a match': 'busy', Offline: 'off' },
};
M_.state = (st) => `<span class="mt-st ${M_.ST[st] || 'off'}"><i></i>${st}</span>`;

// Keep the live 3D preview where the player turned it when a re-render rebuilds the canvas.
['wear', 'buy'].forEach((n) => { const f = PB.acts[n]; PB.acts[n] = (a, el, e) => { if (M_.mount) M_.turn = M_.mount.turn; return f(a, el, e); }; });
// Destructive confirm: Cancel is the focused default, the red action sits apart from it.
M_.danger = (id, title, body, yes, act) => {
  PB.sheet(id, { kind: 'modal', render: () => `<h3>${title}</h3><div class="mbody">${body}</div><div class="mact">${K.btn('Cancel', { k: 'sec', close: true, primary: true })}${K.btn(yes, { k: 'danger', act })}</div>` });
  PB.openSheet(id);
};
S.mshop = S.mshop ?? { sel: null, slot: 'paddle' };

// Locker tabs: Paddle, Shoes, Kit and Extras (headwear, eyewear, grip & support) so there are four, not six.
M_.lkTab = (slot) => ['head', 'eyes', 'band'].includes(slot) ? 'extras' : slot;
M_.lkSlots = (tab) => tab === 'extras' ? ['head', 'eyes', 'band'] : [tab];
// Back from a section page of Crew goes to the Crew card hub first, then out (section -> home -> hub).
{
  const back0 = PB.back;
  PB.back = () => {
    if (PB.cur === 'crew' && S.tab.crew && S.tab.crew !== 'home') { S.tab.crew = 'home'; PB.sfx('back'); PB.refresh(); return; }
    back0();
  };
}

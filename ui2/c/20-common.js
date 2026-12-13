// ROUTE C · FLOW · shared helpers for create / play / search / vs / toss / match / results / rewards / chest.
// JS names are prefixed F_, CSS classes fl-. Persons are monograms, never characters (except the live athlete in Create).
S.fl = S.fl ?? { friend: 'mia-santos', pin: {} };

// Create's colour picks must win over the equipped Kit / Paddle / Headwear / Eyewear until the player wears something else in that slot.
const F_PINSLOT = { top: 'kit', shorts: 'kit', paddle: 'paddle', headwear: 'head', glasses: 'eyes' };
const F_myLook0 = PB.myLook;
PB.myLook = () => {
  const l = F_myLook0();
  for (const [k, p] of Object.entries(S.fl.pin)) if (S.equipped[F_PINSLOT[k]] === p.eq) l[k] = p.v;
  return l;
};

// ---- names, labels ------------------------------------------------------------------------------
const F_nick = (n) => n.replace(/"(.*?)"/, '“$1”');
const F_first = (id) => (id === 'me' ? S.look.name : (D.RV[id] || { name: 'Opponent' }).name.replace(/".*?"\s*/, '').split(' ')[0]);
const F_full = (id) => (id === 'me' ? S.look.name : F_nick((D.RV[id] || { name: 'Opponent' }).name));
const F_last = (id) => (id === 'me' ? S.look.name : D.RV[id].name.replace(/".*?"\s*/, '').split(' ').pop());
const F_fmtName = (f) => (D.FORMATS.find((x) => x[0] === f) || D.FORMATS[0]);
const F_lenName = (n) => (D.LENGTHS.find((x) => x[0] === n) || D.LENGTHS[0]);
// what a career match is, in words (the spec's type: academy, local, regional, nc, national, open, league ...)
const F_CAREER_KIND = { academy: 'Academy match', local: 'Local tournament', regional: 'Regional tournament', nc: 'National Championship', national: 'National team', open: 'Open', league: 'League match', finals: 'Tour Finals', trial: 'Trial match' };
const F_careerKind = (s) => (S.res?.career?.academy ? 'Academy match' : F_CAREER_KIND[s.cfg?.spec?.type || S.res?.career?.type] || 'Career event');
const F_kind = (s = S.session) => !s ? 'Quick match' : s.kind === 'quick' ? 'Quick match' : s.kind === 'crew' ? 'Crew battle' : s.kind === 'career' ? F_careerKind(s) : s.ranked ? 'Ranked' : S.prefs.ofmt === 'host' || S.prefs.ofmt === 'join' ? 'Private room' : 'Friendly';
const F_style = (s = S.session) => D.STYLES[s.kind === 'quick' ? S.prefs.botStyle : D.RV[s.opp].style] || D.STYLES.allround;
const F_clock = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const F_myTier = () => { const cap = D.ARENAS[S.session?.arena ?? PB.arenaIdx()]?.gearTier || 1; const t = Object.values(S.equipped).filter(Boolean).map((id) => Math.min(cap, D.GBY[id]?.tier || 1)); return Math.max(1, Math.round(t.reduce((a, b) => a + b, 0) / Math.max(1, t.length))); };
const F_oppTier = (id) => ({ easy: 1, medium: 2, hard: 3, pro: 4 }[D.RV[id].level] || 2);
const F_tierCol = (n) => K.tierCol(['common', 'rare', 'epic', 'legendary'][PB.clamp(n, 1, 4) - 1]);
const F_tierName = (n) => K.tierName(['common', 'rare', 'epic', 'legendary'][PB.clamp(n, 1, 4) - 1]);
const F_pips = (n, cls = '') => `<span class="fl-pips ${cls}" style="--pc:${F_tierCol(n)}" aria-label="Tier ${n} of 4">${[1, 2, 3, 4].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
// A second person for doubles pairs who is neither side's named opponent (stable per opponent).
const F_oppPartner = (opp) => { const pool = D.rid.filter((id) => id !== opp && id !== (S.session?.partner)); return pool[[...opp].reduce((a, c) => a + c.charCodeAt(0), 0) % pool.length]; };

// What is at stake, said plainly (Working memory). mode: quick | online (+ofmt) | crew | career
function F_stake(mode = S.prefs.mode, ofmt = S.prefs.ofmt) {
  if (mode === 'quick') return [['check', 'Level never changes'], ['coin', 'Small coin reward'], ['lock', 'No chest']];
  if (mode === 'crew') return [['chart', 'Level can change'], ['chest', 'Win to earn a chest'], ['crew', 'Counts for the Crew Cup']];
  if (ofmt === 'ranked') return [['chart', 'Level can change'], ['chest', 'Win to earn a chest'], ['coin', 'Coins and season points']];
  return [['check', 'Level never changes'], ['coin', 'Coins and season points'], ['lock', 'No chest']];
}
const F_stakeBand = (items) => `<div class="fl-stake" aria-label="What is at stake"><small>At stake</small>${items.map(([i, t]) => `<span>${ic(i)}${t}</span>`).join('')}</div>`;

// Big monogram plate: a person without a character.
const F_plate = (id, o = {}) => {
  const name = F_full(id), lv = o.level ?? 0, r = PB.rankOf(lv);
  return `<div class="fl-plate ${o.cls || ''}" style="--rc:${r.col}">${K.mono(F_first(id), 'fl-big')}<div class="pn"><b>${esc(name)}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</div></div>`;
};

// Small top-left "leave" control used on immersive pre-match screens.
const F_exit = () => (S.session?.kind === 'career' ? PB.go('career') : PB.home());
const F_leave = (label = 'Leave', o = {}) => `<div class="fl-leave">${K.btn(label, { k: 'ghost', size: 'sm', icon: o.icon || 'back', ...(o.back ? { back: true } : S.session?.kind === 'career' ? { go: 'career' } : { home: true }) })}</div>`;

// Light sweep + glow wrapper for the peak moments.
const F_glow = (col) => `<i class="fl-glow" style="--gl:${col}"></i><i class="fl-sweep"></i>`;

// Wrap startMatch: pick the opponent that matches the chosen bot style (Quick) or friend (Friendly), keep partner != opponent.
const F_start0 = PB.acts.startMatch;
PB.acts.startMatch = (d = {}) => {
  const p = S.prefs, k = d.kind || (p.mode === 'online' ? 'online' : p.mode === 'crew' ? 'crew' : 'quick');
  F_start0(d);
  const s = S.session;
  if (k === 'quick') {
    const band = (l) => (l < 3.6 ? 'easy' : l < 4.8 ? 'medium' : l < 6 ? 'hard' : 'pro');
    const styled = D.rid.filter((id) => D.RV[id].style === p.botStyle);
    const same = styled.filter((id) => D.RV[id].level === band(p.botLevel));
    const pool = same.length ? same : styled;
    if (pool.length) s.opp = PB.pick(pool);
  }
  if (k === 'online' && p.ofmt === 'friendly') s.opp = S.fl.friend;
  if (s.partner && s.partner === s.opp) s.partner = 'aiko-tanaka';
  PB.refresh();
  return false;
};

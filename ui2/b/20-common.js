// ROUTE B · FLOW · shared helpers for create / play / search / vs / toss / match / results / rewards / chest.
// Everything here is prefixed F_ (JS) or fl- (CSS) so it never collides with the other workers' files.
S.flow = S.flow ?? { friend: 'mia-santos' };
S.pin = S.pin ?? {};

// Create's colour choices must win over the equipped Kit / Paddle / Headwear until the player wears something in that slot.
// (PB.myLook lets equipped gear overwrite look.top / paddle / headwear, which would make Create look broken.)
const F_myLook = PB.myLook;
PB.myLook = () => Object.assign(F_myLook(), S.pin);
const F_wear = PB.acts.wear;
PB.acts.wear = (d, ...r) => { const g = D.GBY[d.id]; if (g) for (const k of Object.keys(g.look)) delete S.pin[k]; return F_wear(d, ...r); };

const F_short = (id) => (id === 'me' ? S.look.name : (D.RV[id] || { name: 'Opponent' }).name.replace(/".*?"\s*/, '').split(' ')[0]).toUpperCase();
const F_full = (id) => (id === 'me' ? S.look.name : (D.RV[id] || { name: 'Opponent' }).name.replace(/"/g, ''));
const F_last = (id) => (id === 'me' ? S.look.name : (D.RV[id] || { name: 'Opponent' }).name.replace(/".*?"\s*/, '').split(' ').pop()).toUpperCase();
// what a career match is, in words (the spec's type: academy, local, regional, nc, national, open, league ...)
const F_CAREER_KIND = { academy: 'Academy match', local: 'Local tournament', regional: 'Regional tournament', nc: 'National Championship', national: 'National team', open: 'Open', league: 'League match', finals: 'Tour Finals', trial: 'Trial match' };
const F_careerKind = (s) => (S.res?.career?.academy ? 'Academy match' : F_CAREER_KIND[s.cfg?.spec?.type || S.res?.career?.type] || 'Career event');
const F_kind = (s = S.session) => !s ? 'Quick Play' : s.kind === 'quick' ? 'Quick Play' : s.kind === 'crew' ? 'Crew battle' : s.kind === 'career' ? F_careerKind(s) : s.ranked ? 'Ranked' : S.prefs.ofmt === 'host' ? 'Private room' : S.prefs.ofmt === 'join' ? 'Private room' : 'Friendly';
const F_fmtName = (f) => (D.FORMATS.find((x) => x[0] === f) || D.FORMATS[0])[1];
const F_lenName = (n) => (D.LENGTHS.find((x) => x[0] === n) || D.LENGTHS[0])[1];

// Deterministic bot for a Level and a style, so the Play screen preview and the real opponent are the same person.
function F_botFor(level, style) {
  const order = ['easy', 'medium', 'hard', 'pro'], ti = level < 3.6 ? 0 : level < 4.8 ? 1 : level < 6 ? 2 : 3;
  for (const t of [ti, ti - 1, ti + 1, ti - 2, ti + 2]) {
    const id = D.rid.find((k) => D.RV[k].level === order[t] && D.RV[k].style === style && k !== 'the-wall');
    if (id) return id;
  }
  return D.rid.find((k) => D.RV[k].level === order[ti]);
}
// Settle who you will face (once per match) so Search, VS, Toss and Match all agree.
function F_resolve() {
  const s = S.session; if (!s || s.fx) return; s.fx = 1;
  if (s.kind === 'quick') s.opp = F_botFor(S.prefs.botLevel, S.prefs.botStyle);
  if (s.kind === 'crew') s.opp = F_botFor(PB.lv(), 'dinker');
  if (s.kind === 'online' && !s.ranked && S.prefs.ofmt === 'friendly') {
    const f = D.FRIENDS.find((x) => x.id === S.flow.friend); if (f) { s.opp = f.id; s.oppLevel = f.level; }
  }
  if (s.format !== 'singles') {
    if (s.partner === s.opp) s.partner = 'aiko-tanaka';
    if (s.partner === s.opp) s.partner = 'noor-haddad';
    s.oppPartner = D.rid.find((k) => ![s.opp, s.partner].includes(k) && D.RV[k].level === D.RV[s.opp].level && k !== 'the-wall') || 'sam-carter';
  }
}
const F_arena = () => { const s = S.session; return s ? PB.clamp(s.arena ?? S.prefs.arena, 0, 7) : S.prefs.arena; };

// Equipped gear tier, compared fairly: the arena caps how high a tier counts.
const F_tierCap = (ai) => D.ARENAS[ai]?.gearTier || 1;
function F_gear(who) {
  const cap = F_tierCap(F_arena());
  if (who === 'me') return [['Paddle', S.equipped.paddle], ['Shoes', S.equipped.shoes], ['Kit', S.equipped.kit]].map(([l, id]) => [l, id ? Math.min(cap, D.GBY[id].tier) : 0, id ? D.GBY[id].tier : 0]);
  const lv = S.session ? S.session.oppLevel : 4, base = PB.clamp(Math.round((lv - 2) / 1.4), 1, 4);
  const h = [...who].reduce((a, c) => a + c.charCodeAt(0), 0);
  return ['Paddle', 'Shoes', 'Kit'].map((l, i) => { const t = PB.clamp(base + (((h >> i) & 1) ? 0 : -1), 1, 4); return [l, Math.min(cap, t), t]; });
}
const F_crewOf = (id) => (id === 'me' && S.crew.member) || D.CREW.members.some((m) => m.id === id) ? D.CREW.tag : (D.RV[id]?.crewTag || '');

// Top-left return: same skewed Back as the chromed screens, for screens that draw their own full-bleed stage.
const F_top = (title, over = 'Pickleball Heroes', back = true) => `<div class="fl-top">${back ? `<button class="back" data-back aria-label="Back"><span>${ic('back')}<kbd>Esc</kbd></span></button>` : ''}<div class="crumb"><small>${over}</small><b>${title}</b></div></div>`;
const F_legend = (items) => `<footer class="fl-legend">${items.map(([k, l]) => `<span>${k.split('+').map((x) => `<kbd>${x}</kbd>`).join('')} ${l}</span>`).join('')}</footer>`;
// An athlete standing in a pool of broadcast light. who: 'me' | rival id | spec.  o: { pose, cls, flip }
const F_fig = (who, o = {}) => `<div class="fl-fig ${o.cls || ''}"><i class="fl-beam"></i><i class="fl-pool"></i>${PB.body(who, o.flip ? 'flip' : '', { pose: o.pose || 'ready' })}</div>`;
const F_pips = (i, n) => `<div class="fl-pips" aria-label="Step ${i + 1} of ${n}">${Array.from({ length: n }, (_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('')}</div>`;
const F_rankBadge = (lv, size) => K.rank(lv, size);
// Number of the Level as 4.35
const F_lv = (n) => (+n).toFixed(2);

// Both sides' names for score lines: you (and partner), them (and partner).
const F_names = (side) => { const s = S.session || {}; return side === 'you' ? [F_short('me'), s.partner ? F_short(s.partner) : ''].filter(Boolean).join(' / ') : [F_short(s.opp), s.oppPartner ? F_short(s.oppPartner) : ''].filter(Boolean).join(' / '); };

// The Pro world (career progression Slice 5, design 2026-12-12 §9.16–9.23): what changes once a club has bought you.
// - Your hidden traits (how often each kind of ball beats you) and the analyst's report built from your real match
//   records: points by rally length, errors by shot, by side, by height; your best and worst patterns.
// - The things you choose to work on: each week of training moves that trait, and the next report shows it.
// - The lineup board of this week's tie, the club staff's weekly words (how much each one helps).
// - Sponsor obligations as real days in your week (shoot days, appearances), and what happens if you skip one.
// - Headlines about you (the spotlight is the existing draw), and the mixed zone's answers.
// Pure: no DOM, no clock, no Math.random.
import { rngFor, round2, clamp, nameOf } from './world.js';
import { summarize, KINDS } from '../match-record.js';
import { activeDeals } from './sponsors.js';

export const PRO = {
  TRAITS: ['bhErr', 'fhErr', 'lowErr', 'highErr', 'lobDefense', 'stamina', 'nerves'], // 1 = ordinary; higher = more errors
  SPREAD: [0.92, 1.45],      // a new pro's traits: some ordinary, some weak
  FOCUS_MAX: 2,              // things to work on at once
  FOCUS_STEP: 0.035,         // a trained week moves a focus trait this much toward its floor ...
  FLOOR: 0.85,               // ... never below this
  FOCUS_DAYS: 2,             // training days a week needed for the step
  REPORT_MATCHES: 8,         // the analyst studies your last matches
  OBLIGATION_KINDS: ['shoot', 'appearance'],
};
export const FOCUS = {
  bhErr: { label: 'Your backhand', short: 'backhand', work: 'backhand drills and a two-handed block' },
  fhErr: { label: 'Your forehand', short: 'forehand', work: 'forehand drives under pressure' },
  lowErr: { label: 'Low balls at your feet', short: 'low balls', work: 'dropping and resetting from the transition zone' },
  highErr: { label: 'High balls and overheads', short: 'high balls', work: 'smash footwork and lob reading' },
  lobDefense: { label: 'Getting lobbed', short: 'lobs', work: 'turning and chasing the lob' },
  stamina: { label: 'Long rallies', short: 'long rallies', work: 'long-rally conditioning' },
  nerves: { label: 'Close games', short: 'close games', work: 'pressure games to 11 from 8–8' },
};

export function ensurePro(career) {
  if (career.pro) return career.pro;
  const r = rngFor(career.seed, 'pro-traits');
  const traits = {};
  for (const t of PRO.TRAITS) traits[t] = round2(PRO.SPREAD[0] + r() * (PRO.SPREAD[1] - PRO.SPREAD[0]));
  career.pro = { traits, focus: [], focusSince: null, worked: {}, obligations: [], headlines: [], mixed: 0, nextOb: 0 };
  return career.pro;
}
export const traitsOf = (career) => ensurePro(career).traits;

// ---------------------------------------------------------------- the analyst's report, from your records
const myRecords = (career) => (career.records || []).filter((r) => (r.sides?.near || []).some((p) => p?.id === 'me') || (r.sides?.far || []).some((p) => p?.id === 'me')).slice(-PRO.REPORT_MATCHES);
const sideOfMe = (rec) => (rec.sides?.near || []).some((p) => p?.id === 'me') ? 'near' : 'far';
const idxOfMe = (rec, side) => Math.max(0, (rec.sides?.[side] || []).findIndex((p) => p?.id === 'me'));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const BUCKETS = [{ id: 'short', label: '1–3 shots', max: 3 }, { id: 'mid', label: '4–8 shots', max: 8 }, { id: 'long', label: '9 or more', max: Infinity }];

// The report: { matches, rallies, byLength: [{ label, won, lost, rate }], byShot: [{ kind, n, err, rate }],
// bySide: { fh, bh }, byHeight: { low, mid, high }, best, worst, ideas: [focus ids, worst first] } or null.
export function selfReport(career) {
  const recs = myRecords(career);
  if (!recs.length) return null;
  const byLength = BUCKETS.map((b) => ({ id: b.id, label: b.label, won: 0, lost: 0 }));
  const kinds = Object.fromEntries(KINDS.map((k) => [k, { n: 0, err: 0 }]));
  const side = { fh: { n: 0, err: 0 }, bh: { n: 0, err: 0 } }, height = { low: { n: 0, err: 0 }, mid: { n: 0, err: 0 }, high: { n: 0, err: 0 } };
  let rallies = 0, close = { won: 0, played: 0 };
  for (const rec of recs) {
    const s = sideOfMe(rec), i = idxOfMe(rec, s);
    for (const ra of rec.rallies || []) {
      rallies++;
      const b = byLength[BUCKETS.findIndex((x) => (ra.shots || 1) <= x.max)];
      if (ra.winner === s) b.won++; else b.lost++;
    }
    const sum = rec.summary?.players?.[s]?.[i] || rec.summary?.[s] || summarize(rec, s, (rec.sides?.[s] || []).length > 1 ? i : null);
    if (!sum) continue;
    for (const k of KINDS) { kinds[k].n += sum.byKind?.[k]?.n || 0; kinds[k].err += sum.byKind?.[k]?.err || 0; }
    for (const h of ['fh', 'bh']) { side[h].n += sum.byHand?.[h]?.n || 0; side[h].err += sum.byHand?.[h]?.err || 0; }
    for (const h of ['low', 'mid', 'high']) { height[h].n += sum.byHeight?.[h]?.n || 0; height[h].err += sum.byHeight?.[h]?.err || 0; }
    // close games: games that finished within two points
    for (const g of rec.games || []) { const [a, b2] = Array.isArray(g) ? g : [g.near, g.far]; if (Math.abs(a - b2) <= 2) { close.played++; if ((s === 'near' ? a > b2 : b2 > a)) close.won++; } }
  }
  byLength.forEach((b) => { b.rate = pct(b.won, b.won + b.lost); });
  const byShot = KINDS.filter((k) => kinds[k].n >= 6).map((k) => ({ kind: k, n: kinds[k].n, err: kinds[k].err, rate: pct(kinds[k].err, kinds[k].n) })).sort((a, b) => b.rate - a.rate);
  const rate = (o) => (o.n ? o.err / o.n : 0);
  // what to work on, worst first, from the numbers
  const score = {
    bhErr: rate(side.bh) - rate(side.fh), fhErr: rate(side.fh) - rate(side.bh),
    lowErr: rate(height.low) - rate(height.mid), highErr: rate(height.high) - rate(height.mid),
    lobDefense: (kinds.lob.n ? 0 : 0) + (rate(height.high) - rate(height.mid)) * 0.6,
    stamina: ((byLength[0].rate - byLength[2].rate) / 100) * 0.5,
    nerves: close.played >= 2 ? (0.5 - close.won / close.played) * 0.3 : 0,
  };
  const ideas = Object.keys(score).sort((a, b) => score[b] - score[a]);
  const bestLen = byLength.slice().sort((a, b) => b.rate - a.rate)[0];
  const worstLen = byLength.slice().sort((a, b) => a.rate - b.rate)[0];
  return {
    matches: recs.length, rallies, byLength, byShot, bySide: { fh: { ...side.fh, rate: pct(side.fh.err, side.fh.n) }, bh: { ...side.bh, rate: pct(side.bh.err, side.bh.n) } },
    byHeight: Object.fromEntries(Object.entries(height).map(([k, o]) => [k, { ...o, rate: pct(o.err, o.n) }])),
    close: { ...close, rate: pct(close.won, close.played) },
    best: `You win ${bestLen.rate}% of rallies of ${bestLen.label.toLowerCase()}.`,
    worst: `${worstLen.label === '9 or more' ? 'Long rallies' : worstLen.label === '1–3 shots' ? 'Short points' : 'Medium rallies'} are where you lose most: ${100 - worstLen.rate}% go to the other side.`,
    ideas: ideas.slice(0, 4),
  };
}

// ---------------------------------------------------------------- what you work on
export function setFocus(career, ids) {
  const p = ensurePro(career);
  const list = [...new Set((ids || []).filter((x) => FOCUS[x]))].slice(0, PRO.FOCUS_MAX);
  if (!list.length) return { ok: false, reason: 'none', message: 'Choose one or two things to work on.' };
  p.focus = list; p.focusSince = career.week;
  return { ok: true, focus: list };
}
// A week's training: each focus trait moves toward the floor when you trained enough days. Returns the moves.
export function focusWeek(career, trainedDays) {
  const p = ensurePro(career);
  const out = [];
  if (trainedDays < PRO.FOCUS_DAYS) return out;
  for (const f of p.focus) {
    const before = p.traits[f];
    p.traits[f] = round2(Math.max(PRO.FLOOR, before - PRO.FOCUS_STEP * (trainedDays >= 4 ? 1.3 : 1)));
    p.worked[f] = (p.worked[f] || 0) + 1;
    if (p.traits[f] < before) out.push({ id: f, from: before, to: p.traits[f] });
  }
  return out;
}
// How much your traits cost you against an even opponent (the autopilot and the synthetic records use them):
// 0 = no weakness, about −0.1 for a weak pro.
export const traitPenalty = (career) => { const t = traitsOf(career); return round2(-PRO.TRAITS.reduce((s, k) => s + Math.max(0, t[k] - 1), 0) * 0.05); };

// ---------------------------------------------------------------- the lineup board
const RUBBER_NAMES = { MS: "Men's singles", WS: "Women's singles", MD: "Men's doubles", WD: "Women's doubles", XD: 'Mixed doubles' };
const who = (career, id) => (id === 'me' ? career.me.name : nameOf(career.world, id));
// This week's tie: { opponent, home, rubbers: [{ name, ours: [names], theirs: [names], me }], status: in|bench|out }.
export function lineupView(career) {
  const L = career.league;
  if (!L?.ties || !career.me.club) return null;
  const tie = Object.values(L.ties).find((t) => t.home === career.me.club || t.away === career.me.club);
  if (!tie) return null;
  const home = tie.home === career.me.club;
  const opp = home ? tie.away : tie.home;
  const rubbers = (tie.rubbers || []).map((r, i) => {
    const ours = (home ? r.home : r.away) || [], theirs = (home ? r.away : r.home) || [];
    return { name: RUBBER_NAMES[r.cat] || `Rubber ${i + 1}`, done: r.w != null, won: r.w ? (r.w === (home ? 'home' : 'away')) : null, ours: ours.map((id) => who(career, id)), theirs: theirs.map((id) => who(career, id)), me: ours.includes('me') };
  });
  const club = career.world.clubs[career.me.club];
  const inSquad = club?.squad.includes('me');
  const status = rubbers.some((r) => r.me) ? 'in' : inSquad ? 'bench' : 'out';
  return { id: tie.id, opponent: career.world.clubs[opp]?.name || 'the other club', home, stage: tie.stage, big: !!tie.big, call: tie.call || null, rubbers, status };
}

// ---------------------------------------------------------------- the club staff, in words (how much each helps)
const ROLE_WORDS = { coach: 'Head coach', analyst: 'Analyst', physio: 'Physio', manager: 'Manager', owner: 'Owner', masseuse: 'Masseuse', psych: 'Sports psychologist', nutrition: 'Nutritionist', strength: 'Strength coach' };
export function staffWeekly(career, members = []) {
  return members.map((m) => {
    const s = m.skill ?? 0.5;
    const n = Math.round(s * 20);
    const text = m.role === 'coach' ? `Your training gains about ${n}% more with ${m.name}.`
      : m.role === 'physio' ? `${m.name} catches about ${Math.round(s * 60)}% of niggles before they become injuries.`
        : m.role === 'analyst' ? `${m.name}'s plans are right about ${Math.round(50 + s * 40)}% of the time.`
          : m.role === 'masseuse' ? `Recovery after matches about ${n}% faster.`
            : m.role === 'psych' ? `Nerves in close games down about ${n}%.`
              : `${ROLE_WORDS[m.role] || m.role}.`;
    return { id: m.id, name: m.name, role: m.role, roleName: ROLE_WORDS[m.role] || m.roleName || m.role, text };
  });
}

// ---------------------------------------------------------------- sponsor obligations as days in your week
// Each week a deal behind on its appearance days books one: a shoot or an appearance, on a free weekday.
export function scheduleObligations(career, matchDays = {}) {
  const p = ensurePro(career);
  p.obligations = p.obligations.filter((o) => o.week >= career.week - 6);
  if (p.obligations.some((o) => o.week === career.week)) return p.obligations.filter((o) => o.week === career.week);
  for (const d of activeDeals(career)) {
    const a = d.obligations.appearances;
    if (a.done >= a.need) continue;
    const share = (career.week - d.start + 1) / Math.max(1, d.end - d.start);
    const due = Math.ceil(a.need * Math.min(1, share + 0.15));
    const booked = p.obligations.filter((o) => o.deal === d.id && o.status === 'booked').length;
    if (a.done + booked >= due) continue;
    const day = [1, 2, 3, 0, 4].find((i) => !matchDays[i] && !p.obligations.some((o) => o.week === career.week && o.day === i));
    if (day === undefined) continue;
    const kind = PRO.OBLIGATION_KINDS[(p.nextOb++) % PRO.OBLIGATION_KINDS.length];
    p.obligations.push({ id: `ob${career.week}-${d.id}`, week: career.week, day, deal: d.id, brand: d.name, kind, status: 'booked' });
    break; // one a week at most
  }
  return p.obligations.filter((o) => o.week === career.week);
}
// At the end of the week: was each booked day done (the plan kept the sponsor day)? Returns the missed ones.
export function settleObligations(career, planDays = []) {
  const p = ensurePro(career);
  const missed = [];
  for (const o of p.obligations.filter((x) => x.week === career.week && x.status === 'booked')) {
    if (planDays[o.day]?.day === 'sponsor-event') o.status = 'done';
    else { o.status = 'missed'; missed.push(o); }
  }
  return missed;
}
export const obligationsThisWeek = (career) => (career.pro?.obligations || []).filter((o) => o.week === career.week);

// ---------------------------------------------------------------- headlines (the spotlight is the draw)
export function spotlightWords(draw = 0) {
  return draw >= 70 ? 'A household name' : draw >= 50 ? 'Well known' : draw >= 30 ? 'Getting noticed' : draw >= 15 ? 'Known in the sport' : 'Hardly known';
}
export function addHeadline(career, h) {
  const p = ensurePro(career);
  p.headlines.push({ week: career.week, ...h });
  if (p.headlines.length > 12) p.headlines.shift();
}
export const lastHeadline = (career) => career.pro?.headlines?.[career.pro.headlines.length - 1] || null;
export { clamp };

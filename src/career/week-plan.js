// The week, day by day (owner, 2026-12-11): every day has a daytime choice and
// an evening choice, rest is allowed on any day, and the coach can fill the
// whole week ("Coach's pick"). Pure logic: no DOM, no clock, no Math.random.
//
// The body and people models were calibrated on a week of two daytime picks and
// one evening (training.js MAX_PER_WEEK, evening.js "the one evening choice of
// each week"). A day-by-day week is compiled back into that model:
//   - each daily session counts DAY_SHARE of a weekly pick (five sessions ~ the
//     old two picks), so a normal pro week keeps the old calibration;
//   - an empty day is a rest day (also DAY_SHARE of a rest pick);
//   - money and the people a session involves are not scaled (a clinic still
//     pays in full, a social day still meets people);
//   - nights: sleep is the average of the seven nights (an unplanned night is a
//     normal night); the other night effects add up at EVE_SHARE each; the night
//     before a match day counts in full for next-match risk and form;
//   - a played training session (the optional mini-game) sets that session's
//     quality: 0.9 to 1.1 of its gains. A strength set done with poor form adds a
//     small back concern, the way it would in a gym.
// The old two-pick plan still works unchanged (older saves and tests).

import { dayEffect } from './training.js';
import { eveningEffect, EVENING } from './evening.js';

export const WEEK = {
  DAYS: 7,
  DAY_NAMES: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  DAY_LONG: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  DAY_SHARE: 0.4, // one day's session, as a share of an old weekly pick
  EVE_SHARE: 0.3, // one night's effect, as a share of the old weekly evening
  QUALITY: [0.9, 1.1], // what a played session can do to its gains
  SLIP_CONCERN: 0.02, // back concern from a strength set done with poor form
  // matches take whole days: open events Friday to Sunday, the league on Saturday,
  // national ties at the weekend, a club trial on Wednesday
  MATCH_DAYS: { open: [4, 5, 6], tour: [4, 5, 6], finals: [5, 6], league: [5], national: [5, 6], trial: [2], academy: [5], local: [5, 6], regional: [4, 5, 6], nc: [3, 4, 5, 6] },
};

// numeric fields of a day effect that scale with the session (money, people and flags do not)
const SCALE = ['load', 'recovery', 'concernRelief', 'morale', 'stress', 'mentalFatigue', 'heartbreak', 'routine', 'tacticGain', 'hazard'];
const SCALE_MAPS = ['stim', 'shots', 'robust', 'concern'];
const NIGHT_SUM = ['recovery', 'morale', 'stress', 'mentalFatigue', 'homesick', 'team'];
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// A clean seven-day list: [{ day: id | null, evening: id | null }].
export function normalizeDays(days) {
  const out = [];
  for (let i = 0; i < WEEK.DAYS; i++) {
    const d = Array.isArray(days) ? days[i] : null;
    out.push({ day: typeof d?.day === 'string' && d.day ? d.day : null, evening: typeof d?.evening === 'string' && d.evening ? d.evening : null });
  }
  return out;
}

// The quality factor of a played session. score: 0..1 (how well it went).
export function sessionQuality(score) {
  const s = clamp(Number(score) || 0, 0, 1);
  return r4(WEEK.QUALITY[0] + (WEEK.QUALITY[1] - WEEK.QUALITY[0]) * s);
}

function scaleEffect(e, k) {
  const out = { ...e, tags: [...(e.tags || [])], people: [...(e.people || [])] };
  for (const f of SCALE) if (Number.isFinite(out[f])) out[f] = r4(out[f] * k);
  for (const m of SCALE_MAPS) if (out[m]) out[m] = Object.fromEntries(Object.entries(out[m]).map(([x, v]) => [x, r4(v * k)]));
  return out;
}

// Compile the days into the effects body.js and the people model read.
// ctx: { stage, worldDay: { id: effect }, matchDays: [index], quality: { index: q }, slips: { index: true }, travelling, partnerPlays }
// Returns { day: [effect], evening: effect | null, dayIds: [id], eveningIds: [id], restDays, sessions }.
export function compileWeek(days, ctx = {}) {
  const list = normalizeDays(days);
  const match = new Set(ctx.matchDays || []);
  const dayFx = [];
  const dayIds = [];
  let restDays = 0;
  list.forEach((d, i) => {
    if (match.has(i)) return; // the match brings its own load (applyMatchEffort)
    const id = d.day || 'rest';
    if (id === 'rest') restDays++;
    const base = ctx.worldDay?.[id] ? { ...ctx.worldDay[id], tags: [...(ctx.worldDay[id].tags || [])] } : dayEffect(id, { stage: ctx.stage || 0 });
    if (!Number.isFinite(base.load)) base.load = (base.rpe || 0) * (base.minutes || 0);
    const q = Number.isFinite(ctx.quality?.[i]) ? clamp(ctx.quality[i], WEEK.QUALITY[0], WEEK.QUALITY[1]) : 1;
    const e = scaleEffect(base, WEEK.DAY_SHARE);
    // a played session changes what it builds, never what it costs or risks
    if (q !== 1) {
      for (const m of ['stim', 'shots']) if (e[m]) e[m] = Object.fromEntries(Object.entries(e[m]).map(([x, v]) => [x, r4(v * q)]));
      if (Number.isFinite(e.tacticGain)) e.tacticGain = r4(e.tacticGain * q);
      if (Number.isFinite(e.recovery) && e.recovery > 0) e.recovery = r4(e.recovery * q);
    }
    if (ctx.slips?.[i]) e.concern = { ...(e.concern || {}), back: r4((e.concern?.back || 0) + WEEK.SLIP_CONCERN) };
    e.day = i;
    dayFx.push(e);
    if (d.day) dayIds.push(d.day);
  });
  // only a whole rest day makes the week "restful" in body.js: a planned-out week with no day off is a grind
  if (!restDays) for (const e of dayFx) e.tags = e.tags.filter((t) => t !== 'rest');
  const eveningIds = list.map((d) => d.evening).filter(Boolean);
  return { day: dayFx, evening: mergeNights(list, match, ctx), dayIds, eveningIds, restDays, sessions: dayFx.length };
}

// Seven nights as one weekly evening effect.
export function mergeNights(list, match = new Set(), ctx = {}) {
  const nights = list.map((d, i) => ({ i, id: d.evening, fx: d.evening ? eveningEffect(d.evening, { travelling: !!ctx.travelling, partnerPlays: ctx.partnerPlays !== false }) : null }));
  if (!nights.some((n) => n.fx)) return null;
  const out = { sleep: 0, form: 0, nextRisk: 1, money: 0, tags: [], people: [], scouting: false, chemistry: false };
  for (const f of NIGHT_SUM) out[f] = 0;
  let tactic = 0;
  const seen = new Set();
  for (const n of nights) {
    const fx = n.fx || { sleep: EVENING.SLEEP_NORMAL };
    out.sleep += Number.isFinite(fx.sleep) ? fx.sleep : EVENING.SLEEP_NORMAL;
    if (!n.fx) continue;
    for (const f of NIGHT_SUM) if (Number.isFinite(fx[f])) out[f] += fx[f] * WEEK.EVE_SHARE;
    // the night before a match day counts in full for that match
    const eve = match.has(n.i + 1);
    const w = eve ? 1 : WEEK.EVE_SHARE;
    if (Number.isFinite(fx.form)) out.form += fx.form * w;
    if (Number.isFinite(fx.nextRisk)) out.nextRisk *= 1 + (fx.nextRisk - 1) * w;
    out.money += fx.money || 0;
    for (const t of fx.tags || []) if (!out.tags.includes(t)) out.tags.push(t);
    for (const p of fx.people || []) { const k = `${p.target}:${p.kind}`; if (!seen.has(k)) { seen.add(k); out.people.push({ ...p }); } }
    if (fx.tactic) tactic += fx.tactic.gain * WEEK.EVE_SHARE * 2;
    if (fx.scouting) out.scouting = true;
    if (fx.chemistry) out.chemistry = true;
  }
  out.sleep = r4(out.sleep / list.length);
  for (const f of [...NIGHT_SUM, 'form', 'nextRisk']) out[f] = r4(out[f]);
  if (tactic) out.tactic = { gain: r4(tactic) };
  return out;
}

// The evening that stands for the week in the "too often / every night" patterns.
export function mainEvening(eveningIds) {
  const n = {};
  let best = null;
  for (const id of eveningIds) { n[id] = (n[id] || 0) + 1; if (!best || n[id] >= n[best]) best = id; }
  return best;
}
export const NIGHTS_OUT = ['drinks-friends', 'drinks-team', 'party'];
const HARD = ['train-hard', 'staff-coach', 'strength', 'staff-strength', 'footwork', 'practice-games'];

// ---------------------------------------------------------------- the coach's pick
// A whole week the way a sensible coach would plan it, from what the athlete
// knows: tiredness, an injury's return stage, the staff on hand and the match
// days. input: { available: Set(day ids), evenings: Set(evening ids), matchDays: [index],
// fatigue (0..100), stage (0 = fit, 1..6 return stage), loadRatio, club }.
// Returns { days, why } (why: one plain sentence, no numbers).
export function coachPick(input = {}) {
  const can = input.available instanceof Set ? input.available : new Set(input.available || []);
  const eves = input.evenings instanceof Set ? input.evenings : new Set(input.evenings || []);
  const match = new Set(input.matchDays || []);
  const pick = (...ids) => ids.find((id) => id === null || can.has(id)) ?? null;
  const fatigue = Number(input.fatigue) || 0;
  const stage = Number(input.stage) || 0;
  const heavy = (input.loadRatio || 0) > 1.3;
  let plan, why;
  if (stage >= 1 && stage <= 3) {
    plan = [pick('staff-physio', 'recovery'), null, pick('yoga', 'recovery'), pick('staff-physio', 'recovery'), null, pick('yoga', 'recovery'), null];
    why = 'You are injured: physio, rest and gentle mobility, nothing that loads the injury.';
  } else if (stage >= 4) {
    plan = [pick('staff-physio', 'recovery'), pick('ball-machine', 'technical'), null, pick('staff-technical', 'technical'), pick('yoga', 'recovery'), pick('ball-machine', 'technical'), null];
    why = 'Back on court gently: light hitting, mobility and a physio check.';
  } else if (fatigue >= 60) {
    plan = [null, pick('recovery'), pick('yoga', 'recovery'), pick('staff-technical', 'technical'), pick('staff-massage', 'recovery'), null, pick('ball-machine', null)];
    why = 'You are worn out: a light week to get your legs back.';
  } else if (fatigue >= 40 || heavy) {
    plan = [pick('staff-technical', 'technical'), pick('yoga', 'recovery'), pick('staff-strength', 'strength'), null, pick('ball-machine', 'technical'), pick('practice-games', 'ball-machine'), null];
    why = 'You are carrying some tiredness: skill work, one strength day and two easy days.';
  } else {
    plan = [pick('staff-technical', 'technical'), pick('staff-strength', 'strength'), pick('footwork'), pick('staff-coach', 'train-hard'), pick('yoga', 'recovery'), pick('practice-games', 'ball-machine'), null];
    why = 'A full week: skills, strength, footwork, one hard day, then easier days and a day off.';
  }
  // around the matches: the day before is light, the day after is recovery
  plan = plan.map((id, i) => {
    if (match.has(i)) return null;
    if (match.has(i + 1) && HARD.includes(id)) return pick('ball-machine', 'yoga', 'recovery');
    if (match.has(i - 1)) return pick('recovery', 'yoga', null);
    return id;
  });
  if (match.size) why += ' Match days are kept free, with a light day before them.';
  const quiet = eves.has('quiet-night') ? 'quiet-night' : null;
  const early = eves.has('early-sleep') ? 'early-sleep' : quiet;
  const days = plan.map((id, i) => ({
    day: match.has(i) ? null : id,
    // early nights before match days and after the hardest day; a quiet night otherwise
    evening: match.has(i + 1) || match.has(i) || ['train-hard', 'staff-coach'].includes(id) || i === 6 ? early : (i === 3 && eves.has('tactics-coach') && !fatigue ? 'tactics-coach' : quiet),
  }));
  return { days, why };
}

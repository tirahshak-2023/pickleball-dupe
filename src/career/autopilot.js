// The career autopilot (design 2026-12-12 §12, §14.2): plays a staged career forward week by week with a policy, the
// way the headless simulation and the fast-forward testing tool need it. It answers story moments, plans the week the
// way the stage allows, enters tournaments, plays every match (the result decided from the Levels with a seeded
// roll, so a lazy or body-reckless policy really does worse) and moves the week on. Pure: no DOM, no clock.
import * as CA from './index.js';
import * as Ci from './circuit.js';
import * as Sim from './sim.js';
import * as Pro from './pro.js';
import { rngFor } from './world.js';
import { stageOf, STAGES } from './stages.js';

// Policies (design §14.2): how hard the player trains, what they answer, how much they enter.
export const POLICIES = {
  diligent: { train: 1, enter: 1, answer: 'first', skill: 0.08, risk: 0 },
  average: { train: 0.6, enter: 0.7, answer: 'mixed', skill: -0.06, risk: 0 },
  lazy: { train: 0.5, enter: 0.4, answer: 'last', skill: -0.08, risk: 0 },
  reckless: { train: 1, enter: 1, answer: 'first', skill: 0, risk: 1 }, // never rests: plays hurt, skips recovery
};

// the body's moments and the answer that ignores the warning (only these: 'skip' elsewhere means skipping an auction)
const RECKLESS_ANSWERS = { niggle: 'ignore', 'injury-plan': 'rush', rehab: 'half', 'ice-bath': 'skip', 'body-failing': 'carry', 'age-talk': 'push', 'farewell-season': 'not-yet', 'farewell-last': 'one-more', burnout: 'push', 'rushing-back': 'push', 'pre-match-check': 'fine' };

// A moment's answer by policy (the first choice is the "good" one in the catalogues, by convention).
function answerer(policy, career) {
  const r = rngFor(career.seed, 'auto-answer', career.week);
  return (m, choices) => {
    if (m.auto) return null; // the moment's own auto() decides (registration, the job, the shop ...)
    // a careful player turns down a championship while an injury is still in its return
    if (!policy.risk && hurtEarly(career) && choices.some((c) => c.id === 'decline')) return 'decline';
    // a body-reckless player ignores every warning: plays on, rushes back, keeps it to themselves
    if (policy.risk && RECKLESS_ANSWERS[m.id] && choices.some((c) => c.id === RECKLESS_ANSWERS[m.id])) return RECKLESS_ANSWERS[m.id];
    if (policy.answer === 'first') return choices[0].id;
    if (policy.answer === 'last') return choices[choices.length - 1].id;
    return r() < 0.5 ? choices[0].id : choices[Math.floor(r() * choices.length)].id; // an average player does the sensible thing about half the time
  };
}

// The athlete's chance in a match: Level against the opponents', nudged by the policy's skill (a real player plays
// above or below their Level).
// The simulated player's real ability: the Level they started at plus what training has built (attributes, shots,
// tactics in the body model), 20 points to a Level. A Level that sinks from bad luck pulls back up as they win.
const mean = (o) => { const v = Object.values(o || {}).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
function composite(career) { const b = career.body || {}; return mean(b.attrs) + 0.6 * mean(b.shots) + 2 * mean(b.tactics); }
export function ability(career) {
  const A = career.auto || (career.auto = { lv0: career.me.level, c0: composite(career) });
  return A.lv0 + (composite(career) - A.c0) / 20;
}
// Talent: players of one style still differ (a seeded spread, kept with the career). Most are within ±0.2 of a Level.
export function talent(career) {
  const A = career.auto || (career.auto = { lv0: career.me.level, c0: composite(career) });
  if (A.talent == null) { const r = rngFor(career.seed, 'auto-talent'); A.talent = Math.round(((r() + r() + r()) / 3 - 0.5) * 0.9 * 1000) / 1000; }
  return A.talent;
}
// Playing on an injury that has not healed costs a player (a careful one is rested; a reckless one plays through it).
const INJURY_COST = { niggle: 0.05, minor: 0.15, moderate: 0.35, severe: 0.6 };
function injuryCost(career) {
  return Math.min(0.9, (career.body?.injuries || []).filter((i) => i.stage == null || i.stage < 6).reduce((s, i) => s + (INJURY_COST[i.grade] || 0), 0));
}
function winChance(career, spec, policy) {
  const mine = ability(career) + talent(career) + policy.skill - injuryCost(career) + (career.pro ? Pro.traitPenalty(career) : 0); // a pro's weak spots cost points (the analyst's focus work fixes them)
  const far = (spec.bots?.far || []).map((b) => b.level || 3);
  const theirs = far.reduce((s, x) => s + x, 0) / Math.max(1, far.length);
  return 1 / (1 + Math.exp(-(mine - theirs) * 3.2));
}
function resultFor(career, spec, policy) {
  const r = rngFor(career.seed, 'auto-match', spec.id);
  const p = winChance(career, spec, policy);
  const bo = spec.format?.bestOf || 1, need = Math.ceil(bo / 2), to = spec.format?.target || 11;
  const games = [];
  let a = 0, b = 0;
  while (a < need && b < need) {
    const won = r() < p;
    const lose = Math.floor(r() * (to - 2));
    games.push(won ? { near: to, far: lose } : { near: lose, far: to });
    if (won) a++; else b++;
  }
  const out = { winner: a > b ? 'near' : 'far', games };
  // a pro's matches carry a full record (the analyst studies them): the world sim plays it with your hidden traits
  if (stageOf(career) === 'pro' && career.pro && !spec.partner) {
    const rec = recordFor(career, spec, p, out.winner);
    if (rec) { out.record = rec.record; out.games = rec.games; }
  }
  return out;
}
const NORMAL_TRAITS = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };
function recordFor(career, spec, p, winner) {
  const diff = Math.log(Math.max(0.02, Math.min(0.98, p)) / (1 - Math.max(0.02, Math.min(0.98, p)))) / 3.2;
  const me = { id: 'me', name: career.me.name, level: career.me.level, style: 'allround', traits: { ...NORMAL_TRAITS, ...career.pro.traits }, form: 0, fatigue: 0, injuries: [], age: career.me.age };
  const opp = { id: 'opp', name: spec.opponent || 'Opponent', level: career.me.level - diff, style: 'allround', traits: NORMAL_TRAITS, form: 0, fatigue: 0, injuries: [], age: 27 };
  for (let t = 0; t < 8; t++) {
    const r = Sim.simMatch({ seed: hash(spec.id, t), a: [me], b: [opp], format: { target: spec.format?.target || 11, bestOf: spec.format?.bestOf || 1, winBy: 2 }, full: true, meta: { week: career.week } });
    const w = r.winner === 'a' || r.winner === 'near' ? 'near' : 'far';
    if (w !== winner || !r.record) continue;
    r.record.injuries = []; r.record.timeouts = (r.record.timeouts || []).filter((x) => x.kind !== 'medical');
    return { record: r.record, games: (r.games || []).map((g) => (Array.isArray(g) ? { near: g[0], far: g[1] } : g)) };
  }
  return null;
}
const hash = (id, t) => { let h = 2166136261 ^ t; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

// Plan the week by policy: the default plan the stage gives (academy sessions, the job's days), lighter for a lazy
// policy; a reckless one turns every rest day into training.
function planFor(career, policy) {
  const o = CA.weekOptions(career);
  if (!o?.ok || o.locked) return;
  const days = (o.week7?.days || []).map((d) => ({ ...d }));
  if (!days.length) return;
  const r = rngFor(career.seed, 'auto-plan', career.week);
  const avail = new Set((o.day || []).filter((a) => a.available !== false).map((a) => a.id));
  for (const d of days) {
    if (d.day && o.day && !avail.has(d.day) && d.day !== 'job-shift' && d.day !== 'shop-day' && d.day !== 'sponsor-event') d.day = null; // no term paid: no academy days
    if (d.day === 'academy-session' && r() > policy.train) d.day = null;
  }
  // free days become training up to what the style trains (diligent 5, average 4, lazy 2): with no academy term a
  // player trains on their own (technical and footwork days are always allowed)
  const md = o.week7.matchDays || {};
  const OWN = ['technical', 'footwork'];
  const can = (id) => !o.day || avail.has(id);
  const trains = () => days.filter((d) => d.day && d.day !== 'job-shift' && d.day !== 'shop-day' && d.day !== 'sponsor-event' && d.day !== 'rest' && d.day !== 'recovery').length;
  const target = Math.round(5 * policy.train);
  for (let i = 0; i < 6 && trains() < target; i++) if (!days[i].day && !md[i] && can(OWN[i % 2])) days[i].day = OWN[i % 2];
  if (policy.risk) { for (let i = 0; i < 6; i++) if (!days[i].day && !md[i]) days[i].day = career.student?.term ? 'academy-session' : OWN[i % 2]; }
  // a careful player rests an early-stage injury (the body's staged return goes back with every hard day)
  if (!policy.risk && hurtEarly(career)) for (const d of days) if (d.day && d.day !== 'job-shift' && d.day !== 'sponsor-event') d.day = null;
  CA.planWeek(career, { days });
}

const hurtEarly = (career) => (career.body?.injuries || []).some((i) => i.stage < 6 && (i.grade === 'moderate' || i.grade === 'severe'));

// Enter what the stage allows, by policy: circuit tournaments (once you enter yourself) and the opens.
function enterFor(career, policy) {
  const r = rngFor(career.seed, 'auto-enter', career.week);
  if (!policy.risk && hurtEarly(career)) return;
  if (career.circuit?.selfEntry || career.circuit) {
    for (const e of CA.careerHome(career)?.circuit?.events || []) {
      if (!e.entered && e.canEnter && e.inWeeks <= 1 && r() < policy.enter && career.money > e.cost + 200) CA.circuitEnter(career, e.id);
    }
  }
  const o = CA.weekOptions(career);
  for (const f of o?.fixtures || []) {
    if (f.status !== 'entries' || r() > policy.enter * 0.8) continue;
    const opt = (f.options || []).find((x) => x.disc === 'singles');
    const div = opt?.divisions?.find((d) => d.ok !== false && d.eligible !== false) || opt?.divisions?.[0];
    if (!opt || !div || career.money < (div.fee || 0) + (f.travel || 0) + 400) continue;
    CA.planWeek(career, { enter: [{ event: f.id, disc: 'singles', div: div.id }] });
  }
}

// One week. Returns what happened (matches, wins, moments played).
// opts.holdEnd: leave the moments the new week queues for the player (a walk stops at a scene).
export function week(career, policyName = 'diligent', opts = {}) {
  const policy = POLICIES[policyName] || POLICIES.diligent;
  const out = { week: career.week, matches: 0, wins: 0, moments: [] };
  if (!career) return out;
  const ans = answerer(policy, career);
  if (career.retired) { // after playing: the week passes (rest, "What next?", the academy, the club you own)
    if (career.after?.phase === 'forever') return out;
    out.moments.push(...CA.storyAuto(career, ans));
    const r = CA.advanceWeek(career);
    out.ok = !!r.ok; out.report = r;
    if (!opts.holdEnd) out.moments.push(...CA.storyAuto(career, ans));
    return out;
  }
  out.moments.push(...CA.storyAuto(career, ans));
  planFor(career, policy);
  enterFor(career, policy);
  CA.startWeek(career);
  out.moments.push(...CA.storyAuto(career, ans));
  for (let d = 0; d < 7; d++) {
    for (let m = CA.nextMatch(career), guard = 0; m && guard < 12; m = CA.nextMatch(career), guard++) {
      // a careful player withdraws while an injury is still in its return (a league tie is the manager's call: played)
      if (!policy.risk && hurtEarly(career) && m.type !== 'league' && CA.skipMatch(career, m, 'withdraw')?.ok !== false) continue;
      const res = resultFor(career, m, policy);
      const r = CA.applyMatch(career, m, res);
      if (!r.ok) { CA.skipMatch(career, m, 'withdraw'); continue; }
      out.matches++; if (r.won) out.wins++;
      out.moments.push(...CA.storyAuto(career, ans));
    }
    CA.endDay(career);
    out.moments.push(...CA.storyAuto(career, ans));
  }
  for (let m = CA.nextMatch(career); m; m = CA.nextMatch(career)) CA.skipMatch(career, m, 'walkover');
  if (opts.noAdvance) return out; // the caller ends the week (the browser walk shows the real report)
  const r = CA.advanceWeek(career);
  out.ok = !!r.ok;
  out.report = r;
  if (!opts.holdEnd) out.moments.push(...CA.storyAuto(career, ans));
  return out;
}

// Play until a stage is reached (or weeks run out). Returns { reached, weeks }.
export function until(career, stage, { policy = 'diligent', maxWeeks = 600 } = {}) {
  const want = STAGES.indexOf(stage);
  let n = 0;
  while (n < maxWeeks && !career.retired && STAGES.indexOf(stageOf(career)) < want) { week(career, policy); n++; }
  return { reached: STAGES.indexOf(stageOf(career)) >= want, weeks: n, stage: stageOf(career) };
}
// The testing tool's jump (design §14.3, Try everything only): play the career forward with the diligent policy until
// it reaches the stage. A student who is not at the academy yet is enrolled first (the opening moments play too).
export function jumpTo(career, stage, { maxWeeks = 400 } = {}) {
  if (!career || career.retired) return { ok: false, message: 'There is no career to move on.' };
  if (stage === 'retired') { const r = until(career, 'pro', { maxWeeks }); CA.retire(career, 'choice'); return { ok: true, ...r, stage: 'retired' }; }
  const r = until(career, stage, { maxWeeks });
  return { ok: r.reached, message: r.reached ? null : `Stopped after ${r.weeks} weeks at the ${r.stage} stage.`, ...r };
}
export function weeks(career, n, policy = 'diligent') { const log = []; for (let i = 0; i < n && !career.retired; i++) log.push(week(career, policy)); return log; }
export const _test = { resultFor, winChance, Ci };

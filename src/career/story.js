// Career story moments (design 2026-12-12 §8, §13). A story moment is never a dialog box: it is a scene the UI
// stages in 3D (talk, meeting, visit, letter, phone, montage, session, ceremony, press, paper, live auction).
// This module holds the queue, the catalogue (moments are data, registered from ./story/*.js), and playing a
// moment: its choices have effects the player meets later (money, flags, relationship causes, the coach's
// readiness, the hidden draw, opening a system, follow-up moments).
//
// A moment: {
//   id, stage?, hook? ('week' | 'match' | 'day' | 'unlock' | 'start'), when?(career, facts, ctx), order? (lower first),
//   once (default true) | repeat: weeks of cooldown, block (default true: the Career screen plays it before
//   anything else; phone messages are false), scene, set, cast: [roles], title?, kicker?,
//   lines: [[who, text | [variants] | (t) => text], ...], choices: [{ id, label, when?, then?: lines, fx?, run? }],
//   extra?(career, ctx) (payload for the scene: visit stops, form fields, a meeting's board, a shop),
//   opens?: system id (played -> the system opens), next?: [ids] (queued after any choice), auto?(career, ctx),
//   prep?(career, ctx) (when queued: bring in the people the scene needs, career.cast),
//   after? (true: it can happen after retirement too; stage 'retired' moments always can)
// }
// fx: { money, flag: 'name' | ['name'], unflag, readiness, draw, mood, rel: { who: role, cause } }.
// Pure: no DOM, no clock, no Math.random (variants come from rngFor on the career's seed).
import { rngFor, hash32 } from './world.js';
import { staged, stageAtLeast } from './stages.js';

const CAT = new Map();
export function register(list) { for (const m of list) CAT.set(m.id, { once: true, block: true, order: 50, ...m }); }
export const momentDef = (id) => CAT.get(id) || null;
export const catalogue = () => [...CAT.values()];
// a moment of the life after playing (retirement, the academy, a club you own): m.after, or stage 'retired'
export const afterPlaying = (m) => !!m && (m.stage === 'retired' || !!m.after);
// retiring: what was waiting for the player who played goes
export function dropPlayingMoments(career) { if (career.moments) career.moments.q = career.moments.q.filter((x) => afterPlaying(CAT.get(x.id))); }

export function freshStory() {
  return { on: true, q: [], seen: {}, cool: {}, flags: {}, log: [], phone: [], n: 0 };
}

// ---------------------------------------------------------------- the queue
// Queue a moment (once only, or after its cooldown). Returns true when it is (or already was) waiting.
export function queue(career, id, ctx = {}) {
  const S = career.moments, m = CAT.get(id);
  if (!S?.on || !m) return false;
  if (career.retired && !afterPlaying(m)) return false;
  if (S.q.some((x) => x.id === id)) return true;
  if (!m.repeat && S.seen[id] !== undefined) return false;
  if (m.repeat && m.repeat !== 'any' && S.cool[id] !== undefined && career.week - S.cool[id] < m.repeat) return false;
  if (m.prep) { try { m.prep(career, ctx); } catch { /* a moment's people are optional */ } }
  S.q.push({ id, ctx, week: career.week, n: ++S.n });
  S.q.sort((a, b) => (CAT.get(a.id)?.order ?? 50) - (CAT.get(b.id)?.order ?? 50) || a.n - b.n);
  return true;
}
export const unqueue = (career, id) => { if (career.moments) career.moments.q = career.moments.q.filter((x) => x.id !== id); };
export const flag = (career, name) => !!career.moments?.flags?.[name];
export const seen = (career, id) => career.moments?.seen?.[id] !== undefined;

// Check every moment on a hook ('week' at the start of each week, 'match' after a match, 'day' after a day,
// 'unlock' when a system is waiting for its moment). facts: what index.js knows right now.
export function check(career, hook, facts = {}) {
  if (!staged(career)) return [];
  const out = [];
  for (const m of CAT.values()) {
    if (m.hook !== hook || !m.when) continue;
    if (m.stage && !stageAtLeast(career, m.stage)) continue;
    if (m.until && stageAtLeast(career, m.until)) continue;
    if (career.retired && !afterPlaying(m)) continue; // after retirement: only the life after playing
    if (!m.repeat && career.moments.seen[m.id] !== undefined) continue;
    let ok = false;
    try { ok = !!m.when(career, facts); } catch { ok = false; }
    if (ok && queue(career, m.id, m.ctx ? m.ctx(career, facts) : {})) out.push(m.id);
  }
  return out;
}

// The moment the Career screen plays next (a blocking one), and phone messages waiting.
export function nextMoment(career) {
  const q = career.moments?.q || [];
  const x = q.find((e) => CAT.get(e.id)?.block !== false);
  return x ? x.id : null;
}
export const phoneWaiting = (career) => (career.moments?.q || []).filter((e) => CAT.get(e.id)?.block === false).map((e) => e.id);

// ---------------------------------------------------------------- text
// t: the names a line can use. cast: role -> person, resolved by the career's cast table (student.js and later
// stage modules fill career.cast).
function names(career, ctx) {
  const first = (n) => String(n || '').split(' ')[0];
  const t = { me: career.me.name, first: first(career.me.name), ctx, career };
  for (const [role, id] of Object.entries(career.cast || {})) {
    const p = personById(career, id);
    if (p) { t[role] = p.name; t[`${role}First`] = first(p.name); }
  }
  return t;
}
export function personById(career, id) {
  if (!id) return null;
  if (id === 'me') return { id: 'me', name: career.me.name, look: career.me.look, gender: career.me.gender };
  return career.world.players[id] || career.world.people[id] || null;
}
function pickText(career, id, i, text, t) {
  if (typeof text === 'function') return String(text(t) ?? '');
  if (Array.isArray(text)) { const r = rngFor(career.seed, 'line', id, i, career.week); return pickText(career, id, i, text[Math.floor(r() * text.length) % text.length], t); }
  return String(text ?? '');
}

// ---------------------------------------------------------------- view and play
// What the scene shows: who is there, what they say, what you can answer. No hidden number is in here.
export function view(career, id, lookOf) {
  const m = CAT.get(id);
  const e = career.moments?.q.find((x) => x.id === id);
  if (!m) return null;
  const ctx = e?.ctx || {};
  const t = names(career, ctx);
  const cast = (m.cast || []).map((role) => {
    const pid = role === 'me' ? 'me' : career.cast?.[role];
    const p = personById(career, pid);
    return p ? { role, id: pid, name: p.name, gender: p.gender, look: pid === 'me' ? career.me.look : lookOf ? lookOf(p) : p.look || null } : null;
  }).filter(Boolean);
  const lines = (m.lines || []).map(([who, text], i) => ({ who, text: pickText(career, id, i, text, t) })).filter((l) => l.text);
  const choices = (m.choices || []).filter((c) => !c.when || c.when(career, ctx)).map((c) => ({
    id: c.id, label: pickText(career, id, `c${c.id}`, c.label, t), hint: c.hint ? pickText(career, id, `h${c.id}`, c.hint, t) : null,
    then: (c.then || []).map(([who, text], i) => ({ who, text: pickText(career, id, `t${c.id}${i}`, text, t) })).filter((l) => l.text),
    data: !!c.data, mini: c.mini || null, tone: toneOf(c),
  }));
  return {
    id, scene: m.scene, set: m.set || null, title: m.title ? pickText(career, id, 'title', m.title, t) : null, kicker: m.kicker ? pickText(career, id, 'kicker', m.kicker, t) : null,
    cast, lines, choices, extra: m.extra ? m.extra(career, ctx) : null, block: m.block !== false,
  };
}

// How the other person takes an answer (the scene shows it as a pose): from the answer's relationship causes.
const COLD = new Set(['cold-words', 'gloated', 'pushed-back', 'let-down', 'stood-up-to', 'unreliable', 'ignored-advice', 'banter-fire']);
function toneOf(c) {
  const rel = [].concat(c.fx?.rel || []);
  if (!rel.length) return null;
  return rel.some((r) => COLD.has(r.cause)) ? (rel.every((r) => COLD.has(r.cause)) ? 'cold' : 'mixed') : 'warm';
}

// Play a moment with a choice. data: what a scene sends with the choice (the academy picked, the form, a cart).
// api: the world's hands, from index.js (earn, spend, openNow, message, rel, readiness).
export function play(career, id, choiceId, data, api) {
  const m = CAT.get(id);
  const S = career.moments;
  if (!m || !S) return { ok: false, reason: 'unknown', message: 'That moment is not waiting.' };
  const e = S.q.find((x) => x.id === id);
  if (!e) return { ok: false, reason: 'stale', message: 'That moment is not waiting.' };
  const choices = (m.choices || []).filter((c) => !c.when || c.when(career, e.ctx || {}));
  const c = choices.find((x) => x.id === choiceId) || (choices.length ? null : { id: 'done' });
  if (!c) return { ok: false, reason: 'choice', message: 'That is not one of the answers.' };
  // a choice's own work first: it may refuse (not enough money, a missing field)
  let res = { ok: true };
  if (c.run) {
    res = c.run(career, e.ctx || {}, data || {}, api) || { ok: true };
    if (res.ok === false) return res;
  }
  applyFx(career, c.fx, api);
  S.q = S.q.filter((x) => x !== e);
  S.seen[id] = career.week;
  if (m.repeat) S.cool[id] = career.week;
  S.log.push({ id, choice: c.id, week: career.week });
  if (S.log.length > 120) S.log.splice(0, S.log.length - 120);
  if (m.opens && api?.openNow) api.openNow(m.opens);
  for (const n of [...(m.next || []), ...(c.next || []), ...(res.next || [])]) queue(career, n, res.ctx || e.ctx || {});
  return { ok: true, id, choice: c.id, ...res };
}

export function applyFx(career, fx, api) {
  if (!fx) return;
  const S = career.moments;
  if (fx.money > 0) api?.earn?.(fx.money, fx.label || 'Story');
  if (fx.money < 0) api?.spendUpTo?.(-fx.money, fx.label || 'Story');
  for (const f of [].concat(fx.flag || [])) S.flags[typeof f === 'function' ? f(career) : f] = career.week;
  for (const f of [].concat(fx.unflag || [])) delete S.flags[f];
  if (fx.readiness && career.student) career.student.readiness = Math.max(0, (career.student.readiness || 0) + fx.readiness);
  if (fx.draw) career.me.draw = Math.max(0, (career.me.draw || 0) + fx.draw);
  if (fx.mood) api?.mood?.(fx.mood);
  for (const r of [].concat(fx.rel || [])) api?.rel?.(r.who, r.cause, r.weight || 1);
}

// The headless simulation answers moments with a policy (design §14.2). policy(momentDef, choices, career)
// returns a choice id (default: the first choice); a moment's auto() gives the data a scene would send.
export function autoPlay(career, api, policy = null, max = 40) {
  const played = [];
  for (let i = 0; i < max; i++) {
    const e = career.moments?.q[0];
    if (!e) break;
    const m = CAT.get(e.id);
    const choices = (m.choices || []).filter((c) => !c.when || c.when(career, e.ctx || {}));
    let choice = choices.length ? (policy ? policy(m, choices, career) : null) || choices[0].id : 'done';
    const data = m.auto ? m.auto(career, e.ctx || {}, choice) : {};
    if (data && data.choice) choice = data.choice;
    let r = play(career, e.id, choice, data, api);
    if (!r.ok) {
      // a refused answer (money): fall back to the other answers in order
      for (const c of choices) { if (c.id === choice) continue; r = play(career, e.id, c.id, m.auto ? m.auto(career, e.ctx || {}, c.id) : {}, api); if (r.ok) break; }
      if (!r.ok) { unqueue(career, e.id); career.moments.seen[e.id] = career.week; }
    }
    played.push(e.id);
  }
  return played;
}

export const storyHash = (career) => hash32(JSON.stringify(career.moments?.seen || {}), career.moments?.log?.length || 0);

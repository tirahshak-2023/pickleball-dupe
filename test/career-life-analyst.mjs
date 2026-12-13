// Career life, analyst: reports only from recorded data, with sample size
// and confidence on every line; confidence grows with matches; the weak side
// and heights found match the hidden traits that made the data; inferred
// niggles from movement and medical timeouts (a physio sharing data sharpens
// the read); a change of style makes old data count less; game plans and
// timeout notes. Measured numbers only.
import assert from 'node:assert/strict';
import * as A from '../src/career/analyst.js';
import { seededRandom } from '../src/constants.js';

const rng = (s) => seededRandom(s);
const KINDS = A.ANALYST.KINDS;
const MIX = [0.08, 0.08, 0.2, 0.12, 0.22, 0.04, 0.04, 0.14, 0.04, 0.04];
const NORMAL = { bhErr: 1, fhErr: 1, lowErr: 1, highErr: 1, lobDefense: 1, pace: 1, stamina: 1, nerves: 1 };

// A recorded match (§3.2 record with a stored §3.2 summary) for player 'opp'
// whose errors and rallies follow the given traits.
function match(R, t, { week = 0, side = 'near', shots = 300, minutes = 50, move = 1, mph = 38, medical = 0, style = null, injuries = [] } = {}) {
  const s = {
    points: 0, pointsWon: 0, rallies: 0, shots: 0, winners: 0, errors: 0, faults: 0, aces: 0, serveFaults: 0,
    byKind: Object.fromEntries(KINDS.map((k) => [k, { n: 0, won: 0, err: 0 }])), byHand: { fh: { n: 0, err: 0 }, bh: { n: 0, err: 0 } },
    byHeight: { low: { n: 0, err: 0 }, mid: { n: 0, err: 0 }, high: { n: 0, err: 0 } }, thirdShotDrops: { n: 0, good: 0 },
    longestRally: 0, avgRally: 0, fastestMph: mph + (R() - 0.5) * 2, specials: { erne: 0, atp: 0, dive: 0, tweener: 0 }, ballsLeft: 0, kitchenSecs: 0,
    pointsByEnd: { a: { won: 0, played: 0 }, b: { won: 0, played: 0 } },
    effort: { sprints: Math.round(70 * move * minutes / 60), longSprints: Math.round(6 * move * minutes / 60), reversals: Math.round(20 * move * minutes / 60), lunges: Math.round(18 * move * minutes / 60), dives: 0, hardStops: Math.round(35 * move * minutes / 60), metres: 2000, highSpeedMetres: 200 },
  };
  for (let i = 0; i < shots; i++) {
    const hand = R() < 0.5 ? 'bh' : 'fh';
    const u = R();
    const height = u < 0.35 ? 'low' : u < 0.8 ? 'mid' : 'high';
    let x = R();
    let k = 0;
    while (x > MIX[k] && k < KINDS.length - 1) { x -= MIX[k]; k++; }
    const p = 0.08 * (hand === 'bh' ? t.bhErr : t.fhErr) * (height === 'low' ? t.lowErr : height === 'high' ? t.highErr : 1);
    s.shots++; s.byHand[hand].n++; s.byHeight[height].n++; s.byKind[KINDS[k]].n++;
    if (R() < p) { s.byHand[hand].err++; s.byHeight[height].err++; s.byKind[KINDS[k]].err++; s.errors++; }
  }
  const other = side === 'near' ? 'far' : 'near';
  const rallies = [];
  for (let i = 0; i < 110; i++) {
    const len = 1 + Math.floor(-Math.log(1 - R() * 0.999) * 6);
    const pw = 0.5 - (len >= 9 ? 0.2 * (t.lobDefense - 1) : 0) - (i > 73 ? 0.4 * (1 - t.stamina) : 0);
    rallies.push({ game: 0, server: 'near', winner: R() < pw ? side : other, reason: 'out', kind: 'drive', shots: len, secs: 5 + len * 1.5, startEnd: 'a' });
  }
  const timeouts = Array.from({ length: medical }, () => ({ game: 1, side, kind: 'medical', at: {} }));
  const sides = { near: [{ id: side === 'near' ? 'opp' : 'x', name: 'P' }], far: [{ id: side === 'far' ? 'opp' : 'x', name: 'Q' }] };
  const summary = { [side]: s, [other]: s, players: { [side]: [s], [other]: [s] } };
  return { v: 1, sides, summary, rallies, timeouts, injuries, minutes, week, meta: style ? { week, styles: { [side]: [style] } } : { week } };
}
const series = (seed, t, n, opts = {}) => { const R = rng(seed); return Array.from({ length: n }, (_, i) => match(R, t, { week: i, ...opts })); };

// every line has a sample size and a confidence; no data, no claim
{
  const rep = A.scout(series(1, { ...NORMAL, bhErr: 1.4 }, 6), { id: 'opp' }, rng(1));
  assert.ok(rep.lines.length > 0);
  for (const l of rep.lines) assert.ok(Number.isInteger(l.n) && l.confidence >= 0 && l.confidence <= 1 && ['low', 'medium', 'high'].includes(l.level) && l.text, `line ${l.key}`);
  const none = A.scout([], { id: 'opp' }, rng(1));
  assert.ok(none.noData && none.lines.length === 1 && none.lines[0].confidence === 0 && none.lines[0].n === 0, 'no data, no claim');
  assert.deepEqual(A.gamePlanFrom(none), { targetSide: null, low: 0, corners: 0, lobs: 0, slices: 0, body: 0 });
  const other = A.scout(series(2, NORMAL, 4), { id: 'someone-else' }, rng(1));
  assert.equal(other.matches, 0, 'only the scouted player\'s own data counts');
  assert.deepEqual(A.scout(series(1, NORMAL, 5), { id: 'opp' }, rng(4)), A.scout(series(1, NORMAL, 5), { id: 'opp' }, rng(4)), 'deterministic');
}

// confidence grows with sample size; the weak side matches the traits
{
  const counts = [1, 2, 4, 8, 16];
  const rows = [];
  for (const n of counts) {
    let conf = 0;
    let right = 0;
    const trials = 40;
    for (let s = 1; s <= trials; s++) {
      const rep = A.scout(series(s * 31 + n, { ...NORMAL, bhErr: 1.4 }, n), { id: 'opp' }, rng(s));
      if (rep.side.weaker === 'bh') { right++; conf += rep.side.confidence; }
    }
    rows.push({ n, conf: conf / trials, right: right / trials });
  }
  console.log(`backhand weakness (bhErr 1.4), 40 players per row: ${rows.map((r) => `${r.n} matches -> found ${(100 * r.right).toFixed(0)}%, mean confidence ${r.conf.toFixed(2)}`).join('; ')}`);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].conf > rows[i - 1].conf, 'more matches, more confidence');
  assert.ok(rows[0].conf < 0.5 && rows[rows.length - 1].right >= 0.9, 'one match says little; sixteen are clear');
  const fh = A.scout(series(5, { ...NORMAL, fhErr: 1.45 }, 12), { id: 'opp' }, rng(1));
  assert.equal(fh.side.weaker, 'fh', 'a forehand weakness is read as one');
  const low = A.scout(series(6, { ...NORMAL, lowErr: 1.45 }, 12), { id: 'opp' }, rng(1));
  const high = A.scout(series(7, { ...NORMAL, highErr: 1.5 }, 12), { id: 'opp' }, rng(1));
  assert.deepEqual(low.heights.weak.map((h) => h.height), ['low'], 'weak on low balls');
  assert.deepEqual(high.heights.weak.map((h) => h.height), ['high'], 'weak on high balls');
  const even = A.scout(series(8, NORMAL, 12), { id: 'opp' }, rng(1));
  assert.equal(even.side.weaker, null, 'no weakness, no claim of one');
  const run = A.scout(series(9, { ...NORMAL, lobDefense: 1.5, stamina: 0.75 }, 10), { id: 'opp' }, rng(1));
  assert.equal(run.run.verdict, 'struggles', 'struggles when run between extremes');
  assert.equal(run.tiring.verdict, 'fades', 'tires as matches go on');
  console.log(`run and tiring (lobDefense 1.5, stamina 0.75, 10 matches): ${run.run.verdict} (${run.run.confidence}), ${run.tiring.verdict} (${run.tiring.confidence})`);
}

// inferred niggles: from the data only; a physio sharing data sharpens the read
{
  const R = rng(12);
  const recs = Array.from({ length: 8 }, (_, i) => match(R, NORMAL, { week: i, move: i >= 6 ? 0.7 : 1, medical: i === 7 ? 1 : 0 }));
  const rep = A.scout(recs, { id: 'opp' }, rng(1));
  const shared = A.scout(recs, { id: 'opp', physio: 0.8 }, rng(1));
  const inj = rep.injuries.find((l) => l.source === 'inferred');
  const injP = shared.injuries.find((l) => l.source === 'inferred');
  console.log(`inferred injury: "${inj.text}" ${inj.confidence}; with the physio sharing data: "${injP.text}" ${injP.confidence}`);
  assert.equal(inj.group, 'leg');
  assert.ok(inj.basis.includes('movement') && inj.basis.includes('medical timeout'));
  assert.ok(injP.confidence > inj.confidence && injP.region !== null, 'a physio and an analyst together read it better');
  const quiet = Array.from({ length: 8 }, (_, i) => match(rng(40 + i), NORMAL, { week: i, injuries: i === 7 ? [{ side: 'near', player: 0, region: 'calf', grade: 'niggle' }] : [] }));
  assert.equal(A.scout(quiet, { id: 'opp' }, rng(1)).injuries.length, 0, 'a niggle that does not show in the data is never claimed');
  const pub = A.scout(quiet, { id: 'opp', injuries: [{ region: 'knee', grade: 'moderate', week: 6, source: 'forfeit' }] }, rng(1));
  assert.ok(pub.injuries.some((l) => l.source === 'public' && l.confidence === 1), 'the public record is known to all');
  assert.ok(A.gamePlanFrom(rep).corners > 0, 'a suspected leg problem: run them corner to corner');
}

// a change of style makes old data less reliable
{
  const R = rng(14);
  const recs = Array.from({ length: 10 }, (_, i) => match(R, { ...NORMAL, bhErr: 1.4 }, { week: i, style: i < 7 ? 'banger' : 'dinker' }));
  const changed = A.scout(recs, { id: 'opp' }, rng(1));
  const plain = A.scout(recs.map((r) => ({ ...r, meta: { week: r.week } })), { id: 'opp' }, rng(1));
  console.log(`style change after 7 of 10 matches: effective matches ${changed.effectiveMatches} vs ${plain.effectiveMatches}, reliability ${changed.reliability}, backhand confidence ${changed.side.confidence} vs ${plain.side.confidence}`);
  assert.ok(changed.styleChanged && changed.reliability < 1 && changed.effectiveMatches < plain.effectiveMatches);
  assert.ok(changed.side.confidence < plain.side.confidence);
  const byWeek = A.scout(recs.map((r) => ({ ...r, meta: { week: r.week } })), { id: 'opp', styleChangedWeek: 7 }, rng(1));
  assert.ok(byWeek.styleChanged && byWeek.effectiveMatches < plain.effectiveMatches, 'or when the public record says so');
}

// the game plan, both ways, and a weak analyst
{
  const recs = series(16, { ...NORMAL, bhErr: 1.45, lowErr: 1.4, lobDefense: 1.5 }, 12);
  const plan = A.gamePlanFrom(A.scout(recs, { id: 'opp' }, rng(1)));
  console.log(`game plan: ${JSON.stringify(plan)}`);
  assert.deepEqual(Object.keys(plan).sort(), ['body', 'corners', 'lobs', 'low', 'slices', 'targetSide']);
  assert.equal(plan.targetSide, 'bh');
  assert.ok(plan.low > 0 && plan.corners > 0);
  for (const k of ['low', 'corners', 'lobs', 'slices', 'body']) assert.ok(plan[k] >= 0 && plan[k] <= 1);
  assert.ok(A.explainPlan(A.scout(recs, { id: 'opp' }, rng(1))).some((t) => /backhand/.test(t)));
  // the opponent's analyst reads you (you on the far side here)
  const mine = series(17, { ...NORMAL, fhErr: 1.45 }, 12, { side: 'far' });
  assert.equal(A.gamePlanFrom(A.scout(mine, { id: 'opp' }, rng(1))).targetSide, 'fh', 'works both ways');
  // a weak analyst misses some of what the data shows, and never invents
  const full = A.scout(recs, { id: 'opp' }, rng(3));
  let missed = 0;
  for (let s = 1; s <= 30; s++) {
    const weak = A.scout(recs, { id: 'opp', analyst: 0.2 }, rng(s));
    for (const l of weak.lines) assert.ok(full.lines.some((f) => f.key === l.key), 'nothing that is not in the data');
    missed += full.lines.length - weak.lines.length;
  }
  console.log(`a weak analyst (skill 0.2) missed ${(missed / 30).toFixed(2)} of ${full.lines.length} lines on average`);
  assert.ok(missed > 0);
}

// timeout notes: from the match so far, and from a report
{
  const R = rng(19);
  const them = match(R, { ...NORMAL, bhErr: 1.8 }, { shots: 120 }).summary.near;
  const us = match(R, NORMAL, { shots: 120 }).summary.near;
  const live = { summary: { near: us, far: them }, rallies: [], timeouts: [{ side: 'far', kind: 'medical' }] };
  const notes = A.timeoutNotes(live, 'near');
  console.log(`timeout notes: ${notes.map((n) => `${n.text} (${n.n}, ${n.confidence})`).join(' | ')}`);
  assert.ok(notes.length > 0 && notes.length <= A.ANALYST.LIVE_MAX);
  assert.ok(notes.some((n) => n.about === 'opponent' && /backhand|physio/.test(n.text)));
  for (const n of notes) assert.ok(Number.isInteger(n.n) && n.confidence >= 0 && n.confidence <= 1);
  assert.deepEqual(A.timeoutNotes({ rallies: [] }, 'near'), [], 'no summaries, no notes');
  assert.ok(A.livePlan(live, 'near').targetSide === 'bh' || A.livePlan(live, 'near').corners > 0, 'a bot can adjust at a timeout');
  const fromReport = A.timeoutNotes(A.scout(series(20, { ...NORMAL, bhErr: 1.5 }, 10), { id: 'opp' }, rng(1)));
  assert.ok(fromReport.length > 0 && fromReport.every((n) => n.confidence >= A.ANALYST.MEDIUM), 'or the report\'s strongest lines');
}

// the Career world's own synthetic records (src/career/sim.js), when present
{
  let sim = null;
  try { sim = await import('../src/career/sim.js'); } catch { sim = null; }
  if (sim && typeof sim.simMatch === 'function') {
    const me = (i) => ({ id: 'scouted', name: 'Scouted', level: 5, style: 'allround', traits: { ...NORMAL, bhErr: 1.5 }, form: 0, fatigue: 0, injuries: [], age: 27 });
    const recs = [];
    for (let i = 0; i < 10; i++) {
      const r = sim.simMatch({ seed: 900 + i, a: [me(i)], b: [{ id: `o${i}`, name: 'Opp', level: 5, style: 'allround', traits: NORMAL, form: 0, fatigue: 0, injuries: [], age: 27 }], full: true, meta: { week: i } });
      if (r.record) recs.push(r.record);
    }
    const rep = A.scout(recs, { id: 'scouted' }, rng(1));
    console.log(`Career world sim records: ${rep.matches} matches, ${rep.shots} shots, weaker side ${rep.side.weaker} (${rep.side.confidence})`);
    assert.equal(rep.side.weaker, 'bh', 'scouting the world\'s own records finds the hidden trait');
  } else {
    console.log('Career world sim.js not available: skipped the cross-check');
  }
}

console.log('career-life analyst tests passed.');

// Career analyst: scouting reports and game plans built only from recorded
// match data (architecture §3.2 records and summaries) and the public
// injury record. No data, no claim: every line carries its sample size and a
// confidence, fewer or older matches mean lower confidence, matches before a
// change of style count for less, and a physio sharing data with the analyst
// sharpens the injury read. Hidden injuries are never read from the record's
// injury list: a played-through niggle can only be inferred from what the
// data shows (less movement, less pace, fading, medical timeouts, a forfeit).
// Works both ways: your analyst on an opponent, an opponent's analyst on you.
import { seededRandom } from '../constants.js';

export const ANALYST = {
  MIN_N: 12, // fewest shots behind a shot-type line
  MATCH_SCALE: 2.5, // matches over which confidence from breadth of data builds
  RECENCY: 0.85, // weight kept per step back in time (the newest match counts 1)
  STYLE_DISCOUNT: 0.35, // weight of matches played before a change of style
  SHOW_MIN: 0.2, // confidence a weakness needs to be reported as one
  HIGH: 0.75, // confidence called high ...
  MEDIUM: 0.45, // ... and medium (below: low)
  LONG_RALLY: 9, // shots in a long rally (made to run)
  SHORT_RALLY: 4, // shots in a short rally
  MIN_RALLIES: 20, // rallies needed for the long-rally and fading reads
  RECENT_N: 2, // newest matches compared with the rest for the injury read
  BASELINE_MIN: 3, // older matches needed for that comparison
  MOVE_DROP: 0.15, // drop in movement per minute that suggests a leg problem
  POWER_DROP_MPH: 3, // drop in top pace (mph) that suggests an arm problem
  FADE_DROP: 0.08, // extra late-match drop in points won that suggests a problem
  MEDICAL_BASE: 0.55, // confidence of an injury read from one medical timeout ...
  MEDICAL_EXTRA: 0.15, // ... plus this for each further one ...
  MEDICAL_MAX: 0.9, // ... up to this
  FORFEIT_CONF: 0.7, // confidence from a recent forfeit
  PHYSIO_SHARE: 0.4, // injury-read confidence gained when a physio shares data (x skill)
  PHYSIO_DETAIL: 0.5, // physio skill from which the read names a body part
  QUALITY_FLOOR: 0.75, // a weak analyst's confidence scale (a perfect one: 1)
  PLAN_MIN: 0.35, // confidence a finding needs before it shapes a game plan
  LIVE_MIN_N: 6, // shots per side before a timeout note about a hand
  LIVE_MAX: 3, // notes in a timeout
  KINDS: ['serve', 'return', 'drive', 'drop', 'dink', 'lob', 'smash', 'volley', 'reset', 'block'],
};

const KIND_WORDS = { serve: 'serves', return: 'returns', drive: 'drives', drop: 'drops', dink: 'dinks', lob: 'lobs', smash: 'overheads', volley: 'volleys', reset: 'resets', block: 'blocks' };

const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const r2 = (x) => Math.round(x * 100) / 100;
const pct = (x) => Math.round(x * 100);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mean = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : 0);
function std(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((t, x) => t + (x - m) * (x - m), 0) / (a.length - 1));
}

// Normal distribution (Abramowitz-Stegun 7.1.26, error below 2e-7).
function erf(x) {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
const phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));
// How sure a gap is real (two-sided): 0 = no idea, near 1 = certain. With m
// comparisons at once (ten shot types), chance alone finds gaps, so the
// doubt is multiplied by m (a Bonferroni correction).
const sure = (z, m = 1) => Math.max(0, 1 - (1 - (2 * phi(Math.abs(z)) - 1)) * m);
// z of a difference between two error rates (e1 of n1 against e2 of n2).
function propZ(e1, n1, e2, n2) {
  if (n1 <= 0 || n2 <= 0) return 0;
  const p = (e1 + e2) / (n1 + n2);
  const se = Math.sqrt(Math.max(1e-9, p * (1 - p) * (1 / n1 + 1 / n2)));
  return (e1 / n1 - e2 / n2) / se;
}
export const levelOf = (c) => (c >= ANALYST.HIGH ? 'high' : c >= ANALYST.MEDIUM ? 'medium' : 'low');
const line = (key, text, n, confidence, extra = {}) => ({ key, text, n: Math.round(n), confidence: r2(clamp(confidence, 0, 1)), level: levelOf(confidence), ...extra });

// ---------------------------------------------------------------- samples
// A §3.2 summary for one player of a record: a stored one (synthetic
// records), or the summarize function passed in (real records).
function summaryFor(rec, side, idx, summarize) {
  if (rec.summary) {
    const players = rec.summary.players?.[side];
    if (players && players[idx]) return players[idx];
    if ((rec.sides?.[side] || []).length <= 1) return rec.summary[side] || null;
    return null;
  }
  return typeof summarize === 'function' ? summarize(rec, side, idx) : null;
}

const minutesOf = (rec) => (Number.isFinite(rec.minutes) ? rec.minutes
  : (rec.rallies || []).reduce((t, r) => t + (r.secs || 0) + 22, 0) / 60);

// Turns records into the analyst's samples for one player, oldest first.
// records: §3.2 records (or { record, side, player, summary, style, week }).
export function samplesFrom(records = [], playerId = null, summarize = null) {
  const out = [];
  (records || []).forEach((item, order) => {
    if (!item) return;
    // a wrapper { record, side, player, summary, style, week } or a raw record
    const wrap = item.record ? item : {};
    const rec = item.record || item;
    let side = wrap.side || null;
    let idx = Number.isInteger(wrap.player) ? wrap.player : null;
    if (!side) {
      for (const s of ['near', 'far']) {
        const i = (rec.sides?.[s] || []).findIndex((p) => p && p.id === playerId);
        if (i >= 0) { side = s; idx = i; break; }
      }
    }
    if (!side) return;
    if (idx === null) idx = 0;
    const summary = wrap.summary || summaryFor(rec, side, idx, summarize);
    if (!summary) return;
    out.push({
      order, summary, side, idx, doubles: !!rec.doubles,
      rallies: Array.isArray(rec.rallies) ? rec.rallies : [],
      medical: (rec.timeouts || []).filter((t) => t && t.kind === 'medical' && t.side === side).length,
      forfeit: rec.forfeit === side,
      minutes: Math.max(1, minutesOf(rec)),
      week: Number.isFinite(wrap.week) ? wrap.week : Number.isFinite(rec.week) ? rec.week : Number.isFinite(rec.meta?.week) ? rec.meta.week : null,
      style: wrap.style || rec.meta?.styles?.[side]?.[idx] || null,
    });
  });
  // oldest first: by week when known, else as given
  return out.sort((a, b) => (a.week !== null && b.week !== null && a.week !== b.week ? a.week - b.week : a.order - b.order));
}

function weigh(samples, publicInfo) {
  const n = samples.length;
  const latest = samples[n - 1]?.style || null;
  const changeWeek = Number.isFinite(publicInfo.styleChangedWeek) ? publicInfo.styleChangedWeek : null;
  return samples.map((s, i) => {
    const base = Math.pow(ANALYST.RECENCY, n - 1 - i);
    const changed = (changeWeek !== null && s.week !== null && s.week < changeWeek) || (!!latest && !!s.style && s.style !== latest);
    return { ...s, base, w: base * (changed ? ANALYST.STYLE_DISCOUNT : 1), changed };
  });
}

// ---------------------------------------------------------------- the report
// scout(records, publicInfo, rng, opts): publicInfo: { id, name, injuries:
// [{ region, grade, week, source }] (the public record), styleChangedWeek,
// analyst (skill 0..1), physio (skill 0..1 of a physio sharing data) }.
// opts: { summarize (for real records without stored summaries), quality,
// physio }. Returns the report (every line has n and confidence).
export function scout(records = [], publicInfo = {}, rng = null, opts = {}) {
  const R = toRng(rng);
  const info = publicInfo || {};
  const quality = clamp(Number.isFinite(opts.quality) ? opts.quality : Number.isFinite(info.analyst) ? info.analyst : 1, 0, 1);
  const physio = clamp(Number.isFinite(opts.physio) ? opts.physio : Number.isFinite(info.physio) ? info.physio : 0, 0, 1);
  const qual = ANALYST.QUALITY_FLOOR + (1 - ANALYST.QUALITY_FLOOR) * quality;
  const samples = weigh(samplesFrom(records, info.id ?? null, opts.summarize || info.summarize || null), info);
  const report = {
    v: 1, playerId: info.id ?? null, name: info.name || null, matches: samples.length, effectiveMatches: 0, shots: 0, rallies: 0,
    styleChanged: samples.some((s) => s.changed), reliability: 1, quality: r2(quality),
    side: { weaker: null, confidence: 0, level: 'low', n: 0, fh: null, bh: null }, heights: { weak: [] }, kinds: [], run: null, tiring: null,
    injuries: [], lines: [], noData: samples.length === 0,
  };
  // the public record is not match data, but it is known to everyone
  for (const inj of info.injuries || []) {
    const text = `Public record: ${inj.grade} ${inj.region} injury${Number.isFinite(inj.week) ? ` (week ${inj.week})` : ''}.`;
    const l = line('injury', text, 1, 1, { region: inj.region, group: groupOf(inj.region), grade: inj.grade, source: 'public', basis: [inj.source || 'public'] });
    report.injuries.push(l);
  }
  if (!samples.length) {
    report.lines.push(line('none', 'No recorded matches: nothing to say yet.', 0, 0));
    report.lines.push(...report.injuries);
    return report;
  }
  const wsum = samples.reduce((t, s) => t + s.w, 0);
  const bsum = samples.reduce((t, s) => t + s.base, 0);
  report.effectiveMatches = r2(wsum);
  report.reliability = r2(wsum / bsum);
  const breadth = 1 - Math.exp(-wsum / ANALYST.MATCH_SCALE);
  const conf = (z, m = 1) => sure(z, m) * breadth * qual;
  // weighted sums
  const W = (get) => samples.reduce((t, s) => t + s.w * (get(s.summary) || 0), 0);
  const RAW = (get) => samples.reduce((t, s) => t + (get(s.summary) || 0), 0);
  report.shots = RAW((s) => s.shots);
  report.rallies = samples.reduce((t, s) => t + s.rallies.length, 0);
  const found = [];

  // weaker side
  const fh = { n: W((s) => s.byHand?.fh?.n), e: W((s) => s.byHand?.fh?.err) };
  const bh = { n: W((s) => s.byHand?.bh?.n), e: W((s) => s.byHand?.bh?.err) };
  const nHands = RAW((s) => (s.byHand?.fh?.n || 0) + (s.byHand?.bh?.n || 0));
  if (fh.n > 0 && bh.n > 0) {
    const z = propZ(bh.e, bh.n, fh.e, fh.n);
    const c = conf(z);
    const weaker = z > 0 ? 'bh' : 'fh';
    report.side = { weaker: c >= ANALYST.SHOW_MIN ? weaker : null, confidence: r2(c), level: levelOf(c), n: nHands, fh: { rate: r2(fh.e / fh.n) }, bh: { rate: r2(bh.e / bh.n) } };
    if (c >= ANALYST.SHOW_MIN) {
      const w = weaker === 'bh' ? 'Backhand' : 'Forehand';
      found.push(line('side', `${w} is the weaker side: ${pct(bh.e / bh.n)}% of backhands and ${pct(fh.e / fh.n)}% of forehands end in an error.`, nHands, c, { side: weaker }));
    } else {
      found.push(line('side', 'No clear weaker side yet: forehand and backhand errors are close.', nHands, breadth * qual * (1 - sure(z)) * Math.min(1, nHands / 400), { side: null }));
    }
  }

  // weaker heights
  const H = {};
  for (const h of ['low', 'mid', 'high']) H[h] = { n: W((s) => s.byHeight?.[h]?.n), e: W((s) => s.byHeight?.[h]?.err), raw: RAW((s) => s.byHeight?.[h]?.n) };
  for (const h of ['low', 'high']) {
    const others = ['low', 'mid', 'high'].filter((x) => x !== h);
    const on = others.reduce((t, x) => t + H[x].n, 0);
    const oe = others.reduce((t, x) => t + H[x].e, 0);
    report.heights[h] = { rate: H[h].n ? r2(H[h].e / H[h].n) : null, n: H[h].raw };
    if (H[h].n < 1 || on < 1) continue;
    const z = propZ(H[h].e, H[h].n, oe, on);
    const c = z > 0 ? conf(z, 2) : 0;
    if (c >= ANALYST.SHOW_MIN) {
      report.heights.weak.push({ height: h, confidence: r2(c), level: levelOf(c) });
      found.push(line(`height-${h}`, `${h === 'low' ? 'Low balls' : 'High balls and overheads'} cause trouble: ${pct(H[h].e / H[h].n)}% errors there, ${pct(oe / on)}% elsewhere.`, H[h].raw + RAW((s) => others.reduce((t, x) => t + (s.byHeight?.[x]?.n || 0), 0)), c, { height: h }));
    }
  }

  // errors by shot type
  const totN = W((s) => s.shots);
  const totE = ANALYST.KINDS.reduce((t, k) => t + W((s) => s.byKind?.[k]?.err), 0);
  const tested = ANALYST.KINDS.filter((k) => RAW((s) => s.byKind?.[k]?.n) >= ANALYST.MIN_N).length;
  for (const k of ANALYST.KINDS) {
    const n = W((s) => s.byKind?.[k]?.n);
    const e = W((s) => s.byKind?.[k]?.err);
    const raw = RAW((s) => s.byKind?.[k]?.n);
    if (raw < ANALYST.MIN_N || totN - n < 1) continue;
    const z = propZ(e, n, totE - e, totN - n);
    const c = z > 0 ? conf(z, tested) : 0;
    report.kinds.push({ kind: k, n: raw, rate: r2(e / n), others: r2((totE - e) / (totN - n)), confidence: r2(c), level: levelOf(c) });
  }
  report.kinds.sort((a, b) => b.confidence - a.confidence || (a.kind < b.kind ? -1 : 1));
  for (const k of report.kinds.filter((x) => x.confidence >= ANALYST.SHOW_MIN).slice(0, 3)) {
    found.push(line(`kind-${k.kind}`, `Errors on ${KIND_WORDS[k.kind]}: ${pct(k.rate)}% of them, against ${pct(k.others)}% on other shots.`, k.n, k.confidence, { kind: k.kind }));
  }

  // coping when run between extremes: long rallies against short ones
  const long = { n: 0, won: 0, raw: 0 };
  const short = { n: 0, won: 0, raw: 0 };
  for (const s of samples) {
    for (const r of s.rallies) {
      const bucket = r.shots >= ANALYST.LONG_RALLY ? long : r.shots <= ANALYST.SHORT_RALLY ? short : null;
      if (!bucket) continue;
      bucket.n += s.w;
      bucket.raw++;
      if (r.winner === s.side) bucket.won += s.w;
    }
  }
  if (long.raw + short.raw >= ANALYST.MIN_RALLIES && long.n > 0 && short.n > 0) {
    // lost rallies play the part of errors: a higher loss share in long rallies = struggles
    const z = propZ(long.n - long.won, long.n, short.n - short.won, short.n);
    const c = conf(z);
    const verdict = c >= ANALYST.SHOW_MIN ? (z > 0 ? 'struggles' : 'copes') : null;
    report.run = { verdict, longShare: r2(long.won / long.n), shortShare: r2(short.won / short.n), n: long.raw + short.raw, confidence: r2(c), level: levelOf(c) };
    if (verdict) found.push(line('run', verdict === 'struggles'
      ? `Struggles when made to run: wins ${pct(long.won / long.n)}% of long rallies against ${pct(short.won / short.n)}% of short ones.`
      : `Comfortable in long rallies: wins ${pct(long.won / long.n)}% of them against ${pct(short.won / short.n)}% of short ones.`, long.raw + short.raw, c, { verdict }));
  }

  // how fast they tire: points won early in matches against late
  const fade = fadeOf(samples);
  if (fade.raw >= ANALYST.MIN_RALLIES) {
    const z = propZ(fade.late.n - fade.late.won, fade.late.n, fade.early.n - fade.early.won, fade.early.n);
    const c = conf(z);
    const verdict = c >= ANALYST.SHOW_MIN ? (z > 0 ? 'fades' : 'strong-finisher') : null;
    report.tiring = { verdict, early: r2(fade.early.won / fade.early.n), late: r2(fade.late.won / fade.late.n), n: fade.raw, confidence: r2(c), level: levelOf(c) };
    if (verdict) found.push(line('tiring', verdict === 'fades'
      ? `Tires as matches go on: wins ${pct(fade.early.won / fade.early.n)}% of points early, ${pct(fade.late.won / fade.late.n)}% late.`
      : `Finishes strongly: wins ${pct(fade.late.won / fade.late.n)}% of points late, ${pct(fade.early.won / fade.early.n)}% early.`, fade.raw, c, { verdict }));
  }

  // inferred injuries (data only)
  const inferred = inferInjuries(samples, { physio, qual, breadth });
  for (const l of inferred) {
    const pub = report.injuries.find((x) => x.source === 'public' && x.group === l.group);
    if (pub) l.text += ' It fits the public record.';
    found.push(l);
  }

  // a weaker analyst misses some of what the data shows (never invents)
  for (const l of found) {
    if (quality < 1 && R() > clamp(0.5 + 0.5 * quality + 0.4 * l.confidence, 0, 1)) continue;
    if (l.key === 'injury') report.injuries.push(l);
    report.lines.push(l);
  }
  report.lines.push(...report.injuries.filter((l) => l.source === 'public'));
  return report;
}

function fadeOf(samples) {
  const early = { n: 0, won: 0 };
  const late = { n: 0, won: 0 };
  let raw = 0;
  for (const s of samples) {
    const list = s.rallies;
    if (list.length < 9) continue;
    const third = Math.floor(list.length / 3);
    list.forEach((r, i) => {
      const b = i < third ? early : i >= list.length - third ? late : null;
      if (!b) return;
      b.n += s.w;
      raw++;
      if (r.winner === s.side) b.won += s.w;
    });
  }
  return { early, late, raw };
}

const LEGS = ['ankle', 'knee', 'calf', 'hamstring', 'achilles'];
const ARMS = ['shoulder', 'elbow', 'wrist', 'finger'];
function groupOf(region) {
  if (LEGS.includes(region)) return 'leg';
  if (ARMS.includes(region)) return 'arm';
  if (region === 'back') return 'back';
  return null;
}

const moveOf = (s) => {
  const e = s.summary.effort || {};
  return ((e.sprints || 0) + (e.longSprints || 0) + (e.reversals || 0) + (e.lunges || 0) + (e.hardStops || 0)) / s.minutes;
};
const effortRate = (list, k) => mean(list.map((s) => (s.summary.effort?.[k] || 0) / s.minutes));
const kindRate = (list, kinds) => {
  let n = 0;
  let e = 0;
  for (const s of list) for (const k of kinds) { n += s.summary.byKind?.[k]?.n || 0; e += s.summary.byKind?.[k]?.err || 0; }
  return n ? e / n : 0;
};

function inferInjuries(samples, { physio, qual, breadth }) {
  const out = [];
  const recentN = Math.min(ANALYST.RECENT_N, samples.length);
  const recent = samples.slice(-recentN);
  const base = samples.slice(0, samples.length - recentN);
  const ev = { leg: [], arm: [], any: [] };
  const basis = { leg: [], arm: [], any: [] };
  const add = (g, c, why) => { if (c > 0) { ev[g].push(c); basis[g].push(why); } };
  if (base.length >= ANALYST.BASELINE_MIN) {
    // less movement than usual
    const mb = base.map(moveOf);
    const mu = mean(mb);
    const sd = Math.max(std(mb), mu * 0.08, 1e-6);
    const mr = mean(recent.map(moveOf));
    if (mu > 0 && (mu - mr) / mu >= ANALYST.MOVE_DROP) add('leg', sure((mu - mr) / (sd / Math.sqrt(recent.length))) * 0.85, 'movement');
    // less pace than usual
    const fb = base.map((s) => s.summary.fastestMph || 0);
    const fr = mean(recent.map((s) => s.summary.fastestMph || 0));
    const fsd = Math.max(std(fb), 1);
    if (mean(fb) - fr >= ANALYST.POWER_DROP_MPH) add('arm', sure((mean(fb) - fr) / (fsd / Math.sqrt(recent.length))) * 0.8, 'pace');
    // fading more than usual
    const fBase = fadeOf(base);
    const fRec = fadeOf(recent);
    if (fBase.early.n && fBase.late.n && fRec.early.n && fRec.late.n) {
      const dropBase = fBase.early.won / fBase.early.n - fBase.late.won / fBase.late.n;
      const dropRec = fRec.early.won / fRec.early.n - fRec.late.won / fRec.late.n;
      if (dropRec - dropBase >= ANALYST.FADE_DROP) add('any', 0.35 * Math.min(1, fRec.raw / 60), 'fading');
    }
  }
  // medical timeouts and forfeits in the newest matches
  const medical = recent.reduce((t, s) => t + s.medical, 0);
  if (medical > 0) add(ev.leg.length ? 'leg' : ev.arm.length ? 'arm' : 'any', Math.min(ANALYST.MEDICAL_MAX, ANALYST.MEDICAL_BASE + ANALYST.MEDICAL_EXTRA * (medical - 1)), 'medical timeout');
  if (recent.some((s) => s.forfeit)) add(ev.leg.length ? 'leg' : ev.arm.length ? 'arm' : 'any', ANALYST.FORFEIT_CONF, 'forfeit');
  const boost = 1 + ANALYST.PHYSIO_SHARE * physio;
  for (const g of ['leg', 'arm', 'any']) {
    if (!ev[g].length) continue;
    const c = Math.min(0.97, (1 - ev[g].reduce((t, x) => t * (1 - x), 1)) * boost * qual * Math.max(breadth, 0.5));
    let region = null;
    if (physio >= ANALYST.PHYSIO_DETAIL && base.length >= ANALYST.BASELINE_MIN) region = g === 'leg' ? legPart(base, recent) : g === 'arm' ? armPart(base, recent) : null;
    const where = region ? `the ${region}` : g === 'leg' ? 'a leg' : g === 'arm' ? 'the arm or shoulder' : null;
    const text = where ? `Likely carrying a problem with ${where} (${basis[g].join(', ')}).` : `Something is not right physically (${basis[g].join(', ')}).`;
    out.push(line('injury', text, recent.length, c, { region, group: g === 'any' ? null : g, grade: null, source: 'inferred', basis: basis[g].slice() }));
  }
  return out;
}

function legPart(base, recent) {
  const drop = (k) => { const b = effortRate(base, k); return b > 0 ? (b - effortRate(recent, k)) / b : 0; };
  const parts = [['hamstring', drop('longSprints')], ['calf', (drop('reversals') + drop('hardStops')) / 2], ['knee', drop('lunges')]];
  parts.sort((a, b) => b[1] - a[1]);
  return parts[0][1] > 0.1 ? parts[0][0] : null;
}

function armPart(base, recent) {
  const rise = (kinds) => kindRate(recent, kinds) - kindRate(base, kinds);
  const parts = [['shoulder', rise(['serve', 'smash'])], ['elbow', rise(['drive', 'volley'])], ['wrist', rise(['dink', 'drop'])]];
  parts.sort((a, b) => b[1] - a[1]);
  return parts[0][1] > 0.02 ? parts[0][0] : null;
}

// ---------------------------------------------------------------- the plan
// The analyst's game plan (architecture §3.3 gamePlan): biases, 0 = none.
// Always advice for the player; a computer opponent plays it.
export function gamePlanFrom(report) {
  const plan = { targetSide: null, low: 0, corners: 0, lobs: 0, slices: 0, body: 0 };
  if (!report || report.noData) return plan;
  const ok = (c) => (c >= ANALYST.PLAN_MIN ? c : 0);
  if (report.side?.weaker && report.side.confidence >= ANALYST.PLAN_MIN) plan.targetSide = report.side.weaker;
  const h = (x) => report.heights?.weak?.find((w) => w.height === x)?.confidence || 0;
  const kind = (k) => report.kinds?.find((x) => x.kind === k)?.confidence || 0;
  const inj = (g) => Math.max(0, ...(report.injuries || []).filter((i) => i.group === g).map((i) => i.confidence));
  const run = report.run?.verdict === 'struggles' ? report.run.confidence : 0;
  const fades = report.tiring?.verdict === 'fades' ? report.tiring.confidence : 0;
  plan.low = r2(ok(h('low')) * 0.9);
  plan.lobs = r2(Math.max(ok(h('high')) * 0.8, ok(kind('smash')) * 0.7, ok(inj('leg')) * 0.6));
  plan.corners = r2(Math.max(ok(run) * 0.9, ok(fades) * 0.6, ok(inj('leg')) * 0.7));
  plan.slices = r2(Math.max(ok(inj('arm')) * 0.8, ok(inj('back')) * 0.8, ok(h('low')) * 0.4));
  plan.body = r2(Math.max(ok(kind('volley')) * 0.7, ok(kind('block')) * 0.7));
  return plan;
}

// Why the plan says what it says, in the analyst's words.
export function explainPlan(report) {
  const p = gamePlanFrom(report);
  const out = [];
  if (p.targetSide) out.push(`Play to the ${p.targetSide === 'bh' ? 'backhand' : 'forehand'}: it breaks down more often.`);
  if (p.low) out.push('Keep the ball low: low balls cause errors.');
  if (p.corners) out.push('Move them from corner to corner: they tire or struggle on the run.');
  if (p.lobs) out.push('Lob more: make them go back.');
  if (p.slices) out.push('Keep slicing: make them lift the ball with a sore body.');
  if (p.body) out.push('Hit at the body: their hands are slow under pace.');
  if (!out.length) out.push(report?.noData ? 'No recorded matches yet: play your own game.' : 'No clear plan from the data: play your own game.');
  return out;
}

// ---------------------------------------------------------------- timeouts
// What a coach or analyst points out in a timeout, from the match so far.
// live: the record so far, with its summaries (live.summary = { near, far })
// or opts.summarize(record, side, player). side: whose coach is talking.
// Also accepts a scouting report in place of live (the report's strongest
// lines). Returns [{ text, about: 'opponent'|'you', n, confidence, level }].
export function timeoutNotes(live, side = null, opts = {}) {
  if (live && Array.isArray(live.lines) && !Array.isArray(live.rallies) && !Array.isArray(live.shots)) {
    return live.lines.filter((l) => l.confidence >= ANALYST.MEDIUM && l.key !== 'none').slice(0, ANALYST.LIVE_MAX)
      .map((l) => ({ text: l.text, about: 'opponent', n: l.n, confidence: l.confidence, level: l.level }));
  }
  if (!live || (side !== 'near' && side !== 'far')) return [];
  const opp = side === 'near' ? 'far' : 'near';
  const sum = (s) => live.summary?.[s] || live.summaries?.[s] || (typeof opts.summarize === 'function' ? opts.summarize(live, s, null) : null);
  const them = sum(opp);
  const us = sum(side);
  const quality = clamp(Number.isFinite(opts.quality) ? opts.quality : 1, 0, 1);
  const max = Math.max(1, Math.round(1 + (ANALYST.LIVE_MAX - 1) * quality));
  const notes = [];
  const note = (about, text, n, c) => notes.push({ text, about, n: Math.round(n), confidence: r2(clamp(c, 0, 1)), level: levelOf(c) });
  const hands = (s, about) => {
    const f = s?.byHand?.fh;
    const b = s?.byHand?.bh;
    if (!f || !b || f.n < ANALYST.LIVE_MIN_N || b.n < ANALYST.LIVE_MIN_N) return;
    const z = propZ(b.err, b.n, f.err, f.n);
    const c = sure(z) * Math.min(1, (f.n + b.n) / 60);
    if (c < 0.3) return;
    const weak = z > 0 ? 'backhand' : 'forehand';
    const x = z > 0 ? b : f;
    if (about === 'opponent') note(about, `Their ${weak}: ${x.err} of ${x.n} missed. Keep going there.`, f.n + b.n, c);
    else note(about, `You have missed ${x.err} of ${x.n} on your ${weak}. More margin there.`, f.n + b.n, c);
  };
  const kinds = (s, about) => {
    if (!s?.byKind) return;
    const totN = s.shots || 0;
    const totE = ANALYST.KINDS.reduce((t, k) => t + (s.byKind[k]?.err || 0), 0);
    for (const k of ANALYST.KINDS) {
      const x = s.byKind[k];
      if (!x || x.n < 4 || x.err / x.n < 0.3 || totN - x.n < 1) continue;
      const c = sure(propZ(x.err, x.n, totE - x.err, totN - x.n)) * Math.min(1, x.n / 20);
      if (c < 0.3) continue;
      note(about, about === 'opponent' ? `Their ${KIND_WORDS[k]} are breaking down: ${x.err} of ${x.n}.` : `Your ${KIND_WORDS[k]}: ${x.err} of ${x.n} have gone wrong.`, x.n, c);
    }
  };
  if (them) { hands(them, 'opponent'); kinds(them, 'opponent'); }
  if (us) { hands(us, 'you'); kinds(us, 'you'); }
  const medical = (live.timeouts || []).filter((t) => t && t.kind === 'medical' && t.side === opp).length;
  if (medical) note('opponent', 'They needed the physio. Make them move.', medical, ANALYST.MEDICAL_BASE);
  const rallies = live.rallies || [];
  if (rallies.length >= 16) {
    const lateN = 8;
    const late = rallies.slice(-lateN);
    const early = rallies.slice(0, rallies.length - lateN);
    const lw = late.filter((r) => r.winner === opp).length;
    const ew = early.filter((r) => r.winner === opp).length;
    const z = propZ(lateN - lw, lateN, early.length - ew, early.length);
    const c = sure(z) * 0.8;
    if (z > 0 && c >= 0.3) note('opponent', `They are fading: ${lw} of the last ${lateN} points, ${ew} of ${early.length} before that.`, rallies.length, c);
  }
  return notes.sort((a, b) => b.confidence - a.confidence).slice(0, max);
}

// A bot's in-match adjustment after a timeout (its analyst reads the match
// so far): the same gamePlan shape, from what the live notes support.
export function livePlan(live, side, opts = {}) {
  const plan = { targetSide: null, low: 0, corners: 0, lobs: 0, slices: 0, body: 0 };
  for (const n of timeoutNotes(live, side, { ...opts, quality: 1 })) {
    if (n.about !== 'opponent' || n.confidence < ANALYST.PLAN_MIN) continue;
    if (/backhand/.test(n.text)) plan.targetSide = 'bh';
    else if (/forehand/.test(n.text)) plan.targetSide = 'fh';
    if (/fading|physio/.test(n.text)) plan.corners = r2(Math.max(plan.corners, n.confidence * 0.7));
    if (/overheads|lobs/.test(n.text)) plan.lobs = r2(Math.max(plan.lobs, n.confidence * 0.6));
    if (/dinks|drops|resets/.test(n.text)) plan.low = r2(Math.max(plan.low, n.confidence * 0.6));
    if (/volleys|blocks/.test(n.text)) plan.body = r2(Math.max(plan.body, n.confidence * 0.6));
  }
  return plan;
}

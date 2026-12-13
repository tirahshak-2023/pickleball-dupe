// The career funnel (design 2026-12-12 §14.2): simulated careers under four play styles — diligent, average, lazy,
// body-reckless — from the academy to retirement, moments answered by the style. Prints the funnel table and checks
// each cell against the owner's ranges, and that each of the six written careers of §9.29 happens.
//   node test/career-funnel.mjs           1,000 careers per style (about half an hour on 10 cores)
//   node test/career-funnel.mjs --quick   25 per style, loose checks (in the default test script)
//   --n=200                               careers per style
// Careers run in worker threads, one career at a time each; every career is seeded, so a run is repeatable.
import assert from 'node:assert/strict';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const POLICIES = ['diligent', 'average', 'lazy', 'reckless'];
const RETIRE_AT = 36;     // a career still going at 36 retires (by choice)
const MAX_WEEKS = 900;

// ---------------------------------------------------------------- one career
async function runCareer({ policy, i }) {
  const C = await import('../src/career/index.js');
  const AP = await import('../src/career/autopilot.js');
  const { bigTitles } = await import('../src/career/stages.js');
  const seed = (i * 7919 + POLICIES.indexOf(policy) * 104729 + 17) >>> 0;
  const late = i % 7 === 3; // one career in seven starts late (26–29): the late starter's path
  const age = late ? 26 + (i % 4) : 18 + (i % 3);
  const nations = ['USA', 'GBR', 'IND', 'JPN', 'AUS', 'BRA', 'ESP', 'PHI'];
  const c = C.newCareer({ name: 'Sam Lee', gender: i % 2 ? 'f' : 'm', age, nation: nations[i % nations.length], seed, story: true });
  C.storyAuto(c);
  let agent = false, maxDraw = 0, w = 0;
  while (!c.retired && w < MAX_WEEKS) {
    try { AP.week(c, policy); } catch (e) {
      const pm = c.wk?.pending || null;
      throw new Error(`career ${policy} #${i} (seed ${seed}) week ${c.week} stage ${c.stage}: ${e.message}\n${e.stack.split('\n').slice(1, 4).join('\n')}\npending ${JSON.stringify(C.careerHome(c)?.nextMatch || null).slice(0, 300)}`);
    }
    w++;
    if (c.agent) agent = true;
    maxDraw = Math.max(maxDraw, c.me.draw || 0);
    if (!c.retired && c.me.age >= RETIRE_AT) C.retire(c, 'choice');
  }
  if (!c.retired) C.retire(c, 'choice');
  const at = (s) => (c.stageLog || []).find((x) => x.stage === s)?.week ?? null;
  const circuitWeek = at('circuit');
  const big = bigTitles(c);
  const regional = c.circuit?.titles?.regional || 0;
  const aboveLocal = regional + (c.stats.titles || 0) + big + (c.nc?.titles || 0);
  const league = (c.stats.leagueMatches || 0);
  return {
    policy, i, age, weeks: w,
    leftAcademy1: circuitWeek != null && circuitWeek <= 36,
    regional: regional >= 1,
    nc: (c.nc?.played || 0) >= 1 || (c.nc?.best ?? -1) >= 0,
    ncBy2: at('national') != null && at('national') <= 72 && (c.nc?.played || 0) >= 1,
    agent,
    bought: at('pro') != null,
    bigTitle: big >= 1,
    forced: c.retired?.reason === 'injury',
    retiredAge: c.me.age,
    noAboveLocal: aboveLocal === 0,
    ncTitle: (c.nc?.titles || 0) >= 1,
    caps: c.me.caps || 0,
    walked: !!c.natWalked || c.moments?.flags?.['national-done'] !== undefined || c.moments?.seen?.['dropped-age'] !== undefined,
    league, maxDraw,
    unsold: c.pauction?.unsold || 0,
    opens: c.stats.opensPlayed || 0,
    retiredToClub: (c.after?.paths || []).includes('owner'),
    stages: Object.fromEntries((c.stageLog || []).map((x) => [x.stage, x.week])),
    severe: (c.body?.severe || []).length, reason: c.retired?.reason || null,
    ncPlayed: c.nc?.played || 0, ncBest: c.nc?.best ?? -1, auctions: c.pauction ? Object.keys(c.pauction.seasons || {}).length : 0,
    pauction: c.pauction ? { sold: c.pauction.sold, unsold: c.pauction.unsold, seasons: Object.fromEntries(Object.entries(c.pauction.seasons || {}).map(([k, v]) => [k, { done: v.done, why: v.why || v.out || null, in: !!v.mine || !!v.entered }])) } : null,
    regPlayed: c.circuit?.played?.regional || 0, opensWon: c.stats.titles || 0, lvl: c.me.level,
  };
}

// ---------------------------------------------------------------- the six written careers (§9.29)
const WRITTEN = {
  'the legend': (r) => r.leftAcademy1 && r.ncBy2 && r.agent && r.bought && r.bigTitle && !r.forced,
  'the solid number 5': (r) => r.bought && r.league >= 30 && r.maxDraw < 60 && !r.forced,
  'the league earner': (r) => r.caps >= 1 && r.walked && r.bought && r.league >= 20,
  'the late starter': (r) => r.age >= 26 && r.ncTitle,
  'the body that gave up': (r) => r.forced && r.retiredAge <= 29,
  'the one who never won': (r) => r.opens >= 1 && r.unsold >= 1 && r.noAboveLocal,
};

// ---------------------------------------------------------------- the owner's ranges (§14.2)
const RANGES = {
  leftAcademy1: { label: 'Leaves the academy in season 1', diligent: [95, 100], average: [70, 90], lazy: [30, 50], reckless: [80, 100] },
  regional: { label: 'Wins a regional title', diligent: [85, 100], average: [50, 70], lazy: [10, 25], reckless: [50, 70] },
  nc: { label: 'Reaches the National Championship', diligent: [70, 85], average: [35, 55], lazy: [0, 10], reckless: [30, 50] },
  agent: { label: 'Signs with an agent', diligent: [60, 80], average: [25, 45], lazy: [0, 5], reckless: [20, 40] },
  bought: { label: 'Bought at an auction', diligent: [55, 75], average: [20, 40], lazy: [0, 5], reckless: [15, 35] },
  bigTitle: { label: 'Wins a big title in the career', diligent: [30, 50], average: [5, 15], lazy: [0, 1], reckless: [5, 15] },
  forced: { label: 'Forced retirement by injury', diligent: [0, 3], average: [3, 8], lazy: [0, 5], reckless: [20, 35] },
  noAboveLocal: { label: 'Retires with no title above local', diligent: [0, 5], average: [20, 35], lazy: [70, 100], reckless: [30, 50] },
};

// ---------------------------------------------------------------- main
if (!isMainThread) {
  for (const job of workerData.jobs) parentPort.postMessage(await runCareer(job));
} else {
  const quick = process.argv.includes('--quick');
  const nArg = process.argv.find((a) => a.startsWith('--n='));
  const per = nArg ? Number(nArg.slice(4)) : quick ? 25 : 1000;
  const jobs = POLICIES.flatMap((policy) => Array.from({ length: per }, (_, i) => ({ policy, i })));
  const threads = Math.max(1, Math.min(os.cpus().length - 1, jobs.length));
  const buckets = Array.from({ length: threads }, () => []);
  jobs.forEach((j, k) => buckets[k % threads].push(j));
  const results = [];
  const t0 = Date.now();
  await Promise.all(buckets.map((b) => new Promise((res, rej) => {
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: b } });
    wk.on('message', (r) => { results.push(r); if (!quick && results.length % 200 === 0) console.log(`  ${results.length}/${jobs.length} careers (${Math.round((Date.now() - t0) / 1000)}s)`); });
    wk.on('error', rej);
    wk.on('exit', (code) => (code ? rej(new Error(`worker exit ${code}`)) : res()));
  })));
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  if (outArg) (await import('node:fs')).writeFileSync(outArg.slice(6), JSON.stringify(results));
  const pct = (policy, key) => { const rs = results.filter((r) => r.policy === policy); return Math.round((rs.filter((r) => r[key]).length / rs.length) * 1000) / 10; };
  // the table
  const rows = Object.entries(RANGES).map(([key, R]) => {
    const cells = POLICIES.map((p) => { const v = pct(p, key), [lo, hi] = R[p]; return { v, ok: v >= lo && v <= hi, range: `${lo}–${hi}` }; });
    return { key, label: R.label, cells };
  });
  const pad = (s, n) => String(s).padEnd(n);
  console.log(`\nCareer funnel: ${per} careers per style, ${Math.round((Date.now() - t0) / 1000)}s on ${threads} threads`);
  console.log(pad('Outcome', 36) + POLICIES.map((p) => pad(p, 22)).join(''));
  for (const r of rows) console.log(pad(r.label, 36) + r.cells.map((c) => pad(`${c.ok ? ' ' : '✗'}${c.v}% (${c.range})`, 22)).join(''));
  const written = Object.fromEntries(Object.entries(WRITTEN).map(([name, f]) => [name, results.filter(f).length]));
  console.log('\nThe written careers (§9.29):');
  for (const [name, n] of Object.entries(written)) console.log(`  ${n ? ' ' : '✗'} ${name}: ${n}`);
  const misses = rows.flatMap((r) => r.cells.map((c, k) => (c.ok ? null : `${r.label} (${POLICIES[k]}): ${c.v}% not in ${c.range}`))).filter(Boolean);

  if (quick) {
    // a small sample: the shape, not the exact ranges
    assert.ok(pct('diligent', 'bought') > pct('lazy', 'bought'), 'diligent players reach a league more often than lazy ones');
    assert.ok(pct('diligent', 'regional') >= pct('lazy', 'regional'), 'and win more regional titles');
    assert.ok(pct('reckless', 'forced') >= pct('diligent', 'forced'), 'reckless bodies give up more often');
    assert.ok(pct('lazy', 'bigTitle') <= 10, 'a lazy player almost never wins a big title');
    assert.ok(results.some((r) => r.bought), 'somebody is bought at an auction');
    assert.ok(!results.every((r) => r.bigTitle), 'not everyone is a champion');
    assert.ok(results.every((r) => r.weeks > 0), 'every career ran');
    console.log(`\ncareer-funnel (quick): ok${misses.length ? ` (${misses.length} cells outside the full-run ranges; the full run judges them)` : ''}`);
  } else {
    assert.deepEqual(misses, [], `every cell in its range:\n${misses.join('\n')}`);
    for (const [name, n] of Object.entries(written)) assert.ok(n > 0, `${name} happens`);
    console.log('\ncareer-funnel: ok');
  }
}

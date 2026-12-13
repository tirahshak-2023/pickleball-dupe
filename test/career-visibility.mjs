// Nothing visible before its moment (design 2026-12-12 §14.3): 50 simulated careers, every week, every word the Career
// screens and scenes are given (the home, the week planner, the phone and every scene waiting to play) is checked for a
// feature that has not opened yet: its name, its people, its places. One leak fails the test.
//   node test/career-visibility.mjs           50 careers
//   node test/career-visibility.mjs --n=10    fewer
import assert from 'node:assert/strict';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

// What would give a feature away, in the words a player reads (case ignored).
const PROBES = {
  clubs: /\b(?<!club )(?:club|clubs)\b(?! academy)|\bleague table\b|\bteam talk\b|\blineup\b/i,
  agents: /\bagents?\b/i,
  auction: /\bauctions?\b|\bbase price\b/i,
  sponsors: /\bsponsor/i,
  analyst: /\banalyst/i,
  staff: /\bstaff\b|\bhire a\b/i,
  body: /\bphysio|\bmassage|\bice bath/i,
  relationships: /\bdating\b|\brelationship/i,
  gifts: /\bgifts?\b/i,
  nightlife: /\bnightlife\b|\bnight out\b|\bnightclub/i,
  mind: /\bpsycholog|\bmind coach/i,
  press: /\bpress conference\b|\bthe press\b/i,
  transfers: /\btransfer/i,
  national: /\bnational team\b|\bselection committee\b/i,
  nc: /\bnational championship\b/i,
  academy: /\b(?:start|open|found|your own) (?:an |your )?academy\b/i,
  auctions: /\bconsortium\b|\bbuy into a club\b|\bclubs? for sale\b/i,
};
// After retiring, "What next?" offers an academy, a club and a new career: those are its choices, not leaks.
const AFTER_RETIRING = new Set(['academy', 'auctions', 'clubs']);
// A feature that cannot be shown without another: an agent's whole job is finding you a club, and in the auction clubs
// bid for you. Clubs can be named once the agents have opened.
const SHOWN_WITH = { clubs: ['agents'], mind: ['staff'] }; // a sports psychologist is one of the people you can hire

// Player-facing strings: sentences and labels (a space in them), never ids, colours or keys.
const SKIP_KEYS = new Set(['look', 'coachLook', 'id', 'ids', 'kind', 'type', 'scene', 'set', 'cast', 'hook', 'stage', 'group', 'tags', 'icon', 'act', 'key']);
function words(x, out = []) {
  if (typeof x === 'string') { if (x.includes(' ')) out.push(x); return out; }
  if (Array.isArray(x)) { for (const v of x) words(v, out); return out; }
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!SKIP_KEYS.has(k)) words(v, out);
  return out;
}

async function runCareer({ i, policy, weeks }) {
  const C = await import('../src/career/index.js');
  const AP = await import('../src/career/autopilot.js');
  const { isOpen } = await import('../src/career/unlocks.js');
  const Story = await import('../src/career/story.js');
  const seed = (i * 4099 + 31) >>> 0;
  const c = C.newCareer({ name: 'Sam Lee', gender: i % 2 ? 'f' : 'm', age: 18 + (i % 9), nation: ['USA', 'GBR', 'IND', 'JPN', 'AUS', 'BRA', 'ESP'][i % 7], seed, story: true });
  const leaks = [];
  let checked = 0;
  const check = (where, data, allow = new Set()) => {
    const text = words(data).join(' \n ');
    for (const [sys, re] of Object.entries(PROBES)) {
      if (allow.has(sys) || isOpen(c, sys) || (c.retired && AFTER_RETIRING.has(sys)) || (SHOWN_WITH[sys] || []).some((x) => isOpen(c, x) || allow.has(x))) continue;
      const m = text.match(re);
      if (m) leaks.push({ week: c.week, stage: c.stage, sys, where, hit: m[0], text: text.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, ' ') });
    }
    checked++;
  };
  for (let w = 0; w < weeks && !(c.retired && c.after?.phase === 'forever'); w++) {
    check('home', C.careerHome(c));
    check('week planner', C.weekOptions(c));
    check('phone', C.storyPhone(c));
    // the scenes play in order: a reveal scene names the feature it opens, and the scenes after it may too
    const allow = new Set();
    for (const q of c.moments?.q || []) {
      const def = Story.momentDef(q.id);
      for (const x of [def?.opens, q.id.startsWith('open-') ? q.id.slice(5) : null]) if (x) allow.add(x);
      check(`scene ${q.id}`, C.storyView(c, q.id), allow);
    }
    AP.week(c, policy, { holdEnd: true }); // the scenes the new week brings wait in the queue, to be checked first
  }
  return { i, policy, checked, leaks: leaks.slice(0, 5), leakCount: leaks.length, stage: c.stage, week: c.week };
}

if (!isMainThread) {
  for (const job of workerData.jobs) parentPort.postMessage(await runCareer(job));
} else {
  const nArg = process.argv.find((a) => a.startsWith('--n='));
  const n = nArg ? Number(nArg.slice(4)) : 50;
  const POL = ['diligent', 'diligent', 'average', 'lazy', 'reckless'];
  const jobs = Array.from({ length: n }, (_, i) => ({ i, policy: POL[i % POL.length], weeks: 700 }));
  const threads = Math.max(1, Math.min(os.cpus().length - 1, jobs.length));
  const buckets = Array.from({ length: threads }, () => []);
  jobs.forEach((j, k) => buckets[k % threads].push(j));
  const results = [];
  const t0 = Date.now();
  await Promise.all(buckets.map((b) => new Promise((res, rej) => {
    const wk = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: b } });
    wk.on('message', (r) => results.push(r));
    wk.on('error', rej);
    wk.on('exit', (code) => (code ? rej(new Error(`worker exit ${code}`)) : res()));
  })));
  const leaks = results.flatMap((r) => r.leaks.map((l) => ({ career: r.i, policy: r.policy, ...l })));
  const total = results.reduce((s, r) => s + r.leakCount, 0);
  const checked = results.reduce((s, r) => s + r.checked, 0);
  const stages = results.reduce((o, r) => ((o[r.stage] = (o[r.stage] || 0) + 1), o), {});
  console.log(`career-visibility: ${n} careers, ${checked} screens and scenes checked in ${Math.round((Date.now() - t0) / 1000)}s; final stages ${JSON.stringify(stages)}`);
  if (total) {
    const bySys = {};
    for (const l of leaks) (bySys[`${l.sys} in ${l.where.replace(/^scene /, 'scene ')}`] ||= l);
    for (const [k, l] of Object.entries(bySys)) console.log(`  LEAK ${k} (career ${l.career}, week ${l.week}, ${l.stage}): "${l.hit}" … ${l.text}`);
  }
  assert.equal(total, 0, `${total} leaks: a feature showed before its moment`);
  console.log('career-visibility: ok (zero leaks)');
}

// The computer-run world: crews, crew members and free agents who stand in
// for other people until there is a backend. They obey the same rules as
// everyone (every action goes through the crew service), take a little time
// to answer, and are never shown as computer-run. Deterministic: the same
// state and clock give the same actions, so tests and both homes of the data
// (server and browser) agree.
import { rngFor, hash32, clamp, round2, pickOne } from './util.js';
import { STYLES, SKIN_TONES, topLevel } from './cards.js';

export const CPU = {
  REPLY_MS: 10_000, // how long a computer-run person takes to answer anything
  FOLLOW_BACK: 0.5, // chance they follow back after accepting a follow
  FOLLOW_AFTER_MATCH: 0.35, // chance a crew-match opponent sends a follow afterwards
  MAX_GAP: 1.6, // a computer-run Coach declines a battle against a crew this far away in average Level
  WINDOW_MS: 4 * 3_600_000, // length of the windows computer-run Coaches offer
  BATTLES_PER_DAY: 3, // battles a computer-run Coach schedules for a crew with people in it, per day
  FIRST_CHALLENGE_MS: 60_000, // a new human-coached crew gets its first challenge after this
  CHALLENGE_EVERY_MS: 12 * 3_600_000, // then at most this often
  FIRST_TOURNAMENT_MS: 5 * 60_000, // a crew with people in it is first asked to a tournament after this
  TOURNAMENT_EVERY_MS: 2 * 86_400_000, // then at most this often
  TOURNAMENT_ENTRY: 100, // entry Coins of the tournaments computer-run crews host
  FIRST_RECRUIT_MS: 30_000, // a human-captained crew's first join request arrives after this
  RECRUIT_EVERY_MS: 6 * 3_600_000, // then at most this often
  TARGET_SIZE: 12, // free agents stop joining human-captained crews at this size
  PRACTICE_SIGNUPS: 4, // computer-run crew-mates who sign up for a practice session
  CREWS: 8, // computer-run crews seeded around the player (browser)
  SPREAD: [-0.7, -0.45, -0.25, -0.1, 0.1, 0.25, 0.45, 0.7], // their average Levels around the player
  GATE: [-0.9, -0.8, -0.8, -0.7, -0.7, -0.6, -0.5, -0.3], // their minimum Level, relative to their average
  POLICY: ['open', 'request', 'open', 'request', 'invite', 'request', 'open', 'request'],
  MEMBERS: [9, 14], // members per computer-run crew
  MEMBER_SPREAD: 0.45, // members' Levels around their crew's average
  AGENTS: 12, // free agents (players without a crew) seeded
  AGENT_SPREAD: 0.6, // their Levels around the player
  MIN_AGENTS: 6, // top up the free agents below this
  REFRESH_GAP: 0.6, // add rival crews when none is this close to the player's Level
  MAX_CPU_CREWS: 14,
  BONUS_SHARE: 0.5, // computer-run officers sign prize bonuses up to this share of the treasury
  SERVER_BANDS: [2.6, 3.1, 3.5, 3.9, 4.3, 4.7, 5.2, 5.7, 6.3, 6.9], // the server seeds one crew per band
  TICK_MS: 500, // the world acts at most this often
};

const FIRST = ['DANA', 'LIO', 'PIA', 'MAX', 'TOMI', 'UNA', 'REX', 'SOL', 'IDA', 'NOOR', 'BEN', 'MAE', 'KAI', 'JUN', 'ZED', 'OLA', 'TESS', 'ARI',
  'REMY', 'SKYE', 'NOVA', 'ODIN', 'PIPER', 'RIO', 'SASHA', 'TEO', 'VERA', 'ZANE', 'LUCA', 'MILO', 'JUNO', 'ELLA', 'OMAR', 'INES', 'HUGO', 'LENA',
  'YARA', 'ARLO', 'NIA', 'EMIL', 'RUBY', 'OTTO', 'MIRA', 'KOFI', 'LEXI', 'CORA', 'DEV', 'ESME', 'FINN', 'GIA', 'HARU', 'ISLA', 'KIRA', 'LEON',
  'MAYA', 'NICO', 'PERI', 'QUIN', 'ROSA', 'SAMI', 'TAJ', 'UMA', 'VIK', 'WREN', 'YUKI', 'ZOE', 'AMIR', 'BEA', 'CAL', 'DARA', 'EDIE', 'FARO'];
const INITIAL = 'ABCDEFGHJKLMNOPRSTVWY';
const PLACES = ['OAK HOLLOW', 'RIVERSIDE', 'HARBOR', 'PALM COVE', 'NORTHSIDE', 'LANTERN LANE', 'COPPER HILL', 'SUNSET PARK', 'MAPLE ROW',
  'STONE BRIDGE', 'WILLOW CREEK', 'SEAVIEW', 'CEDAR HEIGHTS', 'FOXGLOVE', 'IRONWOOD', 'BLUEWATER', 'GRANITE BAY', 'MILL POND', 'EASTGATE', 'HILLCREST'];
const NOUNS = ['DINKERS', 'REGULARS', 'SMASHERS', 'PADDLERS', 'DROPPERS', 'RUSHERS', 'RESETTERS', 'KITCHEN', 'VOLLEYS', 'ERNES', 'LOBBERS', 'SQUAD', 'CREW', 'CLUB'];
const KIT = ['#e2432a', '#ff8c42', '#ffd23f', '#3b8f5a', '#14a39a', '#1e66f5', '#6b4bd8', '#ff6b9a', '#7a1e2c', '#1c2433'];
const TRIM = ['#1c2433', '#20262e', '#f2f2f2', '#111111', '#2b2d42'];
const HAIR = ['#0f0c0a', '#2b1d14', '#5a3a22', '#8a5a2b', '#c8a060', '#e8d08a', '#9b9b9b', '#b8452a'];
const PADDLES = ['#d9f23a', '#ff5a36', '#2c8ff0', '#ff2d55', '#58e1ff', '#d4af37', '#7c4dff', '#1b1f24'];
const EMBLEMS = ['bolt', 'paddle', 'oak', 'wave', 'peak', 'star', 'flame', 'anchor'];

const OPEN = ['proposed', 'no-overlap', 'agreed', 'live'];
const lv = (x) => round2(clamp(x, 2, 8));

function world(svc) { return svc.state.world; }

function newCpuId(svc, w) {
  for (;;) {
    const n = w.n++;
    const a = hash32(`${w.seed}:cpu:${n}`).toString(36).padStart(7, '0'), b = hash32(`${w.seed}:cpu2:${n}`).toString(36).padStart(7, '0');
    const id = `p${(a + b).slice(0, 12)}`;
    const code = id.slice(1, 7);
    if (!svc.state.players[id] && !Object.keys(svc.state.players).some((x) => x.slice(1, 7) === code)) return id;
  }
}

function makePlayer(svc, w, level, { top = null, shorts = null } = {}) {
  const id = newCpuId(svc, w);
  const r = rngFor(w.seed, 'player', id);
  const s = lv(level);
  const d = lv(s + (r() - 0.5) * 0.3);
  const look = {
    skin: Math.floor(r() * SKIN_TONES.length), hair: r() < 0.5 ? 'short' : 'ponytail', hairColor: pickOne(HAIR, r),
    top: top || pickOne(KIT, r), shorts: shorts || pickOne(TRIM, r), shoes: '#f4f4f0', paddle: pickOne(PADDLES, r),
    build: pickOne(['slim', 'athletic', 'athletic', 'strong'], r), height: pickOne(['short', 'medium', 'medium', 'tall'], r), hand: r() < 0.15 ? 'left' : 'right',
  };
  svc.upsertPlayer(id, {
    name: `${pickOne(FIRST, r)} ${INITIAL[Math.floor(r() * INITIAL.length)]}`, look,
    levels: { singles: s, doubles: d, mixed: lv(d + (r() - 0.5) * 0.2) }, chests: Math.floor(r() * 5), style: pickOne(STYLES, r),
  }, { cpu: true });
  return id;
}

function crewName(svc, r) {
  const taken = new Set(Object.values(svc.state.crews).map((c) => c.name));
  for (let i = 0; i < 60; i++) {
    const n = `${pickOne(PLACES, r)} ${pickOne(NOUNS, r)}`;
    if (n.length <= 18 && !taken.has(n)) return n;
  }
  return `${pickOne(PLACES, r).split(' ')[0]} ${Math.floor(r() * 90) + 10}`;
}
function crewTag(svc, name) {
  const taken = new Set(Object.values(svc.state.crews).map((c) => c.tag));
  const base = name.split(/\s+/).map((x) => x[0]).join('').replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'CRW';
  if (base.length >= 2 && !taken.has(base)) return base;
  for (let i = 2; i < 99; i++) { const t = `${base.slice(0, 3)}${i}`; if (!taken.has(t)) return t; }
  return base;
}

// One computer-run crew with a Captain, Vice Captain, Treasurer, Coach and Analyst.
export function makeCrew(svc, w, avg, { policy = 'request', gate = -0.7, now }) {
  const r = rngFor(w.seed, 'crew', w.n);
  const primary = pickOne(KIT, r), secondary = pickOne(TRIM.filter((c) => c !== primary), r);
  const size = CPU.MEMBERS[0] + Math.floor(r() * (CPU.MEMBERS[1] - CPU.MEMBERS[0] + 1));
  const ids = [];
  for (let i = 0; i < size; i++) ids.push(makePlayer(svc, w, avg + (r() - 0.5) * 2 * CPU.MEMBER_SPREAD, { top: primary, shorts: secondary }));
  ids.sort((a, b) => topLevel(svc.player(b).levels).level - topLevel(svc.player(a).levels).level);
  const name = crewName(svc, r);
  const made = svc.create(ids[0], {
    name, tag: crewTag(svc, name), policy: 'open', emblem: pickOne(EMBLEMS, r), primary, secondary,
    minLevel: lv(Math.max(2, Math.round((avg + gate) * 4) / 4)), size: 15 + Math.floor(r() * 6),
  });
  if (!made.ok) return null;
  const crew = made.crew;
  for (const id of ids.slice(1)) svc._admit(crew, id);
  const cap = ids[0];
  svc.setRole(cap, crew.id, ids[1], 'vice', true);
  svc.setRole(cap, crew.id, ids[2], 'treasurer', true);
  svc.setRole(cap, crew.id, ids[3], 'coach', true);
  svc.setRole(cap, crew.id, cap, 'coach', false);
  svc.setRole(cap, crew.id, ids[4], 'analyst', true);
  svc.setFocus(ids[4], crew.id, pickOne(STYLES, r));
  crew.policy = policy;
  crew.treasury = 300 + Math.floor(r() * 1200);
  crew.cups = Math.floor(r() * 6);
  crew.wins = crew.cups + Math.floor(r() * 8);
  crew.losses = Math.floor(r() * 8);
  crew.createdAt = now - Math.floor(r() * 120) * 86_400_000;
  return crew;
}

// Seed the world once. mode 'local' builds it around one player's Level;
// 'server' builds one crew per Level band for everyone.
export function seedWorld(svc, { seed = 1, around = 2.5, now, mode = 'local', human = null } = {}) {
  if (svc.state.world) return svc.state.world;
  const w = svc.state.world = { v: 1, seed: hash32(String(seed)), mode, human, around: lv(around), at: 0, n: 0, last: { challenge: {}, recruit: {}, tournament: {}, battles: {} } };
  const levels = mode === 'server' ? CPU.SERVER_BANDS : CPU.SPREAD.map((d) => around + d);
  levels.forEach((avg, i) => makeCrew(svc, w, avg, { policy: CPU.POLICY[i % CPU.POLICY.length], gate: CPU.GATE[i % CPU.GATE.length], now }));
  const agents = mode === 'server' ? CPU.SERVER_BANDS.length * 2 : CPU.AGENTS;
  const r = rngFor(w.seed, 'agents');
  for (let i = 0; i < agents; i++) {
    const base = mode === 'server' ? CPU.SERVER_BANDS[i % CPU.SERVER_BANDS.length] : around;
    makePlayer(svc, w, base + (r() - 0.5) * 2 * CPU.AGENT_SPREAD);
  }
  return w;
}

const cpuCrews = (svc) => Object.values(svc.state.crews).filter((c) => !svc.hasHuman(c));
const freeAgents = (svc) => Object.values(svc.state.players).filter((p) => p.cpu && !p.crewId);

// Keep rivals near the player as their Level moves (browser world only).
export function ensureRivals(svc, around, now) {
  const w = world(svc);
  if (!w || w.mode !== 'local') return 0;
  const near = cpuCrews(svc).filter((c) => Math.abs(svc.avgLevel(c) - around) <= CPU.REFRESH_GAP);
  let added = 0;
  if (near.length < 2) {
    for (const d of [-0.15, 0.15]) {
      let all = cpuCrews(svc);
      if (all.length >= CPU.MAX_CPU_CREWS) {
        const busy = new Set(Object.values(svc.state.events).filter((e) => OPEN.includes(e.status)).flatMap((e) => e.crews));
        const drop = all.filter((c) => !busy.has(c.id)).sort((a, b) => Math.abs(svc.avgLevel(b) - around) - Math.abs(svc.avgLevel(a) - around))[0];
        if (!drop) break;
        for (const m of drop.members) svc.state.players[m.id].crewId = null;
        delete svc.state.crews[drop.id];
        all = cpuCrews(svc);
      }
      if (makeCrew(svc, w, around + d, { policy: d < 0 ? 'open' : 'request', gate: -0.6, now })) added++;
    }
  }
  if (freeAgents(svc).length < CPU.MIN_AGENTS) {
    const r = rngFor(w.seed, 'top-up', w.n);
    for (let i = 0; i < 4; i++) makePlayer(svc, w, around + (r() - 0.5) * 2 * CPU.AGENT_SPREAD);
  }
  w.around = lv(around);
  return added;
}

// The member of a crew who acts for a permission ('schedule', 'decideRequest').
function actorFor(svc, crew, perm) {
  return crew.members.map((m) => m.id).find((id) => svc.can(crew, id, perm) && svc.isCpu(id)) || null;
}
function humanActs(svc, crew, perm) { return crew.members.some((m) => !svc.isCpu(m.id) && svc.can(crew, m.id, perm)); }

function answerRequests(svc, now) {
  for (const crew of Object.values(svc.state.crews)) {
    if (!crew.requests.length || !svc.isCpu(svc.captainOf(crew))) continue;
    const who = actorFor(svc, crew, 'decideRequest');
    for (const r of [...crew.requests]) if (who && now - r.at >= CPU.REPLY_MS) svc.decideRequest(who, crew.id, r.id, true);
  }
}
function answerInvites(svc, now) {
  for (const crew of Object.values(svc.state.crews)) {
    for (const inv of [...crew.invites]) {
      if (!svc.isCpu(inv.id) || now - inv.at < CPU.REPLY_MS) continue;
      const r = svc.player(inv.id)?.crewId ? null : svc.join(inv.id, crew.id);
      if (!r?.ok) svc.declineInvite(inv.id, crew.id);
    }
  }
}
function answerFollows(svc, now) {
  for (const f of [...svc.state.follows]) {
    if (f.status !== 'pending' || !svc.isCpu(f.to) || now - f.at < CPU.REPLY_MS) continue;
    svc.respondFollow(f.to, f.from, true);
    if (!svc.isCpu(f.from) && rngFor('follow-back', f.from, f.to)() < CPU.FOLLOW_BACK) svc.follow(f.to, f.from);
  }
}

function answerEvents(svc, now) {
  for (const ev of Object.values(svc.state.events)) {
    if (!['proposed', 'no-overlap'].includes(ev.status) || now - ev.created < CPU.REPLY_MS) continue;
    if (ev.kind === 'battle' || ev.kind === 'tournament') {
      const host = svc.state.crews[ev.host];
      for (const cid of [...ev.crews]) {
        const crew = svc.state.crews[cid];
        if (!crew) continue;
        const coach = actorFor(svc, crew, 'schedule');
        if (!coach || humanActs(svc, crew, 'schedule')) continue;
        if (cid === ev.host) {
          // a computer-run host takes a counter-offer that did not overlap
          if (ev.status === 'no-overlap') {
            const counter = ev.crews.map((k) => ev.answers[k]).find((a) => a && a !== ev.answers[cid] && a.status === 'accepted');
            if (counter) svc.reproposeEvent(coach, ev.id, counter.windows);
          }
          continue;
        }
        if (ev.answers[cid]) continue;
        const gap = Math.abs(svc.avgLevel(crew) - (host ? svc.avgLevel(host) : svc.avgLevel(crew)));
        svc.respondEvent(coach, ev.id, { accept: gap <= CPU.MAX_GAP, windows: ev.proposed });
      }
    } else if (ev.kind === 'duel') {
      for (const id of ev.players) if (svc.isCpu(id) && !ev.answers[id]) svc.respondEvent(id, ev.id, { accept: true, windows: ev.proposed });
    } else {
      const host = svc.state.crews[ev.host];
      if (!host) continue;
      const base = topLevel(svc.player(ev.by)?.levels).level;
      const cpu = host.members.map((m) => m.id).filter((id) => svc.isCpu(id) && !ev.answers[id])
        .sort((a, b) => Math.abs(topLevel(svc.player(a).levels).level - base) - Math.abs(topLevel(svc.player(b).levels).level - base));
      const already = Object.keys(ev.answers).filter((k) => svc.isCpu(k)).length;
      for (const id of cpu.slice(0, Math.max(0, CPU.PRACTICE_SIGNUPS - already))) svc.respondEvent(id, ev.id, { accept: true, windows: ev.proposed });
    }
  }
}

function signSpends(svc, now) {
  for (const crew of Object.values(svc.state.crews)) {
    for (const s of [...crew.spends]) {
      if (now - s.at < CPU.REPLY_MS || !crew.spends.includes(s)) continue;
      for (const role of ['captain', 'treasurer']) {
        if (s.sign[role] || !crew.spends.includes(s)) continue;
        const other = role === 'captain' ? s.sign.treasurer : s.sign.captain;
        const who = role === 'captain' ? svc.captainOf(crew) : svc.holders(crew, 'treasurer').find((id) => id !== other && id !== svc.captainOf(crew) && svc.isCpu(id));
        if (!who || !svc.isCpu(who) || who === other) continue;
        const free = crew.treasury - svc.reservedOf(crew, s);
        if (s.amount > free) { svc.declineSpend(who, crew.id, s.id, 'reserve'); break; }
        if (s.kind === 'bonus' && s.amount > CPU.BONUS_SHARE * crew.treasury) { svc.declineSpend(who, crew.id, s.id, 'share'); break; }
        svc.signSpend(who, crew.id, s.id);
      }
    }
  }
}

const openOf = (svc, kind, crewId) => Object.values(svc.state.events).filter((e) => e.kind === kind && OPEN.includes(e.status) && e.crews.includes(crewId));
function rivalFor(svc, crew, { exclude = [] } = {}) {
  const lvl = svc.avgLevel(crew);
  return cpuCrews(svc).filter((c) => c.id !== crew.id && !exclude.includes(c.id) && Math.abs(svc.avgLevel(c) - lvl) <= CPU.MAX_GAP && openOf(svc, 'battle', c.id).length < 2)
    .sort((a, b) => Math.abs(svc.avgLevel(a) - lvl) - Math.abs(svc.avgLevel(b) - lvl) || (a.id < b.id ? -1 : 1))[0] || null;
}
const windowsFrom = (start) => [{ start, end: start + CPU.WINDOW_MS }, { start: start + 86_400_000, end: start + 86_400_000 + CPU.WINDOW_MS }];
const sizeFor = (a, b) => (Math.min(a.members.length, b.members.length) >= 7 ? 'standard' : 'small');

function schedule(svc, now) {
  const w = world(svc);
  for (const crew of Object.values(svc.state.crews)) {
    if (!svc.hasHuman(crew)) continue;
    const open = openOf(svc, 'battle', crew.id);
    // "first" timers run from when the newest person joined (or founded) the crew
    const since = Math.max(crew.createdAt, ...crew.members.filter((m) => !svc.isCpu(m.id)).map((m) => m.joinedAt));
    if (!humanActs(svc, crew, 'schedule')) {
      // a computer-run Coach keeps battles coming for the people in the crew
      const coach = actorFor(svc, crew, 'schedule');
      const today = Object.values(svc.state.events).filter((e) => e.kind === 'battle' && e.host === crew.id && now - e.created < 86_400_000).length;
      if (coach && !open.length && today < CPU.BATTLES_PER_DAY) {
        const rival = rivalFor(svc, crew);
        if (rival) svc.createEvent(coach, crew.id, { kind: 'battle', invite: [rival.id], windows: windowsFrom(now), size: sizeFor(crew, rival), length: 'full' });
      }
    } else {
      // rivals challenge a crew whose Coach is a person, who answers in the Battles screen
      const last = w.last.challenge[crew.id] ?? since - CPU.CHALLENGE_EVERY_MS + CPU.FIRST_CHALLENGE_MS;
      if (!open.length && now - last >= CPU.CHALLENGE_EVERY_MS) {
        const rival = rivalFor(svc, crew);
        const coach = rival && actorFor(svc, rival, 'schedule');
        if (coach && svc.createEvent(coach, rival.id, { kind: 'battle', invite: [crew.id], windows: windowsFrom(now + 30 * 60_000), size: sizeFor(crew, rival), length: 'full' }).ok) w.last.challenge[crew.id] = now;
      }
    }
    // now and then a computer-run crew hosts a tournament and asks this crew
    const lastT = w.last.tournament[crew.id] ?? since - CPU.TOURNAMENT_EVERY_MS + CPU.FIRST_TOURNAMENT_MS;
    if (now - lastT >= CPU.TOURNAMENT_EVERY_MS && !openOf(svc, 'tournament', crew.id).length) {
      const host = rivalFor(svc, crew);
      const coach = host && actorFor(svc, host, 'schedule');
      if (coach) {
        const others = cpuCrews(svc).filter((c) => c.id !== host.id && c.id !== crew.id && openOf(svc, 'tournament', c.id).length < 2)
          .sort((a, b) => Math.abs(svc.avgLevel(a) - svc.avgLevel(crew)) - Math.abs(svc.avgLevel(b) - svc.avgLevel(crew))).slice(0, 2);
        if (others.length === 2 && svc.createEvent(coach, host.id, { kind: 'tournament', invite: [crew.id, ...others.map((c) => c.id)], windows: windowsFrom(now + 60 * 60_000), size: 'small', length: 'full', entry: CPU.TOURNAMENT_ENTRY }).ok) w.last.tournament[crew.id] = now;
      }
    }
  }
}

function recruit(svc, now) {
  const w = world(svc);
  for (const crew of Object.values(svc.state.crews)) {
    if (svc.isCpu(svc.captainOf(crew)) || crew.policy === 'invite' || crew.members.length >= Math.min(CPU.TARGET_SIZE, crew.baseCap + crew.extraSlots)) continue;
    const last = w.last.recruit[crew.id] ?? crew.createdAt - CPU.RECRUIT_EVERY_MS + CPU.FIRST_RECRUIT_MS;
    if (now - last < CPU.RECRUIT_EVERY_MS || crew.requests.length >= 2) continue;
    const avg = svc.avgLevel(crew);
    const agent = freeAgents(svc).filter((p) => topLevel(p.levels).level >= crew.minLevel && !crew.requests.some((r) => r.id === p.id))
      .sort((a, b) => Math.abs(topLevel(a.levels).level - avg) - Math.abs(topLevel(b.levels).level - avg) || (a.id < b.id ? -1 : 1))[0];
    if (agent && svc.join(agent.id, crew.id).ok) w.last.recruit[crew.id] = now;
  }
}

// One step of the computer-run world, run before every request.
export function worldTick(svc, now) {
  const w = world(svc);
  if (!w || now - w.at < CPU.TICK_MS) return;
  w.at = now;
  answerRequests(svc, now);
  answerInvites(svc, now);
  answerFollows(svc, now);
  signSpends(svc, now);
  answerEvents(svc, now);
  schedule(svc, now);
  recruit(svc, now);
  if (w.mode === 'local' && w.human && svc.player(w.human)) ensureRivals(svc, topLevel(svc.player(w.human).levels).level, now);
  else if (freeAgents(svc).length < CPU.MIN_AGENTS) {
    const r = rngFor(w.seed, 'top-up', w.n);
    for (let i = 0; i < 4; i++) makePlayer(svc, w, CPU.SERVER_BANDS[Math.floor(r() * CPU.SERVER_BANDS.length)]);
  }
}

// After a crew match some computer-run opponents send a follow.
export function afterMatch(svc, me, opponents, key) {
  if (!world(svc)) return;
  for (const id of opponents) {
    if (!svc.isCpu(id) || svc.state.follows.some((f) => f.from === id && f.to === me)) continue;
    if (rngFor('after-match', key, id)() < CPU.FOLLOW_AFTER_MATCH) svc.follow(id, me);
  }
}

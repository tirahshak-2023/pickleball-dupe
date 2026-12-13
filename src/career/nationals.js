// The national stage (career progression Slice 3, design 2026-12-12 §9.11–9.12): the National Championship (once a
// season, by invitation, the best players of your nation; the draw and the matches are the circuit's, circuit.js kind
// 'nc') and the national contract (a weekly retainer by tier, reviewed every season, lost when you fall away, or
// given up when you walk away). The national team itself (squads, ties, caps, match fees) is national.js.
// Pure: no DOM, no clock, no Math.random.
import { CALENDAR, seasonOf, absWeek, weekOfSeason } from './calendar.js';
import { rngFor, makePlayer, NATIONS } from './world.js';
import { humanStanding, nationPool } from './national.js';
import * as Ci from './circuit.js';

export const NC = {
  WEEK: 30,               // week of the season (no open, league round or national window that week)
  AHEAD: 5,               // the invitation comes this many weeks before
  REGIONAL_RANK: 8,       // regional ranking that earns an invitation (design: gate 14)
  STANDING: 8,            // ... or a place this high in the committee's view of your nation (about 17 players a gender)
};
// National contract tiers by the committee's view of you (0 = the best of your nation).
export const TIERS = [
  { id: 'A', upTo: 1, weekly: 1500, words: 'one of the two best players in the country' },
  { id: 'B', upTo: 3, weekly: 1000, words: 'a regular in the squad' },
  { id: 'C', upTo: 5, weekly: 700, words: 'on the edge of the squad' },
  { id: 'D', upTo: 7, weekly: 400, words: 'a development contract' },
];
export const CONTRACT = { LOSE_AT: 10, REVIEW_WEEK: CALENDAR.SEASON_END_WEEK, DUTIES: ['Every national camp and tour you are picked for', 'Two federation days a season (clinics, photos)', 'The federation’s kit at national events'] };

export const tierOfStanding = (s) => (s < 0 ? null : TIERS.find((t) => s <= t.upTo) || null);
const nationName = (c) => NATIONS[c.me.nation]?.name || c.me.nation;
export const ncName = (career) => `${nationName(career)} National Championship`;
const ncRec = (career) => career.nc || (career.nc = { best: -1, titles: 0, played: 0, seasons: {} });

// ---------------------------------------------------------------- the National Championship
export const ncWeekOf = (season) => absWeek(season, NC.WEEK);
// The next championship week from now (this season's if it is still ahead).
export function nextNcWeek(career) {
  const s = seasonOf(career.week);
  const w = ncWeekOf(s);
  return w >= career.week ? { season: s, week: w } : { season: s + 1, week: ncWeekOf(s + 1) };
}
// Who the federation invites (design §9.11): the regional top 8, an open semi-final in the last year, last year's
// quarter-finalists, or a player the selection committee already rates.
export function invitedNow(career) {
  const why = [];
  const rk = career.circuit ? Ci.myRank(career) : 0;
  if (rk > 0 && rk <= NC.REGIONAL_RANK) why.push(`you are number ${rk} in the ${Ci.regionName(career)} ranking`);
  if ((career.stats?.opensPlayed || 0) > 0 && (career.stats?.bestTopStage ?? -1) >= 3) why.push('you reached an open semi-final'); // in a strong division (4.5 and up)
  const N = ncRec(career);
  if (N.last && N.last.week > career.week - 52 && Ci.stageRankOf(N.last.stage) >= 2) why.push('you reached the quarter-finals last year');
  const st = humanStanding(career);
  if (st >= 0 && st < NC.STANDING) why.push('the selection committee knows your name');
  return { invited: why.length > 0, why };
}
// The field: the best of your nation and gender (the committee's order), filled with new players if the nation is
// small. 31 places and six reserves; you make 32.
function ncField(career) {
  const want = Ci.CIRCUIT.nc.size - 1 + 6; // six reserves: an injured player's place goes to the next in line
  const ids = nationPool(career, career.me.nation, career.me.gender, { withHuman: false }).map((x) => x.id)
    .filter((id) => { const p = career.world.players[id]; return p && !p.retired; }).slice(0, want);
  const r = rngFor(career.seed, 'nc-field', career.week);
  // fill from the regional pool's best, then with new players of a fitting Level
  const extra = (career.circuit?.pool || []).filter((id) => !ids.includes(id)).sort((a, b) => (career.world.players[b]?.level || 0) - (career.world.players[a]?.level || 0));
  while (ids.length < want && extra.length) ids.push(extra.shift());
  while (ids.length < want) ids.push(makePlayer(career.world, r, { nation: career.me.nation, gender: career.me.gender, level: Math.round((3.2 + r() * 1.4) * 100) / 100, age: Math.round(19 + r() * 12) }).id);
  return ids;
}
// The weeks before the championship: the invitation is decided once a season and the event is put on your calendar.
// Returns { season, invited, fresh } when something new happened this week, or null.
export function ensureNC(career) {
  if (!career.circuit) return null;
  const { season, week } = nextNcWeek(career);
  if (week - career.week > NC.AHEAD) return null;
  const N = ncRec(career);
  if (N.seasons[season]) return null;
  const inv = invitedNow(career);
  N.seasons[season] = { invited: inv.invited, why: inv.why, week, stage: null, answered: false };
  if (inv.invited) {
    const id = `nc-${season}`;
    career.circuit.events[id] = { id, kind: 'nc', week, season, name: ncName(career), status: 'upcoming', draw: null, me: null, invited: true, field: ncField(career) };
  }
  return { season, week, invited: inv.invited, fresh: true, everPlayed: N.played > 0 };
}
export const ncEvent = (career, season) => career.circuit?.events[`nc-${season}`] || null;
export function pendingInvite(career) {
  const N = career.nc;
  if (!N) return null;
  for (const [s, x] of Object.entries(N.seasons)) if (x.invited && !x.answered && ncEvent(career, s)?.status === 'upcoming') return { season: +s, ...x };
  return null;
}
// Accept: the entry is paid, a tournament you were entered in that week is withdrawn (fee back).
export function acceptInvite(career, season, api) {
  const ev = ncEvent(career, season), rec = career.nc?.seasons[season];
  if (!ev || !rec) return { ok: false, reason: 'none', message: 'There is no invitation.' };
  const C = career.circuit;
  for (const id of Object.keys(C.entered)) { const e = C.events[id]; if (e && e.week === ev.week && e.id !== ev.id && !e.draw) Ci.withdraw(career, id, api); }
  const r = Ci.enter(career, ev, api, {});
  if (!r.ok) return r;
  rec.answered = 'yes';
  return { ok: true, event: ev };
}
export function declineInvite(career, season) {
  const rec = career.nc?.seasons[season];
  if (!rec) return { ok: false, reason: 'none', message: 'There is no invitation.' };
  rec.answered = 'no';
  const ev = ncEvent(career, season);
  if (ev) ev.declined = true;
  return { ok: true };
}
export const inNcWeek = (career) => { const e = career.circuit && Ci.enteredIn(career); return e && e.kind === 'nc' ? e : null; };

// ---------------------------------------------------------------- the national contract
export function contractOffer(career) {
  const st = humanStanding(career);
  const t = tierOfStanding(st) || TIERS[TIERS.length - 1];
  return { tier: t.id, weekly: t.weekly, words: t.words, duties: CONTRACT.DUTIES, review: `Reviewed at the end of every season (week ${CONTRACT.REVIEW_WEEK}).` };
}
export function signContract(career, { clause = false } = {}) {
  const o = contractOffer(career);
  career.natContract = { tier: o.tier, weekly: clause ? Math.round(o.weekly * 0.9) : o.weekly, clause, since: career.week, season: seasonOf(career.week), reviews: 0 };
  return { ok: true, contract: career.natContract };
}
// Paid every week while it runs (index.js advanceWeek).
export const weeklyPay = (career) => (career.natContract && !career.retired ? career.natContract.weekly : 0);
// The season-end review: the tier follows the committee's view; far enough down and the contract is gone. A review
// clause softens a fall to one tier. Returns { kept, lost, from, to } or null when there is no contract or no review.
export function review(career) {
  const K = career.natContract;
  if (!K || weekOfSeason(career.week) !== CONTRACT.REVIEW_WEEK || K.reviewedSeason === seasonOf(career.week)) return null;
  K.reviewedSeason = seasonOf(career.week);
  K.reviews++;
  const st = humanStanding(career);
  const from = K.tier;
  if (st < 0 || st >= CONTRACT.LOSE_AT) {
    if (K.clause && from !== 'D') { K.tier = 'D'; K.weekly = TIERS[3].weekly; return { kept: true, lost: false, from, to: 'D', saved: true }; }
    career.natContract = null;
    career.natLost = { week: career.week, from };
    return { kept: false, lost: true, from, to: null };
  }
  let t = tierOfStanding(st) || TIERS[3];
  if (K.clause) { const i = TIERS.findIndex((x) => x.id === from); if (TIERS.indexOf(t) > i + 1) t = TIERS[i + 1]; }
  K.tier = t.id; K.weekly = t.weekly;
  return { kept: true, lost: false, from, to: t.id };
}
// You stop representing your country (design §9.12): the contract ends, the committee stops picking you.
export function walkAway(career) {
  career.natContract = null;
  career.natWalked = { week: career.week };
  return { ok: true };
}
export function comeBack(career) {
  career.natWalked = null;
  career.natLost = null;
  return { ok: true };
}
// May the committee pick you? (index.js passes this to national.js selectSquads.)
export const availableForCountry = (career) => !career.natWalked;

// ---------------------------------------------------------------- what the screens show
export function view(career) {
  const N = career.nc;
  const nx = nextNcWeek(career);
  const rec = N?.seasons[nx.season];
  const ev = ncEvent(career, nx.season);
  const K = career.natContract;
  return {
    nc: {
      name: ncName(career), inWeeks: nx.week - career.week, week: nx.week,
      status: !rec ? 'later' : !rec.invited ? 'not-invited' : rec.answered === 'yes' ? (ev?.status === 'done' ? 'played' : 'entered') : rec.answered === 'no' ? 'declined' : 'invited',
      best: N && N.best >= 0 ? Ci.STAGE_WORDS[['R32', 'R16', 'QF', 'SF', 'F', 'W'][N.best]] : null, titles: N?.titles || 0,
    },
    contract: K ? { tier: K.tier, weekly: K.weekly, clause: K.clause, words: TIERS.find((t) => t.id === K.tier)?.words } : null,
    caps: career.me.caps || 0, walked: !!career.natWalked, lost: !!career.natLost,
  };
}

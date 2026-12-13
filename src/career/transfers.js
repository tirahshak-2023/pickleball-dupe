// Career transfers and the market: how much the market wants the athlete
// (the hidden "draw", never shown; only its effects are: pay, sponsors and
// which matches they get), club interest, trials, direct offers to a free
// agent, the end-of-season offers (more pay, or face of the club) and the
// renewal, and the off-season moves of the computer players. Leaving a club
// is always the player's choice; a renewal never lowers pay, and an
// unanswered renewal means staying.
import { rngFor, round2, clamp, weeklyPay, shuffle, isOut, NATIONS } from './world.js';
import { CALENDAR } from './calendar.js';
import { rankOf, personOf, stageRank } from './tour.js';
import { clubOf, humanClub, CLUB } from './clubs.js';
import { agentPerks } from './agents.js';

export const TRANSFERS = {
  DRAW_SMOOTH: 0.25,        // share of the gap to its target the draw closes each week
  DRAW_LEVEL: 7,            // draw per Career Level above 2
  DRAW_RANK: [[10, 22], [30, 14], [100, 6]], // [best ranking up to, draw]
  DRAW_TITLE: 4,            // per title this season ...
  DRAW_TITLES_CAP: 20,      // ... up to this
  DRAW_CAP: 0.5,            // per national cap ...
  DRAW_CAPS_CAP: 8,         // ... up to this
  DRAW_FACE: 8,             // the face of a club
  DRAW_SPONSOR: 2,          // per sponsor deal
  DRAW_YOUNG: [23, 4],      // [up to age, draw]
  DRAW_OLD: [33, -4],       // [from age, draw]
  DRAW_MOOD_DECAY: 0.9,     // story effects on the draw fade by this each week
  WANT_MARGIN: 0.25,        // a club wants a player within this of its weakest squad player of that gender
  TRIAL_MARGIN: 0.35,       // trials go to clubs a little further above
  TRIAL_CLOSE: 8,           // a trial game lost with at least this many points still earns an offer
  PAY_PER_DRAW: 1 / 150,    // pay rises with the draw
  FACE_DRAW: 60,            // draw from which "face of the club" offers come
  RENEW_RAISE: 0.05,        // a club that likes you adds this on renewal (never less than now)
  KEEP_REL: -35,            // a manager's relationship at or below which the club lets your contract run out ...
  KEEP_MARGIN: 0.5,         // ... or a Level this far below the squad's weakest player
  RENEW_REL: 15,            // relationship with management from which the raise comes
  SEASONS: [1, 3],          // contract length range (seasons)
  DIRECT_CHANCE: 0.12,      // weekly chance a wanting club calls a free agent ...
  DIRECT_PER_DRAW: 0.003,   // ... more per draw point
  SCOUT_OPENS: 2,           // clubs call a free agent they have seen at this many opens ...
  SCOUT_STAGE: 'QF',        // ... who has reached at least this round
  OFFER_WEEKS: 3,           // weeks an in-season offer stays open
  MAX_OFFERS: 3,            // end-of-season offers at most
  NPC_MOVES: 4,             // computer players moving up a division per league each off-season
};

// ---------------------------------------------------------------- the draw
export function drawTarget(career) {
  const me = career.me;
  let d = Math.max(0, me.level - 2) * TRANSFERS.DRAW_LEVEL;
  const best = Math.min(...['singles', 'doubles', 'mixed'].map((disc) => rankOf(career, 'me', disc).rank || 9999));
  for (const [upTo, v] of TRANSFERS.DRAW_RANK) if (best <= upTo) { d += v; break; }
  d += Math.min(TRANSFERS.DRAW_TITLES_CAP, (me.seasonTitles || 0) * TRANSFERS.DRAW_TITLE);
  d += Math.min(TRANSFERS.DRAW_CAPS_CAP, (me.caps || 0) * TRANSFERS.DRAW_CAP);
  if (me.contract?.face) d += TRANSFERS.DRAW_FACE;
  d += (career.sponsorship?.deals || []).filter((x) => x.status === 'active').length * TRANSFERS.DRAW_SPONSOR;
  if (me.age <= TRANSFERS.DRAW_YOUNG[0]) d += TRANSFERS.DRAW_YOUNG[1];
  if (me.age >= TRANSFERS.DRAW_OLD[0]) d += TRANSFERS.DRAW_OLD[1];
  d += me.drawMood || 0;
  return clamp(d, 0, 100);
}

// The draw moves slowly toward its target; story effects fade.
export function updateDraw(career, storyDelta = 0) {
  const me = career.me;
  me.drawMood = round2((me.drawMood || 0) * TRANSFERS.DRAW_MOOD_DECAY + storyDelta);
  me.draw = round2(clamp((me.draw || 0) + (drawTarget(career) - (me.draw || 0)) * TRANSFERS.DRAW_SMOOTH, 0, 100));
  return me.draw;
}

// ---------------------------------------------------------------- club interest
function weakestLevel(career, club, gender) {
  const levels = club.squad.filter((id) => id !== 'me').map((id) => personOf(career, id)).filter((p) => p && p.gender === gender).map((p) => p.level);
  return levels.length ? Math.min(...levels) : 0;
}
export function clubWants(career, club, margin = TRANSFERS.WANT_MARGIN) {
  if (club.id === career.me.club) return false;
  if (club.squad.length >= CLUB.SQUAD_MAX) return false;
  return career.me.level >= weakestLevel(career, club, career.me.gender) - margin;
}

// The pay a club offers, with the draw and the agent's work in it.
export function offerPay(career, club, face = false, season) {
  const perks = agentPerks(career, season);
  const base = weeklyPay(career.me.level, club.division);
  return Math.round(base * (1 + (career.me.draw || 0) * TRANSFERS.PAY_PER_DRAW) * (1 + perks.payBoost) * (face ? CLUB.FACE_PAY : 1) / 10) * 10;
}

function offerCard(career, club, { pay, seasons, face, kind, season }) {
  const div = career.world.leagues[club.league].divisions[club.division];
  return {
    kind, title: kind === 'renewal' ? `${club.name} offer you a new contract` : face ? `${club.name} want you as the face of the club` : `${club.name} make you an offer`,
    text: `${pay} a week for ${seasons} season${seasons > 1 ? 's' : ''} in the ${div.name} division of the ${career.world.leagues[club.league].name}${face ? ', as the face of the club' : ''}.`,
    data: { club: club.id, pay, until: season + seasons - (kind === 'renewal' ? 0 : 1), seasons, face, division: club.division },
  };
}

const clubsByFit = (career) => Object.values(career.world.clubs).sort((a, b) => {
  const home = NATIONS[career.me.nation].region;
  return (b.league === home) - (a.league === home) || a.division - b.division || (a.id < b.id ? -1 : 1);
});

// A free agent's direct offer from a club that wants them (the weekly roll).
export function directOffer(career, season) {
  if (career.me.club) return null;
  if (career.stats.opensPlayed < TRANSFERS.SCOUT_OPENS || career.stats.bestStage < stageRank(TRANSFERS.SCOUT_STAGE)) return null;
  const r = rngFor(career.seed, 'direct-offer', career.week);
  const wanting = clubsByFit(career).filter((c) => clubWants(career, c));
  if (!wanting.length) return null;
  if (r() >= TRANSFERS.DIRECT_CHANCE + (career.me.draw || 0) * TRANSFERS.DIRECT_PER_DRAW) return null;
  // the best division that wants them, home league first
  const best = wanting.filter((c) => c.division === Math.min(...wanting.map((x) => x.division)));
  const club = best[Math.floor(r() * best.length)];
  const seasons = TRANSFERS.SEASONS[0] + Math.floor(r() * (TRANSFERS.SEASONS[1] - TRANSFERS.SEASONS[0] + 1));
  return { ...offerCard(career, club, { pay: offerPay(career, club, false, season), seasons, face: false, kind: 'club', season }), weeks: TRANSFERS.OFFER_WEEKS };
}

// An agent's league lead: a trial with a club the athlete is close to.
export function trialOffer(career) {
  if (career.me.club) return null;
  const r = rngFor(career.seed, 'trial', career.week);
  const near = clubsByFit(career).filter((c) => clubWants(career, c, TRANSFERS.TRIAL_MARGIN));
  if (!near.length) return null;
  const club = near[Math.floor(r() * Math.min(3, near.length))];
  return {
    kind: 'trial', title: `A trial with ${club.name}`, text: `${club.name} will look at you in a practice game against one of their squad next week.`,
    data: { club: club.id }, weeks: 2,
  };
}

// The squad player who plays the trial game: the weakest of the athlete's gender.
export function trialOpponent(career, clubId) {
  const club = clubOf(career, clubId);
  const list = club.squad.filter((id) => id !== 'me').map((id) => personOf(career, id)).filter((p) => p && p.gender === career.me.gender && !isOut(p)).sort((a, b) => a.level - b.level);
  return list[0]?.id || null;
}

// A trial won (or lost by a little) earns a contract offer.
export function trialVerdict(career, trial, { won, pointsFor }, season) {
  const club = clubOf(career, trial.club);
  if (!club || !(won || pointsFor >= TRANSFERS.TRIAL_CLOSE)) return null;
  return { ...offerCard(career, club, { pay: offerPay(career, club, false, season), seasons: 1, face: false, kind: 'club', season }), weeks: TRANSFERS.OFFER_WEEKS };
}

// ---------------------------------------------------------------- the end of the season
// The renewal (if the contract ends this season) and offers from other clubs:
// more pay, or the face of the club. relManager: how the manager feels about
// the athlete (-100..100). Returns offer cards.
export function seasonEndOffers(career, season, relManager = 0) {
  const r = rngFor(career.seed, 'season-offers', season);
  const out = [];
  const club = humanClub(career);
  const now = career.me.contract?.pay || 0;
  // the club decides whether it wants you for another contract (hidden until the season's end):
  // a manager who has fallen out with you, or a squad that has outgrown you, lets the contract run out
  const keep = club && relManager > TRANSFERS.KEEP_REL && career.me.level >= weakestLevel(career, club, career.me.gender) - TRANSFERS.KEEP_MARGIN;
  if (club && career.me.contract.until <= season && !keep) out.push({ kind: 'released', club: club.name });
  if (club && career.me.contract.until <= season && keep) {
    const happy = relManager >= TRANSFERS.RENEW_REL;
    const pay = Math.max(now, Math.round(offerPay(career, club, !!career.me.contract.face, season + 1) / 10) * 10, Math.round(now * (1 + (happy ? TRANSFERS.RENEW_RAISE : 0))));
    out.push({ ...offerCard(career, club, { pay, seasons: 2, face: !!career.me.contract.face, kind: 'renewal', season: season + 1 }), weeks: 2, auto: 'accept' });
  }
  const count = Math.min(TRANSFERS.MAX_OFFERS, Math.floor((career.me.draw || 0) / 25) + (club ? 0 : 1));
  const wanting = shuffle(r, clubsByFit(career).filter((c) => clubWants(career, c)));
  for (const c of wanting) {
    if (out.filter((o) => o.kind === 'club').length >= count) break;
    const face = (career.me.draw || 0) >= TRANSFERS.FACE_DRAW && career.me.level >= Math.max(...c.squad.map((id) => personOf(career, id)).filter((p) => p && p.gender === career.me.gender).map((p) => p.level), 0);
    const pay = offerPay(career, c, face, season + 1);
    // only offers worth making: more pay, or the face of the club
    if (club && pay <= now && !face) continue;
    const seasons = TRANSFERS.SEASONS[0] + Math.floor(r() * (TRANSFERS.SEASONS[1] - TRANSFERS.SEASONS[0] + 1));
    out.push({ ...offerCard(career, c, { pay, seasons, face, kind: 'club', season: season + 1 }), weeks: 2 });
  }
  return out;
}

// ---------------------------------------------------------------- the computer players' moves
// The off-season: strong Challenger players move up, squads are filled from
// free agents (home region first), contracts are renewed.
export function npcTransfers(career, season) {
  const world = career.world;
  const r = rngFor(career.seed, 'npc-transfers', season);
  const moves = [];
  const genderCount = (club, g) => club.squad.filter((id) => personOf(career, id)?.gender === g).length;
  const need = { m: 4, f: 4 };
  for (const league of Object.values(world.leagues)) {
    const [prem, chal] = league.divisions.map((d) => d.clubs.map((id) => world.clubs[id]));
    for (const g of ['m', 'f']) {
      const premWeak = prem.flatMap((c) => c.squad.filter((id) => id !== 'me').map((id) => personOf(career, id)).filter((p) => p?.gender === g)).sort((a, b) => a.level - b.level);
      const chalStrong = chal.flatMap((c) => c.squad.filter((id) => id !== 'me').map((id) => personOf(career, id)).filter((p) => p?.gender === g)).sort((a, b) => b.level - a.level);
      for (let i = 0; i < TRANSFERS.NPC_MOVES / 2 && i < premWeak.length && i < chalStrong.length; i++) {
        const up = chalStrong[i], down = premWeak[i];
        if (up.level <= down.level + 0.15) break;
        const cu = world.clubs[up.club], cd = world.clubs[down.club];
        cu.squad = cu.squad.filter((id) => id !== up.id).concat(down.id);
        cd.squad = cd.squad.filter((id) => id !== down.id).concat(up.id);
        up.club = cd.id; down.club = cu.id;
        up.contract = { pay: weeklyPay(up.level, cd.division), until: season + 1 + Math.floor(r() * 2) };
        down.contract = { pay: weeklyPay(down.level, cu.division), until: season + 1 + Math.floor(r() * 2) };
        moves.push({ id: up.id, from: cu.id, to: cd.id }, { id: down.id, from: cd.id, to: cu.id });
      }
    }
  }
  // fill every squad to four men and four women
  const free = Object.values(world.players).filter((p) => !p.club).sort((a, b) => b.level - a.level || (a.id < b.id ? -1 : 1));
  const clubs = Object.values(world.clubs).sort((a, b) => a.division - b.division || (a.id < b.id ? -1 : 1));
  for (const club of clubs) {
    for (const g of ['m', 'f']) {
      while (genderCount(club, g) < need[g]) {
        const home = NATIONS[club.nation].region;
        const i = free.findIndex((p) => p.gender === g && NATIONS[p.nation].region === home);
        const j = i >= 0 ? i : free.findIndex((p) => p.gender === g);
        if (j < 0) break;
        const p = free.splice(j, 1)[0];
        club.squad.push(p.id);
        p.club = club.id;
        p.contract = { pay: weeklyPay(p.level, club.division), until: season + 1 + Math.floor(r() * 2) };
        moves.push({ id: p.id, from: null, to: club.id });
      }
    }
  }
  // renew contracts that end
  for (const p of Object.values(world.players)) if (p.club && p.contract && p.contract.until <= season) p.contract = { pay: weeklyPay(p.level, world.clubs[p.club].division), until: season + 1 + Math.floor(r() * 3) };
  return moves;
}

export { CALENDAR };

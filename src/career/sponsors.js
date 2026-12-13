// Career sponsors: invented brands (src/career/names.js) offer deals once the
// market wants the athlete (the hidden draw), sooner with a Standard or Elite
// agent. A deal pays money through the season and may give gear, and it
// carries obligations: sponsor appearances (a daytime activity), wearing the
// kit, and results. Missed appearances bring warnings and then the end of
// the deal (and a dent in the draw); results met bring a bonus and a renewal.
// Gear effects are small and capped: money never buys skill.
import { rngFor, round2, clamp, pickWeighted } from './world.js';
import { CALENDAR } from './calendar.js';
import { stageRank } from './tour.js';

export const SPONSORS = {
  MIN_DRAW: 30,             // brands start calling at this draw
  OFFER_CHANCE: 0.06,       // weekly chance of an offer at that draw
  OFFER_PER_DRAW: 0.004,    // more per draw point above it
  AGENT_MULT: { none: 1, basic: 1, standard: 1.6, elite: 2.6 }, // agents bring more offers
  MAX_DEALS: 3,             // deals at once (one per category)
  VALUE: { 1: 2500, 2: 7000, 3: 18000 },  // season money by brand tier at draw 50
  VALUE_PER_DRAW: 0.02,     // value change per draw point from 50
  VALUE_MIN: 0.4,           // never below this share of the base value
  ADVERTISING: 1.5,         // advertising deals (Elite agents) pay this much more, with an extra appearance
  APPEARANCES: { 1: 2, 2: 3, 3: 5 },     // appearance days per season by brand tier
  RESULT_STAGE: { 1: 'QF', 2: 'SF', 3: 'F' }, // results obligation: reach this round ...
  RESULT_COUNT: 2,          // ... in this many opens during the deal
  CHECK_EVERY: 12,          // weeks between appearance checks
  WARNINGS: 2,              // warnings before a deal is ended
  RESULT_BONUS: 0.25,       // bonus share of the value when results are met
  BREACH_DRAW: -6,          // draw lost when a brand ends a deal
  OFFER_WEEKS: 2,           // weeks an offer stays open
  GEAR: {                   // small, capped effects of sponsor gear on the match modifiers
    paddle: { power: 1.01, quality: 1.01 }, shoes: { grip: 1.02 }, kit: { recovery: 1.01 }, band: { strain: 0.98 },
  },
};

export function freshSponsorship() {
  return { v: 1, deals: [], history: [], nextId: 1 };
}

const active = (career) => (career.sponsorship?.deals || []).filter((d) => d.status === 'active');
export const activeDeals = active;

// Value of a deal for this brand at the athlete's draw.
function dealValue(brand, draw, advertising) {
  const base = SPONSORS.VALUE[brand.tier];
  const k = Math.max(SPONSORS.VALUE_MIN, 1 + (draw - 50) * SPONSORS.VALUE_PER_DRAW);
  return Math.round(base * k * (advertising ? SPONSORS.ADVERTISING : 1) / 50) * 50;
}

// The week's offer, if a brand calls. opts: { agentTier, lead }.
// Returns an offer card (for career.offers) or null.
export function sponsorOffer(career, { agentTier = null, lead = false, advertising = false } = {}) {
  const draw = career.me.draw || 0;
  if (active(career).length >= SPONSORS.MAX_DEALS) return null;
  if (draw < SPONSORS.MIN_DRAW && !lead) return null;
  const r = rngFor(career.seed, 'sponsor-offer', career.week);
  const chance = (SPONSORS.OFFER_CHANCE + Math.max(0, draw - SPONSORS.MIN_DRAW) * SPONSORS.OFFER_PER_DRAW) * SPONSORS.AGENT_MULT[agentTier || 'none'];
  if (!lead && r() >= chance) return null;
  const taken = new Set(active(career).map((d) => d.category));
  const brands = Object.values(career.world.sponsors).filter((b) => !taken.has(b.category));
  if (!brands.length) return null;
  // bigger brands want bigger names
  const weights = brands.map((b) => (b.tier === 3 ? Math.max(0, draw - 45) : b.tier === 2 ? Math.max(0.5, draw - 30) : 10) + 0.1);
  const brand = brands[pickWeighted(r, weights)];
  const value = dealValue(brand, draw, advertising);
  const appearances = SPONSORS.APPEARANCES[brand.tier] + (advertising ? 1 : 0);
  const stage = SPONSORS.RESULT_STAGE[brand.tier];
  return {
    kind: 'sponsor', title: `${brand.name} would like to sponsor you`,
    text: `${value} over the season${brand.gear ? ', plus their gear' : ''}. In return: ${appearances} appearance days, ${brand.gear ? 'their kit in your matches' : 'their name on your kit'}, and reaching the ${stage} in ${SPONSORS.RESULT_COUNT} opens.`,
    data: { sponsor: brand.id, name: brand.name, category: brand.category, gear: brand.gear, value, appearances, stage, advertising, tier: brand.tier },
    weeks: SPONSORS.OFFER_WEEKS,
  };
}

// Sign the deal: it runs to the end of the season.
export function acceptSponsor(career, data, seasonEndWeek) {
  const s = career.sponsorship;
  if (active(career).some((d) => d.category === data.category)) return { ok: false, reason: 'category', message: 'You already have a sponsor of that kind.' };
  if (active(career).length >= SPONSORS.MAX_DEALS) return { ok: false, reason: 'full', message: 'You have as many sponsors as you can serve.' };
  const weeks = Math.max(4, seasonEndWeek - career.week);
  const deal = {
    id: `deal${s.nextId++}`, sponsor: data.sponsor, name: data.name, category: data.category, gear: data.gear || null, tier: data.tier,
    value: data.value, weekly: round2(data.value / weeks), paid: 0, start: career.week, end: seasonEndWeek, advertising: !!data.advertising,
    obligations: { appearances: { need: data.appearances, done: 0 }, kit: true, results: { stage: data.stage, need: SPONSORS.RESULT_COUNT, done: 0 } },
    warnings: 0, nextCheck: career.week + SPONSORS.CHECK_EVERY, status: 'active',
  };
  s.deals.push(deal);
  return { ok: true, deal };
}

// A sponsor appearance day: credited to the deal that needs it most.
export function noteAppearance(career) {
  const list = active(career).filter((d) => d.obligations.appearances.done < d.obligations.appearances.need)
    .sort((a, b) => (b.obligations.appearances.need - b.obligations.appearances.done) - (a.obligations.appearances.need - a.obligations.appearances.done));
  if (list[0]) list[0].obligations.appearances.done++;
  return list[0] || null;
}

// A round reached at an open counts for every deal that asks for it.
export function noteResult(career, stage) {
  for (const d of active(career)) if (stageRank(stage) >= stageRank(d.obligations.results.stage)) d.obligations.results.done++;
}

// One week of the deals: pay, appearance checks, warnings, the end of a deal.
// Returns { money, draw, events: [{ kind, text }], offers: [card] }.
export function sponsorWeek(career) {
  const out = { money: 0, draw: 0, events: [], offers: [] };
  for (const d of active(career)) {
    const pay = Math.min(d.weekly, d.value - d.paid);
    d.paid = round2(d.paid + pay);
    out.money += pay;
    if (career.week >= d.nextCheck && career.week < d.end) {
      d.nextCheck = career.week + SPONSORS.CHECK_EVERY;
      const share = (career.week - d.start) / Math.max(1, d.end - d.start);
      const due = Math.floor(d.obligations.appearances.need * share);
      if (d.obligations.appearances.done < due) {
        d.warnings++;
        if (d.warnings >= SPONSORS.WARNINGS) {
          d.status = 'terminated';
          out.draw += SPONSORS.BREACH_DRAW;
          out.events.push({ kind: 'sponsor-ended', text: `${d.name} has ended your deal: the appearance days were not done.` });
        } else out.events.push({ kind: 'sponsor-warning', text: `${d.name} reminds you about your appearance days.` });
      }
    }
    if (career.week >= d.end && d.status === 'active') {
      d.status = 'ended';
      const met = d.obligations.results.done >= d.obligations.results.need;
      const apps = d.obligations.appearances.done >= d.obligations.appearances.need;
      if (met) { const bonus = Math.round(d.value * SPONSORS.RESULT_BONUS); out.money += bonus; out.events.push({ kind: 'sponsor-bonus', text: `${d.name} pays a results bonus of ${bonus}.` }); }
      out.events.push({ kind: 'sponsor-done', text: `Your season with ${d.name} is over${apps && met ? ', and they want to go again.' : '.'}` });
      if (apps && met) out.offers.push({ renew: d.sponsor });
    }
  }
  const s = career.sponsorship;
  for (const d of s.deals.filter((x) => x.status !== 'active')) s.history.push({ name: d.name, start: d.start, end: d.end, status: d.status });
  s.deals = s.deals.filter((x) => x.status === 'active');
  if (s.history.length > 20) s.history.splice(0, s.history.length - 20);
  out.money = Math.round(out.money);
  return out;
}

// Small gear effects from sponsor kit (applied to the match modifiers).
export function gearModifiers(career) {
  const out = { power: 1, quality: 1, grip: 1, recovery: 1, strain: 1 };
  for (const d of active(career)) {
    const g = SPONSORS.GEAR[d.gear];
    if (!g) continue;
    for (const [k, v] of Object.entries(g)) out[k] = round2(out[k] * v);
  }
  return out;
}

// A sponsor's kit colours for the athlete, from their brand (kit obligation).
export function sponsorKit(career) {
  const apparel = active(career).find((d) => d.gear === 'kit');
  if (!apparel) return null;
  const r = rngFor(career.seed, 'kit', apparel.sponsor);
  const colours = ['#e2432a', '#ff8c42', '#ffd23f', '#3b8f5a', '#14a39a', '#1e66f5', '#6b4bd8', '#1c2433', '#111111'];
  const top = colours[Math.floor(r() * colours.length)];
  return { top, shorts: top === '#1c2433' ? '#ffffff' : '#1c2433', brand: apparel.name };
}

export function sponsorView(career) {
  return active(career).map((d) => ({
    id: d.id, name: d.name, category: d.category, value: d.value, paid: Math.round(d.paid), endsWeek: d.end,
    appearances: { ...d.obligations.appearances }, results: { ...d.obligations.results }, warnings: d.warnings,
  }));
}

export { CALENDAR, clamp };

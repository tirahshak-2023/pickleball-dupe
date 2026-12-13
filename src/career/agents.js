// Career agents: named computer characters who represent the athlete for a
// once-a-season subscription in three tiers. Basic handles registration and
// paperwork (cheaper entries and travel). Standard adds league leads (club
// trials), contract work (better pay) and sponsor leads. Elite adds the best
// pay, advertising deals and a Pro wildcard each season. Opens can always be
// entered alone; a league place needs an agent's lead or a direct club offer.
// Agents advise in their own voice; the player decides.
import { rngFor, round2, clamp, nameOf } from './world.js';

export const AGENTS = {
  TIERS: {
    basic: { name: 'Basic', fee: 400, commission: 0.04, minDraw: 0, minLevel: 0, paperwork: 0.1, leads: 0, sponsorLeads: 0, payBoost: 0, wildcards: 0, advertising: false },
    standard: { name: 'Standard', fee: 2200, commission: 0.08, minDraw: 22, minLevel: 3.5, paperwork: 0.1, leads: 0.3, sponsorLeads: 0.08, payBoost: 0.1, wildcards: 0, advertising: false },
    elite: { name: 'Elite', fee: 9000, commission: 0.12, minDraw: 55, minLevel: 5.0, paperwork: 0.1, leads: 0.5, sponsorLeads: 0.2, payBoost: 0.25, wildcards: 1, advertising: true },
  },
  STYLE_FEE: { steady: 1, hustler: 1.15, mentor: 0.9 },        // fee multiplier by the agent's style
  STYLE_COMMISSION: { steady: 1, hustler: 1.2, mentor: 0.85 }, // commission multiplier by style
};
export const TIER_ORDER = ['basic', 'standard', 'elite'];
export const tierRank = (t) => TIER_ORDER.indexOf(t);

const agentPerson = (career, id) => career.world.people[id] || null;

// The current agent, if the subscription covers this season.
export function currentAgent(career, season) {
  const a = career.agent;
  return a && a.season === season ? a : null;
}

// Perks of the current subscription (all zero without an agent).
export function agentPerks(career, season) {
  const a = currentAgent(career, season);
  if (!a) return { tier: null, paperwork: 0, leads: 0, sponsorLeads: 0, payBoost: 0, wildcards: 0, commission: 0, advertising: false };
  const T = AGENTS.TIERS[a.tier];
  return { tier: a.tier, paperwork: T.paperwork, leads: T.leads, sponsorLeads: T.sponsorLeads, payBoost: T.payBoost, wildcards: T.wildcards, commission: a.commission, advertising: T.advertising };
}

const PITCH = {
  steady: 'I keep things simple: the right paperwork, fair deals, no surprises.',
  hustler: 'I get you seen. Bigger stages, bigger money, more doors.',
  mentor: 'I look after the long game: the right club, the right minutes, your body.',
};

// The agents on the market and whether each would take the athlete on.
export function agentList(career, season) {
  const draw = career.me.draw || 0;
  return career.world.agents.map((id) => {
    const q = agentPerson(career, id);
    const T = AGENTS.TIERS[q.tier];
    const willing = draw >= T.minDraw && career.me.level >= T.minLevel;
    return {
      id, name: q.name, agency: q.agency, tier: q.tier, tierName: T.name, style: q.style,
      fee: Math.round(T.fee * AGENTS.STYLE_FEE[q.style] / 10) * 10,
      commission: round2(T.commission * AGENTS.STYLE_COMMISSION[q.style]),
      willing, current: currentAgent(career, season)?.id === id, pitch: PITCH[q.style],
    };
  });
}

// Sign (or renew) for this season. The fee is paid now; the subscription
// runs to the end of the season. Returns { ok, cost, agent } or an error.
export function signAgent(career, agentId, season, money) {
  const a = agentList(career, season).find((x) => x.id === agentId);
  if (!a) return { ok: false, reason: 'unknown', message: 'That agent is not on the market.' };
  if (!a.willing) return { ok: false, reason: 'unwilling', message: `${a.name} does not take on players at your stage yet.` };
  if (a.current) return { ok: false, reason: 'signed', message: `${a.name} already represents you this season.` };
  if (money < a.fee) return { ok: false, reason: 'money', message: `${a.name}'s fee is ${a.fee} for the season. You do not have enough money.` };
  career.agent = { id: a.id, tier: a.tier, season, fee: a.fee, commission: a.commission, signed: career.week, style: a.style };
  return { ok: true, cost: a.fee, agent: a };
}

// An agent's advice on a decision, in their own voice. Advice only.
// offer: { kind, data }
export function agentAdvice(career, season, offer) {
  const a = currentAgent(career, season);
  if (!a) return null;
  const who = nameOf(career.world, a.id);
  const d = offer.data || {};
  if (offer.kind === 'club' || offer.kind === 'renewal') {
    const now = career.me.contract?.pay || 0;
    if (a.style === 'hustler') return `${who}: ${d.pay > now ? 'More money and a bigger stage. Take it.' : 'Not enough money in it for me to get excited.'}`;
    if (a.style === 'mentor') return `${who}: ${d.division === 0 ? 'A Premier squad will test you. Make sure you will get minutes.' : 'Regular minutes at your level are worth a lot right now.'}`;
    return `${who}: ${d.pay >= now ? 'Fair terms, and the paperwork is clean.' : 'Less than you earn now; only for a good reason.'}`;
  }
  if (offer.kind === 'sponsor') {
    if (a.style === 'hustler') return `${who}: Every brand helps your profile. Sign it.`;
    if (a.style === 'mentor') return `${who}: Count the appearance days before you sign; rest matters too.`;
    return `${who}: The obligations are manageable if you plan your weeks.`;
  }
  if (offer.kind === 'trial') return `${who}: A trial is a foot in the door. Play it like a match.`;
  return null;
}

// The week's leads from the agent: a club trial while the athlete has no club
// (Standard and Elite), and sponsor leads. Returns { trial: bool, sponsor: bool }.
export function agentLeads(career, season) {
  const perks = agentPerks(career, season);
  const r = rngFor(career.seed, 'agent-leads', career.week);
  const trial = !career.me.club && perks.leads > 0 && r() < perks.leads;
  const sponsor = perks.sponsorLeads > 0 && r() < perks.sponsorLeads;
  return { trial, sponsor };
}

// What the athlete sees about their agent.
export function agentView(career, season) {
  const a = currentAgent(career, season);
  if (!a) return { agent: null, lapsed: !!career.agent };
  const q = agentPerson(career, a.id);
  return { agent: { id: a.id, name: q.name, agency: q.agency, tier: a.tier, tierName: AGENTS.TIERS[a.tier].name, style: a.style, commission: a.commission, season: a.season } };
}

export { clamp };

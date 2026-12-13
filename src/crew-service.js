// Crews, follow and invites: one pure, DOM-free service that holds the shared
// state and every rule. The SAME code runs on the game server
// (server/crews.js) and in the browser's local-first mode
// (src/crew-client.js). Every method returns { ok: true, ... } or
// { ok: false, reason, message }; nothing throws for a rule break.
//
// Rules (Owner decisions; meta-game design 8.6 and 8.7):
//  - Crews are on the Quick Play side only. Career never touches them.
//  - Size 15 to 20 by default (the Captain picks, free); more slots cost Coins.
//  - Join: open, by request (the Captain or a Vice Captain decides), by invite.
//    A member may leave; the Captain or a Vice Captain may remove one.
//    Leavers keep their own earnings (payouts and awards belong to the person).
//  - Roles: Captain, Vice Captain, Treasurer, Coach, Analyst, Member; one
//    person may hold several. If nobody holds a role, the Captain covers it,
//    except the Treasurer's signature on a spend.
//  - Treasury, Coins only: every spend is raised by the Captain or a Treasurer
//    and paid only when the Captain AND a Treasurer (two different people)
//    have signed it. Uses: tournament entry, upgrades (slots, locker), banner
//    and kit colours, practice courts, training week, gear for loans, prize
//    bonuses. Nothing else, and never a travel fund.
//  - Competition: crew battles, tournaments of 3 to 8 crews, member-vs-member
//    matches and practice inside the crew, each in a time window that every
//    side agreed on, never one exact time. Practice never moves Level.
//  - Follow is one-way and waits for the other player's accept; accepting
//    offers a follow back. Match invites go only to players you follow.
//  - No chat: the only text stored is names and tags, which are cleaned.
import { BY_ID } from './gear.js';
import { LADDERS, cleanName, cleanTag, cleanLevel } from './social/util.js';
import { cleanLook, cleanLevels, topLevel, profileCard, friendCode, STYLES, STYLE_NAMES } from './social/cards.js';
import {
  LINE_SETS, LENGTHS, LIVE_FORMAT, lineSize, ladderOf, simLine, lineRng, checkGames, fillLineup, makeFixture,
  roundRobin, knockoutPairs, fixtureOutcome, standings, rewardPlan, duelPlan, teamLevel, lineSpec, friendlySpec, ARENA_FOR, scoutEdge,
} from './social/battle.js';

export { friendCode, cleanName, cleanTag };

export const STATE_VERSION = 2;

export const ROLES = ['captain', 'vice', 'treasurer', 'coach', 'analyst', 'member'];
export const ROLE_NAMES = { captain: 'Captain', vice: 'Vice Captain', treasurer: 'Treasurer', coach: 'Coach', analyst: 'Analyst', member: 'Member' };
export const ROLE_BLURB = {
  captain: 'Recruits, sets the joining rules, signs every spend with a Treasurer, removes members.',
  vice: 'Answers join requests and removes members.',
  treasurer: 'Raises and signs spends with the Captain, and lends the crew\'s gear.',
  coach: 'Sets the match windows and picks the lineups.',
  analyst: 'Scouts rival crews and sets the crew\'s scouting focus.',
  member: 'Plays for the crew.',
};
// What each role may do. The service checks these; the UI reads view().me.can.
export const PERMS = {
  recruit: ['captain'],
  decideRequest: ['captain', 'vice'],
  setPolicy: ['captain'],
  setSize: ['captain'],
  assignRoles: ['captain'],
  remove: ['captain', 'vice'],
  raiseSpend: ['captain', 'treasurer'],
  gearLoans: ['treasurer'],
  schedule: ['coach'],
  lineup: ['coach'],
  scout: ['analyst'],
};

export const POLICIES = { open: 'Open', request: 'By request', invite: 'Invite only' };
export const EMBLEMS = ['bolt', 'paddle', 'oak', 'wave', 'peak', 'star', 'flame', 'anchor'];
export const SCOUT_FOCUS = STYLES;
export const EVENT_KINDS = { battle: 'Crew battle', tournament: 'Crew tournament', duel: 'Member match', practice: 'Practice session' };
export const SPEND_KINDS = {
  entry: 'Tournament entry',
  slot: 'Extra member slot',
  locker: 'Bigger gear locker',
  banner: 'Banner and kit colours',
  court: 'Practice courts',
  training: 'Training week',
  gear: 'Gear for loans',
  bonus: 'Prize bonus',
};
export const INVITE_KINDS = { friendly: 'a friendly', partner: 'play as doubles partners', line: 'your crew match' };

export const LIMITS = {
  minCap: 15, defaultCap: 20, freeCap: 20, maxCap: 30, // members: the Captain picks 15 to 20 free, slots above cost Coins
  slotPrice: 400, slotStep: 100, // Coins for an extra slot: 400, then 100 more for each one after
  lockerStart: 8, lockerStep: 4, lockerMax: 20, lockerPrice: 500, // gear locker spaces and the upgrade price
  bannerPrice: 200, courtPrices: [800, 1600, 3200], trainingWeekPrice: 600, trainingWeekDays: 7,
  gearPrices: { common: 300, rare: 900, epic: 2400, legendary: 6000 }, // crew locker gear by rarity
  bonusMax: 2000, bonusPeople: 20, // a prize bonus: most per person, most people
  entryTiers: [0, 100, 250, 500], // tournament entry Coins a host can set
  maxPending: 12, // spends waiting for signatures at once
  depositMax: 100_000,
  loansPerMember: 1, loanDaysMax: 30,
  windowMin: 3_600_000, windowMax: 7 * 86_400_000, horizon: 30 * 86_400_000, maxWindows: 5, // ms
  reportGraceMs: 30 * 60_000, // a line can still be reported this long after its window closes
  maxCrews: 2000, maxEvents: 4000, ledger: 60, spendLog: 20, trophies: 30,
  openBattles: 2, openTournaments: 2, openDuels: 3, openPractice: 2, // per crew (duels: per player)
  tournamentCrews: [3, 8],
  maxRequests: 50, maxInvites: 30, pendingFollows: 50, met: 12,
  inboxTtlMs: 10 * 60_000, inboxMax: 20, invitesOut: 5, // match invites (a room code lives 10 minutes)
  keepDoneMs: 14 * 86_400_000, practiceLog: 50,
};

const HEX = /^#[0-9a-f]{6}$/i;
const ID_RE = /^p[a-z0-9]{8,24}$/;
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const OPEN = ['proposed', 'no-overlap', 'agreed', 'live'];
const fail = (reason, message) => ({ ok: false, reason, message });
const ok = (extra = {}) => ({ ok: true, ...extra });
const int = (v) => Math.floor(Number(v));

function cryptoId(prefix, n = 10) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return prefix + [...a].map((b) => (b % 36).toString(36)).join('');
}

export const emptyState = () => ({ v: STATE_VERSION, crews: {}, players: {}, follows: [], events: {}, payouts: {}, awards: {}, inbox: {}, world: null });
export const capacityOf = (crew) => crew.baseCap + crew.extraSlots;
export const slotPrice = (crew) => LIMITS.slotPrice + LIMITS.slotStep * crew.extraSlots;

export class CrewService {
  // state: a saved state (another version starts empty); now: () => ms (the
  // caller's clock; logic never reads one itself); ids: (prefix) => unique id
  constructor(state = null, { now, ids = null } = {}) {
    if (typeof now !== 'function') throw new Error('CrewService needs a clock: new CrewService(state, { now: () => ms })');
    this.state = state && state.v === STATE_VERSION ? state : emptyState();
    const base = emptyState();
    for (const k of Object.keys(base)) if (!(k in this.state)) this.state[k] = base[k];
    this.now = now;
    this.ids = ids;
  }
  newId(prefix) { return this.ids ? this.ids(prefix) : cryptoId(prefix); }

  // ------------------------------------------------------------ players
  // Create or refresh a player's public record. card: { name, look, levels:
  // { singles, doubles, mixed }, chests, style }. cpu marks a computer-run
  // player; it is set once, on creation, and never by a client.
  upsertPlayer(id, card = {}, { cpu = false } = {}) {
    if (!ID_RE.test(String(id))) return fail('bad-id', 'Invalid player id.');
    const prev = this.state.players[id];
    const chests = Number.isFinite(Number(card.chests)) ? Math.max(0, Math.min(99, int(card.chests))) : prev?.chests || 0;
    const out = {
      id,
      name: cleanName(card.name, 12) || prev?.name || 'PLAYER',
      look: cleanLook(card.look) || prev?.look || cleanLook({}),
      levels: cleanLevels(card.levels, prev?.levels),
      chests,
      style: STYLES.includes(card.style) ? card.style : prev?.style || 'allround',
      crewId: prev?.crewId || null,
      cpu: prev ? !!prev.cpu : !!cpu,
      met: prev?.met || [],
      seen: this.now(),
    };
    this.state.players[id] = out;
    return ok({ player: out });
  }
  player(id) { return this.state.players[id] || null; }
  isCpu(id) { return !!this.state.players[id]?.cpu; }
  playerByCode(code) {
    const c = String(code || '').toUpperCase().trim();
    return Object.values(this.state.players).find((p) => friendCode(p.id) === c) || null;
  }
  card(id, viewer = id) {
    const p = this.state.players[id];
    if (!p) return null;
    const crew = p.crewId ? this.state.crews[p.crewId] : null;
    return { ...profileCard(p, { crew, roles: crew ? this.rolesOf(crew, id) : [] }), cpu: p.cpu, me: id === viewer };
  }

  // ------------------------------------------------------------ crews: basics
  crewOf(playerId) { const c = this.state.players[playerId]?.crewId; return c ? this.state.crews[c] || null : null; }
  rolesOf(crew, playerId) { return crew?.members.find((m) => m.id === playerId)?.roles || []; }
  holders(crew, role) { return crew.members.filter((m) => m.roles.includes(role)).map((m) => m.id); }
  captainOf(crew) { return crew.members.find((m) => m.roles.includes('captain'))?.id || null; }
  // A role nobody holds is covered by the Captain.
  can(crew, playerId, perm) {
    const mine = this.rolesOf(crew, playerId);
    if (mine.some((r) => PERMS[perm].includes(r))) return true;
    return mine.includes('captain') && PERMS[perm].every((r) => !this.holders(crew, r).length);
  }
  _need(crewId, actor, perm) {
    const crew = this.state.crews[crewId];
    if (!crew) return { err: fail('no-crew', 'That crew does not exist.') };
    if (!this.rolesOf(crew, actor).length) return { err: fail('not-member', 'You are not in that crew.') };
    if (perm && !this.can(crew, actor, perm)) return { err: fail('no-permission', `Only the ${PERMS[perm].map((r) => ROLE_NAMES[r]).join(' or ')} can do that.`) };
    return { crew };
  }
  _log(crew, by, kind, amount, note) {
    crew.ledger.unshift({ t: this.now(), by, kind, amount, note });
    crew.ledger.length = Math.min(crew.ledger.length, LIMITS.ledger);
  }
  avgLevel(crew) {
    const lv = crew.members.map((m) => topLevel(this.state.players[m.id]?.levels).level);
    return lv.length ? Math.round((lv.reduce((s, v) => s + v, 0) / lv.length) * 100) / 100 : 0;
  }
  hasHuman(crew) { return crew.members.some((m) => !this.isCpu(m.id)); }

  create(actor, { name, tag, policy = 'request', emblem = 'bolt', primary = '#e2432a', secondary = '#1c2433', minLevel = 2, size = LIMITS.defaultCap } = {}) {
    const p = this.state.players[actor];
    if (!p) return fail('no-player', 'Create your player first.');
    if (p.crewId) return fail('in-crew', 'Leave your current crew first.');
    const n = cleanName(name), t = cleanTag(tag) || cleanTag(n.replace(/ /g, '')).slice(0, 4);
    if (n.length < 3) return fail('bad-name', 'A crew name needs at least 3 letters.');
    if (t.length < 2) return fail('bad-tag', 'A crew tag needs 2 to 5 letters or digits.');
    if (!POLICIES[policy]) return fail('bad-policy', 'Choose open, by request or invite only.');
    const s = int(size);
    if (!(s >= LIMITS.minCap && s <= LIMITS.freeCap)) return fail('bad-size', `A crew holds ${LIMITS.minCap} to ${LIMITS.freeCap} players to start with.`);
    if (Object.keys(this.state.crews).length >= LIMITS.maxCrews) return fail('full', 'The crew directory is full.');
    if (Object.values(this.state.crews).some((c) => c.tag === t || c.name === n)) return fail('taken', 'That crew name or tag is taken.');
    const crew = {
      id: this.newId('c'), name: n, tag: t, policy, minLevel: cleanLevel(minLevel, 2),
      emblem: EMBLEMS.includes(emblem) ? emblem : 'bolt', primary: HEX.test(primary) ? primary.toLowerCase() : '#e2432a', secondary: HEX.test(secondary) ? secondary.toLowerCase() : '#1c2433',
      baseCap: s, extraSlots: 0, createdAt: this.now(), treasury: 0, cups: 0, trophies: [], wins: 0, losses: 0,
      ledger: [], spends: [], spendLog: [],
      members: [{ id: actor, roles: ['captain', 'coach'], joinedAt: this.now() }],
      requests: [], invites: [], locker: [], lockerSize: LIMITS.lockerStart, court: 0, training: null, focus: null,
    };
    this.state.crews[crew.id] = crew;
    p.crewId = crew.id;
    return ok({ crew });
  }

  // Public directory entry: no treasury, no member list.
  summary(crew) {
    return {
      id: crew.id, name: crew.name, tag: crew.tag, policy: crew.policy, minLevel: crew.minLevel, emblem: crew.emblem, primary: crew.primary, secondary: crew.secondary,
      members: crew.members.length, capacity: capacityOf(crew), cups: crew.cups, wins: crew.wins, losses: crew.losses, level: this.avgLevel(crew),
      captain: this.state.players[this.captainOf(crew)]?.name || '',
    };
  }
  // near: sort by closeness to this Level (crews to challenge, crews to join)
  directory({ query = '', policy = null, near = null, limit = 40 } = {}) {
    const q = cleanName(query, 20);
    const nearLv = cleanLevel(near, null);
    return Object.values(this.state.crews)
      .filter((c) => (!policy || c.policy === policy) && (!q || c.name.includes(q) || c.tag.includes(q)))
      .map((c) => this.summary(c))
      .sort((a, b) => (nearLv !== null ? Math.abs(a.level - nearLv) - Math.abs(b.level - nearLv) : 0) || b.cups - a.cups || b.members - a.members || a.name.localeCompare(b.name))
      .slice(0, Math.max(1, Math.min(60, int(limit) || 40)));
  }

  // ------------------------------------------------------------ joining
  _admit(crew, playerId) {
    crew.members.push({ id: playerId, roles: ['member'], joinedAt: this.now() });
    this.state.players[playerId].crewId = crew.id;
    crew.requests = crew.requests.filter((r) => r.id !== playerId);
    crew.invites = crew.invites.filter((r) => r.id !== playerId);
    for (const c of Object.values(this.state.crews)) if (c !== crew) c.requests = c.requests.filter((r) => r.id !== playerId);
  }
  _joinCheck(crew, p) {
    if (!p) return fail('no-player', 'Create your player first.');
    if (p.crewId) return fail('in-crew', 'Leave your current crew first.');
    if (crew.members.length >= capacityOf(crew)) return fail('full', 'That crew is full.');
    if (topLevel(p.levels).level < crew.minLevel) return fail('level', `This crew asks for Level ${crew.minLevel.toFixed(2)} or higher.`);
    return null;
  }
  join(playerId, crewId) {
    const crew = this.state.crews[crewId], p = this.state.players[playerId];
    if (!crew) return fail('no-crew', 'That crew does not exist.');
    const bad = this._joinCheck(crew, p);
    if (bad) return bad;
    if (crew.invites.some((r) => r.id === playerId) || crew.policy === 'open') { this._admit(crew, playerId); return ok({ joined: true }); }
    if (crew.policy === 'request') {
      if (!crew.requests.some((r) => r.id === playerId)) {
        if (crew.requests.length >= LIMITS.maxRequests) return fail('busy', 'Too many people are waiting to join. Try later.');
        crew.requests.push({ id: playerId, at: this.now() });
      }
      return ok({ joined: false, requested: true });
    }
    return fail('invite-only', 'This crew only takes players it invites.');
  }
  cancelRequest(playerId, crewId) {
    const crew = this.state.crews[crewId];
    if (crew) crew.requests = crew.requests.filter((r) => r.id !== playerId);
    return ok();
  }
  decideRequest(actor, crewId, playerId, accept) {
    const { crew, err } = this._need(crewId, actor, 'decideRequest');
    if (err) return err;
    if (!crew.requests.some((r) => r.id === playerId)) return fail('no-request', 'No such request.');
    if (!accept) { crew.requests = crew.requests.filter((r) => r.id !== playerId); return ok({ declined: true }); }
    const bad = this._joinCheck(crew, this.state.players[playerId]);
    if (bad) { if (bad.reason !== 'full') crew.requests = crew.requests.filter((r) => r.id !== playerId); return bad; }
    this._admit(crew, playerId);
    return ok({ joined: true });
  }
  invite(actor, crewId, targetId) {
    const { crew, err } = this._need(crewId, actor, 'recruit');
    if (err) return err;
    const t = this.state.players[targetId];
    if (!t) return fail('no-player', 'No such player.');
    if (t.crewId) return fail('in-crew', 'That player is already in a crew.');
    if (crew.members.length >= capacityOf(crew)) return fail('full', 'Your crew is full.');
    if (crew.invites.length >= LIMITS.maxInvites) return fail('busy', 'Too many invitations are out. Wait for answers first.');
    if (!crew.invites.some((r) => r.id === targetId)) crew.invites.push({ id: targetId, at: this.now(), by: actor });
    return ok();
  }
  requestedBy(playerId) { return Object.values(this.state.crews).filter((c) => c.requests.some((r) => r.id === playerId)).map((c) => c.id); }
  invitesFor(playerId) { return Object.values(this.state.crews).filter((c) => c.invites.some((r) => r.id === playerId)).map((c) => this.summary(c)); }
  declineInvite(playerId, crewId) {
    const crew = this.state.crews[crewId];
    if (crew) crew.invites = crew.invites.filter((r) => r.id !== playerId);
    return ok();
  }
  setPolicy(actor, crewId, policy, minLevel) {
    const { crew, err } = this._need(crewId, actor, 'setPolicy');
    if (err) return err;
    if (!POLICIES[policy]) return fail('bad-policy', 'Choose open, by request or invite only.');
    crew.policy = policy;
    if (minLevel !== undefined && minLevel !== null) crew.minLevel = cleanLevel(minLevel, crew.minLevel);
    return ok();
  }
  // The free size, 15 to 20; bought slots come on top.
  setSize(actor, crewId, size) {
    const { crew, err } = this._need(crewId, actor, 'setSize');
    if (err) return err;
    const s = int(size);
    if (!(s >= LIMITS.minCap && s <= LIMITS.freeCap)) return fail('bad-size', `Choose ${LIMITS.minCap} to ${LIMITS.freeCap} players.`);
    if (s + crew.extraSlots < crew.members.length) return fail('too-small', `The crew already has ${crew.members.length} members.`);
    crew.baseCap = s;
    return ok({ capacity: capacityOf(crew) });
  }
  // An extra slot the Captain bought with their own Coins (src/meta/store.js
  // takes the Coins on the device; server-needed when a wallet exists).
  addPaidSlot(actor, crewId) {
    const { crew, err } = this._need(crewId, actor, 'setSize');
    if (err) return err;
    if (capacityOf(crew) >= LIMITS.maxCap) return fail('max', `A crew holds at most ${LIMITS.maxCap} players.`);
    const price = slotPrice(crew);
    crew.extraSlots++;
    this._log(crew, actor, 'slot', 0, `Extra slot bought by ${this.state.players[actor]?.name || 'the Captain'} (${price} Coins of their own)`);
    return ok({ capacity: capacityOf(crew), price });
  }

  // ------------------------------------------------------------ leaving and removing
  _release(crew, playerId) {
    crew.members = crew.members.filter((m) => m.id !== playerId);
    if (this.state.players[playerId]) this.state.players[playerId].crewId = null;
    crew.requests = crew.requests.filter((r) => r.id !== playerId);
    for (const g of crew.locker) if (g.loanedTo === playerId) { g.loanedTo = null; g.until = null; }
    // their unsigned work goes, and a bonus not yet paid leaves without them
    crew.spends = crew.spends.filter((s) => s.by !== playerId || s.system);
    for (const s of crew.spends) {
      if (s.sign.captain === playerId) s.sign.captain = null;
      if (s.sign.treasurer === playerId) s.sign.treasurer = null;
      if (s.kind === 'bonus') { s.payload.to = s.payload.to.filter((x) => x !== playerId); s.amount = s.payload.each * s.payload.to.length; }
    }
    crew.spends = crew.spends.filter((s) => s.kind !== 'bonus' || s.payload.to.length);
    for (const ev of Object.values(this.state.events)) {
      if (!['proposed', 'no-overlap', 'agreed'].includes(ev.status)) continue;
      const lu = ev.lineups?.[crew.id];
      if (lu) lu.lines = lu.lines.map((l) => l.filter((id) => id !== playerId));
      if ((ev.kind === 'duel' || ev.kind === 'practice') && ev.players.includes(playerId)) {
        if (ev.kind === 'duel') ev.status = 'cancelled';
        else { delete ev.answers[playerId]; ev.players = ev.players.filter((x) => x !== playerId); this._settle(ev); }
      }
    }
  }
  leave(playerId) {
    const crew = this.crewOf(playerId);
    if (!crew) return fail('no-crew', 'You are not in a crew.');
    if (crew.members.length === 1) {
      // the last member leaving closes the crew; its treasury closes with it
      this._release(crew, playerId);
      for (const ev of Object.values(this.state.events)) if (ev.crews.includes(crew.id) && OPEN.includes(ev.status)) this._dropCrew(ev, crew.id);
      delete this.state.crews[crew.id];
      return ok({ disbanded: true });
    }
    if (this.rolesOf(crew, playerId).includes('captain')) return fail('transfer-captain', 'Hand the Captain role to someone else before you leave.');
    this._release(crew, playerId);
    return ok({ left: true });
  }
  remove(actor, crewId, targetId) {
    const { crew, err } = this._need(crewId, actor, 'remove');
    if (err) return err;
    if (actor === targetId) return fail('self', 'Use Leave to leave your own crew.');
    const t = this.rolesOf(crew, targetId);
    if (!t.length) return fail('not-member', 'That player is not in the crew.');
    if (t.includes('captain')) return fail('no-permission', 'The Captain cannot be removed.');
    if (t.includes('vice') && !this.rolesOf(crew, actor).includes('captain')) return fail('no-permission', 'Only the Captain can remove a Vice Captain.');
    this._release(crew, targetId);
    return ok({ removed: true });
  }

  // ------------------------------------------------------------ roles
  // Roles toggle one at a time, so one person can hold several. 'member' is
  // implicit. The Captain role moves; it is never held by two people.
  setRole(actor, crewId, targetId, role, on) {
    const { crew, err } = this._need(crewId, actor, 'assignRoles');
    if (err) return err;
    if (!ROLES.includes(role) || role === 'member') return fail('bad-role', 'Unknown role.');
    const t = crew.members.find((m) => m.id === targetId);
    if (!t) return fail('not-member', 'That player is not in the crew.');
    if (role === 'captain') {
      if (!on) return fail('bad-role', 'Give the Captain role to someone else instead.');
      if (targetId === actor) return ok();
      const me = crew.members.find((m) => m.id === actor);
      me.roles = me.roles.filter((r) => r !== 'captain');
      if (!me.roles.length) me.roles = ['member'];
      t.roles = ROLES.filter((r) => r === 'captain' || (t.roles.includes(r) && r !== 'member'));
      for (const s of crew.spends) s.sign.captain = null; // the new Captain signs for themselves
      return ok();
    }
    const set = new Set(t.roles.filter((r) => r !== 'member'));
    if (on) set.add(role); else set.delete(role);
    t.roles = set.size ? ROLES.filter((r) => set.has(r)) : ['member'];
    if (role === 'treasurer' && !on) for (const s of crew.spends) if (s.sign.treasurer === targetId) s.sign.treasurer = null;
    return ok();
  }
  setFocus(actor, crewId, focus) {
    const { crew, err } = this._need(crewId, actor, 'scout');
    if (err) return err;
    if (focus !== null && !SCOUT_FOCUS.includes(focus)) return fail('bad-focus', 'Unknown style.');
    crew.focus = focus;
    return ok();
  }
  // The Analyst's look at another crew: Levels, styles and their record.
  scout(actor, crewId, targetId) {
    const { err } = this._need(crewId, actor, 'scout');
    if (err) return err;
    const t = this.state.crews[targetId];
    if (!t) return fail('no-crew', 'That crew does not exist.');
    const played = Object.values(this.state.events).filter((e) => e.status === 'done' && e.crews.includes(t.id) && e.kind !== 'practice' && e.kind !== 'duel');
    const lines = { singles: { n: 0, won: 0 }, doubles: { n: 0, won: 0 } };
    for (const e of played) for (const fx of e.fixtures) {
      const side = fx.a === t.id ? 'a' : fx.b === t.id ? 'b' : null;
      if (!side) continue;
      for (const l of fx.lines) if (l.result?.winner) { const k = ladderOf(l.kind); lines[k].n++; if (l.result.winner === side) lines[k].won++; }
    }
    const styles = {};
    for (const m of t.members) { const s = this.state.players[m.id]?.style || 'allround'; styles[s] = (styles[s] || 0) + 1; }
    return ok({
      report: {
        crew: this.summary(t),
        members: t.members.map((m) => { const p = this.state.players[m.id]; return { id: m.id, name: p?.name || 'PLAYER', levels: p?.levels, style: p?.style || 'allround' }; })
          .sort((a, b) => topLevel(b.levels).level - topLevel(a.levels).level),
        styles, events: played.length, lines,
      },
    });
  }

  // ------------------------------------------------------------ treasury
  deposit(actor, crewId, amount) {
    const { crew, err } = this._need(crewId, actor);
    if (err) return err;
    const n = int(amount);
    if (!(n >= 1 && n <= LIMITS.depositMax)) return fail('bad-amount', `Choose an amount from 1 to ${LIMITS.depositMax.toLocaleString('en-US')} Coins.`);
    crew.treasury += n;
    this._log(crew, actor, 'deposit', n, '');
    this._retrySigned(crew);
    return ok({ treasury: crew.treasury });
  }
  // A spend with both signatures waits only for Coins; pay it once they are there.
  _retrySigned(crew) {
    for (const s of [...crew.spends]) if (s.sign.captain && s.sign.treasurer && crew.treasury >= s.amount) this._execute(crew, s, s.sign.treasurer);
  }
  reservedOf(crew, except = null) { return crew.spends.reduce((s, x) => s + (x === except ? 0 : x.amount), 0); }

  // What a spend costs and whether it is allowed right now.
  quoteSpend(crew, kind, payload = {}) {
    switch (kind) {
      case 'entry': {
        const ev = this.state.events[payload.eventId];
        if (!ev || ev.kind !== 'tournament' || !ev.crews.includes(crew.id)) return fail('no-event', 'That tournament is not open to your crew.');
        if (ev.entries[crew.id] !== 'due') return fail('paid', 'The entry is already paid.');
        return ok({ amount: ev.entry, payload: { eventId: ev.id }, note: `Entry: tournament hosted by ${this.state.crews[ev.host]?.name || 'a crew'}` });
      }
      case 'slot':
        if (capacityOf(crew) >= LIMITS.maxCap) return fail('max', `A crew holds at most ${LIMITS.maxCap} players.`);
        return ok({ amount: slotPrice(crew), payload: {}, note: `Member slot ${capacityOf(crew) + 1}` });
      case 'locker':
        if (crew.lockerSize >= LIMITS.lockerMax) return fail('max', 'The gear locker is as big as it gets.');
        return ok({ amount: LIMITS.lockerPrice, payload: {}, note: `Locker to ${crew.lockerSize + LIMITS.lockerStep} spaces` });
      case 'banner': {
        const { emblem, primary, secondary } = payload;
        if (emblem !== undefined && !EMBLEMS.includes(emblem)) return fail('bad-emblem', 'Unknown emblem.');
        if ((primary !== undefined && !HEX.test(primary)) || (secondary !== undefined && !HEX.test(secondary))) return fail('bad-colour', 'Colours are #rrggbb.');
        const next = { emblem: emblem ?? crew.emblem, primary: (primary ?? crew.primary).toLowerCase(), secondary: (secondary ?? crew.secondary).toLowerCase() };
        if (next.emblem === crew.emblem && next.primary === crew.primary && next.secondary === crew.secondary) return fail('no-change', 'That is the banner you have.');
        return ok({ amount: LIMITS.bannerPrice, payload: next, note: 'New banner and kit colours' });
      }
      case 'court':
        if (crew.court >= LIMITS.courtPrices.length) return fail('max', 'The practice courts are fully built.');
        return ok({ amount: LIMITS.courtPrices[crew.court], payload: { level: crew.court + 1 }, note: `Practice courts, level ${crew.court + 1}` });
      case 'training':
        if (this.trainingActive(crew)) return fail('active', 'A training week is already running.');
        return ok({ amount: LIMITS.trainingWeekPrice, payload: {}, note: `Training week (${LIMITS.trainingWeekDays} days)` });
      case 'gear': {
        const g = BY_ID[payload.itemId];
        if (!g || !LIMITS.gearPrices[g.rarity]) return fail('no-item', 'Unknown item.');
        if (crew.locker.length >= crew.lockerSize) return fail('full', 'The crew locker is full.');
        if (crew.locker.some((x) => x.id === g.id)) return fail('owned', 'The crew already has that item.');
        return ok({ amount: LIMITS.gearPrices[g.rarity], payload: { itemId: g.id }, note: `${g.name} for the locker` });
      }
      case 'bonus': {
        const to = [...new Set(Array.isArray(payload.to) ? payload.to : [])];
        const each = int(payload.each);
        if (!to.length || to.length > LIMITS.bonusPeople) return fail('bad-bonus', `Choose 1 to ${LIMITS.bonusPeople} members.`);
        if (to.some((id) => !crew.members.some((m) => m.id === id))) return fail('not-member', 'A prize bonus can only go to crew members.');
        if (!(each >= 1 && each <= LIMITS.bonusMax)) return fail('bad-amount', `A bonus is 1 to ${LIMITS.bonusMax} Coins a person.`);
        const names = to.map((id) => this.state.players[id]?.name || 'a member');
        return ok({ amount: each * to.length, payload: { to, each }, note: `Prize bonus: ${each} each to ${names.join(', ')}` });
      }
      default:
        return fail('bad-kind', 'The treasury cannot pay for that.');
    }
  }
  _pushSpend(crew, kind, q, by, system) {
    const s = { id: this.newId('s'), kind, amount: q.amount, payload: q.payload, note: q.note, by, at: this.now(), system: !!system, sign: { captain: null, treasurer: null } };
    crew.spends.push(s);
    return s;
  }
  raiseSpend(actor, crewId, { kind, ...payload } = {}) {
    const { crew, err } = this._need(crewId, actor, 'raiseSpend');
    if (err) return err;
    const q = this.quoteSpend(crew, kind, payload);
    if (!q.ok) return q;
    if (crew.spends.length >= LIMITS.maxPending) return fail('busy', 'Too many spends are waiting. Sign or decline some first.');
    if (crew.spends.some((s) => s.kind === kind && JSON.stringify(s.payload) === JSON.stringify(q.payload))) return fail('exists', 'That spend is already waiting for signatures.');
    if (crew.treasury - this.reservedOf(crew) < q.amount) return fail('treasury', `The treasury has ${crew.treasury - this.reservedOf(crew)} free Coins; this costs ${q.amount}.`);
    const s = this._pushSpend(crew, kind, q, actor, false);
    const signed = this._sign(crew, s, actor);
    return ok({ spend: s, signedAs: signed });
  }
  // Which signature this person can add to a spend: 'captain', 'treasurer' or null.
  signRole(crew, s, actor) {
    const roles = this.rolesOf(crew, actor);
    if (roles.includes('captain') && !s.sign.captain && s.sign.treasurer !== actor) return 'captain';
    if (roles.includes('treasurer') && !s.sign.treasurer && s.sign.captain !== actor) return 'treasurer';
    return null;
  }
  _sign(crew, s, actor) {
    const role = this.signRole(crew, s, actor);
    if (role) s.sign[role] = actor;
    return role;
  }
  signSpend(actor, crewId, spendId) {
    const { crew, err } = this._need(crewId, actor);
    if (err) return err;
    const s = crew.spends.find((x) => x.id === spendId);
    if (!s) return fail('no-spend', 'No such spend.');
    const roles = this.rolesOf(crew, actor);
    if (!roles.includes('captain') && !roles.includes('treasurer')) return fail('no-permission', 'Only the Captain and a Treasurer sign spends.');
    if (s.sign.captain === actor || s.sign.treasurer === actor) {
      return fail(s.sign.captain && s.sign.treasurer ? 'signed' : 'same-person', 'You have signed. The Captain and a Treasurer sign together: it needs a second person.');
    }
    if (!this._sign(crew, s, actor)) return fail('signed', s.sign.treasurer ? 'A Treasurer has signed already. It now needs the Captain.' : 'The Captain has signed already. It now needs a Treasurer.');
    if (!s.sign.captain || !s.sign.treasurer) return ok({ signed: true, waiting: s.sign.captain ? 'treasurer' : 'captain' });
    return this._execute(crew, s, actor);
  }
  _execute(crew, s, actor) {
    const q = this.quoteSpend(crew, s.kind, s.kind === 'banner' ? s.payload : s.payload);
    if (!q.ok) { this._closeSpend(crew, s, 'failed', q.message); return fail(q.reason, q.message); }
    if (crew.treasury < s.amount) return fail('treasury', `The treasury holds ${crew.treasury} Coins; this needs ${s.amount}. It stays signed until there is enough.`);
    crew.treasury -= s.amount;
    this._log(crew, actor, s.kind, -s.amount, s.note);
    const t = this.now();
    switch (s.kind) {
      case 'entry': { const ev = this.state.events[s.payload.eventId]; ev.entries[crew.id] = 'paid'; ev.pool += s.amount; break; }
      case 'slot': crew.extraSlots++; break;
      case 'locker': crew.lockerSize = Math.min(LIMITS.lockerMax, crew.lockerSize + LIMITS.lockerStep); break;
      case 'banner': Object.assign(crew, { emblem: s.payload.emblem, primary: s.payload.primary, secondary: s.payload.secondary }); break;
      case 'court': crew.court++; break;
      case 'training': crew.training = { from: t, until: t + LIMITS.trainingWeekDays * 86_400_000, by: s.by }; break;
      case 'gear': crew.locker.push({ id: s.payload.itemId, loanedTo: null, until: null }); break;
      case 'bonus': for (const id of s.payload.to) if (!this.isCpu(id)) this.state.payouts[id] = (this.state.payouts[id] || 0) + s.payload.each; break;
      default: break;
    }
    this._closeSpend(crew, s, 'approved');
    return ok({ approved: true, treasury: crew.treasury });
  }
  _closeSpend(crew, s, status, why = '') {
    crew.spends = crew.spends.filter((x) => x !== s);
    crew.spendLog.unshift({ id: s.id, kind: s.kind, amount: s.amount, note: s.note, by: s.by, sign: { ...s.sign }, status, why, at: this.now() });
    crew.spendLog.length = Math.min(crew.spendLog.length, LIMITS.spendLog);
  }
  // reason: a fixed code, never free text (cpu officers give one)
  declineSpend(actor, crewId, spendId, reason = '') {
    const { crew, err } = this._need(crewId, actor);
    if (err) return err;
    const s = crew.spends.find((x) => x.id === spendId);
    if (!s) return fail('no-spend', 'No such spend.');
    const roles = this.rolesOf(crew, actor);
    if (!roles.includes('captain') && !roles.includes('treasurer')) return fail('no-permission', 'Only the Captain and a Treasurer can decline a spend.');
    const why = { reserve: 'It would leave too little in the treasury.', share: 'That bonus is too big a share of the treasury.' }[reason] || '';
    this._closeSpend(crew, s, 'declined', why);
    if (s.kind === 'entry') this._entryDeclined(crew, s.payload.eventId);
    return ok({ declined: true });
  }
  withdrawSpend(actor, crewId, spendId) {
    const { crew, err } = this._need(crewId, actor);
    if (err) return err;
    const s = crew.spends.find((x) => x.id === spendId);
    if (!s) return fail('no-spend', 'No such spend.');
    if (s.by !== actor) return fail('no-permission', 'Only the person who raised it can withdraw it.');
    this._closeSpend(crew, s, 'withdrawn');
    return ok({ withdrawn: true });
  }
  trainingActive(crew) { return !!(crew?.training && crew.training.until > this.now()); }
  perksOf(crew) { return { court: crew?.court || 0, trainingWeek: this.trainingActive(crew) }; }

  // Coins and chests owed to a person: theirs, whether or not they stay.
  payoutFor(playerId) { return this.state.payouts[playerId] || 0; }
  claimPayout(playerId) {
    const n = this.state.payouts[playerId] || 0;
    delete this.state.payouts[playerId];
    return ok({ coins: n });
  }
  awardsFor(playerId) { return this.state.awards[playerId] || []; }
  _award(playerId, award) {
    if (this.isCpu(playerId)) return;
    const list = this.state.awards[playerId] || (this.state.awards[playerId] = []);
    list.push({ id: this.newId('w'), at: this.now(), ...award });
    if (list.length > 20) list.splice(0, list.length - 20);
  }
  claimAwards(playerId, ids) {
    const want = new Set(Array.isArray(ids) ? ids : []);
    const list = this.state.awards[playerId] || [];
    const taken = list.filter((a) => want.has(a.id));
    const left = list.filter((a) => !want.has(a.id));
    if (left.length) this.state.awards[playerId] = left; else delete this.state.awards[playerId];
    return ok({ claimed: taken });
  }

  // ------------------------------------------------------------ gear loans
  loanGear(actor, crewId, itemId, to, days = 7) {
    const { crew, err } = this._need(crewId, actor, 'gearLoans');
    if (err) return err;
    const item = crew.locker.find((x) => x.id === itemId);
    if (!item) return fail('no-item', 'The crew does not own that item.');
    if (item.loanedTo) return fail('loaned', 'That item is already on loan.');
    if (!crew.members.some((m) => m.id === to)) return fail('not-member', 'That player is not in the crew.');
    if (crew.locker.filter((x) => x.loanedTo === to).length >= LIMITS.loansPerMember) return fail('limit', 'That member already has a loan.');
    item.loanedTo = to;
    item.until = this.now() + Math.max(1, Math.min(LIMITS.loanDaysMax, Math.round(Number(days) || 7))) * 86_400_000;
    return ok();
  }
  recallGear(actor, crewId, itemId) {
    const { crew, err } = this._need(crewId, actor, 'gearLoans');
    if (err) return err;
    const item = crew.locker.find((x) => x.id === itemId);
    if (!item) return fail('no-item', 'The crew does not own that item.');
    item.loanedTo = null; item.until = null;
    return ok();
  }
  returnGear(playerId, itemId) {
    const crew = this.crewOf(playerId);
    const item = crew?.locker.find((x) => x.id === itemId && x.loanedTo === playerId);
    if (!item) return fail('no-loan', 'You do not have that on loan.');
    item.loanedTo = null; item.until = null;
    return ok();
  }
  loansFor(playerId) {
    const crew = this.crewOf(playerId);
    if (!crew) return [];
    const t = this.now();
    return crew.locker.filter((x) => x.loanedTo === playerId && x.until > t).map((x) => ({ id: x.id, until: x.until }));
  }

  // ------------------------------------------------------------ scheduling
  // A window is { start, end } in epoch ms, at least an hour long, so people
  // agree on a stretch of time and never on one exact moment.
  _windows(list) {
    if (!Array.isArray(list) || !list.length || list.length > LIMITS.maxWindows) return null;
    const t = this.now(), out = [];
    for (const w of list) {
      const s = Math.floor(Number(w?.start)), e = Math.floor(Number(w?.end));
      if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
      if (e - s < LIMITS.windowMin || e - s > LIMITS.windowMax || e <= t || s > t + LIMITS.horizon) return null;
      out.push({ start: s, end: e });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  // the earliest stretch (at least windowMin) that every list has in common
  static overlap(lists) {
    let cur = lists[0].map((w) => ({ ...w }));
    for (const next of lists.slice(1)) {
      const r = [];
      for (const a of cur) for (const b of next) {
        const s = Math.max(a.start, b.start), e = Math.min(a.end, b.end);
        if (e - s >= LIMITS.windowMin) r.push({ start: s, end: e });
      }
      cur = r;
    }
    return cur.sort((a, b) => a.start - b.start)[0] || null;
  }
  _openCount(kind, pred) { return Object.values(this.state.events).filter((e) => e.kind === kind && OPEN.includes(e.status) && pred(e)).length; }

  // opts by kind:
  //   battle:     { invite: [crewId], size, length, windows }
  //   tournament: { invite: [2 to 7 crewIds], size, length, entry, windows }
  //   duel:       { opponents: [playerId] or [p1, p2], partner (doubles), windows }
  //   practice:   { length, windows } (every crew-mate is asked)
  createEvent(actor, crewId, { kind, invite = [], opponents = [], partner = null, windows, size, length = 'full', entry = 0 } = {}) {
    if (!EVENT_KINDS[kind]) return fail('bad-kind', 'Unknown event type.');
    const crewNeed = kind === 'battle' || kind === 'tournament' ? 'schedule' : null;
    const { crew, err } = this._need(crewId, actor, crewNeed);
    if (err) return err;
    const w = this._windows(windows);
    if (!w) return fail('bad-window', `Offer 1 to ${LIMITS.maxWindows} time windows, each at least an hour long, within the next 30 days.`);
    if (!LENGTHS[length]) return fail('bad-length', 'Choose the game length.');
    if (Object.keys(this.state.events).length >= LIMITS.maxEvents) return fail('full', 'Too many events right now. Try later.');
    const t = this.now();
    const ev = {
      id: this.newId('e'), kind, host: crewId, by: actor, crews: [crewId], players: [], sides: null,
      size: null, ladder: null, length, format: { ...LENGTHS[length] }, entry: 0, pool: 0, entries: {},
      answers: {}, proposed: w, agreed: null, status: 'proposed', created: t, closedAt: null,
      lineups: {}, sitOut: {}, fixtures: [], result: null, practiceLog: [],
    };
    if (kind === 'battle' || kind === 'tournament') {
      const guests = [...new Set(Array.isArray(invite) ? invite : [])].filter((id) => id !== crewId);
      if (guests.some((id) => !this.state.crews[id])) return fail('no-crew', 'One of the invited crews does not exist.');
      if (kind === 'battle' && guests.length !== 1) return fail('bad-guests', 'A crew battle needs exactly one other crew.');
      const [lo, hi] = LIMITS.tournamentCrews;
      if (kind === 'tournament' && (guests.length < lo - 1 || guests.length > hi - 1)) return fail('bad-guests', `A tournament needs ${lo - 1} to ${hi - 1} other crews.`);
      const sz = size || (kind === 'battle' ? 'standard' : 'small');
      if (!LINE_SETS[sz]) return fail('bad-size', 'Choose the lines.');
      const limit = kind === 'battle' ? LIMITS.openBattles : LIMITS.openTournaments;
      if (this._openCount(kind, (e) => e.crews.includes(crewId)) >= limit) return fail('busy', `Your crew already has ${limit} ${kind === 'battle' ? 'battles' : 'tournaments'} waiting or under way.`);
      if (kind === 'battle' && this._openCount('battle', (e) => e.crews.includes(guests[0])) >= LIMITS.openBattles) return fail('busy', 'That crew has no room for another battle right now.');
      ev.size = sz;
      ev.crews = [crewId, ...guests];
      if (kind === 'tournament') {
        if (!LIMITS.entryTiers.includes(int(entry))) return fail('bad-entry', `Entry is one of ${LIMITS.entryTiers.join(', ')} Coins.`);
        ev.entry = int(entry);
      }
      ev.answers[crewId] = { status: 'accepted', windows: w, at: t, by: actor };
    } else if (kind === 'duel') {
      const opp = [...new Set(Array.isArray(opponents) ? opponents : [])];
      const doubles = opp.length === 2;
      if (opp.length !== 1 && opp.length !== 2) return fail('bad-opponents', 'Choose one opponent, or two for doubles.');
      if (doubles && !partner) return fail('bad-partner', 'Doubles needs your partner from the crew.');
      if (!doubles && partner) return fail('bad-partner', 'Singles has no partner.');
      if (partner && !crew.members.some((m) => m.id === partner)) return fail('bad-partner', 'Your partner must be in your crew.');
      const everyone = [actor, ...(partner ? [partner] : []), ...opp];
      if (new Set(everyone).size !== everyone.length) return fail('bad-opponents', 'Choose four different players.');
      if (opp.some((id) => !this.crewOf(id))) return fail('bad-opponents', 'Member matches are between crew members.');
      if (everyone.some((id) => this._openCount('duel', (e) => e.players.includes(id)) >= LIMITS.openDuels)) return fail('busy', 'Someone in that match already has too many member matches waiting.');
      ev.players = everyone;
      ev.sides = { a: [actor, ...(partner ? [partner] : [])], b: opp };
      ev.crews = [...new Set(everyone.map((id) => this.crewOf(id).id))];
      ev.ladder = doubles ? 'doubles' : 'singles';
      ev.answers[actor] = { status: 'accepted', windows: w, at: t };
    } else {
      if (this._openCount('practice', (e) => e.host === crewId) >= LIMITS.openPractice) return fail('busy', `Your crew already has ${LIMITS.openPractice} practice sessions waiting or under way.`);
      ev.players = crew.members.map((m) => m.id);
      ev.answers[actor] = { status: 'accepted', windows: w, at: t };
    }
    this.state.events[ev.id] = ev;
    if (ev.kind === 'tournament' && ev.entry > 0) this._entryDue(crew, ev);
    this._settle(ev);
    return ok({ event: ev });
  }
  _entryDue(crew, ev) {
    if (ev.entries[crew.id] === 'paid') return;
    ev.entries[crew.id] = 'due';
    if (crew.spends.some((s) => s.kind === 'entry' && s.payload.eventId === ev.id)) return;
    const q = this.quoteSpend(crew, 'entry', { eventId: ev.id });
    if (q.ok) this._pushSpend(crew, 'entry', q, 'system', true);
  }
  _entryDeclined(crew, eventId) {
    const ev = this.state.events[eventId];
    if (ev && ev.status !== 'live' && ev.status !== 'done' && ev.entries[crew.id] === 'due') ev.entries[crew.id] = 'declined';
  }
  eventsFor(playerId) {
    const crew = this.crewOf(playerId);
    return Object.values(this.state.events)
      .filter((e) => (crew && e.crews.includes(crew.id) && e.kind !== 'duel') || e.players.includes(playerId))
      .sort((a, b) => b.created - a.created);
  }
  // Who answers for whom: a crew's Coach for battles and tournaments, each
  // player for member matches and practice.
  _answerKey(ev, actor) {
    if (ev.kind === 'duel') return ev.players.includes(actor) ? { key: actor } : { err: fail('not-invited', 'You are not in that match.') };
    const crew = this.crewOf(actor);
    if (ev.kind === 'practice') return crew?.id === ev.host ? { key: actor } : { err: fail('not-invited', 'That practice is for another crew.') };
    if (!crew || !ev.crews.includes(crew.id)) return { err: fail('not-invited', 'Your crew is not part of that event.') };
    if (!this.can(crew, actor, 'schedule')) return { err: fail('no-permission', 'Only the Coach answers for the crew.') };
    return { key: crew.id, crew };
  }
  respondEvent(actor, eventId, { accept, windows } = {}) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    this._advance(ev);
    const lateSignUp = ev.kind === 'practice' && ['agreed', 'live'].includes(ev.status);
    if (!['proposed', 'no-overlap'].includes(ev.status) && !lateSignUp) return fail('closed', 'That event is already set.');
    const { key, crew, err } = this._answerKey(ev, actor);
    if (err) return err;
    if (lateSignUp) {
      // practice already has its window: late sign-ups take it as it is
      ev.answers[key] = accept ? { status: 'accepted', windows: [{ ...ev.agreed }], at: this.now() } : { status: 'declined', windows: [], at: this.now() };
      if (accept && !ev.players.includes(actor)) ev.players.push(actor);
      return ok({ event: ev, status: ev.status });
    }
    if (!accept) {
      ev.answers[key] = { status: 'declined', windows: [], at: this.now() };
      if (ev.kind === 'tournament' && crew) { delete ev.entries[crew.id]; crew.spends = crew.spends.filter((s) => !(s.kind === 'entry' && s.payload.eventId === ev.id)); }
      this._settle(ev);
      return ok({ declined: true, status: ev.status });
    }
    const w = this._windows(windows && windows.length ? windows : ev.proposed);
    if (!w) return fail('bad-window', `Offer 1 to ${LIMITS.maxWindows} windows, each at least an hour long.`);
    ev.answers[key] = { status: 'accepted', windows: w, at: this.now() };
    if (ev.kind === 'practice' && !ev.players.includes(actor)) ev.players.push(actor);
    if (ev.kind === 'tournament' && ev.entry > 0 && crew) this._entryDue(crew, ev);
    this._settle(ev);
    return ok({ event: ev, status: ev.status });
  }
  _keys(ev) {
    if (ev.kind === 'duel') return ev.players;
    if (ev.kind === 'practice') return Object.keys(ev.answers).filter((k) => ev.answers[k]?.status === 'accepted');
    return ev.crews;
  }
  _settle(ev) {
    if (!['proposed', 'no-overlap', 'agreed'].includes(ev.status)) return;
    ev.agreed = null;
    if (ev.kind === 'tournament') {
      const live = ev.crews.filter((k) => ev.answers[k]?.status !== 'declined');
      if (live.length < LIMITS.tournamentCrews[0]) { this._cancel(ev, 'cancelled'); return; }
      ev.crews = [ev.host, ...live.filter((k) => k !== ev.host)];
    }
    const keys = this._keys(ev);
    if ((ev.kind === 'battle' || ev.kind === 'duel') && keys.some((k) => ev.answers[k]?.status === 'declined')) { this._cancel(ev, 'cancelled'); return; }
    if (keys.some((k) => ev.answers[k]?.status !== 'accepted') || (ev.kind === 'practice' && keys.length < 2)) { ev.status = 'proposed'; return; }
    const win = CrewService.overlap(keys.map((k) => ev.answers[k].windows));
    if (!win) { ev.status = 'no-overlap'; return; }
    ev.agreed = win;
    ev.status = 'agreed';
  }
  _cancel(ev, status) {
    ev.status = status;
    ev.closedAt = this.now();
    // paid entries go back; unpaid entry spends are dropped
    for (const cid of Object.keys(ev.entries)) {
      const c = this.state.crews[cid];
      if (!c) continue;
      c.spends = c.spends.filter((s) => !(s.kind === 'entry' && s.payload.eventId === ev.id));
      if (ev.entries[cid] === 'paid') { c.treasury += ev.entry; this._log(c, 'system', 'refund', ev.entry, 'Tournament entry back'); }
    }
    ev.pool = 0;
  }
  _dropCrew(ev, crewId) {
    if (ev.host === crewId || ev.kind === 'battle' || ev.kind === 'duel' || ev.kind === 'practice') { if (ev.status !== 'live') this._cancel(ev, 'cancelled'); return; }
    ev.answers[crewId] = { status: 'declined', windows: [], at: this.now() };
    if (ev.status !== 'live') this._settle(ev);
  }
  reproposeEvent(actor, eventId, windows) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    if (!this._canHost(ev, actor)) return fail('no-permission', 'Only the side that proposed it can offer new windows.');
    if (!['no-overlap', 'proposed'].includes(ev.status)) return fail('closed', 'That event is already set.');
    const w = this._windows(windows);
    if (!w) return fail('bad-window', 'Offer windows of at least an hour within the next 30 days.');
    ev.proposed = w;
    const keep = ev.kind === 'tournament' ? Object.fromEntries(Object.entries(ev.answers).filter(([, a]) => a.status === 'declined')) : {};
    ev.answers = keep;
    ev.answers[ev.kind === 'battle' || ev.kind === 'tournament' ? ev.host : actor] = { status: 'accepted', windows: w, at: this.now() };
    if (ev.kind === 'battle' || ev.kind === 'tournament') ev.status = 'proposed';
    this._settle(ev);
    return ok({ event: ev });
  }
  _canHost(ev, actor) {
    if (ev.kind === 'duel' || ev.kind === 'practice') return ev.by === actor || (ev.kind === 'practice' && this.crewOf(actor)?.id === ev.host && this.can(this.crewOf(actor), actor, 'schedule'));
    const crew = this.state.crews[ev.host];
    return !!crew && this.rolesOf(crew, actor).length > 0 && this.can(crew, actor, 'schedule');
  }
  cancelEvent(actor, eventId) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    if (!this._canHost(ev, actor)) return fail('no-permission', 'Only the side that proposed it can cancel it.');
    if (!['proposed', 'no-overlap', 'agreed'].includes(ev.status)) return fail('closed', 'That event can no longer be cancelled.');
    this._cancel(ev, 'cancelled');
    return ok();
  }
  // lines: one array of member ids per line (LINE_SETS[ev.size]); gaps are
  // filled from the squad by Level when the window opens.
  setLineup(actor, eventId, lines) {
    const ev = this.state.events[eventId];
    if (!ev || (ev.kind !== 'battle' && ev.kind !== 'tournament')) return fail('no-event', 'No such crew event.');
    const crew = this.crewOf(actor);
    if (!crew || !ev.crews.includes(crew.id)) return fail('not-invited', 'Your crew is not part of that event.');
    if (!this.can(crew, actor, 'lineup')) return fail('no-permission', 'Only the Coach picks the lineup.');
    if (!['proposed', 'no-overlap', 'agreed'].includes(ev.status)) return fail('closed', 'The lineup is locked once the window opens.');
    const set = LINE_SETS[ev.size];
    if (!Array.isArray(lines) || lines.length !== set.length) return fail('bad-lineup', `This event has ${set.length} lines.`);
    const seen = new Set();
    const clean = [];
    for (let i = 0; i < set.length; i++) {
      const l = Array.isArray(lines[i]) ? lines[i].filter((x) => typeof x === 'string' && x) : [];
      if (l.length > lineSize(set[i])) return fail('bad-lineup', `Line ${i + 1} takes ${lineSize(set[i])} player${lineSize(set[i]) > 1 ? 's' : ''}.`);
      for (const id of l) {
        if (!crew.members.some((m) => m.id === id)) return fail('not-member', 'A lineup can only name crew members.');
        if (seen.has(id)) return fail('bad-lineup', 'A player can play one line.');
        seen.add(id);
      }
      clean.push(l);
    }
    ev.lineups[crew.id] = { lines: clean, by: actor, at: this.now() };
    return ok();
  }
  setAvailability(actor, eventId, available) {
    const ev = this.state.events[eventId];
    if (!ev || (ev.kind !== 'battle' && ev.kind !== 'tournament')) return fail('no-event', 'No such crew event.');
    const crew = this.crewOf(actor);
    if (!crew || !ev.crews.includes(crew.id)) return fail('not-invited', 'Your crew is not part of that event.');
    if (!['proposed', 'no-overlap', 'agreed'].includes(ev.status)) return fail('closed', 'The lineup is already locked.');
    const list = new Set(ev.sitOut[crew.id] || []);
    if (available) list.delete(actor); else list.add(actor);
    ev.sitOut[crew.id] = [...list];
    return ok({ available: !!available });
  }

  // ------------------------------------------------------------ playing
  // Moves every event along the clock: lock lineups when the window opens,
  // simulate lines nobody plays live, close the window, pay out.
  tick() {
    const t = this.now();
    for (const ev of Object.values(this.state.events)) {
      this._advance(ev);
      if (['done', 'cancelled', 'expired'].includes(ev.status) && t - (ev.closedAt || ev.created) > LIMITS.keepDoneMs) delete this.state.events[ev.id];
    }
    for (const [id, list] of Object.entries(this.state.inbox)) {
      const left = list.filter((x) => x.until > t);
      if (left.length) this.state.inbox[id] = left; else delete this.state.inbox[id];
    }
    for (const c of Object.values(this.state.crews)) if (c.spends.length) this._retrySigned(c);
  }
  _advance(ev) {
    const t = this.now();
    if (['proposed', 'no-overlap'].includes(ev.status) && ev.proposed.every((w) => w.end <= t)) { this._cancel(ev, 'expired'); return; }
    if (ev.status === 'agreed' && t >= ev.agreed.start) this._lock(ev);
    if (ev.status === 'live') {
      this._progress(ev);
      if (ev.status === 'live' && t >= ev.agreed.end + (ev.kind === 'practice' ? 0 : LIMITS.reportGraceMs)) this._closeWindow(ev);
    }
  }
  _cards(ids) { return Object.fromEntries(ids.filter(Boolean).map((id) => [id, this.state.players[id] || { id, name: 'PLAYER', levels: cleanLevels({}) }])); }
  _humansIn(line) { return [...line.a, ...line.b].filter((id) => this.state.players[id] && !this.isCpu(id)); }
  _lock(ev) {
    ev.status = 'live';
    if (ev.kind === 'practice') return;
    if (ev.kind === 'duel') {
      const fx = makeFixture('f1', this.crewOf(ev.sides.a[0])?.id || ev.host, this.crewOf(ev.sides.b[0])?.id || ev.host, [ev.ladder === 'doubles' ? 'doubles' : 'singles']);
      fx.lines[0].a = [...ev.sides.a]; fx.lines[0].b = [...ev.sides.b];
      ev.fixtures = [fx];
      this._progress(ev);
      return;
    }
    if (ev.kind === 'tournament') {
      const unpaid = ev.crews.filter((c) => ev.entry > 0 && ev.entries[c] !== 'paid');
      for (const c of unpaid) { ev.answers[c] = { status: 'declined', windows: [], at: this.now() }; const cr = this.state.crews[c]; if (cr) cr.spends = cr.spends.filter((s) => !(s.kind === 'entry' && s.payload.eventId === ev.id)); }
      ev.crews = ev.crews.filter((c) => !unpaid.includes(c) && this.state.crews[c]);
      if (ev.crews.length < LIMITS.tournamentCrews[0]) { this._cancel(ev, 'cancelled'); return; }
    }
    const set = LINE_SETS[ev.size];
    for (const cid of ev.crews) {
      const crew = this.state.crews[cid];
      const members = crew ? crew.members.map((m) => this.state.players[m.id]).filter(Boolean) : [];
      const coach = crew ? this.holders(crew, 'coach')[0] || this.captainOf(crew) : null;
      const cpuCoach = !coach || this.isCpu(coach);
      const set0 = ev.lineups[cid];
      const humans = members.filter((p) => !p.cpu).map((p) => p.id);
      const lines = fillLineup(members, set, { keep: set0?.lines || [], skip: ev.sitOut[cid] || [], include: cpuCoach || !set0 ? humans : [] });
      ev.lineups[cid] = { lines, by: set0?.by || coach || 'auto', at: this.now() };
    }
    if (ev.kind === 'battle') ev.fixtures = [makeFixture('f1', ev.crews[0], ev.crews[1], set)];
    else if (ev.crews.length <= 4) {
      ev.format.rounds = 'round-robin';
      ev.fixtures = roundRobin(ev.crews).flatMap((pairs, r) => pairs.map(([a, b], i) => makeFixture(`r${r + 1}m${i + 1}`, a, b, set, r + 1, i)));
    } else {
      ev.format.rounds = 'knockout';
      ev.seeds = [...ev.crews].sort((x, y) => this._lineupLevel(ev, y) - this._lineupLevel(ev, x) || (x < y ? -1 : 1));
      ev.fixtures = knockoutPairs(ev.seeds).map(([a, b], i) => makeFixture(`k1m${i + 1}`, a, b, set, 1, i));
    }
    for (const fx of ev.fixtures) this._fillFixture(ev, fx);
    this._progress(ev);
  }
  _lineupLevel(ev, cid) {
    const ids = (ev.lineups[cid]?.lines || []).flat();
    const lv = ids.map((id) => topLevel(this.state.players[id]?.levels).level);
    return lv.length ? lv.reduce((s, v) => s + v, 0) / lv.length : 0;
  }
  _fillFixture(ev, fx) {
    if (fx.bye) return;
    for (const l of fx.lines) { l.a = [...(ev.lineups[fx.a]?.lines[l.i] || [])]; l.b = [...(ev.lineups[fx.b]?.lines[l.i] || [])]; }
  }
  _lineFormat(ev, line) {
    const a = line.a.some((id) => !this.isCpu(id)), b = line.b.some((id) => !this.isCpu(id));
    return a && b ? LIVE_FORMAT : ev.format;
  }
  // Settle every line that can be settled now: walkovers for missing players,
  // sims for lines with no human in them.
  _resolveLines(ev, fx, { final = false } = {}) {
    for (const l of fx.lines) {
      if (l.result) continue;
      const need = lineSize(l.kind);
      const aOk = l.a.length === need, bOk = l.b.length === need;
      if (!aOk || !bOk) { l.result = { winner: aOk ? 'a' : bOk ? 'b' : null, games: [], how: aOk || bOk ? 'walkover' : 'void', at: this.now() }; continue; }
      const humans = this._humansIn(l);
      const humanA = l.a.some((id) => humans.includes(id)), humanB = l.b.some((id) => humans.includes(id));
      if (!humans.length || (final === 'sim')) { this._simLine(ev, fx, l); continue; }
      if (!final) continue;
      // the window has closed: one side reported -> it stands; nobody played -> walkover against the absent humans
      const rep = Object.values(l.reports || {})[0];
      if (rep) { l.result = { ...rep, how: 'played' }; continue; }
      if (humanA && humanB) { this._simLine(ev, fx, l); continue; }
      l.result = { winner: humanA ? 'b' : 'a', games: [], how: 'walkover', at: this.now() };
    }
  }
  _simLine(ev, fx, l) {
    const cards = this._cards([...l.a, ...l.b]);
    const ladder = ladderOf(l.kind);
    // each crew's scouting focus (set by its Analyst) helps against opponents who play that style
    const focus = (id) => this.state.crews[id]?.focus || null;
    const la = (teamLevel(l.a, cards, ladder) ?? 2.5) + scoutEdge(focus(fx.a), l.b, cards);
    const lb = (teamLevel(l.b, cards, ladder) ?? 2.5) + scoutEdge(focus(fx.b), l.a, cards);
    const r = simLine(la, lb, { doubles: l.kind === 'doubles', format: this._lineFormat(ev, l), rng: lineRng(ev.id, fx.id, l.i) });
    l.result = { winner: r.winner, games: r.games, how: 'sim', at: this.now() };
  }
  _progress(ev, opts = {}) {
    for (const fx of ev.fixtures) {
      if (fx.winner) continue;
      this._resolveLines(ev, fx, opts);
      const o = fixtureOutcome(fx);
      if (o.done) fx.winner = o.winner;
    }
    if (ev.kind === 'tournament' && ev.format.rounds === 'knockout') {
      const round = Math.max(...ev.fixtures.map((f) => f.round));
      const cur = ev.fixtures.filter((f) => f.round === round).sort((a, b) => a.slot - b.slot);
      if (cur.length > 1 && cur.every((f) => f.winner)) {
        const win = cur.map((f) => (f.winner === 'a' ? f.a : f.b));
        const set = LINE_SETS[ev.size];
        for (let i = 0; i < win.length; i += 2) {
          const fx = makeFixture(`k${round + 1}m${i / 2 + 1}`, win[i], win[i + 1] || null, set, round + 1, i / 2);
          this._fillFixture(ev, fx);
          ev.fixtures.push(fx);
        }
        this._progress(ev, opts.final ? { final: 'sim' } : opts);
        return;
      }
    }
    if (ev.fixtures.length && ev.fixtures.every((f) => f.winner)) this._finalize(ev);
  }
  _closeWindow(ev) {
    if (ev.kind === 'practice') { ev.status = 'done'; ev.closedAt = this.now(); ev.result = { matches: ev.practiceLog.length }; return; }
    this._progress(ev, { final: true });
    if (ev.status === 'live') this._finalize(ev);
  }
  _finalize(ev) {
    if (ev.status === 'done') return;
    ev.status = 'done';
    ev.closedAt = this.now();
    const isCpu = (id) => this.isCpu(id);
    const names = (ids) => ids.map((id) => this.state.crews[id]?.name || 'A closed crew');
    if (ev.kind === 'duel') {
      const fx = ev.fixtures[0], side = fx.winner;
      const plan = duelPlan(ev, side, { isCpu });
      for (const [id, n] of Object.entries(plan.money)) this.state.payouts[id] = (this.state.payouts[id] || 0) + n;
      ev.result = { winner: side, winners: [...(side === 'a' ? ev.sides.a : ev.sides.b)], money: plan.money, at: this.now() };
      return;
    }
    let ranking;
    if (ev.kind === 'battle') { const fx = ev.fixtures[0]; ranking = fx.winner === 'b' ? [fx.b, fx.a] : [fx.a, fx.b]; }
    else if (ev.format.rounds === 'round-robin') ranking = standings(ev.fixtures, ev.crews, (id) => ev.crews.indexOf(id)).map((r) => r.id);
    else {
      const reached = {};
      for (const fx of ev.fixtures) for (const [side, id] of [['a', fx.a], ['b', fx.b]]) if (id) reached[id] = Math.max(reached[id] || 0, fx.round + (fx.winner === side ? 0.5 : 0));
      ranking = [...ev.crews].sort((x, y) => (reached[y] || 0) - (reached[x] || 0) || ev.seeds.indexOf(x) - ev.seeds.indexOf(y));
    }
    const plan = rewardPlan(ev, ranking, { isCpu });
    for (const [cid, n] of Object.entries(plan.treasury)) {
      const c = this.state.crews[cid];
      if (!c) continue;
      c.treasury += n;
      this._log(c, 'system', 'prize', n, `${EVENT_KINDS[ev.kind]}: ${cid === plan.cup ? 'won' : `place ${ranking.indexOf(cid) + 1}`}`);
      if (cid === plan.cup) {
        c.cups++; c.wins++;
        c.trophies.unshift({ eventId: ev.id, kind: ev.kind, at: this.now(), vs: names(ev.crews.filter((x) => x !== cid)) });
        c.trophies.length = Math.min(c.trophies.length, LIMITS.trophies);
      } else c.losses++;
    }
    for (const [id, n] of Object.entries(plan.money)) this.state.payouts[id] = (this.state.payouts[id] || 0) + n;
    for (const id of plan.chests) this._award(id, { kind: 'chest', source: ev.kind === 'tournament' ? 'crew-tournament' : 'crew-battle', eventId: ev.id, won: true });
    const o = ev.kind === 'battle' ? fixtureOutcome(ev.fixtures[0]) : null;
    ev.result = { winner: plan.cup, ranking, lines: o ? o.lines : null, treasury: plan.treasury, money: plan.money, chests: plan.chests, at: this.now() };
  }

  // The human's own line: what to play (a match spec) and the result back.
  _pendingLine(ev, actor, { fixtureId, line } = {}) {
    for (const fx of ev.fixtures) {
      if (fixtureId && fx.id !== fixtureId) continue;
      if (fx.winner) continue;
      for (const l of fx.lines) {
        if (line !== undefined && line !== null && l.i !== line) continue;
        if (l.result || !(l.a.includes(actor) || l.b.includes(actor))) continue;
        const side = l.a.includes(actor) ? 'a' : 'b';
        if (l.reports?.[side]) continue;
        return { fx, l, side };
      }
    }
    return null;
  }
  matchSpec(actor, eventId, { fixtureId, line, opponents, partner } = {}) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    this._advance(ev);
    if (ev.status !== 'live') return fail(ev.status === 'done' ? 'closed' : 'not-open', ev.status === 'done' ? 'That event has finished.' : 'The window has not opened yet.');
    const names = Object.fromEntries(ev.crews.map((id) => [id, this.state.crews[id]?.name || '']));
    if (ev.kind === 'practice') {
      const crew = this.crewOf(actor);
      if (!crew || crew.id !== ev.host || ev.answers[actor]?.status !== 'accepted') return fail('not-invited', 'Sign up for this practice first.');
      const pool = Object.keys(ev.answers).filter((k) => k !== actor && ev.answers[k]?.status === 'accepted' && crew.members.some((m) => m.id === k));
      const opp = (Array.isArray(opponents) ? opponents : []).filter((id) => pool.includes(id));
      const mate = partner && pool.includes(partner) && !opp.includes(partner) ? partner : null;
      if (!(opp.length === 1 && !mate) && !(opp.length === 2 && mate)) return fail('bad-opponents', 'Choose one crew-mate to play, or a partner and two opponents.');
      const me = this.state.players[actor];
      const perks = this.perksOf(crew);
      const spec = friendlySpec({
        mode: 'crew-practice', rewardMode: 'crew-practice', kind: 'practice', title: 'Crew practice', subtitle: `${crew.name} practice courts`,
        me, partner: mate ? this.state.players[mate] : null, opponents: opp.map((id) => this.state.players[id]), format: ev.format,
        arena: ARENA_FOR.practice[Math.min(perks.court, ARENA_FOR.practice.length - 1)], perks, extra: { eventId: ev.id, crewId: crew.id },
      });
      if ([mate, ...opp].some((id) => id && !this.isCpu(id))) spec.flags.live = true;
      return ok({ spec });
    }
    const found = this._pendingLine(ev, actor, { fixtureId, line });
    if (!found) return fail('no-line', 'You have no line left to play in this event.');
    const ids = [...found.l.a, ...found.l.b];
    const spec = lineSpec({ ev: { ...ev, format: this._lineFormat(ev, found.l) }, fixture: found.fx, line: found.l, me: actor, cards: this._cards(ids), names, isHuman: (id) => !!this.state.players[id] && !this.isCpu(id) });
    return ok({ spec });
  }
  // result: a game.result() from the human's side ({ winner, games: [{ near, far }], forfeit })
  // with spec.humanSide, or already oriented { winner: 'a'|'b', games: [{ a, b }] }.
  reportLine(actor, eventId, { fixtureId, line, result, humanSide = 'near' } = {}) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    this._advance(ev);
    if (ev.status !== 'live') return fail('closed', ev.status === 'done' ? 'That event has already finished.' : 'The window has not opened yet.');
    if (ev.kind === 'practice') return this._reportPractice(ev, actor, result, humanSide);
    const found = this._pendingLine(ev, actor, { fixtureId, line });
    if (!found) return fail('no-line', 'That line is not yours to report, or it is already settled.');
    const { fx, l, side } = found;
    const r = result?.games?.[0] && 'a' in result.games[0] ? { winner: result.winner, games: result.games.map((g) => ({ a: int(g.a), b: int(g.b) })), forfeit: result.forfeit || null } : (() => {
      const opp = humanSide === 'near' ? 'far' : 'near';
      const games = (result?.games || []).map((g) => (side === 'a' ? { a: int(g[humanSide]), b: int(g[opp]) } : { a: int(g[opp]), b: int(g[humanSide]) }));
      const winner = result?.winner === humanSide ? side : result?.winner === opp ? (side === 'a' ? 'b' : 'a') : null;
      const forfeit = result?.forfeit ? (result.forfeit === humanSide ? side : side === 'a' ? 'b' : 'a') : null;
      return { winner, games, forfeit };
    })();
    if (r.winner !== 'a' && r.winner !== 'b') return fail('bad-score', 'The result needs a winner.');
    if (r.forfeit && !r.games.length) r.games = [{ a: 0, b: 0 }];
    const chk = checkGames(r.games, this._lineFormat(ev, l), { forfeit: !!r.forfeit });
    if (!chk.ok) return chk;
    if (!r.forfeit && ((chk.wa > chk.wb ? 'a' : 'b') !== r.winner)) return fail('bad-score', 'The winner does not match the score.');
    const rep = { winner: r.winner, games: r.games, forfeit: r.forfeit, by: actor, at: this.now() };
    const otherSide = side === 'a' ? 'b' : 'a';
    const humansOther = l[otherSide].some((id) => !this.isCpu(id));
    this._met(actor, l[otherSide]);
    if (!humansOther) l.result = { ...rep, how: 'played' };
    else {
      l.reports = { ...(l.reports || {}), [side]: rep };
      const theirs = l.reports[otherSide];
      if (!theirs) return ok({ waiting: true, line: null });
      const same = theirs.winner === rep.winner && JSON.stringify(theirs.games) === JSON.stringify(rep.games);
      if (!same) { l.reports = {}; return ok({ disputed: true }); }
      l.result = { ...rep, how: 'played' };
    }
    this._progress(ev);
    return ok({ line: l.result, won: l.result.winner === side, done: ev.status === 'done', result: ev.result, opponents: [...l[otherSide]] });
  }
  _reportPractice(ev, actor, result, humanSide) {
    if (ev.answers[actor]?.status !== 'accepted') return fail('not-invited', 'Sign up for this practice first.');
    ev.practiceLog.unshift({ by: actor, won: result?.winner === humanSide, at: this.now() });
    ev.practiceLog.length = Math.min(ev.practiceLog.length, LIMITS.practiceLog);
    return ok({ practice: true, won: result?.winner === humanSide });
  }
  _met(me, ids) {
    const p = this.state.players[me];
    if (!p) return;
    p.met = [...new Set([...ids.filter((x) => x !== me), ...(p.met || [])])].slice(0, LIMITS.met);
  }

  // ------------------------------------------------------------ follow
  _follows(a, b) { return this.state.follows.some((f) => f.from === a && f.to === b && f.status === 'accepted'); }
  follow(from, toId) {
    if (from === toId) return fail('self', 'You cannot follow yourself.');
    if (!this.state.players[from] || !this.state.players[toId]) return fail('no-player', 'No such player.');
    if (this.state.follows.some((f) => f.from === from && f.to === toId)) return fail('exists', 'You already sent a follow.');
    if (this.state.follows.filter((f) => f.from === from && f.status === 'pending').length >= LIMITS.pendingFollows) return fail('busy', 'Too many follows are waiting for an answer.');
    this.state.follows.push({ from, to: toId, status: 'pending', at: this.now() });
    return ok();
  }
  // Accepting offers a follow back (offerBack) when you do not follow them yet.
  respondFollow(me, fromId, accept) {
    const f = this.state.follows.find((x) => x.from === fromId && x.to === me && x.status === 'pending');
    if (!f) return fail('no-follow', 'No such follow request.');
    if (accept) { f.status = 'accepted'; f.at = this.now(); return ok({ accepted: true, offerBack: !this.state.follows.some((x) => x.from === me && x.to === fromId) }); }
    this.state.follows = this.state.follows.filter((x) => x !== f);
    return ok({ declined: true });
  }
  // Accept their follow and send one back, in one step.
  followBack(me, otherId) {
    const pending = this.state.follows.find((x) => x.from === otherId && x.to === me && x.status === 'pending');
    if (pending) { pending.status = 'accepted'; pending.at = this.now(); }
    if (this.state.follows.some((x) => x.from === me && x.to === otherId)) return ok({ accepted: !!pending, sent: false });
    const r = this.follow(me, otherId);
    return r.ok ? ok({ accepted: !!pending, sent: true }) : r;
  }
  unfollow(me, toId) {
    this.state.follows = this.state.follows.filter((f) => !(f.from === me && f.to === toId));
    return ok();
  }
  followState(me) {
    const named = (id) => ({ id, name: this.state.players[id]?.name || 'PLAYER', code: friendCode(id) });
    const F = this.state.follows;
    return {
      following: F.filter((f) => f.from === me && f.status === 'accepted').map((f) => ({ ...named(f.to), card: this.card(f.to, me) })).filter((x) => x.card),
      followers: F.filter((f) => f.to === me && f.status === 'accepted').map((f) => ({ ...named(f.from), followBack: !F.some((x) => x.from === me && x.to === f.from) })),
      sent: F.filter((f) => f.from === me && f.status === 'pending').map((f) => named(f.to)),
      incoming: F.filter((f) => f.to === me && f.status === 'pending').map((f) => named(f.from)),
    };
  }
  // A profile card is visible only once its owner accepted your follow (or it is yours).
  viewProfile(viewer, target) {
    if (!this.state.players[target]) return fail('no-player', 'No such player.');
    if (viewer !== target && !this._follows(viewer, target)) return fail('not-followed', 'This player has not accepted your follow yet.');
    return ok({ profile: this.card(target, viewer) });
  }
  // Players without a crew (seen in the last two weeks), closest in Level first: who a Captain can invite.
  freeAgents(near = null, limit = 12) {
    const t = this.now();
    const lvl = cleanLevel(near, null);
    return Object.values(this.state.players).filter((p) => !p.crewId && (p.cpu || t - (p.seen || 0) < LIMITS.keepDoneMs))
      .map((p) => ({ id: p.id, name: p.name, code: friendCode(p.id), level: topLevel(p.levels).level }))
      .sort((a, b) => (lvl !== null ? Math.abs(a.level - lvl) - Math.abs(b.level - lvl) : b.level - a.level) || (a.id < b.id ? -1 : 1))
      .slice(0, Math.max(1, Math.min(30, limit)));
  }
  // People you may want to follow: crew-mates, then recent opponents.
  suggestions(me) {
    const crew = this.crewOf(me);
    const known = new Set([me, ...this.state.follows.filter((f) => f.from === me).map((f) => f.to)]);
    const out = [];
    const add = (id, reason) => { if (!known.has(id) && this.state.players[id]) { known.add(id); out.push({ id, name: this.state.players[id].name, code: friendCode(id), reason }); } };
    for (const m of crew?.members || []) add(m.id, 'crew');
    for (const id of this.state.players[me]?.met || []) add(id, 'opponent');
    return out.slice(0, 12);
  }

  // ------------------------------------------------------------ match invites (inbox)
  // A real friend gets a private room code to join (made by the online
  // client's host()); it waits in their inbox for as long as the room lives.
  sendInvite(from, { to, kind, code, format = null, bestOf = 1, eventId = null } = {}) {
    if (!INVITE_KINDS[kind]) return fail('bad-kind', 'Unknown invite.');
    const t = this.state.players[to];
    if (!t || !this.state.players[from]) return fail('no-player', 'No such player.');
    if (from === to) return fail('self', 'You cannot invite yourself.');
    const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!CODE_RE.test(c)) return fail('bad-code', 'That room code is not valid.');
    if (kind === 'line') {
      const ev = this.state.events[eventId];
      const inLine = ev?.fixtures.some((fx) => fx.lines.some((l) => [...l.a, ...l.b].includes(from) && [...l.a, ...l.b].includes(to)));
      if (!inLine) return fail('not-invited', 'You can only send that to the people in your line.');
    } else if (!this._follows(from, to)) return fail('not-followed', 'You can invite players you follow, once they accept.');
    if (t.cpu) return fail('offline', 'That player is not online right now.');
    const now = this.now();
    const out = Object.values(this.state.inbox).flat().filter((x) => x.from === from && x.until > now);
    if (out.length >= LIMITS.invitesOut) return fail('busy', 'You have enough invites waiting. Give them a moment.');
    const fmt = kind === 'partner' ? (['team', 'full'].includes(format) ? format : 'team') : kind === 'friendly' ? 'singles' : String(format || 'singles').slice(0, 10);
    const inv = { id: this.newId('i'), from, fromName: this.state.players[from].name, kind, code: c, format: fmt, bestOf: bestOf === 3 ? 3 : 1, eventId: kind === 'line' ? eventId : null, at: now, until: now + LIMITS.inboxTtlMs };
    const list = (this.state.inbox[to] || []).filter((x) => x.until > now && x.from !== from);
    list.push(inv);
    this.state.inbox[to] = list.slice(-LIMITS.inboxMax);
    return ok({ invite: inv });
  }
  inboxFor(me) { const t = this.now(); return (this.state.inbox[me] || []).filter((x) => x.until > t); }
  // A friendly with a followed player who is not online live: played here,
  // never ranked. kind 'friendly' (singles against them) or 'partner'
  // (doubles together against a pair near your Level).
  friendSpec(me, friendId, kind = 'friendly') {
    const f = this.state.players[friendId], mine = this.state.players[me];
    if (!f || !mine) return fail('no-player', 'No such player.');
    if (!this._follows(me, friendId)) return fail('not-followed', 'You can invite players you follow, once they accept.');
    if (!f.cpu) return fail('live', 'This friend joins you online: send a room invite.');
    if (kind !== 'friendly' && kind !== 'partner') return fail('bad-kind', 'Unknown invite.');
    if (kind === 'friendly') {
      return ok({ spec: friendlySpec({ mode: 'friendly', rewardMode: 'quick', kind: 'friendly', title: 'Friendly', subtitle: `With ${f.name}`, me: mine, opponents: [f], format: LENGTHS.short, arena: 'park' }) });
    }
    const pair = ((mine.levels?.doubles ?? 2.5) + (f.levels?.doubles ?? 2.5)) / 2;
    const opp = Object.values(this.state.players).filter((p) => p.cpu && p.id !== friendId)
      .sort((a, b) => Math.abs((a.levels?.doubles ?? 2.5) - pair) - Math.abs((b.levels?.doubles ?? 2.5) - pair) || (a.id < b.id ? -1 : 1)).slice(0, 2);
    if (opp.length < 2) return fail('no-opponents', 'No pair is free to play right now.');
    return ok({ spec: friendlySpec({ mode: 'friendly', rewardMode: 'quick', kind: 'partner', title: 'Friendly doubles', subtitle: `${mine.name} and ${f.name}`, me: mine, partner: f, opponents: opp, format: LENGTHS.short, arena: 'park' }) });
  }
  dismissInvite(me, id) {
    const list = (this.state.inbox[me] || []).filter((x) => x.id !== id);
    if (list.length) this.state.inbox[me] = list; else delete this.state.inbox[me];
    return ok();
  }

  // ------------------------------------------------------------ views
  _memberCard(id, viewer) {
    const c = this.card(id, viewer);
    return c ? { id, name: c.name, code: c.code, levels: c.levels, top: c.top, look: c.look, style: c.style, cpu: c.cpu } : { id, name: 'PLAYER', code: friendCode(id), levels: cleanLevels({}), top: { ladder: 'singles', level: 2.5 }, look: null, style: 'allround', cpu: false };
  }
  _spendView(crew, s, viewer) {
    const name = (id) => (id === 'system' ? 'Entry due' : this.state.players[id]?.name || 'a former member');
    const role = this.signRole(crew, s, viewer);
    const canDecline = this.rolesOf(crew, viewer).some((r) => r === 'captain' || r === 'treasurer');
    const treasurers = this.holders(crew, 'treasurer').filter((id) => id !== (s.sign.captain || this.captainOf(crew)));
    return {
      ...s, kindName: SPEND_KINDS[s.kind], byName: name(s.by),
      signed: { captain: s.sign.captain ? name(s.sign.captain) : null, treasurer: s.sign.treasurer ? name(s.sign.treasurer) : null },
      canSign: !!role, signAs: role, canDecline, canWithdraw: s.by === viewer,
      blocked: !s.sign.treasurer && !treasurers.length ? 'Needs a Treasurer who is not the Captain.' : null,
      short: Math.max(0, s.amount - crew.treasury),
    };
  }
  eventView(ev, viewer) {
    const myCrew = this.crewOf(viewer);
    const name = (id) => this.state.players[id]?.name || 'PLAYER';
    const lite = (id, ladder) => ({ id, name: name(id), level: this.state.players[id]?.levels?.[ladder] ?? null, me: id === viewer });
    const showAll = ev.status === 'live' || ev.status === 'done';
    const pending = ev.status === 'live' ? this._pendingLine(ev, viewer) : null;
    return {
      id: ev.id, kind: ev.kind, kindName: EVENT_KINDS[ev.kind], host: ev.host, by: ev.by, byName: name(ev.by),
      crews: [...ev.crews], names: Object.fromEntries(ev.crews.map((id) => [id, this.state.crews[id]?.name || 'A closed crew'])),
      tags: Object.fromEntries(ev.crews.map((id) => [id, this.state.crews[id]?.tag || ''])),
      players: ev.players.map((id) => ({ id, name: name(id), level: topLevel(this.state.players[id]?.levels).level, answer: ev.answers[id]?.status || null })),
      sides: ev.sides ? { a: ev.sides.a.map((id) => lite(id, ev.ladder || 'singles')), b: ev.sides.b.map((id) => lite(id, ev.ladder || 'singles')) } : null,
      size: ev.size, ladder: ev.ladder || null, lines: ev.size ? LINE_SETS[ev.size] : null, length: ev.length, format: ev.format, entry: ev.entry, pool: ev.pool, entries: { ...ev.entries },
      answers: Object.fromEntries(Object.entries(ev.answers).map(([k, a]) => [k, { status: a.status, windows: a.windows }])),
      proposed: ev.proposed, agreed: ev.agreed, status: ev.status, created: ev.created,
      lineup: myCrew && ev.lineups[myCrew.id] ? ev.lineups[myCrew.id].lines.map((l, i) => l.map((id) => lite(id, ladderOf(LINE_SETS[ev.size]?.[i])))) : null,
      lineupBy: myCrew && ev.lineups[myCrew.id] ? name(ev.lineups[myCrew.id].by) : null,
      sitOut: myCrew ? (ev.sitOut[myCrew.id] || []).includes(viewer) : false,
      fixtures: showAll ? ev.fixtures.map((fx) => ({
        id: fx.id, a: fx.a, b: fx.b, round: fx.round, slot: fx.slot, bye: fx.bye, winner: fx.winner,
        lines: fx.lines.map((l) => ({ i: l.i, kind: l.kind, a: l.a.map((id) => lite(id, ladderOf(l.kind))), b: l.b.map((id) => lite(id, ladderOf(l.kind))), result: l.result, mine: l.a.includes(viewer) || l.b.includes(viewer), waiting: !!(l.reports && Object.keys(l.reports).length) })),
      })) : [],
      table: ev.kind === 'tournament' && showAll && ev.format.rounds === 'round-robin' ? standings(ev.fixtures, ev.crews, (id) => ev.crews.indexOf(id)) : null,
      seeds: ev.seeds || null,
      result: ev.result,
      myLine: pending ? { fixtureId: pending.fx.id, line: pending.l.i, kind: pending.l.kind } : null,
      practice: ev.kind === 'practice' ? { mine: ev.practiceLog.filter((x) => x.by === viewer).length, total: ev.practiceLog.length } : null,
    };
  }
  // Everything a member may see. Strangers get only summary().
  view(crewId, viewer) {
    const crew = this.state.crews[crewId];
    if (!crew) return fail('no-crew', 'That crew does not exist.');
    if (!this.rolesOf(crew, viewer).length) return ok({ crew: this.summary(crew), member: false });
    const my = this.rolesOf(crew, viewer);
    const can = Object.fromEntries(Object.keys(PERMS).map((k) => [k, this.can(crew, viewer, k)]));
    const person = (id) => this._memberCard(id, viewer);
    return ok({
      member: true,
      crew: {
        ...this.summary(crew), treasury: crew.treasury, reserved: this.reservedOf(crew), court: crew.court, training: this.trainingActive(crew) ? crew.training : null,
        focus: crew.focus, focusName: crew.focus ? STYLE_NAMES[crew.focus] : null, createdAt: crew.createdAt, baseCap: crew.baseCap, extraSlots: crew.extraSlots, slotPrice: slotPrice(crew),
        lockerSize: crew.lockerSize, trophies: crew.trophies,
        members: crew.members.map((m) => ({ ...person(m.id), roles: m.roles, joinedAt: m.joinedAt, me: m.id === viewer })),
        requests: can.decideRequest ? crew.requests.map((r) => ({ ...person(r.id), at: r.at })) : [],
        invites: can.recruit ? crew.invites.map((r) => ({ ...person(r.id), at: r.at })) : [],
        spends: crew.spends.map((s) => this._spendView(crew, s, viewer)),
        spendLog: crew.spendLog.map((s) => ({ ...s, kindName: SPEND_KINDS[s.kind] })),
        locker: crew.locker.map((g) => ({ ...g, name: BY_ID[g.id]?.name || g.id, rarity: BY_ID[g.id]?.rarity || 'common', slot: BY_ID[g.id]?.slot || '', holder: g.loanedTo ? this.state.players[g.loanedTo]?.name || '' : null })),
        ledger: crew.ledger.slice(0, 20),
        perks: this.perksOf(crew),
      },
      me: { id: viewer, roles: my, can, signer: { captain: my.includes('captain'), treasurer: my.includes('treasurer') } },
      events: this.eventsFor(viewer).map((e) => this.eventView(e, viewer)),
    });
  }
  // The one answer a client needs to draw everything: my crew, my invites, follows, inbox.
  mine(me) {
    const c = this.crewOf(me);
    const base = {
      invites: this.invitesFor(me), requested: this.requestedBy(me), payout: this.payoutFor(me), awards: this.awardsFor(me), loans: this.loansFor(me),
      follow: this.followState(me), code: friendCode(me), inbox: this.inboxFor(me), card: this.card(me), suggestions: this.suggestions(me),
    };
    if (!c) return { ok: true, crew: null, events: this.eventsFor(me).map((e) => this.eventView(e, me)), ...base };
    return { ...this.view(c.id, me), ...base };
  }
}

export { LADDERS, STYLE_NAMES };

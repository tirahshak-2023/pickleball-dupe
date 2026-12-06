// Crews: player groups in the style of clan systems. One pure, DOM-free
// service holds all crew state and every rule, so the SAME code runs on the
// server (shared crews, server/crews.js) and in the browser (local-first
// crews when offline, src/crew-client.js). Every method returns
// { ok: true, ... } or { ok: false, reason, message }; nothing throws for a
// rule violation.
//
// Rules (Owner decisions 2026-11-23, see README "Crews"):
//  - Join policy: open, by request, or by invite.
//  - Roles: Captain, Vice Captain, Treasurer, Coach, Analyst, Member. One
//    person may hold several roles (a new crew's founder holds Captain,
//    Coach and Treasurer until others take them over).
//  - Leaving works both ways: a member can leave; the Captain or a Vice
//    Captain can remove a member. Leavers keep their own earnings (what
//    they were already granted stays claimable by them); the treasury stays
//    with the crew.
//  - The treasury is in-game coins only. Approved uses: banner and kit
//    colours (Captain), crew-only practice courts (Treasurer), a training
//    week (Coach runs it), gear loans (Treasurer), and allotments to a
//    member (raised by the Treasurer, approved by the Captain: two different
//    people). Rejected: a travel fund, prize bonuses. Neither exists here.
//  - Crew battles, tournaments and doubles sessions are scheduled as time
//    WINDOWS agreed by everyone involved, never one exact time.
//  - Follow: you send a follow; only if the player accepts can you see their
//    profile card.
//  - No chat: nothing in this file stores free text from players except
//    names and tags, which are sanitised.
import { BY_ID, PRICE } from './gear.js';

export const ROLES = ['captain', 'vice', 'treasurer', 'coach', 'analyst', 'member'];
export const ROLE_NAMES = { captain: 'Captain', vice: 'Vice Captain', treasurer: 'Treasurer', coach: 'Coach', analyst: 'Analyst', member: 'Member' };
export const ROLE_BLURB = {
  captain: 'Recruits, edits the banner and kit, approves allotments, removes members.',
  vice: 'Removes members. Steps in for the Captain.',
  treasurer: 'Runs the treasury: gear loans, practice courts, raises allotments.',
  coach: 'Picks the lineup, sets the match windows, runs the training week.',
  analyst: 'Sets the crew\'s scouting focus: which style we prepare for.',
  member: 'Plays for the crew.',
};
// what each role may do; the service checks these, the UI reads them to show
// or hide buttons
export const PERMS = {
  recruit: ['captain'],
  setPolicy: ['captain'],
  assignRoles: ['captain'],
  remove: ['captain', 'vice'],
  editBanner: ['captain'],
  buySlot: ['captain'],
  approveAllotment: ['captain'],
  raiseAllotment: ['treasurer'],
  gearLoans: ['treasurer'],
  practiceCourt: ['treasurer'],
  trainingWeek: ['coach'],
  schedule: ['coach'],
  lineup: ['coach'],
  scoutingFocus: ['analyst'],
};

export const POLICIES = { open: 'Open', request: 'By request', invite: 'Invite only' };
export const EMBLEMS = ['bolt', 'paddle', 'oak', 'wave', 'peak', 'star', 'flame', 'anchor'];
export const SCOUT_FOCUS = ['allround', 'banger', 'dinker', 'lobber', 'counter'];
export const EVENT_KINDS = { battle: 'Crew battle', tournament: 'Crew tournament', doubles: 'Doubles session' };

export const LIMITS = {
  minCap: 15, freeCap: 20, maxCap: 30, slotPrice: 400, // coins per extra slot above 20
  bannerPrice: 200, courtPrices: [800, 1600, 3200], trainingWeekPrice: 600, trainingWeekDays: 7,
  trainingXpBonus: 0.2, courtXp: 60, // practice court: bonus XP per level, once a day
  loansPerMember: 1, lockerMax: 12,
  windowMin: 60 * 60_000, windowMax: 7 * 24 * 3_600_000, horizon: 30 * 24 * 3_600_000, maxWindows: 5,
  maxCrews: 2000, maxEvents: 4000, maxLineup: 8, ledger: 60,
  battleReward: { winner: 300, loser: 100 }, tournamentReward: { winner: 500, loser: 120 },
  minLevelCap: 50,
};

const HEX = /^#[0-9a-f]{6}$/i;
const fail = (reason, message) => ({ ok: false, reason, message });
const ok = (extra = {}) => ({ ok: true, ...extra });

export const cleanName = (s, n = 18) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9 .'&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
export const cleanTag = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function rid(prefix, bytes = 6) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return prefix + [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, bytes * 2 - 2);
}
// the code a player gives a friend: derived from the id so it is stable
export const friendCode = (id) => 'P-' + String(id).replace(/^p/, '').slice(0, 6).toUpperCase();

export const emptyState = () => ({ v: 1, crews: {}, players: {}, follows: [], events: {}, payouts: {} });

export class CrewService {
  constructor(state = emptyState(), { now = () => Date.now() } = {}) {
    this.state = state;
    for (const k of Object.keys(emptyState())) if (!(k in state)) state[k] = emptyState()[k];
    this.now = now;
  }

  // ------------------------------------------------------------ players
  // Create or refresh the public card of a player. The card is all a crew
  // or a follower ever sees of someone.
  upsertPlayer(id, card = {}) {
    if (!/^p[a-z0-9]{8,24}$/.test(String(id))) return fail('bad-id', 'Invalid player id.');
    const prev = this.state.players[id];
    const name = cleanName(card.name, 12) || prev?.name || 'PLAYER';
    const num = (v, lo, hi, d = 0) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
    const look = card.look && typeof card.look === 'object' ? {
      skin: num(card.look.skin, 0, 9, 2), hair: String(card.look.hair || 'short').slice(0, 12),
      hairColor: HEX.test(card.look.hairColor) ? card.look.hairColor : '#2b1d14', top: HEX.test(card.look.top) ? card.look.top : '#e2432a',
      shorts: HEX.test(card.look.shorts) ? card.look.shorts : '#1c2433',
    } : prev?.look || null;
    const out = {
      id, name, look, level: num(card.level, 1, LIMITS.minLevelCap, prev?.level || 1), rating: num(card.rating, 100, 4000, prev?.rating || 1000),
      titles: num(card.titles, 0, 99, prev?.titles || 0), gear: num(card.gear, 0, 999, prev?.gear || 0), chests: num(card.chests, 0, 99999, prev?.chests || 0),
      crewId: prev?.crewId || null, seen: this.now(),
    };
    this.state.players[id] = out;
    return ok({ player: out });
  }

  player(id) { return this.state.players[id] || null; }
  playerByCode(code) {
    const c = String(code || '').toUpperCase().trim();
    return Object.values(this.state.players).find((p) => friendCode(p.id) === c) || null;
  }

  // ------------------------------------------------------------ crews
  crewOf(playerId) { const c = this.state.players[playerId]?.crewId; return c ? this.state.crews[c] || null : null; }
  rolesOf(crew, playerId) { return crew?.members.find((m) => m.id === playerId)?.roles || []; }
  can(crew, playerId, perm) { return this.rolesOf(crew, playerId).some((r) => PERMS[perm].includes(r)); }
  _need(crewId, playerId, perm) {
    const crew = this.state.crews[crewId];
    if (!crew) return { err: fail('no-crew', 'That crew does not exist.') };
    if (!this.rolesOf(crew, playerId).length) return { err: fail('not-member', 'You are not in that crew.') };
    if (perm && !this.can(crew, playerId, perm)) {
      const who = PERMS[perm].map((r) => ROLE_NAMES[r]).join(' or ');
      return { err: fail('no-permission', `Only the ${who} can do that.`) };
    }
    return { crew };
  }
  _log(crew, by, kind, amount, note) {
    crew.ledger.unshift({ t: this.now(), by, kind, amount, note });
    crew.ledger.length = Math.min(crew.ledger.length, LIMITS.ledger);
  }

  create(playerId, { name, tag, policy = 'request', emblem = 'bolt', primary = '#e2432a', secondary = '#1c2433', minLevel = 1 } = {}) {
    const p = this.state.players[playerId];
    if (!p) return fail('no-player', 'Create your player first.');
    if (p.crewId) return fail('in-crew', 'Leave your current crew first.');
    const n = cleanName(name), t = cleanTag(tag) || cleanTag(n.replace(/ /g, '')).slice(0, 4);
    if (n.length < 3) return fail('bad-name', 'A crew name needs at least 3 letters.');
    if (t.length < 2) return fail('bad-tag', 'A crew tag needs 2 to 5 letters or digits.');
    if (!POLICIES[policy]) return fail('bad-policy', 'Choose open, request or invite.');
    if (Object.keys(this.state.crews).length >= LIMITS.maxCrews) return fail('full', 'The crew directory is full.');
    if (Object.values(this.state.crews).some((c) => c.tag === t || c.name === n)) return fail('taken', 'That crew name or tag is taken.');
    const crew = {
      id: rid('c'), name: n, tag: t, policy, minLevel: Math.max(1, Math.min(LIMITS.minLevelCap, Math.round(minLevel) || 1)),
      emblem: EMBLEMS.includes(emblem) ? emblem : 'bolt', primary: HEX.test(primary) ? primary.toLowerCase() : '#e2432a', secondary: HEX.test(secondary) ? secondary.toLowerCase() : '#1c2433',
      capacity: LIMITS.freeCap, createdAt: this.now(), treasury: 0, cups: 0, wins: 0, losses: 0, ledger: [],
      members: [{ id: playerId, roles: ['captain', 'coach', 'treasurer'], joinedAt: this.now() }],
      requests: [], invites: [], pending: [], locker: [], court: 0, training: null, focus: null, lineups: {},
    };
    this.state.crews[crew.id] = crew;
    p.crewId = crew.id;
    return ok({ crew });
  }

  // Public directory entry (no treasury detail).
  summary(crew) {
    return {
      id: crew.id, name: crew.name, tag: crew.tag, policy: crew.policy, minLevel: crew.minLevel, emblem: crew.emblem, primary: crew.primary, secondary: crew.secondary,
      members: crew.members.length, capacity: crew.capacity, cups: crew.cups, wins: crew.wins, losses: crew.losses,
      captain: this.state.players[crew.members.find((m) => m.roles.includes('captain'))?.id]?.name || '',
    };
  }
  directory({ query = '', policy = null } = {}) {
    const q = cleanName(query, 20);
    return Object.values(this.state.crews)
      .filter((c) => (!policy || c.policy === policy) && (!q || c.name.includes(q) || c.tag.includes(q)))
      .sort((a, b) => b.cups - a.cups || b.members.length - a.members.length || a.name.localeCompare(b.name))
      .slice(0, 40).map((c) => this.summary(c));
  }

  // ------------------------------------------------------------ joining
  _admit(crew, playerId) {
    crew.members.push({ id: playerId, roles: ['member'], joinedAt: this.now() });
    this.state.players[playerId].crewId = crew.id;
    crew.requests = crew.requests.filter((r) => r !== playerId);
    crew.invites = crew.invites.filter((r) => r !== playerId);
  }
  _joinCheck(crew, p) {
    if (!p) return fail('no-player', 'Create your player first.');
    if (p.crewId) return fail('in-crew', 'Leave your current crew first.');
    if (crew.members.length >= crew.capacity) return fail('full', 'That crew is full.');
    if (p.level < crew.minLevel) return fail('level', `This crew asks for level ${crew.minLevel}.`);
    return null;
  }
  // open: you are in. request: the Captain decides. invite only: an invite is needed.
  join(playerId, crewId) {
    const crew = this.state.crews[crewId], p = this.state.players[playerId];
    if (!crew) return fail('no-crew', 'That crew does not exist.');
    const bad = this._joinCheck(crew, p);
    if (bad) return bad;
    if (crew.invites.includes(playerId)) { this._admit(crew, playerId); return ok({ joined: true }); }
    if (crew.policy === 'open') { this._admit(crew, playerId); return ok({ joined: true }); }
    if (crew.policy === 'request') {
      if (!crew.requests.includes(playerId)) {
        if (crew.requests.length >= 50) return fail('busy', 'Too many pending requests. Try later.');
        crew.requests.push(playerId);
      }
      return ok({ joined: false, requested: true });
    }
    return fail('invite-only', 'This crew only takes players it invites.');
  }
  cancelRequest(playerId, crewId) {
    const crew = this.state.crews[crewId];
    if (crew) crew.requests = crew.requests.filter((r) => r !== playerId);
    return ok();
  }
  decideRequest(actor, crewId, playerId, accept) {
    const { crew, err } = this._need(crewId, actor, 'recruit');
    if (err) return err;
    if (!crew.requests.includes(playerId)) return fail('no-request', 'No such request.');
    if (!accept) { crew.requests = crew.requests.filter((r) => r !== playerId); return ok({ declined: true }); }
    const bad = this._joinCheck(crew, this.state.players[playerId]);
    if (bad) { if (bad.reason !== 'full') crew.requests = crew.requests.filter((r) => r !== playerId); return bad; }
    this._admit(crew, playerId);
    return ok({ joined: true });
  }
  invite(actor, crewId, targetId) {
    const { crew, err } = this._need(crewId, actor, 'recruit');
    if (err) return err;
    const t = this.state.players[targetId];
    if (!t) return fail('no-player', 'No such player.');
    if (t.crewId) return fail('in-crew', 'That player is already in a crew.');
    if (crew.members.length >= crew.capacity) return fail('full', 'Your crew is full.');
    if (!crew.invites.includes(targetId)) crew.invites.push(targetId);
    return ok();
  }
  requestedBy(playerId) { return Object.values(this.state.crews).filter((c) => c.requests.includes(playerId)).map((c) => c.id); }
  invitesFor(playerId) {
    return Object.values(this.state.crews).filter((c) => c.invites.includes(playerId)).map((c) => this.summary(c));
  }
  declineInvite(playerId, crewId) {
    const crew = this.state.crews[crewId];
    if (crew) crew.invites = crew.invites.filter((r) => r !== playerId);
    return ok();
  }
  setPolicy(actor, crewId, policy, minLevel) {
    const { crew, err } = this._need(crewId, actor, 'setPolicy');
    if (err) return err;
    if (!POLICIES[policy]) return fail('bad-policy', 'Choose open, request or invite.');
    crew.policy = policy;
    if (minLevel !== undefined) crew.minLevel = Math.max(1, Math.min(LIMITS.minLevelCap, Math.round(minLevel) || 1));
    return ok();
  }

  // ------------------------------------------------------------ leaving and removing
  // The person's own earnings are never touched: anything already granted to
  // them stays claimable (state.payouts). The treasury stays with the crew.
  _release(crew, playerId) {
    crew.members = crew.members.filter((m) => m.id !== playerId);
    if (this.state.players[playerId]) this.state.players[playerId].crewId = null;
    crew.requests = crew.requests.filter((r) => r !== playerId);
    // loans return to the locker
    for (const g of crew.locker) if (g.loanedTo === playerId) { g.loanedTo = null; g.until = null; }
    crew.pending = crew.pending.filter((a) => a.to !== playerId);
    for (const lineup of Object.values(crew.lineups)) { const i = lineup.indexOf(playerId); if (i >= 0) lineup.splice(i, 1); }
  }
  leave(playerId) {
    const crew = this.crewOf(playerId);
    if (!crew) return fail('no-crew', 'You are not in a crew.');
    const mine = this.rolesOf(crew, playerId);
    if (crew.members.length === 1) {
      // the last member leaving closes the crew; its treasury goes with it (in-game coins only)
      this._release(crew, playerId);
      delete this.state.crews[crew.id];
      for (const e of Object.values(this.state.events)) if (e.crews.includes(crew.id)) this._dropCrewFromEvent(e, crew.id);
      return ok({ disbanded: true });
    }
    if (mine.includes('captain')) return fail('transfer-captain', 'Hand the Captain role to someone else before you leave.');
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
  // Roles are toggled one at a time so a person can hold several. 'member'
  // is implicit. The Captain role moves (it is never held by two people).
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
      t.roles = [...new Set(['captain', ...t.roles.filter((r) => r !== 'member')])];
      // anything awaiting the old Captain's approval is cleared
      crew.pending = [];
      return ok();
    }
    const set = new Set(t.roles.filter((r) => r !== 'member'));
    if (on) set.add(role); else set.delete(role);
    t.roles = set.size ? ROLES.filter((r) => set.has(r)) : ['member'];
    // a role cannot be left with nobody to hold it where the crew still needs it: the Captain is always present
    return ok();
  }
  setFocus(actor, crewId, focus) {
    const { crew, err } = this._need(crewId, actor, 'scoutingFocus');
    if (err) return err;
    if (focus !== null && !SCOUT_FOCUS.includes(focus)) return fail('bad-focus', 'Unknown style.');
    crew.focus = focus;
    return ok();
  }

  // ------------------------------------------------------------ treasury
  deposit(actor, crewId, amount) {
    const { crew, err } = this._need(crewId, actor);
    if (err) return err;
    const n = Math.floor(Number(amount));
    if (!(n >= 1 && n <= 100000)) return fail('bad-amount', 'Choose an amount from 1 to 100,000 coins.');
    crew.treasury += n;
    this._log(crew, actor, 'deposit', n, '');
    return ok({ treasury: crew.treasury });
  }
  _spend(crew, actor, n, kind, note) {
    if (crew.treasury < n) return fail('treasury', `The treasury has ${crew.treasury} coins; this costs ${n}.`);
    crew.treasury -= n;
    this._log(crew, actor, kind, -n, note);
    return null;
  }
  setBanner(actor, crewId, { emblem, primary, secondary }) {
    const { crew, err } = this._need(crewId, actor, 'editBanner');
    if (err) return err;
    if (emblem !== undefined && !EMBLEMS.includes(emblem)) return fail('bad-emblem', 'Unknown emblem.');
    if ((primary !== undefined && !HEX.test(primary)) || (secondary !== undefined && !HEX.test(secondary))) return fail('bad-colour', 'Colours are #rrggbb.');
    const spent = this._spend(crew, actor, LIMITS.bannerPrice, 'banner', 'Banner and kit colours');
    if (spent) return spent;
    if (emblem) crew.emblem = emblem;
    if (primary) crew.primary = primary.toLowerCase();
    if (secondary) crew.secondary = secondary.toLowerCase();
    return ok();
  }
  buySlot(actor, crewId) {
    const { crew, err } = this._need(crewId, actor, 'buySlot');
    if (err) return err;
    if (crew.capacity >= LIMITS.maxCap) return fail('max', `A crew holds at most ${LIMITS.maxCap} players.`);
    const price = crew.capacity < LIMITS.freeCap ? 0 : LIMITS.slotPrice;
    const spent = price ? this._spend(crew, actor, price, 'slot', 'Extra crew slot') : null;
    if (spent) return spent;
    crew.capacity++;
    return ok({ capacity: crew.capacity });
  }
  upgradeCourt(actor, crewId) {
    const { crew, err } = this._need(crewId, actor, 'practiceCourt');
    if (err) return err;
    if (crew.court >= LIMITS.courtPrices.length) return fail('max', 'The practice courts are fully built.');
    const spent = this._spend(crew, actor, LIMITS.courtPrices[crew.court], 'court', `Crew practice courts, level ${crew.court + 1}`);
    if (spent) return spent;
    crew.court++;
    return ok({ court: crew.court });
  }
  startTrainingWeek(actor, crewId) {
    const { crew, err } = this._need(crewId, actor, 'trainingWeek');
    if (err) return err;
    if (crew.training && crew.training.until > this.now()) return fail('active', 'A training week is already running.');
    const spent = this._spend(crew, actor, LIMITS.trainingWeekPrice, 'training', 'Training week');
    if (spent) return spent;
    crew.training = { from: this.now(), until: this.now() + LIMITS.trainingWeekDays * 86_400_000, by: actor };
    return ok({ training: crew.training });
  }
  trainingActive(crew) { return !!(crew?.training && crew.training.until > this.now()); }

  // Allotment: the Treasurer raises it, the Captain approves, and they must
  // be two different people. The coins move to the member's own payout.
  raiseAllotment(actor, crewId, to, amount) {
    const { crew, err } = this._need(crewId, actor, 'raiseAllotment');
    if (err) return err;
    if (!crew.members.some((m) => m.id === to)) return fail('not-member', 'That player is not in the crew.');
    const n = Math.floor(Number(amount));
    if (!(n >= 1)) return fail('bad-amount', 'Choose an amount of at least 1 coin.');
    const reserved = crew.pending.reduce((s, a) => s + a.amount, 0);
    if (crew.treasury - reserved < n) return fail('treasury', 'Not enough free coins in the treasury.');
    if (crew.pending.length >= 10) return fail('busy', 'Too many allotments are waiting for approval.');
    const a = { id: rid('a', 4), to, amount: n, by: actor, at: this.now() };
    crew.pending.push(a);
    return ok({ allotment: a });
  }
  decideAllotment(actor, crewId, id, approve) {
    const { crew, err } = this._need(crewId, actor, 'approveAllotment');
    if (err) return err;
    const a = crew.pending.find((x) => x.id === id);
    if (!a) return fail('no-allotment', 'No such allotment.');
    if (a.by === actor) return fail('same-person', 'An allotment needs a second person to approve it.');
    crew.pending = crew.pending.filter((x) => x !== a);
    if (!approve) return ok({ declined: true });
    if (crew.treasury < a.amount) return fail('treasury', 'The treasury no longer holds that much.');
    crew.treasury -= a.amount;
    this.state.payouts[a.to] = (this.state.payouts[a.to] || 0) + a.amount;
    this._log(crew, actor, 'allotment', -a.amount, `To ${this.state.players[a.to]?.name || 'a member'}`);
    return ok({ approved: true });
  }
  // Coins granted to a player (allotments, crew battle prizes). They are the
  // player's own earnings: leaving a crew never removes them.
  payoutFor(playerId) { return this.state.payouts[playerId] || 0; }
  claimPayout(playerId) {
    const n = this.state.payouts[playerId] || 0;
    delete this.state.payouts[playerId];
    return ok({ coins: n });
  }

  // ------------------------------------------------------------ gear loans
  buyGear(actor, crewId, itemId) {
    const { crew, err } = this._need(crewId, actor, 'gearLoans');
    if (err) return err;
    const g = BY_ID[itemId];
    if (!g) return fail('no-item', 'Unknown item.');
    if (crew.locker.length >= LIMITS.lockerMax) return fail('full', 'The crew locker is full.');
    if (crew.locker.some((x) => x.id === itemId)) return fail('owned', 'The crew already has that item.');
    const spent = this._spend(crew, actor, PRICE[g.rarity], 'gear', g.name);
    if (spent) return spent;
    crew.locker.push({ id: itemId, loanedTo: null, until: null });
    return ok();
  }
  loanGear(actor, crewId, itemId, to, days = 7) {
    const { crew, err } = this._need(crewId, actor, 'gearLoans');
    if (err) return err;
    const item = crew.locker.find((x) => x.id === itemId);
    if (!item) return fail('no-item', 'The crew does not own that item.');
    if (item.loanedTo) return fail('loaned', 'That item is already on loan.');
    if (!crew.members.some((m) => m.id === to)) return fail('not-member', 'That player is not in the crew.');
    if (crew.locker.filter((x) => x.loanedTo === to).length >= LIMITS.loansPerMember) return fail('limit', 'That member already has a loan.');
    item.loanedTo = to;
    item.until = this.now() + Math.max(1, Math.min(30, Math.round(days))) * 86_400_000;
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
  // ids of items this player may use right now (expired loans fall away)
  loansFor(playerId) {
    const crew = this.crewOf(playerId);
    if (!crew) return [];
    const t = this.now();
    return crew.locker.filter((x) => x.loanedTo === playerId && x.until > t).map((x) => x.id);
  }

  // ------------------------------------------------------------ scheduling
  // A window is { start, end } in epoch ms. Never a single instant: it must
  // run at least an hour, so people can agree on a stretch of time.
  _windows(list) {
    if (!Array.isArray(list) || !list.length || list.length > LIMITS.maxWindows) return null;
    const t = this.now(), out = [];
    for (const w of list) {
      const s = Math.floor(Number(w?.start)), e = Math.floor(Number(w?.end));
      if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
      if (e - s < LIMITS.windowMin || e - s > LIMITS.windowMax || e < t || s > t + LIMITS.horizon) return null;
      out.push({ start: s, end: e });
    }
    return out;
  }
  // earliest stretch (>= windowMin) that every list of windows has in common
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

  // kind: battle (host + 1 crew), tournament (host + 2 or more crews),
  // doubles (own crew only; members sign up).
  createEvent(actor, crewId, { kind, invite = [], windows, format = 'mixed' }) {
    const { crew, err } = this._need(crewId, actor, 'schedule');
    if (err) return err;
    if (!EVENT_KINDS[kind]) return fail('bad-kind', 'Unknown event type.');
    const w = this._windows(windows);
    if (!w) return fail('bad-window', `Offer 1 to ${LIMITS.maxWindows} time windows, each at least an hour long, within the next 30 days.`);
    const guests = [...new Set(invite)].filter((id) => id !== crewId);
    if (kind === 'battle' && guests.length !== 1) return fail('bad-guests', 'A crew battle needs exactly one other crew.');
    if (kind === 'tournament' && guests.length < 2) return fail('bad-guests', 'A tournament needs at least two other crews.');
    if (kind === 'tournament' && guests.length > 7) return fail('bad-guests', 'A tournament takes at most eight crews.');
    if (kind === 'doubles' && guests.length) return fail('bad-guests', 'A doubles session is within your own crew.');
    if (guests.some((id) => !this.state.crews[id])) return fail('no-crew', 'One of the invited crews does not exist.');
    if (Object.keys(this.state.events).length >= LIMITS.maxEvents) return fail('full', 'Too many events right now.');
    const ev = {
      id: rid('e', 5), kind, format: ['singles', 'doubles', 'mixed'].includes(format) ? format : 'mixed', host: crewId, crews: [crewId, ...guests],
      // answers by crew (battle, tournament) or by member (doubles session)
      answers: {}, proposed: w, agreed: null, status: 'proposed', created: this.now(), results: {}, lineups: {},
    };
    if (kind === 'doubles') ev.answers[actor] = { status: 'accepted', windows: w };
    else ev.answers[crewId] = { status: 'accepted', windows: w };
    this.state.events[ev.id] = ev;
    this._settle(ev);
    return ok({ event: ev });
  }
  eventsFor(playerId) {
    const crew = this.crewOf(playerId);
    if (!crew) return [];
    return Object.values(this.state.events).filter((e) => e.crews.includes(crew.id)).sort((a, b) => b.created - a.created);
  }
  // respond: a crew's Coach for crew events; any member for a doubles session.
  // windows: the stretches this side can do (it may narrow or replace the proposal).
  respondEvent(actor, eventId, { accept, windows }) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    if (['done', 'cancelled'].includes(ev.status)) return fail('closed', 'That event is closed.');
    const crew = this.crewOf(actor);
    if (!crew || !ev.crews.includes(crew.id)) return fail('not-invited', 'Your crew is not part of that event.');
    let key;
    if (ev.kind === 'doubles') key = actor;
    else {
      if (!this.can(crew, actor, 'schedule')) return fail('no-permission', 'Only the Coach can answer for the crew.');
      key = crew.id;
    }
    if (!accept) { ev.answers[key] = { status: 'declined', windows: [] }; this._settle(ev); return ok({ declined: true }); }
    const w = this._windows(windows && windows.length ? windows : ev.proposed);
    if (!w) return fail('bad-window', `Offer 1 to ${LIMITS.maxWindows} windows, each at least an hour long.`);
    ev.answers[key] = { status: 'accepted', windows: w };
    this._settle(ev);
    return ok({ event: ev });
  }
  _participants(ev) { return ev.kind === 'doubles' ? Object.keys(ev.answers) : ev.crews; }
  _settle(ev) {
    if (['done', 'cancelled'].includes(ev.status)) return;
    ev.agreed = null;
    const keys = this._participants(ev);
    const answers = keys.map((k) => ev.answers[k]);
    if (ev.kind === 'battle' && answers.some((a) => a?.status === 'declined')) { ev.status = 'cancelled'; return; }
    if (ev.kind === 'tournament') {
      const live = keys.filter((k) => ev.answers[k]?.status !== 'declined');
      if (live.length < 3) { ev.status = 'cancelled'; return; }
      ev.crews = [...new Set([ev.host, ...live])];
    }
    const need = ev.kind === 'doubles' ? keys.filter((k) => ev.answers[k]?.status === 'accepted') : ev.crews;
    if (need.some((k) => ev.answers[k]?.status !== 'accepted')) { ev.status = 'proposed'; return; }
    if (ev.kind === 'doubles' && need.length < 2) { ev.status = 'proposed'; return; }
    const win = CrewService.overlap(need.map((k) => ev.answers[k].windows));
    if (!win) { ev.status = 'no-overlap'; return; }
    ev.agreed = win;
    ev.status = 'agreed';
  }
  _dropCrewFromEvent(ev, crewId) {
    ev.answers[crewId] = { status: 'declined', windows: [] };
    ev.crews = ev.crews.filter((c) => c !== crewId || c === ev.host);
    if (ev.host === crewId) ev.status = 'cancelled'; else this._settle(ev);
  }
  // Re-propose after "no-overlap": the host offers new windows and everyone answers again.
  reproposeEvent(actor, eventId, windows) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    const { crew, err } = this._need(ev.host, actor, 'schedule');
    if (err) return err;
    if (ev.status !== 'no-overlap' && ev.status !== 'proposed') return fail('closed', 'That event is already set.');
    const w = this._windows(windows);
    if (!w) return fail('bad-window', 'Offer windows of at least an hour in the next 30 days.');
    ev.proposed = w;
    ev.answers = {};
    ev.answers[ev.kind === 'doubles' ? actor : crew.id] = { status: 'accepted', windows: w };
    this._settle(ev);
    return ok({ event: ev });
  }
  cancelEvent(actor, eventId) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    const { err } = this._need(ev.host, actor, 'schedule');
    if (err) return err;
    if (ev.status === 'done') return fail('closed', 'That event is finished.');
    ev.status = 'cancelled';
    return ok();
  }
  setLineup(actor, eventId, ids) {
    const ev = this.state.events[eventId];
    if (!ev) return fail('no-event', 'No such event.');
    const crew = this.crewOf(actor);
    if (!crew || !ev.crews.includes(crew.id)) return fail('not-invited', 'Your crew is not part of that event.');
    if (!this.can(crew, actor, 'lineup')) return fail('no-permission', 'Only the Coach picks the lineup.');
    if (!Array.isArray(ids) || ids.length > LIMITS.maxLineup) return fail('bad-lineup', `A lineup holds up to ${LIMITS.maxLineup} players.`);
    const set = [...new Set(ids)];
    if (set.some((id) => !crew.members.some((m) => m.id === id))) return fail('not-member', 'A lineup can only name crew members.');
    ev.lineups[crew.id] = set;
    return ok();
  }
  // Both sides' Coaches report who won. When every crew agrees the event is
  // finished: the winner's treasury gets the prize and a cup, the rest a
  // consolation (coins into each crew's treasury; nothing is paid to people
  // directly, and there are no prize bonuses).
  reportResult(actor, eventId, winnerCrewId) {
    const ev = this.state.events[eventId];
    if (!ev || ev.kind === 'doubles') return fail('no-event', 'No such crew event.');
    const crew = this.crewOf(actor);
    if (!crew || !ev.crews.includes(crew.id)) return fail('not-invited', 'Your crew is not part of that event.');
    if (!this.can(crew, actor, 'schedule')) return fail('no-permission', 'Only the Coach reports the result.');
    if (ev.status !== 'agreed') return fail('not-ready', 'The event has no agreed window yet.');
    if (this.now() < ev.agreed.start) return fail('too-early', 'The event window has not opened yet.');
    if (!ev.crews.includes(winnerCrewId)) return fail('bad-winner', 'The winner must be one of the crews in the event.');
    ev.results[crew.id] = winnerCrewId;
    const votes = ev.crews.map((c) => ev.results[c]);
    if (votes.some((v) => !v)) return ok({ waiting: true });
    if (new Set(votes).size > 1) { ev.results = {}; return ok({ disputed: true }); }
    const prize = ev.kind === 'battle' ? LIMITS.battleReward : LIMITS.tournamentReward;
    for (const cid of ev.crews) {
      const c = this.state.crews[cid];
      if (!c) continue;
      const won = cid === winnerCrewId;
      c.treasury += won ? prize.winner : prize.loser;
      if (won) { c.cups++; c.wins++; } else c.losses++;
      this._log(c, actor, 'prize', won ? prize.winner : prize.loser, EVENT_KINDS[ev.kind]);
    }
    ev.status = 'done';
    return ok({ done: true, winner: winnerCrewId });
  }

  // ------------------------------------------------------------ follow
  follow(from, toId) {
    if (from === toId) return fail('self', 'You cannot follow yourself.');
    if (!this.state.players[from] || !this.state.players[toId]) return fail('no-player', 'No such player.');
    if (this.state.follows.some((f) => f.from === from && f.to === toId)) return fail('exists', 'You already sent a follow.');
    if (this.state.follows.filter((f) => f.from === from && f.status === 'pending').length >= 50) return fail('busy', 'Too many follows are waiting.');
    this.state.follows.push({ from, to: toId, status: 'pending', at: this.now() });
    return ok();
  }
  respondFollow(me, fromId, accept) {
    const f = this.state.follows.find((x) => x.from === fromId && x.to === me && x.status === 'pending');
    if (!f) return fail('no-follow', 'No such follow request.');
    if (accept) { f.status = 'accepted'; return ok({ accepted: true, offerBack: !this.state.follows.some((x) => x.from === me && x.to === fromId) }); }
    this.state.follows = this.state.follows.filter((x) => x !== f);
    return ok({ declined: true });
  }
  unfollow(me, toId) {
    this.state.follows = this.state.follows.filter((f) => !(f.from === me && f.to === toId));
    return ok();
  }
  followState(me) {
    const named = (id) => ({ id, name: this.state.players[id]?.name || 'PLAYER', code: friendCode(id) });
    const F = this.state.follows;
    return {
      following: F.filter((f) => f.from === me && f.status === 'accepted').map((f) => named(f.to)),
      followers: F.filter((f) => f.to === me && f.status === 'accepted').map((f) => named(f.from)),
      sent: F.filter((f) => f.from === me && f.status === 'pending').map((f) => named(f.to)),
      incoming: F.filter((f) => f.to === me && f.status === 'pending').map((f) => named(f.from)),
    };
  }
  // You may see a profile only if its owner accepted your follow (or it is yours).
  viewProfile(viewer, target) {
    const p = this.state.players[target];
    if (!p) return fail('no-player', 'No such player.');
    if (viewer !== target && !this.state.follows.some((f) => f.from === viewer && f.to === target && f.status === 'accepted')) {
      return fail('not-followed', 'This player has not accepted your follow yet.');
    }
    const crew = p.crewId ? this.state.crews[p.crewId] : null;
    return ok({
      profile: {
        id: p.id, name: p.name, code: friendCode(p.id), look: p.look, level: p.level, rating: p.rating, titles: p.titles, gear: p.gear, chests: p.chests,
        crew: crew ? { id: crew.id, name: crew.name, tag: crew.tag, roles: this.rolesOf(crew, p.id) } : null,
      },
    });
  }

  // ------------------------------------------------------------ views
  // Everything a member of the crew may see. Strangers get only summary().
  view(crewId, viewer) {
    const crew = this.state.crews[crewId];
    if (!crew) return fail('no-crew', 'That crew does not exist.');
    if (!this.rolesOf(crew, viewer).length) return ok({ crew: this.summary(crew), member: false });
    const person = (id) => { const p = this.state.players[id]; return { id, name: p?.name || 'PLAYER', level: p?.level || 1, rating: p?.rating || 0, look: p?.look || null, code: friendCode(id) }; };
    const my = this.rolesOf(crew, viewer);
    const can = Object.fromEntries(Object.keys(PERMS).map((k) => [k, my.some((r) => PERMS[k].includes(r))]));
    return ok({
      member: true,
      crew: {
        ...this.summary(crew), treasury: crew.treasury, court: crew.court, training: this.trainingActive(crew) ? crew.training : null, focus: crew.focus, createdAt: crew.createdAt,
        members: crew.members.map((m) => ({ ...person(m.id), roles: m.roles, joinedAt: m.joinedAt })),
        requests: can.recruit ? crew.requests.map(person) : [], invites: can.recruit ? crew.invites.map(person) : [],
        pending: crew.pending.map((a) => ({ ...a, toName: this.state.players[a.to]?.name || '', byName: this.state.players[a.by]?.name || '' })),
        locker: crew.locker, ledger: crew.ledger.slice(0, 20),
      },
      me: { roles: my, can },
      events: this.eventsFor(viewer).map((e) => ({ ...e, names: Object.fromEntries(e.crews.map((id) => [id, this.state.crews[id]?.name || 'A closed crew'])) })),
    });
  }
}

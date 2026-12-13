// The crew, follow and invite API as one table of operations. The server
// (server/crews.js) and the browser's local-first mode (src/crew-client.js)
// both run exactly this, so a crew behaves the same wherever its state lives.
// Arguments are checked and trimmed here; the rules live in crew-service.js.
import { worldTick, afterMatch } from './social/world.js';

const bad = (message) => ({ ok: false, reason: 'bad-request', message: `Bad request (${message}).` });
const str = (v, n = 64) => (typeof v === 'string' && v.length <= n ? v : null);
const ids = (v, n = 16) => (Array.isArray(v) ? v.filter((x) => str(x, 32)).slice(0, n) : []);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : undefined);
const windows = (v) => (Array.isArray(v) ? v.slice(0, 6).map((w) => ({ start: Number(w?.start), end: Number(w?.end) })) : null);
const lineups = (v) => (Array.isArray(v) ? v.slice(0, 8).map((l) => ids(l, 2)) : null);
const side = (v) => (v === 'far' ? 'far' : 'near');
function result(v) {
  if (!v || typeof v !== 'object') return null;
  const g = Array.isArray(v.games) ? v.games.slice(0, 5).map((x) => {
    const o = {};
    for (const k of ['near', 'far', 'a', 'b']) if (x && k in x) o[k] = Math.floor(Number(x[k]));
    return o;
  }) : [];
  return { winner: str(v.winner, 8), games: g, forfeit: str(v.forfeit, 8) };
}
const spendArgs = (a) => ({
  kind: str(a.kind, 12), eventId: str(a.eventId) || undefined, emblem: str(a.emblem, 12) ?? undefined,
  primary: str(a.primary, 7) ?? undefined, secondary: str(a.secondary, 7) ?? undefined, itemId: str(a.itemId, 32) || undefined,
  to: a.to === undefined ? undefined : ids(a.to, 20), each: num(a.each),
});
const target = (s, a) => (a.code ? s.playerByCode(str(a.code, 12)) : s.player(str(a.playerId)));

// Turn on to see the error behind "Something went wrong" (tests set this).
export const DEBUG = { onError: null };

// op name -> (service, me, args) => result
export const OPS = {
  hello: (s, me, a) => s.upsertPlayer(me, a.card && typeof a.card === 'object' ? a.card : {}),
  mine: (s, me) => s.mine(me),
  card: (s, me) => ({ ok: true, card: s.card(me) }),
  directory: (s, me, a) => ({ ok: true, crews: s.directory({ query: str(a.query, 20) || '', policy: str(a.policy, 10), near: num(a.near) ?? null, limit: num(a.limit) }) }),
  view: (s, me, a) => (str(a.crewId) ? s.view(a.crewId, me) : bad('crewId')),
  create: (s, me, a) => s.create(me, { name: str(a.name, 40), tag: str(a.tag, 10), policy: str(a.policy, 10) || undefined, emblem: str(a.emblem, 12) || undefined, primary: str(a.primary, 7) || undefined, secondary: str(a.secondary, 7) || undefined, minLevel: num(a.minLevel), size: num(a.size) ?? undefined }),
  join: (s, me, a) => s.join(me, str(a.crewId)),
  cancelRequest: (s, me, a) => s.cancelRequest(me, str(a.crewId)),
  decideRequest: (s, me, a) => s.decideRequest(me, str(a.crewId), str(a.playerId), a.accept === true),
  invite: (s, me, a) => {
    const t = target(s, a);
    if (!t) return { ok: false, reason: 'no-player', message: 'No player has that code.' };
    return s.invite(me, str(a.crewId), t.id);
  },
  declineInvite: (s, me, a) => s.declineInvite(me, str(a.crewId)),
  setPolicy: (s, me, a) => s.setPolicy(me, str(a.crewId), str(a.policy, 10), num(a.minLevel)),
  setSize: (s, me, a) => s.setSize(me, str(a.crewId), num(a.size)),
  addPaidSlot: (s, me, a) => s.addPaidSlot(me, str(a.crewId)),
  leave: (s, me) => s.leave(me),
  remove: (s, me, a) => s.remove(me, str(a.crewId), str(a.playerId)),
  setRole: (s, me, a) => s.setRole(me, str(a.crewId), str(a.playerId), str(a.role, 12), a.on === true),
  setFocus: (s, me, a) => s.setFocus(me, str(a.crewId), a.focus === null ? null : str(a.focus, 12)),
  scout: (s, me, a) => s.scout(me, str(a.crewId), str(a.targetId)),
  deposit: (s, me, a) => s.deposit(me, str(a.crewId), a.amount),
  raiseSpend: (s, me, a) => s.raiseSpend(me, str(a.crewId), spendArgs(a)),
  signSpend: (s, me, a) => s.signSpend(me, str(a.crewId), str(a.id)),
  declineSpend: (s, me, a) => s.declineSpend(me, str(a.crewId), str(a.id)),
  withdrawSpend: (s, me, a) => s.withdrawSpend(me, str(a.crewId), str(a.id)),
  claim: (s, me) => s.claimPayout(me),
  claimAwards: (s, me, a) => s.claimAwards(me, ids(a.ids, 20)),
  loanGear: (s, me, a) => s.loanGear(me, str(a.crewId), str(a.itemId), str(a.to), num(a.days) || 7),
  recallGear: (s, me, a) => s.recallGear(me, str(a.crewId), str(a.itemId)),
  returnGear: (s, me, a) => s.returnGear(me, str(a.itemId)),
  createEvent: (s, me, a) => s.createEvent(me, str(a.crewId), {
    kind: str(a.kind, 12), invite: ids(a.invite, 8), opponents: ids(a.opponents, 2), partner: str(a.partner) || null, windows: windows(a.windows),
    size: str(a.size, 12) || undefined, length: str(a.length, 8) || undefined, entry: num(a.entry) ?? 0,
  }),
  respondEvent: (s, me, a) => s.respondEvent(me, str(a.eventId), { accept: a.accept === true, windows: windows(a.windows) }),
  reproposeEvent: (s, me, a) => s.reproposeEvent(me, str(a.eventId), windows(a.windows)),
  cancelEvent: (s, me, a) => s.cancelEvent(me, str(a.eventId)),
  setLineup: (s, me, a) => s.setLineup(me, str(a.eventId), lineups(a.lines)),
  setAvailability: (s, me, a) => s.setAvailability(me, str(a.eventId), a.available === true),
  matchSpec: (s, me, a) => s.matchSpec(me, str(a.eventId), { fixtureId: str(a.fixtureId, 12) || undefined, line: num(a.line), opponents: ids(a.opponents, 2), partner: str(a.partner) || null }),
  reportLine: (s, me, a) => {
    const r = s.reportLine(me, str(a.eventId), { fixtureId: str(a.fixtureId, 12) || undefined, line: num(a.line), result: result(a.result), humanSide: side(a.humanSide) });
    if (r.ok) afterMatch(s, me, r.opponents || ids(a.opponents, 2), `${a.eventId}:${a.fixtureId || ''}:${a.line ?? ''}`);
    return r;
  },
  follow: (s, me, a) => {
    const t = target(s, a);
    if (!t) return { ok: false, reason: 'no-player', message: 'No player has that code.' };
    return s.follow(me, t.id);
  },
  respondFollow: (s, me, a) => s.respondFollow(me, str(a.playerId), a.accept === true),
  followBack: (s, me, a) => s.followBack(me, str(a.playerId)),
  unfollow: (s, me, a) => s.unfollow(me, str(a.playerId)),
  viewProfile: (s, me, a) => s.viewProfile(me, str(a.playerId)),
  suggestions: (s, me) => ({ ok: true, players: s.suggestions(me) }),
  agents: (s, me, a) => ({ ok: true, players: s.freeAgents(num(a.near) ?? null, 12) }),
  friendSpec: (s, me, a) => s.friendSpec(me, str(a.playerId), str(a.kind, 10) || 'friendly'),
  sendInvite: (s, me, a) => s.sendInvite(me, { to: str(a.playerId), kind: str(a.kind, 10), code: str(a.code, 12), format: str(a.format, 10), bestOf: num(a.bestOf), eventId: str(a.eventId) }),
  inbox: (s, me) => ({ ok: true, inbox: s.inboxFor(me) }),
  dismissInvite: (s, me, a) => s.dismissInvite(me, str(a.id)),
};

// Moves the shared clock along: the computer-run world acts, then events
// lock, simulate and pay out as their windows open and close.
export function advance(service) {
  if (service.state.world) worldTick(service, service.now());
  service.tick();
}

export function dispatch(service, me, op, args = {}) {
  const fn = Object.hasOwn(OPS, op) ? OPS[op] : null;
  if (!fn) return { ok: false, reason: 'unknown-op', message: 'Unknown request.' };
  if (!args || typeof args !== 'object' || Array.isArray(args)) return bad('args');
  try {
    advance(service);
    return fn(service, me, args) || bad('args');
  } catch (e) {
    if (DEBUG.onError) DEBUG.onError(e, op);
    return { ok: false, reason: 'error', message: 'Something went wrong with that request.' };
  }
}

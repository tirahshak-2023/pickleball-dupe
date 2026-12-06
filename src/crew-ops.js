// The crew API as one table of operations. The server (server/crews.js) and
// the browser's local-first mode (src/crew-client.js) both run exactly this,
// so a crew behaves the same wherever its state lives.
import { friendCode } from './crew-service.js';

const bad = (message) => ({ ok: false, reason: 'bad-request', message });
const str = (v, n = 64) => (typeof v === 'string' && v.length <= n ? v : null);

// op name -> (service, me, args) => result
export const OPS = {
  hello: (s, me, a) => s.upsertPlayer(me, a.card || {}),
  directory: (s, me, a) => ({ ok: true, crews: s.directory({ query: str(a.query, 20) || '', policy: str(a.policy, 10) }) }),
  mine: (s, me) => {
    const c = s.crewOf(me);
    const base = { invites: s.invitesFor(me), requested: s.requestedBy(me), payout: s.payoutFor(me), loans: s.loansFor(me), follow: s.followState(me), code: friendCode(me) };
    if (!c) return { ok: true, crew: null, ...base };
    const v = s.view(c.id, me);
    return { ...v, ...base };
  },
  view: (s, me, a) => (str(a.crewId) ? s.view(a.crewId, me) : bad('crewId')),
  create: (s, me, a) => s.create(me, a),
  join: (s, me, a) => s.join(me, str(a.crewId)),
  cancelRequest: (s, me, a) => s.cancelRequest(me, str(a.crewId)),
  decideRequest: (s, me, a) => s.decideRequest(me, str(a.crewId), str(a.playerId), a.accept === true),
  invite: (s, me, a) => {
    const t = a.code ? s.playerByCode(a.code) : s.player(str(a.playerId));
    if (!t) return { ok: false, reason: 'no-player', message: 'No player has that code.' };
    return s.invite(me, str(a.crewId), t.id);
  },
  declineInvite: (s, me, a) => s.declineInvite(me, str(a.crewId)),
  setPolicy: (s, me, a) => s.setPolicy(me, str(a.crewId), a.policy, a.minLevel),
  leave: (s, me) => s.leave(me),
  remove: (s, me, a) => s.remove(me, str(a.crewId), str(a.playerId)),
  setRole: (s, me, a) => s.setRole(me, str(a.crewId), str(a.playerId), str(a.role, 12), a.on === true),
  setFocus: (s, me, a) => s.setFocus(me, str(a.crewId), a.focus === null ? null : str(a.focus, 12)),
  deposit: (s, me, a) => s.deposit(me, str(a.crewId), a.amount),
  setBanner: (s, me, a) => s.setBanner(me, str(a.crewId), { emblem: a.emblem, primary: a.primary, secondary: a.secondary }),
  buySlot: (s, me, a) => s.buySlot(me, str(a.crewId)),
  upgradeCourt: (s, me, a) => s.upgradeCourt(me, str(a.crewId)),
  trainingWeek: (s, me, a) => s.startTrainingWeek(me, str(a.crewId)),
  raiseAllotment: (s, me, a) => s.raiseAllotment(me, str(a.crewId), str(a.to), a.amount),
  decideAllotment: (s, me, a) => s.decideAllotment(me, str(a.crewId), str(a.id), a.approve === true),
  claim: (s, me) => s.claimPayout(me),
  buyGear: (s, me, a) => s.buyGear(me, str(a.crewId), str(a.itemId)),
  loanGear: (s, me, a) => s.loanGear(me, str(a.crewId), str(a.itemId), str(a.to), Number(a.days) || 7),
  recallGear: (s, me, a) => s.recallGear(me, str(a.crewId), str(a.itemId)),
  returnGear: (s, me, a) => s.returnGear(me, str(a.itemId)),
  createEvent: (s, me, a) => s.createEvent(me, str(a.crewId), { kind: a.kind, invite: Array.isArray(a.invite) ? a.invite.filter((x) => str(x)).slice(0, 8) : [], windows: a.windows, format: a.format }),
  respondEvent: (s, me, a) => s.respondEvent(me, str(a.eventId), { accept: a.accept === true, windows: a.windows }),
  reproposeEvent: (s, me, a) => s.reproposeEvent(me, str(a.eventId), a.windows),
  cancelEvent: (s, me, a) => s.cancelEvent(me, str(a.eventId)),
  setLineup: (s, me, a) => s.setLineup(me, str(a.eventId), Array.isArray(a.ids) ? a.ids.filter((x) => str(x)).slice(0, 16) : null),
  reportResult: (s, me, a) => s.reportResult(me, str(a.eventId), str(a.winner)),
  follow: (s, me, a) => {
    const t = a.code ? s.playerByCode(a.code) : s.player(str(a.playerId));
    if (!t) return { ok: false, reason: 'no-player', message: 'No player has that code.' };
    return s.follow(me, t.id);
  },
  respondFollow: (s, me, a) => s.respondFollow(me, str(a.playerId), a.accept === true),
  unfollow: (s, me, a) => s.unfollow(me, str(a.playerId)),
  viewProfile: (s, me, a) => s.viewProfile(me, str(a.playerId)),
};

export function dispatch(service, me, op, args = {}) {
  const fn = Object.hasOwn(OPS, op) ? OPS[op] : null;
  if (!fn) return { ok: false, reason: 'unknown-op', message: 'Unknown request.' };
  if (!args || typeof args !== 'object') return bad('args');
  try { return fn(service, me, args) || bad('args'); } catch (e) {
    return { ok: false, reason: 'error', message: 'Something went wrong with that request.' };
  }
}

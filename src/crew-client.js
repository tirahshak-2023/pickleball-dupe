// The browser side of crews, follow and match invites. One interface, two
// homes for the data:
//   remote: the game server holds shared crews (POST /api/crew)
//   local:  the same crew service runs in this browser, saved on the device,
//           with computer-run crews and players around the player's Level.
//           Used when the page is opened from a file or the server has no
//           crew endpoint.
// Same rules in both (src/crew-service.js, src/crew-ops.js). Rewards for a
// player's own matches go through the Progression API (src/social/progression.js).
import { CrewService, emptyState, STATE_VERSION } from './crew-service.js';
import { dispatch } from './crew-ops.js';
import { seedWorld } from './social/world.js';
import { createProgression, rewardSummary } from './social/progression.js';
import { LADDERS, rngFor } from './social/util.js';
import { cleanLook, topLevel } from './social/cards.js';
import { BY_ID } from './gear.js';
import { levelOf } from './meta/ladder.js';
import { rankOf } from './meta/rating.js';
import { applyMatch } from './meta/rewards.js';
import { dropChest, ensureChests } from './meta/chests.js';
import { buyCrewSlot } from './meta/store.js';

export const LOCAL_KEY = 'pbheroes.crews.local';
// The Progression API (architecture section 4) the client uses unless told otherwise.
export const META_PROGRESSION = { levelOf, rankOf, applyMatch, dropChest, ensureChests, buyCrewSlot };
const rnd = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return [...a].map((b) => (b % 36).toString(36)).join(''); };

class LocalTransport {
  kind = 'local';
  constructor(adapter, now, ids) {
    this.adapter = adapter;
    this.now = now;
    let state = null;
    try { state = JSON.parse(adapter.read(LOCAL_KEY) || 'null'); } catch { state = null; }
    this.svc = new CrewService(state && state.v === STATE_VERSION ? state : emptyState(), { now: () => this.now(), ids });
    this.saved = '';
  }
  // the computer-run world is built once, around this player's Level
  seed(me, card) {
    if (this.svc.state.world) return;
    this.svc.upsertPlayer(me, card);
    seedWorld(this.svc, { seed: me, around: topLevel(card.levels).level, now: this.now(), mode: 'local', human: me });
    this.save();
  }
  save() {
    const raw = JSON.stringify(this.svc.state);
    if (raw !== this.saved) { this.adapter.write(LOCAL_KEY, raw); this.saved = raw; }
  }
  async call(me, _key, op, args) {
    const r = dispatch(this.svc, me, op, args);
    this.save(); // the world may have moved even when the op itself failed
    return r;
  }
}

class RemoteTransport {
  kind = 'remote';
  constructor(fetchImpl, base) { this.fetch = fetchImpl; this.base = base; }
  async call(me, key, op, args, timeout = 6000) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeout) : null;
    try {
      const res = await this.fetch(`${this.base}/api/crew`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: me, key, op, args }), signal: ctl?.signal });
      return await res.json();
    } finally { if (timer) clearTimeout(timer); }
  }
}

// Only what the crew service needs from a game.result().
const cleanResult = (r) => ({ winner: r?.winner || null, games: (r?.games || []).map((g) => ({ near: Number(g.near) || 0, far: Number(g.far) || 0 })), forfeit: r?.forfeit || null });

export class CrewClient {
  // getProfile: () => profile (live); save: () => void; adapter: storage for local mode;
  // progression: the src/meta functions (see src/social/progression.js); now: () => ms;
  // ids: (prefix) => id for local mode (tests make it deterministic)
  constructor({ getProfile, save, adapter, fetchImpl = typeof fetch === 'undefined' ? null : fetch.bind(globalThis), base = '', progression = META_PROGRESSION, now = () => Date.now(), ids = null }) {
    this.getProfile = getProfile; this.save = save; this.adapter = adapter; this.fetchImpl = fetchImpl; this.base = base;
    this.now = now;
    this.ids = ids;
    this.prog = createProgression(progression || {});
    this.transport = null;
    this.last = null; // the last 'mine' answer
  }
  // Swap in the real Progression functions once they exist (Integrator).
  useProgression(api) { this.prog = createProgression(api || {}); }

  identity() {
    const c = this.getProfile().crew;
    if (!c.id) { c.id = `p${rnd(12)}`; c.key = rnd(24); this.save(); }
    return c;
  }
  get mode() { return this.transport?.kind || 'unknown'; }
  rankName(level) { return this.prog.rankName(level); }

  // The public card others see: name, look, Level per ladder, chests.
  card() {
    const p = this.getProfile();
    return {
      name: p.name, look: cleanLook(p.look || {}), style: p.style || 'allround',
      levels: Object.fromEntries(LADDERS.map((k) => [k, this.prog.levelOf(p, k)])), chests: this.prog.chestCount(p),
    };
  }

  // Decide where the data lives, once. A file:// page or a server without
  // the endpoint falls back to local mode.
  async connect() {
    if (this.transport) return this.transport.kind;
    const { id, key } = this.identity();
    const isFile = typeof location !== 'undefined' && location.protocol === 'file:';
    if (this.fetchImpl && !isFile) {
      const remote = new RemoteTransport(this.fetchImpl, this.base);
      try {
        const r = await remote.call(id, key, 'hello', { card: this.card() }, 4000);
        if (r && typeof r.ok === 'boolean') { this.transport = remote; return 'remote'; }
      } catch { /* fall through to local */ }
    }
    const local = new LocalTransport(this.adapter, this.now, this.ids);
    local.seed(id, this.card());
    this.transport = local;
    await local.call(id, key, 'hello', { card: this.card() });
    return 'local';
  }

  async call(op, args = {}) {
    await this.connect();
    const { id, key } = this.identity();
    try { return await this.transport.call(id, key, op, args); } catch {
      return { ok: false, reason: 'offline', message: 'Could not reach the crew server. Check your connection.' };
    }
  }

  // Refresh everything; apply what belongs on the profile: crew money becomes
  // Coins, battle chests drop (when there is room), the crew kit and loans are cached.
  async refresh() {
    await this.connect();
    await this.call('hello', { card: this.card() });
    const r = await this.call('mine');
    if (!r.ok) return r;
    const p = this.getProfile();
    const out = { claimed: 0, chests: [], chestsWaiting: 0 };
    if (r.payout > 0) {
      const c = await this.call('claim');
      if (c.ok && c.coins > 0) { this.prog.grantCoins(p, c.coins, 'crew'); out.claimed = c.coins; }
    }
    const awards = (r.awards || []).filter((a) => a.kind === 'chest');
    if (awards.length && this.prog.real.dropChest) {
      const done = [];
      for (const a of awards) {
        const d = this.prog.dropChest(p, { mode: 'crew-battle', source: a.source, eventId: a.eventId, won: true }, rngFor('crew-chest', a.id), this.now());
        if (!d.ok) break; // no free slot: the rest wait until there is room
        done.push(a.id);
        out.chests.push({ ...a, chest: d.chest || null });
      }
      if (done.length) await this.call('claimAwards', { ids: done });
    }
    out.chestsWaiting = awards.length - out.chests.length;
    p.crew.kit = r.crew ? { primary: r.crew.primary, secondary: r.crew.secondary, tag: r.crew.tag, name: r.crew.name, emblem: r.crew.emblem } : null;
    const loans = (r.loans || []).filter((l) => BY_ID[l.id]);
    p.crew.loans = loans.map((l) => l.id);
    p.crew.loanUntil = loans.length ? Math.min(...loans.map((l) => l.until)) : 0;
    this.last = { ...r, ...out };
    this.save();
    return this.last;
  }

  // ---------------------------------------------------------------- matches
  // The spec for my next line in a crew event (or a practice match):
  // { ok, spec } with spec.format, spec.ladder, spec.levels, spec.flags
  // { scheduled, allCrew, ranked, friendly, live }, spec.bots, spec.rewardCtx.
  async matchSpec(eventId, opts = {}) { return this.call('matchSpec', { eventId, ...opts }); }
  // A friendly with a followed player who is not online: { ok, spec } or { ok: false, reason: 'live' }.
  async friendSpec(playerId, kind = 'friendly') { return this.call('friendSpec', { playerId, kind }); }

  // After the match: report the line to the crew, then the player's own
  // rewards (Level, Coins, chest, quests) through Progression's applyMatch.
  // opts.rewards: pass the report if the caller already ran applyMatch.
  async finishMatch(spec, result, { rewards } = {}) {
    const now = this.now();
    const p = this.getProfile();
    const out = { ok: true, key: spec.key, title: spec.title, won: result?.winner === (spec.humanSide || 'near'), crew: null, counted: true, rewards: null };
    if (spec.crew?.eventId) {
      const r = await this.call('reportLine', { eventId: spec.crew.eventId, fixtureId: spec.crew.fixtureId, line: spec.crew.line, result: cleanResult(result), humanSide: spec.humanSide || 'near', opponents: spec.rewardCtx?.oppIds || [] });
      out.crew = r;
      // too late (window closed) or already settled: it still counts, as practice
      if (!r.ok) out.counted = false;
    }
    const ctx = out.counted ? spec.rewardCtx : { ...spec.rewardCtx, mode: 'crew-practice', friendly: true, scheduled: false, weight: 0 };
    out.rewards = rewards !== undefined ? rewards : this.prog.applyMatch(p, ctx, result, now, rngFor('crew-reward', spec.key, now));
    this.save();
    const ref = await this.refresh();
    out.claimed = ref.claimed || 0;
    out.chests = ref.chests || [];
    out.summary = [rewardSummary(out.rewards), out.claimed ? `+${out.claimed} Coins from the crew` : '', out.chests.length ? `${out.chests.length} crew chest${out.chests.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    out.followable = (spec.sides?.far || []).concat((spec.sides?.near || []).slice(1)).map((x) => ({ id: x.id, name: x.name }));
    return out;
  }

  // An extra crew slot paid from my own Coins (Progression store), then given to the crew.
  async buySlot() {
    const c = this.last?.crew;
    if (!c?.id) return { ok: false, reason: 'no-crew', message: 'You are not in a crew.' };
    const p = this.getProfile();
    const price = c.slotPrice;
    const paid = this.prog.buyCrewSlot(p, { price, extraSlots: c.extraSlots, crewId: c.id, capacity: c.capacity }, this.now());
    if (!paid.ok) return paid;
    const r = await this.call('addPaidSlot', { crewId: c.id });
    if (!r.ok) this.prog.grantCoins(p, paid.price ?? price, 'crew-slot-refund');
    this.save();
    return r.ok ? { ...r, price: paid.price ?? price } : r;
  }

  // A room code from the online client's host(), sent to a followed friend's inbox.
  async sendRoomInvite(playerId, { kind = 'friendly', code, format, bestOf = 1, eventId } = {}) {
    return this.call('sendInvite', { playerId, kind, code, format, bestOf, eventId });
  }
}

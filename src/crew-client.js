// The browser side of crews and follow. One interface, two homes for the data:
//   remote: the game server holds shared crews (POST /api/crew)
//   local:  the same crew service runs in this browser, saved on the device,
//           with a handful of computer-run crews to join. Used when the page
//           is opened from a file or the server has no crew endpoint.
// Same rules in both (src/crew-service.js, src/crew-ops.js).
import { CrewService, emptyState } from './crew-service.js';
import { dispatch } from './crew-ops.js';
import { BY_ID } from './gear.js';

const LOCAL_KEY = 'pickleball3d.crews.local';
const rnd = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return [...a].map((b) => b.toString(36).padStart(2, '0')).join(''); };

// Computer-run crews so a lone player in local mode has somewhere to go.
const NPC_CREWS = [
  { name: 'Oak Hollow Regulars', tag: 'OHR', policy: 'open', emblem: 'oak', primary: '#3b8f5a', secondary: '#20262e', minLevel: 1, captain: 'Max K', members: ['Dana R', 'Lio T', 'Pia N'] },
  { name: 'Riverside Racquet Set', tag: 'RRS', policy: 'request', emblem: 'wave', primary: '#1e66f5', secondary: '#f2f2f2', minLevel: 3, captain: 'Tomi O', members: ['Una V', 'Rex H', 'Sol A', 'Ida M'] },
  { name: 'Harbor Dinkers', tag: 'HBD', policy: 'invite', emblem: 'anchor', primary: '#ff6b35', secondary: '#2b2d42', minLevel: 1, captain: 'Noor H', members: ['Ben W', 'Mae S'] },
  { name: 'Palm Cove Crew', tag: 'PCC', policy: 'open', emblem: 'star', primary: '#ffd23f', secondary: '#1c2433', minLevel: 8, captain: 'Kai L', members: ['Jun A', 'Zed B', 'Ola P', 'Tess W', 'Ari C'] },
];

function seedLocal(svc) {
  const st = svc.state;
  if (st.seeded) return;
  st.seeded = true;
  NPC_CREWS.forEach((c, ci) => {
    const cap = `pnpc${ci}cap${rnd(3)}`;
    svc.upsertPlayer(cap, { name: c.captain, level: 6 + ci * 3, rating: 1050 + ci * 120, look: { skin: ci % 5, top: c.primary, shorts: c.secondary }, titles: ci });
    const made = svc.create(cap, c);
    c.members.forEach((m, mi) => {
      const id = `pnpc${ci}m${mi}${rnd(3)}`;
      svc.upsertPlayer(id, { name: m, level: 2 + ((ci + mi) % 9), rating: 950 + mi * 60, look: { skin: (ci + mi) % 6, top: c.primary, shorts: c.secondary } });
      const crew = made.crew, was = crew.policy;
      crew.policy = 'open'; svc.join(id, crew.id); crew.policy = was;
      if (mi === 0) svc.setRole(cap, crew.id, id, 'vice', true);
      if (mi === 1) svc.setRole(cap, crew.id, id, 'analyst', true);
    });
    svc.deposit(cap, made.crew.id, 400 + ci * 350);
  });
}

class LocalTransport {
  kind = 'local';
  constructor(adapter) {
    this.adapter = adapter;
    let state = null;
    try { state = JSON.parse(adapter.read(LOCAL_KEY) || 'null'); } catch { state = null; }
    this.svc = new CrewService(state || emptyState());
    seedLocal(this.svc);
    this.pending = {}; // crewId:playerId -> when the request was made (a computer-run Captain answers after a while)
  }

  _npcAnswers(me) {
    const t = Date.now();
    for (const crew of Object.values(this.svc.state.crews)) {
      if (!crew.requests.includes(me)) continue;
      const key = `${crew.id}:${me}`;
      this.pending[key] ||= t;
      if (t - this.pending[key] > 20_000) {
        const cap = crew.members.find((m) => m.roles.includes('captain'))?.id;
        if (cap?.startsWith('pnpc')) { this.svc.decideRequest(cap, crew.id, me, true); delete this.pending[key]; }
      }
    }
  }
  async call(me, _key, op, args) {
    this._npcAnswers(me);
    const r = dispatch(this.svc, me, op, args);
    if (r.ok) this.adapter.write(LOCAL_KEY, JSON.stringify(this.svc.state));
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

export class CrewClient {
  // getProfile: () => profile (live), save: () => void, adapter: storage for local mode
  constructor({ getProfile, save, adapter, fetchImpl = typeof fetch === 'undefined' ? null : fetch.bind(globalThis), base = '' }) {
    this.getProfile = getProfile; this.save = save; this.adapter = adapter; this.fetchImpl = fetchImpl; this.base = base;
    this.transport = null;
    this.last = null; // the last 'mine' answer
  }

  identity() {
    const c = this.getProfile().crew;
    if (!c.id) { c.id = `p${rnd(6)}`; c.key = rnd(18); this.save(); }
    return c;
  }
  get mode() { return this.transport?.kind || 'unknown'; }

  card() {
    const p = this.getProfile();
    return {
      name: p.name, level: p.level, rating: p.rating, titles: p.stats.titles, gear: new Set(p.inventory.map((i) => i.id)).size, chests: p.stats.boxes || 0,
      look: { skin: typeof p.look.skin === 'number' ? p.look.skin : 2, hair: p.look.hair, hairColor: p.look.hairColor, top: p.look.top, shorts: p.look.shorts },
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
    this.transport = new LocalTransport(this.adapter);
    await this.transport.call(id, key, 'hello', { card: this.card() });
    return 'local';
  }

  async call(op, args = {}) {
    await this.connect();
    const { id, key } = this.identity();
    try { return await this.transport.call(id, key, op, args); } catch {
      return { ok: false, reason: 'offline', message: 'Could not reach the crew server. Check your connection.' };
    }
  }

  // Refresh my crew, invites, follows and payout; apply what changes the
  // profile: allotment payouts become coins, the crew kit and loans are cached.
  async refresh() {
    await this.connect();
    await this.call('hello', { card: this.card() });
    const r = await this.call('mine');
    if (!r.ok) return r;
    const p = this.getProfile();
    const out = { claimed: 0 };
    if (r.payout > 0) {
      const c = await this.call('claim');
      if (c.ok && c.coins > 0) { p.coins += c.coins; out.claimed = c.coins; }
    }
    p.crew.kit = r.crew ? { primary: r.crew.primary, secondary: r.crew.secondary, tag: r.crew.tag, name: r.crew.name } : null;
    p.crew.loans = (r.loans || []).filter((id) => BY_ID[id]);
    p.crew.loanUntil = Date.now() + 5 * 60_000;
    p.crew.xpUntil = r.crew?.training?.until || 0;
    p.crew.court = r.crew?.court || 0;
    this.last = r;
    this.save();
    return { ...r, ...out };
  }
}

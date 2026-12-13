// Player profile storage. Everything the player earns lives in one versioned
// document. The storage backend is an adapter (localStorage today) so a cloud
// backend can replace it without touching game code.
//
// Each system owns one slice of the document and creates it on first use with
// its own ensureX(profile) (see docs/superpowers/specs/2026-12-09-phase1-architecture.md).

const KEY = 'pbheroes.profile';
const BACKUP = 'pbheroes.profile.bak';
// Saves from the first version of the game are wiped, not migrated (decision 4).
const OLD_KEYS = ['pickleball3d.profile', 'pickleball3d.profile.bak', 'pickleball3d.crews.local'];
export const SAVE_VERSION = 5;

export const DEFAULT_LOOK = {
  skin: 2, hair: 'short', hairColor: '#2b1d14', top: '#e2432a', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#d9f23a', build: 'athletic', hand: 'right', height: 'medium',
};

export function freshProfile(now = Date.now()) {
  return {
    v: SAVE_VERSION,
    createdAt: now,
    created: false, // false until the player finishes the character creator
    name: 'PLAYER',
    look: { ...DEFAULT_LOOK },
    coins: 0,
    inventory: [], // { uid, id, got }
    equipped: { paddle: null, shoes: null, kit: null, band: null, head: null, eyes: null },
    bag: { banana: 0, drink: 0, shake: 0, tape: 0 }, // food and first aid carried into matches
    seen: {},
    nextUid: 1,
    // crews and follow (src/crew-client.js): the anonymous identity, the crew kit and loans last seen
    crew: { id: '', key: '', wearKit: false, kit: null, loans: [], practiceDay: '' },
    // slices created by their owners on first use (ensureX in each module)
    ladder: null,
    chests: null,
    quests: null,
    season: null,
    shop: null,
    career: null,
    manual: null,
  };
}

// Later versions add steps here: MIGRATIONS[v] upgrades a v document to v + 1.
const MIGRATIONS = {};

export function migrate(p) {
  if (!p || typeof p !== 'object' || (Number(p.v) || 0) < SAVE_VERSION) return null;
  let v = Number(p.v);
  while (v < SAVE_VERSION) { p = (MIGRATIONS[v] || ((x) => x))(p); v++; }
  const base = freshProfile(p.createdAt || 0);
  const out = { ...base, ...p, v: SAVE_VERSION };
  for (const k of ['look', 'equipped', 'bag', 'crew']) out[k] = { ...base[k], ...(p[k] || {}) };
  if (!Array.isArray(out.inventory)) out.inventory = [];
  return out;
}

export class LocalAdapter {
  read(key) { try { return localStorage.getItem(key); } catch { return null; } }
  write(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
  remove(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
}

export class MemoryAdapter {
  constructor() { this.m = new Map(); }
  read(key) { return this.m.has(key) ? this.m.get(key) : null; }
  write(key, value) { this.m.set(key, value); return true; }
  remove(key) { this.m.delete(key); }
}

export class SaveStore {
  constructor(adapter = typeof localStorage === 'undefined' ? new MemoryAdapter() : new LocalAdapter()) {
    this.adapter = adapter;
    this.listeners = new Set();
    for (const k of OLD_KEYS) this.adapter.remove(k);
    this.profile = this.load();
  }

  load() {
    for (const key of [KEY, BACKUP]) {
      const raw = this.adapter.read(key);
      if (!raw) continue;
      try {
        const p = migrate(JSON.parse(raw));
        if (p) return p;
      } catch { /* corrupt: try the backup */ }
    }
    return freshProfile();
  }

  save() {
    const raw = JSON.stringify(this.profile);
    const prev = this.adapter.read(KEY);
    if (prev) this.adapter.write(BACKUP, prev);
    this.adapter.write(KEY, raw);
    for (const fn of this.listeners) fn(this.profile);
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  reset() {
    this.profile = freshProfile();
    this.save();
  }

  // A portable code the player can copy to move or back up their progress.
  exportCode() {
    const json = JSON.stringify(this.profile);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return 'PH1.' + btoa(bin);
  }

  importCode(code) {
    const text = String(code || '').trim();
    if (!text.startsWith('PH1.')) throw new Error('That is not a save code from this game.');
    const bin = atob(text.slice(4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const p = migrate(JSON.parse(new TextDecoder().decode(bytes)));
    if (!p) throw new Error('That save code is from an older version and can\u2019t be restored.');
    this.profile = p;
    this.save();
  }
}

// Player profile storage. Everything the player earns lives in one versioned
// document. The storage backend is an adapter (localStorage today) so a cloud
// backend can replace it without touching game code.

import { FREE_ARENAS } from './career.js';

const KEY = 'pickleball3d.profile';
const BACKUP = 'pickleball3d.profile.bak';
export const SAVE_VERSION = 4;

export const DEFAULT_LOOK = {
  skin: 2, hair: 'short', hairColor: '#2b1d14', top: '#e2432a', shorts: '#1c2433', shoes: '#f4f4f0', paddle: '#d9f23a', build: 'athletic', hand: 'right', height: 'medium',
};

export function freshProfile() {
  return {
    v: SAVE_VERSION,
    createdAt: Date.now(),
    created: false, // false until the player finishes the character creator
    name: 'PLAYER',
    look: { ...DEFAULT_LOOK },
    level: 1,
    xp: 0,
    coins: 250,
    rating: 1000,
    inventory: [], // { uid, id, got }
    equipped: { paddle: null, shoes: null, kit: null, band: null },
    bag: { banana: 2, drink: 1, shake: 0, tape: 0 }, // food and first aid carried into matches
    career: { events: {}, trophies: [], current: null },
    stats: { matches: 0, wins: 0, points: 0, pointsLost: 0, aces: 0, winners: 0, longestRally: 0, fastest: 0, titles: 0, streak: 0, bestStreak: 0, boxes: 0 },
    achievements: {},
    arenas: [...FREE_ARENAS],
    daily: { day: '', done: false },
    shop: { day: '', bought: [] },
    seen: {},
    // crews and follow (src/crew-client.js): the anonymous identity, the crew kit and loans last seen
    crew: { id: '', key: '', wearKit: false, kit: null, loans: [], practiceDay: '' },
    // career life (src/career-life.js): energy, Purse, coach, club, league, national team. null until first used
    life: null,
    nextUid: 1,
  };
}

// Each step upgrades a saved document by one version.
const MIGRATIONS = {
  1: (p) => { p.daily = p.daily || { day: '', done: false }; p.shop = p.shop || { day: '', bought: [] }; p.seen = p.seen || {}; return p; },
  // the first four arenas became free; keep everything already unlocked
  // v3 -> v4: crews and career life arrive as new fields; fillers below create them
  3: (p) => p,
  2: (p) => { p.arenas = [...new Set([...(Array.isArray(p.arenas) ? p.arenas : []), ...FREE_ARENAS])]; return p; },
};

function migrate(p) {
  const base = freshProfile();
  let v = Number(p.v) || 1;
  while (v < SAVE_VERSION) {
    p = (MIGRATIONS[v] || ((x) => x))(p);
    v++;
  }
  // fill any field a newer build added, without losing what the player has
  const out = { ...base, ...p, v: SAVE_VERSION };
  for (const k of ['look', 'equipped', 'career', 'stats', 'daily', 'shop', 'bag', 'crew']) out[k] = { ...base[k], ...(p[k] || {}) };
  if (!Array.isArray(out.arenas)) out.arenas = [...base.arenas];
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
    this.profile = this.load();
  }

  load() {
    for (const key of [KEY, BACKUP]) {
      const raw = this.adapter.read(key);
      if (!raw) continue;
      try {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') return migrate(p);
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
    return 'PB1.' + btoa(bin);
  }

  importCode(code) {
    const text = String(code || '').trim();
    if (!text.startsWith('PB1.')) throw new Error('That is not a save code.');
    const bin = atob(text.slice(4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const p = JSON.parse(new TextDecoder().decode(bytes));
    if (!p || typeof p !== 'object' || !p.stats) throw new Error('That save code is damaged.');
    this.profile = migrate(p);
    this.save();
  }
}

// The Gallery: clips you save are kept in the game, on this device (IndexedDB). Nothing is uploaded.
// Each clip: { id, at (ms), name, type, size, secs, near, far, score, headline, thumb (a small JPEG data URL), blob }.
// list() gives everything but the video; get(id) gives the video too. Every call is async and never throws:
// errors come back as { ok: false, reason, message }.
const DB = 'pb-gallery', STORE = 'clips', MAX = 60;
let dbp = null;
const open = () => (dbp ||= new Promise((res, rej) => {
  if (typeof indexedDB === 'undefined') { rej(new Error('no-db')); return; }
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id' }); s.createIndex('at', 'at'); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE); const out = fn(s); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); });
};
const fail = (reason, message) => ({ ok: false, reason, message });

export const available = () => typeof indexedDB !== 'undefined';

export async function add(clip) {
  try {
    const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const all = await list();
    // the oldest go first once the Gallery is full
    if (all.length >= MAX) await tx('readwrite', (s) => { for (const c of all.slice(MAX - 1)) s.delete(c.id); });
    await tx('readwrite', (s) => s.put({ ...clip, id, at: clip.at || Date.now() }));
    return { ok: true, id };
  } catch (e) { return fail(/Quota/i.test(e?.name || '') ? 'full' : 'no-db', /Quota/i.test(e?.name || '') ? 'This device is out of space for clips. Delete a few in the Gallery.' : 'This browser can’t keep clips.'); }
}
export async function list() {
  try { const all = await tx('readonly', (s) => s.getAll()); return (all || []).map(({ blob, ...m }) => m).sort((a, b) => b.at - a.at); } catch { return []; }
}
export async function get(id) {
  try { return (await tx('readonly', (s) => s.get(id))) || null; } catch { return null; }
}
export async function remove(id) {
  try { await tx('readwrite', (s) => s.delete(id)); return { ok: true }; } catch { return fail('no-db', 'Couldn’t delete that clip.'); }
}
export async function rename(id, title) {
  try { const c = await get(id); if (!c) return fail('missing', 'That clip is gone.'); c.title = String(title || '').slice(0, 40); await tx('readwrite', (s) => s.put(c)); return { ok: true }; } catch { return fail('no-db', 'Couldn’t rename that clip.'); }
}

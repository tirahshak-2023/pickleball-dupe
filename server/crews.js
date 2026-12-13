// Shared crews on the game server: the crew service (src/crew-service.js)
// behind one JSON endpoint, POST /api/crew, body { id, key, op, args } (the
// ops are listed in src/crew-ops.js). Players have no accounts; the browser
// makes a random id and a secret key, and the first request with an id
// claims it. State is kept in memory and saved to a JSON file (set
// CREW_DATA_FILE; on Render's free plan the disk is wiped on every deploy or
// restart, so crews persist only as long as the instance does). A
// computer-run world (src/social/world.js) gives everyone rival crews.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { CrewService, emptyState, STATE_VERSION } from '../src/crew-service.js';
import { dispatch } from '../src/crew-ops.js';
import { seedWorld } from '../src/social/world.js';

const MAX_BODY = 8 * 1024;
const RATE = { windowMs: 10_000, max: 40 };
const MAX_KEYS = 50_000;
const hashKey = (k) => createHash('sha256').update(String(k)).digest('hex');

// world: seed computer-run crews when there are none (default on; tests may turn it off)
export function createCrewServer({ file = null, now = () => Date.now(), world = process.env.CREW_WORLD !== 'off' } = {}) {
  let state = emptyState(), keys = {};
  if (file && existsSync(file)) {
    try {
      const d = JSON.parse(readFileSync(file, 'utf8'));
      keys = d.keys || {};
      // a save from another version of the rules starts empty (players keep their ids)
      if (d.state && d.state.v === STATE_VERSION) state = d.state;
    } catch (e) { console.error('Crew data unreadable, starting empty:', e.message); }
  }
  const service = new CrewService(state, { now });
  if (world && !service.state.world) seedWorld(service, { seed: 'server', mode: 'server', now: now() });
  const buckets = new Map();
  let timer = null, dirty = !!(world && file);

  function flush() {
    clearTimeout(timer); timer = null;
    if (!file || !dirty) return;
    dirty = false;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify({ state: service.state, keys }));
      renameSync(`${file}.tmp`, file);
    } catch (e) { console.error('Could not save crew data:', e.message); }
  }
  const touch = () => { dirty = true; if (!timer) timer = setTimeout(flush, 2000); };

  function limited(id) {
    const t = now();
    const b = buckets.get(id) || { start: t, n: 0 };
    if (t - b.start > RATE.windowMs) { b.start = t; b.n = 0; }
    b.n++;
    buckets.set(id, b);
    if (buckets.size > 5000) for (const [k, v] of buckets) if (t - v.start > RATE.windowMs) buckets.delete(k);
    return b.n > RATE.max;
  }

  // body: { id, key, op, args }
  function handle(body) {
    const id = String(body?.id || ''), key = String(body?.key || '');
    if (!/^p[a-z0-9]{8,24}$/.test(id) || key.length < 16 || key.length > 80) return { status: 400, json: { ok: false, reason: 'bad-request', message: 'Bad request.' } };
    if (limited(id)) return { status: 429, json: { ok: false, reason: 'rate', message: 'Slow down a little.' } };
    const h = hashKey(key);
    if (keys[id]) {
      const a = Buffer.from(keys[id], 'hex'), b = Buffer.from(h, 'hex');
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { status: 403, json: { ok: false, reason: 'auth', message: 'This player id belongs to someone else.' } };
    } else {
      if (body.op !== 'hello') return { status: 401, json: { ok: false, reason: 'no-hello', message: 'Say hello first.' } };
      if (service.isCpu(id)) return { status: 403, json: { ok: false, reason: 'auth', message: 'This player id belongs to someone else.' } };
      if (Object.keys(keys).length >= MAX_KEYS) return { status: 503, json: { ok: false, reason: 'full', message: 'Crews are full right now.' } };
    }
    const before = service.state.world?.at;
    const result = dispatch(service, id, body.op, body.args || {});
    if (result.ok && !keys[id] && service.player(id)) keys[id] = h;
    if (result.ok || service.state.world?.at !== before) touch();
    return { status: 200, json: result };
  }

  // http handler: returns true when it handled the request
  function http(request, response) {
    const url = new URL(request.url || '/', 'http://localhost');
    if (url.pathname !== '/api/crew') return false;
    if (request.method !== 'POST') { response.writeHead(405, { allow: 'POST' }).end(); return true; }
    let size = 0; const chunks = [];
    request.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { response.writeHead(413).end(); request.destroy(); return; }
      chunks.push(c);
    });
    request.on('end', () => {
      if (size > MAX_BODY) return;
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { body = null; }
      const r = body ? handle(body) : { status: 400, json: { ok: false, reason: 'bad-request', message: 'Bad request.' } };
      response.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(r.json));
    });
    return true;
  }
  return { service, handle, http, flush, close: flush };
}

// Save and restore every piece of simulation state in a Game, for online
// rollback. The copy is reflective: it walks everything reachable from the
// game and records each object's own fields, so fields added later are
// captured without changes here. Restoring writes the values back into the
// same objects (athletes, brains, the match...), so identity and every
// cross-reference (between.targets, swing.b, brain.athlete) stay intact.
// Render-side objects (three.js scene objects, materials, textures), the
// HUD / audio / world, typed-array scratch buffers and functions are kept
// by reference and never walked. A seeded random function's state is saved
// through its getState / setState.
import { Path } from './physics.js';

// Fields of the Game that are presentation or wiring, not simulation.
const GAME_SKIP = new Set(['world', 'hud', 'audio', 'recorder', 'sendOnlineInput', 'onMatchOver', 'onShot', 'onRallyEnd', 'onFuel', 'onContact', 'drill', 'farBrain', 'paused',
  'onToss', 'onTimeout', 'onGesture', 'fx']);
// Fields of an athlete that belong to its 3D model.
const MODEL_SKIP = new Set(['group', 'parts', 'partList', 'mats', 'openMesh', 'fistMesh', 'kit']);

const ARRAY = 1, MAP = 2, SET = 3;

function opaque(value) {
  return value.isObject3D || value.isMaterial || value.isBufferGeometry || value.isTexture ||
    value.isSkeleton || value instanceof Path || ArrayBuffer.isView(value) || value instanceof ArrayBuffer ||
    Object.isFrozen(value);
}

export function capture(game) {
  const nodes = [];
  const randoms = [];
  const seen = new Set([game]);
  const stack = [game];
  const visit = (value) => {
    if (value === null || typeof value !== 'object' && typeof value !== 'function') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (typeof value === 'function') {
      if (typeof value.getState === 'function' && typeof value.setState === 'function') randoms.push(value, value.getState());
      return;
    }
    if (!opaque(value)) stack.push(value);
  };
  while (stack.length) {
    const obj = stack.pop();
    if (Array.isArray(obj)) {
      const copy = obj.slice();
      nodes.push(obj, ARRAY, copy, null);
      for (let i = 0; i < copy.length; i++) visit(copy[i]);
    } else if (obj instanceof Map) {
      const entries = [...obj];
      nodes.push(obj, MAP, entries, null);
      for (const [k, v] of entries) { visit(k); visit(v); }
    } else if (obj instanceof Set) {
      const items = [...obj];
      nodes.push(obj, SET, items, null);
      for (const v of items) visit(v);
    } else {
      const skip = obj === game ? GAME_SKIP : obj.partList !== undefined && obj.group?.isObject3D ? MODEL_SKIP : null;
      const keys = [], values = [];
      for (const key of Object.keys(obj)) {
        if (skip?.has(key)) continue;
        const v = obj[key];
        keys.push(key);
        values.push(v);
        visit(v);
      }
      nodes.push(obj, skip, keys, values);
    }
  }
  return { nodes, randoms };
}

export function restore(game, snap) {
  const { nodes, randoms } = snap;
  for (let n = 0; n < nodes.length; n += 4) {
    const obj = nodes[n], kind = nodes[n + 1], data = nodes[n + 2];
    if (kind === ARRAY) {
      if (obj.length !== data.length) obj.length = data.length;
      for (let i = 0; i < data.length; i++) if (obj[i] !== data[i]) obj[i] = data[i];
    } else if (kind === MAP) {
      obj.clear();
      for (const [k, v] of data) obj.set(k, v);
    } else if (kind === SET) {
      obj.clear();
      for (const v of data) obj.add(v);
    } else {
      const values = nodes[n + 3];
      for (let i = 0; i < data.length; i++) {
        const key = data[i], v = values[i];
        if (obj[key] !== v) obj[key] = v;
      }
      // fields created after the capture (lazy caches, scratch) did not exist then
      const own = Object.keys(obj);
      if (own.length !== data.length + (kind ? countSkipped(obj, kind) : 0)) {
        const keep = new Set(data);
        for (const key of own) if (!keep.has(key) && !kind?.has(key)) delete obj[key];
      }
    }
  }
  for (let i = 0; i < randoms.length; i += 2) randoms[i].setState(randoms[i + 1]);
  return game;
}

function countSkipped(obj, skip) {
  let n = 0;
  for (const key of skip) if (Object.prototype.hasOwnProperty.call(obj, key)) n++;
  return n;
}

// Preset gestures: the only way players talk to each other (there is no text
// chat). The match HUD shows these as buttons between points and after the
// match; online, only these ids are ever sent. Each has a 24x24 SVG path so
// the HUD can draw it without outside art.

export const GESTURES = [
  { id: 'clap', label: 'Clap', after: false, path: 'M7 11 4.5 8.5a1.4 1.4 0 0 1 2-2L10 10V4.8a1.3 1.3 0 0 1 2.6 0V9l1-4.2a1.3 1.3 0 0 1 2.5.6L15 10l1.6-2.6a1.3 1.3 0 0 1 2.2 1.3L15.5 15a6 6 0 0 1-8.5 1.5L4 13a1.4 1.4 0 0 1 2-2zM18 2l1 2.5M21.5 5 19.5 6.5M14.5 1.5l.5 2.6' },
  { id: 'thumbs-up', label: 'Thumbs up', after: false, path: 'M2 10h4v11H2zM8 21h9.5a2 2 0 0 0 2-1.6l1.4-7A2 2 0 0 0 19 10h-5l.8-4.2A2.2 2.2 0 0 0 12.6 3L8 10z' },
  { id: 'good-game', label: 'Good game', after: true, path: 'M1 11l4-4 4 2 3-2 3 2 4-2 4 4-5 6-2-1-2 2-2-1-2 1-2-2-2 1zM9 9l3 3M12 8l3 3' },
  { id: 'sorry', label: 'Sorry', after: false, path: 'M8 22V12L6 9.5V4.5a1.3 1.3 0 0 1 2.6 0V9h.4V3a1.3 1.3 0 0 1 2.6 0v6h.4V3.6a1.3 1.3 0 0 1 2.6 0V9h.4V5.2a1.3 1.3 0 0 1 2.6 0V14a8 8 0 0 1-3 6.2V22z' },
  { id: 'nice-shot', label: 'Nice shot', after: false, path: 'm12 2 2.9 6.5 7.1.7-5.3 4.8 1.5 7L12 17.4 5.8 21l1.5-7L2 9.2l7.1-.7z' },
  { id: 'lets-go', label: "Let's go", after: false, path: 'M7 10V6.5a1.5 1.5 0 0 1 3 0V5a1.5 1.5 0 0 1 3 0v.5a1.5 1.5 0 0 1 3 0V7a1.5 1.5 0 0 1 3 0v6a8 8 0 0 1-8 8h-1a6 6 0 0 1-6-6v-3.5A1.5 1.5 0 0 1 7 10zM10 6.5V11M13 5.5V11M16 7v4' },
];
export const GESTURE_IDS = GESTURES.map((g) => g.id);
export const GESTURE_BY_ID = Object.fromEntries(GESTURES.map((g) => [g.id, g]));

// Spam guard, the same on every machine: at most BURST gestures in any
// BURST_WINDOW_MS, and at least COOLDOWN_MS between two.
export const GESTURE_RULES = {
  COOLDOWN_MS: 1500, // minimum gap between two gestures from one player
  BURST: 3, // most gestures in one burst window
  BURST_WINDOW_MS: 10_000, // length of the burst window
};

export const isGesture = (id) => typeof id === 'string' && Object.hasOwn(GESTURE_BY_ID, id);

// sent: times (ms) of this player's recent gestures, oldest first.
// Returns { ok: true } or { ok: false, reason, message, waitMs }.
export function canGesture(sent, now) {
  const recent = (Array.isArray(sent) ? sent : []).filter((t) => now - t < GESTURE_RULES.BURST_WINDOW_MS);
  const last = recent.length ? recent[recent.length - 1] : -Infinity;
  if (now - last < GESTURE_RULES.COOLDOWN_MS) return { ok: false, reason: 'cooldown', message: 'One moment before the next gesture.', waitMs: GESTURE_RULES.COOLDOWN_MS - (now - last) };
  if (recent.length >= GESTURE_RULES.BURST) {
    const waitMs = GESTURE_RULES.BURST_WINDOW_MS - (now - recent[recent.length - GESTURE_RULES.BURST]);
    return { ok: false, reason: 'burst', message: 'That is enough gestures for now.', waitMs };
  }
  return { ok: true };
}

// Records a gesture if allowed; returns the trimmed log to keep.
export function recordGesture(sent, id, now) {
  if (!isGesture(id)) return { ok: false, reason: 'bad-gesture', message: 'Unknown gesture.', sent: Array.isArray(sent) ? sent : [] };
  const check = canGesture(sent, now);
  const kept = (Array.isArray(sent) ? sent : []).filter((t) => now - t < GESTURE_RULES.BURST_WINDOW_MS);
  if (!check.ok) return { ...check, sent: kept };
  return { ok: true, gesture: GESTURE_BY_ID[id], sent: [...kept, now] };
}

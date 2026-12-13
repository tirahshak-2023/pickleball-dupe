// Broadcast text: the line grammar, the clip keys and the number words. A port of PickleVoice (VoiceScripts.cpp,
// VoiceNormaliser.cpp) from the pickleball-heroes Unreal build, so the clips rendered there (keyed by FNV-1a 64 of the
// text) are found here by the same key. Pure and DOM-free.

const MASK = (1n << 64n) - 1n;
const FNV_OFFSET = 1469598103934665603n, FNV_PRIME = 1099511628211n;
const ENC = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

const utf8 = (s) => {
  if (ENC) return ENC.encode(s);
  const out = [];
  for (const ch of unescape(encodeURIComponent(s))) out.push(ch.charCodeAt(0));
  return out;
};

export function fnv64(s) {
  let h = FNV_OFFSET;
  for (const b of utf8(s)) h = ((h ^ BigInt(b)) * FNV_PRIME) & MASK;
  return h;
}
export const hex16 = (v) => v.toString(16).padStart(16, '0');
// A static piece is keyed by its text; a slot value by "slot:" + text; the umpire's score words add ":" + intonation.
export const partKey = (text, slot = false, style = '') => hex16(fnv64(slot ? `slot:${text}${style ? `:${style}` : ''}` : text));

// ---- number words --------------------------------------------------------------------------------------------------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below1000(n, zero) {
  if (n === 0) return zero ? 'zero' : '';
  let out = '';
  if (n >= 100) { out = `${ONES[Math.floor(n / 100)]} hundred`; n %= 100; if (n) out += ' '; }
  if (n >= 20) { out += TENS[Math.floor(n / 10)]; if (n % 10) out += `-${ONES[n % 10]}`; } else if (n > 0) out += ONES[n];
  return out;
}
export function numberWords(n) {
  n = Math.trunc(n);
  if (n < 0) return `minus ${numberWords(-n)}`;
  if (n >= 1000000) return String(n);
  if (n < 1000) return below1000(n, true);
  let out = `${below1000(Math.floor(n / 1000), false)} thousand`;
  if (n % 1000) out += ` ${below1000(n % 1000, false)}`;
  return out;
}
export const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const gameScoreWords = (a, b) => `${numberWords(a)} to ${numberWords(b)}`;
// Leader first: "seven to five", "five all".
export const leaderScoreWords = (a, b) => (a === b ? `${numberWords(a)} all` : a > b ? gameScoreWords(a, b) : gameScoreWords(b, a));
export const rallyWords = (hits) => numberWords(Math.max(0, hits));
// The side-out score call as words with the intonation each needs: 'c' continuing, 'f' final.
export function scoreCallWords(doubles, a, b, c) {
  const w = [{ word: numberWords(a), style: 'c' }, { word: numberWords(b), style: doubles ? 'c' : 'f' }];
  if (doubles) w.push({ word: numberWords(c), style: 'f' });
  return w;
}
export const scoreCallText = (doubles, a, b, c) => `${capitalise(scoreCallWords(doubles, a, b, c).map((w) => w.word).join(', '))}.`;

// ---- templates -----------------------------------------------------------------------------------------------------
// Every {x|y} group resolved with rand (a function giving [0,1)); groups without a bar are slots and stay.
export function resolveChoices(t, rand) {
  return t.replace(/\{([^{}]*\|[^{}]*)\}/g, (_, body) => {
    const opt = body.split('|');
    return opt[Math.floor(rand() * opt.length) % opt.length];
  });
}

// A template's parts: static text pieces and slot values. slots: name -> words, or name -> array of
// parts (a doubles team: "Kai", " and ", "Maya"). missing collects unknown slot names.
export function expandTemplate(tpl, slots, rand = () => 0, missing = null) {
  const t = resolveChoices(tpl, rand);
  const parts = [];
  let cur = '';
  const flush = () => { if (cur) { parts.push({ slot: false, text: cur, key: partKey(cur, false) }); cur = ''; } };
  for (const piece of t.split(/(\{[a-z_]+\})/)) {
    if (!piece) continue;
    if (piece[0] !== '{' || piece.at(-1) !== '}') { cur += piece; continue; }
    const name = piece.slice(1, -1);
    const v = slots[name];
    if (v === undefined || v === null) { missing?.push(name); continue; }
    flush();
    if (Array.isArray(v)) for (const p of v) parts.push({ ...p });
    else parts.push({ slot: true, text: v, key: partKey(v, true) });
  }
  flush();
  return parts;
}
export const joinParts = (parts) => parts.map((p) => p.text).join('');

// Seconds to say a sentence: words / wps, plus pauses at commas and stops (the last stop is free).
export function sentenceSeconds(text, { wps = 3.3, comma = 0.18, stop = 0.3 } = {}) {
  const words = text.split(/\s+/).filter(Boolean).length;
  let pause = 0, stops = 0;
  for (const c of text) {
    if (c === ',' || c === ';' || c === ':') pause += comma;
    if (c === '.' || c === '!' || c === '?') { pause += stop; stops++; }
  }
  if (stops && /[.!?]$/.test(text)) pause -= stop;
  return words / wps + pause;
}

export const JOIN_GAP = 0.04;
// A line's length: measured clip lengths when known (dur(key) -> seconds or null), the estimate otherwise.
export function partsSeconds(parts, model, dur = null) {
  let t = 0;
  parts.forEach((p, i) => {
    const d = dur ? dur(p.key) : null;
    t += (d ?? sentenceSeconds(p.text, model)) + (i ? JOIN_GAP : 0);
  });
  return t;
}

// A display name as the voice can say it: the given name of each player ("Isak Allman" -> "Isak";
// "Kai & Maya" -> Kai, and, Maya as parts). Returns an array of parts, or null for "You" / nothing.
export function nameParts(display) {
  const s = String(display || '').trim();
  if (!s || /^(you|your team)$/i.test(s)) return null;
  const people = s.split(/\s*(?:&|\/|\+|\band\b)\s*/i).map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
  if (!people.length) return null;
  const name = (n) => capitalise(n.toLowerCase());
  const parts = [{ slot: true, text: name(people[0]), key: partKey(name(people[0]), true) }];
  if (people[1]) {
    parts.push({ slot: false, text: ' and ', key: partKey(' and ', false) });
    parts.push({ slot: true, text: name(people[1]), key: partKey(name(people[1]), true) });
  }
  return parts;
}

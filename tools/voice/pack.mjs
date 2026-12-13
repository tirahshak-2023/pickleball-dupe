// Voice packs for the broadcast. Two steps around the renderer:
//   node tools/voice/pack.mjs plan    lists every clip each voice needs (the broadcast's lines, numbers, scores, shot
//                                     words, every given name the game can make), finds it in the pickleball-heroes
//                                     render or the local render cache, and writes what is missing to
//                                     ~/.cache/pickleball/voice-web/missing.json
//   ~/.cache/pickleball/ttsenv/bin/python tools/voice/render.py    renders the missing clips (Kokoro-82M)
//   node tools/voice/pack.mjs pack    packs each voice into audio/voice/<voice>.js: one small MP3 (base64) per clip with
//                                     its length, and a click clip so the player can measure the decoder's delay. A
//                                     script file, so it loads from file:// too.
// Needs ffmpeg on the PATH.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { COMMENTARY, UMPIRE } from '../../src/broadcast/lines.js';
import { UMPIRE_EXTRA, VOICES } from '../../src/broadcast/extra.js';
import { partKey, numberWords, leaderScoreWords, nameParts } from '../../src/broadcast/text.js';
import { REGIONS } from '../../src/career/names.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HEROES = process.env.HEROES_VOICE || resolve(homedir(), 'pickeball-heroes/.claude/worktrees/agent-a2bd45482d0ab896d/unreal/Saved/VoiceRender');
const CACHE = resolve(homedir(), '.cache/pickleball/voice-web');
const OUT = resolve(root, 'audio/voice');
const SR = 24000;
const MAX_SCORE = 25, MAX_COUNT = 60;
// Names the game uses outside the career name pools (Coach Rae, the first-launch opponent, common short forms).
const EXTRA_NAMES = ['Rae', 'Jo', 'Sam', 'Alex', 'Chris', 'Max', 'Ben', 'Dan', 'Tom', 'Ana', 'Eva', 'Lee', 'Ray', 'Kim', 'Ash', 'Jay', 'Dev', 'Kai', 'Maya', 'Rosa',
  'Arjun', 'Rohan', 'Aditya', 'Vikram', 'Rahul', 'Karan', 'Ishaan', 'Kabir', 'Neha', 'Ananya', 'Diya', 'Kavya', 'Meera', 'Riya', 'Tara', 'Zara', 'Nisha', 'Pooja', 'Sneha', 'Aisha'];

// every expansion of {a|b} groups
function* groups(tpl) {
  const m = tpl.match(/\{[^{}]*\|[^{}]*\}/);
  if (!m) { yield tpl; return; }
  for (const opt of m[0].slice(1, -1).split('|')) yield* groups(tpl.replace(m[0], opt));
}
const statics = (tpl) => tpl.split(/(\{[a-z_]+\})/).filter((p) => p && !/^\{[a-z_]+\}$/.test(p));

function plan() {
  const need = {}; // voice -> key -> {text, kind, style}
  const add = (voice, text, kind, style = '') => {
    const key = kind === 'static' ? partKey(text) : partKey(text, true, style);
    (need[voice] ||= {})[key] ||= { key, text, kind, style };
  };
  const names = new Set(EXTRA_NAMES);
  for (const r of Object.values(REGIONS)) for (const n of [...(r.m || []), ...(r.f || [])]) names.add(n);
  const nameTexts = [...names].map((n) => nameParts(n)[0].text);
  const common = (voice) => {
    for (const n of nameTexts) add(voice, n, 'name');
    add(voice, ' and ', 'static');
  };
  for (const pair of Object.values(VOICES.pairs)) {
    for (const role of ['play', 'colour']) {
      const v = pair[role];
      for (const td of Object.values(COMMENTARY.tags)) {
        const lines = role === 'play' ? [...td.play, ...td.exchanges.map((x) => x[0])] : [...td.colour, ...td.exchanges.map((x) => x[1])];
        for (const tpl of lines) for (const t of groups(tpl)) for (const s of statics(t)) add(v, s, 'static');
      }
      for (let n = 0; n <= MAX_COUNT; n++) add(v, numberWords(n), 'number');
      for (let a = 0; a <= MAX_SCORE; a++) for (let b = 0; b <= a; b++) add(v, leaderScoreWords(a, b), 'score');
      for (const sh of ['drop', 'lob', 'dink', 'drive', 'topspin', 'slice', 'volley', 'smash']) add(v, sh, 'shot');
      common(v);
    }
  }
  for (const u of Object.values(VOICES.umpires)) {
    for (const v of [u.man, u.woman]) {
      const lines = [...Object.values(UMPIRE.rules).flatMap((r) => r.lines || []), ...Object.values(UMPIRE.events).flat(), ...Object.values(UMPIRE_EXTRA).flat()];
      for (const tpl of lines) for (const t of groups(tpl)) for (const s of statics(t)) add(v, s, 'static');
      for (let n = 0; n <= MAX_SCORE + 5; n++) { add(v, numberWords(n), 'number'); add(v, numberWords(n), 'call', 'c'); add(v, numberWords(n), 'call', 'f'); }
      common(v);
    }
  }
  return need;
}

// The pickleball-heroes render: the provisional voices in clips/, the other candidates in v/<voice>/clips/.
function heroesIndex() {
  const idx = {}; // voice -> key -> file
  const read = (dir) => {
    const f = resolve(dir, 'manifest.json');
    if (!existsSync(f)) return;
    for (const r of JSON.parse(readFileSync(f, 'utf8'))) (idx[r.voice] ||= {})[r.key] = resolve(dir, r.file);
  };
  read(HEROES);
  for (const v of [...Object.values(VOICES.pairs).flatMap((p) => [p.play, p.colour]), ...Object.values(VOICES.umpires).flatMap((u) => [u.man, u.woman])]) read(resolve(HEROES, 'v', v));
  return idx;
}

const cacheFile = (voice, key) => resolve(CACHE, voice, `${key}.wav`);

function locate(need) {
  const h = heroesIndex();
  const found = {}, missing = [];
  for (const [voice, keys] of Object.entries(need)) {
    found[voice] = {};
    for (const c of Object.values(keys)) {
      const f = h[voice]?.[c.key] && existsSync(h[voice][c.key]) ? h[voice][c.key] : existsSync(cacheFile(voice, c.key)) ? cacheFile(voice, c.key) : null;
      if (f) found[voice][c.key] = f; else missing.push({ voice, role: roleOf(voice), ...c, out: cacheFile(voice, c.key) });
    }
  }
  return { found, missing };
}
const roleOf = (voice) => {
  for (const p of Object.values(VOICES.pairs)) { if (p.play === voice) return 'play'; if (p.colour === voice) return 'colour'; }
  return 'umpire';
};

// 16-bit mono PCM samples of a WAV (the renders are 24 kHz mono; anything else is converted by ffmpeg).
function pcm(file) {
  let b = readFileSync(file);
  const fmt = b.indexOf('fmt '), rate = b.readUInt32LE(fmt + 12), ch = b.readUInt16LE(fmt + 10), bits = b.readUInt16LE(fmt + 22), code = b.readUInt16LE(fmt + 8);
  if (rate !== SR || ch !== 1 || bits !== 16 || code !== 1) {
    b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { maxBuffer: 1 << 28 });
  }
  let p = 12;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'data') return new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + Math.min(len, b.length - p - 8)));
    p += 8 + len + (len & 1);
  }
  throw new Error(`no audio in ${file}`);
}

function wav(samples) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + samples.length * 2, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(samples.length * 2, 40);
  return Buffer.concat([h, Buffer.from(samples.buffer, samples.byteOffset, samples.length * 2)]);
}

export const CLICK_AT = 0.1, CLICK_LEN = 0.3;

// One small MP3 per clip (format 2), so the player decodes only what it is about to say: a whole voice decoded at
// once took 100 to 250 MB of memory at the browser's sample rate, too much for a phone with four voices in a match.
// Every clip is encoded the same way, so the decoder's delay is the same for all of them: the player measures it
// once on the click clip (a single click at 0.1 s).
async function pack(found) {
  mkdirSync(OUT, { recursive: true });
  const tmp = resolve(tmpdir(), `pbvoice-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  const { execFile } = await import('node:child_process');
  const enc = (samples, name) => new Promise((ok, fail) => {
    const w = resolve(tmp, `${name}.wav`), m = resolve(tmp, `${name}.mp3`);
    writeFileSync(w, wav(samples));
    execFile('ffmpeg', ['-v', 'error', '-y', '-i', w, '-ac', '1', '-ar', String(SR), '-c:a', 'libmp3lame', '-b:a', '32k', m], (err) => {
      if (err) { fail(err); return; }
      const b64 = readFileSync(m).toString('base64');
      rmSync(w); rmSync(m);
      ok(b64);
    });
  });
  const pool = async (jobs, n = 8) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) await jobs[i++](); })); };
  const sizes = [];
  for (const [voice, keys] of Object.entries(found)) {
    const click = new Int16Array(Math.round(CLICK_LEN * SR));
    click[Math.round(CLICK_AT * SR)] = 30000;
    const clickMp3 = await enc(click, `${voice}-click`);
    const clips = {};
    let secs = 0;
    const list = Object.entries(keys).sort();
    await pool(list.map(([key, file], i) => async () => {
      const s = pcm(file);
      secs += s.length / SR;
      clips[key] = [+(s.length / SR).toFixed(4), await enc(s, `${voice}-${i}`)];
    }));
    const sorted = Object.fromEntries(Object.keys(clips).sort().map((k) => [k, clips[k]]));
    const js = `// GENERATED by tools/voice/pack.mjs: the ${voice} voice (${roleOf(voice)}), ${list.length} clips, Kokoro-82M (Apache-2.0).\n`
      + `(window.PBVoice = window.PBVoice || {})[${JSON.stringify(voice)}] = { v: 2, sr: ${SR}, click: ${CLICK_AT}, clickMp3: '${clickMp3}', clips: ${JSON.stringify(sorted)} };\n`;
    writeFileSync(resolve(OUT, `${voice}.js`), js);
    sizes.push(`${voice} ${list.length} clips ${(secs / 60).toFixed(1)} min ${(js.length / 1048576).toFixed(2)} MB`);
    console.log(sizes[sizes.length - 1]);
  }
  rmSync(tmp, { recursive: true, force: true });
}

const cmd = process.argv[2];
const need = plan();
const { found, missing } = locate(need);
const total = Object.values(need).reduce((n, k) => n + Object.keys(k).length, 0);
if (cmd === 'plan') {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(resolve(CACHE, 'missing.json'), JSON.stringify({ speed: VOICES.speed, clips: missing }, null, 1));
  const per = {};
  for (const m of missing) per[m.voice] = (per[m.voice] || 0) + 1;
  console.log(`${total} clips needed, ${total - missing.length} found, ${missing.length} to render`, per);
} else if (cmd === 'pack') {
  if (missing.length) { console.error(`${missing.length} clips are not rendered yet: run plan, then render.py`); process.exit(1); }
  await pack(found);
} else console.log('usage: node tools/voice/pack.mjs plan|pack');

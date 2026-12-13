import { World } from './world.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { Tutorial } from './tutorial.js';
import { MatchCoach } from './coach.js';
import { seededRandom } from './constants.js';
import { Music } from './music.js';
import { OnlineClient } from './online-client.js';
import { kitsFromSlots } from './online-state.js';
import { KITS } from './athlete.js';
import { SaveStore } from './save.js';
import { gearMod, equippedIds, wornLook } from './gear.js';
import { updateStaminaHud } from './stamina-hud.js';
import { CrewClient } from './crew-client.js';
import { kitFromLook, rivalKit, avoidClash, HAIR_COLORS, KIT_COLORS, PADDLE_COLORS } from './looks.js';
import * as UI from './ui/shell.js';
import { LOOKS } from './arenas.js';
import { initMobile, isPhone, isTouchDevice } from './mobile.js';
import { MenuPad } from './menupad.js';
import { ClipMaker } from './clips.js';
import { ensureMeta, applyMatch } from './meta/rewards.js';
import { levelOf, arenaOf } from './meta/ladder.js';
import { rankOf, formatLevel } from './meta/rating.js';
import { arenaById } from './meta/arenas.js';
import { rngFor } from './meta/rng.js';
import { REGIONS, makeName } from './career/names.js';
import * as Career from './career/index.js';
import * as CareerAuto from './career/autopilot.js';
import { createBridge, menuLook } from './ui2/bridge.js';
import * as Portrait from './ui2/portrait.js'; // PB3D: portraits and training
import * as Scene3D from './ui2/scene3d.js'; // PB3D.scene: story moments in 3D
const TEST = { on: /[?&]test=1\b/.test(location.search), speed: 1 }; // ?test=1 shortcuts for the headless walks (see __pbTest)

const $ = (id) => document.getElementById(id);
const body = document.body;
initMobile({ onPortraitPlay: () => setPaused(true), toast: (t) => UI.toast(t) });
const STORE = 'pickleball3d.settings';

const settings = {
  difficulty: 'medium', bestOf: 1, gameMode: 'singles', stackSide: 'right', voice: true, assist: true, replays: true,
  movement: 'hybrid', timing: 'manual', window: 'normal', safe: true, gfx: 'auto', gfxAuto: null, fps: false, arena: 'park',
  music: true, ballColor: 'optic', hiLines: false, palette: 'classic', onlineBestOf: 1, onlineFormat: 'singles', layout: 'mouse',
  // the broadcast: commentary on or off, which commentator pair, the umpire's accent, voice volume, subtitles
  commentary: true, commentators: 'a', umpires: 'us', voiceVol: 'normal', captions: false,
};
try { Object.assign(settings, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* private mode */ }
settings.stackSide = settings.stackSide === 'left' ? 'left' : 'right';
// v2: you always time your own swing; the presets set how forgiving the window is
if ((settings.v || 0) < 2) {
  settings.timing = 'manual';
  settings.window = settings.movement === 'manual' ? 'tight' : settings.movement === 'auto' ? 'wide' : 'normal';
  settings.v = 2;
}
settings.timing = 'manual';
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ } };

const store = new SaveStore();
const profile = () => store.profile;
const commit = () => store.save();
ensureMeta(store.profile, Date.now());

// ---------------------------------------------------------------- crews and friends
const crewClient = new CrewClient({ getProfile: () => store.profile, save: () => store.save(), adapter: store.adapter });
let crewMatch = null; // { spec, resolve } while a crew line or a friendly is played
let pendingHost = null; // resolves ctx.host() when the server gives a room code
// the menus (src/ui2/bridge.js) set this once they load: ui.show(page), ui.toast(html), ui.matchOver(...)
const ui = { live: false, show() {}, hide() {}, toast: (html, ms) => UI.toast(html, ms), event() {} };
let crewSyncAt = 0;
async function syncCrew(force = false) {
  if (!force && Date.now() - crewSyncAt < 60_000) return;
  crewSyncAt = Date.now();
  try {
    const r = await crewClient.refresh();
    if (r.ok && r.claimed) ui.toast(`Your crew paid you ${UI.COIN}${r.claimed.toLocaleString('en-US')}.`, 3600);
  } catch { /* offline: crews just stay as they were */ }
}
store.onChange(() => ui.event('profile'));

const PRESETS = {
  casual: { movement: 'auto', window: 'wide', safe: true },
  standard: { movement: 'hybrid', window: 'normal', safe: true },
  pro: { movement: 'manual', window: 'tight', safe: false },
};
const PRESET_TEXT = {
  casual: 'Your player runs the ball down. You press the shot key as the ring closes on the ball, with a wide timing window.',
  standard: 'Your player runs the ball down and WASD sets where you wait: back at the baseline or up at the kitchen line. Normal timing window.',
  pro: 'You run with WASD, the timing window is tight and errors are on you. Aim with the mouse and play shots with Space, E, Q and R.',
};
const presetOf = () => Object.keys(PRESETS).find((k) => Object.entries(PRESETS[k]).every(([a, v]) => settings[a] === v)) || 'custom';
const DIFF_TEXT = {
  easy: 'Slow to react, sprays the ball, misreads lines. Good for learning the controls.',
  medium: 'Solid club player. Keeps the ball in play and punishes loose shots.',
  hard: 'Tournament level. Quick hands, accurate drops and real put-aways.',
  pro: 'Elite reflexes and placement. You will need patience and precision.',
};
const GFX_TEXT = {
  auto: 'Picks a level for your device, then steps down if frames run slow or back up when there is headroom, between points.',
  low: 'Fastest. No ambient occlusion or glow, smaller shadows, fewer trees. For older laptops.',
  medium: 'Balanced. Light ambient occlusion, glow, sharper shadows.',
  high: 'Everything on: full ambient occlusion, depth of field on close-ups, 4K shadows.',
};

// ---------------------------------------------------------------- graphics level
const GFX_ORDER = ['low', 'medium', 'high'];
// Where Auto starts on this device, and the highest level it may climb to.
function deviceHint() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  // touch phones: battery and heat matter more than AO
  if (isPhone()) return { start: 'low', ceiling: 'medium' };
  if (isTouchDevice()) return { start: mem <= 4 || cores <= 4 ? 'low' : 'medium', ceiling: 'medium' };
  const small = Math.min(screen.width, screen.height) < 700;
  if (small || cores <= 4 || mem <= 4) return { start: 'medium', ceiling: 'high' };
  return { start: 'high', ceiling: 'high' };
}
function initialGfx() {
  if (settings.gfx !== 'auto') return settings.gfx;
  const hint = deviceHint();
  // the level Auto settled on last time, but never above the device's ceiling
  if (GFX_ORDER.includes(settings.gfxAuto)) return GFX_ORDER[Math.min(GFX_ORDER.indexOf(settings.gfxAuto), GFX_ORDER.indexOf(hint.ceiling))];
  return hint.start;
}

// ---------------------------------------------------------------- boot
const loadEl = $('loading');
const bootState = { p: 0, text: 'Preparing the court', ready: false, tip: '' };
let tipI = Math.floor(Math.random() * UI.TIPS.length);
const showTip = () => { bootState.tip = UI.TIPS[tipI++ % UI.TIPS.length]; $('ld-tip').innerHTML = bootState.tip; };
showTip();
const tipTimer = setInterval(showTip, 4200);
// what the title screen shows while the court loads (bootState): real progress, the step, one rules tip
const setLoad = (p, text) => {
  bootState.p = p; if (text) bootState.text = text.replace(/…$/, '');
  $('ld-bar').style.width = `${Math.round(p * 100)}%`; if (text) $('ld-status').textContent = text;
};

let world;
try {
  world = new World($('stage'), { quality: initialGfx() });
} catch (err) {
  loadEl.innerHTML = '<div class="err">WebGL is not available in this browser.<br><small>' + UI.esc(err.message) + '</small></div>';
  throw err;
}
const music = new Music();
music.on = settings.music !== false; // set before the first cue: the menu music may start before any press
const audio = new Sound();
audio.music = music;
// the broadcast follows the settings (and starts loading its voices before the first match)
const applyBroadcast = () => {
  Object.assign(audio.broadcast.settings, { umpire: settings.voice !== false, commentary: settings.commentary !== false,
    pair: settings.commentators || 'a', umpires: settings.umpires || 'us', volume: settings.voiceVol || 'normal' });
  audio.broadcast.preload();
};
applyBroadcast();
const hud = new Hud({ world });
audio.broadcast.onCaption = (who, text, secs) => { if (settings.captions) hud.caption(who, text, secs); };
const game = new Game({ world, hud, audio });
let mode = 'boot';
let session = null; // the match being played: { kind: 'quick'|'career'|'daily', ... }
let deficit = { game: 0, max: 0 };

// ---------------------------------------------------------------- kits
function myKit(number = '7') {
  const p = profile();
  // members who chose it wear the crew colours (look only; the gear in the bag still counts)
  const ck = p.crew?.wearKit ? p.crew.kit : null;
  const base = wornLook(p, Date.now());
  const look = ck ? { ...base, top: ck.primary, shorts: ck.secondary } : base;
  const worn = equippedIds(p);
  return kitFromLook(look, { name: p.name, number, equipped: ck ? { ...worn, kit: null } : worn });
}
const personKit = (person, number) => rivalKit({ name: person.name, look: person.look, style: person.style }, number);
// kits: { near, nearPartner, far, farPartner } built by the match plan; default is you against the attract opponent
function dressPlayers({ kits = null, online = false } = {}) {
  const me = myKit();
  if (online) game.setKits(kitsFromSlots(onlineClient.slots));
  else if (kits) game.setKits({ near: me, ...kits, near: kits.near || me, far: avoidClash(kits.far, me), farPartner: kits.farPartner ? avoidClash(kits.farPartner, me) : undefined });
  else game.setKits({ near: me, far: avoidClash(KITS.far, me) });
  // pose the new meshes now (offline only: online, posing waits for the next server tick)
  if (!online && !game.online) for (const a of game.activeAthletes()) a.updatePose(1 / 60, game.time, game.lookFor(a));
}

// ---------------------------------------------------------------- arenas
// Venues have no names in the game (pictures only): the travel card says where you are going in words.
async function goToArena(look, light = null) {
  const id = LOOKS[look] ? look : 'park';
  if (world.arena === id && world.arenaLight === (light || LOOKS[id].light)) return;
  const tr = $('travel');
  $('travel-kicker').textContent = 'HEADING TO';
  $('travel-name').textContent = 'THE COURT';
  $('travel-bar').style.width = '0%';
  tr.classList.add('show');
  // let the cover paint before the old arena comes down, so the half-built court is never seen
  await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 120); }); // (a hidden tab draws no frames)
  world.standLabel = null;
  await world.loadArena(id, { light, onProgress: (p) => { $('travel-bar').style.width = `${p * 100}%`; } });
  tr.classList.remove('show');
  autoGfx.reset();
}

// ---------------------------------------------------------------- online
function onlineStatus(message) {
  if (mode === 'queue') ui.event('online-status', { message });
  else if (mode === 'online') $('online-banner').textContent = message;
}

function setHelpMode(online) {
  $('help-aim').innerHTML = '<kbd>mouse</kbd>/<kbd>arrows</kbd> aim';
  $('help-shot').innerHTML = '<kbd>J</kbd> drive <kbd>K</kbd> soft <kbd>L</kbd> lob <kbd>I</kbd> chop <small>or Space E Q R</small>';
  $('help-hold').innerHTML = '<kbd>Shift</kbd> + shot: attack';
  $('help-pause').hidden = online;
}

const ONLINE_ENDED = {
  'sync-error': 'Match voided: connection out of sync.',
  'disconnect-timeout': 'Match voided: the connection was lost for too long.',
  'opponent-left': 'Your opponent left the match.',
  'rematch-declined': 'Your opponent declined the rematch.',
};
function onlineEnded(message) {
  const was = mode;
  mode = 'online-ended';
  game.paused = true;
  onlineClient.leave();
  onlineSession = null;
  // the result screen (if it is up) stays; otherwise back to the menus with the reason
  if (was === 'results') { ui.toast(UI.esc(ONLINE_ENDED[message] || message), 3200); mode = 'results'; return; }
  startAttract('hub');
  ui.toast(UI.esc(ONLINE_ENDED[message] || message), 3600);
}

const onlineLength = (bestOf) => (bestOf > 1 ? 'Best of 3 · Games to 5' : 'Game to 5 · Win by 2');
const onlineTeam = (slots, side) => (slots?.[`${side}1`] ? `${slots[`${side}0`].name} / ${slots[`${side}1`].name}` : slots?.[`${side}0`]?.name || side.toUpperCase());

// Names and kits from the server's slots: identical on both players' screens.
function applyOnlineSlots(slots, side) {
  hud.onlineSlots = slots;
  world.names = { near: slots.near0.name, far: slots.far0.name, nearTeam: onlineTeam(slots, 'near'), farTeam: onlineTeam(slots, 'far') };
  dressPlayers({ online: true, localSide: side });
  hud.matchStart(game);
}

function onlineBanner(text) {
  $('online-banner').textContent = text;
  $('online-banner').classList.add('show');
}

const onlineClient = new OnlineClient({
  game,
  onStatus: onlineStatus,
  onHosted: ({ code, need = 2, joined = 1, names = null }) => {
    ui.event('online-status', {
      code,
      message: need > 2
        ? `${joined} of ${need} players in${names ? ` (${names.join(', ')})` : ''}. Friends choose Online, Room, Join by code. The match starts when everyone is in.`
        : 'Send this code to your friend. They choose Online, Room, Join by code. It expires after 10 minutes without a match.',
    });
    pendingHost?.({ code });
    pendingHost = null;
  },
  onMatched: ({ side, bestOf, phase, warmupSeconds, slots }) => {
    mode = 'online';
    session = null;
    onlineSession ||= { kind: 'online-friendly', ladder: slots?.near1 ? 'doubles' : 'singles' };
    hud.attract = false;
    hud.plates = null;
    hud.hideTransient();
    audio.setQuiet(false);
    world.setCameraMode('broadcast');
    world.setViewSide(side);
    world.debugCam = null;
    document.querySelector('#wipe i').dataset.label = 'ONLINE';
    applyOnlineSlots(slots, side);
    $('help-move').textContent = 'Your player runs the ball down · WASD sets where you wait';
    setHelpMode(true);
    body.classList.remove('menu-open', 'paused');
    // tell the menus first: the search screen's leave() cancels the search unless it knows a match was found
    ui.event('online-matched', {});
    ui.hide();
    onlineBanner(phase === 'warmup'
      ? `WARM-UP · 0:${String(warmupSeconds).padStart(2, '0')} · press Enter when ready`
      : `${onlineTeam(slots, 'near')} vs ${onlineTeam(slots, 'far')} · ${onlineLength(bestOf)}`);
  },
  onReady: (ready, key) => {
    const keys = Object.keys(ready);
    const waiting = keys.filter((k) => !ready[k] && k !== key)
      .map((k) => onlineClient.slots?.[k.endsWith('1') ? k : `${k}0`]?.name || 'a player');
    onlineBanner(keys.every((k) => ready[k]) ? 'Everyone ready · match starting'
      : ready[key] ? `Ready · waiting for ${waiting.join(', ') || 'the others'}` : `${keys.filter((k) => ready[k]).length} ready · press Enter to start`);
  },
  onMatchStart: ({ type, slots, bestOf }) => {
    if (type === 'rematch-start') { mode = 'online'; ui.hide(); }
    applyOnlineSlots(slots, onlineClient.side);
    onlineBanner(`${onlineTeam(slots, 'near')} vs ${onlineTeam(slots, 'far')} · ${onlineLength(bestOf)}`);
  },
  onResult: () => {
    // the server finished the match: rewards for this player's side, then the results screen
    const paid = onlineRewards();
    if (!paid) return;
    mode = 'results';
    const oppSide = paid.side === 'near' ? 'far' : 'near';
    ui.matchOver({ kind: 'online', online: true, result: paid.result, report: paid.report, side: paid.side, title: onlineSession?.kind === 'online' ? 'Online ranked' : 'Online', opponent: onlineTeam(onlineClient.slots || {}, oppSide) });
  },
  onEnded: onlineEnded,
});
game.sendOnlineInput = (message) => onlineClient.localInput(message);

const unlockAudio = () => {
  audio.init();
  audio.voice = settings.voice;
  music.muted = audio.muted; music.on = settings.music !== false;
  music.unlock();
};
// Any gesture unlocks audio. Input is held back while loading and during the
// loading screen's fade, so a key pressed then can't act on a menu not yet seen.
let gateUntil = Infinity;
const gate = (e) => {
  unlockAudio();
  if (performance.now() < gateUntil) {
    if (e.type === 'keydown') e.preventDefault();
    e.stopImmediatePropagation();
  }
};
for (const type of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(type, gate, { capture: true, passive: false });

// ---------------------------------------------------------------- flow
function leaveOnline() {
  if (mode === 'queue' || mode === 'online' || mode === 'online-ended' || (mode === 'results' && onlineSession)) onlineClient.leave();
  onlineSession = null;
}

// ---------------------------------------------------------------- tutorial
let tutorial = null;
// The Academy's coach (her portrait is in tutorial.js).
const COACH = {
  name: 'Coach Rae', from: 'The Academy', style: null, level: 'easy',
  look: { skin: 3, hair: 'ponytail', hairColor: '#2a1c14', top: '#d9f23a', shorts: '#123526', shoes: '#f4f4f0', paddle: '#e2432a', headwear: 'cap', build: 'athletic' },
};

async function startTutorial() {
  await startMatch({ kind: 'tutorial' });
  // the Academy: your player runs to the ball, you choose and time every shot
  game.controls = { ...game.controls, movement: 'hybrid', timing: 'manual', window: 'wide' };
  tutorial = new Tutorial({
    game, touch: isTouchDevice(),
    onExit: (how) => {
      tutorial = null;
      const p = profile();
      p.seen = p.seen || {};
      p.seen.tutorial = how;
      store.save();
      startAttract('hub');
      if (how === 'done') ui.toast('Lesson complete. You are ready for Quick Play, Online and your Career.', 3600);
    },
  });
}

// Coach Rae's lessons in your first Quick Play (src/coach.js). Shown once; Settings -> Coach can replay them.
let coach = null;
const wantsCoach = (cfg) => { const s = profile().seen || {}; return cfg.kind === 'quick' && (cfg.first || cfg.coach || (!s.coach?.match && !s.guide?.off)); };
function stopCoach(how) { if (coach && !coach.done) coach.exit(how); coach = null; }

function startAttract(page = 'hub') {
  stopCoach('left');
  // leaving mid-tutorial counts as skipping it (it won't start on its own again)
  if (tutorial && !tutorial.done) { const t = tutorial; tutorial = null; t.onExit = null; t.exit('skipped'); const p = profile(); p.seen = p.seen || {}; p.seen.tutorial ||= 'skipped'; store.save(); }
  leaveOnline();
  mode = 'menu';
  session = null;
  music.play('menu');
  $('online-banner').classList.remove('show');
  $('help-move').textContent = 'Your player moves on their own';
  setHelpMode(false);
  hud.attract = true;
  hud.plates = null;
  hud.hideTransient();
  audio.setQuiet(true);
  game.autoplay = true;
  game.assist = false;
  game.newMatch({ difficulty: 'pro', bestOf: 1 });
  dressPlayers();
  game.paused = true;
  world.setCameraMode('menu');
  body.classList.add('menu-open');
  body.classList.remove('paused', 'replaying');
  if (page) ui.show(page);
}

// ---------------------------------------------------------------- matches
const STYLE_KEYS = ['allround', 'banger', 'dinker', 'lobber', 'counter'];
const REGION_KEYS = Object.keys(REGIONS);
const surname = (name) => String(name || '').replace(/".*?"\s*/, '').split(' ').pop();
// A computer player for Quick Play: a named person at the chosen Level, never a generic "rival".
function quickBot(level, style, seed, gender = null) {
  const rng = rngFor('quick-bot', seed);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const g = gender || (rng() < 0.5 ? 'f' : 'm');
  const name = makeName(rng, pick(REGION_KEYS), g);
  const look = {
    skin: Math.floor(rng() * 6), hair: g === 'f' && rng() < 0.6 ? 'ponytail' : 'short', hairColor: pick(HAIR_COLORS), top: pick(KIT_COLORS), shorts: pick(KIT_COLORS),
    shoes: '#f4f4f0', paddle: pick(PADDLE_COLORS), build: pick(['athletic', 'slim', 'strong']), height: pick(['medium', 'short', 'tall']), lefty: rng() < 0.33,
    headwear: pick(['cap', 'visor', 'none']),
  };
  return { id: `qb-${seed >>> 0}`, name, look, style: style || pick(STYLE_KEYS), level, gender: g };
}

// Pro controls: you run your player (Career opens and national-team matches); otherwise the player's settings.
function controlsFor(rule) {
  if (rule === 'pro') return { movement: 'manual', timing: 'manual', window: 'tight', safe: false };
  return { movement: isTouchDevice() ? 'hybrid' : settings.movement, timing: 'manual', window: settings.window, safe: settings.safe };
}
const formatText = (f) => `${f.bestOf > 1 ? `Best of ${f.bestOf} · ` : ''}Game${f.bestOf > 1 ? 's' : ''} to ${f.target}`;

// Everything one match needs, from a Quick Play sheet, a Career spec or a Crew line.
function matchPlan(cfg) {
  const p = profile();
  const seed = cfg.seed ?? ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  const base = { seed, difficulty: 'medium', endsChange: true, toss: { human: 'near', callerSide: 'near' }, timeouts: {}, fuel: null };
  if (cfg.kind === 'career') {
    const s = cfg.spec;
    const ctxt = s.context || {};
    const kit = (look, name, n) => kitFromLook(look, { name: surname(name), number: n });
    const kits = { far: kit(s.looks.far[0], s.names.far[0], '3') };
    if (s.looks.far[1]) kits.farPartner = kit(s.looks.far[1], s.names.far[1], '8');
    if (s.looks.near[1]) kits.nearPartner = kit(s.looks.near[1], s.names.near[1], '5');
    const far = s.names.far.join(' / ');
    return {
      arena: s.arena || { look: 'park', light: null }, controls: controlsFor(s.controls), kits,
      opts: { ...base, seed: s.seed, format: s.format, bestOf: s.format.bestOf, doubles: !!s.doubles, toss: s.toss, endsChange: s.endsChange !== false, timeouts: s.timeouts,
        bots: s.bots, career: s.career, recordMeta: s.recordMeta, names: { near: 'You', far: surname(s.names.far[0]) } },
      plates: { near: p.career?.me?.name || p.name, far: far.toUpperCase(), farTag: ctxt.isFinal ? 'FINAL' : '', event: (ctxt.title || ctxt.name || 'CAREER').toUpperCase() },
      worldNames: { near: surname(s.names.near[0]).toUpperCase(), far: surname(s.names.far[0]).toUpperCase() },
      eventName: ctxt.title || ctxt.name || 'Career', roundName: ctxt.round || ctxt.stage || '', vsYou: s.names.near.join(' / '), vsThem: far,
      vsThemSub: (ctxt.opponents || []).map((o) => `Level ${formatLevel(o.level)}`).join(' · '), format: s.format, pro: s.controls === 'pro',
      ladder: s.doubles ? 'doubles' : 'singles',
      people: {
        near: s.names.near.map((name, i) => ({ id: i ? `career-near-${name}` : 'me', name, look: s.looks.near[i] })),
        far: s.names.far.map((name, i) => ({ id: `career-far-${name}`, name, look: s.looks.far[i], level: ctxt.opponents?.[i]?.level ?? null })),
      },
    };
  }
  if (cfg.kind === 'crew') {
    const s = cfg.spec;
    const opp = (s.bots?.far || []).map((b, i) => ({ ...quickBot(b.level, b.style, seed + i), ...(b.name ? { name: b.name } : {}), ...(b.look ? { look: b.look } : {}) }));
    const partner = s.bots?.near1 ? { ...quickBot(s.bots.near1.level, s.bots.near1.style, seed + 7), ...(s.bots.near1.name ? { name: s.bots.near1.name } : {}) } : null;
    const kits = { far: personKit(opp[0], '3') };
    if (opp[1]) kits.farPartner = personKit(opp[1], '8');
    if (partner) kits.nearPartner = personKit(partner, '5');
    return {
      arena: { look: 'club', light: null }, controls: controlsFor('any'), kits,
      opts: { ...base, format: s.format, bestOf: s.format.bestOf, doubles: opp.length > 1, bots: s.bots, mods: { near: [gearMod(p)] },
        recordMeta: { mode: 'crew', sides: { near: [{ id: 'me', name: p.name }], far: opp.map((o) => ({ id: o.id, name: o.name })) } }, names: { near: 'You', far: surname(opp[0].name) } },
      plates: { near: p.name, far: opp.map((o) => o.name).join(' / ').toUpperCase(), farTag: 'CREW', event: 'CREW MATCH' },
      worldNames: { near: p.name, far: surname(opp[0].name).toUpperCase() },
      eventName: s.title || 'Crew match', roundName: s.flags?.scheduled ? 'Scheduled' : 'Practice', vsYou: p.name, vsThem: opp.map((o) => o.name).join(' / '),
      vsThemSub: opp.map((o) => `Level ${formatLevel(o.level)}`).join(' · '), format: s.format,
      ladder: opp.length > 1 ? 'doubles' : 'singles',
      people: { near: [{ id: 'me', name: p.name }, ...(partner ? [partner] : [])], far: opp },
    };
  }
  if (cfg.kind === 'tutorial') {
    return {
      arena: { look: 'park', light: null }, controls: controlsFor('any'), kits: { far: personKit(COACH, '1') },
      opts: { ...base, difficulty: 'easy', bestOf: 1, practice: true, toss: null, timeouts: null, names: { near: 'You', far: 'Rae' } },
      plates: { near: p.name, far: COACH.name.toUpperCase(), farTag: 'COACH', event: 'ACADEMY' }, worldNames: { near: p.name, far: 'RAE' },
      eventName: 'Academy', roundName: 'Lesson', vsYou: p.name, vsThem: COACH.name, vsThemSub: COACH.from, format: { target: 11, bestOf: 1 },
      ladder: 'singles', people: { near: [{ id: 'me', name: p.name }], far: [{ id: 'coach-rae', ...COACH, level: 2.5 }] },
    };
  }
  // The very first thing a new player does (owner, 2026-12-12): one game to 5 against an easy bot, Rae on court,
  // no VS screen, no coin toss: you serve first, so her first lesson is the serve. Your look comes after.
  if (cfg.first) {
    let s = seed >>> 0;
    while (seededRandom(s)() >= 0.5) s = (s + 1) >>> 0; // newMatch's first draw is the coin: heads = you serve
    const opp = { ...quickBot(2, 'allround', s), level: 2 };
    return {
      arena: { look: 'park', light: null }, controls: controlsFor('any'), kits: { far: personKit(opp, '3') }, oppId: opp.id,
      opts: { ...base, seed: s, difficulty: 'easy', format: { target: 5, bestOf: 1, winBy: 2 }, bestOf: 1, practice: false, toss: null, timeouts: null, // it scores and ends at 5 (practice mode never scores)
        recordMeta: { mode: 'quick', sides: { near: [{ id: 'me', name: p.name }], far: [{ id: opp.id, name: opp.name }] } }, names: { near: 'You', far: surname(opp.name) } },
      plates: { near: p.name, far: opp.name.toUpperCase(), farTag: 'EASY BOT', event: 'FIRST MATCH' },
      worldNames: { near: p.name, far: surname(opp.name).toUpperCase() },
      eventName: 'Your first match', roundName: 'Game to 5', vsYou: p.name, vsThem: opp.name, vsThemSub: 'Easy bot', format: { target: 5, bestOf: 1, winBy: 2 },
      ladder: 'singles', people: { near: [{ id: 'me', name: p.name }], far: [opp] },
    };
  }
  // Quick Play against computer players: practice, Level never moves
  const doubles = cfg.ladder !== 'singles';
  const mine = levelOf(p, cfg.ladder);
  const lvl = cfg.botLevel ?? mine;
  const arena = arenaById(cfg.arena || arenaOf(p).id);
  const opp = [quickBot(lvl, cfg.botStyle, seed, cfg.ladder === 'mixed' ? 'f' : null)];
  if (doubles) opp.push(quickBot(lvl, cfg.botStyle, seed + 1, cfg.ladder === 'mixed' ? 'm' : null));
  const partner = doubles ? quickBot(mine, 'allround', seed + 2) : null;
  const kits = { far: personKit(opp[0], '3') };
  if (opp[1]) kits.farPartner = personKit(opp[1], '8');
  if (partner) kits.nearPartner = personKit(partner, '5');
  return {
    arena: { look: arena.look, light: arena.light }, controls: controlsFor('any'), kits, oppId: opp[0].id,
    opts: { ...base, format: cfg.format, bestOf: cfg.format.bestOf, doubles, fuel: p.bag, mods: { near: [gearMod(p)] },
      bots: { far: opp.map((o) => ({ level: o.level, style: o.style })), ...(partner ? { near1: { level: partner.level, style: partner.style } } : {}) },
      recordMeta: { mode: 'quick', sides: { near: [{ id: 'me', name: p.name }], far: opp.map((o) => ({ id: o.id, name: o.name })) } },
      names: { near: 'You', far: surname(opp[0].name) } },
    plates: { near: p.name, far: opp.map((o) => o.name).join(' / ').toUpperCase(), farTag: `LEVEL ${formatLevel(lvl)}`, event: 'QUICK PLAY' },
    worldNames: { near: p.name, far: surname(opp[0].name).toUpperCase() },
    eventName: 'Quick Play', roundName: 'Practice', vsYou: p.name, vsThem: opp.map((o) => o.name).join(' / '),
    vsThemSub: `Level ${formatLevel(lvl)} · ${rankOf(lvl).name}`, format: cfg.format,
    ladder: cfg.ladder, people: { near: [{ id: 'me', name: p.name }, ...(partner ? [partner] : [])], far: opp },
  };
}

async function startMatch(cfg = session) {
  if (!cfg) return;
  document.activeElement?.blur?.();
  leaveOnline();
  unlockAudio();
  const plan = matchPlan(cfg);
  session = { ...cfg, plan };
  mode = 'loading';
  $('toast').classList.remove('show');
  ui.hide();
  world.debugCam = null;
  await goToArena(plan.arena.look, plan.arena.light || null);
  audio.setQuiet(false);
  mode = 'play';
  hud.attract = false;
  hud.hideTransient();
  hud.plates = plan.plates;
  world.names = plan.worldNames;
  // the voices name players by their given names: the full names on the scoreboard, not the surnames the game keeps
  audio.broadcast.voiceNames = plan.plates ? [plan.plates.near, plan.plates.far] : null;
  document.querySelector('#wipe i').dataset.label = plan.eventName.toUpperCase();
  game.autoplay = false;
  game.assist = settings.assist;
  game.autoReplay = settings.replays;
  game.controls = plan.controls;
  world.setViewSide('near');
  $('help-move').textContent = plan.controls.movement === 'auto' ? 'Your player moves on their own'
    : plan.controls.movement === 'hybrid' ? 'WASD: where you wait · arrows: aim' : 'WASD: run · arrows: aim';
  setHelpMode(false);
  game.newMatch(plan.opts);
  dressPlayers({ kits: plan.kits });
  world.setCameraMode('broadcast');
  body.classList.remove('menu-open', 'paused', 'show-help');
  if (plan.pro) UI.toast('<b>Pro controls</b>: you run your player in this match.', 3600);
  music.play(game.toss?.ceremony ? 'intro' : '');
  stopCoach('left');
  if (wantsCoach(cfg)) {
    coach = new MatchCoach({
      game, touch: isTouchDevice(), name: profile().name || 'you',
      onExit: (how) => { const p = profile(); p.seen = p.seen || {}; p.seen.coach = { ...(p.seen.coach || {}), match: how }; store.save(); if (coach?.done) coach = null; },
    });
  }
}

// The Play sheet's choice: Quick Play starts here; Online goes to the queue.
function playFromSheet(cfg) {
  if (cfg.kind === 'quick') { startMatch(cfg); return; }
  onlineSession = { kind: cfg.kind, ladder: cfg.ladder };
  const format = cfg.ladder === 'singles' ? 'singles' : cfg.onlineFormat || 'partner';
  startOnline('quick', { format });
}
let onlineSession = null; // { kind: 'online' | 'online-friendly', ladder } for the match being played online

// kind: 'quick' (matchmade), 'host' (create a private room) or 'code' (join a friend's room)
function startOnline(kind, { format = 'singles', code = null } = {}) {
  unlockAudio();
  // Enter means "ready" in the warm-up: it must not re-click the menu button that started this
  document.activeElement?.blur?.();
  mode = 'queue';
  const p = profile();
  const ladder = onlineSession?.ladder || (format === 'singles' ? 'singles' : 'doubles');
  onlineClient.setProfile({ name: p.name, kit: myKit(), level: levelOf(p, ladder), mod: gearMod(p) });
  ui.event('online-status', { message: kind === 'host' ? 'Creating a private room…' : kind === 'code' ? 'Joining your friend\u2019s room…' : 'Searching for a player at your Level…' });
  const options = { format, bestOf: 1, stackSide: settings.stackSide };
  if (kind === 'host') onlineClient.host(options);
  else if (kind === 'code') onlineClient.joinCode(code, options);
  else onlineClient.queue(options);
}

function setPaused(p) {
  if (mode !== 'play' || game.state === 'over') return;
  if (game.paused === p) return;
  game.paused = p;
  body.classList.toggle('paused', p);
  if (p && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  // the pause sheet is one of the menus' overlays, drawn over the live court
  if (p) ui.pause({ kind: session?.kind, timeouts: !!game.match, medical: session?.kind === 'career', forfeit: ['career', 'crew', 'quick'].includes(session?.kind), fuel: !!game.match && !game.online });
  else ui.unpause();
}

// ---------------------------------------------------------------- end of match
// food and first aid come out of the bag the moment they're used
game.onFuel = (id) => {
  const bag = profile().bag;
  bag[id] = Math.max(0, (bag[id] || 0) - 1);
  store.save();
};

game.onMatchOver = async (g) => {
  if (mode !== 'play' || !session || g.online) return;
  const kind = session.kind;
  if (kind === 'tutorial') return; // the Academy ends itself
  const result = g.result();
  const done = session;
  stopCoach('done');
  mode = 'results';
  await new Promise((r) => setTimeout(r, 1400)); // let the last point and the handshake breathe
  if (kind === 'career') {
    const c = profile().career;
    const report = c ? Career.applyMatch(c, done.spec, result) : null;
    commit();
    ui.matchOver({ kind, result, report: null, career: report ? { ...report, type: done.spec?.type || null } : report, title: done.plan.eventName });
    return;
  }
  if (kind === 'crew') {
    const cm = crewMatch;
    crewMatch = null;
    let out = null;
    try { out = await crewClient.finishMatch(done.spec, result); } catch { /* offline: the match still counts locally */ }
    cm?.resolve(out);
    commit();
    ui.matchOver({ kind, result, report: out?.rewards || null, crew: out, title: done.plan.eventName });
    return;
  }
  const p = profile();
  const plan = done.plan;
  const ctx = { mode: 'quick', ladder: done.ladder || 'singles', opponent: { id: plan.oppId, level: done.botLevel ?? levelOf(p, done.ladder || 'singles'), isBot: true } };
  const report = applyMatch(p, ctx, result, Date.now(), rngFor('reward', p.createdAt, Date.now()));
  const coach = !done.first && careerTally(p, ctx.opponent.level, result);
  commit();
  if (done.first) { p.seen = p.seen || {}; p.seen.first = true; commit(); }
  ui.matchOver({ kind, result, report, title: done.first ? 'Your first match' : 'Quick Play', first: !!done.first, coach });
};

// Career opens when coaches notice you (owner, 2026-12-12; design §7.1): a hidden tally of Quick Play wins,
// weighted by the bot's Level band. The player never sees the tally or the line. Returns true when a coach walks up
// (the first time the line is crossed, and after "Not now" a text every few wins).
const CAREER_OFFER = { AT: 8, BANDS: [[3.5, 3], [2.75, 1]], TEXT_EVERY: 3 };
function careerTally(p, level, result) {
  if (!result || result.winner !== 'near' || result.forfeit) return false;
  const w = (CAREER_OFFER.BANDS.find(([min]) => (level ?? 0) >= min) || [0, 0])[1];
  if (!w) return false;
  p.careerTally = (p.careerTally || 0) + w;
  if (!p.career && !p.careerOffer && p.careerTally >= CAREER_OFFER.AT) { p.careerOffer = { at: p.careerTally, wins: 0 }; return true; }
  // said "Not now": the coach texts every few wins, then a friend from the academy does
  const c = p.career;
  if (p.careerOffer && c?.moments && !c.student?.academy) {
    const n = (p.careerOffer.wins = (p.careerOffer.wins || 0) + 1);
    if (n % CAREER_OFFER.TEXT_EVERY === 0) Career.storyAsk(c, n % (CAREER_OFFER.TEXT_EVERY * 2) === 0 ? 'friend-nudge' : 'coach-text');
  }
  return false;
};

// An online match the server finished: rewards for the side this player was on.
function onlineRewards() {
  if (!onlineSession || !game.match?.winner) return null;
  const p = profile();
  const side = onlineClient.side || 'near';
  const opp = side === 'near' ? 'far' : 'near';
  const slots = onlineClient.slots || {};
  const oppSlot = slots[`${opp}0`] || {};
  const result = game.result();
  if (!result) return null;
  const ctx = { mode: onlineSession.kind, ladder: onlineSession.ladder, side, opponent: { id: oppSlot.id || oppSlot.name || 'online', level: oppSlot.level ?? levelOf(p, onlineSession.ladder), isBot: false } };
  const report = applyMatch(p, ctx, result, Date.now(), rngFor('reward-online', p.createdAt, Date.now()));
  commit();
  return { report, result, side };
}

const clips = new ClipMaker({
  world, game,
  onSaved: (r) => { body.classList.remove('recording'); UI.toast(r.gallery ? 'Clip saved to your Gallery. Share it from there: it\u2019s a vertical video, ready for stories.' : `Clip downloaded. ${r.message || ''}`, 3600); },
});
const actions = {
  unlockAudio,
  clip: () => {
    if (mode !== 'play' || clips.active) return;
    if (!clips.supported) { hud.flash('CLIPS AREN\u2019T SUPPORTED IN THIS BROWSER'); return; }
    if (game.state !== 'replay') { hud.flash(game.canReplay() ? 'PRESS V FOR THE REPLAY, THEN G TO SAVE IT' : 'CLIPS SAVE FROM A REPLAY'); return; }
    const m = game.match, B = game.between || {};
    const shots = B.shots ?? game.rallyShots;
    const info = {
      near: (hud.plates?.near || 'YOU').toUpperCase(), far: (hud.plates?.far || 'OPPONENTS').split(' ').pop().toUpperCase(),
      score: m ? `${m.score.near}–${m.score.far}` : '',
      headline: `${shots}-SHOT RALLY${B.reason ? ` · ${B.reason}` : ''}`,
    };
    if (clips.start(info)) { body.classList.add('recording'); hud.flash('RECORDING CLIP'); }
  },
  pause: () => setPaused(!game.paused),
  mute: () => {
    unlockAudio();
    audio.setMuted(!audio.muted);
    music.setMuted(audio.muted);
    $('btn-mute').classList.toggle('off', audio.muted);
    $('btn-mute').setAttribute('aria-label', audio.muted ? 'Turn sound on' : 'Turn sound off');
    document.querySelector('#btn-mute .mute-label').textContent = audio.muted ? 'Sound off' : 'Sound on';
    if (mode === 'play') hud.flash(audio.muted ? 'SOUND OFF' : 'SOUND ON');
  },
  replay: () => {
    if (mode !== 'play' || game.paused) return;
    if (game.state === 'replay') game.stopReplay();
    else if (game.canReplay()) game.startReplay();
  },
  camera: () => {
    if (mode !== 'play' && mode !== 'online') return;
    hud.flash(world.cycleCamera());
  },
  next: () => {
    if (mode === 'menu' || mode === 'results') return; // the menus handle their own keys
    // online warm-up: Enter says you're ready; the match starts when both are
    if (mode === 'online' && onlineClient.phase === 'warmup') { onlineClient.ready(); return; }
    if (mode !== 'play') return;
    if (game.state === 'replay') game.stopReplay();
    else game.skip();
  },
};

const input = new Input({ game, world, actions });
const touch = isTouchDevice() ? new TouchControls({ game, world, actions }) : null;
// gamepad in menus and dialogs: d-pad / left stick move focus, A selects, B goes back
const menuPad = new MenuPad({
  scope: () => {
    if (!loadEl.classList.contains('done')) return null;
    return ui.live ? document.getElementById('ui') : null;
  },
  back: () => ui.back(),
});

// Accessibility looks: ball colour, line contrast, and a team palette that
// stays distinct with red-green colour blindness (orange against blue).
const PALETTES = {
  classic: { near: '#e2432a', far: '#14a39a' },
  cvd: { near: '#f08a24', far: '#2f7fe0' },
};
function applyLooks() {
  const pal = PALETTES[settings.palette] || PALETTES.classic;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');
  const root = document.documentElement.style;
  root.setProperty('--near', pal.near);
  root.setProperty('--far', pal.far);
  root.setProperty('--near-rgb', rgb(pal.near));
  root.setProperty('--far-rgb', rgb(pal.far));
  world.setTeamColors?.(pal);
  world.setBallColor?.(settings.ballColor);
  world.setHighContrastLines?.(settings.hiLines);
}
applyLooks();

$('btn-mute').addEventListener('click', actions.mute);
$('btn-clip').addEventListener('click', (e) => { e.stopPropagation(); actions.clip(); });

document.addEventListener('visibilitychange', () => { if (document.hidden && !TEST.on) setPaused(true); }); // headless test pages report hidden now and then
$('btn-pause').addEventListener('click', (e) => { e.currentTarget.blur(); unlockAudio(); setPaused(true); });
// In full screen, Esc belongs to the game (pause), not to the browser: the Keyboard Lock API keeps it
// (holding Esc still leaves full screen, as the browser says). Where the API is missing, nothing changes.
const lockEsc = () => { try { if (document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches) navigator.keyboard?.lock?.(['Escape']).catch(() => {}); else navigator.keyboard?.unlock?.(); } catch { /* not supported */ } };
document.addEventListener('fullscreenchange', lockEsc);
addEventListener('resize', lockEsc);
lockEsc();

// ---------------------------------------------------------------- automatic graphics level
// Rolling 2 s average of the real frame time: over 22 ms steps down; 10 s in a
// row under 11 ms steps up, to the device's ceiling. A level left for being
// slow isn't retried for a minute, and never after failing twice; if a step
// down didn't help (a display capped at 30 Hz, say) it stops stepping down.
// Changes wait for a break in play.
const autoGfx = {
  settle: 2, acc: 0, frames: 0, fast: 0, want: null, drop: null, capped: false, failed: {}, clock: 0,
  reset(full = false) {
    this.settle = 2; this.acc = 0; this.frames = 0; this.fast = 0; this.want = null; this.drop = null;
    if (full) { this.capped = false; this.failed = {}; }
  },
  idle() {
    return (mode !== 'play' && mode !== 'online') || game.paused || (game.state !== 'rally' && game.state !== 'serving');
  },
  update(frameT) {
    if (settings.gfx !== 'auto' || mode === 'boot' || mode === 'loading' || frameT > 0.25) return;
    this.clock += frameT;
    if (this.settle > 0) { this.settle -= frameT; return; } // shaders and shadow maps settling
    if (this.want) { if (this.idle()) this.apply(this.want); return; }
    this.acc += frameT;
    this.frames++;
    if (this.acc < 2) return;
    const avg = this.acc / this.frames;
    this.acc = 0; this.frames = 0;
    if (this.drop) { if (avg > this.drop * 0.9) this.capped = true; this.drop = null; }
    const i = GFX_ORDER.indexOf(world.qualityName);
    if (avg > 0.022) {
      this.fast = 0;
      if (i > 0 && !this.capped) {
        const f = this.failed[world.qualityName] || { n: 0 };
        this.failed[world.qualityName] = { n: f.n + 1, t: this.clock };
        this.want = GFX_ORDER[i - 1];
        this.wantAvg = avg;
      }
    } else if (avg < 0.011) {
      this.fast += 2;
      const up = GFX_ORDER[i + 1], f = this.failed[up];
      const allowed = up && i < GFX_ORDER.indexOf(deviceHint().ceiling) && !(f && (f.n >= 2 || this.clock - f.t < 60));
      if (this.fast >= 10 && allowed) this.want = up;
    } else this.fast = 0;
  },
  apply(level) {
    const down = GFX_ORDER.indexOf(level) < GFX_ORDER.indexOf(world.qualityName);
    world.setQuality(level);
    settings.gfxAuto = level;
    save();
    this.reset();
    if (down) this.drop = this.wantAvg;
    ui.event('settings');
  },
};

// ---------------------------------------------------------------- hit feel
// Your own hits: a freeze frame on attacks and perfect timing, a camera kick,
// and a buzz on phones that support it. Online keeps the shared clock running.
let hitStop = 0;
game.onContact = (c) => {
  if (!c.local || mode === 'menu') return;
  const freeze = c.smash ? 0.085 : c.attack ? 0.065 : c.perfect ? 0.035 : 0;
  if (mode === 'play' && !game.online) hitStop = Math.max(hitStop, freeze);
  world.kick(c.smash ? 1 : c.attack ? 0.75 : c.perfect ? 0.4 : c.speed > 14 ? 0.22 : 0.1);
  if (isTouchDevice()) { try { navigator.vibrate?.(c.smash ? [18, 30, 12] : c.attack ? 16 : c.perfect ? 10 : 6); } catch { /* not allowed */ } }
};

// ---------------------------------------------------------------- loop
let last = performance.now();
let fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const frameT = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, frameT);
  last = now;
  input.update(dt);
  touch?.update(dt);
  if (tutorial && mode === 'play') tutorial.update(dt);
  if (coach && mode === 'play' && !game.paused) coach.update(dt);
  // the menus cover the whole screen: nothing 3D to draw behind them (saves battery on phones)
  const covered = ui.live && !ui.overGame && mode !== 'online' && mode !== 'queue';
  if (mode === 'online' || mode === 'queue') onlineClient.pump(dt);
  else if (hitStop > 0 && mode === 'play') hitStop -= frameT;
  else if (mode !== 'boot' && !covered) { for (let k = 0; k < (mode === 'play' ? TEST.speed : 1); k++) game.update(mode === 'play' ? dt * game.timeScale : dt); }
  // the intro track plays over the coin toss only; rallies are silent (the crowd carries the match)
  if (music.cue === 'intro' && mode === 'play' && (!game.toss?.ceremony || game.toss.phase === 'done' || game.state !== 'dead')) music.play('');
  if (mode === 'menu' && game.state === 'over') game.newMatch({ difficulty: 'pro', bestOf: 1 });
  // the creator's live preview: the player breathes and looks at the camera
  if (mode === 'menu' && world.debugCam?.creator) {
    game.near.updatePose(dt, world.t, world.camera.position);
  }
  if (mode === 'play' && game.match) {
    const m = game.match;
    if (m.gameNo !== deficit.game) deficit.game = m.gameNo;
    deficit.max = Math.max(deficit.max, m.score.far - m.score.near);
  }
  if (world.venue && !covered) {
    if (mode === 'online') onlineClient.beginRender(); // blends out prediction corrections (visual only)
    world.update(dt, game);
    if (mode === 'online') onlineClient.endRender();
    clips.update();
  }
  audio.setListener(world.camera.position.x, world.camera.position.z);
  audio.setVenue(world.arena);
  audio.update(dt);
  menuPad.update(dt);
  hud.update(dt, game);
  updateStaminaHud(game, mode === 'play', (id) => game.useFuel(id));
  autoGfx.update(frameT);
  if (settings.fps) {
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps · ${world.qualityName}`; fpsAcc = 0; fpsN = 0; }
  }
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- the menus (UI v2)
// Two looks, one set of screens: Route B "Pro Tour" and Route C "Night Series" (ui2/, built to dist/ui-b.* and
// dist/ui-c.*). The chosen one loads at boot; it reaches the game only through window.PBGame.
const ROUTES = ['b', 'c'];
// ?ui=b or ?ui=c picks the menus for this visit only (handy to compare them); Settings -> Interface saves the choice
const routeParam = new URLSearchParams(location.search).get('ui');
const route = ROUTES.includes(routeParam) ? routeParam : ROUTES.includes(settings.ui) ? settings.ui : 'b';
const PRESET_OF = () => Object.keys(PRESETS).find((k) => Object.entries(PRESETS[k]).every(([a, v]) => settings[a] === v)) || 'custom';
const pageAfter = (kind) => (!profile().created ? 'create' : kind === 'career' ? 'career' : kind === 'crew' ? 'crew' : 'hub');
let uiAttached;
const uiReady = new Promise((resolve) => { uiAttached = resolve; });
window.PBGame = createBridge({
  route, profile, commit, store, settings, Career, CareerAuto, boot: () => bootState, music: (cue) => music.play(cue), crewClient, matchPlan, isTouchDevice, gameToast: (html, ms) => UI.toast(html, ms),
  setRoute: (r) => { if (!ROUTES.includes(r)) return; settings.ui = r; save(); const u = new URL(location.href); u.searchParams.delete('ui'); location.replace(u.href); },
  dress: () => dressPlayers(),
  play: (cfg) => {
    if (cfg.kind === 'crew') return new Promise((resolve) => { crewMatch = { spec: cfg.spec, resolve }; startMatch(cfg); });
    return startMatch(cfg);
  },
  tutorial: () => startTutorial(),
  toMenu: () => { if (mode !== 'menu') startAttract(null); },
  online: {
    start: (kind, { format, code, ranked, ladder }) => {
      onlineSession = { kind: ranked ? 'online' : 'online-friendly', ladder: ladder || (format === 'singles' ? 'singles' : 'doubles') };
      startOnline(kind, { format, code });
    },
    cancel: () => startAttract(null),
    ready: () => onlineClient.ready(),
    rematch: (yes) => { onlineClient.voteRematch(yes); if (!yes) startAttract(null); },
  },
  match: {
    pause: (p) => setPaused(p),
    timeout: () => game.callTimeout?.('near'),
    medical: () => game.callMedical?.('near', 0),
    fuel: (id) => game.useFuel(id),
    restart: () => { setPaused(false); startMatch(session); },
    quit: () => { const k = session?.kind; setPaused(false); startAttract(pageAfter(k)); },
    forfeit: () => { setPaused(false); game.forfeit?.('near'); },
    info: () => {
      const m = game.match;
      return {
        kind: session?.kind || null, online: !!game.online, bag: { ...profile().bag }, timeouts: m ? game.timeoutView?.() : null,
        timeoutsLeft: m ? game.timeoutsLeft?.()?.near ?? null : null, fuel: { ...(game.fuel || {}) }, fuelUsed: game.fuelUsed || 0,
        score: m ? { near: m.score.near, far: m.score.far } : null, games: m ? { near: m.games.near, far: m.games.far } : null,
        target: m?.target ?? null, bestOf: m?.bestOf ?? 1, doubles: !!game.doubles, title: session?.title || null,
      };
    },
  },
  crew: {
    host: (opts = {}) => new Promise((resolve) => { pendingHost = resolve; onlineSession = { kind: 'online-friendly', ladder: opts.format === 'singles' ? 'singles' : 'doubles' }; startOnline('host', { format: opts.format || 'singles' }); }),
    join: (code) => { onlineSession = { kind: 'online-friendly', ladder: 'singles' }; startOnline('code', { code }); },
    sync: (force) => syncCrew(force),
  },
  settingsView: () => ({ ...settings, preset: PRESET_OF(), gfxNow: world.qualityName, muted: audio.muted, route, touch: isTouchDevice() }),
  setSetting: (k, v) => {
    if (k === 'preset') { if (PRESETS[v]) Object.assign(settings, PRESETS[v]); }
    else settings[k] = v;
    if (k === 'gfx') { if (v !== 'auto') world.setQuality(v); else { settings.gfxAuto = null; autoGfx.reset(true); } }
    if (k === 'ballColor' || k === 'palette' || k === 'hiLines') applyLooks();
    if (k === 'voice') audio.voice = !!v;
    if (['voice', 'commentary', 'commentators', 'umpires', 'voiceVol'].includes(k)) applyBroadcast();
    if (k === 'commentary' && !v) audio.broadcast.stop(false);
    if (k === 'voice' && !v) audio.broadcast.fadeOut((a) => a.who === 'umpire');
    if (k === 'music') music.setOn(v !== false);
    if (k === 'replays') game.autoReplay = !!v;
    if (k === 'fps') $('fps').hidden = !v;
    save();
  },
  setMuted: (m) => { if (audio.muted !== !!m) actions.mute(); },
  // Settings' "Hear them": a short exchange in the chosen pair's voices (false while the voices are still loading)
  hearCommentators: () => { unlockAudio(); return audio.broadcast.sample(); },
  save: {
    exportCode: () => store.exportCode(),
    importCode: (code) => { try { store.importCode(code); ensureMeta(store.profile, Date.now()); dressPlayers(); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } },
    reset: () => { store.reset(); ensureMeta(store.profile, Date.now()); dressPlayers(); },
  },
  unlockAudio,
  attach: (api) => {
    Object.assign(ui, api);
    uiAttached();
  },
  overlayClosed: () => { if (game.paused && mode === 'play') setPaused(false); },
});

function loadMenus() {
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = `dist/ui-${route}.css`;
  document.head.append(css);
  const js = document.createElement('script');
  js.src = `dist/ui-${route}.js`;
  js.onerror = () => { loadEl.innerHTML = '<div class="err">The menus failed to load. Run npm run build.</div>'; };
  document.body.append(js);
  return Promise.all([uiReady, new Promise((r) => { css.onload = r; css.onerror = r; })]);
}

async function boot() {
  $('fps').hidden = !settings.fps;
  setLoad(0.05, 'Building the court…');
  const menus = loadMenus();
  const home = arenaOf(profile());
  const court = world.loadArena(home.look, { light: home.light,
    onProgress: (p) => setLoad(0.05 + p * 0.9, p < 0.4 ? 'Laying down the court…' : p < 0.8 ? 'Putting up the net and fences…' : 'Warming up the players…'),
  });
  await menus;
  // the new title screen is the loading screen: it shows as soon as the menus are in, and its bar is the real load
  loadEl.classList.add('done');
  ui.show('title');
  music.play('menu');
  await court;
  startAttract(null);
  setLoad(1, 'Ready');
  bootState.ready = true;
  clearInterval(tipTimer);
  gateUntil = performance.now() + 700;
  $('ld-start').hidden = false; // "ready" marker for scripted checks
}
boot().catch((err) => {
  console.error(err);
  loadEl.classList.remove('done');
  loadEl.innerHTML = '<div class="err">Something went wrong while loading: ' + UI.esc(err.message) + '</div>';
});

// handy for debugging from the console
// Test-only shortcuts, with ?test=1 in the URL (never in normal play): a bot plays your side, matches run faster,
// points can be given. The headless walks use them to reach every screen without playing every rally.
if (TEST.on) window.__pbTest = { pilot: (on = true) => game.testPilot(on), speed: (n = 8) => { TEST.speed = Math.max(1, Math.min(32, n | 0)); }, point: (side = 'near') => (game.online ? (onlineClient.localInput({ type: 'test-point' }), true) : game.testPoint(side)), get state() { return { mode, state: game.state, score: game.match?.score, over: game.state === 'over' }; } };
window.__pb = { startTutorial, get tutorial() { return tutorial; }, get coach() { return coach; }, game, world, audio, hud, settings, store, onlineClient, startMatch, startAttract, matchPlan, ui };
Object.assign(window.__pb, { autoGfx, menuPad, applyLooks, clips });

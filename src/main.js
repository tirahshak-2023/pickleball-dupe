import { World } from './world.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { Tutorial } from './tutorial.js';
import { OnlineClient } from './online-client.js';
import { kitsFromSlots } from './online-state.js';
import { KITS } from './athlete.js';
import { rivalProfile, DIFFICULTY } from './ai.js';
import { SaveStore } from './save.js';
import { RARITY, PRICE, BOX_PRICE, rollItem, gearEffects, dayKey } from './gear.js';
import { FUEL } from './stamina.js';
import { updateStaminaHud } from './stamina-hud.js';
import { ARENAS, STYLES, RIVALS, startEvent, currentMatch } from './career.js';
import * as Life from './career-life.js';
import { LifeScreen, lifeHeader } from './ui-life.js';
import { CrewClient } from './crew-client.js';
import { CrewScreen, FriendsScreen } from './ui-crew.js';
import { applyResult, trainWithCoach, equippedIds, grantItem, dailyChallenge, profileGear, checkCollection, titleFor, buyArena, arenaPrice } from './progress.js';
import { kitFromLook, rivalKit, avoidClash } from './looks.js';
import * as UI from './ui.js';
import { LOOKS } from './arenas.js';
import { initMobile, isPhone, isTouchDevice } from './mobile.js';
import { MenuPad } from './menupad.js';
import { ClipMaker } from './clips.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
initMobile({ onPortraitPlay: () => setPaused(true), toast: (t) => UI.toast(t) });
const STORE = 'pickleball3d.settings';

const settings = {
  difficulty: 'medium', bestOf: 1, gameMode: 'singles', stackSide: 'right', voice: true, assist: true, replays: true,
  movement: 'hybrid', timing: 'manual', window: 'normal', safe: true, gfx: 'auto', gfxAuto: null, fps: false, arena: 'park',
  ballColor: 'optic', hiLines: false, palette: 'classic', onlineBestOf: 1, onlineFormat: 'singles', layout: 'mouse',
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

// ---------------------------------------------------------------- crews and friends
const crewClient = new CrewClient({ getProfile: () => store.profile, save: () => store.save(), adapter: store.adapter });
const crewCtx = {
  client: crewClient,
  profile: () => store.profile,
  commit: () => { store.save(); UI.renderChip(store.profile); },
  toast: (html, ms) => UI.toast(html, ms),
  confirm: (o) => UI.confirmBox(o),
  dress: () => dressPlayers(),
  practice: () => startMatch({
    kind: 'crew-practice', arena: 'club', difficulty: 'medium', bestOf: 1, rival: quickOpponent('medium'), farTag: 'PRACTICE',
    eventName: `${store.profile.crew.kit?.name || 'Crew'} practice courts`, roundName: 'Practice',
  }),
  // move coins between the player's purse and the crew; check=true only asks if it can be afforded
  coins: (delta, check) => {
    const p = store.profile;
    if (delta < 0 && p.coins < -delta) return false;
    p.coins += delta;
    store.save(); UI.renderChip(p);
    return true;
  },
};
const lifeScreen = new LifeScreen({
  profile: () => store.profile,
  commit: () => { store.save(); UI.renderChip(store.profile); },
  toast: (html, ms) => UI.toast(html, ms),
  confirm: (o) => UI.confirmBox(o),
  trainWithCoach: () => trainWithCoach(store.profile),
  play: (kind) => startMatch(kind === 'league' ? leagueConfig() : nationalConfig()),
});
const crewScreen = new CrewScreen(crewCtx);
const friendsScreen = new FriendsScreen(crewCtx);
let crewSyncAt = 0;
async function syncCrew(force = false) {
  if (!force && Date.now() - crewSyncAt < 60_000) return;
  crewSyncAt = Date.now();
  try {
    const r = await crewClient.refresh();
    if (r.ok) { if (r.claimed) UI.toast(`Your crew paid you ${UI.COIN}${r.claimed.toLocaleString('en-US')}.`, 3600); UI.renderChip(store.profile); UI.renderHomeHints(store.profile); }
  } catch { /* offline: crews just stay as they were */ }
}
store.onChange(() => refreshProfile());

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
let tipI = Math.floor(Math.random() * UI.TIPS.length);
const showTip = () => { $('ld-tip').innerHTML = UI.TIPS[tipI++ % UI.TIPS.length]; };
showTip();
const tipTimer = setInterval(showTip, 4200);
const setLoad = (p, text) => { $('ld-bar').style.width = `${Math.round(p * 100)}%`; if (text) $('ld-status').textContent = text; };

let world;
try {
  world = new World($('stage'), { quality: initialGfx() });
} catch (err) {
  loadEl.innerHTML = '<div class="err">WebGL is not available in this browser.<br><small>' + UI.esc(err.message) + '</small></div>';
  throw err;
}
const audio = new Sound();
const hud = new Hud({ world });
const game = new Game({ world, hud, audio });
let mode = 'boot';
let session = null; // the match being played: { kind: 'quick'|'career'|'daily', ... }
let startingRightPlayer = 0;
let lockerSlot = 'paddle';
let deficit = { game: 0, max: 0 };
const netStatus = $('net-status');
const netStatusText = $('net-status-text');

// ---------------------------------------------------------------- kits
function myKit(number = '7') {
  const p = profile();
  // members who chose it wear the crew colours (look only; the gear in the bag still counts)
  const ck = p.crew?.wearKit ? p.crew.kit : null;
  const look = ck ? { ...p.look, top: ck.primary, shorts: ck.secondary } : p.look;
  const worn = equippedIds(p);
  return kitFromLook(look, { name: p.name, number, equipped: ck ? { ...worn, kit: null } : worn });
}
function dressPlayers({ rival = null, online = false, localSide = 'near' } = {}) {
  const me = myKit();
  const far = avoidClash(rival ? rivalKit(rival) : KITS.far, me);
  // online: every athlete wears the kit the server relayed for their slot (cosmetic only)
  if (online) game.setKits(kitsFromSlots(onlineClient.slots));
  else game.setKits({ near: me, far });
  // pose the new meshes now (offline only: online, posing waits for the next server tick)
  if (!online && !game.online) for (const a of game.activeAthletes()) a.updatePose(1 / 60, game.time, game.lookFor(a));
}

// ---------------------------------------------------------------- arenas
async function goToArena(id, light = null) {
  if (world.arena === id && world.arenaLight === (light || LOOKS[id].light)) return;
  const tr = $('travel');
  $('travel-name').textContent = ARENAS[id].name.toUpperCase();
  $('travel-bar').style.width = '0%';
  tr.classList.add('show');
  world.standLabel = id === 'stadium' ? (light === 'night' ? 'WORLD TOUR FINALS' : 'CENTER COURT STADIUM') : null;
  await world.loadArena(id, { light, onProgress: (p) => { $('travel-bar').style.width = `${p * 100}%`; } });
  tr.classList.remove('show');
  autoGfx.reset();
}

// ---------------------------------------------------------------- online
function onlineStatus(message) {
  if (mode === 'queue' || mode === 'online-ended') netStatusText.textContent = message;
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
  mode = 'online-ended';
  game.paused = true;
  $('net-code').hidden = true;
  netStatusText.textContent = ONLINE_ENDED[message] || message;
  $('btn-online-cancel').textContent = 'MAIN MENU';
  netStatus.classList.add('show');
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
    netStatusText.textContent = need > 2
      ? `${joined} of ${need} players in${names ? ` (${names.join(', ')})` : ''}. Share this code: friends choose Online → Play a Friend → Join. The match starts when everyone is in.`
      : 'Send this code to your friend. They choose Online → Play a Friend → Join. It expires after 10 minutes without a match.';
    $('net-code').textContent = code;
    $('net-code').hidden = false;
  },
  onMatched: ({ side, bestOf, phase, warmupSeconds, slots }) => {
    mode = 'online';
    session = null;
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
    netStatus.classList.remove('show');
    $('net-code').hidden = true;
    $('over').classList.remove('show');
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
    if (type === 'rematch-start') $('over').classList.remove('show');
    applyOnlineSlots(slots, onlineClient.side);
    onlineBanner(`${onlineTeam(slots, 'near')} vs ${onlineTeam(slots, 'far')} · ${onlineLength(bestOf)}`);
    $('btn-rematch').disabled = false;
    $('btn-menu').disabled = false;
  },
  onResult: () => {
    // the prediction normally shows the result already; make sure it is up
    if (!$('over').classList.contains('show') && game.match?.winner) hud.matchOver(game);
    $('btn-rematch').disabled = false;
    $('btn-rematch').hidden = false;
    $('btn-rematch').textContent = 'REQUEST REMATCH';
    $('btn-menu').disabled = false;
    $('btn-menu').textContent = 'NO REMATCH';
    $('over-rewards').innerHTML = '';
    $('btn-next').hidden = true;
  },
  onEnded: onlineEnded,
});
game.sendOnlineInput = (message) => onlineClient.localInput(message);

const unlockAudio = () => {
  audio.init();
  audio.voice = settings.voice;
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
  if (mode === 'queue' || mode === 'online' || mode === 'online-ended') onlineClient.leave();
}

// ---------------------------------------------------------------- tutorial
let tutorial = null;
// The Academy's coach (her portrait is in tutorial.js).
const COACH = {
  name: 'Coach Rae', from: 'Oak Hollow Academy', style: null, level: 'easy',
  look: { skin: 3, hair: 'ponytail', hairColor: '#2a1c14', top: '#d9f23a', shorts: '#123526', shoes: '#f4f4f0', paddle: '#e2432a', headwear: 'cap', build: 'athletic' },
};

async function startTutorial() {
  await startMatch({
    kind: 'tutorial', arena: 'park', difficulty: 'easy', bestOf: 1, doubles: false, practice: true,
    eventName: 'Academy', roundName: null, rival: COACH, gearOn: false,
  });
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
      startAttract('home');
      if (how === 'done') UI.toast('Tutorial complete. Your first event is waiting in <b>Career</b>.', 3600);
    },
  });
}

function startAttract(page = 'home') {
  // leaving mid-tutorial counts as skipping it (it won't start on its own again)
  if (tutorial && !tutorial.done) { const t = tutorial; tutorial = null; t.onExit = null; t.exit('skipped'); const p = profile(); p.seen = p.seen || {}; p.seen.tutorial ||= 'skipped'; store.save(); }
  leaveOnline();
  mode = 'menu';
  session = null;
  $('online-banner').classList.remove('show');
  netStatus.classList.remove('show');
  $('btn-online-cancel').textContent = 'CANCEL';
  $('btn-menu').textContent = 'MAIN MENU';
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
  $('over').classList.remove('show');
  showMenuPage(page);
}

// Everything a match needs, from the career, the daily challenge or quick play.
// Career, league and national matches cost energy (career-life.js). Quick matches, daily and practice are free.
function payEnergy(cfg) {
  if (!['career', 'league', 'national'].includes(cfg.kind)) { cfg.startEnergy = 1; return true; }
  const g = Life.spendEnergy(profile(), cfg.kind);
  if (!g.ok) { UI.toast(UI.esc(g.message), 4200); return false; }
  cfg.startEnergy = g.start;
  commit();
  return true;
}

async function startMatch(cfg = session) {
  if (!cfg) return;
  if (!payEnergy(cfg)) return;
  document.activeElement?.blur?.();
  leaveOnline();
  unlockAudio();
  session = cfg;
  mode = 'loading';
  $('toast').classList.remove('show');
  world.debugCam = null;
  await goToArena(cfg.arena, cfg.light || null);
  audio.setQuiet(false);
  mode = 'play';
  hud.attract = false;
  hud.hideTransient();
  const p = profile();
  hud.plates = { near: p.name, far: cfg.rival ? cfg.rival.name.toUpperCase() : 'OPPONENTS', farTag: cfg.farTag, event: cfg.eventName.toUpperCase() };
  world.names = { near: p.name, far: cfg.rival ? cfg.rival.name.split(' ').pop().toUpperCase() : 'OPPONENTS' };
  document.querySelector('#wipe i').dataset.label = cfg.eventName.toUpperCase();
  game.autoplay = false;
  game.assist = settings.assist;
  game.autoReplay = settings.replays;
  // on touch screens the AI moves you; a tap on your half sets where you wait
  game.controls = { movement: isTouchDevice() ? 'hybrid' : settings.movement, timing: 'manual', window: settings.window, safe: settings.safe };
  world.setViewSide('near');
  $('help-move').textContent = settings.movement === 'auto' ? 'Your player moves on their own'
    : settings.movement === 'hybrid' ? 'WASD: where you wait · arrows: aim' : 'WASD: run · arrows: aim';
  setHelpMode(false);
  const gearOn = cfg.gearOn !== false;
  game.newMatch({
    difficulty: cfg.difficulty, bestOf: cfg.bestOf, doubles: !!cfg.doubles,
    stackingEnabled: !!cfg.doubles && presetOf() === 'pro',
    stackSides: { near: settings.stackSide, far: 'right' },
    startingRightPlayer: cfg.startingRightPlayer || 0,
    names: { near: 'You', far: cfg.rival ? cfg.rival.name.replace(/".*?"\s*/, '').split(' ').pop() : 'Opponents' },
    diffProfile: cfg.rival ? rivalProfile(cfg.difficulty, cfg.rival.style) : null,
    gear: gearOn ? gearEffects(profileGear(p)) : null,
    fuel: gearOn ? p.bag : null,
    practice: !!cfg.practice,
    startEnergy: cfg.startEnergy ?? 1,
  });
  dressPlayers({ rival: cfg.rival });
  deficit = { game: 1, max: 0 };
  world.setCameraMode('broadcast');
  body.classList.remove('menu-open', 'paused', 'show-help');
  $('over').classList.remove('show');
  $('btn-rematch').disabled = false;
  $('btn-rematch').textContent = cfg.kind === 'career' ? 'REPLAY' : 'REMATCH';
  $('btn-rematch').hidden = cfg.kind === 'career' || cfg.kind === 'daily';
  $('btn-next').hidden = true;
  $('btn-menu').textContent = 'MAIN MENU';
  $('over-rewards').innerHTML = '';
  showVersus(cfg);
}

function showVersus(cfg) {
  const p = profile();
  $('vs-you').textContent = p.name;
  $('vs-you-sub').textContent = `Level ${p.level} · ${titleFor(p.level)}`;
  $('vs-them').textContent = cfg.rival ? cfg.rival.name.toUpperCase() : cfg.doubles ? 'OPPONENTS' : `${DIFFICULTY[cfg.difficulty].name.toUpperCase()} OPPONENT`;
  $('vs-them-sub').textContent = cfg.rival ? [cfg.rival.from, cfg.farTag, cfg.rival.style && STYLES[cfg.rival.style]?.name.toUpperCase()].filter(Boolean).join(' · ') : cfg.doubles ? 'Doubles' : 'Quick match';
  $('vs-event').textContent = cfg.eventName.toUpperCase();
  $('vs-round').textContent = cfg.roundName ? cfg.roundName.toUpperCase() : ARENAS[cfg.arena].name.toUpperCase();
  const v = $('versus');
  v.classList.remove('show');
  void v.offsetWidth;
  v.classList.add('show');
}

// Quick matches are against a named tour player at the level you picked (never a generic "rival").
function quickOpponent(level) {
  const pool = Object.values(RIVALS).filter((r) => r.level === level);
  const list = pool.length ? pool : Object.values(RIVALS);
  return list[Math.floor(Math.random() * list.length)];
}

function quickConfig() {
  const doubles = settings.gameMode === 'doubles';
  return {
    kind: 'quick', arena: settings.arena, difficulty: settings.difficulty, bestOf: settings.bestOf,
    doubles, startingRightPlayer, eventName: 'Quick match', roundName: null,
    rival: doubles ? null : quickOpponent(settings.difficulty),
  };
}

function careerConfig() {
  const p = profile();
  const cm = currentMatch(p);
  if (!cm) return null;
  return {
    kind: 'career', arena: cm.ev.arena, light: cm.ev.night ? 'night' : null, difficulty: cm.rival.level, bestOf: cm.bestOf,
    rival: cm.rival, rivalId: cm.rivalId, farTag: cm.rival.level.toUpperCase(), styleName: cm.rival.style,
    eventName: cm.ev.name, roundName: cm.roundName, evId: cm.ev.id,
  };
}

function leagueConfig() {
  const p = profile();
  const fx = Life.nextFixture(p);
  if (!fx) return null;
  const club = Life.CLUBS[Life.life(p).club.id];
  return {
    kind: 'league', arena: ['park', 'club', 'harbor', 'beach'][fx.round % 4], difficulty: fx.rival.level, bestOf: 1, rival: fx.rival, rivalId: fx.rivalId,
    farTag: fx.rival.level.toUpperCase(), eventName: Life.LEAGUES[club.league].name, roundName: `Round ${fx.round + 1} · ${fx.oppClub.name}`,
  };
}

function nationalConfig() {
  const p = profile();
  const t = Life.nextTie(p);
  if (!t) return null;
  return {
    kind: 'national', arena: 'stadium', light: 'night', difficulty: t.rival.level, bestOf: 1, rival: t.rival, rivalId: t.rivalId,
    farTag: t.country.toUpperCase(), eventName: `${t.nation} v ${t.country}`, roundName: `Nations Cup · tie ${t.tie + 1}`,
  };
}

function dailyConfig() {
  const dc = dailyChallenge();
  const p = profile();
  if (p.daily.day !== dc.day) { p.daily.day = dc.day; p.daily.done = false; store.save(); }
  const lvl = dc.modifier.id === 'short' ? { easy: 'medium', medium: 'hard', hard: 'pro', pro: 'pro' }[dc.rival.level] : dc.rival.level;
  return {
    kind: 'daily', arena: dc.arena, difficulty: lvl, bestOf: 1, rival: dc.rival, farTag: lvl.toUpperCase(),
    eventName: 'Daily challenge', roundName: dc.modifier.name, gearOn: dc.modifier.id !== 'gearless',
  };
}

// kind: 'quick' (matchmade), 'host' (create a private room) or 'code' (join a friend's room)
function startOnline(kind, { format = 'singles', code = null } = {}) {
  unlockAudio();
  // Enter means "ready" in the warm-up: it must not re-click the menu button that started this
  document.activeElement?.blur?.();
  mode = 'queue';
  const p = profile();
  onlineClient.setProfile({ name: p.name, kit: myKit() });
  netStatusText.textContent = kind === 'host' ? 'Creating a private room…' : kind === 'code' ? 'Joining your friend\u2019s room…' : 'Connecting to the match service…';
  $('net-code').hidden = true;
  $('btn-online-cancel').textContent = 'CANCEL';
  netStatus.classList.add('show');
  const options = { format, bestOf: settings.onlineBestOf === 3 ? 3 : 1, stackSide: settings.stackSide };
  if (kind === 'host') onlineClient.host(options);
  else if (kind === 'code') onlineClient.joinCode(code, options);
  else onlineClient.queue(options);
}

function joinFriendCode() {
  const code = $('friend-code').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) { $('friend-msg').textContent = 'Room codes are 5 letters and numbers.'; $('friend-code').focus(); return; }
  $('friend-msg').textContent = '';
  startOnline('code', { code });
}

function setPaused(p) {
  if (mode !== 'play' || game.state === 'over') return;
  game.paused = p;
  body.classList.toggle('paused', p);
  if (p && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

// ---------------------------------------------------------------- end of match
// food and first aid come out of the bag the moment they're used
game.onFuel = (id) => {
  const bag = profile().bag;
  bag[id] = Math.max(0, (bag[id] || 0) - 1);
  store.save();
};

game.onMatchOver = (g) => {
  if (mode !== 'play' || !session || g.online) return;
  const p = profile();
  const m = g.match, s = g.stats;
  const before = { level: p.level, xp: p.xp };
  const score = m.history.reduce((acc, x) => ({ for: acc.for + x.near, against: acc.against + x.far }), { for: 0, against: 0 });
  const result = {
    won: m.winner === 'near', mode: session.kind, difficulty: session.difficulty, doubles: !!session.doubles,
    score, games: m.history, target: m.target, maxDeficit: deficit.max,
    stats: { aces: s.near.aces, winners: s.near.winners, fastestMph: s.near.fastest * 2.237, longest: s.longest },
    xpBonus: p.crew?.xpUntil > Date.now() ? 0.2 : 0,
    rivalId: session.rivalId || null,
  };
  // the crew practice court pays a little XP once a day
  if (session.kind === 'crew-practice' && p.crew.practiceDay !== dayKey()) { result.practiceXp = (p.crew.court || 0) * 60; p.crew.practiceDay = dayKey(); }
  const rw = applyResult(p, result);
  commit();
  UI.renderRewards(p, rw, before);
  const next = session.kind === 'career' ? careerConfig() : null;
  $('btn-next').hidden = !next;
  if (next) $('btn-next').textContent = `NEXT: ${next.roundName.toUpperCase()}`;
  $('btn-rematch').hidden = session.kind !== 'quick';
  $('btn-menu').textContent = session.kind === 'career' ? 'WORLD TOUR' : ['league', 'national'].includes(session.kind) ? 'CAREER OFFICE' : 'MAIN MENU';
};

// ---------------------------------------------------------------- menus
function showMenuPage(page) {
  if (page !== 'create' && world.debugCam?.creator) world.debugCam = null;
  body.classList.toggle('creator', page === 'create');
  document.querySelectorAll('[data-menu-page]').forEach((screen) => { screen.hidden = screen.dataset.menuPage !== page; });
  renderPage(page);
  if (mode !== 'menu' || !body.classList.contains('menu-open')) return;
  const active = document.querySelector(`[data-menu-page="${page}"]`);
  active?.querySelector('.menu-action:not(:disabled), .menu-choice:not(:disabled), .menu-primary:not(:disabled), .ev-card:not(:disabled), button:not(:disabled):not(.back)')?.focus({ preventScroll: true });
}

function renderPage(page) {
  const p = profile();
  if (page === 'home') { UI.renderHomeHints(p); syncCrew(); }
  else if (page === 'career') UI.renderTour(p, (ev) => { currentEvent = ev; showMenuPage('event'); });
  else if (page === 'event' && currentEvent) {
    UI.renderEvent(p, currentEvent, {
      onEnter: () => {
        const ev = currentEvent, fee = Life.entryFee(ev);
        const g = Life.canPlay(p, 'career');
        if (!g.ok) { UI.toast(UI.esc(g.message), 4200); return; }
        const paid = Life.spend(p, fee, `${ev.name} entry fee`);
        if (!paid.ok) { UI.toast(UI.esc(paid.message), 4200); return; }
        startEvent(p, ev.id); commit(); startMatch(careerConfig());
      },
      onPlay: () => startMatch(careerConfig()),
      onAbandon: () => {
        const rec = p.career.events[currentEvent.id] || (p.career.events[currentEvent.id] = { best: -1, won: false, plays: 0 });
        rec.plays++;
        p.career.current = null;
        commit();
        showMenuPage('event');
      },
    });
  } else if (page === 'setup') renderSetup();
  else if (page === 'daily') UI.renderDaily(p, () => startMatch(dailyConfig()));
  else if (page === 'locker') UI.renderLocker(p, lockerSlot, (slot, id) => { p.equipped[slot] = id; commit(); dressPlayers(); renderPage('locker'); });
  else if (page === 'shop') {
    UI.renderShop(p, buyItem, (id) => offerArena(id, () => renderPage('shop')));
    UI.renderFuelShop(p, (id) => {
      const f = FUEL[id];
      if (p.coins < f.price) return;
      p.coins -= f.price;
      p.bag[id] = (p.bag[id] || 0) + 1;
      commit();
      UI.toast(`${f.name} added to your bag.`);
      renderPage('shop');
    });
  }
  else if (page === 'trophies') UI.renderTrophies(p);
  else if (page === 'create') openCreator();
  else if (page === 'life') lifeScreen.open();
  else if (page === 'crew') crewScreen.open();
  else if (page === 'friends') friendsScreen.open();
}
let currentEvent = null;

function renderSetup() {
  if (!profile().arenas.includes(settings.arena)) settings.arena = 'park';
  const pick = (id) => { settings.arena = id; save(); renderSetup(); };
  UI.renderArenas(profile(), settings.arena, (id) => (profile().arenas.includes(id) ? pick(id) : offerArena(id, () => pick(id))));
  syncMenu();
}

// Locked arena: confirm and buy it if the player can afford it.
function offerArena(id, then) {
  const p = profile();
  const price = arenaPrice(id);
  const name = UI.esc(ARENAS[id].name);
  if (p.coins < price) {
    UI.toast(`<b>${name}</b> costs ${UI.COIN}${price.toLocaleString('en-US')}. You need ${UI.COIN}${(price - p.coins).toLocaleString('en-US')} more, or win the career event held there.`, 3600);
    return;
  }
  UI.confirmBox({
    title: 'Unlock venue',
    html: `Buy <b>${name}</b> for <b class="c">${UI.COIN}${price.toLocaleString('en-US')}</b>?<br><small>You have ${UI.COIN}${p.coins.toLocaleString('en-US')}. It stays unlocked for quick matches.</small>`,
    ok: `BUY FOR ${price.toLocaleString('en-US')} COINS`,
    onOk: () => {
      const r = buyArena(p, id);
      if (!r.ok) return;
      commit();
      const ach = r.achievements.map((a) => ` · 🏅 <b>${UI.esc(a.name)}</b>`).join('');
      UI.toast(`<b>${name}</b> unlocked${ach}`, 3200);
      then?.();
    },
  });
}

function refreshProfile() {
  UI.renderChip(profile());
  UI.renderHomeHints(profile());
}

function buyItem(i, g) {
  const p = profile();
  const price = PRICE[g.rarity];
  if (p.coins < price || p.shop.bought.includes(i)) return;
  p.coins -= price;
  p.shop.bought.push(i);
  grantItem(p, g.id);
  checkCollection(p);
  commit();
  dressPlayers();
  UI.toast(`Bought <b>${UI.esc(g.name)}</b>. Find it in your Locker.`);
  renderPage('shop');
}

$('btn-buy-box').addEventListener('click', () => {
  const p = profile();
  if (p.coins < BOX_PRICE) return;
  p.coins -= BOX_PRICE;
  const g = rollItem(Math.random, 'common', 0.15, p.inventory.map((x) => x.id));
  grantItem(p, g.id);
  p.stats.boxes = (p.stats.boxes || 0) + 1;
  checkCollection(p);
  commit();
  dressPlayers();
  UI.toast(`<span style="color:${RARITY[g.rarity].color};font-weight:900">${RARITY[g.rarity].name.toUpperCase()}</span> · <b>${UI.esc(g.name)}</b>`, 3600);
  renderPage('shop');
});

// character creator: the 3D player on the right is the live preview
let creatorFirstRun = false;
function openCreator() {
  const p = profile();
  $('create-title').textContent = p.created ? 'Edit your look' : 'Create your player';
  $('btn-create-done').textContent = p.created ? 'SAVE LOOK' : 'TAKE THE COURT';
  UI.renderCreator(p, () => dressPlayers());
  const a = game.near;
  world.debugCam = {
    creator: true,
    pos: { x: a.pos.x - 1.0, y: 1.4, z: a.pos.z - 4.6 },
    look: { x: a.pos.x + 0.95, y: 0.92, z: a.pos.z },
    fov: 32,
  };
  setTimeout(() => $('cr-name').focus({ preventScroll: true }), 50);
}
$('cr-name').addEventListener('input', (e) => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').slice(0, 12);
  if (e.target.value !== v) e.target.value = v;
  profile().name = v.trim() || 'PLAYER';
  UI.renderChip(profile());
});
$('cr-glasses').addEventListener('change', (e) => { profile().look.glasses = e.target.checked; dressPlayers(); });
$('btn-create-done').addEventListener('click', () => {
  const p = profile();
  const name = $('cr-name').value.trim() || 'PLAYER';
  p.name = name;
  const first = !p.created;
  p.created = true;
  if (first) {
    // a starter set so the locker isn't empty
    for (const id of ['pd-driftwood', 'sh-runner', 'kt-polo']) grantItem(p, id);
    p.equipped.kit = null; // keep the colours just chosen
  }
  commit();
  dressPlayers();
  world.debugCam = null;
  showMenuPage('home');
  // first time only: straight into the (skippable) tutorial
  if (first && !p.seen?.tutorial) { startTutorial(); return; }
  if (first) UI.toast(`Welcome to the tour, <b>${UI.esc(name)}</b>. Your first event is waiting in <b>Career</b>.`, 4200);
});
$('btn-tutorial')?.addEventListener('click', () => startTutorial());

const clips = new ClipMaker({
  world, game,
  onSaved: () => { body.classList.remove('recording'); UI.toast('Clip saved. Share it anywhere: it\u2019s a vertical video, ready for stories.', 3600); },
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
    if (mode === 'menu') {
      const active = document.querySelector('[data-menu-page]:not([hidden])');
      const focused = document.activeElement;
      if (focused instanceof HTMLButtonElement && active?.contains(focused)) focused.click();
      return;
    }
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
    if ($('confirm')?.classList.contains('show')) return $('confirm');
    if (netStatus.classList.contains('show')) return netStatus;
    if (body.classList.contains('paused')) return $('pause');
    if ($('over').classList.contains('show')) return $('over');
    if (mode === 'menu' && body.classList.contains('menu-open')) return document.querySelector('[data-menu-page]:not([hidden])');
    return null;
  },
  back: (scope) => {
    if (scope === $('confirm')) $('confirm-cancel').click();
    else if (scope === netStatus) $('btn-online-cancel').click();
    else if (scope === $('pause')) setPaused(false);
    else scope.querySelector('[data-menu-back], #btn-setup-back, #btn-online-partner-back')?.click();
  },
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

function syncMenu() {
  const toggle = (sel, fn) => document.querySelectorAll(sel).forEach((b) => {
    const on = fn(b);
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  toggle('[data-diff]', (b) => b.dataset.diff === settings.difficulty);
  toggle('[data-format]', (b) => Number(b.dataset.format) === settings.bestOf);
  toggle('[data-qformat]', (b) => b.dataset.qformat === settings.gameMode);
  toggle('[data-stack-side]', (b) => b.dataset.stackSide === settings.stackSide);
  toggle('[data-olen]', (b) => Number(b.dataset.olen) === settings.onlineBestOf);
  toggle('[data-ofmt]', (b) => b.dataset.ofmt === settings.onlineFormat);
  toggle('[data-gfx]', (b) => b.dataset.gfx === settings.gfx);
  toggle('[data-ball]', (b) => b.dataset.ball === settings.ballColor);
  toggle('[data-palette]', (b) => b.dataset.palette === settings.palette);
  $('opt-hilines').checked = settings.hiLines;
  $('diff-desc').textContent = DIFF_TEXT[settings.difficulty];
  $('gfx-desc').textContent = GFX_TEXT[settings.gfx] + (settings.gfx === 'auto' ? ` Currently: ${world.qualityName}.` : '');
  $('opt-voice').checked = settings.voice;
  $('opt-assist').checked = settings.assist;
  $('opt-replays').checked = settings.replays;
  $('opt-fps').checked = settings.fps;
  const preset = presetOf();
  $('local-stack-settings').hidden = preset !== 'pro';
  toggle('[data-preset]', (b) => b.dataset.preset === preset);
  $('ctl-desc').textContent = PRESET_TEXT[preset] || 'Custom mix of the three settings below.';
  toggle('[data-ctl]', (b) => String(settings[b.dataset.ctl]) === b.dataset.v);
}
const on = (sel, fn) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
on('[data-preset]', (b) => { Object.assign(settings, PRESETS[b.dataset.preset]); save(); syncMenu(); });
on('[data-ctl]', (b) => { settings[b.dataset.ctl] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; save(); syncMenu(); });
on('[data-diff]', (b) => { settings.difficulty = b.dataset.diff; save(); syncMenu(); });
on('[data-format]', (b) => { settings.bestOf = Number(b.dataset.format); save(); syncMenu(); });
on('[data-qformat]', (b) => { settings.gameMode = b.dataset.qformat; save(); syncMenu(); });
on('[data-gfx]', (b) => {
  settings.gfx = b.dataset.gfx;
  if (settings.gfx !== 'auto') world.setQuality(settings.gfx);
  else { settings.gfxAuto = null; autoGfx.reset(true); }
  save(); syncMenu();
});
on('[data-ball]', (b) => { settings.ballColor = b.dataset.ball; save(); applyLooks(); syncMenu(); });
on('[data-palette]', (b) => { settings.palette = b.dataset.palette; save(); applyLooks(); syncMenu(); });
$('opt-hilines').addEventListener('change', (e) => { settings.hiLines = e.target.checked; save(); applyLooks(); });
on('[data-starting-player]', (b) => { startingRightPlayer = Number(b.dataset.startingPlayer); startMatch(quickConfig()); });
on('[data-stack-side]', (b) => { settings.stackSide = b.dataset.stackSide; save(); syncMenu(); });
on('[data-menu-back]', (b) => showMenuPage(b.dataset.menuBack));
on('[data-play-path]', (b) => showMenuPage(b.dataset.playPath));
on('#locker-tabs button', (b) => { lockerSlot = b.dataset.slot; renderPage('locker'); });
$('opt-voice').addEventListener('change', (e) => { settings.voice = e.target.checked; audio.voice = settings.voice; save(); });
$('opt-assist').addEventListener('change', (e) => { settings.assist = e.target.checked; save(); });
$('opt-replays').addEventListener('change', (e) => { settings.replays = e.target.checked; game.autoReplay = settings.replays; save(); });
$('opt-fps').addEventListener('change', (e) => { settings.fps = e.target.checked; $('fps').hidden = !settings.fps; save(); });
$('btn-career').addEventListener('click', () => showMenuPage('career'));
$('btn-play').addEventListener('click', () => showMenuPage('setup'));
$('btn-daily').addEventListener('click', () => showMenuPage('daily'));
$('btn-locker').addEventListener('click', () => showMenuPage('locker'));
$('btn-shop').addEventListener('click', () => showMenuPage('shop'));
$('btn-trophies').addEventListener('click', () => showMenuPage('trophies'));
$('btn-crew').addEventListener('click', () => showMenuPage('crew'));
$('btn-life').addEventListener('click', () => showMenuPage('life'));
$('btn-friends').addEventListener('click', () => showMenuPage('friends'));
$('btn-edit-look').addEventListener('click', () => showMenuPage('create'));
$('profile-chip').addEventListener('click', () => { if (mode === 'menu') showMenuPage('trophies'); });
$('btn-quick-go').addEventListener('click', () => {
  if (settings.gameMode === 'doubles') showMenuPage('doubles-start');
  else { startingRightPlayer = 0; startMatch(quickConfig()); }
});
$('btn-menu-settings').addEventListener('click', () => showMenuPage('settings'));
$('btn-menu-help').addEventListener('click', () => showMenuPage('help'));
$('btn-setup-back').addEventListener('click', () => showMenuPage('home'));
$('btn-online').addEventListener('click', () => startOnline('quick', { format: 'singles' }));
$('btn-online-partner').addEventListener('click', () => showMenuPage('online-partner'));
$('btn-online-partner-back').addEventListener('click', () => showMenuPage('online'));
$('btn-find-online-partner').addEventListener('click', () => startOnline('quick', { format: 'partner' }));
$('btn-create-room').addEventListener('click', () => startOnline('host', { format: ['partner', 'team', 'full'].includes(settings.onlineFormat) ? settings.onlineFormat : 'singles' }));
$('btn-friend-join').addEventListener('click', joinFriendCode);
$('friend-code').addEventListener('input', (e) => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (e.target.value !== v) e.target.value = v;
});
on('[data-olen]', (b) => { settings.onlineBestOf = Number(b.dataset.olen); save(); syncMenu(); });
on('[data-ofmt]', (b) => { settings.onlineFormat = b.dataset.ofmt; save(); syncMenu(); });
$('btn-online-cancel').addEventListener('click', () => startAttract());
$('btn-resume').addEventListener('click', () => setPaused(false));
$('btn-restart').addEventListener('click', () => startMatch(session));
$('btn-quit').addEventListener('click', () => startAttract());
$('btn-next').addEventListener('click', () => { const c = careerConfig(); if (c) startMatch(c); });
$('btn-rematch').addEventListener('click', () => {
  if (mode === 'online') {
    $('btn-rematch').disabled = true;
    $('btn-rematch').textContent = 'WAITING…';
    onlineClient.voteRematch(true);
  } else startMatch(session);
});
$('btn-menu').addEventListener('click', () => {
  if (mode === 'online') {
    $('btn-menu').disabled = true;
    $('btn-menu').textContent = 'DECLINING…';
    onlineClient.voteRematch(false);
    return;
  }
  const back = session?.kind === 'career' ? 'career' : ['league', 'national'].includes(session?.kind) ? 'life' : 'home';
  startAttract(back);
});
$('btn-mute').addEventListener('click', actions.mute);
$('btn-clip').addEventListener('click', (e) => { e.stopPropagation(); actions.clip(); });

// save data
$('btn-export').addEventListener('click', async () => {
  const code = store.exportCode();
  const ta = $('save-code');
  ta.hidden = false;
  ta.value = code;
  ta.select();
  try { await navigator.clipboard.writeText(code); $('save-msg').textContent = 'Backup code copied. Keep it somewhere safe.'; } catch { $('save-msg').textContent = 'Select the code above and copy it.'; }
});
$('btn-import').addEventListener('click', () => {
  const ta = $('save-code');
  if (ta.hidden || !ta.value.trim()) { ta.hidden = false; ta.value = ''; ta.focus(); $('save-msg').textContent = 'Paste your backup code above, then press Restore again.'; return; }
  try {
    store.importCode(ta.value);
    refreshProfile();
    dressPlayers();
    $('save-msg').textContent = `Restored ${profile().name}, level ${profile().level}.`;
  } catch (e) { $('save-msg').textContent = e.message; }
});
$('btn-reset').addEventListener('click', () => {
  const b = $('btn-reset');
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'CLICK AGAIN TO ERASE EVERYTHING'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'RESET PROGRESS'; }, 4000); return; }
  store.reset();
  refreshProfile();
  dressPlayers();
  b.dataset.armed = '';
  b.textContent = 'RESET PROGRESS';
  showMenuPage('create');
});

window.addEventListener('keydown', (event) => {
  if (mode !== 'menu' || !body.classList.contains('menu-open') || !loadEl.classList.contains('done')) return;
  if ($('confirm').classList.contains('show')) return; // the dialog handles its own keys
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
    if (event.key === 'Escape') event.target.blur();
    else if (event.key === 'Enter' && event.target.id === 'friend-code') joinFriendCode();
    event.stopImmediatePropagation();
    return;
  }
  const active = document.querySelector('[data-menu-page]:not([hidden])');
  const buttons = [...(active?.querySelectorAll('button:not(:disabled)') || [])];
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    active?.querySelector('[data-menu-back], #btn-setup-back, #btn-online-partner-back')?.click();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(current + step + buttons.length) % buttons.length].focus();
  } else if (event.key === 'Enter' && document.activeElement instanceof HTMLButtonElement && active?.contains(document.activeElement)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    document.activeElement.click();
  }
}, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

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
    if (!$('menu-settings').hidden) syncMenu();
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
  if (mode === 'online') onlineClient.pump(dt);
  else if (hitStop > 0 && mode === 'play') hitStop -= frameT;
  else if (mode !== 'boot') game.update(mode === 'play' ? dt * game.timeScale : dt);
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
  if (world.venue) {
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

async function boot() {
  $('fps').hidden = !settings.fps;
  setLoad(0.05, 'Building the court…');
  const startArena = profile().arenas.includes(settings.arena) ? settings.arena : 'park';
  await world.loadArena(startArena, {
    onProgress: (p) => setLoad(0.05 + p * 0.9, p < 0.4 ? 'Laying down the court…' : p < 0.8 ? 'Putting up the net and fences…' : 'Warming up the players…'),
  });
  refreshProfile();
  syncMenu();
  startAttract(profile().created ? 'home' : 'create');
  setLoad(1, 'Ready');
  clearInterval(tipTimer);
  gateUntil = performance.now() + 700;
  loadEl.classList.add('done');
  showMenuPage(profile().created ? 'home' : 'create');
  $('ld-start').hidden = false; // "ready" marker for scripted checks
}
boot().catch((err) => {
  console.error(err);
  $('ld-status').textContent = 'Something went wrong while loading: ' + err.message;
});

// handy for debugging from the console
window.__pb = { startTutorial, get tutorial() { return tutorial; }, game, world, audio, hud, settings, store, onlineClient, startMatch, startAttract, showMenuPage, quickConfig, careerConfig, dailyConfig };
Object.assign(window.__pb, { autoGfx, menuPad, applyLooks, clips });

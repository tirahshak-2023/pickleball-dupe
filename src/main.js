import { World } from './world.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { OnlineClient } from './online-client.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const STORE = 'pickleball3d.settings';

const settings = { difficulty: 'medium', bestOf: 1, gameMode: 'singles', stackSide: 'right', voice: true, assist: true, replays: true, movement: 'hybrid', timing: 'auto', safe: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* private mode */ }
settings.stackSide = settings.stackSide === 'left' ? 'left' : 'right';
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ } };

const PRESETS = {
  casual: { movement: 'auto', timing: 'auto', safe: true },
  standard: { movement: 'hybrid', timing: 'auto', safe: true },
  pro: { movement: 'manual', timing: 'manual', safe: false },
};
const PRESET_TEXT = {
  casual: 'Your player runs and swings on their own. You aim and pick the shot.',
  standard: 'Same, but WASD (or the left stick) lets you choose where to wait between shots: stay back or move up to the kitchen.',
  pro: 'You run with WASD, time every swing by releasing the button, and shots can hit the net or sail long. All yours.',
};
const presetOf = () => Object.keys(PRESETS).find((k) => Object.entries(PRESETS[k]).every(([a, v]) => settings[a] === v)) || 'custom';

const DIFF_TEXT = {
  easy: 'Slow to react, sprays the ball, misreads lines. Good for learning the controls.',
  medium: 'Solid club player. Keeps the ball in play and will punish loose shots.',
  hard: 'Tournament level. Quick hands, accurate drops and real put-aways.',
  pro: 'Elite reflexes and placement. You will need patience and precision.',
};

let world;
try {
  world = new World($('stage'));
} catch (err) {
  $('loading').innerHTML = '<div class="err">WebGL is not available in this browser.<br><small>' + err.message + '</small></div>';
  throw err;
}
const audio = new Sound();
const hud = new Hud({ world });
const game = new Game({ world, hud, audio });
let mode = 'menu';
let partnerSetupReturn = 'online';
let startingRightPlayer = 0;
const netStatus = $('net-status');
const netStatusText = $('net-status-text');

function onlineStatus(message) {
  if (mode === 'queue' || mode === 'online-ended') netStatusText.textContent = message;
  else if (mode === 'online') $('online-banner').textContent = message;
}

function setHelpMode(online) {
  $('help-aim').innerHTML = online ? '<kbd>arrows</kbd> aim · <kbd>mouse</kbd> point'
    : '<kbd>mouse</kbd> aim';
  $('help-shot').innerHTML = online
    ? '<kbd>Space</kbd> drive <kbd>J</kbd> drive <kbd>K</kbd> slice <kbd>L</kbd> lob <kbd>I</kbd> flat'
    : '<kbd>left</kbd> drive <kbd>right</kbd> slice <kbd>middle</kbd> lob';
  $('help-hold').innerHTML = online ? '<kbd>hold</kbd> charge · <kbd>release</kbd> hit' : '<kbd>hold</kbd> more power';
  $('help-pause').hidden = online;
}

function onlineEnded(message) {
  mode = 'online-ended';
  game.paused = true;
  const reason = {
    'sync-error': 'Match voided because the game simulations did not match.',
    'disconnect-timeout': 'Match voided after the connection was lost for too long.',
    'opponent-left': 'Your opponent left the match.',
    'rematch-declined': 'Your opponent declined the rematch.',
  }[message] || message;
  netStatusText.textContent = reason;
  $('btn-online-cancel').textContent = 'MAIN MENU';
  netStatus.classList.add('show');
}

const onlineClient = new OnlineClient({
  game,
  onStatus: onlineStatus,
  onMatched: ({ side, format, phase, warmupSeconds }) => {
    mode = 'online';
    hud.attract = false;
    hud.hideTransient();
    hud.matchStart(game);
    audio.setQuiet(false);
    world.setCameraMode('broadcast');
    world.setViewSide(side);
    $('help-move').textContent = 'WASD: run · arrows: aim';
    setHelpMode(true);
    body.classList.remove('menu-open', 'paused');
    netStatus.classList.remove('show');
    $('online-banner').textContent = phase === 'warmup'
      ? `PRACTICE WARM-UP · ${warmupSeconds}s`
      : format === 'partner' ? 'ONLINE PARTNER MATCH · FIRST TO 11' : 'ONLINE SINGLES · FIRST TO 11';
    $('online-banner').classList.add('show');
  },
  onResult: () => {
    $('btn-rematch').disabled = false;
    $('btn-rematch').textContent = 'REQUEST REMATCH';
    $('btn-menu').textContent = 'NO REMATCH';
  },
  onEnded: onlineEnded,
});
game.sendOnlineInput = (message) => onlineClient.send(message);

const unlockAudio = () => {
  audio.init();
  audio.voice = settings.voice;
};

// ---------------------------------------------------------------- flow
function startAttract() {
  if (mode === 'queue' || mode === 'online' || mode === 'online-ended') onlineClient.leave();
  mode = 'menu';
  $('online-banner').classList.remove('show');
  netStatus.classList.remove('show');
  $('btn-online-cancel').textContent = 'CANCEL';
  $('btn-menu').textContent = 'MAIN MENU';
  $('help-move').textContent = 'Your player moves on their own';
  setHelpMode(false);
  hud.attract = true;
  hud.hideTransient();
  audio.setQuiet(true);
  game.autoplay = true;
  game.assist = false;
  game.newMatch({ difficulty: 'pro', bestOf: 1 });
  game.paused = true;
  world.setCameraMode('menu');
  body.classList.add('menu-open');
  showMenuPage('home');
  body.classList.remove('paused', 'replaying');
  $('over').classList.remove('show');
}

function startMatch() {
  if (mode === 'queue' || mode === 'online' || mode === 'online-ended') onlineClient.leave();
  unlockAudio();
  audio.setQuiet(false);
  mode = 'play';
  hud.attract = false;
  hud.hideTransient();
  game.autoplay = false;
  game.assist = settings.assist;
  game.autoReplay = settings.replays;
  game.controls = { movement: settings.movement, timing: settings.timing, safe: settings.safe };
  world.setViewSide('near');
  $('help-move').textContent = settings.movement === 'auto' ? 'Your player moves on their own'
    : settings.movement === 'hybrid' ? 'WASD: where you wait · arrows: aim' : 'WASD: run · arrows: aim';
  setHelpMode(false);
  game.newMatch({
    difficulty: settings.difficulty, bestOf: settings.bestOf, doubles: settings.gameMode === 'doubles',
    stackingEnabled: settings.gameMode === 'doubles' && presetOf() === 'pro',
    stackSides: { near: settings.stackSide, far: 'right' },
    startingRightPlayer,
  });
  world.setCameraMode('broadcast');
  body.classList.remove('menu-open', 'paused', 'show-help');
  $('over').classList.remove('show');
  $('btn-rematch').disabled = false;
  $('btn-rematch').textContent = 'REMATCH';
  $('btn-menu').textContent = 'MAIN MENU';
}

function startOnlineQueue(format = 'singles') {
  unlockAudio();
  mode = 'queue';
  netStatusText.textContent = format === 'partner'
    ? 'Connecting to the partner match service…'
    : 'Connecting to the match service…';
  $('btn-online-cancel').textContent = 'CANCEL';
  netStatus.classList.add('show');
  onlineClient.queue(format, settings.stackSide);
}

function setPaused(p) {
  if (mode !== 'play' || game.state === 'over') return;
  game.paused = p;
  body.classList.toggle('paused', p);
  if (p && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

function showMenuPage(page) {
  document.querySelectorAll('[data-menu-page]').forEach((screen) => {
    screen.hidden = screen.dataset.menuPage !== page;
  });
  if (mode !== 'menu' || !body.classList.contains('menu-open')) return;
  document.querySelector(
    `[data-menu-page="${page}"] .menu-action:not(:disabled), ` +
    `[data-menu-page="${page}"] .menu-choice:not(:disabled), ` +
    `[data-menu-page="${page}"] .menu-primary:not(:disabled), ` +
    `[data-menu-page="${page}"] .menu-formats button:not(:disabled), ` +
    `[data-menu-page="${page}"] button:not(:disabled):not(.back)`,
  )?.focus();
}

function showPartnerSetup(returnPage) {
  partnerSetupReturn = returnPage;
  showMenuPage('online-partner');
}

function goBackInMenu() {
  const active = document.querySelector('[data-menu-page]:not([hidden])');
  const back = active?.querySelector('[data-menu-back], #btn-setup-back, #btn-online-partner-back');
  if (back) back.click();
}

const actions = {
  unlockAudio,
  pause: () => setPaused(!game.paused),
  mute: () => {
    unlockAudio();
    audio.setMuted(!audio.muted);
    $('btn-mute').classList.toggle('off', audio.muted);
    $('btn-mute').setAttribute('aria-label', audio.muted ? 'Turn sound on' : 'Turn sound off');
    $('btn-mute .mute-label').textContent = audio.muted ? 'Sound off' : 'Sound on';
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
    if (mode === 'online') return;
    if (game.state === 'replay') game.stopReplay();
    else game.skip();
  },
};

const input = new Input({ game, world, actions });

// ---------------------------------------------------------------- menu
function syncMenu() {
  document.querySelectorAll('[data-diff]').forEach((b) => {
    const active = b.dataset.diff === settings.difficulty;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-format]').forEach((b) => {
    const active = Number(b.dataset.format) === settings.bestOf;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-game-mode]').forEach((b) => {
    const active = b.dataset.gameMode === settings.gameMode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-stack-side]').forEach((b) => {
    const active = b.dataset.stackSide === settings.stackSide;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  $('diff-desc').textContent = DIFF_TEXT[settings.difficulty];
  $('opt-voice').checked = settings.voice;
  $('opt-assist').checked = settings.assist;
  $('opt-replays').checked = settings.replays;
  const preset = presetOf();
  $('local-stack-settings').hidden = preset !== 'pro';
  document.querySelectorAll('[data-preset]').forEach((b) => {
    const active = b.dataset.preset === preset;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  $('ctl-desc').textContent = PRESET_TEXT[preset] || 'Custom mix of the three settings below.';
  document.querySelectorAll('[data-ctl]').forEach((b) => {
    const active = String(settings[b.dataset.ctl]) === b.dataset.v;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}
document.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
  Object.assign(settings, PRESETS[b.dataset.preset]); save(); syncMenu();
}));
document.querySelectorAll('[data-ctl]').forEach((b) => b.addEventListener('click', () => {
  settings[b.dataset.ctl] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; save(); syncMenu();
}));
document.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
  settings.difficulty = b.dataset.diff; save(); syncMenu();
}));
document.querySelectorAll('[data-format]').forEach((b) => b.addEventListener('click', () => {
  settings.bestOf = Number(b.dataset.format); save(); syncMenu();
}));
document.querySelectorAll('[data-game-mode]').forEach((b) => b.addEventListener('click', () => {
  settings.gameMode = b.dataset.gameMode;
  save(); syncMenu();
  if (settings.gameMode === 'doubles') {
    showMenuPage('doubles-start');
    return;
  }
  startMatch();
}));
document.querySelectorAll('[data-starting-player]').forEach((b) => b.addEventListener('click', () => {
  startingRightPlayer = Number(b.dataset.startingPlayer);
  startMatch();
}));
document.querySelectorAll('[data-stack-side]').forEach((b) => b.addEventListener('click', () => {
  settings.stackSide = b.dataset.stackSide;
  save(); syncMenu();
}));
$('opt-voice').addEventListener('change', (e) => { settings.voice = e.target.checked; audio.voice = settings.voice; save(); });
$('opt-assist').addEventListener('change', (e) => { settings.assist = e.target.checked; save(); });
$('opt-replays').addEventListener('change', (e) => { settings.replays = e.target.checked; game.autoReplay = settings.replays; save(); });
$('btn-play').addEventListener('click', () => {
  showMenuPage('setup');
});
$('btn-menu-settings').addEventListener('click', () => {
  showMenuPage('settings');
});
$('btn-menu-help').addEventListener('click', () => showMenuPage('help'));
$('btn-setup-back').addEventListener('click', () => {
  showMenuPage('home');
});
document.querySelectorAll('[data-menu-back]').forEach((button) => {
  button.addEventListener('click', () => showMenuPage(button.dataset.menuBack));
});
document.querySelectorAll('[data-play-path]').forEach((button) => {
  button.addEventListener('click', () => showMenuPage(button.dataset.playPath));
});
$('btn-online').addEventListener('click', startOnlineQueue);
$('btn-online-partner').addEventListener('click', () => showPartnerSetup('online'));
$('btn-together-partner').addEventListener('click', () => showPartnerSetup('together'));
$('btn-online-partner-back').addEventListener('click', () => showMenuPage(partnerSetupReturn));
$('btn-find-online-partner').addEventListener('click', () => startOnlineQueue('partner'));
$('btn-online-cancel').addEventListener('click', startAttract);
$('btn-resume').addEventListener('click', () => setPaused(false));
$('btn-restart').addEventListener('click', startMatch);
$('btn-quit').addEventListener('click', startAttract);
$('btn-rematch').addEventListener('click', () => {
  if (mode === 'online') {
    $('btn-rematch').disabled = true;
    $('btn-rematch').textContent = 'WAITING…';
    onlineClient.voteRematch(true);
  } else startMatch();
});
$('btn-menu').addEventListener('click', () => {
  if (mode === 'online') {
    $('btn-menu').disabled = true;
    $('btn-menu').textContent = 'DECLINING…';
    onlineClient.voteRematch(false);
  } else startAttract();
});
$('btn-mute').addEventListener('click', actions.mute);
window.addEventListener('keydown', (event) => {
  if (mode !== 'menu' || !body.classList.contains('menu-open')) return;
  const active = document.querySelector('[data-menu-page]:not([hidden])');
  const buttons = [...(active?.querySelectorAll('button:not(:disabled)') || [])];
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopImmediatePropagation();
    goBackInMenu();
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
window.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
syncMenu();
startAttract();

// ---------------------------------------------------------------- loop
let last = performance.now();
let first = true;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  input.update(dt);
  if (mode !== 'online') game.update(dt);
  if (mode === 'menu' && game.state === 'over') game.newMatch({ difficulty: 'pro', bestOf: 1 });
  world.update(dt, game);
  audio.setListener(world.camera.position.x, world.camera.position.z);
  audio.update(dt);
  hud.update(dt, game);
  if (first) {
    first = false;
    $('loading').classList.add('done');
  }
}
requestAnimationFrame(frame);

// handy for debugging from the console
window.__pb = { game, world, audio, hud, settings };

// Online play with client-side prediction and rollback.
//
// The server is authoritative: it runs the match at 60 ticks a second and
// broadcasts every tick with the inputs it applied. This client keeps a
// snapshot of the last confirmed tick and runs its own game a few ticks
// AHEAD of it (about one round trip), applying your inputs at once and
// stamping them with the tick they were applied at, so the server applies
// them at that same tick when they arrive in time. When confirmed ticks
// arrive it restores the snapshot, applies them, checks hashes there (only
// confirmed state is ever hashed), takes a new snapshot, then re-simulates
// up to the predicted tick, assuming the opponent keeps doing what they did.
// Sounds and HUD events fire the first time a tick is simulated; replays of
// a tick only fire what the earlier run of that tick did not.
import { onlineStateHash, startOnlineMatch, initialOnlineStates, sanitizeName, sanitizeKit, sanitizeLevel, sanitizeMod, onlineAction, GESTURE_IDS, MATCH_INPUTS, TEST_INPUTS, TOSS_CALLS, TOSS_CHOICES } from './online-state.js';
import { capture, restore } from './snapshot.js';
import { ONLINE_SIMULATION_VERSION } from './constants.js';

const WS_OPEN = 1;
const TICK_MS = 1000 / 60;
const MIN_LEAD = 2, MAX_LEAD = 20, DEFAULT_LEAD = 4;
const MAX_AHEAD = 40; // never predict further than this past the last confirmed tick
const OFFSET_WINDOW_MS = 2000;
const SMOOTH_TAU = 0.045; // visual correction blend, seconds (≈95% gone after 0.13 s)
// HUD methods that set what is on screen (replayed in order) rather than one-off events.
const STATEFUL = new Set(['score', 'indicators', 'serveCall', 'hideServeCall', 'replayHint', 'lowerThird', 'matchStart', 'attract']);
const LATE_LIMIT = { hud: 60, audio: 12 }; // ticks after which a missed event is dropped
const q4 = (v) => Math.round(v * 1e4) / 1e4;
const sameState = (a, b) => !!a && !!b && a.move.x === b.move.x && a.move.z === b.move.z && a.aim.x === b.aim.x && a.aim.z === b.aim.z;
const otherSide = (side) => (side === 'near' ? 'far' : 'near');

export class OnlineClient {
  constructor({
    game, onStatus = () => {}, onMatched = () => {}, onResult = () => {}, onEnded = () => {},
    onHosted = () => {}, onReady = () => {}, onMatchStart = () => {}, onGesture = () => {},
    url = null, WebSocketImpl = null, now = () => performance.now(),
    isHidden = () => typeof document !== 'undefined' && document.hidden,
  }) {
    Object.assign(this, { game, onStatus, onMatched, onResult, onEnded, onHosted, onReady, onMatchStart, onGesture, url, now, isHidden });
    this.WebSocketImpl = WebSocketImpl;
    this.socket = null;
    this.token = null;
    this.side = 'near';
    this.key = 'near'; // your control key: near / far, or near1 / far1 when you're the partner
    this.format = 'singles';
    this.bestOf = 1; // online is always one game to 5
    this.stackSide = 'right';
    this.stackSides = { near: 'right', far: 'right' };
    this.slots = null;
    this.tossCaller = null; // the control key the server chose to call the coin (match phase)
    this.request = null; // what to send on connect: join / host / join with a code
    this.profile = { name: null, kit: null, level: null, mod: null };
    this.closedByUser = false;
    this.retryStartedAt = 0;
    this.retryDelay = 250;
    this.retryTimer = null;
    this.roomEnded = false;
    this.active = false; // a match is loaded and being simulated
    this.frozen = false; // the match is over: nothing more to predict
    this.phase = 'warmup';
    this.phaseStartTick = 0;
    this.resetTimeline();
    this.rtt = null;
    this.rttDev = 0;
    this.lastPingAt = -1e9;
    this.pingId = 0;
    this.offsets = [];
    this.stats = { rollbacks: 0, resimTicks: 0, rollbackMs: 0, maxRollbackMs: 0, lead: DEFAULT_LEAD, appliedAhead: 0 };
    this.vis = { ball: [0, 0, 0], athletes: new Map(), saved: null };
    const tap = (kind) => new Proxy({}, { get: (_, prop) => (...args) => this.effect(kind, prop, args) });
    this.hudTap = tap('hud');
    this.audioTap = tap('audio');
  }

  resetTimeline() {
    this.frames = [];
    this.snap = null;
    this.confirmedTick = 0;
    this.confirmedStates = null;
    this.frontier = 0; // highest tick simulated so far: effects fire once per tick
    this.simTick = 0;
    this.effectLog = new Map();
    this.local = []; // your inputs not yet acknowledged: { seq, tick, kind, state | style }
    this.queued = []; // presses / releases waiting for the next predicted tick
    this.seq = 0;
    this.acked = 0;
    this.lastSent = null;
    this.live = null;
    this.acc = 0;
  }

  get lastTick() { return this.confirmedTick; }
  get predictedTick() { return this.game.onlineTick || 0; }

  // ---------------------------------------------------------------- connecting
  // level: your Level (2.00 .. 8.00) for the other players to see; mod: your gear's multipliers.
  setProfile({ name, kit, level = null, mod = null } = {}) {
    const clean = sanitizeName(name) || 'PLAYER';
    this.profile = { name: clean, kit: kit ? sanitizeKit(kit, clean) : null, level: sanitizeLevel(level), mod: mod ? sanitizeMod(mod) : null };
  }

  // Public queue: players who chose the same format are paired. Every online
  // match is one game to 5 (bestOf is accepted for old callers and ignored).
  queue({ format = 'singles', stackSide = 'right' } = {}) {
    this.begin({ type: 'join', format, bestOf: 1 }, stackSide);
  }

  // Private room: the server answers with a short code to give a friend.
  host({ format = 'singles', stackSide = 'right' } = {}) {
    this.begin({ type: 'host', format, bestOf: 1 }, stackSide);
  }

  joinCode(code, { stackSide = 'right' } = {}) {
    this.begin({ type: 'join', code: String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '') }, stackSide);
  }

  begin(request, stackSide) {
    clearTimeout(this.retryTimer);
    if (this.socket) { const old = this.socket; this.socket = null; old.close(); }
    this.closedByUser = false;
    this.roomEnded = false;
    this.active = false;
    this.frozen = false;
    this.token = null;
    this.stackSide = stackSide === 'left' ? 'left' : 'right';
    this.request = request;
    if (request.format) this.format = request.format;
    if (request.bestOf) this.bestOf = request.bestOf;
    this.resetTimeline();
    this.connect();
  }

  connect() {
    if (this.closedByUser || this.roomEnded) return;
    this.onStatus(this.token ? 'Reconnecting…' : 'Connecting to the match service…');
    const Impl = this.WebSocketImpl || globalThis.WebSocket;
    const url = this.url || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/match`;
    const socket = new Impl(url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (socket !== this.socket) return;
      this.retryDelay = 250;
      if (this.token) socket.send(JSON.stringify({
        type: 'resume',
        token: this.token,
        afterTick: this.confirmedTick,
        simulationVersion: ONLINE_SIMULATION_VERSION,
      }));
      else socket.send(JSON.stringify({
        ...this.request,
        stackSide: this.stackSide,
        name: this.profile.name || undefined,
        kit: this.profile.kit || undefined,
        level: this.profile.level ?? undefined,
        mod: this.profile.mod || undefined,
        simulationVersion: ONLINE_SIMULATION_VERSION,
      }));
    });
    socket.addEventListener('message', (event) => {
      if (socket !== this.socket) return;
      let message;
      try { message = JSON.parse(event.data); }
      catch {
        this.end('The game server sent an unreadable message.');
        return;
      }
      this.handle(message);
    });
    socket.addEventListener('close', () => {
      if (socket !== this.socket || this.closedByUser || this.roomEnded) return;
      this.socket = null;
      if (!this.token) { this.end('Lost the connection to the match service.'); return; }
      if (!this.retryStartedAt) this.retryStartedAt = Date.now();
      if (Date.now() - this.retryStartedAt >= 9000) {
        this.end('Connection lost. This match was voided.');
        return;
      }
      this.onStatus('Connection interrupted. Reconnecting…');
      this.retryTimer = setTimeout(() => {
        this.retryDelay = Math.min(1500, this.retryDelay * 1.7);
        this.connect();
      }, this.retryDelay);
    });
    socket.addEventListener('error', () => {
      if (socket === this.socket) this.onStatus('Unable to reach the match service.');
    });
  }

  handle(message) {
    switch (message.type) {
      case 'queue':
        this.onStatus(message.waitingSeconds
          ? `Searching for an opponent… ${message.waitingSeconds}s`
          : 'Searching for an opponent…');
        break;
      case 'hosted':
        this.onHosted(message);
        break;
      case 'matched':
        if (!this.acceptSimulationVersion(message)) break;
        this.token = message.token;
        this.side = message.side;
        this.key = message.key || message.side;
        this.retryStartedAt = 0;
        this.adoptRoom(message);
        this.phase = message.phase;
        this.phaseStartTick = message.tick;
        this.resetTimeline();
        this.startGame(message.seed, true, message.tick);
        this.onMatched({
          side: message.side, format: this.format, bestOf: this.bestOf, phase: message.phase,
          warmupSeconds: message.warmupSeconds, slots: this.slots, private: !!message.private,
        });
        break;
      case 'tick':
        this.frames.push(message);
        this.noteArrival(message.tick);
        // a background tab gets no animation frames: keep confirmed state (and sync checks) current anyway
        if (this.isHidden() || this.frames.length > 90) this.processConfirmed();
        this.maybePing();
        break;
      case 'pong':
        this.onPong(message);
        break;
      case 'ready-state':
        this.onReady(message.ready, this.key);
        break;
      case 'match-start':
      case 'rematch-start': {
        if (!this.acceptSimulationVersion(message)) break;
        this.retryStartedAt = 0;
        this.adoptRoom(message);
        const resumeAt = message.type === 'match-start' ? this.predictedTick : message.tick;
        if (this.active) this.processConfirmed();
        if (message.type === 'rematch-start') { this.local.length = 0; this.queued.length = 0; }
        this.phase = 'match';
        this.phaseStartTick = message.tick;
        this.frozen = false;
        this.effectLog.clear();
        this.startGame(message.seed, false, message.tick);
        // carry on from where the prediction was, on the new match
        this.simulateTo(Math.min(resumeAt, message.tick + MAX_AHEAD));
        this.onMatchStart({ type: message.type, slots: this.slots, bestOf: this.bestOf, tossCaller: this.tossCaller });
        this.onStatus('Match on · game to 5, win by 2');
        break;
      }
      case 'resumed':
        if (!this.acceptSimulationVersion(message)) break;
        this.side = message.side;
        this.key = message.key || message.side;
        this.retryStartedAt = 0;
        this.adoptRoom(message);
        this.phase = message.phase;
        if (!this.active || this.game.seed !== message.seed || this.game.practice !== message.practice ||
          this.game.onlineDoubles !== (this.format !== 'singles') ||
          JSON.stringify(this.game.stackSides) !== JSON.stringify(this.stackSides)) {
          this.resetTimeline();
          this.phaseStartTick = message.phaseStartTick;
          this.startGame(message.seed, message.practice, message.phaseStartTick);
        }
        this.frames = message.frames.filter((frame) => frame.tick > this.confirmedTick);
        this.processConfirmed();
        // whatever the server never received goes again (it ignores repeats by seq)
        for (const input of this.local) if (input.seq > (message.lastSeq || 0)) this.sendInput(input);
        this.onStatus('Reconnected.');
        break;
      case 'match-ended':
        if (this.active) this.processConfirmed();
        this.frozen = true;
        this.local.length = 0;
        this.queued.length = 0;
        this.roomEnded = false;
        // someone left (or lost the connection) after the start: a loss for their team
        if ((message.reason === 'forfeit' || message.reason === 'disconnect') && (message.forfeit === 'near' || message.forfeit === 'far') &&
          this.game.match && this.game.state !== 'over') this.game.forfeit(message.forfeit, message.reason);
        this.onResult(message);
        break;
      case 'gesture':
        if (GESTURE_IDS.includes(message.gesture)) {
          const from = { key: message.from, name: this.slots?.[message.slot]?.name || message.name || 'PLAYER', gesture: message.gesture, mine: false };
          this.game.hud?.gesture?.(from);
          this.onGesture(from);
        }
        break;
      case 'rematch-waiting':
        this.onStatus('Waiting for your opponent to accept the rematch…');
        break;
      case 'opponent-reconnected':
        this.onStatus('Opponent reconnected.');
        break;
      case 'room-ended':
        this.roomEnded = true;
        this.active = false;
        this.clearVisuals();
        this.socket?.close();
        this.socket = null;
        this.onEnded(message.reason);
        break;
      case 'error':
        this.end(message.message || 'The match service returned an error.', message.code);
        break;
      default:
        break;
    }
  }

  adoptRoom(message) {
    if (message.format) this.format = message.format;
    this.bestOf = 1;
    if (message.stackSides) this.stackSides = message.stackSides;
    if (message.slots) this.slots = message.slots;
    if (message.tossCaller !== undefined) this.tossCaller = message.tossCaller;
  }

  startGame(seed, practice, tick) {
    const game = this.game;
    startOnlineMatch(game, {
      seed, localSide: this.side, localKey: this.key, practice, format: this.format,
      stackSides: this.stackSides, slots: this.slots, toss: practice ? null : { callerKey: this.tossCaller },
    });
    game.onlineTick = tick;
    this.confirmedTick = tick;
    if (this.frontier < tick) this.frontier = tick;
    this.confirmedStates = initialOnlineStates(game);
    this.local = this.local.filter((input) => input.tick > tick);
    this.lastSent = [...this.local].reverse().find((input) => input.kind === 'state')?.state || this.confirmedStates[this.key];
    this.snap = capture(game);
    this.active = true;
  }

  acceptSimulationVersion(message) {
    if (message.simulationVersion === ONLINE_SIMULATION_VERSION) return true;
    this.send({ type: 'leave' });
    this.end('Update available. Refresh to play online.');
    return false;
  }

  // ---------------------------------------------------------------- your inputs
  // Game.pressShot / releaseShot (and the toss call and pick, a timeout and
  // its early end) hand online actions here (game.sendOnlineInput).
  localInput(message) {
    if (!this.active || this.frozen) return;
    if (this.queued.length >= 8) return;
    if (MATCH_INPUTS.includes(message.type) || TEST_INPUTS.includes(message.type)) {
      if (this.phase !== 'match') return;
      const action = { kind: message.type };
      if (message.type === 'toss-call') { if (!TOSS_CALLS.includes(message.call)) return; action.call = message.call; }
      if (message.type === 'toss-choose') { if (!TOSS_CHOICES.includes(message.choice)) return; action.choice = message.choice; }
      this.queued.push(action);
      return;
    }
    if (message.type !== 'press' && message.type !== 'release') return;
    if (message.type === 'release') { this.queued.push({ kind: 'release' }); return; }
    const action = { kind: 'press', style: message.style };
    if (typeof message.attack === 'boolean') action.attack = message.attack;
    if (message.aim && Number.isFinite(message.aim.x) && Number.isFinite(message.aim.z)) {
      action.aim = this.game.clampAim({ x: q4(message.aim.x), z: q4(message.aim.z) }, this.side);
    }
    this.queued.push(action);
  }

  // Your move and aim as the input code left them this frame.
  sampleLocal() {
    const game = this.game, side = this.side, key = this.key;
    const move = game.moveInputs[key] || { x: 0, z: 0 };
    const unit = (v) => Math.max(-1, Math.min(1, q4(Number.isFinite(v) ? v : 0)));
    const aim = game.clampAim({ x: q4(game.aims[key].x), z: q4(game.aims[key].z) }, side);
    this.live = { move: { x: unit(move.x), z: unit(move.z) }, aim };
  }

  sendInput(input) {
    const base = { type: input.kind, seq: input.seq, tick: input.tick, side: this.key };
    if (input.kind === 'state') this.send({ ...base, move: input.state.move, aim: input.state.aim });
    else {
      const action = onlineAction(input, this.key, input.tick);
      this.send({ ...action, ...base });
    }
  }

  ready() { this.send({ type: 'ready' }); }

  // ---------------------------------------------------------------- the loop
  // Called once per animation frame while an online match is on screen.
  pump(dt) {
    if (!this.active) return;
    const game = this.game;
    const t0 = this.now();
    this.sampleLocal();
    if (this.frames.length) {
      const until = game.onlineTick;
      const before = this.visualSample();
      this.processConfirmed();
      this.simulateTo(until);
      if (game.onlineTick === until) this.addVisualError(before);
      this.stats.rollbacks++;
      const ms = this.now() - t0;
      this.stats.rollbackMs += ms;
      this.stats.maxRollbackMs = Math.max(this.stats.maxRollbackMs, ms);
    }
    if (!this.frozen) {
      const n = this.ticksToRun(dt);
      for (let i = 0; i < n; i++) this.stepNew();
    }
    const k = Math.exp(-dt / SMOOTH_TAU);
    for (let i = 0; i < 3; i++) this.vis.ball[i] *= k;
    for (const e of this.vis.athletes.values()) { e[0] *= k; e[1] *= k; }
  }

  // Restore the confirmed snapshot, apply the server's ticks, verify, re-snapshot.
  processConfirmed() {
    if (!this.active || !this.snap) { this.frames.length = 0; return; }
    if (!this.frames.length && this.game.onlineTick === this.confirmedTick) return;
    const game = this.game;
    this.withEffects(() => {
      restore(game, this.snap);
      for (const frame of this.frames) {
        if (frame.tick <= this.confirmedTick) continue;
        if (frame.tick !== this.confirmedTick + 1) {
          this.frames.length = 0;
          this.end('Match voided: connection out of sync.');
          return;
        }
        this.simulate(frame);
        this.confirmedTick = frame.tick;
        this.confirmedStates = frame.states;
        if (frame.acks) this.acked = Math.max(this.acked, frame.acks[this.key] || 0);
        if (frame.hash) this.send({ type: 'hash', tick: frame.tick, hash: onlineStateHash(game) });
        if (frame.phase === 'warmup' && (frame.tick - this.phaseStartTick) % 60 === 0) {
          const left = Math.max(0, 30 - Math.round((frame.tick - this.phaseStartTick) / 60));
          this.onStatus(`WARM-UP · 0:${String(left).padStart(2, '0')} · press Enter when ready`);
        }
      }
      this.frames.length = 0;
      this.snap = capture(game);
    });
    const oldest = this.confirmedTick - 120;
    this.local = this.local.filter((input) => input.seq > this.acked && input.tick > oldest);
  }

  // Re-run already-predicted ticks after a correction.
  simulateTo(tick) {
    if (!this.active) return;
    while (this.game.onlineTick < tick && this.game.onlineTick - this.confirmedTick < MAX_AHEAD) {
      const before = this.game.onlineTick;
      this.withEffects(() => this.simulate(this.predictedFrame(before + 1)));
      if (this.game.onlineTick === before) break;
      this.stats.resimTicks++;
    }
  }

  // A tick never simulated before: your inputs are stamped with it and sent.
  stepNew() {
    const t = this.game.onlineTick + 1;
    if (this.live && !sameState(this.live, this.lastSent)) {
      const input = { seq: ++this.seq, tick: t, kind: 'state', state: this.live };
      this.local.push(input);
      this.sendInput(input);
      this.lastSent = this.live;
    }
    for (const action of this.queued) {
      const input = { seq: ++this.seq, tick: t, ...action };
      this.local.push(input);
      this.sendInput(input);
      this.stats.appliedAhead = t - this.confirmedTick;
    }
    this.queued.length = 0;
    this.withEffects(() => this.simulate(this.predictedFrame(t)));
  }

  simulate(frame) {
    this.simTick = frame.tick;
    this.game.world = frame.tick > this.frontier ? this.saved.world : null;
    this.game.applyOnlineTick(frame);
    if (this.frontier < frame.tick) this.frontier = frame.tick;
  }

  // Your own buffered inputs; the opponent keeps doing what they last did.
  predictedFrame(t) {
    const key = this.key, earliest = this.confirmedTick + 1;
    let own = this.confirmedStates[key];
    const actions = [];
    for (const input of this.local) {
      const at = Math.max(input.tick, earliest);
      if (at > t) break;
      if (input.kind === 'state') own = input.state;
      else if (at === t) actions.push(onlineAction(input, key, input.tick));
    }
    // everyone else keeps doing what they last did
    return { tick: t, states: { ...this.confirmedStates, [key]: own }, actions };
  }

  // ---------------------------------------------------------------- timing
  // How far ahead to run. Inputs stamped now must reach the server before it
  // simulates that tick, so we run ahead of the server's current tick by
  // about one one-way trip plus a jitter margin (the "lead", 2–20 ticks).
  // The newest confirmed tick is itself one one-way trip old, so the
  // prediction sits roughly one round trip + margin past it.
  lead() {
    const lead = this.rtt === null ? DEFAULT_LEAD : Math.ceil((this.rtt / 2 + 2 * this.rttDev) / TICK_MS) + 1;
    return (this.stats.lead = Math.max(MIN_LEAD, Math.min(MAX_LEAD, lead)));
  }

  oneWayTicks() {
    return this.rtt === null ? 2 : this.rtt / 2 / TICK_MS;
  }

  noteArrival(tick) {
    const now = this.now();
    this.offsets.push(now, tick - now / TICK_MS);
    while (this.offsets.length > 2 && now - this.offsets[0] > OFFSET_WINDOW_MS) this.offsets.splice(0, 2);
  }

  // The newest tick the server has sent, judged from the least-delayed arrivals.
  serverTickEstimate() {
    if (!this.offsets.length) return this.confirmedTick;
    let best = -Infinity;
    for (let i = 1; i < this.offsets.length; i += 2) if (this.offsets[i] > best) best = this.offsets[i];
    return this.now() / TICK_MS + best;
  }

  ticksToRun(dt) {
    const tick = this.game.onlineTick;
    const err = this.serverTickEstimate() + this.oneWayTicks() + this.lead() - tick;
    const rate = err > 6 ? 1.5 : err > 1.5 ? 1.08 : err < -6 ? 0.5 : err < -1.5 ? 0.92 : 1;
    this.acc += dt * 60 * rate;
    let n = Math.floor(this.acc);
    this.acc -= n;
    if (err > 12) n = Math.max(n, Math.min(8, Math.round(err - 6)));
    // a press never waits for the next frame unless the prediction is well ahead
    if (n === 0 && this.queued.length && err > -4) { n = 1; this.acc -= 1; }
    return Math.max(0, Math.min(n, 8, this.confirmedTick + MAX_AHEAD - tick));
  }

  maybePing() {
    const now = this.now();
    if (now - this.lastPingAt < (this.rtt === null ? 250 : 1000)) return;
    this.lastPingAt = now;
    this.send({ type: 'ping', id: ++this.pingId, t: now });
  }

  onPong(message) {
    if (!Number.isFinite(message.t)) return;
    const sample = this.now() - message.t;
    if (sample < 0 || sample > 5000) return;
    if (this.rtt === null) { this.rtt = sample; this.rttDev = sample / 4; return; }
    this.rttDev += (Math.abs(sample - this.rtt) - this.rttDev) * 0.25;
    this.rtt += (sample - this.rtt) * 0.2;
  }

  // ---------------------------------------------------------------- side effects
  withEffects(fn) {
    const game = this.game;
    if (this.saved) { fn(); return; }
    this.saved = { hud: game.hud, audio: game.audio, world: game.world };
    game.hud = this.hudTap;
    game.audio = this.audioTap;
    try { fn(); }
    finally {
      game.hud = this.saved.hud;
      game.audio = this.saved.audio;
      game.world = this.saved.world;
      this.saved = null;
    }
  }

  effect(kind, prop, args) {
    const target = this.saved?.[kind];
    const fn = target?.[prop];
    if (typeof fn !== 'function') return undefined;
    if (kind === 'hud' && STATEFUL.has(prop)) return fn.apply(target, args);
    const t = this.simTick;
    const sig = `${kind}.${prop}|${args.filter((a) => typeof a === 'string').join('|')}`;
    if (t <= this.frontier) {
      // a tick being replayed: only what its earlier run did not already do
      for (let k = t - 3; k <= t + 3; k++) if (this.effectLog.get(k)?.includes(sig)) return undefined;
      if (t < this.frontier - LATE_LIMIT[kind] && prop !== 'matchOver') return undefined;
    }
    const list = this.effectLog.get(t);
    if (list) list.push(sig); else this.effectLog.set(t, [sig]);
    if (this.effectLog.size > 400) {
      for (const k of this.effectLog.keys()) if (k < this.confirmedTick - 30) this.effectLog.delete(k);
    }
    return fn.apply(target, args);
  }

  // ---------------------------------------------------------------- render smoothing
  // After a correction, remote players and the ball blend to their corrected
  // place over ~0.1 s instead of jumping. Visual only: the simulation is exact.
  visualSample() {
    const b = this.game.ball;
    return { tick: this.game.onlineTick, ball: [b.px, b.py, b.pz], athletes: this.game.activeAthletes().map((a) => [a, a.pos.x, a.pos.z]) };
  }

  addVisualError(before) {
    const b = this.game.ball, e = this.vis.ball;
    const d = [before.ball[0] - b.px, before.ball[1] - b.py, before.ball[2] - b.pz];
    if (Math.hypot(e[0] + d[0], e[1] + d[1], e[2] + d[2]) < 2.5) for (let i = 0; i < 3; i++) e[i] += d[i];
    else e.fill(0);
    for (const [a, x, z] of before.athletes) {
      const err = this.vis.athletes.get(a) || [0, 0];
      const ex = err[0] + x - a.pos.x, ez = err[1] + z - a.pos.z;
      if (Math.hypot(ex, ez) < 1.5) { err[0] = ex; err[1] = ez; } else { err[0] = 0; err[1] = 0; }
      this.vis.athletes.set(a, err);
    }
  }

  // Around world.update: shift what is drawn by the remaining correction.
  beginRender() {
    if (!this.active) return;
    const b = this.game.ball, e = this.vis.ball;
    this.vis.saved = [b.px, b.py, b.pz];
    b.px += e[0]; b.py += e[1]; b.pz += e[2];
    for (const a of this.game.allAthletes()) {
      const err = this.vis.athletes.get(a);
      a.group.position.set(err ? err[0] : 0, 0, err ? err[1] : 0);
    }
  }

  endRender() {
    const s = this.vis.saved;
    if (!s) return;
    const b = this.game.ball;
    b.px = s[0]; b.py = s[1]; b.pz = s[2];
    this.vis.saved = null;
  }

  clearVisuals() {
    this.vis.ball.fill(0);
    this.vis.athletes.clear();
    for (const a of this.game.allAthletes()) a.group?.position.set(0, 0, 0);
  }

  // ---------------------------------------------------------------- misc
  send(message) {
    if (this.socket?.readyState === WS_OPEN) this.socket.send(JSON.stringify(message));
  }

  voteRematch(accept) {
    this.send({ type: 'rematch', accept });
  }

  // A preset gesture to the other players (not part of the match): online-state.js GESTURE_IDS.
  gesture(kind) {
    if (!GESTURE_IDS.includes(kind) || !this.token) return false;
    this.send({ type: 'gesture', gesture: kind });
    const mine = { key: this.key, name: this.profile.name || 'YOU', gesture: kind, mine: true };
    this.game.hud?.gesture?.(mine);
    return true;
  }

  leave() {
    this.closedByUser = true;
    this.active = false;
    this.clearVisuals();
    clearTimeout(this.retryTimer);
    this.send({ type: 'leave' });
    this.socket?.close();
    this.socket = null;
  }

  end(message, code) {
    this.roomEnded = true;
    this.active = false;
    this.clearVisuals();
    clearTimeout(this.retryTimer);
    this.socket?.close();
    this.socket = null;
    this.onEnded(message, code);
  }
}

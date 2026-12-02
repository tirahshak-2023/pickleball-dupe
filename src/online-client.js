import { onlineStateHash } from './online-state.js';
import { ONLINE_SIMULATION_VERSION } from './constants.js';

const WS_OPEN = 1;

export class OnlineClient {
  constructor({ game, onStatus = () => {}, onMatched = () => {}, onResult = () => {}, onEnded = () => {} }) {
    this.game = game;
    this.onStatus = onStatus;
    this.onMatched = onMatched;
    this.onResult = onResult;
    this.onEnded = onEnded;
    this.socket = null;
    this.token = null;
    this.side = 'near';
    this.format = 'singles';
    this.stackSide = 'right';
    this.stackSides = { near: 'right', far: 'right' };
    this.lastTick = 0;
    this.closedByUser = false;
    this.retryStartedAt = 0;
    this.retryDelay = 250;
    this.retryTimer = null;
    this.roomEnded = false;
  }

  queue(format = 'singles', stackSide = 'right') {
    this.closedByUser = false;
    this.roomEnded = false;
    this.token = null;
    this.format = format;
    this.stackSide = stackSide === 'left' ? 'left' : 'right';
    this.lastTick = 0;
    this.connect();
  }

  connect() {
    if (this.closedByUser || this.roomEnded) return;
    this.onStatus(this.token ? 'Reconnecting…' : 'Connecting to the match service…');
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${location.host}/match`);
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (socket !== this.socket) return;
      this.retryDelay = 250;
      if (this.token) socket.send(JSON.stringify({
        type: 'resume',
        token: this.token,
        afterTick: this.lastTick,
        simulationVersion: ONLINE_SIMULATION_VERSION,
      }));
      else socket.send(JSON.stringify({
        type: 'join',
        format: this.format,
        stackSide: this.stackSide,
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
      this.onStatus('Unable to reach the match service.');
    });
  }

  handle(message) {
    switch (message.type) {
      case 'queue':
        this.onStatus(message.waitingSeconds
          ? `Searching for an opponent… ${message.waitingSeconds}s`
          : 'Searching for an opponent…');
        break;
      case 'matched':
        if (!this.acceptSimulationVersion(message)) break;
        this.token = message.token;
        this.side = message.side;
        this.format = message.format || 'singles';
        this.stackSides = message.stackSides || { near: 'right', far: 'right' };
        this.retryStartedAt = 0;
        this.lastTick = message.tick;
        this.startGame(message.seed, message.side, true, this.format, this.stackSides);
        this.onMatched({ side: message.side, format: this.format, phase: message.phase, warmupSeconds: message.warmupSeconds });
        break;
      case 'tick':
        if (this.game.applyOnlineTick(message)) {
          this.lastTick = message.tick;
          if (message.hash) this.send({ type: 'hash', tick: message.tick, hash: onlineStateHash(this.game) });
          if (message.phase === 'warmup' && message.tick % 60 === 0) {
            this.onStatus(`Practice warm-up · ${Math.max(0, 30 - message.tick / 60)}s`);
          }
        }
        break;
      case 'match-start':
      case 'rematch-start':
        if (!this.acceptSimulationVersion(message)) break;
        this.retryStartedAt = 0;
        this.format = message.format || this.format;
        this.stackSides = message.stackSides || this.stackSides;
        this.startGame(message.seed, this.side, false, this.format, this.stackSides);
        this.lastTick = message.tick;
        this.game.onlineTick = message.tick;
        this.onStatus('Match started. First to 11, win by 2.');
        break;
      case 'resumed':
        if (!this.acceptSimulationVersion(message)) break;
        this.side = message.side;
        this.format = message.format || this.format;
        this.stackSides = message.stackSides || this.stackSides;
        this.retryStartedAt = 0;
        if (this.game.seed !== message.seed || this.game.practice !== message.practice ||
          this.game.onlineDoubles !== (this.format === 'partner') ||
          JSON.stringify(this.game.stackSides) !== JSON.stringify(this.stackSides)) {
          this.startGame(message.seed, message.side, message.practice, this.format, this.stackSides);
          this.game.onlineTick = message.phaseStartTick;
          this.lastTick = message.phaseStartTick;
        }
        for (const frame of message.frames) {
          if (this.game.applyOnlineTick(frame)) {
            this.lastTick = frame.tick;
            if (frame.hash) this.send({ type: 'hash', tick: frame.tick, hash: onlineStateHash(this.game) });
          }
        }
        this.onStatus('Reconnected.');
        this.sendCurrentState();
        break;
      case 'match-ended':
        this.roomEnded = false;
        this.onResult(message);
        break;
      case 'rematch-waiting':
        this.onStatus('Waiting for your opponent to accept the rematch…');
        break;
      case 'opponent-reconnected':
        this.onStatus('Opponent reconnected.');
        break;
      case 'room-ended':
        this.roomEnded = true;
        this.socket?.close();
        this.socket = null;
        this.onEnded(message.reason);
        break;
      case 'error':
        this.end(message.message || 'The match service returned an error.');
        break;
      default:
        break;
    }
  }

  startGame(seed, localSide, practice, format = this.format, stackSides = this.stackSides) {
    this.game.autoplay = false;
    this.game.assist = false;
    this.game.autoReplay = false;
    this.game.controls = { movement: 'manual', timing: 'manual', safe: false };
    this.game.newMatch({
      bestOf: 1, seed, online: true, localSide, practice, doubles: format === 'partner',
      stackSides, stackingEnabled: format === 'partner',
    });
    this.game.onlineTick = this.lastTick;
  }

  acceptSimulationVersion(message) {
    if (message.simulationVersion === ONLINE_SIMULATION_VERSION) return true;
    this.send({ type: 'leave' });
    this.end('Game versions do not match. Refresh this page before playing online.');
    return false;
  }

  sendCurrentState() {
    const side = this.side;
    this.send({
      type: 'state',
      move: this.game.moveInput,
      aim: this.game.clampAim(this.game.aim, side),
    });
  }

  send(message) {
    if (this.socket?.readyState === WS_OPEN) this.socket.send(JSON.stringify(message));
  }

  voteRematch(accept) {
    this.send({ type: 'rematch', accept });
  }

  leave() {
    this.closedByUser = true;
    clearTimeout(this.retryTimer);
    this.send({ type: 'leave' });
    this.socket?.close();
    this.socket = null;
  }

  end(message) {
    this.roomEnded = true;
    clearTimeout(this.retryTimer);
    this.socket?.close();
    this.socket = null;
    this.onEnded(message);
  }
}

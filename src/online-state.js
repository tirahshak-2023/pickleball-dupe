const quantize = (value) => Math.round(value * 1e6) / 1e6;
const vector = (value) => value ? [quantize(value.x), quantize(value.y), quantize(value.z)] : null;

function swingState(swing) {
  if (!swing) return null;
  return {
    kind: swing.kind, baseKind: swing.baseKind, hand: swing.hand, twoHanded: swing.twoHanded,
    commitT: quantize(swing.commitT), contactT: quantize(swing.contactT), endT: quantize(swing.endT),
    releaseT: quantize(swing.releaseT), fwdStart: quantize(swing.fwdStart), fwdDur: quantize(swing.fwdDur),
    recoverEnd: quantize(swing.recoverEnd), hit: swing.hit, whiff: swing.whiff,
    cancelled: swing.cancelled, started: swing.started, feasible: swing.feasible,
    C: vector(swing.C), ideal: swing.ideal, b: swing.b, shot: swing.shot, aim: swing.aim,
    spec: swing.spec, manual: swing.manual, idealT: swing.idealT,
  };
}

function athleteState(athlete) {
  return {
    side: athlete.side, teamIndex: athlete.teamIndex, pos: vector(athlete.pos), vel: vector(athlete.vel), yaw: quantize(athlete.yaw),
    maxSpeed: quantize(athlete.maxSpeed), accel: quantize(athlete.accel), power: quantize(athlete.power),
    input: athlete.input, moveTarget: athlete.moveTarget, locked: athlete.locked,
    readyStance: athlete.readyStance, serveStance: athlete.serveStance, gait: athlete.gait,
    pose: athlete.pose, reaction: athlete.reaction, dip: athlete.dip, lunge: vector(athlete.lunge),
    manualMove: athlete.manualMove, speed: quantize(athlete.speed), runW: quantize(athlete.runW),
    phase: quantize(athlete.phase), stepPhase: quantize(athlete.stepPhase),
    lastHitT: quantize(athlete.lastHitT), lastVolleyT: quantize(athlete.lastVolleyT),
    swing: swingState(athlete.swing),
  };
}

function brainState(brain) {
  if (!brain) return null;
  return {
    reactAt: quantize(brain.reactAt), decided: brain.decided, letGo: brain.letGo,
    serveAt: quantize(brain.serveAt), lastSpec: brain.lastSpec,
    lastTargetX: quantize(brain.lastTargetX), dodge: brain.dodge,
    chase: brain.chase, chaseAt: brain.chaseAt === undefined ? undefined : quantize(brain.chaseAt),
    chaseT: brain.chaseT === undefined ? undefined : quantize(brain.chaseT),
  };
}

export function onlineState(game) {
  const match = game.match;
  const between = game.between;
  const script = game.ballScript;
  return {
    seed: game.seed,
    practice: game.practice,
    controls: game.controls,
    stackSides: game.stackSides,
    stackingEnabled: game.stackingEnabled,
    randomState: game.rng.getState(),
    time: quantize(game.time),
    clock: quantize(game.clock),
    state: game.state,
    stateT: quantize(game.stateT),
    rallyEndT: quantize(game.rallyEndT),
    lastHitEndT: quantize(game.lastHitEndT),
    queuedServe: game.queuedServe,
    ballHeld: game.ballHeld,
    ball: Object.fromEntries(Object.entries(game.ball).map(([key, value]) => [
      key, typeof value === 'number' ? quantize(value) : value,
    ])),
    ballScript: script && {
      ...script,
      srv: [script.srv.side, script.srv.teamIndex],
      t0: quantize(script.t0),
    },
    match: {
      bestOf: match.bestOf, target: match.target, winBy: match.winBy,
      doubles: match.doubles, serverNumber: match.serverNumber, serverPlayer: match.serverPlayer,
      rightPlayerIndex: match.rightPlayerIndex,
      games: match.games, score: match.score, server: match.server,
      firstServer: match.firstServer, gameNo: match.gameNo,
      history: match.history, winner: match.winner,
    },
    referee: {
      live: game.ref.live, hits: game.ref.hits, lastHitter: game.ref.lastHitter,
      lastAthlete: game.ref.lastAthlete, bounces: game.ref.bounces, server: game.ref.server, lastHitT: quantize(game.ref.lastHitT),
      serveBoxX: game.ref.serveBoxX,
    },
    athletes: game.activeAthletes().map(athleteState),
    brains: game.activeAthletes().map((athlete) => [athlete.side, athlete.teamIndex, brainState(game.brainOf(athlete))]),
    charges: ['near', 'far'].map((side) => ({ ...game.charges[side] })),
    aims: ['near', 'far'].map((side) => game.aims[side]),
    moves: ['near', 'far'].map((side) => game.moveInputs[side]),
    homeBias: game.homeBias,
    rallyShots: game.rallyShots,
    between: between && {
      phase: between.phase, winner: between.winner, loser: between.loser,
      kind: between.kind, reason: between.reason, res: between.res,
      shots: between.shots, ceremony: between.ceremony, closeup: between.closeup,
      gaveBall: between.gaveBall, walkT: between.walkT,
      targets: between.targets?.map(([athlete, x, z]) => [athlete.side, athlete.teamIndex, x, z]),
      held: between.held ? [between.held.side, between.held.teamIndex] : null, routine: between.routine,
      tapT: between.tapT, tapped: between.tapped,
    },
  };
}

export function onlineStateHash(game) {
  const input = JSON.stringify(onlineState(game));
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

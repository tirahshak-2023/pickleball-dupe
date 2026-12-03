import assert from 'node:assert/strict';
import { Match } from '../src/rules.js';
import { Game } from '../src/game.js';
import { COURT, sideSign } from '../src/constants.js';

for (const side of ['near', 'far']) {
  const openingServe = new Match({ doubles: true, firstServer: side });
  assert.equal(openingServe.serverPlayer, openingServe.rightPlayerIndex[side]);
  assert.equal(Math.sign(openingServe.serverX()), sideSign(side), 'the opening serve starts from the right court');
}

for (const firstServer of ['near', 'far']) {
  const partnerStartsRight = new Match({
    doubles: true, firstServer, startingRightPlayer: 1,
  });
  assert.equal(partnerStartsRight.rightPlayerIndex.near, 1);
  assert.equal(partnerStartsRight.serverPlayer, partnerStartsRight.rightPlayerIndex[firstServer]);
  assert.equal(
    Math.sign(partnerStartsRight.serverX()),
    sideSign(firstServer),
    'the selected right-side player serves from the right when their team starts serving',
  );
}

const opening = new Match({ doubles: true, firstServer: 'near' });
assert.equal(opening.callout(), '0-0-2');
assert.equal(opening.serverNumber, 2);

let result = opening.rallyWon('far');
assert.equal(result.sideOut, true);
assert.equal(opening.server, 'far');
assert.equal(opening.serverNumber, 1);
assert.equal(opening.serverPlayer, 0);

const farServeX = opening.serverX();
result = opening.rallyWon('near');
assert.equal(result.sideOut, false);
assert.equal(opening.server, 'far');
assert.equal(opening.serverNumber, 2);
assert.equal(opening.serverPlayer, 1);
assert.notEqual(opening.serverX(), farServeX);
assert.deepEqual(opening.score, { near: 0, far: 0 });

result = opening.rallyWon('near');
assert.equal(result.sideOut, true);
assert.equal(opening.server, 'near');
assert.equal(opening.serverNumber, 1);
assert.equal(opening.serverPlayer, 0);

const scoring = new Match({ doubles: true, firstServer: 'near' });
scoring.rallyWon('far');
scoring.rallyWon('near');
scoring.rallyWon('near');
const initialServeX = scoring.serverX();
result = scoring.rallyWon('near');
assert.equal(result.point, true);
assert.equal(scoring.server, 'near');
assert.equal(scoring.serverNumber, 1);
assert.equal(scoring.serverPlayer, 0);
assert.equal(scoring.rightPlayerIndex.near, 1);
assert.notEqual(scoring.serverX(), initialServeX);

result = scoring.rallyWon('far');
assert.equal(result.sideOut, false);
assert.equal(scoring.serverNumber, 2);
assert.equal(scoring.serverPlayer, 1);
assert.equal(scoring.serverX(), initialServeX);

const nextGame = new Match({ doubles: true, bestOf: 3, target: 1, winBy: 1 });
assert.equal(nextGame.rallyWon('near').gameWon, 'near');
nextGame.startNextGame();
assert.equal(nextGame.server, 'far');
assert.equal(nextGame.serverNumber, 2);
assert.equal(nextGame.serverPlayer, 0);
assert.equal(nextGame.callout(), '0-0-2');
assert.deepEqual(nextGame.rightPlayerIndex, { near: 0, far: 0 });

const selectedStartingPlayer = new Match({
  doubles: true, bestOf: 3, firstServer: 'near', startingRightPlayer: 1,
});
assert.equal(selectedStartingPlayer.serverPlayer, 1);
selectedStartingPlayer.startNextGame();
assert.equal(selectedStartingPlayer.server, 'far');
assert.equal(selectedStartingPlayer.rightPlayerIndex.near, 1);
assert.equal(selectedStartingPlayer.serverPlayer, 0);
selectedStartingPlayer.startNextGame();
assert.equal(selectedStartingPlayer.server, 'near');
assert.equal(selectedStartingPlayer.rightPlayerIndex.near, 1);
assert.equal(selectedStartingPlayer.serverPlayer, 1);

const singles = new Match({ firstServer: 'near' });
assert.equal(singles.callout(), '0-0');
assert.equal(singles.rallyWon('far').sideOut, true);
assert.equal(singles.server, 'far');
assert.equal(singles.serverNumber, 1);

const game = new Game({ autoplay: false });
game.newMatch({ difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true });
game.match.server = 'far';
game.match.serverPlayer = 1;
game.match.rightPlayerIndex.far = 0;
game.match.rightPlayerIndex.near = 0;
game.placeForPoint();
assert.equal(game.match.doubles, true);
assert.equal(game.activeAthletes().length, 4);
assert.equal(game.athleteOf('near', 1).side, 'near');
assert.equal(game.athleteOf('far', 1).side, 'far');
const positions = new Map(game.spots().map(([athlete, x, z]) => [athlete, { x, z }]));
const server = game.serverAthlete();
const receiver = game.receiverAthlete();
const servingPartner = game.athleteOf(game.match.server, 1 - game.match.serverPlayer);
const receivingPartner = game.receiverPartnerAthlete();
assert.ok(Math.abs(positions.get(server).z) > COURT.halfL);
assert.ok(Math.abs(positions.get(servingPartner).z) > COURT.halfL, 'serving partner stays behind the baseline');
assert.ok(Math.abs(positions.get(receiver).z) > COURT.halfL);
assert.ok(Math.abs(positions.get(receivingPartner).z) < COURT.nvz + 0.5, 'receiving partner starts near the kitchen');
const waitingPositions = new Map(game.walkInSpots().map(([athlete, x, z]) => [athlete, { x, z }]));
assert.ok(Math.abs(waitingPositions.get(receivingPartner).x) > COURT.halfW, 'only the receiving partner waits beyond the sideline');
assert.ok(Math.abs(waitingPositions.get(receiver).x) < COURT.halfW, 'the receiver stays on the baseline, not outside the sideline');
assert.ok([...waitingPositions].filter(([athlete]) => athlete !== receivingPartner).every(([, spot]) => Math.abs(spot.x) < COURT.halfW));
// the receiver is always the player diagonal to the server (stacking only changes where partners wait)
assert.ok(Math.sign(receiver.pos.x) === -Math.sign(server.pos.x), 'receiver is diagonal to the server');
assert.ok(Math.abs(receivingPartner.pos.x) > COURT.halfW && Math.sign(receivingPartner.pos.x) !== Math.sign(receiver.pos.x), 'the partner stages beyond the far sideline from the receiver');
assert.equal(receivingPartner.moveTarget, null, 'the partner stays outside until the return is hit');

const noStackingGame = new Game({ autoplay: true });
noStackingGame.newMatch({
  difficulty: 'easy', seed: 6, doubles: true,
  stackSides: { near: 'left', far: 'left' },
});
noStackingGame.match.server = 'far';
noStackingGame.match.serverPlayer = 1;
noStackingGame.match.rightPlayerIndex.far = 0;
noStackingGame.match.rightPlayerIndex.near = 0;
noStackingGame.placeForPoint();
assert.equal(noStackingGame.stackingEnabled, false);
noStackingGame.match.serverPlayer = 0;
const rightCourtReceiver = noStackingGame.receiverAthlete();
const rightCourtPositions = new Map(noStackingGame.spots().map(([athlete, x]) => [athlete, x]));
assert.equal(rightCourtReceiver.teamIndex, noStackingGame.match.rightPlayerIndex.near);
noStackingGame.match.serverPlayer = 1;
const leftCourtReceiver = noStackingGame.receiverAthlete();
const leftCourtPositions = new Map(noStackingGame.spots().map(([athlete, x]) => [athlete, x]));
assert.equal(leftCourtReceiver.teamIndex, 1 - noStackingGame.match.rightPlayerIndex.near);
for (const teamIndex of [0, 1]) {
  const athlete = noStackingGame.athleteOf('near', teamIndex);
  assert.equal(
    Math.sign(leftCourtPositions.get(athlete)),
    Math.sign(rightCourtPositions.get(athlete)),
    'non-Pro receiving teammates stay on their assigned halves when the serve changes courts',
  );
}
const noStackPositions = new Map(noStackingGame.spots().map(([athlete, x, z]) => [athlete, { x, z }]));
const noStackServer = noStackingGame.serverAthlete();
const noStackServerPartner = noStackingGame.athleteOf('far', 1 - noStackingGame.match.serverPlayer);
const noStackReceiver = noStackingGame.receiverAthlete();
const noStackReceiverPartner = noStackingGame.receiverPartnerAthlete();
assert.notEqual(
  Math.sign(noStackPositions.get(noStackServer).x),
  Math.sign(noStackPositions.get(noStackServerPartner).x),
  'non-Pro serving teammates occupy opposite halves of the baseline',
);
assert.notEqual(
  Math.sign(noStackPositions.get(noStackReceiver).x),
  Math.sign(noStackPositions.get(noStackReceiverPartner).x),
  'non-Pro receiving teammates occupy opposite halves of the court',
);
assert.deepEqual(
  noStackingGame.walkInSpots().map(([athlete, x, z]) => [athlete.side, athlete.teamIndex, x, z]),
  noStackingGame.spots().map(([athlete, x, z]) => [athlete.side, athlete.teamIndex, x, z]),
  'non-Pro positions ignore the stored side preference and never stage a player outside',
);

const preferredReceiveGame = new Game({ autoplay: false });
preferredReceiveGame.newMatch({ difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true });
preferredReceiveGame.match.server = 'far';
preferredReceiveGame.match.serverPlayer = 0;
preferredReceiveGame.match.rightPlayerIndex.far = 0;
preferredReceiveGame.match.rightPlayerIndex.near = 0;
preferredReceiveGame.placeForPoint();
const preferredReceiver = preferredReceiveGame.receiverAthlete();
const preferredReceiverPartner = preferredReceiveGame.receiverPartnerAthlete();
const preferredReceiveTargets = new Map(
  preferredReceiveGame.walkInSpots().map(([athlete, x]) => [athlete, x]),
);
assert.ok(
  Math.abs(preferredReceiveTargets.get(preferredReceiver)) < COURT.halfW,
  'the receiver remains on court when already on their preferred side',
);
assert.ok(
  Math.abs(preferredReceiveTargets.get(preferredReceiverPartner)) > COURT.halfW,
  'the kitchen partner waits outside the sideline in every stacking receive setup',
);

const partnerReceivingGame = new Game({ autoplay: false });
partnerReceivingGame.newMatch({ difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true });
partnerReceivingGame.match.server = 'far';
partnerReceivingGame.match.serverPlayer = 0;
partnerReceivingGame.match.rightPlayerIndex.far = 0;
partnerReceivingGame.match.rightPlayerIndex.near = 1;
partnerReceivingGame.placeForPoint();
assert.equal(partnerReceivingGame.receiverAthlete().teamIndex, 1);
assert.equal(partnerReceivingGame.isAthletePlayerControlled(partnerReceivingGame.receiverAthlete()), false);
assert.ok(
  Math.abs(partnerReceivingGame.walkInSpots().find(([athlete]) =>
    athlete === partnerReceivingGame.receiverPartnerAthlete())[1]) > COURT.halfW,
  'the kitchen partner is staged outside even when the receiver is not player-controlled',
);

for (const side of ['near', 'far']) {
  for (const serverPlayer of [0, 1]) {
    const spacingGame = new Game({ autoplay: false });
    spacingGame.newMatch({
      difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true,
      stackSides: { near: 'right', far: 'right' },
    });
    spacingGame.match.server = side;
    spacingGame.match.serverPlayer = serverPlayer;
    spacingGame.match.rightPlayerIndex[side] = 1;
    const baselinePositions = new Map(spacingGame.spots().map(([athlete, x]) => [athlete, x]));
    const servingPlayer = spacingGame.serverAthlete();
    const partner = spacingGame.athleteOf(side, 1 - serverPlayer);
    assert.ok(
      Math.abs(baselinePositions.get(partner) - baselinePositions.get(servingPlayer)) >= 0.99,
      'Pro serving partners have visible baseline spacing on either team and service court',
    );
    assert.ok(
      Math.abs(baselinePositions.get(partner)) < COURT.halfW,
      'the outward-shifted partner remains inside the sideline',
    );
  }
}

const receiverPartnerBrain = game.brainOf(receivingPartner);
game.state = 'rally';
game.ref.hits = 1;
game.ref.lastHitter = game.match.server;
receiverPartnerBrain.update(1 / 60, game.time);
assert.equal(receivingPartner.moveTarget, null, 'the partner waits outside while the serve is in flight');
game.ref.hits = 2;
game.ref.lastHitter = game.match.receiver;
receiverPartnerBrain.update(1 / 60, game.time);
assert.ok(receivingPartner.moveTarget.z * receivingPartner.sgn < COURT.halfL, 'the partner walks in after the return');
assert.ok(Math.sign(receivingPartner.moveTarget.x) === Math.sign(game.preferredX(receivingPartner)), 'the partner walks to the kitchen line on their stacking side');
assert.ok(Math.abs(receivingPartner.moveTarget.x) < COURT.halfW, 'the partner walks back inside the sideline');

const serverMoveGame = new Game({ autoplay: false });
serverMoveGame.controls = { movement: 'manual', timing: 'manual', safe: false };
serverMoveGame.newMatch({
  difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true,
  stackSides: { near: 'right', far: 'right' },
});
serverMoveGame.match.server = 'near';
serverMoveGame.match.serverPlayer = 0;
serverMoveGame.match.rightPlayerIndex.near = 1;
serverMoveGame.placeForPoint();
const movingServer = serverMoveGame.serverAthlete();
const stayingPartner = serverMoveGame.athleteOf('near', 1);
assert.ok(movingServer.pos.x < 0, 'the server starts in the left service court');
assert.ok(stayingPartner.pos.x < 0, 'the partner stays on the left side');
assert.ok(Math.abs(stayingPartner.pos.z) > COURT.halfL, 'the partner stays at the baseline');
serverMoveGame.armPoint();
serverMoveGame.startServe(movingServer, {
  type: 'user', pace: 0.4, spec: 'serve', target: { x: 0, z: -5 },
});
serverMoveGame.time = movingServer.swing.contactT;
serverMoveGame.swingEvents(movingServer);
assert.ok(movingServer.moveTarget.x > 0, 'after serving, the player automatically crosses to the preferred right side');
assert.ok(movingServer.moveTarget.z * movingServer.sgn > COURT.halfL, 'the serving player stays behind the baseline');
assert.equal(stayingPartner.moveTarget, null, 'the partner does not follow the serving player across');

const rightServeGame = new Game({ autoplay: false });
rightServeGame.controls = { movement: 'manual', timing: 'manual', safe: false };
rightServeGame.newMatch({
  difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true,
  stackSides: { near: 'right', far: 'right' },
});
rightServeGame.match.server = 'near';
rightServeGame.match.serverPlayer = 0;
rightServeGame.match.rightPlayerIndex.near = 0;
rightServeGame.placeForPoint();
const rightServer = rightServeGame.serverAthlete();
const rightServingPartner = rightServeGame.athleteOf('near', 1);
assert.ok(rightServer.pos.x > 0, 'the server starts in the right service court');
assert.ok(rightServingPartner.pos.x < 0, 'the partner stays on the left baseline');
assert.ok(Math.abs(rightServingPartner.pos.z) > COURT.halfL, 'the partner remains behind the baseline');
rightServeGame.armPoint();
rightServeGame.startServe(rightServer, {
  type: 'user', pace: 0.4, spec: 'serve', target: { x: 0, z: -5 },
});
rightServeGame.time = rightServer.swing.contactT;
rightServeGame.swingEvents(rightServer);
assert.equal(rightServer.moveTarget, null, 'serving from the preferred side does not cause an unnecessary crossing');

const constraintGame = new Game({ autoplay: true });
constraintGame.newMatch({ difficulty: 'easy', seed: 6, doubles: true });
const constrainedServer = constraintGame.serverAthlete();
constraintGame.state = 'preServe';
constrainedServer.pos.x = 0;
constrainedServer.pos.z = 0;
constraintGame.constrainServer();
assert.ok(Math.abs(constrainedServer.pos.z) > COURT.halfL, 'even an AI server is kept behind the baseline');
assert.equal(Math.sign(constrainedServer.pos.x), Math.sign(constraintGame.match.serverX()), 'server stays in the legal service court');
game.stackSides.near = 'left';
const nearPartnerHome = game.brainOf(game.nearPartner).homeTarget();
assert.ok(nearPartnerHome.x > 0, 'the partner covers the side opposite the selected player side');
game.stackSides.near = 'right';
const movementGame = new Game();
movementGame.newMatch({ doubles: true, seed: 6 });
movementGame.controls = { movement: 'manual', timing: 'manual', safe: false };
movementGame.state = 'preServe';
movementGame.moveInput.x = 1;
movementGame.updateMovement(1 / 60);
assert.deepEqual(movementGame.near.input, { x: 1, z: 0 }, 'manual WASD movement remains available to override the preferred position');
const simulationGame = new Game({ autoplay: true });
simulationGame.newMatch({ difficulty: 'easy', seed: 6, doubles: true, stackingEnabled: true });
simulationGame.ref.hits = 1;
assert.equal(simulationGame.chaserFor(simulationGame.match.receiver, simulationGame.time), simulationGame.receiverAthlete());
simulationGame.ref.hits = 0;
for (
  let i = 0;
  i < 60 * 180 && (
    simulationGame.stats.rallies < 5 ||
    !simulationGame.activeAthletes().every((athlete) => athlete.lastHitT > -10)
  );
  i++
) simulationGame.update(1 / 60);
assert.ok(simulationGame.stats.rallies >= 5, 'four athletes should complete multiple rallies');
assert.ok(simulationGame.activeAthletes().every((athlete) => athlete.lastHitT > -10), 'both partners on both sides should hit the ball');

console.log('Doubles scoring rules passed');

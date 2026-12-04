// What each shot key would play right now: the same naming the real hit uses,
// fed with the contact you're heading for. Drives the key chips under the aim
// (keyboard) and the live label on a swipe (touch).
import { shotName, NET_TOP } from './shots.js';
import { ballSpeed } from './physics.js';
import { otherSide, sideSign } from './constants.js';

const SERVE_NAME = {
  drive: (attack) => (attack ? 'Power Serve' : 'Drive Serve'),
  soft: () => 'Soft Serve',
  lob: () => 'Lob Serve',
  chop: () => 'Spin Serve',
};
const DRIVE_PACE = (attack) => (attack ? 0.95 : 0.7);

// Context of the shot you're about to play, or null when it isn't your ball.
export function previewContext(game, key = game.localKey) {
  if (!game.match || game.state === 'replay' || !game.humanControlled) return null;
  const side = key.startsWith('near') ? 'near' : 'far';
  const target = game.clampAim(game.aims[key] || game.aim, side);
  if (game.humanServing(key)) return { serve: true, target };
  const ref = game.ref;
  if (game.state !== 'rally' || !ref.live || ref.lastHitter !== otherSide(side)) return null;
  const a = game.athleteOfKey(key);
  const sw = a.swing;
  if (sw && sw.hit === false && !sw.cancelled && !sw.whiff && sw.manual) return { committed: true, target };
  const plan = game.online ? game.computeIdeal(game.time, key) : game.idealContact(game.time, key);
  if (!plan) return null;
  const sgn = sideSign(side);
  return {
    serve: false, target, C: plan.C, volley: plan.b === 0, myDepth: Math.max(0, plan.ideal.z * sgn),
    inSpeed: ballSpeed(game.ball), backhand: plan.stroke.hand < 0, hits: ref.hits, dt: plan.t - 0.2 - game.time,
  };
}

export function previewName(ctx, family, attack) {
  if (!ctx) return null;
  if (ctx.serve) return SERVE_NAME[family](attack);
  const smash = family === 'drive' && ctx.C.y > 1.6 && DRIVE_PACE(attack) > 0.45;
  return shotName({
    family, attack, kind: smash ? 'smash' : ctx.volley ? 'volley' : 'ground', sol: { speed: attack ? 20 : 14 },
    target: ctx.target, myDepth: ctx.myDepth, volley: ctx.volley, C: ctx.C, inSpeed: ctx.inSpeed,
    backhand: ctx.backhand, hits: ctx.hits, reflex: false,
  });
}

// Attacking off a ball below the net is a gamble (see humanQuality).
export function previewRisk(ctx, family, attack) {
  if (!ctx || ctx.serve || !attack || family === 'soft' || family === 'lob') return 0;
  return Math.max(0, Math.min(1, (NET_TOP + 0.07 - ctx.C.y) / 0.55));
}

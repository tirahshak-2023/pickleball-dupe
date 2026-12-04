// Highlight-reel moves. They happen on their own when the situation calls for
// them (for you: your normal press; for a rival: by level and style):
//   erne    a volley taken by leaping outside the sideline next to the kitchen
//   ATP     around the post: a ball pulled wide past the post is hit back around it, low
//   dive    a low ball just out of reach is dived for: it stays alive, you're on the floor
//   tweener back to the net chasing a lob, hit between the legs
import { COURT, clamp } from './constants.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Where to land for an erne on this volley, or null when it doesn't fit.
export function erneSpot(ath, plan) {
  if (!plan || plan.b !== 0) return null;
  const C = plan.C, s = Math.sign(C.x) || 1, sgn = ath.sgn;
  const depth = C.z * sgn;
  if (Math.abs(C.x) < COURT.halfW - 0.7 || Math.abs(C.x) > COURT.halfW + 0.7) return null;
  if (depth < 0.3 || depth > COURT.nvz + 0.5 || C.y < 0.5 || C.y > 1.75) return null;
  // you have to be at the kitchen line on that side already
  if (ath.depth > 3.6 || ath.pos.x * s < COURT.halfW - 1.9) return null;
  return erneAt(C, ath);
}
// The erne has to be read early: only if you can get there before the ball.
export function erneReachable(ath, plan, now) {
  const e = erneSpot(ath, plan);
  if (!e) return null;
  const d = Math.hypot(e.x - ath.pos.x, e.z - ath.pos.z);
  return d / (ath.maxSpeed * 0.85) < plan.t - now ? e : null;
}
export function erneAt(C, ath) {
  const s = Math.sign(C.x) || 1;
  return { x: s * (COURT.halfW + 0.2), z: C.z + ath.sgn * 0.2, reach: 0 };
}

// Out of court beyond the post, close to the net, after the bounce.
export function aroundPost(C, ath, bounced) {
  return bounced && Math.abs(C.x) > COURT.postX + 0.1 && C.z * ath.sgn < 3.2 && C.y < 1.2;
}

// Close enough to dive for: just out of reach and low.
export function canDive(ath, C, posErr) {
  return !ath.diving && posErr > 1.05 && posErr <= 1.95 && C.y > 0.05 && C.y < 1.25;
}

// Running back with your back to the net, ball low after the bounce.
export function isTweener(ath, C, bounced) {
  const away = Math.abs(wrap(ath.yaw - ath.defaultYaw())) > 2.0;
  return bounced && away && C.y < 0.85 && clamp(C.z * ath.sgn, 0, 99) > 3.5;
}

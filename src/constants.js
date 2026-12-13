// Real-world dimensions in metres / kilograms / seconds.
// Increment when deterministic online simulation behavior changes.
export const ONLINE_SIMULATION_VERSION = 16;
// Online, the server has this long after the score call to serve (USA Pickleball's 10-second rule); then it is a fault.
export const SERVE_CLOCK = 10;

export const COURT = Object.freeze({
  halfW: 3.048,      // 20 ft wide
  halfL: 6.705,      // 44 ft long
  nvz: 2.134,        // 7 ft non-volley zone (kitchen)
  lineW: 0.0508,     // 2 in lines
  postX: 3.353,      // posts 12 in outside the sidelines
  netCenter: 0.864,  // 34 in at centre
  netPost: 0.914,    // 36 in at the posts
});

// Overall tempo: ball launch speeds and how fast players run and accelerate
// are scaled by this (0.85 = 15% calmer than full pro pace). Gravity, spin
// and bounces stay real, so shots carry a little more arc instead of floating.
export const PACE = 0.85;

// Outdoor pickleball: 74 mm, 26 g, 40 holes
export const BALL = Object.freeze({ r: 0.037, m: 0.026 });

export const PHYS = Object.freeze({
  g: 9.81,
  rho: 1.225,
  cd: 0.40,          // perforated ball, higher drag than a tennis ball
  liftScale: 0.8,    // Magnus effect is weaker on a perforated ball
  spinDecay: 0.25,   // 1/s
  mu: 0.42,          // ball / textured acrylic friction
  cordR: 0.012,      // net cable radius
});

export const SUBSTEP = 1 / 240;

export const netHeight = (x) => {
  const t = Math.min(1, Math.abs(x) / COURT.postX);
  return COURT.netCenter + (COURT.netPost - COURT.netCenter) * t * t;
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function seededRandom(seed) {
  let state = seed >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  random.getState = () => state;
  random.setState = (value) => { state = value >>> 0; };
  return random;
}

export const rand = (a, b, random = Math.random) => a + random() * (b - a);
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export function gauss(random = Math.random) {
  let u = 0;
  while (u === 0) u = random();
  return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random()), -3, 3);
}

// Court sides: 'near' is the human (z > 0), 'far' is the computer (z < 0).
export const sideSign = (side) => (side === 'near' ? 1 : -1);
export const otherSide = (side) => (side === 'near' ? 'far' : 'near');
export const sideOfZ = (z) => (z >= 0 ? 'near' : 'far');

export const isInCourt = (x, z) => Math.abs(x) <= COURT.halfW && Math.abs(z) <= COURT.halfL;

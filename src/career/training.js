// Career daytime activities: up to two a week (train hard, technical,
// footwork, strength, yoga, dance cardio, recovery, rest, sponsor event,
// social, practice games, ball-machine drills and sessions with staff). The
// player sees plus and minus hints as arrows, never numbers; body.js applies
// the effects (load, recovery, slow attribute change, injury exposure) and
// the staged return reads each activity's tags.
//
// Grounding: load is counted the session-RPE way (RPE x minutes, Foster et al.
// 2001, J Strength Cond Res 15:109-115). Strength training cut sports injuries
// to under a third and balance/proprioception work prevents ankle re-sprains,
// while stretching alone showed no protective effect (Lauersen et al. 2014,
// BJSM 48:871-877; d'Hooghe et al. 2020, Curr Rev Musculoskelet Med 13:281-288),
// so strength and footwork build robustness here and yoga mainly aids recovery.
// Gains fade without training (detraining: Mujika & Padilla 2000, Sports Med
// 30:79-87).

export const TRAINING = {
  MAX_PER_WEEK: 2, // daytime activities per week
  HEAVY_LOAD: 500, // session load (AU) from which an activity shows "freshness down"
  BIG_LOAD: 700, // ... and a big arrow
  RISKY_HAZARD: 0.002, // per-session injury chance from which "injury risk up" shows
  STIM_HINT: 0.25, // attribute stimulus from which a "gain" arrow shows
  STAMINA_HINT: 0.006, // stamina stimulus from which "stamina up" shows
  SPONSOR_PAY: 0, // money for a sponsor event comes from the sponsor deal (Career world)
};

// Staff sessions: the role needed and what the session is.
export const STAFF_SESSIONS = {
  'staff-coach': { role: 'coach', name: 'Session with your head coach' },
  'staff-technical': { role: 'technical', name: 'Shot work with your technical trainer' },
  'staff-strength': { role: 'strength', name: 'Strength and conditioning session' },
  'staff-analyst': { role: 'analyst', name: 'Match data review with your analyst' },
  'staff-physio': { role: 'physio', name: 'Physio session' },
  'staff-massage': { role: 'massage', name: 'Sports massage' },
  'staff-nutritionist': { role: 'nutritionist', name: 'Food plan with your nutritionist' },
  'staff-psychologist': { role: 'psychologist', name: 'Session with your sports psychologist' },
};

// The activities. rpe x minutes = load (AU). stim: attribute stimulus per
// session (body.js turns it into slow gains). hazard: chance per session of a
// time-loss injury for a rested 25-year-old; regions: where it would be.
export const DAY_ACTIVITIES = {
  'train-hard': {
    name: 'Train hard', blurb: 'A long, intense session on court and in the gym.',
    rpe: 8, minutes: 100, tags: ['hard', 'drills', 'heavy-weights'],
    stim: { speed: 0.35, accel: 0.35, power: 0.35, consistency: 0.15, stamina: 0.012 },
    shots: { drive: 0.25, volley: 0.2, smash: 0.2 }, robust: { muscle: 0.01 },
    hazard: 0.003, regions: { hamstring: 2, calf: 2, ankle: 2, knee: 2, achilles: 1, back: 1, shoulder: 1 },
    concern: { hamstring: 0.05, calf: 0.05, knee: 0.04, achilles: 0.03 }, morale: 1, mentalFatigue: 3, routine: 0.1,
  },
  technical: {
    name: 'Technical session', blurb: 'Grooving strokes: dinks, drops, drives, serves.',
    rpe: 5, minutes: 90, tags: ['drills', 'technical'], stim: { consistency: 0.45 },
    shots: { serve: 0.3, drive: 0.3, drop: 0.35, dink: 0.35, lob: 0.2, volley: 0.3, smash: 0.2 },
    hazard: 0.001, regions: { elbow: 2, shoulder: 2, wrist: 1, back: 1 }, concern: { elbow: 0.03, shoulder: 0.02 }, routine: 0.15,
  },
  footwork: {
    name: 'Footwork and agility', blurb: 'Split steps, lateral shuffles, recovery steps and balance work.',
    rpe: 7, minutes: 60, tags: ['drills', 'footwork'], stim: { speed: 0.4, accel: 0.5, consistency: 0.1, stamina: 0.006 },
    robust: { ankle: 0.02 }, hazard: 0.002, regions: { ankle: 3, calf: 2, knee: 2, achilles: 2, hamstring: 1 },
    concern: { calf: 0.03, achilles: 0.03, ankle: 0.02 }, routine: 0.15,
  },
  strength: {
    name: 'Strength and weights', blurb: 'Gym work for legs, trunk and shoulders.',
    rpe: 7, minutes: 60, tags: ['weights', 'strength'], stim: { power: 0.55, accel: 0.15 },
    robust: { muscle: 0.025 }, hazard: 0.0012, regions: { back: 3, shoulder: 2, knee: 1, wrist: 1 }, concern: { back: 0.02 }, routine: 0.15,
  },
  yoga: {
    name: 'Yoga and mobility', blurb: 'Slow mobility, breathing and balance.',
    rpe: 3, minutes: 60, tags: ['yoga', 'mobility'], stim: { consistency: 0.05 }, recovery: 6, concernRelief: 0.1, stress: -6, routine: 0.25,
  },
  'dance-cardio': {
    name: 'Dance cardio class', blurb: 'Low-impact cardio set to music.',
    rpe: 5, minutes: 60, tags: ['low-impact', 'cardio'], stim: { stamina: 0.01, accel: 0.05 }, hazard: 0.0005,
    regions: { calf: 1, ankle: 1, knee: 1 }, morale: 3, stress: -3, routine: 0.1,
  },
  recovery: {
    name: 'Recovery session', blurb: 'Pool, foam roller, stretching and an easy walk.',
    rpe: 2, minutes: 45, tags: ['recovery'], recovery: 12, concernRelief: 0.2, routine: 0.25,
  },
  rest: { name: 'Rest day', blurb: 'Nothing at all. Let the body catch up.', rpe: 0, minutes: 0, tags: ['rest'], recovery: 14, concernRelief: 0.15, stress: -4, routine: 0.1 },
  'sponsor-event': {
    name: 'Sponsor event', blurb: 'Appearances, photos and a clinic for a sponsor.',
    rpe: 2, minutes: 120, tags: ['work'], mentalFatigue: 6, stress: 2, money: TRAINING.SPONSOR_PAY, sponsor: true,
  },
  social: {
    name: 'Social day', blurb: 'Lunch, a walk, time with people you like.',
    rpe: 1, minutes: 0, tags: ['social'], morale: 5, stress: -6, people: [{ target: 'with', kind: 'social' }],
  },
  'practice-games': {
    name: 'Practice games', blurb: 'Practice sets with teammates or hitting partners.',
    rpe: 6, minutes: 75, tags: ['practice-sets'], stim: { consistency: 0.35, speed: 0.1, accel: 0.1, stamina: 0.006 },
    shots: { serve: 0.15, drive: 0.15, drop: 0.15, dink: 0.15, lob: 0.15, volley: 0.15, smash: 0.15 }, tacticGain: 2,
    hazard: 0.0025, regions: { ankle: 2, knee: 2, calf: 2, hamstring: 2, achilles: 1, back: 1, shoulder: 1, elbow: 1 },
    concern: { calf: 0.02, hamstring: 0.02, knee: 0.02 }, people: [{ target: 'teammates', kind: 'trained-together' }], routine: 0.1,
  },
  'ball-machine': {
    name: 'Ball-machine drills', blurb: 'Hundreds of repetitions of one shot.',
    rpe: 4, minutes: 60, tags: ['drills', 'ball-machine'], stim: { consistency: 0.3 },
    shots: { drive: 0.4, drop: 0.35, dink: 0.35, volley: 0.35, lob: 0.15 }, hazard: 0.0006, regions: { elbow: 2, wrist: 1, shoulder: 1 },
    concern: { elbow: 0.03 }, routine: 0.1,
  },
};

export const DAY_IDS = [...Object.keys(DAY_ACTIVITIES), ...Object.keys(STAFF_SESSIONS)];

// Hint words for the UI (arrows only).
export const DAY_HINT_WORDS = {
  speed: 'Speed', power: 'Power', skill: 'Consistency', stamina: 'Stamina', shots: 'Shots', freshness: 'Freshness',
  injury: 'Injury risk', morale: 'Morale', stress: 'Stress', fatigue: 'Mental fatigue', money: 'Money', people: 'Relationships',
  recovery: 'Recovery', tactics: 'Tactics', scouting: 'Scouting', food: 'Food', heart: 'Heartache',
};
const hint = (what, dir, big = false) => ({ what, dir, big, text: DAY_HINT_WORDS[what] });

// The effect of a staff session, adapted to an injury's return stage
// (a good trainer never makes you lift heavy in the first weeks).
function staffEffect(id, ctx) {
  const stage = ctx.stage || 0;
  const s = STAFF_SESSIONS[id];
  switch (s.role) {
    case 'coach':
      if (stage >= 1 && stage <= 3) return { rpe: 2, minutes: 60, tags: ['tactics'], tacticGain: 4, mentalFatigue: 3, people: [{ target: 'coach', kind: 'session' }] };
      return { rpe: 6, minutes: 90, tags: ['drills', 'coached'], stim: { speed: 0.2, accel: 0.2, power: 0.2, consistency: 0.4, stamina: 0.006 }, shots: { serve: 0.2, drive: 0.2, drop: 0.25, dink: 0.25, volley: 0.2 }, tacticGain: 3, hazard: 0.002, regions: { ankle: 1, knee: 1, calf: 1, hamstring: 1, shoulder: 1, elbow: 1 }, people: [{ target: 'coach', kind: 'session' }], routine: 0.15 };
    case 'technical':
      if (stage >= 1 && stage <= 3) return { rpe: 1, minutes: 45, tags: ['video'], stim: { consistency: 0.1 }, people: [{ target: 'technical', kind: 'session' }] };
      return { rpe: 5, minutes: 75, tags: ['drills', 'technical'], stim: { consistency: 0.35 }, shots: { serve: 0.35, drive: 0.35, drop: 0.35, dink: 0.35, lob: 0.25, volley: 0.35, smash: 0.25 }, technical: true, hazard: 0.0012, regions: { elbow: 2, shoulder: 1, wrist: 1 }, people: [{ target: 'technical', kind: 'session' }], routine: 0.15 };
    case 'strength':
      if (stage === 1 || stage === 2) return { rpe: 2, minutes: 45, tags: ['mobility'], recovery: 4, people: [{ target: 'strength', kind: 'session' }] };
      if (stage >= 3) return { rpe: 4, minutes: 60, tags: ['weights', 'strength', 'low-impact'], stim: { power: 0.25, stamina: 0.006 }, robust: { muscle: 0.02 }, conditioning: true, hazard: 0.0008, regions: { back: 1, knee: 1 }, people: [{ target: 'strength', kind: 'session' }] };
      return { rpe: 7, minutes: 70, tags: ['weights', 'strength'], stim: { power: 0.5, accel: 0.25, stamina: 0.01 }, robust: { muscle: 0.03, ankle: 0.01 }, conditioning: true, hazard: 0.0015, regions: { back: 2, shoulder: 1, knee: 1 }, people: [{ target: 'strength', kind: 'session' }], routine: 0.2 };
    case 'analyst':
      return { rpe: 1, minutes: 90, tags: ['film'], scouting: true, mentalFatigue: 4, people: [{ target: 'analyst', kind: 'session' }] };
    case 'physio':
      return { rpe: 1, minutes: 45, tags: stage === 6 ? ['physio', 'physio-clearance'] : ['physio'], recovery: 6, concernRelief: 0.3, people: [{ target: 'physio', kind: 'session' }], routine: 0.2 };
    case 'massage':
      return { rpe: 1, minutes: 60, tags: ['massage'], recovery: 12, concernRelief: 0.2, stress: -4, people: [{ target: 'massage', kind: 'session' }], routine: 0.15 };
    case 'nutritionist':
      return { rpe: 0, minutes: 45, tags: ['diet-plan'], nutritionPlan: true, people: [{ target: 'nutritionist', kind: 'session' }], routine: 0.15 };
    case 'psychologist':
      return { rpe: 0, minutes: 60, tags: ['mental'], stress: -12, morale: 4, heartbreak: -12, formRecovery: true, people: [{ target: 'psychologist', kind: 'session' }] };
    default:
      return { rpe: 0, minutes: 0, tags: [] };
  }
}

// The full effect of one daytime activity. ctx: { stage (current return
// stage number of the main injury, 0 if none) }. Fields: load, recovery,
// stim, shots, robust, hazard, regions, concern, concernRelief, tacticGain,
// morale, stress, mentalFatigue, heartbreak, money, tags, people, routine,
// scouting, conditioning, technical, nutritionPlan, formRecovery, sponsor.
export function dayEffect(id, ctx = {}) {
  const base = DAY_ACTIVITIES[id] ? DAY_ACTIVITIES[id] : STAFF_SESSIONS[id] ? staffEffect(id, ctx) : null;
  if (!base) return { id, load: 0, tags: [], people: [] };
  const e = JSON.parse(JSON.stringify(base));
  delete e.name;
  delete e.blurb;
  e.id = id;
  e.load = (e.rpe || 0) * (e.minutes || 0);
  e.tags = e.tags || [];
  e.people = e.people || [];
  return e;
}

// Arrows for one activity (no numbers).
export function activityHints(id, ctx = {}) {
  const e = dayEffect(id, ctx);
  const out = [];
  const st = e.stim || {};
  if ((st.speed || 0) >= TRAINING.STIM_HINT || (st.accel || 0) >= TRAINING.STIM_HINT) out.push(hint('speed', 'up'));
  if ((st.power || 0) >= TRAINING.STIM_HINT) out.push(hint('power', 'up'));
  if ((st.consistency || 0) >= TRAINING.STIM_HINT) out.push(hint('skill', 'up'));
  if ((st.stamina || 0) >= TRAINING.STAMINA_HINT) out.push(hint('stamina', 'up'));
  if (Object.values(e.shots || {}).some((v) => v >= TRAINING.STIM_HINT)) out.push(hint('shots', 'up'));
  if (e.tacticGain) out.push(hint('tactics', 'up'));
  if (e.scouting) out.push(hint('scouting', 'up'));
  if (e.nutritionPlan) out.push(hint('food', 'up'));
  if (e.load >= TRAINING.HEAVY_LOAD) out.push(hint('freshness', 'down', e.load >= TRAINING.BIG_LOAD));
  if ((e.recovery || 0) >= 10) out.push(hint('freshness', 'up', e.recovery >= 14));
  else if ((e.recovery || 0) > 0) out.push(hint('recovery', 'up'));
  if ((e.hazard || 0) >= TRAINING.RISKY_HAZARD) out.push(hint('injury', 'up'));
  else if ((e.concernRelief || 0) >= 0.15 || (e.robust?.muscle || 0) >= 0.02 || (e.robust?.ankle || 0) >= 0.02) out.push(hint('injury', 'down'));
  if ((e.morale || 0) >= 3) out.push(hint('morale', 'up'));
  if ((e.stress || 0) <= -5) out.push(hint('stress', 'down'));
  if ((e.mentalFatigue || 0) >= 5) out.push(hint('fatigue', 'up'));
  if ((e.heartbreak || 0) < 0) out.push(hint('heart', 'down'));
  if (e.people.length && e.people.some((p) => p.target === 'with' || p.target === 'teammates')) out.push(hint('people', 'up'));
  if (e.sponsor) out.push(hint('money', 'up'));
  return out;
}

// What the player may choose today. ctx: { staffRoles: [role] (staff on
// hand, personal or club), stage (return stage number), stageInfo (from
// body.returnStage, used only for physio advice), physio (a physio on staff),
// sponsor (has a sponsor deal), club (has teammates) }.
export function dayActivities(ctx = {}) {
  const roles = new Set(ctx.staffRoles || []);
  return DAY_IDS.map((id) => {
    const staff = STAFF_SESSIONS[id];
    const a = staff || DAY_ACTIVITIES[id];
    let reason = null;
    if (staff && !roles.has(staff.role)) reason = 'Nobody on your staff does this.';
    if (id === 'sponsor-event' && !ctx.sponsor) reason = 'You have no sponsor yet.';
    const e = dayEffect(id, ctx);
    const out = {
      id, name: a.name, blurb: a.blurb || '', group: staff ? 'staff' : 'day',
      hints: activityHints(id, ctx), tags: e.tags.slice(), available: !reason, reason, advice: null,
    };
    // the physio, if you have one, says what helps or hurts at this stage
    if (ctx.physio && ctx.stageInfo && !reason) {
      if (e.tags.some((t) => ctx.stageInfo.hurts.includes(t))) out.advice = 'This could set you back a stage.';
      else if (e.tags.some((t) => ctx.stageInfo.helps.includes(t))) out.advice = 'This helps at this stage of your return.';
    }
    return out;
  });
}

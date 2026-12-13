// Career body: the athlete's physical side. Ageing (a peak, then a decline),
// physical attributes that training changes slowly (speed, acceleration,
// power, consistency) and shot skills, stamina capacity that care raises and
// neglect lowers, a hidden acute:chronic workload, fatigue, burnout from
// grinding without rest, injury concerns and injuries by region and grade,
// the staged return with its setbacks, re-injury risk after a rushed return,
// careers ended by a run of severe injuries, the physio's certificate, and
// the modifiers the match reads (architecture §3.3 `mod`). Pure functions on
// a JSON-safe slice; randomness only from the seeded generator passed in.
// Injuries are never bought off: no function here takes money.
//
// Sources behind the numbers (see also training.js, food.js, evening.js):
// - Pickleball injuries: falls are the leading mechanism, fractures and
//   sprains/strains lead, upper-limb fractures dominate (wrist, falls on an
//   outstretched hand), lower-limb strains/sprains dominate the sprains, and
//   risk rises with age: Forrester 2020 (J Emerg Med 58:275-279); Weiss,
//   Dougherty & DiMaggio 2021 (Inj Epidemiol 8:34); Cheng et al. 2025
//   (Arthrosc Sports Med Rehabil 7:101067). Common injuries: ankle sprain,
//   Achilles rupture, meniscus tear, rotator cuff, lateral epicondylitis,
//   wrist fracture, eye injuries: Vitale & Liu 2020 (Curr Sports Med Rep
//   19:406-413); JAMA Ophthalmol 2025 (doi 10.1001/jamaophthalmol.2025.3577).
// - Recovery times: ankle sprain lay-off 7-18 days on average, 83-89% back
//   within 4 weeks, surgical repair median 77-105 days, previous sprain 2-5x
//   recurrence, a brace cuts re-sprains by about 70% (d'Hooghe et al. 2020,
//   Curr Rev Musculoskelet Med 13:281-288); hamstring grades 0-3: 8, 17, 22,
//   73 days (Ekstrand et al. 2012, BJSM 46:112-117); Achilles rupture return
//   about 6 months, 80% return (Zellers et al. 2016, BJSM 50:1325-1332);
//   meniscectomy 5-7 weeks, meniscal repair 4-6 months (Marigi et al. 2024,
//   Curr Rev Musculoskelet Med 17:313); rotator cuff repair 4-17 months,
//   85% return (Klouche et al. 2016, AJSM 44:1877-1887); lateral
//   epicondylitis 6-24 months natural history, 90% resolved within a year
//   (RACGP; NEJM 2023 review); acute low back pain improves within weeks,
//   recurrences common (Pengel et al. 2003, BMJ 327:323).
// - Re-injury: weekly recurrence after return is highest in week one and
//   stays raised for weeks (AFL: hamstring 12.6% in week 1, 30.6% for the
//   season; calf 23.8%; ankle 15%; Orchard & Best 2002, Clin J Sport Med
//   12:3-5).
// - Load: acute:chronic workload ratio, sweet spot about 0.8-1.3, danger
//   above 1.5 (Gabbett 2016, BJSM 50:273-280); high chronic load protects
//   (Hulin et al. 2016, BJSM 50:231-236). Used here as a hidden, illustrative
//   risk factor, not a validated predictor (see Impellizzeri et al. 2020,
//   IJSPP 15:907-913).
// - Sleep under 8 hours: 1.7x injuries (Milewski et al. 2014); overreaching
//   and overtraining (Meeusen et al. 2013, MSSE 45:186-205); slower recovery
//   with age (Fell & Williams 2008, J Aging Phys Act 16:97-115); performance
//   holds to about 35 then declines (Tanaka & Seals 2008, J Physiol 586:55-63).
// - Protection: wrist guards (Russell et al. 2007, Clin J Sport Med 17:145-150);
//   protective eyewear prevents about 90% of eye injuries (American Academy of
//   Ophthalmology); strength training cut injuries to under a third
//   (Lauersen et al. 2014, BJSM 48:871-877).
import { seededRandom } from '../constants.js';
import { dayEffect } from './training.js';
import { foodEffect } from './food.js';
import { eveningEffect } from './evening.js';
import { staffEffects, staffOn, STAFF } from './staff.js';

// ---------------------------------------------------------------- vocabulary
export const BODY_REGIONS = ['ankle', 'knee', 'calf', 'hamstring', 'achilles', 'back', 'shoulder', 'elbow', 'wrist', 'finger'];
export const IMPACT_REGIONS = ['eye']; // ball strikes only; never sent to the match (unfit while healing)
export const LEG_REGIONS = ['ankle', 'knee', 'calf', 'hamstring', 'achilles'];
export const ARM_REGIONS = ['shoulder', 'elbow', 'wrist', 'finger'];
export const GRADES = ['niggle', 'minor', 'moderate', 'severe'];
export const ATTRS = ['speed', 'accel', 'power', 'consistency'];
export const SHOT_KEYS = ['serve', 'drive', 'drop', 'dink', 'lob', 'volley', 'smash'];
export const TACTICS = ['third-shot-drop', 'reset', 'stacking', 'erne', 'atp', 'lob-defence', 'poach', 'targeting'];
const ALL_REGIONS = [...BODY_REGIONS, ...IMPACT_REGIONS];

// ---------------------------------------------------------------- tunables
export const BODY = {
  START_AGE: 22, // default age at creation
  AGE_RANGE: [16, 60], // ages a body can have
  POTENTIAL: [70, 95], // hidden ceiling of each trained attribute
  START_SHARE: [0.55, 0.72], // share of the ceiling reached at 16 and from 30 on
  START_NOISE: 4, // spread of starting attributes
  SHOT_START: [40, 56], // starting shot skills
  SPAN: { speed: 0.06, accel: 0.08, power: 0.08, consistency: 0.05, shot: 0.04 }, // match multiplier per 50 points from the middle
  MATCH_RPE: 7, // session RPE of a competitive match (load = RPE x minutes)
  LOAD_PER_EFFORT: { sprints: 0.6, longSprints: 3, reversals: 1.2, lunges: 1, dives: 6, hardStops: 0.8 }, // extra load per effort (AU)
  START_CHRONIC: 900, // chronic weekly load of a new career (AU)
  CHRONIC_FLOOR: 400, // chronic load never counts below this in the ratio
  CHRONIC_ALPHA: 0.25, // weight of the newest week in chronic load (about four weeks)
  ACUTE_CARRY: 0.5, // share of last week's load still in the acute window mid-week
  UNDERTRAINED: 600, // chronic load below this counts as undertrained (risk up)
  UNDERTRAINED_MULT: 1.15,
  ACWR_SAFE: 1.3, // above this ratio risk rises ...
  ACWR_DANGER: 1.5, // ... and faster above this
  ACWR_GAIN: 2.5, // risk added per unit of ratio between safe and danger
  ACWR_DANGER_GAIN: 2, // risk added per unit of ratio above danger
  ACWR_MAX_MULT: 2.5, // cap of the load risk factor
  HIGH_CHRONIC: 1800, // chronic load that protects when the ratio is safe
  HIGH_CHRONIC_MULT: 0.85,
  LOAD_PER_FATIGUE: 75, // load (AU) that adds one point of fatigue
  BASE_RECOVERY: 0.4, // share of fatigue cleared in an ordinary week
  RECOVERY_PER_POINT: 0.01, // extra share cleared per recovery point (sleep, rest, food)
  RECOVERY_RANGE: [0.12, 0.85], // limits of the weekly share cleared
  HOLIDAY_RECOVERY: 0.3, // extra share cleared on a holiday week
  CARE_ALPHA: 0.5, // weight of the newest week in sleep, food and routine
  SLEEP_NORMAL: 0.85, // an ordinary night's sleep quality
  SLEEP_RISK: 1.2, // injury risk added per unit of sleep below normal
  SLEEP_BONUS: 0.6, // injury risk removed per unit of sleep above normal
  NUTRITION_RISK: 0.8, // injury risk added per unit of nutrition below 0.6
  HYDRATION_RISK: 0.5, // calf and hamstring risk added per unit of hydration below 0.6
  FATIGUE_FROM: 40, // fatigue above this raises injury risk and slows the feet
  FATIGUE_RISK: 0.3, // injury risk added at full fatigue (in-match tiredness counts separately)
  FATIGUE_SPEED: 0.06, // speed lost at full fatigue
  FATIGUE_POWER: 0.04, // power lost at full fatigue
  ENDURANCE_MIN: 55, // match minutes a normal body plays before tiring
  LONG_MATCH_TIRED: 0.4, // tiredness added per hour beyond that
  TIRED_SHARE: 0.8, // tiredness added when every effort came while low on energy
  OVER_GAIN: 0.5, // each effort counts this much more per unit above the safe rate ...
  OVER_CAP: 3, // ... up to this many units above
  OVER_TIRED: 0.08, // tiredness added per unit of desperate effort above the safe rates (unit-weighted mean)
  RISK_COMPRESS: 0.7, // risk factors combine as product^this (they overlap; no runaway stacking)
  BURNOUT_FROM: 0.55, // weekly strain from which burnout builds
  BURNOUT_GAIN: 12, // burnout per unit of strain above that
  BURNOUT_GRIND: 0.08, // extra per week in a row without any rest
  BURNOUT_REST: 6, // burnout cleared by a week with rest in it
  BURNOUT_HOLIDAY: 18, // burnout cleared by a holiday week
  BURNOUT_DECAY: 2, // burnout that fades every week anyway
  OVERREACHED: 40, // burnout from which performance drops (non-functional overreaching)
  BURNT_OUT: 70, // burnout from which the physio restricts the player
  BURNOUT_RISK: 0.6, // injury risk added at full burnout
  CAP_RANGE: [0.75, 1.15], // stamina capacity limits
  CAP_RATE: 0.08, // share of the gap to the care target closed per week
  CONDITION_KEEP: 0.93, // conditioning kept each week without stamina work
  CONDITION_GAIN: 3, // conditioning per unit of stamina stimulus
  GAIN: 0.6, // attribute points per unit of training stimulus (before room, age and coach)
  GAIN_ROOM: 25, // attribute points below the ceiling for full training gains
  DETRAIN_WEEKS: 3, // weeks without stimulus before an attribute fades
  DETRAIN: 0.25, // points lost per week once fading
  INJURED_DETRAIN: 0.4, // points lost per week in the first three return stages
  ROBUST_KEEP: 0.97, // robustness kept each week without strength or footwork work
  ROBUST_MUSCLE: 0.35, // muscle and tendon injury risk removed at full robustness
  ROBUST_ANKLE: 0.3, // ankle injury risk removed at full robustness
  TACTIC_KEEP: 0.995, // tactic understanding kept per week
  // injuries
  BASE_HAZARD: { ankle: 0.0019, knee: 0.0016, calf: 0.0014, hamstring: 0.0012, achilles: 0.0007, back: 0.0014, shoulder: 0.0012, elbow: 0.0012, wrist: 0.0007, finger: 0.0005 }, // time-loss injuries per match-hour, fresh 25-year-old
  EFFORT_HAZARD: 0.0001, // time-loss injury hazard per unit of regional strain
  NIGGLE_RATIO: 2.2, // niggles per time-loss injury from the same exposure
  EYE_HAZARD: { singles: 0.0004, doubles: 0.0012 }, // ball-to-the-eye injuries per match-hour without eyewear
  CONCERN_SCALE: 200, // strain units that fill a region's concern from nothing
  CONCERN_GAIN: 3, // injury risk added at full concern (times concern squared)
  CONCERN_MILD: 0.35, // concern that shows as body language
  CONCERN_CLEAR: 0.6, // concern that shows clearly
  NIGGLE_AT: 0.7, // concern that turns into a niggle
  CONCERN_DECAY: { rest: 0.45, normal: 0.62, heavy: 0.8 }, // concern kept per week
  NIGGLE_DAYS: [4, 14], // how long a niggle lasts if handled sensibly
  NIGGLE_POWER: 0.04, // a niggle shows only as less strength ...
  NIGGLE_START: 0.02, // ... and a little less starting energy
  NIGGLE_WORSEN: 0.08, // chance per match that a played-through niggle becomes an injury
  NIGGLE_RISK: 1.6, // injury risk in a region with a niggle
  WORSEN: { 1: 0.5, 2: 0.4, 3: 0.3, 4: 0.18, 5: 0.08, 6: 0 }, // chance a match makes an unhealed injury worse, by stage
  WORSEN_LONGER: 0.25, // share of the remaining time added when played on
  HISTORY_RISK: 0.4, // risk added per earlier injury in a region (fading over a year)
  HISTORY_ANKLE: 0.7, // ... larger for ankles (2-5x recurrence)
  HISTORY_WEEKS: 52, // fade time of that history
  HISTORY_CAP: 3, // cap of the history factor
  REINJURY: { cleared: 2.5, rushed: 6 }, // extra risk just after a return (fading)
  REINJURY_WEEKS: 4, // fade time of the re-injury window
  SEVERITY_TIRED: 0.5, // grade shift per unit of tiredness
  SEVERITY_OVER: 0.15, // grade shift per unit of desperate effort
  SEVERITY_AGE: 0.02, // grade shift per year over 30
  SEVERITY_REINJURY: 0.4, // grade shift in a re-injury window
  SEVERITY_RANGE: [0.6, 3], // limits of the grade shift
  TRAINING_SEVERITY: 0.7, // training injuries are milder
  FALL_SEVERE: 1.5, // severe share of fall injuries (fractures) ...
  FALL_OLD_AGE: 50, // ... and again from this age (bone density)
  HEAL_AGE: 0.015, // recovery time added per year over 30
  STAGE_SHARE: [0.15, 0.2, 0.25, 0.2, 0.15, 0.05], // share of the recovery spent in each stage
  STAGE_BASE_SPEED: 0.6, // stage speed with nothing that helps (the catalogue times assume proper rehab)
  HELP_SPEED: 0.18, // stage speed added per helping activity (two at most)
  SETBACK_DAYS: 0.15, // share of stage one added by a setback in stage one
  STAGE6_MAX: 2, // weeks waiting for a certificate before healing anyway
  SEVERE_WINDOW: 156, // weeks in which severe injuries count as a run
  CAREER_END: { 1: 0.04, 2: 0.25, 3: 0.6, 4: 0.9 }, // chance a severe injury ends the career, by count in the window
  CAREER_END_AGE: 0.03, // extra chance per year over 30
  ACHILLES_END: 0.2, // a ruptured Achilles: about one in five never returns
  RELIEF: { niggle: 0.7, injury: 0.35 }, // share of a penalty a medical timeout takes away for a while
  RELIEF_MINUTES: 12, // how long that relief lasts in a match
  DRAIN_ADD: { niggle: 0.05, minor: 0.08, moderate: 0.14, severe: 0.25 }, // stamina drain added by any injury
  LEG_LOSS: { niggle: 0, minor: 0.08, moderate: 0.15, severe: 0.3 }, // speed lost to a leg injury (acceleration 1.2x)
  ARM_LOSS: { niggle: 0, minor: 0.08, moderate: 0.16, severe: 0.32 }, // power lost to an arm injury (control half of it)
  GRIP_ADD: { niggle: 0, minor: 0.12, moderate: 0.2, severe: 0.35 }, // grip worse with a wrist or finger injury
  FORM_QUALITY: 0.03, // contact quality per unit of form
  MORALE_QUALITY: 0.02, // contact quality at the extremes of morale
  MENTAL_QUALITY: 0.03, // contact quality lost at full mental fatigue
  HEART_QUALITY: 0.04, // contact quality lost at full heartache
  BURNOUT_QUALITY: 0.05, // contact quality lost at full burnout
  TACTIC_SHOT: 0.02, // shot quality from full understanding of a tactic
};

// Where each kind of effort loads the body (weights per region).
export const EFFORT_REGIONS = {
  sprints: { hamstring: 0.3, calf: 0.25, achilles: 0.15, ankle: 0.2, knee: 0.1 },
  longSprints: { hamstring: 0.45, calf: 0.2, achilles: 0.2, knee: 0.1, ankle: 0.05 },
  reversals: { calf: 0.3, achilles: 0.3, knee: 0.2, ankle: 0.15, hamstring: 0.05 },
  lunges: { knee: 0.4, hamstring: 0.25, back: 0.2, ankle: 0.15 },
  dives: { wrist: 0.35, shoulder: 0.25, finger: 0.15, knee: 0.1, back: 0.1, elbow: 0.05 },
  hardStops: { knee: 0.35, ankle: 0.35, achilles: 0.15, calf: 0.15 },
};
// Strain units of one effort (how dangerous it is), and the rate per hour
// that is routine; efforts above that rate count extra (doing it rarely is safe).
export const EFFORT_UNIT = { sprints: 0.15, longSprints: 1, reversals: 0.5, lunges: 0.3, dives: 2.5, hardStops: 0.2 };
export const SAFE_PER_HOUR = { sprints: 90, longSprints: 8, reversals: 30, lunges: 30, dives: 0.6, hardStops: 50 };
// Upper-body overuse from swinging, strain units per hour of play.
export const SWING_UNITS = { elbow: 0.6, shoulder: 0.5, wrist: 0.3, back: 0.3, finger: 0.1 };

// Ageing: factor rises from `rise[2]` at rise[0] to 1 at the peak, holds,
// then falls by decline[0] a year to 40, decline[1] to 55, decline[2] after.
export const AGE_CURVE = {
  speed: { rise: [16, 22, 0.9], peak: [22, 28], decline: [0.008, 0.015, 0.02] },
  accel: { rise: [16, 21, 0.9], peak: [21, 27], decline: [0.01, 0.017, 0.022] },
  power: { rise: [16, 24, 0.85], peak: [24, 30], decline: [0.008, 0.015, 0.025] },
  consistency: { rise: [16, 27, 0.85], peak: [27, 36], decline: [0.003, 0.008, 0.012] },
  stamina: { rise: [16, 23, 0.92], peak: [23, 30], decline: [0.006, 0.01, 0.015] },
  recovery: { rise: [16, 16, 1], peak: [16, 30], decline: [0.01, 0.012, 0.015] },
};
// Injury risk by age: x1 to 28, then per year.
export const AGE_RISK = { from: 28, perYear: 0.025, from2: 40, perYear2: 0.035, from3: 55, perYear3: 0.04 };
// Regions that age differently: Achilles ruptures peak in the 30s-40s,
// degenerative cuff and meniscus tears after 35, hamstrings after 30.
const REGION_AGE = {
  achilles: (a) => 1 + 0.6 * Math.max(0, 1 - Math.abs(a - 40) / 12),
  shoulder: (a) => 1 + 0.03 * Math.max(0, a - 35),
  knee: (a) => 1 + 0.02 * Math.max(0, a - 35),
  hamstring: (a) => 1 + 0.015 * Math.max(0, a - 30),
};

// The injury catalogue: diagnoses per grade, recovery weeks [min, max] to
// full clearance (all six stages), and grade weights among time-loss
// injuries. Niggles last days and need no staged return.
export const INJURY_CATALOG = {
  ankle: {
    grades: { minor: 0.6, moderate: 0.3, severe: 0.1 },
    niggle: 'Sore, stiff ankle',
    minor: [{ dx: 'Mild lateral ankle sprain (grade I)', weeks: [1, 3] }],
    moderate: [{ dx: 'Lateral ankle sprain, partial ligament tear (grade II)', weeks: [3, 6] }],
    severe: [{ dx: 'Complete ankle ligament rupture, surgical repair', weeks: [10, 15] }],
  },
  knee: {
    grades: { minor: 0.55, moderate: 0.33, severe: 0.12 },
    niggle: 'Sore patellar tendon',
    minor: [{ dx: 'Knee sprain (MCL, grade I) or bone bruise', weeks: [1, 3] }],
    moderate: [{ dx: 'Meniscus tear, partial meniscectomy', weeks: [5, 8] }],
    severe: [{ dx: 'Meniscus tear, surgical repair', weeks: [16, 26], w: 0.75 }, { dx: 'Knee ligament (ACL) rupture, reconstruction', weeks: [36, 52], w: 0.25 }],
  },
  calf: {
    grades: { minor: 0.6, moderate: 0.32, severe: 0.08 },
    niggle: 'Tight calf',
    minor: [{ dx: 'Calf strain (grade 1)', weeks: [1, 3] }],
    moderate: [{ dx: 'Calf strain (grade 2)', weeks: [3, 6] }],
    severe: [{ dx: 'Calf muscle tear (grade 3)', weeks: [8, 14] }],
  },
  hamstring: {
    grades: { minor: 0.68, moderate: 0.28, severe: 0.04 },
    niggle: 'Tight hamstring',
    minor: [{ dx: 'Hamstring strain (grade 1)', weeks: [1, 4] }],
    moderate: [{ dx: 'Hamstring strain (grade 2)', weeks: [2, 5] }],
    severe: [{ dx: 'Hamstring tear (grade 3)', weeks: [6, 19] }],
  },
  achilles: {
    grades: { minor: 0.55, moderate: 0.32, severe: 0.13 },
    niggle: 'Achilles tendon soreness',
    minor: [{ dx: 'Achilles tendinopathy flare', weeks: [2, 4] }],
    moderate: [{ dx: 'Partial Achilles tear', weeks: [6, 12] }],
    severe: [{ dx: 'Achilles tendon rupture', weeks: [20, 40] }],
  },
  back: {
    grades: { minor: 0.7, moderate: 0.25, severe: 0.05 },
    niggle: 'Stiff lower back',
    minor: [{ dx: 'Lower back muscle strain', weeks: [1, 3] }],
    moderate: [{ dx: 'Facet joint sprain or disc irritation', weeks: [3, 8] }],
    severe: [{ dx: 'Disc herniation with nerve pain', weeks: [12, 26] }],
  },
  shoulder: {
    grades: { minor: 0.6, moderate: 0.3, severe: 0.1 },
    niggle: 'Sore shoulder',
    minor: [{ dx: 'Rotator cuff tendinopathy flare', weeks: [2, 4] }],
    moderate: [{ dx: 'Partial rotator cuff tear', weeks: [6, 12] }],
    severe: [{ dx: 'Full-thickness rotator cuff tear, surgical repair', weeks: [20, 40] }],
  },
  elbow: {
    grades: { minor: 0.55, moderate: 0.35, severe: 0.1 },
    niggle: 'Aching elbow',
    minor: [{ dx: 'Lateral elbow pain flare ("pickleball elbow")', weeks: [2, 6] }],
    moderate: [{ dx: 'Lateral epicondylitis', weeks: [8, 16] }],
    severe: [{ dx: 'Chronic lateral epicondylitis with a partial tendon tear', weeks: [16, 36] }],
  },
  wrist: {
    grades: { minor: 0.55, moderate: 0.25, severe: 0.2 },
    niggle: 'Sore wrist',
    minor: [{ dx: 'Wrist sprain', weeks: [1, 3] }],
    moderate: [{ dx: 'Wrist ligament or cartilage (TFCC) injury', weeks: [4, 8] }],
    severe: [{ dx: 'Distal radius fracture from a fall', weeks: [8, 14] }],
  },
  finger: {
    grades: { minor: 0.6, moderate: 0.3, severe: 0.1 },
    niggle: 'Jammed finger',
    minor: [{ dx: 'Finger sprain', weeks: [1, 2] }],
    moderate: [{ dx: 'Finger fracture or mallet finger', weeks: [4, 8] }],
    severe: [{ dx: 'Complex finger fracture or ligament rupture, surgery', weeks: [8, 12] }],
  },
  eye: {
    grades: { minor: 0.6, moderate: 0.3, severe: 0.1 },
    niggle: null,
    minor: [{ dx: 'Corneal abrasion from a ball strike', weeks: [1, 1] }],
    moderate: [{ dx: 'Bleeding inside the eye (traumatic hyphema)', weeks: [2, 3] }],
    severe: [{ dx: 'Orbital fracture or retinal tear', weeks: [6, 12] }],
  },
};

// How much each shot leans on a region (shot quality loss per region).
const SHOT_LOAD = {
  shoulder: { serve: 1, smash: 1, lob: 0.7, drive: 0.6, volley: 0.4, drop: 0.2, dink: 0.1 },
  elbow: { drive: 1, volley: 0.8, serve: 0.6, smash: 0.6, lob: 0.4, drop: 0.4, dink: 0.3 },
  wrist: { dink: 1, drop: 1, volley: 0.8, drive: 0.6, lob: 0.5, serve: 0.4, smash: 0.4 },
  finger: { dink: 0.8, drop: 0.8, volley: 0.6, drive: 0.4, serve: 0.3, lob: 0.3, smash: 0.3 },
  back: { serve: 0.8, smash: 0.8, drive: 0.6, dink: 0.5, drop: 0.5, lob: 0.4, volley: 0.3 },
  knee: { dink: 0.5, drop: 0.5, volley: 0.2 },
  eye: { serve: 0.5, drive: 0.5, drop: 0.5, dink: 0.5, lob: 0.5, volley: 0.5, smash: 0.5 },
};
// Tactics that sharpen shots.
const TACTIC_SHOTS = { 'third-shot-drop': ['drop'], reset: ['dink', 'drop'], erne: ['volley'], atp: ['drive'], 'lob-defence': ['lob', 'smash'], poach: ['volley'], targeting: ['drive', 'dink'], stacking: [] };

// The staged return (design 9.6): what helps and what sets the player back.
export const RETURN_STAGES = [
  { stage: 1, id: 'protect', name: 'Protect', helps: ['rest', 'diet', 'sleep'], hurts: ['weights', 'drills', 'party', 'match'] },
  { stage: 2, id: 'recover', name: 'Recover', helps: ['massage', 'physio', 'yoga'], hurts: ['heavy-weights', 'match'] },
  { stage: 3, id: 'rebuild', name: 'Rebuild', helps: ['weights', 'strength', 'low-impact', 'diet-plan'], hurts: ['match', 'late-night'] },
  { stage: 4, id: 'return-drills', name: 'Return drills', helps: ['ball-machine', 'footwork'], hurts: ['match'] },
  { stage: 5, id: 'practice-games', name: 'Practice games', helps: ['practice-sets'], hurts: ['match'] },
  { stage: 6, id: 'clearance', name: 'Clearance', helps: ['physio-clearance'], hurts: [] },
];

// Protective gear (vision: braces, compression, eyewear): it lowers injury
// risk instead of boosting shots. Multipliers on a region's risk.
export const PROTECTIVE = {
  'ankle-brace': { name: 'Ankle brace', risk: { ankle: 0.6 }, previous: { ankle: 0.3 } },
  'knee-sleeve': { name: 'Knee sleeve', risk: { knee: 0.9 } },
  compression: { name: 'Calf and thigh compression', risk: { calf: 0.9, hamstring: 0.93 } },
  'wrist-guard': { name: 'Wrist guard', risk: { wrist: 0.75 } },
  'elbow-strap': { name: 'Elbow strap', concern: { elbow: 0.8 } },
  eyewear: { name: 'Protective eyewear', risk: { eye: 0.1 } },
  // shoes (career progression, 2026-12-12): old trainers raise the risk, good court shoes lower it
  'old-trainers': { name: 'Old trainers', risk: { ankle: 1.25, knee: 1.1, achilles: 1.1 }, shoes: true },
  'cushioned-shoes': { name: 'Cushioned court shoes', risk: { ankle: 0.9, knee: 0.93, achilles: 0.93 }, shoes: true },
  'pro-shoes': { name: 'Pro court shoes', risk: { ankle: 0.82, knee: 0.88, achilles: 0.88 }, shoes: true },
};

// Activities that count as rest for burnout and concern.
const REST_TAGS = ['rest', 'recovery', 'yoga', 'massage', 'sleep', 'physio'];

// ---------------------------------------------------------------- helpers
const toRng = (r) => (typeof r === 'function' ? r : seededRandom(Number.isFinite(r) ? r : 1));
const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const ewma = (old, x, a) => r4(old + (x - old) * a);
const fail = (reason, message) => ({ ok: false, reason, message });

function pickWeighted(R, entries) {
  let total = 0;
  for (const [, w] of entries) total += Math.max(0, w);
  let x = R() * total;
  for (const [v, w] of entries) {
    x -= Math.max(0, w);
    if (x < 0) return v;
  }
  return entries[entries.length - 1][0];
}

// Triangular draw on [a, b] with its mode at `mode`.
function tri(R, a, b, mode) {
  if (b <= a) return a;
  const u = R();
  const c = (mode - a) / (b - a);
  return u < c ? a + Math.sqrt(u * (b - a) * (mode - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - mode));
}

// The ageing factor of an attribute ('speed', 'accel', 'power',
// 'consistency', 'stamina' or 'recovery') at an age.
export function ageFactor(key, age) {
  const c = AGE_CURVE[key];
  if (!c) return 1;
  if (age < c.peak[0]) {
    const t = clamp((age - c.rise[0]) / Math.max(1, c.peak[0] - c.rise[0]), 0, 1);
    return lerp(c.rise[2], 1, t);
  }
  if (age <= c.peak[1]) return 1;
  let f = 1;
  const y1 = Math.min(age, 40) - c.peak[1];
  if (y1 > 0) f -= y1 * c.decline[0];
  const y2 = Math.min(age, 55) - Math.max(40, c.peak[1]);
  if (y2 > 0) f -= y2 * c.decline[1];
  const y3 = age - 55;
  if (y3 > 0) f -= y3 * c.decline[2];
  return Math.max(0.35, f);
}

export function ageRisk(age) {
  const A = AGE_RISK;
  let f = 1;
  f += Math.max(0, Math.min(age, A.from2) - A.from) * A.perYear;
  f += Math.max(0, Math.min(age, A.from3) - A.from2) * A.perYear2;
  f += Math.max(0, age - A.from3) * A.perYear3;
  return f;
}

const isLeg = (r) => LEG_REGIONS.includes(r);
const isArm = (r) => ARM_REGIONS.includes(r);
const timeLoss = (i) => i.grade !== 'niggle';

// ---------------------------------------------------------------- creation
// A new body. opts: { age, gender, npc }. rng: the seeded generator (or a seed).
export function freshBody(opts = {}, rng = null) {
  const R = toRng(rng);
  const age = clamp(Number.isFinite(opts.age) ? opts.age : BODY.START_AGE, BODY.AGE_RANGE[0], BODY.AGE_RANGE[1]);
  const share = lerp(BODY.START_SHARE[0], BODY.START_SHARE[1], clamp((age - 16) / 14, 0, 1));
  const pot = {};
  const attrs = {};
  for (const k of ATTRS) {
    pot[k] = Math.round(lerp(BODY.POTENTIAL[0], BODY.POTENTIAL[1], R()));
    attrs[k] = r3(clamp(pot[k] * share + (R() - 0.5) * 2 * BODY.START_NOISE, 20, pot[k]));
  }
  const shots = {};
  for (const k of SHOT_KEYS) shots[k] = r3(lerp(BODY.SHOT_START[0], BODY.SHOT_START[1], R()));
  const concern = {};
  for (const r of BODY_REGIONS) concern[r] = 0;
  return {
    v: 1, week: 0, age: r4(age), gender: opts.gender === 'm' ? 'm' : opts.gender === 'f' ? 'f' : null, npc: !!opts.npc,
    pot, attrs, shots, tactics: {},
    stamCap: r4(1 + (R() - 0.5) * 0.06), condition: 0.3, robust: { muscle: 0.2, ankle: 0.2 },
    care: { sleep: 0.8, nutrition: 0.55, hydration: 0.55, routine: 0.5 },
    load: { week: 0, last: BODY.START_CHRONIC, chronic: BODY.START_CHRONIC, hist: [] },
    fatigue: 15, burnout: 0, grind: 0,
    mind: { morale: 60, stress: 20, mentalFatigue: 10, form: 0, homesick: 0, heartbreak: 0 },
    concern, injuries: [], history: [], returns: {}, severe: [],
    lastStim: { speed: 0, accel: 0, power: 0, consistency: 0 },
    nextRisk: 1, protect: [], nextInjury: 1, careerOver: null,
  };
}

// ---------------------------------------------------------------- risk
function acwrOf(b) {
  const acute = Math.max(b.load.last, b.load.week + b.load.last * BODY.ACUTE_CARRY);
  return acute / Math.max(b.load.chronic, BODY.CHRONIC_FLOOR);
}

function acwrMult(b) {
  const a = acwrOf(b);
  let m = 1;
  if (a > BODY.ACWR_DANGER) m = 1 + (BODY.ACWR_DANGER - BODY.ACWR_SAFE) * BODY.ACWR_GAIN + (a - BODY.ACWR_DANGER) * BODY.ACWR_DANGER_GAIN;
  else if (a > BODY.ACWR_SAFE) m = 1 + (a - BODY.ACWR_SAFE) * BODY.ACWR_GAIN;
  else if (b.load.chronic >= BODY.HIGH_CHRONIC) m = BODY.HIGH_CHRONIC_MULT;
  if (b.load.chronic < BODY.UNDERTRAINED) m *= BODY.UNDERTRAINED_MULT;
  return Math.min(BODY.ACWR_MAX_MULT, m);
}

// The hidden whole-body risk factor and its parts (for tests and tuning;
// never shown to the player).
export function hiddenRisk(body) {
  const b = body;
  const parts = {
    load: acwrMult(b),
    sleep: 1 + Math.max(0, BODY.SLEEP_NORMAL - b.care.sleep) * BODY.SLEEP_RISK - Math.max(0, b.care.sleep - BODY.SLEEP_NORMAL) * BODY.SLEEP_BONUS,
    food: 1 + Math.max(0, 0.6 - b.care.nutrition) * BODY.NUTRITION_RISK,
    fatigue: 1 + Math.max(0, b.fatigue - BODY.FATIGUE_FROM) / (100 - BODY.FATIGUE_FROM) * BODY.FATIGUE_RISK,
    burnout: 1 + b.burnout / 100 * BODY.BURNOUT_RISK,
    age: ageRisk(b.age),
    nights: b.nextRisk || 1,
  };
  let product = 1;
  for (const v of Object.values(parts)) product *= v;
  const global = Math.pow(product, BODY.RISK_COMPRESS);
  return { global: r4(global), acwr: r3(acwrOf(b)), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, r3(v)])) };
}

function protectMult(b, r) {
  let m = 1;
  const before = b.history.some((h) => h.region === r);
  for (const id of b.protect || []) {
    const g = PROTECTIVE[id];
    if (!g) continue;
    if (before && g.previous?.[r]) m *= g.previous[r];
    else if (g.risk?.[r]) m *= g.risk[r];
  }
  return m;
}

// A region's own risk factor: concern, earlier injuries, the window after a
// return, a niggle there, protection, robustness and age.
function regionMult(b, r) {
  const c = b.concern[r] || 0;
  let m = 1 + BODY.CONCERN_GAIN * c * c;
  let hist = 0;
  for (const h of b.history) if (h.region === r) hist += (r === 'ankle' ? BODY.HISTORY_ANKLE : BODY.HISTORY_RISK) * Math.exp(-(b.week - h.week) / BODY.HISTORY_WEEKS);
  m *= 1 + Math.min(BODY.HISTORY_CAP - 1, hist);
  const ret = b.returns[r];
  if (ret) m *= 1 + (ret.rushed ? BODY.REINJURY.rushed : BODY.REINJURY.cleared) * Math.exp(-(b.week - ret.week) / BODY.REINJURY_WEEKS);
  if (b.injuries.some((i) => i.region === r && i.grade === 'niggle')) m *= BODY.NIGGLE_RISK;
  m *= protectMult(b, r);
  if (['hamstring', 'calf', 'achilles', 'back', 'shoulder', 'knee'].includes(r)) m *= 1 - BODY.ROBUST_MUSCLE * b.robust.muscle;
  if (r === 'ankle') m *= 1 - BODY.ROBUST_ANKLE * b.robust.ankle;
  if ((r === 'calf' || r === 'hamstring') && b.care.hydration < 0.6) m *= 1 + (0.6 - b.care.hydration) * BODY.HYDRATION_RISK;
  if (REGION_AGE[r]) m *= REGION_AGE[r](b.age);
  return m;
}

// ---------------------------------------------------------------- injuries
function newInjury(b, R, { region, grade, mech = null, onset = 'after', shift = 1, dx = null }) {
  const cat = INJURY_CATALOG[region];
  const id = `inj${b.nextInjury++}`;
  if (grade === 'niggle') {
    return {
      id, region, grade, dx: cat.niggle || 'Knock', mech, onset, week: b.week,
      days: Math.round(lerp(BODY.NIGGLE_DAYS[0], BODY.NIGGLE_DAYS[1], R())), observed: false, public: false, source: null,
    };
  }
  const options = cat[grade];
  const pick = options.length > 1 ? pickWeighted(R, options.map((o) => [o, o.w ?? 1])) : options[0];
  const [lo, hi] = pick.weeks;
  const weeks = tri(R, lo, hi, lo + 0.35 * (hi - lo)) * (1 + BODY.HEAL_AGE * Math.max(0, b.age - 30)) * (0.9 + 0.1 * shift);
  const days = Math.max(7, Math.round(weeks * 7));
  return {
    id, region, grade, dx: dx || pick.dx, mech, onset, week: b.week,
    days, stage: 1, progress: 0, stageDays: BODY.STAGE_SHARE.map((s) => Math.max(1, Math.round(days * s))),
    observed: onset === 'in-match', public: false, source: null, rushed: false, played: 0, setbacks: 0, worsened: 0,
    setbackWeek: null, waiting: 0,
  };
}

function gradeFor(R, region, shift, fall, age) {
  const g = INJURY_CATALOG[region].grades;
  let severe = g.severe * shift * shift;
  if (fall) severe *= BODY.FALL_SEVERE * (age >= BODY.FALL_OLD_AGE ? BODY.FALL_SEVERE : 1);
  return pickWeighted(R, [['minor', g.minor], ['moderate', g.moderate * shift], ['severe', severe]]);
}

function addToBody(b, inj) {
  // a time-loss injury replaces a niggle in the same region
  b.injuries = b.injuries.filter((i) => !(i.region === inj.region && i.grade === 'niggle' && inj.grade !== 'niggle'));
  b.injuries.push(inj);
  if (inj.grade !== 'niggle') b.concern[inj.region] = 0;
  if (inj.grade === 'severe') b.severe.push(b.week);
}

// A run of severe injuries can end a career. Returns the reason or null.
function careerCheck(b, R, inj) {
  if (inj.grade !== 'severe') return null;
  const recent = b.severe.filter((w) => b.week - w <= BODY.SEVERE_WINDOW).length;
  const table = BODY.CAREER_END;
  let p = table[Math.min(4, recent)] || 0;
  if (inj.region === 'achilles') p = 1 - (1 - p) * (1 - BODY.ACHILLES_END);
  p = Math.min(0.97, p * (1 + BODY.CAREER_END_AGE * Math.max(0, b.age - 30) / Math.max(0.01, p > 0 ? 1 : 1)));
  if (p > 0 && R() < p) {
    b.careerOver = { week: b.week, reason: recent >= 2 ? `A run of ${recent} severe injuries` : inj.dx, region: inj.region };
    return b.careerOver.reason;
  }
  return null;
}

// Make a played-on injury worse: a grade up (stage back to one) or longer.
function worsen(b, R, inj, shift) {
  inj.worsened++;
  const order = ['minor', 'moderate', 'severe'];
  const at = order.indexOf(inj.grade);
  const left = inj.days - doneDays(inj);
  if (at >= 0 && at < 2 && R() < 0.5) {
    const up = newInjury(b, R, { region: inj.region, grade: order[at + 1], mech: inj.mech, onset: 'worsened', shift });
    b.nextInjury--; // keep the same injury id
    Object.assign(inj, { grade: up.grade, dx: up.dx, days: Math.max(up.days, Math.round(left * (1 + BODY.WORSEN_LONGER))), stage: 1, progress: 0 });
    inj.stageDays = BODY.STAGE_SHARE.map((s) => Math.max(1, Math.round(inj.days * s)));
    if (inj.grade === 'severe') b.severe.push(b.week);
    return 'grade';
  }
  const extra = Math.max(3, Math.round(left * BODY.WORSEN_LONGER));
  inj.days += extra;
  inj.stageDays = BODY.STAGE_SHARE.map((s) => Math.max(1, Math.round(inj.days * s)));
  return 'longer';
}

const doneDays = (inj) => inj.stageDays.slice(0, (inj.stage || 1) - 1).reduce((t, d) => t + d, 0) + (inj.progress || 0);

const view = (i) => ({
  id: i.id, region: i.region, grade: i.grade, dx: i.dx, onset: i.onset, week: i.week, public: !!i.public,
  stage: i.grade === 'niggle' ? null : i.stage, stageName: i.grade === 'niggle' ? null : RETURN_STAGES[i.stage - 1].name,
});

// ---------------------------------------------------------------- the match
function normEffort(e) {
  const out = { sprints: 0, longSprints: 0, reversals: 0, lunges: 0, dives: 0, hardStops: 0, metres: 0, highSpeedMetres: 0 };
  if (!e) return out;
  const list = Array.isArray(e) ? e : [e];
  for (const x of list) for (const k of Object.keys(out)) out[k] += Math.max(0, Number(x?.[k]) || 0);
  return out;
}

// How tired the body is during this match (1 = fresh).
function tiredness(b, minutes, over, opts) {
  const cap = b.stamCap * ageFactor('stamina', b.age);
  let t = 1 + Math.max(0, b.fatigue - 35) / 65 * 0.9;
  t += Math.max(0, minutes - BODY.ENDURANCE_MIN * cap) / 60 * BODY.LONG_MATCH_TIRED;
  t += (Number(opts.tiredShare) || 0) * BODY.TIRED_SHARE;
  t += over * BODY.OVER_TIRED;
  return t;
}

// The match's effort log -> load, injury concerns, injuries. effort: the §3.2
// effort object (or a list of them); null when movement was automatic (then
// only minutes count). opts: { matchInjuries: [{ region, grade }] (from the
// record, already happened), tiredShare (0..1, efforts made while low on
// energy), doubles, auto, forfeited, medical (a medical timeout was taken) }.
// A plain array in place of opts is read as matchInjuries.
// Returns { body, injuries: [view], concerns: [{ region, level, sign }] }.
export function applyMatchEffort(body, effort, minutes, rng, options = {}) {
  const opts = Array.isArray(options) ? { matchInjuries: options } : (options || {});
  const b = clone(body);
  const R = toRng(rng);
  const mins = Math.max(0, Number(minutes) || 0);
  const hours = Math.max(0.05, mins / 60);
  const e = opts.auto ? normEffort(null) : normEffort(effort);
  const out = [];
  // desperate efforts above the routine rate count extra
  let overSum = 0;
  let unitSum = 0;
  const eff = {};
  for (const k of Object.keys(EFFORT_UNIT)) {
    const over = Math.min(BODY.OVER_CAP, Math.max(0, e[k] / hours - SAFE_PER_HOUR[k]) / SAFE_PER_HOUR[k]);
    overSum += over * EFFORT_UNIT[k];
    unitSum += EFFORT_UNIT[k];
    eff[k] = e[k] * (1 + BODY.OVER_GAIN * over);
  }
  overSum /= unitSum; // how far above routine the efforts were, weighted by danger
  const tf = tiredness(b, mins, overSum, opts);
  // load
  let extra = 0;
  for (const k of Object.keys(BODY.LOAD_PER_EFFORT)) extra += e[k] * BODY.LOAD_PER_EFFORT[k];
  const au = mins * BODY.MATCH_RPE + extra * tf;
  // regional strain this match
  const strain = {};
  const fallShare = {};
  for (const r of BODY_REGIONS) strain[r] = (SWING_UNITS[r] || 0) * hours;
  for (const k of Object.keys(EFFORT_REGIONS)) {
    for (const [r, w] of Object.entries(EFFORT_REGIONS[k])) {
      const u = eff[k] * w * EFFORT_UNIT[k] * tf;
      strain[r] += u;
      if (k === 'dives') fallShare[r] = (fallShare[r] || 0) + u;
    }
  }
  // hazards (before this match's load changes the ratio)
  const risk = hiddenRisk(b).global;
  const haz = {};
  let total = 0;
  for (const r of BODY_REGIONS) {
    haz[r] = (BODY.BASE_HAZARD[r] * hours * (1 + (tf - 1) * 0.5) + BODY.EFFORT_HAZARD * strain[r]) * risk * regionMult(b, r);
    total += haz[r];
  }
  b.load.week = r3(b.load.week + au);
  b.fatigue = r3(clamp(b.fatigue + au / BODY.LOAD_PER_FATIGUE, 0, 100));
  // concern builds where the strain went
  const careFactor = 1 + Math.max(0, 0.7 - b.care.sleep) + Math.max(0, 0.6 - b.care.nutrition);
  for (const r of BODY_REGIONS) {
    let gain = strain[r] / BODY.CONCERN_SCALE * careFactor;
    for (const id of b.protect || []) if (PROTECTIVE[id]?.concern?.[r]) gain *= PROTECTIVE[id].concern[r];
    b.concern[r] = r4(clamp(b.concern[r] + gain * (1 - b.concern[r]), 0, 1));
  }
  // the match's own recorded injuries come first (they happened on court)
  const recorded = new Set();
  for (const mi of opts.matchInjuries || []) {
    if (!ALL_REGIONS.includes(mi.region) || !GRADES.includes(mi.grade)) continue;
    recorded.add(mi.region);
    const have = b.injuries.find((i) => i.region === mi.region);
    if (have && GRADES.indexOf(have.grade) >= GRADES.indexOf(mi.grade)) continue;
    const inj = newInjury(b, R, { region: mi.region, grade: mi.grade, onset: 'in-match' });
    addToBody(b, inj);
    careerCheck(b, R, inj);
    out.push(view(inj));
  }
  // playing on existing injuries: a setback, and they may get worse
  for (const inj of b.injuries) {
    if (inj.week === b.week && out.some((x) => x.id === inj.id)) continue;
    if (inj.grade === 'niggle') {
      if (opts.medical) inj.observed = true;
      inj.days += 3;
      const p = BODY.NIGGLE_WORSEN * (1 + strain[inj.region] / 8) * tf * (opts.medical ? 0.8 : 1);
      if (!opts.forfeited || mins > 0) {
        if (R() < p) {
          const g = gradeFor(R, inj.region, 1, (fallShare[inj.region] || 0) > strain[inj.region] / 2, b.age);
          const up = newInjury(b, R, { region: inj.region, grade: g, onset: 'worsened', mech: 'played through a niggle' });
          inj.replaceWith = up;
        }
      }
      continue;
    }
    if (inj.stage <= 5) {
      inj.played++;
      inj.rushed = true;
      const p = BODY.WORSEN[inj.stage] * (1 + strain[inj.region] * 0.02) * tf;
      if (R() < p) {
        const how = worsen(b, R, inj, tf);
        out.push({ ...view(inj), worsened: how });
      }
      if (inj.stage > 1) inj.stage--;
      inj.progress = 0;
      inj.setbacks++;
      inj.setbackWeek = b.week;
    }
  }
  for (const inj of b.injuries.filter((i) => i.replaceWith)) {
    const up = inj.replaceWith;
    delete inj.replaceWith;
    addToBody(b, up);
    careerCheck(b, R, up);
    out.push(view(up));
  }
  // a new injury from this match
  if (R() < 1 - Math.exp(-total)) {
    const region = pickWeighted(R, BODY_REGIONS.map((r) => [r, haz[r]]));
    const busy = b.injuries.some((i) => i.region === region && timeLoss(i)) || recorded.has(region);
    if (!busy) {
      const ret = b.returns[region];
      const reinj = ret && b.week - ret.week <= BODY.REINJURY_WEEKS * 2 ? BODY.SEVERITY_REINJURY : 0;
      const shift = clamp(1 + (tf - 1) * BODY.SEVERITY_TIRED + overSum * BODY.SEVERITY_OVER + Math.max(0, b.age - 30) * BODY.SEVERITY_AGE + reinj, BODY.SEVERITY_RANGE[0], BODY.SEVERITY_RANGE[1]);
      const fall = (fallShare[region] || 0) > strain[region] / 2;
      const grade = gradeFor(R, region, shift, fall, b.age);
      const inj = newInjury(b, R, { region, grade, mech: fall ? 'fall' : 'effort', onset: 'after', shift });
      if (reinj) inj.reinjury = true;
      addToBody(b, inj);
      careerCheck(b, R, inj);
      out.push(view(inj));
    }
  }
  // a niggle
  if (R() < 1 - Math.exp(-total * BODY.NIGGLE_RATIO)) {
    const region = pickWeighted(R, BODY_REGIONS.map((r) => [r, haz[r]]));
    if (!b.injuries.some((i) => i.region === region)) {
      const inj = newInjury(b, R, { region, grade: 'niggle', onset: 'after' });
      addToBody(b, inj);
      out.push(view(inj));
    }
  }
  // a ball to the eye (rare; protective eyewear prevents most)
  const eye = (opts.doubles ? BODY.EYE_HAZARD.doubles : BODY.EYE_HAZARD.singles) * hours * protectMult(b, 'eye');
  if (R() < eye && !b.injuries.some((i) => i.region === 'eye')) {
    const inj = newInjury(b, R, { region: 'eye', grade: gradeFor(R, 'eye', 1, false, b.age), mech: 'ball strike', onset: 'in-match' });
    addToBody(b, inj);
    out.push(view(inj));
  }
  // forfeiting makes an injury known (it stops getting worse: no more minutes)
  if (opts.forfeited) for (const inj of b.injuries) if (timeLoss(inj) && !inj.public) { inj.public = true; inj.source = 'forfeit'; }
  if (opts.medical) for (const inj of b.injuries) inj.observed = true;
  return { body: b, injuries: out, concerns: concernsOf(b) };
}

const SIGNS = { leg: 'stretches and holds the leg between points', arm: 'shakes out and holds the arm', back: 'stretches the back between points' };
function concernsOf(b) {
  const out = [];
  for (const r of BODY_REGIONS) {
    const c = b.concern[r];
    if (c < BODY.CONCERN_MILD) continue;
    out.push({ region: r, level: c >= BODY.CONCERN_CLEAR ? 'clear' : 'mild', sign: isLeg(r) ? SIGNS.leg : isArm(r) ? SIGNS.arm : SIGNS.back });
  }
  return out;
}

// Add an injury from outside a match (a story event, a training accident the
// world rolled, or a recorded in-match injury handled separately).
// inj: { region, grade, onset, mech }. Returns { body, injury }.
export function addInjury(body, inj, rng = null) {
  const b = clone(body);
  const R = toRng(rng);
  if (!ALL_REGIONS.includes(inj.region) || !GRADES.includes(inj.grade)) return { ...fail('bad-injury', 'Unknown region or grade.'), body: b, injury: null };
  const made = newInjury(b, R, { region: inj.region, grade: inj.grade, onset: inj.onset || 'story', mech: inj.mech || null });
  addToBody(b, made);
  careerCheck(b, R, made);
  return { ok: true, body: b, injury: view(made) };
}

// An injury becomes public (forfeit, ruled out of a tournament, media).
export function makeInjuryPublic(body, idOrRegion, source = 'media') {
  const b = clone(body);
  const inj = b.injuries.find((i) => i.id === idOrRegion || i.region === idOrRegion);
  if (!inj) return { body: b, injury: null };
  if (inj.grade === 'niggle') return { body: b, injury: null }; // a niggle played through is never announced
  inj.public = true;
  inj.source = source;
  return { body: b, injury: view(inj) };
}

// The public record, for an opponent's analyst.
export const publicInjuries = (body) => body.injuries.filter((i) => i.public).map((i) => ({ region: i.region, grade: i.grade, week: i.week, source: i.source }));

// Protective gear worn (ids of PROTECTIVE). Returns { body }.
export function setProtection(body, items = []) {
  const b = clone(body);
  b.protect = (items || []).filter((id) => PROTECTIVE[id]);
  return { body: b };
}

// ---------------------------------------------------------------- modifiers
function penalties(b, reliefId = null) {
  const age = b.age;
  const m = b.mind;
  const effA = (k) => clamp(b.attrs[k] * ageFactor(k, age), 0, 100);
  const tiredLeg = Math.max(0, b.fatigue - BODY.FATIGUE_FROM) / (100 - BODY.FATIGUE_FROM);
  let speed = (1 + (effA('speed') - 50) / 50 * BODY.SPAN.speed) * (1 - BODY.FATIGUE_SPEED * tiredLeg);
  let accel = (1 + (effA('accel') - 50) / 50 * BODY.SPAN.accel) * (1 - BODY.FATIGUE_SPEED * tiredLeg);
  let power = (1 + (effA('power') - 50) / 50 * BODY.SPAN.power) * (1 - BODY.FATIGUE_POWER * tiredLeg);
  let quality = 1 + (effA('consistency') - 50) / 50 * BODY.SPAN.consistency + BODY.FORM_QUALITY * m.form
    + BODY.MORALE_QUALITY * clamp((m.morale - 55) / 45, -1, 1) - BODY.MENTAL_QUALITY * m.mentalFatigue / 100
    - BODY.HEART_QUALITY * m.heartbreak / 100 - (b.burnout >= BODY.OVERREACHED ? BODY.BURNOUT_QUALITY * b.burnout / 100 : 0);
  const stam = b.stamCap * ageFactor('stamina', age) * (1 - 0.15 * b.burnout / 100) * (1 - 0.25 * Math.max(0, 0.6 - b.care.hydration));
  let drain = 1 / Math.max(0.5, stam);
  const recovery = clamp(1 + 0.3 * (b.care.sleep - 0.75) + 0.2 * (b.care.nutrition - 0.6) + 0.1 * (b.care.hydration - 0.6), 0.8, 1.2) * Math.sqrt(ageFactor('recovery', age));
  let grip = 1;
  let startEnergy = 1 - Math.max(0, b.fatigue - 35) / 65 * 0.35 - b.burnout / 100 * 0.1;
  const shotQuality = {};
  for (const k of SHOT_KEYS) shotQuality[k] = 1 + (b.shots[k] - 50) / 50 * BODY.SPAN.shot;
  for (const [t, v] of Object.entries(b.tactics)) for (const k of TACTIC_SHOTS[t] || []) shotQuality[k] += BODY.TACTIC_SHOT * v / 100;
  for (const inj of b.injuries) {
    const g = inj.grade;
    const r = inj.region;
    const keep = inj.id === reliefId ? 1 - (g === 'niggle' ? BODY.RELIEF.niggle : BODY.RELIEF.injury) : 1;
    drain *= 1 + BODY.DRAIN_ADD[g] * keep;
    if (g === 'niggle') { power *= 1 - BODY.NIGGLE_POWER * keep; startEnergy -= BODY.NIGGLE_START * keep; continue; }
    const leg = BODY.LEG_LOSS[g] * keep;
    const arm = BODY.ARM_LOSS[g] * keep;
    if (isLeg(r)) { speed *= 1 - leg; accel *= 1 - leg * 1.2; }
    else if (isArm(r)) { power *= 1 - arm; quality *= 1 - arm * 0.5; if (r === 'wrist' || r === 'finger') grip += BODY.GRIP_ADD[g] * keep; }
    else if (r === 'back') { speed *= 1 - leg * 0.5; accel *= 1 - leg * 0.5; power *= 1 - arm * 0.6; }
    else if (r === 'eye') quality *= 1 - arm * 0.6;
    for (const k of SHOT_KEYS) shotQuality[k] *= 1 - arm * 0.6 * (SHOT_LOAD[r]?.[k] || 0);
  }
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r3(v)]));
  return {
    speed: r3(speed), accel: r3(accel), power: r3(power), quality: r3(quality), drain: r3(drain), recovery: r3(recovery),
    grip: r3(grip), startEnergy: r3(clamp(startEnergy, 0.6, 1)), shotQuality: round(shotQuality),
  };
}

// The match modifiers (architecture §3.3 `mod`) for this body now. Extra
// optional keys the match may use: risk (whole-body injury susceptibility),
// regionRisk (per region), sore (regions with a visible concern, for body
// language), medical (the relief a medical timeout gives for RELIEF_MINUTES:
// the same keys with the worst injury's penalty eased, or null).
export function matchModifiers(body) {
  const b = body;
  const base = penalties(b);
  const risk = hiddenRisk(b).global;
  const regionRisk = {};
  for (const r of BODY_REGIONS) regionRisk[r] = r3(regionMult(b, r));
  const maxRegion = Math.max(...Object.values(regionRisk));
  const worst = b.injuries.filter((i) => BODY_REGIONS.includes(i.region))
    .sort((x, y) => GRADES.indexOf(y.grade) - GRADES.indexOf(x.grade) || (x.id < y.id ? -1 : 1))[0] || null;
  let medical = null;
  if (worst) {
    const eased = penalties(b, worst.id);
    medical = { ...eased, region: worst.region, minutes: BODY.RELIEF_MINUTES };
  }
  return {
    ...base,
    strain: r3(clamp(risk * Math.sqrt(maxRegion), 0.7, 2.5)),
    injuries: b.injuries.filter((i) => BODY_REGIONS.includes(i.region)).map((i) => ({ region: i.region, grade: i.grade })),
    risk: r3(risk), regionRisk, sore: concernsOf(b).map((c) => c.region), medical,
  };
}

// ---------------------------------------------------------------- the week
function mergeNumbers(list, key) {
  return list.reduce((t, x) => t + (Number(x?.[key]) || 0), 0);
}

// One week of the body. Two call shapes are accepted:
//   bodyWeek(body, plan, staff, rng) with plan = { day: [id, id], evening: id,
//     food: [id], travelling, hot, holiday, canteen, partnerPlays, mind, age };
//     staff = the staff slice (or null);
//   bodyWeek(body, week, rng) with the effects already worked out (the Career
//     world's life adapter): week = { day: [dayEffect], evening: eveningEffect
//     | null, food: foodEffect, staff: staffEffects(...), mind, age }.
// mind (optional): { morale, form, heartbreak, stress } changes from the week's
// people. age (optional): the athlete's age if the world keeps it (never
// lowers the body's own age). Matches are applied with applyMatchEffort (before
// or after this call; a match's setback is honoured either way).
// Returns { body, report, events }.
export function bodyWeek(body, plan = {}, staffOrRng = null, rng = null) {
  let staff = staffOrRng;
  let gen = rng;
  if (typeof staffOrRng === 'function' || typeof staffOrRng === 'number') { gen = staffOrRng; staff = null; }
  const b = clone(body);
  const R = toRng(gen);
  const sfx = plan.staff && typeof plan.staff === 'object' && 'trainGain' in plan.staff ? plan.staff : staffEffects(staff);
  if (plan.mind) applyMindTo(b, plan.mind);
  if (Number.isFinite(plan.age)) b.age = r4(clamp(Math.max(b.age, plan.age), BODY.AGE_RANGE[0], BODY.AGE_RANGE[1]));
  const before = { fatigue: b.fatigue, stamCap: b.stamCap, attrs: { ...b.attrs }, morale: b.mind.morale, form: b.mind.form, burnout: b.burnout };
  const main = mainInjury(b);
  // a day-by-day week (week-plan.js) passes its compiled sessions with plan.sessions; otherwise two picks
  const days = (plan.day || []).slice(0, plan.sessions || 2).map((d) => (typeof d === 'string' ? dayEffect(d, { stage: main ? main.stage : 0 }) : { ...d, tags: d?.tags || [] }));
  const eve = plan.evening && typeof plan.evening === 'object' ? { tags: [], ...plan.evening } : eveningEffect(plan.evening || null, { travelling: !!plan.travelling, partnerPlays: !!plan.partnerPlays });
  const trainLoad = mergeNumbers(days, 'load');
  const food = plan.food && !Array.isArray(plan.food) && typeof plan.food === 'object' ? { tags: [], money: 0, ...plan.food } : foodEffect(plan.food || [], {
    load: b.load.week + trainLoad, injured: !!main, strength: days.some((d) => d.tags.includes('strength')), hot: !!plan.hot,
    travelling: !!plan.travelling, canteen: !!plan.canteen, nutrition: sfx.nutrition, nutritionist: sfx.nutritionist,
    nutritionPlan: days.some((d) => d.nutritionPlan),
  });
  if (!Number.isFinite(food.nutrition)) food.nutrition = b.care.nutrition;
  if (!Number.isFinite(food.hydration)) food.hydration = b.care.hydration;
  if (!Number.isFinite(food.recovery)) food.recovery = 0;
  const tags = new Set([...days.flatMap((d) => d.tags), ...(eve.tags || []), ...food.tags]);
  if (plan.holiday) tags.add('rest');
  const restful = REST_TAGS.some((t) => tags.has(t)) || !!plan.holiday;
  const report = { hints: [], feel: [], injuries: [], stages: [], recovered: [], money: mergeNumbers(days, 'money') + (eve.money || 0) + food.money, burnout: 'none', scouting: days.some((d) => d.scouting) || !!eve.scouting, tactics: 0 };

  // care: sleep, food, routine
  b.care.sleep = ewma(b.care.sleep, eve.sleep ?? BODY.SLEEP_NORMAL, BODY.CARE_ALPHA);
  b.care.nutrition = ewma(b.care.nutrition, food.nutrition, BODY.CARE_ALPHA);
  b.care.hydration = ewma(b.care.hydration, food.hydration, BODY.CARE_ALPHA);
  const weekLoad = b.load.week + trainLoad;
  const ratio = weekLoad / Math.max(b.load.chronic, BODY.CHRONIC_FLOOR);
  const routine = clamp(mergeNumbers(days, 'routine') + ((eve.sleep ?? BODY.SLEEP_NORMAL) >= BODY.SLEEP_NORMAL ? 0.2 : 0) + (ratio >= 0.6 && ratio <= BODY.ACWR_SAFE ? 0.2 : 0) + (food.nutrition >= 0.6 ? 0.15 : 0), 0, 1);
  b.care.routine = ewma(b.care.routine, routine, BODY.CARE_ALPHA);

  // fatigue: matches added theirs already; training adds now; recovery clears a share
  const recPts = mergeNumbers(days, 'recovery') + (eve.recovery || 0) + food.recovery;
  let rate = clamp(BODY.BASE_RECOVERY + BODY.RECOVERY_PER_POINT * recPts + (plan.holiday ? BODY.HOLIDAY_RECOVERY : 0), BODY.RECOVERY_RANGE[0], BODY.RECOVERY_RANGE[1]);
  rate = clamp(rate * sfx.fatigueRecovery * ageFactor('recovery', b.age), BODY.RECOVERY_RANGE[0], BODY.RECOVERY_RANGE[1]);
  b.fatigue = r3(clamp(b.fatigue * (1 - rate) + trainLoad / BODY.LOAD_PER_FATIGUE, 0, 100));

  // load: the acute:chronic bookkeeping
  const chronicBefore = b.load.chronic;
  b.load.chronic = r3(b.load.chronic + (weekLoad - b.load.chronic) * BODY.CHRONIC_ALPHA);
  b.load.last = r3(weekLoad);
  b.load.week = 0;
  b.load.hist.push(r3(weekLoad));
  while (b.load.hist.length > 8) b.load.hist.shift();

  // mind
  const m = b.mind;
  m.morale = clamp(m.morale + mergeNumbers(days, 'morale') + (eve.morale || 0), 0, 100);
  m.morale = r3(clamp(m.morale + (55 - m.morale) * 0.12 - b.burnout / 25 - m.heartbreak / 30 - m.homesick / 40, 0, 100));
  m.stress = r3(clamp((m.stress + mergeNumbers(days, 'stress') + (eve.stress || 0) + (ratio > BODY.ACWR_SAFE ? 3 : 0)) * 0.8 - (restful ? 4 : 0), 0, 100));
  m.mentalFatigue = r3(clamp((m.mentalFatigue + mergeNumbers(days, 'mentalFatigue') + (eve.mentalFatigue || 0)) * (restful ? 0.45 : 0.6), 0, 100));
  const formKeep = m.form < 0 ? clamp(0.8 - 0.25 * (sfx.psych - 1), 0.5, 0.8) : 0.8;
  m.form = r3(clamp(m.form * formKeep + (eve.form || 0) - m.heartbreak / 400 + (days.some((d) => d.formRecovery) && m.form < 0 ? 0.05 : 0), -1, 1));
  let heal = 5 + (restful ? 3 : 0) + (tags.has('social') || plan.evening === 'quiet-night' ? 3 : 0) + (tags.has('technical') || tags.has('ball-machine') ? 3 : 0) - mergeNumbers(days, 'heartbreak');
  heal *= sfx.psych;
  m.heartbreak = r3(clamp(m.heartbreak - heal, 0, 100));
  m.homesick = r3(clamp(m.homesick + (plan.travelling ? 8 : -5) + (eve.homesick || 0), 0, 100));

  // burnout: grinding without rest
  const strainWeek = b.fatigue / 100 + m.mentalFatigue / 200 + m.stress / 300 + (ratio > BODY.ACWR_SAFE ? 0.15 : 0);
  b.grind = !restful && weekLoad > 0.9 * chronicBefore ? b.grind + 1 : 0;
  b.burnout = r3(clamp(b.burnout + Math.max(0, strainWeek - BODY.BURNOUT_FROM) * BODY.BURNOUT_GAIN * (1 + BODY.BURNOUT_GRIND * b.grind)
    - (restful ? BODY.BURNOUT_REST : 0) - (plan.holiday ? BODY.BURNOUT_HOLIDAY : 0) - BODY.BURNOUT_DECAY, 0, 100));
  report.burnout = b.burnout >= BODY.BURNT_OUT ? 'burnt-out' : b.burnout >= BODY.OVERREACHED ? 'overreached' : 'none';

  // stamina capacity from care and conditioning
  const stamStim = days.reduce((t, d) => t + (d.stim?.stamina || 0) * (d.conditioning ? sfx.conditioning : 1), 0) * sfx.conditioning;
  b.condition = r4(clamp(b.condition * BODY.CONDITION_KEEP + stamStim * BODY.CONDITION_GAIN, 0, 1));
  const target = 1 + 0.1 * (b.care.routine - 0.5) + 0.08 * (b.care.nutrition - 0.6) + 0.06 * (b.care.sleep - 0.7)
    + 0.04 * (b.care.hydration - 0.6) + 0.08 * (b.condition - 0.3) - 0.0015 * b.burnout;
  b.stamCap = r4(clamp(b.stamCap + (target - b.stamCap) * BODY.CAP_RATE, BODY.CAP_RANGE[0], BODY.CAP_RANGE[1]));

  // attributes, shots, tactics, robustness
  const train = trainability(b.age);
  const stim = { speed: 0, accel: 0, power: 0, consistency: 0 };
  for (const d of days) for (const k of ATTRS) stim[k] += d.stim?.[k] || 0;
  stim.power *= sfx.conditioning;
  for (const k of ATTRS) {
    if (stim[k] > 0) {
      const room = clamp((b.pot[k] - b.attrs[k]) / BODY.GAIN_ROOM, 0.03, 1.2);
      b.attrs[k] = r3(Math.min(b.pot[k], b.attrs[k] + BODY.GAIN * stim[k] * room * train * sfx.trainGain));
      b.lastStim[k] = b.week;
    } else if (b.week - (b.lastStim[k] || 0) >= BODY.DETRAIN_WEEKS) {
      b.attrs[k] = r3(Math.max(20, b.attrs[k] - BODY.DETRAIN));
    }
  }
  for (const d of days) {
    for (const [k, v] of Object.entries(d.shots || {})) {
      const focus = d.technical && sfx.shotFocus.includes(k) ? 1.5 : 1;
      const gain = v * (d.technical ? sfx.shotGain : 1) * focus * train * clamp((95 - b.shots[k]) / 30, 0.05, 1);
      b.shots[k] = r3(Math.min(95, b.shots[k] + gain));
    }
    if (d.tacticGain) report.tactics += d.tacticGain;
    b.robust.muscle = r4(clamp(b.robust.muscle + (d.robust?.muscle || 0) * sfx.conditioning, 0, 1));
    b.robust.ankle = r4(clamp(b.robust.ankle + (d.robust?.ankle || 0), 0, 1));
  }
  if (eve.tactic) report.tactics += eve.tactic.gain * (1 + sfx.plan * 0.5);
  if (report.tactics > 0) {
    const t = plan.tactic && TACTICS.includes(plan.tactic) ? plan.tactic : weakestTactic(b);
    b.tactics[t] = r3(Math.min(100, (b.tactics[t] || 0) + report.tactics));
  }
  for (const t of Object.keys(b.tactics)) b.tactics[t] = r3(b.tactics[t] * BODY.TACTIC_KEEP);
  b.robust.muscle = r4(b.robust.muscle * BODY.ROBUST_KEEP);
  b.robust.ankle = r4(b.robust.ankle * BODY.ROBUST_KEEP);

  // concerns: rest lets them settle; heavy weeks keep them
  const keepC = restful ? BODY.CONCERN_DECAY.rest : ratio > BODY.ACWR_SAFE ? BODY.CONCERN_DECAY.heavy : BODY.CONCERN_DECAY.normal;
  const relief = clamp(mergeNumbers(days, 'concernRelief'), 0, 0.6);
  for (const r of BODY_REGIONS) {
    let c = b.concern[r] * keepC * (1 - relief);
    for (const d of days) c += d.concern?.[r] || 0;
    b.concern[r] = r4(clamp(c, 0, 1));
  }

  // training injuries
  const risk = hiddenRisk(b).global;
  for (const d of days) {
    if (!d.hazard || !d.regions) continue;
    const regs = Object.entries(d.regions).map(([r, w]) => [r, w * regionMult(b, r)]);
    const avg = regs.reduce((t, [, w]) => t + w, 0) / Math.max(1, Object.values(d.regions).reduce((t, w) => t + w, 0));
    if (R() < 1 - Math.exp(-d.hazard * risk * avg)) {
      const region = pickWeighted(R, regs);
      if (!b.injuries.some((i) => i.region === region && timeLoss(i))) {
        const inj = newInjury(b, R, { region, grade: gradeFor(R, region, BODY.TRAINING_SEVERITY, false, b.age), onset: 'training', mech: d.id });
        addToBody(b, inj);
        careerCheck(b, R, inj);
        report.injuries.push(view(inj));
      }
      break;
    }
  }

  // the staged return
  const stageSpeedBase = BODY.STAGE_BASE_SPEED + (b.care.nutrition - 0.6) * 0.3 + (b.care.sleep - 0.8) * 0.4 - b.burnout / 200;
  const physio = sfx.physio > 0;
  for (const inj of b.injuries.filter(timeLoss)) {
    if (inj.setbackWeek === b.week) { report.stages.push({ id: inj.id, region: inj.region, kind: 'setback', to: inj.stage, why: 'You played a match before you were ready.' }); continue; }
    const st = RETURN_STAGES[inj.stage - 1];
    const hurt = st.hurts.find((t) => tags.has(t));
    if (hurt) {
      const from = inj.stage;
      if (inj.stage > 1) inj.stage--;
      else { const add = Math.max(2, Math.round(inj.stageDays[0] * BODY.SETBACK_DAYS)); inj.stageDays[0] += add; inj.days += add; }
      inj.progress = 0;
      inj.setbacks++;
      report.stages.push({ id: inj.id, region: inj.region, kind: 'setback', from, to: inj.stage, why: SETBACK_WHY[hurt] || 'Too much, too soon.' });
      continue;
    }
    if (inj.stage === 6) {
      if (physio || tags.has('physio-clearance')) { clearInjury(b, inj, true); report.recovered.push({ ...view(inj), certified: true }); continue; }
      inj.waiting++;
      if (inj.waiting >= BODY.STAGE6_MAX) { clearInjury(b, inj, false); report.recovered.push({ ...view(inj), certified: false }); }
      continue;
    }
    const helps = st.helps.filter((t) => tags.has(t)).length;
    const speed = Math.max(0.3, (stageSpeedBase + BODY.HELP_SPEED * Math.min(2, helps) + (sfx.stageSpeed[inj.stage] || 0)) * ageFactor('recovery', b.age));
    inj.progress += 7 * speed;
    const from = inj.stage;
    while (inj.stage < 6 && inj.progress >= inj.stageDays[inj.stage - 1]) {
      inj.progress -= inj.stageDays[inj.stage - 1];
      inj.stage++;
    }
    inj.progress = r3(inj.progress);
    if (inj.stage !== from) report.stages.push({ id: inj.id, region: inj.region, kind: 'progress', from, to: inj.stage, why: helps ? 'The right work this week moved you on.' : 'Time and patience.' });
    // a physio on hand signs the certificate at the end of the same week
    if (inj.stage === 6 && inj.progress >= inj.stageDays[5] && (physio || tags.has('physio-clearance'))) {
      clearInjury(b, inj, true);
      report.recovered.push({ ...view(inj), certified: true });
      continue;
    }
    // still deconditioning in the early stages
    if (inj.stage <= 3) {
      const ks = isLeg(inj.region) ? ['speed', 'accel'] : isArm(inj.region) ? ['power'] : ['speed', 'power'];
      for (const k of ks) b.attrs[k] = r3(Math.max(20, b.attrs[k] - BODY.INJURED_DETRAIN));
    }
  }
  b.injuries = b.injuries.filter((i) => !i.cleared);

  // niggles settle with sensible weeks and grow with heavy ones
  for (const inj of b.injuries.filter((i) => i.grade === 'niggle')) {
    inj.days -= 7 * (restful ? 1.5 : 1) * (ratio > BODY.ACWR_SAFE ? 0.6 : 1) * (sfx.physio > 0 ? 1.25 : 1);
    if (inj.days <= 0) { inj.cleared = true; report.recovered.push(view(inj)); }
  }
  b.injuries = b.injuries.filter((i) => !i.cleared);
  for (const r of BODY_REGIONS) {
    if (b.concern[r] >= BODY.NIGGLE_AT && !b.injuries.some((i) => i.region === r)) {
      const inj = newInjury(b, R, { region: r, grade: 'niggle', onset: 'load' });
      addToBody(b, inj);
      b.concern[r] = r4(b.concern[r] * 0.8);
      report.injuries.push(view(inj));
    }
  }

  b.nextRisk = r3((eve.nextRisk || 1) * (food.nextRisk || 1));
  b.age = r4(Math.min(BODY.AGE_RANGE[1], b.age + 1 / 52));
  b.week++;

  // the results card: arrows and feelings, never numbers
  const arrow = (what, d, small) => { if (Math.abs(d) >= small) report.hints.push({ what, dir: d > 0 ? 'up' : 'down', text: HINT_TEXT[what] }); };
  arrow('freshness', before.fatigue - b.fatigue, 5);
  arrow('stamina', b.stamCap - before.stamCap, 0.004);
  arrow('speed', (b.attrs.speed + b.attrs.accel) - (before.attrs.speed + before.attrs.accel), 0.3);
  arrow('power', b.attrs.power - before.attrs.power, 0.2);
  arrow('consistency', b.attrs.consistency - before.attrs.consistency, 0.2);
  arrow('morale', b.mind.morale - before.morale, 3);
  arrow('form', b.mind.form - before.form, 0.04);
  report.feel = feelings(b);
  // the same news as a flat list of events for the week's results card
  const events = [
    ...report.injuries.map((i) => ({ kind: 'injury', region: i.region, grade: i.grade, text: i.grade === 'niggle' ? `Your ${i.region} is niggling.` : `${i.dx}.` })),
    ...report.stages.map((s) => ({ kind: s.kind, region: s.region, stage: s.to, text: s.kind === 'setback' ? `Setback with your ${s.region}: back to ${RETURN_STAGES[s.to - 1].name}. ${s.why}` : `Your ${s.region}: on to ${RETURN_STAGES[s.to - 1].name}. ${s.why}` })),
    ...report.recovered.map((i) => ({ kind: 'recovered', region: i.region, grade: i.grade, text: i.grade === 'niggle' ? `Your ${i.region} has settled.` : `${i.dx}: ${i.certified === false ? 'healed, without a certificate' : 'cleared by the physio'}.` })),
  ];
  if (b.careerOver && !body.careerOver) events.push({ kind: 'career-over', text: `${b.careerOver.reason}: your body cannot take any more. Your playing career is over.` });
  return { body: b, report, events };
}

const HINT_TEXT = { freshness: 'Freshness', stamina: 'Stamina', speed: 'Speed', power: 'Power', consistency: 'Consistency', morale: 'Morale', form: 'Form' };
const SETBACK_WHY = {
  weights: 'Weights came too early.', drills: 'Drills came too early.', party: 'The party set you back.', match: 'You played a match before you were ready.',
  'heavy-weights': 'Heavy lifting came too early.', 'late-night': 'Late nights slowed the rebuild.',
};

function trainability(age) {
  if (age < 23) return 1.2;
  if (age < 30) return 1;
  if (age < 35) return 0.8;
  return 0.6;
}

function weakestTactic(b) {
  return TACTICS.slice().sort((x, y) => (b.tactics[x] || 0) - (b.tactics[y] || 0) || (x < y ? -1 : 1))[0];
}

function clearInjury(b, inj, certified) {
  inj.cleared = true;
  b.history.push({ region: inj.region, grade: inj.grade, week: b.week, days: inj.days, dx: inj.dx });
  while (b.history.length > 30) b.history.shift();
  b.returns[inj.region] = { week: b.week, rushed: !!inj.rushed, grade: inj.grade, certified };
}

function feelings(b) {
  const out = [];
  if (b.fatigue >= 70) out.push('Your legs feel heavy.');
  else if (b.fatigue <= 25) out.push('You feel fresh.');
  if (b.burnout >= BODY.BURNT_OUT) out.push('You feel flat and joyless on court.');
  else if (b.burnout >= BODY.OVERREACHED) out.push('Training feels stale.');
  for (const c of concernsOf(b)) out.push(`Your ${c.region} feels ${c.level === 'clear' ? 'sore' : 'tight'}.`);
  if (b.mind.heartbreak >= 40) out.push('Your head is somewhere else.');
  if (b.mind.homesick >= 50) out.push('You miss home.');
  return out;
}

// The most serious injury that needs the staged return, or null.
function mainInjury(b) {
  return b.injuries.filter(timeLoss).sort((x, y) => GRADES.indexOf(y.grade) - GRADES.indexOf(x.grade) || x.stage - y.stage || (x.id < y.id ? -1 : 1))[0] || null;
}

// The staged return of the main injury: stage, what helps, what sets it back,
// progress through the stage (0..1). all: every injury in rehab. null if fit.
export function returnStage(body) {
  const main = mainInjury(body);
  if (!main) return null;
  const one = (i) => {
    const st = RETURN_STAGES[i.stage - 1];
    return { id: i.id, region: i.region, grade: i.grade, dx: i.dx, stage: i.stage, name: st.name, helps: st.helps.slice(), hurts: st.hurts.slice(), progress: r3(clamp(i.progress / i.stageDays[i.stage - 1], 0, 1)) };
  };
  return { ...one(main), all: body.injuries.filter(timeLoss).map(one) };
}

// ---------------------------------------------------------------- certificate
// The physio's certificate: 'fit', 'restricted' (fit with restrictions) or
// 'unfit', with notes. Without a physio (and no booked assessment) an injury
// cannot be cleared. opts: { booked } (a one-off assessment was paid for).
export function assess(body, staff = null, opts = {}) {
  const b = body;
  const sfx = staffEffects(staff);
  const skill = opts.booked ? Math.max(sfx.physio, STAFF.VISITING_SKILL) : sfx.physio;
  const by = sfx.physio > 0 ? 'physio' : opts.booked ? 'visiting physio' : 'self';
  const notes = [];
  const restrictions = [];
  let cert = 'fit';
  const worse = (c) => { if (c === 'unfit' || (c === 'restricted' && cert === 'fit')) cert = c; };
  for (const i of b.injuries.filter(timeLoss)) {
    if (i.region === 'eye' || i.stage <= 4) {
      worse('unfit');
      notes.push(skill ? `${i.dx}: ${RETURN_STAGES[i.stage - 1].name} stage. Not ready to play.` : 'Nobody qualified has seen this injury yet. Book an assessment.');
    } else if (i.stage === 5) {
      worse('unfit');
      notes.push(`${i.dx}: ready for practice sets, not for competition yet.`);
    } else if (!skill) {
      worse('restricted');
      notes.push(`${i.dx}: it feels healed, but nobody has cleared it. Book an assessment.`);
    } else if (i.grade === 'severe' || i.grade === 'moderate') {
      worse('restricted');
      restrictions.push('one-match-a-day', 'strapping');
      notes.push(`${i.dx}: cleared, with care: one match a day and strapping for the first weeks.`);
    } else {
      notes.push(`${i.dx}: cleared to play.`);
    }
  }
  for (const i of b.injuries.filter((x) => x.grade === 'niggle')) {
    if (!(skill >= 0.3 || (i.observed && skill > 0))) continue;
    worse('restricted');
    restrictions.push('lighter-week');
    notes.push(`${i.dx}: fit to play, but a lighter week would let it settle.`);
  }
  if (skill >= 0.6) for (const c of concernsOf(b)) if (c.level === 'clear') notes.push(`Your ${c.region} is getting tight. Ease off the flat-out chases for a while.`);
  if (b.burnout >= BODY.BURNT_OUT) { worse('restricted'); restrictions.push('rest-week'); notes.push('You are running on empty. A proper rest week is needed.'); }
  if (b.fatigue >= 85) { worse('restricted'); notes.push('Very tired: rest before the next match if you can.'); }
  return { certificate: cert, by, notes, restrictions: [...new Set(restrictions)], injuries: b.injuries.map(view) };
}

// A booked one-off assessment (the fee is staff.ASSESSMENT_FEE, charged by
// the caller): stage-six injuries are cleared. Returns { body, assessment }.
export function bookedAssessment(body, staff = null) {
  const b = clone(body);
  for (const inj of b.injuries.filter((i) => timeLoss(i) && i.stage === 6)) clearInjury(b, inj, true);
  b.injuries = b.injuries.filter((i) => !i.cleared);
  return { body: b, assessment: assess(b, staff, { booked: true }) };
}

// ---------------------------------------------------------------- mood
// After a result. outcome: { won, title, final, close }. staff: for the
// psychologist (losses hurt less for long). Returns { body }.
export function applyResultMood(body, outcome = {}, staff = null) {
  const b = clone(body);
  const psych = staffEffects(staff).psych;
  const m = b.mind;
  if (outcome.won) {
    m.morale = r3(clamp(m.morale + (outcome.title ? 10 : 4), 0, 100));
    m.form = r3(clamp(m.form + (outcome.title ? 0.15 : 0.08), -1, 1));
  } else {
    m.morale = r3(clamp(m.morale - (outcome.final ? 6 : 4) / psych, 0, 100));
    m.form = r3(clamp(m.form - (outcome.close ? 0.04 : 0.07) / psych, -1, 1));
  }
  return { body: b };
}

function applyMindTo(b, delta) {
  const m = b.mind;
  if (Number.isFinite(delta.morale)) m.morale = r3(clamp(m.morale + delta.morale, 0, 100));
  if (Number.isFinite(delta.form)) m.form = r3(clamp(m.form + delta.form, -1, 1));
  if (Number.isFinite(delta.heartbreak)) m.heartbreak = r3(clamp(m.heartbreak + delta.heartbreak, 0, 100));
  if (Number.isFinite(delta.stress)) m.stress = r3(clamp(m.stress + delta.stress, 0, 100));
}

// Mind changes from story cards (relationships effects.mind):
// { morale, form, heartbreak, stress }. Returns the new body (not wrapped).
export function applyMind(body, delta = {}) {
  const b = clone(body);
  applyMindTo(b, delta || {});
  return b;
}

// The world's age for the athlete (never lowers the body's own, which grows
// a week at a time in bodyWeek). Returns the new body (not wrapped).
export function ageBody(body, age) {
  const b = clone(body);
  if (Number.isFinite(age)) b.age = r4(clamp(Math.max(b.age, age), BODY.AGE_RANGE[0], BODY.AGE_RANGE[1]));
  return b;
}

// The current injuries as a plain list (weeks: rough time to clearance).
export function injuries(body) {
  return body.injuries.map((i) => ({
    ...view(i),
    weeks: i.grade === 'niggle' ? Math.max(0, Math.ceil(i.days / 7)) : Math.max(0, Math.ceil((i.days - doneDays(i)) / 7)),
  }));
}

// ---------------------------------------------------------------- views
const band = (v, cuts, words) => words[cuts.findIndex((c) => v < c) === -1 ? words.length - 1 : cuts.findIndex((c) => v < c)];

// Words for the UI (no hidden numbers): freshness, fitness, attributes as
// bands, injuries with their stage, and whether the career is over.
export function bodyView(body) {
  const b = body;
  const effA = (k) => b.attrs[k] * ageFactor(k, b.age);
  const attrWord = (v) => band(v, [35, 50, 65, 80], ['weak', 'average', 'good', 'very good', 'elite']);
  return {
    age: Math.floor(b.age),
    freshness: band(100 - b.fatigue, [20, 45, 70], ['exhausted', 'tired', 'fine', 'fresh']),
    fitness: band(b.stamCap * ageFactor('stamina', b.age), [0.85, 0.95, 1.03, 1.1], ['poor', 'below par', 'normal', 'good', 'excellent']),
    attributes: Object.fromEntries(ATTRS.map((k) => [k, attrWord(effA(k))])),
    shots: Object.fromEntries(SHOT_KEYS.map((k) => [k, attrWord(b.shots[k])])),
    morale: band(b.mind.morale, [30, 50, 70], ['low', 'flat', 'good', 'high']),
    injuries: b.injuries.map(view),
    careerOver: b.careerOver ? { ...b.careerOver } : null,
  };
}

export const careerOver = (body) => (body.careerOver ? { ...body.careerOver } : null);

// ---------------------------------------------------------------- the week, day by day
// A session played after the week's body update has run (days after a match
// day: the week is locked at the first match). It changes only what the
// session builds, by the same rule bodyWeek uses: effect is the compiled
// session (week-plan.js), delta the change in quality (-0.1 .. +0.1).
// slip: a strength set done with poor form (a small back concern).
export function sessionAdjust(body, effect = {}, delta = 0, staff = null, slip = false) {
  const b = clone(body);
  const sfx = staffEffects(staff);
  const train = trainability(b.age);
  const d = clamp(Number(delta) || 0, -0.1, 0.1);
  if (d) {
    for (const k of ATTRS) {
      const st = (effect.stim?.[k] || 0) * d * (k === 'power' ? sfx.conditioning : 1);
      if (!st) continue;
      const room = clamp((b.pot[k] - b.attrs[k]) / BODY.GAIN_ROOM, 0.03, 1.2);
      b.attrs[k] = r3(clamp(b.attrs[k] + BODY.GAIN * st * room * train * sfx.trainGain, 20, b.pot[k]));
    }
    for (const [k, v] of Object.entries(effect.shots || {})) {
      if (!Number.isFinite(b.shots[k])) continue;
      const gain = v * d * (effect.technical ? sfx.shotGain : 1) * train * clamp((95 - b.shots[k]) / 30, 0.05, 1);
      b.shots[k] = r3(clamp(b.shots[k] + gain, 0, 95));
    }
  }
  if (slip) b.concern.back = r4(clamp((b.concern.back || 0) + 0.02, 0, 1));
  return b;
}

// What the athlete does straight after a match (owner: the physio and the
// coach are steps of the day, not a note). kind: 'cool-down' | 'ice-bath' |
// 'massage' (needs a massage therapist) | 'physio' (needs a physio: a check
// that also settles tight spots) | 'none'. Small, honest effects: a share of
// the match's fatigue cleared and a share of the concerns settled.
export const AFTER_MATCH = {
  'cool-down': { fatigue: 0.06, concern: 0.05, name: 'Cool-down and stretch' },
  'ice-bath': { fatigue: 0.1, concern: 0.1, name: 'Ice bath' },
  massage: { fatigue: 0.14, concern: 0.12, name: 'Massage', role: 'massage' },
  physio: { fatigue: 0.05, concern: 0.2, name: 'Physio check', role: 'physio' },
  none: { fatigue: 0, concern: 0, name: 'Straight home' },
};
export function afterMatchCare(body, kind = 'none', staff = null) {
  const c = AFTER_MATCH[kind] || AFTER_MATCH.none;
  const b = clone(body);
  if (c.role && !staffOn(staff, c.role)) return { body: b, ok: false, note: 'Nobody on your staff does this.' };
  b.fatigue = r3(clamp(b.fatigue * (1 - c.fatigue), 0, 100));
  for (const r of BODY_REGIONS) b.concern[r] = r4(clamp((b.concern[r] || 0) * (1 - c.concern), 0, 1));
  return { body: b, ok: true };
}

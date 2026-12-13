// The broadcast director: turns what just happened (a point, a break, the match start) into spoken cues: which voice,
// which line, when, so that nothing overlaps and nothing runs past the next serve. A port of PickleVoice's Director
// (VoiceDirector.cpp) from the pickleball-heroes build; the rules are the Owner's (2026-12-04/06):
//   - rallies are silent: nothing here reacts to a hit, only to the end of a point, a break, a replay;
//   - most routine points get no line (42% speak), notable moments nearly always, big moments always if the
//     excitement budget allows (+1 a point, cap 10; a routine line costs 1, notable 3, big 6);
//   - a line is not used again within 15 points, a tag (family) not within 4;
//   - the umpire speaks first, then play-by-play, then colour answers 0.3 s later; the score call is the
//     umpire's, before the serve, and its time is kept free.
// Differences from the Unreal director: the score call itself is said by the game at the moment the server is ready
// (Broadcast.scoreCall), so a gap that turns out shorter or longer than planned never clips it; a line whose pieces
// are not all recorded (a name with no clip) is never chosen; the umpire does not announce clean winners.
// Pure and DOM-free; deterministic for a seed (its own random stream, never the match's).
import { seededRandom } from '../constants.js';
import { COMMENTARY, UMPIRE, CROWD } from './lines.js';
import { UMPIRE_EXTRA } from './extra.js';
import { expandTemplate, joinParts, partsSeconds, sentenceSeconds, numberWords, leaderScoreWords, rallyWords, scoreCallText, fnv64 } from './text.js';

export const DIRECTOR = {
  BUDGET_START: 8, BUDGET_CAP: 10, COST: [1, 3, 6],
  SPEAK_ROUTINE: 0.42, SPEAK_NOTABLE: 0.92,
  LINE_COOLDOWN: 16, FAMILY_COOLDOWN: 5, BIG_COOLDOWN: 2,
  REPLY_GAP: 0.3, START_AFTER_CALL: 0.15, SWELL_EXTRA: 0.45,
  SCORE_GUARD: 0.3, TAIL_GUARD: 0.15, UMP_GAP: 0.12,
};
const COM_MODEL = { wps: COMMENTARY.wps, comma: COMMENTARY.comma, stop: COMMENTARY.stop };
const UMP_MODEL = { wps: UMPIRE.wps, comma: 0.2, stop: 0.25 };
const SHOT_TAGS = new Set(['drop', 'lob', 'dink', 'drive', 'topspin', 'slice', 'volley', 'smash']);
const FAMILIES = ['pt_praise', 'pt_describe', 'pt_score', 'pt_tactic', 'pt_crowd'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Only the serving side scores, so only the server can hold game point.
const hasGamePoint = (server, score, target) => {
  const s = score[server] + 1, o = score[1 - server];
  return s >= target && s - o >= 2;
};

export class Director {
  // cfg: { seed, venueLevel (0..7), names: [parts|null, parts|null] (near, far), supported (team index),
  //        has(voice, key) -> bool, dur(voice, key) -> seconds|null }. voice is 'play' | 'colour' | 'umpire'.
  constructor(cfg = {}) {
    this.cfg = { seed: 1, venueLevel: 0, names: [null, null], supported: 0, has: () => true, dur: () => null, ...cfg };
    this.R = seededRandom((this.cfg.seed ^ 0x5a17d1ec) >>> 0);
    this.umpireWoman = this.R() < 0.5;
    this.budget = DIRECTOR.BUDGET_START;
    this.pointNo = 0;
    this.lineLast = new Map();
    this.tagLast = new Map();
    this.lastBig = -100;
    this.gameNo = 0;
    this.resetGame();
  }

  resetGame() {
    Object.assign(this, { leadChanges: 0, maxDeficit: [0, 0], streakTeam: -1, streakLen: 0,
      firstDone: false, comebackDone: false, blowoutDone: false, winByTwoDone: false, tightDone: false });
  }

  // A per-template random function: the same template at the same point resolves the same way.
  localRand(s) {
    const h = fnv64(s) ^ BigInt((this.cfg.seed >>> 0) * 2654435761 >>> 0) ^ BigInt(this.pointNo << 20 >>> 0);
    return seededRandom(Number(h & 0xffffffffn) || 1);
  }

  name(team) { return team === 0 || team === 1 ? this.cfg.names[team] : null; }

  slots(f, d) {
    const w = f.winner < 0 ? 0 : f.winner, l = 1 - w;
    const s = {
      winner: this.name(f.winner), loser: this.name(f.loser),
      score: leaderScoreWords(f.after[0], f.after[1]),
      wscore: numberWords(f.after[w]), lscore: numberWords(f.after[l]),
      rally: rallyWords(f.rallyHits), streak: numberWords(d.streak),
      shot: f.winShot || null,
      game: numberWords(f.kind === 'break' && f.betweenGames ? f.gameNo + 1 : f.gameNo),
      lead: numberWords(Math.max(d.lead, d.deficit)),
      target: numberWords(f.target),
      need: numberWords(Math.max(1, f.target - Math.max(f.after[0], f.after[1]))),
      team: this.name(f.winner >= 0 ? f.winner : f.breakTeam),
      side: this.name(this.cfg.supported),
    };
    return s;
  }

  // The parts of a template if every slot is known and every piece is recorded for this voice; null otherwise.
  build(tpl, slots, voice) {
    const missing = [];
    const parts = expandTemplate(tpl, slots, this.localRand(tpl), missing);
    if (missing.length) return null;
    for (const p of parts) if (!this.cfg.has(voice, p.key)) return null;
    return parts;
  }

  seconds(parts, voice) {
    return partsSeconds(parts, voice === 'umpire' ? UMP_MODEL : COM_MODEL, (k) => this.cfg.dur(voice, k));
  }

  speech(c, who, id, tag, parts, start, tier) {
    const dur = this.seconds(parts, who);
    c.speech.push({ who, id, tag, parts, text: joinParts(parts), start, dur, tier,
      duckCrowdDb: who === 'umpire' ? -3 : CROWD.ducking.crowd_under_commentary_db, duckMusicDb: CROWD.ducking.music_under_commentary_db });
    return dur;
  }

  // One eligible line of the tag (cool-downs, recorded, fits), maybe answered by the other voice. False if none fits.
  say(c, tag, s, start, avail, allowExchange, allowReply) {
    const td = COMMENTARY.tags[tag];
    if (!td || avail <= 0.2) return false;
    if (this.tagLast.has(tag) && this.pointNo - this.tagLast.get(tag) < DIRECTOR.FAMILY_COOLDOWN) return false;
    const ok = (id) => !this.lineLast.has(id) || this.pointNo - this.lineLast.get(id) >= DIRECTOR.LINE_COOLDOWN;
    const pad = (i) => String(i).padStart(2, '0');
    const pl = [], co = [], ex = [];
    td.play.forEach((tpl, i) => {
      const id = `${tag}.p${pad(i)}`, parts = ok(id) && this.build(tpl, s, 'play');
      if (parts) { const d = this.seconds(parts, 'play'); if (d <= avail) pl.push({ id, parts, d, who: 'play' }); }
    });
    td.colour.forEach((tpl, i) => {
      const id = `${tag}.c${pad(i)}`, parts = ok(id) && this.build(tpl, s, 'colour');
      if (parts) { const d = this.seconds(parts, 'colour'); if (d <= avail) co.push({ id, parts, d, who: 'colour' }); }
    });
    if (allowExchange) {
      td.exchanges.forEach(([p, q], i) => {
        const id = `${tag}.x${pad(i)}`;
        if (!ok(`${id}.p`) || !ok(`${id}.c`)) return;
        const a = this.build(p, s, 'play'), b = this.build(q, s, 'colour');
        if (!a || !b) return;
        const d1 = this.seconds(a, 'play'), d2 = this.seconds(b, 'colour');
        if (d1 + DIRECTOR.REPLY_GAP + d2 <= avail) ex.push({ id, a, b, d1, d2 });
      });
    }
    const u = this.R(), u2 = this.R(), u3 = this.R(); // always three draws: the stream does not depend on what fitted
    const pick = (list) => list[Math.floor(u2 * list.length) % list.length];
    let choice = null, kind = '';
    if (ex.length && (td.tier >= 2 || u < 0.25)) { choice = pick(ex); kind = 'x'; } else if (pl.length && (!co.length || u < 0.6)) { choice = pick(pl); kind = 'p'; } else if (co.length) { choice = pick(co); kind = 'c'; } else if (pl.length) { choice = pick(pl); kind = 'p'; } else if (ex.length) { choice = pick(ex); kind = 'x'; }
    if (!choice) return false;
    let end;
    if (kind === 'x') {
      const d1 = this.speech(c, 'play', `${choice.id}.p`, tag, choice.a, start, td.tier);
      const at = start + d1 + DIRECTOR.REPLY_GAP;
      const d2 = this.speech(c, 'colour', `${choice.id}.c`, tag, choice.b, at, td.tier);
      this.lineLast.set(`${choice.id}.p`, this.pointNo);
      this.lineLast.set(`${choice.id}.c`, this.pointNo);
      end = at + d2;
    } else {
      const d = this.speech(c, choice.who, choice.id, tag, choice.parts, start, td.tier);
      this.lineLast.set(choice.id, this.pointNo);
      end = start + d;
      // a notable moment is often answered by the other voice (never overlapping, and only if it fits)
      if (allowReply && td.tier >= 1 && u3 < 0.5) {
        const other = (kind === 'p' ? co : pl).filter((k) => end + DIRECTOR.REPLY_GAP + k.d <= start + avail);
        if (other.length) {
          const k = other[Math.floor(this.R() * other.length) % other.length];
          const at = end + DIRECTOR.REPLY_GAP;
          end = at + this.speech(c, k.who, k.id, tag, k.parts, at, td.tier);
          this.lineLast.set(k.id, this.pointNo);
        }
      }
    }
    this.tagLast.set(tag, this.pointNo);
    c.end = end;
    return true;
  }

  // The umpire's lines for a rule or an event. index: a fixed line; otherwise the first that is recorded and fits.
  umpireLine(key, s, { event = false, index = null, maxDur = Infinity } = {}) {
    let lines = null;
    if (event) lines = UMPIRE.events[key] || UMPIRE_EXTRA[key] || null;
    else {
      let k = key;
      for (let hop = 0; hop < 3; hop++) {
        const r = UMPIRE.rules[k];
        if (!r) break;
        if (r.via) { k = r.via; continue; }
        lines = r.lines;
        break;
      }
    }
    if (!lines?.length) return null;
    // a fixed line, or a seeded first choice and then the others in order (the first that is recorded and fits)
    let order;
    if (index !== null) order = [clamp(index, 0, lines.length - 1)];
    else {
      const first = Math.floor(this.R() * lines.length) % lines.length;
      order = [first, ...lines.map((_, i) => i).filter((i) => i !== first)];
    }
    for (const i of order) {
      const parts = this.build(lines[i], s, 'umpire');
      if (parts && this.seconds(parts, 'umpire') <= maxDur) return { id: `${event ? 'ev.' : ''}${key}.${i}`, parts };
    }
    return null;
  }

  scoreCallSeconds(f) {
    if (!f.nextCall) return 0;
    const [a, b, n] = f.nextCall;
    return sentenceSeconds(scoreCallText(f.doubles, a, b, n), UMP_MODEL);
  }

  // Rule call, side out, game end; every one must end before the score call's reserved time. Returns where they end.
  umpire(c, f, slots) {
    const s = { ...slots };
    const scoreAt = f.nextCall ? c.gap - this.scoreCallSeconds(f) - DIRECTOR.SCORE_GUARD : c.gap - 0.05;
    let t = 0.2;
    const call = (key, opts) => {
      const room = scoreAt - DIRECTOR.UMP_GAP - t;
      if (room < 0.3) return;
      const line = this.umpireLine(key, s, { ...opts, maxDur: room });
      if (!line) return;
      t += this.speech(c, 'umpire', line.id, key, line.parts, t, 0) + DIRECTOR.UMP_GAP;
    };
    if (f.rule && f.kind !== 'start' && !(f.rule === 'R-FLT-3')) call(f.rule, { index: f.ruleIndex ?? null });
    if (f.kind === 'point') {
      if (f.sideOut && !f.gameEnded) call('side_out', { event: true, index: 0 });
      else if (f.secondServer) call('second_server', { event: true, index: 0 });
      if (f.gameEnded) {
        const w = f.winner;
        s.a = numberWords(f.after[w]); s.b = numberWords(f.after[1 - w]); s.team = this.name(w);
        if (f.matchEnded) call('game_end_final', { event: true, index: 0 });
        else call('R-SOS-2', { index: 0 });
      }
    }
    c.scoreAt = f.nextCall ? scoreAt : c.gap;
    return t;
  }

  // The crowd reaction this moment deserves at this venue (a cue only; the player picks a recording).
  crowdFor(c, f, d) {
    const lv = CROWD.levels[clamp(this.cfg.venueLevel, 0, CROWD.levels.length - 1)];
    let ev = '';
    if (f.kind === 'replay') ev = 'let_groan';
    else if (d.has('match_won')) ev = 'match_won';
    else if (d.has('game_won')) ev = 'game_won';
    else if (d.has('erne')) ev = 'erne_roar';
    else if (d.has('atp')) ev = 'atp_roar';
    else if (d.has('epic_rally')) ev = 'epic_rally';
    else if (d.has('comeback')) ev = 'comeback_swell';
    else if (d.has('streak_5') || d.has('streak_3')) ev = 'streak_swell';
    else if (d.has('long_rally')) ev = 'long_rally';
    else if (d.has('ace')) ev = 'ace';
    else if (f.rallyHits >= 7 && f.rule && f.rule !== 'R-FLT-3') ev = 'rally_end_oh';
    else if (f.winShot && f.rule === 'R-FLT-3') ev = 'point_winner';
    const pr = this.R(), pc = this.R();
    if (!ev && pr < lv.routine) ev = 'point_routine';
    const fall = { epic_rally: 'long_rally', comeback_swell: 'streak_swell', streak_swell: 'point_winner', long_rally: 'point_winner' };
    for (let g = 0; g < 3 && ev && !lv.reactions[ev]; g++) ev = fall[ev] || '';
    const r = ev && lv.reactions[ev];
    if (r) c.crowd.push({ event: ev, start: r.swell ? 0 : 0.05, dur: r.dur[0] + (r.dur[1] - r.dur[0]) * pc, gain: r.gain, swell: r.swell, level: lv.level });
    if (d.matchPointNext || d.gamePointNext) {
      const h = lv.reactions[d.matchPointNext ? 'match_point_hush' : 'game_point_hush'];
      if (h) c.crowd.push({ event: d.matchPointNext ? 'match_point_hush' : 'game_point_hush', start: Math.max(0, c.gap - 2.4 - h.dur[0]), dur: h.dur[0], gain: h.gain, swell: false, level: lv.level });
    }
  }

  pointCues(c, f) {
    const tags = [], tierOf = new Map();
    const d = { streak: 0, broke: 0, lead: 0, deficit: 0, gamePointNext: false, matchPointNext: false, mpSaved: false, has: (t) => tierOf.has(t) };
    const add = (name) => { const td = COMMENTARY.tags[name]; if (td && !tierOf.has(name)) { tags.push(name); tierOf.set(name, td.tier); } };
    if (f.kind === 'point') {
      this.budget = Math.min(DIRECTOR.BUDGET_CAP, this.budget + 1);
      const w = f.winner, l = 1 - w;
      const scored = f.after[w] > f.before[w];
      if (this.gameNo !== f.gameNo) { this.gameNo = f.gameNo; this.resetGame(); }
      let broke = 0;
      if (scored) { if (this.streakTeam === w) this.streakLen++; else { this.streakTeam = w; this.streakLen = 1; } } else if (f.sideOut && this.streakTeam === l) { broke = this.streakLen; this.streakTeam = -1; this.streakLen = 0; }
      d.streak = this.streakTeam === w ? this.streakLen : 0; d.broke = broke;
      const lead = (sc) => (sc[0] === sc[1] ? 0 : sc[0] > sc[1] ? 1 : 2);
      const before = lead(f.before), after = lead(f.after);
      const leadChange = after !== 0 && before !== 0 && after !== before;
      if (leadChange) this.leadChanges++;
      for (const t of [0, 1]) this.maxDeficit[t] = Math.max(this.maxDeficit[t], f.after[1 - t] - f.after[t]);
      d.lead = Math.abs(f.after[0] - f.after[1]);
      d.deficit = this.maxDeficit[w];
      if (!f.gameEnded) {
        d.gamePointNext = hasGamePoint(f.serverAfter, f.after, f.target);
        d.matchPointNext = d.gamePointNext && f.games[f.serverAfter] === f.gamesToWin - 1;
      }
      d.mpSaved = hasGamePoint(f.serverBefore, f.before, f.target) && f.games[f.serverBefore] === f.gamesToWin - 1 && f.sideOut;
      if (f.matchEnded) add('match_won'); else if (f.gameEnded) add('game_won');
      if (d.mpSaved) add('match_point_saved');
      if (!f.gameEnded) { if (d.matchPointNext) add('match_point'); else if (d.gamePointNext) add('game_point'); }
      if (f.rallyHits >= 20) add('epic_rally'); else if (f.rallyHits >= 12) add('long_rally');
      if (d.streak >= 5) add('streak_5'); else if (d.streak === 3) add('streak_3');
      if (f.erne) add('erne');
      if (f.atp) add('atp');
      if (scored && !this.comebackDone && this.maxDeficit[w] >= 4 && f.after[w] >= f.after[l] && !f.gameEnded) { add('comeback'); this.comebackDone = true; }
      if (leadChange && !f.gameEnded) add('lead_change');
      if (d.broke >= 3) add('sideout_run'); else if (f.sideOut) add('sideout');
      if (!this.firstDone && scored) { add('first_point'); this.firstDone = true; }
      if (!this.winByTwoDone && f.after[0] >= f.target - 1 && f.after[1] >= f.target - 1 && f.target >= 5 && !f.gameEnded) { add('win_by_two'); this.winByTwoDone = true; }
      if (!this.blowoutDone && d.lead >= (f.target >= 11 ? 6 : 3) && scored && f.after[w] > f.after[l] && !f.gameEnded) { add('blowout'); this.blowoutDone = true; }
      if (!this.tightDone && this.leadChanges >= 3 && d.lead <= 1 && !f.gameEnded) { add('tight_game'); this.tightDone = true; }
      if (after === 0 && f.after[0] > 0 && !f.gameEnded) add('tie_score');
      if (f.ace) add('ace');
      const r = f.rule || '';
      if (r === 'R-KIT-1' || r === 'R-KIT-2' || r === 'R-KIT-4') add('err_kitchen');
      else if (r.startsWith('R-SRV') || r === 'R-CRT-5') add('err_serve');
      else if (r === 'R-FLT-1') add('err_out');
      else if (r === 'R-FLT-2') add('err_net');
      else if (r === 'R-TWB-1' || r === 'R-TWB-2') add('err_twobounce');
      else if (['R-FLT-4', 'R-FLT-5', 'R-FLT-6', 'R-FLT-9', 'R-FLT-10'].includes(r) || r.startsWith('R-NET')) add('err_touch');
      else if (r === 'R-FLT-3' && !f.ace && SHOT_TAGS.has(f.winShot)) add(`win_${f.winShot}`);
      if (f.rallyHits <= 3 && !f.ace) add('pt_pace');
      for (const t of FAMILIES) add(t);
    } else if (f.kind === 'replay') add('replay_let');

    let top = 0;
    for (const t of tags) top = Math.max(top, tierOf.get(t));
    c.topTier = top; c.triggered = tags;
    const slots = this.slots(f, d);
    const t = this.umpire(c, f, slots);
    this.crowdFor(c, f, d);
    const swell = c.crowd.some((q) => q.swell) ? DIRECTOR.SWELL_EXTRA : 0;
    const start = t + DIRECTOR.START_AFTER_CALL + swell;
    const avail = c.scoreAt - DIRECTOR.TAIL_GUARD - start;
    // the highest tier first, within a tier a weighted shuffle; the budget and cool-downs decide
    const gate0 = this.R(), gate1 = this.R();
    const order = tags.map((tg) => [-(tierOf.get(tg)) * 1000 + this.R() / (tg.startsWith('pt_') ? 1 : 3), tg]).sort((a, b) => a[0] - b[0]);
    const big = top === 2 && !f.matchEnded;
    const cool = big && this.pointNo - this.lastBig < DIRECTOR.BIG_COOLDOWN;
    let spoke = false;
    for (const [, tg] of order) {
      if (cool) break;
      const tier = tierOf.get(tg);
      if (tier === 0 && gate0 >= DIRECTOR.SPEAK_ROUTINE) continue;
      if (tier === 1 && gate1 >= DIRECTOR.SPEAK_NOTABLE) continue;
      const cost = tg === 'match_won' ? 0 : DIRECTOR.COST[tier];
      if (this.budget < cost) continue;
      const sl = { ...slots };
      // game and match point belong to the next server; a comeback talks of the deficit
      if (tg === 'game_point' || tg === 'match_point') { sl.winner = this.name(f.serverAfter); sl.loser = this.name(1 - f.serverAfter); }
      if (tg === 'comeback') sl.lead = numberWords(d.deficit);
      if (this.say(c, tg, sl, start, avail, true, true)) { this.budget -= cost; c.tag = tg; spoke = true; break; }
    }
    c.silent = !spoke;
    if (spoke && big) this.lastBig = this.pointNo;
  }

  breakCues(c, f) {
    const d = { streak: 0, lead: 0, deficit: 0 };
    const s = this.slots(f, d);
    s.team = this.name(f.breakTeam);
    const len = f.breakSeconds;
    // the game says the opening call itself (Broadcast.umpire); the commentary waits for it
    const open = 2.2;
    const timeout = !f.betweenGames;
    const first = timeout ? 'timeout' : 'between_games';
    if (len >= 8 && this.say(c, first, s, open, Math.min(len * 0.45, 14) - (open - 1.5), false, true)) { c.tag = first; c.silent = false; }
    if (len >= 20) {
      const second = timeout ? 'timeout_back' : (f.games[0] === f.gamesToWin - 1 && f.games[1] === f.gamesToWin - 1 ? 'deciding_game' : 'game_start');
      const at = Math.max((c.end ?? open) + 1, len - 9);
      if (this.say(c, second, s, at, len - 3.5 - at, false, false)) c.silent = false;
    }
  }

  // Umpire first and fixed; play-by-play then colour into the free time; what cannot finish before the gap ends is
  // never started (nor what answers it).
  enforce(c) {
    const limit = c.gap - 0.05, margin = 0.1;
    const rank = { umpire: 0, play: 1, colour: 2 };
    c.speech.sort((a, b) => (a.start !== b.start ? a.start - b.start : rank[a.who] - rank[b.who]));
    const fixed = [];
    let cursor = 0;
    for (const q of c.speech) if (q.who === 'umpire') { q.start = Math.max(q.start, cursor); cursor = q.start + q.dur + 0.05; fixed.push([q.start, q.start + q.dur]); }
    const dropped = new Set(), out = [];
    let com = 0, any = false;
    for (const q of c.speech) {
      if (q.who === 'umpire') { out.push(q); continue; }
      if (dropped.has(q.tag)) continue;
      let s = Math.max(q.start, com);
      for (let moved = true; moved;) {
        moved = false;
        for (const [a, b] of fixed) if (s < b + margin && s + q.dur + margin > a) { s = b + margin; moved = true; }
      }
      if (s + q.dur > limit) { dropped.add(q.tag); continue; }
      q.start = s; com = s + q.dur + 0.05; any = true; out.push(q);
    }
    c.speech = out.sort((a, b) => a.start - b.start);
    if (!c.silent && !any) { c.silent = true; c.tag = ''; }
  }

  // f: a fact from facts.js. Returns { speech: [{who, parts, text, start, dur, ...}], crowd: [...], silent, tag, gap }.
  onFact(f) {
    const c = { pointNo: this.pointNo, gap: Math.max(0, f.gap ?? 0), speech: [], crowd: [], silent: true, tag: '', topTier: 0, triggered: [], scoreAt: f.gap ?? 0 };
    if (f.kind === 'point' || f.kind === 'replay') this.pointCues(c, f);
    else if (f.kind === 'break') this.breakCues(c, f);
    else if (f.kind === 'start') {
      const s = this.slots({ ...f, winner: -1, loser: -1 }, { streak: 0, lead: 0, deficit: 0 });
      if (this.say(c, 'match_start', s, 0.5, c.gap - DIRECTOR.TAIL_GUARD - 0.5, true, true)) { c.tag = 'match_start'; c.silent = false; }
    } else if (f.kind === 'drink') {
      const s = this.slots(f, { streak: 0, lead: 0, deficit: 0 });
      if (this.R() < 0.3 && this.say(c, 'consume_drink', s, 0.4, c.gap - 0.8, false, false)) { c.tag = 'consume_drink'; c.silent = false; }
    }
    this.enforce(c);
    if (f.kind === 'point' || f.kind === 'replay') this.pointNo++;
    return c;
  }
}

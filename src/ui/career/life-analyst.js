// Career "Analyst" tab: the scouting for the next match. Every line of each
// report shows its sample size and confidence; the suggested game plan is
// advice only (the player chooses how to play); then the notes the analyst
// brings to a timeout. Reads the spec the hub last built (ctx.lastSpec) and
// never builds one itself, because building a match locks the week.
import { Screen, card, esc, head, empty, note } from '../kit.js';
import { careerPeopleStyle, pill, listOf } from './life-people.js';

const BY = { personal: 'Your analyst', club: 'The club analyst', national: 'The national team analyst' };
const CONF = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' };
const PLAN = [['low', 'Keep the ball low.'], ['corners', 'Move them from corner to corner.'], ['lobs', 'Lob more often.'], ['slices', 'Use more slice.'], ['body', 'Aim at the body.']];

const confLevel = (l) => (CONF[l?.level] ? l.level : !Number.isFinite(l?.confidence) ? 'low' : l.confidence >= 0.75 ? 'high' : l.confidence >= 0.5 ? 'medium' : 'low');

// One finding with its sample size and confidence.
function line(l) {
  const lvl = confLevel(l);
  const n = Math.max(0, Math.round(Number(l.n) || 0));
  return `<li class="kp-line">${esc(l.text)}<small>Sample size ${n} · <span class="kp-conf-${lvl}">${CONF[lvl]}</span></small></li>`;
}

function reportCard(r, i, opponents) {
  const name = r?.name || opponents[i]?.name || `Opponent ${i + 1}`;
  const matches = Math.max(0, Math.round(Number(r?.matches) || 0));
  const sub = r?.noData ? 'No recorded matches yet.' : `From ${matches} recorded ${matches === 1 ? 'match' : 'matches'}`;
  const lines = listOf(r?.lines) || [];
  const body = (r?.styleChanged ? note('Their style has changed lately, so older matches count for less.') : '')
    + (lines.length ? `<ul class="kp-lines">${lines.map(line).join('')}</ul>` : empty('Nothing to report yet.'));
  return card({ title: esc(name), sub, body, cls: 'kp-report' }).replace('<div class="k-card ', '<div tabindex="0" class="k-card ');
}

function planCard(plan) {
  const items = [];
  if (plan?.targetSide) items.push([`Play to their ${plan.targetSide === 'bh' ? 'backhand' : 'forehand'}.`, '']);
  for (const [k, text] of PLAN) if (Number(plan?.[k]) > 0) items.push([text, plan[k] >= 0.5 ? 'A strong lean' : 'A slight lean']);
  const body = note('This is advice, and it is your choice: play it, change it or ignore it.')
    + (items.length
      ? `<ul class="kp-lines">${items.map(([t, s]) => `<li class="kp-line">${esc(t)}${s ? `<small>${s}</small>` : ''}</li>`).join('')}</ul>`
      : `<p class="kp-plain">No clear plan from the data: play your own game.</p>`);
  return card({ title: 'Suggested game plan', sub: 'Your choice', body, cls: 'kp-plan' }).replace('<div class="k-card ', '<div tabindex="0" class="k-card ');
}

function notesCard(notes) {
  const items = notes.map((n) => (typeof n === 'string' ? n : n?.text)).filter(Boolean);
  if (!items.length) return '';
  return card({ title: 'For the timeouts', sub: 'What your analyst will point out', body: `<ul class="kp-lines">${items.map((t) => `<li class="kp-line">${esc(t)}</li>`).join('')}</ul>` })
    .replace('<div class="k-card ', '<div tabindex="0" class="k-card ');
}

export class AnalystTab extends Screen {
  constructor(ctx) {
    super(ctx);
    careerPeopleStyle();
  }

  render() {
    if (!this.root) return;
    const spec = this.ctx.lastSpec?.() || null;
    const context = spec?.context || null;
    const sc = context?.scouting || null;
    const opponents = listOf(context?.opponents) || [];
    const parts = [];
    if (sc) {
      const who = BY[sc.by] || 'Your analyst';
      const vs = opponents.map((o) => o?.name).filter(Boolean);
      parts.push(`<div class="kp-card-row">${pill(esc(who))}${vs.length ? pill(`Next: ${esc(vs.join(' and '))}`) : ''}</div>`);
      const reports = listOf(sc.reports) || [];
      parts.push(reports.length ? `<div class="k-grid wide">${reports.map((r, i) => reportCard(r, i, opponents)).join('')}</div>` : empty('No report for this match.'));
      if (sc.plan) parts.push(planCard(sc.plan));
    } else {
      parts.push(note('Scouting reports appear here before a match, once the week has started.'));
    }
    const notes = listOf(sc?.notes) || listOf(context?.notes) || [];
    if (notes.length) parts.push(notesCard(notes));
    this.paint('<div class="kp kp-analyst">'
      + head('Analyst', 'What the data says about your next opponents, and how sure it is.')
      + parts.join('')
      + '</div>');
  }
}

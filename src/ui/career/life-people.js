// Career "People" tab: the athlete's relationships grouped by who they are,
// each with how things stand, which way they are heading and the record of
// what caused it; story cards waiting for an answer; the latest newsletter.
// Only what careerView reveals is shown; a group the view does not give is hidden.
// Also holds the shared style block of the People, Analyst, Academy and
// Auctions tabs (careerPeopleStyle).
import { Screen, injectStyle, btn, card, esc, head, empty, note, money } from '../kit.js';
import { careerView, weekOptions, planWeek } from '../../career/index.js';

const LEVEL_WORDS = { hostile: 'Hostile', strained: 'Strained', neutral: 'Neutral', warm: 'Warm', close: 'Close' };
const GROUPS = [['teammates', 'Teammates'], ['management', 'Management'], ['staff', 'Staff'], ['friends', 'Friends'], ['rivals', 'Rivals']];
const ROMANCE = { seeing: 'Seeing', couple: 'In a relationship with' };

export const words = (s) => String(s || '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const pill = (text, cls = '') => `<span class="k-pill ${cls}">${text}</span>`;
export const listOf = (v) => (Array.isArray(v) ? v : null);

// Which way a relationship is heading, in words (a number only gives the sign).
function trendWord(t) {
  if (typeof t === 'string') return words(t);
  if (!Number.isFinite(t)) return '';
  return t > 0 ? 'Getting warmer' : t < 0 ? 'Cooling' : 'Steady';
}

const causesOf = (x) => (listOf(x?.record) || listOf(x?.causes) || [])
  .map((c) => (typeof c === 'string' ? c : c?.text)).filter(Boolean).slice(0, 6);

export const whyList = (items, label = 'Why') => (items.length
  ? `<ul class="kp-why" aria-label="${esc(label)}">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');

function person(x, extra = '') {
  const level = x.level ? LEVEL_WORDS[x.level] || words(x.level) : '';
  const trend = trendWord(x.trendWords ?? x.trend);
  return `<li class="kp-who" tabindex="0"><div class="kp-who-h"><b>${esc(x.name || 'Someone')}</b>${x.role ? `<small>${esc(words(x.role))}</small>` : ''}</div>`
    + `<div class="kp-tags">${level ? pill(esc(level)) : ''}${trend ? pill(esc(trend)) : ''}${extra}</div>`
    + whyList(causesOf(x)) + '</li>';
}

function rivalExtra(r) {
  const w = Number(r.w), l = Number(r.l);
  return Number.isFinite(w) && Number.isFinite(l) ? pill(`Won ${w} · Lost ${l}`) : '';
}

function partnerBody(p) {
  if (!p || p.status === 'single') return '<p class="kp-plain">You are single.</p>';
  const lead = ROMANCE[p.status] || words(p.status);
  const name = p.with || p.name || 'someone';
  return `<ul class="kp-people">${person({ ...p, name: `${lead} ${name}`, role: null })}</ul>`;
}

const section = (title, body) => `<section class="kp-sec"><h3>${title}</h3>${body}</section>`;

function storyCard(d) {
  const choices = (d.choices || []).map((c) => btn(esc(c.label ?? c.text ?? c.id), 'ppl-decide', { kind: 'info', data: { id: d.id, choice: c.id } })).join('');
  return card({ title: esc(d.title || 'Something has come up'), body: `<p class="kp-plain">${esc(d.text)}</p>${whyList(causesOf(d), 'What led here')}`, actions: choices, cls: 'kp-story' });
}

function newsletterCard(n) {
  const order = [];
  const by = {};
  for (const it of n.items || []) {
    const s = it.section || 'News';
    if (!by[s]) { by[s] = []; order.push(s); }
    by[s].push(it.text);
  }
  const body = (n.headline ? `<p class="kp-headline">${esc(n.headline)}</p>` : '')
    + order.map((s) => `<h4>${esc(s)}</h4><ul class="kp-news">${by[s].map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`).join('');
  return `<article class="k-card kp-paper" tabindex="0"><div class="k-card-h"><b>${esc(n.title || 'Newsletter')}</b>${n.no ? `<small>Issue ${esc(n.no)}</small>` : ''}</div><div class="k-card-b">${body || empty('A quiet week.')}</div></article>`;
}

// The outcome line of the last action (shared by the tabs).
export const msgLine = (msg, bad) => `<div class="kp-msg" role="status" aria-live="polite">${msg ? note(esc(msg), bad ? 'bad' : '') : ''}</div>`;

// Run one planWeek call, keep its outcome for the next paint and save.
export function runPlan(screen, plan, okText) {
  const career = screen.ctx.profile?.()?.career || null;
  if (!career) return null;
  const res = planWeek(career, plan) || {};
  const first = (res.results || [])[0] || {};
  screen.bad = !res.ok;
  const done = first.message || okText;
  const text = Number(first.cost) > 0 ? `${done.replace(/\.$/, '')} (${money(first.cost)}).` : done;
  screen.msg = res.ok ? text : res.message || first.message || 'That did not work.';
  screen.ctx.commit?.();
  screen.render();
  return res;
}

export class PeopleTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.msg = '';
    this.bad = false;
    this.on({ 'ppl-decide': (d) => runPlan(this, { decide: { [d.id]: d.choice } }, 'Your answer is noted.') });
  }

  render() {
    if (!this.root) return;
    const career = this.ctx.profile?.()?.career || null;
    const view = career ? careerView(career) : null;
    const people = view?.people || null;
    const story = career ? (weekOptions(career)?.decisions || []).filter((d) => d.kind === 'story') : [];
    const news = view?.newsletter || null;
    const parts = [];
    if (story.length) parts.push(section('Waiting for your answer', `<div class="k-grid wide">${story.map(storyCard).join('')}</div>`));
    if (people) {
      for (const [key, label] of GROUPS) {
        const arr = listOf(people[key]);
        if (!arr) continue;
        const body = arr.length ? `<ul class="kp-people">${arr.map((x) => person(x, key === 'rivals' ? rivalExtra(x) : '')).join('')}</ul>` : empty('No one here yet.');
        parts.push(section(label, body));
      }
      const partner = people.partner ?? people.romance ?? null;
      if (partner) parts.push(section('Partner', partnerBody(partner)));
    }
    if (news) parts.push(section('Latest newsletter', newsletterCard(news)));
    this.paint('<div class="kp kp-people">'
      + head('People', 'Who you know, how you get on, and why.')
      + msgLine(this.msg, this.bad)
      + (parts.length ? parts.join('') : empty('Nothing here yet.'))
      + '</div>');
  }
}

const STYLE = `
.kp { display: flex; flex-direction: column; gap: 12px; color: #f3f0e2; }
.kp .k-btn { min-height: 44px; min-width: 44px; }
.kp-sec > h3 { margin: 0 0 6px; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #b7c6bc; }
.kp-people { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
.kp-who { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 12px; background: rgba(9, 24, 20, 0.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.kp-who-h { display: flex; flex-direction: column; gap: 2px; }
.kp-who-h small { color: #a9bbaf; font-size: 11px; }
.kp-who:focus-visible, .kp [tabindex="0"]:focus-visible { outline: 2px solid var(--k-accent, #dce86a); outline-offset: 2px; }
.kp-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.kp-why { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.45; color: #c8d4c8; }
.kp-plain { margin: 0; font-size: 12.5px; line-height: 1.5; }
.kp-headline { margin: 0 0 6px; font-size: 15px; font-weight: 900; color: #fff9e7; }
.kp-paper h4 { margin: 8px 0 2px; font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: #9fb2a7; }
.kp-news { margin: 0; padding-left: 18px; }
.kp-lines { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.kp-line { padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.05); font-size: 12.5px; line-height: 1.45; }
.kp-line small { display: block; margin-top: 2px; color: #a9bbaf; font-size: 11px; }
.kp-conf-high { color: #7dff8a; } .kp-conf-medium { color: #ffd23f; } .kp-conf-low { color: #ff9a8a; }
.kp-step { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.kp-step output { min-width: 96px; text-align: center; font-weight: 900; font-variant-numeric: tabular-nums; }
.kp-card-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
@media (max-height: 520px) {
  .kp { gap: 8px; }
  .kp-people { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
  .kp .k-grid, .kp .k-grid.wide { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; }
  .kp .k-card, .kp-who { padding: 8px 10px; }
  .kp-why, .kp-line { font-size: 11px; }
  .kp .k-btn { min-height: 44px; padding: 4px 10px; }
}
`;

// The one style block of the Career People, Analyst, Academy and Auctions tabs.
export function careerPeopleStyle() { injectStyle('k-career-people', STYLE); }
careerPeopleStyle();

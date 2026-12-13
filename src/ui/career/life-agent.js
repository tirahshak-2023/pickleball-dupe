// Career "Agent" tab: the athlete's agent for the season, the agents on the
// market (one signing a season) and sponsor deals with their obligations,
// plus agent and sponsor offers waiting for an answer. Also holds the small
// helpers and the 'k-career-world' style shared with the Club and National tabs.
import { Screen, injectStyle, btn, card, row, note, empty, esc, money, bar } from '../kit.js';
import { careerView, weekOptions, planWeek } from '../../career/index.js';

export const careerOf = (ctx) => ctx?.profile?.()?.career || null;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const inWeeks = (n) => (n <= 0 ? 'this week' : n === 1 ? 'next week' : `in ${n} weeks`);
export const section = (title, body) => `<section class="kcw-sec"><h3>${title}</h3>${body}</section>`;
// Engine texts carry bare amounts ("2500 over the season"); show them as money.
export const cash = (text) => esc(text).replace(/(^|[\s(])(\d{3,})(?= over the season| a week| for the season| a season)/g, (m, pre, n) => pre + money(n));

// Ask before acting when the game has a confirm box (headless: act at once).
export function ask(ctx, opts) {
  if (ctx?.confirm) ctx.confirm(opts); else opts.onOk();
}

// Send a partial week plan, save, tell the player and repaint the tab.
export function applyPlan(tab, plan, okText) {
  const career = careerOf(tab.ctx);
  if (!career) return null;
  const r = planWeek(career, plan);
  tab.ctx.commit?.();
  tab.ctx.toast?.(r.ok ? okText : esc(r.message || 'That could not be done.'), 2600);
  tab.render();
  return r;
}

const choiceKind = (c) => (/accept|sign|join|renew|yes|take/i.test(`${c.id} ${c.label}`) ? 'primary' : /decline|reject|no\b|stay|refuse/i.test(`${c.id} ${c.label}`) ? 'ghost' : 'info');

// An offer or story card with its choices (act 'cw-decide', data d = decision, c = choice).
export function offerCard(d, week, live, extra = '') {
  const left = typeof d.expires === 'number' ? d.expires - week : null;
  const sub = left === null || left < 0 || left > 60 ? '' : left === 0 ? 'Answer this week' : `Answer within ${plural(left, 'week')}`;
  return card({
    title: esc(d.title), sub, cls: 'hot',
    body: `<p class="kcw-p">${cash(d.text)}</p>${extra}${d.advice ? note(esc(d.advice)) : ''}`,
    actions: (d.choices || []).map((c) => btn(esc(c.label), 'cw-decide', { kind: choiceKind(c), data: { id: `${d.id}~${c.id}`, d: d.id, c: c.id }, disabled: !live })).join(''),
  });
}

export function decisionLabel(career, id, choice) {
  const d = (weekOptions(career).decisions || []).find((x) => String(x.id) === String(id));
  return { d, c: (d?.choices || []).find((x) => String(x.id) === String(choice)) };
}

const STYLE = { steady: 'Steady', hustler: 'Hustler', mentor: 'Mentor' };
const STAGE = { R64: 'last 64', R32: 'last 32', R16: 'last 16', QF: 'quarter-finals', SF: 'semi-finals', F: 'final', W: 'title' };
const pct = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());

// What an agent of this tier does for the athlete (only revealed systems are named).
function handles(tier, open) {
  const t = ['Registrations and paperwork: cheaper entries and travel'];
  if (tier === 'basic') return t;
  if (open('clubs')) t.push('Leads for club trials', tier === 'elite' ? 'The best contract terms' : 'Better contract terms');
  if (open('sponsors')) t.push(tier === 'elite' ? 'Sponsor leads and advertising deals' : 'Sponsor leads');
  if (tier === 'elite' && open('pro')) t.push('A Pro wildcard each season');
  return t;
}

function dealCard(d, week) {
  const a = d.appearances || {}, r = d.results || {};
  const left = Math.max(0, (d.endsWeek ?? week) - week);
  return card({
    title: esc(d.name), sub: `${esc(cap(d.category))} sponsor · ends ${inWeeks(left)}`, cls: d.warnings ? 'bad' : '',
    body: row('Deal value', money(d.value)) + row('Paid so far', money(d.paid))
      + row('Appearance days', `${a.done || 0} of ${a.need || 0}`) + bar((a.done || 0) / Math.max(1, a.need || 0), d.warnings ? 'bad' : '')
      + row('Their kit', 'Worn in every match')
      + row(`Reach the ${STAGE[r.stage] || esc(r.stage || 'later rounds')}`, `${r.done || 0} of ${plural(r.need || 0, 'open')}`)
      + (d.warnings ? note(`${plural(d.warnings, 'warning')} about appearance days. Another can end the deal and hurt your name.`, 'bad') : '')
      + '<p class="kcw-why">Missed appearance days bring a warning, then the end of the deal. Meet the results target for a bonus when the deal ends.</p>',
  });
}

export class AgentTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({
      'cw-sign': (d) => this.sign(d.id),
      'cw-decide': (d) => this.decide(d.d, d.c),
    });
  }

  sign(id) {
    const career = careerOf(this.ctx);
    const a = career && (weekOptions(career).agents || []).find((x) => x.id === id);
    if (!a) return;
    ask(this.ctx, {
      title: `Sign ${a.name}?`,
      html: `<p>${esc(a.name)} (${esc(a.agency)}) becomes your ${esc(a.tierName)} agent for the rest of this season.</p><p>Fee: <b>${money(a.fee)}</b>, paid now. Commission: ${pct(a.commission)}. You can sign one agent a season.</p>`,
      ok: `Sign for ${money(a.fee)}`,
      onOk: () => applyPlan(this, { agent: id }, `${esc(a.name)} is your agent this season.`),
    });
  }

  decide(id, choice) {
    const career = careerOf(this.ctx);
    if (!career) return;
    const { c } = decisionLabel(career, id, choice);
    applyPlan(this, { decide: { [id]: choice } }, `Answer sent: ${esc(c?.label || 'done')}.`);
  }

  render() {
    if (!this.root) return;
    const career = careerOf(this.ctx);
    if (!career) { this.paint(`<div class="kcw">${empty('There is no career yet.')}</div>`); return; }
    const v = careerView(career), wo = weekOptions(career);
    const live = !v.retired && !wo.retired;
    const open = (id) => (v.unlocked || []).includes(id);
    const cur = v.agent?.agent || null;
    const decisions = wo.decisions || [];
    const parts = [];
    if (v.agent) {
      const mine = (wo.agents || []).find((a) => a.current);
      parts.push(section('Your agent', cur
        ? card({ title: esc(cur.name), sub: `${esc(cur.agency)} · ${esc(cur.tierName)} agent · season ${cur.season}`, cls: 'hot',
          body: `<ul class="kcw-list">${handles(cur.tier, open).map((t) => `<li>${t}</li>`).join('')}</ul>`
            + row('Style', STYLE[cur.style] || esc(cur.style)) + row('Commission', pct(cur.commission))
            + (mine?.pitch ? `<p class="kcw-q">“${esc(mine.pitch)}”</p>` : '') })
        : note(v.agent.lapsed ? 'Your agent’s season is over. You can sign an agent for this season.' : 'You have no agent. You can sign one agent each season.')));
    }
    const agentOffers = decisions.filter((d) => /agent/.test(d.kind || ''));
    if (agentOffers.length) parts.push(section('Waiting for your answer', `<div class="k-grid wide">${agentOffers.map((d) => offerCard(d, v.week, live)).join('')}</div>`));
    if (wo.agents) {
      const list = wo.agents.map((a) => {
        const why = a.current ? 'Your agent this season.' : cur ? 'You already have an agent this season.'
          : !a.willing ? 'Not taking on players at your stage yet.' : v.money < a.fee ? `You need ${money(a.fee)}; you have ${money(v.money)}.` : '';
        return card({
          title: esc(a.name), sub: `${esc(a.agency)} · ${esc(a.tierName)} · ${STYLE[a.style] || esc(a.style)}`, cls: a.current ? 'hot' : a.willing ? '' : 'dim',
          body: `<p class="kcw-q">“${esc(a.pitch)}”</p>` + row('Fee for the season', money(a.fee)) + row('Commission', pct(a.commission))
            + `<ul class="kcw-list">${handles(a.tier, open).map((t) => `<li>${t}</li>`).join('')}</ul>` + (why ? `<p class="kcw-why">${why}</p>` : ''),
          actions: btn('Sign', 'cw-sign', { kind: 'buy', data: { id: a.id }, disabled: !live || !!why, sub: money(a.fee) }),
        });
      }).join('');
      parts.push(section(`Agents this season · you have ${money(v.money)}`, list ? `<div class="k-grid wide">${list}</div>` : empty('No agents are on the market.')));
    }
    const sponsorOffers = decisions.filter((d) => /sponsor/.test(d.kind || ''));
    if (sponsorOffers.length) parts.push(section('Sponsor offers', `<div class="k-grid wide">${sponsorOffers.map((d) => offerCard(d, v.week, live)).join('')}</div>`));
    if (v.sponsors) {
      parts.push(section('Your sponsors', v.sponsors.length
        ? `<div class="k-grid wide">${v.sponsors.map((d) => dealCard(d, v.week)).join('')}</div>`
        : empty('You have no sponsor deals right now.')));
    }
    this.paint(`<div class="kcw">${parts.join('') || empty('Nothing to show here yet.')}</div>`);
  }
}

injectStyle('k-career-world', `
.kcw { display: flex; flex-direction: column; gap: 12px; }
.kcw .k-btn { min-height: 44px; min-width: 44px; }
.kcw .k-btn:focus-visible { outline: 3px solid #dce86a; outline-offset: 2px; }
.kcw-sec { display: flex; flex-direction: column; gap: 8px; }
.kcw-sec > h3 { margin: 4px 0 0; font: 900 11px/1.3 inherit; letter-spacing: 0.16em; text-transform: uppercase; color: #b7c6bc; }
.kcw-p { margin: 0 0 6px; }
.kcw-q { margin: 6px 0 0; font-style: italic; color: #e7edd8; }
.kcw-why { margin: 6px 0 0; color: #a9bbaf; font-size: 11.5px; }
.kcw-list { margin: 0 0 4px; padding-left: 18px; }
.kcw-tag { display: inline-block; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.1); font-size: 11px; font-weight: 800; }
.kcw-tag.on { background: #dce86a; color: #18200a; }
.kcw-tag.bad { background: #ff4a3d; color: #fff; }
.kcw-wrap { overflow-x: auto; }
.kcw-stats { display: flex; gap: 18px; flex-wrap: wrap; }
.kcw-split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-height: 520px) {
  .kcw { gap: 8px; }
  .kcw .k-grid, .kcw .k-grid.wide { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
  .kcw .k-card { padding: 8px 10px; gap: 6px; }
  .kcw .k-card-b { font-size: 11.5px; line-height: 1.4; }
  .kcw .k-table th, .kcw .k-table td { padding: 3px 6px; }
  .kcw .k-btn { min-height: 44px; padding: 4px 12px; }
  .kcw-sec > h3 { font-size: 10px; }
}
`);

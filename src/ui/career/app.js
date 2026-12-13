// The Career section: one shell with tabs. Before a career exists it shows the
// athlete creator. Tabs for later systems appear only when the career has
// revealed them, so the player never sees what is still to come. Each tab is
// its own Screen rendered into the shell's body.
import { Screen, btn, tabs, esc, money, injectStyle } from '../kit.js';
import { careerView, applyMatch, skipMatch, retire } from '../../career/index.js';
import { CreateScreen } from './create.js';
import { WeekScreen } from './week.js';
import { EventsScreen } from './events.js';
import { LifeTabs } from './life.js';

const CORE = [
  { id: 'week', label: 'This week', Screen: WeekScreen },
  { id: 'events', label: 'Tour', Screen: EventsScreen },
];

export class CareerApp extends Screen {
  // ctx: the menu context, plus ctx.playCareer(spec) to start a Career match.
  constructor(ctx) {
    super(ctx);
    this.tab = 'week';
    this.screens = {};
    this.lastSpec = null;
    this.report = null;
    this.on({
      tab: (d) => { this.tab = d.id; this.render(); },
      back: () => this.ctx.go('home'),
      retire: () => this.ctx.confirm({
        title: 'Retire',
        html: 'End this playing career? Your record stays, and if you have earned it the academy and club ownership stay open.',
        ok: 'RETIRE',
        onOk: () => { retire(this.career(), 'choice'); this.ctx.commit(); this.render(); },
      }),
      'report-done': () => { this.report = null; this.render(); },
    });
  }

  career() { return this.ctx.profile().career || null; }

  // The tabs this career has revealed.
  tabList(view) {
    const open = new Set(view?.unlocked || []);
    return [...CORE, ...LifeTabs.filter((t) => open.has(t.system))];
  }

  screenFor(t) {
    if (!this.screens[t.id]) {
      const ctx = { ...this.ctx, lastSpec: () => this.lastSpec };
      this.screens[t.id] = t.id === 'week' ? new t.Screen(ctx, { onPlay: (spec) => this.play(spec) }) : new t.Screen(ctx);
    }
    return this.screens[t.id];
  }

  play(spec) {
    this.lastSpec = spec;
    this.ctx.playCareer(spec);
  }

  // Called by the integrator when a Career match ends (or is forfeited).
  afterMatch(spec, result) {
    const career = this.career();
    if (!career || !spec) return null;
    const report = result ? applyMatch(career, spec, result) : skipMatch(career, spec, 'withdraw');
    this.ctx.commit();
    this.report = report;
    this.tab = 'week';
    this.ctx.guide?.system(report?.unlocked || []);
    return report;
  }

  render() {
    if (!this.root) return;
    injectStyle('k-career-app', STYLE);
    const career = this.career();
    if (!career) {
      this.paint(`<div class="k-screen ca">${this.headBar(null)}<div class="ca-body" id="ca-body"></div></div>`);
      const body = this.root.querySelector('#ca-body');
      if (!this.create) this.create = new CreateScreen(this.ctx, () => { this.screens = {}; this.tab = 'week'; this.render(); });
      if (body) { this.create.mount(body); this.create.render(); }
      return;
    }
    const view = careerView(career);
    const list = this.tabList(view);
    if (!list.some((t) => t.id === this.tab)) this.tab = 'week';
    this.paint(`<div class="k-screen ca">${this.headBar(view)}${tabs(list.map((t) => [t.id, t.label, t.id === 'week' && view.decisionsWaiting ? String(view.decisionsWaiting) : false]), this.tab)}`
      + `${this.report ? this.reportCard(this.report) : ''}<div class="ca-body" id="ca-body"></div></div>`);
    const body = this.root.querySelector('#ca-body');
    const t = list.find((x) => x.id === this.tab);
    if (body && t) { const s = this.screenFor(t); s.mount(body); s.render(); }
    if (t?.id === 'week') this.ctx.guide?.screen('week');
    else if (t?.id === 'events') this.ctx.guide?.screen('events');
  }

  headBar(view) {
    const right = view
      ? `<span class="k-pill">${esc(view.date)}</span><span class="k-pill">Level ${esc(view.levelText)} · ${esc(view.rank)}</span><span class="k-pill">${money(view.money)}</span>`
        + (view.retired ? '' : btn('Retire', 'retire', { kind: 'ghost' }))
      : '';
    return `<div class="k-head"><div><h2>${view ? esc(view.name) : 'Career'}</h2><p>${view ? esc(view.title || '') : 'One athlete\u2019s life on the tour. Create your athlete to begin.'}</p></div>`
      + `<div class="k-head-r">${right}${btn('Main menu', 'back', { kind: 'ghost' })}</div></div>`;
  }

  reportCard(r) {
    const lines = [];
    if (r.ok === false) lines.push(esc(r.message || 'That match could not be recorded.'));
    else {
      const score = (r.score || []).map((g) => `${g.near}–${g.far}`).join(', ');
      lines.push(r.walkover ? (r.reason === 'injury' ? 'Withdrawn injured: the match is a walkover.' : 'Withdrawn: the match is a walkover.')
        : `${r.forfeit ? (r.won ? 'Won when your opponent retired' : 'Retired from the match') : r.won ? 'Won' : 'Lost'}${score ? ` · ${score}` : ''}`);
      if (r.money) lines.push(`${r.money > 0 ? 'Earned' : 'Spent'} ${money(Math.abs(r.money))}.`);
      for (const inj of r.injuries || []) lines.push(`Injury: ${esc(inj.grade || '')} ${esc(inj.region || '')}.`);
      if ((r.publicInjuries || []).length) lines.push('Your injury is now public.');
      if ((r.unlocked || []).length) lines.push('Something new has opened in your career.');
      lines.push(r.next ? 'You have another match this week.' : 'No more matches this week.');
    }
    return `<div class="k-card hot ca-report"><div class="k-card-h"><b>Match report</b></div><div class="k-card-b">${lines.filter(Boolean).map((l) => `<p>${l}</p>`).join('') || '<p>The result is in your record.</p>'}</div>`
      + `<div class="k-card-a">${btn('OK', 'report-done', { kind: 'primary' })}</div></div>`;
  }
}

const STYLE = `
.ca .ca-body { min-height: 200px; }
.ca .ca-report p { margin: 2px 0; }
@media (max-height: 520px) { .ca { gap: 6px; } }
`;

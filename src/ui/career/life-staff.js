// Career "Staff" tab: your personal team by role (one clear effect each, wage
// and contract), the club's staff, and the hiring market. Hiring and
// releasing are confirmed first, then go through planWeek.
import { Screen, btn, card, esc, row } from '../kit.js';
import { careerView, weekOptions } from '../../career/index.js';
import { lifeCareer, section, nothing, cash, perWeek, cap, plain, toggle, confirmAction, runPlan } from './life-common.js';

export class StaffTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.terms = {}; // candidate id -> contract weeks picked
    this.on({
      'staff-term': (d) => {
        const at = String(d.id).lastIndexOf(':');
        this.terms[d.id.slice(0, at)] = Number(d.id.slice(at + 1));
        this.render();
      },
      'staff-hire': (d) => this.hire(d.id),
      'staff-release': (d) => this.release(d.id),
    });
  }

  staff() {
    const career = lifeCareer(this.ctx);
    const opts = career ? weekOptions(career) : null;
    return { career, opts, staff: opts?.ok ? opts.staff : null };
  }

  termOf(c) {
    const list = c.contracts?.length ? c.contracts : [];
    if (list.includes(this.terms[c.id])) return this.terms[c.id];
    return list.length ? list[Math.floor(list.length / 2)] : undefined;
  }

  hire(id) {
    const { career, staff } = this.staff();
    const c = staff?.market.find((m) => m.id === id);
    if (!c) return;
    const weeks = this.termOf(c);
    const plan = weeks ? { hire: [id], contract: weeks } : { hire: [id] };
    confirmAction(this.ctx, {
      title: `Hire ${esc(c.name)}?`,
      html: `<p>${esc(c.name)} joins your team as ${esc(c.roleName)} (${esc(c.tier)})${weeks ? ` for ${weeks} weeks` : ''}.</p>`
        + `<p>You pay a signing fee now, then ${perWeek(c.wage)}. You have ${cash(careerView(career).money)}.</p>`,
      ok: 'Hire',
    }, () => runPlan(this, plan, (res) => {
      const x = res.results.find((r) => r.kind === 'hire');
      return `${c.name} joins your team${weeks ? ` for ${weeks} weeks` : ''}.${x?.cost ? ` Signing fee: ${cash(x.cost)}.` : ''}`;
    }));
  }

  release(role) {
    const { staff } = this.staff();
    const m = staff?.team.personal.find((x) => x.role === role);
    if (!m) return;
    confirmAction(this.ctx, {
      title: `Release ${esc(m.name)}?`,
      html: `<p>${esc(m.name)} stops working as your ${esc(String(m.roleName).toLowerCase())} straight away.</p>`
        + `<p>Ending a contract early means a payout of part of the wages left${m.weeksLeft ? ` (${m.weeksLeft} weeks to go)` : ''}.</p>`,
      ok: 'Release',
      kind: 'danger',
    }, () => runPlan(this, { release: [role] }, (res) => {
      const x = res.results.find((r) => r.kind === 'release');
      return `${m.name} has left your team.${x?.cost ? ` Payout: ${cash(x.cost)}.` : ''}`;
    }));
  }

  member(m, actions = '') {
    const body = `<p class="cl-effect">${esc(m.effect)}</p>`
      + (m.from === 'club' ? row('Paid by', 'Your club') : row('Wage', perWeek(m.wage)))
      + (m.weeksLeft != null ? row('Contract', `${m.weeksLeft} week${m.weeksLeft === 1 ? '' : 's'} left`) : '')
      + (m.mood ? row('Relationship', esc(cap(plain(m.mood)))) : '');
    return card({ title: esc(m.name), sub: `${esc(m.roleName)} · ${esc(m.tier)}`, body, actions });
  }

  candidate(c, { off, filled }) {
    const weeks = this.termOf(c);
    const has = filled.has(c.role);
    const terms = (c.contracts || []).map((w) => toggle(`${w} wk`, 'staff-term', { on: w === weeks, id: `${c.id}:${w}`, title: `${w}-week contract` })).join('');
    const body = `<p class="cl-effect">${esc(c.effect)}</p>`
      + (Array.isArray(c.specialties) && c.specialties.length ? row('Works on', esc(c.specialties.map(plain).join(', '))) : '')
      + row('Wage', perWeek(c.wage))
      + (terms ? `<div class="cl-terms" role="group" aria-label="Contract length">${terms}</div>` : '');
    const sub = has ? `Release your ${esc(String(c.roleName).toLowerCase())} first` : weeks ? `${weeks} weeks` : '';
    return card({
      title: esc(c.name), sub: `${esc(c.roleName)} · ${esc(c.tier)}`, body, cls: has ? 'dim' : '',
      actions: btn('Hire', 'staff-hire', { kind: 'buy', data: { id: c.id }, disabled: off || has, sub }),
    });
  }

  render() {
    if (!this.root) return;
    const { career, opts, staff } = this.staff();
    if (!staff) { this.paint(`<div class="cl-life">${section('Staff')}${nothing()}</div>`); return; }
    const { team, market } = staff;
    const off = !!opts.retired;
    const filled = new Set(team.personal.map((m) => m.role));
    const money = careerView(career).money;
    const grid = (items) => `<div class="k-grid">${items.join('')}</div>`;
    const html = section('Your team', 'Each person does one clear job for you', `<span class="k-pill">Wages ${perWeek(team.wages)}</span><span class="k-pill">You have ${cash(money)}</span>`)
      + (team.personal.length
        ? grid(team.personal.map((m) => this.member(m, btn('Release', 'staff-release', { kind: 'danger', data: { id: m.role }, disabled: off }))))
        : nothing('Nothing here yet. Hire someone from the market below.'))
      + section('Club staff', 'People your club lends you')
      + (team.club.length ? grid(team.club.map((m) => this.member(m))) : nothing())
      + section('Hiring market', 'Pick a contract length, then hire')
      + (market.length ? grid(market.map((c) => this.candidate(c, { off, filled }))) : nothing());
    this.paint(`<div class="cl-life">${html}</div>`);
  }
}

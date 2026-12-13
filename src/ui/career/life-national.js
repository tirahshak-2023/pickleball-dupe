// Career "National" tab: selection for the national team, the squad when
// known, upcoming tours (the player may decline availability for a tour, never
// leave the team), caps and the group tables.
import { Screen, btn, card, row, note, empty, esc, stat } from '../kit.js';
import { careerView, weekOptions } from '../../career/index.js';
import { careerOf, applyPlan, ask, section, inWeeks } from './life-agent.js';

const signedNum = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

function groupTable(group, i, nation) {
  const rows = group.slice().sort((a, b) => (b.pts || 0) - (a.pts || 0) || ((b.rf || 0) - (b.ra || 0)) - ((a.rf || 0) - (a.ra || 0)));
  return card({
    title: `Group ${String.fromCharCode(65 + i)}`,
    body: '<div class="kcw-wrap"><table class="k-table"><thead><tr><th>#</th><th>NATION</th><th>P</th><th>W</th><th>L</th><th title="Rubbers won minus lost">+/−</th><th>PTS</th></tr></thead><tbody>'
      + rows.map((r, k) => `<tr${r.code === nation ? ' class="me"' : ''}><td>${k + 1}</td><td>${esc(r.name || r.code)}${r.code === nation ? ' (you)' : ''}</td><td>${r.p ?? 0}</td><td>${r.w ?? 0}</td><td>${r.l ?? 0}</td><td>${signedNum((r.rf || 0) - (r.ra || 0))}</td><td><b>${r.pts ?? 0}</b></td></tr>`).join('')
      + '</tbody></table></div>',
  });
}

export class NationalTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({ 'cw-decline': (d) => this.decline(d.id) });
  }

  decline(id) {
    const career = careerOf(this.ctx);
    const f = career && (weekOptions(career).fixtures || []).find((x) => x.kind === 'national' && String(x.id) === String(id));
    if (!f || !f.declinable) return;
    ask(this.ctx, {
      title: 'Decline this tour?',
      html: `<p>You tell the selection committee you are not available for <b>${esc(f.name)}</b>. You will not play in this tour.</p><p>You stay in contention for the national team.</p>`,
      ok: 'Decline this tour',
      onOk: () => applyPlan(this, { withdraw: [f.id] }, 'You told the committee you are not available for this tour.'),
    });
  }

  render() {
    if (!this.root) return;
    const career = careerOf(this.ctx);
    if (!career) { this.paint(`<div class="kcw">${empty('There is no career yet.')}</div>`); return; }
    const v = careerView(career), wo = weekOptions(career);
    const n = v.national;
    if (!n) { this.paint(`<div class="kcw">${empty('Nothing to show here yet.')}</div>`); return; }
    const live = !v.retired && !wo.retired;
    const tours = (wo.fixtures || []).filter((f) => f.kind === 'national');
    const next = n.nextWindow ? inWeeks(n.nextWindow.week - v.week) : null;
    const status = n.declined ? '<span class="kcw-tag bad">Not available</span>' : n.selected ? '<span class="kcw-tag on">In the squad</span>' : '<span class="kcw-tag">Not selected</span>';
    const parts = [];
    parts.push(card({
      title: `${esc(n.name)} national team`, sub: n.committee ? `Selection committee chair: ${esc(n.committee)}` : '', cls: n.selected && !n.declined ? 'hot' : '',
      body: `<div class="kcw-stats">${stat('Caps', n.caps || 0)}${stat('Next tour', next || 'None this season')}${stat('Selection', status)}</div>`
        + (n.declined ? note('You told the committee you are not available for the next tour.')
          : n.selected ? note('You are in the squad for the next tour.')
            : note('You are not in the squad for the next tour. The committee names the squad before each tour.')),
    }));
    if (Array.isArray(n.squad) && n.squad.length) {
      parts.push(section('Squad', card({ body: `<ul class="kcw-list">${n.squad.map((p) => {
        const name = typeof p === 'string' ? p : p.name;
        return `<li>${esc(name)}${p === 'me' || p?.id === 'me' ? ' (you)' : ''}</li>`;
      }).join('')}</ul>` })));
    }
    parts.push(section('Upcoming tours', tours.length ? `<div class="k-grid wide">${tours.map((f) => card({
      title: esc(f.name), sub: typeof f.week === 'number' ? inWeeks(f.week - v.week) : '', cls: f.declined ? 'dim' : f.selected ? 'hot' : '',
      body: (f.declined ? '<span class="kcw-tag bad">You are not available</span>' : f.selected ? '<span class="kcw-tag on">You are in the squad</span>' : '<span class="kcw-tag">Not selected</span>')
        + '<p class="kcw-why">National-team matches use Pro controls.</p>',
      actions: f.declinable && !f.declined ? btn('Decline availability for this tour', 'cw-decline', { kind: 'danger', data: { id: f.id }, disabled: !live }) : '',
    })).join('')}</div>` : empty(next ? `The next tour is ${next}.` : 'No tours coming up.')));
    if (Array.isArray(n.table) && n.table.length) {
      parts.push(section('Groups', `<div class="k-grid wide">${n.table.map((g, i) => groupTable(g, i, n.nation)).join('')}</div>`
        + (n.champion ? card({ body: row('Champion', esc(n.champion)) }) : '')));
    }
    this.paint(`<div class="kcw">${parts.join('')}</div>`);
  }
}

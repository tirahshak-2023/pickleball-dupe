// Career "Club" tab: the athlete's club (squad and their place in it, the
// people who run it, the next tie and its lineup, the league table and the
// contract) and the club offers waiting for an answer. Leaving a club is
// always the player's own choice: only accepting another offer takes them away.
import { Screen, card, row, note, empty, esc, money, lv, stat } from '../kit.js';
import { careerView, weekOptions } from '../../career/index.js';
import { careerOf, applyPlan, ask, offerCard, decisionLabel, section, inWeeks } from './life-agent.js';

const female = (g) => /^(f|w|woman|women|female)$/i.test(String(g || ''));
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const signedNum = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const OFFER = /^(club|renewal|trial|transfer)/;

function squadTable(list, label) {
  const sorted = list.slice().sort((a, b) => (b.level || 0) - (a.level || 0));
  return `<div><small class="kcw-why">${label}</small><table class="k-table"><thead><tr><th>#</th><th>PLAYER</th><th>LEVEL</th></tr></thead><tbody>`
    + sorted.map((p, i) => `<tr${p.id === 'me' ? ' class="me"' : ''}><td>${i + 1}</td><td>${esc(p.name || 'Unknown')}${p.id === 'me' ? ' (you)' : ''}</td><td>${lv(p.level)}</td></tr>`).join('')
    + '</tbody></table></div>';
}

function tieCard(f) {
  const st = f.status === 'selected' ? '<span class="kcw-tag on">You are in the lineup</span>'
    : f.status === 'not selected' ? '<span class="kcw-tag">You are not in the lineup this week</span>'
      : `<span class="kcw-tag">${esc(String(f.status || 'Team news to come').replace(/^./, (c) => c.toUpperCase()))}</span>`;
  const lineup = Array.isArray(f.lineup) && f.lineup.length
    ? `<ul class="kcw-list">${f.lineup.map((x) => `<li>${esc(typeof x === 'string' ? x : [x.rubber || x.event, x.name || (x.players || []).join(' / ')].filter(Boolean).join(': '))}</li>`).join('')}</ul>` : '';
  return card({ title: esc(f.name), sub: f.home ? `${esc(f.home)} v ${esc(f.away)}` : '', body: st + lineup });
}

export class ClubTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({ 'cw-decide': (d) => this.decide(d.d, d.c) });
  }

  decide(id, choice) {
    const career = careerOf(this.ctx);
    if (!career) return;
    const { d, c } = decisionLabel(career, id, choice);
    const club = careerView(career).club;
    const send = () => applyPlan(this, { decide: { [id]: choice } }, `Answer sent: ${esc(c?.label || 'done')}.`);
    const leaving = club && d && d.kind === 'club' && /accept|sign|join|yes|take/i.test(`${c?.id} ${c?.label}`);
    if (!leaving) { send(); return; }
    ask(this.ctx, {
      title: 'Leave your club?',
      html: `<p>${esc(d.title)}</p><p>Accepting means leaving <b>${esc(club.name)}</b> and your contract there. It is your choice alone.</p>`,
      ok: c?.label || 'Accept',
      onOk: send,
    });
  }

  render() {
    if (!this.root) return;
    const career = careerOf(this.ctx);
    if (!career) { this.paint(`<div class="kcw">${empty('There is no career yet.')}</div>`); return; }
    const v = careerView(career), wo = weekOptions(career);
    const live = !v.retired && !wo.retired;
    const c = v.club;
    const fixtures = wo.fixtures || [];
    const ties = fixtures.filter((f) => f.kind === 'league');
    const trials = fixtures.filter((f) => f.kind === 'trial');
    const offers = (wo.decisions || []).filter((d) => OFFER.test(d.kind || ''));
    const parts = [];
    if (c) {
      const squad = c.squad || [];
      const me = squad.find((p) => p.id === 'me');
      const mine = squad.filter((p) => female(p.gender) === female(me?.gender));
      const place = me ? mine.slice().sort((a, b) => (b.level || 0) - (a.level || 0)).findIndex((p) => p.id === 'me') + 1 : 0;
      parts.push(card({
        title: esc(c.name), sub: [c.city, c.league, c.division].filter(Boolean).map(esc).join(' · '), cls: 'hot',
        body: `<div class="kcw-stats">${stat('League place', c.position ? ord(c.position) : '—')}${stat('Pay a week', money(c.pay))}${me ? stat('Squad place', `${ord(place)} of ${mine.length}`) : ''}</div>`,
      }));
      parts.push(section('Squad', (me ? note(`You are ${ord(place)} of ${mine.length} ${female(me.gender) ? 'women' : 'men'} in the squad by Level.`) : '')
        + `<div class="kcw-split">${squadTable(squad.filter((p) => female(p.gender)), 'Women')}${squadTable(squad.filter((p) => !female(p.gender)), 'Men')}</div>`));
      parts.push(section('Management', card({ body: row('Manager', esc(c.manager || '—')) + row('Owner', esc(c.owner || '—')) + '<p class="kcw-why">The manager picks the lineup for each tie.</p>' })));
      parts.push(section('Next tie', ties.length ? `<div class="k-grid wide">${ties.map(tieCard).join('')}</div>` : empty('No league tie this week.')));
      if (Array.isArray(c.fixtures) && c.fixtures.length) {
        parts.push(section('Fixtures', card({ body: c.fixtures.map((f) => row(esc(f.name || `${f.home} v ${f.away}`), esc(f.date || (typeof f.week === 'number' ? inWeeks(f.week - v.week) : '')))).join('') })));
      }
      if (c.table?.length) {
        parts.push(section(`League table${c.division ? ` · ${esc(c.division)}` : ''}`, card({ body: '<div class="kcw-wrap"><table class="k-table"><thead><tr><th>#</th><th>CLUB</th><th>P</th><th>W</th><th>L</th><th title="Rubber difference">+/−</th><th>PTS</th></tr></thead><tbody>'
          + c.table.map((r, i) => `<tr${r.id === c.id ? ' class="me"' : ''}><td>${i + 1}</td><td>${esc(r.name)}${r.id === c.id ? ' (your club)' : ''}</td><td>${r.p ?? 0}</td><td>${r.w ?? 0}</td><td>${r.l ?? 0}</td><td>${signedNum(r.rd || 0)}</td><td><b>${r.pts ?? 0}</b></td></tr>`).join('')
          + '</tbody></table></div>' })));
      }
      parts.push(section('Your contract', card({
        body: row('Pay', `${money(c.pay)} a week`) + row('Runs until', c.until ? `End of season ${esc(c.until)}` : 'No end date')
          + (c.face ? row('Face of the club', 'Yes') : '') + '<p class="kcw-why">Nobody can make you leave. You leave only by accepting another offer or when the contract ends.</p>',
      })));
    }
    if (trials.length) parts.push(section('Trials', `<div class="k-grid wide">${trials.map((f) => card({ title: esc(f.name), sub: typeof f.week === 'number' ? inWeeks(f.week - v.week) : '', body: 'A practice game against one of their squad. Play it like a match.' })).join('')}</div>`));
    if (offers.length) {
      const extra = c ? note(`Leaving ${esc(c.name)} is always your choice: only accepting an offer takes you away.`) : '';
      parts.push(section('Club offers', extra + `<div class="k-grid wide">${offers.map((d) => offerCard(d, v.week, live)).join('')}</div>`));
    }
    if (!c && !parts.length && (v.unlocked || []).includes('clubs')) parts.push(note('You are not in a club right now.'));
    this.paint(`<div class="kcw">${parts.join('') || empty('Nothing to show here yet.')}</div>`);
  }
}

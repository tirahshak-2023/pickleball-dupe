// Career events: Career Level, tour ranking, the coming weeks, this week's
// draws, opens taking entries (ENTER spends the entry fee through
// career.planWeek) and recent results. Shows only what careerView and
// weekOptions contain: systems not revealed yet are null and stay hidden.
import { Screen, injectStyle, btn, esc, head, card, row, stat, empty, note, money, lv, fmt } from '../kit.js';
import { careerView, weekOptions, planWeek } from '../../career/index.js';
import { DIVISION_BY_ID } from '../../career/world.js';

const DISC = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed' };
const STAGE = { W: 'Champion', F: 'Final', SF: 'Semi-final', QF: 'Quarter-final', R16: 'Round of 16', R32: 'Round of 32' };
const discName = (d) => DISC[d] || esc(d);
const divName = (id) => esc(DIVISION_BY_ID[id]?.name || id || '');

export class EventsScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({
      back: () => this.ctx.go?.('hub'),
      'ev-enter': (d) => this.enter(d.id, d.partner || null),
    });
  }

  career() { return this.ctx.profile()?.career || null; }

  enter(key, partner) {
    const career = this.career();
    if (!career || !key) return;
    const [event, disc, div] = String(key).split(':');
    const res = planWeek(career, { enter: [partner ? { event, disc, div, partner } : key] });
    const r = (res.results || []).find((x) => x.kind === 'enter');
    if (res.ok && r?.ok) {
      this.ctx.commit();
      this.ctx.toast?.(`Entered: ${discName(disc)}, ${divName(div)} division. Paid ${money(r.cost)}.`, 2600);
    } else {
      this.ctx.toast?.(esc(r?.message || res.message || 'That entry did not go through.'), 3000);
    }
    this.render();
  }

  levelCard(v) {
    return card({
      title: 'Career Level', sub: v.provisional ? 'Provisional: settles as you play more matches' : '',
      body: `<div class="ev-stats">${stat('Level', `${esc(v.levelText)}${v.provisional ? '<i class="ev-prov">?</i>' : ''}`)}${stat('Rank', esc(v.rank))}${stat('Division', esc(v.division?.name))}${stat('Best', lv(v.bestLevel))}</div>`,
    });
  }

  rankCard(t) {
    const rows = Object.entries(t).map(([disc, r]) => row(discName(disc), r?.rank ? `#${fmt(r.rank)} · ${fmt(r.points)} Tour Points` : 'Not ranked yet')).join('');
    return card({ title: 'Tour ranking', body: rows });
  }

  upcomingCard(v) {
    const rows = (v.upcoming || []).map((u) => row(`${esc(u.date)}${u.week === v.week ? ' <span class="k-pill">This week</span>' : ''}`, esc(u.title))).join('');
    return card({ title: 'Coming up', body: rows || empty('No events in the next few weeks.') });
  }

  fixtureLine(f) {
    const bits = [];
    if (f.kind === 'league') bits.push(`${esc(f.home)} vs ${esc(f.away)}`);
    if (f.category) bits.push(esc(f.category));
    if (f.division) bits.push(`${esc(f.division)} division`);
    if (f.status === 'drawn' || f.status === 'done') bits.push(f.seed ? `Seed ${fmt(f.seed)}` : 'Unseeded');
    if (f.roundName || f.round !== undefined) bits.push(esc(f.roundName || `Round ${Number(f.round) + 1}`));
    if (f.kind === 'national') bits.push(f.declined ? 'You declined this call-up' : f.selected ? 'You are in the squad' : '');
    const status = f.status === 'done' ? 'Finished' : f.status === 'drawn' ? 'Draw made' : '';
    return `<div class="ev-fx"><b>${esc(f.name)}</b><small>${bits.filter(Boolean).join(' · ')}${status ? ` · ${status}` : ''}</small></div>`;
  }

  entryCard(f) {
    const opts = (f.options || []).map((o) => {
      if (o.entered) return `<div class="ev-opt"><b>${discName(o.disc)}</b><span class="k-pill ev-in">✓ Entered: ${divName(o.entered.div)} division</span></div>`;
      const divs = (o.divisions || []).map((d) => {
        const partner = o.disc === 'singles' ? null : d.partners?.[0] || null;
        const needsPartner = o.disc !== 'singles' && !partner;
        const blocked = d.accepted === false || needsPartner;
        const sub = d.accepted === false ? 'Tour Points too low' : needsPartner ? 'No partner available'
          : `${money(d.fee)} entry${partner ? ` · with ${esc(partner.name)}` : ''}${d.wildcard ? ' · wildcard' : ''}`;
        return btn(`Enter ${esc(d.name)}`, 'ev-enter', { kind: 'buy', disabled: blocked, sub, cls: 'ev-go', data: { id: `${f.id}:${o.disc}:${d.id}`, partner: partner?.id } });
      }).join('');
      return `<div class="ev-opt"><b>${discName(o.disc)}</b><div class="ev-divs">${divs || '<small>No division open to you.</small>'}</div></div>`;
    }).join('');
    const where = [f.city, f.nation].filter(Boolean).map(esc).join(', ');
    return card({
      title: esc(f.name), sub: `${esc(f.date || '')}${where ? ` · ${where}` : ''}${f.travel ? ` · travel ${money(f.travel)}` : ''}`,
      body: opts || empty('No draws open to you.'),
    });
  }

  resultsCard(list) {
    const rows = list.map((r) => row(`${esc(r.name)} <small>${discName(r.disc)}, ${divName(r.div)}</small>`,
      `${esc(STAGE[r.stage] || r.stage)}${r.points ? ` · ${fmt(r.points)} pts` : ''}${r.prize ? ` · ${money(r.prize)}` : ''}`)).join('');
    return card({ title: 'Recent results', body: rows || empty('No results yet. Enter an open to get started.') });
  }

  render() {
    if (!this.root) return;
    const career = this.career();
    const back = btn('‹ Back', 'back', { kind: 'ghost' });
    const v = careerView(career);
    if (!v) { this.paint(`<div class="k-screen ev">${head('Events', '', back)}${empty('Create a career first.')}</div>`); return; }
    const o = weekOptions(career);
    const fx = o.ok ? o.fixtures || [] : [];
    const now = fx.filter((f) => f.status !== 'entries');
    const open = fx.filter((f) => f.status === 'entries');
    this.paint('<div class="k-screen ev">'
      + head('Events', `${esc(v.date)} · ${esc(v.title)}`, back)
      + (v.retired ? note('This playing career is over.') : '')
      + '<div class="ev-cols"><div class="ev-col">'
      + this.levelCard(v)
      + (v.tourRank ? this.rankCard(v.tourRank) : '')
      + this.upcomingCard(v)
      + this.resultsCard(v.results || [])
      + '</div><div class="ev-col">'
      + card({ title: 'This week', body: now.map((f) => this.fixtureLine(f)).join('') || empty('No matches this week.') })
      + (open.length ? `<h3 class="ev-h">Open for entries</h3>${open.map((f) => this.entryCard(f)).join('')}` : '')
      + '</div></div></div>');
  }
}

injectStyle('ui-career-events', `
.ev-cols { display: grid; grid-template-columns: 1fr 1.25fr; gap: 12px; align-items: start; }
.ev-col { display: flex; flex-direction: column; gap: 10px; max-height: calc(100vh - 200px); overflow-y: auto; scrollbar-width: thin; padding-right: 4px; }
.ev-stats { display: flex; flex-wrap: wrap; gap: 18px; }
.ev-prov { margin-left: 4px; font-style: normal; font-size: 12px; color: #ffd23f; }
.ev-fx { display: flex; flex-direction: column; gap: 2px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.07); }
.ev-fx:last-child { border-bottom: 0; }
.ev-fx small, .k-row small { color: #a9bbaf; font-weight: 600; }
.ev-h { margin: 4px 0 0; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: #c8d4c8; }
.ev-opt { display: flex; flex-direction: column; gap: 6px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.07); }
.ev-opt:last-child { border-bottom: 0; }
.ev-divs { display: flex; flex-wrap: wrap; gap: 6px; }
.ev-go { min-height: 44px; min-width: 120px; }
.ev-in { box-shadow: inset 0 0 0 1px #7dff8a; color: #dfffe0; }
@media (max-height: 520px) {
  .ev-cols { gap: 8px; }
  .ev-col { max-height: calc(100vh - 130px); gap: 8px; }
  .ev-stats { gap: 12px; }
  .ev-fx, .ev-opt { padding: 4px 0; }
}
`);

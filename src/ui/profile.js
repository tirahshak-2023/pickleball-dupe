// The profile screen: the player's name and look, then one card per ladder
// (singles, doubles, mixed) with the Level, rank, best Level, placement status
// and the records kept in the ladder slice (src/meta/ladder.js stats and
// hist), and the arena reached, shown as its theme colours only (no name).
// Edit look opens the character creator; Locker opens the gear screen.
import { Screen, injectStyle, btn, card, esc, bar, head, note, row, stat, empty, fmt, lv } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { ladderCard, publicLevels, arenaOf, LADDERS } from '../meta/ladder.js';
import { RATING } from '../meta/rating.js';
import { arenaBadge } from './season.js';

const words = (v) => String(v ?? '').replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const colour = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c)) ? c : '#888888');
const swatch = (label, c) => `<span class="pf-sw"><i style="background:${esc(colour(c))}" aria-hidden="true"></i>${label}</span>`;

function lookSummary(look = {}) {
  const facts = [
    look.build ? `${words(look.build)} build` : '',
    look.height ? `${words(look.height)} height` : '',
    look.hand ? `Plays ${look.hand === 'left' ? 'left' : 'right'}-handed` : '',
    look.hair ? `${words(look.hair)} hair` : '',
  ].filter(Boolean).join(' · ');
  const colours = [['Hair', look.hairColor], ['Top', look.top], ['Shorts', look.shorts], ['Shoes', look.shoes], ['Paddle', look.paddle]]
    .filter(([, c]) => c).map(([l, c]) => swatch(l, c)).join('');
  return `<p class="pf-facts">${esc(facts || 'Default look')}</p>${colours ? `<div class="pf-sws">${colours}</div>` : ''}`;
}

function records(c) {
  const s = c.stats || {};
  if (!(s.played > 0)) return empty('No ranked matches yet. Ranked Online and Crew matches count here.');
  const recent = (c.hist || []).slice(-5).map(lv).join(' · ');
  return row('Won – lost', `${fmt(s.won)} – ${fmt(s.lost)}`) + row('Win rate', `${Math.round((s.won / s.played) * 100)}%`)
    + row('Points won – lost', `${fmt(s.pf)} – ${fmt(s.pa)}`) + row('Win streak', `${fmt(s.streak)} (best ${fmt(s.bestStreak)})`)
    + (s.left ? row('Matches left early', fmt(s.left)) : '') + (recent ? row('Recent Levels', recent) : '');
}

function ladderHtml(c, entry = {}) {
  const counted = (entry.n || 0) >= RATING.bestFrom;
  const status = c.provisional
    ? `Provisional: ${fmt(c.placementLeft)} placement ${c.placementLeft === 1 ? 'match' : 'matches'} left before your Level settles.`
    : counted ? 'Placed. Your Level moves with every ranked match.' : `Placed. Your best Level counts from ${fmt(RATING.bestFrom)} matches.`;
  return card({
    cls: 'pf-ladder', title: esc(c.name), sub: c.provisional ? 'Provisional' : 'Placed',
    body: `<div class="pf-lv">${stat('Level', c.text, 'pf-big')}${stat('Rank', esc(c.rank.name))}${stat('Best', counted ? lv(entry.best) : '—')}${stat('Matches', fmt(c.matches))}</div>`
      + bar(c.progress) + `<small class="pf-to">${c.next ? `${esc(c.next.rank.name)} from Level ${lv(c.next.level)}` : 'Top rank reached'}</small>`
      + note(status, c.provisional ? 'pf-prov' : '') + `<div class="pf-rec">${records(c)}</div>`,
  });
}

export class ProfileScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({
      back: () => this.ctx.go('hub'),
      'edit-look': () => this.ctx.go('create'),
      locker: () => this.ctx.go('locker'),
    });
  }

  render() {
    if (!this.root) return;
    const p = this.ctx.profile();
    ensureMeta(p, this.ctx.now());
    const pub = publicLevels(p);
    const arena = arenaOf(p);
    const totals = Object.values(p.ladder?.totals || {}).reduce((t, m) => ({ played: t.played + (Number(m?.played) || 0), won: t.won + (Number(m?.won) || 0) }), { played: 0, won: 0 });
    const actions = btn('Edit look', 'edit-look', { kind: 'info' }) + btn('Locker', 'locker', { kind: 'info' }) + btn('‹ Back', 'back', { kind: 'ghost' });
    this.paint(`<div class="k-screen pf">`
      + head(esc(p.name || 'Player'), 'Your Level on each ladder, your records and the arena you have reached.', actions)
      + `<div class="pf-top">`
      + card({ cls: 'pf-look', title: 'Look', body: lookSummary(p.look) })
      + card({ cls: 'pf-arena', title: 'Arena reached', sub: 'Opened by your best Level on any ladder. Arenas never lock again.',
        body: arenaBadge(arena, { big: true }) + row('Best Level ever', lv(pub.best)) + row('All matches played', `${fmt(totals.played)} (${fmt(totals.won)} won)`) })
      + '</div>'
      + `<div class="k-grid pf-ladders">${LADDERS.map((l) => ladderHtml(ladderCard(p, l), p.ladder?.level?.[l])).join('')}</div>`
      + '</div>');
  }
}

injectStyle('ui-profile', `
.pf .k-btn { min-height: 44px; }
.pf-top { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pf-facts { margin: 0 0 8px; font-weight: 800; }
.pf-sws { display: flex; flex-wrap: wrap; gap: 10px; }
.pf-sw { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: #c8d4c8; }
.pf-sw i { width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.4); }
.pf-lv { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; margin-bottom: 6px; }
.pf-big b { font-size: 26px; color: #fff9e7; }
.pf-to { display: block; margin-top: 4px; color: #a9bbaf; font-size: 11px; }
.pf-prov { border-left-color: #6fc8ff; background: rgba(111,200,255,0.1); }
.pf-rec { margin-top: 6px; }
@media (max-height: 520px) {
  .pf-top { gap: 8px; }
  .pf-lv { gap: 10px; }
  .pf-big b { font-size: 20px; }
  .pf-ladders { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .pf .k-card { padding: 8px 10px; gap: 6px; }
}
`);

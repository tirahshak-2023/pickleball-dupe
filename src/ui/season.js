// The season screen: the season number and time left, season points and the
// free track (tiers paid, the current one and the next, with their rewards),
// the highest arena reached this season and, while last season's report is
// waiting, that report with its claim button (season.claimSeasonEnd). Points
// and tier rewards are paid by the match itself (rewards.applyMatch); this
// screen only shows them. Arenas appear as their theme colours, never a name.
// Also exports arenaBadge, used by the profile screen.
import { Screen, injectStyle, btn, card, esc, bar, head, note, row, stat, coins, fmt, lv, timeLeft } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { seasonView, seasonReport, claimSeasonEnd } from '../meta/season.js';
import { arenaById, ARENAS } from '../meta/arenas.js';
import { LADDERS, LADDER_NAMES } from '../meta/ladder.js';

const chestName = (type) => `${String(type).charAt(0).toUpperCase()}${String(type).slice(1)} chest`;

// { coins, chest, item } -> "Season kit + Epic chest + 150 Coins"
export const seasonRewardText = (r = {}) => [r.item === 'season' ? 'Season kit' : '', r.chest ? chestName(r.chest) : '', r.coins ? coins(r.coins) : '']
  .filter(Boolean).join(' + ') || 'Nothing';

// An arena as a colour badge (theme colours and its number only, no name).
export function arenaBadge(a, { big = false } = {}) {
  if (!a) return '';
  const t = a.theme || {};
  return `<span class="ss-arena${big ? ' big' : ''}" role="img" aria-label="Arena ${a.order} of ${ARENAS.length}"`
    + ` style="--a1:${esc(t.primary)};--a2:${esc(t.secondary)};--a3:${esc(t.accent)}"><i aria-hidden="true"></i><b>Arena ${a.order}</b></span>`;
}

function claimText(res) {
  if (!res.report?.reward) return `Season ${res.report?.index ?? ''} report closed.`;
  const c = res.contents;
  const items = (c?.items || []).map((i) => `<b>${esc(i.name)}</b>`).join(', ');
  return `Season reward: ${coins(res.coins)}${c ? ` and a ${esc(chestName(c.type))} with ${coins(c.coins)}${items ? ` and ${items}` : ''}` : ''}.`;
}

export class SeasonScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({
      back: () => this.ctx.go('hub'),
      'season-claim': () => this.claim(),
    });
  }

  claim() {
    const p = this.ctx.profile();
    const res = claimSeasonEnd(p, this.ctx.now());
    if (!res.ok) { this.ctx.toast(esc(res.message), 2400); this.render(); return; }
    this.ctx.toast(claimText(res), 3600);
    this.ctx.commit();
    this.render();
  }

  reportCard(r) {
    const levels = LADDERS.map((l) => row(LADDER_NAMES[l], `${lv(r.levels.start[l])} → ${lv(r.levels.end[l])}`)).join('');
    return card({
      cls: 'hot ss-report', title: `Season ${r.index} is over`, sub: 'Your season report is ready.',
      body: row('Season points', fmt(r.points)) + row('Track tier', `${r.tier} / ${r.tiers}`)
        + row('Matches', `${fmt(r.matches)} (${fmt(r.wins)} won)`) + row('Ranked matches', fmt(r.ranked)) + row('Quests done', fmt(r.quests))
        + row('Best Level', r.best == null ? '—' : lv(r.best)) + row('Highest arena', r.arena ? arenaBadge(arenaById(r.arena)) : 'None')
        + levels + row('Reward', r.reward ? seasonRewardText(r.reward) : 'None') + note(esc(r.message)),
      actions: btn(r.reward ? 'Claim' : 'Close report', 'season-claim', { kind: r.reward ? 'buy' : 'primary', data: { id: 'claim' } }),
    });
  }

  tierTile(t, v) {
    const state = t.reached ? (t.tier === v.tier ? 'cur' : 'got') : (v.next?.tier === t.tier ? 'next' : 'lock');
    const label = { got: '✓ Paid', cur: '✓ Paid · current', next: `${fmt(v.next?.toGo)} points to go`, lock: `${fmt(t.need)} points` }[state];
    return `<li class="ss-t ${state}"><b>Tier ${t.tier}</b><span>${seasonRewardText(t.reward)}</span><small>${label}</small></li>`;
  }

  render() {
    if (!this.root) return;
    const p = this.ctx.profile();
    const now = this.ctx.now();
    ensureMeta(p, now);
    const v = seasonView(p, now);
    const prevNeed = v.next ? (v.track[v.next.tier - 2]?.need || 0) : 0;
    const share = v.next ? (v.points - prevNeed) / Math.max(1, v.next.need - prevNeed) : 1;
    const preview = seasonReport(p);
    const arenaBody = v.arena
      ? arenaBadge(v.arena, { big: true }) + row('Ranked matches', `${fmt(v.ranked)} / ${fmt(v.endMinRanked)} needed`)
        + (preview.reward ? row('Season-end reward so far', seasonRewardText(preview.reward)) : note(esc(preview.message)))
      : note(`No ranked match yet this season. Play ${fmt(v.endMinRanked)} ranked matches to earn a season-end reward from the highest arena you reach.`);
    this.paint(`<div class="k-screen ss">`
      + head(`Season ${v.index}`, 'Every match and quest earns season points. Each tier of the free track pays its reward the moment you reach it.', btn('‹ Back', 'back', { kind: 'ghost' }))
      + (v.pending ? this.reportCard(v.pending) : '')
      + `<div class="ss-sum"><span class="k-pill">${fmt(v.daysLeft)} ${v.daysLeft === 1 ? 'day' : 'days'} left · ends in <span data-timer="season">${timeLeft(v.msLeft)}</span></span>`
      + stat('Season points', fmt(v.points)) + stat('Tier', `${v.tier} / ${v.track.length}`)
      + stat('Next tier', v.next ? `${fmt(v.next.toGo)} to go` : 'Track complete') + '</div>'
      + (v.next ? `<div class="ss-next" role="group" aria-label="Progress to tier ${v.next.tier}">${bar(share)}<small>Tier ${v.next.tier} at ${fmt(v.next.need)} points: ${seasonRewardText(v.track[v.next.tier - 1].reward)}</small></div>` : '')
      + `<div class="ss-cols"><section class="k-card ss-track"><div class="k-card-h"><b>Free track</b><small>${v.tier} of ${v.track.length} tiers paid</small></div>`
      + `<ol class="ss-tiers k-scroll" tabindex="0" aria-label="Season track tiers">${v.track.map((t) => this.tierTile(t, v)).join('')}</ol></section>`
      + card({ cls: 'ss-arena-card', title: 'Highest arena this season', sub: `Started the season in Arena ${v.startArena.order}`, body: arenaBody })
      + '</div></div>');
  }

  tick() {
    if (!this.root) return;
    const v = seasonView(this.ctx.profile(), this.ctx.now());
    for (const el of this.root.querySelectorAll('[data-timer="season"]')) el.textContent = timeLeft(v.msLeft);
  }
}

injectStyle('ui-season', `
.ss .k-btn { min-height: 44px; }
.ss-sum { display: flex; flex-wrap: wrap; align-items: center; gap: 18px; }
.ss-next { display: flex; flex-direction: column; gap: 5px; }
.ss-next small { color: #ffd23f; font-weight: 800; font-size: 11.5px; }
.ss-cols { display: grid; grid-template-columns: 1.6fr 1fr; gap: 12px; align-items: start; }
.ss-tiers { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; max-height: 340px; }
.ss-tiers:focus-visible { outline: 2px solid var(--k-accent, #dce86a); outline-offset: 2px; }
.ss-t { display: flex; flex-direction: column; gap: 3px; padding: 7px 9px; border-radius: 10px; background: rgba(255,255,255,0.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1); font-size: 12px; }
.ss-t b { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; }
.ss-t small { color: #a9bbaf; font-size: 10.5px; }
.ss-t.got small, .ss-t.cur small { color: #7dff8a; }
.ss-t.cur { box-shadow: inset 0 0 0 2px #7dff8a; }
.ss-t.next { box-shadow: inset 0 0 0 2px var(--k-accent, #dce86a); background: rgba(220,232,106,0.1); }
.ss-t.next small { color: #ffd23f; font-weight: 800; }
.ss-t.lock { opacity: 0.7; }
.ss-arena { display: inline-flex; align-items: center; gap: 8px; vertical-align: middle; }
.ss-arena i { width: 34px; height: 20px; border-radius: 6px; background: linear-gradient(135deg, var(--a1) 0 45%, var(--a2) 45% 80%, var(--a3) 80%); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.35); }
.ss-arena.big i { width: 96px; height: 54px; border-radius: 10px; }
.ss-arena.big b { font-size: 18px; }
@media (max-height: 520px) {
  .ss-cols { grid-template-columns: 1.4fr 1fr; gap: 8px; }
  .ss-sum { gap: 12px; }
  .ss-tiers { max-height: calc(100vh - 210px); grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
  .ss-t { padding: 5px 7px; }
  .ss-arena.big i { width: 64px; height: 36px; }
}
`);

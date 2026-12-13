// The quests screen: three daily and three weekly quests with their
// progress, the all-dailies bonus and the one swap a day. Rewards are paid by
// the match itself (rewards.applyMatch); this screen only shows them and
// swaps a quest with quests.rerollQuest. Also exports the quest line and the
// swap flow the hub's right rail uses, and the "quest done" red-dot check.
import { Screen, injectStyle, btn, esc, bar, head, coins, fmt, timeLeft } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { ensureQuests, rerollsLeft, rerollQuest } from '../meta/quests.js';
import { msToNextDay, msToNextWeek } from '../meta/rng.js';
import { QUESTS } from '../meta/economy.js';

export const rewardText = (r) => `${coins(r.coins)}${r.season ? ` · +${fmt(r.season)} season points` : ''}`;

// One quest: title, progress bar, reward and (when allowed) the swap button.
export function questLine(q, i, { canSwap = false } = {}) {
  const shown = Math.min(q.progress, q.target);
  return `<div class="qs-q${q.done ? ' done' : ''}">`
    + `<div class="qs-t"><b>${q.done ? '<span class="qs-ok">✓ Done</span> ' : ''}${esc(q.title)}</b><small>${fmt(shown)} / ${fmt(q.target)}</small></div>`
    + bar(q.target ? shown / q.target : 0)
    + `<div class="qs-r"><small>${rewardText(q.reward)}</small>`
    + (canSwap && !q.done ? btn('Swap', 'quest-swap', { kind: 'ghost', cls: 'qs-swap', data: { id: `${q.kind}-${i}`, kind: q.kind, index: i } }) : '')
    + '</div></div>';
}

// Swap one quest (confirm first: there is one swap a day).
export function swapQuest(screen, kind, index) {
  const ctx = screen.ctx;
  const p = ctx.profile();
  const list = ensureQuests(p, ctx.now())[kind === 'weekly' ? 'weekly' : 'daily'];
  const q = list[Number(index)];
  if (!q) return;
  ctx.confirm({
    title: 'Swap this quest?',
    html: `<p>“${esc(q.title)}” will be replaced by a different ${kind === 'weekly' ? 'weekly' : 'daily'} quest.</p><p>You can swap one quest a day.</p>`,
    ok: 'Swap',
    onOk: () => {
      const res = rerollQuest(p, kind === 'weekly' ? 'weekly' : 'daily', Number(index), ctx.now());
      if (!res.ok) { ctx.toast(esc(res.message), 2600); return; }
      ctx.commit();
      ctx.toast(`New quest: ${esc(res.quest.title)}`, 2200);
      screen.render();
    },
  });
}

// Red dot: a quest finished since the player last looked at the quests.
function doneKey(p, now) {
  const q = ensureQuests(p, now);
  const done = [...q.daily, ...q.weekly].filter((x) => x.done).map((x) => x.id);
  return done.length ? `${q.day}|${q.week}|${done.join(',')}` : '';
}
export const questDot = (p, now) => { const k = doneKey(p, now); return !!k && p.seen?.questsAck !== k; };
export function ackQuests(p, now) {
  const k = doneKey(p, now);
  if (!k || p.seen?.questsAck === k) return false;
  if (!p.seen || typeof p.seen !== 'object') p.seen = {};
  p.seen.questsAck = k;
  return true;
}

export class QuestsScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    this.on({
      back: () => this.ctx.go('hub'),
      'quest-swap': (d) => swapQuest(this, d.kind, d.index),
    });
  }

  list(title, kind, quests, swaps, msLeft) {
    return `<section class="k-card qs-list"><div class="k-card-h"><b>${title}</b><small>New ${kind === 'weekly' ? 'weeklies' : 'dailies'} in <span data-timer="${kind}">${timeLeft(msLeft)}</span></small></div>`
      + quests.map((q, i) => questLine(q, i, { canSwap: swaps > 0 })).join('') + '</section>';
  }

  render() {
    if (!this.root) return;
    const p = this.ctx.profile();
    const now = this.ctx.now();
    ensureMeta(p, now);
    if (ackQuests(p, now)) this.ctx.commit();
    const q = ensureQuests(p, now);
    const swaps = rerollsLeft(p, now);
    const dailyDone = q.daily.filter((x) => x.done).length;
    const bonus = QUESTS.reward.allDailies;
    this.paint(`<div class="k-screen qs">`
      + head('Quests', 'Quests reward variety: different shots, formats and modes. Every match counts, Quick Play included, and rewards are paid the moment a quest is done.', btn('‹ Back', 'back', { kind: 'ghost' }))
      + `<div class="qs-bar"><span class="k-pill">${swaps > 0 ? `${swaps} swap left today` : 'No swaps left today'}</span>`
      + `<span class="k-pill${q.bonus ? ' qs-paid' : ''}">${q.bonus ? '✓ All-dailies bonus paid' : `All three dailies: ${dailyDone} / ${q.daily.length}`} · ${rewardText(bonus)}</span></div>`
      + `<div class="k-cols">${this.list('Daily', 'daily', q.daily, swaps, msToNextDay(now))}${this.list('Weekly', 'weekly', q.weekly, swaps, msToNextWeek(now))}</div>`
      + `<p class="qs-foot">Done this far: ${fmt(q.done?.daily || 0)} daily and ${fmt(q.done?.weekly || 0)} weekly quests.</p>`
      + '</div>');
  }

  tick() {
    if (!this.root) return;
    const now = this.ctx.now();
    for (const el of this.root.querySelectorAll('[data-timer]')) el.textContent = timeLeft(el.dataset.timer === 'weekly' ? msToNextWeek(now) : msToNextDay(now));
  }
}

injectStyle('ui-quests', `
.qs-q { display: flex; flex-direction: column; gap: 5px; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.08); }
.qs-q:last-child { border-bottom: 0; }
.qs-t { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; }
.qs-t small { color: #c8d4c8; font-variant-numeric: tabular-nums; white-space: nowrap; }
.qs-r { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 28px; }
.qs-r small { color: #ffd23f; font-weight: 800; }
.qs-swap { min-height: 44px; padding: 4px 12px; }
.qs-ok { color: #7dff8a; }
.qs-q.done .qs-t b { color: #dfffe0; }
.qs-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.qs-paid { box-shadow: inset 0 0 0 1px #7dff8a; }
.qs-foot { margin: 0; font-size: 11.5px; color: #a9bbaf; }
@media (max-height: 520px) {
  .qs-q { padding: 5px 0; gap: 3px; }
  .qs-t { font-size: 12px; }
}
`);

// The hub: the landscape home screen. Top bar (profile badge with the chosen
// ladder's Level and rank, Coins, Season, Settings, Manual); left rail (four
// chest slots with live timers and the free chest); centre (the arena picture
// in its colours, mode chips and the remembered format); right rail (daily
// quests and a daily deal); bottom tab bar with PLAY. Every change goes
// through the meta modules. tick() only refreshes the timers, and redraws
// the hub when a timer runs out (a chest is ready, a new day starts).
import { Screen, injectStyle, btn, esc, fmt, coins, timeLeft } from './kit.js';
import { ensureMeta } from '../meta/rewards.js';
import { ladderCard, arenaOf } from '../meta/ladder.js';
import { chestSummary, startUnlock, speedUp, openChest, openFreeChest } from '../meta/chests.js';
import { ensureQuests, rerollsLeft } from '../meta/quests.js';
import { seasonView } from '../meta/season.js';
import { storeView } from '../meta/store.js';
import { msToNextDay, dayKey } from '../meta/rng.js';
import { playPrefs, savePlayPrefs, playConfig, formatLabel, chip, arenaArt } from './play.js';
import { attachReveal, chestName, chestIcon } from './chests.js';
import { questLine, swapQuest, questDot } from './quests.js';
import { dealCard, buyDealFlow } from './store.js';

const DOT = '<i class="hb-dot" role="img" aria-label="new">!</i>';
const MODES = [['quick', 'Quick Play', 'Against bots'], ['online', 'Online', 'Against people'], ['crew', 'Crew', 'Your crew']];
const TABS = [['store', 'Shop'], ['locker', 'Locker'], ['play', 'PLAY'], ['crew', 'Crew'], ['career', 'Career']];
let current = null; // the hub last mounted, for tick()

// Red dots: a chest ready (or a free chest waiting), a quest done, a season reward waiting.
export function hubDots(p, now) {
  const c = chestSummary(p, now);
  return {
    chest: c.slots.some((s) => s.state === 'ready') || c.free.stored > 0,
    quest: questDot(p, now),
    season: !!seasonView(p, now).pending,
  };
}

// The deal on the hub: the daily gift until claimed, then the first paid deal still open.
const hubDeal = (v) => v.deals.find((d) => d.free && !d.bought) || v.deals.find((d) => !d.free && !d.bought && !d.owned) || null;
// What tick() watches: when it changes, the whole hub redraws.
const signature = (c, now) => `${c.slots.map((s) => s.state).join(',')}|${c.free.stored}|${dayKey(now)}`;

function slotHtml(s, busy) {
  if (!s.chest) return '<div class="hb-slot empty"><i class="ui-chest c-none" aria-hidden="true"><i></i></i><span><b>Empty slot</b><small>Win Online or a Crew battle</small></span></div>';
  const name = esc(chestName(s.chest.type));
  const t = `<span data-timer="chest" data-slot="${s.slot}">${timeLeft(s.msLeft)}</span>`;
  const info = s.state === 'ready' ? '<small class="hb-ok">✓ Ready to open</small>'
    : s.state === 'unlocking' ? `<small>Opens in ${t}</small>`
      : s.state === 'queued' ? `<small>Queued #${s.queuePos} · opens in ${t}</small>`
        : `<small>Takes ${timeLeft(s.msLeft)} to unlock</small>`;
  const main = s.state === 'ready' ? btn('Open', 'chest', { kind: 'primary', data: { id: s.slot } })
    : s.state === 'locked' ? btn(busy ? 'Queue' : 'Unlock', 'chest', { kind: busy ? 'ghost' : 'info', data: { id: s.slot }, title: busy ? 'Starts by itself when the running timer ends' : '' })
      : btn('Open now', 'chest-speed', { kind: 'buy', data: { id: s.slot }, sub: `${fmt(s.cost)} Coins` });
  return `<div class="hb-slot s-${s.state}" role="group" aria-label="Slot ${s.slot + 1}: ${name}">${chestIcon(s.chest.type)}<span><b>${name}</b>${info}</span>${main}</div>`;
}

function freeHtml(f) {
  const ready = f.stored > 0;
  const next = f.stored < f.max ? `next in <span data-timer="free">${timeLeft(f.msToNext)}</span>` : 'storage full';
  return `<div class="hb-slot hb-free${ready ? ' s-ready' : ''}">${chestIcon('free')}<span><b>Free chest${f.stored > 1 ? ` ×${f.stored}` : ''}</b>`
    + (ready ? `<small><span class="hb-ok">✓ Ready</span> · ${next}</small>` : `<small>${next.replace('next', 'Next')}</small>`)
    + `</span>${btn('Open', 'free-chest', { kind: ready ? 'primary' : 'ghost', disabled: !ready })}</div>`;
}

export class HubScreen extends Screen {
  constructor(ctx) {
    super(ctx);
    attachReveal(this);
    this.sig = '';
    this.on({
      go: (d) => this.ctx.go(d.id),
      play: () => this.ctx.go('play'),
      mode: (d) => this.mode(d.id),
      chest: (d) => this.chest(Number(d.id)),
      'chest-speed': (d) => this.speed(Number(d.id)),
      'free-chest': () => this.free(),
      'quest-swap': (d) => swapQuest(this, d.kind, d.index),
      deal: (d) => buyDealFlow(this, d.id),
    });
  }

  mount(root) { current = this; return super.mount(root); }
  p() { const p = this.ctx.profile(); ensureMeta(p, this.ctx.now()); return p; }
  slot(i) { return chestSummary(this.p(), this.ctx.now()).slots[i]; }

  mode(id) {
    if (id === 'crew') { this.ctx.go('crew'); return; }
    savePlayPrefs(this.p(), { mode: id });
    this.ctx.commit();
    this.render();
  }

  // Tap a chest: unlock (or queue) a locked one, open a ready one, offer to speed up the rest.
  chest(i) {
    const s = this.slot(i);
    if (!s?.chest) return;
    if (s.state === 'ready') { this.open(i); return; }
    if (s.state !== 'locked') { this.speed(i); return; }
    const now = this.ctx.now();
    const res = startUnlock(this.p(), i, now);
    if (!res.ok) { this.ctx.toast(esc(res.message), 2600); return; }
    this.ctx.commit();
    this.ctx.toast(res.queued ? `Queued: it starts when the running timer ends, ready in ${timeLeft(res.ready - now)}.` : `Unlocking: ready in ${timeLeft(res.ready - now)}.`, 2400);
    this.render();
  }

  open(i) {
    const p = this.p();
    const type = p.chests?.slots?.[i]?.type;
    const res = openChest(p, i, null, this.ctx.now());
    if (!res.ok) { this.ctx.toast(esc(res.message), 2600); return; }
    this.ctx.commit();
    this.reveal.open(res.contents, { title: chestName(type) });
  }

  speed(i) {
    const s = this.slot(i);
    if (!s?.chest) return;
    if (s.state === 'ready') { this.open(i); return; }
    const have = Math.max(0, Number(this.p().coins) || 0);
    if (have < s.cost) { this.ctx.toast(`You need ${fmt(s.cost - have)} more Coins to open it now.`, 2600); return; }
    this.ctx.confirm({
      title: `Open the ${esc(chestName(s.chest.type))} now?`,
      html: `<p>Skip the ${timeLeft(s.msLeft)} left for ${coins(s.cost)}. You have ${coins(have)}.</p><p>Coins only skip the wait: they never buy Level or skill.</p>`,
      ok: `Open now · ${fmt(s.cost)}`,
      onOk: () => {
        const res = speedUp(this.p(), i, this.ctx.now());
        if (!res.ok) { this.ctx.toast(esc(res.message), 2600); return; }
        this.ctx.commit();
        this.open(i);
      },
    });
  }

  free() {
    const res = openFreeChest(this.p(), this.ctx.now());
    if (!res.ok) { this.ctx.toast(`${esc(res.message)} Next one in ${timeLeft(res.msToNext)}.`, 2400); return; }
    this.ctx.commit();
    this.reveal.open(res.contents, { title: 'Free chest' });
  }

  render() {
    if (!this.root) return;
    if (this.reveal.active) { this.paint(this.reveal.markup()); return; }
    const p = this.p(), now = this.ctx.now();
    const prefs = playPrefs(p), cfg = playConfig(p, prefs);
    const card = ladderCard(p, prefs.ladder);
    const arena = arenaOf(p), t = arena.theme;
    const chests = chestSummary(p, now);
    const quests = ensureQuests(p, now);
    const swaps = rerollsLeft(p, now);
    const season = seasonView(p, now);
    const deal = hubDeal(storeView(p, now));
    const dots = hubDots(p, now);
    this.sig = signature(chests, now);
    const day = `<span data-timer="day">${timeLeft(msToNextDay(now))}</span>`;
    const top = '<header class="hb-top">'
      + `<button type="button" class="hb-badge" data-act="go" data-id="profile" aria-label="Profile: ${esc(card.rank.name)}, ${esc(card.name)} Level ${card.text}">`
      + `<i class="hb-rank" aria-hidden="true">${esc(card.rank.name[0])}</i><span><b>${esc(p.name || 'Player')}</b>`
      + `<small>${esc(card.rank.name)} · ${esc(card.name)} Level ${card.text}${card.provisional ? ' · placement' : ''}</small></span></button>`
      + `<span class="k-pill hb-coins" title="Coins">${coins(p.coins)}</span>`
      + `<button type="button" class="k-btn k-ghost hb-pill" data-act="go" data-id="season"><span class="k-btn-l">Season ${season.index} · tier ${season.tier}/${season.track.length}${dots.season ? DOT : ''}</span></button>`
      + btn('Settings', 'go', { kind: 'ghost', data: { id: 'settings' } })
      + '</header>';
    const left = '<section class="hb-rail hb-left" aria-label="Chests">'
      + `<div class="hb-rh"><b>Chests${dots.chest ? DOT : ''}</b><small>${chests.queue ? `${chests.queue} queued · ` : ''}one timer at a time</small></div>`
      + chests.slots.map((s) => slotHtml(s, chests.unlocking >= 0)).join('') + freeHtml(chests.free) + '</section>';
    const centre = `<section class="hb-centre" aria-label="Arena and mode">${arenaArt(arena, { cls: 'hb-art' })}`
      + `<div class="hb-modes" role="group" aria-label="Mode">${MODES.map(([id, label, sub]) => chip(label, 'mode', id, prefs.mode === id, sub)).join('')}</div>`
      + btn(esc(formatLabel(cfg)), 'play', { kind: 'ghost', cls: 'hb-fmt', data: { id: 'format' }, sub: 'Last used · tap to change' })
      + '</section>';
    const right = '<section class="hb-rail hb-right" aria-label="Daily quests and deal">'
      + `<div class="hb-rh"><b>Daily quests${dots.quest ? DOT : ''}</b><small>New in ${day}</small></div>`
      + quests.daily.map((q, i) => questLine(q, i, { canSwap: swaps > 0 })).join('')
      + btn('All quests ›', 'go', { kind: 'ghost', cls: 'hb-more', data: { id: 'quests' } })
      + `<div class="hb-rh"><b>Daily deal</b><small>New deals in ${day}</small></div>`
      + (deal ? dealCard(deal) : '<p class="k-empty">Every deal is taken today. New deals tomorrow.</p>')
      + '</section>';
    const nav = `<nav class="hb-tabs" aria-label="Main">${TABS.map(([id, label]) => (id === 'play'
      ? `<button type="button" class="k-btn k-primary hb-play" data-act="play" data-id="main"><span class="k-btn-l">PLAY</span><small>${esc(formatLabel(cfg).split(' · ')[0])}</small></button>`
      : `<button type="button" class="hb-tab" data-act="go" data-id="${id}">${label}</button>`)).join('')}</nav>`;
    this.paint(`<div class="hb" style="--k-accent:${t.accent};--hb-p:${t.primary};--hb-s:${t.secondary}">${top}<div class="hb-main">${left}${centre}${right}</div>${nav}</div>`);
  }

  // Once a second: only the timers change, unless one ran out.
  tick() {
    if (!this.root || this.reveal.active) return;
    const now = this.ctx.now();
    const c = chestSummary(this.ctx.profile(), now);
    if (signature(c, now) !== this.sig) { this.render(); return; }
    for (const el of this.root.querySelectorAll('[data-timer]')) {
      const k = el.dataset.timer;
      el.textContent = timeLeft(k === 'chest' ? c.slots[Number(el.dataset.slot)]?.msLeft : k === 'free' ? c.free.msToNext : msToNextDay(now));
    }
  }
}

// For a once-a-second loop that does not hold the screen: ticks the hub last mounted.
export function tick() {
  if (current?.root && current.root.isConnected !== false) current.tick();
}

injectStyle('ui-hub', `
.hb { position: relative; width: min(1180px, 100%); min-height: 100%; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding: 8px max(10px, env(safe-area-inset-right)) 0 max(10px, env(safe-area-inset-left)); box-sizing: border-box; color: #f3f0e2; background: linear-gradient(180deg, var(--hb-s) 0%, rgba(0,0,0,0) 75%); }
.hb-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hb-top .k-btn { min-height: 44px; }
.hb-badge { display: flex; align-items: center; gap: 8px; min-height: 44px; margin-right: auto; padding: 4px 14px 4px 4px; border: 0; border-radius: 999px; background: rgba(0,0,0,0.4); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.18); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.hb-badge b { display: block; font-size: 13px; font-style: italic; font-weight: 950; }
.hb-badge small { display: block; font-size: 11px; color: #d8e2d4; }
.hb-rank { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: linear-gradient(180deg, var(--k-accent), var(--hb-p)); color: #10150f; font-style: normal; font-weight: 950; font-size: 17px; }
.hb-coins { min-height: 36px; font-weight: 900; font-variant-numeric: tabular-nums; }
.hb-dot { display: inline-grid; place-items: center; width: 16px; height: 16px; margin-left: 6px; border-radius: 50%; background: #ff4a3d; color: #fff; font-size: 11px; font-style: normal; font-weight: 950; line-height: 1; vertical-align: middle; box-shadow: 0 0 0 2px rgba(0,0,0,0.35); }
.hb-main { flex: 1; display: grid; grid-template-columns: minmax(220px, 1fr) minmax(250px, 1.25fr) minmax(220px, 1fr); gap: 10px; align-items: start; min-height: 0; }
.hb-rail { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 14px; background: rgba(9,24,20,0.74); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1); max-height: calc(100vh - 150px); overflow-y: auto; scrollbar-width: thin; }
.hb-rh { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 2px; }
.hb-rh b { font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; }
.hb-rh small { font-size: 10.5px; color: #a9bbaf; font-variant-numeric: tabular-nums; }
.hb-slot { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 4px 6px; border-radius: 10px; background: rgba(255,255,255,0.05); }
.hb-slot > span { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.hb-slot b { font-size: 12.5px; }
.hb-slot small { font-size: 11px; color: #c8d4c8; font-variant-numeric: tabular-nums; }
.hb-slot .k-btn { flex: none; min-height: 44px; min-width: 78px; padding: 4px 10px; }
.hb-slot.empty { opacity: 0.6; }
.hb-slot.empty .ui-chest { opacity: 0.35; }
.hb-slot.s-ready { box-shadow: inset 0 0 0 2px #7dff8a; }
.hb-ok { color: #7dff8a !important; font-weight: 800; }
.hb-free { margin-top: 4px; }
.hb-centre { display: flex; flex-direction: column; gap: 8px; }
.hb-art { min-height: 190px; }
.hb-modes { display: flex; gap: 6px; }
.hb-modes .ui-chip { flex: 1; }
.hb-fmt { min-height: 44px; text-transform: none; }
.hb-more { align-self: flex-end; min-height: 44px; }
.hb-right .st-card { flex: none; }
.hb-tabs { position: sticky; bottom: 0; z-index: 2; display: flex; align-items: flex-end; justify-content: center; gap: 6px; min-height: 56px; margin-top: auto; padding-bottom: env(safe-area-inset-bottom); background: linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,0.6) 45%); }
.hb-tab { flex: 1; max-width: 150px; min-height: 48px; border: 0; border-radius: 12px 12px 0 0; background: rgba(9,24,20,0.88); color: #e7edd8; font: inherit; font-size: 13px; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase; cursor: pointer; }
.hb-tab:focus-visible, .hb-badge:focus-visible { outline: 3px solid var(--k-accent, #dce86a); outline-offset: 2px; }
.hb-play { flex: 1.4; max-width: 230px; min-height: 66px; margin-bottom: 4px; font-size: 22px; font-style: italic; }
@media (max-width: 760px) { .hb-main { grid-template-columns: 1fr 1fr; } .hb-centre { grid-column: 1 / -1; order: -1; } }
@media (max-height: 520px) {
  .hb { gap: 6px; padding-top: 4px; }
  .hb-badge small { font-size: 10px; }
  .hb-main { gap: 6px; }
  .hb-rail { padding: 6px 8px; gap: 4px; max-height: calc(100vh - 118px); }
  .hb-rh small { display: none; }
  .hb-art { min-height: 104px; }
  .hb-slot { min-height: 44px; padding: 2px 4px; }
  .hb-tabs { min-height: 50px; }
  .hb-tab { min-height: 44px; }
  .hb-play { min-height: 54px; font-size: 19px; }
}
`);

// Crew and Friends screens: plain, complete markup on top of CrewClient.
// Every button calls one crew operation and redraws from the answer, so what
// is shown is always what the rules allow. Choices are buttons (segmented
// choices and steppers, not dropdowns) so keyboard, gamepad and touch all work;
// the look is CSS only (Phase 2 restyles it).
//
// ctx = {
//   client,                        CrewClient (src/crew-client.js)
//   profile(), commit(),           the live profile; save it and redraw the top bar
//   toast(html, ms), confirm({ title, html, ok, cancel, onOk }),
//   coins(delta) -> bool,          move Coins between the purse and the crew (deposits)
//   play(spec) -> Promise<result|null>   start a match from a spec; resolve with game.result()
//   host?(opts) -> Promise<{ code }>     open a private online room (OnlineClient.host)
//   joinRoom?(code, invite) -> Promise<result|null>   join a friend's room (OnlineClient.joinCode)
//   showReport?(report)            show the post-match report (otherwise a toast)
//   dress?()                       re-dress the 3D players after the crew kit setting changes
//   root?                          element, element id or () => element (default #crew-root / #friends-root)
//   autoRefresh?                   false stops the 15 s refresh while a screen is open
// }
import { Screen, btn, card, tabs, esc, fmt, lv, coins, timeLeft, empty, note, injectStyle } from './ui/kit.js';
import { ROLES, ROLE_NAMES, ROLE_BLURB, POLICIES, EMBLEMS, SCOUT_FOCUS, EVENT_KINDS, SPEND_KINDS, LIMITS } from './crew-service.js';
import { LINE_SETS, LINE_SET_NAMES, LENGTH_NAMES, lineSize, ladderOf, fillLineup } from './social/battle.js';
import { STYLE_NAMES, SKIN_TONES } from './social/cards.js';
import { CPU } from './social/world.js';
import { CATALOG } from './gear.js';

const DAY = 86_400_000, HOUR = 3_600_000;
const KIT = ['#e2432a', '#ff8c42', '#ffd23f', '#3b8f5a', '#14a39a', '#1e66f5', '#6b4bd8', '#ff6b9a', '#ffffff', '#1c2433', '#111111', '#7a1e2c'];
const RARITY_COLOUR = { common: '#b9c4cf', rare: '#4fb3ff', epic: '#b36bff', legendary: '#ffb02e' };
const STATUS = { proposed: 'Waiting for answers', 'no-overlap': 'No common time yet', agreed: 'Window agreed', live: 'Live now', done: 'Finished', cancelled: 'Cancelled', expired: 'Expired' };
const LADDER_NAMES = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed' };
const DEPOSITS = [50, 100, 250, 500, 1000];
const BONUS_STEPS = [10, 25, 50, 100, 200, 500];

const resolveRoot = (r, fallback) => {
  const x = r ?? fallback;
  if (typeof x === 'function') return x();
  if (typeof x === 'string') return typeof document === 'undefined' ? null : document.getElementById(x);
  return x;
};
const val = (root, sel, d = '') => root?.querySelector?.(sel)?.value ?? d;

// ---------------------------------------------------------------- shared pieces
const GLYPH = {
  bolt: 'M13 2 5 14h6l-2 8 10-13h-6z',
  paddle: 'M12 3a6 6 0 0 0-4 10.5L7 21h3l1-6h2l1 6h3l-1-7.5A6 6 0 0 0 12 3z',
  oak: 'M12 2c-3 0-5 2-5 4.5C5 7 4 8.5 4 10.5 4 13 6 14.5 8 14.5c.6 1 1.6 1.6 3 1.7V22h2v-5.8c1.4-.1 2.4-.7 3-1.7 2 0 4-1.5 4-4 0-2-1-3.5-3-4C17 4 15 2 12 2z',
  wave: 'M2 15c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 5 3v3c-2.5 0-2.5-3-5-3s-2.5 3-5 3-2.5-3-5-3-2.5 3-5 3zM2 8c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 5 3v3c-2.5 0-2.5-3-5-3s-2.5 3-5 3-2.5-3-5-3-2.5 3-5 3z',
  peak: 'M2 20 9 6l4 7 3-4 6 11z',
  star: 'm12 2 3 7 7.5.6-5.7 5 1.8 7.4L12 18l-6.6 4 1.8-7.4-5.7-5L9 9z',
  flame: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-3 1-6 1-9z',
  anchor: 'M11 2h2v3.1a3 3 0 1 1-2 0zM12 3.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM11 8h2v11a7 7 0 0 0 6-6l-2 .5 3-4 3 4-2-.5a9 9 0 0 1-8 8.5zM2 13l3-4 3 4-2-.5a7 7 0 0 0 5 6V21a9 9 0 0 1-7-7.5z',
};
export function crest(c, size = 44) {
  const g = GLYPH[c?.emblem] || GLYPH.bolt;
  return `<svg class="crew-crest" width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 40 45" aria-hidden="true"><path d="M20 1 38 7v17c0 10-8 17-18 20C10 41 2 34 2 24V7z" fill="${esc(c?.primary || '#2a4a3c')}" stroke="${esc(c?.secondary || '#dce86a')}" stroke-width="3"/><g transform="translate(8 9)" fill="${esc(c?.secondary || '#dce86a')}"><path d="${g}"/></g></svg>`;
}
export function avatar(look, cls = '') {
  const skin = SKIN_TONES[look?.skin] || SKIN_TONES[2];
  return `<i class="crew-avatar ${cls}" aria-hidden="true" style="--hair:${esc(look?.hairColor || '#2b1d14')};--skin:${skin};--top:${esc(look?.top || '#e2432a')};--shorts:${esc(look?.shorts || '#1c2433')}"></i>`;
}
export function fmtWindow(w) {
  const a = new Date(w.start), b = new Date(w.end);
  const day = a.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const t = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameDay = a.toDateString() === b.toDateString();
  return `${day}, ${t(a)} to ${sameDay ? '' : `${b.toLocaleDateString([], { weekday: 'short' })} `}${t(b)}`;
}
const roleChips = (roles) => roles.filter((r) => r !== 'member' || roles.length === 1).map((r) => `<span class="role ${r} crew-role">${ROLE_NAMES[r]}</span>`).join('');
const seg = (name, options, current, { act = 'seg', form = '' } = {}) => `<div class="crew-seg" role="group">${options.map(([v, label]) => `<button type="button" class="k-btn k-ghost crew-seg-b${String(v) === String(current) ? ' on' : ''}" aria-pressed="${String(v) === String(current)}" data-act="${act}" data-form="${esc(form)}" data-name="${esc(name)}" data-value="${esc(v)}">${label}</button>`).join('')}</div>`;
const stepper = (form, name, label) => `<div class="crew-step"><button type="button" class="k-btn k-ghost" data-act="step" data-form="${form}" data-name="${name}" data-dir="-1" aria-label="Less">◀</button><b>${label}</b><button type="button" class="k-btn k-ghost" data-act="step" data-form="${form}" data-name="${name}" data-dir="1" aria-label="More">▶</button></div>`;
const pill = (text, cls = '') => `<span class="k-pill ${cls}">${text}</span>`;
const levelChip = (level) => `<span class="crew-lvl">${lv(level)}</span>`;

// A profile card: character, Level and rank per ladder, chests, Crew.
export function profileCardHtml(c, { rankName = null, actions = '' } = {}) {
  if (!c) return '';
  const rank = (l) => (rankName ? rankName(c.levels[l]) : c.ranks?.[l] || '');
  return `<div class="crew-pcard">${avatar(c.look, 'big')}<div class="crew-pcard-main">
    <div class="crew-pcard-h"><b>${esc(c.name)}</b><small>${esc(c.code)}</small></div>
    <p class="crew-pcard-look">${esc(c.lookSummary || '')}${c.style ? ` · plays as ${esc(STYLE_NAMES[c.style] || c.style)}` : ''}</p>
    <div class="crew-pcard-levels">${['singles', 'doubles', 'mixed'].map((l) => `<span><small>${LADDER_NAMES[l]}</small><b>${lv(c.levels[l])}</b><em>${esc(rank(l))}</em></span>`).join('')}<span><small>Chests</small><b>${fmt(c.chests)}</b></span></div>
    <div class="crew-pcard-crew">${c.crew ? `${crest(c.crew, 22)}<b>${esc(c.crew.name)}</b><small>${esc(c.crew.tag)}</small>${roleChips(c.crew.roles.filter((r) => r !== 'member'))}` : '<small>Not in a crew</small>'}</div>
    ${actions ? `<div class="crew-actions">${actions}</div>` : ''}</div></div>`;
}

// Day, start and length steppers that build one window at a time.
function windowFromPick(pick, now = Date.now()) {
  const len = pick.len * HOUR;
  if (pick.hour === 'now') { const start = now + pick.day * DAY; return { start, end: start + len }; }
  const d = new Date(now + pick.day * DAY); d.setHours(pick.hour, 0, 0, 0);
  return { start: d.getTime(), end: d.getTime() + len };
}
const dayLabel = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(Date.now() + n * DAY).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));
const hourLabel = (h) => (h === 'now' ? 'From now' : `From ${String(h).padStart(2, '0')}:00`);
const HOURS = ['now', ...Array.from({ length: 24 }, (_, h) => h)];
const LENS = [1, 2, 3, 4, 6, 8, 12];
const newPick = () => ({ day: 0, hour: 'now', len: 3 });

function windowPicker(form, draft) {
  return `<div class="crew-windows"><small>Offer time windows (at least an hour each; the other side picks what suits them)</small>
    <div class="crew-picker">${stepper(form, 'day', dayLabel(draft.pick.day))}${stepper(form, 'hour', hourLabel(draft.pick.hour))}${stepper(form, 'len', `${draft.pick.len} hour${draft.pick.len > 1 ? 's' : ''}`)}
    ${btn('ADD WINDOW', 'add-window', { kind: 'ghost', data: { form }, disabled: draft.windows.length >= LIMITS.maxWindows })}</div>
    <div class="crew-chips">${draft.windows.map((w, i) => `<span class="crew-chip">${esc(fmtWindow(w))}${btn('×', 'del-window', { kind: 'ghost', data: { form, i }, cls: 'crew-x', title: 'Remove window' })}</span>`).join('') || '<small class="crew-dim">No windows yet</small>'}</div></div>`;
}

injectStyle('crew-ui', `
.crew-ui { display: flex; flex-direction: column; gap: 10px; }
.crew-banner { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 14px; background: linear-gradient(100deg, color-mix(in srgb, var(--c1) 50%, #0d1f1a), rgba(13,31,26,0.95) 65%); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.crew-banner h3 { margin: 0; font-size: 20px; font-style: italic; } .crew-banner h3 small { margin-left: 8px; font-size: 11px; letter-spacing: 0.16em; opacity: 0.8; }
.crew-banner-main { flex: 1; min-width: 0; } .crew-sub { margin: 3px 0 6px; color: #c5d2c9; font-size: 12px; }
.crew-treasury { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; } .crew-treasury small { font-size: 9px; letter-spacing: 0.2em; color: #9fb2a7; } .crew-treasury b { font-size: 22px; }
.crew-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
.crew-member { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 4px; border-bottom: 1px solid rgba(255,255,255,0.08); font-size: 13px; }
.crew-member .crew-grow, .crew-grow { flex: 1; min-width: 120px; } .crew-member small { color: #a9bbaf; }
.crew-lvl { display: inline-grid; place-items: center; min-width: 38px; height: 26px; padding: 0 6px; border-radius: 13px; background: rgba(255,255,255,0.12); font-weight: 900; font-size: 12px; font-variant-numeric: tabular-nums; }
.crew-role { margin-right: 3px; }
.crew-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.crew-seg { display: inline-flex; flex-wrap: wrap; gap: 4px; } .crew-seg-b.on { background: rgba(220,232,106,0.22); box-shadow: inset 0 0 0 2px #dce86a; }
.crew-step { display: inline-flex; align-items: center; gap: 4px; } .crew-step b { min-width: 92px; text-align: center; font-size: 12px; }
.crew-picker { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 4px 0; }
.crew-windows small { color: #a9bbaf; font-size: 11px; }
.crew-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0; } .crew-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 10px; border-radius: 999px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); font-size: 11.5px; }
.crew-x { min-height: 28px; padding: 2px 8px; }
.crew-form { display: flex; flex-direction: column; gap: 8px; } .crew-form label { display: flex; flex-direction: column; gap: 3px; font-size: 10px; letter-spacing: 0.12em; color: #b9c9be; text-transform: uppercase; }
.crew-form input { height: 36px; padding: 0 10px; border: 1px solid rgba(244,242,226,0.3); border-radius: 8px; background: rgba(0,0,0,0.3); color: #fff; font: inherit; font-size: 13px; }
.crew-row2 { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.crew-dim { color: #8ea296; font-size: 11px; }
.crew-swatch { width: 30px; height: 30px; min-height: 30px; padding: 0; border-radius: 50%; background: var(--sw); }
.crew-swatch.on { box-shadow: 0 0 0 3px #fff; }
.crew-event .crew-lines { width: 100%; border-collapse: collapse; font-size: 12px; } .crew-lines td { padding: 4px 6px; border-top: 1px solid rgba(255,255,255,0.07); vertical-align: middle; }
.crew-lines tr.mine td { background: rgba(220,232,106,0.1); } .crew-won { color: #7dff8a; font-weight: 900; } .crew-lost { color: #ff9a8a; font-weight: 900; }
.crew-sign { display: flex; gap: 10px; flex-wrap: wrap; font-size: 11.5px; } .crew-sign span { padding: 2px 8px; border-radius: 6px; background: rgba(255,255,255,0.08); } .crew-sign .ok { background: rgba(125,255,138,0.18); color: #b8ffbf; }
.crew-slot { min-width: 120px; }
.crew-avatar { display: inline-block; flex: none; width: 34px; height: 44px; border-radius: 17px 17px 6px 6px; background: linear-gradient(180deg, var(--hair) 0 26%, var(--skin) 26% 52%, var(--top) 52% 82%, var(--shorts) 82%); }
.crew-avatar.big { width: 58px; height: 76px; border-radius: 29px 29px 8px 8px; }
.crew-pcard { display: flex; gap: 12px; padding: 12px; border-radius: 12px; background: rgba(0,0,0,0.24); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.crew-pcard-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; } .crew-pcard-h b { font-size: 17px; } .crew-pcard-h small { margin-left: 8px; color: #a9bbaf; letter-spacing: 0.12em; }
.crew-pcard-look { margin: 0; font-size: 11.5px; color: #c5d2c9; }
.crew-pcard-levels { display: flex; flex-wrap: wrap; gap: 4px 18px; } .crew-pcard-levels span { display: flex; flex-direction: column; } .crew-pcard-levels small { font-size: 9px; letter-spacing: 0.16em; color: #9fb2a7; text-transform: uppercase; } .crew-pcard-levels b { font-size: 16px; } .crew-pcard-levels em { font-style: normal; font-size: 10.5px; color: #dce86a; }
.crew-pcard-crew { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; } .crew-pcard-crew small { color: #a9bbaf; }
.crew-section { margin: 6px 0 0; font-size: 10px; letter-spacing: 0.18em; color: #9fb2a7; text-transform: uppercase; }
@media (max-height: 520px) { .crew-banner { padding: 8px 10px; } .crew-banner h3 { font-size: 17px; } .crew-avatar.big { width: 46px; height: 60px; } }
`);

// Shared draft state for every form on the crew screen.
function freshDrafts() {
  return {
    battle: { rival: null, size: 'standard', length: 'full', windows: [], pick: newPick() },
    tour: { crews: [], size: 'small', length: 'full', entry: 0, windows: [], pick: newPick() },
    duel: { kind: 'singles', opp: null, partner: null, opp2: null, windows: [], pick: newPick() },
    practice: { length: 'full', windows: [], pick: newPick() },
    counter: {}, // eventId -> { windows, pick }
    create: { policy: 'request', size: 20, emblem: 'bolt', primary: '#1e66f5', secondary: '#1c2433' },
    banner: null, gear: null, bonus: { to: [], each: 50 }, deposit: 100,
    settings: { policy: null, minLevel: null, size: null, focus: null },
    loan: {}, // itemId -> { to, days }
  };
}

// ---------------------------------------------------------------- crew screen
export class CrewScreen extends Screen {
  constructor(ctx, root = null) {
    super(ctx);
    this.rootRef = root ?? ctx.root ?? 'crew-root';
    this.tab = 'home';
    this.data = null;
    this.dir = { query: '', policy: '', list: null };
    this.draft = freshDrafts();
    this.ui = { roleFor: null, slotPick: null, lineups: {}, expand: {}, scout: null, rivals: null, agents: null, practicePick: {} };
    this.busy = false;
    this.timers = new Set();
    this.on(HANDLERS);
  }

  async open() {
    const root = resolveRoot(this.rootRef);
    if (!root) return;
    this.mount(root);
    if (!this.data) this.paint('<p class="k-empty">Loading your crew…</p>');
    await this.reload();
    this.startAuto();
  }
  close() { for (const t of this.timers) { clearTimeout(t); clearInterval(t); } this.timers.clear(); }
  visible() { return !!this.root && (this.root.isConnected !== false) && !(this.root.closest?.('[hidden]')); }
  later(ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.visible() && !this.busy) this.reload(); }, ms);
    t.unref?.();
    this.timers.add(t);
  }
  startAuto() {
    if (this.ctx.autoRefresh === false || this.auto) return;
    this.auto = setInterval(() => { if (!this.visible()) { clearInterval(this.auto); this.timers.delete(this.auto); this.auto = null; return; } if (!this.busy) this.reload(); }, 15_000);
    this.auto.unref?.();
    this.timers.add(this.auto);
  }

  async reload() {
    const r = await this.ctx.client.refresh();
    if (!r.ok) { this.paint(`<div class="crew-ui">${note(esc(r.message || 'Could not load crews.'), 'bad')}${btn('TRY AGAIN', 'reload', { kind: 'info' })}</div>`); return r; }
    this.data = r;
    if (r.claimed) { this.ctx.coins?.(0); this.ctx.commit?.(); this.ctx.toast(`Your crew paid you ${coins(r.claimed)}.`); }
    if (r.chests?.length) this.ctx.toast(`A crew chest is in your slots (${r.chests.length}).`);
    if (!r.crew && !this.dir.list) await this.search(false);
    if (r.crew && !this.ui.rivals) await this.loadRivals(false);
    this.render();
    return r;
  }
  async search(draw = true) {
    const d = await this.ctx.client.call('directory', { query: this.dir.query, policy: this.dir.policy || undefined, near: this.data?.card?.top?.level });
    this.dir.list = d.crews || [];
    if (draw) this.render();
  }
  async loadRivals(draw = true) {
    const c = this.data?.crew;
    const d = await this.ctx.client.call('directory', { near: c?.level, limit: 20 });
    this.ui.rivals = (d.crews || []).filter((x) => x.id !== c?.id);
    if (draw) this.render();
  }

  // One crew operation, then redraw from fresh data. Returns the op's answer.
  async act(op, args = {}, { ok: okMsg, wait = false } = {}) {
    if (this.busy) return null;
    this.busy = true;
    let r;
    try {
      r = await this.ctx.client.call(op, args);
      if (!r.ok) { this.ctx.toast(esc(r.message || 'That did not work.'), 3200); return r; }
      if (okMsg) this.ctx.toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
    } finally { this.busy = false; }
    await this.reload();
    if (wait) this.later(CPU.REPLY_MS + 1500);
    return r;
  }

  get crewId() { return this.data?.crew?.id; }
  meId() { return this.data?.me?.id || this.ctx.client.identity().id; }
  rankName(level) { return this.ctx.client.rankName ? this.ctx.client.rankName(level) : ''; }

  render() {
    const r = this.data;
    if (!r) return;
    this.paint(`<div class="crew-ui">${r.crew && r.member !== false ? this.crewHtml() : this.noCrewHtml()}</div>`);
  }

  // ------------------------------------------------ no crew
  noCrewHtml() {
    const r = this.data, list = this.dir.list || [];
    const myLevel = r.card?.top?.level ?? 2.5;
    const invites = (r.invites || []).map((c) => `<div class="crew-member">${crest(c, 28)}<div class="crew-grow"><b>${esc(c.name)}</b> <small>${esc(c.tag)} invited you · ${c.members}/${c.capacity} · Level ${lv(c.level)}</small></div>
      <div class="crew-actions">${btn('JOIN', 'join', { kind: 'primary', data: { id: c.id } })}${btn('DECLINE', 'decline-invite', { kind: 'ghost', data: { id: c.id } })}</div></div>`).join('');
    const rows = list.map((c) => {
      const requested = (r.requested || []).includes(c.id);
      const lowLevel = myLevel < c.minLevel;
      const action = c.policy === 'invite' ? '<small class="crew-dim">INVITE ONLY</small>'
        : lowLevel ? `<small class="crew-dim">Needs Level ${lv(c.minLevel)}</small>`
          : c.members >= c.capacity ? '<small class="crew-dim">FULL</small>'
            : requested ? btn('REQUESTED · CANCEL', 'cancel-request', { kind: 'ghost', data: { id: c.id } })
              : btn(c.policy === 'open' ? 'JOIN' : 'ASK TO JOIN', 'join', { kind: c.policy === 'open' ? 'primary' : 'info', data: { id: c.id } });
      return `<div class="crew-member">${crest(c, 28)}<div class="crew-grow"><b>${esc(c.name)}</b> <small>${esc(c.tag)} · ${POLICIES[c.policy]} · ${c.members}/${c.capacity} players · Level ${lv(c.level)}${c.minLevel > 2 ? ` · asks ${lv(c.minLevel)}+` : ''}</small>
        <small class="crew-dim" style="display:block">Captain ${esc(c.captain)} · ${c.cups} cup${c.cups === 1 ? '' : 's'} · ${c.wins}W ${c.losses}L</small></div><div class="crew-actions">${action}</div></div>`;
    }).join('') || empty('No crews match. Start your own below.');
    const d = this.draft.create;
    return `
      ${invites ? `<p class="crew-section">Invitations</p>${invites}` : ''}
      <p class="crew-section">Find a crew</p>
      <div class="crew-form"><div class="crew-row2"><label class="crew-grow">Name or tag<input id="crew-q" maxlength="20" value="${esc(this.dir.query)}" placeholder="E.G. HARBOR"></label>
        ${seg('policy', [['', 'All'], ...Object.entries(POLICIES)], this.dir.policy, { act: 'dir-policy' })}${btn('SEARCH', 'search', { kind: 'info' })}</div></div>
      <div class="crew-list">${rows}</div>
      <p class="crew-section">Start a crew</p>
      <div class="crew-form">
        <div class="crew-row2"><label class="crew-grow">Name<input id="cf-name" maxlength="18" placeholder="E.G. OAK HOLLOW ACES"></label><label>Tag<input id="cf-tag" maxlength="5" placeholder="OHA"></label></div>
        <div class="crew-row2"><small class="crew-dim">Joining</small>${seg('policy', Object.entries(POLICIES), d.policy, { form: 'create' })}</div>
        <div class="crew-row2"><small class="crew-dim">Crew size</small>${stepper('create', 'size', `${d.size} players`)}<small class="crew-dim">${LIMITS.minCap} to ${LIMITS.freeCap} free; more slots cost Coins later</small></div>
        <div class="crew-row2"><small class="crew-dim">Emblem</small>${EMBLEMS.map((e) => `<button type="button" class="k-btn k-ghost crew-seg-b${d.emblem === e ? ' on' : ''}" data-act="seg" data-form="create" data-name="emblem" data-value="${e}" aria-label="${e}">${crest({ emblem: e, primary: d.primary, secondary: d.secondary }, 24)}</button>`).join('')}</div>
        <div class="crew-row2"><small class="crew-dim">Colour</small>${KIT.map((k) => `<button type="button" class="k-btn crew-swatch${d.primary === k ? ' on' : ''}" style="--sw:${k}" data-act="seg" data-form="create" data-name="primary" data-value="${k}" aria-label="Colour ${k}"></button>`).join('')}</div>
        <div class="crew-actions">${btn('FOUND THE CREW', 'create', { kind: 'primary' })}</div>
        <small class="crew-dim">You start as Captain and Coach. Name a Treasurer: every treasury spend needs the Captain and a Treasurer, two different people.</small>
      </div>`;
  }

  // ------------------------------------------------ in a crew
  crewHtml() {
    const { crew: c, me } = this.data;
    const signable = c.spends.filter((s) => s.canSign).length;
    const answer = this.data.events.filter((e) => this.needsMyAnswer(e)).length;
    const playable = this.data.events.filter((e) => e.myLine || (e.kind === 'practice' && e.status === 'live')).length;
    const items = [
      ['home', 'Home', playable ? playable : false],
      ['members', 'Members', me.can.decideRequest && c.requests.length ? c.requests.length : false],
      ['battles', 'Battles', this.data.events.filter((e) => e.kind !== 'tournament' && (this.needsMyAnswer(e) || e.myLine)).length || false],
      ['tournaments', 'Tournaments', this.data.events.filter((e) => e.kind === 'tournament' && (this.needsMyAnswer(e) || e.myLine)).length || false],
      ['treasury', 'Treasury', signable || false],
      ['settings', 'Settings', false],
    ];
    const body = { home: () => this.homeHtml(answer), members: () => this.membersHtml(), battles: () => this.battlesHtml(), tournaments: () => this.tournamentsHtml(), treasury: () => this.treasuryHtml(), settings: () => this.settingsHtml() }[this.tab] || (() => this.homeHtml(answer));
    return `${this.bannerHtml()}${tabs(items, this.tab)}<div class="crew-body crew-tab-${this.tab}">${body()}</div>`;
  }
  bannerHtml() {
    const { crew: c, me } = this.data;
    return `<div class="crew-banner" style="--c1:${esc(c.primary)}">${crest(c, 50)}
      <div class="crew-banner-main"><h3>${esc(c.name)}<small>${esc(c.tag)}</small></h3>
        <div class="crew-sub">${POLICIES[c.policy]} · ${c.members.length}/${c.capacity} players · Level ${lv(c.level)} · ${c.cups} cup${c.cups === 1 ? '' : 's'} · ${c.wins}W ${c.losses}L</div>
        <div>${roleChips(me.roles)}</div></div>
      <div class="crew-treasury"><small>TREASURY</small><b>${coins(c.treasury)}</b>${c.reserved ? `<small>${fmt(c.reserved)} waiting for signatures</small>` : ''}
        ${c.training ? `<small>Training week · ${timeLeft(c.training.until - Date.now())} left</small>` : ''}${c.court ? `<small>Practice courts level ${c.court}</small>` : ''}</div></div>`;
  }
  needsMyAnswer(e) {
    if (!['proposed', 'no-overlap'].includes(e.status)) return false;
    if (e.kind === 'duel' || e.kind === 'practice') return e.players.some((p) => p.id === this.meId() && !p.answer);
    return !!this.data.me.can.schedule && !e.answers[this.crewId];
  }
  nextEvent() {
    const evs = this.data.events.filter((e) => ['live', 'agreed', 'proposed', 'no-overlap'].includes(e.status));
    const score = (e) => (e.myLine ? 0 : e.status === 'live' ? 1 : this.needsMyAnswer(e) ? 2 : e.status === 'agreed' ? 3 : 4);
    return evs.sort((a, b) => score(a) - score(b) || (a.agreed?.start || a.created) - (b.agreed?.start || b.created))[0] || null;
  }

  homeHtml(answers) {
    const { crew: c, me } = this.data;
    const next = this.nextEvent();
    const nextCard = next ? this.eventCard(next, { compact: true }) : card({ title: 'No battle scheduled', body: me.can.schedule ? 'Challenge a crew and offer some time windows.' : 'Your Coach sets up the battles. They show here when they are agreed.', actions: me.can.schedule ? btn('CHALLENGE A CREW', 'tab', { kind: 'primary', data: { id: 'battles' } }) : '' });
    const todo = [];
    const signable = c.spends.filter((s) => s.canSign).length;
    if (signable) todo.push(card({ title: `${signable} spend${signable > 1 ? 's' : ''} to sign`, body: 'The Captain and a Treasurer sign every spend together.', actions: btn('TREASURY', 'tab', { kind: 'buy', data: { id: 'treasury' } }) }));
    if (me.can.decideRequest && c.requests.length) todo.push(card({ title: `${c.requests.length} want${c.requests.length > 1 ? '' : 's'} to join`, actions: btn('MEMBERS', 'tab', { kind: 'info', data: { id: 'members' } }) }));
    if (answers) todo.push(card({ title: `${answers} invitation${answers > 1 ? 's' : ''} to answer`, body: 'Pick the windows that suit the crew.', actions: btn('BATTLES', 'tab', { kind: 'info', data: { id: 'battles' } }) + btn('TOURNAMENTS', 'tab', { kind: 'info', data: { id: 'tournaments' } }) }));
    if (this.data.chestsWaiting) todo.push(card({ title: 'A crew chest is waiting', body: 'It drops into your chest slots as soon as one is free.' }));
    if (!c.members.some((m) => m.roles.includes('treasurer') && !m.roles.includes('captain'))) todo.push(card({ title: 'No Treasurer yet', body: 'Spends need the Captain and a Treasurer, two different people.', actions: me.can.assignRoles ? btn('NAME ONE', 'tab', { kind: 'info', data: { id: 'members' } }) : '' }));
    const done = this.data.events.filter((e) => e.status === 'done' && e.kind !== 'practice').slice(0, 3);
    const results = done.map((e) => this.resultLine(e)).join('') || empty('No results yet.');
    const trophies = c.trophies.slice(0, 6).map((t) => pill(`<b>Cup</b> ${EVENT_KINDS[t.kind]} · ${new Date(t.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}`, 'crew-cup')).join(' ');
    return `<p class="crew-section">Next up</p>${nextCard}
      ${todo.length ? `<p class="crew-section">Waiting for you</p><div class="crew-grid">${todo.join('')}</div>` : ''}
      <p class="crew-section">Recent results</p>${results}
      ${trophies ? `<p class="crew-section">Cups</p><div class="crew-chips">${trophies}</div>` : ''}`;
  }
  resultLine(e) {
    const won = e.result && (e.kind === 'duel' ? e.result.winners?.includes(this.meId()) : e.result.winner === this.crewId);
    const vs = e.kind === 'duel' ? [...(e.sides?.a || []), ...(e.sides?.b || [])].filter((p) => !p.me).map((p) => p.name).join(' / ') : e.crews.filter((id) => id !== this.crewId).map((id) => e.names[id]).join(', ');
    const score = e.result?.lines ? ` ${e.result.lines.a}–${e.result.lines.b}` : e.result?.ranking ? ` · place ${e.result.ranking.indexOf(this.crewId) + 1} of ${e.result.ranking.length}` : '';
    const mine = e.result?.money?.[this.meId()];
    return `<div class="crew-member"><span class="${won ? 'crew-won' : 'crew-lost'}">${won ? 'WON' : 'LOST'}</span><div class="crew-grow"><b>${e.kindName}</b> <small>vs ${esc(vs)}${score}</small></div>${mine ? pill(`${coins(mine)} to you`) : ''}</div>`;
  }

  // ------------------------------------------------ members
  membersHtml() {
    const { crew: c, me } = this.data;
    const mine = this.meId();
    const following = new Set((this.data.follow?.following || []).map((f) => f.id));
    const sent = new Set((this.data.follow?.sent || []).map((f) => f.id));
    const rows = c.members.map((m) => {
      const isMe = m.id === mine;
      const tools = [];
      if (me.can.assignRoles) tools.push(btn(this.ui.roleFor === m.id ? 'CLOSE' : 'ROLES', 'roles', { kind: 'ghost', data: { id: m.id } }));
      const canRemove = me.can.remove && !isMe && !m.roles.includes('captain') && (!m.roles.includes('vice') || me.roles.includes('captain'));
      if (canRemove) tools.push(btn('REMOVE', 'remove', { kind: 'danger', data: { id: m.id } }));
      if (!isMe && !following.has(m.id) && !sent.has(m.id)) tools.push(btn('FOLLOW', 'follow', { kind: 'ghost', data: { id: m.id } }));
      const editor = this.ui.roleFor === m.id ? `<div class="crew-actions" style="flex-basis:100%">${ROLES.filter((r) => r !== 'member' && r !== 'captain').map((r) => btn(`${m.roles.includes(r) ? '✓ ' : ''}${ROLE_NAMES[r]}`, 'set-role', { kind: m.roles.includes(r) ? 'info' : 'ghost', data: { id: m.id, role: r, on: m.roles.includes(r) ? '0' : '1' }, title: ROLE_BLURB[r] })).join('')}
        ${!m.roles.includes('captain') ? btn('MAKE CAPTAIN', 'make-captain', { kind: 'buy', data: { id: m.id } }) : ''}</div>` : '';
      return `<div class="crew-member">${levelChip(m.top.level)}${avatar(m.look)}<div class="crew-grow"><b>${esc(m.name)}${isMe ? ' <small>(you)</small>' : ''}</b> <small>${esc(STYLE_NAMES[m.style] || '')} · ${esc(this.rankName(m.top.level))}</small><div>${roleChips(m.roles)}</div></div><div class="crew-actions">${tools.join('')}</div>${editor}</div>`;
    }).join('');
    const reqs = me.can.decideRequest ? c.requests.map((m) => `<div class="crew-member">${levelChip(m.top.level)}${avatar(m.look)}<div class="crew-grow"><b>${esc(m.name)}</b> <small>wants to join</small></div>
      <div class="crew-actions">${btn('ACCEPT', 'decide-request', { kind: 'primary', data: { id: m.id, accept: '1' } })}${btn('DECLINE', 'decide-request', { kind: 'ghost', data: { id: m.id, accept: '0' } })}</div></div>`).join('') : '';
    const agents = (this.ui.agents || []).filter((a) => !c.invites.some((i) => i.id === a.id)).slice(0, 8).map((a) => `<div class="crew-member">${levelChip(a.level)}<div class="crew-grow"><b>${esc(a.name)}</b> <small>${esc(a.code)} · looking for a crew</small></div>${btn('INVITE', 'invite-player', { kind: 'info', data: { id: a.id } })}</div>`).join('');
    const recruit = me.can.recruit ? `<p class="crew-section">Recruit</p>
      <div class="crew-form"><div class="crew-row2"><label class="crew-grow">Friend code<input id="rc-code" maxlength="12" placeholder="P-XXXXXX"></label>${btn('INVITE', 'invite-code', { kind: 'info' })}${btn('FIND PLAYERS', 'find-agents', { kind: 'ghost' })}</div></div>
      ${agents}${c.invites.length ? `<small class="crew-dim">Invited: ${c.invites.map((m) => esc(m.name)).join(', ')}</small>` : ''}` : '';
    return `${reqs ? `<p class="crew-section">Join requests</p>${reqs}` : ''}<p class="crew-section">Members (${c.members.length}/${c.capacity})</p>${rows}${recruit}`;
  }

  // ------------------------------------------------ events (battles, matches, practice, tournaments)
  statusPill(e) { return pill(STATUS[e.status] || e.status, `crew-status ${e.status}`); }
  eventTitle(e) {
    if (e.kind === 'duel') return `${e.sides?.a.map((p) => esc(p.name)).join(' / ')} vs ${e.sides?.b.map((p) => esc(p.name)).join(' / ')}`;
    if (e.kind === 'practice') return `${esc(e.names[e.host] || '')} practice`;
    return e.crews.map((id) => `${id === this.crewId ? '<b>' : ''}${esc(e.names[id])}${id === this.crewId ? '</b>' : ''}`).join(' vs ');
  }
  windowLine(e) {
    const now = Date.now();
    if (e.agreed) {
      const when = now < e.agreed.start ? `opens in ${timeLeft(e.agreed.start - now)}` : now < e.agreed.end ? `closes in ${timeLeft(e.agreed.end - now)}` : 'closed';
      return `<div>Play any time between <b>${esc(fmtWindow(e.agreed))}</b> <small class="crew-dim">(${when})</small></div>`;
    }
    return `<div class="crew-chips">${e.proposed.map((w) => `<span class="crew-chip">${esc(fmtWindow(w))}</span>`).join('')}</div>`;
  }
  eventCard(e, { compact = false } = {}) {
    const parts = [this.windowLine(e)];
    const actions = [];
    const me = this.data.me;
    const sub = `${e.kindName}${e.size ? ` · ${LINE_SET_NAMES[e.size] || ''}` : e.ladder ? ` · ${e.ladder === 'doubles' ? 'Doubles' : 'Singles'}` : ''} · ${LENGTH_NAMES[e.length] || ''}${e.kind === 'tournament' ? ` · entry ${coins(e.entry)} · ${e.crews.length} crews` : ''}`;
    if (this.needsMyAnswer(e)) {
      const draft = this.draft.counter[e.id] || (this.draft.counter[e.id] = { windows: [], pick: newPick() });
      parts.push(`<div class="crew-actions">${btn('ACCEPT THE WINDOWS', 'respond', { kind: 'primary', data: { id: e.id, accept: '1' } })}${btn('DECLINE', 'respond', { kind: 'danger', data: { id: e.id, accept: '0' } })}${btn(this.ui.expand[`c${e.id}`] ? 'HIDE' : 'OFFER OTHER TIMES', 'expand', { kind: 'ghost', data: { id: `c${e.id}` } })}</div>`);
      if (e.kind === 'tournament' && e.entry > 0) parts.push(note(`Entry is ${coins(e.entry)} from the treasury. Accepting raises the entry for the Captain and a Treasurer to sign.`));
      if (this.ui.expand[`c${e.id}`]) parts.push(`${windowPicker(`counter:${e.id}`, draft)}${btn('SEND THESE TIMES', 'respond-counter', { kind: 'info', data: { id: e.id }, disabled: !draft.windows.length })}`);
    }
    if (e.kind === 'practice' && ['agreed', 'live'].includes(e.status) && !e.players.some((p) => p.id === this.meId() && p.answer)) {
      parts.push(`<div class="crew-actions">${btn('SIGN UP', 'respond', { kind: 'primary', data: { id: e.id, accept: '1' } })}</div>`);
    }
    if (e.status === 'no-overlap' && this.canHost(e)) {
      const draft = this.draft.counter[e.id] || (this.draft.counter[e.id] = { windows: [], pick: newPick() });
      const theirs = Object.entries(e.answers).filter(([k, a]) => k !== this.crewId && k !== this.meId() && a.status === 'accepted').flatMap(([, a]) => a.windows);
      if (theirs.length) parts.push(`<small class="crew-dim">They can do: ${theirs.map((w) => esc(fmtWindow(w))).join('; ')}</small>`);
      parts.push(`${windowPicker(`counter:${e.id}`, draft)}${btn('PROPOSE NEW WINDOWS', 'repropose', { kind: 'info', data: { id: e.id }, disabled: !draft.windows.length })}`);
    }
    if (e.kind === 'tournament' && e.entry > 0 && ['proposed', 'no-overlap', 'agreed'].includes(e.status)) {
      parts.push(`<div class="crew-chips">${e.crews.map((id) => pill(`${esc(e.tags[id] || e.names[id])}: ${e.entries[id] === 'paid' ? 'paid' : e.answers[id]?.status === 'accepted' ? 'entry due' : 'waiting'}`)).join('')}</div>`);
    }
    if ((e.kind === 'battle' || e.kind === 'tournament') && ['proposed', 'no-overlap', 'agreed'].includes(e.status) && e.crews.includes(this.crewId) && !compact) {
      parts.push(`<div class="crew-actions"><small class="crew-dim">${e.sitOut ? 'You are sitting this one out.' : 'You are available to play.'}</small>${btn(e.sitOut ? "I'M IN" : 'SIT THIS ONE OUT', 'availability', { kind: 'ghost', data: { id: e.id, on: e.sitOut ? '1' : '0' } })}</div>`);
      if (me.can.lineup) parts.push(this.lineupEditor(e));
      else if (e.lineup) parts.push(this.lineupView(e));
    }
    if (e.status === 'live' || e.status === 'done') parts.push(this.fixturesHtml(e, { compact }));
    if (e.kind === 'practice' && e.status === 'live') parts.push(this.practiceHtml(e));
    if (e.myLine) actions.push(btn('PLAY MY LINE', 'play-line', { kind: 'primary', data: { id: e.id, fx: e.myLine.fixtureId, line: e.myLine.line }, sub: `Line ${e.myLine.line + 1} · ${e.myLine.kind}` }));
    if (e.status === 'done') parts.push(this.resultHtml(e));
    if (!compact && this.canHost(e) && ['proposed', 'no-overlap', 'agreed'].includes(e.status)) actions.push(btn('CANCEL', 'cancel-event', { kind: 'ghost', data: { id: e.id } }));
    if (compact) actions.push(btn('DETAILS', 'tab', { kind: 'ghost', data: { id: e.kind === 'tournament' ? 'tournaments' : 'battles' } }));
    return card({ title: this.eventTitle(e), sub: `${sub} · ${STATUS[e.status] || e.status}`, body: parts.join(''), actions: actions.join(''), cls: `crew-event ${e.status}${e.myLine ? ' hot' : ''}` });
  }
  canHost(e) {
    if (e.kind === 'duel' || e.kind === 'practice') return e.by === this.meId() || (e.kind === 'practice' && e.host === this.crewId && this.data.me.can.schedule);
    return e.host === this.crewId && !!this.data.me.can.schedule;
  }
  lineupView(e) {
    return `<div><small class="crew-dim">Lineup${e.lineupBy ? ` by ${esc(e.lineupBy)}` : ''}</small>${e.lineup.map((l, i) => `<div class="crew-member"><small>Line ${i + 1} · ${e.lines[i]}</small><div class="crew-grow">${l.map((p) => `${esc(p.name)}${p.me ? ' (you)' : ''}`).join(' / ') || '<small class="crew-dim">Picked when the window opens</small>'}</div></div>`).join('')}</div>`;
  }
  lineupEditor(e) {
    const members = this.data.crew.members;
    const lines = this.ui.lineups[e.id] || (e.lineup ? e.lineup.map((l) => l.map((p) => p.id)) : e.lines.map(() => []));
    this.ui.lineups[e.id] = lines;
    const name = (id) => members.find((m) => m.id === id)?.name || '';
    const pick = this.ui.slotPick?.eventId === e.id ? this.ui.slotPick : null;
    const used = new Set(lines.flat());
    const rows = e.lines.map((kind, i) => `<div class="crew-member"><small>Line ${i + 1} · ${kind}</small><div class="crew-actions">${Array.from({ length: lineSize(kind) }, (_, j) => {
      const id = lines[i][j];
      const on = pick && pick.line === i && pick.slot === j;
      return btn(id ? `${esc(name(id))} ${lv(members.find((m) => m.id === id)?.levels?.[ladderOf(kind)] ?? 0)}` : 'Auto', 'slot', { kind: on ? 'info' : 'ghost', cls: 'crew-slot', data: { id: e.id, line: i, slot: j } });
    }).join('')}</div></div>`).join('');
    const picker = pick ? `<div class="crew-actions"><small class="crew-dim">Choose for line ${pick.line + 1}:</small>${btn('AUTO', 'slot-set', { kind: 'ghost', data: { id: e.id, player: '' } })}${[...members]
      .sort((a, b) => (b.levels?.[ladderOf(e.lines[pick.line])] ?? 0) - (a.levels?.[ladderOf(e.lines[pick.line])] ?? 0))
      .map((m) => btn(`${esc(m.name)} ${lv(m.levels?.[ladderOf(e.lines[pick.line])] ?? 0)}`, 'slot-set', { kind: used.has(m.id) ? 'plain' : 'ghost', data: { id: e.id, player: m.id }, disabled: used.has(m.id) && lines[pick.line][pick.slot] !== m.id })).join('')}</div>` : '';
    return `<div class="crew-lineup"><small class="crew-dim">Lineup (gaps are filled by Level when the window opens)</small>${rows}${picker}
      <div class="crew-actions">${btn('AUTO PICK', 'lineup-auto', { kind: 'ghost', data: { id: e.id } })}${btn('SAVE LINEUP', 'lineup-save', { kind: 'info', data: { id: e.id } })}</div></div>`;
  }
  fixturesHtml(e, { compact = false } = {}) {
    const fx = compact ? e.fixtures.filter((f) => f.lines.some((l) => l.mine)) : e.fixtures;
    if (!fx.length) return '';
    const rounds = [...new Set(fx.map((f) => f.round))];
    const res = (l, side) => {
      if (!l.result) return l.waiting ? '<small class="crew-dim">waiting for the other report</small>' : '<small class="crew-dim">to play</small>';
      if (l.result.how === 'walkover') return `<small>${l.result.winner === side ? 'walkover won' : 'walkover lost'}</small>`;
      if (l.result.how === 'void') return '<small class="crew-dim">no players</small>';
      const s = l.result.games.map((g) => (side === 'a' ? `${g.a}–${g.b}` : `${g.b}–${g.a}`)).join(', ');
      return `<span class="${l.result.winner === side ? 'crew-won' : 'crew-lost'}">${s}</span>`;
    };
    return rounds.map((r) => `${rounds.length > 1 || e.kind === 'tournament' ? `<small class="crew-dim">${e.seeds ? `Round ${r}` : `Round ${r}`}</small>` : ''}${fx.filter((f) => f.round === r).map((f) => {
      // my side: where I play (member matches can be inside one crew), else my crew's side
      const inLine = (s) => f.lines.some((l) => l[s].some((p) => p.me));
      const side = inLine('b') ? 'b' : inLine('a') ? 'a' : f.b === this.crewId && f.a !== this.crewId ? 'b' : 'a';
      const other = side === 'a' ? 'b' : 'a';
      const head = f.bye ? `<small>${esc(e.names[f.a])} has a bye</small>` : `<small>${esc(e.names[f[side]] || '')} vs ${esc(e.names[f[other]] || '')}${f.winner ? ` · ${f.winner === side ? 'won' : 'lost'}` : ''}</small>`;
      return `${head}<table class="crew-lines"><tbody>${f.lines.map((l) => `<tr class="${l.mine ? 'mine' : ''}"><td>L${l.i + 1}</td><td>${l.kind}</td><td>${l[side].map((p) => `${esc(p.name)}${p.me ? ' (you)' : ''} <small>${p.level !== null ? lv(p.level) : ''}</small>`).join(' / ') || '<small class="crew-dim">nobody</small>'}</td><td>${l[other].map((p) => `${esc(p.name)} <small>${p.level !== null ? lv(p.level) : ''}</small>`).join(' / ') || '<small class="crew-dim">nobody</small>'}</td><td>${res(l, side)}</td></tr>`).join('')}</tbody></table>`;
    }).join('')}`).join('') + (e.table ? `<table class="crew-lines"><tbody>${e.table.map((r, i) => `<tr class="${r.id === this.crewId ? 'mine' : ''}"><td>${i + 1}</td><td>${esc(e.names[r.id])}</td><td>${r.won}W ${r.lost}L</td><td>lines ${r.linesFor}–${r.linesAgainst}</td></tr>`).join('')}</tbody></table>` : '');
  }
  practiceHtml(e) {
    const crew = this.data.crew;
    const pool = e.players.filter((p) => p.answer === 'accepted' && p.id !== this.meId() && crew.members.some((m) => m.id === p.id));
    const mineIn = e.players.find((p) => p.id === this.meId())?.answer === 'accepted';
    if (!mineIn) return note('Sign up to play practice matches in this window.');
    if (!pool.length) return note('Nobody else has signed up yet.');
    const pick = this.ui.practicePick[e.id] || (this.ui.practicePick[e.id] = { partner: null, opp: [] });
    const singles = pool.map((p) => btn(`PLAY ${esc(p.name)} ${lv(p.level)}`, 'practice-play', { kind: 'primary', data: { id: e.id, opp: p.id } })).join('');
    const dbl = pool.length >= 3 ? `<div class="crew-actions"><small class="crew-dim">Doubles: partner</small>${pool.map((p) => btn(esc(p.name), 'practice-pick', { kind: pick.partner === p.id ? 'info' : 'ghost', data: { id: e.id, role: 'partner', player: p.id } })).join('')}</div>
      <div class="crew-actions"><small class="crew-dim">opponents</small>${pool.filter((p) => p.id !== pick.partner).map((p) => btn(esc(p.name), 'practice-pick', { kind: pick.opp.includes(p.id) ? 'info' : 'ghost', data: { id: e.id, role: 'opp', player: p.id } })).join('')}
      ${btn('PLAY DOUBLES', 'practice-doubles', { kind: 'primary', data: { id: e.id }, disabled: !(pick.partner && pick.opp.length === 2) })}</div>` : '';
    return `<div><small class="crew-dim">Practice never changes Level. ${e.practice?.mine ? `You have played ${e.practice.mine} here.` : ''}</small><div class="crew-actions">${singles}</div>${dbl}</div>`;
  }
  resultHtml(e) {
    const r = e.result;
    if (!r) return '';
    if (e.kind === 'practice') return note(`${r.matches} practice match${r.matches === 1 ? '' : 'es'} played.`);
    const me = this.meId();
    const won = e.kind === 'duel' ? r.winners?.includes(me) : r.winner === this.crewId;
    const bits = [];
    if (e.kind !== 'duel') {
      bits.push(won ? `${esc(e.names[r.winner])} won the cup` : `${esc(e.names[r.winner] || '')} won`);
      if (r.lines) bits.push(`lines ${r.lines.a}–${r.lines.b}`);
      if (r.treasury?.[this.crewId]) bits.push(`${coins(r.treasury[this.crewId])} to our treasury`);
    } else bits.push(won ? 'You won' : 'You lost');
    if (r.money?.[me]) bits.push(`${coins(r.money[me])} to you`);
    if (r.chests?.includes(me)) bits.push('a chest for you');
    return note(bits.join(' · '), won ? '' : 'bad');
  }

  battlesHtml() {
    const evs = this.data.events.filter((e) => e.kind !== 'tournament');
    const open = evs.filter((e) => ['live', 'agreed', 'proposed', 'no-overlap'].includes(e.status));
    const done = evs.filter((e) => e.status === 'done').slice(0, 5);
    const me = this.data.me, c = this.data.crew;
    const d = this.draft.battle;
    const rivals = (this.ui.rivals || []).slice(0, 8);
    const create = me.can.schedule ? `<p class="crew-section">Challenge a crew</p><div class="crew-form">
        <div class="crew-actions">${rivals.map((r) => btn(`${esc(r.name)} <small>${lv(r.level)}</small>`, 'seg', { kind: d.rival === r.id ? 'info' : 'ghost', data: { form: 'battle', name: 'rival', value: r.id } })).join('') || '<small class="crew-dim">No crews found.</small>'}${btn('MORE CREWS', 'more-rivals', { kind: 'ghost' })}</div>
        <div class="crew-row2"><small class="crew-dim">Lines</small>${seg('size', Object.keys(LINE_SETS).map((k) => [k, LINE_SET_NAMES[k]]), d.size, { form: 'battle' })}</div>
        <div class="crew-row2"><small class="crew-dim">Games</small>${seg('length', Object.entries(LENGTH_NAMES), d.length, { form: 'battle' })}</div>
        ${windowPicker('battle', d)}
        <div class="crew-actions">${btn('SEND THE CHALLENGE', 'send-battle', { kind: 'primary', disabled: !d.rival || !d.windows.length })}</div></div>` : note('Your Coach sets up battles and picks the lineups.');
    const dd = this.draft.duel;
    const mates = c.members.filter((m) => m.id !== this.meId());
    const duel = `<p class="crew-section">Member match</p><div class="crew-form">
      <div class="crew-row2">${seg('kind', [['singles', 'Singles'], ['doubles', 'Doubles']], dd.kind, { form: 'duel' })}</div>
      <div class="crew-actions"><small class="crew-dim">${dd.kind === 'doubles' ? 'Opponents' : 'Opponent'}</small>${mates.map((m) => btn(`${esc(m.name)} ${lv(m.levels?.[dd.kind])}`, 'duel-pick', { kind: dd.opp === m.id || dd.opp2 === m.id ? 'info' : 'ghost', data: { role: 'opp', player: m.id }, disabled: dd.partner === m.id })).join('')}</div>
      ${dd.kind === 'doubles' ? `<div class="crew-actions"><small class="crew-dim">Your partner</small>${mates.filter((m) => m.id !== dd.opp && m.id !== dd.opp2).map((m) => btn(`${esc(m.name)} ${lv(m.levels?.doubles)}`, 'duel-pick', { kind: dd.partner === m.id ? 'info' : 'ghost', data: { role: 'partner', player: m.id } })).join('')}</div>` : ''}
      ${windowPicker('duel', dd)}
      <div class="crew-actions">${btn('SEND THE CHALLENGE', 'send-duel', { kind: 'primary', disabled: !dd.windows.length || !dd.opp || (dd.kind === 'doubles' && !(dd.opp2 && dd.partner)) })}</div>
      <small class="crew-dim">Member matches count toward Level (a doubles match of four crew members counts less).</small></div>`;
    const pd = this.draft.practice;
    const practice = `<p class="crew-section">Practice session</p><div class="crew-form">
      <div class="crew-row2"><small class="crew-dim">Games</small>${seg('length', Object.entries(LENGTH_NAMES), pd.length, { form: 'practice' })}</div>
      ${windowPicker('practice', pd)}<div class="crew-actions">${btn('CALL A PRACTICE', 'send-practice', { kind: 'info', disabled: !pd.windows.length })}</div>
      <small class="crew-dim">Crew-mates sign up for the window; practice never changes Level. Practice courts level ${c.court}${c.training ? ', training week on' : ''}.</small></div>`;
    return `${open.length ? open.map((e) => this.eventCard(e)).join('') : empty('Nothing scheduled. Battles, member matches and practice are agreed as time windows, never one exact time.')}
      ${create}${duel}${practice}${done.length ? `<p class="crew-section">Finished</p>${done.map((e) => this.eventCard(e)).join('')}` : ''}`;
  }

  tournamentsHtml() {
    const evs = this.data.events.filter((e) => e.kind === 'tournament');
    const open = evs.filter((e) => ['live', 'agreed', 'proposed', 'no-overlap'].includes(e.status));
    const done = evs.filter((e) => e.status === 'done').slice(0, 5);
    const d = this.draft.tour;
    const rivals = (this.ui.rivals || []).slice(0, 12);
    const [lo, hi] = LIMITS.tournamentCrews;
    const create = this.data.me.can.schedule ? `<p class="crew-section">Host a tournament</p><div class="crew-form">
      <div class="crew-actions"><small class="crew-dim">Invite ${lo - 1} to ${hi - 1} crews</small>${rivals.map((r) => btn(`${esc(r.name)} <small>${lv(r.level)}</small>`, 'tour-pick', { kind: d.crews.includes(r.id) ? 'info' : 'ghost', data: { id: r.id } })).join('')}${btn('MORE CREWS', 'more-rivals', { kind: 'ghost' })}</div>
      <div class="crew-row2"><small class="crew-dim">Entry per crew</small>${seg('entry', LIMITS.entryTiers.map((n) => [n, n ? `${fmt(n)} Coins` : 'Free']), d.entry, { form: 'tour' })}</div>
      <div class="crew-row2"><small class="crew-dim">Lines per tie</small>${seg('size', Object.keys(LINE_SETS).map((k) => [k, LINE_SET_NAMES[k]]), d.size, { form: 'tour' })}</div>
      <div class="crew-row2"><small class="crew-dim">Games</small>${seg('length', Object.entries(LENGTH_NAMES), d.length, { form: 'tour' })}</div>
      ${windowPicker('tour', d)}
      <div class="crew-actions">${btn('SEND INVITATIONS', 'send-tour', { kind: 'primary', disabled: d.crews.length < lo - 1 || !d.windows.length })}</div>
      <small class="crew-dim">Up to 4 crews play everyone once; 5 to 8 play a seeded knockout. The prize pool is the entries plus a share from the game.</small></div>` : note('Your Coach enters tournaments for the crew.');
    return `${open.length ? open.map((e) => this.eventCard(e)).join('') : empty('No tournaments right now.')}${create}${done.length ? `<p class="crew-section">Finished</p>${done.map((e) => this.eventCard(e)).join('')}` : ''}`;
  }

  // ------------------------------------------------ treasury
  treasuryHtml() {
    const { crew: c, me } = this.data;
    const free = c.treasury - c.reserved;
    const purse = this.ctx.profile()?.coins ?? 0;
    const pending = c.spends.map((s) => card({
      title: `${esc(s.kindName)} · ${coins(s.amount)}`, sub: `${esc(s.note)} · raised by ${esc(s.byName)}`,
      body: `<div class="crew-sign"><span class="${s.signed.captain ? 'ok' : ''}">Captain: ${s.signed.captain ? `✓ ${esc(s.signed.captain)}` : 'to sign'}</span><span class="${s.signed.treasurer ? 'ok' : ''}">Treasurer: ${s.signed.treasurer ? `✓ ${esc(s.signed.treasurer)}` : 'to sign'}</span></div>
        ${s.blocked ? note(esc(s.blocked), 'bad') : ''}${s.short > 0 && s.signed.captain && s.signed.treasurer ? note(`Signed. It is paid when the treasury has ${coins(s.short)} more.`) : ''}`,
      actions: [s.canSign ? btn(`SIGN AS ${s.signAs === 'captain' ? 'CAPTAIN' : 'TREASURER'}`, 'sign-spend', { kind: 'primary', data: { id: s.id } }) : '', s.canDecline ? btn('DECLINE', 'decline-spend', { kind: 'danger', data: { id: s.id } }) : '', s.canWithdraw ? btn('WITHDRAW', 'withdraw-spend', { kind: 'ghost', data: { id: s.id } }) : ''].join(''),
      cls: `crew-spend ${s.canSign ? 'hot' : ''}`,
    })).join('');
    const canRaise = me.can.raiseSpend;
    const lock = canRaise ? '' : '<small class="crew-dim">The Captain or a Treasurer raises spends</small>';
    const use = (kind, body, price, data = {}, disabled = false) => card({ title: `${SPEND_KINDS[kind]}${price ? ` · ${coins(price)}` : ''}`, body, actions: canRaise ? btn('RAISE', 'raise', { kind: 'buy', data: { kind, ...data }, disabled: disabled || (price > free) }) : lock, cls: 'crew-use' });
    const bn = this.draft.banner || (this.draft.banner = { emblem: c.emblem, primary: c.primary, secondary: c.secondary });
    const uses = [
      use('banner', `<div class="crew-row2">${crest(bn, 30)}${EMBLEMS.map((e) => btn(crest({ ...bn, emblem: e }, 18), 'seg', { kind: bn.emblem === e ? 'info' : 'ghost', data: { form: 'banner', name: 'emblem', value: e } })).join('')}</div>
        <div class="crew-row2"><small class="crew-dim">Main</small>${KIT.map((k) => `<button type="button" class="k-btn crew-swatch${bn.primary === k ? ' on' : ''}" style="--sw:${k}" data-act="seg" data-form="banner" data-name="primary" data-value="${k}" aria-label="Main colour ${k}"></button>`).join('')}</div>
        <div class="crew-row2"><small class="crew-dim">Trim</small>${KIT.map((k) => `<button type="button" class="k-btn crew-swatch${bn.secondary === k ? ' on' : ''}" style="--sw:${k}" data-act="seg" data-form="banner" data-name="secondary" data-value="${k}" aria-label="Trim colour ${k}"></button>`).join('')}</div>`, LIMITS.bannerPrice),
      use('court', `Level ${c.court} of ${LIMITS.courtPrices.length}. Better practice courts for every practice match.`, LIMITS.courtPrices[c.court] || 0, {}, c.court >= LIMITS.courtPrices.length),
      use('training', `${LIMITS.trainingWeekDays} days of training: crew practice pays more while it runs.${c.training ? ' Running now.' : ''}`, LIMITS.trainingWeekPrice, {}, !!c.training),
      use('slot', `One more member slot (now ${c.capacity}, at most ${LIMITS.maxCap}).`, c.slotPrice, {}, c.capacity >= LIMITS.maxCap),
      use('locker', `The gear locker holds ${c.lockerSize}; this adds ${LIMITS.lockerStep}.`, LIMITS.lockerPrice, {}, c.lockerSize >= LIMITS.lockerMax),
      this.gearUse(c, free, canRaise, lock),
      this.bonusUse(c, free, canRaise, lock),
    ].join('');
    const locker = c.locker.map((g) => {
      const mine = g.loanedTo === this.meId();
      const ld = this.draft.loan[g.id] || (this.draft.loan[g.id] = { to: null, days: 7 });
      const lend = me.can.gearLoans && !g.loanedTo ? `<div class="crew-actions">${c.members.map((m) => btn(esc(m.name), 'seg', { kind: ld.to === m.id ? 'info' : 'ghost', data: { form: `loan:${g.id}`, name: 'to', value: m.id } })).join('')}</div>
        <div class="crew-actions">${stepper(`loan:${g.id}`, 'days', `${ld.days} days`)}${btn('LEND', 'lend', { kind: 'info', data: { id: g.id }, disabled: !ld.to })}</div>` : '';
      return card({ title: `${esc(g.name)}`, sub: `<span style="color:${RARITY_COLOUR[g.rarity] || '#fff'}">${esc(g.rarity)}</span> ${esc(g.slot)}`, body: g.holder ? `On loan to ${esc(g.holder)} until ${new Date(g.until).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : 'In the crew locker' + lend,
        actions: [g.loanedTo && me.can.gearLoans ? btn('RECALL', 'recall', { kind: 'ghost', data: { id: g.id } }) : '', mine ? btn('RETURN', 'return', { kind: 'ghost', data: { id: g.id } }) : ''].join(''), cls: 'crew-gear' });
    }).join('') || empty('The crew locker is empty. The Treasurer stocks it with a spend.');
    const log = c.spendLog.slice(0, 8).map((s) => `<div class="crew-member">${pill(s.status)}<div class="crew-grow"><b>${esc(s.kindName)}</b> <small>${coins(s.amount)} · ${esc(s.note)}${s.why ? ` · ${esc(s.why)}` : ''}</small></div></div>`).join('');
    const ledger = c.ledger.map((l) => `<tr><td>${new Date(l.t).toLocaleDateString([], { day: 'numeric', month: 'short' })}</td><td>${esc(l.kind)}</td><td>${esc(l.note || '')}</td><td class="${l.amount < 0 ? 'crew-lost' : 'crew-won'}">${l.amount < 0 ? '' : '+'}${fmt(l.amount)}</td></tr>`).join('');
    return `<div class="crew-row2">${pill(`Treasury ${coins(c.treasury)}`)}${pill(`Free ${coins(free)}`)}${pill(`Your Coins ${coins(purse)}`)}</div>
      <p class="crew-section">Add to the treasury</p><div class="crew-actions">${seg('deposit', DEPOSITS.map((n) => [n, fmt(n)]), this.draft.deposit, { form: 'deposit' })}${btn('DEPOSIT', 'deposit', { kind: 'buy', disabled: purse < this.draft.deposit })}</div>
      <small class="crew-dim">Coins only. A deposit stays with the crew. Every spend needs the Captain and a Treasurer, two different people, and it is never a travel fund.</small>
      <p class="crew-section">Waiting for signatures</p>${pending ? `<div class="crew-grid">${pending}</div>` : empty('Nothing waiting.')}
      <p class="crew-section">What the treasury pays for</p><div class="crew-grid">${uses}</div>
      <p class="crew-section">Crew locker (${c.locker.length}/${c.lockerSize})</p><div class="crew-grid">${locker}</div>
      ${log ? `<p class="crew-section">Decided</p>${log}` : ''}
      <p class="crew-section">Ledger</p><table class="k-table"><tbody>${ledger || '<tr><td>Nothing yet.</td></tr>'}</tbody></table>`;
  }
  gearUse(c, free, canRaise, lock) {
    const owned = new Set(c.locker.map((g) => g.id));
    const items = CATALOG.filter((g) => !owned.has(g.id) && LIMITS.gearPrices[g.rarity]);
    const sel = this.draft.gear && items.some((g) => g.id === this.draft.gear) ? this.draft.gear : items[0]?.id || null;
    this.draft.gear = sel;
    const item = items.find((g) => g.id === sel);
    const price = item ? LIMITS.gearPrices[item.rarity] : 0;
    const body = `<div class="crew-actions">${items.slice(0, 12).map((g) => btn(`${esc(g.name)} <small>${fmt(LIMITS.gearPrices[g.rarity])}</small>`, 'seg', { kind: sel === g.id ? 'info' : 'ghost', data: { form: 'gear', name: 'item', value: g.id } })).join('')}</div><small class="crew-dim">The Treasurer lends locker gear to members.</small>`;
    return card({ title: `${SPEND_KINDS.gear}${price ? ` · ${coins(price)}` : ''}`, body, actions: canRaise ? btn('RAISE', 'raise', { kind: 'buy', data: { kind: 'gear', item: sel || '' }, disabled: !sel || price > free || c.locker.length >= c.lockerSize }) : lock, cls: 'crew-use' });
  }
  bonusUse(c, free, canRaise, lock) {
    const b = this.draft.bonus;
    b.to = b.to.filter((id) => c.members.some((m) => m.id === id));
    const total = b.each * b.to.length;
    const body = `<div class="crew-actions">${c.members.map((m) => btn(esc(m.name), 'bonus-pick', { kind: b.to.includes(m.id) ? 'info' : 'ghost', data: { id: m.id } })).join('')}</div>
      <div class="crew-actions"><small class="crew-dim">Each</small>${seg('each', BONUS_STEPS.map((n) => [n, fmt(n)]), b.each, { form: 'bonus' })}</div><small class="crew-dim">Paid to each person's own Coins; theirs even if they leave.</small>`;
    return card({ title: `${SPEND_KINDS.bonus}${total ? ` · ${coins(total)}` : ''}`, body, actions: canRaise ? btn('RAISE', 'raise', { kind: 'buy', data: { kind: 'bonus' }, disabled: !b.to.length || total > free }) : lock, cls: 'crew-use' });
  }

  // ------------------------------------------------ settings
  settingsHtml() {
    const { crew: c, me } = this.data;
    const s = this.draft.settings;
    if (s.policy === null) Object.assign(s, { policy: c.policy, minLevel: c.minLevel, size: c.baseCap, focus: c.focus });
    const kit = this.ctx.profile()?.crew || {};
    const sc = this.ui.scout;
    const parts = [];
    if (me.can.setPolicy) parts.push(card({ title: 'Joining', body: `${seg('policy', Object.entries(POLICIES), s.policy, { form: 'settings' })}<div class="crew-row2"><small class="crew-dim">Minimum Level</small>${stepper('settings', 'minLevel', lv(s.minLevel))}</div>`, actions: btn('SAVE', 'save-policy', { kind: 'info' }) }));
    else parts.push(card({ title: 'Joining', body: `${POLICIES[c.policy]}${c.minLevel > 2 ? `, Level ${lv(c.minLevel)} or higher` : ''}. The Captain sets this.` }));
    if (me.can.setSize) {
      parts.push(card({ title: 'Crew size', body: `<div class="crew-row2">${stepper('settings', 'size', `${s.size} players`)}<small class="crew-dim">${LIMITS.minCap} to ${LIMITS.freeCap}, free</small></div><small class="crew-dim">Bought slots: ${c.extraSlots}. Capacity now ${c.capacity} of at most ${LIMITS.maxCap}.</small>`,
        actions: btn('SAVE', 'save-size', { kind: 'info' }) + btn('BUY A SLOT', 'buy-slot', { kind: 'buy', sub: `${fmt(c.slotPrice)} of your Coins`, disabled: c.capacity >= LIMITS.maxCap }) }));
    } else parts.push(card({ title: 'Crew size', body: `${c.capacity} players (${c.extraSlots} bought slots).` }));
    if (me.can.scout) {
      const rivals = (this.ui.rivals || []).slice(0, 10);
      parts.push(card({ title: 'Scouting', body: `${seg('focus', [['', 'No focus'], ...SCOUT_FOCUS.map((f) => [f, STYLE_NAMES[f]])], s.focus || '', { form: 'settings' })}
        <div class="crew-actions"><small class="crew-dim">Scout a crew</small>${rivals.map((r) => btn(esc(r.name), 'scout', { kind: sc?.crew?.id === r.id ? 'info' : 'ghost', data: { id: r.id } })).join('')}</div>
        ${sc ? `<div><b>${esc(sc.crew.name)}</b> <small>Level ${lv(sc.crew.level)} · ${sc.events} event${sc.events === 1 ? '' : 's'} on record · singles lines ${sc.lines.singles.won}/${sc.lines.singles.n} · doubles ${sc.lines.doubles.won}/${sc.lines.doubles.n}</small>
          ${sc.members.slice(0, 8).map((m) => `<div class="crew-member">${levelChip(Math.max(m.levels?.singles || 0, m.levels?.doubles || 0))}<div class="crew-grow">${esc(m.name)} <small>${esc(STYLE_NAMES[m.style] || '')} · singles ${lv(m.levels?.singles)} · doubles ${lv(m.levels?.doubles)}</small></div></div>`).join('')}</div>` : ''}`,
        actions: btn('SAVE FOCUS', 'save-focus', { kind: 'info' }) }));
    } else parts.push(card({ title: 'Scouting', body: c.focus ? `The Analyst has the crew preparing for ${esc(c.focusName)} players.` : 'The Analyst sets a scouting focus.' }));
    parts.push(card({ title: 'My kit', body: kit.wearKit ? 'You wear the crew colours in your matches.' : 'You wear your own colours.', actions: btn(kit.wearKit ? 'WEAR MY OWN' : 'WEAR THE CREW KIT', 'wear-kit', { kind: 'ghost' }) }));
    parts.push(card({ title: 'Leave the crew', body: 'You keep everything you earned. The treasury stays with the crew.', actions: btn('LEAVE CREW', 'leave', { kind: 'danger' }) }));
    return `<div class="crew-grid">${parts.join('')}</div>`;
  }

  // ------------------------------------------------ playing
  async playSpec(spec) {
    if (typeof this.ctx.play !== 'function') { this.ctx.toast('Matches cannot start from this screen right now.'); return null; }
    if (spec.flags?.live && typeof this.ctx.host === 'function') {
      // real people on the other side or as partner: open a room and send them the code
      const room = await this.ctx.host({ format: spec.doubles ? 'full' : 'singles', bestOf: spec.format.bestOf, spec });
      if (!room?.code) return null;
      const others = [...spec.sides.near, ...spec.sides.far].filter((p) => p.human && p.id !== this.meId());
      for (const p of others) await this.ctx.client.sendRoomInvite(p.id, { kind: 'line', code: room.code, format: spec.doubles ? 'full' : 'singles', eventId: spec.crew?.eventId });
      spec = { ...spec, room: { code: room.code, host: true } };
    }
    const result = await this.ctx.play(spec);
    if (!result) return null;
    return this.matchFinished(spec, result);
  }
  // Also callable by the Integrator when ctx.play() does not return the result.
  async matchFinished(spec, result) {
    const rep = await this.ctx.client.finishMatch(spec, result);
    if (this.ctx.showReport) this.ctx.showReport(rep);
    else this.ctx.toast(`${rep.won ? 'Won' : 'Lost'}${rep.crew?.done ? ' · the battle is over' : ''}${rep.summary ? ` · ${esc(rep.summary)}` : ''}${rep.counted ? '' : ' · counted as practice (the window had closed)'}`, 4200);
    this.ctx.commit?.();
    await this.reload();
    return rep;
  }
}

// Click handlers for the crew screen (this = the CrewScreen).
const HANDLERS = {
  reload() { return this.reload(); },
  tab(d) { this.tab = d.id; this.ui.slotPick = null; this.render(); },
  expand(d) { this.ui.expand[d.id] = !this.ui.expand[d.id]; this.render(); },
  async search() { this.dir.query = val(this.root, '#crew-q', this.dir.query); await this.search(); },
  'dir-policy'(d) { this.dir.policy = d.value; return this.search(); },
  async join(d) {
    const r = await this.act('join', { crewId: d.id }, { wait: true });
    if (r?.ok) { this.tab = 'home'; this.ui.rivals = null; this.ctx.toast(r.joined ? 'You joined the crew.' : 'Request sent. The crew answers soon.'); }
  },
  'cancel-request'(d) { return this.act('cancelRequest', { crewId: d.id }, { ok: 'Request withdrawn.' }); },
  'decline-invite'(d) { return this.act('declineInvite', { crewId: d.id }); },
  async create() {
    const f = this.draft.create;
    const r = await this.act('create', { name: val(this.root, '#cf-name'), tag: val(this.root, '#cf-tag'), policy: f.policy, emblem: f.emblem, primary: f.primary, secondary: f.secondary, size: f.size }, { ok: 'Crew founded. Recruit teammates and name a Treasurer.', wait: true });
    if (r?.ok) { this.tab = 'home'; this.ui.rivals = null; }
  },
  // segmented choices: data-form names the draft, data-name the field
  seg(d) {
    const [form, key] = d.form.split(':');
    if (form === 'loan') { (this.draft.loan[key] ||= { to: null, days: 7 }).to = d.value; }
    else if (form === 'banner') this.draft.banner[d.name] = d.value;
    else if (form === 'gear') this.draft.gear = d.value;
    else if (form === 'deposit') this.draft.deposit = Number(d.value);
    else if (form === 'bonus') this.draft.bonus.each = Number(d.value);
    else if (form === 'settings') this.draft.settings[d.name] = d.value === '' ? null : d.value;
    else if (form === 'create') this.draft.create[d.name] = d.value;
    else if (form === 'tour') this.draft.tour[d.name] = d.name === 'entry' ? Number(d.value) : d.value;
    else if (form === 'duel') { this.draft.duel[d.name] = d.value; if (d.name === 'kind') Object.assign(this.draft.duel, { opp: null, opp2: null, partner: null }); }
    else if (this.draft[form]) this.draft[form][d.name] = d.value;
    this.render();
  },
  step(d) {
    const dir = Number(d.dir);
    const [form, key] = d.form.split(':');
    if (form === 'create') { this.draft.create.size = Math.max(LIMITS.minCap, Math.min(LIMITS.freeCap, this.draft.create.size + dir)); }
    else if (form === 'settings') {
      const s = this.draft.settings;
      if (d.name === 'size') s.size = Math.max(LIMITS.minCap, Math.min(LIMITS.freeCap, s.size + dir));
      if (d.name === 'minLevel') s.minLevel = Math.max(2, Math.min(8, Math.round((s.minLevel + dir * 0.25) * 100) / 100));
    } else if (form === 'loan') { const l = this.draft.loan[key] ||= { to: null, days: 7 }; l.days = Math.max(1, Math.min(LIMITS.loanDaysMax, l.days + dir)); }
    else {
      const draft = form === 'counter' ? this.draft.counter[key] : this.draft[form];
      if (!draft?.pick) return;
      const p = draft.pick;
      if (d.name === 'day') p.day = Math.max(0, Math.min(13, p.day + dir));
      if (d.name === 'hour') p.hour = HOURS[(HOURS.indexOf(p.hour) + dir + HOURS.length) % HOURS.length];
      if (d.name === 'len') p.len = LENS[Math.max(0, Math.min(LENS.length - 1, LENS.indexOf(p.len) + dir))];
    }
    this.render();
  },
  'add-window'(d) {
    const [form, key] = d.form.split(':');
    const draft = form === 'counter' ? this.draft.counter[key] : this.draft[form];
    if (!draft || draft.windows.length >= LIMITS.maxWindows) return;
    const w = windowFromPick(draft.pick);
    if (w.end <= Date.now()) { this.ctx.toast('That window is already over. Pick a later start.'); return; }
    draft.windows.push(w);
    this.render();
  },
  'del-window'(d) {
    const [form, key] = d.form.split(':');
    const draft = form === 'counter' ? this.draft.counter[key] : this.draft[form];
    draft?.windows.splice(Number(d.i), 1);
    this.render();
  },
  roles(d) { this.ui.roleFor = this.ui.roleFor === d.id ? null : d.id; this.render(); },
  'set-role'(d) { return this.act('setRole', { crewId: this.crewId, playerId: d.id, role: d.role, on: d.on === '1' }, { ok: 'Roles updated.' }); },
  'make-captain'(d) {
    this.ctx.confirm({ title: 'Hand over the Captain role', html: 'They become Captain and you stay in the crew with your other roles. Spends waiting for the Captain need the new Captain\'s signature.', ok: 'HAND OVER',
      onOk: () => this.act('setRole', { crewId: this.crewId, playerId: d.id, role: 'captain', on: true }, { ok: 'The crew has a new Captain.' }) });
  },
  remove(d) { return this.ctx.confirm({ title: 'Remove member', html: 'Remove this player from the crew? They keep everything they earned.', ok: 'REMOVE', onOk: () => this.act('remove', { crewId: this.crewId, playerId: d.id }, { ok: 'Member removed.' }) }); },
  follow(d) { return this.act('follow', { playerId: d.id }, { ok: 'Follow sent. Once they accept you can see their profile.' }); },
  'decide-request'(d) { return this.act('decideRequest', { crewId: this.crewId, playerId: d.id, accept: d.accept === '1' }, { ok: d.accept === '1' ? 'Welcome aboard.' : 'Request declined.' }); },
  'invite-code'() { return this.act('invite', { crewId: this.crewId, code: val(this.root, '#rc-code') }, { ok: 'Invitation sent.', wait: true }); },
  'invite-player'(d) { return this.act('invite', { crewId: this.crewId, playerId: d.id }, { ok: 'Invitation sent.', wait: true }); },
  async 'find-agents'() {
    const r = await this.ctx.client.call('agents', { near: this.data.crew.level });
    this.ui.agents = r.ok ? r.players : [];
    if (!this.ui.agents.length) this.ctx.toast('Nobody is looking for a crew right now.');
    this.render();
  },
  async 'more-rivals'() { await this.loadRivals(); },
  // lineups
  slot(d) { this.ui.slotPick = { eventId: d.id, line: Number(d.line), slot: Number(d.slot) }; this.render(); },
  'slot-set'(d) {
    const p = this.ui.slotPick;
    if (!p) return;
    const lines = this.ui.lineups[d.id];
    for (const l of lines) { const i = l.indexOf(d.player); if (i >= 0 && d.player) l.splice(i, 1); }
    const line = lines[p.line];
    if (d.player) line[p.slot] = d.player; else line.splice(p.slot, 1);
    lines[p.line] = line.filter(Boolean);
    this.ui.slotPick = null;
    this.render();
  },
  'lineup-auto'(d) {
    const e = this.data.events.find((x) => x.id === d.id);
    const skip = e?.sitOut ? [this.meId()] : [];
    this.ui.lineups[d.id] = fillLineup(this.data.crew.members, e.lines, { skip });
    this.render();
  },
  'lineup-save'(d) { return this.act('setLineup', { eventId: d.id, lines: this.ui.lineups[d.id] }, { ok: 'Lineup saved.' }); },
  availability(d) { return this.act('setAvailability', { eventId: d.id, available: d.on === '1' }, { ok: d.on === '1' ? 'You are in.' : 'You sit this one out.' }); },
  // proposals and answers
  'send-battle'() {
    const d = this.draft.battle;
    return this.act('createEvent', { crewId: this.crewId, kind: 'battle', invite: [d.rival], size: d.size, length: d.length, windows: d.windows }, { ok: 'Challenge sent.', wait: true })
      .then((r) => { if (r?.ok) Object.assign(this.draft.battle, { rival: null, windows: [] }); });
  },
  'tour-pick'(d) { const t = this.draft.tour; t.crews = t.crews.includes(d.id) ? t.crews.filter((x) => x !== d.id) : [...t.crews, d.id].slice(0, LIMITS.tournamentCrews[1] - 1); this.render(); },
  'send-tour'() {
    const d = this.draft.tour;
    return this.act('createEvent', { crewId: this.crewId, kind: 'tournament', invite: d.crews, size: d.size, length: d.length, entry: d.entry, windows: d.windows }, { ok: d.entry ? 'Invitations sent. Our entry is waiting in the Treasury for signatures.' : 'Invitations sent.', wait: true })
      .then((r) => { if (r?.ok) Object.assign(this.draft.tour, { crews: [], windows: [] }); });
  },
  'duel-pick'(d) {
    const x = this.draft.duel;
    if (d.role === 'partner') x.partner = x.partner === d.player ? null : d.player;
    else if (x.kind === 'singles') x.opp = x.opp === d.player ? null : d.player;
    else if (x.opp === d.player) x.opp = null;
    else if (x.opp2 === d.player) x.opp2 = null;
    else if (!x.opp) x.opp = d.player;
    else x.opp2 = d.player;
    this.render();
  },
  'send-duel'() {
    const x = this.draft.duel;
    const opponents = x.kind === 'doubles' ? [x.opp, x.opp2] : [x.opp];
    return this.act('createEvent', { crewId: this.crewId, kind: 'duel', opponents, partner: x.kind === 'doubles' ? x.partner : null, windows: x.windows }, { ok: 'Challenge sent.', wait: true })
      .then((r) => { if (r?.ok) Object.assign(this.draft.duel, { opp: null, opp2: null, partner: null, windows: [] }); });
  },
  'send-practice'() {
    const x = this.draft.practice;
    return this.act('createEvent', { crewId: this.crewId, kind: 'practice', length: x.length, windows: x.windows }, { ok: 'Practice called. Crew-mates sign up for the window.', wait: true })
      .then((r) => { if (r?.ok) this.draft.practice.windows = []; });
  },
  respond(d) { return this.act('respondEvent', { eventId: d.id, accept: d.accept === '1' }, { ok: d.accept === '1' ? 'Answered.' : 'Declined.', wait: d.accept === '1' }); },
  'respond-counter'(d) { return this.act('respondEvent', { eventId: d.id, accept: true, windows: this.draft.counter[d.id]?.windows || [] }, { ok: 'Your times are sent.', wait: true }); },
  repropose(d) { return this.act('reproposeEvent', { eventId: d.id, windows: this.draft.counter[d.id]?.windows || [] }, { ok: 'New windows proposed.', wait: true }); },
  'cancel-event'(d) { return this.ctx.confirm({ title: 'Cancel', html: 'Cancel this for everyone? Paid entries go back to the treasuries.', ok: 'CANCEL IT', onOk: () => this.act('cancelEvent', { eventId: d.id }, { ok: 'Cancelled.' }) }); },
  // playing
  async 'play-line'(d) {
    const r = await this.ctx.client.matchSpec(d.id, { fixtureId: d.fx, line: Number(d.line) });
    if (!r.ok) { this.ctx.toast(esc(r.message || 'That line cannot be played now.'), 3200); this.reload(); return; }
    await this.playSpec(r.spec);
  },
  async 'practice-play'(d) {
    const r = await this.ctx.client.matchSpec(d.id, { opponents: [d.opp] });
    if (!r.ok) { this.ctx.toast(esc(r.message || 'That practice cannot start now.'), 3200); return; }
    await this.playSpec(r.spec);
  },
  'practice-pick'(d) {
    const p = this.ui.practicePick[d.id] ||= { partner: null, opp: [] };
    if (d.role === 'partner') { p.partner = p.partner === d.player ? null : d.player; p.opp = p.opp.filter((x) => x !== p.partner); }
    else p.opp = p.opp.includes(d.player) ? p.opp.filter((x) => x !== d.player) : [...p.opp, d.player].slice(-2);
    this.render();
  },
  async 'practice-doubles'(d) {
    const p = this.ui.practicePick[d.id];
    const r = await this.ctx.client.matchSpec(d.id, { opponents: p.opp, partner: p.partner });
    if (!r.ok) { this.ctx.toast(esc(r.message || 'That practice cannot start now.'), 3200); return; }
    await this.playSpec(r.spec);
  },
  // treasury
  async deposit() {
    const n = this.draft.deposit;
    if (!this.ctx.coins(-n)) { this.ctx.toast('You do not have that many Coins.'); return; }
    const r = await this.act('deposit', { crewId: this.crewId, amount: n }, { ok: `${fmt(n)} Coins added to the treasury.` });
    if (!r?.ok) this.ctx.coins(n); // refund: the crew said no
  },
  raise(d) {
    const args = { crewId: this.crewId, kind: d.kind };
    if (d.kind === 'banner') Object.assign(args, this.draft.banner);
    if (d.kind === 'gear') args.itemId = d.item;
    if (d.kind === 'bonus') Object.assign(args, { to: this.draft.bonus.to, each: this.draft.bonus.each });
    return this.act('raiseSpend', args, { ok: (r) => (r.signedAs ? `Raised and signed as ${r.signedAs === 'captain' ? 'Captain' : 'Treasurer'}. It needs the ${r.signedAs === 'captain' ? 'Treasurer' : 'Captain'} too.` : 'Raised.'), wait: true })
      .then((r) => { if (r?.ok && d.kind === 'bonus') this.draft.bonus.to = []; if (r?.ok && d.kind === 'banner') this.draft.banner = null; });
  },
  'bonus-pick'(d) { const b = this.draft.bonus; b.to = b.to.includes(d.id) ? b.to.filter((x) => x !== d.id) : [...b.to, d.id]; this.render(); },
  'sign-spend'(d) { return this.act('signSpend', { crewId: this.crewId, id: d.id }, { ok: (r) => (r.approved ? 'Signed and paid.' : 'Signed. It needs the second signature.'), wait: true }); },
  'decline-spend'(d) { return this.act('declineSpend', { crewId: this.crewId, id: d.id }, { ok: 'Declined.' }); },
  'withdraw-spend'(d) { return this.act('withdrawSpend', { crewId: this.crewId, id: d.id }, { ok: 'Withdrawn.' }); },
  lend(d) { const l = this.draft.loan[d.id]; this.act('loanGear', { crewId: this.crewId, itemId: d.id, to: l.to, days: l.days }, { ok: `Lent for ${l.days} days.` }); },
  recall(d) { return this.act('recallGear', { crewId: this.crewId, itemId: d.id }, { ok: 'Back in the locker.' }); },
  return(d) { return this.act('returnGear', { itemId: d.id }, { ok: 'Returned.' }); },
  // settings
  'save-policy'() { const s = this.draft.settings; this.act('setPolicy', { crewId: this.crewId, policy: s.policy, minLevel: s.minLevel }, { ok: 'Joining rules saved.' }); },
  'save-size'() { return this.act('setSize', { crewId: this.crewId, size: this.draft.settings.size }, { ok: 'Crew size saved.' }); },
  async 'buy-slot'() {
    if (this.busy) return;
    this.busy = true;
    let r;
    try { r = await this.ctx.client.buySlot(); } finally { this.busy = false; }
    if (!r.ok) { this.ctx.toast(esc(r.message || 'That did not work.'), 3200); return; }
    this.ctx.commit?.();
    this.ctx.toast(`One more slot: the crew holds ${r.capacity}.`);
    await this.reload();
  },
  'save-focus'() { return this.act('setFocus', { crewId: this.crewId, focus: this.draft.settings.focus || null }, { ok: 'Scouting focus saved.' }); },
  async scout(d) {
    const r = await this.ctx.client.call('scout', { crewId: this.crewId, targetId: d.id });
    if (!r.ok) { this.ctx.toast(esc(r.message), 3200); return; }
    this.ui.scout = r.report;
    this.render();
  },
  'wear-kit'() { const k = this.ctx.profile().crew; k.wearKit = !k.wearKit; this.ctx.commit?.(); this.ctx.dress?.(); this.render(); },
  leave() {
    this.ctx.confirm({ title: 'Leave the crew', html: 'You keep your own earnings. The treasury stays with the crew.', ok: 'LEAVE',
      onOk: async () => { const r = await this.act('leave', {}, { ok: (x) => (x.disbanded ? 'The crew is closed.' : 'You left the crew.') }); if (r?.ok) { this.tab = 'home'; this.dir.list = null; this.draft = freshDrafts(); await this.reload(); } } });
  },
};

// ---------------------------------------------------------------- friends (follow, profile cards, invites)
export class FriendsScreen extends Screen {
  constructor(ctx, root = null) {
    super(ctx);
    this.rootRef = root ?? ctx.friendsRoot ?? 'friends-root';
    this.data = null;
    this.open_ = {}; // expanded profile cards
    this.busy = false;
    this.on(FRIEND_HANDLERS);
  }
  async open() {
    const root = resolveRoot(this.rootRef);
    if (!root) return;
    this.mount(root);
    if (!this.data) this.paint('<p class="k-empty">Loading…</p>');
    await this.reload();
  }
  async reload() {
    const r = await this.ctx.client.refresh();
    if (!r.ok) { this.paint(`<div class="crew-ui">${note(esc(r.message || 'Could not load.'), 'bad')}${btn('TRY AGAIN', 'reload', { kind: 'info' })}</div>`); return r; }
    this.data = r;
    this.render();
    return r;
  }
  rankName(level) { return this.ctx.client.rankName ? this.ctx.client.rankName(level) : ''; }
  async call(op, args, okMsg) {
    if (this.busy) return { ok: false };
    this.busy = true;
    try {
      const r = await this.ctx.client.call(op, args);
      if (!r.ok) { this.ctx.toast(esc(r.message || 'That did not work.'), 3200); return r; }
      if (okMsg) this.ctx.toast(okMsg);
      return r;
    } finally { this.busy = false; }
  }
  render() {
    const { follow: f, code, card: mine, inbox = [], suggestions = [] } = this.data;
    const rank = (l) => this.rankName(l);
    const row = (p, actions, extra = '') => `<div class="crew-member"><div class="crew-grow"><b>${esc(p.name)}</b> <small>${esc(p.code)}${extra}</small></div><div class="crew-actions">${actions}</div></div>`;
    const inv = inbox.map((x) => card({ title: `${esc(x.fromName)} invited you to ${x.kind === 'friendly' ? 'a friendly' : x.kind === 'partner' ? 'play as doubles partners' : 'your crew match'}`, sub: `Room ${esc(x.code)} · open for ${timeLeft(x.until - Date.now())}`,
      actions: btn('JOIN', 'join-room', { kind: 'primary', data: { id: x.id } }) + btn('DISMISS', 'dismiss', { kind: 'ghost', data: { id: x.id } }), cls: 'hot' })).join('');
    const incoming = f.incoming.map((p) => row(p, btn('ACCEPT', 'accept', { kind: 'primary', data: { id: p.id } }) + btn('FOLLOW BACK', 'follow-back', { kind: 'info', data: { id: p.id }, title: 'Accept and follow them too' }) + btn('DECLINE', 'decline', { kind: 'ghost', data: { id: p.id } }), ' wants to follow you')).join('');
    const following = f.following.map((p) => {
      const c = p.card;
      const acts = btn(this.open_[p.id] ? 'HIDE' : 'PROFILE', 'profile', { kind: 'ghost', data: { id: p.id } }) + btn('FRIENDLY', 'friendly', { kind: 'primary', data: { id: p.id } }) + btn('DOUBLES PARTNER', 'partner', { kind: 'info', data: { id: p.id } }) + btn('UNFOLLOW', 'unfollow', { kind: 'ghost', data: { id: p.id } });
      if (this.open_[p.id]) return profileCardHtml(c, { rankName: rank, actions: acts });
      return `<div class="crew-member">${levelChip(c.top.level)}${avatar(c.look)}<div class="crew-grow"><b>${esc(c.name)}</b> <small>${esc(rank(c.top.level))} · ${c.crew ? esc(c.crew.tag) : 'no crew'}</small></div><div class="crew-actions">${acts}</div></div>`;
    }).join('') || empty('Follow players to see their profile once they accept. Then invite them to a friendly or as your doubles partner.');
    const sent = f.sent.map((p) => row(p, `<small class="crew-dim">WAITING</small>${btn('CANCEL', 'unfollow', { kind: 'ghost', data: { id: p.id } })}`)).join('');
    const followers = f.followers.map((p) => row(p, p.followBack ? btn('FOLLOW BACK', 'follow-back', { kind: 'info', data: { id: p.id } }) : '<small class="crew-dim">YOU FOLLOW EACH OTHER</small>')).join('');
    const sugg = suggestions.map((p) => row(p, btn('FOLLOW', 'follow-id', { kind: 'ghost', data: { id: p.id } }), p.reason === 'crew' ? ' · in your crew' : ' · played you recently')).join('');
    this.paint(`<div class="crew-ui">
      ${profileCardHtml(mine, { rankName: rank, actions: `${pill(`Your friend code <b>${esc(code)}</b>`)}${btn('COPY', 'copy', { kind: 'ghost' })}` })}
      ${inv ? `<p class="crew-section">Invites</p><div class="crew-grid">${inv}</div>` : ''}
      ${incoming ? `<p class="crew-section">Follow requests</p>${incoming}` : ''}
      <p class="crew-section">Add a player</p><div class="crew-form"><div class="crew-row2"><label class="crew-grow">Friend code<input id="fr-code" maxlength="12" placeholder="P-XXXXXX"></label>${btn('SEND A FOLLOW', 'send', { kind: 'info' })}</div></div>
      <p class="crew-section">Following</p>${following}
      ${sent ? `<p class="crew-section">Waiting for an answer</p>${sent}` : ''}
      ${followers ? `<p class="crew-section">Following you</p>${followers}` : ''}
      ${sugg ? `<p class="crew-section">People you know</p>${sugg}` : ''}</div>`);
  }
  async invite(id, kind) {
    const friend = this.data.follow.following.find((x) => x.id === id)?.card;
    if (!friend) return;
    if (!friend.cpu) {
      // a real friend: open a private room and send them its code
      if (typeof this.ctx.host !== 'function') { this.ctx.toast('Online play is not available right now.'); return; }
      const format = kind === 'partner' ? 'team' : 'singles';
      const room = await this.ctx.host({ format, bestOf: 1, friendly: true, with: { id, name: friend.name } });
      if (!room?.code) return;
      const r = await this.call('sendInvite', { playerId: id, kind, code: room.code, format }, `Invite sent to ${esc(friend.name)}. The room stays open for 10 minutes.`);
      return r;
    }
    const r = await this.ctx.client.friendSpec(id, kind);
    if (!r.ok) { this.ctx.toast(esc(r.message), 3200); return; }
    if (typeof this.ctx.play !== 'function') { this.ctx.toast('Matches cannot start from this screen right now.'); return; }
    const result = await this.ctx.play(r.spec);
    if (result) await this.matchFinished(r.spec, result);
  }
  async matchFinished(spec, result) {
    const rep = await this.ctx.client.finishMatch(spec, result);
    if (this.ctx.showReport) this.ctx.showReport(rep); else this.ctx.toast(`${rep.won ? 'Won' : 'Lost'} the friendly${rep.summary ? ` · ${esc(rep.summary)}` : ''}`, 3600);
    this.ctx.commit?.();
    await this.reload();
    return rep;
  }
}

const FRIEND_HANDLERS = {
  reload() { return this.reload(); },
  async copy() {
    try { await navigator.clipboard.writeText(this.data.code); this.ctx.toast('Friend code copied.'); } catch { this.ctx.toast(`Your code is ${esc(this.data.code)}`); }
  },
  async send() { const r = await this.call('follow', { code: val(this.root, '#fr-code') }, 'Follow sent. Once they accept you can see their profile.'); if (r.ok) await this.reload(); },
  async 'follow-id'(d) { const r = await this.call('follow', { playerId: d.id }, 'Follow sent.'); if (r.ok) await this.reload(); },
  async accept(d) {
    const r = await this.call('respondFollow', { playerId: d.id, accept: true });
    if (r.ok && r.offerBack) {
      this.ctx.confirm({ title: 'Follow back?', html: 'You accepted their follow. Follow them back to see their profile and invite them to play?', ok: 'FOLLOW BACK', cancel: 'NOT NOW',
        onOk: async () => { await this.call('follow', { playerId: d.id }, 'Follow sent.'); await this.reload(); } });
    }
    await this.reload();
  },
  async 'follow-back'(d) { const r = await this.call('followBack', { playerId: d.id }, 'You follow each other once they accept.'); if (r.ok) await this.reload(); },
  async decline(d) { await this.call('respondFollow', { playerId: d.id, accept: false }); await this.reload(); },
  async unfollow(d) { await this.call('unfollow', { playerId: d.id }); delete this.open_[d.id]; await this.reload(); },
  profile(d) { this.open_[d.id] = !this.open_[d.id]; this.render(); },
  friendly(d) { return this.invite(d.id, 'friendly'); },
  partner(d) { return this.invite(d.id, 'partner'); },
  async 'join-room'(d) {
    const inv = (this.data.inbox || []).find((x) => x.id === d.id);
    if (!inv) return;
    if (typeof this.ctx.joinRoom !== 'function') { this.ctx.toast('Online play is not available right now.'); return; }
    await this.ctx.client.call('dismissInvite', { id: inv.id });
    let spec = null;
    if (inv.kind === 'line' && inv.eventId) { const s = await this.ctx.client.matchSpec(inv.eventId); if (s.ok) spec = { ...s.spec, room: { code: inv.code, host: false } }; }
    const result = await this.ctx.joinRoom(inv.code, { ...inv, spec });
    if (result && spec) await this.matchFinished(spec, result);
    else await this.reload();
  },
  async dismiss(d) { await this.ctx.client.call('dismissInvite', { id: d.id }); await this.reload(); },
};

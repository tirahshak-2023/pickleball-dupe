// Crew and Friends screens. Pure DOM on top of CrewClient; main.js wires it
// to the menu. Every button calls one crew operation and redraws from the
// server's answer, so what is shown is always what the rules allow.
import { ROLES, ROLE_NAMES, ROLE_BLURB, POLICIES, EMBLEMS, SCOUT_FOCUS, EVENT_KINDS, LIMITS } from './crew-service.js';
import { BY_ID, PRICE, RARITY, CATALOG } from './gear.js';
import { STYLES } from './career.js';
import { KIT_COLORS, SKIN_TONES } from './looks.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n).toLocaleString('en-US');
const COIN = '<span class="coin-ico" aria-hidden="true"></span>';

// ---------------------------------------------------------------- crest
const GLYPH = {
  bolt: 'M13 2 5 14h6l-2 8 10-13h-6z',
  paddle: 'M12 3a6 6 0 0 0-4 10.5L7 21h3l1-6h2l1 6h3l-1-7.5A6 6 0 0 0 12 3z',
  oak: 'M12 2c-3 0-5 2-5 4.5C5 7 4 8.5 4 10.5 4 13 6 14.5 8 14.5c.6 1 1.6 1.6 3 1.7V22h2v-5.8c1.4-.1 2.4-.7 3-1.7 2 0 4-1.500 4-4 0-2-1-3.500-3-4C17 4 15 2 12 2z',
  wave: 'M2 15c2.500 0 2.500-3 5-3s2.500 3 5 3 2.500-3 5-3 2.500 3 5 3v3c-2.500 0-2.500-3-5-3s-2.500 3-5 3-2.500-3-5-3-2.500 3-5 3zM2 8c2.500 0 2.500-3 5-3s2.500 3 5 3 2.500-3 5-3 2.500 3 5 3v3c-2.500 0-2.500-3-5-3s-2.500 3-5 3-2.500-3-5-3-2.500 3-5 3z',
  peak: 'M2 20 9 6l4 7 3-4 6 11z',
  star: 'm12 2 3 7 7.500.6-5.700 5 1.800 7.400L12 18l-6.600 4 1.800-7.400-5.700-5L9 9z',
  flame: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-3 1-6 1-9z',
  anchor: 'M11 2h2v3.100a3 3 0 1 1-2 0zM12 3.500a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM11 8h2v11a7 7 0 0 0 6-6l-2 .5 3-4 3 4-2-.5a9 9 0 0 1-8 8.500zM2 13l3-4 3 4-2-.5a7 7 0 0 0 5 6V21a9 9 0 0 1-7-7.500z',
};
export function crest(c, size = 44) {
  const g = GLYPH[c.emblem] || GLYPH.bolt;
  return `<svg class="crest" width="${size}" height="${size * 1.12}" viewBox="0 0 40 45" aria-hidden="true"><path d="M20 1 38 7v17c0 10-8 17-18 20C10 41 2 34 2 24V7z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="3"/><g transform="translate(8 9) scale(1)" fill="${c.secondary}"><path d="${g}"/></g></svg>`;
}

// ---------------------------------------------------------------- time windows
import { dayKey as todayKey } from './gear.js';
const DAY = 86_400_000, HOUR = 3_600_000;
export function fmtWindow(w) {
  const a = new Date(w.start), b = new Date(w.end);
  const day = a.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const t = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameDay = a.toDateString() === b.toDateString();
  return `${day}, ${t(a)} to ${sameDay ? '' : b.toLocaleDateString([], { weekday: 'short' }) + ' '}${t(b)}`;
}
function dayOptions() {
  const out = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.now() + i * DAY);
    out.push(`<option value="${i}">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}</option>`);
  }
  return out.join('');
}
const hourOptions = (sel) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
const lenOptions = (sel) => [1, 2, 3, 4, 6, 8].map((n) => `<option value="${n}" ${n === sel ? 'selected' : ''}>${n} hour${n > 1 ? 's' : ''}</option>`).join('');
function windowFromPicker(root) {
  const day = Number(root.querySelector('[data-w=day]').value), hour = Number(root.querySelector('[data-w=hour]').value), len = Number(root.querySelector('[data-w=len]').value);
  const d = new Date(); d.setHours(hour, 0, 0, 0);
  const start = d.getTime() + day * DAY;
  return { start, end: start + len * HOUR };
}

// ---------------------------------------------------------------- screen
// ctx: { client, profile(), commit(), toast(html), coins(delta) -> bool }
export class CrewScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.tab = 'roster';
    this.data = null;
    this.draft = { windows: [], kind: 'battle', picks: [] };
    this.dir = { query: '', policy: '', list: null };
    this.busy = false;
  }
  get root() { return $('crew-root'); }

  async open() {
    this.root.innerHTML = '<p class="hint">Loading your crew…</p>';
    await this.reload();
  }

  async reload() {
    const r = await this.ctx.client.refresh();
    if (!r.ok) { this.root.innerHTML = `<p class="hint">${esc(r.message || 'Could not load crews.')}</p>`; return; }
    this.data = r;
    if (r.claimed) { this.ctx.coins(0); this.ctx.toast(`Your crew paid you ${COIN}${fmt(r.claimed)}.`); this.ctx.commit(); }
    if (!r.crew) { const d = await this.ctx.client.call('directory', { query: this.dir.query, policy: this.dir.policy || undefined }); this.dir.list = d.crews || []; }
    this.draw();
  }

  async act(op, args, { ok: okMsg, then } = {}) {
    if (this.busy) return null;
    this.busy = true;
    try {
      const r = await this.ctx.client.call(op, args);
      if (!r.ok) { this.ctx.toast(esc(r.message || 'That did not work.'), 3200); return r; }
      if (okMsg) this.ctx.toast(okMsg);
      if (then) then(r);
      this.busy = false;
      await this.reload();
      return r;
    } finally { this.busy = false; }
  }

  draw() {
    const r = this.data;
    const mode = this.ctx.client.mode;
    const banner = mode === 'local' ? '<div class="crew-note">Offline mode: crews live on this device, and computer-run crews fill the directory. Play from the game server to share crews with other players.</div>' : '';
    this.root.innerHTML = banner + (r.crew ? this.crewHtml() : this.noCrewHtml());
    this.bind();
  }

  // ------------------------------------------------ no crew
  noCrewHtml() {
    const r = this.data, list = this.dir.list || [];
    const invites = (r.invites || []).map((c) => `
      <div class="crew-row invite">${crest(c, 28)}<div><b>${esc(c.name)}</b> <small>${esc(c.tag)} invited you</small></div>
      <span class="grow"></span><button class="ghost" data-act="accept-invite" data-id="${c.id}">JOIN</button><button class="ghost" data-act="decline-invite" data-id="${c.id}">DECLINE</button></div>`).join('');
    const rows = list.map((c) => `
      <div class="crew-row">${crest(c, 28)}<div><b>${esc(c.name)}</b> <small>${esc(c.tag)} · ${POLICIES[c.policy]} · ${c.members}/${c.capacity}${c.minLevel > 1 ? ` · Lv ${c.minLevel}+` : ''}</small>
      <small class="sub">Captain ${esc(c.captain)} · ${c.cups} cup${c.cups === 1 ? '' : 's'}</small></div><span class="grow"></span>
      ${c.policy === 'invite' ? '<small class="dim">INVITE ONLY</small>' : (r.requested || []).includes(c.id) ? `<button class="ghost" data-act="cancel-req" data-id="${c.id}">REQUESTED · CANCEL</button>` : `<button class="ghost" data-act="join" data-id="${c.id}">${c.policy === 'open' ? 'JOIN' : 'REQUEST'}</button>`}</div>`).join('') || '<p class="hint">No crews match. Found your own below.</p>';
    return `
      ${invites ? `<div class="menu-section-label">Invitations</div>${invites}` : ''}
      <div class="menu-section-label">Find a crew</div>
      <div class="crew-search"><input id="crew-q" placeholder="NAME OR TAG" maxlength="20" value="${esc(this.dir.query)}">
        <select id="crew-pol"><option value="">All</option>${Object.entries(POLICIES).map(([k, v]) => `<option value="${k}" ${this.dir.policy === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <button class="ghost" data-act="search">SEARCH</button></div>
      <div class="crew-list">${rows}</div>
      <div class="menu-section-label">Start a crew</div>
      <div class="crew-form">
        <label>Name<input id="cf-name" maxlength="18" placeholder="E.G. OAK HOLLOW ACES"></label>
        <label>Tag<input id="cf-tag" maxlength="5" placeholder="OHA"></label>
        <label>Joining<select id="cf-pol">${Object.entries(POLICIES).map(([k, v]) => `<option value="${k}" ${k === 'request' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="cf-emb">${EMBLEMS.map((e, i) => `<button class="emb ${i === 0 ? 'active' : ''}" data-act="pick-emb" data-id="${e}" title="${e}">${crest({ emblem: e, primary: '#2a4a3c', secondary: '#dce86a' }, 26)}</button>`).join('')}</div>
        <button class="menu-primary inline" data-act="create">FOUND THE CREW</button>
      </div>
      <p class="hint small">You start as Captain, Coach and Treasurer. Hand those roles to teammates as your crew grows. Crew size is 15 to 20 players.</p>`;
  }

  // ------------------------------------------------ in a crew
  crewHtml() {
    const { crew: c, me, events } = this.data;
    const tabs = [['roster', 'ROSTER'], ['treasury', 'TREASURY'], ['schedule', 'SCHEDULE'], ['gear', 'GEAR LOANS']];
    const pend = c.pending.length + (me.can.recruit ? c.requests.length : 0);
    const body = { roster: () => this.rosterHtml(), treasury: () => this.treasuryHtml(), schedule: () => this.scheduleHtml(events), gear: () => this.gearHtml() }[this.tab]();
    return `
      <div class="crew-head" style="--c1:${c.primary};--c2:${c.secondary}">
        ${crest(c, 56)}
        <div class="ch-main"><h3>${esc(c.name)} <small>${esc(c.tag)}</small></h3>
          <div class="ch-sub">${POLICIES[c.policy]} · ${c.members.length}/${c.capacity} players · ${c.cups} cup${c.cups === 1 ? '' : 's'} · ${c.wins}W ${c.losses}L</div>
          <div class="ch-roles">${me.roles.map((x) => `<span class="role ${x}">${ROLE_NAMES[x]}</span>`).join('')}</div></div>
        <div class="ch-treasury"><small>TREASURY</small><b>${COIN}${fmt(c.treasury)}</b>${c.training ? '<small class="up">TRAINING WEEK ON · +20% XP</small>' : ''}</div>
      </div>
      <div class="crew-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" class="${this.tab === k ? 'active' : ''}" data-act="tab" data-id="${k}">${n}${k === 'roster' && pend ? ` <i>${pend}</i>` : ''}</button>`).join('')}</div>
      <div class="crew-body">${body}</div>`;
  }

  rosterHtml() {
    const { crew: c, me } = this.data;
    const mine = this.ctx.client.identity().id;
    const roleChips = (m) => m.roles.map((x) => `<span class="role ${x}" title="${esc(ROLE_BLURB[x])}">${ROLE_NAMES[x]}</span>`).join('');
    const rows = c.members.map((m) => {
      const isMe = m.id === mine;
      const tools = [];
      if (me.can.assignRoles) {
        tools.push(`<select data-act="role" data-id="${m.id}" aria-label="Roles for ${esc(m.name)}"><option value="">Roles…</option>${ROLES.filter((r) => r !== 'member').map((r) => `<option value="${r}:${m.roles.includes(r) ? 'off' : 'on'}">${m.roles.includes(r) ? 'Remove ' : 'Make '}${ROLE_NAMES[r]}</option>`).join('')}</select>`);
      }
      const canRemove = me.can.remove && !isMe && !m.roles.includes('captain') && (!m.roles.includes('vice') || me.roles.includes('captain'));
      if (canRemove) tools.push(`<button class="ghost danger" data-act="remove" data-id="${m.id}">REMOVE</button>`);
      if (!isMe) tools.push(`<button class="ghost" data-act="follow" data-id="${m.id}" title="Send a follow">FOLLOW</button>`);
      return `<div class="crew-row"><span class="lvl">${m.level}</span><div><b>${esc(m.name)}${isMe ? ' <small>(you)</small>' : ''}</b><div class="roles">${roleChips(m)}</div></div><span class="grow"></span>${tools.join('')}</div>`;
    }).join('');
    const reqs = me.can.recruit ? c.requests.map((m) => `<div class="crew-row"><span class="lvl">${m.level}</span><div><b>${esc(m.name)}</b> <small>wants to join</small></div><span class="grow"></span>
      <button class="ghost" data-act="accept-req" data-id="${m.id}">ACCEPT</button><button class="ghost" data-act="decline-req" data-id="${m.id}">DECLINE</button></div>`).join('') : '';
    const recruit = me.can.recruit ? `
      <div class="menu-section-label">Recruit</div>
      <div class="crew-search"><select id="rc-pol" aria-label="Joining">${Object.entries(POLICIES).map(([k, v]) => `<option value="${k}" ${c.policy === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <input id="rc-lvl" type="number" min="1" max="50" value="${c.minLevel}" aria-label="Minimum level"><button class="ghost" data-act="policy">SAVE</button>
        <input id="rc-code" placeholder="FRIEND CODE" maxlength="12"><button class="ghost" data-act="invite">INVITE</button></div>
      ${c.invites.length ? `<p class="hint small">Invited: ${c.invites.map((m) => esc(m.name)).join(', ')}</p>` : ''}` : '';
    const focus = `<div class="menu-section-label">Scouting focus</div>
      <div class="crew-focus"><span>${c.focus ? `Preparing for <b>${esc(STYLES[c.focus]?.name || c.focus)}</b> players` : 'No focus set'}</span>${me.can.scoutingFocus ? `<select data-act="focus"><option value="">Choose…</option>${SCOUT_FOCUS.map((f) => `<option value="${f}">${esc(STYLES[f]?.name || f)}</option>`).join('')}<option value="none">Clear</option></select>` : '<small class="dim">The Analyst sets this</small>'}</div>`;
    const kit = this.ctx.profile().crew;
    const wear = `<label class="menu-toggle"><input type="checkbox" id="wear-kit" ${kit.wearKit ? 'checked' : ''}> Wear the crew kit in my matches (banner colours)</label>`;
    const prac = c.court > 0 ? `<div class="menu-section-label">Crew practice courts</div><div class="crew-focus"><span>Level ${c.court}. A practice match once a day gives <b>${LIMITS.courtXp * c.court} bonus XP</b>.</span><button class="ghost" data-act="practice" ${this.ctx.profile().crew.practiceDay === todayKey() ? 'disabled' : ''}>${this.ctx.profile().crew.practiceDay === todayKey() ? 'DONE TODAY' : 'PLAY PRACTICE'}</button></div>` : '';
    return `${reqs ? `<div class="menu-section-label">Requests</div>${reqs}` : ''}${prac}
      <div class="menu-section-label">Roster</div>${rows}${recruit}${focus}${wear}
      <div class="crew-foot"><button class="ghost danger" data-act="leave">LEAVE CREW</button><small class="dim">You keep everything you earned. The treasury stays with the crew.</small></div>`;
  }

  treasuryHtml() {
    const { crew: c, me } = this.data;
    const coins = this.ctx.profile().coins;
    const lock = (can, who) => (can ? '' : `<small class="dim">${who} only</small>`);
    const uses = `
      <div class="use"><div><b>Banner and kit colours</b><small>${COIN}${LIMITS.bannerPrice} per change. Seen by everyone and worn by members who choose the crew kit.</small></div>
        <div class="use-ctl">${me.can.editBanner ? `<input type="color" id="bn-p" value="${c.primary}" aria-label="Main colour"><input type="color" id="bn-s" value="${c.secondary}" aria-label="Trim colour">
        <select id="bn-e">${EMBLEMS.map((e) => `<option ${e === c.emblem ? 'selected' : ''}>${e}</option>`).join('')}</select><button class="ghost" data-act="banner">APPLY</button>` : lock(false, 'Captain')}</div></div>
      <div class="use"><div><b>Crew practice courts</b><small>Level ${c.court} of ${LIMITS.courtPrices.length}. A private practice match once a day gives bonus XP (${LIMITS.courtXp} per level). ${c.court < LIMITS.courtPrices.length ? `Next level ${COIN}${fmt(LIMITS.courtPrices[c.court])}.` : 'Fully built.'}</small></div>
        <div class="use-ctl">${me.can.practiceCourt ? `<button class="ghost" data-act="court" ${c.court >= LIMITS.courtPrices.length ? 'disabled' : ''}>BUILD</button>` : lock(false, 'Treasurer')}</div></div>
      <div class="use"><div><b>Training week</b><small>${COIN}${LIMITS.trainingWeekPrice}. Seven days of +20% XP for every member. Never power or accuracy.</small></div>
        <div class="use-ctl">${me.can.trainingWeek ? `<button class="ghost" data-act="training" ${c.training ? 'disabled' : ''}>${c.training ? 'RUNNING' : 'START'}</button>` : lock(false, 'Coach')}</div></div>
      <div class="use"><div><b>Extra player slot</b><small>${c.capacity < LIMITS.freeCap ? `Free up to ${LIMITS.freeCap}` : c.capacity >= LIMITS.maxCap ? 'At the maximum of 30' : `${COIN}${LIMITS.slotPrice} each, up to 30 players`}. Now ${c.capacity}.</small></div>
        <div class="use-ctl">${me.can.buySlot ? `<button class="ghost" data-act="slot" ${c.capacity >= LIMITS.maxCap ? 'disabled' : ''}>BUY</button>` : lock(false, 'Captain')}</div></div>`;
    const members = c.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    const allot = `
      <div class="menu-section-label">Allotments</div>
      <p class="hint small">The Treasurer raises an allotment and the Captain approves it. They must be two different people. Coins go to the member's own purse and stay theirs, even if they leave.</p>
      ${c.pending.map((a) => `<div class="crew-row"><div><b>${COIN}${fmt(a.amount)} to ${esc(a.toName)}</b> <small>raised by ${esc(a.byName)}</small></div><span class="grow"></span>
        ${me.can.approveAllotment ? `<button class="ghost" data-act="approve" data-id="${a.id}">APPROVE</button><button class="ghost" data-act="reject" data-id="${a.id}">REJECT</button>` : '<small class="dim">Waiting for the Captain</small>'}</div>`).join('')}
      ${me.can.raiseAllotment ? `<div class="crew-search"><select id="al-to">${members}</select><input id="al-n" type="number" min="1" placeholder="COINS"><button class="ghost" data-act="raise">RAISE</button></div>` : ''}`;
    const ledger = c.ledger.map((l) => `<tr><td>${new Date(l.t).toLocaleDateString([], { day: 'numeric', month: 'short' })}</td><td>${esc(l.kind)}</td><td>${esc(l.note || '')}</td><td class="${l.amount < 0 ? 'neg' : 'pos'}">${l.amount < 0 ? '' : '+'}${fmt(l.amount)}</td></tr>`).join('');
    return `
      <div class="menu-section-label">Add to the treasury</div>
      <div class="crew-search"><input id="dep-n" type="number" min="1" max="${coins}" placeholder="COINS (YOU HAVE ${fmt(coins)})"><button class="ghost" data-act="deposit">DEPOSIT</button></div>
      <p class="hint small">The treasury is in-game coins only. A deposit stays with the crew.</p>
      <div class="menu-section-label">What the treasury pays for</div>${uses}${allot}
      <div class="menu-section-label">Ledger</div><table class="stat-table ledger">${ledger || '<tr><td>Nothing yet.</td></tr>'}</table>`;
  }

  gearHtml() {
    const { crew: c, me } = this.data;
    const mine = this.ctx.client.identity().id;
    const members = c.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
    const rows = c.locker.map((g) => {
      const it = BY_ID[g.id];
      const holder = g.loanedTo ? c.members.find((m) => m.id === g.loanedTo)?.name || 'a member' : null;
      return `<div class="gear crew-gear" style="--rar:${RARITY[it.rarity].color}"><span class="rar">${RARITY[it.rarity].name.toUpperCase()} ${it.slot.toUpperCase()}</span>
        <div class="sw"><i class="${it.slot}" style="--c:${it.color}"></i></div><b>${esc(it.name)}</b>
        <div class="bl">${holder ? `On loan to ${esc(holder)} until ${new Date(g.until).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : 'In the crew locker'}</div>
        ${me.can.gearLoans ? (holder ? `<button class="ghost" data-act="recall" data-id="${g.id}">RECALL</button>` : `<div class="crew-search"><select data-loan-to="${g.id}">${members}</select><button class="ghost" data-act="loan" data-id="${g.id}">LOAN 7 DAYS</button></div>`)
          : g.loanedTo === mine ? `<button class="ghost" data-act="return" data-id="${g.id}">RETURN</button>` : ''}</div>`;
    }).join('') || '<p class="hint">The crew locker is empty.</p>';
    const buy = me.can.gearLoans ? `
      <div class="menu-section-label">Buy for the locker</div>
      <div class="crew-search"><select id="gl-item">${CATALOG.filter((g) => !c.locker.some((x) => x.id === g.id)).map((g) => `<option value="${g.id}">${esc(g.name)} (${RARITY[g.rarity].name}) · ${fmt(PRICE[g.rarity])}</option>`).join('')}</select><button class="ghost" data-act="buy-gear">BUY WITH TREASURY</button></div>` : '<p class="hint small">The Treasurer stocks the locker and lends gear. Borrowed gear shows in your Locker while the loan lasts. Gear manages fatigue only, as ever.</p>';
    return `<div class="crew-gear-grid">${rows}</div>${buy}`;
  }

  scheduleHtml(events) {
    const { crew: c, me } = this.data;
    const mine = this.ctx.client.identity().id;
    const evs = events.filter((e) => e.status !== 'cancelled').map((e) => this.eventHtml(e)).join('') || '<p class="hint">No matches scheduled. Battles, tournaments and doubles sessions are agreed as time windows, never an exact time.</p>';
    const create = me.can.schedule ? `
      <div class="menu-section-label">Propose a match</div>
      <div class="crew-form wide">
        <label>Type<select id="ev-kind">${Object.entries(EVENT_KINDS).map(([k, v]) => `<option value="${k}" ${this.draft.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="ev-guests" id="ev-guests" ${this.draft.kind === 'doubles' ? 'hidden' : ''}><small>Invite ${this.draft.kind === 'tournament' ? 'two or more crews' : 'one crew'}</small>
          <div class="crew-search"><input id="ev-q" placeholder="SEARCH CREWS" maxlength="20"><button class="ghost" data-act="ev-search">FIND</button></div>
          <div id="ev-results" class="ev-results">${(this.draft.results || []).filter((x) => x.id !== c.id).map((x) => `<label><input type="checkbox" data-pick="${x.id}" ${this.draft.picks.includes(x.id) ? 'checked' : ''}> ${esc(x.name)} <small>${esc(x.tag)}</small></label>`).join('')}</div></div>
        <div class="win-pick"><small>Offer time windows (each at least an hour; the other side picks what suits them)</small>
          <div class="crew-search" id="wp"><select data-w="day">${dayOptions()}</select><select data-w="hour">${hourOptions(18)}</select><select data-w="len">${lenOptions(3)}</select><button class="ghost" data-act="add-window">ADD WINDOW</button></div>
          <div class="chips">${this.draft.windows.map((w, i) => `<span class="chip">${esc(fmtWindow(w))}<button data-act="del-window" data-id="${i}" aria-label="Remove window">×</button></span>`).join('') || '<small class="dim">None yet</small>'}</div></div>
        <button class="menu-primary inline" data-act="create-event">SEND PROPOSAL</button></div>` : '<p class="hint small">The Coach sets the match windows and picks the lineup.</p>';
    return `<div class="menu-section-label">Matches</div>${evs}${create}`;
  }

  eventHtml(e) {
    const { crew: c, me } = this.data;
    const mine = this.ctx.client.identity().id;
    const stat = { proposed: 'WAITING FOR ANSWERS', agreed: 'WINDOW AGREED', 'no-overlap': 'NO COMMON TIME', done: 'FINISHED' }[e.status] || e.status.toUpperCase();
    const key = e.kind === 'doubles' ? mine : c.id;
    const answered = e.answers[key];
    const wins = (list) => list.map((w) => `<span class="chip">${esc(fmtWindow(w))}</span>`).join('');
    let actions = '';
    if (e.status === 'proposed' && me.can.schedule || e.status === 'proposed' && e.kind === 'doubles') {
      if (!answered || answered.status !== 'accepted') {
        actions = `<div class="win-resp">${e.proposed.map((w, i) => `<label><input type="checkbox" data-resp="${e.id}" value="${i}" checked> ${esc(fmtWindow(w))}</label>`).join('')}
          <button class="ghost" data-act="accept-event" data-id="${e.id}">ACCEPT THESE</button><button class="ghost danger" data-act="decline-event" data-id="${e.id}">DECLINE</button></div>`;
      }
    }
    if (e.status === 'no-overlap' && me.can.schedule && e.host === c.id) actions = `<div class="crew-search" data-repropose="${e.id}"><select data-w="day">${dayOptions()}</select><select data-w="hour">${hourOptions(18)}</select><select data-w="len">${lenOptions(3)}</select><button class="ghost" data-act="repropose" data-id="${e.id}">PROPOSE A NEW WINDOW</button></div>`;
    const lineup = e.status === 'agreed' && me.can.lineup ? `<div class="lineup"><small>Lineup (up to ${LIMITS.maxLineup})</small>${c.members.map((m) => `<label><input type="checkbox" data-lineup="${e.id}" value="${m.id}" ${(e.lineups[c.id] || []).includes(m.id) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('')}<button class="ghost" data-act="lineup" data-id="${e.id}">SAVE LINEUP</button></div>` : '';
    const names = e.crews.map((id) => e.names[id]).join(' vs ');
    const report = e.status === 'agreed' && e.kind !== 'doubles' && me.can.schedule && Date.now() >= e.agreed.start
      ? `<div class="crew-search"><small>Who won?</small>${e.crews.map((id) => `<button class="ghost" data-act="report" data-id="${e.id}" data-w="${id}">${esc(e.names[id])}</button>`).join('')}</div>` : '';
    return `<div class="event ${e.status}"><div class="ev-top"><b>${EVENT_KINDS[e.kind]}</b><span>${esc(names)}</span><em>${stat}</em></div>
      ${e.agreed ? `<div class="agreed">Play any time between <b>${esc(fmtWindow(e.agreed))}</b></div>` : `<div class="chips">${wins(e.proposed)}</div>`}
      ${actions}${lineup}${report}${me.can.schedule && e.host === c.id && e.status !== 'done' ? `<button class="ghost danger sm" data-act="cancel-event" data-id="${e.id}">CANCEL</button>` : ''}</div>`;
  }

  // ------------------------------------------------ events
  bind() {
    const root = this.root;
    root.onclick = (ev) => this.onClick(ev);
    root.onchange = (ev) => this.onChange(ev);
    root.querySelector('#crew-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.search(); });
    root.querySelector('#wear-kit')?.addEventListener('change', (e) => { this.ctx.profile().crew.wearKit = e.target.checked; this.ctx.commit(); this.ctx.dress?.(); });
  }
  async search() {
    this.dir.query = $('crew-q').value; this.dir.policy = $('crew-pol').value;
    const d = await this.ctx.client.call('directory', { query: this.dir.query, policy: this.dir.policy || undefined });
    this.dir.list = d.crews || [];
    this.draw();
  }
  async onChange(ev) {
    const t = ev.target;
    const act = t.dataset.act;
    if (act === 'role' && t.value) {
      const [role, state] = t.value.split(':');
      await this.act('setRole', { crewId: this.data.crew.id, playerId: t.dataset.id, role, on: state === 'on' }, { ok: 'Roles updated.' });
    } else if (act === 'focus' && t.value) {
      await this.act('setFocus', { crewId: this.data.crew.id, focus: t.value === 'none' ? null : t.value }, { ok: 'Scouting focus set.' });
    } else if (t.id === 'ev-kind') { this.draft.kind = t.value; this.draft.picks = []; this.draw(); }
    else if (t.dataset.pick) {
      const id = t.dataset.pick;
      this.draft.picks = t.checked ? [...new Set([...this.draft.picks, id])] : this.draft.picks.filter((x) => x !== id);
    }
  }
  async onClick(ev) {
    const b = ev.target.closest('[data-act]');
    if (!b || b.tagName === 'SELECT') return;
    const act = b.dataset.act, id = b.dataset.id, c = this.data.crew;
    const cid = c?.id, g = (sel) => this.root.querySelector(sel);
    const A = (op, args, o) => this.act(op, { crewId: cid, ...args }, o);
    switch (act) {
      case 'practice': this.ctx.practice(); break;
      case 'tab': this.tab = id; this.draw(); break;
      case 'search': await this.search(); break;
      case 'join': {
        const r = await this.act('join', { crewId: id });
        if (r?.ok) this.ctx.toast(r.joined ? 'You joined the crew.' : 'Request sent. The Captain will answer.');
        break;
      }
      case 'cancel-req': await this.act('cancelRequest', { crewId: id }, { ok: 'Request withdrawn.' }); break;
      case 'accept-invite': await this.act('join', { crewId: id }, { ok: 'You joined the crew.' }); break;
      case 'decline-invite': await this.act('declineInvite', { crewId: id }); break;
      case 'pick-emb': this.root.querySelectorAll('.emb').forEach((x) => x.classList.toggle('active', x === b)); break;
      case 'create': {
        const emb = this.root.querySelector('.emb.active')?.dataset.id || 'bolt';
        const pal = KIT_COLORS[Math.floor(Math.random() * 8)];
        await this.act('create', { name: g('#cf-name').value, tag: g('#cf-tag').value, policy: g('#cf-pol').value, emblem: emb, primary: pal, secondary: '#1c2433' }, { ok: 'Crew founded. Recruit your first teammates.' });
        break;
      }
      case 'accept-req': await A('decideRequest', { playerId: id, accept: true }, { ok: 'Welcome aboard.' }); break;
      case 'decline-req': await A('decideRequest', { playerId: id, accept: false }); break;
      case 'policy': await A('setPolicy', { policy: g('#rc-pol').value, minLevel: Number(g('#rc-lvl').value) || 1 }, { ok: 'Joining rules saved.' }); break;
      case 'invite': await A('invite', { code: g('#rc-code').value }, { ok: 'Invitation sent.' }); break;
      case 'remove': this.ctx.confirm({ title: 'Remove member', html: 'Remove this player from the crew? They keep everything they earned.', ok: 'REMOVE', onOk: () => A('remove', { playerId: id }, { ok: 'Member removed.' }) }); break;
      case 'leave': this.ctx.confirm({ title: 'Leave the crew', html: 'You keep your own earnings. The treasury stays with the crew.', ok: 'LEAVE', onOk: () => this.act('leave', {}, { ok: 'You left the crew.' }) }); break;
      case 'follow': await this.act('follow', { playerId: id }, { ok: 'Follow sent. If they accept, you can see their profile.' }); break;
      case 'deposit': {
        const n = Math.floor(Number(g('#dep-n').value));
        if (!(n >= 1)) { this.ctx.toast('Enter an amount.'); break; }
        if (!this.ctx.coins(-n, true)) { this.ctx.toast('You do not have that many coins.'); break; }
        const r = await this.act('deposit', { crewId: cid, amount: n }, { ok: `${fmt(n)} coins added to the treasury.` });
        if (!r?.ok) this.ctx.coins(n); // refund: the server said no
        break;
      }
      case 'banner': await A('setBanner', { primary: g('#bn-p').value, secondary: g('#bn-s').value, emblem: g('#bn-e').value }, { ok: 'Banner updated.' }); break;
      case 'court': await A('upgradeCourt', {}, { ok: 'Practice courts upgraded.' }); break;
      case 'training': await A('trainingWeek', {}, { ok: 'Training week started.' }); break;
      case 'slot': await A('buySlot', {}, { ok: 'One more slot.' }); break;
      case 'raise': await A('raiseAllotment', { to: g('#al-to').value, amount: Number(g('#al-n').value) }, { ok: 'Allotment raised. It now needs the Captain.' }); break;
      case 'approve': await A('decideAllotment', { id, approve: true }, { ok: 'Allotment approved.' }); break;
      case 'reject': await A('decideAllotment', { id, approve: false }); break;
      case 'buy-gear': await A('buyGear', { itemId: g('#gl-item').value }, { ok: 'Added to the crew locker.' }); break;
      case 'loan': await A('loanGear', { itemId: id, to: g(`[data-loan-to="${id}"]`).value, days: 7 }, { ok: 'Loaned for 7 days.' }); break;
      case 'recall': await A('recallGear', { itemId: id }, { ok: 'Recalled.' }); break;
      case 'return': await this.act('returnGear', { itemId: id }, { ok: 'Returned.' }); break;
      case 'ev-search': {
        const d = await this.ctx.client.call('directory', { query: g('#ev-q').value });
        this.draft.results = d.crews || [];
        this.draw();
        break;
      }
      case 'add-window': {
        if (this.draft.windows.length >= LIMITS.maxWindows) break;
        this.draft.windows.push(windowFromPicker(g('#wp')));
        this.draw();
        break;
      }
      case 'del-window': this.draft.windows.splice(Number(id), 1); this.draw(); break;
      case 'create-event': {
        const kind = this.draft.kind;
        const r = await A('createEvent', { kind, invite: kind === 'doubles' ? [] : this.draft.picks, windows: this.draft.windows }, { ok: 'Proposal sent.' });
        if (r?.ok) { this.draft.windows = []; this.draft.picks = []; }
        break;
      }
      case 'accept-event': {
        const e = this.data.events.find((x) => x.id === id);
        const picks = [...this.root.querySelectorAll(`[data-resp="${id}"]:checked`)].map((i) => e.proposed[Number(i.value)]);
        await this.act('respondEvent', { eventId: id, accept: true, windows: picks }, { ok: 'Answered.' });
        break;
      }
      case 'decline-event': await this.act('respondEvent', { eventId: id, accept: false }); break;
      case 'repropose': await this.act('reproposeEvent', { eventId: id, windows: [windowFromPicker(g(`[data-repropose="${id}"]`))] }, { ok: 'New window proposed.' }); break;
      case 'cancel-event': await this.act('cancelEvent', { eventId: id }, { ok: 'Cancelled.' }); break;
      case 'lineup': await this.act('setLineup', { eventId: id, ids: [...this.root.querySelectorAll(`[data-lineup="${id}"]:checked`)].map((i) => i.value) }, { ok: 'Lineup saved.' }); break;
      case 'report': {
        const r = await this.act('reportResult', { eventId: id, winner: b.dataset.w });
        if (r?.ok) this.ctx.toast(r.done ? 'Result confirmed. The prize is in the treasury.' : r.disputed ? 'The crews reported different winners. Report again.' : 'Reported. Waiting for the other crew.');
        break;
      }
      default: break;
    }
  }
}

// ---------------------------------------------------------------- friends (follow)
export class FriendsScreen {
  constructor(ctx) { this.ctx = ctx; this.viewing = null; }
  get root() { return $('friends-root'); }
  async open() { this.root.innerHTML = '<p class="hint">Loading…</p>'; await this.reload(); }
  async reload() {
    const r = await this.ctx.client.refresh();
    if (!r.ok) { this.root.innerHTML = `<p class="hint">${esc(r.message || 'Could not load.')}</p>`; return; }
    this.data = r;
    this.draw();
  }
  card(pf) {
    const skin = SKIN_TONES[pf.look?.skin] || SKIN_TONES[2];
    return `<div class="pcard"><i class="av big" style="background:linear-gradient(180deg, ${pf.look?.hairColor || '#2b1d14'} 0 30%, ${skin} 30% 62%, ${pf.look?.top || '#e2432a'} 62%)"></i>
      <div><b>${esc(pf.name)}</b><small>${esc(pf.code)}</small>
      <div class="pc-grid"><span>LEVEL<b>${pf.level}</b></span><span>RATING<b>${fmt(pf.rating)}</b></span><span>TITLES<b>${pf.titles}</b></span><span>GEAR<b>${pf.gear}</b></span><span>CHESTS<b>${pf.chests}</b></span></div>
      <div class="ch-roles">${pf.crew ? `<span class="role member">${esc(pf.crew.name)} · ${esc(pf.crew.tag)}</span>${pf.crew.roles.filter((r) => r !== 'member').map((r) => `<span class="role ${r}">${ROLE_NAMES[r]}</span>`).join('')}` : '<small class="dim">No crew</small>'}</div></div></div>`;
  }
  draw() {
    const { follow: f, code } = this.data;
    const list = (arr, extra) => arr.map((p) => `<div class="crew-row"><div><b>${esc(p.name)}</b> <small>${esc(p.code)}</small></div><span class="grow"></span>${extra(p)}</div>`).join('');
    const mineCode = `<div class="mycode"><small>YOUR FRIEND CODE</small><b>${esc(code)}</b><button class="ghost" data-fa="copy">COPY</button></div>`;
    const incoming = f.incoming.length ? `<div class="menu-section-label">Follow requests</div>${list(f.incoming, (p) => `<button class="ghost" data-fa="accept" data-id="${p.id}">ACCEPT</button><button class="ghost" data-fa="decline" data-id="${p.id}">DECLINE</button>`)}` : '';
    const following = f.following.length ? list(f.following, (p) => `<button class="ghost" data-fa="view" data-id="${p.id}">PROFILE</button><button class="ghost danger" data-fa="unfollow" data-id="${p.id}">UNFOLLOW</button>`) : '<p class="hint small">Follow players to see their profile once they accept.</p>';
    const sent = f.sent.length ? `<div class="menu-section-label">Waiting for an answer</div>${list(f.sent, () => '<small class="dim">PENDING</small>')}` : '';
    const followers = f.followers.length ? `<div class="menu-section-label">Following you</div>${list(f.followers, (p) => (f.following.some((x) => x.id === p.id) ? '' : `<button class="ghost" data-fa="back" data-id="${p.id}">FOLLOW BACK</button>`))}` : '';
    this.root.innerHTML = `${mineCode}
      <div class="crew-search"><input id="fr-code" placeholder="FRIEND CODE (P-XXXXXX)" maxlength="12"><button class="ghost" data-fa="send">SEND A FOLLOW</button></div>
      ${this.viewing ? `<div class="menu-section-label">Profile</div>${this.card(this.viewing)}` : ''}
      ${incoming}<div class="menu-section-label">Following</div>${following}${sent}${followers}`;
    this.root.onclick = (e) => this.onClick(e);
  }
  async call(op, args, okMsg) {
    const r = await this.ctx.client.call(op, args);
    if (!r.ok) { this.ctx.toast(esc(r.message || 'That did not work.'), 3200); return r; }
    if (okMsg) this.ctx.toast(okMsg);
    return r;
  }
  async onClick(e) {
    const b = e.target.closest('[data-fa]');
    if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.fa) {
      case 'copy': try { await navigator.clipboard.writeText(this.data.code); this.ctx.toast('Friend code copied.'); } catch { this.ctx.toast(`Your code is ${esc(this.data.code)}`); } return;
      case 'send': await this.call('follow', { code: $('fr-code').value }, 'Follow sent. If they accept, you can see their profile.'); break;
      case 'accept': {
        const r = await this.call('respondFollow', { playerId: id, accept: true });
        if (r.ok && r.offerBack) this.ctx.confirm({ title: 'Follow back?', html: 'You accepted a follow. Send one back so you can see their profile too?', ok: 'FOLLOW BACK', cancel: 'NOT NOW', onOk: async () => { await this.call('follow', { playerId: id }, 'Follow sent.'); this.reload(); } });
        break;
      }
      case 'decline': await this.call('respondFollow', { playerId: id, accept: false }); break;
      case 'back': await this.call('follow', { playerId: id }, 'Follow sent.'); break;
      case 'unfollow': await this.call('unfollow', { playerId: id }); if (this.viewing?.id === id) this.viewing = null; break;
      case 'view': { const r = await this.call('viewProfile', { playerId: id }); if (r.ok) this.viewing = r.profile; break; }
      default: return;
    }
    await this.reload();
  }
}

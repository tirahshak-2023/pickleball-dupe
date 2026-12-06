// Menu screens that show the player's profile: career tour, event bracket,
// quick-match arenas, daily challenge, locker, pro shop, trophy room,
// character creator and the post-match rewards. Pure DOM; main.js wires it.
import { FUEL, FUEL_ORDER } from './stamina.js';
import { FUEL_ICONS } from './stamina-hud.js';
import { CATALOG, BY_ID, RARITY, SLOTS, STAT_NAMES, STAT_HELP, PRICE, BOX_PRICE, shopStock, dayKey, gearStats } from './gear.js';
import { EVENTS, ARENAS, ARENA_ORDER, ARENA_PRICE, RIVALS, STYLES, ROUND_NAMES, eventUnlocked, currentMatch } from './career.js';
import { xpToNext, titleFor, ACHIEVEMENTS, dailyChallenge, equippedIds, loanedIds } from './progress.js';
import { lifeHeader, PURSE } from './ui-life.js';
import { entryFee, energyOf, ENERGY, msUntilEnergy, fmtWait, purseOf, coachNotes, activeCoach, COACHES } from './career-life.js';
import { SKIN_TONES, HAIR_COLORS, HAIR_STYLES, HEADWEAR, KIT_COLORS, PADDLE_COLORS } from './looks.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n).toLocaleString('en-US');
export const COIN = '<span class="coin-ico" aria-hidden="true"></span>';
const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard', pro: 'Pro' };

export const ARENA_SWATCH = {
  park: ['#8fc3ee', '#cfe6f7', '#285996'],
  club: ['#2b3036', '#4a4f57', '#2d6e4e'],
  harbor: ['#f08a4b', '#f7c27a', '#2f6b4f'],
  beach: ['#5cc7f0', '#bfe9f7', '#1f8a8a'],
  night: ['#070b1a', '#1d2440', '#3a3f8f'],
  stadium: ['#2a2f52', '#b0708a', '#1d4f91'],
};

export const TIPS = [
  'Let the <b>return</b> and the <b>third shot</b> bounce. Volley either one and it\'s a fault.',
  'Never volley with a foot in the <b>kitchen</b>. If your momentum carries you in after a volley, it\'s still a fault.',
  '<b>Soft</b> (E) is your dink, drop and reset. Keep it low and make them hit up.',
  'Facing a drive at the line? <b>Soft</b> takes the pace off and blocks it into the kitchen.',
  'Attack (<b>Shift</b>) balls above the net. Attack a low ball and it finds the tape or sails long.',
  'Only the <b>serving side</b> scores. Win a rally on their serve for a side out. In doubles, both opponents serve first.',
  'Third shot? <b>Drop</b> it into the kitchen and follow it in.',
  'Caught in the transition zone? <b>Reset</b>, don\'t swing.',
  '<b>Chop</b> (R) serves with sidespin: the ball curves and kicks toward the side you aim at.',
  'Four arenas are open from day one. Buy <b>Metro Night</b> and <b>Center Court</b> in the Pro Shop, or win the events held there.',
  'Every win can drop <b>gear</b>. Career rounds drop it more often.',
  'Gear and fuel don\'t make you better fresh. They keep your legs and hands under you late in a match.',
  'The <b>Pro Shop</b> restocks at midnight. Coins come from every match you finish.',
  'Lobbers push you deep. Get back fast, then work your way up to the kitchen line.',
  'Bangers hate playing soft. <b>Dink</b> low into the kitchen and wait for a ball you can attack.',
  'Press <b>C</b> during play to switch between broadcast, player and high cameras.',
];

// ---------------------------------------------------------------- profile chip
export function renderChip(p) {
  $('pc-level').textContent = p.level;
  $('pc-name').textContent = p.name;
  $('pc-title').textContent = `${titleFor(p.level)} · Lv ${p.level}`;
  $('pc-xp').style.width = `${Math.min(100, (p.xp / xpToNext(p.level)) * 100)}%`;
  $('pc-rating').textContent = fmt(p.rating);
  $('pc-coins').textContent = fmt(p.coins);
}

export function renderHomeHints(p) {
  const cur = currentMatch(p);
  const titles = p.career.trophies.length;
  const next = EVENTS.find((e) => eventUnlocked(p, e) && !p.career.events[e.id]?.won);
  $('career-hint').textContent = cur ? `${cur.ev.name} · ${cur.roundName} next` : next ? `Next: ${next.name}` : titles ? 'World No. 1. Defend your titles.' : 'Start your tour';
  const dc = dailyChallenge();
  const done = p.daily.day === dc.day && p.daily.done;
  $('daily-hint').textContent = done ? 'Done for today. Back tomorrow.' : `${dc.rival.name} · ${ARENAS[dc.arena].short}`;
  $('btn-daily').classList.toggle('badge', !done);
  $('trophy-hint').textContent = `${titles} / ${EVENTS.length} titles`;
  const ck = p.crew?.kit;
  $('crew-hint').textContent = ck ? `${ck.name} · ${ck.tag}` : 'Join or found one';
  const bought = p.shop.day === dayKey() ? p.shop.bought.length : 0;
  $('shop-hint').textContent = bought >= 4 ? 'Sold out until tomorrow' : 'New stock daily';
  const ps = p.playStreak;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const alive = ps && (ps.last === dayKey() || ps.last === dayKey(y));
  const streak = $('streak-chip');
  if (streak) {
    streak.hidden = !(alive && ps.days >= 1);
    if (alive) streak.innerHTML = `<b>🔥 ${ps.days}</b> day${ps.days === 1 ? '' : 's'}${ps.last === dayKey() ? '' : ' · play today to keep it'}`;
  }
  $('home-tagline').textContent = titles >= EVENTS.length ? 'World champion. Every rival wants your title.'
    : cur ? `${cur.ev.name}: ${cur.roundName.toLowerCase()} against ${cur.rival.name}.`
      : 'Seven events. Sixteen rivals. One world title.';
}

// ---------------------------------------------------------------- career
export function renderTour(p, onPick) {
  $('career-titles').textContent = p.career.trophies.length;
  $('career-strip').innerHTML = lifeHeader(p);
  const list = $('tour-list');
  list.innerHTML = '';
  const cur = p.career.current;
  for (const ev of EVENTS) {
    const open = eventUnlocked(p, ev);
    const rec = p.career.events[ev.id];
    const b = document.createElement('button');
    b.className = 'ev-card';
    b.disabled = !open;
    b.style.setProperty('--arena', ARENA_SWATCH[ev.arena][2]);
    const state = cur?.id === ev.id ? '<span class="state live">IN PROGRESS</span>'
      : rec?.won ? '<span class="state won">CHAMPION</span>'
        : !open ? '<span class="state">LOCKED</span>' : '';
    b.innerHTML = `${state}<span class="tier">TIER ${ev.tier}</span><b>${esc(ev.name)}</b>
      <span class="meta">${esc(ARENAS[ev.arena].name)}${ev.night ? ' · Night' : ''} · Game to 11 · Win by 2</span>
      <span class="meta">${open ? (rec ? `Best: ${rec.won ? 'Champion' : ROUND_NAMES[Math.max(0, rec.best)] || 'Quarter-final'}` : 'Not entered yet') : `Win the tier ${ev.tier - 1} event to unlock`}</span>
      <span class="rw"><span class="c">${COIN}${fmt(ev.reward.coins)}</span><span>${fmt(ev.reward.xp)} XP</span><span style="color:${RARITY[ev.reward.floor].color}">${RARITY[ev.reward.floor].name}+ gear</span></span>`;
    b.addEventListener('click', () => onPick(ev));
    list.appendChild(b);
  }
}

function avatar(look) {
  return `<i class="av" style="background:linear-gradient(180deg, ${look.hairColor} 0 30%, ${SKIN_TONES[look.skin] || look.skin} 30% 62%, ${look.top} 62%)"></i>`;
}

export function rivalCard(id, roundName, cls = '', result = '') {
  const r = RIVALS[id];
  return `<div class="rival ${cls}">${result}<div class="rd">${esc(roundName)}</div>
    <div class="nm">${avatar(r.look)}${esc(r.name)}</div><div class="from">${esc(r.from)}</div>
    <div class="tags"><span class="tag lv-${r.level}">${LEVEL_NAME[r.level]}</span><span class="tag">${STYLES[r.style].name}</span></div>
    <div class="from" style="margin-top:8px">${STYLES[r.style].blurb}</div></div>`;
}

export function renderEvent(p, ev, { onEnter, onPlay, onAbandon }) {
  const cur = p.career.current?.id === ev.id ? p.career.current : null;
  const rec = p.career.events[ev.id];
  const cards = ev.rounds.map((rid, i) => {
    let cls = '', res = '';
    if (cur) {
      if (i < cur.round) { cls = 'beaten'; res = '<span class="res" style="color:#7dffa0">WON</span>'; } else if (i === cur.round) cls = 'current';
    }
    const len = ev.bestOf[i] > 1 ? ' · best of 3' : '';
    return rivalCard(rid, ROUND_NAMES[i] + len, cls, res);
  }).join('');
  const panel = $('event-panel');
  const rw = ev.reward;
  panel.innerHTML = `<div class="panel-head"><div><span class="tier" style="font-size:10px;font-weight:900;letter-spacing:.22em;color:#dce86a">TIER ${ev.tier} · ${esc(ARENAS[ev.arena].name.toUpperCase())}</span>
      <h2>${esc(ev.name)}</h2><p class="hint">${esc(ARENAS[ev.arena].blurb)} Three rounds. Win them all to lift the trophy.</p></div>
      <div class="head-stat"><small>${rec?.won ? 'CHAMPION' : 'PRIZE'}</small><b style="color:#ffd23f">${COIN}${fmt(rw.coins)}</b><small>${fmt(rw.xp)} XP · ${RARITY[rw.floor].name}+ gear</small></div></div>
    <div class="bracket">${cards}</div>
    ${eventLife(p, ev, cur)}
    <div class="ev-actions" id="ev-actions"></div>`;
  const act = $('ev-actions');
  if (cur) {
    const cm = currentMatch(p);
    const play = document.createElement('button');
    play.className = 'menu-primary';
    play.textContent = `PLAY ${cm.roundName.toUpperCase()} VS ${cm.rival.name.toUpperCase()}`;
    play.addEventListener('click', onPlay);
    const ab = document.createElement('button');
    ab.className = 'ghost danger';
    ab.textContent = 'WITHDRAW';
    ab.addEventListener('click', onAbandon);
    act.append(play, ab);
  } else {
    const other = p.career.current ? currentMatch(p) : null;
    const enter = document.createElement('button');
    enter.className = 'menu-primary';
    enter.textContent = other ? `FINISH ${other.ev.name.toUpperCase()} FIRST` : rec?.won ? 'DEFEND YOUR TITLE' : 'ENTER EVENT';
    enter.disabled = !!other;
    enter.addEventListener('click', onEnter);
    act.append(enter);
  }
}

// entry fee, energy and the coach's note for the next opponent; all of it advice or cost, never a lock on how you play
function eventLife(p, ev, cur) {
  const fee = entryFee(ev);
  const e = Math.round(energyOf(p));
  const cm = cur ? currentMatch(p) : null;
  const note = coachNotes(p, { rivalId: cm ? cm.rivalId : ev.rounds[0] }).find((n) => n.tone === 'plan');
  const costs = `<div class="ev-life"><span>ENERGY <b>${e}</b> / ${ENERGY.cost.career} per match</span>${!cur && fee ? `<span>ENTRY FEE <b>${PURSE}${fee}</b> <small>you have ${PURSE}${purseOf(p)}</small></span>` : ''}${e < ENERGY.cost.career ? `<span class="warn">Rest ${fmtWait(msUntilEnergy(p, ENERGY.cost.career))} or eat to play</span>` : ''}</div>`;
  return costs + (note ? `<div class="coach-note"><div><small>${esc(COACHES[activeCoach(p).id].name.toUpperCase())} · SUGGESTION</small><b>${esc(note.title)}</b><p>${esc(note.text)}</p></div></div>` : '');
}

// ---------------------------------------------------------------- quick match arenas
// Locked arenas stay tappable: picking one offers to buy it.
export function renderArenas(p, selected, onPick) {
  const grid = $('arena-grid');
  grid.innerHTML = '';
  for (const id of ARENA_ORDER) {
    const a = ARENAS[id], sw = ARENA_SWATCH[id];
    const open = p.arenas.includes(id);
    const price = ARENA_PRICE[id] || 0;
    const b = document.createElement('button');
    b.className = 'arena' + (id === selected ? ' active' : '') + (open ? '' : ' locked') + (!open && p.coins >= price ? ' afford' : '');
    b.style.setProperty('--sky1', sw[0]); b.style.setProperty('--sky2', sw[1]); b.style.setProperty('--court', sw[2]);
    b.setAttribute('aria-label', open ? a.name : `${a.name}, locked, ${price} coins`);
    b.innerHTML = `<b>${esc(a.name)}</b><small>${esc(a.time.toUpperCase())}</small>${open ? '' : `<span class="lock"><i>🔒</i>${COIN}${fmt(price)}</span>`}`;
    b.addEventListener('click', () => onPick(id));
    grid.appendChild(b);
  }
}

// Pro Shop venues: the arenas that cost coins.
export function renderVenues(p, onBuy) {
  const grid = $('venue-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const id of ARENA_ORDER.filter((a) => ARENA_PRICE[a])) {
    const a = ARENAS[id], sw = ARENA_SWATCH[id];
    const own = p.arenas.includes(id);
    const price = ARENA_PRICE[id];
    const ev = EVENTS.find((e) => e.arena === id);
    const d = document.createElement('div');
    d.className = 'venue' + (own ? ' owned' : '');
    d.style.setProperty('--sky1', sw[0]); d.style.setProperty('--sky2', sw[1]); d.style.setProperty('--court', sw[2]);
    d.innerHTML = `<div class="art"><small>${esc(a.time.toUpperCase())}</small></div>
      <div class="info"><b>${esc(a.name)}</b><span class="bl">${esc(a.blurb)}</span>
      <span class="bl">${own ? 'Yours for quick matches.' : `Or win the ${esc(ev?.name || 'event held here')} to unlock it.`}</span></div>
      <button class="menu-primary inline" ${own || p.coins < price ? 'disabled' : ''}>${own ? 'OWNED' : `BUY ${COIN}${fmt(price)}`}</button>`;
    d.querySelector('button').addEventListener('click', () => onBuy(id));
    grid.appendChild(d);
  }
}

// A small yes / no dialog (window.confirm is ugly on phones and blocks the page).
export function confirmBox({ title, html, ok = 'OK', cancel = 'CANCEL', onOk }) {
  const box = $('confirm');
  $('confirm-title').textContent = title;
  $('confirm-text').innerHTML = html;
  const yes = $('confirm-ok'), no = $('confirm-cancel');
  yes.textContent = ok;
  no.textContent = cancel;
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  const close = () => { box.classList.remove('show'); yes.onclick = null; no.onclick = null; window.removeEventListener('keydown', key); };
  window.addEventListener('keydown', key);
  yes.onclick = () => { close(); onOk?.(); };
  no.onclick = close;
  box.onclick = (e) => { if (e.target === box) close(); };
  box.classList.add('show');
  setTimeout(() => yes.focus({ preventScroll: true }), 30);
}

// ---------------------------------------------------------------- daily
export function renderDaily(p, onPlay) {
  const dc = dailyChallenge();
  const done = p.daily.day === dc.day && p.daily.done;
  const r = dc.rival;
  const now = new Date(), mid = new Date(now); mid.setHours(24, 0, 0, 0);
  const left = Math.max(0, mid - now), hh = Math.floor(left / 3.6e6), mm = Math.floor((left % 3.6e6) / 6e4);
  $('daily-panel').innerHTML = `<h2>Daily challenge</h2><p class="hint">One rival, one arena, one twist. Same for every player today.</p>
    <div class="daily"><div>${rivalCard(dc.rivalId, 'TODAY\'S RIVAL', 'current')}
      <div class="mod"><b>${esc(dc.modifier.name.toUpperCase())}</b>${esc(dc.modifier.desc)}</div></div>
      <div><div class="menu-section-label">Arena</div><div class="big">${esc(ARENAS[dc.arena].name)}</div><p class="hint">${esc(ARENAS[dc.arena].blurb)}</p>
      <div class="menu-section-label">Reward</div><div class="big" style="color:#ffd23f">${COIN}${fmt(dc.coins)} <span style="color:#fff;font-size:18px">+ ${fmt(dc.xp)} XP</span></div>
      <p class="hint">${p.daily.count ? `Completed ${p.daily.count} so far.` : 'Win to claim it.'}</p>
      <button class="menu-primary" id="btn-daily-go" ${done ? 'disabled' : ''}>${done ? 'COMPLETED · BACK TOMORROW' : `PLAY ${esc(r.name.toUpperCase())}`}</button>
      <div class="countdown">New challenge in ${hh}h ${mm}m</div></div></div>`;
  if (!done) $('btn-daily-go').addEventListener('click', onPlay);
}

// ---------------------------------------------------------------- gear cards
function gearCard(g, extra = '') {
  const r = RARITY[g.rarity];
  const st = Object.entries(g.stats).map(([k, v]) => `<span>${STAT_NAMES[k]} <b>+${v}</b></span>`).join('');
  return `<span class="rar">${r.name.toUpperCase()} ${SLOTS[g.slot].name.toUpperCase()}</span>
    <div class="sw"><i class="${g.slot}" style="--c:${g.color}"></i></div>
    <b>${esc(g.name)}</b><div class="bl">${esc(g.blurb)}</div><div class="st">${st}</div>${extra}`;
}

export function renderStatBars(el, stats) {
  el.innerHTML = Object.entries(STAT_NAMES).map(([k, n]) =>
    `<div class="statbar" title="${STAT_HELP[k]}"><small><span>${n.toUpperCase()}</span><span>${stats[k].toFixed(1)}</span></small><i><i style="width:${stats[k] * 10}%"></i></i></div>`).join('');
}

export function renderLocker(p, slot, onEquip) {
  renderStatBars($('locker-stats'), gearStats(equippedIds(p)));
  document.querySelectorAll('#locker-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.slot === slot));
  const grid = $('locker-grid');
  grid.innerHTML = '';
  const counts = {};
  for (const it of p.inventory) counts[it.id] = (counts[it.id] || 0) + 1;
  const loans = loanedIds(p).filter((id) => !counts[id]);
  const owned = [...Object.keys(counts), ...loans].map((id) => BY_ID[id]).filter((g) => g && g.slot === slot)
    .sort((a, b) => Object.keys(RARITY).indexOf(b.rarity) - Object.keys(RARITY).indexOf(a.rarity));
  if (!owned.length) {
    grid.innerHTML = `<div class="empty-note">No ${SLOTS[slot].name.toLowerCase()} yet. Win matches or visit the Pro Shop.</div>`;
    return;
  }
  for (const g of owned) {
    const on = p.equipped[slot] === g.id;
    const d = document.createElement('div');
    d.className = 'gear' + (on ? ' equipped' : '');
    d.style.setProperty('--rar', RARITY[g.rarity].color);
    d.innerHTML = gearCard(g, `${on ? '<span class="eq">EQUIPPED</span>' : !counts[g.id] ? '<span class="count">CREW LOAN</span>' : counts[g.id] > 1 ? `<span class="count">×${counts[g.id]}</span>` : ''}<button class="ghost">${on ? 'UNEQUIP' : 'EQUIP'}</button>`);
    d.querySelector('button').addEventListener('click', () => onEquip(slot, on ? null : g.id));
    grid.appendChild(d);
  }
}

export function renderFuelShop(p, onBuy) {
  const grid = $('fuel-grid');
  if (!grid) return;
  grid.innerHTML = '';
  for (const id of FUEL_ORDER) {
    const f = FUEL[id];
    const d = document.createElement('div');
    d.className = 'gear';
    d.style.setProperty('--rar', '#7dffa0');
    d.innerHTML = `<span class="ic">${FUEL_ICONS[id]}</span><b>${esc(f.name)}</b><p>${esc(f.blurb)}</p><span class="count">IN BAG ${p.bag?.[id] || 0}</span>` +
      `<button class="menu-primary inline" ${p.coins < f.price ? 'disabled' : ''}>BUY ${COIN}${fmt(f.price)}</button>`;
    d.querySelector('button').addEventListener('click', () => onBuy(id));
    grid.appendChild(d);
  }
}

export function renderShop(p, onBuy, onBuyArena) {
  renderVenues(p, onBuyArena);
  const day = dayKey();
  if (p.shop.day !== day) { p.shop.day = day; p.shop.bought = []; }
  $('shop-coins').textContent = fmt(p.coins);
  $('box-price').textContent = BOX_PRICE;
  $('btn-buy-box').disabled = p.coins < BOX_PRICE;
  const grid = $('shop-grid');
  grid.innerHTML = '';
  shopStock(day).forEach((g, i) => {
    const sold = p.shop.bought.includes(i);
    const price = PRICE[g.rarity];
    const own = p.inventory.some((it) => it.id === g.id);
    const d = document.createElement('div');
    d.className = 'gear';
    d.style.setProperty('--rar', RARITY[g.rarity].color);
    d.innerHTML = gearCard(g, `${own ? '<span class="count">OWNED</span>' : ''}<button class="menu-primary inline" ${sold || p.coins < price ? 'disabled' : ''}>${sold ? 'SOLD' : `BUY ${COIN}${fmt(price)}`}</button>`);
    d.querySelector('button').addEventListener('click', () => onBuy(i, g));
    grid.appendChild(d);
  });
}

// ---------------------------------------------------------------- trophies
export function renderTrophies(p) {
  $('trophy-cabinet').innerHTML = EVENTS.map((e) => {
    const won = p.career.trophies.includes(e.id);
    return `<div class="trophy ${won ? 'won' : ''}"><i></i><span>${esc(e.name)}</span></div>`;
  }).join('');
  const s = p.stats;
  const pct = s.matches ? Math.round((s.wins / s.matches) * 100) : 0;
  const rows = [
    ['Matches played', s.matches], ['Matches won', `${s.wins} (${pct}%)`], ['Titles', s.titles],
    ['Points won', fmt(s.points)], ['Aces', s.aces], ['Winners', s.winners],
    ['Longest rally', `${s.longestRally} shots`], ['Fastest shot', `${s.fastest} mph`],
    ['Best win streak', s.bestStreak], ['Rating', fmt(p.rating)], ['Gear owned', p.inventory.length],
  ];
  $('career-stats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  const got = ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length;
  $('ach-count').textContent = `${got} / ${ACHIEVEMENTS.length}`;
  $('ach-list').innerHTML = ACHIEVEMENTS.map((a) => {
    const g = !!p.achievements[a.id];
    return `<div class="ach ${g ? 'got' : ''}"><i>${g ? '✓' : ''}</i><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div><span class="c">${COIN}${a.coins}</span></div>`;
  }).join('');
}

// ---------------------------------------------------------------- creator
export function renderCreator(p, onChange) {
  const L = p.look;
  $('cr-name').value = p.name === 'PLAYER' && !p.created ? '' : p.name;
  const sw = (id, colors, key, isIndex = false) => {
    const el = $(id);
    el.innerHTML = '';
    colors.forEach((c, i) => {
      const b = document.createElement('button');
      b.style.background = c;
      b.setAttribute('aria-label', c);
      const val = isIndex ? i : c;
      b.classList.toggle('active', L[key] === val);
      b.addEventListener('click', () => { L[key] = val; onChange(); renderCreator(p, onChange); });
      el.appendChild(b);
    });
  };
  const opts = (id, map, key) => {
    const el = $(id);
    el.innerHTML = '';
    for (const [v, n] of Object.entries(map)) {
      const b = document.createElement('button');
      b.textContent = n;
      b.classList.toggle('active', (map[L[key]] ? L[key] : Object.keys(map)[0]) === v);
      b.addEventListener('click', () => { L[key] = v; onChange(); renderCreator(p, onChange); });
      el.appendChild(b);
    }
  };
  sw('cr-skin', SKIN_TONES, 'skin', true);
  opts('cr-hair', HAIR_STYLES, 'hair');
  sw('cr-haircolor', HAIR_COLORS, 'hairColor');
  opts('cr-headwear', HEADWEAR, 'headwear');
  opts('cr-hand', { right: 'Right-handed', left: 'Left-handed' }, 'hand');
  opts('cr-height', { medium: 'Medium', short: 'Short', tall: 'Tall' }, 'height');
  opts('cr-build', { athletic: 'Athletic', slim: 'Slim', strong: 'Strong' }, 'build');
  sw('cr-top', KIT_COLORS, 'top');
  sw('cr-shorts', KIT_COLORS, 'shorts');
  sw('cr-paddle', PADDLE_COLORS, 'paddle');
  $('cr-glasses').checked = !!L.glasses;
}

// ---------------------------------------------------------------- rewards
export function renderRewards(p, rw, before) {
  const el = $('over-rewards');
  const items = rw.items.map((id, i) => {
    const g = BY_ID[id];
    return `<div class="rw-item" style="--rar:${RARITY[g.rarity].color};animation-delay:${0.5 + i * 0.25}s"><small>NEW ${RARITY[g.rarity].name.toUpperCase()} ${SLOTS[g.slot].name.toUpperCase()}</small><b>${esc(g.name)}</b></div>`;
  }).join('');
  const notes = [];
  if (rw.career?.kind === 'champion') notes.push(`<div class="rw-note"><b>CHAMPION!</b> You won the ${esc(rw.career.ev.name)}.${rw.career.next ? ` <b>${esc(rw.career.next.name)}</b> is now open.` : ''}${rw.career.arena ? ` ${esc(ARENAS[rw.career.arena].name)} is unlocked for quick matches.` : ''}</div>`);
  else if (rw.career?.kind === 'advance') notes.push(`<div class="rw-note">Through to the <b>${esc(rw.career.next.roundName.toLowerCase())}</b> against ${esc(rw.career.next.rival.name)}.</div>`);
  else if (rw.career?.kind === 'out') notes.push(`<div class="rw-note">Out in the ${esc(rw.career.round.toLowerCase())}. Enter the event again any time.</div>`);
  for (const n of rw.notes) notes.push(`<div class="rw-note"><b>${esc(n)}</b></div>`);
  for (const lv of rw.levelUps) notes.push(`<div class="rw-note"><b>LEVEL ${lv}!</b> ${esc(titleFor(lv))}${lv % 5 === 0 ? ' · bonus gear unlocked' : ''}</div>`);
  if (rw.achievements.length) notes.push(`<div class="rw-achs">${rw.achievements.map((a) => `<span title="${esc(a.desc)}">🏅 <b>${esc(a.name)}</b> +${a.coins}</span>`).join('')}</div>`);
  const rCls = rw.rating > 0 ? 'up' : rw.rating < 0 ? 'down' : '';
  const startPct = before.level === p.level ? (before.xp / xpToNext(p.level)) * 100 : 0;
  const endPct = Math.min(100, (p.xp / xpToNext(p.level)) * 100);
  el.innerHTML = `<div class="rw-row">
      <div class="rw-pill"><small>XP EARNED</small><b>+${fmt(rw.xp)}</b></div>
      <div class="rw-pill coins"><small>COINS</small><b>+${fmt(rw.coins)}</b></div>
      ${rw.purse > 0 ? `<div class="rw-pill purse"><small>PURSE</small><b>+${fmt(rw.purse)}</b></div>` : ''}
      <div class="rw-pill ${rCls}"><small>RATING</small><b>${rw.rating > 0 ? '+' : ''}${rw.rating} <span style="font-size:13px;color:#93a4b5">${fmt(p.rating)}</span></b></div>
    </div>
    <div class="rw-xp"><span>LEVEL ${p.level} · ${esc(titleFor(p.level).toUpperCase())}</span><span>${fmt(p.xp)} / ${fmt(xpToNext(p.level))} XP</span></div>
    <div class="rw-xpbar"><i id="rw-xpfill" style="width:${startPct}%"></i></div>
    ${items ? `<div class="rw-items">${items}</div>` : ''}${notes.join('')}`;
  requestAnimationFrame(() => requestAnimationFrame(() => { const f = $('rw-xpfill'); if (f) f.style.width = `${endPct}%`; }));
}

export function toast(html, ms = 2600) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

export { CATALOG };

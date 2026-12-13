// ROUTE C · NIGHT SERIES: the design kit. Real Cricket-style menus: dark navy, teal rim-lit cards, plum accents, no characters, no photos.
// Same helper names as Routes A and B (K.btn, K.panel, K.bar ...) plus K.card (mode card) and K.gearCard (collectible tier card).
const { S, fmt } = PB;
const ic = PB.ic;
const K = {};
const dset = (d = {}) => Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');

// k: pri (teal, the one main action) | plum (buy / claim) | ghost | danger.  Wire with go / act / sheet / back / close.
K.btn = (label, o = {}) => {
  const { k = 'ghost', go, p, act, v, sheet, size = '', icon, cls = '', primary, d, attrs = '', off } = o;
  const w = go ? `data-go="${go}"${p ? ` data-p='${JSON.stringify(p)}'` : ''}` : act ? `data-act="${act}"${v !== undefined ? ` data-v="${esc(v)}"` : ''}` : sheet ? `data-sheet="${sheet}"` : o.back ? 'data-back' : o.close ? 'data-close' : o.home ? 'data-home' : '';
  return `<button class="btn ${k} ${size} ${cls}" ${w} ${d ? dset(d) : ''} ${primary ? 'data-primary' : ''} ${off ? 'disabled' : ''} ${attrs}><span>${icon ? ic(icon) : ''}${label}</span></button>`;
};
K.coin = (n, cls = '') => `<span class="coinp ${cls}"><b>${typeof n === 'number' ? fmt(n) : n}</b><i class="coin-i"></i></span>`;
K.panel = (title, body, o = {}) => `<section class="panel ${o.cls || ''}" ${o.attrs || ''}>${title ? `<header><h3>${title}</h3>${o.aside ? `<span class="aside">${o.aside}</span>` : ''}</header>` : ''}<div class="pbody ${o.bcls || ''}">${body}</div></section>`;
K.bar = (pct, o = {}) => `<div class="bar ${o.cls || ''}" style="--c:${o.col || 'var(--teal)'}"><i style="width:${PB.clamp(pct, 0, 100)}%"></i>${o.label ? `<span>${o.label}</span>` : ''}</div>`;
K.rarity = (r) => `<span class="rtag" style="--rc:${K.tierCol(r)}">${D.RARITY[r].n}</span>`;
K.ribbon = (t, over = '') => `<div class="ribbon">${over ? `<small>${over}</small>` : ''}<h1>${t}</h1></div>`;
K.badge = (n) => n ? `<i class="dotbadge">${n}</i>` : '';
K.tierCol = (r) => ({ common: '#c98a4b', rare: '#b9c6d6', epic: '#f2b84b', legendary: '#a65cff' }[r] || '#c98a4b');
K.tierName = (r) => ({ common: 'Bronze', rare: 'Silver', epic: 'Gold', legendary: 'Legendary' }[r]);

K.rank = (level, size = 64) => {
  const r = PB.rankOf(level), i = PB.rankIdx(level) + 1;
  return `<svg class="rankb" width="${size}" height="${size}" viewBox="0 0 64 64"><path d="M32 2 60 18v28L32 62 4 46V18z" fill="#071225" stroke="${r.col}" stroke-width="3"/><path d="M32 9 54 21v22L32 55 10 43V21z" fill="${r.col}" opacity=".18"/><text x="32" y="42" text-anchor="middle" font-family="Oswald" font-weight="600" font-size="28" fill="#fff">${i}</text></svg>`;
};
// Chests as faceted crates in the rarity colour
K.chest = (t, open = false) => {
  const c = K.tierCol(t === 'free' ? 'common' : t), g = t === 'free' ? '#27d3dc' : c;
  return `<svg class="chestsvg" viewBox="0 0 120 100"><defs><linearGradient id="cc${t}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g}" stop-opacity=".95"/><stop offset="1" stop-color="${g}" stop-opacity=".3"/></linearGradient></defs>
  ${open ? `<path d="M16 40 60 18 104 40 60 62z" fill="${g}" transform="translate(0 -14) rotate(-10 20 40)"/><path d="M30 44 60 30 90 44 60 58z" fill="#fff" opacity=".9"/>` : `<path d="M14 38 60 14 106 38 60 62z" fill="${g}"/><path d="M14 38 60 62v4L14 42z" fill="#000" opacity=".3"/>`}
  <path d="M14 42 60 66v28L14 70z" fill="url(#cc${t})" stroke="${g}" stroke-width="2"/><path d="M106 42 60 66v28l46-24z" fill="url(#cc${t})" stroke="${g}" stroke-width="2" opacity=".7"/><path d="M52 62h16v20H52z" fill="#04070e" stroke="#fff" stroke-width="2"/></svg>`;
};
K.gearIcon = (g) => {
  const col = g.look.paddle || g.look.top || g.look.shoes || '#dfe6f5';
  const shape = { paddle: 'paddle', shoes: 'run', kit: 'locker', head: 'crown', eyes: 'camera', band: 'dumbbell' }[g.slot];
  return `<span class="gicon" style="--gc:${col}">${ic(shape)}</span>`;
};
// A person without a character: a monogram tile
K.mono = (name, cls = '') => { const h = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360; return `<span class="mono ${cls}" style="--h:${h}">${esc(String(name).trim()[0] || '?').toUpperCase()}</span>`; };
K.avatarChip = (who, name, sub, cls = '') => `<div class="who ${cls}">${K.mono(name)}<span><b>${esc(name)}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>`;
K.arenaThumb = (i, kind = 'wide') => `<span class="athumb" style="background-image:url(${PB.arena(i, kind)})"></span>`;
K.tabs = (items, cur, act = 'tab') => `<div class="tabs" role="tablist">${items.map(([id, l, n]) => `<button role="tab" class="${cur === id ? 'on' : ''}" aria-selected="${cur === id}" data-act="${act}" data-s="${PB.cur}" data-v="${id}"><span>${l}${n ? K.badge(n) : ''}</span></button>`).join('')}</div>`;
K.empty = (title, body, cta = '') => `<div class="empty"><i>${ic('ball')}</i><h4>${title}</h4><p>${body}</p>${cta}</div>`;

// Mode / menu card: faceted glass, big faint icon, title strip. o: { go|act, v, lock, tag, sub }
K.card = (title, icon, o = {}) => {
  const w = o.go ? `data-go="${o.go}"` : o.act ? `data-act="${o.act}" data-v="${esc(o.v ?? '')}"` : '';
  return `<button class="mcard ${o.cls || ''} ${o.lock ? 'locked' : ''}" ${w} ${o.primary ? 'data-primary' : ''} ${o.off ? 'disabled' : ''}><i class="facets"></i><i class="wm">${ic(icon)}</i>${o.tag ? `<em class="tag">${o.tag}</em>` : ''}${o.lock ? `<span class="lk">${ic('lock')}<small>${o.lock}</small></span>` : ''}${o.sub ? `<span class="csub">${o.sub}</span>` : ''}<strong>${title}</strong></button>`;
};
// Collectible tier card (gear, crew members): tier colour frame, rating badge, icon, name plate, chips.
// o: { rar:'common|rare|epic|legendary', rating, icon(html), name, line, chips:[], foot(html), cls, attrs }
K.gearCard = (o) => `<div class="gcard ${o.cls || ''}" style="--tc:${K.tierCol(o.rar)}" ${o.attrs || ''}><div class="gin"><i class="facets"></i><b class="rate">${o.rating ?? ''}</b><span class="gart">${o.icon || ''}</span>${o.badge ? `<span class="gbadge">${o.badge}</span>` : ''}</div><div class="gname"><strong>${o.name}</strong>${o.line ? `<small>${o.line}</small>` : ''}</div>${o.chips ? `<div class="gchips">${o.chips.map((c) => `<span>${c}</span>`).join('')}</div>` : ''}${o.foot ? `<div class="gfoot">${o.foot}</div>` : ''}</div>`;

// 3D tilt: any .tilt element leans toward the pointer
document.addEventListener('pointermove', (e) => {
  const el = e.target.closest && e.target.closest('.tilt'); if (!el || PB.phone) return;
  const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg'); el.style.setProperty('--ry', (x * 12).toFixed(2) + 'deg');
}, true);
document.addEventListener('pointerout', (e) => { const el = e.target.closest && e.target.closest('.tilt'); if (el && !el.contains(e.relatedTarget)) { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); } }, true);

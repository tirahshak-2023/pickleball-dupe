// ROUTE B · PRO TOUR: the design kit. Broadcast-graphics language: skewed bars, glass panels, condensed italic caps.
// Same helper names as Route A's kit (K.btn, K.panel, K.bar...) so screens read alike; only the look and layout differ.
const { S, fmt } = PB;
const ic = PB.ic;
const K = {};
const dset = (d = {}) => Object.entries(d).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');

// k: pri (orange, the one main action) | sec (cyan outline) | ghost | danger | ok.  Wire with go / act / sheet / back / close.
K.btn = (label, o = {}) => {
  const { k = 'sec', go, p, act, v, sheet, size = '', icon, cls = '', primary, d, attrs = '', off } = o;
  const w = go ? `data-go="${go}"${p ? ` data-p='${JSON.stringify(p)}'` : ''}` : act ? `data-act="${act}"${v !== undefined ? ` data-v="${esc(v)}"` : ''}` : sheet ? `data-sheet="${sheet}"` : o.back ? 'data-back' : o.close ? 'data-close' : o.home ? 'data-home' : '';
  return `<button class="btn ${k} ${size} ${cls}" ${w} ${d ? dset(d) : ''} ${primary ? 'data-primary' : ''} ${off ? 'disabled' : ''} ${attrs}><span>${icon ? ic(icon) : ''}${label}</span></button>`;
};
K.coin = (n, cls = '') => `<span class="coinp ${cls}"><i class="coin-i"></i><b>${typeof n === 'number' ? fmt(n) : n}</b></span>`;
K.panel = (title, body, o = {}) => `<section class="panel ${o.cls || ''}" ${o.attrs || ''}>${title ? `<header><h3>${title}</h3>${o.aside ? `<span class="aside">${o.aside}</span>` : ''}</header>` : ''}<div class="pbody ${o.bcls || ''}">${body}</div></section>`;
// Segmented progress bar (reads like a stamina / shot bar on a broadcast)
K.bar = (pct, o = {}) => `<div class="bar ${o.cls || ''}" style="--c:${o.col || 'var(--pri)'}"><i style="width:${PB.clamp(pct, 0, 100)}%"></i>${o.label ? `<span>${o.label}</span>` : ''}</div>`;
K.rarity = (r) => `<span class="rtag" style="--rc:${D.RARITY[r].col}">${D.RARITY[r].n}</span>`;
// Screen title block: small overline, big italic title
K.ribbon = (t, over = '') => `<div class="ribbon">${over ? `<small>${over}</small>` : ''}<h1>${t}</h1></div>`;
K.badge = (n) => n ? `<i class="dotbadge">${n}</i>` : '';

K.rank = (level, size = 64) => {
  const r = PB.rankOf(level), i = PB.rankIdx(level) + 1;
  return `<svg class="rankb" width="${size}" height="${size * 1.1}" viewBox="0 0 64 70"><path d="M32 2l27 15v36L32 68 5 53V17z" fill="${r.col}"/><path d="M32 8l22 12v30L32 62 10 50V20z" fill="#070d1f" opacity=".82"/><path d="M32 8l22 12v30L32 62 10 50V20z" fill="none" stroke="${r.col}" stroke-width="2.5"/><text x="32" y="43" text-anchor="middle" font-family="Barlow Condensed" font-style="italic" font-weight="800" font-size="30" fill="#fff">${i}</text></svg>`;
};

// Loot crates: angular, lit from within by rarity colour. t: common | rare | epic | legendary | free
K.chest = (t, open = false) => {
  const c = { common: '#d99a5b', rare: '#3f8cff', epic: '#a45bff', legendary: '#ffc247', free: '#38d98a' }[t] || '#d99a5b';
  return `<svg class="chestsvg" viewBox="0 0 120 100"><defs><linearGradient id="bc${t}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity=".35"/></linearGradient></defs>
  ${open ? `<path d="M16 40 60 18 104 40 60 62z" fill="${c}" opacity=".95" transform="translate(0 -14) rotate(-10 20 40)"/><path d="M30 44 60 30 90 44 60 58z" fill="#fff" opacity=".9"/>` : `<path d="M14 38 60 14 106 38 60 62z" fill="${c}"/><path d="M14 38 60 62 60 66 14 42z" fill="#000" opacity=".25"/>`}
  <path d="M14 42 60 66 60 94 14 70z" fill="url(#bc${t})" stroke="${c}" stroke-width="2"/><path d="M106 42 60 66 60 94 106 70z" fill="url(#bc${t})" stroke="${c}" stroke-width="2" opacity=".75"/>
  <path d="M52 62h16v20H52z" fill="#070d1f" stroke="#fff" stroke-width="2"/><circle cx="60" cy="72" r="3" fill="#fff"/></svg>`;
};

K.gearIcon = (g) => {
  const col = g.look.paddle || g.look.top || g.look.shoes || '#dfe6f5';
  const shape = { paddle: 'paddle', shoes: 'run', kit: 'locker', head: 'crown', eyes: 'camera', band: 'dumbbell' }[g.slot];
  return `<span class="gicon" style="--gc:${col}">${ic(shape)}</span>`;
};
K.avatarChip = (who, name, sub, cls = '') => `<div class="who ${cls}"><span class="avc">${PB.face(who)}</span><span><b>${esc(name)}</b>${sub ? `<small>${sub}</small>` : ''}</span></div>`;
K.arenaThumb = (i, kind = 'wide') => `<span class="athumb" style="background-image:url(${PB.arena(i, kind)})"></span>`;
K.tabs = (items, cur, act = 'tab') => `<div class="tabs" role="tablist">${items.map(([id, l, n]) => `<button role="tab" class="${cur === id ? 'on' : ''}" aria-selected="${cur === id}" data-act="${act}" data-s="${PB.cur}" data-v="${id}"><span>${l}${n ? K.badge(n) : ''}</span></button>`).join('')}</div>`;
K.empty = (title, body, cta = '') => `<div class="empty"><i>${ic('ball')}</i><h4>${title}</h4><p>${body}</p>${cta}</div>`;

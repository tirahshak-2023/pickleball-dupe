// ROUTE B · shell: broadcast top bar, section tabs, key-legend footer, side sheets.
const NAVB = [['hub', 'Home', 'home'], ['locker', 'Locker', 'locker'], ['shop', 'Shop', 'shop'], ['crew', 'Crew', 'crew'], ['season', 'Season', 'trophy'], ['profile', 'Profile', 'user']];

PB.shell = (def, inner, p) => {
  const chrome = def.chrome !== false, hub = PB.cur === 'hub';
  const ai = def.arena ?? PB.arenaIdx();
  const photo = def.photo ?? ['vs', 'toss', 'results', 'rewards', 'chest', 'search', 'create'].includes(def.id);
  const bg = def.bg === null ? '' : photo ? `<div class="bg ${def.sharp || hub ? 'sharp' : ''}" style="background-image:url(${PB.arena(ai, def.kind || 'court')})"></div><div class="wash ${def.wash || ''}"></div><div class="hatch"></div>` : `<div class="bg plain"></div><div class="hatch"></div>`;
  if (!chrome) return `<div class="scene ${def.cls || ''}">${bg}<main id="view" class="view full">${inner}</main></div>`;
  const claim = ['daily', 'weekly'].reduce((n, k) => n + S.quests[k].filter((q) => q[1] >= q[2] && !q[3]).length, 0);
  const lvl = PB.lv(), cur = PB.rankOf(lvl);
  const nav = `<nav class="topnav" aria-label="Main">${NAVB.map(([id, l]) => `<button class="${def.nav === id ? 'on' : ''}" data-go="${id}" ${id === 'hub' ? 'data-home' : ''}><span>${l}</span></button>`).join('')}</nav>`;
  const crumb = hub
    ? `<div class="brand"><i class="ball"></i><b>Pickleball</b><em>Heroes</em></div>`
    : `<button class="back" data-back aria-label="Back"><span>${ic('back')}<kbd>Esc</kbd></span></button><div class="crumb"><small>Pickleball Heroes</small><b>${esc(def.title || '')}</b></div>`;
  const top = `<header class="top">${crumb}${nav}<span class="sp"></span>
    ${K.coin(S.coins)}
    <button class="lvl" data-go="profile" aria-label="Profile">${K.rank(lvl, 48)}<span><b>${esc(S.look.name)}</b><small>${cur.n} · ${lvl.toFixed(2)}</small></span></button>
    <button class="ibtn" data-go="quests" aria-label="Quests">${ic('quests')}${K.badge(claim)}</button>
    <button class="ibtn" data-go="friends" aria-label="Friends">${ic('friends')}${K.badge(S.friends.requests.length)}</button>
    <button class="ibtn" data-go="gallery" aria-label="Gallery">${ic('camera')}</button>
    <button class="ibtn rae-ib" data-act="raeAsk" aria-label="Ask Coach Rae" title="Ask Coach Rae">${PB.raeFace ? `<img src="${PB.raeFace}" alt="">` : ic('help')}</button>
    <button class="ibtn" data-go="settings" aria-label="Settings">${ic('gear')}</button></header>`;
  const legend = `<footer class="legend">${hub ? '<span><kbd>←</kbd><kbd>→</kbd> Move</span><span><kbd>Enter</kbd> Select</span>' : '<span><kbd>Esc</kbd> Back</span><span><kbd>Enter</kbd> Select</span><span><kbd>Q</kbd><kbd>E</kbd> Switch tab</span>'}<span><kbd>M</kbd> Sound</span></footer>`;
  return `<div class="scene ${def.cls || ''}">${bg}${top}<main id="view" class="view">${inner}</main>${legend}</div>`;
};

PB.overlayWrap = (def, inner) => def.kind === 'modal'
  ? `<div class="scrim" data-close></div><div class="modal ${def.cls || ''}">${inner}</div>`
  : `<div class="scrim" data-close></div><aside class="sheet"><button class="ibtn x" data-close aria-label="Close">${ic('x')}</button>${inner}</aside>`;

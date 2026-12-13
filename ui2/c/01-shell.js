// ROUTE C · shell: slim top bar with a plum profile plate, a left text menu rail on every page, no footer.
const NAVC = [['hub', 'Home', 'home'], ['career', 'Career', 'career'], ['crew', 'Crew', 'crew'], ['locker', 'Locker', 'locker'], ['shop', 'Store', 'shop'], ['profile', 'Profile', 'user'], ['settings', 'Settings', 'gear'], ['howto', 'Tips', 'help']];

PB.shell = (def, inner, p) => {
  const chrome = def.chrome !== false;
  const photo = def.photo ?? ['vs', 'toss', 'results', 'rewards', 'chest', 'search'].includes(def.id);
  const bg = def.bg === null ? '' : `<div class="bgc"></div>${photo ? `<div class="bgphoto" style="background-image:url(${PB.arena(def.arena ?? PB.arenaIdx(), 'court')})"></div>` : ''}<div class="beam"></div>`;
  if (!chrome) return `<div class="scene ${def.cls || ''}">${bg}<main id="view" class="view full">${inner}</main></div>`;
  const claim = ['daily', 'weekly'].reduce((n, k) => n + S.quests[k].filter((q) => q[1] >= q[2] && !q[3]).length, 0);
  const lvl = PB.lv(), cur = PB.rankOf(lvl), tier = PB.tierOf();
  const top = `<header class="top"><button class="plate" data-go="profile" aria-label="Profile">${K.mono(S.look.name, 'sq')}<span class="pn"><b>${esc(S.look.name)}</b></span></button>
    <div class="lv"><b>LEVEL: ${lvl.toFixed(2)}</b><small>${cur.n}</small></div>
    <span class="sp"></span>
    ${K.coin(S.coins)}<i class="vr"></i>
    <button class="chip" data-go="season" aria-label="Season track"><b>S1</b><span>TIER ${tier}</span></button>
    <button class="ibtn" data-go="quests" aria-label="Quests">${ic('quests')}${K.badge(claim)}</button>
    <button class="ibtn" data-go="friends" aria-label="Friends">${ic('friends')}${K.badge(S.friends.requests.length)}</button>
    <button class="ibtn" data-go="gallery" aria-label="Gallery">${ic('camera')}</button>
    <button class="ibtn rae-ib" data-act="raeAsk" aria-label="Ask Coach Rae" title="Ask Coach Rae">${PB.raeFace ? `<img src="${PB.raeFace}" alt="">` : ic('help')}</button>
    <button class="ibtn" data-go="season" aria-label="Season">${ic('trophy')}</button></header>`;
  const crewReq = S.crew.requests.filter((r) => r.needsMe).length;
  const rail = `<nav class="rail" aria-label="Main">${NAVC.map(([id, l]) => `<button class="${def.nav === id ? 'on' : ''}" data-go="${id}" ${id === 'hub' ? 'data-home' : ''}>${l}${id === 'crew' ? K.badge(crewReq) : ''}</button>`).join('')}</nav>`;
  return `<div class="scene ${def.cls || ''}">${bg}${top}${rail}<main id="view" class="view">${inner}</main></div>`;
};

PB.overlayWrap = (def, inner) => def.kind === 'modal'
  ? `<div class="scrim" data-close></div><div class="modal ${def.cls || ''}">${inner}</div>`
  : `<div class="scrim" data-close></div><aside class="sheet"><button class="ibtn x" data-close aria-label="Close">${ic('x')}</button>${inner}</aside>`;

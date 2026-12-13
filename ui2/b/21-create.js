// ROUTE B · Create your player. A character-select: three short steps on the left, the live 3D athlete under broadcast light on the right.
let F_cm = null, F_turn = 0.35;
const F_STEPS = [['you', 'You'], ['face', 'Face & hair'], ['kit', 'Kit']];
const F_PIN = new Set(['top', 'shorts', 'paddle', 'headwear', 'glasses']);
const F_val = (k) => (F_PIN.has(k) ? PB.myLook()[k] : S.look[k]);
const F_DESC = { hand: { right: 'Right-handed', left: 'Left-handed' } };

const F_opt = (k, v, label, o = {}) => `<button class="fl-opt ${String(F_val(k)) === String(v) ? 'on' : ''}" data-act="fl_look" data-k="${k}" data-v="${v}" aria-pressed="${String(F_val(k)) === String(v)}"><span>${o.icon ? ic(o.icon) : ''}${label}${ic('check', 'ck')}</span></button>`;
const F_sw = (k, v, col, i, label) => {
  const n = parseInt(col.slice(1), 16), lum = (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255;
  const on = String(F_val(k)).toLowerCase() === String(v).toLowerCase();
  return `<button class="fl-sw ${on ? 'on' : ''} ${lum > 0.7 ? 'light' : ''}" style="--c:${col}" data-act="fl_look" data-k="${k}" data-v="${v}" aria-label="${label} ${i + 1}" aria-pressed="${on}">${ic('check')}</button>`;
};
const F_grp = (label, body, hint = '') => `<div class="fl-grp"><small>${label}${hint ? `<em>${hint}</em>` : ''}</small><div class="fl-row">${body}</div></div>`;
const F_look = () => ({ ...PB.spec('me'), name: S.look.name });
function F_sync() {
  PB.$$('[data-act="fl_look"]').forEach((el) => { const on = String(F_val(el.dataset.k)).toLowerCase() === el.dataset.v.toLowerCase(); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); });
  const l = S.look; const d = PB.$('#flDesc'); if (d) d.textContent = `${F_DESC.hand[l.hand]} · ${l.height} · ${l.build}`;
  const n = PB.$('#flNm'); if (n) n.textContent = l.name || 'PLAYER';
  const sh = PB.$('#flShirt'); if (sh) sh.textContent = l.name || 'PLAYER';
  if (F_cm) F_cm.set(F_look());
}
PB.act('fl_look', ({ k, v }) => { PB.acts.look({ k, v }); if (F_PIN.has(k)) S.pin[k] = S.look[k]; F_sync(); return false; });
PB.act('fl_rand', () => {
  const r = PB.pick, P = PB3D;
  const set = (k, v) => { PB.acts.look({ k, v: String(v) }); if (F_PIN.has(k)) S.pin[k] = S.look[k]; };
  set('skin', r([0, 1, 2, 3, 4, 5])); set('hair', r(['short', 'ponytail'])); set('hairColor', r(P.HAIR_COLORS)); set('headwear', r(['cap', 'visor', 'none']));
  set('glasses', r([true, false])); set('top', r(P.KIT_COLORS.filter((c) => c !== '#ffffff'))); set('shorts', r(['#1c2433', '#111111', '#ffffff', '#1e66f5'])); set('paddle', r(P.PADDLE_COLORS));
  set('height', r(['short', 'medium', 'tall'])); set('build', r(['slim', 'athletic', 'strong']));
  PB.toast('New look rolled. Tweak anything you like');
});

PB.screen('create', {
  title: 'Create your player', chrome: false, wash: 'create', arena: 5, kind: 'wide', sharp: true,
  enter() { if (!S.created) { S.tab.create = 'you'; F_PIN.forEach((k) => { S.pin[k] = S.look[k]; }); } },
  laws: [
    ['chunking', 'Fourteen choices are cut into three short steps: You, Face & hair, Kit. Each step fits on one screen with no scrolling.'],
    ['doherty', 'Every swatch and chip updates the 3D athlete in place the instant it is pressed. The model never reloads and keeps the angle you dragged it to.'],
    ['postel', 'Type your name in any case or with stray spaces; it is tidied into the shirt print as you type, and you see the result.'],
    ['tesler', '"Surprise me" rolls a complete look, so a player who just wants to play is one click and one Enter from the court.'],
    ['restorff', 'Only "Take the court" is orange. "Next step" is outlined so the one finishing action stays the loudest thing on screen.'],
    ['working', 'The choice you made is ticked and the live nameplate repeats name, hand and build, so nothing has to be remembered between steps.'],
  ],
  render() {
    const l = S.look, tab = PB.tab('create', 'you'), P = PB3D, ti = F_STEPS.findIndex((s) => s[0] === tab);
    if (F_cm) F_turn = F_cm.turn;
    const body = {
      you: `<div class="fl-grp"><small>Name <em>Any case works. It is printed on your shirt</em></small><input class="field" id="flName" name="player-name" data-input="nameinput" maxlength="12" autocomplete="off" spellcheck="false" placeholder="YOUR NAME" value="${esc(l.name)}"></div>
        ${F_grp('Plays', F_opt('hand', 'right', 'Right-handed') + F_opt('hand', 'left', 'Left-handed'))}
        ${F_grp('Height', ['short', 'medium', 'tall'].map((h) => F_opt('height', h, h)).join(''), 'Look only')}
        ${F_grp('Build', ['slim', 'athletic', 'strong'].map((h) => F_opt('build', h, h)).join(''), 'Look only. Never changes your stats')}`,
      face: `${F_grp('Skin tone', P.SKIN_TONES.map((c, i) => F_sw('skin', String(i), c, i, 'Skin tone')).join(''))}
        ${F_grp('Hair', F_opt('hair', 'short', 'Short') + F_opt('hair', 'ponytail', 'Ponytail') + '<span class="fl-gap"></span>' + P.HAIR_COLORS.map((c, i) => F_sw('hairColor', c, c, i, 'Hair colour')).join(''))}
        ${F_grp('Headwear', F_opt('headwear', 'cap', 'Cap') + F_opt('headwear', 'visor', 'Visor') + F_opt('headwear', 'none', 'None'))}
        ${F_grp('Sunglasses', F_opt('glasses', 'false', 'Off') + F_opt('glasses', 'true', 'On'))}`,
      kit: `${F_grp('Shirt colour', P.KIT_COLORS.map((c, i) => F_sw('top', c, c, i, 'Shirt colour')).join(''))}
        ${F_grp('Shorts colour', P.KIT_COLORS.map((c, i) => F_sw('shorts', c, c, i, 'Shorts colour')).join(''))}
        ${F_grp('Paddle colour', P.PADDLE_COLORS.map((c, i) => F_sw('paddle', c, c, i, 'Paddle colour')).join(''))}
        <p class="fl-note">${ic('info')}<span>${S.created ? 'Gear you wear in the Locker still adds its stats. These colours are how it looks.' : 'Everything here is how you look. It never changes your stats.'}</span></p>`,
    }[tab];
    const last = ti === F_STEPS.length - 1, next = F_STEPS[ti + 1];
    return `<div class="flc">
      ${F_top('New player', 'Pickleball Heroes')}
      <div class="flc-l">
        ${K.ribbon('Create your player', `Step ${ti + 1} of ${F_STEPS.length}`)}
        <div class="flc-tabs">${K.tabs(F_STEPS.map((s) => [s[0], s[1]]), tab)}<button class="fl-opt rnd" data-act="fl_rand"><span>${ic('swap')}Surprise me</span></button></div>
        ${K.panel(F_STEPS[ti][1], body, { cls: 'flc-p', aside: F_pips(ti, F_STEPS.length) })}
      </div>
      <div class="flc-r"><i class="fl-beam"></i><i class="fl-pool"></i><canvas id="flcv" aria-label="Your athlete. Drag to turn."></canvas>
        <div class="flc-bug"><i class="n">7</i><span><b id="flNm">${esc(l.name || 'PLAYER')}</b><small id="flDesc">${F_DESC.hand[l.hand]} · ${l.height} · ${l.build}</small></span></div>
        <div class="flc-drag">${ic('swap')}<span>Drag to turn</span></div>
      </div>
      <div class="flc-act">${last ? '' : K.btn(`Next: ${next[1]}`, { k: 'sec', size: 'lg', act: 'tab', v: next[0], d: { s: 'create' } })}${S.created ? K.btn('Save look', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true }) : K.btn('Take the court', { k: 'pri', size: 'lg', icon: 'play', act: 'created', primary: true })}</div>
      ${F_legend([['Q+E', 'Switch step'], ['Enter', 'Take the court'], ['Esc', 'Back'], ['M', 'Sound']])}
    </div>`;
  },
  after(el) {
    F_cm = PB.mount3D('#flcv', F_look(), { view: 'full', pose: 'ready', turn: F_turn });
    const f = PB.$('#flName'); if (f) f.addEventListener('input', () => setTimeout(F_sync, 0));
    if (f) f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { f.blur(); e.stopPropagation(); } });
  },
  leave() { F_cm = null; },
});

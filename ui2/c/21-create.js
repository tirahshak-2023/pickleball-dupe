// ROUTE C · Create your player. The live 3D athlete is small, on a dark stage; three short steps on the right.
let F_cm = null, F_turn = 0.4;
const F_STEPS = [['you', 'You'], ['face', 'Face & hair'], ['kit', 'Kit']];
const F_val = (k) => (F_PINSLOT[k] ? PB.myLook()[k] : S.look[k]);
const F_HAND = { right: 'Right-handed', left: 'Left-handed' };

const F_copt = (k, v, label) => { const on = String(F_val(k)) === String(v); return `<button class="fl-chip ${on ? 'on' : ''}" data-act="fl_look" data-k="${k}" data-v="${v}" aria-pressed="${on}"><span>${label}</span></button>`; };
const F_csw = (k, v, i, label, col = v) => {
  const on = String(F_val(k)).toLowerCase() === String(v).toLowerCase();
  const n = parseInt(col.slice(1), 16), lum = (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255;
  return `<button class="fl-sw ${on ? 'on' : ''} ${lum > 0.7 ? 'light' : ''}" style="--c:${col}" data-act="fl_look" data-k="${k}" data-v="${v}" aria-label="${label} ${i + 1}" aria-pressed="${on}">${ic('check')}</button>`;
};
const F_cgrp = (label, body, hint = '') => `<div class="fl-grp"><small>${label}${hint ? `<em>${hint}</em>` : ''}</small><div class="fl-row">${body}</div></div>`;
const F_cspec = () => ({ ...PB.spec('me'), name: S.look.name });

function F_csync() {
  PB.$$('[data-act="fl_look"]').forEach((el) => {
    const v = el.dataset.v, cur = String(F_val(el.dataset.k));
    const on = el.classList.contains('fl-sw') ? cur.toLowerCase() === v.toLowerCase() : cur === v;
    el.classList.toggle('on', on); el.setAttribute('aria-pressed', on);
  });
  const l = S.look, n = PB.$('#flNm'); if (n) n.textContent = l.name || 'PLAYER';
  const d = PB.$('#flDesc'); if (d) d.textContent = `${F_HAND[l.hand]} · ${l.height} · ${l.build}`;
  if (F_cm) F_cm.set(F_cspec());
}
PB.act('fl_look', ({ k, v }) => {
  PB.acts.look({ k, v });
  if (F_PINSLOT[k]) S.fl.pin[k] = { v: S.look[k], eq: S.equipped[F_PINSLOT[k]] };
  F_csync(); return false;
});
PB.act('fl_rand', () => {
  const r = PB.pick, P = PB3D, set = (k, v) => PB.acts.fl_look({ k, v: String(v) });
  set('skin', r([0, 1, 2, 3, 4, 5])); set('hair', r(['short', 'ponytail'])); set('hairColor', r(P.HAIR_COLORS)); set('headwear', r(['cap', 'visor', 'none']));
  set('glasses', r([true, false])); set('top', r(P.KIT_COLORS.filter((c) => c !== '#ffffff'))); set('paddle', r(P.PADDLE_COLORS));
  set('height', r(['short', 'medium', 'tall'])); set('build', r(['slim', 'athletic', 'strong']));
  PB.toast('New look. Tweak anything you like'); return false;
});

PB.screen('create', {
  title: 'Create your player', chrome: false, photo: false, cls: 'flc-scene',
  esc() { if (S.created) PB.back(); },
  enter() { if (!S.created) S.tab.create = 'you'; },
  laws: [
    ['chunking', 'Fourteen choices are cut into three short steps: You, Face & hair, Kit. Each fits one screen with no scrolling.'],
    ['doherty', 'Every chip and swatch updates the live athlete the instant it is pressed. The model never reloads and keeps the angle you dragged it to.'],
    ['postel', 'Type the name in any case with stray spaces; it is tidied into upper case as you type and shown under the athlete.'],
    ['tesler', '"Surprise me" rolls a complete look, so a player who just wants to play is one press and one Enter from the court.'],
    ['restorff', 'Only the teal button finishes the screen. "Next" is outlined, so the one finishing action stays the loudest thing on the page.'],
    ['working', 'The chosen option is lit and ticked, and the nameplate repeats name, hand and build, so nothing has to be remembered between steps.'],
  ],
  render() {
    const l = S.look, tab = PB.tab('create', 'you'), P = PB3D, ti = F_STEPS.findIndex((s) => s[0] === tab), last = ti === F_STEPS.length - 1;
    if (F_cm) F_turn = F_cm.turn;
    const body = {
      you: `<div class="fl-grp"><small>Name<em>Any case works</em></small><input class="field" id="flName" name="player-name" data-input="nameinput" maxlength="12" autocomplete="off" spellcheck="false" placeholder="YOUR NAME" value="${esc(l.name)}"></div>
        ${F_cgrp('Plays', F_copt('hand', 'right', 'Right-handed') + F_copt('hand', 'left', 'Left-handed'))}
        ${F_cgrp('Height', ['short', 'medium', 'tall'].map((h) => F_copt('height', h, h)).join(''), 'Look only')}
        ${F_cgrp('Build', ['slim', 'athletic', 'strong'].map((h) => F_copt('build', h, h)).join(''), 'Look only')}`,
      face: `${F_cgrp('Skin tone', P.SKIN_TONES.map((c, i) => F_csw('skin', String(i), i, 'Skin tone', c)).join(''))}
        ${F_cgrp('Hair', F_copt('hair', 'short', 'Short') + F_copt('hair', 'ponytail', 'Ponytail') + '<i class="fl-gap"></i>' + P.HAIR_COLORS.map((c, i) => F_csw('hairColor', c, i, 'Hair colour')).join(''))}
        ${F_cgrp('Headwear', F_copt('headwear', 'cap', 'Cap') + F_copt('headwear', 'visor', 'Visor') + F_copt('headwear', 'none', 'None'))}
        ${F_cgrp('Sunglasses', F_copt('glasses', 'false', 'Off') + F_copt('glasses', 'true', 'On'))}`,
      kit: `${F_cgrp('Shirt colour', P.KIT_COLORS.map((c, i) => F_csw('top', c, i, 'Shirt colour')).join(''))}
        ${F_cgrp('Paddle colour', P.PADDLE_COLORS.map((c, i) => F_csw('paddle', c, i, 'Paddle colour')).join(''))}
        <p class="fl-note">${ic('info')}<span>${S.created ? 'Gear you wear in the Locker still adds its stats. These colours are only how it looks.' : 'Everything here is how you look. It never changes your stats.'}</span></p>`,
    }[tab];
    return `<div class="flc">
      <div class="flc-head">${K.ribbon('Create your player', `Step ${ti + 1} of ${F_STEPS.length}`)}${S.created ? `<div class="flc-back">${K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true })}</div>` : ''}</div>
      <section class="flc-stage" aria-label="Your athlete">
        <i class="flc-pool"></i><i class="flc-beamc"></i>
        <canvas id="flcv" aria-label="Your athlete. Drag to turn."></canvas>
        <div class="flc-plate"><b id="flNm">${esc(l.name || 'PLAYER')}</b><small id="flDesc">${F_HAND[l.hand]} · ${l.height} · ${l.build}</small></div>
        <span class="flc-drag">${ic('swap')}Drag to turn</span>
      </section>
      <section class="flc-side">
        ${K.tabs(F_STEPS.map((s) => [s[0], s[1]]), tab)}
        <div class="flc-body">${body}</div>
      </section>
      <div class="flc-act">${K.btn('Surprise me', { k: 'ghost', size: 'sm', icon: 'swap', act: 'fl_rand' })}<span class="sp"></span>${last ? '' : K.btn(`Next: ${F_STEPS[ti + 1][1]}`, { k: 'ghost', size: 'lg', act: 'tab', d: { s: 'create', v: F_STEPS[ti + 1][0] } })}${S.created ? K.btn('Save look', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true }) : K.btn('Take the court', { k: 'pri', size: 'lg', icon: 'play', act: 'created', primary: true })}</div>
    </div>`;
  },
  after() {
    F_cm = PB.mount3D('#flcv', F_cspec(), { view: 'full', pose: 'ready', turn: F_turn });
    const f = PB.$('#flName');
    if (f) { f.addEventListener('input', () => setTimeout(F_csync, 0)); f.addEventListener('keydown', (e) => { if (e.key === 'Enter') { f.blur(); e.stopPropagation(); } }); }
  },
  leave() { F_cm = null; },
});

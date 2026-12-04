// In-match energy meters (scorebug) and the food/first-aid bar shown
// between points. Keys 1–4 or a tap use an item.
import { FUEL, FUEL_ORDER, FUEL_PER_MATCH } from './stamina.js';

export const FUEL_ICONS = {
  banana: '<svg viewBox="0 0 24 24"><path d="M5 15c4 4 11 3 14-4 .6-1.4.8-3 .6-4.4l1.4-1.4-1.6-.6C19 8 17 12 12 13.4 9 14.2 6.6 14 5 15z" fill="#ffd23f" stroke="#7a5a00" stroke-width="1"/></svg>',
  drink: '<svg viewBox="0 0 24 24"><path d="M8 3h8l-1 3h-6zM7 7h10l-1 14H8z" fill="#4fb3ff" stroke="#0d2f4c" stroke-width="1"/><path d="M8 12h8" stroke="#fff" stroke-width="1.4"/></svg>',
  shake: '<svg viewBox="0 0 24 24"><path d="M7 6h10l-1.5 15h-7z" fill="#f4e3c3" stroke="#6b4a2b" stroke-width="1"/><path d="M6 4h12v2H6zM13 1l-1 3" stroke="#6b4a2b" stroke-width="1.4" fill="#d9f23a"/></svg>',
  tape: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#ff5a7a" stroke="#7a1028" stroke-width="1"/><circle cx="12" cy="12" r="3.2" fill="#1b1f24"/><path d="M19 15l3 6" stroke="#ff5a7a" stroke-width="3"/></svg>',
};

let built = false;
let lastKey = '';

function build(onUse) {
  for (const side of ['near', 'far']) {
    const row = document.getElementById(`sb-${side}`);
    if (row && !row.querySelector('.en')) {
      const en = document.createElement('i');
      en.className = 'en';
      en.title = 'Energy';
      en.innerHTML = '<i></i>';
      row.appendChild(en);
    }
  }
  const hud = document.getElementById('hud');
  if (hud && !document.getElementById('fuel')) {
    const bar = document.createElement('div');
    bar.id = 'fuel';
    bar.innerHTML = '<span class="fu-label">Fuel</span>' + FUEL_ORDER.map((id, i) =>
      `<button data-fuel="${id}" title="${FUEL[id].name}: ${FUEL[id].blurb}"><span class="ic">${FUEL_ICONS[id]}</span><kbd>${i + 1}</kbd><b></b></button>`).join('');
    bar.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-fuel]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      onUse(b.dataset.fuel);
    });
    hud.appendChild(bar);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i >= 0 && document.body.classList.contains('fuel-open')) onUse(FUEL_ORDER[i]);
    });
  }
  built = true;
}

export function updateStaminaHud(game, playing, onUse) {
  if (!built) build(onUse);
  for (const side of ['near', 'far']) {
    const a = game[side];
    const fill = document.querySelector(`#sb-${side} .en > i`);
    if (!fill || !a) continue;
    const e = a.energy ?? 1;
    fill.style.width = `${Math.round(e * 100)}%`;
    fill.parentElement.classList.toggle('low', e < 0.35);
    fill.parentElement.classList.toggle('tweak', !!a.tweaked);
  }
  const open = playing && !game.online && !game.autoplay && game.state === 'dead' && !game.between?.ceremony &&
    game.shot?.kind !== 'closeup' && game.between?.phase !== 'react' && game.between?.phase !== 'toss' &&
    game.fuelUsed < FUEL_PER_MATCH && FUEL_ORDER.some((id) => (game.fuel?.[id] || 0) > 0);
  document.body.classList.toggle('fuel-open', open);
  if (!open) return;
  const key = FUEL_ORDER.map((id) => game.fuel[id] || 0).join() + game.fuelUsed + (game.near.tweaked ? 't' : '');
  if (key === lastKey) return;
  lastKey = key;
  for (const b of document.querySelectorAll('#fuel [data-fuel]')) {
    const n = game.fuel[b.dataset.fuel] || 0;
    b.querySelector('b').textContent = n;
    b.disabled = n <= 0 || (b.dataset.fuel === 'tape' && !game.near.tweaked);
  }
  document.querySelector("#fuel .fu-label").textContent = `Fuel ${FUEL_PER_MATCH - game.fuelUsed} left`;
}

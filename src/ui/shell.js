// App-shell helpers that live outside any one screen: the toast, the confirm
// dialog, the character creator form and the loading-screen tips.
import { SKIN_TONES, HAIR_COLORS, HAIR_STYLES, HEADWEAR, KIT_COLORS, PADDLE_COLORS } from '../looks.js';
export { esc, COIN } from './kit.js';

const $ = (id) => document.getElementById(id);

export const TIPS = [
  'Let the <b>return</b> and the <b>third shot</b> bounce. Volley either one and it\'s a fault.',
  'Never volley with a foot in the <b>kitchen</b>. If your momentum carries you in after a volley, it\'s still a fault.',
  '<b>Soft</b> (E) is your dink, drop and reset. Keep it low and make them hit up.',
  'Facing a drive at the line? <b>Soft</b> takes the pace off and blocks it into the kitchen.',
  'Attack (<b>Shift</b>) balls above the net. Attack a low ball and it finds the tape or sails long.',
  'Only the <b>serving side</b> scores. Win a rally on their serve for a side out. In doubles, both opponents serve first.',
  'Third shot? <b>Drop</b> it into the kitchen and follow it in.',
  'Caught in the transition zone? <b>Reset</b>, don\'t swing.',
  'The umpire spins the coin before every match. Win the call and choose to <b>serve</b>, <b>receive</b>, pick an <b>end</b>, or <b>defer</b>.',
  'Each team has <b>one timeout</b> per game. Call it from the pause menu between points.',
  'Only <b>Online ranked</b> matches and <b>Crew battles</b> move your Level. Quick Play is practice.',
  'Ranked wins drop <b>chests</b>. Start one unlocking before you play your next match.',
  'Quests reward <b>variety</b>: a third-shot drop, a long rally, an Erne. Read them before you play.',
  'In <b>Career</b> your week is yours to plan. Rest is part of training.',
  'Press <b>C</b> during play to switch between broadcast, player and high cameras.',
];

export function confirmBox({ title, html, ok = 'OK', cancel = 'CANCEL', onOk, onCancel }) {
  const box = $('confirm');
  $('confirm-title').textContent = title;
  $('confirm-text').innerHTML = html;
  const yes = $('confirm-ok'), no = $('confirm-cancel');
  yes.textContent = ok;
  no.textContent = cancel;
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); onCancel?.(); } };
  const close = () => { box.classList.remove('show'); yes.onclick = null; no.onclick = null; window.removeEventListener('keydown', key); };
  window.addEventListener('keydown', key);
  yes.onclick = () => { close(); onOk?.(); };
  no.onclick = () => { close(); onCancel?.(); };
  box.onclick = (e) => { if (e.target === box) { close(); onCancel?.(); } };
  box.classList.add('show');
  setTimeout(() => yes.focus({ preventScroll: true }), 30);
}

export function toast(html, ms = 2600) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

// The character creator form (the 3D player beside it is the live preview).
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

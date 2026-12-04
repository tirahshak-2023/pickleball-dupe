// Turns a character look (from the creator or a rival) plus equipped gear
// into the kit the 3D athlete is built from.
import { BY_ID } from './gear.js';

export const SKIN_TONES = ['#f3cfb3', '#e2b08a', '#c98e66', '#a86d4a', '#7f4d31', '#5b3522'];
export const HAIR_COLORS = ['#0f0c0a', '#2b1d14', '#5a3a22', '#8a5a2b', '#c8a060', '#e8d08a', '#9b9b9b', '#b8452a'];
export const HAIR_STYLES = { short: 'Short', ponytail: 'Ponytail' };
export const HEADWEAR = { cap: 'Cap', visor: 'Visor', none: 'None' };
export const KIT_COLORS = ['#e2432a', '#ff8c42', '#ffd23f', '#3b8f5a', '#14a39a', '#1e66f5', '#6b4bd8', '#ff6b9a', '#ffffff', '#1c2433', '#111111', '#7a1e2c'];
export const PADDLE_COLORS = ['#d9f23a', '#ff5a36', '#2c8ff0', '#ff2d55', '#58e1ff', '#d4af37', '#7c4dff', '#1b1f24'];

const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
const contrast = (hex) => (lum(hex) > 0.6 ? '#1c2433' : '#ffffff');
const darker = (hex, f = 0.35) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => Math.round(((n >> s) & 255) * f).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
};

// look: { skin, hair, hairColor, headwear, glasses, top, shorts, shoes, paddle }
export function kitFromLook(look, { name = 'YOU', number = '7', brand = 'VOLT', equipped = {} } = {}) {
  const kitItem = BY_ID[equipped.kit];
  const paddleItem = BY_ID[equipped.paddle];
  const shoeItem = BY_ID[equipped.shoes];
  const shirt = kitItem ? kitItem.colors[0] : look.top;
  const shorts = kitItem ? kitItem.colors[1] : look.shorts;
  const skin = typeof look.skin === 'number' ? SKIN_TONES[look.skin] || SKIN_TONES[2] : look.skin;
  const headwear = look.headwear || (look.hair === 'ponytail' ? 'visor' : 'cap');
  const paddle = paddleItem ? paddleItem.color : look.paddle;
  const shoe = shoeItem ? shoeItem.color : look.shoes || '#f4f4f0';
  return {
    name: String(name).toUpperCase().slice(0, 12), number, brand: paddleItem ? paddleItem.name.split(' ')[0].toUpperCase() : brand,
    skin, shirt, accent: contrast(shirt), shorts,
    shoe, sole: shoe === '#f4f4f0' || shoe === '#ffffff' ? shirt : darker(shoe, 0.6), sock: '#ffffff',
    hair: look.hairColor, hat: headwear === 'visor' ? '#ffffff' : shorts, headwear,
    paddleA: paddle, paddleB: darker(paddle, 0.25), glasses: !!look.glasses,
    ponytail: look.hair === 'ponytail' || look.hair === 'bun',
    lefty: look.hand === 'left' || look.lefty === true,
    height: ['short', 'tall'].includes(look.height) ? look.height : 'medium',
    build: ['slim', 'strong'].includes(look.build) ? look.build : 'athletic',
  };
}

// Two shirts that read as the same colour on court: the rival changes into an away kit.
const AWAY = ['#1e66f5', '#f2f2f2', '#13a39a', '#f2c14e', '#7a4fd6', '#20262e', '#e2432a', '#ff7aa8'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => { const [x, y] = [rgb(a), rgb(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
export function avoidClash(kit, other) {
  if (!/^#[0-9a-f]{6}$/i.test(kit.shirt || '') || !/^#[0-9a-f]{6}$/i.test(other.shirt || '') || dist(kit.shirt, other.shirt) > 120) return kit;
  const shirt = AWAY.reduce((best, c) => (dist(c, other.shirt) > dist(best, other.shirt) ? c : best), AWAY[0]);
  return { ...kit, shirt, accent: contrast(shirt) };
}

export function rivalKit(rival, number = '3') {
  const short = rival.name.replace(/".*?"\s*/, '').split(' ').pop();
  return kitFromLook({ ...rival.look, glasses: rival.style === 'counter' }, { name: short, number, brand: 'APEX' });
}

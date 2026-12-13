// Rival looks copied from the old root src/career.js (not present in example 2) so the portrait bundle can still be rebuilt.
const L = (skin, hair, hairColor, top, shorts, paddle) => ({ skin, hair, hairColor, top, shorts, shoes: '#f4f4f0', paddle, build: 1 });

export const RIVALS = {
  'max-keller': { name: 'Max Keller', from: 'Denver, USA', style: 'allround', level: 'easy', look: L(1, 'short', '#6b4a2e', '#3b8f5a', '#20262e', '#c9a26b') },
  'priya-nair': { name: 'Priya Nair', from: 'Kochi, India', style: 'dinker', level: 'easy', look: L(3, 'ponytail', '#1a1210', '#f2c14e', '#1c2433', '#ff7a45') },
  'tom-oduya': { name: 'Tom Oduya', from: 'Lagos, Nigeria', style: 'banger', level: 'easy', look: L(5, 'buzz', '#120c08', '#1e66f5', '#f2f2f2', '#2f3a48') },
  'lena-voss': { name: 'Lena Voss', from: 'Hamburg, Germany', style: 'lobber', level: 'medium', look: L(0, 'ponytail', '#d9b46a', '#ffffff', '#2b2d42', '#9fe0d0') },
  'diego-ramos': { name: 'Diego Ramos', from: 'Seville, Spain', style: 'counter', level: 'medium', look: L(2, 'curly', '#22160f', '#c0392b', '#111111', '#e8d34a') },
  'aiko-tanaka': { name: 'Aiko Tanaka', from: 'Osaka, Japan', style: 'dinker', level: 'medium', look: L(1, 'bob', '#0d0b0a', '#ff6b9a', '#f2f2f2', '#7c4dff') },
  'sam-carter': { name: 'Sam Carter', from: 'Austin, USA', style: 'banger', level: 'medium', look: L(1, 'short', '#8a5a2b', '#ff6b35', '#2b2d42', '#ff2d55') },
  'noor-haddad': { name: 'Noor Haddad', from: 'Amman, Jordan', style: 'allround', level: 'medium', look: L(3, 'bun', '#1a1210', '#00a6a6', '#1c2433', '#58e1ff') },
  'ben-whitlock': { name: 'Ben Whitlock', from: 'Brisbane, Australia', style: 'lobber', level: 'hard', look: L(0, 'short', '#c8a060', '#ffd23f', '#1c2433', '#1b1f24') },
  'mia-santos': { name: 'Mia Santos', from: 'Rio, Brazil', style: 'counter', level: 'hard', look: L(3, 'ponytail', '#2a1a10', '#00b050', '#ffd23f', '#d4af37') },
  'kwame-mensah': { name: 'Kwame Mensah', from: 'Accra, Ghana', style: 'banger', level: 'hard', look: L(5, 'buzz', '#120c08', '#111827', '#d9f23a', '#ff2d55') },
  'sofia-rossi': { name: 'Sofia Rossi', from: 'Milan, Italy', style: 'dinker', level: 'hard', look: L(1, 'bun', '#3a2416', '#1e3a8a', '#f2f2f2', '#d4af37') },
  'jake-hollis': { name: 'Jake Hollis', from: 'Naples, USA', style: 'allround', level: 'pro', look: L(1, 'short', '#5a3a22', '#e2432a', '#111111', '#58e1ff') },
  'anna-lindqvist': { name: 'Anna Lindqvist', from: 'Stockholm, Sweden', style: 'counter', level: 'pro', look: L(0, 'ponytail', '#e8d08a', '#f2f2f2', '#1e66f5', '#ff2d55') },
  'raj-mehta': { name: 'Raj Mehta', from: 'Mumbai, India', style: 'banger', level: 'pro', look: L(3, 'short', '#0d0b0a', '#ff9933', '#1c2433', '#1b1f24') },
  'the-wall': { name: 'Marcus "The Wall" Bell', from: 'Chicago, USA', style: 'dinker', level: 'pro', look: L(4, 'buzz', '#120c08', '#111111', '#d4af37', '#d4af37') },
};
// About a third of the tour plays left-handed; bodies vary (look only).
Object.values(RIVALS).forEach((r, i) => Object.assign(r.look, {
  lefty: i % 3 === 1,
  height: ['medium', 'tall', 'short', 'medium', 'tall'][i % 5],
  build: ['athletic', 'strong', 'slim', 'athletic'][i % 4],
}));

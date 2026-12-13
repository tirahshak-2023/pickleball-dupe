// Shared game content for both UI routes. Pure data: no markup here.
// Cast = the game's own 16 tour players (PB3D.RIVALS), so every face in the UI is a real in-game athlete.
const D = (() => {
  const RV = PB3D.RIVALS;
  const rid = Object.keys(RV);

  // Everything below comes from the game's own tables (window.PBGame.meta), in the shapes the screens read.
  const G = window.PBGame, M = G.meta;
  const RANK_COL = ['#c98a4b', '#8fa3b8', '#3fb6ff', '#35d38a', '#ffb62e', '#a45bff', '#ff5a8a', '#ff7a2b'];
  const RANKS = M.rating.RANKS.map((r, i) => ({ id: r.id, n: r.name, min: r.min, col: RANK_COL[i] }));

  // Eight arenas, opened by the best Level reached. Pictures only (no venue names): `n` is a plain description.
  const ARENA_ART = [
    ['backyard', 'Backyard Dusk', 'Warm light, quiet street'], ['park', 'Park Courts', 'Morning sun, open air'],
    ['hall', 'Community Hall', 'Indoors, echoing and bright'], ['members', "Members' Club", 'Sun, sand and sea air'],
    ['city', 'City Square', 'Floodlights over the square'], ['regional', 'Regional Arena', 'Harbour stands at sunset'],
    ['national', 'National Stadium', 'Full stands, evening light'], ['champ', 'Championship Court', 'Night final, every seat taken'],
  ];
  const ARENAS = M.arenas.ARENAS.map((a, i) => ({ id: ARENA_ART[i][0], key: a.id, n: ARENA_ART[i][1], mood: ARENA_ART[i][2], min: a.minLevel, gearTier: a.gearTier, a: a.theme.primary, b: a.theme.secondary }));

  const RARITY_COL = { common: '#c98a4b', rare: '#3f8cff', epic: '#a45bff', legendary: '#ffb62e' };
  const RARITY = Object.fromEntries(['common', 'rare', 'epic', 'legendary'].map((k) => [k, {
    n: k[0].toUpperCase() + k.slice(1), col: RARITY_COL[k], h: M.economy.CHESTS.hours[k], price: M.economy.STORE.chestPrice[k] || 0, item: M.economy.ITEM_PRICE[k],
  }]));

  const SLOTS = Object.fromEntries(M.gear.SLOT_ORDER.map((k) => [k, M.gear.SLOTS[k].name]));
  // The gear catalogue: { id, name, slot, rar, tier, fx, price, look, blurb, g (the game's item) }
  const lookOf = (g) => g.slot === 'paddle' ? { paddle: g.color } : g.slot === 'shoes' ? { shoes: g.color }
    : g.slot === 'kit' ? { top: g.colors[0], shorts: g.colors[1] } : g.slot === 'head' ? { headwear: g.headwear } : g.slot === 'eyes' ? { glasses: true } : {};
  const GEAR = M.gear.CATALOG.map((g) => ({
    id: g.id, name: g.name, slot: g.slot, rar: g.rarity, tier: M.gear.RARITY[g.rarity]?.tier ?? 1,
    fx: g.cosmetic ? 'Look only' : (M.gear.effectText(g) || 'Look only'), price: M.gear.priceOf(g), look: lookOf(g), blurb: g.blurb, g,
  }));
  const GBY = Object.fromEntries(GEAR.map((g) => [g.id, g]));

  const FORMATS = [['singles', 'Singles', '1 v 1'], ['doubles', 'Doubles', '2 v 2'], ['mixed', 'Mixed doubles', '2 v 2 · one of each']];
  const LENGTHS = [[5, 'Quick game to 5', 'Win by 2'], [11, 'One game to 11', 'Win by 2'], [3, 'Best of 3', 'Games to 11']];
  const STYLES = { allround: ['All-rounder', 'No obvious weakness'], banger: ['Banger', 'Drives everything hard and low'], dinker: ['Dinker', 'Lives at the kitchen'], lobber: ['Lobber', 'Pushes you back with lobs'], counter: ['Counter-puncher', 'Turns your pace against you'] };
  const SHOTS = [['drive', 'J', 'Drive', 'Flat and fast'], ['soft', 'K', 'Soft', 'Dink, drop, reset'], ['lob', 'L', 'Lob', 'High and deep'], ['chop', 'I', 'Chop', 'Slice and bite']];
  const GESTURES = [['clap', 'Clap'], ['thumb', 'Thumbs up'], ['gg', 'Good game'], ['sorry', 'Sorry']];
  const TOSS_CHOICES = [['serve', 'Serve', 'Start with the ball'], ['receive', 'Receive', 'Let them serve first'], ['side', 'Pick a side', 'Sun and wind decide'], ['defer', 'Defer', 'Hand the choice to them']];

  const QUESTS = { daily: [], weekly: [] };
  // Free season track: { t, c: coins, ch: chest, item }
  const TRACK = M.season.TRACK.map((x) => ({ t: x.tier, need: x.need, c: x.reward.coins, ch: x.reward.chest, item: x.reward.item ? 'season' : undefined }));
  // the season's own Legendary piece: the real id is filled in by state.js once the season is known
  const tierNeed = (t) => (t <= 0 ? 0 : TRACK[Math.min(t, TRACK.length) - 1].need);

  // Cast
  const person = (id, extra = {}) => ({ id, name: RV[id].name, from: RV[id].from, style: RV[id].style, ...extra });
  const FRIENDS = [
    person('mia-santos', { status: 'Online', level: 4.9, note: 'Plays ranked doubles' }),
    person('tom-oduya', { status: 'In a match', level: 3.6, note: 'Quick Play · Singles' }),
    person('aiko-tanaka', { status: 'Online', level: 4.2, note: 'Looking for a partner' }),
    person('ben-whitlock', { status: 'Offline', level: 5.3, note: 'Seen 2 days ago' }),
    person('noor-haddad', { status: 'Offline', level: 4.4, note: 'Seen 5 hours ago' }),
    person('max-keller', { status: 'Online', level: 3.2, note: 'In the Crew lobby' }),
  ];
  const REQUESTS = [person('sofia-rossi', { level: 4.6, note: 'Wants to follow you' }), person('raj-mehta', { level: 5.6, note: 'Wants to follow you' })];

  const CREW = {
    name: 'Kitchen Rockets', tag: 'KRK', a: '#ff5a36', b: '#ffd23f', cup: 14, rank: 'Gold II', treasury: 3450,
    roles: ['Captain', 'Vice Captain', 'Treasurer', 'Coach', 'Analyst', 'Member'],
    members: [
      { id: 'mia-santos', roles: ['Captain'], level: 4.9, last: 'Online' },
      { id: 'noor-haddad', roles: ['Vice Captain', 'Analyst'], level: 4.4, last: '5 h ago' },
      { id: 'aiko-tanaka', roles: ['Member'], level: 4.2, last: 'Online' },
      { id: 'ben-whitlock', roles: ['Coach'], level: 5.3, last: '2 d ago' },
      { id: 'max-keller', roles: ['Member'], level: 3.2, last: 'Online' },
      { id: 'tom-oduya', roles: ['Member'], level: 3.6, last: 'In a match' },
      { id: 'priya-nair', roles: ['Member'], level: 3.1, last: '1 d ago' },
      { id: 'lena-voss', roles: ['Member'], level: 4.0, last: 'Online' },
      { id: 'diego-ramos', roles: ['Member'], level: 3.9, last: '3 h ago' },
      { id: 'sam-carter', roles: ['Member'], level: 3.7, last: '1 d ago' },
      { id: 'sofia-rossi', roles: ['Member'], level: 4.6, last: '6 h ago' },
      { id: 'jake-hollis', roles: ['Member'], level: 5.8, last: '4 d ago' },
      { id: 'kwame-mensah', roles: ['Member'], level: 5.1, last: 'Online' },
      { id: 'anna-lindqvist', roles: ['Member'], level: 6.0, last: '2 d ago' },
      { id: 'raj-mehta', roles: ['Member'], level: 5.6, last: '9 h ago' },
    ],
    battles: [
      { vs: 'Dink Dynasty', when: 'Sat 18:00–20:00', state: 'Scheduled', fmt: 'Doubles · best of 5 pairs' },
      { vs: 'Third Shot Society', when: 'Window agreed: Sun morning', state: 'Awaiting time', fmt: 'Singles · 4 members' },
      { vs: 'Volley Llamas', when: 'Last Tue', state: 'Won 3–1', fmt: 'Mixed · 4 members' },
    ],
    requests: [
      { id: 1, why: 'Season banner colours', amt: 300, by: 'Captain Mia', signed: ['Mia'] },
      { id: 2, why: 'Practice court week', amt: 600, by: 'Coach Ben', signed: ['Mia'] },
    ],
  };

  // (the prototype's Career tables lived here: the Career screens read the real career, src/career)
  // The Academy's real lesson (src/tutorial.js): nine ball-machine drills, then a real point, played in one go.
  const DRILLS = [
    ['Drive', 'Hit 3 deep drives'], ['Dink', 'Dink 3 into their kitchen'], ['Third-shot drop', 'Drop it softly into the kitchen'], ['Put-away', 'Finish a high ball'],
    ['Block and reset', 'Block a hard ball back into the kitchen'], ['Footwork', 'Get to the ball in time'], ['Lob', 'Lift one over their head'], ['Chop', 'Slice it low'],
    ['Timing', 'Press as the ring closes'], ['Real point', 'Serve and play one full point'],
  ];

  const R = (id) => RV[id];
  return { RV, rid, RANKS, ARENAS, RARITY, SLOTS, GEAR, GBY, FORMATS, LENGTHS, STYLES, SHOTS, GESTURES, TOSS_CHOICES, QUESTS, TRACK, tierNeed, FRIENDS, REQUESTS, CREW, DRILLS, R };
})();

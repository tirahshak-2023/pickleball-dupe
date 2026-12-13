// The broadcast's own additions to the pickleball-heroes scripts: the umpire's coin-toss, break and retirement lines
// this game says (the Unreal build has no toss ceremony in words), and the voice roster. Rendered with the same free
// voice (Kokoro-82M, Apache-2.0) by tools/voice/render.py. Each event lists its lines in order of preference: a line
// whose pieces are not all recorded (a name with no clip) is passed over for the next. "_you" lines speak to the
// person on this screen; "_anon" lines name nobody.
export const UMPIRE_EXTRA = {
  toss_call: ['{team}, call it in the air.'],
  toss_call_you: ['Please call it in the air.'],
  toss_call_anon: ['Call it in the air.'],
  toss_prompt: ['Please call, heads or tails.'],
  toss_nocall: ['No call. Heads is taken.'],
  toss_heads: ['It is heads.'],
  toss_tails: ['It is tails.'],
  toss_won: ['Toss to {team}.'],
  toss_won_you: ['You win the toss.'],
  toss_options: ['Serve, receive, end, or defer?'],
  toss_choice: ['Please make your choice.'],
  pick_serve: ['{team} to serve.'],
  pick_serve_you: ['You will serve.'],
  pick_receive: ['{team} to receive.'],
  pick_receive_you: ['You will receive.'],
  'pick_end-a': ['End A, {team}.'],
  'pick_end-a_you': ['You take end A.'],
  'pick_end-b': ['End B, {team}.'],
  'pick_end-b_you': ['You take end B.'],
  pick_defer: ['Deferred, {team}.'],
  pick_defer_you: ['You defer.'],
  toss_play: ['{team} to serve. Play.'],
  toss_play_you: ['You serve first. Play.'],
  toss_play_anon: ['Play.'],
  time_in: ['Time in.'],
  break_game: ['Game. Players, change ends.'],
  timeout_default: ['Time-out.'],
  timeout_team: ['Time-out, {team}.'],
  timeout_team_anon: ['Time-out.'],
  timeout_medical: ['Medical time-out, {team}.'],
  timeout_medical_anon: ['Medical time-out.'],
  retire: ['Retired, {team}. Game and match.'],
  retire_you: ['You retire. Game and match.'],
  retire_anon: ['Retired. Game and match.'],
  disconnect: ['Disconnected, {team}. Game and match.'],
  disconnect_anon: ['Disconnected. Game and match.'],
  momentum: ['Fault. Kitchen. Momentum.'],
};

// Voices (Kokoro ids). Commentary is a fixed pair, play-by-play man and colour woman (Owner 2026-12-04); the player
// picks the pair in Settings. The umpire is a man or a woman at random per match from the match seed (Owner
// 2026-12-04); the player picks the accent. NONE is approved by the Owner yet: the first pair and the American umpires
// are the pickleball-heroes "provisional" render, the rest are the other candidates in its voices.json.
export const VOICES = {
  pairs: {
    a: { play: 'am_michael', colour: 'af_bella', label: 'Michael & Bella' },
    b: { play: 'am_fenrir', colour: 'af_nicole', label: 'Fenrir & Nicole' },
    c: { play: 'am_puck', colour: 'af_sarah', label: 'Puck & Sarah' },
  },
  umpires: {
    us: { man: 'am_adam', woman: 'af_heart', label: 'American' },
    uk: { man: 'bm_george', woman: 'bf_emma', label: 'British' },
  },
  // the speed each role is rendered at (pickleball-heroes voices.json)
  speed: { play: 1.12, colour: 1.08, umpire: 0.95 },
};

export const roleOfVoice = (id) => {
  for (const p of Object.values(VOICES.pairs)) { if (p.play === id) return 'play'; if (p.colour === id) return 'colour'; }
  return 'umpire';
};

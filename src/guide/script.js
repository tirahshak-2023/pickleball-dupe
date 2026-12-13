// What Coach Rae shows and says, divided by when the player reaches each
// feature: first launch on the Hub (INTRO), first visit to each screen
// (SCREENS), live match moments (MATCH), and each Career system as it unlocks
// (SYSTEMS). Each step can spotlight a real UI element (`target`) and either
// wait for the player to click it (`action: 'click'`) or let them read and
// continue, with optional next-step hints (`hint`) whenever they are ready.

export const COACH = { name: 'Coach Rae', from: 'Oak Hollow', role: 'Your coach' };

export const INTRO = [
  {
    chapter: 'Your hub',
    title: 'Welcome to Oak Hollow',
    text: 'I’m Rae. I’ll point right at what matters and stay out of your way. Your name, Level (2.00–8.00) and Coins sit up here.',
    target: '.hb-top',
  },
  {
    chapter: 'Your hub',
    title: 'Your chests',
    text: 'Ranked wins drop chests into these four slots. Only one timer runs at a time, so start unlocking early. Your free chest refills on its own.',
    target: '.hb-left',
  },
  {
    chapter: 'Your hub',
    title: 'Daily quests and deals',
    text: 'Quests reward trying new shots and let you swap one a day. Your daily deal sits right below them.',
    target: '.hb-right',
  },
  {
    chapter: 'First match',
    title: 'Pick your mode',
    text: 'Quick Play is practice against bots — your Level never drops. Online and Crew are against real people and raise your Level.',
    target: '.hb-modes',
    action: 'click',
    actionLabel: 'Pick Quick Play, Online or Crew',
  },
  {
    chapter: 'First match',
    title: 'Open match setup',
    text: 'Click PLAY to choose your format and step onto the court.',
    target: '.hb-play',
    action: 'click',
    actionLabel: 'Click PLAY',
    hint: 'Want shot drills first? Open Settings anytime to visit The Academy.',
  },
];

export const SCREENS = {
  hub: [
    {
      chapter: 'Your hub',
      title: 'Start from the hub',
      text: 'Pick a mode in the middle and press PLAY whenever you are ready for a match.',
      target: '.hb-play',
    },
    {
      chapter: 'Your hub',
      title: 'Chests and quests',
      text: 'Unlock chests on the left and check daily quests on the right between matches.',
      target: '.hb-left',
      hint: 'When you’re ready, open PLAY for a match, or check Locker and Shop below.',
    },
  ],
  play: [
    {
      chapter: 'Match setup',
      title: 'Choose who you play',
      text: 'Quick Play is practice against bots. Online matches you with real players in one game to 5. Crew plays for your club.',
      target: '.ps-modes',
    },
    {
      chapter: 'Match setup',
      title: 'Pick your format',
      text: 'Choose Singles, Doubles or Mixed, set the match length, and tune the bot level or Online match type.',
      target: '.ps-body',
    },
    {
      chapter: 'Match setup',
      title: 'See what is on the line',
      text: 'Before every match you see the Coins, whether your Level moves, and if a win can drop a chest.',
      target: '.ps-preview',
    },
    {
      chapter: 'Match setup',
      title: 'Take the court',
      text: 'Click Play when your setup looks right. The match opens with the umpire’s coin toss.',
      target: '.ps-go',
      action: 'click',
      actionLabel: 'Click Play to start the match',
      hint: 'Next: the umpire will spin a coin so you can call Heads or Tails.',
    },
  ],
  locker: [
    {
      chapter: 'Locker',
      title: 'Gear edges and arena cap',
      text: 'Paddle, shoes, apparel and grip give small edges. Your current arena caps how high a gear tier counts.',
      target: '.lk-sum',
    },
    {
      chapter: 'Locker',
      title: 'Swap gear or wear your own look',
      text: 'Headwear and eyewear only change your look. Press Take off on any slot to wear your own creator colours.',
      target: '.lk-row',
      hint: 'Ready to feel the difference? Head back to PLAY for a quick match.',
    },
  ],
  store: [
    {
      chapter: 'Shop',
      title: 'Daily deals, chests and looks',
      text: 'Everything here costs Coins: one daily deal, instant-open chests, and new looks.',
      target: '.st-shelf',
    },
    {
      chapter: 'Shop',
      title: 'Skill stays fair',
      text: 'Coins never buy Level or skill. They only buy looks, gear within your arena cap, or faster chests.',
      target: '.st-row',
      hint: 'Picked up new gear? Open Locker next to equip it.',
    },
  ],
  quests: [
    {
      chapter: 'Quests',
      title: 'Earn extra rewards for variety',
      text: 'Try a third-shot drop, a long rally or an Erne to finish quests. You can swap one daily quest each day; weekly ones refresh on their own.',
      target: '.qs-bar',
      hint: 'Spot a quest you like? You can finish it in Quick Play or Online.',
    },
  ],
  season: [
    {
      chapter: 'Season',
      title: 'Season points and rewards',
      text: 'Every match and quest earns season points. Each tier pays out as soon as you reach it, and your highest arena boosts the season-end reward.',
      target: '.ss-sum',
      hint: 'Play ranked Online matches to climb arenas before the season timer ends.',
    },
  ],
  profile: [
    {
      chapter: 'Profile',
      title: 'Your ladders and record',
      text: 'Singles, Doubles and Mixed each track their own Level (2.00–8.00), rank title, best rating and match count.',
      target: '.pf-top',
      hint: 'Check which ladder is closest to the next rank, then queue it from PLAY.',
    },
  ],
  crew: [
    {
      chapter: 'Crews',
      title: 'Clubs of 15 to 20 players',
      text: 'Crew roles decide who can spend the crew’s treasury. Every spend needs two different people to sign — usually Captain and Treasurer.',
      target: '#crew-root, #menu-crew .panel',
      hint: 'Join or create a crew, then jump into a Crew battle or practice.',
    },
  ],
  friends: [
    {
      chapter: 'Friends',
      title: 'Follow and invite',
      text: 'Follow a player with their friend code to see their card. Once they accept, you can invite them straight into a friendly match.',
      target: '#friends-root, #menu-friends .panel',
      hint: 'Add a friend when you’re ready to team up in Online Doubles.',
    },
  ],
  career: [
    {
      chapter: 'Career',
      title: 'Your life on the tour',
      text: 'In Career you guide one athlete from week to week while clubs, coaches and rivals keep moving around you.',
      target: '#ca-body',
      hint: 'Create your athlete to open your first weekly calendar.',
    },
  ],
  week: [
    {
      chapter: 'Career week',
      title: 'Plan your week',
      text: 'Pick up to two daytime activities and one evening. Up arrows show what helps you; down arrows show what it costs.',
      target: '#ca-body',
    },
    {
      chapter: 'Career week',
      title: 'Confirm your week',
      text: 'When your plan looks right, click Confirm week to run it and step into your match.',
      target: '[data-act="confirm"]',
      action: 'click',
      actionLabel: 'Click Confirm week when ready',
      hint: 'After confirming, play your match or move on to next week.',
    },
  ],
  events: [
    {
      chapter: 'Tour calendar',
      title: 'Opens and tour draws',
      text: 'See upcoming Opens and your seed here. Opens use Pro controls — full manual movement with no auto-run help.',
      target: '#ca-body',
      hint: 'Return to This week to train and recover before your next Open.',
    },
  ],
  settings: [
    {
      chapter: 'Settings',
      title: 'Controls and movement',
      text: 'Casual and Standard help move your player. Pro controls mean you run your player yourself.',
      target: '[aria-label="Control preset"]',
    },
    {
      chapter: 'Settings',
      title: 'Accessibility and save backup',
      text: 'Adjust ball colour, high-contrast lines, and copy a backup code for your save here.',
      target: '.save-row',
      hint: 'Want guided shot drills? Open How to Play to launch The Academy.',
    },
  ],
};

// Live match moments: shown ONLY when that real moment opens in a match.
export const MATCH = {
  toss: [
    {
      chapter: 'Pre-match toss',
      title: 'Call it in the air',
      text: 'The umpire just spun the coin. You have ten seconds — pick Heads or Tails.',
      target: '#toss-buttons',
      action: 'click',
      actionLabel: 'Call Heads or Tails',
    },
  ],
  'toss-choose': [
    {
      chapter: 'Pre-match toss',
      title: 'You won the call',
      text: 'Choose Serve to take the first shot, Receive to return theirs, or pick which end of the court to start on.',
      target: '#toss-buttons',
      action: 'click',
      actionLabel: 'Choose Serve, Receive or End',
    },
  ],
  timeout: [
    {
      chapter: 'Timeout',
      title: 'Coach’s timeout read',
      text: 'Each team gets one timeout per game, plus an umpire timeout at 6 points. Read what I’ve spotted so far, then resume when ready.',
      target: '#timeout-panel',
    },
  ],
  results: [
    {
      chapter: 'After the match',
      title: 'Score, Level and rewards',
      text: 'Check each game score and why your Level moved, then collect your Coins, chest drops and quest progress.',
      target: '.rs-card',
      hint: 'Back on the hub, start unlocking any new chest right away — or hit Rematch.',
    },
  ],
};

// Career systems: each spotlighted once, right when the player unlocks it.
export const SYSTEMS = {
  basics: [
    {
      chapter: 'Career unlocked',
      title: 'Weekly balance',
      text: 'Your week is yours to plan. Up arrows show what builds you up; down arrows show what it costs in energy or recovery.',
      target: '#ca-body',
      hint: 'Mix training with rest so you arrive fresh on match day.',
    },
  ],
  ranking: [
    {
      chapter: 'Career unlocked',
      title: 'Tour Points and seeds',
      text: 'Tour Points decide your ranking and seed. Seed 1 sits at the top of the draw, giving you a cleaner path through Opens.',
      target: '#ca-body',
      hint: 'Check the Tour tab to see which upcoming Open pays the best points.',
    },
  ],
  body: [
    {
      chapter: 'Career unlocked',
      title: 'Your body has real limits',
      text: 'Train too hard or skip rest and you will get hurt. Listen to your physio and watch how your athlete moves between points.',
      target: '#ca-body',
    },
    {
      chapter: 'Career unlocked',
      title: 'Rehab takes patience',
      text: 'An injury gets a rehab stage. Rest, light drills and proper work bring you back — rushing brings the injury right back.',
      target: '#ca-body',
      hint: 'Open the Body tab whenever fatigue climbs.',
    },
  ],
  doubles: [
    {
      chapter: 'Career unlocked',
      title: 'Doubles and mixed open',
      text: 'Pick a partner for doubles and mixed events. Your chemistry grows the more matches you play together.',
      target: '#ca-body',
      hint: 'Stick with a partner across a few weeks to feel their chemistry boost.',
    },
  ],
  staff: [
    {
      chapter: 'Career unlocked',
      title: 'Build your support team',
      text: 'Each staff member does one job: a coach sharpens shots, a trainer builds strength, and a physio decides if you are fit.',
      target: '#ca-body',
      hint: 'Open the Staff tab to hire help that matches your goals.',
    },
  ],
  agents: [
    {
      chapter: 'Career unlocked',
      title: 'Working with an agent',
      text: 'An agent finds paid work and leagues. You pay them once a season for advice, and every final decision stays yours.',
      target: '#ca-body',
      hint: 'Check the Agent tab when you are ready for bigger events and paydays.',
    },
  ],
  clubs: [
    {
      chapter: 'Career unlocked',
      title: 'Club leagues',
      text: 'Join a club to play weekly leagues. At season end, other clubs may make offers — leaving is always your choice, and staying is never punished.',
      target: '#ca-body',
      hint: 'Visit the Club tab to review offers and weekly league fixtures.',
    },
  ],
  relationships: [
    {
      chapter: 'Career unlocked',
      title: 'People remember',
      text: 'Partners, coaches and rivals remember how you treat them. Trust grows with time together and fades if you neglect them.',
      target: '#ca-body',
      hint: 'Spend an evening or check the People tab to keep key relationships strong.',
    },
  ],
  nightlife: [
    {
      chapter: 'Career unlocked',
      title: 'Evenings are a trade-off',
      text: 'Early nights restore your body. Late nights lift your mood and relationships, at the cost of recovery.',
      target: '#ca-body',
      hint: 'Save late nights for weeks without a heavy Open draw.',
    },
  ],
  analyst: [
    {
      chapter: 'Career unlocked',
      title: 'Match analyst',
      text: 'Your analyst studies your recorded matches and tells you how confident their read is. More matches mean a sharper scouting report.',
      target: '#ca-body',
    },
    {
      chapter: 'Career unlocked',
      title: 'You call the game plan',
      text: 'Every plan your analyst suggests is advice. Follow it or trust your own read on court.',
      target: '#ca-body',
      hint: 'Open the Analyst tab before tough rivals to spot their patterns.',
    },
  ],
  sponsors: [
    {
      chapter: 'Career unlocked',
      title: 'Sponsor deals',
      text: 'Sponsors pay you and ask for duties in return: appearances, kit rules or results. Read the duties before you sign.',
      target: '#ca-body',
      hint: 'Check your calendar before taking on appearance-heavy deals.',
    },
  ],
  national: [
    {
      chapter: 'Career unlocked',
      title: 'National team call-up',
      text: 'The national team picks its own squad and plays with Pro controls. You can decline a tour if you need rest, without leaving the team.',
      target: '#ca-body',
      hint: 'Open the National tab to see upcoming international tours.',
    },
  ],
  pro: [
    {
      chapter: 'Career unlocked',
      title: 'Pro division open',
      text: 'Pro matches always use Pro controls: you run your player yourself, with no auto-movement help.',
      target: '#ca-body',
      hint: 'Practice Pro controls in Quick Play first if you want a warm-up.',
    },
  ],
  finals: [
    {
      chapter: 'Career unlocked',
      title: 'Tour Finals',
      text: 'The Tour Finals are best of five. Winning one game is only the start, so pace your energy across the whole match.',
      target: '#ca-body',
      hint: 'Arrive with full recovery — stamina decides five-game matches.',
    },
  ],
  transfers: [
    {
      chapter: 'Career unlocked',
      title: 'Season-end club offers',
      text: 'Clubs may send transfer offers at season end. Decline any offer you like — nothing is held against you.',
      target: '#ca-body',
      hint: 'Compare league level, pay and fit in the Club tab before deciding.',
    },
  ],
  academy: [
    {
      chapter: 'Career unlocked',
      title: 'Your youth academy',
      text: 'Your academy develops young players over time. Better facilities and coaching speed it up — money alone can’t buy a finished pro.',
      target: '#ca-body',
      hint: 'Open the Academy tab to invest in coaching and track prospects.',
    },
  ],
  regional: [
    {
      chapter: 'Career unlocked',
      title: 'Regional tournaments',
      text: 'Bigger events across your region, played best of three games. Do well and people outside your academy start to know your name.',
      target: '#ca-body',
      hint: 'Check the events card for the next one.',
    },
  ],
  opens: [
    {
      chapter: 'Career unlocked',
      title: 'The opens',
      text: 'Eight big individual tournaments a season. Only players of a high enough standard get in.',
      target: '#ca-body',
      hint: 'Check the events card for the next open.',
    },
  ],
  nc: [
    {
      chapter: 'Career unlocked',
      title: 'The National Championship',
      text: 'The best players in the country meet once a year. A good run here gets you noticed by the national team.',
      target: '#ca-body',
      hint: 'Check the events card for the dates.',
    },
  ],
  auction: [
    {
      chapter: 'Career unlocked',
      title: 'The players’ auction',
      text: 'Clubs bid for players before the season. Your agent sets your price and tells you what the clubs think.',
      target: '#ca-body',
      hint: 'Talk to your agent before the auction.',
    },
  ],
  press: [
    {
      chapter: 'Career unlocked',
      title: 'The press',
      text: 'Reporters want your words after big matches. What you say changes how people see you.',
      target: '#ca-body',
      hint: 'Think before you answer.',
    },
  ],
  gifts: [
    {
      chapter: 'Career unlocked',
      title: 'Gifts',
      text: 'You can give the people close to you a gift. It means more when it fits the person.',
      target: '#ca-body',
      hint: 'Choose a gift from the person’s page.',
    },
  ],
  mind: [
    {
      chapter: 'Career unlocked',
      title: 'Your mind',
      text: 'Pressure, nerves and confidence change how you play. Look after your head as well as your body.',
      target: '#ca-body',
      hint: 'Check how you feel each week.',
    },
  ],
  auctions: [
    {
      chapter: 'Career unlocked',
      title: 'Off-season club auctions',
      text: 'Clubs go up for auction in the off-season. Decide your spending limit before you bid, and step out whenever the price gets too steep.',
      target: '#ca-body',
      hint: 'Check your cash reserves before entering a bidding war.',
    },
  ],
};

export function screenLines(key) {
  return SCREENS[key] || [];
}

export function systemLines(id) {
  return SYSTEMS[id] || [];
}

# Round 2: controls, stamina, economy, online modes

Status: controls are proposed and waiting for the owner's approval. Everything
else in this document is being built.

## 1. Controls (proposal)

There are five decisions in a shot: movement, shot type, aim, power and
timing. The aim is to make each one a separate skill without asking for
three hands.

### Phone (mobile web)
- **Movement:** the AI moves your player. To override it, tap a spot on your
  half and your player runs there. The AI takes over again after your shot.
- **One swipe per shot:**
  - Direction is the aim.
  - Length is the power.
  - The moment your finger lifts is the timing.
- **Shot type comes from the same swipe**, so there are no extra buttons:
  - A short, soft swipe into the kitchen is a dink.
  - A soft swipe deep into the court is a lob.
  - A long swipe is a drive.
  - A ball above your head becomes a smash.
- **Spin comes from the swipe's shape:**
  - Ending with an upward flick adds topspin.
  - Pulling down at the end is a chop (backspin).
  - A curved swipe adds sidespin, which is how you hit a screwball serve.
- **Attack power:** a fast, sharp swipe counts as an attack. The same
  risk-by-ball-height rules apply as on a laptop.
- **Variant:** read from context exactly as on a laptop. The swipe picks the
  family (drive, soft, lob, chop) and the situation picks the variant.

### Laptop or desktop: "point and press" (approved)
- **Aim:** you move the pointer (mouse or trackpad) to the target. The aim
  **locks at the moment you press** a shot input, and moving the pointer
  afterwards changes nothing.
- **One press makes two decisions:** *which* input picks the shot family, and
  *when* you press sets the timing.
- **The left hand stays on WASD** for movement. Shot keys are the usual
  game-layout keys around it, and the two most common shots are also on the
  mouse.

  | Shot family | Keyboard | Mouse / trackpad |
  |---|---|---|
  | Drive (drive, speed-up, punch/roll volley, counter, smash) | Space | Left click |
  | Soft (third-shot drop, reset, dink, drop volley, block) | E | Right click / two-finger tap |
  | Lob | Q | n/a |
  | Chop (chip return, slice drop, chop dink) | R | n/a |
  | Attack power | Shift **down at the moment of the press** (how long it's held doesn't matter) | n/a |

- **Power:** there are two levels, normal and attack. The soft family is soft
  by nature, and power is not linked to timing.
- **Risk follows the ball, not just the power:**
  - Attacking a ball above net height (smashes, speed-ups on a ball that sits
    up) is fairly safe.
  - Attacking a low ball (below the net) has to lift it, so it goes into the
    net or long far more often.
  - Bad timing, hitting on the run, a fast incoming ball, fatigue and harder
    variants (a backhand speed-up) all add risk.
- **The variant is read from context:** your position (baseline, transition
  zone, kitchen line), the ball's height and speed, volley or bounce, and the
  side of your body. You choose the family; the game picks the variant.
  Erne and ATP come from where you move and aim.
- **Serves:** Space is a drive serve, E a drop serve, Q a lob serve and R a
  spin serve. Spin comes from the paddle only; hand-spun "chainsaw" serves
  have been illegal since 2023. The spin serve curves in the air and kicks
  sideways after the bounce. Its curve direction follows which side of the
  box you aim at.
- **Timing ring:** a ring around the ball shows the contact window and grades
  each shot Early, Good, Perfect or Late.
- **Movement:** the AI moves you by default. With manual or hybrid movement,
  you move with WASD.
- **Controller:** the left stick moves you, the right stick aims, the face
  buttons pick shots (A drive, B soft, X chop, Y lob) and RB down at the press
  adds attack power.

### Assists
- Assists widen the timing window and move you automatically.
- They never improve a well-timed shot. Online matches show which assists
  each player is using.

### Ball physics needed
- Sidespin (`w.y`) already curves the ball in the air through the solver.
- Sidespin still needs to kick the ball sideways on the bounce.
- A chop needs a low, skidding bounce.

## 2. Stamina, food and gear (built)

- **`src/stamina.js`.** Every athlete has energy (0–1), strain and a long-term
  "wear" ceiling.
  - **Drain:** running (speed²), braking, swings (more for pace and smashes)
    and a small baseline during live rallies.
  - **Recovery:** dead time between points, and a breather between games.
    Long matches lower how far rest alone brings you back.
- **Effects:**
  - Below 55% energy, top speed falls, down to 84% at empty.
  - Below 50% energy, contact quality falls, down to 82% at empty.
  - Hard stops while tired build strain. Full strain is a "tweak": 92% top
    speed for the rest of the game.
  - A fresh player is never changed.
- **Fitness by level:** easy 0.85, medium 0.95, hard 1.05, pro 1.15, you 1.0.
  Better players are fitter, but nobody is handed points.
- **Gear only manages fatigue.** Stats are endurance, recovery, support and
  grip, capped at 10 points each. Full kit means about 30% less drain, 40%
  faster recovery, 50% less strain and 40% less loss of touch when tired.
- **Slots:** paddle, shoes, apparel and the new supports slot (wristbands,
  sleeves, braces).
- **Food and first aid** are bought in the Pro Shop and carried in your bag,
  offline only. You can use up to 3 per match, between points, with keys 1–4
  or a tap.

  | Item | Price | Effect |
  |---|---|---|
  | Banana | 40 | Slow-release energy |
  | Electrolyte Drink | 60 | Quick lift and less strain |
  | Recovery Shake | 90 | Recovery ×1.35 for the rest of the match |
  | Kinesiology Tape | 120 | Clears a tweak |

- **Online:** stamina is on and the same for everyone. There's no gear and no
  food.
- **HUD:** energy bars on the scorebug, amber when low and red when tweaked.
  The fuel bar appears between points.
- **Tuning:** this must be redone once match length is fixed (see section
  5). Today's AI rallies of 80–150 shots distort it.

## 3. Economy (built from the audit)

- **Payouts are per game:**
  - `coins = mult × (3·pointsWon + Σ target·(won ? 4.5 : 1.5)) (+20 for a Bo3 win)`
  - `xp = mult × (8·pointsWon + Σ target·(won ? 11 : 4)) + 4·winners + 8·aces`
  - `mult`: easy 0.6, medium 1, hard 1.4, pro 1.8, online 1.2.
- **XP:** `xpToNext = 450 + 160·L`. Level-ups pay a flat 75 coins. Every 5
  levels gives a food pack instead of gear.
- **Career:**
  - First titles pay 250, 400, 600, 850, 1,150, 1,500 and 2,500 coins by tier.
  - Repeat titles pay 25% and **no** guaranteed item. This closes the Park
    League farming exploit.
- **Drops:** 25% of wins, 40% in career, 5% on losses, none online. A duplicate
  is sold back for 25% of its price.
- **Prices:**
  - Gear: 300, 900, 2,400 and 6,000.
  - Gear box: 700, with odds 60/30/9/1%.
- **Daily:** 200 coins, 250 XP and a free banana.
- **Not yet built:**
  - Entry fees per tier (0–400).
  - Online safeguards: half pay after 15 games a day, and nothing for games
    under 90 seconds or forfeits.
  - Daily streak bonus.
  - Arena prices to 3,000 and 6,000.

## 4. Online modes

- **Built now:**
  - Singles, matchmade.
  - Doubles with AI partners, matchmade.
  - Private rooms with a code, for singles or for doubles with AI partners
    ("you vs your friend, each with an AI partner").
  - One game or best of 3, games to 5, win by 2.
  - Real names.
  - Client-side prediction with rollback.
- **The server room is a set of slots** (near0, near1, far0, far1), each held
  by a human or an AI.
- **Two humans on a team** ("you and a friend as partners", "all four
  online") needs per-athlete inputs in `Game`. That will be built together
  with the new controls, because both rewrite the input path.

## 5. Career: how different it can be (sketch, not built)

Today the career is one fixed ladder. The data model already separates
events, rivals and arenas, so variety is mostly data plus a small generator.
The sketch below shows the intended shape. A season is generated from a seed,
so every player's tour differs but can still be reproduced and shared.

```js
// career-season.js (sketch)
export const CIRCUITS = {
  amateur: { tiers: [1, 2, 3], drawSize: 8, format: { target: 11, bestOf: 1 } },
  pro:     { tiers: [4, 5, 6, 7], drawSize: 16, format: { target: 11, bestOf: 1 } },
  doubles: { tiers: [3, 4, 5, 6], drawSize: 8, partnerPick: true, format: { target: 11, bestOf: 1 } },
};

// Storylines change who you meet and why it matters.
export const STORYLINES = [
  { id: 'nemesis', pick: (rivals, rng) => rng.pick(rivals.filter((r) => r.style === 'banger')),
    beats: ['meets you in the semifinal of 3 events', 'final showdown at Nationals'] },
  { id: 'comeback', start: { injury: 'wrist', fitness: 0.9 }, beats: ['tape and a slow start', 'fitness returns by tier 4'] },
  { id: 'hometown', arenaBias: 'park', crowd: 'home' },
];

export function generateSeason(seed, profile) {
  const rng = seeded(seed);
  const story = rng.pick(STORYLINES);
  const events = [];
  for (const circuit of ['amateur', 'pro']) {
    for (const tier of CIRCUITS[circuit].tiers) {
      events.push({
        id: `s${seed}-t${tier}`,
        tier,
        arena: rng.pick(arenasForTier(tier)),
        conditions: rng.pick(['day', 'sunset', 'night', 'wind']), // wind: drift on lobs
        draw: seedDraw(RIVALS, tier, CIRCUITS[circuit].drawSize, profile.rating, rng),
        format: CIRCUITS[circuit].format,
        entryFee: [0, 50, 75, 100, 150, 250, 400][tier - 1],
      });
    }
  }
  return { seed, story: story.id, events, rankings: initialRankings(RIVALS, rng) };
}
```

**Possible axes of variety:**
- Seeded draws with real brackets and rankings points, so you see rivals rise
  and fall.
- A doubles tour where you pick an AI partner, and partners with different
  styles suit different opponents.
- Storylines: a nemesis, a comeback from injury (uses strain), a hometown
  hero.
- Conditions: wind on lobs, heat (faster drain), night.
- Rival form and fatigue carried across a tournament.
- Sponsorships: hit goals (e.g. 10 third-shot drops) for gear.
- Seasons that reset rankings but keep your trophies.

## 6. Saves: what needs to happen eventually

Today, saves are versioned localStorage with a backup copy and export codes.
Eventually:

1. **Accounts:** an email magic link or Google sign-in, with a small API
   (Node) and Postgres (Neon or Supabase).
2. **`CloudAdapter`** for `SaveStore`. Local storage stays as the offline
   cache. Sync on launch and after each match; on conflict, the newest
   `updatedAt` wins per field group (wallet, inventory, career).
3. **Server-side rewards:** `applyResult` is already pure, so it can run on
   the server, and the server's own simulation decides online results. The
   client never writes coins directly.
4. **Migration:** the first sign-in uploads the local profile, after a
   confirmation. Export codes keep working as a manual backup.
5. **Privacy:** delete-account and data-export endpoints.

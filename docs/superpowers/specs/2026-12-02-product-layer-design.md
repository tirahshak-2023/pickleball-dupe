# Product layer and roadmap

## Intent

Turn the pickleball engine into a game people want to come back to: an
identity (your player), goals (a career with titles), rewards (XP, coins,
gear, achievements), variety (arenas, rival styles, a daily challenge), and
progress that is never lost. Keep the 3D game (the user chose 3D over a 2D
rebuild) and make it lighter and smoother.

## What shipped (Dec 2, 2026)

- **First run:** loading screen with real progress and tips, then the
  character creator with a live 3D preview: name, skin, hair, headwear,
  glasses and kit colours.
- **Career:** 7 events, 16 named rivals across 5 play styles, knockout
  brackets, best-of-3 later rounds, titles that unlock the next event and
  arena.
- **Progression:**
  - Levels (cap 50) with titles, coins, a skill rating, 16 achievements.
  - Gear: 21 items, 4 rarities, 3 slots. It shows on your player and gives a
    small, capped edge offline only.
  - A daily seeded shop and gear boxes.
- **Daily challenge:** a seeded rival, arena and modifier, paid once a day.
- **Arenas:**
  - Park (day).
  - Indoor club.
  - Harbor (sunset, water, skyline).
  - Beach (palms, sea).
  - Rooftop (night, floodlights, lit city).
  - Stadium (grandstands; the World Finals play at night).
- **Performance:** graphics presets (Auto/Low/Medium/High), live switching,
  automatic step-down. The bundle is gzip-served at about 360 KB.
- **Online smoothness:** an adaptive jitter buffer plays server ticks at a
  steady 60/s, so play no longer freezes and jumps.
- **Persistence:**
  - A versioned save with migrations and a backup copy.
  - A storage adapter boundary, so a cloud backend can replace local storage.
  - Backup codes.
- **Build:** a zero-dependency bundler replaces esbuild.

## What is possible next (in priority order)

1. **Online that feels local (biggest remaining latency fix).**
   - The simulation is deterministic and seeded, so rollback netcode is
     feasible: apply your own input immediately, predict the opponent's, and
     when real inputs arrive, restore a snapshot and re-simulate. One tick
     costs about 55 µs, so re-simulating 20 ticks (about 330 ms of lag) takes
     about 1 ms.
   - Pair it with a server near the players:
     - Render has no India region; Singapore is the closest.
     - Fly.io (Mumbai), AWS ap-south-1 or GCP asia-south1 are options.
   - Move to an always-on paid instance so there is no cold start.
2. **Accounts and cloud saves.**
   - Sign-in by email link or Google.
   - Postgres (Neon or Supabase) behind a small API.
   - `SaveStore` gets a `CloudAdapter`, with local storage kept as the offline
     cache.
   - `applyResult` is already pure, so rewards can run on the server. For
     online matches, the server's own simulation decides the result.
3. **Ranked online.**
   - Glicko-2 ratings, seasons with rewards, leaderboards.
   - Show your name and look to the opponent.
   - Private invites (the "Play together" stub), rematch streaks, spectating.
4. **Content.**
   - More arenas and rivals with signature shots.
   - Cosmetic-only items: paddle art, shirt patterns.
   - More hair styles and body types (needs new meshes).
   - Commentary lines.
   - An interactive tutorial and skill drills.
5. **Reach.**
   - Touch controls for phones and tablets.
   - Key remapping, colour-blind ball and line options.
6. **Measure.**
   - Opt-in analytics (D1/D7 retention, session length, career funnel).
   - Error reporting.
   - These are the numbers investors ask for.
7. **Business model (if wanted).**
   - Cosmetics and a season pass.
   - Keep gameplay fair: no paid stats online.

## Scaling notes

- One match costs about 0.33% of a CPU core at 60 Hz. Networking, JSON and
  hashing add 2–3×, so a single vCPU can host about 100 concurrent matches.
- Path to scale:
  - Split into a stateless matchmaker and room servers per region.
  - Add Redis for queues and presence.
  - Store match results and profiles in Postgres.
  - Rooms are independent, so the system scales horizontally.
- Today, matches live in server memory and end on redeploy. Graceful draining
  (stop new rooms, finish live ones) is the first operational fix.

## Known limits

- All art is procedural, which suits the stylised look but will not match
  hand-made assets. A real art pass needs an artist.
- The bundle is not minified. A pure-JavaScript minifier such as terser would
  cut it about 45%, but it is a new dependency.
- `game.js` (about 1,300 lines) and `main.js` (about 700) should be split as
  features grow.

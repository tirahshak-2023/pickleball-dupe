# Walks: drive the real game in a headless Chrome and keep every frame

Tests check the rules. These walks check what a player sees: each one opens the game from a fresh profile, plays through a journey, and saves a screenshot at each stop (`<out>/NN-name.png`, short films as folders of frames).

Nothing waits on real time:

- `?test=1` in the address turns on `window.__pbTest`: `pilot(on)` (hard bots play your side), `speed(n)` (1 to 32 game updates a frame), `point(side)` (that side wins the rally now) and `state`. A hidden tab no longer pauses a match while it is on.
- `PB_TEST=1` on the server turns on `/test/clock?advance=<ms>`: the crew service's clock jumps forward (rival replies, windows opening, loans ending).

Neither does anything without its switch.

## Run one

```sh
# a server with the test clock (its own crew file, so real crews are untouched)
PB_TEST=1 PORT=8095 CREW_DATA_FILE=/tmp/crews-test.json node server/index.js &

# a walk: the prelude (shared helpers) and one journey, read from stdin
cat scripts/walk/prelude.js scripts/walk/quick-play.js | \
  node scripts/walk/cdp.mjs "http://localhost:8095/?ui=b&test=1" out/quick-play-b
# phone size: add width, height and "mobile"
cat scripts/walk/prelude.js scripts/walk/quick-play.js | \
  node scripts/walk/cdp.mjs "http://localhost:8095/?ui=c&test=1" out/quick-play-c-phone 844 390 mobile
```

Chrome runs headless and muted (software WebGL). Set `CHROME` to another Chrome binary, `WALK_TMP` for where its throwaway profile goes. Run one walk at a time: several software-rendered Chromes at once crawl.

## The journeys

| File | What it walks |
|---|---|
| `first-launch.js` | a brand-new player: the first match (a game to 5), results, making your player with Coach Rae, the home tour, every tab |
| `quick-play.js` | Quick Play setup, the VS screen, the coin toss, a match played to the end, results and rewards, then Shop, Season, Quests, Friends, Profile, Locker, Gallery and How to play with their tabs |
| `career.js` | Career from the locked card to the academies, registration, tournaments and the weeks between (fast-forwarded) |
| `crew.js` | Crew: create one, members, a computer-run rival's challenge answered, your own challenge played on court, a practice, the treasury and gear |
| `online-pair.js` | two players queue for a ranked match on the same server: search, warm-up, ready, the coin toss, the serve. Run two at once, each with its own name: `(echo "const NAME='ANA';"; cat scripts/walk/prelude.js scripts/walk/online-pair.js) \| node scripts/walk/cdp.mjs URL out/online-a 844 390 mobile` and the same with BEN a few seconds later. Phone size: at 1600×900 software rendering stalls the page for many seconds. ANA wins a point every few seconds through `__pbTest.point()` (a test-only input the server takes only under `PB_TEST=1`), so the walk reaches the online result screen |
| `render-backdrops.js` | re-renders the menu backdrops (`ui2/assets/img/arena-*`, `action-*`) from the live arenas: run it at 1400×746 after an arena changes, then convert with the lines at the end of this file |

## Backdrops

The menu backdrops are photos of the game's own arenas. Re-render them when an arena changes (they must never show a venue name):

```sh
cat scripts/walk/prelude.js scripts/walk/render-backdrops.js | \
  node scripts/walk/cdp.mjs "http://localhost:8095/?ui=b&test=1" out/backdrops 1400 746
python3 scripts/walk/install-backdrops.py out/backdrops ui2/assets/img
npm run build
```

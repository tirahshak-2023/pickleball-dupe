# Center Court: Pickleball World Tour

A browser-based 3D pickleball game. Create your player, fight through a
seven-event world tour against sixteen named rivals, win gear, unlock six
arenas, take on a daily challenge, or play a real opponent online.

- **Career:** seven events from a neighbourhood park league to the World Tour
  Finals. Each is a three-round knockout; winning unlocks the next event and
  its arena.
- **Controls:** one press per shot. The mouse (or arrow keys) aims;
  J / K / L / I (or Space / E / Q / R) play drive, soft, lob and chop; Shift held at
  the press attacks. The moment you press is your timing: press as the ring
  closes on the ball. Key chips under the aim show what each key plays from
  where you stand. Phones: one swipe per shot, with a live shot arrow,
  landing marker, shot name and power ring.
- **Academy:** the tutorial is a ball-machine drill course (drive, dink,
  third-shot drop, put-away, reset, lob, chop, timing) that slows and, in the
  first drills, freezes on the perfect moment until you press. Then a real serve
  and a real point. Coach Rae talks you through it from a speech bubble in the
  corner; on phones an animated hand shows each swipe on the court.
- **Match day:** a coin toss at the net before every offline match (you call
  heads), a visible serve toss, spectators on benches and bleachers, a filled
  stadium, players rallying on the neighbouring courts and an umpire's chair at
  tour events. The crowd watches the ball and claps after points.
- **Tempo:** ball launch speeds and player speed and acceleration run at 85% of full
  pro pace (`PACE` in `src/constants.js`); gravity and bounces stay real. Players walk
  back between points at a normal walking pace.
- **Honest contact:** a ball that has already gone past you can't be played
  (TOO LATE), however your player was set up.
- **Movement:** split steps, step-ins, lunges, turn-and-run on deep lobs, weight
  transfer and hips leading the swing. Balance matters: shots from set feet are
  cleaner than shots on the run or at full stretch. Highlight moves happen on
  their own when the ball allows: ernes, around-the-post shots, diving saves,
  tweeners. Tired players lose form; big efforts when exhausted can tweak a muscle.
  Players can be left-handed (about a third of the tour is) and choose height and
  build (look only).
- **Clips:** during any replay press G (or tap SAVE CLIP) to save it as a
  vertical 9:16 video with the score on it. Recorded in the browser, nothing is
  uploaded.
- **Rewards:** XP and levels, coins, a skill rating, 16 achievements, a daily
  play streak and gear. Gear and fuel only manage stamina, fatigue and injury
  risk, and are switched off online.
- **Arenas:** Oak Hollow Park, Riverside Racquet Club (indoor), Harbor Courts
  (sunset), Palm Cove (beach), Metro Night Courts (rooftop, floodlights) and
  Center Court Stadium.
- **Saving:** progress saves on the device automatically. Settings can copy a
  backup code and restore it in another browser.
- **Graphics:** Auto / Low / Medium / High presets.

Double-click `index.html` to play offline, or run the server below for online
play.

## Run locally

Use Node.js 22 or newer:

```sh
npm install
npm start
```

Open `http://localhost:8080` in two browser windows to test online play:

- **Singles** and **Doubles: AI Partner** use matchmaking. Players are paired
  only with someone who chose the same format and length.
- **Play a Friend** uses a private room. One player creates a room and shares
  the 5-letter code; friends join with it. Formats:
  - **Singles**
  - **Friend Match:** you vs a friend, each with an AI partner.
  - **Team Up:** you and a friend as partners vs an AI pair.
  - **Full Court:** four players. The first friend to join is your partner.
- **Every online match** is one game to 5 or best of 3, win by 2, with a
  30-second warm-up that ends early once everyone presses Enter.
- **Everyone plays the same controls:** your player runs the ball down
  (WASD or a tap sets where you wait), and you pick the shot and time it with
  the press. Phones and keyboards play on equal terms, and gear and fuel are
  off.
- **Your own player responds instantly.** Your game runs slightly ahead of
  the server and corrects itself when the other players' inputs arrive
  (prediction with rollback).

To let another person join, run the server on a host both players can reach
and share that host's address. The game has no accounts, ranked matchmaking,
chat, or production hosting configuration.

## Deploy a free playtest on Render

The included `render.yaml` deploys one free Node web service in Oregon for the
game page and matchmaking server. Render provides HTTPS and WebSockets, so the
game uses a secure `wss://` connection automatically. GitHub Actions runs the
game tests and production build on pushes and pull requests when GitHub Actions
is available. Render also runs the tests and production build before deploying
each commit; a failed build does not replace a live version.

1. Push this project to a GitHub repository. Keep `package-lock.json` committed;
   `.gitignore` excludes generated files and installed dependencies.
2. In Render, choose **New → Blueprint**, connect the repository, and select
   `render.yaml`.
3. Share the Oregon service's `https://…onrender.com` URL with players.

Free services can sleep after 15 minutes without traffic, so the first visit
after a quiet period may take about a minute to wake. Matches are kept in server
memory and end if the service restarts or is redeployed. This free setup is for
playtesting, not guaranteed always-on hosting.

## Build

`npm run build` bundles `src/` and three.js into `dist/game.js` with
`scripts/bundle.mjs`, a small bundler with no dependencies (the page must work
from `file://`, which blocks ES-module imports). `npm run watch` rebuilds on
change.

## Tests

```sh
npm test
```

This runs the singles and doubles simulations, doubles scoring rules,
deterministic online-state and backhand checks, and two-client tests of
matchmaking, online partner simulation, reconnect history, input validation,
and synchronization-error handling, plus career, rewards, gear, daily challenge
and save-system checks (`test/progress.mjs`).

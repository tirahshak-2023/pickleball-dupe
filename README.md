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
- **Crews:** player groups. Join an open crew, request to join, or be invited.
  Six roles (Captain, Vice Captain, Treasurer, Coach, Analyst, Member), and one
  person can hold several. Captain recruits, edits the banner and approves
  allotments; Vice Captain and Captain remove members; Treasurer runs gear
  loans and practice courts; Coach sets match windows, picks the lineup and
  runs the training week; Analyst sets the scouting focus. Anyone can leave and
  the Captain or a Vice Captain can remove someone; leavers keep what they
  earned and the treasury stays with the crew. The treasury is in-game coins
  only and pays for banner and kit colours, crew practice courts (daily bonus
  XP), a training week (+20% XP for a week), gear loans and extra slots. An
  allotment to a member is raised by the Treasurer and approved by the Captain,
  who must be two different people. There is no travel fund and no prize
  bonus. Crew battles, tournaments (three or more crews) and doubles sessions
  are agreed as time windows of at least an hour, never one exact time; the
  agreed time is the overlap of every side's windows. No chat.
- **Friends (Follow):** send a follow with a friend code. If the player
  accepts you can see their profile card (character, level, rating, titles,
  gear, chests, crew); accepting offers to follow back.
- **Career Office:** energy (100, refills 10 an hour of real time; career,
  league and national matches cost 20 to 25 and play on low energy starts the
  match tired), food (capped at 24 energy a day, diminishing), coaches
  (suggest, never force; hired weekly for a salary), clubs and an eight-club
  league season, the national team (a committee picks, you may decline), career
  stats, and **Purse**, the career currency: earned in career matches, paid
  out as club pay, league prizes and national fees, spent on entry fees, coach
  salary, club dues and training. It is never bought and never converted to or
  from coins.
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


### Crews on the server

Shared crews live behind `POST /api/crew` (one JSON endpoint: `{ id, key, op, args }`).
There are no accounts: the browser makes a random player id and secret key, and
the first request with an id claims it; keys are stored hashed. State is kept in
server memory and saved to a JSON file in the system temp folder (set
`CREW_DATA_FILE` to move it). On Render's free plan the disk is wiped on every
deploy or restart, so crews last as long as the instance does; put the file on
a persistent disk, or swap `server/crews.js` for a database, to keep them. The
same rules (`src/crew-service.js`) also run inside the browser, so opening the
page from a file (or against a server without the endpoint) gives a local-only
crew mode with a few computer-run crews to join. Coins deposited into a
treasury and payouts are trusted from the client, because the player profile
itself is saved on the device.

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

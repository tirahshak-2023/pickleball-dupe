# Pickleball 3D

A browser-based 3D pickleball game. Play solo singles or doubles with a court
partner against rivals, or find an anonymous, unranked online singles opponent.

## Run locally

Use Node.js 22 or newer:

```sh
npm install
npm start
```

Open `http://localhost:8080` in two browser windows and choose **Online
singles** or **Online partner match** in both to test matchmaking. Solo singles
and doubles are also available from match setup. Online play pairs the first
two players who chose the same format. Partner matches add a deterministic
court partner to each side. Both formats provide a 30-second practice warm-up,
then play one game to 11, win by 2. Either player can request a mutual rematch.
Online play returns directly to the next serve after a point; it does not pause
for a replay or the offline between-point walk.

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

## Tests

```sh
npm test
```

This runs the singles and doubles simulations, doubles scoring rules,
deterministic online-state and backhand checks, and two-client tests of
matchmaking, online partner simulation, reconnect history, input validation,
and synchronization-error handling.

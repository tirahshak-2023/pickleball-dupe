# Pickleball 3D

A browser-based 3D singles pickleball game. Play against the CPU or find an
online opponent; online matches are anonymous, unranked, and hosted by the
server running this app.

## Run locally

Use Node.js 22 or newer:

```sh
npm install
npm start
```

Open `http://localhost:8080` in two browser windows and choose **PLAY ONLINE**
in both to test matchmaking. **PLAY VS CPU** remains available from the menu.
Online play pairs the first two players in the queue, provides a 30-second
practice warm-up, then plays one game to 11, win by 2. Either player can
request a mutual rematch.
Online play returns directly to the next serve after a point; it does not pause
for a replay or the offline between-point walk.

To let another person join, run the server on a host both players can reach
and share that host's address. The game has no accounts, ranked matchmaking,
chat, or production hosting configuration.

## Deploy a free playtest on Render

The included `render.yaml` deploys the game page and matchmaking server together
as two free Node web services: the existing default-region service and a
Singapore service for players in India. Render provides HTTPS and WebSockets,
so the game uses a secure `wss://` connection automatically. GitHub Actions
runs the game tests and production build on pushes and pull requests when
GitHub Actions is available. Render also runs the tests and production build
before deploying each commit; a failed build does not replace a live version.

1. Push this project to a GitHub repository. Keep `package-lock.json` committed;
   `.gitignore` excludes generated files and installed dependencies.
2. In Render, choose **New → Blueprint**, connect the repository, and select
   `render.yaml`.
3. After both services deploy, use the Singapore service URL for players in
   India and share its `https://…onrender.com` address. The original service
   remains available as a separate fallback; its URL does not redirect to
   Singapore.

Free services can sleep after 15 minutes without traffic, so the first visit
after a quiet period may take about a minute to wake. Matches are kept in server
memory and end if the service restarts or is redeployed. This free setup is for
playtesting, not guaranteed always-on hosting.

To compare input-to-server delay from the same network, run the benchmark on a
computer in that region:

```sh
node scripts/measure-latency.mjs https://CURRENT-SERVICE.onrender.com https://SINGAPORE-SERVICE.onrender.com
```

It connects two clients to each service and reports median and p95 input
acknowledgement times over 30 samples. Run it after both services have woken.

## Tests

```sh
npm test
```

This runs the CPU simulation, deterministic online-state and backhand checks,
and a two-client test of matchmaking, reconnect history, input validation,
and synchronization-error handling.

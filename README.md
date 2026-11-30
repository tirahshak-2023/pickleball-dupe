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

To let another person join, run the server on a host both players can reach
and share that host's address. The game has no accounts, ranked matchmaking,
chat, or production hosting configuration.

## Deploy a free playtest on Render

The included `render.yaml` deploys the game page and matchmaking server together
as one free Node web service. Render provides HTTPS and WebSockets, so the game
uses a secure `wss://` connection automatically. GitHub Actions runs the game
tests and production build on pushes and pull requests when GitHub Actions is
available. Render also runs the tests and production build before deploying each
commit; a failed build does not replace the live version.

1. Push this project to a GitHub repository. Keep `package-lock.json` committed;
   `.gitignore` excludes generated files and installed dependencies.
2. In Render, choose **New → Blueprint**, connect the repository, and select
   `render.yaml`.
3. After the first deploy succeeds, share the service's `https://…onrender.com`
   address. Players can use **PLAY ONLINE** from different devices.

Free services can sleep after 15 minutes without traffic, so the first visit
after a quiet period may take about a minute to wake. Matches are kept in server
memory and end if the service restarts or is redeployed. This free setup is for
playtesting, not guaranteed always-on hosting.

## Tests

```sh
npm test
```

This runs the CPU simulation, deterministic online-state and backhand checks,
and a two-client test of matchmaking, reconnect history, input validation,
and synchronization-error handling.

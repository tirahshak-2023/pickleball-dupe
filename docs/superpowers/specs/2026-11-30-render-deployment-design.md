# Render Free Deployment Design

## Intent

Make the pickleball game easy to publish for a small public playtest, using a
free host and a secure shareable URL.

## Goals and non-goals

- Deploy the existing browser game and online matchmaking server as one service.
- Let the host provide HTTPS and WebSockets securely, without a separate frontend
  host or manually managed certificates.
- Keep CPU play and existing online behavior unchanged.
- Do not create a GitHub repository, connect an account, or deploy on the user's
  behalf.
- Do not promise always-on or production availability.

## Approaches

- **Render free web service (selected):** one Node service serves the page and
  `/match`; Render supplies TLS. This fits the existing same-origin WebSocket
  client and is the smallest setup.
- **GitHub Pages plus a separate game server:** Pages can host static files but
  not this Node matchmaking process; the client would need separate server URL
  configuration and two deployments.
- **Cloud Run:** supports WebSockets, but adds configuration and operational
  complexity not needed for this small playtest.

## Design

Add a Render Blueprint for a free Node web service. Each commit triggers a
deployment build that installs locked dependencies, runs the test suite, and
builds `dist/game.js`; a failed build does not replace the live version. The
start command runs `server/index.js`. GitHub Actions also checks pushes and pull
requests when its account billing permits. The server already listens on
Render's `PORT` and `0.0.0.0`, serves the frontend, and handles `/match`. The
browser already selects `wss:` on HTTPS origins.

Make the npm lockfile and registry configuration use public npm package
locations so Render can install dependencies without access to the current
machine's internal mirror. Document how to push the project to a GitHub
repository, create the Render service from its Blueprint, and share the
resulting `onrender.com` URL.

## Constraints and acceptance

Render's free service may sleep after inactivity, delaying the first visit, and
free-tier usage is limited; this is for a playtest, not a production uptime
commitment. Matchmaking rooms are in memory, so a service restart ends active
matches.

Verify the lockfile no longer references the internal mirror, run the existing
test suite, run the production build and server, and confirm the page and
WebSocket endpoint work locally. The actual hosted URL can only be verified
after the user connects a repository and deploys through their Render account.

# Browser Online Play and Backhand Design

## Intent

Add a playable online singles option to the current browser game without
removing or replacing its CPU mode. Improve backhand animation so one- and
two-handed strokes are both represented and used in appropriate situations.
The owner asked to build online play in this workspace; this repository is a
Three.js browser game, not the Unreal Engine 5.8 project described in the
product brief.

## Goals

- Keep local CPU matches working as they do now.
- Let two browser players find each other, play the existing singles match,
  and agree to a rematch.
- Keep both online clients on the same rally and have a lightweight server
  validate the match.
- Provide the online match's toss and a short, non-skippable warm-up.
- Add visibly distinct, mechanically plausible one- and two-handed backhand
  animations chosen by stroke context.

## Non-goals

- Rebuild the app in Unreal or claim this browser game meets the brief's
  release-quality visual or motion bar.
- Doubles, crews, career, persistent accounts, ranked Level matchmaking,
  ratings, follow/friend systems, or chat.
- Production hosting, monetization, or mobile support.
- Replacing CPU play or adding a control to manually select backhand grip.

## Constraints and current state

- The app is a browser-based Three.js project with a local `Game` loop, CPU
  opponent, browser input, and Node tests. There is no network server,
  identity system, or existing online protocol.
- Match logic and rendering currently share the `Game` object. Gameplay uses
  `Math.random()`, so independently simulated clients can diverge.
- A Node process can construct the match without a `World`, but the online
  simulation must be made repeatable and its input/state boundary must be
  explicit.
- Use the existing JavaScript/Node stack and free/open-source dependencies.
  Keep the online server small and usable locally; deployment is not part of
  this work.

## Approaches considered

1. **Server-authoritative simulation and snapshots.** Clients send controls;
   the server advances the match and streams state for both clients to render.
   This centralizes truth but requires a substantial state replication and
   remote rendering layer.
2. **Shared deterministic simulation with server validation (chosen).** Both
   clients advance the same fixed-step match from the same seed and ordered
   inputs. A small server pairs players, sequences/relays inputs, and runs a
   validation simulation. This follows the brief and keeps the existing game
   loop useful; it requires isolating gameplay randomness and defining a
   deterministic simulation boundary.
3. **Peer-to-peer without simulation validation.** This reduces server work,
   but does not meet the brief's requirement for a server to check results
   and is unsuitable for a fair online match.

The owner prefers supporting both CPU and online play, not replacing CPU
play. The builder should preserve the existing local path and add online as a
separate mode. The shared simulation approach is a targeted simulation change,
not a rewrite of the game or its CPU mode.

## Proposed online behavior

- The menu offers CPU play and online play separately.
- Online uses anonymous, first-in/first-out singles matchmaking. The UI shows
  that it is searching and how long it has been searching. There is no
  persistent skill rating to match on, so this first browser version is
  unranked and does not claim level-based matching.
- When two players are paired, the server creates a match seed and starts the
  toss. Both clients use the same seed, input sequence, and fixed simulation
  steps. Online is one game to 11, win by 2.
- A 30-second on-court warm-up is required before the scored match. It includes
  practice serves for both players and rally/return practice; warm-up actions
  do not affect the match score.
- During the match, clients send validated, sequenced controls rather than
  authoritative ball or score state. The server rejects malformed,
  out-of-range, out-of-phase, or excessively frequent inputs and checks the
  resulting simulation. During a temporary connection loss, the match keeps
  running from each player's last accepted controls; a reconnecting client
  catches up by replaying the server's ordered input history. A disconnect
  lasting more than 10 seconds ends the match without a winner.
- The server compares simulation hashes every two seconds and at point/match
  boundaries. Any mismatch ends the match without a winner and displays a
  synchronization error; it does not silently accept or correct a divergent
  rally.
- On match end, each player can accept or decline a rematch. Disconnects and
  server errors are surfaced to both players; they must not be reported as a
  successful result.
- No persistent profile or social action is offered in this slice.

## Proposed backhand behavior

- Determine grip from the selected backhand stroke and contact context, not a
  new player control.
- Retain one-handed backhands for soft kitchen touch, blocks, slices, and
  stretched/reach contacts where a second hand would constrain the stroke.
- Use a two-handed backhand for balanced, fuller groundstrokes such as drives,
  topspin, returns, and suitable drops. Keep a compact two-handed dink as an
  available context-dependent option, while preserving one-handed dinks for
  touch and reach.
- Give the two-handed version its own backswing, contact support, and follow
  through. The off hand visibly joins the paddle handle during the stroke and
  releases during recovery; it must not merely reuse the one-handed pose.
- Forehands and overheads remain unchanged.

## Quality and verification

- Existing CPU simulation and human-control tests continue to pass.
- Add focused tests that verify grip selection across one-handed and
  two-handed contexts and verify that the off hand joins/releases at the
  expected animation phases.
- Add deterministic replay checks: the same seed and ordered controls produce
  matching state hashes, while changed input order is rejected by the server.
- Exercise two online clients against the local server through matchmaking,
  deterministic tick exchange, invalid-input rejection, reconnect history, and
  sync-error handling. A full scored match, warm-up transition, and rematch
  still need a longer end-to-end test.
- Do not describe the game as production-ready or as meeting the brief's
  broadcast-quality visual bar based on these checks.

## Implementation choices

- Use a compact JSON WebSocket message format, fixed 60 Hz simulation ticks,
  and quantized state hashes. The local Node server implements the small
  WebSocket surface it needs without adding a package dependency.
- Keep presentation randomness independent from seeded gameplay randomness.
- Run the existing serve and rally controls as a non-scored warm-up, then reset
  into the scored match after 30 seconds; CPU match flow is unchanged.
- Validate aim and movement ranges, cap state updates and shot actions, retain
  ten seconds of input frames for reconnect, and void a match on hash mismatch.

## Running locally

Install dependencies and run `npm start`, then open `http://localhost:8080`.
Two browser windows on the same host can be used to test matchmaking. The
server can be exposed on a reachable host for another player, but production
hosting and deployment hardening are out of scope.

The owner chose to continue a match with the last accepted controls during a
temporary connection loss, use one game to 11 (win by 2), and void a match on
simulation mismatch. The 10-second disconnect timeout and hash comparison
cadence above are builder calls to make those choices finite and testable.

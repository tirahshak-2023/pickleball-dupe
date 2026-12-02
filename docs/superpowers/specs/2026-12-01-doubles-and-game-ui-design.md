# Doubles Play and Game Menu Design

## Intent

Make doubles a complete way to play in the existing browser pickleball game,
and replace the crowded start menu with a clearer, game-first flow. Preserve
the current court, singles experience, and in-match presentation. The owner
wants doubles available against in-game partners and rivals, with friends
joining from separate devices online. The interface should feel like a game,
not a website, and describe play in familiar terms rather than implementation
labels such as "CPU."

## Goals

- Keep current local and online singles playable.
- Add solo doubles: one person plays with a court partner against a pair of
  in-game rivals.
- Add an online partner match: one person on each side, each with a court
  partner.
- Let two friends on separate devices form a team online against a pair of
  in-game rivals, using a shareable invite link.
- Add online doubles with two people on each team.
- Use standard pickleball doubles serving and score calls, not singles rules
  reused without their doubles-specific state.
- Make the entry flow clear, centered, and staged across screens. Keep the
  current in-match view and its general HUD layout; extend the score display
  only as needed for teammates and doubles serve order.
- Target desktop browsers with the existing keyboard-and-mouse controls.

## Non-goals

- Two people playing together at one desktop.
- Phone/tablet layouts or touch controls.
- Accounts, rankings, chat, social profiles, or persistent player statistics.
- A new court, replacement 3D art direction, or changes to the current
  camera/gameplay view during rallies.
- A server-authoritative rendering rewrite. The current shared deterministic
  simulation and server validation approach remains in place.
- Exposing implementation terms such as "CPU" in player-facing interface text.

## Approaches

### 1. One team-based match system (chosen)

Extend the existing match model so each side can have one or two athletes and
each athlete has a clear role: person-controlled or court-partner controlled.
Singles becomes a one-athlete team; doubles becomes a two-athlete team. Local
partner play, two-person invite teams, partner matches, and four-person online
matches use the same court, rally, scoring, and synchronization rules.

This touches shared game code and requires careful regression coverage, but
prevents doubles rules, online sync, or fixes from drifting into a second
implementation.

### 2. A separate doubles game beside singles

Keep the current singles path isolated and duplicate the parts needed for
doubles. This appears smaller initially, but creates two versions of rules,
player behavior, and online handling. It is a poor fit for the requested
online formats and long-term reliability.

### 3. Replace online play with a new server model

Rebuild multiplayer around a server that sends complete game snapshots rather
than extending the existing deterministic simulation. This could reduce
simulation-version mismatch concerns, but requires a larger movement and
rendering rewrite, conflicts with the already selected online architecture,
and is unnecessary for adding teammates.

The owner selected the shared team-based match system. Retain the current
fixed-step deterministic simulation, server-side validation, and 60 Hz
network tick.

## Product experience

### Start flow

The start experience is a full-screen game menu, not a settings webpage:

1. **Main menu:** one prominent, centered "Play" action. Keep secondary
   Settings and How to play available but visually quiet.
2. **Choose how to play:** separate choices for playing solo, playing online,
   or joining a friend online. Continue to a focused match-selection screen
   after this choice.
3. **Choose match:** show only relevant options for the chosen path:
   - Solo: Singles or Doubles with a court partner.
   - Online: Singles, Partner match, or Four-player doubles. For
     Four-player doubles, choose between bringing a teammate and finding an
     open match.
   - Join a friend: a private team match against an in-game pair, entered
     through an invite link.
4. **Ready:** show the selected game, match length, and controls, with a clear
   Start / Find match / Join action. Put detailed control preferences and
   gameplay assistance in a separate Settings screen rather than the first
   view.

Use the existing court as a still menu scene. Do not run a looping match or
background video behind the menu. Keep the strongest hierarchy in the center
and preserve keyboard focus/selection as well as mouse interaction.

Use player-facing labels such as "Solo doubles," "Partner match," "Four-player
doubles," "court partner," and "rival." Do not expose implementation labels
like "CPU." Explain queue/search status, invite-link status, and errors in
plain language.

### Online team formation

- Existing online singles remains available.
- **Partner match:** match two individual online players against each other;
  each side also has a deterministic in-game court partner.
- **Four-player doubles:** support both open matchmaking and bringing a
  chosen teammate. An invited pair stays together; open matchmaking groups
  available players into teams of two.
- **Join a friend:** one person creates a private doubles room and shares its
  link; the second joins from their own device. They form one team against
  two deterministic in-game rivals.
- Continue to use anonymous, unranked matchmaking. A room or invite must not
  imply a persistent account or rating.
- A waiting room shows team seats, who is connected, and what action is
  needed. Do not launch until all required human seats are filled.
- For open four-player matchmaking, the first two available solo players form
  one team and the next two form the other. An invited teammate pair remains
  together. The server randomizes near/far ends so queue order does not select
  court advantage.
- Invite links expire after 10 minutes and are invalidated once a match starts.
  They identify a seat, not a profile. No spectators or new seats join after
  play begins.
- Reconnects restore the same human seat using its opaque resume token. Keep
  the match running with last accepted controls during a brief disconnect;
  void it if a player remains disconnected for 10 seconds.
- All human players must agree to a rematch. Any decline or a 30-second
  unanswered vote ends the room without starting another game.
- Anonymous players are identified in the match by role labels such as "You,"
  "Partner," and "Rival." Do not require a custom name or persistent identity.

## Doubles gameplay and rules

- Keep the standard 20-by-44-foot court and existing ball, kitchen, bounce,
  and fault behavior. Singles and doubles both use the same court boundaries.
- Model two distinct athletes per doubles side. Both partners recover to
  useful positions, cover open court, and avoid chasing the same ball when
  the controlled partner can make the shot. Partners must respect the kitchen
  and two-bounce rule; neither should tele-port or overlap the other.
- The person controls one athlete with the existing movement, aim, and shot
  controls. The court partner makes deterministic movement and shot decisions
  using the same fixed-step simulation. In friend matches and four-person
  matches, each person controls one assigned athlete.
- Use traditional doubles side-out scoring and serving order. Display the
  serving team's score, receiving team's score, and the server number (1 or
  2). Start the opening score at 0-0-2, with the opening team's only service
  turn marked as server 2. Serve position, receiver, partner position,
  side-out, and score parity must remain correct after points and at game
  start.
- Keep the current match lengths for local games. Online games remain one
  game to 11, win by 2, as previously selected.
- In-game HUD remains in its current position and visual style. For doubles,
  show both teammate names/roles, the three-part score call, and current
  server number. Avoid adding new large panels over the court.
- On point and match end, identify the winning team and handle rematch/leave
  actions for all four human seats when applicable.

## Visual direction

- Subject-specific visual language: blue pickleball court, painted white
  boundary lines, dark-green fence, and the bright ball as a restrained focus
  accent.
- Keep the existing game scene as the main visual rather than framing the
  product as a website or dashboard.
- Center the primary action and selection focus. Use one decision per screen
  with clear back/continue actions; avoid a long page of equally weighted
  controls.
- Use the existing in-game HUD for match continuity. Add only doubles
  information that changes the player's understanding of score or serving.
- Interface language is concise, sentence case, and based on what a player
  wants to do. Selection labels and explanatory text must not say "CPU" or
  similar implementation terms.

## Constraints and implementation calls

- Preserve the existing JavaScript, Three.js, game loop, deterministic RNG,
  and Node WebSocket server.
- Keep networked match decisions reproducible on all clients and the server.
  Assign stable athlete identities, team ownership, and input ordering before
  changing the serialized state hash.
- Advance the simulation version when deterministic doubles behavior or
  message shapes change. Reject incompatible clients before they join a
  room, as the current version handshake does.
- Use invite links with unguessable room tokens, expiration/cleanup, and
  explicit seat validation. No identity provider is introduced.
- Extend existing reconnect behavior to every online human seat: resume the
  same athlete from the last accepted state, then void after 10 seconds
  disconnected. Do not transfer a disconnected human's athlete to a partner or
  silently substitute another player.
- Require every human seat to approve a rematch; unanswered votes expire after
  30 seconds. No mid-match joining or spectators.
- Keep UI concerns separate from game rules: setup-screen choice configures
  the game, while the match and server enforce the same rule state.
- Keep the approved browser mockup as the menu reference. It is a layout and
  hierarchy direction, not a mandate to copy every sample color or phrase.

## Acceptance criteria

- Existing solo singles play and two-person online singles still work.
- A solo doubles match has four athletes, a useful court partner, legal
  positioning, and a complete game using official doubles serving/scoring.
- A person can join a friend from another device and play on the same team
  against a pair of in-game rivals.
- Partner match pairs two online people, each with a court partner.
- Four people can play online doubles as two teams through open matchmaking
  or by bringing a teammate, including correct seat ownership and match
  completion.
- All online participants and the server agree on deterministic state through
  serves, side-outs, scoring, reconnects, and rematches; incompatible versions
  are rejected before matchmaking.
- Tests cover opening service, server-number progression, score parity,
  side-outs, both doubles positions, partner movement/coverage, invalid or
  duplicate seat input, and four-client synchronization.
- The main menu has a centered game-first hierarchy, a separate setup flow,
  and no looping background video. Settings and help remain reachable without
  crowding the home screen.
- The existing in-match presentation remains visually unchanged except for
  the minimum doubles scoreboard/serve-order information.
- Player-facing copy contains no implementation labels such as "CPU."
- Build and existing tests pass, and an end-to-end browser check covers all
  entry paths and at least one online four-person match.

## Open implementation decisions

- The builder chooses a fair doubles positioning/recovery model that avoids
  partner collisions and stale court coverage, with testable examples.
- The builder chooses clear product wording for each setup and invite status,
  keeping the above mode meanings intact.
- The builder chooses a room cleanup policy consistent with the existing
  server's in-memory room lifecycle.

## Decisions added after design review

- The owner wants both four-player options: bring a teammate or find an open
  match.
- Same-desktop two-person play is excluded. "Play together" means two people
  on separate devices joining one online team.
- For four-person matchmaking, an invited teammate pair stays together;
  otherwise, the first two available players form one team and the next two
  form the other. Court ends are randomized.
- Reuse the current reconnect policy: resume the same seat from the last
  accepted state, then void after 10 seconds disconnected.
- Every human seat must agree to rematch; unanswered votes expire after
  30 seconds. No mid-match joining or spectators.

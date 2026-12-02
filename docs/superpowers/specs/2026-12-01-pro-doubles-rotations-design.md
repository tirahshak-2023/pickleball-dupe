# Pro Doubles Rotations Design

## Intent

Make doubles stacking predictable for players who want to hold a preferred side,
without adding those controls or movements to casual and standard local play.
Online partner matches use the same positioning behavior.

## Goals

- In local Pro controls, let the player choose a preferred side and apply the
  described serve and receive rotations.
- In online partner matches, retain the side chooser and run the same
  deterministic positioning behavior for each player.
- Remove the side chooser and automatic stacking transitions from non-Pro local
  play. Use the existing legal serve/receive positions there.
- Keep service rules and the player's direct WASD control intact.

## Non-goals

- Change scoring, service order, serve legality, shot movement, or singles play.
- Automatically move the player-controlled athlete during a receiving rally.
- Generalize this into an AI that continuously rearranges the whole team.

## Approaches

1. **Event-driven rotations (selected):** use serve and return-of-serve events
   to perform only the described positioning transitions. This is specific,
   testable, and does not interfere with ordinary rally movement.
2. **Continuous tactical positioning:** repeatedly assign both teammates to
   preferred roles. This is broader than requested and risks fighting player
   movement during a rally.
3. **Manual transitions only:** rely on WASD for every crossing. This does not
   meet the request for automatic positioning after serving.

## Behavior

- “Pro” means the local Pro controls preset. Show the side preference only for
  that preset in local play. Online partner matches are an explicit exception:
  retain their chooser and synchronized per-side preference. Do not show the
  chooser in non-Pro local play or online singles.
- The default preferred side is right. The behavior should also work
  symmetrically if a player chooses left.
- On serve, keep the partner deep near the baseline. Once the controlled
  player serves from the side opposite their preference, automatically move
  them across to the preferred side while keeping them deep. If they serve
  from their preferred side, they stay there.
- When receiving on the non-preferred side, stage only the partner just beyond
  that sideline at kitchen depth. After the controlled player hits the return
  of serve, walk the partner into the kitchen line on that side. The player
  remains under direct WASD control and can move to their preferred side.
- When receiving on the preferred side, do not stage the partner outside the
  court. Preserve normal court positioning.
- Non-Pro local doubles do not perform these stack-specific transitions or
  sideline staging. The server and serving partner occupy opposite baseline
  halves; the receiver and receiving partner occupy opposite court halves.
  Their positions follow service rules, not a preferred-side setting.

## Constraints and verification

- The outside-sideline position is only a temporary Pro/online receiving
  partner staging point; all players return to legal court positions before
  continuing play.
- Online transitions and preferences must remain deterministic across the
  server and clients. Update the online simulation version when deterministic
  behavior changes.
- Add focused tests for Pro serve rotations, receiving-partner walk-in timing,
  no chooser/stack behavior in non-Pro local play, and online state parity.
- Existing singles, doubles scoring, and online synchronization tests must
  continue to pass.

## Builder calls

- Use the game's existing serve and hit events as transition triggers; the
  receiving walk-in starts after the player's return-of-serve hit.
- Keep the chosen side preference in the existing online synchronization path
  for partner matches.

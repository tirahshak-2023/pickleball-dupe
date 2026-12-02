# Doubles Serving and Stacking Design

> Superseded for side-choice visibility and stacking transitions by
> [Pro Doubles Rotations Design](./2026-12-01-pro-doubles-rotations-design.md).
> The doubles scoring and legal service-position decisions below remain
> relevant.

## Intent

Make doubles serve setup and teammate positioning match the requested rules,
and let players choose their preferred side for stacked play.

## Goals

- Start the opening server in the right service court and preserve doubles
  server-number and side-out progression.
- Keep both serving teammates behind the baseline before the serve. Keep the
  receiver behind the baseline and the receiving partner near the kitchen.
- Add a left/right preferred-side choice to the doubles setup.
- In the Pro movement preset, let WASD positioning take precedence for the
  controlled athlete without adding a separate stack key.
- Preserve deterministic online simulations when formation settings affect
  player positions.

## Non-goals

- Redesigning scoring or the in-match UI beyond a clear setup choice and
  minimal control guidance.
- Changing singles behavior or adding four-human doubles controls.

## Approaches

1. **Setup preference with Pro movement override (selected):** choose a
   preferred side in doubles setup; Pro movement remains direct WASD control.
   This gives a deliberate default without adding a new gameplay key.
2. **Automatic stacking:** have the game choose and execute all crossings.
   This is simpler to operate, but does not meet the request for manual Pro
   positioning.
3. **In-match stack toggle:** add a dedicated key to swap sides. This is
   discoverable during play but adds another control and conflicts with the
   request to use WASD only in Pro.

## Proposed behavior

- Continue to use the match's server number and right-side state as the source
  of truth. The opening server serves from the right; server two serves from
  their current court side after server one loses service; partners change
  court sides after a point won by their team.
- Before a serve, place the server in the legal service court and both serving
  teammates behind the baseline. Keep the receiver in the legal receiving
  position. Stage only the receiving partner just beyond the sideline beside
  their kitchen position, then have them walk onto the court before the serve.
- Let the setup preference select the player's desired left/right side for
  doubles positioning. Service and receiving court rules take precedence over
  that preference.
- In Pro controls, WASD directly moves the controlled athlete and may override
  the preferred setup position. Do not add a separate stack hotkey. The court
  partner remains AI-controlled and must keep useful, non-overlapping
  coverage.
- Keep all position decisions deterministic across clients and the server;
  include any new match setting in synchronized state and version the online
  simulation if its behavior or state shape changes.

## Acceptance

- Tests verify opening-right service, server-two's current-side service,
  position assignments before serve, the receiver staying on court while
  their partner stages beyond the sideline and walks to the kitchen,
  preferred-side positioning, and Pro movement override.
- Existing singles and doubles tests pass; online partner simulations agree
  on state through serve, side-out, and scoring transitions.

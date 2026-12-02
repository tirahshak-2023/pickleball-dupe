# Pro Doubles Receiving Staging

## Intent

Keep the receiving pair from occupying the same in-court half in Pro/stacking
doubles, while preserving the player's requested stacking movement.

## Goals and non-goals

- At every stacking receive setup, stage the receiving partner who is assigned
  to the kitchen at the sideline, just outside the court.
- Keep that partner outside through the serve, then have the AI-controlled
  partner walk inside to their kitchen coverage after the return.
- In non-stacking doubles, keep the receiver and partner on opposite halves.
- Do not change serving positions, scoring, or the opening-player selection.

## Approaches

1. **Always stage the kitchen partner outside in stacking (recommended):**
   position them just outside the sideline on their assigned stacking half.
   This is explicit and prevents the partner from standing in-court on the
   receiver's half.
2. **Stage outside only when the receiver is on their non-preferred half:**
   this preserves the previous exception but leaves the kitchen partner
   in-court for other receiving setups, contrary to the new requirement.

## Design

For stacking doubles, `walkInSpots()` will place the receiving partner outside
the sideline at kitchen depth on the side indicated by that partner's
preferred/stacking position, regardless of which teammate is player-controlled
or whether the receiver is already on their preferred side. The partner stays
there while the serve is in flight and the AI walks them inside after the
return. Non-stacking receiving spots remain split across the two court halves.

This supersedes the earlier Pro design exception that kept the partner inside
when the receiver was already on their preferred side.

## Verification

Test staging for both receiver sides and for a non-player-controlled receiver,
confirm the partner remains outside until the return and then moves inside,
and retain non-Pro opposite-half coverage. Run the existing full test suite
and build.

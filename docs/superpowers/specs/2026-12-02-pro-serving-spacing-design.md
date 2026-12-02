# Pro Doubles Serving Spacing

## Intent

Prevent Pro doubles teammates from overlapping at the baseline when the
preferred-side player serves from the opposite service court.

## Goals and constraints

- Keep the server and partner on the same baseline half when their current
  Pro setup places them there.
- Give the non-server visible lateral clearance by positioning them outward,
  toward the sideline, only when their initial baseline positions would
  otherwise overlap.
- Apply the same rule to either team and either court end.
- Leave non-Pro positioning, receiving positions, serve rotations, and
  post-serve movement unchanged.

## Approaches

1. **Outward offset on the same half (recommended):** shift only the
   non-server toward the sideline when the Pro serve positions are too close.
   This preserves the requested same-half setup while avoiding overlap.
2. **Opposite-half placement:** separate the players by assigning the partner
   to the other baseline half. This conflicts with the requested same-half
   serve setup.

## Design and verification

When stacking is enabled, compare the server's serve position with the
partner's baseline position. If they share a half and are too close, offset
the partner outward to create roughly one metre of lateral separation while
keeping them inside the sideline. Otherwise retain the existing positions.
Cover the right-preference player serving from the left and the mirrored
opponent-side case with focused tests; verify ordinary Pro serve positions
and non-Pro behavior remain unchanged.

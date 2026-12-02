# Doubles Opening Player Design

## Intent

Let players choose which teammate starts on the right in local doubles, so the
opening server or receiver is not always the controlled player.

## Goals and non-goals

- In all local doubles matches, ask before play whether “You” or “Partner”
  starts on the right.
- Use that assignment for the controlled team at the start of each game in a
  match; keep the opponent assignment unchanged.
- Preserve the current server rotation, score calls, and Pro preferred-side
  movement.
- Do not add this choice to online partner matches or change singles.

## Approaches

1. **Per-match setup step (chosen):** show a focused starting-player choice
   after the user selects Solo doubles. It is visible and can differ each
   match.
2. **Saved setting:** put the choice in Settings and reuse it until changed.
   This reduces setup clicks but makes a match-start choice less discoverable.

## Design

The selection sets the controlled team's initial right-side player: “You”
selects player 0; “Partner” selects player 1. If that team serves first, its
right-side player is the opening server. If it receives first, that player
starts in the right receiving position. The opponent team retains the current
default assignment.

At the start of each game, reset the near team's right-side assignment to the
selected player. When a different team serves first in a later game, its
right-side player serves, preserving the rule that the opening serve starts
from the right.

The existing service sequence remains: the opening serving team has the
0–0–2 single-server exception; otherwise a server continues and switches
courts after scoring, server one hands the serve to their partner after losing
a rally, and server two's loss causes a side-out. The partner starts serving
from the side they occupied before the handoff. Current Pro movement may then
return players toward their preferred positions.

## Verification

Test both starting-player choices, opening serves from the right, receiving
assignments when the opponent serves first, and retention of the selected
player across games. Existing doubles scoring, non-Pro positioning, Pro
stacking, singles, and online tests must continue to pass.

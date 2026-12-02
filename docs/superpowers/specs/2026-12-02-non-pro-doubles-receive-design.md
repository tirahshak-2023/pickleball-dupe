# Non-Pro Doubles Receiving Positions

## Intent

Stop receiving teammates from appearing to exchange court halves when the server changes service courts. In non-Pro doubles, each teammate should stay on their assigned half; the player diagonally opposite the server receives.

## Goals and non-goals

- In non-Pro doubles, select the receiver from the server's service-court side and the receiving team's existing right-player assignment.
- Keep each receiving teammate on the same half across successive serves from opposite courts.
- Preserve the current serving rules, Pro/online stacking and staging, and manual player movement.
- Do not redesign doubles scoring or rally recovery behavior.

## Approaches

1. **Select the correct receiver for the server's court (chosen).** The receiving player is the teammate already assigned to the diagonal half; the partner remains on their own half. This avoids an unnecessary cross-court walk and matches the requested positioning.
2. **Keep one receiver regardless of service court.** This forces that player and partner to exchange halves when the server changes courts, which is the behavior the user wants removed.
3. **Freeze AI lateral movement during rallies.** This may hide some movement, but does not correct which athlete is assigned to receive and is not the root fix.

## Design

The current `receiverAthlete()` always chooses `rightPlayerIndex` for the receiving team, while `spots()` relocates that athlete to the diagonal position based on `serverX()`. When the server uses the other service court, the same athlete is consequently assigned the opposite half. In non-Pro doubles, choose the receiver index using whether the server is serving from their right or left court, and derive the receiving partner as the other teammate. Keep the existing court coordinates and serving setup. Leave receiver selection unchanged when stacking is enabled so Pro and online behavior are preserved.

Add a regression test covering consecutive non-Pro serves from opposite service courts: each receiving teammate must keep the same court half, while the diagonal receiver changes to the teammate already occupying that half. Online simulation behavior does not change, so its version remains unchanged.

The intended lateral change occurs only when the serving team legally changes service courts or teams change roles between points; players must not be sent across the court simply to become the receiver.

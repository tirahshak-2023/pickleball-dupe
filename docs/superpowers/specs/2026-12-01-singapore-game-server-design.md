# Singapore Game Server Design

> Superseded: the Singapore service is being retired in favor of a single
> Oregon service, per the user's request to keep only one instance running.

## Intent

Reduce the control delay for the game's mostly India-based online players by
hosting its authoritative WebSocket match server closer to them.

## Goals and non-goals

- Add a free Render web service in Singapore for the game and `/match`.
- Keep the existing service available until the new service passes validation.
- Preserve server-authoritative gameplay, deterministic ticks, HTTPS/WSS, and
  Render's test-and-build deployment gate.
- Do not promise zero latency; player connectivity and the free host's
  availability remain external factors.
- Do not add online replays. The user prefers online matches without them.
- Do not add client-side prediction, change the game simulation, or move to a
  paid host in this change.

## Approaches

- **New Singapore Render service (selected):** keep the current service while
  validating a second free service close to the usual players. This changes
  the shared URL but provides a rollback path and avoids disturbing the live
  service during setup.
- **Client-side prediction:** make local controls feel immediate without
  changing the server's authoritative simulation. This avoids a hosting move
  but was not the user's selected direction.
- **Paid or different hosting provider:** could provide more region choices
  or always-on compute, but adds cost and migration work before a closer free
  Render region has been measured.

## Design

Render lists Singapore as its closest available region for India. Its
Blueprint documentation defaults an unspecified region to Oregon, while its
region documentation says an existing service cannot be moved in place.
Therefore, add a second, distinctly named web service in `render.yaml` with
`region: singapore`, retaining the current service definition and URL while
the new service is tested. Both services use the same build command, tests,
start command, and free plan. After validation, share the new service URL with
players in India; the old URL remains a separate rollback option and does not
redirect to Singapore.

Measure the current and Singapore services from the same India-based network
using repeated online input-to-tick acknowledgements after each service is
awake. Compare median and 95th-percentile delay over at least 30 samples. Only
recommend switching the shared URL if Singapore has a lower median delay and
does not worsen the 95th percentile. Otherwise, keep the current URL and
report the measured results rather than claiming the move fixed the lag.

Provide `scripts/measure-latency.mjs` to run this comparison using the existing
online input/tick protocol without adding a production ping endpoint.

Online replays remain unavailable by design. Offline replay behavior is
unchanged.

## Constraints and acceptance

- The new service must build with `npm ci --include=dev && npm test && npm run
  build`, serve the game over HTTPS, and accept secure WebSocket matchmaking.
- Two clients must match and advance through deterministic server ticks without
  a state-hash mismatch.
- The new service must show lower median input-to-tick delay from an India-based
  network, with no worse p95, before it is recommended as the primary URL.
- Free Render services may spin down after inactivity, so cold-start delay and
  other free-tier limitations remain.
- Creating the second service and validating it requires access to the user's
  Render account; no existing service or URL is removed as part of setup.

# Request and response contract

The API accepts JSON POST and legacy GET. OPTIONS handles browser preflight.
Malformed JSON or non-object input returns 400 `BAD_REQUEST`; other methods
return 405. Responses and errors use JSON and `Cache-Control: no-store`.

| Field | Purpose |
|---|---|
| `action` | One of the action names in `src/server/contracts.ts` |
| `code` | Four-digit room code for room operations |
| `lifecycleVersion` | Required current generation for mutations; checked again by atomic SQL |
| `hostToken` | Original room controller credential |
| `id`, `playerToken` | Player identity and private session credential |
| `hostAccessToken` | Host account session for account operations and `operationsStatus` |
| `target` | Action-specific choice, validated by its handler |

Success returns a public room view for room actions: `code`, `phase`, `round`,
`lifecycleVersion`, `matchId`, `players`, `phaseClock`, `discussion`, and the
authenticated caller's private `me` when appropriate. Role-specific fields stay
inside the authorized projection in `src/server/views.ts`. No shared response
cache exists. In-flight client reads are shared only for identical full payloads
(including credentials), expire on completion/failure, and return independent objects.

Errors are `{ "error": "CODE" }`. The client attaches `error.code` and
`error.status`; network failures use `NETWORK_ERROR`, timeouts `REQUEST_TIMEOUT`,
and invalid JSON responses `INVALID_RESPONSE`. Mutations are never automatically
retried because their first attempt may have committed.

`X-Request-Id` correlates a response with structured logs. `Server-Timing` reports
application duration; it excludes client network transit. Logs contain only
request ID, allowlisted action, status, duration, room code, public phase and
generation. They exclude bodies, headers, PINs, tokens, names, roles and targets.

`operationsStatus` requires a valid host account session. It returns public phase
clocks for at most 1000 active rooms and per-isolate counters. The counters are
not a global or durable aggregate. A `truncated` response requires narrower
monitoring instead of treating missing rooms as recovered.

## Duelist bonus

The host can turn off `enabledRoles.duelist` in Rules. At the deal one human Village or Mafia seat gets the bonus without changing its primary role. It stays with that seat after swaps and recruitment. The draw excludes independent roles and bots. Kids mode and games with fewer than three players have no draw.

Starting in round 2, dawn includes a ten-second challenge window before regular discussion. The server publishes only `duelWindow.endsAt` and `duelWindow.pausedAt` with discussion status `duel_window`. It uses the room clock, so pausing freezes the timer and reconnecting never extends it. The window requires an assigned, unspent bonus and at least three living seats. A hidden holder's death does not change the public countdown. While a last shot is pending, its resolution takes priority and the window begins afterwards.

Only the holder sees `me.duelist`, `me.canDuel`, `me.duelUsed` and `me.duelTarget`. A living holder may submit `challengeDuel` during the window with authenticated credentials, the current lifecycle version and another living seat as `target`. Expiration leaves the bonus unused for a later dawn. A successful request immediately spends the bonus and reveals both names in randomized order (`duel.ids`) without disclosing the initiator. Each gets a 30-second defense and there are no replies. The host opens the direct ballot with `startVote` after the defenses. Only other living players vote, choosing one of the pair for elimination. Use `voteEligibleCount` for the denominator. Normal lawyer protection and elimination effects apply.

A tied ballot (including zero votes on both sides) and a lawyer save both return to `day` in the same round. A tie reports `lastEvent: duel_tie`. A decisive vote against the protected contestant reports `lastEvent: lawyer_saved`, `lastSaved: true` and `tie: false`. The spent bonus stays spent and the lawyer’s chosen protection remains in effect for that round. Both contestants stay, the judge retains their ability, and the original discussion and ballot rules resume for all living players. The duel votes and readiness marks are cleared. The duel and regular ballots are recorded separately in match review. An ordinary tie or lawyer save in the subsequent regular ballot still ends the day. A contestant leaving during the duel cancels it and restores the same ordinary flow with the bonus spent. Automatic rooms use the same challenge window, defenses and vote rules.

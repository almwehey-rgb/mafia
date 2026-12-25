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

Only the holder gets `me.duelist`, `me.canDuel`, `me.duelUsed` and a pending `me.duelTarget`. During the day, submit `challengeDuel` with the authenticated seat, lifecycle version and a different living `target`. A successful selection locks the choice. If a player in the pair leaves before the reveal, the choice is released.

Once the regular discussion is complete, the first `startVote` reveals only `duel.ids` in random order. The room stays in day for two 30-second defense turns with no reply queue. The next `startVote` proceeds to a direct ballot. Only other living players may vote, only for a duelist. Use `voteEligibleCount` for the denominator. A tie eliminates neither contestant and does not consume the judge's ability. Lawyer protection and standard elimination effects still apply. The vote summary carries the same pair in `voteSummary.duel.ids`. Automatic rooms use the same flow.

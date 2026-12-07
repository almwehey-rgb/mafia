# Betrayal Night

Optional `mafia_recruitment` room rule, disabled by default and in Kids mode. The living Mafia boss may commit one recruitment attempt per match on an enabled Mafia kill night, before submitting an assassination target. It replaces the entire faction kill even when it fails. The attempt survives leader changes and resets with a new match.

The boss selects a living non-Mafia player. With the separate `mafia_recruit_all_roles` option disabled, only an ordinary, unjailed citizen receives an offer. With it enabled, any unjailed non-Mafia role, including independent roles, may receive one. They have 30 seconds to accept or decline; no reply counts as refusal. The fixed response window also applies to ineligible targets so readiness does not disclose their role. Pausing the game pauses this window. Bots may accept or decline an offer.

Acceptance is resolved at dawn, after attacks and before investigations and the revealer count. The target must survive and remain eligible; the recruiting boss must not be blocked. The new member wins with Mafia and can access its team and chat. Other role attacks continue normally. The normal Mafia parity victory check runs after conversion.

If a special-role player joins while the all-role option is enabled, one surviving ordinary citizen is chosen uniformly at random to receive their previous card. If no such citizen exists, that role leaves the match. The recipient privately sees their new role and confirms it; its abilities become usable from the next night and spent charges remain spent. A jailer may select a prisoner during the preceding day for that night. A pending confirmation never holds the game open. The card's new owner gets its faction and win condition, but not the former owner's private investigations or personal moderation history. The original owner's action for the recruitment night is still resolved.

An inherited Cupid may use an unused bond once from the next eligible night after confirming the card, including after the usual second-night window. A bond already performed stays spent and cannot be repeated.

An inherited Jester's vote-elimination win requires both confirmation and the start of the following night. If eliminated before either condition, the player is eliminated without a Jester win; the match continues or ends under the normal victory rules. This applies to direct voting and a trial verdict. An original Jester without an inherited card retains the standard rule.

Everyone sees a generic recruitment-attempt announcement at dawn. Mafia sees whether the target joined, without a failure reason. Target, boss and detailed outcome are revealed publicly only when the match ends.

Recruitment and replies use the existing atomic transition RPC. No schema migration is required. Test with `node --test --test-isolation=none tests/recruit-all-roles.test.mjs tests/recruit-all-sql.test.mjs tests/recruitment.test.mjs tests/recruitment-client.test.mjs`.

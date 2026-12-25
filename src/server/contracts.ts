// Shared protocol vocabulary; request/response shape documented in docs/protocol.md.
// Host-code operations are authenticated independently of room controllers.
const REQUEST_ACTIONS=["persuasionVote","acknowledgeRole","act","addBot","adminState","advanceVerdict","beginNight","claimSeat","controlDiscussion","create","createAdminInvite","createReplacement","electMafiaLeader","endGame","expelPlayer","finishDiscussion","health","hostLogin","hostLogout","hostPreferences","id","jail","join","joinSpectator","kick","lastShot","lawyerProtect","leaderboard","leave","listSnapshots","messages","moderationLog","mute","ok","operationsStatus","passDiscussion","requestDiscussionReply","profile","recoverProfile","redeemAdminInvite","report","resolveNight","resolveVote","restart","restoreSnapshot","returnToLobby","revokeAdminAccess","saveWill","sendMessage","setDiscussionClaim","spectatorState","start","startDiscussion","startVote","state","systemStatus","togglePause","transferHost","vote","warnPlayer","operationsStatus"];
REQUEST_ACTIONS.push('hostCodes');
REQUEST_ACTIONS.push('readyPhase','readNotices');
REQUEST_ACTIONS.push('offerRecruitment','answerRecruitment','challengeDuel');

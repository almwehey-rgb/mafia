function adminPlayerView(player: any) {
  const state = roleState(player);
  return { id: player.id, name: player.name, role: player.role, alive: player.alive,
    action: player.action_target || null, vote: player.vote_target || null,
    mafiaCountResult: state.mafiaCountResult || null,
    investigations: results(player), will: player.will_text || "",
    bullets: state.bullets, life: state.life, poison: state.poison,
    claim: state.discussionClaim, promoted: state.promotedBoss === true, leaderVote:state.leaderVote || null,
    warnings: state.warnings || [], elimination: state.elimination || null };
}
function reviewNightActors(room:any, players:any[], locked:boolean) {
  const escortTarget = room.round === 1 ? null : players.find((x) => x.alive && x.role === "escort" && x.id !== room.jailed_player)?.action_target;
  return players.filter((x) => {
    if (room.round === 1) return x.alive && x.role === "detective";
    if (!x.alive || !roleAbilityReady(room,x) || x.id === room.jailed_player || x.id === escortTarget) return false;
    if (mafiaRole(x.role)) return !currentRecruitment(room) && mafiaKillEnabledForRound(room) && !locked;
    if (x.role === "jailer") return players.some((p) => p.alive && p.id === room.jailed_player) && room.jailer_executions > 0;
    if (x.role === "vigilante") return false;
    if (x.role === "revealer") return !roleState(x).mafiaCountResult && !roleState(x).revealerUsed;
    if (x.role === "tracker") return true;

    if (x.role === "doctor") return doctorAvailable(room);
    if (x.role === "witch") return roleState(x).life !== false || roleState(x).poison !== false;
    if (x.role === "cupid") return canUseCupid(room,x);
    return ["doctor", "detective", "serial_killer", "escort", "revealer", "tracker"].includes(x.role);
  });
}
function publicView(room: any, players: any[], meId?: string, host = false) {
  observeRoom(room);
  const me = players.find((x) => x.id === (meId || (host ? room.host_player_id : undefined)));
  const lawyer = players.find((x) => x.alive && x.role === "lawyer" && roleAbilityReady(room,x));
  const jailer = players.find((x) => room.phase === 'day' ? canPrepareJail(room,x) : x.alive && x.role === 'jailer' && roleAbilityReady(room,x));
  const limit = detectiveLimit(room, players);
  const locked = isMafiaLocked(room, players);
  const settings = enabledRoles(room.enabled_roles);
  const now = Date.now();
  const votingActive = ["vote", "nomination", "verdict"].includes(room.phase === "paused" ? settings.paused_phase : room.phase);
  const nightRoles = reviewNightActors(room, players, locked).filter(x => x.role !== "cupid" || selected(x).length < 2);
  const nightReady = !recruitmentWaiting(room) && nightRoles.every((x) => x.role === "detective" ? selected(x).length >= limit : x.role === "cupid" ? selected(x).length >= 2 : Boolean(x.action_target));
  return {
    code: room.code, phase: room.phase, round: room.round, lifecycleVersion: room.lifecycle_version || 0, matchId: room.match_id || null,
    matchReview: finishedReview(room, players, meId, host),
    canControl: host, hostPlayerId: room.host_player_id || null,
    phaseClock: { startedAt: new Date(room.phase_started_at).getTime(), pausedAt: room.enabled_roles?.pending_shot && room.phase !== "finished" ? (room.enabled_roles.pending_shot.startedAt || new Date(room.phase_started_at).getTime()) : room.phase_paused_at ? new Date(room.phase_paused_at).getTime() : null, seconds: phaseSeconds(room) },
    serverTime: now,
    discussion: discussionView(room, now),
    mafiaCount: room.mafia_count, detectiveCount: room.detective_count,
    detectiveQuestions: detectiveQuestionCount(room.detective_questions), jailerExecutions: room.jailer_executions,
    enabledRoles: { ...settings, mafia_kill_enabled: mafiaKillEnabledForRound(room) },
    lastEvent: room.last_event, lastDeaths: room.last_deaths || [],
    recruitmentReveal: room.phase==='finished'&&room.enabled_roles?.recruitment_state ? (()=>{const r=room.enabled_roles.recruitment_state;return {round:r.round,bossName:players.find(p=>p.id===r.bossId)?.name||'',targetName:players.find(p=>p.id===r.targetId)?.name||'',outcome:r.resolved?r.outcome:'unfinished'};})() : undefined,
    voteSummary: !votingActive && room.enabled_roles?.vote_summary ? { ...room.enabled_roles.vote_summary, counts: (room.enabled_roles.vote_summary.counts || []).map((item: any) => ({ id: item.id, name: item.name, count: item.count, ...(settings.public_voting && Array.isArray(item.voters) ? { voters: item.voters.map((v: any) => ({ id: v.id, name: v.name })) } : {}) })) } : null,
    eliminations: (room.last_deaths || []).map((id: string) => { const p = players.find((x) => x.id === id); const elimination = roleState(p || {}).elimination; return { id, name: p?.name || "", reason: elimination?.reason || "eliminated", round: elimination?.round ?? null, at: elimination?.at ?? null, detail: elimination?.reason === "host_expelled" ? elimination.detail : undefined }; }),
    pendingShot: room.phase !== "finished" && room.enabled_roles?.pending_shot ? { id: room.enabled_roles.pending_shot.id, playerId: room.enabled_roles.pending_shot.playerId, resolving: room.enabled_roles.pending_shot.resolving === true, target: (host || me?.id === room.enabled_roles.pending_shot.playerId) ? room.enabled_roles.pending_shot.target : undefined } : null,
    lastEliminated: room.last_eliminated, lastSaved: room.last_saved, winner: room.winner,
    winnerPlayer: room.winner_player,
    survivorWinner: ["mafia", "village"].includes(room.winner) ? players.find((x) => x.alive && x.role === "survivor")?.id || null : null,
    accusedPlayer: room.accused_player,
    players: players.map((x) => ({
      id: x.id, name: x.name, alive: x.alive,
      isBot: x.is_bot === true,
      muted: host ? roleState(x).muted === true : undefined,
      warningCount: host ? (roleState(x).warnings || []).length : undefined,
      connected: now - new Date(x.last_seen).getTime() < 9000,
      role: (host && room.phase === "finished") || (!x.alive && settings.reveal_dead_roles) ? x.role : undefined,
      will: (room.phase === "finished" || !x.alive) && x.will_text ? x.will_text : undefined,
    })),
    me: me ? !me.alive ? { id: me.id, name: me.name, alive: false, role: me.role, isHost: host && room.host_player_id === me.id && room.enabled_roles?.controller_spectator === true } : {
      id: me.id, name: me.name, alive: me.alive, role: me.role,
      isHost: room.host_player_id === me.id,
      warnings: roleState(me).warnings || [],
      discussionRepliesLeft: Math.max(0, 2 - (room.enabled_roles?.discussion_reply_usage?.[me.id] || 0)),
      promotedBoss: me.role === "mafia_boss" && roleState(me).promotedBoss === true,
      recruitment: mafiaRole(me.role)&&settings.mafia_recruitment ? recruitmentView(room,players,me) : undefined,
      recruitmentOffer: recruitmentEligible(room,me)&&currentRecruitment(room)?.targetId===me.id&&!currentRecruitment(room).resolved&&['night','paused'].includes(room.phase)&&currentRecruitment(room).response!=='unavailable' ? {deadline:currentRecruitment(room).deadline,response:currentRecruitment(room).response,open:room.phase==='night'&&recruitmentWaiting(room)} : undefined,
      inheritedRole: roleState(me).inheritedRole || undefined,
      roleAbilityReady: roleAbilityReady(room,me),
      cupidAvailable: me.role === 'cupid' ? canUseCupid(room,me) : undefined,
      recruited: roleState(me).recruited===true,
      recruitmentResult: currentRecruitment(room)?.targetId===me.id&&currentRecruitment(room).resolved&&currentRecruitment(room).response==='accept' ? {joined:currentRecruitment(room).joined===true} : undefined,
      discussionClaim: me.role === "mafia_boss" && roleState(me).discussionClaim === true,
      discussionChoiceMade: me.role === "mafia_boss" && typeof roleState(me).discussionClaim === "boolean",
      discussionChoiceLocked: typeof roleState(me).discussionClaim === "boolean" || room.round > 1 || Boolean(room.enabled_roles?.discussion_state),
      jailed: room.round !== 1 && room.jailed_player === me.id,
      jailerSelected: me.role === "jailer" ? room.jailed_player : undefined,
      jailedPlayer: me.role === "jailer" && room.jailed_player ? players.find((x) => x.id === room.jailed_player)?.name : undefined,
      executionsLeft: me.role === "jailer" ? room.jailer_executions : undefined,
      doctorLastTarget: me.role === "doctor" ? room.doctor_last_target : undefined,
      mafiaLastTarget: mafiaRole(me.role) ? mafiaLastTarget(players) : undefined,
      doctorAvailable: me.role === "doctor" ? doctorAvailable(room) : undefined,
      doctorProtectionRounds: me.role === "doctor" ? null : undefined,
      mafiaLocked: mafiaRole(me.role) ? locked : undefined,
      mafiaCountResult: me.role === "revealer" ? roleState(me).mafiaCountResult || null : undefined,
      revealerUsed: me.role === "revealer" ? roleState(me).revealerUsed === true : undefined,
      trackerResults: me.role === "tracker" ? roleState(me).trackerResults || [] : undefined,
      judgeUsed: me.role === "judge" ? roleState(me).judgeUsed === true : undefined,
      switcherUsed: me.role === "switcher" ? roleState(me).switcherUsed === true : undefined,
      roleSwapNotice: roleState(me).roleSwapNotice?.round === room.round ? roleState(me).roleSwapNotice : undefined,
      investigationResults: me.role === "detective" ? results(me).filter((r: any) => r.round < room.round || !(room.phase === "night" || (room.phase === "paused" && settings.paused_phase === "night"))) : undefined,
      selectedIds: me.role === "detective" || me.role === "cupid" ? selected(me) : undefined,
      charges: ["vigilante", "witch"].includes(me.role) ? roleState(me) : undefined,
      questionsUsed: me.role === "detective" ? selected(me).length : undefined,
      questionLimit: me.role === "detective" ? limit : undefined,
      mafiaTeam: mafiaRole(me.role) && !["lobby", "reveal", "finished"].includes(room.phase) && !(room.phase === "paused" && settings.paused_phase === "reveal") && !((room.phase !== "night" && !(room.phase === "paused" && settings.paused_phase === "night")) && roleState(me).recruited === true && roleState(me).recruitedRound === room.round)
        ? players.filter((x) => mafiaRole(x.role) && ((room.phase === "night" || (room.phase === "paused" && settings.paused_phase === "night")) || !(roleState(x).recruited === true && roleState(x).recruitedRound === room.round))).map((x) => ({ id: x.id, name: x.name, role: x.role, alive: x.alive })) : undefined,
      leaderElection: mafiaRole(me.role) && room.enabled_roles?.leader_election?.pending === true,
      leaderVote: mafiaRole(me.role) ? (room.enabled_roles?.leader_election?.former ? room.enabled_roles.leader_election.votes?.[me.id] : roleState(me).leaderVote) || null : undefined,
      leaderFormer: mafiaRole(me.role) ? room.enabled_roles?.leader_election?.former : undefined,
      leaderDeadline: mafiaRole(me.role) ? room.enabled_roles?.leader_election?.deadline : undefined,
      acted: me.role === "detective" ? selected(me).length >= limit : me.role === "cupid" ? selected(me).length >= 2 : Boolean(me.action_target),
      voted: Boolean(me.vote_target),
      phaseReady: roleState(me).phaseReady === `${room.round}:${room.phase}`,
      voteTarget: me.vote_target || null,
      acknowledged: roleState(me).ack === true,
      willText: me.will_text || "",
      muted: roleState(me).muted === true,
    } : undefined,
    nightReady: host ? nightReady : undefined,
    nightResolutionBlocked: host ? recruitmentWaiting(room) : undefined,
    lawyerReady: host ? !lawyer || Boolean(lawyer.action_target) : undefined,
    jailerReady: host ? !jailer || Boolean(room.jailed_player) : undefined,
    voteCount: players.filter((x) => x.alive && x.vote_target).length,
    roleReadyCount: players.filter((x) => roleState(x).ack === true).length,
  };
}

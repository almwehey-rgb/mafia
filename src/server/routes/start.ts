function drawInitialMafia(playerIds: string[], mafiaCount: number, previousMafia: Set<string>) {
  const available = playerIds.map(id => ({id, weight: previousMafia.has(id) ? 1 : 2}));
  const team: string[] = [];
  for (let seat = 0; seat < mafiaCount; seat++) {
    let ticket = Math.floor(Math.random() * available.reduce((total, player) => total + player.weight, 0));
    const index = available.findIndex(player => (ticket -= player.weight) < 0);
    const [player] = available.splice(index, 1);
    team.push(player.id);
  }
  const boss = randomItem(team);
  return new Map<string, string>(team.map(id => [id, id === boss ? "mafia_boss" : "mafia"]));
}

async function routeStart(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      if (!host) return out({ error: "UNAUTHORIZED" }, 403);
      players = players.filter((p) => !p.left_at);
      if (action === "restart" ? ["lobby", "finished"].includes(room.phase) : !["lobby", "finished"].includes(room.phase)) return out({ error: "INVALID_ACTION" }, 400);
      if (players.length < 2) return out({ error: "NEED_2_PLAYERS" }, 400);
      if (players.length > 20) return out({ error: "ROOM_FULL" }, 409);
      if (!Number.isSafeInteger(body.lifecycleVersion) || body.lifecycleVersion !== (room.lifecycle_version || 0)) return out({ error: "STALE_GAME" }, 409);
      for (const key of ["mafiaCount", "detectiveCount"]) {
        if (body[key] != null && (!Number.isInteger(body[key]) || body[key] < (key === "mafiaCount" ? 1 : 0) || body[key] > 20)) return out({ error: "INVALID_SETTINGS" }, 400);
      }
      let selectedRoles = { ...enabledRoles(body.enabledRoles || room.enabled_roles || defaultEnabledRoles), admin_access:room.enabled_roles?.admin_access || null };
      if (selectedRoles.kids_mode) {
        if (players.length < 4) return out({ error: "KIDS_NEED_4_PLAYERS" }, 400);
        selectedRoles = { ...selectedRoles, doctor:true, detective:true, lawyer:false, jailer:false, vigilante:false, witch:false, serial_killer:false, jester:false, cupid:false, revealer:false, escort:false, reveal_dead_roles:true, allow_no_vote:true, full_trial:false, godfather_innocent:false, mafia_kill_start_round:2, mafia_kill_mode:"after_first", mafia_kill_enabled:true, mafia_no_repeat:false, doctor_no_repeat:false, public_voting:false, discussion_mode:"off", phase_seconds:60, action_deadline:true };
      }
      const requestedMafia = selectedRoles.kids_mode ? 1 : Math.max(1, Number(body.mafiaCount) || room.mafia_count);
      const mafiaCount = players.length < 4 ? 1 : Math.min(Math.floor((players.length - 1) / 2), requestedMafia);
      const doctor = selectedRoles.doctor && players.length >= 4 ? 1 : 0;
      const lawyer = selectedRoles.lawyer && players.length >= 5 ? 1 : 0;
      const jailer = selectedRoles.jailer && players.length >= 6 ? 1 : 0;
      const vigilante = selectedRoles.vigilante ? 1 : 0;
      const witch = selectedRoles.witch ? 1 : 0;
      const serialKiller = selectedRoles.serial_killer ? 1 : 0;
      const jester = selectedRoles.jester ? 1 : 0;
      const cupid = selectedRoles.cupid ? 1 : 0;
      const escort = selectedRoles.escort ? 1 : 0;
      const revealer = selectedRoles.revealer ? 1 : 0;
      const fixed = doctor + lawyer + jailer + vigilante + witch + serialKiller + jester + cupid + escort + revealer;
      const maxDetectives = players.length < 3 ? 0 : Math.min(8, Math.max(0, players.length - mafiaCount - fixed));
      const detectiveCount = selectedRoles.kids_mode ? 1 : selectedRoles.detective ? Math.min(maxDetectives, Math.max(0, Number.isFinite(+body.detectiveCount) ? +body.detectiveCount : room.detective_count)) : 0;
      const detectiveQuestions = selectedRoles.kids_mode ? 1 : detectiveQuestionCount(body.detectiveQuestions ?? room.detective_questions);
      const totalRoles = mafiaCount + fixed + detectiveCount;
      if (totalRoles > players.length) return out({ error: "TOO_MANY_ROLES" }, 400);
      const {data: priorMafia, error: priorMafiaError} = await db.rpc('mafia_previous_mafia_players', {p_room: code});
      if (priorMafiaError) throw priorMafiaError;
      const previousMafia = new Set<string>((priorMafia || []).map((player: {player_id:string}) => player.player_id));
      const mafiaRoles = drawInitialMafia(players.map(player => player.id), mafiaCount, previousMafia);
      const roles = shuffle([...Array(doctor).fill("doctor"), ...Array(lawyer).fill("lawyer"), ...Array(jailer).fill("jailer"), ...Array(vigilante).fill("vigilante"), ...Array(witch).fill("witch"), ...Array(serialKiller).fill("serial_killer"), ...Array(jester).fill("jester"), ...Array(cupid).fill("cupid"), ...Array(escort).fill("escort"), ...Array(revealer).fill("revealer"), ...Array(detectiveCount).fill("detective"), ...Array(players.length - totalRoles).fill("citizen")]);
      let nextRole = 0;
      (selectedRoles as any).leader_election = null;
      const assignments = players.map(player => {
        const role = mafiaRoles.get(player.id) ?? roles[nextRole++];
        const ack = player.is_bot === true;
        const state = role === "vigilante" ? { bullets: 1, ack } : role === "witch" ? { life: true, poison: true, ack } : { ack };
        return { id: player.id, role, state };
      });
      const { data: transition, error } = await db.rpc(action === "restart" ? "mafia_restart_match" : "mafia_start_match", {
        p_code: code, p_version: body.lifecycleVersion, p_host_token: body.hostToken || null,
        p_player_id: body.id || null, p_player_token: body.playerToken || null,
        p_assignments: assignments, p_settings: selectedRoles,
        p_mafia: mafiaCount, p_detectives: detectiveCount, p_questions: detectiveQuestions,
      });
      if (error) {
        const accessError=['ACCESS_CODE_DISABLED','ACCESS_CODE_EXHAUSTED'].find(key=>String(error.message).includes(key));
        if(accessError)return out({error:accessError},403);
        throw error;
      }
      if (transition?.error) return out({ error: transition.error }, transition.error === "UNAUTHORIZED" ? 403 : 409);
      if (transition?.ok !== true) throw new Error("START_FAILED");
      ({ room, players } = await load(code));
      return out(publicView(room, players, undefined, true));
    
  }
}

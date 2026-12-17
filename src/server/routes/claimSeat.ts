async function routeClaimSeat(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      const replacementCode = cleanText(body.replacementCode, 12).toUpperCase();
      const target = players.find((x) => x.replacement_code === replacementCode && (!x.replacement_expires_at || new Date(x.replacement_expires_at).getTime() > Date.now()));
      const name = cleanText(body.name, 20);
      if (!target || target.left_at || !name) return out({ error: "REPLACEMENT_NOT_FOUND" }, 404);
      if(players.some(p=>p.id!==target.id&&p.name.trim().toLowerCase()===name.toLowerCase()))return out({error:'NAME_TAKEN'},409);
      requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
      const playerToken = crypto.randomUUID();
      const profileToken = cleanText(body.profileToken, 80) || crypto.randomUUID();
      // Keep each occupant's contribution separate even though the seat ID is reused.
      if (room.enabled_roles?.match_review && room.phase !== "lobby") {
        const review = room.enabled_roles.match_review;
        const formerId = "former:" + crypto.randomUUID();
        for (const turn of Object.values(review) as ReviewTurn[]) {
          for (const ballot of turn.ballots || []) {
            if (ballot.voter === target.id) ballot.voter = formerId;
            if (ballot.choice === target.id) ballot.choice = formerId;
          }
          if (turn.eliminatedId===target.id) turn.eliminatedId=formerId;
          if (turn.accused===target.id) turn.accused=formerId;
          for (const action of turn.actions || []) for (const check of action.checks || []) {
            if (check.id===target.id) check.id=formerId;
          }
          for (const entry of [...(turn.actions || []), ...(turn.highlights || [])]) if (entry.id === target.id) entry.id = formerId;
        }
        if (room.phase === "finished") {
          room.enabled_roles.persuasion_replacements = [...new Set([...(room.enabled_roles.persuasion_replacements || []),target.id])];
          for (const ballot of room.enabled_roles.persuasion_votes || []) {
            if (ballot.voter===target.id) ballot.voter=formerId;
            if (ballot.target===target.id) ballot.target=formerId;
          }
        }
        review[formerId] = {phase:"replacement", round:room.round, former:{id:formerId,name:target.name,goal:room.phase==="finished"?reviewObjective(room,target):null}};
        await persist(db.from("mafia_rooms").update({enabled_roles:room.enabled_roles}).eq("code",code));
      }
      const {reviewVote, ...seatState} = roleState(target);
      await persist(db.from("mafia_players").update({ name, ...(reviewVote ? {role_state:seatState} : {}), session_token: playerToken, profile_token: profileToken, replacement_code: null, replacement_expires_at: null, last_seen: new Date().toISOString() }).eq("room_code", code).eq("id", target.id));
      ({ room, players } = await load(code));
      await audit(code, action, "ok", started);
      return out({ ...publicView(room, players, target.id), playerToken, profileToken, playerId: target.id });
    
  }
}

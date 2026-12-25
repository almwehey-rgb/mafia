async function routeVote(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      const target = players.find((x) => x.id === body.target);
      const duel = publicDuel(room);
      if (duel && (duel.ids.includes(me?.id) || !duel.ids.includes(body.target) || body.target === "SKIP"))
        return out({error:"INVALID_VOTE"}, 400);
      const nomination = ["nomination", "vote"].includes(room.phase);
      const verdict = room.phase === "verdict";
      const skip = body.target === "SKIP" && enabledRoles(room.enabled_roles).allow_no_vote;
      const verdictChoice = ["GUILTY", "INNOCENT"].includes(body.target);
      if (!me?.alive || (!nomination && !verdict) || (nomination && !skip && (!target?.alive || target.id === me.id)) || (verdict && (!verdictChoice || me.id === room.accused_player))) return out({ error: "INVALID_VOTE" }, 400);
      const choice = verdict ? body.target : skip ? "SKIP" : target!.id;
      const change = me.vote_target && me.vote_target !== choice && room.enabled_roles?.match_review;
      const state = roleState(me);
      const key = room.round+":"+(duel ? "duel" : room.phase);
      const changes = state.reviewVote?.key === key ? state.reviewVote.changes + 1 : 1;
      await persist(db.from("mafia_players").update({ vote_target: choice,
        ...(change ? {role_state:{...state,reviewVote:{key,changes}}} : {}) }).eq("room_code", code).eq("id", me.id));
      ({ room, players } = await load(code));
      return out(publicView(room, players, me.id));
    
  }
}

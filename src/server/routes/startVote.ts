async function routeStartVote(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      if (!host) return out({ error: "UNAUTHORIZED" }, 403);
      if (room.phase !== "day") return out({ error: "INVALID_ACTION" }, 409);
      if (!discussionView(room, Date.now(), players).complete) return out({ error: "WAITING_DISCUSSION" }, 409);
      const duel = currentDuel(room);
      const lawyer = players.find((x) => x.alive && x.role === "lawyer" && roleAbilityReady(room,x)), jailer = players.find((x) => canPrepareJail(room,x));
      if (!duel && lawyer && !lawyer.action_target && !phaseExpired(room)) return out({ error: "WAITING_LAWYER" }, 409);
      if (!duel && jailer && !room.jailed_player && !phaseExpired(room)) return out({ error: "WAITING_JAILER" }, 409);
      await persist(db.from("mafia_players").update({ vote_target: null }).eq("room_code", code));
      if (duel && !duelParticipantsReady(duel, players)) return out({ error:"STALE_GAME" }, 409);
      // Finish any challenge already queued by the preceding server version.
      if (duel && !duel.announced) {
        await openDuel(room, duel);
        ({room, players} = await load(code));
        return out(publicView(room, players, me?.id, host));
      }
      const phase = !duel && enabledRoles(room.enabled_roles).full_trial ? "nomination" : "vote";
      await persist(db.from("mafia_rooms").update({ phase, accused_player: null, last_event: null, last_deaths: [], last_eliminated: null, last_saved: false }).eq("code", code));
      ({ room, players } = await load(code));
      await botVotes(room, players);
      ({ room, players } = await load(code));
      return out(publicView(room, players, undefined, true));
    
  }
}

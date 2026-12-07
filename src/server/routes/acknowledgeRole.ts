async function routeAcknowledgeRole(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      if (!me) return out({ error: "INVALID_ACTION" }, 400);
      const inherited=roleState(me).inheritedRole;
      if(room.phase!=="reveal" && inherited && me.alive){
        if(!inherited.confirmed)await patchRoleState(code,me,{inheritedRole:{...inherited,confirmed:true}});
        ({room,players}=await load(code));return out(publicView(room,players,me.id));
      }
      if (room.phase !== "reveal") return out({ error: "INVALID_ACTION" }, 400);
      await patchRoleState(code, me, { ack: true, ...(me.role === "switcher" ? { switcherUsed: true } : {}) });
      ({ room, players } = await load(code));
      return out(publicView(room, players, me.id));
    
  }
}

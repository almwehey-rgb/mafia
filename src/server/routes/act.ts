async function routeAct(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      const revealSwitcher = room.phase === "reveal" && room.round === 1 && me?.role === "switcher";
      if (!revealSwitcher && me && !roleAbilityReady(room,me)) return out({error:"ROLE_NOT_READY"},409);
      if (room.round === 1 && me?.role !== "detective" && !revealSwitcher) return out({ error: "FIRST_NIGHT_DETECTIVE_ONLY" }, 409);
      if ((!revealSwitcher && room.phase !== "night") || !me?.alive || (!revealSwitcher && room.round !== 1 && me.id === room.jailed_player)) return out({ error: "INVALID_ACTION" }, 400);
      const target = players.find((x) => x.id === body.target);
      if (mafiaRole(me.role)) {
        if(currentRecruitment(room))return out({error:'CHOICE_LOCKED'},409);
        if (isMafiaLocked(room, players)) return out({ error: "MAFIA_LOCKED" }, 409);
        if (body.target !== "SKIP" && (!target?.alive || target.id === me.id || mafiaRole(target.role) || (enabledRoles(room.enabled_roles).mafia_no_repeat && target.id === mafiaLastTarget(players)))) return out({ error: "INVALID_ACTION" }, 400);
        await persist(db.from("mafia_players").update({ action_target: body.target }).eq("room_code", code).eq("id", me.id));
      } else if (me.role === "revealer") {
        if (!["COUNT","SKIP"].includes(body.target) || me.action_target || roleState(me).mafiaCountResult || roleState(me).revealerUsed) return out({ error: "INVALID_ACTION" }, 400);
        let query=db.from("mafia_players").update({action_target:body.target}).eq("room_code",code).eq("id",me.id);
        query=me.action_target==null?query.is("action_target",null):query.eq("action_target",me.action_target);
        const {data,error}=await query.select("id");if(error)throw error;
        if(!data?.length)return out({error:"STALE_ACTION"},409);
      } else if (me.role === "switcher") {
        if (!revealSwitcher || roleState(me).ack === true || !enabledRoles(room.enabled_roles).switcher || roleState(me).switcherUsed === true || !target?.alive || target.id === me.id) return out({ error: "INVALID_ACTION" }, 400);
        if(!requestDatabase.getStore()!.plan)requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
        const switcherRole = me.role;
        const switcherInvestigation = me.investigation_result || "[]";
        const targetRole = target.role;
        const targetInvestigation = target.investigation_result || "[]";
        const stateForIdentity = (cardState: any, identity: any) => ({ ...cardState, ack: identity.is_bot === true, warnings: roleState(identity).warnings || [], muted: roleState(identity).muted === true });
        const switcherCard = { ...roleState(me), switcherUsed: true, ack: false };
        const newSwitcherState = { ...stateForIdentity(roleState(target), me), ack: false, roleSwapNotice: { round: room.round, success: true, joinedMafia: mafiaRole(targetRole) } };
        const newTargetState = { ...stateForIdentity(switcherCard, target), ack: target.is_bot === true, roleSwapNotice: { round: room.round, success: true, leftMafia: mafiaRole(targetRole) } };
        const firstSwap = await db.from("mafia_players").update({ role: targetRole, role_state: newSwitcherState, investigation_result: targetInvestigation }).eq("room_code", code).eq("id", me.id);
        if (firstSwap.error) throw firstSwap.error;
        const secondSwap = await db.from("mafia_players").update({ role: switcherRole, role_state: newTargetState, investigation_result: switcherInvestigation }).eq("room_code", code).eq("id", target.id);
        if (secondSwap.error) throw secondSwap.error;
        if(room.enabled_roles?.match_review){
          saveReviewTurn(room,{phase:"reveal",round:room.round,actions:[{id:me.id,role:"switcher",done:true,event:"swap",effect:1}]});
          await persist(db.from("mafia_rooms").update({enabled_roles:room.enabled_roles}).eq("code",code));
        }
      } else if (me.role === "tracker") {
        if (room.round === 1 || !target?.alive || target.id === me.id) return out({ error: "INVALID_ACTION" }, 400);
        await persist(db.from("mafia_players").update({ action_target: target.id }).eq("room_code", code).eq("id", me.id));
      } else if (me.role === "doctor") {
        if (!doctorAvailable(room)) return out({ error: "DOCTOR_UNAVAILABLE" }, 409);
        if (!target?.alive || (enabledRoles(room.enabled_roles).doctor_no_repeat && target.id === room.doctor_last_target)) return out({ error: "INVALID_ACTION" }, 400);
        // A late click from a second screen must not replace a confirmed protection.
        const protection=db.from('mafia_players').update({action_target:target.id})
          .eq('room_code',code).eq('id',me.id).is('action_target',null);
        const {data:written,error}=await protection.select('id');
        if(error)throw error;
        if(!written?.length)return out({error:'STALE_ACTION'},409);
      } else if (me.role === "detective") {
        const picked = selected(me), limit = detectiveLimit(room, players);
        if (!target?.alive || target.id === me.id || picked.includes(target.id) || picked.length >= limit) return out({ error: "INVALID_ACTION" }, 400);
        let query = db.from("mafia_players").update({ action_target: [...picked, target.id].join(",") }).eq("room_code", code).eq("id", me.id);
        query = me.action_target == null ? query.is("action_target", null) : query.eq("action_target", me.action_target);
        const { data: changed, error } = await query.select("id");
        if (error) throw error;
        if (!changed?.length) return out({ error: "STALE_ACTION" }, 409);
      } else if (me.role === "vigilante") {
        return out({ error: "INVALID_ACTION" }, 400);
      } else if (me.role === "witch") {
        const [kind, targetId] = String(body.target || "").split(":");
        const potionTarget = players.find((x) => x.id === targetId && x.alive);
        const state = roleState(me);
        if (!potionTarget || !["SAVE", "POISON"].includes(kind) || (kind === "SAVE" && state.life === false) || (kind === "POISON" && (state.poison === false || potionTarget.id === me.id))) return out({ error: "INVALID_ACTION" }, 400);
        await persist(db.from("mafia_players").update({ action_target: `${kind}:${potionTarget.id}` }).eq("room_code", code).eq("id", me.id));
      } else if (me.role === "serial_killer" || me.role === "escort") {
        if (!target?.alive || target.id === me.id) return out({ error: "INVALID_ACTION" }, 400);
        await persist(db.from("mafia_players").update({ action_target: target.id }).eq("room_code", code).eq("id", me.id));
      } else if (me.role === "cupid") {
        const picked = selected(me);
        if (!canUseCupid(room,me) || !target?.alive || target.id === me.id || picked.includes(target.id) || picked.length >= 2) return out({ error: "INVALID_ACTION" }, 400);
        let query = db.from("mafia_players").update({action_target:[...picked,target.id].join(",")}).eq("room_code",code).eq("id",me.id);
        query=me.action_target==null?query.is("action_target",null):query.eq("action_target",me.action_target);
        const {data,error}=await query.select("id");if(error)throw error;
        if(!data?.length)return out({error:"STALE_ACTION"},409);
      } else if (me.role === "jailer") {
        const prisoner = players.find((x) => x.id === room.jailed_player && x.alive);
        const choice = String(body.target || "");
        if (!prisoner || !["SPARE", "EXECUTE"].includes(choice)) return out({ error: "INVALID_ACTION" }, 400);
        if (choice === "EXECUTE" && room.jailer_executions <= 0) return out({ error: "NO_EXECUTIONS" }, 409);
        await persist(db.from("mafia_players").update({ action_target: choice }).eq("room_code", code).eq("id", me.id));
      } else return out({ error: "INVALID_ACTION" }, 400);
      ({ room, players } = await load(code));
      return out(publicView(room, players, me.id));
    
  }
}
async function routeOfferRecruitment(context:RoomRouteContext) {
  let {body,code,room,players,me}=context;
  if(!canOfferRecruitment(room,players,me))return out({error:'RECRUITMENT_UNAVAILABLE'},409);
  const target=players.find(p=>p.id===body.target&&p.alive&&!mafiaRole(p.role));
  if(!target)return out({error:'INVALID_ACTION'},400);
  const eligible=recruitmentEligible(room,target);
  const attempt={round:room.round,bossId:me.id,targetId:target.id,startedAt:Date.now(),deadline:Date.now()+30000,
    response:eligible?(target.is_bot?(Math.random()<0.5?'accept':'decline'):'pending'):'unavailable',resolved:false};
  await persist(db.from('mafia_rooms').update({enabled_roles:{...room.enabled_roles,recruitment_state:attempt}}).eq('code',code));
  await persist(db.from('mafia_players').update({action_target:'RECRUIT'}).eq('room_code',code).eq('id',me.id));
  ({room,players}=await load(code));return out(publicView(room,players,me.id));
}
async function routeAnswerRecruitment(context:RoomRouteContext) {
  let {body,code,room,players,me}=context;
  const attempt=currentRecruitment(room);
  if(room.phase!=='night'||!recruitmentEligible(room,me)||attempt?.targetId!==me.id
    ||attempt.response!=='pending'||!recruitmentWaiting(room)||!['ACCEPT','DECLINE'].includes(body.target))return out({error:'RECRUITMENT_UNAVAILABLE'},409);
  await persist(db.from('mafia_rooms').update({enabled_roles:{...room.enabled_roles,recruitment_state:{...attempt,response:body.target==='ACCEPT'?'accept':'decline'}}}).eq('code',code));
  ({room,players}=await load(code));return out(publicView(room,players,me.id));
}

async function routeResolveNight(context:RoomRouteContext) {
  let {body, action, ip, now, started, code, room, players, me, host, authenticatedSpectator}=context;
  {
      if (!host) return out({ error: "UNAUTHORIZED" }, 403);
      if (room.phase !== "night") return out({ error: "INVALID_ACTION" }, 409);
      if (recruitmentWaiting(room)) return out({error:'WAITING_ACTIONS'},409);
      if (!publicView(room, players, undefined, true).nightReady && !phaseExpired(room)) return out({ error: "WAITING_ACTIONS" }, 409);
      await snapshot(room, players, "before_night_result");
      const events: string[] = [], deaths: string[] = [];
      const causes: Record<string, string> = {};
      const locked = isMafiaLocked(room, players);
      const nightTurn:ReviewTurn = {round:room.round, phase:"night", highlights:[],
        actions:reviewNightActors(room,players,locked)
          .filter(p => p.role !== "detective" || detectiveLimit(room,players)>0)
          .map(p => ({id:p.id, role:p.role, event:p.action_target==="SKIP" ? "skip" : undefined,
            targetName:players.find(x=>x.id===p.action_target)?.name, done:["detective","cupid"].includes(p.role)
            ? selected(p).length >= (p.role === "cupid" ? 2 : 1) : Boolean(p.action_target)}))};
      const actionFor = (actor:any) => nightTurn.actions!.find(a=>a.id===actor?.id);
      const mafiaKillEnabled = mafiaKillEnabledForRound(room);
      const mafiaKillStartRound = enabledRoles(room.enabled_roles).mafia_kill_start_round;
      const escort = players.find((x) => x.alive && x.role === "escort" && x.id !== room.jailed_player);
      const blockedId = room.round === 1 ? null : escort?.action_target || null;
      const canAct = (player: any) => player?.alive && roleAbilityReady(room,player) && (room.round === 1 ? player.role === "detective" : player.id !== room.jailed_player && player.id !== blockedId);
      if (blockedId) events.push("escort_blocked");
      const activeMafia = players.filter((x) => mafiaRole(x.role) && canAct(x));
      const bossChoice = activeMafia.find((x) => x.role === "mafia_boss")?.action_target;
      const recruitment=currentRecruitment(room);
      const factionChoice = recruitment ? "RECRUIT" : !mafiaKillEnabled ? "DISABLED" : locked ? "LOCKED" : (bossChoice || plurality(activeMafia.map((x) => x.action_target)));
      const doctor = players.find((x) => x.role === "doctor" && canAct(x));
      const doctorTarget = doctorAvailable(room) ? doctor?.action_target : null;
      const witch = players.find((x) => x.role === "witch" && canAct(x));
      const [requestedPotion, requestedTarget] = String(witch?.action_target || "").split(":");
      const potionAvailable = witch && ((requestedPotion === "SAVE" && roleState(witch).life !== false)
        || (requestedPotion === "POISON" && roleState(witch).poison !== false && requestedTarget !== witch.id));
      const validPotion = potionAvailable && players.some(p => p.id === requestedTarget && p.alive);
      const witchKind = validPotion ? requestedPotion : "";
      const witchTarget = validPotion ? requestedTarget : "";
      const protectedIds = new Set([doctorTarget, room.jailed_player, witchKind === "SAVE" ? witchTarget : null].filter(Boolean));
      const victim = players.find((x) => x.id === factionChoice && x.alive && !mafiaRole(x.role));
      // One Mafia member represents the resolved attack; votes alone are not attacks.
      const mafiaActor = victim && !mafiaRole(victim.role)
        ? (activeMafia.find(x => x.role === "mafia_boss" && x.action_target === factionChoice)
          || activeMafia.find(x => x.action_target === factionChoice))
        : null;
      for (const tracker of players.filter(p => p.alive && p.role === "tracker" && canAct(p))) {
        const followed = players.find(p => p.id === tracker.action_target && p.alive);
        if (!followed || room.round === 1) continue;
        const target = players.find(p => p.id === followed.action_target && p.alive);
        const attacked = Boolean(canAct(followed) && (
          followed.id === mafiaActor?.id ||
          (followed.role === "serial_killer" && target && target.id !== followed.id) ||
          (followed.role === "witch" && witch?.id === followed.id && witchKind === "POISON") ||
          (followed.role === "jailer" && followed.action_target === "EXECUTE" &&
            Number(room.jailer_executions) > 0 && players.some(p => p.id === room.jailed_player && p.alive))
        ));
        const watch=actionFor(tracker);
        if (watch && attacked) Object.assign(watch,{event:"trace",effect:1});
        const result = { round: room.round, name: followed.name, attacked };
        await persist(db.from("mafia_players").update({ role_state: { ...roleState(tracker), trackerResults: [...(roleState(tracker).trackerResults || []), result] } }).eq("room_code", code).eq("id", tracker.id));
      }
      if (recruitment) events.push("recruitment_attempted");
      else if (room.round === 1) events.push("detective_only_night");
      else if (!mafiaKillEnabled) events.push(mafiaKillStartRound > Number(room.round) ? "mafia_delayed" : "mafia_disabled");
      else if (locked) events.push("mafia_locked");
      else if (!factionChoice || factionChoice === "SKIP") events.push("mafia_skipped");
      const attacks = [
        victim ? { id: victim.id, event: "mafia_kill" } : null,
        ...players.filter((x) => x.role === "serial_killer" && canAct(x) && x.action_target).map((x) => ({ id: x.action_target, event: "serial_kill" })),
        witchKind === "POISON" && witchTarget ? { id: witchTarget, event: "witch_poison" } : null,
      ].filter(Boolean) as { id: string; event: string }[];
      for (const attack of attacks) {
        if (protectedIds.has(attack.id)) {
          if (attack.id === room.jailed_player) events.push("jail_saved");
          else if (witchKind === "SAVE" && attack.id === witchTarget) events.push("witch_saved");
          else if(!events.includes("doctor_saved"))events.push("doctor_saved");
        } else if (!deaths.includes(attack.id) && players.some((x) => x.id === attack.id && x.alive)) {
          deaths.push(attack.id); causes[attack.id] = attack.event; events.push(attack.event);
        }
      }
      const jailer = players.find((x) => x.alive && x.role === "jailer");
      const prisoner = players.find((x) => x.alive && x.id === room.jailed_player);
      let executions = room.jailer_executions;
      if (canAct(jailer) && jailer?.action_target === "EXECUTE" && prisoner && executions > 0 && !deaths.includes(prisoner.id)) { deaths.push(prisoner.id); causes[prisoner.id] = "jailer_executed"; executions -= 1; events.push("jailer_executed"); }
      let linkedPlayers: string[] = Array.isArray(room.linked_players) ? room.linked_players : [];
      const cupid = players.find((x) => x.role === "cupid" && canAct(x));
      if (cupid && canUseCupid(room,cupid) && selected(cupid).length === 2) {
        linkedPlayers = selected(cupid);
        const bond=actionFor(cupid);
        if(bond)Object.assign(bond,{event:"bond",effect:1});
        cupid.role_state = {...roleState(cupid),cupidUsed:true};
        await persist(db.from('mafia_players').update({role_state:cupid.role_state}).eq('room_code',code).eq('id',cupid.id));
      }
      if (linkedPlayers.length === 2 && linkedPlayers.some((id) => deaths.includes(id))) {
        for (const id of linkedPlayers) if (!deaths.includes(id) && players.some((x) => x.id === id && x.alive)) { deaths.push(id); causes[id] = "lovers_died"; }
        events.push("lovers_died");
      }
      if (witch?.action_target && ["SAVE", "POISON"].includes(witchKind)) {
        witch.role_state = { ...roleState(witch), [witchKind === "SAVE" ? "life" : "poison"]: false };
        await persist(db.from("mafia_players").update({ role_state: witch.role_state }).eq("room_code", code).eq("id", witch.id));
      }
      // Score only resolved effects. Untargeted protection and a blocked attack are neutral.
      for (const [event, actor, id] of [["doctor_saved",doctor,doctorTarget],["witch_saved",witch,witchTarget],["jail_saved",jailer,room.jailed_player]] as const) {
        const target=players.find(p=>p.id===id);
        if (!actor || !target || !events.includes(event) || deaths.includes(id)) continue;
        nightTurn.highlights!.push({id:actor.id,kind:"save"});
        let entry=actionFor(actor);
        if(!entry && event==="jail_saved") {
          entry={id:actor.id,role:actor.role,done:true};
          nightTurn.actions!.push(entry);
        }
        if(entry) Object.assign(entry,{event:"protect",targetName:target.name,effect:reviewVillageEffect(target.role,"protect")});
      }
      for(const [id,cause] of Object.entries(causes)) {
        const actor=cause==="mafia_kill"?mafiaActor:cause==="witch_poison"?witch:cause==="jailer_executed"?jailer:
          cause==="serial_kill"?players.find(p=>p.role==="serial_killer" && canAct(p) && p.action_target===id):null;
        const entry=actionFor(actor), target=players.find(p=>p.id===id);
        if(entry && target) Object.assign(entry,{event:"strike",targetName:target.name,
          effect:mafiaRole(actor.role)||actor.role==="serial_killer"?1:reviewVillageEffect(target.role,"attack")});
      }
      // Credit a block only for a submitted, otherwise available solo attack
      // or protection. A Mafia preference is not proof of a stopped attack.
      const blocked=players.find(p=>p.id===blockedId && p.alive && p.id!==room.jailed_player && roleAbilityReady(room,p));
      const block=actionFor(escort);
      if(block && blocked?.action_target){
        const target=players.find(p=>p.id===blocked.action_target && p.alive);
        if(blocked.role==="serial_killer" && target && target.id!==blocked.id && !protectedIds.has(target.id) && !deaths.includes(target.id))
          Object.assign(block,{event:"block",effect:reviewVillageEffect(target.role,"protect")});
        if(blocked.role==="doctor" && doctorAvailable(room) && target && deaths.includes(target.id) && attacks.some(a=>a.id===target.id))
          Object.assign(block,{event:"block",effect:reviewVillageEffect(target.role,"attack")});
      }
      const nightDetectives=players.filter((p) => p.alive && p.role === "detective").map(p=>({...p}));
      const nightRevealers=players.filter(p => p.role === "revealer").map(p=>({...p}));
      let roleTransfer:any=null;
      if(recruitment&&!recruitment.resolved){
        const target=players.find(p=>p.id===recruitment.targetId),boss=players.find(p=>p.id===recruitment.bossId);
        const eligible=recruitmentEligible(room,target);
        const available=canAct(boss)&&!locked&&mafiaKillEnabled;
        const joined=Boolean(eligible&&available&&recruitment.response==='accept'&&!deaths.includes(target.id));
        const outcome=joined?'joined':!available?'blocked':!eligible?'unavailable':deaths.includes(target.id)?'target_eliminated':recruitment.response==='decline'?'declined':'timeout';
        if(boss && available && eligible) nightTurn.actions!.push({id:boss.id,role:boss.role,done:true,
          event:joined?"recruit":"attempt",effect:joined?1:0,targetName:target.name});
        if(joined){
          const oldRole=target.role;
          const updatedTarget=(await load(code)).players.find((p:any)=>p.id===target.id);
          const oldState=roleState(updatedTarget);
          const candidates=players.filter(p=>p.id!==target.id&&p.alive&&p.role==='citizen'&&!deaths.includes(p.id));
          const recipient=oldRole!=='citizen'&&candidates.length?candidates[openingDrawIndex(candidates.length)]:null;
          const identity={ack:true,warnings:oldState.warnings||[],muted:oldState.muted===true,...(target.is_bot?{botStyle:oldState.botStyle,botDifficulty:oldState.botDifficulty,botMemory:oldState.botMemory}:{})};
          target.role='mafia';target.role_state={...identity,recruited:true,recruitedRound:room.round};
          roleTransfer={targetId:target.id,oldRole,oldState,mafiaState:target.role_state,recipientId:recipient?.id||null,wasRevealerUsed:oldRole==='revealer'&&target.action_target==='COUNT'};
          await persist(db.from('mafia_players').update({role:target.role,role_state:target.role_state}).eq('room_code',code).eq('id',target.id));
        }
        room.enabled_roles={...room.enabled_roles,recruitment_state:{...recruitment,resolved:true,joined,outcome}};
        await persist(db.from('mafia_rooms').update({enabled_roles:room.enabled_roles}).eq('code',code));
      }
      // Investigations see the converted role after the night is resolved.
      for (const detective of nightDetectives) {
        const history = results(detective).filter((r: any) => r.round !== room.round);
        if (canAct(detective)) for (const id of selected(detective).slice(0, detectiveLimit(room, players))) {
          const target = players.find((p) => p.id === id);
          if (target) {
            const positive = target.role === "mafia" || target.role === "framed_citizen" || (target.role === "mafia_boss" && !enabledRoles(room.enabled_roles).godfather_innocent);
            history.push({ round: room.round, name: target.name, result: positive ? "مافيا" : "بريء" });
            const entry=actionFor(detective);
            if(entry) {
              (entry.checks ||= []).push({id, finding:positive!==mafiaRole(target.role)?"misleading":positive?"found":"clear"});
              entry.targetName=entry.checks.map(check=>players.find(p=>p.id===check.id)?.name).join("، ");
            }
          }
        }
        const {error} = await db.from("mafia_players").update({ investigation_result: JSON.stringify(history) }).eq("room_code",code).eq("id",detective.id);
        if (error) throw error;
      }
      for (const revealer of nightRevealers.filter(p => !roleState(p).mafiaCountResult && !roleState(p).revealerUsed && canAct(p) && p.action_target === "COUNT" && !deaths.includes(p.id))) {
        const count=actionFor(revealer);
        if(count)Object.assign(count,{event:"count",effect:1});
        const mafiaCountResult = { round: room.round, count: players.filter(p => p.alive && mafiaRole(p.role) && !deaths.includes(p.id)).length };
        const { error } = await db.from("mafia_players").update({ role_state: { ...roleState(revealer), mafiaCountResult } }).eq("room_code",code).eq("id",revealer.id);
        if (error) throw error;
      }
      if(roleTransfer){
        // Card charges travel with the role; identity, old private results and
        // discussion history never travel to a different player.
        const {targetId,oldRole,oldState,mafiaState,recipientId,wasRevealerUsed}=roleTransfer;
        await persist(db.from('mafia_players').update({investigation_result:null,role_state:mafiaState}).eq('room_code',code).eq('id',targetId));
        if(recipientId){
          const recipient=players.find(p=>p.id===recipientId),own=roleState(recipient);
          const card:any={};
          for(const key of ['bullets','life','poison','judgeUsed','switcherUsed','cupidUsed','startingPlayers'])if(oldState[key]!==undefined)card[key]=oldState[key];
          if(oldRole==='cupid'&&linkedPlayers.length===2)card.cupidUsed=true;
          if(oldRole==='revealer'&&(oldState.mafiaCountResult||oldState.revealerUsed||wasRevealerUsed))card.revealerUsed=true;
          const state={...card,ack:true,warnings:own.warnings||[],muted:own.muted===true,roleReadyRound:room.round+1,inheritedRole:{role:oldRole,round:room.round,confirmed:recipient.is_bot===true},...(recipient.is_bot?{botStyle:own.botStyle,botDifficulty:own.botDifficulty,botMemory:own.botMemory}:{})};
          recipient.role=oldRole;recipient.role_state=state;
          await persist(db.from('mafia_players').update({role:oldRole,role_state:state,investigation_result:null,action_target:null}).eq('room_code',code).eq('id',recipientId));
        }
      }
      saveReviewTurn(room,nightTurn);
      await eliminatePlayers(room, players, causes);
      // The switcher resolves during role reveal, before Mafia teammates are shown.
      // Remember the faction's final choice, including a target saved by the doctor.
      // Keep this in Mafia-only role state, never in public room settings.
      const resolvedPlayers = (await load(code)).players;
      for (const member of resolvedPlayers.filter((player) => mafiaRole(player.role))) {
        await patchRoleState(code, member, { lastMafiaTarget: victim?.id || null });
      }
      await persist(db.from("mafia_players").update({ action_target: null, vote_target: null }).eq("room_code", code));
      await persist(db.from("mafia_rooms").update({ enabled_roles:room.enabled_roles, phase: "day", phase_started_at:new Date(Date.now()).toISOString(), phase_paused_at:null, jailed_player: null, jailer_executions: executions, doctor_last_target: doctorTarget || null, linked_players: linkedPlayers, last_event: events.join(","), last_deaths: deaths, last_eliminated: deaths[0] || null, last_saved: events.some((x) => x.endsWith("saved")) }).eq("code", code));
      await prepareLastShot(code, causes, "day", room.round);
      await promoteMafia(code);
      const nightWinner = await checkWin(code);
      ({ room, players } = await load(code));
      if (!nightWinner && !room.enabled_roles?.pending_shot) {
        await botDayActions(room, players);
        ({ room, players } = await load(code));
      }
      return out(publicView(room, players, undefined, true));
    
  }
}

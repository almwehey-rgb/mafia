function actorRateLimited(key:string,now:number) {
  const bucket=rateBuckets.get(key);
  if (!bucket || bucket.reset < now) rateBuckets.set(key,{count:1,reset:now+60_000});
  else if (++bucket.count > 240) return true;
  if (rateBuckets.size > 10000) for (const [key,value] of rateBuckets) if (value.reset < now) rateBuckets.delete(key);
  return false;
}
async function autoAdvanceSolo(code:string, room:any, players:any[]) {
  if(room.enabled_roles?.automatic_game)return await autoAdvanceMatch(code,room,players);
  if (!room.enabled_roles?.solo_mode || ['lobby','finished','paused'].includes(room.phase) || room.enabled_roles?.pending_shot || duelWindow(room,Date.now(),players)) return {room,players};
  const base:any={body:{hostToken:room.host_token,code},action:'auto',ip:'solo-manager',now:Date.now(),started:Date.now(),code,room,players,me:null,host:true,authenticatedSpectator:null};
  if (room.phase === 'reveal') {
    for (const bot of players.filter((p:any)=>p.is_bot && roleState(p).ack !== true)) await db.from('mafia_players').update({role_state:{...roleState(bot),ack:true}}).eq('room_code',code).eq('id',bot.id);
    ({room,players}=await load(code));
    if (players.length && players.every((p:any)=>roleState(p).ack===true)) await routeBeginNight({...base,action:'beginNight',room,players});
    return await load(code);
  }
  if (room.phase === 'day') {
    const discussion=discussionView(room,Date.now(),players);
    if (currentDuel(room) && discussion.complete && !requestDatabase.getStore()!.plan)
      requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
    if (!room.enabled_roles?.discussion_state || discussion.round !== room.round) await routeStartDiscussion({...base,action:'startDiscussion'});
    ({room,players}=await load(code));
    if (discussionView(room,Date.now(),players).complete) {
      if (!publicDuel(room)) await botDayActions(room,players);
      ({room,players}=await load(code));
      await routeStartVote({...base,action:'startVote',room,players});
      return await load(code);
    }
  }
  if (room.phase === 'nomination' || room.phase === 'vote' || room.phase === 'verdict') {
    const required=eligibleVoters(room,players);
    if (required.every((p:any)=>p.vote_target) || (publicDuel(room) && phaseExpired(room))) {
      if (publicDuel(room) && !requestDatabase.getStore()!.plan) requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
      await routeResolveVote({...base,action:'resolveVote',room,players});
      return await load(code);
    }
  }
  if (room.phase === 'trial' && room.accused_player) { await routeAdvanceVerdict({...base,action:'advanceVerdict',room,players}); }
  if (room.phase === 'night') {
    if (!recruitmentWaiting(room)&&(publicView(room,players,undefined,true).nightReady || phaseExpired(room))) {
      if(currentRecruitment(room)&&!requestDatabase.getStore()!.plan)requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
      await routeResolveNight({...base,action:'resolveNight',room,players});
      return await load(code);
    }
  }
  return {room,players};
}
async function autoAdvanceMatch(code:string,room:any,players:any[]) {
  if(['lobby','finished','paused'].includes(room.phase)||room.enabled_roles?.pending_shot)return {room,players};
  const alive=players.filter(p=>p.alive),expired=phaseExpired(room),key=`${room.round}:${room.phase}`;
  let action='';
  if(room.phase==='reveal'&&players.length&&players.every(p=>roleState(p).ack===true))action='beginNight';
  if(room.phase==='night'&&!recruitmentWaiting(room)&&(publicView(room,players,undefined,true).nightReady||expired))action='resolveNight';
  if(['vote','nomination','verdict'].includes(room.phase)){
    const required=eligibleVoters(room,players);
    if(required.every(p=>p.vote_target)||expired)action='resolveVote';
  }
  if(room.phase==='trial'&&(roleState(players.find(p=>p.id===room.accused_player)).phaseReady===key||players.find(p=>p.id===room.accused_player)?.is_bot||expired))action='advanceVerdict';
  if(room.phase==='day'){
    if(duelWindow(room,Date.now(),players))return {room,players};
    const ready=alive.every(p=>p.is_bot||roleState(p).phaseReady===key);
    const abilities=alive.every(p=>p.role==='lawyer'&&roleAbilityReady(room,p)?Boolean(p.action_target)||p.is_bot:canPrepareJail(room,p)?Boolean(room.jailed_player)||p.is_bot:true);
    // Ready flags and timeouts from the previous day segment must not skip either defense.
    if(publicDuel(room) ? discussionView(room).complete : (ready&&abilities)||expired)action='startVote';
  }
  if(!action)return {room,players};
  if(!requestDatabase.getStore()!.plan)requestDatabase.getStore()!.plan=new TransitionPlan(room,players);
  if(action==='startVote'&&!publicDuel(room)){await botDayActions(room,players);({room,players}=await load(code));}
  const context:any={body:{code},action,ip:'automatic-game',now:Date.now(),started:Date.now(),code,room,players,me:null,host:true,authenticatedSpectator:null};
  const handlers:any={beginNight:routeBeginNight,resolveNight:routeResolveNight,startVote:routeStartVote,resolveVote:routeResolveVote,advanceVerdict:routeAdvanceVerdict};
  const response=await handlers[action](context);
  if(!response.ok)throw Error('STALE_ACTION');
  return await load(code);
}
async function readCurrentState(code:string,body:any,now:number) {
  const {data,error}=await db.rpc('mafia_presence',{p_code:code,p_host_token:body.hostToken||null,p_player_id:body.id||null,p_player_token:body.playerToken||null});
  if(error)throw error;
  if(data?.error)return out({error:data.error},data.error==='UNAUTHORIZED'?403:404);
  if(data?.ok!==true)throw Error('PRESENCE_FAILED');
  let {room,players}=await load(code);
  if(!room)return out({error:'ROOM_NOT_FOUND'},404);
  let me=authenticatedPlayer(players,body);
  let host=body.hostToken===room.host_token || Boolean(me && room.host_player_id===me.id && (me.alive||room.enabled_roles?.controller_spectator===true));
  if(!host && (!me||me.left_at))return out({error:'UNAUTHORIZED'},403);
  if(actorRateLimited(me?`player:${code}:${me.id}`:`host:${code}`,now))return out({error:'RATE_LIMITED'},429);
  if(await reconcileDeparture(room,players))({room,players}=await load(code));
  ({room,players}=await autoAdvanceSolo(code,room,players));
  me=authenticatedPlayer(players,body);
  host=body.hostToken===room.host_token || Boolean(me && room.host_player_id===me.id && (me.alive||room.enabled_roles?.controller_spectator===true));
  return out(publicView(room,players,me?.id,host));
}

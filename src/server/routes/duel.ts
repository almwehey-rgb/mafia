// This bonus belongs to a seat, independent of the card that can be traded,
// recruited or promoted. Never copy the private settings into a public view.
function dealDuelist(settings: any, players: any[], roles: string[]) {
  if (!settings.duelist || players.length < 3) return;
  const eligible = players.filter((p, i) => !p.is_bot && ['village', 'mafia'].includes(reviewKind(roles[i])));
  if (eligible.length) settings.duelist_id = eligible[openingDrawIndex(eligible.length)].id;
}

function isDuelist(room: any, player: any) {
  const settings = room.enabled_roles;
  return !!(player?.alive && !player.is_bot && !player.left_at && room.phase !== 'lobby' &&
    settings?.duelist === true && !settings.kids_mode && settings.duelist_id === player.id);
}

function canChallenge(room: any, players: any[], player: any) {
  return isDuelist(room, player) && room.phase === 'day' && !room.enabled_roles.pending_shot &&
    !room.enabled_roles.duel_state && players.filter(p => p.alive && !p.left_at).length >= 3;
}

function currentDuel(room: any) {
  const duel = room.enabled_roles?.duel_state;
  const phase = room.phase === 'paused' ? room.enabled_roles.paused_phase : room.phase;
  return duel && duel.round === room.round && !duel.cancelled && !duel.resolved && ['day', 'vote'].includes(phase) ? duel : null;
}

function publicDuel(room: any): { ids: string[] } | undefined {
  const duel = currentDuel(room);
  return duel?.announced ? {ids: duel.ids} : undefined;
}

function privateDuelistView(room: any, players: any[], me: any) {
  if (!isDuelist(room, me)) return {};
  const duel = currentDuel(room);
  return { duelist: true, duelUsed: Boolean(room.enabled_roles.duel_state),
    canDuel: canChallenge(room, players, me),
    duelTarget: duel?.ids.find((id:string) => id !== me.id) };
}

async function routeChallengeDuel(context: RoomRouteContext) {
  const {room, players, me, body, code, host} = context;
  if (!isDuelist(room, me)) return out({error:'UNAUTHORIZED'}, 403);
  if (!canChallenge(room, players, me)) return out({error:'INVALID_ACTION'}, 409);
  const target = players.find(p => p.id === body.target && p.alive && !p.left_at && p.id !== me.id);
  if (!target) return out({error:'INVALID_ACTION'}, 400);
  const duel = {round:room.round, ids:[me.id, target.id], announced:false};
  // Committed as one versioned transition. Racing the opening of voting
  // cannot queue a second opponent or move a challenge to another round.
  await persist(db.from('mafia_rooms').update({enabled_roles:{...room.enabled_roles,duel_state:duel}}).eq('code',code));
  const updated = await load(code);
  return out(publicView(updated.room, updated.players, me.id, host));
}

function duelParticipantsReady(duel: any, players: any[]) {
  const living = players.filter(p => p.alive && !p.left_at);
  return living.length >= 3 && duel.ids.every((id:string) => living.some(p => p.id === id));
}

async function openDuel(room: any, duel: any) {
  const ids = shuffleSpeakerIds(duel.ids);
  const now = Date.now();
  const settings = room.enabled_roles;
  const previous = settings.discussion_state;
  // Keep the actual regular order for next round's anti-repeat draw.
  const regularOrder = previous?.round === room.round && previous.mode === 'turns'
    ? previous.order.filter((_:string,i:number) => (previous.turnKinds?.[i] ?? 'normal') === 'normal') : undefined;
  const discussion = { id:crypto.randomUUID(), version:0, round:room.round, mode:'turns', seconds:30,
    order:ids, turnSeconds:[30,30], turnKinds:['normal','normal'], firstSpeakerId:ids[0],
    roulette:null, cursor:0, turnStartedAt:now, endsAt:now+60000, pausedAt:null, finished:false, botLines:[], duel:true };
  await persist(db.from('mafia_rooms').update({enabled_roles:{...settings, discussion_state:discussion,
    duel_state:{...duel,ids,announced:true,regularOrder}}}).eq('code',room.code));
}

// During a duel both speakers sit out the ballot. All other votes retain the
// original juror rule, including the ordinary trial and automatic game modes.
function eligibleVoters(room: any, players: any[]) {
  const duel = publicDuel(room);
  const phase = room.phase === 'paused' ? room.enabled_roles.paused_phase : room.phase;
  return players.filter(p => p.alive && !p.left_at && (phase !== 'verdict' || p.id !== room.accused_player)
    && !(phase === 'vote' && duel?.ids.includes(p.id)));
}

// A departure before the reveal releases the private choice. Once the
// challenge is public it stays spent. Discard partial duel ballots and
// restore the ordinary vote flow without leaving a missing speaker.
async function cancelDepartedDuel(room: any, players: any[], settings: any) {
  const duel = currentDuel(room);
  if (!duel || duelParticipantsReady(duel, players)) return {};
  if (!duel.announced) { delete settings.duel_state; return {}; }
  settings.duel_state = {...duel,cancelled:true};
  const saved = settings.discussion_state;
  if (saved?.duel) settings.discussion_state = {...saved, finished:true, version:saved.version+1};
  const phase = room.phase === 'paused' ? settings.paused_phase : room.phase;
  if (phase !== 'vote') return {};
  await persist(db.from('mafia_players').update({vote_target:null}).eq('room_code', room.code));
  if (room.phase === 'paused') { settings.paused_phase = 'day'; return {}; }
  return {phase:'day'};
}

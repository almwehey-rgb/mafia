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

const duelWindowMs = 10000;

function hasDuelPeriod(room: any) {
  const settings = room.enabled_roles;
  const phase = room.phase === 'paused' ? settings?.paused_phase : room.phase;
  return phase === 'day' && room.round >= 2 && settings?.duelist === true &&
    settings.duelist_id && !settings.kids_mode && !settings.duel_state;
}

// Use the committed day clock, including the time frozen by a room pause.
// Keep the public countdown independent of the holder's survival so a night
// death cannot reveal who held the bonus.
function duelWindow(room: any, now = Date.now(), players?: any[]) {
  const settings = room.enabled_roles;
  const paused = room.phase === 'paused';
  if (!hasDuelPeriod(room) || settings.pending_shot || settings.discussion_state?.round === room.round ||
      (players && players.filter(p => p.alive && !p.left_at).length < 3)) return undefined;
  const pausedAt = paused && room.phase_paused_at ? new Date(room.phase_paused_at).getTime() : null;
  const endsAt = new Date(room.phase_started_at).getTime() + duelWindowMs;
  return (pausedAt ?? now) < endsAt ? {endsAt, pausedAt} : undefined;
}

function canChallenge(room: any, players: any[], player: any, now = Date.now()) {
  return isDuelist(room, player) && room.phase === 'day' && Boolean(duelWindow(room, now, players));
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

function privateDuelistView(room: any, players: any[], me: any, now = Date.now()) {
  if (!isDuelist(room, me)) return {};
  const duel = currentDuel(room);
  return { duelist: true, duelUsed: Boolean(room.enabled_roles.duel_state),
    canDuel: canChallenge(room, players, me, now),
    duelTarget: duel?.ids.find((id:string) => id !== me.id) };
}

async function routeChallengeDuel(context: RoomRouteContext) {
  const {room, players, me, body, code, host} = context;
  if (!isDuelist(room, me)) return out({error:'UNAUTHORIZED'}, 403);
  if (!canChallenge(room, players, me)) return out({error:'INVALID_ACTION'}, 409);
  const target = players.find(p => p.id === body.target && p.alive && !p.left_at && p.id !== me.id);
  if (!target) return out({error:'INVALID_ACTION'}, 400);
  // Commit the draw, spent ability and opening defense together. There is no
  // intervening discussion or moment where the public pair is in request order.
  await openDuel(room, {round:room.round, ids:[me.id, target.id]});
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
  // Preserve the previous ordinary draw for a tie, never use the two defense
  // speakers as the comparison order for the full discussion.
  const regularOrder = previous?.mode === 'turns' && !previous.duel
    ? previous.order.filter((_:string,i:number) => (previous.turnKinds?.[i] ?? 'normal') === 'normal') : undefined;
  const discussion = { id:crypto.randomUUID(), version:0, round:room.round, mode:'turns', seconds:30,
    order:ids, turnSeconds:[30,30], turnKinds:['normal','normal'], firstSpeakerId:ids[0],
    roulette:null, cursor:0, turnStartedAt:now, endsAt:now+60000, pausedAt:null, finished:false, botLines:[], duel:true };
  await persist(db.from('mafia_rooms').update({enabled_roles:{...settings, discussion_state:discussion,
    duel_state:{...duel,ids,announced:true,regularOrder,regularRound:previous?.round}}}).eq('code',room.code));
}

// During a duel both speakers sit out the ballot. All other votes retain the
// original juror rule, including the ordinary trial and automatic game modes.
function eligibleVoters(room: any, players: any[]) {
  const duel = publicDuel(room);
  const phase = room.phase === 'paused' ? room.enabled_roles.paused_phase : room.phase;
  return players.filter(p => p.alive && !p.left_at && (phase !== 'verdict' || p.id !== room.accused_player)
    && !(phase === 'vote' && duel?.ids.includes(p.id)));
}

// Return to the same morning. Retain lawyer/jailer choices and reply budgets,
// but no defense turn, readiness or ballot may carry over to the normal day.
async function restoreDayAfterDuel(room: any, players: any[], settings: any) {
  if (settings.discussion_state?.duel) delete settings.discussion_state;
  await persist(db.from('mafia_players').update({vote_target:null}).eq('room_code', room.code));
  for (const p of players) {
    if (roleState(p).phaseReady === room.round + ':day')
      await patchRoleState(room.code, p, {phaseReady:null});
  }
  const clock = new Date(Date.now()).toISOString();
  if (room.phase === 'paused') {
    settings.paused_phase = 'day';
    return {phase_started_at:clock, phase_paused_at:clock, accused_player:null};
  }
  return {phase:'day', phase_started_at:clock, phase_paused_at:null, accused_player:null};
}

// Pending challenges from the old rules may still exist during rollout.
// An announced challenge remains spent even if a contestant leaves.
async function cancelDepartedDuel(room: any, players: any[], settings: any) {
  const duel = currentDuel(room);
  if (!duel || duelParticipantsReady(duel, players)) return {};
  if (!duel.announced) { delete settings.duel_state; return {}; }
  settings.duel_state = {...duel,cancelled:true};
  return await restoreDayAfterDuel(room, players, settings);
}

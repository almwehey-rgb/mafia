// Keep ballots in server-side match settings, outside the public settings allowlist.
type ReviewBallot = { voter: string; choice: string; submitted:boolean; side:string; targetName?:string; targetKind?: string };
type ReviewTurn = { phase: string; round: number; ballots?: ReviewBallot[]; accused?: string; accusedName?:string; former?:{id:string;name:string};
  actions?: { id:string; done:boolean }[]; eliminated?: string; highlights?: {id:string; kind:string}[] };

function reviewKind(role:string) {
  if (mafiaRole(role)) return "mafia";
  if (["jester","survivor","serial_killer"].includes(role)) return role;
  return "village";
}

function saveReviewTurn(room:any, turn:ReviewTurn) {
  const review = room.enabled_roles?.match_review;
  if (!review) return; // Matches already running when the feature was installed.
  const key = turn.round + ":" + turn.phase;
  room.enabled_roles = {...room.enabled_roles, match_review:{...review, [key]:turn}};
}

function voteReviewTurn(room:any, players:any[], voters:any[], submitted:Set<string>):ReviewTurn {
  return {phase:room.phase, round:room.round, accused:room.accused_player || undefined,
    accusedName:players.find(p => p.id===room.accused_player)?.name,
    ballots:voters.map(p => {
      const target = players.find(x => x.id === p.vote_target);
      return {voter:p.id, choice:p.vote_target, submitted:submitted.has(p.id), side:reviewKind(p.role),
        targetName:target?.name, targetKind:target ? reviewKind(target.role) : undefined};
    }), highlights:[]};
}

function matchMoment(turns:ReviewTurn[],winner:string) {
  const order = ["jester_win","judge_saved","judge","save","lawyer","hostile_exit","vote_exit"];
  const moments = turns.flatMap(turn => {
    const kinds = (turn.highlights || []).map(h=>h.kind);
    if (turn.eliminated) {
      if (turn.eliminated==="jester" && winner==="jester") kinds.push("jester_win");
      else kinds.push(["mafia","serial_killer"].includes(turn.eliminated) ? "hostile_exit" : "vote_exit");
    }
    return kinds.filter(kind=>order.includes(kind)).map(kind=>({kind,round:turn.round}));
  });
  return moments.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind) || b.round-a.round)[0] || null;
}

function persuasionPoll(room:any, players:any[], viewer?:string) {
  const blocked = room.enabled_roles.persuasion_replacements || [];
  const eligible = players.filter(p=>!p.is_bot && !p.left_at && !blocked.includes(p.id));
  const ballots:{voter:string;target:string}[] = room.enabled_roles.persuasion_votes || [];
  const candidates = eligible.map(p=>({id:p.id,name:p.name}));
  // Former occupants keep votes they received while they held the seat.
  const former = Object.values(room.enabled_roles.match_review || {}).flatMap((turn:any)=>turn.former ? [turn.former] : []);
  const counts = [...players.filter(p=>!blocked.includes(p.id)),...former].map(p=>({name:p.name,count:ballots.filter(v=>v.target===p.id).length}));
  const highest = Math.max(0,...counts.map(p=>p.count));
  return {candidates, canVote:eligible.some(p=>p.id===viewer) && candidates.some(p=>p.id!==viewer),
    mine:ballots.find(v=>v.voter===viewer)?.target || null, total:ballots.length,
    leaders:counts.filter(p=>highest>0 && p.count===highest)};
}

async function castPersuasion(room:any, players:any[], me:any, body:any) {
  if (!me || me.left_at || me.is_bot) return out({error:"UNAUTHORIZED"},403);
  if (!room.match_id || room.match_id!==body.matchId || room.phase!=="finished" || room.winner==="cancelled" || !room.enabled_roles?.match_review)
    return out({error:"STALE_GAME"},409);
  const poll = persuasionPoll(room,players,me.id);
  if (poll.mine===body.target && poll.mine) return out({poll});
  if (poll.mine) return out({error:"ALREADY_VOTED"},409);
  if (!poll.canVote || body.target===me.id || !poll.candidates.some(p=>p.id===body.target)) return out({error:"INVALID_VOTE"},400);
  requestDatabase.getStore()!.plan = new TransitionPlan(room,players);
  room.enabled_roles = {...room.enabled_roles,persuasion_votes:[...(room.enabled_roles.persuasion_votes || []),{voter:me.id,target:body.target}]};
  await persist(db.from("mafia_rooms").update({enabled_roles:room.enabled_roles}).eq("code",room.code));
  return out({poll:persuasionPoll(room,players,me.id)});
}

function finishedReview(room:any, players:any[], viewer?:string) {
  const review = room.enabled_roles?.match_review;
  if (room.phase !== "finished" || !review || room.winner === "cancelled") return undefined;
  const votes = {total:0, mafia:0, serial:0, abstained:0};
  const exits = {total:0, mafia:0, serial:0, jester:0};
  const turns = Object.values(review) as ReviewTurn[];
  const roster = [...players, ...turns.flatMap(turn => turn.former ? [turn.former] : [])];
  const rows = roster.map(p => ({id:p.id, name:p.name, opportunities:0, participated:0,
    aimed:0, hits:0, aligned:0, assessed:0, highlights:{} as Record<string,number>}));
  const byId = new Map(rows.map(row => [row.id,row]));
  const personal:{round:number;phase:string;choice:string;targetName?:string;accused?:string;accusedName?:string}[] = [];
  for (const turn of turns) {
    if (turn.eliminated) {
      exits.total++;
      if (turn.eliminated === "mafia") exits.mafia++;
      if (turn.eliminated === "serial_killer") exits.serial++;
      if (turn.eliminated === "jester") exits.jester++;
    }
    for (const ballot of turn.ballots || []) {
      const row = byId.get(ballot.voter);
      if (row) {
        row.opportunities++;
        if (ballot.submitted) row.participated++;
      }
      if (ballot.voter === viewer) personal.push({round:turn.round,phase:turn.phase,choice:ballot.submitted ? ballot.choice : "TIMEOUT",targetName:ballot.targetName,accused:turn.accused,accusedName:turn.accusedName});
      if (turn.phase === "verdict") continue;
      if (ballot.targetKind && row && (ballot.side === "mafia" || ballot.side === "village")) {
        row.assessed++;
        if (ballot.side === "mafia" ? ballot.targetKind !== "mafia" : ["mafia","serial_killer"].includes(ballot.targetKind)) row.aligned++;
      }
      if (ballot.side !== "village") continue;
      if (!ballot.targetKind) { votes.abstained++; continue; }
      votes.total++;
      const hit = ["mafia","serial_killer"].includes(ballot.targetKind);
      if (ballot.targetKind === "mafia") votes.mafia++;
      if (ballot.targetKind === "serial_killer") votes.serial++;
      if (row) { row.aimed++; if (hit) row.hits++; }
    }
    for (const action of turn.actions || []) {
      const row = byId.get(action.id);
      if (row) { row.opportunities++; if (action.done) row.participated++; }
    }
    for (const highlight of turn.highlights || []) {
      const row = byId.get(highlight.id);
      if (row) row.highlights[highlight.kind] = (row.highlights[highlight.kind] || 0) + 1;
    }
  }
  return {votes, exits, moment:matchMoment(turns,room.winner), persuasion:persuasionPoll(room,players,viewer), personal:personal.sort((a,b)=>a.round-b.round || Number(a.phase==="verdict")-Number(b.phase==="verdict")),
    players:rows.map(row => {
      const participation = row.opportunities ? row.participated / row.opportunities : null;
      const score = participation === null ? null : Math.round(10 * (row.assessed ? (participation + row.aligned/row.assessed)/2 : participation));
      return {...row, score};
    })};
}

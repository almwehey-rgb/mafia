// Keep ballots in server-side match settings, outside the public settings allowlist.
type ReviewBallot = { voter: string; choice: string; submitted:boolean; side:string; changes?:number; targetName?:string; targetKind?: string };
type ReviewAction = {id:string; done:boolean; role?:string; targetName?:string; effect?:number; event?:string;
  checks?:{id:string; finding:string}[]};
type ReviewTurn = { phase: string; round: number; ballots?: ReviewBallot[]; accused?: string; accusedName?:string; former?:{id:string;name:string;goal?:boolean|null};
  actions?: ReviewAction[]; eliminated?: string; eliminatedId?:string; accusedKind?:string; highlights?: {id:string; kind:string}[] };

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

function voteReviewTurn(room:any, players:any[], voters:any[], submitted:Set<string>, phase=room.phase):ReviewTurn {
  return {phase, round:room.round, accused:room.accused_player || undefined,
    accusedKind:room.accused_player ? reviewKind(players.find(p=>p.id===room.accused_player)?.role) : undefined,
    accusedName:players.find(p => p.id===room.accused_player)?.name,
    ballots:voters.map(p => {
      const target = players.find(x => x.id === p.vote_target);
      return {voter:p.id, choice:p.vote_target, submitted:submitted.has(p.id), side:reviewKind(p.role),
        changes:p.role_state?.reviewVote?.key===room.round+":"+phase ? p.role_state.reviewVote.changes : 0,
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
  const nominees = [...players.filter(p=>!blocked.includes(p.id)),...former];
  const received = Object.fromEntries(nominees.map(p=>[p.id,ballots.filter(v=>v.target===p.id).length]));
  const counts = nominees.map(p=>({name:p.name,count:received[p.id]}));
  const highest = Math.max(0,...counts.map(p=>p.count));
  return {candidates, received, canVote:eligible.some(p=>p.id===viewer) && candidates.some(p=>p.id!==viewer),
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

function reviewVillageEffect(role:string, intent:"protect"|"attack") {
  const kind=reviewKind(role);
  const threat=kind==="mafia" || kind==="serial_killer";
  const attack=threat ? 1 : kind==="village" ? -1 : 0;
  return intent==="attack" ? attack : -attack;
}

function reviewRow(p:any) {
  return {id:p.id,name:p.name,opportunities:0,participated:0,aimed:0,hits:0,aligned:0,assessed:0,
    correct:0,judged:0,goodUses:0,uses:0,helped:0,harmed:0,innocents:0,changes:0,
    highlights:{} as Record<string,number>, decisions:[] as {round:number;phase:string;event:string;value:number}[]};
}

// A missing opportunity carries no weight. An unsuccessful attempt at a
// decisive vote is observable, even when it did not cause harm.
const reviewWeights = [25,20,10,20,20,5] as const;
function reviewObjective(room:any,p:any) {
  if(!room.winner || room.winner==="draw" || !p?.role) return null;
  const kind=reviewKind(p.role);
  if(kind==="jester" || kind==="survivor"){
    if(room.winner===kind)return room.winner_player===p.id;
    return kind==="survivor" && !!p.alive && ["village","mafia"].includes(room.winner);
  }
  return room.winner===kind;
}

function reviewGrade(row:ReturnType<typeof reviewRow>, goal:boolean|null=null,
    craft:[number,number]=[0,0], missedImpact=0, decisions=row.judged+row.uses) {
  const axes=[
    [row.correct,row.judged], [row.goodUses,row.uses], [row.participated,row.opportunities],
    [row.helped,row.helped+row.harmed+missedImpact], [Number(goal),goal===null?0:1], craft
  ];
  let total=0, weight=0;
  axes.forEach(([n,d],i)=>{if(d){total+=reviewWeights[i]*n/d;weight+=reviewWeights[i];}});
  const rated=row.opportunities>0 || row.helped+row.harmed>0;
  const raw=!rated || !weight ? null : !row.participated && !row.helped ? 0 : Math.round(10*total/weight);
  // A single decisive ballot (e.g. the judge) is still only one decision.
  const capped=raw===10 && decisions<2;
  return {...row,score:capped?9:raw,axes,capped};
}

function finishedReview(room:any, players:any[], viewer?:string, host=false) {
  const review = room.enabled_roles?.match_review;
  if (room.phase !== "finished" || !review || room.winner === "cancelled") return undefined;
  const votes = {total:0, mafia:0, serial:0, abstained:0};
  const exits = {total:0, mafia:0, serial:0, jester:0};
  // JSONB can reorder object keys. Resolve evidence chronologically, including after recruitment.
  const phases=["night","duel","nomination","vote","verdict","shot"];
  const turns = (Object.values(review) as ReviewTurn[]).sort((a,b)=>a.round-b.round || phases.indexOf(a.phase)-phases.indexOf(b.phase));
  const roster = [...players, ...turns.flatMap(turn => turn.former ? [turn.former] : [])];
  const rows = roster.map(reviewRow);
  const byId = new Map(rows.map(row => [row.id,row]));
  const evidence = new Map(rows.map(row=>[row.id,{checks:new Map<string,string>(),found:new Set<string>(),suspicions:0,falseVotes:0,exposure:0,craft:0,attempts:0,missedImpact:0,decisions:0}]));
  const personal:{round:number;phase:string;choice:string;targetName?:string;accused?:string;accusedName?:string}[] = [];
  const hostEvents:Record<string,string[]>=Object.create(null);
  const myDecisions:{round:number;phase:string;event:string;value:number;targetName?:string;changes?:number}[]=[];
  const publicVoting=room.enabled_roles.public_voting===true;
  const record=(row:typeof rows[number],turn:ReviewTurn,event:string,value:number,targetName?:string,changes?:number)=>{
    const item={round:turn.round,phase:turn.phase,event,value};
    if(host) (hostEvents[row.id] ||= []).push(turn.phase==="night" || turn.phase==="shot" ? event : "");
    if(row.id===viewer) myDecisions.push({...item,targetName,changes});
    // Private targets, verdicts and investigation results stay with the original player.
    const ballot=["duel","vote","nomination","verdict"].includes(turn.phase) && event!=="defend";
    const visible=ballot ? publicVoting && event!=="misled" : ["protect","defend","missed"].includes(event);
    row.decisions.push(visible ? item : {...item,event:ballot?"ballot":"ability",value:ballot?0:value});
  };
  const effect=(row:typeof rows[number],value:number,ability:boolean,impact:boolean)=>{
    if (!value) return;
    if(ability){ row.uses++; if(value>0) row.goodUses++; }
    if(impact){ if(value>0) row.helped++; else row.harmed++; }
  };
  for (const turn of turns) {
    if (turn.eliminated) {
      exits.total++;
      if (turn.eliminated === "mafia") exits.mafia++;
      if (turn.eliminated === "serial_killer") exits.serial++;
      if (turn.eliminated === "jester") exits.jester++;
      const winner=byId.get(turn.eliminatedId || "");
      if(winner && turn.eliminated==="jester" && room.winner==="jester" && room.winner_player===winner.id) {
        effect(winner,1,false,true);
        record(winner,{...turn,phase:"outcome"},"win",1);
      }
    }
    const ballots=turn.ballots || [];
    // Credit concealment once per actual vote/nomination. The accused
    // cannot vote on their own verdict. Use the faction at the ballot.
    const suspected=new Set(ballots.filter(b=>b.submitted && b.side==="village" && b.choice!=="SKIP").map(b=>b.choice));
    const accused=turn.phase==="nomination" ? turns.find(t=>t.round===turn.round&&t.phase==="verdict")?.accused : null;
    for(const b of ballots) {
      const info=evidence.get(b.voter);
      if(!info || turn.phase==="verdict" || turn.phase==="duel")continue;
      if(b.side==="mafia")info.exposure++;
      if(b.submitted && ["mafia","serial_killer"].includes(b.side) && ballots.some(x=>x.submitted && x.side==="village" && x.choice!=="SKIP")){
        info.attempts++;
        if(!suspected.has(b.voter)&&b.voter!==turn.eliminatedId&&b.voter!==accused)info.craft++;
      }
    }
    for (const ballot of ballots) {
      const row=byId.get(ballot.voter);
      if(!row) continue;
      const info=evidence.get(row.id)!;
      row.opportunities++;
      if (ballot.submitted) row.participated++;
      row.changes+=ballot.changes || 0;
      const verdict=turn.phase==="verdict";
      const name=verdict?turn.accusedName:ballot.targetName;
      if (ballot.voter === viewer) personal.push({round:turn.round,phase:turn.phase,choice:ballot.submitted ? ballot.choice : "TIMEOUT",targetName:ballot.targetName,accused:turn.accused,accusedName:turn.accusedName});
      if(!ballot.submitted || ballot.choice==="SKIP") {
        if(!verdict && ballot.side==="village") votes.abstained++;
        record(row,turn,ballot.submitted?"skip":"missed",0,undefined,ballot.changes);
        continue;
      }
      const kind=verdict?turn.accusedKind:ballot.targetKind;
      const target=verdict?turn.accused:ballot.choice;
      const threat=kind==="mafia" || kind==="serial_killer";
      const village=ballot.side==="village";
      const team=village || ballot.side==="mafia";
      const killer=ballot.side==="serial_killer";
      const guilty=ballot.choice!=="INNOCENT";
      const misled=village && info.checks.get(target || "")==="misleading" && ((kind==="village" && guilty) || (kind==="mafia" && !guilty));
      const right=(village?threat:killer?kind!=="serial_killer":kind!=="mafia")===guilty;
      if(!verdict && kind) {
        if(team){ row.assessed++; if(right) row.aligned++; }
        if(village) {
          row.aimed++; votes.total++;
          if (threat) row.hits++;
          if (kind==="mafia") votes.mafia++;
          if (kind==="serial_killer") votes.serial++;
          if (kind==="village") row.innocents++;
          const recipient=evidence.get(ballot.choice);
          if(recipient && kind===ballot.side) recipient.falseVotes++;
          if(recipient && kind==="mafia") recipient.suspicions++;
        }
      }
      const decisive=guilty && Boolean(target && target===turn.eliminatedId);
      const judge=turn.highlights?.some(h=>h.id===row.id && h.kind==="judge") || false;
      const value=!kind || (!team && !killer) || misled || ["jester","survivor"].includes(kind) ? 0 : right?1:-1;
      if(value){ row.judged++; if(value>0) row.correct++; }
      if(value){
        info.decisions++;
        if(village && !verdict){info.attempts++;if(threat)info.craft++;}
        // Only judge conversion when the table actually chose someone.
        // A saved player or a tied ballot never counts as an elimination.
        if(!decisive && guilty && ((turn.phase==="nomination" && accused && target!==accused)
          || (turn.phase==="vote" && turn.eliminatedId && target!==turn.eliminatedId))) info.missedImpact++;
      }
      const nominated=turn.phase==="nomination" && !!accused && target===accused;
      effect(row,value,judge && decisive,decisive || nominated);
      const event=misled?"misled":decisive?"exit":verdict?(guilty?"guilty":"innocent"):"pick";
      record(row,turn,event,value,name,ballot.changes);
    }
    for (const action of turn.actions || []) {
      const row=byId.get(action.id);
      if(!row) continue;
      const info=evidence.get(row.id)!;
      row.opportunities++;
      if(action.done) row.participated++;
      let value=action.effect || 0, event=action.event || (action.done?"ability":"missed");
      if(action.checks?.length) {
        event="clear";
        for(const check of action.checks) {
          info.checks.set(check.id,check.finding);
          if(check.finding==="misleading" && !value) event="misled";
          if(check.finding==="found" && !value) event="repeat";
          if(check.finding==="found" && !info.found.has(check.id)) {
            info.found.add(check.id);
            event="found"; value=1;
          }
        }
      }
      if(value)info.decisions++;
      if(["trace","found"].includes(event)){info.craft++;info.attempts++;}
      effect(row,value,true,!["trace","found","count","bond","swap"].includes(event));
      record(row,turn,event,value,action.role==="detective" && players.find(p=>p.id===viewer)?.role!=="detective"?undefined:action.targetName);
    }
    for (const highlight of turn.highlights || []) {
      const row = byId.get(highlight.id);
      if (row) row.highlights[highlight.kind] = (row.highlights[highlight.kind] || 0) + 1;
    }
  }
  const breakdown:Record<string,{axes:number[][];capped:boolean}>=Object.create(null);
  const ratings=rows.map((row,i)=>{
    const p=roster[i],info=evidence.get(row.id)!;
    const goal=i<players.length?reviewObjective(room,p):p.goal??null;
    const kind=p.role?reviewKind(p.role):null;
    if(kind==="survivor" || kind==="jester"){
      info.attempts++;
      if(kind==="survivor"?p.alive:goal)info.craft++;
    }
    const {axes,capped,...result}=reviewGrade(row,goal,[info.craft,info.attempts],info.missedImpact,info.decisions);
    // Never identify another player's team via their goal or stealth breakdown.
    if(host||row.id===viewer)breakdown[row.id]={axes,capped};
    return result;
  });
  const awards:{kind:string;ids:string[];value:number}[]=[];
  function award(kind:string, measure:(r:typeof ratings[number])=>number, candidates=ratings, lowest=false) {
    if(!candidates.length) return;
    const values=candidates.map(measure);
    const best=lowest?Math.min(...values):Math.max(...values);
    if(!lowest && !best) return;
    awards.push({kind,value:best,ids:candidates.filter((_,i)=>values[i]===best).map(r=>r.id)});
  }
  award("mvp",r=>r.score || 0,ratings.filter(r=>r.participated>=2 && r.helped>r.harmed && evidence.get(r.id)!.decisions>=2 && (r.score || 0)>=7));
  award("insight",r=>evidence.get(r.id)!.found.size,host?ratings:[]);
  award("stealth",r=>evidence.get(r.id)!.suspicions,host?ratings.filter(r=>evidence.get(r.id)!.exposure>=2):[],true);
  award("guardian",r=>r.decisions.filter(d=>["protect","defend"].includes(d.event) && d.value>0).length);
  award("impact",r=>Math.max(0,r.helped-r.harmed));
  award("suspected",r=>evidence.get(r.id)!.falseVotes);
  award("changes",r=>r.changes);
  award("missed",r=>r.opportunities-r.participated);
  award("costly",r=>r.harmed);
  award("accuracy",r=>r.hits/r.aimed,ratings.filter(r=>r.aimed>=2));
  const investigations=Object.fromEntries(rows.filter(r=>host || (r.id===viewer && players.find(p=>p.id===viewer)?.role==="detective")).map(r=>[r.id,evidence.get(r.id)!.found.size]));
  return {votes,exits,investigations,weights:reviewWeights,breakdown,hostEvents:host?hostEvents:undefined,moment:matchMoment(turns,room.winner),persuasion:persuasionPoll(room,players,viewer),
    personal,myDecisions,awards,players:ratings};
}

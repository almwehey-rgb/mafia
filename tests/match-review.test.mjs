import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('vote accuracy uses the team at ballot time, distinguishes verdicts and replaces a retried round',()=>{
  const source=readFileSync(new URL('../src/server/match-review.ts',import.meta.url),'utf8');
  const helpers=vm.runInNewContext(stripTypeScriptTypes(source)+';({finishedReview,voteReviewTurn,saveReviewTurn})',
    {mafiaRole:role=>['mafia','mafia_boss'].includes(role)});
  const room={enabled_roles:{match_review:{}},round:1,phase:'nomination'};
  const alice={id:'a',name:'Alice',role:'citizen',vote_target:'k'};
  const killer={id:'k',name:'K',role:'serial_killer'};
  const fool={id:'j',name:'J',role:'jester'};
  const players=[alice,killer,fool];
  const vote=()=>helpers.voteReviewTurn(room,players,[alice],new Set(['a']));
  helpers.saveReviewTurn(room,vote());helpers.saveReviewTurn(room,vote());
  alice.role='mafia'; room.round=2;room.phase='vote';alice.vote_target='j';
  const protectedTurn=vote();protectedTurn.highlights=[{id:'a',kind:'judge_saved'}];
  helpers.saveReviewTurn(room,protectedTurn);
  room.round=3;room.phase='verdict';room.accused_player='j';alice.vote_target='GUILTY';
  const verdict=vote();verdict.eliminated='jester';helpers.saveReviewTurn(room,verdict);
  room.phase='finished';room.winner='jester';
  const summary=helpers.finishedReview(room,players,'a');
  assert.equal(summary.votes.total,1);assert.equal(summary.votes.serial,1);
  assert.equal(summary.exits.total,1);assert.equal(summary.exits.jester,1);
  assert.equal(summary.moment.kind,"jester_win");
  assert.equal(summary.personal.length,3);assert.equal(summary.players[0].aimed,1);
  assert.equal(summary.players[0].assessed,2);
});

test('resolved decisions produce a private ballot history and a shared end-of-match rating',async()=>{
  const {db,handler}=await edgeFixture({fresh:true});
  const sql=statement=>db.exec(statement);
  const call=async(action,auth,status=200)=>{
    const {lifecycle_version:lifecycleVersion}=(await db.query("select lifecycle_version from mafia_rooms where code='8212'")).rows[0];
    const response=await handler(new Request('https://local.test',{method:'POST',body:JSON.stringify({code:'8212',action,lifecycleVersion,...auth})}));
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify(result)); return result;
  };
  const host={hostToken:'host'}, player=id=>({id,playerToken:'test-'+id});
  try {
    await sql("insert into mafia_rooms(code,host_token,phase,round,enabled_roles) values('8212','host','lobby',2,'{\"match_review\":{}}')");
    for(const [id,role] of Object.entries({a:'mafia_boss',b:'doctor',c:'citizen',d:'citizen',e:'citizen'})){
      await db.query("insert into mafia_players(room_code,id,name,role,session_token) values('8212',$1,$1,$2,$3)",[id,role,'test-'+id]);
    }
    await sql("update mafia_rooms set phase='night';update mafia_players set alive=false where id='e';update mafia_players set action_target='c' where id in ('a','b');update mafia_rooms set phase_started_at=now()-interval '5 minutes'");
    const day=await call('resolveNight',host);
    assert.equal(day.phase,'day');assert.equal(day.matchReview,undefined);assert.ok(!JSON.stringify(day).includes('match_review'));
    await sql("update mafia_rooms set phase='vote';update mafia_players set vote_target=case when id='a' then 'c' when id='d' then 'SKIP' else 'a' end");
    const final=await call('resolveVote',host);
    assert.equal(final.winner,'village');
    const summary=final.matchReview;
    assert.deepEqual(summary.votes,{total:2,mafia:2,serial:0,abstained:1});
    assert.equal(summary.exits.total,1);assert.equal(summary.exits.mafia,1);
    assert.equal(summary.moment.kind,'save');
    const matchId='bcb92fbd-0078-48a1-b90e-07e64c4ab953';
    await db.query("update mafia_rooms set match_id=$1",[matchId]);
    const award=(voter,target,status=200)=>call('persuasionVote',{...player(voter),matchId,target},status);
    await award('c','c',400);
    await call('persuasionVote',{hostToken:'host',matchId,target:'b'},403);
    await call('persuasionVote',{...player('c'),matchId:'old',target:'b'},409);
    assert.equal((await award('e','c')).poll.total,1);
    assert.equal((await award('e','c')).poll.total,1);
    await award('e','b',409);
    const tally=(await award('c','b')).poll;
    assert.equal(tally.total,2);assert.equal(tally.leaders.length,2);
    assert.equal((await call('state',host)).matchReview.persuasion.mine,null);
    assert.deepEqual(summary.personal,[]);
    const doctor=summary.players.find(p=>p.id==='b');
    assert.equal(doctor.score,10);assert.equal(doctor.highlights.save,1);assert.equal(doctor.opportunities,2);
    assert.equal(summary.players.find(p=>p.id==='e').score,null);
    const own=await call('state',player('c'));
    assert.deepEqual(own.matchReview.personal,[{round:2,phase:'vote',choice:'a',targetName:'a'}]);
    const abstainer=await call('state',player('d'));
    assert.equal(abstainer.matchReview.personal[0].choice,'SKIP');
    assert.equal(abstainer.matchReview.players.find(p=>p.id==='d').participated,1);
    assert.deepEqual(own.matchReview.players,summary.players);
    await sql("update mafia_players set replacement_code='NEWC' where id='c'");
    const replacement=await call('claimSeat',{replacementCode:'NEWC',name:'بديل'});
    assert.deepEqual(replacement.matchReview.personal,[]);
    assert.equal(replacement.matchReview.persuasion.canVote,false);
    assert.equal(replacement.matchReview.persuasion.total,2);
    assert.equal(replacement.matchReview.players.find(p=>p.name==='c').score,9);
    assert.equal(replacement.matchReview.players.find(p=>p.name==='بديل').score,null);
    const replay=await call('start',{...host,enabledRoles:{detective:false,doctor:false,lawyer:false,jailer:false}});
    assert.equal(replay.matchReview,undefined);assert.deepEqual((await db.query("select enabled_roles->'match_review' as review from mafia_rooms")).rows[0].review,{});
  }finally{await db.close();}
});

test('weighted analysis normalizes available metrics, distinguishes an abstention and a timeout, and keeps ties',()=>{
  const source=readFileSync(new URL('../src/server/match-review.ts',import.meta.url),'utf8');
  const {finishedReview,reviewGrade}=vm.runInNewContext(stripTypeScriptTypes(source)+';({finishedReview,reviewGrade})',
    {mafiaRole:role=>['mafia','mafia_boss'].includes(role)});
  const grade={correct:1,judged:2,goodUses:1,uses:1,participated:3,opportunities:4,helped:0,harmed:1};
  assert.equal(reviewGrade(grade).score,5); // (12.5 + 20 + 7.5) / 75
  const players=['d','c','m'].map((id,i)=>({name:id,id,role:['detective','citizen','mafia'][i]}));
  const ballot=(voter,choice,kind)=>({voter,choice,submitted:true,side:'village',targetKind:kind});
  const room={phase:'finished',winner:'village',enabled_roles:{match_review:{
    later:{round:2,phase:'vote',ballots:[ballot('d','m','mafia'),ballot('c','m','mafia')],eliminatedId:'m',eliminated:'mafia'},
    first:{round:1,phase:'night',actions:[{id:'d',done:true,role:'detective',checks:[{id:'c',finding:'misleading'}],targetName:'hidden-name'}]},
    second:{round:1,phase:'vote',ballots:[ballot('d','c','village'),ballot('c','SKIP'),{...ballot('m','SKIP'),side:'mafia',submitted:false}]}
  }}};
  const view=finishedReview(room,players,'d');
  const [d,c,m]=view.players;
  assert.equal(d.aimed,2);assert.equal(d.innocents,1);assert.equal(d.judged,1);
  assert.equal(d.score,9);assert.equal(d.uses,0); // just one graded decision after the misleading check
  assert.deepEqual(Array.from(view.myDecisions,x=>x.event),['misled','misled','exit']);
  assert.equal(c.participated,2);assert.equal(m.participated,0);assert.equal(m.score,0);
  assert.equal(d.helped,1);assert.equal(d.harmed,0);
  assert.equal(view.awards.find(a=>a.kind==='impact').ids.length,2);
  assert.ok(!view.awards.some(a=>a.kind==='mvp'));
  const other=finishedReview(room,players,'m');
  assert.ok(!JSON.stringify(other).includes('hidden-name'));
  assert.equal(other.hostEvents,undefined);
  assert.equal(other.players[0].decisions[1].event,'ballot');
  room.winner='cancelled';assert.equal(finishedReview(room,players),undefined);
});

test('a tied vote saved by counsel earns a save without a false judge elimination, repeated votes are idempotent',async()=>{
  const {fixture}=await import('./helpers/reply-fixture.mjs');
  const f=fixture(),room=f.rooms[0];
  Object.assign(room,{phase:'vote',round:2,mafia_count:1});
  room.enabled_roles.match_review={};
  const [judge,lawyer,boss,villager]=f.players;
  judge.role='judge';lawyer.role='lawyer';boss.role='mafia_boss';
  villager.is_bot=false;lawyer.action_target=villager.id;
  const vote=target=>f.call('vote',{id:'a',playerToken:'token-a',target});
  for(const id of ['c','bot','bot'])assert.equal((await vote(id)).status,200);
  lawyer.vote_target='c';boss.vote_target='bot';villager.vote_target='c';
  const result=await f.call('resolveVote',f.host);assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(judge.role_state.judgeUsed,true);assert.equal(villager.alive,true);
  room.phase='finished';room.winner='village';
  const review=(await f.call('state',f.host)).body.matchReview;
  const row=id=>review.players.find(p=>p.id===id);
  assert.equal(row('a').changes,1);assert.equal(row('a').harmed,0);assert.equal(row('a').uses,0);
  assert.equal(row('b').goodUses,1);assert.equal(row('b').helped,1);
  assert.equal(review.exits.total,0);
});

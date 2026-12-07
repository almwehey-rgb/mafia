import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

for(const scenario of ['used','unused','lawyer-protects'])test(`recruited judge card handles tied votes: ${scenario}`,async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try{
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8659','host','{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2,\"allow_no_vote\":true,\"full_trial\":false,\"discussion_mode\":\"off\"}')");
  const roles=['mafia_boss','judge',...(scenario==='lawyer-protects'?['lawyer']:[]),...Array(scenario==='lawyer-protects'?5:6).fill('citizen')];
  for(let i=0;i<roles.length;i++){const state={ack:true,...(i===1?{judgeUsed:scenario==='used'}:{})};await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8659',$1,$1,$2,$3,$4)",['p'+i,'token'+i,roles[i],JSON.stringify(state)]);}
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8659'");
  async function call(action,args={}){const version=(await db.query("select lifecycle_version from mafia_rooms where code='8659'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8659',lifecycleVersion:version,...args})}));const body=await response.json();assert.equal(response.status,200,action+': '+JSON.stringify(body));return body;}
  const auth=id=>({id,playerToken:'token'+id.slice(1)}),host={hostToken:'host'};
  await call('offerRecruitment',{...auth('p0'),target:'p1'});await call('answerRecruitment',{...auth('p1'),target:'ACCEPT'});
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8659'");
  assert.equal((await call('resolveNight',host)).phase,'day');
  const dealt=(await db.query("select id,role,role_state from mafia_players where room_code='8659' order by id")).rows;
  assert.equal(dealt.find(p=>p.id==='p1').role,'mafia');const judge=dealt.find(p=>p.role==='judge');assert.ok(judge);
  assert.equal(judge.role_state.judgeUsed,scenario==='used');
  assert.equal((await call('state',auth(judge.id))).me.roleAbilityReady,false);
  await call('acknowledgeRole',auth(judge.id));
  const lawyer=dealt.find(p=>p.role==='lawyer');if(lawyer)await call('lawyerProtect',{...auth(lawyer.id),target:judge.id});
  await call('startVote',host);for(const p of dealt)await call('vote',{...auth(p.id),target:'SKIP'});
  const night=await call('resolveVote',host);assert.equal(night.phase,'night');assert.equal(night.round,3);
  for(const id of ['p0','p1'])await call('act',{...auth(id),target:'SKIP'});
  assert.equal((await call('resolveNight',host)).phase,'day');
  const citizens=dealt.filter(p=>p.role==='citizen').map(p=>p.id),[targetA,targetB]=citizens;assert.ok(targetA&&targetB);
  if(lawyer)await call('lawyerProtect',{...auth(lawyer.id),target:targetA});
  await call('startVote',host);
  const votes=new Map([[judge.id,targetA]]);
  for(const p of dealt.filter(p=>p.id!==targetA&&!votes.has(p.id)).slice(0,2))votes.set(p.id,targetA);
  for(const p of dealt.filter(p=>p.id!==targetB&&!votes.has(p.id)).slice(0,3))votes.set(p.id,targetB);
  assert.equal([...votes.values()].filter(x=>x===targetA).length,3);assert.equal([...votes.values()].filter(x=>x===targetB).length,3);
  for(const p of dealt)await call('vote',{...auth(p.id),target:votes.get(p.id)||'SKIP'});
  const outcome=await call('resolveVote',host);
  const after=(await db.query("select id,alive,role_state from mafia_players where room_code='8659' order by id")).rows;
  assert.equal(after.find(p=>p.id===judge.id).role_state.judgeUsed,true);
  assert.equal(after.find(p=>p.id===targetB).alive,true);
  assert.equal(after.find(p=>p.id===targetA).alive,scenario!=='unused');
  assert.equal(outcome.lastEvent,scenario==='used'?'vote_tie':scenario==='unused'?'judge_tiebreak':'judge_tiebreak_saved');
 }finally{await db.close();}
});

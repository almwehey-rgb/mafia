import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('a prior Cupid bond survives recruitment and the inherited card remains spent',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try{
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8665','host','{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2,\"allow_no_vote\":true,\"full_trial\":false,\"discussion_mode\":\"off\",\"detective\":false,\"doctor\":false,\"lawyer\":false,\"jailer\":false}')");
  const roles=['mafia_boss','cupid','citizen','citizen','citizen','citizen','citizen','citizen'];
  for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8665',$1,$1,$2,$3,'{\"ack\":true}')",['p'+i,'token'+i,roles[i]]);
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8665'");
  const auth=id=>({id,playerToken:'token'+id.slice(1)}),host={hostToken:'host'};
  async function call(action,args={}){const version=(await db.query("select lifecycle_version from mafia_rooms where code='8665'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8665',lifecycleVersion:version,...args})}));return {status:response.status,body:await response.json()};}
  async function ok(action,args={}){const r=await call(action,args);assert.equal(r.status,200,action+': '+JSON.stringify(r.body));return r.body;}
  async function skipVote(){await ok('startVote',host);for(let i=0;i<roles.length;i++)await ok('vote',{...auth('p'+i),target:'SKIP'});return ok('resolveVote',host);}
  await ok('act',{...auth('p1'),target:'p2'});await ok('act',{...auth('p1'),target:'p3'});await ok('act',{...auth('p0'),target:'SKIP'});
  assert.equal((await ok('resolveNight',host)).phase,'day');
  assert.deepEqual((await db.query("select linked_players from mafia_rooms where code='8665'")).rows[0].linked_players,['p2','p3']);
  assert.equal((await skipVote()).round,3);
  await ok('offerRecruitment',{...auth('p0'),target:'p1'});await ok('answerRecruitment',{...auth('p1'),target:'ACCEPT'});
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8665'");
  assert.equal((await ok('resolveNight',host)).phase,'day');
  const players=(await db.query("select id,role,role_state from mafia_players where room_code='8665'")).rows;
  assert.equal(players.find(p=>p.id==='p1').role,'mafia');const recipient=players.find(p=>p.role==='cupid');assert.ok(recipient);assert.equal(recipient.role_state.cupidUsed,true);
  assert.deepEqual((await db.query("select linked_players from mafia_rooms where code='8665'")).rows[0].linked_players,['p2','p3']);
  await ok('acknowledgeRole',auth(recipient.id));assert.equal((await skipVote()).round,4);
  const attempt=await call('act',{...auth(recipient.id),target:'p0'});assert.equal(attempt.status,400);
  await ok('act',{...auth('p0'),target:'p2'});await ok('act',{...auth('p1'),target:'SKIP'});
  const dawn=await ok('resolveNight',host);assert.deepEqual([...dawn.lastDeaths].sort(),['p2','p3']);
 }finally{await db.close();}
});

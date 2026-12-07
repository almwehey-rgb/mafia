import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

async function setup(withCitizens=true){
 const {db,handler}=await edgeFixture({fresh:true});
 await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
 await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8658','host','{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2,\"allow_no_vote\":true,\"full_trial\":false}')");
 const roles=withCitizens?['mafia_boss','jester','citizen','citizen','citizen','citizen','citizen']:['mafia_boss','jester','doctor','judge'];
 for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,profile_token,role,role_state) values('8658',$1,$1,$2,$3,$4,'{\"ack\":true}')",['p'+i,'token'+i,'profile'+i,roles[i]]);
 await db.exec("update mafia_rooms set phase='night',round=2 where code='8658'");
 async function call(action,args={}){const version=(await db.query("select lifecycle_version from mafia_rooms where code='8658'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8658',lifecycleVersion:version,...args})}));return {status:response.status,body:await response.json()};}
 const auth=id=>({id,playerToken:'token'+id.slice(1)});
 let result=await call('offerRecruitment',{...auth('p0'),target:'p1'});assert.equal(result.status,200,JSON.stringify(result.body));
 result=await call('answerRecruitment',{...auth('p1'),target:'ACCEPT'});assert.equal(result.status,200,JSON.stringify(result.body));
 await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8658'");
 result=await call('resolveNight',{hostToken:'host'});assert.equal(result.status,200,JSON.stringify(result.body));
 return {db,call,auth,result};
}

for(const mode of ['direct','trial'])for(const timing of ['same-unconfirmed','same-confirmed','next-unconfirmed','next-confirmed'])test(`inherited jester win: ${mode}, ${timing}`,async()=>{
 const {db,call,auth,result}=await setup();try{
  assert.equal(result.body.phase,'day');const roles=(await db.query("select id,role,role_state from mafia_players where room_code='8658' order by id")).rows;
  assert.equal(roles.find(p=>p.id==='p1').role,'mafia');const jester=roles.find(p=>p.role==='jester');assert.ok(jester);assert.equal(jester.role_state.inheritedRole.confirmed,false);
  const confirmed=timing.endsWith('-confirmed'),next=timing.startsWith('next-');
  if(confirmed)assert.equal((await call('acknowledgeRole',auth(jester.id))).status,200);
  if(next){
   assert.equal((await call('startVote',{hostToken:'host'})).status,200);
   for(const p of roles)assert.equal((await call('vote',{...auth(p.id),target:'SKIP'})).status,200);
   const night=await call('resolveVote',{hostToken:'host'});assert.equal(night.status,200,JSON.stringify(night.body));assert.equal(night.body.phase,'night');assert.equal(night.body.round,3);
   for(const id of ['p0','p1'])assert.equal((await call('act',{...auth(id),target:'SKIP'})).status,200);
   const morning=await call('resolveNight',{hostToken:'host'});assert.equal(morning.status,200,JSON.stringify(morning.body));assert.equal(morning.body.phase,'day');
  }
  if(mode==='trial')await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{full_trial}','true'::jsonb) where code='8658'");
  const started=await call('startVote',{hostToken:'host'});assert.equal(started.status,200,JSON.stringify(started.body));assert.equal(started.body.phase,mode==='trial'?'nomination':'vote');
  for(const p of roles){const v=await call('vote',{...auth(p.id),target:p.id===jester.id?'SKIP':jester.id});assert.equal(v.status,200,JSON.stringify(v.body));}
  let end=await call('resolveVote',{hostToken:'host'});assert.equal(end.status,200,JSON.stringify(end.body));
  if(mode==='trial'){
   assert.equal(end.body.phase,'trial');assert.equal(end.body.accusedPlayer,jester.id);
   const verdict=await call('advanceVerdict',{hostToken:'host'});assert.equal(verdict.status,200,JSON.stringify(verdict.body));
   for(const p of roles.filter(p=>p.id!==jester.id)){const v=await call('vote',{...auth(p.id),target:'GUILTY'});assert.equal(v.status,200,JSON.stringify(v.body));}
   end=await call('resolveVote',{hostToken:'host'});assert.equal(end.status,200,JSON.stringify(end.body));
  }
  assert.equal(end.body.winner,confirmed&&next?'jester':null);assert.equal(end.body.lastEliminated,jester.id);
  if(confirmed&&next){
   assert.equal(end.body.winnerPlayer,jester.id);
   const stats=(await db.query("select profile_token,wins,independent_wins from mafia_profiles where profile_token in ($1,'profile1')",['profile'+jester.id.slice(1)])).rows;
   assert.equal(stats.find(p=>p.profile_token==='profile'+jester.id.slice(1)).independent_wins,1);assert.equal(stats.find(p=>p.profile_token==='profile1').wins,0);
  }else{assert.equal(end.body.phase,'night');assert.equal(end.body.winnerPlayer,null);assert.equal((await db.query("select count(*)::int as n from mafia_profiles")).rows[0].n,0);}
 }finally{await db.close();}
});

test('without ordinary citizens the jester role disappears and former jester can win with mafia',async()=>{
 const {db,result}=await setup(false);try{assert.equal(result.body.phase,'finished');assert.equal(result.body.winner,'mafia');const roles=(await db.query("select id,role from mafia_players where room_code='8658'")).rows;assert.equal(roles.find(p=>p.id==='p1').role,'mafia');assert.equal(roles.some(p=>p.role==='jester'),false);const stats=(await db.query("select wins,mafia_wins from mafia_profiles where profile_token='profile1'")).rows[0];assert.equal(stats.wins,1);assert.equal(stats.mafia_wins,1);}finally{await db.close();}
});

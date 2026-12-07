// Regression coverage for the four issues found in the production review.
import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeFixture} from './helpers/edge-fixture.mjs';
import {readFile} from 'node:fs/promises';

for(const role of ['lawyer','jailer'])test(`inherited ${role} cannot block vote when unable to act`,async()=>{
 const {db,handler}=await edgeFixture({fresh:true});try{
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8660','host','{\"discussion_mode\":\"off\",\"automatic_game\":true,\"action_deadline\":false,\"full_trial\":false}')");
  for(let i=0;i<5;i++){const state=i===1?{ack:true,roleReadyRound:3,inheritedRole:{role,round:2,confirmed:false}}:{ack:true};await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8660',$1,$1,$2,$3,$4)",['p'+i,'token'+i,i===0?'mafia_boss':i===1?role:'citizen',JSON.stringify(state)]);}
  await db.exec("update mafia_rooms set phase='day',round=2 where code='8660'");
  const call=async(action,extra)=>{const r=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8660',lifecycleVersion:0,...extra})}));return {status:r.status,body:await r.json()};};
  const state=await call('state',{hostToken:'host'});assert.equal(state.status,200);assert.equal(state.body[role==='lawyer'?'lawyerReady':'jailerReady'],true);
  const result=await call('startVote',{hostToken:'host'});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.phase,'vote');
 }finally{await db.close();}
});

test('automatic game progresses without waiting for an unconfirmed inherited day ability',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});try{
  for(const role of ['lawyer','jailer']){
   await db.exec("delete from mafia_rooms; insert into mafia_rooms(code,host_token,enabled_roles) values('8663','host','{\"discussion_mode\":\"off\",\"automatic_game\":true,\"action_deadline\":false,\"full_trial\":false}')");
   for(let i=0;i<5;i++){const state=i===1?{ack:true,phaseReady:'2:day',roleReadyRound:3,inheritedRole:{role,round:2,confirmed:false}}:{ack:true,phaseReady:'2:day'};await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8663',$1,$1,$2,$3,$4)",['p'+i,'token'+i,i===0?'mafia_boss':i===1?role:'citizen',JSON.stringify(state)]);}
   await db.exec("update mafia_rooms set phase='day',round=2 where code='8663'");
   const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action:'state',code:'8663',hostToken:'host'})}));const result=await response.json();assert.equal(response.status,200,JSON.stringify(result));assert.equal(result.phase,'vote',role);
  }
 }finally{await db.close();}
});

test('ordinary active lawyer and confirmed inherited jailer still require their choices',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});try{
  for(const role of ['lawyer','jailer']){
   await db.exec("delete from mafia_rooms; insert into mafia_rooms(code,host_token,enabled_roles) values('8664','host','{\"discussion_mode\":\"off\"}')");
   for(let i=0;i<5;i++){const state=i===1&&role==='jailer'?{ack:true,roleReadyRound:3,inheritedRole:{role,round:2,confirmed:true}}:{ack:true};await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8664',$1,$1,$2,$3,$4)",['p'+i,'token'+i,i===0?'mafia_boss':i===1?role:'citizen',JSON.stringify(state)]);}
   await db.exec("update mafia_rooms set phase='day',round=2 where code='8664'");
   const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action:'startVote',code:'8664',hostToken:'host',lifecycleVersion:0})}));const result=await response.json();assert.equal(response.status,409);assert.equal(result.error,role==='lawyer'?'WAITING_LAWYER':'WAITING_JAILER');
  }
 }finally{await db.close();}
});

test('inherited unused Cupid can link players once from the next night',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});try{
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8662','host','{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2}')");
  const roles=['mafia_boss','cupid','citizen','citizen','citizen','citizen','citizen'];for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8662',$1,$1,$2,$3,'{\"ack\":true}')",['p'+i,'token'+i,roles[i]]);
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8662'");
  const call=async(action,extra)=>{const version=(await db.query("select lifecycle_version from mafia_rooms where code='8662'")).rows[0].lifecycle_version;const r=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8662',lifecycleVersion:version,...extra})}));return {status:r.status,body:await r.json()};};
  assert.equal((await call('offerRecruitment',{id:'p0',playerToken:'token0',target:'p1'})).status,200);
  assert.equal((await call('answerRecruitment',{id:'p1',playerToken:'token1',target:'ACCEPT'})).status,200);
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8662'");
  assert.equal((await call('resolveNight',{hostToken:'host'})).status,200);
  const newCupid=(await db.query("select id,session_token from mafia_players where room_code='8662' and role='cupid'")).rows[0];assert.ok(newCupid);
  assert.equal((await call('acknowledgeRole',{id:newCupid.id,playerToken:newCupid.session_token})).status,200);
  await db.exec("update mafia_rooms set phase='night',round=3 where code='8662'");
  for(const target of ['p0','p1'])assert.equal((await call('act',{id:newCupid.id,playerToken:newCupid.session_token,target})).status,200);
  assert.equal((await call('act',{id:'p0',playerToken:'token0',target:'SKIP'})).status,200);assert.equal((await call('act',{id:'p1',playerToken:'token1',target:'SKIP'})).status,200);
  const morning=await call('resolveNight',{hostToken:'host'});assert.equal(morning.status,200);const room=(await db.query("select linked_players from mafia_rooms where code='8662'")).rows[0];assert.deepEqual(room.linked_players,['p0','p1']);
  const used=(await db.query("select role_state from mafia_players where room_code='8662' and id=$1",[newCupid.id])).rows[0];assert.equal(used.role_state.cupidUsed,true);
  await db.exec("update mafia_rooms set phase='night',round=4 where code='8662'");const repeated=await call('act',{id:newCupid.id,playerToken:newCupid.session_token,target:'p0'});assert.equal(repeated.status,400);
 }finally{await db.close();}
});

test('mafia teammate cannot be selected through the API or eliminated by a stale choice',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});try{
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8661','host','{\"mafia_kill_start_round\":2,\"detective\":false,\"doctor\":false}')");
  const roles=['mafia_boss','mafia','citizen','citizen','citizen','citizen'];for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8661',$1,$1,$2,$3,'{\"ack\":true}')",['p'+i,'token'+i,roles[i]]);
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8661'");
  const call=async(action,extra)=>{const version=(await db.query("select lifecycle_version from mafia_rooms where code='8661'")).rows[0].lifecycle_version;const r=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8661',lifecycleVersion:version,...extra})}));return {status:r.status,body:await r.json()};};
  assert.equal((await call('act',{id:'p0',playerToken:'token0',target:'p1'})).status,400);
  await db.exec("update mafia_players set action_target='p1' where room_code='8661' and id='p0'");
  assert.equal((await call('act',{id:'p1',playerToken:'token1',target:'SKIP'})).status,200);
  const result=await call('resolveNight',{hostToken:'host'});assert.equal(result.status,200);assert.deepEqual(result.body.lastDeaths,[]);
  await db.exec("update mafia_rooms set phase='night',round=3 where code='8661'");
  assert.equal((await call('act',{id:'p0',playerToken:'token0',target:'p2'})).status,200);
  assert.equal((await call('act',{id:'p1',playerToken:'token1',target:'SKIP'})).status,200);
  const valid=await call('resolveNight',{hostToken:'host'});assert.equal(valid.status,200);assert.deepEqual(valid.body.lastDeaths,['p2']);
 }finally{await db.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('special role recruitment and card transfer commit together after night abilities',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try{
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,detective_questions,enabled_roles) values('8656','host',3,'{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2}')");
  const roles=['mafia_boss','witch','detective','tracker','framed_citizen','survivor','judge','doctor','citizen'];
  for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8656',$1,$1,$2,$3,$4)",['p'+i,'token'+i,roles[i],JSON.stringify(i===1?{ack:true,life:true,poison:false,warnings:[{reason:'private'}]}:{ack:true})]);
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8656'; update mafia_players set action_target='SAVE:p8' where id='p1'; update mafia_players set action_target='p1' where id='p2'; update mafia_players set action_target='p0' where id='p3'; update mafia_players set action_target='p8' where id='p7'");
  async function call(action,args={}){const version=(await db.query("select lifecycle_version from mafia_rooms where code='8656'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8656',lifecycleVersion:version,...args})}));return {status:response.status,body:await response.json()};}
  const auth=id=>({id,playerToken:'token'+id.slice(1)});
  const offered=await call('offerRecruitment',{...auth('p0'),target:'p1'});assert.equal(offered.status,200,JSON.stringify(offered.body));
  assert.equal((await call('state',auth('p1'))).body.me.recruitmentOffer.response,'pending');
  assert.equal((await call('answerRecruitment',{...auth('p1'),target:'ACCEPT'})).status,200);
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8656'");
  const result=await call('resolveNight',{hostToken:'host'});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.phase,'day');
  const rows=(await db.query("select id,role,role_state,investigation_result from mafia_players where room_code='8656' order by id")).rows;
  assert.equal(rows[1].role,'mafia');assert.deepEqual(rows[1].role_state.warnings,[{reason:'private'}]);assert.equal(rows[8].role,'witch');
  assert.equal(rows[8].role_state.life,false);assert.equal(rows[8].role_state.poison,false);assert.deepEqual(rows[8].role_state.warnings,[]);assert.equal(rows[8].role_state.roleReadyRound,3);
  assert.equal(JSON.parse(rows[2].investigation_result)[0].result,'مافيا');assert.equal(rows[3].role_state.trackerResults[0].attacked,false);
  const inherited=await call('state',auth('p8'));assert.equal(inherited.body.me.inheritedRole.role,'witch');assert.equal(inherited.body.me.roleAbilityReady,false);
  assert.equal((await call('state',auth('p2'))).body.me.inheritedRole,undefined);
  assert.equal((await call('resolveNight',{hostToken:'host'})).status,409);
 }finally{await db.close();}
});

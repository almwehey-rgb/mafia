import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('recruitment commits atomically with the new roles and tracker in the database',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try {
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8653','host','{\"mafia_recruitment\":true,\"mafia_kill_start_round\":2}')");
  const roles=['mafia_boss','citizen','detective','tracker','survivor','judge','switcher','framed_citizen','doctor'];
  for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8653',$1,$2,$3,$4,'{\"ack\":true}')",['p'+i,'Player '+i,'token'+i,roles[i]]);
  await db.exec("update mafia_rooms set phase='night',round=2,detective_questions=3,phase_started_at=now()-interval '5 minutes' where code='8653'; update mafia_players set action_target='p1' where id='p2'; update mafia_players set action_target='p0' where id='p3'");
  const call=async(action,data)=>{const version=(await db.query("select lifecycle_version from mafia_rooms where code='8653'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8653',lifecycleVersion:version,...data})}));const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body;};
  await call('offerRecruitment',{id:'p0',playerToken:'token0',target:'p1'});
  await call('answerRecruitment',{id:'p1',playerToken:'token1',target:'ACCEPT'});
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8653'; update mafia_players set action_target='p4' where id='p8'");
  await call('resolveNight',{hostToken:'host'});
  const rows=(await db.query("select id,role,role_state,investigation_result,alive from mafia_players order by id")).rows;
  assert.equal(rows[1].role,'mafia');
  assert.equal(JSON.parse(rows[2].investigation_result)[0].result,'مافيا');
  assert.equal(rows[3].role_state.trackerResults[0].attacked,false);
  assert.deepEqual(rows.slice(4).map(row=>row.role),roles.slice(4));
  assert.ok(rows.every(row=>row.alive));
 } finally {await db.close();}
});

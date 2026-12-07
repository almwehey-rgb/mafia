import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('tracker reports the followed attacker, respects blocks, and sees attacks against protected targets',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try {
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  for(const scenario of ['attack','protected','blocked','victim']) {
   await db.exec("delete from mafia_rooms;insert into mafia_rooms(code,host_token,enabled_roles) values('8653','host','{}')");
   const roles=['tracker','serial_killer','citizen','doctor','escort','mafia_boss','citizen'];
   for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8653',$1,$2,$3,$4,'{\"ack\":true}')",['p'+i,'Player '+i,'token'+i,roles[i]]);
   await db.exec("update mafia_rooms set phase='night',round=2 where code='8653'; update mafia_rooms set phase_started_at=now()-interval '5 minutes' where code='8653'");
   await db.query("update mafia_players set action_target=$1 where id='p0'",[scenario==='victim'?'p2':'p1']);
   await db.exec("update mafia_players set action_target='p2' where id='p1'");
   if(scenario==='protected')await db.exec("update mafia_players set action_target='p2' where id='p3'");
   if(scenario==='blocked')await db.exec("update mafia_players set action_target='p1' where id='p4'");
   const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action:'resolveNight',code:'8653',hostToken:'host',lifecycleVersion:0})}));
   assert.equal(response.status,200,scenario);
   const row=(await db.query("select role_state from mafia_players where id='p0'")).rows[0];
   assert.equal(row.role_state.trackerResults[0].attacked,scenario==='attack'||scenario==='protected',scenario);
  }
 } finally {await db.close();}
});

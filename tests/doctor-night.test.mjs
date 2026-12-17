import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('doctor and Mafia through real actions, duplicate, blocked, multiple attacks and indirect deaths',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try{
 const roles=['mafia_boss','doctor','citizen','citizen','escort','serial_killer','witch','jailer','citizen'];
 const call=async(action,params,status=200)=>{
 const {rows:[room]}=await db.query("select lifecycle_version from mafia_rooms where code='7678'");
 const r=await handler(new Request('https://isolated.test',{method:'POST',body:JSON.stringify({action,code:'7678',lifecycleVersion:room.lifecycle_version,...params})}));
 const result=await r.json();assert.equal(r.status,status,action+' '+result.error);return result;
 };
 const seat=i=>({id:'p'+i,playerToken:'s'+i});
 const act=(i,target,status)=>call('act',{...seat(i),target},status);
 for(const scenario of ['normal','self','boss first','triple','doctor dies','blocked','jailed','execution','linked','late duplicate']){
 await db.exec("delete from mafia_rooms;insert into mafia_rooms(code,host_token,phase,round) values('7678','host','lobby',2);");
 for(const [i,role] of roles.entries())await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('7678',$1,$1,$2,$3,$4)",['p'+i,'s'+i,role,'{"ack":true,"life":true,"poison":true}']);
 await db.exec("update mafia_rooms set phase='night'");
 const target=scenario==='self'?'p1':'p2';
 if(scenario==='linked')await db.exec("update mafia_rooms set linked_players='[\"p2\",\"p3\"]'");
 if(scenario==='execution')await db.exec("update mafia_rooms set jailed_player='p2'");
 if(scenario==='jailed')await db.exec("update mafia_rooms set jailed_player='p1'");
 if(scenario==='boss first')await act(0,target);
 if(scenario==='jailed')await act(1,target,400);
 else{
  await act(1,target);
  assert.equal((await call('state',seat(1))).me.acted,true);
 }
 if(scenario==='late duplicate')await call('act',{...seat(1),target:'p3'},409);
 if(scenario!=='boss first')await act(0,scenario==='linked'?'p3':target);
 if(scenario==='triple'){await act(5,target);await act(6,'POISON:'+target)}
 if(scenario==='doctor dies')await act(5,'p1');
 if(scenario==='blocked')await act(4,'p1');
 if(scenario==='execution')await act(7,'EXECUTE');
 await db.exec("update mafia_rooms set phase_started_at=now()-interval '5 minutes'");
 const day=await call('resolveNight',{hostToken:'host'});
 const cause=({blocked:'mafia_kill',jailed:'mafia_kill',execution:'jailer_executed',linked:'lovers_died'})[scenario];
 assert.equal(day.players.find(x=>x.id===target).alive,!cause,scenario);
 assert.ok(day.lastEvent.includes(cause||'doctor_saved'),scenario+' '+day.lastEvent);
 if(scenario==='triple')assert.equal(day.lastEvent,'doctor_saved');
 if(scenario==='doctor dies')assert.equal(day.players.find(x=>x.id==='p1').alive,false);
 console.log(scenario,day.lastEvent);
 }
 }finally{await db.close()}
});

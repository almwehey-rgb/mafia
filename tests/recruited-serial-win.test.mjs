import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

async function scenario(withCitizens,verify){
 const {db,handler}=await edgeFixture({fresh:true});
 try{
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8657','host','{\"mafia_recruitment\":true,\"mafia_recruit_all_roles\":true,\"mafia_kill_start_round\":2,\"allow_no_vote\":true,\"full_trial\":false}')");
  const roles=withCitizens?['mafia_boss','serial_killer','citizen','citizen','citizen','citizen','citizen']:['mafia_boss','serial_killer','doctor','judge'];
  for(let i=0;i<roles.length;i++)await db.query("insert into mafia_players(room_code,id,name,session_token,profile_token,role,role_state) values('8657',$1,$1,$2,$3,$4,'{\"ack\":true}')",['p'+i,'token'+i,'profile'+i,roles[i]]);
  await db.exec("update mafia_rooms set phase='night',round=2 where code='8657'");
  async function call(action,args={}){const version=(await db.query("select lifecycle_version from mafia_rooms where code='8657'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8657',lifecycleVersion:version,...args})}));return {status:response.status,body:await response.json()};}
  const auth=id=>({id,playerToken:'token'+id.slice(1)});
  let result=await call('offerRecruitment',{...auth('p0'),target:'p1'});assert.equal(result.status,200,JSON.stringify(result.body));
  result=await call('answerRecruitment',{...auth('p1'),target:'ACCEPT'});assert.equal(result.status,200,JSON.stringify(result.body));
  await db.exec("update mafia_rooms set enabled_roles=jsonb_set(enabled_roles,'{recruitment_state,deadline}','0'::jsonb),phase_started_at=now()-interval '5 minutes' where code='8657'");
  result=await call('resolveNight',{hostToken:'host'});assert.equal(result.status,200,JSON.stringify(result.body));
  await verify({db,call,auth,result});
 }finally{await db.close();}
}

test('recruited serial killer joins mafia; the citizen receiving the role can act next night and wins independently',async()=>{
 await scenario(true,async({db,call,auth,result})=>{
  assert.equal(result.body.phase,'day');assert.equal(result.body.winner,null);
  const roles=(await db.query("select id,role,role_state from mafia_players where room_code='8657' order by id")).rows;
  assert.equal(roles.find(p=>p.id==='p1').role,'mafia');const inherited=roles.find(p=>p.role==='serial_killer');assert.ok(inherited);assert.notEqual(inherited.id,'p1');
  assert.equal((await call('state',auth(inherited.id))).body.me.roleAbilityReady,false);
  assert.equal((await call('acknowledgeRole',auth(inherited.id))).status,200);
  await db.exec("update mafia_rooms set phase='night',round=3 where code='8657'");
  const victim=roles.find(p=>p.role==='citizen').id;
  let attack=await call('act',{...auth(inherited.id),target:victim});assert.equal(attack.status,200,JSON.stringify(attack.body));
  await db.query("update mafia_players set alive=(id=$1 or id=$2), action_target=null where room_code='8657'",[inherited.id,victim]);
  await db.exec("update mafia_rooms set phase='vote' where code='8657'");
  for(const id of [inherited.id,victim]){const v=await call('vote',{...auth(id),target:'SKIP'});assert.equal(v.status,200,JSON.stringify(v.body));}
  const end=await call('resolveVote',{hostToken:'host'});assert.equal(end.status,200,JSON.stringify(end.body));assert.equal(end.body.winner,'serial_killer');
  const stats=(await db.query("select profile_token,wins,independent_wins,mafia_wins from mafia_profiles order by profile_token")).rows;
  assert.equal(stats.find(p=>p.profile_token==='profile'+inherited.id.slice(1)).independent_wins,1);
  assert.equal(stats.find(p=>p.profile_token==='profile1').wins,0);
 });
});

test('without an ordinary living citizen the serial role disappears and recruited player can win with mafia',async()=>{
 await scenario(false,async({db,result})=>{
  assert.equal(result.body.phase,'finished');assert.equal(result.body.winner,'mafia');
  const roles=(await db.query("select id,role from mafia_players where room_code='8657'")).rows;
  assert.equal(roles.find(p=>p.id==='p1').role,'mafia');assert.equal(roles.some(p=>p.role==='serial_killer'),false);
  const stats=(await db.query("select profile_token,wins,mafia_wins from mafia_profiles where profile_token='profile1'")).rows[0];
  assert.equal(stats.wins,1);assert.equal(stats.mafia_wins,1);
 });
});

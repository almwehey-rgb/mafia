import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('private receipts survive a fresh client, isolate seats, ignore replays and exclude new results',async()=>{
 const {db,handler,reload}=await edgeFixture({fresh:true});
 try{
 const {rows:[room]}=await db.query("insert into mafia_rooms(code,host_token,round,phase) values('7801','host',2,'lobby') returning *");
 const one=[{round:1,name:'سالم',result:'مافيا'}];
 for(const id of ['a','b'])await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state,investigation_result) values('7801',$1,$1,$2,'detective',$3,$4)",[id,id+'-token','{"ack":true}',JSON.stringify(one)]);
 room.lifecycle_version=(await db.query("update mafia_rooms set phase='day' returning lifecycle_version")).rows[0].lifecycle_version;
 const call=async(action,extra={},status=200,send=handler)=>{
   const r=await send(new Request('https://isolated.test',{method:'POST',body:JSON.stringify({action,code:room.code,lifecycleVersion:room.lifecycle_version,id:'a',playerToken:'a-token',...extra})}));
   const result=await r.json();assert.equal(r.status,status,action+' '+result.error);return result;
 };
 const a=await call('state');
 assert.equal(a.me.noticeIds?.length,1);
 assert.equal(a.me.unreadNoticeIds.length,1);
 assert.equal(JSON.stringify(a.players).includes('noticeIds'),false);
 const payload={matchId:a.matchId,noticeIds:a.me.noticeIds};
 await call('readNotices',{...payload,playerToken:'wrong'},403);
 await call('readNotices',{...payload,matchId:'other'},409);
 await call('readNotices',{...payload,id:'b',playerToken:'b-token'},409);
 await call('readNotices',payload);
 await call('readNotices',payload);
 const fresh=reload().handler;
 assert.deepEqual((await call('state',{},200,fresh)).me.unreadNoticeIds,[]);
 assert.equal((await call('state',{id:'b',playerToken:'b-token'})).me.unreadNoticeIds.length,1);
 await db.query("update mafia_players set investigation_result=$1 where id='a'",[JSON.stringify([...one,{...one[0],round:2}])]);
 await call('readNotices',payload);
 const second=await call('state');
 assert.equal(second.me.unreadNoticeIds.length,1);
 assert.notEqual(second.me.unreadNoticeIds[0],payload.noticeIds[0]);
 await call('readNotices',{...payload,noticeIds:second.me.unreadNoticeIds});
 await db.exec("update mafia_rooms set match_id=gen_random_uuid()");
 assert.equal((await call('state')).me.unreadNoticeIds.length,2);
 await call('readNotices',payload,409);
 assert.equal((await db.query('select count(*)::int n from mafia_notice_receipts')).rows[0].n,2);
 await db.exec("delete from mafia_rooms where code='7801'");
 assert.equal((await db.query('select count(*)::int n from mafia_notice_receipts')).rows[0].n,0);
 }finally{await db.close()}
});

test('only actual private events generate persistent notices across roles',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try{
 const cases=[
  ['tracker',{trackerResults:[{round:2,attacked:false}]},1],
  ['revealer',{mafiaCountResult:{round:2,count:2}},1],
  ['judge',{judgeUsed:true},1],
  ['witch',{life:false,poison:false},2],
  ['switcher',{roleSwapNotice:{round:2,success:true}},1],
  ['mafia_boss',{promotedBoss:true},2], // promotion and the team's recruitment outcome,
  ['jester',{inheritedRole:{role:'jester',round:2,confirmed:true}},1],
  ['mafia',{recruited:true,recruitedRound:2},1],
  ['citizen',{},0],['doctor',{},0],['judge',{judgeUsed:false},0],
  ['witch',{life:true,poison:true},0]
 ];
 await db.query("insert into mafia_rooms(code,host_token,phase,round,enabled_roles) values('7802','host','lobby',2,$1)",[JSON.stringify({mafia_recruitment:true,recruitment_state:{targetId:'p7',round:2,response:'accept',resolved:true,joined:true}})]);
 for(const [i,[role,state]] of cases.entries())await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('7802',$1,$1,$2,$3,$4)",['p'+i,'s'+i,role,JSON.stringify({ack:true,...state})]);
 const {rows:[room]}=await db.query("update mafia_rooms set phase='day' returning lifecycle_version");
 for(const [i,[role,,count]] of cases.entries()){
  const call=async(action,extra={})=>{
   const r=await handler(new Request('https://isolated.test',{method:'POST',body:JSON.stringify({code:'7802',action,lifecycleVersion:room.lifecycle_version,id:'p'+i,playerToken:'s'+i,...extra})}));
   assert.equal(r.status,200,role+' '+action);return r.json();
  };
  const {matchId,me}=await call('state');
  assert.equal(me.unreadNoticeIds?.length||0,count,role);
  if(count){
   await call('readNotices',{matchId,noticeIds:me.unreadNoticeIds});
   assert.deepEqual((await call('state')).me.unreadNoticeIds,[],role);
  }
 }
 }finally{await db.close()}
});

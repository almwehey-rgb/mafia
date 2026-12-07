import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('deals the five optional roles on the migrated schema and enforces the framed citizen minimum',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 await db.exec(await readFile('docs/enable-roles-start-rpc.sql','utf8'));
 async function call(body) {
  const response=await handler(new Request('https://local.test/',{method:'POST',body:JSON.stringify(body)}));
  const result=await response.json();
  assert.equal(response.status,200,JSON.stringify(result));
  return result;
 }
 try{
  for(const count of [6,7]){
   const code=count===6?'8631':'8632';
   await db.query("insert into mafia_rooms(code,host_token,enabled_roles) values($1,'host','{}')",[code]);
   for(let i=0;i<count;i++)await db.query("insert into mafia_players(room_code,id,name,session_token) values($1,$2,$3,$4)",[code,'p'+i,'Player '+i,'token'+i]);
   const settings={doctor:false,detective:true,lawyer:false,jailer:false,framed_citizen:true,tracker:true,survivor:true,judge:true,switcher:count>=7};
   const result=await call({action:'start',code,hostToken:'host',lifecycleVersion:0,mafiaCount:1,detectiveCount:1,enabledRoles:settings});
   assert.equal(result.phase,'reveal');
   const roles=(await db.query('select role from mafia_players where room_code=$1',[code])).rows.map(x=>x.role);
   for(const role of ['mafia_boss','detective','tracker','survivor','judge'])assert.ok(roles.includes(role),role);
   assert.equal(roles.includes('framed_citizen'),count>=7);
   assert.equal(roles.includes('switcher'),count>=7);
  }
 }finally{await db.close();}
});

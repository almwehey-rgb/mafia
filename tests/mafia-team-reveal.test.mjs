import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {edgeFixture} from './helpers/edge-fixture.mjs';

test('private team introduction expires, persists across reloads and follows the current faction',async()=>{
 const source=await readFile('src/client/journey-ui.js','utf8');
 const snippet=source.slice(source.indexOf('const mafiaTeamIntroMemory'),source.indexOf('function renderPlayer(){'));
 let now=1000;const storage=new Map();
 class Clock extends Date{static now(){return now;}}
 const game={code:'1234',matchId:'match-1',phase:'night',me:{id:'a',role:'mafia',alive:true,mafiaTeam:[{id:'a',name:'أ'}, {id:'b',name:'<script>'}]}};
 const context=vm.createContext({game,Date:Clock,Map,sessionStorage:{getItem:key=>storage.has(key)?storage.get(key):null,setItem:(key,value)=>storage.set(key,value)},setTimeout:()=>1,clearTimeout:()=>{},document:{getElementById:()=>null},mafiaRoleClient:role=>['mafia','mafia_boss'].includes(role),escapeHtml:value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;')});
 vm.runInContext(snippet,context);
 const panel=()=>vm.runInContext('mafiaTeamPanels()',context);
 assert.match(panel(),/id="mafiaTeamIntro"/);assert.match(panel(),/&lt;script&gt;/);assert.match(panel(),/فريقي/);
 now+=8001;assert.doesNotMatch(panel(),/mafiaTeamIntro/);assert.match(panel(),/فريقي/);
 game.phase='day';assert.doesNotMatch(panel(),/mafiaTeamIntro/);assert.match(panel(),/فريقي/);
 game.me.role='citizen';assert.equal(panel(),'');
 game.me.role='mafia';game.phase='reveal';assert.equal(panel(),'');
 game.phase='night';game.matchId='match-2';assert.match(panel(),/mafiaTeamIntro/);
 vm.runInContext('dismissMafiaTeamIntro()',context);assert.doesNotMatch(panel(),/mafiaTeamIntro/);
});

test('after switching the mafia card, only the new team sees each other from night onward',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try {
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles) values('8653','host','{\"switcher\":true}')");
  for(const [id,role] of [['a','switcher'],['b','mafia'],['c','mafia_boss'],['d','citizen'],['e','citizen']])await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8653',$1,$1,$2,$3,'{}')",[id,'token-'+id,role]);
  await db.exec("update mafia_rooms set phase='reveal',round=1 where code='8653'");
  async function call(action,args={}){const v=(await db.query("select lifecycle_version from mafia_rooms where code='8653'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8653',lifecycleVersion:v,...args})}));const body=await response.json();assert.equal(response.status,200,action+': '+JSON.stringify(body));return body;}
  const auth=id=>({id,playerToken:'token-'+id});
  assert.equal((await call('state',auth('b'))).me.mafiaTeam,undefined);
  await call('act',{...auth('a'),target:'b'});
  assert.equal((await call('state',auth('a'))).me.mafiaTeam,undefined);
  for(const id of ['a','b','c','d','e'])await call('acknowledgeRole',auth(id));
  await call('beginNight',{hostToken:'host'});
  for(const id of ['a','c']){const view=await call('state',auth(id));assert.deepEqual(view.me.mafiaTeam.map(p=>p.id).sort(),['a','c']);}
  assert.equal((await call('state',auth('b'))).me.mafiaTeam,undefined);
  assert.equal((await call('state',auth('d'))).me.mafiaTeam,undefined);
  await db.exec("update mafia_rooms set phase='day' where code='8653'");
  assert.deepEqual((await call('state',auth('a'))).me.mafiaTeam.map(p=>p.id).sort(),['a','c']);
  assert.equal((await call('state',auth('b'))).me.mafiaTeam,undefined);
 }finally{await db.close();}
});

test('switching with the boss transfers private team and decisive boss choice',async()=>{
 const {db,handler}=await edgeFixture({fresh:true});
 try {
  await db.exec(await readFile('docs/enable-existing-roles.sql','utf8'));
  await db.exec("insert into mafia_rooms(code,host_token,enabled_roles,detective_questions) values('8654','host','{\"switcher\":true,\"mafia_kill_start_round\":2}',3)");
  for(const [id,role] of [['a','switcher'],['b','mafia'],['c','mafia_boss'],['d','detective'],['e','citizen'],['f','citizen']])await db.query("insert into mafia_players(room_code,id,name,session_token,role,role_state) values('8654',$1,$1,$2,$3,'{}')",[id,'token-'+id,role]);
  await db.exec("update mafia_rooms set phase='reveal',round=1 where code='8654'");
  async function call(action,args={}){const v=(await db.query("select lifecycle_version from mafia_rooms where code='8654'")).rows[0].lifecycle_version;const response=await handler(new Request('https://isolated.test/',{method:'POST',body:JSON.stringify({action,code:'8654',lifecycleVersion:v,...args})}));const body=await response.json();assert.equal(response.status,200,action+': '+JSON.stringify(body));return body;}
  const auth=id=>({id,playerToken:'token-'+id});
  await call('act',{...auth('a'),target:'c'});
  const newBoss=await call('state',auth('a')),oldBoss=await call('state',auth('c'));
  assert.equal(newBoss.me.role,'mafia_boss');assert.equal(newBoss.me.mafiaTeam,undefined);
  assert.equal(oldBoss.me.role,'switcher');assert.equal(oldBoss.me.mafiaTeam,undefined);
  for(const id of ['a','b','c','d','e','f'])await call('acknowledgeRole',auth(id));
  await call('beginNight',{hostToken:'host'});
  assert.deepEqual((await call('state',auth('a'))).me.mafiaTeam.map(p=>p.id).sort(),['a','b']);
  assert.deepEqual((await call('state',auth('b'))).me.mafiaTeam.map(p=>p.id).sort(),['a','b']);
  assert.equal((await call('state',auth('c'))).me.mafiaTeam,undefined);
  await db.exec("update mafia_rooms set round=2,phase='night' where code='8654'");
  await call('act',{...auth('a'),target:'f'});await call('act',{...auth('b'),target:'e'});await call('act',{...auth('d'),target:'b'});
  const result=await call('resolveNight',{hostToken:'host'});
  assert.deepEqual(result.lastDeaths,['f']);
 }finally{await db.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/reply-fixture.mjs';
const auth=id=>({id,playerToken:'token-'+id});
const roles=['doctor','detective','lawyer','jailer','vigilante','witch','serial_killer','jester','cupid','escort','revealer','framed_citizen','tracker','survivor','judge','switcher'];
function setup(role){const f=fixture();const room=f.rooms[0];Object.assign(room,{phase:'night',round:2,detective_questions:3,jailer_executions:3,mafia_count:1,jailed_player:null});Object.assign(room.enabled_roles,{mafia_recruitment:true,mafia_recruit_all_roles:true,mafia_kill_start_round:2,phase_seconds:30,doctor:false,detective:false});f.players[0].role=role;f.players[1].role='mafia_boss';f.players[3].is_bot=false;for(const p of f.players){p.role_state={ack:true};p.action_target=null;}for(const id of ['d','e','f','g'])f.players.push({...structuredClone(f.players[2]),id,name:id,session_token:'token-'+id});return f;}
async function offerAccept(f){let r=await f.call('offerRecruitment',{...auth('b'),target:'a'});assert.equal(r.status,200,JSON.stringify(r.body));r=await f.call('state',auth('a'));assert.equal(r.body.me.recruitmentOffer.response,'pending');r=await f.call('answerRecruitment',{...auth('a'),target:'ACCEPT'});assert.equal(r.status,200,JSON.stringify(r.body));}
async function dawn(f){f.advance(30000);const r=await f.call('resolveNight',f.host);assert.equal(r.status,200,JSON.stringify(r.body));return r;}

test('every non-mafia role may accept, becomes mafia and passes its card privately to one living citizen',async()=>{
 for(const role of roles){const f=setup(role);await offerAccept(f);await dawn(f);assert.equal(f.players[0].role,'mafia',role);const recipients=f.players.filter(p=>p.role===role);assert.equal(recipients.length,1,role);const recipient=recipients[0];assert.equal(recipient.role_state.roleReadyRound,3,role);assert.equal(recipient.role_state.inheritedRole.role,role);const view=(await f.call('state',auth(recipient.id))).body;assert.equal(view.me.roleAbilityReady,false);
 assert.equal(view.me.mafiaTeam,undefined,role);
 const member=(await f.call('state',auth('a'))).body.me;
 assert.deepEqual(member.mafiaTeam?.map(x=>x.id).sort(),['a','b'],role);
 assert.equal(member.roleAbilityReady,true,role);
 assert.equal((await f.call('messages',auth('a'))).status,200,role);
 for(const p of f.players.filter(p=>p.id!==recipient.id)){const publicView=(await f.call('state',auth(p.id))).body;assert.equal(publicView.me?.inheritedRole,undefined,role);}}
});

test('only living citizens are drawn; no candidate safely removes the former role',async()=>{
 const f=setup('doctor');for(const p of f.players.slice(2))p.role='tracker';await offerAccept(f);await dawn(f);assert.equal(f.players[0].role,'mafia');assert.equal(f.players.filter(p=>p.role==='doctor').length,0);
 const g=setup('witch');g.players[2].alive=false;g.players[3].role='tracker';g.players[4].alive=false;g.setOpeningDraw(0);await offerAccept(g);await dawn(g);const recipient=g.players.find(p=>p.role==='witch');assert.ok(recipient.alive);assert.ok(!['a','c','bot','d'].includes(recipient.id));
});

test('spent card charges remain spent and the old player’s private results and moderation never transfer',async()=>{
 const f=setup('witch');f.players[0].role_state={ack:true,life:false,poison:true,warnings:[{reason:'private'}],muted:true,trackerResults:[{secret:'old'}]};f.players[2].role_state={ack:true,warnings:[{reason:'own'}],muted:false};await offerAccept(f);await dawn(f);const recipient=f.players.find(p=>p.role==='witch');assert.equal(recipient.role_state.life,false);assert.equal(recipient.role_state.poison,true);assert.equal(recipient.role_state.trackerResults,undefined);assert.deepEqual(recipient.role_state.warnings,[{reason:'own'}]);assert.equal(recipient.role_state.muted,false);assert.deepEqual(f.players[0].role_state.warnings,[{reason:'private'}]);assert.equal(f.players[0].role_state.muted,true);
 assert.equal((await f.call('messages',auth('a'))).status,200);
 assert.equal((await f.call('sendMessage',{...auth('a'),text:'hello'})).body.error,'MUTED');
 const g=setup('judge');g.players[0].role_state.judgeUsed=true;await offerAccept(g);await dawn(g);assert.equal(g.players.find(p=>p.role==='judge').role_state.judgeUsed,true);
 const h=setup('revealer');h.players[0].role_state.mafiaCountResult={count:2,round:1};await offerAccept(h);await dawn(h);const reveal=h.players.find(p=>p.role==='revealer');assert.equal(reveal.role_state.revealerUsed,true);assert.equal(reveal.role_state.mafiaCountResult,undefined);
});

test('role inheritance cannot use a day ability before next night; jailed target cannot be recruited',async()=>{
 const f=setup('lawyer');await offerAccept(f);await dawn(f);const newLawyer=f.players.find(p=>p.role==='lawyer');assert.equal((await f.call('lawyerProtect',{...auth(newLawyer.id),target:'b'})).status,400);assert.equal((await f.call('acknowledgeRole',auth(newLawyer.id))).status,200);assert.equal((await f.call('acknowledgeRole',auth(newLawyer.id))).status,200);f.rooms[0].round=3;assert.equal((await f.call('lawyerProtect',{...auth(newLawyer.id),target:'b'})).status,200);
 const g=setup('doctor');g.rooms[0].jailed_player='a';const offered=await g.call('offerRecruitment',{...auth('b'),target:'a'});assert.equal(offered.status,200);assert.equal((await g.call('state',auth('a'))).body.me.recruitmentOffer,undefined);assert.equal((await g.call('answerRecruitment',{...auth('a'),target:'ACCEPT'})).status,409);await dawn(g);assert.equal(g.players[0].role,'doctor');
});

test('an inherited judge waits for next night, while a jailer can prepare for that night',async()=>{
 const f=setup('judge');await offerAccept(f);await dawn(f);const judge=f.players.find(p=>p.role==='judge');f.rooms[0].phase='vote';f.players.forEach((p,i)=>p.vote_target=i<4?'e':'f');judge.vote_target='e';const resolved=await f.call('resolveVote',f.host);assert.equal(resolved.status,200);assert.equal(f.players.find(p=>p.id==='e').alive,true);assert.equal(f.players.find(p=>p.id==='f').alive,true);assert.notEqual(judge.role_state.judgeUsed,true);
 const g=setup('jailer');await offerAccept(g);await dawn(g);const jailer=g.players.find(p=>p.role==='jailer');assert.equal((await g.call('jail',{...auth(jailer.id),target:'b'})).status,400);assert.equal((await g.call('acknowledgeRole',auth(jailer.id))).status,200);const choice=await g.call('jail',{...auth(jailer.id),target:'b'});assert.equal(choice.status,200);assert.equal(g.rooms[0].jailed_player,'b');
});

test('a player who has not confirmed the new card cannot act and does not hold the night open',async()=>{
 const f=setup('tracker');await offerAccept(f);await dawn(f);const tracker=f.players.find(p=>p.role==='tracker');f.rooms[0].phase='night';f.rooms[0].round=3;f.players[0].action_target='SKIP';f.players[1].action_target='SKIP';
 assert.equal((await f.call('act',{...auth(tracker.id),target:'b'})).status,409);
 assert.equal((await f.call('state',f.host)).body.nightReady,true);
 assert.equal((await f.call('acknowledgeRole',auth(tracker.id))).status,200);
 assert.equal((await f.call('act',{...auth(tracker.id),target:'b'})).status,200);
});

test('a targeted special role may still use its current-night ability before or after answering',async()=>{
 for(const order of ['before','after']){
  const f=setup('doctor');f.rooms[0].enabled_roles.doctor=true;
  const offer=await f.call('offerRecruitment',{...auth('b'),target:'a'});assert.equal(offer.status,200);
  if(order==='before')assert.equal((await f.call('act',{...auth('a'),target:'c'})).status,200);
  assert.equal((await f.call('answerRecruitment',{...auth('a'),target:'ACCEPT'})).status,200);
  if(order==='after')assert.equal((await f.call('act',{...auth('a'),target:'c'})).status,200);
  await dawn(f);assert.equal(f.players[0].role,'mafia');assert.equal(f.rooms[0].doctor_last_target,'c');
 }
});

test('if Cupid links players during recruitment, the inherited card is spent and cannot link again',async()=>{
 const f=setup('cupid');f.players[0].action_target='c,d';await offerAccept(f);await dawn(f);
 assert.deepEqual(f.rooms[0].linked_players,['c','d']);const cupid=f.players.find(p=>p.role==='cupid');assert.equal(cupid.role_state.cupidUsed,true);
 assert.equal((await f.call('acknowledgeRole',auth(cupid.id))).status,200);f.rooms[0].phase='night';f.rooms[0].round=3;
 assert.equal((await f.call('act',{...auth(cupid.id),target:'b'})).status,400);
});

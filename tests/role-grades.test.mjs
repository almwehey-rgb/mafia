import {fixture} from './helpers/reply-fixture.mjs';
import {replayNoura} from './helpers/noura-replay.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../src/server/match-review.ts',import.meta.url),'utf8');
const {finishedReview}=vm.runInNewContext(stripTypeScriptTypes(source)+';({finishedReview})',{mafiaRole:r=>['mafia','mafia_boss'].includes(r)});
const seat=(id,role)=>({id,name:id,role,alive:true});
const vote=(id,side,kind,choice='x')=>({voter:id,side,targetKind:kind,choice,submitted:true});

test('5088: a correct nomination, no night power, caught and convicted in round one',async()=>{
 const {final,own,other}=await replayNoura();
 const review=final.matchReview,n=review.players.find(p=>p.id==='c');
 assert.equal(n.score,4);assert.equal(n.opportunities,1);assert.equal(n.uses,0);
 assert.deepEqual(review.breakdown.a.axes[3],[2,2]); // nomination reached trial, verdict succeeded
 assert.equal(n.harmed,0);assert.equal(n.helped,0);
 assert.deepEqual(review.weights,[25,20,10,20,20,5]);
 assert.deepEqual(review.breakdown.c.axes,[[1,1],[0,0],[1,1],[0,1],[0,1],[0,1]]);
 assert.deepEqual(Object.keys(own.matchReview.breakdown),['c']);
 assert.equal(other.matchReview.breakdown.c,undefined);
 assert.deepEqual(other.matchReview.players,review.players);
 assert.equal(other.players.find(p=>p.id==='c').role,undefined);
 assert.equal(own.matchReview.personal[0].targetName,'سالم');
});

const roles=Object.keys(vm.runInNewContext(readFileSync(new URL('../src/client/role-definitions.js',import.meta.url),'utf8').split('};')[0]+'};roleNames'));
for(const role of roles)test('goal, privacy and decision limit · '+role,()=>{
 const kind=role.startsWith('mafia')?'mafia':['jester','serial_killer','survivor'].includes(role)?role:'village';
 const winner=kind==='survivor'?'village':kind;
 const player=seat('p',role);
 const b=vote('p',kind,kind==='village'?'mafia':'village');
 const turn={round:1,phase:'vote',ballots:[b],eliminatedId:'x',eliminated:b.targetKind};
 const room={phase:'finished',winner,winner_player:kind==='jester'?'p':null,enabled_roles:{match_review:{turn}}};
 const result=()=>finishedReview(room,[player],'p');
 assert.deepEqual(Array.from(result().breakdown.p.axes[4]),[1,1]);
 assert.ok(result().players[0].score<10);
 assert.equal(Object.keys(finishedReview(room,[player]).breakdown).length,0);
 room.winner=winner==='mafia'?'village':'mafia';
 if(kind==='survivor')player.alive=false;
 assert.equal(result().breakdown.p.axes[4][0],0);
 room.winner='draw';assert.equal(result().breakdown.p.axes[4][1],0);
 room.enabled_roles.match_review={};assert.equal(result().players[0].score,null);
});

test('use the current objective after recruitment but keep decisions on their original side',()=>{
 const player=seat('p','mafia');
 const turns=[{phase:'vote',round:1,ballots:[vote('p','village','mafia')]},{phase:'vote',round:2,ballots:[vote('p','mafia','village')]}];
 const room={phase:'finished',winner:'mafia',enabled_roles:{match_review:turns}};
 const r=finishedReview(room,[player],'p');
 assert.equal(r.players[0].correct,2);assert.equal(r.breakdown.p.axes[4][0],1);
 assert.equal(r.players[0].score,10);
 room.winner='village';assert.ok(finishedReview(room,[player],'p').players[0].score<10);
});

test('winning jester, survivor and ordinary abstentions do not share a team objective',()=>{
 const roster=[seat('j','jester'),seat('s','survivor'),seat('m','mafia_boss')];
 const turn={phase:'vote',round:1,eliminated:'jester',eliminatedId:'j',ballots:roster.map(p=>vote(p.id,p.role,null,'SKIP'))};
 const room={phase:'finished',winner:'jester',winner_player:'j',enabled_roles:{match_review:{turn}}};
 const r=finishedReview(room,roster,undefined,true);
 assert.equal(r.players[0].helped,1);assert.equal(r.breakdown.j.axes[4][0],1);
 assert.equal(r.breakdown.s.axes[4][0],0);assert.equal(r.breakdown.m.axes[4][0],0);
});

for(const [role,choice,event] of [['escort','b','block'],['cupid','b','bond'],['revealer','COUNT','count'],['switcher','b','swap']]){
 test('record '+event+' once through the role route',async()=>{
  const f=fixture('off'),room=f.rooms[0],swap=role==='switcher';
  Object.assign(room,{phase:swap?'reveal':'night',round:swap?1:2,mafia_count:1,detective_count:0});
  Object.assign(room.enabled_roles,{[role]:true,match_review:{}});
  if(swap)f.players.push({...f.players[2],id:'e',name:'e',session_token:'token-e'});
  f.players.forEach((p,i)=>Object.assign(p,{is_bot:false,role_state:{ack:!swap},action_target:null,vote_target:null,
   role:[role,role==='escort'?'serial_killer':'citizen','citizen','mafia_boss','citizen'][i]}));
  if(role==='escort')f.players[1].action_target='c';
  if(!swap)f.players[3].action_target='SKIP';
  const play=await f.call('act',{id:'a',playerToken:'token-a',target:choice});
  assert.equal(play.status,200,play.body.error);
  if(!swap){
    if(role==='cupid')assert.equal((await f.call('act',{id:'a',playerToken:'token-a',target:'c'})).status,200);
    f.advance(95000);
    const result=await f.call('resolveNight',f.host);
    assert.equal(result.status,200,result.body.error);
  }
  const actions=Object.values(room.enabled_roles.match_review).flatMap(t=>t.actions||[]).filter(a=>a.id==='a');
  assert.equal(actions.length,1);
  assert.equal(actions[0].event,event);
  assert.equal(actions[0].effect,1);
  const review=finishedReview({...room,phase:'finished',winner:'village'},f.players,'b');
  assert.equal(review.players.find(p=>p.id==='a').goodUses,1);
  assert.equal(review.players.find(p=>p.id==='a').decisions[0].event,'ability');
 });
}

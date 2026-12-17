import {fixture} from './reply-fixture.mjs';
import assert from 'node:assert/strict';
const auth=id=>({id,playerToken:'token-'+id});
export async function replayNoura(){
 const f=fixture('off'),room=f.rooms[0];
 Object.assign(room,{phase:'night',detective_questions:3,mafia_count:1,detective_count:1});
 Object.assign(room.enabled_roles,{match_review:{},full_trial:true,public_voting:true,detective:true,doctor:true,godfather_innocent:true});
 const ids=f.players.map(p=>p.id);
 f.players.forEach((p,i)=>Object.assign(p,{is_bot:false,action_target:null,vote_target:null,role:['doctor','detective','mafia_boss','citizen'][i],name:['سالم','بدر','نورة','يوسف'][i],role_state:{ack:true}}));
 const send=async(action,params=f.host)=>{
   const r=await f.call(action,params);assert.equal(r.status,200,action+' '+r.body.error);return r.body;
 };
 await send('act',{...auth('b'),target:'c'});
 assert.equal((await send('resolveNight')).phase,'day');
 assert.equal((await send('startVote')).phase,'nomination');
 for(const id of ids)await send('vote',{...auth(id),target:id==='c'?'a':'c'});
 const trial=await send('resolveVote');
 assert.equal(trial.phase,'trial');assert.equal(trial.accusedPlayer,'c');assert.equal(trial.matchReview,undefined);
 await send('advanceVerdict');
 for(const id of ids.filter(i=>i!=='c'))await send('vote',{...auth(id),target:'GUILTY'});
 const final=await send('resolveVote');
 assert.equal(final.winner,'village');
 const own=await send('state',auth('c')),other=await send('state',auth('a'));
 return {final,own,other};
}

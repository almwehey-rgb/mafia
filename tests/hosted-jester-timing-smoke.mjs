// Uses only a disposable room and synthetic credentials supplied at runtime.
import assert from 'node:assert/strict';
const {code,host_token,players}=JSON.parse(Buffer.from(process.env.MAFIA_TEST_ROOM_BASE64,'base64').toString('utf8'));
const ready=process.env.JESTER_TIMING==='ready';let version=0;
async function call(action,args={}){const r=await fetch(process.env.MAFIA_TEST_ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,lifecycleVersion:version,...args}),signal:AbortSignal.timeout(30000)});const b=await r.json();assert.equal(r.status,200,action+': '+JSON.stringify(b));if(Number.isSafeInteger(b.lifecycleVersion))version=b.lifecycleVersion;return b;}
const host={hostToken:host_token};const settings={doctor:false,detective:true,lawyer:false,jailer:false,jester:true,full_trial:false,discussion_mode:'off',allow_no_vote:true,mafia_recruitment:true,mafia_recruit_all_roles:true,mafia_kill_start_round:2};
await call('start',{...host,mafiaCount:1,detectiveCount:1,detectiveQuestions:1,enabledRoles:settings});
async function roles(){const result=[];for(const seat of players){const view=await call('state',seat);result.push({...seat,role:view.me.role});}return result;}
let dealt=await roles();const boss=dealt.find(p=>p.role==='mafia_boss'),oldJester=dealt.find(p=>p.role==='jester'),detective=dealt.find(p=>p.role==='detective');assert.ok(boss&&oldJester&&detective);
for(const seat of players)await call('acknowledgeRole',seat);await call('beginNight',host);await call('act',{...detective,target:boss.id});await call('resolveNight',host);
async function voteFor(target){await call('startVote',host);for(const p of players)await call('vote',{...p,target:p.id===target?'SKIP':target});return call('resolveVote',host);}
await voteFor('SKIP');await call('offerRecruitment',{...boss,target:oldJester.id});await call('answerRecruitment',{...oldJester,target:'ACCEPT'});
for(let i=0;i<4;i++){await new Promise(resolve=>setTimeout(resolve,8000));await call('state',host);}
const morning=await call('resolveNight',host);assert.equal(morning.phase,'day');dealt=await roles();const newJester=dealt.find(p=>p.role==='jester');assert.ok(newJester);assert.notEqual(newJester.id,oldJester.id);assert.equal(dealt.find(p=>p.id===oldJester.id).role,'mafia');
if(ready){await call('acknowledgeRole',newJester);const night=await voteFor('SKIP');assert.equal(night.phase,'night');assert.equal(night.round,3);await call('act',{...boss,target:'SKIP'});await call('act',{...oldJester,target:'SKIP'});assert.equal((await call('resolveNight',host)).phase,'day');}
const outcome=await voteFor(newJester.id);assert.equal(outcome.winner,ready?'jester':null);assert.equal(outcome.lastEliminated,newJester.id);if(ready)assert.equal(outcome.winnerPlayer,newJester.id);else assert.equal(outcome.phase,'night');
console.log('PASS: '+(ready?'confirmed after next night wins':'before confirmation and next night does not win'));

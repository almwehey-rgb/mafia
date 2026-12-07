// Requires a disposable synthetic room and runtime-provided credentials.
import assert from 'node:assert/strict';
const {code,host_token,players}=JSON.parse(Buffer.from(process.env.MAFIA_TEST_ROOM_BASE64,'base64').toString('utf8'));
const role=process.env.FIX_TARGET_ROLE;assert.ok(['lawyer','cupid'].includes(role));let version=0;
async function call(action,args={},status=200){const r=await fetch(process.env.MAFIA_TEST_ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,lifecycleVersion:version,...args}),signal:AbortSignal.timeout(30000)});const b=await r.json();assert.equal(r.status,status,action+': '+JSON.stringify(b));if(Number.isSafeInteger(b.lifecycleVersion))version=b.lifecycleVersion;return b;}
const host={hostToken:host_token};const settings={doctor:false,detective:true,lawyer:role==='lawyer',jailer:false,cupid:role==='cupid',full_trial:false,discussion_mode:'off',allow_no_vote:true,mafia_recruitment:true,mafia_recruit_all_roles:true,mafia_kill_start_round:2,phase_seconds:30};
await call('start',{...host,mafiaCount:1,detectiveCount:1,detectiveQuestions:1,enabledRoles:settings});
async function roles(){const rows=[];for(const p of players){const s=await call('state',p);rows.push({...p,role:s.me.role});}return rows;}
const dealt=await roles(),boss=dealt.find(p=>p.role==='mafia_boss'),target=dealt.find(p=>p.role===role),detective=dealt.find(p=>p.role==='detective');assert.ok(boss&&target&&detective);
for(const p of players)await call('acknowledgeRole',p);await call('beginNight',host);await call('act',{...detective,target:boss.id});await call('resolveNight',host);
if(role==='lawyer')await call('lawyerProtect',{...target,target:detective.id});
async function skipVote(){await call('startVote',host);for(const p of players)await call('vote',{...p,target:'SKIP'});return call('resolveVote',host);}
assert.equal((await skipVote()).phase,'night');await call('offerRecruitment',{...boss,target:target.id});await call('answerRecruitment',{...target,target:'ACCEPT'});
for(let i=0;i<4;i++){await new Promise(resolve=>setTimeout(resolve,8000));await call('state',host);}
assert.equal((await call('resolveNight',host)).phase,'day');const after=await roles();const inherited=after.find(p=>p.role===role);assert.ok(inherited);assert.notEqual(inherited.id,target.id);assert.equal(after.find(p=>p.id===target.id).role,'mafia');
if(role==='lawyer'){
 // The unconfirmed transferred lawyer cannot act and must not hold voting open.
 assert.equal((await call('state',inherited)).me.roleAbilityReady,false);assert.equal((await call('startVote',host)).phase,'vote');
}else{
 await call('acknowledgeRole',inherited);assert.equal((await skipVote()).phase,'night');
 const invalid=await call('act',{...boss,target:target.id},400);assert.equal(invalid.error,'INVALID_ACTION');
 await call('act',{...boss,target:'SKIP'});await call('act',{...target,target:'SKIP'});
 const choices=players.filter(p=>p.id!==inherited.id).slice(0,2);for(const p of choices)await call('act',{...inherited,target:p.id});
 const dawn=await call('resolveNight',host);assert.equal(dawn.phase,'day');assert.equal((await call('state',inherited)).me.cupidAvailable,false);
}
console.log('PASS: '+role+' recruitment and '+(role==='lawyer'?'vote progression':'one-time inherited bond and teammate protection'));

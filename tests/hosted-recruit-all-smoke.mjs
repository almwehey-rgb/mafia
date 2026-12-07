// Run only with a disposable synthetic room and runtime-provided credentials.
import assert from 'node:assert/strict';
const {code,host_token,players}=JSON.parse(Buffer.from(process.env.MAFIA_TEST_ROOM_BASE64,'base64').toString('utf8'));
let version=0;
async function call(action,args={}){const r=await fetch(process.env.MAFIA_TEST_ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,lifecycleVersion:version,...args}),signal:AbortSignal.timeout(30000)});const b=await r.json();assert.equal(r.status,200,action+': '+JSON.stringify(b));if(Number.isSafeInteger(b.lifecycleVersion))version=b.lifecycleVersion;return b;}
const host={hostToken:host_token};
const settings={doctor:true,detective:true,lawyer:false,jailer:false,tracker:true,framed_citizen:true,survivor:true,judge:true,switcher:true,full_trial:false,discussion_mode:'off',allow_no_vote:true,mafia_recruitment:true,mafia_recruit_all_roles:true,mafia_kill_start_round:2};
await call('start',{...host,mafiaCount:1,detectiveCount:1,detectiveQuestions:2,enabledRoles:settings});
const dealt=[];for(const seat of players){const v=await call('state',seat);assert.ok(v.players.every(p=>!p.role));dealt.push({...seat,role:v.me.role});}
const get=role=>{const p=dealt.find(x=>x.role===role);assert.ok(p,'missing '+role);return p;};
const boss=get('mafia_boss'),doctor=get('doctor'),citizen=get('citizen'),detective=get('detective'),tracker=get('tracker');
for(const seat of players)await call('acknowledgeRole',seat);
await call('beginNight',host);await call('act',{...detective,target:boss.id});await call('resolveNight',host);
async function skipVote(){await call('startVote',host);for(const seat of players)await call('vote',{...seat,target:'SKIP'});return call('resolveVote',host);}
assert.equal((await skipVote()).phase,'night');
await call('act',{...doctor,target:citizen.id});await call('act',{...detective,target:doctor.id});await call('act',{...tracker,target:boss.id});
await call('offerRecruitment',{...boss,target:doctor.id});assert.equal((await call('state',doctor)).me.recruitmentOffer.response,'pending');await call('answerRecruitment',{...doctor,target:'ACCEPT'});
// A real host page keeps its lease alive while the offer window runs.
for(let i=0;i<4;i++){await new Promise(resolve=>setTimeout(resolve,8000));await call('state',host);}
assert.equal((await call('resolveNight',host)).phase,'day');
const recruited=await call('state',doctor),newDoctor=await call('state',citizen),investigation=await call('state',detective);
assert.equal(recruited.me.role,'mafia');assert.equal(newDoctor.me.role,'doctor');assert.equal(newDoctor.me.inheritedRole.confirmed,false);assert.equal(newDoctor.me.roleAbilityReady,false);assert.equal(investigation.me.investigationResults.at(-1).result,'مافيا');
await call('acknowledgeRole',citizen);assert.equal((await call('state',citizen)).me.inheritedRole.confirmed,true);
assert.equal((await skipVote()).phase,'night');const ready=await call('state',citizen);assert.equal(ready.me.roleAbilityReady,true);
await call('act',{...citizen,target:boss.id});
console.log('PASS: all-role recruitment, private card transfer, confirmation and next-night ability');

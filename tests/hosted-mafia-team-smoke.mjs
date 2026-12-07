import assert from 'node:assert/strict';
const {code,host_token,players}=JSON.parse(Buffer.from(process.env.MAFIA_TEST_ROOM_BASE64,'base64').toString('utf8'));
let version=0;
async function call(action,args={}){const r=await fetch(process.env.MAFIA_TEST_ENDPOINT,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,lifecycleVersion:version,...args}),signal:AbortSignal.timeout(30000)});const b=await r.json();assert.equal(r.status,200,action+': '+JSON.stringify(b));if(Number.isSafeInteger(b.lifecycleVersion))version=b.lifecycleVersion;return b;}
const host={hostToken:host_token};
await call('start',{...host,mafiaCount:2,detectiveCount:1,enabledRoles:{doctor:false,detective:true,lawyer:false,jailer:false,switcher:true,discussion_mode:'off'}});
const dealt=[];for(const seat of players){const v=await call('state',seat);if(['mafia','mafia_boss'].includes(v.me.role))assert.equal(v.me.mafiaTeam,undefined);dealt.push({...seat,role:v.me.role});}
const swapper=dealt.find(p=>p.role==='switcher'),oldMafia=dealt.find(p=>p.role==='mafia'),boss=dealt.find(p=>p.role==='mafia_boss'),detective=dealt.find(p=>p.role==='detective');
assert.ok(swapper&&oldMafia&&boss&&detective);
await call('act',{...swapper,target:oldMafia.id});assert.equal((await call('state',swapper)).me.mafiaTeam,undefined);
for(const seat of players)await call('acknowledgeRole',seat);
await call('beginNight',host);
for(const p of [swapper,boss])assert.deepEqual((await call('state',p)).me.mafiaTeam.map(p=>p.id).sort(),[swapper.id,boss.id].sort());
assert.equal((await call('state',oldMafia)).me.mafiaTeam,undefined);
await call('act',{...detective,target:boss.id});await call('resolveNight',host);
assert.deepEqual((await call('state',swapper)).me.mafiaTeam.map(p=>p.id).sort(),[swapper.id,boss.id].sort());
assert.equal((await call('state',oldMafia)).me.mafiaTeam,undefined);
console.log('PASS: switched Mafia team stays private and visible across night and day');

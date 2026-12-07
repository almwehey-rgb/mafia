// Requires a disposable synthetic room supplied at runtime.
import assert from 'node:assert/strict';
const {code,host_token,players}=JSON.parse(Buffer.from(process.env.MAFIA_TEST_ROOM_BASE64,'base64').toString('utf8'));
const endpoint=process.env.MAFIA_TEST_ENDPOINT;
let version=0;
async function call(action,args={}) {
 const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,code,lifecycleVersion:version,...args}),signal:AbortSignal.timeout(30000)});
 const body=await response.json();assert.equal(response.status,200,action+': '+JSON.stringify(body));
 if(Number.isSafeInteger(body.lifecycleVersion))version=body.lifecycleVersion;
 return body;
}
const host={hostToken:host_token};
const settings={doctor:false,detective:true,lawyer:false,jailer:false,framed_citizen:true,tracker:true,survivor:true,judge:true,switcher:true,full_trial:false,discussion_mode:'turns',allow_no_vote:true,mafia_recruitment:true,mafia_kill_start_round:2};
await call('start',{...host,mafiaCount:1,detectiveCount:1,detectiveQuestions:3,enabledRoles:settings});
async function roles(){const list=[];for(const seat of players){const view=await call('state',seat);assert.ok(view.players.every(p=>!p.role));list.push({...seat,role:view.me.role});}return list;}
let dealt=await roles();
for(const role of ['mafia_boss','detective','framed_citizen','tracker','survivor','judge','switcher','citizen'])assert.ok(dealt.some(p=>p.role===role),'missing '+role);
const swapper=dealt.find(p=>p.role==='switcher'),other=dealt.find(p=>p.role==='framed_citizen');
await call('act',{...swapper,target:other.id});dealt=await roles();
assert.equal(dealt.find(p=>p.id===swapper.id).role,'framed_citizen');assert.equal(dealt.find(p=>p.id===other.id).role,'switcher');
for(const seat of players)await call('acknowledgeRole',seat);
await call('beginNight',host);
const detective=dealt.find(p=>p.role==='detective'),boss=dealt.find(p=>p.role==='mafia_boss'),tracker=dealt.find(p=>p.role==='tracker'),citizen=dealt.find(p=>p.role==='citizen');
await call('act',{...detective,target:boss.id});await call('resolveNight',host);
const discussion=await call('startDiscussion',host);await new Promise(resolve=>setTimeout(resolve,6500));
const view=await call('state',players[0]);const requester=players.find(p=>p.id!==view.discussion.speakerId);
const queued=await call('requestDiscussionReply',{...requester,discussionId:discussion.discussion.id});
assert.equal(queued.me.discussionRepliesLeft,1);
assert.ok(queued.discussion.order.some((id,i)=>id===requester.id&&queued.discussion.turnKinds[i]==='reply'));
await call('finishDiscussion',{...host,discussionId:discussion.discussion.id});await call('startVote',host);
for(const seat of players)await call('vote',{...seat,target:'SKIP'});
assert.equal((await call('resolveVote',host)).phase,'night');
await call('act',{...detective,target:citizen.id});await call('act',{...tracker,target:boss.id});
await call('offerRecruitment',{...boss,target:citizen.id});
const offer=await call('state',citizen);assert.equal(offer.me.recruitmentOffer.response,'pending');
const privateView=await call('state',tracker);assert.equal(privateView.me.recruitmentOffer,undefined);
await call('answerRecruitment',{...citizen,target:'ACCEPT'});
await new Promise(resolve=>setTimeout(resolve,31000));
assert.equal((await call('resolveNight',host)).phase,'day');
const converted=await call('state',citizen),followed=await call('state',tracker),investigation=await call('state',detective);
assert.equal(converted.me.role,'mafia');assert.equal(followed.me.trackerResults.at(-1).attacked,false);assert.equal(investigation.me.investigationResults.at(-1).result,'مافيا');
console.log('PASS hosted preview: private swap, replies, recruitment, investigator and tracker');

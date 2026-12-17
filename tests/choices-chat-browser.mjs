import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const errors=[];
try{
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(4000);
await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin!=='https://mafia.test')return route.abort();
 try{
 const path=u.pathname==='/'?'/game.html':u.pathname;
 const type={html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json'}[path.split('.').pop()];
 await route.fulfill({body:await readFile(new URL('../dist'+path,import.meta.url)),contentType:type||'application/octet-stream'});
 }catch{await route.abort();}
});
await page.goto('https://mafia.test/?room=4789');
await page.evaluate(()=>{
 window.make=(phase,role='detective',n=8)=>{
 const names=['عبدالله','نورة','عمر','فاطمة','يوسف','مريم','خالد','سارة','عبدالعزيز العتيبي','بدر','سلمان','جود','أحمد','سعود','علي','حمد','فهد','حنين','محمود','عبدالرحمن العبدالله'];
 playerId='p0';playerToken='local';
 const players=names.slice(0,n).map((name,i)=>({name,id:'p'+i,alive:true,connected:true}));
 game={phase,code:'4789',matchId:'match',round:2,players,enabledRoles:{allow_no_vote:true,mafia_kill_enabled:true},phaseClock:{startedAt:Date.now(),seconds:60},me:{...players[0],role,alive:true,acknowledged:phase!=='reveal',questionLimit:1,questionsUsed:0,doctorAvailable:true},voteCount:3,discussion:{status:'off',complete:true},lastDeaths:[],roleReadyCount:4,accusedPlayer:'p3'};
 if(role==='mafia')game.me.mafiaTeam=[players[0],players[2]];

 renderPlayer();
 };
});



for(const light of [false,true])for(const [role,phase,choice] of [['citizen','vote','vote'],['mafia','night','kill'],['doctor','night','protect']]){
 await page.evaluate(([light,role,phase])=>{
  document.body.classList.toggle('light',light);make(phase,role,6);dismissMafiaTeamIntro();
 },[light,role,phase]);
 await page.waitForTimeout(320);
 const card=page.locator('[data-choice="'+choice+'"]');
 await card.waitFor();
 assert.ok(await card.locator('button[data-target]:visible').count());
 assert.ok(await card.evaluate(e=>getComputedStyle(e).getPropertyValue('--mark').includes('svg')));
 if(process.env.CHOICES_OUT)await page.screenshot({path:process.env.CHOICES_OUT+'-'+choice+'-'+(light?'light':'dark')+'.png'});
}
const chat=page.locator('.seat-chat-shortcut');
for(const [role,phase] of [['citizen','day'],['doctor','night'],['mafia','vote'],['mafia_boss','trial']]){
 await page.evaluate(([role,phase])=>make(phase,role),[role,phase]);
 assert.equal(await chat.count(),0);
}
for(const phase of ['day','night']){
 await page.evaluate(async phase=>{
  document.body.classList.remove('light');
  make(phase,'mafia',6);dismissMafiaTeamIntro();
  window.noticeMsg=(window.noticeMsg||0)+1;
  api=async()=>({messages:[{id:noticeMsg,author_id:'p2',author_name:'عمر',content:'رسالة الاختبار',created_at:new Date().toISOString()}]});
  game.me.recruitment={outcome:'joined',targetName:'سالم'};renderPlayer();
  chatNoticeAt=0;await pollChatNotification();
 },phase);
 await page.locator('.seat-chat-shortcut.new-message').waitFor();
 assert.ok(!await page.locator('#app').innerText().then(s=>s.includes('رسالة الاختبار')));
 assert.equal(await page.locator('.seat-private.new-result').count(),1);
 if(process.env.CHOICES_OUT)await page.screenshot({path:process.env.CHOICES_OUT+'-chat-'+phase+'.png'});
 await chat.click();
 await page.locator('.chat-list').waitFor();
 assert.ok((await page.locator('.chat-list').innerText()).includes('رسالة الاختبار'));
 assert.equal(await page.locator('.seat-chat-shortcut.new-message').count(),0);
 assert.equal(await page.locator('.seat-private.new-result').count(),1);
 await page.click('.close-sheet');
 await page.evaluate(async()=>{chatNoticeAt=0;await pollChatNotification()});
 assert.equal(await page.locator('.seat-chat-shortcut.new-message').count(),0);
}
await page.evaluate(()=>{make('day','mafia');delete game.me.mafiaTeam;game.me.recruited=true;renderPlayer()});
assert.equal(await chat.count(),0);
for(const [index,role] of ['mafia','mafia_boss','mafia'].entries()){
 const recruit=index===0;
 await page.evaluate(({index,role,recruit})=>{
  make('day',role);
  game.matchId='joined-'+index;
  game.me.mafiaTeam=game.players.slice(0,3);
  game.me.recruited=recruit;
  game.me.recruitment={outcome:'joined',targetName:game.players[recruit?0:2].name};
  game.me.recruitmentResult=recruit?{joined:true}:undefined;
  renderPlayer();
 },{index,role,recruit});
 const inbox=page.locator('.seat-private.new-result');
 assert.ok(await inbox.isVisible());
 assert.ok(await chat.isVisible());
 assert.doesNotMatch(await page.innerText('#app'),/انضممت للمافيا|انضمّ عمر|فريقك/);
 await inbox.tap();
 const sheet=await page.innerText('.private-day');
 if(recruit){
  assert.match(sheet,/انضممت للمافيا/);
  assert.match(sheet,/نورة/);
  assert.match(sheet,/عمر/);
  assert.doesNotMatch(sheet,/فاطمة/);
 }else assert.match(sheet,/انضمّ عمر لفريقكم/);
 await page.tap('.hide-private');
 await page.evaluate(()=>renderPlayer());
 assert.equal(await inbox.count(),0);
 await chat.tap();
 await page.locator('#chatText').waitFor();
 await page.click('.close-sheet');
}
await page.evaluate(()=>{
 make('night','citizen');
 game.matchId='previous-vote';
 game.voteSummary={phase:'vote',round:1,counts:[]};
 renderPlayer();
 game.phase='day';
 renderPlayer();
});
await page.waitForTimeout(600);
assert.equal(await page.locator('.game-sheet').count(),0);
await page.getByRole('button',{name:'نتائج التصويت',exact:true}).tap();
assert.match(await page.innerText('.game-sheet'),/الجولة 1/);
await page.click('.close-sheet');
await page.evaluate(()=>{game.phase='night';game.round=3;game.voteSummary.round=2;renderPlayer()});
await page.locator('.game-sheet').waitFor();
assert.match(await page.innerText('.game-sheet'),/الجولة 2/);
assert.deepEqual(errors,[]);
console.log('PASS choice styles, day and night chat, independent unread state and role gating');
}finally{await browser.close()}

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


const checks=[];
async function check(view){
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
 const issues=await page.evaluate(()=>{
 const app=document.querySelector('#app'),root=document.documentElement,issues=[];
 const bar=document.querySelector('.seat-nav');
 if(app.scrollHeight-app.clientHeight>1||root.scrollHeight-innerHeight>1||root.scrollWidth>innerWidth||bar?.getBoundingClientRect().bottom>innerHeight+1)issues.push([app.scrollHeight-app.clientHeight,root.scrollHeight-innerHeight,root.scrollWidth-innerWidth]);
 const clock=document.querySelector('.discussion-clock');
 if(clock?.offsetWidth){
 const head=document.querySelector('#phaseTimer');
 if(head.offsetWidth||clock.scrollWidth>clock.clientWidth+1||clock.offsetWidth!==clock.offsetHeight)issues.push('timer');
 if(clock.textContent!==head.textContent)issues.push('mismatch');
 }
 return issues;
 });
 checks.push({view,issues});
 if(issues.length)console.log(view,issues);
}
for(const [width,height] of [[320,568],[390,844],[430,932],[844,390]]){
 await page.setViewportSize({width,height});
 for(let light of [false,true]){
 const name=width+'-'+(light?'light':'dark')+'-';
 for(const role of ['citizen','lawyer','jailer','detective','mafia_boss']){
  await page.evaluate(([role,light])=>{
    document.body.classList.toggle('light',light);
    actionFeedback=null;window.make('day',role,20);
    game.me.discussionRepliesLeft=2;
    game.me.investigationResults=[{name:'عبدالعزيز العتيبي',round:2,result:'مافيا'}];
    game.players[1].alive=false;game.eliminations=[{id:'p1',name:'نورة',reason:'mafia_kill',round:2}];
    game.lastEvent='mafia_kill';game.lastDeaths=['p1'];
    if(role==='mafia_boss')game.me.mafiaTeam=[game.players[0],game.players[2]];
    game.discussion={id:'turns',mode:'turns',seconds:30,cursor:0,order:['p19','p0','p2','p3'],turnStartedAt:Date.now()-22000};
    game.enabledRoles.discussion_mode='turns';renderPlayer();closeEliminationEffect();
  },[role,light]);
  await check(name+role);
  assert.ok(await page.locator('.discussion-clock.urgent').isVisible());
  if(role==='citizen'){
   await page.click('.turns-button');
   assert.ok(await page.locator('.turn-roster').isVisible());
   await page.click('.close-sheet');
   await page.evaluate(()=>{game.discussion.turnStartedAt=Date.now()-31000;updatePhaseTimer()});
   assert.match(await page.innerText('.discussion-panel h2'),/دورك/);
   assert.equal(await page.locator('[onclick*="requestDiscussionReply"]').count(),0);
   assert.ok(await page.locator('[onclick*="passDiscussion"]').isVisible());
   await check(name+'mine');
   await page.evaluate(()=>{game.discussion.turnStartedAt=Date.now()-5000;game.discussion.turnKinds=['normal','reply'];updatePhaseTimer()});
   await check(name+'queued');
   await page.evaluate(()=>{const start=Date.now();game.discussion={id:'group',mode:'group',turnStartedAt:start,seconds:3600,endsAt:start+3600000,cursor:0,order:[]};renderPlayer()});
   await check(name+'group');
   assert.equal(await page.locator('.turns-button').count(),0);
   await page.evaluate(()=>{game.discussion.pausedAt=game.discussion.turnStartedAt+22000;updatePhaseTimer()});
   await check(name+'paused');
  }
  if(role==='detective'){
    assert.equal(await page.locator('.investigation-results').isVisible(),false);
    await page.locator('.seat-switch button').last().click();
    assert.ok(await page.locator('.investigation-verdict').isVisible());
    await check(name+'result');
    await page.locator('.seat-switch button').first().click();
  }
  if(role==='lawyer'||role==='jailer'){
    await page.locator('.seat-switch button').last().click();
    await check(name+role+'-targets');
    await page.evaluate(()=>{game.discussion.turnStartedAt=Date.now()-31000;updatePhaseTimer()});
    assert.ok(await page.locator('.seat-grid').isVisible());
    await page.locator('.seat-switch button').first().click();
    assert.ok(await page.locator('.discussion-clock').isVisible());
  }
 }
 for(const role of ['witch','mafia_boss','detective','doctor','citizen']){
 await page.evaluate(role=>{
   window.make(role==='citizen'?'vote':'night',role,20);
   if(role==='mafia_boss'){game.me.mafiaTeam=[game.players[0],game.players[2]];game.me.recruitment={canOffer:true}}
   if(role==='witch')game.me.charges={life:1,poison:1};
   renderPlayer();dismissMafiaTeamIntro();
 },role);
 if(role==='witch')await page.locator('.seat-switch button').last().click();
 const seen=new Set();
 for(let i=0;i<20;i++){
   await check(name+'grid-'+role+i);
   const shown=await page.locator('.seat-targets .pick[data-seat]:visible').evaluateAll(list=>list.map(b=>b.dataset.seat));
   shown.forEach(seat=>seen.add(seat));
   const next=page.locator('.seat-pager:visible button:last-child');
   if(!await next.count()||await next.isDisabled())break;
   await next.click();
 }
 assert.equal(seen.size,role==='doctor'?20:role==='mafia_boss'?18:19);
 }
 }
}
console.log(checks.length,'views',checks.filter(x=>x.issues.length).length,'overflow');
assert.deepEqual(errors,[]);
assert.ok(checks.every(x=>!x.issues.length));
}finally{await browser.close()}

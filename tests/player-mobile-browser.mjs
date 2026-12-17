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

await page.evaluate(()=>{window.api=async payload=>({...game,me:{...game.me,voteTarget:payload.target,voted:true}})});
for(const [width,height] of [[390,844],[320,568],[430,932],[844,390]]){
 await page.setViewportSize({width,height});
 await page.evaluate(()=>{actionFeedback=null; disclosedCard=''; window.make('reveal','detective')});
 assert.equal(await page.locator('.personal-role-card').count(),0);
 await page.locator('[onclick="discloseCard()"]').tap();
 assert.ok(await page.locator('.personal-role-card').isVisible());
 await page.evaluate(()=>window.make('vote','citizen',20));
 await page.locator('.seat-roster-button').tap();
 assert.equal(await page.locator('.seat-roster>div').count(),20);
 await page.locator('.close-sheet').tap();
 assert.equal(await page.locator('.game-sheet').count(),0);
 assert.equal(await page.locator('[data-chat-button]').count(),0);
 const pick=key=>page.locator('.pick[data-target="'+key+'"]');
 assert.equal(await pick('p19').getAttribute('data-seat'),'20');
 await page.evaluate(()=>{game.players[1].alive=false;renderPlayer()});
 assert.equal(await pick('p19').getAttribute('data-seat'),'20');
 assert.equal(await pick('p1').count(),0);
 let next=page.locator('.seat-pager:visible button:last-child');
 while(!await pick('p19').isVisible()){
  assert.ok(await next.isEnabled());
  await next.click();
 }
 await pick('p19').tap();
 await page.waitForSelector('.pick[data-target="p19"][aria-pressed=true]');
 await page.waitForSelector('.seat-ballot #actionFeedback.success');
 for(const sel of ['.phase-bar','#actionFeedback','.seat-ballot .skip']){
  const bounds=await page.locator(sel).boundingBox();
  assert.ok(bounds.y>=0&&bounds.y+bounds.height<=height,sel+' visible after voting for seat 20');
 }
 await pick('SKIP').tap();
 assert.equal(await pick('SKIP').getAttribute('aria-pressed'),'true');
 assert.equal(await pick('p19').getAttribute('aria-pressed'),'false');
 assert.equal(await page.locator('.pick[aria-pressed=true]').count(),1);
 const small=await page.locator('#app .player-tools button,#app .pick').evaluateAll(buttons=>buttons.filter(b=>b.getClientRects().length&&(b.offsetHeight<44||b.offsetWidth<44)).map(b=>b.innerText));
 assert.deepEqual(small,[]);
 await page.evaluate(()=>{actionFeedback=null; window.make('vote','detective')});
 await pick('p1').tap();
 assert.equal(await page.locator('.seat-ballot #actionFeedback').count(),1);
 await page.evaluate(()=>{window.okApi=api;window.api=async payload=>{if(payload.action==='state')return game;throw Error('offline')}});
 await pick('p2').tap();
 await page.waitForSelector('.action-feedback.recovered');
 assert.equal(await pick('p2').getAttribute('aria-pressed'),'false');
 assert.equal(await pick('p1').getAttribute('aria-pressed'),'true');
 await page.evaluate(()=>{window.api=window.okApi;actionFeedback=null;renderPlayer()});
 assert.equal(await pick('p1').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.personal-role-card').count(),0);
 await page.click('.seat-private');
 await page.click('[onclick="viewSeatCard()"]');
 assert.equal(await page.locator('.personal-role-card').count(),1);
 await page.click('.close-sheet');
 await page.evaluate(()=>{window.make('night','mafia');game.me.isHost=true;renderPlayer()});
 await page.locator('#mafiaTeamIntro button').click({timeout:1000}).catch(async e=>{if(await page.locator('#mafiaTeamIntro').count())throw e});
 await page.click('[onclick="viewSeatTeam()"]');
 assert.ok(await page.locator('.game-sheet [onclick="openChat()"]').isVisible());
 await page.click('.close-sheet');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS',width,'mobile roster, long list, vote recovery, role privacy and team tools');
}
await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>{window.make('day','citizen');game.players[0].alive=game.me.alive=false;
game.eliminations=[{id:'p0',reason:'vote_eliminated',name:'عبدالله',round:2}];game.lastEvent='vote_eliminated';renderPlayer();closeEliminationEffect()});
await page.locator('[data-pick="village"]').click();
await page.evaluate(()=>{game.eliminations=[];game.lastEvent='';game.phase='night';game.round++;renderPlayer()});
assert.equal(await page.locator('.watch-pass.elimination-vote').count(),1);
assert.equal(await page.locator('[data-pick="village"]').getAttribute('aria-pressed'),'true');
assert.equal(await page.locator('.watch-timeline li').count(),1);
await page.evaluate(()=>{game.matchId='second';game.lastEvent='';renderPlayer()});
assert.equal(await page.locator('.watch-pass.elimination-vote,[data-pick][aria-pressed=true],.watch-timeline').count(),0);
assert.deepEqual(errors,[]);
}finally{await browser.close()}

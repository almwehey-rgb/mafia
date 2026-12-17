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


const phases=['day','vote','nomination','trial','verdict','night'];
for(const [width,height] of [[320,568],[390,844],[844,390],[1280,720]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true]){
 await page.evaluate(light=>document.body.classList.toggle('light',light),light);
 for(const role of ['detective','tracker','revealer','lawyer','jailer','citizen']){
  await page.evaluate(({role})=>{
   closeSheet();make('day',role,20);
   game.me.investigationResults=[{round:1,name:'الأول',result:'بريء'},{round:2,name:'الثاني',result:'مافيا'}];
   game.me.trackerResults=[{round:2,name:'الثاني',attacked:false}];
   if(role==='revealer')game.me.mafiaCountResult={round:2,count:2};
   renderPlayer();
  },{role});
  for(const phase of phases){
   const issue=await page.evaluate(phase=>{
    game.phase=phase;
    if(phase==='night'){
      game.round=3;
      game.me.investigationResults.push({round:3,name:'مخفي',result:'مافيا'});
      game.me.trackerResults.push({round:3,name:'مخفي',attacked:true});
    }
    renderPlayer();
    if(document.querySelector('.private-day,.investigation-verdict,#revealerResult'))return 'private data outside dialog';
    const btn=document.querySelector('.seat-private');
    if(!btn||!btn.offsetWidth||btn.getBoundingClientRect().bottom>innerHeight+1)return 'missing private button';
    btn.click();
    const box=document.querySelector('.private-day');
    if(!box||box.innerText.includes('مخفي'))return 'dialog missing or premature result';
    const role=game.me.role;
    if(role==='detective'||role==='tracker'){
      if(box.querySelector('.investigated-name')?.textContent!=='الثاني')return 'record missing';
      if(box.querySelector('.investigation-verdict')?.innerText!==(role==='detective'?'مافيا':'لم ينفّذ هجومًا'))return 'wrong verdict';
    }else if(box.querySelector('.investigation-verdict'))return 'wrong role';
    if(role==='revealer'&&!box.innerText.includes('المافيا الأحياء'))return 'count missing';
    if(phase!=='day'&&box.querySelector('.pick'))return 'stale action';
    return null;
   },phase);
   assert.equal(issue,null,[width,light,role,phase,issue].join(' '));
  }
 }
 }
}
await page.evaluate(()=>{
 closeSheet();make('vote','detective',20);
 game.round=9;game.me.investigationResults=Array.from({length:8},(_,i)=>({round:i+1,name:'اسم '+i,result:'بريء'}));
 renderPlayer();openSeatPrivate();
});
assert.match(await page.innerText('.private-result'),/لا توجد نتيجة/);
assert.equal(await page.locator('.private-result + .seat-pager').count(),1);
await page.click('.private-result + .seat-pager button:last-child');
await page.evaluate(()=>renderPlayer());
assert.ok(await page.locator('.private-result + .seat-pager button:first-child').isEnabled());
await page.evaluate(()=>{game.me.role='citizen';renderPlayer()});
assert.equal(await page.locator('.private-result').count(),0);
await page.evaluate(()=>{
 make('night','mafia_boss',20);
 game.me.mafiaTeam=game.players.slice(0,2);
 game.me.recruitment={canOffer:true};
 renderPlayer();dismissMafiaTeamIntro();openRecruitmentTargets();
});
assert.equal(await page.locator('.game-sheet .pick').count(),18);
assert.equal(await page.locator('.game-sheet [data-target="p0"],.game-sheet [data-target="p1"]').count(),0);
assert.deepEqual(errors,[]);
console.log('PASS 288 phase/role/theme/viewport checks, history paging, night embargo and role change');
}finally{await browser.close()}

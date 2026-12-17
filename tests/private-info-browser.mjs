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


const issues=[];
for(const [width,height] of [[320,568],[390,844],[844,390],[768,1024],[1280,720]]){
 await page.setViewportSize({width,height});
 const batch=await page.evaluate(async()=>{
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const issues=[];
  window.scrollTo(0,0);
  for(const light of [false,true]){
   document.body.classList.toggle('light',light);
   let shared;
   for(const role of Object.keys(roleNames)){
    closeSheet();make('reveal',role,20);
    discloseCard();selectRoleView(document.querySelector('.personal-role-card'),true);
    function check(sel){
     const el=document.querySelector(sel);
     if(!el)return issues.push([innerWidth,role,sel,'absent']);
     const rect=el.getBoundingClientRect();
     if(el.scrollHeight>el.clientHeight+2||el.scrollWidth>el.clientWidth+2||rect.bottom>innerHeight+1||rect.top< -1)
       issues.push([innerWidth,role,sel,el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth,Math.round(rect.bottom)]);
    }
    if(role==='mafia'){
     if(document.querySelector('.role-allies'))throw Error('team before night');
    }
    check('.role-brief');check('.role-acknowledge button');
    if(role==='switcher'){
     openSwapTargets();check('.sheet-card');closeSheet();
    }
    make('day',role,20);
    if(role==='mafia_boss')game.me.mafiaTeam=[game.players[0],game.players[1]];
    game.me.investigationResults=[{name:'سالم',result:'مافيا',round:2}];
    game.me.trackerResults=[{name:'محمد',attacked:false,round:2}];
    game.discussion={id:'turns',mode:'turns',seconds:30,cursor:0,order:['p19','p0','p2','p3'],turnStartedAt:Date.now()-9000};
    game.enabledRoles.discussion_mode='turns';
    renderPlayer();
    const app=document.getElementById('app');
    if(app.querySelector('.role-reference,.personal-role-card,.private-day,.investigation-verdict,#leaderElectionCard,.mafia-team-reference,.seat-unread'))throw Error('secret exposed '+role);
    const publicView=app.innerText.replace(/وصلتك نتيجة · عرض/g,'معلوماتي الخاصة').replace(/\d+/g,'');
    if(shared&&shared!==publicView)throw Error(role+' '+publicView+' vs '+shared);
    shared=publicView;
    const button=app.querySelector('.seat-private');
    const clock=app.querySelector('.discussion-clock');
    if(clock.offsetWidth!==clock.offsetHeight)throw Error('clock '+innerWidth+' '+clock.offsetWidth+' '+clock.offsetHeight);
    if(!button||button.getBoundingClientRect().top<app.querySelector('.discussion-clock').getBoundingClientRect().bottom-1)throw Error('placement '+role+' '+innerWidth);
    button.click();check('.sheet-card');
    if(role==='detective'&&document.querySelector('.investigation-verdict')?.innerText!=='مافيا')throw Error('bad result');
    if(role==='jailer'&&document.querySelector('[data-target="p0"]'))throw Error('self jail');
    if(role==='lawyer'&&!document.querySelector('[data-target="p0"]'))throw Error('self protect');
    if(role==='switcher'||role==='mafia_boss'){
     viewSeatCard();selectRoleView(document.querySelector('.personal-role-card'),true);check('.sheet-card');check('.seat-card-view .role-brief');
    }
    game.round++;renderPlayer();
    if(document.querySelector('.game-sheet'))throw Error('stale sheet');
   }
  }
  return issues;
 });
 issues.push(...batch);
}

await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>{
 make('day','detective',20);
 game.me.investigationResults=[{name:'x',round:1,result:'مافيا'},{name:'x',round:2,result:null}];
 openSeatPrivate();
});
assert.equal(await page.innerText('.investigation-verdict'),'مافيا');
assert.match(await page.innerText('.private-result'),/لا توجد نتيجة للجولة 2/);
await page.evaluate(()=>{game.me.investigationResults=[{name:'سالم',round:2,result:'بريء'}];renderPlayer()});
assert.equal(await page.innerText('.investigation-verdict'),'بريء');
await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
assert.equal(await page.locator('.game-sheet').count(),0);
if(await page.locator('#deviceCover[open]').count())await page.click('#deviceCover button');
for(const role of ['lawyer','jailer']){
 await page.evaluate(role=>{
   make('day',role,20);
   window.sent=[];
   api=async data=>{sent.push(data);return {...game,me:{...game.me,acted:true,jailerSelected:data.target}}};
   openSeatPrivate();
 },role);
 await page.evaluate(()=>{
   const next=document.querySelector('.seat-pager button:last-child');
   while(!next.disabled)next.click();
   const button=document.querySelector('[data-target="p19"]');
   button.click();button.click();
 });
 assert.deepEqual(await page.evaluate(()=>sent.map(x=>[x.action,x.target])),[[role==='lawyer'?'lawyerProtect':'jail','p19']]);
 await page.click('.close-sheet');
 assert.equal(await page.locator('#actionFeedback,.private-day').count(),0);
}
await page.evaluate(()=>{
 make('reveal','switcher',20);
 discloseCard();
 openSwapTargets();
 window.sent=[];
 api=async data=>{sent.push(data);return {...game,me:{...game.me,role:'mafia_boss',roleSwapNotice:{round:game.round,success:true}}}};
 const button=document.querySelector('.private-day [data-target="p1"]');
 button.click();button.click();
});
assert.deepEqual(await page.evaluate(()=>sent.map(x=>[x.action,x.target])),[['act','p1']]);
assert.equal(await page.locator('.game-sheet,#actionFeedback,.personal-role-card,.role-allies').count(),0);
assert.ok(await page.locator('.seat-secret').isVisible());
await page.click('[onclick="discloseCard()"]');
assert.ok(await page.locator('.personal-role-card img[src*="mafia_boss"]').count());
console.log('Layout issues',issues.length,JSON.stringify(issues.slice(0,22)));
assert.deepEqual(errors,[]);
assert.equal(issues.length,0);
console.log('PASS private info, 19 roles, 5 viewports, both themes');
}finally{await browser.close()}

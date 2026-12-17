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

for(const [width,height] of [[440,795],[320,568],[390,844],[844,390],[768,1024],[1280,800]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true]){
 for(const phase of ['day','vote','night','trial','verdict','paused','nomination']){
 const name=[width,light,phase];
 await page.evaluate(([phase,light])=>{
   document.body.classList.toggle('light',light);
   make(phase,'citizen',20);
   game.round=10;
   game.players[4].connected=false;
   if(phase==='day'){
    game.discussion={id:'speak',mode:'turns',seconds:30,cursor:0,order:['p2','p3','p4','p5'],turnStartedAt:Date.now()-10000};
    game.enabledRoles.discussion_mode='turns';
   }
   renderPlayer();
 },[phase,light]);
 const badge=page.locator('.phase-bar .alive-counter');
 assert.equal(await badge.locator('bdi').textContent(),'20/20');
 await page.evaluate(()=>{game.players[2].alive=false;game.players[5].alive=false;renderPlayer()});
 assert.equal(await badge.locator('bdi').textContent(),'18/20');
 assert.ok(await badge.isVisible());
 const wrapped=await page.evaluate(()=>{
  const b=document.querySelector('.phase-bar');
  const rects=[...b.children].filter(e=>e.offsetWidth).map(e=>[e.className,Math.round(e.getBoundingClientRect().top+e.offsetHeight/2)]);
  return rects.some(x=>Math.abs(x[1]-rects[0][1])>6)?rects:null;
 });
 assert.equal(wrapped,null,JSON.stringify([name,wrapped]));
 if(phase==='day'||phase==='vote'){
  await check(name);
  if(process.env.COUNT_OUT&&width===440)await page.screenshot({path:process.env.COUNT_OUT+phase+light+'.png'});
  await badge.click();
  assert.match(await page.innerText('.seat-roster p'),/18 \/ 20/);
  await page.click('.close-sheet');
 }
 }
 for(const viewer of ['spectator','out','host']){
  await page.evaluate(viewer=>{
    make('day','citizen',9);
    game.players[0].alive=false;
    if(viewer==='out'){game.me.alive=false;renderPlayer()}
    else{delete game.me;if(viewer==='host')renderHost();else renderSpectator()}
  },viewer);
  const counter=page.locator('.phase-bar .alive-counter');
  assert.equal(await counter.locator('bdi').textContent(),'8/9');
  await counter.click();
  assert.match(await page.innerText('.seat-roster p'),/8 \/ 9/);
  await page.click('.close-sheet');
 }
 }
}
assert.deepEqual(errors,[]);
assert.ok(checks.every(c=>!c.issues.length));
console.log('PASS counts, roster, roles, stages, two themes');
}finally{await browser.close()}

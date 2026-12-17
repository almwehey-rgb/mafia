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
for(const [width,height] of [[440,795],[390,844],[320,568],[375,667],[844,390],[430,932]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true])for(const count of [5,20]){
 const id=width+'-'+count+'-'+(light?'light':'dark');
 await page.evaluate(([light,count])=>{
  document.body.classList.toggle('light',light);
  make('day','mafia',count);
  game.enabledRoles.discussion_mode='turns';
  const now=Date.now(),order=game.players.slice(1).map(p=>p.id).concat(playerId);
  game.discussion={id:'draw',mode:'turns',cursor:0,turnStartedAt:now+6000,seconds:30,order,
    roulette:{candidates:game.players.map(p=>p.id),at:now,winner:order[0],duration:6000}};
  renderPlayer();
 },[light,count]);
 assert.equal(await page.locator('.fair-draw-sector').count(),count);
 assert.equal(await page.locator('.turn-preview,.discussion-speaker').count(),0);
 await check(id+' draw');
 if(process.env.DRAW_OUT&&width===440)await page.screenshot({path:process.env.DRAW_OUT+id+'-draw.png'});
 await page.evaluate(()=>{
  game.discussion.roulette.at=Date.now()-10000;
  game.discussion.turnStartedAt=Date.now()-4000;
  game.discussion.botLines=[{name:'سالم',text:'أتفق'}];
  updatePhaseTimer();
 });
 await check(id+' preview');
 assert.equal(await page.locator('.fair-draw-disc').count(),0);
 assert.match(await page.innerText('.discussion-speaker'),/نورة/);
 if(width===440||width===390){
  assert.ok(await page.locator('.turn-preview').isVisible());
  assert.match(await page.innerText('.turn-slot[aria-current]'),/نورة/);
  if(process.env.DRAW_OUT&&width===440)await page.screenshot({path:process.env.DRAW_OUT+id+'-order.png'});
  await page.click('.turn-preview');
  assert.ok(await page.locator('.turn-roster').isVisible());
  await page.click('.close-sheet');
 }
 await page.evaluate(()=>{game.discussion.turnStartedAt=Date.now()-32000;updatePhaseTimer()});
 assert.match(await page.locator('.turn-slot[aria-current]').textContent(),/عمر/);
 await check(id+' second');
 }
}
assert.deepEqual(checks.filter(c=>c.issues.length),[]);
assert.deepEqual(errors,[]);
console.log('PASS',checks.length,'draw and speaker layouts, 5 and 20 seats, both themes');
}finally{await browser.close()}

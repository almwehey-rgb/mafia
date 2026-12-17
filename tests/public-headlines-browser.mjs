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

for(const [width,height] of [[440,795],[390,844],[320,568],[844,390],[1280,800]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true]){
 await page.evaluate(light=>{
  document.body.classList.toggle('light',light);
  window.scene=(kind,viewer='player')=>{
    make('day','citizen',9);
    game.enabledRoles.discussion_mode='turns';
    game.discussion={id:'talk',mode:'turns',seconds:30,cursor:0,order:['p2','p3','p4','p5','p6'],turnStartedAt:Date.now()-11000};
    game.lastEvent=kind;
    const reasons=kind.split(',').filter(x=>!x.endsWith('saved'));
    game.eliminations=reasons.map((reason,index)=>({reason,id:'p'+(index+1),name:game.players[index+1].name,round:2,at:Date.now()}));
    game.lastDeaths=game.eliminations.map(x=>x.id);
    for(const p of game.players)if(game.lastDeaths.includes(p.id))p.alive=false;
    if(kind==='vote_eliminated'){
      game.round=3;game.phase='night';game.eliminations[0].at=Date.now()-35000;
    }
    if(viewer==='watch')game.me.alive=game.players[0].alive=false;
    if(viewer==='spectator')delete game.me;
    if(viewer==='host')renderHost();
    else if(viewer==='spectator')renderSpectator();
    else renderPlayer();
    closeEliminationEffect();
  };
 },light);
 const banner=page.locator('#app #eliminationNotice');
 for(const kind of ['doctor_saved','mafia_kill','vote_eliminated','doctor_saved,serial_kill,vigilante_kill']){
  await page.evaluate(kind=>scene(kind),kind);
  await check([width,light,kind]);
  assert.ok(await banner.isVisible(),kind+' '+width);
  assert.equal(await banner.locator('article').count(),kind.split(',').length);
  assert.equal(await page.locator('.announcement-saved').count(),0);
  if(kind.includes('doctor_saved'))assert.match(await banner.innerText(),/أنقذ الطبيب لاعبًا/);
  if(kind==='doctor_saved')assert.doesNotMatch(await banner.innerText(),/نورة|عبدالله|مافيا/);
  if(kind==='mafia_kill'||kind==='vote_eliminated'){
   assert.match(await banner.innerText(),/نورة/);
   assert.match(await banner.innerText(),kind==='mafia_kill'?/اغتيال المافيا/:/الاستبعاد بالتصويت/);
  }
  if(width===440&&process.env.HEADLINE_OUT)await page.screenshot({path:process.env.HEADLINE_OUT+kind.split(',').length+'-'+kind.split(',')[0]+'-'+light+'.png'});
  if(kind.includes(',')&&width===440){
   await page.locator('#eliminationNotice+.seat-pager button').last().click();
   assert.match(await banner.innerText(),/طلقة القناص/);
  }
 }
 for(const viewer of ['watch','host','spectator']){
   await page.evaluate(viewer=>scene('doctor_saved,mafia_kill',viewer),viewer);
   assert.match(await banner.innerText(),/أنقذ الطبيب لاعبًا/);
   assert.match(await banner.innerText(),/اغتيال المافيا/);
   assert.match(await banner.innerText(),/نورة/);
 }
 await page.evaluate(()=>{scene('mafia_kill');game.eliminations[0].reason='eliminated';game.lastEvent='';renderPlayer()});
 assert.doesNotMatch(await banner.innerText(),/مافيا|اغتيال/);
 await page.evaluate(()=>{make('day','citizen',5);renderPlayer()});
 assert.equal(await banner.count(),0);
 }
}
console.log('issues',checks.filter(c=>c.issues.length));
assert.deepEqual(errors,[]);
assert.ok(checks.every(c=>!c.issues.length));
console.log('PASS public saves, exits, multiple events, neutral cause, no stale events, both themes');
}finally{await browser.close()}

import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});

const base=Date.UTC(2026,11,17,15),errors=[];
try{
 const clients=await Promise.all([0,120000].map(async(skew,i)=>{
  const p=await browser.newPage({viewport:i?{width:390,height:843}:{width:1280,height:720},serviceWorkers:'block'});
  p.on('pageerror',error=>errors.push(error.message));
  await p.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!=='https://mafia.test')return route.abort();
   try{await route.fulfill({body:await readFile(new URL('../dist'+u.pathname,import.meta.url)),contentType:({html:'text/html',css:'text/css',js:'text/javascript',webp:'image/webp'})[u.pathname.split('.').pop()]||'application/octet-stream'})}
   catch{await route.abort()}
  });
  await p.clock.install({time:base+skew-5000});
  await p.clock.pauseAt(base+skew);
  await p.goto('https://mafia.test/game.html');
  // The phone opened its page 630ms later. Its local clock is two minutes fast.
  await p.clock.runFor(i?370:1000);
  await p.evaluate(({base,skew,i})=>{
   const now=Date.now();
   sampleServerTime(base+1000,now,now);
   phaseDuration=i?90:30;
   const players=Array.from({length:5},(_,n)=>({name:'لاعب '+n,id:'p'+n,alive:true,connected:true}));
   if(i){playerId='p0';playerToken='local'}else hostToken='local';
   window.displayTestClock=(phase,paused=false)=>{
     const start=base+1000;
     game={code:'1234',matchId:'clock',round:2,phase:paused?'paused':phase,players,
       enabledRoles:{paused_phase:paused?phase:null,mafia_kill_enabled:true,discussion_mode:'group'},
       phaseClock:{startedAt:start,seconds:30,pausedAt:paused?start+7200:null},voteCount:1,lastDeaths:[],
       discussion:phase==='day'?{id:'day',mode:'group',endsAt:start+30000,turnStartedAt:start,cursor:0,order:[],seconds:30,pausedAt:paused?start+7200:null}:{status:'off',complete:true}};
     if(i)game.me={...players[0],role:'citizen',acknowledged:true,questionLimit:1,questionsUsed:0};
     i?renderPlayer():renderHost();
   };
   window.displayTestClock('vote');
  },{base,skew,i});
  return p;
 }));
 const samples=[];
 async function compare(delta,expected){
  await Promise.all(clients.map(p=>p.clock.runFor(delta)));
  const readings=await Promise.all(clients.map(p=>p.locator('#phaseTimer').innerText({timeout:2000})));
  samples.push([expected,...readings]);
 }
 await compare(0,'30');await compare(1100,'29');await compare(1000,'28');
 for(const [phase,paused] of [['night',false],['day',false],['day',true],['vote',true],['vote',false]]){
   await Promise.all(clients.map(p=>p.evaluate(([phase,paused])=>window.displayTestClock(phase,paused),[phase,paused])));
   await compare(1000,paused?(phase==='day'?'0:23':'23'):phase==='day'?'0:26':phase==='night'?'27':'23');
 }
 await compare(23000,'0');
 await Promise.all(clients.map(p=>p.evaluate(()=>{
   displayTestClock('day');
   game.lawyerReady=game.jailerReady=true;
   game.discussion={id:'turns',mode:'turns',seconds:30,cursor:0,order:['p1','p2','p0'],
     turnKinds:['normal','reply','normal'],turnSeconds:[30,15,30],turnStartedAt:Date.now()+discussionClockOffset};
   game.me?renderPlayer():renderHost();
 })));
 for(const [delta,expected,id] of [[0,'0:30','p1'],[20100,'0:10','p1'],[9000,'0:01','p1'],[1000,'0:15','p2'],[15000,'0:30','p0'],[30000,'0:00',null]]){
   await compare(delta,expected);
   for(const p of clients){
     const ring=p.locator('.discussion-clock');
     assert.equal(await p.evaluate(()=>clientDiscussion().speakerId),id);
     if(id){
       assert.equal(await ring.innerText(),expected);
       assert.equal(await ring.evaluate(el=>el.classList.contains('urgent')),['0:10','0:01'].includes(expected));
       assert.ok(await ring.evaluate(el=>getComputedStyle(el).backgroundImage.includes('conic-gradient')));
     }else assert.equal(await ring.count(),0);
   }
   if(id)assert.equal(await clients[1].locator('#phaseTimer').isVisible(),false);
   assert.equal(await clients[0].locator('[data-discussion-vote]').isEnabled(),!id);
 }
 console.log('expected / host / phone',JSON.stringify(samples));
 assert.deepEqual(errors,[]);
 assert.ok(samples.every(([want,h,p])=>want===h&&want===p));
}finally{await browser.close()}

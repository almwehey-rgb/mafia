import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const errors=[];
try{
const page=await browser.newPage({viewport:{width:1280,height:640},deviceScaleFactor:1,hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});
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
await page.addInitScript(()=>{localStorage.setItem('mafia-theme','light')})
await page.goto('https://mafia.test/');
await page.evaluate(()=>{
 window.make=(state='waiting',n=7)=>{
 const names=['عبدالله','راشد','نواف','بدر','فهد','سالم','يوسف','نورة','عمر','فاطمة','يوسف البدران','مريم','خالد','سارة','عبدالعزيز العتيبي','سلمان','أحمد','سعود','علي','عبدالرحمن العبدالله'];
 hostToken='demo';playerId='';setRoomTag('غرفة 9666 / Room 9666');
 const players=names.slice(0,n).map((name,i)=>({name,id:'p'+i,alive:i>0,connected:true}));
 game={phase:'day',code:'9666',round:2,matchId:'demo',players,lawyerReady:true,jailerReady:true,enabledRoles:{speaker_seconds:15,discussion_mode:'turns',action_deadline:false},lastEvent:'mafia_kill',lastDeaths:['p0'],eliminations:[{name:names[0],id:'p0',round:2,reason:'mafia_kill'}],discussion:{mode:'turns',status:state,complete:['off','done'].includes(state),order:players.slice(1).map(x=>x.id),index:1,speakerId:'p2',remainingMs:13000}};
 rememberEvent();renderHost();closeEliminationEffect();
 };
 window.make();
});
for(const [width,height] of [[1480,879],[1280,800],[1024,768],[1180,820],[1440,900],[1024,720]]){
 await page.setViewportSize({width,height});
 for (const light of [false,true])for(const [n,state] of [[8,'active'],[20,'active'],[8,'waiting'],[8,'open'],[20,'long'],[8,'multi'],[8,'done']]){
  await page.evaluate(([light,n,state])=>{
   document.body.classList.toggle('light',light);
   make(['waiting','done'].includes(state)?state:'active',n);if(state==='long')game.players[2].name='عبدالرحمن العبدالله';if(state==='multi')game.eliminations.push({name:'بدر',id:'p1',reason:'mafia_kill',round:2});
   game.players[1].alive=false;
   game.players.forEach(p=>p.isBot=true);
   votePreviewsSeen.add('9666:demo:1:vote');game.voteSummary={phase:'vote',round:1,counts:[]};
   game.discussion.botLines=game.players.slice(2,8).map(p=>({name:p.name,text:'أنا أشك باللاعب اللي غيّر رأيه.'}));
   renderHost();closeEliminationEffect();if(state==='open')document.querySelector('.bot-discussion-feed').open=true;
  },[light,n,state]);
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
  const dimensions=await page.evaluate(()=>{
    const box=s=>document.querySelector(s)?.getBoundingClientRect();
    return [Math.round(box('.morning-content').width), Math.round(innerHeight-box('.host-progress').bottom), Math.round(innerHeight-box('#voteSummaryNotice').bottom),document.documentElement.scrollHeight-innerHeight,document.documentElement.scrollWidth-innerWidth,Math.round(box('.discussion-clock')?.width||0)];
  });
  const [used,bottom,side,down,across,diameter]=dimensions;
  assert.ok(used>=width*.93&&bottom>=0&&bottom<=32&&side>=0&&side<=32&&down<=1&&across<=1,
    JSON.stringify({width,height,n,state,light,dimensions}));
  if(state==='active')assert.ok(diameter>=110);
  if(state==='open')assert.ok(await page.locator('.bot-discussion-lines').isVisible());
 }
}
assert.deepEqual(errors,[]);
console.log('PASS: 84 tablet host layouts with two themes, bot feed, long names, 8 and 20 seats');
}finally{await browser.close()}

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


await page.evaluate(()=>{
 window.sample=(matchId='one')=>{
   make('day','detective',8);
   game.matchId=matchId;
   game.me.investigationResults=[{round:2,result:'مافيا',name:'سالم'}];
   renderPlayer();
 };
 sample();
});
const notification=page.locator('.seat-private.new-result');
assert.equal(await notification.innerText(),'وصلتك نتيجة · عرض');
assert.equal(await page.locator('.investigated-name,.investigation-verdict').count(),0);
if(process.env.NOTICE_OUT)await page.screenshot({path:process.env.NOTICE_OUT+'-closed.png'});
await notification.click();
assert.equal(await page.innerText('.investigation-verdict'),'مافيا');
if(process.env.NOTICE_OUT)await page.screenshot({path:process.env.NOTICE_OUT+'-open.png'});
await page.getByRole('button',{name:'إخفاء',exact:true}).click();
assert.equal(await page.locator('.private-day').count(),0);
await page.evaluate(()=>{seenPrivateNotices.clear();renderPlayer()});
assert.equal(await notification.count(),0);
await page.evaluate(()=>{game.phase='vote';renderPlayer()});
assert.equal(await notification.count(),0);
await page.evaluate(()=>{sample('two')});
assert.equal(await notification.count(),1);
const cases=[
 ['tracker',{trackerResults:[{round:2,name:'سالم',attacked:true}]},'نفّذ هجومًا'],
 ['revealer',{mafiaCountResult:{round:2,count:2}},'المافيا الأحياء'],
 ['judge',{judgeUsed:true},'حسم التعادل'],
 ['witch',{charges:{life:false,poison:true}},'جرعة الحياة'],
 ['mafia_boss',{promotedBoss:true},'أصبحت زعيم'],
 ['mafia',{recruitment:{outcome:'joined',targetName:'سالم'}},'انضمّ سالم لفريقكم'],
 ['doctor',{recruitmentResult:{joined:false}},'بقيت على دورك'],
 ['switcher',{roleSwapNotice:{success:true,round:2}},'تم تبديل'],
 ['jester',{inheritedRole:{role:'jester',round:2,confirmed:true},roleAbilityReady:false},'بعد التأكيد']
];
for(const [role,props,expected] of cases){
 await page.evaluate(({role,props})=>{make('day',role);game.matchId='case-'+role;Object.assign(game.me,props);renderPlayer()},{role,props});
 assert.equal(await notification.count(),1,role);
 await notification.click();
 assert.ok((await page.innerText('.private-day')).includes(expected),role);
 await page.click('.hide-private');
 await page.evaluate(()=>renderPlayer());
 assert.equal(await notification.count(),0,role);
}
await page.evaluate(()=>{make('night','detective');game.me.investigationResults=[{round:2,name:'سالم',result:'مافيا'}];renderPlayer()});
assert.equal(await notification.count(),0);
await page.evaluate(()=>{make('day','doctor');game.me.acted=true;renderPlayer()});
assert.equal(await notification.count(),0);
assert.deepEqual(errors,[]);
console.log('PASS private alerts, privacy, dismissal, re-render, new match, 10 result types, no false success');
}finally{await browser.close()}

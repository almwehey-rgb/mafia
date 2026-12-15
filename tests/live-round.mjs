import assert from 'node:assert/strict';
import {edgeFixture} from './helpers/edge-fixture.mjs';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const {db,handler}=await edgeFixture({fresh:true});
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 let code,version=0;
 const call=async(action,auth)=>{
   const res=await handler(new Request('https://local.test/',{method:'POST',body:JSON.stringify({code,action,lifecycleVersion:version,...auth})}));
   const view=await res.json();assert.equal(res.status,200,action+' '+view.error);version=view.lifecycleVersion??version;return view;
 };
 const login=await call('hostLogin',{pin:'12345678'});
 const created=await call('create',{hostAccessToken:login.hostAccessToken});
 code=created.code;
 const host={hostToken:created.hostToken},seats=[];
 for(const id of ['a','b','c','d']){
   const j=await call('join',{id,name:id});seats.push({id,playerToken:j.playerToken});
 }
 await call('start',{...host,mafiaCount:1,detectiveCount:0,enabledRoles:{detective:false,doctor:false,jailer:false,lawyer:false,full_trial:false,discussion_mode:'off'}});
 let boss;
 for(const seat of seats)if((await call('acknowledgeRole',seat)).me.role==='mafia_boss')boss=seat;
 await call('beginNight',host);
 await call('resolveNight',host);
 const before=await call('startVote',host);
 for(const seat of seats)await call('vote',{...seat,target:seat===boss?'SKIP':boss.id});
 const result=await call('resolveVote',host);assert.equal(result.winner,'village');
 const after=await call('state',seats.find(s=>s!==boss));
 const errors=[],metrics=[];
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname.endsWith('/mafia-live')){
     const body=route.request().postDataJSON();
     if(body.action==='metrics')metrics.push(body.values);
     return route.fulfill({json:body.action==='dashboard'?{lcp:1234,inp:100,cls:20,rtt:200,script:1,rooms:3,online:8,samples:4,network:0,rejected:0}:{ok:true},headers:{'Access-Control-Allow-Origin':'*'}});
   }
   if(url.origin!=='https://mafia.test')return route.abort();
   try{
     const type={js:'application/javascript',css:'text/css',html:'text/html'}[url.pathname.split('.').pop()];
     await route.fulfill({body:await readFile('dist'+url.pathname),contentType:type||'application/octet-stream'});
   }catch{await route.abort();}
 });
 await page.goto('https://mafia.test/game.html');
 await page.evaluate(([before,after])=>{
   matchStudio.observe(before);game=after;renderPlayerContent();deviceTools.sync();
 },[before,after]);
 await page.locator('[data-section="events"]').click();
 await page.locator('.recap button').filter({hasText:/إعادة الجولات/}).click();
 await page.waitForFunction(()=>document.querySelector('#studioCard')?.getAttribute('aria-label')?.includes('خرج'));
 const safe=await page.evaluate(()=>JSON.stringify(matchStudio.snapshot(game)));
 assert.doesNotMatch(safe,/session_token|playerToken|private|myDecisions|targetName|hostToken|role_state/);
 await page.keyboard.press('Escape');
 await page.evaluate(async()=>{await liveTools.report();});
 assert.equal(metrics.length,0);
 await page.evaluate(async()=>{
   localStorage.setItem('mafia-vitals','yes');
   liveTools.error('script');liveTools.latency(653);await liveTools.report();
 });
 assert.equal(metrics.length,1);assert.equal(metrics[0].rtt,653);
 assert.ok(Object.keys(metrics[0]).every(k=>['lcp','inp','cls','rtt','network','script','rejected'].includes(k)));
 await page.evaluate(()=>{game=null;hostAccessInfo={isOwner:true};hostAccessToken='test';deviceTools.sync();deviceTools.menu();});
 await page.locator('[data-device="dashboard"]').click();
 await page.locator('#liveStats').filter({hasText:'1234'}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS 4-seat complete match, voted exit, player replay, opt-in metrics and owner dashboard UI');
}finally{await browser.close();await db.close();}

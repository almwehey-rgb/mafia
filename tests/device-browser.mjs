import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
const errors=[];
await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='https://mafia.test')return route.abort();
  try{
    const file=u.pathname==='/'?'/game.html':u.pathname;
    const type={js:'application/javascript',css:'text/css',html:'text/html',webp:'image/webp',png:'image/png',webmanifest:'application/manifest+json'}[file.split('.').pop()];
    if(!type)return route.abort();
    await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:type});
  }catch{await route.abort();}
});
await ctx.addInitScript(()=>{
  window.requests=0;window.releases=0;window.badges=[];
  Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>{
    window.requests++;return {addEventListener(){},release:async()=>{window.releases++;}};
  }}});
  Object.defineProperty(navigator,'setAppBadge',{value:async n=>window.badges.push(n)});
  Object.defineProperty(navigator,'clearAppBadge',{value:async()=>window.badges.push(0)});
});
const open=async(path='/')=>{
  const page=await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://mafia.test'+path);
  return page;
};
const action=(p,id)=>p.locator('[data-device="'+id+'"]').first().click();
const room=()=>{playerId='p';game={code:'1234',matchId:'one',phase:'reveal',round:1,players:[{id:'p',name:'نور',alive:true}],enabledRoles:{},me:{id:'p',role:'doctor',alive:true,acknowledged:false}};renderPlayer();};
try{
 const a=await open('/?quick=join');
 assert.ok(await a.locator('#roomCode').isVisible());
 await a.evaluate(room);
 await a.locator('[onclick="discloseCard()"]').click();
 await a.locator('.personal-role-card').waitFor();
 await a.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await a.locator('#deviceCover').waitFor();
 assert.equal(await a.locator('.personal-role-card').count(),0);
 await a.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
 await action(a,'continue');
 await a.locator('[onclick="discloseCard()"]').waitFor();
 assert.ok(await a.evaluate(()=>requests>0 && releases>0 && badges.includes(1)));
 await a.evaluate(()=>deviceTools.menu());
 await action(a,'battery');
 assert.ok(await a.evaluate(()=>document.body.classList.contains('device-saving')));
 await action(a,'battery');
 await a.keyboard.press('Escape');
 const b=await open();
 await b.evaluate(room);
 await a.locator('#deviceCover').waitFor();
 assert.equal(await a.evaluate(()=>deviceLink.muted()),true);
 assert.equal(await a.evaluate(async()=>{try{await api({action:'vote',code:'1234'});}catch(e){return e.code;}}),'RECONNECTING');
 await b.evaluate(()=>{game.phase='vote';game.me.acknowledged=true;game.phaseClock={startedAt:Date.now(),seconds:30};deviceTools.sync();deviceTools.menu();});
 await b.evaluate(()=>{
   game.canControl=true;
   game.players[0].connected=false;deviceTools.sync();
   game.players[0].connected=true;deviceTools.sync();
 });
 await b.locator('[data-connections]').filter({hasText:'متقطّع'}).waitFor();
 await b.evaluate(()=>{game.canControl=false;deviceTools.sync();});
 await b.waitForFunction(()=>!document.querySelector('[data-connections]').textContent);
 await b.evaluate(()=>{
   Object.defineProperty(window,'documentPictureInPicture',{value:{requestWindow:async()=>window.miniPreview={
     document:document.implementation.createHTMLDocument(),close(){this.onpagehide?.();}
   }}});
 });
 await action(b,'mini');
 await b.waitForFunction(()=>window.miniPreview?.document.querySelector('[data-tv-clock]')?.textContent.includes(':'));
 const miniText=await b.evaluate(()=>miniPreview.document.body.textContent);
 assert.match(miniText,/التصويت/);
 assert.doesNotMatch(miniText,/نور|doctor|الطبيب|1234/);
 await b.evaluate(()=>{miniPreview.close();deviceTools.menu()});
 await action(b,'tv');
 assert.match(await b.locator('#mafiaTV').innerText(),/التصويت/);
 assert.doesNotMatch(await b.locator('#mafiaTV').innerText(),/doctor|الطبيب/);
 await b.keyboard.press('Escape');
 await b.evaluate(()=>{game.phase='finished';game.winner='village';game.matchReview={votes:{mafia:1,serial:0,total:2},players:[{id:'p',name:'نور',score:8,secret:'private'}]};deviceTools.sync();deviceTools.sync();});
 await b.evaluate(()=>deviceTools.menu());
 await action(b,'history');
 await b.locator('.device-history details').waitFor();
 assert.equal(await b.locator('.device-history details').count(),1);
 const saved=await b.evaluate(()=>new Promise(resolve=>{
  const req=indexedDB.open('mafia-recaps');req.onsuccess=()=>{const data=req.result.transaction('matches').objectStore('matches').getAll();data.onsuccess=()=>resolve(JSON.stringify(data.result));};
 }));
 assert.doesNotMatch(saved,/private|doctor|"1234"/);
 await b.goto('https://mafia.test/?quick=history');
 await b.locator('.device-history details').waitFor();
 await b.locator('summary').filter({hasText:/فازت/}).click();
 assert.match(await b.locator('.device-history').innerText(),/8\/10/);
 b.on('dialog',d=>d.accept());await action(b,'clear');
 await b.locator('.device-history details').waitFor({state:'detached'});
 assert.deepEqual(errors,[]);
 console.log('PASS privacy, two tabs, duplicate action guard, badges, wake locks, battery, host connection changes, mini timer, TV, shortcuts and IndexedDB');
}finally{await browser.close();}

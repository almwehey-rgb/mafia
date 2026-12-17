import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='https://mafia.test')return route.abort();const file=u.pathname==='/'?'/game.html':u.pathname;try {await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({'html':'text/html','js':'text/javascript','css':'text/css','webp':'image/webp'})[file.split('.').pop()]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
try {
page.setDefaultTimeout(4000);
await page.goto('https://mafia.test/');

await page.waitForSelector('.night-entry .home-carousel');
const summary=page.locator('.utility-menu>summary'),panel=page.locator('.utility-options');
const issues=[];
for(const [width,height] of [[390,844],[1280,720],[320,568],[844,390]]){
 await page.setViewportSize({width,height});
 await page.evaluate(()=>document.fonts.ready);
 const open=async()=>{
   if(!await panel.isVisible())await summary.click();
   assert.ok(await panel.isVisible());
 };
 const verify=async kind=>{
   if(await panel.isVisible())issues.push([width,kind]);
   if(await page.locator('#pwaGuide[open]').count()){
     issues.push([width,'unintended guide',kind]);
     await page.evaluate(()=>document.querySelector('#pwaGuide').close());
   }
   await page.evaluate(()=>document.querySelector('.utility-menu').open=false);
 };
 await open();
 const rect=await panel.boundingBox();
 console.log(width,rect);
 for(const x of [Math.max(1,rect.x-6),Math.min(width-1,rect.x+rect.width+6)]){
   await open();await page.mouse.click(x,Math.round(rect.y+12));await verify('outside click '+x);
   await open();await page.touchscreen.tap(x,Math.round(rect.y+12));await verify('touch '+x);
 }
 await open();await summary.click();await verify('toggle');
 for(const key of ['Escape','ArrowLeft','ArrowRight']){
   await open();await summary.focus();await page.keyboard.press(key);await verify(key);
 }
 await open();await page.locator('.zoom-lock-toggle').click();assert.ok(await panel.isVisible());
 await page.locator('.zoom-lock-toggle').click();await page.keyboard.press('Escape');await verify('inside');
 await open();await page.evaluate(()=>document.querySelector('.home-carousel').focus());await verify('focus left menu');
 await open();await page.evaluate(()=>document.querySelector('.header .brand').click());await verify('click without pointer');
 await open();await page.evaluate(()=>{const brand=document.querySelector('.brand');brand.addEventListener('pointerdown',event=>event.stopPropagation(),{once:true});brand.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))});await verify('stopped pointer');
}
await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>{
 const players=Array.from({length:9},(_,i)=>({name:'Player '+i,id:'p'+i,alive:true,connected:true}));
 playerId='p0';playerToken='local';
 game={phase:'vote',code:'4789',matchId:'match',round:2,players,enabledRoles:{},phaseClock:{startedAt:Date.now(),seconds:60},
   me:{...players[0],role:'citizen',acknowledged:true},voteCount:0,discussion:{status:'off',complete:true},lastDeaths:[]};
 window.testVotes=[];
 castVote=target=>window.testVotes.push(target);
 renderPlayer();
});
const pick=page.locator('.seat-ballot .pick[data-target]:visible').last();
await pick.waitFor();
const target=await pick.getAttribute('data-target');
for(const method of ['tap','click']){
 await summary[method]();
 assert.ok(await panel.isVisible());
 await pick[method]();
 assert.equal(await panel.isVisible(),false);
 assert.deepEqual(await page.evaluate(()=>window.testVotes),[]);
 await pick[method]();
 assert.deepEqual(await page.evaluate(()=>window.testVotes.splice(0)),[target]);
}
console.log('PASS first press dismisses menu, second press votes once');
console.log('misses',JSON.stringify(issues));assert.deepEqual(errors,[]);assert.deepEqual(issues,[]);
console.log('PASS utility menu on touch, mouse, keys, focus, direct activation');
}finally{await browser.close()}

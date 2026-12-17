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
const issues=[];
for(const [width,height] of [[1480,879],[1280,640],[1024,768],[1180,820],[844,600],[768,1024],[390,844],[320,568],[844,390]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true]){
 await page.evaluate(light=>{document.body.classList.toggle('light',light);renderPublicEntry()},light);
 await page.evaluate(()=>document.fonts.ready);
 for(const state of ['entry','host','account','join']){
 if(state==='host'||state==='account')await page.locator('.entry-'+state+' summary').click();
 if(state==='join')await page.locator('[onclick="joinForm()"]').first().click();
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const dims=await page.evaluate(()=>{
 const app=document.querySelector('#app'),entry=app.firstElementChild;
 const bad=[...entry.querySelectorAll('a,button,summary,input')].filter(b=>{
 if(b.tagName!=='SUMMARY'&&b.closest('details:not([open])'))return false;
 const r=b.getBoundingClientRect();return r.width&&(r.bottom>innerHeight+1||r.top<0||r.right>innerWidth+1||r.left< -1)});
 return [document.documentElement.scrollHeight-innerHeight,document.documentElement.scrollWidth-innerWidth,app.scrollHeight-app.clientHeight,entry.scrollHeight-entry.clientHeight,...bad.map(b=>b.className)];
 });
 if(dims.slice(0,4).some(n=>n>1)||dims.length>4)issues.push([width,light,state,...dims]);
 if((width===1480||width===320)&&process.env.ENTRY_OUT)await page.screenshot({path:process.env.ENTRY_OUT+'-'+state+'-'+width+'-'+(light?'light':'dark')+'.png'});
 }
 }
}
await page.setViewportSize({width:1480,height:879});
const menu=page.locator('.utility-menu>summary'),lock=page.locator('.zoom-lock-toggle');
await menu.click();
assert.equal(await lock.getAttribute('aria-pressed'),'false');
await lock.click();
assert.equal(await lock.getAttribute('aria-pressed'),'true');
assert.equal(await page.evaluate(()=>getComputedStyle(document.body).touchAction),'pan-x pan-y');
const cdp=await page.context().newCDPSession(page);
const pinch=async()=>{
 await page.waitForTimeout(150);
 const touch=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:1050-d,y:360,id:0},{x:1050+d,y:360,id:1}]:[]});
 await touch('touchStart',45);
 for(let d=55;d<=140;d+=10)await touch('touchMove',d);
 await touch('touchEnd',0);
 await page.waitForTimeout(250);
 return page.evaluate(()=>visualViewport.scale);
};
assert.equal(await pinch(),1);
await page.reload();await menu.click();
assert.equal(await lock.getAttribute('aria-pressed'),'true');
if(process.env.ENTRY_OUT)await page.screenshot({path:process.env.ENTRY_OUT+'-menu.png'});
await lock.click();
assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('zoom-locked')),false);
const scale=await pinch();console.log('unlocked scale',scale,issues);assert.ok(scale>1);
await cdp.send('Emulation.resetPageScaleFactor');
if(!await lock.isVisible())await menu.click();
await page.locator('.fullscreen-toggle').click();
await page.waitForFunction(()=>!!document.fullscreenElement);
await menu.click();await page.locator('.fullscreen-toggle').click();
await page.waitForFunction(()=>!document.fullscreenElement);
console.log(JSON.stringify(issues.slice(0,22)));assert.deepEqual(errors,[]);assert.equal(issues.length,0);
console.log('PASS 72 entry layouts, zoom lock, reload, unlock, fullscreen enter and exit');
}finally{await browser.close()}

import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='https://mafia.test')return route.abort();const file=u.pathname==='/'?'/game.html':u.pathname;try {await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({'html':'text/html','js':'text/javascript','css':'text/css','webp':'image/webp','woff2':'font/woff2'})[file.split('.').pop()]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
try {
page.setDefaultTimeout(4000);
await page.goto('https://mafia.test/');

const dir=process.env.RESUME_OUT||'artifacts/resume';await mkdir(dir,{recursive:true});
const before=process.env.UI_EVIDENCE==='before';
const seed={code:'1869',playerId:'my-seat',playerToken:'private-test-key'};
await page.evaluate(session=>localStorage.setItem('mafia-session',JSON.stringify(session)),seed);
const problems=[];
for(const theme of ['day','night']){
 await page.evaluate(t=>{localStorage.setItem('mafia-theme',t==='day'?'light':'dark')},theme);
 await page.reload();
 await page.locator('.resume-primary').waitFor();
 await page.locator('.resume-card .pwa-install').waitFor();
 await page.evaluate(()=>document.fonts.ready);
 for(const [width,height] of [[1268,630],[390,844],[320,568],[360,640],[768,1024],[844,390],[568,320],[1280,720]]){
  await page.setViewportSize({width,height});
  await page.waitForTimeout(95);
  const label=(before?'before-':'')+theme+'-'+width;
  const stats=await page.evaluate(()=>{
   const doc=document.documentElement;
   const issues=[];
   if(doc.scrollHeight>innerHeight+1||doc.scrollWidth>innerWidth+1)issues.push(['overflow',doc.scrollWidth-innerWidth,doc.scrollHeight-innerHeight]);
   for(const b of document.querySelectorAll('.resume-card button')){
    const r=b.getBoundingClientRect();
    if(r.width<43.9||r.height<43.9||r.bottom>innerHeight+1||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))||b.scrollWidth>b.clientWidth+1)issues.push([b.textContent.trim(),r.width,r.height,r.bottom,b.scrollWidth-b.clientWidth]);
   }
   return issues;
  });
  if(stats.length)problems.push([label,stats]);
  if(!before||[390,1268].includes(width))await page.screenshot({path:dir+'/'+label+'.png'});
 }
}
if(problems.length)console.log(JSON.stringify(problems));
if(!before){
 assert.deepEqual(problems,[]);
 assert.equal(await page.locator('.resume-room strong').innerText(),seed.code);
 assert.ok(!(await page.locator('.resume-card').innerHTML()).includes(seed.playerToken));
 await page.setViewportSize({width:390,height:844});
 await page.click('.return-home .pwa-install');
 await page.locator('#pwaGuide[open]').waitFor();
 await page.keyboard.press('Escape');
 await page.evaluate(()=>Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError')}}}));
 await page.click('.return-home .camera-join');
 await page.getByText(/اسمح باستخدام الكاميرا/).waitFor();
 await page.click('.room-scanner button');
 await page.locator('#roomCode').waitFor();
 await page.click('.entry-back');
 await page.click('.resume-secondary button:first-child');
 await page.locator('#roomCode').waitFor();
 await page.click('.entry-back');
 await page.click('.return-host');
 await page.locator('.entry-host[open] #hostPassCode').waitFor();
 await page.evaluate(()=>home());
 await page.evaluate(()=>{
   window.calls=0;
   api=payload=>payload.action==='state'?new Promise((_,reject)=>{window.calls++;window.failResume=()=>reject(new Error('network'))}):Promise.resolve({});
   const btn=document.querySelector('.resume-primary');
   btn.click();btn.click();
 });
 assert.equal(await page.evaluate(()=>window.calls),1);
 assert.equal(await page.locator('.return-options button:disabled').count(),4);
 await page.evaluate(()=>window.failResume());
 await page.locator('.resume-offline').waitFor();
 assert.equal(await page.locator('.resume-primary').isEnabled(),true);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mafia-session')).code),seed.code);
 await page.click('.resume-primary');
 assert.equal(await page.evaluate(()=>window.calls),2);
 await page.evaluate(()=>window.failResume());
 await page.locator('.resume-offline').waitFor();
 console.log('PASS 16 layouts, install, camera denial, manual join, back, host, double tap, offline retry');
}
assert.deepEqual(errors,[]);
}finally{await browser.close()}

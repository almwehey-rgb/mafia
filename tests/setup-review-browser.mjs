import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
const live=process.env.CHECK_RELEASE==='1';
const origin=live?'https://mafia-night-iota.vercel.app':'https://mafia.test';
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin||route.request().method()!=='GET')return route.abort();if(live)return route.continue();const file=u.pathname==='/'?'/game.html':u.pathname;try {await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({'html':'text/html','js':'text/javascript','css':'text/css','webp':'image/webp'})[file.split('.').pop()]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
try {
page.setDefaultTimeout(live?15000:6000);
await page.goto(origin+(live?'/game':'/'));
await page.waitForFunction(()=>typeof renderHostHome==='function');
await page.evaluate(()=>{localStorage.setItem('mafia-session',JSON.stringify({code:'1234'}));renderHostHome();});
await page.evaluate(()=>{game={code:'1234',phase:'lobby',round:0,players:Array.from({length:8},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true})),enabledRoles:{}};hostToken='test';lobbyPane='setup';setupStep=1;renderHost();});

const dir=process.env.STUDIO_OUT||'artifacts/studio';await mkdir(dir,{recursive:true});

const settle=()=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
const sizes=live?[[390,843],[1585,795],[320,568],[768,1024]]:[[390,843],[320,568],[1585,795],[1267,520],[1267,560],[768,1024],[820,1180],[1024,1366],[1024,768],[843,390],[568,320]];
const faults=[];let count=0;
async function check(id){
 await settle();
 const bad=await page.evaluate(()=>{
  const issues=[];
  for(const el of [document.documentElement,...document.querySelectorAll('.sheet-card,.studio-summary,.setup-summary,.rule-meta,.match-rules,.match-rules>div,.rule-pager,.studio-content,.studio-list,.studio-tile:not([hidden]),.setup-dock,.studio-library,.setup-summary button')]){
   if(!el.offsetWidth)continue;
   let box=el.getBoundingClientRect(),w=el.scrollWidth-el.clientWidth,h=el.scrollHeight-el.clientHeight;
   if(h>1||w>1||box.bottom>innerHeight+1||box.right>innerWidth+1||box.top< -1||box.left< -1)issues.push([el.className||el.tagName,w,h,Math.round(box.bottom)]);
  }
  return issues;
 });
 if(bad.length)faults.push([id,bad]);
 count++;
}
const click=async selector=>{await page.locator(selector).click();await page.mouse.move(0,0);await settle()};
const screenshot=id=>page.screenshot({path:dir+'/'+id+'.png'});
for(const theme of ['day','night']){
 await click('.utility-menu summary');
 await click('.theme-toggle');
 assert.equal(await page.locator('.utility-menu[open]').count(),0);
 assert.equal(await page.evaluate(()=>document.body.classList.contains('light')),theme==='day');
 for(const [width,height] of sizes){
  await page.setViewportSize({width,height});
  for(const n of [5,20]){
   const id=theme+'-'+width+'x'+height+'-'+n;
   await page.evaluate(n=>{
     game.players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'لاعب '+i,connected:true,alive:true}));
     enabledRoles=normalizeEnabledRoles({mafia_recruitment:true,mafia_recruit_all_roles:n>5,mafia_kill_start_round:2,doctor:true,detective:n>5,framed_citizen:true});
     for(const role of ['witch','lawyer','jailer','vigilante','serial_killer','tracker','switcher','judge','survivor','cupid','escort','revealer','jester'])enabledRoles[role]=n>5;
     detectiveCount=n===5?0:1;mafiaCount=n===5?1:2;setSetupStep(2);
   },n);
   await settle();
   assert.equal(await page.locator('[data-role="framed_citizen"]').evaluate(b=>b.parentElement.dataset.chosen),String(n>5));
   assert.equal(await page.locator('[data-role="mafia"]').evaluate(b=>b.parentElement.dataset.chosen),String(n>5));
   if(n===5&&width===1585)await screenshot(id+'-roles');
   await click('[onclick="setSetupStep(3)"]');
   await check(id+'-review');
   if(n===5&&height>=1024&&width>=768){
     assert.equal(await page.locator('.studio-list').getAttribute('data-layout'),'stack');
   }
   const seen=[];
   for(let i=0;i<22;i++){
     seen.push(...await page.locator('.studio-tile:visible b').allTextContents());
     const next=page.locator('.studio-pages button:last-child');
     if(!await next.isVisible()||await next.isDisabled())break;
     await click('.studio-pages button:last-child');await check(id+'-deal'+i);
   }
   assert.equal(seen.reduce((a,s)=>a+Number(s.replace('×','').trim()),0),n,id);
   if(n===5)await screenshot(id+'-review');
   const expects=await page.evaluate(()=>setupSummary(roleDistribution()).items.map(r=>r[1]).join(' '));
   await click('[onclick="showSetupRules()"]');
   let actual=[];
   for(let i=0;i<25;i++){
     await check(id+'-rules'+i);
     if(n===5)await screenshot(id+'-rules'+i);
     actual.push(...await page.locator('.match-rules dd').allTextContents());
     const next=page.locator('.rule-pager button:last-child');
     if(!await next.isVisible()||await next.isDisabled())break;
     await click('.rule-pager button:last-child');
   }
   assert.equal(actual.join(' '),expects,id);
   if(await page.locator('.rule-pager button:first-child').isVisible()){
     await click('.rule-pager button:first-child');
     await check(id+'-previous');
   }
   if(!await page.evaluate(()=>document.activeElement.closest('.sheet-card')!==null))throw Error('focus lost '+id);
   await page.keyboard.press('Escape');await page.locator('.studio-summary').waitFor({state:'detached'});
  }
 }
}
console.log('checked',count,JSON.stringify(faults));
assert.deepEqual(errors,[]);assert.deepEqual(faults,[]);
}finally{await browser.close()}

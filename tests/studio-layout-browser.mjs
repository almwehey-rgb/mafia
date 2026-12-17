import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='https://mafia.test')return route.abort();const file=u.pathname==='/'?'/game.html':u.pathname;try {await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({'html':'text/html','js':'text/javascript','css':'text/css','webp':'image/webp'})[file.split('.').pop()]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
try {
page.setDefaultTimeout(4000);
await page.goto('https://mafia.test/');
await page.evaluate(()=>{localStorage.setItem('mafia-session',JSON.stringify({code:'1234'}));renderHostHome();});
await page.evaluate(()=>{game={code:'1234',phase:'lobby',round:0,players:Array.from({length:8},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true})),enabledRoles:{}};hostToken='test';lobbyPane='setup';setupStep=1;renderHost();});

const dir=process.env.STUDIO_OUT||'artifacts/studio';await mkdir(dir,{recursive:true});
await page.evaluate(()=>{enabledRoles.mafia_recruitment=true;enabledRoles.mafia_recruit_all_roles=true;});
const issues=[];
for(const theme of ['night','day']){
 await page.evaluate(day=>document.body.classList.toggle('light',day),theme==='day');
 for(const [width,height] of [[390,844],[320,568],[360,640],[768,1024],[1280,640],[844,390],[568,320],[375,667]]){
  await page.setViewportSize({width,height});
  for(const step of [1,2,4,5,3]){
   await page.evaluate(step=>setSetupStep(step),step);
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   const stats=await page.evaluate(()=>{
     const sizes={};
     for(const el of [document.documentElement,...document.querySelectorAll('.host-lobby,.studio,.studio-content,.studio-library,.studio-list,.studio-tile:not([hidden]),.studio button,.setup-dock')]){
      if(!el.offsetWidth)continue;
      const rect=el.getBoundingClientRect(),w=el.scrollWidth-el.clientWidth,h=el.scrollHeight-el.clientHeight;
      if(w>1||h>1||rect.right>innerWidth+1||rect.bottom>innerHeight+1||rect.left< -1)sizes[el.className||el.tagName]=[w,h,Math.round(rect.bottom)];
     }
     for(const btn of document.querySelectorAll('.lobby-pane-tabs button,.studio button,.setup-dock button')){
      if(!btn.offsetWidth||getComputedStyle(btn).visibility==='hidden')continue;
      const r=btn.getBoundingClientRect();
      if(r.height<43.9 || r.width<43.9 || !btn.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))sizes['touch '+btn.innerText]=[r.width,r.height];
     }
     return sizes;
   });
   if(Object.keys(stats).length)issues.push({theme,width,step,stats});
   if([390,1280,320,844,568].includes(width)&&(theme==='night'||width===390))await page.screenshot({path:dir+'/'+theme+width+'-'+step+'.png'});
  }
 }
}
console.log(issues.length?JSON.stringify(issues):'PASS 80 layouts, controls and hit targets in both themes');
assert.deepEqual(errors,[]);assert.equal(issues.length,0);
}finally{await browser.close()}

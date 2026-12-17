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
let checked=0;
for(const theme of ['night','day']){
 await page.evaluate(day=>document.body.classList.toggle('light',day),theme==='day');
 for(const [width,height] of [[390,844],[320,568],[360,640],[768,1024],[820,1180],[1024,1366],[1024,768],[720,720],[820,900],[1280,640],[1268,636],[1586,794],[1440,900],[1366,768],[1024,600],[412,915],[375,736],[680,680],[320,640],[393,852],[1920,1080],[1280,720],[390,621],[1267,520],[1267,558],[1267,560],[1000,501],[768,520],[844,390],[568,320],[375,667]]){
  await page.setViewportSize({width,height});
  for(const step of [1,2,4,5,3,'off','automatic','kids']){
   await page.evaluate(step=>{
    enabledRoles.mafia_recruitment=step!=='off';
    enabledRoles.automatic_game=step==='automatic';
    enabledRoles.kids_mode=step==='kids';
    setSetupStep(step==='automatic'?5:typeof step==='number'?step:1);
   },step);
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   const stats=await page.evaluate(()=>{
     const sizes={};
     const grid=document.querySelector('.studio-grid');
     if(grid&&innerHeight>=501&&innerWidth>=1000){
       const {width,height,bottom}=grid.getBoundingClientRect();
       const available=grid.parentElement.clientHeight;
       if(width<Math.min(1100,innerWidth*.88)||height<Math.min(680,available*.79))sizes.coverage=[width,height,available];
       if(bottom>document.querySelector('.setup-dock').getBoundingClientRect().top+1)sizes.overlap=true;
     }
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
   checked++;
   if(Object.keys(stats).length)issues.push({theme,width,step,stats});
   if([390,320,568,1586,1268,768,1267,820,1024].includes(width))await page.screenshot({path:dir+'/'+theme+width+'x'+height+'-'+step+'.png'});
  }
 }
}
// The compact five-seat lobby in the host's screenshot, with ordinary recruitment.
await page.setViewportSize({width:1586,height:794});
await page.evaluate(()=>{
 game.players=game.players.slice(0,5);
 enabledRoles=normalizeEnabledRoles({mafia_recruitment:true,mafia_recruit_all_roles:false});
 mafiaCount=1;detectiveCount=0;
 setSetupStep(1);
});
await page.locator('.studio-tabs button').first().click();
await page.mouse.move(0,0);
await page.screenshot({path:dir+'/host-day.png'});
assert.equal(await page.locator('.studio-content').evaluate(el=>el.scrollHeight-el.clientHeight),0);
console.log(issues.length?JSON.stringify(issues):`PASS ${checked} layouts, controls and hit targets in both themes`);
assert.deepEqual(errors,[]);assert.equal(issues.length,0);
}finally{await browser.close()}

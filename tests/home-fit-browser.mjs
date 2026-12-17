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
const issues=[];
for(const [width,height] of [[1480,879],[1280,640],[1024,768],[1180,820],[844,600],[768,1024],[390,844],[320,568],[844,390]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true])for(const owner of [true,false]){
 await page.evaluate(({light,owner})=>{
   document.body.classList.toggle('light',light);
   hostAccessInfo=owner?{isOwner:true}:{remaining:3};
   renderHostHome();
 },{light,owner});
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
 if(width===1480&&owner&&process.env.HOME_OUT)await page.screenshot({path:process.env.HOME_OUT+'-'+(light?'light':'dark')+'.png'});
 for(const expanded of [false,true]){
 const dims=await page.evaluate(expanded=>{
   document.querySelector('.cinema-more').open=expanded;
   const home=document.querySelector('.cinema-home');
   const bad=[...home.querySelectorAll('button,summary')].filter(b=>b.offsetWidth&&b.getBoundingClientRect().bottom>innerHeight+1);
   const height=home.querySelector('.home-carousel-stage').offsetHeight;
   return [document.documentElement.scrollHeight-innerHeight,document.documentElement.scrollWidth-innerWidth,home.scrollHeight-home.clientHeight,bad.length,height];
 },expanded);
 if(dims.slice(0,4).some(n=>n>1)||dims[4]<40)issues.push([width,light,owner,expanded,...dims]);
 }
 }
}
console.log(issues.length,JSON.stringify(issues.slice(0,14)));assert.deepEqual(errors,[]);assert.equal(issues.length,0);
console.log('PASS 72 home checks');
}finally{await browser.close()}

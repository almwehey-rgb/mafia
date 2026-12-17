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
await page.evaluate(()=>{game={code:'1234',phase:'lobby',round:0,players:Array.from({length:0},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true})),enabledRoles:{}};hostToken='test';lobbyPane='room';setupStep=1;renderHost();});

const issues=[];
for(const [width,height] of [[1480,924],[1480,879],[1280,800],[1024,768],[1180,820],[1280,640],[844,600],[960,600],[390,844],[320,568]]){
 await page.setViewportSize({width,height});
 for(const light of [false,true]){
 await page.evaluate(light=>{document.body.classList.toggle('light',light);renderHost()},light);
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
 const dimensions=await page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect();
   const host=document.querySelector('.host-lobby'),qr=box('.room-qr-trigger img'),join=box('.lobby-join');
   return [Math.round(join.width),Math.round(join.height),Math.round(qr.width),Math.round(qr.height),Math.round(host.scrollHeight-host.clientHeight),document.documentElement.scrollWidth-innerWidth,Math.round(box('.actions').bottom-join.bottom),Math.round(box('.room-qr-trigger').bottom-join.bottom)];
 });
 const [w,h,x,y,scroll,side,actions,trigger]=dimensions;
 if(Math.abs(x-y)>1||side>1||width>=761&&(w<width*.88||h<height*.51||x<height*.36||scroll>2||actions>1||trigger>1))issues.push([width,height,light,...dimensions]);
 if(width===1480&&height===924){
 console.log(width,light,dimensions);
 if(process.env.INVITE_OUT)await page.screenshot({path:process.env.INVITE_OUT+'-'+(light?'light':'dark')+'.png'});
 }
 }
}
console.log(JSON.stringify(issues));
assert.deepEqual(issues,[]);assert.deepEqual(errors,[]);
console.log('PASS 20 room invite layouts, square QR and controls');
}finally{await browser.close()}

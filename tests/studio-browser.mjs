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
const page=await ctx.newPage();
page.on('pageerror',e=>errors.push(e.message));
page.on('dialog',d=>d.accept());
page.setDefaultTimeout(9500);
const tap=id=>page.locator('[data-device="'+id+'"]').first().click();
const shot=async name=>{if(process.env.STUDIO_SHOTS)await page.screenshot({path:process.env.STUDIO_SHOTS+'/'+name+'.png'});};
try{
 await page.goto('https://mafia.test/?sharedText='+encodeURIComponent('Room https://mafia.test/game?room=0517&admin=1'));
 assert.equal(await page.locator('#roomCode').inputValue(),'0517');
 assert.equal(page.url(),'https://mafia.test/game?room=0517');
 await page.goto('https://mafia.test/?sharedUrl='+encodeURIComponent('https://other.test/game?room=1111'));
 assert.equal(await page.locator('#roomCode').count(),0);
 await page.evaluate(()=>{
   game={phase:'vote',matchId:'test',round:1,code:'0517',enabledRoles:{},canControl:true,mafiaCount:1,me:{id:'p',role:'detective',alive:true},players:['نور','مشعل','حمد','فاطمة'].map((name,i)=>({id:i?String(i):'p',name,alive:true}))};
   deviceTools.sync();
   game.players[1].alive=false;deviceTools.sync();
   game.phase='finished';game.round=2;game.winner='village';
   game.matchReview={votes:{mafia:3,serial:0,total:4},moment:{kind:'judge',round:2},awards:[{kind:'mvp',ids:['p']}],
    players:game.players.map((p,i)=>({...p,score:9-i,judged:4,correct:4,decisions:[{round:1,phase:'vote',targetName:'private'},{round:2,phase:'night'}]}))};
   deviceTools.sync();deviceTools.menu();
 });
 const snapshot=await page.evaluate(()=>matchStudio.snapshot(game));
 // Lineup settings contain enabled role names but must never include assignments.
 assert.equal(snapshot.role,undefined);
 assert.doesNotMatch(JSON.stringify({...snapshot,lineup:undefined}),/private|detective|"0517"|playerToken/);
 assert.ok(JSON.parse(snapshot.lineup)[4].every(([k,v])=>typeof k==='string'&&typeof v!=='object'&&v!=='detective'));
 await tap('studio');
 const card=page.locator('#studioCard');
 await page.waitForFunction(()=>document.querySelector('#studioCard')?.getAttribute('aria-label')?.includes('مشعل'));
 await tap('next');
 await page.waitForFunction(()=>document.querySelector('#studioCard')?.getAttribute('aria-label')?.includes('القاضي'));
 await page.locator('#studioPlayer').selectOption('0');
 await page.waitForFunction(()=>document.querySelector('#studioCard')?.getAttribute('aria-label')?.includes('نور'));
 await tap('png');
 await page.locator('#studioFile a[download="mafia.png"]').waitFor();
 await shot('card');
 await tap('video');
 const file=page.locator('#studioFile a');await file.waitFor();
 await page.waitForFunction(()=>document.querySelector('#studioFile a')?.download?.match(/webm|mp4/));
 const video=await file.evaluate(async a=>{
   const v=document.createElement('video');v.muted=true;v.src=a.href;
   await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=rej;});
   return [v.videoWidth,v.videoHeight,v.muted,v.webkitAudioDecodedByteCount||0];
 });
 assert.deepEqual(video,[900,1125,true,0]);
 await tap('history');await page.locator('.device-history summary').first().click();
 await tap('verify0');await tap('career');await page.locator('.studio-hero').waitFor();
 assert.match(await page.locator('.studio').innerText(),/نجم المباراة/);
 await shot('career');
 assert.equal(await page.evaluate(()=>seasonStats(Array.from({length:10},()=>({lineup:'a',verified:true,eligible:true,winner:'mafia'}))).balance[0].trend),'mafia');
 assert.equal(await page.evaluate(()=>seasonStats(Array.from({length:9},()=>({lineup:'a',verified:true,eligible:true,winner:'village'}))).balance[0].trend),'wait');
 await tap('roleSave');
 assert.equal(await page.evaluate(()=>matchStudio.snapshot(game).role),'detective');
 await tap('back');
 await page.waitForFunction(()=>!!document.querySelector('[data-device="persist"]'));
 await page.evaluate(()=>{
   window.orient=[];window.refreshes=0;
   Object.defineProperty(screen.orientation,'lock',{value:async name=>orient.push(name)});
   Object.defineProperty(screen.orientation,'unlock',{value:()=>orient.push('unlock')});
   Object.defineProperty(document.documentElement,'requestFullscreen',{value:async()=>orient.push('fullscreen')});
   window.refreshRoomNow=()=>refreshes++;
 });
 await tap('tv');await tap('landscape');await tap('close');
 await page.waitForFunction(()=>orient.length===3);
 assert.deepEqual(await page.evaluate(()=>orient),['fullscreen','landscape','unlock']);
 await page.evaluate(()=>{dispatchEvent(new Event('offline'));dispatchEvent(new Event('online'));});
 await page.waitForFunction(()=>refreshes>0);
 assert.equal(await page.evaluate(()=>game.code),'0517');
 await page.evaluate(()=>deviceTools.menu());
 await tap('persist');await page.waitForFunction(()=>!!document.querySelector('#deviceStatus').textContent);
 await page.evaluate(()=>{game.phase='night';deviceTools.sync();});
 await tap('score');
 await page.waitForFunction(()=>phaseAudio?.state==='running');
 await tap('score');
 await page.evaluate(()=>{sampleServerTime(1200,1000,1100);});
 assert.equal(await page.evaluate(()=>discussionClockOffset),150);
 const locked=await page.evaluate(async()=>navigator.locks.request('mafia-write/0517/p/vote',async()=>{try{await api({action:'vote',code:'0517'});}catch(e){return e.code;}}));
 assert.equal(locked,'RECONNECTING');
 for(const width of [320,390,768,1280]){
   await page.setViewportSize({width,height:720});
   assert.ok(await page.evaluate(()=>{const d=document.querySelector('#deviceTools');return d.scrollWidth<=d.clientWidth+1;}));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS shared URL validation, privacy, round replay, result PNG, silent video, season, medals, balance, persistence, audio, clock, lock and responsive menu');
}finally{await browser.close();}

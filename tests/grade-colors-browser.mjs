import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {replayNoura} from './helpers/noura-replay.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const {final,own,other}=await replayNoura();
const dir=process.env.GRADE_OUTPUT||'artifacts/grades';
await mkdir(dir,{recursive:true});
const errors=[],report=[];
try{
 const page=await browser.newPage({viewport:{width:1256,height:640},serviceWorkers:'block',reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='https://mafia.test')return route.abort();
  try{
    const body=await readFile(new URL('../dist'+u.pathname,import.meta.url));
    const type={html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp',woff2:'font/woff2'}[u.pathname.split('.').pop()];
    await route.fulfill({body,contentType:type||'application/octet-stream'});
  }catch{await route.abort();}
 });
 await page.goto('https://mafia.test/game.html');
 const load=async data=>{await page.evaluate(data=>{game=data;playerId=game.me?.id||'';if(game.canControl)renderHostContent();else renderPlayerContent()},data);
  const skip=page.locator('#victoryEffect button').first();
  if(await skip.isVisible())await skip.click();
  await page.locator('#victoryEffect').waitFor({state:'hidden',timeout:9000});
 };
 const snap=async(label,take=true)=>{
   await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.querySelectorAll('img')].filter(i=>i.offsetWidth).map(i=>i.decode().catch(()=>{})))});
   await page.waitForTimeout(110);
   const fit=await page.evaluate(()=>{
    const panel=document.querySelector('#reviewDetail')||document.documentElement;
    const colors={};
    for(const sel of ['.grade-total','.grade-total span','.review-axis[data-grade=full] bdi','.review-axis[data-grade=zero] bdi','.review-axis small','.review-axis[data-grade=na]','.rating-score','.rating-metrics dt','.rating-open','.award-open','.recap-close','.recap-tabs button[aria-pressed=true]','.recap-host-tools button','.recap-menu .btn','.rating-role']){
      const el=panel.querySelector(sel);if(!el||!el.offsetWidth)continue;
      let bg=el;while(bg.parentElement&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
      const style=getComputedStyle(el);
      colors[sel]=[style.color,getComputedStyle(bg).backgroundColor,style.fontSize];
    }
    return {width:innerWidth,scroll:panel.scrollWidth,available:panel.clientWidth,height:panel.scrollHeight,view:panel.clientHeight,colors};
   });
   const luminance=rgb=>rgb.match(/\d+/g).reduce((sum,v,i)=>{
    const c=v/255;
    return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
   },0);
   const contrast={};
   for(const [selector,[fg,bg]] of Object.entries(fit.colors)){
    if(!fg.startsWith('rgb(')||!bg.startsWith('rgb(')||selector==='.recap-host-tools button')continue; // gradient
    const a=luminance(fg),b=luminance(bg);
    const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    assert.ok(ratio>=4.5,label+' '+selector+' '+ratio);
    contrast[selector]=Number(ratio.toFixed(2));
   }
   report.push({label,contrast,...fit});await writeFile(dir+'/layout.json',JSON.stringify(report,null,2));
   if(take)await page.screenshot({path:dir+'/'+label+'.png'});
   assert.ok(fit.scroll<=fit.available+1,label+' horizontal overflow');
   return fit;
 };
 for(const theme of ['night','day']){
   await page.evaluate(light=>document.body.classList.toggle('light',light),theme==='day');
   await page.setViewportSize({width:1256,height:640});
   await load(final);
   await page.locator('[data-section=result]').click();
   const summary=await snap(theme+'-end');
   assert.ok(summary.height<=summary.view);
   await page.locator('[onclick="recapControls()"]').click();
   await snap(theme+'-controls');
   await page.keyboard.press('Escape');
   await page.locator('[data-section=scores]').click();
   const scores=await snap(theme+'-scores');
   assert.ok(scores.height<=scores.view);
   await page.locator('[onclick="turnScores(-1)"]').click();
   await page.locator('.rating-open').last().press('Enter');
   const panel=page.locator('#reviewDetail');
   await panel.waitFor({state:'visible'});
   assert.match(await panel.innerText(),/نورة/);
   assert.match(await panel.innerText(),/تعرّض للشبهة/);
   assert.match(await panel.innerText(),/لم يمرّ الترشيح/);
   assert.match(await panel.innerText(),/35 \/ 80/);
   assert.equal(await panel.locator('.rating-score').innerText(),'4/10');
   assert.equal(await panel.locator('.review-axis').count(),6);
   for(const [width,height] of [[1256,640],[320,640],[390,844],[768,1024],[1280,720]]){
    await page.setViewportSize({width,height});await snap(theme+'-noura-'+width,width!==1280);
   }
   await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
   await page.setViewportSize({width:390,height:844});await load(own);
   await page.locator('[data-section=scores]').click();
   await page.locator('[onclick="turnScores(-1)"]').click();
   await page.locator('.rating-open:visible').last().click();
   assert.equal(await panel.locator('.review-axis').count(),6);
   await snap(theme+'-personal');
   await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
   await page.locator('.recap-expand').click();
   await page.locator('#recapDisplay .rating-open:visible').last().click();
   assert.equal(await panel.locator('.review-axis').count(),0);
   await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
   await page.keyboard.press('Escape');await page.locator('#recapDisplay').waitFor({state:'detached'});
   await load(other);await page.locator('[data-section=scores]').click();await page.locator('.rating-open:visible').last().click();
   assert.equal(await panel.locator('.review-axis').count(),0);assert.equal(await panel.locator('.grade-private').count(),1);
   await page.keyboard.press('Escape');
 }
 assert.deepEqual(errors,[]);
 console.log('PASS grades in dark/light, score math, privacy and five widths');
}finally{await browser.close()}

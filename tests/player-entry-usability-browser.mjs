import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const dir=new URL('../artifacts/entry-usability/',import.meta.url);
await mkdir(dir,{recursive:true});
const stage=process.env.UI_EVIDENCE==='before'?'before':'after';
const page=await browser.newPage({viewport:{width:390,height:740},serviceWorkers:'block',reducedMotion:'reduce'});
const joins=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));
let release,offline=true,state;
const hold=new Promise(resolve=>release=resolve);
await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url());
 if(url.pathname.includes('/functions/v1/mafia-room')){
   const p=req.postDataJSON();
   if(p.action==='join'&&p.code==='0000')return route.fulfill({status:404,json:{error:'ROOM_NOT_FOUND'}});
   if(p.action==='join'){
     joins.push(p.id);
     if(offline){await hold;return route.abort('connectionreset');}
     const me={id:p.id,name:p.name,connected:true,alive:true};
     state={code:p.code,players:[me],me,round:0,phase:'lobby',enabledRoles:{},playerToken:p.playerToken};
   }
   return route.fulfill({json:state||{}});
 }
 if(url.origin!=='https://mafia.test')return route.abort();
 const file=url.pathname==='/'?'/game.html':url.pathname;
 try{return await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({html:'text/html',css:'text/css',js:'text/javascript',png:'image/png',webp:'image/webp'})[file.split('.').pop()]||'application/octet-stream'});}
 catch{return route.fulfill({status:404,body:''});}
});
const snap=async(name)=>writeFile(new URL(stage+'-'+name+'.png',dir),await page.screenshot());
try{
 await page.goto('https://mafia.test/?room=4242');
 await page.locator('.entry-back').click();
 const canGoBack=await page.locator('.public-entry').isVisible();
 await snap('back');
 await page.goto('https://mafia.test/?room=4242');
 const field=page.locator('#playerName');
 const badge=await page.locator('.join-card .role-badge').innerText();
 const invitationCode=await page.locator('.join-card input[type=hidden]#roomCode').inputValue();
 await field.fill('نورة');
 const first=page.waitForRequest(r=>r.method()==='POST'&&r.postDataJSON()?.action==='join');
 await field.press('Enter');await first;
 await page.keyboard.press('Enter');
 // Flush both keyboard handlers before allowing the server to answer.
 await page.waitForFunction(()=>busyCount>0);
 const busy=await page.evaluate(()=>busyCount);
 const locked=await page.locator('[onclick="joinRoom()"]').isDisabled();
 release();
 await page.locator('#joinFeedback').waitFor();
 await page.waitForFunction(()=>busyCount===0);
 const count=joins.length,error=await page.locator('#joinFeedback').innerText();
 await snap('connection');
 const layout=[];
 for(const [width,height] of [[320,640],[390,740],[768,900],[1280,900],[740,390]]){
   await page.setViewportSize({width,height});
   layout.push(await page.evaluate(()=>{
     const [submit,back]=[...document.querySelectorAll('.join-card button')].map(b=>b.getBoundingClientRect());
     return {width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,targets:[submit,back].every(r=>r.width>=44&&r.height>=44),gap:Math.round(back.top-submit.bottom)};
   }));
 }
 await page.setViewportSize({width:390,height:740});offline=false;
 await page.locator('[onclick="joinRoom()"]').click();
 await page.locator('.player-lobby').waitFor();
 await page.reload();
 const resume=page.locator('.resume-primary'),canResume=await resume.isVisible();
 let resumed=false;
 if(canResume){await resume.click();await page.locator('.player-lobby').waitFor();resumed=await page.evaluate(()=>readSavedSession()?.playerId===game.me.id);}
 await page.goto('https://mafia.test/?room=0000');await field.fill('نورة');await field.press('Enter');
 await page.locator('#joinFeedback').waitFor();
 const missingRoom=await page.locator('#joinFeedback').innerText();
 await page.locator('.entry-back').click();
 const previousRoom=await page.locator('.resume-room strong').innerText();
 const result={count,busy,locked,error,canGoBack,canResume,resumed,sameSeat:joins.every(id=>id===joins[0]),missingRoom,previousRoom,layout,errors};
 console.log(result);
 await writeFile(new URL(stage+'.json',dir),JSON.stringify(result,null,2));
 assert.equal(count,1);assert.equal(busy,1);assert.match(error,/الاتصال|اتصالك/);assert.ok(canGoBack&&canResume&&resumed&&result.sameSeat);
 assert.match(badge,/دعوة للعب/);assert.equal(invitationCode,'4242');
 assert.ok(locked);assert.match(missingRoom,/لم نجد الغرفة/);assert.equal(previousRoom,'4242');
 assert.ok(layout.every(v=>v.overflow<=1&&v.targets&&v.gap>=0));assert.deepEqual(errors,[]);
}finally{release();await browser.close();}

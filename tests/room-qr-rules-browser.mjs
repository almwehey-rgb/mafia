import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true,channel:'msedge'});
const origin=process.env.MAFIA_WEB_ORIGIN||'https://mafia.test';
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(origin!=='https://mafia.test')return url.origin===origin?route.continue():route.abort();
  if(url.origin!==origin)return route.abort();
  const file=url.pathname==='/'?'/game.html':url.pathname;
  try{const body=await readFile(new URL('../dist'+file,import.meta.url));const ext=file.split('.').pop();return route.fulfill({body,contentType:({html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',svg:'image/svg+xml'})[ext]||'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}
});
try{
  await page.goto(origin+'/game.html');
  await page.evaluate(()=>{window.focusTrace=[];document.addEventListener('focusin',e=>window.focusTrace.push(e.target.outerHTML.slice(0,120)));});
  await page.evaluate(()=>{game={code:'1234',matchId:'m1',phase:'lobby',round:0,players:Array.from({length:7},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true})),enabledRoles:{},settings:{},me:{id:'p0',alive:true}};hostToken='private-test-token';setupStep=1;lobbyPane='room';renderHost();});
  for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,800],[1267,635],[1277,640],[844,390],[400,400]]){
    await page.setViewportSize({width,height});
    const trigger=page.locator('.room-qr-trigger');await trigger.click();
    const dialog=page.locator('.room-qr-sheet');const qr=dialog.locator('.room-qr-large');
    await qr.waitFor({state:'visible'});await qr.evaluate(img=>img.decode());
    assert.equal(await dialog.locator('.sheet-card').getAttribute('role'),'dialog');
    assert.equal(await dialog.locator('.sheet-card').getAttribute('aria-modal'),'true');
    const details=await page.evaluate(()=>{const sheet=document.querySelector('.room-qr-sheet').getBoundingClientRect(),image=document.querySelector('.room-qr-large').getBoundingClientRect();return {url:roomQrUrl,src:document.querySelector('.room-qr-large').src,sheet:{x:sheet.x,y:sheet.y,width:sheet.width,height:sheet.height},image:{x:image.x,y:image.y,width:image.width,height:image.height},overflow:document.documentElement.scrollWidth>innerWidth};});
    assert.equal(details.url,origin+'/game.html?room=1234');assert.ok(details.src.startsWith('data:image/'));assert.ok(!details.url.includes('private-test-token'));
    assert.ok(details.sheet.width>=width-2&&details.sheet.height>=height-2,JSON.stringify(details));
    const side=Math.min(width,height);
    assert.ok(Math.abs(details.image.width-side)<=1 && Math.abs(details.image.height-side)<=1,JSON.stringify(details.image));
    assert.ok(Math.abs(details.image.x-(width-side)/2)<=1 && Math.abs(details.image.y-(height-side)/2)<=1,JSON.stringify(details.image));
    const qrLayout=await dialog.evaluate(el=>{
      const card=el.querySelector('.sheet-card');
      return {scroll:card.scrollHeight-card.clientHeight,text:el.innerText.trim(),buttons:[...el.querySelectorAll('button')].filter(b=>b.getClientRects().length).length};
    });
    assert.deepEqual(qrLayout,{scroll:0,text:'',buttons:1});
    assert.ok(await dialog.getByRole('button',{name:'إغلاق باركود الغرفة'}).isVisible());
    assert.ok(details.image.y>=0&&details.image.y+details.image.height<=height+1,JSON.stringify(details));
    assert.equal(details.overflow,false);
    console.log(width+'×'+height+' QR '+details.image.width+'×'+details.image.height); {await mkdir(new URL('../artifacts/',import.meta.url),{recursive:true});await page.screenshot({path:new URL('../artifacts/room-qr-'+width+'.png',import.meta.url).pathname.replace(/^\/(\w:)/,'$1')});}
    await page.evaluate(()=>renderHost());if(width===390)await qr.click();else await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);
    assert.ok(await page.locator('.room-qr-trigger').evaluate(el=>document.activeElement===el),`${width}x${height}: `+await page.evaluate(()=>JSON.stringify(window.focusTrace)));
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('.room-qr-trigger').focus();await page.keyboard.press('Enter');await page.locator('.room-qr-large').waitFor({state:'visible'});
  await page.evaluate(()=>{game.phase='reveal';renderHost();});assert.equal(await page.locator('.room-qr-sheet').count(),0);
  await page.evaluate(()=>{game.phase='lobby';setupStep=3;lobbyPane='setup';enabledRoles.mafia_recruitment=true;enabledRoles.mafia_recruit_all_roles=true;enabledRoles.mafia_kill_start_round=2;renderHost();});
  await page.locator('[onclick="showSetupRules()"]').click();
  const rules=page.locator('.match-rules');
  async function readRules(){
    const previous=page.locator('.rule-pager button:first-child');
    const next=page.locator('.rule-pager button:last-child');
    for(let i=0;i<15&&await previous.isVisible()&&await previous.isEnabled();i++)await previous.click();
    const parts=[];
    for(let i=0;i<15;i++){
      parts.push(await rules.innerText());
      if(!await next.isVisible()||!await next.isEnabled())break;
      await next.click();
    }
    return parts.join(' ');
  }
  const initial=await readRules();
  assert.match(initial,/ليلة الخيانة/);assert.match(initial,/لدى الهدف 30 ثانية/);assert.match(initial,/مواطن عادي حي بالقرعة/);
  assert.ok(await page.locator('.setup-summary').getByText(/اللاعبون/).isVisible());assert.ok((await page.locator('.setup-summary').innerText()).includes('7'));
  await page.evaluate(()=>{game.players.push({id:'p7',name:'لاعب جديد',alive:true,connected:true});enabledRoles.mafia_recruitment=false;renderHost();});
  assert.ok((await page.locator('.setup-summary').innerText()).includes('8'));assert.match(await readRules(),/ليلة الخيانة مغلقة\./);
  assert.deepEqual(errors,[]);console.log('PASS: fullscreen room QR, keyboard and responsive layout, room changes and live rules summary');
}finally{await browser.close();}

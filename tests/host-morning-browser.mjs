import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true,channel:'msedge'});
const errors=[];
try{
const page=await browser.newPage({viewport:{width:1280,height:640},deviceScaleFactor:1,hasTouch:false,isMobile:false,serviceWorkers:'block',reducedMotion:'reduce'});
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(4000);
await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin!=='https://mafia.test')return route.abort();
 try{
 const path=u.pathname==='/'?'/game.html':u.pathname;
 const type={html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',png:'image/png',woff2:'font/woff2',webmanifest:'application/manifest+json'}[path.split('.').pop()];
 await route.fulfill({body:await readFile(new URL('../dist'+path,import.meta.url)),contentType:type||'application/octet-stream'});
 }catch{await route.abort();}
});
await page.addInitScript(()=>{localStorage.setItem('mafia-theme','light')})
await page.goto('https://mafia.test/');
await page.evaluate(()=>{
 window.make=(state='waiting',n=7)=>{
 const names=['عبدالله','راشد','نواف','بدر','فهد','سالم','يوسف','نورة','عمر','فاطمة','يوسف البدران','مريم','خالد','سارة','عبدالعزيز العتيبي','سلمان','أحمد','سعود','علي','عبدالرحمن العبدالله'];
 hostToken='demo';playerId='';setRoomTag('غرفة 9666 / Room 9666');
 const players=names.slice(0,n).map((name,i)=>({name,id:'p'+i,alive:i>0,connected:true}));
 game={phase:'day',code:'9666',round:2,matchId:'demo',players,lawyerReady:true,jailerReady:true,enabledRoles:{speaker_seconds:15,discussion_mode:'turns',action_deadline:false},lastEvent:'mafia_kill',lastDeaths:['p0'],eliminations:[{name:names[0],id:'p0',round:2,reason:'mafia_kill'}],discussion:{mode:'turns',status:state,complete:['off','done'].includes(state),order:players.slice(1).map(x=>x.id),index:1,speakerId:'p2',remainingMs:13000}};
 rememberEvent();renderHost();closeEliminationEffect();
 };
 window.make();
});
const menu=page.locator('.utility-menu>summary');

const app=page.locator('#app');
await page.evaluate(()=>document.fonts.ready);
assert.equal(await app.locator('.elimination-row').count(),1);
assert.equal((await app.innerText()).split('عبدالله').length-1,1);
await menu.click();
await page.locator('[data-phase-action="showMatchTools()"]').click();
assert.ok(await page.locator('.game-sheet').isVisible());
await page.keyboard.press('Escape');
await page.locator('.morning-seat button').first().click();
await page.locator('.morning-actions button').last().click();
assert.ok(await page.locator('#disciplineReason').isVisible());await page.keyboard.press('Escape');
await page.locator('.morning-seat button').first().click();
await page.evaluate(()=>{game.round++;renderHost()});
assert.equal(await page.locator('.morning-actions').count(),0);
await page.locator('.morning-history summary').click();await page.evaluate(()=>renderHost());
assert.ok(await page.locator('.morning-history').evaluate(d=>d.open));
await page.locator('.morning-history summary').click();
await page.evaluate(()=>{window.api=async payload=>{window.requested=payload;return {...game,discussion:{...game.discussion,status:'active'}}}});
await page.selectOption('.discussion-panel select','45');
await page.locator('[onclick*="startDiscussion"]').click();
assert.equal(await page.evaluate(()=>requested.seconds),45);
assert.ok(await page.locator('[data-discussion-vote]').isDisabled());
await page.evaluate(()=>{window.make('done');window.hostAction=a=>window.sent=a;});
await page.locator('[data-discussion-vote]').click();
assert.equal(await page.evaluate(()=>sent),'startVote');
await page.evaluate(()=>{window.make('off');game.lastEvent='';game.lastDeaths=[];game.eliminations=[];renderHost()});
assert.equal(await page.locator('.calm-night').count(),1);
await page.evaluate(()=>{window.make();game.lastDeaths.push('p1');renderHost()});
assert.equal(await page.locator('.morning-results .event').count(),1);
await page.evaluate(()=>{game.eliminations.push({id:'p1',name:'راشد',reason:'eliminated',round:2});renderHost()});
assert.equal(await page.locator('.morning-results .event').count(),0);
assert.equal(await page.locator('.elimination-row').count(),2);
await page.setViewportSize({width:1440,height:800});
await page.evaluate(()=>window.make());await menu.click();await page.locator('.theme-toggle').click();await page.mouse.click(770,110);
for(const [width,height] of [[390,844],[320,568],[844,390],[1280,640]]){
 await page.setViewportSize({width,height});
 await page.evaluate(()=>{game=null;document.querySelector('#app').innerHTML='';window.make('waiting',20);scrollTo(0,0)});
  await menu.click();
 for(const lang of ['ar','en']){
  if(lang==='en')await page.locator('.lang-toggle').click();
  await page.waitForTimeout(130);
  const boxes=await page.evaluate(()=>{const opts=document.querySelector('.utility-options'),r=opts.getBoundingClientRect();return [r.left,r.right,r.bottom,document.documentElement.scrollWidth,[...opts.children].filter(b=>!b.getAttribute('aria-label')||b.offsetHeight<44||b.scrollWidth>b.clientWidth+1||!getComputedStyle(b,'::after').content.includes(b.getAttribute('aria-label'))).map(b=>b.outerHTML.slice(0,110))]});
  assert.equal(await page.locator('[data-phase-action="showAdminQR()"]').getAttribute('aria-label'),lang==='ar'?'وضع الأدمن الخاص':'Private admin mode');
    assert.ok(boxes[0]>=0&&boxes[1]<=width+1&&boxes[2]<=height+1&&boxes[3]<=width&&boxes[4].length===0);
  await page.locator('.leave-room-option').click({trial:true});
 }
 await page.locator('.lang-toggle').click();await page.keyboard.press('Escape');
 if(width<=760||!await page.locator('.morning-roster').evaluate(d=>d.open))await page.locator('.morning-roster summary').click();
 await page.locator(width<=760?'.desk-list .morning-seat button':'.morning-seat button').last().click();
 await page.locator('.close-sheet').click();
}
for(const [width,height] of [[1280,640],[390,844],[320,568],[844,390]]){
 await page.setViewportSize({width,height});
 await page.evaluate(()=>{window.make('active',20);scrollTo(0,0)});
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.locator('.discussion-speaker .seat-id').innerText(),'3');
 assert.ok(await page.locator('.up-next').isVisible());
 if(width>=951){
   await page.locator('.table-toggle').click();
   assert.equal(await page.locator('.morning-main .discussion-panel .actions').isVisible(),false);
   await page.locator('.table-toggle').click();
   assert.equal(await page.locator('.morning-main .discussion-panel .actions').isVisible(),true);
 }
 await page.evaluate(()=>{game.discussion.remainingMs=4900;updateDiscussionClocks()});
 assert.ok(await page.locator('.discussion-clock.urgent').isVisible());
 // The inline roster is collapsed on phones until the player sheet opens.
 assert.equal(await page.locator('.morning-roster .speaking .seat-number').textContent(),'3');
 assert.equal(await page.locator('.morning-roster .seat-number').last().textContent(),'20');
 assert.equal(await page.locator('#eliminationNotice .seat-id').textContent(),'1');
 await page.evaluate(()=>{game.players[1].alive=false;renderHost()});
 assert.equal(await page.locator('.morning-roster .seat-number').first().textContent(),'3');
 assert.equal(await page.locator('.morning-roster summary b').textContent(),'18 / 20');
 for(const phase of ['day','night','vote','trial','verdict','nomination','reveal','paused']){
   await page.evaluate(phase=>{game.phase=phase;game.voteCount=0;game.accusedPlayer='p3';renderHost();},phase);
   const result=await page.evaluate(()=>{
     const buttons=[...document.querySelectorAll('[data-progress-primary],.discussion-panel .actions button,.discussion-clock')];
     const visible=buttons.every(el=>{const b=el.getBoundingClientRect();return b.height>0&&b.top>=0&&b.bottom<=innerHeight+1});
     return {visible,down:document.documentElement.scrollHeight-innerHeight,across:document.documentElement.scrollWidth-innerWidth};
   });
   assert.deepEqual(result,{visible:true,down:0,across:0},JSON.stringify([width,phase,result]));
 }
}
await page.evaluate(()=>{game=null;hostToken='';home()});
await page.waitForTimeout(120);assert.equal(await page.locator('.leave-room-option').count(),0);
assert.deepEqual(errors,[]);console.log('PASS: host morning, disclosure, menu labels, discussion, vote, player actions, mobile and desktop');
}finally{await browser.close()}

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
const tabs=page.locator('.studio-tabs button'),panes=page.locator('.lobby-pane-tabs button');
const click=action=>page.locator('[onclick="'+action+'"]:visible').click();
const issues=[];
const check=async(label)=>{
 await page.waitForTimeout(120);
 const fit=await page.evaluate(()=>Array.from(document.querySelectorAll('.host-lobby,.studio-content,.sheet-card,.studio-numbers,.studio-counter,.lobby-join,.lobby-players')).filter(el=>el.offsetWidth).map(e=>[e.className,e.scrollHeight-e.clientHeight,e.scrollWidth-e.clientWidth]));
 if(fit.some(x=>x[1]>1||x[2]>1))issues.push({label,fit});
 await page.screenshot({path:dir+'/'+label+'.png'});
};
await page.evaluate(()=>{game.players=Array.from({length:20},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true}));renderHost()});
for(const [width,height] of [[390,844],[320,568],[1280,640],[844,390],[568,320],[768,1024]]){
 await page.setViewportSize({width,height});
 await panes.first().click();await check('room'+width);
 await panes.last().click();await check('players'+width);
 await panes.nth(1).click();await tabs.nth(1).click();
 await click('roleNumbers()');await check('counts'+width);await page.keyboard.press('Escape');
}
await page.setViewportSize({width:390,height:844});
await page.evaluate(()=>{playerId='p0';enabledRoles=normalizeEnabledRoles({});renderHost()});
await tabs.first().click();
await click('setAutomaticGame(true)');
await tabs.last().click();await click('setActionDeadline(false)');
assert.equal(await page.locator('[onclick="cycleTimer(90)"]').count(),0);
await click('setActionDeadline(true)');await click('cycleTimer(90)');
await tabs.first().click();await click('setAutomaticGame(false)');
await click("toggleOption('mafia_recruitment')");await click("toggleOption('mafia_recruit_all_roles')");
await tabs.last().click();
await page.locator('.discussion-settings select').first().selectOption('group');
await page.locator('.discussion-settings select').last().selectOption('300');
await click('changeMafiaKillStart(1)');await click('toggleSound()');
await tabs.nth(2).click();
for(const action of ['toggleTrial(false)','setVotingVisibility(true)',"toggleOption('allow_no_vote')","toggleOption('reveal_dead_roles')",'toggleGodfatherReveal()', "toggleOption('mafia_no_repeat')","toggleOption('doctor_no_repeat')"])await click(action);
await tabs.nth(1).click();await click('roleNumbers()');
await page.getByRole('button',{name:'تقليل عدد المافيا'}).click();
await page.getByRole('button',{name:'زيادة أسئلة كل محقق'}).click();
await page.keyboard.press('Escape');
const payload=await page.evaluate(()=>JSON.parse(localStorage.getItem('mafia-host-preferences')));
assert.equal(payload.mafiaCount,2);assert.equal(payload.detectiveQuestions,4);
assert.equal(payload.phaseDuration,90);assert.equal(payload.soundEnabled,false);
for(const [key,v] of Object.entries({mafia_recruitment:true,mafia_recruit_all_roles:true,discussion_mode:'group',discussion_seconds:300,mafia_kill_start_round:3,public_voting:true,full_trial:false,allow_no_vote:false,godfather_innocent:false,mafia_no_repeat:true,doctor_no_repeat:false,reveal_dead_roles:true}))assert.equal(payload.enabledRoles[key],v,key);
await page.evaluate(()=>{enabledRoles=normalizeEnabledRoles({});applyHostPreferences(JSON.parse(localStorage.getItem('mafia-host-preferences')));renderHost()});
await click('setSetupStep(3)');
assert.deepEqual(await page.evaluate(()=>currentPreferences()),payload);
await page.evaluate(()=>{window.sent=[];api=async body=>{window.sent.push(body);return {...game,phase:'reveal'}};});
await click('startGame()');
const sent=await page.evaluate(()=>window.sent.filter(x=>x.action==='start'));
assert.equal(sent.length,1);assert.deepEqual(sent[0].enabledRoles,payload.enabledRoles);
for(const key of ['mafiaCount','detectiveCount','detectiveQuestions'])assert.equal(sent[0][key],payload[key]);
assert.deepEqual(errors,[]);assert.deepEqual(issues,[],JSON.stringify(issues));
console.log('PASS automatic mode, counts, timers, all rule switches, restored preferences and exact start payload');
}finally{await browser.close()}

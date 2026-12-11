import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {edgeFixture} from './helpers/edge-fixture.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const {db,handler}=await edgeFixture({fresh:true});
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://mafia.test') return route.abort();
    try {
      const body=await readFile(new URL('../dist'+url.pathname,import.meta.url));
      const contentType={html:'text/html',js:'application/javascript',css:'text/css'}[url.pathname.split('.').pop()];
      await route.fulfill({body,contentType:contentType||'application/octet-stream'});
    } catch {await route.fulfill({status:404,body:''});}
  });
  await page.goto('https://mafia.test/game.html');
  async function verifyScreen(view,expected,enabled) {
    assert.ok(view.players.every(p=>p.role===undefined),'Host roster should hide roles');
    await page.evaluate(state=>{game=state;renderHost();updatePhaseTimer();},view);
    assert.match(await page.locator('#app .hero .status').innerText(),expected);
    assert.equal(await page.locator('[data-timeout-action="resolveNight"]').isEnabled(),enabled);
  }
  for(const scenario of ['answered','no detective','timed out']){
    const count=scenario==='no detective' ? 0 : 1;
    let code,version=0;
    async function call(action,args={},status=200){
      const response=await handler(new Request('https://local.test/',{method:'POST',body:JSON.stringify({action,code,lifecycleVersion:version,...args})}));
      const result=await response.json();
      assert.equal(response.status,status,action+' '+result.error);
      version=result.lifecycleVersion??version;
      return result;
    }
    const login=await call('hostLogin',{pin:'12345678'});
    const created=await call('create',{hostAccessToken:login.hostAccessToken});
    code=created.code;
    const host={hostToken:created.hostToken},seats=[];
    for(const id of ['a','b','c','d']){
      const joined=await call('join',{id,name:id});seats.push({id,playerToken:joined.playerToken});
    }
    await call('start',{...host,mafiaCount:1,detectiveCount:count,enabledRoles:{detective:count>0,doctor:false,lawyer:false,jailer:false,full_trial:false,discussion_mode:'off',phase_seconds:30}});
    let detective,boss;
    for(const seat of seats){
      const view=await call('acknowledgeRole',seat);
      if(view.me.role==='detective')detective=seat;
      if(view.me.role==='mafia_boss')boss=seat;
    }
    assert.equal(Boolean(detective),count===1);
    const night=await call('beginNight',host);
    assert.equal(night.detectiveCount,count);
    if(detective){
      await verifyScreen(night,/بانتظار|Waiting/i,false);
      await call('resolveNight',host,409);
      if(scenario==='timed out'){
        await page.waitForFunction(()=>document.querySelector('#phaseTimer')?.textContent==='0',null,{timeout:40000});
        assert.equal(await page.locator('#app .hero .status').innerText(),'انتهت المهلة. تقدر تعلن الصباح الآن');
        assert.equal(await page.locator('[data-timeout-action="resolveNight"]').isEnabled(),true);
        assert.equal((await call('state',detective)).me.acted,false);
      }else{
        await call('act',{...detective,target:boss.id});
        await verifyScreen(await call('state',host),/اكتملت|complete/i,true);
      }
    }else{
      await verifyScreen(night,/لا يوجد محقق|no detective/i,true);
    }
    if(scenario==='timed out'){
      await page.evaluate(token=>{hostToken=token;},host.hostToken);
      await page.route('**/functions/v1/mafia-room*',async route=>{
        const payload=route.request().postDataJSON();
        assert.equal(payload.action,'resolveNight');
        const day=await call(payload.action,payload);
        assert.equal(day.phase,'day');
        await route.fulfill({json:day});
      },{times:1});
      await page.locator('[data-timeout-action="resolveNight"]').click();
      await page.getByRole('region',{name:/نتيجة الليل|Night result/i}).waitFor();
      assert.deepEqual((await call('state',detective)).me.investigationResults,[]);
    }else{
      assert.equal((await call('resolveNight',host)).phase,'day');
    }
    await call('startVote',host);
    for(const seat of seats)await call('vote',{...seat,target:seat===boss?'SKIP':boss.id});
    assert.equal((await call('resolveVote',host)).winner,'village');
    console.log('PASS complete match: '+scenario);
  }
}finally{await browser.close();await db.close();}

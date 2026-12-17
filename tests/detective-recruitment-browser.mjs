import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {edgeFixture} from './helpers/edge-fixture.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const {db,handler}=await edgeFixture({fresh:true});
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  let code, version=0;
  async function call(action,args={}) {
    const response=await handler(new Request('https://local.test/',{method:'POST',body:JSON.stringify({action,code,lifecycleVersion:version,...args})}));
    const result=await response.json();
    assert.equal(response.status,200,action+' '+result.error);
    version=result.lifecycleVersion??version;
    return result;
  }
  const handleRoute=async route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('/functions/v1/mafia-room')){
      const args=route.request().postDataJSON();
      return route.fulfill({json:await call(args.action,args)});
    }
    if(url.origin!=='https://mafia.test')return route.abort();
    try {
      const body=await readFile(new URL('../dist'+url.pathname,import.meta.url));
      return route.fulfill({body,contentType:({html:'text/html',js:'text/javascript',css:'text/css'})[url.pathname.split('.').pop()]||'application/octet-stream'});
    } catch {return route.fulfill({status:404});}
  };
  await page.route('**/*',handleRoute);
  await page.goto('https://mafia.test/game.html');
  const login=await call('hostLogin',{pin:'12345678'});
  const created=await call('create',{hostAccessToken:login.hostAccessToken});
  code=created.code;
  const host={hostToken:created.hostToken}, seats=[];
  for(const id of ['a','b','c','d','e','f']){
    const {playerToken}=await call('join',{id,name:'لاعب '+id});
    seats.push({id,playerToken});
  }
  await call('start',{...host,mafiaCount:1,detectiveCount:1,detectiveQuestions:3,enabledRoles:{mafia_recruitment:true,mafia_kill_start_round:2,detective:true,doctor:false,jailer:false,lawyer:false,discussion_mode:'off',allow_no_vote:true,full_trial:false}});
  const roles={};
  for(const seat of seats){
    const view=await call('acknowledgeRole',seat);
    roles[view.me.role]=seat;
  }
  const {citizen,detective,mafia_boss:boss}=roles;
  async function showDetective(){
    const state=await call('state',detective);
    await page.evaluate(({state,seat})=>{playerId=seat.id;playerToken=seat.playerToken;game=state;renderPlayer();},{state,seat:detective});
    return state;
  }
  await call('beginNight',host);
  for(const round of [1,2]){
    if(round===2)await call('offerRecruitment',{...boss,target:citizen.id});
    const night=await showDetective();
    assert.equal(night.round,round);
    await page.locator('button[data-target="'+citizen.id+'"]').click();
    await page.getByText('تم تسجيل فحصك لـلاعب '+citizen.id+'. النتيجة تطلع عند إعلان الصباح.',{exact:true}).waitFor();
    if(round===2) {
      const accepted=await call('answerRecruitment',{...citizen,target:'ACCEPT'});
      assert.equal(accepted.me.role,'citizen');
    }
    const saved=await showDetective();
    assert.deepEqual(saved.me.selectedIds,[citizen.id]);
    assert.equal(saved.me.investigationResults.some(r=>r.round===round),false);
    assert.equal(await page.locator('.investigation-verdict').count(),0);
    if(round===2) {
      await page.click('.seat-private');
      assert.equal(await page.innerText('.investigation-verdict'),'بريء');
      assert.match(await page.innerText('.private-verdict'),/الجولة 1/);
      await page.click('.close-sheet');
      const {me}=await call('state',citizen);
      while(Date.now()<me.recruitmentOffer.deadline){
        await call('state',host);
        await delay(Math.min(5000,Math.max(1,me.recruitmentOffer.deadline-Date.now()+20)));
      }
    }
    assert.equal((await call('resolveNight',host)).phase,'day');
    await showDetective();
    assert.equal(await page.locator('.investigated-name').count(),0);
    assert.equal(await page.locator('.seat-private.new-result').count(),1);
    const receipt=page.waitForResponse(r=>r.url().includes('mafia-room')&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='readNotices',{timeout:6000});
    await page.click('.seat-private');
    assert.ok((await receipt).ok());
    assert.equal(await page.locator('.investigated-name').first().innerText(),'لاعب '+citizen.id);
    assert.equal(await page.locator('.investigation-verdict').first().innerText(),round===2?'مافيا':'بريء');
    assert.equal((await call('state',citizen)).me.role,round===2?'mafia':'citizen');
    if(round===2)assert.deepEqual(await page.locator('.investigation-verdict').allInnerTexts(),['مافيا','بريء']);
    if(round===1){
      const fresh=await browser.newPage({serviceWorkers:'block'});
      await fresh.route('**/*',handleRoute);
      await fresh.goto('https://mafia.test/game.html');
      const state=await call('state',detective);
      assert.deepEqual(state.me.unreadNoticeIds,[]);
      await fresh.evaluate(({state,seat})=>{playerId=seat.id;playerToken=seat.playerToken;game=state;renderPlayer();},{state,seat:detective});
      assert.equal(await fresh.locator('.seat-private.new-result').count(),0);
      await fresh.click('.seat-private');
      assert.equal(await fresh.innerText('.investigation-verdict'),'بريء');
      await fresh.close();
      await call('startVote',host);
      await showDetective();
      assert.equal(await page.locator('.private-result').count(),0);
      await page.click('.seat-private');
      assert.equal(await page.innerText('.investigation-verdict'),'بريء');
      for(const seat of seats)await call('vote',{...seat,target:'SKIP'});
      assert.equal((await call('resolveVote',host)).phase,'night');
    }
  }
  // Use the real dawn payload and the same read-receipt route on both phones.
  for(const seat of [citizen,boss]){
    const phone=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    await phone.route('**/*',handleRoute);
    await phone.goto('https://mafia.test/game.html');
    const state=await call('state',seat);
    assert.equal(state.me.unreadNoticeIds.length,1);
    await phone.evaluate(({state,seat})=>{playerId=seat.id;playerToken=seat.playerToken;game=state;renderPlayer();},{state,seat});
    assert.equal(await phone.locator('.seat-chat-shortcut').count(),1);
    assert.doesNotMatch(await phone.innerText('#app'),/انضممت للمافيا|انضمّ لاعب/);
    const read=phone.waitForResponse(r=>r.url().includes('mafia-room')&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='readNotices',{timeout:6000});
    await phone.tap('.seat-private.new-result');
    assert.ok((await read).ok());
    const detail=await phone.innerText('.private-day');
    if(seat===citizen){
      assert.match(detail,/انضممت للمافيا/);
      assert.ok(detail.includes('لاعب '+boss.id));
      assert.ok(!detail.includes('لاعب '+detective.id));
    }else assert.ok(detail.includes('انضمّ لاعب '+citizen.id+' لفريقكم'));
    assert.deepEqual((await call('state',seat)).me.unreadNoticeIds,[]);
    await phone.tap('.hide-private');
    await phone.tap('.seat-chat-shortcut');
    await phone.locator('#chatText').waitFor({timeout:5000});
    if(seat===citizen){
      await phone.fill('#chatText','رسالة من العضو الجديد');
      await phone.tap('#chatSend');
    }
    await phone.getByText('رسالة من العضو الجديد',{exact:true}).waitFor({timeout:5000});
    await phone.close();
  }
  console.log('PASS: immediate private roster, per-seat notices and recruit-to-boss chat at dawn');
  console.log('PASS: same citizen, two nights, immediate private receipt, conversion visible only at dawn');
}finally{await browser.close();await db.close();}

import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {edgeFixture} from './helpers/edge-fixture.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
let browser,fixture;
before(async()=>{ fixture=await edgeFixture({fresh:true}); browser=await chromium.launch({channel:'msedge',headless:true}); });
after(async()=>{await browser?.close();await fixture?.db.close();});
async function tab(t, intercept){
  const page=await browser.newPage({serviceWorkers:'block'});
  t.after(()=>page.close());
  page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Host seat':undefined));
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.pathname.includes('/functions/v1/mafia-room')){
      const response=await fixture.handler(new Request('https://local.test/',{method:req.method(),headers:req.headers(),body:req.postData()||undefined}));
      if(intercept?.(req.postDataJSON(),response))return route.abort('connectionreset');
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if(url.origin!=='https://mafia.test')return route.abort();
    const file=url.pathname==='/'?'/game.html':url.pathname;
    try{return await route.fulfill({body:await readFile(new URL('../dist'+file,import.meta.url)),contentType:({html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp'})[file.split('.').pop()]||'application/octet-stream'});}
    catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto('https://mafia.test/?admin=1');
  return page;
}
async function create(page){
  await page.locator('#hostPin').fill('12345678');
  await page.locator('[onclick="loginHost()"]').click();
  await page.locator('[onclick="createRoom()"]').click();
  await page.waitForFunction(()=>game?.code);
  return page.evaluate(()=>game.code);
}
test('expired polling request cannot erase a newer saved seat',async t=>{
  const page=await tab(t);
  const result=await page.evaluate(async()=>{
    let rejectOld,started;
    const pending=new Promise(resolve=>started=resolve);
    api=async payload=>{if(payload.action==='state'){started();return new Promise((_,reject)=>rejectOld=reject);}return {};};
    game={code:'1111',phase:'lobby'};startPolling(false);await pending;
    game={code:'2222',phase:'lobby'};playerId='new-seat';playerToken='new-token';saveSession(false);startPolling(false);
    rejectOld(Object.assign(new Error('expired'),{code:'UNAUTHORIZED'}));
    await new Promise(resolve=>setTimeout(resolve,0));
    return [game?.code,readSavedSession()?.playerId,readSavedSession('2222')?.playerId];
  });
  assert.deepEqual(result,['2222','new-seat','new-seat']);
});
test('host recovers committed join after lost response and reload',async t=>{
  const joins=[];
  const page=await tab(t,(body,response)=>{if(body?.action==='join'){joins.push({id:body.id,status:response.status});return joins.length===1;}});
  const code=await create(page);
  assert.equal(await page.evaluate(()=>joinHostSeat()),false);
  await page.reload();await page.locator('button[onclick^="resumeGame("]').click();await page.waitForFunction(()=>game?.code);
  assert.equal(await page.evaluate(()=>joinHostSeat()),true);
  assert.equal(joins[0].id,joins[1].id);assert.deepEqual(joins.map(x=>x.status),[200,200]);
  assert.equal(await page.evaluate(()=>readSavedSession().playerId),joins[0].id);
  assert.equal((await fixture.db.query('select count(*)::int n from mafia_players where room_code=$1',[code])).rows[0].n,1);
});
test('stale resume success or rejection cannot replace a newer seat',async t=>{
  const page=await tab(t);
  for(const reject of [true,false]){
    const preserved=await page.evaluate(async reject=>{
      game={code:'1111'};hostToken='';playerId='old';playerToken='first';saveSession(false);
      let settle;
      api=()=>new Promise((yes,no)=>{settle=reject?()=>no(Object.assign(new Error(),{code:'UNAUTHORIZED'})):()=>yes({code:'1111'});});
      const old=resumeGame('1111');
      game={code:'2222',phase:'lobby'};playerId='new';playerToken='second';saveSession(false);
      startPolling(false);settle();await old;
      clearTimeout(pollTimer);
      return [game?.code,readSavedSession()?.playerId];
    },reject);
    assert.deepEqual(preserved,['2222','new']);
  }
});
test('an abandoned join cannot replace a newer seat or retry there',async t=>{
 const page=await tab(t);
 for(const response of ['success','SESSION_INVALID','NETWORK_ERROR']){
   const result=await page.evaluate(async response=>{
     joinForm('1111');document.querySelector('#playerName').value='First';
     let settle,calls=0;
     api=()=>{calls++;return new Promise((yes,no)=>settle=()=>response==='success'?yes({code:'1111'}):no(Object.assign(new Error(),{code:response})));};
     const old=joinRoom();
     joinForm('2222');game={code:'2222'};playerId='second';playerToken='second-token';saveSession(false);
     settle();await old;
     return [calls,game.code,playerId,readSavedSession().code,document.querySelector('#joinFeedback').hidden];
   },response);
   assert.deepEqual(result,[1,'2222','second','2222',true]);
 }
});
test('phase tones reuse one context and release it when leaving the page',async t=>{
  const page=await tab(t);
  await page.locator('#hostPin').click();
  const counts=await page.evaluate(async()=>{
    let created=0,closed=0,ended=0,tones=0;
    const finished=new Promise(resolve=>{
      const Native=window.AudioContext;
      window.AudioContext=class extends Native{
        constructor(){super();created++;}
        createOscillator(){
          const node=super.createOscillator();tones++;
          node.addEventListener('ended',()=>{if(++ended===2)resolve();});
          return node;
        }
        close(){closed++;return super.close();}
      };
    });
    soundEnabled=true;await signalPhase();await signalPhase();
    soundEnabled=false;await signalPhase();
    await finished;
    window.dispatchEvent(new Event('pagehide'));
    return {created,closed,ended,tones};
  });
  assert.deepEqual(counts,{created:1,closed:1,ended:2,tones:2});
});
test('unseen role has no identifying DOM or controls until explicit reveal',async t=>{
  const page=await tab(t);
  await page.evaluate(()=>{const players=['a','b'].map(id=>({id,name:id,alive:true}));playerId='a';game={code:'1234',phase:'reveal',round:1,matchId:'first',players,enabledRoles:{},me:{...players[0],role:'switcher',acknowledged:false}};renderPlayer();});
  const card=page.locator('.personal-role-card'),swap=page.locator('.switcher-reveal');
  assert.equal(await card.count(),0);assert.equal(await swap.count(),0);
  await page.getByRole('button',{name:'اكشف دوري'}).click();
  assert.ok(await card.isVisible());assert.ok(await swap.isVisible());
  await page.evaluate(()=>{game.me.role='mafia_boss';renderPlayer()});
  assert.equal(await card.count(),0);assert.equal(await swap.count(),0);
  await page.getByRole('button',{name:'اكشف دوري'}).press('Enter');assert.match(await card.getAttribute('aria-label'),/Godfather|العرّاب/);
});
test('corrupt per-room record still recovers ordinary player using pending join',async t=>{
  const host=await tab(t),code=await create(host),ids=[];
  const page=await tab(t,(body)=>{if(body?.action==='join'){ids.push(body.id);return ids.length===1;}});
  await page.goto('https://mafia.test/?room='+code);
  const join=async()=>{await page.locator('#playerName').fill('Player');await page.locator('[onclick="joinRoom()"]').click();};
  await join();await page.locator('#joinFeedback').waitFor();
  await page.evaluate(code=>localStorage.setItem(sessionKey(code),'{'),code);await page.reload();
  await join();await page.waitForFunction(()=>game?.me?.id,null,{timeout:3500});
  assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);
  assert.equal(await page.evaluate(()=>game.me.id),ids[0]);
});
test('a broken pending record alone does not block a fresh join',async t=>{
  const host=await tab(t),code=await create(host),page=await tab(t);
  await page.goto('https://mafia.test/?room='+code);
  await page.evaluate(code=>localStorage.setItem('mafia-pending-join-'+code,'{'),code);
  await page.locator('#playerName').fill('New player');
  await page.locator('[onclick="joinRoom()"]').click();
  await page.waitForFunction(()=>game?.me?.name==='New player');
  assert.ok(await page.evaluate(()=>Boolean(readSavedSession()?.playerToken)));
});


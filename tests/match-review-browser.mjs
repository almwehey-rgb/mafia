import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://mafia.test')return route.abort();
    try {
      const body=await readFile(new URL('../dist'+url.pathname,import.meta.url));
      const type={html:'text/html',js:'application/javascript',css:'text/css'}[url.pathname.split('.').pop()];
      await route.fulfill({body,contentType:type||'application/octet-stream'});
    } catch {await route.fulfill({status:404,body:''});}
  });
  await page.goto('https://mafia.test/game.html');
  await page.evaluate(()=>{
    const players=[{id:'p',name:'نورة',role:'citizen',alive:true},{id:'m',name:'مافيا',role:'mafia',alive:false}];
    game={code:'1234',matchId:'test',phase:'finished',winner:'village',round:2,players,enabledRoles:{},me:players[0],
      matchReview:{votes:{mafia:1,serial:0,total:1,abstained:0},exits:{mafia:1,serial:0,jester:0,total:1},
        players:players.map((p,i)=>({...p,score:i?null:10,opportunities:i?0:1,participated:i?0:1,aimed:i?0:1,assessed:i?0:1,hits:i?0:1,highlights:{}})),
        moment:{kind:"judge_saved",round:2},persuasion:{total:0,leaders:[],canVote:true,mine:null,candidates:players},
        personal:[{round:2,phase:'vote',choice:'m'}]}};
    renderPlayerContent();
  });
  assert.match(await page.locator('#app').innerText(),/القاضي|judge/i);
  await page.evaluate(()=>{api=async payload=>{
    if(payload.action!=='persuasionVote'||payload.target!=='m'||payload.matchId!=='test')throw Error('Unexpected vote');
    return {poll:{...game.matchReview.persuasion,mine:'m',total:1,leaders:[{name:'مافيا',count:1}]}};
  };});
  await page.locator('select[name=candidate]').selectOption('m');
  await page.locator('form[onsubmit] button').click();
  await page.getByText(/تم تسجيل صوتك|Your vote is recorded/).waitFor();
  await page.locator('[data-section="events"]').click();
  await page.locator('summary').filter({hasText:/أصواتي|ballot history/i}).click();
  assert.match(await page.locator('details[open]').innerText(),/مافيا/);
  for(const render of ['renderPlayerContent','renderSpectatorContent','renderHostContent']){
    await page.evaluate(name=>window[name](),render);
    assert.equal(await page.locator('.recap-host-tools').count(),Number(render==='renderHostContent'));
    await page.locator('[data-section="scores"]').click();
    assert.match(await page.locator('#app').innerText(),/10\/10/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  await page.evaluate(()=>{game.matchReview.players[0].name='لاعب'.repeat(18);renderPlayerContent();});
  const ratings=page.locator('.player-ratings');
  assert.equal(await ratings.locator('li').count(),2);
  assert.equal(await ratings.locator('.rating-score').innerText(),'10/10');
  assert.match(await ratings.locator('.rating-empty').innerText(),/فرصة|opportunity/i);
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    assert.ok(await ratings.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const guide=page.locator('.rating-guide');
  await guide.locator('summary').press('Enter');
  assert.equal(await guide.locator('p').isVisible(),true);
  await page.evaluate(()=>{
    game.players.forEach(p=>delete p.role);
    const review=game.matchReview;
    review.players=Array.from({length:20},(_,i)=>({...review.players[0],id:'p'+i,name:'لاعب '+(i+1)}));
    review.votes={total:0,mafia:0,serial:0,abstained:2};
    renderPlayerContent();
  });
  await page.locator('.recap-expand').click();
  const display=page.locator('#recapDisplay');
  assert.equal(await display.locator('.rating-portrait,form,details').count(),0);
  assert.equal(await display.locator('.recap-percent').first().innerText(),'—');
  assert.equal(await display.locator('.rating-card:visible').count(),6);
  await display.getByRole('button',{name:/السابق|Previous/}).click();
  assert.equal(await display.locator('.rating-card:visible').count(),2);
  assert.match(await display.innerText(),/لاعب 20/);
  await page.evaluate(()=>{
    game.matchReview.persuasion.leaders=[{name:'نورة',count:2}];
    game.matchReview.persuasion.total=2;
    syncRecapDisplay();
  });
  assert.match(await display.locator('.recap-poll').innerText(),/نورة/);
  assert.equal(await display.locator('.rating-card:visible').count(),2);
  await display.getByRole('button',{name:/التالي|Next/}).click();
  for(const [width,height] of [[320,630],[390,844],[768,1024],[1280,720],[1920,1080]]){
    await page.setViewportSize({width,height});
    assert.ok(await display.evaluate(el=>el.scrollWidth<=el.clientWidth));
    if(width>=1280)assert.ok(await display.evaluate(el=>el.scrollHeight<=el.clientHeight));
  }
  await page.keyboard.press('Escape');
  await display.waitFor({state:'detached'});
  await page.locator('.recap-expand').click();
  await page.evaluate(()=>{game.phase='lobby';syncRecapDisplay();});
  await display.waitFor({state:'detached'});
  await page.evaluate(()=>{
    game.phase='finished';game.canControl=false;game.me={id:'p0'};
    const review=game.matchReview;
    review.awards=[{kind:'impact',ids:['p0','p1'],value:2}];
    review.persuasion.received={p0:2};
    review.myDecisions=[{round:1,phase:'night',value:1,event:'found',targetName:'PRIVATE <sample>'}];
    review.players.forEach(p=>Object.assign(p,{participated:3,opportunities:4,correct:1,judged:2,goodUses:1,uses:1,helped:2,harmed:1,
      innocents:1,changes:1,decisions:[{round:1,phase:'night',event:'ability',value:1},{round:1,phase:'vote',event:'ballot',value:0}]}));
    renderPlayerContent();
  });
  await page.locator('[data-section="scores"]').click();
  const panel=page.locator('#reviewDetail');
  await page.locator('.rating-open').first().press('Enter');
  assert.match(await panel.innerText(),/PRIVATE <sample>/);
  assert.equal(await panel.locator('sample').count(),0);
  await panel.locator('.grade-facts summary').click();
  await page.evaluate(()=>{game.matchReview.persuasion.received.p0=3;syncRecapDisplay();});
  assert.equal(await panel.locator('[data-received]').innerText(),'3');
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  await page.locator('.rating-open').nth(1).click();
  assert.doesNotMatch(await panel.innerText(),/PRIVATE/);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  await page.locator('.recap-expand').click();
  for(const [width,height] of [[320,630],[390,844],[768,1024],[1280,720],[1920,1080]]){
    await page.setViewportSize({width,height});
    if(width>=1280)assert.ok(await display.evaluate(el=>el.scrollHeight<=el.clientHeight));
    for(const button of ['.award-open','.rating-open']){
      await display.locator(button).first().click();
      await panel.waitFor({state:'visible'});
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
      assert.doesNotMatch(await panel.innerText(),/PRIVATE/);
      if(button==='.award-open')assert.match(await panel.innerText(),/لاعب 2/);
      else assert.equal(await panel.locator('.review-axis').count(),4);
      await page.keyboard.press('Escape');
      await panel.waitFor({state:'detached'});
    }
  }
  await display.locator('.rating-open').first().click();
  await page.evaluate(()=>{game.matchId='replay';syncRecapDisplay();});
  await panel.waitFor({state:'detached'});
  await display.waitFor({state:'detached'});
  await page.setViewportSize({width:1256,height:640});
  await page.evaluate(()=>{
    hostToken='local';game.canControl=true;game.me=null;game.matchId='host-test';
    game.matchReview.personal=[];game.matchReview.persuasion.canVote=false;
    game.eliminations=[{id:'m',name:'يوسف',reason:'vote_eliminated',round:2}];
    syncHistoryMatch();
    localHistory=Array.from({length:12},(_,i)=>({phase:'day',round:i+1,event:'mafia_kill'}));
    showVictoryEffect=()=>true;renderHost();
  });
  const fit=()=>page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth);
  assert.ok(await fit());
  assert.equal(await page.locator('#eliminationNotice:visible,.timeline-item:visible').count(),0);
  assert.match(await page.innerText('.recap-kicker'),/الاستبعاد بالتصويت · يوسف/);
  await page.locator('[onclick="recapControls()"]').click();
  await page.locator('.recap-menu [onclick*="openRecapDisplay"]').click();
  await display.waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await display.waitFor({state:'detached'});
  await page.locator('[data-section="events"]').click();
  assert.equal(await page.locator('#eliminationNotice:visible').count(),1);
  const items=page.locator('.recap-log .timeline-item');
  assert.equal(await items.count(),3);
  assert.match(await items.first().innerText(),/12/);
  await page.locator('[onclick="turnRecapLog(1)"]').click();
  await page.evaluate(()=>renderHost());
  assert.match(await items.first().innerText(),/9/);
  assert.ok(await fit());
  await page.locator('[data-section="scores"]').click();
  await page.locator('[onclick="turnScores(1)"]').click();
  await page.evaluate(()=>renderHost());
  assert.equal(await page.locator('.rating-card:visible').count(),3);
  assert.match(await page.locator('.rating-card:visible').first().innerText(),/لاعب 4/);
  await page.locator('[data-section="result"]').click();
  for(const [width,height] of [[320,640],[390,844],[1256,640]]){
    await page.setViewportSize({width,height});
    assert.ok(await fit(),'Host summary fits '+width);
  }
  await page.locator('[onclick="recapControls()"]').click();
  await page.evaluate(()=>{game.matchId='next';renderHost();});
  assert.equal(await page.locator('.recap-menu').count(),0);
  assert.equal(await page.locator('.recap-log').count(),0);
  console.log('PASS host controls, compact summary, paged history and ratings');
  console.log('PASS analysis, awards, presentation privacy, replay and live counts');
  console.log('PASS mobile player, spectator and host recap, private history disclosure, and horizontal fit');
} finally {await browser.close();}

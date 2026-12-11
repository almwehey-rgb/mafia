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
  await page.locator('summary').filter({hasText:/أصواتي|ballot history/i}).click();
  assert.match(await page.locator('details[open]').innerText(),/مافيا/);
  for(const render of ['renderPlayerContent','renderSpectatorContent','renderHostContent']){
    await page.evaluate(name=>window[name](),render);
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
  console.log('PASS mobile player, spectator and host recap, private history disclosure, and horizontal fit');
} finally {await browser.close();}

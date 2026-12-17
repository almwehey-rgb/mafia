import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true,channel:'msedge'});
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!=='https://mafia.test')return route.abort();const file=url.pathname==='/'?'/game.html':url.pathname;try{const body=await readFile(new URL('../dist'+file,import.meta.url));const ext=file.split('.').pop();return route.fulfill({body,contentType:({html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',svg:'image/svg+xml'})[ext]||'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}});
try{
 await page.goto('https://mafia.test/');
 await page.evaluate(()=>{playerId='me';game={code:'1234',matchId:'match-1',phase:'night',round:1,players:[{id:'me',name:'أنا',alive:true},{id:'mate',name:'خالد',alive:true},{id:'village',name:'سالم',alive:true}],enabledRoles:{},settings:{},me:{id:'me',role:'mafia',alive:true,acknowledged:true,mafiaTeam:[{id:'me',name:'أنا',alive:true},{id:'mate',name:'خالد',alive:true}]}};renderPlayer();});
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:844});assert.ok(await page.locator('#mafiaTeamIntro').isVisible());assert.ok(await page.locator('#mafiaTeamIntro').getByText('خالد').isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.locator('#mafiaTeamIntro button').click();assert.equal(await page.locator('#mafiaTeamIntro').count(),0);
 await page.locator('.mafia-team-reference summary').click();assert.ok(await page.locator('.mafia-team-reference').getByText('خالد').isVisible());
 await page.evaluate(()=>renderPlayer());assert.equal(await page.locator('.mafia-team-reference').getAttribute('open'),'');assert.equal(await page.locator('#mafiaTeamIntro').count(),0);
 await page.evaluate(()=>{game.phase='day';renderPlayer();});assert.equal(await page.locator('.mafia-team-reference').count(),0);
 await page.click('.seat-private');await page.click('[onclick="viewSeatTeam()"]');assert.ok(await page.locator('.seat-menu').getByText('خالد').isVisible());
 await page.evaluate(()=>{game.me.role='citizen';delete game.me.mafiaTeam;renderPlayer();});assert.equal(await page.locator('.mafia-team-reference').count(),0);
 await page.evaluate(()=>{game.matchId='match-2';game.phase='night';game.me.role='mafia_boss';game.me.mafiaTeam=[{id:'me',name:'أنا',alive:true},{id:'mate',name:'خالد',alive:true}];renderPlayer();});
 assert.ok(await page.locator('#mafiaTeamIntro').getByText('خالد').isVisible());assert.ok(await page.locator('.mafia-team-reference').count());
 assert.deepEqual(errors,[]);console.log('PASS: private team introduction, dismissal, persistent reference and mobile layouts');
}finally{await browser.close();}

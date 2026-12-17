import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true,channel:'msedge'});const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!=='https://mafia.test')return route.abort();const file=url.pathname==='/'?'/game.html':url.pathname;try{const body=await readFile(new URL('../dist'+file,import.meta.url));const ext=file.split('.').pop();return route.fulfill({body,contentType:({html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',svg:'image/svg+xml'})[ext]||'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}});
try{
 await page.goto('https://mafia.test/');
 await page.evaluate(()=>{game={code:'1234',matchId:'m1',phase:'lobby',round:0,players:Array.from({length:6},(_,i)=>({id:'p'+i,name:'لاعب '+i,alive:true,connected:true})),enabledRoles:{},settings:{},me:{id:'p0',alive:true}};setupStep=1;lobbyPane='setup';renderHost();});
 const recruitment=page.locator("button[onclick=\"toggleOption('mafia_recruitment')\"]");await recruitment.click();
 const all=page.locator("button[onclick=\"toggleOption('mafia_recruit_all_roles')\"]");assert.equal(await all.getAttribute('aria-pressed'),'false');await all.click();assert.equal(await all.getAttribute('aria-pressed'),'true');assert.ok(await page.getByText(/ينتقل بالقرعة/).isVisible());
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:844});assert.ok(await all.isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{playerId='p0';game={code:'1234',matchId:'m1',phase:'night',round:2,players:[{id:'p0',name:'الطبيب',alive:true},{id:'p1',name:'الهدف',alive:true}],enabledRoles:{mafia_recruitment:true,mafia_recruit_all_roles:true},settings:{},me:{id:'p0',role:'doctor',alive:true,acknowledged:true,roleAbilityReady:true,doctorAvailable:true,recruitmentOffer:{response:'pending',open:true,deadline:Date.now()+30000}}};renderPlayer();});
 assert.ok(await page.getByText('عرض سرّي من المافيا',{exact:false}).isVisible());assert.ok(await page.getByText(/الهدف/).first().isVisible());
 await page.evaluate(()=>{game.phase='day';game.me.role='witch';game.me.inheritedRole={role:'witch',round:2};game.me.roleAbilityReady=false;delete game.me.recruitmentOffer;renderPlayer();});
 await page.click('.seat-private');assert.ok(await page.getByText(/تبدأ قدرتك الليلة التالية/).isVisible());await page.click('.close-sheet');
 await page.evaluate(()=>{game.me.role='jester';game.me.inheritedRole={role:'jester',round:2,confirmed:false};renderPlayer();});
 await page.getByRole('button',{name:'اكشف دوري'}).click();
 assert.ok(await page.getByText(/فوز المهرّج يبدأ بعد التأكيد/).isVisible());
 assert.ok(await page.getByRole('button',{name:'فهمت دوري الجديد'}).isVisible());
 await page.evaluate(()=>{game.phase='night';game.round=3;game.me={id:'p0',role:'mafia_boss',alive:true,acknowledged:true,mafiaTeam:[{id:'p0',name:'الرئيس'}],recruitment:{canOffer:true}};renderPlayer();});
 if(await page.locator('#mafiaTeamIntro').count())await page.click('#mafiaTeamIntro button');
 await page.getByRole('button',{name:'ليلة الخيانة'}).click();
 assert.ok(await page.getByText(/تجنيد أي دور خارج المافيا/).isVisible());
 await page.click('.close-sheet');
 await page.evaluate(()=>{game.me={id:'p0',role:'switcher',alive:true,acknowledged:true,switcherUsed:true};renderPlayer();});
 assert.ok(await page.getByText(/التبديل يكون مرة واحدة أثناء كشف الأدوار/).isVisible());assert.equal(await page.getByText(/مرة واحدة من الليلة الثانية/).count(),0);
 await page.evaluate(()=>{game.me={id:'p0',role:'cupid',alive:true,acknowledged:true,cupidAvailable:true,selectedIds:[],acted:false};renderPlayer();});
 assert.ok(await page.getByText(/اختر حبيبين/).isVisible());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);console.log('PASS: optional all-role recruitment, special-role offer and inherited role notice');
}finally{await browser.close();}

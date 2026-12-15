import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {extname} from 'node:path';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const external=process.env.PWA_ORIGIN;
let disconnected=false,update=false;
const server=createServer(async (req,res)=>{
  if(disconnected) return req.socket.destroy();
  const {pathname}=new URL(req.url,'http://localhost');
  const file=['/','/game','/game/'].includes(pathname)?'/index.html':pathname;
  const type={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json',
    '.css':'text/css','.webp':'image/webp','.png':'image/png'}[extname(file)];
  try {
    if(!type || !/^\/(assets\/)?[\w./-]+$/.test(file) || file.includes('..')) throw Error();
    let body=await readFile(new URL('../dist'+file,import.meta.url));
    if(update && file==='/sw.js') body=body.toString().replace(/mafia-[0-9a-f]{16}/,'mafia-1234567890abcdef');
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'}).end(body);
  } catch {res.writeHead(404).end();}
});
if(!external)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=external || 'http://127.0.0.1:'+server.address().port;
const context=await chromium.launchPersistentContext('',{headless:true,channel:'msedge',viewport:{width:390,height:844}});
const page=await context.newPage();
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(8500);
async function preview(name){
  if(!process.env.PWA_SHOTS) return;
  await mkdir(process.env.PWA_SHOTS,{recursive:true});
  await page.screenshot({path:process.env.PWA_SHOTS+'/'+name+'.png'});
}
try {
  await page.goto(origin+'/game',{waitUntil:'load'});
  await page.waitForFunction(()=>navigator.serviceWorker?.controller?.state==='activated');
  const cdp=await context.newCDPSession(page);
  async function network(offline){
    disconnected=offline;
    await context.setOffline(offline);
    await cdp.send('Network.overrideNetworkState',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  }
  const manifest=await cdp.send('Page.getAppManifest');
  assert.equal(manifest.errors.filter(e=>e.critical).length,0);
  assert.equal(JSON.parse(manifest.data).display,'standalone');
  const result=await cdp.send('Page.getInstallabilityErrors');
  console.log('Browser installability',JSON.stringify(result));
  assert.deepEqual(result.installabilityErrors,[]);
  const button=page.locator('.pwa-install');
  await button.waitFor();
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const bounds=await button.boundingBox(),admin=await page.locator('.admin-entry-link').boundingBox();
    assert.ok(bounds.height>=44 && bounds.width>=44);
    assert.ok(bounds.x+bounds.width<=admin.x || admin.x+admin.width<=bounds.x || bounds.y+bounds.height<=admin.y);
    if(width===390)await preview('install');
  }
  // Verify one click consumes a deferred event once, without installing on the test computer.
  await page.evaluate(()=>{
    window.prompts=0;
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=async()=>{window.prompts++;};
    event.userChoice=new Promise(done=>window.finishPrompt=done);
    window.dispatchEvent(event);
  });
  await button.click();
  assert.ok(await button.isDisabled());
  await page.evaluate(()=>window.finishPrompt({outcome:'dismissed'}));
  assert.equal(await page.evaluate(()=>window.prompts),1);
  await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
  assert.equal(await button.count(),0);
  await page.addInitScript(()=>{
    if(sessionStorage.getItem('simulateStandalone'))Object.defineProperty(navigator,'standalone',{value:true});
  });
  await page.evaluate(()=>sessionStorage.setItem('simulateStandalone','1'));
  await page.reload();
  assert.equal(await button.count(),0);
  await page.evaluate(()=>sessionStorage.removeItem('simulateStandalone'));
  await page.setViewportSize({width:390,height:844});
  const cacheKeys=await page.evaluate(async()=> {
    const cache=await caches.open('mafia-'+window.MAFIA_RELEASE);
    return (await cache.keys()).map(r=>new URL(r.url).pathname);
  });
  for(const key of ['/','/game.js','/pwa.js','/app-v64.css','/manifest.webmanifest'])assert.ok(cacheKeys.includes(key),key);
  const release=await page.evaluate(()=>window.MAFIA_RELEASE);
  page.on('requestfailed',r=>{if(r.url().includes('.js?'))console.log('failed',new URL(r.url()).pathname,r.failure());});
  await network(true);
  await page.goto(origin+'/');
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  await page.locator('#pwaOffline').waitFor();
  assert.equal(await page.evaluate(()=>window.MAFIA_RELEASE),release);
  await page.locator('.entry-host summary').click();
  await page.locator('#hostPassCode').waitFor();
  await preview('offline');
  await page.goto(origin+'/game?room=5137');
  assert.equal(await page.locator('#roomCode').inputValue(),'5137');
  assert.equal(await page.evaluate(async()=> (await caches.match(location.href))===undefined),true);
  if(!external)assert.equal(await page.evaluate(async()=> {
    try{await api({code:'5137',action:'state'});return false;}catch(e){return e.code==='NETWORK_ERROR';}
  }),true);
  await network(false);
  await page.locator('#pwaOffline').waitFor({state:'hidden'});
  assert.equal(await page.locator('#roomCode').inputValue(),'5137');
  if(!external){
    await page.route('**/functions/v1/mafia-room',route=>disconnected?route.abort():route.fulfill({status:403,json:{error:'UNAUTHORIZED'},headers:{'Access-Control-Allow-Origin':'*'}}));
    await page.evaluate(()=>localStorage.setItem('mafia-host-access-token','offline-fixture'));
    await network(true);
    await page.goto(origin+'/');
    await page.locator('.cinema-home').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('mafia-host-access-token')),'offline-fixture');
    await network(false);
    await page.locator('.public-entry').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('mafia-host-access-token')),null);
    await page.evaluate(()=>localStorage.setItem('mafia-session',JSON.stringify({code:'5137',playerId:'seat',playerToken:'seat-fixture'})));
    await network(true);
    await page.goto(origin+'/');
    await page.locator('.resume-primary').click();
    await page.locator('.resume-offline').waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mafia-session')).playerId),'seat');
    await network(false);
    await page.evaluate(()=>{localStorage.removeItem('mafia-session');game={code:'5137',phase:'vote'};});
    await network(true);
    assert.equal(await page.evaluate(async()=>{
      try{await api({action:'vote',code:'5137',target:'a'});}catch(e){return e.code;}
    }),'RECONNECTING');
    await network(false);
    update=true;
    await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.ready;
      await reg.update();
    });
    await page.waitForFunction(async()=> (await caches.keys()).includes('mafia-1234567890abcdef') &&
      !(await caches.keys()).includes('mafia-'+window.MAFIA_RELEASE));
    assert.equal(await page.evaluate(()=>game?.phase),'vote');
    console.log('PASS offline seat, offline vote guard and update without page reload');
  }
  const iphone=await context.newPage();
  await (await context.newCDPSession(iphone)).send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
  await iphone.addInitScript(()=>addEventListener('beforeinstallprompt',e=>{e.preventDefault();e.stopImmediatePropagation();},{capture:true}));
  await iphone.goto(origin+'/');
  await iphone.locator('.pwa-install').click({timeout:5000});
  assert.match(await iphone.locator('#pwaGuide').innerText(),/سفاري/);
  if(process.env.PWA_SHOTS)await iphone.screenshot({path:process.env.PWA_SHOTS+'/ios-guide.png'});
  await iphone.keyboard.press('Escape');
  await iphone.locator('#pwaGuide').waitFor({state:'detached',timeout:3000});
  assert.deepEqual(errors,[]);
  console.log('PASS install UI, standalone, offline boot and room link, network recovery, iOS help. Release',release);
} finally {
  await context.close();
  server.close();
}

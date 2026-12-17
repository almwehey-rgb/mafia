const CACHE = 'mafia-3d1b410a355342fa';
const SHELL = ["/","/manifest.webmanifest?v=efc3a6eb157b6df4","/ui-icons.js?v=a81a2f4a1f1f2852","/pwa.js?v=1d2261fba131d1ae","/controls.js?v=f2e3c8cc1238fb06","/discussion.js?v=318c30be03445001","/feature-loader.js?v=99a0332c0b60b905","/game.js?v=7efc70f05d5dc6f7","/device-link.js?v=65a2e4a373439b87","/web-vitals.js?v=8890ec954757ea8e","/live-tools.js?v=8ba49b6ca229466a","/studio-worker.js?v=c1720f4296b4c89b","/studio.js?v=afc3b3f7a11dd079","/device-tools.js?v=d65ac172330045d1","/screen-fit.js?v=5557921c6184dd87","/app-v64.css?v=cca738cbef712dc3","/assets/mafia-gold-icon.webp","/assets/cinema-city.webp","/assets/apple-touch-icon-v2.png","/assets/app-icon-192-v2.png"];
self.addEventListener('push',event=>{
  event.waitUntil((async()=>{
    const views=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const onScreen=views.some(v=>v.visibilityState==='visible');
    await self.registration.showNotification('مافيا · Mafia',{
      body:'تغيّرت المرحلة. افتح اللعبة للمتابعة. / New phase. Open the game.',
      tag:'mafia-phase',icon:'/assets/app-icon-192-v2.png',silent:onScreen,
    });
    if(!onScreen)await self.navigator.setAppBadge?.(1).catch(()=>{});
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const views=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const open=views.find(v=>['/','/game','/game.html'].includes(new URL(v.url).pathname));
    if(open)return open.focus();
    return self.clients.openWindow('/?quick=resume');
  })());
});
const pages = new Set(['/', '/index.html', '/game', '/game/', '/game.html']);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Install the complete, versioned shell together before retiring the previous release.
    await cache.addAll(SHELL.map(path => new Request(path, {cache:'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    await Promise.all((await caches.keys()).filter(key => /^mafia-[0-9a-f]{16}$/.test(key) && key!==CACHE)
      .map(key => caches.delete(key)));
  })());
});

self.addEventListener('fetch', event => {
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==self.location.origin || request.headers?.has('authorization')) return;
  if(request.mode==='navigate') {
    if(!pages.has(url.pathname)) return;
    // Keep the original address for room links. Never persist query strings or invitations.
    event.respondWith(fetch(request).catch(async error=>{
      const fallback=await caches.open(CACHE).then(cache=>cache.match('/')).catch(()=>null);
      if(fallback) return fallback;
      throw error;
    }));
    return;
  }
  const image=url.pathname.startsWith('/assets/') && /\.(webp|png|jpe?g|svg)$/.test(url.pathname);
  const resource=/^\/[\w.-]+\.(css|js|webmanifest)$/.test(url.pathname);
  if((!image && !resource) || (url.search && !/^\?v=[a-f0-9]+$/.test(url.search))) return;

  let finishCache;
  event.waitUntil(new Promise(resolve=>{finishCache=resolve;}));
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE).catch(()=>null);
    const cached=await cache?.match(request).catch(()=>undefined);
    if(cached && (image || SHELL.includes(url.pathname+url.search))) return cached;
    try {
      const response=await fetch(request);
      if(cache && response.ok && response.type==='basic' && !response.redirected &&
         !/private|no-store/i.test(response.headers?.get('cache-control') || '')) {
        const copy=response.clone();
        const finish=finishCache;
        finishCache=()=>{};
        Promise.resolve().then(()=>cache.put(request,copy)).catch(()=>{}).finally(finish);
      }
      return response;
    } catch(error) {
      if(cached) return cached;
      throw error;
    }
  })().finally(()=>finishCache()));
});

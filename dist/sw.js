const CACHE = 'mafia-dcbc16599cb41cb1';
const SHELL = ["/","/manifest.webmanifest?v=50f86b09ce89f21c","/ui-icons.js?v=a81a2f4a1f1f2852","/pwa.js?v=bfe37fb2d5fab815","/controls.js?v=92405d75fd4572cf","/discussion.js?v=c058c437c03d7496","/feature-loader.js?v=99a0332c0b60b905","/game.js?v=8fa846fd5467277e","/screen-fit.js?v=5b0867b8833c5513","/app-v64.css?v=d82a7aa55a134244","/assets/mafia-gold-icon.webp","/assets/cinema-city.webp","/assets/apple-touch-icon-v2.png","/assets/app-icon-192-v2.png"];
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

(() => {
  const standalone=matchMedia('(display-mode: standalone)');
  const installed=()=>standalone.matches || navigator.standalone===true || installedHere;
  const t=(ar,en)=>document.documentElement.lang==='en'?en:ar;
  const app=document.getElementById('app');
  const offline=document.getElementById('pwaOffline');
  let installedHere=false, pending=null, prompting=false;

  function updateNetwork() {
    offline.hidden=navigator.onLine!==false;
    if(!offline.hidden) offline.textContent=t('أنت بدون إنترنت. تحتاج اتصال للدخول إلى الغرفة ومتابعة اللعب.',
      'You’re offline. Reconnect to join a room or continue playing.');
  }

  function showInstructions() {
    if(document.getElementById('pwaGuide')) return;
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const mobile=/Android/.test(navigator.userAgent);
    const steps=apple ? [
      t('افتح اللعبة في سفاري واضغط «مشاركة».','Open the game in Safari and tap Share.'),
      t('اختر «إضافة إلى الشاشة الرئيسية».','Choose Add to Home Screen.'),
      t('فعّل «فتح كتطبيق ويب» إذا ظهر، ثم اضغط «إضافة».','Turn on Open as Web App if shown, then tap Add.')
    ] : mobile ? [
      t('افتح اللعبة في Chrome واضغط القائمة ⋮.','Open the game in Chrome and tap the ⋮ menu.'),
      t('اختر «إضافة إلى الشاشة الرئيسية» ثم «تثبيت».','Choose Add to Home screen, then Install.')
    ] : [
      t('افتح اللعبة في Chrome أو Edge.','Open the game in Chrome or Edge.'),
      t('اضغط أيقونة التثبيت في شريط العنوان أو اختر تثبيت الموقع من القائمة.','Select the install icon in the address bar or install the site from the browser menu.')
    ];
    const dialog=document.createElement('dialog');
    dialog.id='pwaGuide';
    dialog.setAttribute('data-no-translate','');
    dialog.setAttribute('aria-labelledby','pwaTitle');
    dialog.innerHTML=`<img width="72" height="72" src="/assets/app-icon-192-v2.png" alt="">
      <h2 id="pwaTitle">${t('ثبّت مافيا','Install Mafia')}</h2>
      <ol>${steps.map(step=>'<li>'+step+'</li>').join('')}</ol>
      <p>${t('تحتاج اتصال بالإنترنت للعب مع أصحابك.','An internet connection is required to play with friends.')}</p>
      <form method="dialog"><button autofocus>${t('تم','Got it')}</button></form>`;
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
  }

  async function install() {
    if(installed() || prompting) return;
    if(!pending) return showInstructions();
    const event=pending;
    pending=null;
    prompting=true;
    syncButton();
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      if(!installed()) showInstructions();
    } finally {
      prompting=false;
      syncButton();
    }
  }

  function syncButton() {
    const target=app.querySelector('.admin-entry-bar, .cinema-home, .resume-card');
    if(!target) return;
    let button=target.querySelector('.pwa-install');
    if(installed()) { button?.remove(); return; }
    if(!button) {
      button=document.createElement('button');
      button.type='button';
      button.className='pwa-install';
      button.setAttribute('data-no-translate','');
      button.innerHTML='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg><span></span>';
      button.onclick=install;
      if(target.matches('.admin-entry-bar')) target.prepend(button);
      else target.append(button);
    }
    button.disabled=prompting;
    button.querySelector('span').textContent=t('تثبيت اللعبة','Install game');
  }

  addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    pending=event;
    syncButton();
  });
  addEventListener('appinstalled',()=>{
    installedHere=true;
    pending=null;
    document.getElementById('pwaGuide')?.close();
    syncButton();
  });
  standalone.addEventListener?.('change',syncButton);
  new MutationObserver(syncButton).observe(app,{childList:true});
  new MutationObserver(()=>{syncButton();updateNetwork();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  for(const type of ['online','offline','pageshow']) addEventListener(type,updateNetwork);
  updateNetwork();
  syncButton();

  if('serviceWorker' in navigator && isSecureContext) {
    addEventListener('load',async()=>{
      try {
        const registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
        if(!registration?.update)return;
        // No forced reload or replay of game actions when a release activates.
        let lastCheck=Date.now();
        const check=()=>{
          if(document.hidden || !navigator.onLine || Date.now()-lastCheck<15*60000)return;
          lastCheck=Date.now();
          registration.update().catch(()=>{});
        };
        document.addEventListener('visibilitychange',check);
        setInterval(check,15*60000);
        addEventListener('online',()=>registration.update().catch(()=>{}));
      } catch {
        if(navigator.onLine) console.warn('Mafia offline start is unavailable.');
      }
    },{once:true});
  }
})();

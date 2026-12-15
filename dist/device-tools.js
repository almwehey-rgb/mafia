// The companion UI only receives the current view. No roles or credentials in the TV, history or notifications.
(() => {
  const link=window.deviceLink, t=discussionText, app=$('#app');
  const active=()=>Boolean(game?.code && !['finished','lobby'].includes(game.phase));
  const saving=()=>localStorage.getItem('mafia-save-power')==='yes';
  const privacy=()=>localStorage.getItem('mafia-cover')!=='off';
  const keepOn=()=>localStorage.getItem('mafia-awake')!=='off';
  const status=message=>{const el=$('#deviceStatus');if(el)el.textContent=message;};
  const esc=value=>escapeHtml(String(value??''));
  const button=(id,ar,en,description='')=>`<button type="button" data-device="${id}"><span>${t(ar,en)}</span>${description?'<small>'+description+'</small>':''}</button>`;
  const winner=key=>({mafia:t('فازت المافيا','Mafia won'),village:t('فازت القرية','Village won'),jester:t('فاز المهرّج','Jester won'),serial_killer:t('فاز القاتل المتسلسل','Serial killer won'),survivor:t('فاز الناجي','Survivor won'),cancelled:t('أُلغيت المباراة','Cancelled')})[key]||t('تعادل','Draw');
  const phase=()=>t(phaseName(),({night:'Night',day:'Day',reveal:'Role reveal',trial:'Trial',vote:'Vote',nomination:'Nomination',paused:'Paused',verdict:'Verdict',finished:'Finished',lobby:'Lobby'})[game?.phase]||'');
  let wake,waking=false,pip,tv,curtain,panel,lastMs=null,badge=-1,update=false,session='',previousPhase='',passBusy=false;
  const awake=()=>game && !curtain && game.phase!=='finished' && !document.hidden && !link.muted() && keepOn() && !saving();
  async function syncWake(){
    if(!awake()){if(wake){const handle=wake;wake=null;await handle.release().catch(()=>{});}return;}
    if(wake || waking || !navigator.wakeLock)return;
    waking=true;
    try{
      const handle=await navigator.wakeLock.request('screen');
      if(!awake()){await handle.release();return;}
      wake=handle;
      handle.addEventListener('release',()=>{if(wake===handle)wake=null;},{once:true});
    }catch{}finally{waking=false;}
  }
  function cover(){
    if(!game?.code || tv || curtain || spectatorMode || (!link.muted() && (!privacy() || !active())))return;
    if(typeof closeAdminView==='function' && $('#secretAdmin'))closeAdminView();
    if($('.game-sheet'))closeSheet();
    panel?.close();
    personalCardState={key:'',open:false};
    disclosedCard='';
    if(game.me && !roleAcknowledged() && !game.canControl && active() && game.phase!=='paused')showCardCover();
    document.querySelectorAll('.personal-role-card').forEach(card=>selectRoleView(card,false));
    document.querySelectorAll('.role-reference[open]').forEach(el=>el.open=false);
    const dialog=curtain=document.createElement('dialog');
    dialog.id='deviceCover';
    dialog.setAttribute('data-no-translate','');
    dialog.innerHTML=`<img src="/assets/mafia-gold-icon.webp" width="96" alt=""><h2>${t('شاشتك مخفية','Your screen is hidden')}</h2>
      <p>${link.muted()?t('المباراة مفتوحة في تبويب آخر.','This game is open in another tab.'):t('تأكد إن الشاشة لك وحدك.','Make sure only you can see the screen.')}</p>
      ${button('continue','متابعة المباراة','Continue game')}`;
    dialog.oncancel=e=>e.preventDefault();
    dialog.querySelector('button').onclick=()=>{
      link.claim();dialog.close();link.sync();globalThis.refreshRoomNow?.();
    };
    dialog.onclose=()=>{dialog.remove();if(curtain===dialog)curtain=null;syncWake();};
    document.body.append(dialog);dialog.showModal();
    syncWake();
  }
  function badgeSync() {
    const me=game?.me;
    let needed=false;
    if(active() && game.phase!=='paused' && !spectatorMode){
      needed=!!(me?.alive && (!me.acknowledged || (['vote','nomination','verdict'].includes(game.phase) &&
        !(game.phase==='verdict' && game.accusedPlayer===me.id) && !me.voted) ||
        (game.phase==='day' && clientDiscussion().speakerId===me.id) ||
        (game.phase==='trial' && game.accusedPlayer===me.id) || me.recruitmentOffer?.open && me.recruitmentOffer.response==='pending'));
      if(game.canControl && game.phase==='night' && canAnnounceMorning())needed=true;
    }
    if(badge===Number(needed) || link.muted())return;
    badge=Number(needed);
    const task=needed?navigator.setAppBadge?.(1):navigator.clearAppBadge?.();
    task?.catch(()=>{});
  }
  function conn(){
    if(!navigator.onLine || $('#reconnect')?.classList.contains('show'))return t('استعادة الاتصال…','Reconnecting…');
    const speed=lastMs===null?'':(' · '+lastMs+t(' مللي ثانية',' ms'));
    return (link.ready()?t('اتصال فوري','Live'):t('تحديث دوري','Polling'))+speed;
  }
  function clock(){
    const discussion=game.phase==='day'?clientDiscussion():null;
    const ms=discussion && discussion.status!=='off'?discussion.remainingMs:clientPhaseRemaining();
    if(!active() || game.phase==='paused'|| !Number.isFinite(ms))return '—';
    const s=Math.max(0,Math.ceil(ms/1000));
    return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  }
  function paintDisplays(){
    if(!game){tv?.close();pip?.close();return;}
    for(const root of [tv,pip?.document].filter(Boolean)){
      const write=(sel,value)=>{const el=root.querySelector(sel);if(el && el.textContent!==String(value))el.textContent=value;};
      write('[data-tv-clock]',clock());
      write('[data-tv-phase]',game.phase==='finished'?winner(game.winner):phase());
      write('[data-tv-round]',game.phase==='lobby'?t('الحضور · ','Players · ')+(game.players?.length||0):t('الجولة ','Round ')+game.round);
    }
    if(!tv)return;
    const players=game.players || [];
    const d=game.phase==='day'?clientDiscussion():null;
    const speaker=d?.status==='active'?players.find(p=>p.id===d.speakerId):null;
    const lobby=game.phase==='lobby';
    tv.querySelector('[data-tv-qr]').hidden=!lobby;
    tv.querySelector('[data-tv-clock]').hidden=lobby;
    const headline=lobby?t('امسح للانضمام','Scan to join'):speaker?t('يتكلم الحين · ','Speaking · ')+speaker.name:
      ['vote','nomination','verdict'].includes(game.phase)?t('الأصوات المسجّلة · ','Votes cast · ')+(game.voteCount||0):'';
    tv.querySelector('[data-tv-caption]').textContent=headline;
    const roster=JSON.stringify([lobby,speaker?.id,players.map(p=>[p.name,p.alive])]);
    if(tv.dataset.roster!==roster){
    tv.dataset.roster=roster;
    tv.querySelector('[data-tv-people]').innerHTML=players.map(p=>`<li class="${!p.alive && !lobby?'out':''} ${speaker?.id===p.id?'talking':''}">${!p.alive && !lobby?'× ':''}<bdi>${esc(p.name)}</bdi></li>`).join('');
    }
    const summary=game.phase==='finished' && game.matchReview ? game.matchReview.players.map(p=>p.name+' '+(p.score===null?'—':p.score+'/10')).join('  •  '):'';
    const footer=tv.querySelector('[data-tv-summary]');
    if(footer.textContent!==summary)footer.textContent=summary;
  }
  function openTV(){
    if(!game || tv)return;
    liveTools.hangup();
    panel?.close();
    const dialog=tv=document.createElement('dialog');
    dialog.id='mafiaTV';dialog.setAttribute('data-no-translate','');
    dialog.innerHTML=`<header><strong>MAFIA · ${esc(game.code)}</strong><span data-tv-round></span>${screen.orientation?.lock&&dialog.requestFullscreen?button('landscape','عرض أفقي','Landscape'):''}${button('close','إغلاق','Close')}</header>
      <main><h1 data-tv-phase></h1><div data-tv-clock dir="ltr"></div><img data-tv-qr alt="QR"><h2 data-tv-caption></h2>
      <ul data-tv-people></ul><p data-tv-summary></p></main>`;
    dialog.querySelector('[data-device="close"]').onclick=()=>dialog.close();
    let locked=false,entered=false;
    const landscape=dialog.querySelector('[data-device="landscape"]');
    if(landscape)landscape.onclick=async()=>{
      try{
        if(locked){screen.orientation.unlock();locked=false;landscape.textContent=t('عرض أفقي','Landscape');return;}
        if(!document.fullscreenElement){await document.documentElement.requestFullscreen();entered=true;}
        await screen.orientation.lock('landscape');
        if(!dialog.open){screen.orientation.unlock();return;}
        locked=true;landscape.textContent=t('فك التثبيت','Unlock');
      }catch{landscape.textContent=t('دوّر الجهاز يدويًا','Rotate manually');}
    };
    dialog.onclose=()=>{if(locked)screen.orientation.unlock();if(entered&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});dialog.remove();if(tv===dialog)tv=null;if(document.hidden)cover();};
    document.body.append(dialog);dialog.showModal();paintDisplays();
    const draw=()=>{if(tv===dialog && game)dialog.querySelector('[data-tv-qr]').src=roomQrSource(location.origin+'/game?room='+game.code);};
    if(typeof qrcode==='function')draw();else loadFeatureScript('/qrcode.js').then(draw).catch(()=>dialog.querySelector('img').removeAttribute('src'));

  }
  async function mini(){
    if(pip && !pip.closed){pip.close();return;}
    if(!window.documentPictureInPicture)return status(t('المتصفح ما يدعم النافذة المصغّرة.','Mini window is unavailable.'));
    const win=pip=await documentPictureInPicture.requestWindow({width:330,height:188});
    win.document.body.innerHTML='<main style="font:700 22px Tahoma, sans-serif;text-align:center"><span data-tv-phase></span> · <span data-tv-round></span><div data-tv-clock style="font:800 55px system-ui;color:#f2ce8b"></div></main>';
    win.document.body.style.cssText='background:#101115;color:#fff;display:grid;place-items:center;height:100vh;margin:0';
    win.onpagehide=()=>{if(pip===win)pip=null;};
    paintDisplays();panel?.close();
  }

  let archivePromise, remembered='';
  function archive(){
    return archivePromise ||= new Promise((resolve,reject)=>{
      const req=indexedDB.open('mafia-recaps',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('matches',{keyPath:'match'});
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>resolve(req.result);
    });
  }
  async function records(op,value){
    const db=await archive();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('matches',op==='getAll'?'readonly':'readwrite');
      const store=tx.objectStore('matches');
      const req=op==='put'?store.put(value):store[op]();
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  async function remember(){
    if(!game?.matchId || !game.matchReview || game.phase!=='finished' || spectatorMode || remembered===game.matchId || localStorage.getItem('mafia-archive')==='off')return;
    const row=matchStudio.snapshot(game);
    remembered=row.match;
    try{await records('put',row);}catch{remembered='';}
  }
  async function historyView(){
    const body=$('#deviceBody'),before=body?.firstElementChild;
    const rows=(await records('getAll')).sort((a,b)=>b.time-a.time);
    const scores=rows.filter(r=>r.score!==null);
    const mean=scores.length?(scores.reduce((n,r)=>n+r.score,0)/scores.length).toFixed(1):'—';
    if(!body?.isConnected||body.firstElementChild!==before)return;
    body.recapRows=rows;
    body.innerHTML=`<div class="device-history"><p>${t('المباريات','Matches')} · ${rows.length}  |  ${t('متوسط تقييمي','My average')} · ${mean}</p>
      <small>${t('السجل على جهازك. يحفظ النتائج العامة، ودورك النهائي فقط إذا فعّلت حفظه. لا يحفظ الأصوات الخاصة.','Local public results, plus your own final role if enabled. No private ballots.')}</small>
      ${rows.map((r,i)=>`<details><summary>${winner(r.winner)} · ${new Date(r.time).toLocaleDateString(document.documentElement.lang)} · ${r.rounds} ${t('جولات','rounds')}</summary>
        <p>${t('دقّة الشعب','Village accuracy')} · ${r.total?Math.round(r.hits/r.total*100)+'%':'—'}</p>
        ${r.players.map(p=>'<div><bdi>'+esc(p.name)+'</bdi><bdi dir="ltr">'+(p.score??'—')+'/10</bdi></div>').join('')}
        ${button('recap'+i,'إعادة وبطاقات','Replay & cards')}
        ${r.eligible?button('verify'+i,r.verified?'✓ بشرية سليمة · إلغاء':'تأكيد مباراة بشرية سليمة',r.verified?'Verified · undo':'Mark healthy human game'):''}</details>`).join('')}
      ${button('career','مسيرتي والتوازن','Career & balance')}
      ${button('archive',localStorage.getItem('mafia-archive')==='off'?'تفعيل الحفظ':'إيقاف الحفظ',localStorage.getItem('mafia-archive')==='off'?'Enable history':'Disable history')}
      ${rows.length?button('clear','مسح السجل','Clear history'):''}${button('back','رجوع','Back')}</div>`;
  }

  const base64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const supportsKeys=()=>window.PublicKeyCredential && PublicKeyCredential.parseCreationOptionsFromJSON && PublicKeyCredential.parseRequestOptionsFromJSON && PublicKeyCredential.prototype.toJSON;
  async function passKey(register){
    if(passBusy)return;
    if(!supportsKeys())return status(t('حدّث متصفحك لاستخدام مفتاح المرور.','Update your browser to use passkeys.'));
    const token=hostAccessToken, current=()=>token===hostAccessToken && !game && panel?.open;
    passBusy=true;
    try{
      const auth=register?{hostAccessToken:token}:{};
      const action=register?'register':'login';
      const {options,requestId}=await link.request(action+'Start',auth);
      if(!current())return;
      const credential=register?
        await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)}):
        await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
      if(!credential || !current())return;
      const result=await link.request(action+'Finish',{...auth,requestId,credential:credential.toJSON()});
      if(!current())return;
      if(register){status(t('تم تسجيل مفتاح المرور.','Passkey added.'));return;}
      hostAccessToken=result.hostAccessToken;
      localStorage.setItem('mafia-host-access-token',hostAccessToken);
      panel.close();renderHostHome();loadHostPreferences();
    }finally{passBusy=false;}
  }
  const pushEnabled=()=>localStorage.getItem('mafia-push-room')===game?.code;
  async function push(){
    const remove=pushEnabled();
    const auth=link.credentials();
    if(!remove && await Notification.requestPermission()!=='granted')return status(t('اسمح بالإشعارات من إعدادات جهازك.','Allow notifications in device settings.'));
    const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,10000))]);
    let sub=await registration.pushManager.getSubscription();
    if(remove){
      if(sub){
        await link.request('unsubscribe',{endpoint:sub.endpoint});
        await sub.unsubscribe();
      }
      localStorage.removeItem('mafia-push-room');
    }else{
      const {publicKey}=await link.request('pushKey',auth);
      if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:base64(publicKey)});
      if(game?.code!==auth.code || game.matchId!==auth.matchId)throw Error();
      await link.request('subscribe',{...auth,endpoint:sub.endpoint});
      localStorage.setItem('mafia-push-room',game.code);
    }
    settings();status(remove?t('توقفت التنبيهات','Notifications disabled'):t('تم تفعيل تنبيهات الغرفة.','Room notifications enabled.'));
  }
  function switchTools(render){
    if(!document.startViewTransition || saving() || active() || matchMedia('(prefers-reduced-motion: reduce)').matches)return render();
    return document.startViewTransition(render).updateCallbackDone;
  }
  // Use presence transitions observed by this host. No network telemetry from other devices.
  const presence=new Map();
  function trackPresence(){
    if(!game?.canControl){presence.clear();return;}
    for(const p of game.players||[]){
      if(p.isBot)continue;
      const prev=presence.get(p.id);
      const until=prev?.online===false && p.connected?Date.now()+60000:prev?.until;
      presence.set(p.id,{online:p.connected,until});
    }
  }
  function networkRows(){
    if(!game?.canControl)return '';
    return (game.players||[]).filter(p=>!p.isBot).map(p=>{
      const state=!p.connected?t('غائب أو انقطع','Away or offline'):
        presence.get(p.id)?.until>Date.now()?t('متقطّع · عاد خلال دقيقة','Intermittent · recently back'):t('متصل','Online');
      return `<div><bdi>${esc(p.name)}</bdi><span>${state}</span></div>`;
    }).join('');
  }
  function settings(){
    const container=$('#deviceBody');
    if(!container)return;
    const switcher=(id,ar,en,on)=>button(id,ar,en,on?t('مفعّل ✓','On ✓'):t('متوقف','Off'));
    const network=networkRows();
    const supportsPush='serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
    container.innerHTML=`<div class="device-grid">
      ${game?.phase==='finished'&&game.matchReview?button('studio','إعادة وبطاقات','Replay & cards'):''}
      ${game?button('tv','وضع التلفزيون','TV view',t('معلومات عامة فقط','Public information only')):button('tvJoin','ربط شاشة تلفزيون','Connect a TV',t('بكود الغرفة كمتفرج','Join with a room code as a spectator'))}
      ${game?button('mini','المؤقت المصغّر','Mini timer',window.documentPictureInPicture?t('المرحلة والوقت فقط','Phase and time only'):t('غير مدعوم هنا','Not supported here')):''}
      ${navigator.wakeLock?switcher('wake','إبقاء الشاشة مضيئة','Keep screen awake',keepOn()&&!saving()):''}
      ${switcher('privacy','إخفاء اللعبة عند المغادرة','Hide when switching apps',privacy())}
      ${switcher('battery','توفير البطارية','Battery saver',saving())}
      ${button('history','سجل المباريات','Match history',t('محفوظ على الجهاز','Stored on this device'))}
      ${game && !spectatorMode && game.phase!=='finished'?button('push',pushEnabled()?'إيقاف التنبيهات':'تنبيهات المرحلة',pushEnabled()?'Disable alerts':'Phase notifications',supportsPush?t('لهذه المباراة فقط · بدون أسماء أو أدوار','This match only · no roles or names'):t('ثبّت اللعبة على جهاز يدعم الإشعارات','Install on a supported device')):''}
      ${!game && !hostAccessToken?button('login','الدخول بمفتاح المرور','Sign in with a passkey'):''}
      ${!game && hostAccessToken?button('register','إضافة مفتاح مرور','Add a passkey',t('تأكيد الجهاز أو البصمة','Device verification'))+button('removeKeys','إلغاء مفاتيح الاستضافة','Revoke host passkeys'):''}
      ${button('career','مسيرتي والتوازن','Career & balance',t('الأوسمة وحصاد المواسم','Medals & seasons'))}
      ${navigator.storage?.persist?button('persist','حماية حفظ السجل','Request persistent storage'):''}
      ${liveTools.buttons(button,switcher)}
      ${update && !active()?button('reload','تحديث اللعبة','Update game'):''}</div>
      <p>${t('توفير البطارية يخفف المؤثرات ويسمح بإطفاء الشاشة.','Battery saver reduces effects and allows screen sleep.')}</p>
      ${game?`<section class="device-network"><b data-speed>${conn()}</b><section data-connections>${network}</section></section>`:''}
      ${update && active()?'<p>'+t('التحديث جاهز بعد نهاية المباراة.','Update available after the match.')+'</p>':''}`;
  }
  async function handle(action){
    const flip=(key,value,yes='yes',no='off')=>localStorage.setItem(key,value?no:yes);
    if(/^(recap|verify)\d+$/.test(action)){
      const row=$('#deviceBody').recapRows?.[Number(action.replace(/\D/g,''))];
      if(!row)return;
      if(action.startsWith('recap'))return matchStudio.studio(row);
      if(row.eligible){
        if(!row.verified&&!confirm(t('هل لعبها بشر بالكامل، وانتهت دون عطل أثّر في النتيجة؟','Only humans and no outcome-changing faults?')))return;
        await records('put',{...row,verified:!row.verified});return historyView();
      }
      return;
    }
    switch(action){
      case 'studio':if(game?.phase==='finished'&&game.matchReview)return matchStudio.studio(matchStudio.snapshot(game));return;
      case 'career':return matchStudio.career(records);
      case 'roleSave':flip('mafia-save-role',matchStudio.opt());return matchStudio.career(records);
      case 'persist':return status(await navigator.storage.persist()?t('فعّل المتصفح التخزين الدائم لهذا الموقع.','Persistent storage enabled.'):t('المتصفح لم يمنح التخزين الدائم.','Storage persistence was not granted.'));
      case 'dashboard':case 'table':case 'team':return liveTools.handle(action);
      case 'score':case 'vitals':case 'hangup':await liveTools.handle(action);break;
      case 'wake':flip('mafia-awake',keepOn());break;
      case 'battery':flip('mafia-save-power',saving());break;
      case 'privacy':flip('mafia-cover',privacy());break;
      case 'archive':flip('mafia-archive',localStorage.getItem('mafia-archive')!=='off');return historyView();
      case 'clear':if(confirm(t('مسح كل الملخصات من هذا الجهاز؟','Clear all recaps from this device?'))){await records('clear');return historyView();}return;
      case 'history':return switchTools(historyView);
      case 'back':return switchTools(settings);
      case 'login':return passKey(false);
      case 'register':return passKey(true);
      case 'removeKeys':
        if(confirm(t('إلغاء كل مفاتيح المرور لهذه الاستضافة على كل الأجهزة؟','Revoke all passkeys for this host on all devices?'))){
          await link.request('removeKeys',{hostAccessToken});status(t('تم إلغاء مفاتيح المرور.','Passkeys revoked.'));
        }return;
      case 'push':
        if(!('PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator))return status(t('افتح اللعبة من الشاشة الرئيسية على جهاز يدعم الإشعارات.','Use the installed app on a supported device.'));
        return push();
      case 'tv':return openTV();
      case 'tvJoin':{
        panel.close();spectatorForm();
        $('#spectatorName').value=t('شاشة العرض','TV');
        const join=$('[onclick="joinSpectator()"]');
        join.removeAttribute('onclick');
        join.onclick=async()=>{join.disabled=true;try{await joinSpectator();if(game && spectatorMode)openTV();}finally{join.disabled=false;}};
        return;
      }
      case 'mini':return mini();
      case 'reload':if(!active())location.reload();return;
    }
    sync();syncWake();settings();
  }
  function menu(action){
    if(panel?.open)return;
    document.querySelector('.utility-menu')?.removeAttribute('open');
    const dialog=panel=document.createElement('dialog');
    dialog.id='deviceTools';dialog.setAttribute('data-no-translate','');dialog.setAttribute('aria-labelledby','deviceTitle');
    dialog.innerHTML=`<header><h2 id="deviceTitle">${t('أدوات اللعبة','Game tools')}</h2><form method="dialog"><button>${t('إغلاق','Close')}</button></form></header>
      <div id="deviceBody"></div><div id="deviceStatus" role="status"></div>`;
    dialog.onclose=()=>{if(panel===dialog)panel=null;dialog.remove();};
    dialog.onclick=async e=>{
      const control=e.target.closest('[data-device]');
      if(!control || control.disabled || control.onclick)return;
      control.disabled=true;status('');
      try{await handle(control.dataset.device);}
      catch(error){status(error?.name==='NotAllowedError'?t('أُلغيت العملية أو لم يُسمح بها.','Cancelled or not allowed.'):t('تعذّر إتمام العملية. تحقق من الاتصال ودعم جهازك.','Unable to finish. Check your connection and device support.'));}
      finally{control.disabled=false;}
    };
    document.body.append(dialog);settings();dialog.showModal();
    if(action)dialog.querySelector('[data-device="'+action+'"]')?.click();
  }
  function installControls(){
    const options=$('.utility-options');
    if(options && !$('#deviceMenu')){
      const b=document.createElement('button');b.id='deviceMenu';b.type='button';b.className='room-action';b.textContent=t('أدوات اللعبة','Game tools');b.onclick=()=>menu();options.prepend(b);
    }
    const entry=app.querySelector('.auth-card,.public-entry>.card');
    if(entry && !hostAccessToken && !entry.querySelector('.device-key') && supportsKeys() && isSecureContext){
      const b=document.createElement('button');b.type='button';b.className='device-key';b.textContent=t('دخول بمفتاح المرور','Use a passkey');b.onclick=()=>menu('login');entry.append(b);
    }
  }
  function sync(){
    link.sync();
    liveTools.sync();
    matchStudio.observe(game);
    installControls();
    document.body.classList.toggle('device-saving',saving());
    if(!game && curtain)curtain.close();
    const key=game?.code || '';
    if(session!==key){
      if(session){tv?.close();pip?.close();curtain?.close();panel?.close();}
      presence.clear();
      session=key;lastMs=null;
    }
    trackPresence();
    const nowPhase=game?.phase||'';
    if(nowPhase!==previousPhase){
      if(nowPhase==='finished' && pushEnabled())localStorage.removeItem('mafia-push-room');
      if(nowPhase==='lobby' && previousPhase && previousPhase!=='lobby' && pushEnabled())localStorage.removeItem('mafia-push-room');
      if(previousPhase && nowPhase && !document.hidden && !curtain && !saving() && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        // Do not snapshot the preceding screen: it can contain private cards.
        app.animate?.([{opacity:.7,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:155,easing:'ease-out'});
      }
      previousPhase=nowPhase;
      if(panel?.open && !passBusy)settings();
      syncWake();
    }
    if(game && (document.hidden || link.muted()))cover();
    badgeSync();remember();paintDisplays();
    const updateButton=$('#deviceUpdate');
    updateButton.hidden=!update || active();
  }
  function boot(){
    const banner=document.createElement('button');
    banner.id='deviceUpdate';banner.hidden=true;banner.textContent=t('نسخة جديدة جاهزة · تحديث','New version ready · Update');
    banner.onclick=()=>handle('reload');app.before(banner);
    new MutationObserver(sync).observe(app,{childList:true});
    sync();
    const query=new URLSearchParams(location.search);
    if(query.has('sharedUrl')||query.has('sharedText')){
      const parts=[query.get('sharedUrl'),query.get('sharedText')].filter(Boolean).join(' ').split(/\s+/);
      history.replaceState(null,'',location.pathname);
      for(const part of parts){
        let url;
        try{url=new URL(part);}catch{continue;}
        const code=url.searchParams.get('room');
        if(url.origin!==location.origin||!['/','/game','/game.html'].includes(url.pathname)||!/^\d{4}$/.test(code||''))continue;
        history.replaceState(null,'','/game?room='+code);
        if(!game)home();
        break;
      }
      return;
    }
    const quick=query.get('quick');
    if(quick){
      history.replaceState(null,'',location.pathname);
      if(quick==='join')joinForm();
      if(quick==='resume' && readSavedSession())resumeGame();
      if(quick==='history')menu('history');
    }
    setInterval(()=>{
      const meter=$('[data-speed]');
      if(meter){
        meter.textContent=conn();
        const roster=$('[data-connections]'),html=networkRows();
        if(roster && roster.innerHTML!==html)roster.innerHTML=html;
      }
      if(tv || pip)paintDisplays();
      if(game)badgeSync();
    },1000);
  }
  window.deviceTools={menu,cover,saving,miniOpen:()=>!!pip,latency:ms=>{lastMs=ms;},sync};
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)cover();
    syncWake();badgeSync();
  });
  addEventListener('pagehide',()=>{cover();wake?.release().catch(()=>{});pip?.close();});
  addEventListener('pageshow',syncWake);
  addEventListener('focus',syncWake);
  new MutationObserver(()=>{if($('#deviceMenu'))$('#deviceMenu').textContent=t('أدوات اللعبة','Game tools');}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  navigator.serviceWorker?.addEventListener('controllerchange',async()=>{
    try{
      const latest=await (await fetch('/release.json',{cache:'no-store'})).json();
      if(latest.release && latest.release!==window.MAFIA_RELEASE){update=true;sync();}
    }catch{}
  });
  if(document.readyState!=='complete')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();

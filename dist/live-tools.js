(() => {
 const t=discussionText,link=window.deviceLink;
 const service=new URL(API).origin+'/functions/v1/mafia-live';
 async function send(action,fields,keepalive=false){
   const r=await fetch(service,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,...fields}),keepalive,signal:AbortSignal.timeout(6500)});
   if(!r.ok)throw Error('Unavailable');
   return r.json();
 }
 const opted=()=>localStorage.getItem('mafia-vitals')==='yes';
 const values={},counts={script:0,network:0,rejected:0};
 const error=k=>{if(opted())counts[k]++;};
 addEventListener('error',()=>error('script'));
 addEventListener('unhandledrejection',()=>error('rejected'));
 for(const key of ['LCP','CLS','INP'])window.webVitals?.['on'+key]?.(metric=>{
   values[key.toLowerCase()]=Math.round(metric.value*(key==='CLS'?1000:1));
 },{reportAllChanges:true});
 let lastSent=0;
 async function report(){
   if(!game?.matchId||spectatorMode||!opted()||link.muted()||!navigator.onLine||Date.now()-lastSent<55000)return;
   lastSent=Date.now();
   const batch={...counts};
   try{
     await send('metrics',{...link.credentials(),values:{...values,...batch}},true);
     for(const k in counts)counts[k]=Math.max(0,counts[k]-batch[k]);
   }catch{}
 }
 let dashTimer;
 async function dashboard(){
   if(!hostAccessInfo?.isOwner || !hostAccessToken)return;
   const box=$('#deviceBody'),token=hostAccessToken;
   box.innerHTML='<section id="liveStats" class="device-network" aria-live="polite"></section>';
   const el=$('#liveStats');
   const line=(name,n)=>'<div><span>'+name+'</span><b dir="ltr">'+(Number.isFinite(n)?n:'—')+'</b></div>';
   clearTimeout(dashTimer);
   async function run(){
     if(!el.isConnected||hostAccessToken!==token||!hostAccessInfo?.isOwner)return;
     try{
       const s=await send('dashboard',{hostAccessToken:token});
       if(hostAccessToken!==token||!el.isConnected)return;
       el.innerHTML='<h2>'+t('النشاط الآن','Activity now')+'</h2>'+line(t('غرف فيها لاعبون متصلون','Rooms with online players'),s.rooms)+line(t('لاعبون متصلون','Connected seats'),s.online)+
        '<p>'+t('آخر ساعة · المئين ٧٥ للقياسات الاختيارية بالمللي ثانية، عدا ثبات التخطيط','Last hour · optional samples, p75 in ms except CLS')+'</p>'+
        line(t('عينات','Samples'),s.samples)+line(t('استجابة الخادم','Round trip'),s.rtt)+line('LCP',s.lcp)+line('INP',s.inp)+line('CLS',s.cls===null?null:s.cls/1000)+
        line(t('أخطاء الصفحة','Page errors'),s.script)+line(t('انقطاع الطلبات','Failed requests'),s.network)+line(t('أخطاء غير معالجة','Unhandled rejections'),s.rejected)+
        '<small>'+t('يتحدّث كل ١٥ ثانية','Updates every 15 seconds')+'</small>';
     }catch{el.textContent=t('تعذّر تحميل القياسات','Metrics unavailable');}
     if(el.isConnected)dashTimer=setTimeout(run,15000);
   }
   el.textContent=t('جاري التحديث…','Loading…');
   box.insertAdjacentHTML('beforeend','<button data-device="back">'+t('رجوع','Back')+'</button>');
   await run();
 }
 // Short chords use the existing phase audio context. Nothing plays while a mic is open.
 const music=()=>localStorage.getItem('mafia-score')==='yes';
 let musicTimer,notes=[],theme='';
 function silence(){
   clearInterval(musicTimer);
   for(const osc of notes)try{osc.stop();}catch{}
   notes=[];theme='';
 }
 function soundtrack(){
   const scales={night:[110,164.81,130.81,123.47],day:[146.83,220,293.66,246.94],trial:[98,116.54,130.81,116.54],vote:[110,116.54,110,146.83],verdict:[87.31,130.81,103.83,98],nomination:[146.83,155.56,146.83,130.81]};
   const key=game?.phase;
   if(!music()||!soundEnabled||!scales[key]||call||document.hidden||link.muted()||$('#deviceCover')||window.deviceTools?.saving())return silence();
   if(theme===key)return;
   silence();
   const Audio=window.AudioContext||window.webkitAudioContext;
   if(!Audio)return;
   if(!phaseAudio||phaseAudio.state==='closed')phaseAudio=new Audio();
   const ctx=phaseAudio;
   ctx.resume().catch(()=>{});
   let i=0;
   function play(){
     if(ctx.state!=='running'||!soundEnabled||document.hidden||!music()||call||game?.phase!==key)return silence();
     const osc=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime;
     osc.frequency.value=scales[key][i++%4];osc.type='triangle';
     gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.018,at+.14);
     gain.gain.exponentialRampToValueAtTime(.0001,at+1.6);
     osc.connect(gain).connect(ctx.destination);notes.push(osc);
     osc.onended=()=>{osc.disconnect();gain.disconnect();notes=notes.filter(o=>o!==osc);};
     osc.start();osc.stop(at+1.65);
   }
   theme=key;
   musicTimer=setInterval(play,key==='night'?1850:key==='day'?1550:950);
   if(ctx.state==='running')play();
 }
 let call=null;
 function allowed(channel){
   if(!game?.me?.alive||!playerToken||spectatorMode||game.enabledRoles?.kids_mode||link.muted()||document.hidden)return false;
   return channel==='team'?chatAllowed()&&['day','night'].includes(game.phase):['lobby','day'].includes(game.phase);
 }
 function valid(c){return call===c&&allowed(c.channel)&&c.auth.matchId===game.matchId&&c.auth.round===game.round&&c.auth.phase===game.phase&&c.auth.playerToken===playerToken;}
 function drop(peer){
   peer.pc.close();peer.audio.srcObject=null;peer.audio.remove();
 }
 function hangup(){
   const c=call;if(!c)return;
   call=null;clearTimeout(c.next);clearTimeout(c.watchdog);
   c.stream?.getTracks().forEach(track=>track.stop());
   c.peers.forEach(drop);c.peers.clear();c.bar?.remove();
   if(c.sent)send('voice',{...c.auth,packets:[],leave:true},true).catch(()=>{});
 }
 function refreshVoice(c){
   if(!valid(c)||!c.bar)return;
   const n=[...c.peers.values()].filter(p=>p.pc.connectionState==='connected').length;
   c.bar.querySelector('span').textContent=(c.channel==='team'?t('صوت الفريق','Team'):t('الطاولة','Table'))+' · '+n+'/'+c.peers.size;
   if([...c.peers.values()].some(p=>p.pc.connectionState==='failed'))c.bar.querySelector('span').textContent+=t(' · تعذّر ربط بعض الأجهزة',' · Some connections failed');
   c.bar.querySelector('[data-unlock]').hidden=![...c.peers.values()].some(p=>p.blocked);
 }
 function makePeer(c,id){
   const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
   const audio=document.createElement('audio'),peer={pc,audio};
   c.peers.set(id,peer);audio.autoplay=true;
   pc.ontrack=e=>{
     if(!valid(c))return;
     audio.srcObject=new MediaStream([e.track]);
     audio.play().catch(()=>{peer.blocked=true;refreshVoice(c);});
   };
   pc.onconnectionstatechange=()=>refreshVoice(c);
   pc.addTrack(c.stream.getAudioTracks()[0],c.stream);
   return peer;
 }
 async function describe(c,to,pc,offer){
   await pc.setLocalDescription(offer?await pc.createOffer():await pc.createAnswer());
   if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
     const end=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;resolve();};
     const timer=setTimeout(end,2600);
     pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')end();};
   });
   if(valid(c))c.out.push({to,description:pc.localDescription.toJSON()});
 }
 async function tick(c){
   if(!valid(c)){if(c===call)hangup();return;}
   c.sent=true;
   try{
     const {peers,messages}=await send('voice',{...c.auth,packets:c.out.splice(0,6)});
     if(!valid(c))return;
     clearTimeout(c.watchdog);c.watchdog=setTimeout(()=>{if(c===call)hangup();},9500);
     for(const [id,peer] of c.peers)if(!peers.includes(id)){drop(peer);c.peers.delete(id);}
     await Promise.all(peers.map(async id=>{
       const existing=c.peers.get(id);
       const {pc}=existing||makePeer(c,id);
       if(messages[id]){
         const msg=messages[id];
         if(msg.type!==(c.auth.call<id?'answer':'offer'))return;
         await pc.setRemoteDescription(msg);
         if(msg.type==='offer')await describe(c,id,pc,false);
       }else if(!existing&&c.auth.call<id)await describe(c,id,pc,true);
     }));
     refreshVoice(c);
     if(valid(c))c.next=setTimeout(()=>tick(c),c.out.length?200:1700);
   }catch{if(c===call)hangup();}
 }
 async function voice(channel){
   if(call){hangup();return;}
   if(!allowed(channel))return;
   if(!confirm(t('اتصال مباشر عبر خدمة Google STUN قد يُظهر عنوان الشبكة للمشاركين. يبدأ مكتومًا ويتوقف عند تبدّل المرحلة أو مغادرة الشاشة. لا تسجّل اللعبة الصوت.','Direct audio uses Google STUN and may expose your IP to peers. Starts muted and ends on phase change or leaving the screen. No recording.')))return;
   const c=call={channel,peers:new Map(),out:[],auth:{...link.credentials(),channel,phase:game.phase,round:game.round,call:crypto.randomUUID()}};
   delete c.auth.hostToken;silence();
   try{
     const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
     if(!valid(c)){stream.getTracks().forEach(track=>track.stop());if(call===c)hangup();return;}
     c.stream=stream;
     const track=stream.getAudioTracks()[0];track.enabled=false;track.onended=()=>{if(call===c)hangup();};
     const bar=c.bar=document.createElement('section');
     bar.id='voiceBar';
     bar.innerHTML='<span></span><button data-mic></button><button data-unlock hidden>'+t('سماع','Listen')+'</button><button data-stop>'+t('إنهاء','End')+'</button>';
     const mic=bar.querySelector('[data-mic]');
     const label=()=>mic.textContent=track.enabled?t('كتم الميكروفون','Mute mic'):t('فتح الميكروفون','Unmute mic');
     label();mic.onclick=()=>{if(!valid(c))return hangup();track.enabled=!track.enabled;label();};
     bar.querySelector('[data-stop]').onclick=hangup;
     bar.querySelector('[data-unlock]').onclick=()=>c.peers.forEach(p=>p.audio.play().then(()=>{p.blocked=false;refreshVoice(c);}).catch(()=>{}));
     document.body.prepend(bar);$('#deviceTools')?.close();refreshVoice(c);tick(c);
   }catch(e){if(call===c)hangup();throw e;}
 }
 function sync(){
   if(call&&(!valid(call)||$('#deviceCover')||$('#mafiaTV')))hangup();
   soundtrack();
 }
 function buttons(button,switcher){
   const supported=window.RTCPeerConnection&&navigator.mediaDevices?.getUserMedia;
   return (call?button('hangup','إنهاء الصوت','End voice'):
     (supported&&allowed('table')?button('table','صوت الطاولة','Table audio',t('تدخل مكتومًا','Join muted')):'')+
     (supported&&allowed('team')?button('team','صوت المافيا','Mafia audio',t('الأعضاء الأحياء فقط','Living members only')):''))+
     switcher('score','موسيقى المراحل','Phase music',music())+
     switcher('vitals','مشاركة قياسات الأداء','Share performance metrics',opted())+
     (!game&&hostAccessInfo?.isOwner?button('dashboard','مراقبة الأداء','Live analytics'):'');
 }
 async function handle(key){
   if(key==='dashboard')return dashboard();
   if(key==='table'||key==='team')return voice(key);
   if(key==='hangup')hangup();
   if(key==='score')localStorage.setItem('mafia-score',music()?'off':'yes');
   if(key==='vitals'){
     if(!opted()&&!confirm(t('شارك أوقات الأداء وأعداد الأخطاء لمدة ٢٤ ساعة دون أسماء أو نصوص أو أدوار. تقدر توقف المشاركة بأي وقت.','Share timings and error counts for 24 hours without names, messages or roles. You can opt out anytime.')))return;
     localStorage.setItem('mafia-vitals',opted()?'off':'yes');
     if(opted())report();else counts.network=counts.rejected=counts.script=0;
   }
   sync();
 }
 window.liveTools={sync,buttons,handle,hangup,error,latency:n=>values.rtt=n,report};
 setInterval(report,60000);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){hangup();silence();report();}else sync();});
 addEventListener('offline',hangup);
 addEventListener('storage',e=>{if(e.key==='mafia-vitals'&&!opted())counts.network=counts.rejected=counts.script=0;});
 document.addEventListener('mafia-secondary',hangup);
 addEventListener('pagehide',()=>{hangup();silence();});
})();

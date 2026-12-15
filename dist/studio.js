(() => {
 const t=discussionText,esc=s=>escapeHtml(String(s??'')),rtl=()=>document.documentElement.lang!=='en';
 const role=r=>roleNames[r]?.split(' / ')[rtl()?0:1]||'—';
 const opt=()=>localStorage.getItem('mafia-save-role')==='yes';
 const winLabel=w=>({mafia:t('فازت المافيا','Mafia won'),village:t('فازت القرية','Village won'),jester:t('فاز المهرّج','Jester won'),serial_killer:t('فاز القاتل المتسلسل','Serial killer won'),survivor:t('فاز الناجي','Survivor won')})[w]||t('تعادل','Draw');
 const score=n=>Number.isFinite(n)?n+'/10':'—';
 const pct=(x,n)=>n?Math.round(100*x/n)+'%':'—';
 let match,prior=new Map(),exits=new Map();
 function observe(g){
   if(match!==g?.matchId){prior.clear();exits.clear();match=g?.matchId;}
   if(!g?.matchId||g.phase==='lobby')return;
   for(const p of g.players||[]){
     const announced=g.eliminations?.find(e=>e.id===p.id);
     if(!p.alive && (announced||prior.get(p.id)) && p.name){
       const round=announced?.round||g.round;
       const names=exits.get(round)||[];
       if(!names.includes(p.name))names.push(p.name);
       exits.set(round,names);
     }
     prior.set(p.id,p.alive);
   }
 }
 function snapshot(g){
   const review=g.matchReview,me=review.players.find(p=>p.id===g.me?.id);
   const rules=Object.entries(normalizeEnabledRoles(g.enabledRoles||{})).filter(([k,v])=>['boolean','number','string'].includes(typeof v)&&!['mafia_kill_enabled','paused_phase'].includes(k)).sort();
   const size=g.players.length,mafia=g.mafiaCount;
   const lineup=JSON.stringify([size,mafia,g.detectiveCount,g.detectiveQuestions,rules]);
   const eligible=!!g.canControl&&!g.enabledRoles?.solo_mode&&!g.players.some(p=>p.isBot)&&size>=4&&size===review.players.length&&['village','mafia','serial_killer','jester','survivor'].includes(g.winner);
   const r=g.me?.role;
   const team=['mafia','mafia_boss'].includes(r)?'mafia':['survivor','jester','serial_killer'].includes(r)?r:'village';
   const won=!!me&&(me.id===g.survivorWinner||(team===g.winner&&(!['survivor','jester'].includes(team)||me.id===g.winnerPlayer)));
   const frames=[];
   for(let i=1;i<=g.round;i++){
     const turn=review.players.flatMap(p=>p.decisions||[]).filter(d=>d.round===i);
     const phases=['night','nomination','vote','verdict','shot'].filter(p=>turn.some(d=>d.phase===p));
     // Count public phase records only. No private ballots, targets or investigation history.
     const frame={round:i,phases,exits:match===g.matchId?[...(exits.get(i)||[])]:[]};
     if(review.moment?.round===i)frame.moment=review.moment.kind;
     frames.push(frame);
   }
   const mine=me&&r?{personal:true,won,judged:me.judged||0,correct:me.correct||0,
     mvp:!!review.awards?.some(a=>a.kind==='mvp'&&a.ids.includes(me.id)),
     ...(opt()&&roleNames[r]?{role:r,found:review.investigations?.[me.id]||0}:{})}:{};
   return {match:g.matchId,time:Date.now(),winner:g.winner,rounds:g.round,score:me?.score??null,
     hits:review.votes.mafia+review.votes.serial,total:review.votes.total,frames,
     size,mafia,eligible,...(eligible?{lineup}:{}),...mine,
     players:review.players.map(({name,score})=>({name,score}))};
 }
 const workerTask=(data,fallback)=>new Promise(resolve=>{
   let worker,timer,done=false;
   function finish(value){
     if(done)return;
     done=true;clearTimeout(timer);worker?.terminate();resolve(value??fallback());
   }
   try{
     worker=new Worker(window.MAFIA_ASSETS['/studio-worker.js']);
     worker.onmessage=e=>finish(e.data);
     worker.onerror=e=>{e.preventDefault();finish();};
     timer=setTimeout(()=>finish(),3500);worker.postMessage(data);
   }catch{finish();}
 });
 const btn=(action,label)=>'<button type="button" data-device="'+action+'">'+esc(label)+'</button>';
 const line=(label,val)=>'<div class="studio-line"><span>'+esc(label)+'</span><bdi>'+esc(val)+'</bdi></div>';
 const scoreLine=x=>x.wins+'/'+x.n+' · '+x.avg+'/10';
 async function career(records){
   const box=$('#deviceBody'),before=box.firstElementChild;
   const rows=(await records('getAll')).sort((a,b)=>b.time-a.time);
   const {summary:s,byRole,seasons,balance,medals}=await workerTask({rows},()=>seasonStats(rows));
   if(!box?.isConnected||box.firstElementChild!==before)return;
   const labels={mvp:t('نجم المباراة','MVP'),accuracy:t('ثلاثة قرارات صائبة أو أكثر دون خطأ','Perfect decisions'),detective:t('المحقق الذهبي','Golden detective'),bluff:t('أستاذ الخداع','Master of bluff'),ten:t('عشر مباريات','Ten games')};
   const advice={wait:t('انتظر ١٠ مباريات بنفس القواعد','Collect 10 games with identical rules'),mafia:t('المافيا متفوّقة. جرّب إضافة طبيب إن كان غائبًا أو قلّل المافيا إن أمكن.','Mafia leads. Try a doctor or one fewer mafioso.'),village:t('الشعب متفوّق. جرّب تقليل دور حماية واحد إن وجد.','Village leads. Try one fewer protection role if available.'),mixed:t('لا تفوّق واضح لأحد الفريقين','No clear lead for either team')};
   box.innerHTML='<section class="studio"><h2>'+t('مسيرتي على هذا الجهاز','My career on this device')+'</h2>'+
    '<div class="studio-hero"><b>'+s.wins+' / '+s.n+'</b>'+t('انتصارات · متوسطي ','Wins · average ')+s.avg+'/10</div>'+
    line(t('القرارات الصائبة من المقيّمة','Correct decisions'),pct(s.hits,s.total))+
    '<h3>'+t('الأوسمة','Achievements')+'</h3>'+(medals.map(m=>'<span class="studio-chip">◆ '+labels[m]+'</span>').join('')||t('بعد أول إنجاز','Earn your first medal'))+
    '<h3>'+t('أدواري النهائية · فوز / لعب · متوسط','Final roles · wins / games · average')+'</h3>'+
    byRole.map(x=>line(role(x.key),scoreLine(x))).join('')+
    '<p>'+t('حفظ دورك النهائي اختياري للمباريات القادمة. يراه من يفتح السجل على هذا الجهاز. مسح السجل يزيله.','Optional final-role history for future games is visible on this device. Clear history to erase it.')+'</p>'+
    btn('roleSave',opt()?t('إيقاف حفظ دوري','Stop saving my role'):t('حفظ دوري محليًا','Save my role locally'))+
    '<h3>'+t('حصاد المواسم','Mafia Wrapped')+'</h3>'+seasons.map(x=>line(x.key,scoreLine(x))+line(t('أفضل تقييم','Best result'),score(x.best)+' · '+role(x.role))).join('')+
    '<h3>'+t('توازن تشكيلاتي','Lineup balance')+'</h3><p>'+t('من السجل، علّم المباريات البشرية السليمة اللي استضفتها. نعرض اقتراحًا أوليًا بعد ١٠ مباريات بنفس الإعدادات إذا فاز فريق في ٧٠٪ منها أو أكثر. جرّب تغييرًا واحدًا فقط.','Mark healthy human games you hosted in history. Suggestions start at 10 matching games and a 70% win rate. Change one factor at a time.')+'</p>'+
    balance.map((x,i)=>'<details><summary>'+t('تشكيلة ','Lineup ')+(i+1)+' · '+x.players+t(' لاعبين · مافيا ',' players · mafia ')+x.mafia+' · '+x.n+t(' مباريات',' games')+'</summary>'+line(t('فوز المافيا','Mafia wins'),pct(x.m,x.n))+line(t('فوز القرية','Village wins'),pct(x.v,x.n))+'<p>'+advice[x.trend]+'</p><small>'+esc(JSON.parse(x.key)[4].filter(([k,v])=>v===true&&roleNames[k]).map(([k])=>role(k)).join(' · '))+'</small></details>').join('')+
    '<div class="studio-row">'+btn('history',t('سجل المباريات','History'))+btn('back',t('رجوع','Back'))+'</div></section>';
 }
 function frames(row){
   const phases={night:t('الليل','Night'),nomination:t('الترشيح','Nomination'),vote:t('التصويت','Vote'),verdict:t('الحكم','Verdict'),shot:t('قرار أخير','Final decision')};
   const moment=k=>{const div=document.createElement('div');div.innerHTML=matchMomentCard({kind:k,round:1});return div.querySelector('strong')?.textContent;};
   const cards=(row.frames||[]).map(f=>({title:t('الجولة ','Round ')+f.round,
      hero:f.exits?.length?t('خرج ','Out ')+f.exits.join(' · '):f.phases.map(k=>phases[k]).join(' · ')||t('لا تفاصيل مسجّلة','No details recorded'),
      subtitle:f.moment?moment(f.moment):t('مراحل مسجّلة في الملخص','Phases recorded in the recap'),
      foot:f.moment?t('◆ لحظة المباراة','◆ Match moment'):f.exits?.length?f.phases.map(k=>phases[k]).join(' · '):'MAFIA'}));
   cards.push({title:t('النتيجة النهائية','Final score'),hero:winLabel(row.winner),subtitle:t('دقّة تصويت الشعب ','Village accuracy ')+pct(row.hits,row.total),foot:row.rounds+t(' جولات',' rounds')});
   return cards.map((f,i)=>({...f,rtl:rtl(),index:(i+1)+' / '+cards.length}));
 }
 async function draw(canvas,frame){
   const bitmap=await workerTask({frame},()=>null);
   if(bitmap){canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();}
   else paintResult(canvas,frame);
 }
 async function studio(row){
   const box=$('#deviceBody'),cards=frames(row);
   const names=row.players.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+'</option>').join('');
   box.innerHTML='<section class="studio"><h2>'+t('إعادة ونتائج','Replay & results')+'</h2><p>'+t('ملخّص الجولات من السجل العام، بدون تصوير اللعبة أو تسجيل الصوت.','Round summaries from public data. No screen or microphone recording.')+'</p>'+
     '<canvas id="studioCard" width="900" height="1125" role="img"></canvas><div class="studio-row">'+
     btn('prev',t('السابق','Prev'))+btn('play',t('تشغيل','Play'))+btn('next',t('التالي','Next'))+'</div>'+
     '<select id="studioPlayer" aria-label="'+t('بطاقة النتيجة','Result card')+'"><option value="">'+t('نتيجة الفريق أو اختر لاعبًا','Team or player')+'</option>'+names+'</select>'+
     '<div class="studio-row">'+btn('png',t('صورة البطاقة','Card image'))+(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream?btn('video',t('فيديو الجولات','Round video')):'')+'</div><div id="studioFile" aria-live="polite"></div>'+
     '<div class="studio-row">'+btn('history',t('السجل','History'))+btn('back',t('رجوع','Back'))+'</div></section>';
   const canvas=$('#studioCard'),select=$('#studioPlayer'),file=$('#studioFile');
   let index=0,timer,seq=0;
   const node=id=>box.querySelector('[data-device="'+id+'"]');
   const stop=()=>{clearInterval(timer);timer=null;node('play')&&(node('play').textContent=t('تشغيل','Play'));};
   const render=async()=>{
     const n=++seq;
     if(file.querySelector('a[download="mafia.png"]'))file.replaceChildren();
     const p=select.value===''?null:row.players[Number(select.value)];
     const frame=p?{title:p.name,hero:score(p.score),subtitle:winLabel(row.winner),foot:t('تقييم اللاعب','Player score'),rtl:rtl()}:cards[index];
     if(!canvas.isConnected)return;
     const tmp=document.createElement('canvas');tmp.width=900;tmp.height=1125;
     node('png').disabled=true;
     await draw(tmp,frame);
     if(n!==seq||!canvas.isConnected)return;
     canvas.getContext('2d').drawImage(tmp,0,0);canvas.setAttribute('aria-label',[frame.title,frame.hero,frame.subtitle].join(' '));
     node('png').disabled=false;
   };
   const step=d=>{select.value='';index=(index+d+cards.length)%cards.length;render();};
   node('prev').onclick=()=>{stop();step(-1);};node('next').onclick=()=>{stop();step(1);};
   node('play').onclick=()=>{
     if(timer)return stop();
     if(index===cards.length-1||select.value){index=-1;step(1);}
     node('play').textContent=t('إيقاف','Pause');
     timer=setInterval(()=>{if(!canvas.isConnected||document.hidden||index===cards.length-1)return stop();step(1);},2100);
   };
   select.onchange=()=>{stop();index=cards.length-1;render();};
   function output(blob,name){
     if(!file.isConnected||!blob?.size)return;
     const media=new File([blob],name,{type:blob.type});
     file.replaceChildren();
     const a=document.createElement('a');a.download=name;a.textContent=t('تحميل ','Download ')+name;
     a.href=URL.createObjectURL(blob);file.append(a);
     const observer=new MutationObserver(()=>{if(!a.isConnected){URL.revokeObjectURL(a.href);observer.disconnect();}});
     observer.observe(document.body,{childList:true,subtree:true});
     if(navigator.canShare?.({files:[media]})){
       const share=document.createElement('button');share.textContent=t('مشاركة','Share');
       share.onclick=()=>navigator.share({files:[media]}).catch(()=>{});file.append(share);
     }
   }
   node('png').onclick=()=>{stop();canvas.toBlob(b=>output(b,'mafia.png'));};
   const video=node('video');
   if(video)video.onclick=async()=>{
     if(video.dataset.busy)return;
     stop();video.dataset.busy='1';file.textContent=t('جاري تجهيز الفيديو…','Preparing clip…');
     const film=document.createElement('canvas');film.width=900;film.height=1125;
     let stream,rec;
     try{
       const type=['video/webm;codecs=vp8','video/mp4','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
       const parts=[];stream=film.captureStream(12);rec=new MediaRecorder(stream,type?{mimeType:type}:{});
       const done=new Promise(resolve=>rec.onstop=resolve);
       rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
       rec.start();
       for(const frame of cards){
         if(!file.isConnected||document.hidden)break;
         paintResult(film,frame);await new Promise(r=>setTimeout(r,1700));
       }
       if(rec.state!=='inactive')rec.stop();
       await done;
       if(!parts.length||document.hidden)throw Error();
       output(new Blob(parts,{type:rec.mimeType}),rec.mimeType.includes('mp4')?'mafia.mp4':'mafia.webm');
     }catch{file.textContent=t('تعذّر التسجيل، جرّب صورة البطاقة','Try the image instead');}
     finally{stream?.getTracks().forEach(track=>track.stop());delete video.dataset.busy;}
   };
   await render();
 }
 window.matchStudio={observe,snapshot,studio,career,opt};
})();
